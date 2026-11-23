using System;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Mechanics
{
    /// <summary>
    /// Typed references to all articulated mechanical &amp; cutaway Transforms inside the
    /// Tày Watermill Sawmill &amp; Trip-Hammer Forge compound (<c>tay_watermill_forge.glb</c>).
    /// </summary>
    [Serializable]
    public sealed class TayWatermillForgeRig
    {
        public GameObject RootObject;
        public Transform SluiceGateBlade;
        public Transform SluiceHandwheel;
        public Transform FlumeWaterSheet;
        public Transform FlumePourJet;
        public Transform MillWheelRotor;
        public Transform MainAxleShaft;
        public Transform DriveGear;
        public Transform SawPinionGear;
        public Transform BellowsPinionGear;
        public Transform ForgeCamShaftGear;
        public Transform SawCrankWheel;
        public Transform SawPitmanRod;
        public Transform SawFrameVertical;
        public Transform SawLogCarriage;
        public Transform SawRatchetWheel;
        public Transform SawFeedPawl;
        public Transform HearthEmberCore;
        public MeshRenderer HearthEmberRenderer;
        public Light HearthPointLight;
        public Transform BellowsTopPlate;
        public Transform BellowsAccordion;
        public Transform BellowsRightTopPlate;
        public Transform BellowsRightAccordion;
        public Transform BellowsLeftPitmanRod;
        public Transform BellowsRightPitmanRod;
        public Transform TripHammerArm;
        public Transform HotIronBillet;
        public MeshRenderer HotIronBilletRenderer;
        public Transform CutawayRoofPanel;
        public Transform CutawayShutterWest;
        public Transform CutawayShutterEast;
        public Transform CutawayFrontCenterPosts;
        public Transform BlacksmithStandSocket;
        public Transform[] ForgeSparks = Array.Empty<Transform>();
        public MeshRenderer[] ForgeSparkRenderers = Array.Empty<MeshRenderer>();
        public Transform[] SawdustPuffs = Array.Empty<Transform>();
    }

    /// <summary>
    /// Typed references to the EVN 3x114 MW Powerhouse Cutaway Roof Hatch, Clerestory, Front Shutter &amp; 3 Spinning Rotors
    /// (<c>evn_powerhouse_342mw.glb</c>).
    /// </summary>
    [Serializable]
    public sealed class PowerhouseCutawayRig
    {
        public GameObject RootObject;
        public Transform CutawayRoofHatch;
        public Transform CutawayClerestoryPivot;
        public Transform CutawayLowerFrontShutter;
        public Transform PowerhouseInteriorRoot;
        public Transform[] FrancisRotors = Array.Empty<Transform>();
    }

    /// <summary>
    /// Binds M2 Blender-exported .glb hierarchies (<c>tay_watermill_forge.glb</c> &amp; <c>evn_powerhouse_342mw.glb</c>)
    /// to typed runtime mechanical/cutaway rigs and spawns Tier-3 zero-GC spark/sawdust particle pools.
    /// </summary>
    public static class TayWatermillForgeSynthesizer
    {
        // Placement defaults along downstream Sông Gâm bank (synchronized with coupled_mechanics.json unity_lh)
        public static readonly Vector3 DefaultMillWorldPosition = new Vector3(-492.0f, 42.6f, -380.0f);
        public static readonly Quaternion DefaultMillWorldRotation = Quaternion.Euler(0f, -24.0f, 0f);

        // Local camera inspection framing offsets (transformed live by compound root)
        public static readonly Vector3 LocalSawmillFocusTarget = new Vector3(-0.25f, 1.62f, -0.35f);
        public static readonly Vector3 LocalSawmillCloseUpCamPos = new Vector3(0.20f, 3.05f, 6.65f);
        public static readonly Vector3 LocalBlacksmithStandPos = new Vector3(-3.55f, 0.24f, 1.22f);

        public static readonly Vector3 LocalPowerhouseFocusTarget = new Vector3(5.40f, 4.20f, 2.00f);
        public static readonly Vector3 LocalPowerhouseCloseUpCamPos = new Vector3(-6.00f, 21.50f, 38.00f);

        // Exact tooth counts & kinematic layout constants
        public const int DriveGearTeeth = 24;
        public const int SawPinionTeeth = 10;
        public const int BellowsGearTeeth = 16;
        public const int ForgeCamGearTeeth = 18;
        public const int CamLobeCount = 4;
        public const float GearModuleM = 0.048f;

        public const float DrivePitchRadiusM = 0.5f * GearModuleM * DriveGearTeeth;       // 0.576m
        public const float SawPitchRadiusM = 0.5f * GearModuleM * SawPinionTeeth;         // 0.240m
        public const float BellowsPitchRadiusM = 0.5f * GearModuleM * BellowsGearTeeth;   // 0.384m
        public const float CamPitchRadiusM = 0.5f * GearModuleM * ForgeCamGearTeeth;      // 0.432m

        public const float FloorSurfaceY = 0.24f;
        public const float MainShaftY = 2.08f;
        public const float MainShaftZ = -0.55f;

        public const float WheelCenterX = -3.65f;
        public const float WheelRadiusM = 1.68f;
        public const float WheelWidthM = 0.96f;

        public const float SawSubShaftY = MainShaftY - (DrivePitchRadiusM + SawPitchRadiusM);         // 1.264m
        public const float BellowsSubShaftY = MainShaftY - (DrivePitchRadiusM + BellowsPitchRadiusM); // 1.120m
        public const float CamSubShaftY = MainShaftY - (DrivePitchRadiusM + CamPitchRadiusM);         // 1.072m

        public const float SawGearX = -1.82f;
        public const float SawCrankX = -1.60f;
        public const float SawCrankZ = 0.20f;
        public const float SawCrankRadiusM = 0.24f;
        public const float SawRodLengthM = 0.78f;
        public const float SawLogX = -1.04f;
        public const float SawBladeZ = 0.20f;
        public const float LogCarriageBaseZ = -0.64f;
        public const float LogCarriageRailTopY = 0.80f;

        public const float BellowsGearX = 2.08f;
        public const float BellowsLeftX = 1.76f;
        public const float BellowsRightX = 2.40f;
        public const float BellowsCrankRadiusM = 0.135f;
        public const float BellowsHingeY = 0.88f;
        public const float BellowsHingeZ = -1.56f;
        public const float BellowsLugLocalY = 0.055f;
        public const float BellowsLugLocalZ = 0.82f;
        public const float CamGearX = 3.12f;
        public const float HearthX = 3.35f;
        public const float HearthZ = -1.56f;
        public const float HammerX = 3.55f;
        public const float HammerPivotY = 1.28f;
        public const float HammerPivotZ = -1.15f;
        public const float AnvilZ = 0.45f;

        public const float SluiceGateBaseY = 4.38f;
        public const float SluiceGateZ = -3.55f;

        public const float PowerhousePitCutoutRadiusM = 4.92f;
        public const float PowerhouseTerrazzoTopY = 0.92f;

        public const int SparkPoolCount = 16;
        public const int SawdustPuffCount = 8;

        private static readonly Color32 ColSawdustGold      = GhibliMeshBuilder.Hex("#d8af63");
        private static readonly Color32 ColEmberCore        = GhibliMeshBuilder.Hex("#ff8b2b", nightGlow: 253);
        private static readonly Color32 ColSparkGold        = GhibliMeshBuilder.Hex("#ffe48a", nightGlow: 254);
        private static readonly Color32 ColSparkOrange      = GhibliMeshBuilder.Hex("#ff7b1c", nightGlow: 253);

        // Wave-5 Artisan Workshop & EVN Turbine-Hall Micro-Detail Palette
        private static readonly Color32 ColForgedIron       = GhibliMeshBuilder.Hex("#363b42");
        private static readonly Color32 ColDarkGunmetal     = GhibliMeshBuilder.Hex("#262a30");
        private static readonly Color32 ColGroundSteelEdge  = GhibliMeshBuilder.Hex("#cfd7df");
        private static readonly Color32 ColCheckerGlint     = GhibliMeshBuilder.Hex("#8e98a4");
        private static readonly Color32 ColCheckerPlate     = GhibliMeshBuilder.Hex("#49515b");
        private static readonly Color32 ColSafetyYellow     = GhibliMeshBuilder.Hex("#eab624");
        private static readonly Color32 ColHazardBlack      = GhibliMeshBuilder.Hex("#1e2126");
        private static readonly Color32 ColEvnPlaqueNavy    = GhibliMeshBuilder.Hex("#183b6b");
        private static readonly Color32 ColPlaqueCream      = GhibliMeshBuilder.Hex("#f6f0de");
        private static readonly Color32 ColBrassAccent      = GhibliMeshBuilder.Hex("#cfa044");
        private static readonly Color32 ColFireCrimson      = GhibliMeshBuilder.Hex("#c63128");
        private static readonly Color32 ColHiVisOrange      = GhibliMeshBuilder.Hex("#e86a24");
        private static readonly Color32 ColReflectiveSilver = GhibliMeshBuilder.Hex("#dfe6ec");
        private static readonly Color32 ColSeasonedTeak     = GhibliMeshBuilder.Hex("#5b3e29");
        private static readonly Color32 ColWarmBamboo       = GhibliMeshBuilder.Hex("#b88c52");
        private static readonly Color32 ColNghienHeartwood  = GhibliMeshBuilder.Hex("#c9934b");
        private static readonly Color32 ColNghienSapwood    = GhibliMeshBuilder.Hex("#dfc089");
        private static readonly Color32 ColNghienEndgrain   = GhibliMeshBuilder.Hex("#b57d3c");
        private static readonly Color32 ColLiveEdgeBark     = GhibliMeshBuilder.Hex("#3f2e22");
        private static readonly Color32 ColAnthraciteCoal   = GhibliMeshBuilder.Hex("#1c1e22");
        private static readonly Color32 ColCoalGlint        = GhibliMeshBuilder.Hex("#31363f");

        // =====================================================================
        // 1. PUBLIC BINDER: TÀY WATERMILL SAWMILL & TRIP-HAMMER FORGE (.GLB)
        // =====================================================================

        /// <summary>
        /// Binds an imported <c>tay_watermill_forge.glb</c> instance (or creates a named container root),
        /// applies the shared M1 atlas gouache material (preserving SRP Batcher compatibility),
        /// locates canonical animated nodes via <see cref="SharedGlbRigBinder"/>, and spawns
        /// Tier-3 spark/sawdust pools, Wave-5 blacksmith/sawmill micro-details, plus the warm hearth PointLight.
        /// </summary>
        public static TayWatermillForgeRig BuildWatermillForgeCompound(
            Material sharedGouacheMat,
            Transform parent = null,
            Vector3? worldPosition = null,
            Quaternion? worldRotation = null,
            Func<Mesh, string, Mesh> meshAssetSaver = null,
            GameObject existingGlbInstance = null)
        {
            Func<Mesh, string, Mesh> save = meshAssetSaver ?? ((mesh, _) => mesh);

            GameObject root = existingGlbInstance != null
                ? existingGlbInstance
                : new GameObject("Tay_Watermill_Sawmill_And_Forge");
            root.name = "Tay_Watermill_Sawmill_And_Forge";
            if (parent != null && root.transform.parent != parent)
            {
                root.transform.SetParent(parent, worldPositionStays: false);
            }
            root.transform.SetPositionAndRotation(
                worldPosition ?? DefaultMillWorldPosition,
                worldRotation ?? DefaultMillWorldRotation);

            if (sharedGouacheMat != null)
            {
                SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(root, sharedGouacheMat);
            }

            TayWatermillForgeRig rig = BindWatermillNodes(root);

            // Spawn warm hearth PointLight anchored near HearthEmberCore
            if (rig.HearthPointLight == null)
            {
                Transform existingLightTr = SharedGlbRigBinder.FindDeepChild(root.transform, "HearthPointLight");
                GameObject hearthLightGo = existingLightTr != null
                    ? existingLightTr.gameObject
                    : new GameObject("HearthPointLight");
                if (existingLightTr == null)
                {
                    hearthLightGo.transform.SetParent(root.transform, worldPositionStays: false);
                }
                Vector3 hearthBase = rig.HearthEmberCore != null
                    ? rig.HearthEmberCore.localPosition
                    : new Vector3(-HearthX, 0.96f, HearthZ);
                hearthLightGo.transform.localPosition = new Vector3(hearthBase.x, 1.42f, hearthBase.z + 0.24f);
                Light ptLight = hearthLightGo.GetComponent<Light>();
                if (ptLight == null)
                {
                    ptLight = hearthLightGo.AddComponent<Light>();
                }
                ptLight.type = LightType.Point;
                ptLight.color = new Color(1.0f, 0.53f, 0.19f, 1.0f);
                ptLight.intensity = 2.6f;
                ptLight.range = 11.5f;
                ptLight.shadows = LightShadows.None;
                rig.HearthPointLight = ptLight;
            }

            // Tier-3 zero-GC vertex-colored particle pools (16 Anvil Sparks + 8 Sawdust Puffs) & Wave-5 Micro-Props
            Material vcolMat = CreateVertexColorParticleMaterial(sharedGouacheMat);
            Vector3 sparkOrigin = rig.HotIronBillet != null
                ? rig.HotIronBillet.localPosition
                : new Vector3(-HammerX, 0.94f, AnvilZ);
            Mesh sparkMesh = save(BuildForgeSparkMoteMesh(), "TayForge_SparkMote_Mesh");
            rig.ForgeSparks = new Transform[SparkPoolCount];
            rig.ForgeSparkRenderers = new MeshRenderer[SparkPoolCount];
            for (int i = 0; i < SparkPoolCount; i++)
            {
                GameObject sp = SpawnPart(
                    $"ForgeSpark_{i}",
                    sparkMesh,
                    vcolMat,
                    root.transform,
                    sparkOrigin,
                    castShadows: false);
                sp.transform.localScale = Vector3.zero;
                rig.ForgeSparks[i] = sp.transform;
                rig.ForgeSparkRenderers[i] = sp.GetComponent<MeshRenderer>();
            }

            Vector3 dustOrigin = rig.SawLogCarriage != null
                ? new Vector3(rig.SawLogCarriage.localPosition.x, 0.96f, rig.SawFrameVertical != null ? rig.SawFrameVertical.localPosition.z : SawBladeZ)
                : new Vector3(-SawLogX, 0.96f, SawBladeZ);
            Mesh sawdustPuffMesh = save(BuildSawdustPuffMesh(), "TayMill_SawdustPuff_Mesh");
            rig.SawdustPuffs = new Transform[SawdustPuffCount];
            for (int i = 0; i < SawdustPuffCount; i++)
            {
                GameObject sd = SpawnPart(
                    $"SawdustPuff_{i}",
                    sawdustPuffMesh,
                    vcolMat,
                    root.transform,
                    dustOrigin,
                    castShadows: false);
                sd.transform.localScale = Vector3.zero;
                rig.SawdustPuffs[i] = sd.transform;
            }

            AttachWatermillWave5MicroDetails(root.transform, rig, vcolMat, save);

            return rig;
        }

        /// <summary>
        /// Binds canonical M2 <c>tay_watermill_forge.glb</c> child Transforms (and legacy aliases) without allocations.
        /// </summary>
        public static TayWatermillForgeRig BindWatermillNodes(GameObject root)
        {
            TayWatermillForgeRig rig = new TayWatermillForgeRig { RootObject = root };
            if (root == null) return rig;

            Transform rt = root.transform;
            rig.SluiceGateBlade = FindFirst(rt, "SluiceGateLeaf", "SluiceGateBlade");
            rig.SluiceHandwheel = SharedGlbRigBinder.FindDeepChild(rt, "SluiceHandwheel");
            rig.FlumeWaterSheet = SharedGlbRigBinder.FindDeepChild(rt, "FlumeWaterSheet");
            rig.FlumePourJet = SharedGlbRigBinder.FindDeepChild(rt, "FlumePourJet");
            rig.MillWheelRotor = SharedGlbRigBinder.FindDeepChild(rt, "MillWheelRotor");
            rig.MainAxleShaft = FindFirst(rt, "MainDriveShaft", "MainAxleShaft");
            rig.DriveGear = SharedGlbRigBinder.FindDeepChild(rt, "DriveGear");
            rig.SawPinionGear = FindFirst(rt, "SawPinionCountershaft", "SawPinionGear");
            rig.BellowsPinionGear = FindFirst(rt, "BellowsSubShaft", "BellowsPinionGear");
            rig.ForgeCamShaftGear = FindFirst(rt, "ForgeCamShaft", "ForgeCamShaftGear");
            rig.SawCrankWheel = FindFirst(rt, "SawZCrankWheel", "SawCrankWheel");
            rig.SawPitmanRod = SharedGlbRigBinder.FindDeepChild(rt, "SawPitmanRod");
            rig.SawFrameVertical = FindFirst(rt, "SawFrameSash", "SawFrameVertical");
            rig.SawLogCarriage = SharedGlbRigBinder.FindDeepChild(rt, "SawLogCarriage");
            rig.SawRatchetWheel = SharedGlbRigBinder.FindDeepChild(rt, "SawRatchetWheel");
            rig.SawFeedPawl = SharedGlbRigBinder.FindDeepChild(rt, "SawFeedPawl");
            rig.HearthEmberCore = SharedGlbRigBinder.FindDeepChild(rt, "HearthEmberCore");
            if (rig.HearthEmberCore != null)
            {
                rig.HearthEmberRenderer = rig.HearthEmberCore.GetComponent<MeshRenderer>();
            }
            Transform lightTr = SharedGlbRigBinder.FindDeepChild(rt, "HearthPointLight");
            if (lightTr != null) rig.HearthPointLight = lightTr.GetComponent<Light>();
            rig.BellowsAccordion = FindFirst(rt, "BellowsLeftAccordion", "BellowsAccordion");
            rig.BellowsTopPlate = FindFirst(rt, "BellowsLeftLeaf", "BellowsTopPlate");
            rig.BellowsRightAccordion = SharedGlbRigBinder.FindDeepChild(rt, "BellowsRightAccordion");
            rig.BellowsRightTopPlate = FindFirst(rt, "BellowsRightLeaf", "BellowsRightTopPlate");
            rig.BellowsLeftPitmanRod = SharedGlbRigBinder.FindDeepChild(rt, "BellowsLeftPitmanRod");
            rig.BellowsRightPitmanRod = SharedGlbRigBinder.FindDeepChild(rt, "BellowsRightPitmanRod");
            rig.TripHammerArm = FindFirst(rt, "TripHammerHelve", "TripHammerArm");
            rig.HotIronBillet = SharedGlbRigBinder.FindDeepChild(rt, "HotIronBillet");
            if (rig.HotIronBillet != null)
            {
                rig.HotIronBilletRenderer = rig.HotIronBillet.GetComponent<MeshRenderer>();
            }
            rig.CutawayRoofPanel = FindFirst(rt, "Cutaway_RoofFrontFlap", "CutawayRoofPanel");
            rig.CutawayShutterWest = FindFirst(rt, "Cutaway_ShutterWest", "CutawayShutterWest");
            rig.CutawayShutterEast = FindFirst(rt, "Cutaway_ShutterEast", "CutawayShutterEast");
            rig.CutawayFrontCenterPosts = FindFirst(rt, "Cutaway_FrontPostsFade", "CutawayFrontCenterPosts");
            rig.BlacksmithStandSocket = SharedGlbRigBinder.FindDeepChild(rt, "BlacksmithStandSocket");
            return rig;
        }

        // =====================================================================
        // 2. PUBLIC BINDER: EVN 3x114 MW POWERHOUSE CUTAWAY HATCH & 3 ROTORS (.GLB)
        // =====================================================================

        /// <summary>
        /// Binds an imported <c>evn_powerhouse_342mw.glb</c> instance into a <see cref="PowerhouseCutawayRig"/>,
        /// resolving <c>Cutaway_RoofHatchPivot</c>, <c>Cutaway_ClerestoryPivot</c>, <c>Cutaway_LowerFrontShutter</c>,
        /// <c>PowerhouseTurbineHallInterior</c>, and <c>FrancisRotor_0..2</c>, and attaches Wave-5 turbine-hall
        /// plaques, diamond-plate inspection walkways, PPE rack &amp; 340T crane hook sheaves/chevrons.
        /// </summary>
        public static PowerhouseCutawayRig BuildPowerhouseCutawayRig(
            Vector3 powerhouseWorldPos,
            Quaternion powerhouseWorldRot,
            Material sharedGouacheMat,
            Transform parent = null,
            GameObject existingGlbInstance = null,
            Func<Mesh, string, Mesh> meshAssetSaver = null)
        {
            Func<Mesh, string, Mesh> save = meshAssetSaver ?? ((mesh, _) => mesh);

            GameObject root = existingGlbInstance != null
                ? existingGlbInstance
                : new GameObject("EVN_Powerhouse_Cutaway_And_Rotors");
            root.name = "EVN_Powerhouse_Cutaway_And_Rotors";
            if (parent != null && root.transform.parent != parent)
            {
                root.transform.SetParent(parent, worldPositionStays: false);
            }
            root.transform.SetPositionAndRotation(powerhouseWorldPos, powerhouseWorldRot);

            if (sharedGouacheMat != null)
            {
                SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(root, sharedGouacheMat);
            }

            PowerhouseCutawayRig rig = BindPowerhouseNodes(root);
            Material vcolMat = CreateVertexColorParticleMaterial(sharedGouacheMat);
            AttachPowerhouseWave5MicroDetails(root.transform, rig, vcolMat, save);
            return rig;
        }

        /// <summary>
        /// Binds canonical M2 <c>evn_powerhouse_342mw.glb</c> child Transforms (and legacy aliases).
        /// </summary>
        public static PowerhouseCutawayRig BindPowerhouseNodes(GameObject root)
        {
            PowerhouseCutawayRig rig = new PowerhouseCutawayRig { RootObject = root };
            if (root == null) return rig;

            Transform pt = root.transform;
            rig.CutawayRoofHatch = FindFirst(pt, "Cutaway_RoofHatchPivot", "PowerhouseCutawayRoofHatch");
            rig.CutawayClerestoryPivot = SharedGlbRigBinder.FindDeepChild(pt, "Cutaway_ClerestoryPivot");
            rig.CutawayLowerFrontShutter = FindFirst(pt, "Cutaway_LowerFrontShutter", "PowerhouseCutawayFrontShutter");
            rig.PowerhouseInteriorRoot = SharedGlbRigBinder.FindDeepChild(pt, "PowerhouseTurbineHallInterior");
            rig.FrancisRotors = new[]
            {
                FindFirst(pt, "FrancisRotor_0", "PowerhouseRotor_0"),
                FindFirst(pt, "FrancisRotor_1", "PowerhouseRotor_1"),
                FindFirst(pt, "FrancisRotor_2", "PowerhouseRotor_2")
            };
            return rig;
        }

        // =====================================================================
        // 3. WAVE-5 MICRO-DETAIL BUILDERS: TÀY WORKSHOP & EVN TURBINE HALL
        // =====================================================================

        private static void AttachWatermillWave5MicroDetails(
            Transform root,
            TayWatermillForgeRig rig,
            Material vcolMat,
            Func<Mesh, string, Mesh> save)
        {
            if (root == null) return;

            // 1. Static Workshop Micro-Details (Tool-Racks, Coal Scuttle + Shovel, Bark-Edged Gỗ Nghiến Slabs)
            if (SharedGlbRigBinder.FindDeepChild(root, "TayWorkshop_Wave5MicroDetails") == null)
            {
                Vector3 hearthLocal = rig.HearthEmberCore != null
                    ? rig.HearthEmberCore.localPosition
                    : new Vector3(-HearthX, 0.96f, HearthZ);
                Mesh workshopMicroMesh = save(
                    BuildTayWorkshopMicroDetailsMesh(hearthLocal),
                    "TayWorkshop_Wave5MicroDetails_Mesh");
                SpawnPart(
                    "TayWorkshop_Wave5MicroDetails",
                    workshopMicroMesh,
                    vcolMat,
                    root,
                    Vector3.zero,
                    castShadows: true);
            }

            // 2. Spinning Overshot Waterwheel Iron Hub-Flange Bolts & Rim Fishplate Bolts (0 B runtime GC)
            if (rig.MillWheelRotor != null && SharedGlbRigBinder.FindDeepChild(rig.MillWheelRotor, "WheelHubFlangeBolts") == null)
            {
                Mesh wheelBoltsMesh = save(BuildWaterwheelHubFlangeBoltsMesh(), "TayMill_WheelHubBolts_Mesh");
                SpawnPart(
                    "WheelHubFlangeBolts",
                    wheelBoltsMesh,
                    vcolMat,
                    rig.MillWheelRotor,
                    Vector3.zero,
                    castShadows: false);
            }

            // 3. Spinning Peg-Gear Iron Hub-Flange Cheek Rings & Through-Bolts on all 6 wooden gears
            if (rig.DriveGear != null && SharedGlbRigBinder.FindDeepChild(rig.DriveGear, "DriveGearHubBolts") == null)
            {
                Mesh driveBoltsMesh = save(BuildSinglePegGearHubBoltsMesh(DriveGearTeeth, 0.15f, "TayMill_DriveGearBolts_Mesh"), "TayMill_DriveGearBolts_Mesh");
                SpawnPart("DriveGearHubBolts", driveBoltsMesh, vcolMat, rig.DriveGear, Vector3.zero, castShadows: false);
            }
            if (rig.MainAxleShaft != null && SharedGlbRigBinder.FindDeepChild(rig.MainAxleShaft, "MainShaftGearHubBolts") == null)
            {
                float gearSign = rig.DriveGear != null && rig.DriveGear.localPosition.x > 0f ? -1f : 1f;
                // In glTFast (-X), DriveGear is at +1.82f while Bellows/Cam driver gears sit at -2.08f and -3.12f
                GhibliMeshBuilder msb = new GhibliMeshBuilder();
                AppendPegGearHubFlangeBolts(msb, gearSign * BellowsGearX, DriveGearTeeth, 0.14f);
                AppendPegGearHubFlangeBolts(msb, gearSign * CamGearX, DriveGearTeeth, 0.15f);
                Mesh mainShaftBoltsMesh = save(msb.ToMesh("TayMill_MainShaftGearBolts_Mesh"), "TayMill_MainShaftGearBolts_Mesh");
                SpawnPart("MainShaftGearHubBolts", mainShaftBoltsMesh, vcolMat, rig.MainAxleShaft, Vector3.zero, castShadows: false);
            }
            if (rig.SawPinionGear != null && SharedGlbRigBinder.FindDeepChild(rig.SawPinionGear, "SawPinionHubBolts") == null)
            {
                Mesh sawBoltsMesh = save(BuildSinglePegGearHubBoltsMesh(SawPinionTeeth, 0.14f, "TayMill_SawPinionBolts_Mesh"), "TayMill_SawPinionBolts_Mesh");
                SpawnPart("SawPinionHubBolts", sawBoltsMesh, vcolMat, rig.SawPinionGear, Vector3.zero, castShadows: false);
            }
            if (rig.BellowsPinionGear != null && SharedGlbRigBinder.FindDeepChild(rig.BellowsPinionGear, "BellowsGearHubBolts") == null)
            {
                Mesh belBoltsMesh = save(BuildSinglePegGearHubBoltsMesh(BellowsGearTeeth, 0.14f, "TayMill_BellowsGearBolts_Mesh"), "TayMill_BellowsGearBolts_Mesh");
                SpawnPart("BellowsGearHubBolts", belBoltsMesh, vcolMat, rig.BellowsPinionGear, Vector3.zero, castShadows: false);
            }
            if (rig.ForgeCamShaftGear != null && SharedGlbRigBinder.FindDeepChild(rig.ForgeCamShaftGear, "ForgeCamGearHubBolts") == null)
            {
                Mesh camBoltsMesh = save(BuildSinglePegGearHubBoltsMesh(ForgeCamGearTeeth, 0.15f, "TayMill_CamGearBolts_Mesh"), "TayMill_CamGearBolts_Mesh");
                SpawnPart("ForgeCamGearHubBolts", camBoltsMesh, vcolMat, rig.ForgeCamShaftGear, Vector3.zero, castShadows: false);
            }
        }

        private static Mesh BuildTayWorkshopMicroDetailsMesh(Vector3 hearthLocal)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // 1A. Blacksmith Wall Tool-Racks on rear plank wall (z = -3.01f, facing +Z toward cutaway camera):
            // Central tool-rack above main drive bay + forge-side tool-rack behind workbench
            AppendBlacksmithWallToolRack(b, new Vector3(-1.18f, 2.42f, -3.01f), 1.48f);
            AppendBlacksmithWallToolRack(b, new Vector3(-4.66f, 1.98f, -3.01f), 1.24f);

            // 1B. Iron-Strapped Wooden Coal Scuttle + Leaning Forged Coal Shovel beside brick forge hearth
            float scuttleX = hearthLocal.x - 0.92f;
            float scuttleZ = hearthLocal.z + 0.92f;
            AppendForgeCoalScuttleAndShovel(b, new Vector3(scuttleX, FloorSurfaceY + 0.04f, scuttleZ));

            // 1C. Freshly Sawn Bark-Edged Gỗ Nghiến Live-Edge Timber Flitch Slabs:
            // Primary sticker-separated drying stack enveloping (-0.50, FloorSurfaceY, 1.28) + saw-side live-edge slabs
            AppendBarkEdgedGoNghienStack(b, new Vector3(-0.50f, FloorSurfaceY + 0.04f, 1.28f), slabCount: 5, slabWidth: 0.86f, slabLen: 1.78f);
            AppendLeaningBarkOffcutSlabs(b, new Vector3(0.36f, FloorSurfaceY + 0.04f, 1.38f));

            return b.ToMesh("TayWorkshop_Wave5MicroDetails_Mesh");
        }

        private static void AppendBlacksmithWallToolRack(GhibliMeshBuilder b, Vector3 rackCenter, float rackWidth)
        {
            // Twin seasoned teak horizontal peg-rails + forged-iron wall mounting brackets
            for (int r = 0; r < 2; r++)
            {
                float ry = rackCenter.y + (r == 0 ? 0.14f : -0.18f);
                b.AddBox(new Vector3(rackCenter.x, ry, rackCenter.z + 0.022f), new Vector3(rackWidth, 0.068f, 0.036f), ColSeasonedTeak);
                for (int br = -1; br <= 1; br += 2)
                {
                    float bx = rackCenter.x + br * (rackWidth * 0.42f);
                    b.AddBox(new Vector3(bx, ry, rackCenter.z + 0.032f), new Vector3(0.036f, 0.095f, 0.048f), ColForgedIron);
                    b.AddBox(new Vector3(bx, ry + 0.026f, rackCenter.z + 0.060f), new Vector3(0.018f, 0.018f, 0.014f), ColBrassAccent);
                }
            }

            float span = rackWidth * 0.82f;
            float x0 = rackCenter.x - span * 0.5f;
            float dx = span / 6.0f;
            float zTool = rackCenter.z + 0.064f;

            // 3 Forged Tày `Dao Quắm` Curved Bush Knives (hooked tip, bright ground bevel, brass ferrule, bamboo grip)
            for (int k = 0; k < 3; k++)
            {
                float kx = x0 + k * dx;
                float ky = rackCenter.y + 0.14f;
                b.AddBox(new Vector3(kx, ky, zTool - 0.01f), new Vector3(0.018f, 0.018f, 0.052f), ColForgedIron);
                // Bamboo handle + brass collar ferrule
                AddCyl(b, new Vector3(kx, ky - 0.10f, zTool), new Vector3(kx, ky + 0.04f, zTool), 0.019f, 0.016f, 6, ColWarmBamboo);
                AddCyl(b, new Vector3(kx, ky - 0.125f, zTool), new Vector3(kx, ky - 0.098f, zTool), 0.021f, 0.020f, 6, ColBrassAccent);
                // Forged dark spine + curved billhook tip (`dao quắm`) + gleaming ground cutting edge
                Quaternion bladeTilt = Quaternion.Euler(0f, 0f, -6f + k * 4f);
                b.AddBox(new Vector3(kx + 0.008f, ky - 0.25f, zTool), new Vector3(0.044f, 0.26f, 0.009f), ColForgedIron, bladeTilt);
                b.AddBox(new Vector3(kx - 0.012f, ky - 0.25f, zTool + 0.002f), new Vector3(0.014f, 0.25f, 0.006f), ColGroundSteelEdge, bladeTilt);
                // Characteristic forward-hooked `dao quắm` beak tip
                b.AddBox(new Vector3(kx - 0.018f, ky - 0.39f, zTool), new Vector3(0.058f, 0.064f, 0.009f), ColForgedIron, Quaternion.Euler(0f, 0f, -34f));
                b.AddBox(new Vector3(kx - 0.034f, ky - 0.405f, zTool + 0.002f), new Vector3(0.044f, 0.020f, 0.006f), ColGroundSteelEdge, Quaternion.Euler(0f, 0f, -34f));
            }

            // 2 Riveted X-Hinged Blacksmith Tongs (flat-bit & wolf-jaw)
            for (int t = 0; t < 2; t++)
            {
                float tx = x0 + (3 + t) * dx;
                float ty = rackCenter.y + 0.11f;
                b.AddBox(new Vector3(tx, ty + 0.03f, zTool - 0.01f), new Vector3(0.018f, 0.018f, 0.052f), ColForgedIron);
                // Boss hinge + brass/steel rivet
                AddCyl(b, new Vector3(tx, ty - 0.04f, zTool - 0.010f), new Vector3(tx, ty - 0.04f, zTool + 0.014f), 0.022f, 0.022f, 8, ColForgedIron);
                AddCyl(b, new Vector3(tx, ty - 0.04f, zTool + 0.012f), new Vector3(tx, ty - 0.04f, zTool + 0.020f), 0.009f, 0.009f, 6, ColGroundSteelEdge);
                // Crossed reins + curved jaws
                float jawSpread = t == 0 ? 11f : 15f;
                b.AddBox(new Vector3(tx - 0.018f, ty - 0.21f, zTool), new Vector3(0.012f, 0.34f, 0.010f), ColForgedIron, Quaternion.Euler(0f, 0f, -7f));
                b.AddBox(new Vector3(tx + 0.018f, ty - 0.21f, zTool), new Vector3(0.012f, 0.34f, 0.010f), ColForgedIron, Quaternion.Euler(0f, 0f, 7f));
                b.AddBox(new Vector3(tx - 0.016f, ty + 0.03f, zTool), new Vector3(0.016f, 0.11f, 0.014f), ColDarkGunmetal, Quaternion.Euler(0f, 0f, jawSpread));
                b.AddBox(new Vector3(tx + 0.016f, ty + 0.03f, zTool), new Vector3(0.016f, 0.11f, 0.014f), ColDarkGunmetal, Quaternion.Euler(0f, 0f, -jawSpread));
            }

            // 2 Forged Cross-Peen & Rounding Blacksmith Hammers on ash hafts
            for (int h = 0; h < 2; h++)
            {
                float hx = x0 + (5 + h) * dx;
                float hy = rackCenter.y + 0.14f;
                for (int peg = -1; peg <= 1; peg += 2)
                {
                    b.AddBox(new Vector3(hx + peg * 0.026f, hy - 0.02f, zTool - 0.01f), new Vector3(0.014f, 0.016f, 0.054f), ColForgedIron);
                }
                // Ash/bamboo haft
                AddCyl(b, new Vector3(hx, hy - 0.34f, zTool), new Vector3(hx, hy + 0.03f, zTool), 0.017f, 0.014f, 6, ColWarmBamboo);
                // Forged hammer head + bright chamfered striking face + tapered cross-peen wedge
                float headW = h == 0 ? 0.135f : 0.118f;
                b.AddBox(new Vector3(hx, hy + 0.01f, zTool), new Vector3(headW, 0.048f, 0.048f), ColForgedIron);
                b.AddBox(new Vector3(hx - headW * 0.52f, hy + 0.01f, zTool), new Vector3(0.014f, 0.044f, 0.044f), ColGroundSteelEdge);
                b.AddBox(new Vector3(hx + headW * 0.54f, hy + 0.01f, zTool), new Vector3(0.028f, 0.024f, 0.044f), ColGroundSteelEdge);
            }
        }

        private static void AppendForgeCoalScuttleAndShovel(GhibliMeshBuilder b, Vector3 basePos)
        {
            // Heavy Staved Wooden Coal Scuttle with twin riveted iron hoops & arched bail handle
            const float scuttleH = 0.44f;
            const float rBot = 0.21f;
            const float rTop = 0.27f;
            AddHollowTube(b,
                new Vector3(basePos.x, basePos.y, basePos.z),
                new Vector3(basePos.x, basePos.y + scuttleH, basePos.z),
                rBot - 0.028f, rBot,
                rTop - 0.028f, rTop,
                12,
                ColSeasonedTeak);
            AddCyl(b,
                new Vector3(basePos.x, basePos.y + 0.01f, basePos.z),
                new Vector3(basePos.x, basePos.y + 0.06f, basePos.z),
                rBot - 0.02f, rBot - 0.02f,
                10,
                ColDarkGunmetal);

            // Twin forged-iron hoops + brass/iron rivets
            for (int hp = 0; hp < 2; hp++)
            {
                float t = hp == 0 ? 0.22f : 0.78f;
                float hy = basePos.y + scuttleH * t;
                float hr = Mathf.Lerp(rBot, rTop, t) + 0.008f;
                AddHollowTube(b,
                    new Vector3(basePos.x, hy - 0.018f, basePos.z),
                    new Vector3(basePos.x, hy + 0.018f, basePos.z),
                    hr - 0.012f, hr,
                    hr - 0.012f, hr,
                    12,
                    ColForgedIron);
            }
            // Side bail ears + arched iron carry handle
            for (int sx = -1; sx <= 1; sx += 2)
            {
                b.AddBox(new Vector3(basePos.x + sx * rTop, basePos.y + scuttleH + 0.02f, basePos.z), new Vector3(0.024f, 0.065f, 0.036f), ColForgedIron);
            }
            b.AddBox(new Vector3(basePos.x, basePos.y + scuttleH + 0.15f, basePos.z + 0.06f), new Vector3(rTop * 1.96f, 0.018f, 0.018f), ColForgedIron, Quaternion.Euler(18f, 0f, 0f));
            AddCyl(b,
                new Vector3(basePos.x - 0.07f, basePos.y + scuttleH + 0.15f, basePos.z + 0.06f),
                new Vector3(basePos.x + 0.07f, basePos.y + scuttleH + 0.15f, basePos.z + 0.06f),
                0.020f, 0.020f, 6, ColWarmBamboo);

            // Mounded anthracite coal bed + faceted coal chunks inside scuttle mouth
            AddCyl(b,
                new Vector3(basePos.x, basePos.y + 0.06f, basePos.z),
                new Vector3(basePos.x, basePos.y + scuttleH - 0.03f, basePos.z),
                rBot - 0.03f, rTop - 0.035f,
                10,
                ColAnthraciteCoal);
            for (int c = 0; c < 11; c++)
            {
                float ang = c * 0.92f;
                float rad = (c == 0) ? 0.0f : (0.06f + (c % 3) * 0.055f);
                float cy = basePos.y + scuttleH + 0.015f + (c == 0 ? 0.035f : (2 - (c % 3)) * 0.012f);
                Color32 col = (c == 3) ? ColEmberCore : ((c % 2 == 0) ? ColAnthraciteCoal : ColCoalGlint);
                b.AddBox(
                    new Vector3(basePos.x + Mathf.Cos(ang) * rad, cy, basePos.z + Mathf.Sin(ang) * rad),
                    new Vector3(0.078f, 0.058f, 0.072f),
                    col,
                    Quaternion.Euler(18f * c, 37f * c, 14f * c));
            }

            // Leaning Forged Iron Coal Shovel with flanged scoop pan, ash shaft & wooden D-grip
            Vector3 shovelFoot = new Vector3(basePos.x + 0.30f, basePos.y + 0.02f, basePos.z + 0.06f);
            Quaternion shovelLean = Quaternion.Euler(-16f, -18f, 12f);
            Vector3 shovelUp = shovelLean * Vector3.up;
            Vector3 scoopPos = shovelFoot + shovelUp * 0.11f;
            b.AddBox(scoopPos, new Vector3(0.19f, 0.22f, 0.012f), ColForgedIron, shovelLean);
            b.AddBox(scoopPos - shovelUp * 0.105f, new Vector3(0.19f, 0.018f, 0.016f), ColGroundSteelEdge, shovelLean);
            for (int side = -1; side <= 1; side += 2)
            {
                Vector3 cheekOff = shovelLean * new Vector3(side * 0.092f, 0.01f, 0.022f);
                b.AddBox(scoopPos + cheekOff, new Vector3(0.012f, 0.19f, 0.044f), ColDarkGunmetal, shovelLean);
            }
            Vector3 shaftStart = shovelFoot + shovelUp * 0.20f;
            Vector3 shaftEnd = shovelFoot + shovelUp * 0.86f;
            AddCyl(b, shaftStart, shaftStart + shovelUp * 0.09f, 0.021f, 0.018f, 6, ColForgedIron);
            AddCyl(b, shaftStart + shovelUp * 0.08f, shaftEnd, 0.017f, 0.016f, 6, ColWarmBamboo);
            // D-handle stirrup + cross-bar grip
            for (int side = -1; side <= 1; side += 2)
            {
                Vector3 prong = shovelLean * new Vector3(side * 0.046f, 0.055f, 0f);
                b.AddBox(shaftEnd + prong, new Vector3(0.014f, 0.11f, 0.016f), ColForgedIron, shovelLean);
            }
            AddCyl(b,
                shaftEnd + shovelLean * new Vector3(-0.056f, 0.105f, 0f),
                shaftEnd + shovelLean * new Vector3(0.056f, 0.105f, 0f),
                0.016f, 0.016f, 6, ColSeasonedTeak);
        }

        private static void AppendBarkEdgedGoNghienStack(
            GhibliMeshBuilder b,
            Vector3 stackBase,
            int slabCount,
            float slabWidth,
            float slabLen)
        {
            // Cross-bunk teak skids keeping freshly sawn `gỗ nghiến` flitches clear of damp sawmill floor
            for (int bz = -1; bz <= 1; bz++)
            {
                b.AddBox(
                    new Vector3(stackBase.x, stackBase.y + 0.032f, stackBase.z + bz * (slabLen * 0.34f)),
                    new Vector3(slabWidth + 0.08f, 0.064f, 0.085f),
                    ColSeasonedTeak);
            }

            float curY = stackBase.y + 0.064f;
            const float slabThick = 0.056f;
            const float stickerH = 0.022f;

            for (int s = 0; s < slabCount; s++)
            {
                // Natural live-edge taper: middle flitches widest, crown flitches slightly narrower
                float taper = 1.0f - Mathf.Abs(s - 1.7f) * 0.075f;
                float w = slabWidth * taper;
                float xShift = ((s % 2 == 0) ? -1f : 1f) * 0.014f;
                float yMid = curY + slabThick * 0.5f;
                Vector3 sc = new Vector3(stackBase.x + xShift, yMid, stackBase.z);

                // Golden-honey `gỗ nghiến` core plank + paler sapwood shoulders + rich heartwood ribbon
                b.AddBox(sc, new Vector3(w - 0.07f, slabThick, slabLen), ColNghienSapwood);
                b.AddBox(new Vector3(sc.x, yMid + 0.002f, sc.z), new Vector3((w - 0.16f) * 0.72f, slabThick + 0.003f, slabLen - 0.01f), ColNghienHeartwood);
                // End-grain heartwood pith bands on both sawn ends
                for (int ez = -1; ez <= 1; ez += 2)
                {
                    b.AddBox(
                        new Vector3(sc.x, yMid, sc.z + ez * (slabLen * 0.5f + 0.003f)),
                        new Vector3((w - 0.14f) * 0.58f, slabThick * 0.62f, 0.006f),
                        ColNghienEndgrain);
                }

                // Rough fissured dark live-edge bark wanes beveled along both left & right slab edges
                for (int side = -1; side <= 1; side += 2)
                {
                    Quaternion waneRot = Quaternion.Euler(0f, 0f, -side * 24f);
                    b.AddBox(
                        new Vector3(sc.x + side * (w * 0.5f - 0.022f), yMid - 0.002f, sc.z),
                        new Vector3(0.054f, slabThick * 0.96f, slabLen + 0.004f),
                        ColLiveEdgeBark,
                        waneRot);
                    // Knobby bark ridges breaking up straight silhouette
                    for (int kn = -2; kn <= 2; kn++)
                    {
                        b.AddBox(
                            new Vector3(sc.x + side * (w * 0.5f + 0.004f), yMid, sc.z + kn * (slabLen * 0.19f)),
                            new Vector3(0.022f, slabThick * 0.78f, 0.16f),
                            ColLiveEdgeBark,
                            waneRot);
                    }
                }

                curY += slabThick;
                if (s < slabCount - 1)
                {
                    // Seasoning air-gap stickers (`thanh kê phơi gỗ`) between freshly sawn flitches
                    for (int st = -1; st <= 1; st++)
                    {
                        b.AddBox(
                            new Vector3(stackBase.x, curY + stickerH * 0.5f, stackBase.z + st * (slabLen * 0.34f)),
                            new Vector3(w - 0.04f, stickerH, 0.036f),
                            ColWarmBamboo);
                    }
                    curY += stickerH;
                }
            }
        }

        private static void AppendLeaningBarkOffcutSlabs(GhibliMeshBuilder b, Vector3 basePos)
        {
            // Pair of freshly sawn outer bark-backed `bìa gỗ nghiến` slab offcuts resting beside the saw log rails
            for (int i = 0; i < 2; i++)
            {
                float zOff = (i - 0.5f) * 0.24f;
                Quaternion rot = Quaternion.Euler(4f * (i == 0 ? 1f : -1f), i * 8f - 4f, 14f + i * 5f);
                Vector3 center = new Vector3(basePos.x + i * 0.11f, basePos.y + 0.09f, basePos.z + zOff);
                b.AddBox(center, new Vector3(0.26f, 0.038f, 1.48f), ColNghienHeartwood, rot);
                b.AddBox(center + rot * new Vector3(0f, -0.018f, 0f), new Vector3(0.28f, 0.024f, 1.49f), ColLiveEdgeBark, rot);
                for (int side = -1; side <= 1; side += 2)
                {
                    b.AddBox(center + rot * new Vector3(side * 0.13f, -0.004f, 0f), new Vector3(0.032f, 0.036f, 1.49f), ColLiveEdgeBark, rot);
                }
            }
        }

        private static Mesh BuildWaterwheelHubFlangeBoltsMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            const float hw = WheelWidthM * 0.5f; // 0.48m

            // 1. Twin Cast-Iron Hub Cheek Flanges + Forged Keyway Collar around the teak main axle
            for (int side = -1; side <= 1; side += 2)
            {
                float fx = side * (hw + 0.008f);
                AddHollowTube(b,
                    new Vector3(fx - side * 0.012f, 0f, 0f),
                    new Vector3(fx + side * 0.014f, 0f, 0f),
                    0.22f, 0.385f,
                    0.22f, 0.385f,
                    16,
                    ColForgedIron);

                // 12 Proud Hex Hub-Flange Through-Bolts + Brass Washers (every 30 deg at R = 0.31m)
                for (int i = 0; i < 12; i++)
                {
                    float ang = (i * Mathf.PI * 2f) / 12f;
                    float py = Mathf.Cos(ang) * 0.31f;
                    float pz = Mathf.Sin(ang) * 0.31f;
                    Quaternion q = Quaternion.Euler(i * 30f, 0f, 0f);
                    b.AddBox(new Vector3(fx + side * 0.020f, py, pz), new Vector3(0.014f, 0.038f, 0.038f), ColBrassAccent, q);
                    b.AddBox(new Vector3(fx + side * 0.032f, py, pz), new Vector3(0.024f, 0.028f, 0.028f), ColGroundSteelEdge, q);
                }

                // 8 Forged-Iron Spoke-Root Stirrup Clamps & Bolts on the 8 radial wheel arms (every 45 deg at R = 0.46m)
                float spokeX = side * (hw - 0.03f);
                for (int s = 0; s < 8; s++)
                {
                    float deg = s * 45f;
                    float rad = deg * Mathf.Deg2Rad;
                    float sy = Mathf.Cos(rad) * 0.46f;
                    float sz = Mathf.Sin(rad) * 0.46f;
                    Quaternion sq = Quaternion.Euler(deg, 0f, 0f);
                    b.AddBox(new Vector3(spokeX, sy, sz), new Vector3(0.072f, 0.095f, 0.104f), ColForgedIron, sq);
                    b.AddBox(new Vector3(spokeX + side * 0.042f, sy, sz), new Vector3(0.022f, 0.026f, 0.026f), ColGroundSteelEdge, sq);
                }

                // 8 Outer Shroud Rim-Splice Iron Fishplates (4 bolts each at R = 1.52m) + 20 Bucket-Cheek Tie-Rod Nuts (R = 1.46m)
                float rimFaceX = side * (hw + 0.007f);
                for (int fp = 0; fp < 8; fp++)
                {
                    float deg = fp * 45f + 22.5f;
                    float rad = deg * Mathf.Deg2Rad;
                    float ry = Mathf.Cos(rad) * 1.52f;
                    float rz = Mathf.Sin(rad) * 1.52f;
                    Quaternion rq = Quaternion.Euler(deg, 0f, 0f);
                    b.AddBox(new Vector3(rimFaceX, ry, rz), new Vector3(0.014f, 0.11f, 0.24f), ColForgedIron, rq);
                    for (int by = -1; by <= 1; by += 2)
                    {
                        for (int bz = -1; bz <= 1; bz += 2)
                        {
                            Vector3 bOff = rq * new Vector3(side * 0.014f, by * 0.032f, bz * 0.078f);
                            b.AddBox(new Vector3(rimFaceX, ry, rz) + bOff, new Vector3(0.018f, 0.022f, 0.022f), ColGroundSteelEdge, rq);
                        }
                    }
                }

                for (int bk = 0; bk < 20; bk++)
                {
                    float deg = bk * 18f;
                    float rad = deg * Mathf.Deg2Rad;
                    b.AddBox(
                        new Vector3(rimFaceX + side * 0.008f, Mathf.Cos(rad) * 1.45f, Mathf.Sin(rad) * 1.45f),
                        new Vector3(0.018f, 0.022f, 0.022f),
                        ColDarkGunmetal,
                        Quaternion.Euler(deg, 0f, 0f));
                }
            }

            return b.ToMesh("TayMill_WheelHubBolts_Mesh");
        }

        private static Mesh BuildSinglePegGearHubBoltsMesh(int teeth, float faceW, string meshName)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendPegGearHubFlangeBolts(b, 0f, teeth, faceW);
            return b.ToMesh(meshName);
        }

        private static void AppendPegGearHubFlangeBolts(GhibliMeshBuilder b, float cx, int teeth, float faceW)
        {
            float pitchR = 0.5f * GearModuleM * teeth;
            float rootR = pitchR - 1.12f * GearModuleM;
            float innerR = Mathf.Max(0.095f, rootR - 0.085f);
            float rimBoltR = 0.5f * (innerR + rootR);

            for (int side = -1; side <= 1; side += 2)
            {
                // Forged-iron hub cheek plate + 8 hex hub-flange through-bolts
                float hubFaceX = cx + side * (faceW * 0.5f + 0.026f);
                AddHollowTube(b,
                    new Vector3(hubFaceX - side * 0.008f, 0f, 0f),
                    new Vector3(hubFaceX + side * 0.008f, 0f, 0f),
                    0.076f, 0.138f,
                    0.076f, 0.138f,
                    12,
                    ColForgedIron);

                for (int i = 0; i < 8; i++)
                {
                    float deg = i * 45f;
                    float rad = deg * Mathf.Deg2Rad;
                    Quaternion q = Quaternion.Euler(deg, 0f, 0f);
                    b.AddBox(
                        new Vector3(hubFaceX + side * 0.014f, Mathf.Cos(rad) * 0.114f, Mathf.Sin(rad) * 0.114f),
                        new Vector3(0.018f, 0.020f, 0.020f),
                        ColGroundSteelEdge,
                        q);
                }

                // Felloe rim-cheek clamp bolts if wooden gear rim sits cleanly outside hub flange
                if (rimBoltR > 0.165f)
                {
                    float rimFaceX = cx + side * (faceW * 0.5f + 0.007f);
                    int rimBolts = teeth >= 20 ? 8 : 6;
                    for (int r = 0; r < rimBolts; r++)
                    {
                        float deg = (r * 360f) / rimBolts + 22.5f;
                        float rad = deg * Mathf.Deg2Rad;
                        Quaternion rq = Quaternion.Euler(deg, 0f, 0f);
                        b.AddBox(
                            new Vector3(rimFaceX, Mathf.Cos(rad) * rimBoltR, Mathf.Sin(rad) * rimBoltR),
                            new Vector3(0.012f, 0.036f, 0.036f),
                            ColForgedIron,
                            rq);
                        b.AddBox(
                            new Vector3(rimFaceX + side * 0.011f, Mathf.Cos(rad) * rimBoltR, Mathf.Sin(rad) * rimBoltR),
                            new Vector3(0.016f, 0.020f, 0.020f),
                            ColGroundSteelEdge,
                            rq);
                    }
                }
            }
        }

        private static void AttachPowerhouseWave5MicroDetails(
            Transform root,
            PowerhouseCutawayRig rig,
            Material vcolMat,
            Func<Mesh, string, Mesh> save)
        {
            if (root == null) return;

            Transform interiorParent = rig.PowerhouseInteriorRoot != null ? rig.PowerhouseInteriorRoot : root;
            if (SharedGlbRigBinder.FindDeepChild(root, "PowerhouseTurbineHallMicroDetails") == null)
            {
                // Resolve exact Unity-space (-X glTFast) unit centers from bound FrancisRotors (H1=+31.8, H2=+5.4, H3=-21.0)
                float[] defaultXs = { 31.8f, 5.4f, -21.0f };
                Vector3[] unitCenters = new Vector3[3];
                for (int u = 0; u < 3; u++)
                {
                    if (rig.FrancisRotors != null && u < rig.FrancisRotors.Length && rig.FrancisRotors[u] != null)
                    {
                        Vector3 lp = rig.FrancisRotors[u].localPosition;
                        unitCenters[u] = new Vector3(lp.x, PowerhouseTerrazzoTopY, lp.z);
                    }
                    else
                    {
                        unitCenters[u] = new Vector3(defaultXs[u], PowerhouseTerrazzoTopY, 2.0f);
                    }
                }

                Mesh hallMicroMesh = save(
                    BuildPowerhouseTurbineHallMicroDetailsMesh(unitCenters),
                    "EVNPowerhouse_Wave5HallMicroDetails_Mesh");
                SpawnPart(
                    "PowerhouseTurbineHallMicroDetails",
                    hallMicroMesh,
                    vcolMat,
                    interiorParent,
                    Vector3.zero,
                    castShadows: true);
            }

            // 340T Overhead Bridge Crane Hook Block: Twin Pulley Sheaves + Black/Yellow Safety Chevrons + Ramshorn Hook
            if (SharedGlbRigBinder.FindDeepChild(root, "Crane340THookMicroDetails") == null)
            {
                Transform hookBlockTr = SharedGlbRigBinder.FindDeepChild(root, "HookBlock");
                Transform hookParent = hookBlockTr != null ? hookBlockTr : interiorParent;
                Vector3 hookLocalPos = hookBlockTr != null ? Vector3.zero : new Vector3(5.4f, 9.75f, 2.0f);
                Mesh hookMicroMesh = save(
                    BuildCrane340THookMicroDetailsMesh(),
                    "EVNPowerhouse_Crane340THookMicroDetails_Mesh");
                SpawnPart(
                    "Crane340THookMicroDetails",
                    hookMicroMesh,
                    vcolMat,
                    hookParent,
                    hookLocalPos,
                    castShadows: true);
            }
        }

        private static Mesh BuildPowerhouseTurbineHallMicroDetailsMesh(Vector3[] unitCenters)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            string[] unitLabels = { "H1", "H2", "H3" };
            // Clean cobalt-blue barrel bays between the 30-deg air-cooler grilles angled directly toward the cutaway camera (-6, 21.5, 38)
            float[] cutawayBayAnglesDeg = { -45.0f, -15.0f, 15.0f };

            for (int u = 0; u < 3; u++)
            {
                Vector3 uc = unitCenters[u];

                // 1. 3D Unit Identification Plaques (`H1`, `H2`, `H3`) on the 3 open-bore blue stator barrels:
                // Primary downstream plaque at 0 deg (+Z, mounted on steel stand-offs proud of the R=4.74m cooler grille)
                // + Secondary cutaway-camera-angled plaque flush on the clean R=4.54m cobalt-blue stator bay!
                AppendStatorUnitPlaque(b, uc, yawDeg: 0f, radiusM: 4.80f, centerY: 3.06f, widthM: 1.54f, heightM: 0.78f, unitLabels[u], includeStandoffs: true);
                AppendStatorUnitPlaque(b, uc, yawDeg: cutawayBayAnglesDeg[u], radiusM: 4.58f, centerY: 2.86f, widthM: 1.36f, heightM: 0.68f, unitLabels[u], includeStandoffs: false);

                // 2. Steel Diamond-Plate (`tôn nhám`) Inspection Walkways + Yellow Safety Stanchions around the R=4.92m turbine pit
                AppendTurbinePitDiamondWalkwayAndStanchions(b, uc);
            }

            // Inter-unit steel diamond-plate cable-trench inspection walkways linking H1 <-> H2 <-> H3
            for (int seg = 0; seg < 2; seg++)
            {
                float xA = unitCenters[seg].x;
                float xB = unitCenters[seg + 1].x;
                float xMin = Mathf.Min(xA, xB) + 6.26f;
                float xMax = Mathf.Max(xA, xB) - 6.26f;
                if (xMax > xMin + 0.5f)
                {
                    AppendLinearDiamondPlateWalkway(b, xMin, xMax, PowerhouseTerrazzoTopY, unitCenters[seg].z + 5.65f, widthZ: 1.12f);
                    AppendLinearDiamondPlateWalkway(b, xMin, xMax, PowerhouseTerrazzoTopY, unitCenters[seg].z, widthZ: 0.96f);
                }
            }

            // 3. Upstream Gallery Wall Fire-Extinguisher & Safety-Helmet PPE Stations (in open bays clear of SCADA desks & crane columns)
            AppendGallerySafetyPpeAndFireRack(b, new Vector3(0.20f, 1.34f, -15.78f));
            AppendGallerySafetyPpeAndFireRack(b, new Vector3(26.80f, 1.34f, -15.78f));

            return b.ToMesh("EVNPowerhouse_Wave5HallMicroDetails_Mesh");
        }

        private static void AppendStatorUnitPlaque(
            GhibliMeshBuilder b,
            Vector3 unitCenter,
            float yawDeg,
            float radiusM,
            float centerY,
            float widthM,
            float heightM,
            string unitCode,
            bool includeStandoffs)
        {
            Quaternion pRot = Quaternion.Euler(0f, yawDeg, 0f);
            Vector3 fwd = pRot * Vector3.forward;
            // Viewer outside stator looks in -fwd; in Unity LH space viewer's left-to-right axis is pRot * Vector3.left!
            Vector3 textRight = pRot * Vector3.left;
            Vector3 up = Vector3.up;
            Vector3 pCenter = new Vector3(unitCenter.x, centerY, unitCenter.z) + fwd * radiusM;

            if (includeStandoffs)
            {
                for (int sx = -1; sx <= 1; sx += 2)
                {
                    for (int sy = -1; sy <= 1; sy += 2)
                    {
                        Vector3 brkPos = pCenter - fwd * 0.14f + textRight * (sx * widthM * 0.36f) + up * (sy * heightM * 0.30f);
                        b.AddBox(brkPos, new Vector3(0.08f, 0.08f, 0.28f), ColForgedIron, pRot);
                    }
                }
            }

            // Forged gunmetal backing frame + safety-crimson trim + deep EVN navy enamel face
            b.AddBox(pCenter, new Vector3(widthM + 0.10f, heightM + 0.10f, 0.055f), ColDarkGunmetal, pRot);
            b.AddBox(pCenter + fwd * 0.018f, new Vector3(widthM + 0.03f, heightM + 0.03f, 0.042f), ColFireCrimson, pRot);
            b.AddBox(pCenter + fwd * 0.032f, new Vector3(widthM - 0.06f, heightM - 0.06f, 0.032f), ColEvnPlaqueNavy, pRot);

            // 4 Brass corner bolts
            for (int cx = -1; cx <= 1; cx += 2)
            {
                for (int cy = -1; cy <= 1; cy += 2)
                {
                    Vector3 boltPos = pCenter + fwd * 0.052f
                        + textRight * (cx * (widthM * 0.5f - 0.07f))
                        + up * (cy * (heightM * 0.5f - 0.07f));
                    b.AddBox(boltPos, new Vector3(0.042f, 0.042f, 0.026f), ColBrassAccent, pRot);
                }
            }

            // Upper gold safety accent bar + raised 3D relief unit code (`H1`, `H2`, `H3`) + `114MW` rating sub-plate
            b.AddBox(pCenter + fwd * 0.050f + up * (heightM * 0.34f), new Vector3(widthM * 0.80f, 0.034f, 0.018f), ColSafetyYellow, pRot);
            AppendReliefSignString(
                b,
                pCenter + fwd * 0.058f + up * 0.03f,
                pRot,
                textRight,
                unitCode,
                charHeight: heightM * 0.50f,
                strokeThick: 0.056f,
                reliefDepth: 0.042f,
                ColPlaqueCream);
            // Brass sub-badge bar at bottom of unit plaque (`114 MW`)
            Vector3 subPos = pCenter + fwd * 0.052f - up * (heightM * 0.32f);
            b.AddBox(subPos, new Vector3(widthM * 0.58f, heightM * 0.17f, 0.020f), ColBrassAccent, pRot);
            AppendReliefSignString(
                b,
                subPos + fwd * 0.014f,
                pRot,
                textRight,
                "114MW",
                charHeight: heightM * 0.11f,
                strokeThick: 0.018f,
                reliefDepth: 0.016f,
                ColHazardBlack);
        }

        private static void AppendTurbinePitDiamondWalkwayAndStanchions(GhibliMeshBuilder b, Vector3 unitCenter)
        {
            float floorY = unitCenter.y;
            const int sectors = 28;
            const float walkInnerR = 5.38f; // right outside the R=4.92..5.38m pit curb collar
            const float walkOuterR = 6.24f;
            const float plateH = 0.024f;

            // 1. Lower Pit-Perimeter Steel Diamond-Plate (`tôn nhám`) Inspection Walkway Ring
            for (int i = 0; i < sectors; i++)
            {
                float a0 = (i * 360f) / sectors;
                float a1 = ((i + 1) * 360f) / sectors;
                float midDeg = 0.5f * (a0 + a1);
                float midRad = midDeg * Mathf.Deg2Rad;
                Quaternion sRot = Quaternion.Euler(0f, midDeg, 0f);

                float rMid = 0.5f * (walkInnerR + walkOuterR);
                float radialW = walkOuterR - walkInnerR;
                float chordW = 2f * rMid * Mathf.Sin(Mathf.PI / sectors) + 0.03f;
                Vector3 platePos = new Vector3(
                    unitCenter.x + Mathf.Sin(midRad) * rMid,
                    floorY + plateH * 0.5f,
                    unitCenter.z + Mathf.Cos(midRad) * rMid);

                b.AddBox(platePos, new Vector3(chordW, plateH, radialW), ColCheckerPlate, sRot);
                // Beveled dark gunmetal inner/outer anti-trip trim + expansion joint seam
                b.AddBox(
                    new Vector3(unitCenter.x + Mathf.Sin(midRad) * (walkOuterR + 0.025f), floorY + plateH * 0.42f, unitCenter.z + Mathf.Cos(midRad) * (walkOuterR + 0.025f)),
                    new Vector3(chordW + 0.02f, plateH * 0.84f, 0.055f),
                    ColDarkGunmetal,
                    sRot);

                // Raised 3D 45-degree silver-glint diamond checker treads (`vân tôn nhám quả trám`)
                for (int r = -1; r <= 1; r++)
                {
                    for (int c = -1; c <= 1; c += 2)
                    {
                        Quaternion lozRot = sRot * Quaternion.Euler(0f, (r % 2 == 0) ? 42f : -42f, 0f);
                        Vector3 lozOff = sRot * new Vector3(c * chordW * 0.24f, plateH * 0.5f + 0.004f, r * radialW * 0.27f);
                        b.AddBox(platePos + lozOff, new Vector3(0.045f, 0.008f, 0.145f), ColCheckerGlint, lozRot);
                    }
                }
            }

            // 2. Upper Stator-Crown Steel Diamond-Plate Inspection Deck Ring (y = 4.28m, R = 3.84..4.48m)
            const float crownY = 4.282f;
            const int crownSectors = 24;
            for (int i = 0; i < crownSectors; i++)
            {
                float midDeg = (i + 0.5f) * (360f / crownSectors);
                float midRad = midDeg * Mathf.Deg2Rad;
                Quaternion cRot = Quaternion.Euler(0f, midDeg, 0f);
                const float rMid = 4.16f;
                float chordW = 2f * rMid * Mathf.Sin(Mathf.PI / crownSectors) + 0.02f;
                Vector3 cPos = new Vector3(unitCenter.x + Mathf.Sin(midRad) * rMid, crownY + 0.010f, unitCenter.z + Mathf.Cos(midRad) * rMid);
                b.AddBox(cPos, new Vector3(chordW, 0.020f, 0.62f), ColCheckerPlate, cRot);
                for (int d = -1; d <= 1; d += 2)
                {
                    Vector3 dOff = cRot * new Vector3(d * chordW * 0.22f, 0.013f, d * 0.14f);
                    b.AddBox(cPos + dOff, new Vector3(0.038f, 0.007f, 0.12f), ColCheckerGlint, cRot * Quaternion.Euler(0f, 45f, 0f));
                }
            }

            // 3. Yellow Pit-Perimeter Safety Stanchions, Kick-Toe-Board & Double Tubular Handrails (R = 5.34m)
            // Continuous 288-deg safety barrier from -132 deg through 0 (+Z front) to +156 deg, leaving clean access
            // openings for the spiral stator stairway (-148 deg in Unity LH) and upstream IPB busducts (180 deg).
            const float railR = 5.34f;
            const float startDeg = -132.0f;
            const float endDeg = 156.0f;
            const int stanchionCount = 19;
            const float postH = 1.06f;

            for (int s = 0; s < stanchionCount; s++)
            {
                float u = s / (float)(stanchionCount - 1);
                float deg = Mathf.Lerp(startDeg, endDeg, u);
                float rad = deg * Mathf.Deg2Rad;
                Quaternion pRot = Quaternion.Euler(0f, deg, 0f);
                Vector3 baseP = new Vector3(unitCenter.x + Mathf.Sin(rad) * railR, floorY, unitCenter.z + Mathf.Cos(rad) * railR);

                // Bolted flanged gunmetal baseplate + tubular yellow stanchion + spherical rail saddle cap
                b.AddBox(baseP + Vector3.up * 0.016f, new Vector3(0.15f, 0.032f, 0.15f), ColDarkGunmetal, pRot);
                for (int bx = -1; bx <= 1; bx += 2)
                {
                    for (int bz = -1; bz <= 1; bz += 2)
                    {
                        b.AddBox(baseP + pRot * new Vector3(bx * 0.052f, 0.036f, bz * 0.052f), new Vector3(0.020f, 0.016f, 0.020f), ColGroundSteelEdge, pRot);
                    }
                }
                AddCyl(b, baseP + Vector3.up * 0.03f, baseP + Vector3.up * postH, 0.034f, 0.032f, 8, ColSafetyYellow);
                b.AddBox(baseP + Vector3.up * (postH + 0.022f), new Vector3(0.076f, 0.048f, 0.076f), ColSafetyYellow, pRot);

                if (s < stanchionCount - 1)
                {
                    float nextDeg = Mathf.Lerp(startDeg, endDeg, (s + 1) / (float)(stanchionCount - 1));
                    float nextRad = nextDeg * Mathf.Deg2Rad;
                    Vector3 nextP = new Vector3(unitCenter.x + Mathf.Sin(nextRad) * railR, floorY, unitCenter.z + Mathf.Cos(nextRad) * railR);
                    Vector3 midXZ = 0.5f * (baseP + nextP);
                    float segLen = Vector3.Distance(baseP, nextP) + 0.02f;
                    Quaternion chordRot = Quaternion.Euler(0f, 0.5f * (deg + nextDeg), 0f);

                    // Yellow steel kick-plate toe-board (with black hazard stripe) + mid-rail + top handrail
                    b.AddBox(new Vector3(midXZ.x, floorY + 0.085f, midXZ.z), new Vector3(segLen, 0.13f, 0.022f), ColSafetyYellow, chordRot);
                    b.AddBox(new Vector3(midXZ.x, floorY + 0.135f, midXZ.z), new Vector3(segLen, 0.028f, 0.026f), ColHazardBlack, chordRot);
                    AddCyl(b, baseP + Vector3.up * 0.56f, nextP + Vector3.up * 0.56f, 0.022f, 0.022f, 6, ColSafetyYellow);
                    AddCyl(b, baseP + Vector3.up * postH, nextP + Vector3.up * postH, 0.028f, 0.028f, 8, ColSafetyYellow);
                }
            }
        }

        private static void AppendLinearDiamondPlateWalkway(
            GhibliMeshBuilder b,
            float xMin,
            float xMax,
            float floorY,
            float centerZ,
            float widthZ)
        {
            float spanX = xMax - xMin;
            float midX = 0.5f * (xMin + xMax);
            const float plateH = 0.022f;
            b.AddBox(new Vector3(midX, floorY + plateH * 0.5f, centerZ), new Vector3(spanX, plateH, widthZ), ColCheckerPlate);
            for (int sz = -1; sz <= 1; sz += 2)
            {
                b.AddBox(new Vector3(midX, floorY + plateH * 0.45f, centerZ + sz * (widthZ * 0.5f + 0.025f)), new Vector3(spanX, plateH * 0.9f, 0.05f), ColSafetyYellow);
            }
            int panels = Mathf.Max(2, Mathf.RoundToInt(spanX / 1.15f));
            float stepX = spanX / panels;
            for (int p = 0; p < panels; p++)
            {
                float px = xMin + (p + 0.5f) * stepX;
                b.AddBox(new Vector3(px - stepX * 0.5f, floorY + plateH + 0.002f, centerZ), new Vector3(0.022f, 0.004f, widthZ - 0.04f), ColDarkGunmetal);
                for (int rz = -1; rz <= 1; rz += 2)
                {
                    Quaternion lozQ = Quaternion.Euler(0f, (p + (rz > 0 ? 1 : 0)) % 2 == 0 ? 42f : -42f, 0f);
                    b.AddBox(new Vector3(px, floorY + plateH + 0.004f, centerZ + rz * widthZ * 0.24f), new Vector3(0.15f, 0.008f, 0.044f), ColCheckerGlint, lozQ);
                }
            }
        }

        private static void AppendGallerySafetyPpeAndFireRack(GhibliMeshBuilder b, Vector3 stationBase)
        {
            // Upstream gallery inner wall faces +Z (z = -15.78f, floor y = 1.34f)
            Quaternion rot = Quaternion.identity;
            Vector3 textRight = Vector3.left;

            // Cream/crimson emergency PPE & Fire-Fighting wall board (`AN TOÀN - PCCC`)
            Vector3 boardCenter = stationBase + new Vector3(0f, 1.38f, 0.04f);
            b.AddBox(boardCenter, new Vector3(2.24f, 1.72f, 0.06f), ColPlaqueCream);
            b.AddBox(boardCenter + new Vector3(0f, 0.73f, 0.02f), new Vector3(2.26f, 0.26f, 0.05f), ColFireCrimson);
            b.AddBox(boardCenter + new Vector3(0f, -0.81f, 0.02f), new Vector3(2.26f, 0.10f, 0.05f), ColSafetyYellow);
            AppendReliefSignString(
                b,
                boardCenter + new Vector3(0f, 0.73f, 0.052f),
                rot,
                textRight,
                "PCCC",
                charHeight: 0.14f,
                strokeThick: 0.024f,
                reliefDepth: 0.020f,
                ColPlaqueCream);

            // Upper steel helmet shelf + 4 Domed EVN Safety Hard Hats (3 yellow operator helmets + 1 white chief-engineer helmet)
            float hatY = stationBase.y + 1.66f;
            b.AddBox(new Vector3(stationBase.x, hatY - 0.05f, stationBase.z + 0.18f), new Vector3(1.92f, 0.036f, 0.28f), ColForgedIron);
            for (int h = 0; h < 4; h++)
            {
                float hx = stationBase.x - 0.69f + h * 0.46f;
                float hz = stationBase.z + 0.20f;
                Color32 shellCol = (h == 0) ? ColPlaqueCream : ColSafetyYellow;
                // Hard-hat brim + front visor bill + multi-tier domed crown + central ridge rib + EVN front badge + chin-strap
                AddCyl(b, new Vector3(hx, hatY - 0.02f, hz), new Vector3(hx, hatY + 0.012f, hz), 0.148f, 0.142f, 12, shellCol);
                b.AddBox(new Vector3(hx, hatY - 0.005f, hz + 0.125f), new Vector3(0.16f, 0.022f, 0.085f), shellCol, Quaternion.Euler(8f, 0f, 0f));
                AddCyl(b, new Vector3(hx, hatY + 0.01f, hz), new Vector3(hx, hatY + 0.095f, hz), 0.132f, 0.106f, 12, shellCol);
                AddCyl(b, new Vector3(hx, hatY + 0.092f, hz), new Vector3(hx, hatY + 0.145f, hz), 0.106f, 0.048f, 10, shellCol);
                b.AddBox(new Vector3(hx, hatY + 0.115f, hz), new Vector3(0.036f, 0.075f, 0.22f), shellCol);
                b.AddBox(new Vector3(hx, hatY + 0.065f, hz + 0.125f), new Vector3(0.052f, 0.048f, 0.016f), ColFireCrimson);
                b.AddBox(new Vector3(hx, hatY - 0.075f, hz + 0.02f), new Vector3(0.18f, 0.09f, 0.016f), ColHazardBlack);
            }

            // 2 Hanging Hi-Vis Orange Reflective Safety Vests on Left Half (`x - 0.62`, `x - 0.18`)
            for (int v = 0; v < 2; v++)
            {
                float vx = stationBase.x + 0.44f + v * 0.42f;
                float vy = stationBase.y + 1.06f;
                float vz = stationBase.z + 0.11f;
                b.AddBox(new Vector3(vx, vy + 0.26f, vz), new Vector3(0.24f, 0.024f, 0.04f), ColForgedIron);
                b.AddBox(new Vector3(vx, vy, vz + 0.02f), new Vector3(0.32f, 0.48f, 0.048f), ColHiVisOrange);
                // Silver retro-reflective horizontal & vertical safety stripes
                b.AddBox(new Vector3(vx, vy - 0.06f, vz + 0.046f), new Vector3(0.325f, 0.038f, 0.008f), ColReflectiveSilver);
                b.AddBox(new Vector3(vx, vy - 0.15f, vz + 0.046f), new Vector3(0.325f, 0.038f, 0.008f), ColReflectiveSilver);
                for (int sv = -1; sv <= 1; sv += 2)
                {
                    b.AddBox(new Vector3(vx + sv * 0.085f, vy + 0.08f, vz + 0.046f), new Vector3(0.036f, 0.26f, 0.008f), ColReflectiveSilver);
                }
            }

            // Twin Crimson CO2 / Dry-Powder Fire Extinguishers on Steel Wall Cradle + Fire-Alarm Bell
            b.AddBox(new Vector3(stationBase.x - 0.48f, stationBase.y + 0.44f, stationBase.z + 0.18f), new Vector3(0.96f, 0.05f, 0.28f), ColFireCrimson);
            for (int ext = 0; ext < 2; ext++)
            {
                float ex = stationBase.x - 0.70f + ext * 0.44f;
                float ey = stationBase.y + 0.47f;
                float ez = stationBase.z + 0.20f;
                // Crimson pressure cylinder + domed shoulder + black base boot + white inspection label
                AddCyl(b, new Vector3(ex, ey, ez), new Vector3(ex, ey + 0.08f, ez), 0.106f, 0.106f, 12, ColHazardBlack);
                AddCyl(b, new Vector3(ex, ey + 0.07f, ez), new Vector3(ex, ey + 0.62f, ez), 0.102f, 0.102f, 12, ColFireCrimson);
                AddCyl(b, new Vector3(ex, ey + 0.62f, ez), new Vector3(ex, ey + 0.72f, ez), 0.100f, 0.036f, 10, ColFireCrimson);
                b.AddBox(new Vector3(ex, ey + 0.38f, ez + 0.098f), new Vector3(0.11f, 0.20f, 0.016f), ColPlaqueCream);
                b.AddBox(new Vector3(ex, ey + 0.32f, ez - 0.05f), new Vector3(0.22f, 0.036f, 0.14f), ColForgedIron);

                // Brass valve head + squeeze lever + round pressure gauge + black hose + flared CO2 discharge horn
                AddCyl(b, new Vector3(ex, ey + 0.72f, ez), new Vector3(ex, ey + 0.80f, ez), 0.032f, 0.028f, 8, ColBrassAccent);
                b.AddBox(new Vector3(ex - 0.045f, ey + 0.81f, ez), new Vector3(0.13f, 0.020f, 0.026f), ColForgedIron, Quaternion.Euler(0f, 0f, 14f));
                AddCyl(b, new Vector3(ex, ey + 0.76f, ez + 0.034f), new Vector3(ex, ey + 0.76f, ez + 0.058f), 0.028f, 0.028f, 8, ColPlaqueCream);
                AddCyl(b, new Vector3(ex + 0.05f, ey + 0.74f, ez + 0.02f), new Vector3(ex + 0.12f, ey + 0.36f, ez + 0.05f), 0.018f, 0.018f, 6, ColHazardBlack);
                AddCyl(b, new Vector3(ex + 0.12f, ey + 0.36f, ez + 0.05f), new Vector3(ex + 0.14f, ey + 0.16f, ez + 0.08f), 0.022f, 0.056f, 8, ColHazardBlack);
            }

            // Crimson emergency fire-alarm gong bell + manual pull call-point box
            Vector3 bellPos = stationBase + new Vector3(0.86f, 1.88f, 0.09f);
            AddCyl(b, bellPos - Vector3.forward * 0.02f, bellPos + Vector3.forward * 0.05f, 0.11f, 0.095f, 12, ColFireCrimson);
            b.AddBox(bellPos + Vector3.forward * 0.06f, new Vector3(0.032f, 0.032f, 0.024f), ColBrassAccent);
            b.AddBox(stationBase + new Vector3(0.86f, 1.32f, 0.09f), new Vector3(0.14f, 0.16f, 0.06f), ColFireCrimson);
        }

        private static Mesh BuildCrane340THookMicroDetailsMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // HookBlock in evn_powerhouse_342mw.glb has a plain 1.62 x 0.92 x 1.14 yellow box at (0,0,0)
            // and 4 hoist wire-ropes entering at (±0.58, +0.42, ±0.38).
            // 1. Twin Grooved R = 0.44m Forged-Steel Pulley Sheaves at z = ±0.38f, y = +0.34f (axle along Z, cable groove at x = ±0.58m!)
            for (int sz = -1; sz <= 1; sz += 2)
            {
                float sheaveZ = sz * 0.38f;
                const float sheaveY = 0.36f;
                // Outer forged rim cheeks + recessed dark cable groove + brass hub bushing
                for (int cheek = -1; cheek <= 1; cheek += 2)
                {
                    float cz = sheaveZ + cheek * 0.068f;
                    AddCyl(b,
                        new Vector3(0f, sheaveY, cz - 0.018f),
                        new Vector3(0f, sheaveY, cz + 0.018f),
                        0.58f, 0.58f, 18, ColForgedIron);
                }
                AddCyl(b,
                    new Vector3(0f, sheaveY, sheaveZ - 0.052f),
                    new Vector3(0f, sheaveY, sheaveZ + 0.052f),
                    0.51f, 0.51f, 16, ColDarkGunmetal);
                // Upper steel sheave shroud hood leaving entry slots for the (±0.58, 0.42, ±0.38) hoist ropes
                b.AddBox(new Vector3(0f, sheaveY + 0.48f, sheaveZ), new Vector3(0.76f, 0.14f, 0.22f), ColSafetyYellow);
            }
            // Through-axle pin + protruding brass grease-cap bearings on front/back (+Z/-Z) faces
            AddCyl(b, new Vector3(0f, 0.36f, -0.66f), new Vector3(0f, 0.36f, 0.66f), 0.12f, 0.12f, 12, ColForgedIron);
            for (int sz = -1; sz <= 1; sz += 2)
            {
                AddCyl(b, new Vector3(0f, 0.36f, sz * 0.64f), new Vector3(0f, 0.36f, sz * 0.71f), 0.16f, 0.14f, 10, ColBrassAccent);
                for (int bolt = 0; bolt < 6; bolt++)
                {
                    float ang = bolt * (Mathf.PI / 3f);
                    b.AddBox(
                        new Vector3(Mathf.Cos(ang) * 0.115f, 0.36f + Mathf.Sin(ang) * 0.115f, sz * 0.72f),
                        new Vector3(0.026f, 0.026f, 0.020f),
                        ColGroundSteelEdge);
                }
            }

            // 2. Painted Black/Yellow Diagonal Safety Chevrons across both Front/Back (±Z) Cheeks & Side (±X) End-Plates
            // Proud side cheek casings (1.68 x 0.96 x 1.18 envelopes the plain 1.62 x 0.92 x 1.14 box cleanly without z-fighting)
            b.AddBox(Vector3.zero, new Vector3(1.66f, 0.94f, 1.17f), ColSafetyYellow);
            for (int sz = -1; sz <= 1; sz += 2)
            {
                float zFace = sz * 0.602f;
                // Top & bottom forged steel bumper flanges
                b.AddBox(new Vector3(0f, 0.45f, zFace), new Vector3(1.70f, 0.07f, 0.04f), ColDarkGunmetal);
                b.AddBox(new Vector3(0f, -0.45f, zFace), new Vector3(1.70f, 0.07f, 0.04f), ColDarkGunmetal);

                // Symmetric V-Chevron black hazard stripes on left & right wings of the ±Z cheek plate
                for (int side = -1; side <= 1; side += 2)
                {
                    for (int st = 0; st < 3; st++)
                    {
                        float sx = side * (0.26f + st * 0.23f);
                        Quaternion chevRot = Quaternion.Euler(0f, 0f, side * 38f);
                        b.AddBox(new Vector3(sx, -0.04f, zFace), new Vector3(0.115f, 0.74f, 0.026f), ColHazardBlack, chevRot);
                    }
                }

                // Central `340T` Safe-Working-Load 3D relief badge on both ±Z faces
                Quaternion pRot = sz > 0 ? Quaternion.identity : Quaternion.Euler(0f, 180f, 0f);
                Vector3 fwd = pRot * Vector3.forward;
                Vector3 textRight = pRot * Vector3.left;
                Vector3 badgePos = new Vector3(0f, -0.10f, sz * 0.618f);
                b.AddBox(badgePos, new Vector3(0.62f, 0.26f, 0.028f), ColDarkGunmetal, pRot);
                b.AddBox(badgePos + fwd * 0.012f, new Vector3(0.56f, 0.21f, 0.018f), ColFireCrimson, pRot);
                AppendReliefSignString(
                    b,
                    badgePos + fwd * 0.024f,
                    pRot,
                    textRight,
                    "340T",
                    charHeight: 0.13f,
                    strokeThick: 0.024f,
                    reliefDepth: 0.020f,
                    ColPlaqueCream);
            }

            // Diagonal black hazard stripes on ±X end plates too (clearly visible from oblique cutaway angles!)
            for (int sx = -1; sx <= 1; sx += 2)
            {
                float xFace = sx * 0.842f;
                for (int st = -2; st <= 2; st++)
                {
                    Quaternion endChev = Quaternion.Euler(sx * 38f, 0f, 0f);
                    b.AddBox(new Vector3(xFace, -0.02f, st * 0.21f), new Vector3(0.026f, 0.68f, 0.105f), ColHazardBlack, endChev);
                }
            }

            // 3. Forged Thrust-Bearing Swivel Trunnion Collar + Twin-Horn Heavy Ramshorn Hook & Safety Latches
            AddCyl(b, new Vector3(0f, -0.62f, 0f), new Vector3(0f, -0.46f, 0f), 0.24f, 0.28f, 12, ColForgedIron);
            AddCyl(b, new Vector3(0f, -0.68f, 0f), new Vector3(0f, -0.60f, 0f), 0.19f, 0.22f, 10, ColBrassAccent);
            AddCyl(b, new Vector3(0f, -1.04f, 0f), new Vector3(0f, -0.66f, 0f), 0.145f, 0.165f, 10, ColForgedIron);
            // Symmetrical twin-horn 340T ramshorn saddle + spring-loaded safety keeper latches
            for (int horn = -1; horn <= 1; horn += 2)
            {
                AddCyl(b,
                    new Vector3(0f, -1.04f, 0f),
                    new Vector3(horn * 0.34f, -1.24f, 0f),
                    0.135f, 0.115f, 10, ColForgedIron);
                AddCyl(b,
                    new Vector3(horn * 0.34f, -1.24f, 0f),
                    new Vector3(horn * 0.56f, -1.02f, 0f),
                    0.115f, 0.068f, 8, ColForgedIron);
                AddCyl(b,
                    new Vector3(horn * 0.56f, -1.02f, 0f),
                    new Vector3(horn * 0.48f, -0.86f, 0f),
                    0.068f, 0.038f, 8, ColGroundSteelEdge);
                // Yellow spring safety latch bar bridging shank to horn tip
                b.AddBox(
                    new Vector3(horn * 0.29f, -0.84f, 0f),
                    new Vector3(0.36f, 0.034f, 0.042f),
                    ColSafetyYellow,
                    Quaternion.Euler(0f, 0f, -horn * 18f));
            }

            return b.ToMesh("EVNPowerhouse_Crane340THookMicroDetails_Mesh");
        }

        private static void AppendReliefSignString(
            GhibliMeshBuilder b,
            Vector3 center,
            Quaternion rot,
            Vector3 textRight,
            string text,
            float charHeight,
            float strokeThick,
            float reliefDepth,
            Color32 col)
        {
            if (string.IsNullOrEmpty(text)) return;
            float charWidth = charHeight * 0.64f;
            float step = charWidth + charHeight * 0.22f;
            float startOffset = -0.5f * (text.Length - 1) * step;
            Vector3 up = rot * Vector3.up;

            for (int i = 0; i < text.Length; i++)
            {
                Vector3 glyphCenter = center + textRight * (startOffset + i * step);
                AppendGlyphRelief(b, glyphCenter, rot, textRight, up, text[i], charWidth, charHeight, strokeThick, reliefDepth, col);
            }
        }

        private static void AppendGlyphRelief(
            GhibliMeshBuilder b,
            Vector3 c,
            Quaternion rot,
            Vector3 rDir,
            Vector3 uDir,
            char ch,
            float w,
            float h,
            float t,
            float d,
            Color32 col)
        {
            float hw = w * 0.5f;
            float hh = h * 0.5f;
            switch (char.ToUpperInvariant(ch))
            {
                case 'H':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, -hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw, -hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, 0f, hw, 0f, t, d, col);
                    break;
                case '1':
                    AddGlyphSeg(b, c, rot, rDir, uDir, 0f, -hh, 0f, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw * 0.55f, hh * 0.58f, 0f, hh, t * 0.9f, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw * 0.65f, -hh, hw * 0.65f, -hh, t * 0.9f, d, col);
                    break;
                case '2':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw, 0f, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, 0f, hw, 0f, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, -hw, 0f, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, hw, -hh, t, d, col);
                    break;
                case '3':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw * 0.25f, 0f, hw, 0f, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, hw, -hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw, -hh, hw, hh, t, d, col);
                    break;
                case '4':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, 0f, -hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, 0f, hw, 0f, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw * 0.55f, -hh, hw * 0.55f, hh, t, d, col);
                    break;
                case '0':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, -hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw, -hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, hw, -hh, t, d, col);
                    break;
                case 'T':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, 0f, -hh, 0f, hh, t, d, col);
                    break;
                case 'M':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, -hw, hh, t * 0.85f, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw, -hh, hw, hh, t * 0.85f, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, 0f, -hh * 0.1f, t * 0.8f, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, 0f, -hh * 0.1f, hw, hh, t * 0.8f, d, col);
                    break;
                case 'W':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, -hw * 0.5f, -hh, t * 0.85f, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw * 0.5f, -hh, 0f, hh * 0.15f, t * 0.8f, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, 0f, hh * 0.15f, hw * 0.5f, -hh, t * 0.8f, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw * 0.5f, -hh, hw, hh, t * 0.85f, d, col);
                    break;
                case 'P':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, -hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, 0f, hw, 0f, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, hw, 0f, hw, hh, t, d, col);
                    break;
                case 'C':
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, -hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, hh, hw, hh, t, d, col);
                    AddGlyphSeg(b, c, rot, rDir, uDir, -hw, -hh, hw, -hh, t, d, col);
                    break;
            }
        }

        private static void AddGlyphSeg(
            GhibliMeshBuilder b,
            Vector3 origin,
            Quaternion plaqueRot,
            Vector3 rDir,
            Vector3 uDir,
            float x0,
            float y0,
            float x1,
            float y1,
            float thick,
            float depth,
            Color32 col)
        {
            float dx = x1 - x0;
            float dy = y1 - y0;
            float len = Mathf.Sqrt(dx * dx + dy * dy) + thick * 0.65f;
            float mx = 0.5f * (x0 + x1);
            float my = 0.5f * (y0 + y1);
            Vector3 pos = origin + rDir * mx + uDir * my;
            // Since rDir = plaqueRot * Vector3.left (-X local), an angle in (rDir, uDir) rotates around local +Z by -atan2(dy, dx)
            float angDeg = Mathf.Atan2(dy, dx) * Mathf.Rad2Deg;
            Quaternion segRot = plaqueRot * Quaternion.Euler(0f, 0f, -angDeg);
            b.AddBox(pos, new Vector3(len, thick, depth), col, segRot);
        }

        private static void AddCyl(
            GhibliMeshBuilder b,
            Vector3 p0,
            Vector3 p1,
            float r0,
            float r1,
            int segments,
            Color32 col)
        {
            Vector3 d = p1 - p0;
            float len = d.magnitude;
            if (len <= 1e-4f || segments < 3) return;
            Quaternion q = Quaternion.FromToRotation(Vector3.up, d / len);
            b.AddCylinderY(p0, len, r0, r1, segments, col, q, capTop: true);
            if (r0 > 0.005f)
            {
                Vector3 down = q * Vector3.down;
                for (int i = 0; i < segments; i++)
                {
                    float a0 = (Mathf.PI * 2f * i) / segments;
                    float a1 = (Mathf.PI * 2f * (i + 1)) / segments;
                    Vector3 v0 = p0 + q * new Vector3(Mathf.Cos(a0) * r0, 0f, Mathf.Sin(a0) * r0);
                    Vector3 v1 = p0 + q * new Vector3(Mathf.Cos(a1) * r0, 0f, Mathf.Sin(a1) * r0);
                    b.AddTri(p0, v1, v0, col, down);
                }
            }
        }

        private static void AddHollowTube(
            GhibliMeshBuilder b,
            Vector3 p0,
            Vector3 p1,
            float inR0,
            float outR0,
            float inR1,
            float outR1,
            int segments,
            Color32 col)
        {
            Vector3 d = p1 - p0;
            float len = d.magnitude;
            if (len <= 1e-4f || segments < 3) return;
            Quaternion q = Quaternion.FromToRotation(Vector3.up, d / len);
            Vector3 up = q * Vector3.up;
            Vector3 down = q * Vector3.down;

            for (int i = 0; i < segments; i++)
            {
                float a0 = (Mathf.PI * 2f * i) / segments;
                float a1 = (Mathf.PI * 2f * (i + 1)) / segments;
                float aMid = 0.5f * (a0 + a1);
                Vector3 radOut = q * new Vector3(Mathf.Cos(aMid), 0f, Mathf.Sin(aMid));

                Vector3 ob0 = p0 + q * new Vector3(Mathf.Cos(a0) * outR0, 0f, Mathf.Sin(a0) * outR0);
                Vector3 ob1 = p0 + q * new Vector3(Mathf.Cos(a1) * outR0, 0f, Mathf.Sin(a1) * outR0);
                Vector3 ot1 = p0 + q * new Vector3(Mathf.Cos(a1) * outR1, len, Mathf.Sin(a1) * outR1);
                Vector3 ot0 = p0 + q * new Vector3(Mathf.Cos(a0) * outR1, len, Mathf.Sin(a0) * outR1);

                Vector3 ib0 = p0 + q * new Vector3(Mathf.Cos(a0) * inR0, 0f, Mathf.Sin(a0) * inR0);
                Vector3 ib1 = p0 + q * new Vector3(Mathf.Cos(a1) * inR0, 0f, Mathf.Sin(a1) * inR0);
                Vector3 it1 = p0 + q * new Vector3(Mathf.Cos(a1) * inR1, len, Mathf.Sin(a1) * inR1);
                Vector3 it0 = p0 + q * new Vector3(Mathf.Cos(a0) * inR1, len, Mathf.Sin(a0) * inR1);

                b.AddQuad(ob0, ob1, ot1, ot0, col, radOut);
                b.AddQuad(ib1, ib0, it0, it1, col, -radOut);
                b.AddQuad(it0, it1, ot1, ot0, col, up);
                b.AddQuad(ob0, ob1, ib1, ib0, col, down);
            }
        }

        // =====================================================================
        // 4. TIER-3 ZERO-GC PARTICLE POOLS & BIND HELPERS
        // =====================================================================

        private static Transform FindFirst(Transform root, string canonicalName, string legacyName)
        {
            Transform hit = SharedGlbRigBinder.FindDeepChild(root, canonicalName);
            return hit != null ? hit : SharedGlbRigBinder.FindDeepChild(root, legacyName);
        }

        private static Material CreateVertexColorParticleMaterial(Material fallbackTemplate)
        {
            Shader gouache = Shader.Find("FreeGuy/GhibliGouacheLit");
            if (gouache == null && fallbackTemplate != null) gouache = fallbackTemplate.shader;
            if (gouache == null) gouache = Shader.Find("Universal Render Pipeline/Lit");
            Material mat = new Material(gouache)
            {
                name = "Mat_TayForge_Particles",
                enableInstancing = false
            };
            if (mat.HasProperty("_UseVertexColorAlbedo")) mat.SetFloat("_UseVertexColorAlbedo", 1.0f);
            if (mat.HasProperty("_Roughness")) mat.SetFloat("_Roughness", 0.84f);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0.02f);
            return mat;
        }

        private static Mesh BuildForgeSparkMoteMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            const float halfW = 0.024f;
            const float tipY = 0.115f;
            const float tailY = -0.115f;

            Vector3 top = new Vector3(0f, tipY, 0f);
            Vector3 bot = new Vector3(0f, tailY, 0f);
            Vector3 lx = new Vector3(-halfW, 0.015f, 0f);
            Vector3 rx = new Vector3( halfW, 0.015f, 0f);
            Vector3 lz = new Vector3(0f, 0.015f, -halfW);
            Vector3 rz = new Vector3(0f, 0.015f,  halfW);

            b.AddShadedTri(lx, top, rx, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.back);
            b.AddShadedTri(lx, rx, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.back);
            b.AddShadedTri(rx, top, lx, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.forward);
            b.AddShadedTri(rx, lx, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.forward);

            b.AddShadedTri(lz, top, rz, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.left);
            b.AddShadedTri(lz, rz, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.left);
            b.AddShadedTri(rz, top, lz, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.right);
            b.AddShadedTri(rz, lz, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.right);

            b.AddBox(new Vector3(0f, 0.015f, 0f), new Vector3(0.022f, 0.075f, 0.022f), ColSparkGold);
            return b.ToMesh("TayForge_SparkMote_Mesh");
        }

        private static Mesh BuildSawdustPuffMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(Vector3.zero, new Vector3(0.052f, 0.042f, 0.052f), ColSawdustGold, Quaternion.Euler(25f, 35f, 15f));
            return b.ToMesh("TayMill_SawdustPuff_Mesh");
        }

        private static GameObject SpawnPart(
            string name,
            Mesh mesh,
            Material mat,
            Transform parent,
            Vector3 localPos,
            bool addCollider = false,
            bool castShadows = true)
        {
            GameObject go = new GameObject(name);
            if (parent != null)
            {
                go.transform.SetParent(parent, worldPositionStays: false);
            }
            go.transform.localPosition = localPos;
            MeshFilter mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;
            MeshRenderer mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.SetPropertyBlock(null);
            mr.shadowCastingMode = castShadows
                ? UnityEngine.Rendering.ShadowCastingMode.On
                : UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = true;
            if (addCollider && mesh != null)
            {
                MeshCollider mc = go.AddComponent<MeshCollider>();
                mc.sharedMesh = mesh;
            }
            return go;
        }
    }
}
