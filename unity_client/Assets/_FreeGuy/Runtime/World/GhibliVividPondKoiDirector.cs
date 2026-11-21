using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-GC Unity 6 URP runtime director for the 5 Studio Ghibli Vivid Koi Ponds &amp; Crystal Stream-Pools
    /// defined in the cross-engine manifest <c>ghibli_vivid_ponds.json</c>:
    ///  1. La Cà Quán Riverside Koi Garden Pond (Ref 9 — vivid jade-turquoise #59cbc4, 7 Kohaku Koi)
    ///  2. Tày Watermill &amp; Forge Clear Stream Pool &amp; Stepped Weir (Ref 8 — pale-aqua sandbar #bee9ee,
    ///     deep-indigo weir curtain #153758 + beaded white foam lace #ffffff, driftwood logs #9b8c82,
    ///     swaying underwater ribbon eelgrass #56a872, 6 dappled mountain stream fish)
    ///  3. Nà Tông Stilt Village Spring Pond (Ref 9 — vivid turquoise spring basin, 6 orange/white/gold Koi)
    ///  4. Cây Nêu Meadow Creek Crossing Pool (Ref 8 — sunlit creek pool, driftwood logs, eelgrass, weir foam)
    ///  5. Hào Nam Sheltered Crystal Cove Shoal (Ref 9 — vivid aqua-jade cove shoal beside Hào Nam Pier, 8 Koi)
    ///
    /// Flips Three.js right-handed [x, z] into left-handed Unity (+X = East, +Z = North via z_unity = -z_three),
    /// synthesizes Kazuo Oga gouache meshes, and animates 3-segment carangiform S-wave Koi + phase-locked
    /// crisp offset dark-teal floor shadows (#1e4c54) using preallocated Matrix4x4[] arrays with 0 B per-frame GC.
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
            public bool isCoveShoal;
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
            public string coordinateSystem = "three_right_handed_y_up";
            public VividPondsPaletteJson palette = new VividPondsPaletteJson();
            public VividPondQualityScalingJson qualityScaling = new VividPondQualityScalingJson();
            public VividPondZoneJson[] ponds = Array.Empty<VividPondZoneJson>();
        }

        #endregion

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
            public byte SpeciesIndex; // 0 = Kohaku Koi, 1 = Gold Koi, 2 = Stream Fish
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

        // Preallocated eelgrass & surface Y-caustic Matrix4x4[] buffers
        private Matrix4x4[] _eelgrassMatrices = Array.Empty<Matrix4x4>();
        private CausticRuntimeSlot[] _causticSlots = Array.Empty<CausticRuntimeSlot>();
        private Matrix4x4[] _causticMatrices = Array.Empty<Matrix4x4>();

        private readonly Mesh[] _koiAntMeshes = new Mesh[SpeciesCount];
        private readonly Mesh[] _koiMidMeshes = new Mesh[SpeciesCount];
        private readonly Mesh[] _koiTailMeshes = new Mesh[SpeciesCount];
        private Mesh _shadowAntMesh;
        private Mesh _shadowMidMesh;
        private Mesh _shadowTailMesh;
        private Mesh _eelgrassClusterMesh;
        private Mesh _yCausticRibbonMesh;
        private Mesh _staticBedsMesh;
        private Mesh _staticPropsAndWeirMesh;

        private readonly List<UnityEngine.Object> _ownedRuntimeObjects = new List<UnityEngine.Object>(24);
        private MaterialPropertyBlock _shadowPropBlock;
        private MaterialPropertyBlock _causticPropBlock;

        private int _totalKoiCount;
        private int _activeKoiCount;
        private int _totalEelgrassCount;
        private int _activeEelgrassCount;
        private int _totalCausticCount;
        private int _activeCausticCount;
        private int _appliedQualityLevel = -1;
        private float _swimClockSec;
        private bool _initialized;
        private bool _anyPondInCameraRange = true;
        private bool _isHeadlessMode;

        public int PondCount => _pondRuntimes.Length;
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
            m.renderQueue = 2994; // Draws cleanly over ReservoirWaterMesh (Queue 2990, ZWrite Off) for Hào Nam Cove Shoal!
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
            // Multiplicative cel pond-bed tint (Out = Src * Dst) turning sunlit #59cbc4 / #bee9ee bed into crisp #1e4c54!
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
            // Soft screen-additive white Y-caustic surface shimmer (Out = Src + Dst * (1 - Src))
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
            Material causticMat = null)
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

            TextAsset sourceAsset = pondManifestAsset != null
                ? pondManifestAsset
                : Resources.Load<TextAsset>(DefaultResourceKey);

            if (sourceAsset != null && !string.IsNullOrEmpty(sourceAsset.text))
            {
                _manifest = JsonUtility.FromJson<GhibliVividPondsManifestJson>(sourceAsset.text);
            }

            if (_manifest == null || _manifest.ponds == null || _manifest.ponds.Length == 0)
            {
                _manifest = CreateFallbackManifest();
            }
            if (_manifest.palette == null) _manifest.palette = new VividPondsPaletteJson();
            if (_manifest.qualityScaling == null) _manifest.qualityScaling = new VividPondQualityScalingJson();

            EnsureMaterials();
            BuildMeshesAndRuntimeBuffers();
            _initialized = true;

            ApplyQualityLevel(ResolveShaderQualityLevel());
            StepSimulation(0f, 0f);
        }

        private void EnsureMaterials()
        {
            Shader gouacheShader = Shader.Find("FreeGuy/GhibliGouacheLit");
            Shader foliageShader = Shader.Find("FreeGuy/GhibliFoliageInstanced");
            Shader fallbackShader = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");

            if (pondBedMaterial == null)
            {
                pondBedMaterial = CreateOwnedMaterial(gouacheShader ?? fallbackShader, "Runtime_VividPondBed_Mat");
                ConfigurePondBedMaterial(pondBedMaterial);
            }
            if (pondPropsMaterial == null)
            {
                pondPropsMaterial = CreateOwnedMaterial(gouacheShader ?? fallbackShader, "Runtime_VividPondProps_Mat");
                ConfigurePondGouacheInstancedMaterial(pondPropsMaterial);
                pondPropsMaterial.enableInstancing = false;
            }
            if (koiInstancedMaterial == null)
            {
                koiInstancedMaterial = CreateOwnedMaterial(gouacheShader ?? fallbackShader, "Runtime_VividPondKoi_Mat");
                ConfigurePondGouacheInstancedMaterial(koiInstancedMaterial);
            }
            if (koiShadowMaterial == null)
            {
                koiShadowMaterial = CreateOwnedMaterial(foliageShader ?? gouacheShader ?? fallbackShader, "Runtime_VividPondShadow_Mat");
                ConfigurePondShadowMaterial(koiShadowMaterial);
            }
            if (eelgrassInstancedMaterial == null)
            {
                eelgrassInstancedMaterial = CreateOwnedMaterial(foliageShader ?? gouacheShader ?? fallbackShader, "Runtime_VividPondEelgrass_Mat");
                ConfigurePondEelgrassMaterial(eelgrassInstancedMaterial);
            }
            if (causticInstancedMaterial == null)
            {
                causticInstancedMaterial = CreateOwnedMaterial(foliageShader ?? gouacheShader ?? fallbackShader, "Runtime_VividPondCaustic_Mat");
                ConfigurePondCausticMaterial(causticInstancedMaterial);
            }

            if (_shadowPropBlock == null) _shadowPropBlock = new MaterialPropertyBlock();
            if (_causticPropBlock == null) _causticPropBlock = new MaterialPropertyBlock();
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
            VividPondZoneJson[] ponds = _manifest.ponds;
            VividPondsPaletteJson pal = _manifest.palette;
            int pondCount = ponds.Length;
            _pondRuntimes = new PondRuntimeData[pondCount];

            int fishSum = 0;
            int eelgrassSum = 0;
            int causticSum = 0;

            for (int p = 0; p < pondCount; p++)
            {
                VividPondZoneJson pz = ponds[p];
                float x3 = (pz.centerXZ != null && pz.centerXZ.Length >= 2) ? pz.centerXZ[0] : 0f;
                float z3 = (pz.centerXZ != null && pz.centerXZ.Length >= 2) ? pz.centerXZ[1] : 0f;
                Vector2 unityXZ = GeoProjector.ThreeRhToUnityLhXZ(x3, z3);
                float unityYaw = GeoProjector.ThreeRhYawToUnityLhYaw(pz.yawRad);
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

            for (int sp = 0; sp < SpeciesCount; sp++)
            {
                BuildArticulatedFishMeshes(
                    sp,
                    flatShadow: false,
                    pal,
                    out Mesh ant,
                    out Mesh mid,
                    out Mesh tail);
                _koiAntMeshes[sp] = TrackOwnedMesh(ant);
                _koiMidMeshes[sp] = TrackOwnedMesh(mid);
                _koiTailMeshes[sp] = TrackOwnedMesh(tail);
            }

            BuildArticulatedFishMeshes(
                0,
                flatShadow: true,
                pal,
                out _shadowAntMesh,
                out _shadowMidMesh,
                out _shadowTailMesh);
            TrackOwnedMesh(_shadowAntMesh);
            TrackOwnedMesh(_shadowMidMesh);
            TrackOwnedMesh(_shadowTailMesh);

            // 3. Preallocate ALL Runtime Arrays Once (0 B GC in Update / LateUpdate!)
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
                        LastFishPosWS = new Vector3(pr.CenterUnityXZ.x, pr.WaterSurfaceY - 0.18f, pr.CenterUnityXZ.y),
                        LastShadowPosWS = new Vector3(pr.CenterUnityXZ.x, pr.WaterSurfaceY - pr.ClearBedDepthM + 0.02f, pr.CenterUnityXZ.y),
                        LastYawRad = 0f
                    };
                    _activeFishIndices[fishCursor] = fishCursor;
                    fishCursor++;
                }
            }
            _activeKoiCount = _totalKoiCount;

            // Populate Eelgrass Static Instanced Matrices
            _totalEelgrassCount = eelgrassSum;
            _eelgrassMatrices = new Matrix4x4[Mathf.Max(1, eelgrassSum)];
            int eelCursor = 0;
            for (int p = 0; p < pondCount; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                float fx3 = (pz.currentDirXZ != null && pz.currentDirXZ.Length >= 2) ? pz.currentDirXZ[0] : 0.6f;
                float fz3 = (pz.currentDirXZ != null && pz.currentDirXZ.Length >= 2) ? pz.currentDirXZ[1] : 0.8f;
                Vector2 flowUnity = GeoProjector.ThreeRhToUnityLhXZ(fx3, fz3);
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

            // Populate Y-Caustic Slots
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

        private void SpawnStaticChildRenderer(string childName, Mesh mesh, Material mat, bool receiveShadows)
        {
            if (mesh == null || mesh.vertexCount == 0) return;
            Transform existing = transform.Find(childName);
            GameObject go = existing != null ? existing.gameObject : new GameObject(childName);
            go.transform.SetParent(transform, worldPositionStays: false);

            MeshFilter mf = go.GetComponent<MeshFilter>();
            if (mf == null) mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;

            MeshRenderer mr = go.GetComponent<MeshRenderer>();
            if (mr == null) mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = receiveShadows;
            mr.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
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
            _activeEelgrassCount = clamped == 2 ? _totalEelgrassCount : Mathf.Max(8, Mathf.RoundToInt(_totalEelgrassCount * scale));
            _activeCausticCount = clamped == 2 ? _totalCausticCount : Mathf.Max(5, Mathf.RoundToInt(_totalCausticCount * scale));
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

        private bool CheckAnyPondWithinCameraRange(Camera cam)
        {
            if (_isHeadlessMode) return false;
            if (cam == null || _pondRuntimes.Length == 0) return true;
            float maxDist = _appliedQualityLevel <= 0 ? 115.0f : (_appliedQualityLevel == 1 ? 165.0f : 215.0f);
            Vector3 camPos = cam.transform.position;
            for (int p = 0; p < _pondRuntimes.Length; p++)
            {
                ref PondRuntimeData pr = ref _pondRuntimes[p];
                float dx = camPos.x - pr.CenterUnityXZ.x;
                float dz = camPos.z - pr.CenterUnityXZ.y;
                float radius = Mathf.Max(pr.RadiusXZ.x, pr.RadiusXZ.y);
                float edgeDist = Mathf.Max(0.0f, Mathf.Sqrt(dx * dx + dz * dz) - radius);
                if (edgeDist <= maxDist)
                {
                    return true;
                }
            }
            return false;
        }

        private void Update()
        {
            if (!_initialized || _isHeadlessMode) return;
            int shaderQ = ResolveShaderQualityLevel();
            if (shaderQ != _appliedQualityLevel)
            {
                ApplyQualityLevel(shaderQ);
            }
            _anyPondInCameraRange = CheckAnyPondWithinCameraRange(Camera.main);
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
        /// Zero-GC per-frame simulation update for all Koi C^2 orbits, 3-segment carangiform S-wave
        /// spine matrices, exact-phase offset pond-floor shadow matrices, and drifting surface Y-caustics.
        /// </summary>
        public void StepSimulation(float rawDt, float timeSec)
        {
            if (!_initialized) return;
            float dt = Mathf.Clamp(rawDt, 0f, 0.1f);
            _swimClockSec = timeSec > 0f ? timeSec : (_swimClockSec + dt);

            Vector3 sunDir = ResolveSunDirectionWS();
            for (int sp = 0; sp < SpeciesCount; sp++)
            {
                _speciesActiveCounts[sp] = 0;
            }

            for (int i = 0; i < _activeKoiCount; i++)
            {
                int slotIdx = _activeFishIndices[i];
                ref FishRuntimeSlot slot = ref _allFishSlots[slotIdx];
                ref PondRuntimeData pr = ref _pondRuntimes[slot.PondIndex];

                // 1. Smooth C^infinity Lissajous / figure-8 orbit + analytical tangent yaw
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

                // 2. Traveling Carangiform S-Wave Spine Angles (head -> mid -> caudal fan-tail)
                float phase0 = _swimClockSec * slot.WaveFreq + slot.SwimPhase;
                float headWaveDeg = Mathf.Sin(phase0) * 4.5f;
                float midWaveDeg = Mathf.Sin(phase0 - 1.35f) * 12.5f;
                float tailWaveDeg = Mathf.Sin(phase0 - 2.75f) * 25.0f;

                float len = slot.BodyLengthM;
                Vector3 koiScale = new Vector3(len, len, len);

                Quaternion qAnt = Quaternion.Euler(0f, headingYawDeg + headWaveDeg, bankRollDeg);
                Quaternion qMid = Quaternion.Euler(0f, headingYawDeg + midWaveDeg, bankRollDeg * 0.7f);
                Quaternion qTail = Quaternion.Euler(0f, headingYawDeg + tailWaveDeg, 0f);

                // Socket joints keep all 3 overlapping fusiform spine segments seamlessly connected!
                Vector3 midPivotOffset = qAnt * new Vector3(0f, 0f, -0.05f * len);
                Vector3 tailPivotOffset = midPivotOffset + (qMid * new Vector3(0f, 0f, -0.17f * len));

                int sp = slot.SpeciesIndex;
                int spWrite = _speciesActiveCounts[sp]++;
                _koiAntMatrices[sp][spWrite] = Matrix4x4.TRS(fishPos, qAnt, koiScale);
                _koiMidMatrices[sp][spWrite] = Matrix4x4.TRS(fishPos + midPivotOffset, qMid, koiScale);
                _koiTailMatrices[sp][spWrite] = Matrix4x4.TRS(fishPos + tailPivotOffset, qTail, koiScale);

                // 3. Crisp Offset Floor Shadow: shadowPos = fishPos - sunDir * (fishDepth / max(sunDir.y, 0.35))
                Vector3 shadowPos = ComputeShadowProjection(in pr, fishPos, sunDir);
                Vector3 shadowScale = new Vector3(len * 1.03f, len * 0.16f, len * 1.03f);
                Quaternion qShAnt = Quaternion.Euler(0f, headingYawDeg + headWaveDeg, 0f);
                Quaternion qShMid = Quaternion.Euler(0f, headingYawDeg + midWaveDeg, 0f);
                Quaternion qShTail = Quaternion.Euler(0f, headingYawDeg + tailWaveDeg, 0f);

                Vector3 shMidOffset = qShAnt * new Vector3(0f, 0f, -0.05f * len);
                Vector3 shTailOffset = shMidOffset + (qShMid * new Vector3(0f, 0f, -0.17f * len));

                _shadowAntMatrices[i] = Matrix4x4.TRS(shadowPos, qShAnt, shadowScale);
                _shadowMidMatrices[i] = Matrix4x4.TRS(shadowPos + shMidOffset, qShMid, shadowScale);
                _shadowTailMatrices[i] = Matrix4x4.TRS(shadowPos + shTailOffset, qShTail, shadowScale);

                slot.LastFishPosWS = fishPos;
                slot.LastShadowPosWS = shadowPos;
                slot.LastYawRad = headingYawRad;
            }

            // 4. Gentle Surface Y-Caustic Drift
            for (int c = 0; c < _activeCausticCount; c++)
            {
                ref CausticRuntimeSlot cs = ref _causticSlots[c];
                float t = _swimClockSec * cs.Speed + cs.Phase;
                float breath = cs.Scale * (0.90f + 0.16f * Mathf.Sin(t * 1.15f));
                Vector3 pos = new Vector3(
                    cs.BasePosWS.x + Mathf.Cos(t * 0.72f) * cs.DriftRadiusM,
                    cs.BasePosWS.y,
                    cs.BasePosWS.z + Mathf.Sin(t * 0.68f) * cs.DriftRadiusM);
                Quaternion rot = Quaternion.Euler(0f, cs.BaseYawDeg + Mathf.Sin(t * 0.45f) * 8.0f, 0f);
                _causticMatrices[c] = Matrix4x4.TRS(pos, rot, new Vector3(breath, 1.0f, breath));
            }
        }

        private void SubmitInstancedBatches()
        {
            float dayFactor = ResolveDayFactor();

            // 1. Crisp Offset Dark-Teal Floor Shadows (daytime & golden hour; skipped at moonlit night)
            if (dayFactor > 0.14f && _activeKoiCount > 0 && koiShadowMaterial != null)
            {
                float shadowStrength = 0.52f * Mathf.Clamp01((dayFactor - 0.14f) / 0.55f);
                Color filterTint = Color.Lerp(Color.white, new Color(0.42f, 0.64f, 0.70f, 1.0f), shadowStrength);
                _shadowPropBlock.SetColor(IdBaseColor, filterTint);

                DrawInstancedSafe(_shadowAntMesh, koiShadowMaterial, _shadowAntMatrices, _activeKoiCount, _shadowPropBlock);
                DrawInstancedSafe(_shadowMidMesh, koiShadowMaterial, _shadowMidMatrices, _activeKoiCount, _shadowPropBlock);
                DrawInstancedSafe(_shadowTailMesh, koiShadowMaterial, _shadowTailMatrices, _activeKoiCount, _shadowPropBlock);
            }

            // 2. Swaying Underwater Ribbon Eelgrass (#56a872)
            if (_activeEelgrassCount > 0 && eelgrassInstancedMaterial != null)
            {
                DrawInstancedSafe(_eelgrassClusterMesh, eelgrassInstancedMaterial, _eelgrassMatrices, _activeEelgrassCount, null);
            }

            // 3. Articulated Carangiform Kohaku Koi & Dappled Mountain Stream Fish
            if (koiInstancedMaterial != null)
            {
                for (int sp = 0; sp < SpeciesCount; sp++)
                {
                    int count = _speciesActiveCounts[sp];
                    if (count <= 0) continue;
                    DrawInstancedSafe(_koiAntMeshes[sp], koiInstancedMaterial, _koiAntMatrices[sp], count, null);
                    DrawInstancedSafe(_koiMidMeshes[sp], koiInstancedMaterial, _koiMidMatrices[sp], count, null);
                    DrawInstancedSafe(_koiTailMeshes[sp], koiInstancedMaterial, _koiTailMatrices[sp], count, null);
                }
            }

            // 4. Delicate White Y-Shaped Surface Caustic Shimmer Lines (#f2fffd)
            if (dayFactor > 0.16f && _activeCausticCount > 0 && causticInstancedMaterial != null)
            {
                float glow = 0.36f * Mathf.Clamp01((dayFactor - 0.16f) / 0.55f);
                _causticPropBlock.SetColor(IdBaseColor, new Color(glow, glow * 1.04f, glow * 1.03f, 1.0f));
                DrawInstancedSafe(_yCausticRibbonMesh, causticInstancedMaterial, _causticMatrices, _activeCausticCount, _causticPropBlock);
            }
        }

        private static void DrawInstancedSafe(
            Mesh mesh,
            Material mat,
            Matrix4x4[] matrices,
            int count,
            MaterialPropertyBlock propBlock)
        {
            if (mesh == null || mat == null || matrices == null || count <= 0) return;
            int drawCount = Mathf.Min(count, Mathf.Min(1023, matrices.Length));
            Graphics.DrawMeshInstanced(
                mesh,
                0,
                mat,
                matrices,
                drawCount,
                propBlock,
                ShadowCastingMode.Off,
                receiveShadows: false,
                layer: 0);
        }

        #region Procedural Kazuo Oga Mesh Synthesis

        private Mesh BuildStaticPondBedsMesh(VividPondZoneJson[] ponds, VividPondsPaletteJson pal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            float[] uStopsShoal = { 0f, 0.18f, 0.36f, 0.54f, 0.70f, 0.84f, 0.94f, 1.0f, 1.16f, 1.36f };
            float[] uStopsLand = { 0f, 0.16f, 0.32f, 0.48f, 0.64f, 0.78f, 0.90f, 1.0f, 1.08f, 1.22f, 1.44f, 1.72f };
            const int angSegs = 40;

            Color32 colWarmSand = GhibliMeshBuilder.Hex(pal.warmSandyBankHex);
            Color32 colMossBerm = GhibliMeshBuilder.Hex(pal.mossyBoulderCapHex);
            Color32 colWarmEarth = GhibliMeshBuilder.Hex(pal.mossyBoulderStoneHex);

            for (int p = 0; p < ponds.Length; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                bool isTurquoise = pz.paletteType == "vivid_turquoise_koi_pond";

                Color32 colCore = GhibliMeshBuilder.Hex(isTurquoise ? pal.vividTurquoiseBedHex : pal.clearAquaSandBedHex);
                Color32 colHi = GhibliMeshBuilder.Hex(isTurquoise ? pal.vividTurquoiseHighlightHex : pal.clearAquaHighlightHex);
                Color32 colMid = GhibliMeshBuilder.Hex(isTurquoise ? pal.vividTurquoiseDeepMidHex : pal.clearAquaPebbleHex);
                Color32 colShadow = GhibliMeshBuilder.Hex(isTurquoise ? pal.celRimShadowTealHex : pal.celCanopyShadowIndigoHex);

                float[] uStops = pz.isCoveShoal ? uStopsShoal : uStopsLand;
                int rings = uStops.Length;
                Vector3[,] ringPts = new Vector3[rings, angSegs + 1];
                Color32[,] ringCols = new Color32[rings, angSegs + 1];
                float deepFloorY = pr.WaterSurfaceY - pr.ClearBedDepthM;
                float shadowAngUnity = -pz.celShadowAngleRad;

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
                            wy = pz.isCoveShoal ? dishY : Mathf.Max(dishY, terrY + 0.045f);
                        }
                        else if (pz.isCoveShoal)
                        {
                            float outT = Mathf.Clamp01((u - 1.0f) / 0.36f);
                            float rimFloorY = deepFloorY + pr.ClearBedDepthM * 0.78f;
                            wy = Mathf.Lerp(rimFloorY, terrY - 0.25f, outT);
                        }
                        else if (u <= 1.12f)
                        {
                            float lipT = Smoothstep(1.0f, 1.12f, u);
                            float innerY = Mathf.Max(deepFloorY + pr.ClearBedDepthM * 0.78f, terrY + 0.05f);
                            wy = Mathf.Lerp(innerY, pr.WaterSurfaceY + 0.085f, Mathf.Sin(lipT * Mathf.PI * 0.5f));
                        }
                        else
                        {
                            float skirtT = Smoothstep(1.12f, 1.72f, u);
                            wy = Mathf.Lerp(pr.WaterSurfaceY + 0.085f, terrY - 0.85f, skirtT);
                        }

                        float shadowArc = 0.5f + 0.5f * Mathf.Cos(theta - shadowAngUnity);
                        float wobble = 0.09f * Mathf.Sin(theta * 5.0f + pr.SeedPhase * 2.1f);
                        float thresh = isTurquoise ? 0.58f : 0.48f;
                        float celMask = u <= 1.08f
                            ? Smoothstep(thresh - 0.04f, thresh + 0.04f, shadowArc * (0.35f + 0.78f * Mathf.Min(1.1f, u)) + wobble)
                            : 0f;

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
                        else if (u <= 1.14f)
                        {
                            float bMix = Smoothstep(0.94f, 1.08f, u);
                            c = Color32.Lerp(colMid, colWarmSand, bMix * (isTurquoise ? 0.62f : 0.92f));
                            c = Color32.Lerp(c, colShadow, celMask * 0.50f * (1f - bMix * 0.6f));
                        }
                        else
                        {
                            c = Color32.Lerp(colWarmEarth, colMossBerm, 0.68f);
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

            for (int p = 0; p < ponds.Length; p++)
            {
                VividPondZoneJson pz = ponds[p];
                PondRuntimeData pr = _pondRuntimes[p];
                float pondYawDeg = Mathf.Atan2(pr.SinYaw, pr.CosYaw) * Mathf.Rad2Deg;

                // 1. Submerged Weathered Driftwood Logs (Ref 8!)
                if (pz.driftwoodLogs != null)
                {
                    for (int l = 0; l < pz.driftwoodLogs.Length; l++)
                    {
                        DriftwoodLogJson dl = pz.driftwoodLogs[l];
                        float ox = (dl.localOffsetXZ != null && dl.localOffsetXZ.Length >= 2) ? dl.localOffsetXZ[0] : 0f;
                        float oz = (dl.localOffsetXZ != null && dl.localOffsetXZ.Length >= 2) ? -dl.localOffsetXZ[1] : 0f;
                        Vector2 wxz = LocalToWorldUnityXZ(in pr, ox, oz);
                        float bedY = SamplePondBedFloorY(in pr, wxz.x, wxz.y);
                        Quaternion logRot = Quaternion.Euler(dl.tiltRad * Mathf.Rad2Deg, pondYawDeg - dl.yawRad * Mathf.Rad2Deg, 90f);
                        Vector3 logCenter = new Vector3(wxz.x, bedY + dl.radiusM * 0.72f, wxz.y);

                        b.AddCylinderY(
                            logCenter - (logRot * new Vector3(0f, dl.lengthM * 0.5f, 0f)),
                            dl.lengthM,
                            dl.radiusM * 1.04f,
                            dl.radiusM * 0.78f,
                            8,
                            Color32.Lerp(colLog, colLogSun, 0.35f),
                            logRot);

                        // Broken weathered knot stub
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

                // 2. Mossy Rim Boulders & Submerged Pebbles (Ref 8 & Ref 9!)
                float weirCenterUnity = pz.weir != null ? -pz.weir.upstreamAngleRad : 0f;
                for (int k = 0; k < pz.mossyBoulderCount; k++)
                {
                    float theta = (k / (float)Mathf.Max(1, pz.mossyBoulderCount)) * Mathf.PI * 2.0f + Hash11(p * 31.7f + k * 5.3f) * 0.26f;
                    if (pz.weir != null && pz.weir.enabled)
                    {
                        float dA = Mathf.DeltaAngle(theta * Mathf.Rad2Deg, weirCenterUnity * Mathf.Rad2Deg) * Mathf.Deg2Rad;
                        if (Mathf.Abs(dA) < pz.weir.arcSpanRad * 0.44f) continue;
                    }
                    if (pz.isCoveShoal && (k % 3 == 1) && Mathf.Cos(theta + pz.celShadowAngleRad) < -0.25f) continue;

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

                // 3. Overhanging Bright-Chartreuse Bank Ferns (Ref 8 & Ref 9!)
                for (int f = 0; f < pz.bankFernTuftCount; f++)
                {
                    float theta = (f / (float)Mathf.Max(1, pz.bankFernTuftCount)) * Mathf.PI * 2.0f + 0.19f;
                    if (pz.isCoveShoal && Mathf.Cos(theta + pz.celShadowAngleRad) < -0.1f) continue;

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

                // 4. Stepped Dark-Indigo Waterfall Weir Sheet + Beaded White Foam Lace & Shoreline Foam (Ref 8!)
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

                    // Scalloped beaded white foam lace puffs along the weir plunge toe!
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

                // Thin pure-white shoreline foam ribbon along sandy stream bank (Ref 8!)
                if (pz.shorelineFoamArc > 0.08f && !pz.isCoveShoal)
                {
                    int segs = 24;
                    float span = Mathf.PI * 2.0f * Mathf.Min(0.88f, pz.shorelineFoamArc);
                    float startA = -pz.celShadowAngleRad + Mathf.PI - span * 0.5f;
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

            // 1. Anterior Head + Plump Shoulders + Wide Fan-Shaped Pectoral Fins (z in [-0.06..+0.34])
            GhibliMeshBuilder bAnt = new GhibliMeshBuilder();
            bAnt.AddCylinderY(
                new Vector3(0f, 0f, -0.06f),
                0.24f,
                0.125f,
                0.105f,
                8,
                saddlePrimary,
                Quaternion.Euler(90f, 0f, 0f));
            bAnt.AddCylinderY(
                new Vector3(0f, 0f, 0.17f),
                0.17f,
                0.105f,
                0.026f,
                8,
                bodyBase,
                Quaternion.Euler(90f, 0f, 0f));
            if (!flatShadow)
            {
                // Crown Kohaku orange/gold cap + dark eyes
                bAnt.AddBox(new Vector3(0f, 0.055f * yScale, 0.19f), new Vector3(0.11f, 0.045f, 0.12f), saddlePrimary);
                bAnt.AddBox(new Vector3(-0.065f, 0.03f, 0.22f), new Vector3(0.024f, 0.024f, 0.028f), eyeDark);
                bAnt.AddBox(new Vector3(0.065f, 0.03f, 0.22f), new Vector3(0.024f, 0.024f, 0.028f), eyeDark);
            }
            // Wide fluttering cream-ivory pectoral fan-fins (signature Ref 9 silhouette!)
            foreach (float side in new[] { -1f, 1f })
            {
                bAnt.AddQuad(
                    new Vector3(side * 0.085f, -0.015f * yScale, 0.14f),
                    new Vector3(side * 0.245f, -0.020f * yScale, 0.08f),
                    new Vector3(side * 0.220f, -0.020f * yScale, -0.03f),
                    new Vector3(side * 0.080f, -0.015f * yScale, 0.02f),
                    bodyBase,
                    Vector3.up);
            }
            outAntMesh = bAnt.ToMesh(flatShadow ? "KoiShadowAnt_Mesh" : $"KoiSpecies{speciesIndex}Ant_Mesh");

            // 2. Mid Calico Trunk + Dorsal Fin + Pelvic Fins (local origin at anterior socket, z in [-0.19..+0.03])
            GhibliMeshBuilder bMid = new GhibliMeshBuilder();
            bMid.AddCylinderY(
                new Vector3(0f, 0f, -0.19f),
                0.22f,
                0.068f,
                0.120f,
                8,
                bodyBase,
                Quaternion.Euler(90f, 0f, 0f));
            if (!flatShadow)
            {
                Color32 midSaddle = speciesIndex == 2 ? slate : orange;
                bMid.AddBox(new Vector3(0f, 0.052f, -0.08f), new Vector3(0.14f, 0.055f, 0.13f), midSaddle);
                bMid.AddQuad(
                    new Vector3(0f, 0.07f, 0.01f),
                    new Vector3(0f, 0.145f, -0.04f),
                    new Vector3(0f, 0.125f, -0.15f),
                    new Vector3(0f, 0.055f, -0.17f),
                    bodyBase,
                    Vector3.right);
            }
            foreach (float side in new[] { -1f, 1f })
            {
                bMid.AddTri(
                    new Vector3(side * 0.06f, -0.02f * yScale, -0.04f),
                    new Vector3(side * 0.14f, -0.025f * yScale, -0.11f),
                    new Vector3(side * 0.05f, -0.02f * yScale, -0.14f),
                    bodyBase,
                    Vector3.up);
            }
            outMidMesh = bMid.ToMesh(flatShadow ? "KoiShadowMid_Mesh" : $"KoiSpecies{speciesIndex}Mid_Mesh");

            // 3. Posterior Peduncle + Wide Bilobed Flowing Caudal Fan-Tail (local origin at mid socket, z in [-0.30..+0.02])
            GhibliMeshBuilder bTail = new GhibliMeshBuilder();
            bTail.AddCylinderY(
                new Vector3(0f, 0f, -0.11f),
                0.13f,
                0.026f,
                0.066f,
                7,
                flatShadow ? shadowCol : saddlePrimary,
                Quaternion.Euler(90f, 0f, 0f));
            // Left & right flowing fan-tail lobes
            bTail.AddQuad(
                new Vector3(0f, 0f, -0.09f),
                new Vector3(-0.155f, 0.018f * yScale, -0.27f),
                new Vector3(-0.045f, 0.012f * yScale, -0.30f),
                new Vector3(0f, 0f, -0.21f),
                tailTint,
                Vector3.up);
            bTail.AddQuad(
                new Vector3(0f, 0f, -0.09f),
                new Vector3(0f, 0f, -0.21f),
                new Vector3(0.045f, 0.012f * yScale, -0.30f),
                new Vector3(0.155f, 0.018f * yScale, -0.27f),
                tailTint,
                Vector3.up);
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
            return new GhibliVividPondsManifestJson
            {
                ponds = new[]
                {
                    new VividPondZoneJson
                    {
                        id = "la_ca_quan_koi_pond",
                        name = "La Cà Quán Riverside Koi Garden Pond",
                        landmarkId = "la_ca_quan_cafe",
                        paletteType = "vivid_turquoise_koi_pond",
                        centerXZ = new[] { -529.5f, 399.5f },
                        radiusXZ = new[] { 4.5f, 3.4f },
                        yawRad = -0.48f,
                        groundDatumY = 47.20f,
                        waterSurfaceY = 47.82f,
                        clearBedDepthM = 0.58f,
                        currentDirXZ = new[] { -0.55f, -0.83f },
                        celShadowAngleRad = 2.35f,
                        fishSpecies = "kohaku_koi",
                        fishCount = 7,
                        fishBodyLengthM = 0.56f,
                        swimSpeedMps = 0.46f,
                        driftwoodLogs = new[] { new DriftwoodLogJson { localOffsetXZ = new[] { -1.35f, -0.95f }, lengthM = 2.35f, radiusM = 0.16f, yawRad = 0.62f, tiltRad = 0.06f } },
                        weir = new WeirStepJson { enabled = false }
                    },
                    new VividPondZoneJson
                    {
                        id = "tay_watermill_stream_weir_pool",
                        name = "Tày Watermill & Forge Clear Stream Pool & Stepped Weir",
                        landmarkId = "tay_watermill_forge",
                        paletteType = "clear_aqua_weir_stream",
                        centerXZ = new[] { -620.5f, 214.0f },
                        radiusXZ = new[] { 5.4f, 4.1f },
                        yawRad = 0.66f,
                        groundDatumY = 66.20f,
                        waterSurfaceY = 66.85f,
                        clearBedDepthM = 0.59f,
                        currentDirXZ = new[] { 0.62f, 0.78f },
                        celShadowAngleRad = -0.78f,
                        fishSpecies = "dappled_stream_fish",
                        fishCount = 6,
                        fishBodyLengthM = 0.49f,
                        swimSpeedMps = 0.54f,
                        eelgrassTuftCount = 18,
                        shorelineFoamArc = 0.85f,
                        driftwoodLogs = new[]
                        {
                            new DriftwoodLogJson { localOffsetXZ = new[] { 0.75f, -0.55f }, lengthM = 3.45f, radiusM = 0.22f, yawRad = -0.34f, tiltRad = -0.04f },
                            new DriftwoodLogJson { localOffsetXZ = new[] { 0.95f, -1.55f }, lengthM = 2.25f, radiusM = 0.14f, yawRad = -0.26f, tiltRad = 0.05f }
                        },
                        weir = new WeirStepJson { enabled = true, upstreamAngleRad = -0.82f, arcSpanRad = 1.36f, crestRiseM = 0.68f, stepCount = 2, foamBeadCount = 24 }
                    },
                    new VividPondZoneJson
                    {
                        id = "na_tong_stilt_spring_pond",
                        name = "Nà Tông Stilt Village Spring Pond",
                        landmarkId = "tay_homestead_west_1",
                        paletteType = "vivid_turquoise_koi_pond",
                        centerXZ = new[] { -614.4f, 288.9f },
                        radiusXZ = new[] { 4.3f, 3.4f },
                        yawRad = 0.52f,
                        groundDatumY = 66.20f,
                        waterSurfaceY = 66.80f,
                        clearBedDepthM = 0.54f,
                        currentDirXZ = new[] { 0.48f, 0.88f },
                        celShadowAngleRad = -2.10f,
                        fishSpecies = "kohaku_gold_koi",
                        fishCount = 6,
                        fishBodyLengthM = 0.54f,
                        swimSpeedMps = 0.44f,
                        driftwoodLogs = new[] { new DriftwoodLogJson { localOffsetXZ = new[] { 1.15f, 0.85f }, lengthM = 2.15f, radiusM = 0.15f, yawRad = -0.52f, tiltRad = 0.05f } },
                        weir = new WeirStepJson { enabled = false }
                    },
                    new VividPondZoneJson
                    {
                        id = "cay_neu_meadow_creek_pool",
                        name = "Cây Nêu Meadow Creek Crossing Pool",
                        landmarkId = "na_hang_camping",
                        paletteType = "clear_aqua_weir_stream",
                        centerXZ = new[] { -592.0f, 488.5f },
                        radiusXZ = new[] { 4.8f, 3.7f },
                        yawRad = -0.58f,
                        groundDatumY = 48.42f,
                        waterSurfaceY = 49.02f,
                        clearBedDepthM = 0.52f,
                        currentDirXZ = new[] { 0.55f, -0.83f },
                        celShadowAngleRad = 0.92f,
                        fishSpecies = "dappled_stream_fish",
                        fishCount = 5,
                        fishBodyLengthM = 0.47f,
                        swimSpeedMps = 0.52f,
                        eelgrassTuftCount = 16,
                        shorelineFoamArc = 0.82f,
                        driftwoodLogs = new[]
                        {
                            new DriftwoodLogJson { localOffsetXZ = new[] { -0.65f, 0.48f }, lengthM = 2.95f, radiusM = 0.19f, yawRad = 0.44f, tiltRad = -0.03f },
                            new DriftwoodLogJson { localOffsetXZ = new[] { 1.10f, -0.92f }, lengthM = 1.95f, radiusM = 0.13f, yawRad = -0.68f, tiltRad = 0.06f }
                        },
                        weir = new WeirStepJson { enabled = true, upstreamAngleRad = 0.86f, arcSpanRad = 1.20f, crestRiseM = 0.54f, stepCount = 2, foamBeadCount = 20 }
                    },
                    new VividPondZoneJson
                    {
                        id = "hao_nam_crystal_cove_shoal",
                        name = "Hào Nam Sheltered Crystal Cove Shoal",
                        landmarkId = "hao_nam_pier",
                        paletteType = "vivid_turquoise_koi_pond",
                        centerXZ = new[] { -246.5f, -291.0f },
                        radiusXZ = new[] { 5.8f, 4.5f },
                        yawRad = 0.72f,
                        groundDatumY = 90.85f,
                        waterSurfaceY = 92.03f,
                        clearBedDepthM = 0.68f,
                        isCoveShoal = true,
                        currentDirXZ = new[] { 0.42f, -0.91f },
                        celShadowAngleRad = 2.55f,
                        fishSpecies = "kohaku_koi",
                        fishCount = 8,
                        fishBodyLengthM = 0.58f,
                        swimSpeedMps = 0.48f,
                        driftwoodLogs = new[] { new DriftwoodLogJson { localOffsetXZ = new[] { -1.55f, 1.10f }, lengthM = 2.85f, radiusM = 0.18f, yawRad = 0.38f, tiltRad = 0.04f } },
                        weir = new WeirStepJson { enabled = false }
                    }
                }
            };
        }

        #endregion

        private void OnDestroy()
        {
            for (int i = 0; i < _ownedRuntimeObjects.Count; i++)
            {
                UnityEngine.Object obj = _ownedRuntimeObjects[i];
                if (obj == null) continue;
                if (Application.isPlaying)
                {
                    Destroy(obj);
                }
                else
                {
                    DestroyImmediate(obj);
                }
            }
            _ownedRuntimeObjects.Clear();
        }
    }
}
