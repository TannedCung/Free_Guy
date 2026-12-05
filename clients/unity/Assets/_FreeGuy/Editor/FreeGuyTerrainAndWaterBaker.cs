using System;
using System.IO;
using System.Threading.Tasks;
using FreeGuy.Atmosphere;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Editor
{
    /// <summary>
    /// 100% CPU (-nographics headless safe) build-time LUT &amp; static terrain albedo baker for Na Hang.
    /// Mirrors GhibliTerrain.shader &amp; GhibliWaterCommon.hlsl math 1:1 so runtime fragment shaders drop
    /// 5 world-map taps + 12 FBM/Voronoi calls down to 1-2 taps with ZERO visual detail loss.
    /// </summary>
    internal static class FreeGuyTerrainAndWaterBaker
    {
        public static void BakePreBlurredBathymetry(string srcPngPath, string outPngPath)
        {
            if (!File.Exists(srcPngPath)) return;
            Texture2D src = new Texture2D(2, 2, TextureFormat.RGBA32, mipChain: false, linear: true);
            src.LoadImage(File.ReadAllBytes(srcPngPath));
            int w = src.width;
            int h = src.height;
            Color32[] pixels = src.GetPixels32();
            Color32[] outPx = new Color32[w * h];

            // Exact 5-tap smooth filter from GhibliWaterBeerLambert.shader:530-538:
            // (2*C + L + R + D + U) / 6 at offset 1.75 / 512.0
            float du = 1.75f / 512.0f;
            float dv = 1.75f / 512.0f;

            Parallel.For(0, h, py =>
            {
                float v = (py + 0.5f) / h;
                int row = py * w;
                for (int px = 0; px < w; px++)
                {
                    float u = (px + 0.5f) / w;
                    Vector4 c = SampleBilinearClamp(pixels, w, h, u, v);
                    Vector4 l = SampleBilinearClamp(pixels, w, h, Clamp(u - du, 0.001f, 0.999f), v);
                    Vector4 r = SampleBilinearClamp(pixels, w, h, Clamp(u + du, 0.001f, 0.999f), v);
                    Vector4 d = SampleBilinearClamp(pixels, w, h, u, Clamp(v - dv, 0.001f, 0.999f));
                    Vector4 up = SampleBilinearClamp(pixels, w, h, u, Clamp(v + dv, 0.001f, 0.999f));
                    Vector4 s = (c * 2.0f + l + r + d + up) / 6.0f;
                    outPx[row + px] = PackRgba32(s.x, s.y, s.z, s.w);
                }
            });

            Texture2D dst = new Texture2D(w, h, TextureFormat.RGBA32, mipChain: false, linear: true);
            dst.SetPixels32(outPx);
            dst.Apply(false, false);
            File.WriteAllBytes(outPngPath, dst.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(src);
            UnityEngine.Object.DestroyImmediate(dst);
        }

        public static void BakeWaterLuts(
            Color32[] noisePixels,
            int noiseRes,
            Color32[] voronoiPixels,
            int vorRes,
            WorldVectorsManifest manifest,
            WorldHeightSampler coreSampler,
            string outNormalGradPngPath,
            string outStaticMasksPngPath,
            string outPebbleBedPngPath)
        {
            // 1. 256x256 seamless periodic WaterNormalGradLUT (R=rA, G=0.5+(rA-rAx)*8, B=0.5+(rA-rAz)*8, A=voronoi)
            {
                const int res = 256;
                // Matches GhibliWaterCommon.hlsl: eps = 0.45 * 0.082 * 0.03125
                const float epsUV = 0.45f * 0.082f * 0.03125f;
                Color32[] outPx = new Color32[res * res];
                Parallel.For(0, res, py =>
                {
                    float v = (py + 0.5f) / res;
                    int row = py * res;
                    for (int px = 0; px < res; px++)
                    {
                        float u = (px + 0.5f) / res;
                        Vector4 c = SampleBilinearRepeat(noisePixels, noiseRes, u, v);
                        float rAx = SampleBilinearRepeat(noisePixels, noiseRes, u + epsUV, v).y;
                        float rAz = SampleBilinearRepeat(noisePixels, noiseRes, u, v + epsUV).y;
                        float dX = Clamp(0.5f + (c.y - rAx) * 8.0f, 0f, 1f);
                        float dZ = Clamp(0.5f + (c.y - rAz) * 8.0f, 0f, 1f);
                        outPx[row + px] = PackRgba32(c.y, dX, dZ, c.w);
                    }
                });
                WritePng(outNormalGradPngPath, res, res, outPx, linear: true);
            }

            // 2. 512x512 WaterStaticMasks (matches 512x512 bathymetry_flow 1:1; R=rapid, G=shoal, B=calm, A=lantern)
            {
                const int res = 512;
                float worldW = manifest.meta.world_width_m;
                float worldD = manifest.meta.world_depth_m;
                float halfW = worldW * 0.5f;
                float halfD = worldD * 0.5f;
                Color32[] outPx = new Color32[res * res];

                Parallel.For(0, res, py =>
                {
                    float wz = -halfD + ((py + 0.5f) / res) * worldD;
                    int row = py * res;
                    for (int px = 0; px < res; px++)
                    {
                        float wx = -halfW + ((px + 0.5f) / res) * worldW;
                        bool isRes = coreSampler.IsUpstreamOfDam(wx, wz);

                        float rapid = 0f;
                        if (!isRes)
                        {
                            float dPlunge = Dist2(wx, wz, -219.6f, -63.2f);
                            float dPowerhouse = Dist2(wx, wz, -42.0f, 28.0f);
                            float dConfluence = Dist2(wx, wz, -201.4f, -256.1f);
                            float dBridge = Dist2(wx, wz, -575.0f, -405.0f);
                            rapid = Saturate(
                                (1.0f - SmoothStep(18.0f, 95.0f, dPlunge)) * 0.95f +
                                (1.0f - SmoothStep(14.0f, 92.0f, dPowerhouse)) * 0.85f +
                                (1.0f - SmoothStep(16.0f, 90.0f, dConfluence)) * 0.78f +
                                (1.0f - SmoothStep(14.0f, 88.0f, dBridge)) * 0.68f);
                        }

                        float shoal = EvaluateSlackwaterShoalEnvelope(wx, wz, isRes);
                        float calm = EvaluateShelteredMirrorCalmness(wx, wz, isRes, rapid, shoal);
                        float lantern = EvaluateSlackwaterLanternPool(wx, wz, isRes);

                        outPx[row + px] = PackRgba32(rapid, shoal, calm, lantern);
                    }
                });
                WritePng(outStaticMasksPngPath, res, res, outPx, linear: true);
            }

            // 3. 512x512 seamless tileable SubmergedPebbleBed_Albedo (8m world tile -> UV = refractXZ * 0.125)
            {
                const int res = 512;
                const float tileMeters = 8.0f;
                // Default midday sunXZ direction for pebble pillow top-lighting
                Vector2 sunXZ = new Vector2(0.54f, 0.43f).normalized;
                Vector3 colOchre = SrgbToLinear(0.784f, 0.616f, 0.400f);
                Vector3 colTerra = SrgbToLinear(0.710f, 0.420f, 0.322f);
                Vector3 colMoss  = SrgbToLinear(0.290f, 0.490f, 0.369f);
                Vector3 colSlate = SrgbToLinear(0.400f, 0.459f, 0.510f);
                Vector3 colCrev  = SrgbToLinear(0.145f, 0.310f, 0.355f);
                Vector3 colSand  = SrgbToLinear(0.745f, 0.914f, 0.933f);

                Color32[] outPx = new Color32[res * res];
                Parallel.For(0, res, py =>
                {
                    float v = (py + 0.5f) / res;
                    float wz = v * tileMeters;
                    int row = py * res;
                    for (int px = 0; px < res; px++)
                    {
                        float u = (px + 0.5f) / res;
                        float wx = u * tileMeters;

                        // Periodic warp & Voronoi on 8m tile (exact integer periods: 4x noise, 16x & 32x voronoi!)
                        float warpX = (SampleNoise(noisePixels, noiseRes, wx * 0.5f + 3.1f, wz * 0.5f - 1.9f).x - 0.5f) * 0.16f;
                        float warpZ = (SampleNoise(noisePixels, noiseRes, wx * 0.5f - 6.4f, wz * 0.5f + 4.7f).x - 0.5f) * 0.16f;

                        // Seamless 16-cell Voronoi LUT channels: R=smoothF1, G=softRidge(F2-F1), B=causticLobe, A=cellHash
                        float vu = u + warpX * 0.0625f;
                        float vv = v + warpZ * 0.0625f;
                        Vector4 vor1 = SampleBilinearRepeat(voronoiPixels, vorRes, vu, vv);
                        float f1x = SampleBilinearRepeat(voronoiPixels, vorRes, vu + 0.004f, vv).x;
                        float f1z = SampleBilinearRepeat(voronoiPixels, vorRes, vu, vv + 0.004f).x;
                        float edgeDist = vor1.y * 0.8f;
                        float cellHash = vor1.w;
                        float gradX = Clamp((f1x - vor1.x) * 8.0f, -1f, 1f);
                        float gradZ = Clamp((f1z - vor1.x) * 8.0f, -1f, 1f);

                        Vector4 vor2 = SampleBilinearRepeat(voronoiPixels, vorRes, u * 2.0f - warpX * 0.09f + 0.37f, v * 2.0f - warpZ * 0.09f + 0.19f);
                        float edgeSmall = vor2.y * 0.8f;
                        float hashSmall = vor2.w;

                        Vector3 pebbleCol = cellHash < 0.27f ? colSlate
                            : (cellHash < 0.53f ? colOchre : (cellHash < 0.76f ? colMoss : colTerra));

                        Vector3 gravelTint = Vector3.Lerp(colSlate, colOchre, hashSmall);
                        float smallMask = SmoothStep(0.04f, 0.14f, edgeSmall) * (1.0f - SmoothStep(0.11f, 0.22f, edgeDist));
                        float varMul = 0.88f + 0.24f * Frac(cellHash * 13.7f);
                        pebbleCol = Vector3.Lerp(pebbleCol * varMul, gravelTint, smallMask * 0.42f);

                        float sunPillow = Saturate(0.56f - (gradX * sunXZ.x + gradZ * sunXZ.y) * 1.25f);
                        float mortarMask = SmoothStep(0.024f, 0.115f, edgeDist);
                        Vector3 shaded = Vector3.Lerp(colCrev, pebbleCol * (0.74f + 0.46f * sunPillow), mortarMask);

                        // Periodic sandbar pocket
                        float sandFbm = SampleBilinearRepeat(noisePixels, noiseRes, u + 0.23f, v + 0.61f).y;
                        float sandPatch = SmoothStep(0.56f, 0.78f, sandFbm);
                        Vector3 bedLin = Vector3.Lerp(shaded, colSand, sandPatch * 0.56f);
                        Vector3 bedSrgb = LinearToSrgb(bedLin);
                        outPx[row + px] = PackRgba32(bedSrgb.x, bedSrgb.y, bedSrgb.z, sandPatch);
                    }
                });
                WritePng(outPebbleBedPngPath, res, res, outPx, linear: false);
            }
        }

        public static void BakeCoreTerrainAlbedoAndMasks(
            WorldVectorsManifest manifest,
            WorldHeightSampler coreSampler,
            string splat0PngPath,
            string splat1PngPath,
            string biomePngPath,
            string roadOverlayPngPath,
            string bathyPngPath,
            Color32[] noisePixels,
            int noiseRes,
            Color32[] voronoiPixels,
            int vorRes,
            string outAlbedoPngPath,
            string outMasksPngPath)
        {
            Color32[] s0Px = LoadPngPixels(splat0PngPath, out int s0W, out int s0H);
            Color32[] s1Px = LoadPngPixels(splat1PngPath, out int s1W, out int s1H);
            Color32[] bioPx = LoadPngPixels(biomePngPath, out int bioW, out int bioH);
            Color32[] roadPx = LoadPngPixels(roadOverlayPngPath, out int roadW, out int roadH);
            Color32[] bathyPx = LoadPngPixels(bathyPngPath, out int bathyW, out int bathyH);

            float worldW = manifest.meta.world_width_m;
            float worldD = manifest.meta.world_depth_m;
            float halfW = worldW * 0.5f;
            float halfD = worldD * 0.5f;
            float riverDatumY = manifest.hydraulics != null ? manifest.hydraulics.tailrace_water_y : 42.0f;

            // Precomputed linear palette constants matching GhibliTerrain.shader:132-149 1:1
            Vector3 colDeepViridian      = new Vector3(0.0357f, 0.1587f, 0.0295f);
            Vector3 colRichMoss          = new Vector3(0.0579f, 0.2350f, 0.0383f);
            Vector3 colSpringMeadow      = new Vector3(0.1385f, 0.4339f, 0.0529f);
            Vector3 colSunlitChartreuse  = new Vector3(0.1682f, 0.4800f, 0.0579f);
            Vector3 colStrawOchre        = new Vector3(0.6904f, 0.5547f, 0.1483f);
            Vector3 colAlluvialCropGreen = new Vector3(0.1971f, 0.4825f, 0.0461f);
            Vector3 colAlluvialWarmLoam  = new Vector3(0.5611f, 0.3631f, 0.1391f);
            Vector3 colAlluvialMoistSoil = new Vector3(0.4253f, 0.2546f, 0.0987f);
            Vector3 colWildflowerWhite   = new Vector3(0.9416f, 0.9565f, 0.8748f);
            Vector3 colWildflowerRose    = new Vector3(0.8912f, 0.3346f, 0.2760f);
            Vector3 colWildflowerGold    = new Vector3(0.9162f, 0.6121f, 0.0867f);
            Vector3 colWildflowerViolet  = new Vector3(0.2546f, 0.1769f, 0.5920f);
            Vector3 colWildflowerPoppy   = new Vector3(0.7970f, 0.0566f, 0.0330f);
            Vector3 colCutBankGold       = new Vector3(0.7085f, 0.4364f, 0.1873f);
            Vector3 colCutBankTerra      = new Vector3(0.6324f, 0.3109f, 0.1190f);
            Vector3 colBuffLimestone     = new Vector3(0.8364f, 0.6796f, 0.4364f);
            Vector3 colKarstSilver       = new Vector3(0.3494f, 0.3889f, 0.3733f);
            Vector3 colShoreSand         = new Vector3(0.7085f, 0.5724f, 0.3298f);
            Vector3 colBaseAsphalt       = new Vector3(0.0782f, 0.0962f, 0.1218f);
            Vector3 coolGranite          = SrgbToLinear(0.553f, 0.576f, 0.600f);
            Vector3 warmGranite          = SrgbToLinear(0.635f, 0.620f, 0.580f);
            Vector3 sandyCrown           = new Vector3(0.7815f, 0.6655f, 0.3682f);
            Vector3 sandyRut             = new Vector3(0.5855f, 0.4649f, 0.2273f);
            Vector3 cloverNib            = new Vector3(0.1012f, 0.3785f, 0.0358f);

            // Default wind direction for wildflower drift swaths (matches GhibliAtmosphereController default)
            Vector2 windDir = new Vector2(0.82f, 0.57f).normalized;

            const int albedoRes = 2048;
            const int maskRes = 512;
            Color32[] albedoPx = new Color32[albedoRes * albedoRes];
            Color32[] maskPx = new Color32[maskRes * maskRes];

            Parallel.For(0, albedoRes, py =>
            {
                float v = (py + 0.5f) / albedoRes;
                float wz = -halfD + v * worldD;
                int row = py * albedoRes;
                bool writeMaskRow = (py & 3) == 0;
                int maskRow = (py >> 2) * maskRes;

                for (int px = 0; px < albedoRes; px++)
                {
                    float u = (px + 0.5f) / albedoRes;
                    float wx = -halfW + u * worldW;
                    float wy = coreSampler.SampleTerrainHeight(wx, wz);
                    Vector3 nWS = coreSampler.SampleTerrainNormal(wx, wz, 2.2f);
                    float slope = 1.0f - Saturate(nWS.y);

                    Vector4 s0 = SampleBilinearClamp(s0Px, s0W, s0H, u, v);
                    Vector4 s1 = SampleBilinearClamp(s1Px, s1W, s1H, u, v);
                    Vector4 bio = SampleBilinearClamp(bioPx, bioW, bioH, u, v);
                    Vector4 roadSrgb = SampleBilinearClamp(roadPx, roadW, roadH, u, v);
                    Vector4 bathy = SampleBilinearClamp(bathyPx, bathyW, bathyH, u, v);

                    // RoadOverlay is imported as sRGB in Unity -> convert sampled RGB to Linear!
                    Vector3 roadLin = SrgbToLinear(roadSrgb.x, roadSrgb.y, roadSrgb.z);
                    float roadAlpha = roadSrgb.w;
                    Vector3 bioLin = SrgbToLinear(bio.x, bio.y, bio.z);

                    float wMeadow = s0.x;
                    float wForest = s0.y;
                    float wKarst = s0.z;
                    float wDrawdown = s0.w;
                    float wAsphalt = s1.x;
                    float wShoulder = s1.y;
                    float wRiprap = s1.z;
                    float wSilt = s1.w;
                    float ndvi = Saturate(bio.w * 1.1f - 0.2f);

                    float macroBrush = SampleNoise(noisePixels, noiseRes, wx * 0.0105f, wz * 0.0105f).y;
                    float midBrush   = SampleNoise(noisePixels, noiseRes, wx * 0.044f + 7.3f, wz * 0.044f - 4.1f).y;
                    float dabPatch   = SampleNoise(noisePixels, noiseRes, wx * 0.13f + wz * 0.05f, wz * 0.11f - wx * 0.04f).y;
                    float fineCanvas = SampleNoise(noisePixels, noiseRes, wx * 0.34f + wy * 0.16f, wz * 0.34f - wy * 0.11f).z;

                    float sunlitMix = Saturate(0.48f + wMeadow * 0.40f + (macroBrush - 0.5f) * 0.64f - wForest * 0.28f);
                    float gouacheDab = SmoothStep(0.35f, 0.67f, dabPatch + (fineCanvas - 0.5f) * 0.22f);

                    Vector3 turfAlbedo = Vector3.Lerp(colRichMoss, colSpringMeadow, Saturate(sunlitMix * 1.15f));
                    turfAlbedo = Vector3.Lerp(turfAlbedo, colSunlitChartreuse, Clamp((sunlitMix - 0.24f) * 0.88f * (0.58f + 0.52f * gouacheDab), 0f, 0.86f));
                    float viridianWeight = Clamp(wForest * 0.62f + Math.Max(0f, ndvi - 0.64f) * 0.26f, 0f, 0.78f);
                    turfAlbedo = Vector3.Lerp(turfAlbedo, colDeepViridian, viridianWeight * (0.60f - 0.16f * gouacheDab));
                    float strawWeight = Clamp((1.0f - wForest) * 0.14f * Math.Max(0f, midBrush - 0.54f) * 2.0f, 0f, 0.18f);
                    turfAlbedo = Vector3.Lerp(turfAlbedo, colStrawOchre, strawWeight);

                    // 1b. Alluvial cropland & alpine flower sea
                    float elevBrushJitter = (macroBrush - 0.5f) * 2.6f;
                    float valleyElevMask = SmoothStep(45.2f, 47.6f, wy + elevBrushJitter)
                        * (1.0f - SmoothStep(62.5f, 67.2f, wy + elevBrushJitter));
                    float downstreamValleyGate = (1.0f - SmoothStep(0.01f, 0.06f, bathy.x))
                        * (1.0f - SmoothStep(0.02f, 0.12f, wDrawdown));
                    float gentleAlluvialSlope = 1.0f - SmoothStep(0.032f, 0.145f, slope);
                    float croplandOpenCover = SmoothStep(0.30f, 0.66f, wMeadow)
                        * (1.0f - SmoothStep(0.34f, 0.68f, wForest))
                        * (1.0f - Saturate(wAsphalt * 2.0f + wShoulder * 0.80f + wRiprap * 1.6f + wSilt * 1.35f));
                    float alluvialCroplandMask = valleyElevMask * downstreamValleyGate * gentleAlluvialSlope * croplandOpenCover;

                    if (alluvialCroplandMask > 0.005f)
                    {
                        float loamPatch = SampleNoise(noisePixels, noiseRes, wx * 0.078f - 11.4f, wz * 0.078f + 6.2f).y;
                        float furrowDab = SmoothStep(0.46f, 0.78f, loamPatch * 0.68f + dabPatch * 0.32f);
                        Vector3 warmLoam = Vector3.Lerp(colAlluvialMoistSoil, colAlluvialWarmLoam, SmoothStep(0.30f, 0.74f, midBrush));
                        turfAlbedo = Vector3.Lerp(turfAlbedo, colAlluvialCropGreen, alluvialCroplandMask * (0.32f + 0.14f * gouacheDab));
                        turfAlbedo = Vector3.Lerp(turfAlbedo, warmLoam, alluvialCroplandMask * furrowDab * 0.24f);
                        float buttercupMargin = SmoothStep(0.56f, 0.82f, dabPatch) * (1.0f - furrowDab * 0.65f);
                        turfAlbedo = Vector3.Lerp(turfAlbedo, colWildflowerGold, alluvialCroplandMask * buttercupMargin * 0.15f);
                    }

                    float openMeadowMask = (1.0f - SmoothStep(0.16f, 0.34f, slope)) * (1.0f - SmoothStep(0.28f, 0.62f, wForest));
                    if (openMeadowMask > 0.01f)
                    {
                        SampleAlpineFlowerSeaCpu(noisePixels, noiseRes, wx, wz, windDir,
                            out float wfWhite, out float wfRose, out float wfGold, out float wfViolet);
                        float buttercupBoost = Lerp(0.38f, 0.50f, alluvialCroplandMask);
                        turfAlbedo = Vector3.Lerp(turfAlbedo, colWildflowerGold,   wfGold * openMeadowMask * buttercupBoost);
                        turfAlbedo = Vector3.Lerp(turfAlbedo, colWildflowerViolet, wfViolet * openMeadowMask * 0.34f);
                        turfAlbedo = Vector3.Lerp(turfAlbedo, colWildflowerRose,   wfRose * openMeadowMask * 0.48f);
                        turfAlbedo = Vector3.Lerp(turfAlbedo, colWildflowerWhite,  wfWhite * openMeadowMask * 0.56f);
                    }

                    // Sentinel-2 subtle tonal nuance
                    Vector3 s2Tint = Vector3.Lerp(Vector3.one, bioLin * 2.1f, 0.10f);
                    turfAlbedo = new Vector3(
                        turfAlbedo.x * Clamp(s2Tint.x, 0.86f, 1.12f),
                        turfAlbedo.y * Clamp(s2Tint.y, 0.88f, 1.12f),
                        turfAlbedo.z * Clamp(s2Tint.z, 0.84f, 1.08f));

                    // 2. Cut-bank shoulders
                    float steepGuard = 1.0f - SmoothStep(0.26f, 0.34f, slope);
                    float bluffSlopeMask = SmoothStep(0.13f, 0.24f, slope + (midBrush - 0.5f) * 0.06f) * steepGuard;
                    float bluffExposure = Saturate(bluffSlopeMask * (1.0f - wForest * 0.58f)
                        + wShoulder * 0.62f * (1.0f - SmoothStep(0.28f, 0.38f, slope)));
                    Vector3 cutBankPigment = Vector3.Lerp(colCutBankGold, colCutBankTerra, SmoothStep(0.32f, 0.72f, midBrush * 0.7f + gouacheDab * 0.3f));
                    cutBankPigment = Vector3.Lerp(cutBankPigment, colStrawOchre, gouacheDab * 0.28f);
                    Vector3 baseAlbedo = Vector3.Lerp(turfAlbedo, cutBankPigment, Clamp(bluffExposure * 0.72f, 0f, 0.78f));

                    // 3. Flat-zone karst rock outcrops (steep cliffs absN.y < 0.78 run live triplanar in shader!)
                    float cliffMask = Saturate(SmoothStep(0.24f, 0.36f, slope + (midBrush - 0.5f) * 0.05f) + wKarst * 0.66f);
                    if (cliffMask > 0.004f)
                    {
                        float strata = SampleNoise(noisePixels, noiseRes, wx * 0.065f, wz * 0.065f).y;
                        Vector3 rockStratum = Vector3.Lerp(colKarstSilver, colBuffLimestone, SmoothStep(0.20f, 0.75f, strata));
                        baseAlbedo = Vector3.Lerp(baseAlbedo, rockStratum, cliffMask);
                    }

                    // 4. Riprap, shorelines & road overlay
                    float bathyResSignal = SmoothStep(0.01f, 0.08f, bathy.x);
                    float bathyTailSignal = SmoothStep(0.01f, 0.08f, bathy.y);
                    float upstreamGate = Saturate(Math.Max(bathyResSignal, SmoothStep(0.02f, 0.18f, wDrawdown))) * (1.0f - bathyTailSignal);

                    if (wRiprap > 0.01f)
                    {
                        Vector4 rv = SampleBilinearRepeat(voronoiPixels, vorRes, (wx * 0.52f + wy * 0.22f) * 0.0625f, (wz * 0.52f - 3.7f) * 0.0625f);
                        float rJoint = SmoothStep(0.025f, 0.16f, rv.y * 0.8f);
                        Vector3 riprapPigment = Vector3.Lerp(coolGranite, warmGranite, rv.w)
                            * (Lerp(0.76f, 1.10f, rJoint) * (0.94f + 0.12f * fineCanvas));
                        baseAlbedo = Vector3.Lerp(baseAlbedo, riprapPigment, Saturate(wRiprap * 0.90f));
                    }

                    float dRiver = Math.Abs(wy - 42.25f);
                    float dRes   = Math.Abs(wy - 92.25f);
                    float riverBeach = Math.Max(wSilt * 0.82f, (1.0f - SmoothStep(0.15f, 2.55f, dRiver)) * (0.55f + 0.45f * midBrush));
                    float resBeach   = Math.Max(wDrawdown * 0.88f, (1.0f - SmoothStep(0.15f, 2.35f, dRes)) * upstreamGate * (0.55f + 0.45f * midBrush));
                    float shoreBand  = Saturate(Math.Max(riverBeach, resBeach) * (1.0f - cliffMask * 0.94f) * (1.0f - wRiprap));
                    Vector3 pebbleCol = Vector3.Lerp(colCutBankGold, colShoreSand, 0.45f + 0.55f * fineCanvas);
                    baseAlbedo = Vector3.Lerp(baseAlbedo, pebbleCol, shoreBand * 0.80f);

                    baseAlbedo *= (0.94f + 0.12f * fineCanvas);
                    baseAlbedo = ClampPerceptualSaturationCpu(baseAlbedo, 0.58f);

                    baseAlbedo = Vector3.Lerp(baseAlbedo, colCutBankGold * 0.95f, wShoulder * 0.42f);
                    baseAlbedo = Vector3.Lerp(baseAlbedo, colBaseAsphalt, wAsphalt * 0.35f);

                    float appliedRoadAlpha = 0f;
                    if (roadAlpha > 0.008f)
                    {
                        float roadGrain = (SampleNoise(noisePixels, noiseRes, wx * 0.92f, wz * 0.92f).z - 0.5f) * 0.08f;
                        Vector3 trueRoadCol = new Vector3(
                            Math.Max(0f, roadLin.x * (1f + roadGrain)),
                            Math.Max(0f, roadLin.y * (1f + roadGrain)),
                            Math.Max(0f, roadLin.z * (1f + roadGrain)));

                        float edgeTuft = SampleNoise(noisePixels, noiseRes, wx * 0.38f + 4.7f, wz * 0.38f - 9.1f).y * 0.58f
                            + SampleNoise(noisePixels, noiseRes, wx * 1.85f, wz * 1.85f).x * 0.42f;
                        float warmRatio = (roadLin.x - roadLin.z) / Math.Max(roadLin.x, 0.02f);
                        float isWarmEarthOrSand = SmoothStep(0.20f, 0.38f, warmRatio);
                        float sandyLaneHue = isWarmEarthOrSand
                            * SmoothStep(0.54f, 0.63f, roadLin.y)
                            * (1.0f - SmoothStep(0.76f, 0.84f, roadLin.y));
                        float organicRoadAlpha = (roadAlpha > 0.88f)
                            ? roadAlpha
                            : SmoothStep(0.13f, 0.84f, roadAlpha + (edgeTuft - 0.49f) * Lerp(0.42f, 0.54f, sandyLaneHue)) * 0.88f;
                        appliedRoadAlpha = Saturate(organicRoadAlpha);

                        if (sandyLaneHue > 0.01f)
                        {
                            float rutStroke = SampleNoise(noisePixels, noiseRes, wx * 1.35f - 3.2f, wz * 1.35f + 6.8f).y;
                            float rutGravel = SampleNoise(noisePixels, noiseRes, wx * 6.4f + 2.1f, wz * 6.4f - 4.9f).x;
                            Vector3 laneCol = Vector3.Lerp(sandyRut, sandyCrown, SmoothStep(0.28f, 0.72f, rutStroke * 0.72f + rutGravel * 0.28f));
                            float innerGrassNib = (1.0f - SmoothStep(0.36f, 0.74f, roadAlpha)) * SmoothStep(0.46f, 0.76f, edgeTuft);
                            laneCol = Vector3.Lerp(laneCol, cloverNib, innerGrassNib * 0.56f);
                            trueRoadCol = Vector3.Lerp(trueRoadCol, laneCol, sandyLaneHue * 0.92f);
                        }

                        baseAlbedo = Vector3.Lerp(baseAlbedo, trueRoadCol, appliedRoadAlpha);
                    }

                    // Poppy/daisy verges
                    float laneVergeProx = 0f;
                    if (roadAlpha > 0.002f && roadLin.x > roadLin.z * 1.15f)
                    {
                        laneVergeProx = SmoothStep(0.005f, 0.16f, roadAlpha) * (1.0f - SmoothStep(0.24f, 0.58f, roadAlpha));
                    }
                    float poppyVergeMask = Math.Max(laneVergeProx, Saturate(wShoulder * 1.25f) * (1.0f - Saturate(wAsphalt * 2.2f)))
                        * (1.0f - Saturate(appliedRoadAlpha * 1.45f))
                        * (1.0f - SmoothStep(0.24f, 0.44f, slope))
                        * (1.0f - shoreBand * 0.95f);
                    if (poppyVergeMask > 0.01f)
                    {
                        float poppyCluster = SampleNoise(noisePixels, noiseRes, wx * 0.22f - 8.4f, wz * 0.22f + 5.7f).y;
                        float poppySpeck   = SampleNoise(noisePixels, noiseRes, wx * 2.35f + 3.9f, wz * 2.35f - 7.2f).x;
                        float poppyDab = SmoothStep(0.46f, 0.72f, poppyCluster) * SmoothStep(0.52f, 0.84f, poppySpeck);
                        float daisyDab = SmoothStep(0.54f, 0.78f, 1.0f - poppyCluster) * SmoothStep(0.60f, 0.88f, poppySpeck);
                        baseAlbedo = Vector3.Lerp(baseAlbedo, colWildflowerPoppy, poppyDab * poppyVergeMask * 0.62f);
                        baseAlbedo = Vector3.Lerp(baseAlbedo, colWildflowerWhite, daisyDab * poppyVergeMask * 0.46f);
                    }

                    Vector3 srgbOut = LinearToSrgb(baseAlbedo);
                    albedoPx[row + px] = PackRgba32(srgbOut.x, srgbOut.y, srgbOut.z, 1.0f);

                    if (writeMaskRow && (px & 3) == 0)
                    {
                        float localWaterY = Lerp(riverDatumY, riverDatumY + 50.0f, upstreamGate);
                        float dryGround = SmoothStep(0.35f, 1.75f, wy - localWaterY);
                        float hardSurface = Saturate(appliedRoadAlpha * 1.35f + wAsphalt * 1.45f + wShoulder * 0.55f
                            + wRiprap * 1.25f + shoreBand * 0.95f + cliffMask * 0.85f);
                        float naturalTurfOrGrove = (1.0f - hardSurface) * dryGround;
                        float groveWeight = Saturate(wForest + ndvi * 0.18f);
                        maskPx[maskRow + (px >> 2)] = PackRgba32(naturalTurfOrGrove, wMeadow, groveWeight, shoreBand);
                    }
                }
            });

            WritePng(outAlbedoPngPath, albedoRes, albedoRes, albedoPx, linear: false);
            WritePng(outMasksPngPath, maskRes, maskRes, maskPx, linear: true);
        }

        public static float EvaluateSlackwaterShoalEnvelope(float wx, float wz, bool isRes)
        {
            if (isRes)
            {
                float s0 = 1.0f - SmoothStep(14.0f, 26.0f, Dist2(wx, wz, -244.0f,  290.0f));
                float s1 = 1.0f - SmoothStep(15.0f, 28.0f, Dist2(wx, wz,  522.0f, -414.0f));
                float s2 = 1.0f - SmoothStep(13.0f, 25.0f, Dist2(wx, wz,  538.0f,  -12.0f));
                float s3 = 1.0f - SmoothStep(15.0f, 28.0f, Dist2(wx, wz,   16.0f,  472.0f));
                float s4 = 1.0f - SmoothStep(14.0f, 26.0f, Dist2(wx, wz,  232.0f,  -62.0f));
                return Saturate(Math.Max(Math.Max(Math.Max(s0, s1), Math.Max(s2, s3)), s4));
            }
            float t0 = 1.0f - SmoothStep(14.0f, 26.0f, Dist2(wx, wz, -238.0f, -162.0f));
            float t1 = 1.0f - SmoothStep(13.0f, 25.0f, Dist2(wx, wz, -555.0f, -354.0f));
            float t2 = 1.0f - SmoothStep(14.0f, 28.0f, Dist2(wx, wz, -636.0f, -435.0f));
            float t3 = 1.0f - SmoothStep(10.0f, 22.0f, Dist2(wx, wz, -642.0f, -412.0f));
            return Saturate(Math.Max(Math.Max(t0, t1), Math.Max(t2, t3)));
        }

        private static float EvaluateSlackwaterLanternPool(float wx, float wz, bool isRes)
        {
            if (isRes)
            {
                float l0 = 1.0f - SmoothStep(2.5f, 17.5f, Dist2(wx, wz, -236.0f,  296.0f));
                float l1 = 1.0f - SmoothStep(2.5f, 17.5f, Dist2(wx, wz,  530.0f, -412.0f));
                float l2 = 1.0f - SmoothStep(4.0f, 24.0f, Dist2(wx, wz,   16.0f,  472.0f));
                float l3 = 1.0f - SmoothStep(3.0f, 18.0f, Dist2(wx, wz, -244.0f,  290.0f));
                return Saturate(Math.Max(Math.Max(l0, l1), Math.Max(l2, l3)));
            }
            float r0 = 1.0f - SmoothStep(2.5f, 18.0f, Dist2(wx, wz, -642.0f, -412.0f));
            float r1 = 1.0f - SmoothStep(3.0f, 19.0f, Dist2(wx, wz, -555.0f, -354.0f));
            float r2 = 1.0f - SmoothStep(3.0f, 18.0f, Dist2(wx, wz, -238.0f, -162.0f));
            return Saturate(Math.Max(r0, Math.Max(r1, r2)));
        }

        private static float EvaluateShelteredMirrorCalmness(float wx, float wz, bool isRes, float rapid, float shoal)
        {
            if (isRes)
            {
                float dHaoNam = Dist2(wx, wz, -284.85f, 263.97f);
                float dCauCa  = Dist2(wx, wz,  494.59f, -426.49f);
                float dLangChai = Dist2(wx, wz, 47.0f, 480.0f);
                float shelteredCove = Math.Max(
                    Math.Max(1.0f - SmoothStep(35.0f, 130.0f, dHaoNam), 1.0f - SmoothStep(35.0f, 130.0f, dCauCa)),
                    1.0f - SmoothStep(45.0f, 145.0f, dLangChai));
                return Saturate(0.68f + 0.30f * Math.Max(shelteredCove, shoal));
            }
            float dCafe = Dist2(wx, wz, -551.6f, -405.3f);
            float dMill = Dist2(wx, wz, -492.0f, -380.0f);
            float riversidePool = Math.Max(1.0f - SmoothStep(18.0f, 68.0f, dCafe), 1.0f - SmoothStep(18.0f, 62.0f, dMill));
            return Saturate((0.30f + 0.48f * Math.Max(riversidePool, shoal)) * (1.0f - Saturate(rapid) * 0.72f));
        }

        private static void SampleAlpineFlowerSeaCpu(
            Color32[] noisePixels,
            int noiseRes,
            float wx,
            float wz,
            Vector2 d,
            out float outWhite,
            out float outRose,
            out float outGold,
            out float outViolet)
        {
            float alongW = wx * d.x + wz * d.y;
            float acrossW = wx * (-d.y) + wz * d.x;
            float warp = SampleNoise(noisePixels, noiseRes, wx * 0.024f + 4.3f, wz * 0.024f - 7.1f).y * 2.4f;

            float whiteRaw = SampleNoise(noisePixels, noiseRes, alongW * 0.055f + warp, acrossW * 0.11f - 5.2f).y;
            float roseRaw  = SampleNoise(noisePixels, noiseRes, alongW * 0.055f - 11.7f + warp * 0.8f, acrossW * 0.11f + 8.9f).y;
            float fineLace = SampleNoise(noisePixels, noiseRes, wx * 1.45f + 3.1f, wz * 1.45f - 8.4f).x;
            outWhite = SmoothStep(0.54f, 0.75f, whiteRaw) * SmoothStep(0.38f, 0.80f, fineLace);
            outRose  = SmoothStep(0.53f, 0.74f, roseRaw) * SmoothStep(0.42f, 0.82f, fineLace);

            float goldRaw   = SampleNoise(noisePixels, noiseRes, alongW * 0.048f + 6.4f + warp * 0.85f, acrossW * 0.095f + 4.1f).y;
            float violetRaw = SampleNoise(noisePixels, noiseRes, alongW * 0.060f - 14.3f - warp * 0.75f, acrossW * 0.120f - 9.7f).y;
            float goldPet   = SampleNoise(noisePixels, noiseRes, wx * 1.82f - 5.3f, wz * 1.82f + 7.6f).x;
            float vioSpk    = SampleNoise(noisePixels, noiseRes, wx * 2.05f + 9.4f, wz * 2.05f - 3.2f).x;
            outGold   = SmoothStep(0.49f, 0.72f, goldRaw) * SmoothStep(0.36f, 0.78f, goldPet);
            outViolet = SmoothStep(0.56f, 0.77f, violetRaw) * SmoothStep(0.44f, 0.84f, vioSpk);
        }

        private static Color32[] LoadPngPixels(string path, out int w, out int h)
        {
            if (!File.Exists(path))
            {
                w = 2; h = 2;
                return new Color32[4];
            }
            Texture2D tex = new Texture2D(2, 2, TextureFormat.RGBA32, mipChain: false, linear: true);
            tex.LoadImage(File.ReadAllBytes(path));
            w = tex.width;
            h = tex.height;
            Color32[] px = tex.GetPixels32();
            UnityEngine.Object.DestroyImmediate(tex);
            return px;
        }

        private static void WritePng(string path, int w, int h, Color32[] pixels, bool linear)
        {
            Texture2D tex = new Texture2D(w, h, TextureFormat.RGBA32, mipChain: false, linear: linear);
            tex.SetPixels32(pixels);
            tex.Apply(false, false);
            File.WriteAllBytes(path, tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
        }

        private static Vector4 SampleNoise(Color32[] px, int res, float x, float y)
        {
            return SampleBilinearRepeat(px, res, x * 0.03125f, y * 0.03125f);
        }

        private static Vector4 SampleBilinearRepeat(Color32[] px, int res, float u, float v)
        {
            u = u - (float)Math.Floor(u);
            v = v - (float)Math.Floor(v);
            float fx = u * res - 0.5f;
            float fy = v * res - 0.5f;
            int x0 = (int)Math.Floor(fx);
            int y0 = (int)Math.Floor(fy);
            float tx = fx - x0;
            float ty = fy - y0;
            int ix0 = ((x0 % res) + res) % res;
            int iy0 = ((y0 % res) + res) % res;
            int ix1 = (ix0 + 1) % res;
            int iy1 = (iy0 + 1) % res;

            Color32 c00 = px[iy0 * res + ix0];
            Color32 c10 = px[iy0 * res + ix1];
            Color32 c01 = px[iy1 * res + ix0];
            Color32 c11 = px[iy1 * res + ix1];

            float inv = 1.0f / 255.0f;
            float w00 = (1f - tx) * (1f - ty) * inv;
            float w10 = tx * (1f - ty) * inv;
            float w01 = (1f - tx) * ty * inv;
            float w11 = tx * ty * inv;

            return new Vector4(
                c00.r * w00 + c10.r * w10 + c01.r * w01 + c11.r * w11,
                c00.g * w00 + c10.g * w10 + c01.g * w01 + c11.g * w11,
                c00.b * w00 + c10.b * w10 + c01.b * w01 + c11.b * w11,
                c00.a * w00 + c10.a * w10 + c01.a * w01 + c11.a * w11);
        }

        private static Vector4 SampleBilinearClamp(Color32[] px, int w, int h, float u, float v)
        {
            u = Clamp(u, 0f, 1f);
            v = Clamp(v, 0f, 1f);
            float fx = u * w - 0.5f;
            float fy = v * h - 0.5f;
            int x0 = (int)Math.Floor(fx);
            int y0 = (int)Math.Floor(fy);
            float tx = fx - x0;
            float ty = fy - y0;
            int ix0 = x0 < 0 ? 0 : (x0 >= w ? w - 1 : x0);
            int iy0 = y0 < 0 ? 0 : (y0 >= h ? h - 1 : y0);
            int ix1 = ix0 + 1 < w ? ix0 + 1 : w - 1;
            int iy1 = iy0 + 1 < h ? iy0 + 1 : h - 1;

            Color32 c00 = px[iy0 * w + ix0];
            Color32 c10 = px[iy0 * w + ix1];
            Color32 c01 = px[iy1 * w + ix0];
            Color32 c11 = px[iy1 * w + ix1];

            float inv = 1.0f / 255.0f;
            float w00 = (1f - tx) * (1f - ty) * inv;
            float w10 = tx * (1f - ty) * inv;
            float w01 = (1f - tx) * ty * inv;
            float w11 = tx * ty * inv;

            return new Vector4(
                c00.r * w00 + c10.r * w10 + c01.r * w01 + c11.r * w11,
                c00.g * w00 + c10.g * w10 + c01.g * w01 + c11.g * w11,
                c00.b * w00 + c10.b * w10 + c01.b * w01 + c11.b * w11,
                c00.a * w00 + c10.a * w10 + c01.a * w01 + c11.a * w11);
        }

        private static Vector3 ClampPerceptualSaturationCpu(Vector3 lin, float maxSat)
        {
            Vector3 srgb = LinearToSrgb(lin);
            float maxC = Math.Max(srgb.x, Math.Max(srgb.y, srgb.z));
            float minC = Math.Min(srgb.x, Math.Min(srgb.y, srgb.z));
            float sat = (maxC - minC) / Math.Max(maxC, 0.0001f);
            if (sat <= maxSat) return lin;
            float luma = srgb.x * 0.299f + srgb.y * 0.587f + srgb.z * 0.114f;
            float t = maxSat / sat;
            return SrgbToLinear(
                Saturate(Lerp(luma, srgb.x, t)),
                Saturate(Lerp(luma, srgb.y, t)),
                Saturate(Lerp(luma, srgb.z, t)));
        }

        private static Vector3 SrgbToLinear(float r, float g, float b)
        {
            return new Vector3(SrgbChToLin(r), SrgbChToLin(g), SrgbChToLin(b));
        }

        private static Vector3 LinearToSrgb(Vector3 lin)
        {
            return new Vector3(LinChToSrgb(lin.x), LinChToSrgb(lin.y), LinChToSrgb(lin.z));
        }

        private static float SrgbChToLin(float c)
        {
            c = Saturate(c);
            return c <= 0.04045f ? c / 12.92f : (float)Math.Pow((c + 0.055f) / 1.055f, 2.4);
        }

        private static float LinChToSrgb(float c)
        {
            c = Saturate(c);
            return c <= 0.0031308f ? c * 12.92f : (float)(1.055 * Math.Pow(c, 1.0 / 2.4) - 0.055);
        }

        private static Color32 PackRgba32(float r, float g, float b, float a)
        {
            return new Color32(
                (byte)Math.Round(Saturate(r) * 255f),
                (byte)Math.Round(Saturate(g) * 255f),
                (byte)Math.Round(Saturate(b) * 255f),
                (byte)Math.Round(Saturate(a) * 255f));
        }

        private static float Dist2(float ax, float az, float bx, float bz)
        {
            float dx = ax - bx;
            float dz = az - bz;
            return (float)Math.Sqrt(dx * dx + dz * dz);
        }

        private static float SmoothStep(float e0, float e1, float x)
        {
            float t = Saturate((x - e0) / Math.Max(1e-6f, e1 - e0));
            return t * t * (3.0f - 2.0f * t);
        }

        private static float Lerp(float a, float b, float t) => a + (b - a) * t;
        private static float Saturate(float v) => v < 0f ? 0f : (v > 1f ? 1f : v);
        private static float Clamp(float v, float lo, float hi) => v < lo ? lo : (v > hi ? hi : v);
        private static float Frac(float v) => v - (float)Math.Floor(v);
    }
}
