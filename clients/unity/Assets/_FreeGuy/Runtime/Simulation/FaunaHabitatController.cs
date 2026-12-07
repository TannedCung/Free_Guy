using System.Collections.Generic;
using FreeGuy.World;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.Simulation
{
    /// <summary>
    /// Renders and animates all Na Hang ecological fauna habitats synced from world_vectors.json
    /// and FastAPI v2 WorldSyncFramePayload.ecological_zones, plus supplemental Ghibli micro-ecology:
    /// - Articulated 4-limb terrestrial quadrupeds (WaterBuffalo adult &amp; calf, SpottedDeer, HighlandHorse,
    ///   MountainGoat, BacHaDog, TonkinMonkey) with LegFL/LegFR/LegBL/LegBR gait, NeckHead grazing dip &amp; Tail swish
    /// - Mother-calf Trâu–Nghé herding pairs + symbiotic white Cattle Egret perched on adult buffalo backs
    /// - Articulated Sông Gâm wading white egrets with periodic 4-phase S-neck coil, fish-spear strike &amp; swallow
    /// - Swept-wing river swallows, jewel kingfishers &amp; thermal-soaring egrets
    /// - Paired Papilio paris emerald swallowtail butterflies &amp; 2 golden Lissajous honeybee swarms (24 bees)
    /// - V-formation reservoir waterfowl &amp; shallow-cove golden carp schools
    /// Strictly 0 B per-frame managed heap allocations in Update() / StepSimulation().
    /// </summary>
    public sealed class FaunaHabitatController : MonoBehaviour
    {
        private enum FaunaBehaviorKind : byte
        {
            GrazingTerrestrial = 0,
            SoaringAerial = 1,
            WadingShoreline = 2,
            SwimmingWaterfowl = 3,
            AquaticFishSchool = 4,
            FlutteringButterfly = 5,
            BuzzingHoneybee = 6
        }

        private enum TerrestrialSpeciesId : byte
        {
            WaterBuffaloAdult = 0,
            WaterBuffaloCalf = 1,
            SpottedDeerDoe = 2,
            SpottedDeerStag = 3,
            HorseChestnut = 4,
            HorseWhiteNguaBach = 5,
            MountainGoat = 6,
            BacHaDog = 7,
            TonkinMonkey = 8
        }

        private struct QuadrupedRigSpec
        {
            public Mesh BodyMesh;
            public Mesh NeckHeadMesh;
            public Mesh FrontLegMesh;
            public Mesh BackLegMesh;
            public Mesh TailMesh;
            public Vector3 NeckPivot;
            public Vector3 TailPivot;
            public Vector3 EgretPerchOffset;
            public float LegX;
            public float FrontLegZ;
            public float BackLegZ;
            public float LegPivotY;
            public float StrideLengthM;
            public float SwingAmpDeg;
            public float GrazeNeckPitchDeg;
        }

        private struct FaunaMemberState
        {
            public Transform Root;
            public Transform LeftWing;
            public Transform RightWing;
            public Transform LegFL;
            public Transform LegFR;
            public Transform LegBL;
            public Transform LegBR;
            public Transform NeckHead;
            public Transform UpperHeadBeak;
            public Transform Tail;
            public Transform PerchedBird;
            public Transform PerchedBirdNeck;
            public Transform PerchedWingL;
            public Transform PerchedWingR;
            public Transform PreyMinnow;
            public Transform WadingRipple;
            public Transform StrikeRipple;
            public AaaGlbClipPlayer ClipPlayer;

            public Vector3 AnchorXZ;
            public float OrbitPhase;
            public float WalkPhase;
            public float GaitBlend;
            public float RadiusScale;
            public float SpeedScale;
            public float PhaseSeed;
            public float StrideLengthM;
            public float SwingAmpDeg;
            public float GrazeNeckPitchDeg;
            public float SmoothedYawRad;
            public float SmoothedPitchDeg;
            public float SmoothedRollDeg;
            public float SmoothedNeckPitchDeg;
            public int MotherIndex;
            public byte SubKind; // 1 = hive bee swarm, 2 = river swallow
            public bool IsDistanceCulled;
            public bool CullStateInitialized;
        }

        private sealed class HabitatFlockRuntime
        {
            public string ZoneId;
            public string VietnameseName;
            public string SpeciesName;
            public FaunaBehaviorKind Behavior;
            public Vector3 TargetCenter;
            public float PatrolRadiusM;
            public float SpeedMps;
            public float BaseAltitudeOffsetM;
            public Vector3[] PatrolWaypoints;
            public FaunaMemberState[] Members;
            public bool IsWaterBuffalo;
            public bool IsSubtreeVisible = true;
            public bool CullStateInitialized;
        }

        private static readonly int IdDayFactor = Shader.PropertyToID("_FreeGuyDayFactor");

        private static readonly QuadrupedRigSpec[] QuadrupedKitCache = new QuadrupedRigSpec[9];
        private static readonly bool[] QuadrupedKitBuilt = new bool[9];

        private static Mesh _sharedCarpMesh;
        private static Mesh _sharedDuckMesh;

        private static Mesh _sharedWadingEgretBodyMesh;
        private static Mesh _sharedWadingEgretNeckLowerMesh;
        private static Mesh _sharedWadingEgretHeadBeakMesh;
        private static Mesh _sharedWadingEgretLegMesh;
        private static Mesh _sharedWadingEgretWingLMesh;
        private static Mesh _sharedWadingEgretWingRMesh;
        private static Mesh _sharedPreyMinnowMesh;

        private static Mesh _sharedPerchedEgretBodyMesh;
        private static Mesh _sharedPerchedEgretNeckHeadMesh;
        private static Mesh _sharedPerchedEgretWingLMesh;
        private static Mesh _sharedPerchedEgretWingRMesh;
        private static Mesh _sharedWadingRippleMesh;

        private static Mesh _sharedSongbirdBodyMesh;
        private static Mesh _sharedSongbirdWingLMesh;
        private static Mesh _sharedSongbirdWingRMesh;

        private static Mesh _sharedSwallowBodyMesh;
        private static Mesh _sharedSwallowWingLMesh;
        private static Mesh _sharedSwallowWingRMesh;

        private static Mesh _sharedButterflyBodyMesh;
        private static Mesh _sharedButterflyWingLMesh;
        private static Mesh _sharedButterflyWingRMesh;

        private static Mesh _sharedHoneybeeBodyMesh;
        private static Mesh _sharedHoneybeeWingLMesh;
        private static Mesh _sharedHoneybeeWingRMesh;

        [SerializeField] private GameObject buffaloPrefab;
        [SerializeField] private GameObject bacHaDogPrefab;
        [SerializeField] private GameObject tonkinMonkeyPrefab;
        [SerializeField] private GameObject egretPrefab;
        [SerializeField] private GameObject riverSwallowPrefab;
        [SerializeField] private GameObject streamDuckPrefab;
        [SerializeField] private GameObject butterflyPrefab;
        [SerializeField] private Material vertexColorFallbackMaterial;

        private readonly Dictionary<string, HabitatFlockRuntime> _flocks = new Dictionary<string, HabitatFlockRuntime>(28);
        private readonly List<HabitatFlockRuntime> _flockList = new List<HabitatFlockRuntime>(28);
        private WorldHeightSampler _heightSampler;
        private Material _cachedRuntimeMat;
        private Camera _mainCam;
        private int _camLookupCounter;
        private bool _supplementalZonesSpawned;
        private int _qualityLevel = 1;
        private float _cullShowDistM = 220.0f;
        private float _cullHideDistM = 240.0f;
        private bool _hasCustomCullBudget;
        private bool _anyDistanceCulled;
        private bool _isHeadlessMode;

        public int HabitatCount => _flockList.Count;
        public bool IsHeadlessMode => _isHeadlessMode;

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
            if (headless)
            {
                RestoreAllCulledFauna();
            }
        }

        public void SetHeightSampler(WorldHeightSampler sampler)
        {
            _heightSampler = sampler;
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
            if (!_hasCustomCullBudget)
            {
                if (_qualityLevel == 0)
                {
                    _cullShowDistM = 185.0f;
                    _cullHideDistM = 205.0f;
                }
                else if (_qualityLevel == 1)
                {
                    _cullShowDistM = 220.0f;
                    _cullHideDistM = 240.0f;
                }
                else
                {
                    _cullShowDistM = 360.0f;
                    _cullHideDistM = 380.0f;
                }
            }
            if (_isHeadlessMode || _qualityLevel >= 2)
            {
                RestoreAllCulledFauna();
            }
            else
            {
                ApplyDistanceCulling();
            }
        }

        public void SetDistanceCullBudget(float maxVisibleDistM, float hysteresisM = 20.0f)
        {
            _hasCustomCullBudget = true;
            _cullShowDistM = Mathf.Max(20.0f, maxVisibleDistM);
            _cullHideDistM = _cullShowDistM + Mathf.Max(0.0f, hysteresisM);
            if (_isHeadlessMode || _qualityLevel >= 2)
            {
                RestoreAllCulledFauna();
            }
            else
            {
                ApplyDistanceCulling();
            }
        }

        public void AssignGlbPrefabs(
            GameObject buffalo,
            GameObject bacHaDog,
            GameObject tonkinMonkey,
            GameObject egret,
            GameObject riverSwallow,
            GameObject streamDuck,
            GameObject butterfly)
        {
            if (buffalo != null) buffaloPrefab = buffalo;
            if (bacHaDog != null) bacHaDogPrefab = bacHaDog;
            if (tonkinMonkey != null) tonkinMonkeyPrefab = tonkinMonkey;
            if (egret != null) egretPrefab = egret;
            if (riverSwallow != null) riverSwallowPrefab = riverSwallow;
            if (streamDuck != null) streamDuckPrefab = streamDuck;
            if (butterfly != null) butterflyPrefab = butterfly;
        }

        public void SyncEcologicalZones(EcologicalZoneManifest[] zones, KineticCorridorManifest[] corridors = null)
        {
            if (zones == null)
            {
                return;
            }

            if (corridors == null)
            {
                TextAsset wvAsset = Resources.Load<TextAsset>("world_vectors");
                if (wvAsset != null && !string.IsNullOrEmpty(wvAsset.text))
                {
                    WorldVectorsManifest wv = JsonUtility.FromJson<WorldVectorsManifest>(wvAsset.text);
                    if (wv != null && wv.kinetic_corridors != null && wv.kinetic_corridors.Length > 0)
                    {
                        corridors = wv.kinetic_corridors;
                    }
                }
            }

            for (int i = 0; i < zones.Length; i++)
            {
                EcologicalZoneManifest z = zones[i];
                if (z == null || string.IsNullOrEmpty(z.zone_id))
                {
                    continue;
                }

                if (!_flocks.TryGetValue(z.zone_id, out HabitatFlockRuntime flock))
                {
                    flock = CreateFlock(z);
                    _flocks[z.zone_id] = flock;
                    _flockList.Add(flock);
                }

                flock.TargetCenter = new Vector3(z.center_x, z.center_y, z.center_z);
                flock.PatrolRadiusM = Mathf.Max(1.5f, z.patrol_radius_m);
                flock.SpeedMps = Mathf.Max(0.35f, z.speed_m_per_s);
                flock.PatrolWaypoints = MatchFaunaCorridorWaypoints(z.zone_id, corridors);
            }

            EnsureSupplementalGhibliEcologyZones();
        }

        private static Vector3[] MatchFaunaCorridorWaypoints(string zoneId, KineticCorridorManifest[] corridors)
        {
            if (string.IsNullOrEmpty(zoneId) || corridors == null || corridors.Length == 0)
            {
                return null;
            }
            string zLow = zoneId.ToLowerInvariant();
            for (int i = 0; i < corridors.Length; i++)
            {
                KineticCorridorManifest c = corridors[i];
                if (c == null || c.knots == null || c.knots.Length < 2 || string.IsNullOrEmpty(c.id)) continue;
                string cLow = c.id.ToLowerInvariant();
                if (!cLow.Contains("fauna") && !cLow.Contains(zLow)) continue;
                if (cLow == zLow || cLow.Contains(zLow) || zLow.Contains(cLow))
                {
                    Vector3[] pts = new Vector3[c.knots.Length];
                    for (int k = 0; k < c.knots.Length; k++)
                    {
                        pts[k] = c.knots[k].ToVector3();
                    }
                    return pts;
                }
            }
            return null;
        }

        private void EnsureSupplementalGhibliEcologyZones()
        {
            if (_supplementalZonesSpawned)
            {
                return;
            }
            _supplementalZonesSpawned = true;

            // 1. 4 Sunlit Studio Ghibli Papilio paris (Turquoise-Emerald Swallowtail) Paired Butterfly Swarms
            (string id, string viName, Vector3 center, float radiusM)[] butterflyMeadows =
            {
                ("fauna_papilio_foothill_meadow", "Đàn Bướm Phượng Xanh Nương Chè", new Vector3(-596.0f, 66.2f, -250.5f), 14.5f),
                ("fauna_papilio_riverside_cafe",  "Đàn Bướm Ngọc Lục Bảo Bờ Sông Gâm", new Vector3(-556.0f, 47.2f, -396.0f), 14.0f),
                ("fauna_papilio_camping_meadow",  "Đàn Bướm Rừng Thảo Nguyên Na Hang", new Vector3(-608.0f, 50.0f, -478.0f), 16.0f),
                ("fauna_papilio_watermill_glade", "Đàn Bướm Suối Cọn Nước Bản Tày", new Vector3(-528.0f, 46.8f, -388.0f), 10.5f)
            };

            for (int i = 0; i < butterflyMeadows.Length; i++)
            {
                var bm = butterflyMeadows[i];
                RegisterSupplementalZone(new EcologicalZoneManifest
                {
                    zone_id = bm.id,
                    species_name = "Papilio paris Emerald Swallowtail Butterfly",
                    vietnamese_name = bm.viName,
                    habitat_type = "Sunlit Ghibli wildflower meadow",
                    prefab_key = "Fauna_PapilioButterfly",
                    count = 8,
                    center_x = bm.center.x,
                    center_y = bm.center.y,
                    center_z = bm.center.z,
                    patrol_radius_m = bm.radiusM,
                    speed_m_per_s = 1.65f
                });
            }

            // 2. 2 Buzzing Golden Lissajous Honeybee Swarms (12 + 12 = 24 tiny golden-striped bees with fluttering wings!)
            //    Swarm A hovers directly around the Foothill Shan Tuyết hollowed-log beehives (-578.0, 67.5, -244.0);
            //    Swarm B forages across the adjacent Foothill meadow wildflowers!
            RegisterSupplementalZone(new EcologicalZoneManifest
            {
                zone_id = "fauna_honeybee_shan_tuyet_hives",
                species_name = "Apis cerana Highland Golden Honeybee Swarm",
                vietnamese_name = "Đàn Ong Mật Tổ Đõ Chè Shan Tuyết",
                habitat_type = "Hollowed-log Tày beehives & wild honeycomb",
                prefab_key = "Fauna_GoldenHoneybee",
                count = 12,
                center_x = -578.0f,
                center_y = 67.5f,
                center_z = -244.0f,
                patrol_radius_m = 2.35f,
                speed_m_per_s = 1.45f
            });

            RegisterSupplementalZone(new EcologicalZoneManifest
            {
                zone_id = "fauna_honeybee_wildflower_meadow",
                species_name = "Apis cerana Meadow Wildflower Honeybee Swarm",
                vietnamese_name = "Đàn Ong Mật Hoa Rừng Bản Tày",
                habitat_type = "Sunlit foothill wildflower meadow",
                prefab_key = "Fauna_GoldenHoneybee",
                count = 12,
                center_x = -595.5f,
                center_y = 67.0f,
                center_z = -250.5f,
                patrol_radius_m = 5.8f,
                speed_m_per_s = 1.55f
            });

            // 3. Foreground Foothill Pasture Mother–Calf Water Buffalo + Perched Symbiotic White Cattle Egret Pair
            RegisterSupplementalZone(new EcologicalZoneManifest
            {
                zone_id = "fauna_water_buffalo_foothill_pasture",
                species_name = "Highland Water Buffalo Mother, Calf & Cattle Egret",
                vietnamese_name = "Trâu Mẹ, Nghé Con & Cò Trắng Đậu Lưng",
                habitat_type = "Foothill wildflower meadow pasture",
                prefab_key = "Fauna_WaterBuffalo",
                count = 2,
                center_x = -568.0f,
                center_y = 66.2f,
                center_z = -274.0f,
                patrol_radius_m = 4.2f,
                speed_m_per_s = 1.05f
            });

            // 4. Playful Bắc Hà Highland Spitz Village Dogs patrolling Tày Foothill Courtyard lawn margin
            RegisterSupplementalZone(new EcologicalZoneManifest
            {
                zone_id = "fauna_bac_ha_village_dogs",
                species_name = "Bac Ha Highland Spitz Dog",
                vietnamese_name = "Đôi Chó Bản Bắc Hà",
                habitat_type = "Tày stilt homestead courtyard margin",
                prefab_key = "Fauna_BacHaDog",
                count = 3,
                center_x = -592.5f,
                center_y = 66.2f,
                center_z = -266.0f,
                patrol_radius_m = 8.5f,
                speed_m_per_s = 2.6f
            });

            // 5. True Swept-Wing River Swallows (Chim Én Sông Gâm) skimming low over Sông Gâm bridge & La Cà Quán
            RegisterSupplementalZone(new EcologicalZoneManifest
            {
                zone_id = "fauna_river_swallows_song_gam",
                species_name = "Hirundo rustica Sông Gâm River Swallow",
                vietnamese_name = "Đàn Chim Én Lượn Mặt Sông Gâm",
                habitat_type = "Low river surface & bridge arches",
                prefab_key = "Fauna_RiverSwallow",
                count = 8,
                center_x = -544.0f,
                center_y = 45.2f,
                center_z = -392.0f,
                patrol_radius_m = 26.0f,
                speed_m_per_s = 7.4f
            });
        }

        private void RegisterSupplementalZone(EcologicalZoneManifest z)
        {
            if (_flocks.ContainsKey(z.zone_id))
            {
                return;
            }
            HabitatFlockRuntime flock = CreateFlock(z);
            _flocks[z.zone_id] = flock;
            _flockList.Add(flock);
        }

        private HabitatFlockRuntime CreateFlock(EcologicalZoneManifest z)
        {
            FaunaBehaviorKind behavior = ClassifyBehavior(z);
            int maxCap = (behavior == FaunaBehaviorKind.SoaringAerial ||
                          behavior == FaunaBehaviorKind.AquaticFishSchool ||
                          behavior == FaunaBehaviorKind.BuzzingHoneybee ||
                          behavior == FaunaBehaviorKind.WadingShoreline)
                ? 12
                : 9;
            int memberCount = Mathf.Clamp(z.count, 1, maxCap);

            Material sharedMat = ResolveSharedGouacheMaterial();
            FaunaMemberState[] members = new FaunaMemberState[memberCount];
            Vector3 zoneCenter = new Vector3(z.center_x, z.center_y, z.center_z);
            float patrolR = Mathf.Max(1.5f, z.patrol_radius_m);

            string zoneLower = ((z.zone_id ?? "") + " " + (z.species_name ?? "") + " " + (z.prefab_key ?? "")).ToLowerInvariant();
            bool isRiverSwallow = zoneLower.Contains("swallow") || zoneLower.Contains("chim én");
            bool isShuttleSongbird = isRiverSwallow || zoneLower.Contains("perching") || zoneLower.Contains("kingfisher");
            bool isHiveBeeSwarm = behavior == FaunaBehaviorKind.BuzzingHoneybee && zoneLower.Contains("hive");
            bool isWaterBuffaloHerd = behavior == FaunaBehaviorKind.GrazingTerrestrial &&
                !zoneLower.Contains("deer") && !zoneLower.Contains("hươu") &&
                !zoneLower.Contains("horse") && !zoneLower.Contains("ngựa") &&
                !zoneLower.Contains("goat") && !zoneLower.Contains("dê") &&
                !zoneLower.Contains("monkey") && !zoneLower.Contains("voọc") &&
                !zoneLower.Contains("dog") && !zoneLower.Contains("chó");

            float baseAltOffset = behavior == FaunaBehaviorKind.SoaringAerial
                ? (isRiverSwallow ? 3.4f : (isShuttleSongbird ? 6.0f : 19.5f))
                : 0.0f;

            for (int m = 0; m < memberCount; m++)
            {
                float frac = memberCount > 1 ? m / (float)memberCount : 0f;
                float seed = (m + 1) * 1.6180339f + (z.zone_id.GetHashCode() & 0xFF) * 0.031f;

                bool isBuffaloCalf = isWaterBuffaloHerd && (m == 1 || (memberCount >= 4 && m == 3));
                bool hasPerchedEgret = isWaterBuffaloHerd && !isBuffaloCalf && (m == 0 || (memberCount >= 4 && m == 2));

                FaunaMemberState state = new FaunaMemberState
                {
                    OrbitPhase = frac * Mathf.PI * 2.0f,
                    WalkPhase = seed * 2.3f,
                    GaitBlend = 0.5f,
                    RadiusScale = behavior == FaunaBehaviorKind.SwimmingWaterfowl
                        ? 0.65f
                        : (0.42f + 0.52f * ((m * 37 % 7) / 6.0f)),
                    SpeedScale = 0.88f + ((m * 19 % 5) * 0.06f),
                    PhaseSeed = seed,
                    StrideLengthM = 1.25f,
                    SwingAmpDeg = 24f,
                    GrazeNeckPitchDeg = 28f,
                    SmoothedYawRad = frac * Mathf.PI * 2.0f,
                    MotherIndex = isBuffaloCalf ? (m - 1) : -1,
                    SubKind = isHiveBeeSwarm ? (byte)1 : (isRiverSwallow ? (byte)2 : (byte)0)
                };

                GameObject inst = InstantiateMemberVisual(
                    z, zoneLower, behavior, m, isBuffaloCalf, hasPerchedEgret, isRiverSwallow, sharedMat, ref state);
                Transform rootTr = inst != null ? inst.transform : null;
                state.Root = rootTr;

                if (rootTr != null && state.LeftWing == null)
                {
                    state.LeftWing = rootTr.Find("WingLeft");
                    state.RightWing = rootTr.Find("WingRight");
                }

                Vector3 anchor = (state.MotherIndex >= 0 && state.MotherIndex < m)
                    ? members[state.MotherIndex].AnchorXZ
                    : ResolveSafeHabitatAnchor(zoneCenter, patrolR, behavior, m, memberCount);
                state.AnchorXZ = anchor;

                if (rootTr != null)
                {
                    Vector3 startPos = ComputeInitialMemberPosition(
                        anchor, zoneCenter, patrolR, behavior, baseAltOffset, state.OrbitPhase, state.RadiusScale, m, isHiveBeeSwarm);
                    if (state.MotherIndex >= 0 && state.MotherIndex < m && members[state.MotherIndex].Root != null)
                    {
                        startPos = members[state.MotherIndex].Root.position + new Vector3(-1.25f, 0f, -1.35f);
                        if (_heightSampler != null)
                        {
                            startPos.y = _heightSampler.SampleTerrainHeight(startPos.x, startPos.z);
                        }
                    }
                    rootTr.SetPositionAndRotation(startPos, Quaternion.Euler(0f, state.OrbitPhase * Mathf.Rad2Deg, 0f));
                }

                members[m] = state;
            }

            return new HabitatFlockRuntime
            {
                ZoneId = z.zone_id,
                VietnameseName = z.vietnamese_name,
                SpeciesName = z.species_name,
                Behavior = behavior,
                TargetCenter = zoneCenter,
                PatrolRadiusM = patrolR,
                SpeedMps = Mathf.Max(0.35f, z.speed_m_per_s),
                BaseAltitudeOffsetM = baseAltOffset,
                Members = members,
                IsWaterBuffalo = isWaterBuffaloHerd
            };
        }

        private GameObject InstantiateMemberVisual(
            EcologicalZoneManifest z,
            string zoneLower,
            FaunaBehaviorKind behavior,
            int memberIndex,
            bool isBuffaloCalf,
            bool hasPerchedEgret,
            bool isRiverSwallow,
            Material sharedMat,
            ref FaunaMemberState state)
        {
            GameObject inst = null;

            switch (behavior)
            {
                case FaunaBehaviorKind.BuzzingHoneybee:
                {
                    if (sharedMat != null)
                    {
                        inst = BuildGoldenHoneybeeObject(sharedMat, memberIndex, ref state);
                    }
                    break;
                }

                case FaunaBehaviorKind.FlutteringButterfly:
                {
                    if (butterflyPrefab != null)
                    {
                        inst = InstantiateGlbFaunaPrefab(butterflyPrefab, transform);
                        float sc = 0.90f + (memberIndex % 3) * 0.10f;
                        inst.transform.localScale = Vector3.one * sc;
                        state.LeftWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingLeft");
                        state.RightWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingRight");
                    }
                    else if (sharedMat != null)
                    {
                        inst = BuildPapilioButterflyObject(sharedMat, memberIndex);
                    }
                    break;
                }

                case FaunaBehaviorKind.WadingShoreline:
                {
                    if (egretPrefab != null)
                    {
                        inst = InstantiateGlbFaunaPrefab(egretPrefab, transform);
                        state.NeckHead = SharedGlbRigBinder.FindDeepChild(inst.transform, "NeckPivot");
                        state.LeftWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingLeft");
                        state.RightWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingRight");
                    }
                    else if (sharedMat != null)
                    {
                        inst = BuildArticulatedWadingEgretObject(sharedMat, transform, memberIndex, ref state);
                    }
                    break;
                }

                case FaunaBehaviorKind.SoaringAerial:
                {
                    if (isRiverSwallow && riverSwallowPrefab != null)
                    {
                        inst = InstantiateGlbFaunaPrefab(riverSwallowPrefab, transform);
                        state.LeftWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingLeft");
                        state.RightWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingRight");
                        state.Tail = SharedGlbRigBinder.FindDeepChild(inst.transform, "TailFork");
                    }
                    else if (isRiverSwallow && sharedMat != null)
                    {
                        inst = BuildRiverSwallowObject(sharedMat, memberIndex);
                    }
                    else if ((zoneLower.Contains("kingfisher") || zoneLower.Contains("perching")) && sharedMat != null)
                    {
                        inst = BuildSongbirdObject(sharedMat, memberIndex);
                    }
                    else
                    {
                        if (egretPrefab != null)
                        {
                            inst = InstantiateGlbFaunaPrefab(egretPrefab, transform);
                            state.NeckHead = SharedGlbRigBinder.FindDeepChild(inst.transform, "NeckPivot");
                            state.LeftWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingLeft");
                            state.RightWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingRight");
                        }
                        else if (sharedMat != null)
                        {
                            inst = BuildFallbackBirdObject(sharedMat);
                        }
                        if (inst != null)
                        {
                            float sc = 1.05f + (memberIndex % 3) * 0.10f;
                            inst.transform.localScale = Vector3.one * sc;
                        }
                    }
                    break;
                }

                case FaunaBehaviorKind.SwimmingWaterfowl:
                {
                    if (streamDuckPrefab != null)
                    {
                        inst = InstantiateGlbFaunaPrefab(streamDuckPrefab, transform);
                        float sc = memberIndex == 0 ? 1.12f : (0.90f + (memberIndex % 3) * 0.08f);
                        inst.transform.localScale = Vector3.one * sc;
                        state.NeckHead = SharedGlbRigBinder.FindDeepChild(inst.transform, "HeadPivot");
                        state.LeftWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingLeft");
                        state.RightWing = SharedGlbRigBinder.FindDeepChild(inst.transform, "WingRight");
                    }
                    else if (sharedMat != null)
                    {
                        inst = new GameObject();
                        inst.transform.SetParent(transform, worldPositionStays: false);
                        inst.AddComponent<MeshFilter>().sharedMesh = GetOrCreateDuckMesh();
                        inst.AddComponent<MeshRenderer>().sharedMaterial = sharedMat;
                        float sc = memberIndex == 0 ? 1.12f : (0.90f + (memberIndex % 3) * 0.08f);
                        inst.transform.localScale = Vector3.one * sc;
                        state.WadingRipple = CreateArticulatedPart(
                            inst.transform,
                            "WadingRipple",
                            new Vector3(0f, -0.012f, -0.04f),
                            GetOrCreateWadingRippleMesh(),
                            sharedMat,
                            castShadows: false);
                    }
                    else if (egretPrefab != null)
                    {
                        inst = InstantiateGlbFaunaPrefab(egretPrefab, transform);
                        inst.transform.localScale = Vector3.one * 0.48f;
                    }
                    break;
                }

                case FaunaBehaviorKind.AquaticFishSchool:
                {
                    if (sharedMat != null)
                    {
                        inst = new GameObject();
                        inst.transform.SetParent(transform, worldPositionStays: false);
                        inst.AddComponent<MeshFilter>().sharedMesh = GetOrCreateCarpMesh();
                        MeshRenderer mr = inst.AddComponent<MeshRenderer>();
                        mr.sharedMaterial = sharedMat;
                        mr.shadowCastingMode = ShadowCastingMode.Off;
                        float sc = 0.85f + (memberIndex % 4) * 0.14f;
                        inst.transform.localScale = Vector3.one * sc;
                    }
                    break;
                }

                default: // GrazingTerrestrial — Articulated 4-Limb + NeckHead + Tail Quadruped Rigs!
                {
                    inst = InstantiateArticulatedQuadrupedVisual(
                        zoneLower, memberIndex, isBuffaloCalf, hasPerchedEgret, sharedMat, ref state);
                    break;
                }
            }

            if (sharedMat != null && state.WadingRipple == null)
            {
                // Cleanly ensure no stale MPB; fallback helper for GLB fauna
            }
            if (inst != null)
            {
                inst.name = $"{z.zone_id}_{memberIndex}";
                AaaGlbClipPlayer clipPlayer = inst.GetComponent<AaaGlbClipPlayer>();
                if (clipPlayer != null && clipPlayer.HasClips)
                {
                    state.ClipPlayer = clipPlayer;
                    clipPlayer.SetPhaseOffset(state.PhaseSeed);
                    // Skinned AAA glTF clips own bone transforms; clear procedural bone overrides so they never conflict
                    state.LeftWing = null;
                    state.RightWing = null;
                    state.LegFL = null;
                    state.LegFR = null;
                    state.LegBL = null;
                    state.LegBR = null;
                    state.NeckHead = null;
                    state.Tail = null;
                }
            }
            return inst;
        }

        private static GameObject InstantiateGlbFaunaPrefab(GameObject prefab, Transform parent)
        {
            GameObject go = Instantiate(prefab, parent);
            go.SetActive(true);
            Renderer[] rends = go.GetComponentsInChildren<Renderer>(includeInactive: true);
            for (int i = 0; i < rends.Length; i++)
            {
                if (rends[i] != null) rends[i].SetPropertyBlock(null);
            }
            return go;
        }

        private GameObject InstantiateArticulatedQuadrupedVisual(
            string zoneLower,
            int idx,
            bool isBuffaloCalf,
            bool hasPerchedEgret,
            Material sharedMat,
            ref FaunaMemberState state)
        {
            if (sharedMat == null)
            {
                return null;
            }

            TerrestrialSpeciesId species;
            float scaleMul = 0.94f + (idx % 3) * 0.06f;

            if (zoneLower.Contains("deer") || zoneLower.Contains("hươu"))
            {
                species = (idx % 3 == 0) ? TerrestrialSpeciesId.SpottedDeerStag : TerrestrialSpeciesId.SpottedDeerDoe;
            }
            else if (zoneLower.Contains("horse") || zoneLower.Contains("ngựa"))
            {
                species = (idx % 3 == 0) ? TerrestrialSpeciesId.HorseWhiteNguaBach : TerrestrialSpeciesId.HorseChestnut;
            }
            else if (zoneLower.Contains("goat") || zoneLower.Contains("dê"))
            {
                species = TerrestrialSpeciesId.MountainGoat;
            }
            else if (zoneLower.Contains("monkey") || zoneLower.Contains("voọc"))
            {
                species = TerrestrialSpeciesId.TonkinMonkey;
                scaleMul = 0.90f + (idx % 3) * 0.08f;
            }
            else if (zoneLower.Contains("dog") || zoneLower.Contains("chó"))
            {
                species = TerrestrialSpeciesId.BacHaDog;
                scaleMul = 0.94f + (idx % 2) * 0.08f;
            }
            else
            {
                species = isBuffaloCalf ? TerrestrialSpeciesId.WaterBuffaloCalf : TerrestrialSpeciesId.WaterBuffaloAdult;
                scaleMul = isBuffaloCalf ? 0.64f : (0.96f + (idx % 3) * 0.06f);
            }

            // Use distinct M3 .glb prefabs for WaterBuffalo, BacHaDog & TonkinMonkey (never mix species!)
            GameObject glbPrefab = null;
            if ((species == TerrestrialSpeciesId.WaterBuffaloAdult || species == TerrestrialSpeciesId.WaterBuffaloCalf) && buffaloPrefab != null)
            {
                glbPrefab = buffaloPrefab;
                state.StrideLengthM = 1.35f * scaleMul;
                state.SwingAmpDeg = 22f;
                state.GrazeNeckPitchDeg = 32f;
            }
            else if (species == TerrestrialSpeciesId.BacHaDog && bacHaDogPrefab != null)
            {
                glbPrefab = bacHaDogPrefab;
                state.StrideLengthM = 0.72f * scaleMul;
                state.SwingAmpDeg = 28f;
                state.GrazeNeckPitchDeg = 16f;
            }
            else if (species == TerrestrialSpeciesId.TonkinMonkey && tonkinMonkeyPrefab != null)
            {
                glbPrefab = tonkinMonkeyPrefab;
                state.StrideLengthM = 0.65f * scaleMul;
                state.SwingAmpDeg = 26f;
                state.GrazeNeckPitchDeg = 12f;
            }

            if (glbPrefab != null)
            {
                GameObject glbInst = InstantiateGlbFaunaPrefab(glbPrefab, transform);
                glbInst.transform.localScale = Vector3.one * scaleMul;
                Transform tr = glbInst.transform;
                state.NeckHead = SharedGlbRigBinder.FindDeepChild(tr, "HeadPivot") ?? SharedGlbRigBinder.FindDeepChild(tr, "NeckHead");
                state.Tail = SharedGlbRigBinder.FindDeepChild(tr, "TailPivot") ?? SharedGlbRigBinder.FindDeepChild(tr, "Tail");
                if (species == TerrestrialSpeciesId.TonkinMonkey)
                {
                    state.LegFL = SharedGlbRigBinder.FindDeepChild(tr, "ArmL") ?? SharedGlbRigBinder.FindDeepChild(tr, "upperArmL");
                    state.LegFR = SharedGlbRigBinder.FindDeepChild(tr, "ArmR") ?? SharedGlbRigBinder.FindDeepChild(tr, "upperArmR");
                    state.LegBL = SharedGlbRigBinder.FindDeepChild(tr, "LegL") ?? SharedGlbRigBinder.FindDeepChild(tr, "upperLegL");
                    state.LegBR = SharedGlbRigBinder.FindDeepChild(tr, "LegR") ?? SharedGlbRigBinder.FindDeepChild(tr, "upperLegR");
                }
                else
                {
                    state.LegFL = SharedGlbRigBinder.FindDeepChild(tr, "FrontLegL") ?? SharedGlbRigBinder.FindDeepChild(tr, "LegFL");
                    state.LegFR = SharedGlbRigBinder.FindDeepChild(tr, "FrontLegR") ?? SharedGlbRigBinder.FindDeepChild(tr, "LegFR");
                    state.LegBL = SharedGlbRigBinder.FindDeepChild(tr, "BackLegL") ?? SharedGlbRigBinder.FindDeepChild(tr, "LegBL");
                    state.LegBR = SharedGlbRigBinder.FindDeepChild(tr, "BackLegR") ?? SharedGlbRigBinder.FindDeepChild(tr, "LegBR");
                }
                if (hasPerchedEgret && species == TerrestrialSpeciesId.WaterBuffaloAdult)
                {
                    Transform perch = SharedGlbRigBinder.FindDeepChild(tr, "EgretPerchSocket");
                    if (perch != null && egretPrefab != null)
                    {
                        GameObject pBird = InstantiateGlbFaunaPrefab(egretPrefab, perch);
                        pBird.name = "PerchedCattleEgret";
                        pBird.transform.localPosition = Vector3.zero;
                        pBird.transform.localScale = Vector3.one * 0.62f;
                        state.PerchedBird = pBird.transform;
                        state.PerchedBirdNeck = SharedGlbRigBinder.FindDeepChild(pBird.transform, "NeckPivot");
                        state.PerchedWingL = SharedGlbRigBinder.FindDeepChild(pBird.transform, "WingLeft");
                        state.PerchedWingR = SharedGlbRigBinder.FindDeepChild(pBird.transform, "WingRight");
                        if (state.PerchedWingL != null) state.PerchedWingL.localRotation = Quaternion.Euler(0f, -82f, 14f);
                        if (state.PerchedWingR != null) state.PerchedWingR.localRotation = Quaternion.Euler(0f, 82f, -14f);
                    }
                    else
                    {
                        AttachSymbioticCattleEgret(tr, new Vector3(0f, 1.38f, 0.08f), sharedMat, ref state);
                    }
                }
                return glbInst;
            }

            QuadrupedRigSpec kit = GetOrCreateQuadrupedKit(species);
            state.StrideLengthM = Mathf.Max(0.28f, kit.StrideLengthM * scaleMul);
            state.SwingAmpDeg = kit.SwingAmpDeg;
            state.GrazeNeckPitchDeg = kit.GrazeNeckPitchDeg;

            GameObject root = new GameObject();
            root.transform.SetParent(transform, worldPositionStays: false);
            root.transform.localScale = Vector3.one * scaleMul;
            AttachMeshPart(root, kit.BodyMesh, sharedMat, castShadows: true);

            state.NeckHead = CreateArticulatedPart(root.transform, "NeckHead", kit.NeckPivot, kit.NeckHeadMesh, sharedMat, true);
            state.Tail = CreateArticulatedPart(root.transform, "Tail", kit.TailPivot, kit.TailMesh, sharedMat, false);

            state.LegFL = CreateArticulatedPart(root.transform, "LegFL", new Vector3(-kit.LegX, kit.LegPivotY, kit.FrontLegZ), kit.FrontLegMesh, sharedMat, true);
            state.LegFR = CreateArticulatedPart(root.transform, "LegFR", new Vector3( kit.LegX, kit.LegPivotY, kit.FrontLegZ), kit.FrontLegMesh, sharedMat, true);
            state.LegBL = CreateArticulatedPart(root.transform, "LegBL", new Vector3(-kit.LegX, kit.LegPivotY, kit.BackLegZ),  kit.BackLegMesh,  sharedMat, true);
            state.LegBR = CreateArticulatedPart(root.transform, "LegBR", new Vector3( kit.LegX, kit.LegPivotY, kit.BackLegZ),  kit.BackLegMesh,  sharedMat, true);

            if (hasPerchedEgret && species == TerrestrialSpeciesId.WaterBuffaloAdult)
            {
                AttachSymbioticCattleEgret(root.transform, kit.EgretPerchOffset, sharedMat, ref state);
            }

            return root;
        }

        private static void AttachSymbioticCattleEgret(
            Transform buffaloRoot,
            Vector3 perchOffset,
            Material sharedMat,
            ref FaunaMemberState state)
        {
            EnsurePerchedCattleEgretMeshes();

            GameObject perchSocket = new GameObject("EgretPerchSocket");
            perchSocket.transform.SetParent(buffaloRoot, worldPositionStays: false);
            perchSocket.transform.localPosition = perchOffset;

            GameObject egretRoot = new GameObject("PerchedCattleEgret");
            egretRoot.transform.SetParent(perchSocket.transform, worldPositionStays: false);
            egretRoot.transform.localScale = Vector3.one * 0.84f;
            AttachMeshPart(egretRoot, _sharedPerchedEgretBodyMesh, sharedMat, castShadows: true);

            state.PerchedBird = egretRoot.transform;
            state.PerchedBirdNeck = CreateArticulatedPart(
                egretRoot.transform,
                "NeckHead",
                new Vector3(0f, 0.34f, 0.14f),
                _sharedPerchedEgretNeckHeadMesh,
                sharedMat,
                castShadows: false);

            state.PerchedWingL = CreateArticulatedPart(
                egretRoot.transform,
                "WingLeft",
                new Vector3(-0.078f, 0.34f, 0.03f),
                _sharedPerchedEgretWingLMesh,
                sharedMat,
                castShadows: false);
            state.PerchedWingR = CreateArticulatedPart(
                egretRoot.transform,
                "WingRight",
                new Vector3(0.078f, 0.34f, 0.03f),
                _sharedPerchedEgretWingRMesh,
                sharedMat,
                castShadows: false);

            // Fold wings sleekly backward (-Z) and gently downward along the egret's flanks!
            if (state.PerchedWingL != null) state.PerchedWingL.localRotation = Quaternion.Euler(0f, -82f, 14f);
            if (state.PerchedWingR != null) state.PerchedWingR.localRotation = Quaternion.Euler(0f,  82f, -14f);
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
        /// Zero-GC per-frame simulation step across all ecological flocks, articulated 4-limb mammals,
        /// perched cattle egrets, S-neck wading egrets, swallows, butterflies, and Lissajous honeybees.
        /// </summary>
        public void StepSimulation(float rawDeltaTime, float timeSec)
        {
            float dt = Mathf.Clamp(rawDeltaTime, 0f, 0.1f);
            if (dt <= 0f)
            {
                return;
            }

            Camera cam = ResolveActiveMainCamera();
            bool hasCam = cam != null;
            bool shouldCull = hasCam && !_isHeadlessMode && _qualityLevel <= 1;
            if (!shouldCull)
            {
                RestoreAllCulledFauna();
            }

            Vector3 camPos = hasCam ? cam.transform.position : Vector3.zero;
            int frameCount = Time.frameCount;
            const float farThrottleSq = 155f * 155f;
            bool anyCulledNow = false;

            for (int i = 0; i < _flockList.Count; i++)
            {
                HabitatFlockRuntime flock = _flockList[i];
                FaunaMemberState[] members = flock.Members;
                int count = members.Length;
                float stepDt = dt;
                float showSq = 0f;
                float hideSq = 0f;

                if (hasCam)
                {
                    float distSq = (flock.TargetCenter - camPos).sqrMagnitude;
                    if (shouldCull)
                    {
                        ResolveFlockCullRadii(flock, out float showM, out float hideM);
                        showSq = showM * showM;
                        hideSq = hideM * hideM;

                        float zoneOuterShow = showM + flock.PatrolRadiusM + 4.0f;
                        float zoneOuterHide = hideM + flock.PatrolRadiusM + 4.0f;
                        bool zoneCulled;
                        if (!flock.CullStateInitialized)
                        {
                            flock.CullStateInitialized = true;
                            zoneCulled = distSq > zoneOuterShow * zoneOuterShow;
                        }
                        else if (!flock.IsSubtreeVisible)
                        {
                            zoneCulled = distSq > zoneOuterShow * zoneOuterShow;
                        }
                        else
                        {
                            zoneCulled = distSq > zoneOuterHide * zoneOuterHide;
                        }

                        if (zoneCulled)
                        {
                            DeactivateFlockMembers(flock);
                            anyCulledNow = true;
                            continue;
                        }
                        flock.IsSubtreeVisible = true;
                    }
                    else if (!flock.IsSubtreeVisible)
                    {
                        RestoreFlockMembers(flock);
                    }

                    if (distSq > farThrottleSq)
                    {
                        if ((frameCount + i) % 3 != 0)
                        {
                            continue;
                        }
                        stepDt = Mathf.Min(0.12f, dt * 3f);
                    }
                }

                for (int m = 0; m < count; m++)
                {
                    ref FaunaMemberState st = ref members[m];
                    if (st.Root == null)
                    {
                        continue;
                    }

                    if (shouldCull)
                    {
                        UpdateMemberDistanceCulling(ref st, camPos, showSq, hideSq);
                        if (st.IsDistanceCulled)
                        {
                            anyCulledNow = true;
                            continue;
                        }
                    }

                    switch (flock.Behavior)
                    {
                        case FaunaBehaviorKind.BuzzingHoneybee:
                            StepHoneybeeSwarm(flock, ref st, m, timeSec, stepDt);
                            break;
                        case FaunaBehaviorKind.FlutteringButterfly:
                            StepFlutteringButterfly(flock, ref st, m, timeSec, stepDt);
                            if (st.ClipPlayer != null)
                            {
                                float glideCycle = Mathf.Clamp01((Mathf.Sin(timeSec * 0.85f + st.PhaseSeed) - 0.35f) * 2.2f);
                                float flutterW = 1.0f - glideCycle * 0.75f;
                                st.ClipPlayer.SetStateWeights(flutterW, 0f, glideCycle, 0f, 1.15f, 1.0f);
                                st.ClipPlayer.StepBlend(stepDt);
                            }
                            break;
                        case FaunaBehaviorKind.SoaringAerial:
                            StepSoaringBird(flock, ref st, m, timeSec, stepDt);
                            if (st.ClipPlayer != null)
                            {
                                bool isSwallow = st.SubKind == 2;
                                if (isSwallow)
                                {
                                    // Barn Swallow: Fly_Soar (walk) alternating with Dive_Swoop (run) arcs
                                    float swoopW = Mathf.Clamp01((Mathf.Sin(timeSec * 0.65f + st.PhaseSeed) - 0.45f) * 2.4f);
                                    st.ClipPlayer.SetStateWeights(1.0f - swoopW, swoopW, 0f, 0f, 1.15f, 1.05f);
                                }
                                else
                                {
                                    // Soaring Little Egret: Fly_Soar bound to Run/Aerial channel (falls back to Walk if absent)
                                    st.ClipPlayer.SetStateWeights(0f, 1.0f, 0f, 0f, 1.0f, 1.0f);
                                }
                                st.ClipPlayer.StepBlend(stepDt);
                            }
                            break;
                        case FaunaBehaviorKind.WadingShoreline:
                            StepWadingEgret(flock, ref st, m, timeSec, stepDt);
                            if (st.ClipPlayer != null)
                            {
                                float stalk01 = Mathf.Clamp01(0.5f + 0.5f * Mathf.Sin(timeSec * 0.42f + st.PhaseSeed));
                                st.ClipPlayer.SetStateWeights(stalk01 * 0.78f, 0f, 0f, 0f, 0.85f, 1.0f);
                                st.ClipPlayer.StepBlend(stepDt);
                            }
                            break;
                        case FaunaBehaviorKind.SwimmingWaterfowl:
                            StepSwimmingWaterfowl(flock, ref st, m, timeSec, stepDt);
                            if (st.ClipPlayer != null)
                            {
                                float quackBurst = Mathf.Clamp01((Mathf.Sin(timeSec * 0.55f + st.PhaseSeed * 1.7f) - 0.62f) * 3.0f);
                                float swimSpeed = Mathf.Clamp(flock.SpeedMps * st.SpeedScale / 1.15f, 0.75f, 1.45f);
                                st.ClipPlayer.SetStateWeights(0.82f * (1f - quackBurst), 0f, quackBurst, 0f, swimSpeed, 1.0f);
                                st.ClipPlayer.StepBlend(stepDt);
                            }
                            break;
                        case FaunaBehaviorKind.AquaticFishSchool:
                            StepAquaticFish(flock, ref st, m, timeSec, stepDt);
                            break;
                        default:
                            StepGrazingTerrestrial(flock, members, ref st, m, timeSec, stepDt);
                            if (st.ClipPlayer != null)
                            {
                                float moveW = Mathf.Clamp01(st.GaitBlend);
                                float restFactor = 1.0f - moveW;
                                // Naturally alternate Idle_Alive and species Action (Graze_Ruminate / Play_Wag / Reach_Greet) while paused
                                float actionPulse = Mathf.Clamp01(0.55f + 0.45f * Mathf.Sin(timeSec * 0.48f + st.PhaseSeed));
                                float actionW = restFactor * actionPulse;
                                float gaitSpeed = Mathf.Clamp((flock.SpeedMps * st.SpeedScale) / 1.15f, 0.68f, 1.65f);
                                bool hasWorkClip = st.ClipPlayer.WorkClipIndex >= 0;
                                st.ClipPlayer.SetStateWeights(
                                    moveW,
                                    0f,
                                    hasWorkClip ? 0f : actionW,
                                    hasWorkClip ? actionW : 0f,
                                    gaitSpeed,
                                    1.0f);
                                st.ClipPlayer.StepBlend(stepDt);
                            }
                            break;
                    }
                }
            }

            if (shouldCull)
            {
                _anyDistanceCulled = anyCulledNow;
            }
        }

        private Camera ResolveActiveMainCamera()
        {
            if (_isHeadlessMode)
            {
                return null;
            }
            if (_mainCam != null && !_mainCam.isActiveAndEnabled)
            {
                _mainCam = null;
            }
            if (_mainCam == null && (++_camLookupCounter & 15) == 1)
            {
                _mainCam = Camera.main;
            }
            return _mainCam;
        }

        private void ResolveFlockCullRadii(HabitatFlockRuntime flock, out float showDistM, out float hideDistM)
        {
            if (flock.Behavior == FaunaBehaviorKind.BuzzingHoneybee)
            {
                showDistM = _qualityLevel <= 0 ? 75.0f : 115.0f;
                hideDistM = showDistM + 15.0f;
                return;
            }

            float hyst = Mathf.Max(15.0f, _cullHideDistM - _cullShowDistM);
            if (flock.IsWaterBuffalo)
            {
                showDistM = Mathf.Max(_cullShowDistM, _qualityLevel <= 0 ? 220.0f : 260.0f);
                hideDistM = showDistM + hyst;
                return;
            }

            showDistM = _cullShowDistM;
            hideDistM = _cullHideDistM;
        }

        private void ApplyDistanceCulling()
        {
            Camera cam = ResolveActiveMainCamera();
            if (cam == null || _isHeadlessMode || _qualityLevel >= 2)
            {
                RestoreAllCulledFauna();
                return;
            }

            Vector3 camPos = cam.transform.position;
            bool anyCulledNow = false;
            for (int i = 0; i < _flockList.Count; i++)
            {
                HabitatFlockRuntime flock = _flockList[i];
                FaunaMemberState[] members = flock.Members;
                int count = members.Length;
                ResolveFlockCullRadii(flock, out float showM, out float hideM);
                float showSq = showM * showM;
                float hideSq = hideM * hideM;
                float zoneOuterShow = showM + flock.PatrolRadiusM + 4.0f;
                float zoneOuterHide = hideM + flock.PatrolRadiusM + 4.0f;
                float distSq = (flock.TargetCenter - camPos).sqrMagnitude;

                bool zoneCulled = (!flock.CullStateInitialized || !flock.IsSubtreeVisible)
                    ? distSq > zoneOuterShow * zoneOuterShow
                    : distSq > zoneOuterHide * zoneOuterHide;
                flock.CullStateInitialized = true;

                if (zoneCulled)
                {
                    DeactivateFlockMembers(flock);
                    anyCulledNow = true;
                    continue;
                }

                flock.IsSubtreeVisible = true;
                for (int m = 0; m < count; m++)
                {
                    ref FaunaMemberState st = ref members[m];
                    if (st.Root == null) continue;
                    UpdateMemberDistanceCulling(ref st, camPos, showSq, hideSq);
                    if (st.IsDistanceCulled)
                    {
                        anyCulledNow = true;
                    }
                }
            }
            _anyDistanceCulled = anyCulledNow;
        }

        private void RestoreAllCulledFauna()
        {
            if (!_anyDistanceCulled)
            {
                return;
            }
            _anyDistanceCulled = false;
            for (int i = 0; i < _flockList.Count; i++)
            {
                RestoreFlockMembers(_flockList[i]);
            }
        }

        private static void DeactivateFlockMembers(HabitatFlockRuntime flock)
        {
            if (!flock.IsSubtreeVisible)
            {
                return;
            }
            flock.IsSubtreeVisible = false;
            FaunaMemberState[] members = flock.Members;
            for (int m = 0; m < members.Length; m++)
            {
                ref FaunaMemberState st = ref members[m];
                st.CullStateInitialized = true;
                if (!st.IsDistanceCulled)
                {
                    st.IsDistanceCulled = true;
                    if (st.Root != null)
                    {
                        st.Root.gameObject.SetActive(false);
                    }
                }
            }
        }

        private static void RestoreFlockMembers(HabitatFlockRuntime flock)
        {
            flock.IsSubtreeVisible = true;
            FaunaMemberState[] members = flock.Members;
            for (int m = 0; m < members.Length; m++)
            {
                ref FaunaMemberState st = ref members[m];
                if (st.IsDistanceCulled)
                {
                    st.IsDistanceCulled = false;
                    if (st.Root != null)
                    {
                        st.Root.gameObject.SetActive(true);
                    }
                }
            }
        }

        private static void UpdateMemberDistanceCulling(ref FaunaMemberState st, Vector3 camPos, float showSq, float hideSq)
        {
            float mDistSq = (st.Root.position - camPos).sqrMagnitude;
            bool wantCulled;
            if (!st.CullStateInitialized)
            {
                st.CullStateInitialized = true;
                wantCulled = mDistSq > showSq;
            }
            else if (st.IsDistanceCulled)
            {
                wantCulled = mDistSq > showSq;
            }
            else
            {
                wantCulled = mDistSq > hideSq;
            }

            if (wantCulled != st.IsDistanceCulled)
            {
                st.IsDistanceCulled = wantCulled;
                st.Root.gameObject.SetActive(!wantCulled);
            }
        }

        private void StepHoneybeeSwarm(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            float dayFactor = Shader.GetGlobalFloat(IdDayFactor);
            if (dayFactor <= 0.001f)
            {
                dayFactor = 1.0f;
            }
            bool nightRest = dayFactor < 0.20f;
            bool isHiveSwarm = st.SubKind == 1;

            // 3D C-infinity Lissajous figure-8 orbits around hollowed-log beehive entrances (-578, 67.5, -244) or meadow wildflowers!
            float subClusterAng = (index % 4) * (Mathf.PI * 0.5f) + 0.35f;
            float clusterR = isHiveSwarm ? (0.45f + (index % 3) * 0.55f) : (flock.PatrolRadiusM * (0.28f + (index % 4) * 0.18f));
            float anchorX = flock.TargetCenter.x + Mathf.Cos(subClusterAng) * clusterR;
            float anchorZ = flock.TargetCenter.z + Mathf.Sin(subClusterAng) * (clusterR * 0.85f);

            float actScale = nightRest ? 0.14f : 1.0f;
            float fx = 1.45f + (index % 3) * 0.38f;
            float fy = 2.05f + (index % 4) * 0.42f;
            float fz = 1.68f + ((index + 1) % 3) * 0.36f;

            float rx = (isHiveSwarm ? (0.28f + (index % 3) * 0.20f) : (0.42f + (index % 3) * 0.32f)) * actScale;
            float ry = (isHiveSwarm ? 0.22f : 0.26f) * actScale;
            float rz = (isHiveSwarm ? (0.28f + ((index + 2) % 3) * 0.20f) : (0.42f + ((index + 1) % 3) * 0.32f)) * actScale;

            float ph = st.PhaseSeed * 2.4f;
            float tx = t * fx + ph;
            float ty = t * fy + ph * 1.7f;
            float tz = t * fz + ph * 0.65f;

            float wx = anchorX + Mathf.Sin(tx) * rx;
            float wz = anchorZ + Mathf.Cos(tz) * rz;

            float baseHoverY = flock.TargetCenter.y;
            if (_heightSampler != null)
            {
                float terrY = _heightSampler.SampleTerrainHeight(wx, wz);
                float waterY = _heightSampler.SampleWaterSurfaceY(wx, wz);
                float safeGround = Mathf.Max(terrY, waterY + 0.35f);
                // Hive swarm hovers at the elevated hollowed-log apiary cradles (~67.5m); meadow swarm hovers over wildflower blossoms!
                baseHoverY = isHiveSwarm
                    ? Mathf.Max(flock.TargetCenter.y, safeGround + 1.18f) + ((index % 3) - 1) * 0.18f
                    : safeGround + 0.58f + (index % 3) * 0.22f;
            }
            float wy = baseHoverY + Mathf.Sin(ty) * ry;

            // Analytic Lissajous velocity tangent for silky heading alignment
            float vx = Mathf.Cos(tx) * rx * fx;
            float vy = Mathf.Cos(ty) * ry * fy * 0.45f;
            float vz = -Mathf.Sin(tz) * rz * fz;

            if (vx * vx + vz * vz > 1e-6f)
            {
                float targetYaw = Mathf.Atan2(vx, vz);
                st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 12.0f, dt);
            }
            float horizSpeed = Mathf.Sqrt(vx * vx + vz * vz);
            float targetPitch = horizSpeed > 1e-4f ? Mathf.Clamp(-Mathf.Atan2(vy, horizSpeed) * Mathf.Rad2Deg, -24f, 24f) : 0f;
            st.SmoothedPitchDeg = ExpDamp(st.SmoothedPitchDeg, targetPitch, 10.0f, dt);

            st.Root.SetPositionAndRotation(
                new Vector3(wx, wy, wz),
                Quaternion.Euler(st.SmoothedPitchDeg, st.SmoothedYawRad * Mathf.Rad2Deg, Mathf.Sin(tx * 1.5f) * 10f));

            // High-frequency buzzing Ghibli bee wingbeat (~44 Hz)
            float wingDeg = nightRest
                ? 18.0f
                : (26.0f + Mathf.Sin(t * 276.0f + st.PhaseSeed * 7.3f) * 48.0f);
            if (st.LeftWing != null) st.LeftWing.localRotation = Quaternion.Euler(0f, 0f, -wingDeg);
            if (st.RightWing != null) st.RightWing.localRotation = Quaternion.Euler(0f, 0f, wingDeg);
        }

        private void StepSoaringBird(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            bool isSwallow = st.SubKind == 2;
            float radius = flock.PatrolRadiusM * st.RadiusScale;
            float angVel = (flock.SpeedMps * st.SpeedScale) / Mathf.Max(8.0f, radius);
            st.OrbitPhase = Mathf.Repeat(st.OrbitPhase + angVel * dt, Mathf.PI * 2.0f);

            // Lissajous / agile river-skimming figure-8 trajectory
            float a = st.OrbitPhase;
            float prevA = a - angVel * Mathf.Max(0.016f, dt);
            float fig8Scale = isSwallow ? 0.34f : 0.22f;
            float wx = flock.TargetCenter.x + Mathf.Cos(a) * radius + Mathf.Sin(a * 2.0f + st.PhaseSeed) * (radius * fig8Scale);
            float wz = flock.TargetCenter.z + Mathf.Sin(a) * (radius * 0.82f) + Mathf.Cos(a * 2.0f + st.PhaseSeed) * (radius * 0.22f);

            float prevX = flock.TargetCenter.x + Mathf.Cos(prevA) * radius + Mathf.Sin(prevA * 2.0f + st.PhaseSeed) * (radius * fig8Scale);
            float prevZ = flock.TargetCenter.z + Mathf.Sin(prevA) * (radius * 0.82f) + Mathf.Cos(prevA * 2.0f + st.PhaseSeed) * (radius * 0.22f);

            float baseSurfaceY = flock.TargetCenter.y;
            if (_heightSampler != null)
            {
                baseSurfaceY = Mathf.Max(
                    _heightSampler.SampleTerrainHeight(wx, wz),
                    _heightSampler.SampleWaterSurfaceY(wx, wz));
            }
            float swoopAmp = isSwallow ? 1.35f : 2.4f;
            float swoopFreq = isSwallow ? 2.15f : 1.25f;
            float thermalWave = Mathf.Sin(t * swoopFreq + st.PhaseSeed) * swoopAmp;
            float wy = baseSurfaceY + flock.BaseAltitudeOffsetM + (index % 4) * (isSwallow ? 0.85f : 1.6f) + thermalWave;

            float dx = wx - prevX;
            float dz = wz - prevZ;
            float targetYaw = (dx * dx + dz * dz) > 1e-6f ? Mathf.Atan2(dx, dz) : st.SmoothedYawRad;
            float yawDelta = Mathf.Atan2(Mathf.Sin(targetYaw - st.SmoothedYawRad), Mathf.Cos(targetYaw - st.SmoothedYawRad));
            float yawRate = yawDelta / Mathf.Max(0.016f, dt);

            st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, isSwallow ? 7.5f : 5.5f, dt);
            float targetBankRoll = Mathf.Clamp(-yawRate * (isSwallow ? 22.0f : 16.0f), -36.0f, 36.0f);
            float targetPitch = Mathf.Clamp(-Mathf.Cos(t * swoopFreq + st.PhaseSeed) * (isSwallow ? 8.5f : 5.5f), -14f, 14f);
            st.SmoothedRollDeg = ExpDamp(st.SmoothedRollDeg, targetBankRoll, 5.8f, dt);
            st.SmoothedPitchDeg = ExpDamp(st.SmoothedPitchDeg, targetPitch, 5.2f, dt);

            Vector3 nextPos = Vector3.Lerp(st.Root.position, new Vector3(wx, wy, wz), 1.0f - Mathf.Exp(-6.0f * dt));
            Quaternion nextRot = Quaternion.Euler(st.SmoothedPitchDeg, st.SmoothedYawRad * Mathf.Rad2Deg, st.SmoothedRollDeg);
            st.Root.SetPositionAndRotation(nextPos, nextRot);

            // Flap-and-glide cycle: brisk 3-beat darting wingbeats on swallows vs serene thermal soaring on egrets
            float cycleFreq = isSwallow ? 0.72f : 0.42f;
            float flapHz = isSwallow ? 14.5f : 8.4f;
            float cycle = Mathf.Repeat(t * cycleFreq + st.PhaseSeed * 0.37f, 1.0f);
            float flapEnvelope = cycle < 0.46f ? Mathf.Sin((cycle / 0.46f) * Mathf.PI) : 0.0f;
            float flapAngleDeg = flapEnvelope > 0.01f
                ? Mathf.Sin(t * flapHz + st.PhaseSeed * 2.1f) * (isSwallow ? 38.0f : 34.0f) * flapEnvelope
                : (isSwallow ? -4.0f : 6.5f) + Mathf.Sin(t * 2.0f + st.PhaseSeed) * 2.2f;

            if (st.LeftWing != null) st.LeftWing.localRotation = Quaternion.Euler(0f, 0f, flapAngleDeg);
            if (st.RightWing != null) st.RightWing.localRotation = Quaternion.Euler(0f, 0f, -flapAngleDeg);
        }

        private void StepWadingEgret(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            // 4-phase Sông Gâm shoreline hunting cycle (~7.4s period, desynchronized per egret):
            //   [0.00..0.52) Stealth wading stalk -> [0.52..0.68) S-neck coil ->
            //   [0.68..0.76) Ballistic fish-spear strike -> [0.76..1.00) Head-toss minnow swallow & lookout!
            float cycle = Mathf.Repeat(t * 0.135f + st.PhaseSeed * 0.41f, 1.0f);
            bool walking = cycle < 0.52f;

            Vector3 prevPos = st.Root.position;
            if (walking)
            {
                st.OrbitPhase = Mathf.Repeat(st.OrbitPhase + dt * 0.24f * st.SpeedScale, Mathf.PI * 2.0f);
            }

            float wanderR = Mathf.Min(5.5f, flock.PatrolRadiusM * 0.25f);
            float wx = st.AnchorXZ.x + Mathf.Cos(st.OrbitPhase) * wanderR;
            float wz = st.AnchorXZ.z + Mathf.Sin(st.OrbitPhase) * (wanderR * 0.65f);
            float wy = st.AnchorXZ.y;

            float waterSurfaceY = wy + 0.08f;
            if (_heightSampler != null)
            {
                float bedY = _heightSampler.SampleTerrainHeight(wx, wz);
                waterSurfaceY = _heightSampler.SampleWaterSurfaceY(wx, wz);
                wy = Mathf.Clamp(bedY, waterSurfaceY - 0.18f, bedY);
            }

            float targetYaw = st.OrbitPhase + Mathf.PI * 0.5f;
            st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 4.2f, dt);

            Vector3 nextPos = Vector3.Lerp(prevPos, new Vector3(wx, wy, wz), 1.0f - Mathf.Exp(-4.5f * dt));
            float moveDist = Vector2.Distance(new Vector2(nextPos.x, nextPos.z), new Vector2(prevPos.x, prevPos.z));

            // Articulated wading stilt legs (high-stepping stealth stalk when moving, planted during strike!)
            float targetGait = walking ? Mathf.Clamp01((moveDist / Mathf.Max(0.001f, dt)) / 0.45f) : 0f;
            st.GaitBlend = ExpDamp(st.GaitBlend, targetGait, 8.0f, dt);
            if (walking)
            {
                st.WalkPhase = Mathf.Repeat(st.WalkPhase + (moveDist / 0.38f) * Mathf.PI * 2.0f, Mathf.PI * 2.0f);
            }
            float legSwing = Mathf.Sin(st.WalkPhase) * 26.0f * st.GaitBlend;
            if (st.LegBL != null) st.LegBL.localRotation = Quaternion.Euler(legSwing, 0f, 0f);
            if (st.LegBR != null) st.LegBR.localRotation = Quaternion.Euler(-legSwing, 0f, 0f);

            // 2-joint S-curve neck strike choreography
            float bodyPitchTarget = 0f;
            float neckLowerPitchTarget = 6f;
            float headUpperPitchTarget = -4f;
            float neckYawDeg = 0f;
            bool showMinnow = false;

            if (walking)
            {
                neckLowerPitchTarget = 8f + Mathf.Sin(st.WalkPhase * 2f) * 4.5f * st.GaitBlend;
                headUpperPitchTarget = -6f - Mathf.Sin(st.WalkPhase * 2f) * 3.5f * st.GaitBlend;
                neckYawDeg = Mathf.Sin(t * 1.3f + index) * 8f;
            }
            else if (cycle < 0.68f)
            {
                // S-neck coil: draw lower neck back while aiming dagger beak keenly at shallow water
                float u = (cycle - 0.52f) / 0.16f;
                float coil = u * u * (3f - 2f * u);
                bodyPitchTarget = coil * 6f;
                neckLowerPitchTarget = Mathf.Lerp(8f, -24f, coil);
                headUpperPitchTarget = Mathf.Lerp(-6f, 40f, coil);
            }
            else if (cycle < 0.76f)
            {
                // Lightning fish-spear strike!
                float u = (cycle - 0.68f) / 0.08f;
                float strike = Mathf.Sin(u * Mathf.PI * 0.82f);
                bodyPitchTarget = 14f * strike;
                neckLowerPitchTarget = Mathf.Lerp(-24f, 68f, strike);
                headUpperPitchTarget = Mathf.Lerp(40f, 22f, strike);
                showMinnow = u > 0.55f;
            }
            else
            {
                // Triumphant head-toss minnow swallow & alert shoreline lookout
                float u = (cycle - 0.76f) / 0.24f;
                float toss = Mathf.Sin(Mathf.Clamp01(u * 1.8f) * Mathf.PI);
                bodyPitchTarget = Mathf.Lerp(6f, 0f, u);
                neckLowerPitchTarget = Mathf.Lerp(24f, 4f, u) - toss * 16f;
                headUpperPitchTarget = Mathf.Lerp(12f, -4f, u) - toss * 26f;
                neckYawDeg = u > 0.55f ? Mathf.Sin((u - 0.55f) * 10f) * 14f : 0f;
                showMinnow = u < 0.48f;
            }

            float dampRate = (cycle >= 0.66f && cycle < 0.80f) ? 26.0f : 8.5f;
            st.SmoothedPitchDeg = ExpDamp(st.SmoothedPitchDeg, bodyPitchTarget, dampRate, dt);
            st.SmoothedNeckPitchDeg = ExpDamp(st.SmoothedNeckPitchDeg, neckLowerPitchTarget, dampRate, dt);
            st.SmoothedRollDeg = ExpDamp(st.SmoothedRollDeg, headUpperPitchTarget, dampRate, dt);

            st.Root.SetPositionAndRotation(nextPos, Quaternion.Euler(st.SmoothedPitchDeg, st.SmoothedYawRad * Mathf.Rad2Deg, 0f));

            if (st.NeckHead != null)
            {
                st.NeckHead.localRotation = Quaternion.Euler(st.SmoothedNeckPitchDeg, neckYawDeg, 0f);
            }
            if (st.UpperHeadBeak != null)
            {
                st.UpperHeadBeak.localRotation = Quaternion.Euler(st.SmoothedRollDeg, 0f, 0f);
            }
            if (st.PreyMinnow != null)
            {
                st.PreyMinnow.localScale = showMinnow ? Vector3.one : Vector3.zero;
            }

            // Folded wings tucked sleekly backward (-Z) along sides (slight balance flick during strike!)
            float strikeWingFlick = (cycle >= 0.68f && cycle < 0.78f) ? 16f : 0f;
            if (st.LeftWing != null) st.LeftWing.localRotation = Quaternion.Euler(0f, -82f + strikeWingFlick, 14f - strikeWingFlick * 1.4f);
            if (st.RightWing != null) st.RightWing.localRotation = Quaternion.Euler(0f, 82f - strikeWingFlick, -14f + strikeWingFlick * 1.4f);

            // Zero-GC concentric shallow-water wading ripples & ballistic fish-spear strike splash ring!
            float wadeDepth = waterSurfaceY - nextPos.y;
            bool inShallowWater = wadeDepth > -0.04f;
            float rippleY = Mathf.Clamp(wadeDepth + 0.022f, 0.015f, 0.34f);
            Quaternion levelRippleRot = Quaternion.Euler(-st.SmoothedPitchDeg, 0f, 0f);
            if (st.WadingRipple != null)
            {
                if (inShallowWater)
                {
                    float anklePulse = 0.78f + 0.28f * Mathf.Abs(Mathf.Sin(st.WalkPhase + st.PhaseSeed)) * (0.35f + 0.65f * st.GaitBlend);
                    st.WadingRipple.localPosition = new Vector3(0f, rippleY, 0f);
                    st.WadingRipple.localRotation = levelRippleRot;
                    st.WadingRipple.localScale = new Vector3(anklePulse, 1f, anklePulse);
                }
                else
                {
                    st.WadingRipple.localScale = Vector3.zero;
                }
            }
            if (st.StrikeRipple != null)
            {
                if (inShallowWater && cycle >= 0.69f && cycle < 0.94f)
                {
                    float su = (cycle - 0.69f) / 0.25f;
                    float splashR = Mathf.Lerp(0.32f, 1.58f, su) * (1.0f - su * 0.28f);
                    st.StrikeRipple.localPosition = new Vector3(0f, rippleY, 0.48f);
                    st.StrikeRipple.localRotation = levelRippleRot;
                    st.StrikeRipple.localScale = su < 0.92f ? new Vector3(splashR, 1f, splashR) : Vector3.zero;
                }
                else
                {
                    st.StrikeRipple.localScale = Vector3.zero;
                }
            }
        }

        private void StepSwimmingWaterfowl(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            float radius = flock.PatrolRadiusM * 0.72f;
            float angVel = flock.SpeedMps / Mathf.Max(8.0f, radius);
            float leaderAng = t * angVel;
            float rank = (index + 1) / 2;
            float side = (index % 2 == 1) ? -1.0f : 1.0f;
            float memberAng = index == 0 ? leaderAng : leaderAng - rank * 0.14f;

            Vector3 center = st.AnchorXZ;
            float baseR = radius + (index == 0 ? 0f : side * rank * 1.45f);
            float wx = center.x + Mathf.Cos(memberAng) * baseR;
            float wz = center.z + Mathf.Sin(memberAng) * baseR;

            float waterY = _heightSampler != null
                ? _heightSampler.SampleWaterSurfaceY(wx, wz)
                : flock.TargetCenter.y;
            float bobY = Mathf.Sin(t * 2.8f + st.PhaseSeed) * 0.035f;

            Vector3 tangent = new Vector3(-Mathf.Sin(memberAng), 0f, Mathf.Cos(memberAng));
            float targetYaw = Mathf.Atan2(tangent.x, tangent.z);
            st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 5.5f, dt);
            float roll = Mathf.Sin(t * 2.4f + st.PhaseSeed) * 2.8f;

            Vector3 nextPos = Vector3.Lerp(st.Root.position, new Vector3(wx, waterY + 0.03f + bobY, wz), 1.0f - Mathf.Exp(-5.0f * dt));
            st.Root.SetPositionAndRotation(nextPos, Quaternion.Euler(0f, st.SmoothedYawRad * Mathf.Rad2Deg, roll));

            if (st.WadingRipple != null)
            {
                float wakePulse = 0.88f + 0.16f * Mathf.Sin(t * 4.2f + st.PhaseSeed);
                st.WadingRipple.localPosition = new Vector3(0f, -0.012f - bobY * 0.6f, -0.06f);
                st.WadingRipple.localRotation = Quaternion.Euler(0f, 0f, -roll);
                st.WadingRipple.localScale = new Vector3(wakePulse, 1f, wakePulse * 1.25f);
            }
        }

        private void StepAquaticFish(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            float radius = flock.PatrolRadiusM * st.RadiusScale;
            float angVel = (flock.SpeedMps * st.SpeedScale) / Mathf.Max(6.0f, radius);
            st.OrbitPhase = Mathf.Repeat(st.OrbitPhase + angVel * dt, Mathf.PI * 2.0f);

            float wx = st.AnchorXZ.x + Mathf.Cos(st.OrbitPhase) * radius;
            float wz = st.AnchorXZ.z + Mathf.Sin(st.OrbitPhase) * (radius * 0.85f);
            float waterY = _heightSampler != null
                ? _heightSampler.SampleWaterSurfaceY(wx, wz)
                : flock.TargetCenter.y + 0.35f;
            float wy = waterY - 0.30f + Mathf.Sin(t * 2.1f + index) * 0.06f;

            Vector3 tangent = new Vector3(-Mathf.Sin(st.OrbitPhase), 0f, Mathf.Cos(st.OrbitPhase) * 0.85f);
            float swimWiggleRad = Mathf.Sin(t * 8.5f + st.PhaseSeed * 3.0f) * 0.16f;
            float targetYaw = Mathf.Atan2(tangent.x, tangent.z) + swimWiggleRad;
            st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 9.0f, dt);

            Vector3 nextPos = Vector3.Lerp(st.Root.position, new Vector3(wx, wy, wz), 1.0f - Mathf.Exp(-6.5f * dt));
            st.Root.SetPositionAndRotation(nextPos, Quaternion.Euler(0f, st.SmoothedYawRad * Mathf.Rad2Deg, 0f));
        }

        private void StepGrazingTerrestrial(
            HabitatFlockRuntime flock,
            FaunaMemberState[] members,
            ref FaunaMemberState st,
            int index,
            float t,
            float dt)
        {
            Vector3 cur = st.Root.position;
            float wx;
            float wz;
            bool isGrazingPause;
            bool isTrotting = false;
            Vector3 moveTangent;

            // Mother-calf herding: Nghé Con calf stays alongside its Trâu Mẹ mother and trots to catch up if separated!
            if (st.MotherIndex >= 0 && st.MotherIndex < members.Length && members[st.MotherIndex].Root != null)
            {
                Transform momTr = members[st.MotherIndex].Root;
                Vector3 momPos = momTr.position;
                Vector3 momFwd = momTr.forward;
                Vector3 momRight = momTr.right;

                float wanderSway = Mathf.Sin(t * 0.38f + st.PhaseSeed) * 0.45f;
                Vector3 targetSlot = momPos - momRight * (1.28f + wanderSway) - momFwd * 1.15f;
                float dxMom = targetSlot.x - cur.x;
                float dzMom = targetSlot.z - cur.z;
                float distToSlot = Mathf.Sqrt(dxMom * dxMom + dzMom * dzMom);

                isGrazingPause = distToSlot < 0.55f && (Mathf.Repeat(t * 0.11f + st.PhaseSeed * 0.3f, 1.0f) >= 0.48f);
                isTrotting = distToSlot > 2.4f;

                if (!isGrazingPause && distToSlot > 0.08f)
                {
                    float calfSpeed = isTrotting ? 2.55f : 1.25f;
                    float stepM = Mathf.Min(distToSlot, calfSpeed * dt);
                    wx = cur.x + (dxMom / distToSlot) * stepM;
                    wz = cur.z + (dzMom / distToSlot) * stepM;
                    moveTangent = new Vector3(dxMom / distToSlot, 0f, dzMom / distToSlot);
                }
                else
                {
                    wx = cur.x;
                    wz = cur.z;
                    moveTangent = new Vector3(momFwd.x, 0f, momFwd.z);
                    if (moveTangent.sqrMagnitude < 1e-4f) moveTangent = Vector3.forward;
                    else moveTangent.Normalize();
                }
            }
            else
            {
                float grazeWindow = Mathf.Repeat(t * 0.095f + st.PhaseSeed * 0.33f, 1.0f);
                isGrazingPause = grazeWindow >= 0.58f;

                float radius = flock.PatrolRadiusM * st.RadiusScale;
                if (!isGrazingPause)
                {
                    float walkSpeed = Mathf.Clamp(flock.SpeedMps * 0.48f * st.SpeedScale, 0.65f, 2.35f);
                    isTrotting = walkSpeed > 1.75f;
                    float angVel = walkSpeed / Mathf.Max(5.5f, radius);
                    st.OrbitPhase = Mathf.Repeat(st.OrbitPhase + angVel * dt, Mathf.PI * 2.0f);
                }

                float targetX;
                float targetZ;
                if (flock.PatrolWaypoints != null && flock.PatrolWaypoints.Length >= 2)
                {
                    float u = st.OrbitPhase / (Mathf.PI * 2.0f);
                    float fIdx = u * flock.PatrolWaypoints.Length;
                    int i0 = Mathf.Clamp(Mathf.FloorToInt(fIdx) % flock.PatrolWaypoints.Length, 0, flock.PatrolWaypoints.Length - 1);
                    int i1 = (i0 + 1) % flock.PatrolWaypoints.Length;
                    float frac = fIdx - Mathf.Floor(fIdx);
                    Vector3 wpA = flock.PatrolWaypoints[i0];
                    Vector3 wpB = flock.PatrolWaypoints[i1];
                    targetX = wpA.x + (wpB.x - wpA.x) * frac;
                    targetZ = wpA.z + (wpB.z - wpA.z) * frac;
                    moveTangent = new Vector3(wpB.x - wpA.x, 0f, wpB.z - wpA.z);
                }
                else
                {
                    targetX = st.AnchorXZ.x + Mathf.Cos(st.OrbitPhase) * radius;
                    targetZ = st.AnchorXZ.z + Mathf.Sin(st.OrbitPhase) * (radius * 0.78f);
                    moveTangent = new Vector3(-Mathf.Sin(st.OrbitPhase), 0f, Mathf.Cos(st.OrbitPhase) * 0.78f);
                }
                float lerpAlpha = 1.0f - Mathf.Exp(-4.2f * dt);
                wx = Mathf.Lerp(cur.x, targetX, lerpAlpha);
                wz = Mathf.Lerp(cur.z, targetZ, lerpAlpha);

                if (moveTangent.sqrMagnitude > 1e-6f) moveTangent.Normalize();
                else moveTangent = Vector3.forward;
            }

            float wy = flock.TargetCenter.y;
            float slopePitchDeg = 0f;
            if (_heightSampler != null)
            {
                float groundY = _heightSampler.SampleTerrainHeight(wx, wz);
                float waterY = _heightSampler.SampleWaterSurfaceY(wx, wz);
                if (groundY < waterY + 0.25f)
                {
                    wx = Mathf.Lerp(wx, st.AnchorXZ.x, 0.65f);
                    wz = Mathf.Lerp(wz, st.AnchorXZ.z, 0.65f);
                    groundY = Mathf.Max(waterY + 0.25f, _heightSampler.SampleTerrainHeight(wx, wz));
                }
                wy = groundY;

                float hFront = _heightSampler.SampleTerrainHeight(wx + moveTangent.x * 0.8f, wz + moveTangent.z * 0.8f);
                float hBack = _heightSampler.SampleTerrainHeight(wx - moveTangent.x * 0.8f, wz - moveTangent.z * 0.8f);
                slopePitchDeg = Mathf.Clamp(-Mathf.Atan2(hFront - hBack, 1.6f) * Mathf.Rad2Deg, -18f, 18f);
            }

            float stepDX = wx - cur.x;
            float stepDZ = wz - cur.z;
            float stepHoriz = Mathf.Sqrt(stepDX * stepDX + stepDZ * stepDZ);
            float actualSpeed = stepHoriz / Mathf.Max(0.001f, dt);

            if (!isGrazingPause && stepHoriz > 0.0005f)
            {
                float targetYaw = Mathf.Atan2(stepDX, stepDZ);
                st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 4.5f, dt);
            }

            // 1. Distance-locked 4-limb quadruped gait (4-beat lateral walk or 2-beat diagonal trot!)
            float targetGaitBlend = isGrazingPause ? 0f : Mathf.Clamp01(actualSpeed / 0.55f);
            st.GaitBlend = ExpDamp(st.GaitBlend, targetGaitBlend, 7.5f, dt);
            if (stepHoriz > 0.0001f)
            {
                st.WalkPhase = Mathf.Repeat(
                    st.WalkPhase + (stepHoriz / Mathf.Max(0.28f, st.StrideLengthM)) * Mathf.PI * 2.0f,
                    Mathf.PI * 2.0f);
            }

            float pFL = st.WalkPhase;
            float pBR = isTrotting ? pFL : (pFL + Mathf.PI * 0.5f);
            float pFR = pFL + Mathf.PI;
            float pBL = isTrotting ? pFR : (pFL + Mathf.PI * 1.5f);

            float amp = st.SwingAmpDeg * (isTrotting ? 1.22f : 1.0f) * st.GaitBlend;
            // Relaxed asymmetric foreleg stance (+4 / -4 deg) during tranquil grazing
            float grazeRestStance = (1.0f - st.GaitBlend) * 4.5f;

            if (st.LegFL != null) st.LegFL.localRotation = Quaternion.Euler(EvaluateQuadrupedLimbPitch(pFL, amp) + grazeRestStance, 0f, 0f);
            if (st.LegFR != null) st.LegFR.localRotation = Quaternion.Euler(EvaluateQuadrupedLimbPitch(pFR, amp) - grazeRestStance, 0f, 0f);
            if (st.LegBL != null) st.LegBL.localRotation = Quaternion.Euler(EvaluateQuadrupedLimbPitch(pBL, amp * 0.92f), 0f, 0f);
            if (st.LegBR != null) st.LegBR.localRotation = Quaternion.Euler(EvaluateQuadrupedLimbPitch(pBR, amp * 0.92f), 0f, 0f);

            // Subtle vertical stride bob while keeping all 4 hooves grounded on terrain slope!
            float strideBobY = Mathf.Abs(Mathf.Sin(pFL)) * 0.018f * st.GaitBlend;
            st.SmoothedPitchDeg = ExpDamp(st.SmoothedPitchDeg, slopePitchDeg, 5.5f, dt);
            float bodyRollDeg = Mathf.Sin(pFL) * 1.4f * st.GaitBlend;

            st.Root.SetPositionAndRotation(
                new Vector3(wx, wy + strideBobY, wz),
                Quaternion.Euler(st.SmoothedPitchDeg, st.SmoothedYawRad * Mathf.Rad2Deg, bodyRollDeg));

            // 2. Articulated NeckHead grazing dip & rhythmic meadow nibbling (body stays level on all 4 hooves!)
            if (st.NeckHead != null)
            {
                float targetNeckPitch = isGrazingPause
                    ? (st.GrazeNeckPitchDeg + Mathf.Sin(t * 3.6f + index * 1.7f) * 4.5f)
                    : (Mathf.Sin(pFL * 2.0f - 0.4f) * 3.8f * st.GaitBlend);
                st.SmoothedNeckPitchDeg = ExpDamp(st.SmoothedNeckPitchDeg, targetNeckPitch, 6.2f, dt);

                float browseYaw = isGrazingPause
                    ? Mathf.Sin(t * 0.85f + st.PhaseSeed * 2.1f) * 11.0f
                    : Mathf.Sin(t * 0.55f + st.PhaseSeed) * 4.0f;
                st.NeckHead.localRotation = Quaternion.Euler(st.SmoothedNeckPitchDeg, browseYaw, 0f);
            }

            // 3. Expressive Tail swish + periodic brisk fly-flick!
            if (st.Tail != null)
            {
                float flickGate = Mathf.Repeat(t * 0.28f + st.PhaseSeed * 0.53f, 1.0f);
                float tailSwishZ = flickGate > 0.84f
                    ? Mathf.Sin((flickGate - 0.84f) / 0.16f * Mathf.PI * 4.0f) * 26.0f
                    : Mathf.Sin(t * 2.4f + st.PhaseSeed) * 11.0f;
                float tailLiftX = -6.0f - st.GaitBlend * 8.0f;
                st.Tail.localRotation = Quaternion.Euler(tailLiftX, 0f, tailSwishZ);
            }

            // 4. Symbiotic White Cattle Egret perched on adult buffalo's spine: gentle stride counter-balance & head scan!
            if (st.PerchedBird != null)
            {
                float counterPitch = -st.SmoothedPitchDeg * 0.45f + Mathf.Sin(pFL * 2.0f) * 2.8f * st.GaitBlend;
                float counterRoll = -bodyRollDeg * 0.8f;
                st.PerchedBird.localRotation = Quaternion.Euler(counterPitch, Mathf.Sin(t * 0.42f + st.PhaseSeed) * 14f, counterRoll);

                if (st.PerchedBirdNeck != null)
                {
                    float egretLookYaw = Mathf.Sin(t * 0.95f + st.PhaseSeed * 1.9f) * 24.0f;
                    float egretBobPitch = -Mathf.Sin(pFL * 2.0f) * 4.5f * st.GaitBlend + Mathf.Sin(t * 1.7f + index) * 4.0f;
                    st.PerchedBirdNeck.localRotation = Quaternion.Euler(egretBobPitch, egretLookYaw, 0f);
                }

                float balanceFlutter = Mathf.Repeat(t * 0.19f + st.PhaseSeed, 1.0f) > 0.90f
                    ? Mathf.Abs(Mathf.Sin(t * 18.0f)) * 28.0f
                    : 0f;
                if (st.PerchedWingL != null) st.PerchedWingL.localRotation = Quaternion.Euler(0f, -82f + balanceFlutter * 1.8f, 14f - balanceFlutter * 1.3f);
                if (st.PerchedWingR != null) st.PerchedWingR.localRotation = Quaternion.Euler(0f,  82f - balanceFlutter * 1.8f, -14f + balanceFlutter * 1.3f);
            }
        }

        private static float EvaluateQuadrupedLimbPitch(float phaseRad, float swingAmpDeg)
        {
            // Asymmetric protraction/retraction wave for crisp natural hoof swing & stance push-off
            float s = Mathf.Sin(phaseRad);
            float liftHarmonic = Mathf.Sin(phaseRad * 2.0f) * 0.16f;
            return -(s + liftHarmonic) * swingAmpDeg;
        }

        private Vector3 ResolveSafeHabitatAnchor(
            Vector3 zoneCenter,
            float patrolRadiusM,
            FaunaBehaviorKind behavior,
            int memberIndex,
            int totalMembers)
        {
            if (_heightSampler == null || behavior == FaunaBehaviorKind.BuzzingHoneybee)
            {
                return zoneCenter;
            }

            float halfW = _heightSampler.WorldWidthM * 0.5f - 20f;
            float halfD = _heightSampler.WorldDepthM * 0.5f - 20f;

            if (behavior == FaunaBehaviorKind.WadingShoreline)
            {
                float startAng = (memberIndex / (float)Mathf.Max(1, totalMembers)) * Mathf.PI * 2.0f;
                for (float r = 4f; r <= 76f; r += 4f)
                {
                    for (int k = 0; k < 20; k++)
                    {
                        float ang = startAng + (k / 20.0f) * Mathf.PI * 2.0f;
                        float sx = Mathf.Clamp(zoneCenter.x + Mathf.Cos(ang) * r, -halfW, halfW);
                        float sz = Mathf.Clamp(zoneCenter.z + Mathf.Sin(ang) * r, -halfD, halfD);
                        float bedY = _heightSampler.SampleTerrainHeight(sx, sz);
                        float waterY = _heightSampler.SampleWaterSurfaceY(sx, sz);
                        if (bedY >= waterY - 0.30f && bedY <= waterY + 0.55f)
                        {
                            return new Vector3(sx, Mathf.Max(bedY, waterY - 0.16f), sz);
                        }
                    }
                }
            }
            else if (behavior == FaunaBehaviorKind.SwimmingWaterfowl || behavior == FaunaBehaviorKind.AquaticFishSchool)
            {
                bool wantReservoir = zoneCenter.y > (_heightSampler.ReservoirWaterY + _heightSampler.TailraceWaterY) * 0.5f;
                float waterY = wantReservoir ? _heightSampler.ReservoirWaterY : _heightSampler.TailraceWaterY;
                if (_heightSampler.IsUpstreamOfDam(zoneCenter.x, zoneCenter.z) == wantReservoir &&
                    (waterY - _heightSampler.SampleTerrainHeight(zoneCenter.x, zoneCenter.z)) >= 1.4f)
                {
                    return new Vector3(zoneCenter.x, waterY, zoneCenter.z);
                }

                for (float r = 10f; r <= 180f; r += 10f)
                {
                    for (int k = 0; k < 24; k++)
                    {
                        float ang = (k / 24.0f) * Mathf.PI * 2.0f;
                        float sx = Mathf.Clamp(zoneCenter.x + Mathf.Cos(ang) * r, -halfW, halfW);
                        float sz = Mathf.Clamp(zoneCenter.z + Mathf.Sin(ang) * r, -halfD, halfD);
                        if (_heightSampler.IsUpstreamOfDam(sx, sz) == wantReservoir &&
                            (waterY - _heightSampler.SampleTerrainHeight(sx, sz)) >= 1.5f)
                        {
                            return new Vector3(sx, waterY, sz);
                        }
                    }
                }
            }
            else if (behavior == FaunaBehaviorKind.GrazingTerrestrial)
            {
                float bedY = _heightSampler.SampleTerrainHeight(zoneCenter.x, zoneCenter.z);
                float waterY = _heightSampler.SampleWaterSurfaceY(zoneCenter.x, zoneCenter.z);
                if (bedY > waterY + 0.8f)
                {
                    return new Vector3(zoneCenter.x, bedY, zoneCenter.z);
                }
                for (float r = 8f; r <= 96f; r += 8f)
                {
                    for (int k = 0; k < 16; k++)
                    {
                        float ang = (k / 16.0f) * Mathf.PI * 2.0f;
                        float sx = Mathf.Clamp(zoneCenter.x + Mathf.Cos(ang) * r, -halfW, halfW);
                        float sz = Mathf.Clamp(zoneCenter.z + Mathf.Sin(ang) * r, -halfD, halfD);
                        float h = _heightSampler.SampleTerrainHeight(sx, sz);
                        if (h > _heightSampler.SampleWaterSurfaceY(sx, sz) + 1.0f)
                        {
                            return new Vector3(sx, h, sz);
                        }
                    }
                }
            }

            return zoneCenter;
        }

        private Vector3 ComputeInitialMemberPosition(
            Vector3 anchor,
            Vector3 zoneCenter,
            float patrolR,
            FaunaBehaviorKind behavior,
            float baseAltOffset,
            float initPhase,
            float radiusScale,
            int index,
            bool isHiveBeeSwarm)
        {
            if (behavior == FaunaBehaviorKind.WadingShoreline)
            {
                return anchor;
            }
            if (behavior == FaunaBehaviorKind.BuzzingHoneybee)
            {
                float subR = isHiveBeeSwarm ? 0.65f : (patrolR * 0.45f);
                float bx = zoneCenter.x + Mathf.Cos(initPhase) * subR;
                float bz = zoneCenter.z + Mathf.Sin(initPhase) * subR;
                float by = zoneCenter.y;
                if (_heightSampler != null && !isHiveBeeSwarm)
                {
                    by = _heightSampler.SampleTerrainHeight(bx, bz) + 0.72f;
                }
                return new Vector3(bx, by, bz);
            }

            float r = patrolR * radiusScale;
            float wx = anchor.x + Mathf.Cos(initPhase) * r;
            float wz = anchor.z + Mathf.Sin(initPhase) * (r * 0.8f);
            float wy = zoneCenter.y;
            if (_heightSampler != null)
            {
                float terrY = _heightSampler.SampleTerrainHeight(wx, wz);
                float waterY = _heightSampler.SampleWaterSurfaceY(wx, wz);
                if (behavior == FaunaBehaviorKind.FlutteringButterfly)
                {
                    wy = Mathf.Max(terrY, waterY) + 1.15f + (index % 3) * 0.32f;
                }
                else if (behavior == FaunaBehaviorKind.SoaringAerial)
                {
                    wy = Mathf.Max(terrY, waterY) + baseAltOffset + (index % 4) * 1.5f;
                }
                else if (behavior == FaunaBehaviorKind.SwimmingWaterfowl)
                {
                    wy = waterY + 0.03f;
                }
                else if (behavior == FaunaBehaviorKind.AquaticFishSchool)
                {
                    wy = waterY - 0.30f;
                }
                else
                {
                    wy = terrY;
                }
            }
            return new Vector3(wx, wy, wz);
        }

        private static FaunaBehaviorKind ClassifyBehavior(EcologicalZoneManifest z)
        {
            string hay = $"{z.zone_id} {z.species_name} {z.habitat_type} {z.prefab_key}".ToLowerInvariant();
            if (hay.Contains("honeybee") || hay.Contains("apis") || hay.Contains("ong mật") || hay.Contains("beehive"))
            {
                return FaunaBehaviorKind.BuzzingHoneybee;
            }
            if (hay.Contains("butterfly") || hay.Contains("papilio") || hay.Contains("bướm"))
            {
                return FaunaBehaviorKind.FlutteringButterfly;
            }
            // Check terrestrial quadrupeds BEFORE bird/egret/fish branches so "Water Buffalo ... & Cattle Egret" stays terrestrial!
            if (hay.Contains("buffalo") || hay.Contains("trâu") ||
                hay.Contains("deer") || hay.Contains("hươu") ||
                hay.Contains("horse") || hay.Contains("ngựa") ||
                hay.Contains("goat") || hay.Contains("dê") ||
                hay.Contains("monkey") || hay.Contains("voọc") ||
                hay.Contains("dog") || hay.Contains("chó"))
            {
                return FaunaBehaviorKind.GrazingTerrestrial;
            }
            if ((hay.Contains("carp") || hay.Contains("fish") || hay.Contains("cá ")) && !hay.Contains("kingfisher"))
            {
                return FaunaBehaviorKind.AquaticFishSchool;
            }
            if (hay.Contains("duck") || hay.Contains("mallard") || hay.Contains("waterfowl") || hay.Contains("swimming"))
            {
                return FaunaBehaviorKind.SwimmingWaterfowl;
            }
            if (hay.Contains("wading") || (hay.Contains("egret") && hay.Contains("shore")))
            {
                return FaunaBehaviorKind.WadingShoreline;
            }
            if (hay.Contains("soaring") || hay.Contains("flying") || hay.Contains("bird") ||
                hay.Contains("egret") || hay.Contains("swallow") || hay.Contains("chim én") || hay.Contains("kingfisher"))
            {
                return FaunaBehaviorKind.SoaringAerial;
            }
            return FaunaBehaviorKind.GrazingTerrestrial;
        }

        private void StepFlutteringButterfly(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            int pairIdx = index >> 1;
            float mateSign = (index & 1) == 0 ? -1.0f : 1.0f;
            float dayFactor = Shader.GetGlobalFloat(IdDayFactor);
            if (dayFactor <= 0.001f)
            {
                dayFactor = 1.0f;
            }
            bool nocturnalRest = dayFactor < 0.24f;

            float pairBaseAng = t * (0.26f + (pairIdx % 3) * 0.05f) + pairIdx * 1.57f;
            float pairR = flock.PatrolRadiusM * (0.36f + (pairIdx % 4) * 0.14f);
            float cx = flock.TargetCenter.x + Mathf.Cos(pairBaseAng) * pairR + Mathf.Sin(pairBaseAng * 2.0f + pairIdx) * 1.8f;
            float cz = flock.TargetCenter.z + Mathf.Sin(pairBaseAng) * (pairR * 0.84f) + Mathf.Cos(pairBaseAng * 2.0f + pairIdx) * 1.5f;

            float spiralAng = nocturnalRest ? pairIdx * 1.2f : (t * 2.85f + pairIdx * 2.1f);
            float spiralR = nocturnalRest ? 0.12f : (0.19f + Mathf.Sin(t * 1.4f + pairIdx) * 0.05f);
            float wx = cx + Mathf.Cos(spiralAng) * spiralR * mateSign;
            float wz = cz + Mathf.Sin(spiralAng) * spiralR * mateSign;

            float groundY = flock.TargetCenter.y;
            if (_heightSampler != null)
            {
                groundY = Mathf.Max(
                    _heightSampler.SampleTerrainHeight(wx, wz),
                    _heightSampler.SampleWaterSurfaceY(wx, wz) + 0.35f);
            }

            float hoverY = nocturnalRest
                ? 0.34f
                : (1.05f + (pairIdx % 3) * 0.28f
                    + Mathf.Sin(t * 3.7f + st.PhaseSeed) * 0.26f
                    + Mathf.Cos(t * 6.4f + index * 1.3f) * 0.09f);
            float wy = groundY + hoverY;

            Vector3 prevPos = st.Root.position;
            Vector3 nextPos = Vector3.Lerp(prevPos, new Vector3(wx, wy, wz), 1.0f - Mathf.Exp(-7.5f * dt));
            Vector3 vel = nextPos - prevPos;
            if (vel.x * vel.x + vel.z * vel.z > 1e-6f)
            {
                float targetYaw = Mathf.Atan2(vel.x, vel.z);
                st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 8.5f, dt);
            }
            float bankRoll = nocturnalRest ? 0f : Mathf.Sin(t * 3.2f + st.PhaseSeed) * 14.0f;
            float bobPitch = nocturnalRest ? -8f : Mathf.Sin(t * 5.1f + index) * 9.0f;
            st.Root.SetPositionAndRotation(nextPos, Quaternion.Euler(bobPitch, st.SmoothedYawRad * Mathf.Rad2Deg, bankRoll));

            float wingDeg;
            if (nocturnalRest)
            {
                wingDeg = 76.0f + Mathf.Sin(t * 0.9f + index) * 3.0f;
            }
            else
            {
                float flutterGate = Mathf.Repeat(t * 0.65f + st.PhaseSeed * 0.29f, 1.0f);
                wingDeg = flutterGate < 0.82f
                    ? 12.0f + Mathf.Sin(t * 68.0f + st.PhaseSeed * 3.1f) * 54.0f
                    : 16.0f + Mathf.Sin(t * 4.2f + index) * 5.0f;
            }

            if (st.LeftWing != null) st.LeftWing.localRotation = Quaternion.Euler(0f, 0f, -wingDeg);
            if (st.RightWing != null) st.RightWing.localRotation = Quaternion.Euler(0f, 0f, wingDeg);
        }

        private static bool IsVertexColorAlbedoMaterial(Material mat)
        {
            return mat != null
                && mat.HasProperty("_UseVertexColorAlbedo")
                && mat.GetFloat("_UseVertexColorAlbedo") > 0.5f;
        }

        private void OnDestroy()
        {
            if (_cachedRuntimeMat != null)
            {
                if (Application.isPlaying)
                {
                    Destroy(_cachedRuntimeMat);
                }
                else
                {
                    DestroyImmediate(_cachedRuntimeMat);
                }
                _cachedRuntimeMat = null;
            }
        }

        private Material ResolveSharedGouacheMaterial()
        {
            if (IsVertexColorAlbedoMaterial(vertexColorFallbackMaterial))
            {
                if (vertexColorFallbackMaterial.enableInstancing)
                {
                    vertexColorFallbackMaterial.enableInstancing = false;
                }
                return vertexColorFallbackMaterial;
            }
            if (egretPrefab != null)
            {
                MeshRenderer r = egretPrefab.GetComponentInChildren<MeshRenderer>();
                if (r != null && IsVertexColorAlbedoMaterial(r.sharedMaterial))
                {
                    if (r.sharedMaterial.enableInstancing) r.sharedMaterial.enableInstancing = false;
                    return r.sharedMaterial;
                }
            }
            if (buffaloPrefab != null)
            {
                MeshRenderer r = buffaloPrefab.GetComponentInChildren<MeshRenderer>();
                if (r != null && IsVertexColorAlbedoMaterial(r.sharedMaterial))
                {
                    if (r.sharedMaterial.enableInstancing) r.sharedMaterial.enableInstancing = false;
                    return r.sharedMaterial;
                }
            }
            if (_cachedRuntimeMat != null)
            {
                return _cachedRuntimeMat;
            }
            Shader sh = Shader.Find("FreeGuy/GhibliGouacheLit")
                ?? Shader.Find("Universal Render Pipeline/Lit")
                ?? Shader.Find("Standard")
                ?? Shader.Find("Sprites/Default");
            if (sh == null) return null;
            _cachedRuntimeMat = new Material(sh) { name = "Runtime_FaunaGouacheMat", enableInstancing = false };
            if (_cachedRuntimeMat.HasProperty("_UseVertexColorAlbedo"))
            {
                _cachedRuntimeMat.SetFloat("_UseVertexColorAlbedo", 1.0f);
            }
            return _cachedRuntimeMat;
        }

        private static void AttachMeshPart(GameObject go, Mesh mesh, Material mat, bool castShadows)
        {
            if (go == null || mesh == null || mat == null) return;
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            MeshRenderer mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.SetPropertyBlock(null);
            mr.shadowCastingMode = castShadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
            mr.receiveShadows = true;
        }

        private static Transform CreateArticulatedPart(
            Transform parent,
            string partName,
            Vector3 localPivot,
            Mesh mesh,
            Material mat,
            bool castShadows)
        {
            GameObject go = new GameObject(partName);
            go.transform.SetParent(parent, worldPositionStays: false);
            go.transform.localPosition = localPivot;
            go.transform.localRotation = Quaternion.identity;
            AttachMeshPart(go, mesh, mat, castShadows);
            return go.transform;
        }

        // =====================================================================
        // Articulated Avian, Honeybee & Butterfly Synthesizers
        // =====================================================================

        private GameObject BuildGoldenHoneybeeObject(Material mat, int memberIndex, ref FaunaMemberState state)
        {
            if (_sharedHoneybeeBodyMesh == null)
            {
                Color32 darkHead   = GhibliMeshBuilder.Hex("#2b1c14");
                Color32 fuzzThorax = GhibliMeshBuilder.Hex("#df9826");
                Color32 goldBand   = GhibliMeshBuilder.Hex("#f7be38", nightGlow: 16);
                Color32 chocStripe = GhibliMeshBuilder.Hex("#362216");
                Color32 ivoryWing  = GhibliMeshBuilder.Hex("#fffdf5", nightGlow: 12);

                // Plump Studio Ghibli forest honeybee: dark head + fuzzy amber thorax + 3 golden/chocolate abdomen stripes!
                GhibliMeshBuilder body = new GhibliMeshBuilder();
                body.AddBox(new Vector3(0f, 0.002f, 0.036f), new Vector3(0.028f, 0.026f, 0.024f), darkHead);
                body.AddCylinderY(new Vector3(0f, 0f, 0.004f), 0.032f, 0.020f, 0.019f, 8, fuzzThorax, Quaternion.Euler(90f, 0f, 0f));
                body.AddCylinderY(new Vector3(0f, 0f, -0.014f), 0.016f, 0.022f, 0.023f, 8, goldBand, Quaternion.Euler(90f, 0f, 0f));
                body.AddCylinderY(new Vector3(0f, 0f, -0.028f), 0.013f, 0.023f, 0.021f, 8, chocStripe, Quaternion.Euler(90f, 0f, 0f));
                body.AddCylinderY(new Vector3(0f, 0f, -0.041f), 0.013f, 0.021f, 0.017f, 8, goldBand, Quaternion.Euler(90f, 0f, 0f));
                body.AddCylinderY(new Vector3(0f, 0f, -0.052f), 0.011f, 0.017f, 0.006f, 7, chocStripe, Quaternion.Euler(90f, 0f, 0f));
                _sharedHoneybeeBodyMesh = body.ToMesh("RuntimeGhibliHoneybeeBody_Mesh");

                for (int side = -1; side <= 1; side += 2)
                {
                    GhibliMeshBuilder w = new GhibliMeshBuilder();
                    w.AddBox(new Vector3(side * 0.026f, 0.002f, -0.004f), new Vector3(0.048f, 0.004f, 0.024f), ivoryWing, Quaternion.Euler(0f, side * 14f, 0f));
                    if (side < 0) _sharedHoneybeeWingLMesh = w.ToMesh("RuntimeGhibliHoneybeeWingL_Mesh");
                    else _sharedHoneybeeWingRMesh = w.ToMesh("RuntimeGhibliHoneybeeWingR_Mesh");
                }
            }

            GameObject root = new GameObject("GhibliHoneybee");
            root.transform.SetParent(transform, worldPositionStays: false);
            AttachMeshPart(root, _sharedHoneybeeBodyMesh, mat, castShadows: false);

            state.LeftWing = CreateArticulatedPart(root.transform, "WingLeft", new Vector3(-0.008f, 0.014f, 0.010f), _sharedHoneybeeWingLMesh, mat, false);
            state.RightWing = CreateArticulatedPart(root.transform, "WingRight", new Vector3(0.008f, 0.014f, 0.010f), _sharedHoneybeeWingRMesh, mat, false);

            float sc = 1.05f + (memberIndex % 3) * 0.14f;
            root.transform.localScale = Vector3.one * sc;
            return root;
        }

        private static Mesh GetOrCreateWadingRippleMesh()
        {
            if (_sharedWadingRippleMesh != null) return _sharedWadingRippleMesh;

            OrganicFaunaSculptor s = new OrganicFaunaSculptor();
            Color32 innerFoam = GhibliMeshBuilder.Hex("#eefaf7");
            Color32 outerJade = GhibliMeshBuilder.Hex("#78ddd0");
            s.AddHorizontalRippleRing(0.11f, 0.155f, innerFoam, 20);
            s.AddHorizontalRippleRing(0.24f, 0.285f, outerJade, 24);
            _sharedWadingRippleMesh = s.ToMesh("RuntimeFaunaWadingRipple_Mesh");
            return _sharedWadingRippleMesh;
        }

        private static void EnsureWadingEgretMeshes()
        {
            if (_sharedWadingEgretBodyMesh != null) return;

            Color32 ivoryPlumage = GhibliMeshBuilder.Hex("#faf9f4");
            Color32 shadowPlume  = GhibliMeshBuilder.Hex("#e4e8ee");
            Color32 beakGold     = GhibliMeshBuilder.Hex("#e8a526");
            Color32 legSlate     = GhibliMeshBuilder.Hex("#475159");
            Color32 toeYellow    = GhibliMeshBuilder.Hex("#d4b43b");
            Color32 silverFish   = GhibliMeshBuilder.Hex("#dce6ef");

            // 1. Smooth teardrop wading egret body
            OrganicFaunaSculptor body = new OrganicFaunaSculptor();
            body.AddAnatomicalLoft(
                new[]
                {
                    new LoftStation(new Vector3(0f, 0.43f, -0.36f), 0.025f, 0.020f, 0.018f, shadowPlume, shadowPlume),
                    new LoftStation(new Vector3(0f, 0.44f, -0.22f), 0.075f, 0.055f, 0.055f, ivoryPlumage, shadowPlume),
                    new LoftStation(new Vector3(0f, 0.44f, -0.04f), 0.128f, 0.105f, 0.115f, ivoryPlumage, shadowPlume),
                    new LoftStation(new Vector3(0f, 0.45f,  0.14f), 0.136f, 0.115f, 0.120f, ivoryPlumage, shadowPlume),
                    new LoftStation(new Vector3(0f, 0.46f,  0.27f), 0.088f, 0.082f, 0.085f, ivoryPlumage, shadowPlume),
                    new LoftStation(new Vector3(0f, 0.47f,  0.34f), 0.036f, 0.038f, 0.038f, ivoryPlumage, ivoryPlumage)
                },
                14);
            _sharedWadingEgretBodyMesh = body.ToMesh("RuntimeWadingEgretBody_Mesh");

            // 2. Smooth lower S-curve neck segment (pivots at breast (0, 0.46, 0.24) up to (0, 0.24, -0.05))
            OrganicFaunaSculptor neckLo = new OrganicFaunaSculptor();
            neckLo.AddSmoothSweptTube(
                new[]
                {
                    new Vector3(0f, -0.03f, -0.02f),
                    new Vector3(0f,  0.05f,  0.03f),
                    new Vector3(0f,  0.15f,  0.02f),
                    new Vector3(0f,  0.25f, -0.05f)
                },
                new[] { new Vector2(0.054f, 0.056f), new Vector2(0.046f, 0.048f), new Vector2(0.041f, 0.042f), new Vector2(0.038f, 0.038f) },
                new[] { ivoryPlumage, ivoryPlumage, ivoryPlumage, ivoryPlumage },
                10);
            _sharedWadingEgretNeckLowerMesh = neckLo.ToMesh("RuntimeWadingEgretNeckLo_Mesh");

            // 3. Smooth upper S-curve neck + rounded head + occipital plume + golden dagger beak (pivots at (0, 0.24, -0.05))
            OrganicFaunaSculptor headBeak = new OrganicFaunaSculptor();
            headBeak.AddSmoothSweptTube(
                new[]
                {
                    new Vector3(0f, -0.02f,  0.00f),
                    new Vector3(0f,  0.07f,  0.02f),
                    new Vector3(0f,  0.14f,  0.09f)
                },
                new[] { new Vector2(0.038f, 0.038f), new Vector2(0.035f, 0.036f), new Vector2(0.036f, 0.036f) },
                new[] { ivoryPlumage, ivoryPlumage, ivoryPlumage },
                10);
            headBeak.AddSmoothEllipsoid(new Vector3(0f, 0.145f, 0.125f), new Vector3(0.042f, 0.040f, 0.056f), 6, 10, shadowPlume, ivoryPlumage);
            AppendSmoothCreatureEyes(headBeak, 0.036f, 0.152f, 0.142f, 0.011f);
            headBeak.AddSmoothSweptTube(
                new[] { new Vector3(0f, 0.165f, 0.08f), new Vector3(0f, 0.185f, 0.01f), new Vector3(0f, 0.195f, -0.06f) },
                new[] { new Vector2(0.012f, 0.010f), new Vector2(0.008f, 0.007f), new Vector2(0.003f, 0.003f) },
                new[] { ivoryPlumage, ivoryPlumage, shadowPlume },
                6);
            headBeak.AddSmoothSweptTube(
                new[] { new Vector3(0f, 0.138f, 0.165f), new Vector3(0f, 0.125f, 0.30f), new Vector3(0f, 0.112f, 0.42f) },
                new[] { new Vector2(0.024f, 0.022f), new Vector2(0.013f, 0.012f), new Vector2(0.003f, 0.003f) },
                new[] { beakGold, beakGold, beakGold },
                8);
            _sharedWadingEgretHeadBeakMesh = headBeak.ToMesh("RuntimeWadingEgretHeadBeak_Mesh");

            // 4. Articulated wading stilt leg (pivots at hip y = 0.41 -> yellow wading toes flush at y = -0.41)
            OrganicFaunaSculptor leg = new OrganicFaunaSculptor();
            leg.AddSmoothSweptTube(
                new[]
                {
                    new Vector3(0f,  0.03f,  0.00f),
                    new Vector3(0f, -0.18f, -0.03f),
                    new Vector3(0f, -0.40f,  0.01f)
                },
                new[] { new Vector2(0.022f, 0.024f), new Vector2(0.016f, 0.017f), new Vector2(0.013f, 0.013f) },
                new[] { legSlate, legSlate, legSlate },
                7);
            for (int tIdx = -1; tIdx <= 1; tIdx++)
            {
                float yaw = tIdx * 24f;
                Vector3 dir = Quaternion.Euler(0f, yaw, 0f) * Vector3.forward;
                leg.AddSmoothSweptTube(
                    new[] { new Vector3(0f, -0.404f, 0.01f), new Vector3(0f, -0.406f, 0.01f) + dir * 0.078f },
                    new[] { new Vector2(0.008f, 0.006f), new Vector2(0.005f, 0.004f) },
                    new[] { toeYellow, toeYellow },
                    5);
            }
            _sharedWadingEgretLegMesh = leg.ToMesh("RuntimeWadingEgretLeg_Mesh");

            // 5. Rounded cambered wings & silver prey minnow
            for (int side = -1; side <= 1; side += 2)
            {
                OrganicFaunaSculptor w = new OrganicFaunaSculptor();
                w.AddSmoothSweptTube(
                    new[]
                    {
                        new Vector3(side * 0.02f, 0f,  0.03f),
                        new Vector3(side * 0.34f, 0.01f,  0.01f),
                        new Vector3(side * 0.68f, 0.005f, -0.03f),
                        new Vector3(side * 0.90f, 0f, -0.08f)
                    },
                    new[] { new Vector2(0.14f, 0.024f), new Vector2(0.15f, 0.020f), new Vector2(0.11f, 0.014f), new Vector2(0.035f, 0.008f) },
                    new[] { ivoryPlumage, GhibliMeshBuilder.Hex("#ffffff"), ivoryPlumage, shadowPlume },
                    10);
                if (side < 0) _sharedWadingEgretWingLMesh = w.ToMesh("RuntimeWadingEgretWingL_Mesh");
                else _sharedWadingEgretWingRMesh = w.ToMesh("RuntimeWadingEgretWingR_Mesh");
            }

            OrganicFaunaSculptor fish = new OrganicFaunaSculptor();
            fish.AddSmoothEllipsoid(Vector3.zero, new Vector3(0.065f, 0.016f, 0.011f), 5, 8, silverFish, silverFish);
            fish.AddSmoothEllipsoid(new Vector3(0.072f, 0f, 0f), new Vector3(0.022f, 0.018f, 0.004f), 4, 6, silverFish, silverFish);
            _sharedPreyMinnowMesh = fish.ToMesh("RuntimePreyMinnow_Mesh");
        }

        private static GameObject BuildArticulatedWadingEgretObject(
            Material mat,
            Transform parent,
            int memberIndex,
            ref FaunaMemberState state)
        {
            EnsureWadingEgretMeshes();

            GameObject root = new GameObject("WadingWhiteEgret");
            root.transform.SetParent(parent, worldPositionStays: false);
            AttachMeshPart(root, _sharedWadingEgretBodyMesh, mat, castShadows: true);

            state.LegBL = CreateArticulatedPart(root.transform, "LegBL", new Vector3(-0.052f, 0.41f, -0.02f), _sharedWadingEgretLegMesh, mat, true);
            state.LegBR = CreateArticulatedPart(root.transform, "LegBR", new Vector3( 0.052f, 0.41f, -0.02f), _sharedWadingEgretLegMesh, mat, true);
            state.LeftWing = CreateArticulatedPart(root.transform, "WingLeft", new Vector3(-0.105f, 0.46f, 0.04f), _sharedWadingEgretWingLMesh, mat, false);
            state.RightWing = CreateArticulatedPart(root.transform, "WingRight", new Vector3(0.105f, 0.46f, 0.04f), _sharedWadingEgretWingRMesh, mat, false);
            if (state.LeftWing != null) state.LeftWing.localRotation = Quaternion.Euler(0f, -82f, 14f);
            if (state.RightWing != null) state.RightWing.localRotation = Quaternion.Euler(0f,  82f, -14f);

            state.NeckHead = CreateArticulatedPart(root.transform, "NeckHead", new Vector3(0f, 0.46f, 0.24f), _sharedWadingEgretNeckLowerMesh, mat, true);
            state.UpperHeadBeak = CreateArticulatedPart(state.NeckHead, "UpperHeadBeak", new Vector3(0f, 0.24f, -0.05f), _sharedWadingEgretHeadBeakMesh, mat, true);
            state.PreyMinnow = CreateArticulatedPart(state.UpperHeadBeak, "PreyMinnow", new Vector3(0f, 0.11f, 0.36f), _sharedPreyMinnowMesh, mat, false);
            if (state.PreyMinnow != null) state.PreyMinnow.localScale = Vector3.zero;

            Mesh rippleMesh = GetOrCreateWadingRippleMesh();
            state.WadingRipple = CreateArticulatedPart(root.transform, "WadingRipple", new Vector3(0f, 0.04f, 0f), rippleMesh, mat, false);
            state.StrikeRipple = CreateArticulatedPart(root.transform, "StrikeRipple", new Vector3(0f, 0.04f, 0.48f), rippleMesh, mat, false);
            if (state.StrikeRipple != null) state.StrikeRipple.localScale = Vector3.zero;

            float sc = 0.94f + (memberIndex % 3) * 0.07f;
            root.transform.localScale = Vector3.one * sc;
            return root;
        }

        private static void EnsurePerchedCattleEgretMeshes()
        {
            if (_sharedPerchedEgretBodyMesh != null) return;

            Color32 ivory = GhibliMeshBuilder.Hex("#fcfbf7");
            Color32 plumeShade = GhibliMeshBuilder.Hex("#e5e8ee");
            Color32 buffCrown = GhibliMeshBuilder.Hex("#f4dfb6");
            Color32 beakGold = GhibliMeshBuilder.Hex("#e8a526");
            Color32 legYellow = GhibliMeshBuilder.Hex("#636b48");

            // Plump rounded Studio Ghibli Cattle Egret (Cò Trắng) body & dainty gripping legs
            OrganicFaunaSculptor b = new OrganicFaunaSculptor();
            b.AddAnatomicalLoft(
                new[]
                {
                    new LoftStation(new Vector3(0f, 0.29f, -0.26f), 0.022f, 0.018f, 0.016f, plumeShade, plumeShade),
                    new LoftStation(new Vector3(0f, 0.31f, -0.14f), 0.068f, 0.052f, 0.052f, ivory, plumeShade),
                    new LoftStation(new Vector3(0f, 0.33f,  0.00f), 0.104f, 0.088f, 0.095f, ivory, plumeShade),
                    new LoftStation(new Vector3(0f, 0.34f,  0.12f), 0.098f, 0.085f, 0.090f, ivory, plumeShade),
                    new LoftStation(new Vector3(0f, 0.35f,  0.20f), 0.052f, 0.052f, 0.052f, ivory, ivory)
                },
                14);
            foreach (float lx in new[] { -0.042f, 0.042f })
            {
                b.AddSmoothSweptTube(
                    new[] { new Vector3(lx, 0.28f, 0.00f), new Vector3(lx, 0.14f, -0.015f), new Vector3(lx, 0.005f, 0.005f) },
                    new[] { new Vector2(0.018f, 0.018f), new Vector2(0.012f, 0.012f), new Vector2(0.010f, 0.010f) },
                    new[] { legYellow, legYellow, legYellow },
                    6);
                b.AddSmoothSweptTube(
                    new[] { new Vector3(lx, 0.008f, -0.02f), new Vector3(lx, 0.006f, 0.055f) },
                    new[] { new Vector2(0.012f, 0.006f), new Vector2(0.008f, 0.005f) },
                    new[] { legYellow, legYellow },
                    5);
            }
            _sharedPerchedEgretBodyMesh = b.ToMesh("RuntimePerchedCattleEgretBody_Mesh");

            // Graceful S-tucked cattle egret neck, warm buff breeding crown tint & tapered golden beak
            OrganicFaunaSculptor nh = new OrganicFaunaSculptor();
            nh.AddSmoothSweptTube(
                new[]
                {
                    new Vector3(0f, -0.02f,  0.00f),
                    new Vector3(0f,  0.09f, -0.03f),
                    new Vector3(0f,  0.19f,  0.03f)
                },
                new[] { new Vector2(0.042f, 0.044f), new Vector2(0.034f, 0.036f), new Vector2(0.032f, 0.032f) },
                new[] { ivory, ivory, ivory },
                10);
            nh.AddSmoothEllipsoid(new Vector3(0f, 0.215f, 0.058f), new Vector3(0.038f, 0.038f, 0.048f), 6, 10, ivory, buffCrown);
            AppendSmoothCreatureEyes(nh, 0.032f, 0.222f, 0.076f, 0.009f);
            nh.AddSmoothSweptTube(
                new[] { new Vector3(0f, 0.208f, 0.095f), new Vector3(0f, 0.196f, 0.225f) },
                new[] { new Vector2(0.020f, 0.018f), new Vector2(0.003f, 0.003f) },
                new[] { beakGold, beakGold },
                8);
            _sharedPerchedEgretNeckHeadMesh = nh.ToMesh("RuntimePerchedCattleEgretNeck_Mesh");

            // Proportionate teardrop cattle-egret wings (tucked backward along -Z at rest, opening gracefully on balance flutter!)
            for (int side = -1; side <= 1; side += 2)
            {
                OrganicFaunaSculptor w = new OrganicFaunaSculptor();
                w.AddSmoothSweptTube(
                    new[]
                    {
                        new Vector3(side * 0.01f, 0f,  0.01f),
                        new Vector3(side * 0.15f, 0.005f,  0.00f),
                        new Vector3(side * 0.30f, 0f, -0.02f)
                    },
                    new[] { new Vector2(0.075f, 0.018f), new Vector2(0.072f, 0.015f), new Vector2(0.024f, 0.007f) },
                    new[] { ivory, ivory, plumeShade },
                    9);
                if (side < 0) _sharedPerchedEgretWingLMesh = w.ToMesh("RuntimePerchedCattleEgretWingL_Mesh");
                else _sharedPerchedEgretWingRMesh = w.ToMesh("RuntimePerchedCattleEgretWingR_Mesh");
            }
        }

        private GameObject BuildRiverSwallowObject(Material mat, int memberIndex)
        {
            if (_sharedSwallowBodyMesh == null)
            {
                Color32 midnightBlue = GhibliMeshBuilder.Hex("#1f3352");
                Color32 chestnutChin = GhibliMeshBuilder.Hex("#c95432");
                Color32 snowBelly    = GhibliMeshBuilder.Hex("#f5f2e8");
                Color32 beakDark     = GhibliMeshBuilder.Hex("#232830");

                // Sleek aerodynamic Barn/River Swallow: midnight-indigo back, rufous throat, white belly & deeply forked tail streamers!
                GhibliMeshBuilder b = new GhibliMeshBuilder();
                b.AddCylinderY(new Vector3(0f, 0.12f, -0.14f), 0.28f, 0.032f, 0.068f, 7, midnightBlue, Quaternion.Euler(90f, 0f, 0f));
                b.AddBox(new Vector3(0f, 0.095f, -0.01f), new Vector3(0.095f, 0.042f, 0.18f), snowBelly);
                b.AddCylinderY(new Vector3(0f, 0.14f, 0.12f), 0.09f, 0.056f, 0.038f, 7, midnightBlue, Quaternion.Euler(76f, 0f, 0f));
                b.AddBox(new Vector3(0f, 0.12f, 0.15f), new Vector3(0.068f, 0.038f, 0.055f), chestnutChin);
                b.AddCylinderY(new Vector3(0f, 0.14f, 0.19f), 0.065f, 0.018f, 0.003f, 5, beakDark, Quaternion.Euler(92f, 0f, 0f));
                // Signature deeply forked swallow tail streamers (chim én)
                b.AddBox(new Vector3(-0.048f, 0.125f, -0.26f), new Vector3(0.024f, 0.012f, 0.24f), midnightBlue, Quaternion.Euler(0f, -15f, 0f));
                b.AddBox(new Vector3( 0.048f, 0.125f, -0.26f), new Vector3(0.024f, 0.012f, 0.24f), midnightBlue, Quaternion.Euler(0f,  15f, 0f));
                _sharedSwallowBodyMesh = b.ToMesh("RuntimeRiverSwallowBody_Mesh");

                // Long swept-back scimitar crescent swallow wings
                for (int side = -1; side <= 1; side += 2)
                {
                    GhibliMeshBuilder w = new GhibliMeshBuilder();
                    w.AddBox(new Vector3(side * 0.14f, 0f,  0.01f), new Vector3(0.28f, 0.018f, 0.12f), midnightBlue, Quaternion.Euler(0f, side * 14f, 0f));
                    w.AddBox(new Vector3(side * 0.34f, 0f, -0.06f), new Vector3(0.24f, 0.014f, 0.075f), midnightBlue, Quaternion.Euler(0f, side * 28f, 0f));
                    if (side < 0) _sharedSwallowWingLMesh = w.ToMesh("RuntimeRiverSwallowWingL_Mesh");
                    else _sharedSwallowWingRMesh = w.ToMesh("RuntimeRiverSwallowWingR_Mesh");
                }
            }

            GameObject root = new GameObject("RiverSwallow");
            root.transform.SetParent(transform, worldPositionStays: false);
            AttachMeshPart(root, _sharedSwallowBodyMesh, mat, castShadows: false);
            CreateArticulatedPart(root.transform, "WingLeft", new Vector3(-0.05f, 0.14f, 0.03f), _sharedSwallowWingLMesh, mat, false);
            CreateArticulatedPart(root.transform, "WingRight", new Vector3(0.05f, 0.14f, 0.03f), _sharedSwallowWingRMesh, mat, false);

            float sc = 0.94f + (memberIndex % 3) * 0.09f;
            root.transform.localScale = Vector3.one * sc;
            return root;
        }

        private GameObject BuildFallbackBirdObject(Material mat)
        {
            GameObject root = new GameObject("RuntimeEgret");
            root.transform.SetParent(transform, worldPositionStays: false);
            GhibliMeshBuilder body = new GhibliMeshBuilder();
            body.AddBox(new Vector3(0f, 0.4f, 0f), new Vector3(0.28f, 0.22f, 0.62f), GhibliMeshBuilder.Hex("#f7f6f0"));
            body.AddBox(new Vector3(0f, 0.66f, 0.32f), new Vector3(0.10f, 0.36f, 0.10f), GhibliMeshBuilder.Hex("#f7f6f0"));
            body.AddBox(new Vector3(0f, 0.78f, 0.52f), new Vector3(0.06f, 0.06f, 0.32f), GhibliMeshBuilder.Hex("#e3a329"));
            root.AddComponent<MeshFilter>().sharedMesh = body.ToMesh("RuntimeEgretBody");
            root.AddComponent<MeshRenderer>().sharedMaterial = mat;

            GhibliMeshBuilder wL = new GhibliMeshBuilder();
            wL.AddBox(new Vector3(-0.48f, 0f, 0f), new Vector3(0.92f, 0.05f, 0.38f), GhibliMeshBuilder.Hex("#ffffff"));
            GameObject goL = new GameObject("WingLeft");
            goL.transform.SetParent(root.transform, worldPositionStays: false);
            goL.transform.localPosition = new Vector3(-0.12f, 0.46f, 0f);
            goL.AddComponent<MeshFilter>().sharedMesh = wL.ToMesh("RuntimeWingL");
            goL.AddComponent<MeshRenderer>().sharedMaterial = mat;

            GhibliMeshBuilder wR = new GhibliMeshBuilder();
            wR.AddBox(new Vector3(0.48f, 0f, 0f), new Vector3(0.92f, 0.05f, 0.38f), GhibliMeshBuilder.Hex("#ffffff"));
            GameObject goR = new GameObject("WingRight");
            goR.transform.SetParent(root.transform, worldPositionStays: false);
            goR.transform.localPosition = new Vector3(0.12f, 0.46f, 0f);
            goR.AddComponent<MeshFilter>().sharedMesh = wR.ToMesh("RuntimeWingR");
            goR.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return root;
        }

        private static Mesh GetOrCreateDuckMesh()
        {
            if (_sharedDuckMesh != null) return _sharedDuckMesh;
            Color32 bodyBuff  = GhibliMeshBuilder.Hex("#dcd2c3");
            Color32 wingBrown = GhibliMeshBuilder.Hex("#8c735b");
            Color32 headTeal  = GhibliMeshBuilder.Hex("#246f75");
            Color32 neckRing  = GhibliMeshBuilder.Hex("#f7f4ec");
            Color32 billGold  = GhibliMeshBuilder.Hex("#e5a528");

            OrganicFaunaSculptor s = new OrganicFaunaSculptor();
            s.AddAnatomicalLoft(
                new[]
                {
                    new LoftStation(new Vector3(0f, 0.16f, -0.28f), 0.032f, 0.026f, 0.020f, wingBrown, bodyBuff),
                    new LoftStation(new Vector3(0f, 0.13f, -0.14f), 0.125f, 0.088f, 0.075f, wingBrown, bodyBuff),
                    new LoftStation(new Vector3(0f, 0.12f,  0.02f), 0.155f, 0.105f, 0.092f, wingBrown, bodyBuff),
                    new LoftStation(new Vector3(0f, 0.13f,  0.16f), 0.132f, 0.098f, 0.085f, bodyBuff, bodyBuff),
                    new LoftStation(new Vector3(0f, 0.15f,  0.25f), 0.068f, 0.062f, 0.058f, bodyBuff, bodyBuff)
                },
                14);
            s.AddSmoothSweptTube(
                new[] { new Vector3(0f, 0.16f, 0.18f), new Vector3(0f, 0.24f, 0.21f), new Vector3(0f, 0.30f, 0.20f) },
                new[] { new Vector2(0.062f, 0.062f), new Vector2(0.052f, 0.052f), new Vector2(0.055f, 0.055f) },
                new[] { bodyBuff, neckRing, headTeal },
                10);
            s.AddSmoothEllipsoid(new Vector3(0f, 0.32f, 0.22f), new Vector3(0.068f, 0.065f, 0.078f), 6, 10, headTeal, headTeal);
            s.AddSmoothEllipsoid(new Vector3(0f, 0.30f, 0.33f), new Vector3(0.042f, 0.020f, 0.068f), 5, 8, billGold, billGold);
            _sharedDuckMesh = s.ToMesh("RuntimeMallardDuck_Mesh");
            return _sharedDuckMesh;
        }

        private static Mesh GetOrCreateCarpMesh()
        {
            if (_sharedCarpMesh != null) return _sharedCarpMesh;
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(new Vector3(0f, 0f, 0.04f), new Vector3(0.18f, 0.16f, 0.56f), GhibliMeshBuilder.Hex("#e58734"));
            b.AddBox(new Vector3(0f, 0f, -0.32f), new Vector3(0.06f, 0.22f, 0.24f), GhibliMeshBuilder.Hex("#f2b45c"));
            _sharedCarpMesh = b.ToMesh("RuntimeGoldenCarp_Mesh");
            return _sharedCarpMesh;
        }

        private GameObject BuildPapilioButterflyObject(Material mat, int memberIndex)
        {
            if (_sharedButterflyBodyMesh == null)
            {
                Color32 velvetBody  = GhibliMeshBuilder.Hex("#1a242b");
                Color32 wingEdge    = GhibliMeshBuilder.Hex("#182a33");
                Color32 papilioTurq = GhibliMeshBuilder.Hex("#28dfa8", nightGlow: 28);
                Color32 papilioCyan = GhibliMeshBuilder.Hex("#36c7ed", nightGlow: 24);
                Color32 goldSpot    = GhibliMeshBuilder.Hex("#ffe07d", nightGlow: 20);

                GhibliMeshBuilder body = new GhibliMeshBuilder();
                body.AddCylinderY(new Vector3(0f, 0f, -0.07f), 0.14f, 0.014f, 0.018f, 6, velvetBody, Quaternion.Euler(90f, 0f, 0f));
                body.AddTubeAlongPolyline(new[] { new Vector3(-0.008f, 0.01f, 0.06f), new Vector3(-0.045f, 0.055f, 0.12f) }, 0.005f, 0.003f, 4, velvetBody, velvetBody);
                body.AddTubeAlongPolyline(new[] { new Vector3( 0.008f, 0.01f, 0.06f), new Vector3( 0.045f, 0.055f, 0.12f) }, 0.005f, 0.003f, 4, velvetBody, velvetBody);
                _sharedButterflyBodyMesh = body.ToMesh("RuntimePapilioBody_Mesh");

                for (int side = -1; side <= 1; side += 2)
                {
                    GhibliMeshBuilder w = new GhibliMeshBuilder();
                    w.AddBox(new Vector3(side * 0.11f, 0.000f,  0.045f), new Vector3(0.21f, 0.008f, 0.14f), wingEdge, Quaternion.Euler(0f, side * -16f, 0f));
                    w.AddBox(new Vector3(side * 0.095f, 0.004f, 0.040f), new Vector3(0.14f, 0.009f, 0.092f), papilioCyan, Quaternion.Euler(0f, side * -16f, 0f));
                    w.AddBox(new Vector3(side * 0.085f, 0.000f, -0.055f), new Vector3(0.16f, 0.008f, 0.12f), wingEdge, Quaternion.Euler(0f, side * 14f, 0f));
                    w.AddBox(new Vector3(side * 0.078f, 0.005f, -0.050f), new Vector3(0.105f, 0.009f, 0.078f), papilioTurq, Quaternion.Euler(0f, side * 14f, 0f));
                    w.AddBox(new Vector3(side * 0.048f, 0.006f, -0.082f), new Vector3(0.032f, 0.010f, 0.032f), goldSpot);
                    w.AddBox(new Vector3(side * 0.072f, 0.000f, -0.135f), new Vector3(0.024f, 0.007f, 0.068f), wingEdge, Quaternion.Euler(0f, side * 18f, 0f));
                    if (side < 0) _sharedButterflyWingLMesh = w.ToMesh("RuntimePapilioWingL_Mesh");
                    else _sharedButterflyWingRMesh = w.ToMesh("RuntimePapilioWingR_Mesh");
                }
            }

            GameObject root = new GameObject("PapilioButterfly");
            root.transform.SetParent(transform, worldPositionStays: false);
            AttachMeshPart(root, _sharedButterflyBodyMesh, mat, castShadows: false);
            CreateArticulatedPart(root.transform, "WingLeft", new Vector3(-0.012f, 0.006f, 0f), _sharedButterflyWingLMesh, mat, false);
            CreateArticulatedPart(root.transform, "WingRight", new Vector3(0.012f, 0.006f, 0f), _sharedButterflyWingRMesh, mat, false);

            float sc = 0.26f + (memberIndex % 3) * 0.04f;
            root.transform.localScale = Vector3.one * sc;
            return root;
        }

        private GameObject BuildSongbirdObject(Material mat, int memberIndex)
        {
            if (_sharedSongbirdBodyMesh == null)
            {
                Color32 kingfisherTeal = GhibliMeshBuilder.Hex("#24859e");
                Color32 rufousBreast   = GhibliMeshBuilder.Hex("#e07838");
                Color32 creamThroat    = GhibliMeshBuilder.Hex("#f7f2e4");
                Color32 slateBeak      = GhibliMeshBuilder.Hex("#2b333b");

                GhibliMeshBuilder b = new GhibliMeshBuilder();
                b.AddCylinderY(new Vector3(0f, 0.16f, -0.14f), 0.28f, 0.045f, 0.085f, 7, kingfisherTeal, Quaternion.Euler(86f, 0f, 0f));
                b.AddBox(new Vector3(0f, 0.13f, 0.02f), new Vector3(0.12f, 0.08f, 0.18f), rufousBreast);
                b.AddCylinderY(new Vector3(0f, 0.22f, 0.12f), 0.11f, 0.068f, 0.048f, 7, kingfisherTeal, Quaternion.Euler(45f, 0f, 0f));
                b.AddBox(new Vector3(0f, 0.20f, 0.16f), new Vector3(0.08f, 0.05f, 0.06f), creamThroat);
                b.AddCylinderY(new Vector3(0f, 0.23f, 0.20f), 0.13f, 0.022f, 0.004f, 5, slateBeak, Quaternion.Euler(92f, 0f, 0f));
                b.AddBox(new Vector3(-0.035f, 0.16f, -0.22f), new Vector3(0.04f, 0.02f, 0.16f), kingfisherTeal, Quaternion.Euler(0f, -12f, 0f));
                b.AddBox(new Vector3( 0.035f, 0.16f, -0.22f), new Vector3(0.04f, 0.02f, 0.16f), kingfisherTeal, Quaternion.Euler(0f,  12f, 0f));
                _sharedSongbirdBodyMesh = b.ToMesh("RuntimeKingfisherBody_Mesh");

                GhibliMeshBuilder wL = new GhibliMeshBuilder();
                wL.AddBox(new Vector3(-0.16f, 0f, 0f), new Vector3(0.32f, 0.022f, 0.14f), kingfisherTeal, Quaternion.Euler(0f, 10f, 0f));
                _sharedSongbirdWingLMesh = wL.ToMesh("RuntimeKingfisherWingL_Mesh");

                GhibliMeshBuilder wR = new GhibliMeshBuilder();
                wR.AddBox(new Vector3(0.16f, 0f, 0f), new Vector3(0.32f, 0.022f, 0.14f), kingfisherTeal, Quaternion.Euler(0f, -10f, 0f));
                _sharedSongbirdWingRMesh = wR.ToMesh("RuntimeKingfisherWingR_Mesh");
            }

            GameObject root = new GameObject("KingfisherSongbird");
            root.transform.SetParent(transform, worldPositionStays: false);
            AttachMeshPart(root, _sharedSongbirdBodyMesh, mat, castShadows: false);
            CreateArticulatedPart(root.transform, "WingLeft", new Vector3(-0.06f, 0.18f, 0.02f), _sharedSongbirdWingLMesh, mat, false);
            CreateArticulatedPart(root.transform, "WingRight", new Vector3(0.06f, 0.18f, 0.02f), _sharedSongbirdWingRMesh, mat, false);

            float sc = 0.92f + (memberIndex % 3) * 0.10f;
            root.transform.localScale = Vector3.one * sc;
            return root;
        }

        // =====================================================================
        // Articulated 4-Limb + NeckHead + Tail Quadruped Species Kit Builders
        // (Smooth-normal Studio Ghibli / Hayao Miyazaki anatomical lofts!)
        // =====================================================================

        private static Mesh BuildArticulatedLimbMesh(
            string name,
            float pivotHeight,
            float rShoulder,
            float rKnee,
            float rHoof,
            float kneeBendZ,
            Color32 coatCol,
            Color32 hoofCol)
        {
            OrganicFaunaSculptor s = new OrganicFaunaSculptor();
            float hoofH = Mathf.Min(0.11f, pivotHeight * 0.16f);
            Color32 upperShade = GhibliMeshBuilder.ScaleRgb(coatCol, 1.05f);
            Color32 pasternCol = GhibliMeshBuilder.ScaleRgb(coatCol, 0.90f);

            s.AddSmoothSweptTube(
                new[]
                {
                    new Vector3(0f,  rShoulder * 0.72f, -0.01f),
                    new Vector3(0f,  0.02f, 0f),
                    new Vector3(0f, -pivotHeight * 0.28f, kneeBendZ * 0.45f),
                    new Vector3(0f, -pivotHeight * 0.52f, kneeBendZ),
                    new Vector3(0f, -pivotHeight * 0.78f, kneeBendZ * 0.35f + 0.005f),
                    new Vector3(0f, -pivotHeight + hoofH * 0.88f, 0.010f)
                },
                new[]
                {
                    new Vector2(rShoulder * 0.92f, rShoulder * 1.12f),
                    new Vector2(rShoulder,         rShoulder * 1.18f),
                    new Vector2(rShoulder * 0.78f, rShoulder * 0.86f),
                    new Vector2(rKnee * 1.04f,     rKnee * 1.08f),
                    new Vector2(rKnee * 0.82f,     rKnee * 0.84f),
                    new Vector2(rHoof * 0.94f,     rHoof * 0.96f)
                },
                new[] { upperShade, coatCol, coatCol, coatCol, pasternCol, pasternCol },
                10);

            // Smooth rounded cloven/ungulate hoof resting flush at y = -pivotHeight
            s.AddAnatomicalLoft(
                new[]
                {
                    new LoftStation(new Vector3(0f, -pivotHeight + 0.006f, -rHoof * 0.85f), rHoof * 0.55f, hoofH * 0.48f, 0.005f, hoofCol, hoofCol),
                    new LoftStation(new Vector3(0f, -pivotHeight + hoofH * 0.44f, 0.005f),  rHoof * 1.06f, hoofH * 0.56f, hoofH * 0.42f, hoofCol, hoofCol),
                    new LoftStation(new Vector3(0f, -pivotHeight + hoofH * 0.36f, rHoof * 1.05f), rHoof * 0.72f, hoofH * 0.48f, hoofH * 0.34f, hoofCol, hoofCol)
                },
                10);
            return s.ToMesh(name);
        }

        private static void AppendSmoothCreatureEyes(
            OrganicFaunaSculptor s,
            float halfX,
            float y,
            float z,
            float radius = 0.020f)
        {
            Color32 darkEye = GhibliMeshBuilder.Hex("#1b1817");
            Color32 sparkle = GhibliMeshBuilder.Hex("#ffffff");
            for (int side = -1; side <= 1; side += 2)
            {
                Vector3 eyeCenter = new Vector3(side * halfX, y, z);
                s.AddSmoothEllipsoid(eyeCenter, new Vector3(radius * 0.68f, radius, radius * 1.08f), 5, 8, darkEye, darkEye);
                s.AddSmoothEllipsoid(
                    eyeCenter + new Vector3(side * radius * 0.48f, radius * 0.28f, radius * 0.34f),
                    new Vector3(radius * 0.28f, radius * 0.32f, radius * 0.32f),
                    4, 6, sparkle, sparkle);
            }
        }

        private static void AppendSmoothCuppedEar(
            OrganicFaunaSculptor s,
            Vector3 rootPos,
            Vector3 tipPos,
            float earWidth,
            float earDepth,
            Color32 outerHideCol,
            Color32 innerCupCol,
            Vector3 cupForwardOffset)
        {
            Vector3 mid1 = Vector3.Lerp(rootPos, tipPos, 0.38f) - cupForwardOffset * 0.25f;
            Vector3 mid2 = Vector3.Lerp(rootPos, tipPos, 0.74f) - cupForwardOffset * 0.15f;
            s.AddSmoothSweptTube(
                new[] { rootPos, mid1, mid2, tipPos },
                new[]
                {
                    new Vector2(earWidth * 0.55f, earDepth * 0.65f),
                    new Vector2(earWidth * 1.00f, earDepth * 0.75f),
                    new Vector2(earWidth * 0.86f, earDepth * 0.60f),
                    new Vector2(earWidth * 0.24f, earDepth * 0.28f)
                },
                new[] { outerHideCol, outerHideCol, outerHideCol, outerHideCol },
                9);

            // Warm cupped inner ear hollow nestled on the forward-facing pinna concavity
            Vector3 innerStart = Vector3.Lerp(rootPos, tipPos, 0.22f) + cupForwardOffset * 0.55f;
            Vector3 innerMid   = Vector3.Lerp(rootPos, tipPos, 0.58f) + cupForwardOffset * 0.65f;
            Vector3 innerEnd   = Vector3.Lerp(rootPos, tipPos, 0.84f) + cupForwardOffset * 0.45f;
            s.AddSmoothSweptTube(
                new[] { innerStart, innerMid, innerEnd },
                new[]
                {
                    new Vector2(earWidth * 0.42f, earDepth * 0.32f),
                    new Vector2(earWidth * 0.62f, earDepth * 0.34f),
                    new Vector2(earWidth * 0.22f, earDepth * 0.20f)
                },
                new[] { innerCupCol, innerCupCol, innerCupCol },
                8);
        }

        private static void AppendCurvedRibbedBuffaloHorn(
            OrganicFaunaSculptor s,
            float sideSign,
            Color32 hornBaseCol,
            Color32 hornBoneCol,
            Color32 hornTipCol)
        {
            // Authentic wide-swept Vietnamese swamp-buffalo (Trâu Bản Tày) ribbed crescent horn:
            // 16 smooth spline stations with 8 transverse keratin growth ridges (ngấn sừng) along basal 68%!
            Vector3[] anchors =
            {
                new Vector3(sideSign * 0.135f, 0.185f, 0.46f),
                new Vector3(sideSign * 0.360f, 0.195f, 0.41f),
                new Vector3(sideSign * 0.575f, 0.235f, 0.29f),
                new Vector3(sideSign * 0.685f, 0.315f, 0.13f),
                new Vector3(sideSign * 0.635f, 0.405f, -0.01f),
                new Vector3(sideSign * 0.495f, 0.470f, -0.09f)
            };

            const int samples = 16;
            Vector3[] spine = new Vector3[samples];
            Vector2[] radii = new Vector2[samples];
            Color32[] cols = new Color32[samples];

            for (int i = 0; i < samples; i++)
            {
                float u = i / (float)(samples - 1);
                float segF = u * (anchors.Length - 1);
                int idx0 = Mathf.Clamp(Mathf.FloorToInt(segF), 0, anchors.Length - 2);
                float lt = segF - idx0;
                Vector3 pPrev = anchors[Mathf.Max(0, idx0 - 1)];
                Vector3 p0 = anchors[idx0];
                Vector3 p1 = anchors[idx0 + 1];
                Vector3 pNext = anchors[Mathf.Min(anchors.Length - 1, idx0 + 2)];

                // Catmull-Rom smooth 3D crescent interpolation
                float t2 = lt * lt;
                float t3 = t2 * lt;
                spine[i] = 0.5f * (
                    (2f * p0) +
                    (-pPrev + p1) * lt +
                    (2f * pPrev - 5f * p0 + 4f * p1 - pNext) * t2 +
                    (-pPrev + 3f * p0 - 3f * p1 + pNext) * t3);

                float baseR = Mathf.Lerp(0.074f, 0.013f, Mathf.Pow(u, 0.86f));
                float ribEnv = u < 0.70f ? (1.0f - u / 0.70f) : 0f;
                float keratinRib = 1.0f + 0.095f * ribEnv * Mathf.Sin(u * Mathf.PI * 16.0f);
                // Slightly compressed triangular-oval buffalo horn section
                radii[i] = new Vector2(baseR * 1.08f * keratinRib, baseR * 0.82f * keratinRib);

                Color32 baseC = u < 0.28f
                    ? Color32.Lerp(hornBaseCol, hornBoneCol, u / 0.28f)
                    : Color32.Lerp(hornBoneCol, hornTipCol, Mathf.Pow((u - 0.28f) / 0.72f, 1.35f));
                if (ribEnv > 0.05f && Mathf.Sin(u * Mathf.PI * 16.0f) < -0.25f)
                {
                    baseC = GhibliMeshBuilder.ScaleRgb(baseC, 0.89f);
                }
                cols[i] = baseC;
            }

            s.AddSmoothSweptTube(spine, radii, cols, 11);
        }

        private static QuadrupedRigSpec GetOrCreateQuadrupedKit(TerrestrialSpeciesId id)
        {
            int idx = (int)id;
            if (QuadrupedKitBuilt[idx])
            {
                return QuadrupedKitCache[idx];
            }

            QuadrupedRigSpec spec;
            switch (id)
            {
                case TerrestrialSpeciesId.WaterBuffaloAdult:
                case TerrestrialSpeciesId.WaterBuffaloCalf:
                {
                    bool calf = id == TerrestrialSpeciesId.WaterBuffaloCalf;
                    Color32 hideSun   = calf ? GhibliMeshBuilder.Hex("#8f8071") : GhibliMeshBuilder.Hex("#56606b");
                    Color32 hideMid   = calf ? GhibliMeshBuilder.Hex("#7c6e61") : GhibliMeshBuilder.Hex("#464f58");
                    Color32 hideBelly = calf ? GhibliMeshBuilder.Hex("#665a4f") : GhibliMeshBuilder.Hex("#373e46");
                    Color32 muzzleCol = calf ? GhibliMeshBuilder.Hex("#3d3734") : GhibliMeshBuilder.Hex("#2a2f35");
                    Color32 earInner  = GhibliMeshBuilder.Hex("#9c7e76");
                    Color32 chevron   = calf ? GhibliMeshBuilder.Hex("#b8aa98") : GhibliMeshBuilder.Hex("#8b9196");
                    Color32 hornBase  = GhibliMeshBuilder.Hex("#827968");
                    Color32 hornBone  = calf ? GhibliMeshBuilder.Hex("#c8beaa") : GhibliMeshBuilder.Hex("#dfd6c3");
                    Color32 hornTip   = GhibliMeshBuilder.Hex("#363330");

                    // 1. Plump, Multi-Station Rounded Miyazaki Trâu / Nghé Barrel Ribcage, Haunches, Withers & Brisket!
                    //    Zero flat cylindrical end-caps — closes smoothly into rounded rump & rounded brisket domes!
                    OrganicFaunaSculptor body = new OrganicFaunaSculptor();
                    body.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 1.07f, -0.94f), 0.14f, 0.13f, 0.13f, hideMid,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.06f, -0.82f), 0.32f, 0.27f, 0.28f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.05f, -0.62f), 0.43f, 0.36f, 0.36f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.04f, -0.36f), 0.47f, 0.37f, 0.40f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.03f, -0.04f), 0.50f, 0.38f, 0.43f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.05f,  0.22f), 0.47f, 0.39f, 0.41f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.08f,  0.40f), 0.43f, 0.41f, 0.39f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.05f,  0.58f), 0.37f, 0.34f, 0.36f, hideMid,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.02f,  0.72f), 0.24f, 0.22f, 0.25f, hideMid,   hideBelly),
                            new LoftStation(new Vector3(0f, 1.00f,  0.80f), 0.10f, 0.11f, 0.12f, hideBelly, hideBelly)
                        },
                        20);

                    // Sculpted upper-thigh haunch muscles & upper-shoulder scapula fullness blending into the 4 walking legs
                    foreach (float side in new[] { -1f, 1f })
                    {
                        body.AddSmoothEllipsoid(new Vector3(side * 0.28f, 0.94f, -0.60f), new Vector3(0.18f, 0.24f, 0.23f), 6, 10, hideBelly, hideMid);
                        body.AddSmoothEllipsoid(new Vector3(side * 0.27f, 0.94f,  0.55f), new Vector3(0.17f, 0.23f, 0.21f), 6, 10, hideBelly, hideMid);
                    }

                    // 2. Articulated NeckHead (pivots at (0, 1.08, 0.60)): Neck + Draped Dewlap + Rounded Skull/Muzzle + Cupped Ears + Crescent Horns!
                    OrganicFaunaSculptor nh = new OrganicFaunaSculptor();
                    nh.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, -0.03f, -0.12f), 0.31f, 0.26f, 0.28f, hideMid, hideBelly),
                            new LoftStation(new Vector3(0f,  0.01f,  0.06f), 0.29f, 0.25f, 0.27f, hideSun, hideBelly),
                            new LoftStation(new Vector3(0f,  0.05f,  0.25f), 0.25f, 0.22f, 0.24f, hideSun, hideBelly),
                            new LoftStation(new Vector3(0f,  0.07f,  0.42f), 0.21f, 0.19f, 0.20f, hideMid, hideBelly)
                        },
                        16);

                    // Hanging throat dewlap fold (yếm cổ trâu) + signature pale Southeast Asian swamp-buffalo throat chevron
                    nh.AddSmoothSweptTube(
                        new[]
                        {
                            new Vector3(0f, -0.25f, -0.02f),
                            new Vector3(0f, -0.24f,  0.16f),
                            new Vector3(0f, -0.19f,  0.34f),
                            new Vector3(0f, -0.09f,  0.50f)
                        },
                        new[]
                        {
                            new Vector2(0.085f, 0.095f),
                            new Vector2(0.072f, 0.105f),
                            new Vector2(0.058f, 0.085f),
                            new Vector2(0.038f, 0.048f)
                        },
                        new[] { hideBelly, hideBelly, chevron, hideBelly },
                        10);

                    // Rounded bovine poll, forehead boss, wide expressive cheeks & plump moist muzzle pad (mõm trâu)
                    nh.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f,  0.13f, 0.36f), 0.15f, 0.12f, 0.13f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f,  0.10f, 0.48f), 0.21f, 0.15f, 0.17f, hideSun,   hideBelly),
                            new LoftStation(new Vector3(0f,  0.05f, 0.62f), 0.19f, 0.14f, 0.16f, hideMid,   hideBelly),
                            new LoftStation(new Vector3(0f,  0.00f, 0.76f), 0.155f, 0.115f, 0.125f, hideMid, muzzleCol),
                            new LoftStation(new Vector3(0f, -0.03f, 0.87f), 0.145f, 0.098f, 0.098f, muzzleCol, muzzleCol),
                            new LoftStation(new Vector3(0f, -0.04f, 0.93f), 0.092f, 0.062f, 0.062f, muzzleCol, muzzleCol)
                        },
                        16);

                    // Flared comma nostrils & gentle fuzzy poll tuft on Nghé calf
                    for (int s = -1; s <= 1; s += 2)
                    {
                        nh.AddSmoothEllipsoid(
                            new Vector3(s * 0.082f, -0.015f, 0.905f),
                            new Vector3(0.022f, 0.026f, 0.024f),
                            4, 7, GhibliMeshBuilder.Hex("#181b1f"), muzzleCol);
                    }
                    if (calf)
                    {
                        nh.AddSmoothEllipsoid(new Vector3(0f, 0.24f, 0.48f), new Vector3(0.095f, 0.048f, 0.085f), 5, 8, hideMid, hideSun);
                    }
                    AppendSmoothCreatureEyes(nh, 0.182f, 0.115f, 0.59f, calf ? 0.026f : 0.022f);

                    // Cupped lateral ears + curved ribbed crescent horns (adult) or rounded fuzzy horn buds (calf)
                    for (int s = -1; s <= 1; s += 2)
                    {
                        AppendSmoothCuppedEar(
                            nh,
                            new Vector3(s * 0.18f, 0.10f, 0.45f),
                            new Vector3(s * 0.39f, 0.05f, 0.36f),
                            0.048f,
                            0.024f,
                            hideBelly,
                            earInner,
                            new Vector3(0f, -0.008f, 0.022f));

                        if (calf)
                        {
                            nh.AddSmoothSweptTube(
                                new[]
                                {
                                    new Vector3(s * 0.13f, 0.19f, 0.47f),
                                    new Vector3(s * 0.21f, 0.24f, 0.44f),
                                    new Vector3(s * 0.26f, 0.28f, 0.39f)
                                },
                                new[] { new Vector2(0.044f, 0.038f), new Vector2(0.032f, 0.028f), new Vector2(0.016f, 0.015f) },
                                new[] { hornBase, hornBone, hornTip },
                                8);
                        }
                        else
                        {
                            AppendCurvedRibbedBuffaloHorn(nh, s, hornBase, hornBone, hornTip);
                        }
                    }

                    // 3. Smooth Flexible Tail + Plump Teardrop Hair Switch Tuft
                    OrganicFaunaSculptor tail = new OrganicFaunaSculptor();
                    tail.AddSmoothSweptTube(
                        new[]
                        {
                            Vector3.zero,
                            new Vector3(0f, -0.18f, -0.07f),
                            new Vector3(0f, -0.38f, -0.11f),
                            new Vector3(0f, -0.58f, -0.13f)
                        },
                        new[] { new Vector2(0.044f, 0.044f), new Vector2(0.032f, 0.032f), new Vector2(0.024f, 0.024f), new Vector2(0.018f, 0.018f) },
                        new[] { hideMid, hideBelly, hideBelly, muzzleCol },
                        8);
                    tail.AddSmoothEllipsoid(new Vector3(0f, -0.66f, -0.14f), new Vector3(0.038f, 0.095f, 0.038f), 6, 9, muzzleCol, hideBelly);

                    string tag = calf ? "BuffaloCalf" : "BuffaloAdult";
                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh($"Runtime{tag}_Body"),
                        NeckHeadMesh = nh.ToMesh($"Runtime{tag}_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegF", 0.78f, 0.142f, 0.088f, 0.092f, -0.02f, hideBelly, muzzleCol),
                        BackLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegB", 0.78f, 0.158f, 0.092f, 0.094f, -0.05f, hideBelly, muzzleCol),
                        TailMesh = tail.ToMesh($"Runtime{tag}_Tail"),
                        NeckPivot = new Vector3(0f, 1.08f, 0.60f),
                        TailPivot = new Vector3(0f, 1.15f, -0.88f),
                        EgretPerchOffset = new Vector3(0f, 1.40f, 0.06f),
                        LegX = 0.29f,
                        FrontLegZ = 0.56f,
                        BackLegZ = -0.60f,
                        LegPivotY = 0.78f,
                        StrideLengthM = 1.45f,
                        SwingAmpDeg = 24f,
                        GrazeNeckPitchDeg = 32f
                    };
                    break;
                }

                case TerrestrialSpeciesId.SpottedDeerDoe:
                case TerrestrialSpeciesId.SpottedDeerStag:
                {
                    bool stag = id == TerrestrialSpeciesId.SpottedDeerStag;
                    Color32 fawnDorsal = GhibliMeshBuilder.Hex("#ad6530");
                    Color32 fawnCoat   = GhibliMeshBuilder.Hex("#c67b42");
                    Color32 creamCoat  = GhibliMeshBuilder.Hex("#f5eddc");
                    Color32 earInner   = GhibliMeshBuilder.Hex("#ebd8c5");
                    Color32 hoofDark   = GhibliMeshBuilder.Hex("#36271d");
                    Color32 antlerIvory = GhibliMeshBuilder.Hex("#e3d8c2");

                    // Smooth Miyazaki Yakul-inspired rounded Spotted Deer torso + creamy underbelly & white rump patch
                    OrganicFaunaSculptor body = new OrganicFaunaSculptor();
                    body.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 0.80f, -0.48f), 0.08f, 0.09f, 0.09f, creamCoat,  creamCoat),
                            new LoftStation(new Vector3(0f, 0.80f, -0.38f), 0.19f, 0.19f, 0.19f, fawnDorsal, creamCoat),
                            new LoftStation(new Vector3(0f, 0.79f, -0.18f), 0.21f, 0.20f, 0.21f, fawnDorsal, creamCoat),
                            new LoftStation(new Vector3(0f, 0.79f,  0.04f), 0.22f, 0.21f, 0.23f, fawnCoat,   creamCoat),
                            new LoftStation(new Vector3(0f, 0.81f,  0.26f), 0.21f, 0.22f, 0.22f, fawnDorsal, creamCoat),
                            new LoftStation(new Vector3(0f, 0.82f,  0.40f), 0.16f, 0.17f, 0.18f, fawnCoat,   creamCoat),
                            new LoftStation(new Vector3(0f, 0.81f,  0.47f), 0.07f, 0.08f, 0.09f, fawnCoat,   creamCoat)
                        },
                        16);

                    // Smooth organic cream Hươu Sao dapples nestled softly along both rounded flanks
                    Vector2[] spotCoords =
                    {
                        new Vector2(0.86f, -0.28f), new Vector2(0.90f, -0.08f), new Vector2(0.88f, 0.12f),
                        new Vector2(0.79f, -0.18f), new Vector2(0.80f,  0.04f), new Vector2(0.82f, 0.24f)
                    };
                    for (int sp = 0; sp < spotCoords.Length; sp++)
                    {
                        for (int side = -1; side <= 1; side += 2)
                        {
                            float zOff = spotCoords[sp].y + (side > 0 ? 0.03f : 0f);
                            body.AddSmoothEllipsoid(
                                new Vector3(side * 0.195f, spotCoords[sp].x, zOff),
                                new Vector3(0.022f, 0.024f, 0.032f),
                                4, 7, creamCoat, creamCoat);
                        }
                    }

                    // Graceful S-curved deer neck, tapered rounded doe/stag head, wet nose button, cupped leaf ears & branching stag antlers
                    OrganicFaunaSculptor nh = new OrganicFaunaSculptor();
                    nh.AddSmoothSweptTube(
                        new[]
                        {
                            new Vector3(0f, -0.03f, -0.04f),
                            new Vector3(0f,  0.14f,  0.06f),
                            new Vector3(0f,  0.32f,  0.14f),
                            new Vector3(0f,  0.43f,  0.20f)
                        },
                        new[]
                        {
                            new Vector2(0.125f, 0.135f),
                            new Vector2(0.102f, 0.110f),
                            new Vector2(0.086f, 0.092f),
                            new Vector2(0.078f, 0.082f)
                        },
                        new[] { fawnCoat, fawnCoat, fawnCoat, fawnCoat },
                        12);

                    nh.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 0.45f, 0.15f), 0.065f, 0.065f, 0.065f, fawnDorsal, creamCoat),
                            new LoftStation(new Vector3(0f, 0.44f, 0.24f), 0.092f, 0.082f, 0.082f, fawnDorsal, creamCoat),
                            new LoftStation(new Vector3(0f, 0.42f, 0.34f), 0.068f, 0.062f, 0.064f, fawnCoat,   creamCoat),
                            new LoftStation(new Vector3(0f, 0.40f, 0.43f), 0.044f, 0.042f, 0.042f, fawnCoat,   creamCoat),
                            new LoftStation(new Vector3(0f, 0.40f, 0.47f), 0.030f, 0.028f, 0.028f, hoofDark,   hoofDark)
                        },
                        14);
                    AppendSmoothCreatureEyes(nh, 0.086f, 0.455f, 0.27f, 0.019f);

                    for (int s = -1; s <= 1; s += 2)
                    {
                        AppendSmoothCuppedEar(
                            nh,
                            new Vector3(s * 0.068f, 0.50f, 0.19f),
                            new Vector3(s * 0.195f, 0.58f, 0.13f),
                            0.036f,
                            0.018f,
                            fawnDorsal,
                            earInner,
                            new Vector3(0f, 0.005f, 0.018f));

                        if (stag)
                        {
                            // Smooth branching ivory stag antlers (main beam + brow tine + royal crown fork)
                            nh.AddSmoothSweptTube(
                                new[]
                                {
                                    new Vector3(s * 0.048f, 0.51f, 0.21f),
                                    new Vector3(s * 0.125f, 0.68f, 0.16f),
                                    new Vector3(s * 0.185f, 0.84f, 0.18f),
                                    new Vector3(s * 0.165f, 0.96f, 0.26f)
                                },
                                new[] { new Vector2(0.022f, 0.022f), new Vector2(0.017f, 0.017f), new Vector2(0.012f, 0.012f), new Vector2(0.006f, 0.006f) },
                                new[] { antlerIvory, antlerIvory, antlerIvory, GhibliMeshBuilder.Hex("#fbf7ee") },
                                7);
                            nh.AddSmoothSweptTube(
                                new[] { new Vector3(s * 0.088f, 0.60f, 0.19f), new Vector3(s * 0.065f, 0.70f, 0.30f) },
                                new[] { new Vector2(0.014f, 0.014f), new Vector2(0.005f, 0.005f) },
                                new[] { antlerIvory, GhibliMeshBuilder.Hex("#fbf7ee") },
                                6);
                            nh.AddSmoothSweptTube(
                                new[] { new Vector3(s * 0.165f, 0.78f, 0.17f), new Vector3(s * 0.235f, 0.90f, 0.12f) },
                                new[] { new Vector2(0.012f, 0.012f), new Vector2(0.005f, 0.005f) },
                                new[] { antlerIvory, GhibliMeshBuilder.Hex("#fbf7ee") },
                                6);
                        }
                    }

                    OrganicFaunaSculptor tail = new OrganicFaunaSculptor();
                    tail.AddSmoothSweptTube(
                        new[] { Vector3.zero, new Vector3(0f, 0.03f, -0.07f), new Vector3(0f, -0.04f, -0.13f) },
                        new[] { new Vector2(0.042f, 0.045f), new Vector2(0.048f, 0.052f), new Vector2(0.022f, 0.024f) },
                        new[] { fawnCoat, creamCoat, creamCoat },
                        8);

                    string tag = stag ? "DeerStag" : "DeerDoe";
                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh($"Runtime{tag}_Body"),
                        NeckHeadMesh = nh.ToMesh($"Runtime{tag}_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegF", 0.72f, 0.066f, 0.036f, 0.038f, 0.0f, fawnCoat, hoofDark),
                        BackLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegB", 0.72f, 0.078f, 0.038f, 0.038f, -0.04f, fawnCoat, hoofDark),
                        TailMesh = tail.ToMesh($"Runtime{tag}_Tail"),
                        NeckPivot = new Vector3(0f, 0.84f, 0.36f),
                        TailPivot = new Vector3(0f, 0.84f, -0.45f),
                        LegX = 0.14f,
                        FrontLegZ = 0.34f,
                        BackLegZ = -0.34f,
                        LegPivotY = 0.72f,
                        StrideLengthM = 1.35f,
                        SwingAmpDeg = 28f,
                        GrazeNeckPitchDeg = 38f
                    };
                    break;
                }

                case TerrestrialSpeciesId.HorseChestnut:
                case TerrestrialSpeciesId.HorseWhiteNguaBach:
                {
                    bool white = id == TerrestrialSpeciesId.HorseWhiteNguaBach;
                    Color32 coatSun   = white ? GhibliMeshBuilder.Hex("#f5f1e7") : GhibliMeshBuilder.Hex("#9c5c3a");
                    Color32 coatBelly = white ? GhibliMeshBuilder.Hex("#dfd8ca") : GhibliMeshBuilder.Hex("#754228");
                    Color32 mane      = white ? GhibliMeshBuilder.Hex("#e5decb") : GhibliMeshBuilder.Hex("#281a12");
                    Color32 muzzle    = white ? GhibliMeshBuilder.Hex("#cbbba8") : GhibliMeshBuilder.Hex("#3d2d25");
                    Color32 hoof      = GhibliMeshBuilder.Hex("#2c2521");

                    // Smooth rounded Highland Horse (Ngựa Vùng Cao / Ngựa Bạch) muscular croup, saddle back & deep barrel chest
                    OrganicFaunaSculptor body = new OrganicFaunaSculptor();
                    body.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 1.06f, -0.70f), 0.11f, 0.12f, 0.12f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 1.05f, -0.56f), 0.28f, 0.27f, 0.28f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 1.03f, -0.30f), 0.31f, 0.27f, 0.30f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 1.01f,  0.02f), 0.32f, 0.28f, 0.33f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 1.05f,  0.32f), 0.30f, 0.31f, 0.32f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 1.04f,  0.54f), 0.25f, 0.26f, 0.28f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 1.01f,  0.66f), 0.11f, 0.13f, 0.14f, coatSun, coatBelly)
                        },
                        18);

                    foreach (float side in new[] { -1f, 1f })
                    {
                        body.AddSmoothEllipsoid(new Vector3(side * 0.20f, 0.96f, -0.48f), new Vector3(0.13f, 0.19f, 0.19f), 5, 9, coatBelly, coatSun);
                        body.AddSmoothEllipsoid(new Vector3(side * 0.19f, 0.96f,  0.46f), new Vector3(0.12f, 0.18f, 0.17f), 5, 9, coatBelly, coatSun);
                    }

                    // Arched equine neck + sculpted flowing mane crest + rounded equine skull, velvety muzzle & pricked ears
                    OrganicFaunaSculptor nh = new OrganicFaunaSculptor();
                    nh.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, -0.04f, -0.06f), 0.21f, 0.22f, 0.23f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f,  0.16f,  0.09f), 0.17f, 0.19f, 0.18f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f,  0.36f,  0.20f), 0.14f, 0.16f, 0.15f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f,  0.50f,  0.28f), 0.115f, 0.13f, 0.12f, coatSun, coatBelly)
                        },
                        14);

                    // Flowing multi-lock dorsal mane crest & forelock
                    nh.AddSmoothSweptTube(
                        new[]
                        {
                            new Vector3(0f, 0.08f, -0.10f),
                            new Vector3(0f, 0.26f,  0.01f),
                            new Vector3(0f, 0.44f,  0.11f),
                            new Vector3(0f, 0.58f,  0.22f),
                            new Vector3(0f, 0.56f,  0.33f)
                        },
                        new[]
                        {
                            new Vector2(0.042f, 0.085f),
                            new Vector2(0.046f, 0.095f),
                            new Vector2(0.044f, 0.090f),
                            new Vector2(0.040f, 0.075f),
                            new Vector2(0.032f, 0.042f)
                        },
                        new[] { mane, mane, mane, mane, mane },
                        9);

                    // Noble rounded equine head tapering down to velvety muzzle & nostrils
                    nh.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 0.53f, 0.22f), 0.095f, 0.095f, 0.095f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 0.50f, 0.33f), 0.115f, 0.105f, 0.115f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 0.44f, 0.46f), 0.086f, 0.082f, 0.088f, coatSun, coatBelly),
                            new LoftStation(new Vector3(0f, 0.39f, 0.58f), 0.068f, 0.066f, 0.068f, muzzle,  muzzle),
                            new LoftStation(new Vector3(0f, 0.37f, 0.63f), 0.046f, 0.044f, 0.045f, muzzle,  muzzle)
                        },
                        14);
                    AppendSmoothCreatureEyes(nh, 0.104f, 0.515f, 0.36f, 0.021f);

                    for (int s = -1; s <= 1; s += 2)
                    {
                        nh.AddSmoothEllipsoid(new Vector3(s * 0.048f, 0.395f, 0.60f), new Vector3(0.015f, 0.020f, 0.018f), 4, 6, hoof, muzzle);
                        AppendSmoothCuppedEar(
                            nh,
                            new Vector3(s * 0.072f, 0.58f, 0.26f),
                            new Vector3(s * 0.095f, 0.71f, 0.29f),
                            0.028f,
                            0.018f,
                            coatSun,
                            muzzle,
                            new Vector3(0f, 0f, 0.014f));
                    }

                    // Lush flowing equine plume tail
                    OrganicFaunaSculptor tail = new OrganicFaunaSculptor();
                    tail.AddSmoothSweptTube(
                        new[]
                        {
                            Vector3.zero,
                            new Vector3(0f, -0.14f, -0.11f),
                            new Vector3(0f, -0.38f, -0.18f),
                            new Vector3(0f, -0.62f, -0.20f),
                            new Vector3(0f, -0.76f, -0.18f)
                        },
                        new[]
                        {
                            new Vector2(0.052f, 0.052f),
                            new Vector2(0.082f, 0.088f),
                            new Vector2(0.088f, 0.095f),
                            new Vector2(0.064f, 0.068f),
                            new Vector2(0.022f, 0.024f)
                        },
                        new[] { mane, mane, mane, mane, mane },
                        10);

                    string tag = white ? "HorseWhite" : "HorseChestnut";
                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh($"Runtime{tag}_Body"),
                        NeckHeadMesh = nh.ToMesh($"Runtime{tag}_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegF", 0.94f, 0.096f, 0.052f, 0.058f, 0.0f, coatSun, hoof),
                        BackLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegB", 0.94f, 0.114f, 0.056f, 0.058f, -0.05f, coatSun, hoof),
                        TailMesh = tail.ToMesh($"Runtime{tag}_Tail"),
                        NeckPivot = new Vector3(0f, 1.08f, 0.50f),
                        TailPivot = new Vector3(0f, 1.08f, -0.66f),
                        LegX = 0.20f,
                        FrontLegZ = 0.48f,
                        BackLegZ = -0.48f,
                        LegPivotY = 0.94f,
                        StrideLengthM = 1.65f,
                        SwingAmpDeg = 27f,
                        GrazeNeckPitchDeg = 38f
                    };
                    break;
                }

                case TerrestrialSpeciesId.MountainGoat:
                {
                    Color32 goatCoat  = GhibliMeshBuilder.Hex("#e3ddd0");
                    Color32 goatShade = GhibliMeshBuilder.Hex("#c4bcab");
                    Color32 goatDark  = GhibliMeshBuilder.Hex("#585148");

                    OrganicFaunaSculptor body = new OrganicFaunaSculptor();
                    body.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 0.59f, -0.36f), 0.08f, 0.08f, 0.08f, goatCoat, goatShade),
                            new LoftStation(new Vector3(0f, 0.59f, -0.24f), 0.18f, 0.17f, 0.18f, goatCoat, goatShade),
                            new LoftStation(new Vector3(0f, 0.60f,  0.02f), 0.20f, 0.19f, 0.21f, goatCoat, goatShade),
                            new LoftStation(new Vector3(0f, 0.62f,  0.24f), 0.19f, 0.20f, 0.19f, goatCoat, goatShade),
                            new LoftStation(new Vector3(0f, 0.61f,  0.34f), 0.09f, 0.10f, 0.10f, goatCoat, goatShade)
                        },
                        14);

                    OrganicFaunaSculptor nh = new OrganicFaunaSculptor();
                    nh.AddSmoothSweptTube(
                        new[] { new Vector3(0f, -0.02f, -0.02f), new Vector3(0f, 0.15f, 0.08f), new Vector3(0f, 0.28f, 0.16f) },
                        new[] { new Vector2(0.115f, 0.120f), new Vector2(0.092f, 0.096f), new Vector2(0.078f, 0.082f) },
                        new[] { goatCoat, goatCoat, goatCoat },
                        10);
                    nh.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 0.30f, 0.15f), 0.075f, 0.072f, 0.072f, goatCoat, goatShade),
                            new LoftStation(new Vector3(0f, 0.28f, 0.25f), 0.072f, 0.068f, 0.072f, goatCoat, goatShade),
                            new LoftStation(new Vector3(0f, 0.25f, 0.35f), 0.045f, 0.045f, 0.045f, goatDark, goatDark)
                        },
                        12);
                    // Classic mountain-goat chin beard + swept scimitar horns
                    nh.AddSmoothSweptTube(
                        new[] { new Vector3(0f, 0.22f, 0.29f), new Vector3(0f, 0.11f, 0.28f) },
                        new[] { new Vector2(0.028f, 0.032f), new Vector2(0.010f, 0.012f) },
                        new[] { goatShade, goatCoat },
                        6);
                    AppendSmoothCreatureEyes(nh, 0.072f, 0.305f, 0.24f, 0.015f);
                    for (int s = -1; s <= 1; s += 2)
                    {
                        nh.AddSmoothSweptTube(
                            new[]
                            {
                                new Vector3(s * 0.042f, 0.35f, 0.19f),
                                new Vector3(s * 0.068f, 0.47f, 0.13f),
                                new Vector3(s * 0.082f, 0.53f, 0.03f)
                            },
                            new[] { new Vector2(0.026f, 0.028f), new Vector2(0.017f, 0.018f), new Vector2(0.007f, 0.007f) },
                            new[] { goatDark, goatDark, goatDark },
                            7);
                    }

                    OrganicFaunaSculptor tail = new OrganicFaunaSculptor();
                    tail.AddSmoothSweptTube(
                        new[] { Vector3.zero, new Vector3(0f, 0.09f, -0.06f) },
                        new[] { new Vector2(0.036f, 0.038f), new Vector2(0.018f, 0.020f) },
                        new[] { goatCoat, goatCoat },
                        7);

                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh("RuntimeGoat_Body"),
                        NeckHeadMesh = nh.ToMesh("RuntimeGoat_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh("RuntimeGoat_LegF", 0.54f, 0.058f, 0.035f, 0.038f, 0.0f, goatCoat, goatDark),
                        BackLegMesh = BuildArticulatedLimbMesh("RuntimeGoat_LegB", 0.54f, 0.066f, 0.036f, 0.038f, -0.03f, goatCoat, goatDark),
                        TailMesh = tail.ToMesh("RuntimeGoat_Tail"),
                        NeckPivot = new Vector3(0f, 0.62f, 0.28f),
                        TailPivot = new Vector3(0f, 0.64f, -0.35f),
                        LegX = 0.12f,
                        FrontLegZ = 0.25f,
                        BackLegZ = -0.25f,
                        LegPivotY = 0.54f,
                        StrideLengthM = 1.05f,
                        SwingAmpDeg = 26f,
                        GrazeNeckPitchDeg = 32f
                    };
                    break;
                }

                case TerrestrialSpeciesId.BacHaDog:
                {
                    Color32 rufousFur = GhibliMeshBuilder.Hex("#bf6939");
                    Color32 creamRuff = GhibliMeshBuilder.Hex("#f4e8d2");
                    Color32 darkNose  = GhibliMeshBuilder.Hex("#26201d");

                    OrganicFaunaSculptor body = new OrganicFaunaSculptor();
                    body.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 0.37f, -0.26f), 0.07f, 0.07f, 0.07f, rufousFur, creamRuff),
                            new LoftStation(new Vector3(0f, 0.37f, -0.16f), 0.13f, 0.13f, 0.13f, rufousFur, creamRuff),
                            new LoftStation(new Vector3(0f, 0.38f,  0.02f), 0.145f, 0.14f, 0.15f, rufousFur, creamRuff),
                            new LoftStation(new Vector3(0f, 0.40f,  0.18f), 0.160f, 0.16f, 0.16f, creamRuff, creamRuff),
                            new LoftStation(new Vector3(0f, 0.40f,  0.26f), 0.095f, 0.10f, 0.10f, creamRuff, creamRuff)
                        },
                        14);

                    OrganicFaunaSculptor nh = new OrganicFaunaSculptor();
                    nh.AddSmoothEllipsoid(new Vector3(0f, 0.06f, 0.05f), new Vector3(0.115f, 0.115f, 0.105f), 6, 10, creamRuff, creamRuff);
                    nh.AddSmoothEllipsoid(new Vector3(0f, 0.13f, 0.12f), new Vector3(0.088f, 0.082f, 0.095f), 6, 10, creamRuff, rufousFur);
                    nh.AddSmoothEllipsoid(new Vector3(0f, 0.105f, 0.21f), new Vector3(0.046f, 0.042f, 0.062f), 5, 8, creamRuff, darkNose);
                    AppendSmoothCreatureEyes(nh, 0.056f, 0.145f, 0.175f, 0.014f);
                    for (int s = -1; s <= 1; s += 2)
                    {
                        nh.AddSmoothSweptTube(
                            new[] { new Vector3(s * 0.052f, 0.18f, 0.10f), new Vector3(s * 0.062f, 0.27f, 0.11f) },
                            new[] { new Vector2(0.032f, 0.022f), new Vector2(0.008f, 0.006f) },
                            new[] { rufousFur, rufousFur },
                            6);
                    }

                    OrganicFaunaSculptor tail = new OrganicFaunaSculptor();
                    tail.AddSmoothSweptTube(
                        new[] { Vector3.zero, new Vector3(0f, 0.12f, -0.09f), new Vector3(0f, 0.20f, -0.04f), new Vector3(0f, 0.17f, 0.04f) },
                        new[] { new Vector2(0.042f, 0.042f), new Vector2(0.048f, 0.048f), new Vector2(0.042f, 0.042f), new Vector2(0.022f, 0.022f) },
                        new[] { rufousFur, rufousFur, creamRuff, creamRuff },
                        8);

                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh("RuntimeBacHaDog_Body"),
                        NeckHeadMesh = nh.ToMesh("RuntimeBacHaDog_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh("RuntimeBacHaDog_LegF", 0.35f, 0.046f, 0.028f, 0.032f, 0.0f, rufousFur, creamRuff),
                        BackLegMesh = BuildArticulatedLimbMesh("RuntimeBacHaDog_LegB", 0.35f, 0.052f, 0.030f, 0.032f, -0.025f, rufousFur, creamRuff),
                        TailMesh = tail.ToMesh("RuntimeBacHaDog_Tail"),
                        NeckPivot = new Vector3(0f, 0.41f, 0.22f),
                        TailPivot = new Vector3(0f, 0.41f, -0.25f),
                        LegX = 0.09f,
                        FrontLegZ = 0.18f,
                        BackLegZ = -0.18f,
                        LegPivotY = 0.35f,
                        StrideLengthM = 0.78f,
                        SwingAmpDeg = 30f,
                        GrazeNeckPitchDeg = 22f
                    };
                    break;
                }

                default: // TonkinMonkey (Voọc Mũi Hếch Na Hang — critically endangered Na Hang Snub-Nosed Monkey!)
                {
                    Color32 charcoalFur = GhibliMeshBuilder.Hex("#2c313a");
                    Color32 creamRuff   = GhibliMeshBuilder.Hex("#f5e7c8");
                    Color32 snubFace    = GhibliMeshBuilder.Hex("#eabba0");
                    Color32 throatGold  = GhibliMeshBuilder.Hex("#e3863e");

                    OrganicFaunaSculptor body = new OrganicFaunaSculptor();
                    body.AddAnatomicalLoft(
                        new[]
                        {
                            new LoftStation(new Vector3(0f, 0.35f, -0.16f), 0.09f, 0.09f, 0.09f, charcoalFur, charcoalFur),
                            new LoftStation(new Vector3(0f, 0.40f, -0.04f), 0.145f, 0.14f, 0.14f, charcoalFur, creamRuff),
                            new LoftStation(new Vector3(0f, 0.48f,  0.10f), 0.140f, 0.14f, 0.14f, charcoalFur, throatGold),
                            new LoftStation(new Vector3(0f, 0.55f,  0.18f), 0.095f, 0.10f, 0.10f, creamRuff,   throatGold)
                        },
                        14);

                    OrganicFaunaSculptor nh = new OrganicFaunaSculptor();
                    nh.AddSmoothEllipsoid(new Vector3(0f, 0.09f, 0.03f), new Vector3(0.118f, 0.122f, 0.115f), 7, 12, creamRuff, creamRuff);
                    nh.AddSmoothEllipsoid(new Vector3(0f, 0.13f, 0.00f), new Vector3(0.108f, 0.095f, 0.105f), 6, 10, charcoalFur, charcoalFur);
                    nh.AddSmoothEllipsoid(new Vector3(0f, 0.095f, 0.098f), new Vector3(0.072f, 0.068f, 0.048f), 6, 10, snubFace, snubFace);
                    AppendSmoothCreatureEyes(nh, 0.034f, 0.108f, 0.132f, 0.014f);

                    OrganicFaunaSculptor tail = new OrganicFaunaSculptor();
                    tail.AddSmoothSweptTube(
                        new[]
                        {
                            Vector3.zero,
                            new Vector3(0f, 0.20f, -0.28f),
                            new Vector3(0f, 0.42f, -0.48f),
                            new Vector3(0f, 0.34f, -0.66f)
                        },
                        new[] { new Vector2(0.036f, 0.036f), new Vector2(0.032f, 0.032f), new Vector2(0.028f, 0.028f), new Vector2(0.018f, 0.018f) },
                        new[] { charcoalFur, charcoalFur, creamRuff, creamRuff },
                        8);

                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh("RuntimeMonkey_Body"),
                        NeckHeadMesh = nh.ToMesh("RuntimeMonkey_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh("RuntimeMonkey_LegF", 0.44f, 0.046f, 0.032f, 0.034f, 0.02f, charcoalFur, creamRuff),
                        BackLegMesh = BuildArticulatedLimbMesh("RuntimeMonkey_LegB", 0.38f, 0.052f, 0.034f, 0.036f, -0.02f, charcoalFur, creamRuff),
                        TailMesh = tail.ToMesh("RuntimeMonkey_Tail"),
                        NeckPivot = new Vector3(0f, 0.58f, 0.16f),
                        TailPivot = new Vector3(0f, 0.36f, -0.16f),
                        LegX = 0.11f,
                        FrontLegZ = 0.18f,
                        BackLegZ = -0.10f,
                        LegPivotY = 0.38f,
                        StrideLengthM = 0.85f,
                        SwingAmpDeg = 28f,
                        GrazeNeckPitchDeg = 20f
                    };
                    break;
                }
            }

            QuadrupedKitCache[idx] = spec;
            QuadrupedKitBuilt[idx] = true;
            return spec;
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

        // =====================================================================
        // Smooth-Normal Manifold Studio Ghibli Organic Fauna Mesh Sculptor
        // - Welded circumferential rings & rounded polar domes (ZERO flat cylinder lids!)
        // - Guaranteed 100% outward left-handed Unity face winding
        // - Area-weighted smooth vertex normals + uv = (2, 0) for velvety gouache hide
        // =====================================================================

        private struct LoftStation
        {
            public Vector3 Center;
            public float Rx;
            public float DorsalY;
            public float VentralY;
            public Color32 DorsalCol;
            public Color32 VentralCol;

            public LoftStation(
                Vector3 center,
                float rx,
                float dorsalY,
                float ventralY,
                Color32 dorsalCol,
                Color32 ventralCol)
            {
                Center = center;
                Rx = rx;
                DorsalY = dorsalY;
                VentralY = ventralY;
                DorsalCol = dorsalCol;
                VentralCol = ventralCol;
            }
        }

        private sealed class OrganicFaunaSculptor
        {
            private readonly List<Vector3> _verts = new List<Vector3>(1024);
            private readonly List<Vector3> _norms = new List<Vector3>(1024);
            private readonly List<Vector2> _uvs = new List<Vector2>(1024);
            private readonly List<Color32> _cols = new List<Color32>(1024);
            private readonly List<int> _tris = new List<int>(3072);

            private static readonly Vector2 SmoothGouacheUV = new Vector2(2.0f, 0.0f);

            private int AddVert(Vector3 pos, Color32 col)
            {
                int idx = _verts.Count;
                _verts.Add(pos);
                _norms.Add(Vector3.zero);
                _uvs.Add(SmoothGouacheUV);
                _cols.Add(col);
                return idx;
            }

            private void EmitOutwardTri(int a, int b, int c, Vector3 outwardHint)
            {
                Vector3 fn = Vector3.Cross(_verts[b] - _verts[a], _verts[c] - _verts[a]);
                if (fn.sqrMagnitude < 1e-12f)
                {
                    return;
                }
                if (Vector3.Dot(fn, outwardHint) < 0f)
                {
                    int tmp = b;
                    b = c;
                    c = tmp;
                    fn = -fn;
                }
                _tris.Add(a);
                _tris.Add(b);
                _tris.Add(c);
                _norms[a] += fn;
                _norms[b] += fn;
                _norms[c] += fn;
            }

            public void AddAnatomicalLoft(IReadOnlyList<LoftStation> stations, int radialSegs)
            {
                if (stations == null || stations.Count < 2) return;
                int n = stations.Count;
                int k = Mathf.Max(6, radialSegs);

                int ringStartBase = _verts.Count;
                Vector3 firstTang = Vector3.forward;
                Vector3 lastTang = Vector3.forward;

                for (int s = 0; s < n; s++)
                {
                    Vector3 tang = s == 0
                        ? (stations[1].Center - stations[0].Center)
                        : (s == n - 1 ? (stations[n - 1].Center - stations[n - 2].Center) : (stations[s + 1].Center - stations[s - 1].Center));
                    if (tang.sqrMagnitude < 1e-8f) tang = Vector3.forward;
                    tang.Normalize();
                    if (s == 0) firstTang = tang;
                    if (s == n - 1) lastTang = tang;

                    Vector3 refRight = Mathf.Abs(Vector3.Dot(tang, Vector3.right)) < 0.92f ? Vector3.right : Vector3.forward;
                    Vector3 basisUp = Vector3.Cross(tang, refRight).normalized;
                    Vector3 basisRight = Vector3.Cross(basisUp, tang).normalized;

                    LoftStation st = stations[s];
                    float rx = Mathf.Max(0.004f, st.Rx);
                    float dy = Mathf.Max(0.004f, st.DorsalY);
                    float vy = Mathf.Max(0.004f, st.VentralY);

                    for (int j = 0; j < k; j++)
                    {
                        float u = (j * Mathf.PI * 2.0f) / k;
                        float cu = Mathf.Cos(u);
                        float su = Mathf.Sin(u);
                        float ry = su >= 0f ? dy : vy;
                        Vector3 pos = st.Center + basisRight * (cu * rx) + basisUp * (su * ry);
                        Color32 col = Color32.Lerp(st.VentralCol, st.DorsalCol, Mathf.Clamp01(su * 0.5f + 0.5f));
                        AddVert(pos, col);
                    }
                }

                // Rounded rear & front polar dome apexes (eliminates flat planar end-caps!)
                LoftStation st0 = stations[0];
                float capDepth0 = Mathf.Min(st0.Rx, (st0.DorsalY + st0.VentralY) * 0.5f) * 0.52f;
                int startApex = AddVert(
                    st0.Center - firstTang * capDepth0,
                    Color32.Lerp(st0.VentralCol, st0.DorsalCol, 0.5f));

                LoftStation stEnd = stations[n - 1];
                float capDepthEnd = Mathf.Min(stEnd.Rx, (stEnd.DorsalY + stEnd.VentralY) * 0.5f) * 0.52f;
                int endApex = AddVert(
                    stEnd.Center + lastTang * capDepthEnd,
                    Color32.Lerp(stEnd.VentralCol, stEnd.DorsalCol, 0.5f));

                for (int s = 0; s < n - 1; s++)
                {
                    Vector3 cA = stations[s].Center;
                    Vector3 cB = stations[s + 1].Center;
                    int rA = ringStartBase + s * k;
                    int rB = ringStartBase + (s + 1) * k;
                    for (int j = 0; j < k; j++)
                    {
                        int jNext = (j + 1) % k;
                        int a0 = rA + j;
                        int a1 = rA + jNext;
                        int b0 = rB + j;
                        int b1 = rB + jNext;

                        Vector3 hint1 = (_verts[a0] + _verts[a1] + _verts[b1]) * (1f / 3f) - (cA * 2f + cB) * (1f / 3f);
                        Vector3 hint2 = (_verts[a0] + _verts[b1] + _verts[b0]) * (1f / 3f) - (cA + cB * 2f) * (1f / 3f);
                        EmitOutwardTri(a0, a1, b1, hint1);
                        EmitOutwardTri(a0, b1, b0, hint2);
                    }
                }

                int firstRing = ringStartBase;
                int lastRing = ringStartBase + (n - 1) * k;
                for (int j = 0; j < k; j++)
                {
                    int jNext = (j + 1) % k;
                    int f0 = firstRing + j;
                    int f1 = firstRing + jNext;
                    Vector3 startRad = ((_verts[f0] + _verts[f1]) * 0.5f - st0.Center).normalized;
                    EmitOutwardTri(startApex, f1, f0, startRad * 0.55f - firstTang);

                    int l0 = lastRing + j;
                    int l1 = lastRing + jNext;
                    Vector3 endRad = ((_verts[l0] + _verts[l1]) * 0.5f - stEnd.Center).normalized;
                    EmitOutwardTri(endApex, l0, l1, endRad * 0.55f + lastTang);
                }
            }

            public void AddSmoothSweptTube(
                IReadOnlyList<Vector3> spine,
                IReadOnlyList<Vector2> radiiXY,
                IReadOnlyList<Color32> colors,
                int radialSegs)
            {
                if (spine == null || spine.Count < 2) return;
                int n = spine.Count;
                int k = Mathf.Max(5, radialSegs);

                Vector3 prevTang = spine[1] - spine[0];
                if (prevTang.sqrMagnitude < 1e-8f) prevTang = Vector3.up;
                prevTang.Normalize();
                Vector3 firstTang = prevTang;
                Vector3 lastTang = prevTang;

                Vector3 refAxis = Mathf.Abs(prevTang.y) < 0.9f ? Vector3.up : Vector3.right;
                Vector3 normalU = Vector3.Cross(refAxis, prevTang).normalized;

                int ringStartBase = _verts.Count;
                for (int i = 0; i < n; i++)
                {
                    Vector3 tang = i == 0
                        ? (spine[1] - spine[0])
                        : (i == n - 1 ? (spine[n - 1] - spine[n - 2]) : (spine[i + 1] - spine[i - 1]));
                    if (tang.sqrMagnitude < 1e-8f) tang = prevTang;
                    tang.Normalize();
                    if (i == n - 1) lastTang = tang;

                    Quaternion transport = Quaternion.FromToRotation(prevTang, tang);
                    normalU = transport * normalU;
                    normalU -= tang * Vector3.Dot(normalU, tang);
                    if (normalU.sqrMagnitude < 1e-6f)
                    {
                        normalU = Vector3.Cross(Mathf.Abs(tang.y) < 0.9f ? Vector3.up : Vector3.right, tang);
                    }
                    normalU.Normalize();
                    Vector3 binormV = Vector3.Cross(tang, normalU).normalized;
                    prevTang = tang;

                    Vector2 rad = radiiXY != null && radiiXY.Count > 0
                        ? radiiXY[Mathf.Clamp(i, 0, radiiXY.Count - 1)]
                        : new Vector2(0.04f, 0.04f);
                    float rx = Mathf.Max(0.002f, rad.x);
                    float ry = Mathf.Max(0.002f, rad.y);
                    Color32 col = colors != null && colors.Count > 0
                        ? colors[Mathf.Clamp(i, 0, colors.Count - 1)]
                        : new Color32(220, 215, 205, 255);

                    for (int j = 0; j < k; j++)
                    {
                        float ang = (j * Mathf.PI * 2.0f) / k;
                        Vector3 pos = spine[i] + normalU * (Mathf.Cos(ang) * rx) + binormV * (Mathf.Sin(ang) * ry);
                        AddVert(pos, col);
                    }
                }

                Vector2 r0 = radiiXY != null && radiiXY.Count > 0 ? radiiXY[0] : new Vector2(0.04f, 0.04f);
                Vector2 rEnd = radiiXY != null && radiiXY.Count > 0 ? radiiXY[radiiXY.Count - 1] : new Vector2(0.04f, 0.04f);
                Color32 c0 = colors != null && colors.Count > 0 ? colors[0] : new Color32(220, 215, 205, 255);
                Color32 cEnd = colors != null && colors.Count > 0 ? colors[colors.Count - 1] : c0;

                int startApex = AddVert(spine[0] - firstTang * (Mathf.Min(r0.x, r0.y) * 0.48f), c0);
                int endApex = AddVert(spine[n - 1] + lastTang * (Mathf.Min(rEnd.x, rEnd.y) * 0.48f), cEnd);

                for (int i = 0; i < n - 1; i++)
                {
                    int rA = ringStartBase + i * k;
                    int rB = ringStartBase + (i + 1) * k;
                    for (int j = 0; j < k; j++)
                    {
                        int jNext = (j + 1) % k;
                        int a0 = rA + j;
                        int a1 = rA + jNext;
                        int b0 = rB + j;
                        int b1 = rB + jNext;

                        Vector3 hint1 = (_verts[a0] + _verts[a1] + _verts[b1]) * (1f / 3f) - (spine[i] * 2f + spine[i + 1]) * (1f / 3f);
                        Vector3 hint2 = (_verts[a0] + _verts[b1] + _verts[b0]) * (1f / 3f) - (spine[i] + spine[i + 1] * 2f) * (1f / 3f);
                        EmitOutwardTri(a0, a1, b1, hint1);
                        EmitOutwardTri(a0, b1, b0, hint2);
                    }
                }

                int firstRing = ringStartBase;
                int lastRing = ringStartBase + (n - 1) * k;
                for (int j = 0; j < k; j++)
                {
                    int jNext = (j + 1) % k;
                    int f0 = firstRing + j;
                    int f1 = firstRing + jNext;
                    Vector3 sRad = ((_verts[f0] + _verts[f1]) * 0.5f - spine[0]).normalized;
                    EmitOutwardTri(startApex, f1, f0, sRad * 0.55f - firstTang);

                    int l0 = lastRing + j;
                    int l1 = lastRing + jNext;
                    Vector3 eRad = ((_verts[l0] + _verts[l1]) * 0.5f - spine[n - 1]).normalized;
                    EmitOutwardTri(endApex, l0, l1, eRad * 0.55f + lastTang);
                }
            }

            public void AddSmoothEllipsoid(
                Vector3 center,
                Vector3 radii,
                int latRings,
                int lonSegs,
                Color32 bottomCol,
                Color32 topCol)
            {
                int rings = Mathf.Max(4, latRings);
                int segs = Mathf.Max(6, lonSegs);
                float rx = Mathf.Max(0.001f, radii.x);
                float ry = Mathf.Max(0.001f, radii.y);
                float rz = Mathf.Max(0.001f, radii.z);

                int northPole = AddVert(center + new Vector3(0f, ry, 0f), topCol);
                int ringBase = _verts.Count;

                for (int r = 1; r < rings; r++)
                {
                    float vAng = Mathf.PI * r / rings;
                    float sinV = Mathf.Sin(vAng);
                    float cosV = Mathf.Cos(vAng);
                    Color32 col = Color32.Lerp(bottomCol, topCol, Mathf.Clamp01(cosV * 0.5f + 0.5f));
                    for (int s = 0; s < segs; s++)
                    {
                        float uAng = (Mathf.PI * 2.0f * s) / segs;
                        Vector3 pos = center + new Vector3(
                            sinV * Mathf.Cos(uAng) * rx,
                            cosV * ry,
                            sinV * Mathf.Sin(uAng) * rz);
                        AddVert(pos, col);
                    }
                }

                int southPole = AddVert(center - new Vector3(0f, ry, 0f), bottomCol);

                for (int s = 0; s < segs; s++)
                {
                    int sNext = (s + 1) % segs;
                    int top0 = ringBase + s;
                    int top1 = ringBase + sNext;
                    EmitOutwardTri(northPole, top0, top1, (_verts[top0] + _verts[top1]) * 0.5f - center);

                    int botRing = ringBase + (rings - 2) * segs;
                    int bot0 = botRing + s;
                    int bot1 = botRing + sNext;
                    EmitOutwardTri(southPole, bot1, bot0, (_verts[bot0] + _verts[bot1]) * 0.5f - center);
                }

                for (int r = 0; r < rings - 2; r++)
                {
                    int rA = ringBase + r * segs;
                    int rB = ringBase + (r + 1) * segs;
                    for (int s = 0; s < segs; s++)
                    {
                        int sNext = (s + 1) % segs;
                        int a0 = rA + s;
                        int a1 = rA + sNext;
                        int b0 = rB + s;
                        int b1 = rB + sNext;
                        EmitOutwardTri(a0, a1, b1, (_verts[a0] + _verts[a1] + _verts[b1]) * (1f / 3f) - center);
                        EmitOutwardTri(a0, b1, b0, (_verts[a0] + _verts[b1] + _verts[b0]) * (1f / 3f) - center);
                    }
                }
            }

            public void AddHorizontalRippleRing(float innerR, float outerR, Color32 col, int segs)
            {
                int k = Mathf.Max(8, segs);
                int baseIdx = _verts.Count;
                for (int i = 0; i < k; i++)
                {
                    float a = (Mathf.PI * 2.0f * i) / k;
                    float ca = Mathf.Cos(a);
                    float sa = Mathf.Sin(a);
                    AddVert(new Vector3(ca * innerR, 0f, sa * innerR), col);
                    AddVert(new Vector3(ca * outerR, 0f, sa * outerR), col);
                }
                for (int i = 0; i < k; i++)
                {
                    int iNext = (i + 1) % k;
                    int in0 = baseIdx + i * 2;
                    int out0 = in0 + 1;
                    int in1 = baseIdx + iNext * 2;
                    int out1 = in1 + 1;
                    EmitOutwardTri(in0, out0, out1, Vector3.up);
                    EmitOutwardTri(in0, out1, in1, Vector3.up);
                }
            }

            public Mesh ToMesh(string meshName)
            {
                for (int i = 0; i < _norms.Count; i++)
                {
                    Vector3 n = _norms[i];
                    _norms[i] = n.sqrMagnitude > 1e-12f ? n.normalized : Vector3.up;
                }
                Mesh m = new Mesh { name = meshName };
                if (_verts.Count > 65000)
                {
                    m.indexFormat = IndexFormat.UInt32;
                }
                m.SetVertices(_verts);
                m.SetNormals(_norms);
                m.SetUVs(0, _uvs);
                m.SetColors(_cols);
                m.SetTriangles(_tris, 0, calculateBounds: true);
                return m;
            }
        }
    }
}
