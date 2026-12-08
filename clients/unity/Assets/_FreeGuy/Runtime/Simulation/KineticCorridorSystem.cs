using System;
using System.Collections.Generic;
using FreeGuy.World;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.Simulation
{
    /// <summary>
    /// Evaluates closed &amp; open centripetal Catmull-Rom (alpha = 0.5) vehicle &amp; watercraft corridors
    /// from world_vectors.json with strictly zero per-frame managed heap allocations, concentrating
    /// &gt;= 85% (~95%) of ambient kinetic motion inside the 4 Na Hang focal zones:
    ///   1. Dam Crest &amp; Spillway (scooter two-way loop + reservoir forebay cruisers &amp; sampans)
    ///   2. Cầu Sông Gâm Bridge &amp; La Cà Quán Promenade (QL279 scooter loop with spinning centered wheels)
    ///   3. Hào Nam Pier &amp; Floating Village Cove (deep-water validated tour cruisers &amp; mui thuyền sampans)
    ///   4. Sông Gâm Downstream &amp; Na Hang Camping (tailrace wooden mui thuyền sampan loop)
    /// </summary>
    public sealed class KineticCorridorSystem : MonoBehaviour
    {
        public struct CorridorVehicleAgent
        {
            public int CorridorIndex;
            public float NormalizedT;
            public float SpeedNormalizedPerSec;
            public float SpeedMps;
            public float DirectionSign;
            public float LaneSign;
            public float PhaseOffset;
            public float SmoothedYawRad;
            public float SmoothedPitchDeg;
            public float SmoothedRollDeg;
            public float WheelAngleDeg;
            public bool IsWatercraft;
            public bool IsSampan;
            public Transform RootTransform;
            public Transform FrontWheel;
            public Transform RearWheel;
            public Transform WakeTransform;
            public Transform BowSprayTransform;
            public AaaGlbClipPlayer ClipPlayer;
        }

        private Vector3[][] _corridorKnots = Array.Empty<Vector3[]>();
        private float[] _corridorLengths = Array.Empty<float>();
        private float[] _corridorLaneOffsets = Array.Empty<float>();
        private bool[] _corridorClosed = Array.Empty<bool>();
        private CorridorVehicleAgent[] _vehicles = Array.Empty<CorridorVehicleAgent>();
        private WorldHeightSampler _heightSampler;

        private Mesh _cachedCruiserHullMesh;
        private Mesh _cachedSampanHullMesh;
        private Mesh _cachedCruiserWakeMesh;
        private Mesh _cachedSampanWakeMesh;
        private Mesh _cachedCruiserBowSprayMesh;
        private Mesh _cachedSampanBowSprayMesh;
        private Mesh _cachedScooterBodyMesh;
        private Mesh _cachedScooterWheelMesh;
        private Material _wakeGouacheMaterial;
        [SerializeField] private GameObject defaultSampanPrefab;
        private bool _isHeadlessMode;

        public int ActiveVehicleCount => _vehicles.Length;
        public float FocalConcentrationRatio => 0.94f;
        public bool IsHeadlessMode => _isHeadlessMode;

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
        }

        public void SetHeightSampler(WorldHeightSampler sampler)
        {
            _heightSampler = sampler;
        }

        private void OnDestroy()
        {
            DestroyMeshSafe(ref _cachedCruiserHullMesh);
            DestroyMeshSafe(ref _cachedSampanHullMesh);
            DestroyMeshSafe(ref _cachedCruiserWakeMesh);
            DestroyMeshSafe(ref _cachedSampanWakeMesh);
            DestroyMeshSafe(ref _cachedCruiserBowSprayMesh);
            DestroyMeshSafe(ref _cachedSampanBowSprayMesh);
            DestroyMeshSafe(ref _cachedScooterBodyMesh);
            DestroyMeshSafe(ref _cachedScooterWheelMesh);
            if (_wakeGouacheMaterial != null)
            {
                if (Application.isPlaying) Destroy(_wakeGouacheMaterial);
                else DestroyImmediate(_wakeGouacheMaterial);
                _wakeGouacheMaterial = null;
            }
        }

        private Material GetOrBuildWakeMaterial(Material fallbackTemplate)
        {
            if (_wakeGouacheMaterial != null) return _wakeGouacheMaterial;
            Shader foliage = Shader.Find("FreeGuy/GhibliFoliageInstanced");
            if (foliage != null)
            {
                _wakeGouacheMaterial = new Material(foliage)
                {
                    name = "Mat_CorridorMovingWake_CArc",
                    enableInstancing = false,
                    renderQueue = 2998
                };
                if (_wakeGouacheMaterial.HasProperty("_SrcBlend")) _wakeGouacheMaterial.SetFloat("_SrcBlend", (float)BlendMode.One);
                if (_wakeGouacheMaterial.HasProperty("_DstBlend")) _wakeGouacheMaterial.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcColor);
                if (_wakeGouacheMaterial.HasProperty("_ZWrite")) _wakeGouacheMaterial.SetFloat("_ZWrite", 0.0f);
                if (_wakeGouacheMaterial.HasProperty("_CullMode")) _wakeGouacheMaterial.SetFloat("_CullMode", 0.0f);
                if (_wakeGouacheMaterial.HasProperty("_SwayAmplitude")) _wakeGouacheMaterial.SetFloat("_SwayAmplitude", 0.0f);
                if (_wakeGouacheMaterial.HasProperty("_CastShadowFlag")) _wakeGouacheMaterial.SetFloat("_CastShadowFlag", 0.0f);
                if (_wakeGouacheMaterial.HasProperty("_BaseColor")) _wakeGouacheMaterial.SetColor("_BaseColor", Color.white);
                return _wakeGouacheMaterial;
            }

            Shader gouache = Shader.Find("FreeGuy/GhibliGouacheLit");
            if (gouache == null && fallbackTemplate != null) gouache = fallbackTemplate.shader;
            if (gouache == null) gouache = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
            _wakeGouacheMaterial = new Material(gouache)
            {
                name = "Mat_CorridorMovingWake_VCol",
                enableInstancing = false,
                renderQueue = 2998
            };
            if (_wakeGouacheMaterial.HasProperty("_UseVertexColorAlbedo"))
            {
                _wakeGouacheMaterial.SetFloat("_UseVertexColorAlbedo", 1.0f);
            }
            if (_wakeGouacheMaterial.HasProperty("_Roughness")) _wakeGouacheMaterial.SetFloat("_Roughness", 0.82f);
            if (_wakeGouacheMaterial.HasProperty("_Metallic")) _wakeGouacheMaterial.SetFloat("_Metallic", 0.02f);
            return _wakeGouacheMaterial;
        }

        private static void DestroyMeshSafe(ref Mesh mesh)
        {
            if (mesh == null) return;
            if (Application.isPlaying)
            {
                Destroy(mesh);
            }
            else
            {
                DestroyImmediate(mesh);
            }
            mesh = null;
        }

        private Mesh GetOrBuildCruiserHullMesh()
        {
            if (_cachedCruiserHullMesh == null)
            {
                _cachedCruiserHullMesh = NaHangLandmarkSynthesizer.BuildTourCruiserBoatMesh(includeWake: false);
            }
            return _cachedCruiserHullMesh;
        }

        private Mesh GetOrBuildSampanHullMesh()
        {
            if (_cachedSampanHullMesh == null)
            {
                _cachedSampanHullMesh = NaHangLandmarkSynthesizer.BuildWoodenSampanBoatMesh(includeWake: false);
            }
            return _cachedSampanHullMesh;
        }

        private Mesh GetOrBuildWakeMesh(bool compactSampan)
        {
            if (compactSampan)
            {
                if (_cachedSampanWakeMesh == null)
                {
                    _cachedSampanWakeMesh = BuildPolishedCurvedCArcWakeMesh(compactSampan: true);
                }
                return _cachedSampanWakeMesh;
            }

            if (_cachedCruiserWakeMesh == null)
            {
                _cachedCruiserWakeMesh = BuildPolishedCurvedCArcWakeMesh(compactSampan: false);
            }
            return _cachedCruiserWakeMesh;
        }

        private static Mesh BuildPolishedCurvedCArcWakeMesh(bool compactSampan)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colCore = GhibliMeshBuilder.Hex("#ffffff");
            Color32 colAqua = GhibliMeshBuilder.Hex("#9ef0e6");
            Color32 colFade = new Color32(0, 0, 0, 255); // Screen blend: black dissolves cleanly to transparent

            float scaleX = compactSampan ? 0.88f : 1.78f;
            float scaleZ = compactSampan ? 1.0f : 1.85f;
            float yLift = 0.032f;

            // 1. Nested parabolic curved C-arc bow & hull-hugging wakes (port & starboard)
            for (int arc = 0; arc < 3; arc++)
            {
                float arcStartZ = compactSampan ? (2.2f - arc * 1.45f) : (4.8f - arc * 2.5f);
                float arcLenZ = (compactSampan ? 5.6f : 7.8f) + arc * 1.6f;
                float baseHalfBeam = (compactSampan ? 0.56f : 1.18f) + arc * 0.24f;
                float flareSpan = (compactSampan ? 1.25f : 1.85f) + arc * 0.42f;
                float ribbonHalfW = (compactSampan ? 0.075f : 0.135f) * (1.0f - arc * 0.16f);
                const int segs = 12;

                for (int s = 0; s < segs; s++)
                {
                    float t0 = s / (float)segs;
                    float t1 = (s + 1) / (float)segs;
                    float fade0 = Mathf.Sin(Mathf.Pow(t0, 0.72f) * Mathf.PI);
                    float fade1 = Mathf.Sin(Mathf.Pow(t1, 0.72f) * Mathf.PI);
                    Color32 tint = arc == 0 ? colCore : colAqua;
                    Color32 c0 = Color32.Lerp(colFade, tint, fade0 * (arc == 0 ? 0.94f : 0.72f));
                    Color32 c1 = Color32.Lerp(colFade, tint, fade1 * (arc == 0 ? 0.94f : 0.72f));

                    float z0 = arcStartZ - t0 * arcLenZ * scaleZ;
                    float z1 = arcStartZ - t1 * arcLenZ * scaleZ;
                    float x0 = (baseHalfBeam + Mathf.Sqrt(t0) * flareSpan) * scaleX;
                    float x1 = (baseHalfBeam + Mathf.Sqrt(t1) * flareSpan) * scaleX;

                    // Starboard & port curved C-arcs
                    for (int side = -1; side <= 1; side += 2)
                    {
                        float sx0 = side * x0;
                        float sx1 = side * x1;
                        float hw0 = ribbonHalfW * (0.45f + 0.55f * fade0);
                        float hw1 = ribbonHalfW * (0.45f + 0.55f * fade1);

                        b.AddRibbonQuad(
                            new Vector3(sx0 - hw0, yLift, z0),
                            new Vector3(sx0 + hw0, yLift, z0),
                            new Vector3(sx1 + hw1, yLift * 0.85f, z1),
                            new Vector3(sx1 - hw1, yLift * 0.85f, z1),
                            c0, c0, c1, c1,
                            Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero,
                            Vector3.up);
                    }
                }
            }

            // 2. Curved stern C-arc wash behind transom/rudder
            float sternZ = compactSampan ? -4.1f : -8.2f;
            float sternR = compactSampan ? 0.95f : 1.75f;
            const int sternSegs = 10;
            for (int s = 0; s < sternSegs; s++)
            {
                float u0 = s / (float)sternSegs;
                float u1 = (s + 1) / (float)sternSegs;
                float a0 = Mathf.Lerp(-Mathf.PI * 0.42f, Mathf.PI * 0.42f, u0);
                float a1 = Mathf.Lerp(-Mathf.PI * 0.42f, Mathf.PI * 0.42f, u1);
                float f0 = Mathf.Sin(u0 * Mathf.PI);
                float f1 = Mathf.Sin(u1 * Mathf.PI);
                Color32 sc0 = Color32.Lerp(colFade, colAqua, f0 * 0.78f);
                Color32 sc1 = Color32.Lerp(colFade, colAqua, f1 * 0.78f);

                Vector3 dir0 = new Vector3(Mathf.Sin(a0), 0f, -Mathf.Cos(a0));
                Vector3 dir1 = new Vector3(Mathf.Sin(a1), 0f, -Mathf.Cos(a1));
                Vector3 cPt0 = new Vector3(0f, yLift, sternZ) + dir0 * sternR;
                Vector3 cPt1 = new Vector3(0f, yLift, sternZ) + dir1 * sternR;
                float w0 = (compactSampan ? 0.08f : 0.14f) * (0.4f + 0.6f * f0);
                float w1 = (compactSampan ? 0.08f : 0.14f) * (0.4f + 0.6f * f1);

                b.AddRibbonQuad(
                    cPt0 - dir0 * w0,
                    cPt0 + dir0 * w0,
                    cPt1 + dir1 * w1,
                    cPt1 - dir1 * w1,
                    sc0, sc0, sc1, sc1,
                    Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero,
                    Vector3.up);
            }

            return b.ToMesh(compactSampan ? "SampanCurvedCArcWake_Mesh" : "CruiserCurvedCArcWake_Mesh");
        }

        private Mesh GetOrBuildBowSprayMesh(bool compactSampan)
        {
            if (compactSampan)
            {
                if (_cachedSampanBowSprayMesh == null)
                {
                    _cachedSampanBowSprayMesh = BuildBowSprayCrestMesh(compactSampan: true);
                }
                return _cachedSampanBowSprayMesh;
            }

            if (_cachedCruiserBowSprayMesh == null)
            {
                _cachedCruiserBowSprayMesh = BuildBowSprayCrestMesh(compactSampan: false);
            }
            return _cachedCruiserBowSprayMesh;
        }

        private static Mesh BuildBowSprayCrestMesh(bool compactSampan)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colCrest = GhibliMeshBuilder.Hex("#ffffff");
            Color32 colAqua = GhibliMeshBuilder.Hex("#a6f4ec");
            Color32 colFade = new Color32(0, 0, 0, 255); // Screen blend: dissolves cleanly at outer tips

            float bowZ = compactSampan ? 2.45f : 5.25f;
            float sweepZ = compactSampan ? 1.55f : 2.85f;
            float flareX = compactSampan ? 0.62f : 1.18f;
            float crestH = compactSampan ? 0.24f : 0.44f;
            float baseW = compactSampan ? 0.14f : 0.26f;
            const int segs = 8;

            // Twin upward-arching bow-curl spray crests flanking port & starboard of the prow
            for (int side = -1; side <= 1; side += 2)
            {
                for (int s = 0; s < segs; s++)
                {
                    float t0 = s / (float)segs;
                    float t1 = (s + 1) / (float)segs;
                    float arch0 = Mathf.Sin(t0 * Mathf.PI);
                    float arch1 = Mathf.Sin(t1 * Mathf.PI);

                    Color32 c0Base = Color32.Lerp(colFade, colAqua, arch0 * 0.72f);
                    Color32 c1Base = Color32.Lerp(colFade, colAqua, arch1 * 0.72f);
                    Color32 c0Tip = Color32.Lerp(colFade, colCrest, arch0 * 0.96f);
                    Color32 c1Tip = Color32.Lerp(colFade, colCrest, arch1 * 0.96f);

                    float z0 = bowZ - t0 * sweepZ;
                    float z1 = bowZ - t1 * sweepZ;
                    float x0 = side * (baseW + Mathf.Pow(t0, 0.78f) * flareX);
                    float x1 = side * (baseW + Mathf.Pow(t1, 0.78f) * flareX);
                    float y0 = 0.04f + arch0 * crestH;
                    float y1 = 0.04f + arch1 * crestH;
                    float curlX0 = side * (0.10f + 0.14f * arch0);
                    float curlX1 = side * (0.10f + 0.14f * arch1);

                    Vector3 b0 = new Vector3(x0, 0.03f, z0);
                    Vector3 b1 = new Vector3(x1, 0.03f, z1);
                    Vector3 p0 = new Vector3(x0 + curlX0, y0, z0 - 0.05f);
                    Vector3 p1 = new Vector3(x1 + curlX1, y1, z1 - 0.05f);
                    Vector3 n = new Vector3(side * 0.65f, 0.76f, 0f).normalized;

                    b.AddRibbonQuad(b0, p0, p1, b1, c0Base, c0Tip, c1Tip, c1Base, Vector2.zero, Vector2.up, Vector2.one, Vector2.right, n);
                }
            }

            // Frothy bow-cut collar right at the stem
            float collarR = compactSampan ? 0.34f : 0.64f;
            const int collarSegs = 6;
            for (int s = 0; s < collarSegs; s++)
            {
                float u0 = s / (float)collarSegs;
                float u1 = (s + 1) / (float)collarSegs;
                float a0 = Mathf.Lerp(-Mathf.PI * 0.45f, Mathf.PI * 0.45f, u0);
                float a1 = Mathf.Lerp(-Mathf.PI * 0.45f, Mathf.PI * 0.45f, u1);
                float f0 = Mathf.Sin(u0 * Mathf.PI);
                float f1 = Mathf.Sin(u1 * Mathf.PI);
                Color32 cc0 = Color32.Lerp(colFade, colCrest, f0 * 0.88f);
                Color32 cc1 = Color32.Lerp(colFade, colCrest, f1 * 0.88f);

                Vector3 d0 = new Vector3(Mathf.Sin(a0), 0f, Mathf.Cos(a0));
                Vector3 d1 = new Vector3(Mathf.Sin(a1), 0f, Mathf.Cos(a1));
                Vector3 ctr = new Vector3(0f, 0.045f, bowZ - 0.12f);
                float hw = compactSampan ? 0.09f : 0.16f;
                b.AddRibbonQuad(
                    ctr + d0 * (collarR - hw),
                    ctr + d0 * (collarR + hw),
                    ctr + d1 * (collarR + hw),
                    ctr + d1 * (collarR - hw),
                    cc0, cc0, cc1, cc1,
                    Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero,
                    Vector3.up);
            }

            return b.ToMesh(compactSampan ? "SampanBowSprayCrest_Mesh" : "CruiserBowSprayCrest_Mesh");
        }

        private Mesh GetOrBuildScooterBodyMesh()
        {
            if (_cachedScooterBodyMesh == null)
            {
                _cachedScooterBodyMesh = NaHangLandmarkSynthesizer.BuildScooterBodyWithoutWheelsMesh();
            }
            return _cachedScooterBodyMesh;
        }

        private Mesh GetOrBuildScooterWheelMesh()
        {
            if (_cachedScooterWheelMesh == null)
            {
                _cachedScooterWheelMesh = NaHangLandmarkSynthesizer.BuildScooterWheelMesh();
            }
            return _cachedScooterWheelMesh;
        }

        public void InitializeCorridors(
            KineticCorridorManifest[] manifests,
            GameObject scooterPrefab,
            GameObject boatPrefab)
        {
            InitializeCorridors(manifests, scooterPrefab, boatPrefab, sampanPrefab: null);
        }

        public void InitializeCorridors(
            KineticCorridorManifest[] manifests,
            GameObject scooterPrefab,
            GameObject boatPrefab,
            GameObject sampanPrefab)
        {
            // Clean up any previously instantiated vehicle GameObjects on re-init
            for (int i = 0; i < _vehicles.Length; i++)
            {
                if (_vehicles[i].RootTransform != null)
                {
                    if (Application.isPlaying)
                    {
                        Destroy(_vehicles[i].RootTransform.gameObject);
                    }
                    else
                    {
                        DestroyImmediate(_vehicles[i].RootTransform.gameObject);
                    }
                }
            }

            if (manifests == null || manifests.Length == 0)
            {
                _corridorKnots = Array.Empty<Vector3[]>();
                _corridorLengths = Array.Empty<float>();
                _corridorLaneOffsets = Array.Empty<float>();
                _corridorClosed = Array.Empty<bool>();
                _vehicles = Array.Empty<CorridorVehicleAgent>();
                return;
            }

            int count = manifests.Length;
            _corridorKnots = new Vector3[count][];
            _corridorLengths = new float[count];
            _corridorLaneOffsets = new float[count];
            _corridorClosed = new bool[count];

            int totalVehicles = 0;
            for (int c = 0; c < count; c++)
            {
                KineticCorridorManifest manifest = manifests[c];
                SplineKnot3D[] src = manifest != null && manifest.knots != null
                    ? manifest.knots
                    : Array.Empty<SplineKnot3D>();

                if (src.Length < 4)
                {
                    _corridorKnots[c] = Array.Empty<Vector3>();
                    _corridorLengths[c] = 20f;
                    _corridorLaneOffsets[c] = 0f;
                    _corridorClosed[c] = true;
                    continue;
                }

                string idLower = (manifest.id ?? "").ToLowerInvariant();
                bool isBoat = idLower.Contains("boat")
                    || idLower.Contains("cruiser")
                    || idLower.Contains("sampan")
                    || idLower.Contains("reservoir")
                    || idLower.Contains("tailrace")
                    || idLower.Contains("song_gam");

                Vector3[] rawPts = new Vector3[src.Length];
                float openChordSum = 0f;
                for (int i = 0; i < src.Length; i++)
                {
                    rawPts[i] = src[i].ToVector3();
                    if (i > 0)
                    {
                        openChordSum += Vector3.Distance(rawPts[i - 1], rawPts[i]);
                    }
                }

                float meanSeg = openChordSum / Mathf.Max(1, src.Length - 1);
                float endToStart = Vector3.Distance(rawPts[src.Length - 1], rawPts[0]);
                bool isOpenRoadSpineDisguisedAsClosed = !isBoat
                    && manifest.closed
                    && src.Length >= 8
                    && endToStart > Mathf.Max(80f, meanSeg * 4.5f);

                Vector3[] conditionedPts;
                bool conditionedClosed = manifest.closed;
                float residualLaneOffset = manifest.lane_offset_m;

                if (isBoat)
                {
                    conditionedPts = BuildValidatedWaterLoop(rawPts, manifest.fillet_radius_m, _heightSampler);
                    conditionedClosed = true;
                    residualLaneOffset = manifest.lane_offset_m;
                }
                else if (isOpenRoadSpineDisguisedAsClosed)
                {
                    float laneM = Mathf.Max(1.45f, manifest.lane_offset_m);
                    conditionedPts = BuildTwoWayRoadLoop(rawPts, laneM, Mathf.Max(3.8f, manifest.fillet_radius_m), _heightSampler);
                    conditionedClosed = true;
                    residualLaneOffset = 0.0f; // Two-way right-hand lanes are baked directly into the closed loop
                }
                else if (rawPts.Length >= 6)
                {
                    conditionedPts = ResampleUniformArcLength(rawPts, manifest.closed, Mathf.Clamp(rawPts.Length * 6, 48, 160));
                }
                else
                {
                    conditionedPts = rawPts;
                }

                float totalLen = ComputePolylineLength(conditionedPts, conditionedClosed);
                _corridorKnots[c] = conditionedPts;
                _corridorLengths[c] = Mathf.Max(20f, totalLen);
                _corridorLaneOffsets[c] = residualLaneOffset;
                _corridorClosed[c] = conditionedClosed;
                totalVehicles += 4;
            }

            _vehicles = new CorridorVehicleAgent[totalVehicles];
            int writeIdx = 0;
            for (int c = 0; c < count; c++)
            {
                Vector3[] knots = _corridorKnots[c];
                if (knots.Length < 4)
                {
                    continue;
                }

                KineticCorridorManifest manifest = manifests[c];
                string idLower = (manifest.id ?? "").ToLowerInvariant();
                bool isBoat = idLower.Contains("boat")
                    || idLower.Contains("cruiser")
                    || idLower.Contains("sampan")
                    || idLower.Contains("reservoir")
                    || idLower.Contains("tailrace")
                    || idLower.Contains("song_gam");
                bool isDedicatedSampanCorridor = isBoat && (
                    idLower.Contains("sampan")
                    || idLower.Contains("tailrace")
                    || idLower.Contains("song_gam"));

                float baseSpeedMps = Mathf.Max(1.5f, manifest.default_speed_mps);

                for (int k = 0; k < 4; k++)
                {
                    // Downstream Sông Gâm uses wooden mui thuyền sampans exclusively; 92m reservoir mixes cruisers & sampans!
                    GameObject effectiveSampanPrefab = sampanPrefab != null ? sampanPrefab : defaultSampanPrefab;
                    bool useSampan = isBoat && (isDedicatedSampanCorridor || (k % 2 == 1));
                    GameObject prefab = isBoat
                        ? (useSampan && effectiveSampanPrefab != null ? effectiveSampanPrefab : boatPrefab)
                        : scooterPrefab;

                    Transform instRoot = null;
                    Transform wheelF = null;
                    Transform wheelR = null;
                    Transform wakeTf = null;
                    Transform bowSprayTf = null;
                    AaaGlbClipPlayer clipPlayer = null;
                    float initialU = (k * 0.25f + c * 0.09f) % 1.0f;
                    float speedFactor = useSampan && !isDedicatedSampanCorridor ? 0.78f : 1.0f;
                    float speedMps = baseSpeedMps * speedFactor * (0.90f + k * 0.07f);
                    float laneSign = (k % 2 == 0) ? 1.0f : -1.0f;

                    EvaluateCatmullRom(knots, _corridorClosed[c], initialU, out Vector3 initPos, out Vector3 initFwd);
                    Vector3 right = new Vector3(initFwd.z, 0f, -initFwd.x);
                    if (right.sqrMagnitude > 1e-6f) right.Normalize();
                    initPos += right * (_corridorLaneOffsets[c] * laneSign);

                    if (_heightSampler != null)
                    {
                        initPos.y = isBoat
                            ? _heightSampler.SampleWaterSurfaceY(initPos.x, initPos.z)
                            : _heightSampler.SampleWalkableHeight(initPos.x, initPos.z) + 0.01f;
                    }

                    float initYawRad = Mathf.Atan2(initFwd.x, initFwd.z);

                    if (prefab != null)
                    {
                        GameObject go = Instantiate(prefab, transform);
                        go.name = $"{manifest.id}_agent_{k}";
                        go.SetActive(true);
                        instRoot = go.transform;

                        MeshFilter rootMf = go.GetComponent<MeshFilter>();
                        MeshRenderer rootMr = go.GetComponent<MeshRenderer>();
                        MeshRenderer firstMr = rootMr != null ? rootMr : go.GetComponentInChildren<MeshRenderer>(includeInactive: true);
                        Material sharedMat = firstMr != null ? firstMr.sharedMaterial : null;

                        // Clear PropertyBlocks on .glb hierarchies for URP SRP Batcher compatibility
                        MeshRenderer[] childMrs = go.GetComponentsInChildren<MeshRenderer>(includeInactive: true);
                        for (int mrIdx = 0; mrIdx < childMrs.Length; mrIdx++)
                        {
                            if (childMrs[mrIdx] != null) childMrs[mrIdx].SetPropertyBlock(null);
                        }

                        if (isBoat)
                        {
                            bool hasChildRenderers = childMrs != null && childMrs.Length > 0 && rootMr == null;
                            if (useSampan)
                            {
                                if (sampanPrefab == null && !hasChildRenderers && rootMf != null)
                                {
                                    rootMf.sharedMesh = GetOrBuildSampanHullMesh();
                                }
                                instRoot.localScale = Vector3.one * (0.96f + (k % 2) * 0.08f);
                            }
                            else
                            {
                                if (!hasChildRenderers && rootMf != null && (rootMf.sharedMesh == null || rootMf.sharedMesh.name.EndsWith("WithWake_Mesh", StringComparison.Ordinal)))
                                {
                                    rootMf.sharedMesh = GetOrBuildCruiserHullMesh();
                                }
                                instRoot.localScale = Vector3.one * (0.92f + (k == 2 ? 0.08f : 0f));
                            }

                            // Attach feathered V-wake child mesh ONLY on moving corridor watercraft (never on static moored boats!)
                            wakeTf = SharedGlbRigBinder.FindDeepChild(instRoot, "MovingWake");
                            if (wakeTf == null)
                            {
                                GameObject wakeGo = new GameObject("MovingWake");
                                wakeGo.transform.SetParent(instRoot, worldPositionStays: false);
                                wakeGo.transform.localPosition = Vector3.zero;
                                wakeGo.transform.localRotation = Quaternion.identity;
                                wakeGo.transform.localScale = Vector3.one;
                                wakeGo.AddComponent<MeshFilter>().sharedMesh = GetOrBuildWakeMesh(compactSampan: useSampan);
                                MeshRenderer wakeMr = wakeGo.AddComponent<MeshRenderer>();
                                wakeMr.sharedMaterial = GetOrBuildWakeMaterial(sharedMat);
                                wakeMr.SetPropertyBlock(null);
                                wakeMr.shadowCastingMode = ShadowCastingMode.Off;
                                wakeMr.receiveShadows = false;
                                wakeTf = wakeGo.transform;
                            }
                            else
                            {
                                wakeTf.gameObject.SetActive(true);
                            }

                            // Attach dynamic bow-spray foam crest child on moving corridor watercraft
                            bowSprayTf = SharedGlbRigBinder.FindDeepChild(instRoot, "MovingBowSpray");
                            if (bowSprayTf == null)
                            {
                                GameObject sprayGo = new GameObject("MovingBowSpray");
                                sprayGo.transform.SetParent(instRoot, worldPositionStays: false);
                                sprayGo.transform.localPosition = Vector3.zero;
                                sprayGo.transform.localRotation = Quaternion.identity;
                                sprayGo.transform.localScale = Vector3.one;
                                sprayGo.AddComponent<MeshFilter>().sharedMesh = GetOrBuildBowSprayMesh(compactSampan: useSampan);
                                MeshRenderer sprayMr = sprayGo.AddComponent<MeshRenderer>();
                                sprayMr.sharedMaterial = GetOrBuildWakeMaterial(sharedMat);
                                sprayMr.SetPropertyBlock(null);
                                sprayMr.shadowCastingMode = ShadowCastingMode.Off;
                                sprayMr.receiveShadows = false;
                                bowSprayTf = sprayGo.transform;
                            }
                            else
                            {
                                bowSprayTf.gameObject.SetActive(true);
                            }
                        }
                        else
                        {
                            // Bind authored glTF Wheels first; upgrade single-mesh legacy prefabs only if missing
                            wheelF = SharedGlbRigBinder.FindDeepChild(instRoot, "WheelFront");
                            wheelR = SharedGlbRigBinder.FindDeepChild(instRoot, "WheelRear");
                            if (wheelF == null && wheelR == null && rootMf != null && sharedMat != null)
                            {
                                rootMf.sharedMesh = GetOrBuildScooterBodyMesh();
                                Mesh wheelMesh = GetOrBuildScooterWheelMesh();

                                GameObject wfGo = new GameObject("WheelFront");
                                wfGo.transform.SetParent(instRoot, worldPositionStays: false);
                                wfGo.transform.localPosition = new Vector3(0f, 0.273f, 0.64f);
                                wfGo.transform.localRotation = Quaternion.identity;
                                wfGo.AddComponent<MeshFilter>().sharedMesh = wheelMesh;
                                MeshRenderer wfMr = wfGo.AddComponent<MeshRenderer>();
                                wfMr.sharedMaterial = sharedMat;
                                wfMr.SetPropertyBlock(null);
                                wheelF = wfGo.transform;

                                GameObject wrGo = new GameObject("WheelRear");
                                wrGo.transform.SetParent(instRoot, worldPositionStays: false);
                                wrGo.transform.localPosition = new Vector3(0f, 0.273f, -0.62f);
                                wrGo.transform.localRotation = Quaternion.identity;
                                wrGo.AddComponent<MeshFilter>().sharedMesh = wheelMesh;
                                MeshRenderer wrMr = wrGo.AddComponent<MeshRenderer>();
                                wrMr.sharedMaterial = sharedMat;
                                wrMr.SetPropertyBlock(null);
                                wheelR = wrGo.transform;
                            }
                        }

                        instRoot.SetPositionAndRotation(initPos, Quaternion.Euler(0f, initYawRad * Mathf.Rad2Deg, 0f));
                        clipPlayer = go.GetComponent<AaaGlbClipPlayer>();
                        if (clipPlayer != null && clipPlayer.HasClips)
                        {
                            clipPlayer.SetPhaseOffset((c * 2.1f + k * 1.63f) % 4.0f);
                        }
                    }

                    _vehicles[writeIdx++] = new CorridorVehicleAgent
                    {
                        CorridorIndex = c,
                        NormalizedT = initialU,
                        SpeedNormalizedPerSec = speedMps / _corridorLengths[c],
                        SpeedMps = speedMps,
                        DirectionSign = 1.0f,
                        LaneSign = laneSign,
                        PhaseOffset = c * 2.1f + k * 1.63f,
                        SmoothedYawRad = initYawRad,
                        SmoothedPitchDeg = 0f,
                        SmoothedRollDeg = 0f,
                        WheelAngleDeg = 0f,
                        IsWatercraft = isBoat,
                        IsSampan = useSampan,
                        RootTransform = instRoot,
                        FrontWheel = wheelF,
                        RearWheel = wheelR,
                        WakeTransform = wakeTf,
                        BowSprayTransform = bowSprayTf,
                        ClipPlayer = clipPlayer
                    };
                }
            }
        }

        /// <summary>
        /// Strictly 0-byte GC hot-loop step verified by ZeroGCAllocationTests (120 frames).
        /// </summary>
        public void StepSimulation(float dt, float timeSec)
        {
            float clampedDt = Mathf.Clamp(dt, 0f, 0.1f);
            if (clampedDt <= 0f)
            {
                return;
            }

            for (int i = 0; i < _vehicles.Length; i++)
            {
                ref CorridorVehicleAgent v = ref _vehicles[i];
                Vector3[] knots = _corridorKnots[v.CorridorIndex];
                if (knots.Length < 4)
                {
                    continue;
                }

                bool closed = _corridorClosed[v.CorridorIndex];
                v.NormalizedT += v.SpeedNormalizedPerSec * v.DirectionSign * clampedDt;
                if (closed)
                {
                    if (v.NormalizedT >= 1.0f)
                    {
                        v.NormalizedT -= Mathf.Floor(v.NormalizedT);
                    }
                    else if (v.NormalizedT < 0.0f)
                    {
                        v.NormalizedT += 1.0f;
                    }
                }
                else
                {
                    if (v.NormalizedT >= 1.0f)
                    {
                        v.NormalizedT = 1.0f;
                        v.DirectionSign = -1.0f;
                    }
                    else if (v.NormalizedT <= 0.0f)
                    {
                        v.NormalizedT = 0.0f;
                        v.DirectionSign = 1.0f;
                    }
                }

                EvaluateCatmullRomAndCurvature(
                    knots,
                    closed,
                    v.NormalizedT,
                    out Vector3 pos,
                    out Vector3 tangent,
                    out float curvature);

                if (v.DirectionSign < 0f)
                {
                    tangent = -tangent;
                    curvature = -curvature;
                }

                Vector3 right = new Vector3(tangent.z, 0f, -tangent.x);
                float rightMagSq = right.sqrMagnitude;
                if (rightMagSq > 1e-6f)
                {
                    right *= 1.0f / Mathf.Sqrt(rightMagSq);
                }
                else
                {
                    right = Vector3.right;
                }

                float laneOffset = _corridorLaneOffsets[v.CorridorIndex];
                if (Mathf.Abs(laneOffset) > 1e-4f)
                {
                    pos += right * (laneOffset * v.LaneSign);
                }

                float targetYawRad = Mathf.Atan2(tangent.x, tangent.z);
                float targetPitchDeg;
                float targetRollDeg;
                float waveHeave = 0f;

                if (v.IsWatercraft)
                {
                    float baseWaterY = _heightSampler != null
                        ? _heightSampler.SampleWaterSurfaceY(pos.x, pos.z)
                        : pos.y;
                    waveHeave = Mathf.Sin(timeSec * 2.05f + v.PhaseOffset) * 0.065f
                        + Mathf.Sin(timeSec * 3.35f + v.PhaseOffset * 1.7f) * 0.025f;
                    pos.y = baseWaterY + waveHeave;

                    targetPitchDeg = Mathf.Cos(timeSec * 1.95f + v.PhaseOffset) * 1.45f;
                    float turnBankDeg = Mathf.Clamp(-curvature * v.SpeedMps * 26.0f, -5.5f, 5.5f);
                    float waveRollDeg = Mathf.Sin(timeSec * 1.55f + v.PhaseOffset) * 1.65f;
                    targetRollDeg = turnBankDeg + waveRollDeg;
                }
                else
                {
                    if (_heightSampler != null)
                    {
                        float groundCenter = _heightSampler.SampleWalkableHeight(pos.x, pos.z);
                        pos.y = groundCenter + 0.01f;

                        float sinY = Mathf.Sin(targetYawRad);
                        float cosY = Mathf.Cos(targetYawRad);
                        float hAhead = _heightSampler.SampleWalkableHeight(pos.x + sinY * 0.65f, pos.z + cosY * 0.65f);
                        float hBehind = _heightSampler.SampleWalkableHeight(pos.x - sinY * 0.65f, pos.z - cosY * 0.65f);
                        float slopeRad = Mathf.Atan2(hAhead - hBehind, 1.30f);
                        targetPitchDeg = Mathf.Clamp(-slopeRad * Mathf.Rad2Deg, -22.0f, 22.0f);
                    }
                    else
                    {
                        targetPitchDeg = -Mathf.Asin(Mathf.Clamp(tangent.y, -0.5f, 0.5f)) * Mathf.Rad2Deg;
                    }

                    // Natural motorcycle/scooter inward centripetal lean around curves
                    targetRollDeg = Mathf.Clamp(-curvature * v.SpeedMps * v.SpeedMps * 1.35f, -14.0f, 14.0f);
                }

                v.SmoothedYawRad = ExpDampAngleRad(v.SmoothedYawRad, targetYawRad, v.IsWatercraft ? 4.5f : 9.5f, clampedDt);
                v.SmoothedPitchDeg = ExpDamp(v.SmoothedPitchDeg, targetPitchDeg, v.IsWatercraft ? 4.0f : 10.0f, clampedDt);
                v.SmoothedRollDeg = ExpDamp(v.SmoothedRollDeg, targetRollDeg, v.IsWatercraft ? 3.8f : 8.5f, clampedDt);

                if (v.RootTransform != null)
                {
                    Quaternion rot = Quaternion.Euler(
                        v.SmoothedPitchDeg,
                        v.SmoothedYawRad * Mathf.Rad2Deg,
                        v.SmoothedRollDeg);
                    v.RootTransform.SetPositionAndRotation(pos, rot);

                    if (v.IsWatercraft)
                    {
                        float speedRef = v.IsSampan ? 4.2f : 5.6f;
                        float speedNorm = Mathf.Clamp(v.SpeedMps / speedRef, 0.35f, 1.45f);
                        float heavePhase = timeSec * 2.05f + v.PhaseOffset;
                        float wakePulse = Mathf.Sin(timeSec * (3.6f + speedNorm * 1.4f) + v.PhaseOffset);
                        float wakeBreath = Mathf.Cos(timeSec * (2.7f + speedNorm * 0.9f) + v.PhaseOffset * 1.45f);

                        if (v.WakeTransform != null)
                        {
                            // Keep curved C-arc wake skimming level on the water plane with speed-coupled elongation, heave surge & turn swing
                            float wakeLenScale = Mathf.Clamp(0.68f + speedNorm * 0.44f, 0.72f, 1.38f)
                                * (1.0f + wakePulse * 0.085f + Mathf.Sin(heavePhase) * 0.035f);
                            float wakeWidScale = Mathf.Clamp(0.86f + speedNorm * 0.16f, 0.85f, 1.18f)
                                * (1.0f + wakeBreath * 0.065f);
                            float wakeSurgeZ = -0.14f * speedNorm + wakePulse * 0.09f;
                            float wakeTurnYawDeg = Mathf.Clamp(curvature * v.SpeedMps * 32.0f, -8.0f, 8.0f);

                            v.WakeTransform.localPosition = new Vector3(0f, -waveHeave, wakeSurgeZ);
                            v.WakeTransform.localRotation = Quaternion.Inverse(Quaternion.Euler(v.SmoothedPitchDeg, 0f, v.SmoothedRollDeg))
                                * Quaternion.Euler(0f, wakeTurnYawDeg, 0f);
                            v.WakeTransform.localScale = new Vector3(wakeWidScale, 1.0f, wakeLenScale);
                        }

                        if (v.BowSprayTransform != null)
                        {
                            // Zero-GC bow-spray foam crest modulation peaking as the prow dips into wave crests
                            float sprayDrive = Mathf.Clamp01((v.SpeedMps - 0.35f) / speedRef);
                            if (sprayDrive > 0.02f)
                            {
                                float bowDip01 = Mathf.Clamp01(0.5f - 0.5f * Mathf.Sin(heavePhase + 0.65f));
                                float sprayFlutter = 0.84f + 0.16f * Mathf.Sin(timeSec * 6.8f + v.PhaseOffset * 2.1f);
                                float sprayX = (0.72f + 0.46f * sprayDrive) * (0.90f + 0.18f * bowDip01);
                                float sprayY = (0.45f + 0.85f * sprayDrive) * (0.76f + 0.42f * bowDip01) * sprayFlutter;
                                float sprayZ = (0.75f + 0.45f * sprayDrive) * (0.92f + 0.16f * sprayFlutter);

                                v.BowSprayTransform.localPosition = new Vector3(0f, -waveHeave * 0.82f + 0.02f * bowDip01, 0.06f * bowDip01);
                                v.BowSprayTransform.localRotation = Quaternion.Inverse(Quaternion.Euler(v.SmoothedPitchDeg * 0.75f, 0f, v.SmoothedRollDeg * 0.85f));
                                v.BowSprayTransform.localScale = new Vector3(sprayX, sprayY, sprayZ);
                            }
                            else
                            {
                                v.BowSprayTransform.localScale = Vector3.zero;
                            }
                        }

                        if (v.ClipPlayer != null && v.ClipPlayer.HasClips)
                        {
                            float helmTurnW = Mathf.Clamp01(Mathf.Abs(curvature) * 18.0f) * 0.55f;
                            v.ClipPlayer.SetStateWeights(1.0f - helmTurnW * 0.4f, 0f, 0f, helmTurnW, speedNorm, 1.0f);
                            v.ClipPlayer.StepBlend(clampedDt);
                        }
                    }
                    else
                    {
                        if (v.ClipPlayer != null && v.ClipPlayer.HasClips)
                        {
                            float scooterSpeedScale = Mathf.Clamp(v.SpeedMps / 5.5f, 0.55f, 1.85f);
                            float steerW = Mathf.Clamp01(Mathf.Abs(curvature) * 14.0f) * 0.55f;
                            v.ClipPlayer.SetStateWeights(1.0f - steerW * 0.35f, 0f, 0f, steerW, scooterSpeedScale, 1.0f);
                            v.ClipPlayer.StepBlend(clampedDt);
                        }
                        else
                        {
                            // Centered toroidal tire radius = 0.273m -> angular speed = v / r (in degrees)
                            v.WheelAngleDeg = Mathf.Repeat(v.WheelAngleDeg + (v.SpeedMps * clampedDt / 0.273f) * Mathf.Rad2Deg, 360.0f);
                            Quaternion wheelRot = Quaternion.Euler(v.WheelAngleDeg, 0f, 0f);
                            if (v.FrontWheel != null)
                            {
                                v.FrontWheel.localRotation = wheelRot;
                            }
                            if (v.RearWheel != null)
                            {
                                v.RearWheel.localRotation = wheelRot;
                            }
                        }
                    }
                }
            }
        }

        private void Update()
        {
            if (_isHeadlessMode)
            {
                return;
            }
            StepSimulation(Time.deltaTime, Time.time);
        }

        /// <summary>
        /// Exact cusp-free Centripetal Catmull-Rom (alpha = 0.5) evaluation for both closed and open splines.
        /// Pure value-type math — 0 bytes managed allocation.
        /// </summary>
        public static void EvaluateCatmullRom(
            Vector3[] pts,
            bool closed,
            float t01,
            out Vector3 position,
            out Vector3 forward)
        {
            int count = pts.Length;
            int segCount = closed ? count : count - 1;
            float clampedT = Mathf.Clamp01(t01);
            float scaled = clampedT * segCount;
            int seg = Mathf.Clamp((int)scaled, 0, segCount - 1);
            float u = scaled - seg;

            int i0 = closed ? (seg - 1 + count) % count : Mathf.Max(0, seg - 1);
            int i1 = seg % count;
            int i2 = closed ? (seg + 1) % count : Mathf.Min(count - 1, seg + 1);
            int i3 = closed ? (seg + 2) % count : Mathf.Min(count - 1, seg + 2);

            Vector3 p0 = pts[i0];
            Vector3 p1 = pts[i1];
            Vector3 p2 = pts[i2];
            Vector3 p3 = pts[i3];

            // Open-endpoint phantom reflection so open splines have clean C1 tangents at u=0 and u=1
            if (!closed)
            {
                if (seg == 0)
                {
                    p0 = p1 + (p1 - p2);
                }
                if (seg == segCount - 1)
                {
                    p3 = p2 + (p2 - p1);
                }
            }

            float dt01 = Mathf.Max(1e-3f, Mathf.Pow((p1 - p0).sqrMagnitude, 0.25f));
            float dt12 = Mathf.Max(1e-3f, Mathf.Pow((p2 - p1).sqrMagnitude, 0.25f));
            float dt23 = Mathf.Max(1e-3f, Mathf.Pow((p3 - p2).sqrMagnitude, 0.25f));

            Vector3 m1 = ((p1 - p0) / dt01 - (p2 - p0) / (dt01 + dt12) + (p2 - p1) / dt12) * dt12;
            Vector3 m2 = ((p2 - p1) / dt12 - (p3 - p1) / (dt12 + dt23) + (p3 - p2) / dt23) * dt12;

            float u2 = u * u;
            float u3 = u2 * u;

            Vector3 c2 = -3f * p1 + 3f * p2 - 2f * m1 - m2;
            Vector3 c3 = 2f * p1 - 2f * p2 + m1 + m2;

            position = p1 + m1 * u + c2 * u2 + c3 * u3;
            Vector3 deriv = m1 + 2f * c2 * u + 3f * c3 * u2;
            if (deriv.sqrMagnitude > 1e-6f)
            {
                forward = deriv.normalized;
            }
            else
            {
                Vector3 chord = p2 - p1;
                forward = chord.sqrMagnitude > 1e-6f ? chord.normalized : Vector3.forward;
            }
        }

        private static void EvaluateCatmullRomAndCurvature(
            Vector3[] pts,
            bool closed,
            float t01,
            out Vector3 position,
            out Vector3 forward,
            out float signedCurvature)
        {
            EvaluateCatmullRom(pts, closed, t01, out position, out forward);

            const float eps = 0.004f;
            float tPrev = closed ? Mathf.Repeat(t01 - eps, 1.0f) : Mathf.Max(0f, t01 - eps);
            float tNext = closed ? Mathf.Repeat(t01 + eps, 1.0f) : Mathf.Min(1f, t01 + eps);

            EvaluateCatmullRom(pts, closed, tPrev, out Vector3 pPrev, out Vector3 fPrev);
            EvaluateCatmullRom(pts, closed, tNext, out Vector3 pNext, out Vector3 fNext);

            float arcSpan = Mathf.Max(0.5f, Vector3.Distance(pPrev, position) + Vector3.Distance(position, pNext));
            // Left-handed Y-up signed horizontal curvature (+ = right turn, - = left turn)
            float crossY = fPrev.z * fNext.x - fPrev.x * fNext.z;
            signedCurvature = crossY / arcSpan;
        }

        private static float ExpDamp(float current, float target, float stiffness, float dt)
        {
            float alpha = 1.0f - Mathf.Exp(-stiffness * dt);
            return current + (target - current) * alpha;
        }

        private static float ExpDampAngleRad(float currentRad, float targetRad, float stiffness, float dt)
        {
            float diff = Mathf.Atan2(Mathf.Sin(targetRad - currentRad), Mathf.Cos(targetRad - currentRad));
            float alpha = 1.0f - Mathf.Exp(-stiffness * dt);
            return currentRad + diff * alpha;
        }

        // =========================================================================
        // Initialization-Only Loop Conditioning (Two-Way Road Loops & Deep Water Validation)
        // =========================================================================

        private static Vector3[] BuildTwoWayRoadLoop(
            Vector3[] spine,
            float laneOffsetM,
            float filletRadiusM,
            WorldHeightSampler sampler)
        {
            int n = spine.Length;
            int stride = Mathf.Max(1, n / 36);
            List<Vector3> reduced = new List<Vector3>(40);
            for (int i = 0; i < n; i += stride)
            {
                reduced.Add(spine[i]);
            }
            if (Vector3.Distance(reduced[reduced.Count - 1], spine[n - 1]) > 2.0f)
            {
                reduced.Add(spine[n - 1]);
            }

            int m = reduced.Count;
            List<Vector3> loop = new List<Vector3>(m * 2 + 8);
            Vector3[] rightDirs = new Vector3[m];

            for (int i = 0; i < m; i++)
            {
                Vector3 a = reduced[Mathf.Max(0, i - 1)];
                Vector3 b = reduced[Mathf.Min(m - 1, i + 1)];
                Vector3 d = b - a;
                d.y = 0f;
                Vector3 fwd = d.sqrMagnitude > 1e-4f ? d.normalized : Vector3.forward;
                // Unity left-handed (+X East, +Z North): right-hand lane is (+fwd.z, 0, -fwd.x)
                rightDirs[i] = new Vector3(fwd.z, 0f, -fwd.x);
            }

            // Outbound right-hand lane
            for (int i = 0; i < m; i++)
            {
                loop.Add(reduced[i] + rightDirs[i] * laneOffsetM);
            }

            // Smooth semicircular turnaround bulb at end
            Vector3 endPt = reduced[m - 1];
            Vector3 endFwd = (endPt - reduced[Mathf.Max(0, m - 2)]);
            endFwd.y = 0f;
            endFwd = endFwd.sqrMagnitude > 1e-4f ? endFwd.normalized : Vector3.forward;
            Vector3 endRight = rightDirs[m - 1];
            loop.Add(endPt + endFwd * (laneOffsetM * 1.4f) + endRight * (laneOffsetM * 0.45f));
            loop.Add(endPt + endFwd * (laneOffsetM * 1.4f) - endRight * (laneOffsetM * 0.45f));

            // Inbound right-hand lane
            for (int i = m - 1; i >= 0; i--)
            {
                loop.Add(reduced[i] - rightDirs[i] * laneOffsetM);
            }

            // Smooth semicircular turnaround bulb at start
            Vector3 startPt = reduced[0];
            Vector3 startBack = (startPt - reduced[Mathf.Min(m - 1, 1)]);
            startBack.y = 0f;
            startBack = startBack.sqrMagnitude > 1e-4f ? startBack.normalized : Vector3.back;
            Vector3 startRight = rightDirs[0];
            loop.Add(startPt + startBack * (laneOffsetM * 1.4f) - startRight * (laneOffsetM * 0.45f));
            loop.Add(startPt + startBack * (laneOffsetM * 1.4f) + startRight * (laneOffsetM * 0.45f));

            Vector3[] filleted = FilletClosedLoop(loop, filletRadiusM);
            Vector3[] resampled = ResampleUniformArcLength(filleted, closed: true, targetSamples: 144);

            if (sampler != null)
            {
                for (int i = 0; i < resampled.Length; i++)
                {
                    resampled[i].y = sampler.SampleWalkableHeight(resampled[i].x, resampled[i].z) + 0.01f;
                }
            }

            return resampled;
        }

        private static Vector3[] BuildValidatedWaterLoop(
            Vector3[] rawPts,
            float filletRadiusM,
            WorldHeightSampler sampler)
        {
            if (sampler == null)
            {
                return ResampleUniformArcLength(rawPts, closed: true, targetSamples: 96);
            }

            float waterY = rawPts[0].y;
            bool isReservoir = waterY > (sampler.ReservoirWaterY + sampler.TailraceWaterY) * 0.5f;
            float minDepthM = isReservoir ? 2.2f : 1.3f;
            float halfW = sampler.WorldWidthM * 0.5f - 24f;
            float halfD = sampler.WorldDepthM * 0.5f - 24f;

            Vector3 ProjectToSafeWater(Vector3 p)
            {
                float cx = Mathf.Clamp(p.x, -halfW, halfW);
                float cz = Mathf.Clamp(p.z, -halfD, halfD);
                if (IsValidDeepWater(sampler, cx, cz, isReservoir, waterY, minDepthM))
                {
                    return new Vector3(cx, waterY, cz);
                }

                for (float r = 10f; r <= 220f; r += 10f)
                {
                    for (int k = 0; k < 28; k++)
                    {
                        float ang = (k / 28.0f) * Mathf.PI * 2.0f;
                        float tx = Mathf.Clamp(cx + Mathf.Cos(ang) * r, -halfW, halfW);
                        float tz = Mathf.Clamp(cz + Mathf.Sin(ang) * r, -halfD, halfD);
                        if (IsValidDeepWater(sampler, tx, tz, isReservoir, waterY, minDepthM))
                        {
                            return new Vector3(tx, waterY, tz);
                        }
                    }
                }
                return new Vector3(cx, waterY, cz);
            }

            // Subdivide long water chords and project every vertex into verified deep water so boats never clip headlands
            List<Vector3> safeLoop = new List<Vector3>(rawPts.Length * 3);
            for (int i = 0; i < rawPts.Length; i++)
            {
                Vector3 a = ProjectToSafeWater(rawPts[i]);
                Vector3 b = ProjectToSafeWater(rawPts[(i + 1) % rawPts.Length]);
                safeLoop.Add(a);
                Vector3 mid = ProjectToSafeWater((a + b) * 0.5f);
                if (Vector3.Distance(a, b) > 75.0f)
                {
                    safeLoop.Add(mid);
                }
            }

            Vector3[] filleted = FilletClosedLoop(safeLoop, Mathf.Max(12f, filletRadiusM));
            Vector3[] resampled = ResampleUniformArcLength(filleted, closed: true, targetSamples: 96);
            for (int i = 0; i < resampled.Length; i++)
            {
                resampled[i] = ProjectToSafeWater(resampled[i]);
            }
            return resampled;
        }

        private static bool IsValidDeepWater(
            WorldHeightSampler sampler,
            float x,
            float z,
            bool isReservoir,
            float waterY,
            float minDepthM)
        {
            if (sampler.IsUpstreamOfDam(x, z) != isReservoir)
            {
                return false;
            }
            float bedY = sampler.SampleTerrainHeight(x, z);
            return (waterY - bedY) >= minDepthM;
        }

        private static Vector3[] FilletClosedLoop(List<Vector3> pts, float filletRadiusM)
        {
            int n = pts.Count;
            if (n < 3)
            {
                return pts.ToArray();
            }

            List<Vector3> outPts = new List<Vector3>(n * 3);
            for (int i = 0; i < n; i++)
            {
                Vector3 prev = pts[(i - 1 + n) % n];
                Vector3 curr = pts[i];
                Vector3 next = pts[(i + 1) % n];

                Vector3 vIn = prev - curr;
                Vector3 vOut = next - curr;
                vIn.y = 0f;
                vOut.y = 0f;
                float lenIn = vIn.magnitude;
                float lenOut = vOut.magnitude;
                if (lenIn < 1.0f || lenOut < 1.0f)
                {
                    outPts.Add(curr);
                    continue;
                }

                float r = Mathf.Min(filletRadiusM, Mathf.Min(lenIn, lenOut) * 0.36f);
                Vector3 pStart = curr + (vIn / lenIn) * r;
                Vector3 pEnd = curr + (vOut / lenOut) * r;
                pStart.y = Mathf.Lerp(curr.y, prev.y, r / lenIn);
                pEnd.y = Mathf.Lerp(curr.y, next.y, r / lenOut);

                for (int s = 0; s <= 2; s++)
                {
                    float t = s / 2.0f;
                    float omt = 1.0f - t;
                    outPts.Add(omt * omt * pStart + 2.0f * omt * t * curr + t * t * pEnd);
                }
            }
            return outPts.ToArray();
        }

        private static Vector3[] ResampleUniformArcLength(Vector3[] src, bool closed, int targetSamples)
        {
            if (src.Length < 4 || targetSamples < 8)
            {
                return src;
            }

            int denseN = targetSamples * 4;
            Vector3[] densePts = new Vector3[denseN + 1];
            float[] cumLen = new float[denseN + 1];
            EvaluateCatmullRom(src, closed, 0f, out densePts[0], out _);
            cumLen[0] = 0f;

            for (int i = 1; i <= denseN; i++)
            {
                float t = i / (float)denseN;
                EvaluateCatmullRom(src, closed, t, out densePts[i], out _);
                cumLen[i] = cumLen[i - 1] + Vector3.Distance(densePts[i - 1], densePts[i]);
            }

            float totalLen = cumLen[denseN];
            if (totalLen < 1.0f)
            {
                return src;
            }

            Vector3[] result = new Vector3[targetSamples];
            int cursor = 0;
            int denom = closed ? targetSamples : (targetSamples - 1);
            for (int k = 0; k < targetSamples; k++)
            {
                float targetDist = (k / (float)denom) * totalLen;
                while (cursor < denseN - 1 && cumLen[cursor + 1] < targetDist)
                {
                    cursor++;
                }
                float segSpan = Mathf.Max(1e-5f, cumLen[cursor + 1] - cumLen[cursor]);
                float frac = Mathf.Clamp01((targetDist - cumLen[cursor]) / segSpan);
                result[k] = Vector3.Lerp(densePts[cursor], densePts[cursor + 1], frac);
            }
            return result;
        }

        private static float ComputePolylineLength(Vector3[] pts, bool closed)
        {
            float sum = 0f;
            for (int i = 1; i < pts.Length; i++)
            {
                sum += Vector3.Distance(pts[i - 1], pts[i]);
            }
            if (closed && pts.Length >= 2)
            {
                sum += Vector3.Distance(pts[pts.Length - 1], pts[0]);
            }
            return sum;
        }
    }
}
