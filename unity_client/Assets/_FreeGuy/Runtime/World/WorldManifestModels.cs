using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.RegularExpressions;
using UnityEngine;

namespace FreeGuy.World
{
    [Serializable]
    public struct WarpAxisSpec
    {
        public float rc;
        public float s_inner;
        public float s_outer;
        public float knee_m;
        public float offset_m;

        public static WarpAxisSpec DefaultX => new WarpAxisSpec
        {
            rc = -30.0f,
            s_inner = 0.90f,
            s_outer = 0.50f,
            knee_m = 380.0f,
            offset_m = -24.0f
        };

        public static WarpAxisSpec DefaultZ => new WarpAxisSpec
        {
            rc = 35.0f,
            s_inner = 0.88f,
            s_outer = 0.50f,
            knee_m = 320.0f,
            offset_m = 16.0f
        };
    }

    [Serializable]
    public class RegionMetaManifest
    {
        public string slug = "na_hang";
        public string title = "";
        public string coordinate_system = "unity_left_handed_y_up";
        public string projection_mode = "tanh_diorama";
        public double center_lat = 22.360805;
        public double center_lon = 105.396820;
        public float real_width_m = 2650.0f;
        public float real_depth_m = 1944.0f;
        public float world_width_m = 1440.0f;
        public float world_depth_m = 1120.0f;
        public float skirt_world_width_m = 3456.0f;
        public float skirt_world_depth_m = 2688.0f;
        public double m_per_deg_lat = 110574.0;
        public double m_per_deg_lon = 102949.4596;
        public WarpAxisSpec warp_x = WarpAxisSpec.DefaultX;
        public WarpAxisSpec warp_z = WarpAxisSpec.DefaultZ;
        public int core_heightmap_res = 513;
        public int skirt_heightmap_res = 257;
        public float elev_min_m = 29.0f;
        public float elev_max_m = 231.0f;
        public float elev_span_m = 202.0f;
        public float skirt_elev_min_m = 29.0f;
        public float skirt_elev_max_m = 567.0f;
    }

    [Serializable]
    public class HydraulicDatumManifest
    {
        public float dam_crest_y = 96.5f;
        public float reservoir_water_y = 92.0f;
        public float spillway_weir_y = 89.5f;
        public float tailrace_water_y = 42.0f;
        public float road_surface_offset_m = 0.0f;
    }

    [Serializable]
    public struct SplineKnot3D
    {
        public float x;
        public float y;
        public float z;
        public bool on_deck;
        public float station_m;

        public Vector3 ToVector3() => new Vector3(x, y, z);
    }

    [Serializable]
    public struct SpillwayStationManifest
    {
        public float station_m;
        public float x;
        public float y;
        public float z;
        public float width_m;
        public float aeration;
    }

    [Serializable]
    public class SpillwayManifest
    {
        public float[] weir_center_xz = new float[] { -103.02f, 154.59f };
        public float[] chute_end_xz = new float[] { -176.94f, 36.22f };
        public float[] plunge_pool_center_xz = new float[] { -219.63f, -63.18f };
        public float[] tailrace_merge_xz = new float[] { -201.37f, -256.07f };
        public float[] flow_dir_xz = new float[] { -0.5297f, -0.8482f };
        public float[] weir_axis_dir_xz = new float[] { -0.8482f, 0.5297f };
        public float chute_length_m = 139.5f;
        public float weir_width_m = 91.1f;
        public float chute_end_width_m = 52.0f;
        public SpillwayStationManifest[] stations = Array.Empty<SpillwayStationManifest>();
    }

    [Serializable]
    public class TerraceManifest
    {
        public string id = "";
        public string label = "";
        public float center_x;
        public float center_z;
        public float yaw_rad;
        public float half_width_m = 20f;
        public float half_depth_m = 14f;
        public float blend_width_m = 12f;
        public float target_y = 55f;
    }

