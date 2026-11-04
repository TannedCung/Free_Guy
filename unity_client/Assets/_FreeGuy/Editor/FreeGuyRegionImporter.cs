using System;
using System.Collections.Generic;
using System.IO;
using FreeGuy.Atmosphere;
using FreeGuy.Audio;
using FreeGuy.CameraSystem;
using FreeGuy.Characters;
using FreeGuy.Gameplay;
using FreeGuy.Mechanics;
using FreeGuy.Simulation;
using FreeGuy.World;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

namespace FreeGuy.Editor
{
    /// <summary>
    /// Imports a compiled GIS region bundle (regions/<slug>/bundle/) into Unity 6 URP,
    /// activates a full UniversalRenderPipelineAsset (4-cascade 4096 soft shadows, 4x MSAA, HDR Bloom),
    /// and constructs a complete Studio Ghibli / Kazuo Oga living world in Assets/_FreeGuy/Scenes/NaHangWorld.unity.
    /// </summary>
    public static class FreeGuyRegionImporter
    {
        private const string GeneratedDir = "Assets/_FreeGuy/GeneratedBundle";
        private const string GeneratedMeshesDir = "Assets/_FreeGuy/GeneratedBundle/Meshes";
        private const string GeneratedPrefabsDir = "Assets/_FreeGuy/GeneratedBundle/Prefabs";
        private const string DefaultScenePath = "Assets/_FreeGuy/Scenes/NaHangWorld.unity";

        [MenuItem("FreeGuy/Regions/Import Na Hang GIS Bundle")]
        public static void MenuImportNaHang()
        {
            ImportRegionBundle("na_hang");
        }

        public static string ImportRegionBundle(string regionSlug = "na_hang")
        {
            string projectRoot = Directory.GetParent(Application.dataPath)!.FullName;
            string repoRoot = Directory.GetParent(projectRoot)!.FullName;
            string bundleDir = Path.Combine(repoRoot, "regions", regionSlug, "bundle");

            string vectorsPath = Path.Combine(bundleDir, "world_vectors.json");
            string coreRawPath = Path.Combine(bundleDir, "terrain_core.raw");
            string skirtRawPath = Path.Combine(bundleDir, "terrain_skirt.raw");
            if (!File.Exists(vectorsPath) || !File.Exists(coreRawPath))
            {
                throw new FileNotFoundException(
                    $"Compiled GIS bundle missing at '{bundleDir}'. Run 'python -m tools.gis_to_unity.compile_region --spec regions/{regionSlug}/region_spec.yaml' first.");
            }

            EnsureAssetFolder("Assets/_FreeGuy");
            EnsureAssetFolder(GeneratedDir);
            EnsureAssetFolder(GeneratedMeshesDir);
            EnsureAssetFolder(GeneratedPrefabsDir);
            EnsureAssetFolder("Assets/_FreeGuy/Scenes");

            // 1. Create & bind UniversalRenderPipelineAsset across GraphicsSettings & all QualitySettings levels!
            ConfigureProjectUrpPipeline();

            // 2. Copy GIS bundle textures & configure exact sRGB vs Linear TextureImporter settings
            string vectorsAssetPath = $"{GeneratedDir}/world_vectors.json";
            string coreRawAssetPath = $"{GeneratedDir}/terrain_core.bytes";
            string splat0AssetPath  = $"{GeneratedDir}/splatmap_0.png";
            string splat1AssetPath  = $"{GeneratedDir}/splatmap_1.png";
            string biomeAssetPath   = $"{GeneratedDir}/sentinel2_biome.png";
            string bathyAssetPath   = $"{GeneratedDir}/bathymetry_flow.png";
            string scatterAssetPath = $"{GeneratedDir}/scatter_density.png";

            File.Copy(vectorsPath, Path.Combine(projectRoot, vectorsAssetPath), overwrite: true);
            File.Copy(coreRawPath, Path.Combine(projectRoot, coreRawAssetPath), overwrite: true);
            CopyIfExists(Path.Combine(bundleDir, "splatmap_0.png"), Path.Combine(projectRoot, splat0AssetPath));
            CopyIfExists(Path.Combine(bundleDir, "splatmap_1.png"), Path.Combine(projectRoot, splat1AssetPath));
            CopyIfExists(Path.Combine(bundleDir, "sentinel2_biome.png"), Path.Combine(projectRoot, biomeAssetPath));
            CopyIfExists(Path.Combine(bundleDir, "bathymetry_flow.png"), Path.Combine(projectRoot, bathyAssetPath));
            CopyIfExists(Path.Combine(bundleDir, "scatter_density.png"), Path.Combine(projectRoot, scatterAssetPath));

            AssetDatabase.Refresh();
            ConfigureDataMapTexture(splat0AssetPath, linearData: true, readable: false);
            ConfigureDataMapTexture(splat1AssetPath, linearData: true, readable: false);
            ConfigureDataMapTexture(biomeAssetPath,  linearData: false, readable: false);
            ConfigureDataMapTexture(bathyAssetPath,  linearData: true, readable: true);
            ConfigureDataMapTexture(scatterAssetPath, linearData: true, readable: true);

            string jsonText = File.ReadAllText(vectorsPath);
            WorldVectorsManifest manifest = JsonUtility.FromJson<WorldVectorsManifest>(jsonText);
            Vector2[] damCrestXZ = WorldVectorsManifest.ParsePolyline2D(jsonText, "dam_crest_polyline_xz");
            Vector2[] dividingMoleXZ = WorldVectorsManifest.ParsePolyline2D(jsonText, "dividing_mole_polygon_xz");

            byte[] coreRawBytes = File.ReadAllBytes(coreRawPath);
            byte[] skirtRawBytes = File.Exists(skirtRawPath) ? File.ReadAllBytes(skirtRawPath) : null;
            WorldHeightSampler sampler = new WorldHeightSampler(coreRawBytes, manifest);

            // 3. Bake 2048x2048 anti-aliased Road, Rutted Country Lane, Lane Marking & Courtyard Overlay PNG + 256x256 seamless Noise LUT
            string roadOverlayAssetPath = $"{GeneratedDir}/road_courtyard_overlay.png";
            BakeRoadAndCourtyardOverlayPng(manifest, sampler, Path.Combine(projectRoot, roadOverlayAssetPath));

            string noiseLutAssetPath = $"{GeneratedDir}/noise_lut.png";
            Texture2D noiseLutTmp = GhibliAtmosphereController.BuildSeamlessNoiseLutTexture();
            File.WriteAllBytes(Path.Combine(projectRoot, noiseLutAssetPath), noiseLutTmp.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(noiseLutTmp);

            AssetDatabase.Refresh();
            ConfigureDataMapTexture(roadOverlayAssetPath, linearData: false, readable: false, TextureImporterCompression.CompressedHQ);
            ConfigureNoiseLutTexture(noiseLutAssetPath);

            EnsureAssetFolder("Assets/_FreeGuy/Resources");
            string repoRootDir = Path.GetFullPath(Path.Combine(projectRoot, ".."));
            string detailPlacementsAssetPath = "Assets/_FreeGuy/Resources/ghibli_detail_placements.json";
            string vividPondsAssetPath = "Assets/_FreeGuy/Resources/ghibli_vivid_ponds.json";
            CopyIfExists(
                Path.Combine(repoRootDir, "frontend/src/world3d_nahang/data/ghibli_detail_placements.json"),
                Path.Combine(projectRoot, detailPlacementsAssetPath));
            CopyIfExists(
                Path.Combine(repoRootDir, "frontend/src/world3d_nahang/data/ghibli_vivid_ponds.json"),
                Path.Combine(projectRoot, vividPondsAssetPath));
            AssetDatabase.Refresh();

            string paletteAtlasAssetPath = "Assets/_FreeGuy/Art/Textures/KazuoOgaPaletteAtlas.png";
            ConfigurePaletteAtlasTexture(paletteAtlasAssetPath);
            Texture2D paletteAtlasTex = AssetDatabase.LoadAssetAtPath<Texture2D>(paletteAtlasAssetPath);

            // 4. Shared Studio Ghibli URP Materials (saved as assets so WebGL never strips shaders!)
            Material gouacheArchMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliGouacheArch.mat",
                "FreeGuy/GhibliGouacheLit",
                m =>
                {
                    m.enableInstancing = false;
                    m.SetFloat("_UseVertexColorAlbedo", 1.0f);
                    m.SetFloat("_BrushScale", 0.44f);
                    m.SetFloat("_BrushStrength", 0.07f);
                });

            Material coreTerrainMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliCoreTerrain.mat",
                "FreeGuy/GhibliTerrain",
                m =>
                {
                    m.SetTexture("_SplatMap0", AssetDatabase.LoadAssetAtPath<Texture2D>(splat0AssetPath));
                    m.SetTexture("_SplatMap1", AssetDatabase.LoadAssetAtPath<Texture2D>(splat1AssetPath));
                    m.SetTexture("_BiomeMap", AssetDatabase.LoadAssetAtPath<Texture2D>(biomeAssetPath));
                    m.SetTexture("_RoadOverlay", AssetDatabase.LoadAssetAtPath<Texture2D>(roadOverlayAssetPath));
                    m.SetVector("_WorldBounds", new Vector4(
                        manifest.meta.world_width_m,
                        manifest.meta.world_depth_m,
                        -manifest.meta.world_width_m * 0.5f,
                        -manifest.meta.world_depth_m * 0.5f));
                    m.SetFloat("_IsSkirt", 0.0f);
                });

            Material skirtTerrainMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliSkirtTerrain.mat",
                "FreeGuy/GhibliTerrain",
                m =>
                {
                    m.SetTexture("_SplatMap0", AssetDatabase.LoadAssetAtPath<Texture2D>(splat0AssetPath));
                    m.SetTexture("_SplatMap1", AssetDatabase.LoadAssetAtPath<Texture2D>(splat1AssetPath));
                    m.SetTexture("_BiomeMap", AssetDatabase.LoadAssetAtPath<Texture2D>(biomeAssetPath));
                    m.SetVector("_WorldBounds", new Vector4(
                        manifest.meta.world_width_m,
                        manifest.meta.world_depth_m,
                        -manifest.meta.world_width_m * 0.5f,
                        -manifest.meta.world_depth_m * 0.5f));
                    m.SetFloat("_IsSkirt", 1.0f);
                });

