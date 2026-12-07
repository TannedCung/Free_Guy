using System;
using System.Reflection;
using FreeGuy.Characters;
using FreeGuy.Gameplay;
using FreeGuy.Mechanics;
using FreeGuy.Simulation;
using FreeGuy.World;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;

namespace FreeGuy.Tests.EditMode
{
    public sealed class SharedGlbM1M2Tests
    {
        private static readonly string[] RequiredGlbAssets =
        {
            "Assets/_FreeGuy/Art/Models/evn_powerhouse_342mw.glb",
            "Assets/_FreeGuy/Art/Models/ruou_men_la_distillery.glb",
            "Assets/_FreeGuy/Art/Models/tay_watermill_forge.glb",
            "Assets/_FreeGuy/Art/Models/spillway_headworks_4bay.glb",
            "Assets/_FreeGuy/Art/Models/character_ghibli_villager_base.glb",
            "Assets/_FreeGuy/Art/Models/character_headgear_props_pack.glb",
            "Assets/_FreeGuy/Art/Models/fauna_water_buffalo.glb",
            "Assets/_FreeGuy/Art/Models/fauna_bac_ha_dog.glb",
            "Assets/_FreeGuy/Art/Models/fauna_tonkin_monkey.glb",
            "Assets/_FreeGuy/Art/Models/fauna_mountain_egret.glb",
            "Assets/_FreeGuy/Art/Models/fauna_river_swallow.glb",
            "Assets/_FreeGuy/Art/Models/fauna_stream_duck.glb",
            "Assets/_FreeGuy/Art/Models/fauna_papilio_butterfly.glb",
            "Assets/_FreeGuy/Art/Models/vehicle_mountain_scooter.glb",
            "Assets/_FreeGuy/Art/Models/boat_hao_nam_cruiser.glb",
            "Assets/_FreeGuy/Art/Models/boat_wooden_sampan.glb"
        };

        [Test]
        public void DeletedProceduralCutawayAndHeadworksBuilders_AreAbsentByReflection()
        {
            const BindingFlags anyStatic = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static;

            Assert.IsNull(
                typeof(TayWatermillForgeSynthesizer).GetMethod("CarvePowerhouseCutawayAperture", anyStatic),
                "CarvePowerhouseCutawayAperture should be deleted in M2 cutover.");
            Assert.IsNull(
                typeof(HydroAndCivilDetailSynthesizer).GetMethod("StripBakedTainterGatesFromHeadworksMesh", anyStatic),
                "StripBakedTainterGatesFromHeadworksMesh should be deleted in M2 cutover.");
            Assert.IsNull(
                typeof(HydroAndCivilDetailSynthesizer).GetMethod("BuildArticulatedTainterGateMesh", anyStatic),
                "BuildArticulatedTainterGateMesh should be deleted in M2 cutover.");
            Assert.IsNull(
                typeof(NaHangLandmarkSynthesizer).GetMethod("AppendRuouMenLaDistilleryPavilion", anyStatic),
                "AppendRuouMenLaDistilleryPavilion should be deleted in M2 cutover.");
        }

        [Test]
        public void KazuoOgaPaletteAtlas_And_M1GltfMaterialGenerator_ResolveCleanly()
        {
            Texture2D atlas = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/_FreeGuy/Art/Textures/KazuoOgaPaletteAtlas.png");
            Assert.IsNotNull(atlas, "Expected KazuoOgaPaletteAtlas.png to exist in Art/Textures.");
            Assert.GreaterOrEqual(atlas.width, 1024);
            Assert.GreaterOrEqual(atlas.height, 1024);

            Shader ghibliShader = Shader.Find("FreeGuy/GhibliGouacheLit");
            Assert.IsNotNull(ghibliShader, "Expected FreeGuy/GhibliGouacheLit shader to compile.");

            GhibliGltfMaterialGenerator matGen = new GhibliGltfMaterialGenerator(paletteAtlas: atlas);
            Material mat = matGen.GetDefaultMaterial();
            try
            {
                Assert.IsNotNull(mat);
                Assert.AreEqual(ghibliShader, mat.shader);
                Assert.IsFalse(mat.enableInstancing, "Scene GLB material must keep enableInstancing = false for URP SRP Batcher.");
                Assert.AreEqual(0.0f, mat.GetFloat("_UseVertexColorAlbedo"), 1e-4f);
                Assert.AreSame(atlas, mat.GetTexture("_BaseMap"));
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(mat);
            }
        }