    [Serializable]
    public class RoadSplineManifest
    {
        public string id = "";
        public string name = "";
        public string road_class = "secondary";
        public float width_m = 7.0f;
        public float flat_half_w = 4.2f;
        public float shoulder_blend_m = 6.0f;
        public float total_length_m;
        public SplineKnot3D[] knots = Array.Empty<SplineKnot3D>();
    }

    [Serializable]
    public class RiverSplineManifest
    {
        public string id = "";
        public string name = "";
        public float width_m = 60.0f;
        public float surface_y = 42.0f;
        public SplineKnot3D[] knots = Array.Empty<SplineKnot3D>();
    }

    [Serializable]
    public class LandmarkAnchorManifest
    {
        public string id = "";
        public string[] legacy_aliases = Array.Empty<string>();
        public string real_world_name = "";
        public string category = "";
        public string role = "";
        public string prefab_key = "";
        public string seating_mode = "terrain";
        public float x;
        public float y;
        public float z;
        public float yaw_rad;
        public float[] footprint_m = new float[] { 10f, 10f };
        public float skirt_depth_m = 4.5f;
        public float[] real_xz = new float[] { 0f, 0f };
        public float[] access_xz = new float[] { 0f, 0f };
        public string[] affordances = Array.Empty<string>();
        public string notes = "";

        public Vector3 Position => new Vector3(x, y, z);
        public Quaternion Rotation => Quaternion.Euler(0f, yaw_rad * Mathf.Rad2Deg, 0f);
    }

    [Serializable]
    public class KineticCorridorManifest
    {
        public string id = "";
        public string name = "";
        public string focal_zone = "";
        public bool closed = true;
        public float fillet_radius_m = 6.0f;
        public float lane_offset_m = 1.6f;
        public float default_speed_mps = 6.5f;
        public SplineKnot3D[] knots = Array.Empty<SplineKnot3D>();
    }

    [Serializable]
    public class EcologicalZoneManifest
    {
        public string zone_id = "";
        public string species_name = "";
        public string vietnamese_name = "";
        public string collective_noun = "group";
        public string habitat_type = "";
        public string prefab_key = "";
        public int count = 4;
        public float center_x;
        public float center_y;
        public float center_z;
        public float patrol_radius_m = 20.0f;
        public float speed_m_per_s = 2.0f;
        public float poignancy = 5.0f;
    }

    [Serializable]
    public class CameraPresetManifest
    {
        public string id = "";
        public string key_label = "1";
        public string short_label = "";
        public float[] pos_xyz = new float[] { -295f, 202f, -342f };
        public float[] target_xyz = new float[] { 44f, 68f, 32f };

        public Vector3 Position => pos_xyz != null && pos_xyz.Length >= 3
            ? new Vector3(pos_xyz[0], pos_xyz[1], pos_xyz[2])
            : new Vector3(-295f, 202f, -342f);

        public Vector3 Target => target_xyz != null && target_xyz.Length >= 3
            ? new Vector3(target_xyz[0], target_xyz[1], target_xyz[2])
            : Vector3.zero;
    }

    [Serializable]
    public class SharedWindFieldSpec
    {
        public float warpSpatialFreq = 0.026f;
        public float warpTimeFreq = 0.42f;
        public float warpAmp = 1.35f;
        public float primarySpatialFreq = 0.038f;
        public float primaryTimeFreq = 1.65f;
        public float secondarySpatialFreq = 0.089f;
        public float secondaryTimeFreq = 2.75f;
        public float secondaryCrossFreq = 0.034f;
        public float microSpatialFreq = 0.22f;
        public float microTimeFreq = 4.4f;
        public float microCrossFreq = 0.17f;
        public float primaryWeight = 0.62f;
        public float secondaryWeight = 0.38f;
        public float baseGustFloor = 0.18f;
        public float gustSwellGain = 0.82f;
        public float microFlutterGain = 0.14f;
        public float minWindStrength = 0.05f;
        public float[] defaultDirXZ = new float[] { 0.82f, -0.57f };
        public float defaultDirX = 0.82f;
        public float defaultDirZ = -0.57f;
        public float clearWindStrength = 0.46f;
        public float sunnyBreezeWindStrength = 0.68f;
        public string gustCrestSheenHex = "#ace05e";
        public float gustCrestSheenStrength = 0.34f;
        public float steadyPrevailingLeanM = 0.28f;
        public float grassQuadraticBendM = 0.46f;
        public float grassForeshortenRatio = 0.24f;
        public float cloudShadowScale = 0.0038f;
        public float cloudShadowSpeed = 0.014f;
        public float cloudShadowStrength = 0.28f;
        public string cloudShadowCoolTintHex = "#2f6b58";