            Material skyboxMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliSkyDome.mat",
                "FreeGuy/GhibliSkyDome",
                m => m.SetFloat("_CloudCoverage", 0.44f));

            Material spillwayFoamMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliSpillwayFoam.mat",
                "FreeGuy/GhibliSpillwayFoam",
                m =>
                {
                    m.SetFloat("_ScrollSpeed", 3.5f);
                    m.SetFloat("_IsMistPuff", 0.0f);
                });

            Material spillwayMistMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliSpillwayMist.mat",
                "FreeGuy/GhibliSpillwayFoam",
                m =>
                {
                    m.SetFloat("_ScrollSpeed", 1.2f);
                    m.SetFloat("_IsMistPuff", 1.0f);
                });

            Material foliageBroadleafMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_FoliageBroadleaf.mat",
                "FreeGuy/GhibliFoliageInstanced",
                m =>
                {
                    m.enableInstancing = true;
                    m.SetFloat("_SwayAmplitude", 0.34f);
                    m.SetFloat("_CullMode", 2.0f);
                });

            Material foliageHoaBanMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_FoliageHoaBan.mat",
                "FreeGuy/GhibliFoliageInstanced",
                m =>
                {
                    m.enableInstancing = true;
                    m.SetColor("_BacklitColor", new Color(1.0f, 0.85f, 0.90f, 1f));
                    m.SetFloat("_SwayAmplitude", 0.30f);
                    m.SetFloat("_CullMode", 2.0f);
                });

            Material foliageBambooMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_FoliageBamboo.mat",
                "FreeGuy/GhibliFoliageInstanced",
                m =>
                {
                    m.enableInstancing = true;
                    m.SetFloat("_SwayAmplitude", 0.44f);
                    m.SetFloat("_CullMode", 2.0f);
                });

            Material karstBoulderMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_KarstBoulder.mat",
                "FreeGuy/GhibliFoliageInstanced",
                m =>
                {
                    m.enableInstancing = true;
                    m.SetFloat("_SwayAmplitude", 0.0f);
                    m.SetFloat("_CullMode", 2.0f);
                });

            Material meadowGrassMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_MeadowGrass.mat",
                "FreeGuy/GhibliFoliageInstanced",
                InstancedBiomeRenderer.ConfigureMeadowGrassMaterial);

            Material wildflowerMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_Wildflower.mat",
                "FreeGuy/GhibliFoliageInstanced",
                InstancedBiomeRenderer.ConfigureWildflowerMaterial);

            Material bananaPalmMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_BananaPalm.mat",
                "FreeGuy/GhibliFoliageInstanced",
                InstancedBiomeRenderer.ConfigureBananaPalmMaterial);

            Material riverbankFernMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_RiverbankFern.mat",
                "FreeGuy/GhibliFoliageInstanced",
                InstancedBiomeRenderer.ConfigureRiverbankFernMaterial);

            Material fireflyMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_SpiritFirefly.mat",
                "FreeGuy/GhibliFoliageInstanced",
                InstancedBiomeRenderer.ConfigureFireflyMaterial);

            Material komorebiShaftMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_KomorebiShaft.mat",
                "FreeGuy/GhibliKomorebiShaft",
                InstancedBiomeRenderer.ConfigureKomorebiShaftMaterial);

            Material sunlitPollenMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_SunlitPollen.mat",
                "FreeGuy/GhibliKomorebiShaft",
                InstancedBiomeRenderer.ConfigureSunlitPollenMaterial);

            Material sharedGlbGouacheMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_SharedGlbGouache.mat",
                "FreeGuy/GhibliGouacheLit",
                m => SharedGhibliDetailDirector.ConfigureSharedGlbMaterial(m, paletteAtlasTex, doubleSided: false));

            Material sharedGlbWireMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_SharedGlbCatenaryWire.mat",
                "FreeGuy/GhibliGouacheLit",
                m =>
                {
                    m.enableInstancing = false;
                    m.SetFloat("_UseVertexColorAlbedo", 1.0f);
                    m.SetFloat("_Roughness", 0.86f);
                    m.SetFloat("_Metallic", 0.04f);
                });

            Material vividPondBedMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_VividPondBed.mat",
                "FreeGuy/GhibliGouacheLit",
                GhibliVividPondKoiDirector.ConfigurePondBedMaterial);

            Material vividPondPropsMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_VividPondProps.mat",
                "FreeGuy/GhibliGouacheLit",
                m =>
                {
                    GhibliVividPondKoiDirector.ConfigurePondGouacheInstancedMaterial(m);
                    m.enableInstancing = false;
                });

            Material vividPondKoiMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_VividPondKoi.mat",
                "FreeGuy/GhibliGouacheLit",
                GhibliVividPondKoiDirector.ConfigurePondGouacheInstancedMaterial);

            Material vividPondShadowMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_VividPondShadow.mat",
                "FreeGuy/GhibliFoliageInstanced",
                GhibliVividPondKoiDirector.ConfigurePondShadowMaterial);

            Material vividPondEelgrassMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_VividPondEelgrass.mat",
                "FreeGuy/GhibliFoliageInstanced",
                GhibliVividPondKoiDirector.ConfigurePondEelgrassMaterial);

            Material vividPondCausticMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_VividPondCaustic.mat",
                "FreeGuy/GhibliFoliageInstanced",
                GhibliVividPondKoiDirector.ConfigurePondCausticMaterial);

            // 5. Construct NaHangWorld.unity Scene
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            RenderSettings.skybox = skyboxMat;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.43f, 0.72f, 0.95f);
            RenderSettings.ambientEquatorColor = new Color(0.72f, 0.86f, 0.92f);
            RenderSettings.ambientGroundColor = new Color(0.24f, 0.48f, 0.38f);

            // Main Camera (with URP Post-Processing) + Directional Sun Light + Global Bloom Volume
            GameObject camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            Camera mainCam = camGo.AddComponent<Camera>();
            mainCam.nearClipPlane = 0.5f;
            mainCam.farClipPlane = 5200f;
            mainCam.fieldOfView = 48f;
            UniversalAdditionalCameraData camData = camGo.AddComponent<UniversalAdditionalCameraData>();
            camData.renderPostProcessing = true;
            camData.antialiasing = AntialiasingMode.None;
            camGo.AddComponent<AudioListener>();
            AudioLowPassFilter lpf = camGo.AddComponent<AudioLowPassFilter>();
            lpf.cutoffFrequency = 22000f;

            if (manifest.camera_presets != null && manifest.camera_presets.Length > 0)
            {
                Vector3 cPos = manifest.camera_presets[0].Position;
                Vector3 cTarget = manifest.camera_presets[0].Target;
                camGo.transform.SetPositionAndRotation(cPos, Quaternion.LookRotation((cTarget - cPos).normalized, Vector3.up));
            }

            GameObject sunGo = new GameObject("Directional Sun Light");
            Light sunLight = sunGo.AddComponent<Light>();
            sunLight.type = LightType.Directional;
            sunLight.color = new Color(1.0f, 0.96f, 0.84f);
            sunLight.intensity = 1.35f;
            sunLight.shadows = LightShadows.Soft;
            sunLight.shadowStrength = 0.78f;
            sunGo.transform.rotation = Quaternion.LookRotation(-new Vector3(0.54f, 0.72f, 0.43f).normalized, Vector3.up);
            sunGo.AddComponent<UniversalAdditionalLightData>();

            CreateGlobalGhibliPostProcessVolume();

            // 6. Welded 4x4 Core Terrain Meshes (513x513) + Seamless 257x257 Horizon Mountain Skirt
            GameObject terrainRoot = new GameObject("TerrainAndHorizonSkirt");
            BuildCoreTerrainMeshTiles(sampler, coreTerrainMat, terrainRoot.transform, FindLandmark(manifest, "powerhouse"));
            if (skirtRawBytes != null && skirtRawBytes.Length >= manifest.meta.skirt_heightmap_res * manifest.meta.skirt_heightmap_res * 2)
            {
                Mesh skirtMesh = SaveGeneratedMesh(
                    BuildSeamlessSkirtMesh(manifest, skirtRawBytes, sampler),
                    "NaHangHorizonSkirt_Mesh");
                SpawnStaticMeshObject("NaHangHorizonMountainSkirt", skirtMesh, skirtTerrainMat, terrainRoot.transform, addCollider: false);
            }

            // 7. Physically Bounded Reservoir (92.0m) & Tailrace/Sông Gâm (42.0m) Water Meshes
            Texture2D bathyTex = AssetDatabase.LoadAssetAtPath<Texture2D>(bathyAssetPath);
            GameObject hydrologyRoot = new GameObject("HydrologyAndSpillway");
            BuildBoundedWaterSurface("ReservoirWater_92m", manifest, bathyTex, bathyAssetPath, manifest.hydraulics.reservoir_water_y, isReservoir: true, hydrologyRoot.transform);
            BuildBoundedWaterSurface("TailraceRiverWater_42m", manifest, bathyTex, bathyAssetPath, manifest.hydraulics.tailrace_water_y, isReservoir: false, hydrologyRoot.transform);

            // 8. Sculpted Hero Engineering & Vernacular Landmarks
            GameObject landmarksRoot = new GameObject("Landmarks_21");
            Mesh damMesh = SaveGeneratedMesh(
                NaHangLandmarkSynthesizer.BuildDoglegCfrdDamMesh(damCrestXZ, manifest.spillway, manifest.hydraulics),
                "DoglegCFRDDam_Mesh");
            SpawnStaticMeshObject("CFRD_Dam_Embankment", damMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);

            NaHangLandmarkSynthesizer.BuildSpillwayMeshes(
                manifest.spillway,
                manifest.hydraulics,
                out Mesh spillwayConcMesh,
                out Mesh spillwayWhitewaterMesh);
            SaveGeneratedMesh(spillwayConcMesh, "NWSpillwayHeadworks_Mesh");
            SaveGeneratedMesh(spillwayWhitewaterMesh, "SpillwayWhitewater_Mesh");
            SpawnStaticMeshObject("NW_Spillway_Headworks_And_Chute", spillwayConcMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            SpawnStaticMeshObject("Spillway_Aerated_Whitewater_Jet", spillwayWhitewaterMesh, spillwayFoamMat, hydrologyRoot.transform, addCollider: false, castShadows: false);

            Mesh moleMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildDividingMoleMesh(dividingMoleXZ), "DividingMole_Mesh");
            SpawnStaticMeshObject("Downstream_Dividing_Mole", moleMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);

            LandmarkAnchorManifest phLm = FindLandmark(manifest, "powerhouse");
            LandmarkAnchorManifest subLm = FindLandmark(manifest, "substation_220kv");
            PowerhouseCutawayRig phCutawayRig = null;
            if (phLm != null)
            {
                Mesh phRawMesh = NaHangLandmarkSynthesizer.BuildPowerhouseAndGridMesh(phLm, subLm, sampler);
                phCutawayRig = TayWatermillForgeSynthesizer.BuildPowerhouseCutawayRig(
                    phLm.Position,
                    phLm.Rotation,
                    gouacheArchMat,
                    landmarksRoot.transform,
                    optionalStaticPowerhouseMeshToCarve: phRawMesh,
                    meshAssetSaver: SaveGeneratedMesh);
                Mesh phGridMesh = SaveGeneratedMesh(phRawMesh, "PowerhouseAnd220kVGrid_Mesh");
                SpawnStaticMeshObject("EVN_Powerhouse_And_220kV_Grid", phGridMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            }

            // Riverside Tày Watermill Sawmill & Cam-Drop Trip-Hammer Forge Compound (with [C] Cutaway Roof/Shutters)
            TayWatermillForgeRig millRig = TayWatermillForgeSynthesizer.BuildWatermillForgeCompound(
                gouacheArchMat,
                landmarksRoot.transform,
                TayWatermillForgeSynthesizer.DefaultMillWorldPosition,
                TayWatermillForgeSynthesizer.DefaultMillWorldRotation,
                SaveGeneratedMesh);

            LandmarkAnchorManifest bridgeLm = FindLandmark(manifest, "gam_river_bridge");
            if (bridgeLm != null)
            {
                Mesh bridgeMesh = SaveGeneratedMesh(
                    NaHangLandmarkSynthesizer.BuildGamRiverBridgeMesh(manifest.roads, bridgeLm, manifest.hydraulics.tailrace_water_y),
                    "GamRiverBridge_Mesh");
                SpawnStaticMeshObject("Gam_River_Highway_Bridge", bridgeMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            }

            // Vernacular Tày Stilt Homesteads, Riverside Café, Glamping & Scenic Viewpoint merged batch
            GhibliMeshBuilder vernacularBatch = new GhibliMeshBuilder();
            int stiltIdx = 0;
            if (manifest.landmarks != null)
            {
                foreach (LandmarkAnchorManifest lm in manifest.landmarks)
                {
                    if (lm.category == "vernacular_homestead" || lm.id.StartsWith("tay_homestead"))
                    {
                        bool isFoothillCraftCluster = lm.id == "tay_homestead_west_1" || lm.id == "tay_homestead_west_2";
                        bool useClayTileRoof = isFoothillCraftCluster || (stiltIdx % 2 == 1);
                        NaHangLandmarkSynthesizer.AppendTayStiltHomestead(vernacularBatch, lm.Position, lm.Rotation, clayTileRoof: useClayTileRoof);

                        // Add a companion secondary barn/pavilion nearby for outer homesteads (west_1/west_2 already have the 4-pavilion Craft Courtyard!)
                        if (!isFoothillCraftCluster)
                        {
                            Vector3 barnPos = lm.Position + lm.Rotation * new Vector3(13.5f, 0f, -4.5f);
                            barnPos.y = sampler.SampleTerrainHeight(barnPos.x, barnPos.z);
                            if (barnPos.y > sampler.SampleWaterSurfaceY(barnPos.x, barnPos.z) + 1.2f)
                            {
                                NaHangLandmarkSynthesizer.AppendTayStiltHomestead(
                                    vernacularBatch,
                                    barnPos,
                                    lm.Rotation * Quaternion.Euler(0f, 24f, 0f),
                                    clayTileRoof: false);
                            }
                        }
                        stiltIdx++;
                    }
                    else if (lm.id == "se_dam_viewpoint" || lm.id == "diem_cau_ca_fishing_spot" || lm.id == "forested_eastern_island")
                    {
                        float roofScale = lm.id == "forested_eastern_island" ? 0.82f : 1.0f;
                        vernacularBatch.AddCylinderY(lm.Position - Vector3.up * 4.2f, 4.5f, 6.2f * roofScale, 6.6f * roofScale, 8, GhibliMeshBuilder.Hex("#c8b694"));
                        vernacularBatch.AddHippedRoof(lm.Position + Vector3.up * (3.2f * roofScale), 6.4f * roofScale, 2.15f * roofScale, 6.4f * roofScale, 0.28f, GhibliMeshBuilder.Hex("#bd563e"), GhibliMeshBuilder.Hex("#4f3624"), lm.Rotation);
                        foreach (float px in new[] { -2.2f * roofScale, 2.2f * roofScale })
                            foreach (float pz in new[] { -2.2f * roofScale, 2.2f * roofScale })
                                vernacularBatch.AddCylinderY(lm.Position + lm.Rotation * new Vector3(px, -1.6f, pz), 4.85f * roofScale, 0.16f, 0.14f, 6, GhibliMeshBuilder.Hex("#4f3624"));
                        vernacularBatch.AddBox(lm.Position + Vector3.up * (2.85f * roofScale), new Vector3(0.26f, 0.34f, 0.26f), GhibliMeshBuilder.Hex("#ffd580", nightGlow: 244), lm.Rotation);
                    }
                }
            }
            NaHangLandmarkSynthesizer.AppendRiversideCafeAndCamping(
                vernacularBatch,
                FindLandmark(manifest, "la_ca_quan_cafe"),
                FindLandmark(manifest, "na_hang_camping"));
            Mesh vernacularMesh = SaveGeneratedMesh(vernacularBatch.ToMesh("VernacularVillagesAndCafe_Mesh"), "VernacularVillagesAndCafe_Mesh");
            SpawnStaticMeshObject("Tay_Vernacular_Villages_And_Riverside_Cafe", vernacularMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);

            // Floating Aquaculture Villages, Hào Nam Pier & Moored Tour Cruisers
            List<Transform> floatingTransforms = new List<Transform>();
            Mesh floatingMeshA = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildFloatingVillageMesh(includeSecondWing: true), "FloatingVillageA_Mesh");
            Mesh floatingMeshB = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildFloatingVillageMesh(includeSecondWing: false), "FloatingVillageB_Mesh");
            Mesh cruiserMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildTourCruiserBoatMesh(), "NaHangTourCruiser_Mesh");
            foreach (string floatId in new[] { "lang_chai_floating_village", "be_ca_fish_cages", "hao_nam_pier" })
            {
                LandmarkAnchorManifest flm = FindLandmark(manifest, floatId);
                if (flm == null) continue;
                Mesh compoundMesh = floatId == "be_ca_fish_cages" ? floatingMeshB : floatingMeshA;
                Vector3 waterAnchor = new Vector3(flm.x, manifest.hydraulics.reservoir_water_y, flm.z);
                if (floatId == "lang_chai_floating_village")
                {
                    // Seat out in open jade cove water clear of the SW shoreline bluff for Preset floating_village_cove
                    waterAnchor += new Vector3(-16.0f, 0f, 26.0f);
                }
                else if (floatId == "be_ca_fish_cages")
                {
                    waterAnchor += new Vector3(4.0f, 0f, -14.0f);
                }
                GameObject fGo = SpawnStaticMeshObject(floatId, compoundMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
                fGo.transform.SetPositionAndRotation(waterAnchor, flm.Rotation);
                floatingTransforms.Add(fGo.transform);

                // Moored Hào Nam tour cruiser beside Hào Nam Pier & Làng Chài waterfront compounds
                if (floatId == "hao_nam_pier")
                {
                    GameObject boatGo = SpawnStaticMeshObject($"{floatId}_Cruiser", cruiserMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
                    boatGo.transform.SetPositionAndRotation(
                        waterAnchor + flm.Rotation * new Vector3(14.5f, 0f, 3.8f),
                        flm.Rotation * Quaternion.Euler(0f, 15f, 0f));
                    floatingTransforms.Add(boatGo.transform);
                }
            }

            // 3 Rotating Tày Bamboo Waterwheels (Cọn Nước) synced 1:1 with Stationary A-Frame Trestles & Flumes along Sông Gâm
            List<Transform> waterwheelRotors = new List<Transform>();
            Mesh rotorMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildWaterwheelRotorMesh(3.4f), "WaterwheelRotor_Mesh");
            var wheelPlacements = NaHangLandmarkSynthesizer.GetSongGamWaterwheelPlacements(manifest.hydraulics.tailrace_water_y);
            for (int w = 0; w < wheelPlacements.Length; w++)
            {
                GameObject wRotor = SpawnStaticMeshObject($"TayWaterwheelRotor_{w}", rotorMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
                wRotor.transform.SetPositionAndRotation(wheelPlacements[w].axlePos, wheelPlacements[w].rotation);
                waterwheelRotors.Add(wRotor.transform);
            }

            // 32 Billowing Plunge-Pool Spray Mist Puffs + 28 Sculpted 3D Cumulus Cloud Clusters
            Mesh mistPuffMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildMistPuffMesh(), "SpillwayMistPuff_Mesh");
            GameObject mistRoot = new GameObject("SpillwayMistPlume");
            mistRoot.transform.SetParent(hydrologyRoot.transform);
            Transform[] mistPuffs = new Transform[32];
            Vector3 plungeCenter = new Vector3(-182.0f, manifest.hydraulics.tailrace_water_y + 1.2f, 22.0f);
            for (int m = 0; m < mistPuffs.Length; m++)
            {
                GameObject pGo = SpawnStaticMeshObject($"MistPuff_{m}", mistPuffMesh, spillwayMistMat, mistRoot.transform, addCollider: false, castShadows: false);
                pGo.transform.position = plungeCenter + new Vector3((m % 5 - 2) * 3.2f, (m % 4) * 2.2f, (m / 5 - 3) * 3.2f);
                mistPuffs[m] = pGo.transform;
            }

            GameObject cloudRingRoot = new GameObject("CumulusCloudRing_28");
            Mesh[] cloudVariants =
            {
                NaHangLandmarkSynthesizer.BuildCumulusCloudClusterMesh(1),
                NaHangLandmarkSynthesizer.BuildCumulusCloudClusterMesh(2),
                NaHangLandmarkSynthesizer.BuildCumulusCloudClusterMesh(3)
            };
            CombineInstance[] cloudCombines = new CombineInstance[28];
            int totalCloudVerts = 0;
            for (int cl = 0; cl < 28; cl++)
            {
                float ang = cl * Mathf.PI * 2f / 28f;
                float rad = 1650f + (cl % 3) * 260f;
                float cy = 360f + (cl % 4) * 48f;
                Vector3 cPos = new Vector3(Mathf.Cos(ang) * rad, cy, Mathf.Sin(ang) * rad);
                Mesh variant = cloudVariants[cl % 3];
                totalCloudVerts += variant.vertexCount;
                cloudCombines[cl] = new CombineInstance
                {
                    mesh = variant,
                    transform = Matrix4x4.TRS(
                        cPos,
                        Quaternion.LookRotation((-cPos).normalized, Vector3.up),
                        Vector3.one * (1.15f + (cl % 3) * 0.35f))
                };
            }
            Mesh combinedCloudMesh = new Mesh { name = "CumulusCloudRing_Mesh" };
            if (totalCloudVerts > 65000)
            {
                combinedCloudMesh.indexFormat = IndexFormat.UInt32;
            }
            combinedCloudMesh.CombineMeshes(cloudCombines, mergeSubMeshes: true, useMatrices: true);
            combinedCloudMesh.RecalculateBounds();
            SaveGeneratedMesh(combinedCloudMesh, "CumulusCloudRing_Mesh");
            for (int v = 0; v < cloudVariants.Length; v++)
            {
                if (cloudVariants[v] != null) UnityEngine.Object.DestroyImmediate(cloudVariants[v]);
            }
            cloudRingRoot.AddComponent<MeshFilter>().sharedMesh = combinedCloudMesh;
            MeshRenderer cloudMr = cloudRingRoot.AddComponent<MeshRenderer>();
            cloudMr.sharedMaterial = gouacheArchMat;
            cloudMr.shadowCastingMode = ShadowCastingMode.Off;
            cloudMr.receiveShadows = false;
            cloudMr.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;

            // 9. Save Botanical Meshes & Vehicle/Villager/Fauna Prefabs for GPU Instancing & Runtime Corridors
            Mesh broadleafMesh     = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildBroadleafTreeMesh(0, floweringHoaBan: false), "BroadleafTree_0_Mesh");
            Mesh hoaBanMesh        = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildBroadleafTreeMesh(3, floweringHoaBan: true),  "HoaBanTree_Mesh");
            Mesh bambooMesh        = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildBambooAndTeaClumpMesh(), "BambooGrove_Mesh");
            Mesh karstMesh         = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildMossyKarstBoulderMesh(), "MossyKarstBoulder_Mesh");
            Mesh grassMesh         = SaveGeneratedMesh(InstancedBiomeRenderer.BuildGrassBladeClusterMesh(), "FeatheryGhibliGrass_Mesh");
            Mesh wildflowerMesh    = SaveGeneratedMesh(InstancedBiomeRenderer.BuildWildflowerClusterMesh(),    "WildflowerCluster_Mesh");
            Mesh bananaPalmMesh    = SaveGeneratedMesh(InstancedBiomeRenderer.BuildBananaPalmClusterMesh(),    "BananaPalmCluster_Mesh");
            Mesh riverbankFernMesh = SaveGeneratedMesh(InstancedBiomeRenderer.BuildRiverbankFernClusterMesh(), "RiverbankFernCluster_Mesh");
            Mesh fireflyMesh       = SaveGeneratedMesh(InstancedBiomeRenderer.BuildSpiritFireflyClusterMesh(), "SpiritFireflyMote_Mesh");
            Mesh komorebiShaftMesh = SaveGeneratedMesh(InstancedBiomeRenderer.BuildKomorebiShaftClusterMesh(), "KomorebiShaftCluster_Mesh");
            Mesh sunlitPollenMesh  = SaveGeneratedMesh(InstancedBiomeRenderer.BuildSunlitPollenMoteMesh(),     "SunlitPollenMote_Mesh");
            Mesh scooterMesh       = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildScooterWithRiderMesh(),  "ScooterWithRider_Mesh");

            Mesh poppyTapestryGlbMesh = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_poppy_cosmos_tapestry.glb", "SharedGlb_PoppyCosmosTapestry_Mesh");
            Mesh daylilyClumpGlbMesh  = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_daylily_clump.glb", "SharedGlb_DaylilyClump_Mesh");
            Mesh sunflowerGlbMesh     = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_sunflower_cluster.glb", "SharedGlb_SunflowerCluster_Mesh");
            Mesh weepingWillowGlbMesh = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_weeping_willow.glb", "SharedGlb_WeepingWillow_Mesh");
            Mesh slenderCypressGlbMesh = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_slender_cypress.glb", "SharedGlb_SlenderCypress_Mesh");
            Mesh riceSeedlingGlbMesh  = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_rice_seedling_row.glb", "SharedGlb_RiceSeedlingRow_Mesh");
            Mesh utilityPoleGlbMesh   = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_countryside_utility_pole.glb", "SharedGlb_CountrysideUtilityPole_Mesh");
            Mesh flowerPondIsletGlbMesh = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/ghibli_flower_pond_islet_and_steps.glb", "SharedGlb_FlowerPondIsletSteps_Mesh");

            GameObject scooterPrefab  = SaveMeshPrefab("CorridorScooter.prefab", scooterMesh, gouacheArchMat);
            GameObject boatPrefab     = SaveMeshPrefab("CorridorTourCruiser.prefab", cruiserMesh, gouacheArchMat);
            GameObject villagerPrefab = BuildAndSaveVillagerHumanoidPrefab(gouacheArchMat);
            GameObject buffaloPrefab  = BuildAndSaveFaunaPrefab("WaterBuffalo.prefab", isEgret: false, gouacheArchMat);
            GameObject egretPrefab    = BuildAndSaveFaunaPrefab("MountainEgret.prefab", isEgret: true, gouacheArchMat);

            // 10. SimulationBridge Root & Serialized Component Wiring
            GameObject bridgeGo = new GameObject("SimulationBridge");
            GhibliAtmosphereController atmos = bridgeGo.AddComponent<GhibliAtmosphereController>();
            SimulationAgentManager agents = bridgeGo.AddComponent<SimulationAgentManager>();
            FaunaHabitatController fauna = bridgeGo.AddComponent<FaunaHabitatController>();
            KineticCorridorSystem corridors = bridgeGo.AddComponent<KineticCorridorSystem>();
            InstancedBiomeRenderer biome = bridgeGo.AddComponent<InstancedBiomeRenderer>();
            SharedGhibliDetailDirector sharedDetail = bridgeGo.AddComponent<SharedGhibliDetailDirector>();
            GhibliVividPondKoiDirector vividPonds = bridgeGo.AddComponent<GhibliVividPondKoiDirector>();
            FreeGuyCameraDirector camDir = bridgeGo.AddComponent<FreeGuyCameraDirector>();
            PlayerAvatarController player = bridgeGo.AddComponent<PlayerAvatarController>();
            WebSpatialAudioDirector audio = bridgeGo.AddComponent<WebSpatialAudioDirector>();
            DynamicSceneryAnimator dynAnim = bridgeGo.AddComponent<DynamicSceneryAnimator>();
            SimulationBridgeController bridge = bridgeGo.AddComponent<SimulationBridgeController>();

            GameObject workshopGo = new GameObject("CoupledWorkshopMechanics");
            workshopGo.transform.SetParent(bridgeGo.transform, worldPositionStays: false);
            CoupledWorkshopController workshop = workshopGo.AddComponent<CoupledWorkshopController>();

            // Bind coupled mechanical & cutaway rigs directly onto CoupledWorkshopController
            workshop.BindRigs(millRig, phCutawayRig, dynAnim);
            EditorUtility.SetDirty(workshop);

            // Push initial shader globals right into scene render state
            atmos.ApplyPresets("day", "clear");

            SerializedObject atmosSo = new SerializedObject(atmos);
            atmosSo.FindProperty("directionalSunLight").objectReferenceValue = sunLight;
            atmosSo.FindProperty("riverBaseY").floatValue = manifest.hydraulics.tailrace_water_y;
            atmosSo.FindProperty("noiseLutTexture").objectReferenceValue = AssetDatabase.LoadAssetAtPath<Texture2D>(noiseLutAssetPath);
            atmosSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject agentsSo = new SerializedObject(agents);
            agentsSo.FindProperty("villagerHumanoidPrefab").objectReferenceValue = villagerPrefab;
            agentsSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject faunaSo = new SerializedObject(fauna);
            faunaSo.FindProperty("buffaloPrefab").objectReferenceValue = buffaloPrefab;
            faunaSo.FindProperty("egretPrefab").objectReferenceValue = egretPrefab;
            faunaSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject biomeSo = new SerializedObject(biome);
            biomeSo.FindProperty("broadleafMesh").objectReferenceValue = broadleafMesh;
            biomeSo.FindProperty("broadleafMaterial").objectReferenceValue = foliageBroadleafMat;
            biomeSo.FindProperty("hoaBanMesh").objectReferenceValue = hoaBanMesh;
            biomeSo.FindProperty("hoaBanMaterial").objectReferenceValue = foliageHoaBanMat;
            biomeSo.FindProperty("bambooMesh").objectReferenceValue = bambooMesh;
            biomeSo.FindProperty("bambooMaterial").objectReferenceValue = foliageBambooMat;
            biomeSo.FindProperty("karstMesh").objectReferenceValue = karstMesh;
            biomeSo.FindProperty("karstMaterial").objectReferenceValue = karstBoulderMat;
            biomeSo.FindProperty("grassTuftMesh").objectReferenceValue = grassMesh;
            biomeSo.FindProperty("grassTuftMaterial").objectReferenceValue = meadowGrassMat;
            biomeSo.FindProperty("wildflowerMesh").objectReferenceValue = wildflowerMesh;
            biomeSo.FindProperty("wildflowerMaterial").objectReferenceValue = wildflowerMat;
            biomeSo.FindProperty("bananaPalmMesh").objectReferenceValue = bananaPalmMesh;
            biomeSo.FindProperty("bananaPalmMaterial").objectReferenceValue = bananaPalmMat;
            biomeSo.FindProperty("riverbankFernMesh").objectReferenceValue = riverbankFernMesh;
            biomeSo.FindProperty("riverbankFernMaterial").objectReferenceValue = riverbankFernMat;
            biomeSo.FindProperty("fireflyMesh").objectReferenceValue = fireflyMesh;
            biomeSo.FindProperty("fireflyMaterial").objectReferenceValue = fireflyMat;
            biomeSo.FindProperty("komorebiShaftMesh").objectReferenceValue = komorebiShaftMesh;
            biomeSo.FindProperty("komorebiShaftMaterial").objectReferenceValue = komorebiShaftMat;
            biomeSo.FindProperty("sunlitPollenMesh").objectReferenceValue = sunlitPollenMesh;
            biomeSo.FindProperty("sunlitPollenMaterial").objectReferenceValue = sunlitPollenMat;
            biomeSo.ApplyModifiedPropertiesWithoutUndo();

            TextAsset vectorsTextAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(vectorsAssetPath);
            TextAsset coreRawTextAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(coreRawAssetPath);
            TextAsset detailPlacementsTextAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(detailPlacementsAssetPath);
            TextAsset vividPondsTextAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(vividPondsAssetPath);

            SerializedObject sharedDetailSo = new SerializedObject(sharedDetail);
            sharedDetailSo.FindProperty("placementsJsonAsset").objectReferenceValue = detailPlacementsTextAsset;
            sharedDetailSo.FindProperty("worldVectorsJsonAsset").objectReferenceValue = vectorsTextAsset;
            sharedDetailSo.FindProperty("terrainCoreRawAsset").objectReferenceValue = coreRawTextAsset;
            sharedDetailSo.FindProperty("poppyCosmosTapestryMesh").objectReferenceValue = poppyTapestryGlbMesh;
            sharedDetailSo.FindProperty("poppyCosmosTapestryMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("daylilyClumpMesh").objectReferenceValue = daylilyClumpGlbMesh;
            sharedDetailSo.FindProperty("daylilyClumpMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("sunflowerClusterMesh").objectReferenceValue = sunflowerGlbMesh;
            sharedDetailSo.FindProperty("sunflowerClusterMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("weepingWillowMesh").objectReferenceValue = weepingWillowGlbMesh;
            sharedDetailSo.FindProperty("weepingWillowMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("slenderCypressMesh").objectReferenceValue = slenderCypressGlbMesh;
            sharedDetailSo.FindProperty("slenderCypressMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("riceSeedlingRowMesh").objectReferenceValue = riceSeedlingGlbMesh;
            sharedDetailSo.FindProperty("riceSeedlingRowMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("countrysideUtilityPoleMesh").objectReferenceValue = utilityPoleGlbMesh;
            sharedDetailSo.FindProperty("countrysideUtilityPoleMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("flowerPondIsletStepsMesh").objectReferenceValue = flowerPondIsletGlbMesh;
            sharedDetailSo.FindProperty("flowerPondIsletStepsMaterial").objectReferenceValue = sharedGlbGouacheMat;
            sharedDetailSo.FindProperty("catenaryWireMaterial").objectReferenceValue = sharedGlbWireMat;
            sharedDetailSo.ApplyModifiedPropertiesWithoutUndo();

            vividPonds.ConfigureAssets(
                vividPondsTextAsset,
                vectorsTextAsset,
                coreRawTextAsset,
                vividPondBedMat,
                vividPondPropsMat,
                vividPondKoiMat,
                vividPondShadowMat,
                vividPondEelgrassMat,
                vividPondCausticMat);
            EditorUtility.SetDirty(vividPonds);

            SerializedObject dynSo = new SerializedObject(dynAnim);
            AssignTransformArray(dynSo.FindProperty("waterwheelRotors"), waterwheelRotors);
            AssignTransformArray(dynSo.FindProperty("floatingStructures"), floatingTransforms);
            AssignTransformArray(dynSo.FindProperty("mistPuffs"), new List<Transform>(mistPuffs));
            dynSo.FindProperty("cloudRingRoot").objectReferenceValue = cloudRingRoot.transform;
            dynSo.FindProperty("plungePoolOrigin").vector3Value = plungeCenter;
            dynSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject camDirSo = new SerializedObject(camDir);
            camDirSo.FindProperty("targetCamera").objectReferenceValue = mainCam;
            camDirSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject audioSo = new SerializedObject(audio);
            audioSo.FindProperty("listenerLowPassFilter").objectReferenceValue = lpf;
            audioSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject bridgeSo = new SerializedObject(bridge);
            bridgeSo.FindProperty("worldVectorsJsonAsset").objectReferenceValue = AssetDatabase.LoadAssetAtPath<TextAsset>(vectorsAssetPath);
            bridgeSo.FindProperty("terrainCoreRawAsset").objectReferenceValue = AssetDatabase.LoadAssetAtPath<TextAsset>(coreRawAssetPath);
            bridgeSo.FindProperty("scatterDensityTexture").objectReferenceValue = AssetDatabase.LoadAssetAtPath<Texture2D>(scatterAssetPath);
            bridgeSo.FindProperty("scooterCorridorPrefab").objectReferenceValue = scooterPrefab;
            bridgeSo.FindProperty("boatCorridorPrefab").objectReferenceValue = boatPrefab;
            bridgeSo.FindProperty("atmosphereController").objectReferenceValue = atmos;
            bridgeSo.FindProperty("agentManager").objectReferenceValue = agents;
            bridgeSo.FindProperty("faunaController").objectReferenceValue = fauna;
            bridgeSo.FindProperty("corridorSystem").objectReferenceValue = corridors;
            bridgeSo.FindProperty("biomeRenderer").objectReferenceValue = biome;
            bridgeSo.FindProperty("cameraDirector").objectReferenceValue = camDir;
            bridgeSo.FindProperty("playerController").objectReferenceValue = player;
            bridgeSo.FindProperty("audioDirector").objectReferenceValue = audio;
            bridgeSo.FindProperty("coupledWorkshop").objectReferenceValue = workshop;
            bridgeSo.FindProperty("sharedDetailDirector").objectReferenceValue = sharedDetail;
            bridgeSo.FindProperty("vividPondKoiDirector").objectReferenceValue = vividPonds;
            bridgeSo.ApplyModifiedPropertiesWithoutUndo();

            EditorSceneManager.SaveScene(scene, DefaultScenePath);
            AssetDatabase.SaveAssets();
            Debug.Log($"[FreeGuyRegionImporter] Imported Studio Ghibli URP world '{regionSlug}' -> {DefaultScenePath}");
            return DefaultScenePath;
        }

        private static void ConfigureProjectUrpPipeline()
        {
            string rendererPath = $"{GeneratedDir}/FreeGuy_URPRenderer.asset";
            string urpAssetPath = $"{GeneratedDir}/FreeGuy_URPAsset.asset";

            AssetDatabase.DeleteAsset(urpAssetPath);
            AssetDatabase.DeleteAsset(rendererPath);

            UniversalRendererData rendererData = ScriptableObject.CreateInstance<UniversalRendererData>();
            ResourceReloader.ReloadAllNullIn(rendererData, UniversalRenderPipelineAsset.packagePath);
            PostProcessData postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>(
                "Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
            if (postProcessData != null)
            {
                rendererData.postProcessData = postProcessData;
            }
            AssetDatabase.CreateAsset(rendererData, rendererPath);

            UniversalRenderPipelineAsset urpAsset = UniversalRenderPipelineAsset.Create(rendererData);
            urpAsset.supportsHDR = true;
            urpAsset.msaaSampleCount = 2;
            urpAsset.shadowDistance = 240f;
            urpAsset.shadowCascadeCount = 2;
            AssetDatabase.CreateAsset(urpAsset, urpAssetPath);

            SerializedObject urpSo = new SerializedObject(urpAsset);
            SerializedProperty shadowResProp = urpSo.FindProperty("m_MainLightShadowmapResolution");
            if (shadowResProp != null) shadowResProp.intValue = 2048;
            SerializedProperty softShadowProp = urpSo.FindProperty("m_SoftShadowsSupported");
            if (softShadowProp != null) softShadowProp.boolValue = true;
            SerializedProperty cascade4SplitProp = urpSo.FindProperty("m_Cascade4Split");
            if (cascade4SplitProp != null) cascade4SplitProp.vector3Value = new Vector3(0.055f, 0.16f, 0.38f);
            urpSo.ApplyModifiedPropertiesWithoutUndo();

            GraphicsSettings.defaultRenderPipeline = urpAsset;
            int prevQuality = QualitySettings.GetQualityLevel();
            string[] names = QualitySettings.names;
            for (int q = 0; q < names.Length; q++)
            {
                QualitySettings.SetQualityLevel(q, applyExpensiveChanges: false);
                QualitySettings.renderPipeline = urpAsset;
            }
            QualitySettings.SetQualityLevel(prevQuality, applyExpensiveChanges: false);
            QualitySettings.renderPipeline = urpAsset;

            EditorUtility.SetDirty(urpAsset);
            EditorUtility.SetDirty(rendererData);
            AssetDatabase.SaveAssets();
        }

        private static void CreateGlobalGhibliPostProcessVolume()
        {
            string profilePath = $"{GeneratedDir}/FreeGuy_GhibliVolumeProfile.asset";
            AssetDatabase.DeleteAsset(profilePath);
            VolumeProfile profile = ScriptableObject.CreateInstance<VolumeProfile>();

            Bloom bloom = profile.Add<Bloom>(overrides: true);
            bloom.threshold.value = 1.02f;
            bloom.intensity.value = 0.28f;
            bloom.scatter.value = 0.65f;

            ColorAdjustments colorAdj = profile.Add<ColorAdjustments>(overrides: true);
            colorAdj.contrast.value = 8.0f;
            colorAdj.saturation.value = 6.0f;

            AssetDatabase.CreateAsset(profile, profilePath);

            GameObject volGo = new GameObject("Global Ghibli PostProcess Volume");
            Volume vol = volGo.AddComponent<Volume>();
            vol.isGlobal = true;
            vol.sharedProfile = profile;
        }

        private static void BuildCoreTerrainMeshTiles(
            WorldHeightSampler sampler,
            Material mat,
            Transform parent,
            LandmarkAnchorManifest powerhouseLm = null)
        {
            const int tilesX = 4;
            const int tilesZ = 4;
            const int vertsPerTile = 129; // 4 * 128 + 1 = 513 exact heightmap samples!
            float halfW = sampler.WorldWidthM * 0.5f;
            float halfD = sampler.WorldDepthM * 0.5f;
            bool hasPh = powerhouseLm != null;
            Vector3 phPos = hasPh ? powerhouseLm.Position : Vector3.zero;
            Quaternion invPhRot = hasPh ? Quaternion.Inverse(powerhouseLm.Rotation) : Quaternion.identity;

            for (int tz = 0; tz < tilesZ; tz++)
            {
                for (int tx = 0; tx < tilesX; tx++)
                {
                    Vector3[] verts = new Vector3[vertsPerTile * vertsPerTile];
                    Vector3[] norms = new Vector3[vertsPerTile * vertsPerTile];
                    Color32[] cols  = new Color32[vertsPerTile * vertsPerTile];
                    int[] tris = new int[(vertsPerTile - 1) * (vertsPerTile - 1) * 6];

                    int startSampleX = tx * (vertsPerTile - 1);
                    int startSampleZ = tz * (vertsPerTile - 1);

                    for (int rz = 0; rz < vertsPerTile; rz++)
                    {
                        float gz = (startSampleZ + rz) / 512.0f;
                        float wz = -halfD + gz * sampler.WorldDepthM;
                        for (int cx = 0; cx < vertsPerTile; cx++)
                        {
                            float gx = (startSampleX + cx) / 512.0f;
                            float wx = -halfW + gx * sampler.WorldWidthM;
                            float wy = sampler.SampleTerrainHeight(wx, wz);

                            if (hasPh)
                            {
                                Vector3 lp = invPhRot * (new Vector3(wx, phPos.y, wz) - phPos);
                                if (lp.x >= -36.5f && lp.x <= 47.5f && lp.z >= -19.5f && lp.z <= 16.5f)
                                {
                                    wy = Mathf.Min(wy, phPos.y - 1.25f);
                                }
                            }

                            int vi = rz * vertsPerTile + cx;
                            verts[vi] = new Vector3(wx, wy, wz);
                            norms[vi] = sampler.SampleTerrainNormal(wx, wz, 2.2f);
                            cols[vi]  = new Color32(255, 255, 255, 255);
                        }
                    }

                    int ti = 0;
                    for (int rz = 0; rz < vertsPerTile - 1; rz++)
                    {
                        for (int cx = 0; cx < vertsPerTile - 1; cx++)
                        {
                            int i00 = rz * vertsPerTile + cx;
                            int i10 = i00 + 1;
                            int i01 = i00 + vertsPerTile;
                            int i11 = i01 + 1;
                            // Unity upward (+Y) CW front-face winding: (i00 -> i01 -> i11) has Cross((0,0,+dz),(+dx,0,+dz)) = (0, +dx*dz, 0)!
                            tris[ti++] = i00; tris[ti++] = i01; tris[ti++] = i11;
                            tris[ti++] = i00; tris[ti++] = i11; tris[ti++] = i10;
                        }
                    }

                    Mesh tileMesh = new Mesh { name = $"CoreTerrain_{tx}_{tz}_Mesh" };
                    tileMesh.SetVertices(verts);
                    tileMesh.SetNormals(norms);
                    tileMesh.SetColors(cols);
                    tileMesh.SetTriangles(tris, 0, calculateBounds: true);
                    SaveGeneratedMesh(tileMesh, tileMesh.name);
                    SpawnStaticMeshObject($"CoreTerrainTile_{tx}_{tz}", tileMesh, mat, parent, addCollider: true);
                }
            }
        }

        private static Mesh BuildSeamlessSkirtMesh(WorldVectorsManifest manifest, byte[] skirtRawBytes, WorldHeightSampler coreSampler)
        {
            int res = Mathf.Max(65, manifest.meta.skirt_heightmap_res);
            ushort[] samples = new ushort[res * res];
            Buffer.BlockCopy(skirtRawBytes, 0, samples, 0, res * res * 2);

            float skirtW = manifest.meta.skirt_world_width_m;
            float skirtD = manifest.meta.skirt_world_depth_m;
            float halfSkirtW = skirtW * 0.5f;
            float halfSkirtD = skirtD * 0.5f;
            float halfCoreW = manifest.meta.world_width_m * 0.5f;
            float halfCoreD = manifest.meta.world_depth_m * 0.5f;
            float minElev = manifest.meta.skirt_elev_min_m;
            float spanElev = Mathf.Max(1f, manifest.meta.skirt_elev_max_m - minElev);

            Vector3[] verts = new Vector3[res * res];
            for (int r = 0; r < res; r++)
            {
                float v = r / (float)(res - 1);
                float wz = -halfSkirtD + v * skirtD;
                for (int c = 0; c < res; c++)
                {
                    float u = c / (float)(res - 1);
                    float wx = -halfSkirtW + u * skirtW;
                    float skirtY = minElev + (samples[r * res + c] / 65535.0f) * spanElev;

                    // Seamless collar blend into core terrain perimeter (0.0m horizon seam!)
                    float dxCore = Mathf.Max(0f, Mathf.Abs(wx) - halfCoreW);
                    float dzCore = Mathf.Max(0f, Mathf.Abs(wz) - halfCoreD);
                    float collarDist = Mathf.Max(dxCore, dzCore);
                    float blendToSkirt = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(collarDist / 140.0f));
                    float coreEdgeY = coreSampler.SampleTerrainHeight(
                        Mathf.Clamp(wx, -halfCoreW, halfCoreW),
                        Mathf.Clamp(wz, -halfCoreD, halfCoreD));
                    float wy = Mathf.Lerp(coreEdgeY - 0.6f, skirtY, blendToSkirt);
                    verts[r * res + c] = new Vector3(wx, wy, wz);
                }
            }

            Vector3[] norms = new Vector3[res * res];
            Color32[] cols  = new Color32[res * res];
            for (int r = 0; r < res; r++)
            {
                int rD = Mathf.Max(0, r - 1), rU = Mathf.Min(res - 1, r + 1);
                for (int c = 0; c < res; c++)
                {
                    int cL = Mathf.Max(0, c - 1), cR = Mathf.Min(res - 1, c + 1);
                    float hL = verts[r * res + cL].y, hR = verts[r * res + cR].y;
                    float hD = verts[rD * res + c].y, hU = verts[rU * res + c].y;
                    norms[r * res + c] = new Vector3(hL - hR, 26f, hD - hU).normalized;
                    cols[r * res + c] = new Color32(255, 255, 255, 255);
                }
            }

            List<int> tris = new List<int>((res - 1) * (res - 1) * 6);
            for (int r = 0; r < res - 1; r++)
            {
                for (int c = 0; c < res - 1; c++)
                {
                    int i00 = r * res + c;
                    Vector3 center = (verts[i00] + verts[i00 + res + 1]) * 0.5f;
                    // Cut out interior well inside core [-720..720, -560..560] to prevent overlap
                    if (Mathf.Abs(center.x) < halfCoreW - 18f && Mathf.Abs(center.z) < halfCoreD - 18f)
                    {
                        continue;
                    }
                    int i10 = i00 + 1;
                    int i01 = i00 + res;
                    int i11 = i01 + 1;
                    tris.Add(i00); tris.Add(i01); tris.Add(i11);
                    tris.Add(i00); tris.Add(i11); tris.Add(i10);
                }
            }

            Mesh m = new Mesh { name = "NaHangHorizonSkirt_Mesh" };
            if (verts.Length > 65000) m.indexFormat = IndexFormat.UInt32;
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetColors(cols);
            m.SetTriangles(tris, 0, calculateBounds: true);
            return m;
        }

        private static void BuildBoundedWaterSurface(
            string name,
            WorldVectorsManifest manifest,
            Texture2D bathyTex,
            string bathyAssetPath,
            float surfaceY,
            bool isReservoir,
            Transform parent)
        {
            const int gridX = 192;
            const int gridZ = 168;
            float halfW = manifest.meta.world_width_m * 0.5f;
            float halfD = manifest.meta.world_depth_m * 0.5f;

            // Extend reservoir water into NE upstream mountain gorges; keep tailrace within core/SW river
            float minX = isReservoir ? -halfW : -halfW - 220f;
            float maxX = isReservoir ?  halfW + 780f : halfW;
            float minZ = isReservoir ? -halfD : -halfD - 220f;
            float maxZ = isReservoir ?  halfD + 680f : halfD;

            Vector3[] verts = new Vector3[(gridX + 1) * (gridZ + 1)];
            Vector3[] norms = new Vector3[verts.Length];
            for (int r = 0; r <= gridZ; r++)
            {
                float wz = Mathf.Lerp(minZ, maxZ, r / (float)gridZ);
                for (int c = 0; c <= gridX; c++)
                {
                    float wx = Mathf.Lerp(minX, maxX, c / (float)gridX);
                    int idx = r * (gridX + 1) + c;
                    verts[idx] = new Vector3(wx, surfaceY, wz);
                    norms[idx] = Vector3.up;
                }
            }

            List<int> tris = new List<int>(gridX * gridZ * 6);
            for (int r = 0; r < gridZ; r++)
            {
                for (int c = 0; c < gridX; c++)
                {
                    int i00 = r * (gridX + 1) + c;
                    int i10 = i00 + 1;
                    int i01 = i00 + (gridX + 1);
                    int i11 = i01 + 1;

                    Vector3 mid = (verts[i00] + verts[i11]) * 0.5f;
                    bool inCore = Mathf.Abs(mid.x) <= halfW && Mathf.Abs(mid.z) <= halfD;

                    bool includeCell;
                    if (inCore && bathyTex != null)
                    {
                        float u = (mid.x + halfW) / manifest.meta.world_width_m;
                        float v = (mid.z + halfD) / manifest.meta.world_depth_m;
                        Color sample = bathyTex.GetPixelBilinear(u, v);
                        float rawCh = isReservoir ? sample.r : sample.g;
                        float signedDepth = rawCh * 30.0f - 4.0f;
                        includeCell = signedDepth > -1.4f;
                    }
                    else
                    {
                        // Strictly separate upstream NE reservoir vs downstream SW river!
                        float damSide = mid.x * 0.76f + mid.z * 0.65f;
                        includeCell = isReservoir ? (damSide > 125.0f) : (damSide < -320.0f && mid.x < -280f);
                    }

                    if (!includeCell) continue;
                    tris.Add(i00); tris.Add(i01); tris.Add(i11);
                    tris.Add(i00); tris.Add(i11); tris.Add(i10);
                }
            }

            Mesh waterMesh = new Mesh { name = $"{name}_Mesh" };
            if (verts.Length > 65000) waterMesh.indexFormat = IndexFormat.UInt32;
            waterMesh.SetVertices(verts);
            waterMesh.SetNormals(norms);
            waterMesh.SetTriangles(tris, 0, calculateBounds: true);
            SaveGeneratedMesh(waterMesh, waterMesh.name);

            Material waterMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_{name}.mat",
                "FreeGuy/GhibliWaterBeerLambert",
                m =>
                {
                    m.SetTexture("_BathymetryFlow", AssetDatabase.LoadAssetAtPath<Texture2D>(bathyAssetPath));
                    m.SetFloat("_IsReservoir", isReservoir ? 1.0f : 0.0f);
                    m.SetVector("_WorldBounds", new Vector4(
                        manifest.meta.world_width_m,
                        manifest.meta.world_depth_m,
                        -halfW,
                        -halfD));
                });

            SpawnStaticMeshObject(name, waterMesh, waterMat, parent, addCollider: false, castShadows: false);
        }

        private static void BakeRoadAndCourtyardOverlayPng(WorldVectorsManifest manifest, WorldHeightSampler sampler, string outPngPath)
        {
            const int res = 2048;
            Color32[] pixels = new Color32[res * res];
            float worldW = manifest.meta.world_width_m;
            float worldD = manifest.meta.world_depth_m;
            float halfW = worldW * 0.5f;
            float halfD = worldD * 0.5f;
            float mPerPxX = worldW / res;
            float mPerPxZ = worldD / res;

            Color32 colAsphalt  = GhibliMeshBuilder.Hex("#555c65");
            Color32 colShoulder = GhibliMeshBuilder.Hex("#c4ad82");
            Color32 colCream    = GhibliMeshBuilder.Hex("#efe8d6");
            Color32 colCobble   = GhibliMeshBuilder.Hex("#cbb792");
            Color32 colLaneSand = GhibliMeshBuilder.Hex("#e8d8a2"); // Ref 7 Kiki sunlit sandy wheel track (lin.g ~ 0.69)
            Color32 colLaneEdge = GhibliMeshBuilder.Hex("#d4c08a");

            void BlendPixel(int px, int py, Color32 src, float alpha01)
            {
                if (px < 0 || px >= res || py < 0 || py >= res || alpha01 <= 0.005f) return;
                // Unity Texture2D row 0 in SetPixels32 is bottom (South, -Z), matching worldUV.y = 0 at -halfD!
                int idx = py * res + px;
                Color32 dst = pixels[idx];
                float srcA = Mathf.Clamp01(alpha01);
                float outA = srcA + (dst.a / 255f) * (1f - srcA);
                if (outA < 1e-4f) return;
                float w = srcA / outA;
                pixels[idx] = new Color32(
                    (byte)Mathf.RoundToInt(Mathf.Lerp(dst.r, src.r, w)),
                    (byte)Mathf.RoundToInt(Mathf.Lerp(dst.g, src.g, w)),
                    (byte)Mathf.RoundToInt(Mathf.Lerp(dst.b, src.b, w)),
                    (byte)Mathf.RoundToInt(outA * 255f));
            }

            void PaintRuttedCountrySegment(Vector2 a, Vector2 b, float rutOffsetM, float rutHalfWidthM, bool checkDry)
            {
                Vector2 ab = b - a;
                float segLenSq = Mathf.Max(1e-4f, ab.sqrMagnitude);
                float outerHalf = rutOffsetM + rutHalfWidthM + 1.05f;

                float minX = Mathf.Min(a.x, b.x) - outerHalf - 0.8f;
                float maxX = Mathf.Max(a.x, b.x) + outerHalf + 0.8f;
                float minZ = Mathf.Min(a.y, b.y) - outerHalf - 0.8f;
                float maxZ = Mathf.Max(a.y, b.y) + outerHalf + 0.8f;

                int x0 = Mathf.Max(0, Mathf.FloorToInt((minX + halfW) / mPerPxX));
                int x1 = Mathf.Min(res - 1, Mathf.CeilToInt((maxX + halfW) / mPerPxX));
                int y0 = Mathf.Max(0, Mathf.FloorToInt((minZ + halfD) / mPerPxZ));
                int y1 = Mathf.Min(res - 1, Mathf.CeilToInt((maxZ + halfD) / mPerPxZ));

                for (int py = y0; py <= y1; py++)
                {
                    float wz = -halfD + (py + 0.5f) * mPerPxZ;
                    for (int px = x0; px <= x1; px++)
                    {
                        float wx = -halfW + (px + 0.5f) * mPerPxX;
                        if (checkDry && sampler != null)
                        {
                            float ty = sampler.SampleTerrainHeight(wx, wz);
                            float wy = sampler.SampleWaterSurfaceY(wx, wz);
                            if (ty < wy + 1.15f) continue;
                        }

                        Vector2 p = new Vector2(wx, wz);
                        float t = Mathf.Clamp01(Vector2.Dot(p - a, ab) / segLenSq);
                        Vector2 closest = a + ab * t;
                        float wobble = Mathf.Sin(wx * 0.14f + wz * 0.11f) * 0.16f + Mathf.Cos(wx * 0.31f - wz * 0.27f) * 0.08f;
                        float dist = Mathf.Max(0f, Vector2.Distance(p, closest) + wobble * 0.45f);
                        if (dist > outerHalf) continue;

                        // Two parallel warm sandy wheel tracks at +-rutOffsetM with a lush green clover/grass center strip (dist < rutOffsetM - rutHalfWidthM)!
                        float distToRut = Mathf.Abs(dist - rutOffsetM);
                        float brushBreak = 0.88f + 0.12f * Mathf.Sin(wx * 0.85f - wz * 0.72f);
                        if (distToRut <= rutHalfWidthM)
                        {
                            float crown = 1f - Mathf.SmoothStep(rutHalfWidthM * 0.42f, rutHalfWidthM, distToRut);
                            Color32 c = Color32.Lerp(colLaneEdge, colLaneSand, crown);
                            BlendPixel(px, py, c, (0.42f + 0.44f * crown) * brushBreak);
                        }
                        else if (dist > rutOffsetM + rutHalfWidthM)
                        {
                            float vergeT = (dist - (rutOffsetM + rutHalfWidthM)) / 1.05f;
                            float sh = (1f - Mathf.SmoothStep(0f, 1f, vergeT)) * 0.28f * brushBreak;
                            BlendPixel(px, py, colLaneEdge, sh);
                        }
                    }
                }
            }

            // 1. Sandstone cobble courtyards around landmarks
            if (manifest.landmarks != null)
            {
                foreach (LandmarkAnchorManifest lm in manifest.landmarks)
                {
                    if (lm.seating_mode != "terrain" || lm.id == "cfrd_dam" || lm.id == "spillway_chute" || lm.id == "dividing_mole" || lm.id == "gam_river_bridge" || lm.id == "forested_eastern_island")
                        continue;

                    float radM = Mathf.Clamp(Mathf.Max(lm.footprint_m[0], lm.footprint_m[1]) * 0.52f, 11f, 28f);
                    int cx = Mathf.RoundToInt((lm.x + halfW) / mPerPxX);
                    int cy = Mathf.RoundToInt((lm.z + halfD) / mPerPxZ);
                    int rPx = Mathf.CeilToInt(radM / mPerPxX) + 4;
                    for (int y = cy - rPx; y <= cy + rPx; y++)
                    {
                        float wz = -halfD + (y + 0.5f) * mPerPxZ;
                        for (int x = cx - rPx; x <= cx + rPx; x++)
                        {
                            float wx = -halfW + (x + 0.5f) * mPerPxX;
                            float lobe = Mathf.Sin(wx * 0.26f + wz * 0.19f) * 0.9f + Mathf.Cos(wx * 0.43f - wz * 0.37f) * 0.6f;
                            float dM = Mathf.Sqrt(Mathf.Pow((x - cx) * mPerPxX, 2f) + Mathf.Pow((y - cy) * mPerPxZ, 2f)) + lobe;
                            if (dM > radM) continue;
                            float feather = 1f - Mathf.SmoothStep(radM * 0.58f, radM, dM);
                            BlendPixel(x, y, colCobble, feather * 0.88f);
                        }
                    }
                }
            }

            // 1b. Warm sandstone cobble surrounds around the 5 Foothill Craft Courtyard pavilions & Watermill Sawmill
            (float wx, float wz, float radM)[] craftCobblePads =
            {
                (-609.0f, -261.5f, 8.2f),
                (-586.5f, -264.5f, 9.2f),
                (-581.0f, -243.5f, 8.2f),
                (-608.5f, -244.0f, 7.5f),
                (-601.5f, -253.5f, 7.5f),
                (-489.5f, -384.5f, 8.5f)
            };
            foreach (var pad in craftCobblePads)
            {
                int cx = Mathf.RoundToInt((pad.wx + halfW) / mPerPxX);
                int cy = Mathf.RoundToInt((pad.wz + halfD) / mPerPxZ);
                int rPx = Mathf.CeilToInt(pad.radM / mPerPxX) + 3;
                for (int y = cy - rPx; y <= cy + rPx; y++)
                {
                    for (int x = cx - rPx; x <= cx + rPx; x++)
                    {
                        float dM = Mathf.Sqrt(Mathf.Pow((x - cx) * mPerPxX, 2f) + Mathf.Pow((y - cy) * mPerPxZ, 2f));
                        if (dM > pad.radM) continue;
                        float feather = 1f - Mathf.SmoothStep(pad.radM * 0.58f, pad.radM, dM);
                        BlendPixel(x, y, colCobble, feather * 0.88f);
                    }
                }
            }

            // 1c. Studio Ghibli Two-Track Sandy Country Lanes with Green Clover Center Strip (Ref 7 Kiki)
            Vector2[][] countryLanePolylines =
            {
                // Tày Foothill Terraces meadow country lane
                new[] { new Vector2(-532f, -318f), new Vector2(-548f, -304f), new Vector2(-564f, -288f), new Vector2(-580f, -273f), new Vector2(-594f, -259f) },
                // La Cà Quán Café -> Na Hang Camping riverside bluff lane
                new[] { new Vector2(-544f, -402f), new Vector2(-568f, -424f), new Vector2(-592f, -452f), new Vector2(-612f, -478f) },
                // South Cây Nêu meadow -> La Cà Quán village lane
                new[] { new Vector2(-424f, -434f), new Vector2(-452f, -424f), new Vector2(-482f, -412f), new Vector2(-518f, -404f), new Vector2(-544f, -402f) }
            };
            for (int lp = 0; lp < countryLanePolylines.Length; lp++)
            {
                Vector2[] poly = countryLanePolylines[lp];
                for (int i = 0; i < poly.Length - 1; i++)
                {
                    PaintRuttedCountrySegment(poly[i], poly[i + 1], rutOffsetM: 1.05f, rutHalfWidthM: 0.62f, checkDry: true);
                }
            }

            // 2. All 5 road splines (secondary pier_access_road <= 6.2m gets rural two-track treatment; highways stay crisp asphalt!)
            if (manifest.roads != null)
            {
                foreach (RoadSplineManifest road in manifest.roads)
                {
                    if (road.knots == null || road.knots.Length < 2) continue;
                    bool isRuralCountryRoad = road.width_m <= 6.2f;
                    float halfCarriage = road.width_m * 0.5f;
                    float outerHalf = halfCarriage + 2.6f;

                    for (int i = 0; i < road.knots.Length - 1; i++)
                    {
                        SplineKnot3D k0 = road.knots[i];
                        SplineKnot3D k1 = road.knots[i + 1];
                        if (k0.on_deck && k1.on_deck) continue;

                        Vector2 a = new Vector2(k0.x, k0.z);
                        Vector2 b = new Vector2(k1.x, k1.z);
                        if (isRuralCountryRoad)
                        {
                            PaintRuttedCountrySegment(a, b, rutOffsetM: 1.24f, rutHalfWidthM: 0.72f, checkDry: false);
                            continue;
                        }

                        Vector2 ab = b - a;
                        float segLenSq = Mathf.Max(1e-4f, ab.sqrMagnitude);

                        float minX = Mathf.Min(a.x, b.x) - outerHalf - 1f;
                        float maxX = Mathf.Max(a.x, b.x) + outerHalf + 1f;
                        float minZ = Mathf.Min(a.y, b.y) - outerHalf - 1f;
                        float maxZ = Mathf.Max(a.y, b.y) + outerHalf + 1f;

                        int x0 = Mathf.Max(0, Mathf.FloorToInt((minX + halfW) / mPerPxX));
                        int x1 = Mathf.Min(res - 1, Mathf.CeilToInt((maxX + halfW) / mPerPxX));
                        int y0 = Mathf.Max(0, Mathf.FloorToInt((minZ + halfD) / mPerPxZ));
                        int y1 = Mathf.Min(res - 1, Mathf.CeilToInt((maxZ + halfD) / mPerPxZ));

                        for (int py = y0; py <= y1; py++)
                        {
                            float wz = -halfD + (py + 0.5f) * mPerPxZ;
                            for (int px = x0; px <= x1; px++)
                            {
                                float wx = -halfW + (px + 0.5f) * mPerPxX;
                                Vector2 p = new Vector2(wx, wz);
                                float t = Mathf.Clamp01(Vector2.Dot(p - a, ab) / segLenSq);
                                Vector2 closest = a + ab * t;
                                float dist = Vector2.Distance(p, closest);
                                if (dist > outerHalf) continue;

                                if (dist <= halfCarriage)
                                {
                                    float station = Mathf.Lerp(k0.station_m, k1.station_m, t);
                                    bool centerDash = road.width_m >= 6.5f && dist < 0.22f && (station % 11.0f) < 5.5f;
                                    BlendPixel(px, py, centerDash ? colCream : colAsphalt, 0.96f);
                                }
                                else
                                {
                                    float sh = 1f - Mathf.SmoothStep(halfCarriage, outerHalf, dist);
                                    BlendPixel(px, py, colShoulder, sh * 0.85f);
                                }
                            }
                        }
                    }
                }
            }

            Texture2D tex = new Texture2D(res, res, TextureFormat.RGBA32, mipChain: true);
            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: true, makeNoLongerReadable: false);
            File.WriteAllBytes(outPngPath, tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
        }

        private static GameObject BuildAndSaveVillagerHumanoidPrefab(Material mat)
        {
            string prefabPath = $"{GeneratedPrefabsDir}/VillagerHumanoid.prefab";
            AssetDatabase.DeleteAsset(prefabPath);

            GameObject root = GhibliHumanoidMeshSynthesizer.CreateHumanoidRoot(
                "VillagerHumanoid",
                mat,
                SaveGeneratedMesh);

            GameObject saved = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
            UnityEngine.Object.DestroyImmediate(root);
            return saved;
        }

        private static GameObject BuildAndSaveFaunaPrefab(string fileName, bool isEgret, Material mat)
        {
            string prefabPath = $"{GeneratedPrefabsDir}/{fileName}";
            AssetDatabase.DeleteAsset(prefabPath);

            GameObject root = new GameObject(Path.GetFileNameWithoutExtension(fileName));
            if (isEgret)
            {
                GhibliMeshBuilder body = new GhibliMeshBuilder();
                Color32 ivoryPlumage = GhibliMeshBuilder.Hex("#f9f8f2");
                Color32 beakGold     = GhibliMeshBuilder.Hex("#e5a529");
                Color32 legSlate     = GhibliMeshBuilder.Hex("#475159");

                // Streamlined teardrop egret body + S-curved slender neck + tapered golden beak + trailing legs
                body.AddCylinderY(new Vector3(0f, 0.42f, -0.34f), 0.68f, 0.05f, 0.14f, 7, ivoryPlumage, Quaternion.Euler(88f, 0f, 0f));
                body.AddCylinderY(new Vector3(0f, 0.42f,  0.34f), 0.24f, 0.14f, 0.04f, 7, ivoryPlumage, Quaternion.Euler(90f, 0f, 0f));
                body.AddTubeAlongPolyline(
                    new[]
                    {
                        new Vector3(0f, 0.48f, 0.26f),
                        new Vector3(0f, 0.66f, 0.34f),
                        new Vector3(0f, 0.80f, 0.30f),
                        new Vector3(0f, 0.88f, 0.40f)
                    },
                    0.052f, 0.036f, 6, ivoryPlumage, ivoryPlumage);
                body.AddCylinderY(new Vector3(0f, 0.87f, 0.43f), 0.28f, 0.032f, 0.006f, 5, beakGold, Quaternion.Euler(94f, 0f, 0f));
                body.AddCylinderY(new Vector3(-0.05f, 0.02f, -0.04f), 0.40f, 0.016f, 0.020f, 4, legSlate);
                body.AddCylinderY(new Vector3( 0.05f, 0.02f, -0.04f), 0.40f, 0.016f, 0.020f, 4, legSlate);

                Mesh bodyMesh = SaveGeneratedMesh(body.ToMesh("EgretBody_Mesh"), "EgretBody_Mesh");
                root.AddComponent<MeshFilter>().sharedMesh = bodyMesh;
                root.AddComponent<MeshRenderer>().sharedMaterial = mat;

                GhibliMeshBuilder wL = new GhibliMeshBuilder();
                wL.AddBox(new Vector3(-0.34f, 0f,  0.02f), new Vector3(0.68f, 0.045f, 0.36f), GhibliMeshBuilder.Hex("#ffffff"));
                wL.AddBox(new Vector3(-0.78f, 0f, -0.04f), new Vector3(0.42f, 0.032f, 0.24f), ivoryPlumage, Quaternion.Euler(0f, 12f, 0f));
                Mesh wLMesh = SaveGeneratedMesh(wL.ToMesh("EgretWingL_Mesh"), "EgretWingL_Mesh");
                GameObject goL = SpawnStaticMeshObject("WingLeft", wLMesh, mat, root.transform, addCollider: false);
                goL.transform.localPosition = new Vector3(-0.11f, 0.46f, 0.02f);

                GhibliMeshBuilder wR = new GhibliMeshBuilder();
                wR.AddBox(new Vector3(0.34f, 0f,  0.02f), new Vector3(0.68f, 0.045f, 0.36f), GhibliMeshBuilder.Hex("#ffffff"));
                wR.AddBox(new Vector3(0.78f, 0f, -0.04f), new Vector3(0.42f, 0.032f, 0.24f), ivoryPlumage, Quaternion.Euler(0f, -12f, 0f));
                Mesh wRMesh = SaveGeneratedMesh(wR.ToMesh("EgretWingR_Mesh"), "EgretWingR_Mesh");
                GameObject goR = SpawnStaticMeshObject("WingRight", wRMesh, mat, root.transform, addCollider: false);
                goR.transform.localPosition = new Vector3(0.11f, 0.46f, 0.02f);
            }
            else
            {
                GhibliMeshBuilder buf = new GhibliMeshBuilder();
                Color32 slateHide = GhibliMeshBuilder.Hex("#4d555e");
                Color32 hideDark  = GhibliMeshBuilder.Hex("#394047");
                Color32 hornBone  = GhibliMeshBuilder.Hex("#d4cbb8");

                // Rounded barrel ribcage, shoulder hump, neck, head/muzzle, swept crescent Trâu Bản Tày horns, 4 tapered legs & tail!
                buf.AddCylinderY(new Vector3(0f, 1.02f, -0.88f), 1.78f, 0.44f, 0.48f, 8, slateHide, Quaternion.Euler(90f, 0f, 0f));
                buf.AddCylinderY(new Vector3(0f, 1.24f,  0.48f), 0.56f, 0.38f, 0.26f, 7, slateHide, Quaternion.Euler(68f, 0f, 0f));
                buf.AddFrustumBox(new Vector3(0f, 0.96f, 1.18f), new Vector2(0.46f, 0.58f), new Vector2(0.36f, 0.48f), 0.44f, hideDark, slateHide, Quaternion.Euler(18f, 0f, 0f));
                // Swept crescent buffalo horns
                buf.AddTubeAlongPolyline(
                    new[] { new Vector3(-0.18f, 1.32f, 1.12f), new Vector3(-0.56f, 1.34f, 1.02f), new Vector3(-0.68f, 1.48f, 0.82f) },
                    0.075f, 0.022f, 6, hornBone, hornBone);
                buf.AddTubeAlongPolyline(
                    new[] { new Vector3( 0.18f, 1.32f, 1.12f), new Vector3( 0.56f, 1.34f, 1.02f), new Vector3( 0.68f, 1.48f, 0.82f) },
                    0.075f, 0.022f, 6, hornBone, hornBone);
                // 4 sturdy tapered legs + hooves + tail
                foreach (float lx in new[] { -0.32f, 0.32f })
                {
                    foreach (float lz in new[] { -0.66f, 0.64f })
                    {
                        buf.AddCylinderY(new Vector3(lx, 0.0f, lz), 0.78f, 0.085f, 0.125f, 6, hideDark);
                    }
                }
                buf.AddTubeAlongPolyline(new[] { new Vector3(0f, 1.12f, -0.92f), new Vector3(0f, 0.58f, -1.08f) }, 0.045f, 0.025f, 5, hideDark, hideDark);

                Mesh bufMesh = SaveGeneratedMesh(buf.ToMesh("WaterBuffalo_Mesh"), "WaterBuffalo_Mesh");
                root.AddComponent<MeshFilter>().sharedMesh = bufMesh;
                root.AddComponent<MeshRenderer>().sharedMaterial = mat;
            }

            GameObject saved = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
            UnityEngine.Object.DestroyImmediate(root);
            return saved;
        }

        private static GameObject SaveMeshPrefab(string fileName, Mesh mesh, Material mat)
        {
            string prefabPath = $"{GeneratedPrefabsDir}/{fileName}";
            AssetDatabase.DeleteAsset(prefabPath);
            GameObject go = new GameObject(Path.GetFileNameWithoutExtension(fileName));
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            GameObject saved = PrefabUtility.SaveAsPrefabAsset(go, prefabPath);
            UnityEngine.Object.DestroyImmediate(go);
            return saved;
        }

        private static Mesh SaveGeneratedMesh(Mesh mesh, string assetName)
        {
            string path = $"{GeneratedMeshesDir}/{assetName}.asset";
            AssetDatabase.DeleteAsset(path);
            AssetDatabase.CreateAsset(mesh, path);
            return mesh;
        }

        private static Material CreateAndSaveMaterial(string assetPath, string shaderName, Action<Material> configure)
        {
            Shader sh = Shader.Find(shaderName);
            if (sh == null)
            {
                throw new InvalidOperationException($"Shader '{shaderName}' not found!");
            }
            Material mat = new Material(sh);
            configure?.Invoke(mat);
            AssetDatabase.DeleteAsset(assetPath);
            AssetDatabase.CreateAsset(mat, assetPath);
            return mat;
        }

        private static GameObject SpawnStaticMeshObject(
            string name,
            Mesh mesh,
            Material mat,
            Transform parent,
            bool addCollider,
            bool castShadows = true)
        {
            GameObject go = new GameObject(name);
            go.transform.SetParent(parent, worldPositionStays: false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            MeshRenderer mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = castShadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
            mr.receiveShadows = true;
            if (addCollider)
            {
                go.AddComponent<MeshCollider>().sharedMesh = mesh;
            }
            return go;
        }

        private static LandmarkAnchorManifest FindLandmark(WorldVectorsManifest manifest, string id)
        {
            if (manifest.landmarks == null) return null;
            for (int i = 0; i < manifest.landmarks.Length; i++)
            {
                if (manifest.landmarks[i].id == id) return manifest.landmarks[i];
            }
            return null;
        }

        private static void AssignTransformArray(SerializedProperty prop, List<Transform> list)
        {
            prop.arraySize = list.Count;
            for (int i = 0; i < list.Count; i++)
            {
                prop.GetArrayElementAtIndex(i).objectReferenceValue = list[i];
            }
        }

        private static void CopyIfExists(string src, string dst)
        {
            if (File.Exists(src)) File.Copy(src, dst, overwrite: true);
        }

        private static void ConfigureDataMapTexture(
            string assetPath,
            bool linearData,
            bool readable,
            TextureImporterCompression compression = TextureImporterCompression.Uncompressed)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = !linearData;
            importer.isReadable = readable;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.textureCompression = compression;
            importer.SaveAndReimport();
        }

        private static Mesh LoadAndBakeImportedGlbMesh(string glbAssetPath, string savedMeshName)
        {
            GameObject rootGo = AssetDatabase.LoadAssetAtPath<GameObject>(glbAssetPath);
            if (rootGo != null)
            {
                MeshFilter[] filters = rootGo.GetComponentsInChildren<MeshFilter>(includeInactive: true);
                if (filters != null && filters.Length > 0)
                {
                    Matrix4x4 rootWorldToLocal = rootGo.transform.worldToLocalMatrix;
                    List<CombineInstance> combines = new List<CombineInstance>(filters.Length);
                    int totalVerts = 0;
                    for (int i = 0; i < filters.Length; i++)
                    {
                        Mesh sub = filters[i].sharedMesh;
                        if (sub == null) continue;
                        totalVerts += sub.vertexCount;
                        combines.Add(new CombineInstance
                        {
                            mesh = sub,
                            transform = rootWorldToLocal * filters[i].transform.localToWorldMatrix
                        });
                    }

                    if (combines.Count > 0)
                    {
                        Mesh baked = new Mesh { name = savedMeshName };
                        if (totalVerts > 65000)
                        {
                            baked.indexFormat = IndexFormat.UInt32;
                        }
                        baked.CombineMeshes(combines.ToArray(), mergeSubMeshes: true, useMatrices: true);
                        baked.RecalculateBounds();
                        return SaveGeneratedMesh(baked, savedMeshName);
                    }
                }
            }

            UnityEngine.Object[] allSubAssets = AssetDatabase.LoadAllAssetsAtPath(glbAssetPath);
            for (int i = 0; i < allSubAssets.Length; i++)
            {
                if (allSubAssets[i] is Mesh directMesh && directMesh.vertexCount > 0)
                {
                    Mesh copy = UnityEngine.Object.Instantiate(directMesh);
                    copy.name = savedMeshName;
                    copy.RecalculateBounds();
                    return SaveGeneratedMesh(copy, savedMeshName);
                }
            }

            Debug.LogWarning($"[FreeGuyRegionImporter] Could not extract Mesh from {glbAssetPath}; runtime fallback will be used.");
            return null;
        }

        private static void ConfigurePaletteAtlasTexture(string assetPath)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = true;
            importer.isReadable = false;
            importer.mipmapEnabled = true;
            importer.alphaIsTransparency = false;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.filterMode = FilterMode.Bilinear;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.SaveAndReimport();
        }

        private static void ConfigureNoiseLutTexture(string assetPath)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = false;
            importer.isReadable = false;
            importer.mipmapEnabled = false;
            importer.wrapMode = TextureWrapMode.Repeat;
            importer.filterMode = FilterMode.Bilinear;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.SaveAndReimport();
        }

        private static void EnsureAssetFolder(string assetFolderPath)
        {
            if (AssetDatabase.IsValidFolder(assetFolderPath)) return;
            string parent = Path.GetDirectoryName(assetFolderPath)!.Replace('\\', '/');
            string leaf = Path.GetFileName(assetFolderPath);
            if (!AssetDatabase.IsValidFolder(parent)) EnsureAssetFolder(parent);
            AssetDatabase.CreateFolder(parent, leaf);
        }
    }
}
