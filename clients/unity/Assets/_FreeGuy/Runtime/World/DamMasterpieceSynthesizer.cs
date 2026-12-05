using System;
using System.Collections.Generic;
using UnityEngine;

namespace FreeGuy.World
{
    /// <summary>
    /// Wave-5 Crown-Jewel Hydroelectric Civil &amp; Hydraulic Masterpiece Synthesizer for
    /// Tuyên Quang (Na Hang) 342 MW CFRD Dam, 6-Buttress Concrete Gravity Intake Headwall,
    /// Smooth-Walled 4-Bay / 8-Deep-Sluice Ski-Jump Spillway, 3D Parabolic Airborne Whitewater Jet,
    /// 64-Puff Billowing Vapor Plume, Quarry-Granite 3D Boulder-Relieved CFRD Embankment,
    /// Grounded NW Plunge-Pool Shoreline Concrete/Riprap Revetment Apron &amp; Stone-Pitched Dividing Mole.
    /// </summary>
    public static class DamMasterpieceSynthesizer
    {
        public const int MasterPlumePuffCount = 64;

        /// <summary>
        /// World-space center of the 38m-wide foaming hydraulic impact cauldron 34m downstream of the
        /// y = 53.5m mũi phun flip-bucket lip (-176.94, 53.50, 36.22) along flow_dir (-0.5297, -0.8482).
        /// </summary>
        public static readonly Vector3 DefaultSkiJumpImpactPlumeOrigin = new Vector3(-194.95f, 43.40f, 7.38f);

        // Authentic Kazuo Oga + EVN Hydroelectric Pigments (sRGB Color32; alpha = 255 for matte gouache, < 255 for nightGlow)
        private static readonly Color32 ColConcreteIvory      = GhibliMeshBuilder.Hex("#efeae0");
        private static readonly Color32 ColConcreteSunlit     = GhibliMeshBuilder.Hex("#ded8ca");
        private static readonly Color32 ColConcreteMid        = GhibliMeshBuilder.Hex("#c2bcb0");
        private static readonly Color32 ColConcreteWeathered  = GhibliMeshBuilder.Hex("#9f9b90");
        private static readonly Color32 ColConcreteFormBand   = GhibliMeshBuilder.Hex("#8c887e");
        private static readonly Color32 ColConcreteWaterline  = GhibliMeshBuilder.Hex("#737a6d");
        private static readonly Color32 ColFlipBucketOchre    = GhibliMeshBuilder.Hex("#a89674");

        // Cool-silver & warm-granite quarry riprap palette (replaces muddy brown in powerhouse_grid.png!)
        private static readonly Color32 ColGraniteBright      = GhibliMeshBuilder.Hex("#b3b8bc");
        private static readonly Color32 ColGraniteSilverLight = GhibliMeshBuilder.Hex("#a1a6aa");
        private static readonly Color32 ColGraniteWarmLight   = GhibliMeshBuilder.Hex("#a8a59e");
        private static readonly Color32 ColGraniteMid         = GhibliMeshBuilder.Hex("#8d9398");
        private static readonly Color32 ColGraniteWarmMid     = GhibliMeshBuilder.Hex("#94918a");
        private static readonly Color32 ColGraniteSlateDark   = GhibliMeshBuilder.Hex("#72787e");
        private static readonly Color32 ColGraniteCrevice     = GhibliMeshBuilder.Hex("#585e65");

        private static readonly Color32 ColGutterWhite        = GhibliMeshBuilder.Hex("#f4f0e4");
        private static readonly Color32 ColGutterInner        = GhibliMeshBuilder.Hex("#ddd7c8");
        private static readonly Color32 ColGutterTrough       = GhibliMeshBuilder.Hex("#51575e");
        private static readonly Color32 ColBermWalkway        = GhibliMeshBuilder.Hex("#b8b5ad");

        private static readonly Color32 ColAsphalt            = GhibliMeshBuilder.Hex("#4d545d");
        private static readonly Color32 ColAsphaltShoulder    = GhibliMeshBuilder.Hex("#7a7872");
        private static readonly Color32 ColCreamMarking       = GhibliMeshBuilder.Hex("#f6f1e3");
        private static readonly Color32 ColCopperJoint        = GhibliMeshBuilder.Hex("#a9784e");

        private static readonly Color32 ColOxideRedGate       = GhibliMeshBuilder.Hex("#ba3b31");
        private static readonly Color32 ColOxideRedDark       = GhibliMeshBuilder.Hex("#8f2c24");
        private static readonly Color32 ColEvnCrimson         = GhibliMeshBuilder.Hex("#bc3026");
        private static readonly Color32 ColEvnCrimsonDark     = GhibliMeshBuilder.Hex("#8a2019");
        private static readonly Color32 ColEvnGold            = GhibliMeshBuilder.Hex("#f0bf3d");
        private static readonly Color32 ColEvnGoldShade       = GhibliMeshBuilder.Hex("#c49324");
        private static readonly Color32 ColGlyphIvory         = GhibliMeshBuilder.Hex("#fcfaf2");
        private static readonly Color32 ColGlyphShadowBevel   = GhibliMeshBuilder.Hex("#2c323a");

        private static readonly Color32 ColGantryYellow       = GhibliMeshBuilder.Hex("#e6a629");
        private static readonly Color32 ColGantryYellowShade  = GhibliMeshBuilder.Hex("#bd831b");
        private static readonly Color32 ColSteelGalv          = GhibliMeshBuilder.Hex("#88949f");
        private static readonly Color32 ColSteelMid           = GhibliMeshBuilder.Hex("#56616c");
        private static readonly Color32 ColSteelDark          = GhibliMeshBuilder.Hex("#313840");
        private static readonly Color32 ColSluiceVoid         = GhibliMeshBuilder.Hex("#1c242b");
        private static readonly Color32 ColPenstockSteel      = GhibliMeshBuilder.Hex("#46535f");

        private static readonly Color32 ColTerracotta         = GhibliMeshBuilder.Hex("#bd563e");
        private static readonly Color32 ColDarkTimber         = GhibliMeshBuilder.Hex("#4d3423");
        private static readonly Color32 ColBuffLimestone      = GhibliMeshBuilder.Hex("#cbb896");

        private static readonly Color32 ColMeadowGrass        = GhibliMeshBuilder.Hex("#7db946");
        private static readonly Color32 ColMossCrevice        = GhibliMeshBuilder.Hex("#5c7d4d");

        private static readonly Color32 ColAmberWindow        = GhibliMeshBuilder.Hex("#ffbf5e", nightGlow: 225);
        private static readonly Color32 ColLanternBulb        = GhibliMeshBuilder.Hex("#ffd580", nightGlow: 246);

        private const float IntakeTransitionX = 42.0f;
        private const float SpillwayFlipBucketLipY = 53.50f;
        private const float SpillwayBucketInvertY = 50.85f;
        private const float SkiJumpOutwardFlightM = 34.0f;
        private const float SkiJumpUpwardArcM = 5.50f;
        private const float ImpactCauldronRadiusM = 19.0f; // 38.0m diameter cauldron

        // =====================================================================
        // TERRAIN EXCAVATION & BIOME SUPPRESSION HELPERS (0 B GC)
        // =====================================================================

        /// <summary>
        /// Evaluates clean excavated terrain elevation across:
        /// (a) Powerhouse Forebay &amp; Draft-Tube Tailrace Channel (&lt;= 39.2m so 42.0m water meets the 3 draft tubes cleanly),
        /// (b) Concrete Gravity Intake Headwall Toe &amp; West Courtyard Pocket (x ~ -128..+44) so ZERO brown DEM triangles
        ///     ever poke through the 6 concrete buttress piers, penstock intake bays, or powerhouse transformer deck,
        /// (c) Spillway Chute &amp; Plunge Pool Basin.
        /// </summary>
        public static float ClampTerrainHeightForDamAndTailrace(
            float wx,
            float wz,
            float rawWy,
            LandmarkAnchorManifest powerhouseLm = null)
        {
            float wy = rawWy;

            // 1. Spillway Chute & Plunge-Pool Basin Corridor (weir (-103.02, 154.59) -> plunge basin)
            float relSpX = wx - (-103.02f);
            float relSpZ = wz - 154.59f;
            float spAlong = relSpX * (-0.5297f) + relSpZ * (-0.8482f);
            float spAcross = relSpX * (-0.8482f) + relSpZ * 0.5297f;
            if (spAlong >= -8.0f && spAlong <= 144.0f && Mathf.Abs(spAcross) <= 48.0f)
            {
                float chuteCap = Mathf.Lerp(84.0f, 38.0f, Mathf.Clamp01(spAlong / 138.0f));
                wy = Mathf.Min(wy, chuteCap);
            }
            else if (spAlong > 136.0f && spAlong <= 235.0f && Mathf.Abs(spAcross) <= 34.0f)
            {
                wy = Mathf.Min(wy, 35.5f);
            }

            // 2. Concrete Gravity Intake Headwall Toe & West Courtyard Pocket (between Spillway SE wall & x = +44m)
            // Dam crest runs (-58.66, 128.30) -> (-52.28, 115.39) -> (16.20, 88.96) -> (42.00, 90.38).
            if (wx >= -128.0f && wx <= 48.0f && wz >= 28.0f && wz <= 136.0f)
            {
                float crestZ = SampleIntakeCrestZAtX(wx);
                // Downstream of dam crest centerline (wz < crestZ - 2.5f): clamp raw 96m DEM hump down below courtyard/foundation!
                if (wz <= crestZ - 2.5f)
                {
                    float distSouthOfCrest = (crestZ - 2.5f) - wz;
                    float blend = Mathf.Clamp01(distSouthOfCrest / 10.0f);
                    float targetApronY = wx <= 36.0f ? 43.2f : Mathf.Lerp(43.2f, rawWy, Mathf.Clamp01((wx - 36.0f) / 12.0f));
                    float clampedIntake = Mathf.Lerp(91.0f, targetApronY, blend);
                    wy = Mathf.Min(wy, clampedIntake);
                }
            }

            // 3. EVN Powerhouse Footprint, Upstream Transformer Apron & Downstream 42.0m Draft-Tube Tailrace Channel!
            Vector3 phPos = powerhouseLm != null ? powerhouseLm.Position : new Vector3(-26.34f, 48.0f, 55.58f);
            Quaternion invPhRot = powerhouseLm != null
                ? Quaternion.Inverse(powerhouseLm.Rotation)
                : Quaternion.Inverse(Quaternion.Euler(0f, -2.8416f * Mathf.Rad2Deg, 0f));

            Vector3 lp = invPhRot * (new Vector3(wx, phPos.y, wz) - phPos);
            // Inside Powerhouse hall + upstream transformer deck: keep strictly below cutaway turbine floor (43.5m)
            if (lp.x >= -51.0f && lp.x <= 49.5f && lp.z >= -32.0f && lp.z <= 19.5f)
            {
                wy = Mathf.Min(wy, phPos.y - 4.80f);
            }
            // Downstream Draft-Tube Forebay & Tailrace Channel (lp.z from +16m out to +135m into Sông Gâm tailrace!)
            if (lp.x >= -48.0f && lp.x <= 46.0f && lp.z > 15.5f && lp.z <= 142.0f)
            {
                float latFade = 1.0f - Mathf.SmoothStep(36.0f, 48.0f, Mathf.Abs(lp.x));
                float longFade = 1.0f - Mathf.SmoothStep(112.0f, 142.0f, lp.z);
                float excavMask = latFade * longFade;
                if (excavMask > 0.001f)
                {
                    float channelBedY = 37.8f; // 4.2m submerged Beer-Lambert emerald depth under 42.0m tailrace water!
                    wy = Mathf.Min(wy, Mathf.Lerp(wy, channelBedY, excavMask));
                }
            }

            return wy;
        }

        /// <summary>
        /// Returns true if world (wx, wz) lies inside the concrete dam embankment, gravity intake headwall,
        /// spillway chute, powerhouse yard, or excavated tailrace channel (for suppressing stray grass/tree tufts).
        /// </summary>
        public static bool IsInsideDamConcreteOrTailraceFootprint(
            float wx,
            float wz,
            LandmarkAnchorManifest powerhouseLm = null)
        {
            // Spillway chute & plunge cauldron
            float relSpX = wx - (-103.02f);
            float relSpZ = wz - 154.59f;
            float spAlong = relSpX * (-0.5297f) + relSpZ * (-0.8482f);
            float spAcross = relSpX * (-0.8482f) + relSpZ * 0.5297f;
            if (spAlong >= -16.0f && spAlong <= 195.0f && Mathf.Abs(spAcross) <= 52.0f)
            {
                return true;
            }

            // Intake headwall & west courtyard pocket
            if (wx >= -126.0f && wx <= 45.0f && wz >= 42.0f && wz <= SampleIntakeCrestZAtX(wx) + 12.0f)
            {
                return true;
            }

            // Powerhouse & tailrace channel
            Vector3 phPos = powerhouseLm != null ? powerhouseLm.Position : new Vector3(-26.34f, 48.0f, 55.58f);
            Quaternion invPhRot = powerhouseLm != null
                ? Quaternion.Inverse(powerhouseLm.Rotation)
                : Quaternion.Inverse(Quaternion.Euler(0f, -2.8416f * Mathf.Rad2Deg, 0f));
            Vector3 lp = invPhRot * (new Vector3(wx, phPos.y, wz) - phPos);
            if (lp.x >= -50.0f && lp.x <= 48.0f && lp.z >= -34.0f && lp.z <= 125.0f)
            {
                return true;
            }

            return false;
        }

        private static float SampleIntakeCrestZAtX(float wx)
        {
            if (wx <= -58.66f)
            {
                return Mathf.Lerp(130.46f, 128.30f, Mathf.InverseLerp(-64.38f, -58.66f, wx));
            }
            if (wx <= -52.28f)
            {
                return Mathf.Lerp(128.30f, 115.39f, Mathf.InverseLerp(-58.66f, -52.28f, wx));
            }
            if (wx <= 16.20f)
            {
                return Mathf.Lerp(115.39f, 88.96f, Mathf.InverseLerp(-52.28f, 16.20f, wx));
            }
            return Mathf.Lerp(88.96f, 90.38f, Mathf.InverseLerp(16.20f, 42.00f, wx));
        }

        // =====================================================================
        // 1. MONUMENTAL 6-BUTTRESS CONCRETE GRAVITY INTAKE HEADWALL & GANTRY CRANE
        // =====================================================================

        public static Mesh BuildGravityIntakeHeadwallAndGantryMesh(
            WorldVectorsManifest manifest,
            Vector2[] damCrestXZ,
            WorldHeightSampler sampler = null)
        {
            LandmarkAnchorManifest phLm = FindLandmarkById(manifest, "powerhouse");
            return BuildGravityIntakeHeadwallAndGantryMesh(
                damCrestXZ,
                manifest != null ? manifest.spillway : null,
                manifest != null ? manifest.hydraulics : null,
                phLm,
                sampler);
        }

        public static Mesh BuildGravityIntakeHeadwallAndGantryMesh(
            Vector2[] damCrestXZ,
            SpillwayManifest spillway,
            HydraulicDatumManifest hyd,
            LandmarkAnchorManifest powerhouseLm = null,
            WorldHeightSampler sampler = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            float crestY = hyd != null ? hyd.dam_crest_y : 96.5f;
            float resWaterY = hyd != null ? hyd.reservoir_water_y : 92.0f;
            const float headwallToeY = 38.0f;
            const float foundationSkirtY = 32.5f;
            const float courtyardApronY = 47.82f;
            const float crestHalfW = 6.2f;

            // Exact Spillway SE Bridge/Pier anchor -> Dam Crest Dogleg -> CFRD Transition (x = +42.0m)
            Vector2 weirCenter = (spillway != null && spillway.weir_center_xz != null && spillway.weir_center_xz.Length >= 2)
                ? new Vector2(spillway.weir_center_xz[0], spillway.weir_center_xz[1])
                : new Vector2(-103.02f, 154.59f);
            Vector2 flowDir2 = (spillway != null && spillway.flow_dir_xz != null && spillway.flow_dir_xz.Length >= 2)
                ? new Vector2(spillway.flow_dir_xz[0], spillway.flow_dir_xz[1]).normalized
                : new Vector2(-0.5297f, -0.8482f).normalized;
            Vector2 weirRight2 = new Vector2(flowDir2.y, -flowDir2.x); // NW (-0.8482, +0.5297)
            float totalWeirW = (spillway != null && spillway.weir_width_m > 10f) ? spillway.weir_width_m : 91.1f;

            Vector2 bridgeCenterXZ = weirCenter - flowDir2 * 1.2f;
            Vector2 seBridgeEndXZ = bridgeCenterXZ - weirRight2 * (totalWeirW * 0.5f + 5.8f); // (-58.49, 128.20)

            // Extract smooth intake crest spine from seBridgeEndXZ -> (-52.28, 115.39) -> (16.20, 88.96) -> (+42.00, 90.38)
            List<Vector2> rawKnots = new List<Vector2>(6) { seBridgeEndXZ };
            if (damCrestXZ != null && damCrestXZ.Length >= 6)
            {
                for (int i = 0; i < damCrestXZ.Length; i++)
                {
                    Vector2 p = damCrestXZ[i];
                    if (p.x > seBridgeEndXZ.x + 2.5f && p.x < IntakeTransitionX - 1.5f)
                    {
                        rawKnots.Add(p);
                    }
                    else if (p.x >= IntakeTransitionX - 1.5f && i > 0)
                    {
                        Vector2 prev = damCrestXZ[i - 1];
                        float t = Mathf.InverseLerp(prev.x, p.x, IntakeTransitionX);
                        rawKnots.Add(Vector2.Lerp(prev, p, t));
                        break;
                    }
                }
            }
            else
            {
                rawKnots.Add(new Vector2(-52.28f, 115.39f));
                rawKnots.Add(new Vector2(16.20f, 88.96f));
                rawKnots.Add(new Vector2(IntakeTransitionX, 90.38f));
            }

            // Resample intake spine into 28 fine stations with smoothed downstream miter normals
            const int spineCount = 29;
            List<Vector3> crestPts = ResamplePolylineUniformXZ(rawKnots, crestY, spineCount);
            int n = crestPts.Count;
            Vector3[] tangents = new Vector3[n];
            Vector3[] dnRights = new Vector3[n];

            for (int i = 0; i < n; i++)
            {
                Vector3 t = (i == 0) ? (crestPts[1] - crestPts[0])
                    : (i == n - 1 ? (crestPts[n - 1] - crestPts[n - 2]) : (crestPts[i + 1] - crestPts[i - 1]));
                t.y = 0f;
                if (t.sqrMagnitude < 1e-6f) t = Vector3.right;
                t.Normalize();
                tangents[i] = t;
                dnRights[i] = new Vector3(t.z, 0f, -t.x); // SW downstream normal
            }
            SmoothDirectionsInPlace(dnRights, passes: 4);

            // 1A. Continuous Monumental Battered Reinforced-Concrete Gravity Headwall (y = 32.5m -> 96.5m)
            //     Subdivided into 7 horizontal concrete form-tie lift bands on downstream face + upstream reservoir face!
            const float upBatter = 0.22f; // Steep 0.22 H:1V upstream gravity batter into 92m reservoir
            const float dnBatter = 0.145f; // Crisp 0.145 H:1V downstream gravity batter staying 100% clear of Powerhouse HV portals!

            float[] liftYs = { foundationSkirtY, headwallToeY, 48.0f, 58.0f, 68.0f, 78.0f, 87.5f, crestY };
            Color32[] liftCols =
            {
                ColGraniteCrevice,
                ColConcreteWaterline,
                ColConcreteWeathered,
                ColConcreteMid,
                ColConcreteMid,
                ColConcreteSunlit,
                ColConcreteSunlit,
                ColConcreteIvory
            };

            for (int i = 0; i < n - 1; i++)
            {
                Vector3 c0 = crestPts[i];
                Vector3 c1 = crestPts[i + 1];
                Vector3 dn0 = dnRights[i];
                Vector3 dn1 = dnRights[i + 1];
                Vector3 dnMid = (dn0 + dn1).normalized;
                Vector3 upMid = -dnMid;

                // Downstream battered concrete face lift courses + recessed horizontal form-tie bands
                for (int ly = 0; ly < liftYs.Length - 1; ly++)
                {
                    float yBot = liftYs[ly];
                    float yTop = liftYs[ly + 1];
                    float offBot = crestHalfW + (crestY - yBot) * dnBatter;
                    float offTop = crestHalfW + (crestY - yTop) * dnBatter;

                    Vector3 p00 = new Vector3(c0.x, yBot, c0.z) + dn0 * offBot;
                    Vector3 p10 = new Vector3(c1.x, yBot, c1.z) + dn1 * offBot;
                    Vector3 p11 = new Vector3(c1.x, yTop, c1.z) + dn1 * offTop;
                    Vector3 p01 = new Vector3(c0.x, yTop, c0.z) + dn0 * offTop;

                    b.AddRibbonQuad(
                        p00, p10, p11, p01,
                        liftCols[ly], liftCols[ly], liftCols[ly + 1], liftCols[ly + 1],
                        Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                        dnMid + Vector3.up * 0.16f);

                    // Horizontal concrete form-tie lift chamfer band at every pour joint above y = 46m
                    if (ly >= 2 && ly < liftYs.Length - 1)
                    {
                        Vector3 jSeg = p11 - p01;
                        float jLen = jSeg.magnitude;
                        if (jLen > 0.25f)
                        {
                            Quaternion jRot = Quaternion.LookRotation(jSeg / jLen, Vector3.up);
                            b.AddBox(
                                (p01 + p11) * 0.5f + dnMid * 0.09f,
                                new Vector3(0.22f, 0.24f, jLen + 0.06f),
                                ColConcreteFormBand,
                                jRot);
                        }
                    }
                }

                // Upstream gravity concrete face + reservoir waterline mineral band around y = 92.0m
                float yWL1 = resWaterY + 0.85f;
                float yWL0 = resWaterY - 2.35f;
                Vector3 uCr0 = c0 - dn0 * crestHalfW;
                Vector3 uCr1 = c1 - dn1 * crestHalfW;
                Vector3 uWH0 = new Vector3(c0.x, yWL1, c0.z) - dn0 * (crestHalfW + (crestY - yWL1) * upBatter);
                Vector3 uWH1 = new Vector3(c1.x, yWL1, c1.z) - dn1 * (crestHalfW + (crestY - yWL1) * upBatter);
                Vector3 uWL0 = new Vector3(c0.x, yWL0, c0.z) - dn0 * (crestHalfW + (crestY - yWL0) * upBatter);
                Vector3 uWL1 = new Vector3(c1.x, yWL0, c1.z) - dn1 * (crestHalfW + (crestY - yWL0) * upBatter);
                Vector3 uToe0 = new Vector3(c0.x, foundationSkirtY, c0.z) - dn0 * (crestHalfW + (crestY - foundationSkirtY) * upBatter);
                Vector3 uToe1 = new Vector3(c1.x, foundationSkirtY, c1.z) - dn1 * (crestHalfW + (crestY - foundationSkirtY) * upBatter);

                b.AddRibbonQuad(uWH0, uWH1, uCr1, uCr0, ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upMid + Vector3.up * 0.22f);
                b.AddRibbonQuad(uWL0, uWL1, uWH1, uWH0, ColConcreteWaterline, ColConcreteWaterline, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upMid + Vector3.up * 0.22f);
                b.AddRibbonQuad(uToe0, uToe1, uWL1, uWL0, ColGraniteCrevice, ColGraniteCrevice, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upMid + Vector3.up * 0.22f);

                // 12.4m Crest Asphalt Highway Deck, Cream Center Dashes, 1.25m Wave Parapet, Sidewalk & W-Beam Guardrails
                Vector3 dCr0 = c0 + dn0 * crestHalfW;
                Vector3 dCr1 = c1 + dn1 * crestHalfW;
                b.AddQuad(uCr0, dCr0, dCr1, uCr1, ColAsphalt, Vector3.up);

                AppendCrestRoadSegmentDetails(b, c0, c1, dnMid, crestHalfW, includeLamp: (i % 6 == 2));
            }

            // Solid end caps on headwall monolith
            {
                Vector3 cS = crestPts[0], dnS = dnRights[0];
                b.AddQuad(
                    new Vector3(cS.x, foundationSkirtY, cS.z) - dnS * (crestHalfW + (crestY - foundationSkirtY) * upBatter),
                    new Vector3(cS.x, foundationSkirtY, cS.z) + dnS * (crestHalfW + (crestY - foundationSkirtY) * dnBatter),
                    cS + dnS * crestHalfW,
                    cS - dnS * crestHalfW,
                    ColConcreteWeathered,
                    -tangents[0]);

                Vector3 cE = crestPts[n - 1], dnE = dnRights[n - 1];
                b.AddQuad(
                    new Vector3(cE.x, foundationSkirtY, cE.z) + dnE * (crestHalfW + (crestY - foundationSkirtY) * dnBatter),
                    new Vector3(cE.x, foundationSkirtY, cE.z) - dnE * (crestHalfW + (crestY - foundationSkirtY) * upBatter),
                    cE - dnE * crestHalfW,
                    cE + dnE * crestHalfW,
                    ColConcreteWeathered,
                    tangents[n - 1]);
            }

            // 1B. 6 Tall Sculpted Battered Concrete Buttress Piers (+3.2m proud relief!)
            //     Framing 3 Deep-Recessed Penstock Intake Bays (H1, H2, H3) + Trashrack Screens + Gate-Guide Grooves!
            //     Stations u along intake spine: 6 buttresses at u = [0.10, 0.25, 0.41, 0.57, 0.73, 0.89]
            //     The 3 primary penstock intake bays sit in slots (0->1), (2->3), (4->5), aligned directly behind Powerhouse units H1, H2, H3!
            float[] buttressUs = { 0.09f, 0.25f, 0.41f, 0.57f, 0.73f, 0.89f };
            for (int p = 0; p < buttressUs.Length; p++)
            {
                SampleSpineAtFraction(crestPts, tangents, dnRights, buttressUs[p], out Vector3 pCrest, out Vector3 pTang, out Vector3 pDn);
                Quaternion pierRot = Quaternion.LookRotation(pDn, Vector3.up); // +Z = SW downstream, +X = NW/SE along wall

                float wallFaceTop = crestHalfW;
                float wallFaceBot = crestHalfW + (crestY - foundationSkirtY) * dnBatter;

                // Main battered concrete buttress pier (+3.2m proud at top, +4.4m proud at base, y = 32.5m -> 96.2m)
                Vector3 baseCenter = new Vector3(pCrest.x, foundationSkirtY, pCrest.z) + pDn * (wallFaceBot + 1.85f);
                Vector3 topTarget = new Vector3(pCrest.x, crestY - 0.28f, pCrest.z) + pDn * (wallFaceTop + 1.45f);
                Vector3 localDelta = Quaternion.Inverse(pierRot) * (topTarget - baseCenter);

                b.AddFrustumBox(
                    baseCenter,
                    bottomSizeXZ: new Vector2(4.65f, 5.20f),
                    topSizeXZ: new Vector2(3.35f, 3.65f),
                    height: crestY - 0.28f - foundationSkirtY,
                    bottomColor: ColConcreteWaterline,
                    topColor: ColConcreteIvory,
                    rot: pierRot,
                    topOffsetXZ: new Vector2(localDelta.x, localDelta.z),
                    capTop: true);

                // Sculpted flared concrete capital corbel supporting crest sidewalk & chamfered nose pilaster
                Vector3 capPos = new Vector3(pCrest.x, crestY - 1.55f, pCrest.z) + pDn * (wallFaceTop + 1.85f);
                b.AddFrustumBox(
                    capPos - Vector3.up * 1.65f,
                    new Vector2(3.45f, 3.55f),
                    new Vector2(4.15f, 4.35f),
                    1.95f,
                    ColConcreteMid,
                    ColConcreteIvory,
                    pierRot);

                // Horizontal form-tie collar bands wrapping each buttress pier at y = 54, 68, 83m
                foreach (float bandY in new[] { 54.0f, 68.0f, 83.0f })
                {
                    float frac = Mathf.InverseLerp(foundationSkirtY, crestY - 0.28f, bandY);
                    Vector3 bPos = Vector3.Lerp(baseCenter, topTarget, frac);
                    float wX = Mathf.Lerp(4.78f, 3.48f, frac);
                    float dZ = Mathf.Lerp(5.32f, 3.78f, frac);
                    b.AddBox(bPos, new Vector3(wX, 0.34f, dZ), ColConcreteFormBand, pierRot);
                }

                // Matching Upstream Reservoir Trashrack Pier (+2.8m into reservoir)
                Vector3 upPierBase = new Vector3(pCrest.x, foundationSkirtY + 8.0f, pCrest.z) - pDn * (crestHalfW + 1.6f);
                b.AddFrustumBox(
                    upPierBase,
                    new Vector2(3.2f, 4.8f),
                    new Vector2(2.6f, 3.6f),
                    crestY - (foundationSkirtY + 8.0f),
                    ColConcreteWaterline,
                    ColConcreteSunlit,
                    pierRot);
            }

            // 3 Deep-Recessed Penstock Intake Bays (between piers 0-1, 2-3, 4-5) + 2 Recessed Relief Bays (1-2, 3-4)
            for (int bay = 0; bay < 5; bay++)
            {
                float uMid = (buttressUs[bay] + buttressUs[bay + 1]) * 0.5f;
                SampleSpineAtFraction(crestPts, tangents, dnRights, uMid, out Vector3 bCrest, out Vector3 bTang, out Vector3 bDn);
                Quaternion bayRot = Quaternion.LookRotation(bDn, Vector3.up);
                bool isPenstockBay = (bay % 2 == 0); // Bays 0, 2, 4 -> Units H1, H2, H3!

                if (isPenstockBay)
                {
                    // (i) Upper Deep-Recessed Gate-Shaft & Trashrack Screen Bay (y = 70.5m .. 92.0m)
                    float slotMidY = 81.2f;
                    float wallOffSlot = crestHalfW + (crestY - slotMidY) * dnBatter;
                    Vector3 slotCenter = new Vector3(bCrest.x, slotMidY, bCrest.z) + bDn * (wallOffSlot + 0.35f);

                    // Concrete gate-house lintel hood & sill collar
                    b.AddBox(slotCenter + Vector3.up * 10.6f + bDn * 0.55f, new Vector3(11.4f, 1.35f, 1.85f), ColConcreteIvory, bayRot);
                    b.AddBox(slotCenter - Vector3.up * 10.4f + bDn * 0.55f, new Vector3(11.4f, 1.15f, 1.75f), ColConcreteSunlit, bayRot);

                    // Dark recessed hydraulic water-intake / emergency gate slot cavity
                    b.AddBox(slotCenter, new Vector3(9.6f, 19.4f, 0.95f), ColSluiceVoid, bayRot);

                    // Twin vertical galvanized steel hydraulic gate-guide grooves & side rails
                    foreach (float gx in new[] { -4.85f, 4.85f })
                    {
                        b.AddBox(slotCenter + bTang * gx + bDn * 0.52f, new Vector3(0.56f, 20.2f, 0.86f), ColSteelGalv, bayRot);
                        b.AddBox(slotCenter + bTang * (gx * 0.94f) + bDn * 0.62f, new Vector3(0.22f, 19.8f, 0.42f), ColSteelDark, bayRot);
                    }

                    // Galvanized steel trashrack bar screen grille (9 vertical bars + 5 horizontal stiffener tie-bars)
                    for (int tb = -4; tb <= 4; tb++)
                    {
                        b.AddBox(slotCenter + bTang * (tb * 1.02f) + bDn * 0.38f, new Vector3(0.16f, 18.8f, 0.24f), ColSteelGalv, bayRot);
                    }
                    for (int hb = -2; hb <= 2; hb++)
                    {
                        b.AddBox(slotCenter + Vector3.up * (hb * 3.6f) + bDn * 0.44f, new Vector3(9.4f, 0.24f, 0.28f), ColSteelMid, bayRot);
                    }

                    // Hydraulic servomotor hoist cylinder & maintenance headstock on crest edge above each penstock bay
                    Vector3 servoBase = new Vector3(bCrest.x, crestY + 0.15f, bCrest.z) + bDn * 3.85f;
                    b.AddBox(servoBase + Vector3.up * 0.45f, new Vector3(2.4f, 0.9f, 1.5f), ColConcreteIvory, bayRot);
                    b.AddCylinderY(servoBase + Vector3.up * 0.9f, 2.85f, 0.36f, 0.32f, 8, ColOxideRedGate, bayRot);
                    b.AddCylinderY(servoBase + Vector3.up * 3.75f, 1.15f, 0.16f, 0.16f, 6, ColSteelGalv, bayRot);

                    // (ii) Lower Inclined Reinforced-Concrete & Steel-Ringed Penstock Portal Barrel (y = 45.0m .. 67.5m)
                    float yPenTop = 65.5f;
                    float yPenBot = 46.2f;
                    Vector3 penTop = new Vector3(bCrest.x, yPenTop, bCrest.z) + bDn * (crestHalfW + (crestY - yPenTop) * dnBatter + 0.65f);
                    Vector3 penBot = new Vector3(bCrest.x, yPenBot, bCrest.z) + bDn * (crestHalfW + (crestY - yPenBot) * dnBatter + 4.2f);

                    // Concrete penstock saddle portal & dark recessed penstock collar + 5 steel stiffener rings
                    b.AddFrustumBox(
                        new Vector3(penBot.x, courtyardApronY - 2.5f, penBot.z) - bDn * 1.2f,
                        new Vector2(9.2f, 6.8f),
                        new Vector2(7.6f, 4.8f),
                        11.5f,
                        ColConcreteWaterline,
                        ColConcreteSunlit,
                        bayRot);
                    b.AddTubeAlongPolyline(new[] { penTop, penBot }, 3.15f, 3.35f, 10, ColPenstockSteel, ColSteelDark);
                    for (int sr = 1; sr <= 4; sr++)
                    {
                        float tRing = sr / 5.0f;
                        Vector3 rPos = Vector3.Lerp(penTop, penBot, tRing);
                        Quaternion rRot = Quaternion.LookRotation((penBot - penTop).normalized, Vector3.up) * Quaternion.Euler(90f, 0f, 0f);
                        b.AddCylinderY(rPos - (penBot - penTop).normalized * 0.22f, 0.44f, 3.52f, 3.52f, 10, ColSteelGalv, rRot);
                    }

                    // (iii) Upstream submerged/waterline trashrack intake bay on NE reservoir face
                    Vector3 upSlot = new Vector3(bCrest.x, resWaterY - 5.5f, bCrest.z) - bDn * (crestHalfW + 1.85f);
                    b.AddBox(upSlot, new Vector3(8.8f, 14.5f, 1.4f), ColSluiceVoid, bayRot);
                    for (int ub = -3; ub <= 3; ub++)
                    {
                        b.AddBox(upSlot + bTang * (ub * 1.15f) - bDn * 0.65f, new Vector3(0.18f, 14.0f, 0.24f), ColSteelGalv, bayRot);
                    }
                }
                else
                {
                    // Intermediate non-penstock gravity bays (1 & 3): recessed architectural relief panel + vertical drainage flute
                    float midY = 69.0f;
                    float offMid = crestHalfW + (crestY - midY) * dnBatter;
                    Vector3 pMid = new Vector3(bCrest.x, midY, bCrest.z) + bDn * (offMid + 0.35f);
                    b.AddBox(pMid, new Vector3(1.15f, 44.0f, 0.65f), ColConcreteWeathered, bayRot);
                    b.AddBox(pMid + bDn * 0.38f, new Vector3(0.32f, 43.5f, 0.32f), ColSteelMid, bayRot);
                }
            }

            // 1C. 2 Full-Width Cantilevered Concrete Inspection Catwalk Galleries (y = 68.0m & y = 83.0m)
            //     with Concrete Corbel Brackets, Galvanized Safety Railings, Amber Lamps & Connecting Stairs!
            AppendIntakeCantileveredCatwalkGallery(b, crestPts, tangents, dnRights, crestY, crestHalfW, dnBatter, galleryY: 68.0f);
            AppendIntakeCantileveredCatwalkGallery(b, crestPts, tangents, dnRights, crestY, crestHalfW, dnBatter, galleryY: 83.0f);
            AppendIntakeGalleryConnectingStairs(b, crestPts, tangents, dnRights, crestY, crestHalfW, dnBatter, courtyardApronY);

            // 1D. High-Detail Rail-Mounted Yellow Intake Gantry Crane Along Crest (steel rails, 4 wheeled bogies,
            //     portal legs, cross-girder, hoist house, grooved cable drum, caged ladder & handrails!)
            AppendMasterIntakeGantryCraneAndRails(b, crestPts, tangents, dnRights, crestY);

            // 1E. Clean Concrete Forebay / West Intake Courtyard Apron (x ~ -128..+38, y = 47.82m) +
            //     East CFRD Gravity Wrap-Around Retaining Transition Wall (x = +42.0m, matching ref_01.jpg & ref_05.jpg)!
            AppendIntakeForecourtAndCfrdTransitionWall(
                b,
                crestPts,
                tangents,
                dnRights,
                crestY,
                courtyardApronY,
                foundationSkirtY,
                weirCenter,
                flowDir2,
                weirRight2,
                totalWeirW);

            return b.ToMesh("DamGravityIntakeHeadwall_Mesh");
        }