        public Vector2 DefaultDirectionXZ
        {
            get
            {
                float dx = (defaultDirXZ != null && defaultDirXZ.Length >= 2) ? defaultDirXZ[0] : defaultDirX;
                float dz = (defaultDirXZ != null && defaultDirXZ.Length >= 2) ? defaultDirXZ[1] : defaultDirZ;
                Vector2 v = new Vector2(dx, dz);
                return v.sqrMagnitude > 1e-6f ? v.normalized : new Vector2(0.82f, -0.57f).normalized;
            }
        }

        /// <summary>
        /// Zero-GC CPU evaluation of the cross-engine Studio Ghibli traveling wind gust wave
        /// in Left-Handed Unity XZ (+X East, +Z North).
        /// </summary>
        public float EvaluateTravelingGust(
            float x,
            float z,
            float timeSec,
            float windDirX,
            float windDirZ,
            float windStrength)
        {
            float dirLen = Mathf.Sqrt(windDirX * windDirX + windDirZ * windDirZ);
            if (dirLen < 1e-4f) dirLen = 1.0f;
            float dx = windDirX / dirLen;
            float dz = windDirZ / dirLen;

            float along = x * dx + z * dz;
            float across = x * dz - z * dx;

            float warp = Mathf.Sin(across * warpSpatialFreq + timeSec * warpTimeFreq) * warpAmp;
            float primaryWave = Mathf.Sin(along * primarySpatialFreq - timeSec * primaryTimeFreq + warp);
            float secondaryWave = Mathf.Sin(along * secondarySpatialFreq - timeSec * secondaryTimeFreq + across * secondaryCrossFreq);
            float microFlutter = Mathf.Sin(along * microSpatialFreq - timeSec * microTimeFreq + across * microCrossFreq);

            float rawEnvelope = Mathf.Clamp01(0.5f + 0.5f * (primaryWave * primaryWeight + secondaryWave * secondaryWeight));
            float gustSwell = rawEnvelope * rawEnvelope * (3.0f - 2.0f * rawEnvelope);
            float strengthScale = Mathf.Max(minWindStrength, windStrength);

            return (baseGustFloor + gustSwellGain * gustSwell + microFlutterGain * microFlutter * gustSwell) * strengthScale;
        }
    }

    [Serializable]
    public class SharedMeadowPaletteSpec
    {
        public string rootViridianHex = "#356f30";
        public string troughEmeraldHex = "#448537";
        public string midMeadowHex = "#5ea43d";
        public string lushMeadowHex = "#72b844";
        public string gustCrestSheenHex = "#ace05e";
        public string rimTipHex = "#c6eb75";
    }

    [Serializable]
    public class SharedBladeProfileSpec
    {
        public int highMaxGrassTufts = 52000;
        public int bladesPerTuft = 15;
        public int bladeSegments = 5;
        public float bladeBaseWidthM = 0.030f;
        public float bladeHeightMinM = 0.52f;
        public float bladeHeightMaxM = 0.92f;
        public float steadyPrevailingLeanM = 0.28f;
        public float grassQuadraticBendM = 0.46f;
        public float grassForeshortenRatio = 0.24f;
        public float normalTransferUpBlend = 0.86f;
        public float terrainNormalUpMix = 0.30f;
    }

