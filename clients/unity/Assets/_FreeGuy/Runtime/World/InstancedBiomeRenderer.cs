using System;
using System.Collections.Generic;
using System.Globalization;
using FreeGuy.Gameplay;
using FreeGuy.Simulation;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// GPU-instanced Studio Ghibli / Kazuo Oga botanical, karst &amp; nocturnal firefly scatter system:
    /// - Broadleaf grand overlapping billowing canopy trees (~1,650–1,700 Poisson-spaced instances, distance-tiered ShadowCastingMode)
    /// - Blush-pink Hoa Ban flowering accent trees (~55–62 delicate highland accents, ~3.5% of canopy)
    /// - Clustered bamboo &amp; ancient Shan Tuyết tea groves (~850–920 instances, riverbanks &amp; hillsides)
    /// - Mossy shoreline &amp; gorge karst boulders (~780 instances, steep cliffs &amp; rocky ledges)
    /// - Wind-rippling Kazuo Oga meadow grass tufts (~15,000 instances, ShadowCastingMode.Off)
    /// - Ghibli wildflower clusters (~2,400 instances: warm-ivory daisies, golden buttercups &amp; soft lavender blossoms)
    /// - Tropical broad-leaf banana palms &amp; lush riverbank ferns (~450 instances framing Tày courtyards, watermill flume &amp; La Cà Quán)
    /// - Nocturnal spirit fireflies (~320 drifting warm chartreuse-gold motes over meadows &amp; streams when _FreeGuyDayFactor &lt; 0.65)
    /// Partitioned into 320m x 320m frustum-culled baked static LOD0/LOD1/Detail chunks plus instanced
    /// nocturnal fireflies, Komorebi canopy sunbeams &amp; sunlit pollen motes with zero per-frame managed heap allocations.
    /// </summary>
    public sealed class InstancedBiomeRenderer : MonoBehaviour
    {
        private const int MaxMatricesPerBatch = 1023;
        private const float ChunkSizeM = 200.0f;
        private const float GrassChunkSizeM = 45.0f;
        private const float DiagInvSqrt2 = 0.70710678f;

        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdSteadyWindLean = Shader.PropertyToID("_SteadyWindLean");
        private static readonly int IdUseBakedChunkPivot = Shader.PropertyToID("_UseBakedChunkPivot");
        private static readonly int IdDayFactor = Shader.PropertyToID("_FreeGuyDayFactor");
        private static readonly int IdWetness = Shader.PropertyToID("_FreeGuyWetness");
        private static readonly int IdSunDir = Shader.PropertyToID("_FreeGuySunDir");
        private static readonly int IdAtmosphereExtra = Shader.PropertyToID("_FreeGuyAtmosphereExtra");
        private static readonly int IdInteractorPos = Shader.PropertyToID("_FreeGuyInteractorPos");
        private static readonly int IdInteractorExtra0 = Shader.PropertyToID("_FreeGuyInteractorExtra0");
        private static readonly int IdInteractorExtra1 = Shader.PropertyToID("_FreeGuyInteractorExtra1");
        private static readonly int IdInteractorExtra2 = Shader.PropertyToID("_FreeGuyInteractorExtra2");

        private struct InstancedSubBatch
        {
            public Matrix4x4[] Matrices;
            public MaterialPropertyBlock PropertyBlock;
        }

        private sealed class BiomeChunk
        {
            public Bounds BoundsWS;
            public GameObject ChunkRoot;

            public MeshRenderer BroadleafLod0;
            public MeshRenderer HoaBanLod0;
            public MeshRenderer BambooLod0;
            public MeshRenderer KarstLod0;

            public MeshRenderer BroadleafLod1;
            public MeshRenderer HoaBanLod1;
            public MeshRenderer BambooLod1;
            public MeshRenderer KarstLod1;

            public MeshRenderer GrassDetail;
            public MeshRenderer WildflowerDetail;
            public MeshRenderer BananaPalmDetail;
            public MeshRenderer RiverbankFernDetail;

            public bool Lod0Visible;
            public bool Lod0ShadowOn;
            public bool Lod1Visible;
            public bool GrassVisible;
            public bool WildflowerVisible;
            public bool BananaFernVisible;

            public InstancedSubBatch[] GrassLod0Batches = Array.Empty<InstancedSubBatch>();
            public InstancedSubBatch[] FireflyBatches = Array.Empty<InstancedSubBatch>();
            public InstancedSubBatch[] KomorebiShaftBatches = Array.Empty<InstancedSubBatch>();
            public InstancedSubBatch[] SunlitPollenBatches = Array.Empty<InstancedSubBatch>();
        }

        private sealed class GrassFineChunk
        {
            public Bounds BoundsWS;
            public GameObject ChunkRoot;
            public MeshRenderer GrassDetail;
            public MeshRenderer WildflowerDetail;
            public bool GrassVisible;
            public bool WildflowerVisible;
            public InstancedSubBatch[] GrassLod0Batches = Array.Empty<InstancedSubBatch>();
        }

        private sealed class ChunkAccumulator
        {
            public float MinX;
            public float MaxX;
            public float MinZ;
            public float MaxZ;
            public float MinY = 9999f;
            public float MaxY = -9999f;

            public readonly List<Matrix4x4> BroadleafMatrices = new List<Matrix4x4>(128);
            public readonly List<Vector4> BroadleafColors = new List<Vector4>(128);
            public readonly List<byte> BroadleafVariants = new List<byte>(128);

            public readonly List<Matrix4x4> HoaBanMatrices = new List<Matrix4x4>(16);
            public readonly List<Vector4> HoaBanColors = new List<Vector4>(16);

            public readonly List<Matrix4x4> BambooMatrices = new List<Matrix4x4>(64);
            public readonly List<Vector4> BambooColors = new List<Vector4>(64);

            public readonly List<Matrix4x4> KarstMatrices = new List<Matrix4x4>(32);
            public readonly List<Vector4> KarstColors = new List<Vector4>(32);
            public readonly List<byte> KarstVariants = new List<byte>(32);

            public readonly List<Matrix4x4> GrassMatrices = new List<Matrix4x4>(512);
            public readonly List<Vector4> GrassColors = new List<Vector4>(512);

            public readonly List<Matrix4x4> WildflowerMatrices = new List<Matrix4x4>(64);
            public readonly List<Vector4> WildflowerColors = new List<Vector4>(64);

            public readonly List<Matrix4x4> BananaPalmMatrices = new List<Matrix4x4>(16);
            public readonly List<Vector4> BananaPalmColors = new List<Vector4>(16);

            public readonly List<Matrix4x4> RiverbankFernMatrices = new List<Matrix4x4>(24);
            public readonly List<Vector4> RiverbankFernColors = new List<Vector4>(24);

            public readonly List<Matrix4x4> FireflyMatrices = new List<Matrix4x4>(16);
            public readonly List<Vector4> FireflyColors = new List<Vector4>(16);

            public readonly List<Matrix4x4> KomorebiShaftMatrices = new List<Matrix4x4>(8);
            public readonly List<Vector4> KomorebiShaftColors = new List<Vector4>(8);

            public readonly List<Matrix4x4> SunlitPollenMatrices = new List<Matrix4x4>(16);
            public readonly List<Vector4> SunlitPollenColors = new List<Vector4>(16);

            public int TotalCount =>
                BroadleafMatrices.Count +
                HoaBanMatrices.Count +
                BambooMatrices.Count +
                KarstMatrices.Count +
                GrassMatrices.Count +
                WildflowerMatrices.Count +
                BananaPalmMatrices.Count +
                RiverbankFernMatrices.Count +
                FireflyMatrices.Count +
                KomorebiShaftMatrices.Count +
                SunlitPollenMatrices.Count;

            public void ExpandY(float yMin, float yMax)
            {
                if (yMin < MinY) MinY = yMin;
                if (yMax > MaxY) MaxY = yMax;
            }
        }

        private struct CanopyCrownCandidate
        {
            public float X;
            public float GroundY;
            public float CrownY;
            public float Z;
            public float CrownRadiusM;
            public byte Kind; // 0 = broadleaf, 1 = hoa_ban, 2 = bamboo
            public float PriorityScore;
            public float Seed;
        }

        private struct MeadowClearingZone
        {
            public Vector2 CenterXZ;
            public float InnerRadiusM;
            public float OuterRadiusM;
            public float GrassBoost;
        }

        private struct TropicalFrameAnchor
        {
            public Vector2 CenterXZ;
            public float InnerRadiusM;
            public float OuterRadiusM;
            public bool PreferFerns;
        }

        private struct RoadSegment2D
        {
            public Vector2 A;
            public Vector2 B;
            public Vector2 AB;
            public float LenSq;
            public float HalfClearTreeM;
            public float HalfClearGrassM;
            public float MinX;
            public float MaxX;
            public float MinZ;
            public float MaxZ;
        }

        private struct ExclusionCircle2D
        {
            public Vector2 Center;
            public float RadiusTreeSq;
            public float RadiusGrassSq;
        }

        private struct ExclusionBox2D
        {
            public float MinX;
            public float MaxX;
            public float MinZ;
            public float MaxZ;
            public bool BlockGrass;
        }

        private struct PaddyParcelPolygon2D
        {
            public Vector2[] Vertices;
            public Vector2[] EdgeAB;
            public float[] EdgeLenSq;
            public float[] EdgeLen;
            public float MinX;
            public float MaxX;
            public float MinZ;
            public float MaxZ;
            public float WaterSurfaceY;
            public float BundRidgeHeightM;
            public int Seed;
        }

        [SerializeField] private TextAsset fieldsSpecJsonAsset;
        [SerializeField] private Mesh broadleafMesh;
        [SerializeField] private Material broadleafMaterial;
        [SerializeField] private Mesh hoaBanMesh;
        [SerializeField] private Material hoaBanMaterial;
        [SerializeField] private Mesh bambooMesh;
        [SerializeField] private Material bambooMaterial;
        [SerializeField] private Mesh karstMesh;
        [SerializeField] private Material karstMaterial;
        [SerializeField] private Mesh grassTuftMesh;
        [SerializeField] private Material grassTuftMaterial;
        [SerializeField] private Mesh wildflowerMesh;
        [SerializeField] private Material wildflowerMaterial;
        [SerializeField] private Mesh bananaPalmMesh;
        [SerializeField] private Material bananaPalmMaterial;
        [SerializeField] private Mesh riverbankFernMesh;
        [SerializeField] private Material riverbankFernMaterial;
        [SerializeField] private Mesh fireflyMesh;
        [SerializeField] private Material fireflyMaterial;
        [SerializeField] private Mesh komorebiShaftMesh;
        [SerializeField] private Material komorebiShaftMaterial;
        [SerializeField] private Mesh sunlitPollenMesh;
        [SerializeField] private Material sunlitPollenMaterial;

        [SerializeField] private float maxTreeCullDistanceM = 1650.0f;
        [SerializeField] private float maxGrassCullDistanceM = 230.0f;
        [SerializeField] private float maxWildflowerCullDistanceM = 210.0f;
        [SerializeField] private float maxBananaFernCullDistanceM = 960.0f;
        [SerializeField] private float maxFireflyCullDistanceM = 250.0f;
        [SerializeField] private float maxKomorebiCullDistanceM = 460.0f;
        [SerializeField] private float maxPollenCullDistanceM = 175.0f;

        private int _targetMaxGrassTufts = 50000;
        private int _targetKomorebiShafts = 140;
        private int _targetSunlitPollen = 260;
        private float _grassSwayAmplitude = 0.46f;
        private float _steadyPrevailingLeanM = 0.28f;
        private float _whiteTipHeightScale = 1.15f;
        private Vector2[] _customHeroGrovesXZ;
        private float _shadowTreeDistM = 210.0f;
        private float _lodSplitDistM = 190.0f;
        private float _grassLod0DistM = 52.0f;
        private readonly List<BiomeChunk> _chunks = new List<BiomeChunk>(64);
        private readonly List<GrassFineChunk> _grassChunks = new List<GrassFineChunk>(256);
        private readonly List<Mesh> _bakedChunkMeshes = new List<Mesh>(512);
        private readonly List<Material> _bakedChunkMaterials = new List<Material>(8);
        private readonly Plane[] _frustumPlanes = new Plane[6];
        private Camera _cachedMainCamera;

        private Mesh[] _broadleafVariantMeshes;
        private Mesh[] _broadleafLod1VariantMeshes;
        private Mesh[] _karstVariantMeshes;
        private Mesh _broadleafLod1Mesh;
        private Mesh _hoaBanLod1Mesh;
        private Mesh _bambooLod1Mesh;
        private Mesh _karstLod1Mesh;

        private PlayerAvatarController _cachedPlayerAvatar;
        private SimulationAgentManager _cachedAgentManager;
        private bool _interactorRefsProbed;
        private bool _hasManualInteractorOverride;
        private Vector4 _manualInteractorVec;
        private Mesh _grassLod1Mesh;

        private Material _broadleafBakedMat;
        private Material _hoaBanBakedMat;
        private Material _bambooBakedMat;
        private Material _karstBakedMat;
        private Material _grassBakedMat;
        private Material _wildflowerBakedMat;
        private Material _bananaBakedMat;
        private Material _fernBakedMat;

        public int TotalInstanceCount { get; private set; }
        public int BroadleafInstanceCount { get; private set; }
        public int HoaBanInstanceCount { get; private set; }
        public int BambooInstanceCount { get; private set; }
        public int KarstInstanceCount { get; private set; }
        public int TreeLod0VertexCount { get; private set; }
        public int TreeLod0TriangleCount { get; private set; }
        public int TreeLod0DrawCallCount { get; private set; }
        public int GrassInstanceCount { get; private set; }
        public int WildflowerInstanceCount { get; private set; }
        public int BananaFernInstanceCount { get; private set; }
        public int FireflyInstanceCount { get; private set; }
        public int KomorebiShaftInstanceCount { get; private set; }
        public int SunlitPollenInstanceCount { get; private set; }
        public int PaddyParcelCount { get; private set; }
        public int BundGrassInstanceCount { get; private set; }
        public int BundWildflowerInstanceCount { get; private set; }

        public void SetFieldsSpecJson(TextAsset specAsset)
        {
            fieldsSpecJsonAsset = specAsset;
        }

        public void ConfigureSharedBreezeAndKomorebi(
            int maxGrassHigh = 52000,
            int maxShaftsHigh = 140,
            int pollenCount = 260,
            float grassBendAmplitude = 0.46f,
            Vector2[] heroKomorebiGrovesXZ = null,
            float steadyPrevailingLeanM = 0.28f,
            float whiteTipHeightScale = 1.15f)
        {
            if (maxGrassHigh > 0) _targetMaxGrassTufts = Mathf.Clamp(maxGrassHigh, 4000, 65000);
            if (maxShaftsHigh > 0) _targetKomorebiShafts = Mathf.Clamp(maxShaftsHigh, 24, 240);
            if (pollenCount >= 0) _targetSunlitPollen = Mathf.Clamp(pollenCount, 0, 512);
            if (whiteTipHeightScale > 0.5f) _whiteTipHeightScale = Mathf.Clamp(whiteTipHeightScale, 0.85f, 1.50f);
            if (heroKomorebiGrovesXZ != null && heroKomorebiGrovesXZ.Length > 0)
            {
                _customHeroGrovesXZ = heroKomorebiGrovesXZ;
            }
            if (steadyPrevailingLeanM >= 0.0f)
            {
                _steadyPrevailingLeanM = Mathf.Clamp(steadyPrevailingLeanM, 0.0f, 0.65f);
                if (grassTuftMaterial != null) grassTuftMaterial.SetFloat(IdSteadyWindLean, _steadyPrevailingLeanM);
                if (_grassBakedMat != null) _grassBakedMat.SetFloat(IdSteadyWindLean, _steadyPrevailingLeanM);
            }
            if (grassBendAmplitude > 0.01f)
            {
                _grassSwayAmplitude = grassBendAmplitude;
                if (grassTuftMaterial != null)
                {
                    grassTuftMaterial.SetFloat("_SwayAmplitude", _grassSwayAmplitude);
                }
                if (_grassBakedMat != null)
                {
                    _grassBakedMat.SetFloat("_SwayAmplitude", _grassSwayAmplitude);
                }
            }
        }

        public void ConfigureFromSharedManifest(BreezeAndKomorebiManifest sharedSpec)
        {
            if (sharedSpec == null)
            {
                return;
            }

            int rawGrass = sharedSpec.meadowScatter != null ? sharedSpec.meadowScatter.highMaxGrassTufts : 52000;
            int maxGrass = Mathf.Max(48000, rawGrass);
            int maxShafts = sharedSpec.komorebi != null ? sharedSpec.komorebi.maxShaftsHigh : 136;
            int pollenCount = sharedSpec.komorebi != null ? sharedSpec.komorebi.pollenMoteCount : 260;
            float grassBend = sharedSpec.windField != null ? Mathf.Max(0.44f, sharedSpec.windField.grassQuadraticBendM) : 0.46f;

            Vector2[] heroGroves = null;
            if (sharedSpec.komorebi != null &&
                sharedSpec.komorebi.komorebiGroves != null &&
                sharedSpec.komorebi.komorebiGroves.Length > 0)
            {
                SharedKomorebiGroveZone[] srcGroves = sharedSpec.komorebi.komorebiGroves;
                heroGroves = new Vector2[srcGroves.Length];
                for (int i = 0; i < srcGroves.Length; i++)
                {
                    heroGroves[i] = srcGroves[i] != null ? srcGroves[i].CenterXZ : Vector2.zero;
                }
            }

            ConfigureSharedBreezeAndKomorebi(maxGrass, maxShafts, pollenCount, grassBend, heroGroves, 0.28f, 1.15f);
        }

        public void SetQualityLevel(int level)
        {
            if (level <= 0)
            {
                maxTreeCullDistanceM = 920.0f;
                maxGrassCullDistanceM = 0.0f;
                maxWildflowerCullDistanceM = 0.0f;
                maxBananaFernCullDistanceM = 320.0f;
                maxFireflyCullDistanceM = 120.0f;
                maxKomorebiCullDistanceM = 190.0f;
                maxPollenCullDistanceM = 0.0f;
                _shadowTreeDistM = 0.0f;
                _lodSplitDistM = 115.0f;
                _grassLod0DistM = 0.0f;
            }
            else if (level == 1)
            {
                maxTreeCullDistanceM = 1080.0f;
                maxGrassCullDistanceM = 135.0f;
                maxWildflowerCullDistanceM = 115.0f;
                maxBananaFernCullDistanceM = 480.0f;
                maxFireflyCullDistanceM = 160.0f;
                maxKomorebiCullDistanceM = 250.0f;
                maxPollenCullDistanceM = 95.0f;
                _shadowTreeDistM = 0.0f;
                _lodSplitDistM = 145.0f;
                _grassLod0DistM = 32.0f;
            }
            else
            {
                maxTreeCullDistanceM = 1650.0f;
                maxGrassCullDistanceM = 230.0f;
                maxWildflowerCullDistanceM = 210.0f;
                maxBananaFernCullDistanceM = 960.0f;
                maxFireflyCullDistanceM = 250.0f;
                maxKomorebiCullDistanceM = 460.0f;
                maxPollenCullDistanceM = 175.0f;
                _shadowTreeDistM = 520.0f;
                _lodSplitDistM = 260.0f;
                _grassLod0DistM = 52.0f;
            }
        }

        public static void SetFoliageRoleKeyword(Material m, string activeKeyword)
        {
            if (m == null) return;
            m.DisableKeyword("_GHIBLI_FOLIAGE_TREE");
            m.DisableKeyword("_GHIBLI_FOLIAGE_GRASS");
            m.DisableKeyword("_GHIBLI_FOLIAGE_WILDFLOWER");
            m.DisableKeyword("_GHIBLI_FOLIAGE_FIREFLY");
            if (!string.IsNullOrEmpty(activeKeyword))
            {
                m.EnableKeyword(activeKeyword);
            }
        }

        public static void ConfigureMeadowGrassMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.SetFloat("_SwayAmplitude", 0.46f);
            m.SetFloat("_SteadyWindLean", 0.28f);
            m.SetFloat("_IsWildflower", 0.0f);
            m.SetFloat("_IsFirefly", 0.0f);
            m.SetFloat("_IsGroundFoliage", 1.0f);
            m.SetFloat("_SrcBlend", (float)BlendMode.One);
            m.SetFloat("_DstBlend", (float)BlendMode.Zero);
            m.SetFloat("_ZWrite", 1.0f);
            m.SetFloat("_CullMode", 0.0f);
            SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_GRASS");
        }

        public static void ConfigureWildflowerMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.SetFloat("_SwayAmplitude", 0.40f);
            m.SetFloat("_SteadyWindLean", 0.22f);
            m.SetFloat("_IsWildflower", 1.0f);
            m.SetFloat("_IsFirefly", 0.0f);
            m.SetFloat("_IsGroundFoliage", 1.0f);
            m.SetFloat("_SrcBlend", (float)BlendMode.One);
            m.SetFloat("_DstBlend", (float)BlendMode.Zero);
            m.SetFloat("_ZWrite", 1.0f);
            m.SetFloat("_CullMode", 0.0f);
            SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_WILDFLOWER");
        }

        public static void ConfigureBananaPalmMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.SetColor("_BacklitColor", new Color(0.659f, 0.875f, 0.306f, 1f)); // #a8df4e sunlit tàu lá chuối translucency
            m.SetFloat("_SwayAmplitude", 0.42f);
            m.SetFloat("_IsWildflower", 0.0f);
            m.SetFloat("_IsFirefly", 0.0f);
            m.SetFloat("_IsGroundFoliage", 0.0f);
            m.SetFloat("_SrcBlend", (float)BlendMode.One);
            m.SetFloat("_DstBlend", (float)BlendMode.Zero);
            m.SetFloat("_ZWrite", 1.0f);
            m.SetFloat("_CullMode", 0.0f);
            SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_TREE");
        }

        public static void ConfigureRiverbankFernMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.SetColor("_BacklitColor", new Color(0.72f, 0.92f, 0.38f, 1f));
            m.SetFloat("_SwayAmplitude", 0.34f);
            m.SetFloat("_SteadyWindLean", 0.08f);
            m.SetFloat("_IsWildflower", 0.0f);
            m.SetFloat("_IsFirefly", 0.0f);
            m.SetFloat("_IsGroundFoliage", 1.0f);
            m.SetFloat("_SrcBlend", (float)BlendMode.One);
            m.SetFloat("_DstBlend", (float)BlendMode.Zero);
            m.SetFloat("_ZWrite", 1.0f);
            m.SetFloat("_CullMode", 0.0f);
            SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_GRASS");
        }

        public static void ConfigureFireflyMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.SetFloat("_SwayAmplitude", 0.0f);
            m.SetFloat("_IsWildflower", 0.0f);
            m.SetFloat("_IsFirefly", 1.0f);
            m.SetFloat("_IsGroundFoliage", 0.0f);
            m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
            m.SetFloat("_DstBlend", (float)BlendMode.One);
            m.SetFloat("_ZWrite", 0.0f);
            m.SetFloat("_CullMode", 0.0f);
            m.renderQueue = (int)RenderQueue.Transparent + 20;
            SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_FIREFLY");
        }

        public static void ConfigureKomorebiShaftMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.SetFloat("_ShaftOpacity", 0.145f);
            m.SetFloat("_FresnelPower", 1.65f);
            m.SetFloat("_LeafShutterSpeed", 0.48f);
            m.SetFloat("_TyndallMistBoost", 0.42f);
            m.SetFloat("_RainSuppressionScale", 1.25f);
            m.SetFloat("_NearFadeStart", 1.5f);
            m.SetFloat("_NearFadeEnd", 6.0f);
            m.SetFloat("_IsPollenMote", 0.0f);
            m.renderQueue = (int)RenderQueue.Transparent + 8;
        }

        public static void ConfigureSunlitPollenMaterial(Material m)
        {
            if (m == null) return;
            m.enableInstancing = true;
            m.SetFloat("_IsPollenMote", 1.0f);
            m.SetFloat("_TyndallMistBoost", 0.35f);
            m.SetFloat("_RainSuppressionScale", 1.25f);
            m.renderQueue = (int)RenderQueue.Transparent + 14;
        }

        public void SetInteractorPosition(Vector3 worldPos, float partingRadiusM = 1.80f)
        {
            _hasManualInteractorOverride = partingRadiusM > 0.05f;
            _manualInteractorVec = _hasManualInteractorOverride
                ? new Vector4(worldPos.x, worldPos.y, worldPos.z, partingRadiusM)
                : Vector4.zero;
            Shader.SetGlobalVector(IdInteractorPos, _manualInteractorVec);
        }

        public void SetInteractorPositionCsv(string xyzRadiusCsv)
        {
            if (string.IsNullOrWhiteSpace(xyzRadiusCsv))
            {
                ClearInteractorOverride();
                return;
            }

            string trimmed = xyzRadiusCsv.Trim();
            if (string.Equals(trimmed, "clear", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(trimmed, "off", StringComparison.OrdinalIgnoreCase))
            {
                ClearInteractorOverride();
                return;
            }

            string[] parts = trimmed.Split(',');
            if (parts.Length < 3)
            {
                return;
            }

            if (!float.TryParse(parts[0].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out float x) ||
                !float.TryParse(parts[1].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out float y) ||
                !float.TryParse(parts[2].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out float z))
            {
                return;
            }

            float radius = 1.85f;
            if (parts.Length >= 4)
            {
                float.TryParse(parts[3].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out radius);
            }

            SetInteractorPosition(new Vector3(x, y, z), radius);
        }

        public void ClearInteractorOverride()
        {
            _hasManualInteractorOverride = false;
            _manualInteractorVec = Vector4.zero;
        }

        private void EnsureMeshesAndMaterials()
        {
            Shader foliageShader = Shader.Find("FreeGuy/GhibliFoliageInstanced");
            if (foliageShader == null)
            {
                foliageShader = Shader.Find("Universal Render Pipeline/Lit");
            }
            Shader komorebiShader = Shader.Find("FreeGuy/GhibliKomorebiShaft");

            if (_broadleafVariantMeshes == null || _broadleafVariantMeshes.Length < 3 || _broadleafVariantMeshes[0] == null)
            {
                DestroyVariantMeshArray(ref _broadleafVariantMeshes);
                _broadleafVariantMeshes = new[]
                {
                    BuildBroadleafTreeVariantMesh(0), // Wide spreading Chò chỉ umbrella canopy (9x14)
                    BuildBroadleafTreeVariantMesh(1), // 3-Tiered Sau sau highland canopy (9x14)
                    BuildBroadleafTreeVariantMesh(2)  // Plush rounded highland dome canopy (9x14)
                };
            }
            if (broadleafMesh == null || !broadleafMesh.name.StartsWith("GhibliBroadleaf9x14", StringComparison.Ordinal))
            {
                broadleafMesh = _broadleafVariantMeshes[0];
            }
            if (hoaBanMesh == null || hoaBanMesh.name != "GhibliHoaBan9x14_Mesh")
            {
                hoaBanMesh = BuildHoaBanSmoothTreeMesh();
            }
            if (bambooMesh == null)        bambooMesh        = NaHangLandmarkSynthesizer.BuildBambooAndTeaClumpMesh();

            if (_karstVariantMeshes == null || _karstVariantMeshes.Length < 2 || _karstVariantMeshes[0] == null)
            {
                DestroyVariantMeshArray(ref _karstVariantMeshes);
                _karstVariantMeshes = new[]
                {
                    BuildSteppedKarstOutcropMesh(0), // Stepped horizontal limestone cliff stratum shelf
                    BuildSteppedKarstOutcropMesh(1)  // Angular fractured cliff-toe talus & bank buttress
                };
            }
            if (karstMesh == null || !karstMesh.name.StartsWith("SteppedKarstOutcrop", StringComparison.Ordinal))
            {
                karstMesh = _karstVariantMeshes[0];
            }
            if (grassTuftMesh == null || grassTuftMesh.name != "FeatheryGhibliGrass_Mesh")
            {
                grassTuftMesh = BuildGrassBladeClusterMesh();
            }
            if (wildflowerMesh == null)    wildflowerMesh    = BuildWildflowerClusterMesh();
            if (bananaPalmMesh == null || bananaPalmMesh.name != "VnBananaGrove3Stem_Mesh")
            {
                bananaPalmMesh = BuildBananaPalmClusterMesh();
            }
            if (riverbankFernMesh == null) riverbankFernMesh = BuildRiverbankFernClusterMesh();
            if (fireflyMesh == null)       fireflyMesh       = BuildSpiritFireflyClusterMesh();
            if (komorebiShaftMesh == null) komorebiShaftMesh = BuildKomorebiShaftClusterMesh();
            if (sunlitPollenMesh == null)  sunlitPollenMesh  = BuildSunlitPollenMoteMesh();

            if (broadleafMaterial == null && foliageShader != null)
            {
                broadleafMaterial = new Material(foliageShader) { name = "Runtime_BroadleafMat", enableInstancing = true };
                broadleafMaterial.SetFloat("_SwayAmplitude", 0.34f);
            }
            if (broadleafMaterial != null)
            {
                broadleafMaterial.SetFloat("_CullMode", 2.0f);
                SetFoliageRoleKeyword(broadleafMaterial, "_GHIBLI_FOLIAGE_TREE");
            }

            if (hoaBanMaterial == null && foliageShader != null)
            {
                hoaBanMaterial = new Material(foliageShader) { name = "Runtime_HoaBanMat", enableInstancing = true };
                hoaBanMaterial.SetColor("_BacklitColor", new Color(1.0f, 0.85f, 0.90f, 1f));
                hoaBanMaterial.SetFloat("_SwayAmplitude", 0.30f);
            }
            if (hoaBanMaterial != null)
            {
                hoaBanMaterial.SetFloat("_CullMode", 2.0f);
                SetFoliageRoleKeyword(hoaBanMaterial, "_GHIBLI_FOLIAGE_TREE");
            }

            if (bambooMaterial == null && foliageShader != null)
            {
                bambooMaterial = new Material(foliageShader) { name = "Runtime_BambooMat", enableInstancing = true };
                bambooMaterial.SetFloat("_SwayAmplitude", 0.45f);
            }
            if (bambooMaterial != null)
            {
                bambooMaterial.SetFloat("_CullMode", 2.0f);
                SetFoliageRoleKeyword(bambooMaterial, "_GHIBLI_FOLIAGE_TREE");
            }

            if (karstMaterial == null && foliageShader != null)
            {
                karstMaterial = new Material(foliageShader) { name = "Runtime_KarstMat", enableInstancing = true };
                karstMaterial.SetFloat("_SwayAmplitude", 0.0f);
            }
            if (karstMaterial != null)
            {
                karstMaterial.SetFloat("_CullMode", 2.0f);
                SetFoliageRoleKeyword(karstMaterial, "_GHIBLI_FOLIAGE_TREE");
            }

            if (grassTuftMaterial == null && foliageShader != null)
            {
                grassTuftMaterial = new Material(foliageShader) { name = "Runtime_MeadowGrassMat" };
                ConfigureMeadowGrassMaterial(grassTuftMaterial);
            }
            if (grassTuftMaterial != null)
            {
                grassTuftMaterial.enableInstancing = true;
                grassTuftMaterial.SetFloat("_CullMode", 0.0f);
                grassTuftMaterial.SetFloat("_IsGroundFoliage", 1.0f);
                grassTuftMaterial.SetFloat("_SwayAmplitude", _grassSwayAmplitude);
                grassTuftMaterial.SetFloat(IdSteadyWindLean, _steadyPrevailingLeanM);
                SetFoliageRoleKeyword(grassTuftMaterial, "_GHIBLI_FOLIAGE_GRASS");
            }

            if (wildflowerMaterial == null && foliageShader != null)
            {
                wildflowerMaterial = new Material(foliageShader) { name = "Runtime_WildflowerMat" };
                ConfigureWildflowerMaterial(wildflowerMaterial);
            }
            if (wildflowerMaterial != null)
            {
                wildflowerMaterial.SetFloat("_CullMode", 0.0f);
                wildflowerMaterial.SetFloat("_IsGroundFoliage", 1.0f);
                wildflowerMaterial.SetFloat("_SwayAmplitude", Mathf.Max(0.38f, _grassSwayAmplitude * 0.86f));
                wildflowerMaterial.SetFloat(IdSteadyWindLean, _steadyPrevailingLeanM * 0.78f);
                SetFoliageRoleKeyword(wildflowerMaterial, "_GHIBLI_FOLIAGE_WILDFLOWER");
            }

            if (bananaPalmMaterial == null && foliageShader != null)
            {
                bananaPalmMaterial = new Material(foliageShader) { name = "Runtime_BananaPalmMat" };
                ConfigureBananaPalmMaterial(bananaPalmMaterial);
            }
            else if (bananaPalmMaterial != null)
            {
                bananaPalmMaterial.enableInstancing = true;
                bananaPalmMaterial.SetColor("_BacklitColor", new Color(0.659f, 0.875f, 0.306f, 1f));
                bananaPalmMaterial.SetFloat("_SwayAmplitude", 0.42f);
                bananaPalmMaterial.SetFloat("_CullMode", 0.0f);
                bananaPalmMaterial.SetFloat("_IsGroundFoliage", 0.0f);
                SetFoliageRoleKeyword(bananaPalmMaterial, "_GHIBLI_FOLIAGE_TREE");
            }

            if (riverbankFernMaterial == null && foliageShader != null)
            {
                riverbankFernMaterial = new Material(foliageShader) { name = "Runtime_RiverbankFernMat" };
                ConfigureRiverbankFernMaterial(riverbankFernMaterial);
            }
            if (riverbankFernMaterial != null)
            {
                riverbankFernMaterial.SetFloat("_CullMode", 0.0f);
                riverbankFernMaterial.SetFloat("_IsGroundFoliage", 1.0f);
                riverbankFernMaterial.SetFloat(IdSteadyWindLean, 0.08f);
                SetFoliageRoleKeyword(riverbankFernMaterial, "_GHIBLI_FOLIAGE_GRASS");
            }

            if (fireflyMaterial == null && foliageShader != null)
            {
                fireflyMaterial = new Material(foliageShader) { name = "Runtime_SpiritFireflyMat" };
                ConfigureFireflyMaterial(fireflyMaterial);
            }
            else if (fireflyMaterial != null)
            {
                fireflyMaterial.SetFloat("_CullMode", 0.0f);
                fireflyMaterial.SetFloat("_IsGroundFoliage", 0.0f);
                SetFoliageRoleKeyword(fireflyMaterial, "_GHIBLI_FOLIAGE_FIREFLY");
            }

            if (komorebiShaftMaterial == null && komorebiShader != null)
            {
                komorebiShaftMaterial = new Material(komorebiShader) { name = "Runtime_KomorebiShaftMat" };
                ConfigureKomorebiShaftMaterial(komorebiShaftMaterial);
            }
            else if (komorebiShaftMaterial != null)
            {
                ConfigureKomorebiShaftMaterial(komorebiShaftMaterial);
            }

            if (sunlitPollenMaterial == null && komorebiShader != null)
            {
                sunlitPollenMaterial = new Material(komorebiShader) { name = "Runtime_SunlitPollenMat" };
                ConfigureSunlitPollenMaterial(sunlitPollenMaterial);
            }
            else if (sunlitPollenMaterial != null)
            {
                ConfigureSunlitPollenMaterial(sunlitPollenMaterial);
            }

            if (_broadleafLod1VariantMeshes == null || _broadleafLod1VariantMeshes.Length < 3 || _broadleafLod1VariantMeshes[0] == null)
            {
                DestroyVariantMeshArray(ref _broadleafLod1VariantMeshes);
                _broadleafLod1VariantMeshes = new[]
                {
                    BuildBroadleafTreeLod1SmoothMesh(0, floweringHoaBan: false),
                    BuildBroadleafTreeLod1SmoothMesh(1, floweringHoaBan: false),
                    BuildBroadleafTreeLod1SmoothMesh(2, floweringHoaBan: false)
                };
            }
            _broadleafLod1Mesh = _broadleafLod1VariantMeshes[0];
            if (_hoaBanLod1Mesh == null || _hoaBanLod1Mesh.name != "GhibliHoaBanLod1_Mesh")
            {
                DestroyUnityObject(_hoaBanLod1Mesh);
                _hoaBanLod1Mesh = BuildBroadleafTreeLod1SmoothMesh(2, floweringHoaBan: true);
            }
            if (_bambooLod1Mesh == null)    _bambooLod1Mesh    = NaHangLandmarkSynthesizer.BuildBambooClumpLod1Mesh();
            if (_karstLod1Mesh == null || _karstLod1Mesh.name != "SteppedKarstOutcropLod1_Mesh")
            {
                DestroyUnityObject(_karstLod1Mesh);
                _karstLod1Mesh = BuildSteppedKarstOutcropLod1Mesh();
            }
            if (_grassLod1Mesh == null)     _grassLod1Mesh     = BuildGrassBladeLod1ClusterMesh();

            DestroyBakedChunkMaterials();
            _broadleafBakedMat  = CloneBakedChunkMaterial(broadleafMaterial);
            _hoaBanBakedMat     = CloneBakedChunkMaterial(hoaBanMaterial);
            _bambooBakedMat     = CloneBakedChunkMaterial(bambooMaterial);
            _karstBakedMat      = CloneBakedChunkMaterial(karstMaterial);
            _grassBakedMat      = CloneBakedChunkMaterial(grassTuftMaterial);
            _wildflowerBakedMat = CloneBakedChunkMaterial(wildflowerMaterial);
            _bananaBakedMat     = CloneBakedChunkMaterial(bananaPalmMaterial);
            _fernBakedMat       = CloneBakedChunkMaterial(riverbankFernMaterial);
        }

        private Material CloneBakedChunkMaterial(Material src)
        {
            if (src == null) return null;
            Material cloned = new Material(src)
            {
                name = src.name + "_BakedChunk",
                enableInstancing = false
            };
            cloned.SetFloat(IdUseBakedChunkPivot, 1.0f);
            _bakedChunkMaterials.Add(cloned);
            return cloned;
        }

        private void DestroyBakedChunkMaterials()
        {
            for (int i = 0; i < _bakedChunkMaterials.Count; i++)
            {
                DestroyUnityObject(_bakedChunkMaterials[i]);
            }
            _bakedChunkMaterials.Clear();
            _broadleafBakedMat = null;
            _hoaBanBakedMat = null;
            _bambooBakedMat = null;
            _karstBakedMat = null;
            _grassBakedMat = null;
            _wildflowerBakedMat = null;
            _bananaBakedMat = null;
            _fernBakedMat = null;
        }

        private void DestroyChunkHierarchy()
        {
            for (int i = 0; i < _chunks.Count; i++)
            {
                if (_chunks[i].ChunkRoot != null)
                {
                    DestroyUnityObject(_chunks[i].ChunkRoot);
                }
            }
            _chunks.Clear();

            for (int i = 0; i < _grassChunks.Count; i++)
            {
                if (_grassChunks[i].ChunkRoot != null)
                {
                    DestroyUnityObject(_grassChunks[i].ChunkRoot);
                }
            }
            _grassChunks.Clear();

            for (int i = 0; i < _bakedChunkMeshes.Count; i++)
            {
                DestroyUnityObject(_bakedChunkMeshes[i]);
            }
            _bakedChunkMeshes.Clear();
        }

        private static void DestroyVariantMeshArray(ref Mesh[] arr)
        {
            if (arr == null) return;
            for (int i = 0; i < arr.Length; i++)
            {
                DestroyUnityObject(arr[i]);
            }
            arr = null;
        }

        private void OnDisable()
        {
            Shader.SetGlobalVector(IdInteractorPos, Vector4.zero);
            Shader.SetGlobalVector(IdInteractorExtra0, Vector4.zero);
            Shader.SetGlobalVector(IdInteractorExtra1, Vector4.zero);
            Shader.SetGlobalVector(IdInteractorExtra2, Vector4.zero);
        }

        private void OnDestroy()
        {
            OnDisable();
            DestroyChunkHierarchy();
            DestroyBakedChunkMaterials();
            DestroyVariantMeshArray(ref _broadleafVariantMeshes);
            DestroyVariantMeshArray(ref _broadleafLod1VariantMeshes);
            DestroyVariantMeshArray(ref _karstVariantMeshes);
            _broadleafLod1Mesh = null;
            DestroyUnityObject(_hoaBanLod1Mesh);
            DestroyUnityObject(_bambooLod1Mesh);
            DestroyUnityObject(_karstLod1Mesh);
            DestroyUnityObject(_grassLod1Mesh);
            _hoaBanLod1Mesh = null;
            _bambooLod1Mesh = null;
            _karstLod1Mesh = null;
            _grassLod1Mesh = null;
        }

        private static void DestroyUnityObject(UnityEngine.Object obj)
        {
            if (obj == null) return;
            if (Application.isPlaying)
            {
                Destroy(obj);
            }
            else
            {
                DestroyImmediate(obj);
            }
        }

        public void BuildChunksFromScatterMap(Texture2D scatterMap, WorldHeightSampler heightSampler)
        {
            BuildChunksFromScatterMap(scatterMap, heightSampler, null);
        }

        public void BuildChunksFromScatterMap(
            Texture2D scatterMap,
            WorldHeightSampler heightSampler,
            WorldVectorsManifest manifest)
        {
            DestroyChunkHierarchy();
            TotalInstanceCount = 0;
            BroadleafInstanceCount = 0;
            HoaBanInstanceCount = 0;
            BambooInstanceCount = 0;
            KarstInstanceCount = 0;
            TreeLod0VertexCount = 0;
            TreeLod0TriangleCount = 0;
            TreeLod0DrawCallCount = 0;
            GrassInstanceCount = 0;
            WildflowerInstanceCount = 0;
            BananaFernInstanceCount = 0;
            FireflyInstanceCount = 0;
            KomorebiShaftInstanceCount = 0;
            SunlitPollenInstanceCount = 0;
            PaddyParcelCount = 0;
            BundGrassInstanceCount = 0;
            BundWildflowerInstanceCount = 0;

            if (scatterMap == null || heightSampler == null)
            {
                return;
            }

            if (manifest != null && manifest.breeze_and_komorebi != null)
            {
                ConfigureFromSharedManifest(manifest.breeze_and_komorebi);
            }

            EnsureMeshesAndMaterials();

            float worldW = heightSampler.WorldWidthM;
            float worldD = heightSampler.WorldDepthM;
            float halfW = worldW * 0.5f;
            float halfD = worldD * 0.5f;
            int cols = Mathf.Max(1, Mathf.CeilToInt(worldW / ChunkSizeM));
            int rows = Mathf.Max(1, Mathf.CeilToInt(worldD / ChunkSizeM));

            ChunkAccumulator[] grid = new ChunkAccumulator[rows * cols];
            for (int r = 0; r < rows; r++)
            {
                float zMin = -halfD + r * ChunkSizeM;
                float zMax = Mathf.Min(halfD, zMin + ChunkSizeM);
                for (int c = 0; c < cols; c++)
                {
                    float xMin = -halfW + c * ChunkSizeM;
                    float xMax = Mathf.Min(halfW, xMin + ChunkSizeM);
                    grid[r * cols + c] = new ChunkAccumulator
                    {
                        MinX = xMin,
                        MaxX = xMax,
                        MinZ = zMin,
                        MaxZ = zMax
                    };
                }
            }

            ChunkAccumulator GetChunkAt(float wx, float wz)
            {
                int cx = Mathf.Clamp(Mathf.FloorToInt((wx + halfW) / ChunkSizeM), 0, cols - 1);
                int rz = Mathf.Clamp(Mathf.FloorToInt((wz + halfD) / ChunkSizeM), 0, rows - 1);
                return grid[rz * cols + cx];
            }

            // Dedicated 45m x 45m fine-grain grid for meadow grass & wildflowers so 15-blade LOD0 tufts
            // stay strictly inside the foreground radius (~32-48m) instead of lighting up entire 200m chunks!
            int grassCols = Mathf.Max(1, Mathf.CeilToInt(worldW / GrassChunkSizeM));
            int grassRows = Mathf.Max(1, Mathf.CeilToInt(worldD / GrassChunkSizeM));
            ChunkAccumulator[] grassGrid = new ChunkAccumulator[grassRows * grassCols];
            for (int r = 0; r < grassRows; r++)
            {
                float zMin = -halfD + r * GrassChunkSizeM;
                float zMax = Mathf.Min(halfD, zMin + GrassChunkSizeM);
                for (int c = 0; c < grassCols; c++)
                {
                    float xMin = -halfW + c * GrassChunkSizeM;
                    float xMax = Mathf.Min(halfW, xMin + GrassChunkSizeM);
                    grassGrid[r * grassCols + c] = new ChunkAccumulator
                    {
                        MinX = xMin,
                        MaxX = xMax,
                        MinZ = zMin,
                        MaxZ = zMax
                    };
                }
            }

            ChunkAccumulator GetGrassChunkAt(float wx, float wz)
            {
                int cx = Mathf.Clamp(Mathf.FloorToInt((wx + halfW) / GrassChunkSizeM), 0, grassCols - 1);
                int rz = Mathf.Clamp(Mathf.FloorToInt((wz + halfD) / GrassChunkSizeM), 0, grassRows - 1);
                return grassGrid[rz * grassCols + cx];
            }

            RoadSegment2D[] roadSegments = BuildRoadSpillwayAndSightlineSegments(manifest);
            ExclusionCircle2D[] landmarkCircles = BuildLandmarkAndCameraClearanceCircles(manifest);
            ExclusionBox2D[] exclusionBoxes = BuildStructuralExclusionBoxes();
            MeadowClearingZone[] clearings = BuildFocalMeadowClearings(worldW, worldD, manifest);
            PaddyParcelPolygon2D[] paddyParcels = LoadPaddyParcels(heightSampler);
            PaddyParcelCount = paddyParcels.Length;

            float marginX = halfW - 8.0f;
            float marginZ = halfD - 8.0f;
            float spanX = marginX * 2.0f;
            float spanZ = marginZ * 2.0f;

            // =========================================================================
            // Pass 1: Quasi-Random Halton(2, 3) + O(1) Spatial-Hash Poisson Forest Scatter
            //   Fewer trees (~45% fewer instances & shadow casters) with grand ~1.75-1.95x wider
            //   overlapping Studio Ghibli billowing canopies forming a continuous forest blanket,
            //   plus 100% flooded Nà paddy, courtyard, road, river, pond & landmark clearance!
            // =========================================================================
            const int treeCandidates = 22000;
            const int maxBroadleafCount = 1700;
            const int maxHoaBanCount = 62;
            const int maxBambooCount = 920;
            const int targetBananaCount = 1200;

            int placedBroadleaf = 0;
            int placedHoaBan = 0;
            int placedBamboo = 0;
            int placedBananas = 0;
            List<CanopyCrownCandidate> canopyCrowns = new List<CanopyCrownCandidate>(2048);
            Vector2[] activeHeroGroves = (_customHeroGrovesXZ != null && _customHeroGrovesXZ.Length > 0)
                ? _customHeroGrovesXZ
                : HeroKomorebiGrovesXZ;

            // O(1) startup-only spatial hash grid for Poisson minimum trunk spacing across the valley
            const float poissonCellM = 12.0f;
            int pCols = Mathf.Max(1, Mathf.CeilToInt(worldW / poissonCellM));
            int pRows = Mathf.Max(1, Mathf.CeilToInt(worldD / poissonCellM));
            int[] pGridHead = new int[pCols * pRows];
            for (int gi = 0; gi < pGridHead.Length; gi++) pGridHead[gi] = -1;
            List<Vector2> pTreePos = new List<Vector2>(maxBroadleafCount + maxHoaBanCount + maxBambooCount + 64);
            List<byte> pTreeKind = new List<byte>(maxBroadleafCount + maxHoaBanCount + maxBambooCount + 64);
            List<int> pGridNext = new List<int>(maxBroadleafCount + maxHoaBanCount + maxBambooCount + 64);

            bool IsTooCloseToPlacedTree(float x, float z, float minCanopyDist, float minBambooDist, byte candKind)
            {
                int cx = Mathf.Clamp(Mathf.FloorToInt((x + halfW) / poissonCellM), 0, pCols - 1);
                int cz = Mathf.Clamp(Mathf.FloorToInt((z + halfD) / poissonCellM), 0, pRows - 1);
                float canopySq = minCanopyDist * minCanopyDist;
                float bambooSq = minBambooDist * minBambooDist;
                for (int dz = -1; dz <= 1; dz++)
                {
                    int rz = cz + dz;
                    if (rz < 0 || rz >= pRows) continue;
                    int rowOff = rz * pCols;
                    for (int dx = -1; dx <= 1; dx++)
                    {
                        int rx = cx + dx;
                        if (rx < 0 || rx >= pCols) continue;
                        int node = pGridHead[rowOff + rx];
                        while (node >= 0)
                        {
                            Vector2 other = pTreePos[node];
                            float ddx = x - other.x;
                            float ddz = z - other.y;
                            byte otherKind = pTreeKind[node];
                            float reqSq = (candKind == 2 || otherKind == 2) ? bambooSq : canopySq;
                            if (ddx * ddx + ddz * ddz < reqSq)
                            {
                                return true;
                            }
                            node = pGridNext[node];
                        }
                    }
                }
                return false;
            }

            void RecordPlacedTree(float x, float z, byte kind)
            {
                int cx = Mathf.Clamp(Mathf.FloorToInt((x + halfW) / poissonCellM), 0, pCols - 1);
                int cz = Mathf.Clamp(Mathf.FloorToInt((z + halfD) / poissonCellM), 0, pRows - 1);
                int cell = cz * pCols + cx;
                int newIdx = pTreePos.Count;
                pTreePos.Add(new Vector2(x, z));
                pTreeKind.Add(kind);
                pGridNext.Add(pGridHead[cell]);
                pGridHead[cell] = newIdx;
            }

            for (int idx = 1; idx <= treeCandidates; idx++)
            {
                if (placedBroadleaf >= maxBroadleafCount &&
                    placedHoaBan >= maxHoaBanCount &&
                    placedBamboo >= maxBambooCount &&
                    placedBananas >= targetBananaCount)
                {
                    break;
                }

                float px = -marginX + Halton(idx, 2) * spanX;
                float pz = -marginZ + Halton(idx, 3) * spanZ;

                // Keep all trees, bamboo & banana palms 100% outside flooded Nà paddy water & narrow bờ ruộng bunds
                float paddySignedInset = -9999f;
                float paddyEdgeDist = 9999f;
                if (paddyParcels.Length > 0 &&
                    EvaluatePaddySignedInset(px, pz, paddyParcels, out paddySignedInset, out paddyEdgeDist, out _) &&
                    paddySignedInset > -2.50f)
                {
                    continue;
                }

                float y = heightSampler.SampleTerrainHeight(px, pz);
                float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
                if (y < waterY + 1.05f)
                {
                    continue;
                }

                // 8-directional water & scatterMap road/pad perimeter check (strictly widened below for grand broadleaf crowns!)
                if (!IsDryAround(heightSampler, px, pz, 4.2f, 0.75f))
                {
                    continue;
                }
                if (!SampleScatterClearance(scatterMap, worldW, worldD, halfW, halfD, px, pz, 4.2f, out Color density))
                {
                    continue;
                }
                if (IsBlockedByExclusions(px, pz, isTree: true, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
                {
                    continue;
                }

                Vector3 n = heightSampler.SampleTerrainNormal(px, pz);
                if (n.y < 0.50f)
                {
                    continue;
                }

                EvaluateClearingFactor(px, pz, clearings, out float clearingOpenness, out float marginBand, out _);
                if (clearingOpenness > 0.64f)
                {
                    continue;
                }

                float h1 = Hash11(idx * 17 + 131);
                float h2 = Hash11(idx * 31 + 477);
                float h3 = Hash11(idx * 53 + 919);

                float groveMacro = SampleCpuFbm(px * 0.012f + 2.5f, pz * 0.012f - 6.2f);
                float yawDeg = h1 * 360.0f;
                float tiltXDeg = (h2 - 0.5f) * 4.5f + n.z * 4.0f;
                float tiltZDeg = (h3 - 0.5f) * 4.5f - n.x * 4.0f;
                Quaternion rot = Quaternion.Euler(tiltXDeg, yawDeg, tiltZDeg);

                bool nearTailraceBank = !heightSampler.IsUpstreamOfDam(px, pz) && (y < waterY + 14.5f);
                bool nearReservoirCove = heightSampler.IsUpstreamOfDam(px, pz) && (y < waterY + 12.0f);
                bool nearPaddyOuterMargin = paddyEdgeDist <= 18.0f;

                // (a) Clustered Bamboo (Tre / Bương) & Shan Tuyết Tea Groves along riverbanks, cove shores & field footslopes
                float bambooAffinity = density.g * 1.18f
                    + (nearTailraceBank || nearReservoirCove ? 0.26f : 0f)
                    + (nearPaddyOuterMargin ? 0.22f : 0f)
                    + marginBand * 0.22f;
                if (placedBamboo < maxBambooCount &&
                    n.y >= 0.58f &&
                    bambooAffinity > 0.34f &&
                    h3 > 0.58f &&
                    h1 < bambooAffinity * 1.02f &&
                    !IsTooCloseToPlacedTree(px, pz, minCanopyDist: 6.2f, minBambooDist: 8.8f, candKind: 2))
                {
                    float sc = 1.10f + h2 * 0.62f;
                    Vector3 scaleVec = new Vector3(sc, sc * (0.90f + h1 * 0.18f), sc);
                    ChunkAccumulator chunk = GetChunkAt(px, pz);
                    chunk.BambooMatrices.Add(Matrix4x4.TRS(new Vector3(px, y, pz), rot, scaleVec));
                    chunk.BambooColors.Add(ComputeBambooTintLinear(h1, h2));
                    chunk.ExpandY(y - 0.9f, y + 9.4f * scaleVec.y);
                    placedBamboo++;
                    RecordPlacedTree(px, pz, 2);
                    canopyCrowns.Add(new CanopyCrownCandidate
                    {
                        X = px,
                        GroundY = y,
                        CrownY = y + 5.8f * scaleVec.y,
                        Z = pz,
                        CrownRadiusM = 2.65f * sc,
                        Kind = 2,
                        PriorityScore = ComputeKomorebiCrownPriority(px, pz, marginBand, 2, h2, activeHeroGroves),
                        Seed = h1
                    });
                    continue;
                }

                // (b) Restrained blush-pink Hoa Ban highland accents (~3.5% of grand canopy on hillside margins & overlooks)
                float forestSignal = density.r * (0.76f + groveMacro * 0.52f) - clearingOpenness * 0.65f;
                float minCanopySpacingM = Mathf.Lerp(12.2f, 9.8f, Mathf.Clamp01((forestSignal - 0.25f) * 1.35f));
                bool uplandSlope = (y - waterY) > 10.5f;
                bool marginBlossom = uplandSlope && paddySignedInset <= -5.80f && (
                    (marginBand > 0.38f && density.r > 0.22f && h2 > 0.91f && h3 < 0.42f) ||
                    (forestSignal > 0.42f && h2 > 0.968f && h3 < 0.48f));
                if (placedHoaBan < maxHoaBanCount &&
                    n.y >= 0.58f &&
                    marginBlossom &&
                    IsDryAround(heightSampler, px, pz, 6.2f, 0.75f) &&
                    SampleScatterClearance(scatterMap, worldW, worldD, halfW, halfD, px, pz, 6.4f, out _) &&
                    !IsTooCloseToPlacedTree(px, pz, minCanopySpacingM, 6.4f, candKind: 1))
                {
                    float scXZ = 1.18f + h1 * 0.48f;
                    float scY = scXZ * (0.86f + h3 * 0.18f);
                    Vector3 scaleVec = new Vector3(scXZ, scY, scXZ);
                    ChunkAccumulator chunk = GetChunkAt(px, pz);
                    chunk.HoaBanMatrices.Add(Matrix4x4.TRS(new Vector3(px, y, pz), rot, scaleVec));
                    chunk.HoaBanColors.Add(ComputeHoaBanTintLinear(h1, h3));
                    chunk.ExpandY(y - 1.2f, y + 12.8f * scY);
                    placedHoaBan++;
                    RecordPlacedTree(px, pz, 1);
                    canopyCrowns.Add(new CanopyCrownCandidate
                    {
                        X = px,
                        GroundY = y,
                        CrownY = y + 7.2f * scY,
                        Z = pz,
                        CrownRadiusM = 4.40f * scXZ,
                        Kind = 1,
                        PriorityScore = ComputeKomorebiCrownPriority(px, pz, marginBand, 1, h3, activeHeroGroves),
                        Seed = h1
                    });
                    continue;
                }

                // (c) Lush Interlocking Tropical Canopy Groves:
                //     On warm humid valley floors & village/stream/field margins (y < 82m), replace ~30% of
                //     broadleaf slots with authentic clumping 3-stem Vietnamese Banana Groves & Bamboo!
                if (density.r > 0.20f &&
                    forestSignal > 0.24f &&
                    h1 < Mathf.Min(0.96f, forestSignal * 1.42f))
                {
                    if (y < 82.0f && (placedBananas < targetBananaCount || placedBamboo < maxBambooCount))
                    {
                        float valleyWarmth = Mathf.Clamp01((82.0f - y) / 34.0f);
                        float replaceProb = 0.24f + 0.14f * valleyWarmth
                            + (nearTailraceBank || nearReservoirCove ? 0.15f : 0f)
                            + (nearPaddyOuterMargin ? 0.22f : 0f)
                            + marginBand * 0.16f;
                        float hTrop = Hash11(idx * 89 + 617);
                        if (hTrop < Mathf.Min(0.68f, replaceProb))
                        {
                            bool chooseBanana = placedBananas < targetBananaCount && (h2 < 0.78f || placedBamboo >= maxBambooCount);
                            if (chooseBanana && n.y >= 0.54f)
                            {
                                float bSc = 0.90f + h2 * 0.48f;
                                Vector3 bScaleVec = new Vector3(bSc, bSc * (0.94f + h3 * 0.18f), bSc);
                                Quaternion bRot = Quaternion.Euler(n.z * 5.5f, yawDeg, -n.x * 5.5f);
                                ChunkAccumulator bChunk = GetChunkAt(px, pz);
                                bChunk.BananaPalmMatrices.Add(Matrix4x4.TRS(new Vector3(px, y, pz), bRot, bScaleVec));
                                bChunk.BananaPalmColors.Add(ComputeBananaFernTintLinear(h1, h2));
                                bChunk.ExpandY(y - 0.9f, y + 4.9f * bScaleVec.y);
                                placedBananas++;
                                continue;
                            }
                            if (placedBamboo < maxBambooCount &&
                                n.y >= 0.56f &&
                                !IsTooCloseToPlacedTree(px, pz, minCanopyDist: 6.2f, minBambooDist: 8.8f, candKind: 2))
                            {
                                float bmSc = 1.10f + h2 * 0.60f;
                                Vector3 bmScaleVec = new Vector3(bmSc, bmSc * (0.90f + h1 * 0.18f), bmSc);
                                ChunkAccumulator bmChunk = GetChunkAt(px, pz);
                                bmChunk.BambooMatrices.Add(Matrix4x4.TRS(new Vector3(px, y, pz), rot, bmScaleVec));
                                bmChunk.BambooColors.Add(ComputeBambooTintLinear(h1, h2));
                                bmChunk.ExpandY(y - 0.9f, y + 9.4f * bmScaleVec.y);
                                placedBamboo++;
                                RecordPlacedTree(px, pz, 2);
                                continue;
                            }
                        }
                    }

                    if (placedBroadleaf < maxBroadleafCount &&
                        paddySignedInset <= -5.80f &&
                        IsDryAround(heightSampler, px, pz, 6.2f, 0.75f) &&
                        SampleScatterClearance(scatterMap, worldW, worldD, halfW, halfD, px, pz, 6.4f, out _) &&
                        !IsTooCloseToPlacedTree(px, pz, minCanopySpacingM, 6.4f, candKind: 0))
                    {
                        byte treeVariant;
                        if (h3 > 0.84f || (marginBand > 0.28f && (idx % 3 == 1)))
                        {
                            treeVariant = 1; // Grand 3-tiered Sau sau highland silhouette
                        }
                        else if (groveMacro > 0.50f ? (h2 < 0.58f) : (idx % 3 == 0))
                        {
                            treeVariant = 0; // Grand wide-spreading Chò chỉ billowing umbrella canopy
                        }
                        else
                        {
                            treeVariant = 2; // Lush ancient Totoro/Nghiến billowing cauliflower dome
                        }

                        // ~1.75-1.95x wider overlapping billowing crowns with organic height/width undulation!
                        float scXZ = 1.24f + Mathf.Min(0.68f, (forestSignal - 0.20f) * 0.45f + h2 * 0.44f);
                        float scY = scXZ * ((treeVariant == 1)
                            ? (0.88f + h3 * 0.24f)
                            : ((treeVariant == 0) ? (0.76f + h3 * 0.20f) : (0.82f + h3 * 0.22f)));
                        ChunkAccumulator chunk = GetChunkAt(px, pz);
                        chunk.BroadleafMatrices.Add(Matrix4x4.TRS(new Vector3(px, y, pz), rot, new Vector3(scXZ, scY, scXZ)));
                        chunk.BroadleafColors.Add(ComputeBroadleafTintLinear(h1, h2, h3, groveMacro, marginBand, y - waterY));
                        chunk.BroadleafVariants.Add(treeVariant);
                        chunk.ExpandY(y - 1.4f, y + 13.8f * scY);
                        placedBroadleaf++;
                        RecordPlacedTree(px, pz, 0);
                        canopyCrowns.Add(new CanopyCrownCandidate
                        {
                            X = px,
                            GroundY = y,
                            CrownY = y + ((treeVariant == 1) ? 8.2f : 7.6f) * scY,
                            Z = pz,
                            CrownRadiusM = ((treeVariant == 0) ? 5.20f : 4.65f) * scXZ,
                            Kind = 0,
                            PriorityScore = ComputeKomorebiCrownPriority(px, pz, marginBand, 0, h2, activeHeroGroves),
                            Seed = h3
                        });
                    }
                }
            }

            BroadleafInstanceCount = placedBroadleaf;
            HoaBanInstanceCount = placedHoaBan;
            BambooInstanceCount = placedBamboo;

            // =========================================================================
            // Pass 2: Stepped Angular Karst Cliff Stratum & Cliff-Toe Talus Outcrops
            //         Yaw-aligned to slope contours (Atan2(-n.z, n.x)) & tucked into cliffs!
            // =========================================================================
            const int karstCandidates = 11500;
            const int maxKarstCount = 480;
            int placedKarst = 0;

            for (int idx = 1; idx <= karstCandidates && placedKarst < maxKarstCount; idx++)
            {
                float px = -marginX + Halton(idx, 5) * spanX;
                float pz = -marginZ + Halton(idx, 7) * spanZ;

                if (paddyParcels.Length > 0 &&
                    EvaluatePaddySignedInset(px, pz, paddyParcels, out float karstInset0, out _, out _) &&
                    karstInset0 > -3.40f)
                {
                    continue;
                }

                float y = heightSampler.SampleTerrainHeight(px, pz);
                float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
                float aboveWater = y - waterY;
                if (aboveWater < -0.15f)
                {
                    continue;
                }

                float u = Mathf.Clamp01((px + halfW) / worldW);
                float v = Mathf.Clamp01((pz + halfD) / worldD);
                Color centerScatter = scatterMap.GetPixelBilinear(u, v);
                bool isRockyShore = aboveWater >= -0.10f && aboveWater <= 2.25f;

                // Keep roads, dam embankment, spillway, sightlines & landmark courtyards 100% clear of outcrops
                if (IsBlockedByExclusions(px, pz, isTree: true, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
                {
                    continue;
                }
                if (!isRockyShore && (centerScatter.r + centerScatter.g + centerScatter.b + centerScatter.a) < 0.04f)
                {
                    continue;
                }

                Vector3 n = heightSampler.SampleTerrainNormal(px, pz);
                float horizSlopeLen = Mathf.Sqrt(n.x * n.x + n.z * n.z);
                if (horizSlopeLen < 0.36f)
                {
                    // Reject flat meadows & gentle open tan hillsides (prevents polka-dotted boulders on bare slopes!)
                    continue;
                }

                // Strictly gate karst outcrops to genuine steep limestone cliff ledges, true upslope cliff-toe talus, or steep rocky gorge banks!
                bool steepKarstCliff = n.y >= 0.18f && n.y < 0.54f && aboveWater > 0.55f && (centerScatter.a > 0.25f || n.y < 0.44f);
                bool cliffToeTalus = false;
                if (!steepKarstCliff && n.y >= 0.50f && n.y < 0.72f && aboveWater > 0.55f)
                {
                    // Require an actual towering steep cliff face directly upslope (never scatter on bare open hillsides!)
                    float upX = Mathf.Clamp(px - (n.x / horizSlopeLen) * 13.5f, -marginX, marginX);
                    float upZ = Mathf.Clamp(pz - (n.z / horizSlopeLen) * 13.5f, -marginZ, marginZ);
                    Vector3 upN = heightSampler.SampleTerrainNormal(upX, upZ);
                    float upY = heightSampler.SampleTerrainHeight(upX, upZ);
                    cliffToeTalus = upN.y < 0.50f && (upY - y) > 8.5f;
                }
                bool rockyBankLedge = isRockyShore && n.y >= 0.26f && n.y < 0.58f;

                if (!steepKarstCliff && !cliffToeTalus && !rockyBankLedge)
                {
                    continue;
                }

                float h1 = Hash11(idx * 29 + 701);
                float h2 = Hash11(idx * 43 + 211);
                float keepProb = steepKarstCliff ? 0.42f : (cliffToeTalus ? 0.36f : 0.26f);
                if (h1 > keepProb)
                {
                    continue;
                }

                float scXZ = 0.88f + h2 * 1.18f;
                float scY = scXZ * (0.78f + h1 * 0.44f);
                // Align long stratum shelf (local Z) along terrain contour & projection (local +X) outward downslope!
                float contourYawDeg = Mathf.Atan2(-n.z, n.x) * Mathf.Rad2Deg + (h2 - 0.5f) * 13.0f;
                Quaternion rot = Quaternion.Euler((h1 - 0.5f) * 5.0f, contourYawDeg, (h2 - 0.5f) * 4.5f);

                float tuckM = steepKarstCliff ? (0.68f * scXZ) : (cliffToeTalus ? (0.44f * scXZ) : (0.34f * scXZ));
                float placeX = px - (n.x / horizSlopeLen) * tuckM;
                float placeZ = pz - (n.z / horizSlopeLen) * tuckM;
                if (IsBlockedByExclusions(placeX, placeZ, isTree: true, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
                {
                    continue;
                }
                if (paddyParcels.Length > 0 &&
                    EvaluatePaddySignedInset(placeX, placeZ, paddyParcels, out float karstInset1, out _, out _) &&
                    karstInset1 > -3.40f)
                {
                    continue;
                }

                float sinkY = steepKarstCliff ? -0.36f : -0.22f;
                byte karstVar = (steepKarstCliff || (rockyBankLedge && h1 > 0.42f)) ? (byte)0 : (byte)1;

                ChunkAccumulator chunk = GetChunkAt(placeX, placeZ);
                chunk.KarstMatrices.Add(Matrix4x4.TRS(new Vector3(placeX, y + sinkY, placeZ), rot, new Vector3(scXZ, scY, scXZ)));
                float shade = 0.90f + h2 * 0.20f;
                chunk.KarstColors.Add(new Vector4(shade, shade * 1.01f, shade * 0.99f, 1.0f));
                chunk.KarstVariants.Add(karstVar);
                chunk.ExpandY(y - 4.9f * scY, y + 3.4f * scY);
                placedKarst++;
            }
            KarstInstanceCount = placedKarst;

            // =========================================================================
            // Pass 3: "The Wind Rises" Velvety Meadow Grass Sea (~50,000 15-blade tufts)
            // =========================================================================
            int maxGrassTufts = _targetMaxGrassTufts;
            int placedGrass = 0;
            int grassHaltonIdx = 1;

            // 3A: Lush country-lane flanking grass borders (Ref 7 Kiki: tall swaying grass framing two-track sandy lanes)
            for (int lp = 0; lp < CountryLanePolylinesXZ.Length && placedGrass < maxGrassTufts; lp++)
            {
                Vector2[] poly = CountryLanePolylinesXZ[lp];
                for (int seg = 0; seg < poly.Length - 1 && placedGrass < maxGrassTufts; seg++)
                {
                    Vector2 a = poly[seg];
                    Vector2 b = poly[seg + 1];
                    Vector2 ab = b - a;
                    float segLen = ab.magnitude;
                    if (segLen < 0.5f) continue;
                    Vector2 tang = ab / segLen;
                    Vector2 perp = new Vector2(-tang.y, tang.x);
                    int vergeSamples = Mathf.CeilToInt(segLen * 5.2f);
                    for (int s = 0; s < vergeSamples && placedGrass < maxGrassTufts; s++, grassHaltonIdx++)
                    {
                        float t = Halton(grassHaltonIdx, 2);
                        float side = (s % 2 == 0) ? 1.0f : -1.0f;
                        float lat = 2.02f + Halton(grassHaltonIdx, 3) * 4.4f;
                        Vector2 pt = Vector2.Lerp(a, b, t) + perp * (side * lat);
                        if (Mathf.Abs(pt.x) > marginX || Mathf.Abs(pt.y) > marginZ) continue;

                        float r1 = Hash11(grassHaltonIdx * 23 + 71);
                        float r2 = Hash11(grassHaltonIdx * 47 + 211);
                        TryPlaceGrassTuft(
                            pt.x, pt.y, r1, r2, 1.04f,
                            scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                            roadSegments, landmarkCircles, exclusionBoxes, paddyParcels, GetGrassChunkAt, ref placedGrass);
                    }
                }
            }

            // 3A-bis: Delicate cropped grassy bờ ruộng bund perimeters (|edgeDist| <= 0.65m, Ref 4 Totoro)
            if (paddyParcels.Length > 0 && placedGrass < maxGrassTufts)
            {
                BundGrassInstanceCount = PlacePaddyBundShortGrass(
                    paddyParcels,
                    heightSampler,
                    roadSegments,
                    landmarkCircles,
                    exclusionBoxes,
                    marginX,
                    marginZ,
                    GetGrassChunkAt,
                    maxGrassTufts,
                    ref placedGrass,
                    ref grassHaltonIdx);
            }

            // 3B: Continuous velvety grass sea across focal sunlit clearings & Tày foothill terraces
            for (int cIdx = 0; cIdx < clearings.Length && placedGrass < maxGrassTufts; cIdx++)
            {
                MeadowClearingZone zone = clearings[cIdx];
                float rMax = zone.OuterRadiusM * 1.12f;
                int samples = Mathf.RoundToInt(rMax * rMax * 1.18f * zone.GrassBoost);

                for (int s = 0; s < samples && placedGrass < maxGrassTufts; s++, grassHaltonIdx++)
                {
                    float dx = (Halton(grassHaltonIdx, 2) * 2.0f - 1.0f) * rMax;
                    float dz = (Halton(grassHaltonIdx, 3) * 2.0f - 1.0f) * rMax;
                    float dist = Mathf.Sqrt(dx * dx + dz * dz);
                    if (dist > rMax) continue;

                    float px = zone.CenterXZ.x + dx;
                    float pz = zone.CenterXZ.y + dz;
                    if (Mathf.Abs(px) > marginX || Mathf.Abs(pz) > marginZ) continue;

                    float r1 = Hash11(grassHaltonIdx * 23 + 53);
                    float r2 = Hash11(grassHaltonIdx * 47 + 197);
                    float patchFbm = SampleCpuFbm(px * 0.042f + 3.1f, pz * 0.042f - 2.7f);
                    float edgeT = Mathf.Clamp01((dist - zone.InnerRadiusM * 0.84f) / Mathf.Max(1.0f, rMax - zone.InnerRadiusM * 0.84f));
                    float keepProb = (1.0f - edgeT * edgeT * 0.88f) * (0.68f + 0.48f * patchFbm);
                    if (r1 > keepProb) continue;

                    TryPlaceGrassTuft(
                        px, pz, r1, r2, 1.04f - edgeT * 0.22f,
                        scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                        roadSegments, landmarkCircles, exclusionBoxes, paddyParcels, GetGrassChunkAt, ref placedGrass);
                }
            }

            // 3C: Valley-wide sunlit hillside grass waves
            const int driftCandidates = 96000;
            for (int k = 1; k <= driftCandidates && placedGrass < maxGrassTufts; k++, grassHaltonIdx++)
            {
                float px = -marginX + Halton(grassHaltonIdx, 2) * spanX;
                float pz = -marginZ + Halton(grassHaltonIdx, 3) * spanZ;

                float patchVal = SampleCpuFbm(px * 0.026f + 11.4f, pz * 0.026f - 7.9f);
                if (patchVal < 0.30f) continue;

                float r1 = Hash11(grassHaltonIdx * 19 + 91);
                if (r1 > (patchVal - 0.24f) * 2.25f) continue;

                float r2 = Hash11(grassHaltonIdx * 37 + 283);
                TryPlaceGrassTuft(
                    px, pz, r1, r2, 0.98f,
                    scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                    roadSegments, landmarkCircles, exclusionBoxes, paddyParcels, GetGrassChunkAt, ref placedGrass);
            }
            GrassInstanceCount = placedGrass;

            // =========================================================================
            // Pass 4: Studio Ghibli Wind-Combed Wildflower Drifts, Kiki Poppy Borders
            //         & Totoro Bờ Ruộng Bund Buttercup/Daisy Rims (~6,800 clusters)
            //   - Ref 1 (Wind Rises): Lacy creamy-white crests (#f8faf0, 1.15x tall) + salmon-rose cosmos (#f29b8e)
            //   - Ref 4 (Totoro): Golden buttercups (#f5cc54) & white daisies (#f8faf0) along bờ ruộng bunds
            //   - Ref 6 (Howl): Alpine flower sea with golden buttercups (#f5cc54) & violet lupines (#8974c9)
            //   - Ref 7 (Kiki): Scarlet poppies (#e64536) & cosmos flanking two-track country lanes!
            // =========================================================================
            const int maxWildflowers = 6800;
            int placedWildflowers = 0;
            int wfSeedIdx = 1;

            // 4A: Kiki's Delivery Service (Ref 7) Scarlet Poppy & Cosmos Borders along Country Lanes
            for (int lp = 0; lp < CountryLanePolylinesXZ.Length && placedWildflowers < 1450; lp++)
            {
                Vector2[] poly = CountryLanePolylinesXZ[lp];
                for (int seg = 0; seg < poly.Length - 1 && placedWildflowers < 1450; seg++)
                {
                    Vector2 a = poly[seg];
                    Vector2 b = poly[seg + 1];
                    Vector2 ab = b - a;
                    float segLen = ab.magnitude;
                    if (segLen < 0.5f) continue;
                    Vector2 tang = ab / segLen;
                    Vector2 perp = new Vector2(-tang.y, tang.x);
                    int borderSamples = Mathf.CeilToInt(segLen * 3.8f);
                    for (int s = 0; s < borderSamples && placedWildflowers < 1450; s++, wfSeedIdx++)
                    {
                        float t = Halton(wfSeedIdx, 3);
                        float side = (s % 2 == 0) ? 1.0f : -1.0f;
                        float lat = 2.05f + Mathf.Pow(Halton(wfSeedIdx, 5), 0.78f) * 3.85f;
                        Vector2 pt = Vector2.Lerp(a, b, t) + perp * (side * lat);
                        if (Mathf.Abs(pt.x) > marginX || Mathf.Abs(pt.y) > marginZ) continue;

                        float r1 = Hash11(wfSeedIdx * 31 + 433);
                        float r2 = Hash11(wfSeedIdx * 59 + 827);
                        float r3 = Hash11(wfSeedIdx * 73 + 151);
                        TryPlaceWildflowerCluster(
                            pt.x, pt.y, r1, r2, r3,
                            preferCountryLanePoppy: true,
                            _whiteTipHeightScale,
                            scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                            roadSegments, landmarkCircles, exclusionBoxes, paddyParcels, GetGrassChunkAt, ref placedWildflowers);
                    }
                }
            }

            // 4A-bis: My Neighbor Totoro (Ref 4) Golden Buttercup (#f5cc54) & White Daisy (#f8faf0) Bờ Ruộng Bund Perimeters
            if (paddyParcels.Length > 0 && placedWildflowers < maxWildflowers)
            {
                BundWildflowerInstanceCount = PlacePaddyBundWildflowers(
                    paddyParcels,
                    heightSampler,
                    roadSegments,
                    landmarkCircles,
                    exclusionBoxes,
                    marginX,
                    marginZ,
                    GetGrassChunkAt,
                    maxWildflowers,
                    ref placedWildflowers,
                    ref wfSeedIdx);
            }

            // 4B: Wind-combed FBM wildflower swaths (driftFreqXZ = [0.055, 0.11]) across focal sunlit clearings
            Vector2 windCombDir = new Vector2(0.82f, -0.57f).normalized;
            for (int cIdx = 0; cIdx < clearings.Length && placedWildflowers < 5350; cIdx++)
            {
                MeadowClearingZone zone = clearings[cIdx];
                float rMax = zone.OuterRadiusM * 1.02f;
                int wfSamples = Mathf.RoundToInt(rMax * rMax * 0.74f * zone.GrassBoost);

                for (int s = 0; s < wfSamples && placedWildflowers < 5350; s++, wfSeedIdx++)
                {
                    float dx = (Halton(wfSeedIdx, 3) * 2.0f - 1.0f) * rMax;
                    float dz = (Halton(wfSeedIdx, 5) * 2.0f - 1.0f) * rMax;
                    float dist = Mathf.Sqrt(dx * dx + dz * dz);
                    if (dist > rMax) continue;

                    float px = zone.CenterXZ.x + dx;
                    float pz = zone.CenterXZ.y + dz;
                    if (Mathf.Abs(px) > marginX || Mathf.Abs(pz) > marginZ) continue;

                    float alongW = px * windCombDir.x + pz * windCombDir.y;
                    float acrossW = px * (-windCombDir.y) + pz * windCombDir.x;
                    float combSwath = SampleCpuFbm(alongW * 0.055f + 2.4f, acrossW * 0.11f - 5.2f);
                    if (combSwath < 0.34f) continue;

                    float r1 = Hash11(wfSeedIdx * 31 + 409);
                    float r2 = Hash11(wfSeedIdx * 59 + 811);
                    float r3 = Hash11(wfSeedIdx * 73 + 127);
                    if (r1 > (combSwath - 0.26f) * 2.15f) continue;

                    TryPlaceWildflowerCluster(
                        px, pz, r1, r2, r3,
                        preferCountryLanePoppy: false,
                        _whiteTipHeightScale,
                        scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                        roadSegments, landmarkCircles, exclusionBoxes, paddyParcels, GetGrassChunkAt, ref placedWildflowers);
                }
            }

            // 4C: Valley-wide sunlit hillside flower-sea drifts
            const int wfDriftCandidates = 48000;
            for (int k = 1; k <= wfDriftCandidates && placedWildflowers < maxWildflowers; k++, wfSeedIdx++)
            {
                float px = -marginX + Halton(wfSeedIdx, 3) * spanX;
                float pz = -marginZ + Halton(wfSeedIdx, 5) * spanZ;

                float alongW = px * windCombDir.x + pz * windCombDir.y;
                float acrossW = px * (-windCombDir.y) + pz * windCombDir.x;
                float wfPatch = SampleCpuFbm(alongW * 0.055f - 11.7f, acrossW * 0.11f + 8.9f);
                if (wfPatch < 0.40f) continue;

                float r1 = Hash11(wfSeedIdx * 29 + 613);
                if (r1 > (wfPatch - 0.34f) * 2.25f) continue;

                float r2 = Hash11(wfSeedIdx * 53 + 271);
                float r3 = Hash11(wfSeedIdx * 79 + 953);
                TryPlaceWildflowerCluster(
                    px, pz, r1, r2, r3,
                    preferCountryLanePoppy: false,
                    _whiteTipHeightScale,
                    scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                    roadSegments, landmarkCircles, exclusionBoxes, paddyParcels, GetGrassChunkAt, ref placedWildflowers);
            }
            WildflowerInstanceCount = placedWildflowers;

            // =========================================================================
            // Pass 5: Clumping 3-Stem Vietnamese Banana Groves (~1,200) & Riverbank Ferns (~265)
            //   Framing Tày homestead courtyards, country lanes, waterwheels, outer field margins
            //   & La Cà Quán bank while strictly clearing paddy interiors & camera sightlines!
            // =========================================================================
            const int targetFernCount = 265;
            int placedFerns = 0;
            int tropIdx = 1;

            TropicalFrameAnchor[] tropicalAnchors = BuildTropicalFramingAnchors(manifest, paddyParcels);
            for (int aIdx = 0; aIdx < tropicalAnchors.Length; aIdx++)
            {
                TropicalFrameAnchor anchor = tropicalAnchors[aIdx];
                int ringSamples = anchor.PreferFerns ? 72 : 96;
                for (int s = 0; s < ringSamples; s++, tropIdx++)
                {
                    if (placedBananas >= targetBananaCount && placedFerns >= targetFernCount) break;

                    float ang = Halton(tropIdx, 2) * Mathf.PI * 2.0f;
                    float rad = Mathf.Lerp(anchor.InnerRadiusM, anchor.OuterRadiusM, Halton(tropIdx, 5));
                    float px = anchor.CenterXZ.x + Mathf.Cos(ang) * rad;
                    float pz = anchor.CenterXZ.y + Mathf.Sin(ang) * rad;
                    if (Mathf.Abs(px) > marginX || Mathf.Abs(pz) > marginZ) continue;

                    float h1 = Hash11(tropIdx * 41 + 307);
                    float h2 = Hash11(tropIdx * 67 + 523);
                    bool wantFern = anchor.PreferFerns ? (h1 < 0.62f) : (h1 < 0.24f);
                    if (wantFern && placedFerns >= targetFernCount) wantFern = false;
                    if (!wantFern && placedBananas >= targetBananaCount) wantFern = true;

                    if (wantFern && placedFerns < targetFernCount)
                    {
                        TryPlaceRiverbankFern(
                            px, pz, h1, h2,
                            heightSampler, roadSegments, landmarkCircles, exclusionBoxes, paddyParcels,
                            GetChunkAt, ref placedFerns);
                    }
                    else if (!wantFern && placedBananas < targetBananaCount)
                    {
                        TryPlaceBananaPalm(
                            px, pz, h1, h2,
                            scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                            roadSegments, landmarkCircles, exclusionBoxes, paddyParcels,
                            GetChunkAt, ref placedBananas);
                    }
                }
            }

            // Fill remaining Vietnamese banana grove & riverbank fern quota across warm humid valley slopes (y < 82m)
            const int bankCandidates = 22000;
            for (int k = 1; k <= bankCandidates && (placedBananas < targetBananaCount || placedFerns < targetFernCount); k++, tropIdx++)
            {
                float px = -marginX + Halton(tropIdx, 5) * spanX;
                float pz = -marginZ + Halton(tropIdx, 3) * spanZ;

                float y = heightSampler.SampleTerrainHeight(px, pz);
                float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
                float aboveWater = y - waterY;
                if (aboveWater < 0.45f || (y >= 82.0f && aboveWater > 11.5f)) continue;

                float bankNoise = SampleCpuFbm(px * 0.030f + 6.1f, pz * 0.030f - 4.8f);
                float minNoise = aboveWater <= 11.5f ? 0.44f : 0.52f;
                if (bankNoise < minNoise) continue;

                float h1 = Hash11(tropIdx * 37 + 829);
                float h2 = Hash11(tropIdx * 61 + 193);
                if (placedFerns < targetFernCount && aboveWater < 5.5f && h1 < 0.56f)
                {
                    TryPlaceRiverbankFern(
                        px, pz, h1, h2,
                        heightSampler, roadSegments, landmarkCircles, exclusionBoxes, paddyParcels,
                        GetChunkAt, ref placedFerns);
                }
                else if (placedBananas < targetBananaCount && aboveWater >= 1.10f && y < 82.0f)
                {
                    TryPlaceBananaPalm(
                        px, pz, h1, h2,
                        scatterMap, heightSampler, worldW, worldD, halfW, halfD,
                        roadSegments, landmarkCircles, exclusionBoxes, paddyParcels,
                        GetChunkAt, ref placedBananas);
                }
            }
            BananaFernInstanceCount = placedBananas + placedFerns;

            // =========================================================================
            // Pass 6: Nocturnal Spirit Fireflies (~336 drifting chartreuse-gold motes)
            //   Hovering over sunlit/moonlit wildflower meadows, courtyard lawns & streams!
            // =========================================================================
            const int maxFireflies = 338;
            int placedFireflies = 0;
            int ffIdx = 1;

            // 6A: ~230 motes hovering gently over the 6 focal meadows & foreground Tày Foothill Courtyard lawn
            for (int cIdx = 0; cIdx < clearings.Length && placedFireflies < 230; cIdx++)
            {
                MeadowClearingZone zone = clearings[cIdx];
                int quota = (cIdx == 2) ? 66 : ((cIdx == 0) ? 52 : 28); // Extra magic over Tày Foothill Terraces & La Cà Quán!
                int placedInZone = 0;
                for (int s = 0; s < quota * 4 && placedInZone < quota && placedFireflies < 230; s++, ffIdx++)
                {
                    float ang = Halton(ffIdx, 2) * Mathf.PI * 2.0f;
                    float radFrac = (cIdx == 2 && placedInZone < 22) ? (0.12f + 0.42f * Halton(ffIdx, 3)) : Mathf.Sqrt(Halton(ffIdx, 3));
                    float rad = radFrac * (zone.OuterRadiusM * 0.86f);
                    float px = zone.CenterXZ.x + Mathf.Cos(ang) * rad;
                    float pz = zone.CenterXZ.y + Mathf.Sin(ang) * rad;
                    if (Mathf.Abs(px) > marginX || Mathf.Abs(pz) > marginZ) continue;

                    float groundY = heightSampler.SampleTerrainHeight(px, pz);
                    float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
                    if (groundY < waterY + 0.25f) continue;

                    float h1 = Hash11(ffIdx * 43 + 733);
                    float h2 = Hash11(ffIdx * 71 + 251);
                    float hoverY = groundY + 0.44f + h1 * 1.18f;

                    ChunkAccumulator chunk = GetChunkAt(px, pz);
                    chunk.FireflyMatrices.Add(Matrix4x4.TRS(new Vector3(px, hoverY, pz), Quaternion.identity, Vector3.one));
                    chunk.FireflyColors.Add(ComputeFireflyTintLinear(h1, h2));
                    chunk.ExpandY(hoverY - 0.5f, hoverY + 2.5f);
                    placedFireflies++;
                    placedInZone++;
                }
            }

            // 6B: ~108 motes drifting over shallow riverside streams (La Cà Quán -> Waterwheels -> Watermill) & calm coves
            Vector2[] streamCorridorAnchors =
            {
                new Vector2(-596.0f, -421.0f),
                new Vector2(-575.5f, -412.5f),
                new Vector2(-548.0f, -400.0f),
                new Vector2(-492.0f, -380.0f),
                new Vector2(-460.0f, -358.5f),
                new Vector2(  35.0f,  462.0f),
                new Vector2(  68.0f,  486.0f)
            };
            for (int sIdx = 0; sIdx < streamCorridorAnchors.Length && placedFireflies < maxFireflies; sIdx++)
            {
                Vector2 center = streamCorridorAnchors[sIdx];
                int streamQuota = (sIdx < 5) ? 16 : 14;
                int added = 0;
                for (int s = 0; s < streamQuota * 5 && added < streamQuota && placedFireflies < maxFireflies; s++, ffIdx++)
                {
                    float ang = Halton(ffIdx, 5) * Mathf.PI * 2.0f;
                    float rad = 4.0f + Halton(ffIdx, 7) * 32.0f;
                    float px = center.x + Mathf.Cos(ang) * rad;
                    float pz = center.y + Mathf.Sin(ang) * rad;
                    if (Mathf.Abs(px) > marginX || Mathf.Abs(pz) > marginZ) continue;

                    float groundY = heightSampler.SampleTerrainHeight(px, pz);
                    float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
                    // Hover over shallow stream margins & mossy banks (never over deep gorge rapids)
                    if (groundY < waterY - 4.2f || groundY > waterY + 6.5f) continue;

                    float surfaceY = Mathf.Max(groundY, waterY);
                    float h1 = Hash11(ffIdx * 53 + 911);
                    float h2 = Hash11(ffIdx * 83 + 149);
                    float hoverY = surfaceY + 0.50f + h2 * 1.20f;

                    ChunkAccumulator chunk = GetChunkAt(px, pz);
                    chunk.FireflyMatrices.Add(Matrix4x4.TRS(new Vector3(px, hoverY, pz), Quaternion.identity, Vector3.one));
                    chunk.FireflyColors.Add(ComputeFireflyTintLinear(h1, h2));
                    chunk.ExpandY(hoverY - 0.5f, hoverY + 2.5f);
                    placedFireflies++;
                    added++;
                }
            }
            FireflyInstanceCount = placedFireflies;

            // =========================================================================
            // Pass 7: Volumetric Painterly Komorebi Canopy Sunbeams (~140 instances)
            //   & Daytime Sunlit Forest Pollen Motes (~260 instances)
            //   Anchored directly inside placed Broadleaf, Hoa Ban & Bamboo crowns!
            // =========================================================================
            int targetShafts = _targetKomorebiShafts;
            int placedShafts = 0;
            int placedPollen = 0;

            if (canopyCrowns.Count > 0 && targetShafts > 0)
            {
                canopyCrowns.Sort((a, b) => b.PriorityScore.CompareTo(a.PriorityScore));
                List<CanopyCrownCandidate> selectedCrowns = new List<CanopyCrownCandidate>(targetShafts);
                float[] spacingPasses = { 14.5f, 8.8f };

                for (int pass = 0; pass < spacingPasses.Length && selectedCrowns.Count < targetShafts; pass++)
                {
                    float minDistSq = spacingPasses[pass] * spacingPasses[pass];
                    for (int cIdx = 0; cIdx < canopyCrowns.Count && selectedCrowns.Count < targetShafts; cIdx++)
                    {
                        CanopyCrownCandidate cand = canopyCrowns[cIdx];
                        bool tooClose = false;
                        for (int sIdx = 0; sIdx < selectedCrowns.Count; sIdx++)
                        {
                            float dx = cand.X - selectedCrowns[sIdx].X;
                            float dz = cand.Z - selectedCrowns[sIdx].Z;
                            if (dx * dx + dz * dz < minDistSq)
                            {
                                tooClose = true;
                                break;
                            }
                        }
                        if (tooClose)
                        {
                            continue;
                        }

                        selectedCrowns.Add(cand);
                        float dropHeightM = Mathf.Max(4.8f, (cand.CrownY - cand.GroundY) * 1.16f);
                        float shaftWidthM = Mathf.Clamp(cand.CrownRadiusM * (0.68f + 0.28f * cand.Seed), 1.85f, 3.45f);
                        Quaternion shaftRot = Quaternion.Euler(0f, cand.Seed * 360.0f, 0f);

                        ChunkAccumulator chunk = GetChunkAt(cand.X, cand.Z);
                        chunk.KomorebiShaftMatrices.Add(Matrix4x4.TRS(
                            new Vector3(cand.X, cand.CrownY, cand.Z),
                            shaftRot,
                            new Vector3(shaftWidthM, dropHeightM, shaftWidthM)));
                        chunk.KomorebiShaftColors.Add(ComputeKomorebiShaftTintLinear(cand.Kind, cand.Seed));
                        chunk.ExpandY(cand.GroundY - 2.5f, cand.CrownY + 3.5f);
                        placedShafts++;
                    }
                }

                // Scatter daytime sunlit forest pollen motes floating lazily beneath selected Komorebi crowns
                int targetPollen = _targetSunlitPollen;
                int pIdx = 1;
                for (int round = 0; round < 3 && placedPollen < targetPollen && selectedCrowns.Count > 0; round++)
                {
                    for (int sIdx = 0; sIdx < selectedCrowns.Count && placedPollen < targetPollen; sIdx++, pIdx++)
                    {
                        CanopyCrownCandidate crown = selectedCrowns[sIdx];
                        float ang = Halton(pIdx, 2) * Mathf.PI * 2.0f;
                        float rad = (0.45f + Halton(pIdx, 3) * 0.85f) * crown.CrownRadiusM;
                        float mx = crown.X + Mathf.Cos(ang) * rad;
                        float mz = crown.Z + Mathf.Sin(ang) * rad;
                        if (Mathf.Abs(mx) > marginX || Mathf.Abs(mz) > marginZ)
                        {
                            continue;
                        }

                        float mGroundY = heightSampler.SampleTerrainHeight(mx, mz);
                        float mWaterY = heightSampler.SampleWaterSurfaceY(mx, mz);
                        if (mGroundY < mWaterY + 0.35f)
                        {
                            continue;
                        }

                        float h1 = Hash11(pIdx * 37 + 601);
                        float h2 = Hash11(pIdx * 79 + 293);
                        float hoverY = mGroundY + 1.15f + h1 * Mathf.Clamp((crown.CrownY - mGroundY) * 0.52f, 1.4f, 3.6f);

                        ChunkAccumulator chunk = GetChunkAt(mx, mz);
                        chunk.SunlitPollenMatrices.Add(Matrix4x4.TRS(new Vector3(mx, hoverY, mz), Quaternion.identity, Vector3.one));
                        chunk.SunlitPollenColors.Add(ComputeSunlitPollenTintLinear(h1, h2));
                        chunk.ExpandY(hoverY - 1.0f, hoverY + 2.2f);
                        placedPollen++;
                    }
                }
            }
            KomorebiShaftInstanceCount = placedShafts;
            SunlitPollenInstanceCount = placedPollen;

            // =========================================================================
            // Finalize 320m x 320m Pre-Baked Static LOD0/LOD1/Detail Chunks + Instanced Effects
            // =========================================================================
            int chunkIdx = 0;
            for (int i = 0; i < grid.Length; i++)
            {
                ChunkAccumulator acc = grid[i];
                int chunkTotal = acc.TotalCount;
                if (chunkTotal == 0)
                {
                    continue;
                }

                float minY = acc.MinY < 5000f ? acc.MinY : 30f;
                float maxY = acc.MaxY > -5000f ? acc.MaxY : 120f;
                Vector3 center = new Vector3((acc.MinX + acc.MaxX) * 0.5f, (minY + maxY) * 0.5f, (acc.MinZ + acc.MaxZ) * 0.5f);
                // Generous horizontal AABB padding (+56m) so low-angle golden-sunset slanted Komorebi shafts never pop at chunk edges
                Vector3 size = new Vector3(acc.MaxX - acc.MinX + 56f, Mathf.Max(30f, maxY - minY + 28f), acc.MaxZ - acc.MinZ + 56f);

                GameObject chunkRoot = new GameObject($"BiomeChunk_{chunkIdx}");
                chunkRoot.transform.SetParent(transform, worldPositionStays: false);
                chunkRoot.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
                chunkRoot.transform.localScale = Vector3.one;

                BiomeChunk biomeChunk = new BiomeChunk
                {
                    BoundsWS = new Bounds(center, size),
                    ChunkRoot = chunkRoot,
                    Lod0Visible = false,
                    Lod0ShadowOn = true,
                    Lod1Visible = false,
                    GrassVisible = false,
                    WildflowerVisible = false,
                    BananaFernVisible = false,

                    BroadleafLod0 = BakeMultiVariantChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Broadleaf_LOD0", _broadleafVariantMeshes, _broadleafBakedMat, acc.BroadleafMatrices, acc.BroadleafColors, acc.BroadleafVariants, castShadows: true),
                    HoaBanLod0 = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_HoaBan_LOD0", hoaBanMesh, _hoaBanBakedMat, acc.HoaBanMatrices, acc.HoaBanColors, castShadows: true),
                    BambooLod0 = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Bamboo_LOD0", bambooMesh, _bambooBakedMat, acc.BambooMatrices, acc.BambooColors, castShadows: true),
                    KarstLod0 = BakeMultiVariantChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Karst_LOD0", _karstVariantMeshes, _karstBakedMat, acc.KarstMatrices, acc.KarstColors, acc.KarstVariants, castShadows: true),

                    BroadleafLod1 = BakeMultiVariantChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Broadleaf_LOD1", _broadleafLod1VariantMeshes, _broadleafBakedMat, acc.BroadleafMatrices, acc.BroadleafColors, acc.BroadleafVariants, castShadows: false),
                    HoaBanLod1 = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_HoaBan_LOD1", _hoaBanLod1Mesh, _hoaBanBakedMat, acc.HoaBanMatrices, acc.HoaBanColors, castShadows: false),
                    BambooLod1 = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Bamboo_LOD1", _bambooLod1Mesh, _bambooBakedMat, acc.BambooMatrices, acc.BambooColors, castShadows: false),
                    KarstLod1 = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Karst_LOD1", _karstLod1Mesh, _karstBakedMat, acc.KarstMatrices, acc.KarstColors, castShadows: false),

                    GrassDetail = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Grass_LOD1", _grassLod1Mesh, _grassBakedMat, acc.GrassMatrices, acc.GrassColors, castShadows: false),
                    WildflowerDetail = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_Wildflower", wildflowerMesh, _wildflowerBakedMat, acc.WildflowerMatrices, acc.WildflowerColors, castShadows: false),
                    BananaPalmDetail = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_BananaPalm", bananaPalmMesh, _bananaBakedMat, acc.BananaPalmMatrices, acc.BananaPalmColors, castShadows: false),
                    RiverbankFernDetail = BakeChunkLayerRenderer(chunkRoot.transform, $"Chunk{chunkIdx}_RiverbankFern", riverbankFernMesh, _fernBakedMat, acc.RiverbankFernMatrices, acc.RiverbankFernColors, castShadows: false),

                    GrassLod0Batches = BuildSubBatches(acc.GrassMatrices, acc.GrassColors),
                    FireflyBatches = BuildSubBatches(acc.FireflyMatrices, acc.FireflyColors),
                    KomorebiShaftBatches = BuildSubBatches(acc.KomorebiShaftMatrices, acc.KomorebiShaftColors),
                    SunlitPollenBatches = BuildSubBatches(acc.SunlitPollenMatrices, acc.SunlitPollenColors)
                };

                if (chunkRoot.transform.childCount == 0)
                {
                    DestroyUnityObject(chunkRoot);
                    biomeChunk.ChunkRoot = null;
                }

                _chunks.Add(biomeChunk);
                AccumulateTreeLod0Stats(biomeChunk.BroadleafLod0);
                AccumulateTreeLod0Stats(biomeChunk.HoaBanLod0);
                AccumulateTreeLod0Stats(biomeChunk.BambooLod0);
                TotalInstanceCount += chunkTotal;
                chunkIdx++;
            }

            // Finalize 45m x 45m fine-grain grass & wildflower chunks (cuts foreground LOD0 grass triangles 4-8x!)
            int grassChunkIdx = 0;
            for (int i = 0; i < grassGrid.Length; i++)
            {
                ChunkAccumulator gAcc = grassGrid[i];
                int gTotal = gAcc.GrassMatrices.Count + gAcc.WildflowerMatrices.Count;
                if (gTotal == 0)
                {
                    continue;
                }

                float minY = gAcc.MinY < 5000f ? gAcc.MinY : 30f;
                float maxY = gAcc.MaxY > -5000f ? gAcc.MaxY : 120f;
                Vector3 center = new Vector3((gAcc.MinX + gAcc.MaxX) * 0.5f, (minY + maxY) * 0.5f, (gAcc.MinZ + gAcc.MaxZ) * 0.5f);
                Vector3 size = new Vector3(gAcc.MaxX - gAcc.MinX + 4f, Mathf.Max(6f, maxY - minY + 4f), gAcc.MaxZ - gAcc.MinZ + 4f);

                GameObject gRoot = new GameObject($"GrassFineChunk_{grassChunkIdx}");
                gRoot.transform.SetParent(transform, worldPositionStays: false);
                gRoot.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
                gRoot.transform.localScale = Vector3.one;

                GrassFineChunk fineChunk = new GrassFineChunk
                {
                    BoundsWS = new Bounds(center, size),
                    ChunkRoot = gRoot,
                    GrassVisible = false,
                    WildflowerVisible = false,
                    GrassDetail = BakeChunkLayerRenderer(gRoot.transform, $"GChunk{grassChunkIdx}_Grass_LOD1", _grassLod1Mesh, _grassBakedMat, gAcc.GrassMatrices, gAcc.GrassColors, castShadows: false),
                    WildflowerDetail = BakeChunkLayerRenderer(gRoot.transform, $"GChunk{grassChunkIdx}_Wildflower", wildflowerMesh, _wildflowerBakedMat, gAcc.WildflowerMatrices, gAcc.WildflowerColors, castShadows: false),
                    GrassLod0Batches = BuildSubBatches(gAcc.GrassMatrices, gAcc.GrassColors)
                };

                if (gRoot.transform.childCount == 0)
                {
                    DestroyUnityObject(gRoot);
                    fineChunk.ChunkRoot = null;
                }

                _grassChunks.Add(fineChunk);
                TotalInstanceCount += gTotal;
                grassChunkIdx++;
            }
        }

        private void AccumulateTreeLod0Stats(MeshRenderer mr)
        {
            if (mr == null) return;
            MeshFilter mf = mr.GetComponent<MeshFilter>();
            if (mf == null || mf.sharedMesh == null) return;
            TreeLod0DrawCallCount++;
            TreeLod0VertexCount += mf.sharedMesh.vertexCount;
            TreeLod0TriangleCount += (int)(mf.sharedMesh.GetIndexCount(0) / 3);
        }

        private struct MeshBakeSourceData
        {
            public Vector3[] Verts;
            public Vector3[] Norms;
            public Vector2[] Uvs;
            public Color32[] Colors;
            public int[] Tris;
            public bool HasNorms;
            public bool HasUvs;
            public bool HasColors;
        }

        private MeshRenderer BakeMultiVariantChunkLayerRenderer(
            Transform parent,
            string layerName,
            Mesh[] variantMeshes,
            Material bakedMat,
            List<Matrix4x4> matrices,
            List<Vector4> colors,
            List<byte> variants,
            bool castShadows)
        {
            if (variantMeshes == null || variantMeshes.Length == 0 || bakedMat == null || matrices == null || matrices.Count == 0)
            {
                return null;
            }

            int varCount = variantMeshes.Length;
            MeshBakeSourceData[] srcList = new MeshBakeSourceData[varCount];
            for (int mIdx = 0; mIdx < varCount; mIdx++)
            {
                Mesh vm = variantMeshes[mIdx] != null ? variantMeshes[mIdx] : variantMeshes[0];
                if (vm == null || !vm.isReadable)
                {
                    return null;
                }
                Vector3[] v = vm.vertices;
                Vector3[] n = vm.normals;
                Vector2[] uv = vm.uv;
                Color32[] col = vm.colors32;
                int[] tris = vm.triangles;
                if (v.Length == 0 || tris.Length == 0)
                {
                    return null;
                }
                srcList[mIdx] = new MeshBakeSourceData
                {
                    Verts = v,
                    Norms = n,
                    Uvs = uv,
                    Colors = col,
                    Tris = tris,
                    HasNorms = n != null && n.Length == v.Length,
                    HasUvs = uv != null && uv.Length == v.Length,
                    HasColors = col != null && col.Length == v.Length
                };
            }

            int instCount = matrices.Count;
            int totalVerts = 0;
            int totalIndices = 0;
            for (int k = 0; k < instCount; k++)
            {
                int vIdx = (variants != null && k < variants.Count) ? (variants[k] % varCount) : (k % varCount);
                totalVerts += srcList[vIdx].Verts.Length;
                totalIndices += srcList[vIdx].Tris.Length;
            }
            if (totalVerts == 0 || totalIndices == 0)
            {
                return null;
            }

            Vector3[] outVerts = new Vector3[totalVerts];
            Vector3[] outNorms = new Vector3[totalVerts];
            Vector2[] outUv0 = new Vector2[totalVerts];
            Vector4[] outUv1 = new Vector4[totalVerts];
            Vector3[] outUv2 = new Vector3[totalVerts];
            Color32[] outColors = new Color32[totalVerts];
            int[] outTris = new int[totalIndices];
            Color32 whiteColor = new Color32(255, 255, 255, 255);

            int vOut = 0;
            int tOut = 0;
            for (int k = 0; k < instCount; k++)
            {
                int varIdx = (variants != null && k < variants.Count) ? (variants[k] % varCount) : (k % varCount);
                MeshBakeSourceData src = srcList[varIdx];
                Matrix4x4 mat = matrices[k];
                Matrix4x4 invTrans = mat.inverse.transpose;
                Vector3 origin = new Vector3(mat.m03, mat.m13, mat.m23);
                Vector4 c = (colors != null && k < colors.Count) ? colors[k] : Vector4.one;
                Vector3 tintRgb = new Vector3(c.x, c.y, c.z);

                int baseVert = vOut;
                int vLen = src.Verts.Length;
                for (int v = 0; v < vLen; v++)
                {
                    Vector3 posWS = mat.MultiplyPoint3x4(src.Verts[v]);
                    Vector3 normWS = src.HasNorms ? invTrans.MultiplyVector(src.Norms[v]) : Vector3.up;
                    if (normWS.sqrMagnitude > 1e-8f)
                    {
                        normWS.Normalize();
                    }
                    else
                    {
                        normWS = Vector3.up;
                    }

                    outVerts[vOut] = posWS;
                    outNorms[vOut] = normWS;
                    outUv0[vOut] = src.HasUvs ? src.Uvs[v] : Vector2.zero;
                    outUv1[vOut] = new Vector4(origin.x, origin.z, posWS.y - origin.y, origin.y);
                    outUv2[vOut] = tintRgb;
                    outColors[vOut] = src.HasColors ? src.Colors[v] : whiteColor;
                    vOut++;
                }

                int tLen = src.Tris.Length;
                for (int t = 0; t < tLen; t++)
                {
                    outTris[tOut++] = baseVert + src.Tris[t];
                }
            }

            Mesh bakedMesh = new Mesh { name = layerName + "_Mesh" };
            if (totalVerts > 65000)
            {
                bakedMesh.indexFormat = IndexFormat.UInt32;
            }
            bakedMesh.SetVertices(outVerts);
            bakedMesh.SetNormals(outNorms);
            bakedMesh.SetUVs(0, outUv0);
            bakedMesh.SetUVs(1, outUv1);
            bakedMesh.SetUVs(2, outUv2);
            bakedMesh.SetColors(outColors);
            bakedMesh.SetTriangles(outTris, 0, calculateBounds: true);
            bakedMesh.UploadMeshData(markNoLongerReadable: Application.isPlaying);
            _bakedChunkMeshes.Add(bakedMesh);

            GameObject go = new GameObject(layerName);
            go.transform.SetParent(parent, worldPositionStays: false);
            go.AddComponent<MeshFilter>().sharedMesh = bakedMesh;
            MeshRenderer mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = bakedMat;
            mr.shadowCastingMode = castShadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
            mr.receiveShadows = true;
            mr.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
            mr.enabled = false;
            return mr;
        }

        private MeshRenderer BakeChunkLayerRenderer(
            Transform parent,
            string layerName,
            Mesh srcMesh,
            Material bakedMat,
            List<Matrix4x4> matrices,
            List<Vector4> colors,
            bool castShadows)
        {
            if (srcMesh == null || bakedMat == null || matrices == null || matrices.Count == 0 || !srcMesh.isReadable)
            {
                return null;
            }

            Vector3[] srcVerts = srcMesh.vertices;
            Vector3[] srcNorms = srcMesh.normals;
            Vector2[] srcUvs = srcMesh.uv;
            Color32[] srcColors = srcMesh.colors32;
            int[] srcTris = srcMesh.triangles;

            int instCount = matrices.Count;
            int vPerInst = srcVerts.Length;
            int iPerInst = srcTris.Length;
            if (vPerInst == 0 || iPerInst == 0)
            {
                return null;
            }

            int totalVerts = instCount * vPerInst;
            int totalIndices = instCount * iPerInst;

            Vector3[] outVerts = new Vector3[totalVerts];
            Vector3[] outNorms = new Vector3[totalVerts];
            Vector2[] outUv0 = new Vector2[totalVerts];
            Vector4[] outUv1 = new Vector4[totalVerts];
            Vector3[] outUv2 = new Vector3[totalVerts];
            Color32[] outColors = new Color32[totalVerts];
            int[] outTris = new int[totalIndices];

            bool hasNorms = srcNorms != null && srcNorms.Length == vPerInst;
            bool hasUvs = srcUvs != null && srcUvs.Length == vPerInst;
            bool hasColors = srcColors != null && srcColors.Length == vPerInst;
            Color32 whiteColor = new Color32(255, 255, 255, 255);

            int vOut = 0;
            int tOut = 0;
            for (int k = 0; k < instCount; k++)
            {
                Matrix4x4 mat = matrices[k];
                Matrix4x4 invTrans = mat.inverse.transpose;
                Vector3 origin = new Vector3(mat.m03, mat.m13, mat.m23);
                Vector4 c = (colors != null && k < colors.Count) ? colors[k] : Vector4.one;
                Vector3 tintRgb = new Vector3(c.x, c.y, c.z);

                int baseVert = vOut;
                for (int v = 0; v < vPerInst; v++)
                {
                    Vector3 posWS = mat.MultiplyPoint3x4(srcVerts[v]);
                    Vector3 normWS = hasNorms ? invTrans.MultiplyVector(srcNorms[v]) : Vector3.up;
                    if (normWS.sqrMagnitude > 1e-8f)
                    {
                        normWS.Normalize();
                    }
                    else
                    {
                        normWS = Vector3.up;
                    }

                    outVerts[vOut] = posWS;
                    outNorms[vOut] = normWS;
                    outUv0[vOut] = hasUvs ? srcUvs[v] : Vector2.zero;
                    outUv1[vOut] = new Vector4(origin.x, origin.z, posWS.y - origin.y, 0f);
                    outUv2[vOut] = tintRgb;
                    outColors[vOut] = hasColors ? srcColors[v] : whiteColor;
                    vOut++;
                }

                for (int t = 0; t < iPerInst; t++)
                {
                    outTris[tOut++] = baseVert + srcTris[t];
                }
            }

            Mesh bakedMesh = new Mesh { name = layerName + "_Mesh" };
            if (totalVerts > 65000)
            {
                bakedMesh.indexFormat = IndexFormat.UInt32;
            }
            bakedMesh.SetVertices(outVerts);
            bakedMesh.SetNormals(outNorms);
            bakedMesh.SetUVs(0, outUv0);
            bakedMesh.SetUVs(1, outUv1);
            bakedMesh.SetUVs(2, outUv2);
            bakedMesh.SetColors(outColors);
            bakedMesh.SetTriangles(outTris, 0, calculateBounds: true);
            bakedMesh.UploadMeshData(markNoLongerReadable: Application.isPlaying);
            _bakedChunkMeshes.Add(bakedMesh);

            GameObject go = new GameObject(layerName);
            go.transform.SetParent(parent, worldPositionStays: false);
            go.AddComponent<MeshFilter>().sharedMesh = bakedMesh;
            MeshRenderer mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = bakedMat;
            mr.shadowCastingMode = castShadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
            mr.receiveShadows = true;
            mr.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
            mr.enabled = false;
            return mr;
        }

        private static void TryPlaceGrassTuft(
            float px,
            float pz,
            float r1,
            float r2,
            float scaleWeight,
            Texture2D scatterMap,
            WorldHeightSampler heightSampler,
            float worldW,
            float worldD,
            float halfW,
            float halfD,
            RoadSegment2D[] roadSegments,
            ExclusionCircle2D[] landmarkCircles,
            ExclusionBox2D[] exclusionBoxes,
            PaddyParcelPolygon2D[] paddyParcels,
            Func<float, float, ChunkAccumulator> getChunkAt,
            ref int placedGrass)
        {
            float paddyInset = -9999f;
            float paddyEdgeDist = 9999f;
            float nearestBundTopY = -9999f;
            bool onPaddyBund = false;
            if (paddyParcels != null &&
                paddyParcels.Length > 0 &&
                EvaluatePaddySignedInset(px, pz, paddyParcels, out paddyInset, out paddyEdgeDist, out nearestBundTopY))
            {
                // Strictly exclude all tall wild meadow grass inside flooded Nà rice paddy interiors (inset > 0.35m)
                if (paddyInset > 0.35f)
                {
                    return;
                }
                onPaddyBund = paddyEdgeDist <= 0.65f;
            }

            float y = heightSampler.SampleTerrainHeight(px, pz);
            float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
            if (y < waterY + 0.55f)
            {
                return;
            }
            if (!IsDryAround(heightSampler, px, pz, 2.0f, 0.40f))
            {
                return;
            }

            Vector3 n = heightSampler.SampleTerrainNormal(px, pz);
            if (n.y < 0.60f)
            {
                return;
            }

            if (!onPaddyBund)
            {
                if (!SampleScatterClearance(scatterMap, worldW, worldD, halfW, halfD, px, pz, 1.35f, out Color density))
                {
                    return;
                }
                if (density.b < 0.12f && density.r < 0.20f && density.g < 0.22f)
                {
                    return;
                }
            }
            if (IsBlockedByExclusions(px, pz, isTree: false, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
            {
                return;
            }

            // Ground-normal transfer (86% upward + 14% terrain slope) so blades sit naturally without flat faceting
            Vector3 upTransferred = Vector3.Lerp(n, Vector3.up, 0.86f).normalized;
            Quaternion rot = Quaternion.FromToRotation(Vector3.up, upTransferred) * Quaternion.Euler(0f, r1 * 360f, 0f);
            float sc = (0.88f + r2 * 0.48f) * scaleWeight;
            float widthScale = onPaddyBund ? 0.80f : 1.14f;
            float heightScale = onPaddyBund ? 0.52f : 1.0f;
            Vector3 scaleVec = new Vector3(sc * widthScale, sc * (0.94f + r1 * 0.28f) * heightScale, sc * widthScale);

            float seatY = y;
            if (onPaddyBund && nearestBundTopY > y)
            {
                float bundCrestBlend = 1.0f - Mathf.SmoothStep(0.14f, 0.62f, paddyEdgeDist);
                seatY = Mathf.Lerp(y, Mathf.Max(y, nearestBundTopY - 0.10f), bundCrestBlend);
            }

            ChunkAccumulator chunk = getChunkAt(px, pz);
            chunk.GrassMatrices.Add(Matrix4x4.TRS(new Vector3(px, seatY, pz), rot, scaleVec));
            chunk.GrassColors.Add(ComputeMeadowGrassTintLinear(px, pz, r1, r2));
            chunk.ExpandY(seatY - 0.2f, seatY + 1.25f);
            placedGrass++;
        }

        private static void TryPlaceWildflowerCluster(
            float px,
            float pz,
            float r1,
            float r2,
            float r3,
            bool preferCountryLanePoppy,
            float whiteTipHeightScale,
            Texture2D scatterMap,
            WorldHeightSampler heightSampler,
            float worldW,
            float worldD,
            float halfW,
            float halfD,
            RoadSegment2D[] roadSegments,
            ExclusionCircle2D[] landmarkCircles,
            ExclusionBox2D[] exclusionBoxes,
            PaddyParcelPolygon2D[] paddyParcels,
            Func<float, float, ChunkAccumulator> getChunkAt,
            ref int placedWildflowers)
        {
            float paddyInset = -9999f;
            float paddyEdgeDist = 9999f;
            float nearestBundTopY = -9999f;
            bool onPaddyBund = false;
            if (paddyParcels != null &&
                paddyParcels.Length > 0 &&
                EvaluatePaddySignedInset(px, pz, paddyParcels, out paddyInset, out paddyEdgeDist, out nearestBundTopY))
            {
                if (paddyInset > 0.35f)
                {
                    return;
                }
                onPaddyBund = paddyEdgeDist <= 0.65f;
            }

            float y = heightSampler.SampleTerrainHeight(px, pz);
            float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
            if (y < waterY + 0.65f || !IsDryAround(heightSampler, px, pz, 1.6f, 0.36f))
            {
                return;
            }

            Vector3 n = heightSampler.SampleTerrainNormal(px, pz);
            if (n.y < 0.68f)
            {
                return;
            }

            if (!onPaddyBund)
            {
                if (!SampleScatterClearance(scatterMap, worldW, worldD, halfW, halfD, px, pz, 1.40f, out Color density))
                {
                    return;
                }
                if (density.b < 0.14f && density.r < 0.24f)
                {
                    return;
                }
            }
            if (IsBlockedByExclusions(px, pz, isTree: false, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
            {
                return;
            }

            Vector4 petalTint;
            float sc;
            float heightBoost;
            if (onPaddyBund)
            {
                petalTint = ComputePaddyBundWildflowerTintLinear(r2, r3);
                sc = 0.74f + r2 * 0.20f;
                heightBoost = 0.56f;
            }
            else
            {
                petalTint = ComputeWildflowerPetalTintLinear(px, pz, r2, r3, preferCountryLanePoppy, out bool isWhiteCrest);
                sc = 0.90f + r2 * 0.46f;
                heightBoost = isWhiteCrest ? whiteTipHeightScale : 1.0f;
            }

            Vector3 scaleVec = new Vector3(sc, sc * (0.94f + r1 * 0.24f) * heightBoost, sc);
            Vector3 upTransferred = Vector3.Lerp(n, Vector3.up, 0.86f).normalized;
            Quaternion rot = Quaternion.FromToRotation(Vector3.up, upTransferred) * Quaternion.Euler(0f, r1 * 360f, 0f);

            float seatY = y;
            if (onPaddyBund && nearestBundTopY > y)
            {
                float bundCrestBlend = 1.0f - Mathf.SmoothStep(0.14f, 0.62f, paddyEdgeDist);
                seatY = Mathf.Lerp(y, Mathf.Max(y, nearestBundTopY - 0.08f), bundCrestBlend);
            }

            ChunkAccumulator chunk = getChunkAt(px, pz);
            chunk.WildflowerMatrices.Add(Matrix4x4.TRS(new Vector3(px, seatY, pz), rot, scaleVec));
            chunk.WildflowerColors.Add(petalTint);
            chunk.ExpandY(seatY - 0.15f, seatY + 1.25f);
            placedWildflowers++;
        }

        private static int PlacePaddyBundShortGrass(
            PaddyParcelPolygon2D[] paddyParcels,
            WorldHeightSampler heightSampler,
            RoadSegment2D[] roadSegments,
            ExclusionCircle2D[] landmarkCircles,
            ExclusionBox2D[] exclusionBoxes,
            float marginX,
            float marginZ,
            Func<float, float, ChunkAccumulator> getChunkAt,
            int maxGrassTufts,
            ref int placedGrass,
            ref int grassHaltonIdx)
        {
            const int maxBundGrass = 1850;
            int added = 0;

            for (int pIdx = 0; pIdx < paddyParcels.Length && added < maxBundGrass && placedGrass < maxGrassTufts; pIdx++)
            {
                PaddyParcelPolygon2D parcel = paddyParcels[pIdx];
                int nVerts = parcel.Vertices.Length;
                for (int e = 0; e < nVerts && added < maxBundGrass && placedGrass < maxGrassTufts; e++)
                {
                    float edgeLen = parcel.EdgeLen[e];
                    if (edgeLen < 0.35f) continue;

                    Vector2 a = parcel.Vertices[e];
                    Vector2 ab = parcel.EdgeAB[e];
                    Vector2 tang = ab / edgeLen;
                    Vector2 perp = new Vector2(-tang.y, tang.x);

                    int samples = Mathf.Max(1, Mathf.RoundToInt(edgeLen * 0.95f));
                    for (int s = 0; s < samples && added < maxBundGrass && placedGrass < maxGrassTufts; s++, grassHaltonIdx++)
                    {
                        int seed = parcel.Seed * 73 + e * 31 + s * 17 + grassHaltonIdx;
                        float t = Mathf.Clamp01((s + 0.18f + Hash11(seed + 11) * 0.64f) / samples);
                        float lat = (Hash11(seed + 29) * 2.0f - 1.0f) * 0.46f;
                        Vector2 pt = a + ab * t + perp * lat;
                        if (Mathf.Abs(pt.x) > marginX || Mathf.Abs(pt.y) > marginZ) continue;

                        if (!EvaluatePaddySignedInset(pt.x, pt.y, paddyParcels, out float maxInset, out float minEdgeDist, out float bundTopY))
                        {
                            continue;
                        }
                        if (maxInset > 0.32f || minEdgeDist > 0.65f)
                        {
                            continue;
                        }

                        float y = heightSampler.SampleTerrainHeight(pt.x, pt.y);
                        float waterY = heightSampler.SampleWaterSurfaceY(pt.x, pt.y);
                        if (y < waterY + 0.35f) continue;
                        if (IsBlockedByExclusions(pt.x, pt.y, isTree: false, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
                        {
                            continue;
                        }

                        Vector3 n = heightSampler.SampleTerrainNormal(pt.x, pt.y);
                        float r1 = Hash11(seed + 53);
                        float r2 = Hash11(seed + 97);
                        Vector3 upTransferred = Vector3.Lerp(n, Vector3.up, 0.90f).normalized;
                        Quaternion rot = Quaternion.FromToRotation(Vector3.up, upTransferred) * Quaternion.Euler(0f, r1 * 360f, 0f);

                        float scXZ = 0.68f + r2 * 0.24f;
                        float scY = 0.46f + r1 * 0.16f;
                        float crestBlend = 1.0f - Mathf.SmoothStep(0.14f, 0.62f, minEdgeDist);
                        float seatY = bundTopY > y ? Mathf.Lerp(y, Mathf.Max(y, bundTopY - 0.09f), crestBlend) : y;

                        ChunkAccumulator chunk = getChunkAt(pt.x, pt.y);
                        chunk.GrassMatrices.Add(Matrix4x4.TRS(new Vector3(pt.x, seatY, pt.y), rot, new Vector3(scXZ, scY, scXZ)));
                        chunk.GrassColors.Add(ComputeMeadowGrassTintLinear(pt.x, pt.y, r1, r2));
                        chunk.ExpandY(seatY - 0.15f, seatY + 0.75f);
                        placedGrass++;
                        added++;
                    }
                }
            }

            return added;
        }

        private static int PlacePaddyBundWildflowers(
            PaddyParcelPolygon2D[] paddyParcels,
            WorldHeightSampler heightSampler,
            RoadSegment2D[] roadSegments,
            ExclusionCircle2D[] landmarkCircles,
            ExclusionBox2D[] exclusionBoxes,
            float marginX,
            float marginZ,
            Func<float, float, ChunkAccumulator> getChunkAt,
            int maxWildflowers,
            ref int placedWildflowers,
            ref int wfSeedIdx)
        {
            const int maxBundWildflowers = 680;
            int added = 0;

            for (int pIdx = 0; pIdx < paddyParcels.Length && added < maxBundWildflowers && placedWildflowers < maxWildflowers; pIdx++)
            {
                PaddyParcelPolygon2D parcel = paddyParcels[pIdx];
                int nVerts = parcel.Vertices.Length;
                for (int e = 0; e < nVerts && added < maxBundWildflowers && placedWildflowers < maxWildflowers; e++)
                {
                    float edgeLen = parcel.EdgeLen[e];
                    if (edgeLen < 0.75f) continue;

                    Vector2 a = parcel.Vertices[e];
                    Vector2 ab = parcel.EdgeAB[e];
                    Vector2 tang = ab / edgeLen;
                    Vector2 perp = new Vector2(-tang.y, tang.x);

                    int samples = Mathf.Max(1, Mathf.RoundToInt(edgeLen * 0.42f));
                    for (int s = 0; s < samples && added < maxBundWildflowers && placedWildflowers < maxWildflowers; s++, wfSeedIdx++)
                    {
                        int seed = parcel.Seed * 97 + e * 43 + s * 23 + wfSeedIdx;
                        if (Hash11(seed + 7) > 0.78f) continue;

                        float t = Mathf.Clamp01((s + 0.15f + Hash11(seed + 19) * 0.70f) / samples);
                        float lat = (Hash11(seed + 37) * 2.0f - 1.0f) * 0.44f;
                        Vector2 pt = a + ab * t + perp * lat;
                        if (Mathf.Abs(pt.x) > marginX || Mathf.Abs(pt.y) > marginZ) continue;

                        if (!EvaluatePaddySignedInset(pt.x, pt.y, paddyParcels, out float maxInset, out float minEdgeDist, out float bundTopY))
                        {
                            continue;
                        }
                        if (maxInset > 0.30f || minEdgeDist > 0.65f)
                        {
                            continue;
                        }

                        float y = heightSampler.SampleTerrainHeight(pt.x, pt.y);
                        float waterY = heightSampler.SampleWaterSurfaceY(pt.x, pt.y);
                        if (y < waterY + 0.35f) continue;
                        if (IsBlockedByExclusions(pt.x, pt.y, isTree: false, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
                        {
                            continue;
                        }

                        Vector3 n = heightSampler.SampleTerrainNormal(pt.x, pt.y);
                        float r1 = Hash11(seed + 61);
                        float r2 = Hash11(seed + 83);
                        float r3 = Hash11(seed + 109);
                        Vector4 petalTint = ComputePaddyBundWildflowerTintLinear(r2, r3);

                        float scXZ = 0.72f + r2 * 0.20f;
                        float scY = (0.50f + r1 * 0.15f);
                        Vector3 upTransferred = Vector3.Lerp(n, Vector3.up, 0.90f).normalized;
                        Quaternion rot = Quaternion.FromToRotation(Vector3.up, upTransferred) * Quaternion.Euler(0f, r1 * 360f, 0f);

                        float crestBlend = 1.0f - Mathf.SmoothStep(0.14f, 0.62f, minEdgeDist);
                        float seatY = bundTopY > y ? Mathf.Lerp(y, Mathf.Max(y, bundTopY - 0.07f), crestBlend) : y;

                        ChunkAccumulator chunk = getChunkAt(pt.x, pt.y);
                        chunk.WildflowerMatrices.Add(Matrix4x4.TRS(new Vector3(pt.x, seatY, pt.y), rot, new Vector3(scXZ, scY, scXZ)));
                        chunk.WildflowerColors.Add(petalTint);
                        chunk.ExpandY(seatY - 0.12f, seatY + 0.75f);
                        placedWildflowers++;
                        added++;
                    }
                }
            }

            return added;
        }

        private static void TryPlaceBananaPalm(
            float px,
            float pz,
            float h1,
            float h2,
            Texture2D scatterMap,
            WorldHeightSampler heightSampler,
            float worldW,
            float worldD,
            float halfW,
            float halfD,
            RoadSegment2D[] roadSegments,
            ExclusionCircle2D[] landmarkCircles,
            ExclusionBox2D[] exclusionBoxes,
            PaddyParcelPolygon2D[] paddyParcels,
            Func<float, float, ChunkAccumulator> getChunkAt,
            ref int placedBananas)
        {
            if (paddyParcels != null &&
                paddyParcels.Length > 0 &&
                EvaluatePaddySignedInset(px, pz, paddyParcels, out float paddyInset, out _, out _) &&
                paddyInset > -2.50f)
            {
                return;
            }

            float y = heightSampler.SampleTerrainHeight(px, pz);
            float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
            if (y < waterY + 0.90f || !IsDryAround(heightSampler, px, pz, 3.0f, 0.45f))
            {
                return;
            }

            Vector3 n = heightSampler.SampleTerrainNormal(px, pz);
            if (n.y < 0.54f)
            {
                return;
            }

            if (!SampleScatterClearance(scatterMap, worldW, worldD, halfW, halfD, px, pz, 3.0f, out _))
            {
                return;
            }

            // Use full tree-level sightline, road, courtyard & spillway clearance so 3.6m fronds never block cameras!
            if (IsBlockedByExclusions(px, pz, isTree: true, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
            {
                return;
            }

            float sc = 0.88f + h2 * 0.48f;
            Vector3 scaleVec = new Vector3(sc, sc * (0.94f + h1 * 0.18f), sc);
            Quaternion rot = Quaternion.Euler(n.z * 6f, h1 * 360f, -n.x * 6f);

            ChunkAccumulator chunk = getChunkAt(px, pz);
            chunk.BananaPalmMatrices.Add(Matrix4x4.TRS(new Vector3(px, y, pz), rot, scaleVec));
            chunk.BananaPalmColors.Add(ComputeBananaFernTintLinear(h1, h2));
            chunk.ExpandY(y - 0.9f, y + 4.9f * scaleVec.y);
            placedBananas++;
        }

        private static void TryPlaceRiverbankFern(
            float px,
            float pz,
            float h1,
            float h2,
            WorldHeightSampler heightSampler,
            RoadSegment2D[] roadSegments,
            ExclusionCircle2D[] landmarkCircles,
            ExclusionBox2D[] exclusionBoxes,
            PaddyParcelPolygon2D[] paddyParcels,
            Func<float, float, ChunkAccumulator> getChunkAt,
            ref int placedFerns)
        {
            if (paddyParcels != null &&
                paddyParcels.Length > 0 &&
                EvaluatePaddySignedInset(px, pz, paddyParcels, out float paddyInset, out _, out _) &&
                paddyInset > -0.85f)
            {
                return;
            }

            float y = heightSampler.SampleTerrainHeight(px, pz);
            float waterY = heightSampler.SampleWaterSurfaceY(px, pz);
            if (y < waterY + 0.35f || !IsDryAround(heightSampler, px, pz, 1.4f, 0.15f))
            {
                return;
            }

            Vector3 n = heightSampler.SampleTerrainNormal(px, pz);
            if (n.y < 0.52f)
            {
                return;
            }

            if (IsBlockedByExclusions(px, pz, isTree: false, y >= heightSampler.ReservoirWaterY + 2.0f, roadSegments, landmarkCircles, exclusionBoxes))
            {
                return;
            }

            float sc = 0.90f + h2 * 0.55f;
            Vector3 scaleVec = new Vector3(sc, sc * (0.92f + h1 * 0.24f), sc);
            Quaternion rot = Quaternion.Euler(n.z * 12f, h1 * 360f, -n.x * 12f);

            ChunkAccumulator chunk = getChunkAt(px, pz);
            chunk.RiverbankFernMatrices.Add(Matrix4x4.TRS(new Vector3(px, y, pz), rot, scaleVec));
            chunk.RiverbankFernColors.Add(ComputeBananaFernTintLinear(h1, h2));
            chunk.ExpandY(y - 0.2f, y + 1.4f);
            placedFerns++;
        }

        private static InstancedSubBatch[] BuildSubBatches(List<Matrix4x4> matrices, List<Vector4> colors)
        {
            int total = matrices.Count;
            if (total == 0)
            {
                return Array.Empty<InstancedSubBatch>();
            }

            int batchCount = (total + MaxMatricesPerBatch - 1) / MaxMatricesPerBatch;
            InstancedSubBatch[] batches = new InstancedSubBatch[batchCount];
            for (int b = 0; b < batchCount; b++)
            {
                int start = b * MaxMatricesPerBatch;
                int len = Mathf.Min(MaxMatricesPerBatch, total - start);
                Matrix4x4[] matSlice = new Matrix4x4[len];
                Vector4[] colSlice = new Vector4[len];
                for (int k = 0; k < len; k++)
                {
                    matSlice[k] = matrices[start + k];
                    colSlice[k] = colors[start + k];
                }

                MaterialPropertyBlock mpb = new MaterialPropertyBlock();
                mpb.SetVectorArray(IdBaseColor, colSlice);
                batches[b] = new InstancedSubBatch
                {
                    Matrices = matSlice,
                    PropertyBlock = mpb
                };
            }
            return batches;
        }

        private void UpdateFoliageInteractorGlobals(Camera cam, Vector3 camPos)
        {
            if (!_interactorRefsProbed)
            {
                _interactorRefsProbed = true;
                if (cam != null)
                {
                    _cachedPlayerAvatar = cam.GetComponent<PlayerAvatarController>();
                }
                if (_cachedPlayerAvatar == null)
                {
                    _cachedPlayerAvatar = FindFirstObjectByType<PlayerAvatarController>();
                }
                _cachedAgentManager = FindFirstObjectByType<SimulationAgentManager>();
            }

            Vector4 primary = _hasManualInteractorOverride ? _manualInteractorVec : Vector4.zero;
            Transform primaryTransform = null;

            if (primary.w <= 0.05f && _cachedAgentManager != null)
            {
                if (_cachedPlayerAvatar != null && _cachedPlayerAvatar.HasControlledAvatar)
                {
                    primaryTransform = _cachedAgentManager.TryGetAgentTransform(_cachedPlayerAvatar.ControlledPersonaId);
                    if (primaryTransform != null)
                    {
                        Vector3 p = primaryTransform.position;
                        primary = new Vector4(p.x, p.y, p.z, 1.85f);
                    }
                }

                if (primary.w <= 0.05f && !string.IsNullOrEmpty(_cachedAgentManager.SelectedPersonaId))
                {
                    primaryTransform = _cachedAgentManager.TryGetAgentTransform(_cachedAgentManager.SelectedPersonaId);
                    if (primaryTransform != null)
                    {
                        Vector3 p = primaryTransform.position;
                        primary = new Vector4(p.x, p.y, p.z, 1.80f);
                    }
                }
            }

            Vector4 extra0 = Vector4.zero;
            Vector4 extra1 = Vector4.zero;
            Vector4 extra2 = Vector4.zero;

            if (_cachedAgentManager != null)
            {
                IReadOnlyList<SimulationAgentManager.VillagerEntity> agents = _cachedAgentManager.Agents;
                int agentCount = agents.Count;
                float bestSq0 = 7225f; // 85m max grass-parting interest radius around camera
                float bestSq1 = 7225f;
                float bestSq2 = 7225f;
                float bestPrimarySq = 7225f;

                for (int i = 0; i < agentCount; i++)
                {
                    SimulationAgentManager.VillagerEntity ent = agents[i];
                    Transform tr = ent != null ? ent.RootTransform : null;
                    if (tr == null || tr == primaryTransform)
                    {
                        continue;
                    }

                    Vector3 vp = tr.position;
                    float dSq = (vp - camPos).sqrMagnitude;
                    if (dSq >= 7225f)
                    {
                        continue;
                    }

                    if (primary.w <= 0.05f && dSq < bestPrimarySq)
                    {
                        // Demote previous primary into extra slots if we find an even closer foreground villager
                        if (primaryTransform != null)
                        {
                            Vector3 prevP = primaryTransform.position;
                            float prevSq = bestPrimarySq;
                            if (prevSq < bestSq0)
                            {
                                bestSq2 = bestSq1; extra2 = extra1;
                                bestSq1 = bestSq0; extra1 = extra0;
                                bestSq0 = prevSq; extra0 = new Vector4(prevP.x, prevP.y, prevP.z, 1.65f);
                            }
                        }
                        bestPrimarySq = dSq;
                        primaryTransform = tr;
                        primary = new Vector4(vp.x, vp.y, vp.z, 1.75f);
                        continue;
                    }

                    Vector4 cand = new Vector4(vp.x, vp.y, vp.z, 1.65f);
                    if (dSq < bestSq0)
                    {
                        bestSq2 = bestSq1; extra2 = extra1;
                        bestSq1 = bestSq0; extra1 = extra0;
                        bestSq0 = dSq; extra0 = cand;
                    }
                    else if (dSq < bestSq1)
                    {
                        bestSq2 = bestSq1; extra2 = extra1;
                        bestSq1 = dSq; extra1 = cand;
                    }
                    else if (dSq < bestSq2)
                    {
                        bestSq2 = dSq; extra2 = cand;
                    }
                }
            }

            Shader.SetGlobalVector(IdInteractorPos, primary);
            Shader.SetGlobalVector(IdInteractorExtra0, extra0);
            Shader.SetGlobalVector(IdInteractorExtra1, extra1);
            Shader.SetGlobalVector(IdInteractorExtra2, extra2);
        }

        private void LateUpdate()
        {
            Camera cam = _cachedMainCamera;
            if (cam == null || !cam.isActiveAndEnabled)
            {
                cam = Camera.main;
                _cachedMainCamera = cam;
                if (cam == null)
                {
                    return;
                }
            }

            Vector3 camPos = cam.transform.position;
            UpdateFoliageInteractorGlobals(cam, camPos);
            if (_chunks.Count == 0 && _grassChunks.Count == 0)
            {
                return;
            }

            GeometryUtility.CalculateFrustumPlanes(cam, _frustumPlanes);
            float maxTreeSq = maxTreeCullDistanceM * maxTreeCullDistanceM;
            float lodSplitSq = _lodSplitDistM * _lodSplitDistM;
            float shadowTreeDist = Mathf.Min(maxTreeCullDistanceM, _shadowTreeDistM);
            float shadowTreeSq = shadowTreeDist * shadowTreeDist;
            bool shadowsEnabled = _shadowTreeDistM > 0.01f;
            bool drawGrass = maxGrassCullDistanceM > 0.0f;
            bool drawWildflowers = maxWildflowerCullDistanceM > 0.0f;
            bool drawBananaFern = maxBananaFernCullDistanceM > 0.0f;
            bool drawFirefliesRange = maxFireflyCullDistanceM > 0.0f;
            float grassLod0Sq = _grassLod0DistM * _grassLod0DistM;
            float maxGrassSq = maxGrassCullDistanceM * maxGrassCullDistanceM;
            float maxWildflowerSq = maxWildflowerCullDistanceM * maxWildflowerCullDistanceM;
            float maxBananaFernSq = maxBananaFernCullDistanceM * maxBananaFernCullDistanceM;
            float maxFireflySq = maxFireflyCullDistanceM * maxFireflyCullDistanceM;

            // Zero-GC diurnal & weather gates:
            // - Skip fireflies in bright daytime (_FreeGuyDayFactor >= 0.65)
            // - Skip Komorebi sunbeams & sunlit pollen at moonlit night (_FreeGuyDayFactor <= 0.12) or heavy rain (_FreeGuyWetness >= 0.80)
            Vector4 atmosExtra = Shader.GetGlobalVector(IdAtmosphereExtra);
            bool globalsReady = atmosExtra.w > 0.5f;
            float dayFactor = globalsReady ? Shader.GetGlobalFloat(IdDayFactor) : 1.0f;
            float wetness = globalsReady ? Shader.GetGlobalFloat(IdWetness) : 0.0f;
            Vector4 sunDirVec = Shader.GetGlobalVector(IdSunDir);
            float sunElevY = (sunDirVec.sqrMagnitude > 0.001f) ? sunDirVec.y : 0.72f;

            bool drawFireflies = drawFirefliesRange && dayFactor < 0.65f;
            bool komorebiActive = (dayFactor > 0.12f) && (sunElevY > 0.06f) && (wetness < 0.80f);
            bool drawKomorebi = (maxKomorebiCullDistanceM > 0.0f) && komorebiActive;
            bool drawPollen = (maxPollenCullDistanceM > 0.0f) && komorebiActive;
            float maxKomorebiSq = maxKomorebiCullDistanceM * maxKomorebiCullDistanceM;
            float maxPollenSq = maxPollenCullDistanceM * maxPollenCullDistanceM;

            for (int i = 0; i < _chunks.Count; i++)
            {
                BiomeChunk chunk = _chunks[i];
                Vector3 closest = chunk.BoundsWS.ClosestPoint(camPos);
                float distSq = (closest - camPos).sqrMagnitude;
                bool inRangeAndFrustum = (distSq <= maxTreeSq) && GeometryUtility.TestPlanesAABB(_frustumPlanes, chunk.BoundsWS);

                bool wantLod0 = inRangeAndFrustum && (distSq <= lodSplitSq);
                bool wantLod1 = inRangeAndFrustum && (distSq > lodSplitSq);
                bool wantGrassLod0 = inRangeAndFrustum && drawGrass && (_grassLod0DistM > 0.0f) && (distSq <= grassLod0Sq);
                bool wantGrass = inRangeAndFrustum && drawGrass && !wantGrassLod0 && (distSq <= maxGrassSq);
                bool wantWildflower = inRangeAndFrustum && drawWildflowers && (distSq <= maxWildflowerSq);
                bool wantBananaFern = inRangeAndFrustum && drawBananaFern && (distSq <= maxBananaFernSq);

                if (wantLod0 != chunk.Lod0Visible)
                {
                    chunk.Lod0Visible = wantLod0;
                    if (chunk.BroadleafLod0 != null) chunk.BroadleafLod0.enabled = wantLod0;
                    if (chunk.HoaBanLod0 != null) chunk.HoaBanLod0.enabled = wantLod0;
                    if (chunk.BambooLod0 != null) chunk.BambooLod0.enabled = wantLod0;
                    if (chunk.KarstLod0 != null) chunk.KarstLod0.enabled = wantLod0;
                }

                bool wantShadow = wantLod0 && shadowsEnabled && (distSq <= shadowTreeSq);
                if (wantLod0 && wantShadow != chunk.Lod0ShadowOn)
                {
                    chunk.Lod0ShadowOn = wantShadow;
                    ShadowCastingMode treeShadow = wantShadow ? ShadowCastingMode.On : ShadowCastingMode.Off;
                    if (chunk.BroadleafLod0 != null) chunk.BroadleafLod0.shadowCastingMode = treeShadow;
                    if (chunk.HoaBanLod0 != null) chunk.HoaBanLod0.shadowCastingMode = treeShadow;
                    if (chunk.BambooLod0 != null) chunk.BambooLod0.shadowCastingMode = treeShadow;
                    if (chunk.KarstLod0 != null) chunk.KarstLod0.shadowCastingMode = treeShadow;
                }

                if (wantLod1 != chunk.Lod1Visible)
                {
                    chunk.Lod1Visible = wantLod1;
                    if (chunk.BroadleafLod1 != null) chunk.BroadleafLod1.enabled = wantLod1;
                    if (chunk.HoaBanLod1 != null) chunk.HoaBanLod1.enabled = wantLod1;
                    if (chunk.BambooLod1 != null) chunk.BambooLod1.enabled = wantLod1;
                    if (chunk.KarstLod1 != null) chunk.KarstLod1.enabled = wantLod1;
                }

                if (wantGrass != chunk.GrassVisible)
                {
                    chunk.GrassVisible = wantGrass;
                    if (chunk.GrassDetail != null) chunk.GrassDetail.enabled = wantGrass;
                }

                if (wantWildflower != chunk.WildflowerVisible)
                {
                    chunk.WildflowerVisible = wantWildflower;
                    if (chunk.WildflowerDetail != null) chunk.WildflowerDetail.enabled = wantWildflower;
                }

                if (wantBananaFern != chunk.BananaFernVisible)
                {
                    chunk.BananaFernVisible = wantBananaFern;
                    if (chunk.BananaPalmDetail != null) chunk.BananaPalmDetail.enabled = wantBananaFern;
                    if (chunk.RiverbankFernDetail != null) chunk.RiverbankFernDetail.enabled = wantBananaFern;
                }

                if (!inRangeAndFrustum)
                {
                    continue;
                }

                if (wantGrassLod0)
                {
                    DrawBatchArray(grassTuftMesh, grassTuftMaterial, chunk.GrassLod0Batches, ShadowCastingMode.Off, chunk.BoundsWS);
                }

                if (drawKomorebi && distSq <= maxKomorebiSq)
                {
                    DrawBatchArray(komorebiShaftMesh, komorebiShaftMaterial, chunk.KomorebiShaftBatches, ShadowCastingMode.Off, chunk.BoundsWS);
                }

                if (drawPollen && distSq <= maxPollenSq)
                {
                    DrawBatchArray(sunlitPollenMesh, sunlitPollenMaterial, chunk.SunlitPollenBatches, ShadowCastingMode.Off, chunk.BoundsWS);
                }

                if (drawFireflies && distSq <= maxFireflySq)
                {
                    DrawBatchArray(fireflyMesh, fireflyMaterial, chunk.FireflyBatches, ShadowCastingMode.Off, chunk.BoundsWS);
                }
            }

            // 45m x 45m fine-grain meadow grass & wildflower frustum/LOD pass (full 15-blade LOD0 strictly within foreground radius!)
            float maxGrassOrWfSq = Mathf.Max(drawGrass ? maxGrassSq : 0f, drawWildflowers ? maxWildflowerSq : 0f);
            for (int i = 0; i < _grassChunks.Count; i++)
            {
                GrassFineChunk gChunk = _grassChunks[i];
                bool inRangeAndFrustum = false;
                float distSq = float.MaxValue;
                if (maxGrassOrWfSq > 0f)
                {
                    Vector3 closest = gChunk.BoundsWS.ClosestPoint(camPos);
                    distSq = (closest - camPos).sqrMagnitude;
                    inRangeAndFrustum = (distSq <= maxGrassOrWfSq) && GeometryUtility.TestPlanesAABB(_frustumPlanes, gChunk.BoundsWS);
                }

                bool wantGrassLod0 = inRangeAndFrustum && drawGrass && (_grassLod0DistM > 0.0f) && (distSq <= grassLod0Sq);
                bool wantGrassLod1 = inRangeAndFrustum && drawGrass && !wantGrassLod0 && (distSq <= maxGrassSq);
                bool wantWildflower = inRangeAndFrustum && drawWildflowers && (distSq <= maxWildflowerSq);

                if (wantGrassLod1 != gChunk.GrassVisible)
                {
                    gChunk.GrassVisible = wantGrassLod1;
                    if (gChunk.GrassDetail != null) gChunk.GrassDetail.enabled = wantGrassLod1;
                }

                if (wantWildflower != gChunk.WildflowerVisible)
                {
                    gChunk.WildflowerVisible = wantWildflower;
                    if (gChunk.WildflowerDetail != null) gChunk.WildflowerDetail.enabled = wantWildflower;
                }

                if (wantGrassLod0)
                {
                    DrawBatchArray(grassTuftMesh, grassTuftMaterial, gChunk.GrassLod0Batches, ShadowCastingMode.Off, gChunk.BoundsWS);
                }
            }
        }

        private static void DrawBatchArray(
            Mesh mesh,
            Material material,
            InstancedSubBatch[] batches,
            ShadowCastingMode shadowMode,
            in Bounds worldBounds)
        {
            if (mesh == null || material == null || batches.Length == 0)
            {
                return;
            }

            RenderParams rp = new RenderParams(material)
            {
                shadowCastingMode = shadowMode,
                receiveShadows = true,
                layer = 0,
                lightProbeUsage = LightProbeUsage.Off,
                reflectionProbeUsage = ReflectionProbeUsage.Off,
                worldBounds = worldBounds
            };

            for (int b = 0; b < batches.Length; b++)
            {
                Matrix4x4[] mats = batches[b].Matrices;
                if (mats.Length > 0)
                {
                    rp.matProps = batches[b].PropertyBlock;
                    Graphics.RenderMeshInstanced(in rp, mesh, 0, mats, mats.Length);
                }
            }
        }

        // =========================================================================
        // Procedural Studio Ghibli Botanical, Stepped Karst & Firefly Synthesizers
        // =========================================================================

        private static void AppendTaperedTreeLimb(
            GhibliMeshBuilder b,
            Vector3 start,
            Vector3 end,
            float rStart,
            float rEnd,
            int segments,
            Color32 col)
        {
            Vector3 delta = end - start;
            float len = delta.magnitude;
            if (len < 0.04f)
            {
                return;
            }
            Quaternion rot = Quaternion.FromToRotation(Vector3.up, delta / len);
            b.AddCylinderY(start, len, rStart, rEnd, segments, col, rot);
        }

        /// <summary>
        /// Synthesizes 3 distinct crown-normal-baked Studio Ghibli grand overlapping broadleaf canopy silhouettes:
        /// - variant 0: Grand wide-spreading Chò chỉ umbrella canopy (flared buttress roots + broad billowing 9-lobe crown)
        /// - variant 1: Grand 3-tiered Sau sau highland canopy (tall sculpted trunk + 3 wide billowing Kazuo Oga shelves)
        /// - variant 2: Lush ancient Totoro/Nghiến billowing cauliflower dome (forked trunk + thick overlapping cloud dome)
        /// Uses lean 7x12 smooth spherical-normal puffs so GPU vertex/shadow cost drops sharply while crowns read
        /// ~1.4x fuller &amp; wider locally (~1.75-1.95x wider in world space when combined with forest scale).
        /// </summary>
        public static Mesh BuildBroadleafTreeVariantMesh(int variant)
        {
            int v = ((variant % 3) + 3) % 3;
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            Color32 barkDark  = GhibliMeshBuilder.Hex("#473528");
            Color32 barkWarm  = GhibliMeshBuilder.Hex("#654c39");
            Color32 colShadow = GhibliMeshBuilder.Hex("#256936");
            Color32 colDeep   = GhibliMeshBuilder.Hex("#317f3a");
            Color32 colMid    = GhibliMeshBuilder.Hex("#449a3d");
            Color32 colLush   = GhibliMeshBuilder.Hex("#58b042");
            Color32 colSunlit = GhibliMeshBuilder.Hex("#74c94b");

            const int rings = 7;
            const int sectors = 12;

            if (v == 0)
            {
                // Variant 0: Grand wide-spreading Chò chỉ billowing umbrella tree (local spread ~5.0m radius)
                Vector2[] trunkProfile =
                {
                    new Vector2(0.68f, -1.45f),
                    new Vector2(0.52f, -0.15f),
                    new Vector2(0.39f,  0.90f),
                    new Vector2(0.31f,  2.55f),
                    new Vector2(0.24f,  4.45f),
                    new Vector2(0.12f,  5.40f)
                };
                b.AddLatheY(Vector3.zero, trunkProfile, 7, barkDark, barkWarm, null, Vector2.zero);

                // 4 tropical buttress root fins anchoring deeply into steep mountain slopes
                for (int rf = 0; rf < 4; rf++)
                {
                    float az = rf * Mathf.PI * 0.5f + 0.38f;
                    Vector3 dir = new Vector3(Mathf.Cos(az), 0f, Mathf.Sin(az));
                    AppendTaperedTreeLimb(
                        b,
                        dir * 0.72f + new Vector3(0f, -1.35f, 0f),
                        dir * 0.20f + new Vector3(0f, 1.15f, 0f),
                        0.20f,
                        0.10f,
                        5,
                        barkDark);
                }

                // 4 wide-reaching boughs supporting the broad billowing umbrella canopy
                AppendTaperedTreeLimb(b, new Vector3(0f, 3.85f, 0f), new Vector3( 2.65f, 5.75f,  0.78f), 0.20f, 0.09f, 5, barkWarm);
                AppendTaperedTreeLimb(b, new Vector3(0f, 3.95f, 0f), new Vector3(-2.58f, 5.65f,  0.92f), 0.19f, 0.09f, 5, barkWarm);
                AppendTaperedTreeLimb(b, new Vector3(0f, 4.05f, 0f), new Vector3( 0.88f, 5.85f, -2.55f), 0.18f, 0.09f, 5, barkWarm);
                AppendTaperedTreeLimb(b, new Vector3(0f, 3.80f, 0f), new Vector3(-1.05f, 5.55f, -2.42f), 0.18f, 0.09f, 5, barkWarm);

                Vector3 crownOrigin = new Vector3(0f, 6.25f, 0f);
                b.AddOrganicFoliagePuff(new Vector3( 0.00f, 7.25f,  0.00f), crownOrigin, new Vector3(3.35f, 2.32f, 3.25f), rings, sectors, colLush,   0.12f, 1.1f);
                b.AddOrganicFoliagePuff(new Vector3( 2.88f, 5.95f,  0.86f), crownOrigin, new Vector3(2.68f, 1.88f, 2.52f), rings, sectors, colMid,    0.29f, 2.3f);
                b.AddOrganicFoliagePuff(new Vector3(-2.82f, 5.85f,  1.05f), crownOrigin, new Vector3(2.62f, 1.86f, 2.48f), rings, sectors, colMid,    0.46f, 3.7f);
                b.AddOrganicFoliagePuff(new Vector3( 1.02f, 6.08f, -2.74f), crownOrigin, new Vector3(2.58f, 1.84f, 2.52f), rings, sectors, colDeep,   0.61f, 5.1f);
                b.AddOrganicFoliagePuff(new Vector3(-1.26f, 5.78f, -2.56f), crownOrigin, new Vector3(2.52f, 1.78f, 2.42f), rings, sectors, colDeep,   0.75f, 6.4f);
                b.AddOrganicFoliagePuff(new Vector3( 0.34f, 6.18f,  2.68f), crownOrigin, new Vector3(2.56f, 1.84f, 2.48f), rings, sectors, colLush,   0.88f, 7.9f);
                b.AddOrganicFoliagePuff(new Vector3( 0.42f, 8.65f, -0.26f), crownOrigin, new Vector3(2.38f, 1.72f, 2.28f), rings, sectors, colSunlit, 0.34f, 9.2f);
                b.AddOrganicFoliagePuff(new Vector3(-1.55f, 7.75f,  0.82f), crownOrigin, new Vector3(2.10f, 1.56f, 2.04f), rings, sectors, colSunlit, 0.67f, 4.9f);
                b.AddOrganicFoliagePuff(new Vector3(-0.18f, 4.88f,  0.22f), crownOrigin, new Vector3(2.96f, 1.52f, 2.88f), rings, sectors, colShadow, 0.53f, 4.4f);

                return b.ToMesh("GhibliBroadleaf9x14_ChoChi_Mesh");
            }

            if (v == 1)
            {
                // Variant 1: Grand 3-tiered Sau sau highland billowing canopy (local spread ~4.3m, height ~11.4m)
                Vector2[] trunkProfile =
                {
                    new Vector2(0.56f, -1.45f),
                    new Vector2(0.42f, -0.10f),
                    new Vector2(0.32f,  1.25f),
                    new Vector2(0.25f,  3.75f),
                    new Vector2(0.18f,  6.50f),
                    new Vector2(0.09f,  8.65f)
                };
                b.AddLatheY(Vector3.zero, trunkProfile, 7, barkDark, barkWarm, Quaternion.Euler(1.5f, 0f, -1.2f), Vector2.zero);

                // Ascending lateral branches for lower & middle billowing shelves
                AppendTaperedTreeLimb(b, new Vector3(0f, 3.55f, 0f), new Vector3( 2.05f, 4.65f,  0.58f), 0.16f, 0.07f, 5, barkWarm);
                AppendTaperedTreeLimb(b, new Vector3(0f, 3.65f, 0f), new Vector3(-1.92f, 4.72f,  0.88f), 0.16f, 0.07f, 5, barkWarm);
                AppendTaperedTreeLimb(b, new Vector3(0f, 3.70f, 0f), new Vector3(-0.18f, 4.78f, -1.98f), 0.15f, 0.07f, 5, barkWarm);
                AppendTaperedTreeLimb(b, new Vector3(0f, 5.95f, 0f), new Vector3( 1.48f, 6.95f, -0.62f), 0.13f, 0.06f, 5, barkWarm);
                AppendTaperedTreeLimb(b, new Vector3(0f, 6.05f, 0f), new Vector3(-1.38f, 7.05f,  0.72f), 0.13f, 0.06f, 5, barkWarm);

                // Tier 1: Broad lower billowing skirt shelf knitting into neighboring trees
                Vector3 tier1Origin = new Vector3(0f, 4.60f, 0f);
                b.AddOrganicFoliagePuff(new Vector3( 1.82f, 4.88f,  0.54f), tier1Origin, new Vector3(2.65f, 1.56f, 2.52f), rings, sectors, colDeep,   0.18f, 1.7f);
                b.AddOrganicFoliagePuff(new Vector3(-1.74f, 4.94f,  0.82f), tier1Origin, new Vector3(2.58f, 1.54f, 2.48f), rings, sectors, colMid,    0.37f, 3.1f);
                b.AddOrganicFoliagePuff(new Vector3(-0.14f, 4.96f, -1.78f), tier1Origin, new Vector3(2.56f, 1.52f, 2.46f), rings, sectors, colShadow, 0.54f, 4.8f);

                // Tier 2: Lush mid-elevation highland billowing shelf
                Vector3 tier2Origin = new Vector3(0f, 7.05f, 0f);
                b.AddOrganicFoliagePuff(new Vector3( 1.24f, 7.30f, -0.52f), tier2Origin, new Vector3(2.26f, 1.52f, 2.18f), rings, sectors, colMid,    0.26f, 6.2f);
                b.AddOrganicFoliagePuff(new Vector3(-1.20f, 7.36f,  0.64f), tier2Origin, new Vector3(2.22f, 1.48f, 2.14f), rings, sectors, colLush,   0.63f, 7.5f);
                b.AddOrganicFoliagePuff(new Vector3( 0.12f, 7.42f,  1.05f), tier2Origin, new Vector3(2.12f, 1.44f, 2.06f), rings, sectors, colLush,   0.79f, 8.9f);

                // Tier 3: Sunlit apical crown turret creating organic highland skyline variation
                Vector3 tier3Origin = new Vector3(0f, 9.25f, 0f);
                b.AddOrganicFoliagePuff(new Vector3( 0.14f, 9.45f, -0.12f), tier3Origin, new Vector3(1.98f, 1.62f, 1.92f), rings, sectors, colLush,   0.42f, 2.6f);
                b.AddOrganicFoliagePuff(new Vector3(-0.08f, 10.45f, 0.08f), tier3Origin, new Vector3(1.48f, 1.38f, 1.44f), rings, sectors, colSunlit, 0.88f, 5.9f);

                return b.ToMesh("GhibliBroadleaf9x14_SauSau_Mesh");
            }

            // Variant 2: Lush ancient Totoro/Nghiến billowing cauliflower dome (local spread ~4.5m radius)
            Vector2[] roundedTrunk =
            {
                new Vector2(0.62f, -1.45f),
                new Vector2(0.46f, -0.10f),
                new Vector2(0.35f,  1.15f),
                new Vector2(0.28f,  3.15f),
                new Vector2(0.18f,  4.40f)
            };
            b.AddLatheY(Vector3.zero, roundedTrunk, 7, barkDark, barkWarm, null, Vector2.zero);
            AppendTaperedTreeLimb(b, new Vector3(0f, 2.95f, 0f), new Vector3(-1.38f, 5.45f,  0.64f), 0.22f, 0.10f, 5, barkWarm);
            AppendTaperedTreeLimb(b, new Vector3(0f, 3.05f, 0f), new Vector3( 1.34f, 5.65f, -0.56f), 0.21f, 0.10f, 5, barkWarm);
            AppendTaperedTreeLimb(b, new Vector3(0f, 3.35f, 0f), new Vector3( 0.28f, 5.55f,  1.42f), 0.18f, 0.09f, 5, barkWarm);

            Vector3 domeOrigin = new Vector3(0f, 6.20f, 0f);
            b.AddOrganicFoliagePuff(new Vector3( 0.00f, 7.05f,  0.00f), domeOrigin, new Vector3(3.05f, 2.65f, 2.98f), rings, sectors, colLush,   0.15f, 1.4f);
            b.AddOrganicFoliagePuff(new Vector3(-1.92f, 5.95f,  0.84f), domeOrigin, new Vector3(2.44f, 2.12f, 2.38f), rings, sectors, colMid,    0.33f, 2.9f);
            b.AddOrganicFoliagePuff(new Vector3( 1.88f, 6.12f, -0.72f), domeOrigin, new Vector3(2.46f, 2.14f, 2.40f), rings, sectors, colMid,    0.51f, 4.3f);
            b.AddOrganicFoliagePuff(new Vector3( 0.36f, 6.02f,  1.92f), domeOrigin, new Vector3(2.38f, 2.04f, 2.34f), rings, sectors, colLush,   0.67f, 5.8f);
            b.AddOrganicFoliagePuff(new Vector3(-0.34f, 5.85f, -1.88f), domeOrigin, new Vector3(2.34f, 1.98f, 2.28f), rings, sectors, colDeep,   0.82f, 7.1f);
            b.AddOrganicFoliagePuff(new Vector3( 0.26f, 8.65f,  0.18f), domeOrigin, new Vector3(2.18f, 1.88f, 2.12f), rings, sectors, colSunlit, 0.44f, 8.6f);
            b.AddOrganicFoliagePuff(new Vector3(-1.12f, 7.65f, -0.68f), domeOrigin, new Vector3(1.96f, 1.68f, 1.92f), rings, sectors, colSunlit, 0.59f, 6.2f);
            b.AddOrganicFoliagePuff(new Vector3( 0.00f, 4.78f,  0.06f), domeOrigin, new Vector3(2.68f, 1.56f, 2.62f), rings, sectors, colShadow, 0.91f, 3.5f);

            return b.ToMesh("GhibliBroadleaf9x14_Rounded_Mesh");
        }

        /// <summary>
        /// Synthesizes a smooth 7x12 crown-normal-baked Northwest Vietnam Hoa Ban (Bauhinia variegata)
        /// lush flowering highland tree scaled to weave organically into the grand overlapping forest blanket.
        /// </summary>
        public static Mesh BuildHoaBanSmoothTreeMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 barkBase   = GhibliMeshBuilder.Hex("#5d4c42");
            Color32 barkLight  = GhibliMeshBuilder.Hex("#837063");
            Color32 petalIvory = GhibliMeshBuilder.Hex("#fdeff5");
            Color32 petalBlush = GhibliMeshBuilder.Hex("#f5d4e2");
            Color32 petalMauve = GhibliMeshBuilder.Hex("#e5b8cf");
            Color32 springLeaf = GhibliMeshBuilder.Hex("#6bb245");

            const int rings = 7;
            const int sectors = 12;

            Vector2[] trunkProfile =
            {
                new Vector2(0.54f, -1.35f),
                new Vector2(0.40f, -0.10f),
                new Vector2(0.31f,  1.10f),
                new Vector2(0.24f,  2.95f),
                new Vector2(0.16f,  4.30f)
            };
            b.AddLatheY(Vector3.zero, trunkProfile, 7, barkBase, barkLight, Quaternion.Euler(2.0f, 0f, 1.5f), Vector2.zero);

            AppendTaperedTreeLimb(b, new Vector3(0f, 2.85f, 0f), new Vector3( 1.92f, 5.45f,  0.68f), 0.18f, 0.08f, 5, barkLight);
            AppendTaperedTreeLimb(b, new Vector3(0f, 2.95f, 0f), new Vector3(-1.84f, 5.35f,  0.78f), 0.18f, 0.08f, 5, barkLight);
            AppendTaperedTreeLimb(b, new Vector3(0f, 3.15f, 0f), new Vector3( 0.18f, 5.55f, -1.88f), 0.17f, 0.08f, 5, barkLight);

            Vector3 crownOrigin = new Vector3(0f, 6.25f, 0f);
            b.AddOrganicFoliagePuff(new Vector3( 0.00f, 7.05f,  0.00f), crownOrigin, new Vector3(2.92f, 2.48f, 2.84f), rings, sectors, petalBlush, 0.14f, 1.9f);
            b.AddOrganicFoliagePuff(new Vector3( 2.04f, 6.08f,  0.74f), crownOrigin, new Vector3(2.28f, 1.92f, 2.20f), rings, sectors, petalIvory, 0.31f, 3.4f);
            b.AddOrganicFoliagePuff(new Vector3(-1.96f, 5.98f,  0.86f), crownOrigin, new Vector3(2.24f, 1.88f, 2.16f), rings, sectors, petalBlush, 0.48f, 4.9f);
            b.AddOrganicFoliagePuff(new Vector3( 0.24f, 6.12f, -2.02f), crownOrigin, new Vector3(2.22f, 1.86f, 2.16f), rings, sectors, petalMauve, 0.64f, 6.3f);
            b.AddOrganicFoliagePuff(new Vector3(-0.26f, 6.18f,  1.94f), crownOrigin, new Vector3(2.20f, 1.84f, 2.12f), rings, sectors, petalBlush, 0.78f, 7.8f);
            b.AddOrganicFoliagePuff(new Vector3( 0.28f, 8.42f, -0.18f), crownOrigin, new Vector3(2.08f, 1.78f, 2.02f), rings, sectors, petalIvory, 0.39f, 9.1f);
            b.AddOrganicFoliagePuff(new Vector3(-0.80f, 5.05f, -0.48f), crownOrigin, new Vector3(2.02f, 1.44f, 1.96f), rings, sectors, springLeaf, 0.86f, 2.7f);
            b.AddOrganicFoliagePuff(new Vector3( 0.90f, 5.10f,  0.60f), crownOrigin, new Vector3(1.96f, 1.40f, 1.90f), rings, sectors, petalMauve, 0.93f, 5.2f);

            return b.ToMesh("GhibliHoaBan9x14_Mesh");
        }

        /// <summary>
        /// Compact 5x9 crown-normal-baked LOD1 silhouettes matched 1:1 to the 3 grand LOD0 broadleaf variants &amp; Hoa Ban.
        /// </summary>
        public static Mesh BuildBroadleafTreeLod1SmoothMesh(int variant, bool floweringHoaBan = false)
        {
            int v = ((variant % 3) + 3) % 3;
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            Color32 barkCol = floweringHoaBan ? GhibliMeshBuilder.Hex("#6d5a4e") : GhibliMeshBuilder.Hex("#564030");
            Color32 colLow  = floweringHoaBan ? GhibliMeshBuilder.Hex("#e5b8cf") : GhibliMeshBuilder.Hex("#2e7939");
            Color32 colMid  = floweringHoaBan ? GhibliMeshBuilder.Hex("#f5d4e2") : GhibliMeshBuilder.Hex("#479d3e");
            Color32 colTop  = floweringHoaBan ? GhibliMeshBuilder.Hex("#fdeff5") : GhibliMeshBuilder.Hex("#6fc549");

            const int rings = 5;
            const int sectors = 9;

            b.AddCylinderY(new Vector3(0f, -1.25f, 0f), (v == 1 && !floweringHoaBan) ? 8.2f : 6.0f, 0.48f, 0.16f, 6, barkCol);

            if (floweringHoaBan)
            {
                Vector3 c = new Vector3(0f, 6.25f, 0f);
                b.AddOrganicFoliagePuff(new Vector3( 0.00f, 6.85f,  0.00f), c, new Vector3(3.38f, 2.60f, 3.30f), rings, sectors, colMid, 0.22f, 1.9f);
                b.AddOrganicFoliagePuff(new Vector3( 1.68f, 6.05f,  0.62f), c, new Vector3(2.42f, 1.96f, 2.34f), rings, sectors, colLow, 0.54f, 4.1f);
                b.AddOrganicFoliagePuff(new Vector3(-1.58f, 6.10f, -0.54f), c, new Vector3(2.38f, 1.94f, 2.30f), rings, sectors, colMid, 0.76f, 6.3f);
                b.AddOrganicFoliagePuff(new Vector3( 0.20f, 8.35f, -0.12f), c, new Vector3(2.18f, 1.78f, 2.12f), rings, sectors, colTop, 0.38f, 8.5f);
                return b.ToMesh("GhibliHoaBanLod1_Mesh");
            }

            if (v == 0)
            {
                Vector3 c = new Vector3(0f, 6.25f, 0f);
                b.AddOrganicFoliagePuff(new Vector3( 0.00f, 7.00f,  0.00f), c, new Vector3(4.05f, 2.48f, 3.92f), rings, sectors, colMid, 0.20f, 1.2f);
                b.AddOrganicFoliagePuff(new Vector3( 2.25f, 5.95f,  0.70f), c, new Vector3(2.74f, 1.88f, 2.60f), rings, sectors, colLow, 0.52f, 3.6f);
                b.AddOrganicFoliagePuff(new Vector3(-2.18f, 5.90f, -0.64f), c, new Vector3(2.70f, 1.86f, 2.56f), rings, sectors, colLow, 0.74f, 5.9f);
                b.AddOrganicFoliagePuff(new Vector3( 0.32f, 8.55f, -0.22f), c, new Vector3(2.48f, 1.76f, 2.40f), rings, sectors, colTop, 0.38f, 8.1f);
                return b.ToMesh("GhibliBroadleafLod1_ChoChi_Mesh");
            }

            if (v == 1)
            {
                b.AddOrganicFoliagePuff(new Vector3(0.00f, 4.90f, 0.00f), new Vector3(0f, 4.60f, 0f), new Vector3(3.52f, 1.66f, 3.42f), rings, sectors, colLow, 0.24f, 2.1f);
                b.AddOrganicFoliagePuff(new Vector3(0.06f, 7.35f, 0.04f), new Vector3(0f, 7.05f, 0f), new Vector3(2.82f, 1.58f, 2.74f), rings, sectors, colMid, 0.58f, 5.4f);
                b.AddOrganicFoliagePuff(new Vector3(0.00f, 9.75f, 0.00f), new Vector3(0f, 9.25f, 0f), new Vector3(2.04f, 1.70f, 1.98f), rings, sectors, colTop, 0.84f, 7.9f);
                return b.ToMesh("GhibliBroadleafLod1_SauSau_Mesh");
            }

            Vector3 dc = new Vector3(0f, 6.20f, 0f);
            b.AddOrganicFoliagePuff(new Vector3( 0.00f, 6.95f,  0.00f), dc, new Vector3(3.48f, 2.76f, 3.42f), rings, sectors, colMid, 0.25f, 1.8f);
            b.AddOrganicFoliagePuff(new Vector3(-1.46f, 5.95f,  0.66f), dc, new Vector3(2.48f, 2.08f, 2.42f), rings, sectors, colLow, 0.58f, 4.7f);
            b.AddOrganicFoliagePuff(new Vector3( 1.42f, 6.10f, -0.56f), dc, new Vector3(2.50f, 2.10f, 2.44f), rings, sectors, colMid, 0.77f, 6.9f);
            b.AddOrganicFoliagePuff(new Vector3( 0.20f, 8.55f,  0.12f), dc, new Vector3(2.24f, 1.88f, 2.18f), rings, sectors, colTop, 0.42f, 8.8f);
            return b.ToMesh("GhibliBroadleafLod1_Rounded_Mesh");
        }

        private static Color32 WithStoneAO(Color32 c, byte ao)
        {
            return new Color32(c.r, c.g, c.b, ao);
        }

        /// <summary>
        /// Appends an angular, chiseled, stepped horizontal limestone stratum block with crisp dihedral
        /// vertical cleavage faces, horizontal bedding-seam shadow ledges, flat-bench moss patches,
        /// and a deep battered skirt (yBot = -4.85m) so steep Na Hang gorge outcrops never float.
        /// Local Z aligns along the slope contour; Local +X projects outward downslope; Local -X anchors into the cliff.
        /// </summary>
        private static void AppendSteppedKarstStratumBlock(
            GhibliMeshBuilder b,
            Vector3 centerOffset,
            float halfProjX,
            float halfContourZ,
            float ySkirtBot,
            float ySeamMid,
            float yTopBench,
            float skirtFlare,
            float yawTiltDeg,
            float mossCoverage01,
            float seed)
        {
            Color32 colDeepSlate   = WithStoneAO(GhibliMeshBuilder.Hex("#4c545b"), 162);
            Color32 colMidKarst    = WithStoneAO(GhibliMeshBuilder.Hex("#6d757c"), 212);
            Color32 colSunlitKarst = WithStoneAO(GhibliMeshBuilder.Hex("#8e9496"), 242);
            Color32 colBuffBand    = WithStoneAO(GhibliMeshBuilder.Hex("#a9a293"), 246);
            Color32 colBenchStone  = WithStoneAO(GhibliMeshBuilder.Hex("#999c98"), 248);
            Color32 colBenchMoss   = WithStoneAO(GhibliMeshBuilder.Hex("#587e45"), 238);
            Color32 colLushMoss    = WithStoneAO(GhibliMeshBuilder.Hex("#6a924d"), 246);

            // 8-corner chiseled angular polygon in local (X = outward cliff projection, Z = contour span)
            const int corners = 8;
            Quaternion qYaw = Quaternion.Euler(0f, yawTiltDeg, 0f);
            Vector2[] basePoly =
            {
                new Vector2( 1.00f, -0.28f), // sharp downslope prow
                new Vector2( 0.86f,  0.54f), // chiseled front-right facet
                new Vector2( 0.22f,  0.98f), // right contour shoulder
                new Vector2(-0.74f,  0.92f), // upslope right anchor
                new Vector2(-1.00f,  0.30f), // upslope cliff back
                new Vector2(-0.96f, -0.44f), // upslope left anchor
                new Vector2(-0.28f, -1.00f), // left contour shoulder
                new Vector2( 0.68f, -0.82f)  // chiseled front-left facet
            };

            Vector3[] botRing = new Vector3[corners];
            Vector3[] midInRing = new Vector3[corners];
            Vector3[] midOutRing = new Vector3[corners];
            Vector3[] topRing = new Vector3[corners];

            for (int i = 0; i < corners; i++)
            {
                float jitterR = 0.88f + 0.22f * Mathf.Sin(i * 2.37f + seed * 5.1f);
                float px = basePoly[i].x * halfProjX * jitterR;
                float pz = basePoly[i].y * halfContourZ * (0.90f + 0.18f * Mathf.Cos(i * 1.91f + seed * 3.7f));
                Vector3 localXZ = qYaw * new Vector3(px, 0f, pz);

                // Quantized stepped horizontal bedding ledge (~8cm subtle undulation, never spherical!)
                float benchJitter = 0.05f * Mathf.Sin(i * 1.7f + seed * 4.3f);
                topRing[i]    = centerOffset + new Vector3(localXZ.x * 0.90f, yTopBench + benchJitter, localXZ.z * 0.92f);
                midOutRing[i] = centerOffset + new Vector3(localXZ.x * 1.02f, ySeamMid + benchJitter * 0.6f, localXZ.z * 1.01f);
                midInRing[i]  = centerOffset + new Vector3(localXZ.x * 0.95f, ySeamMid + 0.09f + benchJitter * 0.6f, localXZ.z * 0.96f);
                botRing[i]    = centerOffset + new Vector3(localXZ.x * skirtFlare, ySkirtBot, localXZ.z * skirtFlare);
            }

            Vector2 uvZero = Vector2.zero;
            for (int i = 0; i < corners; i++)
            {
                int next = (i + 1) % corners;
                Vector3 midEdge = 0.5f * (midOutRing[i] + midOutRing[next]) - centerOffset;
                Vector3 outDir = new Vector3(midEdge.x, 0.08f, midEdge.z);
                if (outDir.sqrMagnitude < 1e-5f) outDir = Vector3.right;
                outDir.Normalize();

                bool warmCalciteFace = ((i + Mathf.RoundToInt(seed * 3f)) % 3) == 0;
                Color32 upperWallTop = warmCalciteFace ? colBuffBand : colSunlitKarst;
                Color32 lowerWallTop = warmCalciteFace ? colSunlitKarst : colMidKarst;

                // Lower battered cliff skirt -> mid horizontal bedding ledge
                b.AddRibbonQuad(
                    botRing[i], botRing[next], midOutRing[next], midOutRing[i],
                    colDeepSlate, colDeepSlate, lowerWallTop, lowerWallTop,
                    uvZero, uvZero, uvZero, uvZero,
                    outDir);

                // Narrow stepped horizontal bedding-seam shelf (creates crisp geological stratum line!)
                b.AddRibbonQuad(
                    midOutRing[i], midOutRing[next], midInRing[next], midInRing[i],
                    lowerWallTop, lowerWallTop, colDeepSlate, colDeepSlate,
                    uvZero, uvZero, uvZero, uvZero,
                    Vector3.up);

                // Upper vertical chiseled cleavage face -> flat stratum bench brow
                b.AddRibbonQuad(
                    midInRing[i], midInRing[next], topRing[next], topRing[i],
                    colDeepSlate, colDeepSlate, upperWallTop, upperWallTop,
                    uvZero, uvZero, uvZero, uvZero,
                    outDir);
            }

            // Flat horizontal stepped bedding top bench (patchy olive karst moss ONLY on horizontal shelf, never a beret!)
            Vector3 topCenter = centerOffset + new Vector3(-halfProjX * 0.14f, yTopBench + 0.06f, 0f);
            Color32 centerCol = mossCoverage01 > 0.25f
                ? Color32.Lerp(colBenchStone, colLushMoss, Mathf.Clamp01(mossCoverage01 * 0.85f))
                : colBenchStone;

            for (int i = 0; i < corners; i++)
            {
                int next = (i + 1) % corners;
                // Keep outer chiseled rock brow crisp stone; let moss settle organically toward upslope (-X) shelf pockets
                float upslopeBias0 = Mathf.Clamp01((-basePoly[i].x + 0.35f) * 0.72f) * mossCoverage01;
                float upslopeBias1 = Mathf.Clamp01((-basePoly[next].x + 0.35f) * 0.72f) * mossCoverage01;
                Color32 rimCol0 = upslopeBias0 > 0.28f ? Color32.Lerp(colBenchStone, colBenchMoss, upslopeBias0) : colBenchStone;
                Color32 rimCol1 = upslopeBias1 > 0.28f ? Color32.Lerp(colBenchStone, colBenchMoss, upslopeBias1) : colBenchStone;

                b.AddShadedTri(
                    topCenter, topRing[i], topRing[next],
                    centerCol, rimCol0, rimCol1,
                    uvZero, uvZero, uvZero,
                    Vector3.up);
            }
        }

        /// <summary>
        /// Synthesizes stepped angular Devonian-Carboniferous Na Hang karst limestone cliff &amp; talus outcrops
        /// (contour-wide along local Z ~3.8m, projecting downslope along local +X ~2.2m, battered skirt to -4.85m).
        /// Replaces smooth ellipsoid "grey pebble wearing a green beret" domes with chiseled geological strata!
        /// </summary>
        public static Mesh BuildSteppedKarstOutcropMesh(int variant = 0)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            int v = ((variant % 2) + 2) % 2;

            if (v == 0)
            {
                // Variant 0: Contour-hugging 3-stepped horizontal limestone cliff stratum shelf (~3.9m wide x 2.3m deep)
                AppendSteppedKarstStratumBlock(
                    b,
                    centerOffset: new Vector3(0.18f, 0f, -0.06f),
                    halfProjX: 1.18f,
                    halfContourZ: 1.94f,
                    ySkirtBot: -4.85f,
                    ySeamMid: -0.12f,
                    yTopBench: 0.76f,
                    skirtFlare: 1.30f,
                    yawTiltDeg: 3.5f,
                    mossCoverage01: 0.58f,
                    seed: 1.3f);

                // Stepped middle stratum ledge recessed upslope (-X)
                AppendSteppedKarstStratumBlock(
                    b,
                    centerOffset: new Vector3(-0.26f, 0f, -0.22f),
                    halfProjX: 0.88f,
                    halfContourZ: 1.42f,
                    ySkirtBot: -3.20f,
                    ySeamMid: 0.72f,
                    yTopBench: 1.56f,
                    skirtFlare: 1.18f,
                    yawTiltDeg: -6.0f,
                    mossCoverage01: 0.66f,
                    seed: 2.9f);

                // Upper angular cuesta crown block tucked against the upslope cliff face
                AppendSteppedKarstStratumBlock(
                    b,
                    centerOffset: new Vector3(-0.58f, 0f, 0.28f),
                    halfProjX: 0.64f,
                    halfContourZ: 0.96f,
                    ySkirtBot: -1.80f,
                    ySeamMid: 1.48f,
                    yTopBench: 2.26f,
                    skirtFlare: 1.14f,
                    yawTiltDeg: 9.0f,
                    mossCoverage01: 0.45f,
                    seed: 4.7f);

                // Flanking lateral contour spur block (+Z)
                AppendSteppedKarstStratumBlock(
                    b,
                    centerOffset: new Vector3(-0.08f, 0f, 1.24f),
                    halfProjX: 0.76f,
                    halfContourZ: 0.86f,
                    ySkirtBot: -3.60f,
                    ySeamMid: 0.36f,
                    yTopBench: 1.18f,
                    skirtFlare: 1.22f,
                    yawTiltDeg: -12.5f,
                    mossCoverage01: 0.52f,
                    seed: 6.1f);

                return b.ToMesh("SteppedKarstOutcrop_Stratum_Mesh");
            }

            // Variant 1: Interlocking angular fractured cliff-toe talus & rocky shoreline buttress
            AppendSteppedKarstStratumBlock(
                b,
                centerOffset: new Vector3(-0.18f, 0f, -0.14f),
                halfProjX: 1.06f,
                halfContourZ: 1.56f,
                ySkirtBot: -4.85f,
                ySeamMid: 0.28f,
                yTopBench: 1.42f,
                skirtFlare: 1.28f,
                yawTiltDeg: -8.5f,
                mossCoverage01: 0.48f,
                seed: 3.1f);

            AppendSteppedKarstStratumBlock(
                b,
                centerOffset: new Vector3(0.46f, 0f, 0.58f),
                halfProjX: 0.84f,
                halfContourZ: 1.12f,
                ySkirtBot: -4.10f,
                ySeamMid: -0.18f,
                yTopBench: 0.68f,
                skirtFlare: 1.24f,
                yawTiltDeg: 14.0f,
                mossCoverage01: 0.36f,
                seed: 5.4f);

            AppendSteppedKarstStratumBlock(
                b,
                centerOffset: new Vector3(-0.48f, 0f, 0.82f),
                halfProjX: 0.68f,
                halfContourZ: 0.92f,
                ySkirtBot: -2.90f,
                ySeamMid: 0.88f,
                yTopBench: 1.88f,
                skirtFlare: 1.16f,
                yawTiltDeg: 19.5f,
                mossCoverage01: 0.55f,
                seed: 7.8f);

            return b.ToMesh("SteppedKarstOutcrop_Talus_Mesh");
        }

        /// <summary>
        /// Compact stepped angular karst LOD1 mesh preserving the contour-wide stepped limestone silhouette &amp; -4.85m skirt.
        /// </summary>
        public static Mesh BuildSteppedKarstOutcropLod1Mesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendSteppedKarstStratumBlock(
                b,
                centerOffset: new Vector3(0.10f, 0f, 0f),
                halfProjX: 1.16f,
                halfContourZ: 1.88f,
                ySkirtBot: -4.85f,
                ySeamMid: 0.05f,
                yTopBench: 0.92f,
                skirtFlare: 1.28f,
                yawTiltDeg: 3.0f,
                mossCoverage01: 0.52f,
                seed: 1.3f);

            AppendSteppedKarstStratumBlock(
                b,
                centerOffset: new Vector3(-0.36f, 0f, 0.08f),
                halfProjX: 0.80f,
                halfContourZ: 1.28f,
                ySkirtBot: -2.60f,
                ySeamMid: 0.88f,
                yTopBench: 1.86f,
                skirtFlare: 1.16f,
                yawTiltDeg: -7.0f,
                mossCoverage01: 0.58f,
                seed: 3.7f);

            return b.ToMesh("SteppedKarstOutcropLod1_Mesh");
        }

        /// <summary>
        /// Synthesizes an 8-blossom Studio Ghibli lacy wildflower cluster (8 slender arched stems 0.48m-0.78m tall +
        /// basal rosette leaves + 8 cupped 5-petal corollas with raised golden pollen centers).
        /// Stems encode uv.x &lt; 0.74 (meadow green), centers uv.x = 0.80 (amber), petals uv.x = 0.95 (instance tint).
        /// </summary>
        public static Mesh BuildWildflowerClusterMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 stemBot = GhibliMeshBuilder.Hex("#356f30");
            Color32 stemTop = GhibliMeshBuilder.Hex("#68b041");
            Color32 leafCol = GhibliMeshBuilder.Hex("#529c3a");
            Color32 stamenCol = GhibliMeshBuilder.Hex("#ffb829");
            Color32 petalWhite = GhibliMeshBuilder.Hex("#fffdf8");

            // 4 low arched basal rosette leaves anchored at root
            for (int lf = 0; lf < 4; lf++)
            {
                float az = lf * Mathf.PI * 0.5f + 0.35f;
                Vector3 dir = new Vector3(Mathf.Cos(az), 0f, Mathf.Sin(az));
                Vector3 side = new Vector3(-dir.z, 0f, dir.x) * 0.036f;
                Vector3 p0 = dir * 0.03f + new Vector3(0f, -0.02f, 0f);
                Vector3 pMid = dir * 0.16f + new Vector3(0f, 0.12f, 0f);
                Vector3 pTip = dir * 0.28f + new Vector3(0f, 0.08f, 0f);
                Vector2 uvBase = new Vector2(0.14f, lf * 0.21f);
                Vector2 uvTip  = new Vector2(0.50f, lf * 0.21f);
                b.AddShadedTri(p0 - side * 0.5f, pMid + side, pMid - side, stemBot, leafCol, leafCol, uvBase, uvTip, uvTip, Vector3.up);
                b.AddShadedTri(pMid - side, pMid + side, pTip, leafCol, leafCol, stemTop, uvTip, uvTip, uvTip, Vector3.up);
            }

            // 8 airy swaying flower stems (0.48m - 0.78m tall so lacy crests float gracefully through & above tall grass!)
            Vector3[] headOffsets =
            {
                new Vector3( 0.02f, 0.76f,  0.01f),
                new Vector3( 0.22f, 0.66f,  0.13f),
                new Vector3(-0.21f, 0.70f,  0.15f),
                new Vector3(-0.17f, 0.56f, -0.21f),
                new Vector3( 0.20f, 0.61f, -0.18f),
                new Vector3( 0.30f, 0.52f, -0.02f),
                new Vector3(-0.29f, 0.50f,  0.03f),
                new Vector3( 0.05f, 0.64f,  0.27f)
            };

            for (int f = 0; f < headOffsets.Length; f++)
            {
                Vector3 head = headOffsets[f];
                Vector3 root = new Vector3(head.x * 0.30f, -0.025f, head.z * 0.30f);
                Vector3 mid = Vector3.Lerp(root, head, 0.54f) + new Vector3(head.z * 0.09f, 0.04f, -head.x * 0.09f);
                float phase = f * 0.125f;

                Vector3 tang = (head - root).normalized;
                Vector3 perp = Vector3.Cross(tang, Vector3.up);
                if (perp.sqrMagnitude < 1e-4f) perp = Vector3.right;
                perp = perp.normalized * 0.012f;

                Vector2 uvStem0 = new Vector2(0.08f, phase);
                Vector2 uvStem1 = new Vector2(0.40f, phase);
                Vector2 uvStem2 = new Vector2(0.68f, phase);

                b.AddRibbonQuad(root - perp, root + perp, mid + perp * 0.82f, mid - perp * 0.82f,
                    stemBot, stemBot, stemTop, stemTop, uvStem0, uvStem0, uvStem1, uvStem1, Vector3.up);
                b.AddRibbonQuad(mid - perp * 0.82f, mid + perp * 0.82f, head + perp * 0.60f, head - perp * 0.60f,
                    stemTop, stemTop, stemTop, stemTop, uvStem1, uvStem1, uvStem2, uvStem2, Vector3.up);

                // Sun-tilted flower plane
                Quaternion tiltQ = Quaternion.Euler((f % 2 == 0 ? 11f : -9f) + head.z * 24f, f * 53f, -head.x * 24f);
                Vector3 upAxis = tiltQ * Vector3.up;
                float petalRadius = 0.058f + (f % 3) * 0.014f;
                float innerRadius = petalRadius * 0.27f;

                Vector2 uvCenter = new Vector2(0.80f, phase);
                Vector2 uvPetal  = new Vector2(0.95f, phase);
                Vector3 diskApex = head + upAxis * 0.015f;

                const int petals = 5;
                for (int p = 0; p < petals; p++)
                {
                    float a0 = (Mathf.PI * 2.0f * p) / petals;
                    float a1 = (Mathf.PI * 2.0f * (p + 1)) / petals;
                    float aMid = (a0 + a1) * 0.5f;

                    Vector3 r0 = head + tiltQ * new Vector3(Mathf.Cos(a0) * innerRadius, 0.004f, Mathf.Sin(a0) * innerRadius);
                    Vector3 r1 = head + tiltQ * new Vector3(Mathf.Cos(a1) * innerRadius, 0.004f, Mathf.Sin(a1) * innerRadius);

                    // Raised golden stamen center button
                    b.AddShadedTri(diskApex, r0, r1, stamenCol, stamenCol, stamenCol, uvCenter, uvCenter, uvCenter, upAxis);

                    // Diamond-rounded cupped corolla petal
                    float shoulderA0 = aMid - 0.44f;
                    float shoulderA1 = aMid + 0.44f;
                    Vector3 pSh0 = head + tiltQ * new Vector3(Mathf.Cos(shoulderA0) * (petalRadius * 0.72f), 0.013f, Mathf.Sin(shoulderA0) * (petalRadius * 0.72f));
                    Vector3 pSh1 = head + tiltQ * new Vector3(Mathf.Cos(shoulderA1) * (petalRadius * 0.72f), 0.013f, Mathf.Sin(shoulderA1) * (petalRadius * 0.72f));
                    Vector3 pTip = head + tiltQ * new Vector3(Mathf.Cos(aMid) * petalRadius, 0.019f, Mathf.Sin(aMid) * petalRadius);
                    Vector3 baseMid = (r0 + r1) * 0.5f;

                    b.AddRibbonQuad(baseMid, pSh0, pTip, pSh1,
                        petalWhite, petalWhite, petalWhite, petalWhite,
                        uvPetal, uvPetal, uvPetal, uvPetal, upAxis);
                }
            }

            return b.ToMesh("WildflowerCluster_Mesh");
        }

        /// <summary>
        /// Synthesizes an authentic 3-stem clumping Vietnamese fruiting banana grove (Bụi Chuối Tiêu / Chuối Rừng):
        /// - 3 staggered layered green-sheath pseudostems (3.45m Mother Stem, 2.52m Sister Stem, 1.54m Chuối Con sucker) sunk -0.85m into slopes
        /// - Curved fruiting peduncle bearing stacked hands of curved green-golden bananas (buồng chuối) + hanging crimson-burgundy tear-drop bell (bắp chuối)
        /// - 11 wide arched wind-split tropical paddle fronds (tàu lá chuối) with asymmetric wind-torn leaflet notches &amp; pale-chartreuse central midribs!
        /// </summary>
        public static Mesh BuildBananaPalmClusterMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 stemBase   = GhibliMeshBuilder.Hex("#466d30");
            Color32 stemMid    = GhibliMeshBuilder.Hex("#63983d");
            Color32 stemTop    = GhibliMeshBuilder.Hex("#7bb347");
            Color32 stalkCol   = GhibliMeshBuilder.Hex("#699d3b");
            Color32 bananaLime = GhibliMeshBuilder.Hex("#93c93a");
            Color32 bananaGold = GhibliMeshBuilder.Hex("#e3bf36");
            Color32 budCrimson = GhibliMeshBuilder.Hex("#962644");
            Color32 budMagenta = GhibliMeshBuilder.Hex("#c43b5a");
            Color32 midribPale = GhibliMeshBuilder.Hex("#bce660");
            Color32 frondDeep  = GhibliMeshBuilder.Hex("#358f3d");
            Color32 frondTip   = GhibliMeshBuilder.Hex("#a8df4e");

            // 1. Tall Mother Fruiting Pseudostem (3.45m tall, sunk -0.85m into slopes)
            Vector2[] motherProfile =
            {
                new Vector2(0.22f, -0.85f),
                new Vector2(0.18f,  0.20f),
                new Vector2(0.15f,  1.45f),
                new Vector2(0.12f,  2.65f),
                new Vector2(0.095f, 3.36f),
                new Vector2(0.025f, 3.46f)
            };
            b.AddLatheY(Vector3.zero, motherProfile, 7, stemBase, stemTop, Quaternion.Euler(2.2f, 0f, -2.5f), Vector2.zero);

            // 2. Medium Sister Pseudostem (2.52m tall, clumping outward)
            Vector3 sisterOrigin = new Vector3(-0.56f, 0f, 0.34f);
            Vector2[] sisterProfile =
            {
                new Vector2(0.17f, -0.80f),
                new Vector2(0.14f,  0.22f),
                new Vector2(0.11f,  1.42f),
                new Vector2(0.085f, 2.44f),
                new Vector2(0.020f, 2.54f)
            };
            b.AddLatheY(sisterOrigin, sisterProfile, 6, stemBase, stemMid, Quaternion.Euler(-4.5f, 18f, 6.2f), Vector2.zero);

            // 3. Young Daughter Sucker Shoot — Chuối Con (1.54m tall)
            Vector3 suckerOrigin = new Vector3(0.52f, 0f, -0.36f);
            Vector2[] suckerProfile =
            {
                new Vector2(0.125f, -0.70f),
                new Vector2(0.100f,  0.18f),
                new Vector2(0.075f,  1.44f),
                new Vector2(0.018f,  1.54f)
            };
            b.AddLatheY(suckerOrigin, suckerProfile, 5, stemMid, stemTop, Quaternion.Euler(6.0f, -24f, -7.5f), Vector2.zero);

            // 4. Curved Fruiting Peduncle (Cuống Buồng), 3 Stacked Hands of Bananas (Buồng Chuối) & Crimson Tear-Drop Bell (Bắp Chuối)
            Vector3 crownExit = new Vector3(0.11f, 3.30f, -0.06f);
            Vector3 archKnee  = new Vector3(0.36f, 3.34f, -0.20f);
            Vector3 bunchTop  = new Vector3(0.45f, 3.04f, -0.25f);
            Vector3 bunchBot  = new Vector3(0.47f, 2.52f, -0.26f);
            AppendTaperedTreeLimb(b, crownExit, archKnee, 0.044f, 0.038f, 5, stalkCol);
            AppendTaperedTreeLimb(b, archKnee, bunchBot, 0.038f, 0.024f, 5, stalkCol);

            for (int hand = 0; hand < 3; hand++)
            {
                float hy = 2.98f - hand * 0.16f;
                float hr = 0.145f - hand * 0.014f;
                Color32 handBaseCol = (hand == 0) ? bananaGold : Color32.Lerp(bananaGold, bananaLime, hand * 0.45f);
                Color32 handTipCol  = Color32.Lerp(handBaseCol, bananaLime, 0.45f);
                Vector2[] handProfile =
                {
                    new Vector2(0.035f, -0.07f),
                    new Vector2(hr,     -0.02f),
                    new Vector2(hr * 0.92f, 0.045f),
                    new Vector2(0.030f,  0.075f)
                };
                b.AddLatheY(
                    new Vector3(0.46f, hy, -0.255f),
                    handProfile,
                    6,
                    handTipCol,
                    handBaseCol,
                    Quaternion.Euler(6f, hand * 28f, -5f),
                    new Vector2(0.10f, 0.22f));
            }

            Vector2[] bellProfile =
            {
                new Vector2(0.006f, -0.32f),
                new Vector2(0.052f, -0.18f),
                new Vector2(0.078f, -0.05f),
                new Vector2(0.062f,  0.05f),
                new Vector2(0.020f,  0.12f)
            };
            b.AddLatheY(
                new Vector3(0.48f, 2.34f, -0.27f),
                bellProfile,
                6,
                budCrimson,
                budMagenta,
                Quaternion.Euler(10f, 22f, -8f),
                new Vector2(0.24f, 0.35f));

            // 5. 11 Wide Arched Wind-Split Tropical Paddle Fronds (Tàu Lá Chuối)
            void AppendWindSplitBananaFrond(
                Vector3 crownOrigin,
                float azimuthRad,
                float lenM,
                float widthM,
                float archLiftM,
                float droopM,
                float phase,
                int splitSeed)
            {
                const int segs = 5;
                Vector3 dir = new Vector3(Mathf.Cos(azimuthRad), 0f, Mathf.Sin(azimuthRad));
                Vector3 perp = new Vector3(-dir.z, 0f, dir.x);

                for (int j = 0; j < segs; j++)
                {
                    float u0 = j / (float)segs;
                    float u1 = (j + 1) / (float)segs;

                    float y0 = crownOrigin.y + Mathf.Sin(u0 * Mathf.PI * 0.66f) * archLiftM - u0 * u0 * droopM;
                    float y1 = crownOrigin.y + Mathf.Sin(u1 * Mathf.PI * 0.66f) * archLiftM - u1 * u1 * droopM;

                    // Oblong tropical banana-paddle envelope + authentic wind-torn V-splits along outer leaflet blades
                    float env0 = Mathf.Sin(Mathf.Pow(Mathf.Clamp(u0, 0.03f, 0.97f), 0.62f) * Mathf.PI);
                    float env1 = Mathf.Sin(Mathf.Pow(Mathf.Clamp(u1, 0.03f, 0.97f), 0.62f) * Mathf.PI);

                    float notchL0 = (j == 2 && (splitSeed % 2 == 0)) ? 0.64f : ((j == 4) ? 0.76f : 1.0f);
                    float notchL1 = (j + 1 == 2 && (splitSeed % 2 == 0)) ? 0.64f : ((j + 1 == 4) ? 0.76f : 1.0f);
                    float notchR0 = (j == 3 && (splitSeed % 3 != 0)) ? 0.66f : 1.0f;
                    float notchR1 = (j + 1 == 3 && (splitSeed % 3 != 0)) ? 0.66f : 1.0f;

                    float hwL0 = Mathf.Max(0.028f, widthM * 0.5f * env0 * notchL0);
                    float hwL1 = Mathf.Max(0.022f, widthM * 0.5f * env1 * notchL1);
                    float hwR0 = Mathf.Max(0.028f, widthM * 0.5f * env0 * notchR0);
                    float hwR1 = Mathf.Max(0.022f, widthM * 0.5f * env1 * notchR1);

                    Vector3 c0 = new Vector3(crownOrigin.x, y0, crownOrigin.z) + dir * (u0 * lenM);
                    Vector3 c1 = new Vector3(crownOrigin.x, y1, crownOrigin.z) + dir * (u1 * lenM);

                    Vector3 l0 = c0 - perp * hwL0 - Vector3.up * (hwL0 * 0.26f);
                    Vector3 l1 = c1 - perp * hwL1 - Vector3.up * (hwL1 * 0.26f);
                    Vector3 r0 = c0 + perp * hwR0 - Vector3.up * (hwR0 * 0.26f);
                    Vector3 r1 = c1 + perp * hwR1 - Vector3.up * (hwR1 * 0.26f);

                    Color32 edgeCol0 = Color32.Lerp(frondDeep, frondTip, u0 * 0.88f);
                    Color32 edgeCol1 = Color32.Lerp(frondDeep, frondTip, u1 * 0.96f);
                    Color32 ribCol0  = Color32.Lerp(stemTop, midribPale, u0 * 0.85f);
                    Color32 ribCol1  = Color32.Lerp(stemTop, midribPale, u1 * 0.92f);

                    byte ao0 = (byte)Mathf.RoundToInt(Mathf.Lerp(172f, 255f, u0));
                    byte ao1 = (byte)Mathf.RoundToInt(Mathf.Lerp(172f, 255f, u1));
                    edgeCol0.a = ao0; edgeCol1.a = ao1;
                    ribCol0.a  = ao0; ribCol1.a  = ao1;

                    Vector2 uv0 = new Vector2(0.16f + u0 * 0.82f, phase);
                    Vector2 uv1 = new Vector2(0.16f + u1 * 0.82f, phase);
                    Vector3 outUpL = (Vector3.up + dir * 0.26f - perp * 0.18f).normalized;
                    Vector3 outUpR = (Vector3.up + dir * 0.26f + perp * 0.18f).normalized;

                    b.AddRibbonQuad(l0, c0, c1, l1, edgeCol0, ribCol0, ribCol1, edgeCol1, uv0, uv0, uv1, uv1, outUpL);
                    b.AddRibbonQuad(c0, r0, r1, c1, ribCol0, edgeCol0, edgeCol1, ribCol1, uv0, uv0, uv1, uv1, outUpR);
                }
            }

            // 6 grand arching paddle fronds on the 3.45m Mother Stem
            Vector3 motherCrown = new Vector3(0.06f, 3.34f, -0.05f);
            for (int f = 0; f < 6; f++)
            {
                float az = (f / 6.0f) * Mathf.PI * 2.0f + (f % 2) * 0.19f;
                bool upper = (f % 2) == 0;
                AppendWindSplitBananaFrond(
                    motherCrown,
                    az,
                    upper ? 2.42f : 2.76f,
                    upper ? 0.76f : 0.82f,
                    upper ? 1.28f : 0.92f,
                    upper ? 0.72f : 1.18f,
                    f * 0.13f,
                    f);
            }

            // 3 mid-tier paddle fronds on the 2.52m Sister Stem
            Vector3 sisterCrown = sisterOrigin + new Vector3(-0.14f, 2.42f, 0.10f);
            for (int f = 0; f < 3; f++)
            {
                float az = (f / 3.0f) * Mathf.PI * 2.0f + 0.84f;
                AppendWindSplitBananaFrond(
                    sisterCrown,
                    az,
                    1.98f + (f % 2) * 0.18f,
                    0.66f,
                    0.96f,
                    0.68f,
                    0.44f + f * 0.14f,
                    f + 2);
            }

            // 2 upright tender fronds on the 1.54m Chuối Con Sucker Shoot
            Vector3 suckerCrown = suckerOrigin + new Vector3(0.12f, 1.46f, -0.10f);
            for (int f = 0; f < 2; f++)
            {
                float az = -0.55f + f * 2.45f;
                AppendWindSplitBananaFrond(
                    suckerCrown,
                    az,
                    1.48f,
                    0.50f,
                    0.88f,
                    0.38f,
                    0.78f + f * 0.11f,
                    f + 5);
            }

            return b.ToMesh("VnBananaGrove3Stem_Mesh");
        }

        /// <summary>
        /// Synthesizes a lush 9-frond arching riverbank &amp; courtyard-edge Dương xỉ fern rosette.
        /// </summary>
        public static Mesh BuildRiverbankFernClusterMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 fernBase = GhibliMeshBuilder.Hex("#2c7844");
            Color32 fernTip  = GhibliMeshBuilder.Hex("#a4de50");

            const int frondCount = 9;
            const int segs = 4;
            for (int f = 0; f < frondCount; f++)
            {
                float az = (f / (float)frondCount) * Mathf.PI * 2.0f + (f % 2) * 0.26f;
                float lenM = 0.72f + ((f * 19) % 4) * 0.085f;
                float riseM = 0.48f + (f % 3) * 0.09f;
                float maxHalfW = 0.165f + (f % 2) * 0.032f;
                float phase = f * 0.11f;

                Vector3 dir = new Vector3(Mathf.Cos(az), 0f, Mathf.Sin(az));
                Vector3 perp = new Vector3(-dir.z, 0f, dir.x);

                for (int j = 0; j < segs; j++)
                {
                    float u0 = j / (float)segs;
                    float u1 = (j + 1) / (float)segs;

                    float r0 = 0.05f + u0 * lenM;
                    float r1 = 0.05f + u1 * lenM;
                    float y0 = -0.06f + Mathf.Sin(u0 * Mathf.PI * 0.74f) * riseM - u0 * u0 * 0.16f;
                    float y1 = -0.06f + Mathf.Sin(u1 * Mathf.PI * 0.74f) * riseM - u1 * u1 * 0.16f;

                    float hw0 = Mathf.Max(0.016f, maxHalfW * Mathf.Sin(Mathf.Pow(Mathf.Max(0.03f, u0), 0.66f) * Mathf.PI) * (1.0f - u0 * 0.14f));
                    float hw1 = Mathf.Max(0.012f, maxHalfW * Mathf.Sin(Mathf.Pow(Mathf.Min(0.97f, u1), 0.66f) * Mathf.PI) * (1.0f - u1 * 0.14f));

                    Vector3 c0 = dir * r0 + new Vector3(0f, y0, 0f);
                    Vector3 c1 = dir * r1 + new Vector3(0f, y1, 0f);
                    Vector3 l0 = c0 - perp * hw0 + Vector3.up * (hw0 * 0.14f);
                    Vector3 l1 = c1 - perp * hw1 + Vector3.up * (hw1 * 0.14f);
                    Vector3 rgt0 = c0 + perp * hw0 + Vector3.up * (hw0 * 0.14f);
                    Vector3 rgt1 = c1 + perp * hw1 + Vector3.up * (hw1 * 0.14f);

                    Color32 col0 = Color32.Lerp(fernBase, fernTip, u0);
                    Color32 col1 = Color32.Lerp(fernBase, fernTip, u1);
                    col0.a = (byte)Mathf.RoundToInt(Mathf.Lerp(160f, 255f, u0));
                    col1.a = (byte)Mathf.RoundToInt(Mathf.Lerp(160f, 255f, u1));

                    Vector2 uv0 = new Vector2(0.16f + u0 * 0.78f, phase);
                    Vector2 uv1 = new Vector2(0.16f + u1 * 0.78f, phase);
                    Vector3 outUp = (Vector3.up + dir * 0.34f).normalized;

                    b.AddRibbonQuad(l0, c0, c1, l1, col0, col0, col1, col1, uv0, uv0, uv1, uv1, outUp);
                    b.AddRibbonQuad(c0, rgt0, rgt1, c1, col0, col0, col1, col1, uv0, uv0, uv1, uv1, outUp);
                }
            }

            return b.ToMesh("RiverbankFernCluster_Mesh");
        }

        /// <summary>
        /// Synthesizes a 15-blade, 3-segment curved slender brush-stroke "The Wind Rises" Studio Ghibli grass cluster
        /// (~2.8-3.6cm base width tapering to 0cm fine tip, 0.52m-0.92m tall, 0.42m overlapping tuft spread,
        /// ground-normal transferred normals, #356f30 viridian root -> #68b041/#72b844 body -> #b4e362 sunlit tip).
        /// </summary>
        public static Mesh BuildGrassBladeClusterMesh()
        {
            const int bladeCount = 15;
            List<Vector3> verts = new List<Vector3>(bladeCount * 7);
            List<Vector3> norms = new List<Vector3>(bladeCount * 7);
            List<Vector2> uvs   = new List<Vector2>(bladeCount * 7);
            List<Color32> cols  = new List<Color32>(bladeCount * 7);
            List<int> tris      = new List<int>(bladeCount * 15);

            Color32 colRoot = GhibliMeshBuilder.Hex("#356f30"); // cool viridian root depth
            Color32 colMid1 = GhibliMeshBuilder.Hex("#4c9138"); // trough emerald
            Color32 colMid2 = GhibliMeshBuilder.Hex("#72b844"); // lush sunlit spring body
            Color32 colTip  = GhibliMeshBuilder.Hex("#b4e362"); // luminous chartreuse tip

            colRoot.a = 192;
            colMid1.a = 222;
            colMid2.a = 244;
            colTip.a  = 255;

            for (int bIdx = 0; bIdx < bladeCount; bIdx++)
            {
                // Golden-angle spiral azimuth + organic radial spread out to 0.42m so neighboring tufts weave seamlessly
                float az = bIdx * 2.3999632f + (bIdx % 3) * 0.16f;
                float ringFrac = Mathf.Sqrt((bIdx + 0.35f) / bladeCount);
                float baseR = (bIdx == 0) ? 0.015f : (0.045f + ringFrac * 0.365f);
                float bladeH = 0.52f + ((bIdx * 37) % 6) * 0.078f;   // 0.52m .. 0.91m tall
                float baseHalfW = 0.014f + (bIdx % 3) * 0.0020f;     // slender 2.8cm - 3.6cm brush stroke!
                float archOut = 0.14f + (bIdx % 4) * 0.048f;
                float phase = ((bIdx * 7) % bladeCount + 1) / (float)(bladeCount + 1);

                Vector3 dir = new Vector3(Mathf.Cos(az), 0f, Mathf.Sin(az));
                Vector3 perp = new Vector3(-dir.z, 0f, dir.x);
                // Upward-transferred smooth normal (zero flat ribbon faceting!)
                Vector3 bladeNorm = new Vector3(dir.x * 0.08f, 0.994f, dir.z * 0.08f).normalized;

                int startV = verts.Count;

                // 3 curved segments (stations j = 0, 1, 2 as pairs + j = 3 fine tapered brush tip = 7 verts, 5 tris)
                for (int j = 0; j < 3; j++)
                {
                    float t = j / 3.0f;
                    float reach = baseR + t * 0.075f + t * t * archOut;
                    // Root (j = 0) sits at y = -0.025m (100% locked in shader since localY <= 0)
                    float y = -0.025f + Mathf.Sin(t * Mathf.PI * 0.56f) * bladeH - t * t * 0.035f;
                    float halfW = baseHalfW * (1.0f - Mathf.Pow(t, 1.18f) * 0.80f);

                    Color32 c = (j == 0) ? colRoot : ((j == 1) ? colMid1 : colMid2);
                    Vector2 uv = new Vector2(0.02f + t * 0.92f, phase);

                    Vector3 center = dir * reach + new Vector3(0f, y, 0f);
                    verts.Add(center - perp * halfW);
                    verts.Add(center + perp * halfW);
                    norms.Add(bladeNorm);
                    norms.Add(bladeNorm);
                    uvs.Add(uv);
                    uvs.Add(uv);
                    cols.Add(c);
                    cols.Add(c);
                }

                // Station j = 3: fine 0.0cm tapered brush-stroke tip (#b4e362)
                float tipReach = baseR + 0.075f + archOut;
                float tipY = -0.025f + Mathf.Sin(Mathf.PI * 0.56f) * bladeH - 0.035f;
                verts.Add(dir * tipReach + new Vector3(0f, tipY, 0f));
                norms.Add(bladeNorm);
                uvs.Add(new Vector2(0.98f, phase));
                cols.Add(colTip);

                for (int s = 0; s < 2; s++)
                {
                    int v0 = startV + s * 2;
                    int v1 = v0 + 1;
                    int v2 = v0 + 2;
                    int v3 = v0 + 3;
                    tris.Add(v0); tris.Add(v2); tris.Add(v1);
                    tris.Add(v1); tris.Add(v2); tris.Add(v3);
                }
                int lastPair = startV + 4;
                int tipIdx = startV + 6;
                tris.Add(lastPair);
                tris.Add(tipIdx);
                tris.Add(lastPair + 1);
            }

            Mesh m = new Mesh { name = "FeatheryGhibliGrass_Mesh" };
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetUVs(0, uvs);
            m.SetColors(cols);
            m.SetTriangles(tris, 0, calculateBounds: true);
            return m;
        }

        /// <summary>
        /// Midground LOD1 broad painterly gouache grass clump (`3` wide `~10.4cm` blades × `2` segments =
        /// `15` verts, `9` tris per tuft — `7x` fewer verts and `8.3x` fewer tris than LOD0) so baked
        /// midground biome chunks avoid WASM heap bloat and sub-pixel quad overshading beyond `_grassLod0DistM`.
        /// </summary>
        public static Mesh BuildGrassBladeLod1ClusterMesh()
        {
            const int bladeCount = 3;
            List<Vector3> verts = new List<Vector3>(bladeCount * 5);
            List<Vector3> norms = new List<Vector3>(bladeCount * 5);
            List<Vector2> uvs   = new List<Vector2>(bladeCount * 5);
            List<Color32> cols  = new List<Color32>(bladeCount * 5);
            List<int> tris      = new List<int>(bladeCount * 9);

            Color32 colRoot = GhibliMeshBuilder.Hex("#356f30");
            Color32 colMid  = GhibliMeshBuilder.Hex("#68b041");
            Color32 colTip  = GhibliMeshBuilder.Hex("#b4e362");

            colRoot.a = 192;
            colMid.a  = 236;
            colTip.a  = 255;

            for (int bIdx = 0; bIdx < bladeCount; bIdx++)
            {
                float az = (bIdx / (float)bladeCount) * Mathf.PI * 2.0f + 0.37f;
                float baseR = 0.06f + (bIdx / (float)Mathf.Max(1, bladeCount - 1)) * 0.16f;
                float bladeH = 0.56f + bIdx * 0.14f;
                float baseHalfW = 0.052f;
                float archOut = 0.18f;
                float phase = (bIdx + 1) / (float)(bladeCount + 1);

                Vector3 dir = new Vector3(Mathf.Cos(az), 0f, Mathf.Sin(az));
                Vector3 perp = new Vector3(-dir.z, 0f, dir.x);
                Vector3 bladeNorm = new Vector3(dir.x * 0.08f, 0.994f, dir.z * 0.08f).normalized;

                int startV = verts.Count;

                for (int j = 0; j < 2; j++)
                {
                    float t = j / 2.0f;
                    float reach = baseR + t * 0.075f + t * t * archOut;
                    float y = -0.025f + Mathf.Sin(t * Mathf.PI * 0.56f) * bladeH - t * t * 0.035f;
                    float halfW = baseHalfW * (1.0f - Mathf.Pow(t, 1.18f) * 0.72f);

                    Color32 c = (j == 0) ? colRoot : colMid;
                    Vector2 uv = new Vector2(0.02f + t * 0.92f, phase);

                    Vector3 center = dir * reach + new Vector3(0f, y, 0f);
                    verts.Add(center - perp * halfW);
                    verts.Add(center + perp * halfW);
                    norms.Add(bladeNorm);
                    norms.Add(bladeNorm);
                    uvs.Add(uv);
                    uvs.Add(uv);
                    cols.Add(c);
                    cols.Add(c);
                }

                float tipReach = baseR + 0.075f + archOut;
                float tipY = -0.025f + Mathf.Sin(Mathf.PI * 0.56f) * bladeH - 0.035f;
                verts.Add(dir * tipReach + new Vector3(0f, tipY, 0f));
                norms.Add(bladeNorm);
                uvs.Add(new Vector2(0.98f, phase));
                cols.Add(colTip);

                int v0 = startV;
                int v1 = v0 + 1;
                int v2 = v0 + 2;
                int v3 = v0 + 3;
                int tipIdx = v0 + 4;
                tris.Add(v0); tris.Add(v2); tris.Add(v1);
                tris.Add(v1); tris.Add(v2); tris.Add(v3);
                tris.Add(v2); tris.Add(tipIdx); tris.Add(v3);
            }

            Mesh m = new Mesh { name = "FeatheryGhibliGrassLod1_Mesh" };
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetUVs(0, uvs);
            m.SetColors(cols);
            m.SetTriangles(tris, 0, calculateBounds: true);
            return m;
        }

        /// <summary>
        /// Minimal 4-vertex billboard quad expanded into a camera-facing radial spirit-mote glow
        /// in GhibliFoliageInstanced.shader (_IsFirefly = 1.0).
        /// </summary>
        public static Mesh BuildSpiritFireflyClusterMesh()
        {
            Mesh m = new Mesh { name = "SpiritFireflyMote_Mesh" };
            m.SetVertices(new[]
            {
                Vector3.zero,
                Vector3.zero,
                Vector3.zero,
                Vector3.zero
            });
            m.SetNormals(new[]
            {
                Vector3.up,
                Vector3.up,
                Vector3.up,
                Vector3.up
            });
            m.SetUVs(0, new[]
            {
                new Vector2(-1f, -1f),
                new Vector2(-1f,  1f),
                new Vector2( 1f,  1f),
                new Vector2( 1f, -1f)
            });
            m.SetColors(new[]
            {
                new Color32(255, 255, 255, 255),
                new Color32(255, 255, 255, 255),
                new Color32(255, 255, 255, 255),
                new Color32(255, 255, 255, 255)
            });
            m.SetTriangles(new[] { 0, 1, 2, 0, 2, 3 }, 0, calculateBounds: false);
            m.bounds = new Bounds(Vector3.zero, new Vector3(4.5f, 4.5f, 4.5f));
            return m;
        }

        /// <summary>
        /// Synthesizes a 3-plane crossed tapered Komorebi canopy sunbeam cluster (30 vertices, 24 triangles).
        /// Origin (0, 0, 0) sits inside the foliage crown; y = -1.0 reaches the forest floor.
        /// GhibliKomorebiShaft.shader slants vertices dynamically along -normalize(_FreeGuySunDir.xyz).
        /// </summary>
        public static Mesh BuildKomorebiShaftClusterMesh()
        {
            const int planeCount = 3;
            const int vRings = 5; // 4 vertical segments per ribbon plane
            int totalVerts = planeCount * vRings * 2;
            int totalIndices = planeCount * (vRings - 1) * 6;

            Vector3[] verts = new Vector3[totalVerts];
            Vector3[] norms = new Vector3[totalVerts];
            Vector2[] uvs = new Vector2[totalVerts];
            Color32[] cols = new Color32[totalVerts];
            int[] tris = new int[totalIndices];

            int vCursor = 0;
            int tCursor = 0;
            float[] widthScales = { 1.00f, 0.90f, 0.95f };
            byte[] planePhaseBytes = { 0, 85, 170 };

            for (int p = 0; p < planeCount; p++)
            {
                float angleRad = (Mathf.PI * p) / planeCount + (p == 1 ? 0.08f : -0.04f);
                float cosA = Mathf.Cos(angleRad);
                float sinA = Mathf.Sin(angleRad);
                Vector3 tangentOS = new Vector3(cosA, 0f, sinA);
                Vector3 normalOS = new Vector3(-sinA, 0f, cosA);

                // Slight organic offset per ribbon so the 3 crossed planes read as a soft natural ray bundle
                float offAng = angleRad + 1.15f;
                Vector3 centerOffXZ = new Vector3(Mathf.Cos(offAng) * 0.11f, 0f, Mathf.Sin(offAng) * 0.11f);
                float wScale = widthScales[p];
                Color32 planeCol = new Color32(planePhaseBytes[p], 255, 255, 255);

                int planeBase = vCursor;
                for (int r = 0; r < vRings; r++)
                {
                    float fracDown = r / (float)(vRings - 1); // 0 at crown entry -> 1 at ground
                    float vCoord = 1.0f - fracDown;           // uv.y = 1 at crown, 0 at ground
                    float yOS = Mathf.Lerp(0.06f, -1.00f, fracDown);
                    float halfWidth = Mathf.Lerp(0.54f, 0.98f, fracDown) * wScale;

                    Vector3 ringCenter = centerOffXZ + new Vector3(0f, yOS, 0f);
                    verts[vCursor] = ringCenter - tangentOS * halfWidth;
                    norms[vCursor] = normalOS;
                    uvs[vCursor] = new Vector2(0.0f, vCoord);
                    cols[vCursor] = planeCol;
                    vCursor++;

                    verts[vCursor] = ringCenter + tangentOS * halfWidth;
                    norms[vCursor] = normalOS;
                    uvs[vCursor] = new Vector2(1.0f, vCoord);
                    cols[vCursor] = planeCol;
                    vCursor++;
                }

                for (int r = 0; r < vRings - 1; r++)
                {
                    int i0 = planeBase + r * 2;
                    int i1 = i0 + 1;
                    int i2 = i0 + 2;
                    int i3 = i0 + 3;

                    tris[tCursor++] = i0;
                    tris[tCursor++] = i2;
                    tris[tCursor++] = i1;

                    tris[tCursor++] = i1;
                    tris[tCursor++] = i2;
                    tris[tCursor++] = i3;
                }
            }

            Mesh m = new Mesh { name = "KomorebiShaftCluster_Mesh" };
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetUVs(0, uvs);
            m.SetColors(cols);
            m.SetTriangles(tris, 0, calculateBounds: false);
            // Generous local bounds so low-angle dawn / golden_sunset slanted shafts never get frustum-culled
            m.bounds = new Bounds(new Vector3(0f, -0.5f, 0f), new Vector3(9.5f, 3.6f, 9.5f));
            return m;
        }

        /// <summary>
        /// Minimal 4-vertex billboard quad expanded in GhibliKomorebiShaft.shader (_IsPollenMote = 1.0)
        /// into lazily drifting sunlit forest pollen &amp; spore motes.
        /// </summary>
        public static Mesh BuildSunlitPollenMoteMesh()
        {
            Mesh m = new Mesh { name = "SunlitPollenMote_Mesh" };
            m.SetVertices(new[]
            {
                Vector3.zero,
                Vector3.zero,
                Vector3.zero,
                Vector3.zero
            });
            m.SetNormals(new[]
            {
                Vector3.up,
                Vector3.up,
                Vector3.up,
                Vector3.up
            });
            m.SetUVs(0, new[]
            {
                new Vector2(-1f, -1f),
                new Vector2(-1f,  1f),
                new Vector2( 1f,  1f),
                new Vector2( 1f, -1f)
            });
            m.SetColors(new[]
            {
                new Color32(255, 255, 255, 255),
                new Color32(255, 255, 255, 255),
                new Color32(255, 255, 255, 255),
                new Color32(255, 255, 255, 255)
            });
            m.SetTriangles(new[] { 0, 1, 2, 0, 2, 3 }, 0, calculateBounds: false);
            m.bounds = new Bounds(Vector3.zero, new Vector3(9.5f, 5.0f, 9.5f));
            return m;
        }

        // =========================================================================
        // Deterministic Kazuo Oga Color Variation, Clearings & Clearance Helpers
        // =========================================================================

        private static readonly Vector2[][] CountryLanePolylinesXZ =
        {
            // Tày Foothill Terraces meadow country lane (in front of tay_foothill_terraces camera)
            new[] { new Vector2(-532f, -318f), new Vector2(-548f, -304f), new Vector2(-564f, -288f), new Vector2(-580f, -273f), new Vector2(-594f, -259f) },
            // La Cà Quán Café -> Na Hang Camping riverside bluff lane (in front of riverside_bridge_cafe camera)
            new[] { new Vector2(-544f, -402f), new Vector2(-568f, -424f), new Vector2(-592f, -452f), new Vector2(-612f, -478f) },
            // South Cây Nêu meadow -> La Cà Quán village lane
            new[] { new Vector2(-424f, -434f), new Vector2(-452f, -424f), new Vector2(-482f, -412f), new Vector2(-518f, -404f), new Vector2(-544f, -402f) }
        };

        private static readonly Vector2[] HeroKomorebiGrovesXZ =
        {
            new Vector2(-596.0f, -254.0f), // Tày Foothill Terraces & Dao Sacred Grove
            new Vector2(-491.6f, -380.4f), // Tày Watermill Gorge
            new Vector2(-551.6f, -405.3f), // La Cà Quán & Riverside Banyan/Bamboo Grove
            new Vector2(-615.0f, -486.0f), // Na Hang Camping & Nà Tông Stilt Village Margin
            new Vector2(-408.0f, -428.0f), // Cây Nêu & Downstream Meadow Margin
            new Vector2( -95.0f,  -65.0f), // Powerhouse Overlook Grove
            new Vector2(-210.0f, -148.0f), // Spillway Gorge Overlook Slope
            new Vector2(  45.5f,  482.4f), // Hào Nam Cove Forest Slope
            new Vector2( 418.0f, -249.0f)  // SE Dam Viewpoint Slope
        };

        private static float ComputeKomorebiCrownPriority(
            float px,
            float pz,
            float marginBand,
            byte kind,
            float jitter01,
            Vector2[] heroGroves)
        {
            float bestHero = 0.0f;
            for (int i = 0; i < heroGroves.Length; i++)
            {
                float dx = px - heroGroves[i].x;
                float dz = pz - heroGroves[i].y;
                float dist = Mathf.Sqrt(dx * dx + dz * dz);
                if (dist < 155.0f)
                {
                    float score = (1.0f - dist / 155.0f) * 2.15f;
                    if (score > bestHero) bestHero = score;
                }
            }
            float speciesBonus = (kind == 1) ? 0.48f : ((kind == 0) ? 0.28f : 0.20f);
            return bestHero + marginBand * 1.15f + speciesBonus + jitter01 * 0.35f;
        }

        private static Vector4 ComputeKomorebiShaftTintLinear(byte kind, float seed)
        {
            // Hoa Ban blossom crown: delicate warm blush-ivory sunlight
            if (kind == 1)
            {
                return Vector4.Lerp(
                    new Vector4(1.04f, 0.95f, 0.94f, 0.96f),
                    new Vector4(1.06f, 0.98f, 0.90f, 1.02f),
                    seed);
            }
            // Bamboo & Shan Tuyết tea crown: luminous chartreuse-filtered sunlight
            if (kind == 2)
            {
                return Vector4.Lerp(
                    new Vector4(0.94f, 1.04f, 0.85f, 0.92f),
                    new Vector4(1.00f, 1.05f, 0.88f, 0.98f),
                    seed);
            }
            // Broadleaf canopy crown: warm Kazuo Oga cream-gold sunlight
            return Vector4.Lerp(
                new Vector4(0.98f, 1.00f, 0.88f, 0.94f),
                new Vector4(1.05f, 1.02f, 0.86f, 1.05f),
                seed);
        }

        private static Vector4 ComputeSunlitPollenTintLinear(float h1, float h2)
        {
            Color srgb = Color.Lerp(
                new Color(1.00f, 0.97f, 0.82f, 1f),
                new Color(0.95f, 1.00f, 0.72f, 1f),
                Mathf.Clamp01(h1 * 0.6f + h2 * 0.4f));
            Color lin = srgb.linear;
            return new Vector4(lin.r, lin.g, lin.b, 0.85f + h2 * 0.25f);
        }

        private static Vector4 ComputeBroadleafTintLinear(float h1, float h2, float h3, float groveMacro, float marginBand, float heightAboveWater)
        {
            // Occasional warm golden-amber Northern Vietnam Sau sau (Liquidambar) autumn-gold crown accent
            if (h3 > 0.93f && (marginBand > 0.16f || heightAboveWater > 18.0f))
            {
                return Vector4.Lerp(new Vector4(1.22f, 0.98f, 0.62f, 1f), new Vector4(1.16f, 0.84f, 0.54f, 1f), h2 * 0.55f);
            }
            float canopyHue = Mathf.Clamp01(groveMacro * 0.56f + h1 * 0.44f);
            // Sunlit chartreuse-emerald Kazuo Oga canopy crowns
            if (canopyHue > 0.66f)
            {
                return Vector4.Lerp(new Vector4(1.00f, 1.08f, 0.84f, 1f), new Vector4(1.14f, 1.14f, 0.78f, 1f), h2);
            }
            // Lush vibrant emerald mid-canopy blanket
            if (canopyHue > 0.34f)
            {
                return Vector4.Lerp(new Vector4(0.88f, 1.00f, 0.88f, 1f), new Vector4(1.02f, 1.06f, 0.88f, 1f), h2);
            }
            // Deep cool viridian valley depth (creates rich painterly Totoro/Mononoke canopy tonal layering!)
            return Vector4.Lerp(new Vector4(0.76f, 0.92f, 0.92f, 1f), new Vector4(0.88f, 0.98f, 0.90f, 1f), h2);
        }

        private static Vector4 ComputeHoaBanTintLinear(float h1, float h3)
        {
            return Vector4.Lerp(new Vector4(0.96f, 0.90f, 0.95f, 1f), new Vector4(1.08f, 1.02f, 1.05f, 1f), Mathf.Clamp01(h1 * 0.6f + h3 * 0.4f));
        }

        private static Vector4 ComputeBambooTintLinear(float h1, float h2)
        {
            return Vector4.Lerp(new Vector4(0.88f, 0.98f, 0.88f, 1f), new Vector4(1.08f, 1.10f, 0.84f, 1f), Mathf.Clamp01(h1 * 0.5f + h2 * 0.5f));
        }

        private static Vector4 ComputeMeadowGrassTintLinear(float px, float pz, float r1, float r2)
        {
            float macro = SampleCpuFbm(px * 0.018f - 4.1f, pz * 0.018f + 5.7f);
            Vector4 coolViridian = new Vector4(0.92f, 0.98f, 0.90f, 1f);
            Vector4 sunlitMeadow = new Vector4(1.05f, 1.07f, 0.90f, 1f);
            return Vector4.Lerp(coolViridian, sunlitMeadow, Mathf.Clamp01(macro * 0.68f + r1 * 0.18f + r2 * 0.14f));
        }

        private static Vector4 ComputeWildflowerPetalTintLinear(
            float px,
            float pz,
            float r2,
            float r3,
            bool preferCountryLanePoppy,
            out bool isWhiteCrest)
        {
            isWhiteCrest = false;

            // Ref 7 (Kiki's Delivery Service): Scarlet poppies (#e64536), salmon cosmos (#f29b8e) & lacy white (#f8faf0) flanking country lanes!
            if (preferCountryLanePoppy)
            {
                if (r2 < 0.48f)
                {
                    Color poppy = Color.Lerp(
                        new Color(0.902f, 0.271f, 0.212f, 1f), // #e64536 scarlet poppy
                        new Color(0.945f, 0.376f, 0.235f, 1f), // #f1603c vermilion-orange poppy
                        r3).linear;
                    return new Vector4(poppy.r, poppy.g, poppy.b, 1f);
                }
                if (r2 < 0.74f)
                {
                    Color cosmos = Color.Lerp(
                        new Color(0.949f, 0.608f, 0.557f, 1f), // #f29b8e salmon-rose
                        new Color(0.922f, 0.525f, 0.478f, 1f), // #eb867a coral-peach
                        r3).linear;
                    return new Vector4(cosmos.r, cosmos.g, cosmos.b, 1f);
                }
                if (r2 < 0.92f)
                {
                    isWhiteCrest = true;
                    Color whiteLace = Color.Lerp(
                        new Color(0.973f, 0.980f, 0.941f, 1f), // #f8faf0 lacy white
                        new Color(1.000f, 0.975f, 0.910f, 1f),
                        r3).linear;
                    return new Vector4(whiteLace.r, whiteLace.g, whiteLace.b, 1f);
                }
                Color gold = new Color(0.961f, 0.800f, 0.329f, 1f).linear; // #f5cc54 buttercup
                return new Vector4(gold.r, gold.g, gold.b, 1f);
            }

            // Wind-combed FBM drifts (driftFreqXZ = [0.055, 0.11]) matching GhibliLighting.hlsl SampleGhibliAlpineFlowerSea!
            Vector2 d = new Vector2(0.82f, -0.57f).normalized;
            float alongW = px * d.x + pz * d.y;
            float acrossW = px * (-d.y) + pz * d.x;
            float whiteSwath = SampleCpuFbm(alongW * 0.055f + 2.4f, acrossW * 0.11f - 5.2f);
            float roseSwath  = SampleCpuFbm(alongW * 0.055f - 11.7f, acrossW * 0.11f + 8.9f);
            float goldSwath  = SampleCpuFbm(alongW * 0.048f + 7.3f, acrossW * 0.095f - 12.4f);

            // 1. Ref 1 (The Wind Rises): Lacy creamy-white crest blossoms (#f8faf0, rising 1.15x above grass tips!)
            if (whiteSwath > 0.50f && r2 < 0.68f)
            {
                isWhiteCrest = true;
                Color c = Color.Lerp(
                    new Color(0.973f, 0.980f, 0.941f, 1f), // #f8faf0
                    new Color(0.992f, 0.984f, 0.925f, 1f),
                    r3).linear;
                return new Vector4(c.r, c.g, c.b, 1f);
            }

            // 2. Ref 1 & Ref 6 (Wind Rises / Howl): Sweeping salmon-rose & coral-peach wildflower drifts (#f29b8e / #eb867a)
            if (roseSwath > 0.48f && r2 < 0.78f)
            {
                Color c = Color.Lerp(
                    new Color(0.949f, 0.608f, 0.557f, 1f), // #f29b8e
                    new Color(0.922f, 0.525f, 0.478f, 1f), // #eb867a
                    r3).linear;
                return new Vector4(c.r, c.g, c.b, 1f);
            }

            // 3. Ref 6 (Howl's Moving Castle): Sunlit golden buttercups (#f5cc54)
            if (goldSwath > 0.50f || r2 < 0.38f)
            {
                Color c = Color.Lerp(
                    new Color(0.961f, 0.800f, 0.329f, 1f), // #f5cc54
                    new Color(0.988f, 0.847f, 0.278f, 1f),
                    r3).linear;
                return new Vector4(c.r, c.g, c.b, 1f);
            }

            // 4. Ref 6 & Ref 7: Alpine violet-lupine (#8974c9) & scattered meadow scarlet poppies (#e64536)
            if (r2 < 0.72f)
            {
                isWhiteCrest = true;
                Color c = new Color(0.973f, 0.980f, 0.941f, 1f).linear;
                return new Vector4(c.r, c.g, c.b, 1f);
            }
            if (r2 < 0.88f)
            {
                Color lupine = Color.Lerp(
                    new Color(0.537f, 0.455f, 0.788f, 1f), // #8974c9
                    new Color(0.686f, 0.580f, 0.886f, 1f),
                    r3).linear;
                return new Vector4(lupine.r, lupine.g, lupine.b, 1f);
            }
            Color accentPoppy = new Color(0.902f, 0.271f, 0.212f, 1f).linear; // #e64536
            return new Vector4(accentPoppy.r, accentPoppy.g, accentPoppy.b, 1f);
        }

        private static Vector4 ComputeBananaFernTintLinear(float h1, float h2)
        {
            return Vector4.Lerp(new Vector4(0.90f, 1.00f, 0.86f, 1f), new Vector4(1.08f, 1.08f, 0.84f, 1f), Mathf.Clamp01(h1 * 0.55f + h2 * 0.45f));
        }

        private static Vector4 ComputeFireflyTintLinear(float h1, float h2)
        {
            // Warm chartreuse-gold (#c6ff42) to honey-gold (#ffd84d) spirit glow
            Color srgb = Color.Lerp(new Color(0.76f, 1.00f, 0.28f, 1f), new Color(1.00f, 0.86f, 0.30f, 1f), Mathf.Clamp01(h1 * 0.65f + h2 * 0.35f));
            Color lin = srgb.linear;
            return new Vector4(lin.r, lin.g, lin.b, 1f);
        }

        private static TropicalFrameAnchor[] BuildTropicalFramingAnchors(
            WorldVectorsManifest manifest,
            PaddyParcelPolygon2D[] paddyParcels = null)
        {
            List<TropicalFrameAnchor> list = new List<TropicalFrameAnchor>(64)
            {
                // Tày Watermill Sawmill & Flume riverbank framing (outside 22m sawmill exclusion!)
                new TropicalFrameAnchor { CenterXZ = new Vector2(-491.6f, -380.4f), InnerRadiusM = 22.5f, OuterRadiusM = 40.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-491.6f, -380.4f), InnerRadiusM = 12.8f, OuterRadiusM = 23.0f, PreferFerns = true },

                // La Cà Quán Café & Na Hang Camping riverbank margins
                new TropicalFrameAnchor { CenterXZ = new Vector2(-551.6f, -405.3f), InnerRadiusM = 19.5f, OuterRadiusM = 38.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-551.6f, -405.3f), InnerRadiusM = 16.0f, OuterRadiusM = 28.0f, PreferFerns = true },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-617.2f, -487.1f), InnerRadiusM = 23.5f, OuterRadiusM = 44.0f, PreferFerns = false },

                // 3 Cọn Nước Bamboo Waterwheel riverbank margins (synced to GetSongGamWaterwheelPlacements)
                new TropicalFrameAnchor { CenterXZ = new Vector2(-575.5f, -412.5f), InnerRadiusM = 12.8f, OuterRadiusM = 26.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-596.0f, -421.0f), InnerRadiusM = 12.8f, OuterRadiusM = 26.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-460.0f, -358.5f), InnerRadiusM = 12.8f, OuterRadiusM = 26.0f, PreferFerns = false },

                // Tày Foothill Craft Courtyard outer grove border (respecting 42m lawn & camera sightlines)
                new TropicalFrameAnchor { CenterXZ = new Vector2(-596.0f, -254.0f), InnerRadiusM = 42.5f, OuterRadiusM = 62.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-596.0f, -254.0f), InnerRadiusM = 26.0f, OuterRadiusM = 40.0f, PreferFerns = true },

                // Country-lane & downstream south valley garden margins
                new TropicalFrameAnchor { CenterXZ = new Vector2(-438.0f, -428.0f), InnerRadiusM = 10.5f, OuterRadiusM = 32.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-512.0f, -405.0f), InnerRadiusM = 10.5f, OuterRadiusM = 30.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-325.0f, -310.0f), InnerRadiusM = 12.0f, OuterRadiusM = 36.0f, PreferFerns = false },
                new TropicalFrameAnchor { CenterXZ = new Vector2(-245.0f, -295.0f), InnerRadiusM = 12.0f, OuterRadiusM = 36.0f, PreferFerns = false }
            };

            if (manifest != null && manifest.landmarks != null)
            {
                for (int i = 0; i < manifest.landmarks.Length; i++)
                {
                    LandmarkAnchorManifest lm = manifest.landmarks[i];
                    if (lm == null || lm.id == null) continue;
                    if (lm.category == "vernacular_homestead" || lm.id.StartsWith("tay_homestead") || lm.category == "social_hub")
                    {
                        list.Add(new TropicalFrameAnchor
                        {
                            CenterXZ = new Vector2(lm.x, lm.z),
                            InnerRadiusM = 16.5f,
                            OuterRadiusM = 36.0f,
                            PreferFerns = false
                        });
                    }
                }
            }

            // Frame outer corners of Na Hang Nà rice paddy benches (TryPlaceBananaPalm enforces >= 2.5m clearance outside all paddies!)
            if (paddyParcels != null && paddyParcels.Length > 0)
            {
                int step = Mathf.Max(1, paddyParcels.Length / 10);
                for (int p = 0; p < paddyParcels.Length; p += step)
                {
                    PaddyParcelPolygon2D poly = paddyParcels[p];
                    Vector2 cxz = new Vector2((poly.MinX + poly.MaxX) * 0.5f, (poly.MinZ + poly.MaxZ) * 0.5f);
                    float span = 0.5f * Mathf.Max(poly.MaxX - poly.MinX, poly.MaxZ - poly.MinZ);
                    list.Add(new TropicalFrameAnchor
                    {
                        CenterXZ = cxz,
                        InnerRadiusM = Mathf.Max(6.0f, span + 3.2f),
                        OuterRadiusM = Mathf.Max(16.0f, span + 18.0f),
                        PreferFerns = false
                    });
                }
            }

            return list.ToArray();
        }

        private static MeadowClearingZone[] BuildFocalMeadowClearings(
            float worldW,
            float worldD,
            WorldVectorsManifest manifest = null)
        {
            float refW = (manifest != null && manifest.breeze_and_komorebi != null && manifest.breeze_and_komorebi.referenceWorldWidthM > 1.0f)
                ? manifest.breeze_and_komorebi.referenceWorldWidthM
                : 1440.0f;
            float refD = (manifest != null && manifest.breeze_and_komorebi != null && manifest.breeze_and_komorebi.referenceWorldDepthM > 1.0f)
                ? manifest.breeze_and_komorebi.referenceWorldDepthM
                : 1120.0f;
            float sx = worldW / refW;
            float sz = worldD / refD;
            float sr = 0.5f * (sx + sz);

            if (manifest != null &&
                manifest.breeze_and_komorebi != null &&
                manifest.breeze_and_komorebi.meadowScatter != null &&
                manifest.breeze_and_komorebi.meadowScatter.meadowClearings != null &&
                manifest.breeze_and_komorebi.meadowScatter.meadowClearings.Length > 0)
            {
                SharedMeadowClearingZone[] sharedZones = manifest.breeze_and_komorebi.meadowScatter.meadowClearings;
                MeadowClearingZone[] mapped = new MeadowClearingZone[sharedZones.Length];
                for (int i = 0; i < sharedZones.Length; i++)
                {
                    SharedMeadowClearingZone szone = sharedZones[i];
                    Vector2 c = szone.CenterXZ;
                    mapped[i] = new MeadowClearingZone
                    {
                        CenterXZ = new Vector2(c.x * sx, c.y * sz),
                        InnerRadiusM = szone.innerRadiusM * sr,
                        OuterRadiusM = szone.outerRadiusM * sr,
                        GrassBoost = szone.grassDensity > 0.1f ? szone.grassDensity : 1.25f
                    };
                }
                return mapped;
            }

            return new[]
            {
                new MeadowClearingZone { CenterXZ = new Vector2(-546f * sx, -398f * sz), InnerRadiusM = 34f * sr, OuterRadiusM = 70f * sr, GrassBoost = 1.35f },
                new MeadowClearingZone { CenterXZ = new Vector2(-615f * sx, -486f * sz), InnerRadiusM = 38f * sr, OuterRadiusM = 76f * sr, GrassBoost = 1.35f },
                new MeadowClearingZone { CenterXZ = new Vector2(-596f * sx, -256f * sz), InnerRadiusM = 42f * sr, OuterRadiusM = 80f * sr, GrassBoost = 1.45f },
                new MeadowClearingZone { CenterXZ = new Vector2(-408f * sx, -428f * sz), InnerRadiusM = 28f * sr, OuterRadiusM = 60f * sr, GrassBoost = 1.25f },
                new MeadowClearingZone { CenterXZ = new Vector2( -95f * sx,  -65f * sz), InnerRadiusM = 32f * sr, OuterRadiusM = 68f * sr, GrassBoost = 1.25f },
                new MeadowClearingZone { CenterXZ = new Vector2( 418f * sx, -249f * sz), InnerRadiusM = 28f * sr, OuterRadiusM = 62f * sr, GrassBoost = 1.20f }
            };
        }

        private static void EvaluateClearingFactor(
            float x,
            float z,
            MeadowClearingZone[] clearings,
            out float clearingOpenness,
            out float marginBand,
            out float grassBoost)
        {
            clearingOpenness = 0f;
            marginBand = 0f;
            grassBoost = 0f;

            for (int i = 0; i < clearings.Length; i++)
            {
                MeadowClearingZone c = clearings[i];
                float dx = x - c.CenterXZ.x;
                float dz = z - c.CenterXZ.y;
                float dist = Mathf.Sqrt(dx * dx + dz * dz);
                if (dist >= c.OuterRadiusM) continue;

                float t = Mathf.Clamp01((dist - c.InnerRadiusM) / Mathf.Max(1.0f, c.OuterRadiusM - c.InnerRadiusM));
                float smoothOpen = 1.0f - t * t * (3.0f - 2.0f * t);
                if (smoothOpen > clearingOpenness) clearingOpenness = smoothOpen;

                float margin = Mathf.Sin(t * Mathf.PI);
                if (margin > marginBand) marginBand = margin;

                float g = c.GrassBoost * (0.35f + 0.65f * smoothOpen);
                if (g > grassBoost) grassBoost = g;
            }
        }

        private static bool IsDryAround(WorldHeightSampler sampler, float px, float pz, float padM, float minClearanceM)
        {
            float d = padM * DiagInvSqrt2;
            if (sampler.SampleTerrainHeight(px + padM, pz) < sampler.SampleWaterSurfaceY(px + padM, pz) + minClearanceM) return false;
            if (sampler.SampleTerrainHeight(px - padM, pz) < sampler.SampleWaterSurfaceY(px - padM, pz) + minClearanceM) return false;
            if (sampler.SampleTerrainHeight(px, pz + padM) < sampler.SampleWaterSurfaceY(px, pz + padM) + minClearanceM) return false;
            if (sampler.SampleTerrainHeight(px, pz - padM) < sampler.SampleWaterSurfaceY(px, pz - padM) + minClearanceM) return false;
            if (sampler.SampleTerrainHeight(px + d, pz + d) < sampler.SampleWaterSurfaceY(px + d, pz + d) + minClearanceM) return false;
            if (sampler.SampleTerrainHeight(px - d, pz + d) < sampler.SampleWaterSurfaceY(px - d, pz + d) + minClearanceM) return false;
            if (sampler.SampleTerrainHeight(px + d, pz - d) < sampler.SampleWaterSurfaceY(px + d, pz - d) + minClearanceM) return false;
            if (sampler.SampleTerrainHeight(px - d, pz - d) < sampler.SampleWaterSurfaceY(px - d, pz - d) + minClearanceM) return false;
            return true;
        }

        private static bool SampleScatterClearance(
            Texture2D scatterMap,
            float worldW,
            float worldD,
            float halfW,
            float halfD,
            float px,
            float pz,
            float probeRadiusM,
            out Color centerDensity)
        {
            float u = Mathf.Clamp01((px + halfW) / worldW);
            float v = Mathf.Clamp01((pz + halfD) / worldD);
            centerDensity = scatterMap.GetPixelBilinear(u, v);
            if ((centerDensity.r + centerDensity.g + centerDensity.b + centerDensity.a) < 0.05f)
            {
                return false;
            }

            float du = probeRadiusM / worldW;
            float dv = probeRadiusM / worldD;
            float duDiag = du * DiagInvSqrt2;
            float dvDiag = dv * DiagInvSqrt2;

            if (SumChannels(scatterMap.GetPixelBilinear(Mathf.Clamp01(u + du), v)) < 0.03f) return false;
            if (SumChannels(scatterMap.GetPixelBilinear(Mathf.Clamp01(u - du), v)) < 0.03f) return false;
            if (SumChannels(scatterMap.GetPixelBilinear(u, Mathf.Clamp01(v + dv))) < 0.03f) return false;
            if (SumChannels(scatterMap.GetPixelBilinear(u, Mathf.Clamp01(v - dv))) < 0.03f) return false;
            if (SumChannels(scatterMap.GetPixelBilinear(Mathf.Clamp01(u + duDiag), Mathf.Clamp01(v + dvDiag))) < 0.03f) return false;
            if (SumChannels(scatterMap.GetPixelBilinear(Mathf.Clamp01(u - duDiag), Mathf.Clamp01(v + dvDiag))) < 0.03f) return false;
            if (SumChannels(scatterMap.GetPixelBilinear(Mathf.Clamp01(u + duDiag), Mathf.Clamp01(v - dvDiag))) < 0.03f) return false;
            if (SumChannels(scatterMap.GetPixelBilinear(Mathf.Clamp01(u - duDiag), Mathf.Clamp01(v - dvDiag))) < 0.03f) return false;
            return true;
        }

        private static float SumChannels(Color c) => c.r + c.g + c.b + c.a;

        private static void AppendSegment2D(List<RoadSegment2D> list, Vector2 a, Vector2 b, float clearTree, float clearGrass)
        {
            Vector2 ab = b - a;
            float lenSq = ab.sqrMagnitude;
            if (lenSq < 0.01f) return;
            float maxR = Mathf.Max(clearTree, clearGrass);
            list.Add(new RoadSegment2D
            {
                A = a,
                B = b,
                AB = ab,
                LenSq = lenSq,
                HalfClearTreeM = clearTree,
                HalfClearGrassM = clearGrass,
                MinX = Mathf.Min(a.x, b.x) - maxR - 4.5f,
                MaxX = Mathf.Max(a.x, b.x) + maxR + 4.5f,
                MinZ = Mathf.Min(a.y, b.y) - maxR - 4.5f,
                MaxZ = Mathf.Max(a.y, b.y) + maxR + 4.5f
            });
        }

        private static RoadSegment2D[] BuildRoadSpillwayAndSightlineSegments(WorldVectorsManifest manifest)
        {
            List<RoadSegment2D> list = new List<RoadSegment2D>(560);

            // 1. All 5 road splines (with extra embankment width along CFRD dam_crest_road)
            if (manifest != null && manifest.roads != null)
            {
                for (int r = 0; r < manifest.roads.Length; r++)
                {
                    RoadSplineManifest road = manifest.roads[r];
                    if (road == null || road.knots == null || road.knots.Length < 2) continue;

                    bool isDamCrest = road.id != null && road.id.Contains("dam_crest");
                    bool isRuralAccess = road.width_m <= 6.2f;
                    float halfW = Mathf.Max(3.0f, road.width_m * 0.5f);
                    float clearTree = isDamCrest ? 54.0f : (halfW + 9.2f);
                    float clearGrass = isDamCrest ? 44.0f : (isRuralAccess ? 2.15f : (halfW + 1.35f));

                    for (int i = 0; i < road.knots.Length - 1; i++)
                    {
                        Vector2 a = new Vector2(road.knots[i].x, road.knots[i].z);
                        Vector2 b = new Vector2(road.knots[i + 1].x, road.knots[i + 1].z);
                        bool onDamSpan = isDamCrest && (a.x > -165f || b.x > -165f);
                        AppendSegment2D(
                            list,
                            a,
                            b,
                            onDamSpan ? clearTree : (halfW + 9.2f),
                            onDamSpan ? clearGrass : (isRuralAccess ? 2.15f : (halfW + 1.35f)));
                    }
                }
            }

            // 1b. Two-Track Country Lanes (Ref 7 Kiki: keep the 2 sandy wheel tracks + clover center strip clear, let tall grass & poppies hug +-1.95m!)
            for (int lp = 0; lp < CountryLanePolylinesXZ.Length; lp++)
            {
                Vector2[] poly = CountryLanePolylinesXZ[lp];
                for (int i = 0; i < poly.Length - 1; i++)
                {
                    AppendSegment2D(list, poly[i], poly[i + 1], 9.8f, 1.95f);
                }
            }

            // 2. NW 4-Bay Spillway Headworks -> Inclined Chute -> Ski-Jump Plunge Pool -> Tailrace Channel
            //    Narrowed cleanly to the chute, modest rock-cut shoulder & low shoreline revetment so natural forest frames the NW hillside!
            Vector2 weirXZ = new Vector2(-103.02f, 154.59f);
            Vector2 chuteEndXZ = new Vector2(-176.94f, 36.22f);
            Vector2 plungeXZ = new Vector2(-219.63f, -63.18f);
            Vector2 mergeXZ = new Vector2(-201.37f, -256.07f);
            if (manifest != null && manifest.spillway != null)
            {
                if (manifest.spillway.weir_center_xz != null && manifest.spillway.weir_center_xz.Length >= 2)
                    weirXZ = new Vector2(manifest.spillway.weir_center_xz[0], manifest.spillway.weir_center_xz[1]);
                if (manifest.spillway.chute_end_xz != null && manifest.spillway.chute_end_xz.Length >= 2)
                    chuteEndXZ = new Vector2(manifest.spillway.chute_end_xz[0], manifest.spillway.chute_end_xz[1]);
                if (manifest.spillway.plunge_pool_center_xz != null && manifest.spillway.plunge_pool_center_xz.Length >= 2)
                    plungeXZ = new Vector2(manifest.spillway.plunge_pool_center_xz[0], manifest.spillway.plunge_pool_center_xz[1]);
                if (manifest.spillway.tailrace_merge_xz != null && manifest.spillway.tailrace_merge_xz.Length >= 2)
                    mergeXZ = new Vector2(manifest.spillway.tailrace_merge_xz[0], manifest.spillway.tailrace_merge_xz[1]);
            }
            AppendSegment2D(list, weirXZ, chuteEndXZ, 50.0f, 50.0f);
            AppendSegment2D(list, chuteEndXZ, plungeXZ, 54.0f, 54.0f);
            AppendSegment2D(list, plungeXZ, mergeXZ, 36.0f, 32.0f);

            // 3. Camera Preset Foreground Sightline Corridors (18.5m tree/banana/boulder clearance; keeps meadow grass & wildflowers!)
            CameraPresetManifest[] presets = (manifest != null && manifest.camera_presets != null && manifest.camera_presets.Length > 0)
                ? manifest.camera_presets
                : GetFallbackCameraPresets();
            for (int i = 0; i < presets.Length; i++)
            {
                CameraPresetManifest cp = presets[i];
                if (cp == null) continue;
                Vector3 p3 = cp.Position;
                Vector3 t3 = cp.Target;
                Vector2 p2 = new Vector2(p3.x, p3.z);
                Vector2 dir = new Vector2(t3.x - p3.x, t3.z - p3.z);
                float dist = dir.magnitude;
                if (dist > 1.0f)
                {
                    float sightLen = Mathf.Min(58.0f, dist);
                    AppendSegment2D(list, p2, p2 + (dir / dist) * sightLen, 18.5f, 0.0f);
                }
            }

            // 4. Wave-2 Close-Up Cutaway Sightlines (Watermill Sawmill & EVN Powerhouse Turbine Rotors)
            AppendSegment2D(list, new Vector2(-494.89f, -373.84f), new Vector2(-491.63f, -380.42f), 16.0f, 6.5f);
            AppendSegment2D(list, new Vector2(-29.93f, 16.92f), new Vector2(-32.09f, 55.27f), 16.5f, 0.0f);

            return list.ToArray();
        }

        private static ExclusionCircle2D[] BuildLandmarkAndCameraClearanceCircles(WorldVectorsManifest manifest)
        {
            List<ExclusionCircle2D> list = new List<ExclusionCircle2D>(48);

            if (manifest != null && manifest.landmarks != null)
            {
                for (int i = 0; i < manifest.landmarks.Length; i++)
                {
                    LandmarkAnchorManifest lm = manifest.landmarks[i];
                    if (lm == null || lm.id == "cfrd_dam" || lm.id == "forested_eastern_island")
                    {
                        continue;
                    }

                    float fpX = (lm.footprint_m != null && lm.footprint_m.Length > 0) ? lm.footprint_m[0] : 16f;
                    float fpZ = (lm.footprint_m != null && lm.footprint_m.Length > 1) ? lm.footprint_m[1] : 16f;
                    float rTree = Mathf.Clamp(Mathf.Max(fpX, fpZ) * 0.56f + 7.5f, 15.5f, 48.0f);
                    float rGrass = Mathf.Clamp(Mathf.Min(fpX, fpZ) * 0.46f + 1.5f, 8f, 28f);

                    // Keep grass & wildflowers closer around Tày stilt houses so sunlit meadow lawn reaches up to the stilts
                    if (lm.id != null && lm.id.StartsWith("tay_homestead"))
                    {
                        rGrass = 8.5f;
                    }

                    list.Add(new ExclusionCircle2D
                    {
                        Center = new Vector2(lm.x, lm.z),
                        RadiusTreeSq = rTree * rTree,
                        RadiusGrassSq = rGrass * rGrass
                    });
                }
            }

            // Open Sunlit Tày Foothill Craft Courtyard (45m tree/banana-free lawn covering all 5 craft stations!)
            list.Add(new ExclusionCircle2D
            {
                Center = new Vector2(-596.0f, -254.0f),
                RadiusTreeSq = 45.0f * 45.0f,
                RadiusGrassSq = 0.0f
            });

            // 5 Foothill Craft Pavilions (Cây Nêu, Thổ Cẩm Loom, Dao Drum/Bells, Rượu Men Lá Distillery & NEW Shan Tuyết Tea Roaster!)
            Vector2[] craftPavilions =
            {
                new Vector2(-601.5f, -253.5f),
                new Vector2(-609.0f, -261.5f),
                new Vector2(-608.5f, -244.0f),
                new Vector2(-586.5f, -264.5f),
                new Vector2(-581.0f, -243.5f)
            };
            for (int i = 0; i < craftPavilions.Length; i++)
            {
                float padGrassR = (i == 4) ? 8.2f : 7.5f; // extra pad clearance for Shan Tuyết log beehives
                list.Add(new ExclusionCircle2D
                {
                    Center = craftPavilions[i],
                    RadiusTreeSq = 21.0f * 21.0f,
                    RadiusGrassSq = padGrassR * padGrassR
                });
            }

            // Tày Watermill Sawmill & Trip-Hammer Forge compound + cutaway camera clearance
            list.Add(new ExclusionCircle2D
            {
                Center = new Vector2(-491.63f, -380.42f),
                RadiusTreeSq = 25.0f * 25.0f,
                RadiusGrassSq = 11.8f * 11.8f
            });
            list.Add(new ExclusionCircle2D
            {
                Center = new Vector2(-494.89f, -373.84f),
                RadiusTreeSq = 18.0f * 18.0f,
                RadiusGrassSq = 0.0f
            });
            list.Add(new ExclusionCircle2D
            {
                Center = new Vector2(-29.93f, 16.92f),
                RadiusTreeSq = 20.0f * 20.0f,
                RadiusGrassSq = 0.0f
            });

            // 4 Vivid Koi & Clear Spring Ponds (keep oversized overlapping canopies framing the ponds without swallowing them!)
            Vector2[] vividPondSpots =
            {
                new Vector2(-529.5f, -399.5f),
                new Vector2(-620.5f, -214.0f),
                new Vector2(-614.4f, -288.9f),
                new Vector2(-592.0f, -488.5f)
            };
            for (int i = 0; i < vividPondSpots.Length; i++)
            {
                list.Add(new ExclusionCircle2D
                {
                    Center = vividPondSpots[i],
                    RadiusTreeSq = 18.5f * 18.5f,
                    RadiusGrassSq = 0.0f
                });
            }

            // 3 Cọn Nước Bamboo Waterwheel stations (synced to GetSongGamWaterwheelPlacements + riverside Cọn Nước pair)
            Vector2[] waterwheelSpots =
            {
                new Vector2(-575.5f, -412.5f),
                new Vector2(-596.0f, -421.0f),
                new Vector2(-582.0f, -414.0f),
                new Vector2(-604.0f, -424.5f),
                new Vector2(-460.0f, -358.5f)
            };
            for (int i = 0; i < waterwheelSpots.Length; i++)
            {
                list.Add(new ExclusionCircle2D
                {
                    Center = waterwheelSpots[i],
                    RadiusTreeSq = 14.5f * 14.5f,
                    RadiusGrassSq = 5.5f * 5.5f
                });
            }

            // Camera Preset Position 26.5m Tree/Boulder/Banana-Free Bubbles (keeps grass & wildflowers!)
            CameraPresetManifest[] presets = (manifest != null && manifest.camera_presets != null && manifest.camera_presets.Length > 0)
                ? manifest.camera_presets
                : GetFallbackCameraPresets();
            for (int i = 0; i < presets.Length; i++)
            {
                CameraPresetManifest cp = presets[i];
                if (cp == null) continue;
                Vector3 p = cp.Position;
                list.Add(new ExclusionCircle2D
                {
                    Center = new Vector2(p.x, p.z),
                    RadiusTreeSq = 26.5f * 26.5f,
                    RadiusGrassSq = 0.0f
                });
            }

            return list.ToArray();
        }

        private static ExclusionBox2D[] BuildStructuralExclusionBoxes()
        {
            return new[]
            {
                // Powerhouse intake monolith & adjacent CFRD dam rockfill face
                new ExclusionBox2D
                {
                    MinX = -95.0f,
                    MaxX = 45.0f,
                    MinZ = 20.0f,
                    MaxZ = 140.0f,
                    BlockGrass = true
                }
            };
        }

        private static CameraPresetManifest[] GetFallbackCameraPresets()
        {
            return new[]
            {
                new CameraPresetManifest { id = "overview", pos_xyz = new[] { -295f, 202f, -342f }, target_xyz = new[] { 44f, 68f, 32f } },
                new CameraPresetManifest { id = "dam_spillway", pos_xyz = new[] { -305.63f, 108f, -155.18f }, target_xyz = new[] { -81.02f, 68f, 118.59f } },
                new CameraPresetManifest { id = "powerhouse_grid", pos_xyz = new[] { -190.34f, 100f, -120.42f }, target_xyz = new[] { -12.34f, 60f, 9.58f } },
                new CameraPresetManifest { id = "riverside_bridge_cafe", pos_xyz = new[] { -497.59f, 76f, -339.34f }, target_xyz = new[] { -603.41f, 50f, -417.46f } },
                new CameraPresetManifest { id = "floating_village_cove", pos_xyz = new[] { 133.77f, 113f, 474.66f }, target_xyz = new[] { 45.53f, 94.5f, 482.42f } },
                new CameraPresetManifest { id = "tay_foothill_terraces", pos_xyz = new[] { -552f, 88.2f, -304f }, target_xyz = new[] { -598f, 69.7f, -254f } }
            };
        }

        private static bool IsBlockedByExclusions(
            float px,
            float pz,
            bool isTree,
            bool isHighCrestZone,
            RoadSegment2D[] segments,
            ExclusionCircle2D[] circles,
            ExclusionBox2D[] boxes)
        {
            for (int i = 0; i < boxes.Length; i++)
            {
                ExclusionBox2D box = boxes[i];
                if (!isTree && !box.BlockGrass) continue;
                if (px >= box.MinX && px <= box.MaxX && pz >= box.MinZ && pz <= box.MaxZ)
                {
                    return true;
                }
            }

            for (int i = 0; i < circles.Length; i++)
            {
                float radSq = isTree ? circles[i].RadiusTreeSq : circles[i].RadiusGrassSq;
                if (radSq <= 0.01f) continue;
                float dx = px - circles[i].Center.x;
                float dz = pz - circles[i].Center.y;
                if (dx * dx + dz * dz < radSq)
                {
                    return true;
                }
            }

            for (int i = 0; i < segments.Length; i++)
            {
                RoadSegment2D seg = segments[i];
                if (px < seg.MinX || px > seg.MaxX || pz < seg.MinZ || pz > seg.MaxZ)
                {
                    continue;
                }

                float clearR = isTree ? seg.HalfClearTreeM : seg.HalfClearGrassM;
                if (clearR <= 0.01f) continue;
                if (isTree && isHighCrestZone && seg.HalfClearGrassM > 0.1f)
                {
                    clearR = Mathf.Max(clearR, 14.5f);
                }

                float t = Mathf.Clamp01(((px - seg.A.x) * seg.AB.x + (pz - seg.A.y) * seg.AB.y) / seg.LenSq);
                float cx = seg.A.x + seg.AB.x * t;
                float cz = seg.A.y + seg.AB.y * t;
                float dx = px - cx;
                float dz = pz - cz;
                if (dx * dx + dz * dz < clearR * clearR)
                {
                    return true;
                }
            }

            return false;
        }

        public static float Halton(int index, int radix)
        {
            float result = 0f;
            float f = 1f / radix;
            int i = index;
            while (i > 0)
            {
                result += f * (i % radix);
                i /= radix;
                f /= radix;
            }
            return result;
        }

        private static float Hash11(int n)
        {
            uint x = (uint)n;
            x = ((x >> 16) ^ x) * 0x45d9f3bu;
            x = ((x >> 16) ^ x) * 0x45d9f3bu;
            x = (x >> 16) ^ x;
            return (x & 0x00FFFFFFu) / 16777216.0f;
        }

        private static float ValueNoise2D(float x, float z)
        {
            int ix = Mathf.FloorToInt(x);
            int iz = Mathf.FloorToInt(z);
            float fx = x - ix;
            float fz = z - iz;
            float u = fx * fx * (3f - 2f * fx);
            float v = fz * fz * (3f - 2f * fz);

            float a = Hash11(ix * 73856093 ^ iz * 19349663);
            float b = Hash11((ix + 1) * 73856093 ^ iz * 19349663);
            float c = Hash11(ix * 73856093 ^ (iz + 1) * 19349663);
            float d = Hash11((ix + 1) * 73856093 ^ (iz + 1) * 19349663);

            return Mathf.Lerp(Mathf.Lerp(a, b, u), Mathf.Lerp(c, d, u), v);
        }

        private static float SampleCpuFbm(float x, float z)
        {
            float sum = 0f;
            sum += 0.55f * ValueNoise2D(x, z);
            sum += 0.30f * ValueNoise2D(x * 2.07f + 13.7f, z * 2.07f - 9.1f);
            sum += 0.15f * ValueNoise2D(x * 4.19f - 5.3f, z * 4.19f + 17.4f);
            return sum;
        }

        // =========================================================================
        // Na Hang Nà Contour Rice Paddy Polygon Loader & Bờ Ruộng Bund Helpers
        // (Startup-only parsing; strictly ZERO per-frame allocations in Update/LateUpdate)
        // =========================================================================

        private PaddyParcelPolygon2D[] LoadPaddyParcels(WorldHeightSampler heightSampler)
        {
            TextAsset specAsset = fieldsSpecJsonAsset != null
                ? fieldsSpecJsonAsset
                : Resources.Load<TextAsset>("nahang_fields_spec");
            if (specAsset == null || string.IsNullOrEmpty(specAsset.text))
            {
                return Array.Empty<PaddyParcelPolygon2D>();
            }
            return ParsePaddyParcelsFromJson(specAsset.text, heightSampler);
        }

        public static int CountParsedPaddyParcels(string fieldsSpecJson)
        {
            return ParsePaddyParcelsFromJson(fieldsSpecJson, null).Length;
        }

        public static bool IsInsidePaddyWaterInterior(
            float unityX,
            float unityZ,
            string fieldsSpecJson,
            float insetThresholdM = 0.35f)
        {
            PaddyParcelPolygon2D[] parcels = ParsePaddyParcelsFromJson(fieldsSpecJson, null);
            if (parcels.Length == 0) return false;
            return EvaluatePaddySignedInset(unityX, unityZ, parcels, out float maxInset, out _, out _)
                && maxInset > insetThresholdM;
        }

        private static Vector4 ComputePaddyBundWildflowerTintLinear(float r2, float r3)
        {
            // Ref 4 (My Neighbor Totoro): Golden buttercup (#f5cc54, ~62%) & crisp white daisy (#f8faf0, ~38%) along bờ ruộng bunds!
            if (r2 < 0.62f)
            {
                Color buttercup = Color.Lerp(
                    new Color(0.961f, 0.800f, 0.329f, 1f), // #f5cc54
                    new Color(0.988f, 0.847f, 0.278f, 1f),
                    r3).linear;
                return new Vector4(buttercup.r, buttercup.g, buttercup.b, 1f);
            }

            Color daisyWhite = Color.Lerp(
                new Color(0.973f, 0.980f, 0.941f, 1f), // #f8faf0
                new Color(1.000f, 0.988f, 0.925f, 1f),
                r3).linear;
            return new Vector4(daisyWhite.r, daisyWhite.g, daisyWhite.b, 1f);
        }

        private static bool EvaluatePaddySignedInset(
            float px,
            float pz,
            PaddyParcelPolygon2D[] parcels,
            out float maxSignedInsetM,
            out float minAbsEdgeDistM,
            out float nearestBundTopY)
        {
            maxSignedInsetM = -9999f;
            minAbsEdgeDistM = 9999f;
            nearestBundTopY = -9999f;
            if (parcels == null || parcels.Length == 0)
            {
                return false;
            }

            const float padM = 4.6f;
            bool hitAny = false;

            for (int i = 0; i < parcels.Length; i++)
            {
                PaddyParcelPolygon2D p = parcels[i];
                if (px < p.MinX - padM || px > p.MaxX + padM || pz < p.MinZ - padM || pz > p.MaxZ + padM)
                {
                    continue;
                }

                Vector2[] verts = p.Vertices;
                Vector2[] edgeAB = p.EdgeAB;
                float[] edgeLenSq = p.EdgeLenSq;
                int n = verts.Length;

                bool inside = false;
                float minDistSq = float.MaxValue;
                int prev = n - 1;
                for (int k = 0; k < n; k++)
                {
                    Vector2 vk = verts[k];
                    Vector2 vp = verts[prev];
                    if (((vk.y > pz) != (vp.y > pz)) &&
                        (px < (vp.x - vk.x) * (pz - vk.y) / (vp.y - vk.y) + vk.x))
                    {
                        inside = !inside;
                    }
                    prev = k;

                    Vector2 ab = edgeAB[k];
                    float lSq = edgeLenSq[k];
                    float dx;
                    float dz;
                    if (lSq > 1e-6f)
                    {
                        float t = Mathf.Clamp01(((px - vk.x) * ab.x + (pz - vk.y) * ab.y) / lSq);
                        dx = px - (vk.x + ab.x * t);
                        dz = pz - (vk.y + ab.y * t);
                    }
                    else
                    {
                        dx = px - vk.x;
                        dz = pz - vk.y;
                    }
                    float dSq = dx * dx + dz * dz;
                    if (dSq < minDistSq)
                    {
                        minDistSq = dSq;
                    }
                }

                float edgeDist = Mathf.Sqrt(minDistSq);
                float signedInset = inside ? edgeDist : -edgeDist;
                if (signedInset > maxSignedInsetM)
                {
                    maxSignedInsetM = signedInset;
                }
                if (edgeDist < minAbsEdgeDistM)
                {
                    minAbsEdgeDistM = edgeDist;
                    nearestBundTopY = p.WaterSurfaceY + p.BundRidgeHeightM;
                }
                hitAny = true;
            }

            return hitAny;
        }

        private sealed class MiniJsonValue
        {
            public Dictionary<string, MiniJsonValue> Obj;
            public List<MiniJsonValue> Arr;
            public string Str;
            public double Num;
            public bool IsNum;
        }

        private static PaddyParcelPolygon2D[] ParsePaddyParcelsFromJson(
            string json,
            WorldHeightSampler heightSampler)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return Array.Empty<PaddyParcelPolygon2D>();
            }

            int cursor = 0;
            MiniJsonValue root = ParseJsonValue(json, ref cursor);
            if (root == null)
            {
                return Array.Empty<PaddyParcelPolygon2D>();
            }

            bool flipZ = true;
            List<MiniJsonValue> parcelNodes = null;

            if (root.Obj != null)
            {
                if (root.Obj.TryGetValue("coordinateSystem", out MiniJsonValue csNode) &&
                    csNode?.Str != null &&
                    csNode.Str.IndexOf("unity", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    flipZ = false;
                }

                if (root.Obj.TryGetValue("parcels", out MiniJsonValue pArr) && pArr?.Arr != null)
                {
                    parcelNodes = pArr.Arr;
                }
                else if (root.Obj.TryGetValue("fields", out MiniJsonValue fArr) && fArr?.Arr != null)
                {
                    parcelNodes = fArr.Arr;
                }
                else if (root.Obj.TryGetValue("paddies", out MiniJsonValue pdArr) && pdArr?.Arr != null)
                {
                    parcelNodes = pdArr.Arr;
                }
                else if (root.Obj.TryGetValue("zones", out MiniJsonValue zArr) && zArr?.Arr != null)
                {
                    parcelNodes = new List<MiniJsonValue>(36);
                    for (int z = 0; z < zArr.Arr.Count; z++)
                    {
                        MiniJsonValue zn = zArr.Arr[z];
                        if (zn?.Obj != null && zn.Obj.TryGetValue("parcels", out MiniJsonValue zp) && zp?.Arr != null)
                        {
                            parcelNodes.AddRange(zp.Arr);
                        }
                    }
                }
            }
            else if (root.Arr != null)
            {
                parcelNodes = root.Arr;
            }

            if (parcelNodes == null || parcelNodes.Count == 0)
            {
                return Array.Empty<PaddyParcelPolygon2D>();
            }

            List<PaddyParcelPolygon2D> result = new List<PaddyParcelPolygon2D>(parcelNodes.Count);
            string[] vertexKeys = { "verticesXZ", "flatVerticesXZ", "polygonXZ", "boundaryXZ", "pointsXZ", "vertices" };

            for (int i = 0; i < parcelNodes.Count; i++)
            {
                MiniJsonValue item = parcelNodes[i];
                List<MiniJsonValue> rawVerts = null;
                Dictionary<string, MiniJsonValue> obj = item?.Obj;

                if (obj != null)
                {
                    for (int k = 0; k < vertexKeys.Length; k++)
                    {
                        if (obj.TryGetValue(vertexKeys[k], out MiniJsonValue vn) && vn?.Arr != null && vn.Arr.Count > 0)
                        {
                            rawVerts = vn.Arr;
                            break;
                        }
                    }
                }
                else if (item?.Arr != null)
                {
                    rawVerts = item.Arr;
                }

                if (rawVerts == null || rawVerts.Count == 0)
                {
                    continue;
                }

                List<Vector2> pts = new List<Vector2>(rawVerts.Count);
                if (rawVerts[0] != null && rawVerts[0].IsNum)
                {
                    // Flat [x0, z0, x1, z1, ...] representation
                    for (int v = 0; v + 1 < rawVerts.Count; v += 2)
                    {
                        if (!rawVerts[v].IsNum || !rawVerts[v + 1].IsNum) continue;
                        float ux = (float)rawVerts[v].Num;
                        float uz = flipZ ? -(float)rawVerts[v + 1].Num : (float)rawVerts[v + 1].Num;
                        AppendUniquePolygonVertex(pts, new Vector2(ux, uz));
                    }
                }
                else
                {
                    // Nested [[x, z], ...] or [{"x": x, "z": z}, ...] representation
                    for (int v = 0; v < rawVerts.Count; v++)
                    {
                        MiniJsonValue elem = rawVerts[v];
                        if (elem?.Arr != null && elem.Arr.Count >= 2 && elem.Arr[0].IsNum && elem.Arr[1].IsNum)
                        {
                            float ux = (float)elem.Arr[0].Num;
                            float uz = flipZ ? -(float)elem.Arr[1].Num : (float)elem.Arr[1].Num;
                            AppendUniquePolygonVertex(pts, new Vector2(ux, uz));
                        }
                        else if (elem?.Obj != null &&
                                 elem.Obj.TryGetValue("x", out MiniJsonValue xn) && xn != null && xn.IsNum &&
                                 elem.Obj.TryGetValue("z", out MiniJsonValue zn) && zn != null && zn.IsNum)
                        {
                            float ux = (float)xn.Num;
                            float uz = flipZ ? -(float)zn.Num : (float)zn.Num;
                            AppendUniquePolygonVertex(pts, new Vector2(ux, uz));
                        }
                    }
                }

                if (pts.Count >= 2 && (pts[pts.Count - 1] - pts[0]).sqrMagnitude < 1e-4f)
                {
                    pts.RemoveAt(pts.Count - 1);
                }
                if (pts.Count < 3)
                {
                    continue;
                }

                int n = pts.Count;
                Vector2[] verts = pts.ToArray();
                Vector2[] edgeAB = new Vector2[n];
                float[] edgeLenSq = new float[n];
                float[] edgeLen = new float[n];
                float minX = verts[0].x;
                float maxX = verts[0].x;
                float minZ = verts[0].y;
                float maxZ = verts[0].y;
                float maxGroundY = -9999f;

                for (int k = 0; k < n; k++)
                {
                    Vector2 vk = verts[k];
                    Vector2 vn = verts[(k + 1) % n];
                    Vector2 ab = vn - vk;
                    edgeAB[k] = ab;
                    edgeLenSq[k] = ab.sqrMagnitude;
                    edgeLen[k] = Mathf.Sqrt(edgeLenSq[k]);

                    if (vk.x < minX) minX = vk.x;
                    if (vk.x > maxX) maxX = vk.x;
                    if (vk.y < minZ) minZ = vk.y;
                    if (vk.y > maxZ) maxZ = vk.y;

                    if (heightSampler != null)
                    {
                        float gy = heightSampler.SampleTerrainHeight(vk.x, vk.y);
                        if (gy > maxGroundY) maxGroundY = gy;
                    }
                }

                float waterY = -9999f;
                float bundHeightM = 0.22f;
                int seed = i * 137 + 41;
                if (obj != null)
                {
                    if (obj.TryGetValue("waterSurfaceY", out MiniJsonValue wsy) && wsy != null && wsy.IsNum)
                    {
                        waterY = (float)wsy.Num;
                    }
                    else if (obj.TryGetValue("waterY", out MiniJsonValue wy) && wy != null && wy.IsNum)
                    {
                        waterY = (float)wy.Num;
                    }

                    if (obj.TryGetValue("bundRiseM", out MiniJsonValue br) && br != null && br.IsNum)
                    {
                        bundHeightM = Mathf.Clamp((float)br.Num, 0.10f, 0.45f);
                    }
                    else if (obj.TryGetValue("bundHeightM", out MiniJsonValue bh) && bh != null && bh.IsNum)
                    {
                        bundHeightM = Mathf.Clamp((float)bh.Num, 0.10f, 0.45f);
                    }
                    else if (obj.TryGetValue("bundHeight", out MiniJsonValue bh2) && bh2 != null && bh2.IsNum)
                    {
                        bundHeightM = Mathf.Clamp((float)bh2.Num, 0.10f, 0.45f);
                    }
                    if (obj.TryGetValue("seed", out MiniJsonValue sd) && sd != null && sd.IsNum)
                    {
                        seed = Mathf.RoundToInt((float)sd.Num);
                    }
                }
                if (waterY < -1000f && maxGroundY > -1000f)
                {
                    waterY = maxGroundY + 0.07f;
                }

                result.Add(new PaddyParcelPolygon2D
                {
                    Vertices = verts,
                    EdgeAB = edgeAB,
                    EdgeLenSq = edgeLenSq,
                    EdgeLen = edgeLen,
                    MinX = minX,
                    MaxX = maxX,
                    MinZ = minZ,
                    MaxZ = maxZ,
                    WaterSurfaceY = waterY,
                    BundRidgeHeightM = bundHeightM,
                    Seed = seed
                });
            }

            return result.ToArray();
        }

        private static void AppendUniquePolygonVertex(List<Vector2> pts, Vector2 v)
        {
            if (pts.Count == 0 || (pts[pts.Count - 1] - v).sqrMagnitude >= 1e-4f)
            {
                pts.Add(v);
            }
        }

        private static void SkipJsonWhitespace(string s, ref int idx)
        {
            int len = s.Length;
            while (idx < len && char.IsWhiteSpace(s[idx]))
            {
                idx++;
            }
        }

        private static MiniJsonValue ParseJsonValue(string s, ref int idx)
        {
            SkipJsonWhitespace(s, ref idx);
            if (idx >= s.Length) return null;

            char c = s[idx];
            if (c == '{') return ParseJsonObject(s, ref idx);
            if (c == '[') return ParseJsonArray(s, ref idx);
            if (c == '"') return new MiniJsonValue { Str = ParseJsonString(s, ref idx) };
            if (c == '-' || (c >= '0' && c <= '9')) return ParseJsonNumber(s, ref idx);

            if (idx + 4 <= s.Length && string.CompareOrdinal(s, idx, "true", 0, 4) == 0)
            {
                idx += 4;
                return new MiniJsonValue();
            }
            if (idx + 5 <= s.Length && string.CompareOrdinal(s, idx, "false", 0, 5) == 0)
            {
                idx += 5;
                return new MiniJsonValue();
            }
            if (idx + 4 <= s.Length && string.CompareOrdinal(s, idx, "null", 0, 4) == 0)
            {
                idx += 4;
                return new MiniJsonValue();
            }

            idx++;
            return null;
        }

        private static MiniJsonValue ParseJsonObject(string s, ref int idx)
        {
            idx++; // '{'
            Dictionary<string, MiniJsonValue> dict = new Dictionary<string, MiniJsonValue>(StringComparer.Ordinal);
            while (idx < s.Length)
            {
                SkipJsonWhitespace(s, ref idx);
                if (idx >= s.Length) break;
                if (s[idx] == '}')
                {
                    idx++;
                    break;
                }
                if (s[idx] == ',')
                {
                    idx++;
                    continue;
                }
                if (s[idx] != '"')
                {
                    idx++;
                    continue;
                }

                string key = ParseJsonString(s, ref idx);
                SkipJsonWhitespace(s, ref idx);
                if (idx < s.Length && s[idx] == ':') idx++;
                MiniJsonValue val = ParseJsonValue(s, ref idx);
                if (key != null)
                {
                    dict[key] = val;
                }
            }
            return new MiniJsonValue { Obj = dict };
        }

        private static MiniJsonValue ParseJsonArray(string s, ref int idx)
        {
            idx++; // '['
            List<MiniJsonValue> list = new List<MiniJsonValue>(16);
            while (idx < s.Length)
            {
                SkipJsonWhitespace(s, ref idx);
                if (idx >= s.Length) break;
                if (s[idx] == ']')
                {
                    idx++;
                    break;
                }
                if (s[idx] == ',')
                {
                    idx++;
                    continue;
                }

                MiniJsonValue val = ParseJsonValue(s, ref idx);
                if (val != null)
                {
                    list.Add(val);
                }
            }
            return new MiniJsonValue { Arr = list };
        }

        private static string ParseJsonString(string s, ref int idx)
        {
            idx++; // opening '"'
            int start = idx;
            bool hasEscape = false;
            while (idx < s.Length)
            {
                char c = s[idx];
                if (c == '\\')
                {
                    hasEscape = true;
                    idx += 2;
                    continue;
                }
                if (c == '"')
                {
                    string raw = s.Substring(start, idx - start);
                    idx++;
                    return hasEscape ? raw.Replace("\\\"", "\"").Replace("\\\\", "\\") : raw;
                }
                idx++;
            }
            return s.Substring(start);
        }

        private static MiniJsonValue ParseJsonNumber(string s, ref int idx)
        {
            int start = idx;
            while (idx < s.Length)
            {
                char c = s[idx];
                if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E')
                {
                    idx++;
                }
                else
                {
                    break;
                }
            }

            string token = s.Substring(start, idx - start);
            if (double.TryParse(token, NumberStyles.Float, CultureInfo.InvariantCulture, out double val))
            {
                return new MiniJsonValue { Num = val, IsNum = true };
            }
            return new MiniJsonValue();
        }
    }
}