        [Test]
        public void M2AndM3GlbModels_HaveUv2ColorsAndCanonicalNodes()
        {
            for (int i = 0; i < RequiredGlbAssets.Length; i++)
            {
                string path = RequiredGlbAssets[i];
                GameObject asset = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                Assert.IsNotNull(asset, $"Missing imported .glb asset: {path}");

                bool isAaaPbr = SharedGlbRigBinder.IsAaaPbrHierarchy(asset);
                MeshFilter[] filters = asset.GetComponentsInChildren<MeshFilter>(includeInactive: true);
                SkinnedMeshRenderer[] skinned = asset.GetComponentsInChildren<SkinnedMeshRenderer>(includeInactive: true);
                bool hasVertexData = false;
                for (int f = 0; f < filters.Length; f++)
                {
                    Mesh m = filters[f].sharedMesh;
                    if (m == null || m.vertexCount == 0) continue;
                    hasVertexData = true;
                    Assert.IsTrue(m.uv != null && m.uv.Length == m.vertexCount, $"Missing UV0 on {path}:{filters[f].name}");
                    if (!isAaaPbr)
                    {
                        Assert.IsTrue(m.uv2 != null && m.uv2.Length == m.vertexCount, $"Missing TEXCOORD_1 (uv2) on {path}:{filters[f].name}");
                        Assert.IsTrue(m.colors32 != null && m.colors32.Length == m.vertexCount, $"Missing COLOR_0 on {path}:{filters[f].name}");
                    }
                }
                for (int s = 0; s < skinned.Length; s++)
                {
                    Mesh m = skinned[s].sharedMesh;
                    if (m == null || m.vertexCount == 0) continue;
                    hasVertexData = true;
                    // Untextured solid cornea shells (e.g. Cornea_L/Cornea_R) do not require UV0; verify UV0 on all textured skinned meshes
                    bool hasTexturedMat = false;
                    Material[] smMats = skinned[s].sharedMaterials;
                    if (smMats != null)
                    {
                        for (int mi = 0; mi < smMats.Length; mi++)
                        {
                            if (SharedGlbRigBinder.IsAaaPbrMaterial(smMats[mi]))
                            {
                                hasTexturedMat = true;
                                break;
                            }
                        }
                    }
                    if (hasTexturedMat)
                    {
                        Assert.IsTrue(m.uv != null && m.uv.Length == m.vertexCount, $"Missing UV0 on textured skinned {path}:{skinned[s].name}");
                    }
                }
                Assert.IsTrue(hasVertexData, $"Expected at least one non-empty MeshFilter or SkinnedMeshRenderer in {path}");
            }

            // Canonical M2 Hero Landmark Nodes
            GameObject ph = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/evn_powerhouse_342mw.glb");
            Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(ph.transform, "Cutaway_RoofHatchPivot"));
            Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(ph.transform, "Cutaway_ClerestoryPivot"));
            Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(ph.transform, "Cutaway_LowerFrontShutter"));
            Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(ph.transform, "PowerhouseTurbineHallInterior"));
            for (int u = 0; u < 3; u++)
            {
                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(ph.transform, $"FrancisRotor_{u}"));
                for (int p = 0; p < 3; p++)
                {
                    Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(ph.transform, $"TakeoffSocket_U{u + 1}_P{p}"));
                }
            }

            GameObject mill = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/tay_watermill_forge.glb");
            string[] millNodes =
            {
                "SluiceGateLeaf", "SluiceHandwheel", "FlumeWaterSheet", "FlumePourJet",
                "MillWheelRotor", "MainDriveShaft", "DriveGear", "SawPinionCountershaft",
                "SawZCrankWheel", "SawPitmanRod", "SawFrameSash", "SawLogCarriage",
                "SawRatchetWheel", "SawFeedPawl", "BellowsSubShaft", "BellowsLeftLeaf",
                "BellowsRightLeaf", "BellowsLeftPitmanRod", "BellowsRightPitmanRod",
                "BellowsLeftAccordion", "BellowsRightAccordion", "ForgeCamShaft",
                "TripHammerHelve", "HearthEmberCore", "HotIronBillet",
                "Cutaway_RoofFrontFlap", "Cutaway_ShutterWest", "Cutaway_ShutterEast",
                "Cutaway_FrontPostsFade", "BlacksmithStandSocket"
            };
            for (int i = 0; i < millNodes.Length; i++)
            {
                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(mill.transform, millNodes[i]), $"Missing node {millNodes[i]} in tay_watermill_forge.glb");
            }

            GameObject spillway = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/spillway_headworks_4bay.glb");
            for (int g = 0; g < 4; g++)
            {
                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(spillway.transform, $"RadialGate_{g}"));
            }

            GameObject dist = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/ruou_men_la_distillery.glb");
            Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(dist.transform, "SteamEmitterSocket_0"));
            Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(dist.transform, "SteamEmitterSocket_1"));
            Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(dist.transform, "Cutaway_MonitorThatchRoof"));
        }

        [Test]
        public void SharedGhibliDetailDirector_HandlesPreConvertedLhManifests_WithoutDoubleFlip_AndZeroGcLateUpdate()
        {
            const string lhPlacementsJson = @"{
              ""schemaVersion"": ""1.0.0"",
              ""coordinateSystem"": ""unity_left_handed_y_up"",
              ""botanicalZones"": [
                {
                  ""id"": ""test_paddy_rows"",
                  ""assetId"": ""ghibli_rice_seedling_row"",
                  ""mode"": ""paddy_parcel_rows"",
                  ""seed"": 42,
                  ""targetCount"": 4,
                  ""baseY"": 50.17,
                  ""yawRad"": -0.25,
                  ""gridRows"": 2,
                  ""gridCols"": 2,
                  ""scaleMin"": 0.9,
                  ""scaleMax"": 1.1,
                  ""waypointsXZ"": [
                    -10.0, 40.0, -5.0, 41.0, 0.0, 42.0, 5.0, 41.0, 10.0, 40.0,
                    -10.0, 35.0, -5.0, 36.0, 0.0, 37.0, 5.0, 36.0, 10.0, 35.0
                  ]
                }
              ],
              ""heroPlacements"": [
                { ""id"": ""willow_0"", ""assetId"": ""ghibli_weeping_willow"", ""x"": -120.0, ""groundY"": 45.0, ""z"": 240.0, ""yOffsetM"": 0.0, ""yawRad"": -0.5, ""scale"": 1.0, ""seatingMode"": ""terrain"" }
              ]
            }";

            const string lhFieldsJson = @"{
              ""schemaVersion"": ""1.0.0"",
              ""coordinateSystem"": ""unity_left_handed_y_up"",
              ""parcels"": [
                {
                  ""id"": ""parcel_0"",
                  ""seed"": 101,
                  ""bboxXZ"": [-10.0, 35.0, 10.0, 42.0],
                  ""centerXZ"": [0.0, 38.5],
                  ""contourTangentXZ"": [1.0, 0.0],
                  ""minGroundY"": 50.0,
                  ""maxGroundY"": 50.05,
                  ""waterSurfaceY"": 50.12,
                  ""bundRiseM"": 0.22,
                  ""bundTopWidthM"": 0.42,
                  ""flatVerticesXZ"": [-10.0, 40.0, 0.0, 42.0, 10.0, 40.0, 10.0, 35.0, 0.0, 37.0, -10.0, 35.0]
                }
              ]
            }";

            TextAsset pAsset = new TextAsset(lhPlacementsJson);
            TextAsset fAsset = new TextAsset(lhFieldsJson);
            GameObject host = new GameObject("DetailDirectorTestHost");
            GameObject camGo = new GameObject("TestMainCam") { tag = "MainCamera" };
            Camera cam = camGo.AddComponent<Camera>();
            camGo.transform.position = new Vector3(-110f, 65f, 225f);

            try
            {
                SharedGhibliDetailDirector dir = host.AddComponent<SharedGhibliDetailDirector>();
                dir.BuildFromManifest(null, pAsset, fAsset);

                Assert.Greater(dir.TotalInstanceCount, 0);
                Assert.AreEqual(1, dir.WillowInstanceCount);
                Assert.AreEqual(1, dir.PaddyParcelCount);
                Assert.IsNotNull(dir.PaddyWaterMesh);

                Bounds waterBounds = dir.PaddyWaterMesh.bounds;
                // Because parcel flatVerticesXZ z was pre-converted LH [+35..+42], mesh bounds MUST remain in +Z!
                Assert.Greater(waterBounds.center.z, 30.0f, "Pre-converted LH paddy bounds were double-flipped into negative Z!");
                Assert.Less(waterBounds.center.z, 45.0f);

                MethodInfo lateUpdateMi = typeof(SharedGhibliDetailDirector).GetMethod("LateUpdate", BindingFlags.Instance | BindingFlags.NonPublic);
                Assert.IsNotNull(lateUpdateMi);
                Action invokeLateUpdate = (Action)Delegate.CreateDelegate(typeof(Action), dir, lateUpdateMi);

                invokeLateUpdate();
                long b0 = GC.GetAllocatedBytesForCurrentThread();
                for (int i = 0; i < 60; i++)
                {
                    invokeLateUpdate();
                }
                long b1 = GC.GetAllocatedBytesForCurrentThread();
                Assert.LessOrEqual(b1 - b0, 0L, "SharedGhibliDetailDirector.LateUpdate must allocate 0 GC bytes.");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(pAsset);
                UnityEngine.Object.DestroyImmediate(fAsset);
                UnityEngine.Object.DestroyImmediate(camGo);
                UnityEngine.Object.DestroyImmediate(host);
            }
        }

        [Test]
        public void CoupledWorkshopController_BindsGlbRigs_UsesZeroMpb_AndStepsZeroGc()
        {
            GameObject millAsset = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/tay_watermill_forge.glb");
            GameObject phAsset = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/evn_powerhouse_342mw.glb");
            Assert.IsNotNull(millAsset);
            Assert.IsNotNull(phAsset);

            Material atlasMat = new GhibliGltfMaterialGenerator().GetDefaultMaterial();
            GameObject millInst = UnityEngine.Object.Instantiate(millAsset);
            GameObject phInst = UnityEngine.Object.Instantiate(phAsset);
            GameObject ctrlGo = new GameObject("CoupledWorkshopTest");

            try
            {
                TayWatermillForgeRig millRig = TayWatermillForgeSynthesizer.BuildWatermillForgeCompound(
                    atlasMat, null, Vector3.zero, Quaternion.identity, existingGlbInstance: millInst);
                PowerhouseCutawayRig phRig = TayWatermillForgeSynthesizer.BuildPowerhouseCutawayRig(
                    new Vector3(0f, 0f, 50f), Quaternion.identity, atlasMat, null, existingGlbInstance: phInst);

                Assert.IsNotNull(millRig.MillWheelRotor);
                Assert.IsNotNull(millRig.SawFrameVertical);
                Assert.IsNotNull(millRig.TripHammerArm);
                Assert.IsNotNull(millRig.BlacksmithStandSocket);
                Assert.IsNotNull(phRig.CutawayRoofHatch);
                Assert.IsNotNull(phRig.CutawayClerestoryPivot);
                Assert.IsNotNull(phRig.CutawayLowerFrontShutter);
                Assert.AreEqual(3, phRig.FrancisRotors.Length);

                CoupledWorkshopController ctrl = ctrlGo.AddComponent<CoupledWorkshopController>();
                ctrl.BindRigs(millRig, phRig);
                ctrl.SetCutawayOpen(true);
                ctrl.StepMechanics(0.016f);

                // Warm up
                for (int i = 0; i < 4; i++) ctrl.StepMechanics(0.016f);

                long before = GC.GetAllocatedBytesForCurrentThread();
                for (int i = 0; i < 60; i++)
                {
                    ctrl.StepMechanics(0.016f);
                }
                long after = GC.GetAllocatedBytesForCurrentThread();
                Assert.LessOrEqual(after - before, 0L, "CoupledWorkshopController.StepMechanics must allocate 0 GC bytes.");
                Assert.IsFalse(millRig.HearthEmberRenderer.HasPropertyBlock(), "HearthEmberRenderer must not use MaterialPropertyBlock.");
                Assert.IsFalse(millRig.HotIronBilletRenderer.HasPropertyBlock(), "HotIronBilletRenderer must not use MaterialPropertyBlock.");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(ctrlGo);
                UnityEngine.Object.DestroyImmediate(millInst);
                UnityEngine.Object.DestroyImmediate(phInst);
                UnityEngine.Object.DestroyImmediate(atlasMat);
            }
        }

        [Test]
        public void GlbCharacterAppearanceBinder_PreservesVertexData_AndSelectsModularGlbProps()
        {
            GameObject villagerAsset = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/character_ghibli_villager_base.glb");
            GameObject packAsset = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/character_headgear_props_pack.glb");
            Material atlasMat = new GhibliGltfMaterialGenerator().GetDefaultMaterial();
            GameObject vInst = UnityEngine.Object.Instantiate(villagerAsset);
            GameObject pInst = UnityEngine.Object.Instantiate(packAsset);

            try
            {
                GameObject root = GhibliHumanoidMeshSynthesizer.CreateHumanoidRoot(
                    "GlbVillagerTest", atlasMat, null, vInst, pInst);
                UnityEngine.Object.DestroyImmediate(pInst);
                pInst = null;

                Transform chestTr = SharedGlbRigBinder.FindDeepChild(root.transform, "Chest");
                Mesh chestMeshBefore = chestTr.GetComponent<MeshFilter>().sharedMesh;

                CharacterAppearanceBinder binder = root.GetComponent<CharacterAppearanceBinder>();
                Assert.IsNotNull(binder);
                binder.ApplyAppearance(new PersonaAppearancePayload
                {
                    hat_type = "dao_ritual_crown",
                    held_prop = "dan_tinh_lute",
                    clothing_style = "shan_tea_harvester_tunic"
                });

                Assert.AreSame(chestMeshBefore, chestTr.GetComponent<MeshFilter>().sharedMesh, "GLB atlas mesh must not be mutated by GetOrCreateTintedMesh.");
                Transform daoCrown = SharedGlbRigBinder.FindDeepChild(root.transform, "Hat_DaoCrown");
                Assert.IsNotNull(daoCrown);
                Assert.IsTrue(daoCrown.gameObject.activeSelf, "Expected authored Hat_DaoCrown from modular pack to be activated.");

                Transform danTinh = SharedGlbRigBinder.FindDeepChild(root.transform, "Prop_DanTinh");
                Assert.IsNotNull(danTinh);
                Assert.IsTrue(danTinh.gameObject.activeSelf, "Expected authored Prop_DanTinh from modular pack to be activated.");

                Transform guiBasket = SharedGlbRigBinder.FindDeepChild(root.transform, "Prop_GuiTeaBasket");
                Assert.IsNotNull(guiBasket);
                Assert.IsTrue(guiBasket.gameObject.activeSelf, "Expected authored Prop_GuiTeaBasket from modular pack to be activated.");
            }
            finally
            {
                if (pInst != null) UnityEngine.Object.DestroyImmediate(pInst);
                UnityEngine.Object.DestroyImmediate(vInst);
                UnityEngine.Object.DestroyImmediate(atlasMat);
            }
        }

        [Test]
        public void SevenFaunaAndThreeCorridorVehicles_BindDistinctGlbRigs_AndStepZeroGc()
        {
            GameObject host = new GameObject("FaunaAndCorridorsTest");
            GameObject buffalo = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/fauna_water_buffalo.glb");
            GameObject dog = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/fauna_bac_ha_dog.glb");
            GameObject monkey = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/fauna_tonkin_monkey.glb");
            GameObject egret = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/fauna_mountain_egret.glb");
            GameObject swallow = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/fauna_river_swallow.glb");
            GameObject duck = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/fauna_stream_duck.glb");
            GameObject butterfly = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/fauna_papilio_butterfly.glb");

            GameObject scooter = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/vehicle_mountain_scooter.glb");
            GameObject cruiser = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/boat_hao_nam_cruiser.glb");
            GameObject sampan = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/_FreeGuy/Art/Models/boat_wooden_sampan.glb");

            Material atlasMat = new GhibliGltfMaterialGenerator().GetDefaultMaterial();
            GameObject egretAtlasProxy = UnityEngine.Object.Instantiate(egret);
            SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(egretAtlasProxy, atlasMat);

            try
            {
                FaunaHabitatController fauna = host.AddComponent<FaunaHabitatController>();
                fauna.AssignGlbPrefabs(buffalo, dog, monkey, egretAtlasProxy, swallow, duck, butterfly);
                fauna.SyncEcologicalZones(new[]
                {
                    new EcologicalZoneManifest { zone_id = "test_buffalo", species_name = "WaterBuffalo", prefab_key = "Fauna_WaterBuffalo", count = 2, center_x = -568f, center_y = 66.2f, center_z = -274f, patrol_radius_m = 6f, speed_m_per_s = 1.1f },
                    new EcologicalZoneManifest { zone_id = "test_dog", species_name = "Bac Ha Dog", prefab_key = "Fauna_BacHaDog", count = 1, center_x = -592f, center_y = 66.2f, center_z = -266f, patrol_radius_m = 6f, speed_m_per_s = 2.0f },
                    new EcologicalZoneManifest { zone_id = "test_monkey", species_name = "Tonkin Monkey", prefab_key = "Fauna_TonkinMonkey", count = 1, center_x = -540f, center_y = 85f, center_z = -210f, patrol_radius_m = 8f, speed_m_per_s = 1.6f },
                    new EcologicalZoneManifest { zone_id = "test_duck", species_name = "Stream Duck", prefab_key = "Fauna_StreamDuck", habitat_type = "waterfowl", count = 2, center_x = -235f, center_y = 92f, center_z = 274f, patrol_radius_m = 8f, speed_m_per_s = 1.2f },
                    new EcologicalZoneManifest { zone_id = "test_honeybee", species_name = "Apis cerana Golden Honeybee", prefab_key = "Fauna_GoldenHoneybee", count = 1, center_x = -480f, center_y = 70f, center_z = -250f, patrol_radius_m = 2f, speed_m_per_s = 1.0f }
                });

                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(host.transform, "EgretPerchSocket"));
                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(host.transform, "LegFL"));
                Assert.IsNotNull(
                    SharedGlbRigBinder.FindDeepChild(host.transform, "ArmL")
                    ?? SharedGlbRigBinder.FindDeepChild(host.transform, "upperArmL"));
                Transform beeTr = host.transform.Find("test_honeybee_0");
                Assert.IsNotNull(beeTr, "Expected procedural fallback honeybee to spawn.");
                MeshRenderer beeMr = beeTr.GetComponentInChildren<MeshRenderer>();
                Assert.IsNotNull(beeMr);
                Assert.IsNotNull(beeMr.sharedMaterial);
                Assert.Greater(beeMr.sharedMaterial.GetFloat("_UseVertexColorAlbedo"), 0.5f,
                    "Procedural fallback fauna must never inherit _UseVertexColorAlbedo == 0 atlas material from GLB prefabs.");
                Assert.IsFalse(beeMr.HasPropertyBlock());

                fauna.StepSimulation(0.016f, 1.0f);
                long b0 = GC.GetAllocatedBytesForCurrentThread();
                for (int i = 0; i < 60; i++)
                {
                    fauna.StepSimulation(0.016f, 1.0f + i * 0.016f);
                }
                long b1 = GC.GetAllocatedBytesForCurrentThread();
                Assert.LessOrEqual(b1 - b0, 0L, "FaunaHabitatController.StepSimulation must allocate 0 GC bytes.");

                KineticCorridorSystem cor = host.AddComponent<KineticCorridorSystem>();
                cor.InitializeCorridors(new[]
                {
                    new KineticCorridorManifest
                    {
                        id = "test_road_scooter",
                        closed = true,
                        default_speed_mps = 5f,
                        knots = new[]
                        {
                            new SplineKnot3D { x = 0, y = 50, z = 0 },
                            new SplineKnot3D { x = 20, y = 50, z = 0 },
                            new SplineKnot3D { x = 20, y = 50, z = 20 },
                            new SplineKnot3D { x = 0, y = 50, z = 20 }
                        }
                    },
                    new KineticCorridorManifest
                    {
                        id = "test_reservoir_boats",
                        closed = true,
                        default_speed_mps = 4f,
                        knots = new[]
                        {
                            new SplineKnot3D { x = 50, y = 92, z = 50 },
                            new SplineKnot3D { x = 90, y = 92, z = 50 },
                            new SplineKnot3D { x = 90, y = 92, z = 90 },
                            new SplineKnot3D { x = 50, y = 92, z = 90 }
                        }
                    }
                }, scooter, cruiser, sampan);

                Assert.AreEqual(8, cor.ActiveVehicleCount);
                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(host.transform, "WheelFront"));
                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(host.transform, "WheelRear"));
                Assert.IsNotNull(SharedGlbRigBinder.FindDeepChild(host.transform, "MovingWake"));
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(host);
                UnityEngine.Object.DestroyImmediate(egretAtlasProxy);
                UnityEngine.Object.DestroyImmediate(atlasMat);
            }
        }

        [Test]
        public void AaaPbrMaterialPath_PreservesEmbeddedTextures_AndKeepsLegacyAtlasFallback()
        {
            Shader ghibliShader = Shader.Find("FreeGuy/GhibliGouacheLit");
            Assert.IsNotNull(ghibliShader);

            Texture2D fakeBase = new Texture2D(4, 4) { name = "AAA_House_BaseColor" };
            Texture2D fakeNorm = new Texture2D(4, 4) { name = "AAA_House_Normal" };
            Texture2D fakeOrm  = new Texture2D(4, 4) { name = "AAA_House_ORM" };
            Texture2D fakeEm   = new Texture2D(4, 4) { name = "AAA_House_Emissive" };
            Texture2D fakeAtlas = new Texture2D(4, 4) { name = "KazuoOgaPaletteAtlas" };

            Material legacyAtlasFallback = new Material(ghibliShader) { name = "Mat_LegacyAtlas" };
            legacyAtlasFallback.SetTexture("_BaseMap", fakeAtlas);
            legacyAtlasFallback.SetFloat("_UseVertexColorAlbedo", 0.0f);

            // Simulate an imported AAA material with embedded PBR maps + alpha cutout + double-sided
            Material aaaSrc = new Material(ghibliShader) { name = "Mat_SrcAaa" };
            aaaSrc.SetTexture("_BaseMap", fakeBase);
            aaaSrc.SetTexture("_BumpMap", fakeNorm);
            aaaSrc.SetTexture("_MetallicGlossMap", fakeOrm);
            aaaSrc.SetTexture("_EmissionMap", fakeEm);
            aaaSrc.SetColor("_EmissionColor", new Color(1.0f, 0.7f, 0.2f, 1.0f));
            aaaSrc.SetFloat("_AlphaClip", 1.0f);
            aaaSrc.SetFloat("_Cutoff", 0.42f);
            aaaSrc.SetFloat("_Cull", 0.0f);

            Material legacySrc = new Material(ghibliShader) { name = "Mat_SrcLegacy" };
            legacySrc.SetTexture("_BaseMap", fakeAtlas);

            GameObject aaaGo = new GameObject("TestAaaRoot");
            GameObject legacyGo = new GameObject("TestLegacyRoot");
            Material convertedAaaMat = null;

            try
            {
                MeshRenderer aaaMr = aaaGo.AddComponent<MeshRenderer>();
                aaaMr.sharedMaterial = aaaSrc;
                Assert.IsTrue(SharedGlbRigBinder.IsAaaPbrHierarchy(aaaGo));

                SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(aaaGo, legacyAtlasFallback, isCharacterOrFauna: true);
                convertedAaaMat = aaaMr.sharedMaterial;
                Assert.IsNotNull(convertedAaaMat);
                Assert.AreNotSame(legacyAtlasFallback, convertedAaaMat, "AAA PBR hierarchy must never be overwritten by flat palette atlas.");
                Assert.AreEqual(ghibliShader, convertedAaaMat.shader);
                Assert.AreEqual(1.0f, convertedAaaMat.GetFloat("_UseAaaPbr"), 1e-4f);
                Assert.AreSame(fakeBase, convertedAaaMat.GetTexture("_BaseMap"));
                Assert.AreSame(fakeNorm, convertedAaaMat.GetTexture("_BumpMap"));
                Assert.AreSame(fakeOrm, convertedAaaMat.GetTexture("_MetallicGlossMap"));
                Assert.AreSame(fakeEm, convertedAaaMat.GetTexture("_EmissionMap"));
                Assert.AreEqual(1.0f, convertedAaaMat.GetFloat("_AlphaClip"), 1e-4f);
                Assert.AreEqual(0.42f, convertedAaaMat.GetFloat("_Cutoff"), 1e-4f);
                Assert.AreEqual(0.0f, convertedAaaMat.GetFloat("_Cull"), 1e-4f);
                Assert.AreEqual(0.90f, convertedAaaMat.GetFloat("_CraftMatIdOverride"), 1e-4f);
                Assert.IsFalse(convertedAaaMat.enableInstancing, "Scene AAA material must keep enableInstancing = false for URP SRP Batcher.");

                MeshRenderer legMr = legacyGo.AddComponent<MeshRenderer>();
                legMr.sharedMaterial = legacySrc;
                Assert.IsFalse(SharedGlbRigBinder.IsAaaPbrHierarchy(legacyGo));
                SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(legacyGo, legacyAtlasFallback);
                Assert.AreSame(legacyAtlasFallback, legMr.sharedMaterial, "Legacy palette-atlas GLB must preserve fallback material binding.");
            }
            finally
            {
                if (convertedAaaMat != null && convertedAaaMat != aaaSrc && convertedAaaMat != legacyAtlasFallback)
                {
                    UnityEngine.Object.DestroyImmediate(convertedAaaMat);
                }
                UnityEngine.Object.DestroyImmediate(aaaGo);
                UnityEngine.Object.DestroyImmediate(legacyGo);
                UnityEngine.Object.DestroyImmediate(aaaSrc);
                UnityEngine.Object.DestroyImmediate(legacySrc);
                UnityEngine.Object.DestroyImmediate(legacyAtlasFallback);
                UnityEngine.Object.DestroyImmediate(fakeBase);
                UnityEngine.Object.DestroyImmediate(fakeNorm);
                UnityEngine.Object.DestroyImmediate(fakeOrm);
                UnityEngine.Object.DestroyImmediate(fakeEm);
                UnityEngine.Object.DestroyImmediate(fakeAtlas);
            }
        }

        [Test]
        public void AaaGlbClipPlayer_ResolvesFiveCastAndEgretChannels_BlendsCleanly_AndStepsZeroGc()
        {
            GameObject castGo = new GameObject("TestAaaCastClipHost");
            GameObject childVisual = new GameObject("CastRootVisual");
            childVisual.transform.SetParent(castGo.transform, worldPositionStays: false);

            AnimationClip cIdle = new AnimationClip { name = "Idle_Alive" };
            AnimationClip cWalk = new AnimationClip { name = "Walk_Natural" };
            AnimationClip cRun  = new AnimationClip { name = "Run_Natural" };
            AnimationClip cWave = new AnimationClip { name = "Greet_Wave_Talk" };
            AnimationClip cWork = new AnimationClip { name = "Work_Craft" };

            GameObject egretGo = new GameObject("TestAaaEgretClipHost");
            AnimationClip eFly = new AnimationClip { name = "Fly_Soar" };

            try
            {
                AaaGlbClipPlayer cp = castGo.AddComponent<AaaGlbClipPlayer>();
                cp.ConfigureClips(new[] { cIdle, cWalk, cRun, cWave, cWork }, autoPlay: false);

                Assert.AreEqual(0, cp.IdleClipIndex);
                Assert.AreEqual(1, cp.WalkClipIndex);
                Assert.AreEqual(2, cp.RunClipIndex);
                Assert.AreEqual(3, cp.WaveClipIndex);
                Assert.AreEqual(4, cp.WorkClipIndex);

                // Transition to Walk (velocity-matched speed)
                cp.SetStateWeights(walkWeight01: 1f, runWeight01: 0f, waveWeight01: 0f, workWeight01: 0f, walkPlaybackSpeed: 1.45f, runPlaybackSpeed: 1.0f);
                for (int i = 0; i < 40; i++) cp.StepBlend(0.03f);
                Assert.Greater(cp.ActiveWalkWeight, 0.90f);
                Assert.AreEqual(1.45f, cp.ActiveWalkSpeed, 1e-3f);

                // Transition to Run
                cp.SetStateWeights(walkWeight01: 0f, runWeight01: 1f, waveWeight01: 0f, workWeight01: 0f, walkPlaybackSpeed: 1.0f, runPlaybackSpeed: 1.65f);
                for (int i = 0; i < 40; i++) cp.StepBlend(0.03f);
                Assert.Greater(cp.ActiveRunWeight, 0.90f);
                Assert.AreEqual(1.65f, cp.ActiveRunSpeed, 1e-3f);

                // Transition to Wave
                cp.SetStateWeights(0f, 0f, 1f, 0f);
                for (int i = 0; i < 40; i++) cp.StepBlend(0.03f);
                Assert.Greater(cp.ActiveWaveWeight, 0.90f);

                // Transition to Work
                cp.SetStateWeights(0f, 0f, 0f, 1f);
                for (int i = 0; i < 40; i++) cp.StepBlend(0.03f);
                Assert.Greater(cp.ActiveWorkWeight, 0.90f);

                // Zero-GC warm loop verification
                cp.ApplyTurnLean(5.0f, 0.016f);
                long b0 = GC.GetAllocatedBytesForCurrentThread();
                for (int i = 0; i < 60; i++)
                {
                    cp.SetStateWeights(0.8f, 0.2f, 0f, 0f, 1.2f, 1.4f);
                    cp.StepBlend(0.016f);
                    cp.ApplyTurnLean(4.5f, 0.016f);
                }
                long b1 = GC.GetAllocatedBytesForCurrentThread();
                Assert.LessOrEqual(b1 - b0, 0L, "AaaGlbClipPlayer hot loop must allocate 0 GC bytes.");

                // Verify Little Egret dual-locomotion (Walk_Natural -> walk, Fly_Soar -> run/aerial!)
                AaaGlbClipPlayer egretCp = egretGo.AddComponent<AaaGlbClipPlayer>();
                egretCp.ConfigureClips(new[] { cIdle, cWalk, eFly }, autoPlay: false);
                Assert.AreEqual(0, egretCp.IdleClipIndex);
                Assert.AreEqual(1, egretCp.WalkClipIndex);
                Assert.AreEqual(2, egretCp.RunClipIndex, "Fly_Soar must bind to Run/Aerial channel when Walk_Natural is present.");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(castGo);
                UnityEngine.Object.DestroyImmediate(egretGo);
                UnityEngine.Object.DestroyImmediate(cIdle);
                UnityEngine.Object.DestroyImmediate(cWalk);
                UnityEngine.Object.DestroyImmediate(cRun);
                UnityEngine.Object.DestroyImmediate(cWave);
                UnityEngine.Object.DestroyImmediate(cWork);
                UnityEngine.Object.DestroyImmediate(eFly);
            }
        }

        [Test]
        public void PlayerAvatarController_BindsAaaClipPlayer_DrivesWalkRunWaveWorkJump_AndZeroGc()
        {
            GameObject ctrlGo = new GameObject("TestPlayerControllerHost");
            GameObject avatarGo = new GameObject("TestAaaPlayerAvatar");
            GameObject visualChild = new GameObject("PlayerVisualRoot");
            visualChild.transform.SetParent(avatarGo.transform, worldPositionStays: false);

            AnimationClip cIdle = new AnimationClip { name = "Idle_Alive" };
            AnimationClip cWalk = new AnimationClip { name = "Walk_Natural" };
            AnimationClip cRun  = new AnimationClip { name = "Run_Natural" };
            AnimationClip cWave = new AnimationClip { name = "Greet_Wave_Talk" };
            AnimationClip cWork = new AnimationClip { name = "Work_Craft" };

            try
            {
                AaaGlbClipPlayer cp = avatarGo.AddComponent<AaaGlbClipPlayer>();
                cp.ConfigureClips(new[] { cIdle, cWalk, cRun, cWave, cWork }, autoPlay: false);

                PlayerAvatarController ctrl = ctrlGo.AddComponent<PlayerAvatarController>();
                ctrl.BindControlledAgent("player_na_hang", avatarGo.transform);

                Assert.IsTrue(ctrl.HasControlledAvatar);
                Assert.IsTrue(ctrl.HasAaaClipPlayer);

                // 1. Walk state
                for (int i = 0; i < 40; i++) ctrl.StepPlayerAnimation(actualSpeedMps: 2.4f, sprinting: false, turnRateDegPerSec: 35f, dt: 0.03f);
                Assert.Greater(cp.ActiveWalkWeight, 0.85f);
                Assert.Greater(cp.ActiveWalkSpeed, 1.1f);

                // 2. Sprint / Run state
                for (int i = 0; i < 40; i++) ctrl.StepPlayerAnimation(actualSpeedMps: 7.6f, sprinting: true, turnRateDegPerSec: -40f, dt: 0.03f);
                Assert.Greater(cp.ActiveRunWeight, 0.85f);
                Assert.Greater(cp.ActiveRunSpeed, 1.4f);

                // 3. Wave emote while idle
                ctrl.TriggerWave(2.0f);
                Assert.IsTrue(ctrl.IsWaving);
                for (int i = 0; i < 40; i++) ctrl.StepPlayerAnimation(actualSpeedMps: 0f, sprinting: false, turnRateDegPerSec: 0f, dt: 0.03f);
                Assert.Greater(cp.ActiveWaveWeight, 0.85f);

                // 4. Work emote while idle
                ctrl.TriggerWorkAction(2.0f);
                Assert.IsTrue(ctrl.IsWorking);
                for (int i = 0; i < 40; i++) ctrl.StepPlayerAnimation(actualSpeedMps: 0f, sprinting: false, turnRateDegPerSec: 0f, dt: 0.03f);
                Assert.Greater(cp.ActiveWorkWeight, 0.85f);

                // 5. Jump trigger
                ctrl.TriggerJump();
                Assert.IsTrue(ctrl.IsJumping);

                // 6. Zero-GC verification
                long b0 = GC.GetAllocatedBytesForCurrentThread();
                for (int i = 0; i < 60; i++)
                {
                    ctrl.StepPlayerAnimation(actualSpeedMps: 4.2f, sprinting: false, turnRateDegPerSec: 15f, dt: 0.016f);
                }
                long b1 = GC.GetAllocatedBytesForCurrentThread();
                Assert.LessOrEqual(b1 - b0, 0L, "PlayerAvatarController.StepPlayerAnimation must allocate 0 GC bytes.");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(ctrlGo);
                UnityEngine.Object.DestroyImmediate(avatarGo);
                UnityEngine.Object.DestroyImmediate(cIdle);
                UnityEngine.Object.DestroyImmediate(cWalk);
                UnityEngine.Object.DestroyImmediate(cRun);
                UnityEngine.Object.DestroyImmediate(cWave);
                UnityEngine.Object.DestroyImmediate(cWork);
            }
        }

        [Test]
        public void ImportedAaaCastAndFaunaPrefabs_BindAllExpectedAnimationChannels()
        {
            if (!System.IO.File.Exists("Assets/_FreeGuy/Art/Models/.aaa_lock"))
            {
                Assert.Pass("AAA GLB binary pack not present in this checkout; skipping real-prefab clip check.");
                return;
            }

            string[] castPrefabs =
            {
                "Assets/_FreeGuy/GeneratedBundle/Cast_ba_hoa_red_dao_matriarch.prefab",
                "Assets/_FreeGuy/GeneratedBundle/Cast_nahang_fisherman.prefab",
                "Assets/_FreeGuy/GeneratedBundle/Cast_sim_archetype_blacksmith.prefab",
                "Assets/_FreeGuy/GeneratedBundle/Cast_nahang_tay_weaver.prefab"
            };
            int verifiedCast = 0;
            foreach (string path in castPrefabs)
            {
                GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                if (prefab == null) continue;
                AaaGlbClipPlayer cp = prefab.GetComponent<AaaGlbClipPlayer>();
                Assert.IsNotNull(cp, $"Expected AaaGlbClipPlayer on {path}");
                Assert.GreaterOrEqual(cp.IdleClipIndex, 0, $"{path} missing Idle clip");
                Assert.GreaterOrEqual(cp.WalkClipIndex, 0, $"{path} missing Walk clip");
                Assert.GreaterOrEqual(cp.RunClipIndex, 0, $"{path} missing Run clip");
                Assert.GreaterOrEqual(cp.WaveClipIndex, 0, $"{path} missing Wave clip");
                Assert.GreaterOrEqual(cp.WorkClipIndex, 0, $"{path} missing Work clip");
                verifiedCast++;
            }

            if (verifiedCast == 0)
            {
                Assert.Pass("GeneratedBundle Cast prefabs not imported yet; run MenuImportNaHang first.");
                return;
            }

            GameObject egretPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(
                "Assets/_FreeGuy/GeneratedBundle/Fauna_fauna_mountain_egret.prefab");
            if (egretPrefab != null)
            {
                AaaGlbClipPlayer ecp = egretPrefab.GetComponent<AaaGlbClipPlayer>();
                Assert.IsNotNull(ecp);
                Assert.GreaterOrEqual(ecp.IdleClipIndex, 0, "Egret missing Idle");
                Assert.GreaterOrEqual(ecp.WalkClipIndex, 0, "Egret missing Walk_Natural");
                Assert.GreaterOrEqual(ecp.RunClipIndex, 0, "Egret missing Fly_Soar on Run/Aerial channel");
            }
        }
    }
}