        private static void AppendIntakeCantileveredCatwalkGallery(
            GhibliMeshBuilder b,
            List<Vector3> crestPts,
            Vector3[] tangents,
            Vector3[] dnRights,
            float crestY,
            float crestHalfW,
            float dnBatter,
            float galleryY)
        {
            int n = crestPts.Count;
            const float deckWidth = 2.65f;
            float wallOff = crestHalfW + (crestY - galleryY) * dnBatter;

            for (int i = 1; i < n - 2; i++)
            {
                Vector3 c0 = crestPts[i];
                Vector3 c1 = crestPts[i + 1];
                Vector3 dn0 = dnRights[i];
                Vector3 dn1 = dnRights[i + 1];
                Vector3 dnMid = (dn0 + dn1).normalized;

                Vector3 in0 = new Vector3(c0.x, galleryY, c0.z) + dn0 * (wallOff + 1.45f);
                Vector3 in1 = new Vector3(c1.x, galleryY, c1.z) + dn1 * (wallOff + 1.45f);
                Vector3 out0 = in0 + dn0 * deckWidth;
                Vector3 out1 = in1 + dn1 * deckWidth;

                Vector3 seg = out1 - out0;
                float segLen = seg.magnitude;
                if (segLen < 0.2f) continue;

                Quaternion rot = Quaternion.LookRotation(seg / segLen, Vector3.up);
                Vector3 deckMid = (in0 + in1 + out0 + out1) * 0.25f;

                // Cantilevered concrete walkway slab + yellow safety toe-kick curb
                b.AddBox(deckMid - Vector3.up * 0.18f, new Vector3(deckWidth, 0.36f, segLen + 0.12f), ColConcreteIvory, rot);
                b.AddBox((out0 + out1) * 0.5f + Vector3.up * 0.10f - dnMid * 0.08f, new Vector3(0.14f, 0.20f, segLen + 0.12f), ColGantryYellow, rot);

                // Galvanized steel tubular top & mid safety railings + stanchion posts
                Vector3 railMid = (out0 + out1) * 0.5f - dnMid * 0.10f;
                b.AddBox(railMid + Vector3.up * 1.06f, new Vector3(0.08f, 0.08f, segLen + 0.10f), ColSteelGalv, rot);
                b.AddBox(railMid + Vector3.up * 0.58f, new Vector3(0.06f, 0.06f, segLen + 0.10f), ColSteelGalv, rot);
                b.AddBox(out0 - dn0 * 0.10f + Vector3.up * 0.54f, new Vector3(0.09f, 1.10f, 0.09f), ColSteelDark, rot);

                // Concrete triangular cantilever corbel bracket & nocturnal bulkhead lamp every 3 segments
                if (i % 3 == 0)
                {
                    Quaternion brkRot = Quaternion.LookRotation(dn0, Vector3.up);
                    b.AddFrustumBox(
                        in0 - Vector3.up * 1.45f + dn0 * 0.55f,
                        new Vector2(0.48f, 0.85f),
                        new Vector2(0.48f, deckWidth * 0.88f),
                        1.25f,
                        ColConcreteWeathered,
                        ColConcreteSunlit,
                        brkRot,
                        new Vector2(0f, deckWidth * 0.36f));

                    b.AddBox(in0 + Vector3.up * 2.15f + dn0 * 0.16f, new Vector3(0.28f, 0.32f, 0.24f), ColLanternBulb, brkRot);
                }
            }
        }

        private static void AppendIntakeGalleryConnectingStairs(
            GhibliMeshBuilder b,
            List<Vector3> crestPts,
            Vector3[] tangents,
            Vector3[] dnRights,
            float crestY,
            float crestHalfW,
            float dnBatter,
            float courtyardY)
        {
            // Connect 48m courtyard -> 68m lower gallery (near u = 0.17), 68m -> 83m gallery (near u = 0.49), 83m -> 96.5m crest (near u = 0.81)
            (float uStart, float uEnd, float y0, float y1)[] flights =
            {
                (0.14f, 0.22f, courtyardY + 0.2f, 68.0f),
                (0.45f, 0.53f, 68.0f, 83.0f),
                (0.77f, 0.84f, 83.0f, crestY)
            };

            for (int f = 0; f < flights.Length; f++)
            {
                var fl = flights[f];
                SampleSpineAtFraction(crestPts, tangents, dnRights, fl.uStart, out Vector3 cA, out _, out Vector3 dnA);
                SampleSpineAtFraction(crestPts, tangents, dnRights, fl.uEnd, out Vector3 cB, out _, out Vector3 dnB);

                float offA = crestHalfW + (crestY - fl.y0) * dnBatter + 3.15f;
                float offB = crestHalfW + (crestY - fl.y1) * dnBatter + 3.15f;
                Vector3 pA = new Vector3(cA.x, fl.y0, cA.z) + dnA * offA;
                Vector3 pB = new Vector3(cB.x, fl.y1, cB.z) + dnB * offB;

                Vector3 span = pB - pA;
                float spanLen = span.magnitude;
                if (spanLen < 1.0f) continue;

                Vector3 dnAvg = ((dnA + dnB) * 0.5f).normalized;
                Quaternion flightRot = Quaternion.LookRotation(span / spanLen, Vector3.up);
                Quaternion treadRot = Quaternion.LookRotation(new Vector3(span.x, 0f, span.z).normalized, Vector3.up);

                // Twin galvanized steel channel stringers + handrails
                foreach (float side in new[] { -0.56f, 0.56f })
                {
                    Vector3 lat = dnAvg * side;
                    b.AddBox((pA + pB) * 0.5f + lat, new Vector3(0.10f, 0.28f, spanLen), ColSteelMid, flightRot);
                    b.AddBox((pA + pB) * 0.5f + lat + Vector3.up * 0.98f, new Vector3(0.065f, 0.065f, spanLen), ColSteelGalv, flightRot);
                    b.AddBox((pA + pB) * 0.5f + lat + Vector3.up * 0.52f, new Vector3(0.05f, 0.05f, spanLen), ColSteelGalv, flightRot);
                }

                int steps = Mathf.Clamp(Mathf.RoundToInt((fl.y1 - fl.y0) / 0.42f), 10, 42);
                for (int s = 0; s <= steps; s++)
                {
                    float t = s / (float)steps;
                    Vector3 stPos = Vector3.Lerp(pA, pB, t);
                    b.AddBox(stPos, new Vector3(1.06f, 0.08f, 0.36f), ColSteelGalv, treadRot);
                    if (s % 5 == 0)
                    {
                        b.AddBox(stPos - dnAvg * 0.56f + Vector3.up * 0.50f, new Vector3(0.06f, 1.0f, 0.06f), ColSteelDark, treadRot);
                        b.AddBox(stPos + dnAvg * 0.56f + Vector3.up * 0.50f, new Vector3(0.06f, 1.0f, 0.06f), ColSteelDark, treadRot);
                    }
                }
            }
        }

        private static void AppendMasterIntakeGantryCraneAndRails(
            GhibliMeshBuilder b,
            List<Vector3> crestPts,
            Vector3[] tangents,
            Vector3[] dnRights,
            float crestY)
        {
            const float railGauge = 6.2f;
            const float railCenterOffsetDn = -1.65f; // Slightly toward upstream intake slots

            // 1. Full-length Twin Steel Crane Rail Beams + Concrete Plinths along the Intake Monolith Crest
            int n = crestPts.Count;
            for (int i = 1; i < n - 2; i++)
            {
                Vector3 a = crestPts[i];
                Vector3 c = crestPts[i + 1];
                Vector3 seg = c - a;
                float len = seg.magnitude;
                if (len < 0.2f) continue;

                Vector3 dn = (dnRights[i] + dnRights[i + 1]).normalized;
                Quaternion rot = Quaternion.LookRotation(seg / len, Vector3.up);
                Vector3 mid = (a + c) * 0.5f + dn * railCenterOffsetDn;

                foreach (float side in new[] { -1f, 1f })
                {
                    Vector3 rPos = mid + dn * (side * railGauge * 0.5f);
                    b.AddBox(rPos + Vector3.up * 0.06f, new Vector3(0.42f, 0.12f, len + 0.08f), ColConcreteIvory, rot);
                    b.AddBox(rPos + Vector3.up * 0.18f, new Vector3(0.18f, 0.16f, len + 0.08f), ColSteelDark, rot);
                }
            }

            // End hydraulic rail buffer stops
            foreach (float uEnd in new[] { 0.06f, 0.92f })
            {
                SampleSpineAtFraction(crestPts, tangents, dnRights, uEnd, out Vector3 ePt, out Vector3 eTang, out Vector3 eDn);
                Quaternion eRot = Quaternion.LookRotation(eTang, Vector3.up);
                foreach (float side in new[] { -1f, 1f })
                {
                    Vector3 stopPos = ePt + eDn * (railCenterOffsetDn + side * railGauge * 0.5f) + Vector3.up * 0.42f;
                    b.AddBox(stopPos, new Vector3(0.48f, 0.56f, 0.52f), ColGantryYellow, eRot);
                }
            }

            // 2. High-Detail Yellow Intake Gantry Crane parked at u = 0.43 (x ~ -18m, matching ref_03.jpg & ref_05.jpg!)
            SampleSpineAtFraction(crestPts, tangents, dnRights, 0.43f, out Vector3 craneBase, out Vector3 cTang, out Vector3 cDn);
            Vector3 origin = craneBase + cDn * railCenterOffsetDn + Vector3.up * 0.24f;
            Quaternion cRot = Quaternion.LookRotation(cTang, Vector3.up); // +Z = along rails (SE), +X = SW downstream
            Vector3 GP(float xCross, float y, float zAlong) => origin + cRot * new Vector3(xCross, y, zAlong);

            const float legSpanAlongZ = 9.4f;
            const float girderBottomY = 9.2f;
            float halfGaugeX = railGauge * 0.5f;
            float halfSpanZ = legSpanAlongZ * 0.5f;

            // 4 Wheeled Steel Bogie End-Trucks (8 flanged steel wheels) + 4 Tapered A-Frame Box-Girder Portal Legs
            foreach (float sx in new[] { -1f, 1f })
            {
                float rx = sx * halfGaugeX;
                foreach (float sz in new[] { -1f, 1f })
                {
                    float fz = sz * halfSpanZ;
                    // Bogie beam, gearbox housing & twin flanged cylindrical steel wheels
                    b.AddBox(GP(rx, 0.44f, fz), new Vector3(0.84f, 0.72f, 2.65f), ColSteelDark, cRot);
                    b.AddBox(GP(rx + sx * 0.36f, 0.48f, fz), new Vector3(0.28f, 0.42f, 0.76f), ColGantryYellowShade, cRot);
                    Quaternion wheelRot = cRot * Quaternion.Euler(0f, 0f, -90f);
                    b.AddCylinderY(GP(rx - 0.46f, 0.34f, fz - 0.78f), 0.92f, 0.32f, 0.32f, 10, ColSteelGalv, wheelRot);
                    b.AddCylinderY(GP(rx - 0.46f, 0.34f, fz + 0.78f), 0.92f, 0.32f, 0.32f, 10, ColSteelGalv, wheelRot);

                    // Tapered portal leg rising to overhead girder knee
                    Vector3 foot = GP(rx, 0.78f, fz);
                    Vector3 knee = GP(rx, girderBottomY, fz * 0.76f);
                    AppendBoxStrut(b, foot, knee, 0.58f, 0.64f, ColGantryYellow, ColGantryYellowShade);
                }

                // Side K-bracing & mid-height portal tie-beam
                AppendBoxStrut(b, GP(rx, 4.8f, -halfSpanZ * 0.88f), GP(rx, 4.8f, halfSpanZ * 0.88f), 0.40f, 0.44f, ColGantryYellow, ColGantryYellowShade);
                AppendBoxStrut(b, GP(rx, 1.1f, -halfSpanZ * 0.94f), GP(rx, 4.8f, 0f), 0.22f, 0.22f, ColSteelGalv, ColSteelMid);
                AppendBoxStrut(b, GP(rx, 1.1f,  halfSpanZ * 0.94f), GP(rx, 4.8f, 0f), 0.22f, 0.22f, ColSteelGalv, ColSteelMid);
            }

            // Cross-rail portal end-beams & diagonal sway knee-braces
            foreach (float sz in new[] { -1f, 1f })
            {
                float kz = sz * halfSpanZ * 0.76f;
                b.AddBox(GP(0f, girderBottomY + 0.56f, kz), new Vector3(railGauge + 2.6f, 1.18f, 0.78f), ColGantryYellow, cRot);
                AppendBoxStrut(b, GP(-halfGaugeX, girderBottomY - 1.9f, kz), GP(-halfGaugeX + 1.6f, girderBottomY + 0.3f, kz), 0.24f, 0.24f, ColGantryYellowShade, ColGantryYellow);
                AppendBoxStrut(b, GP( halfGaugeX, girderBottomY - 1.9f, kz), GP( halfGaugeX - 1.6f, girderBottomY + 0.3f, kz), 0.24f, 0.24f, ColGantryYellowShade, ColGantryYellow);
            }

            // Twin Travelling Overhead Box Cross-Girders + Cantilevered Upstream Intake Jib + Service Deck
            foreach (float sz in new[] { -1f, 1f })
            {
                float gz = sz * halfSpanZ * 0.58f;
                b.AddBox(GP(-0.45f, girderBottomY + 0.85f, gz), new Vector3(railGauge + 3.8f, 1.38f, 0.82f), ColGantryYellow, cRot);
            }
            b.AddBox(GP(-0.45f, girderBottomY + 1.60f, 0f), new Vector3(railGauge + 3.6f, 0.20f, legSpanAlongZ * 0.82f), ColSteelMid, cRot);

            // Galvanized top safety handrails around gantry service platform
            float platHalfX = (railGauge + 3.5f) * 0.5f;
            float platHalfZ = legSpanAlongZ * 0.40f;
            foreach (float sx in new[] { -1f, 1f })
            {
                b.AddBox(GP(-0.45f + sx * platHalfX, girderBottomY + 2.68f, 0f), new Vector3(0.08f, 0.08f, platHalfZ * 2f), ColSteelGalv, cRot);
                b.AddBox(GP(-0.45f + sx * platHalfX, girderBottomY + 2.18f, 0f), new Vector3(0.06f, 0.06f, platHalfZ * 2f), ColSteelGalv, cRot);
            }
            foreach (float sz in new[] { -1f, 1f })
            {
                b.AddBox(GP(-0.45f, girderBottomY + 2.68f, sz * platHalfZ), new Vector3(platHalfX * 2f, 0.08f, 0.08f), ColSteelGalv, cRot);
                b.AddBox(GP(-0.45f, girderBottomY + 2.18f, sz * platHalfZ), new Vector3(platHalfX * 2f, 0.06f, 0.06f), ColSteelGalv, cRot);
            }

            // Corrugated Oxide-Red Hoist Machinery House + Operator Cabin + Grooved Steel Cable Drum & 80T Hook Block!
            Vector3 housePos = GP(-0.25f, girderBottomY + 2.95f, 0f);
            b.AddBox(housePos, new Vector3(5.2f, 2.55f, 5.4f), ColOxideRedGate, cRot);
            b.AddGableRoof(housePos + Vector3.up * 1.28f, 5.65f, 0.58f, 5.85f, ColConcreteIvory, ColOxideRedDark, cRot);
            foreach (float wz in new[] { -1.35f, 1.35f })
            {
                b.AddBox(housePos + cRot * new Vector3(2.62f, 0.16f, wz), new Vector3(0.14f, 1.05f, 1.35f), ColAmberWindow, cRot);
                b.AddBox(housePos + cRot * new Vector3(-2.62f, 0.16f, wz), new Vector3(0.14f, 1.05f, 1.35f), ColAmberWindow, cRot);
            }

            // Grooved Cylindrical Steel Hoist Cable Drum + Gearbox + 4 Wire Ropes + Travelling Hook Block
            Quaternion drumRot = cRot * Quaternion.Euler(90f, 0f, 0f);
            b.AddCylinderY(GP(-0.65f, girderBottomY + 0.95f, -1.65f), 3.30f, 0.62f, 0.62f, 12, ColSteelDark, drumRot);
            for (int gr = -3; gr <= 3; gr++)
            {
                b.AddCylinderY(GP(-0.65f, girderBottomY + 0.95f, gr * 0.42f - 0.04f), 0.08f, 0.67f, 0.67f, 10, ColSteelGalv, drumRot);
            }
            Vector3 hookBlockPos = GP(-0.65f, 4.15f, 0f);
            b.AddBox(hookBlockPos, new Vector3(0.95f, 0.78f, 2.45f), ColGantryYellow, cRot);
            b.AddBox(hookBlockPos - Vector3.up * 0.45f, new Vector3(0.32f, 0.52f, 0.65f), ColSteelDark, cRot);
            foreach (float rz in new[] { -0.85f, -0.30f, 0.30f, 0.85f })
            {
                b.AddCylinderY(GP(-0.65f, 4.50f, rz), girderBottomY + 0.5f - 4.50f, 0.045f, 0.045f, 4, ColSteelDark);
            }

            // Full-Height Caged Safety Ladder (twin stringers + rungs + 7 concentric safety hoop rings)
            float ladX = halfGaugeX + 0.46f;
            float ladZ = halfSpanZ * 0.82f;
            b.AddBox(GP(ladX, 5.4f, ladZ - 0.24f), new Vector3(0.06f, 9.6f, 0.06f), ColSteelGalv, cRot);
            b.AddBox(GP(ladX, 5.4f, ladZ + 0.24f), new Vector3(0.06f, 9.6f, 0.06f), ColSteelGalv, cRot);
            for (int rg = 0; rg < 22; rg++)
            {
                b.AddBox(GP(ladX, 0.9f + rg * 0.42f, ladZ), new Vector3(0.05f, 0.05f, 0.48f), ColSteelGalv, cRot);
            }
            for (int hp = 0; hp < 7; hp++)
            {
                b.AddTorusRing(GP(ladX + 0.34f, 2.4f + hp * 1.25f, ladZ), 0.38f, 0.032f, 8, 4, ColGantryYellow, cRot);
            }
        }

        private static void AppendIntakeForecourtAndCfrdTransitionWall(
            GhibliMeshBuilder b,
            List<Vector3> crestPts,
            Vector3[] tangents,
            Vector3[] dnRights,
            float crestY,
            float courtyardY,
            float skirtBotY,
            Vector2 weirCenter,
            Vector2 flowDir2,
            Vector2 weirRight2,
            float totalWeirW)
        {
            // 1. Paved Industrial Concrete Intake Forecourt & West Courtyard Apron (sealing x ~ -128..-58 between Spillway SE wall & Powerhouse!)
            Vector3 flowFwd = new Vector3(flowDir2.x, 0f, flowDir2.y);
            Vector3 weirRight = new Vector3(weirRight2.x, 0f, weirRight2.y); // NW

            Vector3 spSeTop = new Vector3(weirCenter.x, courtyardY, weirCenter.y) - weirRight * (totalWeirW * 0.5f + 2.2f) + flowFwd * 18.0f;
            Vector3 spSeMid = new Vector3(weirCenter.x, courtyardY, weirCenter.y) - weirRight * (totalWeirW * 0.5f - 6.0f) + flowFwd * 68.0f;
            Vector3 spSeBot = new Vector3(weirCenter.x, courtyardY, weirCenter.y) - weirRight * (totalWeirW * 0.5f - 14.5f) + flowFwd * 116.0f;

            SampleSpineAtFraction(crestPts, tangents, dnRights, 0.04f, out Vector3 inW, out _, out Vector3 dnW);
            SampleSpineAtFraction(crestPts, tangents, dnRights, 0.42f, out Vector3 inM, out _, out Vector3 dnM);
            SampleSpineAtFraction(crestPts, tangents, dnRights, 0.88f, out Vector3 inE, out _, out Vector3 dnE);

            Vector3 hwW = new Vector3(inW.x, courtyardY, inW.z) + dnW * 12.0f;
            Vector3 hwM = new Vector3(inM.x, courtyardY, inM.z) + dnM * 12.0f;
            Vector3 hwE = new Vector3(inE.x, courtyardY, inE.z) + dnE * 12.0f;

            Vector3 phW = hwW + dnW * 24.0f;
            Vector3 phM = hwM + dnM * 19.5f;
            Vector3 phE = hwE + dnE * 19.5f;

            // Courtyard paved concrete slabs + deep foundation apron skirts down to skirtBotY
            b.AddQuad(spSeTop, hwW, phW, spSeMid, ColConcreteMid, Vector3.up);
            b.AddQuad(spSeMid, phW, phW + dnW * 18.0f, spSeBot, ColConcreteWeathered, Vector3.up);
            b.AddQuad(hwW, hwM, phM, phW, ColConcreteMid, Vector3.up);
            b.AddQuad(hwM, hwE, phE, phM, ColConcreteMid, Vector3.up);

            // Front retaining wall under the West Courtyard pocket facing the Dividing Mole / Tailrace
            Vector3 fA = spSeBot;
            Vector3 fB = phW + dnW * 18.0f;
            Vector3 fOut = Vector3.Cross(Vector3.up, (fB - fA).normalized).normalized;
            if (fOut.z > 0f) fOut = -fOut;
            b.AddRibbonQuad(
                new Vector3(fA.x, skirtBotY, fA.z),
                new Vector3(fB.x, skirtBotY, fB.z),
                fB,
                fA,
                ColGraniteCrevice, ColGraniteCrevice, ColConcreteSunlit, ColConcreteSunlit,
                Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                fOut);

            // Safety railing along West Courtyard front edge
            float edgeLen = Vector3.Distance(fA, fB);
            if (edgeLen > 2.0f)
            {
                Quaternion eRot = Quaternion.LookRotation((fB - fA) / edgeLen, Vector3.up);
                b.AddBox((fA + fB) * 0.5f + Vector3.up * 0.20f, new Vector3(0.65f, 0.40f, edgeLen), ColConcreteIvory, eRot);
                b.AddBox((fA + fB) * 0.5f + Vector3.up * 0.96f, new Vector3(0.08f, 0.08f, edgeLen), ColGantryYellow, eRot);
            }

            // 2. East Concrete Gravity Wrap-Around Retaining Transition Wall at x = +42.0m (matching ref_01.jpg & ref_05.jpg!)
            //    Steps cleanly down parallel to the 1:1.45 CFRD rockfill profile so rockfill meets concrete with zero gap!
            int last = crestPts.Count - 1;
            Vector3 tCrest = crestPts[last];
            Vector3 tDn = dnRights[last];
            Quaternion wrapRot = Quaternion.LookRotation(tDn, Vector3.up);

            const int wrapSteps = 5;
            for (int ws = 0; ws < wrapSteps; ws++)
            {
                float f0 = ws / (float)wrapSteps;
                float f1 = (ws + 1) / (float)wrapSteps;
                float dist0 = Mathf.Lerp(6.0f, 84.0f, f0);
                float dist1 = Mathf.Lerp(6.0f, 84.0f, f1);
                float topY = Mathf.Lerp(crestY - 0.2f, 52.0f, (f0 + f1) * 0.5f);
                Vector3 wBase = new Vector3(tCrest.x, skirtBotY, tCrest.z) + tDn * ((dist0 + dist1) * 0.5f);

                b.AddFrustumBox(
                    wBase,
                    new Vector2(4.2f, (dist1 - dist0) + 1.4f),
                    new Vector2(2.6f, (dist1 - dist0) + 1.0f),
                    topY - skirtBotY,
                    ColConcreteWaterline,
                    ColConcreteSunlit,
                    wrapRot);
                b.AddBox(
                    new Vector3(wBase.x, topY + 0.18f, wBase.z),
                    new Vector3(3.0f, 0.36f, (dist1 - dist0) + 1.2f),
                    ColConcreteIvory,
                    wrapRot);
            }
        }

