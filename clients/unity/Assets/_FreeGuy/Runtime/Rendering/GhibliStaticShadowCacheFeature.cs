using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

namespace FreeGuy.Rendering
{
    /// <summary>
    /// URP 17 RenderGraph <see cref="ScriptableRendererFeature"/> that bakes all static world
    /// shadow casters (landmarks, bridges, dam, static foliage canopies &amp; karst outcrops)
    /// into a persistent 2048x2048 +/-520m orthographic depth cache ONCE per diurnal preset
    /// (whenever the sun direction changes by &gt; 0.25 deg or static geometry initializes).
    ///
    /// Steady-state per-frame GPU cost: 0 draw calls (skips the raster pass completely and keeps
    /// _GhibliStaticShadowMap bound globally), freeing URP's realtime shadow pass to render only
    /// dynamic actors &amp; nearby animated casters with zero loss of long-range shadow detail!
    /// </summary>
    public sealed class GhibliStaticShadowCacheFeature : ScriptableRendererFeature
    {
        [Serializable]
        public sealed class Settings
        {
            public int resolution = 2048;
            public float orthoHalfExtentM = 560f;
            public float nearPlaneM = 10f;
            public float farPlaneM = 1400f;
            public float depthBias = 0.0011f;
            public float normalBiasM = 0.45f;
            public Vector3 valleyCenterWS = new Vector3(0f, 80f, 0f);
            public Shader depthShader;
        }

        public Settings settings = new Settings();

        private static readonly int IdStaticShadowMap = Shader.PropertyToID("_GhibliStaticShadowMap");
        private static readonly int IdStaticShadowMatrix = Shader.PropertyToID("_GhibliStaticShadowMatrix");
        private static readonly int IdStaticShadowClipMatrix = Shader.PropertyToID("_GhibliStaticShadowClipMatrix");
        private static readonly int IdStaticShadowParams = Shader.PropertyToID("_GhibliStaticShadowParams");
        private static readonly int IdFreeGuySunDir = Shader.PropertyToID("_FreeGuySunDir");
        private static readonly int IdFreeGuyQualityLevel = Shader.PropertyToID("_FreeGuyQualityLevel");

        private static int _globalDirtyVersion = 1;
        private static bool _cacheActive;

        public static bool IsCacheActive => _cacheActive;

        public static void MarkStaticCastersDirty()
        {
            _globalDirtyVersion++;
        }

        private StaticShadowCachePass _pass;

        public override void Create()
        {
            Shader sh = settings.depthShader != null
                ? settings.depthShader
                : Shader.Find("Hidden/FreeGuy/StaticShadowDepth");
            _pass?.Dispose();
            _pass = new StaticShadowCachePass(settings, sh)
            {
                renderPassEvent = RenderPassEvent.BeforeRenderingShadows
            };
        }

        public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData renderingData)
        {
            if (_pass == null || !Application.isPlaying)
            {
                DisableGlobalCache();
                return;
            }
            if (renderingData.cameraData.cameraType != CameraType.Game)
            {
                return;
            }
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
            {
                DisableGlobalCache();
                return;
            }

            // Fast tier disables shadows completely (matches SimulationBridgeController level 0)
            float q = Shader.GetGlobalFloat(IdFreeGuyQualityLevel);
            if (q < 0.5f && Shader.GetGlobalVector("_FreeGuyAtmosphereExtra").w > 0.5f)
            {
                DisableGlobalCache();
                return;
            }

            if (_pass.PrepareFrame())
            {
                renderer.EnqueuePass(_pass);
            }
        }

        protected override void Dispose(bool disposing)
        {
            DisableGlobalCache();
            _pass?.Dispose();
            _pass = null;
        }

        private static void DisableGlobalCache()
        {
            _cacheActive = false;
            Shader.SetGlobalVector(IdStaticShadowParams, Vector4.zero);
        }

        private sealed class StaticShadowCachePass : ScriptableRenderPass, IDisposable
        {
            private readonly Settings _cfg;
            private Material _depthMaterial;
            private RTHandle _colorDepthRt;
            private RTHandle _hardwareDepthRt;

            private Vector3 _bakedSunDir = Vector3.zero;
            private int _bakedDirtyVersion = -1;
            private bool _hasValidBake;
            private Matrix4x4 _worldToShadowUvDepth = Matrix4x4.identity;
            private Matrix4x4 _worldToShadowClip = Matrix4x4.identity;

