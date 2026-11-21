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
            public FaunaMemberState[] Members;
            public bool IsSubtreeVisible = true;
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
        [SerializeField] private GameObject egretPrefab;

        private readonly Dictionary<string, HabitatFlockRuntime> _flocks = new Dictionary<string, HabitatFlockRuntime>(28);
        private readonly List<HabitatFlockRuntime> _flockList = new List<HabitatFlockRuntime>(28);
        private WorldHeightSampler _heightSampler;
        private Material _cachedRuntimeMat;
        private bool _supplementalZonesSpawned;
        private int _qualityLevel = 1;
        private bool _isHeadlessMode;

        public int HabitatCount => _flockList.Count;
        public bool IsHeadlessMode => _isHeadlessMode;

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
        }

        public void SetHeightSampler(WorldHeightSampler sampler)
        {
            _heightSampler = sampler;
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
        }

        public void SyncEcologicalZones(EcologicalZoneManifest[] zones)
        {
            if (zones == null)
            {
                return;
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
            }

            EnsureSupplementalGhibliEcologyZones();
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
                Members = members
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
                    if (sharedMat != null)
                    {
                        inst = BuildPapilioButterflyObject(sharedMat, memberIndex);
                    }
                    break;
                }

                case FaunaBehaviorKind.WadingShoreline:
                {
                    if (sharedMat != null)
                    {
                        inst = BuildArticulatedWadingEgretObject(sharedMat, transform, memberIndex, ref state);
                    }
                    break;
                }

                case FaunaBehaviorKind.SoaringAerial:
                {
                    if (isRiverSwallow && sharedMat != null)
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
                            inst = Instantiate(egretPrefab, transform);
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
                    if (sharedMat != null)
                    {
                        inst = new GameObject();
                        inst.transform.SetParent(transform, worldPositionStays: false);
                        inst.AddComponent<MeshFilter>().sharedMesh = GetOrCreateDuckMesh();
                        inst.AddComponent<MeshRenderer>().sharedMaterial = sharedMat;
                        float sc = memberIndex == 0 ? 1.12f : (0.90f + (memberIndex % 3) * 0.08f);
                        inst.transform.localScale = Vector3.one * sc;
                    }
                    else if (egretPrefab != null)
                    {
                        inst = Instantiate(egretPrefab, transform);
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

            if (inst != null)
            {
                inst.name = $"{z.zone_id}_{memberIndex}";
            }
            return inst;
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
                new Vector3(0f, 0.36f, 0.16f),
                _sharedPerchedEgretNeckHeadMesh,
                sharedMat,
                castShadows: false);

            EnsureWadingEgretMeshes();
            state.PerchedWingL = CreateArticulatedPart(
                egretRoot.transform,
                "WingLeft",
                new Vector3(-0.085f, 0.36f, 0.02f),
                _sharedWadingEgretWingLMesh,
                sharedMat,
                castShadows: false);
            state.PerchedWingR = CreateArticulatedPart(
                egretRoot.transform,
                "WingRight",
                new Vector3(0.085f, 0.36f, 0.02f),
                _sharedWadingEgretWingRMesh,
                sharedMat,
                castShadows: false);

            if (state.PerchedWingL != null) state.PerchedWingL.localRotation = Quaternion.Euler(0f, 74f, -70f);
            if (state.PerchedWingR != null) state.PerchedWingR.localRotation = Quaternion.Euler(0f, -74f, 70f);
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

            Camera cam = Camera.main;
            bool hasCam = cam != null;
            Vector3 camPos = hasCam ? cam.transform.position : Vector3.zero;
            int frameCount = Time.frameCount;
            const float farThrottleSq = 155f * 155f;
            float cullDistM = _qualityLevel <= 0 ? 125f : (_qualityLevel == 1 ? 210f : 360f);
            float cullDistSq = cullDistM * cullDistM;
            float beeCullDistSq = _qualityLevel <= 0 ? 75f * 75f : 125f * 125f;

            for (int i = 0; i < _flockList.Count; i++)
            {
                HabitatFlockRuntime flock = _flockList[i];
                FaunaMemberState[] members = flock.Members;
                int count = members.Length;
                float stepDt = dt;
                if (hasCam)
                {
                    float distSq = (flock.TargetCenter - camPos).sqrMagnitude;
                    float maxSq = flock.Behavior == FaunaBehaviorKind.BuzzingHoneybee ? beeCullDistSq : cullDistSq;
                    if (distSq > maxSq)
                    {
                        if (flock.IsSubtreeVisible)
                        {
                            flock.IsSubtreeVisible = false;
                            for (int m = 0; m < count; m++)
                            {
                                if (members[m].Root != null)
                                {
                                    members[m].Root.gameObject.SetActive(false);
                                }
                            }
                        }
                        continue;
                    }
                    if (!flock.IsSubtreeVisible)
                    {
                        flock.IsSubtreeVisible = true;
                        for (int m = 0; m < count; m++)
                        {
                            if (members[m].Root != null)
                            {
                                members[m].Root.gameObject.SetActive(true);
                            }
                        }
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

                    switch (flock.Behavior)
                    {
                        case FaunaBehaviorKind.BuzzingHoneybee:
                            StepHoneybeeSwarm(flock, ref st, m, timeSec, stepDt);
                            break;
                        case FaunaBehaviorKind.FlutteringButterfly:
                            StepFlutteringButterfly(flock, ref st, m, timeSec, stepDt);
                            break;
                        case FaunaBehaviorKind.SoaringAerial:
                            StepSoaringBird(flock, ref st, m, timeSec, stepDt);
                            break;
                        case FaunaBehaviorKind.WadingShoreline:
                            StepWadingEgret(flock, ref st, m, timeSec, stepDt);
                            break;
                        case FaunaBehaviorKind.SwimmingWaterfowl:
                            StepSwimmingWaterfowl(flock, ref st, m, timeSec, stepDt);
                            break;
                        case FaunaBehaviorKind.AquaticFishSchool:
                            StepAquaticFish(flock, ref st, m, timeSec, stepDt);
                            break;
                        default:
                            StepGrazingTerrestrial(flock, members, ref st, m, timeSec, stepDt);
                            break;
                    }
                }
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

            if (_heightSampler != null)
            {
                float bedY = _heightSampler.SampleTerrainHeight(wx, wz);
                float waterY = _heightSampler.SampleWaterSurfaceY(wx, wz);
                wy = Mathf.Clamp(bedY, waterY - 0.18f, bedY);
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

            // Folded wings tucked neatly at sides (slight balance flick during strike!)
            float strikeWingFlick = (cycle >= 0.68f && cycle < 0.78f) ? 14f : 0f;
            if (st.LeftWing != null) st.LeftWing.localRotation = Quaternion.Euler(0f, 72f - strikeWingFlick, -68f + strikeWingFlick);
            if (st.RightWing != null) st.RightWing.localRotation = Quaternion.Euler(0f, -72f + strikeWingFlick, 68f - strikeWingFlick);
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

                float targetX = st.AnchorXZ.x + Mathf.Cos(st.OrbitPhase) * radius;
                float targetZ = st.AnchorXZ.z + Mathf.Sin(st.OrbitPhase) * (radius * 0.78f);
                float lerpAlpha = 1.0f - Mathf.Exp(-4.2f * dt);
                wx = Mathf.Lerp(cur.x, targetX, lerpAlpha);
                wz = Mathf.Lerp(cur.z, targetZ, lerpAlpha);

                moveTangent = new Vector3(-Mathf.Sin(st.OrbitPhase), 0f, Mathf.Cos(st.OrbitPhase) * 0.78f);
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
                    ? Mathf.Abs(Mathf.Sin(t * 18.0f)) * 22.0f
                    : 0f;
                if (st.PerchedWingL != null) st.PerchedWingL.localRotation = Quaternion.Euler(0f, 74f - balanceFlutter, -70f + balanceFlutter);
                if (st.PerchedWingR != null) st.PerchedWingR.localRotation = Quaternion.Euler(0f, -74f + balanceFlutter, 70f - balanceFlutter);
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

        private Material ResolveSharedGouacheMaterial()
        {
            if (egretPrefab != null)
            {
                MeshRenderer r = egretPrefab.GetComponentInChildren<MeshRenderer>();
                if (r != null && r.sharedMaterial != null)
                {
                    if (r.sharedMaterial.enableInstancing) r.sharedMaterial.enableInstancing = false;
                    return r.sharedMaterial;
                }
            }
            if (buffaloPrefab != null)
            {
                MeshRenderer r = buffaloPrefab.GetComponentInChildren<MeshRenderer>();
                if (r != null && r.sharedMaterial != null)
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

        private static void EnsureWadingEgretMeshes()
        {
            if (_sharedWadingEgretBodyMesh != null) return;

            Color32 ivoryPlumage = GhibliMeshBuilder.Hex("#f9f8f2");
            Color32 shadowPlume  = GhibliMeshBuilder.Hex("#e6e8ec");
            Color32 beakGold     = GhibliMeshBuilder.Hex("#e8a526");
            Color32 eyeDark      = GhibliMeshBuilder.Hex("#1f2429");
            Color32 legSlate     = GhibliMeshBuilder.Hex("#475159");
            Color32 toeYellow    = GhibliMeshBuilder.Hex("#d4b43b");
            Color32 silverFish   = GhibliMeshBuilder.Hex("#dce6ef");

            // 1. Streamlined teardrop wading egret body
            GhibliMeshBuilder body = new GhibliMeshBuilder();
            body.AddCylinderY(new Vector3(0f, 0.42f, -0.34f), 0.56f, 0.045f, 0.145f, 8, ivoryPlumage, Quaternion.Euler(86f, 0f, 0f));
            body.AddCylinderY(new Vector3(0f, 0.44f,  0.22f), 0.18f, 0.145f, 0.065f, 8, ivoryPlumage, Quaternion.Euler(84f, 0f, 0f));
            body.AddBox(new Vector3(0f, 0.46f, -0.32f), new Vector3(0.09f, 0.03f, 0.22f), shadowPlume, Quaternion.Euler(-8f, 0f, 0f));
            _sharedWadingEgretBodyMesh = body.ToMesh("RuntimeWadingEgretBody_Mesh");

            // 2. Lower S-curve neck segment (pivots at breast (0, 0.46, 0.24) up to (0, 0.24, -0.05))
            GhibliMeshBuilder neckLo = new GhibliMeshBuilder();
            neckLo.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0f, -0.03f, -0.02f),
                    new Vector3(0f,  0.11f,  0.04f),
                    new Vector3(0f,  0.25f, -0.05f)
                },
                0.052f, 0.038f, 7, ivoryPlumage, ivoryPlumage);
            _sharedWadingEgretNeckLowerMesh = neckLo.ToMesh("RuntimeWadingEgretNeckLo_Mesh");

            // 3. Upper S-curve neck + head + occipital plume + golden dagger beak (pivots at (0, 0.24, -0.05))
            GhibliMeshBuilder headBeak = new GhibliMeshBuilder();
            headBeak.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0f, -0.02f,  0.00f),
                    new Vector3(0f,  0.09f,  0.03f),
                    new Vector3(0f,  0.14f,  0.11f)
                },
                0.038f, 0.034f, 7, ivoryPlumage, ivoryPlumage);
            headBeak.AddCylinderY(new Vector3(0f, 0.14f, 0.08f), 0.10f, 0.040f, 0.032f, 7, ivoryPlumage, Quaternion.Euler(88f, 0f, 0f));
            headBeak.AddBox(new Vector3(-0.034f, 0.15f, 0.13f), new Vector3(0.012f, 0.016f, 0.018f), eyeDark);
            headBeak.AddBox(new Vector3( 0.034f, 0.15f, 0.13f), new Vector3(0.012f, 0.016f, 0.018f), eyeDark);
            headBeak.AddTubeAlongPolyline(
                new[] { new Vector3(0f, 0.16f, 0.07f), new Vector3(0f, 0.19f, -0.06f) },
                0.012f, 0.004f, 5, ivoryPlumage, shadowPlume);
            headBeak.AddCylinderY(new Vector3(0f, 0.13f, 0.17f), 0.26f, 0.026f, 0.004f, 6, beakGold, Quaternion.Euler(96f, 0f, 0f));
            _sharedWadingEgretHeadBeakMesh = headBeak.ToMesh("RuntimeWadingEgretHeadBeak_Mesh");

            // 4. Articulated wading stilt leg (pivots at hip y = 0.41 -> yellow wading toes flush at y = -0.41)
            GhibliMeshBuilder leg = new GhibliMeshBuilder();
            leg.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0f,  0.03f,  0.00f),
                    new Vector3(0f, -0.18f, -0.03f),
                    new Vector3(0f, -0.40f,  0.01f)
                },
                0.022f, 0.014f, 5, legSlate, legSlate);
            leg.AddBox(new Vector3( 0.00f, -0.405f, 0.045f), new Vector3(0.014f, 0.012f, 0.085f), toeYellow);
            leg.AddBox(new Vector3(-0.022f, -0.405f, 0.038f), new Vector3(0.012f, 0.012f, 0.072f), toeYellow, Quaternion.Euler(0f, -22f, 0f));
            leg.AddBox(new Vector3( 0.022f, -0.405f, 0.038f), new Vector3(0.012f, 0.012f, 0.072f), toeYellow, Quaternion.Euler(0f,  22f, 0f));
            _sharedWadingEgretLegMesh = leg.ToMesh("RuntimeWadingEgretLeg_Mesh");

            // 5. Wings & tiny silver prey minnow
            GhibliMeshBuilder wL = new GhibliMeshBuilder();
            wL.AddBox(new Vector3(-0.32f, 0f,  0.02f), new Vector3(0.64f, 0.040f, 0.32f), GhibliMeshBuilder.Hex("#ffffff"));
            wL.AddBox(new Vector3(-0.72f, 0f, -0.04f), new Vector3(0.38f, 0.028f, 0.22f), ivoryPlumage, Quaternion.Euler(0f, 12f, 0f));
            _sharedWadingEgretWingLMesh = wL.ToMesh("RuntimeWadingEgretWingL_Mesh");

            GhibliMeshBuilder wR = new GhibliMeshBuilder();
            wR.AddBox(new Vector3(0.32f, 0f,  0.02f), new Vector3(0.64f, 0.040f, 0.32f), GhibliMeshBuilder.Hex("#ffffff"));
            wR.AddBox(new Vector3(0.72f, 0f, -0.04f), new Vector3(0.38f, 0.028f, 0.22f), ivoryPlumage, Quaternion.Euler(0f, -12f, 0f));
            _sharedWadingEgretWingRMesh = wR.ToMesh("RuntimeWadingEgretWingR_Mesh");

            GhibliMeshBuilder fish = new GhibliMeshBuilder();
            fish.AddCylinderY(new Vector3(-0.06f, 0f, 0f), 0.12f, 0.014f, 0.010f, 5, silverFish, Quaternion.Euler(0f, 0f, -90f));
            fish.AddBox(new Vector3(0.07f, 0f, 0f), new Vector3(0.035f, 0.024f, 0.006f), silverFish);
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
            state.LeftWing = CreateArticulatedPart(root.transform, "WingLeft", new Vector3(-0.11f, 0.46f, 0.02f), _sharedWadingEgretWingLMesh, mat, false);
            state.RightWing = CreateArticulatedPart(root.transform, "WingRight", new Vector3(0.11f, 0.46f, 0.02f), _sharedWadingEgretWingRMesh, mat, false);
            state.NeckHead = CreateArticulatedPart(root.transform, "NeckHead", new Vector3(0f, 0.46f, 0.24f), _sharedWadingEgretNeckLowerMesh, mat, true);
            state.UpperHeadBeak = CreateArticulatedPart(state.NeckHead, "UpperHeadBeak", new Vector3(0f, 0.24f, -0.05f), _sharedWadingEgretHeadBeakMesh, mat, true);
            state.PreyMinnow = CreateArticulatedPart(state.UpperHeadBeak, "PreyMinnow", new Vector3(0f, 0.11f, 0.36f), _sharedPreyMinnowMesh, mat, false);
            if (state.PreyMinnow != null) state.PreyMinnow.localScale = Vector3.zero;

            float sc = 0.94f + (memberIndex % 3) * 0.07f;
            root.transform.localScale = Vector3.one * sc;
            return root;
        }

        private static void EnsurePerchedCattleEgretMeshes()
        {
            if (_sharedPerchedEgretBodyMesh != null) return;

            Color32 ivory = GhibliMeshBuilder.Hex("#fcfbf7");
            Color32 beakGold = GhibliMeshBuilder.Hex("#e8a526");
            Color32 legYellow = GhibliMeshBuilder.Hex("#6e7652");
            Color32 eyeDark = GhibliMeshBuilder.Hex("#1f2429");

            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddCylinderY(new Vector3(0f, 0.34f, -0.24f), 0.44f, 0.04f, 0.115f, 8, ivory, Quaternion.Euler(80f, 0f, 0f));
            b.AddCylinderY(new Vector3(0f, 0.36f,  0.14f), 0.14f, 0.115f, 0.05f, 8, ivory, Quaternion.Euler(78f, 0f, 0f));
            b.AddCylinderY(new Vector3(-0.045f, 0f, 0f), 0.32f, 0.015f, 0.018f, 5, legYellow);
            b.AddCylinderY(new Vector3( 0.045f, 0f, 0f), 0.32f, 0.015f, 0.018f, 5, legYellow);
            _sharedPerchedEgretBodyMesh = b.ToMesh("RuntimePerchedCattleEgretBody_Mesh");

            GhibliMeshBuilder nh = new GhibliMeshBuilder();
            nh.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0f, -0.02f,  0.00f),
                    new Vector3(0f,  0.14f, -0.03f),
                    new Vector3(0f,  0.24f,  0.06f)
                },
                0.042f, 0.032f, 7, ivory, ivory);
            nh.AddCylinderY(new Vector3(0f, 0.24f, 0.04f), 0.08f, 0.036f, 0.028f, 7, ivory, Quaternion.Euler(88f, 0f, 0f));
            nh.AddBox(new Vector3(-0.030f, 0.25f, 0.08f), new Vector3(0.010f, 0.014f, 0.014f), eyeDark);
            nh.AddBox(new Vector3( 0.030f, 0.25f, 0.08f), new Vector3(0.010f, 0.014f, 0.014f), eyeDark);
            nh.AddCylinderY(new Vector3(0f, 0.23f, 0.11f), 0.18f, 0.022f, 0.004f, 6, beakGold, Quaternion.Euler(95f, 0f, 0f));
            _sharedPerchedEgretNeckHeadMesh = nh.ToMesh("RuntimePerchedCattleEgretNeck_Mesh");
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
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(new Vector3(0f, 0.12f, 0f), new Vector3(0.32f, 0.20f, 0.52f), GhibliMeshBuilder.Hex("#d8cec0"));
            b.AddBox(new Vector3(0f, 0.28f, 0.20f), new Vector3(0.16f, 0.20f, 0.16f), GhibliMeshBuilder.Hex("#2b737a"));
            b.AddBox(new Vector3(0f, 0.30f, 0.34f), new Vector3(0.10f, 0.06f, 0.16f), GhibliMeshBuilder.Hex("#e3a329"));
            _sharedDuckMesh = b.ToMesh("RuntimeMallardDuck_Mesh");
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
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            float hoofH = Mathf.Min(0.11f, pivotHeight * 0.16f);
            Vector3[] legSpine =
            {
                new Vector3(0f,  rShoulder * 0.65f, 0f),
                new Vector3(0f,  0f, 0f),
                new Vector3(0f, -pivotHeight * 0.52f, kneeBendZ),
                new Vector3(0f, -pivotHeight + hoofH * 0.85f, 0.008f)
            };
            b.AddTubeAlongPolyline(legSpine, rShoulder, rKnee, 7, coatCol, coatCol, capEnds: true);
            b.AddCylinderY(new Vector3(0f, -pivotHeight, 0.012f), hoofH, rHoof * 1.06f, rHoof * 0.95f, 7, hoofCol);
            return b.ToMesh(name);
        }

        private static void AppendCreatureEyes(GhibliMeshBuilder b, float halfX, float y, float z)
        {
            Color32 darkEye = GhibliMeshBuilder.Hex("#1c1918");
            Color32 sparkle = GhibliMeshBuilder.Hex("#ffffff");
            for (int s = -1; s <= 1; s += 2)
            {
                b.AddBox(new Vector3(s * halfX, y, z), new Vector3(0.018f, 0.026f, 0.028f), darkEye);
                b.AddBox(new Vector3(s * (halfX + 0.004f), y + 0.005f, z + 0.006f), new Vector3(0.012f, 0.010f, 0.010f), sparkle);
            }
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
                    Color32 hide = calf ? GhibliMeshBuilder.Hex("#7d7368") : GhibliMeshBuilder.Hex("#4d555e");
                    Color32 hideDark = calf ? GhibliMeshBuilder.Hex("#635a51") : GhibliMeshBuilder.Hex("#394047");
                    Color32 muzzleCol = GhibliMeshBuilder.Hex("#2e3338");
                    Color32 hornBone = calf ? GhibliMeshBuilder.Hex("#bfb5a2") : GhibliMeshBuilder.Hex("#d6cdba");

                    // Sculpted barrel ribcage, shoulder withers hump & rounded haunches
                    GhibliMeshBuilder body = new GhibliMeshBuilder();
                    body.AddTubeAlongPolyline(
                        new[]
                        {
                            new Vector3(0f, 1.04f, -0.82f),
                            new Vector3(0f, 1.06f, -0.25f),
                            new Vector3(0f, 1.12f,  0.34f),
                            new Vector3(0f, 1.06f,  0.68f)
                        },
                        0.44f, 0.46f, 10, hideDark, hide, capEnds: true);
                    // Thoracic shoulder hump
                    body.AddCylinderY(new Vector3(0f, 1.18f, 0.36f), 0.28f, 0.36f, 0.20f, 8, hide, Quaternion.Euler(14f, 0f, 0f));

                    // Articulated NeckHead (pivots at (0, 1.08, 0.58))
                    GhibliMeshBuilder nh = new GhibliMeshBuilder();
                    nh.AddTubeAlongPolyline(
                        new[]
                        {
                            new Vector3(0f, -0.04f, -0.06f),
                            new Vector3(0f,  0.08f,  0.24f),
                            new Vector3(0f,  0.04f,  0.48f)
                        },
                        0.32f, 0.23f, 8, hide, hide, capEnds: true);
                    nh.AddFrustumBox(new Vector3(0f, -0.10f, 0.62f), new Vector2(0.38f, 0.46f), new Vector2(0.28f, 0.38f), 0.34f, hideDark, hide, Quaternion.Euler(22f, 0f, 0f));
                    nh.AddBox(new Vector3(0f, -0.02f, 0.86f), new Vector3(0.28f, 0.18f, 0.14f), muzzleCol, Quaternion.Euler(18f, 0f, 0f));
                    AppendCreatureEyes(nh, 0.18f, 0.14f, 0.60f);

                    for (int s = -1; s <= 1; s += 2)
                    {
                        nh.AddBox(new Vector3(s * 0.26f, 0.10f, 0.44f), new Vector3(0.18f, 0.07f, 0.09f), hideDark, Quaternion.Euler(0f, -s * 18f, -s * 22f));
                        if (calf)
                        {
                            // Cute short budding calf horn nubs!
                            nh.AddTubeAlongPolyline(
                                new[] { new Vector3(s * 0.14f, 0.20f, 0.48f), new Vector3(s * 0.25f, 0.26f, 0.42f) },
                                0.042f, 0.018f, 6, hornBone, hornBone);
                        }
                        else
                        {
                            // Authentic wide swept crescent Trâu Bản Tày horns!
                            nh.AddTubeAlongPolyline(
                                new[]
                                {
                                    new Vector3(s * 0.15f, 0.21f, 0.48f),
                                    new Vector3(s * 0.48f, 0.22f, 0.38f),
                                    new Vector3(s * 0.66f, 0.34f, 0.16f),
                                    new Vector3(s * 0.58f, 0.44f, 0.02f)
                                },
                                0.072f, 0.020f, 7, hornBone, hornBone);
                        }
                    }

                    GhibliMeshBuilder tail = new GhibliMeshBuilder();
                    tail.AddTubeAlongPolyline(
                        new[] { Vector3.zero, new Vector3(0f, -0.34f, -0.10f), new Vector3(0f, -0.58f, -0.14f) },
                        0.042f, 0.022f, 6, hideDark, hideDark);
                    tail.AddCylinderY(new Vector3(0f, -0.68f, -0.15f), 0.14f, 0.016f, 0.042f, 6, muzzleCol);

                    string tag = calf ? "BuffaloCalf" : "BuffaloAdult";
                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh($"Runtime{tag}_Body"),
                        NeckHeadMesh = nh.ToMesh($"Runtime{tag}_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegF", 0.78f, 0.135f, 0.088f, 0.092f, -0.02f, hideDark, muzzleCol),
                        BackLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegB", 0.78f, 0.150f, 0.090f, 0.092f, -0.05f, hideDark, muzzleCol),
                        TailMesh = tail.ToMesh($"Runtime{tag}_Tail"),
                        NeckPivot = new Vector3(0f, 1.08f, 0.58f),
                        TailPivot = new Vector3(0f, 1.12f, -0.88f),
                        EgretPerchOffset = new Vector3(0f, 1.38f, 0.06f),
                        LegX = 0.30f,
                        FrontLegZ = 0.58f,
                        BackLegZ = -0.62f,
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
                    Color32 fawnCoat = GhibliMeshBuilder.Hex("#ba743e");
                    Color32 creamCoat = GhibliMeshBuilder.Hex("#f4ecda");
                    Color32 hoofDark = GhibliMeshBuilder.Hex("#3d2d22");
                    Color32 antlerIvory = GhibliMeshBuilder.Hex("#dfd4be");

                    GhibliMeshBuilder body = new GhibliMeshBuilder();
                    body.AddTubeAlongPolyline(
                        new[] { new Vector3(0f, 0.78f, -0.42f), new Vector3(0f, 0.80f, 0.0f), new Vector3(0f, 0.82f, 0.38f) },
                        0.21f, 0.22f, 9, fawnCoat, fawnCoat, capEnds: true);
                    body.AddBox(new Vector3(0f, 0.65f, 0.0f), new Vector3(0.26f, 0.10f, 0.76f), creamCoat);
                    foreach (float sz in new[] { -0.24f, 0.0f, 0.22f })
                    {
                        body.AddBox(new Vector3(-0.20f, 0.84f, sz), new Vector3(0.036f, 0.042f, 0.052f), creamCoat);
                        body.AddBox(new Vector3( 0.20f, 0.84f, sz + 0.05f), new Vector3(0.036f, 0.042f, 0.052f), creamCoat);
                    }

                    GhibliMeshBuilder nh = new GhibliMeshBuilder();
                    nh.AddTubeAlongPolyline(
                        new[] { new Vector3(0f, -0.02f, -0.02f), new Vector3(0f, 0.24f, 0.12f), new Vector3(0f, 0.42f, 0.20f) },
                        0.12f, 0.082f, 7, fawnCoat, fawnCoat, capEnds: true);
                    nh.AddFrustumBox(new Vector3(0f, 0.36f, 0.32f), new Vector2(0.18f, 0.28f), new Vector2(0.11f, 0.22f), 0.17f, fawnCoat, fawnCoat, Quaternion.Euler(14f, 0f, 0f));
                    nh.AddBox(new Vector3(0f, 0.40f, 0.45f), new Vector3(0.08f, 0.07f, 0.06f), hoofDark);
                    AppendCreatureEyes(nh, 0.088f, 0.46f, 0.28f);
                    nh.AddBox(new Vector3(-0.13f, 0.54f, 0.18f), new Vector3(0.12f, 0.05f, 0.06f), fawnCoat, Quaternion.Euler(0f, -20f, 28f));
                    nh.AddBox(new Vector3( 0.13f, 0.54f, 0.18f), new Vector3(0.12f, 0.05f, 0.06f), fawnCoat, Quaternion.Euler(0f,  20f, -28f));

                    if (stag)
                    {
                        for (int s = -1; s <= 1; s += 2)
                        {
                            nh.AddTubeAlongPolyline(
                                new[] { new Vector3(s * 0.05f, 0.52f, 0.20f), new Vector3(s * 0.15f, 0.78f, 0.16f), new Vector3(s * 0.19f, 0.94f, 0.24f) },
                                0.022f, 0.008f, 5, antlerIvory, antlerIvory);
                            nh.AddTubeAlongPolyline(
                                new[] { new Vector3(s * 0.12f, 0.70f, 0.18f), new Vector3(s * 0.08f, 0.84f, 0.30f) },
                                0.015f, 0.007f, 4, antlerIvory, antlerIvory);
                        }
                    }

                    GhibliMeshBuilder tail = new GhibliMeshBuilder();
                    tail.AddBox(new Vector3(0f, 0.04f, -0.06f), new Vector3(0.08f, 0.14f, 0.10f), creamCoat, Quaternion.Euler(-28f, 0f, 0f));

                    string tag = stag ? "DeerStag" : "DeerDoe";
                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh($"Runtime{tag}_Body"),
                        NeckHeadMesh = nh.ToMesh($"Runtime{tag}_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegF", 0.72f, 0.062f, 0.036f, 0.038f, 0.0f, fawnCoat, hoofDark),
                        BackLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegB", 0.72f, 0.072f, 0.038f, 0.038f, -0.04f, fawnCoat, hoofDark),
                        TailMesh = tail.ToMesh($"Runtime{tag}_Tail"),
                        NeckPivot = new Vector3(0f, 0.84f, 0.36f),
                        TailPivot = new Vector3(0f, 0.84f, -0.46f),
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
                    Color32 coat = white ? GhibliMeshBuilder.Hex("#f0ebe0") : GhibliMeshBuilder.Hex("#8f5334");
                    Color32 mane = white ? GhibliMeshBuilder.Hex("#dcd4c2") : GhibliMeshBuilder.Hex("#2b1d15");
                    Color32 hoof = GhibliMeshBuilder.Hex("#2e2622");

                    GhibliMeshBuilder body = new GhibliMeshBuilder();
                    body.AddTubeAlongPolyline(
                        new[] { new Vector3(0f, 1.04f, -0.60f), new Vector3(0f, 1.02f, 0.0f), new Vector3(0f, 1.08f, 0.56f) },
                        0.31f, 0.32f, 9, coat, coat, capEnds: true);

                    GhibliMeshBuilder nh = new GhibliMeshBuilder();
                    nh.AddTubeAlongPolyline(
                        new[] { new Vector3(0f, -0.02f, -0.04f), new Vector3(0f, 0.28f, 0.16f), new Vector3(0f, 0.50f, 0.28f) },
                        0.21f, 0.13f, 8, coat, coat, capEnds: true);
                    nh.AddBox(new Vector3(0f, 0.28f, 0.06f), new Vector3(0.06f, 0.48f, 0.14f), mane, Quaternion.Euler(28f, 0f, 0f));
                    nh.AddFrustumBox(new Vector3(0f, 0.38f, 0.46f), new Vector2(0.22f, 0.40f), new Vector2(0.14f, 0.32f), 0.22f, coat, coat, Quaternion.Euler(26f, 0f, 0f));
                    AppendCreatureEyes(nh, 0.105f, 0.52f, 0.36f);
                    nh.AddBox(new Vector3(-0.08f, 0.62f, 0.28f), new Vector3(0.05f, 0.12f, 0.05f), coat, Quaternion.Euler(10f, 0f, 10f));
                    nh.AddBox(new Vector3( 0.08f, 0.62f, 0.28f), new Vector3(0.05f, 0.12f, 0.05f), coat, Quaternion.Euler(10f, 0f, -10f));

                    GhibliMeshBuilder tail = new GhibliMeshBuilder();
                    tail.AddTubeAlongPolyline(
                        new[] { Vector3.zero, new Vector3(0f, -0.36f, -0.18f), new Vector3(0f, -0.68f, -0.22f) },
                        0.075f, 0.035f, 6, mane, mane);

                    string tag = white ? "HorseWhite" : "HorseChestnut";
                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh($"Runtime{tag}_Body"),
                        NeckHeadMesh = nh.ToMesh($"Runtime{tag}_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegF", 0.94f, 0.092f, 0.052f, 0.058f, 0.0f, coat, hoof),
                        BackLegMesh = BuildArticulatedLimbMesh($"Runtime{tag}_LegB", 0.94f, 0.108f, 0.055f, 0.058f, -0.05f, coat, hoof),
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
                    Color32 goatCoat = GhibliMeshBuilder.Hex("#dfd9cc");
                    Color32 goatDark = GhibliMeshBuilder.Hex("#5e574e");

                    GhibliMeshBuilder body = new GhibliMeshBuilder();
                    body.AddTubeAlongPolyline(
                        new[] { new Vector3(0f, 0.58f, -0.32f), new Vector3(0f, 0.60f, 0.0f), new Vector3(0f, 0.62f, 0.30f) },
                        0.19f, 0.20f, 8, goatCoat, goatCoat, capEnds: true);

                    GhibliMeshBuilder nh = new GhibliMeshBuilder();
                    nh.AddTubeAlongPolyline(new[] { Vector3.zero, new Vector3(0f, 0.28f, 0.16f) }, 0.11f, 0.08f, 6, goatCoat, goatCoat, capEnds: true);
                    nh.AddBox(new Vector3(0f, 0.28f, 0.24f), new Vector3(0.15f, 0.15f, 0.23f), goatCoat, Quaternion.Euler(18f, 0f, 0f));
                    nh.AddCylinderY(new Vector3(0f, 0.10f, 0.28f), 0.12f, 0.014f, 0.034f, 5, goatCoat);
                    AppendCreatureEyes(nh, 0.075f, 0.31f, 0.24f);
                    for (int s = -1; s <= 1; s += 2)
                    {
                        nh.AddTubeAlongPolyline(
                            new[] { new Vector3(s * 0.045f, 0.36f, 0.20f), new Vector3(s * 0.075f, 0.52f, 0.06f) },
                            0.024f, 0.008f, 5, goatDark, goatDark);
                    }

                    GhibliMeshBuilder tail = new GhibliMeshBuilder();
                    tail.AddBox(new Vector3(0f, 0.05f, -0.04f), new Vector3(0.06f, 0.12f, 0.07f), goatCoat, Quaternion.Euler(26f, 0f, 0f));

                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh("RuntimeGoat_Body"),
                        NeckHeadMesh = nh.ToMesh("RuntimeGoat_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh("RuntimeGoat_LegF", 0.54f, 0.056f, 0.035f, 0.038f, 0.0f, goatCoat, goatDark),
                        BackLegMesh = BuildArticulatedLimbMesh("RuntimeGoat_LegB", 0.54f, 0.064f, 0.036f, 0.038f, -0.03f, goatCoat, goatDark),
                        TailMesh = tail.ToMesh("RuntimeGoat_Tail"),
                        NeckPivot = new Vector3(0f, 0.62f, 0.28f),
                        TailPivot = new Vector3(0f, 0.64f, -0.36f),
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
                    Color32 rufousFur = GhibliMeshBuilder.Hex("#b86436");
                    Color32 creamRuff = GhibliMeshBuilder.Hex("#f2e6cf");
                    Color32 darkNose  = GhibliMeshBuilder.Hex("#26201d");

                    GhibliMeshBuilder body = new GhibliMeshBuilder();
                    body.AddTubeAlongPolyline(
                        new[] { new Vector3(0f, 0.36f, -0.22f), new Vector3(0f, 0.37f, 0.0f), new Vector3(0f, 0.39f, 0.20f) },
                        0.135f, 0.145f, 8, rufousFur, rufousFur, capEnds: true);
                    body.AddCylinderY(new Vector3(0f, 0.40f, 0.18f), 0.14f, 0.165f, 0.135f, 8, creamRuff, Quaternion.Euler(65f, 0f, 0f));

                    GhibliMeshBuilder nh = new GhibliMeshBuilder();
                    nh.AddCylinderY(new Vector3(0f, 0.04f, 0.02f), 0.12f, 0.11f, 0.09f, 8, creamRuff, Quaternion.Euler(42f, 0f, 0f));
                    nh.AddBox(new Vector3(0f, 0.13f, 0.12f), new Vector3(0.15f, 0.14f, 0.16f), rufousFur);
                    nh.AddBox(new Vector3(0f, 0.10f, 0.23f), new Vector3(0.08f, 0.075f, 0.10f), darkNose);
                    AppendCreatureEyes(nh, 0.068f, 0.15f, 0.17f);
                    nh.AddCylinderY(new Vector3(-0.055f, 0.20f, 0.10f), 0.085f, 0.034f, 0.006f, 4, rufousFur);
                    nh.AddCylinderY(new Vector3( 0.055f, 0.20f, 0.10f), 0.085f, 0.034f, 0.006f, 4, rufousFur);

                    GhibliMeshBuilder tail = new GhibliMeshBuilder();
                    tail.AddTubeAlongPolyline(
                        new[] { Vector3.zero, new Vector3(0f, 0.16f, -0.10f), new Vector3(0f, 0.15f, 0.02f) },
                        0.044f, 0.030f, 6, rufousFur, creamRuff);

                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh("RuntimeBacHaDog_Body"),
                        NeckHeadMesh = nh.ToMesh("RuntimeBacHaDog_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh("RuntimeBacHaDog_LegF", 0.35f, 0.044f, 0.028f, 0.032f, 0.0f, rufousFur, creamRuff),
                        BackLegMesh = BuildArticulatedLimbMesh("RuntimeBacHaDog_LegB", 0.35f, 0.050f, 0.030f, 0.032f, -0.025f, rufousFur, creamRuff),
                        TailMesh = tail.ToMesh("RuntimeBacHaDog_Tail"),
                        NeckPivot = new Vector3(0f, 0.41f, 0.22f),
                        TailPivot = new Vector3(0f, 0.41f, -0.26f),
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

                default: // TonkinMonkey (Voọc Mũi Hếch)
                {
                    Color32 charcoalFur = GhibliMeshBuilder.Hex("#2c313a");
                    Color32 creamRuff   = GhibliMeshBuilder.Hex("#f2e3c2");
                    Color32 snubFace    = GhibliMeshBuilder.Hex("#e8b998");
                    Color32 throatGold  = GhibliMeshBuilder.Hex("#df823b");

                    GhibliMeshBuilder body = new GhibliMeshBuilder();
                    body.AddCylinderY(new Vector3(0f, 0.34f, -0.06f), 0.42f, 0.145f, 0.135f, 8, charcoalFur, Quaternion.Euler(46f, 0f, 0f));
                    body.AddBox(new Vector3(0f, 0.46f, 0.11f), new Vector3(0.22f, 0.24f, 0.12f), creamRuff, Quaternion.Euler(40f, 0f, 0f));
                    body.AddBox(new Vector3(0f, 0.54f, 0.18f), new Vector3(0.14f, 0.08f, 0.08f), throatGold);

                    GhibliMeshBuilder nh = new GhibliMeshBuilder();
                    nh.AddCylinderY(new Vector3(0f, 0.02f, 0.02f), 0.18f, 0.122f, 0.110f, 8, creamRuff);
                    nh.AddCylinderY(new Vector3(0f, 0.06f, 0.00f), 0.15f, 0.115f, 0.102f, 8, charcoalFur);
                    nh.AddBox(new Vector3(0f, 0.10f, 0.11f), new Vector3(0.13f, 0.11f, 0.06f), snubFace);
                    AppendCreatureEyes(nh, 0.036f, 0.11f, 0.135f);

                    GhibliMeshBuilder tail = new GhibliMeshBuilder();
                    tail.AddTubeAlongPolyline(
                        new[]
                        {
                            Vector3.zero,
                            new Vector3(0f, 0.20f, -0.28f),
                            new Vector3(0f, 0.42f, -0.48f),
                            new Vector3(0f, 0.34f, -0.66f)
                        },
                        0.036f, 0.022f, 6, charcoalFur, creamRuff);

                    spec = new QuadrupedRigSpec
                    {
                        BodyMesh = body.ToMesh("RuntimeMonkey_Body"),
                        NeckHeadMesh = nh.ToMesh("RuntimeMonkey_NeckHead"),
                        FrontLegMesh = BuildArticulatedLimbMesh("RuntimeMonkey_LegF", 0.44f, 0.045f, 0.032f, 0.034f, 0.02f, charcoalFur, creamRuff),
                        BackLegMesh = BuildArticulatedLimbMesh("RuntimeMonkey_LegB", 0.38f, 0.050f, 0.034f, 0.036f, -0.02f, charcoalFur, creamRuff),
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
    }
}