        // =====================================================================
        // 2. SMOOTH SLOPED SPILLWAY CHUTE, 8 DEEP SLUICES & 3D SKI-JUMP JET
        // =====================================================================

        /// <summary>
        /// Builds all 3 NW Spillway Masterpiece meshes:
        /// 1. <paramref name="concreteStructureMesh"/>: Smooth-walled sloped concrete training walls (zero staircase steps!),
        ///    18 triangular concrete counterfort buttresses, sloped coping &amp; steel walkways, 5 rounded-cutwater main piers,
        ///    4 intermediate splitter piers framing 8 rectangular deep-sluice outlets (cống xả sâu), T-girder hoist bridge,
        ///    downstream control walkway, and detailed Yellow Spillway Gantry Crane.
        /// 2. <paramref name="chuteAndPoolWhitewaterMesh"/>: Upstream 92m emerald reservoir approach sheet + 8 accelerating
        ///    deep-sluice chute jets merging down the dốc nước glacis to the y = 53.5m mũi phun flip-bucket lip.
        /// 3. <paramref name="skiJumpTrajectoryJetMesh"/>: True 3D parabolic airborne whitewater jet (+5.5m upward arc &amp; 34m
        ///    outward flight!) with flared lateral spray curtains + 38m foaming hydraulic impact cauldron &amp; confluence wake.
        /// </summary>
        public static void BuildMasterSpillwayAndSkiJumpMeshes(
            SpillwayManifest sp,
            HydraulicDatumManifest hyd,
            out Mesh concreteStructureMesh,
            out Mesh chuteAndPoolWhitewaterMesh,
            out Mesh skiJumpTrajectoryJetMesh)
        {
            GhibliMeshBuilder conc = new GhibliMeshBuilder();
            GhibliMeshBuilder chuteFoam = new GhibliMeshBuilder();

            float damCrestY = hyd != null ? hyd.dam_crest_y : 96.5f;
            float resWaterY = hyd != null ? hyd.reservoir_water_y : 92.0f;
            float weirY     = hyd != null ? hyd.spillway_weir_y : 89.5f;
            float tailraceY = hyd != null ? hyd.tailrace_water_y : 42.0f;

            Vector2 weirOriginXZ = (sp != null && sp.weir_center_xz != null && sp.weir_center_xz.Length >= 2)
                ? new Vector2(sp.weir_center_xz[0], sp.weir_center_xz[1])
                : new Vector2(-103.02f, 154.59f);
            Vector2 flowDir2 = (sp != null && sp.flow_dir_xz != null && sp.flow_dir_xz.Length >= 2)
                ? new Vector2(sp.flow_dir_xz[0], sp.flow_dir_xz[1]).normalized
                : new Vector2(-0.5297f, -0.8482f).normalized;

            Vector3 flowFwd = new Vector3(flowDir2.x, 0f, flowDir2.y); // SW downstream
            Vector3 weirRight = new Vector3(flowFwd.z, 0f, -flowFwd.x); // NW (+weirRight = left bank in ref_02.jpg!)
            Quaternion weirRot = Quaternion.LookRotation(flowFwd, Vector3.up);
            Vector3 weirOrigin = new Vector3(weirOriginXZ.x, weirY, weirOriginXZ.y);

            float chuteLengthM = (sp != null && sp.chute_length_m > 40f) ? sp.chute_length_m : 139.54f;
            float weirWidthM   = (sp != null && sp.weir_width_m > 20f) ? sp.weir_width_m : 91.1f;
            float lipWidthM    = (sp != null && sp.chute_end_width_m > 15f) ? sp.chute_end_width_m : 52.0f;

            // 1. Smooth Analytical 36-Station WES Ogee -> Dốc Nước Chute -> Concave Bucket -> Mũi Phun Lip (y = 53.50m!)
            const int chuteStations = 36;
            const float subBotY = 31.0f;

            Vector3[] invCenters = new Vector3[chuteStations];
            float[] halfWidths = new float[chuteStations];
            float[] wallHeights = new float[chuteStations];
            float[] stationMs = new float[chuteStations];

            Vector3[][] leftWallRings = new Vector3[chuteStations][];
            Vector3[][] rightWallRings = new Vector3[chuteStations][];
            Color32[] wallRingCols = new Color32[chuteStations];
            Vector3[][] leftCopingRings = new Vector3[chuteStations][];
            Vector3[][] rightCopingRings = new Vector3[chuteStations][];
            Color32[] copingCols = new Color32[chuteStations];

            for (int i = 0; i < chuteStations; i++)
            {
                float u = i / (float)(chuteStations - 1);
                float sM = Mathf.Lerp(-8.0f, chuteLengthM, u);
                stationMs[i] = sM;

                float invY = SampleMasterSpillwayInvertY(sM, chuteLengthM, weirY);
                float tWidth = Mathf.Clamp01(sM / chuteLengthM);
                float widthM = Mathf.Lerp(weirWidthM, lipWidthM, Mathf.SmoothStep(0f, 1f, tWidth * 0.85f + tWidth * 0.15f));
                // Match linear taper of world_vectors stations accurately
                widthM = Mathf.Lerp(weirWidthM, lipWidthM, tWidth);
                float hw = widthM * 0.5f;

                Vector3 c = new Vector3(weirOriginXZ.x, invY, weirOriginXZ.y) + flowFwd * sM;
                invCenters[i] = c;
                halfWidths[i] = hw;

                // Continuous smooth training-wall top profile: flush with 96.5m dam crest at weir -> smooth slope -> y = 59.8m at flip-bucket lip!
                float targetTopY = sM <= 4.0f
                    ? damCrestY
                    : Mathf.Min(damCrestY, invY + Mathf.Lerp(8.4f, 6.35f, tWidth));
                wallHeights[i] = Mathf.Max(5.8f, targetTopY - invY);

                float wallTopY = invY + wallHeights[i];
                const float wallCrownW = 2.95f;
                const float outerBatterW = 6.8f;

                // Left (NW, +weirRight) smooth training wall cross-section
                Vector3 lInTop  = new Vector3(c.x, wallTopY, c.z) + weirRight * hw;
                Vector3 lOutTop = lInTop + weirRight * wallCrownW;
                Vector3 lOutBot = new Vector3(lOutTop.x, subBotY, lOutTop.z) + weirRight * outerBatterW;
                Vector3 lInBot  = new Vector3(lInTop.x, subBotY, lInTop.z) - weirRight * 0.8f;
                leftWallRings[i] = new[] { lInBot, lOutBot, lOutTop, lInTop };

                // Right (SE, -weirRight) smooth training wall cross-section
                Vector3 rInTop  = new Vector3(c.x, wallTopY, c.z) - weirRight * hw;
                Vector3 rOutTop = rInTop - weirRight * wallCrownW;
                Vector3 rOutBot = new Vector3(rOutTop.x, subBotY, rOutTop.z) - weirRight * outerBatterW;
                Vector3 rInBot  = new Vector3(rInTop.x, subBotY, rInTop.z) + weirRight * 0.8f;
                rightWallRings[i] = new[] { rInTop, rOutTop, rOutBot, rInBot };

                wallRingCols[i] = Color32.Lerp(ColConcreteSunlit, ColConcreteMid, tWidth * 0.55f);

                // Continuous smooth ivory coping curb swept along top of each training wall (ZERO stair steps!)
                leftCopingRings[i] = new[]
                {
                    lInTop - weirRight * 0.14f,
                    lOutTop + weirRight * 0.22f,
                    lOutTop + weirRight * 0.22f + Vector3.up * 0.42f,
                    lInTop - weirRight * 0.14f + Vector3.up * 0.42f
                };
                rightCopingRings[i] = new[]
                {
                    rOutTop - weirRight * 0.22f,
                    rInTop + weirRight * 0.14f,
                    rInTop + weirRight * 0.14f + Vector3.up * 0.42f,
                    rOutTop - weirRight * 0.22f + Vector3.up * 0.42f
                };
                copingCols[i] = ColConcreteIvory;
            }

            // Loft both smooth continuous sloped concrete training walls & sloped ivory coping curbs!
            conc.AddLoftedCrossSections(leftWallRings, wallRingCols, capStart: true, capEnd: true);
            conc.AddLoftedCrossSections(rightWallRings, wallRingCols, capStart: true, capEnd: true);
            conc.AddLoftedCrossSections(leftCopingRings, copingCols, capStart: true, capEnd: true);
            conc.AddLoftedCrossSections(rightCopingRings, copingCols, capStart: true, capEnd: true);

            // Chute Concrete Floor Slab, 3 Longitudinal Contraction/Aeration Strips, Sloped Steel Maintenance Walkways + Handrails
            for (int i = 0; i < chuteStations - 1; i++)
            {
                Vector3 c0 = invCenters[i];
                Vector3 c1 = invCenters[i + 1];
                float hw0 = halfWidths[i];
                float hw1 = halfWidths[i + 1];

                Vector3 f0L = c0 + weirRight * hw0, f0R = c0 - weirRight * hw0;
                Vector3 f1L = c1 + weirRight * hw1, f1R = c1 - weirRight * hw1;

                Color32 invCol0 = stationMs[i] < 44f ? ColConcreteMid : ColConcreteSunlit;
                Color32 invCol1 = stationMs[i + 1] < 44f ? ColConcreteMid : ColConcreteSunlit;
                conc.AddRibbonQuad(
                    f0R, f0L, f1L, f1R,
                    invCol0, invCol0, invCol1, invCol1,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    Vector3.up);

                // Solid concrete chute under-massif down to subBotY
                conc.AddQuad(
                    new Vector3(f1R.x, subBotY, f1R.z),
                    new Vector3(f1L.x, subBotY, f1L.z),
                    new Vector3(f0L.x, subBotY, f0L.z),
                    new Vector3(f0R.x, subBotY, f0R.z),
                    ColConcreteWaterline,
                    Vector3.down);

                // 3 longitudinal concrete chute contraction-joint ribs below the deep sluices (sM >= 38m)
                if (stationMs[i] >= 36.0f)
                {
                    foreach (float jf in new[] { -0.5f, 0f, 0.5f })
                    {
                        Vector3 j0 = c0 + weirRight * (hw0 * jf) + Vector3.up * 0.08f;
                        Vector3 j1 = c1 + weirRight * (hw1 * jf) + Vector3.up * 0.08f;
                        Vector3 jSeg = j1 - j0;
                        if (jSeg.sqrMagnitude > 0.05f)
                        {
                            conc.AddBox((j0 + j1) * 0.5f, new Vector3(0.36f, 0.16f, jSeg.magnitude + 0.05f), ColConcreteFormBand, Quaternion.LookRotation(jSeg.normalized, Vector3.up));
                        }
                    }
                }

                // Continuous sloped galvanized steel maintenance walkways + twin safety handrails on BOTH training walls!
                if (stationMs[i] >= 6.0f)
                {
                    foreach (bool isLeft in new[] { true, false })
                    {
                        Vector3 wA = isLeft
                            ? (leftCopingRings[i][2] + leftCopingRings[i][3]) * 0.5f
                            : (rightCopingRings[i][2] + rightCopingRings[i][3]) * 0.5f;
                        Vector3 wB = isLeft
                            ? (leftCopingRings[i + 1][2] + leftCopingRings[i + 1][3]) * 0.5f
                            : (rightCopingRings[i + 1][2] + rightCopingRings[i + 1][3]) * 0.5f;
                        Vector3 outLat = isLeft ? weirRight : -weirRight;
                        Vector3 span = wB - wA;
                        float sLen = span.magnitude;
                        if (sLen > 0.1f)
                        {
                            Quaternion sRot = Quaternion.LookRotation(span / sLen, Vector3.up);
                            Vector3 mid = (wA + wB) * 0.5f + outLat * 0.45f;
                            conc.AddBox(mid + Vector3.up * 0.06f, new Vector3(1.55f, 0.10f, sLen + 0.05f), ColSteelMid, sRot);
                            foreach (float rSide in new[] { -0.72f, 0.72f })
                            {
                                conc.AddBox(mid + outLat * rSide + Vector3.up * 0.96f, new Vector3(0.07f, 0.07f, sLen + 0.06f), ColSteelGalv, sRot);
                                conc.AddBox(mid + outLat * rSide + Vector3.up * 0.52f, new Vector3(0.05f, 0.05f, sLen + 0.06f), ColSteelGalv, sRot);
                            }
                            if (i % 2 == 0)
                            {
                                conc.AddBox(wA + outLat * (0.45f - 0.72f) + Vector3.up * 0.50f, new Vector3(0.07f, 0.98f, 0.07f), ColSteelDark, sRot);
                                conc.AddBox(wA + outLat * (0.45f + 0.72f) + Vector3.up * 0.50f, new Vector3(0.07f, 0.98f, 0.07f), ColSteelDark, sRot);
                            }
                        }
                    }
                }
            }

            // 9 Sculpted Triangular Concrete Counterfort Buttresses per Training Wall (strictly below sloped coping — zero jagged teeth!)
            for (int cf = 0; cf < 9; cf++)
            {
                int stIdx = 5 + cf * 3;
                if (stIdx >= chuteStations - 1) break;

                foreach (bool isLeft in new[] { true, false })
                {
                    Vector3 wallTopOut = isLeft ? leftWallRings[stIdx][2] : rightWallRings[stIdx][1];
                    Vector3 outDir = isLeft ? weirRight : -weirRight;
                    float topAttachY = wallTopOut.y - 0.45f; // Tucked cleanly beneath ivory coping curb!
                    float cfHeight = Mathf.Max(6.0f, topAttachY - subBotY);

                    Vector3 cfBase = new Vector3(wallTopOut.x, subBotY, wallTopOut.z) + outDir * 4.8f;
                    Vector3 cfTop  = new Vector3(wallTopOut.x, topAttachY, wallTopOut.z) + outDir * 0.85f;
                    Quaternion cfRot = Quaternion.LookRotation(outDir, Vector3.up);
                    Vector3 localTopOff = Quaternion.Inverse(cfRot) * (cfTop - new Vector3(cfBase.x, topAttachY, cfBase.z));

                    conc.AddFrustumBox(
                        cfBase,
                        bottomSizeXZ: new Vector2(2.65f, 9.6f),
                        topSizeXZ: new Vector2(1.85f, 1.95f),
                        height: cfHeight,
                        bottomColor: ColConcreteWaterline,
                        topColor: ColConcreteSunlit,
                        rot: cfRot,
                        topOffsetXZ: new Vector2(localTopOff.x, localTopOff.z),
                        capTop: true);
                }
            }

            // 2. Monumental Concrete Mũi Phun Flip-Bucket Deflector Cliff (y = 31.0m -> 53.50m, matching ref_02.jpg!)
            Vector3 lipCenter = invCenters[chuteStations - 1]; // (-176.94, 53.50, 36.22)
            float lipHalfW = halfWidths[chuteStations - 1];
            AppendSculptedFlipBucketCliff(conc, lipCenter, lipHalfW, flowFwd, weirRight, weirRot, tailraceY, subBotY);

            // Plunge-Pool Concrete Training Wing-Walls sweeping cleanly down from the flip-bucket walls (ref_02.jpg & ref_05.jpg)
            AppendSmoothPlungeTrainingWings(conc, lipCenter, lipHalfW, flowFwd, weirRight, subBotY);

            // 3. 5 Rounded-Cutwater Main Spillway Piers + 4 Intermediate Splitter Piers Framing 8 Deep Sluice Portals (cống xả sâu)
            //    + T-Girder Hoist Bridge + Downstream Control Walkway + Detailed Yellow Spillway Gantry Crane!
            AppendMasterSpillwayHeadworksAndEightSluices(
                conc,
                weirOrigin,
                weirWidthM,
                chuteLengthM,
                damCrestY,
                weirY,
                flowFwd,
                weirRight,
                weirRot);

            // 4. Chute Whitewater Mesh: Upstream 92m Emerald Approach + 8 Accelerating Deep-Sluice Portal Jets -> Flip-Bucket Lip!
            BuildChuteAndSluiceWhitewaterGeometry(
                chuteFoam,
                weirOriginXZ,
                weirWidthM,
                chuteLengthM,
                resWaterY,
                weirY,
                flowFwd,
                weirRight,
                invCenters,
                halfWidths,
                stationMs);

            concreteStructureMesh = conc.ToMesh("MasterSpillwayHeadworks_Mesh");
            chuteAndPoolWhitewaterMesh = chuteFoam.ToMesh("MasterSpillwayChuteFoam_Mesh");
            skiJumpTrajectoryJetMesh = BuildSkiJumpTrajectoryJetMesh(sp, hyd);
        }

        /// <summary>
        /// Builds the true 3D volumetric parabolic ski-jump airborne whitewater jet mesh (using GhibliSpillwayFoam.shader)
        /// that launches upward (+5.5m arc to y = 59.0m!) and 34m outward off the y = 53.5m mũi phun flip-bucket lip
        /// with 3D arched water-curtain thickness, rooster-tail crest ridges, flared lateral spray curtains, and a foaming
        /// 38m-wide 3D hydraulic impact cauldron + feathered Dividing-Mole confluence wake.
        /// </summary>
        public static Mesh BuildSkiJumpTrajectoryJetMesh(SpillwayManifest sp, HydraulicDatumManifest hyd)
        {
            GhibliMeshBuilder jet = new GhibliMeshBuilder();

            float weirY = hyd != null ? hyd.spillway_weir_y : 89.5f;
            float tailraceY = hyd != null ? hyd.tailrace_water_y : 42.0f;
            Vector2 weirOriginXZ = (sp != null && sp.weir_center_xz != null && sp.weir_center_xz.Length >= 2)
                ? new Vector2(sp.weir_center_xz[0], sp.weir_center_xz[1])
                : new Vector2(-103.02f, 154.59f);
            Vector2 flowDir2 = (sp != null && sp.flow_dir_xz != null && sp.flow_dir_xz.Length >= 2)
                ? new Vector2(sp.flow_dir_xz[0], sp.flow_dir_xz[1]).normalized
                : new Vector2(-0.5297f, -0.8482f).normalized;

            Vector3 flowFwd = new Vector3(flowDir2.x, 0f, flowDir2.y);
            Vector3 weirRight = new Vector3(flowFwd.z, 0f, -flowFwd.x); // NW

            float chuteLengthM = (sp != null && sp.chute_length_m > 40f) ? sp.chute_length_m : 139.54f;
            float lipWidthM = (sp != null && sp.chute_end_width_m > 15f) ? sp.chute_end_width_m : 52.0f;
            float lipInvertY = SampleMasterSpillwayInvertY(chuteLengthM, chuteLengthM, weirY); // 53.50m

            Vector3 lipOrigin = new Vector3(weirOriginXZ.x, lipInvertY + 0.46f, weirOriginXZ.y) + flowFwd * chuteLengthM;

            // 1. 3D Volumetric Parabolic Ballistic Trajectory Arc (s in [0..1]: 0m -> 34.0m outward, +5.50m upward apex!)
            //    Analytical parabola y(s) = y0*(1-s)^2 + yApexCtrl*2*s*(1-s) + yImpact*s^2
            //    With y0 = 53.96m, yImpact = 42.15m, yApexCtrl = 66.20m -> max y at s = 0.34 is 59.46m (+5.50m above lip!)
            const int arcSteps = 24;
            const int crossCols = 9; // Transverse arch dome profile across the 50m -> 38m jet core

            Vector3 EvalJetCenter(float s)
            {
                float dOut = SkiJumpOutwardFlightM * s;
                float omt = 1.0f - s;
                float y0 = lipOrigin.y;
                float yImpact = tailraceY + 0.15f;
                float yCtrl = y0 + 12.25f; // Yields exact +5.50m apex above lipOrigin.y around s = 0.34!
                float y = omt * omt * y0 + 2.0f * omt * s * yCtrl + s * s * yImpact;
                Vector3 xz = lipOrigin + flowFwd * dOut;
                return new Vector3(xz.x, y, xz.z);
            }

            float EvalJetCoreHalfWidth(float s)
            {
                // Connects seamlessly to 50.0m lip sheet (hw = 25.0m) -> focuses into 38.0m impact cauldron (hw = 19.0m)!
                return Mathf.Lerp(lipWidthM * 0.485f, ImpactCauldronRadiusM, Mathf.SmoothStep(0f, 1f, s));
            }

            float EvalJetThickness(float s)
            {
                // Thick 3D airborne whitewater curtain: 1.35m at lip -> 3.25m aerated mid-air billow -> 2.40m at impact!
                return Mathf.Lerp(1.35f, 3.25f, Mathf.Sin(Mathf.Clamp01(s * 1.15f) * Mathf.PI * 0.72f));
            }

            // Build 3D Upper Crown + Cambered Side Walls + Under-Nappe Belly so jet has full 3D silhouette from ALL camera angles!
            Vector3[,] topGrid = new Vector3[arcSteps + 1, crossCols];
            Vector3[,] botGrid = new Vector3[arcSteps + 1, crossCols];
            Color32[,] topCols = new Color32[arcSteps + 1, crossCols];
            Vector2[,] gridUVs = new Vector2[arcSteps + 1, crossCols];

            for (int i = 0; i <= arcSteps; i++)
            {
                float s = i / (float)arcSteps;
                Vector3 c = EvalJetCenter(s);
                float hw = EvalJetCoreHalfWidth(s);
                float thick = EvalJetThickness(s);
                float flowV = 2.20f + s * 1.02f;
                byte aer = (byte)Mathf.RoundToInt(Mathf.Lerp(244f, 255f, Mathf.Clamp01(s * 1.6f)));

                for (int j = 0; j < crossCols; j++)
                {
                    float uCross = j / (float)(crossCols - 1); // [0..1]
                    float signedX = (uCross - 0.5f) * 2.0f; // [-1..+1]

                    // 4-bay subtle rooster-tail longitudinal crown undulation + arched edges
                    float bayCrown = Mathf.Cos(uCross * Mathf.PI * 4.0f) * 0.36f * Mathf.Sin(s * Mathf.PI);
                    float domeLift = (1.0f - signedX * signedX * 0.65f) * (thick * 0.55f) + bayCrown;
                    float bellyDrop = (1.0f - signedX * signedX * 0.45f) * (thick * 0.48f);

                    Vector3 lat = weirRight * (signedX * hw);
                    topGrid[i, j] = c + lat + Vector3.up * (domeLift * (s < 0.08f ? s / 0.08f : 1.0f));
                    botGrid[i, j] = c + lat - Vector3.up * (bellyDrop * Mathf.SmoothStep(0f, 0.16f, s));

                    float edgeSoft = 1.0f - Mathf.SmoothStep(0.82f, 1.0f, Mathf.Abs(signedX));
                    byte alpha = (byte)Mathf.RoundToInt(Mathf.Lerp(195f, 250f, edgeSoft));
                    topCols[i, j] = new Color32(aer, 255, 255, alpha);
                    gridUVs[i, j] = new Vector2(Mathf.Lerp(0.03f, 0.97f, uCross), flowV);
                }
            }

            for (int i = 0; i < arcSteps; i++)
            {
                Vector3 segTang = (EvalJetCenter((i + 1f) / arcSteps) - EvalJetCenter(i / (float)arcSteps)).normalized;
                Vector3 upNormalHint = Vector3.Cross(segTang, weirRight).normalized;
                if (upNormalHint.y < 0f) upNormalHint = -upNormalHint;

                for (int j = 0; j < crossCols - 1; j++)
                {
                    // Upper sunlit whitewater crown surface
                    jet.AddRibbonQuad(
                        topGrid[i, j], topGrid[i, j + 1], topGrid[i + 1, j + 1], topGrid[i + 1, j],
                        topCols[i, j], topCols[i, j + 1], topCols[i + 1, j + 1], topCols[i + 1, j],
                        gridUVs[i, j], gridUVs[i, j + 1], gridUVs[i + 1, j + 1], gridUVs[i + 1, j],
                        upNormalHint);

                    // Under-nappe aerated whitewater belly (visible when looking up at the +5.5m ski-jump arc!)
                    Color32 b00 = new Color32(235, 255, 230, 224);
                    jet.AddRibbonQuad(
                        botGrid[i, j + 1], botGrid[i, j], botGrid[i + 1, j], botGrid[i + 1, j + 1],
                        b00, b00, b00, b00,
                        gridUVs[i, j + 1], gridUVs[i, j], gridUVs[i + 1, j], gridUVs[i + 1, j + 1],
                        -upNormalHint);
                }

                // Thick 3D Left (NW) & Right (SE) Side Curtain Walls closing the airborne hydro-foil!
                Color32 sideCol = new Color32(248, 255, 220, 236);
                int rCol = crossCols - 1;
                jet.AddRibbonQuad(
                    botGrid[i, 0], topGrid[i, 0], topGrid[i + 1, 0], botGrid[i + 1, 0],
                    sideCol, sideCol, sideCol, sideCol,
                    new Vector2(0.08f, gridUVs[i, 0].y), new Vector2(0.18f, gridUVs[i, 0].y),
                    new Vector2(0.18f, gridUVs[i + 1, 0].y), new Vector2(0.08f, gridUVs[i + 1, 0].y),
                    -weirRight + Vector3.up * 0.25f);

                jet.AddRibbonQuad(
                    topGrid[i, rCol], botGrid[i, rCol], botGrid[i + 1, rCol], topGrid[i + 1, rCol],
                    sideCol, sideCol, sideCol, sideCol,
                    new Vector2(0.82f, gridUVs[i, rCol].y), new Vector2(0.92f, gridUVs[i, rCol].y),
                    new Vector2(0.92f, gridUVs[i + 1, rCol].y), new Vector2(0.82f, gridUVs[i + 1, rCol].y),
                    weirRight + Vector3.up * 0.25f);
            }

            // 2. Flared Lateral Rooster-Tail Spray Curtains & 4 Airborne Crest Plume Fins (IN.vcol.b = 95 for FBM spray breakup!)
            for (int sideIdx = 0; sideIdx < 2; sideIdx++)
            {
                float sideSign = sideIdx == 0 ? 1.0f : -1.0f; // +1 = NW, -1 = SE
                for (int i = 0; i < arcSteps; i++)
                {
                    float s0 = i / (float)arcSteps;
                    float s1 = (i + 1) / (float)arcSteps;
                    Vector3 c0 = EvalJetCenter(s0);
                    Vector3 c1 = EvalJetCenter(s1);
                    float hw0 = EvalJetCoreHalfWidth(s0);
                    float hw1 = EvalJetCoreHalfWidth(s1);

                    float flare0 = Mathf.Sin(s0 * Mathf.PI) * 6.8f + s0 * 4.2f;
                    float flare1 = Mathf.Sin(s1 * Mathf.PI) * 6.8f + s1 * 4.2f;
                    float lift0  = Mathf.Sin(s0 * Mathf.PI) * 2.65f;
                    float lift1  = Mathf.Sin(s1 * Mathf.PI) * 2.65f;

                    Vector3 in0  = c0 + weirRight * (sideSign * (hw0 - 0.8f)) + Vector3.up * 0.35f;
                    Vector3 in1  = c1 + weirRight * (sideSign * (hw1 - 0.8f)) + Vector3.up * 0.35f;
                    Vector3 out0 = c0 + weirRight * (sideSign * (hw0 + flare0)) + Vector3.up * (lift0 - s0 * 1.4f);
                    Vector3 out1 = c1 + weirRight * (sideSign * (hw1 + flare1)) + Vector3.up * (lift1 - s1 * 1.4f);

                    Color32 cIn  = new Color32(252, 255, 130, 215);
                    Color32 cOut = new Color32(255, 255,  70,   8);
                    float v0 = 2.20f + s0 * 1.02f;
                    float v1 = 2.20f + s1 * 1.02f;

                    jet.AddRibbonQuad(
                        in0, out0, out1, in1,
                        cIn, cOut, cOut, cIn,
                        new Vector2(0.22f, v0), new Vector2(0.49f, v0), new Vector2(0.49f, v1), new Vector2(0.22f, v1),
                        weirRight * sideSign + Vector3.up * 0.65f);
                }
            }

            // 4 Longitudinal Rooster-Tail Spray Plume Ribbons arcing +1.8m above the parabolic core
            float[] plumeSlots = { -0.62f, -0.21f, 0.21f, 0.62f };
            for (int ps = 0; ps < plumeSlots.Length; ps++)
            {
                float slot = plumeSlots[ps];
                for (int i = 1; i < arcSteps - 1; i++)
                {
                    float s0 = i / (float)arcSteps;
                    float s1 = (i + 1) / (float)arcSteps;
                    Vector3 c0 = EvalJetCenter(s0);
                    Vector3 c1 = EvalJetCenter(s1);
                    float hw0 = EvalJetCoreHalfWidth(s0);
                    float hw1 = EvalJetCoreHalfWidth(s1);
                    float rH0 = Mathf.Sin(s0 * Mathf.PI) * (2.15f + (ps % 2) * 0.55f);
                    float rH1 = Mathf.Sin(s1 * Mathf.PI) * (2.15f + (ps % 2) * 0.55f);

                    Vector3 b0 = c0 + weirRight * (slot * hw0) + Vector3.up * 0.55f;
                    Vector3 b1 = c1 + weirRight * (slot * hw1) + Vector3.up * 0.55f;
                    Vector3 t0 = b0 + Vector3.up * rH0 + weirRight * (slot * 1.6f);
                    Vector3 t1 = b1 + Vector3.up * rH1 + weirRight * (slot * 1.6f);

                    Color32 rBot = new Color32(252, 255, 145, 220);
                    Color32 rTop = new Color32(255, 255,  80,  18);
                    float v0 = 2.20f + s0 * 1.02f;
                    float v1 = 2.20f + s1 * 1.02f;
                    jet.AddRibbonQuad(
                        b0, t0, t1, b1,
                        rBot, rTop, rTop, rBot,
                        new Vector2(0.50f, v0), new Vector2(0.46f, v0), new Vector2(0.46f, v1), new Vector2(0.50f, v1),
                        weirRight * (slot >= 0f ? 1f : -1f) + Vector3.up * 0.45f);
                }
            }

            // 3. 38m-Wide 3D Foaming Hydraulic Impact Cauldron Boil Collar + Curved Downstream Confluence Wake!
            Vector3 impactCenter = EvalJetCenter(1.0f); // (-194.95, 42.15, 7.38)
            impactCenter.y = tailraceY;

            const int boilSectors = 24;
            for (int sec = 0; sec < boilSectors; sec++)
            {
                float a0 = Mathf.PI * 2f * sec / boilSectors;
                float a1 = Mathf.PI * 2f * (sec + 1) / boilSectors;
                Vector3 d0 = weirRight * Mathf.Cos(a0) + flowFwd * (Mathf.Sin(a0) * 0.92f);
                Vector3 d1 = weirRight * Mathf.Cos(a1) + flowFwd * (Mathf.Sin(a1) * 0.92f);

                // Inner core -> raised +1.55m hydraulic jump boil ridge at r = 13.5m -> 19.0m (38m cauldron!) -> feathered 26.5m apron
                Vector3 pCore0 = impactCenter + d0 * 5.5f + Vector3.up * 0.65f;
                Vector3 pCore1 = impactCenter + d1 * 5.5f + Vector3.up * 0.65f;
                Vector3 pRim0  = impactCenter + d0 * 14.2f + Vector3.up * 1.55f;
                Vector3 pRim1  = impactCenter + d1 * 14.2f + Vector3.up * 1.55f;
                Vector3 pCaul0 = impactCenter + d0 * ImpactCauldronRadiusM + Vector3.up * 0.52f;
                Vector3 pCaul1 = impactCenter + d1 * ImpactCauldronRadiusM + Vector3.up * 0.52f;
                Vector3 pOut0  = impactCenter + d0 * 26.5f + Vector3.up * 0.14f;
                Vector3 pOut1  = impactCenter + d1 * 26.5f + Vector3.up * 0.14f;

                Color32 cCore = new Color32(255, 255, 255, 248);
                Color32 cRim  = new Color32(255, 255, 210, 238);
                Color32 cCaul = new Color32(236, 255, 190, 185);
                Color32 cOut  = new Color32(165, 255, 140,   0);

                jet.AddRibbonQuad(pCore0, pCore1, pRim1, pRim0, cCore, cCore, cRim, cRim,
                    new Vector2(0.5f, 3.22f), new Vector2(0.5f, 3.22f), new Vector2(0.35f, 3.32f), new Vector2(0.35f, 3.32f), Vector3.up);
                jet.AddRibbonQuad(pRim0, pRim1, pCaul1, pCaul0, cRim, cRim, cCaul, cCaul,
                    new Vector2(0.35f, 3.32f), new Vector2(0.35f, 3.32f), new Vector2(0.22f, 3.45f), new Vector2(0.22f, 3.45f), Vector3.up);
                jet.AddRibbonQuad(pCaul0, pCaul1, pOut1, pOut0, cCaul, cCaul, cOut, cOut,
                    new Vector2(0.22f, 3.45f), new Vector2(0.22f, 3.45f), new Vector2(0.04f, 3.60f), new Vector2(0.04f, 3.60f), Vector3.up);
            }

            // Curved Downstream Plunge-Pool Foam Wake streaming SW along the Dividing Mole to southern confluence (ref_05.jpg)
            Vector3 wakeP0 = new Vector3(lipOrigin.x, tailraceY + 0.26f, lipOrigin.z) + flowFwd * 12.0f;
            Vector3 wakeP1 = new Vector3(impactCenter.x - 8.0f, tailraceY + 0.22f, impactCenter.z - 22.0f);
            Vector3 wakeP2 = new Vector3(-228.0f, tailraceY + 0.12f, -68.0f);

            const int wakeSteps = 22;
            for (int s = 0; s < wakeSteps; s++)
            {
                float t0 = s / (float)wakeSteps;
                float t1 = (s + 1) / (float)wakeSteps;
                Vector3 p0 = EvalQuadBezier(wakeP0, wakeP1, wakeP2, t0);
                Vector3 p1 = EvalQuadBezier(wakeP0, wakeP1, wakeP2, t1);
                Vector3 r0 = EvalQuadBezierRightXZ(wakeP0, wakeP1, wakeP2, t0, weirRight);
                Vector3 r1 = EvalQuadBezierRightXZ(wakeP0, wakeP1, wakeP2, t1, weirRight);

                float hw0 = t0 < 0.38f ? Mathf.Lerp(20.5f, 24.5f, t0 / 0.38f) : Mathf.Lerp(24.5f, 14.0f, (t0 - 0.38f) / 0.62f);
                float hw1 = t1 < 0.38f ? Mathf.Lerp(20.5f, 24.5f, t1 / 0.38f) : Mathf.Lerp(24.5f, 14.0f, (t1 - 0.38f) / 0.62f);

                byte a0 = (byte)Mathf.RoundToInt(t0 < 0.45f ? Mathf.Lerp(238f, 168f, t0 / 0.45f) : Mathf.Lerp(168f, 0f, (t0 - 0.45f) / 0.55f));
                byte a1 = (byte)Mathf.RoundToInt(t1 < 0.45f ? Mathf.Lerp(238f, 168f, t1 / 0.45f) : Mathf.Lerp(168f, 0f, (t1 - 0.45f) / 0.55f));
                byte aer0 = (byte)Mathf.RoundToInt(Mathf.Lerp(252f, 82f, t0));
                byte aer1 = (byte)Mathf.RoundToInt(Mathf.Lerp(252f, 70f, t1));
                float v0 = 3.22f + t0 * 1.38f;
                float v1 = 3.22f + t1 * 1.38f;

                jet.AddRibbonQuad(
                    p0 - r0 * hw0, p0 + r0 * hw0, p1 + r1 * hw1, p1 - r1 * hw1,
                    new Color32(aer0, 255, 255, a0), new Color32(aer0, 255, 255, a0),
                    new Color32(aer1, 255, 255, a1), new Color32(aer1, 255, 255, a1),
                    new Vector2(0.02f, v0), new Vector2(0.98f, v0), new Vector2(0.98f, v1), new Vector2(0.02f, v1),
                    Vector3.up);
            }

            return jet.ToMesh("SkiJumpTrajectoryJet_Mesh");
        }