            private readonly List<MeshRenderer> _staticCasters = new List<MeshRenderer>(512);
            private readonly HashSet<int> _seenCasterIds = new HashSet<int>();
            private bool _castersCollected;
            private float _nextRescanTime;

            private sealed class BakePassData
            {
                public Material DepthMaterial;
                public Matrix4x4 ClipMatrix;
                public Matrix4x4 UvDepthMatrix;
                public List<MeshRenderer> Casters;
                public int Resolution;
            }

            public StaticShadowCachePass(Settings cfg, Shader depthShader)
            {
                _cfg = cfg;
                profilingSampler = new ProfilingSampler("GhibliStaticShadowCache");
                if (depthShader != null)
                {
                    _depthMaterial = CoreUtils.CreateEngineMaterial(depthShader);
                }
            }

            public bool PrepareFrame()
            {
                if (_depthMaterial == null)
                {
                    Shader sh = Shader.Find("Hidden/FreeGuy/StaticShadowDepth");
                    if (sh == null) return false;
                    _depthMaterial = CoreUtils.CreateEngineMaterial(sh);
                }

                Vector4 sunVec = Shader.GetGlobalVector(IdFreeGuySunDir);
                Vector3 sunDir = new Vector3(sunVec.x, sunVec.y, sunVec.z);
                if (sunDir.sqrMagnitude < 0.001f)
                {
                    sunDir = new Vector3(0.54f, 0.72f, 0.43f).normalized;
                }
                else
                {
                    sunDir.Normalize();
                }

                // Trigger a rescan once ~0.5s after scene boot so runtime InstancedBiomeRenderer LOD chunks are captured
                if (!_castersCollected || (Time.realtimeSinceStartup >= _nextRescanTime && _nextRescanTime > 0f))
                {
                    CollectStaticCasters();
                    if (!_castersCollected)
                    {
                        _castersCollected = true;
                        _nextRescanTime = Time.realtimeSinceStartup + 0.6f;
                    }
                    else
                    {
                        _nextRescanTime = -1f;
                    }
                    _bakedDirtyVersion = -1;
                }

                bool sunChanged = !_hasValidBake || Vector3.Dot(sunDir, _bakedSunDir) < 0.99999f; // ~0.25 deg
                bool dirtyChanged = _bakedDirtyVersion != _globalDirtyVersion;

                if (!sunChanged && !dirtyChanged && _colorDepthRt != null && _colorDepthRt.rt != null)
                {
                    BindGlobals();
                    return false; // Steady-state frame: 0 raster passes, 0 draw calls!
                }

                EnsureRenderTargets();
                ComputeLightMatrices(sunDir);
                _bakedSunDir = sunDir;
                _bakedDirtyVersion = _globalDirtyVersion;
                _hasValidBake = true;
                return true;
            }

            private void EnsureRenderTargets()
            {
                int res = Mathf.Clamp(_cfg.resolution, 512, 4096);
                if (_colorDepthRt == null || _colorDepthRt.rt == null || _colorDepthRt.rt.width != res)
                {
                    _colorDepthRt?.Release();
                    // RGBA8_UNorm with 16-bit RG depth packing is 100% WebGPU 1.0 Core renderable + filterable + blendable
                    // (avoids r32float unfilterable/unblendable CreateRenderPipeline validation errors in Dawn/WebGPU!).
                    RenderTextureDescriptor colorDesc = new RenderTextureDescriptor(res, res, GraphicsFormat.R8G8B8A8_UNorm, 0)
                    {
                        useMipMap = false,
                        autoGenerateMips = false,
                        msaaSamples = 1,
                        sRGB = false
                    };
                    _colorDepthRt = RTHandles.Alloc(colorDesc, FilterMode.Point, TextureWrapMode.Clamp, name: "_GhibliStaticShadowMapRT");
                }

                if (_hardwareDepthRt == null || _hardwareDepthRt.rt == null || _hardwareDepthRt.rt.width != res)
                {
                    _hardwareDepthRt?.Release();
                    GraphicsFormat depthFmt = SystemInfo.GetGraphicsFormat(DefaultFormat.DepthStencil);
                    if (depthFmt == GraphicsFormat.None)
                    {
                        depthFmt = GraphicsFormat.D24_UNorm_S8_UInt;
                    }
                    RenderTextureDescriptor depthDesc = new RenderTextureDescriptor(res, res, GraphicsFormat.None, depthFmt)
                    {
                        useMipMap = false,
                        autoGenerateMips = false,
                        msaaSamples = 1
                    };
                    _hardwareDepthRt = RTHandles.Alloc(depthDesc, FilterMode.Point, TextureWrapMode.Clamp, name: "_GhibliStaticShadowDepthRT");
                }
            }

