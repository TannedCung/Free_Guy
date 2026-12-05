using System;
using FreeGuy.Atmosphere;
using FreeGuy.Mechanics;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-GC Unity 6 URP instanced atmospheric &amp; landmark VFX director for Na Hang.
    /// Reads <c>Resources/ghibli_vfx_spec.json</c> (with compiled Unity LH fallback defaults)
    /// and drives 7 pre-allocated pools via <c>Graphics.DrawMeshInstanced</c> using
    /// <c>FreeGuy/GhibliVfxBillboards</c>:
    /// 1. Windborne Hoa Ban petals &amp; bamboo leaves
    /// 2. Stilt-house cổ diêm woodsmoke, hearth-coupled forge chimney smoke &amp; distillery steam
    /// 3. La Cà Quán &amp; Na Hang Camping gouache campfires + crackling rising embers
    /// 4. Nocturnal amber lantern halos &amp; circling moths (gated by NocturnalGlowFactor)
    /// 5. Sông Gâm &amp; reservoir valley mist ribbons (peaking in morning_valley_mist)
    /// 6. Spillway ballistic spray droplets (coupled to DynamicSceneryAnimator.TainterGateOpening01)
    /// 7. Camera-anchored raindrop splash rings when RainIntensity &gt; 0.05
    /// </summary>
    public sealed class GhibliWorldVfxDirector : MonoBehaviour
    {
        public const string DefaultSpecResourceKey = "ghibli_vfx_spec";

        private const int MaxInstancesPerBatch = 1023;
        private const int FlamePlanesPerCampfire = 3;
        private const int MaxEmbersPerCampfire = 24;
        private const int MaxMothsCap = 36;

        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdVfxParams = Shader.PropertyToID("_VfxParams");
        private static readonly int IdVfxMode = Shader.PropertyToID("_VfxMode");
        private static readonly int IdSrcBlend = Shader.PropertyToID("_SrcBlend");
        private static readonly int IdDstBlend = Shader.PropertyToID("_DstBlend");

        #region JSON Schema DTOs (ghibli_vfx_spec.json)

        [Serializable]
        private sealed class VfxQualityTierDto
        {
            public int petals = 180;
            public int smokePuffs = 112;
            public int campfires = 2;
            public int lanternHalos = 42;
            public int valleyMistRibbons = 32;
            public int rainSplashes = 96;
            public int spillwayDroplets = 140;
        }

        [Serializable]
        private sealed class VfxQualityBudgetsDto
        {
            public VfxQualityTierDto fast = new VfxQualityTierDto
            {
                petals = 48,
                smokePuffs = 36,
                campfires = 2,
                lanternHalos = 16,
                valleyMistRibbons = 10,
                rainSplashes = 32,
                spillwayDroplets = 40
            };

            public VfxQualityTierDto balanced = new VfxQualityTierDto
            {
                petals = 110,
                smokePuffs = 72,
                campfires = 2,
                lanternHalos = 28,
                valleyMistRibbons = 20,
                rainSplashes = 64,
                spillwayDroplets = 90
            };

            public VfxQualityTierDto high = new VfxQualityTierDto
            {
                petals = 180,
                smokePuffs = 112,
                campfires = 2,
                lanternHalos = 42,
                valleyMistRibbons = 32,
                rainSplashes = 96,
                spillwayDroplets = 140
            };
        }

        [Serializable]
        private sealed class WoodsmokeEmitterDto
        {
            public string id;
            public string landmarkId;
            public float[] posXYZ;
            public float[] unityPosXYZ;
            public float radiusM = 0.65f;
            public float riseHeightM = 14.0f;
            public bool coupledToHearth;
            public bool isSteam;
        }

        [Serializable]
        private sealed class CampfireEmitterDto
        {
            public string id;
            public string landmarkId;
            public float[] posXYZ;
            public float[] unityPosXYZ;
            public float radiusM = 0.85f;
            public float flameHeightM = 1.65f;
            public float emberRate = 12.0f;
        }

        [Serializable]
        private sealed class LanternHaloAnchorDto
        {
            public string id;
            public float[] posXYZ;
            public float[] unityPosXYZ;
            public float radiusM = 2.4f;
            public string colorHex = "#ffbe63";
            public bool hasMoths = true;
        }

        [Serializable]
        private sealed class PetalAndLeafZoneDto
        {
            public string id;
            public float[] centerXZ;
            public float radiusM = 45.0f;
            public float minY = 48.0f;
            public float maxY = 74.0f;
            public string kind = "hoa_ban_petal";
        }

        [Serializable]
        private sealed class ValleyMistRibbonDto
        {
            public string id;
            public float[] posXYZ;
            public float[] unityPosXYZ;
            public float widthM = 48.0f;
            public float lengthM = 130.0f;
            public float yawRad;
        }

        [Serializable]
        private sealed class SpillwaySprayAnchorDto
        {
            public float[] lipPosXYZ;
            public float[] impactPosXYZ;
            public float curtainWidthM = 38.0f;
        }

        [Serializable]
        private sealed class GhibliVfxSpecDto
        {
            public string schemaVersion = "1.0.0";
            public string coordinateSystem = "unity_left_handed_y_up";
            public string regionSlug = "na_hang";
            public VfxQualityBudgetsDto qualityBudgets = new VfxQualityBudgetsDto();
            public WoodsmokeEmitterDto[] woodsmokeEmitters = Array.Empty<WoodsmokeEmitterDto>();
            public CampfireEmitterDto[] campfireEmitters = Array.Empty<CampfireEmitterDto>();
            public LanternHaloAnchorDto[] lanternHaloAnchors = Array.Empty<LanternHaloAnchorDto>();
            public PetalAndLeafZoneDto[] petalAndLeafZones = Array.Empty<PetalAndLeafZoneDto>();
            public ValleyMistRibbonDto[] valleyMistRibbons = Array.Empty<ValleyMistRibbonDto>();
            public SpillwaySprayAnchorDto spillwaySprayAnchor;
        }

        #endregion

        #region Pre-allocated Runtime Structs

        private struct PetalZoneData
        {
            public Vector2 CenterXZ;
            public float RadiusM;
            public float MinY;
            public float MaxY;
            public bool IsBambooLeaf;
        }

        private struct PetalParticle
        {
            public int ZoneIndex;
            public Vector3 Position;
            public float Age;
            public float Lifetime;
            public float Scale;
            public float Phase;
            public float FallSpeed;
            public float SwayFreq;
            public bool IsBambooLeaf;
            public Vector4 Tint;
        }

        private struct SmokeEmitterData
        {
            public Vector3 Origin;
            public float RadiusM;
            public float RiseHeightM;
            public bool CoupledToHearth;
            public bool IsSteam;
        }

        private struct SmokeParticle
        {
            public int EmitterIndex;
            public float Age;
            public float Lifetime;
            public float Phase;
            public float BaseScale;
            public float LateralBiasX;
            public float LateralBiasZ;
        }

        private struct CampfireData
        {
            public Vector3 Origin;
            public float RadiusM;
            public float FlameHeightM;
            public float EmberRate;
        }

        private struct EmberParticle
        {
            public int CampfireIndex;
            public float Age;
            public float Lifetime;
            public float Phase;
            public float SpiralRadius;
            public float RiseSpeed;
            public float Scale;
        }

        private struct LanternAnchorData
        {
            public Vector3 Position;
            public float RadiusM;
            public Vector4 Tint;
            public float Phase;
            public bool HasMoths;
        }

        private struct MothParticle
        {
            public int LanternIndex;
            public float OrbitRadius;
            public float OrbitSpeed;
            public float Phase;
            public float VerticalAmp;
            public float Scale;
        }

        private struct MistRibbonParticle
        {
            public Vector3 BasePos;
            public float WidthM;
            public float LengthM;
            public float YawDeg;
            public float Phase;
            public float DriftAmpM;
        }

        private struct SpillwayDropletParticle
        {
            public float Age;
            public float Lifetime;
            public float LateralFrac; // [-0.5 .. +0.5] across curtainWidthM
            public float ArcLiftM;
            public float Scale;
            public float Phase;
            public bool IsPlungeBurst;
        }

        private struct RainSplashParticle
        {
            public Vector3 Position;
            public float Age;
            public float Lifetime;
            public float MaxRadius;
            public float YawDeg;
        }

        #endregion

        [SerializeField] private GhibliAtmosphereController atmosphere;
        [SerializeField] private CoupledWorkshopController workshop;
        [SerializeField] private DynamicSceneryAnimator scenery;

        private WorldHeightSampler _heightSampler;
        private Camera _cachedMainCam;
        private int _camLookupCounter;
        private readonly Plane[] _frustumPlanes = new Plane[6];
        private bool _hasActiveFrustum;
        private int _qualityLevel = 2;
        private bool _isHeadlessMode;
        private bool _initialized;
        private uint _rngState = 0x9E3779B9u;

        // Quality tier budgets loaded from spec
        private VfxQualityTierDto _fastBudget;
        private VfxQualityTierDto _balancedBudget;
        private VfxQualityTierDto _highBudget;

        private int _activePetals;
        private int _activeSmoke;
        private int _activeCampfires;
        private int _activeLanterns;
        private int _activeMoths;
        private int _activeMistRibbons;
        private int _activeSpillwayDroplets;
        private int _activeRainSplashes;

        // Runtime emitter data
        private PetalZoneData[] _petalZones = Array.Empty<PetalZoneData>();
        private SmokeEmitterData[] _smokeEmitters = Array.Empty<SmokeEmitterData>();
        private CampfireData[] _campfires = Array.Empty<CampfireData>();
        private LanternAnchorData[] _lanternAnchors = Array.Empty<LanternAnchorData>();
        private Vector3 _spillwayLipPos = new Vector3(-134.0f, 53.5f, 102.0f);
        private Vector3 _spillwayImpactPos = new Vector3(-195.0f, 43.4f, 7.4f);
        private float _spillwayCurtainWidthM = 38.0f;

        // Pre-allocated particle pools + GPU instancing buffers (0 B GC in StepVfx!)
        private PetalParticle[] _petals = Array.Empty<PetalParticle>();
        private Matrix4x4[] _petalMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _petalColors = Array.Empty<Vector4>();
        private Vector4[] _petalParams = Array.Empty<Vector4>();

        private SmokeParticle[] _smoke = Array.Empty<SmokeParticle>();
        private Matrix4x4[] _smokeMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _smokeColors = Array.Empty<Vector4>();
        private Vector4[] _smokeParams = Array.Empty<Vector4>();

        private Matrix4x4[] _flameMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _flameColors = Array.Empty<Vector4>();
        private Vector4[] _flameParams = Array.Empty<Vector4>();

        private EmberParticle[] _embers = Array.Empty<EmberParticle>();
        private Matrix4x4[] _emberMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _emberColors = Array.Empty<Vector4>();
        private Vector4[] _emberParams = Array.Empty<Vector4>();

        private Matrix4x4[] _lanternMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _lanternColors = Array.Empty<Vector4>();
        private Vector4[] _lanternParams = Array.Empty<Vector4>();

        private MothParticle[] _moths = Array.Empty<MothParticle>();
        private Matrix4x4[] _mothMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _mothColors = Array.Empty<Vector4>();
        private Vector4[] _mothParams = Array.Empty<Vector4>();

        private MistRibbonParticle[] _mistRibbons = Array.Empty<MistRibbonParticle>();
        private Matrix4x4[] _mistMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _mistColors = Array.Empty<Vector4>();
        private Vector4[] _mistParams = Array.Empty<Vector4>();

        private SpillwayDropletParticle[] _droplets = Array.Empty<SpillwayDropletParticle>();
        private Matrix4x4[] _dropletMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _dropletColors = Array.Empty<Vector4>();
        private Vector4[] _dropletParams = Array.Empty<Vector4>();

        private RainSplashParticle[] _rainSplashes = Array.Empty<RainSplashParticle>();
        private Matrix4x4[] _rainSplashMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _rainSplashColors = Array.Empty<Vector4>();
        private Vector4[] _rainSplashParams = Array.Empty<Vector4>();

        // Shared quad mesh, mode-configured materials, and per-pool MaterialPropertyBlocks
        private Mesh _quadMesh;
        private Material _petalMat;
        private Material _smokeMat;
        private Material _flameMat;
        private Material _lanternMat;
        private Material _mistMat;
        private Material _sprayMat;
        private Material _splashMat;

        private MaterialPropertyBlock _petalMpb;
        private MaterialPropertyBlock _smokeMpb;
        private MaterialPropertyBlock _flameMpb;
        private MaterialPropertyBlock _emberMpb;
        private MaterialPropertyBlock _lanternMpb;
        private MaterialPropertyBlock _mothMpb;
        private MaterialPropertyBlock _mistMpb;
        private MaterialPropertyBlock _dropletMpb;
        private MaterialPropertyBlock _rainSplashMpb;

        public int ActiveEmitterPoolCount
        {
            get
            {
                if (!_initialized || _isHeadlessMode)
                {
                    return 0;
                }
                int pools = 0;
                if (_activePetals > 0) pools++;
                if (_activeSmoke > 0) pools++;
                if (_activeCampfires > 0) pools++;
                if (_activeLanterns > 0) pools++;
                if (_activeMistRibbons > 0) pools++;
                if (_activeSpillwayDroplets > 0) pools++;
                if (_activeRainSplashes > 0) pools++;
                return pools;
            }
        }

        public int QualityLevel => _qualityLevel;
        public bool IsHeadlessMode => _isHeadlessMode;

        private void Awake()
        {
            EnsureInitialized();
        }

        private void OnDestroy()
        {
            DestroyUnityObject(ref _quadMesh);
            DestroyUnityObject(ref _petalMat);
            DestroyUnityObject(ref _smokeMat);
            DestroyUnityObject(ref _flameMat);
            DestroyUnityObject(ref _lanternMat);
            DestroyUnityObject(ref _mistMat);
            DestroyUnityObject(ref _sprayMat);
            DestroyUnityObject(ref _splashMat);
        }

        public void Configure(
            GhibliAtmosphereController atmosphere,
            WorldHeightSampler heightSampler,
            CoupledWorkshopController workshop = null,
            DynamicSceneryAnimator scenery = null)
        {
            if (atmosphere != null) this.atmosphere = atmosphere;
            if (heightSampler != null) _heightSampler = heightSampler;
            if (workshop != null) this.workshop = workshop;
            if (scenery != null) this.scenery = scenery;

            EnsureInitialized();
            ApplyQualityBudgets();
            SnapInitialRainSplashes(ResolveCameraPosition());
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
            if (_initialized)
            {
                ApplyQualityBudgets();
            }
        }

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
        }

        private void Update()
        {
            StepVfx(Time.deltaTime, Time.time);
        }

        /// <summary>
        /// Advances all 7 world VFX pools and submits GPU-instanced batches with strictly 0 B GC allocations.
        /// </summary>
        public void StepVfx(float dt, float elapsedSec)
        {
            if (!_initialized)
            {
                EnsureInitialized();
            }
            if (_isHeadlessMode)
            {
                return;
            }

            float clampedDt = Mathf.Clamp(dt, 0f, 0.1f);

            // Resolve camera basis without allocations
            Camera cam = ResolveActiveMainCamera();
            Vector3 camPos;
            Quaternion camBillboardRot;
            if (cam != null)
            {
                Transform ct = cam.transform;
                camPos = ct.position;
                camBillboardRot = ct.rotation;
                GeometryUtility.CalculateFrustumPlanes(cam, _frustumPlanes);
                _hasActiveFrustum = true;
            }
            else
            {
                camPos = new Vector3(-560.0f, 75.0f, -380.0f);
                camBillboardRot = Quaternion.identity;
                _hasActiveFrustum = false;
            }

            Vector2 windDir = atmosphere != null ? atmosphere.WindDirection : new Vector2(0.82f, 0.57f);
            float windLenSq = windDir.sqrMagnitude;
            if (windLenSq > 0.0001f)
            {
                windDir /= Mathf.Sqrt(windLenSq);
            }
            else
            {
                windDir = new Vector2(0.82f, 0.57f);
            }
            float windStrength = atmosphere != null ? Mathf.Max(0.08f, atmosphere.WindStrength) : 0.46f;
            float dayFactor = atmosphere != null ? Mathf.Clamp01(atmosphere.DayFactor) : 1.0f;
            float nocturnalGlow = atmosphere != null ? Mathf.Clamp01(atmosphere.NocturnalGlowFactor) : 0.0f;
            float mistDensity = atmosphere != null ? Mathf.Clamp01(atmosphere.MistDensity) : 0.03f;
            float rainIntensity = atmosphere != null ? Mathf.Clamp01(atmosphere.RainIntensity) : 0.0f;
            float hearthGlow = workshop != null ? Mathf.Clamp01(workshop.HearthGlow01) : 0.72f;
            float gateOpen01 = scenery != null ? Mathf.Clamp01(scenery.TainterGateOpening01) : 0.42f;

            StepPetalsAndLeaves(clampedDt, elapsedSec, windDir, windStrength, camPos, camBillboardRot);
            StepWoodsmokeAndSteam(clampedDt, elapsedSec, windDir, windStrength, hearthGlow, camPos, camBillboardRot);
            StepCampfiresAndEmbers(clampedDt, elapsedSec, windDir, windStrength, dayFactor, camPos, camBillboardRot);
            StepLanternHalosAndMoths(clampedDt, elapsedSec, nocturnalGlow, camPos, camBillboardRot);
            StepValleyMistRibbons(elapsedSec, mistDensity, windDir, camPos);
            StepSpillwayBallisticSpray(clampedDt, elapsedSec, gateOpen01, camPos, camBillboardRot);
            StepRainSplashRings(clampedDt, rainIntensity, camPos);
        }

        private bool IsSphereInFrustumAndRange(Vector3 center, float radius, Vector3 camPos, float maxDistSq)
        {
            // On HIGH (_qualityLevel >= 2), preserve 100% full-valley VFX visibility (frustum cull only, no distance cutoff!)
            if (_qualityLevel < 2)
            {
                float dx = center.x - camPos.x;
                float dy = center.y - camPos.y;
                float dz = center.z - camPos.z;
                if (dx * dx + dy * dy + dz * dz > maxDistSq)
                {
                    return false;
                }
            }
            if (!_hasActiveFrustum)
            {
                return true;
            }
            for (int p = 0; p < 6; p++)
            {
                if (_frustumPlanes[p].GetDistanceToPoint(center) < -radius)
                {
                    return false;
                }
            }
            return true;
        }

        #region Initialization & Spec Loading

        private void EnsureInitialized()
        {
            if (_initialized)
            {
                return;
            }
            _initialized = true;

            BuildSharedMeshAndMaterials();
            GhibliVfxSpecDto spec = LoadSpecOrFallback();
            BuildRuntimePoolsFromSpec(spec);
            ApplyQualityBudgets();
        }

        private void BuildSharedMeshAndMaterials()
        {
            if (_quadMesh == null)
            {
                _quadMesh = BuildUnitQuadMesh();
            }

            if (_petalMpb == null) _petalMpb = new MaterialPropertyBlock();
            if (_smokeMpb == null) _smokeMpb = new MaterialPropertyBlock();
            if (_flameMpb == null) _flameMpb = new MaterialPropertyBlock();
            if (_emberMpb == null) _emberMpb = new MaterialPropertyBlock();
            if (_lanternMpb == null) _lanternMpb = new MaterialPropertyBlock();
            if (_mothMpb == null) _mothMpb = new MaterialPropertyBlock();
            if (_mistMpb == null) _mistMpb = new MaterialPropertyBlock();
            if (_dropletMpb == null) _dropletMpb = new MaterialPropertyBlock();
            if (_rainSplashMpb == null) _rainSplashMpb = new MaterialPropertyBlock();

            Shader shader = Shader.Find("FreeGuy/GhibliVfxBillboards");
            if (shader == null)
            {
                return;
            }

            _petalMat = CreateVfxMaterial(shader, "Runtime_GhibliVfx_Petals", 0f, BlendMode.SrcAlpha, BlendMode.OneMinusSrcAlpha, 3020);
            _smokeMat = CreateVfxMaterial(shader, "Runtime_GhibliVfx_Smoke", 1f, BlendMode.SrcAlpha, BlendMode.OneMinusSrcAlpha, 3015);
            _flameMat = CreateVfxMaterial(shader, "Runtime_GhibliVfx_Flames", 2f, BlendMode.SrcAlpha, BlendMode.One, 3030);
            _lanternMat = CreateVfxMaterial(shader, "Runtime_GhibliVfx_Lanterns", 3f, BlendMode.SrcAlpha, BlendMode.One, 3035);
            _mistMat = CreateVfxMaterial(shader, "Runtime_GhibliVfx_ValleyMist", 4f, BlendMode.SrcAlpha, BlendMode.OneMinusSrcAlpha, 3008);
            _sprayMat = CreateVfxMaterial(shader, "Runtime_GhibliVfx_SpillwaySpray", 4f, BlendMode.SrcAlpha, BlendMode.OneMinusSrcAlpha, 3025);
            _splashMat = CreateVfxMaterial(shader, "Runtime_GhibliVfx_RainSplash", 5f, BlendMode.SrcAlpha, BlendMode.OneMinusSrcAlpha, 3012);
        }

        private static Material CreateVfxMaterial(
            Shader shader,
            string matName,
            float vfxMode,
            BlendMode srcBlend,
            BlendMode dstBlend,
            int renderQueue)
        {
            Material mat = new Material(shader)
            {
                name = matName,
                enableInstancing = true,
                renderQueue = renderQueue
            };
            mat.SetFloat(IdVfxMode, vfxMode);
            mat.SetFloat(IdSrcBlend, (float)srcBlend);
            mat.SetFloat(IdDstBlend, (float)dstBlend);
            return mat;
        }

        private static Mesh BuildUnitQuadMesh()
        {
            Mesh mesh = new Mesh { name = "FreeGuy_VfxUnitQuad" };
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

        private GhibliVfxSpecDto LoadSpecOrFallback()
        {
            GhibliVfxSpecDto spec = null;
            TextAsset asset = Resources.Load<TextAsset>(DefaultSpecResourceKey);
            if (asset != null && !string.IsNullOrEmpty(asset.text))
            {
                try
                {
                    spec = JsonUtility.FromJson<GhibliVfxSpecDto>(asset.text);
                }
                catch (Exception)
                {
                    spec = null;
                }
            }

            if (spec == null
                || spec.woodsmokeEmitters == null
                || spec.woodsmokeEmitters.Length == 0)
            {
                spec = CreateCompiledLhFallbackSpec();
            }
            else if (spec.qualityBudgets == null)
            {
                spec.qualityBudgets = new VfxQualityBudgetsDto();
            }

            return spec;
        }

        private void BuildRuntimePoolsFromSpec(GhibliVfxSpecDto spec)
        {
            bool flipZFromThreeRh = string.Equals(
                spec.coordinateSystem,
                "three_right_handed_y_up",
                StringComparison.OrdinalIgnoreCase);

            VfxQualityBudgetsDto budgets = spec.qualityBudgets ?? new VfxQualityBudgetsDto();
            _fastBudget = budgets.fast ?? new VfxQualityTierDto { petals = 48, smokePuffs = 36, campfires = 2, lanternHalos = 16, valleyMistRibbons = 10, rainSplashes = 32, spillwayDroplets = 40 };
            _balancedBudget = budgets.balanced ?? new VfxQualityTierDto { petals = 110, smokePuffs = 72, campfires = 2, lanternHalos = 28, valleyMistRibbons = 20, rainSplashes = 64, spillwayDroplets = 90 };
            _highBudget = budgets.high ?? new VfxQualityTierDto { petals = 180, smokePuffs = 112, campfires = 2, lanternHalos = 42, valleyMistRibbons = 32, rainSplashes = 96, spillwayDroplets = 140 };

            // 1. Petal & Bamboo Leaf Zones
            PetalAndLeafZoneDto[] zoneDtos = spec.petalAndLeafZones ?? Array.Empty<PetalAndLeafZoneDto>();
            _petalZones = new PetalZoneData[zoneDtos.Length];
            for (int i = 0; i < zoneDtos.Length; i++)
            {
                PetalAndLeafZoneDto z = zoneDtos[i];
                float cx = (z.centerXZ != null && z.centerXZ.Length >= 2) ? z.centerXZ[0] : -560f;
                float cz = (z.centerXZ != null && z.centerXZ.Length >= 2) ? (flipZFromThreeRh ? -z.centerXZ[1] : z.centerXZ[1]) : -320f;
                _petalZones[i] = new PetalZoneData
                {
                    CenterXZ = new Vector2(cx, cz),
                    RadiusM = Mathf.Max(8f, z.radiusM),
                    MinY = z.minY,
                    MaxY = Mathf.Max(z.minY + 4f, z.maxY),
                    IsBambooLeaf = string.Equals(z.kind, "bamboo_leaf", StringComparison.OrdinalIgnoreCase)
                };
            }

            int maxPetals = Mathf.Clamp(_highBudget.petals, 0, MaxInstancesPerBatch);
            _petals = new PetalParticle[maxPetals];
            _petalMatrices = new Matrix4x4[maxPetals];
            _petalColors = new Vector4[maxPetals];
            _petalParams = new Vector4[maxPetals];
            for (int i = 0; i < maxPetals; i++)
            {
                int zoneIdx = _petalZones.Length > 0 ? (i % _petalZones.Length) : -1;
                InitPetalParticle(ref _petals[i], zoneIdx, warmStart: true);
            }

            // 2. Woodsmoke & Distillery Steam Emitters
            WoodsmokeEmitterDto[] smokeDtos = spec.woodsmokeEmitters ?? Array.Empty<WoodsmokeEmitterDto>();
            _smokeEmitters = new SmokeEmitterData[smokeDtos.Length];
            for (int i = 0; i < smokeDtos.Length; i++)
            {
                WoodsmokeEmitterDto e = smokeDtos[i];
                _smokeEmitters[i] = new SmokeEmitterData
                {
                    Origin = ResolvePosition(e.posXYZ, e.unityPosXYZ, flipZFromThreeRh),
                    RadiusM = Mathf.Max(0.25f, e.radiusM),
                    RiseHeightM = Mathf.Max(4.0f, e.riseHeightM),
                    CoupledToHearth = e.coupledToHearth,
                    IsSteam = e.isSteam
                };
            }

            int maxSmoke = Mathf.Clamp(_highBudget.smokePuffs, 0, MaxInstancesPerBatch);
            _smoke = new SmokeParticle[maxSmoke];
            _smokeMatrices = new Matrix4x4[maxSmoke];
            _smokeColors = new Vector4[maxSmoke];
            _smokeParams = new Vector4[maxSmoke];
            for (int i = 0; i < maxSmoke; i++)
            {
                int emIdx = _smokeEmitters.Length > 0 ? (i % _smokeEmitters.Length) : -1;
                float lifetime = 4.5f + NextRng01() * 3.8f;
                _smoke[i] = new SmokeParticle
                {
                    EmitterIndex = emIdx,
                    Age = NextRng01() * lifetime,
                    Lifetime = lifetime,
                    Phase = NextRng01(),
                    BaseScale = 0.85f + NextRng01() * 0.65f,
                    LateralBiasX = (NextRng01() - 0.5f) * 1.4f,
                    LateralBiasZ = (NextRng01() - 0.5f) * 1.4f
                };
            }

            // 3. Campfire Flames & Rising Crackling Embers
            CampfireEmitterDto[] fireDtos = spec.campfireEmitters ?? Array.Empty<CampfireEmitterDto>();
            _campfires = new CampfireData[fireDtos.Length];
            for (int i = 0; i < fireDtos.Length; i++)
            {
                CampfireEmitterDto f = fireDtos[i];
                _campfires[i] = new CampfireData
                {
                    Origin = ResolvePosition(f.posXYZ, f.unityPosXYZ, flipZFromThreeRh),
                    RadiusM = Mathf.Max(0.35f, f.radiusM),
                    FlameHeightM = Mathf.Max(0.75f, f.flameHeightM),
                    EmberRate = Mathf.Max(2.0f, f.emberRate)
                };
            }

            int maxFlames = Mathf.Clamp(_campfires.Length * FlamePlanesPerCampfire, 0, MaxInstancesPerBatch);
            _flameMatrices = new Matrix4x4[maxFlames];
            _flameColors = new Vector4[maxFlames];
            _flameParams = new Vector4[maxFlames];

            int maxEmbers = Mathf.Clamp(_campfires.Length * MaxEmbersPerCampfire, 0, MaxInstancesPerBatch);
            _embers = new EmberParticle[maxEmbers];
            _emberMatrices = new Matrix4x4[maxEmbers];
            _emberColors = new Vector4[maxEmbers];
            _emberParams = new Vector4[maxEmbers];
            for (int i = 0; i < maxEmbers; i++)
            {
                int fireIdx = _campfires.Length > 0 ? (i % _campfires.Length) : -1;
                float life = 1.6f + NextRng01() * 1.9f;
                _embers[i] = new EmberParticle
                {
                    CampfireIndex = fireIdx,
                    Age = NextRng01() * life,
                    Lifetime = life,
                    Phase = NextRng01(),
                    SpiralRadius = 0.18f + NextRng01() * 0.58f,
                    RiseSpeed = 1.15f + NextRng01() * 1.35f,
                    Scale = 0.08f + NextRng01() * 0.09f
                };
            }

            // 4. Nocturnal Amber Lantern Halos & Moths
            LanternHaloAnchorDto[] lanternDtos = spec.lanternHaloAnchors ?? Array.Empty<LanternHaloAnchorDto>();
            int maxLanterns = Mathf.Clamp(Mathf.Min(lanternDtos.Length, _highBudget.lanternHalos), 0, MaxInstancesPerBatch);
            _lanternAnchors = new LanternAnchorData[maxLanterns];
            _lanternMatrices = new Matrix4x4[maxLanterns];
            _lanternColors = new Vector4[maxLanterns];
            _lanternParams = new Vector4[maxLanterns];
            int mothHostCount = 0;
            for (int i = 0; i < maxLanterns; i++)
            {
                LanternHaloAnchorDto l = lanternDtos[i];
                Color tint = ParseHexColorOrDefault(l.colorHex, new Color(1.0f, 0.745f, 0.388f, 1.0f));
                _lanternAnchors[i] = new LanternAnchorData
                {
                    Position = ResolvePosition(l.posXYZ, l.unityPosXYZ, flipZFromThreeRh),
                    RadiusM = Mathf.Max(0.8f, l.radiusM),
                    Tint = new Vector4(tint.r, tint.g, tint.b, 0.92f),
                    Phase = NextRng01(),
                    HasMoths = l.hasMoths
                };
                if (l.hasMoths) mothHostCount++;
            }

            int maxMoths = mothHostCount > 0 ? Mathf.Min(MaxMothsCap, mothHostCount * 2) : 0;
            _moths = new MothParticle[maxMoths];
            _mothMatrices = new Matrix4x4[maxMoths];
            _mothColors = new Vector4[maxMoths];
            _mothParams = new Vector4[maxMoths];
            int mothCursor = 0;
            for (int i = 0; i < maxLanterns && mothCursor < maxMoths; i++)
            {
                if (!_lanternAnchors[i].HasMoths) continue;
                for (int k = 0; k < 2 && mothCursor < maxMoths; k++)
                {
                    _moths[mothCursor++] = new MothParticle
                    {
                        LanternIndex = i,
                        OrbitRadius = 0.45f + NextRng01() * 0.75f,
                        OrbitSpeed = (NextRng01() > 0.5f ? 1f : -1f) * (1.6f + NextRng01() * 1.4f),
                        Phase = NextRng01(),
                        VerticalAmp = 0.16f + NextRng01() * 0.24f,
                        Scale = 0.12f + NextRng01() * 0.08f
                    };
                }
            }

            // 5. Valley River Mist Ribbons (expand anchor corridors into layered feathered ribbons)
            ValleyMistRibbonDto[] mistDtos = spec.valleyMistRibbons ?? Array.Empty<ValleyMistRibbonDto>();
            int maxMist = Mathf.Clamp(_highBudget.valleyMistRibbons, 0, MaxInstancesPerBatch);
            _mistRibbons = new MistRibbonParticle[maxMist];
            _mistMatrices = new Matrix4x4[maxMist];
            _mistColors = new Vector4[maxMist];
            _mistParams = new Vector4[maxMist];
            for (int i = 0; i < maxMist; i++)
            {
                if (mistDtos.Length == 0)
                {
                    break;
                }
                ValleyMistRibbonDto m = mistDtos[i % mistDtos.Length];
                Vector3 anchor = ResolvePosition(m.posXYZ, m.unityPosXYZ, flipZFromThreeRh);
                float yawRad = flipZFromThreeRh ? -m.yawRad : m.yawRad;
                float layerJitterX = (NextRng01() - 0.5f) * m.widthM * 0.65f;
                float layerJitterZ = (NextRng01() - 0.5f) * m.lengthM * 0.42f;
                float layerLiftY = 0.6f + NextRng01() * 3.8f;

                _mistRibbons[i] = new MistRibbonParticle
                {
                    BasePos = anchor + new Vector3(layerJitterX, layerLiftY, layerJitterZ),
                    WidthM = Mathf.Max(14f, m.widthM * (0.72f + NextRng01() * 0.52f)),
                    LengthM = Mathf.Max(24f, m.lengthM * (0.55f + NextRng01() * 0.45f)),
                    YawDeg = yawRad * Mathf.Rad2Deg + (NextRng01() - 0.5f) * 18.0f,
                    Phase = NextRng01(),
                    DriftAmpM = 4.0f + NextRng01() * 7.5f
                };
            }

            // 6. Spillway Ballistic Spray Droplets
            if (spec.spillwaySprayAnchor != null)
            {
                _spillwayLipPos = ResolvePosition(spec.spillwaySprayAnchor.lipPosXYZ, null, flipZFromThreeRh);
                _spillwayImpactPos = ResolvePosition(spec.spillwaySprayAnchor.impactPosXYZ, null, flipZFromThreeRh);
                _spillwayCurtainWidthM = Mathf.Max(8.0f, spec.spillwaySprayAnchor.curtainWidthM);
            }

            int maxDroplets = Mathf.Clamp(_highBudget.spillwayDroplets, 0, MaxInstancesPerBatch);
            _droplets = new SpillwayDropletParticle[maxDroplets];
            _dropletMatrices = new Matrix4x4[maxDroplets];
            _dropletColors = new Vector4[maxDroplets];
            _dropletParams = new Vector4[maxDroplets];
            for (int i = 0; i < maxDroplets; i++)
            {
                bool isBurst = (i % 3) == 0;
                float life = isBurst ? (0.95f + NextRng01() * 0.85f) : (1.25f + NextRng01() * 0.90f);
                _droplets[i] = new SpillwayDropletParticle
                {
                    Age = NextRng01() * life,
                    Lifetime = life,
                    LateralFrac = NextRng01() - 0.5f,
                    ArcLiftM = 4.2f + NextRng01() * 5.8f,
                    Scale = isBurst ? (0.62f + NextRng01() * 0.72f) : (0.48f + NextRng01() * 0.58f),
                    Phase = NextRng01(),
                    IsPlungeBurst = isBurst
                };
            }

            // 7. Camera-Anchored Raindrop Splash Rings
            int maxSplashes = Mathf.Clamp(_highBudget.rainSplashes, 0, MaxInstancesPerBatch);
            _rainSplashes = new RainSplashParticle[maxSplashes];
            _rainSplashMatrices = new Matrix4x4[maxSplashes];
            _rainSplashColors = new Vector4[maxSplashes];
            _rainSplashParams = new Vector4[maxSplashes];
            Vector3 initCamPos = ResolveCameraPosition();
            for (int i = 0; i < maxSplashes; i++)
            {
                float life = 0.34f + NextRng01() * 0.28f;
                _rainSplashes[i] = new RainSplashParticle
                {
                    Age = NextRng01() * life,
                    Lifetime = life,
                    MaxRadius = 0.32f + NextRng01() * 0.36f,
                    YawDeg = NextRng01() * 360f
                };
                RespawnRainSplash(ref _rainSplashes[i], initCamPos, resetAge: false);
            }
        }

        private void ApplyQualityBudgets()
        {
            VfxQualityTierDto tier = _qualityLevel == 0
                ? _fastBudget
                : (_qualityLevel == 1 ? _balancedBudget : _highBudget);
            if (tier == null)
            {
                return;
            }

            _activePetals = Mathf.Min(_petals.Length, Mathf.Max(0, tier.petals));
            _activeSmoke = Mathf.Min(_smoke.Length, Mathf.Max(0, tier.smokePuffs));
            _activeCampfires = Mathf.Min(_campfires.Length, Mathf.Max(0, tier.campfires));
            _activeLanterns = Mathf.Min(_lanternAnchors.Length, Mathf.Max(0, tier.lanternHalos));
            _activeMoths = _qualityLevel == 0 ? Mathf.Min(_moths.Length, 10) : (_qualityLevel == 1 ? Mathf.Min(_moths.Length, 22) : _moths.Length);
            _activeMistRibbons = Mathf.Min(_mistRibbons.Length, Mathf.Max(0, tier.valleyMistRibbons));
            _activeSpillwayDroplets = Mathf.Min(_droplets.Length, Mathf.Max(0, tier.spillwayDroplets));
            _activeRainSplashes = Mathf.Min(_rainSplashes.Length, Mathf.Max(0, tier.rainSplashes));
        }

        #endregion

        #region Zero-GC Per-Frame Step & Instanced Draw Passes

        private void StepPetalsAndLeaves(
            float dt,
            float elapsedSec,
            Vector2 windDir,
            float windStrength,
            Vector3 camPos,
            Quaternion camBillboardRot)
        {
            int count = _activePetals;
            if (count <= 0 || _petalZones.Length == 0)
            {
                return;
            }

            const float maxPetalDistSq = 150.0f * 150.0f;
            float windSpeed = 1.6f + 3.4f * windStrength;
            Vector2 crossWind = new Vector2(-windDir.y, windDir.x);
            int drawn = 0;

            for (int i = 0; i < count; i++)
            {
                PetalParticle p = _petals[i];
                p.Age += dt;
                if (p.Age >= p.Lifetime)
                {
                    InitPetalParticle(ref p, p.ZoneIndex, warmStart: false);
                }

                float sway = Mathf.Sin(elapsedSec * p.SwayFreq + p.Phase * 6.2831853f) * 1.15f;
                p.Position.x += (windDir.x * windSpeed + crossWind.x * sway) * dt;
                p.Position.z += (windDir.y * windSpeed + crossWind.y * sway) * dt;
                p.Position.y -= p.FallSpeed * dt;

                // Keep gently above terrain surface if heightSampler is available
                if (_heightSampler != null && p.Position.y < 140f)
                {
                    float groundY = _heightSampler.SampleTerrainHeight(p.Position.x, p.Position.z);
                    if (p.Position.y < groundY + 0.35f)
                    {
                        InitPetalParticle(ref p, p.ZoneIndex, warmStart: false);
                    }
                }

                _petals[i] = p;

                if (!IsSphereInFrustumAndRange(p.Position, p.Scale + 1.0f, camPos, maxPetalDistSq))
                {
                    continue;
                }

                float lifeT = p.Age / Mathf.Max(0.01f, p.Lifetime);
                float lifeAlpha = Mathf.Sin(Mathf.Clamp01(lifeT) * Mathf.PI);
                Vector3 scale = p.IsBambooLeaf
                    ? new Vector3(p.Scale * 0.65f, p.Scale * 1.45f, 1.0f)
                    : new Vector3(p.Scale, p.Scale, 1.0f);

                _petalMatrices[drawn] = Matrix4x4.TRS(p.Position, camBillboardRot, scale);
                _petalColors[drawn] = p.Tint;
                _petalParams[drawn] = new Vector4(p.Phase, lifeAlpha, p.IsBambooLeaf ? 1.0f : 0.0f, 0f);
                drawn++;
            }

            if (drawn > 0 && _petalMat != null)
            {
                _petalMpb.SetVectorArray(IdBaseColor, _petalColors);
                _petalMpb.SetVectorArray(IdVfxParams, _petalParams);
                DrawInstancedSafe(_quadMesh, _petalMat, _petalMatrices, drawn, _petalMpb);
            }
        }

        private void StepWoodsmokeAndSteam(
            float dt,
            float elapsedSec,
            Vector2 windDir,
            float windStrength,
            float hearthGlow,
            Vector3 camPos,
            Quaternion camBillboardRot)
        {
            int count = _activeSmoke;
            if (count <= 0 || _smokeEmitters.Length == 0)
            {
                return;
            }

            const float maxSmokeDistSq = 280.0f * 280.0f;
            int drawn = 0;

            for (int i = 0; i < count; i++)
            {
                SmokeParticle s = _smoke[i];
                s.Age += dt;
                if (s.Age >= s.Lifetime)
                {
                    s.Age -= s.Lifetime;
                    s.Phase = NextRng01();
                }
                _smoke[i] = s;

                SmokeEmitterData em = _smokeEmitters[s.EmitterIndex];
                if (!IsSphereInFrustumAndRange(em.Origin + new Vector3(0f, em.RiseHeightM * 0.5f, 0f), em.RiseHeightM * 0.75f + 6.0f, camPos, maxSmokeDistSq))
                {
                    continue;
                }

                float t = Mathf.Clamp01(s.Age / Mathf.Max(0.01f, s.Lifetime));
                float hearthScale = em.CoupledToHearth ? Mathf.Lerp(0.28f, 1.25f, hearthGlow) : 1.0f;
                float rise = t * em.RiseHeightM * hearthScale;
                float drift = t * t * (2.6f + 6.8f * windStrength);
                float curl = Mathf.Sin(elapsedSec * 0.9f + s.Phase * 6.2831853f + t * 4.2f) * (0.45f + t * 1.4f);

                Vector3 pos = new Vector3(
                    em.Origin.x + windDir.x * drift + s.LateralBiasX * em.RadiusM + (-windDir.y) * curl,
                    em.Origin.y + rise,
                    em.Origin.z + windDir.y * drift + s.LateralBiasZ * em.RadiusM + windDir.x * curl);

                float puffScale = s.BaseScale * (0.75f + t * (em.IsSteam ? 2.4f : 3.2f)) * (0.75f + 0.35f * hearthScale);
                float fadeIn = Mathf.Clamp01(t / 0.16f);
                float fadeOut = 1.0f - Mathf.Clamp01((t - 0.38f) / 0.62f);
                float alpha = fadeIn * fadeOut * (em.IsSteam ? 0.56f : 0.48f) * hearthScale;

                Vector4 tint;
                if (em.IsSteam)
                {
                    tint = new Vector4(0.96f, 0.98f, 0.99f, 1.0f);
                }
                else if (em.CoupledToHearth)
                {
                    // Warm ember-lit under-glow when forge hearth is roaring
                    tint = new Vector4(
                        Mathf.Lerp(0.84f, 1.00f, hearthGlow * (1f - t)),
                        Mathf.Lerp(0.85f, 0.88f, hearthGlow * (1f - t)),
                        Mathf.Lerp(0.88f, 0.78f, hearthGlow * (1f - t)),
                        1.0f);
                }
                else
                {
                    tint = new Vector4(0.91f, 0.92f, 0.95f, 1.0f);
                }

                _smokeMatrices[drawn] = Matrix4x4.TRS(pos, camBillboardRot, new Vector3(puffScale, puffScale, 1.0f));
                _smokeColors[drawn] = tint;
                _smokeParams[drawn] = new Vector4(s.Phase, alpha, em.IsSteam ? 1.0f : 0.0f, 0f);
                drawn++;
            }

            if (drawn > 0 && _smokeMat != null)
            {
                _smokeMpb.SetVectorArray(IdBaseColor, _smokeColors);
                _smokeMpb.SetVectorArray(IdVfxParams, _smokeParams);
                DrawInstancedSafe(_quadMesh, _smokeMat, _smokeMatrices, drawn, _smokeMpb);
            }
        }

        private void StepCampfiresAndEmbers(
            float dt,
            float elapsedSec,
            Vector2 windDir,
            float windStrength,
            float dayFactor,
            Vector3 camPos,
            Quaternion camBillboardRot)
        {
            int fireCount = _activeCampfires;
            if (fireCount <= 0)
            {
                return;
            }

            const float maxFireDistSq = 200.0f * 200.0f;
            float flameVis = Mathf.Lerp(1.08f, 0.86f, dayFactor);
            int flameIdx = 0;
            for (int f = 0; f < fireCount; f++)
            {
                CampfireData cf = _campfires[f];
                if (!IsSphereInFrustumAndRange(cf.Origin + new Vector3(0f, cf.FlameHeightM * 0.5f, 0f), cf.FlameHeightM + 2.5f, camPos, maxFireDistSq))
                {
                    continue;
                }
                for (int p = 0; p < FlamePlanesPerCampfire && flameIdx < _flameMatrices.Length; p++)
                {
                    float yawDeg = p * (180.0f / FlamePlanesPerCampfire) + f * 37.0f;
                    float pulse = 0.92f + 0.12f * Mathf.Sin(elapsedSec * 9.5f + p * 2.1f + f * 4.3f);
                    float w = cf.RadiusM * 1.45f * (p == 0 ? 1.0f : 0.88f);
                    float h = cf.FlameHeightM * pulse * (p == 0 ? 1.0f : 0.86f);
                    Vector3 center = new Vector3(cf.Origin.x, cf.Origin.y + h * 0.45f, cf.Origin.z);

                    _flameMatrices[flameIdx] = Matrix4x4.TRS(
                        center,
                        Quaternion.Euler(0f, yawDeg, 0f),
                        new Vector3(w, h, 1.0f));
                    _flameColors[flameIdx] = new Vector4(1.0f, 0.98f, 0.92f, flameVis);
                    _flameParams[flameIdx] = new Vector4(p * 0.33f + f * 0.19f, 1.0f, 0.0f, 0f);
                    flameIdx++;
                }
            }

            if (_flameMat != null && flameIdx > 0)
            {
                _flameMpb.SetVectorArray(IdBaseColor, _flameColors);
                _flameMpb.SetVectorArray(IdVfxParams, _flameParams);
                DrawInstancedSafe(_quadMesh, _flameMat, _flameMatrices, flameIdx, _flameMpb);
            }

            // Crackling rising embers (skip if no campfire is in view/range)
            int emberCount = Mathf.Min(_embers.Length, fireCount * MaxEmbersPerCampfire);
            if (emberCount > 0 && flameIdx > 0)
            {
                int drawnEmbers = 0;
                for (int i = 0; i < emberCount; i++)
                {
                    EmberParticle e = _embers[i];
                    e.Age += dt;
                    if (e.Age >= e.Lifetime)
                    {
                        e.Age -= e.Lifetime;
                        e.Phase = NextRng01();
                    }
                    _embers[i] = e;

                    int cfIdx = e.CampfireIndex % fireCount;
                    CampfireData cf = _campfires[cfIdx];
                    if (!IsSphereInFrustumAndRange(cf.Origin + new Vector3(0f, 2.0f, 0f), 4.5f, camPos, maxFireDistSq))
                    {
                        continue;
                    }
                    float t = Mathf.Clamp01(e.Age / Mathf.Max(0.01f, e.Lifetime));
                    float angle = elapsedSec * 3.6f + e.Phase * 6.2831853f + t * 5.0f;
                    float rad = e.SpiralRadius * (0.4f + t * 1.35f);
                    float drift = t * t * (0.8f + 1.9f * windStrength);

                    Vector3 pos = new Vector3(
                        cf.Origin.x + Mathf.Cos(angle) * rad + windDir.x * drift,
                        cf.Origin.y + 0.35f + e.Age * e.RiseSpeed,
                        cf.Origin.z + Mathf.Sin(angle) * rad + windDir.y * drift);

                    float alpha = (1.0f - t) * Mathf.Clamp01(t * 6.0f) * flameVis;
                    float sc = e.Scale * (1.0f - t * 0.45f);
                    _emberMatrices[drawnEmbers] = Matrix4x4.TRS(pos, camBillboardRot, new Vector3(sc, sc * 1.45f, 1.0f));
                    _emberColors[drawnEmbers] = new Vector4(1.0f, 0.88f, 0.62f, 1.0f);
                    _emberParams[drawnEmbers] = new Vector4(e.Phase, alpha, 1.0f, 0f);
                    drawnEmbers++;
                }

                if (_flameMat != null && drawnEmbers > 0)
                {
                    _emberMpb.SetVectorArray(IdBaseColor, _emberColors);
                    _emberMpb.SetVectorArray(IdVfxParams, _emberParams);
                    DrawInstancedSafe(_quadMesh, _flameMat, _emberMatrices, drawnEmbers, _emberMpb);
                }
            }
        }

        private void StepLanternHalosAndMoths(
            float dt,
            float elapsedSec,
            float nocturnalGlow,
            Vector3 camPos,
            Quaternion camBillboardRot)
        {
            if (nocturnalGlow <= 0.01f)
            {
                return;
            }

            const float maxLanternDistSq = 300.0f * 300.0f;
            const float maxMothDistSq = 85.0f * 85.0f;
            int lanternCount = _activeLanterns;
            if (lanternCount > 0)
            {
                int drawnLanterns = 0;
                for (int i = 0; i < lanternCount; i++)
                {
                    LanternAnchorData l = _lanternAnchors[i];
                    if (!IsSphereInFrustumAndRange(l.Position, l.RadiusM + 1.5f, camPos, maxLanternDistSq))
                    {
                        continue;
                    }
                    float pulse = 0.94f + 0.08f * Mathf.Sin(elapsedSec * 2.8f + l.Phase * 6.2831853f);
                    float diameter = l.RadiusM * 1.05f * pulse * (0.75f + 0.25f * nocturnalGlow);

                    _lanternMatrices[drawnLanterns] = Matrix4x4.TRS(l.Position, camBillboardRot, new Vector3(diameter, diameter, 1.0f));
                    _lanternColors[drawnLanterns] = l.Tint;
                    _lanternParams[drawnLanterns] = new Vector4(l.Phase, nocturnalGlow, 0.0f, 0f);
                    drawnLanterns++;
                }

                if (_lanternMat != null && drawnLanterns > 0)
                {
                    _lanternMpb.SetVectorArray(IdBaseColor, _lanternColors);
                    _lanternMpb.SetVectorArray(IdVfxParams, _lanternParams);
                    DrawInstancedSafe(_quadMesh, _lanternMat, _lanternMatrices, drawnLanterns, _lanternMpb);
                }
            }

            int mothCount = _activeMoths;
            if (mothCount > 0 && lanternCount > 0)
            {
                int drawnMoths = 0;
                for (int i = 0; i < mothCount; i++)
                {
                    MothParticle m = _moths[i];
                    if (m.LanternIndex >= lanternCount)
                    {
                        continue;
                    }
                    LanternAnchorData host = _lanternAnchors[m.LanternIndex];
                    if (!IsSphereInFrustumAndRange(host.Position, m.OrbitRadius + 1.0f, camPos, maxMothDistSq))
                    {
                        continue;
                    }
                    float a = elapsedSec * m.OrbitSpeed + m.Phase * 6.2831853f;
                    Vector3 pos = new Vector3(
                        host.Position.x + Mathf.Cos(a) * m.OrbitRadius,
                        host.Position.y + Mathf.Sin(a * 1.7f + m.Phase * 4.0f) * m.VerticalAmp,
                        host.Position.z + Mathf.Sin(a) * m.OrbitRadius);

                    _mothMatrices[drawnMoths] = Matrix4x4.TRS(pos, camBillboardRot, new Vector3(m.Scale, m.Scale, 1.0f));
                    _mothColors[drawnMoths] = new Vector4(1.0f, 0.93f, 0.78f, 0.90f);
                    _mothParams[drawnMoths] = new Vector4(m.Phase, nocturnalGlow, 1.0f, 0f);
                    drawnMoths++;
                }

                if (_lanternMat != null && drawnMoths > 0)
                {
                    _mothMpb.SetVectorArray(IdBaseColor, _mothColors);
                    _mothMpb.SetVectorArray(IdVfxParams, _mothParams);
                    DrawInstancedSafe(_quadMesh, _lanternMat, _mothMatrices, drawnMoths, _mothMpb);
                }
            }
        }

        private void StepValleyMistRibbons(float elapsedSec, float mistDensity, Vector2 windDir, Vector3 camPos)
        {
            int count = _activeMistRibbons;
            if (count <= 0)
            {
                return;
            }

            // Strong lush veil in morning_valley_mist (~0.82), whisper-subtle ribbon in clear midday (~0.03)
            float mistAlpha = Mathf.Lerp(0.06f, 0.42f, Mathf.Clamp01((mistDensity - 0.02f) / 0.76f));
            if (mistAlpha <= 0.01f)
            {
                return;
            }

            const float maxMistDistSq = 680.0f * 680.0f;
            int drawn = 0;

            for (int i = 0; i < count; i++)
            {
                MistRibbonParticle r = _mistRibbons[i];
                float boundR = Mathf.Max(r.WidthM, r.LengthM) * 0.6f;
                if (!IsSphereInFrustumAndRange(r.BasePos, boundR, camPos, maxMistDistSq))
                {
                    continue;
                }
                float drift = Mathf.Sin(elapsedSec * 0.14f + r.Phase * 6.2831853f) * r.DriftAmpM;
                Vector3 pos = new Vector3(
                    r.BasePos.x + windDir.x * drift,
                    r.BasePos.y + Mathf.Cos(elapsedSec * 0.22f + r.Phase * 4.1f) * 0.45f,
                    r.BasePos.z + windDir.y * drift);

                // Gently tilted horizontal valley veil (lies flat across river gorge & coves)
                Quaternion rot = Quaternion.Euler(84.0f, r.YawDeg, 0f);
                _mistMatrices[drawn] = Matrix4x4.TRS(pos, rot, new Vector3(r.WidthM, r.LengthM, 1.0f));
                _mistColors[drawn] = new Vector4(0.95f, 0.98f, 0.98f, 1.0f);
                _mistParams[drawn] = new Vector4(r.Phase, mistAlpha, 0.0f, 0f);
                drawn++;
            }

            if (drawn > 0 && _mistMat != null)
            {
                _mistMpb.SetVectorArray(IdBaseColor, _mistColors);
                _mistMpb.SetVectorArray(IdVfxParams, _mistParams);
                DrawInstancedSafe(_quadMesh, _mistMat, _mistMatrices, drawn, _mistMpb);
            }
        }

        private void StepSpillwayBallisticSpray(
            float dt,
            float elapsedSec,
            float gateOpen01,
            Vector3 camPos,
            Quaternion camBillboardRot)
        {
            int maxCount = _activeSpillwayDroplets;
            if (maxCount <= 0 || gateOpen01 <= 0.02f)
            {
                return;
            }

            Vector3 spillwayMid = (_spillwayLipPos + _spillwayImpactPos) * 0.5f;
            if (!IsSphereInFrustumAndRange(spillwayMid, 95.0f, camPos, 360.0f * 360.0f))
            {
                return;
            }

            // Scale active ballistic spray count smoothly with Tainter gate opening
            int activeCount = Mathf.Clamp(Mathf.RoundToInt(maxCount * (0.28f + 0.72f * gateOpen01)), 0, maxCount);
            if (activeCount <= 0)
            {
                return;
            }

            Vector3 flowVec = _spillwayImpactPos - _spillwayLipPos;
            Vector3 lateralAxis = new Vector3(-flowVec.z, 0f, flowVec.x);
            float latLen = lateralAxis.magnitude;
            lateralAxis = latLen > 0.001f ? (lateralAxis / latLen) : Vector3.right;

            float speedScale = 0.72f + 0.52f * gateOpen01;
            for (int i = 0; i < activeCount; i++)
            {
                SpillwayDropletParticle d = _droplets[i];
                d.Age += dt * speedScale;
                if (d.Age >= d.Lifetime)
                {
                    d.Age -= d.Lifetime;
                    d.LateralFrac = NextRng01() - 0.5f;
                    d.Phase = NextRng01();
                }
                _droplets[i] = d;

                float t = Mathf.Clamp01(d.Age / Mathf.Max(0.01f, d.Lifetime));
                Vector3 pos;
                if (!d.IsPlungeBurst)
                {
                    // Parabolic ballistic ski-jump arc from lipPosXYZ -> impactPosXYZ across curtainWidthM
                    Vector3 baseArc = Vector3.Lerp(_spillwayLipPos, _spillwayImpactPos, t);
                    float parabola = 4.0f * t * (1.0f - t) * d.ArcLiftM * (0.65f + 0.55f * gateOpen01);
                    float lateralM = d.LateralFrac * _spillwayCurtainWidthM * (0.92f + 0.25f * t);
                    pos = baseArc + lateralAxis * lateralM + new Vector3(0f, parabola, 0f);
                }
                else
                {
                    // Plunge-cauldron splash spray bursting upward and outward around impactPosXYZ
                    float burstAngle = d.Phase * 6.2831853f;
                    float spread = (4.5f + t * 18.0f) * (0.65f + 0.45f * gateOpen01);
                    float lift = (1.0f - (2.0f * t - 1.0f) * (2.0f * t - 1.0f)) * (6.5f + 5.0f * gateOpen01);
                    pos = new Vector3(
                        _spillwayImpactPos.x + Mathf.Cos(burstAngle) * spread + lateralAxis.x * (d.LateralFrac * 14.0f),
                        _spillwayImpactPos.y + 0.6f + lift,
                        _spillwayImpactPos.z + Mathf.Sin(burstAngle) * spread + lateralAxis.z * (d.LateralFrac * 14.0f));
                }

                float alpha = Mathf.Sin(t * Mathf.PI) * (0.52f + 0.34f * gateOpen01);
                float sc = d.Scale * (0.85f + 0.45f * t);
                _dropletMatrices[i] = Matrix4x4.TRS(pos, camBillboardRot, new Vector3(sc, sc * 1.18f, 1.0f));
                _dropletColors[i] = new Vector4(0.92f, 0.99f, 1.00f, 1.0f);
                _dropletParams[i] = new Vector4(d.Phase, alpha, 1.0f, 0f);
            }

            if (_sprayMat != null)
            {
                _dropletMpb.SetVectorArray(IdBaseColor, _dropletColors);
                _dropletMpb.SetVectorArray(IdVfxParams, _dropletParams);
                DrawInstancedSafe(_quadMesh, _sprayMat, _dropletMatrices, activeCount, _dropletMpb);
            }
        }

        private void StepRainSplashRings(float dt, float rainIntensity, Vector3 camPos)
        {
            if (rainIntensity <= 0.05f || _activeRainSplashes <= 0)
            {
                return;
            }

            int activeCount = Mathf.Clamp(
                Mathf.RoundToInt(_activeRainSplashes * Mathf.Clamp01(rainIntensity * 1.15f)),
                0,
                _activeRainSplashes);
            if (activeCount <= 0)
            {
                return;
            }

            for (int i = 0; i < activeCount; i++)
            {
                RainSplashParticle sp = _rainSplashes[i];
                sp.Age += dt;
                if (sp.Age >= sp.Lifetime)
                {
                    RespawnRainSplash(ref sp, camPos, resetAge: true);
                }
                _rainSplashes[i] = sp;

                float prog = Mathf.Clamp01(sp.Age / Mathf.Max(0.01f, sp.Lifetime));
                float diameter = sp.MaxRadius * 2.0f * (0.35f + 0.65f * prog);
                float alpha = (1.0f - prog) * Mathf.Clamp01(prog * 6.0f) * (0.45f + 0.40f * rainIntensity);

                _rainSplashMatrices[i] = Matrix4x4.TRS(
                    sp.Position,
                    Quaternion.Euler(90.0f, sp.YawDeg, 0f),
                    new Vector3(diameter, diameter, 1.0f));
                _rainSplashColors[i] = new Vector4(0.84f, 0.96f, 0.98f, 1.0f);
                _rainSplashParams[i] = new Vector4(prog, alpha, 1.0f, 0.0f);
            }

            if (_splashMat != null)
            {
                _rainSplashMpb.SetVectorArray(IdBaseColor, _rainSplashColors);
                _rainSplashMpb.SetVectorArray(IdVfxParams, _rainSplashParams);
                DrawInstancedSafe(_quadMesh, _splashMat, _rainSplashMatrices, activeCount, _rainSplashMpb);
            }
        }

        #endregion

        #region Particle Helpers & Fallbacks

        private void InitPetalParticle(ref PetalParticle p, int zoneIndex, bool warmStart)
        {
            if (zoneIndex < 0 || zoneIndex >= _petalZones.Length)
            {
                return;
            }

            PetalZoneData z = _petalZones[zoneIndex];
            float angle = NextRng01() * 6.2831853f;
            float rad = Mathf.Sqrt(NextRng01()) * z.RadiusM;
            float wx = z.CenterXZ.x + Mathf.Cos(angle) * rad;
            float wz = z.CenterXZ.y + Mathf.Sin(angle) * rad;
            float wy = Mathf.Lerp(z.MinY, z.MaxY, NextRng01());
            if (_heightSampler != null)
            {
                float groundY = _heightSampler.SampleTerrainHeight(wx, wz);
                wy = Mathf.Max(wy, groundY + 1.8f + NextRng01() * 14.0f);
            }

            float life = 6.0f + NextRng01() * 7.5f;
            p.ZoneIndex = zoneIndex;
            p.Position = new Vector3(wx, wy, wz);
            p.Lifetime = life;
            p.Age = warmStart ? (NextRng01() * life) : 0f;
            p.Phase = NextRng01();
            p.FallSpeed = z.IsBambooLeaf ? (0.45f + NextRng01() * 0.55f) : (0.32f + NextRng01() * 0.45f);
            p.SwayFreq = 0.85f + NextRng01() * 1.15f;
            p.Scale = z.IsBambooLeaf ? (0.28f + NextRng01() * 0.22f) : (0.24f + NextRng01() * 0.18f);
            p.IsBambooLeaf = z.IsBambooLeaf;

            if (z.IsBambooLeaf)
            {
                p.Tint = new Vector4(0.92f + NextRng01() * 0.08f, 1.0f, 0.88f + NextRng01() * 0.10f, 0.94f);
            }
            else
            {
                // Soft Hoa Ban ivory-blush to orchid-rose variation
                float blush = NextRng01();
                p.Tint = new Vector4(1.0f, Mathf.Lerp(0.86f, 0.98f, blush), Mathf.Lerp(0.90f, 0.99f, blush), 0.95f);
            }
        }

        private void SnapInitialRainSplashes(Vector3 camPos)
        {
            for (int i = 0; i < _rainSplashes.Length; i++)
            {
                RespawnRainSplash(ref _rainSplashes[i], camPos, resetAge: false);
            }
        }

        private void RespawnRainSplash(ref RainSplashParticle sp, Vector3 camPos, bool resetAge)
        {
            float angle = NextRng01() * 6.2831853f;
            float dist = 3.0f + Mathf.Sqrt(NextRng01()) * 32.0f;
            float wx = camPos.x + Mathf.Cos(angle) * dist;
            float wz = camPos.z + Mathf.Sin(angle) * dist;

            float wy = camPos.y - 2.0f;
            if (_heightSampler != null)
            {
                float walkY = _heightSampler.SampleWalkableHeight(wx, wz);
                float waterY = _heightSampler.SampleWaterSurfaceY(wx, wz);
                wy = Mathf.Max(walkY, waterY) + 0.045f;
            }

            sp.Position = new Vector3(wx, wy, wz);
            sp.YawDeg = NextRng01() * 360f;
            if (resetAge)
            {
                sp.Age = 0f;
            }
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

        private Vector3 ResolveCameraPosition()
        {
            Camera cam = ResolveActiveMainCamera();
            return cam != null ? cam.transform.position : new Vector3(-560.0f, 75.0f, -380.0f);
        }

        private static Vector3 ResolvePosition(float[] posXYZ, float[] unityPosXYZ, bool flipZFromThreeRh)
        {
            if (unityPosXYZ != null && unityPosXYZ.Length >= 3)
            {
                return new Vector3(unityPosXYZ[0], unityPosXYZ[1], unityPosXYZ[2]);
            }
            if (posXYZ != null && posXYZ.Length >= 3)
            {
                return new Vector3(posXYZ[0], posXYZ[1], flipZFromThreeRh ? -posXYZ[2] : posXYZ[2]);
            }
            return Vector3.zero;
        }

        private static Color ParseHexColorOrDefault(string hex, Color fallback)
        {
            if (!string.IsNullOrEmpty(hex) && ColorUtility.TryParseHtmlString(hex, out Color parsed))
            {
                return parsed;
            }
            return fallback;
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

            int drawCount = Mathf.Min(count, Mathf.Min(MaxInstancesPerBatch, matrices.Length));
            RenderParams rp = new RenderParams(mat)
            {
                matProps = propBlock,
                shadowCastingMode = ShadowCastingMode.Off,
                receiveShadows = false,
                layer = 0,
                lightProbeUsage = LightProbeUsage.Off,
                reflectionProbeUsage = ReflectionProbeUsage.Off,
                worldBounds = new Bounds(new Vector3(0f, 110f, 0f), new Vector3(1600f, 320f, 1400f))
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

        /// <summary>
        /// Built-in compiled Unity Left-Handed fallback VFX anchors matching Na Hang landmarks
        /// when <c>Resources/ghibli_vfx_spec.json</c> has not yet been compiled.
        /// </summary>
        private static GhibliVfxSpecDto CreateCompiledLhFallbackSpec()
        {
            return new GhibliVfxSpecDto
            {
                schemaVersion = "1.0.0",
                coordinateSystem = "unity_left_handed_y_up",
                regionSlug = "na_hang",
                qualityBudgets = new VfxQualityBudgetsDto(),
                woodsmokeEmitters = new[]
                {
                    new WoodsmokeEmitterDto { id = "forge_chimney", landmarkId = "tay_watermill_and_forge", posXYZ = new[] { -489.2f, 49.0f, -378.1f }, radiusM = 0.72f, riseHeightM = 16.5f, coupledToHearth = true },
                    new WoodsmokeEmitterDto { id = "distillery_still_0", landmarkId = "ruou_men_la_distillery", posXYZ = new[] { -582.5f, 49.2f, -252.5f }, radiusM = 0.48f, riseHeightM = 9.5f, isSteam = true },
                    new WoodsmokeEmitterDto { id = "distillery_still_1", landmarkId = "ruou_men_la_distillery", posXYZ = new[] { -585.8f, 49.2f, -255.8f }, radiusM = 0.48f, riseHeightM = 9.5f, isSteam = true },
                    new WoodsmokeEmitterDto { id = "tay_homestead_west_1_smoke", landmarkId = "tay_homestead_west_1", posXYZ = new[] { -623.36f, 55.2f, -274.9f }, radiusM = 0.65f, riseHeightM = 14.0f },
                    new WoodsmokeEmitterDto { id = "tay_homestead_west_2_smoke", landmarkId = "tay_homestead_west_2", posXYZ = new[] { -605.33f, 55.8f, -229.98f }, radiusM = 0.65f, riseHeightM = 14.0f },
                    new WoodsmokeEmitterDto { id = "tay_homestead_west_3_smoke", landmarkId = "tay_homestead_west_3", posXYZ = new[] { -526.6f, 56.5f, -30.46f }, radiusM = 0.65f, riseHeightM = 13.5f },
                    new WoodsmokeEmitterDto { id = "tay_homestead_south_1_smoke", landmarkId = "tay_homestead_south_1", posXYZ = new[] { -396.54f, 53.0f, -430.16f }, radiusM = 0.65f, riseHeightM = 13.5f },
                    new WoodsmokeEmitterDto { id = "tay_homestead_south_2_smoke", landmarkId = "tay_homestead_south_2", posXYZ = new[] { -426.33f, 52.8f, -436.96f }, radiusM = 0.65f, riseHeightM = 13.5f },
                    new WoodsmokeEmitterDto { id = "tay_homestead_south_3_smoke", landmarkId = "tay_homestead_south_3", posXYZ = new[] { -641.3f, 53.2f, -514.16f }, radiusM = 0.65f, riseHeightM = 13.5f }
                },
                campfireEmitters = new[]
                {
                    new CampfireEmitterDto { id = "la_ca_quan_campfire", landmarkId = "la_ca_quan_cafe", posXYZ = new[] { -546.2f, 47.4f, -408.8f }, radiusM = 0.85f, flameHeightM = 1.65f, emberRate = 12f },
                    new CampfireEmitterDto { id = "na_hang_camping_campfire", landmarkId = "na_hang_camping", posXYZ = new[] { -615.4f, 50.2f, -485.6f }, radiusM = 0.92f, flameHeightM = 1.80f, emberRate = 14f }
                },
                lanternHaloAnchors = new[]
                {
                    new LanternHaloAnchorDto { id = "cafe_l1", posXYZ = new[] { -544.0f, 50.2f, -404.0f }, radiusM = 2.6f, colorHex = "#ffbe63", hasMoths = true },
                    new LanternHaloAnchorDto { id = "cafe_l2", posXYZ = new[] { -551.2f, 50.2f, -407.2f }, radiusM = 2.6f, colorHex = "#ffbe63", hasMoths = true },
                    new LanternHaloAnchorDto { id = "cafe_l3", posXYZ = new[] { -547.6f, 51.0f, -401.5f }, radiusM = 2.8f, colorHex = "#ffc973", hasMoths = true },
                    new LanternHaloAnchorDto { id = "camp_l1", posXYZ = new[] { -614.0f, 52.4f, -490.0f }, radiusM = 2.5f, colorHex = "#ffb852", hasMoths = true },
                    new LanternHaloAnchorDto { id = "camp_l2", posXYZ = new[] { -621.0f, 52.4f, -495.5f }, radiusM = 2.5f, colorHex = "#ffb852", hasMoths = true },
                    new LanternHaloAnchorDto { id = "camp_l3", posXYZ = new[] { -610.5f, 52.0f, -484.0f }, radiusM = 2.4f, colorHex = "#ffc468", hasMoths = true },
                    new LanternHaloAnchorDto { id = "bridge_l1", posXYZ = new[] { -666.0f, 58.2f, -402.0f }, radiusM = 3.2f, colorHex = "#ffd182", hasMoths = false },
                    new LanternHaloAnchorDto { id = "bridge_l2", posXYZ = new[] { -658.5f, 58.2f, -420.5f }, radiusM = 3.2f, colorHex = "#ffd182", hasMoths = false },
                    new LanternHaloAnchorDto { id = "bridge_l3", posXYZ = new[] { -651.0f, 58.2f, -439.0f }, radiusM = 3.2f, colorHex = "#ffd182", hasMoths = false },
                    new LanternHaloAnchorDto { id = "bridge_l4", posXYZ = new[] { -643.5f, 58.2f, -457.5f }, radiusM = 3.2f, colorHex = "#ffd182", hasMoths = false },
                    new LanternHaloAnchorDto { id = "pier_l1", posXYZ = new[] { 155.0f, 95.8f, 178.0f }, radiusM = 2.8f, colorHex = "#ffbe63", hasMoths = true },
                    new LanternHaloAnchorDto { id = "pier_l2", posXYZ = new[] { 164.0f, 95.8f, 186.0f }, radiusM = 2.8f, colorHex = "#ffbe63", hasMoths = true },
                    new LanternHaloAnchorDto { id = "west1_l1", posXYZ = new[] { -620.0f, 52.8f, -272.0f }, radiusM = 2.4f, colorHex = "#ffb858", hasMoths = true },
                    new LanternHaloAnchorDto { id = "west1_l2", posXYZ = new[] { -627.0f, 52.8f, -277.5f }, radiusM = 2.4f, colorHex = "#ffb858", hasMoths = false },
                    new LanternHaloAnchorDto { id = "west2_l1", posXYZ = new[] { -602.0f, 53.0f, -227.5f }, radiusM = 2.4f, colorHex = "#ffb858", hasMoths = true },
                    new LanternHaloAnchorDto { id = "west2_l2", posXYZ = new[] { -609.0f, 53.0f, -233.0f }, radiusM = 2.4f, colorHex = "#ffb858", hasMoths = false },
                    new LanternHaloAnchorDto { id = "forge_l1", posXYZ = new[] { -491.5f, 47.8f, -376.0f }, radiusM = 2.6f, colorHex = "#ff9f3d", hasMoths = true },
                    new LanternHaloAnchorDto { id = "forge_l2", posXYZ = new[] { -496.0f, 47.6f, -383.5f }, radiusM = 2.4f, colorHex = "#ffad4a", hasMoths = false },
                    new LanternHaloAnchorDto { id = "distill_l1", posXYZ = new[] { -581.5f, 50.6f, -251.0f }, radiusM = 2.5f, colorHex = "#ffbe63", hasMoths = true },
                    new LanternHaloAnchorDto { id = "distill_l2", posXYZ = new[] { -587.0f, 50.6f, -257.5f }, radiusM = 2.5f, colorHex = "#ffbe63", hasMoths = true },
                    new LanternHaloAnchorDto { id = "plaza_l1", posXYZ = new[] { -604.0f, 53.2f, -253.0f }, radiusM = 3.0f, colorHex = "#ffc468", hasMoths = true },
                    new LanternHaloAnchorDto { id = "south1_l1", posXYZ = new[] { -396.5f, 50.8f, -430.2f }, radiusM = 2.4f, colorHex = "#ffbe63", hasMoths = false },
                    new LanternHaloAnchorDto { id = "south2_l1", posXYZ = new[] { -426.3f, 50.6f, -437.0f }, radiusM = 2.4f, colorHex = "#ffbe63", hasMoths = false },
                    new LanternHaloAnchorDto { id = "south3_l1", posXYZ = new[] { -641.3f, 51.0f, -514.2f }, radiusM = 2.4f, colorHex = "#ffbe63", hasMoths = false }
                },
                petalAndLeafZones = new[]
                {
                    new PetalAndLeafZoneDto { id = "hoa_ban_tay_plaza", centerXZ = new[] { -604.0f, -253.0f }, radiusM = 58.0f, minY = 50.0f, maxY = 74.0f, kind = "hoa_ban_petal" },
                    new PetalAndLeafZoneDto { id = "hoa_ban_cafe_terrace", centerXZ = new[] { -548.0f, -406.0f }, radiusM = 52.0f, minY = 47.0f, maxY = 68.0f, kind = "hoa_ban_petal" },
                    new PetalAndLeafZoneDto { id = "hoa_ban_se_viewpoint", centerXZ = new[] { 419.0f, -252.0f }, radiusM = 56.0f, minY = 104.0f, maxY = 132.0f, kind = "hoa_ban_petal" },
                    new PetalAndLeafZoneDto { id = "bamboo_watermill_gorge", centerXZ = new[] { -492.0f, -380.0f }, radiusM = 54.0f, minY = 45.0f, maxY = 66.0f, kind = "bamboo_leaf" },
                    new PetalAndLeafZoneDto { id = "bamboo_camping_bank", centerXZ = new[] { -617.0f, -492.0f }, radiusM = 52.0f, minY = 46.0f, maxY = 65.0f, kind = "bamboo_leaf" },
                    new PetalAndLeafZoneDto { id = "bamboo_south_meadow", centerXZ = new[] { -412.0f, -432.0f }, radiusM = 56.0f, minY = 47.0f, maxY = 68.0f, kind = "bamboo_leaf" }
                },
                valleyMistRibbons = new[]
                {
                    new ValleyMistRibbonDto { id = "gam_river_tailrace_mist", posXYZ = new[] { -260.0f, 43.2f, -120.0f }, widthM = 52.0f, lengthM = 145.0f, yawRad = 0.58f },
                    new ValleyMistRibbonDto { id = "gam_river_mid_gorge_mist", posXYZ = new[] { -425.0f, 43.1f, -320.0f }, widthM = 56.0f, lengthM = 155.0f, yawRad = 0.72f },
                    new ValleyMistRibbonDto { id = "gam_river_bridge_mist", posXYZ = new[] { -585.0f, 43.0f, -435.0f }, widthM = 54.0f, lengthM = 140.0f, yawRad = 0.45f },
                    new ValleyMistRibbonDto { id = "reservoir_west_cove_mist", posXYZ = new[] { 85.0f, 93.2f, 240.0f }, widthM = 64.0f, lengthM = 165.0f, yawRad = -0.35f },
                    new ValleyMistRibbonDto { id = "reservoir_pier_cove_mist", posXYZ = new[] { 230.0f, 93.2f, 155.0f }, widthM = 58.0f, lengthM = 150.0f, yawRad = 0.25f }
                },
                spillwaySprayAnchor = new SpillwaySprayAnchorDto
                {
                    lipPosXYZ = new[] { -134.0f, 53.5f, 102.0f },
                    impactPosXYZ = new[] { -195.0f, 43.4f, 7.4f },
                    curtainWidthM = 38.0f
                }
            };
        }

        #endregion
    }
}
