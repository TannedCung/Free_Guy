using System;
using FreeGuy.Atmosphere;
using FreeGuy.World;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.Gameplay
{
    /// <summary>
    /// Zero-GC tactile player locomotion &amp; click-to-walk VFX director for Na Hang.
    /// Pre-allocates fixed struct pools:
    /// - 64 Kazuo Oga gouache footstep dust puffs (dry ground walk/sprint)
    /// - 48 aqua-jade concentric expanding water ripples (shallow wading footsteps)
    /// - 1 warm-ivory / celadon animated click-to-walk ground focus beacon ring
    /// Rendered via <c>Graphics.DrawMeshInstanced</c> using <c>FreeGuy/GhibliVfxBillboards</c>
    /// with strictly 0 B per-frame managed heap allocations.
    /// </summary>
    public sealed class GhibliTactileVfxDirector : MonoBehaviour
    {
        public const int DustPoolCapacity = 64;
        public const int RipplePoolCapacity = 48;
        public const int ClickRingPoolCapacity = 1;

        private const float ClickRingDurationSec = 2.25f;

        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdVfxParams = Shader.PropertyToID("_VfxParams");
        private static readonly int IdVfxMode = Shader.PropertyToID("_VfxMode");
        private static readonly int IdSrcBlend = Shader.PropertyToID("_SrcBlend");
        private static readonly int IdDstBlend = Shader.PropertyToID("_DstBlend");

        private struct DustPuffSlot
        {
            public bool Active;
            public Vector3 Position;
            public Vector3 Velocity;
            public float Age;
            public float Lifetime;
            public float StartScale;
            public float EndScale;
            public float Phase;
            public float BaseAlpha;
            public Vector4 Tint;
        }

        private struct WaterRippleSlot
        {
            public bool Active;
            public Vector3 Position;
            public float Age;
            public float Lifetime;
            public float StartDiameter;
            public float EndDiameter;
            public float YawDeg;
            public float BaseAlpha;
            public Vector4 Tint;
        }

        private struct ClickRingState
        {
            public bool Active;
            public Vector3 Position;
            public Quaternion Rotation;
            public float Age;
            public float Lifetime;
            public float BaseDiameter;
        }

        [SerializeField] private GhibliAtmosphereController atmosphere;

        private WorldHeightSampler _heightSampler;
        private Camera _cachedMainCam;
        private int _camLookupCounter;
        private int _qualityLevel = 2;
        private bool _isHeadlessMode;
        private bool _initialized;
        private uint _rngState = 0x7F4A7C15u;

        // Pre-allocated pools & GPU instancing arrays (strictly 0 B GC in hot loops!)
        private readonly DustPuffSlot[] _dustSlots = new DustPuffSlot[DustPoolCapacity];
        private readonly Matrix4x4[] _dustMatrices = new Matrix4x4[DustPoolCapacity];
        private readonly Vector4[] _dustColors = new Vector4[DustPoolCapacity];
        private readonly Vector4[] _dustParams = new Vector4[DustPoolCapacity];
        private int _dustCursor;
        private int _liveDustCount;
        private int _maxActiveDust = DustPoolCapacity;

        private readonly WaterRippleSlot[] _rippleSlots = new WaterRippleSlot[RipplePoolCapacity];
        private readonly Matrix4x4[] _rippleMatrices = new Matrix4x4[RipplePoolCapacity];
        private readonly Vector4[] _rippleColors = new Vector4[RipplePoolCapacity];
        private readonly Vector4[] _rippleParams = new Vector4[RipplePoolCapacity];
        private int _rippleCursor;
        private int _liveRippleCount;
        private int _maxActiveRipples = RipplePoolCapacity;

        private ClickRingState _clickRing;
        private readonly Matrix4x4[] _clickRingMatrices = new Matrix4x4[ClickRingPoolCapacity];
        private readonly Vector4[] _clickRingColors = new Vector4[ClickRingPoolCapacity];
        private readonly Vector4[] _clickRingParams = new Vector4[ClickRingPoolCapacity];

        private Mesh _quadMesh;
        private Material _dustMat;
        private Material _rippleMat;
        private MaterialPropertyBlock _dustMpb;
        private MaterialPropertyBlock _rippleMpb;
        private MaterialPropertyBlock _clickRingMpb;

        public int QualityLevel => _qualityLevel;
        public bool IsHeadlessMode => _isHeadlessMode;
        public bool HasActiveClickRing => _clickRing.Active;

        private void Awake()
        {
            EnsureInitialized();
        }

        private void OnDestroy()
        {
            DestroyUnityObject(ref _quadMesh);
            DestroyUnityObject(ref _dustMat);
            DestroyUnityObject(ref _rippleMat);
        }

        public void Configure(WorldHeightSampler heightSampler, GhibliAtmosphereController atmosphere)
        {
            if (heightSampler != null)
            {
                _heightSampler = heightSampler;
            }
            if (atmosphere != null)
            {
                this.atmosphere = atmosphere;
            }
            EnsureInitialized();
            ApplyQualityCaps();
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
            ApplyQualityCaps();
        }

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
        }

        /// <summary>
        /// Spawns zero-GC footstep dust puffs (dry terrain) or aqua-jade expanding ripples (wading water).
        /// </summary>
        public void NotifyLocomotionStep(Vector3 worldPos, bool isRunning, bool isWet, float waterSurfaceY)
        {
            if (_isHeadlessMode)
            {
                return;
            }
            if (!_initialized)
            {
                EnsureInitialized();
            }

            if (isWet)
            {
                int rippleBurst = isRunning ? 3 : 2;
                float surfaceY = waterSurfaceY;
                if (surfaceY <= -1000f && _heightSampler != null)
                {
                    surfaceY = _heightSampler.SampleWaterSurfaceY(worldPos.x, worldPos.z);
                }

                for (int i = 0; i < rippleBurst; i++)
                {
                    int idx = _rippleCursor % _maxActiveRipples;
                    _rippleCursor = (_rippleCursor + 1) % _maxActiveRipples;

                    float spreadR = i == 0 ? 0.08f : (0.14f + NextRng01() * 0.24f);
                    float ang = NextRng01() * 6.2831853f;
                    float aquaShift = NextRng01();

                    if (!_rippleSlots[idx].Active) _liveRippleCount++;
                    _rippleSlots[idx] = new WaterRippleSlot
                    {
                        Active = true,
                        Position = new Vector3(
                            worldPos.x + Mathf.Cos(ang) * spreadR,
                            surfaceY + 0.045f + i * 0.004f,
                            worldPos.z + Mathf.Sin(ang) * spreadR),
                        Age = -i * 0.07f,
                        Lifetime = (isRunning ? 1.15f : 0.92f) + NextRng01() * 0.28f,
                        StartDiameter = 0.28f + NextRng01() * 0.14f,
                        EndDiameter = (isRunning ? 2.15f : 1.55f) + NextRng01() * 0.35f,
                        YawDeg = NextRng01() * 360.0f,
                        BaseAlpha = isRunning ? 0.78f : 0.62f,
                        // Luminous Studio Ghibli aqua-jade ripple tint (#9ef0e6 .. #dafbf7)
                        Tint = new Vector4(
                            Mathf.Lerp(0.62f, 0.86f, aquaShift),
                            Mathf.Lerp(0.94f, 0.99f, aquaShift),
                            Mathf.Lerp(0.90f, 0.97f, aquaShift),
                            1.0f)
                    };
                }
            }
            else
            {
                int dustBurst = isRunning ? 4 : 2;
                float wetness = atmosphere != null ? Mathf.Clamp01(atmosphere.Wetness) : 0.0f;
                float groundY = _heightSampler != null
                    ? _heightSampler.SampleWalkableHeight(worldPos.x, worldPos.z)
                    : worldPos.y;

                for (int i = 0; i < dustBurst; i++)
                {
                    int idx = _dustCursor % _maxActiveDust;
                    _dustCursor = (_dustCursor + 1) % _maxActiveDust;

                    float ang = NextRng01() * 6.2831853f;
                    float kickSpeed = (isRunning ? 0.75f : 0.36f) + NextRng01() * (isRunning ? 0.55f : 0.28f);
                    float warmVar = NextRng01();
                    float dampDarken = Mathf.Lerp(1.0f, 0.78f, wetness);

                    if (!_dustSlots[idx].Active) _liveDustCount++;
                    _dustSlots[idx] = new DustPuffSlot
                    {
                        Active = true,
                        Position = new Vector3(
                            worldPos.x + Mathf.Cos(ang) * 0.14f,
                            groundY + 0.10f + NextRng01() * 0.08f,
                            worldPos.z + Mathf.Sin(ang) * 0.14f),
                        Velocity = new Vector3(
                            Mathf.Cos(ang) * kickSpeed,
                            (isRunning ? 0.68f : 0.42f) + NextRng01() * 0.35f,
                            Mathf.Sin(ang) * kickSpeed),
                        Age = 0f,
                        Lifetime = (isRunning ? 0.72f : 0.56f) + NextRng01() * 0.24f,
                        StartScale = isRunning ? 0.28f : 0.20f,
                        EndScale = (isRunning ? 0.96f : 0.64f) + NextRng01() * 0.22f,
                        Phase = NextRng01(),
                        BaseAlpha = (isRunning ? 0.54f : 0.38f) * Mathf.Lerp(1.0f, 0.65f, wetness),
                        // Warm sunlit earth-cream gouache dust (#e8dac0 .. #f6eee0)
                        Tint = new Vector4(
                            Mathf.Lerp(0.91f, 0.96f, warmVar) * dampDarken,
                            Mathf.Lerp(0.85f, 0.93f, warmVar) * dampDarken,
                            Mathf.Lerp(0.74f, 0.86f, warmVar) * dampDarken,
                            1.0f)
                    };
                }
            }
        }

        /// <summary>
        /// Places and animates the single warm-ivory / celadon click-to-walk ground focus ring (0 B GC).
        /// </summary>
        public void NotifyClickDestination(Vector3 worldPos)
        {
            if (_isHeadlessMode)
            {
                return;
            }
            if (!_initialized)
            {
                EnsureInitialized();
            }

            float groundY = worldPos.y;
            Vector3 normal = Vector3.up;
            if (_heightSampler != null)
            {
                groundY = _heightSampler.SampleWalkableHeight(worldPos.x, worldPos.z);
                Vector3 terrainNormal = _heightSampler.SampleTerrainNormal(worldPos.x, worldPos.z, 1.2f);
                normal = Vector3.Slerp(Vector3.up, terrainNormal, 0.75f).normalized;
            }

            // Unit quad faces -Z locally; rotate quad local +Z to align with -normal so quad lies flush on terrain
            Quaternion alignToGround = Quaternion.FromToRotation(Vector3.up, normal) * Quaternion.Euler(90.0f, 0f, 0f);

            _clickRing = new ClickRingState
            {
                Active = true,
                Position = new Vector3(worldPos.x, groundY + 0.065f, worldPos.z),
                Rotation = alignToGround,
                Age = 0f,
                Lifetime = ClickRingDurationSec,
                BaseDiameter = 1.48f
            };
        }

        private void Update()
        {
            StepTactileVfx(Time.deltaTime, Time.time);
        }

        /// <summary>
        /// Advances dust puffs, water ripples, and click-to-walk focus ring with strictly 0 B GC allocations.
        /// </summary>
        public void StepTactileVfx(float dt, float elapsedSec)
        {
            if (!_initialized)
            {
                EnsureInitialized();
            }
            if (_isHeadlessMode)
            {
                return;
            }

            if (_liveDustCount <= 0 && _liveRippleCount <= 0 && !_clickRing.Active)
            {
                return;
            }

            float clampedDt = Mathf.Clamp(dt, 0f, 0.1f);
            Camera cam = ResolveActiveMainCamera();
            bool hasCam = cam != null;
            Vector3 camPos = hasCam ? cam.transform.position : Vector3.zero;
            Quaternion camBillboardRot = hasCam ? cam.transform.rotation : Quaternion.identity;

            Vector2 windDir = atmosphere != null ? atmosphere.WindDirection : new Vector2(0.82f, 0.57f);
            float windStr = atmosphere != null ? Mathf.Clamp(atmosphere.WindStrength, 0.08f, 1.4f) : 0.46f;

            if (_liveDustCount > 0)
            {
                StepDustPuffs(clampedDt, windDir, windStr, hasCam, camPos, camBillboardRot);
            }
            if (_liveRippleCount > 0)
            {
                StepWaterRipples(clampedDt, hasCam, camPos);
            }
            StepClickFocusRing(clampedDt, elapsedSec);
        }

        private void StepDustPuffs(float dt, Vector2 windDir, float windStrength, bool hasCam, Vector3 camPos, Quaternion camBillboardRot)
        {
            const float maxDustDistSq = 140.0f * 140.0f;
            int drawn = 0;
            int live = 0;
            float drag = Mathf.Exp(-3.2f * dt);
            float windPush = 0.65f * windStrength;

            for (int i = 0; i < DustPoolCapacity; i++)
            {
                DustPuffSlot p = _dustSlots[i];
                if (!p.Active)
                {
                    continue;
                }

                p.Age += dt;
                if (p.Age >= p.Lifetime)
                {
                    p.Active = false;
                    _dustSlots[i] = p;
                    continue;
                }
                live++;

                p.Velocity.x = p.Velocity.x * drag + windDir.x * windPush * dt;
                p.Velocity.z = p.Velocity.z * drag + windDir.y * windPush * dt;
                p.Velocity.y = p.Velocity.y * drag + 0.18f * dt;
                p.Position += p.Velocity * dt;
                _dustSlots[i] = p;

                if (drawn >= _maxActiveDust)
                {
                    continue;
                }
                if (hasCam && _qualityLevel < 2)
                {
                    float dx = p.Position.x - camPos.x;
                    float dy = p.Position.y - camPos.y;
                    float dz = p.Position.z - camPos.z;
                    if (dx * dx + dy * dy + dz * dz > maxDustDistSq) continue;
                }

                float t = Mathf.Clamp01(p.Age / Mathf.Max(0.01f, p.Lifetime));
                float easeOut = 1.0f - (1.0f - t) * (1.0f - t);
                float sc = Mathf.Lerp(p.StartScale, p.EndScale, easeOut);
                float fadeIn = Mathf.Clamp01(t / 0.18f);
                float fadeOut = 1.0f - Mathf.Clamp01((t - 0.30f) / 0.70f);
                float alpha = fadeIn * fadeOut * p.BaseAlpha;

                _dustMatrices[drawn] = Matrix4x4.TRS(p.Position, camBillboardRot, new Vector3(sc, sc, 1.0f));
                _dustColors[drawn] = p.Tint;
                _dustParams[drawn] = new Vector4(p.Phase, alpha, 0.0f, 0.0f);
                drawn++;
            }
            _liveDustCount = live;

            if (drawn > 0 && _dustMat != null)
            {
                _dustMpb.SetVectorArray(IdBaseColor, _dustColors);
                _dustMpb.SetVectorArray(IdVfxParams, _dustParams);
                DrawInstancedSafe(_quadMesh, _dustMat, _dustMatrices, drawn, _dustMpb);
            }
        }

        private void StepWaterRipples(float dt, bool hasCam, Vector3 camPos)
        {
            const float maxRippleDistSq = 180.0f * 180.0f;
            int drawn = 0;
            int live = 0;

            for (int i = 0; i < RipplePoolCapacity; i++)
            {
                WaterRippleSlot r = _rippleSlots[i];
                if (!r.Active)
                {
                    continue;
                }

                r.Age += dt;
                if (r.Age >= r.Lifetime)
                {
                    r.Active = false;
                    _rippleSlots[i] = r;
                    continue;
                }
                live++;
                _rippleSlots[i] = r;

                if (r.Age < 0f || drawn >= _maxActiveRipples)
                {
                    continue;
                }
                if (hasCam && _qualityLevel < 2)
                {
                    float dx = r.Position.x - camPos.x;
                    float dy = r.Position.y - camPos.y;
                    float dz = r.Position.z - camPos.z;
                    if (dx * dx + dy * dy + dz * dz > maxRippleDistSq) continue;
                }

                float t = Mathf.Clamp01(r.Age / Mathf.Max(0.01f, r.Lifetime));
                float easeOut = 1.0f - (1.0f - t) * (1.0f - t);
                float diameter = Mathf.Lerp(r.StartDiameter, r.EndDiameter, easeOut);
                float fadeIn = Mathf.Clamp01(t / 0.14f);
                float fadeOut = (1.0f - t) * (1.0f - t);
                float alpha = fadeIn * fadeOut * r.BaseAlpha;

                _rippleMatrices[drawn] = Matrix4x4.TRS(
                    r.Position,
                    Quaternion.Euler(90.0f, r.YawDeg, 0f),
                    new Vector3(diameter, diameter, 1.0f));
                _rippleColors[drawn] = r.Tint;
                _rippleParams[drawn] = new Vector4(t, alpha, 1.0f, 0.0f);
                drawn++;
            }
            _liveRippleCount = live;

            if (drawn > 0 && _rippleMat != null)
            {
                _rippleMpb.SetVectorArray(IdBaseColor, _rippleColors);
                _rippleMpb.SetVectorArray(IdVfxParams, _rippleParams);
                DrawInstancedSafe(_quadMesh, _rippleMat, _rippleMatrices, drawn, _rippleMpb);
            }
        }

        private void StepClickFocusRing(float dt, float elapsedSec)
        {
            if (!_clickRing.Active)
            {
                return;
            }

            _clickRing.Age += dt;
            if (_clickRing.Age >= _clickRing.Lifetime)
            {
                _clickRing.Active = false;
                return;
            }

            float t = Mathf.Clamp01(_clickRing.Age / Mathf.Max(0.01f, _clickRing.Lifetime));
            float popIn = Mathf.Clamp01(t / 0.12f);
            float easePop = 1.0f - (1.0f - popIn) * (1.0f - popIn);
            float fadeOut = 1.0f - Mathf.Clamp01((t - 0.58f) / 0.42f);
            float breathe = 0.94f + 0.08f * Mathf.Sin(elapsedSec * 5.0f);
            float diameter = _clickRing.BaseDiameter * Mathf.Lerp(0.45f, 1.0f, easePop) * breathe;
            float alpha = popIn * fadeOut * 0.86f;

            // Warm ivory-celadon focus ring (#eef7e2 -> #a2e4c9)
            float shimmer = 0.5f + 0.5f * Mathf.Sin(elapsedSec * 4.2f);
            _clickRingMatrices[0] = Matrix4x4.TRS(
                _clickRing.Position,
                _clickRing.Rotation,
                new Vector3(diameter, diameter, 1.0f));
            _clickRingColors[0] = new Vector4(
                Mathf.Lerp(0.64f, 0.94f, shimmer),
                Mathf.Lerp(0.90f, 0.97f, shimmer),
                Mathf.Lerp(0.79f, 0.89f, shimmer),
                1.0f);
            _clickRingParams[0] = new Vector4(t, alpha, 1.0f, 1.0f);

            if (_rippleMat != null)
            {
                _clickRingMpb.SetVectorArray(IdBaseColor, _clickRingColors);
                _clickRingMpb.SetVectorArray(IdVfxParams, _clickRingParams);
                DrawInstancedSafe(_quadMesh, _rippleMat, _clickRingMatrices, 1, _clickRingMpb);
            }
        }

        private void EnsureInitialized()
        {
            if (_initialized)
            {
                return;
            }
            _initialized = true;

            if (_dustMpb == null) _dustMpb = new MaterialPropertyBlock();
            if (_rippleMpb == null) _rippleMpb = new MaterialPropertyBlock();
            if (_clickRingMpb == null) _clickRingMpb = new MaterialPropertyBlock();

            if (_quadMesh == null)
            {
                _quadMesh = BuildUnitQuadMesh();
            }

            Shader shader = Shader.Find("FreeGuy/GhibliVfxBillboards");
            if (shader != null)
            {
                _dustMat = CreateVfxMaterial(shader, "Runtime_GhibliTactile_Dust", 1.0f, 3018);
                _rippleMat = CreateVfxMaterial(shader, "Runtime_GhibliTactile_Ripples", 5.0f, 3014);
            }

            ApplyQualityCaps();
        }

        private void ApplyQualityCaps()
        {
            if (_qualityLevel == 0)
            {
                _maxActiveDust = 24;
                _maxActiveRipples = 16;
            }
            else if (_qualityLevel == 1)
            {
                _maxActiveDust = 44;
                _maxActiveRipples = 32;
            }
            else
            {
                _maxActiveDust = DustPoolCapacity;
                _maxActiveRipples = RipplePoolCapacity;
            }
        }

        private static Material CreateVfxMaterial(Shader shader, string matName, float vfxMode, int renderQueue)
        {
            Material mat = new Material(shader)
            {
                name = matName,
                enableInstancing = true,
                renderQueue = renderQueue
            };
            mat.SetFloat(IdVfxMode, vfxMode);
            mat.SetFloat(IdSrcBlend, (float)BlendMode.SrcAlpha);
            mat.SetFloat(IdDstBlend, (float)BlendMode.OneMinusSrcAlpha);
            return mat;
        }

        private static Mesh BuildUnitQuadMesh()
        {
            Mesh mesh = new Mesh { name = "FreeGuy_TactileVfxQuad" };
            mesh.vertices = new[]
            {
                new Vector3(-0.5f, -0.5f, 0f),
                new Vector3( 0.5f, -0.5f, 0f),
                new Vector3( 0.5f,  0.5f, 0f),
                new Vector3(-0.5f,  0.5f, 0f)
            };
            mesh.normals = new[]
            {
                new Vector3(0f, 0f, -1f),
                new Vector3(0f, 0f, -1f),
                new Vector3(0f, 0f, -1f),
                new Vector3(0f, 0f, -1f)
            };
            mesh.uv = new[]
            {
                new Vector2(0f, 0f),
                new Vector2(1f, 0f),
                new Vector2(1f, 1f),
                new Vector2(0f, 1f)
            };
            mesh.colors = new[]
            {
                Color.white,
                Color.white,
                Color.white,
                Color.white
            };
            mesh.triangles = new[] { 0, 2, 1, 0, 3, 2 };
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 2.0f);
            mesh.UploadMeshData(markNoLongerReadable: false);
            return mesh;
        }

        private Camera ResolveActiveMainCamera()
        {
            if (_cachedMainCam != null && !_cachedMainCam.isActiveAndEnabled)
            {
                _cachedMainCam = null;
            }
            if (_cachedMainCam == null && (++_camLookupCounter & 31) == 1)
            {
                _cachedMainCam = Camera.main;
            }
            return _cachedMainCam;
        }

        private float NextRng01()
        {
            uint x = _rngState;
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            _rngState = x;
            return (x & 0x00FFFFFFu) / 16777216.0f;
        }

        private void DrawInstancedSafe(
            Mesh mesh,
            Material mat,
            Matrix4x4[] matrices,
            int count,
            MaterialPropertyBlock propBlock)
        {
            if (_isHeadlessMode
                || mesh == null
                || mat == null
                || !mat.enableInstancing
                || matrices == null
                || count <= 0)
            {
                return;
            }
            if (!SystemInfo.supportsInstancing || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
            {
                return;
            }

            int drawCount = Mathf.Min(count, matrices.Length);
            RenderParams rp = new RenderParams(mat)
            {
                matProps = propBlock,
                shadowCastingMode = ShadowCastingMode.Off,
                receiveShadows = false,
                layer = 0,
                lightProbeUsage = LightProbeUsage.Off,
                reflectionProbeUsage = ReflectionProbeUsage.Off,
                worldBounds = new Bounds(new Vector3(0f, 90f, 0f), new Vector3(1600f, 300f, 1400f))
            };
            Graphics.RenderMeshInstanced(in rp, mesh, 0, matrices, drawCount);
        }

        private static void DestroyUnityObject<T>(ref T obj) where T : UnityEngine.Object
        {
            if (obj == null)
            {
                return;
            }
            if (Application.isPlaying)
            {
                Destroy(obj);
            }
            else
            {
                DestroyImmediate(obj);
            }
            obj = null;
        }
    }
}