            private void ComputeLightMatrices(Vector3 sunDir)
            {
                Vector3 center = _cfg.valleyCenterWS;
                float halfExt = Mathf.Max(100f, _cfg.orthoHalfExtentM);
                float dist = (_cfg.farPlaneM - _cfg.nearPlaneM) * 0.5f + _cfg.nearPlaneM;
                Vector3 lightPos = center + sunDir * dist;
                Vector3 up = Mathf.Abs(sunDir.y) > 0.98f ? Vector3.forward : Vector3.up;
                Quaternion lightRot = Quaternion.LookRotation(-sunDir, up);

                // Snap ortho origin to texel grid to prevent shimmer on preset changes
                Matrix4x4 viewMat = Matrix4x4.TRS(lightPos, lightRot, Vector3.one).inverse;
                float worldUnitsPerTexel = (halfExt * 2f) / Mathf.Max(512, _cfg.resolution);
                Vector3 centerLS = viewMat.MultiplyPoint3x4(center);
                centerLS.x = Mathf.Floor(centerLS.x / worldUnitsPerTexel) * worldUnitsPerTexel;
                centerLS.y = Mathf.Floor(centerLS.y / worldUnitsPerTexel) * worldUnitsPerTexel;
                Vector3 snappedCenter = viewMat.inverse.MultiplyPoint3x4(centerLS);
                viewMat = Matrix4x4.TRS(snappedCenter + sunDir * dist, lightRot, Vector3.one).inverse;

                // Unity camera view matrix looks down -Z, so negate Z row before Ortho projection
                Matrix4x4 glView = viewMat;
                glView.m20 = -glView.m20;
                glView.m21 = -glView.m21;
                glView.m22 = -glView.m22;
                glView.m23 = -glView.m23;

                Matrix4x4 proj = Matrix4x4.Ortho(-halfExt, halfExt, -halfExt, halfExt, _cfg.nearPlaneM, _cfg.farPlaneM);
                _worldToShadowClip = GL.GetGPUProjectionMatrix(proj, renderIntoTexture: true) * glView;

                // Platform-independent [0..1] UV + [0..1] linear light-space depth matrix (identical on WebGL2 & WebGPU!)
                float inv2Half = 0.5f / halfExt;
                float invRange = 1.0f / Mathf.Max(1f, _cfg.farPlaneM - _cfg.nearPlaneM);
                Matrix4x4 toUvDepth = Matrix4x4.zero;
                toUvDepth.m00 = inv2Half; toUvDepth.m03 = 0.5f;
                toUvDepth.m11 = inv2Half; toUvDepth.m13 = 0.5f;
                toUvDepth.m22 = invRange; toUvDepth.m23 = -_cfg.nearPlaneM * invRange;
                toUvDepth.m33 = 1.0f;
                _worldToShadowUvDepth = toUvDepth * viewMat;
            }