        private static float SampleMasterSpillwayInvertY(float sM, float chuteLengthM, float weirY)
        {
            // Analytical C1 WES Ogee -> Steep Dốc Nước Chute -> Concave Bucket (50.85m) -> Upturned 18° Mũi Phun Lip (53.50m)!
            if (sM <= 0f)
            {
                float tUp = Mathf.Clamp01((sM + 8.0f) / 8.0f);
                return Mathf.Lerp(weirY - 3.8f, weirY, tUp * tUp * (3f - 2f * tUp));
            }
            const float ogeeEndS = 14.0f;
            float yOgeeEnd = weirY - 3.65f; // 85.85m
            if (sM <= ogeeEndS)
            {
                float t = sM / ogeeEndS;
                return weirY - 3.65f * t * t;
            }
            float bucketStartS = chuteLengthM - 34.0f; // 105.54m
            float bucketBottomS = chuteLengthM - 15.5f; // 124.04m
            const float yBucketEntry = SpillwayBucketInvertY + 4.85f; // 55.70m

            if (sM <= bucketStartS)
            {
                float t = (sM - ogeeEndS) / (bucketStartS - ogeeEndS);
                return Mathf.Lerp(yOgeeEnd, yBucketEntry, t);
            }
            if (sM <= bucketBottomS)
            {
                // Smooth concave tangent curve into bucket invert (y = 50.85m)
                float t = (sM - bucketStartS) / (bucketBottomS - bucketStartS);
                float omt = 1.0f - t;
                return SpillwayBucketInvertY + 4.85f * omt * omt;
            }
            // Upturned concave ski-jump flip-bucket (mũi phun) rising cleanly to y = 53.50m!
            float tLip = Mathf.Clamp01((sM - bucketBottomS) / (chuteLengthM - bucketBottomS));
            return SpillwayBucketInvertY + (SpillwayFlipBucketLipY - SpillwayBucketInvertY) * (0.35f * tLip + 0.65f * tLip * tLip);
        }

        private static void AppendSculptedFlipBucketCliff(
            GhibliMeshBuilder conc,
            Vector3 lipCenter,
            float lipHalfW,
            Vector3 flowFwd,
            Vector3 weirRight,
            Quaternion weirRot,
            float tailraceY,
            float subBotY)
        {
            // Massive vertical reinforced-concrete flip-bucket headland wall under the y = 53.5m lip (ref_02.jpg ochre-weathered cliff!)
            float totalW = (lipHalfW + 3.1f) * 2.0f;
            Vector3 cliffFaceCenter = new Vector3(lipCenter.x, subBotY, lipCenter.z) - flowFwd * 4.2f;

            // Lower submerged & waterline concrete block (y = 31.0m -> 44.2m)
            conc.AddFrustumBox(
                cliffFaceCenter,
                new Vector2(totalW + 5.0f, 11.5f),
                new Vector2(totalW + 2.2f, 9.8f),
                tailraceY + 2.2f - subBotY,
                ColGraniteCrevice,
                ColConcreteWaterline,
                weirRot);

            // Upper golden-ochre / weathered concrete vertical deflector face (y = 44.2m -> 52.1m, matching ref_02.jpg!)
            conc.AddFrustumBox(
                new Vector3(cliffFaceCenter.x, tailraceY + 2.2f, cliffFaceCenter.z),
                new Vector2(totalW + 2.0f, 9.6f),
                new Vector2(totalW + 0.4f, 8.8f),
                SpillwayFlipBucketLipY - 1.35f - (tailraceY + 2.2f),
                ColFlipBucketOchre,
                ColConcreteWeathered,
                weirRot);

            // Overhanging cantilevered mũi phun concrete deflector lip nose (+1.35m proud at y = 53.50m!)
            Vector3 noseCenter = new Vector3(lipCenter.x, SpillwayFlipBucketLipY - 0.72f, lipCenter.z) - flowFwd * 0.45f;
            conc.AddBox(noseCenter, new Vector3(totalW + 0.6f, 1.44f, 2.8f), ColConcreteSunlit, weirRot);
            conc.AddBox(noseCenter + flowFwd * 1.15f + Vector3.up * 0.45f, new Vector3(totalW + 0.8f, 0.46f, 0.65f), ColConcreteIvory, weirRot);

            // 7 Vertical monolith contraction joint grooves across the flip-bucket cliff face (ref_02.jpg!)
            for (int j = -3; j <= 3; j++)
            {
                float jx = j * (totalW / 7.2f);
                Vector3 jPos = new Vector3(lipCenter.x, (tailraceY + SpillwayFlipBucketLipY - 1.2f) * 0.5f, lipCenter.z)
                    + weirRight * jx + flowFwd * 0.48f;
                conc.AddBox(jPos, new Vector3(0.28f, SpillwayFlipBucketLipY - tailraceY - 0.8f, 0.36f), ColConcreteFormBand, weirRot);
            }
        }

        private static void AppendSmoothPlungeTrainingWings(
            GhibliMeshBuilder conc,
            Vector3 lipCenter,
            float lipHalfW,
            Vector3 flowFwd,
            Vector3 weirRight,
            float botY)
        {
            // Left (NW, +weirRight) short structural flip-bucket cheek wing handing off smoothly into the
            // terrain-grounded curved NW plunge-pool shoreline revetment apron (zero floating concrete jetty!)
            (float sDown, float nwLat, float topY, float slopeW)[] nwSt =
            {
                (-3.0f, lipHalfW + 1.8f, 56.5f, 3.0f),
                ( 2.5f, lipHalfW + 3.2f, 54.4f, 3.8f),
                ( 8.5f, lipHalfW + 5.2f, 52.2f, 4.8f)
            };
            Vector3[][] nwRings = new Vector3[nwSt.Length][];
            Color32[] nwCols = new Color32[nwSt.Length];
            for (int i = 0; i < nwSt.Length; i++)
            {
                var st = nwSt[i];
                Vector3 crIn = new Vector3(lipCenter.x, st.topY, lipCenter.z) + flowFwd * st.sDown + weirRight * st.nwLat;
                Vector3 crBk = crIn + weirRight * 4.2f;
                Vector3 pToe = new Vector3(crIn.x, botY, crIn.z) - weirRight * st.slopeW;
                Vector3 hToe = new Vector3(crBk.x, botY, crBk.z) + weirRight * 3.0f;
                nwRings[i] = new[] { pToe, hToe, crBk, crIn };
                nwCols[i] = ColConcreteSunlit;
            }
            conc.AddLoftedCrossSections(nwRings, nwCols, capStart: true, capEnd: true);

            // Right (SE, -weirRight) wing transitioning flip-bucket wall smoothly onto the 48.8m Dividing Mole crown!
            (float sDown, float seLat, float topY, float slopeW)[] seSt =
            {
                (-4.0f, lipHalfW + 1.8f, 56.5f, 3.0f),
                (12.0f, lipHalfW + 5.2f, 50.8f, 5.8f),
                (30.0f, lipHalfW + 9.2f, 48.8f, 8.4f)
            };
            Vector3[][] seRings = new Vector3[seSt.Length][];
            Color32[] seCols = new Color32[seSt.Length];
            for (int i = 0; i < seSt.Length; i++)
            {
                var st = seSt[i];
                Vector3 crIn = new Vector3(lipCenter.x, st.topY, lipCenter.z) + flowFwd * st.sDown - weirRight * st.seLat;
                Vector3 crBk = crIn - weirRight * 6.2f;
                Vector3 pToe = new Vector3(crIn.x, botY, crIn.z) + weirRight * st.slopeW;
                Vector3 bToe = new Vector3(crBk.x, botY, crBk.z) - weirRight * 3.2f;
                seRings[i] = new[] { pToe, crIn, crBk, bToe };
                seCols[i] = ColConcreteSunlit;
            }
            conc.AddLoftedCrossSections(seRings, seCols, capStart: true, capEnd: true);
        }

        private static void AppendMasterSpillwayHeadworksAndEightSluices(
            GhibliMeshBuilder conc,
            Vector3 weirOrigin,
            float totalW,
            float chuteLengthM,
            float damCrestY,
            float weirY,
            Vector3 flowFwd,
            Vector3 weirRight,
            Quaternion weirRot)
        {
            float bayPitch = totalW / 4.0f; // 22.775m (exact match to GetSpillwayTainterGatePlacements!)
            float clearBayW = bayPitch - 4.4f; // 18.375m

            // Upstream WES concrete weir substructure monolith down to y = 33.0m
            conc.AddFrustumBox(
                new Vector3(weirOrigin.x, 33.0f, weirOrigin.z) - flowFwd * 3.5f,
                new Vector2(totalW + 16.5f, 28.0f),
                new Vector2(totalW + 11.2f, 21.0f),
                weirY - 33.0f,
                ColConcreteWaterline,
                ColConcreteWeathered,
                weirRot);

            // 1. 5 Rounded-Cutwater Main Spillway Piers + 4 Intermediate Splitter Piers Framing 8 Deep Sluice Portals!
            for (int p = 0; p < 5; p++)
            {
                float offset = -totalW * 0.5f + p * bayPitch;
                Vector3 pierOrigin = weirOrigin + weirRight * offset;
                float pierW = (p == 0 || p == 4) ? 5.4f : 4.4f;

                // Semicircular-cutwater main pier rising from y = 64m -> damCrestY + 0.85m
                conc.AddRoundedStadiumPierY(
                    new Vector3(pierOrigin.x, 64.0f, pierOrigin.z) + flowFwd * 6.5f,
                    (damCrestY + 0.85f) - 64.0f,
                    pierW + 1.0f,
                    34.0f,
                    pierW,
                    29.5f,
                    8,
                    ColConcreteWeathered,
                    ColConcreteSunlit,
                    weirRot);

                // Sloped downstream battered concrete pier tail extending smoothly onto the glacis (sM = 18m -> 38m, ref_02.jpg!)
                float yTailStart = SampleMasterSpillwayInvertY(18.0f, chuteLengthM, weirY);
                float yTailEnd   = SampleMasterSpillwayInvertY(38.0f, chuteLengthM, weirY);
                Vector3[] tailR0 =
                {
                    new Vector3(pierOrigin.x, yTailStart - 2.0f, pierOrigin.z) + flowFwd * 18.0f - weirRight * (pierW * 0.52f),
                    new Vector3(pierOrigin.x, yTailStart - 2.0f, pierOrigin.z) + flowFwd * 18.0f + weirRight * (pierW * 0.52f),
                    new Vector3(pierOrigin.x, damCrestY - 1.8f,  pierOrigin.z) + flowFwd * 18.0f + weirRight * (pierW * 0.48f),
                    new Vector3(pierOrigin.x, damCrestY - 1.8f,  pierOrigin.z) + flowFwd * 18.0f - weirRight * (pierW * 0.48f)
                };
                Vector3[] tailR1 =
                {
                    new Vector3(pierOrigin.x, yTailEnd - 2.0f, pierOrigin.z) + flowFwd * 38.0f - weirRight * (pierW * 0.46f),
                    new Vector3(pierOrigin.x, yTailEnd - 2.0f, pierOrigin.z) + flowFwd * 38.0f + weirRight * (pierW * 0.46f),
                    new Vector3(pierOrigin.x, yTailEnd + 3.4f, pierOrigin.z) + flowFwd * 38.0f + weirRight * (pierW * 0.40f),
                    new Vector3(pierOrigin.x, yTailEnd + 3.4f, pierOrigin.z) + flowFwd * 38.0f - weirRight * (pierW * 0.40f)
                };
                conc.AddLoftedCrossSections(new[] { tailR0, tailR1 }, new[] { ColConcreteSunlit, ColConcreteMid }, capStart: false, capEnd: true);

                // Form-tie horizontal lift bands on pier cheeks
                foreach (float ly in new[] { 78.0f, 84.5f, 91.0f })
                {
                    conc.AddBox(new Vector3(pierOrigin.x, ly, pierOrigin.z) + flowFwd * 11.0f, new Vector3(pierW + 0.35f, 0.28f, 22.0f), ColConcreteFormBand, weirRot);
                }

                if (p < 4)
                {
                    float bayMid = offset + bayPitch * 0.5f;
                    Vector3 bayOrigin = weirOrigin + weirRight * bayMid;

                    // Stationary Trunnion Anchor Corbel Blocks & Pillow Bearings on left & right pier cheeks (at flowFwd * 9.6m, y = weirY + 4.4m)
                    Vector3 trunnionAxis = bayOrigin + flowFwd * 9.6f + Vector3.up * 4.4f;
                    foreach (float side in new[] { -1f, 1f })
                    {
                        Vector3 corbelPos = trunnionAxis + weirRight * (side * (clearBayW * 0.485f)) + flowFwd * 0.65f;
                        conc.AddBox(corbelPos, new Vector3(1.05f, 2.85f, 3.4f), ColConcreteIvory, weirRot);
                        conc.AddBox(bayOrigin + weirRight * (side * (clearBayW * 0.495f)) + flowFwd * 1.2f + Vector3.up * 3.5f, new Vector3(0.28f, 8.8f, 0.55f), ColSteelDark, weirRot);
                    }

                    // 8 Rectangular Deep-Sluice Outlets (cống xả sâu: 2 outlets + 1 intermediate splitter pier per bay, ref_02.jpg!)
                    // Positioned directly beneath the 4 curved oxide-red Tainter radial gates at sM = 24.5m..32.5m!
                    const float sluiceFaceS = 30.5f;
                    float sluiceInvertY = SampleMasterSpillwayInvertY(sluiceFaceS, chuteLengthM, weirY); // ~79.5m -> set portal floor cleanly on glacis!
                    const float sluiceH = 6.8f;
                    const float splitterW = 2.35f;
                    float subPortalW = (clearBayW - splitterW) * 0.5f; // ~8.01m per sluice bay

                    Vector3 sluiceOrigin = new Vector3(bayOrigin.x, sluiceInvertY, bayOrigin.z) + flowFwd * sluiceFaceS;

                    // Intermediate Concrete Splitter Pier dividing each bay into 2 deep-sluice outlets!
                    conc.AddFrustumBox(
                        sluiceOrigin - flowFwd * 4.5f - Vector3.up * 1.8f,
                        new Vector2(splitterW + 0.35f, 13.5f),
                        new Vector2(splitterW, 9.8f),
                        sluiceH + 4.8f,
                        ColConcreteWeathered,
                        ColConcreteSunlit,
                        weirRot);
                    // Rounded splitter nose
                    conc.AddCylinderY(
                        sluiceOrigin - flowFwd * 9.2f - Vector3.up * 1.5f,
                        sluiceH + 4.4f,
                        splitterW * 0.52f,
                        splitterW * 0.48f,
                        8,
                        ColConcreteSunlit,
                        weirRot);

                    // Heavy Reinforced-Concrete Breastwall Lintel Beam spanning across both deep-sluice portals beneath the Tainter gate!
                    conc.AddBox(
                        sluiceOrigin - flowFwd * 3.2f + Vector3.up * (sluiceH + 1.45f),
                        new Vector3(clearBayW + 0.4f, 2.90f, 8.2f),
                        ColConcreteSunlit,
                        weirRot);
                    conc.AddBox(
                        sluiceOrigin + flowFwd * 0.85f + Vector3.up * (sluiceH + 0.25f),
                        new Vector3(clearBayW + 0.3f, 0.55f, 0.85f),
                        ColConcreteIvory,
                        weirRot);

                    // 2 Deep Recessed Dark Rectangular Sluice Portals + Galvanized Steel Gate-Guide Frames per bay (8 total!)
                    foreach (float sxSign in new[] { -1f, 1f })
                    {
                        float px = sxSign * (splitterW * 0.5f + subPortalW * 0.5f);
                        Vector3 portalCenter = sluiceOrigin + weirRight * px + Vector3.up * (sluiceH * 0.5f + 0.15f);

                        // Deep dark hydraulic sluice cavity
                        conc.AddBox(portalCenter - flowFwd * 2.1f, new Vector3(subPortalW - 0.85f, sluiceH - 0.2f, 4.8f), ColSluiceVoid, weirRot);

                        // Galvanized steel portal lintel hood & side gate-slot guides
                        conc.AddBox(portalCenter + flowFwd * 0.36f + Vector3.up * (sluiceH * 0.5f - 0.12f), new Vector3(subPortalW - 0.45f, 0.42f, 0.56f), ColSteelGalv, weirRot);
                        conc.AddBox(portalCenter + flowFwd * 0.34f - weirRight * ((subPortalW - 0.65f) * 0.5f), new Vector3(0.36f, sluiceH, 0.52f), ColSteelGalv, weirRot);
                        conc.AddBox(portalCenter + flowFwd * 0.34f + weirRight * ((subPortalW - 0.65f) * 0.5f), new Vector3(0.36f, sluiceH, 0.52f), ColSteelGalv, weirRot);
                    }
                }
            }

            // 2. Elevated Precast Concrete T-Girder Hoist Bridge (y = 96.5m) + Cantilevered Downstream Control Walkway!
            Vector3 bridgeCenter = new Vector3(weirOrigin.x, damCrestY, weirOrigin.z) - flowFwd * 1.2f;
            float bridgeSpanW = totalW + 12.4f;

            // Main bridge deck slab + 4 deep precast T-girders underneath
            conc.AddBox(bridgeCenter - Vector3.up * 0.62f, new Vector3(bridgeSpanW, 1.24f, 12.8f), ColConcreteSunlit, weirRot);
            for (int tg = 0; tg < 4; tg++)
            {
                float gz = Mathf.Lerp(-4.8f, 4.8f, tg / 3.0f);
                conc.AddBox(bridgeCenter + flowFwd * gz - Vector3.up * 1.85f, new Vector3(bridgeSpanW - 3.0f, 1.35f, 0.78f), ColConcreteMid, weirRot);
            }

            // Cantilevered Downstream Control Walkway & Observation Balcony (+flowFwd side of hoist bridge!)
            Vector3 ctrlWalk = bridgeCenter + flowFwd * 7.55f - Vector3.up * 0.18f;
            conc.AddBox(ctrlWalk, new Vector3(bridgeSpanW, 0.38f, 2.45f), ColConcreteIvory, weirRot);
            conc.AddBox(ctrlWalk + flowFwd * 1.15f + Vector3.up * 1.02f, new Vector3(bridgeSpanW, 0.09f, 0.09f), ColSteelGalv, weirRot);
            conc.AddBox(ctrlWalk + flowFwd * 1.15f + Vector3.up * 0.56f, new Vector3(bridgeSpanW, 0.07f, 0.07f), ColSteelGalv, weirRot);
            for (int cp = -10; cp <= 10; cp++)
            {
                conc.AddBox(ctrlWalk + weirRight * (cp * (bridgeSpanW / 21f)) + flowFwd * 1.15f + Vector3.up * 0.55f, new Vector3(0.09f, 1.05f, 0.09f), ColSteelDark, weirRot);
            }

            // Bridge asphalt carriageway, crisp cream center dashes & solid edge lines, upstream wave parapet, W-beam rail & crane rails
            conc.AddBox(bridgeCenter + Vector3.up * 0.05f, new Vector3(bridgeSpanW, 0.10f, 10.4f), ColAsphalt, weirRot);
            conc.AddBox(bridgeCenter - flowFwd * 4.75f + Vector3.up * 0.11f, new Vector3(bridgeSpanW, 0.05f, 0.18f), ColCreamMarking, weirRot);
            conc.AddBox(bridgeCenter + flowFwd * 4.75f + Vector3.up * 0.11f, new Vector3(bridgeSpanW, 0.05f, 0.18f), ColCreamMarking, weirRot);
            for (int d = -4; d <= 4; d++)
            {
                conc.AddBox(bridgeCenter + weirRight * (d * 10.8f) + Vector3.up * 0.11f, new Vector3(5.6f, 0.05f, 0.26f), ColCreamMarking, weirRot);
            }

            conc.AddBox(bridgeCenter - flowFwd * 5.95f + Vector3.up * 0.62f, new Vector3(bridgeSpanW, 1.25f, 0.65f), ColConcreteSunlit, weirRot);
            conc.AddBox(bridgeCenter - flowFwd * 6.02f + Vector3.up * 1.30f, new Vector3(bridgeSpanW, 0.18f, 0.86f), ColConcreteIvory, weirRot);
            conc.AddBox(bridgeCenter + flowFwd * 5.95f + Vector3.up * 0.56f, new Vector3(bridgeSpanW, 0.22f, 0.14f), ColSteelGalv, weirRot);
            conc.AddBox(bridgeCenter + flowFwd * 5.95f + Vector3.up * 0.88f, new Vector3(bridgeSpanW, 0.22f, 0.14f), ColSteelGalv, weirRot);

            // Embedded Steel Spillway Crane Rails
            conc.AddBox(bridgeCenter - flowFwd * 3.8f + Vector3.up * 0.16f, new Vector3(bridgeSpanW - 1.5f, 0.18f, 0.22f), ColSteelDark, weirRot);
            conc.AddBox(bridgeCenter + flowFwd * 3.8f + Vector3.up * 0.16f, new Vector3(bridgeSpanW - 1.5f, 0.18f, 0.22f), ColSteelDark, weirRot);

            for (int l = -2; l <= 2; l++)
            {
                AppendCurvedStreetlamp(conc, bridgeCenter + weirRight * (l * 21.5f) + flowFwd * 6.15f, -flowFwd, 7.2f, 1.65f);
            }

            // 3. Detailed Yellow Spillway Portal Gantry Crane (ref_01.jpg, ref_02.jpg, ref_04.jpg, ref_05.jpg!)
            Vector3 spCranePos = bridgeCenter - weirRight * (totalW * 0.12f) + Vector3.up * 0.22f;
            AppendDetailedSpillwayGantryCrane(conc, spCranePos, weirRight, flowFwd, spanAlongRail: 15.2f, railGauge: 7.6f, clearHeight: 12.6f);
        }