    [Serializable]
    public class SharedWildflowerDriftsSpec
    {
        public float[] driftFreqXZ = new float[] { 0.055f, 0.11f };
        public float driftFreqX = 0.055f;
        public float driftFreqZ = 0.11f;
        public float crestThreshold = 0.56f;
        public float salmonSwathThreshold = 0.58f;
        public string crestWhiteHex = "#f8faf0";
        public string salmonRoseHex = "#f29b8e";
        public string salmonCosmosHex = "#f2889b";
        public string coralPeachHex = "#eb867a";
        public string buttercupHex = "#f5cc54";
        public string scarletPoppyHex = "#e64536";
        public string violetLupineHex = "#8974c9";
        public string daylilyOrangeHex = "#f08a2b";
        public float whiteTipHeightScale = 1.15f;

        public Vector2 DriftFrequencyXZ => (driftFreqXZ != null && driftFreqXZ.Length >= 2)
            ? new Vector2(driftFreqXZ[0], driftFreqXZ[1])
            : new Vector2(driftFreqX > 0f ? driftFreqX : 0.055f, driftFreqZ > 0f ? driftFreqZ : 0.11f);
    }

    [Serializable]
    public class SharedMeadowClearingZone
    {
        public string id = "";
        public string label = "";
        public float[] center = new float[] { 0f, 0f };
        public float centerX;
        public float centerZ;
        public float innerRadiusM = 30.0f;
        public float outerRadiusM = 65.0f;
        public float grassDensity = 1.25f;

        public Vector2 CenterXZ => (center != null && center.Length >= 2)
            ? new Vector2(center[0], center[1])
            : new Vector2(centerX, centerZ);
    }

    [Serializable]
    public class SharedMeadowScatterSpec
    {
        public int highMaxGrassTufts = 52000;
        public float balancedScale = 0.65f;
        public float fastScale = 0.32f;
        public float wildflowerRatio = 0.18f;
        public string[] wildflowerPigmentsHex = new string[] { "#f8faf0", "#f29b8e", "#eb867a", "#f5cc54" };
        public SharedMeadowClearingZone[] meadowClearings = Array.Empty<SharedMeadowClearingZone>();
    }

    [Serializable]
    public class SharedKomorebiGroveZone
    {
        public string id = "";
        public string landmarkName = "";
        public float[] center = new float[] { 0f, 0f };
        public float centerX;
        public float centerZ;
        public float groundY;
        public float canopyAnchorY;
        public float radiusM = 22.0f;
        public float crownHeightOffsetM = 8.2f;
        public float crownRadiusM = 6.2f;
        public int shaftCount = 4;
        public string kind = "broadleaf";
        public float intensityBoost = 1.15f;

        public Vector2 CenterXZ => (center != null && center.Length >= 2)
            ? new Vector2(center[0], center[1])
            : new Vector2(centerX, centerZ);
    }

    [Serializable]
    public class SharedKomorebiSpec
    {
        public int maxShaftsHigh = 136;
        public float balancedScale = 0.65f;
        public float fastScale = 0.32f;
        public int pollenMoteCount = 260;
        public float fresnelPower = 1.65f;
        public float leafShutterScrollSpeed = 0.48f;
        public float groundDappleScale = 0.14f;
        public float tyndallMistBoost = 0.42f;
        public float rainSuppressionScale = 1.25f;
        public float nearFadeStartM = 1.35f;
        public float nearFadeEndM = 5.5f;
        public string dayColorHex = "#fff6cf";
        public string dayTipHex = "#d8eb8a";
        public string goldenSunsetColorHex = "#ffd089";
        public string goldenSunsetTipHex = "#ffb35c";
        public string dawnColorHex = "#ffd8a8";
        public SharedKomorebiGroveZone[] komorebiGroves = Array.Empty<SharedKomorebiGroveZone>();
    }

