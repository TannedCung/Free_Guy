using System;
using System.Collections.Generic;
using FreeGuy.Characters;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-GC Unity 6 URP runtime director for the Studio Ghibli Vivid Koi Ponds, Crystal Stream-Pools,
    /// 8 Slackwater crystal-water shoal reefs (depth-tinted boulders, waterline cel-foam collars, swaying
    /// 3D kelp, ochre reeds, V-notched lily pads + pink/cream lotus blooms, orange/gold carp schools,
    /// 12 deep spotted Cá Lăng / ray silhouettes, 6 back-floating river otters), and 3 moored wooden
    /// sampan anglers with tapered bamboo rods, taut lines, bobbers, concentric expanding ripple rings,
    /// and curved C-arc wakes from <c>Resources/ghibli_vivid_ponds.json</c>.
    /// </summary>
    public sealed class GhibliVividPondKoiDirector : MonoBehaviour
    {
        public const string DefaultResourceKey = "ghibli_vivid_ponds";
        private const int SpeciesCount = 3; // 0 = Kohaku Koi, 1 = Gold/Kohaku Koi, 2 = Dappled Stream Fish

        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdDayFactor = Shader.PropertyToID("_FreeGuyDayFactor");
        private static readonly int IdSunDir = Shader.PropertyToID("_FreeGuySunDir");
        private static readonly int IdAtmosphereExtra = Shader.PropertyToID("_FreeGuyAtmosphereExtra");
        private static readonly int IdQualityLevel = Shader.PropertyToID("_FreeGuyQualityLevel");

        private static readonly Vector2 SmoothUv = new Vector2(2.0f, 0.0f);

        #region Cross-Engine JSON Schema (ghibli_vivid_ponds.json)

        [Serializable]
        public sealed class DriftwoodLogJson
        {
            public float[] localOffsetXZ;
            public float lengthM = 2.4f;
            public float radiusM = 0.16f;
            public float yawRad;
            public float tiltRad;
        }

        [Serializable]
        public sealed class WeirStepJson
        {
            public bool enabled;
            public float upstreamAngleRad;
            public float arcSpanRad;
            public float crestRiseM;
            public int stepCount;
            public int foamBeadCount;
        }

        [Serializable]
        public sealed class VividPondZoneJson
        {
            public string id;
            public string name;
            public string vietnameseName;
            public string landmarkId;
            public string paletteType;
            public float[] centerXZ;
            public float[] radiusXZ;
            public float yawRad;
            public float shapeLobeAmp = 0.15f;
            public float groundDatumY = 47.2f;
            public float waterSurfaceY = 47.82f;
            public float clearBedDepthM = 0.58f;
            public bool unitySkipInMeshPass;
            public float[] currentDirXZ;
            public float celShadowAngleRad;
            public string fishSpecies;
            public int fishCount = 6;
            public float fishBodyLengthM = 0.54f;
            public float swimSpeedMps = 0.48f;
            public int eelgrassTuftCount = 12;
            public int bankFernTuftCount = 14;
            public int mossyBoulderCount = 14;
            public int yCausticCount = 12;
            public float shorelineFoamArc = 0.4f;
            public DriftwoodLogJson[] driftwoodLogs;
            public WeirStepJson weir;
        }

        [Serializable]
        public sealed class SlackwaterConfigJson
        {
            public float crystalShallowDepthM = 2.6f;
            public int kelpBladesPerShoal = 26;
            public int reedsPerShoal = 14;
            public int lilyPadsPerShoal = 12;
            public int lotusBloomsPerShoal = 4;
            public int carpPerShoal = 9;
            public int submergedBouldersPerShoal = 14;
            public int deepShadowRayCountTotal = 12;
            public int riverOtterCountTotal = 6;
            public int celRibbonCountPerShoal = 10;
        }

        [Serializable]
        public sealed class SlackwaterShoalJson
        {
            public string id;
            public string name;
            public string landmarkId;
            public float[] centerXZ;
            public float radiusM = 14.0f;
            public float waterSurfaceY = 92.0f;
            public float yawRad;
            public int otterCount;
            public bool hasReedPatch = true;
            public bool hasLilyPads = true;
        }

        [Serializable]
        public sealed class MooredSampanAnglerJson
        {
            public string id;
            public string anglerName;
            public string role;
            public string landmarkId;
            public float[] posXZ;
            public float waterSurfaceY = 92.0f;
            public float yawRad;
            public float[] bobberOffsetXZ;
            public string shirtHex = "#2f4e6d";
            public string hatType = "conical_non_la";
        }

        [Serializable]
        public sealed class VividPondsPaletteJson
        {
            public string vividTurquoiseBedHex = "#59cbc4";
            public string vividTurquoiseHighlightHex = "#7be0d8";
            public string vividTurquoiseDeepMidHex = "#42b2ac";
            public string clearAquaSandBedHex = "#bee9ee";
            public string clearAquaHighlightHex = "#d8f5f7";
            public string clearAquaPebbleHex = "#89c2d1";
            public string warmSandyBankHex = "#dfc8a8";
            public string celCanopyShadowIndigoHex = "#1e4968";
            public string celRimShadowTealHex = "#26545a";
            public string weirCurtainIndigoHex = "#153758";
            public string weirStreakAquaHex = "#7ab4d4";
            public string weirFoamLaceHex = "#ffffff";
            public string shorelineFoamHex = "#ffffff";
            public string yCausticShimmerHex = "#f2fffd";
            public string driftwoodLogHex = "#9b8c82";
            public string driftwoodSunlitHex = "#b8aca2";
            public string driftwoodSubmergedShadeHex = "#666266";
            public string eelgrassRibbonHex = "#56a872";
            public string eelgrassTipHex = "#82cc8e";
            public string bankFernChartreuseHex = "#9cd654";
            public string bankFernTipHex = "#bae668";
            public string bankFernShadeHex = "#31633c";
            public string mossyBoulderStoneHex = "#8d7258";
            public string mossyBoulderWarmHex = "#a7896c";
            public string mossyBoulderCapHex = "#5f9648";
            public string koiOrangeVermilionHex = "#ea5b14";
            public string koiIvoryWhiteHex = "#fcfbf7";
            public string koiGoldAccentHex = "#f0a828";
            public string streamFishCopperHex = "#d47a42";
            public string streamFishSlateHex = "#2c3f4f";
            public string fishFloorShadowHex = "#1e4c54";
            public float fishFloorShadowBaseOpacity = 0.52f;
            public string slackwaterEmeraldShallowHex = "#44c298";
            public string slackwaterDeepJadeHex = "#1c7a78";
            public string slackwaterHighlightRibbonHex = "#9ef0e6";
            public string slackwaterTwilightLanternAmberHex = "#ffb84d";
            public string slackwaterLotusPinkHex = "#f48fa4";
            public string slackwaterLotusCreamHex = "#fff4e0";
            public string slackwaterOtterPeltHex = "#5a4130";
            public string slackwaterRayShadowHex = "#1a3c42";
        }

        [Serializable]
        public sealed class VividPondQualityScalingJson
        {
            public float highScale = 1.0f;
            public float balancedScale = 0.72f;
            public float fastScale = 0.45f;
            public int minFishPerPond = 2;
        }

        [Serializable]
        public sealed class GhibliVividPondsManifestJson
        {
            public string version = "1.0.0";
            public string coordinateSystem = "unity_left_handed_y_up";
            public VividPondsPaletteJson palette = new VividPondsPaletteJson();
            public SlackwaterConfigJson slackwaterConfig = new SlackwaterConfigJson();
            public SlackwaterShoalJson[] slackwaterShoals = Array.Empty<SlackwaterShoalJson>();
            public MooredSampanAnglerJson[] mooredSampanAnglers = Array.Empty<MooredSampanAnglerJson>();
            public VividPondQualityScalingJson qualityScaling = new VividPondQualityScalingJson();
            public VividPondZoneJson[] ponds = Array.Empty<VividPondZoneJson>();
        }

        #endregion

        #region Preallocated Runtime Structs

        private struct PondRuntimeData
        {
            public Vector2 CenterUnityXZ;
            public Vector2 RadiusXZ;
            public float CosYaw;
            public float SinYaw;
            public float ShapeLobeAmp;
            public float SeedPhase;
            public float WaterSurfaceY;
            public float ClearBedDepthM;
        }

        private struct FishRuntimeSlot
        {
            public int PondIndex;
            public bool IsShoalCarp;
            public byte SpeciesIndex; // 0 = Kohaku Koi, 1 = Gold Koi, 2 = Dappled Stream Fish
            public float OrbitPhase0;
            public float OrbitSpeedRadS;
            public float LobeHarmonicPhase;
            public float RadiusFracA;
            public float RadiusFracB;
            public float DirectionSign;
            public float SubmergeDepthM;
            public float BodyLengthM;
            public float SwimPhase;
            public float WaveFreq;
            public Vector2 CenterOffsetLocal;
            public Vector3 LastFishPosWS;
            public Vector3 LastShadowPosWS;
            public float LastYawRad;
        }

        private struct CausticRuntimeSlot
        {
            public Vector3 BasePosWS;
            public float BaseYawDeg;
            public float Scale;
            public float Phase;
            public float DriftRadiusM;
            public float Speed;
        }

        private struct ShoalRuntimeData
        {
            public Vector2 CenterXZ;
            public float RadiusM;
            public float WaterSurfaceY;
            public float YawRad;
            public float CosYaw;
            public float SinYaw;
            public float SeedPhase;
            public int OtterCount;
            public bool HasReedPatch;
            public bool HasLilyPads;
        }

        private struct RayRuntimeSlot
        {
            public int ShoalIndex;
            public float OrbitPhase0;
            public float OrbitSpeedRadS;
            public float RadiusFracA;
            public float RadiusFracB;
            public float DirectionSign;
            public float SubmergeDepthM;
            public float BodyScale;
            public float TailPhase;
            public float TailFreq;
            public Vector2 LocalBiasXZ;
        }

        private struct OtterRuntimeSlot
        {
            public Vector2 AnchorXZ;
            public float WaterSurfaceY;
            public float OrbitRadiusM;
            public float OrbitPhase0;
            public float OrbitSpeed;
            public float BobPhase;
            public float BaseYawDeg;
            public float Scale;
            public Vector3 CurrentPosWS;
        }

        private struct FoamCollarSlot
        {
            public Vector3 CenterWS;
            public float Radius;
            public float Phase;
            public float BaseYawDeg;
        }

        private struct SwayPlantSlot
        {
            public Vector3 BasePosWS;
            public float BaseYawDeg;
            public float ScaleX;
            public float ScaleY;
            public float Phase;
            public float SwayAmpDeg;
            public float BobAmpM;
        }

        private struct SampanRuntimeSlot
        {
            public Vector2 PosXZ;
            public float WaterSurfaceY;
            public float YawDeg;
            public Vector2 BobberWorldXZ;
            public Vector3 RodTipLocalPos;
            public float Phase;
            public Transform SampanRoot;
            public Transform LineTransform;
            public Transform BobberTransform;
            public VillagerAnimatorDriver AnglerDriver;
            public float AnglerTickAccum;
            public Vector3 WakePosWS;
            public float WakeYawDeg;
        }

        private struct RippleRingSlot
        {
            public int SourceKind; // 0 = sampan bobber, 1 = floating otter
            public int SourceIndex;
            public float PhaseOffset;
            public float Speed;
            public float MinRadius;
            public float MaxRadius;
        }

        #endregion

        [Header("Cross-Engine Manifest & Optional Terrain Assets")]
        [SerializeField] private TextAsset pondManifestAsset = null;
        [SerializeField] private TextAsset worldVectorsJsonAsset = null;
        [SerializeField] private TextAsset terrainCoreRawAsset = null;

        [Header("URP Studio Ghibli Materials (Auto-Synthesized if Unassigned)")]
        [SerializeField] private Material pondBedMaterial = null;
        [SerializeField] private Material pondPropsMaterial = null;
        [SerializeField] private Material koiInstancedMaterial = null;
        [SerializeField] private Material koiShadowMaterial = null;
        [SerializeField] private Material eelgrassInstancedMaterial = null;
        [SerializeField] private Material causticInstancedMaterial = null;
        [SerializeField] private GameObject anglerHumanoidPrefab = null;

        private GhibliVividPondsManifestJson _manifest;
        private WorldHeightSampler _heightSampler;
        private PondRuntimeData[] _pondRuntimes = Array.Empty<PondRuntimeData>();
        private FishRuntimeSlot[] _allFishSlots = Array.Empty<FishRuntimeSlot>();
        private int[] _activeFishIndices = Array.Empty<int>();

        // Preallocated per-species 3-segment articulated Koi Matrix4x4[] buffers (ZERO per-frame GC!)
        private readonly Matrix4x4[][] _koiAntMatrices = new Matrix4x4[SpeciesCount][];
        private readonly Matrix4x4[][] _koiMidMatrices = new Matrix4x4[SpeciesCount][];
        private readonly Matrix4x4[][] _koiTailMatrices = new Matrix4x4[SpeciesCount][];
        private readonly int[] _speciesActiveCounts = new int[SpeciesCount];

        // Preallocated 3-segment undulating pond-floor shadow Matrix4x4[] buffers
        private Matrix4x4[] _shadowAntMatrices = Array.Empty<Matrix4x4>();
        private Matrix4x4[] _shadowMidMatrices = Array.Empty<Matrix4x4>();
        private Matrix4x4[] _shadowTailMatrices = Array.Empty<Matrix4x4>();

        // Preallocated eelgrass & surface Y-caustic Matrix4x4[] buffers (for terrace ponds)
        private Matrix4x4[] _eelgrassMatrices = Array.Empty<Matrix4x4>();
        private CausticRuntimeSlot[] _causticSlots = Array.Empty<CausticRuntimeSlot>();
        private Matrix4x4[] _causticMatrices = Array.Empty<Matrix4x4>();

        // Slackwater Reef & Sampan Angler Preallocated Runtime Buffers (ZERO per-frame GC!)
        private ShoalRuntimeData[] _shoalRuntimes = Array.Empty<ShoalRuntimeData>();
        private FishRuntimeSlot[] _shoalCarpSlots = Array.Empty<FishRuntimeSlot>();
        private readonly Matrix4x4[][] _shoalCarpAntMatrices = new Matrix4x4[SpeciesCount][];
        private readonly Matrix4x4[][] _shoalCarpMidMatrices = new Matrix4x4[SpeciesCount][];
        private readonly Matrix4x4[][] _shoalCarpTailMatrices = new Matrix4x4[SpeciesCount][];
        private readonly int[] _shoalCarpSpeciesCounts = new int[SpeciesCount];
        private Matrix4x4[] _shoalCarpShAntMatrices = Array.Empty<Matrix4x4>();
        private Matrix4x4[] _shoalCarpShMidMatrices = Array.Empty<Matrix4x4>();
        private Matrix4x4[] _shoalCarpShTailMatrices = Array.Empty<Matrix4x4>();

        private RayRuntimeSlot[] _raySlots = Array.Empty<RayRuntimeSlot>();
        private Matrix4x4[] _rayBodyMatrices = Array.Empty<Matrix4x4>();
        private Matrix4x4[] _rayTailMatrices = Array.Empty<Matrix4x4>();

        private Matrix4x4[] _shoalKelpMatrices = Array.Empty<Matrix4x4>();
        private SwayPlantSlot[] _reedSlots = Array.Empty<SwayPlantSlot>();
        private Matrix4x4[] _reedMatrices = Array.Empty<Matrix4x4>();

        private SwayPlantSlot[] _lilyPadSlots = Array.Empty<SwayPlantSlot>();
        private Matrix4x4[] _lilyPadMatrices = Array.Empty<Matrix4x4>();
        private SwayPlantSlot[] _lotusPinkSlots = Array.Empty<SwayPlantSlot>();
        private Matrix4x4[] _lotusPinkMatrices = Array.Empty<Matrix4x4>();
        private SwayPlantSlot[] _lotusCreamSlots = Array.Empty<SwayPlantSlot>();
        private Matrix4x4[] _lotusCreamMatrices = Array.Empty<Matrix4x4>();

        private OtterRuntimeSlot[] _otterSlots = Array.Empty<OtterRuntimeSlot>();
        private Matrix4x4[] _otterMatrices = Array.Empty<Matrix4x4>();

        private FoamCollarSlot[] _foamCollarSlots = Array.Empty<FoamCollarSlot>();
        private Matrix4x4[] _foamCollarMatrices = Array.Empty<Matrix4x4>();

        private SampanRuntimeSlot[] _sampanSlots = Array.Empty<SampanRuntimeSlot>();
        private Matrix4x4[] _sampanWakeMatrices = Array.Empty<Matrix4x4>();

        private RippleRingSlot[] _rippleSlots = Array.Empty<RippleRingSlot>();
        private Matrix4x4[] _rippleMatrices = Array.Empty<Matrix4x4>();
        private Vector4[] _rippleColors = Array.Empty<Vector4>();

        // Shared Meshes
        private readonly Mesh[] _koiAntMeshes = new Mesh[SpeciesCount];
        private readonly Mesh[] _koiMidMeshes = new Mesh[SpeciesCount];
        private readonly Mesh[] _koiTailMeshes = new Mesh[SpeciesCount];
        private Mesh _shadowAntMesh;
        private Mesh _eelgrassClusterMesh;
        private Mesh _yCausticRibbonMesh;
        private Mesh _staticBedsMesh;
        private Mesh _staticPropsAndWeirMesh;

        private Mesh _shoalBouldersMesh;
        private Mesh _shoalKelpMesh;
        private Mesh _emergentReedMesh;
        private Mesh _lilyPadMesh;
        private Mesh _lotusPinkMesh;
        private Mesh _lotusCreamMesh;
        private Mesh _rayBodyMesh;
        private Mesh _rayTailMesh;
        private Mesh _riverOtterMesh;
        private Mesh _foamCollarMesh;
        private Mesh _rippleRingMesh;
        private Mesh _curvedCArcWakeMesh;
        private Mesh _unitFishingLineMesh;
        private Mesh _bobberFloatMesh;

        // Slackwater Queue-Tiered URP Materials
        private Material _rayShadowMat;            // Queue 2980
        private Material _shoalBoulderMat;         // Queue 2982
        private Material _shoalCarpShadowMat;      // Queue 2983
        private Material _shoalKelpMat;            // Queue 2984
        private Material _shoalCarpMat;            // Queue 2986
        private Material _otterMat;                // Queue 2995
        private Material _foamCollarMat;           // Queue 2996
        private Material _lilyLotusMat;            // Queue 2997
        private Material _surfacePropsMat;         // Queue 2998 (non-instanced sampans/lines/bobbers)
        private Material _surfacePropsInstancedMat;// Queue 2998 (instanced reeds)
        private Material _surfaceRippleWakeMat;    // Queue 2998 (screen-blended concentric ripples + C-arc wakes)

        private readonly List<UnityEngine.Object> _ownedRuntimeObjects = new List<UnityEngine.Object>(64);
        private readonly List<GameObject> _ownedChildObjects = new List<GameObject>(16);
        private MaterialPropertyBlock _shadowPropBlock;
        private MaterialPropertyBlock _causticPropBlock;
        private MaterialPropertyBlock _ripplePropBlock;
        private Camera _cachedMainCamera;

        private int _totalKoiCount;
        private int _activeKoiCount;
        private int _totalEelgrassCount;
        private int _activeEelgrassCount;
        private int _totalCausticCount;
        private int _activeCausticCount;

        private int _totalShoalCarpCount;
        private int _activeShoalCarpCount;
        private int _totalRayCount;
        private int _activeRayCount;
        private int _totalShoalKelpCount;
        private int _activeShoalKelpCount;
        private int _totalReedCount;
        private int _activeReedCount;
        private int _totalLilyPadCount;
        private int _activeLilyPadCount;
        private int _totalLotusPinkCount;
        private int _totalLotusCreamCount;
        private int _totalOtterCount;
        private int _totalFoamCollarCount;
        private int _totalSampanCount;
        private int _totalRippleCount;

        private int _appliedQualityLevel = -1;
        private float _swimClockSec;
        private bool _initialized;
        private bool _anyPondInCameraRange = true;
        private bool _isHeadlessMode;

        // Zero-GC per-pond & per-shoal frustum + distance culling state
        private readonly Plane[] _frustumPlanes = new Plane[6];
        private bool[] _pondVisible = Array.Empty<bool>();
        private bool[] _shoalVisible = Array.Empty<bool>();
        private bool[] _sampanVisible = Array.Empty<bool>();
        private bool _cullingActive;
        private bool _anyPondVisible = true;
        private bool _anyShoalVisible = true;
        private bool _anySampanVisible = true;
        private Vector3 _cullCamPos;
        private float _cullMaxDistSq = 260f * 260f;
        private int _visibleKoiShadowCount;
        private int _visibleCausticCount;
        private int _visibleShoalCarpShadowCount;
        private int _visibleRayCount;
        private int _visibleOtterCount;
        private int _visibleFoamCollarCount;
        private int _visibleReedCount;
        private int _visibleLilyPadCount;
        private int _visibleLotusPinkCount;
        private int _visibleLotusCreamCount;
        private int _visibleSampanWakeCount;
        private int _visibleRippleCount;

        public int PondCount => _pondRuntimes.Length;
        public int ShoalCount => _shoalRuntimes.Length;
        public int MooredSampanCount => _totalSampanCount;
        public int DeepRayCount => _totalRayCount;
        public int RiverOtterCount => _totalOtterCount;
        public int TotalKoiCount => _totalKoiCount;
        public int ActiveKoiCount => _activeKoiCount;
        public bool IsInitialized => _initialized;
        public bool IsHeadlessMode => _isHeadlessMode;

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
        }

        #region Static Material Configurators for FreeGuyRegionImporter

        public static void ConfigurePondBedMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = false;
            m.renderQueue = 2994;
            if (m.HasProperty("_UseVertexColorAlbedo")) m.SetFloat("_UseVertexColorAlbedo", 1.0f);
            if (m.HasProperty("_Roughness")) m.SetFloat("_Roughness", 0.86f);
            if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0.02f);
            if (m.HasProperty("_BrushScale")) m.SetFloat("_BrushScale", 0.58f);
            if (m.HasProperty("_BrushStrength")) m.SetFloat("_BrushStrength", 0.08f);
            if (m.HasProperty("_EmissiveWindowWarmth")) m.SetFloat("_EmissiveWindowWarmth", 0.0f);
        }

        public static void ConfigurePondGouacheInstancedMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.renderQueue = 2998;
            if (m.HasProperty("_UseVertexColorAlbedo")) m.SetFloat("_UseVertexColorAlbedo", 1.0f);
            if (m.HasProperty("_Roughness")) m.SetFloat("_Roughness", 0.82f);
            if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0.02f);
            if (m.HasProperty("_EmissiveWindowWarmth")) m.SetFloat("_EmissiveWindowWarmth", 0.0f);
        }

        public static void ConfigurePondShadowMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.renderQueue = 2996;
            if (m.HasProperty("_SrcBlend")) m.SetFloat("_SrcBlend", (float)BlendMode.DstColor);
            if (m.HasProperty("_DstBlend")) m.SetFloat("_DstBlend", (float)BlendMode.Zero);
            if (m.HasProperty("_ZWrite")) m.SetFloat("_ZWrite", 0.0f);
            if (m.HasProperty("_CullMode")) m.SetFloat("_CullMode", 0.0f);
            if (m.HasProperty("_SwayAmplitude")) m.SetFloat("_SwayAmplitude", 0.0f);
            if (m.HasProperty("_CastShadowFlag")) m.SetFloat("_CastShadowFlag", 0.0f);
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", new Color(0.52f, 0.72f, 0.78f, 1.0f));
        }

        public static void ConfigurePondEelgrassMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.renderQueue = 2998;
            if (m.HasProperty("_IsGroundFoliage")) m.SetFloat("_IsGroundFoliage", 1.0f);
            if (m.HasProperty("_SwayAmplitude")) m.SetFloat("_SwayAmplitude", 0.22f);
            if (m.HasProperty("_CastShadowFlag")) m.SetFloat("_CastShadowFlag", 0.0f);
            if (m.HasProperty("_CullMode")) m.SetFloat("_CullMode", 0.0f);
            if (m.HasProperty("_SrcBlend")) m.SetFloat("_SrcBlend", (float)BlendMode.One);
            if (m.HasProperty("_DstBlend")) m.SetFloat("_DstBlend", (float)BlendMode.Zero);
            if (m.HasProperty("_ZWrite")) m.SetFloat("_ZWrite", 1.0f);
        }

        public static void ConfigurePondCausticMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.renderQueue = 3002;
            if (m.HasProperty("_SrcBlend")) m.SetFloat("_SrcBlend", (float)BlendMode.One);
            if (m.HasProperty("_DstBlend")) m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcColor);
            if (m.HasProperty("_ZWrite")) m.SetFloat("_ZWrite", 0.0f);
            if (m.HasProperty("_CullMode")) m.SetFloat("_CullMode", 0.0f);
            if (m.HasProperty("_SwayAmplitude")) m.SetFloat("_SwayAmplitude", 0.0f);
            if (m.HasProperty("_CastShadowFlag")) m.SetFloat("_CastShadowFlag", 0.0f);
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", new Color(0.38f, 0.44f, 0.44f, 1.0f));
        }

        #endregion

        private void Awake()
        {
            if (_shadowPropBlock == null) _shadowPropBlock = new MaterialPropertyBlock();
            if (_causticPropBlock == null) _causticPropBlock = new MaterialPropertyBlock();
            if (_ripplePropBlock == null) _ripplePropBlock = new MaterialPropertyBlock();
        }

        public void SetHeightSampler(WorldHeightSampler sampler)
        {
            _heightSampler = sampler;
        }

        /// <summary>
        /// Direct Editor / Scene-Importer wiring helper for <c>FreeGuyRegionImporter.cs</c>.
        /// </summary>
        public void ConfigureAssets(
            TextAsset manifestJson,
            TextAsset worldVectorsJson = null,
            TextAsset terrainCoreRaw = null,
            Material bedMat = null,
            Material propsMat = null,
            Material koiMat = null,
            Material shadowMat = null,
            Material eelgrassMat = null,
            Material causticMat = null,
            GameObject anglerPrefab = null)
        {
            pondManifestAsset = manifestJson;
            worldVectorsJsonAsset = worldVectorsJson;
            terrainCoreRawAsset = terrainCoreRaw;
            if (bedMat != null) pondBedMaterial = bedMat;
            if (propsMat != null) pondPropsMaterial = propsMat;
            if (koiMat != null) koiInstancedMaterial = koiMat;
            if (shadowMat != null) koiShadowMaterial = shadowMat;
            if (eelgrassMat != null) eelgrassInstancedMaterial = eelgrassMat;
            if (causticMat != null) causticInstancedMaterial = causticMat;
            if (anglerPrefab != null) anglerHumanoidPrefab = anglerPrefab;
        }

        private void Start()
        {
            if (!_initialized)
            {
                Initialize();
            }
        }

        public void Initialize(TextAsset overrideManifest = null, WorldHeightSampler overrideSampler = null)
        {
            if (overrideManifest != null)
            {
                pondManifestAsset = overrideManifest;
            }
            if (overrideSampler != null)
            {
                _heightSampler = overrideSampler;
            }
            else if (_heightSampler == null && worldVectorsJsonAsset != null && terrainCoreRawAsset != null)
            {
                WorldVectorsManifest wvm = JsonUtility.FromJson<WorldVectorsManifest>(worldVectorsJsonAsset.text);
                if (wvm != null)
                {
                    _heightSampler = new WorldHeightSampler(terrainCoreRawAsset.bytes, wvm);
                }
            }

            RebuildPonds();
        }

        public void RebuildPonds()
        {
            ReleaseOwnedRuntimeObjects();

            TextAsset sourceAsset = pondManifestAsset != null
                ? pondManifestAsset
                : Resources.Load<TextAsset>(DefaultResourceKey);

            if (sourceAsset != null && !string.IsNullOrEmpty(sourceAsset.text))
            {
                _manifest = JsonUtility.FromJson<GhibliVividPondsManifestJson>(sourceAsset.text);
            }

            if (_manifest == null)
            {
                _manifest = CreateFallbackManifest();
            }
            if (_manifest.ponds == null) _manifest.ponds = Array.Empty<VividPondZoneJson>();
            if (_manifest.palette == null) _manifest.palette = new VividPondsPaletteJson();
            if (_manifest.qualityScaling == null) _manifest.qualityScaling = new VividPondQualityScalingJson();
            if (_manifest.slackwaterConfig == null) _manifest.slackwaterConfig = new SlackwaterConfigJson();
            if (_manifest.slackwaterShoals == null) _manifest.slackwaterShoals = Array.Empty<SlackwaterShoalJson>();
            if (_manifest.mooredSampanAnglers == null) _manifest.mooredSampanAnglers = Array.Empty<MooredSampanAnglerJson>();

            EnsureMaterials();
            BuildMeshesAndRuntimeBuffers();
            BuildSlackwaterShoalsAndSampans();

            _initialized = true;
            _appliedQualityLevel = -1;
            ApplyQualityLevel(ResolveShaderQualityLevel());
            StepSimulation(0f, 0f);
        }

        private Shader ResolveSafeGouacheShader()
        {
            return Shader.Find("FreeGuy/GhibliGouacheLit")
                ?? Shader.Find("FreeGuy/GhibliMatteGouache")
                ?? (pondPropsMaterial != null ? pondPropsMaterial.shader : null)
                ?? (koiInstancedMaterial != null ? koiInstancedMaterial.shader : null)
                ?? Shader.Find("Universal Render Pipeline/Lit")
                ?? Shader.Find("Universal Render Pipeline/Unlit")
                ?? Shader.Find("Standard")
                ?? Shader.Find("Sprites/Default");
        }

        private Shader ResolveSafeFoliageShader(Shader fallbackGouache)
        {
            return Shader.Find("FreeGuy/GhibliFoliageInstanced")
                ?? (eelgrassInstancedMaterial != null ? eelgrassInstancedMaterial.shader : null)
                ?? (causticInstancedMaterial != null ? causticInstancedMaterial.shader : null)
                ?? fallbackGouache;
        }

        private void EnsureMaterials()
        {
            Shader gouacheShader = ResolveSafeGouacheShader();
            Shader foliageShader = ResolveSafeFoliageShader(gouacheShader);

            if (pondBedMaterial == null)
            {
                pondBedMaterial = CreateOwnedMaterial(gouacheShader, "Runtime_VividPondBed_Mat");
                ConfigurePondBedMaterial(pondBedMaterial);
            }
            if (pondPropsMaterial == null)
            {
                pondPropsMaterial = CreateOwnedMaterial(gouacheShader, "Runtime_VividPondProps_Mat");
                ConfigurePondGouacheInstancedMaterial(pondPropsMaterial);
                pondPropsMaterial.enableInstancing = false;
            }
            if (koiInstancedMaterial == null)
            {
                koiInstancedMaterial = CreateOwnedMaterial(gouacheShader, "Runtime_VividPondKoi_Mat");
                ConfigurePondGouacheInstancedMaterial(koiInstancedMaterial);
            }
            if (koiShadowMaterial == null)
            {
                koiShadowMaterial = CreateOwnedMaterial(foliageShader, "Runtime_VividPondShadow_Mat");
                ConfigurePondShadowMaterial(koiShadowMaterial);
            }
            if (eelgrassInstancedMaterial == null)
            {
                eelgrassInstancedMaterial = CreateOwnedMaterial(foliageShader, "Runtime_VividPondEelgrass_Mat");
                ConfigurePondEelgrassMaterial(eelgrassInstancedMaterial);
            }
            if (causticInstancedMaterial == null)
            {
                causticInstancedMaterial = CreateOwnedMaterial(foliageShader, "Runtime_VividPondCaustic_Mat");
                ConfigurePondCausticMaterial(causticInstancedMaterial);
            }

            // Slackwater Queue-Tiered Materials (underwater 2980..2986 -> water 2990 -> surface/floating 2995..2998)
            _rayShadowMat = CreateQueuedGouacheMaterial(gouacheShader, "Runtime_SlackwaterRay_2980", 2980, instancing: true, roughness: 0.84f);
            _shoalBoulderMat = CreateQueuedGouacheMaterial(gouacheShader, "Runtime_SlackwaterBoulders_2982", 2982, instancing: false, roughness: 0.88f);
            _shoalCarpShadowMat = CreateOwnedMaterial(foliageShader, "Runtime_SlackwaterCarpShadow_2983");
            ConfigurePondShadowMaterial(_shoalCarpShadowMat);
            _shoalCarpShadowMat.renderQueue = 2983;

            _shoalKelpMat = CreateOwnedMaterial(foliageShader, "Runtime_SlackwaterKelp_2984");
            ConfigurePondEelgrassMaterial(_shoalKelpMat);
            _shoalKelpMat.renderQueue = 2984;
            if (_shoalKelpMat.HasProperty("_SwayAmplitude")) _shoalKelpMat.SetFloat("_SwayAmplitude", 0.25f);
            if (_shoalKelpMat.HasProperty("_SteadyWindLean")) _shoalKelpMat.SetFloat("_SteadyWindLean", 0.12f);

            _shoalCarpMat = CreateQueuedGouacheMaterial(gouacheShader, "Runtime_SlackwaterCarp_2986", 2986, instancing: true, roughness: 0.78f);
            _otterMat = CreateQueuedGouacheMaterial(gouacheShader, "Runtime_SlackwaterOtter_2995", 2995, instancing: true, roughness: 0.82f);

            _foamCollarMat = CreateScreenOverlayMaterial(foliageShader, "Runtime_SlackwaterFoamCollar_2996", 2996, new Color(0.96f, 0.99f, 0.99f, 1.0f));
            _lilyLotusMat = CreateQueuedGouacheMaterial(gouacheShader, "Runtime_SlackwaterLilyLotus_2997", 2997, instancing: true, roughness: 0.80f);
            _surfacePropsMat = CreateQueuedGouacheMaterial(gouacheShader, "Runtime_SlackwaterSampan_2998", 2998, instancing: false, roughness: 0.82f, emissiveWarmth: 2.4f);
            _surfacePropsInstancedMat = CreateQueuedGouacheMaterial(gouacheShader, "Runtime_SlackwaterReeds_2998", 2998, instancing: true, roughness: 0.84f);
            _surfaceRippleWakeMat = CreateScreenOverlayMaterial(foliageShader, "Runtime_SlackwaterRipplesWakes_2998", 2998, Color.white);

            if (_shadowPropBlock == null) _shadowPropBlock = new MaterialPropertyBlock();
            if (_causticPropBlock == null) _causticPropBlock = new MaterialPropertyBlock();
            if (_ripplePropBlock == null) _ripplePropBlock = new MaterialPropertyBlock();
        }

        private Material CreateQueuedGouacheMaterial(
            Shader shader,
            string matName,
            int renderQueue,
            bool instancing,
            float roughness,
            float emissiveWarmth = 0.0f)
        {
            Material m = CreateOwnedMaterial(shader, matName);
            m.enableInstancing = instancing;
            m.renderQueue = renderQueue;
            if (m.HasProperty("_UseVertexColorAlbedo")) m.SetFloat("_UseVertexColorAlbedo", 1.0f);
            if (m.HasProperty("_Roughness")) m.SetFloat("_Roughness", roughness);
            if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0.02f);
            if (m.HasProperty("_EmissiveWindowWarmth")) m.SetFloat("_EmissiveWindowWarmth", emissiveWarmth);
            return m;
        }

        private Material CreateScreenOverlayMaterial(Shader shader, string matName, int renderQueue, Color baseTint)
        {
            Material m = CreateOwnedMaterial(shader, matName);
            m.enableInstancing = true;
            m.renderQueue = renderQueue;
            if (m.HasProperty("_SrcBlend")) m.SetFloat("_SrcBlend", (float)BlendMode.One);
            if (m.HasProperty("_DstBlend")) m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcColor);
            if (m.HasProperty("_ZWrite")) m.SetFloat("_ZWrite", 0.0f);
            if (m.HasProperty("_CullMode")) m.SetFloat("_CullMode", 0.0f);
            if (m.HasProperty("_SwayAmplitude")) m.SetFloat("_SwayAmplitude", 0.0f);
            if (m.HasProperty("_CastShadowFlag")) m.SetFloat("_CastShadowFlag", 0.0f);
            if (m.HasProperty("_UseVertexColorAlbedo")) m.SetFloat("_UseVertexColorAlbedo", 1.0f);
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", baseTint);
            return m;
        }

        private Material CreateOwnedMaterial(Shader shader, string matName)
        {
            Material m = new Material(shader) { name = matName };
            _ownedRuntimeObjects.Add(m);
            return m;
        }

        private Mesh TrackOwnedMesh(Mesh m)
        {
            if (m != null) _ownedRuntimeObjects.Add(m);
            return m;
        }

        private void BuildMeshesAndRuntimeBuffers()
        {
            VividPondZoneJson[] rawPonds = _manifest.ponds ?? Array.Empty<VividPondZoneJson>();
            int activeCount = 0;
            for (int p = 0; p < rawPonds.Length; p++)
            {
                if (rawPonds[p] != null && !rawPonds[p].unitySkipInMeshPass)
                {
                    activeCount++;
                }
            }

            VividPondZoneJson[] ponds = new VividPondZoneJson[activeCount];
            int writeIdx = 0;
            for (int p = 0; p < rawPonds.Length; p++)
            {
                if (rawPonds[p] != null && !rawPonds[p].unitySkipInMeshPass)
                {
                    ponds[writeIdx++] = rawPonds[p];
                }
            }
            _manifest.ponds = ponds;

            VividPondsPaletteJson pal = _manifest.palette ?? new VividPondsPaletteJson();
            int pondCount = ponds.Length;
            _pondRuntimes = new PondRuntimeData[pondCount];

            // Build shared articulated fish & shadow meshes regardless of pondCount (shared by Slackwater carp too!)
            for (int sp = 0; sp < SpeciesCount; sp++)
            {
                BuildArticulatedFishMeshes(
                    sp,
                    flatShadow: false,
                    pal,
                    out Mesh ant,
                    out Mesh mid,
                    out Mesh tail);
                Mesh unifiedKoi = CombineFishSegmentsToSingleMesh(ant, mid, tail, $"VividKoi_Unified_Sp{sp}");
                DestroyImmediateMesh(ant);
                DestroyImmediateMesh(mid);
                DestroyImmediateMesh(tail);
                _koiAntMeshes[sp] = TrackOwnedMesh(unifiedKoi);
                _koiMidMeshes[sp] = null;
                _koiTailMeshes[sp] = null;
            }

            BuildArticulatedFishMeshes(
                0,
                flatShadow: true,
                pal,
                out Mesh shAnt,
                out Mesh shMid,
                out Mesh shTail);
            _shadowAntMesh = TrackOwnedMesh(CombineFishSegmentsToSingleMesh(shAnt, shMid, shTail, "VividKoiShadow_Unified"));
            DestroyImmediateMesh(shAnt);
            DestroyImmediateMesh(shMid);
            DestroyImmediateMesh(shTail);

            if (pondCount == 0)
            {
                _allFishSlots = Array.Empty<FishRuntimeSlot>();
                _activeFishIndices = Array.Empty<int>();
                _eelgrassMatrices = Array.Empty<Matrix4x4>();
                _causticSlots = Array.Empty<CausticRuntimeSlot>();
                _causticMatrices = Array.Empty<Matrix4x4>();
                _totalKoiCount = 0;
                _activeKoiCount = 0;
                _totalEelgrassCount = 0;
                _activeEelgrassCount = 0;
                _totalCausticCount = 0;
                _activeCausticCount = 0;
                return;
            }

            bool isThreeRh = string.Equals(
                _manifest.coordinateSystem,
                "three_right_handed_y_up",
                StringComparison.OrdinalIgnoreCase);

            int fishSum = 0;
            int eelgrassSum = 0;
            int causticSum = 0;

            for (int p = 0; p < pondCount; p++)
            {
                VividPondZoneJson pz = ponds[p];
                float x3 = (pz.centerXZ != null && pz.centerXZ.Length >= 2) ? pz.centerXZ[0] : 0f;
                float z3 = (pz.centerXZ != null && pz.centerXZ.Length >= 2) ? pz.centerXZ[1] : 0f;
                Vector2 unityXZ = isThreeRh ? GeoProjector.ThreeRhToUnityLhXZ(x3, z3) : new Vector2(x3, z3);
                float unityYaw = isThreeRh ? -pz.yawRad : pz.yawRad;
                float rx = (pz.radiusXZ != null && pz.radiusXZ.Length >= 2) ? Mathf.Max(1.2f, pz.radiusXZ[0]) : 4.5f;
                float rz = (pz.radiusXZ != null && pz.radiusXZ.Length >= 2) ? Mathf.Max(1.2f, pz.radiusXZ[1]) : 3.5f;

                _pondRuntimes[p] = new PondRuntimeData
                {
                    CenterUnityXZ = unityXZ,
                    RadiusXZ = new Vector2(rx, rz),
                    CosYaw = Mathf.Cos(unityYaw),
                    SinYaw = Mathf.Sin(unityYaw),
                    ShapeLobeAmp = Mathf.Clamp(pz.shapeLobeAmp, 0f, 0.24f),
                    SeedPhase = p * 1.91f + 0.73f,
                    WaterSurfaceY = pz.waterSurfaceY,
                    ClearBedDepthM = Mathf.Clamp(pz.clearBedDepthM, 0.35f, 1.1f)
                };

                fishSum += Mathf.Max(0, pz.fishCount);
                eelgrassSum += Mathf.Max(0, pz.eelgrassTuftCount);
                causticSum += Mathf.Max(0, pz.yCausticCount);
            }

            // 1. Static Basin Beds & Rocks / Driftwood Logs / Ferns / Stepped Weir + Foam Lace
            _staticBedsMesh = TrackOwnedMesh(BuildStaticPondBedsMesh(ponds, pal));
            _staticPropsAndWeirMesh = TrackOwnedMesh(BuildStaticPropsAndWeirMesh(ponds, pal));

            SpawnStaticChildRenderer("VividPond_BasinBeds", _staticBedsMesh, pondBedMaterial, receiveShadows: true);
            SpawnStaticChildRenderer("VividPond_RocksLogsFernsAndWeirs", _staticPropsAndWeirMesh, pondPropsMaterial, receiveShadows: true);

            // 2. Shared Instanced Botanical & Caustic Meshes
            _eelgrassClusterMesh = TrackOwnedMesh(BuildUnderwaterEelgrassClusterMesh(pal));
            _yCausticRibbonMesh = TrackOwnedMesh(BuildYCausticRibbonMesh(pal));

            // 3. Preallocate ALL Terrace Pond Runtime Arrays Once (0 B GC in Update / LateUpdate!)
            _totalKoiCount = fishSum;
            int fishCap = Mathf.Max(1, fishSum);
            _allFishSlots = new FishRuntimeSlot[fishCap];
            _activeFishIndices = new int[fishCap];
            for (int sp = 0; sp < SpeciesCount; sp++)
            {
                _koiAntMatrices[sp] = new Matrix4x4[fishCap];
                _koiMidMatrices[sp] = new Matrix4x4[fishCap];
                _koiTailMatrices[sp] = new Matrix4x4[fishCap];
            }
            _shadowAntMatrices = new Matrix4x4[fishCap];
            _shadowMidMatrices = new Matrix4x4[fishCap];
            _shadowTailMatrices = new Matrix4x4[fishCap];

            int fishCursor = 0;
            for (int p = 0; p < pondCount; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                float meanR = Mathf.Max(1.5f, 0.5f * (pr.RadiusXZ.x + pr.RadiusXZ.y));

                for (int f = 0; f < pz.fishCount; f++)
                {
                    float seed = p * 97.3f + f * 17.7f;
                    float speedVar = 0.86f + Hash11(seed + 1.1f) * 0.30f;
                    float subMin = Mathf.Min(0.14f, pr.ClearBedDepthM * 0.28f);
                    float subMax = Mathf.Min(0.28f, pr.ClearBedDepthM * 0.52f);

                    byte speciesCode = ResolveSpeciesCode(pz.fishSpecies, f);
                    _allFishSlots[fishCursor] = new FishRuntimeSlot
                    {
                        PondIndex = p,
                        IsShoalCarp = false,
                        SpeciesIndex = speciesCode,
                        OrbitPhase0 = (f / (float)Mathf.Max(1, pz.fishCount)) * Mathf.PI * 2.0f + Hash11(seed + 2.3f) * 0.55f,
                        OrbitSpeedRadS = (pz.swimSpeedMps * speedVar) / (meanR * 0.62f),
                        LobeHarmonicPhase = Hash11(seed + 4.7f) * Mathf.PI * 2.0f,
                        RadiusFracA = 0.44f + Hash11(seed + 6.1f) * 0.28f,
                        RadiusFracB = 0.42f + Hash11(seed + 8.9f) * 0.30f,
                        DirectionSign = (f % 2 == 0) ? 1.0f : -1.0f,
                        SubmergeDepthM = subMin + Hash11(seed + 11.3f) * Mathf.Max(0.04f, subMax - subMin),
                        BodyLengthM = pz.fishBodyLengthM * (0.86f + Hash11(seed + 13.9f) * 0.28f),
                        SwimPhase = Hash11(seed + 17.1f) * Mathf.PI * 2.0f,
                        WaveFreq = 5.4f + Hash11(seed + 21.5f) * 1.6f,
                        CenterOffsetLocal = Vector2.zero,
                        LastFishPosWS = new Vector3(pr.CenterUnityXZ.x, pr.WaterSurfaceY - 0.18f, pr.CenterUnityXZ.y),
                        LastShadowPosWS = new Vector3(pr.CenterUnityXZ.x, pr.WaterSurfaceY - pr.ClearBedDepthM + 0.02f, pr.CenterUnityXZ.y),
                        LastYawRad = 0f
                    };
                    _activeFishIndices[fishCursor] = fishCursor;
                    fishCursor++;
                }
            }
            _activeKoiCount = _totalKoiCount;

            _totalEelgrassCount = eelgrassSum;
            _eelgrassMatrices = new Matrix4x4[Mathf.Max(1, eelgrassSum)];
            int eelCursor = 0;
            for (int p = 0; p < pondCount; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                float fx3 = (pz.currentDirXZ != null && pz.currentDirXZ.Length >= 2) ? pz.currentDirXZ[0] : 0.6f;
                float fz3 = (pz.currentDirXZ != null && pz.currentDirXZ.Length >= 2) ? pz.currentDirXZ[1] : 0.8f;
                Vector2 flowUnity = isThreeRh ? GeoProjector.ThreeRhToUnityLhXZ(fx3, fz3) : new Vector2(fx3, fz3);
                if (flowUnity.sqrMagnitude < 1e-4f) flowUnity = new Vector2(0.6f, -0.8f);
                flowUnity.Normalize();
                float flowYawDeg = Mathf.Atan2(flowUnity.x, flowUnity.y) * Mathf.Rad2Deg;

                for (int k = 0; k < pz.eelgrassTuftCount; k++)
                {
                    float ang = k * 2.39996f + p * 1.13f;
                    float rFrac = 0.22f + 0.60f * Hash11(p * 37.9f + k * 7.3f);
                    Vector2 worldXZ = LocalToWorldUnityXZ(in pr, Mathf.Cos(ang) * pr.RadiusXZ.x * rFrac, Mathf.Sin(ang) * pr.RadiusXZ.y * rFrac);
                    float bedY = SamplePondBedFloorY(in pr, worldXZ.x, worldXZ.y);
                    float sc = 0.78f + Hash11(k * 11.3f + p) * 0.48f;
                    Quaternion rot = Quaternion.Euler(0f, flowYawDeg + (Hash11(k * 5.7f + p) - 0.5f) * 26f, 0f);
                    _eelgrassMatrices[eelCursor++] = Matrix4x4.TRS(new Vector3(worldXZ.x, bedY + 0.015f, worldXZ.y), rot, new Vector3(sc, sc, sc));
                }
            }
            _activeEelgrassCount = _totalEelgrassCount;

            _totalCausticCount = causticSum;
            int causticCap = Mathf.Max(1, causticSum);
            _causticSlots = new CausticRuntimeSlot[causticCap];
            _causticMatrices = new Matrix4x4[causticCap];
            int cCursor = 0;
            for (int p = 0; p < pondCount; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                for (int k = 0; k < pz.yCausticCount; k++)
                {
                    float ang = k * 2.39996f + p * 0.87f;
                    float rFrac = 0.15f + 0.64f * Mathf.Sqrt((k + 0.5f) / Mathf.Max(1, pz.yCausticCount));
                    Vector2 worldXZ = LocalToWorldUnityXZ(in pr, Mathf.Cos(ang) * pr.RadiusXZ.x * rFrac, Mathf.Sin(ang) * pr.RadiusXZ.y * rFrac);
                    _causticSlots[cCursor++] = new CausticRuntimeSlot
                    {
                        BasePosWS = new Vector3(worldXZ.x, pr.WaterSurfaceY + 0.012f, worldXZ.y),
                        BaseYawDeg = Hash11(p * 41.3f + k * 9.1f) * 360.0f,
                        Scale = 0.82f + Hash11(p * 13.7f + k * 6.3f) * 0.65f,
                        Phase = Hash11(k * 17.9f + p) * Mathf.PI * 2.0f,
                        DriftRadiusM = 0.08f + Hash11(k * 29.3f + p) * 0.10f,
                        Speed = 0.75f + Hash11(k * 31.1f + p) * 0.55f
                    };
                }
            }
            _activeCausticCount = _totalCausticCount;
        }

        private void BuildSlackwaterShoalsAndSampans()
        {
            VividPondsPaletteJson pal = _manifest.palette ?? new VividPondsPaletteJson();
            SlackwaterConfigJson cfg = _manifest.slackwaterConfig ?? new SlackwaterConfigJson();
            SlackwaterShoalJson[] rawShoals = _manifest.slackwaterShoals ?? Array.Empty<SlackwaterShoalJson>();
            MooredSampanAnglerJson[] rawSampans = _manifest.mooredSampanAnglers ?? Array.Empty<MooredSampanAnglerJson>();

            bool isThreeRh = string.Equals(
                _manifest.coordinateSystem,
                "three_right_handed_y_up",
                StringComparison.OrdinalIgnoreCase);

            int shoalCount = rawShoals.Length;
            _shoalRuntimes = new ShoalRuntimeData[shoalCount];
            for (int s = 0; s < shoalCount; s++)
            {
                SlackwaterShoalJson sh = rawShoals[s];
                float sx3 = (sh != null && sh.centerXZ != null && sh.centerXZ.Length >= 2) ? sh.centerXZ[0] : 0f;
                float sz3 = (sh != null && sh.centerXZ != null && sh.centerXZ.Length >= 2) ? sh.centerXZ[1] : 0f;
                Vector2 unityXZ = isThreeRh ? GeoProjector.ThreeRhToUnityLhXZ(sx3, sz3) : new Vector2(sx3, sz3);
                float unityYaw = sh != null ? (isThreeRh ? -sh.yawRad : sh.yawRad) : 0f;
                _shoalRuntimes[s] = new ShoalRuntimeData
                {
                    CenterXZ = unityXZ,
                    RadiusM = sh != null ? Mathf.Max(6.0f, sh.radiusM) : 14.0f,
                    WaterSurfaceY = sh != null ? sh.waterSurfaceY : 92.0f,
                    YawRad = unityYaw,
                    CosYaw = Mathf.Cos(unityYaw),
                    SinYaw = Mathf.Sin(unityYaw),
                    SeedPhase = s * 2.17f + 0.41f,
                    OtterCount = sh != null ? Mathf.Max(0, sh.otterCount) : 0,
                    HasReedPatch = sh == null || sh.hasReedPatch,
                    HasLilyPads = sh == null || sh.hasLilyPads
                };
            }

            if (shoalCount == 0 && rawSampans.Length == 0)
            {
                ClearSlackwaterCounts();
                return;
            }

            // 1. Build Shared Slackwater Meshes
            _shoalKelpMesh = TrackOwnedMesh(BuildSlackwaterKelpClusterMesh(pal));
            _emergentReedMesh = TrackOwnedMesh(BuildOchreEmergentReedClusterMesh(pal));
            _lilyPadMesh = TrackOwnedMesh(BuildVNotchedLilyPadMesh(pal));
            _lotusPinkMesh = TrackOwnedMesh(BuildLotusBloomMesh(pal.slackwaterLotusPinkHex, pal.koiIvoryWhiteHex));
            _lotusCreamMesh = TrackOwnedMesh(BuildLotusBloomMesh(pal.slackwaterLotusCreamHex, pal.slackwaterLotusPinkHex));
            BuildDeepSpottedRayMeshes(pal, out _rayBodyMesh, out _rayTailMesh);
            TrackOwnedMesh(_rayBodyMesh);
            TrackOwnedMesh(_rayTailMesh);
            _riverOtterMesh = TrackOwnedMesh(BuildBackFloatingOtterMesh(pal));
            _foamCollarMesh = TrackOwnedMesh(BuildCelFoamCollarMesh(pal));
            _rippleRingMesh = TrackOwnedMesh(BuildConcentricRippleRingMesh(pal));
            _curvedCArcWakeMesh = TrackOwnedMesh(BuildMooredSampanCArcWakeMesh(pal));
            _unitFishingLineMesh = TrackOwnedMesh(BuildUnitFishingLineMesh());
            _bobberFloatMesh = TrackOwnedMesh(BuildRedWhiteBobberMesh());

            // 2. Depth-Tinted Submerged & Emerging Boulders (Queue 2982) + Emerging Waterline Cel-Foam Collars (Queue 2996)
            int bouldersPerShoal = Mathf.Max(1, cfg.submergedBouldersPerShoal);
            int maxCollars = Mathf.Max(1, shoalCount * bouldersPerShoal);
            List<FoamCollarSlot> collarInit = new List<FoamCollarSlot>(maxCollars);
            _shoalBouldersMesh = TrackOwnedMesh(BuildSlackwaterBouldersMesh(bouldersPerShoal, pal, collarInit));
            SpawnStaticChildRenderer("Slackwater_SubmergedAndEmergingBoulders", _shoalBouldersMesh, _shoalBoulderMat, receiveShadows: true);

            _totalFoamCollarCount = collarInit.Count;
            _foamCollarSlots = _totalFoamCollarCount > 0 ? collarInit.ToArray() : Array.Empty<FoamCollarSlot>();
            _foamCollarMatrices = new Matrix4x4[Mathf.Max(1, _totalFoamCollarCount)];

            // 3. Animated Swaying 3D Kelp (Queue 2984) & Emergent Ochre Reeds (Queue 2998)
            int kelpPerShoal = Mathf.Max(0, cfg.kelpBladesPerShoal);
            _totalShoalKelpCount = shoalCount * kelpPerShoal;
            _shoalKelpMatrices = new Matrix4x4[Mathf.Max(1, _totalShoalKelpCount)];
            int kelpCursor = 0;

            int reedsPerShoal = Mathf.Max(0, cfg.reedsPerShoal);
            List<SwayPlantSlot> reedList = new List<SwayPlantSlot>(Mathf.Max(1, shoalCount * reedsPerShoal));

            for (int s = 0; s < shoalCount; s++)
            {
                ref ShoalRuntimeData sr = ref _shoalRuntimes[s];
                for (int k = 0; k < kelpPerShoal; k++)
                {
                    float prefAng = k * 2.39996f + sr.SeedPhase * 1.3f;
                    Vector2 wxz = FindVerifiedShoalPoint(in sr, prefAng, 0.14f, 0.78f, 0.38f, 3.2f, s * 100 + k, out float terrY);
                    float maxTipHeight = 0.85f;
                    float rootY = Mathf.Max(terrY + 0.02f, sr.WaterSurfaceY - 2.15f);
                    rootY = Mathf.Min(rootY, sr.WaterSurfaceY - maxTipHeight - 0.10f);
                    float sc = 0.82f + Hash11(s * 51.3f + k * 9.7f) * 0.45f;
                    float scY = Mathf.Min(sc, Mathf.Max(0.45f, (sr.WaterSurfaceY - 0.12f - rootY) / 0.85f));
                    Quaternion rot = Quaternion.Euler(0f, Hash11(k * 13.7f + s) * 360f, 0f);
                    _shoalKelpMatrices[kelpCursor++] = Matrix4x4.TRS(new Vector3(wxz.x, rootY, wxz.y), rot, new Vector3(sc, scY, sc));
                }

                if (sr.HasReedPatch)
                {
                    float patchArcCenter = sr.YawRad + 0.9f;
                    for (int r = 0; r < reedsPerShoal; r++)
                    {
                        float prefAng = patchArcCenter + ((r / (float)Mathf.Max(1, reedsPerShoal - 1)) - 0.5f) * 1.9f
                            + (Hash11(s * 29.1f + r * 5.7f) - 0.5f) * 0.35f;
                        Vector2 wxz = FindVerifiedShoalPoint(in sr, prefAng, 0.48f, 0.96f, 0.04f, 1.45f, s * 200 + r, out float terrY);
                        float reedDepth = sr.WaterSurfaceY - terrY;
                        float rootY = reedDepth <= 1.35f ? terrY - 0.05f : sr.WaterSurfaceY - 0.85f;
                        float hScale = 0.82f + Hash11(s * 17.9f + r * 8.3f) * 0.48f;
                        reedList.Add(new SwayPlantSlot
                        {
                            BasePosWS = new Vector3(wxz.x, rootY, wxz.y),
                            BaseYawDeg = Hash11(r * 19.3f + s) * 360f,
                            ScaleX = 0.88f + Hash11(r * 7.1f + s) * 0.32f,
                            ScaleY = hScale,
                            Phase = Hash11(r * 11.7f + s) * Mathf.PI * 2.0f,
                            SwayAmpDeg = 3.2f + Hash11(r * 3.7f + s) * 2.4f,
                            BobAmpM = 0f
                        });
                    }
                }
            }
            _activeShoalKelpCount = _totalShoalKelpCount;
            _totalReedCount = reedList.Count;
            _reedSlots = _totalReedCount > 0 ? reedList.ToArray() : Array.Empty<SwayPlantSlot>();
            _reedMatrices = new Matrix4x4[Mathf.Max(1, _totalReedCount)];
            _activeReedCount = _totalReedCount;

            // 4. V-Notched Lily Pads + Pink & Cream Lotus Blooms (Queue 2997)
            int padsPerShoal = Mathf.Max(0, cfg.lilyPadsPerShoal);
            int bloomsPerShoal = Mathf.Max(0, cfg.lotusBloomsPerShoal);
            List<SwayPlantSlot> padList = new List<SwayPlantSlot>(Mathf.Max(1, shoalCount * padsPerShoal));
            List<SwayPlantSlot> pinkList = new List<SwayPlantSlot>(Mathf.Max(1, shoalCount * bloomsPerShoal));
            List<SwayPlantSlot> creamList = new List<SwayPlantSlot>(Mathf.Max(1, shoalCount * bloomsPerShoal));

            for (int s = 0; s < shoalCount; s++)
            {
                ref ShoalRuntimeData sr = ref _shoalRuntimes[s];
                if (!sr.HasLilyPads) continue;

                int clusterCount = 3;
                int bloomAssigned = 0;
                for (int lp = 0; lp < padsPerShoal; lp++)
                {
                    int cl = lp % clusterCount;
                    float clAng = sr.YawRad + cl * 2.15f + 0.5f;
                    Vector2 clCenter = FindVerifiedShoalPoint(in sr, clAng, 0.28f, 0.72f, 0.25f, 3.8f, s * 300 + cl, out _);
                    float localAng = lp * 2.39996f + cl * 1.1f;
                    float localDist = 0.45f + (lp / (float)Mathf.Max(1, padsPerShoal)) * 1.85f;
                    Vector2 padXZ = new Vector2(clCenter.x + Mathf.Cos(localAng) * localDist, clCenter.y + Mathf.Sin(localAng) * localDist);

                    if (_heightSampler != null && (sr.WaterSurfaceY - _heightSampler.SampleTerrainHeight(padXZ.x, padXZ.y)) < 0.22f)
                    {
                        padXZ = clCenter + new Vector2(Mathf.Cos(localAng) * 0.42f, Mathf.Sin(localAng) * 0.42f);
                    }

                    float sc = 0.34f + Hash11(s * 43.7f + lp * 7.1f) * 0.24f;
                    float yawDeg = Hash11(lp * 23.1f + s) * 360f;
                    float phase = Hash11(lp * 13.3f + s) * Mathf.PI * 2.0f;
                    padList.Add(new SwayPlantSlot
                    {
                        BasePosWS = new Vector3(padXZ.x, sr.WaterSurfaceY + 0.024f, padXZ.y),
                        BaseYawDeg = yawDeg,
                        ScaleX = sc,
                        ScaleY = 1.0f,
                        Phase = phase,
                        SwayAmpDeg = 1.6f,
                        BobAmpM = 0.008f
                    });

                    if (bloomAssigned < bloomsPerShoal && (lp % Mathf.Max(1, padsPerShoal / Mathf.Max(1, bloomsPerShoal)) == 0))
                    {
                        SwayPlantSlot bloom = new SwayPlantSlot
                        {
                            BasePosWS = new Vector3(padXZ.x + Mathf.Cos(yawDeg * Mathf.Deg2Rad) * 0.05f, sr.WaterSurfaceY + 0.036f, padXZ.y + Mathf.Sin(yawDeg * Mathf.Deg2Rad) * 0.05f),
                            BaseYawDeg = yawDeg + 28f,
                            ScaleX = sc * 0.68f,
                            ScaleY = sc * 0.68f,
                            Phase = phase,
                            SwayAmpDeg = 1.6f,
                            BobAmpM = 0.008f
                        };
                        if ((bloomAssigned % 2) == 0) pinkList.Add(bloom);
                        else creamList.Add(bloom);
                        bloomAssigned++;
                    }
                }
            }

            _totalLilyPadCount = padList.Count;
            _lilyPadSlots = _totalLilyPadCount > 0 ? padList.ToArray() : Array.Empty<SwayPlantSlot>();
            _lilyPadMatrices = new Matrix4x4[Mathf.Max(1, _totalLilyPadCount)];
            _activeLilyPadCount = _totalLilyPadCount;

            _totalLotusPinkCount = pinkList.Count;
            _lotusPinkSlots = _totalLotusPinkCount > 0 ? pinkList.ToArray() : Array.Empty<SwayPlantSlot>();
            _lotusPinkMatrices = new Matrix4x4[Mathf.Max(1, _totalLotusPinkCount)];

            _totalLotusCreamCount = creamList.Count;
            _lotusCreamSlots = _totalLotusCreamCount > 0 ? creamList.ToArray() : Array.Empty<SwayPlantSlot>();
            _lotusCreamMatrices = new Matrix4x4[Mathf.Max(1, _totalLotusCreamCount)];

            // 5. Orange/Gold Carp Schools Across All 8 Shoals (Queue 2986 + Bed Shadows Queue 2983)
            int carpPerShoal = Mathf.Max(0, cfg.carpPerShoal);
            _totalShoalCarpCount = shoalCount * carpPerShoal;
            int carpCap = Mathf.Max(1, _totalShoalCarpCount);
            _shoalCarpSlots = new FishRuntimeSlot[carpCap];
            for (int sp = 0; sp < SpeciesCount; sp++)
            {
                _shoalCarpAntMatrices[sp] = new Matrix4x4[carpCap];
                _shoalCarpMidMatrices[sp] = new Matrix4x4[carpCap];
                _shoalCarpTailMatrices[sp] = new Matrix4x4[carpCap];
            }
            _shoalCarpShAntMatrices = new Matrix4x4[carpCap];
            _shoalCarpShMidMatrices = new Matrix4x4[carpCap];
            _shoalCarpShTailMatrices = new Matrix4x4[carpCap];

            int carpCursor = 0;
            for (int s = 0; s < shoalCount; s++)
            {
                ref ShoalRuntimeData sr = ref _shoalRuntimes[s];
                Vector2 schoolCenterWorld = FindVerifiedShoalPoint(in sr, sr.YawRad, 0.05f, 0.42f, 0.45f, 6.5f, s * 400, out _);
                Vector2 schoolCenterLocal = WorldToShoalLocalXZ(in sr, schoolCenterWorld);

                for (int c = 0; c < carpPerShoal; c++)
                {
                    float seed = s * 113.7f + c * 19.3f;
                    byte speciesCode = (byte)(c % 3 == 1 ? 1 : 0); // Vibrant Orange Kohaku & Gold Carp!
                    _shoalCarpSlots[carpCursor++] = new FishRuntimeSlot
                    {
                        PondIndex = s,
                        IsShoalCarp = true,
                        SpeciesIndex = speciesCode,
                        OrbitPhase0 = (c / (float)Mathf.Max(1, carpPerShoal)) * Mathf.PI * 2.0f + Hash11(seed + 1.7f) * 0.5f,
                        OrbitSpeedRadS = (0.42f + Hash11(seed + 2.9f) * 0.24f) / Mathf.Max(2.2f, sr.RadiusM * 0.36f),
                        LobeHarmonicPhase = Hash11(seed + 4.1f) * Mathf.PI * 2.0f,
                        RadiusFracA = 0.22f + Hash11(seed + 6.7f) * 0.24f,
                        RadiusFracB = 0.20f + Hash11(seed + 8.3f) * 0.24f,
                        DirectionSign = (c % 2 == 0) ? 1.0f : -1.0f,
                        SubmergeDepthM = 0.18f + Hash11(seed + 11.1f) * 0.34f,
                        BodyLengthM = 0.56f + Hash11(seed + 14.3f) * 0.24f,
                        SwimPhase = Hash11(seed + 17.9f) * Mathf.PI * 2.0f,
                        WaveFreq = 5.6f + Hash11(seed + 21.1f) * 1.6f,
                        CenterOffsetLocal = schoolCenterLocal,
                        LastFishPosWS = new Vector3(schoolCenterWorld.x, sr.WaterSurfaceY - 0.25f, schoolCenterWorld.y),
                        LastShadowPosWS = new Vector3(schoolCenterWorld.x, sr.WaterSurfaceY - 1.25f, schoolCenterWorld.y),
                        LastYawRad = 0f
                    };
                }
            }
            _activeShoalCarpCount = _totalShoalCarpCount;

            // 6. 12 Deep Spotted Cá Lăng / Ray Silhouettes (Queue 2980)
            int targetRays = Mathf.Max(0, cfg.deepShadowRayCountTotal);
            _totalRayCount = shoalCount > 0 ? targetRays : 0;
            _raySlots = new RayRuntimeSlot[Mathf.Max(1, _totalRayCount)];
            _rayBodyMatrices = new Matrix4x4[Mathf.Max(1, _totalRayCount)];
            _rayTailMatrices = new Matrix4x4[Mathf.Max(1, _totalRayCount)];

            for (int r = 0; r < _totalRayCount; r++)
            {
                int sIdx = r < shoalCount ? r : (r % shoalCount);
                // Put extra rays on prominent waterfront/lagoon/bridge shoals
                if (r >= shoalCount && shoalCount >= 7)
                {
                    int extraIdx = r - shoalCount;
                    int[] featured = { 0, 1, 3, 6 };
                    sIdx = featured[extraIdx % featured.Length];
                }
                ref ShoalRuntimeData sr = ref _shoalRuntimes[sIdx];
                Vector2 rayBiasW = FindVerifiedShoalPoint(in sr, sr.YawRad + r * 1.4f, 0.15f, 0.55f, 1.35f, 7.5f, 600 + r, out _);
                Vector2 rayBiasL = WorldToShoalLocalXZ(in sr, rayBiasW);
                float seed = 500f + r * 29.3f;

                _raySlots[r] = new RayRuntimeSlot
                {
                    ShoalIndex = sIdx,
                    OrbitPhase0 = Hash11(seed + 1.3f) * Mathf.PI * 2.0f,
                    OrbitSpeedRadS = 0.085f + Hash11(seed + 2.7f) * 0.045f,
                    RadiusFracA = 0.24f + Hash11(seed + 4.1f) * 0.16f,
                    RadiusFracB = 0.22f + Hash11(seed + 5.9f) * 0.16f,
                    DirectionSign = (r % 2 == 0) ? 1.0f : -1.0f,
                    SubmergeDepthM = 1.05f + Hash11(seed + 7.3f) * 0.55f,
                    BodyScale = 0.92f + Hash11(seed + 9.7f) * 0.34f,
                    TailPhase = Hash11(seed + 11.9f) * Mathf.PI * 2.0f,
                    TailFreq = 2.6f + Hash11(seed + 13.1f) * 0.9f,
                    LocalBiasXZ = rayBiasL
                };
            }
            _activeRayCount = _totalRayCount;

            // 7. 6 Back-Floating River Otters (Queue 2995)
            int maxOtters = Mathf.Max(cfg.riverOtterCountTotal, shoalCount);
            List<OtterRuntimeSlot> otterList = new List<OtterRuntimeSlot>(maxOtters);
            for (int s = 0; s < shoalCount; s++)
            {
                ref ShoalRuntimeData sr = ref _shoalRuntimes[s];
                for (int o = 0; o < sr.OtterCount; o++)
                {
                    if (cfg.riverOtterCountTotal > 0 && otterList.Count >= cfg.riverOtterCountTotal) break;
                    Vector2 anchorXZ = FindVerifiedShoalPoint(in sr, sr.YawRad - 0.7f + o * 1.9f, 0.22f, 0.52f, 0.55f, 6.5f, 700 + s * 10 + o, out _);
                    float seed = 700f + otterList.Count * 23.7f;
                    otterList.Add(new OtterRuntimeSlot
                    {
                        AnchorXZ = anchorXZ,
                        WaterSurfaceY = sr.WaterSurfaceY,
                        OrbitRadiusM = 0.85f + Hash11(seed + 1.1f) * 0.65f,
                        OrbitPhase0 = Hash11(seed + 2.3f) * Mathf.PI * 2.0f,
                        OrbitSpeed = 0.22f + Hash11(seed + 3.7f) * 0.14f,
                        BobPhase = Hash11(seed + 5.1f) * Mathf.PI * 2.0f,
                        BaseYawDeg = Hash11(seed + 7.9f) * 360f,
                        Scale = 0.95f + Hash11(seed + 9.3f) * 0.18f,
                        CurrentPosWS = new Vector3(anchorXZ.x, sr.WaterSurfaceY + 0.01f, anchorXZ.y)
                    });
                }
            }
            _totalOtterCount = otterList.Count;
            _otterSlots = _totalOtterCount > 0 ? otterList.ToArray() : Array.Empty<OtterRuntimeSlot>();
            _otterMatrices = new Matrix4x4[Mathf.Max(1, _totalOtterCount)];

            // 8. 3 Moored Wooden Sampan Anglers + Tapered Bamboo Rods + Taut Lines + Red/White Bobbers + Curved C-Arc Wakes (Queue 2998)
            _totalSampanCount = rawSampans.Length;
            _sampanSlots = new SampanRuntimeSlot[Mathf.Max(1, _totalSampanCount)];
            _sampanWakeMatrices = new Matrix4x4[Mathf.Max(1, _totalSampanCount)];

            for (int i = 0; i < _totalSampanCount; i++)
            {
                MooredSampanAnglerJson sa = rawSampans[i];
                float px3 = (sa != null && sa.posXZ != null && sa.posXZ.Length >= 2) ? sa.posXZ[0] : 0f;
                float pz3 = (sa != null && sa.posXZ != null && sa.posXZ.Length >= 2) ? sa.posXZ[1] : 0f;
                Vector2 posXZ = isThreeRh ? GeoProjector.ThreeRhToUnityLhXZ(px3, pz3) : new Vector2(px3, pz3);

                float bx3 = (sa != null && sa.bobberOffsetXZ != null && sa.bobberOffsetXZ.Length >= 2) ? sa.bobberOffsetXZ[0] : 2.5f;
                float bz3 = (sa != null && sa.bobberOffsetXZ != null && sa.bobberOffsetXZ.Length >= 2) ? sa.bobberOffsetXZ[1] : -1.2f;
                Vector2 bobOffXZ = isThreeRh ? GeoProjector.ThreeRhToUnityLhXZ(bx3, bz3) : new Vector2(bx3, bz3);
                Vector2 bobWorldXZ = posXZ + bobOffXZ;

                float yawRad = sa != null ? (isThreeRh ? -sa.yawRad : sa.yawRad) : 0f;
                float yawDeg = yawRad * Mathf.Rad2Deg;
                float waterY = sa != null ? sa.waterSurfaceY : 92.0f;

                // Compute exact local rod tip pointing cleanly toward bobWorldXZ in sampan's local frame
                Vector3 toBobberWorld = new Vector3(bobOffXZ.x, 0f, bobOffXZ.y);
                Vector3 toBobberLocal = Quaternion.Euler(0f, -yawDeg, 0f) * toBobberWorld;
                float bobHorizDist = Mathf.Max(1.6f, new Vector2(toBobberLocal.x, toBobberLocal.z).magnitude);
                Vector3 dirLocalXZ = new Vector3(toBobberLocal.x, 0f, toBobberLocal.z).normalized;
                float rodLen = Mathf.Clamp(bobHorizDist * 0.86f, 2.2f, 3.2f);
                Vector3 rodButtLocal = new Vector3(0.08f, 0.72f, 0.42f);
                Vector3 rodTipLocal = rodButtLocal + dirLocalXZ * rodLen + new Vector3(0f, 0.92f, 0f);

                bool useRealHumanoidAngler = anglerHumanoidPrefab != null;
                Mesh sampanMesh = TrackOwnedMesh(BuildMooredSampanAndAnglerMesh(
                    sa != null ? sa.shirtHex : "#2f4e6d",
                    rodButtLocal,
                    rodTipLocal,
                    dirLocalXZ,
                    pal,
                    includeFallbackAngler: !useRealHumanoidAngler));

                string childLabel = (sa != null && !string.IsNullOrEmpty(sa.id)) ? sa.id : $"Slackwater_Sampan_{i}";
                GameObject sampanGo = SpawnStaticChildRenderer(childLabel, sampanMesh, _surfacePropsMat, receiveShadows: true);
                sampanGo.transform.SetPositionAndRotation(new Vector3(posXZ.x, waterY, posXZ.y), Quaternion.Euler(0f, yawDeg, 0f));

                VillagerAnimatorDriver anglerDriver = null;
                if (useRealHumanoidAngler)
                {
                    GameObject anglerGo = Instantiate(anglerHumanoidPrefab, sampanGo.transform, worldPositionStays: false);
                    anglerGo.name = $"{childLabel}_SeatedAngler";
                    // Seat hips cleanly atop the y=0.37m center wooden thwart facing cast direction
                    anglerGo.transform.localPosition = new Vector3(0f, 0.25f, 0.10f);
                    anglerGo.transform.localRotation = Quaternion.LookRotation(dirLocalXZ, Vector3.up);
                    CapsuleCollider cap = anglerGo.GetComponent<CapsuleCollider>();
                    if (cap != null) cap.enabled = false;

                    CharacterAppearanceBinder binder = anglerGo.GetComponent<CharacterAppearanceBinder>();
                    if (binder != null)
                    {
                        binder.ApplyAppearance(new PersonaAppearancePayload
                        {
                            gender_presentation = i == 2 ? "feminine" : "masculine",
                            age_tier = i == 1 ? "elder" : "adult",
                            body_build = 0.0f,
                            height_scale = 0.96f,
                            skin_tone_hex = "#e6b48c",
                            hair_color_hex = i == 1 ? "#b8bec8" : "#1f1b18",
                            headgear = "conical_non_la",
                            hat_color = "#d6b874",
                            clothing_style = "river_fisher_shirt",
                            primary_cloth_color = (sa != null && !string.IsNullOrEmpty(sa.shirtHex)) ? sa.shirtHex : "#2f4e6d",
                            secondary_cloth_color = "#9e3b2b",
                            accent_cloth_color = "#b8402e",
                            pants_color = "#1f2b38",
                            shoe_color = "#402e21",
                            hand_prop = "none"
                        });
                    }
                    AaaGlbClipPlayer anglerClip = anglerGo.GetComponent<AaaGlbClipPlayer>();
                    if (anglerClip != null && anglerClip.HasClips)
                    {
                        anglerClip.SetPhaseOffset(i * 1.13f);
                        anglerClip.SetStateWeights(0f, 0f, 0f, 0.88f, 1.0f, 1.0f);
                    }
                    anglerDriver = anglerGo.GetComponent<VillagerAnimatorDriver>();
                    if (anglerDriver != null)
                    {
                        anglerDriver.InitializeRigLinks();
                        anglerDriver.TickLocomotion(0f, "seated fishing bobber", null, 0.05f);
                    }
                }

                GameObject lineGo = SpawnStaticChildRenderer($"{childLabel}_Line", _unitFishingLineMesh, _surfacePropsMat, receiveShadows: false);
                GameObject bobberGo = SpawnStaticChildRenderer($"{childLabel}_Bobber", _bobberFloatMesh, _surfacePropsMat, receiveShadows: false);

                _sampanSlots[i] = new SampanRuntimeSlot
                {
                    PosXZ = posXZ,
                    WaterSurfaceY = waterY,
                    YawDeg = yawDeg,
                    BobberWorldXZ = bobWorldXZ,
                    RodTipLocalPos = rodTipLocal,
                    Phase = i * 2.09f + 0.55f,
                    SampanRoot = sampanGo.transform,
                    LineTransform = lineGo.transform,
                    BobberTransform = bobberGo.transform,
                    AnglerDriver = anglerDriver,
                    WakePosWS = new Vector3(posXZ.x, waterY + 0.025f, posXZ.y),
                    WakeYawDeg = yawDeg
                };
            }

            // 9. Concentric Expanding Ripple Rings around Bobbers (3 per bobber) + Floating Otters (1 per otter)
            const int ringsPerBobber = 3;
            int bobberRings = _totalSampanCount * ringsPerBobber;
            int otterRings = _totalOtterCount;
            _totalRippleCount = bobberRings + otterRings;
            int rippleCap = Mathf.Max(1, _totalRippleCount);
            _rippleSlots = new RippleRingSlot[rippleCap];
            _rippleMatrices = new Matrix4x4[rippleCap];
            _rippleColors = new Vector4[rippleCap];

            int rpCursor = 0;
            for (int b = 0; b < _totalSampanCount; b++)
            {
                for (int r = 0; r < ringsPerBobber; r++)
                {
                    _rippleSlots[rpCursor++] = new RippleRingSlot
                    {
                        SourceKind = 0,
                        SourceIndex = b,
                        PhaseOffset = r / (float)ringsPerBobber + b * 0.17f,
                        Speed = 0.44f,
                        MinRadius = 0.14f,
                        MaxRadius = 1.18f
                    };
                }
            }
            for (int o = 0; o < _totalOtterCount; o++)
            {
                _rippleSlots[rpCursor++] = new RippleRingSlot
                {
                    SourceKind = 1,
                    SourceIndex = o,
                    PhaseOffset = o * 0.29f,
                    Speed = 0.34f,
                    MinRadius = 0.48f,
                    MaxRadius = 1.32f
                };
            }
        }

        private void ClearSlackwaterCounts()
        {
            _totalShoalCarpCount = 0;
            _activeShoalCarpCount = 0;
            _totalRayCount = 0;
            _activeRayCount = 0;
            _totalShoalKelpCount = 0;
            _activeShoalKelpCount = 0;
            _totalReedCount = 0;
            _activeReedCount = 0;
            _totalLilyPadCount = 0;
            _activeLilyPadCount = 0;
            _totalLotusPinkCount = 0;
            _totalLotusCreamCount = 0;
            _totalOtterCount = 0;
            _totalFoamCollarCount = 0;
            _totalSampanCount = 0;
            _totalRippleCount = 0;
        }

        private GameObject SpawnStaticChildRenderer(string childName, Mesh mesh, Material mat, bool receiveShadows)
        {
            Transform existing = transform.Find(childName);
            GameObject go = existing != null ? existing.gameObject : new GameObject(childName);
            if (existing == null)
            {
                go.transform.SetParent(transform, worldPositionStays: false);
                _ownedChildObjects.Add(go);
            }

            MeshFilter mf = go.GetComponent<MeshFilter>();
            if (mf == null) mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;

            MeshRenderer mr = go.GetComponent<MeshRenderer>();
            if (mr == null) mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = receiveShadows;
            mr.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
            go.SetActive(mesh != null && mesh.vertexCount > 0);
            return go;
        }

        public void ApplyQualityTier(string tierName)
        {
            if (string.Equals(tierName, "fast", StringComparison.OrdinalIgnoreCase))
            {
                ApplyQualityLevel(0);
            }
            else if (string.Equals(tierName, "balanced", StringComparison.OrdinalIgnoreCase))
            {
                ApplyQualityLevel(1);
            }
            else
            {
                ApplyQualityLevel(2);
            }
        }

        public void ApplyQualityLevel(int qualityLevel)
        {
            int clamped = Mathf.Clamp(qualityLevel, 0, 2);
            if (!_initialized || clamped == _appliedQualityLevel) return;
            _appliedQualityLevel = clamped;

            VividPondQualityScalingJson qs = _manifest.qualityScaling;
            float scale = clamped == 2 ? qs.highScale : (clamped == 1 ? qs.balancedScale : qs.fastScale);

            int writeCursor = 0;
            int slotOffset = 0;
            VividPondZoneJson[] ponds = _manifest.ponds;
            for (int p = 0; p < ponds.Length; p++)
            {
                int pCount = Mathf.Max(0, ponds[p].fishCount);
                int target = clamped == 2
                    ? pCount
                    : Mathf.Min(pCount, Mathf.Max(qs.minFishPerPond, Mathf.RoundToInt(pCount * scale)));
                for (int f = 0; f < target; f++)
                {
                    _activeFishIndices[writeCursor++] = slotOffset + f;
                }
                slotOffset += pCount;
            }
            _activeKoiCount = writeCursor;
            _activeEelgrassCount = _totalEelgrassCount > 0
                ? (clamped == 2 ? _totalEelgrassCount : Mathf.Max(8, Mathf.RoundToInt(_totalEelgrassCount * scale)))
                : 0;
            _activeCausticCount = _totalCausticCount > 0
                ? (clamped == 2 ? _totalCausticCount : Mathf.Max(5, Mathf.RoundToInt(_totalCausticCount * scale)))
                : 0;

            _activeShoalCarpCount = _totalShoalCarpCount > 0
                ? (clamped == 2 ? _totalShoalCarpCount : Mathf.Max(16, Mathf.RoundToInt(_totalShoalCarpCount * scale)))
                : 0;
            _activeRayCount = _totalRayCount > 0
                ? (clamped == 2 ? _totalRayCount : Mathf.Max(6, Mathf.RoundToInt(_totalRayCount * scale)))
                : 0;
            _activeShoalKelpCount = _totalShoalKelpCount > 0
                ? (clamped == 2 ? _totalShoalKelpCount : Mathf.Max(24, Mathf.RoundToInt(_totalShoalKelpCount * scale)))
                : 0;
            _activeReedCount = _totalReedCount > 0
                ? (clamped == 2 ? _totalReedCount : Mathf.Max(16, Mathf.RoundToInt(_totalReedCount * scale)))
                : 0;
            _activeLilyPadCount = _totalLilyPadCount > 0
                ? (clamped == 2 ? _totalLilyPadCount : Mathf.Max(18, Mathf.RoundToInt(_totalLilyPadCount * scale)))
                : 0;
        }

        public bool TryGetFishState(int activeIndex, out Vector3 fishPosWS, out Vector3 shadowPosWS, out float yawRad)
        {
            if (!_initialized || activeIndex < 0 || activeIndex >= _activeKoiCount)
            {
                fishPosWS = Vector3.zero;
                shadowPosWS = Vector3.zero;
                yawRad = 0f;
                return false;
            }

            ref FishRuntimeSlot slot = ref _allFishSlots[_activeFishIndices[activeIndex]];
            fishPosWS = slot.LastFishPosWS;
            shadowPosWS = slot.LastShadowPosWS;
            yawRad = slot.LastYawRad;
            return true;
        }

        private Camera ResolveMainCamera()
        {
            if (_cachedMainCamera != null && _cachedMainCamera.isActiveAndEnabled)
            {
                return _cachedMainCamera;
            }
            _cachedMainCamera = Camera.main;
            return _cachedMainCamera;
        }

        private bool CheckAnyPondWithinCameraRange(Camera cam)
        {
            if (_isHeadlessMode)
            {
                _cullingActive = false;
                _anyPondVisible = false;
                _anyShoalVisible = false;
                _anySampanVisible = false;
                return false;
            }
            if (cam == null)
            {
                _cullingActive = false;
                _anyPondVisible = true;
                _anyShoalVisible = true;
                _anySampanVisible = true;
                return true;
            }
            if (_pondRuntimes.Length == 0 && _shoalRuntimes.Length == 0 && _totalSampanCount == 0)
            {
                _cullingActive = false;
                _anyPondVisible = true;
                _anyShoalVisible = true;
                _anySampanVisible = true;
                return true;
            }

            if (_pondVisible.Length != _pondRuntimes.Length) _pondVisible = new bool[_pondRuntimes.Length];
            if (_shoalVisible.Length != _shoalRuntimes.Length) _shoalVisible = new bool[_shoalRuntimes.Length];
            if (_sampanVisible.Length != _totalSampanCount) _sampanVisible = new bool[_totalSampanCount];

            GeometryUtility.CalculateFrustumPlanes(cam, _frustumPlanes);
            float maxDist = _appliedQualityLevel <= 0 ? 180.0f : (_appliedQualityLevel == 1 ? 240.0f : 320.0f);
            Vector3 camPos = cam.transform.position;
            _cullCamPos = camPos;
            _cullMaxDistSq = maxDist * maxDist;
            _cullingActive = true;

            bool anyPond = false;
            for (int p = 0; p < _pondRuntimes.Length; p++)
            {
                ref PondRuntimeData pr = ref _pondRuntimes[p];
                float dx = camPos.x - pr.CenterUnityXZ.x;
                float dz = camPos.z - pr.CenterUnityXZ.y;
                float radius = Mathf.Max(pr.RadiusXZ.x, pr.RadiusXZ.y);
                float maxRange = maxDist + radius;
                bool vis = (dx * dx + dz * dz) <= maxRange * maxRange;
                if (vis)
                {
                    Bounds b = new Bounds(
                        new Vector3(pr.CenterUnityXZ.x, pr.WaterSurfaceY - pr.ClearBedDepthM * 0.5f, pr.CenterUnityXZ.y),
                        new Vector3(radius * 2.4f, Mathf.Max(4.0f, pr.ClearBedDepthM + 3.0f), radius * 2.4f));
                    vis = GeometryUtility.TestPlanesAABB(_frustumPlanes, b);
                }
                _pondVisible[p] = vis;
                if (vis) anyPond = true;
            }

            bool anyShoal = false;
            for (int s = 0; s < _shoalRuntimes.Length; s++)
            {
                ref ShoalRuntimeData sr = ref _shoalRuntimes[s];
                float dx = camPos.x - sr.CenterXZ.x;
                float dz = camPos.z - sr.CenterXZ.y;
                float maxRange = maxDist + sr.RadiusM;
                bool vis = (dx * dx + dz * dz) <= maxRange * maxRange;
                if (vis)
                {
                    Bounds b = new Bounds(
                        new Vector3(sr.CenterXZ.x, sr.WaterSurfaceY - 1.0f, sr.CenterXZ.y),
                        new Vector3(sr.RadiusM * 2.4f, 6.0f, sr.RadiusM * 2.4f));
                    vis = GeometryUtility.TestPlanesAABB(_frustumPlanes, b);
                }
                _shoalVisible[s] = vis;
                if (vis) anyShoal = true;
            }

            bool anySampan = false;
            for (int bIdx = 0; bIdx < _totalSampanCount; bIdx++)
            {
                ref SampanRuntimeSlot ss = ref _sampanSlots[bIdx];
                float dx = camPos.x - ss.PosXZ.x;
                float dz = camPos.z - ss.PosXZ.y;
                bool vis = (dx * dx + dz * dz) <= _cullMaxDistSq;
                if (vis)
                {
                    Bounds b = new Bounds(
                        new Vector3(ss.PosXZ.x, ss.WaterSurfaceY + 0.5f, ss.PosXZ.y),
                        new Vector3(14.0f, 6.0f, 14.0f));
                    vis = GeometryUtility.TestPlanesAABB(_frustumPlanes, b);
                }
                _sampanVisible[bIdx] = vis;
                if (vis) anySampan = true;
            }

            _anyPondVisible = anyPond;
            _anyShoalVisible = anyShoal;
            _anySampanVisible = anySampan;
            return anyPond || anyShoal || anySampan;
        }

        private bool IsPointVisibleInRange(Vector3 posWS, float padM)
        {
            if (!_cullingActive) return true;
            float dx = posWS.x - _cullCamPos.x;
            float dz = posWS.z - _cullCamPos.z;
            if (dx * dx + dz * dz > _cullMaxDistSq) return false;
            return GeometryUtility.TestPlanesAABB(_frustumPlanes, new Bounds(posWS, new Vector3(padM, padM, padM)));
        }

        private void Update()
        {
            if (!_initialized || _isHeadlessMode) return;
            int shaderQ = ResolveShaderQualityLevel();
            if (shaderQ != _appliedQualityLevel)
            {
                ApplyQualityLevel(shaderQ);
            }
            _anyPondInCameraRange = CheckAnyPondWithinCameraRange(ResolveMainCamera());
            if (_anyPondInCameraRange)
            {
                StepSimulation(Time.deltaTime, Time.time);
            }
        }

        private void LateUpdate()
        {
            if (!_initialized || _isHeadlessMode || !_anyPondInCameraRange) return;
            SubmitInstancedBatches();
        }

        /// <summary>
        /// Zero-GC per-frame simulation update for terrace pond Koi, Slackwater carp schools,
        /// 12 deep spotted Cá Lăng / ray silhouettes, 6 back-floating river otters, 3 moored sampans
        /// with animated fishing lines &amp; bobbers, expanding ripple rings, curved C-arc wakes,
        /// rock foam collars, reeds, and lily/lotus sway.
        /// </summary>
        public void StepSimulation(float rawDt, float timeSec)
        {
            if (!_initialized) return;
            float dt = Mathf.Clamp(rawDt, 0f, 0.1f);
            _swimClockSec = timeSec > 0f ? timeSec : (_swimClockSec + dt);

            Vector3 sunDir = ResolveSunDirectionWS();
            StepTerracePondFishAndCaustics(sunDir);
            StepSlackwaterCarpSchools(sunDir);
            StepDeepSpottedRays();
            StepBackFloatingOtters();
            StepSwayingPlantsAndFoamCollars();
            StepMooredSampansAndRipples();
        }

        private void StepTerracePondFishAndCaustics(Vector3 sunDir)
        {
            for (int sp = 0; sp < SpeciesCount; sp++)
            {
                _speciesActiveCounts[sp] = 0;
            }
            _visibleKoiShadowCount = 0;
            _visibleCausticCount = 0;

            if (_cullingActive && !_anyPondVisible)
            {
                return;
            }

            for (int i = 0; i < _activeKoiCount; i++)
            {
                int slotIdx = _activeFishIndices[i];
                ref FishRuntimeSlot slot = ref _allFishSlots[slotIdx];
                if (_cullingActive && (uint)slot.PondIndex < (uint)_pondVisible.Length && !_pondVisible[slot.PondIndex])
                {
                    continue;
                }
                ref PondRuntimeData pr = ref _pondRuntimes[slot.PondIndex];

                float u = slot.OrbitPhase0 + _swimClockSec * slot.OrbitSpeedRadS * slot.DirectionSign;
                float rx = pr.RadiusXZ.x * slot.RadiusFracA;
                float rz = pr.RadiusXZ.y * slot.RadiusFracB;
                float p1 = slot.LobeHarmonicPhase;

                float lx = rx * (0.76f * Mathf.Sin(u) + 0.22f * Mathf.Sin(2.0f * u + p1));
                float lz = rz * (0.74f * Mathf.Cos(u) + 0.24f * Mathf.Sin(2.0f * u - p1 * 0.7f));
                float dlx = rx * (0.76f * Mathf.Cos(u) + 0.44f * Mathf.Cos(2.0f * u + p1)) * slot.DirectionSign;
                float dlz = rz * (-0.74f * Mathf.Sin(u) + 0.48f * Mathf.Cos(2.0f * u - p1 * 0.7f)) * slot.DirectionSign;

                Vector2 worldXZ = LocalToWorldUnityXZ(in pr, lx, lz);
                float vx = dlx * pr.CosYaw + dlz * pr.SinYaw;
                float vz = -dlx * pr.SinYaw + dlz * pr.CosYaw;

                float bedY = SamplePondBedFloorY(in pr, worldXZ.x, worldXZ.y);
                float bob = Mathf.Sin(_swimClockSec * 1.35f + slot.SwimPhase) * 0.018f;
                float fishY = Mathf.Clamp(pr.WaterSurfaceY - slot.SubmergeDepthM + bob, bedY + 0.16f, pr.WaterSurfaceY - 0.09f);
                Vector3 fishPos = new Vector3(worldXZ.x, fishY, worldXZ.y);

                float headingYawRad = Mathf.Atan2(vx, vz);
                float headingYawDeg = headingYawRad * Mathf.Rad2Deg;
                float bankRollDeg = Mathf.Sin(2.0f * u + p1) * 4.6f * slot.DirectionSign;

                float phase0 = _swimClockSec * slot.WaveFreq + slot.SwimPhase;
                float swimYawDeg = Mathf.Sin(phase0) * 6.5f + Mathf.Sin(phase0 - 1.35f) * 3.8f;

                float len = slot.BodyLengthM;
                Vector3 koiScale = new Vector3(len, len, len);
                Quaternion qKoi = Quaternion.Euler(0f, headingYawDeg + swimYawDeg, bankRollDeg);

                int sp = slot.SpeciesIndex;
                int spWrite = _speciesActiveCounts[sp]++;
                _koiAntMatrices[sp][spWrite] = Matrix4x4.TRS(fishPos, qKoi, koiScale);

                Vector3 shadowPos = ComputeShadowProjection(in pr, fishPos, sunDir);
                Vector3 shadowScale = new Vector3(len * 1.03f, len * 0.16f, len * 1.03f);
                Quaternion qSh = Quaternion.Euler(0f, headingYawDeg + swimYawDeg, 0f);

                int shWrite = _visibleKoiShadowCount++;
                _shadowAntMatrices[shWrite] = Matrix4x4.TRS(shadowPos, qSh, shadowScale);

                slot.LastFishPosWS = fishPos;
                slot.LastShadowPosWS = shadowPos;
                slot.LastYawRad = headingYawRad;
            }

            for (int c = 0; c < _activeCausticCount; c++)
            {
                ref CausticRuntimeSlot cs = ref _causticSlots[c];
                if (!IsPointVisibleInRange(cs.BasePosWS, cs.Scale * 2.5f))
                {
                    continue;
                }
                float t = _swimClockSec * cs.Speed + cs.Phase;
                float breath = cs.Scale * (0.90f + 0.16f * Mathf.Sin(t * 1.15f));
                Vector3 pos = new Vector3(
                    cs.BasePosWS.x + Mathf.Cos(t * 0.72f) * cs.DriftRadiusM,
                    cs.BasePosWS.y,
                    cs.BasePosWS.z + Mathf.Sin(t * 0.68f) * cs.DriftRadiusM);
                Quaternion rot = Quaternion.Euler(0f, cs.BaseYawDeg + Mathf.Sin(t * 0.45f) * 8.0f, 0f);
                _causticMatrices[_visibleCausticCount++] = Matrix4x4.TRS(pos, rot, new Vector3(breath, 1.0f, breath));
            }
        }

        private void StepSlackwaterCarpSchools(Vector3 sunDir)
        {
            for (int sp = 0; sp < SpeciesCount; sp++)
            {
                _shoalCarpSpeciesCounts[sp] = 0;
            }
            _visibleShoalCarpShadowCount = 0;

            if (_cullingActive && !_anyShoalVisible)
            {
                return;
            }

            for (int i = 0; i < _activeShoalCarpCount; i++)
            {
                ref FishRuntimeSlot slot = ref _shoalCarpSlots[i];
                if (_cullingActive && (uint)slot.PondIndex < (uint)_shoalVisible.Length && !_shoalVisible[slot.PondIndex])
                {
                    continue;
                }
                ref ShoalRuntimeData sr = ref _shoalRuntimes[slot.PondIndex];

                float u = slot.OrbitPhase0 + _swimClockSec * slot.OrbitSpeedRadS * slot.DirectionSign;
                float rx = sr.RadiusM * slot.RadiusFracA;
                float rz = sr.RadiusM * slot.RadiusFracB;
                float p1 = slot.LobeHarmonicPhase;

                float lx = slot.CenterOffsetLocal.x + rx * (0.76f * Mathf.Sin(u) + 0.22f * Mathf.Sin(2.0f * u + p1));
                float lz = slot.CenterOffsetLocal.y + rz * (0.74f * Mathf.Cos(u) + 0.24f * Mathf.Sin(2.0f * u - p1 * 0.7f));
                float dlx = rx * (0.76f * Mathf.Cos(u) + 0.44f * Mathf.Cos(2.0f * u + p1)) * slot.DirectionSign;
                float dlz = rz * (-0.74f * Mathf.Sin(u) + 0.48f * Mathf.Cos(2.0f * u - p1 * 0.7f)) * slot.DirectionSign;

                Vector2 worldXZ = ShoalLocalToWorldXZ(in sr, lx, lz);
                float vx = dlx * sr.CosYaw + dlz * sr.SinYaw;
                float vz = -dlx * sr.SinYaw + dlz * sr.CosYaw;

                float terrY = _heightSampler != null
                    ? _heightSampler.SampleTerrainHeight(worldXZ.x, worldXZ.y)
                    : (sr.WaterSurfaceY - 2.2f);
                float bob = Mathf.Sin(_swimClockSec * 1.45f + slot.SwimPhase) * 0.016f;
                float minFloorY = Mathf.Min(sr.WaterSurfaceY - 0.14f, terrY + 0.16f);
                float fishY = Mathf.Clamp(sr.WaterSurfaceY - slot.SubmergeDepthM + bob, minFloorY, sr.WaterSurfaceY - 0.12f);
                Vector3 fishPos = new Vector3(worldXZ.x, fishY, worldXZ.y);

                float headingYawRad = Mathf.Atan2(vx, vz);
                float headingYawDeg = headingYawRad * Mathf.Rad2Deg;
                float bankRollDeg = Mathf.Sin(2.0f * u + p1) * 4.5f * slot.DirectionSign;

                float phase0 = _swimClockSec * slot.WaveFreq + slot.SwimPhase;
                float swimYawDeg = Mathf.Sin(phase0) * 6.5f + Mathf.Sin(phase0 - 1.35f) * 3.8f;

                float len = slot.BodyLengthM;
                Vector3 koiScale = new Vector3(len, len, len);
                Quaternion qKoi = Quaternion.Euler(0f, headingYawDeg + swimYawDeg, bankRollDeg);

                int sp = slot.SpeciesIndex;
                int spWrite = _shoalCarpSpeciesCounts[sp]++;
                _shoalCarpAntMatrices[sp][spWrite] = Matrix4x4.TRS(fishPos, qKoi, koiScale);

                float floorY = Mathf.Max(terrY + 0.03f, sr.WaterSurfaceY - 1.65f);
                float depthAboveBed = Mathf.Max(0.08f, fishPos.y - floorY);
                float shadowScaleProj = depthAboveBed / Mathf.Max(sunDir.y, 0.35f);
                Vector3 shPos = new Vector3(fishPos.x - sunDir.x * shadowScaleProj, Mathf.Min(fishPos.y - 0.08f, floorY), fishPos.z - sunDir.z * shadowScaleProj);
                Vector3 shScale = new Vector3(len * 1.03f, len * 0.16f, len * 1.03f);
                Quaternion qSh = Quaternion.Euler(0f, headingYawDeg + swimYawDeg, 0f);

                int shWrite = _visibleShoalCarpShadowCount++;
                _shoalCarpShAntMatrices[shWrite] = Matrix4x4.TRS(shPos, qSh, shScale);

                slot.LastFishPosWS = fishPos;
                slot.LastShadowPosWS = shPos;
                slot.LastYawRad = headingYawRad;
            }
        }

        private void StepDeepSpottedRays()
        {
            _visibleRayCount = 0;
            if (_cullingActive && !_anyShoalVisible)
            {
                return;
            }

            for (int r = 0; r < _activeRayCount; r++)
            {
                ref RayRuntimeSlot rs = ref _raySlots[r];
                if (_cullingActive && (uint)rs.ShoalIndex < (uint)_shoalVisible.Length && !_shoalVisible[rs.ShoalIndex])
                {
                    continue;
                }
                ref ShoalRuntimeData sr = ref _shoalRuntimes[rs.ShoalIndex];

                float u = rs.OrbitPhase0 + _swimClockSec * rs.OrbitSpeedRadS * rs.DirectionSign;
                float rx = sr.RadiusM * rs.RadiusFracA;
                float rz = sr.RadiusM * rs.RadiusFracB;

                float lx = rs.LocalBiasXZ.x + rx * Mathf.Sin(u);
                float lz = rs.LocalBiasXZ.y + rz * Mathf.Cos(u);
                float dlx = rx * Mathf.Cos(u) * rs.DirectionSign;
                float dlz = -rz * Mathf.Sin(u) * rs.DirectionSign;

                Vector2 worldXZ = ShoalLocalToWorldXZ(in sr, lx, lz);
                float vx = dlx * sr.CosYaw + dlz * sr.SinYaw;
                float vz = -dlx * sr.SinYaw + dlz * sr.CosYaw;

                float terrY = _heightSampler != null
                    ? _heightSampler.SampleTerrainHeight(worldXZ.x, worldXZ.y)
                    : (sr.WaterSurfaceY - 2.6f);
                float heave = Mathf.Sin(_swimClockSec * 0.95f + rs.TailPhase) * 0.045f;
                float minY = Mathf.Min(sr.WaterSurfaceY - 0.55f, terrY + 0.25f);
                float rayY = Mathf.Clamp(sr.WaterSurfaceY - rs.SubmergeDepthM + heave, minY, sr.WaterSurfaceY - 0.45f);

                float yawDeg = Mathf.Atan2(vx, vz) * Mathf.Rad2Deg;
                float rollDeg = Mathf.Sin(u * 2.0f + rs.TailPhase) * 5.0f * rs.DirectionSign;
                float wingWave = 1.0f + Mathf.Sin(_swimClockSec * rs.TailFreq + rs.TailPhase) * 0.045f;

                float sc = rs.BodyScale;
                Quaternion qBody = Quaternion.Euler(0f, yawDeg, rollDeg);
                Vector3 posBody = new Vector3(worldXZ.x, rayY, worldXZ.y);
                int rayWrite = _visibleRayCount++;
                _rayBodyMatrices[rayWrite] = Matrix4x4.TRS(posBody, qBody, new Vector3(sc * wingWave, sc, sc));

                float tailSwingDeg = Mathf.Sin(_swimClockSec * rs.TailFreq - 1.15f + rs.TailPhase) * 18.0f;
                Quaternion qTail = Quaternion.Euler(0f, yawDeg + tailSwingDeg, rollDeg * 0.5f);
                Vector3 tailAnchor = posBody + qBody * new Vector3(0f, 0f, -0.78f * sc);
                _rayTailMatrices[rayWrite] = Matrix4x4.TRS(tailAnchor, qTail, new Vector3(sc, sc, sc));
            }
        }

        private void StepBackFloatingOtters()
        {
            _visibleOtterCount = 0;
            if (_cullingActive && !_anyShoalVisible)
            {
                return;
            }

            for (int o = 0; o < _totalOtterCount; o++)
            {
                ref OtterRuntimeSlot ot = ref _otterSlots[o];
                Vector3 anchorPos = new Vector3(ot.AnchorXZ.x, ot.WaterSurfaceY, ot.AnchorXZ.y);
                if (!IsPointVisibleInRange(anchorPos, ot.OrbitRadiusM * 2.5f + 4.0f))
                {
                    continue;
                }
                float ang = ot.OrbitPhase0 + _swimClockSec * ot.OrbitSpeed;
                float px = ot.AnchorXZ.x + Mathf.Cos(ang) * ot.OrbitRadiusM;
                float pz = ot.AnchorXZ.y + Mathf.Sin(ang) * ot.OrbitRadiusM;
                float bobY = Mathf.Sin(_swimClockSec * 1.85f + ot.BobPhase) * 0.015f;
                float rollDeg = Mathf.Sin(_swimClockSec * 1.25f + ot.BobPhase) * 5.5f;
                float pitchDeg = Mathf.Cos(_swimClockSec * 1.55f + ot.BobPhase) * 2.8f;
                float yawDeg = ot.BaseYawDeg + Mathf.Sin(_swimClockSec * 0.48f + ot.BobPhase) * 14.0f;

                Vector3 pos = new Vector3(px, ot.WaterSurfaceY + 0.008f + bobY, pz);
                ot.CurrentPosWS = pos;
                _otterMatrices[_visibleOtterCount++] = Matrix4x4.TRS(pos, Quaternion.Euler(pitchDeg, yawDeg, rollDeg), new Vector3(ot.Scale, ot.Scale, ot.Scale));
            }
        }

        private void StepSwayingPlantsAndFoamCollars()
        {
            _visibleFoamCollarCount = 0;
            _visibleReedCount = 0;
            _visibleLilyPadCount = 0;
            _visibleLotusPinkCount = 0;
            _visibleLotusCreamCount = 0;

            if (_cullingActive && !_anyShoalVisible)
            {
                return;
            }

            // Emerging rock waterline cel-foam collars (Queue 2996)
            for (int c = 0; c < _totalFoamCollarCount; c++)
            {
                ref FoamCollarSlot fc = ref _foamCollarSlots[c];
                if (!IsPointVisibleInRange(fc.CenterWS, fc.Radius * 2.5f + 2.0f)) continue;
                float pulse = 1.0f + Mathf.Sin(_swimClockSec * 2.05f + fc.Phase) * 0.055f;
                float r = fc.Radius * pulse;
                Quaternion rot = Quaternion.Euler(0f, fc.BaseYawDeg + Mathf.Sin(_swimClockSec * 0.45f + fc.Phase) * 4.0f, 0f);
                _foamCollarMatrices[_visibleFoamCollarCount++] = Matrix4x4.TRS(fc.CenterWS, rot, new Vector3(r, 1.0f, r));
            }

            // Ochre emergent tubular reeds (Queue 2998)
            for (int i = 0; i < _activeReedCount; i++)
            {
                ref SwayPlantSlot rs = ref _reedSlots[i];
                if (!IsPointVisibleInRange(rs.BasePosWS, 4.0f)) continue;
                float leanX = Mathf.Sin(_swimClockSec * 1.65f + rs.Phase) * rs.SwayAmpDeg;
                float leanZ = Mathf.Cos(_swimClockSec * 1.35f + rs.Phase * 1.3f) * (rs.SwayAmpDeg * 0.7f);
                Quaternion rot = Quaternion.Euler(leanX, rs.BaseYawDeg, leanZ);
                _reedMatrices[_visibleReedCount++] = Matrix4x4.TRS(rs.BasePosWS, rot, new Vector3(rs.ScaleX, rs.ScaleY, rs.ScaleX));
            }

            // V-notched lily pads (Queue 2997)
            for (int i = 0; i < _activeLilyPadCount; i++)
            {
                ref SwayPlantSlot lp = ref _lilyPadSlots[i];
                if (!IsPointVisibleInRange(lp.BasePosWS, 3.0f)) continue;
                float bob = Mathf.Sin(_swimClockSec * 1.55f + lp.Phase) * lp.BobAmpM;
                float tilt = Mathf.Sin(_swimClockSec * 1.15f + lp.Phase) * lp.SwayAmpDeg;
                Vector3 pos = new Vector3(lp.BasePosWS.x, lp.BasePosWS.y + bob, lp.BasePosWS.z);
                _lilyPadMatrices[_visibleLilyPadCount++] = Matrix4x4.TRS(pos, Quaternion.Euler(tilt, lp.BaseYawDeg, tilt * 0.7f), new Vector3(lp.ScaleX, 1.0f, lp.ScaleX));
            }

            // Pink & cream lotus blooms (Queue 2997)
            for (int i = 0; i < _totalLotusPinkCount; i++)
            {
                ref SwayPlantSlot lb = ref _lotusPinkSlots[i];
                if (!IsPointVisibleInRange(lb.BasePosWS, 3.0f)) continue;
                float bob = Mathf.Sin(_swimClockSec * 1.55f + lb.Phase) * lb.BobAmpM;
                float tilt = Mathf.Sin(_swimClockSec * 1.15f + lb.Phase) * lb.SwayAmpDeg;
                Vector3 pos = new Vector3(lb.BasePosWS.x, lb.BasePosWS.y + bob, lb.BasePosWS.z);
                _lotusPinkMatrices[_visibleLotusPinkCount++] = Matrix4x4.TRS(pos, Quaternion.Euler(tilt, lb.BaseYawDeg, tilt * 0.7f), new Vector3(lb.ScaleX, lb.ScaleY, lb.ScaleX));
            }

            for (int i = 0; i < _totalLotusCreamCount; i++)
            {
                ref SwayPlantSlot lb = ref _lotusCreamSlots[i];
                if (!IsPointVisibleInRange(lb.BasePosWS, 3.0f)) continue;
                float bob = Mathf.Sin(_swimClockSec * 1.55f + lb.Phase) * lb.BobAmpM;
                float tilt = Mathf.Sin(_swimClockSec * 1.15f + lb.Phase) * lb.SwayAmpDeg;
                Vector3 pos = new Vector3(lb.BasePosWS.x, lb.BasePosWS.y + bob, lb.BasePosWS.z);
                _lotusCreamMatrices[_visibleLotusCreamCount++] = Matrix4x4.TRS(pos, Quaternion.Euler(tilt, lb.BaseYawDeg, tilt * 0.7f), new Vector3(lb.ScaleX, lb.ScaleY, lb.ScaleX));
            }
        }

        private void StepMooredSampansAndRipples()
        {
            _visibleSampanWakeCount = 0;
            _visibleRippleCount = 0;

            if (_cullingActive && !_anySampanVisible && !_anyShoalVisible)
            {
                return;
            }

            for (int i = 0; i < _totalSampanCount; i++)
            {
                if (_cullingActive && (uint)i < (uint)_sampanVisible.Length && !_sampanVisible[i])
                {
                    continue;
                }
                ref SampanRuntimeSlot ss = ref _sampanSlots[i];
                float heave = Mathf.Sin(_swimClockSec * 1.45f + ss.Phase) * 0.022f;
                float pitch = Mathf.Sin(_swimClockSec * 1.25f + ss.Phase * 1.1f) * 1.15f;
                float roll = Mathf.Cos(_swimClockSec * 1.05f + ss.Phase * 0.9f) * 1.55f;

                Vector3 hullPos = new Vector3(ss.PosXZ.x, ss.WaterSurfaceY + heave, ss.PosXZ.y);
                Quaternion hullRot = Quaternion.Euler(pitch, ss.YawDeg, roll);
                if (ss.SampanRoot != null)
                {
                    ss.SampanRoot.SetPositionAndRotation(hullPos, hullRot);
                }
                if (ss.AnglerDriver != null)
                {
                    float camDistSq = (hullPos - _cullCamPos).sqrMagnitude;
                    if (camDistSq <= 160f * 160f)
                    {
                        ss.AnglerDriver.TickLocomotion(0f, "seated fishing bobber", null, Time.deltaTime + ss.AnglerTickAccum);
                        ss.AnglerTickAccum = 0f;
                    }
                    else
                    {
                        ss.AnglerTickAccum += Time.deltaTime;
                        if (ss.AnglerTickAccum >= 0.25f)
                        {
                            ss.AnglerDriver.TickLocomotion(0f, "seated fishing bobber", null, ss.AnglerTickAccum);
                            ss.AnglerTickAccum = 0f;
                        }
                    }
                }

                // Gentle bobber float + occasional playful fish nibble dip
                float nibbleWave = Mathf.Pow(Mathf.Max(0f, Mathf.Sin(_swimClockSec * 0.85f + ss.Phase)), 8.0f);
                float bobberBob = Mathf.Sin(_swimClockSec * 2.4f + ss.Phase) * 0.014f - nibbleWave * 0.045f;
                Vector3 bobberWS = new Vector3(ss.BobberWorldXZ.x, ss.WaterSurfaceY + bobberBob, ss.BobberWorldXZ.y);
                if (ss.BobberTransform != null)
                {
                    ss.BobberTransform.SetPositionAndRotation(
                        bobberWS,
                        Quaternion.Euler(Mathf.Sin(_swimClockSec * 2.1f + ss.Phase) * 5.0f, ss.YawDeg, 0f));
                }

                Vector3 rodTipWS = hullPos + hullRot * ss.RodTipLocalPos;
                Vector3 lineVec = bobberWS - rodTipWS;
                float lineLen = Mathf.Max(0.05f, lineVec.magnitude);
                if (ss.LineTransform != null)
                {
                    ss.LineTransform.SetPositionAndRotation(
                        rodTipWS,
                        Quaternion.LookRotation(lineVec / lineLen, Vector3.up));
                    ss.LineTransform.localScale = new Vector3(1.0f, 1.0f, lineLen);
                }

                float wakePulse = 1.0f + Mathf.Sin(_swimClockSec * 1.65f + ss.Phase) * 0.035f;
                _sampanWakeMatrices[_visibleSampanWakeCount++] = Matrix4x4.TRS(
                    ss.WakePosWS,
                    Quaternion.Euler(0f, ss.WakeYawDeg, 0f),
                    new Vector3(wakePulse, 1.0f, wakePulse));
            }

            float dayFade = Mathf.Lerp(0.35f, 1.0f, ResolveDayFactor());
            for (int r = 0; r < _totalRippleCount; r++)
            {
                ref RippleRingSlot rr = ref _rippleSlots[r];
                Vector3 origin = Vector3.zero;
                if (rr.SourceKind == 0 && rr.SourceIndex < _totalSampanCount)
                {
                    if (_cullingActive && (uint)rr.SourceIndex < (uint)_sampanVisible.Length && !_sampanVisible[rr.SourceIndex])
                    {
                        continue;
                    }
                    ref SampanRuntimeSlot ss = ref _sampanSlots[rr.SourceIndex];
                    origin = new Vector3(ss.BobberWorldXZ.x, ss.WaterSurfaceY + 0.022f, ss.BobberWorldXZ.y);
                }
                else if (rr.SourceKind == 1 && rr.SourceIndex < _totalOtterCount)
                {
                    Vector3 oPos = _otterSlots[rr.SourceIndex].CurrentPosWS;
                    origin = new Vector3(oPos.x, _otterSlots[rr.SourceIndex].WaterSurfaceY + 0.022f, oPos.z);
                    if (!IsPointVisibleInRange(origin, rr.MaxRadius * 2.5f + 2.0f))
                    {
                        continue;
                    }
                }

                float t01 = Mathf.Repeat(_swimClockSec * rr.Speed + rr.PhaseOffset, 1.0f);
                float radius = Mathf.Lerp(rr.MinRadius, rr.MaxRadius, t01);

                int ripWrite = _visibleRippleCount++;
                _rippleMatrices[ripWrite] = Matrix4x4.TRS(origin, Quaternion.identity, new Vector3(radius, 1.0f, radius));

                float alpha = Mathf.Sin(t01 * Mathf.PI) * (1.0f - t01 * 0.55f) * dayFade * (rr.SourceKind == 0 ? 0.92f : 0.62f);
                _rippleColors[ripWrite] = new Vector4(alpha, alpha * 1.04f, alpha * 1.02f, 1.0f);
            }
        }

        private void SubmitInstancedBatches()
        {
            float dayFactor = ResolveDayFactor();

            // 1. Terrace Ponds (Existing 4 garden/stream ponds — only submit visible ponds!)
            if (!_cullingActive || _anyPondVisible)
            {
                if (dayFactor > 0.14f && _visibleKoiShadowCount > 0 && koiShadowMaterial != null)
                {
                    float shadowStrength = 0.52f * Mathf.Clamp01((dayFactor - 0.14f) / 0.55f);
                    Color filterTint = Color.Lerp(Color.white, new Color(0.42f, 0.64f, 0.70f, 1.0f), shadowStrength);
                    _shadowPropBlock.SetColor(IdBaseColor, filterTint);

                    DrawInstancedSafe(_shadowAntMesh, koiShadowMaterial, _shadowAntMatrices, _visibleKoiShadowCount, _shadowPropBlock);
                }

                if (_activeEelgrassCount > 0 && eelgrassInstancedMaterial != null)
                {
                    DrawInstancedSafe(_eelgrassClusterMesh, eelgrassInstancedMaterial, _eelgrassMatrices, _activeEelgrassCount, null);
                }

                if (koiInstancedMaterial != null)
                {
                    for (int sp = 0; sp < SpeciesCount; sp++)
                    {
                        int count = _speciesActiveCounts[sp];
                        if (count <= 0) continue;
                        DrawInstancedSafe(_koiAntMeshes[sp], koiInstancedMaterial, _koiAntMatrices[sp], count, null);
                    }
                }

                if (dayFactor > 0.16f && _visibleCausticCount > 0 && causticInstancedMaterial != null)
                {
                    float glow = 0.36f * Mathf.Clamp01((dayFactor - 0.16f) / 0.55f);
                    _causticPropBlock.SetColor(IdBaseColor, new Color(glow, glow * 1.04f, glow * 1.03f, 1.0f));
                    DrawInstancedSafe(_yCausticRibbonMesh, causticInstancedMaterial, _causticMatrices, _visibleCausticCount, _causticPropBlock);
                }
            }

            // 2. Slackwater Underwater Shoal Fauna & Flora (Queues 2980..2986, beneath Queue 2990 water!)
            if (!_cullingActive || _anyShoalVisible)
            {
                if (_visibleRayCount > 0 && _rayShadowMat != null)
                {
                    DrawInstancedSafe(_rayBodyMesh, _rayShadowMat, _rayBodyMatrices, _visibleRayCount, null);
                    DrawInstancedSafe(_rayTailMesh, _rayShadowMat, _rayTailMatrices, _visibleRayCount, null);
                }

                if (dayFactor > 0.14f && _visibleShoalCarpShadowCount > 0 && _shoalCarpShadowMat != null)
                {
                    float shStr = 0.48f * Mathf.Clamp01((dayFactor - 0.14f) / 0.55f);
                    _shadowPropBlock.SetColor(IdBaseColor, Color.Lerp(Color.white, new Color(0.42f, 0.64f, 0.70f, 1.0f), shStr));
                    DrawInstancedSafe(_shadowAntMesh, _shoalCarpShadowMat, _shoalCarpShAntMatrices, _visibleShoalCarpShadowCount, _shadowPropBlock);
                }

                if (_activeShoalKelpCount > 0 && _shoalKelpMat != null)
                {
                    DrawInstancedSafe(_shoalKelpMesh, _shoalKelpMat, _shoalKelpMatrices, _activeShoalKelpCount, null);
                }

                if (_shoalCarpMat != null)
                {
                    for (int sp = 0; sp < SpeciesCount; sp++)
                    {
                        int count = _shoalCarpSpeciesCounts[sp];
                        if (count <= 0) continue;
                        DrawInstancedSafe(_koiAntMeshes[sp], _shoalCarpMat, _shoalCarpAntMatrices[sp], count, null);
                    }
                }

                // 3. Slackwater Water Surface & Floating Ecology (Queues 2995..2998, above Queue 2990 water!)
                if (_visibleOtterCount > 0 && _otterMat != null)
                {
                    DrawInstancedSafe(_riverOtterMesh, _otterMat, _otterMatrices, _visibleOtterCount, null);
                }

                if (_visibleFoamCollarCount > 0 && _foamCollarMat != null)
                {
                    DrawInstancedSafe(_foamCollarMesh, _foamCollarMat, _foamCollarMatrices, _visibleFoamCollarCount, null);
                }

                if (_lilyLotusMat != null)
                {
                    if (_visibleLilyPadCount > 0) DrawInstancedSafe(_lilyPadMesh, _lilyLotusMat, _lilyPadMatrices, _visibleLilyPadCount, null);
                    if (_visibleLotusPinkCount > 0) DrawInstancedSafe(_lotusPinkMesh, _lilyLotusMat, _lotusPinkMatrices, _visibleLotusPinkCount, null);
                    if (_visibleLotusCreamCount > 0) DrawInstancedSafe(_lotusCreamMesh, _lilyLotusMat, _lotusCreamMatrices, _visibleLotusCreamCount, null);
                }

                if (_visibleReedCount > 0 && _surfacePropsInstancedMat != null)
                {
                    DrawInstancedSafe(_emergentReedMesh, _surfacePropsInstancedMat, _reedMatrices, _visibleReedCount, null);
                }
            }

            if (_surfaceRippleWakeMat != null)
            {
                if (_visibleSampanWakeCount > 0)
                {
                    DrawInstancedSafe(_curvedCArcWakeMesh, _surfaceRippleWakeMat, _sampanWakeMatrices, _visibleSampanWakeCount, null);
                }
                if (_visibleRippleCount > 0)
                {
                    _ripplePropBlock.SetVectorArray(IdBaseColor, _rippleColors);
                    DrawInstancedSafe(_rippleRingMesh, _surfaceRippleWakeMat, _rippleMatrices, _visibleRippleCount, _ripplePropBlock);
                }
            }
        }

        private static Mesh CombineFishSegmentsToSingleMesh(Mesh ant, Mesh mid, Mesh tail, string meshName)
        {
            CombineInstance[] combine = new CombineInstance[3];
            combine[0] = new CombineInstance { mesh = ant, transform = Matrix4x4.identity };
            combine[1] = new CombineInstance { mesh = mid, transform = Matrix4x4.Translate(new Vector3(0f, 0f, -0.05f)) };
            combine[2] = new CombineInstance { mesh = tail, transform = Matrix4x4.Translate(new Vector3(0f, 0f, -0.22f)) };
            Mesh merged = new Mesh { name = meshName };
            merged.CombineMeshes(combine, mergeSubMeshes: true, useMatrices: true);
            merged.RecalculateBounds();
            merged.UploadMeshData(markNoLongerReadable: false);
            return merged;
        }

        private static void DestroyImmediateMesh(Mesh m)
        {
            if (m == null) return;
            if (Application.isPlaying) Destroy(m);
            else DestroyImmediate(m);
        }

        private static readonly Bounds DefaultPondInstancedBounds =
            new Bounds(new Vector3(0f, 70f, 0f), new Vector3(1600f, 260f, 1400f));

        private static void DrawInstancedSafe(
            Mesh mesh,
            Material mat,
            Matrix4x4[] matrices,
            int count,
            MaterialPropertyBlock propBlock)
        {
            if (mesh == null || mat == null || matrices == null || count <= 0) return;
            int drawCount = Mathf.Min(count, Mathf.Min(1023, matrices.Length));
            RenderParams rp = new RenderParams(mat)
            {
                matProps = propBlock,
                shadowCastingMode = ShadowCastingMode.Off,
                receiveShadows = false,
                layer = 0,
                lightProbeUsage = LightProbeUsage.Off,
                reflectionProbeUsage = ReflectionProbeUsage.Off,
                worldBounds = DefaultPondInstancedBounds
            };
            Graphics.RenderMeshInstanced(in rp, mesh, 0, matrices, drawCount);
        }

        #region Slackwater Procedural Mesh Synthesis

        private Vector2 FindVerifiedShoalPoint(
            in ShoalRuntimeData sr,
            float preferredAngleRad,
            float minRadiusFrac,
            float maxRadiusFrac,
            float minWaterDepthM,
            float maxWaterDepthM,
            int seedIdx,
            out float outTerrY)
        {
            float baseFrac = Mathf.Lerp(minRadiusFrac, maxRadiusFrac, Hash11(seedIdx * 17.3f + 3.1f));
            Vector2 bestXZ = ShoalLocalToWorldXZ(in sr, Mathf.Cos(preferredAngleRad) * sr.RadiusM * baseFrac, Mathf.Sin(preferredAngleRad) * sr.RadiusM * baseFrac);
            outTerrY = _heightSampler != null
                ? _heightSampler.SampleTerrainHeight(bestXZ.x, bestXZ.y)
                : (sr.WaterSurfaceY - 1.5f);

            if (_heightSampler == null)
            {
                return bestXZ;
            }

            float bestScore = float.MaxValue;
            const int attempts = 16;
            for (int a = 0; a < attempts; a++)
            {
                float ang = preferredAngleRad + (a == 0 ? 0f : (a % 2 == 1 ? 1f : -1f) * ((a + 1) / 2) * 0.42f);
                float rFrac = Mathf.Lerp(minRadiusFrac, maxRadiusFrac, Hash11(seedIdx * 19.7f + a * 7.3f));
                Vector2 cand = ShoalLocalToWorldXZ(in sr, Mathf.Cos(ang) * sr.RadiusM * rFrac, Mathf.Sin(ang) * sr.RadiusM * rFrac);
                float ty = _heightSampler.SampleTerrainHeight(cand.x, cand.y);
                float depth = sr.WaterSurfaceY - ty;

                if (depth >= minWaterDepthM && depth <= maxWaterDepthM)
                {
                    outTerrY = ty;
                    return cand;
                }

                float penalty = depth < minWaterDepthM
                    ? (minWaterDepthM - depth) * 10.0f
                    : (depth - maxWaterDepthM);
                if (penalty < bestScore)
                {
                    bestScore = penalty;
                    bestXZ = cand;
                    outTerrY = ty;
                }
            }
            return bestXZ;
        }

        private Mesh BuildSlackwaterBouldersMesh(int bouldersPerShoal, VividPondsPaletteJson pal, List<FoamCollarSlot> outCollars)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 stoneWarm = GhibliMeshBuilder.Hex(pal.mossyBoulderWarmHex);
            Color32 stoneMid = GhibliMeshBuilder.Hex(pal.mossyBoulderStoneHex);
            Color32 mossCap = GhibliMeshBuilder.Hex(pal.mossyBoulderCapHex);
            Color32 deepJadeTint = GhibliMeshBuilder.Hex(pal.slackwaterDeepJadeHex);
            Color32 deepSkirt = GhibliMeshBuilder.Hex(pal.celRimShadowTealHex);

            for (int s = 0; s < _shoalRuntimes.Length; s++)
            {
                ref ShoalRuntimeData sr = ref _shoalRuntimes[s];
                for (int k = 0; k < bouldersPerShoal; k++)
                {
                    bool emerging = (k % 3) == 0;
                    float prefAng = k * 2.39996f + sr.SeedPhase * 0.7f;
                    Vector2 wxz = FindVerifiedShoalPoint(
                        in sr,
                        prefAng,
                        emerging ? 0.24f : 0.14f,
                        0.84f,
                        emerging ? 0.20f : 0.40f,
                        emerging ? 2.4f : 4.2f,
                        s * 50 + k,
                        out float terrY);

                    float waterDepth = sr.WaterSurfaceY - terrY;
                    if (waterDepth < 0.18f) continue;

                    float seed = s * 41.9f + k * 13.7f;
                    float radX = (emerging ? 0.78f : 0.62f) + Hash11(seed + 1.1f) * 0.68f;
                    float radZ = radX * (0.76f + Hash11(seed + 2.3f) * 0.34f);

                    float topY;
                    if (emerging)
                    {
                        topY = sr.WaterSurfaceY + 0.16f + Hash11(seed + 3.7f) * 0.36f;
                        outCollars.Add(new FoamCollarSlot
                        {
                            CenterWS = new Vector3(wxz.x, sr.WaterSurfaceY + 0.025f, wxz.y),
                            Radius = Mathf.Max(radX, radZ) * 1.06f,
                            Phase = Hash11(seed + 4.9f) * Mathf.PI * 2.0f,
                            BaseYawDeg = Hash11(seed + 5.3f) * 360f
                        });
                    }
                    else
                    {
                        float subDepth = 0.26f + Hash11(seed + 3.7f) * 1.08f;
                        topY = Mathf.Max(terrY + 0.38f, sr.WaterSurfaceY - subDepth);
                    }

                    float skirtBottomY = Mathf.Min(terrY - 0.35f, sr.WaterSurfaceY - Mathf.Max(1.45f, waterDepth + 0.25f));
                    float radY = Mathf.Max(0.45f, (topY - Mathf.Max(terrY - 0.1f, sr.WaterSurfaceY - 1.85f)) * 0.72f);
                    Vector3 center = new Vector3(wxz.x, topY - radY, wxz.y);
                    Quaternion rot = Quaternion.Euler(0f, Hash11(seed + 6.1f) * 360f, 0f);

                    Color32 upperCol = emerging
                        ? Color32.Lerp(stoneWarm, mossCap, 0.42f)
                        : Color32.Lerp(stoneMid, deepJadeTint, 0.38f);
                    Color32 midCol = Color32.Lerp(stoneMid, deepJadeTint, emerging ? 0.45f : 0.62f);
                    Color32 botCol = Color32.Lerp(deepJadeTint, deepSkirt, 0.55f);

                    b.AddStratifiedKarstBoulderLobe(
                        center,
                        center,
                        new Vector3(radX, radY, radZ),
                        skirtBottomY,
                        rings: 5,
                        sectors: 9,
                        upperCol,
                        midCol,
                        botCol,
                        seed,
                        rot);
                }
            }

            return b.ToMesh("Slackwater_SubmergedBoulders_Mesh");
        }

        private static Mesh BuildSlackwaterKelpClusterMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colBase = GhibliMeshBuilder.Hex("#367d52");
            Color32 colMid = GhibliMeshBuilder.Hex(pal.eelgrassRibbonHex);
            Color32 colTip = GhibliMeshBuilder.Hex(pal.eelgrassTipHex);
            const int blades = 5;
            const int segs = 6;

            for (int bl = 0; bl < blades; bl++)
            {
                float yaw = bl * 72f + (bl % 2) * 18f;
                Quaternion rot = Quaternion.Euler(0f, yaw, 0f);
                float hBlade = 0.68f + (bl % 3) * 0.14f;
                float curlOut = 0.16f + (bl % 2) * 0.09f;
                float phase = bl * 0.23f;

                for (int s = 0; s < segs; s++)
                {
                    float v0 = s / (float)segs;
                    float v1 = (s + 1) / (float)segs;
                    float hw0 = 0.044f * (1.0f - v0 * 0.72f);
                    float hw1 = 0.044f * (1.0f - v1 * 0.72f);

                    float wave0 = Mathf.Sin(v0 * Mathf.PI * 1.6f + phase) * 0.045f * v0;
                    float wave1 = Mathf.Sin(v1 * Mathf.PI * 1.6f + phase) * 0.045f * v1;
                    Vector3 c0 = rot * new Vector3(wave0, v0 * hBlade, v0 * v0 * curlOut);
                    Vector3 c1 = rot * new Vector3(wave1, v1 * hBlade, v1 * v1 * curlOut);
                    Vector3 side = rot * Vector3.right;

                    Color32 col0 = v0 < 0.5f
                        ? Color32.Lerp(colBase, colMid, v0 * 2f)
                        : Color32.Lerp(colMid, colTip, (v0 - 0.5f) * 2f);
                    Color32 col1 = v1 < 0.5f
                        ? Color32.Lerp(colBase, colMid, v1 * 2f)
                        : Color32.Lerp(colMid, colTip, (v1 - 0.5f) * 2f);

                    b.AddRibbonQuad(
                        c0 - side * hw0,
                        c0 + side * hw0,
                        c1 + side * hw1,
                        c1 - side * hw1,
                        col0, col0, col1, col1,
                        new Vector2(v0, phase),
                        new Vector2(v0, phase),
                        new Vector2(v1, phase),
                        new Vector2(v1, phase),
                        rot * Vector3.up);
                }
            }

            return b.ToMesh("Slackwater_KelpCluster_Mesh");
        }

        private static Mesh BuildOchreEmergentReedClusterMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 reedRoot = GhibliMeshBuilder.Hex("#64693d");
            Color32 reedOchre = GhibliMeshBuilder.Hex("#c49f54");
            Color32 reedTip = GhibliMeshBuilder.Hex("#e0c47a");
            Color32 cattailDark = GhibliMeshBuilder.Hex("#5c3a24");

            for (int r = 0; r < 5; r++)
            {
                float ang = r * 1.2566f + 0.3f;
                float offR = 0.04f + (r % 2) * 0.04f;
                Vector3 basePos = new Vector3(Mathf.Cos(ang) * offR, 0f, Mathf.Sin(ang) * offR);
                float h = 0.92f + (r % 3) * 0.24f;
                Quaternion tilt = Quaternion.Euler((r % 2 == 0 ? 5f : -4f), ang * Mathf.Rad2Deg, 4f);

                Vector3 mid = basePos + tilt * new Vector3(0f, h * 0.52f, 0.03f);
                Vector3 top = basePos + tilt * new Vector3(0f, h, 0.08f);

                b.AddTubeAlongPolyline(new[] { basePos, mid, top }, 0.022f, 0.011f, 5, reedRoot, reedOchre, capEnds: true, uvMeta: SmoothUv);
                if (r % 2 == 0)
                {
                    Vector3 catStart = Vector3.Lerp(mid, top, 0.52f);
                    Vector3 catEnd = Vector3.Lerp(mid, top, 0.86f);
                    b.AddTubeAlongPolyline(new[] { catStart, catEnd }, 0.028f, 0.024f, 6, cattailDark, cattailDark, capEnds: true, uvMeta: SmoothUv);
                }
                else
                {
                    b.AddCylinderY(top, 0.09f, 0.012f, 0.002f, 4, reedTip, tilt, uvMeta: SmoothUv);
                }
            }

            return b.ToMesh("Slackwater_OchreReeds_Mesh");
        }

        private static Mesh BuildVNotchedLilyPadMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 padCenter = GhibliMeshBuilder.Hex("#509a3c");
            Color32 padBody = GhibliMeshBuilder.Hex("#79cc44");
            Color32 padRim = GhibliMeshBuilder.Hex("#a2e864");

            const int sectors = 14;
            const float notchHalfRad = 0.34f; // ~39 deg crisp V-notch
            float startAng = notchHalfRad;
            float endAng = Mathf.PI * 2.0f - notchHalfRad;
            Vector3 c = new Vector3(0f, 0.0f, 0f);

            for (int i = 0; i < sectors; i++)
            {
                float a0 = Mathf.Lerp(startAng, endAng, i / (float)sectors);
                float a1 = Mathf.Lerp(startAng, endAng, (i + 1) / (float)sectors);
                float rMid0 = 0.55f + 0.03f * Mathf.Sin(a0 * 3f);
                float rMid1 = 0.55f + 0.03f * Mathf.Sin(a1 * 3f);
                float rOut0 = 1.0f + 0.04f * Mathf.Sin(a0 * 5f);
                float rOut1 = 1.0f + 0.04f * Mathf.Sin(a1 * 5f);

                Vector3 m0 = new Vector3(Mathf.Cos(a0) * rMid0, 0.002f, Mathf.Sin(a0) * rMid0);
                Vector3 m1 = new Vector3(Mathf.Cos(a1) * rMid1, 0.002f, Mathf.Sin(a1) * rMid1);
                Vector3 o0 = new Vector3(Mathf.Cos(a0) * rOut0, 0.015f, Mathf.Sin(a0) * rOut0);
                Vector3 o1 = new Vector3(Mathf.Cos(a1) * rOut1, 0.015f, Mathf.Sin(a1) * rOut1);

                b.AddShadedTri(c, m1, m0, padCenter, padBody, padBody, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
                b.AddRibbonQuad(m0, m1, o1, o0, padBody, padBody, padRim, padRim, SmoothUv, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            }

            return b.ToMesh("Slackwater_VNotchedLilyPad_Mesh");
        }

        private static Mesh BuildLotusBloomMesh(string outerPetalHex, string innerPetalHex)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colOuter = GhibliMeshBuilder.Hex(outerPetalHex);
            Color32 colInner = GhibliMeshBuilder.Hex(innerPetalHex);
            Color32 colStamen = GhibliMeshBuilder.Hex("#f5c542");

            // Golden receptacle center
            b.AddCylinderY(Vector3.zero, 0.14f, 0.08f, 0.11f, 7, colStamen, uvMeta: SmoothUv);

            // Outer flared ring of 8 pointed lotus petals
            for (int i = 0; i < 8; i++)
            {
                float yaw = i * 45f;
                Quaternion q = Quaternion.Euler(0f, yaw, 0f);
                Vector3 p0 = q * new Vector3(-0.07f, 0.02f, 0.06f);
                Vector3 p1 = q * new Vector3(0.07f, 0.02f, 0.06f);
                Vector3 p2 = q * new Vector3(0.11f, 0.14f, 0.24f);
                Vector3 p3 = q * new Vector3(-0.11f, 0.14f, 0.24f);
                Vector3 tip = q * new Vector3(0f, 0.22f, 0.36f);
                Vector3 n = (q * new Vector3(0f, 0.85f, -0.52f)).normalized;

                b.AddRibbonQuad(p0, p1, p2, p3, colOuter, colOuter, colOuter, colOuter, SmoothUv, SmoothUv, SmoothUv, SmoothUv, n);
                b.AddShadedTri(p3, p2, tip, colOuter, colOuter, colInner, SmoothUv, SmoothUv, SmoothUv, n);
                b.AddRibbonQuad(p1, p0, p3, p2, colOuter, colOuter, colOuter, colOuter, SmoothUv, SmoothUv, SmoothUv, SmoothUv, -n);
                b.AddShadedTri(p2, p3, tip, colOuter, colOuter, colInner, SmoothUv, SmoothUv, SmoothUv, -n);
            }

            // Inner upright ring of 6 cupped petals
            for (int i = 0; i < 6; i++)
            {
                float yaw = i * 60f + 22f;
                Quaternion q = Quaternion.Euler(0f, yaw, 0f);
                Vector3 p0 = q * new Vector3(-0.05f, 0.06f, 0.05f);
                Vector3 p1 = q * new Vector3(0.05f, 0.06f, 0.05f);
                Vector3 p2 = q * new Vector3(0.08f, 0.22f, 0.15f);
                Vector3 p3 = q * new Vector3(-0.08f, 0.22f, 0.15f);
                Vector3 tip = q * new Vector3(0f, 0.32f, 0.21f);
                Vector3 n = (q * new Vector3(0f, 0.65f, -0.76f)).normalized;

                b.AddRibbonQuad(p0, p1, p2, p3, colInner, colInner, colInner, colInner, SmoothUv, SmoothUv, SmoothUv, SmoothUv, n);
                b.AddShadedTri(p3, p2, tip, colInner, colInner, colInner, SmoothUv, SmoothUv, SmoothUv, n);
                b.AddRibbonQuad(p1, p0, p3, p2, colInner, colInner, colInner, colInner, SmoothUv, SmoothUv, SmoothUv, SmoothUv, -n);
                b.AddShadedTri(p2, p3, tip, colInner, colInner, colInner, SmoothUv, SmoothUv, SmoothUv, -n);
            }

            return b.ToMesh("Slackwater_LotusBloom_Mesh");
        }

        private static void BuildDeepSpottedRayMeshes(VividPondsPaletteJson pal, out Mesh outBodyMesh, out Mesh outTailMesh)
        {
            Color32 darkBody = GhibliMeshBuilder.Hex(pal.slackwaterRayShadowHex);
            Color32 slateRim = GhibliMeshBuilder.Hex("#285260");
            Color32 spotAqua = GhibliMeshBuilder.Hex("#a6e2ee");
            Color32 spotBright = GhibliMeshBuilder.Hex("#c6f2f8");

            // 1. Broad Diamond/Manta Pectoral Disc (ref_water_closeup2.jpg)
            GhibliMeshBuilder bBody = new GhibliMeshBuilder();
            Vector3 nose = new Vector3(0f, 0.02f, 1.05f);
            Vector3 lw1 = new Vector3(-0.72f, 0.04f, 0.42f);
            Vector3 rw1 = new Vector3(0.72f, 0.04f, 0.42f);
            Vector3 lw2 = new Vector3(-1.32f, -0.02f, -0.18f);
            Vector3 rw2 = new Vector3(1.32f, -0.02f, -0.18f);
            Vector3 lw3 = new Vector3(-0.62f, 0.01f, -0.68f);
            Vector3 rw3 = new Vector3(0.62f, 0.01f, -0.68f);
            Vector3 pelvis = new Vector3(0f, 0.03f, -0.82f);
            Vector3 spineTop = new Vector3(0f, 0.14f, 0.10f);
            Vector3 spineBelly = new Vector3(0f, -0.08f, 0.10f);

            // Dorsal wing facets (sloping softly down to slate edges)
            bBody.AddShadedTri(nose, lw1, spineTop, slateRim, slateRim, darkBody, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            bBody.AddShadedTri(nose, spineTop, rw1, slateRim, darkBody, slateRim, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            bBody.AddShadedTri(lw1, lw2, spineTop, slateRim, slateRim, darkBody, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            bBody.AddShadedTri(rw1, spineTop, rw2, slateRim, darkBody, slateRim, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            bBody.AddShadedTri(lw2, lw3, spineTop, slateRim, slateRim, darkBody, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            bBody.AddShadedTri(rw2, spineTop, rw3, slateRim, darkBody, slateRim, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            bBody.AddShadedTri(lw3, pelvis, spineTop, slateRim, darkBody, darkBody, SmoothUv, SmoothUv, SmoothUv, Vector3.up);
            bBody.AddShadedTri(pelvis, rw3, spineTop, darkBody, slateRim, darkBody, SmoothUv, SmoothUv, SmoothUv, Vector3.up);

            // Ventral underside
            bBody.AddTri(nose, spineBelly, lw1, darkBody, Vector3.down, SmoothUv);
            bBody.AddTri(nose, rw1, spineBelly, darkBody, Vector3.down, SmoothUv);
            bBody.AddTri(lw1, spineBelly, lw2, darkBody, Vector3.down, SmoothUv);
            bBody.AddTri(rw1, rw2, spineBelly, darkBody, Vector3.down, SmoothUv);
            bBody.AddTri(lw2, spineBelly, lw3, darkBody, Vector3.down, SmoothUv);
            bBody.AddTri(rw2, rw3, spineBelly, darkBody, Vector3.down, SmoothUv);
            bBody.AddTri(lw3, spineBelly, pelvis, darkBody, Vector3.down, SmoothUv);
            bBody.AddTri(pelvis, spineBelly, rw3, darkBody, Vector3.down, SmoothUv);

            // Signature crisp pale-aqua dorsal spots (ref_water_closeup2.jpg)
            (float x, float z, float r)[] spots =
            {
                ( 0.00f,  0.52f, 0.085f),
                (-0.26f,  0.46f, 0.075f), ( 0.26f,  0.46f, 0.075f),
                (-0.52f,  0.14f, 0.095f), ( 0.52f,  0.14f, 0.095f),
                (-0.18f,  0.16f, 0.090f), ( 0.18f,  0.16f, 0.090f),
                (-0.88f, -0.08f, 0.085f), ( 0.88f, -0.08f, 0.085f),
                (-0.42f, -0.22f, 0.105f), ( 0.42f, -0.22f, 0.105f),
                ( 0.00f, -0.18f, 0.095f),
                (-0.24f, -0.46f, 0.080f), ( 0.24f, -0.46f, 0.080f),
                (-0.62f, -0.38f, 0.072f), ( 0.62f, -0.38f, 0.072f)
            };
            for (int i = 0; i < spots.Length; i++)
            {
                var sp = spots[i];
                float surfY = Mathf.Lerp(0.145f, 0.025f, Mathf.Clamp01(Mathf.Abs(sp.x) / 1.15f + Mathf.Abs(sp.z - 0.10f) * 0.45f));
                Color32 sCol = (i % 3 == 0) ? spotBright : spotAqua;
                bBody.AddGouacheSphere(new Vector3(sp.x, surfY, sp.z), new Vector3(sp.r, 0.024f, sp.r * 0.9f), 3, 6, sCol, sCol, uvMeta: SmoothUv);
            }

            outBodyMesh = bBody.ToMesh("Slackwater_DeepSpottedRayBody_Mesh");

            // 2. Long Tapering Whip Tail
            GhibliMeshBuilder bTail = new GhibliMeshBuilder();
            bTail.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0f, 0.03f, 0.04f),
                    new Vector3(0f, 0.01f, -0.55f),
                    new Vector3(0f, -0.01f, -1.15f),
                    new Vector3(0f, -0.02f, -1.68f)
                },
                0.068f, 0.010f, 6, darkBody, slateRim, capEnds: true, uvMeta: SmoothUv);
            outTailMesh = bTail.ToMesh("Slackwater_DeepSpottedRayTail_Mesh");
        }

        private static Mesh BuildBackFloatingOtterMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 peltBrown = GhibliMeshBuilder.Hex(pal.slackwaterOtterPeltHex);
            Color32 bellyCream = GhibliMeshBuilder.Hex("#b89874");
            Color32 snoutCream = GhibliMeshBuilder.Hex("#d4ba96");
            Color32 darkNoseEye = GhibliMeshBuilder.Hex("#1b1512");

            // Torso floating supine (+Y belly, -Y back)
            b.AddGouacheSphere(new Vector3(0f, 0.01f, 0.0f), new Vector3(0.16f, 0.11f, 0.34f), 6, 10, peltBrown, bellyCream, uvMeta: SmoothUv);
            // Chest & head tilted lightly upward (+Y)
            b.AddGouacheSphere(new Vector3(0f, 0.09f, 0.34f), new Vector3(0.135f, 0.115f, 0.145f), 5, 8, peltBrown, snoutCream, uvMeta: SmoothUv);
            // Snout, dark button nose & eyes
            b.AddGouacheSphere(new Vector3(0f, 0.16f, 0.42f), new Vector3(0.068f, 0.045f, 0.055f), 4, 6, snoutCream, snoutCream, uvMeta: SmoothUv);
            b.AddGouacheSphere(new Vector3(0f, 0.19f, 0.45f), new Vector3(0.025f, 0.020f, 0.022f), 3, 5, darkNoseEye, darkNoseEye, uvMeta: SmoothUv);
            b.AddGouacheSphere(new Vector3(-0.055f, 0.175f, 0.39f), new Vector3(0.018f, 0.018f, 0.018f), 3, 5, darkNoseEye, darkNoseEye, uvMeta: SmoothUv);
            b.AddGouacheSphere(new Vector3(0.055f, 0.175f, 0.39f), new Vector3(0.018f, 0.018f, 0.018f), 3, 5, darkNoseEye, darkNoseEye, uvMeta: SmoothUv);

            // Rounded ears
            b.AddGouacheSphere(new Vector3(-0.10f, 0.10f, 0.30f), new Vector3(0.030f, 0.030f, 0.024f), 3, 5, peltBrown, peltBrown, uvMeta: SmoothUv);
            b.AddGouacheSphere(new Vector3(0.10f, 0.10f, 0.30f), new Vector3(0.030f, 0.030f, 0.024f), 3, 5, peltBrown, peltBrown, uvMeta: SmoothUv);

            // Cute front paws tucked on chest + rear flippers paddling
            b.AddGouacheSphere(new Vector3(-0.09f, 0.13f, 0.14f), new Vector3(0.042f, 0.035f, 0.068f), 4, 6, peltBrown, peltBrown, Quaternion.Euler(15f, 18f, 0f), uvMeta: SmoothUv);
            b.AddGouacheSphere(new Vector3(0.09f, 0.13f, 0.14f), new Vector3(0.042f, 0.035f, 0.068f), 4, 6, peltBrown, peltBrown, Quaternion.Euler(15f, -18f, 0f), uvMeta: SmoothUv);
            b.AddGouacheSphere(new Vector3(-0.12f, 0.03f, -0.32f), new Vector3(0.052f, 0.028f, 0.11f), 4, 6, peltBrown, peltBrown, Quaternion.Euler(0f, -22f, 0f), uvMeta: SmoothUv);
            b.AddGouacheSphere(new Vector3(0.12f, 0.03f, -0.32f), new Vector3(0.052f, 0.028f, 0.11f), 4, 6, peltBrown, peltBrown, Quaternion.Euler(0f, 22f, 0f), uvMeta: SmoothUv);

            // Sleek tapering tail trailing smoothly backward into water
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0f, 0.00f, -0.28f),
                    new Vector3(0f, -0.03f, -0.52f),
                    new Vector3(0.04f, -0.05f, -0.76f)
                },
                0.065f, 0.018f, 6, peltBrown, peltBrown, capEnds: true, uvMeta: SmoothUv);

            return b.ToMesh("Slackwater_RiverOtter_Mesh");
        }

        private static Mesh BuildCelFoamCollarMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colCore = GhibliMeshBuilder.Hex("#ffffff");
            Color32 colAqua = GhibliMeshBuilder.Hex(pal.slackwaterHighlightRibbonHex);
            Color32 colFade = new Color32(0, 0, 0, 255);

            const int segs = 20;
            for (int i = 0; i < segs; i++)
            {
                float a0 = (i / (float)segs) * Mathf.PI * 2.0f;
                float a1 = ((i + 1) / (float)segs) * Mathf.PI * 2.0f;
                float wob0 = 1.0f + 0.09f * Mathf.Sin(a0 * 4.0f) + 0.05f * Mathf.Cos(a0 * 7.0f);
                float wob1 = 1.0f + 0.09f * Mathf.Sin(a1 * 4.0f) + 0.05f * Mathf.Cos(a1 * 7.0f);

                Vector3 d0 = new Vector3(Mathf.Cos(a0), 0f, Mathf.Sin(a0));
                Vector3 d1 = new Vector3(Mathf.Cos(a1), 0f, Mathf.Sin(a1));

                Vector3 r0A = d0 * (0.94f * wob0);
                Vector3 r1A = d1 * (0.94f * wob1);
                Vector3 r0B = d0 * (1.10f * wob0);
                Vector3 r1B = d1 * (1.10f * wob1);
                Vector3 r0C = d0 * (1.28f * wob0);
                Vector3 r1C = d1 * (1.28f * wob1);

                // Crisp white core band + aqua outer cel step
                b.AddRibbonQuad(r0A, r1A, r1B, r0B, colCore, colCore, colAqua, colAqua, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                b.AddRibbonQuad(r0B, r1B, r1C, r0C, colAqua, colAqua, colFade, colFade, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
            }

            return b.ToMesh("Slackwater_CelFoamCollar_Mesh");
        }

        private static Mesh BuildConcentricRippleRingMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colWhite = GhibliMeshBuilder.Hex("#ffffff");
            Color32 colAqua = GhibliMeshBuilder.Hex(pal.slackwaterHighlightRibbonHex);
            Color32 colFade = new Color32(0, 0, 0, 255);

            const int segs = 24;
            for (int i = 0; i < segs; i++)
            {
                float a0 = (i / (float)segs) * Mathf.PI * 2.0f;
                float a1 = ((i + 1) / (float)segs) * Mathf.PI * 2.0f;
                Vector3 d0 = new Vector3(Mathf.Cos(a0), 0f, Mathf.Sin(a0));
                Vector3 d1 = new Vector3(Mathf.Cos(a1), 0f, Mathf.Sin(a1));

                b.AddRibbonQuad(d0 * 0.90f, d1 * 0.90f, d1 * 0.98f, d0 * 0.98f, colFade, colFade, colWhite, colWhite, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                b.AddRibbonQuad(d0 * 0.98f, d1 * 0.98f, d1 * 1.07f, d0 * 1.07f, colWhite, colWhite, colAqua, colAqua, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                b.AddRibbonQuad(d0 * 1.07f, d1 * 1.07f, d1 * 1.14f, d0 * 1.14f, colAqua, colAqua, colFade, colFade, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
            }

            return b.ToMesh("Slackwater_ConcentricRippleRing_Mesh");
        }

        private static Mesh BuildMooredSampanCArcWakeMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colCore = GhibliMeshBuilder.Hex("#ffffff");
            Color32 colAqua = GhibliMeshBuilder.Hex(pal.slackwaterHighlightRibbonHex);
            Color32 colFade = new Color32(0, 0, 0, 255);

            // 2 concentric graceful C-arc ripples wrapping gently around moored sampan (ref_water_closeup1 & 2)
            for (int arc = 0; arc < 2; arc++)
            {
                float rLong = 2.65f + arc * 0.62f;
                float rBeam = 1.08f + arc * 0.36f;
                float halfW = arc == 0 ? 0.055f : 0.042f;
                Color32 arcCol = arc == 0 ? colCore : colAqua;
                const int segs = 18;

                for (int s = 0; s < segs; s++)
                {
                    float u0 = s / (float)segs;
                    float u1 = (s + 1) / (float)segs;
                    float a0 = Mathf.Lerp(-Mathf.PI * 0.78f, Mathf.PI * 0.78f, u0);
                    float a1 = Mathf.Lerp(-Mathf.PI * 0.78f, Mathf.PI * 0.78f, u1);
                    float f0 = Mathf.Sin(u0 * Mathf.PI);
                    float f1 = Mathf.Sin(u1 * Mathf.PI);

                    Color32 c0 = Color32.Lerp(colFade, arcCol, f0 * (arc == 0 ? 0.85f : 0.68f));
                    Color32 c1 = Color32.Lerp(colFade, arcCol, f1 * (arc == 0 ? 0.85f : 0.68f));

                    Vector3 p0 = new Vector3(Mathf.Sin(a0) * rBeam, 0f, -Mathf.Cos(a0) * rLong);
                    Vector3 p1 = new Vector3(Mathf.Sin(a1) * rBeam, 0f, -Mathf.Cos(a1) * rLong);
                    Vector3 n0 = new Vector3(Mathf.Sin(a0), 0f, -Mathf.Cos(a0)).normalized;
                    Vector3 n1 = new Vector3(Mathf.Sin(a1), 0f, -Mathf.Cos(a1)).normalized;

                    b.AddRibbonQuad(
                        p0 - n0 * halfW,
                        p0 + n0 * halfW,
                        p1 + n1 * halfW,
                        p1 - n1 * halfW,
                        c0, c0, c1, c1,
                        Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero,
                        Vector3.up);
                }
            }

            return b.ToMesh("Slackwater_MooredSampanCArcWake_Mesh");
        }

        private static Mesh BuildMooredSampanAndAnglerMesh(
            string shirtHex,
            Vector3 rodButtLocal,
            Vector3 rodTipLocal,
            Vector3 castDirLocalXZ,
            VividPondsPaletteJson pal,
            bool includeFallbackAngler = true)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            Color32 cedarLight = GhibliMeshBuilder.Hex("#c48f56");
            Color32 cedarWarm = GhibliMeshBuilder.Hex("#9c6838");
            Color32 hullDark = GhibliMeshBuilder.Hex("#5e3c22");
            Color32 gunwaleRed = GhibliMeshBuilder.Hex("#c9422e");
            Color32 creamTrim = GhibliMeshBuilder.Hex("#efe5d0");
            Color32 bambooGold = GhibliMeshBuilder.Hex("#cbb064");
            Color32 bambooNode = GhibliMeshBuilder.Hex("#5a4224");
            Color32 hatStraw = GhibliMeshBuilder.Hex("#dfc484");
            Color32 hatRim = GhibliMeshBuilder.Hex("#a68448");
            Color32 shirtCol = GhibliMeshBuilder.Hex(shirtHex);
            Color32 trouserCol = GhibliMeshBuilder.Hex("#263547");
            Color32 skinCol = GhibliMeshBuilder.Hex("#eab894");
            Color32 lanternAmber = GhibliMeshBuilder.Hex(pal.slackwaterTwilightLanternAmberHex, nightGlow: 246);
            Color32 ropeCol = GhibliMeshBuilder.Hex("#b59868");

            // 1. Cedar Wooden Boat Hull (~4.5m long x 1.54m beam, red gunwale trim matching ref_water_closeup1.jpg)
            (float z, float hbTop, float hbBot, float botY, float topY)[] hullStations =
            {
                (-2.15f, 0.44f, 0.30f, -0.06f, 0.46f),
                (-1.20f, 0.72f, 0.56f, -0.08f, 0.42f),
                ( 0.00f, 0.77f, 0.60f, -0.08f, 0.42f),
                ( 1.25f, 0.68f, 0.48f, -0.06f, 0.46f),
                ( 2.25f, 0.06f, 0.03f,  0.04f, 0.62f)
            };
            Vector3[][] rings = new Vector3[hullStations.Length][];
            Color32[] cols = new Color32[hullStations.Length];
            for (int i = 0; i < hullStations.Length; i++)
            {
                var st = hullStations[i];
                rings[i] = new[]
                {
                    new Vector3(-st.hbTop, st.topY, st.z),
                    new Vector3(-st.hbBot, st.botY, st.z),
                    new Vector3( 0f,       st.botY - 0.02f, st.z),
                    new Vector3( st.hbBot, st.botY, st.z),
                    new Vector3( st.hbTop, st.topY, st.z)
                };
                cols[i] = hullDark;
            }
            b.AddLoftedCrossSections(rings, cols, capStart: true, capEnd: true, uvMeta: SmoothUv);

            // Slatted cedar floor & 3 bench thwarts
            b.AddBox(new Vector3(0f, 0.14f, -0.10f), new Vector3(0.96f, 0.06f, 3.35f), cedarLight, uvMeta: SmoothUv);
            foreach (float tz in new[] { -1.35f, 0.10f, 1.30f })
            {
                float tw = Mathf.Abs(tz) > 1.0f ? 1.18f : 1.44f;
                b.AddBox(new Vector3(0f, 0.34f, tz), new Vector3(tw, 0.06f, 0.32f), cedarWarm, uvMeta: SmoothUv);
            }

            // Bold vermilion-red gunwale sheer rails + cream inner trim
            for (int side = -1; side <= 1; side += 2)
            {
                Vector3[] railPts =
                {
                    new Vector3(side * 0.44f, 0.47f, -2.15f),
                    new Vector3(side * 0.72f, 0.43f, -1.20f),
                    new Vector3(side * 0.77f, 0.43f,  0.00f),
                    new Vector3(side * 0.68f, 0.47f,  1.25f),
                    new Vector3(side * 0.06f, 0.62f,  2.25f)
                };
                b.AddTubeAlongPolyline(railPts, 0.055f, 0.048f, 6, gunwaleRed, gunwaleRed, capEnds: true, uvMeta: SmoothUv);
                for (int k = 0; k < railPts.Length; k++) railPts[k].y -= 0.055f;
                b.AddTubeAlongPolyline(railPts, 0.028f, 0.026f, 5, creamTrim, creamTrim, capEnds: true, uvMeta: SmoothUv);
            }

            // Resting wooden oar + coiled mooring rope + warm glowing bow lantern
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.32f, 0.48f, -1.55f), new Vector3(-0.66f, 0.46f, 0.85f) },
                0.024f, 0.020f, 5, cedarWarm, cedarLight, uvMeta: SmoothUv);
            b.AddBox(new Vector3(-0.70f, 0.46f, 1.05f), new Vector3(0.14f, 0.024f, 0.44f), cedarLight, Quaternion.Euler(0f, -8f, 0f), uvMeta: SmoothUv);
            b.AddTorusRing(new Vector3(0.22f, 0.22f, 1.55f), 0.16f, 0.030f, 8, 5, ropeCol, uvMeta: SmoothUv);
            b.AddCylinderY(new Vector3(0f, 0.56f, 1.88f), 0.16f, 0.065f, 0.072f, 7, lanternAmber, uvMeta: SmoothUv);
            b.AddCylinderY(new Vector3(0f, 0.72f, 1.88f), 0.05f, 0.105f, 0.02f, 7, hullDark, uvMeta: SmoothUv);

            // 2. Stylized Seated Conical-Hat (Nón Lá) Angler fallback (used only when VillagerHumanoid prefab is unassigned!)
            if (includeFallbackAngler)
            {
                Color32 hairCol = GhibliMeshBuilder.Hex("#201c19");
                Color32 eyeCol = GhibliMeshBuilder.Hex("#18161a");
                Color32 sashCol = GhibliMeshBuilder.Hex("#a83428");
                Color32 sandalCol = GhibliMeshBuilder.Hex("#543d29");

                Quaternion anglerRot = Quaternion.LookRotation(castDirLocalXZ, Vector3.up);
                Vector3 seatBase = new Vector3(0f, 0.37f, 0.10f);
                Vector3 P(float x, float y, float z) => seatBase + anglerRot * new Vector3(x, y, z);

                // Seated thighs, bent knees, shins & sandals resting cleanly on slatted cedar floor
                for (int side = -1; side <= 1; side += 2)
                {
                    float sx = side * 0.105f;
                    b.AddTubeAlongPolyline(
                        new[] { P(sx, 0.02f, 0.00f), P(sx * 1.05f, 0.03f, 0.27f), P(sx * 0.96f, -0.18f, 0.32f) },
                        0.068f, 0.048f, 7, trouserCol, trouserCol, capEnds: true, uvMeta: SmoothUv);
                    b.AddGouacheSphere(P(sx * 0.96f, -0.20f, 0.36f), new Vector3(0.048f, 0.030f, 0.088f), 4, 6, sandalCol, sandalCol, uvMeta: SmoothUv);
                }

                // Tapered Ghibli tunic torso + waist sash + collar + neck (zero rectangular box-man blocks!)
                b.AddCylinderY(P(0f, 0.01f, -0.01f), 0.18f, 0.175f, 0.145f, 10, shirtCol, anglerRot * Quaternion.Euler(8f, 0f, 0f), uvMeta: SmoothUv);
                b.AddCylinderY(P(0f, 0.17f, 0.01f), 0.29f, 0.142f, 0.165f, 10, shirtCol, anglerRot * Quaternion.Euler(11f, 0f, 0f), uvMeta: SmoothUv);
                b.AddTorusRing(P(0f, 0.16f, 0.00f), 0.146f, 0.024f, 10, 5, sashCol, anglerRot * Quaternion.Euler(10f, 0f, 0f), uvMeta: SmoothUv);
                b.AddGouacheSphere(P(0f, 0.44f, 0.05f), new Vector3(0.172f, 0.068f, 0.115f), 5, 8, shirtCol, shirtCol, uvMeta: SmoothUv);
                b.AddCylinderY(P(0f, 0.47f, 0.05f), 0.075f, 0.048f, 0.044f, 8, skinCol, anglerRot, uvMeta: SmoothUv);

                // Sculpted Ghibli head, swept dark hair cap, eyes & Nón lá conical hat with crimson chin-ribbon
                b.AddGouacheSphere(P(0f, 0.60f, 0.06f), new Vector3(0.104f, 0.116f, 0.108f), 6, 10, skinCol, skinCol, uvMeta: SmoothUv);
                b.AddGouacheSphere(P(0f, 0.635f, 0.032f), new Vector3(0.108f, 0.098f, 0.112f), 5, 9, hairCol, hairCol, uvMeta: SmoothUv);
                b.AddGouacheSphere(P(-0.036f, 0.602f, 0.156f), new Vector3(0.014f, 0.017f, 0.008f), 4, 5, eyeCol, eyeCol, uvMeta: SmoothUv);
                b.AddGouacheSphere(P( 0.036f, 0.602f, 0.156f), new Vector3(0.014f, 0.017f, 0.008f), 4, 5, eyeCol, eyeCol, uvMeta: SmoothUv);

                Quaternion hatRot = anglerRot * Quaternion.Euler(7f, 0f, 0f);
                b.AddCylinderY(P(0f, 0.655f, 0.055f), 0.25f, 0.37f, 0.018f, 14, hatStraw, hatRot, uvMeta: SmoothUv);
                b.AddTorusRing(P(0f, 0.655f, 0.055f), 0.37f, 0.015f, 14, 5, hatRim, hatRot, uvMeta: SmoothUv);
                b.AddTubeAlongPolyline(new[] { P(-0.105f, 0.63f, 0.06f), P(0f, 0.495f, 0.095f), P(0.105f, 0.63f, 0.06f) }, 0.008f, 0.008f, 4, sashCol, sashCol, capEnds: false, uvMeta: SmoothUv);

                // Rounded sleeved arms & hands gripping bamboo rod butt naturally
                Vector3 leftGrip = rodButtLocal;
                Vector3 rightGrip = rodButtLocal + castDirLocalXZ * 0.20f + new Vector3(0f, 0.065f, 0f);
                b.AddTubeAlongPolyline(new[] { P(-0.175f, 0.415f, 0.04f), P(-0.195f, 0.285f, 0.14f), leftGrip }, 0.050f, 0.036f, 7, shirtCol, shirtCol, capEnds: true, uvMeta: SmoothUv);
                b.AddTubeAlongPolyline(new[] { P( 0.175f, 0.415f, 0.04f), P( 0.195f, 0.295f, 0.18f), rightGrip }, 0.050f, 0.036f, 7, shirtCol, shirtCol, capEnds: true, uvMeta: SmoothUv);
                b.AddGouacheSphere(leftGrip, new Vector3(0.036f, 0.034f, 0.042f), 4, 6, skinCol, skinCol, uvMeta: SmoothUv);
                b.AddGouacheSphere(rightGrip, new Vector3(0.036f, 0.034f, 0.042f), 4, 6, skinCol, skinCol, uvMeta: SmoothUv);
            }

            // 3. Tapered Segmented Curved Bamboo Rod ending cleanly at rodTipLocal
            const int rodSegs = 7;
            Vector3[] rodSpine = new Vector3[rodSegs];
            for (int s = 0; s < rodSegs; s++)
            {
                float u = s / (float)(rodSegs - 1);
                Vector3 lin = Vector3.Lerp(rodButtLocal, rodTipLocal, u);
                lin.y += Mathf.Sin(u * Mathf.PI) * 0.28f; // Graceful natural bamboo flex arch!
                rodSpine[s] = lin;
            }
            b.AddTubeAlongPolyline(rodSpine, 0.022f, 0.0045f, 5, bambooGold, hatStraw, capEnds: true, uvMeta: SmoothUv);
            for (int n = 1; n < rodSegs - 1; n++)
            {
                float u = n / (float)(rodSegs - 1);
                float nodeR = Mathf.Lerp(0.022f, 0.006f, u) * 1.28f;
                b.AddGouacheSphere(rodSpine[n], new Vector3(nodeR, nodeR * 0.7f, nodeR), 3, 5, bambooNode, bambooNode, uvMeta: SmoothUv);
            }

            return b.ToMesh("Slackwater_MooredSampan_Mesh");
        }

        private static Mesh BuildUnitFishingLineMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 lineCol = GhibliMeshBuilder.Hex("#eaf4f2");
            b.AddCylinderY(Vector3.zero, 1.0f, 0.0045f, 0.0040f, 4, lineCol, Quaternion.Euler(90f, 0f, 0f), capTop: false, uvMeta: SmoothUv);
            return b.ToMesh("Slackwater_FishingLine_Mesh");
        }

        private static Mesh BuildRedWhiteBobberMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 ivory = GhibliMeshBuilder.Hex("#fcfbf7");
            Color32 crimson = GhibliMeshBuilder.Hex("#e03424");
            b.AddGouacheSphere(new Vector3(0f, -0.01f, 0f), new Vector3(0.056f, 0.068f, 0.056f), 5, 8, ivory, crimson, uvMeta: SmoothUv);
            b.AddCylinderY(new Vector3(0f, 0.045f, 0f), 0.085f, 0.010f, 0.006f, 5, ivory, uvMeta: SmoothUv);
            return b.ToMesh("Slackwater_Bobber_Mesh");
        }

        #endregion

        #region Procedural Kazuo Oga Terrace Pond Mesh Synthesis

        private Mesh BuildStaticPondBedsMesh(VividPondZoneJson[] ponds, VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            float[] uStopsLand = { 0f, 0.16f, 0.32f, 0.48f, 0.64f, 0.78f, 0.90f, 1.0f, 1.08f, 1.22f, 1.44f, 1.72f };
            const int angSegs = 40;
            bool isThreeRh = string.Equals(
                _manifest.coordinateSystem,
                "three_right_handed_y_up",
                StringComparison.OrdinalIgnoreCase);

            Color32 colWarmSand = GhibliMeshBuilder.Hex(pal.warmSandyBankHex);
            Color32 colDampShoreStone = GhibliMeshBuilder.Hex("#6f7366"); // wet slate-ochre shoreline cobble collar
            Color32 colMossBerm = GhibliMeshBuilder.Hex(pal.mossyBoulderCapHex);
            Color32 colSedgeMeadow = GhibliMeshBuilder.Hex("#58963c"); // lush Kazuo Oga sedge & meadow edge matching GhibliTerrain
            Color32 colSpringMeadow = GhibliMeshBuilder.Hex("#68b041"); // GhibliWindRisesSpringBody seamless grass blend

            for (int p = 0; p < ponds.Length; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                bool isTurquoise = pz.paletteType == "vivid_turquoise_koi_pond";

                Color32 colCore = GhibliMeshBuilder.Hex(isTurquoise ? pal.vividTurquoiseBedHex : pal.clearAquaSandBedHex);
                Color32 colHi = GhibliMeshBuilder.Hex(isTurquoise ? pal.vividTurquoiseHighlightHex : pal.clearAquaHighlightHex);
                Color32 colMid = GhibliMeshBuilder.Hex(isTurquoise ? pal.vividTurquoiseDeepMidHex : pal.clearAquaPebbleHex);
                Color32 colShadow = GhibliMeshBuilder.Hex(isTurquoise ? pal.celRimShadowTealHex : pal.celCanopyShadowIndigoHex);

                float[] uStops = uStopsLand;
                int rings = uStops.Length;
                Vector3[,] ringPts = new Vector3[rings, angSegs + 1];
                Color32[,] ringCols = new Color32[rings, angSegs + 1];
                float deepFloorY = pr.WaterSurfaceY - pr.ClearBedDepthM;
                float shadowAngUnity = isThreeRh ? -pz.celShadowAngleRad : pz.celShadowAngleRad;

                for (int ir = 0; ir < rings; ir++)
                {
                    float u = uStops[ir];
                    for (int ia = 0; ia <= angSegs; ia++)
                    {
                        float theta = (ia / (float)angSegs) * Mathf.PI * 2.0f;
                        float contour = SampleContourRadius(theta, pr.ShapeLobeAmp, pr.SeedPhase);
                        float lx = Mathf.Cos(theta) * pr.RadiusXZ.x * contour * u;
                        float lz = Mathf.Sin(theta) * pr.RadiusXZ.y * contour * u;
                        Vector2 wxz = LocalToWorldUnityXZ(in pr, lx, lz);
                        float terrY = _heightSampler != null
                            ? _heightSampler.SampleTerrainHeight(wxz.x, wxz.y)
                            : pz.groundDatumY;

                        float wy;
                        if (u <= 1.0f)
                        {
                            float rimT = Smoothstep(0.58f, 1.0f, u);
                            float dishY = deepFloorY + pr.ClearBedDepthM * 0.78f * rimT * rimT;
                            wy = Mathf.Max(dishY, terrY + 0.045f);
                        }
                        else if (u <= 1.12f)
                        {
                            float lipT = Smoothstep(1.0f, 1.12f, u);
                            float innerY = Mathf.Max(deepFloorY + pr.ClearBedDepthM * 0.78f, terrY + 0.05f);
                            float rimTargetY = Mathf.Max(pr.WaterSurfaceY + 0.075f, terrY + 0.045f);
                            wy = Mathf.Lerp(innerY, rimTargetY, Mathf.Sin(lipT * Mathf.PI * 0.5f));
                        }
                        else
                        {
                            // Smooth gentle grassy bank feathering into valley meadow (eliminates sharp -0.85m mud-cut seam!)
                            float skirtT = Smoothstep(1.12f, 1.72f, u);
                            float rimStartY = Mathf.Max(pr.WaterSurfaceY + 0.075f, terrY + 0.045f);
                            wy = Mathf.Lerp(rimStartY, terrY - 0.22f, skirtT * skirtT);
                        }

                        float shadowArc = 0.5f + 0.5f * Mathf.Cos(theta - shadowAngUnity);
                        float wobble = 0.09f * Mathf.Sin(theta * 5.0f + pr.SeedPhase * 2.1f);
                        float thresh = isTurquoise ? 0.58f : 0.48f;
                        float celMask = u <= 1.08f
                            ? Smoothstep(thresh - 0.04f, thresh + 0.04f, shadowArc * (0.35f + 0.78f * Mathf.Min(1.1f, u)) + wobble)
                            : 0f;

                        float shoreVar = 0.5f + 0.5f * Mathf.Sin(theta * 7.0f + pr.SeedPhase * 3.1f);
                        Color32 c;
                        if (u <= 0.96f)
                        {
                            float hi = Smoothstep(0.15f, 0.80f, 1.0f - u);
                            c = Color32.Lerp(colCore, colHi, hi * 0.58f);
                            if (Mathf.Sin(lx * 2.3f + lz * 1.9f + pr.SeedPhase) > 0.35f)
                            {
                                c = Color32.Lerp(c, colMid, 0.26f);
                            }
                            c = Color32.Lerp(c, colShadow, celMask * 0.86f);
                        }
                        else if (u <= 1.10f)
                        {
                            // Damp waterline stone/gravel transition
                            float bMix = Smoothstep(0.95f, 1.08f, u);
                            Color32 wetEdge = Color32.Lerp(colDampShoreStone, colWarmSand, 0.35f + 0.30f * shoreVar);
                            c = Color32.Lerp(colMid, wetEdge, bMix * (isTurquoise ? 0.76f : 0.90f));
                            c = Color32.Lerp(c, colShadow, celMask * 0.45f * (1f - bMix * 0.65f));
                        }
                        else if (u <= 1.32f)
                        {
                            // Damp mossy stone -> sedge bank transition
                            float mMix = Smoothstep(1.08f, 1.30f, u);
                            Color32 dampCollar = Color32.Lerp(colDampShoreStone, colMossBerm, 0.55f + 0.25f * shoreVar);
                            c = Color32.Lerp(dampCollar, colSedgeMeadow, mMix);
                        }
                        else
                        {
                            // Feathered outer verge matching lush Kazuo Oga valley meadow (#68b041)
                            float gMix = Smoothstep(1.30f, 1.72f, u);
                            c = Color32.Lerp(colSedgeMeadow, colSpringMeadow, gMix * (0.65f + 0.25f * shoreVar));
                        }

                        ringPts[ir, ia] = new Vector3(wxz.x, wy, wxz.y);
                        ringCols[ir, ia] = c;
                    }
                }

                for (int ir = 0; ir < rings - 1; ir++)
                {
                    for (int ia = 0; ia < angSegs; ia++)
                    {
                        b.AddRibbonQuad(
                            ringPts[ir, ia],
                            ringPts[ir, ia + 1],
                            ringPts[ir + 1, ia + 1],
                            ringPts[ir + 1, ia],
                            ringCols[ir, ia],
                            ringCols[ir, ia + 1],
                            ringCols[ir + 1, ia + 1],
                            ringCols[ir + 1, ia],
                            Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero,
                            Vector3.up);
                    }
                }
            }

            return b.ToMesh("NaHangVividPondBeds_Mesh");
        }

        private Mesh BuildStaticPropsAndWeirMesh(VividPondZoneJson[] ponds, VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colLog = GhibliMeshBuilder.Hex(pal.driftwoodLogHex);
            Color32 colLogSun = GhibliMeshBuilder.Hex(pal.driftwoodSunlitHex);
            Color32 colStone = GhibliMeshBuilder.Hex(pal.mossyBoulderStoneHex);
            Color32 colStoneWarm = GhibliMeshBuilder.Hex(pal.mossyBoulderWarmHex);
            Color32 colMoss = GhibliMeshBuilder.Hex(pal.mossyBoulderCapHex);
            Color32 colPebble = GhibliMeshBuilder.Hex(pal.clearAquaPebbleHex);
            Color32 colFernMid = GhibliMeshBuilder.Hex(pal.bankFernChartreuseHex);
            Color32 colFernTip = GhibliMeshBuilder.Hex(pal.bankFernTipHex);
            Color32 colFernBase = GhibliMeshBuilder.Hex(pal.bankFernShadeHex);
            Color32 colWeirIndigo = GhibliMeshBuilder.Hex(pal.weirCurtainIndigoHex);
            Color32 colWeirStreak = GhibliMeshBuilder.Hex(pal.weirStreakAquaHex);
            Color32 colFoamWhite = GhibliMeshBuilder.Hex(pal.weirFoamLaceHex);
            bool isThreeRh = string.Equals(
                _manifest.coordinateSystem,
                "three_right_handed_y_up",
                StringComparison.OrdinalIgnoreCase);

            for (int p = 0; p < ponds.Length; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                float pondYawDeg = Mathf.Atan2(pr.SinYaw, pr.CosYaw) * Mathf.Rad2Deg;

                if (pz.driftwoodLogs != null)
                {
                    for (int l = 0; l < pz.driftwoodLogs.Length; l++)
                    {
                        DriftwoodLogJson dl = pz.driftwoodLogs[l];
                        float ox = (dl.localOffsetXZ != null && dl.localOffsetXZ.Length >= 2) ? dl.localOffsetXZ[0] : 0f;
                        float oz = (dl.localOffsetXZ != null && dl.localOffsetXZ.Length >= 2)
                            ? (isThreeRh ? -dl.localOffsetXZ[1] : dl.localOffsetXZ[1])
                            : 0f;
                        Vector2 wxz = LocalToWorldUnityXZ(in pr, ox, oz);
                        float bedY = SamplePondBedFloorY(in pr, wxz.x, wxz.y);
                        float logYawDeg = (isThreeRh ? -dl.yawRad : dl.yawRad) * Mathf.Rad2Deg;
                        Quaternion logRot = Quaternion.Euler(dl.tiltRad * Mathf.Rad2Deg, pondYawDeg + logYawDeg, 90f);
                        Vector3 logCenter = new Vector3(wxz.x, bedY + dl.radiusM * 0.72f, wxz.y);

                        b.AddCylinderY(
                            logCenter - (logRot * new Vector3(0f, dl.lengthM * 0.5f, 0f)),
                            dl.lengthM,
                            dl.radiusM * 1.04f,
                            dl.radiusM * 0.78f,
                            8,
                            Color32.Lerp(colLog, colLogSun, 0.35f),
                            logRot);

                        b.AddCylinderY(
                            logCenter + new Vector3(0.08f, dl.radiusM * 0.55f, -0.06f),
                            dl.lengthM * 0.24f,
                            dl.radiusM * 0.36f,
                            dl.radiusM * 0.18f,
                            6,
                            colLogSun,
                            Quaternion.Euler(38f, pondYawDeg + 35f, 22f));
                    }
                }

                float weirCenterUnity = pz.weir != null
                    ? (isThreeRh ? -pz.weir.upstreamAngleRad : pz.weir.upstreamAngleRad)
                    : 0f;
                for (int k = 0; k < pz.mossyBoulderCount; k++)
                {
                    float theta = (k / (float)Mathf.Max(1, pz.mossyBoulderCount)) * Mathf.PI * 2.0f + Hash11(p * 31.7f + k * 5.3f) * 0.26f;
                    if (pz.weir != null && pz.weir.enabled)
                    {
                        float dA = Mathf.DeltaAngle(theta * Mathf.Rad2Deg, weirCenterUnity * Mathf.Rad2Deg) * Mathf.Deg2Rad;
                        if (Mathf.Abs(dA) < pz.weir.arcSpanRad * 0.44f) continue;
                    }

                    float contour = SampleContourRadius(theta, pr.ShapeLobeAmp, pr.SeedPhase);
                    float uRing = 0.96f + Hash11(p * 17.3f + k * 11.9f) * 0.18f;
                    Vector2 wxz = LocalToWorldUnityXZ(in pr, Mathf.Cos(theta) * pr.RadiusXZ.x * contour * uRing, Mathf.Sin(theta) * pr.RadiusXZ.y * contour * uRing);
                    float bW = 0.72f + Hash11(p * 43.1f + k * 7.7f) * 0.75f;
                    float bH = 0.42f + Hash11(k * 4.1f + p) * 0.38f;
                    Quaternion rRot = Quaternion.Euler(0f, theta * Mathf.Rad2Deg + 25f, 0f);
                    Vector3 basePos = new Vector3(wxz.x, pr.WaterSurfaceY - 0.16f, wxz.y);

                    b.AddFrustumBox(
                        basePos,
                        new Vector2(bW, bW * 0.86f),
                        new Vector2(bW * 0.72f, bW * 0.62f),
                        bH,
                        colStone,
                        Color32.Lerp(colStoneWarm, colMoss, 0.65f),
                        rRot);
                }

                for (int peb = 0; peb < 8; peb++)
                {
                    float theta = peb * 2.39996f + pr.SeedPhase;
                    float rf = 0.25f + 0.56f * Hash11(p * 29.1f + peb * 8.3f);
                    Vector2 wxz = LocalToWorldUnityXZ(in pr, Mathf.Cos(theta) * pr.RadiusXZ.x * rf, Mathf.Sin(theta) * pr.RadiusXZ.y * rf);
                    float bedY = SamplePondBedFloorY(in pr, wxz.x, wxz.y);
                    float pw = 0.28f + 0.26f * Hash11(peb * 6.3f + p);
                    b.AddFrustumBox(
                        new Vector3(wxz.x, bedY - 0.02f, wxz.y),
                        new Vector2(pw, pw * 0.8f),
                        new Vector2(pw * 0.68f, pw * 0.55f),
                        0.12f,
                        colPebble,
                        Color32.Lerp(colPebble, colLogSun, 0.35f),
                        Quaternion.Euler(0f, peb * 47f, 0f));
                }

                for (int f = 0; f < pz.bankFernTuftCount; f++)
                {
                    float theta = (f / (float)Mathf.Max(1, pz.bankFernTuftCount)) * Mathf.PI * 2.0f + 0.19f;
                    float contour = SampleContourRadius(theta, pr.ShapeLobeAmp, pr.SeedPhase);
                    Vector2 wxz = LocalToWorldUnityXZ(in pr, Mathf.Cos(theta) * pr.RadiusXZ.x * contour * 1.04f, Mathf.Sin(theta) * pr.RadiusXZ.y * contour * 1.04f);
                    float baseY = pr.WaterSurfaceY + 0.14f + Hash11(f * 14.3f + p) * 0.14f;
                    float inwardYaw = Mathf.Atan2(pr.CenterUnityXZ.x - wxz.x, pr.CenterUnityXZ.y - wxz.y) * Mathf.Rad2Deg;

                    for (int fr = 0; fr < 4; fr++)
                    {
                        float spreadDeg = ((fr / 3.0f) - 0.5f) * 68f;
                        Quaternion fRot = Quaternion.Euler(0f, inwardYaw + spreadDeg, 0f);
                        float fLen = 0.62f + Hash11(f * 7.3f + fr) * 0.32f;
                        Vector3 p0 = new Vector3(wxz.x, baseY, wxz.y);
                        Vector3 pMid = p0 + fRot * new Vector3(0f, 0.14f, fLen * 0.5f);
                        Vector3 pTip = p0 + fRot * new Vector3(0f, -0.04f, fLen);
                        Vector3 side = fRot * new Vector3(0.085f, 0f, 0f);

                        b.AddRibbonQuad(p0 - side * 0.6f, p0 + side * 0.6f, pMid + side, pMid - side,
                            colFernBase, colFernBase, colFernMid, colFernMid,
                            Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                        b.AddShadedTri(pMid - side, pMid + side, pTip,
                            colFernMid, colFernMid, colFernTip,
                            Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                    }
                }

                // Damp flat shoreline coping stones & arching sedge-grass tufts around pond rim (hides any terrain intersection seam!)
                Color32 colDampCoping = GhibliMeshBuilder.Hex("#646b62");
                Color32 colSedgeBase = GhibliMeshBuilder.Hex("#3a6d33");
                Color32 colSedgeTip = GhibliMeshBuilder.Hex("#78ba47");
                int copingCount = Mathf.Clamp(pz.mossyBoulderCount * 2 + 10, 14, 28);
                for (int cs = 0; cs < copingCount; cs++)
                {
                    float theta = ((cs + 0.35f) / copingCount) * Mathf.PI * 2.0f + Hash11(p * 53.1f + cs * 9.7f) * 0.16f;
                    if (pz.weir != null && pz.weir.enabled)
                    {
                        float dA = Mathf.DeltaAngle(theta * Mathf.Rad2Deg, weirCenterUnity * Mathf.Rad2Deg) * Mathf.Deg2Rad;
                        if (Mathf.Abs(dA) < pz.weir.arcSpanRad * 0.48f) continue;
                    }
                    float contour = SampleContourRadius(theta, pr.ShapeLobeAmp, pr.SeedPhase);
                    float uStone = 1.00f + Hash11(p * 19.3f + cs * 7.1f) * 0.14f;
                    Vector2 sxz = LocalToWorldUnityXZ(in pr, Mathf.Cos(theta) * pr.RadiusXZ.x * contour * uStone, Mathf.Sin(theta) * pr.RadiusXZ.y * contour * uStone);
                    float stW = 0.42f + Hash11(cs * 11.3f + p) * 0.44f;
                    float stD = stW * (0.58f + Hash11(cs * 3.7f + p * 2.1f) * 0.30f);
                    float stH = 0.12f + Hash11(cs * 5.9f + p) * 0.12f;
                    b.AddFrustumBox(
                        new Vector3(sxz.x, pr.WaterSurfaceY - 0.04f, sxz.y),
                        new Vector2(stW, stD),
                        new Vector2(stW * 0.80f, stD * 0.78f),
                        stH,
                        colDampCoping,
                        Color32.Lerp(colStoneWarm, colMoss, 0.45f + 0.35f * Hash11(cs * 13.7f + p)),
                        Quaternion.Euler(0f, theta * Mathf.Rad2Deg + 90f + (Hash11(cs * 2.3f) - 0.5f) * 28f, 0f));

                    // Paired upright arching sedge reed cluster nestled behind every other coping stone
                    if ((cs & 1) == 0)
                    {
                        float uSedge = uStone + 0.08f;
                        Vector2 gxz = LocalToWorldUnityXZ(in pr, Mathf.Cos(theta) * pr.RadiusXZ.x * contour * uSedge, Mathf.Sin(theta) * pr.RadiusXZ.y * contour * uSedge);
                        float gBaseY = pr.WaterSurfaceY + 0.04f;
                        for (int bl = 0; bl < 4; bl++)
                        {
                            float bYaw = theta * Mathf.Rad2Deg + (bl - 1.5f) * 34f + Hash11(cs * 17f + bl) * 22f;
                            Quaternion bRot = Quaternion.Euler(0f, bYaw, 0f);
                            float bH = 0.36f + Hash11(cs * 7.1f + bl * 4.3f + p) * 0.28f;
                            float bLean = 0.12f + Hash11(bl * 9.7f + cs) * 0.16f;
                            Vector3 bp0 = new Vector3(gxz.x, gBaseY, gxz.y) + bRot * new Vector3(0.05f, 0f, 0f);
                            Vector3 bpMid = bp0 + bRot * new Vector3(0f, bH * 0.55f, bLean * 0.45f);
                            Vector3 bpTip = bp0 + bRot * new Vector3(0f, bH, bLean);
                            Vector3 bSide = bRot * new Vector3(0.036f, 0f, 0f);

                            b.AddRibbonQuad(bp0 - bSide, bp0 + bSide, bpMid + bSide * 0.65f, bpMid - bSide * 0.65f,
                                colSedgeBase, colSedgeBase, colFernMid, colFernMid,
                                Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                            b.AddShadedTri(bpMid - bSide * 0.65f, bpMid + bSide * 0.65f, bpTip,
                                colFernMid, colFernMid, colSedgeTip,
                                Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                        }
                    }
                }

                if (pz.weir != null && pz.weir.enabled && pz.weir.crestRiseM > 0.05f)
                {
                    int arcSegs = 24;
                    int vSegs = 6;
                    Vector3[,] wPts = new Vector3[vSegs + 1, arcSegs + 1];
                    Color32[,] wCols = new Color32[vSegs + 1, arcSegs + 1];

                    for (int iv = 0; iv <= vSegs; iv++)
                    {
                        float v = iv / (float)vSegs;
                        for (int iu = 0; iu <= arcSegs; iu++)
                        {
                            float u = iu / (float)arcSegs;
                            float theta = weirCenterUnity + (u - 0.5f) * pz.weir.arcSpanRad;
                            float contour = SampleContourRadius(theta, pr.ShapeLobeAmp, pr.SeedPhase);
                            float radScale = 1.05f - v * 0.19f + Mathf.Sin(u * Mathf.PI) * 0.04f;
                            Vector2 wxz = LocalToWorldUnityXZ(in pr, Mathf.Cos(theta) * pr.RadiusXZ.x * contour * radScale, Mathf.Sin(theta) * pr.RadiusXZ.y * contour * radScale);
                            float wy = pr.WaterSurfaceY + 0.015f + pz.weir.crestRiseM * (1.0f - Mathf.Pow(v, 1.45f));

                            bool isFoamToe = v >= 0.80f;
                            bool isCrestLip = v <= 0.12f;
                            bool isStreak = (iu % 3 == 1) && v > 0.15f && v < 0.75f;
                            Color32 wc = isFoamToe || isCrestLip
                                ? colFoamWhite
                                : (isStreak ? Color32.Lerp(colWeirIndigo, colWeirStreak, 0.55f) : colWeirIndigo);

                            wPts[iv, iu] = new Vector3(wxz.x, wy, wxz.y);
                            wCols[iv, iu] = wc;
                        }
                    }

                    for (int iv = 0; iv < vSegs; iv++)
                    {
                        for (int iu = 0; iu < arcSegs; iu++)
                        {
                            b.AddRibbonQuad(
                                wPts[iv, iu], wPts[iv, iu + 1], wPts[iv + 1, iu + 1], wPts[iv + 1, iu],
                                wCols[iv, iu], wCols[iv, iu + 1], wCols[iv + 1, iu + 1], wCols[iv + 1, iu],
                                Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero, Vector3.up);
                        }
                    }

                    int beads = Mathf.Max(12, pz.weir.foamBeadCount);
                    for (int bd = 0; bd < beads; bd++)
                    {
                        float u = (bd + 0.5f) / beads;
                        float theta = weirCenterUnity + (u - 0.5f) * pz.weir.arcSpanRad;
                        float contour = SampleContourRadius(theta, pr.ShapeLobeAmp, pr.SeedPhase);
                        float radScale = 0.85f + Mathf.Sin(bd * 1.9f) * 0.025f;
                        Vector2 wxz = LocalToWorldUnityXZ(in pr, Mathf.Cos(theta) * pr.RadiusXZ.x * contour * radScale, Mathf.Sin(theta) * pr.RadiusXZ.y * contour * radScale);
                        float beadR = 0.11f + (bd % 3) * 0.035f;
                        b.AddCylinderY(new Vector3(wxz.x, pr.WaterSurfaceY + 0.01f, wxz.y), 0.035f, beadR, beadR * 0.72f, 6, colFoamWhite);
                    }
                }

                if (pz.shorelineFoamArc > 0.08f)
                {
                    int segs = 24;
                    float span = Mathf.PI * 2.0f * Mathf.Min(0.88f, pz.shorelineFoamArc);
                    float shadowAngFoam = isThreeRh ? -pz.celShadowAngleRad : pz.celShadowAngleRad;
                    float startA = shadowAngFoam + Mathf.PI - span * 0.5f;
                    for (int s = 0; s < segs; s++)
                    {
                        float a0 = startA + (s / (float)segs) * span;
                        float a1 = startA + ((s + 1) / (float)segs) * span;
                        float c0 = SampleContourRadius(a0, pr.ShapeLobeAmp, pr.SeedPhase);
                        float c1 = SampleContourRadius(a1, pr.ShapeLobeAmp, pr.SeedPhase);
                        Vector2 in0 = LocalToWorldUnityXZ(in pr, Mathf.Cos(a0) * pr.RadiusXZ.x * c0 * 0.95f, Mathf.Sin(a0) * pr.RadiusXZ.y * c0 * 0.95f);
                        Vector2 out0 = LocalToWorldUnityXZ(in pr, Mathf.Cos(a0) * pr.RadiusXZ.x * c0 * 0.995f, Mathf.Sin(a0) * pr.RadiusXZ.y * c0 * 0.995f);
                        Vector2 in1 = LocalToWorldUnityXZ(in pr, Mathf.Cos(a1) * pr.RadiusXZ.x * c1 * 0.95f, Mathf.Sin(a1) * pr.RadiusXZ.y * c1 * 0.95f);
                        Vector2 out1 = LocalToWorldUnityXZ(in pr, Mathf.Cos(a1) * pr.RadiusXZ.x * c1 * 0.995f, Mathf.Sin(a1) * pr.RadiusXZ.y * c1 * 0.995f);
                        float fy = pr.WaterSurfaceY + 0.014f;
                        b.AddQuad(
                            new Vector3(in0.x, fy, in0.y),
                            new Vector3(out0.x, fy, out0.y),
                            new Vector3(out1.x, fy, out1.y),
                            new Vector3(in1.x, fy, in1.y),
                            colFoamWhite,
                            Vector3.up);
                    }
                }
            }

            return b.ToMesh("NaHangVividPondPropsAndWeirs_Mesh");
        }

        private static Mesh BuildUnderwaterEelgrassClusterMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colBase = GhibliMeshBuilder.Hex(pal.eelgrassRibbonHex);
            Color32 colTip = GhibliMeshBuilder.Hex(pal.eelgrassTipHex);
            const int segs = 5;

            for (int bl = 0; bl < 3; bl++)
            {
                float offX = (bl - 1) * 0.085f;
                float len = 0.68f + bl * 0.11f;
                float phase = bl * 0.31f;
                for (int s = 0; s < segs; s++)
                {
                    float v0 = s / (float)segs;
                    float v1 = (s + 1) / (float)segs;
                    float hw0 = 0.036f * (1f - v0 * 0.78f);
                    float hw1 = 0.036f * (1f - v1 * 0.78f);
                    float y0 = 0.03f + Mathf.Sin(v0 * Mathf.PI * 0.65f) * 0.16f + v0 * 0.22f;
                    float y1 = 0.03f + Mathf.Sin(v1 * Mathf.PI * 0.65f) * 0.16f + v1 * 0.22f;
                    float z0 = v0 * len;
                    float z1 = v1 * len;
                    Color32 c0 = Color32.Lerp(colBase, colTip, v0 * 0.85f);
                    Color32 c1 = Color32.Lerp(colBase, colTip, v1 * 0.85f);
                    Vector2 uv0 = new Vector2(v0, phase);
                    Vector2 uv1 = new Vector2(v1, phase);

                    b.AddRibbonQuad(
                        new Vector3(offX - hw0, y0, z0),
                        new Vector3(offX + hw0, y0, z0),
                        new Vector3(offX + hw1, y1, z1),
                        new Vector3(offX - hw1, y1, z1),
                        c0, c0, c1, c1,
                        uv0, uv0, uv1, uv1,
                        Vector3.up);
                }
            }
            return b.ToMesh("NaHangUnderwaterEelgrass_Mesh");
        }

        private static Mesh BuildYCausticRibbonMesh(VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colCaustic = GhibliMeshBuilder.Hex(pal.yCausticShimmerHex);
            float[] armAngles = { 0f, 2.06f, -2.13f };
            float[] armLens = { 0.46f, 0.38f, 0.34f };
            const int segs = 4;

            for (int a = 0; a < 3; a++)
            {
                float ang = armAngles[a];
                float len = armLens[a];
                float cosA = Mathf.Cos(ang);
                float sinA = Mathf.Sin(ang);

                for (int s = 0; s < segs; s++)
                {
                    float t0 = s / (float)segs;
                    float t1 = (s + 1) / (float)segs;
                    float w0 = 0.020f * (1f - t0 * 0.86f);
                    float w1 = 0.020f * (1f - t1 * 0.86f);
                    float bend0 = Mathf.Sin(t0 * Mathf.PI) * 0.045f * (a == 1 ? 1f : -1f);
                    float bend1 = Mathf.Sin(t1 * Mathf.PI) * 0.045f * (a == 1 ? 1f : -1f);

                    Vector3 c0 = new Vector3(cosA * (t0 * len) - sinA * bend0, 0f, sinA * (t0 * len) + cosA * bend0);
                    Vector3 c1 = new Vector3(cosA * (t1 * len) - sinA * bend1, 0f, sinA * (t1 * len) + cosA * bend1);
                    Vector3 perp = new Vector3(-sinA, 0f, cosA);

                    b.AddQuad(
                        c0 - perp * w0,
                        c0 + perp * w0,
                        c1 + perp * w1,
                        c1 - perp * w1,
                        colCaustic,
                        Vector3.up);
                }
            }
            return b.ToMesh("NaHangPondYCaustic_Mesh");
        }

        private static void BuildArticulatedFishMeshes(
            int speciesIndex,
            bool flatShadow,
            VividPondsPaletteJson pal,
            out Mesh outAntMesh,
            out Mesh outMidMesh,
            out Mesh outTailMesh)
        {
            Color32 ivory = GhibliMeshBuilder.Hex(pal.koiIvoryWhiteHex);
            Color32 orange = GhibliMeshBuilder.Hex(pal.koiOrangeVermilionHex);
            Color32 gold = GhibliMeshBuilder.Hex(pal.koiGoldAccentHex);
            Color32 copper = GhibliMeshBuilder.Hex(pal.streamFishCopperHex);
            Color32 slate = GhibliMeshBuilder.Hex(pal.streamFishSlateHex);
            Color32 shadowCol = GhibliMeshBuilder.Hex(pal.fishFloorShadowHex);
            Color32 eyeDark = GhibliMeshBuilder.Hex("#1a2026");

            Color32 saddlePrimary = flatShadow
                ? shadowCol
                : (speciesIndex == 2 ? copper : (speciesIndex == 1 ? gold : orange));
            Color32 bodyBase = flatShadow ? shadowCol : ivory;
            Color32 tailTint = flatShadow ? shadowCol : (speciesIndex == 2 ? slate : ivory);
            float yScale = flatShadow ? 0.08f : 0.86f;
            Vector2 uv = flatShadow ? Vector2.zero : SmoothUv;

            GhibliMeshBuilder bAnt = new GhibliMeshBuilder();
            bAnt.AddCylinderY(
                new Vector3(0f, 0f, -0.06f),
                0.24f,
                0.125f,
                0.105f,
                8,
                saddlePrimary,
                Quaternion.Euler(90f, 0f, 0f),
                uvMeta: uv);
            bAnt.AddCylinderY(
                new Vector3(0f, 0f, 0.17f),
                0.17f,
                0.105f,
                0.026f,
                8,
                bodyBase,
                Quaternion.Euler(90f, 0f, 0f),
                uvMeta: uv);
            if (!flatShadow)
            {
                bAnt.AddBox(new Vector3(0f, 0.055f * yScale, 0.19f), new Vector3(0.11f, 0.045f, 0.12f), saddlePrimary, uvMeta: uv);
                bAnt.AddBox(new Vector3(-0.065f, 0.03f, 0.22f), new Vector3(0.024f, 0.024f, 0.028f), eyeDark, uvMeta: uv);
                bAnt.AddBox(new Vector3(0.065f, 0.03f, 0.22f), new Vector3(0.024f, 0.024f, 0.028f), eyeDark, uvMeta: uv);
            }
            for (int si = -1; si <= 1; si += 2)
            {
                float side = si;
                bAnt.AddQuad(
                    new Vector3(side * 0.085f, -0.015f * yScale, 0.14f),
                    new Vector3(side * 0.245f, -0.020f * yScale, 0.08f),
                    new Vector3(side * 0.220f, -0.020f * yScale, -0.03f),
                    new Vector3(side * 0.080f, -0.015f * yScale, 0.02f),
                    bodyBase,
                    Vector3.up,
                    uv);
            }
            outAntMesh = bAnt.ToMesh(flatShadow ? "KoiShadowAnt_Mesh" : $"KoiSpecies{speciesIndex}Ant_Mesh");

            GhibliMeshBuilder bMid = new GhibliMeshBuilder();
            bMid.AddCylinderY(
                new Vector3(0f, 0f, -0.19f),
                0.22f,
                0.068f,
                0.120f,
                8,
                bodyBase,
                Quaternion.Euler(90f, 0f, 0f),
                uvMeta: uv);
            if (!flatShadow)
            {
                Color32 midSaddle = speciesIndex == 2 ? slate : saddlePrimary;
                bMid.AddBox(new Vector3(0f, 0.052f, -0.08f), new Vector3(0.14f, 0.055f, 0.13f), midSaddle, uvMeta: uv);
                bMid.AddQuad(
                    new Vector3(0f, 0.07f, 0.01f),
                    new Vector3(0f, 0.145f, -0.04f),
                    new Vector3(0f, 0.125f, -0.15f),
                    new Vector3(0f, 0.055f, -0.17f),
                    bodyBase,
                    Vector3.right,
                    uv);
            }
            for (int si = -1; si <= 1; si += 2)
            {
                float side = si;
                bMid.AddTri(
                    new Vector3(side * 0.06f, -0.02f * yScale, -0.04f),
                    new Vector3(side * 0.14f, -0.025f * yScale, -0.11f),
                    new Vector3(side * 0.05f, -0.02f * yScale, -0.14f),
                    bodyBase,
                    Vector3.up,
                    uv);
            }
            outMidMesh = bMid.ToMesh(flatShadow ? "KoiShadowMid_Mesh" : $"KoiSpecies{speciesIndex}Mid_Mesh");

            GhibliMeshBuilder bTail = new GhibliMeshBuilder();
            bTail.AddCylinderY(
                new Vector3(0f, 0f, -0.11f),
                0.13f,
                0.026f,
                0.066f,
                7,
                flatShadow ? shadowCol : saddlePrimary,
                Quaternion.Euler(90f, 0f, 0f),
                uvMeta: uv);
            bTail.AddQuad(
                new Vector3(0f, 0f, -0.09f),
                new Vector3(-0.155f, 0.018f * yScale, -0.27f),
                new Vector3(-0.045f, 0.012f * yScale, -0.30f),
                new Vector3(0f, 0f, -0.21f),
                tailTint,
                Vector3.up,
                uv);
            bTail.AddQuad(
                new Vector3(0f, 0f, -0.09f),
                new Vector3(0f, 0f, -0.21f),
                new Vector3(0.045f, 0.012f * yScale, -0.30f),
                new Vector3(0.155f, 0.018f * yScale, -0.27f),
                tailTint,
                Vector3.up,
                uv);
            outTailMesh = bTail.ToMesh(flatShadow ? "KoiShadowTail_Mesh" : $"KoiSpecies{speciesIndex}Tail_Mesh");
        }

        #endregion

        #region Pure Value-Type Spatial & Atmospheric Math (Zero GC)

        private static byte ResolveSpeciesCode(string species, int fishIndexInPond)
        {
            if (species == "dappled_stream_fish") return 2;
            if (species == "kohaku_gold_koi") return (byte)(fishIndexInPond % 2 == 1 ? 1 : 0);
            return (byte)(fishIndexInPond % 5 == 3 ? 1 : 0);
        }

        private static Vector2 LocalToWorldUnityXZ(in PondRuntimeData pr, float lx, float lz)
        {
            return new Vector2(
                pr.CenterUnityXZ.x + lx * pr.CosYaw + lz * pr.SinYaw,
                pr.CenterUnityXZ.y - lx * pr.SinYaw + lz * pr.CosYaw);
        }

        private static Vector2 ShoalLocalToWorldXZ(in ShoalRuntimeData sr, float lx, float lz)
        {
            return new Vector2(
                sr.CenterXZ.x + lx * sr.CosYaw + lz * sr.SinYaw,
                sr.CenterXZ.y - lx * sr.SinYaw + lz * sr.CosYaw);
        }

        private static Vector2 WorldToShoalLocalXZ(in ShoalRuntimeData sr, Vector2 worldXZ)
        {
            float dx = worldXZ.x - sr.CenterXZ.x;
            float dz = worldXZ.y - sr.CenterXZ.y;
            return new Vector2(
                dx * sr.CosYaw - dz * sr.SinYaw,
                dx * sr.SinYaw + dz * sr.CosYaw);
        }

        private static float SampleContourRadius(float thetaRad, float lobeAmp, float seedPhase)
        {
            return 1.0f + lobeAmp * (0.62f * Mathf.Sin(2.0f * thetaRad + seedPhase) + 0.38f * Mathf.Cos(3.0f * thetaRad - seedPhase * 1.63f));
        }

        private static float SamplePondBedFloorY(in PondRuntimeData pr, float wx, float wz)
        {
            float dx = wx - pr.CenterUnityXZ.x;
            float dz = wz - pr.CenterUnityXZ.y;
            float lx = dx * pr.CosYaw - dz * pr.SinYaw;
            float lz = dx * pr.SinYaw + dz * pr.CosYaw;
            float nx = lx / pr.RadiusXZ.x;
            float nz = lz / pr.RadiusXZ.y;
            float theta = Mathf.Atan2(nz, nx);
            float contour = SampleContourRadius(theta, pr.ShapeLobeAmp, pr.SeedPhase);
            float uNorm = Mathf.Sqrt(nx * nx + nz * nz) / Mathf.Max(0.35f, contour);
            float rimRise = Smoothstep(0.58f, 1.0f, Mathf.Min(1.0f, uNorm));
            return (pr.WaterSurfaceY - pr.ClearBedDepthM) + pr.ClearBedDepthM * 0.78f * rimRise * rimRise;
        }

        private static Vector3 ComputeShadowProjection(in PondRuntimeData pr, Vector3 fishPos, Vector3 sunDir)
        {
            float baseBedY = SamplePondBedFloorY(in pr, fishPos.x, fishPos.z);
            float depthAboveBed = Mathf.Max(0.08f, fishPos.y - baseBedY);
            float denomY = Mathf.Max(sunDir.y, 0.35f);
            float scale = depthAboveBed / denomY;

            float sx = fishPos.x - sunDir.x * scale;
            float sz = fishPos.z - sunDir.z * scale;

            float dx = sx - pr.CenterUnityXZ.x;
            float dz = sz - pr.CenterUnityXZ.y;
            float lx = dx * pr.CosYaw - dz * pr.SinYaw;
            float lz = dx * pr.SinYaw + dz * pr.CosYaw;
            float rx = pr.RadiusXZ.x * 0.88f;
            float rz = pr.RadiusXZ.y * 0.88f;
            float radFrac = Mathf.Sqrt((lx / rx) * (lx / rx) + (lz / rz) * (lz / rz));
            if (radFrac > 1.0f)
            {
                float inv = 1.0f / radFrac;
                lx *= inv;
                lz *= inv;
                Vector2 clamped = LocalToWorldUnityXZ(in pr, lx, lz);
                sx = clamped.x;
                sz = clamped.y;
            }

            float shadowBedY = SamplePondBedFloorY(in pr, sx, sz);
            float sy = Mathf.Min(fishPos.y - 0.08f, shadowBedY + 0.018f);
            return new Vector3(sx, sy, sz);
        }

        private static Vector3 ResolveSunDirectionWS()
        {
            Vector4 globalSun = Shader.GetGlobalVector(IdSunDir);
            Vector3 s = new Vector3(globalSun.x, globalSun.y, globalSun.z);
            if (s.sqrMagnitude > 0.001f)
            {
                return s.normalized;
            }
            if (RenderSettings.sun != null)
            {
                return (-RenderSettings.sun.transform.forward).normalized;
            }
            return new Vector3(0.54f, 0.72f, -0.43f).normalized;
        }

        private static float ResolveDayFactor()
        {
            Vector4 extra = Shader.GetGlobalVector(IdAtmosphereExtra);
            float dayF = Shader.GetGlobalFloat(IdDayFactor);
            if (extra.w > 0.5f || dayF > 0.001f)
            {
                return Mathf.Clamp01(dayF);
            }
            return 1.0f;
        }

        private static int ResolveShaderQualityLevel()
        {
            Vector4 extra = Shader.GetGlobalVector(IdAtmosphereExtra);
            if (extra.w > 0.5f)
            {
                return Mathf.Clamp(Mathf.RoundToInt(Shader.GetGlobalFloat(IdQualityLevel)), 0, 2);
            }
            return 2;
        }

        private static float Smoothstep(float edge0, float edge1, float x)
        {
            float t = Mathf.Clamp01((x - edge0) / Mathf.Max(1e-6f, edge1 - edge0));
            return t * t * (3.0f - 2.0f * t);
        }

        private static float Hash11(float seed)
        {
            float s = Mathf.Sin(seed * 127.1f + 311.7f) * 43758.545f;
            return s - Mathf.Floor(s);
        }

        private static GhibliVividPondsManifestJson CreateFallbackManifest()
        {
            Debug.LogWarning(
                "[GhibliVividPondKoiDirector] Resources/ghibli_vivid_ponds.json missing or empty; initializing empty fallback manifest.");
            return new GhibliVividPondsManifestJson
            {
                coordinateSystem = "unity_left_handed_y_up",
                ponds = Array.Empty<VividPondZoneJson>(),
                slackwaterConfig = new SlackwaterConfigJson(),
                slackwaterShoals = Array.Empty<SlackwaterShoalJson>(),
                mooredSampanAnglers = Array.Empty<MooredSampanAnglerJson>()
            };
        }

        #endregion

        private void ReleaseOwnedRuntimeObjects()
        {
            for (int i = 0; i < _ownedChildObjects.Count; i++)
            {
                GameObject go = _ownedChildObjects[i];
                if (go == null) continue;
                if (Application.isPlaying) Destroy(go);
                else DestroyImmediate(go);
            }
            _ownedChildObjects.Clear();

            for (int i = 0; i < _ownedRuntimeObjects.Count; i++)
            {
                UnityEngine.Object obj = _ownedRuntimeObjects[i];
                if (obj == null) continue;
                if (Application.isPlaying) Destroy(obj);
                else DestroyImmediate(obj);
            }
            _ownedRuntimeObjects.Clear();
        }

        private void OnDestroy()
        {
            ReleaseOwnedRuntimeObjects();
        }
    }
}