        private static void AppendDetailedSpillwayGantryCrane(
            GhibliMeshBuilder b,
            Vector3 centerPos,
            Vector3 railAxisRight,
            Vector3 crossFwd,
            float spanAlongRail,
            float railGauge,
            float clearHeight)
        {
            Quaternion rot = Quaternion.LookRotation(crossFwd, Vector3.up); // +Z = downstream, +X = along rail (NW)
            Vector3 CP(float xRail, float y, float zCross) => centerPos + railAxisRight * xRail + Vector3.up * y + crossFwd * zCross;

            float hx = spanAlongRail * 0.5f;
            float hz = railGauge * 0.5f;

            // 4 Wheeled Bogies + 4 Tapered A-Frame Portal Legs + Side X-Bracing
            foreach (float sx in new[] { -1f, 1f })
            {
                foreach (float sz in new[] { -1f, 1f })
                {
                    b.AddBox(CP(sx * hx, 0.42f, sz * hz), new Vector3(2.55f, 0.74f, 0.86f), ColSteelDark, rot);
                    Quaternion wRot = rot * Quaternion.Euler(90f, 0f, 0f);
                    b.AddCylinderY(CP(sx * hx - 0.78f, 0.34f, sz * hz - 0.45f), 0.90f, 0.32f, 0.32f, 8, ColSteelGalv, wRot);
                    b.AddCylinderY(CP(sx * hx + 0.78f, 0.34f, sz * hz - 0.45f), 0.90f, 0.32f, 0.32f, 8, ColSteelGalv, wRot);

                    AppendBoxStrut(b, CP(sx * hx, 0.75f, sz * hz), CP(sx * hx * 0.74f, clearHeight, sz * hz * 0.88f), 0.58f, 0.64f, ColGantryYellow, ColGantryYellowShade);
                }

                // End portal tie-beams & X-sway brace across railGauge
                AppendBoxStrut(b, CP(sx * hx * 0.86f, clearHeight * 0.54f, -hz * 0.92f), CP(sx * hx * 0.86f, clearHeight * 0.54f, hz * 0.92f), 0.44f, 0.44f, ColGantryYellow, ColGantryYellowShade);
                AppendBoxStrut(b, CP(sx * hx * 0.94f, clearHeight * 0.16f, -hz * 0.96f), CP(sx * hx * 0.86f, clearHeight * 0.54f, hz * 0.92f), 0.22f, 0.22f, ColSteelGalv, ColSteelMid);
                AppendBoxStrut(b, CP(sx * hx * 0.94f, clearHeight * 0.16f,  hz * 0.96f), CP(sx * hx * 0.86f, clearHeight * 0.54f, -hz * 0.92f), 0.22f, 0.22f, ColSteelGalv, ColSteelMid);
                b.AddBox(CP(sx * hx * 0.74f, clearHeight + 0.58f, 0f), new Vector3(0.85f, 1.22f, railGauge + 1.8f), ColGantryYellow, rot);
            }

            // Twin Main Overhead Box Girders + Service Deck + Galvanized Safety Handrails + Caged Ladder
            foreach (float sz in new[] { -1f, 1f })
            {
                b.AddBox(CP(0f, clearHeight + 0.92f, sz * hz * 0.82f), new Vector3(spanAlongRail * 1.12f, 1.62f, 0.92f), ColGantryYellow, rot);
                b.AddBox(CP(0f, clearHeight + 2.25f, sz * hz * 0.92f), new Vector3(spanAlongRail * 1.10f, 0.08f, 0.08f), ColSteelGalv, rot);
                b.AddBox(CP(0f, clearHeight + 1.85f, sz * hz * 0.92f), new Vector3(spanAlongRail * 1.10f, 0.06f, 0.06f), ColSteelGalv, rot);
            }
            b.AddBox(CP(0f, clearHeight + 1.72f, 0f), new Vector3(spanAlongRail * 1.06f, 0.20f, railGauge * 0.86f), ColSteelMid, rot);

            // Iconic Oxide-Red Corrugated Hoist Machinery House + Cream Roof + Glowing Operator Windows (ref_02.jpg!)
            Vector3 cabPos = CP(0f, clearHeight + 3.22f, 0f);
            b.AddBox(cabPos, new Vector3(6.8f, 2.85f, railGauge * 0.76f), ColOxideRedGate, rot);
            b.AddGableRoof(cabPos + Vector3.up * 1.42f, 7.35f, 0.65f, railGauge * 0.84f, ColConcreteIvory, ColOxideRedDark, rot);
            foreach (float wx in new[] { -1.65f, 1.65f })
            {
                b.AddBox(cabPos + railAxisRight * wx + crossFwd * (railGauge * 0.39f) + Vector3.up * 0.18f, new Vector3(1.55f, 1.12f, 0.14f), ColAmberWindow, rot);
                b.AddBox(cabPos + railAxisRight * wx - crossFwd * (railGauge * 0.39f) + Vector3.up * 0.18f, new Vector3(1.55f, 1.12f, 0.14f), ColAmberWindow, rot);
            }

            // Cable Drum + 120T Hook Block + Wire Ropes + Caged Ladder
            b.AddBox(CP(0f, clearHeight - 3.2f, 0.4f), new Vector3(5.4f, 0.68f, 0.95f), ColGantryYellow, rot);
            foreach (float rx in new[] { -2.1f, -1.8f, 1.8f, 2.1f })
            {
                b.AddCylinderY(CP(rx, clearHeight - 3.1f, 0.4f), 3.6f, 0.055f, 0.055f, 4, ColSteelDark);
            }
            for (int hp = 0; hp < 8; hp++)
            {
                b.AddTorusRing(CP(hx * 0.88f + 0.45f, 2.2f + hp * 1.32f, hz * 0.92f), 0.38f, 0.032f, 8, 4, ColGantryYellow, rot);
            }
        }

        private static void BuildChuteAndSluiceWhitewaterGeometry(
            GhibliMeshBuilder foam,
            Vector2 weirOriginXZ,
            float weirWidthM,
            float chuteLengthM,
            float resWaterY,
            float weirY,
            Vector3 flowFwd,
            Vector3 weirRight,
            Vector3[] invCenters,
            float[] halfWidths,
            float[] stationMs)
        {
            // 1. Upstream 92.0m Reservoir Acceleration Sheet feeding smoothly right up to the 4 Tainter radial gates!
            Vector3 upStart = new Vector3(weirOriginXZ.x, resWaterY - 0.08f, weirOriginXZ.y) - flowFwd * 16.5f;
            Vector3 upEnd   = new Vector3(weirOriginXZ.x, weirY + 0.42f, weirOriginXZ.y) + flowFwd * 1.2f;
            Color32 upCol0  = new Color32(24, 255, 255, 196);
            Color32 upCol1  = new Color32(58, 255, 255, 238);
            foam.AddRibbonQuad(
                upStart - weirRight * (weirWidthM * 0.485f),
                upStart + weirRight * (weirWidthM * 0.485f),
                upEnd   + weirRight * (weirWidthM * 0.485f),
                upEnd   - weirRight * (weirWidthM * 0.485f),
                upCol0, upCol0, upCol1, upCol1,
                new Vector2(0.03f, -0.35f), new Vector2(0.97f, -0.35f), new Vector2(0.97f, 0.02f), new Vector2(0.03f, 0.02f),
                Vector3.up);

            // 2. 8 High-Velocity Deep-Sluice Outlet Jets (emerging right out of the 8 cống xả sâu portals at sM = 28.5m..44.0m
            //    so all 8 dark rectangular sluice portals above them remain 100% crisp & visible just like ref_02.jpg!)
            float bayPitch = weirWidthM / 4.0f;
            float clearBayW = bayPitch - 4.4f;
            const float splitterW = 2.35f;
            float subPortalW = (clearBayW - splitterW) * 0.5f;

            for (int bay = 0; bay < 4; bay++)
            {
                float bayMid = -weirWidthM * 0.5f + (bay + 0.5f) * bayPitch;
                foreach (float sxSign in new[] { -1f, 1f })
                {
                    float px = bayMid + sxSign * (splitterW * 0.5f + subPortalW * 0.5f);
                    const int jetSegs = 5;
                    for (int js = 0; js < jetSegs; js++)
                    {
                        float t0 = js / (float)jetSegs;
                        float t1 = (js + 1) / (float)jetSegs;
                        float s0 = Mathf.Lerp(28.2f, 46.5f, t0);
                        float s1 = Mathf.Lerp(28.2f, 46.5f, t1);
                        float y0 = SampleMasterSpillwayInvertY(s0, chuteLengthM, weirY) + Mathf.Lerp(1.05f, 0.56f, t0);
                        float y1 = SampleMasterSpillwayInvertY(s1, chuteLengthM, weirY) + Mathf.Lerp(1.05f, 0.56f, t1);

                        // Each sluice jet spreads laterally from portal width (3.4m half) to merge seamlessly across the bay (5.6m half)
                        float jhw0 = Mathf.Lerp(subPortalW * 0.42f, bayPitch * 0.255f, t0);
                        float jhw1 = Mathf.Lerp(subPortalW * 0.42f, bayPitch * 0.255f, t1);
                        float latScale0 = Mathf.Lerp(1.0f, 0.90f, t0);
                        float latScale1 = Mathf.Lerp(1.0f, 0.90f, t1);

                        Vector3 c0 = new Vector3(weirOriginXZ.x, y0, weirOriginXZ.y) + flowFwd * s0 + weirRight * (px * latScale0);
                        Vector3 c1 = new Vector3(weirOriginXZ.x, y1, weirOriginXZ.y) + flowFwd * s1 + weirRight * (px * latScale1);

                        byte aer0 = (byte)Mathf.RoundToInt(Mathf.Lerp(95f, 168f, t0));
                        byte aer1 = (byte)Mathf.RoundToInt(Mathf.Lerp(95f, 168f, t1));
                        float v0 = Mathf.Lerp(0.18f, 0.66f, t0);
                        float v1 = Mathf.Lerp(0.18f, 0.66f, t1);
                        float uCenter = 0.5f - (px / weirWidthM);
                        float uSpan0 = jhw0 / weirWidthM;
                        float uSpan1 = jhw1 / weirWidthM;

                        foam.AddRibbonQuad(
                            c0 + weirRight * jhw0, c0 - weirRight * jhw0, c1 - weirRight * jhw1, c1 + weirRight * jhw1,
                            new Color32(aer0, 255, 255, 244), new Color32(aer0, 255, 255, 244),
                            new Color32(aer1, 255, 255, 248), new Color32(aer1, 255, 255, 248),
                            new Vector2(Mathf.Clamp01(uCenter - uSpan0), v0),
                            new Vector2(Mathf.Clamp01(uCenter + uSpan0), v0),
                            new Vector2(Mathf.Clamp01(uCenter + uSpan1), v1),
                            new Vector2(Mathf.Clamp01(uCenter - uSpan1), v1),
                            Vector3.up);
                    }
                }
            }

            // 3. Full-Width Roaring Aerated Chute Whitewater Sheet from Sluice Convergence (sM >= 41m) -> Mũi Phun Lip (uv.y = 2.20)!
            int n = invCenters.Length;
            for (int i = 0; i < n - 1; i++)
            {
                if (stationMs[i + 1] < 40.5f) continue;

                float s0 = stationMs[i];
                float s1 = stationMs[i + 1];
                float tChute0 = Mathf.InverseLerp(40.5f, chuteLengthM, s0);
                float tChute1 = Mathf.InverseLerp(40.5f, chuteLengthM, s1);

                Vector3 c0 = invCenters[i] + Vector3.up * Mathf.Lerp(0.54f, 0.46f, tChute0);
                Vector3 c1 = invCenters[i + 1] + Vector3.up * Mathf.Lerp(0.54f, 0.46f, tChute1);
                float hw0 = halfWidths[i] * 0.97f;
                float hw1 = halfWidths[i + 1] * 0.97f;

                float v0 = Mathf.Lerp(0.62f, 2.20f, tChute0);
                float v1 = Mathf.Lerp(0.62f, 2.20f, tChute1);
                byte aer0 = (byte)Mathf.RoundToInt(Mathf.Lerp(158f, 246f, tChute0));
                byte aer1 = (byte)Mathf.RoundToInt(Mathf.Lerp(158f, 246f, tChute1));
                byte alpha0 = (byte)Mathf.RoundToInt(s0 < 45.0f ? Mathf.Lerp(90f, 248f, Mathf.InverseLerp(40.5f, 45.0f, s0)) : 248f);
                byte alpha1 = (byte)Mathf.RoundToInt(s1 < 45.0f ? Mathf.Lerp(90f, 248f, Mathf.InverseLerp(40.5f, 45.0f, s1)) : 248f);

                foam.AddRibbonQuad(
                    c0 + weirRight * hw0, c0 - weirRight * hw0, c1 - weirRight * hw1, c1 + weirRight * hw1,
                    new Color32(aer0, 255, 255, alpha0), new Color32(aer0, 255, 255, alpha0),
                    new Color32(aer1, 255, 255, alpha1), new Color32(aer1, 255, 255, alpha1),
                    new Vector2(0.02f, v0), new Vector2(0.98f, v0), new Vector2(0.98f, v1), new Vector2(0.02f, v1),
                    Vector3.up);
            }
        }

        // =====================================================================
        // 2B. 64-PUFF MULTI-TIER BILLOWING WATERFALL VAPOR PLUME (0 B GC)
        // =====================================================================

        public static Mesh BuildMasterMistPuffMesh(int variant = 0)
        {
            return HydroAndCivilDetailSynthesizer.BuildBillowingMistPuffMesh(variant);
        }

        /// <summary>
        /// Strictly 0 B GC 4-tier kinematic evaluator for the 64-puff billowing waterfall vapor plume
        /// rising out of the 38m-wide ski-jump hydraulic impact cauldron (-194.95, 43.40, 7.38).
        /// </summary>
        public static void EvaluateMasterPlumePuffTransform(
            int index,
            int totalCount,
            float elapsedSec,
            float flowVigor,
            Vector3 plumeOrigin,
            out Vector3 worldPos,
            out Quaternion worldRot,
            out Vector3 localScale)
        {
            int safeCount = Mathf.Max(1, totalCount);
            // 4 cohesive waterfall vapor tiers across 64 puffs:
            //   0 = 38m Impact Cauldron Base Boil (puffs 0..15)
            //   1 = Roaring Mid-Plume Column around Parabolic Jet Splashdown (puffs 16..35)
            //   2 = High Sunlit Kazuo Oga Cauliflower Crown & Mist Rainbow Veil (puffs 36..51)
            //   3 = Downstream Drifting River-Surface Vapor Veil along Dividing Mole (puffs 52..63)
            int tier;
            int tierIdx;
            int tierCount;

            if (safeCount >= 56)
            {
                int q1 = safeCount / 4;
                int q2 = (safeCount * 9) / 16;
                int q3 = (safeCount * 13) / 16;
                if (index < q1) { tier = 0; tierIdx = index; tierCount = Mathf.Max(1, q1); }
                else if (index < q2) { tier = 1; tierIdx = index - q1; tierCount = Mathf.Max(1, q2 - q1); }
                else if (index < q3) { tier = 2; tierIdx = index - q2; tierCount = Mathf.Max(1, q3 - q2); }
                else { tier = 3; tierIdx = index - q3; tierCount = Mathf.Max(1, safeCount - q3); }
            }
            else
            {
                tier = index % 4;
                tierIdx = index / 4;
                tierCount = Mathf.Max(1, (safeCount + 3) / 4);
            }

            float seed = (index * 0.6180339f) % 1.0f;
            float baseRate = tier == 0 ? 0.30f : (tier == 1 ? 0.22f : (tier == 2 ? 0.16f : 0.19f));
            float rate = baseRate * (0.82f + 0.18f * flowVigor);
            float phaseOffset = tierIdx / (float)tierCount + seed * 0.19f;
            float life = (elapsedSec * rate + phaseOffset) % 1.0f;
            if (life < 0f) life += 1.0f;

            // Transverse chute lip axis (NW-SE): (-0.8482, 0, +0.5297); SW downstream drift (-0.5297, 0, -0.8482)
            const float rightX = -0.8482f;
            const float rightZ = 0.5297f;
            const float downFlowX = -0.5297f;
            const float downFlowZ = -0.8482f;

            float lateralSlot = ((tierIdx + 0.5f) / tierCount) * 2.0f - 1.0f; // [-1 .. +1]
            float swirlAng = index * 2.399963f + elapsedSec * 0.22f;
            float swirlR = (2.4f + life * (tier == 0 ? 10.5f : (tier == 3 ? 13.5f : 11.8f))) * (0.74f + 0.26f * seed);

            float halfCurtain = tier == 0 ? 19.5f : (tier == 1 ? 17.0f : (tier == 2 ? 13.5f : 16.5f));
            float acrossM = lateralSlot * halfCurtain;
            float driftDownM = tier == 3
                ? (8.0f + life * 36.0f)
                : (life * (tier == 0 ? 14.0f : 12.5f) - (tier == 1 ? 3.5f : 0f));

            float x = plumeOrigin.x + rightX * acrossM + Mathf.Cos(swirlAng) * swirlR + downFlowX * driftDownM;
            float z = plumeOrigin.z + rightZ * acrossM + Mathf.Sin(swirlAng) * (swirlR * 0.84f) + downFlowZ * driftDownM;

            float riseMax = (tier == 0 ? 7.2f : (tier == 1 ? 15.0f : (tier == 2 ? 23.5f : 6.2f))) * flowVigor;
            float baseLift = tier == 0 ? -0.8f : (tier == 1 ? 1.6f : (tier == 2 ? 5.2f : -0.6f));
            float y = plumeOrigin.y + baseLift + Mathf.Pow(life, 0.80f) * riseMax;

            float grow = Mathf.SmoothStep(0.0f, 1.0f, Mathf.Clamp01(life / 0.20f));
            float fade = 1.0f - Mathf.SmoothStep(0.58f, 1.0f, life);
            float env = Mathf.Max(0.20f, grow * (0.36f + 0.64f * fade));

            float sizeTier = tier == 0 ? 2.35f : (tier == 1 ? 2.60f : (tier == 2 ? 2.18f : 2.45f));
            float sx = env * sizeTier * (0.90f + 0.22f * seed) * Mathf.Clamp(flowVigor, 0.65f, 1.28f);
            float sy = sx * (tier == 0 ? 0.60f : (tier == 1 ? 0.78f : (tier == 2 ? 0.88f : 0.52f)));

            worldPos = new Vector3(x, y, z);
            worldRot = Quaternion.Euler(0f, (index * 47.0f + elapsedSec * 6.8f) % 360.0f, 0f);
            localScale = new Vector3(sx, sy, sx);
        }

        // =====================================================================
        // 3. QUARRY-GRANITE CFRD EMBANKMENT, 3D BOULDER RELIEF, WHITE BERM GUTTERS,
        //    V-GROIN DRAINS, UPSTREAM FACE SLAB & 'THỦY ĐIỆN TUYÊN QUANG' PLAQUE
        // =====================================================================

        public static Mesh BuildMasterCfrdEmbankmentMesh(
            WorldVectorsManifest manifest,
            Vector2[] damCrestXZ,
            WorldHeightSampler sampler = null)
        {
            return BuildMasterCfrdEmbankmentMesh(
                damCrestXZ,
                manifest != null ? manifest.spillway : null,
                manifest != null ? manifest.hydraulics : null,
                sampler,
                manifest != null ? manifest.roads : null);
        }

        public static Mesh BuildMasterCfrdEmbankmentMesh(
            Vector2[] damCrestXZ,
            SpillwayManifest spillway,
            HydraulicDatumManifest hyd,
            WorldHeightSampler sampler = null,
            RoadSplineManifest[] roads = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            float crestY = hyd != null ? hyd.dam_crest_y : 96.5f;
            float resWaterY = hyd != null ? hyd.reservoir_water_y : 92.0f;

            Vector2 weirCenter = (spillway != null && spillway.weir_center_xz != null && spillway.weir_center_xz.Length >= 2)
                ? new Vector2(spillway.weir_center_xz[0], spillway.weir_center_xz[1])
                : new Vector2(-103.02f, 154.59f);
            Vector2 flowDir2 = (spillway != null && spillway.flow_dir_xz != null && spillway.flow_dir_xz.Length >= 2)
                ? new Vector2(spillway.flow_dir_xz[0], spillway.flow_dir_xz[1]).normalized
                : new Vector2(-0.5297f, -0.8482f).normalized;
            Vector2 weirRight2 = new Vector2(flowDir2.y, -flowDir2.x); // NW
            float totalWeirW = (spillway != null && spillway.weir_width_m > 10f) ? spillway.weir_width_m : 91.1f;

            // 3A. NW Non-Overflow Concrete Gravity Abutment Wing (routing cleanly into Spillway NW Outer Pier with zero gap!)
            Vector2 nwStartXZ = (damCrestXZ != null && damCrestXZ.Length >= 2) ? damCrestXZ[0] : new Vector2(-159.02f, 218.82f);
            Vector2 nwMidXZ   = new Vector2(-150.5f, 203.2f);
            Vector2 nwBridgeEndXZ = (weirCenter - flowDir2 * 1.2f) + weirRight2 * (totalWeirW * 0.5f + 5.8f);
            List<Vector3> nwRun = ResamplePolylineUniformXZ(new List<Vector2> { nwStartXZ, nwMidXZ, nwBridgeEndXZ }, crestY, 9);
            AppendNwConcreteGravityAbutmentWing(b, nwRun, crestY, resWaterY);

            // 3B. Main SE Quarry-Granite CFRD Embankment (x = +42.0m -> +366.12m, mated seamlessly to Intake Headwall transition!)
            List<Vector2> seKnots = new List<Vector2>(10);
            if (damCrestXZ != null && damCrestXZ.Length >= 6)
            {
                for (int i = 0; i < damCrestXZ.Length; i++)
                {
                    Vector2 p = damCrestXZ[i];
                    if (p.x >= IntakeTransitionX && seKnots.Count == 0 && i > 0)
                    {
                        Vector2 prev = damCrestXZ[i - 1];
                        float t = Mathf.InverseLerp(prev.x, p.x, IntakeTransitionX);
                        seKnots.Add(Vector2.Lerp(prev, p, t));
                    }
                    if (p.x >= IntakeTransitionX)
                    {
                        seKnots.Add(p);
                    }
                }
            }
            if (seKnots.Count < 2)
            {
                seKnots.Clear();
                seKnots.Add(new Vector2(IntakeTransitionX, 90.38f));
                seKnots.Add(new Vector2(84.50f, 92.70f));
                seKnots.Add(new Vector2(125.36f, 73.63f));
                seKnots.Add(new Vector2(217.07f, -69.94f));
                seKnots.Add(new Vector2(366.12f, -308.74f));
            }

            List<Vector3> seRun = ResamplePolylineUniformXZ(seKnots, crestY, 46);
            AppendMasterQuarryGraniteCfrdRun(b, seRun, crestY, resWaterY, sampler);

            // 3C. SE EVN Scenic Belvedere Bastion & Crimson-Gold Landmark Stele + NW/SE Abutment Collars + Toe Medians & Toe Lamps!
            Vector2 seEnd = seKnots[seKnots.Count - 1];
            Vector2 sePrev = seKnots[seKnots.Count - 2];
            Vector2 seDir2 = (seEnd - sePrev).normalized;
            AppendSeBelvedereBastionAndStele(b, new Vector3(seEnd.x, crestY, seEnd.y), new Vector3(seDir2.x, 0f, seDir2.y));

            Mesh accents = HydroAndCivilDetailSynthesizer.BuildDamAndCrestAccentsMesh(
                damCrestXZ,
                spillway,
                hyd,
                sampler,
                roads);
            // Merge NW/SE hillside collars & toe planter medians (excluding old duplicate intake gantry near x ~ -18m!)
            MergeMeshExcludingWorldBox(
                b,
                accents,
                excludeMin: new Vector3(-36.0f, 95.0f, 84.0f),
                excludeMax: new Vector3(2.0f, 118.0f, 120.0f));
            if (accents != null)
            {
                UnityEngine.Object.DestroyImmediate(accents);
            }

            return b.ToMesh("MasterQuarryGraniteCFRDDam_Mesh");
        }

        private static void AppendNwConcreteGravityAbutmentWing(
            GhibliMeshBuilder b,
            List<Vector3> run,
            float crestY,
            float resWaterY)
        {
            int n = run.Count;
            const float crestHalfW = 6.2f;
            const float wingBotY = 64.0f;
            const float uBatter = 0.22f;
            const float dBatter = 0.18f;

            Vector3[] tangents = new Vector3[n];
            Vector3[] dnRights = new Vector3[n];
            for (int i = 0; i < n; i++)
            {
                Vector3 t = (i == 0) ? (run[1] - run[0]) : (i == n - 1 ? (run[n - 1] - run[n - 2]) : (run[i + 1] - run[i - 1]));
                t.y = 0f;
                if (t.sqrMagnitude < 1e-6f) t = Vector3.right;
                t.Normalize();
                tangents[i] = t;
                dnRights[i] = new Vector3(t.z, 0f, -t.x);
            }
            SmoothDirectionsInPlace(dnRights, 2);

            float yWL1 = resWaterY + 0.8f;
            float yWL0 = resWaterY - 2.2f;
            float yMid = Mathf.Lerp(crestY, wingBotY, 0.50f);

            for (int i = 0; i < n - 1; i++)
            {
                Vector3 c0 = run[i], c1 = run[i + 1];
                Vector3 dn0 = dnRights[i], dn1 = dnRights[i + 1];
                Vector3 dnMid = (dn0 + dn1).normalized;

                Vector3 uCr0 = c0 - dn0 * crestHalfW, uCr1 = c1 - dn1 * crestHalfW;
                Vector3 uWH0 = new Vector3(c0.x, yWL1, c0.z) - dn0 * (crestHalfW + (crestY - yWL1) * uBatter);
                Vector3 uWH1 = new Vector3(c1.x, yWL1, c1.z) - dn1 * (crestHalfW + (crestY - yWL1) * uBatter);
                Vector3 uWL0 = new Vector3(c0.x, yWL0, c0.z) - dn0 * (crestHalfW + (crestY - yWL0) * uBatter);
                Vector3 uWL1 = new Vector3(c1.x, yWL0, c1.z) - dn1 * (crestHalfW + (crestY - yWL0) * uBatter);
                Vector3 uBs0 = new Vector3(c0.x, wingBotY, c0.z) - dn0 * (crestHalfW + (crestY - wingBotY) * uBatter);
                Vector3 uBs1 = new Vector3(c1.x, wingBotY, c1.z) - dn1 * (crestHalfW + (crestY - wingBotY) * uBatter);

                Vector3 dCr0 = c0 + dn0 * crestHalfW, dCr1 = c1 + dn1 * crestHalfW;
                Vector3 dMd0 = new Vector3(c0.x, yMid, c0.z) + dn0 * (crestHalfW + (crestY - yMid) * dBatter);
                Vector3 dMd1 = new Vector3(c1.x, yMid, c1.z) + dn1 * (crestHalfW + (crestY - yMid) * dBatter);
                Vector3 dBs0 = new Vector3(c0.x, wingBotY, c0.z) + dn0 * (crestHalfW + (crestY - wingBotY) * dBatter);
                Vector3 dBs1 = new Vector3(c1.x, wingBotY, c1.z) + dn1 * (crestHalfW + (crestY - wingBotY) * dBatter);

                b.AddRibbonQuad(uWH0, uWH1, uCr1, uCr0, ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, -dnMid + Vector3.up * 0.25f);
                b.AddRibbonQuad(uWL0, uWL1, uWH1, uWH0, ColConcreteWaterline, ColConcreteWaterline, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, -dnMid + Vector3.up * 0.25f);
                b.AddRibbonQuad(uBs0, uBs1, uWL1, uWL0, ColConcreteWaterline, ColConcreteWaterline, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, -dnMid + Vector3.up * 0.25f);

                b.AddQuad(uCr0, dCr0, dCr1, uCr1, ColAsphalt, Vector3.up);

                b.AddRibbonQuad(dMd0, dMd1, dCr1, dCr0, ColConcreteMid, ColConcreteMid, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnMid + Vector3.up * 0.20f);
                b.AddRibbonQuad(dBs0, dBs1, dMd1, dMd0, ColConcreteWeathered, ColConcreteWeathered, ColConcreteMid, ColConcreteMid,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnMid + Vector3.up * 0.20f);

                // Vertical monolith contraction joint + horizontal form-tie lift band (ref_02.jpg NW gravity dam wall!)
                Vector3 jSeg = dCr0 - dBs0;
                if (jSeg.sqrMagnitude > 1f)
                {
                    b.AddBox((dCr0 + dBs0) * 0.5f + dn0 * 0.14f, new Vector3(0.30f, 0.24f, jSeg.magnitude), ColConcreteFormBand,
                        Quaternion.LookRotation(jSeg.normalized, dnMid));
                }
                AppendCrestRoadSegmentDetails(b, c0, c1, dnMid, crestHalfW, includeLamp: (i % 3 == 1));
            }
        }

