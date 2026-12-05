using System;
using System.Collections.Generic;
using System.IO;
using FreeGuy.Atmosphere;
using FreeGuy.Audio;
using FreeGuy.CameraSystem;
using FreeGuy.Characters;
using FreeGuy.Gameplay;
using FreeGuy.Mechanics;
using FreeGuy.Rendering;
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

        private static string ResolveRegionsDir(string projectRoot)
        {
            string monorepoRegions = Path.GetFullPath(Path.Combine(projectRoot, "..", "..", "packages", "regions"));
            if (Directory.Exists(monorepoRegions))
            {
                return monorepoRegions;
            }
            return Path.GetFullPath(Path.Combine(projectRoot, "..", "regions"));
        }

        public static string ImportRegionBundle(string regionSlug = "na_hang")
        {
            string projectRoot = Directory.GetParent(Application.dataPath)!.FullName;
            string regionsRoot = ResolveRegionsDir(projectRoot);
            string bundleDir = Path.Combine(regionsRoot, regionSlug, "bundle");

            string vectorsPath = Path.Combine(bundleDir, "world_vectors.json");
            string coreRawPath = Path.Combine(bundleDir, "terrain_core.raw");
            string skirtRawPath = Path.Combine(bundleDir, "terrain_skirt.raw");
            if (!File.Exists(vectorsPath) || !File.Exists(coreRawPath))
            {
                throw new FileNotFoundException(
                    $"Compiled GIS bundle missing at '{bundleDir}'. Run 'python -m tools.gis_to_unity.compile_region --spec packages/regions/{regionSlug}/region_spec.yaml' first.");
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

            string jsonText = File.ReadAllText(vectorsPath);
            WorldVectorsManifest manifest = JsonUtility.FromJson<WorldVectorsManifest>(jsonText);
            Vector2[] damCrestXZ = WorldVectorsManifest.ParsePolyline2D(jsonText, "dam_crest_polyline_xz");
            Vector2[] damWaterproofXZ = WorldVectorsManifest.ParsePolyline2D(jsonText, "dam_waterproof_polyline_xz");
            Vector2[] dividingMoleXZ = WorldVectorsManifest.ParsePolyline2D(jsonText, "dividing_mole_polygon_xz");

            File.WriteAllText(Path.Combine(projectRoot, vectorsAssetPath), jsonText);
            CopyIfExists(Path.Combine(bundleDir, "splatmap_0.png"), Path.Combine(projectRoot, splat0AssetPath));
            CopyIfExists(Path.Combine(bundleDir, "splatmap_1.png"), Path.Combine(projectRoot, splat1AssetPath));
            CopyIfExists(Path.Combine(bundleDir, "sentinel2_biome.png"), Path.Combine(projectRoot, biomeAssetPath));
            CopyIfExists(Path.Combine(bundleDir, "bathymetry_flow.png"), Path.Combine(projectRoot, bathyAssetPath));
            CopyIfExists(Path.Combine(bundleDir, "scatter_density.png"), Path.Combine(projectRoot, scatterAssetPath));

            byte[] rawCoreBytes = File.ReadAllBytes(coreRawPath);
            byte[] skirtRawBytes = File.Exists(skirtRawPath) ? File.ReadAllBytes(skirtRawPath) : null;
            WorldHeightSampler rawSampler = new WorldHeightSampler(rawCoreBytes, manifest, damWaterproofXZ);
            byte[] coreRawBytes = BakeExcavatedDamTerrainBathyAndScatter(
                manifest,
                rawCoreBytes,
                damCrestXZ,
                damWaterproofXZ,
                dividingMoleXZ,
                Path.Combine(projectRoot, coreRawAssetPath),
                Path.Combine(projectRoot, bathyAssetPath),
                Path.Combine(projectRoot, scatterAssetPath));
            WorldHeightSampler sampler = new WorldHeightSampler(coreRawBytes, manifest, damWaterproofXZ);

            AssetDatabase.Refresh();
            ConfigureDataMapTexture(splat0AssetPath, linearData: true, readable: false);
            ConfigureDataMapTexture(splat1AssetPath, linearData: true, readable: false);
            ConfigureDataMapTexture(biomeAssetPath,  linearData: false, readable: false);
            ConfigureDataMapTexture(bathyAssetPath,  linearData: true, readable: true);
            ConfigureDataMapTexture(scatterAssetPath, linearData: true, readable: true);

            // 3. Bake 2048x2048 C1 Catmull-Rom Road, Rutted Country Lane, Lane Marking & Courtyard Overlay PNG + 256x256 seamless Noise LUT
            string roadOverlayAssetPath = $"{GeneratedDir}/road_courtyard_overlay.png";
            BakeRoadAndCourtyardOverlayPng(manifest, sampler, Path.Combine(projectRoot, roadOverlayAssetPath));

            string noiseLutAssetPath = $"{GeneratedDir}/noise_lut.png";
            Texture2D noiseLutTmp = GhibliAtmosphereController.BuildSeamlessNoiseLutTexture(keepReadable: true);
            Color32[] noiseLutPixels = noiseLutTmp.GetPixels32();
            int noiseLutRes = noiseLutTmp.width;
            File.WriteAllBytes(Path.Combine(projectRoot, noiseLutAssetPath), noiseLutTmp.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(noiseLutTmp);

            string skyCathedralLutAssetPath = $"{GeneratedDir}/sky_cathedral_lut.png";
            Texture2D skyLutTmp = GhibliAtmosphereController.BuildSkyCathedralLutTexture(keepReadable: true);
            File.WriteAllBytes(Path.Combine(projectRoot, skyCathedralLutAssetPath), skyLutTmp.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(skyLutTmp);

            string voronoiLutAssetPath = $"{GeneratedDir}/voronoi_lut.png";
            Texture2D vorLutTmp = GhibliAtmosphereController.BuildSeamlessVoronoiLutTexture(keepReadable: true);
            Color32[] voronoiLutPixels = vorLutTmp.GetPixels32();
            int voronoiLutRes = vorLutTmp.width;
            File.WriteAllBytes(Path.Combine(projectRoot, voronoiLutAssetPath), vorLutTmp.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(vorLutTmp);

            // 3b. Pre-bake smooth bathymetry, water derivative/static/pebble LUTs, and 2048x2048 static valley terrain albedo
            string bathySmoothAssetPath = $"{GeneratedDir}/bathymetry_flow_smooth.png";
            FreeGuyTerrainAndWaterBaker.BakePreBlurredBathymetry(
                Path.Combine(projectRoot, bathyAssetPath),
                Path.Combine(projectRoot, bathySmoothAssetPath));

            string waterNormalGradAssetPath = $"{GeneratedDir}/water_normal_grad_lut.png";
            string waterStaticMasksAssetPath = $"{GeneratedDir}/water_static_masks.png";
            string submergedPebbleAssetPath = $"{GeneratedDir}/submerged_pebble_bed_albedo.png";
            FreeGuyTerrainAndWaterBaker.BakeWaterLuts(
                noiseLutPixels,
                noiseLutRes,
                voronoiLutPixels,
                voronoiLutRes,
                manifest,
                sampler,
                Path.Combine(projectRoot, waterNormalGradAssetPath),
                Path.Combine(projectRoot, waterStaticMasksAssetPath),
                Path.Combine(projectRoot, submergedPebbleAssetPath));

            string bakedTerrainAlbedoAssetPath = $"{GeneratedDir}/core_terrain_baked_albedo.png";
            string bakedTerrainMasksAssetPath = $"{GeneratedDir}/core_terrain_baked_masks.png";
            FreeGuyTerrainAndWaterBaker.BakeCoreTerrainAlbedoAndMasks(
                manifest,
                sampler,
                Path.Combine(projectRoot, splat0AssetPath),
                Path.Combine(projectRoot, splat1AssetPath),
                Path.Combine(projectRoot, biomeAssetPath),
                Path.Combine(projectRoot, roadOverlayAssetPath),
                Path.Combine(projectRoot, bathyAssetPath),
                noiseLutPixels,
                noiseLutRes,
                voronoiLutPixels,
                voronoiLutRes,
                Path.Combine(projectRoot, bakedTerrainAlbedoAssetPath),
                Path.Combine(projectRoot, bakedTerrainMasksAssetPath));

            AssetDatabase.Refresh();
            ConfigureDataMapTexture(
                roadOverlayAssetPath,
                linearData: false,
                readable: false,
                TextureImporterCompression.CompressedHQ,
                maxTextureSize: 2048,
                anisoLevel: 8);
            ConfigureNoiseLutTexture(noiseLutAssetPath);
            ConfigureNoMipLutTexture(voronoiLutAssetPath, TextureWrapMode.Repeat, TextureImporterCompression.Uncompressed, maxTextureSize: 512);
            ConfigureSkyCathedralLutTexture(skyCathedralLutAssetPath);
            ConfigureNoMipLutTexture(bathySmoothAssetPath, TextureWrapMode.Clamp, TextureImporterCompression.Uncompressed, maxTextureSize: 512);
            ConfigureNoMipLutTexture(waterNormalGradAssetPath, TextureWrapMode.Repeat, TextureImporterCompression.Uncompressed, maxTextureSize: 256);
            ConfigureNoMipLutTexture(waterStaticMasksAssetPath, TextureWrapMode.Clamp, TextureImporterCompression.Compressed, maxTextureSize: 512);
            ConfigureRepeatAlbedoTexture(submergedPebbleAssetPath, maxTextureSize: 512);
            ConfigureDataMapTexture(
                bakedTerrainAlbedoAssetPath,
                linearData: false,
                readable: false,
                TextureImporterCompression.CompressedHQ,
                maxTextureSize: 2048,
                anisoLevel: 8);
            ConfigureNoMipLutTexture(bakedTerrainMasksAssetPath, TextureWrapMode.Clamp, TextureImporterCompression.Compressed, maxTextureSize: 512);

            EnsureAssetFolder("Assets/_FreeGuy/Resources");
            string detailPlacementsAssetPath = "Assets/_FreeGuy/Resources/ghibli_detail_placements.json";
            string fieldsSpecAssetPath = "Assets/_FreeGuy/Resources/nahang_fields_spec.json";
            string vividPondsAssetPath = "Assets/_FreeGuy/Resources/ghibli_vivid_ponds.json";
            string villagersCornerAssetPath = "Assets/_FreeGuy/Resources/ghibli_villagers_every_corner.json";
            if (!File.Exists(Path.Combine(projectRoot, detailPlacementsAssetPath)))
            {
                CopyIfExists(Path.Combine(regionsRoot, "na_hang", "ghibli_detail_placements.json"), Path.Combine(projectRoot, detailPlacementsAssetPath));
            }
            if (!File.Exists(Path.Combine(projectRoot, fieldsSpecAssetPath)))
            {
                CopyIfExists(Path.Combine(regionsRoot, "na_hang", "nahang_fields_spec.json"), Path.Combine(projectRoot, fieldsSpecAssetPath));
            }
            if (!File.Exists(Path.Combine(projectRoot, vividPondsAssetPath)))
            {
                CopyIfExists(Path.Combine(regionsRoot, "na_hang", "ghibli_vivid_ponds.json"), Path.Combine(projectRoot, vividPondsAssetPath));
            }
            if (!File.Exists(Path.Combine(projectRoot, villagersCornerAssetPath)))
            {
                CopyIfExists(Path.Combine(regionsRoot, "na_hang", "ghibli_villagers_every_corner.json"), Path.Combine(projectRoot, villagersCornerAssetPath));
            }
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
                    m.SetTexture("_BathymetryFlow", AssetDatabase.LoadAssetAtPath<Texture2D>(bathyAssetPath));
                    m.SetTexture("_BakedTerrainAlbedo", AssetDatabase.LoadAssetAtPath<Texture2D>(bakedTerrainAlbedoAssetPath));
                    m.SetTexture("_BakedTerrainMasks", AssetDatabase.LoadAssetAtPath<Texture2D>(bakedTerrainMasksAssetPath));
                    m.EnableKeyword("_GHIBLI_BAKED_TERRAIN");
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
                    m.SetTexture("_BathymetryFlow", AssetDatabase.LoadAssetAtPath<Texture2D>(bathyAssetPath));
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
                    m.SetFloat("_ScrollSpeed", 3.8f);
                    m.SetFloat("_IsMistPuff", 0.0f);
                });

            Material spillwayMistMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliSpillwayMist.mat",
                "FreeGuy/GhibliSpillwayFoam",
                m =>
                {
                    m.SetFloat("_ScrollSpeed", 1.2f);
                    m.SetFloat("_IsMistPuff", 1.0f);
                    m.SetFloat("_SunRainbowHint", 0.46f);
                    m.SetFloat("_MistOpacity", 0.58f);
                });

            Material craftSteamMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_GhibliCraftSteam.mat",
                "FreeGuy/GhibliSpillwayFoam",
                m =>
                {
                    m.SetFloat("_ScrollSpeed", 0.85f);
                    m.SetFloat("_IsMistPuff", 1.0f);
                    m.SetFloat("_SunRainbowHint", 0.0f);
                    m.SetFloat("_MistOpacity", 0.65f);
                });

            Material foliageBroadleafMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_FoliageBroadleaf.mat",
                "FreeGuy/GhibliFoliageInstanced",
                m =>
                {
                    m.enableInstancing = true;
                    m.SetFloat("_SwayAmplitude", 0.34f);
                    m.SetFloat("_CullMode", 2.0f);
                    InstancedBiomeRenderer.SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_TREE");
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
                    InstancedBiomeRenderer.SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_TREE");
                });

            Material foliageBambooMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_FoliageBamboo.mat",
                "FreeGuy/GhibliFoliageInstanced",
                m =>
                {
                    m.enableInstancing = true;
                    m.SetFloat("_SwayAmplitude", 0.44f);
                    m.SetFloat("_CullMode", 2.0f);
                    InstancedBiomeRenderer.SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_TREE");
                });

            Material karstBoulderMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_KarstBoulder.mat",
                "FreeGuy/GhibliFoliageInstanced",
                m =>
                {
                    m.enableInstancing = true;
                    m.SetFloat("_SwayAmplitude", 0.0f);
                    m.SetFloat("_CullMode", 2.0f);
                    InstancedBiomeRenderer.SetFoliageRoleKeyword(m, "_GHIBLI_FOLIAGE_TREE");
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
                m =>
                {
                    SharedGhibliDetailDirector.ConfigureSharedGlbMaterial(m, paletteAtlasTex, doubleSided: false);
                    m.enableInstancing = false;
                });

            // Dedicated character & fauna GLB material: sets _CraftMatIdOverride = 0.90 so architectural
            // masonry/wood/bamboo micro-detail NEVER runs on villagers or M3 fauna, and enables warm sunlit rim!
            Material sharedGlbCharacterFaunaMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_SharedGlbCharacterFauna.mat",
                "FreeGuy/GhibliGouacheLit",
                m =>
                {
                    SharedGhibliDetailDirector.ConfigureSharedGlbMaterial(m, paletteAtlasTex, doubleSided: false);
                    m.enableInstancing = false;
                    m.SetFloat("_CraftMatIdOverride", 0.90f);
                });

            Material sharedGlbInstancedMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_SharedGlbGouacheInstanced.mat",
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

            string paddyBathyAssetPath = $"{GeneratedDir}/paddy_constant_bathy.png";
            {
                Texture2D paddyBathyTmp = new Texture2D(4, 4, TextureFormat.RGBA32, mipChain: false, linear: true);
                Color32 cPaddyBathy = new Color32(38, 38, 128, 128);
                Color32[] paddyPixels = new Color32[16];
                for (int p = 0; p < 16; p++) paddyPixels[p] = cPaddyBathy;
                paddyBathyTmp.SetPixels32(paddyPixels);
                paddyBathyTmp.Apply(updateMipmaps: false, makeNoLongerReadable: false);
                File.WriteAllBytes(Path.Combine(projectRoot, paddyBathyAssetPath), paddyBathyTmp.EncodeToPNG());
                UnityEngine.Object.DestroyImmediate(paddyBathyTmp);
                AssetDatabase.Refresh();
                ConfigureDataMapTexture(paddyBathyAssetPath, linearData: true, readable: false);
            }
            Texture2D paddyBathyAssetTex = AssetDatabase.LoadAssetAtPath<Texture2D>(paddyBathyAssetPath);

            Material sharedPaddyWaterMat = CreateAndSaveMaterial(
                $"{GeneratedDir}/Mat_SharedPaddyWater.mat",
                "FreeGuy/GhibliWaterBeerLambert",
                m =>
                {
                    m.renderQueue = (int)RenderQueue.Transparent - 6;
                    m.SetTexture("_BathymetryFlow", paddyBathyAssetTex);
                    m.SetColor("_ShallowColor", new Color(0.337f, 0.722f, 0.620f, 0.86f));
                    m.SetColor("_MidColor", new Color(0.208f, 0.518f, 0.471f, 0.90f));
                    m.SetColor("_DeepColor", new Color(0.110f, 0.333f, 0.337f, 0.92f));
                    m.SetFloat("_IsReservoir", 1.0f);
                    m.SetVector("_WorldBounds", new Vector4(
                        manifest.meta.world_width_m,
                        manifest.meta.world_depth_m,
                        -manifest.meta.world_width_m * 0.5f,
                        -manifest.meta.world_depth_m * 0.5f));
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
            camData.antialiasing = AntialiasingMode.FastApproximateAntialiasing;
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

            Volume globalPostVolume = CreateGlobalGhibliPostProcessVolume();

            // 6. Welded 4x4 Core Terrain Meshes (full 513x513 matching WorldHeightSampler 1:1) + Seamless Horizon Mountain Skirt
            GameObject terrainRoot = new GameObject("TerrainAndHorizonSkirt");
            BuildCoreTerrainMeshTiles(sampler, coreTerrainMat, terrainRoot.transform);
            if (skirtRawBytes != null && skirtRawBytes.Length >= manifest.meta.skirt_heightmap_res * manifest.meta.skirt_heightmap_res * 2)
            {
                Mesh skirtMesh = SaveGeneratedMesh(
                    BuildSeamlessSkirtMesh(manifest, skirtRawBytes, sampler),
                    "NaHangHorizonSkirt_Mesh");
                GameObject skirtGo = SpawnStaticMeshObject("NaHangHorizonMountainSkirt", skirtMesh, skirtTerrainMat, terrainRoot.transform, addCollider: false, castShadows: false);
                // Distant 5km horizon mountain skirt must NOT expand the Umbra static occlusion grid!
                GameObjectUtility.SetStaticEditorFlags(skirtGo, StaticEditorFlags.BatchingStatic | StaticEditorFlags.OccludeeStatic);
            }

            // 7. Physically Bounded Reservoir (92.0m) & Tailrace/Sông Gâm (42.0m) Water Meshes
            //    Split into Geometry+10 DeepOpaque core (Early-Z rejects ~35% terrain) + Transparent-10 shallow margins!
            Texture2D bathyTex = AssetDatabase.LoadAssetAtPath<Texture2D>(bathyAssetPath);
            Texture2D bathySmoothTex = AssetDatabase.LoadAssetAtPath<Texture2D>(bathySmoothAssetPath);
            Texture2D waterNormalGradTex = AssetDatabase.LoadAssetAtPath<Texture2D>(waterNormalGradAssetPath);
            Texture2D waterStaticMasksTex = AssetDatabase.LoadAssetAtPath<Texture2D>(waterStaticMasksAssetPath);
            Texture2D submergedPebbleTex = AssetDatabase.LoadAssetAtPath<Texture2D>(submergedPebbleAssetPath);
            GameObject hydrologyRoot = new GameObject("HydrologyAndSpillway");
            BuildBoundedWaterSurface(
                "ReservoirWater_92m", manifest, bathyTex, bathySmoothTex, waterNormalGradTex, waterStaticMasksTex, submergedPebbleTex,
                manifest.hydraulics.reservoir_water_y, isReservoir: true, hydrologyRoot.transform, damWaterproofXZ);
            BuildBoundedWaterSurface(
                "TailraceRiverWater_42m", manifest, bathyTex, bathySmoothTex, waterNormalGradTex, waterStaticMasksTex, submergedPebbleTex,
                manifest.hydraulics.tailrace_water_y, isReservoir: false, hydrologyRoot.transform, damWaterproofXZ);

            // 8. Sculpted Wave-5 Hydroelectric Dam Masterpiece & Vernacular Landmarks
            GameObject landmarksRoot = new GameObject("Landmarks_21");
            Mesh intakeHeadwallMesh = SaveGeneratedMesh(
                DamMasterpieceSynthesizer.BuildGravityIntakeHeadwallAndGantryMesh(manifest, damCrestXZ, rawSampler),
                "DamGravityIntakeHeadwall_Mesh");
            SpawnStaticMeshObject("Dam_Gravity_Intake_Headwall_And_Gantry", intakeHeadwallMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);

            Mesh cfrdDamMesh = SaveGeneratedMesh(
                DamMasterpieceSynthesizer.BuildMasterCfrdEmbankmentMesh(manifest, damCrestXZ, rawSampler),
                "MasterQuarryGraniteCFRDDam_Mesh");
            SpawnStaticMeshObject("CFRD_Dam_Embankment", cfrdDamMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);

            DamMasterpieceSynthesizer.BuildMasterSpillwayAndSkiJumpMeshes(
                manifest.spillway,
                manifest.hydraulics,
                out Mesh spillwayConcMesh,
                out Mesh spillwayChuteFoamMesh,
                out Mesh skiJumpJetMesh);
            SaveGeneratedMesh(spillwayConcMesh, "NWSpillwayHeadworks_Mesh");
            SaveGeneratedMesh(spillwayChuteFoamMesh, "SpillwayWhitewater_Mesh");
            SaveGeneratedMesh(skiJumpJetMesh, "SpillwaySkiJumpJet_Mesh");
            SpawnStaticMeshObject("NW_Spillway_Headworks_And_Chute", spillwayConcMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            SpawnStaticMeshObject("Spillway_Aerated_Whitewater_Jet", spillwayChuteFoamMesh, spillwayFoamMat, hydrologyRoot.transform, addCollider: false, castShadows: false);
            SpawnStaticMeshObject("Spillway_Parabolic_SkiJump_Jet", skiJumpJetMesh, spillwayFoamMat, hydrologyRoot.transform, addCollider: false, castShadows: false);

            // 4 Articulated Oxide-Red RadialGate_0..3 extracted from M2 spillway_headworks_4bay.glb and aligned 1:1 to Master Spillway bays
            List<Transform> tainterGatePivots = new List<Transform>(4);
            var gatePlacements = HydroAndCivilDetailSynthesizer.GetSpillwayTainterGatePlacements(manifest.spillway, manifest.hydraulics);
            GameObject spillwayHeadworksGlb = InstantiateImportedGlbPrefab(
                "Assets/_FreeGuy/Art/Models/spillway_headworks_4bay.glb",
                landmarksRoot.transform,
                sharedGlbGouacheMat,
                "M2_SpillwayHeadworks_Temp");
            if (spillwayHeadworksGlb != null)
            {
                for (int g = 0; g < 4; g++)
                {
                    Transform gatePivot = SharedGlbRigBinder.FindDeepChild(spillwayHeadworksGlb.transform, $"RadialGate_{g}");
                    if (gatePivot != null)
                    {
                        gatePivot.SetParent(landmarksRoot.transform, worldPositionStays: false);
                        gatePivot.name = $"SpillwayTainterGate_{g}";
                        if (g < gatePlacements.Length)
                        {
                            gatePivot.SetPositionAndRotation(gatePlacements[g].trunnionWorldPos, gatePlacements[g].trunnionWorldRot);
                            gatePivot.localScale = new Vector3(gatePlacements[g].clearBayWidthM / 14.7f, 1.0f, 1.0f);
                        }
                        tainterGatePivots.Add(gatePivot);
                    }
                }
                UnityEngine.Object.DestroyImmediate(spillwayHeadworksGlb);
            }

            Mesh nwBenchesAndMoleMesh = SaveGeneratedMesh(
                DamMasterpieceSynthesizer.BuildNwExcavationBenchesAndDividingMoleMesh(manifest, dividingMoleXZ, rawSampler),
                "NwExcavationBenchesAndDividingMole_Mesh");
            SpawnStaticMeshObject("NW_Excavation_Benches_And_Dividing_Mole", nwBenchesAndMoleMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);

            LandmarkAnchorManifest phLm = FindLandmark(manifest, "powerhouse");
            LandmarkAnchorManifest subLm = FindLandmark(manifest, "substation_220kv");
            PowerhouseCutawayRig phCutawayRig = null;
            Vector3[] phTakeoffSockets = null;
            if (phLm != null)
            {
                GameObject phGlb = InstantiateImportedGlbPrefab(
                    "Assets/_FreeGuy/Art/Models/evn_powerhouse_342mw.glb",
                    landmarksRoot.transform,
                    sharedGlbGouacheMat,
                    "M2_EVNPowerhouse");
                phCutawayRig = TayWatermillForgeSynthesizer.BuildPowerhouseCutawayRig(
                    phLm.Position,
                    phLm.Rotation,
                    sharedGlbGouacheMat,
                    landmarksRoot.transform,
                    existingGlbInstance: phGlb,
                    meshAssetSaver: SaveGeneratedMesh);

                if (phCutawayRig != null)
                {
                    HydroAndCivilDetailSynthesizer.AttachPowerhouseCutawayExteriorOverlays(
                        phCutawayRig.CutawayRoofHatch,
                        phCutawayRig.CutawayLowerFrontShutter,
                        gouacheArchMat,
                        SaveGeneratedMesh);
                    RebindTransientVertexColorMaterials(phCutawayRig.RootObject, gouacheArchMat);
                    DisableInteriorSmallPartShadows(phCutawayRig.RootObject);
                }

                Mesh phExtTailraceMesh = SaveGeneratedMesh(
                    HydroAndCivilDetailSynthesizer.BuildPowerhouseExteriorAndTailraceMesh(
                        phLm,
                        manifest.hydraulics.tailrace_water_y,
                        dividingMoleXZ,
                        sampler),
                    "EVNPowerhouseExteriorAndTailrace_Mesh");
                SpawnStaticMeshObject(
                    "EVN_Powerhouse_Exterior_And_Tailrace_Portals",
                    phExtTailraceMesh,
                    gouacheArchMat,
                    landmarksRoot.transform,
                    addCollider: true);

                if (phCutawayRig != null && phCutawayRig.RootObject != null)
                {
                    phTakeoffSockets = new Vector3[9];
                    int resolvedCount = 0;
                    for (int u = 1; u <= 3; u++)
                    {
                        for (int p = 0; p < 3; p++)
                        {
                            Transform sockTr = SharedGlbRigBinder.FindDeepChild(phCutawayRig.RootObject.transform, $"TakeoffSocket_U{u}_P{p}");
                            if (sockTr != null)
                            {
                                phTakeoffSockets[(u - 1) * 3 + p] = sockTr.position;
                                resolvedCount++;
                            }
                        }
                    }
                    if (resolvedCount < 9) phTakeoffSockets = null;
                }

                Mesh phGridMesh = SaveGeneratedMesh(
                    NaHangLandmarkSynthesizer.BuildPowerhouseAndGridMesh(phLm, subLm, sampler, phTakeoffSockets),
                    "PowerhouseAnd220kVGrid_Mesh");
                SpawnStaticMeshObject("EVN_220kV_Substation_And_Grid", phGridMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            }
            if (subLm != null || phLm != null)
            {
                Mesh switchyardMicroMesh = SaveGeneratedMesh(
                    HydroAndCivilDetailSynthesizer.BuildSwitchyardMicroDetailsMesh(subLm, phLm, sampler),
                    "SwitchyardMicroDetails_Mesh");
                SpawnStaticMeshObject("Switchyard_220kV_MicroDetails", switchyardMicroMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false, castShadows: false);
            }

            // Riverside Tày Watermill Sawmill & Cam-Drop Trip-Hammer Forge Compound (.glb + [C] Cutaway + Tier-3 particle pools)
            GameObject millGlb = InstantiateImportedGlbPrefab(
                "Assets/_FreeGuy/Art/Models/tay_watermill_forge.glb",
                landmarksRoot.transform,
                sharedGlbGouacheMat,
                "M2_TayWatermillForge");
            TayWatermillForgeRig millRig = TayWatermillForgeSynthesizer.BuildWatermillForgeCompound(
                sharedGlbGouacheMat,
                landmarksRoot.transform,
                TayWatermillForgeSynthesizer.DefaultMillWorldPosition,
                TayWatermillForgeSynthesizer.DefaultMillWorldRotation,
                SaveGeneratedMesh,
                existingGlbInstance: millGlb);
            if (millRig != null)
            {
                RebindTransientVertexColorMaterials(millRig.RootObject, gouacheArchMat);
                DisableInteriorSmallPartShadows(millRig.RootObject);
            }

            LandmarkAnchorManifest bridgeLm = FindLandmark(manifest, "gam_river_bridge");
            if (bridgeLm != null)
            {
                Mesh bridgeMesh = SaveGeneratedMesh(
                    NaHangLandmarkSynthesizer.BuildGamRiverBridgeMesh(manifest.roads, bridgeLm, manifest.hydraulics.tailrace_water_y),
                    "GamRiverBridge_Mesh");
                SpawnStaticMeshObject("Gam_River_Highway_Bridge", bridgeMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);

                Mesh bridgeAccentsMesh = SaveGeneratedMesh(
                    HydroAndCivilDetailSynthesizer.BuildBridgeApproachRampsAndAccentsMesh(
                        manifest.roads,
                        bridgeLm,
                        manifest.hydraulics.tailrace_water_y,
                        sampler),
                    "GamBridgeApproachAndAccents_Mesh");
                SpawnStaticMeshObject("Gam_River_Bridge_Approach_Ramps_And_Stairs", bridgeAccentsMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            }

            // Vernacular Tày Stilt Homesteads, Riverside Café, Glamping & True 8-Column Octagonal Scenic Overlook Pavilions
            // Split into per-cluster colliderless meshes so URP frustum-culls distant villages instead of shading 298K tris globally!
            GameObject vernacularRoot = new GameObject("Tay_Vernacular_Villages_And_Riverside_Cafe");
            vernacularRoot.transform.SetParent(landmarksRoot.transform, worldPositionStays: false);
            int stiltIdx = 0;
            if (manifest.landmarks != null)
            {
                foreach (LandmarkAnchorManifest lm in manifest.landmarks)
                {
                    if (lm.category == "vernacular_homestead" || lm.id.StartsWith("tay_homestead"))
                    {
                        bool isFoothillCraftCluster = lm.id == "tay_homestead_west_1" || lm.id == "tay_homestead_west_2";
                        bool useClayTileRoof = isFoothillCraftCluster || (stiltIdx % 2 == 1);
                        GhibliMeshBuilder clusterBatch = new GhibliMeshBuilder();
                        NaHangLandmarkSynthesizer.AppendTayStiltHomestead(clusterBatch, lm.Position, lm.Rotation, clayTileRoof: useClayTileRoof);

                        // Add a companion secondary barn/pavilion nearby for outer homesteads (west_1/west_2 already have the 4-pavilion Craft Courtyard!)
                        if (!isFoothillCraftCluster)
                        {
                            Vector3 barnPos = lm.Position + lm.Rotation * new Vector3(13.5f, 0f, -4.5f);
                            barnPos.y = sampler.SampleTerrainHeight(barnPos.x, barnPos.z);
                            if (barnPos.y > sampler.SampleWaterSurfaceY(barnPos.x, barnPos.z) + 1.2f)
                            {
                                NaHangLandmarkSynthesizer.AppendTayStiltHomestead(
                                    clusterBatch,
                                    barnPos,
                                    lm.Rotation * Quaternion.Euler(0f, 24f, 0f),
                                    clayTileRoof: false);
                            }
                        }
                        string clusterMeshName = $"Vernacular_{lm.id}_Mesh";
                        Mesh clusterMesh = SaveGeneratedMesh(clusterBatch.ToMesh(clusterMeshName), clusterMeshName);
                        SpawnStaticMeshObject($"TayHomestead_{lm.id}", clusterMesh, gouacheArchMat, vernacularRoot.transform, addCollider: false);
                        stiltIdx++;
                    }
                    else if (lm.id == "se_dam_viewpoint" || lm.id == "forested_eastern_island")
                    {
                        GhibliMeshBuilder ovBatch = new GhibliMeshBuilder();
                        float octScale = lm.id == "forested_eastern_island" ? 0.80f : 1.0f;
                        HydroAndCivilDetailSynthesizer.AppendOctagonalOverlookPavilion(
                            ovBatch,
                            lm.Position,
                            lm.Rotation,
                            scale: octScale);
                        string ovMeshName = $"Vernacular_{lm.id}_Mesh";
                        Mesh ovMesh = SaveGeneratedMesh(ovBatch.ToMesh(ovMeshName), ovMeshName);
                        SpawnStaticMeshObject($"OverlookPavilion_{lm.id}", ovMesh, gouacheArchMat, vernacularRoot.transform, addCollider: false);
                    }
                }
            }
            LandmarkAnchorManifest cafeLm = FindLandmark(manifest, "la_ca_quan_cafe");
            if (cafeLm != null)
            {
                GhibliMeshBuilder cafeBatch = new GhibliMeshBuilder();
                NaHangLandmarkSynthesizer.AppendRiversideCafeAndCamping(cafeBatch, cafeLm, null);
                Mesh cafeMesh = SaveGeneratedMesh(cafeBatch.ToMesh("Vernacular_RiversideCafe_Mesh"), "Vernacular_RiversideCafe_Mesh");
                SpawnStaticMeshObject("RiversideCafe_LaCaQuan", cafeMesh, gouacheArchMat, vernacularRoot.transform, addCollider: false);
            }
            LandmarkAnchorManifest campLm = FindLandmark(manifest, "na_hang_camping");
            if (campLm != null)
            {
                GhibliMeshBuilder campBatch = new GhibliMeshBuilder();
                NaHangLandmarkSynthesizer.AppendRiversideCafeAndCamping(campBatch, null, campLm);
                Mesh campMesh = SaveGeneratedMesh(campBatch.ToMesh("Vernacular_NaHangCamping_Mesh"), "Vernacular_NaHangCamping_Mesh");
                SpawnStaticMeshObject("NaHangCamping_Glamping", campMesh, gouacheArchMat, vernacularRoot.transform, addCollider: false);
            }

            // M2 Rượu Men Lá Distillery .glb instantiated cleanly at foothill terrace + live SteamEmitterSocket anchoring
            GameObject distilleryGlb = InstantiateImportedGlbPrefab(
                "Assets/_FreeGuy/Art/Models/ruou_men_la_distillery.glb",
                vernacularRoot.transform,
                sharedGlbGouacheMat,
                "M2_RuouMenLaDistillery");
            Transform[] distSteamSockets = null;
            if (distilleryGlb != null)
            {
                distilleryGlb.transform.SetPositionAndRotation(
                    new Vector3(-586.5f, 66.20f, -264.5f),
                    Quaternion.Euler(0f, -138f, 0f));
                distSteamSockets = new[]
                {
                    SharedGlbRigBinder.FindDeepChild(distilleryGlb.transform, "SteamEmitterSocket_0"),
                    SharedGlbRigBinder.FindDeepChild(distilleryGlb.transform, "SteamEmitterSocket_1")
                };
            }

            // Rising Gouache Steam Wisps over Rượu Men Lá Copper Stills & Shan Tuyết Tea-Roasting Wok (layered twin wisps!)
            Mesh craftSteamMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildCraftSteamWispClusterMesh(), "CraftSteamWispCluster_Mesh");
            GameObject steamRoot = new GameObject("CraftCourtyardSteamWisps");
            steamRoot.transform.SetParent(landmarksRoot.transform, worldPositionStays: false);
            var steamPlacements = NaHangLandmarkSynthesizer.GetCraftSteamWispPlacements(66.20f);
            for (int sw = 0; sw < steamPlacements.Length; sw++)
            {
                Vector3 emitPos = steamPlacements[sw].worldPos;
                if (distSteamSockets != null)
                {
                    if (steamPlacements[sw].id == "ruou_men_la_still_steam_0" && distSteamSockets[0] != null)
                    {
                        emitPos = distSteamSockets[0].position;
                    }
                    else if (steamPlacements[sw].id == "ruou_men_la_still_steam_1" && distSteamSockets[1] != null)
                    {
                        emitPos = distSteamSockets[1].position;
                    }
                }
                GameObject sGo = SpawnStaticMeshObject(steamPlacements[sw].id, craftSteamMesh, craftSteamMat, steamRoot.transform, addCollider: false, castShadows: false);
                sGo.transform.SetPositionAndRotation(emitPos, steamPlacements[sw].rotation);
                sGo.transform.localScale = steamPlacements[sw].scale * 1.48f;

                GameObject sUpperGo = SpawnStaticMeshObject($"{steamPlacements[sw].id}_upper", craftSteamMesh, craftSteamMat, steamRoot.transform, addCollider: false, castShadows: false);
                sUpperGo.transform.SetPositionAndRotation(
                    emitPos + new Vector3(0.08f, 0.72f, -0.06f),
                    steamPlacements[sw].rotation * Quaternion.Euler(0f, 118f, 0f));
                sUpperGo.transform.localScale = Vector3.Scale(steamPlacements[sw].scale, new Vector3(1.85f, 1.55f, 1.85f));
            }

            // Floating Aquaculture Villages, Dedicated Hào Nam Tourist Pier, Dedicated Điểm Câu Cá Angling Jetties & Wake-Free Watercraft
            List<Transform> floatingTransforms = new List<Transform>();
            float reservoirY = manifest.hydraulics.reservoir_water_y;
            Mesh floatingMeshA = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildFloatingVillageMesh(includeSecondWing: true), "FloatingVillageA_Mesh");
            Mesh floatingMeshB = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildFloatingVillageMesh(includeSecondWing: false), "FloatingVillageB_Mesh");
            Mesh haoNamPierMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildHaoNamTouristPierMesh(), "HaoNamTouristPier_Mesh");
            Mesh diemCauCaMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildDiemCauCaAnglingJettyMesh(), "DiemCauCaAnglingJetty_Mesh");
            Mesh coveAnglingMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildDiemCauCaAnglingJettyMesh(shoreRiseM: 2.50f), "HaoNamCoveAnglingJetty_Mesh");
            Mesh cruiserMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildTourCruiserBoatMesh(includeWake: false), "NaHangTourCruiser_Mesh");
            Mesh sampanMesh = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildWoodenSampanBoatMesh(includeWake: false), "WoodenSampanBoat_Mesh");

            foreach (string floatId in new[] { "lang_chai_floating_village", "be_ca_fish_cages" })
            {
                LandmarkAnchorManifest flm = FindLandmark(manifest, floatId);
                if (flm == null) continue;
                Mesh compoundMesh = floatId == "be_ca_fish_cages" ? floatingMeshB : floatingMeshA;
                Vector3 waterAnchor = new Vector3(flm.x, reservoirY, flm.z);
                if (floatId == "lang_chai_floating_village")
                {
                    // Legacy dry-hill escape offset only needed if manifest anchor is on dry land (> reservoirY - 2m)
                    if (sampler.SampleTerrainHeight(flm.x, flm.z) > reservoirY - 2.0f)
                    {
                        waterAnchor += new Vector3(-16.0f, 0f, 26.0f);
                    }
                }
                else
                {
                    waterAnchor += new Vector3(4.0f, 0f, -14.0f);
                }
                GameObject fGo = SpawnStaticMeshObject(floatId, compoundMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
                fGo.transform.SetPositionAndRotation(waterAnchor, flm.Rotation);
                floatingTransforms.Add(fGo.transform);

                if (floatId == "lang_chai_floating_village")
                {
                    GameObject lcSampan = SpawnStaticMeshObject($"{floatId}_Sampan", sampanMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
                    lcSampan.transform.SetPositionAndRotation(
                        waterAnchor + flm.Rotation * new Vector3(11.8f, 0f, -4.6f),
                        flm.Rotation * Quaternion.Euler(0f, -24f, 0f));
                    floatingTransforms.Add(lcSampan.transform);
                }
            }

            // Dedicated Hào Nam Tourist Pier (-6m concrete slipway, stone wing-walls, ticket kiosk, gangplank & pontoon)
            var haoNamPlacement = NaHangLandmarkSynthesizer.GetHaoNamTouristPierPlacement(reservoirY);
            GameObject haoNamGo = SpawnStaticMeshObject("hao_nam_pier", haoNamPierMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            haoNamGo.transform.SetPositionAndRotation(haoNamPlacement.worldPos, haoNamPlacement.rotation);

            GameObject mooredCruiserGo = SpawnStaticMeshObject("hao_nam_pier_Cruiser", cruiserMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
            mooredCruiserGo.transform.SetPositionAndRotation(haoNamPlacement.mooredCruiserPos, haoNamPlacement.mooredCruiserRot);
            floatingTransforms.Add(mooredCruiserGo.transform);

            GameObject mooredSampanGo = SpawnStaticMeshObject("hao_nam_pier_Sampan", sampanMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
            mooredSampanGo.transform.SetPositionAndRotation(haoNamPlacement.mooredSampanPos, haoNamPlacement.mooredSampanRot);
            floatingTransforms.Add(mooredSampanGo.transform);

            // Dedicated Điểm Câu Cá Bamboo Angling Jetty at primary SE cove landmark + Hào Nam Cove companion angling jetty
            var diemCauCaPlacement = NaHangLandmarkSynthesizer.GetDiemCauCaAnglingJettyPlacement(reservoirY);
            GameObject diemCauCaGo = SpawnStaticMeshObject("diem_cau_ca_fishing_spot", diemCauCaMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            diemCauCaGo.transform.SetPositionAndRotation(diemCauCaPlacement.worldPos, diemCauCaPlacement.rotation);

            GameObject dccSampanGo = SpawnStaticMeshObject("diem_cau_ca_Sampan", sampanMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
            dccSampanGo.transform.SetPositionAndRotation(
                diemCauCaPlacement.worldPos + diemCauCaPlacement.rotation * new Vector3(6.2f, 0f, 9.5f),
                diemCauCaPlacement.rotation * Quaternion.Euler(0f, -32f, 0f));
            floatingTransforms.Add(dccSampanGo.transform);

            Vector3 coveAnglingPos = new Vector3(-235.11f, reservoirY, 273.93f);
            Quaternion coveAnglingRot = Quaternion.Euler(0f, 33.4f, 0f);
            GameObject coveAnglingGo = SpawnStaticMeshObject("hao_nam_cove_angling_jetty", coveAnglingMesh, gouacheArchMat, landmarksRoot.transform, addCollider: true);
            coveAnglingGo.transform.SetPositionAndRotation(coveAnglingPos, coveAnglingRot);

            GameObject coveSampanGo = SpawnStaticMeshObject("hao_nam_cove_Sampan", sampanMesh, gouacheArchMat, landmarksRoot.transform, addCollider: false);
            coveSampanGo.transform.SetPositionAndRotation(
                coveAnglingPos + coveAnglingRot * new Vector3(-5.8f, 0f, 8.6f),
                coveAnglingRot * Quaternion.Euler(0f, 64f, 0f));
            floatingTransforms.Add(coveSampanGo.transform);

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

            // 64-Puff Multi-Tier Billowing Waterfall Vapor Plume in Parabolic Ski-Jump Impact Cauldron (-194.95, 43.40, 7.38) + Cumulus Cloud Ring
            Mesh[] mistPuffVariants =
            {
                SaveGeneratedMesh(DamMasterpieceSynthesizer.BuildMasterMistPuffMesh(0), "SpillwayBillowingMistPuff_0_Mesh"),
                SaveGeneratedMesh(DamMasterpieceSynthesizer.BuildMasterMistPuffMesh(1), "SpillwayBillowingMistPuff_1_Mesh"),
                SaveGeneratedMesh(DamMasterpieceSynthesizer.BuildMasterMistPuffMesh(2), "SpillwayBillowingMistPuff_2_Mesh")
            };
            GameObject mistRoot = new GameObject("SpillwayMistPlume");
            mistRoot.transform.SetParent(hydrologyRoot.transform);
            Transform[] mistPuffs = new Transform[DamMasterpieceSynthesizer.MasterPlumePuffCount];
            Vector3 plungeCenter = DamMasterpieceSynthesizer.DefaultSkiJumpImpactPlumeOrigin;
            for (int m = 0; m < mistPuffs.Length; m++)
            {
                Mesh puffMesh = mistPuffVariants[m % mistPuffVariants.Length];
                GameObject pGo = SpawnStaticMeshObject($"MistPuff_{m}", puffMesh, spillwayMistMat, mistRoot.transform, addCollider: false, castShadows: false);
                DamMasterpieceSynthesizer.EvaluateMasterPlumePuffTransform(
                    m,
                    mistPuffs.Length,
                    0f,
                    0.95f,
                    plungeCenter,
                    out Vector3 mPos,
                    out Quaternion mRot,
                    out Vector3 mScale);
                pGo.transform.SetPositionAndRotation(mPos, mRot);
                pGo.transform.localScale = mScale;
                mistPuffs[m] = pGo.transform;
            }

            GameObject cloudRingRoot = new GameObject("CumulusCloudRing_28");
            Mesh[] cloudVariants =
            {
                NaHangLandmarkSynthesizer.BuildCumulusCloudClusterMesh(1),
                NaHangLandmarkSynthesizer.BuildCumulusCloudClusterMesh(2),
                NaHangLandmarkSynthesizer.BuildCumulusCloudClusterMesh(3)
            };
            CombineInstance[] cloudCombines = new CombineInstance[12];
            int totalCloudVerts = 0;
            for (int cl = 0; cl < 12; cl++)
            {
                float ang = cl * Mathf.PI * 2f / 12f;
                float rad = 1680f + (cl % 3) * 240f;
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
                        Vector3.one * (1.25f + (cl % 3) * 0.35f))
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

            MarkStaticLandmarkGlbChildren(landmarksRoot, tainterGatePivots, waterwheelRotors, floatingTransforms);

            // 9. Save Botanical Meshes & Vehicle/Villager/Fauna Prefabs for GPU Instancing & Runtime Corridors
            Mesh broadleafMesh     = SaveGeneratedMesh(InstancedBiomeRenderer.BuildBroadleafTreeVariantMesh(0), "GhibliBroadleaf9x14_0_Mesh");
            Mesh hoaBanMesh        = SaveGeneratedMesh(InstancedBiomeRenderer.BuildHoaBanSmoothTreeMesh(),      "GhibliHoaBan9x14_Mesh");
            Mesh bambooMesh        = SaveGeneratedMesh(NaHangLandmarkSynthesizer.BuildBambooAndTeaClumpMesh(),  "BambooGrove_Mesh");
            Mesh karstMesh         = SaveGeneratedMesh(InstancedBiomeRenderer.BuildSteppedKarstOutcropMesh(0),  "SteppedKarstOutcrop_0_Mesh");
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
            Mesh bananaGroveFruitingGlbMesh = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/vn_banana_grove_fruiting.glb", "SharedGlb_VnBananaGroveFruiting_Mesh");
            Mesh livistonaFanPalmGlbMesh    = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/vn_livistona_fan_palm.glb", "SharedGlb_VnLivistonaFanPalm_Mesh");
            Mesh papayaFruitingTreeGlbMesh  = LoadAndBakeImportedGlbMesh("Assets/_FreeGuy/Art/Models/vn_papaya_fruiting_tree.glb", "SharedGlb_VnPapayaFruitingTree_Mesh");

            GameObject scooterPrefab        = SaveGlbPrefab("CorridorScooter.prefab",       "Assets/_FreeGuy/Art/Models/vehicle_mountain_scooter.glb", sharedGlbGouacheMat, "M3_VehicleScooter")
                                         ?? SaveMeshPrefab("CorridorScooter.prefab", scooterMesh, gouacheArchMat);
            GameObject boatPrefab           = SaveGlbPrefab("CorridorTourCruiser.prefab",   "Assets/_FreeGuy/Art/Models/boat_hao_nam_cruiser.glb",     sharedGlbGouacheMat, "M3_BoatCruiser")
                                         ?? SaveMeshPrefab("CorridorTourCruiser.prefab", cruiserMesh, gouacheArchMat);
            GameObject sampanPrefab         = SaveGlbPrefab("CorridorWoodenSampan.prefab",  "Assets/_FreeGuy/Art/Models/boat_wooden_sampan.glb",       sharedGlbGouacheMat, "M3_BoatSampan")
                                         ?? SaveMeshPrefab("CorridorWoodenSampan.prefab", sampanMesh, gouacheArchMat);

            GameObject villagerPrefab       = BuildAndSaveVillagerHumanoidPrefab(sharedGlbCharacterFaunaMat);

            GameObject buffaloPrefab        = SaveGlbPrefab("WaterBuffalo.prefab",          "Assets/_FreeGuy/Art/Models/fauna_water_buffalo.glb",      sharedGlbCharacterFaunaMat, "M3_FaunaBuffalo");
            GameObject bacHaDogPrefab       = SaveGlbPrefab("BacHaDog.prefab",              "Assets/_FreeGuy/Art/Models/fauna_bac_ha_dog.glb",         sharedGlbCharacterFaunaMat, "M3_FaunaBacHaDog");
            GameObject tonkinMonkeyPrefab   = SaveGlbPrefab("TonkinMonkey.prefab",          "Assets/_FreeGuy/Art/Models/fauna_tonkin_monkey.glb",      sharedGlbCharacterFaunaMat, "M3_FaunaTonkinMonkey");
            GameObject egretPrefab          = SaveGlbPrefab("MountainEgret.prefab",         "Assets/_FreeGuy/Art/Models/fauna_mountain_egret.glb",     sharedGlbCharacterFaunaMat, "M3_FaunaMountainEgret");
            GameObject riverSwallowPrefab   = SaveGlbPrefab("RiverSwallow.prefab",          "Assets/_FreeGuy/Art/Models/fauna_river_swallow.glb",      sharedGlbCharacterFaunaMat, "M3_FaunaRiverSwallow");
            GameObject streamDuckPrefab     = SaveGlbPrefab("StreamDuck.prefab",            "Assets/_FreeGuy/Art/Models/fauna_stream_duck.glb",        sharedGlbCharacterFaunaMat, "M3_FaunaStreamDuck");
            GameObject butterflyPrefab      = SaveGlbPrefab("PapilioButterfly.prefab",      "Assets/_FreeGuy/Art/Models/fauna_papilio_butterfly.glb",  sharedGlbCharacterFaunaMat, "M3_FaunaPapilioButterfly");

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
            GhibliVolumeDirector volumeDir = bridgeGo.AddComponent<GhibliVolumeDirector>();
            GhibliWorldVfxDirector worldVfxDir = bridgeGo.AddComponent<GhibliWorldVfxDirector>();
            GhibliTactileVfxDirector tactileVfxDir = bridgeGo.AddComponent<GhibliTactileVfxDirector>();
            SimulationBridgeController bridge = bridgeGo.AddComponent<SimulationBridgeController>();

            GameObject workshopGo = new GameObject("CoupledWorkshopMechanics");
            workshopGo.transform.SetParent(bridgeGo.transform, worldPositionStays: false);
            CoupledWorkshopController workshop = workshopGo.AddComponent<CoupledWorkshopController>();

            // Bind coupled mechanical & cutaway rigs directly onto CoupledWorkshopController
            workshop.BindRigs(millRig, phCutawayRig, dynAnim);
            EditorUtility.SetDirty(workshop);

            // Push initial shader globals right into scene render state (including grass-parting interactor seed)
            atmos.ApplyPresets("day", "clear");
            Shader.SetGlobalVector("_FreeGuyInteractorPos", new Vector4(-596.0f, 66.5f, -252.0f, 1.85f));

            SerializedObject atmosSo = new SerializedObject(atmos);
            atmosSo.FindProperty("directionalSunLight").objectReferenceValue = sunLight;
            atmosSo.FindProperty("riverBaseY").floatValue = manifest.hydraulics.tailrace_water_y;
            atmosSo.FindProperty("noiseLutTexture").objectReferenceValue = AssetDatabase.LoadAssetAtPath<Texture2D>(noiseLutAssetPath);
            atmosSo.FindProperty("skyCathedralLutTexture").objectReferenceValue = AssetDatabase.LoadAssetAtPath<Texture2D>(skyCathedralLutAssetPath);
            atmosSo.FindProperty("voronoiLutTexture").objectReferenceValue = AssetDatabase.LoadAssetAtPath<Texture2D>(voronoiLutAssetPath);
            atmosSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject agentsSo = new SerializedObject(agents);
            agentsSo.FindProperty("villagerHumanoidPrefab").objectReferenceValue = villagerPrefab;
            agentsSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject faunaSo = new SerializedObject(fauna);
            faunaSo.FindProperty("buffaloPrefab").objectReferenceValue = buffaloPrefab;
            faunaSo.FindProperty("bacHaDogPrefab").objectReferenceValue = bacHaDogPrefab;
            faunaSo.FindProperty("tonkinMonkeyPrefab").objectReferenceValue = tonkinMonkeyPrefab;
            faunaSo.FindProperty("egretPrefab").objectReferenceValue = egretPrefab;
            faunaSo.FindProperty("riverSwallowPrefab").objectReferenceValue = riverSwallowPrefab;
            faunaSo.FindProperty("streamDuckPrefab").objectReferenceValue = streamDuckPrefab;
            faunaSo.FindProperty("butterflyPrefab").objectReferenceValue = butterflyPrefab;
            faunaSo.FindProperty("vertexColorFallbackMaterial").objectReferenceValue = gouacheArchMat;
            faunaSo.ApplyModifiedPropertiesWithoutUndo();

            SerializedObject corridorsSo = new SerializedObject(corridors);
            corridorsSo.FindProperty("defaultSampanPrefab").objectReferenceValue = sampanPrefab;
            corridorsSo.ApplyModifiedPropertiesWithoutUndo();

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
            TextAsset fieldsSpecTextAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(fieldsSpecAssetPath);
            TextAsset vividPondsTextAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(vividPondsAssetPath);

            SerializedObject sharedDetailSo = new SerializedObject(sharedDetail);
            sharedDetailSo.FindProperty("placementsJsonAsset").objectReferenceValue = detailPlacementsTextAsset;
            sharedDetailSo.FindProperty("nahangFieldsSpecJsonAsset").objectReferenceValue = fieldsSpecTextAsset;
            sharedDetailSo.FindProperty("worldVectorsJsonAsset").objectReferenceValue = vectorsTextAsset;
            sharedDetailSo.FindProperty("terrainCoreRawAsset").objectReferenceValue = coreRawTextAsset;
            sharedDetailSo.FindProperty("poppyCosmosTapestryMesh").objectReferenceValue = poppyTapestryGlbMesh;
            sharedDetailSo.FindProperty("poppyCosmosTapestryMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("daylilyClumpMesh").objectReferenceValue = daylilyClumpGlbMesh;
            sharedDetailSo.FindProperty("daylilyClumpMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("sunflowerClusterMesh").objectReferenceValue = sunflowerGlbMesh;
            sharedDetailSo.FindProperty("sunflowerClusterMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("weepingWillowMesh").objectReferenceValue = weepingWillowGlbMesh;
            sharedDetailSo.FindProperty("weepingWillowMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("slenderCypressMesh").objectReferenceValue = slenderCypressGlbMesh;
            sharedDetailSo.FindProperty("slenderCypressMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("riceSeedlingRowMesh").objectReferenceValue = riceSeedlingGlbMesh;
            sharedDetailSo.FindProperty("riceSeedlingRowMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("countrysideUtilityPoleMesh").objectReferenceValue = utilityPoleGlbMesh;
            sharedDetailSo.FindProperty("countrysideUtilityPoleMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("flowerPondIsletStepsMesh").objectReferenceValue = flowerPondIsletGlbMesh;
            sharedDetailSo.FindProperty("flowerPondIsletStepsMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("bananaGroveFruitingMesh").objectReferenceValue = bananaGroveFruitingGlbMesh;
            sharedDetailSo.FindProperty("bananaGroveFruitingMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("livistonaFanPalmMesh").objectReferenceValue = livistonaFanPalmGlbMesh;
            sharedDetailSo.FindProperty("livistonaFanPalmMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("papayaFruitingTreeMesh").objectReferenceValue = papayaFruitingTreeGlbMesh;
            sharedDetailSo.FindProperty("papayaFruitingTreeMaterial").objectReferenceValue = sharedGlbInstancedMat;
            sharedDetailSo.FindProperty("catenaryWireMaterial").objectReferenceValue = sharedGlbWireMat;
            sharedDetailSo.FindProperty("paddyBundMaterial").objectReferenceValue = gouacheArchMat;
            sharedDetailSo.FindProperty("paddyWaterMaterial").objectReferenceValue = sharedPaddyWaterMat;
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
                vividPondCausticMat,
                villagerPrefab);
            EditorUtility.SetDirty(vividPonds);

            SerializedObject dynSo = new SerializedObject(dynAnim);
            AssignTransformArray(dynSo.FindProperty("waterwheelRotors"), waterwheelRotors);
            AssignTransformArray(dynSo.FindProperty("tainterGatePivots"), tainterGatePivots);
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

            SerializedObject playerSo = new SerializedObject(player);
            playerSo.FindProperty("tactileVfxDirector").objectReferenceValue = tactileVfxDir;
            playerSo.ApplyModifiedPropertiesWithoutUndo();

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
            bridgeSo.FindProperty("globalPostProcessVolume").objectReferenceValue = globalPostVolume;
            bridgeSo.FindProperty("volumeDirector").objectReferenceValue = volumeDir;
            bridgeSo.FindProperty("worldVfxDirector").objectReferenceValue = worldVfxDir;
            bridgeSo.FindProperty("tactileVfxDirector").objectReferenceValue = tactileVfxDir;
            bridgeSo.ApplyModifiedPropertiesWithoutUndo();

            EditorSceneManager.SaveScene(scene, DefaultScenePath);
            BakeSceneStaticOcclusionCulling();
            EditorSceneManager.SaveScene(scene, DefaultScenePath);
            AssetDatabase.SaveAssets();
            Debug.Log($"[FreeGuyRegionImporter] Imported Studio Ghibli URP world '{regionSlug}' -> {DefaultScenePath}");
            return DefaultScenePath;
        }

        private static void BakeSceneStaticOcclusionCulling()
        {
            try
            {
                // Scope Umbra PVS grid strictly to the playable 1.44km x 1.12km valley so OcclusionCullingData stays < 2 MB for WebGL
                GameObject occAreaGo = GameObject.Find("NaHang_PlayableOcclusionArea");
                if (occAreaGo == null)
                {
                    occAreaGo = new GameObject("NaHang_PlayableOcclusionArea");
                }
                occAreaGo.transform.position = new Vector3(0.0f, 120.0f, 0.0f);
                OcclusionArea occArea = occAreaGo.GetComponent<OcclusionArea>();
                if (occArea == null)
                {
                    occArea = occAreaGo.AddComponent<OcclusionArea>();
                }
                occArea.size = new Vector3(1440.0f, 180.0f, 1120.0f);

                StaticOcclusionCulling.smallestOccluder = 16.0f;
                StaticOcclusionCulling.smallestHole = 1.5f;
                StaticOcclusionCulling.backfaceThreshold = 100.0f;
                if (StaticOcclusionCulling.Compute())
                {
                    Debug.Log("[FreeGuyRegionImporter] Baked static occlusion culling data for NaHangWorld.");
                }
                else
                {
                    Debug.LogWarning("[FreeGuyRegionImporter] StaticOcclusionCulling.Compute() returned false (non-fatal).");
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[FreeGuyRegionImporter] Static occlusion bake skipped: {ex.Message}");
            }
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
            rendererData.copyDepthMode = CopyDepthMode.AfterOpaques;
            AssetDatabase.CreateAsset(rendererData, rendererPath);

            // Lightweight Depth-based SSAO RendererFeature (InterleavedGradient, half-res, 4 samples, AfterOpaque)
            // Gives subtle painterly contact grounding under eaves, piers, pillars, boulders & feet without requiring G-buffer or BlueNoise assets on WebGL.
            ScreenSpaceAmbientOcclusion ssaoFeature = ScriptableObject.CreateInstance<ScreenSpaceAmbientOcclusion>();
            ssaoFeature.name = "GhibliContactSSAO";
            SerializedObject ssaoSo = new SerializedObject(ssaoFeature);
            SerializedProperty ssaoSettings = ssaoSo.FindProperty("m_Settings");
            if (ssaoSettings != null)
            {
                SerializedProperty aoMethodProp = ssaoSettings.FindPropertyRelative("AOMethod");
                if (aoMethodProp != null) aoMethodProp.intValue = 1; // InterleavedGradient
                SerializedProperty downsampleProp = ssaoSettings.FindPropertyRelative("Downsample");
                if (downsampleProp != null) downsampleProp.boolValue = true;
                SerializedProperty afterOpaqueProp = ssaoSettings.FindPropertyRelative("AfterOpaque");
                if (afterOpaqueProp != null) afterOpaqueProp.boolValue = true;
                SerializedProperty sourceProp = ssaoSettings.FindPropertyRelative("Source");
                if (sourceProp != null) sourceProp.intValue = 0; // DepthSource.Depth
                SerializedProperty normalSamplesProp = ssaoSettings.FindPropertyRelative("NormalSamples");
                if (normalSamplesProp != null) normalSamplesProp.intValue = 1; // NormalQuality.Medium
                SerializedProperty intensityProp = ssaoSettings.FindPropertyRelative("Intensity");
                if (intensityProp != null) intensityProp.floatValue = 0.50f;
                SerializedProperty directLightingProp = ssaoSettings.FindPropertyRelative("DirectLightingStrength");
                if (directLightingProp != null) directLightingProp.floatValue = 0.25f;
                SerializedProperty radiusProp = ssaoSettings.FindPropertyRelative("Radius");
                if (radiusProp != null) radiusProp.floatValue = 0.38f;
                SerializedProperty samplesProp = ssaoSettings.FindPropertyRelative("Samples");
                if (samplesProp != null) samplesProp.intValue = 2; // AOSampleOption.Low (4 samples)
                SerializedProperty blurQualityProp = ssaoSettings.FindPropertyRelative("BlurQuality");
                if (blurQualityProp != null) blurQualityProp.intValue = 1; // BlurQualityOptions.Medium (Gaussian)
                SerializedProperty falloffProp = ssaoSettings.FindPropertyRelative("Falloff");
                if (falloffProp != null) falloffProp.floatValue = 90.0f;
            }
            ssaoSo.ApplyModifiedPropertiesWithoutUndo();
            ssaoFeature.SetActive(true);
            AssetDatabase.AddObjectToAsset(ssaoFeature, rendererData);
            AssetDatabase.TryGetGUIDAndLocalFileIdentifier(ssaoFeature, out _, out long ssaoLocalId);

            // Attach GhibliStaticShadowCacheFeature (persistent 2048x2048 +-520m static-sun shadow cache)
            GhibliStaticShadowCacheFeature staticShadowFeature = ScriptableObject.CreateInstance<GhibliStaticShadowCacheFeature>();
            staticShadowFeature.name = "GhibliStaticShadowCacheFeature";
            staticShadowFeature.settings.depthShader = Shader.Find("Hidden/FreeGuy/StaticShadowDepth");
            staticShadowFeature.SetActive(true);
            AssetDatabase.AddObjectToAsset(staticShadowFeature, rendererData);
            AssetDatabase.TryGetGUIDAndLocalFileIdentifier(staticShadowFeature, out _, out long staticShadowLocalId);

            SerializedObject rendererSo = new SerializedObject(rendererData);
            SerializedProperty copyDepthProp = rendererSo.FindProperty("m_CopyDepthMode");
            if (copyDepthProp != null) copyDepthProp.intValue = (int)CopyDepthMode.AfterOpaques;
            SerializedProperty interTexProp = rendererSo.FindProperty("m_IntermediateTextureMode");
            if (interTexProp != null) interTexProp.intValue = 0; // Auto (no forced RT copy/blit when HDR/MSAA/PostFX off)
            SerializedProperty nativeRpProp = rendererSo.FindProperty("m_UseNativeRenderPass");
            if (nativeRpProp != null) nativeRpProp.boolValue = true;
            SerializedProperty shadowTransRecvProp = rendererSo.FindProperty("m_ShadowTransparentReceive");
            if (shadowTransRecvProp != null) shadowTransRecvProp.boolValue = false;
            SerializedProperty featuresProp = rendererSo.FindProperty("m_RendererFeatures");
            SerializedProperty featureMapProp = rendererSo.FindProperty("m_RendererFeatureMap");
            if (featuresProp != null && featureMapProp != null)
            {
                featuresProp.arraySize = 2;
                featuresProp.GetArrayElementAtIndex(0).objectReferenceValue = ssaoFeature;
                featuresProp.GetArrayElementAtIndex(1).objectReferenceValue = staticShadowFeature;
                featureMapProp.arraySize = 2;
                featureMapProp.GetArrayElementAtIndex(0).longValue = ssaoLocalId;
                featureMapProp.GetArrayElementAtIndex(1).longValue = staticShadowLocalId;
            }
            rendererSo.ApplyModifiedPropertiesWithoutUndo();

            UniversalRenderPipelineAsset urpAsset = UniversalRenderPipelineAsset.Create(rendererData);
            urpAsset.supportsHDR = true;
            urpAsset.supportsCameraDepthTexture = true;
            urpAsset.colorGradingMode = ColorGradingMode.HighDynamicRange;
            urpAsset.colorGradingLutSize = 32;
            urpAsset.msaaSampleCount = 1; // 1x HDR + FXAA + FSR 1.0 avoids 2x MSAA HDR resolve bandwidth on Intel UHD
            urpAsset.upscalingFilter = UpscalingFilterSelection.FSR;
            urpAsset.shadowDistance = 520f;
            urpAsset.shadowCascadeCount = 4;
            AssetDatabase.CreateAsset(urpAsset, urpAssetPath);

            SerializedObject urpSo = new SerializedObject(urpAsset);
            SerializedProperty requireDepthProp = urpSo.FindProperty("m_RequireDepthTexture");
            if (requireDepthProp != null) requireDepthProp.boolValue = true;
            SerializedProperty colorGradingModeProp = urpSo.FindProperty("m_ColorGradingMode");
            if (colorGradingModeProp != null) colorGradingModeProp.intValue = (int)ColorGradingMode.HighDynamicRange;
            SerializedProperty colorGradingLutSizeProp = urpSo.FindProperty("m_ColorGradingLutSize");
            if (colorGradingLutSizeProp != null) colorGradingLutSizeProp.intValue = 32;
            SerializedProperty shadowResProp = urpSo.FindProperty("m_MainLightShadowmapResolution");
            if (shadowResProp != null) shadowResProp.intValue = 2048;
            SerializedProperty softShadowProp = urpSo.FindProperty("m_SoftShadowsSupported");
            if (softShadowProp != null) softShadowProp.boolValue = true;
            SerializedProperty softShadowQualityProp = urpSo.FindProperty("m_SoftShadowQuality");
            if (softShadowQualityProp != null) softShadowQualityProp.intValue = 2; // Full High PCF soft shadows
            SerializedProperty cascade2SplitProp = urpSo.FindProperty("m_Cascade2Split");
            if (cascade2SplitProp != null) cascade2SplitProp.floatValue = 0.20f;
            SerializedProperty cascade3SplitProp = urpSo.FindProperty("m_Cascade3Split");
            if (cascade3SplitProp != null) cascade3SplitProp.vector2Value = new Vector2(0.08f, 0.26f);
            SerializedProperty cascade4SplitProp = urpSo.FindProperty("m_Cascade4Split");
            if (cascade4SplitProp != null) cascade4SplitProp.vector3Value = new Vector3(0.04f, 0.12f, 0.32f);
            SerializedProperty cascadeBorderProp = urpSo.FindProperty("m_CascadeBorder");
            if (cascadeBorderProp != null) cascadeBorderProp.floatValue = 0.20f;
            SerializedProperty shadowDepthBiasProp = urpSo.FindProperty("m_ShadowDepthBias");
            if (shadowDepthBiasProp != null) shadowDepthBiasProp.floatValue = 0.75f;
            SerializedProperty shadowNormalBiasProp = urpSo.FindProperty("m_ShadowNormalBias");
            if (shadowNormalBiasProp != null) shadowNormalBiasProp.floatValue = 0.85f;
            SerializedProperty addLightsModeProp = urpSo.FindProperty("m_AdditionalLightsRenderingMode");
            if (addLightsModeProp != null) addLightsModeProp.intValue = (int)LightRenderingMode.PerPixel;
            SerializedProperty addLightsLimitProp = urpSo.FindProperty("m_AdditionalLightsPerObjectLimit");
            if (addLightsLimitProp != null) addLightsLimitProp.intValue = 4;
            SerializedProperty addLightShadowsProp = urpSo.FindProperty("m_AdditionalLightShadowsSupported");
            if (addLightShadowsProp != null) addLightShadowsProp.boolValue = false;
            SerializedProperty lightCookiesProp = urpSo.FindProperty("m_SupportsLightCookies");
            if (lightCookiesProp != null) lightCookiesProp.boolValue = false;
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

            EditorUtility.SetDirty(ssaoFeature);
            EditorUtility.SetDirty(urpAsset);
            EditorUtility.SetDirty(rendererData);
            AssetDatabase.SaveAssets();
        }

        private static Volume CreateGlobalGhibliPostProcessVolume()
        {
            string profilePath = $"{GeneratedDir}/FreeGuy_GhibliVolumeProfile.asset";
            AssetDatabase.DeleteAsset(profilePath);
            VolumeProfile profile = ScriptableObject.CreateInstance<VolumeProfile>();
            AssetDatabase.CreateAsset(profile, profilePath);

            Bloom bloom = profile.Add<Bloom>(overrides: true);
            bloom.threshold.value = 1.04f;
            bloom.intensity.value = 0.22f;
            bloom.scatter.value = 0.62f;
            bloom.tint.value = new Color(1.000f, 0.894f, 0.729f, 1.0f); // #FFE4BA warm honey-cream halation
            bloom.clamp.value = 12.0f;
            bloom.highQualityFiltering.value = true;
            bloom.downscale.value = BloomDownscaleMode.Half;
            bloom.maxIterations.value = 6;
            AssetDatabase.AddObjectToAsset(bloom, profile);

            Tonemapping tonemapping = profile.Add<Tonemapping>(overrides: true);
            tonemapping.mode.value = TonemappingMode.Neutral;
            AssetDatabase.AddObjectToAsset(tonemapping, profile);

            ColorAdjustments colorAdj = profile.Add<ColorAdjustments>(overrides: true);
            colorAdj.contrast.value = 16.0f;
            colorAdj.saturation.value = 15.0f;
            colorAdj.postExposure.value = 0.06f;
            colorAdj.colorFilter.value = Color.white;
            AssetDatabase.AddObjectToAsset(colorAdj, profile);

            SplitToning splitToning = profile.Add<SplitToning>(overrides: true);
            splitToning.shadows.value = new Color(0.408f, 0.459f, 0.541f, 1.0f);    // #68758A deep cobalt shadow (non-milky)
            splitToning.highlights.value = new Color(0.929f, 0.890f, 0.816f, 1.0f); // #EDE3D0 warm sunlit cream highlight
            splitToning.balance.value = -12.0f;
            AssetDatabase.AddObjectToAsset(splitToning, profile);

            LiftGammaGain lgg = profile.Add<LiftGammaGain>(overrides: true);
            lgg.lift.value = new Vector4(1.0f, 1.0f, 1.0f, 0.0f);
            lgg.gamma.value = new Vector4(1.0f, 1.0f, 1.0f, 0.0f);
            lgg.gain.value = new Vector4(1.015f, 1.005f, 0.985f, 0.01f);
            AssetDatabase.AddObjectToAsset(lgg, profile);

            WhiteBalance whiteBalance = profile.Add<WhiteBalance>(overrides: true);
            whiteBalance.temperature.value = 2.0f;
            whiteBalance.tint.value = -1.0f;
            AssetDatabase.AddObjectToAsset(whiteBalance, profile);

            Vignette vignette = profile.Add<Vignette>(overrides: true);
            vignette.color.value = new Color(0.102f, 0.212f, 0.259f, 1.0f); // #1A3642 cool cerulean-indigo
            vignette.intensity.value = 0.10f;
            vignette.smoothness.value = 0.52f;
            AssetDatabase.AddObjectToAsset(vignette, profile);

            DepthOfField dof = profile.Add<DepthOfField>(overrides: true);
            dof.mode.value = DepthOfFieldMode.Off;
            dof.focusDistance.value = 12.0f;
            dof.aperture.value = 3.2f;
            dof.focalLength.value = 52.0f;
            dof.bladeCount.value = 6;
            dof.bladeCurvature.value = 0.85f;
            dof.active = false;
            AssetDatabase.AddObjectToAsset(dof, profile);

            EditorUtility.SetDirty(profile);
            AssetDatabase.SaveAssets();

            GameObject volGo = new GameObject("Global Ghibli PostProcess Volume");
            Volume vol = volGo.AddComponent<Volume>();
            vol.isGlobal = true;
            vol.sharedProfile = profile;
            return vol;
        }

        private static byte[] BakeExcavatedDamTerrainBathyAndScatter(
            WorldVectorsManifest manifest,
            byte[] rawCoreBytes,
            Vector2[] damCrestXZ,
            Vector2[] damWaterproofXZ,
            Vector2[] dividingMoleXZ,
            string outCoreRawPath,
            string outBathyPngPath,
            string outScatterPngPath)
        {
            int res = Mathf.Max(2, manifest.meta.core_heightmap_res);
            float worldW = Mathf.Max(1f, manifest.meta.world_width_m);
            float worldD = Mathf.Max(1f, manifest.meta.world_depth_m);
            float halfW = worldW * 0.5f;
            float halfD = worldD * 0.5f;
            float tailraceY = manifest.hydraulics != null ? manifest.hydraulics.tailrace_water_y : 42.0f;
            LandmarkAnchorManifest phLm = FindLandmark(manifest, "powerhouse");

            // Preserve canonical compiled terrain_core.raw byte-for-byte (0.000m RMSE parity with Sim V2 & Three.js;
            // canonical dam/spillway/powerhouse/NW-bench excavation lives in compile_region.py!).
            int expectedBytes = res * res * 2;
            byte[] outBytes;
            if (rawCoreBytes != null && rawCoreBytes.Length >= expectedBytes)
            {
                outBytes = new byte[expectedBytes];
                Buffer.BlockCopy(rawCoreBytes, 0, outBytes, 0, expectedBytes);
            }
            else
            {
                outBytes = new byte[expectedBytes];
            }
            File.WriteAllBytes(outCoreRawPath, outBytes);

            WorldHeightSampler coreSampler = new WorldHeightSampler(outBytes, manifest, damWaterproofXZ);

            // Top-up bathymetry_flow.png green channel using exact texel centers & exact dam waterproof polyline
            // (strictly gated to downstream wx <= -8m so the dry quarry behind the CFRD dam never floods!).
            if (File.Exists(outBathyPngPath))
            {
                Texture2D bathyTmp = new Texture2D(2, 2, TextureFormat.RGBA32, mipChain: false, linear: true);
                if (ImageConversion.LoadImage(bathyTmp, File.ReadAllBytes(outBathyPngPath)))
                {
                    int bw = bathyTmp.width;
                    int bh = bathyTmp.height;
                    Color32[] bPixels = bathyTmp.GetPixels32();
                    for (int py = 0; py < bh; py++)
                    {
                        float wz = -halfD + ((py + 0.5f) / Mathf.Max(1, bh)) * worldD;
                        for (int px = 0; px < bw; px++)
                        {
                            float wx = -halfW + ((px + 0.5f) / Mathf.Max(1, bw)) * worldW;
                            if (wx > -8.0f || coreSampler.IsUpstreamOfDam(wx, wz)) continue;

                            float wy = coreSampler.SampleTerrainHeight(wx, wz);
                            if (wy < tailraceY - 0.12f)
                            {
                                float depthM = tailraceY - wy;
                                byte targetG = (byte)Mathf.Clamp(Mathf.RoundToInt(((depthM + 4.0f) / 30.0f) * 255.0f), 0, 255);
                                int pIdx = py * bw + px;
                                Color32 cur = bPixels[pIdx];
                                if (targetG > cur.g)
                                {
                                    bPixels[pIdx] = new Color32(cur.r, targetG, cur.b, cur.a);
                                }
                            }
                        }
                    }
                    bathyTmp.SetPixels32(bPixels);
                    bathyTmp.Apply(updateMipmaps: false, makeNoLongerReadable: false);
                    File.WriteAllBytes(outBathyPngPath, ImageConversion.EncodeToPNG(bathyTmp));
                }
                UnityEngine.Object.DestroyImmediate(bathyTmp);
            }

            // Suppress stray biome tree/grass/wildflower scatter inside concrete dam, intake, spillway, NW benches & tailrace!
            if (File.Exists(outScatterPngPath))
            {
                Texture2D scatterTmp = new Texture2D(2, 2, TextureFormat.RGBA32, mipChain: false, linear: true);
                if (ImageConversion.LoadImage(scatterTmp, File.ReadAllBytes(outScatterPngPath)))
                {
                    int sw = scatterTmp.width;
                    int sh = scatterTmp.height;
                    Color32[] sPixels = scatterTmp.GetPixels32();
                    for (int py = 0; py < sh; py++)
                    {
                        float wz = -halfD + ((py + 0.5f) / Mathf.Max(1, sh)) * worldD;
                        for (int px = 0; px < sw; px++)
                        {
                            float wx = -halfW + ((px + 0.5f) / Mathf.Max(1, sw)) * worldW;
                            if (IsInsideDamInfrastructureScatterSuppression(wx, wz, damCrestXZ, dividingMoleXZ, phLm))
                            {
                                sPixels[py * sw + px] = new Color32(0, 0, 0, 0);
                            }
                        }
                    }
                    scatterTmp.SetPixels32(sPixels);
                    scatterTmp.Apply(updateMipmaps: false, makeNoLongerReadable: false);
                    File.WriteAllBytes(outScatterPngPath, ImageConversion.EncodeToPNG(scatterTmp));
                }
                UnityEngine.Object.DestroyImmediate(scatterTmp);
            }

            return outBytes;
        }

        private static bool IsInsideDamInfrastructureScatterSuppression(
            float wx,
            float wz,
            Vector2[] damCrestXZ,
            Vector2[] dividingMoleXZ,
            LandmarkAnchorManifest powerhouseLm)
        {
            if (DamMasterpieceSynthesizer.IsInsideDamConcreteOrTailraceFootprint(wx, wz, powerhouseLm))
            {
                return true;
            }

            // Narrow NW Spillway Chute + Modest Rock-Cut Shoulder (~20m beside chute wall) & Low NW Plunge-Pool Shoreline Revetment
            // (Lets dense natural forest grow right down the NW hillside up to the natural rock-cut forest edge!)
            float relSpX = wx - (-103.02f);
            float relSpZ = wz - 154.59f;
            float spAlong = relSpX * (-0.5297f) + relSpZ * (-0.8482f);
            float spAcross = relSpX * (-0.8482f) + relSpZ * 0.5297f;
            float hw = Mathf.Lerp(45.55f, 26.0f, Mathf.Clamp01(spAlong / 139.54f));
            if (spAlong >= -14.0f && spAlong <= 138.0f && spAcross >= -12.0f && spAcross <= hw + 20.0f)
            {
                return true;
            }
            if (spAlong > 138.0f && spAlong <= 258.0f && spAcross >= -12.0f)
            {
                float tPlunge = Mathf.Clamp01((spAlong - 138.0f) / 42.0f);
                float smoothPlunge = tPlunge * tPlunge * (3.0f - 2.0f * tPlunge);
                float nwRevetmentClear = Mathf.Lerp(26.0f + 22.0f, 68.0f, smoothPlunge);
                if (spAcross <= nwRevetmentClear)
                {
                    return true;
                }
            }

            // CFRD Quarry-Granite Embankment & Crest Highway
            if (damCrestXZ != null && damCrestXZ.Length >= 2 &&
                TryEvaluateDownstreamDistFromCrest(wx, wz, damCrestXZ, out float dnDist) &&
                dnDist >= -18.0f && dnDist <= 96.0f)
            {
                return true;
            }

            // Stone-Pitched Dividing Mole polygon
            if (dividingMoleXZ != null && dividingMoleXZ.Length >= 3 && IsPointInsidePolygon2D(new Vector2(wx, wz), dividingMoleXZ))
            {
                return true;
            }

            return false;
        }

        private static bool TryEvaluateDownstreamDistFromCrest(float wx, float wz, Vector2[] damCrestXZ, out float signedDnDist)
        {
            signedDnDist = 9999f;
            if (damCrestXZ == null || damCrestXZ.Length < 2) return false;

            Vector2 p = new Vector2(wx, wz);
            float bestDistSq = float.MaxValue;
            float bestSigned = 9999f;
            float bestAxialUnclamped = -1f;
            float cumLen = 0f;

            for (int i = 0; i < damCrestXZ.Length - 1; i++)
            {
                Vector2 a = damCrestXZ[i];
                Vector2 b = damCrestXZ[i + 1];
                Vector2 ab = b - a;
                float lenSq = ab.sqrMagnitude;
                if (lenSq < 1e-4f) continue;

                float segLen = Mathf.Sqrt(lenSq);
                float tUnclamped = Vector2.Dot(p - a, ab) / lenSq;
                float tClamped = Mathf.Clamp01(tUnclamped);
                Vector2 closest = a + ab * tClamped;
                Vector2 diff = p - closest;
                float dSq = diff.sqrMagnitude;
                if (dSq < bestDistSq)
                {
                    bestDistSq = dSq;
                    Vector2 tang = ab / segLen;
                    Vector2 dn = new Vector2(tang.y, -tang.x); // SW downstream normal
                    bestSigned = Vector2.Dot(diff, dn);
                    bestAxialUnclamped = cumLen + tUnclamped * segLen;
                }
                cumLen += segLen;
            }

            // P0 fix: reject points whose unclamped axial projection falls outside [0, totalLen]
            // (prevents carving the -140.94m SE karst mountain chasm and -56.4m QL279 highway drop!).
            if (cumLen <= 1e-4f || bestAxialUnclamped < 0f || bestAxialUnclamped > cumLen)
            {
                return false;
            }

            signedDnDist = bestSigned;
            return bestDistSq < 160.0f * 160.0f;
        }

        private static void RebindTransientVertexColorMaterials(GameObject root, Material persistedVertexColorMat)
        {
            if (root == null || persistedVertexColorMat == null) return;
            MeshRenderer[] renderers = root.GetComponentsInChildren<MeshRenderer>(includeInactive: true);
            for (int i = 0; i < renderers.Length; i++)
            {
                Material m = renderers[i].sharedMaterial;
                if (m != null && !AssetDatabase.Contains(m))
                {
                    renderers[i].sharedMaterial = persistedVertexColorMat;
                }
            }
        }

        private static bool IsPointInsidePolygon2D(Vector2 pt, Vector2[] poly)
        {
            bool inside = false;
            for (int i = 0, j = poly.Length - 1; i < poly.Length; j = i++)
            {
                if (((poly[i].y > pt.y) != (poly[j].y > pt.y)) &&
                    (pt.x < (poly[j].x - poly[i].x) * (pt.y - poly[i].y) / (poly[j].y - poly[i].y + 1e-6f) + poly[i].x))
                {
                    inside = !inside;
                }
            }
            return inside;
        }

        private static Mesh BuildSingleCoreTerrainTileMesh(
            WorldHeightSampler sampler,
            int tx,
            int tz,
            int tilesX,
            int tilesZ,
            int vertsPerTile,
            string meshName)
        {
            float totalCellsX = tilesX * (vertsPerTile - 1);
            float totalCellsZ = tilesZ * (vertsPerTile - 1);
            float halfW = sampler.WorldWidthM * 0.5f;
            float halfD = sampler.WorldDepthM * 0.5f;

            Vector3[] verts = new Vector3[vertsPerTile * vertsPerTile];
            Vector3[] norms = new Vector3[vertsPerTile * vertsPerTile];
            Color32[] cols  = new Color32[vertsPerTile * vertsPerTile];
            int[] tris = new int[(vertsPerTile - 1) * (vertsPerTile - 1) * 6];

            int startSampleX = tx * (vertsPerTile - 1);
            int startSampleZ = tz * (vertsPerTile - 1);

            for (int rz = 0; rz < vertsPerTile; rz++)
            {
                float gz = (startSampleZ + rz) / totalCellsZ;
                float wz = -halfD + gz * sampler.WorldDepthM;
                for (int cx = 0; cx < vertsPerTile; cx++)
                {
                    float gx = (startSampleX + cx) / totalCellsX;
                    float wx = -halfW + gx * sampler.WorldWidthM;
                    float wy = sampler.SampleTerrainHeight(wx, wz);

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
                    tris[ti++] = i00; tris[ti++] = i01; tris[ti++] = i11;
                    tris[ti++] = i00; tris[ti++] = i11; tris[ti++] = i10;
                }
            }

            Mesh tileMesh = new Mesh { name = meshName };
            tileMesh.SetVertices(verts);
            tileMesh.SetNormals(norms);
            tileMesh.SetColors(cols);
            tileMesh.SetTriangles(tris, 0, calculateBounds: true);
            return SaveGeneratedMesh(tileMesh, tileMesh.name);
        }

        private static void BuildCoreTerrainMeshTiles(
            WorldHeightSampler sampler,
            Material mat,
            Transform parent)
        {
            const int tilesX = 4;
            const int tilesZ = 4;
            // Per-tile LODGroup: LOD0 = full 129x129 (513x513 1:1 foreground silhouette),
            // LOD1 = 65x65 (257x257 mid-ground + MeshCollider -> 4x smaller physics data!),
            // LOD2 = 33x33 (129x129 distant hills -> 16x fewer distant terrain tris, never culled!).
            for (int tz = 0; tz < tilesZ; tz++)
            {
                for (int tx = 0; tx < tilesX; tx++)
                {
                    Mesh lod0Mesh = BuildSingleCoreTerrainTileMesh(sampler, tx, tz, tilesX, tilesZ, 129, $"CoreTerrain_{tx}_{tz}_Mesh");
                    Mesh lod1Mesh = BuildSingleCoreTerrainTileMesh(sampler, tx, tz, tilesX, tilesZ, 65,  $"CoreTerrain_{tx}_{tz}_LOD1_Mesh");
                    Mesh lod2Mesh = BuildSingleCoreTerrainTileMesh(sampler, tx, tz, tilesX, tilesZ, 33,  $"CoreTerrain_{tx}_{tz}_LOD2_Mesh");

                    GameObject tileRoot = new GameObject($"CoreTerrainTile_{tx}_{tz}");
                    tileRoot.transform.SetParent(parent, worldPositionStays: false);
                    GameObjectUtility.SetStaticEditorFlags(
                        tileRoot,
                        StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);
                    tileRoot.AddComponent<MeshCollider>().sharedMesh = lod1Mesh;

                    GameObject go0 = SpawnStaticMeshObject($"CoreTerrainTile_{tx}_{tz}_LOD0", lod0Mesh, mat, tileRoot.transform, addCollider: false, castShadows: false);
                    GameObject go1 = SpawnStaticMeshObject($"CoreTerrainTile_{tx}_{tz}_LOD1", lod1Mesh, mat, tileRoot.transform, addCollider: false, castShadows: false);
                    GameObject go2 = SpawnStaticMeshObject($"CoreTerrainTile_{tx}_{tz}_LOD2", lod2Mesh, mat, tileRoot.transform, addCollider: false, castShadows: false);
                    // Exclude LOD children from StaticBatching so LODGroup switches cleanly without merging all 3 LODs
                    GameObjectUtility.SetStaticEditorFlags(go0, StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);
                    GameObjectUtility.SetStaticEditorFlags(go1, StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);
                    GameObjectUtility.SetStaticEditorFlags(go2, StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);

                    LODGroup lodGroup = tileRoot.AddComponent<LODGroup>();
                    lodGroup.SetLODs(new[]
                    {
                        new LOD(0.32f, new Renderer[] { go0.GetComponent<MeshRenderer>() }),
                        new LOD(0.14f, new Renderer[] { go1.GetComponent<MeshRenderer>() }),
                        new LOD(0.00f, new Renderer[] { go2.GetComponent<MeshRenderer>() })
                    });
                    lodGroup.RecalculateBounds();
                }
            }
        }

        private static Mesh BuildSeamlessSkirtMesh(WorldVectorsManifest manifest, byte[] skirtRawBytes, WorldHeightSampler coreSampler)
        {
            int res = Mathf.Max(65, manifest.meta.skirt_heightmap_res);
            ushort[] samples = new ushort[res * res];
            Buffer.BlockCopy(skirtRawBytes, 0, samples, 0, res * res * 2);

            int step = res >= 384 ? 3 : (res >= 200 ? 2 : 1);
            int outRes = (res - 1) / step + 1;

            float skirtW = manifest.meta.skirt_world_width_m;
            float skirtD = manifest.meta.skirt_world_depth_m;
            float halfSkirtW = skirtW * 0.5f;
            float halfSkirtD = skirtD * 0.5f;
            float halfCoreW = manifest.meta.world_width_m * 0.5f;
            float halfCoreD = manifest.meta.world_depth_m * 0.5f;
            float minElev = manifest.meta.skirt_elev_min_m;
            float spanElev = Mathf.Max(1f, manifest.meta.skirt_elev_max_m - minElev);
            float cellDx = skirtW / Mathf.Max(1, outRes - 1);
            float cellDz = skirtD / Mathf.Max(1, outRes - 1);
            // Tight 1-cell border weld only (compiled terrain_skirt.raw is already blended onto core; no -0.6m drop & no 140m double-blend!)
            float seamPinSpan = Mathf.Max(cellDx, cellDz) * 1.25f;

            Vector3[] verts = new Vector3[outRes * outRes];
            for (int r = 0; r < outRes; r++)
            {
                int srcR = Mathf.Min(res - 1, r * step);
                float v = srcR / (float)(res - 1);
                float wz = -halfSkirtD + v * skirtD;
                for (int c = 0; c < outRes; c++)
                {
                    int srcC = Mathf.Min(res - 1, c * step);
                    float u = srcC / (float)(res - 1);
                    float wx = -halfSkirtW + u * skirtW;
                    float skirtY = minElev + (samples[srcR * res + srcC] / 65535.0f) * spanElev;

                    float dxCore = Mathf.Max(0f, Mathf.Abs(wx) - halfCoreW);
                    float dzCore = Mathf.Max(0f, Mathf.Abs(wz) - halfCoreD);
                    float collarDist = Mathf.Max(dxCore, dzCore);
                    float wy;
                    if (collarDist <= 1e-3f)
                    {
                        wy = coreSampler.SampleTerrainHeight(
                            Mathf.Clamp(wx, -halfCoreW, halfCoreW),
                            Mathf.Clamp(wz, -halfCoreD, halfCoreD));
                    }
                    else if (collarDist < seamPinSpan)
                    {
                        float coreEdgeY = coreSampler.SampleTerrainHeight(
                            Mathf.Clamp(wx, -halfCoreW, halfCoreW),
                            Mathf.Clamp(wz, -halfCoreD, halfCoreD));
                        float tPin = Mathf.SmoothStep(0f, 1f, collarDist / seamPinSpan);
                        wy = Mathf.Lerp(coreEdgeY, skirtY, tPin);
                    }
                    else
                    {
                        wy = skirtY;
                    }
                    verts[r * outRes + c] = new Vector3(wx, wy, wz);
                }
            }

            // Exact per-axis central finite-difference normals (2*dx, 2*dz) — eliminates 1.24x non-square Z normal distortion!
            Vector3[] norms = new Vector3[outRes * outRes];
            Color32[] cols  = new Color32[outRes * outRes];
            for (int r = 0; r < outRes; r++)
            {
                int rD = Mathf.Max(0, r - 1), rU = Mathf.Min(outRes - 1, r + 1);
                float dzSpan = Mathf.Max(1e-4f, (rU - rD) * cellDz);
                for (int c = 0; c < outRes; c++)
                {
                    int cL = Mathf.Max(0, c - 1), cR = Mathf.Min(outRes - 1, c + 1);
                    float dxSpan = Mathf.Max(1e-4f, (cR - cL) * cellDx);
                    float hL = verts[r * outRes + cL].y, hR = verts[r * outRes + cR].y;
                    float hD = verts[rD * outRes + c].y, hU = verts[rU * outRes + c].y;
                    float dhdx = (hR - hL) / dxSpan;
                    float dhdz = (hU - hD) / dzSpan;
                    norms[r * outRes + c] = new Vector3(-dhdx, 1.0f, -dhdz).normalized;
                    cols[r * outRes + c] = new Color32(255, 255, 255, 255);
                }
            }

            List<int> tris = new List<int>((outRes - 1) * (outRes - 1) * 6);
            for (int r = 0; r < outRes - 1; r++)
            {
                for (int c = 0; c < outRes - 1; c++)
                {
                    int i00 = r * outRes + c;
                    Vector3 center = (verts[i00] + verts[i00 + outRes + 1]) * 0.5f;
                    // Cut out interior well inside core [-720..720, -560..560] to prevent overlap
                    if (Mathf.Abs(center.x) < halfCoreW - 18f && Mathf.Abs(center.z) < halfCoreD - 18f)
                    {
                        continue;
                    }
                    int i10 = i00 + 1;
                    int i01 = i00 + outRes;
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

        private static Mesh CompactIndexedWaterMesh(string meshName, Vector3[] srcVerts, Vector3[] srcNorms, List<int> srcTris)
        {
            Dictionary<int, int> remap = new Dictionary<int, int>(srcTris.Count / 2);
            List<Vector3> outVerts = new List<Vector3>(srcTris.Count / 2);
            List<Vector3> outNorms = new List<Vector3>(srcTris.Count / 2);
            int[] outTris = new int[srcTris.Count];

            for (int i = 0; i < srcTris.Count; i++)
            {
                int oldIdx = srcTris[i];
                if (!remap.TryGetValue(oldIdx, out int newIdx))
                {
                    newIdx = outVerts.Count;
                    remap[oldIdx] = newIdx;
                    outVerts.Add(srcVerts[oldIdx]);
                    outNorms.Add(srcNorms[oldIdx]);
                }
                outTris[i] = newIdx;
            }

            Mesh mesh = new Mesh { name = meshName };
            if (outVerts.Count > 65000) mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(outVerts);
            mesh.SetNormals(outNorms);
            mesh.SetTriangles(outTris, 0, calculateBounds: true);
            return SaveGeneratedMesh(mesh, mesh.name);
        }

        private static float SampleWaterCornerSignedDepth(
            Vector3 p,
            float halfW,
            float halfD,
            WorldVectorsManifest manifest,
            Texture2D bathyTex,
            bool isReservoir,
            Vector2[] damWaterproofXZ)
        {
            if (Mathf.Abs(p.x) <= halfW && Mathf.Abs(p.z) <= halfD && bathyTex != null)
            {
                float u = (p.x + halfW) / manifest.meta.world_width_m;
                float v = (p.z + halfD) / manifest.meta.world_depth_m;
                Color sample = bathyTex.GetPixelBilinear(u, v);
                float rawCh = isReservoir ? sample.r : sample.g;
                return rawCh * 30.0f - 4.0f;
            }
            float signedUp = WorldHeightSampler.SignedUpstreamDistFromPolyline(p.x, p.z, damWaterproofXZ);
            if (isReservoir)
            {
                return signedUp > 20.0f ? 14.0f : -4.0f;
            }
            return (signedUp < -220.0f && p.x < -280f) ? 6.0f : -4.0f;
        }

        private static void BuildBoundedWaterSurface(
            string name,
            WorldVectorsManifest manifest,
            Texture2D bathyTex,
            Texture2D bathySmoothTex,
            Texture2D waterNormalGradTex,
            Texture2D waterStaticMasksTex,
            Texture2D submergedPebbleTex,
            float surfaceY,
            bool isReservoir,
            Transform parent,
            Vector2[] damWaterproofXZ = null)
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
            float[] cornerDepths = new float[verts.Length];
            for (int r = 0; r <= gridZ; r++)
            {
                float wz = Mathf.Lerp(minZ, maxZ, r / (float)gridZ);
                for (int c = 0; c <= gridX; c++)
                {
                    float wx = Mathf.Lerp(minX, maxX, c / (float)gridX);
                    int idx = r * (gridX + 1) + c;
                    verts[idx] = new Vector3(wx, surfaceY, wz);
                    norms[idx] = Vector3.up;
                    cornerDepths[idx] = SampleWaterCornerSignedDepth(verts[idx], halfW, halfD, manifest, bathyTex, isReservoir, damWaterproofXZ);
                }
            }

            List<int> deepOpaqueTris = new List<int>(gridX * gridZ * 4);
            List<int> shallowTransTris = new List<int>(gridX * gridZ * 2);
            for (int r = 0; r < gridZ; r++)
            {
                for (int c = 0; c < gridX; c++)
                {
                    int i00 = r * (gridX + 1) + c;
                    int i10 = i00 + 1;
                    int i01 = i00 + (gridX + 1);
                    int i11 = i01 + 1;

                    Vector3 mid = (verts[i00] + verts[i11]) * 0.5f;
                    float midDepth = SampleWaterCornerSignedDepth(mid, halfW, halfD, manifest, bathyTex, isReservoir, damWaterproofXZ);
                    if (midDepth <= -0.5f) continue;

                    float minCornerDepth = Mathf.Min(
                        Mathf.Min(cornerDepths[i00], cornerDepths[i10]),
                        Mathf.Min(cornerDepths[i01], cornerDepths[i11]));
                    float shoalMask = FreeGuyTerrainAndWaterBaker.EvaluateSlackwaterShoalEnvelope(mid.x, mid.z, isReservoir);

                    if (minCornerDepth >= 4.5f && shoalMask < 0.01f)
                    {
                        deepOpaqueTris.Add(i00); deepOpaqueTris.Add(i01); deepOpaqueTris.Add(i11);
                        deepOpaqueTris.Add(i00); deepOpaqueTris.Add(i11); deepOpaqueTris.Add(i10);
                    }
                    else
                    {
                        shallowTransTris.Add(i00); shallowTransTris.Add(i01); shallowTransTris.Add(i11);
                        shallowTransTris.Add(i00); shallowTransTris.Add(i11); shallowTransTris.Add(i10);
                    }
                }
            }

            Vector4 worldBoundsVec = new Vector4(
                manifest.meta.world_width_m,
                manifest.meta.world_depth_m,
                -halfW,
                -halfD);

            void BindWaterTextures(Material m)
            {
                m.SetTexture("_BathymetryFlow", bathySmoothTex != null ? bathySmoothTex : bathyTex);
                m.SetTexture("_WaterNormalGradLUT", waterNormalGradTex);
                m.SetTexture("_WaterStaticMasks", waterStaticMasksTex);
                m.SetTexture("_SubmergedPebbleBed", submergedPebbleTex);
                m.SetFloat("_IsReservoir", isReservoir ? 1.0f : 0.0f);
                m.SetFloat("_WaterLutsReady", (bathySmoothTex != null && waterNormalGradTex != null && waterStaticMasksTex != null) ? 1.0f : 0.0f);
                m.SetVector("_WorldBounds", worldBoundsVec);
            }

            if (deepOpaqueTris.Count > 0)
            {
                Mesh deepMesh = CompactIndexedWaterMesh($"{name}_DeepOpaque_Mesh", verts, norms, deepOpaqueTris);
                Material deepMat = CreateAndSaveMaterial(
                    $"{GeneratedDir}/Mat_{name}_DeepOpaque.mat",
                    "FreeGuy/GhibliWaterDeepOpaque",
                    BindWaterTextures);
                SpawnStaticMeshObject($"{name}_DeepOpaque", deepMesh, deepMat, parent, addCollider: false, castShadows: false);
            }

            if (shallowTransTris.Count > 0)
            {
                Mesh shallowMesh = CompactIndexedWaterMesh($"{name}_Mesh", verts, norms, shallowTransTris);
                Material shallowMat = CreateAndSaveMaterial(
                    $"{GeneratedDir}/Mat_{name}.mat",
                    "FreeGuy/GhibliWaterBeerLambert",
                    BindWaterTextures);
                SpawnStaticMeshObject(name, shallowMesh, shallowMat, parent, addCollider: false, castShadows: false);
            }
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

            // 1b. Warm sandstone cobble surrounds around the 5 Foothill Craft Courtyard pavilions, Watermill Sawmill, Hào Nam Shore Plaza & SE Dam Overlook
            (float wx, float wz, float radM)[] craftCobblePads =
            {
                (-609.0f, -261.5f, 8.2f),
                (-586.5f, -264.5f, 9.2f),
                (-581.0f, -243.5f, 8.2f),
                (-608.5f, -244.0f, 7.5f),
                (-601.5f, -253.5f, 7.5f),
                (-489.5f, -384.5f, 8.5f),
                (-263.5f,  285.5f, 9.8f),
                ( 418.4f, -249.0f, 10.5f)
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

            // 1c. Studio Ghibli Two-Track Sandy Country Lanes with Green Clover Center Strip (C1 Catmull-Rom resampled!)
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
                const int laneSubSteps = 6;
                for (int i = 0; i < poly.Length - 1; i++)
                {
                    Vector2 p0 = poly[Mathf.Max(0, i - 1)];
                    Vector2 p1 = poly[i];
                    Vector2 p2 = poly[i + 1];
                    Vector2 p3 = poly[Mathf.Min(poly.Length - 1, i + 2)];
                    if (i == 0) p0 = p1 + (p1 - p2);
                    if (i == poly.Length - 2) p3 = p2 + (p2 - p1);
                    for (int s = 0; s < laneSubSteps; s++)
                    {
                        Vector2 sa = EvaluateCentripetalCatmullRom2D(p0, p1, p2, p3, s / (float)laneSubSteps);
                        Vector2 sb = EvaluateCentripetalCatmullRom2D(p0, p1, p2, p3, (s + 1) / (float)laneSubSteps);
                        PaintRuttedCountrySegment(sa, sb, rutOffsetM: 1.05f, rutHalfWidthM: 0.62f, checkDry: true);
                    }
                }
            }

            // 2. All 5 road splines — 2048x2048 C1 Centripetal Catmull-Rom / Bezier Resampled Ribbons with Crisp Cream Center Dashes!
            if (manifest.roads != null)
            {
                foreach (RoadSplineManifest road in manifest.roads)
                {
                    if (road.knots == null || road.knots.Length < 2) continue;
                    bool isRuralCountryRoad = road.width_m <= 6.2f;
                    float halfCarriage = road.width_m * 0.5f;
                    float outerHalf = halfCarriage + 2.6f;

                    int nKnots = road.knots.Length;
                    const int c1SubSteps = 8;
                    List<(Vector2 a, Vector2 b, float st0, float st1)> c1Segments = new List<(Vector2, Vector2, float, float)>(nKnots * c1SubSteps);
                    float runningStationM = road.knots[0].station_m;

                    for (int i = 0; i < nKnots - 1; i++)
                    {
                        SplineKnot3D k0 = road.knots[i];
                        SplineKnot3D k1 = road.knots[i + 1];

                        Vector2 p1 = new Vector2(k0.x, k0.z);
                        Vector2 p2 = new Vector2(k1.x, k1.z);
                        Vector2 p0 = i > 0 ? new Vector2(road.knots[i - 1].x, road.knots[i - 1].z) : (p1 + (p1 - p2));
                        Vector2 p3 = (i + 2 < nKnots) ? new Vector2(road.knots[i + 2].x, road.knots[i + 2].z) : (p2 + (p2 - p1));

                        bool skipDeckSpan = k0.on_deck && k1.on_deck;
                        for (int s = 0; s < c1SubSteps; s++)
                        {
                            float u0 = s / (float)c1SubSteps;
                            float u1 = (s + 1) / (float)c1SubSteps;
                            Vector2 sa = EvaluateCentripetalCatmullRom2D(p0, p1, p2, p3, u0);
                            Vector2 sb = EvaluateCentripetalCatmullRom2D(p0, p1, p2, p3, u1);
                            float segLen = Vector2.Distance(sa, sb);
                            float nextStationM = runningStationM + segLen;
                            if (!skipDeckSpan && segLen > 1e-3f)
                            {
                                if (isRuralCountryRoad)
                                {
                                    PaintRuttedCountrySegment(sa, sb, rutOffsetM: 1.24f, rutHalfWidthM: 0.72f, checkDry: false);
                                }
                                else
                                {
                                    c1Segments.Add((sa, sb, runningStationM, nextStationM));
                                }
                            }
                            runningStationM = nextStationM;
                        }
                    }

                    if (c1Segments.Count == 0) continue;

                    // Compute global AABB per road & evaluate exact minimum distance to the C1-smoothed spline (zero overlap seams at sub-knots!)
                    float rMinX = float.MaxValue, rMaxX = float.MinValue;
                    float rMinZ = float.MaxValue, rMaxZ = float.MinValue;
                    for (int s = 0; s < c1Segments.Count; s++)
                    {
                        var seg = c1Segments[s];
                        rMinX = Mathf.Min(rMinX, Mathf.Min(seg.a.x, seg.b.x));
                        rMaxX = Mathf.Max(rMaxX, Mathf.Max(seg.a.x, seg.b.x));
                        rMinZ = Mathf.Min(rMinZ, Mathf.Min(seg.a.y, seg.b.y));
                        rMaxZ = Mathf.Max(rMaxZ, Mathf.Max(seg.a.y, seg.b.y));
                    }

                    // Spatial bucket along Z rows for fast exact C1 distance evaluation
                    int gx0 = Mathf.Max(0, Mathf.FloorToInt((rMinX - outerHalf - 1.2f + halfW) / mPerPxX));
                    int gx1 = Mathf.Min(res - 1, Mathf.CeilToInt((rMaxX + outerHalf + 1.2f + halfW) / mPerPxX));
                    int gy0 = Mathf.Max(0, Mathf.FloorToInt((rMinZ - outerHalf - 1.2f + halfD) / mPerPxZ));
                    int gy1 = Mathf.Min(res - 1, Mathf.CeilToInt((rMaxZ + outerHalf + 1.2f + halfD) / mPerPxZ));

                    for (int py = gy0; py <= gy1; py++)
                    {
                        float wz = -halfD + (py + 0.5f) * mPerPxZ;
                        // Filter active C1 sub-segments within Z band of row py
                        int rowMinPx = gx1 + 1;
                        int rowMaxPx = gx0 - 1;
                        List<int> rowSegs = new List<int>(16);
                        for (int s = 0; s < c1Segments.Count; s++)
                        {
                            var seg = c1Segments[s];
                            float sMinZ = Mathf.Min(seg.a.y, seg.b.y) - outerHalf - 0.8f;
                            float sMaxZ = Mathf.Max(seg.a.y, seg.b.y) + outerHalf + 0.8f;
                            if (wz < sMinZ || wz > sMaxZ) continue;
                            rowSegs.Add(s);
                            int sx0 = Mathf.FloorToInt((Mathf.Min(seg.a.x, seg.b.x) - outerHalf - 0.8f + halfW) / mPerPxX);
                            int sx1 = Mathf.CeilToInt((Mathf.Max(seg.a.x, seg.b.x) + outerHalf + 0.8f + halfW) / mPerPxX);
                            if (sx0 < rowMinPx) rowMinPx = sx0;
                            if (sx1 > rowMaxPx) rowMaxPx = sx1;
                        }
                        if (rowSegs.Count == 0) continue;

                        rowMinPx = Mathf.Max(gx0, rowMinPx);
                        rowMaxPx = Mathf.Min(gx1, rowMaxPx);

                        for (int px = rowMinPx; px <= rowMaxPx; px++)
                        {
                            float wx = -halfW + (px + 0.5f) * mPerPxX;
                            Vector2 p = new Vector2(wx, wz);

                            float bestDistSq = (outerHalf + 0.8f) * (outerHalf + 0.8f);
                            float bestStation = 0f;
                            bool hit = false;

                            for (int k = 0; k < rowSegs.Count; k++)
                            {
                                var seg = c1Segments[rowSegs[k]];
                                Vector2 ab = seg.b - seg.a;
                                float lenSq = Mathf.Max(1e-5f, ab.sqrMagnitude);
                                float t = Mathf.Clamp01(Vector2.Dot(p - seg.a, ab) / lenSq);
                                Vector2 closest = seg.a + ab * t;
                                float dSq = (p - closest).sqrMagnitude;
                                if (dSq < bestDistSq)
                                {
                                    bestDistSq = dSq;
                                    bestStation = Mathf.Lerp(seg.st0, seg.st1, t);
                                    hit = true;
                                }
                            }

                            if (!hit) continue;
                            float dist = Mathf.Sqrt(bestDistSq);
                            if (dist > outerHalf) continue;

                            if (dist <= halfCarriage + 0.35f)
                            {
                                // Anti-aliased shoulder-to-carriageway blend + crisp anti-aliased cream center dashes & edge stripes!
                                float asphEdge = 1f - Mathf.SmoothStep(halfCarriage - 0.35f, halfCarriage + 0.35f, dist);
                                float shBase = 1f - Mathf.SmoothStep(halfCarriage, outerHalf, dist);
                                if (shBase > 0.01f && asphEdge < 0.99f)
                                {
                                    BlendPixel(px, py, colShoulder, shBase * 0.85f);
                                }

                                Color32 surfaceCol = colAsphalt;
                                if (road.width_m >= 6.5f)
                                {
                                    // Crisp anti-aliased cream center dashes (11m period, 5.6m mark)
                                    float cyc = bestStation - Mathf.Floor(bestStation / 11.0f) * 11.0f;
                                    float dashAlong = (1f - Mathf.SmoothStep(5.15f, 5.75f, cyc)) * Mathf.SmoothStep(0.0f, 0.45f, cyc);
                                    float dashAcross = 1f - Mathf.SmoothStep(0.16f, 0.38f, dist);
                                    float dashMask = dashAlong * dashAcross;

                                    // Subtle cream outer carriageway edge lines on >= 7.0m arterial highways
                                    float edgeMask = 0f;
                                    if (road.width_m >= 7.0f)
                                    {
                                        float dEdge = Mathf.Abs(dist - (halfCarriage - 0.48f));
                                        edgeMask = (1f - Mathf.SmoothStep(0.10f, 0.30f, dEdge)) * 0.72f;
                                    }

                                    float creamBlend = Mathf.Clamp01(Mathf.Max(dashMask, edgeMask));
                                    if (creamBlend > 0.01f)
                                    {
                                        surfaceCol = Color32.Lerp(colAsphalt, colCream, creamBlend);
                                    }
                                }
                                BlendPixel(px, py, surfaceCol, 0.97f * asphEdge);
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

            Texture2D tex = new Texture2D(res, res, TextureFormat.RGBA32, mipChain: true);
            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: true, makeNoLongerReadable: false);
            File.WriteAllBytes(outPngPath, tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
        }

        private static GameObject BuildAndSaveVillagerHumanoidPrefab(Material sharedGlbMat)
        {
            string prefabPath = $"{GeneratedPrefabsDir}/VillagerHumanoid.prefab";
            AssetDatabase.DeleteAsset(prefabPath);

            GameObject baseInst = InstantiateImportedGlbPrefab(
                "Assets/_FreeGuy/Art/Models/character_ghibli_villager_base.glb",
                null,
                sharedGlbMat,
                "M3_VillagerBase");
            GameObject propsPackInst = InstantiateImportedGlbPrefab(
                "Assets/_FreeGuy/Art/Models/character_headgear_props_pack.glb",
                null,
                sharedGlbMat,
                "M3_HeadgearProps");

            GameObject root = GhibliHumanoidMeshSynthesizer.CreateHumanoidRoot(
                "VillagerHumanoid",
                sharedGlbMat,
                SaveGeneratedMesh,
                baseInst,
                propsPackInst);

            if (propsPackInst != null)
            {
                UnityEngine.Object.DestroyImmediate(propsPackInst);
            }

            GameObject saved = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
            UnityEngine.Object.DestroyImmediate(root);
            return saved;
        }

        private static GameObject SaveGlbPrefab(string fileName, string glbAssetPath, Material sharedGlbMat, string meshPrefix)
        {
            string prefabPath = $"{GeneratedPrefabsDir}/{fileName}";
            AssetDatabase.DeleteAsset(prefabPath);

            GameObject inst = InstantiateImportedGlbPrefab(glbAssetPath, null, sharedGlbMat, meshPrefix);
            if (inst == null) return null;

            inst.name = Path.GetFileNameWithoutExtension(fileName);
            GameObject saved = PrefabUtility.SaveAsPrefabAsset(inst, prefabPath);
            UnityEngine.Object.DestroyImmediate(inst);
            return saved;
        }

        /// <summary>
        /// Instantiates a Blender-exported .glb prefab asset, clones &amp; persists every extracted
        /// <see cref="Mesh"/> into <c>GeneratedBundle/Meshes/*.asset</c> (preserving WebGL durability when
        /// Art/ sources change or are excluded), and binds the URP SRP-Batcher material cleanly.
        /// </summary>
        private static GameObject InstantiateImportedGlbPrefab(
            string glbPath,
            Transform parent,
            Material sharedGlbMat,
            string meshPrefix)
        {
            GameObject srcAsset = AssetDatabase.LoadAssetAtPath<GameObject>(glbPath);
            if (srcAsset == null)
            {
                Debug.LogWarning($"[FreeGuyRegionImporter] Missing .glb prefab asset at '{glbPath}'.");
                return null;
            }

            GameObject inst = UnityEngine.Object.Instantiate(srcAsset, parent, worldPositionStays: false);
            inst.name = Path.GetFileNameWithoutExtension(glbPath);

            Dictionary<Mesh, Mesh> savedBySrcMesh = new Dictionary<Mesh, Mesh>(32);
            int counter = 0;

            MeshFilter[] filters = inst.GetComponentsInChildren<MeshFilter>(includeInactive: true);
            for (int i = 0; i < filters.Length; i++)
            {
                MeshFilter mf = filters[i];
                if (mf == null || mf.sharedMesh == null) continue;
                Mesh srcMesh = mf.sharedMesh;
                if (!savedBySrcMesh.TryGetValue(srcMesh, out Mesh persisted))
                {
                    Mesh clone = UnityEngine.Object.Instantiate(srcMesh);
                    string safeNode = SanitizeAssetToken(mf.gameObject.name);
                    string assetName = $"{meshPrefix}_{counter++}_{safeNode}";
                    clone.name = assetName;
                    persisted = SaveGeneratedMesh(clone, assetName);
                    savedBySrcMesh[srcMesh] = persisted;
                }
                mf.sharedMesh = persisted;
            }

            SkinnedMeshRenderer[] skinned = inst.GetComponentsInChildren<SkinnedMeshRenderer>(includeInactive: true);
            for (int i = 0; i < skinned.Length; i++)
            {
                SkinnedMeshRenderer smr = skinned[i];
                if (smr == null || smr.sharedMesh == null) continue;
                Mesh srcMesh = smr.sharedMesh;
                if (!savedBySrcMesh.TryGetValue(srcMesh, out Mesh persisted))
                {
                    Mesh clone = UnityEngine.Object.Instantiate(srcMesh);
                    string safeNode = SanitizeAssetToken(smr.gameObject.name);
                    string assetName = $"{meshPrefix}_Skinned_{counter++}_{safeNode}";
                    clone.name = assetName;
                    persisted = SaveGeneratedMesh(clone, assetName);
                    savedBySrcMesh[srcMesh] = persisted;
                }
                smr.sharedMesh = persisted;
            }

            if (sharedGlbMat != null)
            {
                SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(inst, sharedGlbMat);
            }
            return inst;
        }

        private static string SanitizeAssetToken(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "Node";
            char[] buf = new char[raw.Length];
            for (int i = 0; i < raw.Length; i++)
            {
                char ch = raw[i];
                buf[i] = char.IsLetterOrDigit(ch) || ch == '_' || ch == '-' ? ch : '_';
            }
            return new string(buf);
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
            if (mesh != null)
            {
                mesh.Optimize();
                MeshUtility.SetMeshCompression(mesh, ModelImporterMeshCompression.Medium);
            }
            string path = $"{GeneratedMeshesDir}/{assetName}.asset";
            AssetDatabase.DeleteAsset(path);
            AssetDatabase.CreateAsset(mesh, path);
            return mesh;
        }

        private static void MarkStaticLandmarkGlbChildren(
            GameObject landmarksRoot,
            List<Transform> tainterGatePivots,
            List<Transform> waterwheelRotors,
            List<Transform> floatingTransforms)
        {
            if (landmarksRoot == null) return;
            HashSet<Transform> dynamicSubtrees = new HashSet<Transform>();
            if (tainterGatePivots != null)
            {
                for (int i = 0; i < tainterGatePivots.Count; i++)
                {
                    if (tainterGatePivots[i] != null) dynamicSubtrees.Add(tainterGatePivots[i]);
                }
            }
            if (waterwheelRotors != null)
            {
                for (int i = 0; i < waterwheelRotors.Count; i++)
                {
                    if (waterwheelRotors[i] != null) dynamicSubtrees.Add(waterwheelRotors[i]);
                }
            }
            if (floatingTransforms != null)
            {
                for (int i = 0; i < floatingTransforms.Count; i++)
                {
                    if (floatingTransforms[i] != null) dynamicSubtrees.Add(floatingTransforms[i]);
                }
            }

            MeshRenderer[] renderers = landmarksRoot.GetComponentsInChildren<MeshRenderer>(includeInactive: true);
            for (int i = 0; i < renderers.Length; i++)
            {
                MeshRenderer mr = renderers[i];
                if (mr == null) continue;
                GameObject go = mr.gameObject;
                if (GameObjectUtility.GetStaticEditorFlags(go) != 0) continue;

                // Skip any animated mechanical pivot, cutaway roof, floating pier/village, or rotor
                bool isDynamic = false;
                Transform cur = go.transform;
                while (cur != null && cur != landmarksRoot.transform)
                {
                    if (dynamicSubtrees.Contains(cur))
                    {
                        isDynamic = true;
                        break;
                    }
                    string n = cur.name;
                    if (n.IndexOf("Rotor", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Gate", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Pivot", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Cutaway", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Roof", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Saw", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Hammer", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Bellows", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Crank", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Crane", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Hook", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Float", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Sampan", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Boat", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Waterwheel", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Sluice", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Shaft", StringComparison.OrdinalIgnoreCase) >= 0
                        || n.IndexOf("Flag", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        isDynamic = true;
                        break;
                    }
                    cur = cur.parent;
                }
                if (isDynamic) continue;

                Material mat = mr.sharedMaterial;
                bool isTransparent = mat != null && mat.renderQueue >= (int)RenderQueue.Transparent - 100;
                StaticEditorFlags flags = isTransparent
                    ? StaticEditorFlags.OccludeeStatic
                    : (StaticEditorFlags.BatchingStatic | StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);
                GameObjectUtility.SetStaticEditorFlags(go, flags);
            }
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
            bool isTransparent = mat != null && mat.renderQueue >= (int)RenderQueue.Transparent - 100;
            StaticEditorFlags staticFlags = isTransparent
                ? StaticEditorFlags.OccludeeStatic
                : (StaticEditorFlags.BatchingStatic | StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);
            GameObjectUtility.SetStaticEditorFlags(go, staticFlags);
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

        private static readonly string[] SmallInteriorShadowExcludedSubstrings =
        {
            "SawFeedPawl",
            "SawPitmanRod",
            "SawRatchetWheel",
            "SawZCrankWheel",
            "SawLogCarriage",
            "SawPinionCountershaft",
            "TripHammerHelve",
            "ForgeCamShaft",
            "HearthEmberCore",
            "HotIronBillet",
            "BellowsLeftPitmanRod",
            "BellowsRightPitmanRod",
            "BellowsRightLeaf",
            "BellowsRightAccordion",
            "BellowsLeftLeaf",
            "BellowsLeftAccordion",
            "SluiceHandwheel",
            "LanternPivot",
            "HookBlock",
            "FrancisRotor",
            "PowerhouseTurbineHallInterior"
        };

        private static void DisableInteriorSmallPartShadows(GameObject root)
        {
            if (root == null) return;
            MeshRenderer[] renderers = root.GetComponentsInChildren<MeshRenderer>(includeInactive: true);
            for (int i = 0; i < renderers.Length; i++)
            {
                MeshRenderer mr = renderers[i];
                if (mr == null || mr.shadowCastingMode == ShadowCastingMode.Off) continue;
                string objName = mr.gameObject.name;
                for (int k = 0; k < SmallInteriorShadowExcludedSubstrings.Length; k++)
                {
                    if (objName.IndexOf(SmallInteriorShadowExcludedSubstrings[k], StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        mr.shadowCastingMode = ShadowCastingMode.Off;
                        break;
                    }
                }
            }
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

        private static Vector2 EvaluateCentripetalCatmullRom2D(Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, float u)
        {
            const float alpha = 0.5f;
            float t0 = 0f;
            float t1 = t0 + Mathf.Pow(Mathf.Max(1e-4f, (p1 - p0).sqrMagnitude), 0.5f * alpha);
            float t2 = t1 + Mathf.Pow(Mathf.Max(1e-4f, (p2 - p1).sqrMagnitude), 0.5f * alpha);
            float t3 = t2 + Mathf.Pow(Mathf.Max(1e-4f, (p3 - p2).sqrMagnitude), 0.5f * alpha);

            float t = Mathf.Lerp(t1, t2, Mathf.Clamp01(u));
            Vector2 a1 = ((t1 - t) / Mathf.Max(1e-5f, t1 - t0)) * p0 + ((t - t0) / Mathf.Max(1e-5f, t1 - t0)) * p1;
            Vector2 a2 = ((t2 - t) / Mathf.Max(1e-5f, t2 - t1)) * p1 + ((t - t1) / Mathf.Max(1e-5f, t2 - t1)) * p2;
            Vector2 a3 = ((t3 - t) / Mathf.Max(1e-5f, t3 - t2)) * p2 + ((t - t2) / Mathf.Max(1e-5f, t3 - t2)) * p3;

            Vector2 b1 = ((t2 - t) / Mathf.Max(1e-5f, t2 - t0)) * a1 + ((t - t0) / Mathf.Max(1e-5f, t2 - t0)) * a2;
            Vector2 b2 = ((t3 - t) / Mathf.Max(1e-5f, t3 - t1)) * a2 + ((t - t1) / Mathf.Max(1e-5f, t3 - t1)) * a3;

            return ((t2 - t) / Mathf.Max(1e-5f, t2 - t1)) * b1 + ((t - t1) / Mathf.Max(1e-5f, t2 - t1)) * b2;
        }

        private static void ConfigureDataMapTexture(
            string assetPath,
            bool linearData,
            bool readable,
            TextureImporterCompression compression = TextureImporterCompression.Uncompressed,
            int maxTextureSize = 2048,
            int anisoLevel = 8)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = !linearData;
            importer.isReadable = readable;
            importer.mipmapEnabled = true;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.maxTextureSize = maxTextureSize;
            importer.filterMode = FilterMode.Trilinear;
            importer.anisoLevel = Mathf.Max(1, anisoLevel);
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
            importer.mipMapBias = -0.35f;
            importer.alphaIsTransparency = false;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.maxTextureSize = 2048;
            importer.filterMode = FilterMode.Trilinear;
            importer.anisoLevel = 8;
            importer.textureCompression = TextureImporterCompression.CompressedHQ;
            importer.compressionQuality = 100;
            importer.SaveAndReimport();
        }

        private static void ConfigureNoiseLutTexture(string assetPath)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = false;
            importer.isReadable = false;
            importer.mipmapEnabled = true;
            importer.maxTextureSize = 512;
            importer.wrapMode = TextureWrapMode.Repeat;
            importer.filterMode = FilterMode.Trilinear;
            importer.anisoLevel = 4;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.SaveAndReimport();
        }

        private static void ConfigureNoMipLutTexture(
            string assetPath,
            TextureWrapMode wrapMode,
            TextureImporterCompression compression,
            int maxTextureSize)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = false;
            importer.isReadable = false;
            importer.mipmapEnabled = false;
            importer.wrapMode = wrapMode;
            importer.filterMode = FilterMode.Bilinear;
            importer.maxTextureSize = maxTextureSize;
            importer.textureCompression = compression;
            importer.SaveAndReimport();
        }

        private static void ConfigureSkyCathedralLutTexture(string assetPath)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = false;
            importer.isReadable = false;
            importer.mipmapEnabled = false;
            importer.wrapModeU = TextureWrapMode.Repeat;
            importer.wrapModeV = TextureWrapMode.Clamp;
            importer.filterMode = FilterMode.Bilinear;
            importer.maxTextureSize = 2048;
            importer.textureCompression = TextureImporterCompression.CompressedHQ;
            importer.compressionQuality = 100;
            importer.SaveAndReimport();
        }

        private static void ConfigureRepeatAlbedoTexture(string assetPath, int maxTextureSize)
        {
            TextureImporter importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) return;
            importer.sRGBTexture = true;
            importer.isReadable = false;
            importer.mipmapEnabled = true;
            importer.wrapMode = TextureWrapMode.Repeat;
            importer.filterMode = FilterMode.Trilinear;
            importer.anisoLevel = 4;
            importer.maxTextureSize = maxTextureSize;
            importer.textureCompression = TextureImporterCompression.Compressed;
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