    [Serializable]
    public class BreezeAndKomorebiManifest
    {
        public string schemaVersion = "1.1.0";
        public string coordinateSystem = "unity_left_handed_y_up";
        public float referenceWorldWidthM = 1440.0f;
        public float referenceWorldDepthM = 1120.0f;
        public SharedWindFieldSpec windField = new SharedWindFieldSpec();
        public SharedMeadowPaletteSpec meadowPalette = new SharedMeadowPaletteSpec();
        public SharedBladeProfileSpec bladeProfile = new SharedBladeProfileSpec();
        public SharedWildflowerDriftsSpec wildflowerDrifts = new SharedWildflowerDriftsSpec();
        public SharedMeadowScatterSpec meadowScatter = new SharedMeadowScatterSpec();
        public SharedKomorebiSpec komorebi = new SharedKomorebiSpec();
    }

    [Serializable]
    public class WorldVectorsManifest
    {
        public string schema_version = "1.0.0";
        public RegionMetaManifest meta = new RegionMetaManifest();
        public HydraulicDatumManifest hydraulics = new HydraulicDatumManifest();
        public SpillwayManifest spillway = new SpillwayManifest();
        public TerraceManifest[] terraces = Array.Empty<TerraceManifest>();
        public RoadSplineManifest[] roads = Array.Empty<RoadSplineManifest>();
        public RiverSplineManifest[] rivers = Array.Empty<RiverSplineManifest>();
        public LandmarkAnchorManifest[] landmarks = Array.Empty<LandmarkAnchorManifest>();
        public KineticCorridorManifest[] kinetic_corridors = Array.Empty<KineticCorridorManifest>();
        public EcologicalZoneManifest[] ecological_zones = Array.Empty<EcologicalZoneManifest>();
        public CameraPresetManifest[] camera_presets = Array.Empty<CameraPresetManifest>();
        public BreezeAndKomorebiManifest breeze_and_komorebi = new BreezeAndKomorebiManifest();

        /// <summary>
        /// Extracts 2D [[x, z], ...] polylines (such as dam_crest_polyline_xz or dividing_mole_polygon_xz)
        /// that Unity's JsonUtility skips because of nested primitive arrays.
        /// </summary>
        public static Vector2[] ParsePolyline2D(string rawJson, string fieldName)
        {
            if (string.IsNullOrEmpty(rawJson) || string.IsNullOrEmpty(fieldName))
            {
                return Array.Empty<Vector2>();
            }
            string marker = "\"" + fieldName + "\"";
            int idx = rawJson.IndexOf(marker, StringComparison.Ordinal);
            if (idx < 0)
            {
                return Array.Empty<Vector2>();
            }
            int outerStart = rawJson.IndexOf('[', idx + marker.Length);
            if (outerStart < 0)
            {
                return Array.Empty<Vector2>();
            }

            int depth = 0;
            int outerEnd = outerStart;
            for (int i = outerStart; i < rawJson.Length; i++)
            {
                char ch = rawJson[i];
                if (ch == '[') depth++;
                else if (ch == ']')
                {
                    depth--;
                    if (depth == 0)
                    {
                        outerEnd = i;
                        break;
                    }
                }
            }

            string slice = rawJson.Substring(outerStart, outerEnd - outerStart + 1);
            MatchCollection matches = Regex.Matches(slice, @"\[\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*,\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*\]");
            List<Vector2> pts = new List<Vector2>(matches.Count);
            foreach (Match m in matches)
            {
                if (float.TryParse(m.Groups[1].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out float x)
                    && float.TryParse(m.Groups[2].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out float z))
                {
                    pts.Add(new Vector2(x, z));
                }
            }
            return pts.ToArray();
        }
    }