            private void CollectStaticCasters()
            {
                MeshRenderer[] all = UnityEngine.Object.FindObjectsByType<MeshRenderer>(FindObjectsSortMode.None);
                for (int i = 0; i < all.Length; i++)
                {
                    MeshRenderer mr = all[i];
                    if (mr == null || !mr.gameObject.activeInHierarchy) continue;
                    int id = mr.GetInstanceID();
                    if (_seenCasterIds.Contains(id)) continue;

                    // Only cache genuinely static landmarks & distant biome canopies; dynamic actors/vehicles/boats keep live URP shadows!
                    Transform root = mr.transform;
                    bool isStaticWorld = false;
                    bool isBiomeChunk = false;
                    while (root != null)
                    {
                        string n = root.name;
                        if (n == "Landmarks_21")
                        {
                            isStaticWorld = true;
                            break;
                        }
                        if (n.StartsWith("BiomeChunk_", StringComparison.Ordinal))
                        {
                            isStaticWorld = true;
                            isBiomeChunk = true;
                            break;
                        }
                        if (n.IndexOf("Rotor", StringComparison.OrdinalIgnoreCase) >= 0
                            || n.IndexOf("Gate", StringComparison.OrdinalIgnoreCase) >= 0
                            || n.IndexOf("Floating", StringComparison.OrdinalIgnoreCase) >= 0
                            || n.IndexOf("Sampan", StringComparison.OrdinalIgnoreCase) >= 0
                            || n.IndexOf("Boat", StringComparison.OrdinalIgnoreCase) >= 0
                            || n.IndexOf("Cloud", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            isStaticWorld = false;
                            break;
                        }
                        root = root.parent;
                    }

                    if (!isStaticWorld) continue;

                    if (isBiomeChunk)
                    {
                        // Cache Lod1 static canopies & karst outcrops across the entire valley (avoid double-drawing Lod0 + Lod1)
                        string goName = mr.gameObject.name;
                        bool isLod1StaticTreeOrRock =
                            goName.IndexOf("Lod1", StringComparison.OrdinalIgnoreCase) >= 0;
                        if (!isLod1StaticTreeOrRock) continue;
                    }
                    else
                    {
                        if (!mr.enabled || mr.shadowCastingMode == ShadowCastingMode.Off) continue;
                    }

                    _seenCasterIds.Add(id);
                    _staticCasters.Add(mr);
                    // Disable per-frame URP realtime shadow submission for cached static casters (they still draw into our cache via DrawRenderer!)
                    mr.shadowCastingMode = ShadowCastingMode.Off;
                }
            }

            private void BindGlobals()
            {
                if (_colorDepthRt == null || _colorDepthRt.rt == null) return;
                Shader.SetGlobalTexture(IdStaticShadowMap, _colorDepthRt.rt);
                Shader.SetGlobalMatrix(IdStaticShadowMatrix, _worldToShadowUvDepth);
                Shader.SetGlobalVector(
                    IdStaticShadowParams,
                    new Vector4(1.0f / Mathf.Max(512, _cfg.resolution), _cfg.depthBias, _cfg.normalBiasM, 1.0f));
                _cacheActive = true;
            }

            public override void RecordRenderGraph(RenderGraph renderGraph, ContextContainer frameData)
            {
                if (_colorDepthRt == null || _hardwareDepthRt == null || _depthMaterial == null)
                {
                    return;
                }

                TextureHandle colorHandle = renderGraph.ImportTexture(_colorDepthRt);
                TextureHandle depthHandle = renderGraph.ImportTexture(_hardwareDepthRt);

                using (var builder = renderGraph.AddRasterRenderPass<BakePassData>(
                    "GhibliStaticShadowCacheBake",
                    out BakePassData passData,
                    profilingSampler))
                {
                    passData.DepthMaterial = _depthMaterial;
                    passData.ClipMatrix = _worldToShadowClip;
                    passData.UvDepthMatrix = _worldToShadowUvDepth;
                    passData.Casters = _staticCasters;
                    passData.Resolution = Mathf.Clamp(_cfg.resolution, 512, 4096);

                    builder.SetRenderAttachment(colorHandle, 0, AccessFlags.Write);
                    builder.SetRenderAttachmentDepth(depthHandle, AccessFlags.Write);
                    builder.AllowPassCulling(false);
                    builder.AllowGlobalStateModification(true);

                    builder.SetRenderFunc((BakePassData data, RasterGraphContext ctx) =>
                    {
                        RasterCommandBuffer cmd = ctx.cmd;
                        cmd.ClearRenderTarget(true, true, Color.white);
                        cmd.SetGlobalMatrix(IdStaticShadowClipMatrix, data.ClipMatrix);
                        cmd.SetGlobalMatrix(IdStaticShadowMatrix, data.UvDepthMatrix);

                        List<MeshRenderer> casters = data.Casters;
                        for (int i = 0; i < casters.Count; i++)
                        {
                            MeshRenderer mr = casters[i];
                            if (mr == null || !mr.gameObject.activeInHierarchy) continue;
                            MeshFilter mf = mr.GetComponent<MeshFilter>();
                            if (mf == null || mf.sharedMesh == null) continue;
                            int subCount = mf.sharedMesh.subMeshCount;
                            for (int s = 0; s < subCount; s++)
                            {
                                cmd.DrawRenderer(mr, data.DepthMaterial, s, 0);
                            }
                        }
                    });
                }

                BindGlobals();
            }

            public void Dispose()
            {
                _colorDepthRt?.Release();
                _colorDepthRt = null;
                _hardwareDepthRt?.Release();
                _hardwareDepthRt = null;
                if (_depthMaterial != null)
                {
                    CoreUtils.Destroy(_depthMaterial);
                    _depthMaterial = null;
                }
            }
        }
    }
}
