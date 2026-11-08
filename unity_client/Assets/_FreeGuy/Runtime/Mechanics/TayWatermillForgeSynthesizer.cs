using System;
using System.Collections.Generic;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Mechanics
{
    /// <summary>
    /// Typed references to all articulated mechanical &amp; cutaway Transforms inside the synthesized
    /// Tày Watermill Sawmill &amp; Trip-Hammer Forge compound.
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
        public Transform[] ForgeSparks = Array.Empty<Transform>();
        public MeshRenderer[] ForgeSparkRenderers = Array.Empty<MeshRenderer>();
        public Transform[] SawdustPuffs = Array.Empty<Transform>();
    }

    /// <summary>
    /// Typed references to the EVN 3x114 MW Powerhouse Cutaway Roof Hatch &amp; 3 Spinning Francis Generator Spider Rotors.
    /// </summary>
    [Serializable]
    public sealed class PowerhouseCutawayRig
    {
        public GameObject RootObject;
        public Transform CutawayRoofHatch;
        public Transform CutawayLowerFrontShutter;
        public Transform[] FrancisRotors = Array.Empty<Transform>();
    }

    /// <summary>
    /// Synthesizes authentic Studio Ghibli / Hayao Miyazaki mechanical craft &amp; inspectable [C] cutaway architecture:
    /// 1. Riverside Tày Watermill Sawmill &amp; Cam-Drop Trip-Hammer Forge seated near (-492, 42.6, -380) with -6.5m stone/timber pilings.
    /// 2. EVN 3x114 MW Hydroelectric Powerhouse Cutaway Roof Hatch, hollow terrazzo turbine hall &amp; 3 spinning Francis spider rotors.
    /// Every mesh uses GhibliMeshBuilder with 100% outward left-handed Unity winding.
    /// </summary>
    public static class TayWatermillForgeSynthesizer
    {
        // Placement defaults along downstream Sông Gâm bank (dry rising SE bank at -Z, open 42.0m river at +Z/-X)
        public static readonly Vector3 DefaultMillWorldPosition = new Vector3(-492.0f, 42.6f, -380.0f);
        public static readonly Quaternion DefaultMillWorldRotation = Quaternion.Euler(0f, -24.0f, 0f);

        // Local camera inspection framing offsets (transformed live by compound root)
        public static readonly Vector3 LocalSawmillFocusTarget = new Vector3(0.25f, 1.62f, -0.35f);
        public static readonly Vector3 LocalSawmillCloseUpCamPos = new Vector3(-0.20f, 3.05f, 6.65f);
        public static readonly Vector3 LocalBlacksmithStandPos = new Vector3(3.55f, 0.24f, 1.22f);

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

        // Kazuo Oga & Miyazaki Workshop Palette (sRGB Color32)
        private static readonly Color32 ColMossyStoneLight = GhibliMeshBuilder.Hex("#b5ac98");
        private static readonly Color32 ColMossyStoneMid   = GhibliMeshBuilder.Hex("#8e887a");
        private static readonly Color32 ColMossyStoneDark  = GhibliMeshBuilder.Hex("#676359");
        private static readonly Color32 ColEmeraldMoss     = GhibliMeshBuilder.Hex("#587d4b");
        private static readonly Color32 ColGreenSlate      = GhibliMeshBuilder.Hex("#667178");
        private static readonly Color32 ColCobbleSandstone = GhibliMeshBuilder.Hex("#cdb996");
        private static readonly Color32 ColIronwoodDark    = GhibliMeshBuilder.Hex("#4a3221");
        private static readonly Color32 ColWetFlumeTimber  = GhibliMeshBuilder.Hex("#47301f");
        private static readonly Color32 ColWarmTimber      = GhibliMeshBuilder.Hex("#7d5437");
        private static readonly Color32 ColCogHardwood     = GhibliMeshBuilder.Hex("#a5764a");
        private static readonly Color32 ColGoldenPlank     = GhibliMeshBuilder.Hex("#cfa268");
        private static readonly Color32 ColBambooAged      = GhibliMeshBuilder.Hex("#c6aa72");
        private static readonly Color32 ColLogBark         = GhibliMeshBuilder.Hex("#593d28");
        private static readonly Color32 ColClayTileUpper   = GhibliMeshBuilder.Hex("#bd563e");
        private static readonly Color32 ColClayTileDark    = GhibliMeshBuilder.Hex("#944331");
        private static readonly Color32 ColHearthBrick     = GhibliMeshBuilder.Hex("#9a4e38");
        private static readonly Color32 ColForgedIron      = GhibliMeshBuilder.Hex("#353b43");
        private static readonly Color32 ColForgedIronEdge  = GhibliMeshBuilder.Hex("#727b87");
        private static readonly Color32 ColOiledLeather    = GhibliMeshBuilder.Hex("#634029");
        private static readonly Color32 ColLeatherPleat    = GhibliMeshBuilder.Hex("#462c1c");
        private static readonly Color32 ColSootCharcoal    = GhibliMeshBuilder.Hex("#2b2725");
        private static readonly Color32 ColSawdustGold     = GhibliMeshBuilder.Hex("#d8af63");
        private static readonly Color32 ColJadeWater       = GhibliMeshBuilder.Hex("#52cfc0");
        private static readonly Color32 ColWaterFoam       = GhibliMeshBuilder.Hex("#f4f7f2");
        private static readonly Color32 ColEmberCore       = GhibliMeshBuilder.Hex("#ff8b2b", nightGlow: 253);
        private static readonly Color32 ColHotBillet       = GhibliMeshBuilder.Hex("#ffaa42", nightGlow: 252);
        private static readonly Color32 ColSparkGold       = GhibliMeshBuilder.Hex("#ffe48a", nightGlow: 254);
        private static readonly Color32 ColSparkOrange     = GhibliMeshBuilder.Hex("#ff7b1c", nightGlow: 253);
        private static readonly Color32 ColLanternAmber    = GhibliMeshBuilder.Hex("#ffd580", nightGlow: 246);

        // EVN Powerhouse Palette
        private static readonly Color32 ColPhCreamWall     = GhibliMeshBuilder.Hex("#ebe4d4");
        private static readonly Color32 ColPhConcrete      = GhibliMeshBuilder.Hex("#d6cfc0");
        private static readonly Color32 ColPhWeathered     = GhibliMeshBuilder.Hex("#a6a094");
        private static readonly Color32 ColPhTerrazzoWarm  = GhibliMeshBuilder.Hex("#ece3cf");
        private static readonly Color32 ColPhTerrazzoSage  = GhibliMeshBuilder.Hex("#bbc5c1");
        private static readonly Color32 ColPhTerrazzoGrout = GhibliMeshBuilder.Hex("#8b928e");
        private static readonly Color32 ColPhPitVoid       = GhibliMeshBuilder.Hex("#1b2630");
        private static readonly Color32 ColEvnBlue         = GhibliMeshBuilder.Hex("#2c5a99");
        private static readonly Color32 ColSafetyYellow    = GhibliMeshBuilder.Hex("#e3a62c");
        private static readonly Color32 ColRotorOrange     = GhibliMeshBuilder.Hex("#cf6238");
        private static readonly Color32 ColCopperPole      = GhibliMeshBuilder.Hex("#d48634");
        private static readonly Color32 ColCopperBright    = GhibliMeshBuilder.Hex("#e39b46");
        private static readonly Color32 ColCopperDark      = GhibliMeshBuilder.Hex("#9c5528");
        private static readonly Color32 ColStatorIron      = GhibliMeshBuilder.Hex("#36424d");
        private static readonly Color32 ColForgedShaft     = GhibliMeshBuilder.Hex("#667685");
        private static readonly Color32 ColAluminumBus     = GhibliMeshBuilder.Hex("#b8c2cc");
        private static readonly Color32 ColCabinetSlate    = GhibliMeshBuilder.Hex("#2e4152");
        private static readonly Color32 ColDaoCrimson      = GhibliMeshBuilder.Hex("#bd352c");
        private static readonly Color32 ColPhaseGreen      = GhibliMeshBuilder.Hex("#3b8c5a");
        private static readonly Color32 ColTayIndigoSign   = GhibliMeshBuilder.Hex("#1b2b48");
        private static readonly Color32 ColSignTabletCream = GhibliMeshBuilder.Hex("#f0e2c4");
        private static readonly Color32 ColTurmericGold    = GhibliMeshBuilder.Hex("#e3b33b");
        private static readonly Color32 ColAmberWindow     = GhibliMeshBuilder.Hex("#ffbf5e", nightGlow: 225);
        private static readonly Color32 ColScadaScreenGlow = GhibliMeshBuilder.Hex("#ffe082", nightGlow: 252);
        private static readonly Color32 ColScadaCyanGlow   = GhibliMeshBuilder.Hex("#7be6d8", nightGlow: 250);

        // =====================================================================
        // 1. PUBLIC BUILDER: TÀY WATERMILL SAWMILL & TRIP-HAMMER FORGE COMPOUND
        // =====================================================================

        /// <summary>
        /// Builds the complete riverside Tày Watermill Sawmill &amp; Trip-Hammer Forge hierarchy with named mechanical parts,
        /// -6.5m stone/timber pilings, zero-empty-shell framing, and hinged [C] cutaway roof &amp; shutter panels.
        /// Pass SaveGeneratedMesh as <paramref name="meshAssetSaver"/> in Editor importers so sub-meshes serialize as assets.
        /// </summary>
        public static TayWatermillForgeRig BuildWatermillForgeCompound(
            Material sharedGouacheMat,
            Transform parent = null,
            Vector3? worldPosition = null,
            Quaternion? worldRotation = null,
            Func<Mesh, string, Mesh> meshAssetSaver = null)
        {
            Func<Mesh, string, Mesh> save = meshAssetSaver ?? ((mesh, _) => mesh);

            GameObject root = new GameObject("Tay_Watermill_Sawmill_And_Forge");
            if (parent != null)
            {
                root.transform.SetParent(parent, worldPositionStays: false);
            }
            root.transform.SetPositionAndRotation(
                worldPosition ?? DefaultMillWorldPosition,
                worldRotation ?? DefaultMillWorldRotation);

            TayWatermillForgeRig rig = new TayWatermillForgeRig { RootObject = root };

            // 1. Static Workshop Architecture, Plinths, -6.5m Pilings, Flume Trestle, Saw Rails, Hearth, Anvil & Props
            Mesh staticArchMesh = save(BuildWorkshopStaticArchitectureMesh(), "TayMillForge_StaticArch_Mesh");
            SpawnPart("WorkshopStaticArchitecture", staticArchMesh, sharedGouacheMat, root.transform, Vector3.zero, addCollider: true);

            // 2. Movable Vertical Sluice Gate Blade + Spoked Handwheel + Dynamic Flume Water & Pour Jet
            Mesh sluiceBladeMesh = save(BuildSluiceGateBladeMesh(), "TayMill_SluiceGateBlade_Mesh");
            rig.SluiceGateBlade = SpawnPart(
                "SluiceGateBlade",
                sluiceBladeMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(WheelCenterX, SluiceGateBaseY + 0.85f * 0.62f, SluiceGateZ)).transform;

            Mesh handwheelMesh = save(BuildSluiceHandwheelMesh(), "TayMill_SluiceHandwheel_Mesh");
            rig.SluiceHandwheel = SpawnPart(
                "SluiceHandwheel",
                handwheelMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(WheelCenterX + 0.52f, SluiceGateBaseY + 1.08f, SluiceGateZ + 0.06f)).transform;

            Mesh flumeWaterMesh = save(BuildFlumeWaterSheetMesh(), "TayMill_FlumeWaterSheet_Mesh");
            GameObject flumeWaterGo = SpawnPart(
                "FlumeWaterSheet",
                flumeWaterMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(WheelCenterX, 3.92f, -2.14f),
                castShadows: false);
            flumeWaterGo.transform.localRotation = Quaternion.Euler(8.6f, 0f, 0f);
            rig.FlumeWaterSheet = flumeWaterGo.transform;

            Mesh pourJetMesh = save(BuildFlumePourJetMesh(), "TayMill_FlumePourJet_Mesh");
            rig.FlumePourJet = SpawnPart(
                "FlumePourJet",
                pourJetMesh,
                sharedGouacheMat,
                root.transform,
                Vector3.zero,
                castShadows: false).transform;

            // 3. Overshot/Breastshot Mill Waterwheel Rotor (3.36m diameter, 20 angled buckets)
            Mesh wheelMesh = save(BuildMillWaterwheelRotorMesh(), "TayMill_WheelRotor_Mesh");
            rig.MillWheelRotor = SpawnPart(
                "MillWheelRotor",
                wheelMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(WheelCenterX, MainShaftY, MainShaftZ)).transform;

            // 4. Main Wooden Drive Shaft + Peg Crown & Spur Driver Gears + Meshed Pinions
            Mesh mainShaftMesh = save(BuildMainAxleShaftWithAuxiliaryDriversMesh(), "TayMill_MainAxleShaft_Mesh");
            rig.MainAxleShaft = SpawnPart(
                "MainAxleShaft",
                mainShaftMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(0f, MainShaftY, MainShaftZ)).transform;

            Mesh driveGearMesh = save(
                BuildWoodenPegGearMesh("TayMill_DriveGear_Mesh", DriveGearTeeth, GearModuleM, 0.15f, includeCrownFacePegs: true),
                "TayMill_DriveGear_Mesh");
            rig.DriveGear = SpawnPart(
                "DriveGear",
                driveGearMesh,
                sharedGouacheMat,
                rig.MainAxleShaft,
                new Vector3(SawGearX, 0f, 0f)).transform;

            Mesh sawPinionMesh = save(BuildSawPinionCountershaftMesh(), "TayMill_SawPinionGear_Mesh");
            rig.SawPinionGear = SpawnPart(
                "SawPinionGear",
                sawPinionMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(SawGearX, SawSubShaftY, MainShaftZ)).transform;

            Mesh bellowsPinionMesh = save(BuildBellowsSubShaftMesh(), "TayMill_BellowsPinionGear_Mesh");
            rig.BellowsPinionGear = SpawnPart(
                "BellowsPinionGear",
                bellowsPinionMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(BellowsGearX, BellowsSubShaftY, MainShaftZ)).transform;

            Mesh forgeCamMesh = save(BuildForgeCamShaftAndLobesMesh(), "TayMill_ForgeCamShaftGear_Mesh");
            rig.ForgeCamShaftGear = SpawnPart(
                "ForgeCamShaftGear",
                forgeCamMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(CamGearX, CamSubShaftY, MainShaftZ)).transform;

            // 5. Slider-Crank Vertical Timber Frame Saw + Pinned Pitman Rod + Sawn Log Carriage
            Mesh crankWheelMesh = save(BuildSawCrankWheelMesh(), "TayMill_SawCrankWheel_Mesh");
            rig.SawCrankWheel = SpawnPart(
                "SawCrankWheel",
                crankWheelMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(SawCrankX, SawSubShaftY, SawCrankZ)).transform;

            Mesh pitmanMesh = save(BuildSawPitmanRodMesh(), "TayMill_SawPitmanRod_Mesh");
            rig.SawPitmanRod = SpawnPart(
                "SawPitmanRod",
                pitmanMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(SawCrankX, SawSubShaftY + SawCrankRadiusM + SawRodLengthM * 0.5f, SawCrankZ)).transform;

            Mesh sawFrameMesh = save(BuildVerticalSawFrameSashMesh(), "TayMill_SawFrameVertical_Mesh");
            rig.SawFrameVertical = SpawnPart(
                "SawFrameVertical",
                sawFrameMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(0f, SawSubShaftY + SawCrankRadiusM + SawRodLengthM, SawBladeZ)).transform;

            Mesh logCarriageMesh = save(BuildSawnLogCarriageMesh(), "TayMill_SawLogCarriage_Mesh");
            rig.SawLogCarriage = SpawnPart(
                "SawLogCarriage",
                logCarriageMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(SawLogX, LogCarriageRailTopY, LogCarriageBaseZ)).transform;

            Mesh ratchetWheelMesh = save(BuildSawRatchetWheelMesh(), "TayMill_SawRatchetWheel_Mesh");
            rig.SawRatchetWheel = SpawnPart(
                "SawRatchetWheel",
                ratchetWheelMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(-0.54f, 0.88f, SawBladeZ)).transform;

            Mesh feedPawlMesh = save(BuildSawFeedPawlMesh(), "TayMill_SawFeedPawl_Mesh");
            rig.SawFeedPawl = SpawnPart(
                "SawFeedPawl",
                feedPawlMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(-0.54f, 1.18f, SawBladeZ - 0.14f)).transform;

            // 6. Glowing Blacksmith Hearth + PointLight + Twin 180°-Opposed Tatara Bellows & Pitman Rods + Cam Trip-Hammer
            Mesh emberCoreMesh = save(BuildHearthEmberCoreMesh(), "TayForge_HearthEmberCore_Mesh");
            GameObject emberGo = SpawnPart(
                "HearthEmberCore",
                emberCoreMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(HearthX, 0.96f, HearthZ),
                castShadows: false);
            rig.HearthEmberCore = emberGo.transform;
            rig.HearthEmberRenderer = emberGo.GetComponent<MeshRenderer>();

            GameObject hearthLightGo = new GameObject("HearthPointLight");
            hearthLightGo.transform.SetParent(root.transform, worldPositionStays: false);
            hearthLightGo.transform.localPosition = new Vector3(HearthX, 1.42f, HearthZ + 0.24f);
            Light ptLight = hearthLightGo.AddComponent<Light>();
            ptLight.type = LightType.Point;
            ptLight.color = new Color(1.0f, 0.53f, 0.19f, 1.0f);
            ptLight.intensity = 2.6f;
            ptLight.range = 11.5f;
            ptLight.shadows = LightShadows.None;
            rig.HearthPointLight = ptLight;

            Mesh accordionMesh = save(BuildBellowsLeatherAccordionMesh(), "TayForge_BellowsAccordion_Mesh");
            rig.BellowsAccordion = SpawnPart(
                "BellowsAccordion",
                accordionMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(BellowsLeftX, 0.70f, -1.14f)).transform;

            rig.BellowsRightAccordion = SpawnPart(
                "BellowsRightAccordion",
                accordionMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(BellowsRightX, 0.70f, -1.14f)).transform;

            Mesh bellowsTopMesh = save(BuildBellowsTopPlateMesh(), "TayForge_BellowsTopPlate_Mesh");
            rig.BellowsTopPlate = SpawnPart(
                "BellowsTopPlate",
                bellowsTopMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(BellowsLeftX, BellowsHingeY, BellowsHingeZ)).transform;

            rig.BellowsRightTopPlate = SpawnPart(
                "BellowsRightTopPlate",
                bellowsTopMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(BellowsRightX, BellowsHingeY, BellowsHingeZ)).transform;

            Mesh bellowsPitmanMesh = save(BuildBellowsPitmanRodMesh(), "TayForge_BellowsPitmanRod_Mesh");
            rig.BellowsLeftPitmanRod = SpawnPart(
                "BellowsLeftPitmanRod",
                bellowsPitmanMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(BellowsLeftX, 1.04f, -0.66f)).transform;

            rig.BellowsRightPitmanRod = SpawnPart(
                "BellowsRightPitmanRod",
                bellowsPitmanMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(BellowsRightX, 1.12f, -0.66f)).transform;

            Mesh tripHammerMesh = save(BuildTripHammerArmMesh(), "TayForge_TripHammerArm_Mesh");
            rig.TripHammerArm = SpawnPart(
                "TripHammerArm",
                tripHammerMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(HammerX, HammerPivotY, HammerPivotZ)).transform;

            Mesh billetMesh = save(BuildHotIronBilletMesh(), "TayForge_HotIronBillet_Mesh");
            GameObject billetGo = SpawnPart(
                "HotIronBillet",
                billetMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(HammerX, 0.925f, AnvilZ),
                castShadows: false);
            rig.HotIronBillet = billetGo.transform;
            rig.HotIronBilletRenderer = billetGo.GetComponent<MeshRenderer>();

            // 7. Pre-Allocated Zero-GC 16 Streak-Quad Anvil Sparks & Sawdust Particle Meshes
            Mesh sparkMesh = save(BuildForgeSparkMoteMesh(), "TayForge_SparkMote_Mesh");
            rig.ForgeSparks = new Transform[SparkPoolCount];
            rig.ForgeSparkRenderers = new MeshRenderer[SparkPoolCount];
            for (int i = 0; i < SparkPoolCount; i++)
            {
                GameObject sp = SpawnPart(
                    $"ForgeSpark_{i}",
                    sparkMesh,
                    sharedGouacheMat,
                    root.transform,
                    new Vector3(HammerX, 0.94f, AnvilZ),
                    castShadows: false);
                sp.transform.localScale = Vector3.zero;
                rig.ForgeSparks[i] = sp.transform;
                rig.ForgeSparkRenderers[i] = sp.GetComponent<MeshRenderer>();
            }

            Mesh sawdustPuffMesh = save(BuildSawdustPuffMesh(), "TayMill_SawdustPuff_Mesh");
            rig.SawdustPuffs = new Transform[SawdustPuffCount];
            for (int i = 0; i < SawdustPuffCount; i++)
            {
                GameObject sd = SpawnPart(
                    $"SawdustPuff_{i}",
                    sawdustPuffMesh,
                    sharedGouacheMat,
                    root.transform,
                    new Vector3(SawLogX, 0.96f, SawBladeZ),
                    castShadows: false);
                sd.transform.localScale = Vector3.zero;
                rig.SawdustPuffs[i] = sd.transform;
            }

            // 8. Hinged Downstream [C] Cutaway Roof, Shutters & Retractable Front-Center Posts
            Mesh cutawayRoofMesh = save(BuildCutawayRoofPanelMesh(), "TayMill_CutawayRoofPanel_Mesh");
            rig.CutawayRoofPanel = SpawnPart(
                "CutawayRoofPanel",
                cutawayRoofMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(1.46f, 5.76f, -0.30f)).transform;

            Mesh shutterWestMesh = save(BuildWestSwingShutterMesh(), "TayMill_CutawayShutterWest_Mesh");
            rig.CutawayShutterWest = SpawnPart(
                "CutawayShutterWest",
                shutterWestMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(-2.55f, 2.04f, 2.52f)).transform;

            Mesh shutterEastMesh = save(BuildTopAwningShutterMesh(), "TayMill_CutawayShutterEast_Mesh");
            rig.CutawayShutterEast = SpawnPart(
                "CutawayShutterEast",
                shutterEastMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(-0.52f, 3.56f, 2.52f)).transform;

            Mesh frontCenterPostsMesh = save(BuildCutawayFrontCenterPostsMesh(), "TayMill_CutawayFrontCenterPosts_Mesh");
            rig.CutawayFrontCenterPosts = SpawnPart(
                "CutawayFrontCenterPosts",
                frontCenterPostsMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(0.50f, 3.68f, 2.52f)).transform;

            return rig;
        }

        // =====================================================================
        // 2. PUBLIC BUILDER: EVN 3x114 MW POWERHOUSE CUTAWAY HATCH & 3 ROTORS
        // =====================================================================

        /// <summary>
        /// Builds the inspectable EVN Powerhouse Cutaway Roof Hatch, hollow checkered-terrazzo turbine hall interior,
        /// overhead 340T bridge crane, EVN cobalt-blue stator pits, and 3 spinning Francis Generator Spider Rotors
        /// (<c>PowerhouseRotor_0..2</c>). If <paramref name="optionalStaticPowerhouseMeshToCarve"/> is supplied,
        /// cleanly carves the solid upper-downstream shell faces so [C] cutaway reveals the full interior!
        /// </summary>
        public static PowerhouseCutawayRig BuildPowerhouseCutawayRig(
            Vector3 powerhouseWorldPos,
            Quaternion powerhouseWorldRot,
            Material sharedGouacheMat,
            Transform parent = null,
            Mesh optionalStaticPowerhouseMeshToCarve = null,
            Func<Mesh, string, Mesh> meshAssetSaver = null)
        {
            Func<Mesh, string, Mesh> save = meshAssetSaver ?? ((mesh, _) => mesh);

            if (optionalStaticPowerhouseMeshToCarve != null)
            {
                CarvePowerhouseCutawayAperture(optionalStaticPowerhouseMeshToCarve, powerhouseWorldPos, powerhouseWorldRot);
            }

            GameObject root = new GameObject("EVN_Powerhouse_Cutaway_And_Rotors");
            if (parent != null)
            {
                root.transform.SetParent(parent, worldPositionStays: false);
            }
            root.transform.SetPositionAndRotation(powerhouseWorldPos, powerhouseWorldRot);

            PowerhouseCutawayRig rig = new PowerhouseCutawayRig { RootObject = root };

            // 1. Hollow 3x114 MW Turbine Hall Interior (Checkered Terrazzo Floor, Open-Bore EVN Blue Stators, SCADA & 340T Crane)
            Mesh interiorMesh = save(BuildPowerhouseTurbineHallInteriorMesh(), "EVNPowerhouse_TurbineHallInterior_Mesh");
            SpawnPart("PowerhouseTurbineHallInterior", interiorMesh, sharedGouacheMat, root.transform, Vector3.zero, addCollider: false);

            // 2. Three Spinning Vertical-Shaft Francis Generator Spider Rotors (PowerhouseRotor_0..2)
            Mesh spiderRotorMesh = save(BuildFrancisGeneratorSpiderRotorMesh(), "EVNPowerhouse_FrancisSpiderRotor_Mesh");
            float[] unitXs = { -21.0f, 5.4f, 31.8f };
            rig.FrancisRotors = new Transform[3];
            for (int i = 0; i < 3; i++)
            {
                GameObject rotorGo = SpawnPart(
                    $"PowerhouseRotor_{i}",
                    spiderRotorMesh,
                    sharedGouacheMat,
                    root.transform,
                    new Vector3(unitXs[i], 0f, 2.0f));
                rotorGo.transform.localRotation = Quaternion.Euler(0f, i * 120.0f, 0f);
                rig.FrancisRotors[i] = rotorGo.transform;
            }

            // 3. Ridge-Hinged Downstream Cutaway Roof Hatch + Retracting Mullioned Window Facade
            Mesh hatchMesh = save(BuildPowerhouseCutawayRoofHatchMesh(), "EVNPowerhouse_CutawayRoofHatch_Mesh");
            rig.CutawayRoofHatch = SpawnPart(
                "PowerhouseCutawayRoofHatch",
                hatchMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(5.5f, 26.6f, -1.2f)).transform;

            Mesh frontShutterMesh = save(BuildPowerhouseCutawayFrontShutterMesh(), "EVNPowerhouse_CutawayFrontShutter_Mesh");
            rig.CutawayLowerFrontShutter = SpawnPart(
                "PowerhouseCutawayFrontShutter",
                frontShutterMesh,
                sharedGouacheMat,
                root.transform,
                new Vector3(5.5f, 19.2f, 14.6f)).transform;

            return rig;
        }

        /// <summary>
        /// Removes only the solid upper-downstream wall &amp; downstream roof triangles from the static merged
        /// Powerhouse mesh so that at cutaway=0 our hinged hatch &amp; mullioned shutter seal it seamlessly,
        /// and at cutaway=1 [C] opens directly into the 3x114 MW Francis generator hall.
        /// </summary>
        public static void CarvePowerhouseCutawayAperture(
            Mesh powerhouseGridMesh,
            Vector3 phWorldPos,
            Quaternion phWorldRot)
        {
            if (powerhouseGridMesh == null) return;

            Vector3[] verts = powerhouseGridMesh.vertices;
            int[] tris = powerhouseGridMesh.triangles;
            if (verts == null || tris == null || tris.Length < 3) return;

            Quaternion invRot = Quaternion.Inverse(phWorldRot);
            List<int> keptTris = new List<int>(tris.Length);

            for (int i = 0; i + 2 < tris.Length; i += 3)
            {
                int i0 = tris[i];
                int i1 = tris[i + 1];
                int i2 = tris[i + 2];

                Vector3 worldCentroid = (verts[i0] + verts[i1] + verts[i2]) * (1.0f / 3.0f);
                Vector3 lp = invRot * (worldCentroid - phWorldPos);

                // Zone A: Machine-hall upper front window wall & flat box ceiling (sparing SE erection bay & tailrace gantry crane!)
                bool inHallFrontOrCeiling =
                    lp.x >= -33.2f && lp.x <= 45.0f &&
                    lp.y >= 3.1f   && lp.y <= 19.85f &&
                    lp.z >= -3.5f  && lp.z <= 15.75f;

                // Zone B: Downstream pitched terracotta roof slope, soffit & eave signboard (rebuilt onto hinged CutawayRoofHatch!)
                bool inDownstreamRoof =
                    lp.x >= -34.8f && lp.x <= 46.8f &&
                    lp.y >  18.2f  && lp.y <= 26.75f &&
                    lp.z >= -2.5f  && lp.z <= 18.6f;

                // Zone C: Coarse solid stator placeholder cylinders inside the 3 Francis pits so open-bore pits plunge down cleanly!
                bool inDummyInteriorStators =
                    lp.x >= -27.5f && lp.x <= 38.5f &&
                    lp.y >= 0.8f   && lp.y <= 7.0f &&
                    lp.z >= -4.0f  && lp.z <= 8.0f;

                if (inHallFrontOrCeiling || inDownstreamRoof || inDummyInteriorStators)
                {
                    continue;
                }

                keptTris.Add(i0);
                keptTris.Add(i1);
                keptTris.Add(i2);
            }

            powerhouseGridMesh.SetTriangles(keptTris, 0, calculateBounds: true);
        }

        // =====================================================================
        // 3. TÀY WATERMILL SAWMILL & FORGE MESH SYNTHESIS HELPERS
        // =====================================================================

        private static Mesh BuildWorkshopStaticArchitectureMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // --- A. Deep -6.5m Stone Plinths, Wheel-Pit Channel & 8 Ironwood River Pilings ---
            // Main battered mossy limestone workshop plinth plunging to y = -6.5m (zero gap on riverbank!)
            b.AddFrustumBox(
                new Vector3(1.48f, -6.50f, -0.25f),
                new Vector2(10.8f, 8.6f),
                new Vector2(8.52f, 6.42f),
                6.74f,
                ColMossyStoneDark,
                ColMossyStoneLight,
                capTop: true);

            // Emerald waterline moss collar around the riverside masonry plinth (near river y = -0.60m)
            b.AddBox(new Vector3(1.48f, -0.52f, 2.96f), new Vector3(8.72f, 0.55f, 0.24f), ColEmeraldMoss);
            b.AddBox(new Vector3(-2.72f, -0.52f, -0.10f), new Vector3(0.32f, 0.55f, 6.85f), ColEmeraldMoss);

            // West outer stone wheel-pit training wall & downstream river bank pier (-6.5m .. +0.42m)
            b.AddFrustumBox(
                new Vector3(-5.02f, -6.50f, 0.05f),
                new Vector2(1.95f, 9.2f),
                new Vector2(1.22f, 8.3f),
                6.92f,
                ColMossyStoneDark,
                ColMossyStoneMid,
                capTop: true);

            // Wheel-pit east cheek wall & submerged green-slate tailrace floor
            b.AddBox(new Vector3(-2.74f, -0.20f, 0.05f), new Vector3(0.38f, 1.08f, 8.25f), ColGreenSlate);
            b.AddBox(new Vector3(WheelCenterX, -0.78f, 0.08f), new Vector3(1.62f, 0.16f, 8.30f), ColGreenSlate);
            b.AddBox(new Vector3(WheelCenterX, -0.56f, 0.12f), new Vector3(1.46f, 0.12f, 8.20f), ColJadeWater);

            // West outboard stone axle pier (-6.5m .. +1.48m) + pillow-block shaft bearing at x = -4.48m
            b.AddFrustumBox(
                new Vector3(-4.48f, -6.50f, MainShaftZ),
                new Vector2(1.15f, 1.45f),
                new Vector2(0.56f, 0.84f),
                7.98f,
                ColMossyStoneDark,
                ColMossyStoneLight,
                capTop: true);
            AppendPillowBlockBearing(b, -4.48f, MainShaftY, MainShaftZ, 1.48f, alongZShaft: false);

            // Cantilevered riverside timber observation boardwalk (z = +2.55 .. +4.10m) on 8 deep -6.5m pilings!
            float[] pilingXs = { -4.65f, -2.55f, -0.50f, 1.52f, 3.55f, 5.48f };
            for (int i = 0; i < pilingXs.Length; i++)
            {
                float px = pilingXs[i];
                b.AddCylinderY(new Vector3(px, -6.50f, 3.85f), 6.68f, 0.17f, 0.15f, 7, ColIronwoodDark);
                b.AddCylinderY(new Vector3(px, -0.75f, 3.85f), 0.42f, 0.26f, 0.22f, 7, ColEmeraldMoss);
                if (i >= 1)
                {
                    b.AddBox(new Vector3(px, 0.08f, 3.28f), new Vector3(0.16f, 0.16f, 1.68f), ColIronwoodDark);
                }
            }
            for (int p = 0; p < 6; p++)
            {
                float pz = 2.68f + p * 0.24f;
                Color32 plankCol = (p % 2 == 0) ? ColWarmTimber : GhibliMeshBuilder.ScaleRgb(ColWarmTimber, 0.91f);
                b.AddBox(new Vector3(1.48f, 0.19f, pz), new Vector3(8.28f, 0.055f, 0.21f), plankCol);
            }

            // Arched stone & cambered plank footbridge spanning the wheel-pit tailrace at z = +2.95m
            const int archSegs = 8;
            for (int s = 0; s < archSegs; s++)
            {
                float u = (s + 0.5f) / archSegs;
                float ax = Mathf.Lerp(-4.58f, -2.62f, u);
                float ay = 0.34f + Mathf.Sin(u * Mathf.PI) * 0.32f;
                float tiltDeg = -Mathf.Atan2(Mathf.Cos(u * Mathf.PI) * Mathf.PI * 0.32f, 1.96f) * Mathf.Rad2Deg;
                Quaternion sRot = Quaternion.Euler(0f, 0f, -tiltDeg);
                b.AddBox(new Vector3(ax, ay, 2.95f), new Vector3(0.27f, 0.15f, 1.32f), ColMossyStoneLight, sRot);
                b.AddBox(new Vector3(ax, ay + 0.10f, 2.95f), new Vector3(0.25f, 0.055f, 1.40f), ColWarmTimber, sRot);
            }
            foreach (float rz in new[] { 2.32f, 3.58f })
            {
                b.AddBox(new Vector3(-4.52f, 0.72f, rz), new Vector3(0.08f, 0.72f, 0.08f), ColIronwoodDark);
                b.AddBox(new Vector3(-3.60f, 1.02f, rz), new Vector3(0.08f, 0.72f, 0.08f), ColIronwoodDark);
                b.AddBox(new Vector3(-2.68f, 0.72f, rz), new Vector3(0.08f, 0.72f, 0.08f), ColIronwoodDark);
                b.AddTubeAlongPolyline(
                    new[]
                    {
                        new Vector3(-4.56f, 1.06f, rz),
                        new Vector3(-3.60f, 1.36f, rz),
                        new Vector3(-2.64f, 1.06f, rz)
                    },
                    0.032f, 0.032f, 6, ColBambooAged, ColBambooAged);
            }

            // Organic mossy gorge boulders framing the west tailrace bank
            AppendMossyGorgeBoulder(b, new Vector3(-5.18f, 0.42f, -2.35f), new Vector3(0.68f, 0.48f, 0.62f), 1.1f);
            AppendMossyGorgeBoulder(b, new Vector3(-5.12f, 0.36f,  1.18f), new Vector3(0.58f, 0.42f, 0.54f), 2.7f);
            AppendMossyGorgeBoulder(b, new Vector3(-4.85f, 0.28f,  3.85f), new Vector3(0.52f, 0.38f, 0.48f), 4.3f);

            // --- B. Sawmill Plank Floor & Forge Sandstone Cobble Floor ---
            for (int pl = 0; pl < 14; pl++)
            {
                float px = -2.42f + pl * 0.29f;
                Color32 pCol = (pl % 3 == 0) ? ColWarmTimber : GhibliMeshBuilder.ScaleRgb(ColWarmTimber, pl % 2 == 0 ? 0.92f : 1.05f);
                b.AddBox(new Vector3(px, FloorSurfaceY + 0.022f, -0.28f), new Vector3(0.27f, 0.045f, 5.66f), pCol);
            }
            b.AddBox(new Vector3(3.52f, FloorSurfaceY + 0.020f, -0.28f), new Vector3(3.96f, 0.042f, 5.62f), ColCobbleSandstone);

            // --- C. Hillside Spring Intake Headbox, Sluice Frame & Elevated Wooden Headrace Flume ---
            b.AddFrustumBox(
                new Vector3(-3.88f, -6.50f, -4.55f),
                new Vector2(3.40f, 2.85f),
                new Vector2(2.45f, 2.05f),
                10.74f,
                ColMossyStoneDark,
                ColMossyStoneLight,
                capTop: true);
            b.AddBox(new Vector3(-3.88f, 4.40f, -5.42f), new Vector3(2.38f, 0.36f, 0.20f), ColGreenSlate);
            b.AddBox(new Vector3(-4.98f, 4.40f, -4.55f), new Vector3(0.20f, 0.36f, 1.92f), ColGreenSlate);
            b.AddBox(new Vector3(-2.78f, 4.40f, -4.55f), new Vector3(0.20f, 0.36f, 1.92f), ColGreenSlate);
            b.AddBox(new Vector3(-3.88f, 4.34f, -4.55f), new Vector3(2.02f, 0.16f, 1.68f), ColJadeWater);

            // Mortised ironwood sluice gate frame & pinion cross-axle at z = SluiceGateZ (-3.55m)
            foreach (float sx in new[] { -0.42f, 0.42f })
            {
                b.AddBox(new Vector3(WheelCenterX + sx, 4.72f, SluiceGateZ), new Vector3(0.13f, 1.44f, 0.15f), ColIronwoodDark);
            }
            b.AddBox(new Vector3(WheelCenterX, 5.38f, SluiceGateZ), new Vector3(1.10f, 0.14f, 0.18f), ColIronwoodDark);
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(WheelCenterX - 0.08f, SluiceGateBaseY + 1.08f, SluiceGateZ + 0.06f),
                    new Vector3(WheelCenterX + 0.56f, SluiceGateBaseY + 1.08f, SluiceGateZ + 0.06f)
                },
                0.024f, 0.024f, 6, ColForgedIron, ColForgedIron);

            // Sloped wooden headrace flume trough (z = -3.55m -> -0.72m, y = 4.14m -> 3.72m) + 2 cross-braced trestles
            Quaternion flumeRot = Quaternion.Euler(8.6f, 0f, 0f);
            Vector3 flumeMid = new Vector3(WheelCenterX, 3.93f, -2.14f);
            const float flumeLen = 2.86f;
            b.AddBox(flumeMid, new Vector3(0.70f, 0.06f, flumeLen), ColWetFlumeTimber, flumeRot);
            foreach (float sx in new[] { -0.35f, 0.35f })
            {
                b.AddBox(flumeMid + flumeRot * new Vector3(sx, 0.18f, 0f), new Vector3(0.06f, 0.36f, flumeLen), ColWetFlumeTimber, flumeRot);
                b.AddBox(flumeMid + flumeRot * new Vector3(sx + Mathf.Sign(sx) * 0.04f, 0.18f, 0f), new Vector3(0.03f, 0.38f, flumeLen), ColWarmTimber, flumeRot);
            }
            foreach (float fz in new[] { -1.05f, -0.35f, 0.35f, 1.05f })
            {
                b.AddBox(flumeMid + flumeRot * new Vector3(0f, -0.05f, fz), new Vector3(0.90f, 0.07f, 0.08f), ColIronwoodDark, flumeRot);
            }
            foreach (float tz in new[] { -2.92f, -1.96f })
            {
                float topY = Mathf.Lerp(4.06f, 3.76f, (tz - (-3.55f)) / 2.83f);
                foreach (float sx in new[] { -0.46f, 0.46f })
                {
                    b.AddBox(new Vector3(WheelCenterX + sx, topY * 0.5f, tz), new Vector3(0.11f, topY, 0.11f), ColIronwoodDark);
                }
                b.AddBox(new Vector3(WheelCenterX, topY, tz), new Vector3(1.14f, 0.11f, 0.13f), ColIronwoodDark);
                b.AddBox(new Vector3(WheelCenterX, topY - 0.72f, tz), new Vector3(0.065f, 1.26f, 0.065f), ColWarmTimber, Quaternion.Euler(0f, 0f, 34f));
                b.AddBox(new Vector3(WheelCenterX, topY - 0.72f, tz), new Vector3(0.065f, 1.26f, 0.065f), ColWarmTimber, Quaternion.Euler(0f, 0f, -34f));
            }

            // --- D. Full Interior Tày Nhà Sàn Timber Frame, Roof Trusses & Rear Clay-Tile Slope (ZERO EMPTY SHELLS!) ---
            const float eaveY = 3.68f;
            const float ridgeY = 5.76f;
            const float ridgeZ = -0.30f;

            // Stone wainscot & rear seasoned plank wall
            b.AddBox(new Vector3(1.48f, FloorSurfaceY + 0.38f, -3.10f), new Vector3(8.08f, 0.76f, 0.22f), ColMossyStoneLight);
            b.AddBox(new Vector3(-2.55f, FloorSurfaceY + 0.38f, -2.02f), new Vector3(0.22f, 0.76f, 2.16f), ColMossyStoneLight);
            b.AddBox(new Vector3(-2.55f, FloorSurfaceY + 0.38f, 1.44f), new Vector3(0.22f, 0.76f, 2.18f), ColMossyStoneLight);
            b.AddBox(new Vector3(1.48f, FloorSurfaceY + 1.68f, -3.10f), new Vector3(7.98f, 1.88f, 0.09f), ColWarmTimber);

            float[] postXs = { -2.55f, -0.52f, 1.52f, 3.55f, 5.48f };
            float[] postZs = { -3.10f, 2.52f };
            float postH = eaveY - FloorSurfaceY;
            float rearSpanZ = ridgeZ - (-3.55f);
            float rearRiseY = ridgeY - (eaveY - 0.24f);
            float rearSlopeLen = Mathf.Sqrt(rearSpanZ * rearSpanZ + rearRiseY * rearRiseY);
            float rearPitchDeg = -Mathf.Atan2(rearRiseY, rearSpanZ) * Mathf.Rad2Deg;
            Quaternion rearRoofRot = Quaternion.Euler(rearPitchDeg, 0f, 0f);

            for (int i = 0; i < postXs.Length; i++)
            {
                float px = postXs[i];
                foreach (float pz in postZs)
                {
                    bool isFrontCenterRetractable = (pz > 0f) && (i == 1 || i == 2);
                    b.AddCylinderY(new Vector3(px, FloorSurfaceY, pz), 0.14f, 0.17f, 0.14f, 8, ColGreenSlate);

                    if (isFrontCenterRetractable)
                    {
                        // Short mortised tenon corbel cap under front eave plate (shaft & knee braces live on CutawayFrontCenterPosts!)
                        b.AddBox(new Vector3(px, eaveY - 0.08f, pz), new Vector3(0.18f, 0.16f, 0.18f), ColIronwoodDark);
                        continue;
                    }

                    float colBotR = (pz > 0f && i == 3) ? 0.090f : 0.115f;
                    float colTopR = (pz > 0f && i == 3) ? 0.082f : 0.105f;
                    b.AddCylinderY(new Vector3(px, FloorSurfaceY + 0.14f, pz), postH - 0.14f, colBotR, colTopR, 8, ColIronwoodDark);

                    for (int dir = -1; dir <= 1; dir += 2)
                    {
                        if ((i == 0 && dir < 0) || (i == postXs.Length - 1 && dir > 0)) continue;
                        if (pz > 0f && ((i == 0 && dir > 0) || (i == 3 && dir < 0))) continue;
                        b.AddBox(
                            new Vector3(px + dir * 0.28f, eaveY - 0.32f, pz),
                            new Vector3(0.075f, 0.72f, 0.075f),
                            ColWarmTimber,
                            Quaternion.Euler(0f, 0f, -dir * 41f));
                    }
                }

                // Transverse tie-beam (xà ngang), king-post (trụ trổng), collar-tie & fixed rear rafter
                b.AddBox(new Vector3(px, eaveY, ridgeZ), new Vector3(0.14f, 0.16f, 5.88f), ColIronwoodDark);
                b.AddBox(new Vector3(px, (eaveY + ridgeY) * 0.5f, ridgeZ), new Vector3(0.12f, ridgeY - eaveY, 0.12f), ColIronwoodDark);
                b.AddBox(new Vector3(px, eaveY + (ridgeY - eaveY) * 0.48f, ridgeZ), new Vector3(0.10f, 0.11f, 2.96f), ColWarmTimber);
                b.AddBox(
                    new Vector3(px, (eaveY - 0.24f + ridgeY) * 0.5f - 0.02f, (-3.55f + ridgeZ) * 0.5f),
                    new Vector3(0.095f, 0.11f, rearSlopeLen - 0.08f),
                    ColWarmTimber,
                    rearRoofRot);
            }

            // Longitudinal wall plates, ridge beam, fixed rear clay-tile roof slope & smoke monitor cap
            foreach (float pz in postZs)
            {
                b.AddBox(new Vector3(1.46f, eaveY + 0.08f, pz), new Vector3(8.42f, 0.15f, 0.15f), ColIronwoodDark);
            }
            b.AddBox(new Vector3(1.46f, ridgeY, ridgeZ), new Vector3(8.60f, 0.16f, 0.16f), ColIronwoodDark);
            b.AddBox(
                new Vector3(1.46f, (eaveY - 0.24f + ridgeY) * 0.5f + 0.06f, (-3.55f + ridgeZ) * 0.5f),
                new Vector3(8.66f, 0.09f, rearSlopeLen),
                ColClayTileDark,
                rearRoofRot);
            b.AddBox(new Vector3(0.85f, ridgeY + 0.34f, ridgeZ), new Vector3(6.20f, 0.08f, 0.94f), ColClayTileUpper);

            // Carved wooden signboard along front eave ('CƯA NƯỚC & LÒ RÈN' 3D indigo/crimson relief) + 4 bamboo lanterns
            // Centered at x = +1.18f (spanning -0.22..+2.58f) so 100% of plaque & lettering sits cleanly inside closeup_1!
            const float signCenterX = 1.18f;
            const float signCenterY = 3.52f;
            b.AddBox(new Vector3(signCenterX, signCenterY, 2.68f), new Vector3(2.80f, 0.56f, 0.08f), ColIronwoodDark);
            b.AddBox(new Vector3(signCenterX, signCenterY, 2.715f), new Vector3(2.64f, 0.44f, 0.036f), ColDaoCrimson);
            b.AddBox(new Vector3(signCenterX, signCenterY, 2.732f), new Vector3(2.52f, 0.36f, 0.028f), ColSignTabletCream);
            // Twin Red Dao crimson & turmeric-gold diamond craft medallions flanking the inscription
            foreach (float medDx in new[] { 1.12f, -1.12f })
            {
                Vector3 medPos = new Vector3(signCenterX + medDx, signCenterY, 2.752f);
                b.AddBox(medPos, new Vector3(0.12f, 0.12f, 0.022f), ColDaoCrimson, Quaternion.Euler(0f, 0f, 45f));
                b.AddBox(medPos + new Vector3(0f, 0f, 0.010f), new Vector3(0.064f, 0.064f, 0.020f), ColTurmericGold, Quaternion.Euler(0f, 0f, 45f));
            }
            // Facing +Z: viewer stands at +Z looking -Z, so screen left-to-right advances along Vector3.left (-X)!
            AppendVietnameseReliefInscription(
                b,
                "CƯA NƯỚC & LÒ RÈN",
                center: new Vector3(signCenterX, signCenterY - 0.02f, 2.756f),
                textRightDir: Vector3.left,
                textUpDir: Vector3.up,
                faceOutwardNormal: Vector3.forward,
                charWidth: 0.110f,
                charHeight: 0.188f,
                charAdvance: 0.132f,
                spaceAdvance: 0.064f,
                strokeWidth: 0.023f,
                reliefDepth: 0.026f,
                primaryColor: ColTayIndigoSign,
                accentAmpersandColor: ColDaoCrimson);

            AppendBambooLantern(b, new Vector3(-1.45f, 3.52f, 2.58f));
            AppendBambooLantern(b, new Vector3( 0.52f, 3.52f, -0.35f));
            AppendBambooLantern(b, new Vector3( 2.95f, 3.52f, 2.58f));
            AppendBambooLantern(b, new Vector3( 4.65f, 3.52f, 0.85f));

            // --- E. Interior Shaft Pillow-Block Bearings (Zero Floating Axles!) ---
            foreach (float bx in new[] { -2.55f, -0.38f, 1.38f, 4.08f })
            {
                AppendPillowBlockBearing(b, bx, MainShaftY, MainShaftZ, FloorSurfaceY, alongZShaft: false);
            }
            AppendPillowBlockBearing(b, -2.04f, SawSubShaftY, MainShaftZ, FloorSurfaceY, alongZShaft: false);
            AppendPillowBlockBearing(b, -1.44f, SawSubShaftY, MainShaftZ, FloorSurfaceY, alongZShaft: false);
            AppendPillowBlockBearing(b, SawCrankX, SawSubShaftY, -0.26f, FloorSurfaceY, alongZShaft: true);
            AppendPillowBlockBearing(b, SawCrankX, SawSubShaftY,  0.06f, FloorSurfaceY, alongZShaft: true);
            AppendPillowBlockBearing(b, 1.48f, BellowsSubShaftY, MainShaftZ, FloorSurfaceY, alongZShaft: false);
            AppendPillowBlockBearing(b, 2.68f, BellowsSubShaftY, MainShaftZ, FloorSurfaceY, alongZShaft: false);
            AppendPillowBlockBearing(b, 2.90f, CamSubShaftY, MainShaftZ, FloorSurfaceY, alongZShaft: false);
            AppendPillowBlockBearing(b, 3.92f, CamSubShaftY, MainShaftZ, FloorSurfaceY, alongZShaft: false);

            // --- F. Vertical Saw Guide Posts, Ratchet Bracket, Rail Carriage Trestle, Sawdust Pile & Stacked Planks ---
            foreach (float gx in new[] { -1.45f, -0.63f })
            {
                b.AddBox(new Vector3(gx, FloorSurfaceY + 1.72f, SawBladeZ), new Vector3(0.11f, 3.44f, 0.14f), ColIronwoodDark);
                float slotOffset = gx < SawLogX ? 0.06f : -0.06f;
                b.AddBox(new Vector3(gx + slotOffset, 1.62f, SawBladeZ), new Vector3(0.032f, 2.26f, 0.045f), ColForgedIronEdge);
            }
            // Forged-iron journal bracket supporting the log-carriage ratchet wheel & feed pawl on the east guide post
            b.AddBox(new Vector3(-0.57f, 0.88f, SawBladeZ), new Vector3(0.12f, 0.09f, 0.14f), ColForgedIron);
            b.AddBox(new Vector3(-0.57f, 1.18f, SawBladeZ - 0.14f), new Vector3(0.12f, 0.08f, 0.12f), ColForgedIron);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.77f, 0.88f, SawBladeZ), new Vector3(-0.48f, 0.88f, SawBladeZ) },
                0.024f, 0.024f, 8, ColForgedIronEdge, ColForgedIronEdge);

            foreach (float rx in new[] { -1.31f, -0.77f })
            {
                b.AddBox(new Vector3(rx, LogCarriageRailTopY - 0.055f, 0.18f), new Vector3(0.095f, 0.11f, 4.12f), ColIronwoodDark);
                b.AddBox(new Vector3(rx, LogCarriageRailTopY + 0.009f, 0.18f), new Vector3(0.036f, 0.018f, 4.10f), ColForgedIronEdge);
                foreach (float lz in new[] { -1.65f, -0.45f, 0.75f, 1.95f })
                {
                    float legH = LogCarriageRailTopY - FloorSurfaceY - 0.10f;
                    b.AddBox(new Vector3(rx, FloorSurfaceY + legH * 0.5f, lz), new Vector3(0.10f, legH, 0.10f), ColWarmTimber);
                }
            }

            // Golden-ochre conical sawdust heap beneath kerf + stacked freshly sawn planks + 3 spare logs with end-grain rings!
            b.AddCylinderY(new Vector3(SawLogX, FloorSurfaceY + 0.02f, SawBladeZ), 0.24f, 0.42f, 0.03f, 12, ColSawdustGold);
            for (int layer = 0; layer < 5; layer++)
            {
                for (int p = 0; p < 3; p++)
                {
                    b.AddBox(
                        new Vector3(0.26f + p * 0.24f, FloorSurfaceY + 0.07f + layer * 0.068f, 1.28f),
                        new Vector3(0.22f, 0.044f, 1.68f),
                        ColGoldenPlank);
                }
            }
            AppendSpareLogWithRings(b, new Vector3(1.10f, FloorSurfaceY + 0.18f, -1.62f), 0.145f, 1.48f);
            AppendSpareLogWithRings(b, new Vector3(1.38f, FloorSurfaceY + 0.17f, -1.62f), 0.140f, 1.48f);
            AppendSpareLogWithRings(b, new Vector3(1.24f, FloorSurfaceY + 0.42f, -1.62f), 0.138f, 1.46f);

            // --- G. Twin Tatara Bellows Timber Trestle, Dual Sole Boards, Y-Tuyere Manifold & Brick Hearth + Chimney ---
            foreach (float fx in new[] { 1.50f, 2.08f, 2.66f })
            {
                foreach (float fz in new[] { -1.54f, -0.74f })
                {
                    b.AddBox(new Vector3(fx, FloorSurfaceY + 0.22f, fz), new Vector3(0.085f, 0.44f, 0.085f), ColIronwoodDark);
                }
            }
            b.AddBox(new Vector3(BellowsGearX, 0.65f, -1.54f), new Vector3(1.24f, 0.07f, 0.10f), ColIronwoodDark);
            b.AddBox(new Vector3(BellowsGearX, 0.65f, -0.74f), new Vector3(1.24f, 0.07f, 0.10f), ColIronwoodDark);
            foreach (float bx in new[] { BellowsLeftX, BellowsRightX })
            {
                b.AddBox(new Vector3(bx, 0.69f, -1.14f), new Vector3(0.50f, 0.055f, 0.88f), ColIronwoodDark);
                b.AddBox(new Vector3(bx, 0.78f, -1.56f), new Vector3(0.32f, 0.18f, 0.10f), ColForgedIron);
                // Forged-iron Y-tuyere blast pipe converging from each Tatara chamber into the coal hearth
                b.AddTubeAlongPolyline(
                    new[]
                    {
                        new Vector3(bx, 0.78f, -1.58f),
                        new Vector3((bx + 2.62f) * 0.5f, 0.83f, -1.66f),
                        new Vector3(2.74f, 0.88f, HearthZ)
                    },
                    0.044f, 0.036f, 8, ColForgedIron, ColForgedIronEdge);
            }

            // Stone & brick blacksmith hearth + tapered chimney rising to y = 6.32m above the roof
            b.AddFrustumBox(
                new Vector3(HearthX, FloorSurfaceY, HearthZ),
                new Vector2(1.66f, 1.48f),
                new Vector2(1.48f, 1.32f),
                0.72f,
                ColMossyStoneMid,
                ColMossyStoneLight,
                capTop: true);
            b.AddBox(new Vector3(HearthX, 1.03f, HearthZ - 0.54f), new Vector3(1.44f, 0.16f, 0.18f), ColHearthBrick);
            b.AddBox(new Vector3(HearthX, 1.03f, HearthZ + 0.54f), new Vector3(1.44f, 0.16f, 0.16f), ColHearthBrick);
            b.AddBox(new Vector3(HearthX - 0.62f, 1.03f, HearthZ), new Vector3(0.18f, 0.16f, 0.92f), ColHearthBrick);
            b.AddBox(new Vector3(HearthX + 0.62f, 1.03f, HearthZ), new Vector3(0.18f, 0.16f, 0.92f), ColHearthBrick);
            b.AddBox(new Vector3(HearthX, 1.54f, HearthZ - 0.52f), new Vector3(1.38f, 1.16f, 0.24f), ColHearthBrick);
            b.AddFrustumBox(
                new Vector3(HearthX, 1.88f, HearthZ - 0.08f),
                new Vector2(1.46f, 1.32f),
                new Vector2(0.76f, 0.72f),
                0.88f,
                ColHearthBrick,
                GhibliMeshBuilder.ScaleRgb(ColHearthBrick, 0.90f),
                capTop: false);
            b.AddFrustumBox(
                new Vector3(HearthX, 2.74f, HearthZ - 0.10f),
                new Vector2(0.76f, 0.72f),
                new Vector2(0.56f, 0.54f),
                3.48f,
                ColMossyStoneMid,
                ColMossyStoneLight,
                capTop: true);
            b.AddBox(new Vector3(HearthX, 6.28f, HearthZ - 0.10f), new Vector3(0.68f, 0.14f, 0.66f), ColSootCharcoal);

            // --- H. Trip-Hammer Trunnion Stanchion, Horned Forged-Iron Anvil, Quench Barrel & Workbench ---
            foreach (float sx in new[] { -0.20f, 0.20f })
            {
                b.AddBox(new Vector3(HammerX + sx, FloorSurfaceY + 0.63f, HammerPivotZ), new Vector3(0.12f, 1.26f, 0.26f), ColIronwoodDark);
                b.AddBox(
                    new Vector3(HammerX + sx, FloorSurfaceY + 0.34f, HammerPivotZ - 0.22f),
                    new Vector3(0.09f, 0.68f, 0.10f),
                    ColWarmTimber,
                    Quaternion.Euler(32f, 0f, 0f));
            }
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(HammerX - 0.29f, HammerPivotY, HammerPivotZ),
                    new Vector3(HammerX + 0.29f, HammerPivotY, HammerPivotZ)
                },
                0.048f, 0.048f, 10, ColForgedIron, ColForgedIron);

            // Iron-banded hardwood anvil stump + horned forged-iron anvil at (HammerX, *, AnvilZ)
            b.AddCylinderY(new Vector3(HammerX, FloorSurfaceY, AnvilZ), 0.46f, 0.33f, 0.29f, 12, ColIronwoodDark);
            b.AddCylinderY(new Vector3(HammerX, FloorSurfaceY + 0.34f, AnvilZ), 0.05f, 0.308f, 0.305f, 12, ColForgedIron);
            b.AddBox(new Vector3(HammerX, 0.73f, AnvilZ), new Vector3(0.42f, 0.06f, 0.28f), ColForgedIron);
            b.AddBox(new Vector3(HammerX, 0.80f, AnvilZ), new Vector3(0.32f, 0.10f, 0.19f), ColForgedIron);
            b.AddBox(new Vector3(HammerX + 0.03f, 0.865f, AnvilZ), new Vector3(0.48f, 0.06f, 0.22f), ColForgedIron);
            b.AddBox(new Vector3(HammerX + 0.03f, 0.896f, AnvilZ), new Vector3(0.47f, 0.016f, 0.21f), ColForgedIronEdge);
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(HammerX - 0.19f, 0.865f, AnvilZ),
                    new Vector3(HammerX - 0.48f, 0.865f, AnvilZ)
                },
                0.088f, 0.016f, 10, ColForgedIron, ColForgedIronEdge);

            // Hooped wooden quench barrel (thùng tôi thép) with cool jade water surface
            const float qx = 4.46f;
            const float qz = 0.56f;
            AppendHollowAnnularCylinderY(b, new Vector3(qx, FloorSurfaceY, qz), 0.24f, 0.30f, 0.72f, 14, ColWetFlumeTimber);
            b.AddCylinderY(new Vector3(qx, FloorSurfaceY + 0.02f, qz), 0.62f, 0.25f, 0.25f, 12, ColJadeWater);
            foreach (float hy in new[] { 0.14f, 0.40f, 0.64f })
            {
                AppendHollowAnnularCylinderY(b, new Vector3(qx, FloorSurfaceY + hy, qz), 0.295f, 0.312f, 0.032f, 14, ColForgedIron);
            }

            // Hardwood blacksmith workbench + forged Tày dao quắm knives + charcoal basket
            b.AddBox(new Vector3(4.96f, FloorSurfaceY + 0.78f, 0.45f), new Vector3(0.66f, 0.07f, 2.08f), ColWarmTimber);
            foreach (float lx in new[] { 4.70f, 5.22f })
            {
                foreach (float lz in new[] { -0.46f, 1.36f })
                {
                    b.AddBox(new Vector3(lx, FloorSurfaceY + 0.38f, lz), new Vector3(0.085f, 0.76f, 0.085f), ColIronwoodDark);
                }
            }
            for (int k = 0; k < 3; k++)
            {
                Vector3 kp = new Vector3(4.92f, FloorSurfaceY + 0.83f, -0.22f + k * 0.36f);
                Quaternion kr = Quaternion.Euler(0f, 18f - k * 14f, 0f);
                b.AddBox(kp, new Vector3(0.16f, 0.028f, 0.032f), ColIronwoodDark, kr);
                b.AddBox(kp + kr * new Vector3(0.20f, 0f, 0.01f), new Vector3(0.26f, 0.012f, 0.052f), ColForgedIronEdge, kr);
            }
            b.AddCylinderY(new Vector3(4.42f, FloorSurfaceY, -1.46f), 0.42f, 0.22f, 0.28f, 10, ColBambooAged);
            b.AddCylinderY(new Vector3(4.42f, FloorSurfaceY + 0.40f, -1.46f), 0.14f, 0.25f, 0.06f, 9, ColSootCharcoal);

            return b.ToMesh("TayMillForge_StaticArch_Mesh");
        }

        private static Mesh BuildSluiceGateBladeMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(Vector3.zero, new Vector3(0.74f, 0.68f, 0.065f), ColWetFlumeTimber);
            b.AddBox(new Vector3(0f, -0.22f, 0f), new Vector3(0.76f, 0.045f, 0.084f), ColForgedIron);
            b.AddBox(new Vector3(0f,  0.22f, 0f), new Vector3(0.76f, 0.045f, 0.084f), ColForgedIron);
            b.AddBox(new Vector3(0f,  0.56f, 0.02f), new Vector3(0.055f, 0.98f, 0.048f), ColForgedIronEdge);
            return b.ToMesh("TayMill_SluiceGateBlade_Mesh");
        }

        private static Mesh BuildSluiceHandwheelMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendHollowAnnularCylinderX(b, new Vector3(-0.02f, 0f, 0f), 0.19f, 0.23f, 0.04f, 14, ColForgedIron);
            b.AddBox(Vector3.zero, new Vector3(0.03f, 0.42f, 0.028f), ColForgedIronEdge);
            b.AddBox(Vector3.zero, new Vector3(0.03f, 0.028f, 0.42f), ColForgedIronEdge);
            return b.ToMesh("TayMill_SluiceHandwheel_Mesh");
        }

        private static Mesh BuildFlumeWaterSheetMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(new Vector3(0f, 0.09f, 0f), new Vector3(0.56f, 0.18f, 2.80f), ColJadeWater);
            b.AddBox(new Vector3(0f, 0.19f, 0f), new Vector3(0.40f, 0.028f, 2.74f), ColWaterFoam);
            return b.ToMesh("TayMill_FlumeWaterSheet_Mesh");
        }

        private static Mesh BuildFlumePourJetMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Parabolic lip pour jet arching onto the top overshot buckets
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(WheelCenterX, 3.80f, -0.74f),
                    new Vector3(WheelCenterX, 3.75f, -0.44f),
                    new Vector3(WheelCenterX, 3.62f, -0.16f),
                    new Vector3(WheelCenterX, 3.42f,  0.08f)
                },
                0.22f, 0.18f, 8, ColJadeWater, ColWaterFoam);

            // Front rim descending cascade veil & tailrace whitewater foam boil
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(WheelCenterX, MainShaftY + 1.42f, MainShaftZ + 0.62f),
                    new Vector3(WheelCenterX, MainShaftY + 0.65f, MainShaftZ + 1.56f),
                    new Vector3(WheelCenterX, MainShaftY - 0.35f, MainShaftZ + 1.62f),
                    new Vector3(WheelCenterX, -0.42f, MainShaftZ + 1.18f)
                },
                0.20f, 0.26f, 7, ColJadeWater, ColWaterFoam);

            b.AddCylinderY(new Vector3(WheelCenterX, -0.52f, MainShaftZ + 1.15f), 0.22f, 0.56f, 0.24f, 9, ColWaterFoam);
            return b.ToMesh("TayMill_FlumePourJet_Mesh");
        }

        private static Mesh BuildMillWaterwheelRotorMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            float halfW = WheelWidthM * 0.5f;
            float innerR = WheelRadiusM - 0.32f;

            // Iron-banded hardwood axle hub
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-halfW - 0.08f, 0f, 0f), new Vector3(halfW + 0.08f, 0f, 0f) },
                0.23f, 0.23f, 12, ColIronwoodDark, ColIronwoodDark);
            foreach (float hx in new[] { -halfW - 0.03f, 0f, halfW + 0.03f })
            {
                AppendHollowAnnularCylinderX(b, new Vector3(hx - 0.022f, 0f, 0f), 0.225f, 0.252f, 0.044f, 12, ColForgedIron);
            }

            // Twin watertight circular shroud rims + bamboo tie hoops + 8 radial hardwood spokes per side
            foreach (float sx in new[] { -halfW, halfW - 0.06f })
            {
                AppendHollowAnnularCylinderX(b, new Vector3(sx, 0f, 0f), innerR, WheelRadiusM, 0.06f, 24, ColWarmTimber);
            }
            AppendHollowAnnularCylinderX(b, new Vector3(-halfW + 0.05f, 0f, 0f), innerR - 0.03f, innerR + 0.01f, WheelWidthM - 0.10f, 20, ColWetFlumeTimber);

            foreach (float spokeX in new[] { -halfW + 0.03f, halfW - 0.03f })
            {
                for (int s = 0; s < 4; s++)
                {
                    Quaternion sRot = Quaternion.Euler(s * 45.0f, 0f, 0f);
                    b.AddBox(new Vector3(spokeX, 0f, 0f), new Vector3(0.055f, WheelRadiusM * 1.92f, 0.088f), ColWarmTimber, sRot);
                }
            }

            // 20 Angled Overshot Buckets (cradling +Z water jet down the front quadrant!)
            const int bucketCount = 20;
            for (int i = 0; i < bucketCount; i++)
            {
                float psiDeg = (i * 360.0f) / bucketCount;
                Quaternion bRot = Quaternion.Euler(psiDeg, 0f, 0f);

                Vector3 solePos = bRot * new Vector3(0f, innerR + 0.13f, 0.05f);
                b.AddBox(solePos, new Vector3(WheelWidthM - 0.12f, 0.25f, 0.036f), ColWetFlumeTimber, bRot * Quaternion.Euler(32f, 0f, 0f));

                Vector3 lipPos = bRot * new Vector3(0f, WheelRadiusM - 0.05f, -0.02f);
                b.AddBox(lipPos, new Vector3(WheelWidthM - 0.12f, 0.14f, 0.032f), ColGoldenPlank, bRot * Quaternion.Euler(-14f, 0f, 0f));

                Vector3 tieA = bRot * new Vector3(-halfW + 0.04f, WheelRadiusM - 0.02f, 0.04f);
                Vector3 tieB = bRot * new Vector3( halfW - 0.04f, WheelRadiusM - 0.02f, 0.04f);
                b.AddTubeAlongPolyline(new[] { tieA, tieB }, 0.018f, 0.018f, 5, ColBambooAged, ColBambooAged);
            }

            return b.ToMesh("TayMill_WheelRotor_Mesh");
        }

        private static Mesh BuildMainAxleShaftWithAuxiliaryDriversMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-4.52f, 0f, 0f), new Vector3(4.16f, 0f, 0f) },
                0.092f, 0.092f, 10, ColIronwoodDark, ColIronwoodDark);

            foreach (float bandX in new[] { -3.05f, -2.18f, -1.25f, 0.55f, 1.78f, 2.68f, 3.82f })
            {
                AppendHollowAnnularCylinderX(b, new Vector3(bandX - 0.025f, 0f, 0f), 0.090f, 0.106f, 0.05f, 10, ColForgedIron);
            }

            // Companion 24-tooth wooden driver gears on the main shaft driving Bellows & Forge Cam Shaft!
            AppendWoodenPegGearGeometry(b, BellowsGearX, DriveGearTeeth, GearModuleM, 0.14f, includeCrownFacePegs: false);
            AppendWoodenPegGearGeometry(b, CamGearX, DriveGearTeeth, GearModuleM, 0.15f, includeCrownFacePegs: false);

            return b.ToMesh("TayMill_MainAxleShaft_Mesh");
        }

        public static Mesh BuildWoodenPegGearMesh(
            string meshName,
            int teeth,
            float moduleM,
            float faceWidth,
            bool includeCrownFacePegs)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendWoodenPegGearGeometry(b, 0f, teeth, moduleM, faceWidth, includeCrownFacePegs);
            return b.ToMesh(meshName);
        }

        private static void AppendWoodenPegGearGeometry(
            GhibliMeshBuilder b,
            float centerX,
            int teeth,
            float moduleM,
            float faceWidth,
            bool includeCrownFacePegs)
        {
            float pitchR = 0.5f * moduleM * teeth;
            float rootR = pitchR - 1.12f * moduleM;
            float innerR = Mathf.Max(0.095f, rootR - 0.085f);

            // Watertight hardwood felloe ring + forged-iron hub collar
            AppendHollowAnnularCylinderX(
                b,
                new Vector3(centerX - faceWidth * 0.5f, 0f, 0f),
                innerR,
                rootR,
                faceWidth,
                Mathf.Max(16, teeth),
                ColWarmTimber);

            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(centerX - faceWidth * 0.5f - 0.025f, 0f, 0f),
                    new Vector3(centerX + faceWidth * 0.5f + 0.025f, 0f, 0f)
                },
                0.102f, 0.102f, 10, ColForgedIron, ColForgedIron);

            // 4 mortised hardwood cross-arms
            float armSpan = Mathf.Max(0.14f, rootR * 1.88f);
            b.AddBox(new Vector3(centerX, 0f, 0f), new Vector3(faceWidth * 0.74f, armSpan, 0.072f), ColIronwoodDark);
            b.AddBox(new Vector3(centerX, 0f, 0f), new Vector3(faceWidth * 0.74f, 0.072f, armSpan), ColIronwoodDark);

            // Individually pegged hardwood radial cogs (+ axial crown pegs when requested!)
            float toothHeight = 2.05f * moduleM;
            float toothThick = 0.44f * Mathf.PI * moduleM;
            for (int j = 0; j < teeth; j++)
            {
                float psiDeg = (j * 360.0f) / teeth;
                Quaternion cRot = Quaternion.Euler(psiDeg, 0f, 0f);
                Vector3 cogPos = new Vector3(centerX, 0f, 0f) + cRot * new Vector3(0f, rootR + toothHeight * 0.42f, 0f);
                Vector3 tipPos = new Vector3(centerX, 0f, 0f) + cRot * new Vector3(0f, rootR + toothHeight * 0.86f, 0f);

                b.AddBox(cogPos, new Vector3(faceWidth * 0.88f, toothHeight, toothThick), ColCogHardwood, cRot);
                b.AddBox(tipPos, new Vector3(faceWidth * 0.86f, 0.016f, toothThick * 0.76f), ColGoldenPlank, cRot);

                if (includeCrownFacePegs)
                {
                    Vector3 pegPos = new Vector3(centerX + faceWidth * 0.62f, 0f, 0f) + cRot * new Vector3(0f, rootR - 0.035f, 0f);
                    b.AddBox(pegPos, new Vector3(0.065f, toothThick * 0.82f, toothThick * 0.82f), ColGoldenPlank, cRot);
                }
            }
        }

        private static Mesh BuildSawPinionCountershaftMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.24f, 0f, 0f), new Vector3(0.42f, 0f, 0f) },
                0.058f, 0.058f, 9, ColIronwoodDark, ColIronwoodDark);
            AppendWoodenPegGearGeometry(b, 0f, SawPinionTeeth, GearModuleM, 0.14f, includeCrownFacePegs: false);
            // 45-degree wooden bevel cone wheel transferring rotation to Z crank axle
            b.AddTubeAlongPolyline(
                new[] { new Vector3(0.32f, 0f, 0f), new Vector3(0.41f, 0f, 0f) },
                0.21f, 0.13f, 14, ColCogHardwood, ColGoldenPlank);
            return b.ToMesh("TayMill_SawPinionGear_Mesh");
        }

        private static Mesh BuildSawCrankWheelMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Z-axis crank shaft extending back to bevel mesh + forged charcoal-iron flywheel disk & eccentric crankpin
            b.AddTubeAlongPolyline(
                new[] { new Vector3(0f, 0f, -0.58f), new Vector3(0f, 0f, -0.02f) },
                0.056f, 0.056f, 9, ColForgedIron, ColForgedIron);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(0f, 0f, -0.56f), new Vector3(0f, 0f, -0.47f) },
                0.13f, 0.21f, 14, ColGoldenPlank, ColCogHardwood);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(0f, 0f, -0.065f), new Vector3(0f, 0f, -0.015f) },
                SawCrankRadiusM + 0.065f, SawCrankRadiusM + 0.065f, 20, ColForgedIron, ColForgedIronEdge);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(0f, SawCrankRadiusM, -0.02f), new Vector3(0f, SawCrankRadiusM, 0.05f) },
                0.034f, 0.034f, 10, ColForgedIronEdge, ColForgedIronEdge);
            return b.ToMesh("TayMill_SawCrankWheel_Mesh");
        }

        private static Mesh BuildSawPitmanRodMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(Vector3.zero, new Vector3(0.054f, SawRodLengthM, 0.040f), ColWarmTimber);
            foreach (float ey in new[] { -SawRodLengthM * 0.5f, SawRodLengthM * 0.5f })
            {
                b.AddTubeAlongPolyline(
                    new[] { new Vector3(0f, ey, -0.03f), new Vector3(0f, ey, 0.03f) },
                    0.048f, 0.048f, 10, ColForgedIron, ColForgedIronEdge);
            }
            return b.ToMesh("TayMill_SawPitmanRod_Mesh");
        }

        private static Mesh BuildVerticalSawFrameSashMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            const float sashH = 1.18f;

            // Top hardwood header extending to SawCrankX for 0.000m pin-lock + bottom footer + twin vertical stiles
            b.AddBox(new Vector3(-1.14f, 0f, 0f), new Vector3(1.06f, 0.078f, 0.088f), ColCogHardwood);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(SawCrankX, 0f, -0.055f), new Vector3(SawCrankX, 0f, 0.055f) },
                0.030f, 0.030f, 9, ColForgedIronEdge, ColForgedIronEdge);
            b.AddBox(new Vector3(SawLogX, -sashH, 0f), new Vector3(0.76f, 0.078f, 0.088f), ColCogHardwood);

            foreach (float sx in new[] { -1.39f, -0.69f })
            {
                b.AddBox(new Vector3(sx, -sashH * 0.5f, 0f), new Vector3(0.064f, sashH, 0.072f), ColWarmTimber);
            }

            // Forged charcoal-iron rip-saw blade + 18 sculpted teeth + top tension buckle
            const float bladeH = sashH - 0.08f;
            b.AddBox(new Vector3(SawLogX, -sashH * 0.5f, -0.01f), new Vector3(0.014f, bladeH, 0.096f), ColForgedIron);
            for (int t = 0; t < 18; t++)
            {
                float ty = -0.10f - (t / 17.0f) * (bladeH - 0.14f);
                b.AddBox(
                    new Vector3(SawLogX, ty, 0.046f),
                    new Vector3(0.016f, 0.030f, 0.034f),
                    ColForgedIronEdge,
                    Quaternion.Euler(35f, 0f, 0f));
            }
            b.AddBox(new Vector3(SawLogX, 0.045f, 0f), new Vector3(0.058f, 0.11f, 0.11f), ColForgedIron);
            return b.ToMesh("TayMill_SawFrameVertical_Mesh");
        }

        private static Mesh BuildSawnLogCarriageMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            foreach (float bz in new[] { -0.82f, 0f, 0.82f })
            {
                b.AddBox(new Vector3(0f, 0.09f, bz), new Vector3(0.68f, 0.08f, 0.12f), ColIronwoodDark);
                foreach (float wx in new[] { -0.27f, 0.27f })
                {
                    b.AddTubeAlongPolyline(
                        new[] { new Vector3(wx - 0.02f, 0.055f, bz), new Vector3(wx + 0.02f, 0.055f, bz) },
                        0.055f, 0.055f, 10, ColForgedIron, ColForgedIronEdge);
                }
            }

            const float logLen = 2.08f;
            const float logR = 0.23f;
            const float logY = 0.35f;
            b.AddTubeAlongPolyline(
                new[] { new Vector3(0f, logY, -logLen * 0.5f), new Vector3(0f, logY, logLen * 0.5f) },
                logR * 1.03f, logR, 18, ColLogBark, ColLogBark, capEnds: false);

            // Peeled golden sapwood crown strip + concentric annual growth-ring end-caps + sawn kerf slot!
            b.AddBox(new Vector3(0f, logY + logR - 0.015f, 0f), new Vector3(0.24f, 0.04f, logLen - 0.02f), ColGoldenPlank);
            AppendConcentricEndGrainDisc(b, new Vector3(0f, logY,  logLen * 0.5f + 0.002f), logR, Vector3.forward);
            AppendConcentricEndGrainDisc(b, new Vector3(0f, logY, -logLen * 0.5f - 0.002f), logR * 1.03f, Vector3.back);
            b.AddBox(new Vector3(0f, logY, 0.48f), new Vector3(0.022f, 0.46f, 1.14f), ColSootCharcoal);

            foreach (float cz in new[] { -0.78f, 0.78f })
            {
                b.AddBox(new Vector3(0.24f, logY - 0.04f, cz), new Vector3(0.036f, 0.26f, 0.042f), ColForgedIron);
            }

            // Forged-iron toothed carriage rack bar along +X side rail engaging the ratchet feed pinion
            b.AddBox(new Vector3(0.32f, 0.09f, 0f), new Vector3(0.032f, 0.038f, 1.88f), ColForgedIronEdge);

            return b.ToMesh("TayMill_SawLogCarriage_Mesh");
        }

        private static Mesh BuildSawRatchetWheelMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // 16-tooth forged-iron log-carriage ratchet wheel + spoked hub + carriage feed pinion
            AppendHollowAnnularCylinderX(b, new Vector3(-0.02f, 0f, 0f), 0.065f, 0.135f, 0.040f, 16, ColForgedIron);
            b.AddBox(Vector3.zero, new Vector3(0.032f, 0.24f, 0.032f), ColForgedIronEdge);
            b.AddBox(Vector3.zero, new Vector3(0.032f, 0.032f, 0.24f), ColForgedIronEdge);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.20f, 0f, 0f), new Vector3(0.045f, 0f, 0f) },
                0.028f, 0.028f, 8, ColForgedIron, ColForgedIronEdge);

            const int teeth = 16;
            for (int t = 0; t < teeth; t++)
            {
                Quaternion tRot = Quaternion.Euler(t * (360.0f / teeth), 0f, 0f);
                b.AddBox(
                    tRot * new Vector3(0f, 0.148f, 0.008f),
                    new Vector3(0.036f, 0.034f, 0.024f),
                    ColForgedIronEdge,
                    tRot * Quaternion.Euler(26f, 0f, 0f));
            }
            return b.ToMesh("TayMill_SawRatchetWheel_Mesh");
        }

        private static Mesh BuildSawFeedPawlMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Pivoted at (-0.54, 1.18, SawBladeZ - 0.14); reaches down/forward onto top teeth of SawRatchetWheel
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.04f, 0f, 0f), new Vector3(0.04f, 0f, 0f) },
                0.026f, 0.026f, 8, ColForgedIron, ColForgedIronEdge);
            b.AddBox(
                new Vector3(0f, -0.085f, 0.075f),
                new Vector3(0.030f, 0.034f, 0.26f),
                ColForgedIronEdge,
                Quaternion.Euler(46f, 0f, 0f));
            b.AddBox(new Vector3(0f, -0.165f, 0.155f), new Vector3(0.034f, 0.042f, 0.032f), ColTurmericGold);
            return b.ToMesh("TayMill_SawFeedPawl_Mesh");
        }

        private static Mesh BuildBellowsSubShaftMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.64f, 0f, 0f), new Vector3(0.64f, 0f, 0f) },
                0.058f, 0.058f, 9, ColIronwoodDark, ColIronwoodDark);
            AppendWoodenPegGearGeometry(b, 0f, BellowsGearTeeth, GearModuleM, 0.14f, includeCrownFacePegs: false);

            // Twin 180°-opposed forged-iron eccentric crank webs & crankpins driving Left (-Y) & Right (+Y) Tatara bellows!
            float leftDx = BellowsLeftX - BellowsGearX;
            float rightDx = BellowsRightX - BellowsGearX;
            b.AddBox(new Vector3(leftDx, -BellowsCrankRadiusM * 0.5f, 0f), new Vector3(0.048f, BellowsCrankRadiusM + 0.07f, 0.072f), ColForgedIron);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(leftDx - 0.055f, -BellowsCrankRadiusM, 0f), new Vector3(leftDx + 0.055f, -BellowsCrankRadiusM, 0f) },
                0.028f, 0.028f, 8, ColForgedIronEdge, ColTurmericGold);

            b.AddBox(new Vector3(rightDx, BellowsCrankRadiusM * 0.5f, 0f), new Vector3(0.048f, BellowsCrankRadiusM + 0.07f, 0.072f), ColForgedIron);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(rightDx - 0.055f, BellowsCrankRadiusM, 0f), new Vector3(rightDx + 0.055f, BellowsCrankRadiusM, 0f) },
                0.028f, 0.028f, 8, ColForgedIronEdge, ColTurmericGold);

            return b.ToMesh("TayMill_BellowsPinionGear_Mesh");
        }

        private static Mesh BuildBellowsLeatherAccordionMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            for (int r = 0; r < 6; r++)
            {
                float y = 0.028f + r * 0.048f;
                float inset = (r % 2 == 0) ? 0.0f : 0.034f;
                Color32 col = (r % 2 == 0) ? ColOiledLeather : ColLeatherPleat;
                b.AddBox(new Vector3(0f, y, 0f), new Vector3(0.45f - inset, 0.045f, 0.80f - inset), col);
            }
            return b.ToMesh("TayForge_BellowsAccordion_Mesh");
        }

        private static Mesh BuildBellowsTopPlateMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Pivoted at front nose (0, 0, 0), extending +Z toward 180°-opposed crank shaft
            b.AddBox(new Vector3(0f, 0.024f, 0.43f), new Vector3(0.49f, 0.052f, 0.88f), ColWarmTimber);
            b.AddBox(new Vector3(0f, 0.054f, 0.18f), new Vector3(0.51f, 0.020f, 0.07f), ColForgedIron);
            b.AddBox(new Vector3(0f, 0.054f, 0.64f), new Vector3(0.51f, 0.020f, 0.07f), ColForgedIron);
            // Forged-iron clevis lug & brass cross-pin at (0, BellowsLugLocalY, BellowsLugLocalZ)
            b.AddBox(new Vector3(0f, BellowsLugLocalY, BellowsLugLocalZ), new Vector3(0.088f, 0.075f, 0.088f), ColForgedIronEdge);
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(-0.058f, BellowsLugLocalY + 0.01f, BellowsLugLocalZ),
                    new Vector3( 0.058f, BellowsLugLocalY + 0.01f, BellowsLugLocalZ)
                },
                0.020f, 0.020f, 8, ColTurmericGold, ColTurmericGold);
            return b.ToMesh("TayForge_BellowsTopPlate_Mesh");
        }

        private static Mesh BuildBellowsPitmanRodMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Unit-length (1.0m along local +Y, y in [-0.5, +0.5]) reciprocating crank pitman rod
            b.AddBox(Vector3.zero, new Vector3(0.044f, 0.92f, 0.042f), ColCogHardwood);
            b.AddBox(Vector3.zero, new Vector3(0.022f, 0.96f, 0.048f), ColForgedIronEdge);
            foreach (float ey in new[] { -0.46f, 0.46f })
            {
                b.AddBox(new Vector3(0f, ey, 0f), new Vector3(0.068f, 0.10f, 0.068f), ColForgedIron);
            }
            return b.ToMesh("TayForge_BellowsPitmanRod_Mesh");
        }

        private static Mesh BuildForgeCamShaftAndLobesMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.24f, 0f, 0f), new Vector3(0.82f, 0f, 0f) },
                0.068f, 0.068f, 10, ColIronwoodDark, ColIronwoodDark);
            AppendWoodenPegGearGeometry(b, 0f, ForgeCamGearTeeth, GearModuleM, 0.15f, includeCrownFacePegs: false);

            // Heavy iron-hooped 4-lobe cam drum aligned at x = HammerX - CamGearX (+0.43m)
            float drumX = HammerX - CamGearX;
            b.AddTubeAlongPolyline(
                new[] { new Vector3(drumX - 0.17f, 0f, 0f), new Vector3(drumX + 0.17f, 0f, 0f) },
                0.168f, 0.168f, 14, ColIronwoodDark, ColIronwoodDark);
            foreach (float hx in new[] { -0.14f, 0.14f })
            {
                AppendHollowAnnularCylinderX(b, new Vector3(drumX + hx - 0.02f, 0f, 0f), 0.165f, 0.184f, 0.04f, 14, ColForgedIron);
            }

            // 4 Forged-Iron Cam Wipers lifting TripHammerArm cleanly during each 90-degree sector
            for (int w = 0; w < CamLobeCount; w++)
            {
                Quaternion wRot = Quaternion.Euler(68.0f + w * 90.0f, 0f, 0f);
                Vector3 armPos = new Vector3(drumX, 0f, 0f) + wRot * new Vector3(0f, 0.26f, -0.02f);
                Vector3 noseA  = new Vector3(drumX - 0.07f, 0f, 0f) + wRot * new Vector3(0f, 0.40f, -0.05f);
                Vector3 noseB  = new Vector3(drumX + 0.07f, 0f, 0f) + wRot * new Vector3(0f, 0.40f, -0.05f);
                b.AddBox(armPos, new Vector3(0.14f, 0.30f, 0.088f), ColForgedIron, wRot * Quaternion.Euler(12f, 0f, 0f));
                b.AddTubeAlongPolyline(new[] { noseA, noseB }, 0.042f, 0.042f, 9, ColForgedIronEdge, ColForgedIronEdge);
            }

            return b.ToMesh("TayMill_ForgeCamShaftGear_Mesh");
        }

        private static Mesh BuildTripHammerArmMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            float headZ = AnvilZ - HammerPivotZ; // +1.60m

            // Iron-banded hardwood helve beam + cam belly wear-shoe + heavy forged-iron drop hammer head
            b.AddBox(new Vector3(0f, 0f, 0.82f), new Vector3(0.18f, 0.19f, 2.04f), ColCogHardwood);
            foreach (float bz in new[] { 0.12f, 0.58f, 1.08f, 1.48f })
            {
                b.AddBox(new Vector3(0f, 0f, bz), new Vector3(0.20f, 0.21f, 0.055f), ColForgedIron);
            }
            b.AddBox(new Vector3(0f, -0.105f, 0.62f), new Vector3(0.19f, 0.045f, 0.38f), ColForgedIronEdge);
            b.AddBox(new Vector3(0f, -0.11f, headZ), new Vector3(0.25f, 0.42f, 0.26f), ColForgedIron);
            b.AddBox(new Vector3(0f, -0.318f, headZ), new Vector3(0.22f, 0.036f, 0.22f), ColForgedIronEdge);
            return b.ToMesh("TayForge_TripHammerArm_Mesh");
        }

        private static Mesh BuildHearthEmberCoreMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddCylinderY(new Vector3(0f, -0.02f, 0f), 0.18f, 0.52f, 0.24f, 12, ColEmberCore);
            b.AddCylinderY(new Vector3(0f,  0.14f, 0f), 0.07f, 0.24f, 0.06f, 10, ColSparkGold);
            for (int c = 0; c < 10; c++)
            {
                float ang = (c / 10.0f) * Mathf.PI * 2.0f;
                b.AddBox(
                    new Vector3(Mathf.Cos(ang) * 0.40f, 0.06f, Mathf.Sin(ang) * 0.34f),
                    new Vector3(0.11f, 0.08f, 0.10f),
                    ColSootCharcoal,
                    Quaternion.Euler(14f * (c % 3), c * 36f, 0f));
            }
            return b.ToMesh("TayForge_HearthEmberCore_Mesh");
        }

        private static Mesh BuildHotIronBilletMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(Vector3.zero, new Vector3(0.28f, 0.042f, 0.088f), ColHotBillet, Quaternion.Euler(0f, 10f, 0f));
            return b.ToMesh("TayForge_HotIronBillet_Mesh");
        }

        private static Mesh BuildForgeSparkMoteMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Crossed double-sided gouache streak quads (+Y velocity-aligned) + incandescent golden-white core!
            const float halfW = 0.024f;
            const float tipY = 0.115f;
            const float tailY = -0.115f;

            Vector3 top = new Vector3(0f, tipY, 0f);
            Vector3 bot = new Vector3(0f, tailY, 0f);
            Vector3 lx = new Vector3(-halfW, 0.015f, 0f);
            Vector3 rx = new Vector3( halfW, 0.015f, 0f);
            Vector3 lz = new Vector3(0f, 0.015f, -halfW);
            Vector3 rz = new Vector3(0f, 0.015f,  halfW);

            // Quad plane 1 (XY, both front & back faces so visible from 360°!)
            b.AddShadedTri(lx, top, rx, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.back);
            b.AddShadedTri(lx, rx, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.back);
            b.AddShadedTri(rx, top, lx, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.forward);
            b.AddShadedTri(rx, lx, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.forward);

            // Quad plane 2 (ZY, both left & right faces!)
            b.AddShadedTri(lz, top, rz, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.left);
            b.AddShadedTri(lz, rz, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.left);
            b.AddShadedTri(rz, top, lz, ColSparkOrange, ColSparkGold, ColSparkOrange, Vector2.zero, Vector2.up, Vector2.right, Vector3.right);
            b.AddShadedTri(rz, lz, bot, ColSparkOrange, ColSparkOrange, ColEmberCore, Vector2.zero, Vector2.right, Vector2.up, Vector3.right);

            b.AddBox(new Vector3(0f, 0.015f, 0f), new Vector3(0.022f, 0.075f, 0.022f), ColSparkGold);
            return b.ToMesh("TayForge_SparkMote_Mesh");
        }

        private static Mesh BuildCutawayFrontCenterPostsMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Pivoted at front eave plate (0.50, 3.68, 2.52); holds the 2 front-center posts (x = -0.52 & +1.52)
            // so at cutaway=0 the 5-post facade is 100% solid, and at cutaway=1 [C] swings them cleanly overhead!
            const float postSpanH = 3.22f;
            foreach (float localX in new[] { -1.02f, 1.02f })
            {
                b.AddCylinderY(new Vector3(localX, -3.30f, 0f), postSpanH, 0.115f, 0.105f, 8, ColIronwoodDark);
                b.AddBox(new Vector3(localX, -0.08f, 0.06f), new Vector3(0.09f, 0.16f, 0.05f), ColForgedIron);
                for (int dir = -1; dir <= 1; dir += 2)
                {
                    b.AddBox(
                        new Vector3(localX + dir * 0.28f, -0.32f, 0f),
                        new Vector3(0.075f, 0.72f, 0.075f),
                        ColWarmTimber,
                        Quaternion.Euler(0f, 0f, -dir * 41f));
                }
            }
            return b.ToMesh("TayMill_CutawayFrontCenterPosts_Mesh");
        }

        private static Mesh BuildSawdustPuffMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddBox(Vector3.zero, new Vector3(0.052f, 0.042f, 0.052f), ColSawdustGold, Quaternion.Euler(25f, 35f, 15f));
            return b.ToMesh("TayMill_SawdustPuff_Mesh");
        }

        private static Mesh BuildCutawayRoofPanelMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Pivoted along ridge (1.46, 5.76, -0.30); extends forward (+Z) and downward (-Y)
            const float frontSpanZ = 3.25f;
            const float frontDropY = 2.32f;
            float slopeLen = Mathf.Sqrt(frontSpanZ * frontSpanZ + frontDropY * frontDropY);
            float pitchDeg = Mathf.Atan2(frontDropY, frontSpanZ) * Mathf.Rad2Deg;
            Quaternion slopeRot = Quaternion.Euler(pitchDeg, 0f, 0f);

            b.AddBox(
                new Vector3(0f, -frontDropY * 0.5f + 0.05f, frontSpanZ * 0.5f),
                new Vector3(8.66f, 0.09f, slopeLen),
                ColClayTileUpper,
                slopeRot);

            // Exposed underside timber rafters, purlins & forged-iron ridge strap hinges
            float[] postXs = { -2.55f, -0.52f, 1.52f, 3.55f, 5.48f };
            foreach (float px in postXs)
            {
                b.AddBox(
                    new Vector3(px - 1.46f, -frontDropY * 0.5f - 0.02f, frontSpanZ * 0.5f),
                    new Vector3(0.09f, 0.10f, slopeLen - 0.10f),
                    ColWarmTimber,
                    slopeRot);
            }
            foreach (float frac in new[] { 0.28f, 0.62f, 0.92f })
            {
                b.AddBox(
                    new Vector3(0f, -frontDropY * frac - 0.04f, frontSpanZ * frac),
                    new Vector3(8.54f, 0.07f, 0.08f),
                    ColIronwoodDark,
                    slopeRot);
            }
            foreach (float hx in new[] { -3.40f, -1.15f, 1.15f, 3.40f })
            {
                b.AddBox(new Vector3(hx, 0.07f, 0.16f), new Vector3(0.09f, 0.05f, 0.44f), ColForgedIron);
            }
            return b.ToMesh("TayMill_CutawayRoofPanel_Mesh");
        }

        private static Mesh BuildWestSwingShutterMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Hinged at (-2.55, 2.04, 2.52); extends +X across left sawmill bay
            b.AddBox(new Vector3(0.98f, 0f, 0f), new Vector3(1.96f, 2.48f, 0.065f), ColWarmTimber);
            b.AddBox(new Vector3(0.66f, -0.82f, 0f), new Vector3(1.32f, 0.055f, 0.088f), ColForgedIron);
            b.AddBox(new Vector3(0.66f,  0.82f, 0f), new Vector3(1.32f, 0.055f, 0.088f), ColForgedIron);
            return b.ToMesh("TayMill_CutawayShutterWest_Mesh");
        }

        private static Mesh BuildTopAwningShutterMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Top-hinged Tày cửa chống awning shutter at (-0.52, 3.56, 2.52): folds UPWARD overhead when cutaway opens!
            b.AddBox(new Vector3(1.02f, -1.24f, 0f), new Vector3(2.02f, 2.48f, 0.065f), ColWarmTimber);
            b.AddBox(new Vector3(0.32f, -0.62f, 0f), new Vector3(0.06f, 1.24f, 0.088f), ColForgedIron);
            b.AddBox(new Vector3(1.72f, -0.62f, 0f), new Vector3(0.06f, 1.24f, 0.088f), ColForgedIron);
            return b.ToMesh("TayMill_CutawayShutterEast_Mesh");
        }

        // =====================================================================
        // 4. EVN 3x114 MW POWERHOUSE CUTAWAY & FRANCIS SPIDER ROTOR BUILDERS
        // =====================================================================

        private static Mesh BuildPowerhouseTurbineHallInteriorMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            const float hallX0 = -33.6f;
            const float hallX1 = 44.6f;
            const float hallMidX = 5.5f;
            const float hallSpanX = hallX1 - hallX0; // 78.2m
            const float floorTopY = PowerhouseTerrazzoTopY; // 0.92m (clears all substructure & toe triangles!)
            const float floorBotY = 0.70f;
            const float galleryTopY = 1.34f;
            const float unitZ = 2.0f;
            const float pitHalfSq = 6.50f;
            const float pitBandZ0 = unitZ - pitHalfSq; // -4.50m
            const float pitBandZ1 = unitZ + pitHalfSq; // +8.50m
            const float pitBottomY = -1.05f;
            float[] unitXs = { -21.0f, 5.4f, 31.8f };

            // --- 1. True Perforated Checkered Terrazzo Floor with 3 Circular R = 4.92m Open Turbine-Pit Cutouts ---
            // Upstream floor strip (-10.8 .. -4.5m) & downstream observation aisle (+8.5 .. +14.2m)
            AppendCheckeredTerrazzoRect(b, hallX0, hallX1, -10.8f, pitBandZ0, floorBotY, floorTopY, 24, 2, 0);
            AppendCheckeredTerrazzoRect(b, hallX0, hallX1, pitBandZ1, 14.2f, floorBotY, floorTopY, 24, 2, 1);

            // 4 rectangular checkered terrazzo aisles flanking the three 13.0m x 13.0m perforated pit bays
            AppendCheckeredTerrazzoRect(b, hallX0,               unitXs[0] - pitHalfSq, pitBandZ0, pitBandZ1, floorBotY, floorTopY, 2, 4, 0);
            AppendCheckeredTerrazzoRect(b, unitXs[0] + pitHalfSq, unitXs[1] - pitHalfSq, pitBandZ0, pitBandZ1, floorBotY, floorTopY, 4, 4, 1);
            AppendCheckeredTerrazzoRect(b, unitXs[1] + pitHalfSq, unitXs[2] - pitHalfSq, pitBandZ0, pitBandZ1, floorBotY, floorTopY, 4, 4, 0);
            AppendCheckeredTerrazzoRect(b, unitXs[2] + pitHalfSq, hallX1,               pitBandZ0, pitBandZ1, floorBotY, floorTopY, 2, 4, 1);

            // Raised reinforced-concrete Upstream Governor & SCADA Gallery Platform (-16.2 .. -10.8m, Y = 1.34m)
            b.AddBox(new Vector3(hallMidX, (floorBotY + galleryTopY) * 0.5f, -13.5f), new Vector3(hallSpanX, galleryTopY - floorBotY, 5.45f), ColPhConcrete);
            b.AddBox(new Vector3(hallMidX, galleryTopY + 0.02f, -10.85f), new Vector3(hallSpanX, 0.05f, 0.22f), ColSafetyYellow);
            b.AddBox(new Vector3(hallMidX, galleryTopY + 0.92f, -10.92f), new Vector3(hallSpanX - 1.2f, 0.065f, 0.065f), ColSafetyYellow);
            b.AddBox(new Vector3(hallMidX, galleryTopY + 0.48f, -10.92f), new Vector3(hallSpanX - 1.2f, 0.050f, 0.050f), ColSafetyYellow);
            for (int gp = 0; gp <= 18; gp++)
            {
                float gx = Mathf.Lerp(hallX0 + 0.8f, hallX1 - 0.8f, gp / 18.0f);
                b.AddBox(new Vector3(gx, galleryTopY + 0.48f, -10.92f), new Vector3(0.07f, 0.96f, 0.07f), ColSafetyYellow);
            }
            // Gallery access steps from terrazzo floor (0.92m) up to upstream SCADA/Governor deck (1.34m)
            foreach (float stepX in new[] { -13.2f, 13.2f, 39.2f })
            {
                b.AddBox(new Vector3(stepX, floorTopY + 0.105f, -10.52f), new Vector3(1.85f, 0.21f, 0.52f), ColPhConcrete);
                b.AddBox(new Vector3(stepX, floorTopY + 0.21f,  -10.82f), new Vector3(1.85f, 0.42f, 0.36f), ColPhCreamWall);
            }

            // Safety-yellow inspection aisle boundary stripes
            b.AddBox(new Vector3(hallMidX, floorTopY + 0.018f, -6.2f), new Vector3(76.4f, 0.028f, 0.20f), ColSafetyYellow);
            b.AddBox(new Vector3(hallMidX, floorTopY + 0.018f, 10.6f), new Vector3(76.4f, 0.028f, 0.20f), ColSafetyYellow);

            // --- 2. Crisp Trimmed Architectural Cutaway Aperture Frame Molding & Interior Structural Shell ---
            // Downstream lower cutaway sill wall, bullnose coping, EVN-blue fascia trim & safety-yellow observation handrail
            b.AddBox(new Vector3(hallMidX, 2.02f, 14.32f), new Vector3(78.8f, 2.38f, 0.96f), ColPhCreamWall);
            b.AddBox(new Vector3(hallMidX, 3.22f, 14.36f), new Vector3(79.4f, 0.22f, 1.32f), ColPhConcrete);
            b.AddBox(new Vector3(hallMidX, 2.98f, 14.86f), new Vector3(79.2f, 0.28f, 0.36f), ColEvnBlue);
            b.AddBox(new Vector3(hallMidX, 4.14f, 13.84f), new Vector3(77.4f, 0.08f, 0.08f), ColSafetyYellow);
            b.AddBox(new Vector3(hallMidX, 3.70f, 13.84f), new Vector3(77.4f, 0.06f, 0.06f), ColSafetyYellow);
            for (int rp = -8; rp <= 10; rp++)
            {
                b.AddBox(new Vector3(rp * 4.2f, 3.72f, 13.84f), new Vector3(0.08f, 0.92f, 0.08f), ColSafetyYellow);
            }

            // Downstream cutaway sill nameplate ('NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG') visible even when roof hatch hinges open!
            b.AddBox(new Vector3(-11.5f, 2.02f, 14.84f), new Vector3(24.6f, 1.42f, 0.16f), ColPhCreamWall);
            b.AddBox(new Vector3(-11.5f, 2.02f, 14.92f), new Vector3(23.8f, 1.14f, 0.12f), ColEvnBlue);
            AppendVietnameseReliefInscription(
                b,
                "NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG",
                center: new Vector3(-11.5f, 1.98f, 15.02f),
                textRightDir: Vector3.left,
                textUpDir: Vector3.up,
                faceOutwardNormal: Vector3.forward,
                charWidth: 0.56f,
                charHeight: 0.68f,
                charAdvance: 0.72f,
                spaceAdvance: 0.42f,
                strokeWidth: 0.11f,
                reliefDepth: 0.10f,
                primaryColor: ColPhCreamWall,
                accentAmpersandColor: ColTurmericGold);

            // Inward-facing upstream wall & end gable walls + beveled cutaway jamb casings masking all carved shell edges!
            b.AddBox(new Vector3(hallMidX, 10.1f, -16.45f), new Vector3(79.4f, 18.8f, 0.92f), ColPhCreamWall);
            b.AddBox(new Vector3(hallMidX, 19.35f, -16.15f), new Vector3(79.8f, 0.65f, 1.45f), ColEvnBlue);

            foreach (float endX in new[] { -33.5f, 44.5f })
            {
                float inwardSign = endX < 0f ? 1.0f : -1.0f;
                b.AddBox(new Vector3(endX, 10.1f, -1.1f), new Vector3(0.96f, 18.8f, 31.6f), ColPhCreamWall);

                // Vertical cutaway jamb pilaster casing & EVN-blue reveal along the carved front wall edge (Z = +14.4m)
                b.AddBox(new Vector3(endX + inwardSign * 0.22f, 11.4f, 14.45f), new Vector3(1.52f, 16.8f, 1.48f), ColPhConcrete);
                b.AddBox(new Vector3(endX + inwardSign * 0.18f, 11.4f, 15.02f), new Vector3(1.18f, 16.8f, 0.36f), ColEvnBlue);

                // Vaulted gable tympanum & sloped EVN-blue cutaway rake bargeboard sealing roof-cut ends (Y: 19.2 -> 26.5m)
                b.AddFrustumBox(
                    new Vector3(endX, 19.15f, -1.1f),
                    new Vector2(0.92f, 31.6f),
                    new Vector2(0.84f, 3.2f),
                    7.25f,
                    ColPhCreamWall,
                    ColPhConcrete,
                    capTop: true);

                Vector3 rakeBot = new Vector3(endX + inwardSign * 0.15f, 19.6f, 15.6f);
                Vector3 rakeTop = new Vector3(endX + inwardSign * 0.15f, 26.5f, -1.2f);
                Vector3 rakeSeg = rakeTop - rakeBot;
                float rakeLen = rakeSeg.magnitude;
                Quaternion rakeRot = Quaternion.LookRotation(rakeSeg / rakeLen, Vector3.up);
                b.AddBox((rakeBot + rakeTop) * 0.5f, new Vector3(1.32f, 0.62f, rakeLen + 0.4f), ColEvnBlue, rakeRot);
                b.AddBox((rakeBot + rakeTop) * 0.5f + Vector3.down * 0.32f, new Vector3(1.48f, 0.28f, rakeLen + 0.4f), ColPhCreamWall, rakeRot);
            }

            // Continuous Ridge Cutaway Architrave Box-Girder + 8 Upstream Vaulted Roof Rafters (Zero raw cut edge at ridge!)
            b.AddBox(new Vector3(hallMidX, 26.25f, -1.2f), new Vector3(80.2f, 0.72f, 1.15f), ColEvnBlue);
            b.AddBox(new Vector3(hallMidX, 25.78f, -1.2f), new Vector3(79.8f, 0.34f, 0.88f), ColForgedShaft);
            for (int tr = 0; tr < 8; tr++)
            {
                float tx = Mathf.Lerp(-30.5f, 41.5f, tr / 7.0f);
                Vector3 upEave = new Vector3(tx, 19.2f, -16.0f);
                Vector3 ridgePt = new Vector3(tx, 26.0f, -1.2f);
                Vector3 rDelta = ridgePt - upEave;
                float rLen = rDelta.magnitude;
                b.AddBox((upEave + ridgePt) * 0.5f, new Vector3(0.36f, 0.52f, rLen), ColForgedShaft, Quaternion.LookRotation(rDelta / rLen, Vector3.up));
            }

            // Prominent Interior Turbine-Hall Fascia Banner ('NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG') on upper rear gallery wall!
            const float bannerX = 11.8f;
            const float bannerY = 10.6f;
            b.AddBox(new Vector3(bannerX, bannerY, -15.92f), new Vector3(33.6f, 2.52f, 0.24f), ColPhCreamWall);
            b.AddBox(new Vector3(bannerX, bannerY, -15.78f), new Vector3(32.8f, 2.08f, 0.18f), ColEvnBlue);
            foreach (float starDx in new[] { 14.9f, -14.9f })
            {
                Vector3 badgePos = new Vector3(bannerX + starDx, bannerY, -15.66f);
                b.AddBox(badgePos, new Vector3(1.24f, 1.24f, 0.14f), ColDaoCrimson);
                b.AddBox(badgePos + Vector3.forward * 0.06f, new Vector3(0.68f, 0.68f, 0.12f), ColTurmericGold, Quaternion.Euler(0f, 0f, 45f));
            }
            AppendVietnameseReliefInscription(
                b,
                "NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG",
                center: new Vector3(bannerX, bannerY - 0.08f, -15.64f),
                textRightDir: Vector3.left,
                textUpDir: Vector3.up,
                faceOutwardNormal: Vector3.forward,
                charWidth: 0.72f,
                charHeight: 0.94f,
                charAdvance: 0.92f,
                spaceAdvance: 0.54f,
                strokeWidth: 0.15f,
                reliefDepth: 0.14f,
                primaryColor: ColPhCreamWall,
                accentAmpersandColor: ColTurmericGold);

            // --- 3. 3x114 MW Open Turbine-Pit Wells, Open-Bore Stators, Spiral Stairs, Governors, Oil Tanks & IPB Risers ---
            for (int u = 0; u < 3; u++)
            {
                float ux = unitXs[u];

                // A. Perforated 13m x 13m Terrazzo Collar around exact circular R = 4.92m Open Turbine-Pit Cutout!
                AppendPerforatedSquarePitCollar(
                    b,
                    ux,
                    unitZ,
                    pitHalfSq,
                    PowerhousePitCutoutRadiusM,
                    floorBotY,
                    floorTopY,
                    u);

                // B. Recessed Dark Turbine-Pit Well (Y = -1.05..+0.92m) + Francis Head-Cover & Wicket-Gate Servomotor Ring
                AppendHollowAnnularCylinderY(
                    b,
                    new Vector3(ux, pitBottomY, unitZ),
                    4.74f,
                    PowerhousePitCutoutRadiusM + 0.04f,
                    floorTopY - pitBottomY,
                    32,
                    ColCabinetSlate);
                b.AddCylinderY(new Vector3(ux, pitBottomY - 0.08f, unitZ), 0.10f, 4.86f, 4.86f, 28, ColPhPitVoid);
                b.AddCylinderY(new Vector3(ux, pitBottomY + 0.02f, unitZ), 0.56f, 2.85f, 2.30f, 20, ColEvnBlue);
                AppendHollowAnnularCylinderY(b, new Vector3(ux, pitBottomY + 0.58f, unitZ), 2.08f, 2.46f, 0.18f, 20, ColSafetyYellow);
                for (int wg = 0; wg < 12; wg++)
                {
                    Quaternion wgRot = Quaternion.Euler(0f, wg * 30.0f, 0f);
                    b.AddBox(
                        new Vector3(ux, pitBottomY + 0.42f, unitZ) + wgRot * new Vector3(0f, 0f, 2.68f),
                        new Vector3(0.14f, 0.24f, 0.52f),
                        ColForgedShaft,
                        wgRot);
                }
                // 8 radial concrete stator sole piers inside the R = 4.92m pit well (preserving sunken dark inspection trench!)
                for (int sp = 0; sp < 8; sp++)
                {
                    Quaternion pRot = Quaternion.Euler(0f, sp * 45.0f + 22.5f, 0f);
                    b.AddBox(
                        new Vector3(ux, (pitBottomY + 1.08f) * 0.5f, unitZ) + pRot * new Vector3(0f, 0f, 4.22f),
                        new Vector3(0.68f, 1.08f - pitBottomY, 0.92f),
                        ColPhConcrete,
                        pRot);
                }

                // C. Open-Bore EVN Cobalt-Blue Stator Barrel + Laminated Iron Core + Copper End-Winding Coils + 12 Air Coolers
                Vector3 statorBase = new Vector3(ux, 1.04f, unitZ);
                AppendHollowAnnularCylinderY(b, statorBase, 3.82f, 4.62f, 0.48f, 28, ColPhCreamWall);
                AppendHollowAnnularCylinderY(b, statorBase + Vector3.up * 0.48f, 3.82f, 4.54f, 2.38f, 28, ColEvnBlue);
                AppendHollowAnnularCylinderY(b, statorBase + Vector3.up * 2.86f, 3.70f, 4.68f, 0.38f, 28, ColPhCreamWall);

                // Laminated silicon-steel stator core + 24 vertical core slot ribs inside the open bore
                AppendHollowAnnularCylinderY(b, new Vector3(ux, 1.76f, unitZ), 3.64f, 3.84f, 1.76f, 28, ColStatorIron);
                for (int rib = 0; rib < 24; rib++)
                {
                    Quaternion rRot = Quaternion.Euler(0f, rib * 15.0f + 7.5f, 0f);
                    b.AddBox(
                        new Vector3(ux, 2.64f, unitZ) + rRot * new Vector3(0f, 0f, 3.63f),
                        new Vector3(0.12f, 1.72f, 0.08f),
                        ColPhPitVoid,
                        rRot);
                }

                // Lower & upper copper stator end-winding coil rings + 24 angled copper involute coil knuckles
                AppendHollowAnnularCylinderY(b, new Vector3(ux, 1.54f, unitZ), 3.68f, 3.96f, 0.22f, 28, ColCopperDark);
                AppendHollowAnnularCylinderY(b, new Vector3(ux, 3.52f, unitZ), 3.66f, 3.98f, 0.26f, 28, ColCopperPole);
                for (int c = 0; c < 24; c++)
                {
                    Quaternion cRot = Quaternion.Euler(0f, c * 15.0f, 0f);
                    b.AddBox(
                        new Vector3(ux, 3.76f, unitZ) + cRot * new Vector3(0f, 0f, 3.78f),
                        new Vector3(0.16f, 0.18f, 0.32f),
                        (c % 2 == 0) ? ColCopperBright : ColCopperPole,
                        cRot * Quaternion.Euler(0f, 24f, 0f));
                }

                // 12 radial stator air-cooler heat-exchanger housings + louvered grilles + cooling header ring
                AppendHollowAnnularCylinderY(b, new Vector3(ux, 1.62f, unitZ), 4.52f, 4.66f, 0.12f, 24, ColEvnBlue);
                for (int k = 0; k < 12; k++)
                {
                    float angDeg = k * 30.0f;
                    Quaternion kRot = Quaternion.Euler(0f, angDeg, 0f);
                    b.AddBox(new Vector3(ux, 2.72f, unitZ) + kRot * new Vector3(0f, 0f, 4.62f), new Vector3(0.92f, 1.88f, 0.26f), ColPhCreamWall, kRot);
                    b.AddBox(new Vector3(ux, 2.72f, unitZ) + kRot * new Vector3(0f, 0f, 4.74f), new Vector3(0.68f, 1.42f, 0.08f), ColCabinetSlate, kRot);
                }

                // Double-rail safety-yellow circular stator walkway handrail (with stair entry gap around 55..85 deg!)
                for (int postIdx = 0; postIdx < 16; postIdx++)
                {
                    float pDeg = postIdx * 22.5f;
                    if (pDeg > 52.0f && pDeg < 82.0f) continue;
                    Quaternion hpRot = Quaternion.Euler(0f, pDeg, 0f);
                    b.AddBox(new Vector3(ux, 4.76f, unitZ) + hpRot * new Vector3(0f, 0f, 4.56f), new Vector3(0.075f, 0.96f, 0.075f), ColSafetyYellow, hpRot);
                }
                AppendArcHandrailY(b, new Vector3(ux, 4.76f, unitZ), 4.56f, 82.0f, 412.0f, 22, 0.055f, ColSafetyYellow);
                AppendArcHandrailY(b, new Vector3(ux, 5.22f, unitZ), 4.56f, 82.0f, 412.0f, 22, 0.068f, ColSafetyYellow);

                // D. Spiral Steel Unit Access Stairway climbing around stator flank from terrazzo floor (0.92m) to stator deck (4.24m)
                const int spiralSteps = 12;
                const float stairStartDeg = 148.0f;
                const float stairEndDeg = 66.0f;
                Vector3 prevRailPt = Vector3.zero;
                Vector3 prevStringerPt = Vector3.zero;
                for (int st = 0; st <= spiralSteps; st++)
                {
                    float frac = st / (float)spiralSteps;
                    float sDeg = Mathf.Lerp(stairStartDeg, stairEndDeg, frac);
                    float sRad = sDeg * Mathf.Deg2Rad;
                    float sy = Mathf.Lerp(floorTopY + 0.08f, 4.22f, frac);
                    Vector3 radDir = new Vector3(Mathf.Sin(sRad), 0f, Mathf.Cos(sRad));
                    Quaternion stRot = Quaternion.Euler(0f, sDeg, 0f);

                    if (st < spiralSteps)
                    {
                        b.AddBox(
                            new Vector3(ux, sy, unitZ) + radDir * 5.26f,
                            new Vector3(0.36f, 0.065f, 0.86f),
                            ColForgedShaft,
                            stRot);
                    }
                    if (st % 2 == 0)
                    {
                        b.AddBox(
                            new Vector3(ux, sy + 0.48f, unitZ) + radDir * 5.66f,
                            new Vector3(0.06f, 0.96f, 0.06f),
                            ColSafetyYellow,
                            stRot);
                    }

                    Vector3 curRailPt = new Vector3(ux, sy + 0.96f, unitZ) + radDir * 5.66f;
                    Vector3 curStrPt  = new Vector3(ux, sy - 0.04f, unitZ) + radDir * 5.64f;
                    if (st > 0)
                    {
                        b.AddTubeAlongPolyline(new[] { prevRailPt, curRailPt }, 0.038f, 0.038f, 6, ColSafetyYellow, ColSafetyYellow);
                        b.AddTubeAlongPolyline(new[] { prevStringerPt, curStrPt }, 0.055f, 0.055f, 6, ColForgedShaft, ColForgedShaft);
                    }
                    prevRailPt = curRailPt;
                    prevStringerPt = curStrPt;
                }

                // E. 45° Diagonal 4-Arm EVN-Blue Upper Bracket Bridge (Giá chữ thập trên) + Central Thrust-Bearing Housing
                for (int arm = 0; arm < 4; arm++)
                {
                    Quaternion aRot = Quaternion.Euler(0f, 45.0f + arm * 90.0f, 0f);
                    b.AddBox(new Vector3(ux, 4.54f, unitZ) + aRot * new Vector3(0f, 0f, 2.38f), new Vector3(0.68f, 0.52f, 2.95f), ColEvnBlue, aRot);
                    b.AddBox(new Vector3(ux, 4.83f, unitZ) + aRot * new Vector3(0f, 0f, 2.38f), new Vector3(0.74f, 0.08f, 2.98f), ColSafetyYellow, aRot);
                }
                AppendHollowAnnularCylinderY(b, new Vector3(ux, 4.22f, unitZ), 0.66f, 1.22f, 0.72f, 18, ColEvnBlue);

                // F. Hydraulic Speed-Governor Cabinet + Twin Red/Blue Pressure Oil Accumulator Tanks on Upstream Gallery
                float govX = ux + 2.85f;
                b.AddBox(new Vector3(govX, galleryTopY + 1.18f, -13.1f), new Vector3(2.55f, 2.36f, 1.18f), ColEvnBlue);
                b.AddBox(new Vector3(govX, galleryTopY + 2.40f, -13.1f), new Vector3(2.68f, 0.14f, 1.28f), ColPhCreamWall);
                b.AddBox(new Vector3(govX, galleryTopY + 1.62f, -12.48f), new Vector3(2.05f, 0.72f, 0.08f), ColScadaScreenGlow);
                b.AddBox(new Vector3(govX, galleryTopY + 0.95f, -12.48f), new Vector3(1.85f, 0.28f, 0.08f), ColScadaCyanGlow);

                // Twin high-pressure governor oil accumulator vessels (Oxide-Red & EVN Cobalt-Blue domed pressure tanks!)
                float[] accXs = { ux + 4.95f, ux + 6.32f };
                Color32[] accCols = { ColDaoCrimson, ColEvnBlue };
                for (int a = 0; a < 2; a++)
                {
                    Vector3 accBase = new Vector3(accXs[a], galleryTopY, -13.15f);
                    b.AddCylinderY(accBase, 0.28f, 0.62f, 0.58f, 14, ColCabinetSlate);
                    b.AddCylinderY(accBase + Vector3.up * 0.28f, 2.32f, 0.56f, 0.56f, 16, accCols[a]);
                    b.AddCylinderY(accBase + Vector3.up * 2.60f, 0.36f, 0.56f, 0.18f, 16, accCols[a]);
                    b.AddBox(accBase + new Vector3(0f, 1.85f, 0.58f), new Vector3(0.24f, 0.24f, 0.08f), ColPhCreamWall);
                    // Hydraulic oil manifold pipe linking accumulator to speed-governor cabinet
                    b.AddTubeAlongPolyline(
                        new[]
                        {
                            accBase + new Vector3(0f, 0.72f, 0.45f),
                            new Vector3(govX + 1.1f, galleryTopY + 0.72f, -12.70f)
                        },
                        0.065f, 0.065f, 8, ColForgedShaft, ColForgedShaft);
                }

                // G. 3-Phase Aluminum IPB (Isolated-Phase Bus) Busduct Risers from Stator Pit into Step-Up Transformer Wall
                float[] phaseOffsets = { -1.55f, 0f, 1.55f };
                Color32[] phaseBandCols = { ColDaoCrimson, ColPhaseGreen, ColSafetyYellow };
                for (int ph = 0; ph < 3; ph++)
                {
                    float px = ux + phaseOffsets[ph];
                    b.AddTubeAlongPolyline(
                        new[]
                        {
                            new Vector3(px, 1.15f, -3.15f),
                            new Vector3(px, 3.88f, -3.15f),
                            new Vector3(px, 3.88f, -16.05f)
                        },
                        0.30f, 0.30f, 10, ColAluminumBus, ColAluminumBus);
                    // Phase-identifying collar ring (Red / Green / Yellow) + steel portal support legs
                    AppendHollowAnnularCylinderY(b, new Vector3(px, 2.45f, -3.15f), 0.29f, 0.35f, 0.22f, 10, phaseBandCols[ph]);
                    b.AddBox(new Vector3(px, 3.88f, -15.85f), new Vector3(0.86f, 0.86f, 0.24f), phaseBandCols[ph]);
                    b.AddBox(new Vector3(px, 2.32f, -8.20f), new Vector3(0.18f, 2.85f, 0.18f), ColForgedShaft);
                }
            }

            // --- 4. Two Illuminated 5-Screen SCADA Control Room Operator Desks along Rear Gallery ---
            foreach (float scadaX in new[] { -8.8f, 17.6f })
            {
                // Multi-bay SCADA mimic-bus & protection relay cabinet wall
                b.AddBox(new Vector3(scadaX, galleryTopY + 1.42f, -14.65f), new Vector3(8.90f, 2.84f, 0.96f), ColCabinetSlate);
                b.AddBox(new Vector3(scadaX, galleryTopY + 2.90f, -14.60f), new Vector3(9.12f, 0.22f, 1.12f), ColEvnBlue);

                // 5 illuminated high-contrast SCADA telemetry & mimic-diagram screens (nightGlow >= 250 -> crisp in daytime!)
                for (int scr = -2; scr <= 2; scr++)
                {
                    float sx = scadaX + scr * 1.68f;
                    Color32 screenGlow = (scr % 2 == 0) ? ColScadaScreenGlow : ColScadaCyanGlow;
                    b.AddBox(new Vector3(sx, galleryTopY + 1.76f, -14.14f), new Vector3(1.42f, 0.92f, 0.08f), screenGlow);
                    b.AddBox(new Vector3(sx, galleryTopY + 1.02f, -14.14f), new Vector3(1.36f, 0.28f, 0.08f), ColScadaScreenGlow);

                    Color32 lampCol = scr < 0 ? ColPhaseGreen : (scr == 0 ? ColSafetyYellow : ColDaoCrimson);
                    b.AddBox(new Vector3(sx, galleryTopY + 2.42f, -14.14f), new Vector3(0.92f, 0.16f, 0.08f), lampCol);
                }

                // Operator engineering control desk + 3 desktop LCD monitors + 2 swivel operator chairs
                b.AddBox(new Vector3(scadaX, galleryTopY + 0.42f, -12.35f), new Vector3(4.60f, 0.82f, 1.05f), ColPhCreamWall);
                b.AddBox(new Vector3(scadaX, galleryTopY + 0.85f, -12.35f), new Vector3(4.76f, 0.08f, 1.16f), ColWarmTimber);
                for (int mon = -1; mon <= 1; mon++)
                {
                    float mx = scadaX + mon * 1.28f;
                    b.AddBox(new Vector3(mx, galleryTopY + 1.18f, -12.52f), new Vector3(0.86f, 0.54f, 0.06f), ColCabinetSlate);
                    b.AddBox(new Vector3(mx, galleryTopY + 1.18f, -12.48f), new Vector3(0.78f, 0.46f, 0.04f), ColScadaCyanGlow);
                }
                foreach (float chOff in new[] { -1.15f, 1.15f })
                {
                    Vector3 chBase = new Vector3(scadaX + chOff, galleryTopY, -11.48f);
                    b.AddCylinderY(chBase, 0.48f, 0.28f, 0.08f, 8, ColForgedShaft);
                    b.AddBox(chBase + new Vector3(0f, 0.52f, 0f), new Vector3(0.56f, 0.10f, 0.54f), ColEvnBlue);
                    b.AddBox(chBase + new Vector3(0f, 0.86f, 0.24f), new Vector3(0.52f, 0.62f, 0.10f), ColEvnBlue);
                }
            }

            // --- 5. Erection/Maintenance Laydown Bay: Spare 13-Blade Copper-Bronze Francis Runner on Timber Cribbing ---
            const float runnerX = -7.6f;
            const float runnerZ = 6.0f;
            // Cross-stacked heavy hardwood timber cribbing sleepers
            foreach (float cz in new[] { -1.35f, 1.35f })
            {
                b.AddBox(new Vector3(runnerX, floorTopY + 0.18f, runnerZ + cz), new Vector3(4.20f, 0.36f, 0.44f), ColWarmTimber);
            }
            foreach (float cx in new[] { -1.35f, 1.35f })
            {
                b.AddBox(new Vector3(runnerX + cx, floorTopY + 0.52f, runnerZ), new Vector3(0.44f, 0.32f, 4.10f), ColIronwoodDark);
            }
            // Sculpted Copper-Bronze Spare Francis Turbine Runner (outer discharge band, conical crown & 13 twisted blades!)
            Vector3 runnerOrigin = new Vector3(runnerX, floorTopY + 0.68f, runnerZ);
            AppendHollowAnnularCylinderY(b, runnerOrigin, 1.72f, 2.04f, 1.18f, 24, ColCopperPole);
            AppendHollowAnnularCylinderY(b, runnerOrigin + Vector3.up * 1.18f, 1.56f, 1.96f, 0.22f, 24, ColCopperBright);
            b.AddCylinderY(runnerOrigin + Vector3.up * 0.15f, 1.42f, 1.48f, 0.78f, 20, ColCopperDark);
            b.AddCylinderY(runnerOrigin + Vector3.up * 1.57f, 0.42f, 0.88f, 0.88f, 18, ColForgedShaft);
            for (int bl = 0; bl < 13; bl++)
            {
                float bDeg = (bl * 360.0f) / 13.0f;
                Quaternion bRot = Quaternion.Euler(22.0f, bDeg + 24.0f, 14.0f);
                Vector3 bladePos = runnerOrigin + Quaternion.Euler(0f, bDeg, 0f) * new Vector3(0f, 0.68f, 1.52f);
                Color32 bladeCol = (bl % 2 == 0) ? ColCopperBright : ColCopperPole;
                b.AddBox(bladePos, new Vector3(0.14f, 1.12f, 0.82f), bladeCol, bRot);
            }
            // Safety-yellow laydown stanchions around the spare runner cribbing
            foreach (float sx in new[] { -2.55f, 2.55f })
            {
                foreach (float sz in new[] { -2.45f, 2.45f })
                {
                    b.AddBox(new Vector3(runnerX + sx, floorTopY + 0.48f, runnerZ + sz), new Vector3(0.10f, 0.96f, 0.10f), ColSafetyYellow);
                }
            }

            // Companion spare thrust-bearing pad rack & maintenance workbench in +X end service bay (X = +40.8m)
            b.AddBox(new Vector3(41.2f, floorTopY + 0.58f, 4.2f), new Vector3(3.8f, 1.16f, 1.45f), ColEvnBlue);
            b.AddBox(new Vector3(41.2f, floorTopY + 1.20f, 4.2f), new Vector3(4.0f, 0.10f, 1.60f), ColWarmTimber);
            AppendHollowAnnularCylinderY(b, new Vector3(41.0f, floorTopY + 0.02f, -1.6f), 0.95f, 1.68f, 0.52f, 18, ColForgedShaft);

            // --- 6. 16 Indoor Crane Runway Columns + 340T Overhead Bridge Crane, Crab Trolley, Hoist Cables & Hook Block ---
            const float runwayY = 15.10f;
            // 10 stepped concrete crane columns along upstream wall + 3 on -X wall + 3 on +X wall = 16 indoor columns!
            for (int c = 0; c < 10; c++)
            {
                float cx = Mathf.Lerp(-32.4f, 43.4f, c / 9.0f);
                float colBaseY = galleryTopY;
                float colH = runwayY - colBaseY;
                b.AddBox(new Vector3(cx, colBaseY + colH * 0.5f, -15.62f), new Vector3(0.86f, colH, 0.92f), ColPhConcrete);
                b.AddBox(new Vector3(cx, runwayY - 0.55f, -15.05f), new Vector3(0.92f, 1.10f, 1.28f), ColPhWeathered);
            }
            foreach (float endColX in new[] { -32.9f, 43.9f })
            {
                foreach (float endColZ in new[] { -8.2f, 2.4f, 13.35f })
                {
                    float colH = runwayY - floorTopY;
                    b.AddBox(new Vector3(endColX, floorTopY + colH * 0.5f, endColZ), new Vector3(0.86f, colH, 0.88f), ColPhConcrete);
                    b.AddBox(new Vector3(endColX, runwayY - 0.52f, endColZ), new Vector3(1.18f, 1.02f, 1.12f), ColPhWeathered);
                }
            }

            // Full-length steel crane-runway I-beams & safety-yellow crane rails spanning Z = -14.85m and Z = +13.35m
            foreach (float rz in new[] { -14.85f, 13.35f })
            {
                b.AddBox(new Vector3(hallMidX, runwayY, rz), new Vector3(77.8f, 0.68f, 0.58f), ColForgedShaft);
                b.AddBox(new Vector3(hallMidX, runwayY + 0.42f, rz), new Vector3(77.8f, 0.16f, 0.22f), ColSafetyYellow);
            }

            // 340T Double-Girder Safety-Yellow Bridge Crane positioned over the Spare Francis Runner (x = -7.6m)
            const float craneX = runnerX;
            const float craneMidZ = -0.75f;
            const float craneSpanZ = 28.2f;
            foreach (float ez in new[] { -14.85f, 13.35f })
            {
                b.AddBox(new Vector3(craneX, runwayY + 0.78f, ez), new Vector3(4.8f, 0.68f, 0.86f), ColSafetyYellow);
            }
            foreach (float gx in new[] { craneX - 1.45f, craneX + 1.45f })
            {
                b.AddBox(new Vector3(gx, 16.32f, craneMidZ), new Vector3(0.88f, 1.42f, craneSpanZ + 0.6f), ColSafetyYellow);
                b.AddBox(new Vector3(gx, 17.08f, craneMidZ), new Vector3(0.28f, 0.14f, craneSpanZ + 0.4f), ColForgedShaft);
            }
            // Maintenance catwalk + safety-yellow handrail + underslung operator cab
            b.AddBox(new Vector3(craneX + 2.15f, 16.92f, craneMidZ), new Vector3(0.72f, 0.12f, craneSpanZ - 0.8f), ColForgedShaft);
            b.AddBox(new Vector3(craneX + 2.46f, 17.82f, craneMidZ), new Vector3(0.08f, 0.08f, craneSpanZ - 0.8f), ColSafetyYellow);
            b.AddBox(new Vector3(craneX + 1.65f, 14.75f, -10.8f), new Vector3(1.85f, 1.75f, 2.15f), ColSafetyYellow);
            b.AddBox(new Vector3(craneX + 1.65f, 14.82f, -9.68f), new Vector3(1.52f, 0.95f, 0.12f), ColScadaCyanGlow);

            // Crab Hoist Trolley + 4 Taut Hoist Wire-Rope Cables + Heavy 340T Sheave Hook Block & Forged Ramshorn Hook!
            b.AddBox(new Vector3(craneX, 17.55f, runnerZ), new Vector3(4.10f, 1.18f, 3.45f), ColRotorOrange);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(craneX - 1.35f, 17.95f, runnerZ - 0.55f), new Vector3(craneX + 1.35f, 17.95f, runnerZ - 0.55f) },
                0.42f, 0.42f, 12, ColForgedShaft, ColForgedShaft);
            b.AddTubeAlongPolyline(
                new[] { new Vector3(craneX - 1.35f, 17.95f, runnerZ + 0.55f), new Vector3(craneX + 1.35f, 17.95f, runnerZ + 0.55f) },
                0.42f, 0.42f, 12, ColForgedShaft, ColForgedShaft);

            const float hookBlockY = 9.45f;
            foreach (float rOffX in new[] { -0.58f, 0.58f })
            {
                foreach (float rOffZ in new[] { -0.38f, 0.38f })
                {
                    b.AddTubeAlongPolyline(
                        new[]
                        {
                            new Vector3(craneX + rOffX, 17.05f, runnerZ + rOffZ),
                            new Vector3(craneX + rOffX * 0.72f, hookBlockY + 0.42f, runnerZ + rOffZ * 0.72f)
                        },
                        0.042f, 0.042f, 6, ColAluminumBus, ColForgedShaft);
                }
            }
            b.AddBox(new Vector3(craneX, hookBlockY, runnerZ), new Vector3(1.62f, 0.92f, 1.14f), ColSafetyYellow);
            b.AddBox(new Vector3(craneX, hookBlockY, runnerZ), new Vector3(1.68f, 0.26f, 1.20f), ColCabinetSlate);
            b.AddCylinderY(new Vector3(craneX, hookBlockY - 0.82f, runnerZ), 0.38f, 0.18f, 0.22f, 10, ColForgedShaft);
            // Forged-steel curved lifting hook shank below the 340T sheave block
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(craneX, hookBlockY - 0.80f, runnerZ),
                    new Vector3(craneX + 0.10f, hookBlockY - 1.22f, runnerZ),
                    new Vector3(craneX - 0.18f, hookBlockY - 1.48f, runnerZ),
                    new Vector3(craneX - 0.48f, hookBlockY - 1.26f, runnerZ),
                    new Vector3(craneX - 0.38f, hookBlockY - 0.98f, runnerZ)
                },
                0.115f, 0.068f, 8, ColForgedShaft, ColForgedIronEdge);

            return b.ToMesh("EVNPowerhouse_TurbineHallInterior_Mesh");
        }

        private static Mesh BuildFrancisGeneratorSpiderRotorMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // Forged-steel vertical main turbine-generator shaft plunging into recessed Francis pit (-0.85m .. +6.65m)
            b.AddCylinderY(new Vector3(0f, -0.85f, 0f), 7.50f, 0.58f, 0.54f, 16, ColForgedShaft);
            b.AddCylinderY(new Vector3(0f, 0.78f, 0f), 0.34f, 0.98f, 0.98f, 16, ColForgedShaft);

            // 8-arm painted terracotta-orange & safety-yellow Spider Rotor Hub + Laminated Rotor Rim (R = 2.86..3.42m)
            b.AddCylinderY(new Vector3(0f, 2.02f, 0f), 1.38f, 1.18f, 1.12f, 16, ColRotorOrange);
            AppendHollowAnnularCylinderY(b, new Vector3(0f, 1.96f, 0f), 2.84f, 3.40f, 1.44f, 24, ColRotorOrange);

            for (int sp = 0; sp < 8; sp++)
            {
                Quaternion sRot = Quaternion.Euler(0f, sp * 45.0f, 0f);
                Color32 spokeCol = (sp % 2 == 0) ? ColRotorOrange : ColSafetyYellow;
                b.AddBox(new Vector3(0f, 2.70f, 0f) + sRot * new Vector3(0f, 0f, 1.95f), new Vector3(0.38f, 0.98f, 2.06f), spokeCol, sRot);
            }

            // 4 high-contrast cream/yellow phase-index lugs on upper rotor rim
            for (int m = 0; m < 4; m++)
            {
                Quaternion mRot = Quaternion.Euler(0f, m * 90.0f, 0f);
                Color32 lugCol = (m % 2 == 0) ? ColSafetyYellow : ColPhCreamWall;
                b.AddBox(new Vector3(0f, 3.48f, 0f) + mRot * new Vector3(0f, 0f, 3.12f), new Vector3(0.76f, 0.18f, 0.54f), lugCol, mRot);
            }

            // 24 Salient Amber-Copper Field Winding Poles spinning inside the R = 3.64m stator iron core bore
            for (int p = 0; p < 24; p++)
            {
                Quaternion pRot = Quaternion.Euler(0f, p * 15.0f, 0f);
                b.AddBox(new Vector3(0f, 2.66f, 0f) + pRot * new Vector3(0f, 0f, 3.48f), new Vector3(0.30f, 1.42f, 0.24f), ColCopperPole, pRot);
            }

            // Elevated Brushless Exciter Drum + 6-Blade Yellow/Cream Cooling Fan + PMG Pilot Cap (proud above stator deck!)
            b.AddCylinderY(new Vector3(0f, 5.05f, 0f), 0.82f, 1.44f, 1.38f, 18, ColCopperPole);
            for (int fb = 0; fb < 6; fb++)
            {
                Quaternion fRot = Quaternion.Euler(16f, fb * 60.0f, 0f);
                Color32 bladeCol = (fb % 2 == 0) ? ColSafetyYellow : ColPhCreamWall;
                b.AddBox(
                    Quaternion.Euler(0f, fb * 60.0f, 0f) * new Vector3(0f, 5.96f, 0.98f),
                    new Vector3(0.28f, 0.36f, 1.58f),
                    bladeCol,
                    fRot);
            }
            b.AddCylinderY(new Vector3(0f, 6.22f, 0f), 0.48f, 0.76f, 0.62f, 14, ColRotorOrange);
            b.AddBox(new Vector3(0f, 6.76f, 0f), new Vector3(1.40f, 0.18f, 0.26f), ColPhCreamWall);

            return b.ToMesh("EVNPowerhouse_FrancisSpiderRotor_Mesh");
        }

        private static Mesh BuildPowerhouseCutawayRoofHatchMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Pivoted along ridge local (5.5, 26.6, -1.2): covers X [-34..+46] -> local [-39.5..+40.5]
            const float spanX = 80.4f;
            const float dropY = 6.6f;
            const float spanZ = 18.1f;
            float slopeLen = Mathf.Sqrt(spanZ * spanZ + dropY * dropY);
            float pitchDeg = Mathf.Atan2(dropY, spanZ) * Mathf.Rad2Deg;
            Quaternion slopeRot = Quaternion.Euler(pitchDeg, 0f, 0f);

            b.AddBox(
                new Vector3(0f, -dropY * 0.5f, spanZ * 0.5f),
                new Vector3(spanX, 0.36f, slopeLen),
                ColClayTileUpper,
                slopeRot);

            // Underside acoustic cream soffit & steel purlins visible when hinged open 76 degrees!
            b.AddBox(
                new Vector3(0f, -dropY * 0.5f - 0.24f, spanZ * 0.5f),
                new Vector3(spanX - 1.2f, 0.14f, slopeLen - 1.4f),
                ColPhCreamWall,
                slopeRot);
            foreach (float pf in new[] { 0.25f, 0.52f, 0.78f })
            {
                b.AddBox(
                    new Vector3(0f, -dropY * pf - 0.38f, spanZ * pf),
                    new Vector3(spanX - 1.4f, 0.28f, 0.26f),
                    ColForgedShaft,
                    slopeRot);
            }

            // Downstream EVN cobalt-blue eave fascia + full 'NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG' 3D relief rooftop signboard!
            b.AddBox(new Vector3(0f, -7.2f, 17.6f), new Vector3(spanX + 0.4f, 1.25f, 0.42f), ColEvnBlue);
            b.AddBox(new Vector3(0f, -5.65f, 17.6f), new Vector3(42.8f, 2.75f, 0.45f), ColPhCreamWall);
            b.AddBox(new Vector3(0f, -5.65f, 17.85f), new Vector3(41.9f, 2.22f, 0.25f), ColEvnBlue);
            b.AddBox(new Vector3(18.9f, -5.65f, 18.02f), new Vector3(1.58f, 1.58f, 0.18f), ColDaoCrimson);
            b.AddBox(new Vector3(18.9f, -5.65f, 18.10f), new Vector3(0.84f, 0.84f, 0.16f), ColTurmericGold, Quaternion.Euler(0f, 0f, 45f));
            AppendVietnameseReliefInscription(
                b,
                "NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG",
                center: new Vector3(-1.05f, -5.80f, 18.04f),
                textRightDir: Vector3.left,
                textUpDir: Vector3.up,
                faceOutwardNormal: Vector3.forward,
                charWidth: 0.92f,
                charHeight: 1.18f,
                charAdvance: 1.18f,
                spaceAdvance: 0.68f,
                strokeWidth: 0.19f,
                reliefDepth: 0.16f,
                primaryColor: ColPhCreamWall,
                accentAmpersandColor: ColTurmericGold);

            return b.ToMesh("EVNPowerhouse_CutawayRoofHatch_Mesh");
        }

        private static Mesh BuildPowerhouseCutawayFrontShutterMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            // Pivoted at eave (5.5, 19.2, 14.6): hangs downward covering Y [3.2..19.2] when closed, swings UP with cutaway!
            b.AddBox(new Vector3(0f, -8.0f, 0f), new Vector3(77.8f, 16.0f, 0.65f), ColPhCreamWall);
            for (int i = 0; i < 9; i++)
            {
                float px = -39.7f + i * 8.8f;
                b.AddBox(new Vector3(px, -8.0f, 0.24f), new Vector3(1.42f, 16.0f, 1.15f), ColPhWeathered);
                float wx = px + 4.4f;
                b.AddBox(new Vector3(wx, -10.0f, 0.05f), new Vector3(5.8f, 9.4f, 0.78f), ColAmberWindow);
                b.AddBox(new Vector3(wx, -2.8f, 0.05f), new Vector3(6.2f, 2.1f, 0.78f), ColAmberWindow);
            }
            return b.ToMesh("EVNPowerhouse_CutawayFrontShutter_Mesh");
        }

        private static void AppendCheckeredTerrazzoRect(
            GhibliMeshBuilder b,
            float x0,
            float x1,
            float z0,
            float z1,
            float yBot,
            float yTop,
            int tilesX,
            int tilesZ,
            int parityOffset)
        {
            if (x1 <= x0 + 0.05f || z1 <= z0 + 0.05f || tilesX < 1 || tilesZ < 1) return;

            float slabH = Mathf.Max(0.06f, yTop - yBot);
            float midY = (yBot + yTop) * 0.5f;
            // Solid grout under-bed so tile joints have crisp terrazzo divider lines with zero gaps
            b.AddBox(
                new Vector3((x0 + x1) * 0.5f, midY - 0.015f, (z0 + z1) * 0.5f),
                new Vector3(x1 - x0, slabH - 0.02f, z1 - z0),
                ColPhTerrazzoGrout);

            float dx = (x1 - x0) / tilesX;
            float dz = (z1 - z0) / tilesZ;
            for (int ix = 0; ix < tilesX; ix++)
            {
                for (int iz = 0; iz < tilesZ; iz++)
                {
                    Color32 tileCol = ((ix + iz + parityOffset) % 2 == 0) ? ColPhTerrazzoWarm : ColPhTerrazzoSage;
                    b.AddBox(
                        new Vector3(x0 + (ix + 0.5f) * dx, yTop - 0.025f, z0 + (iz + 0.5f) * dz),
                        new Vector3(Mathf.Max(0.1f, dx - 0.07f), 0.05f, Mathf.Max(0.1f, dz - 0.07f)),
                        tileCol);
                }
            }
        }

        private static void AppendPerforatedSquarePitCollar(
            GhibliMeshBuilder b,
            float centerX,
            float centerZ,
            float halfSquare,
            float holeRadius,
            float yBot,
            float yTop,
            int paritySeed)
        {
            const int segs = 32; // Multiples of 8 hit exact 45/135/225/315-deg square corners with zero T-junctions!
            float curbOuterR = holeRadius + 0.46f;

            for (int i = 0; i < segs; i++)
            {
                float a0 = (i * Mathf.PI * 2.0f) / segs;
                float a1 = ((i + 1) * Mathf.PI * 2.0f) / segs;
                float aMid = (a0 + a1) * 0.5f;

                float c0 = Mathf.Cos(a0), s0 = Mathf.Sin(a0);
                float c1 = Mathf.Cos(a1), s1 = Mathf.Sin(a1);
                float sqR0 = halfSquare / Mathf.Max(Mathf.Abs(c0), Mathf.Abs(s0));
                float sqR1 = halfSquare / Mathf.Max(Mathf.Abs(c1), Mathf.Abs(s1));

                Vector3 pHole0 = new Vector3(centerX + c0 * holeRadius, yTop, centerZ + s0 * holeRadius);
                Vector3 pHole1 = new Vector3(centerX + c1 * holeRadius, yTop, centerZ + s1 * holeRadius);
                Vector3 pCurb0 = new Vector3(centerX + c0 * curbOuterR, yTop, centerZ + s0 * curbOuterR);
                Vector3 pCurb1 = new Vector3(centerX + c1 * curbOuterR, yTop, centerZ + s1 * curbOuterR);
                Vector3 pSq0   = new Vector3(centerX + c0 * sqR0,       yTop, centerZ + s0 * sqR0);
                Vector3 pSq1   = new Vector3(centerX + c1 * sqR1,       yTop, centerZ + s1 * sqR1);

                Color32 sectorCol = (((i / 2) + paritySeed) % 2 == 0) ? ColPhTerrazzoWarm : ColPhTerrazzoSage;
                Color32 curbCol   = (i % 2 == 0) ? ColSafetyYellow : ColPhConcrete;

                // Top checkered terrazzo collar + circular safety-yellow/concrete turbine-pit coping ring
                b.AddQuad(pCurb0, pSq0, pSq1, pCurb1, sectorCol, Vector3.up);
                b.AddQuad(pHole0, pCurb0, pCurb1, pHole1, curbCol, Vector3.up);

                // Inward cylindrical slab cut-face lining the R = 4.92m circular cutout
                Vector3 pHoleBot0 = new Vector3(pHole0.x, yBot, pHole0.z);
                Vector3 pHoleBot1 = new Vector3(pHole1.x, yBot, pHole1.z);
                Vector3 inwardNormal = new Vector3(-Mathf.Cos(aMid), 0f, -Mathf.Sin(aMid));
                b.AddQuad(pHoleBot1, pHoleBot0, pHole0, pHole1, ColPhConcrete, inwardNormal);
            }
        }

        private static void AppendArcHandrailY(
            GhibliMeshBuilder b,
            Vector3 center,
            float radius,
            float startDeg,
            float endDeg,
            int segments,
            float thickness,
            Color32 color)
        {
            Vector3[] pts = new Vector3[segments + 1];
            for (int i = 0; i <= segments; i++)
            {
                float deg = Mathf.Lerp(startDeg, endDeg, i / (float)segments);
                float rad = deg * Mathf.Deg2Rad;
                pts[i] = center + new Vector3(Mathf.Sin(rad) * radius, 0f, Mathf.Cos(rad) * radius);
            }
            b.AddTubeAlongPolyline(pts, thickness * 0.5f, thickness * 0.5f, 6, color, color);
        }

        // =====================================================================
        // 5. WATERTIGHT GEOMETRY PRIMITIVES (100% OUTWARD UNITY WINDING)
        // =====================================================================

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

        private static void AppendPillowBlockBearing(
            GhibliMeshBuilder b,
            float x,
            float shaftY,
            float shaftZ,
            float anchorFloorY,
            bool alongZShaft)
        {
            float stanchionH = Mathf.Max(0.16f, shaftY - 0.11f - anchorFloorY);
            b.AddBox(
                new Vector3(x, anchorFloorY + 0.04f, shaftZ),
                new Vector3(alongZShaft ? 0.36f : 0.26f, 0.08f, alongZShaft ? 0.24f : 0.38f),
                ColGreenSlate);
            b.AddBox(
                new Vector3(x, anchorFloorY + stanchionH * 0.5f, shaftZ),
                new Vector3(alongZShaft ? 0.28f : 0.20f, stanchionH, alongZShaft ? 0.18f : 0.30f),
                ColIronwoodDark);
            b.AddBox(
                new Vector3(x, shaftY - 0.05f, shaftZ),
                new Vector3(alongZShaft ? 0.32f : 0.22f, 0.14f, alongZShaft ? 0.20f : 0.34f),
                ColWarmTimber);
            b.AddBox(
                new Vector3(x, shaftY + 0.055f, shaftZ),
                new Vector3(alongZShaft ? 0.28f : 0.18f, 0.08f, alongZShaft ? 0.16f : 0.28f),
                ColForgedIron);
        }

        private static void AppendHollowAnnularCylinderY(
            GhibliMeshBuilder b,
            Vector3 baseCenter,
            float innerR,
            float outerR,
            float height,
            int segments,
            Color32 color)
        {
            Color32 innerShade = GhibliMeshBuilder.ScaleRgb(color, 0.84f);
            Color32 topShade   = GhibliMeshBuilder.ScaleRgb(color, 1.05f);
            for (int i = 0; i < segments; i++)
            {
                float a0 = (i * Mathf.PI * 2.0f) / segments;
                float a1 = ((i + 1) * Mathf.PI * 2.0f) / segments;
                float aMid = (a0 + a1) * 0.5f;
                Vector3 radDir = new Vector3(Mathf.Cos(aMid), 0f, Mathf.Sin(aMid));

                Vector3 ob0 = baseCenter + new Vector3(Mathf.Cos(a0) * outerR, 0f, Mathf.Sin(a0) * outerR);
                Vector3 ob1 = baseCenter + new Vector3(Mathf.Cos(a1) * outerR, 0f, Mathf.Sin(a1) * outerR);
                Vector3 ot1 = ob1 + Vector3.up * height;
                Vector3 ot0 = ob0 + Vector3.up * height;

                Vector3 ib0 = baseCenter + new Vector3(Mathf.Cos(a0) * innerR, 0f, Mathf.Sin(a0) * innerR);
                Vector3 ib1 = baseCenter + new Vector3(Mathf.Cos(a1) * innerR, 0f, Mathf.Sin(a1) * innerR);
                Vector3 it1 = ib1 + Vector3.up * height;
                Vector3 it0 = ib0 + Vector3.up * height;

                b.AddQuad(ob0, ob1, ot1, ot0, color, radDir);
                b.AddQuad(ib1, ib0, it0, it1, innerShade, -radDir);
                b.AddQuad(it0, ot0, ot1, it1, topShade, Vector3.up);
                b.AddQuad(ob0, ib0, ib1, ob1, innerShade, Vector3.down);
            }
        }

        private static void AppendHollowAnnularCylinderX(
            GhibliMeshBuilder b,
            Vector3 leftCenter,
            float innerR,
            float outerR,
            float widthX,
            int segments,
            Color32 color)
        {
            Color32 innerShade = GhibliMeshBuilder.ScaleRgb(color, 0.84f);
            Color32 sideShade  = GhibliMeshBuilder.ScaleRgb(color, 0.96f);
            for (int i = 0; i < segments; i++)
            {
                float a0 = (i * Mathf.PI * 2.0f) / segments;
                float a1 = ((i + 1) * Mathf.PI * 2.0f) / segments;
                float aMid = (a0 + a1) * 0.5f;
                Vector3 radDir = new Vector3(0f, Mathf.Cos(aMid), Mathf.Sin(aMid));

                Vector3 ol0 = leftCenter + new Vector3(0f, Mathf.Cos(a0) * outerR, Mathf.Sin(a0) * outerR);
                Vector3 ol1 = leftCenter + new Vector3(0f, Mathf.Cos(a1) * outerR, Mathf.Sin(a1) * outerR);
                Vector3 or1 = ol1 + Vector3.right * widthX;
                Vector3 or0 = ol0 + Vector3.right * widthX;

                Vector3 il0 = leftCenter + new Vector3(0f, Mathf.Cos(a0) * innerR, Mathf.Sin(a0) * innerR);
                Vector3 il1 = leftCenter + new Vector3(0f, Mathf.Cos(a1) * innerR, Mathf.Sin(a1) * innerR);
                Vector3 ir1 = il1 + Vector3.right * widthX;
                Vector3 ir0 = il0 + Vector3.right * widthX;

                b.AddQuad(ol0, ol1, or1, or0, color, radDir);
                b.AddQuad(il1, il0, ir0, ir1, innerShade, -radDir);
                b.AddQuad(ir0, or0, or1, ir1, sideShade, Vector3.right);
                b.AddQuad(ol0, il0, il1, ol1, sideShade, Vector3.left);
            }
        }

        private static void AppendConcentricEndGrainDisc(
            GhibliMeshBuilder b,
            Vector3 center,
            float radius,
            Vector3 outwardNormal)
        {
            Color32[] bandCols =
            {
                GhibliMeshBuilder.Hex("#7d4f2c"),
                GhibliMeshBuilder.Hex("#c59454"),
                GhibliMeshBuilder.Hex("#e3c58e"),
                GhibliMeshBuilder.Hex("#ba8548"),
                GhibliMeshBuilder.Hex("#ebd2a2"),
                GhibliMeshBuilder.Hex("#6a462b")
            };
            float[] ringFracs = { 0.0f, 0.16f, 0.38f, 0.58f, 0.78f, 0.93f, 1.0f };
            const int segs = 18;

            for (int band = 0; band < bandCols.Length; band++)
            {
                float r0 = radius * ringFracs[band];
                float r1 = radius * ringFracs[band + 1];
                Color32 col = bandCols[band];
                for (int s = 0; s < segs; s++)
                {
                    float a0 = (s * Mathf.PI * 2.0f) / segs;
                    float a1 = ((s + 1) * Mathf.PI * 2.0f) / segs;
                    Vector3 u0 = new Vector3(Mathf.Cos(a0), Mathf.Sin(a0), 0f);
                    Vector3 u1 = new Vector3(Mathf.Cos(a1), Mathf.Sin(a1), 0f);
                    if (r0 <= 1e-4f)
                    {
                        b.AddTri(center, center + u0 * r1, center + u1 * r1, col, outwardNormal);
                    }
                    else
                    {
                        b.AddQuad(center + u0 * r0, center + u1 * r0, center + u1 * r1, center + u0 * r1, col, outwardNormal);
                    }
                }
            }
        }

        private static void AppendSpareLogWithRings(GhibliMeshBuilder b, Vector3 center, float radius, float lengthZ)
        {
            b.AddTubeAlongPolyline(
                new[] { center - Vector3.forward * (lengthZ * 0.5f), center + Vector3.forward * (lengthZ * 0.5f) },
                radius, radius, 12, ColLogBark, ColLogBark, capEnds: false);
            AppendConcentricEndGrainDisc(b, center + Vector3.forward * (lengthZ * 0.5f + 0.002f), radius, Vector3.forward);
            AppendConcentricEndGrainDisc(b, center - Vector3.forward * (lengthZ * 0.5f + 0.002f), radius, Vector3.back);
        }

        private static void AppendBambooLantern(GhibliMeshBuilder b, Vector3 hangOrigin)
        {
            b.AddCylinderY(hangOrigin + Vector3.down * 0.20f, 0.20f, 0.012f, 0.012f, 5, ColForgedIron);
            b.AddCylinderY(hangOrigin + Vector3.down * 0.26f, 0.07f, 0.14f, 0.04f, 8, ColForgedIron);
            b.AddCylinderY(hangOrigin + Vector3.down * 0.46f, 0.20f, 0.082f, 0.092f, 8, ColLanternAmber);
            b.AddCylinderY(hangOrigin + Vector3.down * 0.50f, 0.04f, 0.072f, 0.088f, 8, ColIronwoodDark);
        }

        private static void AppendMossyGorgeBoulder(GhibliMeshBuilder b, Vector3 pos, Vector3 radii, float seed)
        {
            b.AddFrustumBox(
                pos + new Vector3(0f, -1.6f, 0f),
                new Vector2(radii.x * 2.1f, radii.z * 2.1f),
                new Vector2(radii.x * 1.65f, radii.z * 1.65f),
                1.6f + radii.y * 0.7f,
                ColMossyStoneDark,
                ColMossyStoneLight,
                Quaternion.Euler(0f, seed * 37f, 0f),
                capTop: true);
            b.AddCylinderY(
                pos + new Vector3(0f, radii.y * 0.55f, 0f),
                radii.y * 0.38f,
                radii.x * 0.78f,
                radii.x * 0.42f,
                7,
                ColEmeraldMoss);
        }

        private static void AppendVietnameseReliefInscription(
            GhibliMeshBuilder b,
            string inscription,
            Vector3 center,
            Vector3 textRightDir,
            Vector3 textUpDir,
            Vector3 faceOutwardNormal,
            float charWidth,
            float charHeight,
            float charAdvance,
            float spaceAdvance,
            float strokeWidth,
            float reliefDepth,
            Color32 primaryColor,
            Color32 accentAmpersandColor)
        {
            if (string.IsNullOrEmpty(inscription)) return;

            Vector3 uRight = textRightDir.normalized;
            Vector3 uUp = textUpDir.normalized;
            Vector3 nOut = faceOutwardNormal.normalized;

            float totalSpan = 0f;
            float trailingGap = 0f;
            for (int i = 0; i < inscription.Length; i++)
            {
                if (inscription[i] == ' ')
                {
                    totalSpan += spaceAdvance;
                    trailingGap = 0f;
                }
                else
                {
                    totalSpan += charAdvance;
                    trailingGap = charAdvance - charWidth;
                }
            }
            totalSpan = Mathf.Max(0f, totalSpan - trailingGap);

            Vector3 baselineOrigin = center - uRight * (totalSpan * 0.5f) - uUp * (charHeight * 0.44f);
            float cursorX = 0f;

            for (int i = 0; i < inscription.Length; i++)
            {
                char ch = inscription[i];
                if (ch == ' ')
                {
                    cursorX += spaceAdvance;
                    continue;
                }

                Color32 glyphCol = (ch == '&') ? accentAmpersandColor : primaryColor;
                Vector3 cellOrigin = baselineOrigin + uRight * cursorX;
                float[] strokes = GetVietnameseSignGlyphStrokes(ch);

                for (int s = 0; s + 3 < strokes.Length; s += 4)
                {
                    Vector3 pA = cellOrigin + uRight * (strokes[s] * charWidth) + uUp * (strokes[s + 1] * charHeight);
                    Vector3 pB = cellOrigin + uRight * (strokes[s + 2] * charWidth) + uUp * (strokes[s + 3] * charHeight);
                    Vector3 delta = pB - pA;
                    float len = delta.magnitude;
                    if (len > 1e-4f)
                    {
                        Quaternion sRot = Quaternion.LookRotation(delta / len, nOut);
                        b.AddBox(
                            (pA + pB) * 0.5f,
                            new Vector3(strokeWidth, reliefDepth, len + strokeWidth * 0.36f),
                            glyphCol,
                            sRot);
                    }
                }

                cursorX += charAdvance;
            }
        }

        private static float[] GetVietnameseSignGlyphStrokes(char ch)
        {
            switch (ch)
            {
                case 'A':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.84f,  0.50f, 0.84f, 0.92f, 0.00f,  0.22f, 0.30f, 0.78f, 0.30f };
                case 'À':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.76f,  0.50f, 0.76f, 0.92f, 0.00f,  0.22f, 0.28f, 0.78f, 0.28f,
                                   0.32f, 1.06f, 0.64f, 0.88f };
                case 'Á':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.76f,  0.50f, 0.76f, 0.92f, 0.00f,  0.22f, 0.28f, 0.78f, 0.28f,
                                   0.36f, 0.88f, 0.68f, 1.06f };
                case 'B':
                    return new[] { 0.14f, 0.00f, 0.14f, 0.84f,  0.14f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.86f, 0.68f,
                                   0.86f, 0.68f, 0.68f, 0.44f,  0.14f, 0.44f, 0.68f, 0.44f,  0.68f, 0.44f, 0.88f, 0.22f,
                                   0.88f, 0.22f, 0.68f, 0.00f,  0.68f, 0.00f, 0.14f, 0.00f };
                case 'C':
                    return new[] { 0.86f, 0.68f, 0.66f, 0.84f,  0.66f, 0.84f, 0.30f, 0.84f,  0.30f, 0.84f, 0.12f, 0.66f,
                                   0.12f, 0.66f, 0.12f, 0.18f,  0.12f, 0.18f, 0.30f, 0.02f,  0.30f, 0.02f, 0.66f, 0.02f,
                                   0.66f, 0.02f, 0.86f, 0.18f };
                case 'D':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.84f,  0.16f, 0.84f, 0.66f, 0.84f,  0.66f, 0.84f, 0.88f, 0.64f,
                                   0.88f, 0.64f, 0.88f, 0.22f,  0.88f, 0.22f, 0.66f, 0.02f,  0.66f, 0.02f, 0.16f, 0.02f };
                case 'Đ':
                    return new[] { 0.20f, 0.02f, 0.20f, 0.84f,  0.20f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.88f, 0.64f,
                                   0.88f, 0.64f, 0.88f, 0.22f,  0.88f, 0.22f, 0.68f, 0.02f,  0.68f, 0.02f, 0.20f, 0.02f,
                                   0.02f, 0.45f, 0.54f, 0.45f };
                case 'E':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.84f,  0.16f, 0.84f, 0.86f, 0.84f,
                                   0.16f, 0.43f, 0.76f, 0.43f,  0.16f, 0.02f, 0.86f, 0.02f };
                case 'È':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.76f,  0.16f, 0.76f, 0.86f, 0.76f,
                                   0.16f, 0.40f, 0.76f, 0.40f,  0.16f, 0.02f, 0.86f, 0.02f,
                                   0.32f, 1.06f, 0.64f, 0.88f };
                case 'Ê':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.74f,  0.16f, 0.74f, 0.86f, 0.74f,
                                   0.16f, 0.38f, 0.76f, 0.38f,  0.16f, 0.02f, 0.86f, 0.02f,
                                   0.26f, 0.84f, 0.52f, 1.02f,  0.52f, 1.02f, 0.78f, 0.84f };
                case 'Ệ':
                    return new[] { 0.16f, 0.14f, 0.16f, 0.78f,  0.16f, 0.78f, 0.86f, 0.78f,
                                   0.16f, 0.46f, 0.76f, 0.46f,  0.16f, 0.14f, 0.86f, 0.14f,
                                   0.26f, 0.86f, 0.52f, 1.04f,  0.52f, 1.04f, 0.78f, 0.86f,
                                   0.42f, -0.04f, 0.58f, -0.04f };
                case 'G':
                    return new[] { 0.86f, 0.68f, 0.68f, 0.84f,  0.68f, 0.84f, 0.30f, 0.84f,  0.30f, 0.84f, 0.12f, 0.66f,
                                   0.12f, 0.66f, 0.12f, 0.18f,  0.12f, 0.18f, 0.30f, 0.02f,  0.30f, 0.02f, 0.72f, 0.02f,
                                   0.72f, 0.02f, 0.88f, 0.18f,  0.88f, 0.18f, 0.88f, 0.42f,  0.52f, 0.42f, 0.88f, 0.42f };
                case 'H':
                    return new[] { 0.12f, 0.00f, 0.12f, 0.84f,  0.88f, 0.00f, 0.88f, 0.84f,  0.12f, 0.44f, 0.88f, 0.44f };
                case 'I':
                    return new[] { 0.50f, 0.02f, 0.50f, 0.84f,  0.24f, 0.84f, 0.76f, 0.84f,  0.24f, 0.02f, 0.76f, 0.02f };
                case 'K':
                    return new[] { 0.14f, 0.00f, 0.14f, 0.84f,  0.86f, 0.84f, 0.18f, 0.42f,  0.32f, 0.50f, 0.88f, 0.00f };
                case 'L':
                    return new[] { 0.16f, 0.84f, 0.16f, 0.02f,  0.16f, 0.02f, 0.88f, 0.02f };
                case 'M':
                    return new[] { 0.10f, 0.00f, 0.10f, 0.84f,  0.10f, 0.84f, 0.50f, 0.24f,
                                   0.50f, 0.24f, 0.90f, 0.84f,  0.90f, 0.84f, 0.90f, 0.00f };
                case 'N':
                    return new[] { 0.12f, 0.00f, 0.12f, 0.84f,  0.12f, 0.84f, 0.88f, 0.00f,  0.88f, 0.00f, 0.88f, 0.84f };
                case 'O':
                    return new[] { 0.14f, 0.20f, 0.14f, 0.66f,  0.14f, 0.66f, 0.32f, 0.84f,  0.32f, 0.84f, 0.68f, 0.84f,
                                   0.68f, 0.84f, 0.86f, 0.66f,  0.86f, 0.66f, 0.86f, 0.20f,  0.86f, 0.20f, 0.68f, 0.02f,
                                   0.68f, 0.02f, 0.32f, 0.02f,  0.32f, 0.02f, 0.14f, 0.20f };
                case 'Ò':
                    return new[] { 0.14f, 0.18f, 0.14f, 0.60f,  0.14f, 0.60f, 0.32f, 0.76f,  0.32f, 0.76f, 0.68f, 0.76f,
                                   0.68f, 0.76f, 0.86f, 0.60f,  0.86f, 0.60f, 0.86f, 0.18f,  0.86f, 0.18f, 0.68f, 0.02f,
                                   0.68f, 0.02f, 0.32f, 0.02f,  0.32f, 0.02f, 0.14f, 0.18f,
                                   0.32f, 1.06f, 0.64f, 0.88f };
                case 'Ớ':
                    return new[] { 0.12f, 0.18f, 0.12f, 0.60f,  0.12f, 0.60f, 0.30f, 0.76f,  0.30f, 0.76f, 0.66f, 0.76f,
                                   0.66f, 0.76f, 0.82f, 0.60f,  0.82f, 0.60f, 0.82f, 0.18f,  0.82f, 0.18f, 0.66f, 0.02f,
                                   0.66f, 0.02f, 0.30f, 0.02f,  0.30f, 0.02f, 0.12f, 0.18f,
                                   0.80f, 0.66f, 0.98f, 0.75f,  0.98f, 0.75f, 0.94f, 0.92f,
                                   0.40f, 0.88f, 0.70f, 1.06f };
                case 'Ở':
                    return new[] { 0.12f, 0.18f, 0.12f, 0.60f,  0.12f, 0.60f, 0.30f, 0.76f,  0.30f, 0.76f, 0.66f, 0.76f,
                                   0.66f, 0.76f, 0.82f, 0.60f,  0.82f, 0.60f, 0.82f, 0.18f,  0.82f, 0.18f, 0.66f, 0.02f,
                                   0.66f, 0.02f, 0.30f, 0.02f,  0.30f, 0.02f, 0.12f, 0.18f,
                                   0.80f, 0.66f, 0.98f, 0.75f,  0.98f, 0.75f, 0.94f, 0.92f,
                                   0.38f, 1.06f, 0.62f, 1.06f,  0.62f, 1.06f, 0.62f, 0.94f,  0.62f, 0.94f, 0.44f, 0.88f };
                case 'P':
                    return new[] { 0.14f, 0.00f, 0.14f, 0.84f,  0.14f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.86f, 0.66f,
                                   0.86f, 0.66f, 0.68f, 0.46f,  0.68f, 0.46f, 0.14f, 0.46f };
                case 'Q':
                    return new[] { 0.14f, 0.20f, 0.14f, 0.66f,  0.14f, 0.66f, 0.32f, 0.84f,  0.32f, 0.84f, 0.68f, 0.84f,
                                   0.68f, 0.84f, 0.86f, 0.66f,  0.86f, 0.66f, 0.86f, 0.20f,  0.86f, 0.20f, 0.68f, 0.02f,
                                   0.68f, 0.02f, 0.32f, 0.02f,  0.32f, 0.02f, 0.14f, 0.20f,
                                   0.56f, 0.24f, 0.94f, -0.05f };
                case 'R':
                    return new[] { 0.14f, 0.00f, 0.14f, 0.84f,  0.14f, 0.84f, 0.66f, 0.84f,  0.66f, 0.84f, 0.86f, 0.68f,
                                   0.86f, 0.68f, 0.66f, 0.46f,  0.66f, 0.46f, 0.14f, 0.46f,  0.50f, 0.46f, 0.88f, 0.00f };
                case 'S':
                    return new[] { 0.84f, 0.72f, 0.64f, 0.84f,  0.64f, 0.84f, 0.26f, 0.84f,  0.26f, 0.84f, 0.14f, 0.66f,
                                   0.14f, 0.66f, 0.28f, 0.48f,  0.28f, 0.48f, 0.72f, 0.38f,  0.72f, 0.38f, 0.86f, 0.20f,
                                   0.86f, 0.20f, 0.68f, 0.02f,  0.68f, 0.02f, 0.28f, 0.02f,  0.28f, 0.02f, 0.12f, 0.16f };
                case 'T':
                    return new[] { 0.04f, 0.84f, 0.96f, 0.84f,  0.50f, 0.00f, 0.50f, 0.84f };
                case 'U':
                    return new[] { 0.14f, 0.18f, 0.14f, 0.84f,  0.14f, 0.18f, 0.34f, 0.02f,  0.34f, 0.02f, 0.66f, 0.02f,
                                   0.66f, 0.02f, 0.84f, 0.18f,  0.84f, 0.18f, 0.84f, 0.84f };
                case 'Ủ':
                    return new[] { 0.14f, 0.16f, 0.14f, 0.74f,  0.14f, 0.16f, 0.34f, 0.02f,  0.34f, 0.02f, 0.66f, 0.02f,
                                   0.66f, 0.02f, 0.84f, 0.16f,  0.84f, 0.16f, 0.84f, 0.74f,
                                   0.40f, 1.04f, 0.66f, 1.04f,  0.66f, 1.04f, 0.66f, 0.92f,  0.66f, 0.92f, 0.48f, 0.84f };
                case 'Ư':
                    return new[] { 0.14f, 0.18f, 0.14f, 0.80f,  0.14f, 0.18f, 0.34f, 0.02f,  0.34f, 0.02f, 0.64f, 0.02f,
                                   0.64f, 0.02f, 0.80f, 0.18f,  0.80f, 0.18f, 0.80f, 0.80f,
                                   0.80f, 0.70f, 0.98f, 0.78f,  0.98f, 0.78f, 0.94f, 0.95f };
                case 'V':
                    return new[] { 0.08f, 0.84f, 0.50f, 0.02f,  0.50f, 0.02f, 0.92f, 0.84f };
                case 'W':
                    return new[] { 0.06f, 0.84f, 0.28f, 0.02f,  0.28f, 0.02f, 0.50f, 0.54f,
                                   0.50f, 0.54f, 0.72f, 0.02f,  0.72f, 0.02f, 0.94f, 0.84f };
                case 'X':
                    return new[] { 0.10f, 0.00f, 0.90f, 0.84f,  0.10f, 0.84f, 0.90f, 0.00f };
                case 'Y':
                    return new[] { 0.08f, 0.84f, 0.50f, 0.42f,  0.92f, 0.84f, 0.50f, 0.42f,  0.50f, 0.00f, 0.50f, 0.42f };
                case '2':
                    return new[] { 0.14f, 0.68f, 0.32f, 0.84f,  0.32f, 0.84f, 0.72f, 0.84f,  0.72f, 0.84f, 0.86f, 0.64f,
                                   0.86f, 0.64f, 0.14f, 0.02f,  0.14f, 0.02f, 0.88f, 0.02f };
                case '3':
                    return new[] { 0.16f, 0.84f, 0.82f, 0.84f,  0.82f, 0.84f, 0.46f, 0.46f,  0.46f, 0.46f, 0.86f, 0.24f,
                                   0.86f, 0.24f, 0.68f, 0.02f,  0.68f, 0.02f, 0.16f, 0.02f };
                case '4':
                    return new[] { 0.68f, 0.00f, 0.68f, 0.84f,  0.68f, 0.84f, 0.12f, 0.26f,  0.12f, 0.26f, 0.90f, 0.26f };
                case '-':
                    return new[] { 0.18f, 0.42f, 0.82f, 0.42f };
                case '&':
                    return new[] { 0.70f, 0.68f, 0.52f, 0.84f,  0.52f, 0.84f, 0.28f, 0.84f,  0.28f, 0.84f, 0.18f, 0.68f,
                                   0.18f, 0.68f, 0.26f, 0.50f,  0.26f, 0.50f, 0.88f, 0.02f,
                                   0.82f, 0.40f, 0.36f, 0.02f,  0.36f, 0.02f, 0.14f, 0.16f,  0.14f, 0.16f, 0.18f, 0.38f,
                                   0.18f, 0.38f, 0.46f, 0.52f };
                default:
                    return new[] { 0.15f, 0.02f, 0.85f, 0.82f };
            }
        }
    }
}