        private static void AppendMasterQuarryGraniteCfrdRun(
            GhibliMeshBuilder b,
            List<Vector3> run,
            float crestY,
            float resWaterY,
            WorldHeightSampler sampler)
        {
            int n = run.Count;
            const float crestHalfW = 6.2f; // 12.4m wide crest highway (ref_04.jpg!)
            const float foundationBotY = 32.5f;
            const float upSlopeHPerV = 1.40f;   // Exact 1:1.4 upstream reinforced-concrete face slab!
            const float dnSlopeHPerV = 1.45f;   // Authentic 1:1.45 downstream quarry-granite rockfill!
            const float bermWidth = 4.2f;

            float yB1 = crestY - 12.0f; // 84.5m
            float yB2 = crestY - 24.0f; // 72.5m
            float yB3 = crestY - 36.0f; // 60.5m

            Vector3[] tangents = new Vector3[n];
            Vector3[] dnRights = new Vector3[n];
            for (int i = 0; i < n; i++)
            {
                Vector3 t = (i == 0) ? (run[1] - run[0]) : (i == n - 1 ? (run[n - 1] - run[n - 2]) : (run[i + 1] - run[i - 1]));
                t.y = 0f;
                if (t.sqrMagnitude < 1e-6f) t = Vector3.right;
                t.Normalize();
                tangents[i] = t;
                dnRights[i] = new Vector3(t.z, 0f, -t.x);
            }
            SmoothDirectionsInPlace(dnRights, passes: 4);

            Vector3[] uCrest = new Vector3[n];
            Vector3[] uWaterHigh = new Vector3[n];
            Vector3[] uWaterLow = new Vector3[n];
            Vector3[] uToe = new Vector3[n];

            Vector3[] dCrest = new Vector3[n];
            Vector3[] dT1Bot = new Vector3[n];
            Vector3[] dB1Out = new Vector3[n];
            Vector3[] dT2Bot = new Vector3[n];
            Vector3[] dB2Out = new Vector3[n];
            Vector3[] dT3Bot = new Vector3[n];
            Vector3[] dB3Out = new Vector3[n];
            Vector3[] dToe   = new Vector3[n];

            float yWL1 = resWaterY + 0.90f;
            float yWL0 = resWaterY - 2.25f;

            float r0  = crestHalfW;
            float rT1 = r0 + (crestY - yB1) * dnSlopeHPerV;
            float rB1 = rT1 + bermWidth;
            float rT2 = rB1 + (yB1 - yB2) * dnSlopeHPerV;
            float rB2 = rT2 + bermWidth;
            float rT3 = rB2 + (yB2 - yB3) * dnSlopeHPerV;
            float rB3 = rT3 + bermWidth;
            float rToe = rB3 + (yB3 - foundationBotY) * 1.32f;

            for (int i = 0; i < n; i++)
            {
                Vector3 c = run[i];
                Vector3 dn = dnRights[i];

                uCrest[i]     = c - dn * crestHalfW;
                uWaterHigh[i] = new Vector3(c.x, yWL1, c.z) - dn * (crestHalfW + (crestY - yWL1) * upSlopeHPerV);
                uWaterLow[i]  = new Vector3(c.x, yWL0, c.z) - dn * (crestHalfW + (crestY - yWL0) * upSlopeHPerV);
                uToe[i]       = new Vector3(c.x, foundationBotY, c.z) - dn * (crestHalfW + (crestY - foundationBotY) * upSlopeHPerV);

                dCrest[i] = c + dn * r0;
                dT1Bot[i] = new Vector3(c.x, yB1, c.z) + dn * rT1;
                dB1Out[i] = new Vector3(c.x, yB1 - 0.06f, c.z) + dn * rB1;
                dT2Bot[i] = new Vector3(c.x, yB2, c.z) + dn * rT2;
                dB2Out[i] = new Vector3(c.x, yB2 - 0.06f, c.z) + dn * rB2;
                dT3Bot[i] = new Vector3(c.x, yB3, c.z) + dn * rT3;
                dB3Out[i] = new Vector3(c.x, yB3 - 0.06f, c.z) + dn * rB3;
                dToe[i]   = new Vector3(c.x, foundationBotY, c.z) + dn * rToe;
            }

            // Stairway station indices (4 full-height stairways with berm rest landings!)
            int[] stairStations =
            {
                Mathf.Clamp(n / 6, 3, n - 4),
                Mathf.Clamp((n * 2) / 5, 6, n - 4),
                Mathf.Clamp((n * 7) / 10, 8, n - 4),
                Mathf.Clamp((n * 9) / 10, 10, n - 3)
            };

            // Tier-2 'THỦY ĐIỆN TUYÊN QUANG' Plaque span (crest.x = 132 .. 234 -> 100% visible in powerhouse_grid AND overview!)
            int plaqueStart = -1;
            int plaqueEnd = -1;
            for (int k = 0; k < n; k++)
            {
                if (run[k].x >= 132.0f && plaqueStart < 0) plaqueStart = k;
                if (run[k].x <= 234.0f) plaqueEnd = k;
            }

            for (int i = 0; i < n - 1; i++)
            {
                Vector3 dn = (dnRights[i] + dnRights[i + 1]).normalized;
                Vector3 upSlopeHint = -dn + Vector3.up * 0.68f;
                Vector3 dnSlopeHint = dn + Vector3.up * 0.66f;

                // 1. 1:1.4 Upstream Reinforced-Concrete Waterproof Face Slab (bản mặt bê tông) + Contraction Joints + Waterline Band!
                b.AddRibbonQuad(uWaterHigh[i], uWaterHigh[i + 1], uCrest[i + 1], uCrest[i],
                    ColConcreteMid, ColConcreteMid, ColConcreteIvory, ColConcreteIvory,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upSlopeHint);
                b.AddRibbonQuad(uWaterLow[i], uWaterLow[i + 1], uWaterHigh[i + 1], uWaterHigh[i],
                    ColConcreteWaterline, ColConcreteWaterline, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upSlopeHint);
                b.AddRibbonQuad(uToe[i], uToe[i + 1], uWaterLow[i + 1], uWaterLow[i],
                    ColGraniteCrevice, ColGraniteCrevice, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upSlopeHint);

                // Raised concrete monolith contraction joint rib + copper waterstop cover strip every ~15m on 1:1.4 upstream slab
                Vector3 jTop = uCrest[i] - dn * 0.09f;
                Vector3 jBot = uWaterLow[i] - dn * 0.09f;
                Vector3 jSeg = jTop - jBot;
                if (jSeg.sqrMagnitude > 1f)
                {
                    Quaternion jRot = Quaternion.LookRotation(jSeg.normalized, upSlopeHint);
                    b.AddBox((jTop + jBot) * 0.5f, new Vector3(0.32f, 0.22f, jSeg.magnitude), ColConcreteWeathered, jRot);
                    b.AddBox((jTop + jBot) * 0.5f + upSlopeHint.normalized * 0.13f, new Vector3(0.10f, 0.06f, jSeg.magnitude), ColCopperJoint, jRot);
                }

                // 2. 12.4m Crest Asphalt Highway + Parapet + W-Beam Guardrails + Curved Streetlamps
                b.AddQuad(uCrest[i], dCrest[i], dCrest[i + 1], uCrest[i + 1], ColAsphalt, Vector3.up);
                AppendCrestRoadSegmentDetails(b, run[i], run[i + 1], dn, crestHalfW, includeLamp: (i % 3 == 1));

                // 3. Multi-Course Cool-Silver / Warm-Granite Quarry Riprap Tiers (#a1a6aa / #8d9398 / #72787e)
                AppendVariegatedGraniteTierCourses(b, dCrest[i], dCrest[i + 1], dT1Bot[i], dT1Bot[i + 1], 3, dnSlopeHint, i * 7 + 1);
                AppendVariegatedGraniteTierCourses(b, dB1Out[i], dB1Out[i + 1], dT2Bot[i], dT2Bot[i + 1], 3, dnSlopeHint, i * 7 + 3);
                AppendVariegatedGraniteTierCourses(b, dB2Out[i], dB2Out[i + 1], dT3Bot[i], dT3Bot[i + 1], 3, dnSlopeHint, i * 7 + 5);
                AppendVariegatedGraniteTierCourses(b, dB3Out[i], dB3Out[i + 1], dToe[i],   dToe[i + 1],   4, dnSlopeHint, i * 7 + 9);

                // 4. 3 Horizontal Inspection Berms + Crisp Cream-White Concrete U-Channel Drainage Curb Gutters!
                AppendBermAndWhiteDrainageGutter(b, dT1Bot[i], dT1Bot[i + 1], dB1Out[i], dB1Out[i + 1], dn, includeCrossDrain: (i % 6 == 0));
                AppendBermAndWhiteDrainageGutter(b, dT2Bot[i], dT2Bot[i + 1], dB2Out[i], dB2Out[i + 1], dn, includeCrossDrain: (i % 6 == 2));
                AppendBermAndWhiteDrainageGutter(b, dT3Bot[i], dT3Bot[i + 1], dB3Out[i], dB3Out[i + 1], dn, includeCrossDrain: (i % 6 == 4));

                // 5. Hundreds (~680+) of Shadow-Casting 3D Beveled Quarry-Boulder Relief Clusters Across All 4 Rockfill Tiers!
                bool nearStair = IsNearAnyStation(i, stairStations, 1);
                bool inTier2Plaque = (plaqueStart >= 0 && i >= plaqueStart - 1 && i <= plaqueEnd + 1);

                if (!nearStair)
                {
                    ScatterTierQuarryBoulders(b, dCrest[i], dCrest[i + 1], dT1Bot[i], dT1Bot[i + 1], dnSlopeHint, count: 4, seedBase: i * 31 + 11);
                    if (!inTier2Plaque)
                    {
                        ScatterTierQuarryBoulders(b, dB1Out[i], dB1Out[i + 1], dT2Bot[i], dT2Bot[i + 1], dnSlopeHint, count: 4, seedBase: i * 31 + 17);
                    }
                    ScatterTierQuarryBoulders(b, dB2Out[i], dB2Out[i + 1], dT3Bot[i], dT3Bot[i + 1], dnSlopeHint, count: 4, seedBase: i * 31 + 23);
                    ScatterTierQuarryBoulders(b, dB3Out[i], dB3Out[i + 1], dToe[i],   dToe[i + 1],   dnSlopeHint, count: 4, seedBase: i * 31 + 29, maxDownT: 0.58f);
                }

                // Downstream Toe Collector Road Gooseneck Streetlamps (matching ref_01.jpg!)
                if (i >= 4 && i % 4 == 2 && sampler != null)
                {
                    Vector3 toeProbe = new Vector3(dB3Out[i].x, 0f, dB3Out[i].z) + dn * 22.0f;
                    float ty = sampler.SampleTerrainHeight(toeProbe.x, toeProbe.z);
                    if (ty > 43.2f && ty < 76.0f)
                    {
                        AppendCurvedStreetlamp(b, new Vector3(toeProbe.x, ty + 0.15f, toeProbe.z), dn, 7.6f, 1.85f);
                    }
                }
            }

            // Solid end caps
            b.AddQuad(uToe[0], dToe[0], dCrest[0], uCrest[0], ColConcreteWeathered, -tangents[0]);
            b.AddQuad(dToe[n - 1], uToe[n - 1], uCrest[n - 1], dCrest[n - 1], ColConcreteWeathered, tangents[n - 1]);

            // 6. Stone-Lined V-Groin Abutment Drains at NW Concrete-to-Rockfill Groin (idx 1) & SE Mountain Abutment Groin (idx n - 2)!
            AppendStoneLinedVGroinDrain(b, dCrest[1], dT1Bot[1], dB1Out[1], dT2Bot[1], dB2Out[1], dT3Bot[1], dB3Out[1], dnRights[1], tangents[1]);
            AppendStoneLinedVGroinDrain(b, dCrest[n - 2], dT1Bot[n - 2], dB1Out[n - 2], dT2Bot[n - 2], dB2Out[n - 2], dT3Bot[n - 2], dB3Out[n - 2], dnRights[n - 2], -tangents[n - 2]);

            // 7. 4 Stepped Concrete Maintenance Stairways with Berm Rest Landings & Twin Galvanized Pipe Handrails!
            for (int s = 0; s < stairStations.Length; s++)
            {
                int idx = stairStations[s];
                AppendMasterEmbankmentStairwayWithLandings(
                    b,
                    dCrest[idx],
                    dT1Bot[idx],
                    dB1Out[idx],
                    dT2Bot[idx],
                    dB2Out[idx],
                    dT3Bot[idx],
                    dB3Out[idx],
                    dnRights[idx],
                    tangents[idx]);
            }

            // 8. 2 Crest Security Guard Kiosks (NW Dogleg Knee seen in ref_04.jpg + SE Belvedere Approach!)
            foreach (int kIdx in new[] { 2, Mathf.Max(4, n - 4) })
            {
                AppendCrestSecurityGuardKiosk(b, run[kIdx], tangents[kIdx], dnRights[kIdx]);
            }

            // 9. Bold Crimson-and-Ivory Framed 'THỦY ĐIỆN TUYÊN QUANG' 3D Beveled Slope Emblem + Twin Gold-Star EVN Medallions!
            if (plaqueStart >= 0 && plaqueEnd > plaqueStart + 3)
            {
                AppendMasterSlopeEmblemPlaque(
                    b,
                    dB1Out[plaqueStart],
                    dT2Bot[plaqueStart],
                    dB1Out[plaqueEnd],
                    dT2Bot[plaqueEnd],
                    dnRights[(plaqueStart + plaqueEnd) / 2]);
            }
        }

        private static void AppendCrestRoadSegmentDetails(
            GhibliMeshBuilder b,
            Vector3 a,
            Vector3 c,
            Vector3 dn,
            float crestHalfW,
            bool includeLamp)
        {
            Vector3 segVec = c - a;
            float len = segVec.magnitude;
            if (len < 0.4f) return;

            Quaternion rot = Quaternion.LookRotation(segVec / len, Vector3.up);
            Vector3 mid = (a + c) * 0.5f;

            // Aggregate road shoulders + crisp cream center dashes + solid cream edge lines (ref_04.jpg!)
            b.AddBox(mid - dn * (crestHalfW - 0.95f) + Vector3.up * 0.025f, new Vector3(0.95f, 0.04f, len), ColAsphaltShoulder, rot);
            b.AddBox(mid + dn * (crestHalfW - 1.75f) + Vector3.up * 0.025f, new Vector3(0.75f, 0.04f, len), ColAsphaltShoulder, rot);

            b.AddBox(mid - dn * 0.35f + Vector3.up * 0.055f, new Vector3(0.28f, 0.055f, len * 0.54f), ColCreamMarking, rot);
            b.AddBox(mid - dn * (crestHalfW - 1.38f) + Vector3.up * 0.05f, new Vector3(0.18f, 0.05f, len), ColCreamMarking, rot);
            b.AddBox(mid + dn * (crestHalfW - 1.98f) + Vector3.up * 0.05f, new Vector3(0.18f, 0.05f, len), ColCreamMarking, rot);

            // Upstream (-dn) 1.25m solid concrete wave-deflector parapet wall + curved bullnose coping cap (ref_04.jpg right side!)
            b.AddBox(mid - dn * (crestHalfW - 0.32f) + Vector3.up * 0.625f, new Vector3(0.64f, 1.25f, len + 0.16f), ColConcreteSunlit, rot);
            b.AddBox(mid - dn * (crestHalfW - 0.24f) + Vector3.up * 1.31f, new Vector3(0.86f, 0.18f, len + 0.16f), ColConcreteIvory, rot);
            b.AddBox(a - dn * (crestHalfW - 0.32f) + Vector3.up * 0.64f, new Vector3(0.72f, 1.28f, 0.16f), ColConcreteFormBand, rot);

            // Downstream (+dn) raised pedestrian sidewalk + double-tier galvanized W-beam highway guardrails on steel I-posts (ref_04.jpg left side!)
            b.AddBox(mid + dn * (crestHalfW - 0.82f) + Vector3.up * 0.14f, new Vector3(1.62f, 0.28f, len + 0.16f), ColConcreteMid, rot);
            b.AddBox(mid + dn * (crestHalfW - 0.14f) + Vector3.up * 0.56f, new Vector3(0.14f, 0.22f, len + 0.16f), ColSteelGalv, rot);
            b.AddBox(mid + dn * (crestHalfW - 0.14f) + Vector3.up * 0.90f, new Vector3(0.14f, 0.22f, len + 0.16f), ColSteelGalv, rot);

            int posts = Mathf.Max(1, Mathf.RoundToInt(len / 3.8f));
            for (int p = 0; p < posts; p++)
            {
                Vector3 pPos = Vector3.Lerp(a, c, p / (float)posts) + dn * (crestHalfW - 0.08f) + Vector3.up * 0.54f;
                b.AddBox(pPos, new Vector3(0.15f, 1.06f, 0.15f), ColSteelDark, rot);
            }

            if (includeLamp)
            {
                AppendCurvedStreetlamp(b, a + dn * (crestHalfW - 0.52f) + Vector3.up * 0.26f, -dn, 7.6f, 1.78f);
            }
        }

        private static void AppendVariegatedGraniteTierCourses(
            GhibliMeshBuilder b,
            Vector3 top0,
            Vector3 top1,
            Vector3 bot0,
            Vector3 bot1,
            int courses,
            Vector3 normalHint,
            int seed)
        {
            Color32[] palette =
            {
                ColGraniteSilverLight,
                ColGraniteMid,
                ColGraniteWarmLight,
                ColGraniteWarmMid,
                ColGraniteSlateDark,
                ColGraniteBright
            };

            for (int c = 0; c < courses; c++)
            {
                float t0 = c / (float)courses;
                float t1 = (c + 1) / (float)courses;

                Vector3 a0 = Vector3.Lerp(top0, bot0, t0);
                Vector3 a1 = Vector3.Lerp(top1, bot1, t0);
                Vector3 b0 = Vector3.Lerp(top0, bot0, t1);
                Vector3 b1 = Vector3.Lerp(top1, bot1, t1);

                int idxA = ((seed + c * 5) & 0x7fffffff) % palette.Length;
                int idxB = ((seed + c * 5 + 2) & 0x7fffffff) % palette.Length;
                Color32 colTop = c == 0 ? ColGraniteSilverLight : palette[idxA];
                Color32 colBot = c == courses - 1 ? ColGraniteSlateDark : palette[idxB];

                b.AddRibbonQuad(
                    b0, b1, a1, a0,
                    colBot, colBot, colTop, colTop,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    normalHint);
            }
        }

        private static void AppendBermAndWhiteDrainageGutter(
            GhibliMeshBuilder b,
            Vector3 in0,
            Vector3 in1,
            Vector3 out0,
            Vector3 out1,
            Vector3 dn,
            bool includeCrossDrain)
        {
            // Flat gravel/concrete inspection berm walkway
            b.AddQuad(in0, out0, out1, in1, ColBermWalkway, Vector3.up);

            Vector3 seg = out1 - out0;
            float len = seg.magnitude;
            if (len < 0.3f) return;

            Quaternion rot = Quaternion.LookRotation(seg / len, Vector3.up);
            Vector3 inMid = (in0 + in1) * 0.5f;
            Vector3 outMid = (out0 + out1) * 0.5f;

            // Inner V-toe concrete drainage gutter trough + crisp cream-white concrete inner & outer curb walls (ref_01.jpg!)
            b.AddBox(inMid + dn * 0.62f + Vector3.up * 0.08f, new Vector3(0.78f, 0.14f, len + 0.12f), ColGutterTrough, rot);
            b.AddBox(inMid + dn * 0.18f + Vector3.up * 0.20f, new Vector3(0.28f, 0.36f, len + 0.12f), ColGutterInner, rot);
            b.AddBox(inMid + dn * 1.08f + Vector3.up * 0.22f, new Vector3(0.32f, 0.40f, len + 0.12f), ColGutterWhite, rot);

            // Bold outer berm white-cream concrete parapet curb gutter (creates crisp horizontal white lines across CFRD face!)
            b.AddBox(outMid - dn * 0.34f + Vector3.up * 0.30f, new Vector3(0.68f, 0.58f, len + 0.16f), ColGutterWhite, rot);
            b.AddBox(outMid - dn * 0.85f + Vector3.up * 0.12f, new Vector3(0.45f, 0.20f, len + 0.12f), ColMossCrevice, rot);

            if (includeCrossDrain)
            {
                Quaternion crossRot = Quaternion.LookRotation(dn, Vector3.up);
                b.AddBox((in0 + out0) * 0.5f + Vector3.up * 0.16f, new Vector3(0.75f, 0.28f, Vector3.Distance(in0, out0)), ColGutterWhite, crossRot);
            }
        }

        private static void ScatterTierQuarryBoulders(
            GhibliMeshBuilder b,
            Vector3 top0,
            Vector3 top1,
            Vector3 bot0,
            Vector3 bot1,
            Vector3 slopeNormal,
            int count,
            int seedBase,
            float maxDownT = 0.90f)
        {
            Vector3 nOut = slopeNormal.normalized;
            for (int k = 0; k < count; k++)
            {
                float h1 = Hash01(seedBase + k * 19 + 3);
                float h2 = Hash01(seedBase + k * 37 + 7);
                float h3 = Hash01(seedBase + k * 53 + 13);

                float uAlong = Mathf.Lerp(0.08f, 0.92f, (k + 0.18f + h1 * 0.64f) / count);
                float vDown  = Mathf.Lerp(0.12f, maxDownT, h2);

                Vector3 topPt = Vector3.Lerp(top0, top1, uAlong);
                Vector3 botPt = Vector3.Lerp(bot0, bot1, uAlong);
                Vector3 center = Vector3.Lerp(topPt, botPt, vDown);

                // Primary angular cleaved granite boulder + companion cluster stone -> real shadow-casting 3D stone texture!
                float radW = Mathf.Lerp(1.05f, 2.15f, h3);
                float radH = Mathf.Lerp(0.85f, 1.65f, h1);
                float proud = Mathf.Lerp(0.32f, 0.68f, h2);
                AppendBeveledQuarryBoulder(b, center, nOut, radW, radH, proud, h3 * 360f, (k + seedBase) % 3 == 0);

                if (h1 > 0.35f)
                {
                    Vector3 tang = (top1 - top0).normalized;
                    Vector3 subPos = center + tang * ((h2 - 0.5f) * 2.4f) + (botPt - topPt).normalized * ((h3 - 0.5f) * 1.5f);
                    AppendBeveledQuarryBoulder(b, subPos, nOut, radW * 0.68f, radH * 0.66f, proud * 0.76f, h1 * 360f + 48f, false);
                }
            }
        }

        /// <summary>
        /// Low-poly (10-tri) 5-sided angular cleaved quarry-granite polyhedron seated cleanly into a sloped surface.
        /// Casts crisp directional shadows and exhibits 3-tone sunlit/mid/crevice gouache facet contrast!
        /// </summary>
        private static void AppendBeveledQuarryBoulder(
            GhibliMeshBuilder b,
            Vector3 surfacePos,
            Vector3 surfaceNormal,
            float halfWidth,
            float halfLength,
            float proudHeight,
            float spinDeg,
            bool warmTint)
        {
            Quaternion basis = Quaternion.LookRotation(surfaceNormal, Vector3.up) * Quaternion.Euler(0f, 0f, spinDeg);
            Vector3 right = basis * Vector3.right;
            Vector3 upAlong = basis * Vector3.up;
            Vector3 outN = surfaceNormal;

            // 5-vertex base pentagon embedded -0.18m inside slope + 5-vertex beveled crown table +proudHeight proud!
            const int sides = 5;
            Vector3[] basePts = new Vector3[sides];
            Vector3[] topPts  = new Vector3[sides];

            for (int i = 0; i < sides; i++)
            {
                float ang = (Mathf.PI * 2f * i / sides) + (i % 2 == 0 ? 0.14f : -0.11f);
                float ca = Mathf.Cos(ang);
                float sa = Mathf.Sin(ang);
                float asym = i == 1 ? 1.14f : (i == 3 ? 0.86f : 1.0f);

                basePts[i] = surfacePos + right * (ca * halfWidth * asym) + upAlong * (sa * halfLength * asym) - outN * 0.18f;
                topPts[i]  = surfacePos + right * (ca * halfWidth * 0.56f * asym) + upAlong * (sa * halfLength * 0.54f * asym + 0.08f) + outN * proudHeight;
            }

            Color32 topCol = warmTint ? ColGraniteWarmLight : ColGraniteBright;
            Color32 midCol = warmTint ? ColGraniteWarmMid : ColGraniteSilverLight;
            Color32 botCol = ColGraniteCrevice;

            for (int i = 0; i < sides; i++)
            {
                int next = (i + 1) % sides;
                Vector3 edgeOut = ((basePts[i] + basePts[next]) * 0.5f - surfacePos).normalized + outN * 0.45f;
                Color32 sideCol = edgeOut.y > 0.15f ? topCol : (edgeOut.y > -0.15f ? midCol : botCol);
                b.AddQuad(basePts[i], basePts[next], topPts[next], topPts[i], sideCol, edgeOut);
            }

            // Crown table (3 tris)
            b.AddTri(topPts[0], topPts[1], topPts[2], topCol, outN);
            b.AddTri(topPts[0], topPts[2], topPts[3], topCol, outN);
            b.AddTri(topPts[0], topPts[3], topPts[4], midCol, outN);
        }

        private static void AppendStoneLinedVGroinDrain(
            GhibliMeshBuilder b,
            Vector3 dCrest,
            Vector3 dT1Bot,
            Vector3 dB1Out,
            Vector3 dT2Bot,
            Vector3 dB2Out,
            Vector3 dT3Bot,
            Vector3 dB3Out,
            Vector3 dnRight,
            Vector3 inwardTangent)
        {
            Vector3[] pts = { dCrest, dT1Bot, dB1Out, dT2Bot, dB2Out, dT3Bot, dB3Out };
            for (int s = 0; s < pts.Length - 1; s++)
            {
                Vector3 a = pts[s] + Vector3.up * 0.18f;
                Vector3 c = pts[s + 1] + Vector3.up * 0.18f;
                Vector3 seg = c - a;
                float len = seg.magnitude;
                if (len < 0.4f) continue;

                Quaternion rot = Quaternion.LookRotation(seg / len, Vector3.up);
                Vector3 mid = (a + c) * 0.5f;

                // Stone-lined V-trough bed + crisp white concrete side curbs + stepped energy-dissipation check sills
                b.AddBox(mid, new Vector3(1.65f, 0.22f, len + 0.2f), ColGutterTrough, rot);
                b.AddBox(mid - inwardTangent * 0.95f + Vector3.up * 0.24f, new Vector3(0.42f, 0.52f, len + 0.2f), ColGutterWhite, rot);
                b.AddBox(mid + inwardTangent * 0.95f + Vector3.up * 0.24f, new Vector3(0.42f, 0.52f, len + 0.2f), ColGutterWhite, rot);

                if (s % 2 == 0)
                {
                    int baffles = 4;
                    for (int bf = 1; bf < baffles; bf++)
                    {
                        Vector3 bfPos = Vector3.Lerp(a, c, bf / (float)baffles) + Vector3.up * 0.16f;
                        b.AddBox(bfPos, new Vector3(1.55f, 0.26f, 0.34f), ColConcreteIvory, Quaternion.LookRotation(dnRight, Vector3.up));
                    }
                }
            }
        }

        private static void AppendMasterEmbankmentStairwayWithLandings(
            GhibliMeshBuilder b,
            Vector3 dCrest,
            Vector3 dT1Bot,
            Vector3 dB1Out,
            Vector3 dT2Bot,
            Vector3 dB2Out,
            Vector3 dT3Bot,
            Vector3 dB3Out,
            Vector3 dnRight,
            Vector3 tangent)
        {
            Quaternion flatRot = Quaternion.LookRotation(dnRight, Vector3.up);
            (Vector3 top, Vector3 bot)[] flights =
            {
                (dCrest, dT1Bot),
                (dB1Out, dT2Bot),
                (dB2Out, dT3Bot)
            };

            for (int f = 0; f < flights.Length; f++)
            {
                Vector3 top = flights[f].top;
                Vector3 bot = flights[f].bot;
                Vector3 span = bot - top;
                float len = span.magnitude;
                if (len < 1f) continue;

                Quaternion slopeRot = Quaternion.LookRotation(span / len, Vector3.up);
                Vector3 mid = (top + bot) * 0.5f;

                // Stepped concrete steps
                const int steps = 14;
                for (int s = 0; s < steps; s++)
                {
                    Vector3 stPos = Vector3.Lerp(top, bot, (s + 0.5f) / steps) + Vector3.up * 0.26f;
                    b.AddBox(stPos, new Vector3(2.45f, 0.44f, 1.55f), ColGutterWhite, flatRot);
                }

                // Concrete side stringer curbs + twin galvanized pipe handrails (top rail + mid rail + stanchions)
                foreach (float side in new[] { -1.34f, 1.34f })
                {
                    Vector3 sOff = tangent * side;
                    b.AddBox(mid + sOff + Vector3.up * 0.42f, new Vector3(0.28f, 0.62f, len + 0.2f), ColConcreteIvory, slopeRot);
                    b.AddBox(mid + sOff + Vector3.up * 1.28f, new Vector3(0.085f, 0.085f, len + 0.2f), ColSteelGalv, slopeRot);
                    b.AddBox(mid + sOff + Vector3.up * 0.88f, new Vector3(0.065f, 0.065f, len + 0.2f), ColSteelGalv, slopeRot);

                    for (int p = 0; p <= 4; p++)
                    {
                        Vector3 pPos = Vector3.Lerp(top, bot, p / 4.0f) + sOff + Vector3.up * 0.86f;
                        b.AddBox(pPos, new Vector3(0.08f, 0.92f, 0.08f), ColSteelDark, flatRot);
                    }
                }
            }

            // 3 Flat Concrete Berm Rest Landings with Wrap-Around Galvanized Pipe Handrails!
            (Vector3 inPt, Vector3 outPt)[] landings =
            {
                (dT1Bot, dB1Out),
                (dT2Bot, dB2Out),
                (dT3Bot, dB3Out)
            };
            for (int l = 0; l < landings.Length; l++)
            {
                Vector3 inP = landings[l].inPt;
                Vector3 outP = landings[l].outPt;
                Vector3 lMid = (inP + outP) * 0.5f + Vector3.up * 0.22f;
                float lDepth = Vector3.Distance(inP, outP);

                b.AddBox(lMid, new Vector3(3.25f, 0.36f, lDepth + 0.25f), ColGutterWhite, flatRot);
                foreach (float side in new[] { -1.52f, 1.52f })
                {
                    b.AddBox(lMid + tangent * side + Vector3.up * 0.98f, new Vector3(0.08f, 0.08f, lDepth), ColSteelGalv, flatRot);
                    b.AddBox(lMid + tangent * side + Vector3.up * 0.56f, new Vector3(0.06f, 0.06f, lDepth), ColSteelGalv, flatRot);
                    b.AddBox(inP + tangent * side + Vector3.up * 0.72f, new Vector3(0.08f, 1.02f, 0.08f), ColSteelDark, flatRot);
                    b.AddBox(outP + tangent * side + Vector3.up * 0.72f, new Vector3(0.08f, 1.02f, 0.08f), ColSteelDark, flatRot);
                }
            }
        }