    [Serializable]
    public class PersonaAppearancePayload
    {
        public string gender_presentation = "feminine";
        public string age_tier = "adult";
        public string age_group = "";
        public float body_build = 0.0f;
        public string build_type = "";
        public float height_scale = 1.0f;
        public string skin_tone_hex = "#eac09e";
        public string skin_color = "";
        public string hair_style = "bun";
        public string hair_color_hex = "#1f1b18";
        public string hair_color = "";
        public string hat_type = "none";
        public string headgear = "";
        public string hat_color = "#b89655";
        public string outfit_Set = "";
        public string outfit_set = "";
        public string clothing_style = "";
        public string primary_cloth_hex = "#293b63";
        public string primary_cloth_color = "";
        public string secondary_cloth_hex = "";
        public string secondary_cloth_color = "";
        public string accent_cloth_hex = "#b83232";
        public string accent_cloth_color = "";
        public string pants_color = "#1f2937";
        public string shoe_color = "#402e21";
        public bool has_glasses = false;
        public bool glasses = false;
        public string hand_prop = "none";
        public string held_prop = "";

        private static string FirstNonEmpty(string a, string b, string fallback)
        {
            if (!string.IsNullOrEmpty(a)) return a;
            if (!string.IsNullOrEmpty(b)) return b;
            return fallback;
        }

        public string ResolveAgeTier() => FirstNonEmpty(age_tier, age_group, "adult");

        public float ResolveBodyBuild()
        {
            if (Mathf.Abs(body_build) > 0.001f) return body_build;
            if (string.IsNullOrEmpty(build_type)) return 0.0f;
            switch (build_type.Trim().ToLowerInvariant())
            {
                case "slender":
                case "slim":
                    return -0.35f;
                case "sturdy":
                case "stocky":
                case "broad":
                    return 0.40f;
                default:
                    return 0.0f;
            }
        }

        public string ResolveSkinHex() => FirstNonEmpty(skin_color, skin_tone_hex, "#eac09e");
        public string ResolveHairHex() => FirstNonEmpty(hair_color, hair_color_hex, "#1f1b18");
        public string ResolveHatType() => FirstNonEmpty(headgear, hat_type, "none");

        public string ResolveAttireStyle()
        {
            if (!string.IsNullOrEmpty(clothing_style)) return clothing_style;
            if (!string.IsNullOrEmpty(outfit_set)) return outfit_set;
            if (!string.IsNullOrEmpty(outfit_Set)) return outfit_Set;
            return "tay_cham_indigo_tunic";
        }

        public string ResolvePrimaryClothHex() => FirstNonEmpty(primary_cloth_color, primary_cloth_hex, "#293b63");
        public string ResolveSecondaryClothHex() => FirstNonEmpty(secondary_cloth_color, secondary_cloth_hex, ResolveAccentClothHex());
        public string ResolveAccentClothHex() => FirstNonEmpty(accent_cloth_color, accent_cloth_hex, "#b83232");
        public string ResolvePantsHex() => !string.IsNullOrEmpty(pants_color) ? pants_color : "#1f2937";
        public string ResolveShoeHex() => !string.IsNullOrEmpty(shoe_color) ? shoe_color : "#402e21";
        public bool ResolveHasGlasses() => has_glasses || glasses;
        public string ResolveHandProp() => FirstNonEmpty(held_prop, hand_prop, "none");
    }

    [Serializable]
    public class PersonaStatePayload
    {
        public string persona_id = "";
        public string name = "";
        public string occupation = "";
        public float x;
        public float y;
        public float z;
        public float yaw_rad;
        public float speed_m_per_s;
        public int tile_x = 70;
        public int tile_y = 50;
        public bool is_player_controlled;
        public string current_landmark_id = "";
        public string current_activity = "";
        public string pronunciatio = "";
        public string chatting_with = "";
        public string latest_utterance = "";
        public PersonaAppearancePayload appearance = new PersonaAppearancePayload();
    }

    [Serializable]
    public class WorldSyncFramePayload
    {
        public int step;
        public string sim_time_iso = "";
        public string diurnal_phase = "day";
        public string weather = "clear";
        public PersonaStatePayload[] personas = Array.Empty<PersonaStatePayload>();
        public EcologicalZoneManifest[] ecological_zones = Array.Empty<EcologicalZoneManifest>();
    }
}
