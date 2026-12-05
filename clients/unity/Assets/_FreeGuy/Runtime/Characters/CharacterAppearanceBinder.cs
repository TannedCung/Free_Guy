using System;
using System.Collections.Generic;
using FreeGuy.World;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.Characters
{
    /// <summary>
    /// Binds a consolidated 7D PersonaAppearancePayload onto the 24+ bone Studio Ghibli Humanoid
    /// villager rig using zero-MPB vertex-color tinted shared meshes (URP SRP Batcher compatible)
    /// and deterministic combined procedural socket synthesis across all Na Hang Tày &amp; Red Dao
    /// cultural headgear, attire ornaments, woven Gùi back-baskets, and bilateral craft props.
    /// </summary>
    public sealed class CharacterAppearanceBinder : MonoBehaviour
    {
        private struct SocketPartSpec
        {
            public Mesh Mesh;
            public Matrix4x4 Matrix;
            public Color Color;
        }

        private enum CharacterSurfaceRole : byte
        {
            Cloth = 0,
            Skin = 1,
            Hair = 2
        }

        private readonly struct TintedMatKey : IEquatable<TintedMatKey>
        {
            public readonly int BaseMatId;
            public readonly byte Role;
            public readonly uint Rgba;

            public TintedMatKey(int baseMatId, CharacterSurfaceRole role, Color32 c)
            {
                BaseMatId = baseMatId;
                Role = (byte)role;
                Rgba = ((uint)c.r << 24) | ((uint)c.g << 16) | ((uint)c.b << 8) | c.a;
            }

            public bool Equals(TintedMatKey other) =>
                BaseMatId == other.BaseMatId && Role == other.Role && Rgba == other.Rgba;

            public override bool Equals(object obj) => obj is TintedMatKey other && Equals(other);

            public override int GetHashCode()
            {
                unchecked
                {
                    int h = BaseMatId;
                    h = (h * 397) ^ Role;
                    h = (h * 397) ^ (int)Rgba;
                    return h;
                }
            }
        }

        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdSmoothness = Shader.PropertyToID("_Smoothness");
        private static readonly int IdRoughness = Shader.PropertyToID("_Roughness");
        private static readonly int IdMetallic = Shader.PropertyToID("_Metallic");
        private static readonly int IdUseVertexColor = Shader.PropertyToID("_UseVertexColorAlbedo");
        private static readonly int IdCraftMatIdOverride = Shader.PropertyToID("_CraftMatIdOverride");

        private static readonly Dictionary<ulong, Mesh> _tintedMeshCache = new Dictionary<ulong, Mesh>(128);
        private static readonly Dictionary<TintedMatKey, Material> _tintedGlbMaterialCache = new Dictionary<TintedMatKey, Material>(128);
        private static readonly Dictionary<string, Mesh> _combinedSocketMeshCache = new Dictionary<string, Mesh>(64);

        private static Material _sharedGouacheMat;
        private static Mesh _unitLatheConeMesh;
        private static Mesh _unitOpenConeShellMesh;
        private static Mesh _unitCylinderMesh;
        private static Mesh _unitFlaredBasketMesh;
        private static Mesh _unitGourdMesh;
        private static Mesh _unitBoatShuttleMesh;
        private static Mesh _unitBoxMesh;
        private static Mesh _unitEmberBoxMesh;
        private static Mesh _unitGlowCylinderMesh;
        private static Mesh _unitSphereMesh;
        private static Mesh _unitTorusMesh;
        private static Mesh _unitFineHoopTorusMesh;
        private static Mesh _unitNeckTorqueTorusMesh;
        private static Mesh _unitHalfTorusArchMesh;

        [SerializeField] private Transform hipsTransform;
        [SerializeField] private Transform headHatSocket;
        [SerializeField] private Transform faceGlassesSocket;
        [SerializeField] private Transform leftHandPropSocket;
        [SerializeField] private Transform rightHandPropSocket;
        [SerializeField] private Transform backPackSocket;
        [SerializeField] private Transform attireOrnamentSocket;
        [SerializeField] private Renderer[] primaryClothRenderers;
        [SerializeField] private Renderer[] accentClothRenderers;
        [SerializeField] private Renderer[] skinRenderers;
        [SerializeField] private Renderer[] hairRenderers;
        [SerializeField] private Renderer[] trouserRenderers;
        [SerializeField] private Renderer[] shoeRenderers;

        private readonly Dictionary<int, Mesh> _originalMeshesByFilterId = new Dictionary<int, Mesh>(32);
        private readonly Dictionary<int, Material> _originalMaterialsByRendererId = new Dictionary<int, Material>(32);
        private readonly List<SocketPartSpec> _socketPartsScratch = new List<SocketPartSpec>(24);
        private Material _cachedCharacterMat;

        public Vector3 ComputedBodyScale { get; private set; } = Vector3.one;
        public Color PrimaryClothColor { get; private set; } = new Color(0.16f, 0.23f, 0.39f);
        public Color SecondaryClothColor { get; private set; } = new Color(0.72f, 0.20f, 0.20f);
        public Color AccentClothColor { get; private set; } = new Color(0.72f, 0.20f, 0.20f);
        public Color TrouserColor { get; private set; } = new Color(0.12f, 0.16f, 0.23f);
        public Color ShoeColor { get; private set; } = new Color(0.25f, 0.18f, 0.13f);
        public Color SkinColor { get; private set; } = new Color(0.92f, 0.75f, 0.62f);
        public Color HairColor { get; private set; } = new Color(0.12f, 0.11f, 0.09f);

        public string ActiveHatType { get; private set; } = "none";
        public string CanonicalHatType { get; private set; } = "none";
        public string CanonicalAttireStyle { get; private set; } = "tay_cham_indigo_tunic";
        public string ActiveHandProp { get; private set; } = "none";
        public string CanonicalHandProp { get; private set; } = "none";
        public bool HasGlasses { get; private set; }

        public float RestShoulderLPitchDeg { get; private set; }
        public float RestShoulderLRollDeg { get; private set; } = -3.5f;
        public float RestElbowLPitchDeg { get; private set; } = -10f;
        public float RestShoulderRPitchDeg { get; private set; }
        public float RestShoulderRRollDeg { get; private set; } = 3.5f;
        public float RestElbowRPitchDeg { get; private set; } = -10f;

        public Transform LeftHandPropSocketTransform => leftHandPropSocket;
        public Transform EveningPatrolLanternPivot { get; private set; }
        public Transform EveningLanternSwingBody { get; private set; }
        public Light EveningLanternPointLight { get; private set; }

        /// <summary>
        /// Configures socket transforms and renderer arrays directly when synthesizing a humanoid rig
        /// via <see cref="GhibliHumanoidMeshSynthesizer.PopulateHumanoidVisuals"/> (works identically
        /// in Editor prefab generation and at runtime without reflection).
        /// </summary>
        public void ConfigureRigBindings(
            Transform hips,
            Transform hatSocket,
            Transform glassesSocket,
            Transform leftPropSocket,
            Transform rightPropSocket,
            Transform packSocket,
            Transform ornamentSocket,
            Renderer[] primaryCloth,
            Renderer[] accentCloth,
            Renderer[] skin,
            Renderer[] hair = null,
            Renderer[] trousers = null,
            Renderer[] shoes = null)
        {
            hipsTransform = hips;
            headHatSocket = hatSocket;
            faceGlassesSocket = glassesSocket;
            leftHandPropSocket = leftPropSocket;
            rightHandPropSocket = rightPropSocket;
            backPackSocket = packSocket;
            attireOrnamentSocket = ornamentSocket;
            primaryClothRenderers = primaryCloth;
            accentClothRenderers = accentCloth;
            skinRenderers = skin;
            hairRenderers = hair;
            trouserRenderers = trousers;
            shoeRenderers = shoes;
        }

        public void ApplyAppearance(PersonaAppearancePayload spec)
        {
            if (spec == null)
            {
                return;
            }

            // 1. Proportions: height_scale + age_tier + body_build lateral width
            string resolvedAge = spec.ResolveAgeTier();
            float ageScale = resolvedAge == "child"
                ? 0.74f
                : (resolvedAge == "youth" ? 0.92f : (resolvedAge == "elder" ? 0.95f : 1.0f));
            float hScale = Mathf.Clamp(spec.height_scale > 0.1f ? spec.height_scale : 1.0f, 0.72f, 1.22f) * ageScale;
            float widthFactor = 1.0f + Mathf.Clamp(spec.ResolveBodyBuild(), -1.0f, 1.0f) * 0.14f;
            ComputedBodyScale = new Vector3(hScale * widthFactor, hScale, hScale * widthFactor);
            transform.localScale = ComputedBodyScale;

            // 2. Kazuo Oga matte gouache pigments via MaterialPropertyBlock (roughness >= 0.74, metallic <= 0.08)
            PrimaryClothColor = ParseHexOrDefault(spec.ResolvePrimaryClothHex(), new Color(0.16f, 0.23f, 0.39f));
            SecondaryClothColor = ParseHexOrDefault(spec.ResolveSecondaryClothHex(), new Color(0.72f, 0.20f, 0.20f));
            AccentClothColor = ParseHexOrDefault(spec.ResolveAccentClothHex(), SecondaryClothColor);
            TrouserColor = ParseHexOrDefault(spec.ResolvePantsHex(), new Color(0.12f, 0.16f, 0.23f));
            ShoeColor = ParseHexOrDefault(spec.ResolveShoeHex(), new Color(0.25f, 0.18f, 0.13f));
            Color rawSkin = ParseHexOrDefault(spec.ResolveSkinHex(), new Color(0.95f, 0.79f, 0.65f));
            // Gently warm gouache skin toward luminous Miyazaki peachy-cream so shaded faces never look cool/ashen
            SkinColor = Color.Lerp(rawSkin, new Color(0.98f, 0.83f, 0.70f), 0.22f);

            string resolvedHairHex = spec.ResolveHairHex();
            bool hasCustomHair = !string.IsNullOrEmpty(spec.hair_color) ||
                (!string.IsNullOrEmpty(spec.hair_color_hex) && spec.hair_color_hex != "#1f1b18");
            HairColor = (resolvedAge == "elder" && !hasCustomHair)
                ? new Color(0.72f, 0.75f, 0.79f) // Dignified highland silver-grey elder hair & brows
                : ParseHexOrDefault(resolvedHairHex, new Color(0.12f, 0.11f, 0.09f));

            AutoDiscoverSocketsAndRenderers();
            ApplyColorBlock(primaryClothRenderers, PrimaryClothColor, CharacterSurfaceRole.Cloth);
            ApplyColorBlock(accentClothRenderers, AccentClothColor, CharacterSurfaceRole.Cloth);
            ApplyColorBlock(skinRenderers, SkinColor, CharacterSurfaceRole.Skin);
            ApplyColorBlock(hairRenderers, HairColor, CharacterSurfaceRole.Hair);
            ApplyColorBlock(trouserRenderers, TrouserColor, CharacterSurfaceRole.Cloth);
            ApplyColorBlock(shoeRenderers, ShoeColor, CharacterSurfaceRole.Cloth);

            // 3. Normalize 7D cultural headgear, attire & prop IDs
            string rawHat = spec.ResolveHatType();
            ActiveHatType = string.IsNullOrEmpty(rawHat) ? "none" : rawHat;
            CanonicalHatType = NormalizeHatType(ActiveHatType);

            CanonicalAttireStyle = NormalizeAttireStyle(spec.ResolveAttireStyle());

            string rawProp = spec.ResolveHandProp();
            ActiveHandProp = string.IsNullOrEmpty(rawProp) ? "none" : rawProp;
            CanonicalHandProp = NormalizeHandProp(ActiveHandProp);
            HasGlasses = spec.ResolveHasGlasses();

            // 4. Synthesize & activate procedural cultural headgear, eyewear, attire ornaments, held/worn props & evening bamboo lantern
            BindHeadgearSocket(ParseHexOrDefault(spec.hat_color, AccentClothColor));
            BindGlassesSocket();
            BindAttireOrnaments();
            BindHeldAndWornProps();
            EnsureEveningPatrolLantern();
        }

        public static string NormalizeHatType(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "none";
            string t = raw.Trim().ToLowerInvariant();
            switch (t)
            {
                case "none": return "none";
                case "khan_do_dao_turban":
                case "red_dao_headdress":
                    return "khan_do_dao_turban";
                case "dao_ritual_crown":
                case "traditional_khan_xep":
                    return "dao_ritual_crown";
                case "khan_cham_tay":
                case "tay_indigo_headscarf":
                case "tay_headscarf":
                case "baker_kerchief":
                    return "khan_cham_tay";
                case "conical":
                case "conical_non_la":
                case "non_la_conical":
                case "captain_non_la":
                case "tay_bamboo_hat":
                    return "conical_non_la";
                case "engineer_helmet":
                case "evn_hard_hat":
                case "engineer_hard_hat":
                    return "engineer_helmet";
                case "skipper_visored_cap":
                    return "skipper_visored_cap";
                case "sun_hat":
                case "canvas_sun_hat":
                case "artist_beret":
                    return "sun_hat";
                default:
                    if (t.Contains("conical") || t.Contains("non_la")) return "conical_non_la";
                    if (t.Contains("turban") || t.Contains("dao")) return "khan_do_dao_turban";
                    if (t.Contains("crown")) return "dao_ritual_crown";
                    if (t.Contains("cham") || t.Contains("scarf")) return "khan_cham_tay";
                    if (t.Contains("helmet") || t.Contains("hard_hat")) return "engineer_helmet";
                    if (t.Contains("cap")) return "skipper_visored_cap";
                    if (t.Contains("hat") || t.Contains("beret")) return "sun_hat";
                    return t;
            }
        }

        public static string NormalizeAttireStyle(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "tay_cham_indigo_tunic";
            string t = raw.Trim().ToLowerInvariant();
            switch (t)
            {
                case "tay_cham_indigo_tunic":
                case "tay_indigo_tunic":
                case "tay_brocade_musician":
                    return "tay_cham_indigo_tunic";
                case "dao_do_ceremonial_tunic":
                case "red_dao_embroidered":
                    return "dao_do_ceremonial_tunic";
                case "dao_shaman_ritual_robe":
                case "temple_ao_dai_robe":
                    return "dao_shaman_ritual_robe";
                case "shan_tea_harvester_tunic":
                    return "shan_tea_harvester_tunic";
                case "evn_inspector_vest":
                case "hydro_engineer_vest":
                    return "evn_inspector_vest";
                case "hv_grid_coveralls":
                    return "hv_grid_coveralls";
                case "barista_linen_apron":
                case "barista_apron_blouse":
                case "baker_bib_apron":
                    return "barista_linen_apron";
                case "river_fisher_shirt":
                    return "river_fisher_shirt";
                case "skipper_life_vest":
                case "boat_captain_vest":
                    return "skipper_life_vest";
                case "plein_air_smock":
                    return "plein_air_smock";
                case "school_scarf_uniform":
                    return "school_scarf_uniform";
                default:
                    return t;
            }
        }

        public static string NormalizeHandProp(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "none";
            string t = raw.Trim().ToLowerInvariant();
            switch (t)
            {
                case "none": return "none";
                case "dan_tinh_lute": return "dan_tinh_lute";
                case "shan_tea_gui_basket":
                case "tea_basket":
                    return "shan_tea_gui_basket";
                case "bamboo_flute_sao": return "bamboo_flute_sao";
                case "phin_coffee_tray": return "phin_coffee_tray";
                case "dam_clipboard_gauge":
                case "clipboard":
                    return "dam_clipboard_gauge";
                case "woven_brocade_basket": return "woven_brocade_basket";
                case "hv_insulated_meter": return "hv_insulated_meter";
                case "bamboo_fish_trap":
                case "fishing_net":
                    return "bamboo_fish_trap";
                case "bamboo_fishing_rod":
                case "river_fishing_rod":
                    return "bamboo_fishing_rod";
                case "coiled_mooring_rope":
                case "bamboo_pole":
                    return "coiled_mooring_rope";
                case "plein_air_sketchbook":
                case "camera":
                    return "plein_air_sketchbook";
                case "school_satchel_pinwheel": return "school_satchel_pinwheel";
                case "bamboo_wine_ladle": return "bamboo_wine_ladle";
                case "dao_drum_beater_bell":
                case "lantern":
                    return "dao_drum_beater_bell";
                case "loom_shuttle_beater": return "loom_shuttle_beater";
                case "forging_tongs_hammer": return "forging_tongs_hammer";
                case "tea_roasting_paddle": return "tea_roasting_paddle";
                default:
                    return t;
            }
        }

        private void BindHeadgearSocket(Color hatTint)
        {
            if (headHatSocket == null)
            {
                return;
            }

            bool active = CanonicalHatType != "none";
            headHatSocket.gameObject.SetActive(active);
            if (!active)
            {
                return;
            }

            string glbHatPrimary = ResolveGlbHatNodeName(CanonicalHatType);
            string glbHatFallback = CanonicalHatType == "conical_non_la" ? "ConicalNonLaMesh" : null;
            Transform glbChild = FindMatchingGlbDirectChild(headHatSocket, glbHatPrimary, glbHatFallback);
            if (glbChild != null)
            {
                ActivateOnlyDirectChild(headHatSocket, glbChild.name);
                return;
            }

            string procName = $"ProcHat_{CanonicalHatType}_{ColorUtility.ToHtmlStringRGB(hatTint)}";
            EnsureProceduralHatMesh(headHatSocket, CanonicalHatType, hatTint, procName);
            ActivateMatchingChild(headHatSocket, CanonicalHatType, ActiveHatType, procName);
        }

        private void BindGlassesSocket()
        {
            if (faceGlassesSocket == null)
            {
                return;
            }

            faceGlassesSocket.gameObject.SetActive(HasGlasses);
            if (!HasGlasses)
            {
                return;
            }

            // Always synthesize and activate crisp round-wire glasses (never activate opaque horizontal-bar legacy GLB discs!)
            const string procName = "ProcGlasses_round_wire";
            if (FindDirectChild(faceGlassesSocket, procName) == null)
            {
                Transform root = CreateSocketGroup(faceGlassesSocket, procName);
                Color frameCol = new Color(0.26f, 0.31f, 0.37f);
                Color brassNose = new Color(0.78f, 0.63f, 0.34f);
                _socketPartsScratch.Clear();
                AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(-0.038f, 0f, 0f), new Vector3(90f, -12f, 0f), new Vector3(0.022f, 0.022f, 0.022f), frameCol);
                AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0.038f, 0f, 0f), new Vector3(90f, 12f, 0f), new Vector3(0.022f, 0.022f, 0.022f), frameCol);
                AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, 0.002f, -0.001f), Vector3.zero, new Vector3(0.015f, 0.010f, 0.012f), brassNose);
                // Delicate side temple arms reaching back over the ears
                AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.064f, 0.002f, -0.048f), new Vector3(90f, -8f, 0f), new Vector3(0.004f, 0.092f, 0.004f), frameCol);
                AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.064f, 0.002f, -0.048f), new Vector3(90f, 8f, 0f), new Vector3(0.004f, 0.092f, 0.004f), frameCol);
                BakeCombinedSocketMesh(root, procName, _socketPartsScratch);
            }
            ActivateOnlyDirectChild(faceGlassesSocket, procName);
        }

        private void BindAttireOrnaments()
        {
            if (attireOrnamentSocket == null)
            {
                return;
            }

            bool usesDynamicClothColors = CanonicalAttireStyle == "evn_inspector_vest"
                || CanonicalAttireStyle == "skipper_life_vest"
                || CanonicalAttireStyle == "barista_linen_apron"
                || CanonicalAttireStyle == "hv_grid_coveralls"
                || CanonicalAttireStyle == "river_fisher_shirt";
            string nodeName = usesDynamicClothColors
                ? $"ProcAttire_{CanonicalAttireStyle}_{ColorUtility.ToHtmlStringRGB(SecondaryClothColor)}_{ColorUtility.ToHtmlStringRGB(AccentClothColor)}"
                : $"ProcAttire_{CanonicalAttireStyle}";
            if (FindDirectChild(attireOrnamentSocket, nodeName) == null)
            {
                BuildProceduralAttireOrnament(attireOrnamentSocket, nodeName, CanonicalAttireStyle);
            }
            ActivateOnlyDirectChild(attireOrnamentSocket, nodeName);
        }

        private void BindHeldAndWornProps()
        {
            RestShoulderLPitchDeg = 0f;
            RestShoulderLRollDeg = -3.5f;
            RestElbowLPitchDeg = -10f;
            RestShoulderRPitchDeg = 0f;
            RestShoulderRRollDeg = 3.5f;
            RestElbowRPitchDeg = -10f;

            bool hasProp = CanonicalHandProp != "none";
            bool usesBackPack = CanonicalHandProp == "shan_tea_gui_basket"
                || CanonicalHandProp == "school_satchel_pinwheel"
                || CanonicalAttireStyle == "shan_tea_harvester_tunic";
            bool usesLeftHand = CanonicalHandProp == "dao_drum_beater_bell"
                || CanonicalHandProp == "plein_air_sketchbook"
                || CanonicalHandProp == "loom_shuttle_beater"
                || CanonicalHandProp == "forging_tongs_hammer"
                || CanonicalHandProp == "tea_roasting_paddle"
                || CanonicalHandProp == "hv_insulated_meter"
                || CanonicalHandProp == "bamboo_flute_sao"
                || CanonicalHandProp == "dan_tinh_lute";

            if (rightHandPropSocket != null)
            {
                rightHandPropSocket.gameObject.SetActive(hasProp);
                if (hasProp)
                {
                    Transform glbProp = FindMatchingGlbDirectChild(rightHandPropSocket, ResolveGlbHandPropNodeName(CanonicalHandProp), null);
                    if (glbProp != null)
                    {
                        ActivateOnlyDirectChild(rightHandPropSocket, glbProp.name);
                    }
                    else
                    {
                        EnsureProceduralRightHandProp(rightHandPropSocket, CanonicalHandProp);
                        ActivateOnlyDirectChild(rightHandPropSocket, $"ProcPropR_{CanonicalHandProp}", ActiveHandProp);
                    }
                }
            }

            if (leftHandPropSocket != null)
            {
                leftHandPropSocket.gameObject.SetActive(hasProp && usesLeftHand);
                if (hasProp && usesLeftHand)
                {
                    string leftProcName = EnsureProceduralLeftHandProp(leftHandPropSocket, CanonicalHandProp);
                    ActivateOnlyDirectChild(leftHandPropSocket, leftProcName);
                }
            }

            if (backPackSocket != null)
            {
                backPackSocket.gameObject.SetActive(usesBackPack);
                if (usesBackPack)
                {
                    string bpType = CanonicalHandProp == "school_satchel_pinwheel" ? "school_satchel" : "shan_tea_gui_basket";
                    Transform glbBack = bpType == "shan_tea_gui_basket"
                        ? FindMatchingGlbDirectChild(backPackSocket, "Prop_GuiTeaBasket", "DefaultTeaBasketProp")
                        : null;
                    if (glbBack != null)
                    {
                        ActivateOnlyDirectChild(backPackSocket, glbBack.name);
                    }
                    else
                    {
                        EnsureProceduralBackPack(backPackSocket, bpType);
                        ActivateOnlyDirectChild(backPackSocket, $"ProcBack_{bpType}");
                    }
                }
            }

            // Natural bilateral resting arm postures per held prop
            switch (CanonicalHandProp)
            {
                case "dan_tinh_lute":
                    RestShoulderLPitchDeg = -40f;
                    RestShoulderLRollDeg = 10f;
                    RestElbowLPitchDeg = -66f;
                    RestShoulderRPitchDeg = -34f;
                    RestShoulderRRollDeg = -10f;
                    RestElbowRPitchDeg = -60f;
                    break;
                case "bamboo_flute_sao":
                    RestShoulderLPitchDeg = -46f;
                    RestShoulderLRollDeg = 16f;
                    RestElbowLPitchDeg = -70f;
                    RestShoulderRPitchDeg = -48f;
                    RestShoulderRRollDeg = -14f;
                    RestElbowRPitchDeg = -72f;
                    break;
                case "phin_coffee_tray":
                    RestShoulderRPitchDeg = -32f;
                    RestShoulderRRollDeg = 4f;
                    RestElbowRPitchDeg = -58f;
                    break;
                case "bamboo_fishing_rod":
                    // Natural shore-angler carry: right forearm poised forward holding bamboo rod clear of knees, left hand steadying foregrip
                    RestShoulderLPitchDeg = -16f;
                    RestShoulderLRollDeg = 4f;
                    RestElbowLPitchDeg = -32f;
                    RestShoulderRPitchDeg = -28f;
                    RestShoulderRRollDeg = -4f;
                    RestElbowRPitchDeg = -54f;
                    break;
                case "dam_clipboard_gauge":
                case "hv_insulated_meter":
                    RestShoulderLPitchDeg = -20f;
                    RestShoulderLRollDeg = 6f;
                    RestElbowLPitchDeg = -44f;
                    RestShoulderRPitchDeg = -24f;
                    RestShoulderRRollDeg = -4f;
                    RestElbowRPitchDeg = -48f;
                    break;
                case "dao_drum_beater_bell":
                case "plein_air_sketchbook":
                case "loom_shuttle_beater":
                case "forging_tongs_hammer":
                case "tea_roasting_paddle":
                    RestShoulderLPitchDeg = -28f;
                    RestShoulderLRollDeg = 8f;
                    RestElbowLPitchDeg = -50f;
                    RestShoulderRPitchDeg = -28f;
                    RestShoulderRRollDeg = -8f;
                    RestElbowRPitchDeg = -50f;
                    break;
                case "none":
                    break;
                default:
                    RestShoulderRPitchDeg = -18f;
                    RestShoulderRRollDeg = 6f;
                    RestElbowRPitchDeg = -36f;
                    break;
            }
        }

        // =====================================================================
        // Multi-Part Studio Ghibli Cultural Headgear Atelier
        // =====================================================================

        private void EnsureProceduralHatMesh(Transform socket, string canonicalHat, Color hatTint, string procName)
        {
            if (canonicalHat == "conical_non_la" && FindDirectChildContaining(socket, "conical") != null)
            {
                return;
            }

            if (FindDirectChild(socket, procName) != null)
            {
                return;
            }

            Transform root = CreateSocketGroup(socket, procName);
            _socketPartsScratch.Clear();
            Color scarlet = new Color(0.79f, 0.17f, 0.17f);
            Color deepCrimson = new Color(0.58f, 0.12f, 0.14f);
            Color indigo = new Color(0.15f, 0.22f, 0.37f);
            Color indigoLight = new Color(0.26f, 0.37f, 0.54f);
            Color bamboo = new Color(0.80f, 0.66f, 0.40f);
            Color smokedBamboo = new Color(0.47f, 0.33f, 0.19f);
            Color thatch = new Color(0.84f, 0.72f, 0.46f);
            Color silver = new Color(0.85f, 0.87f, 0.90f);
            Color gold = new Color(0.89f, 0.68f, 0.25f);
            Color cream = new Color(0.95f, 0.91f, 0.82f);
            Color darkTrim = new Color(0.13f, 0.14f, 0.19f);
            Color slateCrown = new Color(0.17f, 0.24f, 0.33f);

            switch (canonicalHat)
            {
                case "khan_do_dao_turban":
                    // Multi-tier embroidered Red Dao Khăn Đỏ turban + black-white woven forehead arch + silver bead chains & crimson tassels
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.006f, -0.012f), new Vector3(-6f, 0f, 0f), new Vector3(0.37f, 0.125f, 0.32f), deepCrimson);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.038f, -0.008f), new Vector3(-4f, 0f, 0f), new Vector3(0.41f, 0.072f, 0.34f), scarlet);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.060f, -0.010f), Vector3.zero, new Vector3(0.35f, 0.072f, 0.29f), scarlet);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(-0.132f, 0.024f, 0.008f), new Vector3(8f, 14f, 16f), new Vector3(0.18f, 0.078f, 0.24f), scarlet);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.132f, 0.024f, 0.008f), new Vector3(8f, -14f, -16f), new Vector3(0.18f, 0.078f, 0.24f), scarlet);

                    // Crisp black-and-white woven forehead arch band seated cleanly on front brow + gold cross-stitch border
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, -0.048f, 0.100f), new Vector3(-14f, 0f, 0f), new Vector3(0.094f, 0.046f, 0.056f), cream);
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, -0.050f, 0.104f), new Vector3(-14f, 0f, 0f), new Vector3(0.086f, 0.038f, 0.054f), darkTrim);
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, -0.006f, 0.140f), new Vector3(76f, 0f, 0f), new Vector3(0.152f, 0.044f, 0.058f), gold);

                    // Bilateral silver ferrules, bead chains & flared crimson yarn tassels
                    for (int s = -1; s <= 1; s += 2)
                    {
                        AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(s * 0.174f, -0.016f, 0.008f), Vector3.zero, new Vector3(0.024f, 0.024f, 0.024f), silver);
                        AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(s * 0.180f, -0.070f, 0.008f), new Vector3(0f, 0f, s * 6f), new Vector3(0.044f, 0.108f, 0.044f), scarlet);
                        AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(s * 0.140f, -0.062f, 0.034f), new Vector3(0f, 0f, s * 4f), new Vector3(0.007f, 0.088f, 0.007f), silver);
                        AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(s * 0.143f, -0.108f, 0.034f), Vector3.zero, new Vector3(0.022f, 0.040f, 0.022f), scarlet);
                    }
                    break;

                case "dao_ritual_crown":
                    // Thầy Tào 5-peak upturned ceremonial crown + sacred golden sun medallion + turned spire finial + brocade ribbons
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.006f, 0f), Vector3.zero, new Vector3(0.244f, 0.070f, 0.244f), darkTrim);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.038f, 0f), Vector3.zero, new Vector3(0.123f, 0.022f, 0.123f), gold);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.028f, 0f), Vector3.zero, new Vector3(0.126f, 0.022f, 0.126f), gold);

                    for (int p = -2; p <= 2; p++)
                    {
                        float yaw = p * 27f;
                        Quaternion q = Quaternion.Euler(0f, yaw, 0f);
                        float peakH = p == 0 ? 0.108f : (Mathf.Abs(p) == 1 ? 0.095f : 0.080f);
                        Vector3 petalPos = q * new Vector3(0f, 0.056f, 0.118f);
                        AddPart(_socketPartsScratch, GetBoxMesh(), petalPos, new Vector3(-20f, yaw, 0f), new Vector3(0.078f, peakH, 0.016f), slateCrown);
                        AddPart(_socketPartsScratch, GetBoxMesh(), petalPos + q * new Vector3(0f, peakH * 0.44f, 0.004f), new Vector3(-20f, yaw, 0f), new Vector3(0.080f, 0.012f, 0.018f), gold);
                    }

                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.058f, 0.134f), Vector3.zero, new Vector3(0.038f, 0.038f, 0.014f), gold);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.048f, 0f), Vector3.zero, new Vector3(0.050f, 0.036f, 0.050f), gold);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, 0.106f, 0f), Vector3.zero, new Vector3(0.042f, 0.100f, 0.042f), gold);
                    for (int s = -1; s <= 1; s += 2)
                    {
                        AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(s * 0.124f, -0.098f, -0.025f), new Vector3(0f, 0f, s * 3f), new Vector3(0.024f, 0.195f, 0.007f), scarlet);
                        AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(s * 0.129f, -0.195f, -0.025f), Vector3.zero, new Vector3(0.028f, 0.014f, 0.009f), gold);
                    }
                    break;

                case "khan_cham_tay":
                    // Pleated deep-indigo Tày Khăn chàm headscarf seated level across crown/brow (<= 4 deg gentle tilt) + pale-indigo selvedge fold + silver Trâm bạc hairpin
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, -0.024f, 0.004f), new Vector3(3.5f, 0f, 1.5f), new Vector3(0.264f, 0.128f, 0.270f), indigo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.044f, 0.010f), new Vector3(4f, 0f, -2f), new Vector3(0.126f, 0.056f, 0.130f), indigo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0.002f, -0.026f, 0.012f), new Vector3(2f, 8f, 3f), new Vector3(0.124f, 0.046f, 0.128f), indigoLight);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, -0.064f, -0.122f), Vector3.zero, new Vector3(0.076f, 0.054f, 0.054f), indigo);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.084f, -0.036f, -0.090f), new Vector3(8f, -18f, 68f), new Vector3(0.009f, 0.132f, 0.009f), silver);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0.140f, -0.012f, -0.072f), Vector3.zero, new Vector3(0.020f, 0.020f, 0.020f), silver);
                    break;

                case "conical_non_la":
                    // Double-sided open palm-leaf Nón lá cone (tilted -7 deg back to frame face & catchlights!)
                    // + 10 concentric split-bamboo hoop rings (vòng khung tre) + 12 nan tre ribs + silk chin-ribbon!
                    Matrix4x4 coneTiltMat = Matrix4x4.Rotate(Quaternion.Euler(-7f, 0f, 0f));
                    AddPart(_socketPartsScratch, GetOpenConeShellMesh(), new Vector3(0f, 0.052f, 0f), Vector3.zero, new Vector3(0.58f, 0.190f, 0.58f), thatch, coneTiltMat);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, 0.142f, 0f), Vector3.zero, new Vector3(0.064f, 0.036f, 0.064f), smokedBamboo, coneTiltMat);
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0f, 0.125f, 0f), Vector3.zero, new Vector3(0.034f, 0.038f, 0.034f), scarlet, coneTiltMat);

                    // Double rattan brim binding (cạp nón) + 9 finely graduated concentric bamboo hoop rings (vòng nón)
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0f, -0.043f, 0f), Vector3.zero, new Vector3(0.292f, 0.240f, 0.292f), smokedBamboo, coneTiltMat);
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0f, -0.040f, 0f), Vector3.zero, new Vector3(0.284f, 0.180f, 0.284f), bamboo, coneTiltMat);
                    for (int h = 1; h <= 9; h++)
                    {
                        float frac = h / 10.0f;
                        float hoopY = Mathf.Lerp(-0.043f, 0.147f, frac);
                        float hoopR = Mathf.Lerp(0.286f, 0.012f, frac);
                        Color hoopCol = (h % 2 == 0) ? bamboo : smokedBamboo;
                        // Crisp concentric bamboo hoop lining the open palm-leaf underside
                        AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0f, hoopY - 0.003f, 0f), Vector3.zero, new Vector3(hoopR * 0.985f, 0.145f, hoopR * 0.985f), hoopCol, coneTiltMat);
                        // Subtle stitched bamboo palm-course ring on outer sunlit slope every second hoop
                        if (h % 2 == 0)
                        {
                            Color stitchRingCol = Color.Lerp(thatch, smokedBamboo, 0.42f);
                            AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0f, hoopY + 0.0015f, 0f), Vector3.zero, new Vector3(hoopR * 1.006f, 0.085f, hoopR * 1.006f), stitchRingCol, coneTiltMat);
                        }
                    }

                    // 12 slender radiating split-bamboo ribs (nan tre) along underside cone slope
                    for (int r = 0; r < 12; r++)
                    {
                        float angDeg = r * 30f;
                        Quaternion q = Quaternion.Euler(0f, angDeg, 0f);
                        Vector3 ribMid = q * new Vector3(0f, 0.049f, 0.142f);
                        AddPart(_socketPartsScratch, GetCylinderMesh(), ribMid, new Vector3(-56.5f, angDeg, 0f), new Vector3(0.0046f, 0.334f, 0.0046f), smokedBamboo, coneTiltMat);
                    }

                    // Soft crimson silk chin-ribbon (quai nón lụa) with twin side silk bow-rosettes & chin tie
                    for (int s = -1; s <= 1; s += 2)
                    {
                        AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(s * 0.118f, -0.042f, 0.012f), Vector3.zero, new Vector3(0.018f, 0.014f, 0.018f), scarlet, coneTiltMat);
                        AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(s * 0.084f, -0.124f, 0.028f), new Vector3(14f, 0f, s * -22f), new Vector3(0.006f, 0.172f, 0.004f), scarlet);
                    }
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, -0.208f, 0.052f), Vector3.zero, new Vector3(0.024f, 0.016f, 0.018f), scarlet);
                    break;

                case "engineer_helmet":
                    Color safetyYellow = hatTint.maxColorComponent > 0.25f ? hatTint : new Color(0.95f, 0.75f, 0.16f);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.004f, -0.004f), Vector3.zero, new Vector3(0.260f, 0.150f, 0.276f), safetyYellow);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.024f, 0f), Vector3.zero, new Vector3(0.130f, 0.022f, 0.138f), safetyYellow);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, -0.028f, 0.136f), new Vector3(10f, 0f, 0f), new Vector3(0.185f, 0.015f, 0.080f), safetyYellow);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.074f, -0.004f), Vector3.zero, new Vector3(0.034f, 0.028f, 0.232f), safetyYellow);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.026f, 0.134f), Vector3.zero, new Vector3(0.030f, 0.030f, 0.012f), scarlet);
                    break;

                case "skipper_visored_cap":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.014f, 0f), Vector3.zero, new Vector3(0.240f, 0.038f, 0.246f), darkTrim);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.020f, -0.006f), new Vector3(-7f, 0f, 0f), new Vector3(0.264f, 0.050f, 0.272f), cream);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, -0.026f, 0.134f), new Vector3(14f, 0f, 0f), new Vector3(0.182f, 0.012f, 0.084f), darkTrim);
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, -0.022f, 0.014f), new Vector3(84f, 0f, 0f), new Vector3(0.122f, 0.124f, 0.045f), gold);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.018f, 0.134f), Vector3.zero, new Vector3(0.030f, 0.030f, 0.014f), gold);
                    break;

                default: // sun_hat / canvas_sun_hat / artist_beret
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.020f, 0f), Vector3.zero, new Vector3(0.46f, 0.015f, 0.46f), thatch);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.026f, 0f), Vector3.zero, new Vector3(0.244f, 0.084f, 0.244f), hatTint);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.066f, 0f), Vector3.zero, new Vector3(0.238f, 0.032f, 0.238f), hatTint);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.006f, 0f), Vector3.zero, new Vector3(0.125f, 0.024f, 0.125f), scarlet);
                    break;
            }

            BakeCombinedSocketMesh(root, procName, _socketPartsScratch);
        }

        // =====================================================================
        // Cultural Attire Ornaments, Silver Jewelry & Brocade Panels
        // =====================================================================

        private void BuildProceduralAttireOrnament(Transform socket, string nodeName, string attireStyle)
        {
            Transform root = CreateSocketGroup(socket, nodeName);
            _socketPartsScratch.Clear();
            Color silver = new Color(0.84f, 0.87f, 0.92f);
            Color silverGleam = new Color(0.99f, 0.995f, 1.00f);
            Color brass = new Color(0.86f, 0.68f, 0.28f);
            Color crimson = new Color(0.79f, 0.16f, 0.16f);
            Color cream = new Color(0.95f, 0.91f, 0.82f);
            Color gold = new Color(0.88f, 0.67f, 0.24f);
            Color darkIndigo = new Color(0.12f, 0.15f, 0.22f);

            switch (attireStyle)
            {
                case "tay_cham_indigo_tunic":
                case "shan_tea_harvester_tunic":
                    // Gleaming forged-silver Vòng cổ / Kiềng bạc neck torque + khánh bạc pendant + indigo-selvedge frog loops & 5 brass toggles + Xà tích hip chain
                    Color selvedgeBlue = new Color(0.58f, 0.69f, 0.84f);
                    AddPart(_socketPartsScratch, GetNeckTorqueTorusMesh(), new Vector3(0f, 0.244f, 0.016f), new Vector3(16f, 0f, 0f), new Vector3(0.084f, 0.082f, 0.086f), silver);
                    // Sunlit Kazuo Oga silver catchlight gleam riding along the upper-front collarbone curve!
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, 0.248f, 0.021f), new Vector3(-74f, 180f, 0f), new Vector3(0.084f, 0.084f, 0.036f), silverGleam);
                    for (int s = -1; s <= 1; s += 2)
                    {
                        AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(s * 0.025f, 0.232f, 0.092f), Vector3.zero, new Vector3(0.016f, 0.016f, 0.016f), silverGleam);
                    }
                    // Engraved silver crescent/lotus pendant (khánh bạc) & 3 tiny silver chime drops on upper indigo collar
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.214f, 0.104f), new Vector3(-6f, 0f, 45f), new Vector3(0.024f, 0.024f, 0.008f), silver);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.214f, 0.108f), Vector3.zero, new Vector3(0.011f, 0.011f, 0.008f), silverGleam);
                    for (int d = -1; d <= 1; d++)
                    {
                        AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(d * 0.011f, 0.194f - Mathf.Abs(d) * 0.002f, 0.106f), Vector3.zero, new Vector3(0.006f, 0.010f, 0.006f), silverGleam);
                    }

                    Vector3[] tayTogglePts =
                    {
                        new Vector3(0.016f, 0.246f, 0.074f),
                        new Vector3(0.052f, 0.212f, 0.106f),
                        new Vector3(0.090f, 0.170f, 0.111f),
                        new Vector3(0.122f, 0.120f, 0.106f),
                        new Vector3(0.137f, 0.064f, 0.091f)
                    };
                    for (int b = 0; b < tayTogglePts.Length; b++)
                    {
                        Vector3 tp = tayTogglePts[b];
                        // Woven indigo-selvedge cloth frog loop (khuyết áo năm thân) + gleaming spherical brass button toggle (cúc đồng)
                        AddPart(_socketPartsScratch, GetCylinderMesh(), tp + new Vector3(-0.006f, 0.001f, -0.001f), new Vector3(0f, 18f - b * 12f, 84f), new Vector3(0.0045f, 0.024f, 0.0045f), selvedgeBlue);
                        AddPart(_socketPartsScratch, GetSphereMesh(), tp + new Vector3(0.002f, 0f, 0.003f), Vector3.zero, new Vector3(0.0135f, 0.0135f, 0.0115f), brass);
                    }
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.142f, -0.078f, 0.032f), new Vector3(0f, 0f, -10f), new Vector3(0.008f, 0.175f, 0.008f), silver);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0.136f, -0.018f, 0.034f), Vector3.zero, new Vector3(0.014f, 0.014f, 0.014f), silverGleam);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0.156f, -0.168f, 0.036f), Vector3.zero, new Vector3(0.020f, 0.036f, 0.014f), silverGleam);
                    break;

                case "dao_do_ceremonial_tunic":
                    // Triple graduated gleaming silver Vòng cổ bạc neck torques + engraved Khánh bạc plaque + 14 crimson wool pom-poms & 7 nẹp bạc clasps
                    for (int tq = 0; tq < 3; tq++)
                    {
                        float tqR = 0.080f + tq * 0.008f;
                        float tqY = 0.248f - tq * 0.013f;
                        float tqPitch = 16f + tq * 5f;
                        AddPart(_socketPartsScratch, GetNeckTorqueTorusMesh(), new Vector3(0f, tqY, 0.016f), new Vector3(tqPitch, 0f, 0f), new Vector3(tqR, 0.068f, tqR + 0.004f), silver);
                        AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, tqY + 0.003f, 0.020f), new Vector3(-90f + tqPitch, 180f, 0f), new Vector3(tqR, tqR + 0.004f, 0.030f), silverGleam);
                    }
                    // Engraved silver Khánh bạc chest plaque & bead drops nested between the crimson lapels
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.224f, 0.114f), new Vector3(-6f, 0f, 0f), new Vector3(0.052f, 0.026f, 0.009f), silver);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.224f, 0.118f), new Vector3(-6f, 0f, 45f), new Vector3(0.018f, 0.018f, 0.006f), silverGleam);

                    for (int s = -1; s <= 1; s += 2)
                    {
                        AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(s * 0.056f, 0.115f, 0.106f), new Vector3(-4f, 0f, s * -6f), new Vector3(0.038f, 0.235f, 0.012f), cream);
                        AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(s * 0.056f, 0.115f, 0.111f), new Vector3(-4f, 0f, s * -6f), new Vector3(0.016f, 0.230f, 0.006f), crimson);
                        for (int p = 0; p < 7; p++)
                        {
                            float py = 0.228f - p * 0.036f;
                            AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(s * 0.084f, py, 0.112f), Vector3.zero, new Vector3(0.025f, 0.025f, 0.024f), crimson);
                            if (p < 6)
                            {
                                AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(s * 0.084f, py - 0.018f, 0.112f), Vector3.zero, new Vector3(0.010f, 0.010f, 0.010f), silverGleam);
                            }
                        }
                    }
                    for (int c = 0; c < 7; c++)
                    {
                        float cy = 0.200f - c * 0.030f;
                        AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, cy, 0.112f), Vector3.zero, new Vector3(0.046f, 0.020f, 0.010f), (c % 2 == 0) ? silverGleam : silver);
                    }
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.145f, -0.108f), Vector3.zero, new Vector3(0.135f, 0.135f, 0.010f), cream);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.145f, -0.113f), new Vector3(0f, 0f, 45f), new Vector3(0.082f, 0.082f, 0.006f), crimson);
                    break;

                case "dao_shaman_ritual_robe":
                    // Sacred Thầy Tào silver Vòng cổ torque + tapestry panels + Yin-Yang medallion + 4 brocade streamers
                    AddPart(_socketPartsScratch, GetNeckTorqueTorusMesh(), new Vector3(0f, 0.246f, 0.016f), new Vector3(16f, 0f, 0f), new Vector3(0.085f, 0.080f, 0.088f), silver);
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, 0.250f, 0.020f), new Vector3(-74f, 180f, 0f), new Vector3(0.085f, 0.088f, 0.034f), silverGleam);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.105f, 0.106f), Vector3.zero, new Vector3(0.245f, 0.255f, 0.010f), gold);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.105f, 0.111f), Vector3.zero, new Vector3(0.215f, 0.225f, 0.006f), darkIndigo);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.135f, 0.116f), new Vector3(90f, 0f, 0f), new Vector3(0.095f, 0.006f, 0.115f), crimson);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.135f, 0.120f), Vector3.zero, new Vector3(0.044f, 0.044f, 0.010f), cream);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.105f, -0.106f), Vector3.zero, new Vector3(0.265f, 0.275f, 0.010f), gold);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.105f, -0.111f), Vector3.zero, new Vector3(0.230f, 0.240f, 0.006f), darkIndigo);
                    for (int st = 0; st < 4; st++)
                    {
                        float sx = (st - 1.5f) * 0.056f;
                        Color stCol = (st % 2 == 0) ? gold : crimson;
                        AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(sx, -0.135f, 0.110f), Vector3.zero, new Vector3(0.034f, 0.235f, 0.007f), stCol);
                    }
                    break;

                case "evn_inspector_vest":
                case "skipper_life_vest":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.115f, 0f), Vector3.zero, new Vector3(0.325f, 0.215f, 0.232f), SecondaryClothColor);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.065f, 0f), Vector3.zero, new Vector3(0.334f, 0.026f, 0.238f), cream);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.135f, 0f), Vector3.zero, new Vector3(0.336f, 0.024f, 0.240f), AccentClothColor);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(-0.078f, 0.175f, 0.112f), Vector3.zero, new Vector3(0.036f, 0.058f, 0.024f), darkIndigo);
                    break;

                case "barista_linen_apron":
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.055f, 0.108f), Vector3.zero, new Vector3(0.215f, 0.275f, 0.012f), SecondaryClothColor);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.228f, 0.025f), new Vector3(24f, 0f, 0f), new Vector3(0.076f, 0.018f, 0.088f), SecondaryClothColor);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, -0.015f, 0.116f), Vector3.zero, new Vector3(0.135f, 0.075f, 0.008f), AccentClothColor);
                    break;

                case "school_scarf_uniform":
                case "plein_air_smock":
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, 0.205f, 0.096f), new Vector3(180f, 0f, 0f), new Vector3(0.125f, 0.115f, 0.075f), crimson);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.225f, 0.098f), Vector3.zero, new Vector3(0.026f, 0.022f, 0.022f), crimson);
                    break;

                case "hv_grid_coveralls":
                case "river_fisher_shirt":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.005f, 0f), Vector3.zero, new Vector3(0.295f, 0.032f, 0.215f), darkIndigo);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.145f, -0.015f, 0.038f), Vector3.zero, new Vector3(0.068f, 0.082f, 0.048f), AccentClothColor);
                    break;
            }

            BakeCombinedSocketMesh(root, nodeName, _socketPartsScratch);
        }

        // =====================================================================
        // Multi-Part Bilateral Cultural & Craft Props Atelier
        // =====================================================================

        private void EnsureProceduralRightHandProp(Transform socket, string propType)
        {
            string procName = $"ProcPropR_{propType}";
            if (FindDirectChild(socket, procName) != null)
            {
                return;
            }

            Transform root = CreateSocketGroup(socket, procName);
            _socketPartsScratch.Clear();
            Color wood = new Color(0.42f, 0.28f, 0.18f);
            Color darkIronwood = new Color(0.26f, 0.17f, 0.11f);
            Color bamboo = new Color(0.80f, 0.66f, 0.40f);
            Color smokedRattan = new Color(0.45f, 0.31f, 0.18f);
            Color gourd = new Color(0.85f, 0.58f, 0.22f);
            Color soundboard = new Color(0.92f, 0.82f, 0.64f);
            Color cream = new Color(0.95f, 0.92f, 0.85f);
            Color silver = new Color(0.84f, 0.86f, 0.90f);
            Color brass = new Color(0.86f, 0.68f, 0.28f);
            Color crimson = new Color(0.80f, 0.18f, 0.18f);
            Color indigo = new Color(0.20f, 0.30f, 0.47f);
            Color leafGreen = new Color(0.44f, 0.68f, 0.30f);
            Color silverBud = new Color(0.86f, 0.91f, 0.78f);
            Color steel = new Color(0.28f, 0.32f, 0.37f);
            Color brightSteel = new Color(0.56f, 0.61f, 0.66f);

            switch (propType)
            {
                case "dan_tinh_lute":
                    // Tày 3-string bottle-gourd Đàn Tính: gourd resonator (with dorsal stem & carved flower sound-holes)
                    // + paulownia soundboard + sun-rosette sound-holes + bridge + long ironwood neck + 3 lateral tuning pegs + lush crimson/gold silk tassel!
                    Color acousticCavity = new Color(0.11f, 0.07f, 0.05f);
                    AddPart(_socketPartsScratch, GetGourdBodyMesh(), new Vector3(0.01f, -0.035f, 0.045f), new Vector3(90f, 0f, 0f), new Vector3(0.155f, 0.135f, 0.155f), gourd);
                    // Natural dried bottle-gourd stem button (cuống bầu) & dorsal flower sound-hole rosette on gourd back
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.01f, -0.035f, -0.024f), new Vector3(90f, 0f, 0f), new Vector3(0.022f, 0.018f, 0.022f), smokedRattan);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.01f, -0.010f, -0.019f), new Vector3(90f, 0f, 0f), new Vector3(0.028f, 0.006f, 0.028f), acousticCavity);
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0.01f, -0.010f, -0.021f), new Vector3(90f, 0f, 0f), new Vector3(0.018f, 0.180f, 0.018f), brass);

                    // Paulownia soundboard (mặt đàn ngô đồng) + dark-ironwood purfling rim + carved 8-petal sun-rosette & twin lower sound-holes!
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.01f, -0.035f, 0.104f), new Vector3(90f, 0f, 0f), new Vector3(0.132f, 0.008f, 0.132f), soundboard);
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0.01f, -0.035f, 0.108f), new Vector3(90f, 0f, 0f), new Vector3(0.065f, 0.160f, 0.065f), darkIronwood);
                    // Central soundhole cavity + brass rosette ring + 6 flower-petal acoustic vents
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.01f, -0.010f, 0.108f), new Vector3(90f, 0f, 0f), new Vector3(0.028f, 0.005f, 0.028f), acousticCavity);
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(0.01f, -0.010f, 0.110f), new Vector3(90f, 0f, 0f), new Vector3(0.016f, 0.220f, 0.016f), brass);
                    for (int sh = 0; sh < 6; sh++)
                    {
                        float sa = sh * Mathf.PI / 3f;
                        Vector3 petalHole = new Vector3(0.01f + Mathf.Cos(sa) * 0.024f, -0.010f + Mathf.Sin(sa) * 0.024f, 0.1085f);
                        AddPart(_socketPartsScratch, GetCylinderMesh(), petalHole, new Vector3(90f, 0f, 0f), new Vector3(0.0075f, 0.005f, 0.0075f), acousticCavity);
                    }
                    // Twin lower sound-holes flanking the bridge + tailpiece pin + crimson silk neck-heel binding
                    for (int ls = -1; ls <= 1; ls += 2)
                    {
                        AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.01f + ls * 0.031f, -0.048f, 0.1085f), new Vector3(90f, 0f, 0f), new Vector3(0.013f, 0.005f, 0.013f), acousticCavity);
                    }
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.01f, -0.058f, 0.112f), Vector3.zero, new Vector3(0.046f, 0.010f, 0.014f), darkIronwood);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0.050f, -0.088f, 0.098f), Vector3.zero, new Vector3(0.014f, 0.014f, 0.014f), brass);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(-0.026f, 0.012f, 0.068f), new Vector3(0f, 0f, 38f), new Vector3(0.014f, 0.020f, 0.014f), crimson);

                    // Slender ironwood neck + carved pegbox slot + bone nut (lược đàn) + dragon/phoenix scroll finial
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.175f, 0.195f, 0.068f), new Vector3(0f, 0f, 38f), new Vector3(0.020f, 0.64f, 0.020f), darkIronwood);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(-0.342f, 0.408f, 0.068f), new Vector3(0f, 0f, 38f), new Vector3(0.026f, 0.115f, 0.024f), wood);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(-0.305f, 0.362f, 0.082f), new Vector3(0f, 0f, 38f), new Vector3(0.024f, 0.007f, 0.012f), cream);
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(-0.382f, 0.458f, 0.082f), new Vector3(0f, 90f, 38f), new Vector3(0.030f, 0.034f, 0.024f), darkIronwood);

                    // 3 Lateral Turned Tuning Pegs (3 trục lên dây: 2 on upper cheek, 1 on lower cheek) with brass ferrules & carved paddle knobs!
                    Vector3 neckAxis = new Vector3(-0.6157f, 0.7880f, 0f);
                    Vector3 pegLatAxis = new Vector3(0.7880f, 0.6157f, 0f);
                    Vector3 pegBoxBase = new Vector3(-0.318f, 0.378f, 0.068f);
                    for (int p = 0; p < 3; p++)
                    {
                        float side = (p == 1) ? -1f : 1f;
                        Vector3 anchor = pegBoxBase + neckAxis * (p * 0.030f);
                        Vector3 shaftCenter = anchor + pegLatAxis * (side * 0.026f);
                        Vector3 collarCenter = anchor + pegLatAxis * (side * 0.014f);
                        Vector3 knobCenter = anchor + pegLatAxis * (side * 0.052f);
                        AddPart(_socketPartsScratch, GetCylinderMesh(), shaftCenter, new Vector3(0f, 0f, 128f), new Vector3(0.0085f, 0.056f, 0.0085f), darkIronwood);
                        AddPart(_socketPartsScratch, GetCylinderMesh(), collarCenter, new Vector3(0f, 0f, 128f), new Vector3(0.0125f, 0.008f, 0.0125f), brass);
                        AddPart(_socketPartsScratch, GetSphereMesh(), knobCenter, new Vector3(0f, 0f, 38f), new Vector3(0.018f, 0.026f, 0.011f), p == 1 ? cream : gourd);
                    }

                    // 3 taut silk strings (dây tơ tằm) spanning from tailpiece over bridge to pegbox
                    for (int s = -1; s <= 1; s++)
                    {
                        AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.165f + s * 0.0065f, 0.178f, 0.108f), new Vector3(4f, 0f, 38f), new Vector3(0.0028f, 0.59f, 0.0028f), cream);
                    }

                    // Lush Multi-Tier Crimson & Gold Hát Then Silk Tassel hanging plumb from scroll!
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.394f, 0.442f, 0.092f), Vector3.zero, new Vector3(0.004f, 0.032f, 0.004f), brass);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(-0.394f, 0.422f, 0.092f), Vector3.zero, new Vector3(0.020f, 0.018f, 0.020f), crimson);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.394f, 0.406f, 0.092f), Vector3.zero, new Vector3(0.022f, 0.012f, 0.022f), brass);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(-0.394f, 0.376f, 0.092f), Vector3.zero, new Vector3(0.030f, 0.056f, 0.030f), crimson);
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(-0.394f, 0.354f, 0.092f), Vector3.zero, new Vector3(0.014f, 0.220f, 0.014f), brass);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(-0.394f, 0.318f, 0.092f), Vector3.zero, new Vector3(0.038f, 0.088f, 0.038f), crimson);
                    // Tortoiseshell/bamboo plectrum gripped at palm (0,0,0)
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), Vector3.zero, new Vector3(90f, 0f, 0f), new Vector3(0.014f, 0.034f, 0.006f), bamboo);
                    break;

                case "shan_tea_gui_basket":
                    // Woven bamboo plucking tray & freshly plucked 1-tôm-2-lá Shan Tuyết green tea shoots (main Gùi mounts on BackPackSocket)
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.008f, 0.065f), Vector3.zero, new Vector3(0.19f, 0.024f, 0.19f), bamboo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.006f, 0.065f), Vector3.zero, new Vector3(0.095f, 0.018f, 0.095f), smokedRattan);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.018f, 0.065f), Vector3.zero, new Vector3(0.145f, 0.042f, 0.145f), leafGreen);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(-0.025f, 0.044f, 0.068f), new Vector3(0f, 0f, 18f), new Vector3(0.024f, 0.055f, 0.014f), silverBud);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0.022f, 0.046f, 0.062f), new Vector3(0f, 0f, -16f), new Vector3(0.024f, 0.058f, 0.014f), silverBud);
                    break;

                case "bamboo_flute_sao":
                    // Transverse bamboo Sáo Trúc passing cleanly through palm (0,0,0) + crimson bindings + finger holes + swaying silk tassel
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.115f, 0.004f, 0.015f), new Vector3(0f, 0f, 90f), new Vector3(0.022f, 0.42f, 0.022f), bamboo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0.075f, 0.004f, 0.015f), new Vector3(0f, 0f, 90f), new Vector3(0.012f, 0.016f, 0.012f), crimson);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(-0.305f, 0.004f, 0.015f), new Vector3(0f, 0f, 90f), new Vector3(0.012f, 0.016f, 0.012f), crimson);
                    for (int h = 0; h < 5; h++)
                    {
                        AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(-0.02f - h * 0.042f, 0.015f, 0.015f), Vector3.zero, new Vector3(0.007f, 0.004f, 0.007f), darkIronwood);
                    }
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(-0.312f, -0.014f, 0.015f), Vector3.zero, new Vector3(0.014f, 0.014f, 0.014f), brass);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(-0.312f, -0.058f, 0.015f), Vector3.zero, new Vector3(0.028f, 0.082f, 0.028f), crimson);
                    break;

                case "phin_coffee_tray":
                    // Turned hardwood La Cà Quán tray + cà phê sữa glass + multi-part silver Phin drip filter + celadon tea cup & brass spoon
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.016f, 0.072f), Vector3.zero, new Vector3(0.245f, 0.016f, 0.245f), wood);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.026f, 0.072f), Vector3.zero, new Vector3(0.122f, 0.016f, 0.122f), darkIronwood);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.036f, 0.034f, 0.086f), Vector3.zero, new Vector3(0.044f, 0.020f, 0.044f), cream);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.036f, 0.058f, 0.086f), Vector3.zero, new Vector3(0.048f, 0.034f, 0.048f), darkIronwood);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.036f, 0.078f, 0.086f), Vector3.zero, new Vector3(0.068f, 0.006f, 0.068f), silver);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.036f, 0.100f, 0.086f), Vector3.zero, new Vector3(0.052f, 0.040f, 0.052f), silver);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.036f, 0.122f, 0.086f), Vector3.zero, new Vector3(0.056f, 0.007f, 0.056f), silver);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(-0.036f, 0.130f, 0.086f), Vector3.zero, new Vector3(0.012f, 0.012f, 0.012f), silver);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.044f, 0.028f, 0.054f), Vector3.zero, new Vector3(0.068f, 0.007f, 0.068f), cream);
                    AddPart(_socketPartsScratch, GetFlaredBasketMesh(), new Vector3(0.044f, 0.050f, 0.054f), Vector3.zero, new Vector3(0.052f, 0.042f, 0.052f), new Color(0.80f, 0.88f, 0.82f));
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.008f, 0.027f, 0.118f), new Vector3(0f, 22f, 0f), new Vector3(0.010f, 0.004f, 0.078f), brass);
                    break;

                case "dam_clipboard_gauge":
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.01f, 0.008f, 0.065f), new Vector3(-12f, 0f, 0f), new Vector3(0.165f, 0.012f, 0.225f), wood);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.01f, 0.016f, 0.065f), new Vector3(-12f, 0f, 0f), new Vector3(0.142f, 0.005f, 0.192f), cream);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.01f, 0.036f, 0.155f), new Vector3(-12f, 0f, 0f), new Vector3(0.062f, 0.014f, 0.024f), silver);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.058f, 0.036f, 0.145f), new Vector3(-12f, 0f, 0f), new Vector3(0.044f, 0.016f, 0.044f), brass);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.058f, 0.045f, 0.147f), new Vector3(-12f, 0f, 0f), new Vector3(0.034f, 0.004f, 0.034f), cream);
                    break;

                case "woven_brocade_basket":
                    // Handle crest sits right at (0,0,0) palm grip; flared bamboo basket & 3 rolled brocade bolts hang cleanly below
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0f, -0.095f, 0.01f), new Vector3(0f, 90f, 0f), new Vector3(0.088f, 0.105f, 0.088f), smokedRattan);
                    AddPart(_socketPartsScratch, GetFlaredBasketMesh(), new Vector3(0f, -0.155f, 0.01f), Vector3.zero, new Vector3(0.205f, 0.125f, 0.205f), bamboo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.095f, 0.01f), Vector3.zero, new Vector3(0.102f, 0.018f, 0.102f), smokedRattan);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.026f, -0.085f, 0.025f), new Vector3(0f, 18f, 74f), new Vector3(0.046f, 0.185f, 0.046f), crimson);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.028f, -0.088f, -0.005f), new Vector3(0f, -15f, -72f), new Vector3(0.046f, 0.180f, 0.046f), indigo);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.092f, 0.008f), new Vector3(78f, 0f, 0f), new Vector3(0.042f, 0.165f, 0.042f), cream);
                    break;

                case "hv_insulated_meter":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0f, 0.055f), new Vector3(86f, 0f, 0f), new Vector3(0.018f, 0.18f, 0.018f), crimson);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.004f, 0.085f), new Vector3(86f, 0f, 0f), new Vector3(0.018f, 0.020f, 0.018f), steel);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, 0.008f, 0.162f), new Vector3(86f, 0f, 0f), new Vector3(0.009f, 0.055f, 0.009f), silver);
                    break;

                case "bamboo_fish_trap":
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.022f, 0.01f), new Vector3(0f, 90f, 0f), new Vector3(0.032f, 0.032f, 0.032f), smokedRattan);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0.01f, -0.085f, 0.06f), new Vector3(76f, 0f, 0f), new Vector3(0.155f, 0.36f, 0.155f), bamboo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0.01f, -0.042f, -0.105f), new Vector3(76f, 0f, 0f), new Vector3(0.078f, 0.018f, 0.078f), smokedRattan);
                    break;

                case "coiled_mooring_rope":
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.055f, 0.02f), new Vector3(90f, 0f, 0f), new Vector3(0.095f, 0.095f, 0.095f), bamboo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0.014f, -0.058f, 0.02f), new Vector3(90f, 8f, 0f), new Vector3(0.092f, 0.092f, 0.092f), thatchColor(bamboo));
                    break;

                case "plein_air_sketchbook":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.005f, 0.055f), new Vector3(80f, 0f, 0f), new Vector3(0.012f, 0.21f, 0.012f), wood);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.022f, 0.150f), new Vector3(80f, 0f, 0f), new Vector3(0.013f, 0.028f, 0.013f), silver);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, 0.028f, 0.180f), new Vector3(80f, 0f, 0f), new Vector3(0.018f, 0.038f, 0.018f), crimson);
                    break;

                case "school_satchel_pinwheel":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.075f, 0.055f), new Vector3(52f, 0f, 0f), new Vector3(0.011f, 0.28f, 0.011f), bamboo);
                    for (int v = 0; v < 4; v++)
                    {
                        Color vaneCol = (v % 2 == 0) ? crimson : gourd;
                        AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.175f, 0.165f), new Vector3(0f, 0f, v * 45f), new Vector3(0.145f, 0.028f, 0.010f), vaneCol);
                    }
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.175f, 0.172f), Vector3.zero, new Vector3(0.022f, 0.022f, 0.018f), cream);
                    break;

                case "bamboo_wine_ladle":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.01f, 0.16f), new Vector3(84f, 0f, 0f), new Vector3(0.016f, 0.48f, 0.016f), bamboo);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.005f, 0.11f), new Vector3(84f, 0f, 0f), new Vector3(0.012f, 0.016f, 0.012f), smokedRattan);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.052f, 0.39f), Vector3.zero, new Vector3(0.072f, 0.085f, 0.072f), bamboo);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.014f, 0.39f), Vector3.zero, new Vector3(0.062f, 0.008f, 0.062f), gourd);
                    break;

                case "dao_drum_beater_bell":
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0f, 0.01f), new Vector3(86f, 0f, 0f), new Vector3(0.024f, 0.085f, 0.024f), crimson);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.008f, 0.13f), new Vector3(86f, 0f, 0f), new Vector3(0.018f, 0.30f, 0.018f), darkIronwood);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.018f, 0.285f), Vector3.zero, new Vector3(0.048f, 0.048f, 0.056f), crimson);
                    break;

                case "loom_shuttle_beater":
                    // Polished boat-shaped hardwood brocade shuttle (con thoi thổ cẩm) + brass nose tips + recessed chamber + wound Tày indigo thread bobbin + weft thread!
                    Color deepIndigoYarn = new Color(0.11f, 0.19f, 0.36f);
                    Color brightIndigoYarn = new Color(0.22f, 0.36f, 0.60f);
                    AddPart(_socketPartsScratch, GetBoatShuttleMesh(), new Vector3(0f, 0f, 0.025f), new Vector3(0f, 90f, 0f), new Vector3(0.24f, 0.038f, 0.056f), wood);
                    // Gleaming brass conical nose caps on bow & stern of the boat shuttle
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(-0.116f, 0f, 0.025f), new Vector3(0f, 0f, 90f), new Vector3(0.016f, 0.026f, 0.016f), brass);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3( 0.116f, 0f, 0.025f), new Vector3(0f, 0f, -90f), new Vector3(0.016f, 0.026f, 0.016f), brass);
                    // Recessed dark-ironwood bobbin chamber + steel spindle pin + bamboo bobbin end-flanges
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.010f, 0.025f), Vector3.zero, new Vector3(0.124f, 0.016f, 0.030f), new Color(0.12f, 0.08f, 0.05f));
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.013f, 0.025f), new Vector3(0f, 0f, 90f), new Vector3(0.005f, 0.118f, 0.005f), silver);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.044f, 0.013f, 0.025f), new Vector3(0f, 0f, 90f), new Vector3(0.024f, 0.006f, 0.024f), bamboo);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3( 0.044f, 0.013f, 0.025f), new Vector3(0f, 0f, 90f), new Vector3(0.024f, 0.006f, 0.024f), bamboo);
                    // Plump multi-band wound Tày indigo thread bobbin (suốt chỉ chàm) seated inside the boat shuttle!
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.013f, 0.025f), new Vector3(0f, 0f, 90f), new Vector3(0.021f, 0.084f, 0.021f), deepIndigoYarn);
                    for (int wr = -1; wr <= 1; wr++)
                    {
                        AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(wr * 0.022f, 0.013f, 0.025f), new Vector3(0f, 0f, 90f), new Vector3(0.0115f, 0.018f, 0.0115f), (wr == 0) ? brightIndigoYarn : indigo);
                    }
                    // Brass side yarn-eyelet (mắt luồn chỉ) + trailing indigo weft thread tail
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), new Vector3(-0.018f, 0.004f, 0.053f), new Vector3(90f, 0f, 0f), new Vector3(0.006f, 0.220f, 0.006f), brass);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.062f, -0.010f, 0.062f), new Vector3(0f, 22f, 68f), new Vector3(0.0032f, 0.115f, 0.0032f), brightIndigoYarn);
                    break;

                case "forging_tongs_hammer":
                    // Ash-hafted cross-peen blacksmith hammer (búa rèn) gripped right through (0,0,0)
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.005f, 0.095f), new Vector3(86f, 0f, 0f), new Vector3(0.021f, 0.31f, 0.021f), wood);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, -0.002f, 0.232f), Vector3.zero, new Vector3(0.050f, 0.078f, 0.050f), steel);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, -0.043f, 0.232f), Vector3.zero, new Vector3(0.048f, 0.010f, 0.048f), brightSteel);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, 0.050f, 0.232f), new Vector3(0f, 45f, 0f), new Vector3(0.046f, 0.038f, 0.026f), steel);
                    break;

                case "bamboo_fishing_rod":
                {
                    // Tapered 5-section segmented bamboo culm (passing cleanly through palm grip at 0,0,0)
                    // + dark culm nodes + rattan grip wrap + brass line guides + taut silk line + crimson/cream bobber
                    Vector3[] rodPts =
                    {
                        new Vector3(0f, -0.014f, -0.16f),
                        new Vector3(0f,  0.008f,  0.14f),
                        new Vector3(0f,  0.072f,  0.48f),
                        new Vector3(0f,  0.162f,  0.84f),
                        new Vector3(0f,  0.252f,  1.18f),
                        new Vector3(0f,  0.312f,  1.50f)
                    };
                    float[] rodDiams = { 0.026f, 0.021f, 0.0165f, 0.0125f, 0.009f, 0.0065f };

                    // Butt cap & brass butt ferrule
                    AddPart(_socketPartsScratch, GetSphereMesh(), rodPts[0], Vector3.zero, new Vector3(0.029f, 0.029f, 0.029f), darkIronwood);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.012f, -0.145f), new Vector3(86f, 0f, 0f), new Vector3(0.015f, 0.012f, 0.015f), brass);

                    for (int s = 0; s < rodPts.Length - 1; s++)
                    {
                        Vector3 a = rodPts[s];
                        Vector3 b = rodPts[s + 1];
                        Vector3 seg = b - a;
                        float segLen = seg.magnitude;
                        Vector3 segEuler = Quaternion.FromToRotation(Vector3.up, seg / Mathf.Max(1e-4f, segLen)).eulerAngles;
                        float segDiam = (rodDiams[s] + rodDiams[s + 1]) * 0.5f;

                        AddPart(_socketPartsScratch, GetCylinderMesh(), (a + b) * 0.5f, segEuler, new Vector3(segDiam, segLen, segDiam), bamboo);

                        if (s >= 1)
                        {
                            // Dark natural bamboo culm node ring at each joint
                            float nodeR = rodDiams[s] * 0.72f;
                            AddPart(_socketPartsScratch, GetTorusMesh(), a, segEuler, new Vector3(nodeR, nodeR * 0.65f, nodeR), darkIronwood);
                        }
                    }

                    // Rattan grip wrap across palm (0, 0, 0) + foregrip brass winding check
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.003f, -0.035f), new Vector3(86f, 0f, 0f), new Vector3(0.031f, 0.21f, 0.031f), smokedRattan);
                    for (int g = 0; g < 6; g++)
                    {
                        float gz = -0.120f + g * 0.034f;
                        float gy = Mathf.Lerp(-0.011f, 0.002f, g / 5f);
                        AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, gy, gz), new Vector3(86f, 0f, 0f), new Vector3(0.017f, 0.012f, 0.017f), (g % 2 == 0) ? darkIronwood : smokedRattan);
                    }
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.003f, 0.072f), new Vector3(86f, 0f, 0f), new Vector3(0.0155f, 0.014f, 0.0155f), brass);

                    // Crimson silk thread whippings & brass line guides along upper culm + tip-top eye
                    for (int g = 2; g <= 4; g++)
                    {
                        Vector3 nodePt = rodPts[g];
                        Vector3 segDir = (rodPts[g + 1] - rodPts[g - 1]).normalized;
                        Vector3 segEuler = Quaternion.FromToRotation(Vector3.up, segDir).eulerAngles;
                        float whipDiam = rodDiams[g] * 1.18f;
                        float ringR = Mathf.Lerp(0.011f, 0.007f, (g - 2) / 2f);

                        AddPart(_socketPartsScratch, GetCylinderMesh(), nodePt, segEuler, new Vector3(whipDiam, 0.022f, whipDiam), crimson);
                        AddPart(_socketPartsScratch, GetCylinderMesh(), nodePt + new Vector3(0f, -0.008f, 0f), Vector3.zero, new Vector3(0.0035f, 0.012f, 0.0035f), brass);
                        AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), nodePt + new Vector3(0f, -0.015f, 0f), new Vector3(90f, 0f, 0f), new Vector3(ringR, ringR * 2.2f, ringR), brass);
                    }
                    AddPart(_socketPartsScratch, GetCylinderMesh(), rodPts[5], new Vector3(79f, 0f, 0f), new Vector3(0.0085f, 0.016f, 0.0085f), crimson);
                    AddPart(_socketPartsScratch, GetFineHoopTorusMesh(), rodPts[5] + new Vector3(0f, -0.006f, 0.005f), new Vector3(90f, 0f, 0f), new Vector3(0.0065f, 0.014f, 0.0065f), brass);

                    // Taut silk fishing line along guides and down from tip-top to crimson/cream bobber
                    Vector3 guideStart = rodPts[2] + new Vector3(0f, -0.015f, 0f);
                    Vector3 guideEnd = rodPts[5] + new Vector3(0f, -0.007f, 0.005f);
                    Vector3 guideSpan = guideEnd - guideStart;
                    Vector3 guideEuler = Quaternion.FromToRotation(Vector3.up, guideSpan.normalized).eulerAngles;
                    AddPart(_socketPartsScratch, GetCylinderMesh(), (guideStart + guideEnd) * 0.5f, guideEuler, new Vector3(0.0030f, guideSpan.magnitude, 0.0030f), cream);

                    Vector3 lineTop = rodPts[5] + new Vector3(0f, -0.007f, 0.005f);
                    Vector3 bobberCenter = new Vector3(0f, -0.210f, 1.520f);
                    Vector3 dropSpan = bobberCenter - lineTop;
                    Vector3 dropEuler = Quaternion.FromToRotation(Vector3.up, dropSpan.normalized).eulerAngles;
                    AddPart(_socketPartsScratch, GetCylinderMesh(), (lineTop + bobberCenter) * 0.5f, dropEuler, new Vector3(0.0032f, dropSpan.magnitude, 0.0032f), cream);

                    // Traditional crimson & cream two-tone river bobber + brass equator band
                    AddPart(_socketPartsScratch, GetSphereMesh(), bobberCenter + new Vector3(0f, 0.014f, 0f), Vector3.zero, new Vector3(0.025f, 0.028f, 0.025f), crimson);
                    AddPart(_socketPartsScratch, GetTorusMesh(), bobberCenter + new Vector3(0f, 0.004f, 0f), Vector3.zero, new Vector3(0.013f, 0.011f, 0.013f), brass);
                    AddPart(_socketPartsScratch, GetLatheConeMesh(), bobberCenter + new Vector3(0f, -0.015f, 0f), new Vector3(180f, 0f, 0f), new Vector3(0.024f, 0.042f, 0.024f), cream);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), bobberCenter + new Vector3(0f, -0.038f, 0f), Vector3.zero, new Vector3(0.004f, 0.014f, 0.004f), darkIronwood);
                    break;
                }

                default: // tea_roasting_paddle
                    // Seasoned wooden Shan Tuyết tea-wok stirring paddle + fragrant roasted tea leaves
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.005f, 0.145f), new Vector3(82f, 0f, 0f), new Vector3(0.019f, 0.40f, 0.019f), bamboo);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, -0.024f, 0.365f), new Vector3(-10f, 0f, 0f), new Vector3(0.105f, 0.013f, 0.165f), wood);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(-0.020f, -0.014f, 0.355f), Vector3.zero, new Vector3(0.032f, 0.014f, 0.026f), leafGreen);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0.018f, -0.014f, 0.382f), Vector3.zero, new Vector3(0.028f, 0.014f, 0.024f), silverBud);
                    break;
            }

            BakeCombinedSocketMesh(root, procName, _socketPartsScratch);
        }

        private string EnsureProceduralLeftHandProp(Transform socket, string propType)
        {
            bool isExplicitLeft = propType == "dao_drum_beater_bell"
                || propType == "plein_air_sketchbook"
                || propType == "loom_shuttle_beater"
                || propType == "forging_tongs_hammer"
                || propType == "tea_roasting_paddle"
                || propType == "hv_insulated_meter";
            string procName = isExplicitLeft
                ? $"ProcPropL_{propType}"
                : $"ProcPropL_{propType}_{ColorUtility.ToHtmlStringRGB(SkinColor)}";
            if (FindDirectChild(socket, procName) != null)
            {
                return procName;
            }

            Transform root = CreateSocketGroup(socket, procName);
            _socketPartsScratch.Clear();
            Color wood = new Color(0.40f, 0.27f, 0.17f);
            Color darkIronwood = new Color(0.25f, 0.16f, 0.11f);
            Color bamboo = new Color(0.79f, 0.65f, 0.39f);
            Color cream = new Color(0.95f, 0.92f, 0.85f);
            Color brass = new Color(0.87f, 0.69f, 0.28f);
            Color crimson = new Color(0.79f, 0.17f, 0.17f);
            Color steel = new Color(0.28f, 0.32f, 0.37f);
            Color hotEmber = new Color(1.0f, 0.44f, 0.12f);
            Color whiteHotCore = new Color(1.0f, 0.84f, 0.38f);
            Color silverBud = new Color(0.86f, 0.91f, 0.78f);

            switch (propType)
            {
                case "dao_drum_beater_bell":
                    // Flared cast-bronze Chuông Dao ritual bell + prong finial + iron clapper + crimson silk ribbon
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.012f, 0.015f), Vector3.zero, new Vector3(0.020f, 0.085f, 0.020f), brass);
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.058f, 0.015f), new Vector3(90f, 0f, 0f), new Vector3(0.018f, 0.018f, 0.018f), brass);
                    AddPart(_socketPartsScratch, GetFlaredBasketMesh(), new Vector3(0f, -0.068f, 0.015f), new Vector3(180f, 0f, 0f), new Vector3(0.105f, 0.115f, 0.105f), brass);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, -0.115f, 0.015f), Vector3.zero, new Vector3(0.022f, 0.022f, 0.022f), steel);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.016f, 0.010f, 0.005f), new Vector3(0f, 0f, -12f), new Vector3(0.018f, 0.105f, 0.005f), crimson);
                    break;

                case "plein_air_sketchbook":
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.02f, 0.012f, 0.075f), new Vector3(-14f, 0f, 0f), new Vector3(0.19f, 0.014f, 0.23f), darkIronwood);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.02f, 0.020f, 0.075f), new Vector3(-14f, 0f, 0f), new Vector3(0.175f, 0.006f, 0.215f), cream);
                    break;

                case "loom_shuttle_beater":
                    // Carved ironwood weaver's beater sword (dao dệt thổ cẩm) + chamfered pale-hardwood blade edge + bamboo reed comb strip gripped at (0,0,0)
                    AddPart(_socketPartsScratch, GetCylinderMesh(), Vector3.zero, new Vector3(0f, 0f, 90f), new Vector3(0.021f, 0.110f, 0.021f), darkIronwood);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(-0.058f, 0f, 0f), Vector3.zero, new Vector3(0.026f, 0.026f, 0.026f), brass);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.168f, 0f, 0.025f), Vector3.zero, new Vector3(0.36f, 0.015f, 0.052f), wood);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.172f, 0f, 0.048f), Vector3.zero, new Vector3(0.35f, 0.007f, 0.014f), bamboo);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.168f, 0.010f, 0.018f), Vector3.zero, new Vector3(0.32f, 0.008f, 0.028f), bamboo);
                    break;

                case "forging_tongs_hammer":
                    // Twin-rein forged iron blacksmith tongs (kìm rèn) clamping a glowing orange-gold iron billet!
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(-0.010f, 0f, 0.115f), new Vector3(90f, 4f, 0f), new Vector3(0.012f, 0.34f, 0.012f), steel);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0.010f, 0f, 0.115f), new Vector3(90f, -4f, 0f), new Vector3(0.012f, 0.34f, 0.012f), steel);
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0f, 0.255f), Vector3.zero, new Vector3(0.028f, 0.022f, 0.028f), steel);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(-0.016f, 0f, 0.305f), Vector3.zero, new Vector3(0.010f, 0.018f, 0.075f), steel);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.016f, 0f, 0.305f), Vector3.zero, new Vector3(0.010f, 0.018f, 0.075f), steel);
                    AddPart(_socketPartsScratch, GetGlowingEmberBoxMesh(), new Vector3(0f, 0f, 0.375f), Vector3.zero, new Vector3(0.034f, 0.016f, 0.165f), hotEmber);
                    AddPart(_socketPartsScratch, GetGlowingEmberBoxMesh(), new Vector3(0f, 0.002f, 0.390f), Vector3.zero, new Vector3(0.022f, 0.018f, 0.105f), whiteHotCore);
                    break;

                case "tea_roasting_paddle":
                    // Woven bamboo tea-aroma tasting scoop with fragrant silver-tip buds
                    AddPart(_socketPartsScratch, GetFlaredBasketMesh(), new Vector3(0f, -0.008f, 0.045f), new Vector3(68f, 0f, 0f), new Vector3(0.078f, 0.095f, 0.052f), bamboo);
                    AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.008f, 0.055f), Vector3.zero, new Vector3(0.046f, 0.024f, 0.046f), silverBud);
                    break;

                case "hv_insulated_meter":
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.015f, 0.010f, 0.055f), new Vector3(-10f, 0f, 0f), new Vector3(0.088f, 0.040f, 0.145f), brass);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0.015f, 0.031f, 0.042f), new Vector3(-10f, 0f, 0f), new Vector3(0.056f, 0.005f, 0.048f), new Color(0.62f, 0.74f, 0.62f));
                    AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0.015f, 0.022f, 0.148f), new Vector3(-10f, 0f, 0f), new Vector3(0.034f, 0.022f, 0.034f), crimson);
                    break;

                default:
                    // Subtle palm steadying rest marker for flute/lute neck support
                    AddPart(_socketPartsScratch, GetSphereMesh(), Vector3.zero, Vector3.zero, new Vector3(0.016f, 0.016f, 0.016f), SkinColor);
                    break;
            }

            BakeCombinedSocketMesh(root, procName, _socketPartsScratch);
            return procName;
        }

        private void EnsureProceduralBackPack(Transform socket, string bpType)
        {
            string procName = $"ProcBack_{bpType}";
            if (FindDirectChild(socket, procName) != null)
            {
                return;
            }

            Transform root = CreateSocketGroup(socket, procName);
            _socketPartsScratch.Clear();
            Color bamboo = new Color(0.80f, 0.66f, 0.40f);
            Color smokedRattan = new Color(0.45f, 0.31f, 0.18f);
            Color jadeTea = new Color(0.44f, 0.68f, 0.30f);
            Color silverBuds = new Color(0.85f, 0.91f, 0.76f);
            Color terracotta = new Color(0.74f, 0.33f, 0.24f);
            Color brass = new Color(0.86f, 0.68f, 0.28f);

            if (bpType == "school_satchel")
            {
                AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, -0.01f, -0.055f), Vector3.zero, new Vector3(0.24f, 0.25f, 0.115f), terracotta);
                AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.065f, -0.055f), Vector3.zero, new Vector3(0.248f, 0.095f, 0.125f), smokedRattan);
                AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(0f, 0.022f, -0.118f), Vector3.zero, new Vector3(0.036f, 0.036f, 0.012f), brass);
                AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(-0.082f, 0.085f, 0.055f), new Vector3(0f, 90f, 0f), new Vector3(0.088f, 0.075f, 0.065f), smokedRattan);
                AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(0.082f, 0.085f, 0.055f), new Vector3(0f, 90f, 0f), new Vector3(0.088f, 0.075f, 0.065f), smokedRattan);
            }
            else
            {
                // Flared woven-bamboo Gùi back-basket + smoked-rattan rims & 4 vertical stays + brimming Shan Tuyết green/silver tea shoots + curved shoulder straps!
                AddPart(_socketPartsScratch, GetFlaredBasketMesh(), new Vector3(0f, 0.015f, -0.095f), new Vector3(-8f, 0f, 0f), new Vector3(0.28f, 0.34f, 0.25f), bamboo);
                AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.150f, -0.072f), new Vector3(-8f, 0f, 0f), new Vector3(0.088f, 0.020f, 0.080f), smokedRattan);
                AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.182f, -0.118f), new Vector3(-8f, 0f, 0f), new Vector3(0.142f, 0.022f, 0.128f), smokedRattan);

                for (int r = 0; r < 4; r++)
                {
                    float ang = (r * 0.5f + 0.25f) * Mathf.PI;
                    float rx = Mathf.Cos(ang) * 0.112f;
                    float rz = -0.095f + Mathf.Sin(ang) * 0.098f;
                    AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(rx, 0.015f, rz), new Vector3(-8f, 0f, -Mathf.Cos(ang) * 8f), new Vector3(0.011f, 0.34f, 0.011f), smokedRattan);
                }

                // Multi-puff mound of fresh green & silvery-white Chè Shan Tuyết tea shoots
                AddPart(_socketPartsScratch, GetSphereMesh(), new Vector3(0f, 0.188f, -0.118f), Vector3.zero, new Vector3(0.245f, 0.105f, 0.215f), jadeTea);
                for (int b = 0; b < 4; b++)
                {
                    float a = b * Mathf.PI * 0.5f + 0.4f;
                    Vector3 puffPos = new Vector3(Mathf.Cos(a) * 0.068f, 0.218f, -0.118f + Mathf.Sin(a) * 0.058f);
                    AddPart(_socketPartsScratch, GetSphereMesh(), puffPos, Vector3.zero, new Vector3(0.095f, 0.058f, 0.090f), b % 2 == 0 ? silverBuds : jadeTea);
                }

                // Curved woven rattan shoulder straps arching cleanly over clavicles
                for (int s = -1; s <= 1; s += 2)
                {
                    AddPart(_socketPartsScratch, GetHalfTorusArchMesh(), new Vector3(s * 0.088f, 0.105f, 0.058f), new Vector3(0f, 90f, 0f), new Vector3(0.095f, 0.065f, 0.065f), smokedRattan);
                    AddPart(_socketPartsScratch, GetBoxMesh(), new Vector3(s * 0.088f, 0.015f, 0.125f), new Vector3(-16f, 0f, 0f), new Vector3(0.022f, 0.21f, 0.014f), smokedRattan);
                }
            }

            BakeCombinedSocketMesh(root, procName, _socketPartsScratch);
        }

        /// <summary>
        /// Pre-builds a warm glowing Studio Ghibli handheld bamboo lantern on LeftHand (outside LeftHandPropSocket
        /// so EditMode socket assertions remain 100% untouched). Starts inactive; VillagerAnimatorDriver toggles
        /// and swings it with 0 B GC during golden_sunset and night patrols!
        /// </summary>
        public void EnsureEveningPatrolLantern()
        {
            if (EveningPatrolLanternPivot != null)
            {
                return;
            }

            Transform lHand = leftHandPropSocket != null ? leftHandPropSocket.parent : FindDeepChild(transform, "LeftHand");
            if (lHand == null)
            {
                return;
            }

            Transform existing = FindDirectChild(lHand, "EveningPatrolLanternPivot");
            if (existing != null)
            {
                EveningPatrolLanternPivot = existing;
                EveningLanternSwingBody = FindDirectChild(existing, "LanternSwingBody");
                EveningLanternPointLight = existing.GetComponentInChildren<Light>(includeInactive: true);
                return;
            }

            EveningPatrolLanternPivot = CreateSocketGroup(lHand, "EveningPatrolLanternPivot");
            EveningPatrolLanternPivot.localPosition = new Vector3(0f, -0.052f, 0.036f);
            // Counter-rotate default lantern-carrying arm pose (-34 shoulder + -46 elbow = -80 deg X-pitch)
            // so EveningPatrolLanternPivot's +Y/+Z axes align cleanly with world UP & FORWARD!
            EveningPatrolLanternPivot.localRotation = Quaternion.Euler(80f, 0f, 0f);

            Color bamboo = new Color(0.80f, 0.66f, 0.40f);
            Color smokedRattan = new Color(0.42f, 0.28f, 0.16f);
            Color terracotta = new Color(0.74f, 0.34f, 0.24f);
            Color lanternAmber = new Color(1.0f, 0.82f, 0.40f);
            Color crimson = new Color(0.82f, 0.18f, 0.18f);

            // Cured bamboo carrying stick gripped in left palm and angled +18 deg forward & upward
            _socketPartsScratch.Clear();
            AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, 0.034f, 0.105f), new Vector3(72f, 0f, 0f), new Vector3(0.014f, 0.28f, 0.014f), bamboo);
            AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, 0.077f, 0.238f), new Vector3(72f, 0f, 0f), new Vector3(0.012f, 0.014f, 0.012f), smokedRattan);
            BakeCombinedSocketMesh(EveningPatrolLanternPivot, "EveningPatrolLanternStick", _socketPartsScratch);

            // Pendulum-swinging bamboo & oiled-silk lantern suspended plumb from tip of stick
            EveningLanternSwingBody = CreateSocketGroup(EveningPatrolLanternPivot, "LanternSwingBody");
            EveningLanternSwingBody.localPosition = new Vector3(0f, 0.075f, 0.238f);
            EveningLanternSwingBody.localRotation = Quaternion.identity;

            _socketPartsScratch.Clear();
            AddPart(_socketPartsScratch, GetCylinderMesh(), new Vector3(0f, -0.032f, 0f), Vector3.zero, new Vector3(0.005f, 0.065f, 0.005f), smokedRattan);
            AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, -0.068f, 0f), Vector3.zero, new Vector3(0.145f, 0.046f, 0.145f), terracotta);
            AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.088f, 0f), Vector3.zero, new Vector3(0.056f, 0.016f, 0.056f), smokedRattan);
            AddPart(_socketPartsScratch, GetGlowingLanternCylinderMesh(), new Vector3(0f, -0.145f, 0f), Vector3.zero, new Vector3(0.106f, 0.115f, 0.106f), lanternAmber);
            AddPart(_socketPartsScratch, GetTorusMesh(), new Vector3(0f, -0.202f, 0f), Vector3.zero, new Vector3(0.052f, 0.016f, 0.052f), smokedRattan);
            AddPart(_socketPartsScratch, GetLatheConeMesh(), new Vector3(0f, -0.242f, 0f), Vector3.zero, new Vector3(0.024f, 0.062f, 0.024f), crimson);
            BakeCombinedSocketMesh(EveningLanternSwingBody, "EveningPatrolLanternBody", _socketPartsScratch);

            // Warm shadowless point light so villager face, tunic & cobblestone path glow softly at sunset/night
            GameObject lightGo = new GameObject("LanternWarmPointLight");
            lightGo.transform.SetParent(EveningLanternSwingBody, worldPositionStays: false);
            lightGo.transform.localPosition = new Vector3(0f, -0.145f, 0f);
            EveningLanternPointLight = lightGo.AddComponent<Light>();
            EveningLanternPointLight.type = LightType.Point;
            EveningLanternPointLight.shadows = LightShadows.None;
            EveningLanternPointLight.color = new Color(1.0f, 0.74f, 0.36f);
            EveningLanternPointLight.range = 5.6f;
            EveningLanternPointLight.intensity = 1.15f;

            EveningPatrolLanternPivot.gameObject.SetActive(false);
        }

        private static Color thatchColor(Color baseC) => new Color(baseC.r * 0.90f, baseC.g * 0.88f, baseC.b * 0.84f);

        private static bool IsVertexColorAlbedoMaterial(Material mat)
        {
            if (mat == null) return false;
            return !mat.HasProperty(IdUseVertexColor) || mat.GetFloat(IdUseVertexColor) > 0.5f;
        }

        private static string ResolveGlbHatNodeName(string canonicalHat)
        {
            switch (canonicalHat)
            {
                case "conical_non_la": return "Hat_NonLa";
                case "khan_do_dao_turban":
                case "red_dao_headdress": return "Hat_DaoTurban";
                case "dao_ritual_crown": return "Hat_DaoCrown";
                case "khan_cham_tay":
                case "tay_indigo_headscarf": return "Hat_TayIndigoScarf";
                case "engineer_helmet": return "Hat_HardHat";
                case "skipper_visored_cap": return "Hat_SkipperCap"; // Falls back to sculpted procedural visored cap when absent in GLB pack!
                default: return null;
            }
        }

        private static string ResolveGlbHandPropNodeName(string canonicalProp)
        {
            switch (canonicalProp)
            {
                case "dan_tinh_lute": return "Prop_DanTinh";
                case "forging_tongs_hammer": return "Prop_ForgeHammer";
                case "tea_roasting_paddle": return "Prop_TeaPaddle";
                case "bamboo_fishing_rod":
                case "river_fishing_rod":
                    return "Prop_BambooFishingRod";
                case "wine_ladle": return "Prop_WineLadle";
                case "night_lantern": return "Prop_NightLantern";
                default: return null;
            }
        }

        private static Transform FindMatchingGlbDirectChild(Transform socket, string primaryName, string secondaryName)
        {
            if (socket == null) return null;
            if (!string.IsNullOrEmpty(primaryName))
            {
                Transform hit = FindDirectChild(socket, primaryName);
                if (hit != null) return hit;
            }
            if (!string.IsNullOrEmpty(secondaryName))
            {
                Transform hit = FindDirectChild(socket, secondaryName);
                if (hit != null) return hit;
            }
            return null;
        }

        private static float RoleToCraftMatId(CharacterSurfaceRole role)
        {
            switch (role)
            {
                case CharacterSurfaceRole.Skin: return 0.85f;
                case CharacterSurfaceRole.Hair: return 0.94f;
                default: return 0.90f;
            }
        }

        private static Color CompensateNeutralAtlasSwatch(Color targetSrgb, CharacterSurfaceRole role)
        {
            // Compensate for KazuoOgaPaletteAtlas.png Row 3 neutral swatch reflectance so _BaseColor * texCol
            // reproduces exact ghibli_villagers_every_corner.json hex palettes while preserving cloth/skin/hair weave!
            float sr, sg, sb;
            switch (role)
            {
                case CharacterSurfaceRole.Skin:
                    // tint_skin_warm (#f5e8de)
                    sr = 0.961f; sg = 0.910f; sb = 0.871f;
                    break;
                case CharacterSurfaceRole.Hair:
                    // tint_hair_strand (#e2e0dc)
                    sr = 0.886f; sg = 0.878f; sb = 0.863f;
                    break;
                default:
                    // tint_linen_cloth (#eae8e3) / tint_trim_weave (#e6e2d8)
                    sr = 0.918f; sg = 0.910f; sb = 0.890f;
                    break;
            }
            return new Color(
                Mathf.Clamp(targetSrgb.r / sr, 0f, 1.12f),
                Mathf.Clamp(targetSrgb.g / sg, 0f, 1.12f),
                Mathf.Clamp(targetSrgb.b / sb, 0f, 1.12f),
                1.0f);
        }

        private static Material GetOrCreateTintedCharacterMaterial(
            Material baseMat,
            Color tintSrgb,
            CharacterSurfaceRole role,
            bool preserveVertexColorAlbedo)
        {
            if (baseMat == null)
            {
                return GetSharedMatteGouacheMaterial();
            }

            Color appliedTint = preserveVertexColorAlbedo
                ? Color.white
                : CompensateNeutralAtlasSwatch(tintSrgb, role);
            Color32 keyCol = preserveVertexColorAlbedo
                ? new Color32(255, 255, 255, 255)
                : (Color32)tintSrgb;
            TintedMatKey key = new TintedMatKey(baseMat.GetInstanceID(), role, keyCol);
            if (_tintedGlbMaterialCache.TryGetValue(key, out Material cached) && cached != null)
            {
                return cached;
            }

            Material mat = new Material(baseMat)
            {
                name = $"{baseMat.name}_{role}_{keyCol.r:X2}{keyCol.g:X2}{keyCol.b:X2}",
                enableInstancing = false
            };
            if (!preserveVertexColorAlbedo && mat.HasProperty(IdBaseColor))
            {
                mat.SetColor(IdBaseColor, appliedTint);
            }
            if (mat.HasProperty(IdCraftMatIdOverride))
            {
                mat.SetFloat(IdCraftMatIdOverride, RoleToCraftMatId(role));
            }
            _tintedGlbMaterialCache[key] = mat;
            return mat;
        }

        private void ApplyColorBlock(Renderer[] renderers, Color color, CharacterSurfaceRole role = CharacterSurfaceRole.Cloth)
        {
            if (renderers == null)
            {
                return;
            }
            for (int i = 0; i < renderers.Length; i++)
            {
                Renderer r = renderers[i];
                if (r == null)
                {
                    continue;
                }

                int rendId = r.GetInstanceID();
                if (!_originalMaterialsByRendererId.TryGetValue(rendId, out Material baseMat) || baseMat == null)
                {
                    baseMat = r.sharedMaterial != null ? r.sharedMaterial : GetSharedMatteGouacheMaterial();
                    _originalMaterialsByRendererId[rendId] = baseMat;
                }

                r.SetPropertyBlock(null);

                // Atlas-textured M3 GLB villager meshes (_UseVertexColorAlbedo <= 0.5):
                // Preserve baked COLOR_0 AO & atlas linen/skin/hair micro-texture, and tint per-persona via
                // SRP-Batcher-safe cached Material (_BaseColor + _CraftMatIdOverride for skin/cloth/hair lighting)!
                if (!IsVertexColorAlbedoMaterial(baseMat))
                {
                    r.sharedMaterial = GetOrCreateTintedCharacterMaterial(baseMat, color, role, preserveVertexColorAlbedo: false);
                    continue;
                }

                r.sharedMaterial = GetOrCreateTintedCharacterMaterial(baseMat, color, role, preserveVertexColorAlbedo: true);
                if (_cachedCharacterMat == null)
                {
                    _cachedCharacterMat = r.sharedMaterial;
                }

                MeshFilter mf = r.GetComponent<MeshFilter>();
                if (mf == null)
                {
                    continue;
                }
                int mfId = mf.GetInstanceID();
                if (!_originalMeshesByFilterId.TryGetValue(mfId, out Mesh srcMesh) || srcMesh == null)
                {
                    srcMesh = mf.sharedMesh;
                    if (srcMesh == null)
                    {
                        continue;
                    }
                    _originalMeshesByFilterId[mfId] = srcMesh;
                }
                mf.sharedMesh = GetOrCreateTintedMesh(srcMesh, color);
            }
        }

        private static Mesh GetOrCreateTintedMesh(Mesh srcMesh, Color srgbTint)
        {
            if (srcMesh == null || !srcMesh.isReadable)
            {
                return srcMesh;
            }

            Color32 tint32 = (Color32)srgbTint;
            ulong key = ((ulong)(uint)srcMesh.GetInstanceID() << 32)
                | ((ulong)tint32.r << 24)
                | ((ulong)tint32.g << 16)
                | ((ulong)tint32.b << 8)
                | tint32.a;
            if (_tintedMeshCache.TryGetValue(key, out Mesh cached) && cached != null)
            {
                return cached;
            }

            int vCount = srcMesh.vertexCount;
            Vector3[] srcVerts = srcMesh.vertices;
            Vector3[] srcNorms = srcMesh.normals;
            Vector2[] srcUVs = srcMesh.uv;
            Vector2[] srcUV2 = srcMesh.uv2;
            Color32[] srcCols = srcMesh.colors32;

            Color32[] dstCols = new Color32[vCount];
            bool isLinear = QualitySettings.activeColorSpace == ColorSpace.Linear;
            Color tintLinear = isLinear ? srgbTint.linear : srgbTint;
            float tintAlpha = Mathf.Clamp01(srgbTint.a);
            bool hasSrcCols = srcCols != null && srcCols.Length == vCount;

            for (int v = 0; v < vCount; v++)
            {
                if (!hasSrcCols)
                {
                    dstCols[v] = tint32;
                    continue;
                }

                Color srcSrgb = srcCols[v];
                Color dstLin = isLinear ? (srcSrgb.linear * tintLinear) : (srcSrgb * tintLinear);
                Color dstSrgb = isLinear ? dstLin.gamma : dstLin;
                byte a = (byte)Mathf.Clamp(Mathf.RoundToInt(srcCols[v].a * tintAlpha), 0, 255);
                dstCols[v] = new Color32(
                    (byte)Mathf.Clamp(Mathf.RoundToInt(dstSrgb.r * 255f), 0, 255),
                    (byte)Mathf.Clamp(Mathf.RoundToInt(dstSrgb.g * 255f), 0, 255),
                    (byte)Mathf.Clamp(Mathf.RoundToInt(dstSrgb.b * 255f), 0, 255),
                    a);
            }

            Mesh tinted = new Mesh
            {
                name = $"{srcMesh.name}_{tint32.r:X2}{tint32.g:X2}{tint32.b:X2}",
                indexFormat = srcMesh.indexFormat
            };
            tinted.SetVertices(srcVerts);
            if (srcNorms != null && srcNorms.Length == vCount) tinted.SetNormals(srcNorms);
            if (srcUVs != null && srcUVs.Length == vCount) tinted.SetUVs(0, srcUVs);
            if (srcUV2 != null && srcUV2.Length == vCount) tinted.SetUVs(1, srcUV2);
            tinted.SetColors(dstCols);
            int subCount = srcMesh.subMeshCount;
            tinted.subMeshCount = subCount;
            for (int s = 0; s < subCount; s++)
            {
                tinted.SetTriangles(srcMesh.GetTriangles(s), s, calculateBounds: false);
            }
            tinted.bounds = srcMesh.bounds;
            _tintedMeshCache[key] = tinted;
            return tinted;
        }

        private void AutoDiscoverSocketsAndRenderers()
        {
            if (hipsTransform == null)
            {
                hipsTransform = FindDeepChild(transform, "Hips");
            }
            if (headHatSocket == null)
            {
                headHatSocket = FindDeepChild(transform, "HeadHatSocket");
            }
            if (faceGlassesSocket == null)
            {
                faceGlassesSocket = FindDeepChild(transform, "FaceGlassesSocket");
            }
            if (leftHandPropSocket == null)
            {
                leftHandPropSocket = FindDeepChild(transform, "LeftHandPropSocket");
                if (leftHandPropSocket == null)
                {
                    Transform lHand = FindDeepChild(transform, "LeftHand");
                    if (lHand != null)
                    {
                        leftHandPropSocket = CreateSocketGroup(lHand, "LeftHandPropSocket");
                        leftHandPropSocket.localPosition = new Vector3(0f, -0.05f, 0.055f);
                    }
                }
            }
            if (rightHandPropSocket == null)
            {
                rightHandPropSocket = FindDeepChild(transform, "RightHandPropSocket");
            }
            if (backPackSocket == null)
            {
                backPackSocket = FindDeepChild(transform, "BackPackSocket");
                if (backPackSocket == null)
                {
                    Transform chest = FindDeepChild(transform, "Chest");
                    if (chest != null)
                    {
                        backPackSocket = CreateSocketGroup(chest, "BackPackSocket");
                        backPackSocket.localPosition = new Vector3(0f, 0.13f, -0.118f);
                    }
                }
            }
            if (attireOrnamentSocket == null)
            {
                attireOrnamentSocket = FindDeepChild(transform, "AttireOrnamentSocket");
                if (attireOrnamentSocket == null)
                {
                    Transform chestOrSpine = FindDeepChild(transform, "Chest") ?? FindDeepChild(transform, "Spine");
                    if (chestOrSpine != null)
                    {
                        attireOrnamentSocket = CreateSocketGroup(chestOrSpine, "AttireOrnamentSocket");
                    }
                }
            }

            // Auto-bind core rig renderers when instantiated directly or when new nodes (e.g. HeadHair) are added to the GLB
            bool needCoreDiscovery = (primaryClothRenderers == null || primaryClothRenderers.Length == 0) &&
                                     (skinRenderers == null || skinRenderers.Length == 0);
            bool needHairDiscovery = hairRenderers == null || hairRenderers.Length == 0;
            bool needTrouserDiscovery = trouserRenderers == null || trouserRenderers.Length == 0;
            bool needShoeDiscovery = shoeRenderers == null || shoeRenderers.Length == 0;

            if (needCoreDiscovery || needHairDiscovery || needTrouserDiscovery || needShoeDiscovery)
            {
                Renderer[] all = GetComponentsInChildren<Renderer>(includeInactive: true);
                if (all != null && all.Length > 0)
                {
                    List<Renderer> prim = needCoreDiscovery ? new List<Renderer>() : null;
                    List<Renderer> acc = needCoreDiscovery ? new List<Renderer>() : null;
                    List<Renderer> skin = needCoreDiscovery ? new List<Renderer>() : null;
                    List<Renderer> hair = needHairDiscovery ? new List<Renderer>() : null;
                    List<Renderer> trouser = needTrouserDiscovery ? new List<Renderer>() : null;
                    List<Renderer> shoe = needShoeDiscovery ? new List<Renderer>() : null;

                    for (int i = 0; i < all.Length; i++)
                    {
                        Renderer r = all[i];
                        if (r == null || IsUnderAnySocket(r.transform)) continue;
                        if (_cachedCharacterMat == null && IsVertexColorAlbedoMaterial(r.sharedMaterial))
                        {
                            _cachedCharacterMat = r.sharedMaterial;
                        }

                        string n = r.gameObject.name;
                        // Note: EyeL and EyeR intentionally remain untinted (Color.white) so dual white catchlights stay crisp!
                        if (n == "EyeL" || n == "EyeR") continue;

                        if (n == "HeadHair" || n.StartsWith("Hair") ||
                            (r.transform.parent != null && r.transform.parent.name == "HeadHair"))
                        {
                            hair?.Add(r);
                        }
                        else if (n == "LeftFoot" || n == "RightFoot" || n.Contains("Shoe"))
                        {
                            shoe?.Add(r);
                        }
                        else if (n.Contains("Leg"))
                        {
                            trouser?.Add(r);
                        }
                        else if (n == "Head" || n == "Neck" || n == "Jaw" || n == "LeftHand" || n == "RightHand")
                        {
                            skin?.Add(r);
                        }
                        else if (n.StartsWith("Headscarf") || n.StartsWith("Apron") || n.StartsWith("Sash"))
                        {
                            acc?.Add(r);
                        }
                        else if (n == "Chest" || n == "Spine" || n == "Hips" || n.Contains("Arm") || n.StartsWith("Tunic"))
                        {
                            prim?.Add(r);
                        }
                    }

                    if (prim != null && prim.Count > 0) primaryClothRenderers = prim.ToArray();
                    if (acc != null && acc.Count > 0) accentClothRenderers = acc.ToArray();
                    if (skin != null && skin.Count > 0) skinRenderers = skin.ToArray();
                    if (hair != null && hair.Count > 0) hairRenderers = hair.ToArray();
                    if (trouser != null && trouser.Count > 0) trouserRenderers = trouser.ToArray();
                    if (shoe != null && shoe.Count > 0) shoeRenderers = shoe.ToArray();
                }
            }
        }

        private bool IsUnderAnySocket(Transform t)
        {
            Transform cur = t;
            while (cur != null && cur != transform)
            {
                if (cur == headHatSocket || cur == faceGlassesSocket || cur == leftHandPropSocket ||
                    cur == rightHandPropSocket || cur == backPackSocket || cur == attireOrnamentSocket ||
                    cur == EveningPatrolLanternPivot || cur.name == "EveningPatrolLanternPivot")
                {
                    return true;
                }
                cur = cur.parent;
            }
            return false;
        }

        private static Transform CreateSocketGroup(Transform parent, string groupName)
        {
            GameObject go = new GameObject(groupName);
            go.transform.SetParent(parent, worldPositionStays: false);
            go.transform.localPosition = Vector3.zero;
            go.transform.localRotation = Quaternion.identity;
            go.transform.localScale = Vector3.one;
            return go.transform;
        }

        private static void AddPart(
            List<SocketPartSpec> parts,
            Mesh mesh,
            Vector3 localPos,
            Vector3 localEulerDeg,
            Vector3 localScale,
            Color gouacheColor,
            Matrix4x4? parentMatrix = null)
        {
            if (parts == null || mesh == null)
            {
                return;
            }
            Matrix4x4 mat = Matrix4x4.TRS(localPos, Quaternion.Euler(localEulerDeg), localScale);
            if (parentMatrix.HasValue)
            {
                mat = parentMatrix.Value * mat;
            }
            parts.Add(new SocketPartSpec
            {
                Mesh = mesh,
                Matrix = mat,
                Color = gouacheColor
            });
        }

        private void BakeCombinedSocketMesh(Transform targetNode, string cacheKey, List<SocketPartSpec> parts)
        {
            if (targetNode == null || parts == null || parts.Count == 0)
            {
                return;
            }

            if (!_combinedSocketMeshCache.TryGetValue(cacheKey, out Mesh combined) || combined == null)
            {
                int totalVerts = 0;
                int totalIndices = 0;
                for (int p = 0; p < parts.Count; p++)
                {
                    Mesh m = parts[p].Mesh;
                    if (m == null) continue;
                    totalVerts += m.vertexCount;
                    totalIndices += (int)m.GetIndexCount(0);
                }

                List<Vector3> verts = new List<Vector3>(totalVerts);
                List<Vector3> norms = new List<Vector3>(totalVerts);
                List<Vector2> uvs = new List<Vector2>(totalVerts);
                List<Color32> cols = new List<Color32>(totalVerts);
                List<int> tris = new List<int>(totalIndices);
                bool isLinear = QualitySettings.activeColorSpace == ColorSpace.Linear;

                for (int p = 0; p < parts.Count; p++)
                {
                    SocketPartSpec part = parts[p];
                    Mesh src = part.Mesh;
                    if (src == null) continue;

                    Vector3[] srcVerts = src.vertices;
                    int vCount = srcVerts != null ? srcVerts.Length : 0;
                    if (vCount == 0) continue;

                    Vector3[] srcNorms = src.normals;
                    Vector2[] srcUVs = src.uv;
                    Color32[] srcCols = src.colors32;
                    int[] srcTris = src.triangles;
                    bool hasNorm = srcNorms != null && srcNorms.Length == vCount;
                    bool hasUV = srcUVs != null && srcUVs.Length == vCount;
                    bool hasCol = srcCols != null && srcCols.Length == vCount;

                    Matrix4x4 mat = part.Matrix;
                    Matrix4x4 invT = Mathf.Abs(mat.determinant) > 1e-10f ? mat.inverse.transpose : mat;
                    Color tintLinear = isLinear ? part.Color.linear : part.Color;
                    float tintAlpha = Mathf.Clamp01(part.Color.a);
                    int vertBase = verts.Count;

                    for (int v = 0; v < vCount; v++)
                    {
                        verts.Add(mat.MultiplyPoint3x4(srcVerts[v]));

                        Vector3 n = hasNorm ? invT.MultiplyVector(srcNorms[v]) : Vector3.up;
                        if (n.sqrMagnitude > 1e-8f)
                        {
                            n.Normalize();
                        }
                        else
                        {
                            n = Vector3.up;
                        }
                        norms.Add(n);

                        uvs.Add(hasUV ? new Vector2(srcUVs[v].x + 2.0f, srcUVs[v].y) : new Vector2(2.0f, 0.0f));

                        Color srcSrgb = hasCol ? (Color)srcCols[v] : Color.white;
                        byte srcA = hasCol ? srcCols[v].a : (byte)255;
                        Color dstLin = isLinear ? (srcSrgb.linear * tintLinear) : (srcSrgb * tintLinear);
                        Color dstSrgb = isLinear ? dstLin.gamma : dstLin;
                        byte dstA = (byte)Mathf.Clamp(Mathf.RoundToInt(srcA * tintAlpha), 0, 255);
                        cols.Add(new Color32(
                            (byte)Mathf.Clamp(Mathf.RoundToInt(dstSrgb.r * 255f), 0, 255),
                            (byte)Mathf.Clamp(Mathf.RoundToInt(dstSrgb.g * 255f), 0, 255),
                            (byte)Mathf.Clamp(Mathf.RoundToInt(dstSrgb.b * 255f), 0, 255),
                            dstA));
                    }

                    for (int t = 0; t < srcTris.Length; t++)
                    {
                        tris.Add(vertBase + srcTris[t]);
                    }
                }

                combined = new Mesh { name = cacheKey };
                if (verts.Count > 65000)
                {
                    combined.indexFormat = IndexFormat.UInt32;
                }
                combined.SetVertices(verts);
                combined.SetNormals(norms);
                combined.SetUVs(0, uvs);
                combined.SetColors(cols);
                combined.SetTriangles(tris, 0, calculateBounds: true);
                _combinedSocketMeshCache[cacheKey] = combined;
            }

            MeshFilter mf = targetNode.gameObject.GetComponent<MeshFilter>();
            if (mf == null) mf = targetNode.gameObject.AddComponent<MeshFilter>();
            mf.sharedMesh = combined;

            MeshRenderer mr = targetNode.gameObject.GetComponent<MeshRenderer>();
            if (mr == null) mr = targetNode.gameObject.AddComponent<MeshRenderer>();
            Material matShared = IsVertexColorAlbedoMaterial(_cachedCharacterMat)
                ? _cachedCharacterMat
                : GetSharedMatteGouacheMaterial();
            if (matShared != null && matShared.enableInstancing)
            {
                matShared.enableInstancing = false;
            }
            mr.sharedMaterial = matShared;
            mr.SetPropertyBlock(null);
        }

        private static void ActivateMatchingChild(Transform socket, string canonicalToken, string fallbackToken, string exactFullName = null)
        {
            if (socket == null || socket.childCount == 0) return;

            if (!string.IsNullOrEmpty(exactFullName) && FindDirectChild(socket, exactFullName) != null)
            {
                for (int i = 0; i < socket.childCount; i++)
                {
                    Transform ch = socket.GetChild(i);
                    ch.gameObject.SetActive(ch.name == exactFullName);
                }
                return;
            }

            string exactProc = $"ProcHat_{canonicalToken}".ToLowerInvariant();
            string tokA = (canonicalToken ?? "").ToLowerInvariant();
            string tokB = (fallbackToken ?? "").ToLowerInvariant();

            bool matched = false;
            for (int i = 0; i < socket.childCount; i++)
            {
                Transform ch = socket.GetChild(i);
                string n = ch.name.ToLowerInvariant();
                bool hit = n == exactProc
                    || (!string.IsNullOrEmpty(tokA) && n.Contains(tokA))
                    || (!string.IsNullOrEmpty(tokB) && n.Contains(tokB))
                    || (tokA == "conical_non_la" && n.Contains("conical"));
                ch.gameObject.SetActive(hit);
                matched |= hit;
            }
            if (!matched)
            {
                socket.GetChild(0).gameObject.SetActive(true);
            }
        }

        private static void ActivateOnlyDirectChild(Transform socket, string exactName, string fallbackContains = null)
        {
            if (socket == null || socket.childCount == 0) return;
            bool matched = false;
            string fb = string.IsNullOrEmpty(fallbackContains) ? null : fallbackContains.ToLowerInvariant();
            for (int i = 0; i < socket.childCount; i++)
            {
                Transform ch = socket.GetChild(i);
                bool hit = ch.name == exactName || (fb != null && ch.name.ToLowerInvariant().Contains(fb));
                ch.gameObject.SetActive(hit);
                matched |= hit;
            }
            if (!matched)
            {
                socket.GetChild(0).gameObject.SetActive(true);
            }
        }

        private static Transform FindDirectChild(Transform parent, string exactName)
        {
            if (parent == null) return null;
            for (int i = 0; i < parent.childCount; i++)
            {
                Transform ch = parent.GetChild(i);
                if (ch.name == exactName) return ch;
            }
            return null;
        }

        private static Transform FindDirectChildContaining(Transform parent, string tokenLower)
        {
            if (parent == null) return null;
            for (int i = 0; i < parent.childCount; i++)
            {
                Transform ch = parent.GetChild(i);
                if (ch.name.ToLowerInvariant().Contains(tokenLower)) return ch;
            }
            return null;
        }

        private static Transform FindDeepChild(Transform parent, string targetName)
        {
            for (int i = 0; i < parent.childCount; i++)
            {
                Transform ch = parent.GetChild(i);
                if (ch.name == targetName)
                {
                    return ch;
                }
                Transform found = FindDeepChild(ch, targetName);
                if (found != null)
                {
                    return found;
                }
            }
            return null;
        }

        public static Color ParseHexOrDefault(string hex, Color fallback)
        {
            if (!string.IsNullOrEmpty(hex) && ColorUtility.TryParseHtmlString(hex, out Color parsed))
            {
                return parsed;
            }
            return fallback;
        }

        // =====================================================================
        // Cached Clean-Topology Collider-Free Procedural Gouache Meshes
        // Every mesh explicitly sets white Color32(255,255,255,255) vertex colors
        // so GhibliGouacheLit (_UseVertexColorAlbedo = 1) tints cleanly on WebGL2/WebGPU!
        // =====================================================================

        private static Material GetSharedMatteGouacheMaterial()
        {
            if (_sharedGouacheMat == null)
            {
                Shader sh = Shader.Find("FreeGuy/GhibliGouacheLit")
                    ?? Shader.Find("Universal Render Pipeline/Lit")
                    ?? Shader.Find("Standard")
                    ?? Shader.Find("Sprites/Default");
                _sharedGouacheMat = new Material(sh)
                {
                    name = "KazuoOgaProceduralSocketMat",
                    enableInstancing = false
                };
                if (_sharedGouacheMat.HasProperty(IdUseVertexColor)) _sharedGouacheMat.SetFloat(IdUseVertexColor, 1.0f);
                if (_sharedGouacheMat.HasProperty(IdSmoothness)) _sharedGouacheMat.SetFloat(IdSmoothness, 0.16f);
                if (_sharedGouacheMat.HasProperty(IdRoughness)) _sharedGouacheMat.SetFloat(IdRoughness, 0.84f);
                if (_sharedGouacheMat.HasProperty(IdMetallic)) _sharedGouacheMat.SetFloat(IdMetallic, 0.02f);
                if (_sharedGouacheMat.HasProperty(IdCraftMatIdOverride)) _sharedGouacheMat.SetFloat(IdCraftMatIdOverride, 0.90f);
            }
            return _sharedGouacheMat;
        }

        private static void StampOpaqueVertexColors(Mesh m, Color32 fill)
        {
            int count = m.vertexCount;
            Color32[] cols = new Color32[count];
            for (int i = 0; i < count; i++) cols[i] = fill;
            m.colors32 = cols;
        }

        private static Mesh GetBoxMesh()
        {
            if (_unitBoxMesh == null)
            {
                GameObject tmp = GameObject.CreatePrimitive(PrimitiveType.Cube);
                _unitBoxMesh = Instantiate(tmp.GetComponent<MeshFilter>().sharedMesh);
                _unitBoxMesh.name = "CleanSocketBox";
                StampOpaqueVertexColors(_unitBoxMesh, new Color32(255, 255, 255, 255));
                DestroyImmediate(tmp);
            }
            return _unitBoxMesh;
        }

        private static Mesh GetGlowingEmberBoxMesh()
        {
            if (_unitEmberBoxMesh == null)
            {
                GameObject tmp = GameObject.CreatePrimitive(PrimitiveType.Cube);
                _unitEmberBoxMesh = Instantiate(tmp.GetComponent<MeshFilter>().sharedMesh);
                _unitEmberBoxMesh.name = "CleanSocketEmberBox";
                // Alpha = 12 (nightGlowMask ~ 0.953 >= 0.92) bypasses dayGlassSlate and emits pure warm forge ember glow!
                StampOpaqueVertexColors(_unitEmberBoxMesh, new Color32(255, 240, 210, 12));
                DestroyImmediate(tmp);
            }
            return _unitEmberBoxMesh;
        }

        private static Mesh GetGlowingLanternCylinderMesh()
        {
            if (_unitGlowCylinderMesh == null)
            {
                _unitGlowCylinderMesh = BuildClosedLatheProfileMesh(
                    "CleanSocketGlowLantern",
                    new[]
                    {
                        new Vector2(0.001f, -0.50f),
                        new Vector2(0.46f,  -0.48f),
                        new Vector2(0.52f,   0.00f),
                        new Vector2(0.48f,   0.48f),
                        new Vector2(0.001f,  0.50f)
                    },
                    14);
                // Alpha = 12 (nightGlowMask ~ 0.953 >= 0.92) bypasses dayGlassSlate and emits pure warm amber lantern silk glow!
                StampOpaqueVertexColors(_unitGlowCylinderMesh, new Color32(255, 244, 212, 12));
            }
            return _unitGlowCylinderMesh;
        }

        private static Mesh GetSphereMesh()
        {
            if (_unitSphereMesh == null)
            {
                GameObject tmp = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                _unitSphereMesh = Instantiate(tmp.GetComponent<MeshFilter>().sharedMesh);
                _unitSphereMesh.name = "CleanSocketSphere";
                StampOpaqueVertexColors(_unitSphereMesh, new Color32(255, 255, 255, 255));
                DestroyImmediate(tmp);
            }
            return _unitSphereMesh;
        }

        private static Mesh GetCylinderMesh()
        {
            if (_unitCylinderMesh == null)
            {
                _unitCylinderMesh = BuildClosedLatheProfileMesh(
                    "CleanSocketCylinder",
                    new[]
                    {
                        new Vector2(0.001f, -0.50f),
                        new Vector2(0.50f,  -0.50f),
                        new Vector2(0.50f,   0.50f),
                        new Vector2(0.001f,  0.50f)
                    },
                    14);
            }
            return _unitCylinderMesh;
        }

        private static Mesh GetLatheConeMesh()
        {
            if (_unitLatheConeMesh == null)
            {
                _unitLatheConeMesh = BuildClosedLatheProfileMesh(
                    "CleanSocketCone",
                    new[]
                    {
                        new Vector2(0.001f, -0.50f),
                        new Vector2(0.50f,  -0.50f),
                        new Vector2(0.18f,   0.18f),
                        new Vector2(0.01f,   0.50f)
                    },
                    14);
            }
            return _unitLatheConeMesh;
        }

        private static Mesh GetFlaredBasketMesh()
        {
            if (_unitFlaredBasketMesh == null)
            {
                _unitFlaredBasketMesh = BuildClosedLatheProfileMesh(
                    "CleanSocketFlaredBasket",
                    new[]
                    {
                        new Vector2(0.001f, -0.50f),
                        new Vector2(0.32f,  -0.48f),
                        new Vector2(0.41f,   0.02f),
                        new Vector2(0.50f,   0.50f),
                        new Vector2(0.001f,  0.46f)
                    },
                    16);
            }
            return _unitFlaredBasketMesh;
        }

        private static Mesh GetGourdBodyMesh()
        {
            if (_unitGourdMesh == null)
            {
                _unitGourdMesh = BuildClosedLatheProfileMesh(
                    "CleanSocketGourd",
                    new[]
                    {
                        new Vector2(0.001f, -0.50f),
                        new Vector2(0.30f,  -0.44f),
                        new Vector2(0.48f,  -0.18f),
                        new Vector2(0.50f,   0.12f),
                        new Vector2(0.44f,   0.46f),
                        new Vector2(0.001f,  0.48f)
                    },
                    16);
            }
            return _unitGourdMesh;
        }

        private static Mesh GetBoatShuttleMesh()
        {
            if (_unitBoatShuttleMesh == null)
            {
                _unitBoatShuttleMesh = BuildClosedLatheProfileMesh(
                    "CleanSocketBoatShuttle",
                    new[]
                    {
                        new Vector2(0.01f, -0.50f),
                        new Vector2(0.36f, -0.28f),
                        new Vector2(0.50f,  0.00f),
                        new Vector2(0.36f,  0.28f),
                        new Vector2(0.01f,  0.50f)
                    },
                    12);
            }
            return _unitBoatShuttleMesh;
        }

        /// <summary>
        /// Open double-sided thin conical palm-leaf shell for Nón lá so low-angle portrait cameras
        /// see up into the woven bamboo underside instead of hitting a flat bottom cap.
        /// </summary>
        private static Mesh GetOpenConeShellMesh()
        {
            if (_unitOpenConeShellMesh == null)
            {
                const int segs = 24;
                const int rings = 6;
                List<Vector3> verts = new List<Vector3>((segs + 1) * rings * 2);
                List<Vector3> norms = new List<Vector3>((segs + 1) * rings * 2);
                List<Color32> cols = new List<Color32>((segs + 1) * rings * 2);
                List<int> tris = new List<int>(segs * (rings - 1) * 12);

                // Outer slope (y = -0.5 -> +0.5, r = 0.5 -> 0.015) with subtle palm-leaf course gradation
                for (int ring = 0; ring < rings; ring++)
                {
                    float frac = ring / (float)(rings - 1);
                    float r = Mathf.Lerp(0.50f, 0.015f, frac);
                    float y = Mathf.Lerp(-0.50f, 0.50f, frac);
                    byte sunTone = (byte)Mathf.RoundToInt(Mathf.Lerp(246f, 255f, frac) - ((ring % 2 == 1) ? 6f : 0f));
                    Color32 outerCol = new Color32(sunTone, (byte)Mathf.Max(220, sunTone - 4), (byte)Mathf.Max(205, sunTone - 12), 255);
                    for (int s = 0; s <= segs; s++)
                    {
                        float a = (s / (float)segs) * Mathf.PI * 2f;
                        float ca = Mathf.Cos(a);
                        float sa = Mathf.Sin(a);
                        verts.Add(new Vector3(ca * r, y, sa * r));
                        norms.Add(new Vector3(ca, 0.485f, sa).normalized);
                        cols.Add(outerCol);
                    }
                }

                // Inner underside slope (inset slightly by 0.010)
                int innerBase = verts.Count;
                for (int ring = 0; ring < rings; ring++)
                {
                    float frac = ring / (float)(rings - 1);
                    float r = Mathf.Lerp(0.492f, 0.012f, frac);
                    float y = Mathf.Lerp(-0.50f, 0.482f, frac);
                    Color32 innerCol = (ring % 2 == 0)
                        ? new Color32(228, 214, 188, 255)
                        : new Color32(214, 198, 170, 255);
                    for (int s = 0; s <= segs; s++)
                    {
                        float a = (s / (float)segs) * Mathf.PI * 2f;
                        float ca = Mathf.Cos(a);
                        float sa = Mathf.Sin(a);
                        verts.Add(new Vector3(ca * r, y, sa * r));
                        norms.Add(new Vector3(-ca, -0.485f, -sa).normalized);
                        cols.Add(innerCol);
                    }
                }

                int stride = segs + 1;
                for (int ring = 0; ring < rings - 1; ring++)
                {
                    int rBase = ring * stride;
                    for (int s = 0; s < segs; s++)
                    {
                        int o0 = rBase + s;
                        int o1 = o0 + 1;
                        int o2 = o1 + stride;
                        int o3 = o0 + stride;
                        Vector3 midOut = (verts[o0] + verts[o1] + verts[o2]) * (1f / 3f);
                        if (Vector3.Dot(Vector3.Cross(verts[o1] - verts[o0], verts[o2] - verts[o0]), new Vector3(midOut.x, 0.5f, midOut.z)) >= 0f)
                        {
                            tris.Add(o0); tris.Add(o1); tris.Add(o2);
                            tris.Add(o0); tris.Add(o2); tris.Add(o3);
                        }
                        else
                        {
                            tris.Add(o0); tris.Add(o3); tris.Add(o2);
                            tris.Add(o0); tris.Add(o2); tris.Add(o1);
                        }

                        int i0 = innerBase + rBase + s;
                        int i1 = i0 + 1;
                        int i2 = i1 + stride;
                        int i3 = i0 + stride;
                        if (Vector3.Dot(Vector3.Cross(verts[i1] - verts[i0], verts[i2] - verts[i0]), Vector3.down) >= 0f)
                        {
                            tris.Add(i0); tris.Add(i1); tris.Add(i2);
                            tris.Add(i0); tris.Add(i2); tris.Add(i3);
                        }
                        else
                        {
                            tris.Add(i0); tris.Add(i3); tris.Add(i2);
                            tris.Add(i0); tris.Add(i2); tris.Add(i1);
                        }
                    }
                }

                _unitOpenConeShellMesh = new Mesh { name = "CleanSocketOpenConeShell" };
                _unitOpenConeShellMesh.SetVertices(verts);
                _unitOpenConeShellMesh.SetNormals(norms);
                _unitOpenConeShellMesh.SetColors(cols);
                _unitOpenConeShellMesh.SetTriangles(tris, 0, calculateBounds: true);
            }
            return _unitOpenConeShellMesh;
        }

        private static Mesh GetTorusMesh()
        {
            if (_unitTorusMesh == null)
            {
                _unitTorusMesh = BuildTorusArcMesh("CleanSocketTorus", Mathf.PI * 2f, 16, 7, 1.0f, 0.18f);
            }
            return _unitTorusMesh;
        }

        private static Mesh GetFineHoopTorusMesh()
        {
            if (_unitFineHoopTorusMesh == null)
            {
                _unitFineHoopTorusMesh = BuildTorusArcMesh("CleanSocketFineHoopTorus", Mathf.PI * 2f, 24, 6, 1.0f, 0.032f);
            }
            return _unitFineHoopTorusMesh;
        }

        private static Mesh GetNeckTorqueTorusMesh()
        {
            if (_unitNeckTorqueTorusMesh == null)
            {
                _unitNeckTorqueTorusMesh = BuildTorusArcMesh("CleanSocketNeckTorqueTorus", Mathf.PI * 2f, 22, 8, 1.0f, 0.085f);
            }
            return _unitNeckTorqueTorusMesh;
        }

        private static Mesh GetHalfTorusArchMesh()
        {
            if (_unitHalfTorusArchMesh == null)
            {
                // Half-ring arch in XY plane (u in [0..PI]: (-R,0,0) -> (0,+R,0) -> (+R,0,0)) for basket handles, straps & forehead bands
                _unitHalfTorusArchMesh = BuildHalfArchXYMesh("CleanSocketHalfArch", 14, 6, 1.0f, 0.15f);
            }
            return _unitHalfTorusArchMesh;
        }

        private static Mesh BuildTorusArcMesh(string name, float arcRad, int mainSegs, int tubeSegs, float mainR, float tubeR)
        {
            Vector3[] verts = new Vector3[(mainSegs + 1) * (tubeSegs + 1)];
            Vector3[] norms = new Vector3[verts.Length];
            Color32[] cols = new Color32[verts.Length];
            int[] tris = new int[mainSegs * tubeSegs * 6];
            Color32 white = new Color32(255, 255, 255, 255);

            int vi = 0;
            for (int i = 0; i <= mainSegs; i++)
            {
                float u = (i / (float)mainSegs) * arcRad;
                float cu = Mathf.Cos(u);
                float su = Mathf.Sin(u);
                for (int j = 0; j <= tubeSegs; j++)
                {
                    float v = (j / (float)tubeSegs) * Mathf.PI * 2f;
                    float cv = Mathf.Cos(v);
                    float sv = Mathf.Sin(v);
                    float r = mainR + tubeR * cv;
                    verts[vi] = new Vector3(r * cu, tubeR * sv, r * su);
                    norms[vi] = new Vector3(cv * cu, sv, cv * su).normalized;
                    cols[vi] = white;
                    vi++;
                }
            }

            int ti = 0;
            int stride = tubeSegs + 1;
            for (int i = 0; i < mainSegs; i++)
            {
                for (int j = 0; j < tubeSegs; j++)
                {
                    int a = i * stride + j;
                    int b = (i + 1) * stride + j;
                    int c = b + 1;
                    int d = a + 1;
                    tris[ti++] = a; tris[ti++] = d; tris[ti++] = c;
                    tris[ti++] = a; tris[ti++] = c; tris[ti++] = b;
                }
            }

            Mesh m = new Mesh { name = name, vertices = verts, normals = norms, colors32 = cols, triangles = tris };
            m.RecalculateBounds();
            return m;
        }

        private static Mesh BuildHalfArchXYMesh(string name, int mainSegs, int tubeSegs, float mainR, float tubeR)
        {
            Vector3[] verts = new Vector3[(mainSegs + 1) * (tubeSegs + 1)];
            Vector3[] norms = new Vector3[verts.Length];
            Color32[] cols = new Color32[verts.Length];
            List<int> tris = new List<int>(mainSegs * tubeSegs * 6);
            Color32 white = new Color32(255, 255, 255, 255);

            int vi = 0;
            for (int i = 0; i <= mainSegs; i++)
            {
                float u = (i / (float)mainSegs) * Mathf.PI;
                float cu = -Mathf.Cos(u); // -1 -> +1 along X
                float su = Mathf.Sin(u);  // 0 -> +1 -> 0 along +Y
                for (int j = 0; j <= tubeSegs; j++)
                {
                    float v = (j / (float)tubeSegs) * Mathf.PI * 2f;
                    float cv = Mathf.Cos(v);
                    float sv = Mathf.Sin(v);
                    float r = mainR + tubeR * cv;
                    verts[vi] = new Vector3(r * cu, r * su, tubeR * sv);
                    norms[vi] = new Vector3(cv * cu, cv * su, sv).normalized;
                    cols[vi] = white;
                    vi++;
                }
            }

            int stride = tubeSegs + 1;
            for (int i = 0; i < mainSegs; i++)
            {
                for (int j = 0; j < tubeSegs; j++)
                {
                    int a = i * stride + j;
                    int b = (i + 1) * stride + j;
                    int c = b + 1;
                    int d = a + 1;

                    Vector3 expected = norms[a] + norms[c];
                    if (Vector3.Dot(Vector3.Cross(verts[b] - verts[a], verts[c] - verts[a]), expected) >= 0f)
                    {
                        tris.Add(a); tris.Add(b); tris.Add(c);
                        tris.Add(a); tris.Add(c); tris.Add(d);
                    }
                    else
                    {
                        tris.Add(a); tris.Add(d); tris.Add(c);
                        tris.Add(a); tris.Add(c); tris.Add(b);
                    }
                }
            }

            Mesh m = new Mesh { name = name };
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetColors(cols);
            m.SetTriangles(tris, 0, calculateBounds: true);
            return m;
        }

        private static Mesh BuildClosedLatheProfileMesh(string meshName, IReadOnlyList<Vector2> profileRY, int segs)
        {
            int rings = profileRY.Count;
            List<Vector3> verts = new List<Vector3>(rings * (segs + 1));
            List<Vector3> norms = new List<Vector3>(rings * (segs + 1));
            List<Color32> cols = new List<Color32>(rings * (segs + 1));
            List<int> tris = new List<int>((rings - 1) * segs * 6);
            Color32 white = new Color32(255, 255, 255, 255);

            for (int j = 0; j < rings; j++)
            {
                float r = Mathf.Max(0.0005f, profileRY[j].x);
                float y = profileRY[j].y;
                int j0 = Mathf.Max(0, j - 1);
                int j1 = Mathf.Min(rings - 1, j + 1);
                float dy = profileRY[j1].y - profileRY[j0].y;
                float dr = profileRY[j1].x - profileRY[j0].x;

                for (int s = 0; s <= segs; s++)
                {
                    float a = (s / (float)segs) * Mathf.PI * 2f;
                    float ca = Mathf.Cos(a);
                    float sa = Mathf.Sin(a);
                    verts.Add(new Vector3(ca * r, y, sa * r));
                    Vector3 n = (j == 0 && r <= 0.002f)
                        ? Vector3.down
                        : ((j == rings - 1 && r <= 0.002f) ? Vector3.up : new Vector3(ca * dy, -dr, sa * dy).normalized);
                    norms.Add(n.sqrMagnitude > 1e-6f ? n : new Vector3(ca, 0f, sa));
                    cols.Add(white);
                }
            }

            int stride = segs + 1;
            for (int j = 0; j < rings - 1; j++)
            {
                Vector3 axisMid = new Vector3(0f, (profileRY[j].y + profileRY[j + 1].y) * 0.5f, 0f);
                for (int s = 0; s < segs; s++)
                {
                    int i0 = j * stride + s;
                    int i1 = i0 + 1;
                    int i2 = i1 + stride;
                    int i3 = i0 + stride;

                    Vector3 hint = (verts[i0] + verts[i1] + verts[i2]) * (1f / 3f) - axisMid;
                    if (hint.sqrMagnitude < 1e-6f) hint = norms[i0] + norms[i2];
                    if (Vector3.Dot(Vector3.Cross(verts[i1] - verts[i0], verts[i2] - verts[i0]), hint) >= 0f)
                    {
                        tris.Add(i0); tris.Add(i1); tris.Add(i2);
                        tris.Add(i0); tris.Add(i2); tris.Add(i3);
                    }
                    else
                    {
                        tris.Add(i0); tris.Add(i3); tris.Add(i2);
                        tris.Add(i0); tris.Add(i2); tris.Add(i1);
                    }
                }
            }

            Mesh m = new Mesh { name = meshName };
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetColors(cols);
            m.SetTriangles(tris, 0, calculateBounds: true);
            return m;
        }
    }
}