        private static void AppendCrestSecurityGuardKiosk(
            GhibliMeshBuilder b,
            Vector3 crestPt,
            Vector3 tangent,
            Vector3 dnRight)
        {
            Quaternion rot = Quaternion.LookRotation(tangent, Vector3.up);
            Vector3 kioskPos = crestPt + dnRight * 7.65f;

            // Battered masonry cantilever bastion under kiosk + cream guardhouse + terracotta hipped roof + security boom gate
            b.AddFrustumBox(kioskPos - Vector3.up * 5.2f, new Vector2(5.2f, 5.2f), new Vector2(4.3f, 4.3f), 5.35f, ColGraniteSlateDark, ColConcreteSunlit, rot);
            b.AddBox(kioskPos + Vector3.up * 1.52f, new Vector3(3.6f, 2.85f, 3.6f), ColConcreteIvory, rot);
            b.AddBox(kioskPos - dnRight * 1.82f + Vector3.up * 1.62f, new Vector3(0.14f, 1.18f, 2.05f), ColAmberWindow, rot);
            b.AddBox(kioskPos + tangent * 1.82f + Vector3.up * 1.62f, new Vector3(1.85f, 1.12f, 0.14f), ColAmberWindow, rot);
            b.AddHippedRoof(kioskPos + Vector3.up * 2.96f, 4.65f, 1.18f, 4.65f, 0.36f, ColTerracotta, ColDarkTimber, rot);

            // Red-and-white security check post pedestal beside carriageway
            Vector3 postPos = crestPt + dnRight * 4.35f + Vector3.up * 0.55f;
            b.AddBox(postPos, new Vector3(0.42f, 1.10f, 0.42f), ColGantryYellow, rot);
            b.AddBox(postPos + Vector3.up * 0.65f, new Vector3(0.24f, 0.24f, 0.24f), ColLanternBulb, rot);
        }

        private static void AppendMasterSlopeEmblemPlaque(
            GhibliMeshBuilder b,
            Vector3 topNW,
            Vector3 botNW,
            Vector3 topSE,
            Vector3 botSE,
            Vector3 dnRight)
        {
            Vector3 horiz = (topSE - topNW).normalized;
            Vector3 downSlope = (botNW - topNW).normalized;
            Vector3 upSlope = -downSlope;
            Vector3 nOut = Vector3.Cross(horiz, upSlope).normalized;
            if (Vector3.Dot(nOut, dnRight + Vector3.up * 0.5f) < 0f)
            {
                nOut = -nOut;
            }

            Vector3 lift = nOut * 0.38f;
            Vector3 pTL = Vector3.Lerp(topNW, botNW, 0.10f) + lift;
            Vector3 pBL = Vector3.Lerp(topNW, botNW, 0.90f) + lift;
            Vector3 pTR = Vector3.Lerp(topSE, botSE, 0.10f) + lift;
            Vector3 pBR = Vector3.Lerp(topSE, botSE, 0.90f) + lift;

            float plaqueW = Vector3.Distance(pTL, pTR);
            float plaqueH = Vector3.Distance(pTL, pBL);
            Vector3 plaqueCenter = (pTL + pTR + pBL + pBR) * 0.25f;
            Quaternion faceRot = Quaternion.LookRotation(downSlope, nOut);

            // 1. Proud Beveled Crimson-and-Ivory Framed Plaque Background Slab (high-contrast EVN crimson panel!)
            b.AddBox(plaqueCenter - nOut * 0.14f, new Vector3(plaqueW + 1.6f, 0.42f, plaqueH + 1.4f), ColConcreteWeathered, faceRot);
            b.AddBox(plaqueCenter + nOut * 0.08f, new Vector3(plaqueW, 0.28f, plaqueH), ColEvnCrimsonDark, faceRot);
            b.AddBox(plaqueCenter + nOut * 0.18f, new Vector3(plaqueW - 1.6f, 0.22f, plaqueH - 1.5f), ColEvnCrimson, faceRot);

            // Crisp Outer Ivory-White Frame Curb + Inner Gold Fillet Trim
            b.AddBox((pTL + pTR) * 0.5f + nOut * 0.30f, new Vector3(plaqueW + 0.6f, 0.42f, 0.78f), ColGlyphIvory, faceRot);
            b.AddBox((pBL + pBR) * 0.5f + nOut * 0.30f, new Vector3(plaqueW + 0.6f, 0.42f, 0.78f), ColGlyphIvory, faceRot);
            b.AddBox((pTL + pBL) * 0.5f + nOut * 0.30f, new Vector3(0.86f, 0.42f, plaqueH + 0.6f), ColGlyphIvory, faceRot);
            b.AddBox((pTR + pBR) * 0.5f + nOut * 0.30f, new Vector3(0.86f, 0.42f, plaqueH + 0.6f), ColGlyphIvory, faceRot);

            b.AddBox((pTL + pTR) * 0.5f - downSlope * 0.68f + nOut * 0.28f, new Vector3(plaqueW - 1.2f, 0.28f, 0.28f), ColEvnGold, faceRot);
            b.AddBox((pBL + pBR) * 0.5f + downSlope * 0.68f + nOut * 0.28f, new Vector3(plaqueW - 1.2f, 0.28f, 0.28f), ColEvnGold, faceRot);

            // 2. Twin 3D Sculpted Gold-Star EVN Medallions at Plaque Ends (true 5-pointed 3D beveled star!)
            Quaternion discRot = Quaternion.LookRotation(upSlope, nOut);
            foreach (float uEnd in new[] { 0.068f, 0.932f })
            {
                Vector3 mCenter = Vector3.Lerp((pTL + pBL) * 0.5f, (pTR + pBR) * 0.5f, uEnd) + nOut * 0.26f;
                b.AddCylinderY(mCenter, 0.26f, 4.15f, 3.95f, 16, ColEvnGold, discRot);
                b.AddCylinderY(mCenter + nOut * 0.14f, 0.22f, 3.55f, 3.45f, 16, ColEvnCrimson, discRot);
                AppendBeveledFivePointStar(b, mCenter + nOut * 0.38f, horiz, upSlope, nOut, outerR: 2.65f, innerR: 1.06f, apexH: 0.46f);
            }

            // 3. Bold 3D Beveled Vietnamese Block Lettering: 'THỦY ĐIỆN TUYÊN QUANG'
            //    Every glyph has a dark 3D shadow bevel plinth + crisp ivory relief face, and 'Đ' has a bold unbroken crossbar!
            const string inscription = "THỦY ĐIỆN TUYÊN QUANG";
            float usableW = plaqueW * 0.74f;
            float totalUnits = 0f;
            for (int i = 0; i < inscription.Length; i++)
            {
                totalUnits += inscription[i] == ' ' ? 0.64f : 1.0f;
                if (i + 1 < inscription.Length && inscription[i] != ' ' && inscription[i + 1] != ' ')
                {
                    totalUnits += 0.25f;
                }
            }

            float cw = usableW / Mathf.Max(1f, totalUnits);
            float chH = plaqueH * 0.56f;
            float strokeW = Mathf.Max(0.62f, cw * 0.21f);
            float cursorX = -usableW * 0.5f;

            for (int idx = 0; idx < inscription.Length; idx++)
            {
                char ch = inscription[idx];
                if (ch == ' ')
                {
                    cursorX += 0.64f * cw;
                    continue;
                }

                Vector3 charBase = plaqueCenter + horiz * cursorX - upSlope * (chH * 0.44f);
                float[] segs = GetMasterVietnameseGlyphStrokes(ch);
                for (int s = 0; s + 4 < segs.Length; s += 5)
                {
                    Vector3 a = charBase + horiz * (segs[s] * cw) + upSlope * (segs[s + 1] * chH);
                    Vector3 c = charBase + horiz * (segs[s + 2] * cw) + upSlope * (segs[s + 3] * chH);
                    float proudBoost = segs[s + 4]; // > 0 lifts crossbars cleanly proud of vertical stems (zero z-fighting!)

                    Vector3 delta = c - a;
                    float len = delta.magnitude;
                    if (len < 0.02f) continue;

                    Quaternion sRot = Quaternion.LookRotation(delta / len, nOut);
                    Vector3 mid = (a + c) * 0.5f;

                    // Dark 3D beveled shadow base + luminous ivory-white raised face
                    b.AddBox(
                        mid + horiz * 0.10f - upSlope * 0.10f + nOut * (0.28f + proudBoost),
                        new Vector3(strokeW + 0.18f, 0.28f, len + strokeW * 0.46f + 0.18f),
                        ColGlyphShadowBevel,
                        sRot);
                    b.AddBox(
                        mid + nOut * (0.44f + proudBoost),
                        new Vector3(strokeW, 0.32f, len + strokeW * 0.42f),
                        ColGlyphIvory,
                        sRot);
                }

                cursorX += cw;
                if (idx + 1 < inscription.Length && inscription[idx + 1] != ' ')
                {
                    cursorX += 0.25f * cw;
                }
            }
        }

        private static void AppendBeveledFivePointStar(
            GhibliMeshBuilder b,
            Vector3 center,
            Vector3 right,
            Vector3 up,
            Vector3 outN,
            float outerR,
            float innerR,
            float apexH)
        {
            Vector3 apex = center + outN * apexH;
            const int pts = 10;
            Vector3[] ring = new Vector3[pts];
            for (int i = 0; i < pts; i++)
            {
                float r = (i % 2 == 0) ? outerR : innerR;
                float ang = Mathf.PI * 0.5f + i * Mathf.PI / 5.0f;
                ring[i] = center + right * (Mathf.Cos(ang) * r) + up * (Mathf.Sin(ang) * r);
            }
            for (int i = 0; i < pts; i++)
            {
                int next = (i + 1) % pts;
                Color32 col = (i % 2 == 0) ? ColEvnGold : ColEvnGoldShade;
                b.AddTri(apex, ring[next], ring[i], col, outN);
            }
        }

        /// <summary>
        /// Each stroke is 5 floats: (u0, v0, u1, v1, proudBoostM).
        /// Notice 'Đ' has an extra-bold, unbroken horizontal crossbar (-0.06 -> 0.68 at v = 0.45) lifted +0.05m proud!
        /// </summary>
        private static float[] GetMasterVietnameseGlyphStrokes(char ch)
        {
            switch (ch)
            {
                case 'T':
                    return new[]
                    {
                        0.02f, 0.84f, 0.98f, 0.84f, 0.03f,
                        0.50f, 0.00f, 0.50f, 0.84f, 0.00f
                    };
                case 'H':
                    return new[]
                    {
                        0.12f, 0.00f, 0.12f, 0.84f, 0.00f,
                        0.88f, 0.00f, 0.88f, 0.84f, 0.00f,
                        0.12f, 0.44f, 0.88f, 0.44f, 0.03f
                    };
                case 'U':
                    return new[]
                    {
                        0.14f, 0.18f, 0.14f, 0.84f, 0.00f,
                        0.14f, 0.18f, 0.34f, 0.02f, 0.01f,
                        0.34f, 0.02f, 0.66f, 0.02f, 0.02f,
                        0.66f, 0.02f, 0.86f, 0.18f, 0.01f,
                        0.86f, 0.18f, 0.86f, 0.84f, 0.00f
                    };
                case 'Ủ':
                    return new[]
                    {
                        0.14f, 0.16f, 0.14f, 0.74f, 0.00f,
                        0.14f, 0.16f, 0.34f, 0.02f, 0.01f,
                        0.34f, 0.02f, 0.66f, 0.02f, 0.02f,
                        0.66f, 0.02f, 0.86f, 0.16f, 0.01f,
                        0.86f, 0.16f, 0.86f, 0.74f, 0.00f,
                        0.38f, 1.06f, 0.68f, 1.06f, 0.04f,
                        0.68f, 1.06f, 0.68f, 0.92f, 0.04f,
                        0.68f, 0.92f, 0.48f, 0.85f, 0.04f
                    };
                case 'Y':
                    return new[]
                    {
                        0.08f, 0.84f, 0.50f, 0.42f, 0.01f,
                        0.92f, 0.84f, 0.50f, 0.42f, 0.02f,
                        0.50f, 0.00f, 0.50f, 0.44f, 0.00f
                    };
                case 'Đ':
                    return new[]
                    {
                        0.24f, 0.02f, 0.24f, 0.84f, 0.00f,
                        0.24f, 0.84f, 0.70f, 0.84f, 0.02f,
                        0.70f, 0.84f, 0.92f, 0.64f, 0.01f,
                        0.92f, 0.64f, 0.92f, 0.22f, 0.00f,
                        0.92f, 0.22f, 0.70f, 0.02f, 0.01f,
                        0.70f, 0.02f, 0.24f, 0.02f, 0.02f,
                        // Bold, unbroken Vietnamese Đ horizontal crossbar extending proudly across left & right of stem!
                        -0.04f, 0.45f, 0.68f, 0.45f, 0.06f
                    };
                case 'I':
                    return new[]
                    {
                        0.50f, 0.02f, 0.50f, 0.84f, 0.00f,
                        0.22f, 0.84f, 0.78f, 0.84f, 0.03f,
                        0.22f, 0.02f, 0.78f, 0.02f, 0.03f
                    };
                case 'Ê':
                    return new[]
                    {
                        0.16f, 0.02f, 0.16f, 0.74f, 0.00f,
                        0.16f, 0.74f, 0.86f, 0.74f, 0.02f,
                        0.16f, 0.39f, 0.78f, 0.39f, 0.03f,
                        0.16f, 0.02f, 0.86f, 0.02f, 0.02f,
                        0.24f, 0.86f, 0.52f, 1.05f, 0.04f,
                        0.52f, 1.05f, 0.80f, 0.86f, 0.04f
                    };
                case 'Ệ':
                    return new[]
                    {
                        0.16f, 0.14f, 0.16f, 0.78f, 0.00f,
                        0.16f, 0.78f, 0.86f, 0.78f, 0.02f,
                        0.16f, 0.46f, 0.78f, 0.46f, 0.03f,
                        0.16f, 0.14f, 0.86f, 0.14f, 0.02f,
                        0.24f, 0.88f, 0.52f, 1.06f, 0.04f,
                        0.52f, 1.06f, 0.80f, 0.88f, 0.04f,
                        0.40f, -0.06f, 0.62f, -0.06f, 0.04f
                    };
                case 'N':
                    return new[]
                    {
                        0.12f, 0.00f, 0.12f, 0.84f, 0.00f,
                        0.12f, 0.84f, 0.88f, 0.00f, 0.03f,
                        0.88f, 0.00f, 0.88f, 0.84f, 0.00f
                    };
                case 'Q':
                    return new[]
                    {
                        0.14f, 0.20f, 0.14f, 0.66f, 0.00f,
                        0.14f, 0.66f, 0.32f, 0.84f, 0.01f,
                        0.32f, 0.84f, 0.68f, 0.84f, 0.02f,
                        0.68f, 0.84f, 0.86f, 0.66f, 0.01f,
                        0.86f, 0.66f, 0.86f, 0.20f, 0.00f,
                        0.86f, 0.20f, 0.68f, 0.02f, 0.01f,
                        0.68f, 0.02f, 0.32f, 0.02f, 0.02f,
                        0.32f, 0.02f, 0.14f, 0.20f, 0.01f,
                        0.54f, 0.26f, 0.96f, -0.06f, 0.05f
                    };
                case 'A':
                    return new[]
                    {
                        0.08f, 0.00f, 0.50f, 0.84f, 0.00f,
                        0.50f, 0.84f, 0.92f, 0.00f, 0.01f,
                        0.22f, 0.30f, 0.78f, 0.30f, 0.04f
                    };
                case 'G':
                    return new[]
                    {
                        0.84f, 0.68f, 0.68f, 0.84f, 0.01f,
                        0.68f, 0.84f, 0.32f, 0.84f, 0.02f,
                        0.32f, 0.84f, 0.14f, 0.64f, 0.01f,
                        0.14f, 0.64f, 0.14f, 0.20f, 0.00f,
                        0.14f, 0.20f, 0.32f, 0.02f, 0.01f,
                        0.32f, 0.02f, 0.72f, 0.02f, 0.02f,
                        0.72f, 0.02f, 0.86f, 0.18f, 0.01f,
                        0.86f, 0.18f, 0.86f, 0.42f, 0.00f,
                        0.52f, 0.42f, 0.88f, 0.42f, 0.04f
                    };
                default:
                    return new[] { 0.20f, 0.02f, 0.80f, 0.82f, 0.00f };
            }
        }

        private static void AppendSeBelvedereBastionAndStele(GhibliMeshBuilder b, Vector3 seAnchor, Vector3 seFwd)
        {
            Vector3 dnRight = new Vector3(seFwd.z, 0f, -seFwd.x);
            Vector3 plazaCenter = seAnchor + seFwd * 8.5f + dnRight * 5.2f;
            Quaternion rot = Quaternion.LookRotation(seFwd, Vector3.up);

            b.AddCylinderY(plazaCenter - Vector3.up * 42.0f, 42.25f, 15.8f, 11.8f, 8, ColGraniteMid, rot);
            b.AddCylinderY(plazaCenter + Vector3.up * 0.02f, 0.34f, 11.6f, 11.4f, 8, ColBuffLimestone, rot);

            const int sides = 8;
            for (int i = 0; i < sides; i++)
            {
                if (i == 4 || i == 5) continue;
                float a0 = Mathf.PI * 2f * i / sides;
                float a1 = Mathf.PI * 2f * (i + 1) / sides;
                Vector3 p0 = plazaCenter + rot * new Vector3(Mathf.Cos(a0) * 10.8f, 0.34f, Mathf.Sin(a0) * 10.8f);
                Vector3 p1 = plazaCenter + rot * new Vector3(Mathf.Cos(a1) * 10.8f, 0.34f, Mathf.Sin(a1) * 10.8f);
                b.AddBox(p0 + Vector3.up * 0.58f, new Vector3(0.46f, 1.16f, 0.46f), ColConcreteIvory, rot);
                Vector3 seg = p1 - p0;
                if (seg.sqrMagnitude > 0.2f)
                {
                    Quaternion sRot = Quaternion.LookRotation(seg.normalized, Vector3.up);
                    b.AddBox((p0 + p1) * 0.5f + Vector3.up * 0.98f, new Vector3(0.32f, 0.22f, seg.magnitude), ColConcreteSunlit, sRot);
                    b.AddBox((p0 + p1) * 0.5f + Vector3.up * 0.45f, new Vector3(0.18f, 0.52f, seg.magnitude * 0.88f), ColBuffLimestone, sRot);
                }
            }

            b.AddCylinderY(plazaCenter + Vector3.up * 0.34f, 0.55f, 3.8f, 3.4f, 8, ColConcreteWeathered, rot);
            b.AddCylinderY(plazaCenter + Vector3.up * 0.89f, 0.52f, 2.7f, 2.4f, 8, ColConcreteSunlit, rot);
            b.AddFrustumBox(plazaCenter + Vector3.up * 1.41f, new Vector2(3.4f, 1.35f), new Vector2(2.85f, 1.05f), 5.6f, ColEvnCrimsonDark, ColEvnCrimson, rot);
            b.AddBox(plazaCenter + Vector3.up * 4.2f, new Vector3(2.35f, 3.8f, 1.18f), ColEvnGold, rot);
            b.AddBox(plazaCenter + Vector3.up * 4.2f, new Vector3(2.05f, 3.5f, 1.24f), ColEvnCrimson, rot);
            b.AddHippedRoof(plazaCenter + Vector3.up * 6.95f, 3.8f, 1.05f, 1.85f, 0.55f, ColEvnGold, ColEvnCrimsonDark, rot);
            b.AddBox(plazaCenter + rot * new Vector3(-2.1f, 1.15f, 1.6f), new Vector3(0.32f, 0.42f, 0.32f), ColLanternBulb, rot);
            b.AddBox(plazaCenter + rot * new Vector3( 2.1f, 1.15f, 1.6f), new Vector3(0.32f, 0.42f, 0.32f), ColLanternBulb, rot);
        }

        // =====================================================================
        // 4. NW PLUNGE-POOL SHORELINE REVETMENT APRON, ROCK-CUT COLLAR & MOLE
        // =====================================================================

        public static Mesh BuildNwExcavationBenchesAndDividingMoleMesh(
            WorldVectorsManifest manifest,
            Vector2[] dividingMoleXZ,
            WorldHeightSampler sampler = null)
        {
            return BuildNwExcavationBenchesAndDividingMoleMesh(
                manifest != null ? manifest.spillway : null,
                manifest != null ? manifest.hydraulics : null,
                dividingMoleXZ,
                sampler);
        }

        public static Mesh BuildNwExcavationBenchesAndDividingMoleMesh(
            SpillwayManifest spillway,
            HydraulicDatumManifest hyd,
            Vector2[] dividingMoleXZ,
            WorldHeightSampler sampler = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            AppendNwShorelineRevetmentAndRockCutCollar(b, spillway, hyd, sampler);
            AppendStonePitchedDividingMole(b, dividingMoleXZ, hyd);

            return b.ToMesh("NwExcavationBenchesAndDividingMole_Mesh");
        }

