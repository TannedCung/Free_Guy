using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    [Serializable]
    public sealed class GhibliDetailQualityScaling
    {
        public float highScale = 1.0f;
        public float balancedScale = 0.65f;
        public float fastScale = 0.32f;
    }

    [Serializable]
    public sealed class GhibliDetailClearanceRules
    {
        public float ql279MinCenterlineClearanceM = 8.8f;
        public float secondaryRoadMinClearanceM = 4.5f;
        public float bridgeDeckClearanceM = 13.5f;
        public float structureFootprintPaddingM = 1.25f;
    }

    [Serializable]
    public sealed class GhibliDetailAssetSpec
    {
        public string id = "";
        public string glbFile = "";
        public string category = "botanical";
        public float yEmbedOffsetM = -0.03f;
        public float swayAmplitudeM = 0.24f;
        public bool enableInteractorParting = true;
        public bool castShadow = false;
        public float cullDistanceM = 360.0f;
    }

    [Serializable]
    public sealed class GhibliBridgeDeckSpec
    {
        public string id = "";
        public float ax;
        public float az;
        public float bx;
        public float bz;
        public float halfClearanceM = 13.5f;
    }

    [Serializable]
    public sealed class GhibliRoadCorridorSpec
    {
        public string id = "";
        public string roadClass = "";
        public float minClearanceM = 4.5f;
        public float[] pointsXZ = Array.Empty<float>();
    }

    [Serializable]
    public sealed class GhibliWaterAvoidCircleSpec
    {
        public string id = "";
        public float x;
        public float z;
        public float radiusM = 10.0f;
    }

    [Serializable]
    public sealed class GhibliExclusionBoxSpec
    {
        public string id = "";
        public float x;
        public float z;
        public float yawRad;
        public float halfWidthM = 6.0f;
        public float halfDepthM = 6.0f;
    }

    [Serializable]
    public sealed class GhibliBotanicalZoneSpec
    {
        public string id = "";
        public string assetId = "";
        public string zoneTag = "";
        public string mode = "ring_cluster";
        public int seed = 101;
        public int targetCount = 32;
        public float centerX;
        public float centerZ;
        public float baseY = 50.0f;
        public float innerRadiusM;
        public float outerRadiusM = 16.0f;
        public float yawRad;
        public int gridRows;
        public int gridCols;
        public float rowSpacingM = 1.65f;
        public float colSpacingM = 1.75f;
        public float lateralOffsetMinM = 4.6f;
        public float lateralOffsetMaxM = 8.8f;
        public bool bothSides = true;
        public float scaleMin = 0.88f;
        public float scaleMax = 1.24f;
        public float[] waypointsXZ = Array.Empty<float>();
    }

    [Serializable]
    public sealed class GhibliHeroPlacementSpec
    {
        public string id = "";
        public string assetId = "";
        public string zoneTag = "";
        public float x;
        public float groundY = 48.0f;
        public float z;
        public float yOffsetM = -0.12f;
        public float yawRad;
        public float scale = 1.0f;
        public string seatingMode = "terrain";
    }

    [Serializable]
    public sealed class GhibliUtilityPoleNodeSpec
    {
        public string poleId = "";
        public float x;
        public float groundY = 52.0f;
        public float z;
        public float yOffsetM = -0.08f;
        public float yawRad;
        public float scale = 1.0f;
    }

    [Serializable]
    public sealed class GhibliUtilityPoleLineSpec
    {
        public string id = "";
        public string label = "";
        public float sagRatio = 0.036f;
        public float minSagM = 0.52f;
        public float maxSagM = 2.10f;
        public float wireRadiusM = 0.022f;
        public float[] socketsLocalXYZ = Array.Empty<float>();
        public GhibliUtilityPoleNodeSpec[] poles = Array.Empty<GhibliUtilityPoleNodeSpec>();
    }

    [Serializable]
    public sealed class GhibliDetailPlacementManifest
    {
        public string schemaVersion = "1.0.0";
        public string coordinateSystem = "three_right_handed_y_up";
        public string unityHandednessRule = "";
        public string kitBaseUrl = "/ghibli-kit";
        public string paletteAtlasFile = "KazuoOgaPaletteAtlas.png";
        public GhibliDetailQualityScaling qualityScaling = new GhibliDetailQualityScaling();
        public GhibliDetailClearanceRules clearanceRules = new GhibliDetailClearanceRules();
        public GhibliDetailAssetSpec[] assets = Array.Empty<GhibliDetailAssetSpec>();
        public GhibliBridgeDeckSpec[] bridgeDecks = Array.Empty<GhibliBridgeDeckSpec>();
        public GhibliRoadCorridorSpec[] roadCorridors = Array.Empty<GhibliRoadCorridorSpec>();
        public GhibliWaterAvoidCircleSpec[] waterAvoidCircles = Array.Empty<GhibliWaterAvoidCircleSpec>();
        public GhibliExclusionBoxSpec[] exclusionBoxes = Array.Empty<GhibliExclusionBoxSpec>();
        public GhibliBotanicalZoneSpec[] botanicalZones = Array.Empty<GhibliBotanicalZoneSpec>();
        public GhibliHeroPlacementSpec[] heroPlacements = Array.Empty<GhibliHeroPlacementSpec>();
        public GhibliUtilityPoleLineSpec[] utilityPoleLines = Array.Empty<GhibliUtilityPoleLineSpec>();
    }

    /// <summary>
    /// Cross-engine Studio Ghibli shared `.glb` botanical &amp; vernacular micro-detail runtime instancer for Unity 6 URP.
    /// Reads the exact same `ghibli_detail_placements.json` manifest as Three.js (`SharedGhibliDetailKit.ts`),
    /// flips handedness (`z_unity = -z_three`, `yaw_unity = -yaw_three`) for Unity left-handed `+Z = North`,
    /// partitions instances into static `160m x 160m` frustum-culled `Matrix4x4[]` batches + combined sagging
    /// catenary wire mesh at startup, and draws in `LateUpdate()` with strictly ZERO per-frame managed heap allocations.
    /// </summary>
    public sealed class SharedGhibliDetailDirector : MonoBehaviour
    {
        public const int AssetSlotCount = 8;
        public const int SlotPoppyCosmosTapestry = 0;
        public const int SlotDaylilyClump = 1;
        public const int SlotSunflowerCluster = 2;
        public const int SlotWeepingWillow = 3;
        public const int SlotSlenderCypress = 4;
        public const int SlotRiceSeedlingRow = 5;
        public const int SlotCountrysideUtilityPole = 6;
        public const int SlotFlowerPondIsletSteps = 7;

        private const int MaxMatricesPerBatch = 1023;
        private const float ChunkSizeM = 160.0f;

        private struct DetailMatrixBatch
        {
            public Matrix4x4[] Matrices;
            public int FullCount;
        }

        private sealed class DetailSpatialChunk
        {
            public Bounds BoundsWS;
            public Vector2 CenterXZ;
            public readonly DetailMatrixBatch[][] BatchesBySlot = new DetailMatrixBatch[AssetSlotCount][];
        }

        private sealed class ChunkSlotCollector
        {
            public float MinX;
            public float MaxX;
            public float MinZ;
            public float MaxZ;
            public float MinY = 9999f;
            public float MaxY = -9999f;
            public readonly List<Matrix4x4>[] MatricesBySlot = new List<Matrix4x4>[AssetSlotCount];

            public ChunkSlotCollector(float minX, float maxX, float minZ, float maxZ)
            {
                MinX = minX;
                MaxX = maxX;
                MinZ = minZ;
                MaxZ = maxZ;
                for (int i = 0; i < AssetSlotCount; i++)
                {
                    MatricesBySlot[i] = new List<Matrix4x4>(16);
                }
            }

            public int TotalCount
            {
                get
                {
                    int sum = 0;
                    for (int i = 0; i < AssetSlotCount; i++)
                    {
                        sum += MatricesBySlot[i].Count;
                    }
                    return sum;
                }
            }

            public void ExpandY(float y0, float y1)
            {
                if (y0 < MinY) MinY = y0;
                if (y1 > MaxY) MaxY = y1;
            }
        }

        private struct UnityPoleAnchor
        {
            public float ThreeX;
            public float UnityY;
            public float ThreeZ;
            public float ThreeYawRad;
            public float Scale;
        }

        [Header("Shared Placement Manifest & Optional GIS Height Inputs")]
        [SerializeField] private TextAsset placementsJsonAsset;
        [SerializeField] private TextAsset worldVectorsJsonAsset;
        [SerializeField] private TextAsset terrainCoreRawAsset;

        [Header("8 Shared glTF 2.0 (.glb) Prototypes & URP Materials")]
        [SerializeField] private Mesh poppyCosmosTapestryMesh;
        [SerializeField] private Material poppyCosmosTapestryMaterial;

        [SerializeField] private Mesh daylilyClumpMesh;
        [SerializeField] private Material daylilyClumpMaterial;

        [SerializeField] private Mesh sunflowerClusterMesh;
        [SerializeField] private Material sunflowerClusterMaterial;

        [SerializeField] private Mesh weepingWillowMesh;
        [SerializeField] private Material weepingWillowMaterial;

        [SerializeField] private Mesh slenderCypressMesh;
        [SerializeField] private Material slenderCypressMaterial;

        [SerializeField] private Mesh riceSeedlingRowMesh;
        [SerializeField] private Material riceSeedlingRowMaterial;

        [SerializeField] private Mesh countrysideUtilityPoleMesh;
        [SerializeField] private Material countrysideUtilityPoleMaterial;

        [SerializeField] private Mesh flowerPondIsletStepsMesh;
        [SerializeField] private Material flowerPondIsletStepsMaterial;

        [Header("Sagging Utility Pole Catenary Wires")]
        [SerializeField] private Material catenaryWireMaterial;

        private readonly Mesh[] _slotMeshes = new Mesh[AssetSlotCount];
        private readonly int[] _slotSubMeshCounts = new int[AssetSlotCount];
        private readonly Material[] _slotMaterials = new Material[AssetSlotCount];
        private readonly bool[] _slotIsBotanical = new bool[AssetSlotCount];
        private readonly bool[] _slotCastShadows = new bool[AssetSlotCount];
        private readonly float[] _slotBaseCullDistM = new float[AssetSlotCount];
        private readonly float[] _slotActiveCullDistSq = new float[AssetSlotCount];

        private readonly List<DetailSpatialChunk> _chunks = new List<DetailSpatialChunk>(32);
        private readonly List<UnityEngine.Object> _runtimeOwnedObjects = new List<UnityEngine.Object>(24);
        private readonly Plane[] _frustumPlanes = new Plane[6];

        private MaterialPropertyBlock _sharedPropertyBlock;
        private GameObject _catenaryWireObject;
        private Mesh _catenaryWireMesh;
        private Camera _cachedMainCamera;
        private GhibliDetailPlacementManifest _manifest;
        private float _botanicalQualityFraction = 1.0f;
        private int _qualityLevel = 2;
        private bool _isBuilt;

        public int TotalInstanceCount { get; private set; }
        public int BotanicalInstanceCount { get; private set; }
        public int WillowInstanceCount { get; private set; }
        public int CypressInstanceCount { get; private set; }
        public int UtilityPoleInstanceCount { get; private set; }
        public int PondIsletInstanceCount { get; private set; }
        public int CatenarySpanCount { get; private set; }
        public int ChunkCount => _chunks.Count;
        public Mesh CatenaryWireMesh => _catenaryWireMesh;

        public static void ConfigureSharedGlbMaterial(
            Material mat,
            Texture2D paletteAtlas,
            bool doubleSided = false)
        {
            if (mat == null) return;
            mat.enableInstancing = true;
            if (paletteAtlas != null)
            {
                if (mat.HasProperty("_BaseMap")) mat.SetTexture("_BaseMap", paletteAtlas);
                if (mat.HasProperty("_UseVertexColorAlbedo")) mat.SetFloat("_UseVertexColorAlbedo", 0.0f);
            }
            if (mat.HasProperty("_Roughness")) mat.SetFloat("_Roughness", 0.82f);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0.02f);
            if (mat.HasProperty("_BrushScale")) mat.SetFloat("_BrushScale", 0.50f);
            if (mat.HasProperty("_BrushStrength")) mat.SetFloat("_BrushStrength", 0.065f);
            if (doubleSided && mat.HasProperty("_CullMode")) mat.SetFloat("_CullMode", 0.0f);
        }

        public static void ConvertThreeToUnityPose(
            float xThree,
            float yThree,
            float zThree,
            float yawThreeRad,
            out Vector3 unityPosition,
            out Quaternion unityRotation)
        {
            float zUnity = -zThree;
            float yawUnityRad = -yawThreeRad;
            unityPosition = new Vector3(xThree, yThree, zUnity);
            unityRotation = Quaternion.Euler(0f, yawUnityRad * Mathf.Rad2Deg, 0f);
        }

        public static Vector3 EvaluateParabolicCatenaryPoint(Vector3 p0, Vector3 p1, float t, float sagM)
        {
            float u = Mathf.Clamp01(t);
            float sagDrop = 4.0f * Mathf.Max(0.0f, sagM) * u * (1.0f - u);
            return new Vector3(
                p0.x + (p1.x - p0.x) * u,
                p0.y + (p1.y - p0.y) * u - sagDrop,
                p0.z + (p1.z - p0.z) * u);
        }

        private void Start()
        {
            if (!_isBuilt)
            {
                BuildFromManifest();
            }
        }

        private void OnDestroy()
        {
            CleanupRuntimeObjects();
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
            GhibliDetailQualityScaling qs = _manifest != null && _manifest.qualityScaling != null
                ? _manifest.qualityScaling
                : new GhibliDetailQualityScaling();

            float distScale;
            if (_qualityLevel == 0)
            {
                _botanicalQualityFraction = Mathf.Clamp01(qs.fastScale);
                distScale = 0.58f;
            }
            else if (_qualityLevel == 1)
            {
                _botanicalQualityFraction = Mathf.Clamp01(qs.balancedScale);
                distScale = 0.82f;
            }
            else
            {
                _botanicalQualityFraction = Mathf.Clamp01(qs.highScale);
                distScale = 1.0f;
            }

            for (int s = 0; s < AssetSlotCount; s++)
            {
                float d = _slotBaseCullDistM[s] * (_slotIsBotanical[s] ? distScale : Mathf.Max(0.75f, distScale));
                _slotActiveCullDistSq[s] = d * d;
            }
        }

        public void BuildFromManifest(
            WorldHeightSampler heightSampler = null,
            TextAsset overridePlacementsJson = null)
        {
            CleanupRuntimeObjects();

            TotalInstanceCount = 0;
            BotanicalInstanceCount = 0;
            WillowInstanceCount = 0;
            CypressInstanceCount = 0;
            UtilityPoleInstanceCount = 0;
            PondIsletInstanceCount = 0;
            CatenarySpanCount = 0;

            TextAsset jsonSource = overridePlacementsJson != null
                ? overridePlacementsJson
                : (placementsJsonAsset != null ? placementsJsonAsset : Resources.Load<TextAsset>("ghibli_detail_placements"));
            if (jsonSource == null || string.IsNullOrEmpty(jsonSource.text))
            {
                return;
            }

            _manifest = JsonUtility.FromJson<GhibliDetailPlacementManifest>(jsonSource.text);
            if (_manifest == null)
            {
                return;
            }

            if (heightSampler == null && worldVectorsJsonAsset != null && terrainCoreRawAsset != null)
            {
                WorldVectorsManifest wv = JsonUtility.FromJson<WorldVectorsManifest>(worldVectorsJsonAsset.text);
                if (wv != null)
                {
                    heightSampler = new WorldHeightSampler(terrainCoreRawAsset.bytes, wv);
                }
            }

            EnsurePrototypesAndMaterials(_manifest);
            if (_sharedPropertyBlock == null)
            {
                _sharedPropertyBlock = new MaterialPropertyBlock();
            }

            const float worldW = 1440.0f;
            const float worldD = 1120.0f;
            const float halfW = worldW * 0.5f;
            const float halfD = worldD * 0.5f;
            int cols = Mathf.Max(1, Mathf.CeilToInt(worldW / ChunkSizeM));
            int rows = Mathf.Max(1, Mathf.CeilToInt(worldD / ChunkSizeM));

            ChunkSlotCollector[] grid = new ChunkSlotCollector[rows * cols];
            for (int r = 0; r < rows; r++)
            {
                float zMin = -halfD + r * ChunkSizeM;
                float zMax = Mathf.Min(halfD, zMin + ChunkSizeM);
                for (int c = 0; c < cols; c++)
                {
                    float xMin = -halfW + c * ChunkSizeM;
                    float xMax = Mathf.Min(halfW, xMin + ChunkSizeM);
                    grid[r * cols + c] = new ChunkSlotCollector(xMin, xMax, zMin, zMax);
                }
            }

            ChunkSlotCollector ResolveChunk(float ux, float uz)
            {
                int cx = Mathf.Clamp(Mathf.FloorToInt((ux + halfW) / ChunkSizeM), 0, cols - 1);
                int cz = Mathf.Clamp(Mathf.FloorToInt((uz + halfD) / ChunkSizeM), 0, rows - 1);
                return grid[cz * cols + cx];
            }

            bool hasSceneTerrainColliders = Physics.Raycast(new Vector3(-580f, 320f, -250f), Vector3.down, out _, 400f);

            float SampleGroundHeightUnity(float ux, float uz, float fallbackY)
            {
                if (heightSampler != null)
                {
                    return heightSampler.SampleTerrainHeight(ux, uz);
                }
                if (hasSceneTerrainColliders &&
                    Physics.Raycast(new Vector3(ux, 320.0f, uz), Vector3.down, out RaycastHit hit, 400.0f))
                {
                    return hit.point.y;
                }
                return fallbackY;
            }

            // 1. Deterministic Botanical Zone Expansion (Mulberry32 1:1 with SharedGhibliDetailKit.ts)
            if (_manifest.botanicalZones != null)
            {
                for (int zIdx = 0; zIdx < _manifest.botanicalZones.Length; zIdx++)
                {
                    GhibliBotanicalZoneSpec zone = _manifest.botanicalZones[zIdx];
                    if (zone == null) continue;
                    int slot = ResolveSlotIndex(zone.assetId);
                    if (slot < 0) continue;

                    float yEmbed = ResolveYEmbedOffset(_manifest, zone.assetId, -0.03f);
                    uint rngState = (uint)zone.seed;
                    int placed = 0;

                    if (zone.mode == "ring_cluster")
                    {
                        int maxAttempts = zone.targetCount * 12;
                        float rInSq = zone.innerRadiusM * zone.innerRadiusM;
                        float rSpanSq = Mathf.Max(0.01f, zone.outerRadiusM * zone.outerRadiusM - rInSq);
                        for (int attempt = 0; attempt < maxAttempts && placed < zone.targetCount; attempt++)
                        {
                            float u1 = NextMulberry32(ref rngState);
                            float u2 = NextMulberry32(ref rngState);
                            float uYaw = NextMulberry32(ref rngState);
                            float uScale = NextMulberry32(ref rngState);
                            float ang = u1 * Mathf.PI * 2.0f;
                            float rad = Mathf.Sqrt(rInSq + u2 * rSpanSq);
                            float pxThree = zone.centerX + Mathf.Cos(ang) * rad;
                            float pzThree = zone.centerZ + Mathf.Sin(ang) * rad;
                            if (!IsDryAndClearThreeXZ(pxThree, pzThree, _manifest, heightSampler, 0.25f)) continue;

                            float ux = pxThree;
                            float uz = -pzThree;
                            float uy = SampleGroundHeightUnity(ux, uz, zone.baseY) + yEmbed;
                            float sc = zone.scaleMin + uScale * (zone.scaleMax - zone.scaleMin);
                            AddInstanceToChunk(ResolveChunk(ux, uz), slot, pxThree, uy, pzThree, uYaw * Mathf.PI * 2.0f, sc, 1.8f);
                            placed++;
                            BotanicalInstanceCount++;
                        }
                    }
                    else if (zone.mode == "roadside_border" && zone.waypointsXZ != null && zone.waypointsXZ.Length >= 4)
                    {
                        float[] pts = zone.waypointsXZ;
                        int segCount = (pts.Length / 2) - 1;
                        float[] segLengths = new float[segCount];
                        float totalLen = 0f;
                        for (int s = 0; s < segCount; s++)
                        {
                            float dx = pts[(s + 1) * 2] - pts[s * 2];
                            float dz = pts[(s + 1) * 2 + 1] - pts[s * 2 + 1];
                            float len = Mathf.Sqrt(dx * dx + dz * dz);
                            segLengths[s] = len;
                            totalLen += len;
                        }
                        if (totalLen > 0.01f)
                        {
                            int maxAttempts = zone.targetCount * 12;
                            for (int attempt = 0; attempt < maxAttempts && placed < zone.targetCount; attempt++)
                            {
                                float distAlong = NextMulberry32(ref rngState) * totalLen;
                                float side = zone.bothSides ? (NextMulberry32(ref rngState) < 0.5f ? -1.0f : 1.0f) : 1.0f;
                                float lat = zone.lateralOffsetMinM + NextMulberry32(ref rngState) * (zone.lateralOffsetMaxM - zone.lateralOffsetMinM);
                                float uYaw = NextMulberry32(ref rngState);
                                float uScale = NextMulberry32(ref rngState);

                                float acc = 0f;
                                int segIdx = 0;
                                for (int s = 0; s < segCount; s++)
                                {
                                    if (distAlong <= acc + segLengths[s] || s == segCount - 1)
                                    {
                                        segIdx = s;
                                        break;
                                    }
                                    acc += segLengths[s];
                                }
                                float segLen = Mathf.Max(1e-4f, segLengths[segIdx]);
                                float t = Mathf.Clamp01((distAlong - acc) / segLen);
                                float ax = pts[segIdx * 2];
                                float az = pts[segIdx * 2 + 1];
                                float bx = pts[(segIdx + 1) * 2];
                                float bz = pts[(segIdx + 1) * 2 + 1];
                                float tx = (bx - ax) / segLen;
                                float tz = (bz - az) / segLen;
                                float nx = -tz * side;
                                float nz = tx * side;
                                float pxThree = ax + (bx - ax) * t + nx * lat;
                                float pzThree = az + (bz - az) * t + nz * lat;
                                if (!IsDryAndClearThreeXZ(pxThree, pzThree, _manifest, heightSampler, 0.25f)) continue;

                                float ux = pxThree;
                                float uz = -pzThree;
                                float uy = SampleGroundHeightUnity(ux, uz, zone.baseY) + yEmbed;
                                float sc = zone.scaleMin + uScale * (zone.scaleMax - zone.scaleMin);
                                AddInstanceToChunk(ResolveChunk(ux, uz), slot, pxThree, uy, pzThree, uYaw * Mathf.PI * 2.0f, sc, 1.8f);
                                placed++;
                                BotanicalInstanceCount++;
                            }
                        }
                    }
                    else if (zone.mode == "terrace_grid")
                    {
                        float cosY = Mathf.Cos(zone.yawRad);
                        float sinY = Mathf.Sin(zone.yawRad);
                        for (int r = 0; r < zone.gridRows; r++)
                        {
                            for (int col = 0; col < zone.gridCols; col++)
                            {
                                float jx = (NextMulberry32(ref rngState) - 0.5f) * 0.28f;
                                float jz = (NextMulberry32(ref rngState) - 0.5f) * 0.28f;
                                float uYaw = NextMulberry32(ref rngState);
                                float uScale = NextMulberry32(ref rngState);
                                float lx = (col - (zone.gridCols - 1) * 0.5f) * zone.colSpacingM + jx;
                                float lz = (r - (zone.gridRows - 1) * 0.5f) * zone.rowSpacingM + jz;
                                float pxThree = zone.centerX + lx * cosY + lz * sinY;
                                float pzThree = zone.centerZ - lx * sinY + lz * cosY;
                                if (!IsDryAndClearThreeXZ(pxThree, pzThree, _manifest, heightSampler, 0.25f)) continue;

                                float ux = pxThree;
                                float uz = -pzThree;
                                float uy = SampleGroundHeightUnity(ux, uz, zone.baseY) + yEmbed;
                                float sc = zone.scaleMin + uScale * (zone.scaleMax - zone.scaleMin);
                                AddInstanceToChunk(
                                    ResolveChunk(ux, uz),
                                    slot,
                                    pxThree,
                                    uy,
                                    pzThree,
                                    zone.yawRad + (uYaw - 0.5f) * 0.22f,
                                    sc,
                                    1.2f);
                                placed++;
                                BotanicalInstanceCount++;
                            }
                        }
                    }
                }
            }

            // 2. Curated Hero Placements (18 Weeping Willows, 28 Slender Cypresses, 12 Flower Islets & Waterfront Steps)
            if (_manifest.heroPlacements != null)
            {
                for (int hIdx = 0; hIdx < _manifest.heroPlacements.Length; hIdx++)
                {
                    GhibliHeroPlacementSpec h = _manifest.heroPlacements[hIdx];
                    if (h == null) continue;
                    int slot = ResolveSlotIndex(h.assetId);
                    if (slot < 0) continue;

                    float ux = h.x;
                    float uz = -h.z;
                    float baseY = h.groundY;
                    if (h.seatingMode != "water_surface")
                    {
                        baseY = SampleGroundHeightUnity(ux, uz, h.groundY);
                    }
                    else if (heightSampler != null)
                    {
                        baseY = heightSampler.SampleWaterSurfaceY(ux, uz);
                    }

                    float uy = baseY + h.yOffsetM;
                    float verticalExtent = (slot == SlotSlenderCypress) ? 13.5f : (slot == SlotWeepingWillow ? 9.5f : 2.5f);
                    AddInstanceToChunk(ResolveChunk(ux, uz), slot, h.x, uy, h.z, h.yawRad, h.scale, verticalExtent);

                    if (slot == SlotWeepingWillow) WillowInstanceCount++;
                    else if (slot == SlotSlenderCypress) CypressInstanceCount++;
                    else if (slot == SlotFlowerPondIsletSteps) PondIsletInstanceCount++;
                }
            }

            // 3. Countryside Utility Pole Corridors (14 Poles + Combined Sagging Catenary Wire Mesh)
            GhibliMeshBuilder wireBuilder = new GhibliMeshBuilder();
            Color32 wireCol = GhibliMeshBuilder.Hex("#2e363d");

            if (_manifest.utilityPoleLines != null)
            {
                for (int lIdx = 0; lIdx < _manifest.utilityPoleLines.Length; lIdx++)
                {
                    GhibliUtilityPoleLineSpec line = _manifest.utilityPoleLines[lIdx];
                    if (line == null || line.poles == null || line.poles.Length == 0) continue;

                    UnityPoleAnchor[] anchors = new UnityPoleAnchor[line.poles.Length];
                    for (int pIdx = 0; pIdx < line.poles.Length; pIdx++)
                    {
                        GhibliUtilityPoleNodeSpec pole = line.poles[pIdx];
                        float ux = pole.x;
                        float uz = -pole.z;
                        float uy = SampleGroundHeightUnity(ux, uz, pole.groundY) + pole.yOffsetM;
                        AddInstanceToChunk(
                            ResolveChunk(ux, uz),
                            SlotCountrysideUtilityPole,
                            pole.x,
                            uy,
                            pole.z,
                            pole.yawRad,
                            pole.scale,
                            8.6f);
                        UtilityPoleInstanceCount++;

                        anchors[pIdx] = new UnityPoleAnchor
                        {
                            ThreeX = pole.x,
                            UnityY = uy,
                            ThreeZ = pole.z,
                            ThreeYawRad = pole.yawRad,
                            Scale = pole.scale
                        };
                    }

                    float[] sockets = (line.socketsLocalXYZ != null && line.socketsLocalXYZ.Length >= 3)
                        ? line.socketsLocalXYZ
                        : new[] { -0.72f, 7.32f, 0.0f, 0.72f, 7.32f, 0.0f, 0.0f, 6.52f, 0.14f };
                    int socketCount = sockets.Length / 3;

                    for (int pIdx = 0; pIdx < anchors.Length - 1; pIdx++)
                    {
                        UnityPoleAnchor a = anchors[pIdx];
                        UnityPoleAnchor b = anchors[pIdx + 1];
                        float cosA = Mathf.Cos(a.ThreeYawRad);
                        float sinA = Mathf.Sin(a.ThreeYawRad);
                        float cosB = Mathf.Cos(b.ThreeYawRad);
                        float sinB = Mathf.Sin(b.ThreeYawRad);

                        for (int s = 0; s < socketCount; s++)
                        {
                            float sx = sockets[s * 3];
                            float sy = sockets[s * 3 + 1];
                            float sz = sockets[s * 3 + 2];

                            // Exact reflection of Three.js world socket coordinates (`z_unity = -z_three`)
                            float p0ThreeX = a.ThreeX + (sx * cosA + sz * sinA) * a.Scale;
                            float p0Y = a.UnityY + sy * a.Scale;
                            float p0ThreeZ = a.ThreeZ + (-sx * sinA + sz * cosA) * a.Scale;

                            float p1ThreeX = b.ThreeX + (sx * cosB + sz * sinB) * b.Scale;
                            float p1Y = b.UnityY + sy * b.Scale;
                            float p1ThreeZ = b.ThreeZ + (-sx * sinB + sz * cosB) * b.Scale;

                            Vector3 uP0 = new Vector3(p0ThreeX, p0Y, -p0ThreeZ);
                            Vector3 uP1 = new Vector3(p1ThreeX, p1Y, -p1ThreeZ);
                            float spanLen = Vector3.Distance(uP0, uP1);
                            float sagM = Mathf.Clamp(spanLen * line.sagRatio + (s == 2 ? 0.08f : 0f), line.minSagM, line.maxSagM);

                            AppendCatenaryWireTube(wireBuilder, uP0, uP1, sagM, Mathf.Max(0.016f, line.wireRadiusM), wireCol);
                            CatenarySpanCount++;
                        }
                    }
                }
            }

            if (wireBuilder.VertexCount > 0)
            {
                _catenaryWireMesh = wireBuilder.ToMesh("SharedGhibliCatenaryWires_Mesh");
                _runtimeOwnedObjects.Add(_catenaryWireMesh);

                _catenaryWireObject = new GameObject("SharedGhibliCatenaryWires");
                _catenaryWireObject.transform.SetParent(transform, worldPositionStays: false);
                MeshFilter mf = _catenaryWireObject.AddComponent<MeshFilter>();
                mf.sharedMesh = _catenaryWireMesh;
                MeshRenderer mr = _catenaryWireObject.AddComponent<MeshRenderer>();
                mr.sharedMaterial = catenaryWireMaterial;
                mr.shadowCastingMode = ShadowCastingMode.Off;
                mr.receiveShadows = false;
                mr.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
            }

            // 4. Freeze Static 160m x 160m Frustum-Culled Matrix4x4[] Batches
            for (int i = 0; i < grid.Length; i++)
            {
                ChunkSlotCollector cell = grid[i];
                int cellTotal = cell.TotalCount;
                if (cellTotal == 0) continue;

                DetailSpatialChunk chunk = new DetailSpatialChunk
                {
                    CenterXZ = new Vector2((cell.MinX + cell.MaxX) * 0.5f, (cell.MinZ + cell.MaxZ) * 0.5f)
                };
                float minY = cell.MinY < cell.MaxY ? cell.MinY : 30.0f;
                float maxY = cell.MaxY > cell.MinY ? cell.MaxY : 120.0f;
                Vector3 center = new Vector3(chunk.CenterXZ.x, (minY + maxY) * 0.5f, chunk.CenterXZ.y);
                Vector3 size = new Vector3(
                    (cell.MaxX - cell.MinX) + 14.0f,
                    (maxY - minY) + 12.0f,
                    (cell.MaxZ - cell.MinZ) + 14.0f);
                chunk.BoundsWS = new Bounds(center, size);

                for (int s = 0; s < AssetSlotCount; s++)
                {
                    List<Matrix4x4> list = cell.MatricesBySlot[s];
                    if (list.Count == 0)
                    {
                        chunk.BatchesBySlot[s] = Array.Empty<DetailMatrixBatch>();
                        continue;
                    }

                    int batchCount = (list.Count + MaxMatricesPerBatch - 1) / MaxMatricesPerBatch;
                    DetailMatrixBatch[] batches = new DetailMatrixBatch[batchCount];
                    for (int b = 0; b < batchCount; b++)
                    {
                        int start = b * MaxMatricesPerBatch;
                        int count = Mathf.Min(MaxMatricesPerBatch, list.Count - start);
                        Matrix4x4[] arr = new Matrix4x4[count];
                        list.CopyTo(start, arr, 0, count);
                        batches[b] = new DetailMatrixBatch
                        {
                            Matrices = arr,
                            FullCount = count
                        };
                    }
                    chunk.BatchesBySlot[s] = batches;
                }

                _chunks.Add(chunk);
                TotalInstanceCount += cellTotal;
            }

            SetQualityLevel(_qualityLevel);
            _isBuilt = true;
        }

        private void LateUpdate()
        {
            if (!_isBuilt || _chunks.Count == 0)
            {
                return;
            }

            Camera cam = _cachedMainCamera;
            if (cam == null || !cam.isActiveAndEnabled)
            {
                cam = Camera.main;
                _cachedMainCamera = cam;
                if (cam == null) return;
            }

            GeometryUtility.CalculateFrustumPlanes(cam, _frustumPlanes);
            Vector3 camPos = cam.transform.position;
            bool allowTreeShadows = _qualityLevel > 0;
            bool allowBotanicalShadows = _qualityLevel >= 2;

            for (int c = 0; c < _chunks.Count; c++)
            {
                DetailSpatialChunk chunk = _chunks[c];
                if (!GeometryUtility.TestPlanesAABB(_frustumPlanes, chunk.BoundsWS))
                {
                    continue;
                }

                float dx = camPos.x - chunk.CenterXZ.x;
                float dz = camPos.z - chunk.CenterXZ.y;
                float horizDistSq = dx * dx + dz * dz;

                for (int s = 0; s < AssetSlotCount; s++)
                {
                    if (horizDistSq > _slotActiveCullDistSq[s])
                    {
                        continue;
                    }

                    DetailMatrixBatch[] batches = chunk.BatchesBySlot[s];
                    if (batches.Length == 0)
                    {
                        continue;
                    }

                    Mesh mesh = _slotMeshes[s];
                    Material mat = _slotMaterials[s];
                    if (mesh == null || mat == null)
                    {
                        continue;
                    }

                    bool isBotanical = _slotIsBotanical[s];
                    ShadowCastingMode shadowMode = ShadowCastingMode.Off;
                    if (_slotCastShadows[s])
                    {
                        if (isBotanical && allowBotanicalShadows && horizDistSq < 180.0f * 180.0f)
                        {
                            shadowMode = ShadowCastingMode.On;
                        }
                        else if (!isBotanical && allowTreeShadows && horizDistSq < 280.0f * 280.0f)
                        {
                            shadowMode = ShadowCastingMode.On;
                        }
                    }

                    int subMeshes = _slotSubMeshCounts[s];
                    for (int b = 0; b < batches.Length; b++)
                    {
                        DetailMatrixBatch batch = batches[b];
                        int drawCount = isBotanical
                            ? Mathf.Clamp(Mathf.RoundToInt(batch.FullCount * _botanicalQualityFraction), 1, batch.FullCount)
                            : batch.FullCount;
                        if (drawCount <= 0) continue;

                        for (int sub = 0; sub < subMeshes; sub++)
                        {
                            Graphics.DrawMeshInstanced(
                                mesh,
                                sub,
                                mat,
                                batch.Matrices,
                                drawCount,
                                _sharedPropertyBlock,
                                shadowMode,
                                true);
                        }
                    }
                }
            }
        }

        private static void AddInstanceToChunk(
            ChunkSlotCollector chunk,
            int slot,
            float xThree,
            float yUnity,
            float zThree,
            float yawThreeRad,
            float scale,
            float approxHeightM)
        {
            ConvertThreeToUnityPose(xThree, yUnity, zThree, yawThreeRad, out Vector3 posU, out Quaternion rotU);
            chunk.MatricesBySlot[slot].Add(Matrix4x4.TRS(posU, rotU, new Vector3(scale, scale, scale)));
            chunk.ExpandY(yUnity - 2.5f, yUnity + approxHeightM * scale);
        }

        private static void AppendCatenaryWireTube(
            GhibliMeshBuilder builder,
            Vector3 p0,
            Vector3 p1,
            float sagM,
            float radiusM,
            Color32 color)
        {
            const int segments = 10;
            Vector3 spanDir = (p1 - p0);
            float len = spanDir.magnitude;
            if (len < 0.05f) return;
            Vector3 fwd = spanDir / len;
            Vector3 side = Vector3.Cross(Vector3.up, fwd);
            if (side.sqrMagnitude < 1e-4f) side = Vector3.right;
            side.Normalize();

            Vector3 prev = p0;
            for (int i = 1; i <= segments; i++)
            {
                float t = i / (float)segments;
                Vector3 next = EvaluateParabolicCatenaryPoint(p0, p1, t, sagM);
                Vector3 segTang = (next - prev).normalized;
                Vector3 upPerp = Vector3.Cross(segTang, side).normalized;

                Vector3 sOff = side * radiusM;
                Vector3 uOff = upPerp * radiusM;

                // 4-sided low-poly diamond wire prism per catenary segment
                builder.AddQuad(prev - sOff, next - sOff, next + uOff, prev + uOff, color, -side + upPerp);
                builder.AddQuad(prev + uOff, next + uOff, next + sOff, prev + sOff, color, side + upPerp);
                builder.AddQuad(prev + sOff, next + sOff, next - uOff, prev - uOff, color, side - upPerp);
                builder.AddQuad(prev - uOff, next - uOff, next - sOff, prev - sOff, color, -side - upPerp);

                prev = next;
            }
        }

        private static float NextMulberry32(ref uint state)
        {
            state += 0x6D2B79F5u;
            uint t = (state ^ (state >> 15)) * (1u | state);
            t = (t + (t ^ (t >> 7)) * (61u | t)) ^ t;
            return (t ^ (t >> 14)) / 4294967296.0f;
        }

        private static float DistanceToPolylineXZ(float px, float pz, float[] flatPts)
        {
            if (flatPts == null || flatPts.Length < 4) return float.MaxValue;
            float bestD2 = float.MaxValue;
            for (int i = 0; i + 3 < flatPts.Length; i += 2)
            {
                float ax = flatPts[i];
                float az = flatPts[i + 1];
                float bx = flatPts[i + 2];
                float bz = flatPts[i + 3];
                float vx = bx - ax;
                float vz = bz - az;
                float l2 = vx * vx + vz * vz;
                float t = l2 > 1e-6f ? Mathf.Clamp01(((px - ax) * vx + (pz - az) * vz) / l2) : 0f;
                float dx = px - (ax + vx * t);
                float dz = pz - (az + vz * t);
                float d2 = dx * dx + dz * dz;
                if (d2 < bestD2) bestD2 = d2;
            }
            return Mathf.Sqrt(bestD2);
        }

        private static bool IsDryAndClearThreeXZ(
            float px,
            float pz,
            GhibliDetailPlacementManifest manifest,
            WorldHeightSampler heightSampler,
            float extraClearM)
        {
            if (Mathf.Abs(px) > 696.0f || Mathf.Abs(pz) > 540.0f) return false;

            if (manifest.bridgeDecks != null)
            {
                for (int i = 0; i < manifest.bridgeDecks.Length; i++)
                {
                    GhibliBridgeDeckSpec d = manifest.bridgeDecks[i];
                    if (d == null) continue;
                    float vx = d.bx - d.ax;
                    float vz = d.bz - d.az;
                    float l2 = vx * vx + vz * vz;
                    float t = l2 > 1e-6f ? Mathf.Clamp01(((px - d.ax) * vx + (pz - d.az) * vz) / l2) : 0f;
                    float dx = px - (d.ax + vx * t);
                    float dz = pz - (d.az + vz * t);
                    float clearR = d.halfClearanceM + extraClearM;
                    if (dx * dx + dz * dz < clearR * clearR) return false;
                }
            }

            if (manifest.exclusionBoxes != null)
            {
                for (int i = 0; i < manifest.exclusionBoxes.Length; i++)
                {
                    GhibliExclusionBoxSpec b = manifest.exclusionBoxes[i];
                    if (b == null) continue;
                    float dx = px - b.x;
                    float dz = pz - b.z;
                    float c = Mathf.Cos(b.yawRad);
                    float s = Mathf.Sin(b.yawRad);
                    float lx = Mathf.Abs(dx * c - dz * s);
                    float lz = Mathf.Abs(dx * s + dz * c);
                    if (lx <= b.halfWidthM + extraClearM && lz <= b.halfDepthM + extraClearM) return false;
                }
            }

            if (manifest.roadCorridors != null)
            {
                for (int i = 0; i < manifest.roadCorridors.Length; i++)
                {
                    GhibliRoadCorridorSpec rc = manifest.roadCorridors[i];
                    if (rc == null) continue;
                    if (DistanceToPolylineXZ(px, pz, rc.pointsXZ) < rc.minClearanceM + extraClearM) return false;
                }
            }

            if (manifest.waterAvoidCircles != null)
            {
                for (int i = 0; i < manifest.waterAvoidCircles.Length; i++)
                {
                    GhibliWaterAvoidCircleSpec wc = manifest.waterAvoidCircles[i];
                    if (wc == null) continue;
                    float dx = px - wc.x;
                    float dz = pz - wc.z;
                    if (dx * dx + dz * dz < wc.radiusM * wc.radiusM) return false;
                }
            }

            if (heightSampler != null)
            {
                float ux = px;
                float uz = -pz;
                float gy = heightSampler.SampleTerrainHeight(ux, uz);
                float wy = heightSampler.SampleWaterSurfaceY(ux, uz);
                if (gy < wy + 0.35f) return false;
            }

            return true;
        }

        private static int ResolveSlotIndex(string assetId)
        {
            switch (assetId)
            {
                case "ghibli_poppy_cosmos_tapestry": return SlotPoppyCosmosTapestry;
                case "ghibli_daylily_clump": return SlotDaylilyClump;
                case "ghibli_sunflower_cluster": return SlotSunflowerCluster;
                case "ghibli_weeping_willow": return SlotWeepingWillow;
                case "ghibli_slender_cypress": return SlotSlenderCypress;
                case "ghibli_rice_seedling_row": return SlotRiceSeedlingRow;
                case "ghibli_countryside_utility_pole": return SlotCountrysideUtilityPole;
                case "ghibli_flower_pond_islet_and_steps": return SlotFlowerPondIsletSteps;
                default: return -1;
            }
        }

        private static float ResolveYEmbedOffset(GhibliDetailPlacementManifest manifest, string assetId, float fallback)
        {
            if (manifest.assets != null)
            {
                for (int i = 0; i < manifest.assets.Length; i++)
                {
                    GhibliDetailAssetSpec a = manifest.assets[i];
                    if (a != null && a.id == assetId) return a.yEmbedOffsetM;
                }
            }
            return fallback;
        }

        private void EnsurePrototypesAndMaterials(GhibliDetailPlacementManifest manifest)
        {
            Shader gouacheShader = Shader.Find("FreeGuy/GhibliGouacheLit");
            if (gouacheShader == null)
            {
                gouacheShader = Shader.Find("Universal Render Pipeline/Lit");
            }
            if (gouacheShader == null)
            {
                gouacheShader = Shader.Find("Standard");
            }

            _slotMeshes[SlotPoppyCosmosTapestry] = poppyCosmosTapestryMesh != null ? poppyCosmosTapestryMesh : CreateFallbackPrototypeMesh(SlotPoppyCosmosTapestry);
            _slotMeshes[SlotDaylilyClump] = daylilyClumpMesh != null ? daylilyClumpMesh : CreateFallbackPrototypeMesh(SlotDaylilyClump);
            _slotMeshes[SlotSunflowerCluster] = sunflowerClusterMesh != null ? sunflowerClusterMesh : CreateFallbackPrototypeMesh(SlotSunflowerCluster);
            _slotMeshes[SlotWeepingWillow] = weepingWillowMesh != null ? weepingWillowMesh : CreateFallbackPrototypeMesh(SlotWeepingWillow);
            _slotMeshes[SlotSlenderCypress] = slenderCypressMesh != null ? slenderCypressMesh : CreateFallbackPrototypeMesh(SlotSlenderCypress);
            _slotMeshes[SlotRiceSeedlingRow] = riceSeedlingRowMesh != null ? riceSeedlingRowMesh : CreateFallbackPrototypeMesh(SlotRiceSeedlingRow);
            _slotMeshes[SlotCountrysideUtilityPole] = countrysideUtilityPoleMesh != null ? countrysideUtilityPoleMesh : CreateFallbackPrototypeMesh(SlotCountrysideUtilityPole);
            _slotMeshes[SlotFlowerPondIsletSteps] = flowerPondIsletStepsMesh != null ? flowerPondIsletStepsMesh : CreateFallbackPrototypeMesh(SlotFlowerPondIsletSteps);

            Material[] serializedMats =
            {
                poppyCosmosTapestryMaterial,
                daylilyClumpMaterial,
                sunflowerClusterMaterial,
                weepingWillowMaterial,
                slenderCypressMaterial,
                riceSeedlingRowMaterial,
                countrysideUtilityPoleMaterial,
                flowerPondIsletStepsMaterial
            };
            bool[] usedFallbackMesh =
            {
                poppyCosmosTapestryMesh == null,
                daylilyClumpMesh == null,
                sunflowerClusterMesh == null,
                weepingWillowMesh == null,
                slenderCypressMesh == null,
                riceSeedlingRowMesh == null,
                countrysideUtilityPoleMesh == null,
                flowerPondIsletStepsMesh == null
            };

            for (int s = 0; s < AssetSlotCount; s++)
            {
                _slotSubMeshCounts[s] = _slotMeshes[s] != null ? Mathf.Max(1, _slotMeshes[s].subMeshCount) : 1;
                Material m = serializedMats[s];
                if (m == null && gouacheShader != null)
                {
                    m = new Material(gouacheShader)
                    {
                        name = $"Runtime_SharedGhibliDetailSlot_{s}",
                        enableInstancing = true
                    };
                    if (m.HasProperty("_UseVertexColorAlbedo"))
                    {
                        m.SetFloat("_UseVertexColorAlbedo", usedFallbackMesh[s] ? 1.0f : 0.0f);
                    }
                    if (m.HasProperty("_Roughness")) m.SetFloat("_Roughness", 0.82f);
                    if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0.02f);
                    _runtimeOwnedObjects.Add(m);
                }
                else if (m != null)
                {
                    m.enableInstancing = true;
                }
                _slotMaterials[s] = m;
            }

            if (catenaryWireMaterial == null && gouacheShader != null)
            {
                catenaryWireMaterial = new Material(gouacheShader)
                {
                    name = "Runtime_SharedGhibliCatenaryWireMat",
                    enableInstancing = false
                };
                if (catenaryWireMaterial.HasProperty("_UseVertexColorAlbedo"))
                {
                    catenaryWireMaterial.SetFloat("_UseVertexColorAlbedo", 1.0f);
                }
                if (catenaryWireMaterial.HasProperty("_Roughness")) catenaryWireMaterial.SetFloat("_Roughness", 0.84f);
                if (catenaryWireMaterial.HasProperty("_Metallic")) catenaryWireMaterial.SetFloat("_Metallic", 0.03f);
                _runtimeOwnedObjects.Add(catenaryWireMaterial);
            }

            // Defaults matching manifest
            _slotIsBotanical[SlotPoppyCosmosTapestry] = true;
            _slotIsBotanical[SlotDaylilyClump] = true;
            _slotIsBotanical[SlotSunflowerCluster] = true;
            _slotIsBotanical[SlotWeepingWillow] = false;
            _slotIsBotanical[SlotSlenderCypress] = false;
            _slotIsBotanical[SlotRiceSeedlingRow] = true;
            _slotIsBotanical[SlotCountrysideUtilityPole] = false;
            _slotIsBotanical[SlotFlowerPondIsletSteps] = false;

            _slotCastShadows[SlotPoppyCosmosTapestry] = false;
            _slotCastShadows[SlotDaylilyClump] = false;
            _slotCastShadows[SlotSunflowerCluster] = true;
            _slotCastShadows[SlotWeepingWillow] = true;
            _slotCastShadows[SlotSlenderCypress] = true;
            _slotCastShadows[SlotRiceSeedlingRow] = false;
            _slotCastShadows[SlotCountrysideUtilityPole] = true;
            _slotCastShadows[SlotFlowerPondIsletSteps] = true;

            _slotBaseCullDistM[SlotPoppyCosmosTapestry] = 360.0f;
            _slotBaseCullDistM[SlotDaylilyClump] = 340.0f;
            _slotBaseCullDistM[SlotSunflowerCluster] = 420.0f;
            _slotBaseCullDistM[SlotWeepingWillow] = 1450.0f;
            _slotBaseCullDistM[SlotSlenderCypress] = 1550.0f;
            _slotBaseCullDistM[SlotRiceSeedlingRow] = 360.0f;
            _slotBaseCullDistM[SlotCountrysideUtilityPole] = 1150.0f;
            _slotBaseCullDistM[SlotFlowerPondIsletSteps] = 820.0f;

            if (manifest.assets != null)
            {
                for (int i = 0; i < manifest.assets.Length; i++)
                {
                    GhibliDetailAssetSpec spec = manifest.assets[i];
                    if (spec == null) continue;
                    int slot = ResolveSlotIndex(spec.id);
                    if (slot < 0) continue;
                    _slotIsBotanical[slot] = spec.category == "botanical";
                    _slotCastShadows[slot] = spec.castShadow;
                    if (spec.cullDistanceM > 10.0f)
                    {
                        _slotBaseCullDistM[slot] = spec.cullDistanceM;
                    }
                }
            }
        }

        private Mesh CreateFallbackPrototypeMesh(int slot)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            switch (slot)
            {
                case SlotPoppyCosmosTapestry:
                    b.AddCylinderY(new Vector3(0f, -0.05f, 0f), 0.22f, 0.72f, 0.64f, 7, GhibliMeshBuilder.Hex("#5aa43c"));
                    b.AddCylinderY(new Vector3(-0.22f, 0.16f, 0.14f), 0.18f, 0.14f, 0.18f, 6, GhibliMeshBuilder.Hex("#e64536"));
                    b.AddCylinderY(new Vector3(0.24f, 0.18f, -0.12f), 0.16f, 0.12f, 0.16f, 6, GhibliMeshBuilder.Hex("#f2889b"));
                    b.AddCylinderY(new Vector3(0.02f, 0.20f, 0.22f), 0.24f, 0.10f, 0.04f, 6, GhibliMeshBuilder.Hex("#8974c9"));
                    break;
                case SlotDaylilyClump:
                    b.AddCylinderY(new Vector3(0f, -0.05f, 0f), 0.34f, 0.38f, 0.28f, 7, GhibliMeshBuilder.Hex("#4d9939"));
                    b.AddCylinderY(new Vector3(0.10f, 0.28f, 0.08f), 0.28f, 0.08f, 0.14f, 6, GhibliMeshBuilder.Hex("#f08a2b"));
                    b.AddCylinderY(new Vector3(-0.12f, 0.26f, -0.06f), 0.26f, 0.08f, 0.13f, 6, GhibliMeshBuilder.Hex("#f5b83d"));
                    break;
                case SlotSunflowerCluster:
                    b.AddCylinderY(new Vector3(0f, -0.15f, 0f), 1.65f, 0.08f, 0.05f, 6, GhibliMeshBuilder.Hex("#3d8540"));
                    b.AddCylinderY(new Vector3(0f, 1.46f, 0.04f), 0.14f, 0.24f, 0.24f, 8, GhibliMeshBuilder.Hex("#f6c93e"));
                    break;
                case SlotWeepingWillow:
                    b.AddCylinderY(new Vector3(0f, -2.5f, 0f), 6.8f, 0.44f, 0.22f, 8, GhibliMeshBuilder.Hex("#5e412c"));
                    b.AddCylinderY(new Vector3(0f, 1.6f, 0f), 4.6f, 2.75f, 1.85f, 9, GhibliMeshBuilder.Hex("#a6cf52"));
                    break;
                case SlotSlenderCypress:
                    b.AddCylinderY(new Vector3(0f, -2.0f, 0f), 4.2f, 0.32f, 0.18f, 7, GhibliMeshBuilder.Hex("#5e412c"));
                    b.AddCylinderY(new Vector3(0f, 1.8f, 0f), 8.8f, 1.35f, 0.12f, 8, GhibliMeshBuilder.Hex("#2e784a"));
                    break;
                case SlotRiceSeedlingRow:
                    for (int i = 0; i < 6; i++)
                    {
                        b.AddCylinderY(new Vector3((i - 2.5f) * 0.22f, -0.04f, 0f), 0.38f, 0.06f, 0.10f, 5, GhibliMeshBuilder.Hex("#6ec244"));
                    }
                    break;
                case SlotCountrysideUtilityPole:
                    b.AddCylinderY(new Vector3(0f, -2.5f, 0f), 10.3f, 0.15f, 0.10f, 8, GhibliMeshBuilder.Hex("#5e412c"));
                    b.AddBox(new Vector3(0f, 7.24f, 0f), new Vector3(1.65f, 0.10f, 0.12f), GhibliMeshBuilder.Hex("#8c6844"));
                    break;
                default:
                    b.AddCylinderY(new Vector3(0f, -2.0f, 0f), 2.25f, 1.35f, 1.10f, 8, GhibliMeshBuilder.Hex("#8e938d"));
                    b.AddCylinderY(new Vector3(0f, 0.22f, 0f), 0.26f, 1.02f, 0.85f, 8, GhibliMeshBuilder.Hex("#6eb846"));
                    break;
            }

            Mesh m = b.ToMesh($"Fallback_SharedGhibliDetailSlot_{slot}");
            _runtimeOwnedObjects.Add(m);
            return m;
        }

        private void CleanupRuntimeObjects()
        {
            _chunks.Clear();
            if (_catenaryWireObject != null)
            {
                DestroySafe(_catenaryWireObject);
                _catenaryWireObject = null;
            }
            _catenaryWireMesh = null;

            for (int i = 0; i < _runtimeOwnedObjects.Count; i++)
            {
                DestroySafe(_runtimeOwnedObjects[i]);
            }
            _runtimeOwnedObjects.Clear();
            _isBuilt = false;
        }

        private static void DestroySafe(UnityEngine.Object obj)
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
    }
}
