using System.Collections.Generic;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Simulation
{
    /// <summary>
    /// Renders and animates all 10 Na Hang ecological fauna habitats synced from world_vectors.json
    /// and FastAPI v2 WorldSyncFramePayload.ecological_zones:
    /// - Soaring river egret &amp; highland songbird flocks (figure-8 thermal glides, bank roll, flap-and-glide wings)
    /// - Wading Sông Gâm shoreline white egrets (shallow bank resolution, stalking &amp; foraging dips)
    /// - V-formation swimming reservoir waterfowl (Hào Nam calm cove)
    /// - Sinuous golden carp &amp; Cá Lăng schools beneath emerald cove water
    /// - Grazing Trâu Bản Tày water buffalo &amp; highland terrestrial herds (dry-land pasture loops &amp; graze pauses)
    /// Zero per-frame managed heap allocations in Update().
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
            FlutteringButterfly = 5
        }

        private struct FaunaMemberState
        {
            public Transform Root;
            public Transform LeftWing;
            public Transform RightWing;
            public Vector3 AnchorXZ;
            public float OrbitPhase;
            public float RadiusScale;
            public float SpeedScale;
            public float PhaseSeed;
            public float SmoothedYawRad;
            public float SmoothedPitchDeg;
            public float SmoothedRollDeg;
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
        }

        private readonly struct FaunaTintKey : System.IEquatable<FaunaTintKey>
        {
            public readonly int MeshId;
            public readonly int R;
            public readonly int G;
            public readonly int B;
            public readonly int A;

            public FaunaTintKey(int meshId, Color c)
            {
                MeshId = meshId;
                R = Mathf.RoundToInt(c.r * 100f);
                G = Mathf.RoundToInt(c.g * 100f);
                B = Mathf.RoundToInt(c.b * 100f);
                A = Mathf.RoundToInt(c.a * 100f);
            }

            public bool Equals(FaunaTintKey other) =>
                MeshId == other.MeshId && R == other.R && G == other.G && B == other.B && A == other.A;

            public override bool Equals(object obj) => obj is FaunaTintKey other && Equals(other);

            public override int GetHashCode()
            {
                unchecked
                {
                    int h = MeshId;
                    h = (h * 397) ^ R;
                    h = (h * 397) ^ G;
                    h = (h * 397) ^ B;
                    h = (h * 397) ^ A;
                    return h;
                }
            }
        }

        private static readonly Dictionary<FaunaTintKey, Mesh> TintedMeshCache = new Dictionary<FaunaTintKey, Mesh>(16);
        private static readonly int IdDayFactor = Shader.PropertyToID("_FreeGuyDayFactor");
        private static Mesh _sharedCarpMesh;
        private static Mesh _sharedDuckMesh;
        private static Mesh _sharedDeerDoeMesh;
        private static Mesh _sharedDeerStagMesh;
        private static Mesh _sharedHorseChestnutMesh;
        private static Mesh _sharedHorseWhiteMesh;
        private static Mesh _sharedMountainGoatMesh;
        private static Mesh _sharedTonkinMonkeyMesh;
        private static Mesh _sharedBacHaDogMesh;
        private static Mesh _sharedSongbirdBodyMesh;
        private static Mesh _sharedSongbirdWingLMesh;
        private static Mesh _sharedSongbirdWingRMesh;
        private static Mesh _sharedButterflyBodyMesh;
        private static Mesh _sharedButterflyWingLMesh;
        private static Mesh _sharedButterflyWingRMesh;

        [SerializeField] private GameObject buffaloPrefab;
        [SerializeField] private GameObject egretPrefab;

        private readonly Dictionary<string, HabitatFlockRuntime> _flocks = new Dictionary<string, HabitatFlockRuntime>(20);
        private readonly List<HabitatFlockRuntime> _flockList = new List<HabitatFlockRuntime>(20);
        private WorldHeightSampler _heightSampler;
        private bool _meadowButterfliesSpawned;

        public int HabitatCount => _flockList.Count;

        public void SetHeightSampler(WorldHeightSampler sampler)
        {
            _heightSampler = sampler;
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
                flock.PatrolRadiusM = Mathf.Max(5.0f, z.patrol_radius_m);
                flock.SpeedMps = Mathf.Max(0.35f, z.speed_m_per_s);
            }

            EnsureMeadowButterflySwarms();
        }

        private void EnsureMeadowButterflySwarms()
        {
            if (_meadowButterfliesSpawned)
            {
                return;
            }
            _meadowButterfliesSpawned = true;

            // 4 Sunlit Studio Ghibli Papilio paris (Turquoise-Emerald Swallowtail) Paired Butterfly Swarms over Wildflower Meadows!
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
                if (_flocks.ContainsKey(bm.id))
                {
                    continue;
                }
                EcologicalZoneManifest z = new EcologicalZoneManifest
                {
                    zone_id = bm.id,
                    species_name = "Papilio paris Emerald Swallowtail Butterfly",
                    vietnamese_name = bm.viName,
                    habitat_type = "Sunlit Ghibli wildflower meadow",
                    prefab_key = "Fauna_PapilioButterfly",
                    count = 8, // 4 dancing butterfly pairs per sunlit meadow!
                    center_x = bm.center.x,
                    center_y = bm.center.y,
                    center_z = bm.center.z,
                    patrol_radius_m = bm.radiusM,
                    speed_m_per_s = 1.65f
                };
                HabitatFlockRuntime flock = CreateFlock(z);
                _flocks[bm.id] = flock;
                _flockList.Add(flock);
            }
        }

        private HabitatFlockRuntime CreateFlock(EcologicalZoneManifest z)
        {
            FaunaBehaviorKind behavior = ClassifyBehavior(z);
            int maxCap = behavior == FaunaBehaviorKind.SoaringAerial || behavior == FaunaBehaviorKind.AquaticFishSchool
                ? 12
                : 9;
            int memberCount = Mathf.Clamp(z.count, 1, maxCap);

            Material sharedMat = ResolveSharedGouacheMaterial();
            FaunaMemberState[] members = new FaunaMemberState[memberCount];
            Vector3 zoneCenter = new Vector3(z.center_x, z.center_y, z.center_z);
            float patrolR = Mathf.Max(5.0f, z.patrol_radius_m);

            bool isShuttleSongbird = (z.zone_id ?? "").ToLowerInvariant().Contains("perching")
                || (z.species_name ?? "").ToLowerInvariant().Contains("kingfisher");
            float baseAltOffset = behavior == FaunaBehaviorKind.SoaringAerial
                ? (isShuttleSongbird ? 6.0f : 19.5f)
                : 0.0f;

            for (int m = 0; m < memberCount; m++)
            {
                float frac = memberCount > 1 ? m / (float)memberCount : 0f;
                float seed = (m + 1) * 1.6180339f + (z.zone_id.GetHashCode() & 0xFF) * 0.031f;

                GameObject inst = InstantiateMemberVisual(z, behavior, m, sharedMat);
                Transform rootTr = inst != null ? inst.transform : null;
                Transform wingL = rootTr != null ? rootTr.Find("WingLeft") : null;
                Transform wingR = rootTr != null ? rootTr.Find("WingRight") : null;

                Vector3 anchor = ResolveSafeHabitatAnchor(zoneCenter, patrolR, behavior, m, memberCount);
                float initPhase = frac * Mathf.PI * 2.0f;
                float radiusScale = behavior == FaunaBehaviorKind.SwimmingWaterfowl
                    ? 0.65f
                    : (0.42f + 0.52f * ((m * 37 % 7) / 6.0f));

                if (rootTr != null)
                {
                    Vector3 startPos = ComputeInitialMemberPosition(anchor, zoneCenter, patrolR, behavior, baseAltOffset, initPhase, radiusScale, m);
                    rootTr.SetPositionAndRotation(startPos, Quaternion.Euler(0f, initPhase * Mathf.Rad2Deg, 0f));
                }

                members[m] = new FaunaMemberState
                {
                    Root = rootTr,
                    LeftWing = wingL,
                    RightWing = wingR,
                    AnchorXZ = anchor,
                    OrbitPhase = initPhase,
                    RadiusScale = radiusScale,
                    SpeedScale = 0.88f + ((m * 19 % 5) * 0.06f),
                    PhaseSeed = seed,
                    SmoothedYawRad = initPhase,
                    SmoothedPitchDeg = 0f,
                    SmoothedRollDeg = 0f
                };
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
            FaunaBehaviorKind behavior,
            int memberIndex,
            Material sharedMat)
        {
            string zoneLower = ((z.zone_id ?? "") + " " + (z.species_name ?? "")).ToLowerInvariant();
            GameObject inst = null;

            switch (behavior)
            {
                case FaunaBehaviorKind.FlutteringButterfly:
                {
                    if (sharedMat != null)
                    {
                        inst = BuildPapilioButterflyObject(sharedMat, memberIndex);
                    }
                    break;
                }

                case FaunaBehaviorKind.SoaringAerial:
                case FaunaBehaviorKind.WadingShoreline:
                {
                    bool isKingfisherOrSongbird = behavior == FaunaBehaviorKind.SoaringAerial &&
                        (zoneLower.Contains("kingfisher") || zoneLower.Contains("perching") || zoneLower.Contains("swallow"));
                    if (isKingfisherOrSongbird && sharedMat != null)
                    {
                        // True compact Ghibli kingfisher / swallow passerine silhouette (never a shrunk stilt-legged heron!)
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
                            float sc = behavior == FaunaBehaviorKind.WadingShoreline
                                ? 0.92f + (memberIndex % 3) * 0.07f
                                : 1.05f + (memberIndex % 3) * 0.10f;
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
                        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                        float sc = 0.85f + (memberIndex % 4) * 0.14f;
                        inst.transform.localScale = Vector3.one * sc;
                    }
                    break;
                }

                default: // GrazingTerrestrial — species-authentic hornless/antlered silhouettes (never horned buffalo proxies!)
                {
                    inst = InstantiateTerrestrialSpeciesVisual(zoneLower, memberIndex, sharedMat);
                    break;
                }
            }

            if (inst != null)
            {
                inst.name = $"{z.zone_id}_{memberIndex}";
            }
            return inst;
        }

        private GameObject InstantiateTerrestrialSpeciesVisual(string zoneLower, int idx, Material sharedMat)
        {
            float variation = 0.92f + (idx % 3) * 0.08f;

            // 1. Spotted Forest Deer (Hươu Sao Rừng Na Hang) — dainty russet-fawn does & forked-antler stags (zero buffalo horns!)
            if (zoneLower.Contains("deer") || zoneLower.Contains("hươu"))
            {
                if (sharedMat == null) return null;
                GameObject go = new GameObject();
                go.transform.SetParent(transform, worldPositionStays: false);
                go.AddComponent<MeshFilter>().sharedMesh = GetOrCreateDeerMesh(hasAntlers: idx % 3 == 0);
                go.AddComponent<MeshRenderer>().sharedMaterial = sharedMat;
                go.transform.localScale = Vector3.one * variation;
                return go;
            }

            // 2. Highland & Ngựa Bạch White Horses — noble hornless equine silhouette with arched neck & flowing mane/tail!
            if (zoneLower.Contains("horse") || zoneLower.Contains("ngựa"))
            {
                if (sharedMat == null) return null;
                GameObject go = new GameObject();
                go.transform.SetParent(transform, worldPositionStays: false);
                go.AddComponent<MeshFilter>().sharedMesh = GetOrCreateHorseMesh(isWhiteNguaBach: idx % 3 == 0);
                go.AddComponent<MeshRenderer>().sharedMaterial = sharedMat;
                go.transform.localScale = Vector3.one * variation;
                return go;
            }

            // 3. Limestone Mountain Goat (Dê Núi Đá Vôi) — compact agile karst goat with short swept caprine hornlets & chin beard!
            if (zoneLower.Contains("goat") || zoneLower.Contains("dê"))
            {
                if (sharedMat == null) return null;
                GameObject go = new GameObject();
                go.transform.SetParent(transform, worldPositionStays: false);
                go.AddComponent<MeshFilter>().sharedMesh = GetOrCreateMountainGoatMesh();
                go.AddComponent<MeshRenderer>().sharedMaterial = sharedMat;
                go.transform.localScale = Vector3.one * variation;
                return go;
            }

            // 4. Tonkin Snub-Nosed Monkey (Voọc Mũi Hếch Na Hang) — hornless charcoal-and-cream primate with long S-curved tail!
            if (zoneLower.Contains("monkey") || zoneLower.Contains("voọc"))
            {
                if (sharedMat == null) return null;
                GameObject go = new GameObject();
                go.transform.SetParent(transform, worldPositionStays: false);
                go.AddComponent<MeshFilter>().sharedMesh = GetOrCreateTonkinMonkeyMesh();
                go.AddComponent<MeshRenderer>().sharedMaterial = sharedMat;
                go.transform.localScale = Vector3.one * (0.90f + (idx % 3) * 0.09f);
                return go;
            }

            // 5. Bắc Hà Highland Village Dog (Chó Bản Bắc Hà) — fluffy cinnamon spitz with pricked ears & curled tail (zero horns!)
            if (zoneLower.Contains("dog") || zoneLower.Contains("chó"))
            {
                if (sharedMat == null) return null;
                GameObject go = new GameObject();
                go.transform.SetParent(transform, worldPositionStays: false);
                go.AddComponent<MeshFilter>().sharedMesh = GetOrCreateBacHaDogMesh();
                go.AddComponent<MeshRenderer>().sharedMaterial = sharedMat;
                go.transform.localScale = Vector3.one * variation;
                return go;
            }

            // 6. Authentic Trâu Bản Tày Na Hang Water Buffalo (the ONLY species using the wide crescent-horned buffalo mesh!)
            if (buffaloPrefab != null)
            {
                GameObject buf = Instantiate(buffaloPrefab, transform);
                buf.transform.localScale = Vector3.one * (0.94f + (idx % 3) * 0.08f);
                float tone = 0.92f + (idx % 3) * 0.10f;
                ApplyRendererTint(buf, new Color(tone, tone, tone * 1.02f, 1f));
                return buf;
            }
            return null;
        }

        private void ApplyRendererTint(GameObject go, Color linearMultiplier)
        {
            MeshRenderer mr = go.GetComponent<MeshRenderer>();
            MeshFilter mf = go.GetComponent<MeshFilter>();
            if (mr != null)
            {
                mr.SetPropertyBlock(null);
                if (mr.sharedMaterial != null && mr.sharedMaterial.enableInstancing)
                {
                    mr.sharedMaterial.enableInstancing = false;
                }
                if (mf != null && mf.sharedMesh != null)
                {
                    mf.sharedMesh = GetOrCreateTintedMesh(mf.sharedMesh, linearMultiplier);
                }
            }
        }

        private static Mesh GetOrCreateTintedMesh(Mesh srcMesh, Color tintColor)
        {
            if (srcMesh == null || !srcMesh.isReadable)
            {
                return srcMesh;
            }

            var key = new FaunaTintKey(srcMesh.GetInstanceID(), tintColor);
            if (TintedMeshCache.TryGetValue(key, out Mesh cached) && cached != null)
            {
                return cached;
            }

            Mesh copy = Instantiate(srcMesh);
            copy.name = srcMesh.name + "_Tinted";
            Color linearTint = tintColor.linear;
            Color32[] srcColors = srcMesh.colors32;
            int vertCount = srcMesh.vertexCount;
            Color32[] outColors = new Color32[vertCount];

            if (srcColors != null && srcColors.Length == vertCount)
            {
                for (int i = 0; i < vertCount; i++)
                {
                    Color32 sc = srcColors[i];
                    Color srgbLinear = ((Color)sc).linear;
                    Color combined = new Color(
                        srgbLinear.r * linearTint.r,
                        srgbLinear.g * linearTint.g,
                        srgbLinear.b * linearTint.b,
                        1f).gamma;
                    outColors[i] = new Color32(
                        (byte)Mathf.Clamp(Mathf.RoundToInt(combined.r * 255f), 0, 255),
                        (byte)Mathf.Clamp(Mathf.RoundToInt(combined.g * 255f), 0, 255),
                        (byte)Mathf.Clamp(Mathf.RoundToInt(combined.b * 255f), 0, 255),
                        sc.a);
                }
            }
            else
            {
                Color g = linearTint.gamma;
                Color32 fill = new Color32(
                    (byte)Mathf.Clamp(Mathf.RoundToInt(g.r * 255f), 0, 255),
                    (byte)Mathf.Clamp(Mathf.RoundToInt(g.g * 255f), 0, 255),
                    (byte)Mathf.Clamp(Mathf.RoundToInt(g.b * 255f), 0, 255),
                    (byte)Mathf.Clamp(Mathf.RoundToInt(tintColor.a * 255f), 0, 255));
                for (int i = 0; i < vertCount; i++)
                {
                    outColors[i] = fill;
                }
            }

            copy.colors32 = outColors;
            copy.UploadMeshData(markNoLongerReadable: false);
            TintedMeshCache[key] = copy;
            return copy;
        }

        private void Update()
        {
            float dt = Mathf.Clamp(Time.deltaTime, 0f, 0.1f);
            if (dt <= 0f)
            {
                return;
            }

            Camera cam = Camera.main;
            bool hasCam = cam != null;
            Vector3 camPos = hasCam ? cam.transform.position : Vector3.zero;
            int frameCount = Time.frameCount;
            const float farThrottleSq = 175f * 175f;
            const float cullDistSq = 380f * 380f;

            float t = Time.time;
            for (int i = 0; i < _flockList.Count; i++)
            {
                HabitatFlockRuntime flock = _flockList[i];
                float stepDt = dt;
                if (hasCam)
                {
                    float distSq = (flock.TargetCenter - camPos).sqrMagnitude;
                    if (distSq > cullDistSq)
                    {
                        continue;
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

                FaunaMemberState[] members = flock.Members;
                int count = members.Length;

                for (int m = 0; m < count; m++)
                {
                    ref FaunaMemberState st = ref members[m];
                    if (st.Root == null)
                    {
                        continue;
                    }

                    switch (flock.Behavior)
                    {
                        case FaunaBehaviorKind.FlutteringButterfly:
                            StepFlutteringButterfly(flock, ref st, m, t, stepDt);
                            break;
                        case FaunaBehaviorKind.SoaringAerial:
                            StepSoaringBird(flock, ref st, m, t, stepDt);
                            break;
                        case FaunaBehaviorKind.WadingShoreline:
                            StepWadingEgret(flock, ref st, m, t, stepDt);
                            break;
                        case FaunaBehaviorKind.SwimmingWaterfowl:
                            StepSwimmingWaterfowl(flock, ref st, m, t, stepDt);
                            break;
                        case FaunaBehaviorKind.AquaticFishSchool:
                            StepAquaticFish(flock, ref st, m, t, stepDt);
                            break;
                        default:
                            StepGrazingTerrestrial(flock, ref st, m, t, stepDt);
                            break;
                    }
                }
            }
        }

        private void StepSoaringBird(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            float radius = flock.PatrolRadiusM * st.RadiusScale;
            float angVel = (flock.SpeedMps * st.SpeedScale) / Mathf.Max(10.0f, radius);
            st.OrbitPhase = Mathf.Repeat(st.OrbitPhase + angVel * dt, Mathf.PI * 2.0f);

            // Lissajous / gentle figure-8 thermal soaring trajectory
            float a = st.OrbitPhase;
            float prevA = a - angVel * Mathf.Max(0.016f, dt);
            float wx = flock.TargetCenter.x + Mathf.Cos(a) * radius + Mathf.Sin(a * 2.0f + st.PhaseSeed) * (radius * 0.22f);
            float wz = flock.TargetCenter.z + Mathf.Sin(a) * (radius * 0.82f) + Mathf.Cos(a * 2.0f + st.PhaseSeed) * (radius * 0.18f);

            float prevX = flock.TargetCenter.x + Mathf.Cos(prevA) * radius + Mathf.Sin(prevA * 2.0f + st.PhaseSeed) * (radius * 0.22f);
            float prevZ = flock.TargetCenter.z + Mathf.Sin(prevA) * (radius * 0.82f) + Mathf.Cos(prevA * 2.0f + st.PhaseSeed) * (radius * 0.18f);

            float baseSurfaceY = flock.TargetCenter.y;
            if (_heightSampler != null)
            {
                baseSurfaceY = Mathf.Max(
                    _heightSampler.SampleTerrainHeight(wx, wz),
                    _heightSampler.SampleWaterSurfaceY(wx, wz));
            }
            float thermalWave = Mathf.Sin(t * 1.25f + st.PhaseSeed) * 2.4f;
            float wy = baseSurfaceY + flock.BaseAltitudeOffsetM + (index % 4) * 1.6f + thermalWave;

            float dx = wx - prevX;
            float dz = wz - prevZ;
            float targetYaw = (dx * dx + dz * dz) > 1e-6f ? Mathf.Atan2(dx, dz) : st.SmoothedYawRad;
            float yawDelta = Mathf.Atan2(Mathf.Sin(targetYaw - st.SmoothedYawRad), Mathf.Cos(targetYaw - st.SmoothedYawRad));
            float yawRate = yawDelta / Mathf.Max(0.016f, dt);

            st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 5.5f, dt);
            float targetBankRoll = Mathf.Clamp(-yawRate * 16.0f, -28.0f, 28.0f);
            float targetPitch = Mathf.Clamp(-Mathf.Cos(t * 1.25f + st.PhaseSeed) * 5.5f, -10f, 10f);
            st.SmoothedRollDeg = ExpDamp(st.SmoothedRollDeg, targetBankRoll, 4.8f, dt);
            st.SmoothedPitchDeg = ExpDamp(st.SmoothedPitchDeg, targetPitch, 4.5f, dt);

            Vector3 nextPos = Vector3.Lerp(st.Root.position, new Vector3(wx, wy, wz), 1.0f - Mathf.Exp(-5.2f * dt));
            Quaternion nextRot = Quaternion.Euler(st.SmoothedPitchDeg, st.SmoothedYawRad * Mathf.Rad2Deg, st.SmoothedRollDeg);
            st.Root.SetPositionAndRotation(nextPos, nextRot);

            // Authentic Studio Ghibli flap-and-glide cycle: 45% rhythmic wingbeats, 55% outstretched thermal glide
            float cycle = Mathf.Repeat(t * 0.42f + st.PhaseSeed * 0.37f, 1.0f);
            float flapEnvelope = cycle < 0.45f ? Mathf.Sin((cycle / 0.45f) * Mathf.PI) : 0.0f;
            float flapAngleDeg = flapEnvelope > 0.01f
                ? Mathf.Sin(t * 8.4f + st.PhaseSeed * 2.1f) * 34.0f * flapEnvelope
                : 6.5f + Mathf.Sin(t * 1.8f + st.PhaseSeed) * 2.2f; // Slight upward dihedral during serene glide

            if (st.LeftWing != null)
            {
                st.LeftWing.localRotation = Quaternion.Euler(0f, 0f, flapAngleDeg);
            }
            if (st.RightWing != null)
            {
                st.RightWing.localRotation = Quaternion.Euler(0f, 0f, -flapAngleDeg);
            }
        }

        private void StepWadingEgret(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            // Calm shoreline stalking with periodic pause-and-forage dip
            float stalkCycle = Mathf.Repeat(t * 0.16f + st.PhaseSeed * 0.41f, 1.0f);
            bool walking = stalkCycle < 0.55f;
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
                // Keep wading feet shallowly grounded (never sunken deep or floating high)
                wy = Mathf.Clamp(bedY, waterY - 0.18f, bedY);
            }

            float targetYaw = st.OrbitPhase + Mathf.PI * 0.5f;
            st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 4.0f, dt);

            float peckDip = !walking
                ? Mathf.Max(0f, Mathf.Sin((stalkCycle - 0.55f) / 0.45f * Mathf.PI * 2.0f)) * 18.0f
                : Mathf.Sin(t * 3.4f + index) * 2.5f;
            st.SmoothedPitchDeg = ExpDamp(st.SmoothedPitchDeg, peckDip, 6.5f, dt);

            Vector3 nextPos = Vector3.Lerp(st.Root.position, new Vector3(wx, wy, wz), 1.0f - Mathf.Exp(-4.0f * dt));
            st.Root.SetPositionAndRotation(nextPos, Quaternion.Euler(st.SmoothedPitchDeg, st.SmoothedYawRad * Mathf.Rad2Deg, 0f));

            // Folded wings tucked neatly at sides while wading
            if (st.LeftWing != null) st.LeftWing.localRotation = Quaternion.Euler(0f, 72f, -68f);
            if (st.RightWing != null) st.RightWing.localRotation = Quaternion.Euler(0f, -72f, 68f);
        }

        private void StepSwimmingWaterfowl(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            float radius = flock.PatrolRadiusM * 0.72f;
            float angVel = flock.SpeedMps / Mathf.Max(8.0f, radius);
            // Cohesive V-formation trailing leader (index 0)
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

        private void StepGrazingTerrestrial(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            // Natural herd rhythm: calm pasture walk window + tranquil head-down grazing window
            float grazeWindow = Mathf.Repeat(t * 0.095f + st.PhaseSeed * 0.33f, 1.0f);
            bool isGrazingPause = grazeWindow >= 0.58f;

            float radius = flock.PatrolRadiusM * st.RadiusScale;
            if (!isGrazingPause)
            {
                float walkSpeed = Mathf.Clamp(flock.SpeedMps * 0.52f * st.SpeedScale, 0.55f, 2.2f);
                float angVel = walkSpeed / Mathf.Max(6.0f, radius);
                st.OrbitPhase = Mathf.Repeat(st.OrbitPhase + angVel * dt, Mathf.PI * 2.0f);
            }

            float wx = st.AnchorXZ.x + Mathf.Cos(st.OrbitPhase) * radius;
            float wz = st.AnchorXZ.z + Mathf.Sin(st.OrbitPhase) * (radius * 0.78f);
            float wy = flock.TargetCenter.y;
            float slopePitchDeg = 0f;

            Vector3 tangent = new Vector3(-Mathf.Sin(st.OrbitPhase), 0f, Mathf.Cos(st.OrbitPhase) * 0.78f);
            if (tangent.sqrMagnitude > 1e-6f)
            {
                tangent.Normalize();
            }
            else
            {
                tangent = Vector3.forward;
            }

            if (_heightSampler != null)
            {
                float groundY = _heightSampler.SampleTerrainHeight(wx, wz);
                float waterY = _heightSampler.SampleWaterSurfaceY(wx, wz);
                // Keep grazing herds on dry land above water
                if (groundY < waterY + 0.25f)
                {
                    wx = Mathf.Lerp(wx, st.AnchorXZ.x, 0.65f);
                    wz = Mathf.Lerp(wz, st.AnchorXZ.z, 0.65f);
                    groundY = Mathf.Max(waterY + 0.25f, _heightSampler.SampleTerrainHeight(wx, wz));
                }
                wy = groundY;

                float hFront = _heightSampler.SampleTerrainHeight(wx + tangent.x * 0.8f, wz + tangent.z * 0.8f);
                float hBack = _heightSampler.SampleTerrainHeight(wx - tangent.x * 0.8f, wz - tangent.z * 0.8f);
                slopePitchDeg = Mathf.Clamp(-Mathf.Atan2(hFront - hBack, 1.6f) * Mathf.Rad2Deg, -18f, 18f);
            }

            float targetYaw = Mathf.Atan2(tangent.x, tangent.z);
            if (!isGrazingPause)
            {
                st.SmoothedYawRad = ExpDampAngleRad(st.SmoothedYawRad, targetYaw, 3.8f, dt);
            }

            // Gentle grazing nibble pitch when paused, subtle stride nod when walking
            float grazeDipDeg = isGrazingPause
                ? 8.5f + Mathf.Sin(t * 3.2f + index * 1.7f) * 2.8f
                : Mathf.Sin(t * 4.4f + st.PhaseSeed) * 1.4f;
            st.SmoothedPitchDeg = ExpDamp(st.SmoothedPitchDeg, slopePitchDeg + grazeDipDeg, 5.0f, dt);

            Vector3 cur = st.Root.position;
            Vector3 desired = new Vector3(wx, wy, wz);
            Vector3 nextPos = Vector3.Lerp(cur, desired, 1.0f - Mathf.Exp(-4.2f * dt));
            if (_heightSampler != null)
            {
                nextPos.y = Mathf.Max(_heightSampler.SampleTerrainHeight(nextPos.x, nextPos.z), _heightSampler.SampleWaterSurfaceY(nextPos.x, nextPos.z) - 0.05f);
            }

            st.Root.SetPositionAndRotation(nextPos, Quaternion.Euler(st.SmoothedPitchDeg, st.SmoothedYawRad * Mathf.Rad2Deg, 0f));
        }

        private Vector3 ResolveSafeHabitatAnchor(
            Vector3 zoneCenter,
            float patrolRadiusM,
            FaunaBehaviorKind behavior,
            int memberIndex,
            int totalMembers)
        {
            if (_heightSampler == null)
            {
                return zoneCenter;
            }

            float halfW = _heightSampler.WorldWidthM * 0.5f - 20f;
            float halfD = _heightSampler.WorldDepthM * 0.5f - 20f;

            if (behavior == FaunaBehaviorKind.WadingShoreline)
            {
                // Spread wading egrets along shallow shoreline points where |bedY - waterY| <= 0.65m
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
            int index)
        {
            if (behavior == FaunaBehaviorKind.WadingShoreline)
            {
                return anchor;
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
            if (hay.Contains("butterfly") || hay.Contains("papilio") || hay.Contains("bướm"))
            {
                return FaunaBehaviorKind.FlutteringButterfly;
            }
            if (hay.Contains("carp") || hay.Contains("fish") || hay.Contains("cá "))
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
                hay.Contains("egret") || hay.Contains("swallow") || hay.Contains("kingfisher") || hay.Contains("bee"))
            {
                return FaunaBehaviorKind.SoaringAerial;
            }
            return FaunaBehaviorKind.GrazingTerrestrial;
        }

        private void StepFlutteringButterfly(HabitatFlockRuntime flock, ref FaunaMemberState st, int index, float t, float dt)
        {
            // Paired Studio Ghibli Papilio duet: partners (2k, 2k+1) dance in a playful double-helix over sunlit wildflowers!
            int pairIdx = index >> 1;
            float mateSign = (index & 1) == 0 ? -1.0f : 1.0f;
            float dayFactor = Shader.GetGlobalFloat(IdDayFactor);
            if (dayFactor <= 0.001f)
            {
                dayFactor = 1.0f; // Default daytime when shader global not yet initialized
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

            // Crisp 10.8 Hz Papilio swallowtail wingbeat with brief sunlit glide pauses (folded upright at night!)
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
            Shader sh = Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit");
            if (sh == null) return null;
            Material fallback = new Material(sh) { name = "Runtime_FaunaGouacheMat", enableInstancing = false };
            fallback.SetFloat("_UseVertexColorAlbedo", 1.0f);
            return fallback;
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
                Color32 velvetBody = GhibliMeshBuilder.Hex("#1a242b");
                Color32 wingEdge   = GhibliMeshBuilder.Hex("#182a33");
                Color32 papilioTurq = GhibliMeshBuilder.Hex("#28dfa8", nightGlow: 28);
                Color32 papilioCyan = GhibliMeshBuilder.Hex("#36c7ed", nightGlow: 24);
                Color32 goldSpot   = GhibliMeshBuilder.Hex("#ffe07d", nightGlow: 20);

                GhibliMeshBuilder body = new GhibliMeshBuilder();
                body.AddCylinderY(new Vector3(0f, 0f, -0.07f), 0.14f, 0.014f, 0.018f, 6, velvetBody, Quaternion.Euler(90f, 0f, 0f));
                body.AddTubeAlongPolyline(new[] { new Vector3(-0.008f, 0.01f, 0.06f), new Vector3(-0.045f, 0.055f, 0.12f) }, 0.005f, 0.003f, 4, velvetBody, velvetBody);
                body.AddTubeAlongPolyline(new[] { new Vector3( 0.008f, 0.01f, 0.06f), new Vector3( 0.045f, 0.055f, 0.12f) }, 0.005f, 0.003f, 4, velvetBody, velvetBody);
                _sharedButterflyBodyMesh = body.ToMesh("RuntimePapilioBody_Mesh");

                for (int side = -1; side <= 1; side += 2)
                {
                    GhibliMeshBuilder w = new GhibliMeshBuilder();
                    // Swept swallowtail forewing + tailed hindwing + iridescent turquoise-emerald patch + golden eye-spot!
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
            root.AddComponent<MeshFilter>().sharedMesh = _sharedButterflyBodyMesh;
            MeshRenderer bodyMr = root.AddComponent<MeshRenderer>();
            bodyMr.sharedMaterial = mat;
            bodyMr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            GameObject goL = new GameObject("WingLeft");
            goL.transform.SetParent(root.transform, worldPositionStays: false);
            goL.transform.localPosition = new Vector3(-0.012f, 0.006f, 0f);
            goL.AddComponent<MeshFilter>().sharedMesh = _sharedButterflyWingLMesh;
            MeshRenderer mrL = goL.AddComponent<MeshRenderer>();
            mrL.sharedMaterial = mat;
            mrL.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            GameObject goR = new GameObject("WingRight");
            goR.transform.SetParent(root.transform, worldPositionStays: false);
            goR.transform.localPosition = new Vector3(0.012f, 0.006f, 0f);
            goR.AddComponent<MeshFilter>().sharedMesh = _sharedButterflyWingRMesh;
            MeshRenderer mrR = goR.AddComponent<MeshRenderer>();
            mrR.sharedMaterial = mat;
            mrR.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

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
                // Forked swallow/kingfisher tail feathers (zero stilt legs!)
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
            root.AddComponent<MeshFilter>().sharedMesh = _sharedSongbirdBodyMesh;
            root.AddComponent<MeshRenderer>().sharedMaterial = mat;

            GameObject goL = new GameObject("WingLeft");
            goL.transform.SetParent(root.transform, worldPositionStays: false);
            goL.transform.localPosition = new Vector3(-0.06f, 0.18f, 0.02f);
            goL.AddComponent<MeshFilter>().sharedMesh = _sharedSongbirdWingLMesh;
            goL.AddComponent<MeshRenderer>().sharedMaterial = mat;

            GameObject goR = new GameObject("WingRight");
            goR.transform.SetParent(root.transform, worldPositionStays: false);
            goR.transform.localPosition = new Vector3(0.06f, 0.18f, 0.02f);
            goR.AddComponent<MeshFilter>().sharedMesh = _sharedSongbirdWingRMesh;
            goR.AddComponent<MeshRenderer>().sharedMaterial = mat;

            float sc = 0.92f + (memberIndex % 3) * 0.10f;
            root.transform.localScale = Vector3.one * sc;
            return root;
        }

        private static Mesh GetOrCreateDeerMesh(bool hasAntlers)
        {
            if (hasAntlers && _sharedDeerStagMesh != null) return _sharedDeerStagMesh;
            if (!hasAntlers && _sharedDeerDoeMesh != null) return _sharedDeerDoeMesh;

            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 fawnCoat  = GhibliMeshBuilder.Hex("#ba743e");
            Color32 creamCoat = GhibliMeshBuilder.Hex("#f4ecda");
            Color32 hoofDark  = GhibliMeshBuilder.Hex("#3d2d22");
            Color32 antlerIvory = GhibliMeshBuilder.Hex("#dfd4be");

            // Dainty russet-fawn torso + cream belly + white fawn spots + upright slender neck + doe ears + white tail tuft!
            b.AddCylinderY(new Vector3(0f, 0.78f, -0.46f), 0.96f, 0.21f, 0.23f, 8, fawnCoat, Quaternion.Euler(90f, 0f, 0f));
            b.AddBox(new Vector3(0f, 0.63f, 0.02f), new Vector3(0.28f, 0.10f, 0.82f), creamCoat);
            foreach (float sz in new[] { -0.26f, 0.0f, 0.24f })
            {
                b.AddBox(new Vector3(-0.20f, 0.84f, sz), new Vector3(0.04f, 0.045f, 0.055f), creamCoat);
                b.AddBox(new Vector3( 0.20f, 0.84f, sz + 0.06f), new Vector3(0.04f, 0.045f, 0.055f), creamCoat);
            }
            b.AddTubeAlongPolyline(new[] { new Vector3(0f, 0.84f, 0.36f), new Vector3(0f, 1.26f, 0.56f) }, 0.12f, 0.085f, 6, fawnCoat, fawnCoat);
            b.AddFrustumBox(new Vector3(0f, 1.20f, 0.68f), new Vector2(0.19f, 0.28f), new Vector2(0.12f, 0.22f), 0.18f, fawnCoat, fawnCoat, Quaternion.Euler(14f, 0f, 0f));
            b.AddBox(new Vector3(-0.13f, 1.38f, 0.54f), new Vector3(0.12f, 0.05f, 0.06f), fawnCoat, Quaternion.Euler(0f, -20f, 28f));
            b.AddBox(new Vector3( 0.13f, 1.38f, 0.54f), new Vector3(0.12f, 0.05f, 0.06f), fawnCoat, Quaternion.Euler(0f,  20f, -28f));
            b.AddBox(new Vector3(0f, 0.88f, -0.52f), new Vector3(0.08f, 0.14f, 0.10f), creamCoat, Quaternion.Euler(-28f, 0f, 0f));

            foreach (float lx in new[] { -0.14f, 0.14f })
            {
                foreach (float lz in new[] { -0.34f, 0.36f })
                {
                    b.AddCylinderY(new Vector3(lx, 0f, lz), 0.72f, 0.036f, 0.055f, 6, fawnCoat);
                    b.AddCylinderY(new Vector3(lx, 0f, lz), 0.10f, 0.040f, 0.040f, 6, hoofDark);
                }
            }

            if (hasAntlers)
            {
                // Upright forked stag antlers (never sideways buffalo horns!)
                foreach (float side in new[] { -1f, 1f })
                {
                    b.AddTubeAlongPolyline(
                        new[] { new Vector3(side * 0.06f, 1.36f, 0.58f), new Vector3(side * 0.16f, 1.62f, 0.54f), new Vector3(side * 0.20f, 1.78f, 0.60f) },
                        0.022f, 0.008f, 5, antlerIvory, antlerIvory);
                    b.AddTubeAlongPolyline(
                        new[] { new Vector3(side * 0.13f, 1.54f, 0.55f), new Vector3(side * 0.09f, 1.68f, 0.66f) },
                        0.015f, 0.007f, 4, antlerIvory, antlerIvory);
                }
                _sharedDeerStagMesh = b.ToMesh("RuntimeSpottedDeerStag_Mesh");
                return _sharedDeerStagMesh;
            }

            _sharedDeerDoeMesh = b.ToMesh("RuntimeSpottedDeerDoe_Mesh");
            return _sharedDeerDoeMesh;
        }

        private static Mesh GetOrCreateHorseMesh(bool isWhiteNguaBach)
        {
            if (isWhiteNguaBach && _sharedHorseWhiteMesh != null) return _sharedHorseWhiteMesh;
            if (!isWhiteNguaBach && _sharedHorseChestnutMesh != null) return _sharedHorseChestnutMesh;

            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 coat = isWhiteNguaBach ? GhibliMeshBuilder.Hex("#f0ebe0") : GhibliMeshBuilder.Hex("#8f5334");
            Color32 mane = isWhiteNguaBach ? GhibliMeshBuilder.Hex("#dcd4c2") : GhibliMeshBuilder.Hex("#2b1d15");
            Color32 hoof = GhibliMeshBuilder.Hex("#2e2622");

            // Noble hornless highland equine torso + arched neck + flowing mane crest + tapered muzzle & pricked ears + long tail!
            b.AddCylinderY(new Vector3(0f, 1.02f, -0.68f), 1.38f, 0.31f, 0.33f, 8, coat, Quaternion.Euler(90f, 0f, 0f));
            b.AddTubeAlongPolyline(new[] { new Vector3(0f, 1.10f, 0.50f), new Vector3(0f, 1.58f, 0.78f) }, 0.22f, 0.14f, 7, coat, coat);
            b.AddBox(new Vector3(0f, 1.40f, 0.56f), new Vector3(0.06f, 0.48f, 0.14f), mane, Quaternion.Euler(28f, 0f, 0f));
            b.AddFrustumBox(new Vector3(0f, 1.48f, 0.96f), new Vector2(0.24f, 0.42f), new Vector2(0.16f, 0.34f), 0.24f, coat, coat, Quaternion.Euler(26f, 0f, 0f));
            b.AddBox(new Vector3(-0.08f, 1.72f, 0.78f), new Vector3(0.05f, 0.12f, 0.05f), coat, Quaternion.Euler(10f, 0f, 10f));
            b.AddBox(new Vector3( 0.08f, 1.72f, 0.78f), new Vector3(0.05f, 0.12f, 0.05f), coat, Quaternion.Euler(10f, 0f, -10f));
            b.AddTubeAlongPolyline(new[] { new Vector3(0f, 1.08f, -0.70f), new Vector3(0f, 0.58f, -0.92f), new Vector3(0f, 0.34f, -0.96f) }, 0.075f, 0.035f, 6, mane, mane);

            foreach (float lx in new[] { -0.20f, 0.20f })
            {
                foreach (float lz in new[] { -0.50f, 0.50f })
                {
                    b.AddCylinderY(new Vector3(lx, 0f, lz), 0.94f, 0.052f, 0.082f, 6, coat);
                    b.AddCylinderY(new Vector3(lx, 0f, lz), 0.12f, 0.058f, 0.056f, 6, hoof);
                }
            }

            if (isWhiteNguaBach)
            {
                _sharedHorseWhiteMesh = b.ToMesh("RuntimeNguaBachHorse_Mesh");
                return _sharedHorseWhiteMesh;
            }
            _sharedHorseChestnutMesh = b.ToMesh("RuntimeChestnutHorse_Mesh");
            return _sharedHorseChestnutMesh;
        }

        private static Mesh GetOrCreateMountainGoatMesh()
        {
            if (_sharedMountainGoatMesh != null) return _sharedMountainGoatMesh;
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 goatCoat = GhibliMeshBuilder.Hex("#dfd9cc");
            Color32 goatDark = GhibliMeshBuilder.Hex("#5e574e");

            // Compact agile karst mountain goat + chin beard + short backward-swept caprine hornlets (not wide buffalo horns!)
            b.AddCylinderY(new Vector3(0f, 0.58f, -0.36f), 0.74f, 0.19f, 0.21f, 8, goatCoat, Quaternion.Euler(90f, 0f, 0f));
            b.AddTubeAlongPolyline(new[] { new Vector3(0f, 0.64f, 0.28f), new Vector3(0f, 0.92f, 0.44f) }, 0.11f, 0.08f, 6, goatCoat, goatCoat);
            b.AddBox(new Vector3(0f, 0.92f, 0.52f), new Vector3(0.16f, 0.16f, 0.24f), goatCoat, Quaternion.Euler(18f, 0f, 0f));
            b.AddCylinderY(new Vector3(0f, 0.74f, 0.56f), 0.12f, 0.015f, 0.035f, 5, goatCoat); // Wispy chin beard!
            foreach (float side in new[] { -1f, 1f })
            {
                b.AddTubeAlongPolyline(new[] { new Vector3(side * 0.05f, 1.00f, 0.48f), new Vector3(side * 0.08f, 1.15f, 0.36f) }, 0.024f, 0.008f, 5, goatDark, goatDark);
            }
            b.AddBox(new Vector3(0f, 0.68f, -0.40f), new Vector3(0.06f, 0.12f, 0.08f), goatCoat, Quaternion.Euler(25f, 0f, 0f));
            foreach (float lx in new[] { -0.12f, 0.12f })
            {
                foreach (float lz in new[] { -0.26f, 0.26f })
                {
                    b.AddCylinderY(new Vector3(lx, 0f, lz), 0.54f, 0.034f, 0.050f, 6, goatCoat);
                    b.AddCylinderY(new Vector3(lx, 0f, lz), 0.09f, 0.038f, 0.038f, 6, goatDark);
                }
            }
            _sharedMountainGoatMesh = b.ToMesh("RuntimeMountainGoat_Mesh");
            return _sharedMountainGoatMesh;
        }

        private static Mesh GetOrCreateTonkinMonkeyMesh()
        {
            if (_sharedTonkinMonkeyMesh != null) return _sharedTonkinMonkeyMesh;
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 charcoalFur = GhibliMeshBuilder.Hex("#2c313a");
            Color32 creamRuff   = GhibliMeshBuilder.Hex("#f2e3c2");
            Color32 snubFace    = GhibliMeshBuilder.Hex("#e8b998");
            Color32 throatGold  = GhibliMeshBuilder.Hex("#df823b");

            // Hornless Tonkin Snub-Nosed Monkey (Voọc Mũi Hếch): semi-upright primate torso, cream ruff, round head, long S-curved tail!
            b.AddCylinderY(new Vector3(0f, 0.34f, -0.06f), 0.44f, 0.15f, 0.14f, 8, charcoalFur, Quaternion.Euler(42f, 0f, 0f));
            b.AddBox(new Vector3(0f, 0.48f, 0.12f), new Vector3(0.22f, 0.26f, 0.12f), creamRuff, Quaternion.Euler(36f, 0f, 0f));
            b.AddBox(new Vector3(0f, 0.58f, 0.20f), new Vector3(0.14f, 0.08f, 0.08f), throatGold);
            b.AddCylinderY(new Vector3(0f, 0.62f, 0.18f), 0.20f, 0.125f, 0.115f, 8, creamRuff);
            b.AddCylinderY(new Vector3(0f, 0.66f, 0.16f), 0.17f, 0.118f, 0.105f, 8, charcoalFur);
            b.AddBox(new Vector3(0f, 0.70f, 0.28f), new Vector3(0.13f, 0.11f, 0.06f), snubFace);
            // Expressive long S-curved black-and-cream primate tail!
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0f, 0.36f, -0.16f),
                    new Vector3(0f, 0.56f, -0.44f),
                    new Vector3(0f, 0.78f, -0.64f),
                    new Vector3(0f, 0.70f, -0.82f)
                },
                0.036f, 0.022f, 6, charcoalFur, creamRuff);

            foreach (float lx in new[] { -0.11f, 0.11f })
            {
                b.AddCylinderY(new Vector3(lx, 0f, -0.10f), 0.38f, 0.038f, 0.048f, 6, charcoalFur);
                b.AddCylinderY(new Vector3(lx, 0f,  0.18f), 0.46f, 0.034f, 0.044f, 6, charcoalFur);
            }
            _sharedTonkinMonkeyMesh = b.ToMesh("RuntimeTonkinMonkey_Mesh");
            return _sharedTonkinMonkeyMesh;
        }

        private static Mesh GetOrCreateBacHaDogMesh()
        {
            if (_sharedBacHaDogMesh != null) return _sharedBacHaDogMesh;
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 rufousFur = GhibliMeshBuilder.Hex("#b86436");
            Color32 creamRuff = GhibliMeshBuilder.Hex("#f2e6cf");
            Color32 darkNose  = GhibliMeshBuilder.Hex("#26201d");

            // Hornless fluffy Bắc Hà highland spitz dog: pricked ears, ruff collar & curled plumed tail!
            b.AddCylinderY(new Vector3(0f, 0.36f, -0.28f), 0.56f, 0.13f, 0.15f, 8, rufousFur, Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(new Vector3(0f, 0.42f, 0.22f), 0.16f, 0.16f, 0.13f, 8, creamRuff, Quaternion.Euler(55f, 0f, 0f));
            b.AddBox(new Vector3(0f, 0.54f, 0.34f), new Vector3(0.16f, 0.15f, 0.18f), rufousFur);
            b.AddBox(new Vector3(0f, 0.51f, 0.46f), new Vector3(0.09f, 0.08f, 0.12f), darkNose);
            b.AddCylinderY(new Vector3(-0.06f, 0.62f, 0.32f), 0.09f, 0.035f, 0.006f, 4, rufousFur);
            b.AddCylinderY(new Vector3( 0.06f, 0.62f, 0.32f), 0.09f, 0.035f, 0.006f, 4, rufousFur);
            b.AddTubeAlongPolyline(new[] { new Vector3(0f, 0.42f, -0.30f), new Vector3(0f, 0.58f, -0.40f), new Vector3(0f, 0.56f, -0.28f) }, 0.042f, 0.028f, 6, rufousFur, creamRuff);
            foreach (float lx in new[] { -0.09f, 0.09f })
                foreach (float lz in new[] { -0.20f, 0.20f })
                    b.AddCylinderY(new Vector3(lx, 0f, lz), 0.36f, 0.028f, 0.038f, 6, rufousFur);

            _sharedBacHaDogMesh = b.ToMesh("RuntimeBacHaDog_Mesh");
            return _sharedBacHaDogMesh;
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