        /// <summary>
        /// Authentic real-world NW spillway civil detail (replacing synthetic multi-tier green lawn terraces):
        /// (a) A clean, terrain-grounded low sloped concrete/riprap revetment apron hugging the NW plunge-pool
        ///     shoreline and curving smoothly around the plunge-pool head into the NW spillway training wall,
        ///     with skirts buried cleanly below waterline and terrain (zero floating edges).
        /// (b) A modest weathered concrete/granite rock-cut toe collar strictly along the outer base of the
        ///     NW spillway chute training wall so the natural DEM rock-cut slope and lush forest show organically.
        /// </summary>
        private static void AppendNwShorelineRevetmentAndRockCutCollar(
            GhibliMeshBuilder b,
            SpillwayManifest sp,
            HydraulicDatumManifest hyd,
            WorldHeightSampler sampler)
        {
            Vector2 weirOriginXZ = (sp != null && sp.weir_center_xz != null && sp.weir_center_xz.Length >= 2)
                ? new Vector2(sp.weir_center_xz[0], sp.weir_center_xz[1])
                : new Vector2(-103.02f, 154.59f);
            Vector2 flowDir2 = (sp != null && sp.flow_dir_xz != null && sp.flow_dir_xz.Length >= 2)
                ? new Vector2(sp.flow_dir_xz[0], sp.flow_dir_xz[1]).normalized
                : new Vector2(-0.5297f, -0.8482f).normalized;

            Vector3 flowFwd = new Vector3(flowDir2.x, 0f, flowDir2.y); // SW downstream
            Vector3 nwDir = new Vector3(flowFwd.z, 0f, -flowFwd.x);     // NW (+weirRight)
            float weirW = (sp != null && sp.weir_width_m > 20f) ? sp.weir_width_m : 91.1f;
            float lipW  = (sp != null && sp.chute_end_width_m > 15f) ? sp.chute_end_width_m : 52.0f;
            float chuteLen = (sp != null && sp.chute_length_m > 40f) ? sp.chute_length_m : 139.54f;
            float tailraceY = hyd != null ? hyd.tailrace_water_y : 42.0f;
            float weirY = hyd != null ? hyd.spillway_weir_y : 89.5f;

            Vector3 weirOrigin = new Vector3(weirOriginXZ.x, 0f, weirOriginXZ.y);
            float lipHalfW = lipW * 0.5f;
            const float subToeY = 32.0f;
            float waterlineY = tailraceY + 0.72f;

            // Helper: probe exact DEM shoreline crossing (y >= tailraceY) along +nwDir at station sM
            float ProbeShorelineLat(float sM, float fallbackLat)
            {
                if (sampler == null) return fallbackLat;
                float bestLat = fallbackLat;
                for (float lat = lipHalfW + 10.0f; lat <= 78.0f; lat += 1.5f)
                {
                    Vector3 p = weirOrigin + flowFwd * sM + nwDir * lat;
                    float h = sampler.SampleTerrainHeight(p.x, p.z);
                    if (h >= tailraceY + 0.15f)
                    {
                        bestLat = lat;
                        break;
                    }
                }
                return Mathf.Clamp(bestLat, lipHalfW + 12.0f, 74.0f);
            }

            // -----------------------------------------------------------------
            // A. Curved Grounded NW Plunge-Pool Shoreline Concrete/Riprap Revetment Apron
            //    Curves seamlessly from NW flip-bucket cheek (s = chuteLen - 2m, lat = lipHalfW + 3m)
            //    around the rounded plunge-pool head into the NW plunge-pool shoreline (out to s = chuteLen + 118m).
            // -----------------------------------------------------------------
            const int nRev = 30;
            float[] revS = new float[nRev];
            float[] revShoreLat = new float[nRev];
            float[] revApronWidth = new float[nRev];

            float headShoreLat = ProbeShorelineLat(chuteLen + 18.0f, 51.0f);
            for (int i = 0; i < nRev; i++)
            {
                if (i <= 7)
                {
                    // Smooth curved plunge-pool head apron wrapping from NW spillway cheek wall to the NW bank
                    float tCurve = i / 7.0f;
                    float easeOut = 1.0f - (1.0f - tCurve) * (1.0f - tCurve);
                    revS[i] = Mathf.Lerp(chuteLen - 2.0f, chuteLen + 19.0f, tCurve * tCurve * 0.35f + tCurve * 0.65f);
                    revShoreLat[i] = Mathf.Lerp(lipHalfW + 3.2f, headShoreLat, easeOut);
                    revApronWidth[i] = Mathf.Lerp(6.2f, 9.6f, Mathf.Sin(tCurve * Mathf.PI * 0.85f));
                }
                else
                {
                    // Straight-to-gentle SW shoreline run hugging the compiled DEM 42.0m waterline contour
                    float tBank = (i - 7) / (float)(nRev - 8);
                    float sM = Mathf.Lerp(chuteLen + 23.0f, chuteLen + 118.0f, tBank);
                    revS[i] = sM;
                    float fallback = Mathf.Lerp(headShoreLat, 59.5f, tBank);
                    revShoreLat[i] = ProbeShorelineLat(sM, fallback);
                    revApronWidth[i] = Mathf.Lerp(8.8f, 6.2f, tBank);
                }
            }

            // 3-pass smoothing on shoreline lateral offset beyond the flip-bucket tie-in so concrete joints stay crisp
            float[] tmpLat = new float[nRev];
            for (int pass = 0; pass < 3; pass++)
            {
                tmpLat[0] = revShoreLat[0];
                tmpLat[nRev - 1] = revShoreLat[nRev - 1];
                for (int i = 1; i < nRev - 1; i++)
                {
                    tmpLat[i] = revShoreLat[i - 1] * 0.25f + revShoreLat[i] * 0.50f + revShoreLat[i + 1] * 0.25f;
                }
                Array.Copy(tmpLat, revShoreLat, nRev);
            }

            Vector3[] pSubToe = new Vector3[nRev];
            Vector3[] pWater  = new Vector3[nRev];
            Vector3[] pCrestF = new Vector3[nRev];
            Vector3[] pCrestB = new Vector3[nRev];
            Vector3[] pSkirtB = new Vector3[nRev];

            for (int i = 0; i < nRev; i++)
            {
                float u = i / (float)(nRev - 1);
                Vector3 baseLine = weirOrigin + flowFwd * revS[i];

                float waterLat = revShoreLat[i] - 0.8f;
                float toeLat   = waterLat - 7.8f;
                float crestFLat = revShoreLat[i] + revApronWidth[i];
                float crestBLat = crestFLat + 2.45f;
                float skirtBLat = crestBLat + 3.4f;

                Vector3 xzToe    = baseLine + nwDir * toeLat;
                Vector3 xzWater  = baseLine + nwDir * waterLat;
                Vector3 xzCrestF = baseLine + nwDir * crestFLat;
                Vector3 xzCrestB = baseLine + nwDir * crestBLat;
                Vector3 xzSkirtB = baseLine + nwDir * skirtBLat;

                float demF = sampler != null ? sampler.SampleTerrainHeight(xzCrestF.x, xzCrestF.z) : (tailraceY + 5.2f);
                float demB = sampler != null ? sampler.SampleTerrainHeight(xzCrestB.x, xzCrestB.z) : (demF + 0.8f);

                // Smoothly tie crest height into the 52.2m flip-bucket cheek at i=0, then settle to a low grounded
                // ~46.0m..49.0m shoreline revetment apron hugging the natural bank (and tapering cleanly at the SW end)
                float cheekBlend = 1.0f - Mathf.SmoothStep(0.0f, 0.22f, u);
                float tailTaper  = 1.0f - Mathf.SmoothStep(0.84f, 1.0f, u);
                float targetLowCrestY = Mathf.Clamp(Mathf.Max(demF + 0.42f, tailraceY + 3.6f), tailraceY + 3.2f, tailraceY + 6.9f);
                float crestY = Mathf.Lerp(targetLowCrestY, 52.2f, cheekBlend);
                crestY = Mathf.Lerp(Mathf.Max(tailraceY + 1.8f, demF + 0.15f), crestY, 0.25f + 0.75f * tailTaper);

                float backY = Mathf.Max(crestY + 0.16f, Mathf.Min(demB + 0.35f, crestY + 1.35f));
                float skirtY = Mathf.Min(Mathf.Min(demB, crestY) - 5.2f, tailraceY - 3.0f);

                pSubToe[i] = new Vector3(xzToe.x,    subToeY,    xzToe.z);
                pWater[i]  = new Vector3(xzWater.x,  waterlineY, xzWater.z);
                pCrestF[i] = new Vector3(xzCrestF.x, crestY,     xzCrestF.z);
                pCrestB[i] = new Vector3(xzCrestB.x, backY,      xzCrestB.z);
                pSkirtB[i] = new Vector3(xzSkirtB.x, skirtY,     xzSkirtB.z);
            }

            // Smooth crest heights lightly to keep concrete coping line architectural & clean
            for (int pass = 0; pass < 2; pass++)
            {
                for (int i = 1; i < nRev - 1; i++)
                {
                    float avgF = pCrestF[i - 1].y * 0.25f + pCrestF[i].y * 0.50f + pCrestF[i + 1].y * 0.25f;
                    float avgB = pCrestB[i - 1].y * 0.25f + pCrestB[i].y * 0.50f + pCrestB[i + 1].y * 0.25f;
                    pCrestF[i].y = avgF;
                    pCrestB[i].y = Mathf.Max(avgF + 0.14f, avgB);
                }
            }

            for (int i = 0; i < nRev - 1; i++)
            {
                Vector3 seg = pCrestF[i + 1] - pCrestF[i];
                Vector3 segFlat = new Vector3(seg.x, 0f, seg.z);
                float segLen = segFlat.magnitude;
                if (segLen < 0.1f) continue;

                // Outward water-facing normal (points SE/S toward plunge pool!)
                Vector3 tang = segFlat / segLen;
                Vector3 waterOut = new Vector3(-tang.z, 0f, tang.x);
                if (Vector3.Dot(waterOut, -nwDir) < 0f) waterOut = -waterOut;
                Vector3 slopeNorm = (waterOut + Vector3.up * 0.85f).normalized;

                // 1. Submerged stone-pitched / concrete foundation toe (y = 32.0m -> 42.72m)
                b.AddRibbonQuad(
                    pSubToe[i], pSubToe[i + 1], pWater[i + 1], pWater[i],
                    ColGraniteCrevice, ColGraniteCrevice, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    slopeNorm);

                // 2. Low sloped concrete / quarry-stone shoreline revetment armor apron (waterline -> crest)
                Vector3 pMid0 = Vector3.Lerp(pWater[i], pCrestF[i], 0.48f);
                Vector3 pMid1 = Vector3.Lerp(pWater[i + 1], pCrestF[i + 1], 0.48f);
                Color32 upperApronCol = (i % 2 == 0) ? ColConcreteSunlit : ColConcreteMid;
                Color32 lowerApronCol = (i <= 9) ? ColConcreteWeathered : ColGraniteWarmLight;

                b.AddRibbonQuad(
                    pWater[i], pWater[i + 1], pMid1, pMid0,
                    ColConcreteWaterline, ColConcreteWaterline, lowerApronCol, lowerApronCol,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    slopeNorm);
                b.AddRibbonQuad(
                    pMid0, pMid1, pCrestF[i + 1], pCrestF[i],
                    lowerApronCol, lowerApronCol, upperApronCol, upperApronCol,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    slopeNorm);

                // 3. Narrow concrete maintenance coping berm at top of revetment apron
                b.AddRibbonQuad(
                    pCrestF[i], pCrestF[i + 1], pCrestB[i + 1], pCrestB[i],
                    ColConcreteIvory, ColConcreteIvory, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    Vector3.up);

                // 4. Deep buried rear anchor skirt sealing revetment seamlessly into the DEM hillside
                b.AddRibbonQuad(
                    pCrestB[i], pCrestB[i + 1], pSkirtB[i + 1], pSkirtB[i],
                    ColGraniteMid, ColGraniteMid, ColGraniteSlateDark, ColGraniteSlateDark,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    (-waterOut + Vector3.up * 0.25f).normalized);

                // 5. Crisp low concrete coping curb along top lip + radial expansion joint ribs down sloped concrete panels
                Quaternion segRot = Quaternion.LookRotation(seg / Mathf.Max(0.1f, seg.magnitude), Vector3.up);
                Vector3 curbMid = (pCrestF[i] + pCrestF[i + 1]) * 0.5f - waterOut * 0.28f;
                b.AddBox(curbMid + Vector3.up * 0.16f, new Vector3(0.56f, 0.34f, segLen + 0.14f), ColConcreteIvory, segRot);

                if (i % 2 == 1 && i < nRev - 2)
                {
                    Vector3 ribSpan = pCrestF[i] - pWater[i];
                    if (ribSpan.sqrMagnitude > 1.2f)
                    {
                        b.AddBox(
                            (pCrestF[i] + pWater[i]) * 0.5f + slopeNorm * 0.08f,
                            new Vector3(0.32f, 0.18f, ribSpan.magnitude),
                            ColConcreteFormBand,
                            Quaternion.LookRotation(ribSpan.normalized, slopeNorm));
                    }
                }

                // 6. Grounded quarry-granite riprap boulders along the lower waterline & SW bank transition
                if (i >= 8 && i % 2 == 0)
                {
                    ScatterTierQuarryBoulders(b, pMid0, pMid1, pWater[i], pWater[i + 1], slopeNorm, count: 2, seedBase: i * 37 + 19, maxDownT: 0.92f);
                }
            }

            // End-cap closure at SW terminus buried cleanly into bank
            b.AddQuad(
                pSubToe[nRev - 1],
                pWater[nRev - 1],
                pCrestF[nRev - 1],
                pSkirtB[nRev - 1],
                ColGraniteSlateDark,
                flowFwd);

            // -----------------------------------------------------------------
            // B. Modest Weathered Rock-Cut Concrete/Granite Toe Collar Along NW Spillway Chute Wall
            //    Strictly hugs the outer foot of the NW training wall (~5.5m wide), letting the
            //    natural DEM rock-cut hillside and lush forest above it show 100% organically!
            // -----------------------------------------------------------------
            const int nChuteCollar = 16;
            Vector3[] colInTop = new Vector3[nChuteCollar];
            Vector3[] colOutTop = new Vector3[nChuteCollar];
            Vector3[] colOutBot = new Vector3[nChuteCollar];

            for (int i = 0; i < nChuteCollar; i++)
            {
                float u = i / (float)(nChuteCollar - 1);
                float sM = Mathf.Lerp(-4.0f, chuteLen - 1.5f, u);
                float tW = Mathf.Clamp01(sM / chuteLen);
                float hw = Mathf.Lerp(weirW * 0.5f, lipW * 0.5f, tW);

                Vector3 cBase = weirOrigin + flowFwd * sM;
                Vector3 xzIn  = cBase + nwDir * (hw + 2.5f);
                Vector3 xzOut = cBase + nwDir * (hw + 8.0f);
                Vector3 xzBot = cBase + nwDir * (hw + 11.2f);

                float invY = SampleMasterSpillwayInvertY(sM, chuteLen, weirY);
                float wallTopY = sM <= 4.0f
                    ? (hyd != null ? hyd.dam_crest_y : 96.5f)
                    : Mathf.Min(hyd != null ? hyd.dam_crest_y : 96.5f, invY + Mathf.Lerp(8.4f, 6.35f, tW));

                float demIn  = sampler != null ? sampler.SampleTerrainHeight(xzIn.x, xzIn.z) : (wallTopY - 2.0f);
                float demOut = sampler != null ? sampler.SampleTerrainHeight(xzOut.x, xzOut.z) : (demIn + 1.5f);

                float yIn  = Mathf.Clamp(demIn + 0.35f, invY - 1.0f, wallTopY - 0.35f);
                float yOut = Mathf.Max(demOut + 0.20f, yIn - 0.6f);
                float yBot = Mathf.Min(demOut, yIn) - 4.5f;

                colInTop[i]  = new Vector3(xzIn.x,  yIn,  xzIn.z);
                colOutTop[i] = new Vector3(xzOut.x, yOut, xzOut.z);
                colOutBot[i] = new Vector3(xzBot.x, yBot, xzBot.z);
            }

            for (int i = 0; i < nChuteCollar - 1; i++)
            {
                b.AddRibbonQuad(
                    colInTop[i], colInTop[i + 1], colOutTop[i + 1], colOutTop[i],
                    ColConcreteWeathered, ColConcreteWeathered, ColGraniteMid, ColGraniteMid,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    (-nwDir * 0.25f + Vector3.up).normalized);

                b.AddRibbonQuad(
                    colOutTop[i], colOutTop[i + 1], colOutBot[i + 1], colOutBot[i],
                    ColGraniteMid, ColGraniteMid, ColGraniteSlateDark, ColGraniteSlateDark,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up,
                    (nwDir + Vector3.up * 0.25f).normalized);

                if (i % 2 == 0)
                {
                    ScatterTierQuarryBoulders(
                        b,
                        colOutTop[i],
                        colOutTop[i + 1],
                        colInTop[i],
                        colInTop[i + 1],
                        (-nwDir * 0.25f + Vector3.up).normalized,
                        count: 2,
                        seedBase: i * 53 + 11,
                        maxDownT: 0.85f);
                }
            }
        }

        private static void AppendStonePitchedDividingMole(
            GhibliMeshBuilder b,
            Vector2[] molePolyXZ,
            HydraulicDatumManifest hyd)
        {
            if (molePolyXZ == null || molePolyXZ.Length < 3)
            {
                return;
            }

            float tailraceY = hyd != null ? hyd.tailrace_water_y : 42.0f;
            const float bottomY = 31.5f;
            float waterlineY = tailraceY + 0.75f; // 42.75m

            Vector2 pRoot = (molePolyXZ[0] + molePolyXZ[1]) * 0.5f;
            Vector2 pNeck = molePolyXZ.Length >= 9
                ? (molePolyXZ[8] + Vector2.Lerp(molePolyXZ[1], molePolyXZ[2], 0.52f)) * 0.5f
                : Vector2.Lerp(pRoot, molePolyXZ[2], 0.35f);
            Vector2 pMidA = molePolyXZ.Length >= 9
                ? (molePolyXZ[2] + Vector2.Lerp(molePolyXZ[8], molePolyXZ[7], 0.38f)) * 0.5f
                : Vector2.Lerp(pRoot, molePolyXZ[2], 0.65f);
            Vector2 pMidB = molePolyXZ.Length >= 9
                ? (molePolyXZ[3] + molePolyXZ[7]) * 0.5f
                : molePolyXZ[2];
            Vector2 pTip = molePolyXZ.Length >= 7
                ? (molePolyXZ[4] + molePolyXZ[6]) * 0.5f
                : molePolyXZ[molePolyXZ.Length - 1];

            List<Vector2> rawSpineXZ = new List<Vector2> { pRoot, pNeck, pMidA, pMidB, pTip };
            const int n = 14;
            List<Vector3> spine = ResamplePolylineUniformXZ(rawSpineXZ, 48.8f, n);
            for (int i = 0; i < n; i++)
            {
                float u = i / (float)(n - 1);
                spine[i] = new Vector3(spine[i].x, Mathf.Lerp(48.8f, 46.1f, u), spine[i].z);
            }

            Vector3[] tangents = new Vector3[n];
            Vector3[] rights = new Vector3[n]; // Note: spine runs N -> SSW; right = (tang.z, 0, -tang.x) = (-X, +Z) = WNW (Plunge Pool side!), -right = ESE (Tailrace side!)
            float[] topHalfWs = new float[n];
            float[] botHalfWs = new float[n];

            for (int i = 0; i < n; i++)
            {
                Vector3 t = (i == 0) ? (spine[1] - spine[0]) : (i == n - 1 ? (spine[n - 1] - spine[n - 2]) : (spine[i + 1] - spine[i - 1]));
                t.y = 0f;
                if (t.sqrMagnitude < 1e-6f) t = Vector3.back;
                t.Normalize();
                tangents[i] = t;
                rights[i] = new Vector3(t.z, 0f, -t.x);

                float u = i / (float)(n - 1);
                topHalfWs[i] = Mathf.Lerp(12.6f, 8.0f, u);
                botHalfWs[i] = Mathf.Lerp(27.0f, 19.2f, u);
            }
            SmoothDirectionsInPlace(rights, 2);

            for (int i = 0; i < n - 1; i++)
            {
                Vector3 c0 = spine[i], c1 = spine[i + 1];
                Vector3 r0 = rights[i], r1 = rights[i + 1]; // +r = Plunge Pool (West), -r = Tailrace (East)

                Vector3 tPlunge0 = c0 + r0 * topHalfWs[i],     tPlunge1 = c1 + r1 * topHalfWs[i + 1];
                Vector3 tTail0   = c0 - r0 * topHalfWs[i],     tTail1   = c1 - r1 * topHalfWs[i + 1];

                float wf0 = Mathf.Clamp01((c0.y - waterlineY) / Mathf.Max(1f, c0.y - bottomY));
                float wf1 = Mathf.Clamp01((c1.y - waterlineY) / Mathf.Max(1f, c1.y - bottomY));
                float midHW0 = Mathf.Lerp(topHalfWs[i], botHalfWs[i], wf0);
                float midHW1 = Mathf.Lerp(topHalfWs[i + 1], botHalfWs[i + 1], wf1);

                Vector3 mPlunge0 = new Vector3(c0.x, waterlineY, c0.z) + r0 * midHW0;
                Vector3 mPlunge1 = new Vector3(c1.x, waterlineY, c1.z) + r1 * midHW1;
                Vector3 mTail0   = new Vector3(c0.x, waterlineY, c0.z) - r0 * midHW0;
                Vector3 mTail1   = new Vector3(c1.x, waterlineY, c1.z) - r1 * midHW1;

                Vector3 bPlunge0 = new Vector3(c0.x, bottomY, c0.z) + r0 * botHalfWs[i];
                Vector3 bPlunge1 = new Vector3(c1.x, bottomY, c1.z) + r1 * botHalfWs[i + 1];
                Vector3 bTail0   = new Vector3(c0.x, bottomY, c0.z) - r0 * botHalfWs[i];
                Vector3 bTail1   = new Vector3(c1.x, bottomY, c1.z) - r1 * botHalfWs[i + 1];

                Vector3 nPlunge = ((r0 + r1) * 0.5f + Vector3.up * 0.55f).normalized;
                Vector3 nTail   = (-(r0 + r1) * 0.5f + Vector3.up * 0.55f).normalized;

                // 1. Lush Studio Ghibli Meadow-Grass Maintenance Crown (ref_05.jpg!)
                b.AddQuad(tTail0, tPlunge0, tPlunge1, tTail1, ColMeadowGrass, Vector3.up);

                // 2. Plunge-Pool Side (+r, NW/West): Heavy Reinforced-Concrete Armor Slab + Waterline Band!
                b.AddRibbonQuad(mPlunge0, mPlunge1, tPlunge1, tPlunge0,
                    ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, nPlunge);
                b.AddRibbonQuad(bPlunge0, bPlunge1, mPlunge1, mPlunge0,
                    ColGraniteCrevice, ColGraniteCrevice, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, nPlunge);

                // 3. Tailrace Side (-r, SE/East): Authentic Battered Quarry-Granite Stone-Pitched Revetment + 3D Boulder Relief!
                AppendVariegatedGraniteTierCourses(b, tTail1, tTail0, mTail1, mTail0, 2, nTail, i * 11 + 3);
                b.AddRibbonQuad(bTail1, bTail0, mTail0, mTail1,
                    ColGraniteCrevice, ColGraniteCrevice, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, nTail);
                ScatterTierQuarryBoulders(b, tTail1, tTail0, mTail1, mTail0, nTail, count: 3, seedBase: i * 29 + 7, maxDownT: 0.85f);

                // 4. Concrete Wave-Return Coping Wall (Plunge Rim), Stone Curb (Tailrace Rim), Central Footpath & Safety Railings!
                Vector3 seg = c1 - c0;
                float len = new Vector3(seg.x, 0f, seg.z).magnitude;
                if (len > 0.5f)
                {
                    Quaternion rot = Quaternion.LookRotation(seg.normalized, Vector3.up);
                    Vector3 mid = (c0 + c1) * 0.5f;
                    Vector3 rAvg = (r0 + r1).normalized;
                    float hwAvg = (topHalfWs[i] + topHalfWs[i + 1]) * 0.5f;

                    // Cream concrete central maintenance walkway
                    b.AddBox(mid + Vector3.up * 0.06f, new Vector3(2.45f, 0.12f, len + 0.15f), ColConcreteIvory, rot);

                    // Plunge-pool cantilevered concrete wave-deflector coping wall + galvanized safety handrail
                    Vector3 waveWallPos = mid + rAvg * (hwAvg - 0.45f);
                    b.AddBox(waveWallPos + Vector3.up * 0.42f, new Vector3(0.92f, 0.84f, len + 0.2f), ColGutterWhite, rot);
                    b.AddBox(waveWallPos + rAvg * 0.18f + Vector3.up * 0.88f, new Vector3(1.12f, 0.16f, len + 0.2f), ColConcreteIvory, rot);
                    b.AddBox(waveWallPos - rAvg * 0.35f + Vector3.up * 1.32f, new Vector3(0.07f, 0.07f, len + 0.15f), ColSteelGalv, rot);

                    // Tailrace concrete edge curb + lattice frame rib down stone-pitched slope + mooring bollard
                    b.AddBox(mid - rAvg * (hwAvg - 0.42f) + Vector3.up * 0.22f, new Vector3(0.84f, 0.44f, len + 0.2f), ColGutterWhite, rot);

                    Vector3 plJoint = tPlunge0 - mPlunge0;
                    if (plJoint.sqrMagnitude > 0.5f)
                    {
                        b.AddBox((tPlunge0 + mPlunge0) * 0.5f + nPlunge * 0.10f, new Vector3(0.28f, 0.22f, plJoint.magnitude), ColConcreteFormBand,
                            Quaternion.LookRotation(plJoint.normalized, nPlunge));
                    }
                    Vector3 trJoint = tTail0 - mTail0;
                    if (trJoint.sqrMagnitude > 0.5f)
                    {
                        b.AddBox((tTail0 + mTail0) * 0.5f + nTail * 0.10f, new Vector3(0.32f, 0.20f, trJoint.magnitude), ColConcreteSunlit,
                            Quaternion.LookRotation(trJoint.normalized, nTail));
                    }

                    if (i % 2 == 0)
                    {
                        b.AddCylinderY(c0 - r0 * (topHalfWs[i] - 1.35f) + Vector3.up * 0.05f, 0.68f, 0.18f, 0.16f, 6, ColGantryYellow);
                        b.AddBox(c0 + r0 * 1.65f + Vector3.up * 0.42f, new Vector3(0.24f, 0.72f, 0.24f), ColConcreteIvory, rot);
                        b.AddBox(c0 + r0 * 1.65f + Vector3.up * 0.86f, new Vector3(0.22f, 0.22f, 0.22f), ColLanternBulb, rot);
                    }
                }
            }

            // Root Concrete Retaining Wing-Wall Collar linking Spillway SE wall to Powerhouse West forecourt
            Vector3 rootNW = new Vector3(molePolyXZ[0].x, 48.8f, molePolyXZ[0].y);
            Vector3 rootNE = new Vector3(molePolyXZ[1].x, 48.6f, molePolyXZ[1].y);
            Vector3 wingSpan = rootNE - rootNW;
            wingSpan.y = 0f;
            float wingLen = wingSpan.magnitude;
            if (wingLen > 4.0f)
            {
                Quaternion wingRot = Quaternion.LookRotation(wingSpan / wingLen, Vector3.up);
                Vector3 wingMid = (rootNW + rootNE) * 0.5f;
                b.AddFrustumBox(
                    new Vector3(wingMid.x, bottomY, wingMid.z),
                    new Vector2(13.0f, wingLen + 4.5f),
                    new Vector2(7.2f, wingLen + 2.2f),
                    48.75f - bottomY,
                    ColConcreteWaterline,
                    ColConcreteSunlit,
                    wingRot);
                b.AddBox(new Vector3(wingMid.x, 48.88f, wingMid.z), new Vector3(7.6f, 0.30f, wingLen + 2.4f), ColGutterWhite, wingRot);
            }

            // Rounded Stone-and-Concrete Bullnose Confluence Pier + Navigation Beacon at Southern Tip!
            Vector3 tipEnd = spine[n - 1];
            Vector3 tipDir = tipEnd - spine[n - 2];
            tipDir.y = 0f;
            Quaternion tipRot = tipDir.sqrMagnitude > 1e-4f ? Quaternion.LookRotation(tipDir.normalized, Vector3.up) : Quaternion.identity;
            b.AddRoundedStadiumPierY(
                new Vector3(tipEnd.x, bottomY, tipEnd.z),
                tipEnd.y - bottomY + 0.38f,
                21.0f,
                24.0f,
                16.2f,
                19.2f,
                8,
                ColConcreteWaterline,
                ColConcreteSunlit,
                tipRot);
            b.AddCylinderY(tipEnd + Vector3.up * 0.38f, 3.2f, 0.24f, 0.16f, 8, ColGutterWhite);
            b.AddCylinderY(tipEnd + Vector3.up * 2.60f, 0.55f, 0.26f, 0.24f, 8, ColEvnCrimson);
            b.AddBox(tipEnd + Vector3.up * 3.72f, new Vector3(0.32f, 0.36f, 0.32f), ColLanternBulb);
        }

        // =====================================================================
        // SHARED STRUCTURAL & GEOMETRIC HELPERS
        // =====================================================================

        private static void AppendCurvedStreetlamp(
            GhibliMeshBuilder b,
            Vector3 basePos,
            Vector3 overhangDir,
            float poleHeight,
            float reachM)
        {
            Vector3 dir = new Vector3(overhangDir.x, 0f, overhangDir.z);
            if (dir.sqrMagnitude < 1e-4f) dir = Vector3.forward;
            dir.Normalize();

            Vector3 p0 = basePos;
            Vector3 p1 = basePos + Vector3.up * (poleHeight * 0.78f);
            Vector3 p2 = basePos + Vector3.up * (poleHeight * 0.96f) + dir * (reachM * 0.44f);
            Vector3 p3 = basePos + Vector3.up * poleHeight + dir * reachM;

            b.AddCylinderY(basePos, 0.52f, 0.22f, 0.16f, 6, ColSteelDark);
            b.AddTubeAlongPolyline(new[] { p0 + Vector3.up * 0.45f, p1, p2, p3 }, 0.12f, 0.06f, 6, ColSteelMid, ColSteelGalv);
            Quaternion headRot = Quaternion.LookRotation(dir, Vector3.up);
            b.AddBox(p3 + Vector3.up * 0.06f, new Vector3(0.34f, 0.12f, 0.58f), ColSteelGalv, headRot);
            b.AddBox(p3 - Vector3.up * 0.08f, new Vector3(0.28f, 0.18f, 0.48f), ColLanternBulb, headRot);
        }

        private static void AppendBoxStrut(
            GhibliMeshBuilder b,
            Vector3 p0,
            Vector3 p1,
            float widthX,
            float depthZ,
            Color32 colMain,
            Color32 colCap)
        {
            Vector3 d = p1 - p0;
            float len = d.magnitude;
            if (len < 0.02f) return;

            Vector3 dir = d / len;
            Vector3 upRef = Mathf.Abs(dir.y) < 0.94f ? Vector3.up : Vector3.forward;
            Quaternion rot = Quaternion.LookRotation(dir, upRef);
            b.AddBox((p0 + p1) * 0.5f, new Vector3(widthX, depthZ, len), colMain, rot);
            b.AddBox(p0 + dir * 0.08f, new Vector3(widthX + 0.06f, depthZ + 0.06f, 0.16f), colCap, rot);
            b.AddBox(p1 - dir * 0.08f, new Vector3(widthX + 0.06f, depthZ + 0.06f, 0.16f), colCap, rot);
        }

        private static List<Vector3> ResamplePolylineUniformXZ(IReadOnlyList<Vector2> knots, float yConst, int targetCount)
        {
            List<Vector3> result = new List<Vector3>(targetCount);
            if (knots == null || knots.Count == 0)
            {
                return result;
            }
            if (knots.Count == 1 || targetCount <= 1)
            {
                result.Add(new Vector3(knots[0].x, yConst, knots[0].y));
                return result;
            }

            float[] cum = new float[knots.Count];
            cum[0] = 0f;
            for (int i = 1; i < knots.Count; i++)
            {
                cum[i] = cum[i - 1] + Vector2.Distance(knots[i - 1], knots[i]);
            }
            float totalLen = Mathf.Max(1e-4f, cum[knots.Count - 1]);

            int segIdx = 0;
            for (int s = 0; s < targetCount; s++)
            {
                float targetD = (s / (float)(targetCount - 1)) * totalLen;
                while (segIdx < knots.Count - 2 && cum[segIdx + 1] < targetD)
                {
                    segIdx++;
                }
                float segSpan = Mathf.Max(1e-4f, cum[segIdx + 1] - cum[segIdx]);
                float localT = Mathf.Clamp01((targetD - cum[segIdx]) / segSpan);
                Vector2 pt = Vector2.Lerp(knots[segIdx], knots[segIdx + 1], localT);
                result.Add(new Vector3(pt.x, yConst, pt.y));
            }
            return result;
        }

        private static void SmoothDirectionsInPlace(Vector3[] dirs, int passes)
        {
            int n = dirs.Length;
            if (n < 3) return;
            Vector3[] tmp = new Vector3[n];
            for (int p = 0; p < passes; p++)
            {
                tmp[0] = dirs[0];
                tmp[n - 1] = dirs[n - 1];
                for (int i = 1; i < n - 1; i++)
                {
                    Vector3 m = dirs[i - 1] * 0.25f + dirs[i] * 0.50f + dirs[i + 1] * 0.25f;
                    tmp[i] = m.sqrMagnitude > 1e-6f ? m.normalized : dirs[i];
                }
                Array.Copy(tmp, dirs, n);
            }
        }

        private static void SampleSpineAtFraction(
            IReadOnlyList<Vector3> pts,
            Vector3[] tangents,
            Vector3[] dnRights,
            float u01,
            out Vector3 pos,
            out Vector3 tang,
            out Vector3 dnRight)
        {
            int n = pts.Count;
            float f = Mathf.Clamp01(u01) * (n - 1);
            int i0 = Mathf.Clamp(Mathf.FloorToInt(f), 0, n - 2);
            int i1 = i0 + 1;
            float t = f - i0;
            pos = Vector3.Lerp(pts[i0], pts[i1], t);
            tang = Vector3.Lerp(tangents[i0], tangents[i1], t).normalized;
            dnRight = Vector3.Lerp(dnRights[i0], dnRights[i1], t).normalized;
        }

        private static Vector3 EvalQuadBezier(Vector3 p0, Vector3 p1, Vector3 p2, float t)
        {
            float omt = 1f - t;
            return omt * omt * p0 + 2f * omt * t * p1 + t * t * p2;
        }

        private static Vector3 EvalQuadBezierRightXZ(Vector3 p0, Vector3 p1, Vector3 p2, float t, Vector3 fallbackRight)
        {
            float omt = 1f - t;
            Vector3 tang = 2f * omt * (p1 - p0) + 2f * t * (p2 - p1);
            tang.y = 0f;
            if (tang.sqrMagnitude < 1e-6f) return fallbackRight;
            tang.Normalize();
            return new Vector3(tang.z, 0f, -tang.x);
        }

        private static bool IsNearAnyStation(int idx, int[] stations, int radius)
        {
            for (int i = 0; i < stations.Length; i++)
            {
                if (Mathf.Abs(idx - stations[i]) <= radius) return true;
            }
            return false;
        }

        private static float Hash01(int seed)
        {
            uint h = (uint)seed * 747796405u + 2891336453u;
            h = ((h >> ((int)((h >> 28) + 4))) ^ h) * 277803737u;
            h = (h >> 22) ^ h;
            return (h & 0x00ffffffu) / 16777216.0f;
        }

        private static LandmarkAnchorManifest FindLandmarkById(WorldVectorsManifest manifest, string id)
        {
            if (manifest == null || manifest.landmarks == null) return null;
            for (int i = 0; i < manifest.landmarks.Length; i++)
            {
                if (manifest.landmarks[i] != null && manifest.landmarks[i].id == id)
                {
                    return manifest.landmarks[i];
                }
            }
            return null;
        }

        private static void MergeMeshExcludingWorldBox(
            GhibliMeshBuilder dst,
            Mesh src,
            Vector3 excludeMin,
            Vector3 excludeMax)
        {
            if (src == null) return;
            Vector3[] verts = src.vertices;
            Color32[] cols  = src.colors32;
            Vector2[] uvs   = src.uv;
            int[] tris      = src.GetTriangles(0);
            if (verts == null || tris == null || tris.Length < 3) return;

            bool hasCols = cols != null && cols.Length == verts.Length;
            bool hasUvs  = uvs != null && uvs.Length == verts.Length;
            Color32 defaultCol = ColConcreteSunlit;

            for (int t = 0; t + 2 < tris.Length; t += 3)
            {
                int i0 = tris[t], i1 = tris[t + 1], i2 = tris[t + 2];
                Vector3 v0 = verts[i0], v1 = verts[i1], v2 = verts[i2];
                Vector3 mid = (v0 + v1 + v2) * (1f / 3f);

                if (mid.x >= excludeMin.x && mid.x <= excludeMax.x
                    && mid.y >= excludeMin.y && mid.y <= excludeMax.y
                    && mid.z >= excludeMin.z && mid.z <= excludeMax.z)
                {
                    continue;
                }

                dst.AddShadedTri(
                    v0, v1, v2,
                    hasCols ? cols[i0] : defaultCol,
                    hasCols ? cols[i1] : defaultCol,
                    hasCols ? cols[i2] : defaultCol,
                    hasUvs ? uvs[i0] : Vector2.zero,
                    hasUvs ? uvs[i1] : Vector2.zero,
                    hasUvs ? uvs[i2] : Vector2.zero);
            }
        }
    }
}
