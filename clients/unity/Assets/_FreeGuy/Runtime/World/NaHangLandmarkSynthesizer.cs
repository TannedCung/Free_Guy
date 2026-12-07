using System;
using System.Collections.Generic;
using UnityEngine;

namespace FreeGuy.World
{
    /// <summary>
    /// Synthesizes authentic Studio Ghibli / Kazuo Oga architectural, hydraulic, vernacular craft,
    /// botanical, cloud, and vehicle meshes from Na Hang's compiled world_vectors.json coordinates.
    /// Every static landmark batch merges cleanly into a single-draw-call mesh with 100% outward
    /// left-handed Unity front-face winding.
    /// </summary>
    public static class NaHangLandmarkSynthesizer
    {
        // Master Kazuo Oga gouache pigments (sRGB Color32; alpha < 255 encodes nocturnal warm glow on GhibliGouacheLit)
        private static readonly Color32 ColConcreteIvory     = GhibliMeshBuilder.Hex("#ebe4d4");
        private static readonly Color32 ColConcreteSunlit    = GhibliMeshBuilder.Hex("#d8d1c2");
        private static readonly Color32 ColConcreteWeathered = GhibliMeshBuilder.Hex("#a6a094");
        private static readonly Color32 ColConcreteWaterline = GhibliMeshBuilder.Hex("#787d70");
        private static readonly Color32 ColRiprapLight       = GhibliMeshBuilder.Hex("#9c9589");
        private static readonly Color32 ColRiprapStone       = GhibliMeshBuilder.Hex("#888277");
        private static readonly Color32 ColRiprapDark        = GhibliMeshBuilder.Hex("#69655d");
        private static readonly Color32 ColBuffLimestone     = GhibliMeshBuilder.Hex("#cbb896");
        private static readonly Color32 ColMossStone         = GhibliMeshBuilder.Hex("#5c7e4d");
        private static readonly Color32 ColAsphalt           = GhibliMeshBuilder.Hex("#505760");
        private static readonly Color32 ColCreamMarking      = GhibliMeshBuilder.Hex("#f0e9d8");
        private static readonly Color32 ColAmberDash         = GhibliMeshBuilder.Hex("#e5be5c");
        private static readonly Color32 ColTerracotta        = GhibliMeshBuilder.Hex("#bd563e");
        private static readonly Color32 ColTerracottaDark    = GhibliMeshBuilder.Hex("#944331");
        private static readonly Color32 ColPalmThatch        = GhibliMeshBuilder.Hex("#a88e5c");
        private static readonly Color32 ColPalmThatchDark    = GhibliMeshBuilder.Hex("#897147");
        private static readonly Color32 ColDarkTimber        = GhibliMeshBuilder.Hex("#4d3423");
        private static readonly Color32 ColWarmTimber        = GhibliMeshBuilder.Hex("#7f5638");
        private static readonly Color32 ColBambooWall        = GhibliMeshBuilder.Hex("#c8ac74");
        private static readonly Color32 ColBambooJade        = GhibliMeshBuilder.Hex("#8da453");
        private static readonly Color32 ColOxideRedGate      = GhibliMeshBuilder.Hex("#b83b32");
        private static readonly Color32 ColGantryYellow      = GhibliMeshBuilder.Hex("#e3a329");
        private static readonly Color32 ColEvnBlue           = GhibliMeshBuilder.Hex("#2c5a99");
        private static readonly Color32 ColSteelGalv         = GhibliMeshBuilder.Hex("#6e7e8d");
        private static readonly Color32 ColSteelDark         = GhibliMeshBuilder.Hex("#363e47");
        private static readonly Color32 ColSluiceVoid        = GhibliMeshBuilder.Hex("#222a30");
        private static readonly Color32 ColBushingGreen      = GhibliMeshBuilder.Hex("#3d8f5a");
        private static readonly Color32 ColPontoonBlue       = GhibliMeshBuilder.Hex("#2f6ea6");
        private static readonly Color32 ColNetOlive          = GhibliMeshBuilder.Hex("#2b4f3b");
        private static readonly Color32 ColBoatCream         = GhibliMeshBuilder.Hex("#f2ecdc");
        private static readonly Color32 ColBoatTeal          = GhibliMeshBuilder.Hex("#2b737a");
        private static readonly Color32 ColLifebuoyOrange    = GhibliMeshBuilder.Hex("#de5d2c");
        private static readonly Color32 ColMeadowCrown       = GhibliMeshBuilder.Hex("#84bd4b");
        private static readonly Color32 ColTayIndigo         = GhibliMeshBuilder.Hex("#283c5e");
        private static readonly Color32 ColDaoCrimson        = GhibliMeshBuilder.Hex("#bd352c");
        private static readonly Color32 ColTurmericGold      = GhibliMeshBuilder.Hex("#e3b33b");
        private static readonly Color32 ColMadderRose        = GhibliMeshBuilder.Hex("#cf4e66");
        private static readonly Color32 ColCastBronze        = GhibliMeshBuilder.Hex("#967943");
        private static readonly Color32 ColEarthenJar        = GhibliMeshBuilder.Hex("#6e452b");
        private static readonly Color32 ColMaizeGold         = GhibliMeshBuilder.Hex("#dea038");
        private static readonly Color32 ColAmberWindow       = GhibliMeshBuilder.Hex("#ffbf5e", nightGlow: 225);
        private static readonly Color32 ColLanternBulb       = GhibliMeshBuilder.Hex("#ffd580", nightGlow: 246);
        private static readonly Color32 ColCampfireEmber     = GhibliMeshBuilder.Hex("#ff9d3b", nightGlow: 252);
        private static readonly Color32 ColHearthCoalCore    = GhibliMeshBuilder.Hex("#ff7b24", nightGlow: 253);
        private static readonly Color32 ColHearthGoldCoal    = GhibliMeshBuilder.Hex("#ffd968", nightGlow: 254);
        private static readonly Color32 ColSedgeLight        = GhibliMeshBuilder.Hex("#ccb06a");
        private static readonly Color32 ColSedgeDark         = GhibliMeshBuilder.Hex("#9d874e");
        private static readonly Color32 ColRattanCord        = GhibliMeshBuilder.Hex("#8c673b");
        private static readonly Color32 ColCopperBoiler      = GhibliMeshBuilder.Hex("#b3683e");
        private static readonly Color32 ColYeastIvory        = GhibliMeshBuilder.Hex("#f3ede0");
        private static readonly Color32 ColDryCornHusk       = GhibliMeshBuilder.Hex("#dfd1a6");
        private static readonly Color32 ColMaizeDeep         = GhibliMeshBuilder.Hex("#d4821f");
        private static readonly Color32 ColIndigoBath        = GhibliMeshBuilder.Hex("#1d2e4d");
        private static readonly Color32 ColCastIronWok       = GhibliMeshBuilder.Hex("#363d45");
        private static readonly Color32 ColSilverBark        = GhibliMeshBuilder.Hex("#c4c9bb");
        private static readonly Color32 ColLichenSilver      = GhibliMeshBuilder.Hex("#b7b2a4");
        private static readonly Color32 ColSilverTeaBud      = GhibliMeshBuilder.Hex("#edf5e8");
        private static readonly Color32 ColRoastedTea        = GhibliMeshBuilder.Hex("#2e3d2b");
        private static readonly Color32 ColBeeswaxGold       = GhibliMeshBuilder.Hex("#e8b038");
        private static readonly Color32 ColHoneyAmberDeep    = GhibliMeshBuilder.Hex("#cf731d");
        private static readonly Color32 ColCeladonCup        = GhibliMeshBuilder.Hex("#cdd8c8");
        private static readonly Color32 ColRubberTire        = GhibliMeshBuilder.Hex("#2c333b");
        private static readonly Color32 ColJadeStream        = GhibliMeshBuilder.Hex("#6bd4c6");
        private static readonly Color32 ColFestoonBulb       = GhibliMeshBuilder.Hex("#ffe094", nightGlow: 249);
        private static readonly Color32 ColOrchidBlush       = GhibliMeshBuilder.Hex("#f2b6cc");
        private static readonly Color32 ColGarlicIvory       = GhibliMeshBuilder.Hex("#f3eee2");
        private static readonly Color32 ColChiliBright       = GhibliMeshBuilder.Hex("#d62b22");
        private static readonly Color32 ColBrassTack         = GhibliMeshBuilder.Hex("#cfa94e");

        // =====================================================================
        // 1. DOGLEG CFRD DAM, INTAKE MONOLITH & SE EVN SCENIC BELVEDERE STELE
        // =====================================================================

        public static Mesh BuildDoglegCfrdDamMesh(Vector2[] crestPolylineXZ, SpillwayManifest spillway, HydraulicDatumManifest hyd)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            if (crestPolylineXZ == null || crestPolylineXZ.Length < 2)
            {
                return b.ToMesh("EmptyDam");
            }

            float crestY = hyd != null ? hyd.dam_crest_y : 96.5f;
            float resWaterY = hyd != null ? hyd.reservoir_water_y : 92.0f;
            Vector2 weirCenter = spillway != null && spillway.weir_center_xz != null && spillway.weir_center_xz.Length >= 2
                ? new Vector2(spillway.weir_center_xz[0], spillway.weir_center_xz[1])
                : new Vector2(-103.02f, 154.59f);
            float spillwayGapRadius = (spillway != null ? spillway.weir_width_m : 91.1f) * 0.505f;

            // Along dam_crest_polyline_xz (running NW -> SE):
            //   tangent = (+X, -Z) (SE-ward)
            //   right   = (tangent.z, 0, -tangent.x) = (-X, -Z) -> SW DOWNSTREAM (facing cameras & tailrace!)
            //   -right  = (+X, +Z) -> NE UPSTREAM (facing 92m Na Hang reservoir!)
            List<Vector3> currentRun = new List<Vector3>(48);
            int runIndex = 0;

            void FlushRun()
            {
                if (currentRun.Count >= 2)
                {
                    AppendSculptedDamRun(b, currentRun, crestY, resWaterY, runIndex);
                    runIndex++;
                }
                currentRun.Clear();
            }

            for (int i = 0; i < crestPolylineXZ.Length - 1; i++)
            {
                Vector2 p0 = crestPolylineXZ[i];
                Vector2 p1 = crestPolylineXZ[i + 1];
                float segLen = Vector2.Distance(p0, p1);
                int steps = Mathf.Max(1, Mathf.CeilToInt(segLen / 14.0f));
                for (int s = 0; s <= steps; s++)
                {
                    if (i > 0 && s == 0) continue;
                    Vector2 pt = Vector2.Lerp(p0, p1, s / (float)steps);
                    if (Vector2.Distance(pt, weirCenter) < spillwayGapRadius)
                    {
                        FlushRun();
                    }
                    else
                    {
                        currentRun.Add(new Vector3(pt.x, crestY, pt.y));
                    }
                }
            }
            FlushRun();

            // SE Abutment EVN Scenic Belvedere Plaza & Crimson-Gold Landmark Stele at the SE terminus
            Vector2 seEnd = crestPolylineXZ[crestPolylineXZ.Length - 1];
            Vector2 sePrev = crestPolylineXZ[crestPolylineXZ.Length - 2];
            Vector2 seDir2 = (seEnd - sePrev).normalized;
            Vector3 seFwd = new Vector3(seDir2.x, 0f, seDir2.y);
            AppendSeBelvederePlazaAndStele(b, new Vector3(seEnd.x, crestY, seEnd.y), seFwd);

            return b.ToMesh("DoglegCFRDDam_Mesh");
        }

        private static void AppendNwGravityAbutmentWing(
            GhibliMeshBuilder b,
            List<Vector3> run,
            float crestY,
            float resWaterY)
        {
            // Compact concrete gravity abutment wall seated into the NW rock/forested bluff above y = 68.5m
            // (matches ref_02.jpg & ref_05.jpg — never sweeps a 4-tier rockfill embankment across the plunge pool!)
            int n = run.Count;
            const float crestHalfW = 6.7f;
            const float wingBottomY = 68.5f;
            const float uBatter = 0.20f;
            const float dBatter = 0.16f;

            Vector3[] tangents = new Vector3[n];
            Vector3[] rights = new Vector3[n];
            Vector3[] uCrest = new Vector3[n];
            Vector3[] uWaterHigh = new Vector3[n];
            Vector3[] uWaterLow = new Vector3[n];
            Vector3[] uBase = new Vector3[n];
            Vector3[] dCrest = new Vector3[n];
            Vector3[] dMid = new Vector3[n];
            Vector3[] dBase = new Vector3[n];

            for (int i = 0; i < n; i++)
            {
                Vector3 tang;
                if (i == 0) tang = run[1] - run[0];
                else if (i == n - 1) tang = run[n - 1] - run[n - 2];
                else tang = run[i + 1] - run[i - 1];
                tang.y = 0f;
                if (tang.sqrMagnitude < 1e-6f) tang = new Vector3(0.71f, 0f, -0.71f);
                tang.Normalize();
                tangents[i] = tang;
                rights[i] = new Vector3(tang.z, 0f, -tang.x);
            }

            float yWL1 = resWaterY + 0.8f;
            float yWL0 = resWaterY - 2.2f;
            float yMid = Mathf.Lerp(crestY, wingBottomY, 0.48f);

            for (int i = 0; i < n; i++)
            {
                Vector3 c = run[i];
                Vector3 dn = rights[i];

                uCrest[i]     = c - dn * crestHalfW;
                uWaterHigh[i] = new Vector3(c.x, yWL1, c.z) - dn * (crestHalfW + (crestY - yWL1) * uBatter);
                uWaterLow[i]  = new Vector3(c.x, yWL0, c.z) - dn * (crestHalfW + (crestY - yWL0) * uBatter);
                uBase[i]      = new Vector3(c.x, wingBottomY, c.z) - dn * (crestHalfW + (crestY - wingBottomY) * uBatter);

                dCrest[i] = c + dn * crestHalfW;
                dMid[i]   = new Vector3(c.x, yMid, c.z) + dn * (crestHalfW + (crestY - yMid) * dBatter);
                dBase[i]  = new Vector3(c.x, wingBottomY, c.z) + dn * (crestHalfW + (crestY - wingBottomY) * dBatter);
            }

            for (int i = 0; i < n - 1; i++)
            {
                Vector3 dn = (rights[i] + rights[i + 1]).normalized;
                Vector3 upHint = -dn + Vector3.up * 0.25f;
                Vector3 dnHint = dn + Vector3.up * 0.20f;

                // Upstream concrete gravity face + waterline mineral band
                b.AddRibbonQuad(uWaterHigh[i], uWaterHigh[i + 1], uCrest[i + 1], uCrest[i],
                    ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upHint);
                b.AddRibbonQuad(uWaterLow[i], uWaterLow[i + 1], uWaterHigh[i + 1], uWaterHigh[i],
                    ColConcreteWaterline, ColConcreteWaterline, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upHint);
                b.AddRibbonQuad(uBase[i], uBase[i + 1], uWaterLow[i + 1], uWaterLow[i],
                    ColConcreteWaterline, ColConcreteWaterline, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upHint);

                // Crest asphalt deck
                b.AddQuad(uCrest[i], dCrest[i], dCrest[i + 1], uCrest[i + 1], ColAsphalt, Vector3.up);

                // Downstream compact concrete gravity wall seated into NW mountain bluff (above y = 68.5m)
                b.AddRibbonQuad(dMid[i], dMid[i + 1], dCrest[i + 1], dCrest[i],
                    ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnHint);
                b.AddRibbonQuad(dBase[i], dBase[i + 1], dMid[i + 1], dMid[i],
                    ColRiprapStone, ColRiprapStone, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnHint);

                // Monolith vertical contraction joint rib on downstream gravity wall
                Vector3 jSeg = dCrest[i] - dBase[i];
                if (jSeg.sqrMagnitude > 1f)
                {
                    b.AddBox((dCrest[i] + dBase[i]) * 0.5f + dn * 0.14f, new Vector3(0.32f, 0.26f, jSeg.magnitude), ColConcreteWeathered,
                        Quaternion.LookRotation(jSeg.normalized, dnHint));
                }

                // Crest markings, wave parapet, sidewalk, W-beam guardrail & streetlamp
                Vector3 a = run[i];
                Vector3 c = run[i + 1];
                Vector3 segVec = c - a;
                float len = segVec.magnitude;
                if (len >= 0.8f)
                {
                    Quaternion rot = Quaternion.LookRotation(segVec / len, Vector3.up);
                    Vector3 mid = (a + c) * 0.5f;

                    b.AddBox(mid + Vector3.up * 0.06f, new Vector3(0.28f, 0.06f, len * 0.52f), ColCreamMarking, rot);
                    b.AddBox(mid - dn * 5.1f + Vector3.up * 0.05f, new Vector3(0.18f, 0.05f, len), ColCreamMarking, rot);
                    b.AddBox(mid + dn * 4.8f + Vector3.up * 0.05f, new Vector3(0.18f, 0.05f, len), ColCreamMarking, rot);

                    b.AddBox(mid - dn * 6.25f + Vector3.up * 0.62f, new Vector3(0.62f, 1.24f, len + 0.25f), ColConcreteSunlit, rot);
                    b.AddBox(mid - dn * 6.32f + Vector3.up * 1.28f, new Vector3(0.82f, 0.18f, len + 0.25f), ColConcreteIvory, rot);

                    b.AddBox(mid + dn * 5.85f + Vector3.up * 0.14f, new Vector3(1.55f, 0.28f, len + 0.2f), ColConcreteWeathered, rot);
                    b.AddBox(mid + dn * 6.48f + Vector3.up * 0.54f, new Vector3(0.14f, 0.22f, len + 0.2f), ColSteelGalv, rot);
                    b.AddBox(mid + dn * 6.48f + Vector3.up * 0.86f, new Vector3(0.14f, 0.22f, len + 0.2f), ColSteelGalv, rot);
                    b.AddBox(a + dn * 6.52f + Vector3.up * 0.52f, new Vector3(0.16f, 1.04f, 0.16f), ColSteelDark, rot);

                    if (i % 2 == 0)
                    {
                        AppendGooseneckStreetlamp(b, a + dn * 6.15f + Vector3.up * 0.26f, -dn, 7.2f, 1.65f);
                    }
                }
            }

            b.AddQuad(uBase[0], dBase[0], dCrest[0], uCrest[0], ColConcreteWeathered, -tangents[0]);
            b.AddQuad(dBase[n - 1], uBase[n - 1], uCrest[n - 1], dCrest[n - 1], ColConcreteWeathered, tangents[n - 1]);
        }

        private static void AppendSculptedDamRun(
            GhibliMeshBuilder b,
            List<Vector3> run,
            float crestY,
            float resWaterY,
            int runIndex)
        {
            if (runIndex == 0)
            {
                AppendNwGravityAbutmentWing(b, run, crestY, resWaterY);
                return;
            }

            int n = run.Count;
            const float crestHalfW = 6.7f;
            const float foundationBottomY = 33.0f;

            Vector3[] rights = new Vector3[n];
            Vector3[] tangents = new Vector3[n];
            float[] intakeFactor = new float[n];

            // Cross-section station points from NE upstream toe -> crest -> 4-tier SW downstream rockfill & 3 berms
            Vector3[] uToe = new Vector3[n];
            Vector3[] uWaterLow = new Vector3[n];
            Vector3[] uWaterHigh = new Vector3[n];
            Vector3[] uCrest = new Vector3[n];
            Vector3[] dCrest = new Vector3[n];
            Vector3[] dT1Bot = new Vector3[n];
            Vector3[] dB1Out = new Vector3[n];
            Vector3[] dT2Bot = new Vector3[n];
            Vector3[] dB2Out = new Vector3[n];
            Vector3[] dT3Bot = new Vector3[n];
            Vector3[] dB3Out = new Vector3[n];
            Vector3[] dToe = new Vector3[n];

            for (int i = 0; i < n; i++)
            {
                Vector3 tang;
                if (i == 0) tang = run[1] - run[0];
                else if (i == n - 1) tang = run[n - 1] - run[n - 2];
                else tang = run[i + 1] - run[i - 1];
                tang.y = 0f;
                if (tang.sqrMagnitude < 1e-6f) tang = new Vector3(0.71f, 0f, -0.71f);
                tang.Normalize();
                tangents[i] = tang;
                rights[i] = new Vector3(tang.z, 0f, -tang.x);
            }

            // Smooth wide-toe miter normals across dogleg bends so 90m toe offsets never fold over themselves
            for (int pass = 0; pass < 3; pass++)
            {
                Vector3[] smoothed = new Vector3[n];
                smoothed[0] = rights[0];
                smoothed[n - 1] = rights[n - 1];
                for (int i = 1; i < n - 1; i++)
                {
                    Vector3 m = rights[i - 1] * 0.25f + rights[i] * 0.50f + rights[i + 1] * 0.25f;
                    smoothed[i] = m.sqrMagnitude > 1e-6f ? m.normalized : rights[i];
                }
                rights = smoothed;
            }

            for (int i = 0; i < n; i++)
            {
                // SW downstream unit normal
                Vector3 dnRight = rights[i];

                Vector3 c = run[i];
                // Between NW spillway (-77, 132) and dogleg knee (+68, 91) sits the Powerhouse at (-26.3, 55.6):
                // use compact concrete gravity intake monolith profile so we never bury the Powerhouse hall!
                float rockfillBlend = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((c.x - 36.0f) / 42.0f));
                intakeFactor[i] = 1.0f - rockfillBlend;

                // Upstream 1:1.4 sloped reinforced-concrete face slab (-dnRight = NE into reservoir)
                float uSlope = Mathf.Lerp(0.35f, 1.35f, rockfillBlend);
                float yWL0 = resWaterY - 2.2f;
                float yWL1 = resWaterY + 0.8f;
                uCrest[i]     = c - dnRight * crestHalfW;
                uWaterHigh[i] = new Vector3(c.x, yWL1, c.z) - dnRight * (crestHalfW + (crestY - yWL1) * uSlope);
                uWaterLow[i]  = new Vector3(c.x, yWL0, c.z) - dnRight * (crestHalfW + (crestY - yWL0) * uSlope);
                uToe[i]       = new Vector3(c.x, foundationBottomY, c.z) - dnRight * (crestHalfW + (crestY - foundationBottomY) * uSlope);

                // Downstream 4-tier rockfill & 3 stone-curbed inspection berms (+dnRight = SW downstream)
                float dSlope = Mathf.Lerp(0.28f, 1.38f, rockfillBlend);
                float bermW = Mathf.Lerp(0.8f, 3.8f, rockfillBlend);

                float yB1 = crestY - 12.0f;
                float yB2 = crestY - 24.0f;
                float yB3 = crestY - 36.0f;

                float r0 = crestHalfW;
                float rT1 = r0 + 12.0f * dSlope;
                float rB1 = rT1 + bermW;
                float rT2 = rB1 + 12.0f * dSlope;
                float rB2 = rT2 + bermW;
                float rT3 = rB2 + 12.0f * dSlope;
                float rB3 = rT3 + bermW;
                float rToe = rB3 + (yB3 - foundationBottomY) * Mathf.Lerp(0.35f, 1.25f, rockfillBlend);

                dCrest[i] = c + dnRight * r0;
                dT1Bot[i] = new Vector3(c.x, yB1, c.z) + dnRight * rT1;
                dB1Out[i] = new Vector3(c.x, yB1, c.z) + dnRight * rB1;
                dT2Bot[i] = new Vector3(c.x, yB2, c.z) + dnRight * rT2;
                dB2Out[i] = new Vector3(c.x, yB2, c.z) + dnRight * rB2;
                dT3Bot[i] = new Vector3(c.x, yB3, c.z) + dnRight * rT3;
                dB3Out[i] = new Vector3(c.x, yB3, c.z) + dnRight * rB3;
                dToe[i]   = new Vector3(c.x, foundationBottomY, c.z) + dnRight * rToe;
            }

            for (int i = 0; i < n - 1; i++)
            {
                Vector3 dn = (rights[i] + rights[i + 1]).normalized;
                Vector3 upSlopeHint = -dn + Vector3.up * 0.55f;
                Vector3 dnSlopeHint = dn + Vector3.up * 0.55f;
                bool isIntakeSection = (intakeFactor[i] + intakeFactor[i + 1]) * 0.5f > 0.55f;

                // 1. Upstream concrete face slab + reservoir mineral waterline band
                b.AddRibbonQuad(uWaterHigh[i], uWaterHigh[i + 1], uCrest[i + 1], uCrest[i],
                    ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upSlopeHint);
                b.AddRibbonQuad(uWaterLow[i], uWaterLow[i + 1], uWaterHigh[i + 1], uWaterHigh[i],
                    ColConcreteWaterline, ColConcreteWaterline, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upSlopeHint);
                b.AddRibbonQuad(uToe[i], uToe[i + 1], uWaterLow[i + 1], uWaterLow[i],
                    ColRiprapDark, ColRiprapDark, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upSlopeHint);

                // Vertical monolith contraction joint rib on upstream concrete slab
                Vector3 jTop = uCrest[i] - dn * 0.08f;
                Vector3 jBot = uWaterLow[i] - dn * 0.08f;
                Vector3 jSeg = jTop - jBot;
                if (jSeg.sqrMagnitude > 1f)
                {
                    b.AddBox((jTop + jBot) * 0.5f, new Vector3(0.24f, 0.18f, jSeg.magnitude), ColConcreteWeathered, Quaternion.LookRotation(jSeg.normalized, upSlopeHint));
                }

                // 2. Crest weathered asphalt roadway
                b.AddQuad(uCrest[i], dCrest[i], dCrest[i + 1], uCrest[i + 1], ColAsphalt, Vector3.up);

                // 3. Downstream 4 sloped tiers + 3 horizontal stone-curbed inspection berms
                Color32 slopeTop = isIntakeSection ? ColConcreteSunlit : ColRiprapLight;
                Color32 slopeMid = isIntakeSection ? ColConcreteWeathered : ColRiprapStone;
                Color32 slopeBot = isIntakeSection ? ColRiprapStone : ColRiprapDark;
                Color32 bermCol  = isIntakeSection ? ColConcreteSunlit : ColBuffLimestone;

                b.AddRibbonQuad(dT1Bot[i], dT1Bot[i + 1], dCrest[i + 1], dCrest[i], slopeMid, slopeMid, slopeTop, slopeTop, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnSlopeHint);
                b.AddQuad(dT1Bot[i], dB1Out[i], dB1Out[i + 1], dT1Bot[i + 1], bermCol, Vector3.up);

                b.AddRibbonQuad(dT2Bot[i], dT2Bot[i + 1], dB1Out[i + 1], dB1Out[i], slopeMid, slopeMid, slopeTop, slopeTop, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnSlopeHint);
                b.AddQuad(dT2Bot[i], dB2Out[i], dB2Out[i + 1], dT2Bot[i + 1], bermCol, Vector3.up);

                b.AddRibbonQuad(dT3Bot[i], dT3Bot[i + 1], dB2Out[i + 1], dB2Out[i], slopeBot, slopeBot, slopeMid, slopeMid, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnSlopeHint);
                b.AddQuad(dT3Bot[i], dB3Out[i], dB3Out[i + 1], dT3Bot[i + 1], ColMossStone, Vector3.up);

                b.AddRibbonQuad(dToe[i], dToe[i + 1], dB3Out[i + 1], dB3Out[i], ColRiprapDark, ColRiprapDark, slopeBot, slopeBot, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, dnSlopeHint);

                // Stone curb coping lips along the 3 downstream berms on the rockfill embankment
                if (!isIntakeSection)
                {
                    Vector3 b1Seg = dB1Out[i + 1] - dB1Out[i];
                    float bLen = b1Seg.magnitude;
                    if (bLen > 0.5f)
                    {
                        Quaternion bRot = Quaternion.LookRotation(b1Seg / bLen, Vector3.up);
                        b.AddBox((dB1Out[i] + dB1Out[i + 1]) * 0.5f + Vector3.up * 0.24f - dn * 0.28f, new Vector3(0.55f, 0.48f, bLen + 0.2f), ColConcreteSunlit, bRot);
                        b.AddBox((dB2Out[i] + dB2Out[i + 1]) * 0.5f + Vector3.up * 0.24f - dn * 0.28f, new Vector3(0.55f, 0.48f, bLen + 0.2f), ColConcreteSunlit, bRot);
                        b.AddBox((dB3Out[i] + dB3Out[i + 1]) * 0.5f + Vector3.up * 0.22f - dn * 0.28f, new Vector3(0.55f, 0.44f, bLen + 0.2f), ColConcreteWeathered, bRot);
                    }
                }
                else
                {
                    // Monumental concrete intake buttress piers & sloped penstock chutes behind Powerhouse (visible in Preset powerhouse_grid!)
                    Vector3 midCrest = (run[i] + run[i + 1]) * 0.5f;
                    Quaternion segRot = Quaternion.LookRotation((run[i + 1] - run[i]).normalized, Vector3.up);
                    b.AddFrustumBox(
                        new Vector3(midCrest.x, foundationBottomY, midCrest.z) + dn * 12.5f,
                        new Vector2(12.0f, 3.6f),
                        new Vector2(6.5f, 2.8f),
                        crestY - foundationBottomY - 0.3f,
                        ColConcreteWeathered,
                        ColConcreteSunlit,
                        segRot);

                    // Upstream trashrack slot frame on NE side
                    b.AddBox(midCrest - dn * 7.2f - Vector3.up * 5.5f, new Vector3(1.8f, 12.0f, 2.6f), ColConcreteSunlit, segRot);
                    b.AddBox(midCrest - dn * 7.6f - Vector3.up * 6.5f, new Vector3(0.8f, 9.0f, 7.5f), ColSluiceVoid, segRot);
                }

                // 4. Crest Highway Details: Markings, Upstream Wave Parapet, Downstream Sidewalk, Double W-Beam Guardrail & Curved Streetlamps
                Vector3 a = run[i];
                Vector3 c = run[i + 1];
                Vector3 segVec = c - a;
                float len = segVec.magnitude;
                if (len >= 0.8f)
                {
                    Quaternion rot = Quaternion.LookRotation(segVec / len, Vector3.up);
                    Vector3 mid = (a + c) * 0.5f;

                    // Dashed cream centerline + continuous cream edge stripes
                    b.AddBox(mid + Vector3.up * 0.06f, new Vector3(0.28f, 0.06f, len * 0.52f), ColCreamMarking, rot);
                    b.AddBox(mid - dn * 5.1f + Vector3.up * 0.05f, new Vector3(0.18f, 0.05f, len), ColCreamMarking, rot);
                    b.AddBox(mid + dn * 4.8f + Vector3.up * 0.05f, new Vector3(0.18f, 0.05f, len), ColCreamMarking, rot);

                    // Upstream (-dn) 1.25m solid concrete wave-deflector parapet + coping cap
                    b.AddBox(mid - dn * 6.25f + Vector3.up * 0.62f, new Vector3(0.62f, 1.24f, len + 0.25f), ColConcreteSunlit, rot);
                    b.AddBox(mid - dn * 6.32f + Vector3.up * 1.28f, new Vector3(0.82f, 0.18f, len + 0.25f), ColConcreteIvory, rot);

                    // Downstream (+dn) raised pedestrian sidewalk + double-tier galvanized W-beam highway guardrail on steel posts
                    b.AddBox(mid + dn * 5.85f + Vector3.up * 0.14f, new Vector3(1.55f, 0.28f, len + 0.2f), ColConcreteWeathered, rot);
                    b.AddBox(mid + dn * 6.48f + Vector3.up * 0.54f, new Vector3(0.14f, 0.22f, len + 0.2f), ColSteelGalv, rot);
                    b.AddBox(mid + dn * 6.48f + Vector3.up * 0.86f, new Vector3(0.14f, 0.22f, len + 0.2f), ColSteelGalv, rot);
                    b.AddBox(a + dn * 6.52f + Vector3.up * 0.52f, new Vector3(0.16f, 1.04f, 0.16f), ColSteelDark, rot);
                    b.AddBox((a + c) * 0.5f + dn * 6.52f + Vector3.up * 0.52f, new Vector3(0.16f, 1.04f, 0.16f), ColSteelDark, rot);

                    // Curved single-arm streetlamps along downstream sidewalk every ~28m
                    if (i % 2 == 0)
                    {
                        Vector3 lampBase = a + dn * 6.15f + Vector3.up * 0.26f;
                        AppendGooseneckStreetlamp(b, lampBase, -dn, 7.2f, 1.65f);
                    }
                }
            }

            // End caps of embankment run
            b.AddQuad(uToe[0], dToe[0], dCrest[0], uCrest[0], ColConcreteWeathered, -tangents[0]);
            b.AddQuad(dToe[n - 1], uToe[n - 1], uCrest[n - 1], dCrest[n - 1], ColConcreteWeathered, tangents[n - 1]);

            // Main SE Embankment Special Hero Features (Stepped Maintenance Stairways, Guard Kiosk & Tier-2 Vietnamese Slope Banner!)
            if (runIndex >= 1 && n >= 10)
            {
                // 3 stepped concrete maintenance stairways climbing the downstream rockfill slope
                int[] stairStations = { Mathf.Clamp(n / 4, 2, n - 3), Mathf.Clamp(n / 2, 3, n - 3), Mathf.Clamp((n * 3) / 4, 4, n - 3) };
                foreach (int stIdx in stairStations)
                {
                    if (intakeFactor[stIdx] > 0.35f) continue;
                    AppendEmbankmentMaintenanceStairway(b, dCrest[stIdx], dB3Out[stIdx], rights[stIdx], tangents[stIdx]);
                }

                // Crest guard kiosk near the dogleg knee (first rockfill station)
                for (int k = 1; k < n - 2; k++)
                {
                    if (intakeFactor[k] < 0.2f)
                    {
                        Quaternion kRot = Quaternion.LookRotation(tangents[k], Vector3.up);
                        Vector3 kioskPos = run[k] + rights[k] * 7.8f;
                        b.AddFrustumBox(kioskPos - Vector3.up * 4.5f, new Vector2(4.6f, 4.6f), new Vector2(4.0f, 4.0f), 4.65f, ColRiprapDark, ColConcreteWeathered, kRot);
                        b.AddBox(kioskPos + Vector3.up * 1.55f, new Vector3(3.4f, 2.8f, 3.4f), ColConcreteIvory, kRot);
                        b.AddBox(kioskPos - rights[k] * 1.72f + Vector3.up * 1.65f, new Vector3(0.12f, 1.15f, 1.85f), ColAmberWindow, kRot);
                        b.AddHippedRoof(kioskPos + Vector3.up * 2.95f, 4.4f, 1.15f, 4.4f, 0.35f, ColTerracotta, ColDarkTimber, kRot);
                        break;
                    }
                }

                // Secondary intake gantry crane on the Powerhouse Intake Crest (around x = -18m)
                for (int k = 1; k < n - 2; k++)
                {
                    if (Mathf.Abs(run[k].x - (-18f)) < 12f)
                    {
                        Quaternion cRot = Quaternion.LookRotation(tangents[k], Vector3.up);
                        Vector3 icPos = run[k] - rights[k] * 2.2f;
                        b.AddBox(icPos + Vector3.up * 3.6f - tangents[k] * 3.8f, new Vector3(4.2f, 7.2f, 0.7f), ColGantryYellow, cRot);
                        b.AddBox(icPos + Vector3.up * 3.6f + tangents[k] * 3.8f, new Vector3(4.2f, 7.2f, 0.7f), ColGantryYellow, cRot);
                        b.AddBox(icPos + Vector3.up * 7.4f, new Vector3(4.8f, 1.2f, 9.2f), ColGantryYellow, cRot);
                        b.AddBox(icPos + Vector3.up * 8.4f, new Vector3(2.8f, 1.4f, 3.2f), ColOxideRedGate, cRot);
                        break;
                    }
                }

                // Bold Tier-2 Vietnamese Slope Banner: 'THỦY ĐIỆN TUYÊN QUANG' flanked by EVN crimson-gold star medallions!
                int bannerStart = -1;
                int bannerEnd = -1;
                for (int k = 0; k < n; k++)
                {
                    if (run[k].x >= 168f && bannerStart < 0) bannerStart = k;
                    if (run[k].x <= 312f) bannerEnd = k;
                }
                if (bannerStart >= 0 && bannerEnd > bannerStart + 3)
                {
                    AppendDamSlopeBanner(b, dB1Out[bannerStart], dT2Bot[bannerStart], dB1Out[bannerEnd], dT2Bot[bannerEnd], rights[(bannerStart + bannerEnd) / 2]);
                }
            }
        }

        private static void AppendEmbankmentMaintenanceStairway(
            GhibliMeshBuilder b,
            Vector3 topEdge,
            Vector3 botEdge,
            Vector3 dnRight,
            Vector3 tangent)
        {
            Quaternion rot = Quaternion.LookRotation(dnRight, Vector3.up);
            const int steps = 28;
            for (int s = 0; s < steps; s++)
            {
                float t = (s + 0.5f) / steps;
                Vector3 stPos = Vector3.Lerp(topEdge, botEdge, t) + Vector3.up * 0.28f;
                b.AddBox(stPos, new Vector3(2.2f, 0.45f, 1.85f), ColConcreteSunlit, rot);
            }
            // Stepped concrete side stringers + galvanized pipe handrails
            Vector3 span = botEdge - topEdge;
            float len = span.magnitude;
            if (len > 1f)
            {
                Quaternion slopeRot = Quaternion.LookRotation(span / len, Vector3.up);
                Vector3 mid = (topEdge + botEdge) * 0.5f;
                foreach (float side in new[] { -1.18f, 1.18f })
                {
                    b.AddBox(mid + tangent * side + Vector3.up * 0.45f, new Vector3(0.24f, 0.65f, len), ColConcreteWeathered, slopeRot);
                    b.AddBox(mid + tangent * side + Vector3.up * 1.18f, new Vector3(0.08f, 0.08f, len), ColSteelGalv, slopeRot);
                }
            }
        }

        private static void AppendDamSlopeBanner(
            GhibliMeshBuilder b,
            Vector3 topNW,
            Vector3 botNW,
            Vector3 topSE,
            Vector3 botSE,
            Vector3 dnRight)
        {
            Vector3 nOut = (dnRight + Vector3.up * 0.68f).normalized;
            Vector3 lift = nOut * 0.22f;

            Vector3 pTL = Vector3.Lerp(topNW, botNW, 0.14f) + lift;
            Vector3 pBL = Vector3.Lerp(topNW, botNW, 0.86f) + lift;
            Vector3 pTR = Vector3.Lerp(topSE, botSE, 0.14f) + lift;
            Vector3 pBR = Vector3.Lerp(topSE, botSE, 0.86f) + lift;

            // Framed grey-buff stone plaque & crisp painted cream border curb
            b.AddQuad(pBL, pBR, pTR, pTL, ColRiprapStone, nOut);
            Vector3 horiz = (pTR - pTL).normalized;
            Vector3 downSlope = (pBL - pTL).normalized;
            float bannerW = Vector3.Distance(pTL, pTR);
            float bannerH = Vector3.Distance(pTL, pBL);
            Quaternion faceRot = Quaternion.LookRotation(downSlope, nOut);

            b.AddBox((pTL + pTR) * 0.5f + nOut * 0.12f, new Vector3(bannerW, 0.24f, 0.48f), ColCreamMarking, faceRot);
            b.AddBox((pBL + pBR) * 0.5f + nOut * 0.12f, new Vector3(bannerW, 0.24f, 0.48f), ColCreamMarking, faceRot);
            b.AddBox((pTL + pBL) * 0.5f + nOut * 0.12f, new Vector3(0.55f, 0.24f, bannerH), ColCreamMarking, faceRot);
            b.AddBox((pTR + pBR) * 0.5f + nOut * 0.12f, new Vector3(0.55f, 0.24f, bannerH), ColCreamMarking, faceRot);

            // Twin EVN crimson-and-gold star medallions at banner ends
            foreach (float uEnd in new[] { 0.065f, 0.935f })
            {
                Vector3 mCenter = Vector3.Lerp((pTL + pBL) * 0.5f, (pTR + pBR) * 0.5f, uEnd) + nOut * 0.16f;
                b.AddBox(mCenter, new Vector3(4.2f, 0.26f, 4.2f), ColDaoCrimson, faceRot);
                b.AddBox(mCenter + nOut * 0.10f, new Vector3(2.1f, 0.22f, 2.1f), ColTurmericGold, faceRot * Quaternion.Euler(0f, 45f, 0f));
            }

            // Sculpted 3D Vietnamese vector-stroke concrete relief lettering: 'THỦY ĐIỆN TUYÊN QUANG'
            Vector3 upSlope = -downSlope;
            const string inscription = "THỦY ĐIỆN TUYÊN QUANG";
            float cw = bannerW * 0.0245f;
            float chH = bannerH * 0.60f;
            float strokeW = Mathf.Max(0.46f, cw * 0.165f);
            float cursorU = 0.143f;

            for (int idx = 0; idx < inscription.Length; idx++)
            {
                char ch = inscription[idx];
                if (ch == ' ')
                {
                    cursorU += 0.034f;
                    continue;
                }

                Vector3 charOrigin = Vector3.Lerp(pBL, pBR, cursorU) + upSlope * (bannerH * 0.17f) + nOut * 0.22f;
                float[] segs = GetVietnameseSlopeGlyphStrokes(ch);
                for (int s = 0; s + 3 < segs.Length; s += 4)
                {
                    Vector3 a = charOrigin + horiz * (segs[s] * cw) + upSlope * (segs[s + 1] * chH);
                    Vector3 c = charOrigin + horiz * (segs[s + 2] * cw) + upSlope * (segs[s + 3] * chH);
                    Vector3 delta = c - a;
                    float len = delta.magnitude;
                    if (len > 0.02f)
                    {
                        Quaternion sRot = Quaternion.LookRotation(delta / len, nOut);
                        b.AddBox((a + c) * 0.5f, new Vector3(strokeW, 0.30f, len + strokeW * 0.38f), ColCreamMarking, sRot);
                    }
                }
                cursorU += 0.034f;
            }
        }

        private static float[] GetVietnameseSlopeGlyphStrokes(char ch)
        {
            switch (ch)
            {
                case 'T':
                    return new[] { 0.04f, 0.84f, 0.96f, 0.84f,  0.50f, 0.00f, 0.50f, 0.84f };
                case 'H':
                    return new[] { 0.12f, 0.00f, 0.12f, 0.84f,  0.88f, 0.00f, 0.88f, 0.84f,  0.12f, 0.44f, 0.88f, 0.44f };
                case 'U':
                    return new[] { 0.14f, 0.18f, 0.14f, 0.84f,  0.14f, 0.18f, 0.34f, 0.02f,  0.34f, 0.02f, 0.66f, 0.02f,  0.66f, 0.02f, 0.86f, 0.18f,  0.86f, 0.18f, 0.86f, 0.84f };
                case 'Ủ':
                    return new[] { 0.14f, 0.16f, 0.14f, 0.74f,  0.14f, 0.16f, 0.34f, 0.02f,  0.34f, 0.02f, 0.66f, 0.02f,  0.66f, 0.02f, 0.86f, 0.16f,  0.86f, 0.16f, 0.86f, 0.74f,
                                   0.40f, 1.00f, 0.66f, 1.00f,  0.66f, 1.00f, 0.66f, 0.88f,  0.66f, 0.88f, 0.48f, 0.82f };
                case 'Y':
                    return new[] { 0.08f, 0.84f, 0.50f, 0.42f,  0.92f, 0.84f, 0.50f, 0.42f,  0.50f, 0.00f, 0.50f, 0.42f };
                case 'Đ':
                    return new[] { 0.20f, 0.02f, 0.20f, 0.84f,  0.20f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.90f, 0.64f,  0.90f, 0.64f, 0.90f, 0.22f,
                                   0.90f, 0.22f, 0.68f, 0.02f,  0.68f, 0.02f, 0.20f, 0.02f,  0.02f, 0.45f, 0.54f, 0.45f };
                case 'I':
                    return new[] { 0.50f, 0.02f, 0.50f, 0.84f,  0.24f, 0.84f, 0.76f, 0.84f,  0.24f, 0.02f, 0.76f, 0.02f };
                case 'Ê':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.74f,  0.16f, 0.74f, 0.86f, 0.74f,  0.16f, 0.38f, 0.76f, 0.38f,  0.16f, 0.02f, 0.86f, 0.02f,
                                   0.26f, 0.84f, 0.52f, 1.00f,  0.52f, 1.00f, 0.78f, 0.84f };
                case 'Ệ':
                    return new[] { 0.16f, 0.14f, 0.16f, 0.78f,  0.16f, 0.78f, 0.86f, 0.78f,  0.16f, 0.46f, 0.76f, 0.46f,  0.16f, 0.14f, 0.86f, 0.14f,
                                   0.26f, 0.86f, 0.52f, 1.02f,  0.52f, 1.02f, 0.78f, 0.86f,  0.43f, -0.03f, 0.59f, -0.03f };
                case 'N':
                    return new[] { 0.12f, 0.00f, 0.12f, 0.84f,  0.12f, 0.84f, 0.88f, 0.00f,  0.88f, 0.00f, 0.88f, 0.84f };
                case 'Q':
                    return new[] { 0.14f, 0.20f, 0.14f, 0.66f,  0.14f, 0.66f, 0.32f, 0.84f,  0.32f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.86f, 0.66f,
                                   0.86f, 0.66f, 0.86f, 0.20f,  0.86f, 0.20f, 0.68f, 0.02f,  0.68f, 0.02f, 0.32f, 0.02f,  0.32f, 0.02f, 0.14f, 0.20f,
                                   0.56f, 0.24f, 0.94f, -0.05f };
                case 'A':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.84f,  0.50f, 0.84f, 0.92f, 0.00f,  0.24f, 0.30f, 0.76f, 0.30f };
                case 'Á':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.76f,  0.50f, 0.76f, 0.92f, 0.00f,  0.24f, 0.28f, 0.76f, 0.28f,
                                   0.48f, 0.84f, 0.74f, 1.02f };
                case 'À':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.76f,  0.50f, 0.76f, 0.92f, 0.00f,  0.24f, 0.28f, 0.76f, 0.28f,
                                   0.52f, 0.84f, 0.26f, 1.02f };
                case 'Ẩ':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.72f,  0.50f, 0.72f, 0.92f, 0.00f,  0.24f, 0.26f, 0.76f, 0.26f,
                                   0.26f, 0.78f, 0.50f, 0.92f,  0.50f, 0.92f, 0.74f, 0.78f,
                                   0.66f, 1.04f, 0.84f, 1.04f,  0.84f, 1.04f, 0.84f, 0.92f,  0.84f, 0.92f, 0.70f, 0.88f };
                case 'Â':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.74f,  0.50f, 0.74f, 0.92f, 0.00f,  0.24f, 0.28f, 0.76f, 0.28f,
                                   0.26f, 0.82f, 0.50f, 1.00f,  0.50f, 1.00f, 0.74f, 0.82f };
                case 'B':
                    return new[] { 0.14f, 0.02f, 0.14f, 0.84f,  0.14f, 0.84f, 0.66f, 0.84f,  0.66f, 0.84f, 0.84f, 0.70f,
                                   0.84f, 0.70f, 0.66f, 0.44f,  0.66f, 0.44f, 0.14f, 0.44f,  0.66f, 0.44f, 0.88f, 0.26f,
                                   0.88f, 0.26f, 0.68f, 0.02f,  0.68f, 0.02f, 0.14f, 0.02f };
                case 'C':
                    return new[] { 0.86f, 0.68f, 0.68f, 0.84f,  0.68f, 0.84f, 0.30f, 0.84f,  0.30f, 0.84f, 0.14f, 0.66f,
                                   0.14f, 0.66f, 0.14f, 0.18f,  0.14f, 0.18f, 0.30f, 0.02f,  0.30f, 0.02f, 0.68f, 0.02f,  0.68f, 0.02f, 0.86f, 0.18f };
                case 'D':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.84f,  0.16f, 0.84f, 0.64f, 0.84f,  0.64f, 0.84f, 0.88f, 0.64f,
                                   0.88f, 0.64f, 0.88f, 0.22f,  0.88f, 0.22f, 0.64f, 0.02f,  0.64f, 0.02f, 0.16f, 0.02f };
                case 'E':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.84f,  0.16f, 0.84f, 0.86f, 0.84f,  0.16f, 0.44f, 0.76f, 0.44f,  0.16f, 0.02f, 0.86f, 0.02f };
                case 'È':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.74f,  0.16f, 0.74f, 0.86f, 0.74f,  0.16f, 0.38f, 0.76f, 0.38f,  0.16f, 0.02f, 0.86f, 0.02f,
                                   0.58f, 0.84f, 0.32f, 1.02f };
                case 'Ế':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.70f,  0.16f, 0.70f, 0.86f, 0.70f,  0.16f, 0.36f, 0.76f, 0.36f,  0.16f, 0.02f, 0.86f, 0.02f,
                                   0.26f, 0.78f, 0.52f, 0.92f,  0.52f, 0.92f, 0.78f, 0.78f,  0.64f, 0.90f, 0.88f, 1.04f };
                case 'Ề':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.70f,  0.16f, 0.70f, 0.86f, 0.70f,  0.16f, 0.36f, 0.76f, 0.36f,  0.16f, 0.02f, 0.86f, 0.02f,
                                   0.26f, 0.78f, 0.52f, 0.92f,  0.52f, 0.92f, 0.78f, 0.78f,  0.40f, 0.90f, 0.16f, 1.04f };
                case 'Ể':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.70f,  0.16f, 0.70f, 0.86f, 0.70f,  0.16f, 0.36f, 0.76f, 0.36f,  0.16f, 0.02f, 0.86f, 0.02f,
                                   0.26f, 0.78f, 0.52f, 0.92f,  0.52f, 0.92f, 0.78f, 0.78f,
                                   0.66f, 1.04f, 0.84f, 1.04f,  0.84f, 1.04f, 0.84f, 0.92f,  0.84f, 0.92f, 0.70f, 0.88f };
                case 'G':
                    return new[] { 0.86f, 0.68f, 0.68f, 0.84f,  0.68f, 0.84f, 0.30f, 0.84f,  0.30f, 0.84f, 0.12f, 0.66f,  0.12f, 0.66f, 0.12f, 0.18f,
                                   0.12f, 0.18f, 0.30f, 0.02f,  0.30f, 0.02f, 0.72f, 0.02f,  0.72f, 0.02f, 0.88f, 0.18f,  0.88f, 0.18f, 0.88f, 0.42f,
                                   0.52f, 0.42f, 0.88f, 0.42f };
                case 'Ị':
                    return new[] { 0.50f, 0.14f, 0.50f, 0.84f,  0.24f, 0.84f, 0.76f, 0.84f,  0.24f, 0.14f, 0.76f, 0.14f,  0.42f, -0.02f, 0.58f, -0.02f };
                case 'K':
                    return new[] { 0.16f, 0.00f, 0.16f, 0.84f,  0.86f, 0.84f, 0.16f, 0.42f,  0.34f, 0.52f, 0.88f, 0.00f };
                case 'L':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.84f,  0.16f, 0.02f, 0.86f, 0.02f };
                case 'M':
                    return new[] { 0.10f, 0.00f, 0.10f, 0.84f,  0.10f, 0.84f, 0.50f, 0.34f,  0.50f, 0.34f, 0.90f, 0.84f,  0.90f, 0.84f, 0.90f, 0.00f };
                case 'O':
                    return new[] { 0.14f, 0.20f, 0.14f, 0.66f,  0.14f, 0.66f, 0.32f, 0.84f,  0.32f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.86f, 0.66f,
                                   0.86f, 0.66f, 0.86f, 0.20f,  0.86f, 0.20f, 0.68f, 0.02f,  0.68f, 0.02f, 0.32f, 0.02f,  0.32f, 0.02f, 0.14f, 0.20f };
                case 'Ổ':
                    return new[] { 0.14f, 0.18f, 0.14f, 0.58f,  0.14f, 0.58f, 0.32f, 0.72f,  0.32f, 0.72f, 0.68f, 0.72f,  0.68f, 0.72f, 0.86f, 0.58f,
                                   0.86f, 0.58f, 0.86f, 0.18f,  0.86f, 0.18f, 0.68f, 0.02f,  0.68f, 0.02f, 0.32f, 0.02f,  0.32f, 0.02f, 0.14f, 0.18f,
                                   0.26f, 0.78f, 0.50f, 0.92f,  0.50f, 0.92f, 0.74f, 0.78f,
                                   0.66f, 1.04f, 0.84f, 1.04f,  0.84f, 1.04f, 0.84f, 0.92f,  0.84f, 0.92f, 0.70f, 0.88f };
                case 'Ơ':
                case 'Ợ':
                    return new[] { 0.14f, 0.24f, 0.14f, 0.66f,  0.14f, 0.66f, 0.32f, 0.82f,  0.32f, 0.82f, 0.68f, 0.82f,  0.68f, 0.82f, 0.84f, 0.66f,
                                   0.84f, 0.66f, 0.84f, 0.24f,  0.84f, 0.24f, 0.68f, 0.10f,  0.68f, 0.10f, 0.32f, 0.10f,  0.32f, 0.10f, 0.14f, 0.24f,
                                   0.82f, 0.82f, 0.96f, 0.94f,  0.96f, 0.94f, 0.86f, 1.02f,  0.42f, -0.02f, 0.58f, -0.02f };
                case 'P':
                    return new[] { 0.14f, 0.00f, 0.14f, 0.84f,  0.14f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.86f, 0.68f,
                                   0.86f, 0.68f, 0.68f, 0.44f,  0.68f, 0.44f, 0.14f, 0.44f };
                case 'R':
                    return new[] { 0.14f, 0.00f, 0.14f, 0.84f,  0.14f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.86f, 0.68f,  0.86f, 0.68f, 0.68f, 0.46f,
                                   0.68f, 0.46f, 0.14f, 0.46f,  0.52f, 0.46f, 0.88f, 0.00f };
                case 'S':
                    return new[] { 0.84f, 0.72f, 0.66f, 0.84f,  0.66f, 0.84f, 0.28f, 0.84f,  0.28f, 0.84f, 0.14f, 0.68f,  0.14f, 0.68f, 0.30f, 0.48f,
                                   0.30f, 0.48f, 0.70f, 0.40f,  0.70f, 0.40f, 0.86f, 0.20f,  0.86f, 0.20f, 0.68f, 0.02f,  0.68f, 0.02f, 0.26f, 0.02f,  0.26f, 0.02f, 0.14f, 0.16f };
                case 'Ư':
                    return new[] { 0.14f, 0.18f, 0.14f, 0.82f,  0.14f, 0.18f, 0.34f, 0.02f,  0.34f, 0.02f, 0.66f, 0.02f,  0.66f, 0.02f, 0.84f, 0.18f,  0.84f, 0.18f, 0.84f, 0.82f,
                                   0.84f, 0.82f, 0.98f, 0.94f,  0.98f, 0.94f, 0.88f, 1.02f };
                case 'V':
                    return new[] { 0.10f, 0.84f, 0.50f, 0.00f,  0.50f, 0.00f, 0.90f, 0.84f };
                case 'X':
                    return new[] { 0.12f, 0.00f, 0.88f, 0.84f,  0.12f, 0.84f, 0.88f, 0.00f };
                default:
                    return new[] { 0.15f, 0.02f, 0.85f, 0.82f };
            }
        }

        private static void AppendSignboardReliefText(
            GhibliMeshBuilder b,
            Vector3 faceCenter,
            Quaternion boardRot,
            string inscription,
            float maxSpanWidthM,
            float charHeightM,
            float reliefDepthM,
            Color32 strokeColor)
        {
            if (string.IsNullOrEmpty(inscription)) return;

            // Outward normal is local +Z; standing in front looking -Z, left-to-right reading axis is -(local +X)!
            Vector3 outN = boardRot * Vector3.forward;
            Vector3 upDir = boardRot * Vector3.up;
            Vector3 rightDir = -(boardRot * Vector3.right);

            float units = 0f;
            for (int i = 0; i < inscription.Length; i++)
            {
                units += inscription[i] == ' ' ? 0.58f : 1.0f;
                if (i + 1 < inscription.Length && inscription[i] != ' ' && inscription[i + 1] != ' ')
                {
                    units += 0.24f;
                }
            }
            if (units < 0.1f) return;

            float cw = Mathf.Min(charHeightM * 0.76f, maxSpanWidthM / units);
            float totalW = units * cw;
            float strokeW = Mathf.Max(0.018f, charHeightM * 0.165f);
            float cursorX = -totalW * 0.5f;
            float baseOffsetY = -charHeightM * 0.44f;

            for (int i = 0; i < inscription.Length; i++)
            {
                char ch = inscription[i];
                if (ch == ' ')
                {
                    cursorX += 0.58f * cw;
                    continue;
                }

                Vector3 charOrigin = faceCenter + rightDir * cursorX + upDir * baseOffsetY + outN * (reliefDepthM * 0.5f);
                float[] segs = GetVietnameseSlopeGlyphStrokes(ch);
                for (int s = 0; s + 3 < segs.Length; s += 4)
                {
                    Vector3 a = charOrigin + rightDir * (segs[s] * cw) + upDir * (segs[s + 1] * charHeightM);
                    Vector3 c = charOrigin + rightDir * (segs[s + 2] * cw) + upDir * (segs[s + 3] * charHeightM);
                    Vector3 delta = c - a;
                    float len = delta.magnitude;
                    if (len > 0.004f)
                    {
                        Quaternion sRot = Quaternion.LookRotation(delta / len, outN);
                        b.AddBox((a + c) * 0.5f, new Vector3(strokeW, reliefDepthM, len + strokeW * 0.36f), strokeColor, sRot);
                    }
                }

                cursorX += cw;
                if (i + 1 < inscription.Length && inscription[i + 1] != ' ')
                {
                    cursorX += 0.24f * cw;
                }
            }
        }

        private static void AppendSeBelvederePlazaAndStele(GhibliMeshBuilder b, Vector3 seAnchor, Vector3 seFwd)
        {
            Vector3 dnRight = new Vector3(seFwd.z, 0f, -seFwd.x);
            Vector3 plazaCenter = seAnchor + seFwd * 8.5f + dnRight * 5.2f;
            Quaternion rot = Quaternion.LookRotation(seFwd, Vector3.up);

            // Deep battered stone-masonry belvedere bastion plunging 42m into the SE abutment slope
            b.AddCylinderY(plazaCenter - Vector3.up * 42.0f, 42.25f, 15.8f, 11.8f, 8, ColRiprapStone, rot);
            b.AddCylinderY(plazaCenter + Vector3.up * 0.02f, 0.32f, 11.6f, 11.4f, 8, ColBuffLimestone, rot);

            // Octagonal stone balustrade around the scenic overlook
            const int sides = 8;
            for (int i = 0; i < sides; i++)
            {
                if (i == 4 || i == 5) continue; // Open entrance toward dam crest highway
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

            // Stepped granite plinth + Red-and-Gold EVN Thủy Điện Tuyên Quang Landmark Stele
            b.AddCylinderY(plazaCenter + Vector3.up * 0.34f, 0.55f, 3.8f, 3.4f, 8, ColConcreteWeathered, rot);
            b.AddCylinderY(plazaCenter + Vector3.up * 0.89f, 0.52f, 2.7f, 2.4f, 8, ColConcreteSunlit, rot);
            b.AddFrustumBox(plazaCenter + Vector3.up * 1.41f, new Vector2(3.4f, 1.35f), new Vector2(2.85f, 1.05f), 5.6f, ColDaoCrimson, ColDaoCrimson, rot);
            b.AddBox(plazaCenter + Vector3.up * 4.2f, new Vector3(2.35f, 3.8f, 1.18f), ColTurmericGold, rot);
            b.AddBox(plazaCenter + Vector3.up * 4.2f, new Vector3(2.05f, 3.5f, 1.24f), ColDaoCrimson, rot);
            b.AddHippedRoof(plazaCenter + Vector3.up * 6.95f, 3.8f, 1.05f, 1.85f, 0.55f, ColTurmericGold, ColDaoCrimson, rot);
            // Nocturnal uplight bollards flanking stele
            b.AddBox(plazaCenter + rot * new Vector3(-2.1f, 1.15f, 1.6f), new Vector3(0.32f, 0.42f, 0.32f), ColLanternBulb, rot);
            b.AddBox(plazaCenter + rot * new Vector3( 2.1f, 1.15f, 1.6f), new Vector3(0.32f, 0.42f, 0.32f), ColLanternBulb, rot);
        }

        private static void AppendGooseneckStreetlamp(GhibliMeshBuilder b, Vector3 basePos, Vector3 overhangDir, float poleHeight, float reachM)
        {
            Vector3 dir = new Vector3(overhangDir.x, 0f, overhangDir.z);
            if (dir.sqrMagnitude < 1e-4f) dir = Vector3.forward;
            dir.Normalize();

            Vector3 p0 = basePos;
            Vector3 p1 = basePos + Vector3.up * (poleHeight * 0.78f);
            Vector3 p2 = basePos + Vector3.up * (poleHeight * 0.96f) + dir * (reachM * 0.42f);
            Vector3 p3 = basePos + Vector3.up * poleHeight + dir * reachM;

            b.AddTubeAlongPolyline(new[] { p0, p1, p2, p3 }, 0.13f, 0.065f, 6, ColSteelDark, ColSteelGalv);
            Quaternion headRot = Quaternion.LookRotation(dir, Vector3.up);
            b.AddBox(p3 + Vector3.up * 0.06f, new Vector3(0.34f, 0.12f, 0.56f), ColSteelGalv, headRot);
            b.AddBox(p3 - Vector3.up * 0.08f, new Vector3(0.28f, 0.18f, 0.46f), ColLanternBulb, headRot);
        }

        // =====================================================================
        // 2. NW 4-BAY SPILLWAY, TAINTER GATES, GANTRY CRANE, SKI-JUMP & MOLE
        // =====================================================================

        public static void BuildSpillwayMeshes(
            SpillwayManifest sp,
            HydraulicDatumManifest hyd,
            out Mesh concreteStructureMesh,
            out Mesh whitewaterSheetMesh)
        {
            GhibliMeshBuilder conc = new GhibliMeshBuilder();
            GhibliMeshBuilder foam = new GhibliMeshBuilder();

            SpillwayStationManifest[] st = sp != null && sp.stations != null ? sp.stations : Array.Empty<SpillwayStationManifest>();
            if (st.Length < 2)
            {
                concreteStructureMesh = conc.ToMesh("EmptySpillwayConc");
                whitewaterSheetMesh = foam.ToMesh("EmptySpillwayFoam");
                return;
            }

            float damCrestY = hyd != null ? hyd.dam_crest_y : 96.5f;
            float resWaterY = hyd != null ? hyd.reservoir_water_y : 92.0f;
            float tailraceY = hyd != null ? hyd.tailrace_water_y : 42.0f;
            float weirY     = hyd != null ? hyd.spillway_weir_y : 89.5f;

            Vector2 flowDir2 = new Vector2(sp.flow_dir_xz[0], sp.flow_dir_xz[1]).normalized;
            Vector3 flowFwd = new Vector3(flowDir2.x, 0f, flowDir2.y); // SW downstream (-0.53, 0, -0.85)
            Vector3 weirRight = new Vector3(flowFwd.z, 0f, -flowFwd.x); // NW-SE transverse axis
            Quaternion weirRot = Quaternion.LookRotation(flowFwd, Vector3.up);

            // 1. Inclined Concrete Chute (dốc nước), Longitudinal Contraction Joints, Battered Training Walls & -9m Bedrock Skirt
            int lastIdx = st.Length - 1;
            for (int i = 0; i < lastIdx; i++)
            {
                SpillwayStationManifest s0 = st[i];
                SpillwayStationManifest s1 = st[i + 1];

                // Upturned concave ski-jump flip-bucket curve across the final 3 stations!
                float flipLift0 = i >= lastIdx - 2 ? Mathf.Pow((i - (lastIdx - 2)) / 2.0f, 1.8f) * 2.15f : 0f;
                float flipLift1 = (i + 1) >= lastIdx - 2 ? Mathf.Pow(((i + 1) - (lastIdx - 2)) / 2.0f, 1.8f) * 2.15f : 0f;

                Vector3 c0 = new Vector3(s0.x, s0.y - 0.35f + flipLift0, s0.z);
                Vector3 c1 = new Vector3(s1.x, s1.y - 0.35f + flipLift1, s1.z);
                float hw0 = s0.width_m * 0.5f;
                float hw1 = s1.width_m * 0.5f;

                Vector3 f0L = c0 - weirRight * hw0, f0R = c0 + weirRight * hw0;
                Vector3 f1L = c1 - weirRight * hw1, f1R = c1 + weirRight * hw1;
                conc.AddRibbonQuad(f0L, f0R, f1R, f1L, ColConcreteSunlit, ColConcreteSunlit, ColConcreteWeathered, ColConcreteWeathered,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Vector3.up);

                // 3 longitudinal concrete chute divider / contraction joint strips
                foreach (float jf in new[] { -0.5f, 0f, 0.5f })
                {
                    Vector3 j0 = c0 + weirRight * (hw0 * jf) + Vector3.up * 0.08f;
                    Vector3 j1 = c1 + weirRight * (hw1 * jf) + Vector3.up * 0.08f;
                    Vector3 jSeg = j1 - j0;
                    if (jSeg.sqrMagnitude > 0.2f)
                    {
                        conc.AddBox((j0 + j1) * 0.5f, new Vector3(0.38f, 0.14f, jSeg.magnitude), ColConcreteWeathered, Quaternion.LookRotation(jSeg.normalized, Vector3.up));
                    }
                }

                // Deep battered concrete & riprap substructure down to y = 33.0m (zero air-gaps!)
                const float subBotY = 33.0f;
                Vector3 b0L = new Vector3(f0L.x, subBotY, f0L.z) - weirRight * 7.5f;
                Vector3 b0R = new Vector3(f0R.x, subBotY, f0R.z) + weirRight * 7.5f;
                Vector3 b1L = new Vector3(f1L.x, subBotY, f1L.z) - weirRight * 7.5f;
                Vector3 b1R = new Vector3(f1R.x, subBotY, f1R.z) + weirRight * 7.5f;
                conc.AddRibbonQuad(b0L, b1L, f1L + Vector3.up * 7.4f, f0L + Vector3.up * 7.4f,
                    ColRiprapDark, ColRiprapDark, ColConcreteWeathered, ColConcreteWeathered, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, -weirRight + Vector3.up * 0.25f);
                conc.AddRibbonQuad(b0R, b1R, f1R + Vector3.up * 7.4f, f0R + Vector3.up * 7.4f,
                    ColRiprapDark, ColRiprapDark, ColConcreteWeathered, ColConcreteWeathered, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, weirRight + Vector3.up * 0.25f);

                // Tall battered concrete side training walls + top coping + external counterfort buttresses
                Vector3 segDir = (c1 - c0).normalized;
                float segLen = Vector3.Distance(c0, c1) + 0.55f;
                Quaternion chuteSegRot = Quaternion.LookRotation(segDir, Vector3.up);
                Vector3 wL = (f0L + f1L) * 0.5f + Vector3.up * 3.6f - weirRight * 1.55f;
                Vector3 wR = (f0R + f1R) * 0.5f + Vector3.up * 3.6f + weirRight * 1.55f;
                conc.AddBox(wL, new Vector3(3.1f, 7.4f, segLen), ColConcreteSunlit, chuteSegRot);
                conc.AddBox(wR, new Vector3(3.1f, 7.4f, segLen), ColConcreteSunlit, chuteSegRot);
                conc.AddBox(wL + Vector3.up * 3.85f, new Vector3(3.5f, 0.36f, segLen), ColConcreteIvory, chuteSegRot);
                conc.AddBox(wR + Vector3.up * 3.85f, new Vector3(3.5f, 0.36f, segLen), ColConcreteIvory, chuteSegRot);

                if (i % 2 == 1)
                {
                    conc.AddFrustumBox(new Vector3(wL.x, subBotY, wL.z) - weirRight * 3.6f, new Vector2(4.2f, 2.8f), new Vector2(2.0f, 2.2f), wL.y + 3.2f - subBotY, ColRiprapDark, ColConcreteWeathered, weirRot);
                    conc.AddFrustumBox(new Vector3(wR.x, subBotY, wR.z) + weirRight * 3.6f, new Vector2(4.2f, 2.8f), new Vector2(2.0f, 2.2f), wR.y + 3.2f - subBotY, ColRiprapDark, ColConcreteWeathered, weirRot);
                }

                // Continuous per-vertex UV aerated whitewater sheet (+0.48m above concrete invert)
                float v0 = i / (float)lastIdx * 2.2f;
                float v1 = (i + 1) / (float)lastIdx * 2.2f;
                Vector3 wL0 = new Vector3(s0.x, c0.y + 0.52f, s0.z) - weirRight * (hw0 * 0.96f);
                Vector3 wR0 = new Vector3(s0.x, c0.y + 0.52f, s0.z) + weirRight * (hw0 * 0.96f);
                Vector3 wL1 = new Vector3(s1.x, c1.y + 0.52f, s1.z) - weirRight * (hw1 * 0.96f);
                Vector3 wR1 = new Vector3(s1.x, c1.y + 0.52f, s1.z) + weirRight * (hw1 * 0.96f);

                Color32 aer0 = new Color32((byte)Mathf.RoundToInt(Mathf.Clamp01(s0.aeration) * 255f), 255, 255, 246);
                Color32 aer1 = new Color32((byte)Mathf.RoundToInt(Mathf.Clamp01(s1.aeration) * 255f), 255, 255, 248);
                foam.AddRibbonQuad(
                    wL0, wR0, wR1, wL1,
                    aer0, aer0, aer1, aer1,
                    new Vector2(0.02f, v0), new Vector2(0.98f, v0), new Vector2(0.98f, v1), new Vector2(0.02f, v1),
                    Vector3.up);
            }

            // Massive Concrete Ski-Jump Flip-Bucket Deflector Block (mũi phun) at chute end
            SpillwayStationManifest lip = st[lastIdx];
            conc.AddFrustumBox(
                new Vector3(lip.x, 32.0f, lip.z) + flowFwd * 1.5f,
                new Vector2(lip.width_m + 14f, 14f),
                new Vector2(lip.width_m + 7.5f, 8.5f),
                lip.y + 2.1f - 32.0f,
                ColConcreteWaterline,
                ColConcreteSunlit,
                weirRot);

            // Left (NW) & Right (SE) Concrete Plunge-Pool Training Walls & Revetment Apron (ref_02.jpg & ref_05.jpg)
            AppendPlungePoolTrainingWalls(conc, lip, flowFwd, weirRight, tailraceY);

            // Upstream reservoir acceleration sheet feeding smoothly into the 4 spillway bays
            Vector3 weirOrigin = new Vector3(st[0].x, weirY, st[0].z);
            float totalW = sp.weir_width_m;
            Vector3 upStart = new Vector3(st[0].x, resWaterY - 0.12f, st[0].z) - flowFwd * 15.0f;
            Vector3 upEnd   = new Vector3(st[0].x, weirY + 0.42f, st[0].z);
            Color32 upCol0 = new Color32(28, 255, 255, 195);
            Color32 upCol1 = new Color32(64, 255, 255, 242);
            foam.AddRibbonQuad(
                upStart - weirRight * (totalW * 0.48f),
                upStart + weirRight * (totalW * 0.48f),
                upEnd   + weirRight * (totalW * 0.48f),
                upEnd   - weirRight * (totalW * 0.48f),
                upCol0, upCol0, upCol1, upCol1,
                new Vector2(0.03f, -0.35f), new Vector2(0.97f, -0.35f), new Vector2(0.97f, 0.0f), new Vector2(0.03f, 0.0f),
                Vector3.up);

            // Quadratic Bezier Ski-Jump Splashdown & Open Plunge-Pool Aerated Foam Wake (streaming SW along Dividing Mole, ref_05.jpg)
            Vector3 wakeP0 = new Vector3(lip.x, lip.y - 0.35f + 2.15f + 0.52f, lip.z); // Seamless match to chute whitewater lip (-176.94, 44.32, 36.22)
            Vector3 wakeP1 = new Vector3(-196.0f, tailraceY + 0.24f, 4.0f);
            Vector3 wakeP2 = new Vector3(-224.0f, tailraceY + 0.14f, -48.0f);

            const int wakeSteps = 22;
            Vector3 EvalWakePos(float t)
            {
                float omt = 1f - t;
                Vector3 xz = omt * omt * wakeP0 + 2f * omt * t * wakeP1 + t * t * wakeP2;
                float splashT = Mathf.Clamp01(t / 0.28f);
                float jetY = Mathf.Lerp(wakeP0.y, tailraceY + 0.24f, splashT * splashT) + Mathf.Sin(splashT * Mathf.PI) * 1.45f * (1f - splashT);
                float flatY = Mathf.Lerp(tailraceY + 0.24f, tailraceY + 0.12f, Mathf.Clamp01((t - 0.28f) / 0.72f));
                xz.y = t < 0.28f ? jetY : flatY;
                return xz;
            }

            Vector3 EvalWakeRight(float t)
            {
                float omt = 1f - t;
                Vector3 tang = 2f * omt * (wakeP1 - wakeP0) + 2f * t * (wakeP2 - wakeP1);
                tang.y = 0f;
                if (tang.sqrMagnitude < 1e-6f) return weirRight;
                tang.Normalize();
                return new Vector3(tang.z, 0f, -tang.x);
            }

            float EvalWakeHalfWidth(float t)
            {
                float startHW = lip.width_m * 0.48f;
                return t < 0.45f
                    ? Mathf.Lerp(startHW, 23.5f, t / 0.45f)
                    : Mathf.Lerp(23.5f, 13.5f, (t - 0.45f) / 0.55f);
            }

            byte EvalWakeAlpha(float t)
            {
                float a = t < 0.5f
                    ? Mathf.Lerp(246f, 150f, t * 2f)
                    : Mathf.Lerp(150f, 0f, (t - 0.5f) * 2f);
                return (byte)Mathf.RoundToInt(Mathf.Clamp(a, 0f, 255f));
            }

            for (int s = 0; s < wakeSteps; s++)
            {
                float t0 = s / (float)wakeSteps;
                float t1 = (s + 1) / (float)wakeSteps;
                Vector3 p0 = EvalWakePos(t0);
                Vector3 p1 = EvalWakePos(t1);
                Vector3 r0 = EvalWakeRight(t0);
                Vector3 r1 = EvalWakeRight(t1);
                float hw0 = EvalWakeHalfWidth(t0);
                float hw1 = EvalWakeHalfWidth(t1);
                byte a0 = EvalWakeAlpha(t0);
                byte a1 = EvalWakeAlpha(t1);
                byte aer0 = (byte)Mathf.RoundToInt(Mathf.Lerp(252f, 95f, t0));
                byte aer1 = (byte)Mathf.RoundToInt(Mathf.Lerp(252f, 80f, t1));
                float v0 = 2.2f + t0 * 1.6f;
                float v1 = 2.2f + t1 * 1.6f;

                foam.AddRibbonQuad(
                    p0 - r0 * hw0, p0 + r0 * hw0, p1 + r1 * hw1, p1 - r1 * hw1,
                    new Color32(aer0, 255, 255, a0), new Color32(aer0, 255, 255, a0),
                    new Color32(aer1, 255, 255, a1), new Color32(aer1, 255, 255, a1),
                    new Vector2(0.02f, v0), new Vector2(0.98f, v0), new Vector2(0.98f, v1), new Vector2(0.02f, v1),
                    Vector3.up);
            }

            // 2. NW 4-Bay Spillway Headworks, piers, Tainter gates, hoist bridge & portal gantry crane
            //    are now instantiated directly from spillway_headworks_4bay.glb.
            concreteStructureMesh = conc.ToMesh("NWSpillwayHeadworks_Mesh");
            whitewaterSheetMesh = foam.ToMesh("SpillwayWhitewater_Mesh");
        }

        private static void AppendPlungePoolTrainingWalls(
            GhibliMeshBuilder conc,
            SpillwayStationManifest lip,
            Vector3 flowFwd,
            Vector3 weirRight,
            float tailraceY)
        {
            // Note: flowFwd points SW (-0.53, 0, -0.85); +weirRight points NW (-0.85, 0, +0.53, left bank in ref_02 & ref_05);
            // -weirRight points SE (+0.85, 0, -0.53, right bank / Dividing Mole root in ref_02 & ref_05).
            Vector3 lipPos = new Vector3(lip.x, tailraceY, lip.z);
            float halfLip = lip.width_m * 0.5f;
            const float botY = 33.0f;

            // 1. Left (NW, +weirRight) Concrete Plunge Training Wall & Sloped Concrete Bank Revetment (ref_02.jpg & ref_05.jpg)
            (float sDown, float nwLat, float topY, float slopeW)[] nwStations =
            {
                (-3.0f,  halfLip + 1.5f,  50.8f,  3.2f),
                (18.0f,  halfLip + 6.5f,  50.2f,  4.8f),
                (44.0f,  halfLip + 12.5f, 49.0f,  7.2f),
                (78.0f,  halfLip + 16.5f, 47.6f,  9.5f),
                (114.0f, halfLip + 18.5f, 46.6f, 10.5f),
                (148.0f, halfLip + 19.5f, 45.8f, 11.0f)
            };

            int nwN = nwStations.Length;
            Vector3[][] nwRings = new Vector3[nwN][];
            Color32[] nwCols = new Color32[nwN];
            for (int i = 0; i < nwN; i++)
            {
                var st = nwStations[i];
                Vector3 crownIn = lipPos + flowFwd * st.sDown + weirRight * st.nwLat;
                crownIn.y = st.topY;
                Vector3 crownBack = crownIn + weirRight * 5.2f;
                Vector3 poolToe = new Vector3(crownIn.x, botY, crownIn.z) - weirRight * st.slopeW;
                Vector3 hillToe = new Vector3(crownBack.x, botY, crownBack.z) + weirRight * 3.5f;
                nwRings[i] = new[] { poolToe, hillToe, crownBack, crownIn };
                nwCols[i] = i <= 2 ? ColConcreteSunlit : ColConcreteWeathered;
            }
            conc.AddLoftedCrossSections(nwRings, nwCols, capStart: true, capEnd: true);

            // Ivory concrete coping cap + contraction joint ribs along NW plunge training wall & revetment
            for (int i = 0; i < nwN - 1; i++)
            {
                Vector3 a = nwRings[i][3];
                Vector3 c = nwRings[i + 1][3];
                Vector3 seg = c - a;
                float len = seg.magnitude;
                if (len > 0.5f)
                {
                    Quaternion rot = Quaternion.LookRotation(seg / len, Vector3.up);
                    conc.AddBox((a + c) * 0.5f + weirRight * 0.65f + Vector3.up * 0.22f, new Vector3(1.45f, 0.36f, len + 0.25f), ColConcreteIvory, rot);
                }

                // Transverse concrete panel joint ribs down the NW revetment face into the plunge pool
                int ribs = 3;
                for (int r = 0; r <= ribs; r++)
                {
                    float u = r / (float)ribs;
                    Vector3 topPt = Vector3.Lerp(nwRings[i][3], nwRings[i + 1][3], u);
                    Vector3 botPt = Vector3.Lerp(nwRings[i][0], nwRings[i + 1][0], u);
                    Vector3 rSeg = topPt - botPt;
                    if (rSeg.sqrMagnitude > 1f)
                    {
                        conc.AddBox((topPt + botPt) * 0.5f - weirRight * 0.12f, new Vector3(0.28f, 0.22f, rSeg.magnitude), ColConcreteWeathered,
                            Quaternion.LookRotation(rSeg.normalized, -weirRight + Vector3.up * 0.5f));
                    }
                }
            }

            // 2. Right (SE, -weirRight) Concrete Wing-Wall Collar Transitioning Flip-Bucket Seamlessly into Dividing Mole Root
            (float sDown, float seLat, float topY, float slopeW)[] seStations =
            {
                (-6.0f,  halfLip + 1.5f, 50.4f, 3.0f),
                (10.0f,  halfLip + 5.5f, 49.2f, 6.2f),
                (28.0f,  halfLip + 9.5f, 48.5f, 8.8f)
            };
            int seN = seStations.Length;
            Vector3[][] seRings = new Vector3[seN][];
            Color32[] seCols = new Color32[seN];
            for (int i = 0; i < seN; i++)
            {
                var st = seStations[i];
                Vector3 crownIn = lipPos + flowFwd * st.sDown - weirRight * st.seLat;
                crownIn.y = st.topY;
                Vector3 crownBack = crownIn - weirRight * 6.5f;
                Vector3 poolToe = new Vector3(crownIn.x, botY, crownIn.z) + weirRight * st.slopeW;
                Vector3 backToe = new Vector3(crownBack.x, botY, crownBack.z) - weirRight * 3.5f;
                seRings[i] = new[] { poolToe, crownIn, crownBack, backToe };
                seCols[i] = ColConcreteSunlit;
            }
            conc.AddLoftedCrossSections(seRings, seCols, capStart: true, capEnd: true);
        }

        public static Mesh BuildDividingMoleMesh(Vector2[] molePolyXZ)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            if (molePolyXZ == null || molePolyXZ.Length < 3)
            {
                return b.ToMesh("EmptyMole");
            }

            // Extract seamless ridge spine from Spillway SE training-wall / Powerhouse West wing-wall root
            // (y = 48.8m -> 47.5m -> 46.0m confluence bullnose pier, matching ref_05.jpg!)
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

            List<Vector3> spine = new List<Vector3>
            {
                new Vector3(pRoot.x, 48.8f, pRoot.y),
                new Vector3(pNeck.x, 48.2f, pNeck.y),
                new Vector3(pMidA.x, 47.7f, pMidA.y),
                new Vector3(pMidB.x, 47.4f, pMidB.y),
                new Vector3(Vector2.Lerp(pMidB, pTip, 0.56f).x, 46.7f, Vector2.Lerp(pMidB, pTip, 0.56f).y),
                new Vector3(pTip.x,  46.0f, pTip.y)
            };

            const float bottomY = 33.0f;
            int n = spine.Count;
            Vector3[] tangents = new Vector3[n];
            Vector3[] rights = new Vector3[n];
            float[] topHalfWs = new float[n];
            float[] botHalfWs = new float[n];

            for (int i = 0; i < n; i++)
            {
                Vector3 tang = (i == 0) ? (spine[1] - spine[0]) : (i == n - 1 ? (spine[n - 1] - spine[n - 2]) : (spine[i + 1] - spine[i - 1]));
                tang.y = 0f;
                if (tang.sqrMagnitude < 1e-6f) tang = Vector3.back;
                tang.Normalize();
                tangents[i] = tang;
                rights[i] = new Vector3(tang.z, 0f, -tang.x);

                float u = i / (float)(n - 1);
                topHalfWs[i] = Mathf.Lerp(12.2f, 7.8f, u);
                botHalfWs[i] = Mathf.Lerp(26.5f, 18.8f, u);
            }

            // 1. Concrete-panel revetment slopes (sunlit -> weathered -> waterline) + lush sage-grass crown
            const float waterlineY = 42.6f;
            for (int i = 0; i < n - 1; i++)
            {
                Vector3 c0 = spine[i];
                Vector3 c1 = spine[i + 1];
                Vector3 r0 = rights[i];
                Vector3 r1 = rights[i + 1];

                Vector3 tL0 = c0 - r0 * topHalfWs[i], tR0 = c0 + r0 * topHalfWs[i];
                Vector3 tL1 = c1 - r1 * topHalfWs[i + 1], tR1 = c1 + r1 * topHalfWs[i + 1];

                float wFrac0 = Mathf.Clamp01((c0.y - waterlineY) / Mathf.Max(1f, c0.y - bottomY));
                float wFrac1 = Mathf.Clamp01((c1.y - waterlineY) / Mathf.Max(1f, c1.y - bottomY));
                float midHW0 = Mathf.Lerp(topHalfWs[i], botHalfWs[i], wFrac0);
                float midHW1 = Mathf.Lerp(topHalfWs[i + 1], botHalfWs[i + 1], wFrac1);

                Vector3 mL0 = new Vector3(c0.x, waterlineY, c0.z) - r0 * midHW0;
                Vector3 mR0 = new Vector3(c0.x, waterlineY, c0.z) + r0 * midHW0;
                Vector3 mL1 = new Vector3(c1.x, waterlineY, c1.z) - r1 * midHW1;
                Vector3 mR1 = new Vector3(c1.x, waterlineY, c1.z) + r1 * midHW1;

                Vector3 bL0 = new Vector3(c0.x, bottomY, c0.z) - r0 * botHalfWs[i];
                Vector3 bR0 = new Vector3(c0.x, bottomY, c0.z) + r0 * botHalfWs[i];
                Vector3 bL1 = new Vector3(c1.x, bottomY, c1.z) - r1 * botHalfWs[i + 1];
                Vector3 bR1 = new Vector3(c1.x, bottomY, c1.z) + r1 * botHalfWs[i + 1];

                Vector3 nMidR = ((r0 + r1) * 0.5f + Vector3.up * 0.55f).normalized;
                Vector3 nMidL = (-(r0 + r1) * 0.5f + Vector3.up * 0.55f).normalized;

                // Sage-grass flat maintenance crown
                b.AddQuad(tL0, tR0, tR1, tL1, ColMeadowCrown, Vector3.up);

                // Upper sunlit-to-weathered concrete revetment slopes
                b.AddRibbonQuad(mR0, mR1, tR1, tR0, ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, nMidR);
                b.AddRibbonQuad(mL1, mL0, tL0, tL1, ColConcreteWeathered, ColConcreteWeathered, ColConcreteSunlit, ColConcreteSunlit,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, nMidL);

                // Submerged concrete waterline & riprap foundation skirt
                b.AddRibbonQuad(bR0, bR1, mR1, mR0, ColRiprapDark, ColRiprapDark, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, nMidR);
                b.AddRibbonQuad(bL1, bL0, mL0, mL1, ColRiprapDark, ColRiprapDark, ColConcreteWaterline, ColConcreteWaterline,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, nMidL);

                // Concrete side curb copings, central maintenance footpath & transverse concrete slab joint ribs
                Vector3 seg = c1 - c0;
                Vector3 segXZ = new Vector3(seg.x, 0f, seg.z);
                float len = segXZ.magnitude;
                if (len >= 1f)
                {
                    Quaternion rot = Quaternion.LookRotation(seg.normalized, Vector3.up);
                    Vector3 mid = (c0 + c1) * 0.5f;
                    Vector3 rAvg = (r0 + r1).normalized;
                    float hwAvg = (topHalfWs[i] + topHalfWs[i + 1]) * 0.5f;

                    // Cream concrete central inspection walkway + side concrete curbs
                    b.AddBox(mid + Vector3.up * 0.06f, new Vector3(2.3f, 0.12f, len + 0.25f), ColConcreteIvory, rot);
                    b.AddBox(mid - rAvg * (hwAvg - 0.45f) + Vector3.up * 0.24f, new Vector3(0.85f, 0.48f, len + 0.3f), ColConcreteSunlit, rot);
                    b.AddBox(mid + rAvg * (hwAvg - 0.45f) + Vector3.up * 0.24f, new Vector3(0.85f, 0.48f, len + 0.3f), ColConcreteSunlit, rot);
                    b.AddCylinderY(c0 + Vector3.up * 0.05f - r0 * (topHalfWs[i] - 1.35f), 0.72f, 0.18f, 0.16f, 6, ColGantryYellow);

                    int jointCount = Mathf.Max(2, Mathf.RoundToInt(len / 16.0f));
                    for (int j = 0; j < jointCount; j++)
                    {
                        float uj = j / (float)jointCount;
                        foreach (bool rightSide in new[] { false, true })
                        {
                            Vector3 topJ = rightSide ? Vector3.Lerp(tR0, tR1, uj) : Vector3.Lerp(tL0, tL1, uj);
                            Vector3 botJ = rightSide ? Vector3.Lerp(mR0, mR1, uj) : Vector3.Lerp(mL0, mL1, uj);
                            Vector3 jVec = topJ - botJ;
                            if (jVec.sqrMagnitude > 0.5f)
                            {
                                Vector3 outN = rightSide ? nMidR : nMidL;
                                b.AddBox((topJ + botJ) * 0.5f + outN * 0.08f, new Vector3(0.24f, 0.18f, jVec.magnitude), ColConcreteWeathered,
                                    Quaternion.LookRotation(jVec.normalized, outN));
                            }
                        }
                    }
                }
            }

            // 2. Root Concrete Retaining Wing-Wall Collar linking Spillway SE wall to Powerhouse West forecourt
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
                    new Vector2(12.5f, wingLen + 4.0f),
                    new Vector2(6.8f, wingLen + 2.0f),
                    48.7f - bottomY,
                    ColConcreteWaterline,
                    ColConcreteSunlit,
                    wingRot);
                b.AddBox(new Vector3(wingMid.x, 48.82f, wingMid.z), new Vector3(7.2f, 0.28f, wingLen + 2.2f), ColConcreteIvory, wingRot);
                b.AddBox(new Vector3(wingMid.x, 49.55f, wingMid.z) + (wingRot * Vector3.right) * 3.1f, new Vector3(0.12f, 0.12f, wingLen), ColGantryYellow, wingRot);
            }

            // 3. Rounded concrete bullnose pier at the southern confluence tip
            Vector3 tipEnd = spine[spine.Count - 1];
            Vector3 tipDir = (tipEnd - spine[spine.Count - 2]);
            tipDir.y = 0f;
            Quaternion tipRot = tipDir.sqrMagnitude > 1e-4f ? Quaternion.LookRotation(tipDir.normalized, Vector3.up) : Quaternion.identity;
            b.AddRoundedStadiumPierY(new Vector3(tipEnd.x, bottomY, tipEnd.z), tipEnd.y - bottomY + 0.35f, 20.5f, 23.5f, 16.0f, 19.0f, 7, ColConcreteWaterline, ColConcreteSunlit, tipRot);

            return b.ToMesh("DividingMole_Mesh");
        }

        // =====================================================================
        // 3. EVN 3x114 MW POWERHOUSE, 220kV SUBSTATION & LATTICE PYLON CORRIDOR
        // =====================================================================

        public static Mesh BuildPowerhouseAndGridMesh(
            LandmarkAnchorManifest ph,
            LandmarkAnchorManifest sub,
            WorldHeightSampler sampler,
            Vector3[] takeoffWorldSockets = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            if (ph == null)
            {
                return b.ToMesh("EmptyPowerhouse");
            }

            Vector3 pos = ph.Position;
            Quaternion rot = ph.Rotation;
            Vector3 P(float x, float y, float z) => pos + rot * new Vector3(x, y, z);

            // Powerhouse structure, tailrace gantry & step-up transformer deck live in evn_powerhouse_342mw.glb.
            // Synthesize only the 220kV switchyard compound, double-circuit lattice pylons & 3-phase catenary wires
            // anchored to TakeoffSocket_U1_P0..U3_P2.
            Vector3[] resolvedTakeoffs = new Vector3[9];
            if (takeoffWorldSockets != null && takeoffWorldSockets.Length >= 9)
            {
                Array.Copy(takeoffWorldSockets, resolvedTakeoffs, 9);
            }
            else
            {
                float[] gltfNegUnitXs = { 21.0f, -5.4f, -31.8f };
                for (int u = 0; u < 3; u++)
                {
                    for (int p = 0; p < 3; p++)
                    {
                        resolvedTakeoffs[u * 3 + p] = P(gltfNegUnitXs[u] - (p - 1) * 2.4f, 25.95f, -26.0f);
                    }
                }
            }
            Vector3 phTakeoffCenter = (resolvedTakeoffs[0] + resolvedTakeoffs[4] + resolvedTakeoffs[8]) * (1.0f / 3.0f);

            // Terraced 220kV Switchyard Compound + 5 Double-Circuit Tapered Lattice Pylons Along Dry SE Bluff!
            if (sub != null)
            {
                Vector3 sPos = sub.Position;
                Quaternion sRot = sub.Rotation;
                Vector3 SP(float x, float y, float z) => sPos + sRot * new Vector3(x, y, z);

                // Deep battered stone-masonry retaining plinth + crushed gravel yard apron + cable trenches
                b.AddFrustumBox(SP(0f, -11.5f, 0f), new Vector2(106f, 58f), new Vector2(96f, 48f), 11.6f, ColRiprapDark, ColRiprapStone, sRot);
                b.AddBox(SP(0f, 0.15f, 0f), new Vector3(94f, 0.22f, 46f), ColConcreteWeathered, sRot);
                b.AddBox(SP(4f, 0.28f, 0f), new Vector3(72f, 0.12f, 2.2f), ColConcreteSunlit, sRot);

                // 2-story cream SCADA & relay control house + pitched terracotta roof + glowing mullioned windows
                b.AddBox(SP(-31f, 4.4f, 11.5f), new Vector3(23f, 8.6f, 13.5f), ColConcreteIvory, sRot);
                b.AddBox(SP(-31f, 8.6f, 11.5f), new Vector3(23.8f, 0.55f, 14.2f), ColEvnBlue, sRot);
                b.AddHippedRoof(SP(-31f, 8.9f, 11.5f), 25.4f, 3.3f, 15.8f, 0.68f, ColTerracotta, ColTerracottaDark, sRot);
                for (int w = -2; w <= 2; w++)
                {
                    b.AddBox(SP(-31f + w * 4.1f, 6.2f, 4.65f), new Vector3(2.2f, 1.65f, 0.2f), ColAmberWindow, sRot);
                    b.AddBox(SP(-31f + w * 4.1f, 2.6f, 4.65f), new Vector3(2.2f, 1.65f, 0.2f), ColAmberWindow, sRot);
                }

                // 5 Articulated Galvanized Lattice Portal Gantries + Dual 3-Phase Overhead Tubular Busbars + SF6 Breakers
                for (int g = -2; g <= 2; g++)
                {
                    float gx = g * 14.5f + 10.0f;
                    AppendSubstationPortalGantry(b, SP(gx, 0.2f, 0f), sRot, spanZ: 28.0f, heightY: 15.8f);

                    // 3-phase SF6 circuit breakers & rotary disconnector insulator columns in each bay
                    if (g < 2)
                    {
                        float bayX = gx + 7.25f;
                        foreach (float phaseZ in new[] { -6.5f, 0f, 6.5f })
                        {
                            b.AddBox(SP(bayX, 1.4f, phaseZ), new Vector3(1.1f, 2.4f, 1.1f), ColConcreteSunlit, sRot);
                            b.AddCylinderY(SP(bayX, 2.6f, phaseZ), 3.2f, 0.22f, 0.18f, 6, ColConcreteIvory, sRot);
                            b.AddBox(SP(bayX, 5.9f, phaseZ), new Vector3(2.6f, 0.42f, 0.42f), ColSteelGalv, sRot);
                        }
                    }
                }
                // Overhead rigid aluminum tubular busbars spanning all 5 gantries
                foreach (float busZ in new[] { -8.5f, -3.5f, 3.5f, 8.5f })
                {
                    b.AddBox(SP(10.0f, 11.8f, busZ), new Vector3(62.0f, 0.18f, 0.18f), ColSteelGalv, sRot);
                }

                // 2 Substation 220kV Autotransformers (AT1, AT4) with R/G/Y bushings & blast wall
                AppendStepUpTransformer220kV(b, SP(-6f, 0.25f, -13.5f), sRot);
                b.AddBox(SP(2.5f, 4.2f, -13.5f), new Vector3(0.6f, 7.8f, 8.8f), ColConcreteWeathered, sRot);
                AppendStepUpTransformer220kV(b, SP(11f, 0.25f, -13.5f), sRot);

                // 4 Corner Floodlight Masts + Perimeter Security Fence
                foreach (float fx in new[] { -44f, 44f })
                {
                    foreach (float fz in new[] { -21f, 21f })
                    {
                        b.AddCylinderY(SP(fx, 0.2f, fz), 13.5f, 0.22f, 0.10f, 5, ColSteelGalv, sRot);
                        b.AddBox(SP(fx, 13.8f, fz), new Vector3(0.95f, 0.45f, 0.95f), ColLanternBulb, sRot);
                    }
                }
                b.AddBox(SP(0f, 1.1f, 22.8f), new Vector3(92f, 1.8f, 0.14f), ColSteelGalv, sRot);
                b.AddBox(SP(0f, 1.1f, -22.8f), new Vector3(92f, 1.8f, 0.14f), ColSteelGalv, sRot);

                // 5 Double-Circuit 220kV Tapered Steel Lattice Pylons Routed Along Dry SE Hillside Ridge!
                Vector2[] dryCorridorSeeds =
                {
                    new Vector2( 58.0f,  -22.0f),
                    new Vector2( 12.0f, -106.0f),
                    new Vector2(-12.0f, -196.0f),
                    new Vector2(-56.0f, -298.0f),
                    new Vector2(-126.0f, -358.0f)
                };

                Vector3[] towerBases = new Vector3[dryCorridorSeeds.Length];
                Quaternion[] towerRots = new Quaternion[dryCorridorSeeds.Length];

                for (int k = 0; k < dryCorridorSeeds.Length; k++)
                {
                    float px = dryCorridorSeeds[k].x;
                    float pz = dryCorridorSeeds[k].y;
                    float py = sampler != null ? sampler.SampleTerrainHeight(px, pz) : Mathf.Lerp(pos.y + 8f, sPos.y, (k + 1) / 6f);
                    if (sampler != null)
                    {
                        int guard = 0;
                        while (py < sampler.TailraceWaterY + 3.5f && guard < 10)
                        {
                            px += 10.0f;
                            py = sampler.SampleTerrainHeight(px, pz);
                            guard++;
                        }
                    }
                    towerBases[k] = new Vector3(px, py, pz);
                }

                for (int k = 0; k < towerBases.Length; k++)
                {
                    Vector3 prevPt = (k == 0) ? P(5.5f, 0f, -24.5f) : towerBases[k - 1];
                    Vector3 nextPt = (k == towerBases.Length - 1) ? SP(10f, 0f, 0f) : towerBases[k + 1];
                    Vector3 lineDir = (nextPt - prevPt);
                    lineDir.y = 0f;
                    if (lineDir.sqrMagnitude < 1e-4f) lineDir = Vector3.back;
                    towerRots[k] = Quaternion.LookRotation(lineDir.normalized, Vector3.up);
                    AppendDoubleCircuitLatticePylon(b, towerBases[k], towerRots[k], 28.5f);
                }

                // String 6 sagging 3-phase catenary conductors (2 circuits x 3 crossarm tiers) + 1 top earth wire!
                float[] tierHeights = { 17.6f, 21.8f, 25.6f };
                float[] tierHalfSpans = { 5.1f, 4.4f, 3.6f };

                Vector3 prevCenter = phTakeoffCenter;
                Quaternion prevRot = rot;
                for (int k = 0; k <= towerBases.Length; k++)
                {
                    bool isSubEnd = (k == towerBases.Length);
                    Vector3 curBase = isSubEnd ? SP(10f, 15.6f, 0f) : towerBases[k];
                    Quaternion curRot = isSubEnd ? sRot : towerRots[k];
                    float sag = (k == 0) ? 4.2f : 5.2f;

                    for (int tier = 0; tier < 3; tier++)
                    {
                        foreach (float side in new[] { -1f, 1f })
                        {
                            Vector3 a = (k == 0)
                                ? resolvedTakeoffs[(side < 0f ? 0 : 6) + tier]
                                : prevCenter + prevRot * new Vector3(side * tierHalfSpans[tier], tierHeights[tier] - 1.3f, 0f);
                            Vector3 c = isSubEnd
                                ? SP(10f + tier * 14.5f - 14.5f, 15.2f, side * 8.5f)
                                : curBase + curRot * new Vector3(side * tierHalfSpans[tier], tierHeights[tier] - 1.3f, 0f);
                            b.AddCatenaryWire(a, c, sag, 0.10f, 9, ColSteelDark);
                        }
                        if (k == 0)
                        {
                            // Center unit (U2) phase drop jumper to Pylon 0 upper circuit
                            Vector3 u2Sock = resolvedTakeoffs[3 + tier];
                            Vector3 cU2 = curBase + curRot * new Vector3((tier - 1) * tierHalfSpans[tier] * 0.5f, tierHeights[tier] - 1.3f, 0f);
                            b.AddCatenaryWire(u2Sock, cU2, sag * 0.88f, 0.085f, 7, ColSteelDark);
                        }
                    }

                    // Top lightning shield earth wire
                    Vector3 earthA = (k == 0) ? phTakeoffCenter + Vector3.up * 2.0f : prevCenter + Vector3.up * 28.5f;
                    Vector3 earthB = isSubEnd ? SP(10f, 17.6f, 0f) : curBase + Vector3.up * 28.5f;
                    b.AddCatenaryWire(earthA, earthB, sag * 0.72f, 0.07f, 8, ColSteelGalv);

                    prevCenter = curBase;
                    prevRot = curRot;
                }
            }

            return b.ToMesh("PowerhouseAnd220kVGrid_Mesh");
        }

        private static void AppendStepUpTransformer220kV(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot)
        {
            Vector3 TP(float x, float y, float z) => basePos + rot * new Vector3(x, y, z);

            // Concrete pad + main steel tank + side radiator cooling fin banks + overhead cylindrical oil conservator
            b.AddBox(TP(0f, 0.25f, 0f), new Vector3(7.4f, 0.5f, 5.8f), ColConcreteWeathered, rot);
            b.AddBox(TP(0f, 2.85f, 0f), new Vector3(5.8f, 4.7f, 4.0f), ColSteelGalv, rot);
            for (int fin = -2; fin <= 2; fin++)
            {
                b.AddBox(TP(fin * 1.05f, 2.75f, 2.35f), new Vector3(0.22f, 3.8f, 0.75f), ColSteelDark, rot);
                b.AddBox(TP(fin * 1.05f, 2.75f, -2.35f), new Vector3(0.22f, 3.8f, 0.75f), ColSteelDark, rot);
            }
            // Cylindrical conservator tank above main tank
            b.AddCylinderY(TP(-2.2f, 5.95f, -1.1f), 4.4f, 0.58f, 0.58f, 8, ColSteelGalv, rot * Quaternion.Euler(0f, 0f, -90f));

            // 3 Lathe-turned ribbed porcelain 220kV bushings with Red / Green / Yellow phase caps!
            Color32[] phaseCols = { ColOxideRedGate, ColBushingGreen, ColGantryYellow };
            Vector2[] bushingProfile =
            {
                new Vector2(0.32f, 0.0f),
                new Vector2(0.28f, 0.6f),
                new Vector2(0.34f, 0.85f),
                new Vector2(0.22f, 1.25f),
                new Vector2(0.31f, 1.55f),
                new Vector2(0.20f, 2.05f),
                new Vector2(0.28f, 2.35f),
                new Vector2(0.16f, 3.05f),
                new Vector2(0.02f, 3.25f)
            };
            for (int p = 0; p < 3; p++)
            {
                float bx = -1.85f + p * 1.85f;
                Vector3 bOrigin = TP(bx, 5.2f, 0.35f);
                b.AddLatheY(bOrigin, bushingProfile, 7, ColConcreteWeathered, ColConcreteIvory, rot);
                b.AddCylinderY(bOrigin + Vector3.up * 3.15f, 0.55f, 0.22f, 0.14f, 6, phaseCols[p], rot);
            }
        }

        private static void AppendSubstationPortalGantry(GhibliMeshBuilder b, Vector3 centerPos, Quaternion rot, float spanZ, float heightY)
        {
            float hz = spanZ * 0.5f;
            foreach (float sz in new[] { -1f, 1f })
            {
                Vector3 colBase = centerPos + rot * new Vector3(0f, 0f, sz * hz);
                b.AddBox(colBase + Vector3.up * 0.4f, new Vector3(1.4f, 0.8f, 1.4f), ColConcreteSunlit, rot);
                b.AddFrustumBox(colBase + Vector3.up * 0.8f, new Vector2(1.05f, 1.05f), new Vector2(0.55f, 0.55f), heightY - 0.8f, ColSteelDark, ColSteelGalv, rot);
                // Lightning finial spire
                b.AddCylinderY(colBase + Vector3.up * heightY, 2.4f, 0.12f, 0.02f, 4, ColSteelGalv, rot);
            }
            // Truss cross-beam + hanging porcelain insulator strings
            b.AddBox(centerPos + Vector3.up * (heightY - 0.55f), new Vector3(0.85f, 0.95f, spanZ + 1.8f), ColSteelGalv, rot);
            foreach (float iz in new[] { -8.5f, 0f, 8.5f })
            {
                b.AddCylinderY(centerPos + rot * new Vector3(0f, heightY - 2.3f, iz), 1.75f, 0.16f, 0.16f, 6, ColConcreteIvory, rot);
            }
        }

        private static void AppendDoubleCircuitLatticePylon(GhibliMeshBuilder b, Vector3 groundPos, Quaternion rot, float heightM)
        {
            Vector3 LP(float x, float y, float z) => groundPos + rot * new Vector3(x, y, z);

            // 4 concrete corner foundation pedestals plunging -5.5m below terrain so steep hillside slopes never gap!
            const float baseHalf = 3.2f;
            const float waistHalf = 1.35f;
            const float topHalf = 0.58f;
            float waistY = heightM * 0.56f;
            float topArmY = heightM * 0.90f;

            foreach (float sx in new[] { -1f, 1f })
            {
                foreach (float sz in new[] { -1f, 1f })
                {
                    b.AddFrustumBox(LP(sx * baseHalf, -5.5f, sz * baseHalf), new Vector2(1.25f, 1.25f), new Vector2(0.75f, 0.75f), 5.9f, ColRiprapDark, ColConcreteSunlit, rot);
                    Vector3 pFoot  = LP(sx * baseHalf, 0.25f, sz * baseHalf);
                    Vector3 pWaist = LP(sx * waistHalf, waistY, sz * waistHalf);
                    Vector3 pTop   = LP(sx * topHalf, topArmY, sz * topHalf);
                    Vector3 pPeak  = LP(0f, heightM + 1.2f, 0f);
                    b.AddTubeAlongPolyline(new[] { pFoot, pWaist, pTop, pPeak }, 0.18f, 0.08f, 4, ColSteelDark, ColSteelGalv);
                }
            }

            // Horizontal waist frames & diagonal X-bracing bars up all 4 faces of the lattice tower
            const int tiers = 5;
            for (int t = 0; t < tiers; t++)
            {
                float f0 = t / (float)tiers;
                float f1 = (t + 1) / (float)tiers;
                float y0 = Mathf.Lerp(0.6f, topArmY, f0);
                float y1 = Mathf.Lerp(0.6f, topArmY, f1);
                float h0 = f0 < 0.56f ? Mathf.Lerp(baseHalf, waistHalf, f0 / 0.56f) : Mathf.Lerp(waistHalf, topHalf, (f0 - 0.56f) / 0.44f);
                float h1 = f1 < 0.56f ? Mathf.Lerp(baseHalf, waistHalf, f1 / 0.56f) : Mathf.Lerp(waistHalf, topHalf, (f1 - 0.56f) / 0.44f);

                b.AddBox(LP(0f, y1,  h1), new Vector3(h1 * 2f, 0.14f, 0.14f), ColSteelGalv, rot);
                b.AddBox(LP(0f, y1, -h1), new Vector3(h1 * 2f, 0.14f, 0.14f), ColSteelGalv, rot);
                b.AddBox(LP( h1, y1, 0f), new Vector3(0.14f, 0.14f, h1 * 2f), ColSteelGalv, rot);
                b.AddBox(LP(-h1, y1, 0f), new Vector3(0.14f, 0.14f, h1 * 2f), ColSteelGalv, rot);

                // Front & back X-braces
                foreach (float sz in new[] { -1f, 1f })
                {
                    b.AddTubeAlongPolyline(new[] { LP(-h0, y0, sz * h0), LP( h1, y1, sz * h1) }, 0.07f, 0.06f, 4, ColSteelGalv, ColSteelGalv);
                    b.AddTubeAlongPolyline(new[] { LP( h0, y0, sz * h0), LP(-h1, y1, sz * h1) }, 0.07f, 0.06f, 4, ColSteelGalv, ColSteelGalv);
                }
            }

            // 3 Double-Circuit Tapered Crossarm Tiers + 6 Hanging Porcelain Suspension Insulator Strings
            float[] armHeights = { 17.6f, 21.8f, 25.6f };
            float[] armHalfSpans = { 5.1f, 4.4f, 3.6f };
            for (int a = 0; a < 3; a++)
            {
                float ay = armHeights[a];
                float hs = armHalfSpans[a];
                b.AddBox(LP(0f, ay, 0f), new Vector3(hs * 2f, 0.36f, 0.52f), ColSteelGalv, rot);
                b.AddTubeAlongPolyline(new[] { LP(-1.1f, ay + 1.15f, 0f), LP(-hs, ay + 0.08f, 0f) }, 0.08f, 0.06f, 4, ColSteelGalv, ColSteelGalv);
                b.AddTubeAlongPolyline(new[] { LP( 1.1f, ay + 1.15f, 0f), LP( hs, ay + 0.08f, 0f) }, 0.08f, 0.06f, 4, ColSteelGalv, ColSteelGalv);

                foreach (float side in new[] { -1f, 1f })
                {
                    b.AddCylinderY(LP(side * hs, ay - 1.35f, 0f), 1.35f, 0.15f, 0.14f, 6, ColConcreteIvory, rot);
                }
            }
        }

        // =====================================================================
        // 4. CẦU SÔNG GÂM 3-SPAN PARABOLIC HAUNCHED PRESTRESSED BOX-GIRDER BRIDGE
        // =====================================================================

        public static Mesh BuildGamRiverBridgeMesh(RoadSplineManifest[] roads, LandmarkAnchorManifest bridgeLm, float riverY)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            List<Vector3> deckPts = new List<Vector3>();
            if (roads != null)
            {
                foreach (RoadSplineManifest r in roads)
                {
                    if (r.id != null && r.id.Contains("ql279") && r.knots != null)
                    {
                        foreach (SplineKnot3D k in r.knots)
                        {
                            if (k.on_deck && k.x < -400f)
                            {
                                deckPts.Add(k.ToVector3());
                            }
                        }
                    }
                }
            }

            Vector3 spanA, spanB;
            if (deckPts.Count >= 2)
            {
                spanA = deckPts[0];
                spanB = deckPts[deckPts.Count - 1];
            }
            else
            {
                Vector3 c = bridgeLm != null ? bridgeLm.Position : new Vector3(-655.24f, 50.20f, -429.58f);
                Vector3 fwd = bridgeLm != null ? (bridgeLm.Rotation * Vector3.forward) : Vector3.forward;
                spanA = c - fwd * 36f;
                spanB = c + fwd * 36f;
            }

            Vector3 dir = spanB - spanA;
            dir.y = 0f;
            float spanLen = Mathf.Max(42f, dir.magnitude);
            Vector3 fwdDir = dir / spanLen;
            Vector3 rightDir = new Vector3(fwdDir.z, 0f, -fwdDir.x);
            Quaternion rot = Quaternion.LookRotation(fwdDir, Vector3.up);

            const float halfDeckW = 5.75f;
            const float halfCarriageW = 4.25f;
            const float topWebHalfW = 3.35f;
            const float botSoffitHalfW = 2.45f;
            const float pierT0 = 0.27f;
            const float pierT1 = 0.73f;
            const float camberM = 0.20f;

            float EvalDeckY(float t) => Mathf.Lerp(spanA.y, spanB.y, t) + camberM * 4f * t * (1f - t);
            float EvalGirderDepth(float t)
            {
                float dPier = Mathf.Min(Mathf.Abs(t - pierT0), Mathf.Abs(t - pierT1));
                if (dPier <= 0.025f) return 3.65f;
                float u = Mathf.Clamp01((dPier - 0.025f) / 0.235f);
                return Mathf.Lerp(3.65f, 1.42f, Mathf.Pow(u, 0.85f));
            }

            // 1. 32-Station Lofted Single-Cell Parabolic Haunched Box-Girder with Cantilevered Sidewalk Wings!
            const int stations = 32;
            Vector3[][] girderRings = new Vector3[stations + 1][];
            Color32[] girderCols = new Color32[stations + 1];

            for (int i = 0; i <= stations; i++)
            {
                float t = i / (float)stations;
                Vector3 baseXZ = Vector3.Lerp(spanA, spanB, t);
                float yDeck = EvalDeckY(t) - 0.05f;
                float depth = EvalGirderDepth(t);
                float yBot = yDeck - depth;

                Vector3 Pt(float xOff, float yAbs) => new Vector3(baseXZ.x, yAbs, baseXZ.z) + rightDir * xOff;
                girderRings[i] = new[]
                {
                    Pt(-halfDeckW,      yDeck),
                    Pt(-halfDeckW,      yDeck - 0.28f),
                    Pt(-topWebHalfW,    yDeck - 0.56f),
                    Pt(-botSoffitHalfW, yBot),
                    Pt( botSoffitHalfW, yBot),
                    Pt( topWebHalfW,    yDeck - 0.56f),
                    Pt( halfDeckW,      yDeck - 0.28f),
                    Pt( halfDeckW,      yDeck)
                };
                girderCols[i] = (i % 4 == 0) ? ColConcreteWeathered : ColConcreteSunlit;
            }
            b.AddLoftedCrossSections(girderRings, girderCols, capStart: true, capEnd: true);

            // 2. Cambered Weathered-Asphalt Carriageway (0.00m step at spanA & spanB!), Markings, Sidewalks, New Jersey Barriers & Scenic Teal Railings
            float approachExt = 8.5f;
            int deckSegs = 20;
            for (int i = 0; i < deckSegs; i++)
            {
                float u0 = Mathf.Lerp(-approachExt / spanLen, 1f + approachExt / spanLen, i / (float)deckSegs);
                float u1 = Mathf.Lerp(-approachExt / spanLen, 1f + approachExt / spanLen, (i + 1) / (float)deckSegs);
                float cU0 = Mathf.Clamp01(u0), cU1 = Mathf.Clamp01(u1);

                Vector3 p0 = new Vector3(spanA.x + fwdDir.x * (u0 * spanLen), EvalDeckY(cU0), spanA.z + fwdDir.z * (u0 * spanLen));
                Vector3 p1 = new Vector3(spanA.x + fwdDir.x * (u1 * spanLen), EvalDeckY(cU1), spanA.z + fwdDir.z * (u1 * spanLen));
                Vector3 seg = p1 - p0;
                float segL = seg.magnitude;
                if (segL < 0.1f) continue;
                Quaternion sRot = Quaternion.LookRotation(seg / segL, Vector3.up);
                Vector3 mid = (p0 + p1) * 0.5f;

                // Asphalt carriageway top flush with walkable height + cream edge stripes + warm amber dashed centerline
                b.AddQuad(p0 - rightDir * halfCarriageW, p0 + rightDir * halfCarriageW, p1 + rightDir * halfCarriageW, p1 - rightDir * halfCarriageW, ColAsphalt, Vector3.up);
                b.AddBox(mid - rightDir * (halfCarriageW - 0.35f) + Vector3.up * 0.02f, new Vector3(0.16f, 0.03f, segL), ColCreamMarking, sRot);
                b.AddBox(mid + rightDir * (halfCarriageW - 0.35f) + Vector3.up * 0.02f, new Vector3(0.16f, 0.03f, segL), ColCreamMarking, sRot);
                if (i % 2 == 0)
                {
                    b.AddBox(mid + Vector3.up * 0.025f, new Vector3(0.22f, 0.03f, segL * 0.62f), ColAmberDash, sRot);
                }

                // Raised cantilevered concrete pedestrian sidewalks + sloped New Jersey crash barriers + teal scenic river railings
                foreach (float side in new[] { -1f, 1f })
                {
                    b.AddBox(mid + rightDir * (side * 5.02f) + Vector3.up * 0.10f, new Vector3(1.48f, 0.24f, segL + 0.08f), ColConcreteSunlit, sRot);
                    b.AddFrustumBox(mid + rightDir * (side * 4.38f) + Vector3.up * 0.02f, new Vector2(0.52f, segL + 0.08f), new Vector2(0.24f, segL + 0.08f), 0.88f, ColConcreteWeathered, ColConcreteIvory, sRot);
                    // Galvanized stanchions + twin tubular handrails + scenic teal river balustrade panel
                    b.AddBox(p0 + rightDir * (side * 5.62f) + Vector3.up * 0.78f, new Vector3(0.10f, 1.12f, 0.10f), ColSteelGalv, sRot);
                    b.AddBox(mid + rightDir * (side * 5.62f) + Vector3.up * 1.28f, new Vector3(0.09f, 0.09f, segL + 0.08f), ColSteelGalv, sRot);
                    b.AddBox(mid + rightDir * (side * 5.62f) + Vector3.up * 0.78f, new Vector3(0.06f, 0.48f, segL * 0.82f), ColBoatTeal, sRot);
                }
            }

            // Center-span waterway navigation clearance diamonds on upstream & downstream girder fascias
            Vector3 navMid = Vector3.Lerp(spanA, spanB, 0.5f) + Vector3.up * (camberM - 0.65f);
            foreach (float side in new[] { -1f, 1f })
            {
                Vector3 signPos = navMid + rightDir * (side * (topWebHalfW + 0.25f));
                b.AddBox(signPos, new Vector3(0.14f, 0.92f, 0.92f), ColDaoCrimson, rot * Quaternion.Euler(45f, 0f, 0f));
                b.AddBox(signPos + rightDir * (side * 0.05f), new Vector3(0.10f, 0.56f, 0.56f), ColCreamMarking, rot * Quaternion.Euler(45f, 0f, 0f));
            }

            // 3. Twin Rounded-Nose Semicircular-Cutwater Battered Concrete River Piers + Pile Caps + Waterline Moss Collars
            foreach (float pierT in new[] { pierT0, pierT1 })
            {
                Vector3 pDeck = Vector3.Lerp(spanA, spanB, pierT);
                float soffitY = EvalDeckY(pierT) - 0.05f - EvalGirderDepth(pierT);
                float pileBottomY = riverY - 9.0f;

                // Deep riverbed bored piles + beveled pile-cap footing at waterline + moss silt band + rounded-nose shaft
                b.AddFrustumBox(new Vector3(pDeck.x, pileBottomY, pDeck.z), new Vector2(9.8f, 6.2f), new Vector2(8.8f, 5.2f), (riverY + 0.75f) - pileBottomY, ColRiprapDark, ColConcreteWeathered, rot);
                b.AddBox(new Vector3(pDeck.x, riverY + 0.35f, pDeck.z), new Vector3(9.1f, 0.95f, 5.4f), ColMossStone, rot);
                b.AddRoundedStadiumPierY(
                    new Vector3(pDeck.x, riverY + 0.72f, pDeck.z),
                    Mathf.Max(2.0f, soffitY - (riverY + 0.72f)),
                    2.6f, 8.2f,
                    2.1f, 7.2f,
                    7,
                    ColConcreteWeathered,
                    ColConcreteSunlit,
                    rot * Quaternion.Euler(0f, 90f, 0f));
                // Elastomeric bearing pads under K0 pier table
                b.AddBox(new Vector3(pDeck.x, soffitY - 0.12f, pDeck.z), new Vector3(5.2f, 0.28f, 2.4f), ColSteelDark, rot);
            }

            // 4. Dressed-Stone & Concrete Bank Abutments with Flared Trapezoidal Wing Walls + 5 Pairs of Curved Gooseneck Streetlamps
            foreach (int endIdx in new[] { 0, 1 })
            {
                Vector3 abPos = endIdx == 0 ? spanA : spanB;
                Vector3 bankDir = endIdx == 0 ? -fwdDir : fwdDir;
                Quaternion abRot = Quaternion.LookRotation(bankDir, Vector3.up);
                b.AddFrustumBox(abPos + bankDir * 4.2f - Vector3.up * 9.5f, new Vector2(14.8f, 10.5f), new Vector2(12.2f, 8.6f), 9.48f, ColRiprapDark, ColBuffLimestone, abRot);
                foreach (float side in new[] { -1f, 1f })
                {
                    b.AddFrustumBox(abPos + bankDir * 6.8f + rightDir * (side * 6.8f) - Vector3.up * 7.5f,
                        new Vector2(2.4f, 6.8f), new Vector2(1.2f, 5.2f), 8.2f, ColRiprapStone, ColBuffLimestone,
                        abRot * Quaternion.Euler(0f, side * 18f, 0f));
                }
            }

            for (int l = 0; l <= 4; l++)
            {
                float lt = l / 4.0f;
                Vector3 lp = new Vector3(Mathf.Lerp(spanA.x, spanB.x, lt), EvalDeckY(lt), Mathf.Lerp(spanA.z, spanB.z, lt));
                foreach (float side in new[] { -1f, 1f })
                {
                    AppendGooseneckStreetlamp(b, lp + rightDir * (side * 5.45f) + Vector3.up * 0.22f, -rightDir * side, 6.4f, 1.45f);
                }
            }

            return b.ToMesh("GamRiverBridge_Mesh");
        }

        // =====================================================================
        // 5. TÀY VERNACULAR STILT HOMESTEADS & FOOTHILL CRAFT VILLAGE COURTYARD
        // =====================================================================

        private static readonly Vector2[] StiltColProfile =
        {
            new Vector2(0.01f, -5.80f),
            new Vector2(0.20f, -5.80f),
            new Vector2(0.18f,  0.00f),
            new Vector2(0.21f,  2.38f),
            new Vector2(0.15f,  5.15f),
            new Vector2(0.01f,  5.15f)
        };

        private static readonly Vector2[] StonePadProfile =
        {
            new Vector2(0.02f, -0.25f),
            new Vector2(0.36f, -0.25f),
            new Vector2(0.29f,  0.22f),
            new Vector2(0.21f,  0.42f),
            new Vector2(0.02f,  0.42f)
        };

        private static readonly Vector2[] EarthenJarProfile =
        {
            new Vector2(0.02f, 0.00f),
            new Vector2(0.22f, 0.00f),
            new Vector2(0.40f, 0.48f),
            new Vector2(0.28f, 0.86f),
            new Vector2(0.32f, 0.95f),
            new Vector2(0.02f, 0.96f)
        };

        private static readonly Vector2[] CastBronzeBellProfile =
        {
            new Vector2(0.22f, 0.00f),
            new Vector2(0.16f, 0.22f),
            new Vector2(0.11f, 0.48f),
            new Vector2(0.01f, 0.52f)
        };

        private static readonly Vector2[] ConicalFishTrapProfile =
        {
            new Vector2(0.24f, 0.00f),
            new Vector2(0.21f, 0.22f),
            new Vector2(0.14f, 0.48f),
            new Vector2(0.075f, 0.68f),
            new Vector2(0.092f, 0.74f),
            new Vector2(0.02f, 0.75f)
        };

        private static readonly Vector2[] IndigoVatProfile =
        {
            new Vector2(0.02f, 0.00f),
            new Vector2(0.25f, 0.00f),
            new Vector2(0.37f, 0.36f),
            new Vector2(0.27f, 0.74f),
            new Vector2(0.31f, 0.80f),
            new Vector2(0.24f, 0.81f)
        };

        private static void AddLowPolyOctahedron(
            GhibliMeshBuilder b,
            Vector3 center,
            Vector3 radii,
            Color32 bottomCol,
            Color32 topCol,
            Quaternion? rot = null)
        {
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 top = center + q * new Vector3(0f, radii.y, 0f);
            Vector3 bot = center + q * new Vector3(0f, -radii.y, 0f);
            Vector3 px = center + q * new Vector3(radii.x, 0f, 0f);
            Vector3 nx = center + q * new Vector3(-radii.x, 0f, 0f);
            Vector3 pz = center + q * new Vector3(0f, 0f, radii.z);
            Vector3 nz = center + q * new Vector3(0f, 0f, -radii.z);
            Color32 midCol = Color32.Lerp(bottomCol, topCol, 0.5f);

            b.AddShadedTri(px, pz, top, midCol, midCol, topCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(1f, 1f, 1f));
            b.AddShadedTri(pz, nx, top, midCol, midCol, topCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(-1f, 1f, 1f));
            b.AddShadedTri(nx, nz, top, midCol, midCol, topCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(-1f, 1f, -1f));
            b.AddShadedTri(nz, px, top, midCol, midCol, topCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(1f, 1f, -1f));

            b.AddShadedTri(pz, px, bot, midCol, midCol, bottomCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(1f, -1f, 1f));
            b.AddShadedTri(nx, pz, bot, midCol, midCol, bottomCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(-1f, -1f, 1f));
            b.AddShadedTri(nz, nx, bot, midCol, midCol, bottomCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(-1f, -1f, -1f));
            b.AddShadedTri(px, nz, bot, midCol, midCol, bottomCol, Vector2.zero, Vector2.zero, Vector2.zero, q * new Vector3(1f, -1f, -1f));
        }

        private static void AddLowPolyCollarRing(
            GhibliMeshBuilder b,
            Vector3 center,
            float majorRadius,
            float tubeRadius,
            int segments,
            Color32 color,
            Quaternion? rot = null)
        {
            if (majorRadius <= 1e-4f || tubeRadius <= 1e-4f) return;
            int segs = Mathf.Max(4, segments);
            Quaternion q = rot ?? Quaternion.identity;
            float rOuter = majorRadius + tubeRadius;
            float rInner = Mathf.Max(0.004f, majorRadius - tubeRadius * 0.85f);
            Color32 shadeCol = GhibliMeshBuilder.ScaleRgb(color, 0.86f);
            Color32 liftCol = GhibliMeshBuilder.ScaleRgb(color, 1.06f);

            for (int i = 0; i < segs; i++)
            {
                float a0 = Mathf.PI * 2f * i / segs;
                float a1 = Mathf.PI * 2f * (i + 1) / segs;
                float aMid = (a0 + a1) * 0.5f;
                Vector3 radDir = q * new Vector3(Mathf.Cos(aMid), 0f, Mathf.Sin(aMid));
                Vector3 upDir = q * Vector3.up;

                Vector3 o0 = center + q * new Vector3(Mathf.Cos(a0) * rOuter, 0f, Mathf.Sin(a0) * rOuter);
                Vector3 o1 = center + q * new Vector3(Mathf.Cos(a1) * rOuter, 0f, Mathf.Sin(a1) * rOuter);
                Vector3 t0 = center + q * new Vector3(Mathf.Cos(a0) * rInner, tubeRadius, Mathf.Sin(a0) * rInner);
                Vector3 t1 = center + q * new Vector3(Mathf.Cos(a1) * rInner, tubeRadius, Mathf.Sin(a1) * rInner);
                Vector3 b0 = center + q * new Vector3(Mathf.Cos(a0) * rInner, -tubeRadius, Mathf.Sin(a0) * rInner);
                Vector3 b1 = center + q * new Vector3(Mathf.Cos(a1) * rInner, -tubeRadius, Mathf.Sin(a1) * rInner);

                b.AddQuad(o0, o1, t1, t0, liftCol, radDir + upDir * 0.5f);
                b.AddQuad(b0, b1, o1, o0, shadeCol, radDir - upDir * 0.5f);
                b.AddQuad(t0, t1, b1, b0, shadeCol, -radDir);
            }
        }

        private static void AddLowPolyBambooTray(
            GhibliMeshBuilder b,
            Vector3 center,
            float radius,
            float rimHeight,
            int sectors,
            Color32 weaveLight,
            Color32 weaveDark,
            Color32 rattanRimCol,
            Quaternion? rot = null)
        {
            if (radius <= 0.03f) return;
            Quaternion q = rot ?? Quaternion.identity;
            int segs = Mathf.Max(6, sectors);
            float rInner = radius * 0.88f;
            float dishDepth = Mathf.Max(0.012f, rimHeight * 0.35f);
            Vector3 upWorld = q * Vector3.up;
            Vector3 downWorld = q * Vector3.down;

            Vector3 P(float x, float y, float z) => center + q * new Vector3(x, y, z);
            Vector3 cTop = P(0f, 0.010f, 0f);
            Vector3 cBot = P(0f, 0.0f, 0f);

            for (int i = 0; i < segs; i++)
            {
                float a0 = Mathf.PI * 2f * i / segs;
                float a1 = Mathf.PI * 2f * (i + 1) / segs;
                Color32 secCol = (i % 2 == 0) ? weaveLight : weaveDark;
                Color32 underCol = GhibliMeshBuilder.ScaleRgb(weaveDark, 0.86f);

                Vector3 i0 = P(Mathf.Cos(a0) * rInner, 0.014f + dishDepth * 0.25f, Mathf.Sin(a0) * rInner);
                Vector3 i1 = P(Mathf.Cos(a1) * rInner, 0.014f + dishDepth * 0.25f, Mathf.Sin(a1) * rInner);
                Vector3 o0 = P(Mathf.Cos(a0) * radius, rimHeight, Mathf.Sin(a0) * radius);
                Vector3 o1 = P(Mathf.Cos(a1) * radius, rimHeight, Mathf.Sin(a1) * radius);

                b.AddTri(cTop, i1, i0, secCol, upWorld);
                b.AddQuad(i0, i1, o1, o0, rattanRimCol, upWorld);

                Vector3 b0 = P(Mathf.Cos(a0) * rInner, 0.0f, Mathf.Sin(a0) * rInner);
                Vector3 b1 = P(Mathf.Cos(a1) * rInner, 0.0f, Mathf.Sin(a1) * rInner);
                b.AddTri(cBot, b0, b1, underCol, downWorld);
                Vector3 radOut = q * new Vector3(Mathf.Cos((a0 + a1) * 0.5f), -0.35f, Mathf.Sin((a0 + a1) * 0.5f));
                b.AddQuad(b0, b1, o1, o0, rattanRimCol, radOut);
            }
        }

        private static void AddLowPolyBambooJarJacket(
            GhibliMeshBuilder b,
            Vector3 basePos,
            float height,
            float baseRadius,
            float bellyRadius,
            float neckRadius,
            int meridians,
            Color32 rattanDark,
            Color32 bambooLight,
            Quaternion rot)
        {
            if (height <= 0.08f) return;
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x, y, z);

            float yFoot = height * 0.06f;
            float yBelly = height * 0.48f;
            float yShld = height * 0.84f;
            float rFoot = baseRadius * 1.04f;
            float rBelly = bellyRadius * 1.02f;
            float rShld = neckRadius * 1.06f;

            AddLowPolyCollarRing(b, P(0f, yFoot, 0f), rFoot, 0.015f, 6, rattanDark, rot);
            AddLowPolyCollarRing(b, P(0f, yBelly, 0f), rBelly, 0.014f, 6, bambooLight, rot);
            AddLowPolyCollarRing(b, P(0f, yShld, 0f), rShld, 0.015f, 6, rattanDark, rot);

            int cnt = Mathf.Clamp(meridians, 5, 7);
            for (int m = 0; m < cnt; m++)
            {
                float a0 = (m / (float)cnt) * Mathf.PI * 2f;
                float a1 = a0 + (Mathf.PI / cnt) * ((m % 2 == 0) ? 0.7f : -0.7f);
                Vector3 p0 = P(Mathf.Cos(a0) * rFoot, yFoot, Mathf.Sin(a0) * rFoot);
                Vector3 p1 = P(Mathf.Cos(a1) * rShld, yShld, Mathf.Sin(a1) * rShld);
                Vector3 delta = p1 - p0;
                float len = delta.magnitude;
                if (len > 0.01f)
                {
                    Quaternion staveRot = Quaternion.FromToRotation(Vector3.up, delta / len);
                    b.AddCylinderY(p0, len, 0.011f, 0.009f, 3, (m % 2 == 0) ? bambooLight : rattanDark, staveRot, capTop: false);
                }
            }
            foreach (float sideX in new[] { -1f, 1f })
            {
                b.AddBox(P(sideX * (rBelly * 0.96f), (yBelly + yShld) * 0.5f, 0f), new Vector3(0.036f, height * 0.14f, 0.030f), rattanDark, rot);
            }
        }

        private static void AddLeanPhenNuaWeavePanel(
            GhibliMeshBuilder b,
            Vector3 center,
            float widthX,
            float heightY,
            Color32 bambooLight,
            Color32 bambooDark,
            Color32 frameTimber,
            Quaternion rot)
        {
            if (widthX <= 0.12f || heightY <= 0.12f) return;
            Vector3 P(float x, float y, float z) => center + rot * new Vector3(x, y, z);

            float hx = widthX * 0.5f;
            float hy = heightY * 0.5f;
            const float frameT = 0.045f;
            const float frameD = 0.048f;

            b.AddBox(P(0f, hy - frameT * 0.5f, 0f), new Vector3(widthX, frameT, frameD), frameTimber, rot);
            b.AddBox(P(0f, -hy + frameT * 0.5f, 0f), new Vector3(widthX, frameT, frameD), frameTimber, rot);
            b.AddBox(P(-hx + frameT * 0.5f, 0f, 0f), new Vector3(frameT, heightY, frameD), frameTimber, rot);
            b.AddBox(P(hx - frameT * 0.5f, 0f, 0f), new Vector3(frameT, heightY, frameD), frameTimber, rot);
            b.AddBox(P(0f, 0f, 0.004f), new Vector3(widthX - frameT, 0.036f, frameD * 0.88f), frameTimber, rot);

            float innerW = Mathf.Max(0.08f, widthX - frameT * 2.2f);
            float innerH = Mathf.Max(0.08f, heightY - frameT * 2.2f);
            int cols = Mathf.Clamp(Mathf.RoundToInt(innerW / 0.56f), 2, 5);
            float cellW = innerW / cols;
            float rowH = innerH * 0.46f;
            Vector3 outDir = rot * Vector3.forward;

            for (int r = 0; r < 2; r++)
            {
                float yMid = (r == 0) ? -innerH * 0.25f : innerH * 0.25f;
                for (int c = 0; c < cols; c++)
                {
                    float xMid = -innerW * 0.5f + (c + 0.5f) * cellW;
                    bool zig = ((c + r) & 1) == 0;
                    float angDeg = zig ? 38f : -38f;
                    float halfLen = Mathf.Min(cellW, rowH) * 0.56f;
                    Color32 stripCol = zig ? bambooLight : bambooDark;
                    Quaternion qBatten = rot * Quaternion.Euler(0f, 0f, angDeg);
                    Vector3 bCenter = P(xMid, yMid, 0.018f);
                    Vector3 u = qBatten * new Vector3(0.019f, 0f, 0f);
                    Vector3 v = qBatten * new Vector3(0f, halfLen, 0f);
                    b.AddQuad(bCenter - u - v, bCenter + u - v, bCenter + u + v, bCenter - u + v, stripCol, outDir);
                }
            }
        }

        private static void AddLeanTayStarMedallion(
            GhibliMeshBuilder b,
            Vector3 center,
            Quaternion faceRot,
            float radius,
            float depth,
            Color32 starPrimary,
            Color32 starSecondary)
        {
            if (radius <= 0.01f) return;
            Vector3 outN = faceRot * Vector3.forward;
            float sq = radius * 1.38f;
            b.AddBox(center, new Vector3(sq, sq, depth), starPrimary, faceRot);
            b.AddBox(center + outN * (depth * 0.22f), new Vector3(sq * 0.92f, sq * 0.92f, depth), starSecondary, faceRot * Quaternion.Euler(0f, 0f, 45f));
        }

        private static void AddLeanHippedRoof(
            GhibliMeshBuilder b,
            Vector3 baseCenter,
            float widthX,
            float ridgeHeight,
            float depthZ,
            float ridgeFraction,
            Color32 roofColor,
            Color32 ridgeTrimColor,
            Quaternion rot,
            bool includeRafterTails)
        {
            Vector3 P(float x, float y, float z) => baseCenter + rot * new Vector3(x, y, z);

            float hx = widthX * 0.5f;
            float hz = depthZ * 0.5f;
            float rx = hx * Mathf.Clamp(ridgeFraction, 0.05f, 0.92f);
            float fasciaT = Mathf.Clamp(ridgeHeight * 0.075f, 0.14f, 0.28f);
            Color32 eaveShade = GhibliMeshBuilder.ScaleRgb(roofColor, 0.86f);
            Color32 soffitCol = GhibliMeshBuilder.ScaleRgb(ridgeTrimColor, 0.92f);

            Vector3 bFL = P(-hx, 0f, hz), bFR = P(hx, 0f, hz), bBR = P(hx, 0f, -hz), bBL = P(-hx, 0f, -hz);
            Vector3 cFL = P(-hx, fasciaT, hz), cFR = P(hx, fasciaT, hz), cBR = P(hx, fasciaT, -hz), cBL = P(-hx, fasciaT, -hz);
            Vector3 rL = P(-rx, ridgeHeight + fasciaT, 0f);
            Vector3 rR = P(rx, ridgeHeight + fasciaT, 0f);

            b.AddRibbonQuad(cFL, cFR, rR, rL, eaveShade, eaveShade, roofColor, roofColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, rot * new Vector3(0f, 1f, 0.65f));
            b.AddRibbonQuad(cBR, cBL, rL, rR, eaveShade, eaveShade, roofColor, roofColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, rot * new Vector3(0f, 1f, -0.65f));
            b.AddShadedTri(cBL, cFL, rL, eaveShade, eaveShade, roofColor, Vector2.zero, Vector2.right, Vector2.up, rot * new Vector3(-0.7f, 1f, 0f));
            b.AddShadedTri(cFR, cBR, rR, eaveShade, eaveShade, roofColor, Vector2.zero, Vector2.right, Vector2.up, rot * new Vector3(0.7f, 1f, 0f));

            b.AddQuad(bFL, bFR, cFR, cFL, ridgeTrimColor, rot * Vector3.forward);
            b.AddQuad(bBR, bBL, cBL, cBR, ridgeTrimColor, rot * Vector3.back);
            b.AddQuad(bFR, bBR, cBR, cFR, ridgeTrimColor, rot * Vector3.right);
            b.AddQuad(bBL, bFL, cFL, cBL, ridgeTrimColor, rot * Vector3.left);
            b.AddQuad(bBL, bBR, bFR, bFL, soffitCol, rot * Vector3.down);

            b.AddBox(P(0f, ridgeHeight + fasciaT + 0.08f, 0f), new Vector3(rx * 2f + 0.36f, 0.22f, 0.30f), ridgeTrimColor, rot);

            if (!includeRafterTails)
            {
                return;
            }

            Color32 hipRibCol = GhibliMeshBuilder.ScaleRgb(ridgeTrimColor, 1.08f);
            void AddBeam(Vector3 p0, Vector3 p1, float radius, Color32 col)
            {
                Vector3 d = p1 - p0;
                float len = d.magnitude;
                if (len <= 1e-4f) return;
                b.AddCylinderY(p0, len, radius, radius * 0.9f, 4, col, Quaternion.FromToRotation(Vector3.up, d / len), capTop: true);
            }
            AddBeam(cFL, rL, 0.072f, hipRibCol);
            AddBeam(cFR, rR, 0.072f, hipRibCol);
            AddBeam(cBL, rL, 0.072f, hipRibCol);
            AddBeam(cBR, rR, 0.072f, hipRibCol);

            Color32 carvedFasciaBead = GhibliMeshBuilder.ScaleRgb(Color32.Lerp(ridgeTrimColor, roofColor, 0.35f), 1.16f);
            float beadH = Mathf.Clamp(fasciaT * 0.32f, 0.045f, 0.075f);
            b.AddBox(P(0f, beadH * 0.5f, hz + 0.025f), new Vector3(widthX + 0.08f, beadH, 0.05f), carvedFasciaBead, rot);
            b.AddBox(P(0f, beadH * 0.5f, -hz - 0.025f), new Vector3(widthX + 0.08f, beadH, 0.05f), carvedFasciaBead, rot);
            b.AddBox(P(hx + 0.025f, beadH * 0.5f, 0f), new Vector3(0.05f, beadH, depthZ + 0.08f), carvedFasciaBead, rot);
            b.AddBox(P(-hx - 0.025f, beadH * 0.5f, 0f), new Vector3(0.05f, beadH, depthZ + 0.08f), carvedFasciaBead, rot);

            Color32 rafterCol = GhibliMeshBuilder.Hex("#c7ac73");
            Color32 purlinCol = GhibliMeshBuilder.Hex("#98ab58");
            foreach (float inset in new[] { 0.14f, 0.36f })
            {
                float yPurlin = -0.045f - inset * 0.05f;
                b.AddCylinderY(P(-hx + 0.16f, yPurlin, hz - inset), widthX - 0.32f, 0.026f, 0.026f, 4, purlinCol, rot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
                b.AddCylinderY(P(-hx + 0.16f, yPurlin, -hz + inset), widthX - 0.32f, 0.026f, 0.026f, 4, purlinCol, rot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
                b.AddCylinderY(P(hx - inset, yPurlin, -hz + 0.16f), depthZ - 0.32f, 0.026f, 0.026f, 4, purlinCol, rot * Quaternion.Euler(90f, 0f, 0f), capTop: false);
                b.AddCylinderY(P(-hx + inset, yPurlin, -hz + 0.16f), depthZ - 0.32f, 0.026f, 0.026f, 4, purlinCol, rot * Quaternion.Euler(90f, 0f, 0f), capTop: false);
            }

            int rafterCountX = Mathf.Clamp(Mathf.RoundToInt(widthX / 1.35f), 4, 10);
            float slopeZ = ridgeHeight / Mathf.Max(0.45f, hz);
            for (int i = 0; i < rafterCountX; i++)
            {
                float tx = (rafterCountX == 1) ? 0f : Mathf.Lerp(-hx + 0.42f, hx - 0.42f, i / (float)(rafterCountX - 1));
                AddBeam(P(tx, 0.14f * slopeZ, hz - 0.56f), P(tx, -0.095f, hz + 0.15f), 0.036f, rafterCol);
                AddBeam(P(tx, 0.14f * slopeZ, -hz + 0.56f), P(tx, -0.095f, -hz - 0.15f), 0.036f, rafterCol);
            }

            int rafterCountZ = Mathf.Clamp(Mathf.RoundToInt(depthZ / 1.45f), 3, 8);
            float slopeX = ridgeHeight / Mathf.Max(0.45f, hx - rx);
            for (int j = 0; j < rafterCountZ; j++)
            {
                float tz = (rafterCountZ == 1) ? 0f : Mathf.Lerp(-hz + 0.42f, hz - 0.42f, j / (float)(rafterCountZ - 1));
                AddBeam(P(hx - 0.54f, 0.12f * slopeX, tz), P(hx + 0.14f, -0.095f, tz), 0.035f, rafterCol);
                AddBeam(P(-hx + 0.54f, 0.12f * slopeX, tz), P(-hx - 0.14f, -0.095f, tz), 0.035f, rafterCol);
            }
        }

        private static void AddLeanKhauCutFinial(
            GhibliMeshBuilder b,
            Vector3 ridgeApexPos,
            Quaternion roofRot,
            float endSignX,
            float scale,
            Color32 darkTimber,
            Color32 carvedWarm,
            Color32 accentTip)
        {
            float s = Mathf.Max(0.25f, scale);
            Vector3 P(float x, float y, float z) => ridgeApexPos + roofRot * new Vector3(x * s, y * s, z * s);

            b.AddBox(P(0f, -0.06f, 0f), new Vector3(0.22f * s, 0.20f * s, 0.28f * s), darkTimber, roofRot);
            float cantX = endSignX * 0.08f;
            foreach (float dirZ in new[] { -1f, 1f })
            {
                Vector3 p0 = P(-cantX * 0.4f, -0.22f, -dirZ * 0.20f);
                Vector3 p1 = P(cantX * 0.55f, 0.42f, dirZ * 0.24f);
                Vector3 p2 = P(cantX * 1.18f, 1.06f, dirZ * 0.34f);
                Vector3 d0 = (p1 - p0);
                Vector3 d1 = (p2 - p1);
                if (d0.magnitude > 0.01f)
                {
                    b.AddCylinderY(p0, d0.magnitude, 0.050f * s, 0.036f * s, 4, darkTimber, Quaternion.FromToRotation(Vector3.up, d0.normalized), capTop: false);
                }
                if (d1.magnitude > 0.01f)
                {
                    b.AddCylinderY(p1, d1.magnitude, 0.036f * s, 0.018f * s, 4, carvedWarm, Quaternion.FromToRotation(Vector3.up, d1.normalized), capTop: true);
                }
                AddLowPolyOctahedron(b, p2, new Vector3(0.034f * s, 0.046f * s, 0.034f * s), carvedWarm, accentTip, roofRot);
            }
            AddLowPolyCollarRing(b, P(endSignX * 0.055f, 0.10f, 0f), 0.085f * s, 0.018f * s, 5, accentTip, roofRot * Quaternion.Euler(0f, 0f, 90f));
            b.AddCylinderY(P(0f, 0.06f, 0f), 0.52f * s, 0.030f * s, 0.012f * s, 4, carvedWarm, roofRot);
            AddLowPolyOctahedron(b, P(0f, 0.60f, 0f), new Vector3(0.044f * s, 0.064f * s, 0.044f * s), carvedWarm, accentTip, roofRot);
        }

        public static void AppendTayStiltHomestead(
            GhibliMeshBuilder b,
            Vector3 worldPos,
            Quaternion rot,
            bool clayTileRoof)
        {
            Vector3 P(float x, float y, float z) => worldPos + rot * new Vector3(x, y, z);

            // 1. 12 Lathe-Turned Dark-Teak Stilt Columns + 4 Front Veranda Stilts plunging to -5.8m + Stepped Buff-Limestone Chân Tảng Pads
            float[] xs = { -5.1f, -1.7f, 1.7f, 5.1f };
            float[] zs = { -3.3f, 0.0f, 3.3f };
            foreach (float sx in xs)
            {
                foreach (float sz in zs)
                {
                    b.AddLatheY(P(sx, 0f, sz), StiltColProfile, 5, ColDarkTimber, ColWarmTimber, rot);
                    b.AddLatheY(P(sx, 0f, sz), StonePadProfile, 5, ColRiprapStone, ColBuffLimestone, rot);
                }
                // Front sàn phơi veranda support stilt at z = +5.15m
                b.AddCylinderY(P(sx, -5.8f, 5.15f), 9.15f, 0.15f, 0.13f, 5, ColDarkTimber, rot, capTop: false);
                b.AddLatheY(P(sx, 0f, 5.15f), StonePadProfile, 5, ColRiprapStone, ColBuffLimestone, rot);
            }

            // 2. Mortised Tie-Beams (xà ngang, xà dọc) + Elevated Plank Deck (y = +2.4m) + Slatted Bamboo Drying Veranda (sàn phơi)
            foreach (float sz in zs)
            {
                b.AddBox(P(0f, 2.22f, sz), new Vector3(11.2f, 0.22f, 0.18f), ColDarkTimber, rot);
            }
            foreach (float sx in xs)
            {
                b.AddBox(P(sx, 2.08f, 0.92f), new Vector3(0.18f, 0.22f, 9.2f), ColDarkTimber, rot);
            }
            b.AddBox(P(0f, 2.40f, 0.0f), new Vector3(10.8f, 0.20f, 7.0f), ColWarmTimber, rot);
            b.AddBox(P(0f, 2.36f, 4.28f), new Vector3(10.8f, 0.12f, 1.95f), ColBambooWall, rot);
            // Round bamboo floor poles across open sàn phơi veranda
            for (int bp = 0; bp < 5; bp++)
            {
                float pz = 3.45f + bp * 0.40f;
                b.AddCylinderY(P(-5.35f, 2.43f, pz), 10.7f, 0.032f, 0.032f, 4, ColBambooJade, rot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
            }

            // Geometric Tày Key-Fret Veranda Balustrade (lan can con tiện & chữ vạn, leaving stair opening at +X right end)
            b.AddBox(P(-1.15f, 3.26f, 5.18f), new Vector3(8.35f, 0.09f, 0.12f), ColWarmTimber, rot);
            b.AddBox(P(-1.15f, 2.98f, 5.18f), new Vector3(8.30f, 0.055f, 0.08f), ColDarkTimber, rot);
            b.AddBox(P(-1.15f, 2.54f, 5.18f), new Vector3(8.30f, 0.065f, 0.09f), ColDarkTimber, rot);
            for (int bl = 0; bl < 10; bl++)
            {
                float bx = Mathf.Lerp(-5.15f, 2.85f, bl / 9f);
                b.AddBox(P(bx, 2.89f, 5.18f), new Vector3(0.060f, 0.68f, 0.060f), (bl % 2 == 0) ? ColWarmTimber : ColBambooWall, rot);
            }
            // 3 Carved Tày key-fret diamond medallions along front balustrade
            foreach (float kx in new[] { -3.8f, -1.15f, 1.5f })
            {
                b.AddBox(P(kx, 2.76f, 5.18f), new Vector3(0.32f, 0.32f, 0.07f), ColDarkTimber, rot * Quaternion.Euler(0f, 0f, 45f));
                b.AddBox(P(kx, 2.76f, 5.18f), new Vector3(0.18f, 0.18f, 0.09f), ColBambooWall, rot * Quaternion.Euler(0f, 0f, 45f));
            }
            // Left gable-side veranda key-fret balustrade
            b.AddBox(P(-5.25f, 3.26f, 4.25f), new Vector3(0.11f, 0.09f, 1.92f), ColWarmTimber, rot);
            b.AddBox(P(-5.25f, 2.54f, 4.25f), new Vector3(0.09f, 0.065f, 1.92f), ColDarkTimber, rot);
            for (int sbl = 0; sbl < 3; sbl++)
            {
                b.AddBox(P(-5.25f, 2.89f, 3.48f + sbl * 0.76f), new Vector3(0.060f, 0.68f, 0.060f), ColWarmTimber, rot);
            }

            // Handcrafted wooden & bamboo veranda flower boxes overflowing with blooming crimson-red & marigold blossoms!
            float[] flowerBoxXs = { -4.35f, -2.50f, -0.65f, 1.35f };
            for (int fb = 0; fb < flowerBoxXs.Length; fb++)
            {
                AppendVerandaFlowerBox(b, P(flowerBoxXs[fb], 2.98f, 5.34f), rot, 1.18f, fb * 3 + 1);
            }
            AppendVerandaFlowerBox(b, P(-5.41f, 2.98f, 4.25f), rot * Quaternion.Euler(0f, -90f, 0f), 1.12f, 17);

            // Veranda checkered sedge mat (chiếu cói), 2 woven floor cushions, low timber tea table, clay teapot & 4 celadon cups!
            b.AddCheckeredSedgeMat(P(-2.25f, 2.44f, 4.25f), 2.24f, 1.38f, 4, 3, ColSedgeLight, ColSedgeDark, ColDaoCrimson, rot);
            foreach (float cxOff in new[] { -2.92f, -1.58f })
            {
                b.AddCylinderY(P(cxOff, 2.46f, 4.25f), 0.065f, 0.24f, 0.22f, 6, ColSedgeLight, rot);
                AddLowPolyCollarRing(b, P(cxOff, 2.49f, 4.25f), 0.225f, 0.018f, 6, ColDaoCrimson, rot);
            }
            b.AddBox(P(-2.25f, 2.66f, 4.25f), new Vector3(0.96f, 0.06f, 0.56f), ColWarmTimber, rot);
            foreach (float lx in new[] { -0.40f, 0.40f })
            {
                foreach (float lz in new[] { -0.21f, 0.21f })
                {
                    b.AddBox(P(-2.25f + lx, 2.54f, 4.25f + lz), new Vector3(0.055f, 0.20f, 0.055f), ColDarkTimber, rot);
                }
            }
            AddLowPolyBambooTray(b, P(-2.25f, 2.695f, 4.25f), 0.24f, 0.024f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, rot);
            // Lathe-sculpted clay teapot (ấm trà đất nung) with curved spout, handle & lid knob + 4 celadon cups + tea caddy
            Vector2[] teapotProf =
            {
                new Vector2(0.01f, 0.00f),
                new Vector2(0.065f, 0.00f),
                new Vector2(0.092f, 0.065f),
                new Vector2(0.066f, 0.138f),
                new Vector2(0.01f, 0.165f)
            };
            b.AddLatheY(P(-2.34f, 2.71f, 4.25f), teapotProf, 6, ColEarthenJar, ColTerracotta, rot);
            AddLowPolyOctahedron(b, P(-2.34f, 2.885f, 4.25f), new Vector3(0.018f, 0.016f, 0.018f), ColTerracottaDark, ColTerracotta, rot);
            b.AddCylinderY(P(-2.27f, 2.78f, 4.25f), 0.09f, 0.015f, 0.009f, 4, ColTerracotta, rot * Quaternion.Euler(0f, 0f, -45f), capTop: false);
            b.AddBox(P(-2.41f, 2.81f, 4.25f), new Vector3(0.025f, 0.08f, 0.016f), ColRattanCord, rot);
            b.AddCylinderY(P(-2.45f, 2.71f, 4.35f), 0.11f, 0.036f, 0.034f, 5, ColBambooJade, rot);
            foreach ((float cupX, float cupZ) in new[] { (-2.13f, 4.16f), (-2.13f, 4.34f), (-2.23f, 4.12f), (-2.23f, 4.38f) })
            {
                b.AddCylinderY(P(cupX, 2.71f, cupZ), 0.044f, 0.024f, 0.032f, 5, ColCeladonCup, rot);
            }

            // 3. 4-Bay Warm-Timber Wainscot & Phên Nứa Diagonal Bamboo-Weave Wall Framing + Propped Casement Hearth Windows!
            b.AddBox(P(0f, 2.92f, 0.0f), new Vector3(10.45f, 0.88f, 6.75f), ColWarmTimber, rot);
            b.AddBox(P(0f, 4.18f, 0.0f), new Vector3(10.35f, 1.75f, 6.65f), ColBambooWall, rot);
            b.AddBox(P(0f, 4.86f, 0.0f), new Vector3(10.65f, 0.16f, 6.95f), ColDarkTimber, rot);
            foreach (float sx in xs)
            {
                b.AddBox(P(sx, 3.82f, 3.36f), new Vector3(0.18f, 2.65f, 0.12f), ColDarkTimber, rot);
                b.AddBox(P(sx, 3.82f, -3.36f), new Vector3(0.18f, 2.65f, 0.12f), ColDarkTimber, rot);
            }

            // Diagonal phên nứa split-bamboo weave framing panels across front, rear & both gable walls
            Color32 phenLight = GhibliMeshBuilder.Hex("#d6bc84");
            Color32 phenDark  = GhibliMeshBuilder.Hex("#a88b54");
            foreach (float bx in new[] { -3.4f, 0.0f, 3.4f })
            {
                if (bx < 2.5f)
                {
                    AddLeanPhenNuaWeavePanel(b, P(bx - 1.12f, 4.14f, 3.34f), 0.88f, 1.56f, phenLight, phenDark, ColDarkTimber, rot);
                    AddLeanPhenNuaWeavePanel(b, P(bx + 1.12f, 4.14f, 3.34f), 0.88f, 1.56f, phenLight, phenDark, ColDarkTimber, rot);
                }
                else
                {
                    AddLeanPhenNuaWeavePanel(b, P(2.58f, 4.14f, 3.34f), 1.38f, 1.56f, phenLight, phenDark, ColDarkTimber, rot);
                }
                AddLeanPhenNuaWeavePanel(b, P(bx - 1.12f, 4.14f, -3.34f), 0.88f, 1.56f, phenLight, phenDark, ColDarkTimber, rot * Quaternion.Euler(0f, 180f, 0f));
                AddLeanPhenNuaWeavePanel(b, P(bx + 1.12f, 4.14f, -3.34f), 0.88f, 1.56f, phenLight, phenDark, ColDarkTimber, rot * Quaternion.Euler(0f, 180f, 0f));
            }
            foreach (float gz in new[] { -1.95f, 1.95f })
            {
                AddLeanPhenNuaWeavePanel(b, P(-5.19f, 4.14f, gz), 2.35f, 1.56f, phenLight, phenDark, ColDarkTimber, rot * Quaternion.Euler(0f, -90f, 0f));
                AddLeanPhenNuaWeavePanel(b, P( 5.19f, 4.14f, gz), 2.35f, 1.56f, phenLight, phenDark, ColDarkTimber, rot * Quaternion.Euler(0f,  90f, 0f));
            }

            void AppendHearthCasementWindow(Vector3 winCenter, Quaternion winRot, bool includeTopAwning)
            {
                Vector3 W(float x, float y, float z) => winCenter + winRot * new Vector3(x, y, z);
                // Deep timber shadowbox casing + recessed glowing amber hearth interior depth + flickering floor coal glow!
                b.AddBox(W(0f, 0f, -0.04f), new Vector3(1.58f, 1.16f, 0.22f), ColDarkTimber, winRot);
                b.AddBox(W(0f, 0.04f, -0.02f), new Vector3(1.38f, 0.96f, 0.16f), ColAmberWindow, winRot);
                b.AddBox(W(0f, -0.28f, 0.03f), new Vector3(0.92f, 0.28f, 0.10f), ColHearthCoalCore, winRot);
                b.AddBox(W(0.08f, -0.32f, 0.06f), new Vector3(0.46f, 0.16f, 0.08f), ColHearthGoldCoal, winRot);
                // Molded timber sill + interior turned wooden mullions & Tày muntin lattice bars (song cửa gỗ con tiện)!
                b.AddBox(W(0f, -0.56f, 0.09f), new Vector3(1.72f, 0.08f, 0.20f), ColWarmTimber, winRot);
                b.AddBox(W(0f,  0.56f, 0.07f), new Vector3(1.66f, 0.07f, 0.16f), ColDarkTimber, winRot);
                foreach (float mx in new[] { -0.42f, 0f, 0.42f })
                {
                    b.AddCylinderY(W(mx, -0.48f, 0.072f), 0.98f, 0.024f, 0.022f, 4, (Mathf.Abs(mx) < 0.01f) ? ColDarkTimber : ColWarmTimber, winRot, capTop: false);
                }
                b.AddBox(W(0f,  0.22f, 0.075f), new Vector3(1.38f, 0.036f, 0.042f), ColDarkTimber, winRot);
                b.AddBox(W(0f, -0.18f, 0.075f), new Vector3(1.38f, 0.036f, 0.042f), ColDarkTimber, winRot);

                // Framed louvered wooden casement shutters (cửa chớp gỗ) with stiles & angled louver slats
                foreach (float sideSign in new[] { -1f, 1f })
                {
                    Quaternion shRot = winRot * Quaternion.Euler(0f, sideSign < 0f ? 34f : -34f, 0f);
                    Vector3 shCenter = W(sideSign * 0.88f, 0f, 0.16f);
                    b.AddBox(shCenter, new Vector3(0.44f, 1.04f, 0.045f), ColWarmTimber, shRot);
                    b.AddBox(shCenter + shRot * new Vector3(0f, 0f, 0.008f), new Vector3(0.32f, 0.88f, 0.038f), ColDarkTimber, shRot);
                    for (int lv = -1; lv <= 1; lv++)
                    {
                        b.AddBox(
                            shCenter + shRot * new Vector3(0f, lv * 0.25f, 0.018f),
                            new Vector3(0.30f, 0.052f, 0.032f),
                            ColBambooWall,
                            shRot * Quaternion.Euler(22f, 0f, 0f));
                    }
                    b.AddBox(shCenter + shRot * new Vector3(-sideSign * 0.08f, 0f, 0.026f), new Vector3(0.20f, 0.036f, 0.014f), ColSteelDark, shRot);
                }
                if (includeTopAwning)
                {
                    // Propped top wooden shutter awning + twin angled bamboo prop-sticks (cây chống cửa sổ)!
                    b.AddBox(W(0f, 0.54f, 0.32f), new Vector3(1.68f, 0.07f, 0.72f), ColWarmTimber, winRot * Quaternion.Euler(24f, 0f, 0f));
                    for (int rb = -1; rb <= 1; rb++)
                    {
                        b.AddBox(W(rb * 0.52f, 0.56f, 0.33f), new Vector3(0.04f, 0.04f, 0.70f), ColDarkTimber, winRot * Quaternion.Euler(24f, 0f, 0f));
                    }
                    foreach (float px in new[] { -0.66f, 0.66f })
                    {
                        Vector3 pBot = W(px, -0.36f, 0.08f);
                        Vector3 pTop = W(px, 0.42f, 0.56f);
                        Vector3 d = pTop - pBot;
                        b.AddCylinderY(pBot, d.magnitude, 0.019f, 0.018f, 4, ColBambooJade, Quaternion.FromToRotation(Vector3.up, d.normalized), capTop: false);
                    }
                }
                else
                {
                    // Projecting carved timber rain-drip cornice hood
                    b.AddBox(W(0f, 0.64f, 0.12f), new Vector3(1.78f, 0.07f, 0.26f), ColWarmTimber, winRot * Quaternion.Euler(14f, 0f, 0f));
                }
            }

            foreach (float wx in new[] { -3.4f, 0.0f, 3.4f })
            {
                if (wx < 2.5f)
                {
                    AppendHearthCasementWindow(P(wx, 4.05f, 3.36f), rot, includeTopAwning: true);
                }
                else
                {
                    // Framed open doorway onto veranda at stair head with recessed warm bếp lửa sàn hearth glow inside
                    b.AddBox(P(4.15f, 3.65f, 3.32f), new Vector3(1.46f, 2.28f, 0.24f), ColDarkTimber, rot);
                    b.AddBox(P(4.15f, 3.62f, 3.33f), new Vector3(1.22f, 2.12f, 0.18f), ColAmberWindow, rot);
                    b.AddBox(P(4.15f, 2.86f, 3.38f), new Vector3(0.84f, 0.48f, 0.12f), ColHearthCoalCore, rot);
                    b.AddBox(P(4.15f, 2.74f, 3.41f), new Vector3(0.48f, 0.22f, 0.10f), ColHearthGoldCoal, rot);
                }
                AppendHearthCasementWindow(P(wx, 4.05f, -3.36f), rot * Quaternion.Euler(0f, 180f, 0f), includeTopAwning: false);
            }
            AppendHearthCasementWindow(P(-5.20f, 4.05f, 0f), rot * Quaternion.Euler(0f, -90f, 0f), includeTopAwning: true);
            AppendHearthCasementWindow(P( 5.20f, 4.05f, 0f), rot * Quaternion.Euler(0f,  90f, 0f), includeTopAwning: false);

            // 4. Broad 4-Sided Hipped Roof: Layered Mái Cọ Palm-Frond Courses & Ridge Cap OR Yin-Yang Terracotta Ridge Tiles + Carved Khau Cút & Hearth Chimney Vent!
            Color32 roofCol = clayTileRoof ? ColTerracotta : ColPalmThatch;
            Color32 trimCol = clayTileRoof ? ColTerracottaDark : ColDarkTimber;
            AddLeanHippedRoof(b, P(0f, 4.92f, 0.85f), 13.6f, 3.15f, 10.8f, 0.52f, roofCol, trimCol, rot, includeRafterTails: true);
            if (!clayTileRoof)
            {
                // Layered 3-course mái cọ palm-frond thatch tiers + woven ridge saddle-cap + shaggy eave frond fringes on all 4 sides!
                AddLeanHippedRoof(b, P(0f, 5.62f, 0.85f), 11.2f, 2.52f, 8.9f, 0.59f, ColPalmThatchDark, ColDarkTimber, rot, includeRafterTails: false);
                AddLeanHippedRoof(b, P(0f, 6.28f, 0.85f), 8.6f, 1.92f, 6.8f, 0.68f, GhibliMeshBuilder.ScaleRgb(ColPalmThatch, 1.06f), ColDarkTimber, rot, includeRafterTails: false);

                // Lower eave 4-sided mái cọ palm-frond fan fringe
                b.AddPalmThatchEaveFringe(P(-6.76f, 4.95f,  6.25f), P( 6.76f, 4.95f,  6.25f), rot * Vector3.forward, 0.34f, 0.24f, 14, ColSedgeLight, ColPalmThatchDark);
                b.AddPalmThatchEaveFringe(P( 6.76f, 4.95f, -4.55f), P(-6.76f, 4.95f, -4.55f), rot * Vector3.back,    0.34f, 0.24f, 14, ColSedgeLight, ColPalmThatchDark);
                b.AddPalmThatchEaveFringe(P( 6.80f, 4.95f,  6.22f), P( 6.80f, 4.95f, -4.52f), rot * Vector3.right,   0.32f, 0.22f, 10, ColPalmThatch, ColPalmThatchDark);
                b.AddPalmThatchEaveFringe(P(-6.80f, 4.95f, -4.52f), P(-6.80f, 4.95f,  6.22f), rot * Vector3.left,    0.32f, 0.22f, 10, ColPalmThatch, ColPalmThatchDark);

                // Mid-tier eave fringe + woven palm-thatch ridge roll pinned with crossed bamboo saddle-pins (nẹp tre kẹp nóc)
                b.AddPalmThatchEaveFringe(P(-5.55f, 5.65f,  5.30f), P( 5.55f, 5.65f,  5.30f), rot * Vector3.forward, 0.26f, 0.18f, 10, ColPalmThatch, ColPalmThatchDark);
                b.AddPalmThatchEaveFringe(P( 5.55f, 5.65f, -3.60f), P(-5.55f, 5.65f, -3.60f), rot * Vector3.back,    0.26f, 0.18f, 10, ColPalmThatch, ColPalmThatchDark);
                b.AddThatchRidgeSaddleCap(P(-2.92f, 8.42f, 0.85f), P(2.92f, 8.42f, 0.85f), 0.16f, 4, ColSedgeLight, ColBambooJade, ColRattanCord);
            }
            else
            {
                // Semicircular yin-yang terracotta ridge barrel tiles (ngói bò nóc) + stepped ridge end-pedestals + 4 hip-rib courses + eave scallops!
                const int ridgeTileCount = 9;
                for (int rt = 0; rt < ridgeTileCount; rt++)
                {
                    float rxTile = Mathf.Lerp(-3.48f, 3.48f, rt / (float)(ridgeTileCount - 1));
                    Color32 rtCol = (rt % 2 == 0) ? ColTerracotta : GhibliMeshBuilder.ScaleRgb(ColTerracotta, 1.14f);
                    b.AddCylinderY(P(rxTile - 0.15f, 8.34f, 0.85f), 0.30f, 0.15f, 0.14f, 5, rtCol, rot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
                }
                foreach (float endSign in new[] { -1f, 1f })
                {
                    b.AddBox(P(endSign * 3.42f, 8.44f, 0.85f), new Vector3(0.32f, 0.26f, 0.34f), ColTerracottaDark, rot);
                    b.AddBox(P(endSign * 3.46f, 8.60f, 0.85f), new Vector3(0.22f, 0.14f, 0.26f), ColCreamMarking, rot);
                }
                (Vector3 hipBot, Vector3 hipTop)[] hipRuns =
                {
                    (P(-6.80f, 5.14f,  6.25f), P(-3.54f, 8.28f, 0.85f)),
                    (P( 6.80f, 5.14f,  6.25f), P( 3.54f, 8.28f, 0.85f)),
                    (P(-6.80f, 5.14f, -4.55f), P(-3.54f, 8.28f, 0.85f)),
                    (P( 6.80f, 5.14f, -4.55f), P( 3.54f, 8.28f, 0.85f))
                };
                foreach (var (hipBot, hipTop) in hipRuns)
                {
                    Vector3 hSpan = hipTop - hipBot;
                    Quaternion hRot = Quaternion.LookRotation(hSpan.normalized, Vector3.up) * Quaternion.Euler(90f, 0f, 0f);
                    for (int ht = 0; ht < 4; ht++)
                    {
                        Vector3 hp = Vector3.Lerp(hipBot, hipTop, (ht + 0.5f) / 4f);
                        b.AddCylinderY(hp, 0.72f, 0.10f, 0.092f, 4, (ht % 2 == 0) ? ColTerracottaDark : ColTerracotta, hRot, capTop: false);
                    }
                    Vector3 outTip = (hipBot - P(0f, 5.14f, 0.85f)).normalized;
                    Vector3 curlMid = hipBot + outTip * 0.24f + Vector3.up * 0.20f;
                    Vector3 curlD = curlMid - hipBot;
                    b.AddCylinderY(hipBot, curlD.magnitude, 0.065f, 0.024f, 4, ColTerracottaDark, Quaternion.FromToRotation(Vector3.up, curlD.normalized), capTop: true);
                }
                const int eaveTileCountX = 11;
                for (int et = 0; et < eaveTileCountX; et++)
                {
                    float ex = Mathf.Lerp(-6.62f, 6.62f, et / (float)(eaveTileCountX - 1));
                    bool yangCap = (et % 2 == 0);
                    float rad = yangCap ? 0.088f : 0.072f;
                    float yOff = yangCap ? 4.98f : 4.91f;
                    Color32 tc = yangCap ? ColTerracotta : ColTerracottaDark;
                    b.AddCylinderY(P(ex, yOff,  6.18f), 0.26f, rad, rad * 0.92f, 4, tc, rot * Quaternion.Euler(108f, 0f, 0f), capTop: false);
                    b.AddCylinderY(P(ex, yOff, -4.48f), 0.26f, rad, rad * 0.92f, 4, tc, rot * Quaternion.Euler(-108f, 0f, 0f), capTop: false);
                }
                const int eaveTileCountZ = 8;
                for (int ez = 0; ez < eaveTileCountZ; ez++)
                {
                    float tz = Mathf.Lerp(-4.35f, 6.05f, ez / (float)(eaveTileCountZ - 1));
                    bool yangCap = (ez % 2 == 0);
                    float rad = yangCap ? 0.086f : 0.070f;
                    float yOff = yangCap ? 4.98f : 4.91f;
                    Color32 tc = yangCap ? ColTerracotta : ColTerracottaDark;
                    b.AddCylinderY(P( 6.72f, yOff, tz), 0.26f, rad, rad * 0.92f, 4, tc, rot * Quaternion.Euler(0f, 0f, -108f), capTop: false);
                    b.AddCylinderY(P(-6.72f, yOff, tz), 0.26f, rad, rad * 0.92f, 4, tc, rot * Quaternion.Euler(0f, 0f,  108f), capTop: false);
                }
            }

            // Carved Tày Khau Cút crossed buffalo-horn ridge finials on both gable peaks!
            AddLeanKhauCutFinial(b, P(-3.55f, 8.40f, 0.85f), rot, -1f, 1.08f, ColDarkTimber, ColWarmTimber, ColTurmericGold);
            AddLeanKhauCutFinial(b, P( 3.55f, 8.40f, 0.85f), rot,  1f, 1.08f, ColDarkTimber, ColWarmTimber, ColTurmericGold);

            // Kitchen Hearth Rooftop Smoke Vent Dormer & Twin Sculpted Earthenware Clay Chimney Pots (ống khói gốm bếp lửa sàn)!
            AppendHearthSmokeVentAndChimneyPots(b, P(2.35f, 6.18f, -1.25f), rot, clayTileRoof);

            // 5. 9-Step Notched Hardwood Exterior Staircase (cầu thang gỗ 9 bậc) + Veranda Landing + Stepped Flagstone Stair Apron!
            b.AddBox(P(4.15f, 2.38f, 5.45f), new Vector3(1.58f, 0.14f, 0.72f), ColWarmTimber, rot);
            const int treads = 9;
            for (int st = 0; st < treads; st++)
            {
                float t = st / (float)(treads - 1);
                b.AddBox(P(4.15f, Mathf.Lerp(0.24f, 2.32f, t), Mathf.Lerp(7.85f, 5.65f, t)), new Vector3(1.38f, 0.09f, 0.32f), ColWarmTimber, rot);
            }
            foreach (float sideX in new[] { 3.45f, 4.85f })
            {
                Vector3 stBot = P(sideX, -0.35f, 8.05f), stTop = P(sideX, 2.42f, 5.52f);
                Vector3 hrBot = P(sideX,  0.85f, 7.98f), hrTop = P(sideX, 3.26f, 5.45f);
                Vector3 dSt = stTop - stBot, dHr = hrTop - hrBot;
                b.AddCylinderY(stBot, dSt.magnitude, 0.085f, 0.080f, 4, ColDarkTimber, Quaternion.FromToRotation(Vector3.up, dSt.normalized), capTop: false);
                b.AddCylinderY(hrBot, dHr.magnitude, 0.052f, 0.050f, 4, ColWarmTimber, Quaternion.FromToRotation(Vector3.up, dHr.normalized), capTop: false);
                b.AddCylinderY(P(sideX, -0.25f, 7.98f), 1.18f, 0.065f, 0.058f, 5, ColDarkTimber, rot);
            }
            // Stepped dressed buff-limestone & green-slate flagstone stair landing + 3 courtyard flagstones
            b.AddFrustumBox(P(4.15f, -1.45f, 8.25f), new Vector2(2.45f, 1.95f), new Vector2(2.05f, 1.55f), 1.62f, ColRiprapStone, ColBuffLimestone, rot);
            b.AddBox(P(4.15f, 0.20f, 8.12f), new Vector3(1.86f, 0.09f, 1.18f), ColConcreteWaterline, rot);
            b.AddBox(P(4.15f, 0.10f, 8.85f), new Vector3(1.56f, 0.09f, 0.54f), ColBuffLimestone, rot);
            for (int fs = 0; fs < 3; fs++)
            {
                Vector3 fPos = P(4.15f - fs * 0.28f, -0.32f, 9.55f + fs * 0.78f);
                b.AddCylinderY(fPos, 0.38f, 0.48f - fs * 0.03f, 0.44f - fs * 0.03f, 6, (fs % 2 == 0) ? ColBuffLimestone : ColRiprapLight, rot);
            }

            // 6. Hanging Golden Maize, Braided White Garlic & Crimson Chili Pepper Bundles Under Front Eaves + Mẹt Tre Trays & Lanterns!
            b.AddCylinderY(P(-4.65f, 4.72f, 5.22f), 8.2f, 0.042f, 0.042f, 4, ColBambooJade, rot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
            float[] maizeXs = { -4.25f, -2.85f, -1.45f, -0.05f, 1.35f, 2.55f };
            for (int m = 0; m < maizeXs.Length; m++)
            {
                AppendHangingMaizeBundle(b, P(maizeXs[m], 4.70f, 5.22f), rot, seed: m * 1.7f);
            }
            foreach (float gx in new[] { -3.55f, -0.75f, 1.95f })
            {
                AppendHangingGarlicBraid(b, P(gx, 4.70f, 5.22f), rot, seed: gx);
            }
            foreach (float chx in new[] { -2.15f, 0.65f, 2.95f })
            {
                AppendHangingChiliBundle(b, P(chx, 4.70f, 5.22f), rot, seed: chx);
            }
            // 3 Woven Mẹt Tre winnowing trays hung on veranda posts
            AddLowPolyBambooTray(b, P(-4.72f, 3.82f, 5.14f), 0.38f, 0.045f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, rot * Quaternion.Euler(86f, 0f, 0f));
            AddLowPolyBambooTray(b, P(-4.12f, 3.58f, 5.14f), 0.30f, 0.040f, 6, ColBambooWall, ColSedgeDark, ColRattanCord, rot * Quaternion.Euler(86f, 0f, 0f));
            AddLowPolyBambooTray(b, P( 1.72f, 3.76f, 5.14f), 0.34f, 0.042f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, rot * Quaternion.Euler(86f, 0f, 0f));

            AppendHangingBambooLantern(b, P(-4.95f, 4.78f, 5.20f), rot, 1.0f);
            AppendHangingBambooLantern(b, P( 3.25f, 4.78f, 5.20f), rot, 1.0f);

            // 7. Twin-Tier Bamboo Drying Poles Draped with Indigo & Crimson Thổ Cẩm Brocade Textiles (deep -2.4m slope-safe bamboo posts + veranda pole!)
            AppendDrapedThoCamPoleRack(b, P(-6.55f, 0.0f, 1.90f), rot, poleSpanZ: 3.85f, poleHeightY: 1.94f, primaryIndigo: true);
            AppendDrapedThoCamPoleRack(b, P(-7.32f, 0.0f, 2.35f), rot, poleSpanZ: 2.85f, poleHeightY: 1.56f, primaryIndigo: false);
            // Cantilevered sunny front-veranda bamboo textile drying pole draped with crimson & indigo brocade sashes
            b.AddCylinderY(P(-5.65f, 2.48f, 5.42f), 2.35f, 0.036f, 0.036f, 4, ColBambooJade, rot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
            AppendDrapedBrocadeBannerOnPole(b, P(-4.95f, 2.48f, 5.42f), rot * Quaternion.Euler(0f, 90f, 0f), 0.62f, 0.92f, ColDaoCrimson, ColTurmericGold);
            AppendDrapedBrocadeBannerOnPole(b, P(-4.15f, 2.48f, 5.42f), rot * Quaternion.Euler(0f, 90f, 0f), 0.62f, 0.86f, ColTayIndigo, ColMadderRose);

            // 8. Lived-In Stilt Undercroft: Firewood Cribs, Chum Sành Jars, Carved Stone Rice-Pounding Mortars, Woven Chicken Coops & Courtyard Hens!
            AppendSplitFirewoodCrib(b, P(-3.45f, 0.0f, -1.55f), rot, rows: 3, colsPerRow: 4, logLenM: 0.96f);
            AppendSplitFirewoodCrib(b, P(-3.45f, 0.0f,  1.55f), rot * Quaternion.Euler(0f, 90f, 0f), rows: 3, colsPerRow: 4, logLenM: 0.84f);

            // Primary & secondary woven bell-domed bamboo chicken coops (lồng gà đan tre) + pecking village hens, rooster & chicks in the undercroft!
            AppendWovenBambooChickenCoop(b, P(0.92f, 0.0f, -1.48f), rot * Quaternion.Euler(0f, 18f, 0f));
            AppendUndercroftBroodCoopAndRooster(b, P(3.35f, 0.0f, -1.15f), rot * Quaternion.Euler(0f, -28f, 0f));

            // Twin glazed chum sành rainwater jars near staircase & front stilt with wooden lids & bamboo dipper
            b.AddCylinderY(P(2.55f, -0.35f, 6.75f), 0.42f, 0.48f, 0.44f, 6, ColBuffLimestone, rot);
            b.AddLatheY(P(2.55f, 0.06f, 6.75f), EarthenJarProfile, 6, ColEarthenJar, ColTerracottaDark, rot);
            b.AddCylinderY(P(2.55f, 1.01f, 6.75f), 0.05f, 0.31f, 0.29f, 6, ColWarmTimber, rot);
            b.AddCylinderY(P(2.55f, 1.07f, 6.65f), 0.56f, 0.020f, 0.018f, 4, ColBambooWall, rot * Quaternion.Euler(50f, 40f, 0f), capTop: false);

            b.AddCylinderY(P(1.75f, -0.35f, 6.45f), 0.38f, 0.38f, 0.35f, 6, ColRiprapLight, rot);
            b.AddLatheY(P(1.75f, 0.03f, 6.45f), EarthenJarProfile, 6, ColEarthenJar, ColWarmTimber, rot * Quaternion.Euler(0f, 25f, 0f));
            AddLowPolyCollarRing(b, P(1.75f, 0.94f, 6.45f), 0.28f, 0.024f, 6, ColDaoCrimson, rot);

            // Sculpted Monolithic Stone Rice-Pounding Mortars:
            AppendStoneRiceMortarStation(b, P(-0.65f, 0.0f, -1.65f), rot, includeFootLever: true);
            AppendStoneRiceMortarStation(b, P(-0.35f, 0.0f,  2.35f), rot * Quaternion.Euler(0f, 35f, 0f), includeFootLever: false);

            if (clayTileRoof)
            {
                // Undercroft wooden weaving loom (khung cửi) with indigo/madder warp
                AppendTayWoodenBrocadeLoom(b, P(1.65f, 0.02f, 1.25f), rot, compactScale: 0.88f);
            }
            else
            {
                // Cluster of red-cloth-sealed Rượu men lá fermentation jars with woven bamboo bottle-jackets under eaves
                AppendRedClothSealedWineJar(b, P(1.65f, 0.0f, 1.45f), rot, scale: 0.95f, includeBambooJacket: true);
                AppendRedClothSealedWineJar(b, P(2.45f, 0.0f, 1.75f), rot, scale: 0.86f, includeBambooJacket: true);
                AppendRedClothSealedWineJar(b, P(2.05f, 0.0f, 2.35f), rot, scale: 0.78f, includeBambooJacket: false);
            }

            // Populate the signature Tày Foothill Craft Village Courtyard (Preset 6: tay_foothill_terraces, flat 66.20m bench!)
            if (Mathf.Abs(worldPos.x - (-623.36f)) < 2.5f && Mathf.Abs(worldPos.z - (-274.90f)) < 2.5f)
            {
                AppendTayFoothillCraftCourtyard(b, 66.20f);
            }
        }

        private static void AppendHangingGarlicBraid(GhibliMeshBuilder b, Vector3 topAnchor, Quaternion rot, float seed)
        {
            Vector3 P(float x, float y, float z) => topAnchor + rot * new Vector3(x, y, z);
            // Braided dry straw stem + 4 highland garlic bulbs (chùm tỏi trắng)
            b.AddCylinderY(P(0f, -0.64f, 0f), 0.64f, 0.015f, 0.020f, 3, ColDryCornHusk, rot, capTop: false);
            for (int g = 0; g < 4; g++)
            {
                float t = g / 3f;
                float ang = g * 2.15f + seed;
                float yBulb = Mathf.Lerp(-0.22f, -0.60f, t);
                float rOff = 0.044f + (g % 2) * 0.014f;
                Vector3 bulbPos = P(Mathf.Cos(ang) * rOff, yBulb, Mathf.Sin(ang) * rOff);
                AddLowPolyOctahedron(b, bulbPos, new Vector3(0.048f, 0.040f, 0.048f), ColDryCornHusk, ColGarlicIvory, rot);
            }
        }

        private static void AppendHangingChiliBundle(GhibliMeshBuilder b, Vector3 topAnchor, Quaternion rot, float seed)
        {
            Vector3 P(float x, float y, float z) => topAnchor + rot * new Vector3(x, y, z);
            // Rattan cord + jade calyx knot + 5 vibrant crimson sun-dried chili peppers (chùm ớt chỉ thiên đỏ)
            b.AddCylinderY(P(0f, -0.22f, 0f), 0.22f, 0.012f, 0.012f, 3, ColRattanCord, rot, capTop: false);
            AddLowPolyOctahedron(b, P(0f, -0.24f, 0f), new Vector3(0.052f, 0.036f, 0.052f), ColMossStone, ColBambooJade, rot);
            for (int p = 0; p < 5; p++)
            {
                float ang = (p / 5f) * Mathf.PI * 2f + seed * 0.6f;
                float tierY = -0.30f - (p % 3) * 0.11f;
                float rad = 0.045f + (p % 2) * 0.020f;
                Quaternion podRot = rot * Quaternion.Euler(162f + Mathf.Sin(ang) * 18f, 0f, -Mathf.Cos(ang) * 18f);
                Color32 podCol = (p % 3 == 0) ? ColDaoCrimson : ColChiliBright;
                b.AddCylinderY(P(Mathf.Cos(ang) * rad, tierY, Mathf.Sin(ang) * rad), 0.16f, 0.022f, 0.004f, 3, podCol, podRot, capTop: false);
            }
        }

        private static void AppendVerandaFlowerBox(GhibliMeshBuilder b, Vector3 center, Quaternion rot, float widthX, int seed)
        {
            Vector3 P(float x, float y, float z) => center + rot * new Vector3(x, y, z);

            // Carved hardwood planter trough + dark-timber end straps + twin corbel support brackets
            b.AddFrustumBox(P(0f, -0.14f, 0f), new Vector2(widthX - 0.08f, 0.22f), new Vector2(widthX, 0.28f), 0.22f, ColDarkTimber, ColWarmTimber, rot);
            b.AddBox(P(0f, 0.09f, 0f), new Vector3(widthX + 0.04f, 0.035f, 0.30f), ColBambooWall, rot);
            b.AddBox(P(0f, 0.07f, 0f), new Vector3(widthX - 0.08f, 0.035f, 0.22f), ColDarkTimber, rot); // Rich dark garden soil
            foreach (float bx in new[] { -widthX * 0.34f, widthX * 0.34f })
            {
                b.AddBox(P(bx, -0.20f, -0.06f), new Vector3(0.055f, 0.16f, 0.18f), ColDarkTimber, rot * Quaternion.Euler(28f, 0f, 0f));
            }

            // Lush foliage puffs + trailing vine stems + blooming crimson-red & marigold-gold blossoms
            const int bushCnt = 3;
            for (int i = 0; i < bushCnt; i++)
            {
                float fx = Mathf.Lerp(-widthX * 0.34f, widthX * 0.34f, i / (float)(bushCnt - 1));
                Color32 leafCol = (i % 2 == 0) ? ColMeadowCrown : ColBushingGreen;
                b.AddOrganicFoliagePuff(P(fx, 0.16f, 0.01f), P(fx, 0f, 0f), new Vector3(0.20f, 0.12f, 0.16f), 3, 4, leafCol, 0.08f, seed + i * 1.3f);
            }
            for (int v = 0; v < 2; v++)
            {
                float vx = (v == 0 ? -0.26f : 0.24f) * widthX;
                b.AddBox(P(vx, -0.05f, 0.16f), new Vector3(0.022f, 0.30f, 0.022f), ColBushingGreen, rot * Quaternion.Euler(14f, 0f, v == 0 ? 8f : -8f));
            }

            const int bloomCount = 5;
            for (int fl = 0; fl < bloomCount; fl++)
            {
                float bx = Mathf.Lerp(-widthX * 0.38f, widthX * 0.38f, fl / (float)(bloomCount - 1));
                float bz = ((fl + seed) % 2 == 0) ? 0.06f : -0.04f;
                float by = 0.23f + ((fl * 5 + seed) % 3) * 0.028f;
                bool redBloom = ((fl + seed) % 2 == 0);
                Color32 petalOuter = redBloom ? ColDaoCrimson : ColMaizeDeep;
                Color32 stamenCol = redBloom ? ColTurmericGold : ColGarlicIvory;

                AddLowPolyOctahedron(b, P(bx, by, bz), new Vector3(0.064f, 0.050f, 0.064f), petalOuter, stamenCol, rot);
            }
        }

        private static void AppendHearthSmokeVentAndChimneyPots(GhibliMeshBuilder b, Vector3 ventOrigin, Quaternion rot, bool clayTileRoof)
        {
            Vector3 P(float x, float y, float z) => ventOrigin + rot * new Vector3(x, y, z);

            // Sloped-skirt timber kitchen hearth smoke-vent dormer (cửa thoát khói bếp lửa sàn)
            b.AddFrustumBox(P(0f, -0.45f, 0f), new Vector2(1.52f, 1.18f), new Vector2(1.36f, 1.02f), 0.88f, ColDarkTimber, ColWarmTimber, rot);
            // Louvered smoke-outlet slats on front & rear cheeks
            foreach (float sz in new[] { -0.52f, 0.52f })
            {
                for (int sl = 0; sl < 3; sl++)
                {
                    b.AddBox(P(0f, 0.08f + sl * 0.11f, sz), new Vector3(1.18f, 0.038f, 0.05f), ColBambooWall, rot * Quaternion.Euler(sz > 0f ? 24f : -24f, 0f, 0f));
                }
            }
            Color32 hoodCol = clayTileRoof ? ColTerracottaDark : ColPalmThatchDark;
            b.AddGableRoof(P(0f, 0.42f, 0f), 1.68f, 0.38f, 1.28f, hoodCol, ColDarkTimber, rot * Quaternion.Euler(0f, 90f, 0f));

            // Twin earthenware clay chimney pots (ống khói gốm đất nung) with flared collars & conical rain caps
            Vector2[] chimneyPotProf =
            {
                new Vector2(0.145f, 0.00f),
                new Vector2(0.135f, 0.22f),
                new Vector2(0.118f, 0.52f),
                new Vector2(0.156f, 0.62f),
                new Vector2(0.142f, 0.68f),
                new Vector2(0.105f, 0.68f)
            };
            foreach (float cx in new[] { -0.36f, 0.36f })
            {
                float potScale = (cx < 0f) ? 1.0f : 0.88f;
                Vector3 potBase = P(cx, 0.56f, 0f);
                b.AddLatheY(potBase, chimneyPotProf, 6, ColEarthenJar, ColTerracotta, rot);
                AddLowPolyCollarRing(b, potBase + Vector3.up * 0.48f, 0.128f, 0.016f, 6, ColTerracottaDark, rot);
                // Soot-darkened inner flue mouth + 3 iron cap struts + conical terracotta rain-cap
                b.AddCylinderY(potBase + Vector3.up * 0.65f, 0.04f, 0.102f, 0.098f, 5, ColSluiceVoid, rot);
                for (int st = 0; st < 3; st++)
                {
                    float sa = st * Mathf.PI * 2f / 3f;
                    b.AddCylinderY(potBase + rot * new Vector3(Mathf.Cos(sa) * 0.10f, 0.67f, Mathf.Sin(sa) * 0.10f), 0.13f, 0.010f, 0.010f, 3, ColSteelDark, rot, capTop: false);
                }
                b.AddCylinderY(potBase + Vector3.up * (0.78f * potScale + 0.08f), 0.11f, 0.21f, 0.02f, 6, ColTerracottaDark, rot);
            }
        }

        private static void AppendDrapedBrocadeBannerOnPole(
            GhibliMeshBuilder b,
            Vector3 poleAnchor,
            Quaternion rot,
            float clothWidthZ,
            float dropHeightY,
            Color32 mainCol,
            Color32 accentCol)
        {
            Vector3 P(float x, float y, float z) => poleAnchor + rot * new Vector3(x, y, z);

            // Rounded cloth fold wrapped cleanly over the horizontal bamboo drying pole + twin hanging front/back brocade panels
            b.AddCylinderY(P(0f, 0.012f, -clothWidthZ * 0.5f), clothWidthZ, 0.052f, 0.052f, 5, mainCol, rot * Quaternion.Euler(90f, 0f, 0f), capTop: false);
            Vector3 bannerMid = P(0f, -dropHeightY * 0.5f, 0f);
            b.AddBox(bannerMid, new Vector3(0.054f, dropHeightY, clothWidthZ), mainCol, rot);

            // Woven Tày & Red Dao geometric brocade bands + 3D diamond medallions + ivory warp-fringe hem
            b.AddBox(bannerMid + Vector3.up * (dropHeightY * 0.22f), new Vector3(0.062f, 0.085f, clothWidthZ), accentCol, rot);
            b.AddBox(bannerMid - Vector3.up * (dropHeightY * 0.24f), new Vector3(0.062f, 0.085f, clothWidthZ), ColTurmericGold, rot);
            b.AddBox(P(0f, -dropHeightY - 0.045f, 0f), new Vector3(0.058f, 0.09f, clothWidthZ), ColCreamMarking, rot);

            foreach (float sideSign in new[] { -1f, 1f })
            {
                Quaternion faceRot = rot * Quaternion.Euler(0f, sideSign > 0f ? 90f : -90f, 0f);
                AddLeanTayStarMedallion(
                    b,
                    bannerMid + rot * new Vector3(sideSign * 0.030f, 0f, 0f),
                    faceRot,
                    Mathf.Min(0.135f, clothWidthZ * 0.18f),
                    0.012f,
                    accentCol,
                    ColTurmericGold);
            }
        }

        private static void AppendDrapedThoCamPoleRack(
            GhibliMeshBuilder b,
            Vector3 origin,
            Quaternion rot,
            float poleSpanZ,
            float poleHeightY,
            bool primaryIndigo)
        {
            Vector3 P(float x, float y, float z) => origin + rot * new Vector3(x, y, z);
            float halfZ = poleSpanZ * 0.5f;

            // Deep -2.4m slope-safe bamboo upright posts + rattan lashings + horizontal bamboo drying pole
            foreach (float sz in new[] { -halfZ + 0.22f, halfZ - 0.22f })
            {
                b.AddCylinderY(P(0f, -2.4f, sz), poleHeightY + 2.52f, 0.056f, 0.046f, 5, ColBambooJade, rot, capTop: false);
                AddLowPolyCollarRing(b, P(0f, poleHeightY, sz), 0.062f, 0.015f, 5, ColRattanCord, rot);
            }
            b.AddCylinderY(P(0f, poleHeightY, -halfZ - 0.12f), poleSpanZ + 0.24f, 0.042f, 0.042f, 5, ColBambooWall, rot * Quaternion.Euler(90f, 0f, 0f));

            int count = poleSpanZ > 3.2f ? 3 : 2;
            for (int i = 0; i < count; i++)
            {
                float zOff = (count == 2)
                    ? Mathf.Lerp(-halfZ * 0.48f, halfZ * 0.48f, i)
                    : Mathf.Lerp(-halfZ * 0.62f, halfZ * 0.62f, i / 2f);
                bool useIndigo = primaryIndigo ? (i % 2 == 0) : (i % 2 == 1);
                Color32 mainCloth = useIndigo ? ColTayIndigo : ColDaoCrimson;
                Color32 accent = useIndigo ? ColDaoCrimson : ColTurmericGold;
                float dropH = (poleHeightY - 0.48f) * (0.90f + (i % 2) * 0.08f);
                AppendDrapedBrocadeBannerOnPole(b, P(0f, poleHeightY, zOff), rot, 0.78f, dropH, mainCloth, accent);
            }
        }

        private static void AppendStoneRiceMortarStation(GhibliMeshBuilder b, Vector3 origin, Quaternion rot, bool includeFootLever)
        {
            Vector3 P(float x, float y, float z) => origin + rot * new Vector3(x, y, z);

            // Lathe-carved monolithic limestone rice-pounding mortar (cối đá giã gạo nguyên khối)
            Vector2[] stoneMortarProf =
            {
                new Vector2(0.02f, -0.28f),
                new Vector2(0.32f, -0.28f),
                new Vector2(0.28f,  0.04f),
                new Vector2(0.26f,  0.24f),
                new Vector2(0.35f,  0.48f),
                new Vector2(0.36f,  0.56f),
                new Vector2(0.24f,  0.56f)
            };
            b.AddLatheY(origin, stoneMortarProf, 6, ColRiprapStone, ColBuffLimestone, rot);
            b.AddCylinderY(P(0f, 0.44f, 0f), 0.08f, 0.24f, 0.22f, 6, ColRiprapDark, rot);
            // Mound of husked golden-ivory highland sticky rice (gạo nếp nương) inside stone basin
            b.AddCylinderY(P(0f, 0.49f, 0f), 0.065f, 0.19f, 0.06f, 6, ColGarlicIvory, rot);

            if (includeFootLever)
            {
                // Foot-operated lever pestle (cối giã gạo cần đạp): twin mortised fulcrum posts + iron pivot pin + hammer-nose beam
                foreach (float fz in new[] { -0.18f, 0.18f })
                {
                    b.AddBox(P(-0.98f, 0.22f, fz), new Vector3(0.14f, 0.68f, 0.10f), ColDarkTimber, rot);
                }
                b.AddCylinderY(P(-0.98f, 0.44f, -0.24f), 0.48f, 0.024f, 0.024f, 4, ColSteelDark, rot * Quaternion.Euler(90f, 0f, 0f));
                Quaternion beamRot = rot * Quaternion.Euler(0f, 0f, -11f);
                b.AddBox(P(-0.72f, 0.50f, 0f), new Vector3(1.68f, 0.095f, 0.11f), ColWarmTimber, beamRot);
                // Vertical hardwood pounding head (đầu chày giã) plunging toward stone mortar bowl
                b.AddCylinderY(P(-0.02f, 0.48f, 0f), 0.36f, 0.055f, 0.068f, 5, ColDarkTimber, rot * Quaternion.Euler(0f, 0f, 8f));
            }
            else
            {
                // Heavy waisted hardwood hand pestle (chày gỗ giã gạo) resting in mortar + woven nong tre winnowing tray & gùi basket
                b.AddCylinderY(P(-0.04f, 0.50f, -0.02f), 0.72f, 0.052f, 0.044f, 5, ColDarkTimber, rot * Quaternion.Euler(14f, 0f, -20f));
                AddLowPolyCollarRing(b, P(0.10f, 0.86f, 0.08f), 0.046f, 0.012f, 5, ColBambooWall, rot * Quaternion.Euler(-22f, 0f, -20f));
                AddLowPolyBambooTray(b, P(0.68f, 0.02f, 0.18f), 0.38f, 0.042f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, rot);
                b.AddCylinderY(P(0.68f, 0.03f, 0.18f), 0.055f, 0.25f, 0.08f, 6, ColGarlicIvory, rot);
                b.AddCylinderY(P(-0.56f, 0.0f, 0.42f), 0.52f, 0.17f, 0.25f, 6, ColBambooWall, rot);
                AddLowPolyCollarRing(b, P(-0.56f, 0.52f, 0.42f), 0.25f, 0.018f, 6, ColRattanCord, rot);
            }
        }

        private static void AppendUndercroftBroodCoopAndRooster(GhibliMeshBuilder b, Vector3 origin, Quaternion rot)
        {
            Vector3 P(float x, float y, float z) => origin + rot * new Vector3(x, y, z);

            // Smaller woven conical bamboo brood coop (lồng úm gà con) + split-bamboo water/grain feeding trough
            const float rBase = 0.40f;
            AddLowPolyCollarRing(b, P(0f, 0.03f, 0f), rBase, 0.016f, 5, ColRattanCord, rot);
            AddLowPolyCollarRing(b, P(0f, 0.24f, 0f), rBase * 0.78f, 0.014f, 5, ColBambooJade, rot);
            AddLowPolyCollarRing(b, P(0f, 0.44f, 0f), 0.10f, 0.014f, 4, ColRattanCord, rot);
            for (int r = 0; r < 5; r++)
            {
                float a = r * Mathf.PI * 2f / 5f;
                Vector3 p0 = P(Mathf.Cos(a) * rBase, 0.02f, Mathf.Sin(a) * rBase);
                Vector3 p1 = P(Mathf.Cos(a) * 0.09f, 0.44f, Mathf.Sin(a) * 0.09f);
                Vector3 d = p1 - p0;
                float len = d.magnitude;
                if (len > 0.01f)
                {
                    b.AddCylinderY(p0, len, 0.012f, 0.010f, 3, ColBambooWall, Quaternion.FromToRotation(Vector3.up, d / len), capTop: false);
                }
            }
            // Hollowed green split-bamboo feeding trough (máng tre) with golden paddy grain
            b.AddCylinderY(P(-0.58f, 0.05f, 0.48f), 0.72f, 0.055f, 0.055f, 5, ColBambooJade, rot * Quaternion.Euler(0f, 0f, -90f));
            b.AddBox(P(-0.22f, 0.085f, 0.48f), new Vector3(0.62f, 0.03f, 0.07f), ColMaizeGold, rot);

            // Proud Tày Village Rooster (gà trống bản) with golden-copper hackles, crimson comb & arched sickle tail
            Quaternion rRot = rot * Quaternion.Euler(0f, 38f, 0f);
            Vector3 rPos = P(-0.18f, 0.02f, 0.78f);
            AddLowPolyOctahedron(b, rPos + Vector3.up * 0.16f, new Vector3(0.100f, 0.092f, 0.138f), ColDarkTimber, ColDaoCrimson, rRot);
            b.AddCylinderY(rPos + rRot * new Vector3(0f, 0.18f, 0.08f), 0.11f, 0.055f, 0.038f, 4, ColMaizeDeep, rRot * Quaternion.Euler(-14f, 0f, 0f), capTop: false);
            AddLowPolyOctahedron(b, rPos + rRot * new Vector3(0f, 0.29f, 0.11f), new Vector3(0.048f, 0.048f, 0.052f), ColMaizeGold, ColTurmericGold, rRot);
            b.AddBox(rPos + rRot * new Vector3(0f, 0.34f, 0.11f), new Vector3(0.016f, 0.046f, 0.056f), ColChiliBright, rRot);
            b.AddCylinderY(rPos + rRot * new Vector3(0f, 0.28f, 0.15f), 0.042f, 0.015f, 0.002f, 3, ColTurmericGold, rRot * Quaternion.Euler(90f, 0f, 0f), capTop: false);
            b.AddBox(rPos + rRot * new Vector3(0f, 0.24f, -0.17f), new Vector3(0.036f, 0.11f, 0.14f), ColNetOlive, rRot * Quaternion.Euler(-38f, 0f, 0f));

            // Companion pecking hen + 3 golden-yellow chicks (đàn gà con)
            Quaternion hRot = rot * Quaternion.Euler(0f, -44f, 0f);
            Vector3 hPos = P(0.32f, 0.01f, 0.62f);
            AddLowPolyOctahedron(b, hPos + Vector3.up * 0.13f, new Vector3(0.090f, 0.078f, 0.120f), ColDarkTimber, ColWarmTimber, hRot);
            AddLowPolyOctahedron(b, hPos + hRot * new Vector3(0f, 0.17f, 0.10f), new Vector3(0.046f, 0.046f, 0.048f), ColWarmTimber, ColSedgeLight, hRot * Quaternion.Euler(28f, 0f, 0f));
            b.AddBox(hPos + hRot * new Vector3(0f, 0.21f, 0.10f), new Vector3(0.014f, 0.028f, 0.038f), ColChiliBright, hRot);
            foreach ((float cx, float cz, float cyaw) in new[] { (0.14f, 0.44f, 15f), (0.48f, 0.38f, -65f), (0.26f, 0.84f, 110f) })
            {
                Vector3 cPos = P(cx, 0.045f, cz);
                Quaternion cRot = rot * Quaternion.Euler(0f, cyaw, 0f);
                AddLowPolyOctahedron(b, cPos, new Vector3(0.040f, 0.038f, 0.048f), ColMaizeGold, ColTurmericGold, cRot);
            }
        }

        private static void AppendWovenBambooChickenCoop(GhibliMeshBuilder b, Vector3 origin, Quaternion rot)
        {
            Vector3 P(float x, float y, float z) => origin + rot * new Vector3(x, y, z);
            const float baseR = 0.56f;
            const float coopH = 0.62f;

            // Grounded rattan base hoop + 3 horizontal woven bamboo belly hoops + top carry handle ring (lồng nhốt gà đan tre)
            b.AddCylinderY(P(0f, -0.18f, 0f), 0.20f, baseR * 1.03f, baseR, 6, ColBuffLimestone, rot);
            float[] hoopHeights = { 0.03f, 0.25f, 0.48f };
            float[] hoopRadii   = { baseR, baseR * 0.88f, baseR * 0.56f };
            for (int h = 0; h < hoopHeights.Length; h++)
            {
                AddLowPolyCollarRing(b, P(0f, hoopHeights[h], 0f), hoopRadii[h], 0.018f, 6, (h % 2 == 0) ? ColRattanCord : ColBambooJade, rot);
            }
            AddLowPolyCollarRing(b, P(0f, coopH + 0.02f, 0f), 0.12f, 0.016f, 5, ColRattanCord, rot);

            // 8 Arched split-bamboo meridian ribs forming the open-lattice Vietnamese bell-dome chicken coop
            const int ribCount = 8;
            for (int r = 0; r < ribCount; r++)
            {
                float ang = (r / (float)ribCount) * Mathf.PI * 2f;
                float ca = Mathf.Cos(ang);
                float sa = Mathf.Sin(ang);
                Vector3 p0 = P(ca * baseR, 0.02f, sa * baseR);
                Vector3 p1 = P(ca * baseR * 0.88f, 0.30f, sa * baseR * 0.88f);
                Vector3 p2 = P(ca * 0.11f, coopH + 0.02f, sa * 0.11f);
                Vector3 d0 = p1 - p0;
                Vector3 d1 = p2 - p1;
                if (d0.magnitude > 0.01f)
                {
                    b.AddCylinderY(p0, d0.magnitude, 0.014f, 0.012f, 3, ColBambooWall, Quaternion.FromToRotation(Vector3.up, d0.normalized), capTop: false);
                }
                if (d1.magnitude > 0.01f)
                {
                    b.AddCylinderY(p1, d1.magnitude, 0.012f, 0.010f, 3, ColSedgeLight, Quaternion.FromToRotation(Vector3.up, d1.normalized), capTop: false);
                }
            }
            // Small sliding bamboo coop door frame on +Z front + woven bamboo grain dish + 3 pecking village hens (gà bản)
            b.AddBox(P(0f, 0.18f, baseR * 0.95f), new Vector3(0.24f, 0.26f, 0.035f), ColWarmTimber, rot);
            AddLowPolyBambooTray(b, P(0.68f, 0.01f, 0.36f), 0.22f, 0.034f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, rot);
            b.AddCylinderY(P(0.68f, 0.022f, 0.36f), 0.026f, 0.15f, 0.09f, 5, ColMaizeGold, rot);

            (Vector3 henPos, float henYaw, float headPitch, Color32 plumage)[] hens =
            {
                (P( 0.06f, 0.02f, 0.04f),  25f,  0f, ColTerracotta),
                (P( 0.48f, 0.01f, 0.56f), -52f, 26f, ColSedgeLight),
                (P( 0.88f, 0.01f, 0.22f), -128f, 22f, ColEarthenJar)
            };
            foreach (var (henPos, henYaw, headPitch, plumage) in hens)
            {
                Quaternion hRot = rot * Quaternion.Euler(0f, henYaw, 0f);
                Quaternion nkRot = hRot * Quaternion.Euler(headPitch, 0f, 0f);
                float hy = headPitch > 10f ? 0.16f : 0.21f;
                float hz = headPitch > 10f ? 0.11f : 0.09f;
                AddLowPolyOctahedron(b, henPos + Vector3.up * 0.13f, new Vector3(0.092f, 0.082f, 0.122f), ColDarkTimber, plumage, hRot);
                AddLowPolyOctahedron(b, henPos + hRot * new Vector3(0f, hy, hz), new Vector3(0.048f, 0.048f, 0.050f), plumage, plumage, nkRot);
                b.AddBox(henPos + hRot * new Vector3(0f, hy + 0.048f, hz), new Vector3(0.014f, 0.032f, 0.042f), ColChiliBright, nkRot);
                b.AddCylinderY(henPos + hRot * new Vector3(0f, hy - 0.01f, hz + 0.04f), 0.036f, 0.014f, 0.002f, 3, ColTurmericGold, nkRot * Quaternion.Euler(90f, 0f, 0f), capTop: false);
                b.AddBox(henPos + hRot * new Vector3(0f, 0.18f, -0.11f), new Vector3(0.038f, 0.085f, 0.075f), ColDarkTimber, hRot * Quaternion.Euler(-28f, 0f, 0f));
            }
        }

        private static void AppendHangingMaizeBundle(GhibliMeshBuilder b, Vector3 topAnchor, Quaternion rot, float seed)
        {
            Vector3 P(float x, float y, float z) => topAnchor + rot * new Vector3(x, y, z);
            // Rattan cord + splayed dry corn-husk crown (lá bi ngô khô) + 4 clustered golden/amber maize cobs
            b.AddCylinderY(P(0f, -0.24f, 0f), 0.26f, 0.014f, 0.014f, 3, ColRattanCord, rot, capTop: false);
            b.AddCylinderY(P(0f, -0.36f, 0f), 0.18f, 0.15f, 0.03f, 5, ColDryCornHusk, rot, capTop: false);
            for (int c = 0; c < 4; c++)
            {
                float ang = (c / 4f) * Mathf.PI * 2f + seed * 0.45f;
                float ringR = (c % 2 == 0) ? 0.075f : 0.095f;
                float dropY = (c % 2 == 0) ? -0.62f : -0.69f;
                Color32 cobCol = (c % 3 == 0) ? ColMaizeDeep : ColMaizeGold;
                Quaternion cobRot = rot * Quaternion.Euler(Mathf.Sin(ang) * 16f, 0f, -Mathf.Cos(ang) * 16f);
                b.AddCylinderY(P(Mathf.Cos(ang) * ringR, dropY, Mathf.Sin(ang) * ringR), 0.32f, 0.038f, 0.052f, 4, cobCol, cobRot);
            }
        }

        private static void AppendHangingBambooLantern(GhibliMeshBuilder b, Vector3 topAnchor, Quaternion rot, float scale)
        {
            Vector3 P(float x, float y, float z) => topAnchor + rot * new Vector3(x * scale, y * scale, z * scale);
            b.AddCylinderY(P(0f, -0.24f, 0f), 0.24f * scale, 0.012f * scale, 0.012f * scale, 3, ColRattanCord, rot, capTop: false);
            b.AddCylinderY(P(0f, -0.27f, 0f), 0.04f * scale, 0.16f * scale, 0.12f * scale, 5, ColDarkTimber, rot);
            b.AddCylinderY(P(0f, -0.58f, 0f), 0.32f * scale, 0.12f * scale, 0.135f * scale, 5, ColLanternBulb, rot, capTop: false);
            b.AddCylinderY(P(0f, -0.61f, 0f), 0.035f * scale, 0.14f * scale, 0.15f * scale, 5, ColDarkTimber, rot);
            b.AddCylinderY(P(0f, -0.76f, 0f), 0.15f * scale, 0.012f * scale, 0.035f * scale, 4, ColDaoCrimson, rot, capTop: false);
        }

        private static void AppendSplitFirewoodCrib(GhibliMeshBuilder b, Vector3 origin, Quaternion rot, int rows, int colsPerRow, float logLenM)
        {
            rows = Mathf.Min(rows, 3);
            colsPerRow = Mathf.Min(colsPerRow, 4);
            Vector3 P(float x, float y, float z) => origin + rot * new Vector3(x, y, z);
            float cribHalfW = colsPerRow * 0.072f + 0.08f;
            float cribH = rows * 0.115f + 0.24f;
            foreach (float sx in new[] { -cribHalfW, cribHalfW })
            {
                foreach (float sz in new[] { -logLenM * 0.34f, logLenM * 0.34f })
                {
                    b.AddCylinderY(P(sx, -0.25f, sz), cribH + 0.25f, 0.036f, 0.032f, 4, ColDarkTimber, rot, capTop: false);
                }
            }
            for (int r = 0; r < rows; r++)
            {
                int cnt = colsPerRow - (r % 2);
                float yLog = 0.065f + r * 0.112f;
                for (int c = 0; c < cnt; c++)
                {
                    float xLog = -((cnt - 1) * 0.132f) * 0.5f + c * 0.132f;
                    Color32 logCol = ((r + c) % 2 == 0) ? ColWarmTimber : ColDarkTimber;
                    b.AddCylinderY(P(xLog, yLog, -logLenM * 0.5f), logLenM, 0.058f, 0.054f, 4, logCol, rot * Quaternion.Euler(90f, 0f, 0f));
                }
            }
        }

        private static void AppendRedClothSealedWineJar(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot, float scale, bool includeBambooJacket = false)
        {
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x * scale, y * scale, z * scale);
            Vector2[] prof =
            {
                new Vector2(0.02f * scale, 0.00f),
                new Vector2(0.21f * scale, 0.00f),
                new Vector2(0.34f * scale, 0.34f * scale),
                new Vector2(0.36f * scale, 0.60f * scale),
                new Vector2(0.25f * scale, 0.84f * scale),
                new Vector2(0.20f * scale, 0.93f * scale),
                new Vector2(0.02f * scale, 0.94f * scale)
            };
            b.AddLatheY(basePos, prof, 6, ColEarthenJar, GhibliMeshBuilder.ScaleRgb(ColEarthenJar, 1.18f), rot);
            if (includeBambooJacket)
            {
                AddLowPolyBambooJarJacket(
                    b,
                    basePos,
                    height: 0.94f * scale,
                    baseRadius: 0.21f * scale,
                    bellyRadius: 0.36f * scale,
                    neckRadius: 0.25f * scale,
                    meridians: 6,
                    rattanDark: ColRattanCord,
                    bambooLight: ColSedgeLight,
                    rot: rot);
            }
            // Draped vibrant madder-red cloth cap + braided bamboo twine tie + diamond red calligraphy wine label
            b.AddCylinderY(P(0f, 0.82f, 0f), 0.15f * scale, 0.27f * scale, 0.20f * scale, 6, ColDaoCrimson, rot);
            AddLowPolyCollarRing(b, P(0f, 0.88f, 0f), 0.21f * scale, 0.018f * scale, 6, ColBambooWall, rot);
            float labelOutZ = includeBambooJacket ? 0.376f : 0.355f;
            b.AddBox(P(0f, 0.54f, labelOutZ), new Vector3(0.21f * scale, 0.21f * scale, 0.025f * scale), ColDaoCrimson, rot * Quaternion.Euler(-8f, 0f, 45f));
            b.AddBox(P(0f, 0.54f, labelOutZ + 0.010f), new Vector3(0.13f * scale, 0.13f * scale, 0.020f * scale), ColTurmericGold, rot * Quaternion.Euler(-8f, 0f, 45f));
        }

        private static void AppendTayWoodenBrocadeLoom(GhibliMeshBuilder b, Vector3 loomBase, Quaternion rot, float compactScale = 1.0f)
        {
            float s = compactScale;
            Vector3 P(float x, float y, float z) => loomBase + rot * new Vector3(x * s, y * s, z * s);

            // 6 Mortised hardwood loom posts (rear warp posts, tall center castle posts, front cloth posts) + carved finials
            (float lx, float lh, float lz)[] posts =
            {
                (-0.56f, 1.38f, -0.82f), ( 0.56f, 1.38f, -0.82f),
                (-0.56f, 1.78f, -0.06f), ( 0.56f, 1.78f, -0.06f),
                (-0.56f, 0.94f,  0.72f), ( 0.56f, 0.94f,  0.72f)
            };
            foreach (var (lx, lh, lz) in posts)
            {
                b.AddBox(P(lx, lh * 0.5f, lz), new Vector3(0.082f * s, lh * s, 0.082f * s), ColDarkTimber, rot);
                b.AddBox(P(lx, lh + 0.018f, lz), new Vector3(0.106f * s, 0.030f * s, 0.106f * s), ColWarmTimber, rot);
                if (lh > 1.2f)
                {
                    b.AddCylinderY(P(lx, lh + 0.032f, lz), 0.075f * s, 0.036f * s, 0.048f * s, 5, ColWarmTimber, rot);
                    AddLowPolyOctahedron(b, P(lx, lh + 0.125f, lz), new Vector3(0.044f * s, 0.060f * s, 0.044f * s), ColDaoCrimson, ColTurmericGold, rot);
                    if (lh > 1.6f)
                    {
                        float signX = lx < 0f ? -1f : 1f;
                        b.AddBox(P(lx + signX * 0.06f, lh + 0.22f, lz - 0.015f), new Vector3(0.14f * s, 0.045f * s, 0.042f * s), ColTurmericGold, rot * Quaternion.Euler(0f, 0f, signX * 38f));
                    }
                }
                else
                {
                    AddLowPolyOctahedron(b, P(lx, lh + 0.058f, lz), new Vector3(0.040f * s, 0.044f * s, 0.040f * s), ColDarkTimber, ColWarmTimber, rot);
                }
            }
            foreach (float sx in new[] { -0.56f, 0.56f })
            {
                b.AddBox(P(sx, 0.84f, -0.05f), new Vector3(0.068f * s, 0.075f * s, 1.66f * s), ColWarmTimber, rot);
                b.AddBox(P(sx, 0.22f, -0.05f), new Vector3(0.062f * s, 0.065f * s, 1.60f * s), ColDarkTimber, rot);
            }
            // Foot treadles (bàn đạp go) under warp
            b.AddBox(P(-0.14f, 0.14f, 0.34f), new Vector3(0.11f * s, 0.035f * s, 0.68f * s), ColWarmTimber, rot * Quaternion.Euler(10f, 0f, 0f));
            b.AddBox(P( 0.14f, 0.18f, 0.34f), new Vector3(0.11f * s, 0.035f * s, 0.68f * s), ColWarmTimber, rot * Quaternion.Euler(16f, 0f, 0f));

            // Overhead bamboo castle beam + carved wooden heddle pulley blocks + rear ivory warp roller + front chàm-indigo cloth roller
            b.AddCylinderY(P(-0.64f, 1.74f, -0.06f), 1.28f * s, 0.042f * s, 0.042f * s, 5, ColBambooJade, rot * Quaternion.Euler(0f, 0f, -90f));
            foreach (float px in new[] { -0.28f, 0.28f })
            {
                b.AddBox(P(px, 1.64f, -0.06f), new Vector3(0.048f * s, 0.12f * s, 0.075f * s), ColWarmTimber, rot);
                AddLowPolyCollarRing(b, P(px, 1.61f, -0.06f), 0.034f * s, 0.010f * s, 5, ColDarkTimber, rot * Quaternion.Euler(0f, 0f, 90f));
            }
            b.AddCylinderY(P(-0.60f, 1.06f, -0.82f), 1.20f * s, 0.068f * s, 0.068f * s, 6, ColCreamMarking, rot * Quaternion.Euler(0f, 0f, -90f));
            b.AddCylinderY(P(-0.60f, 0.78f,  0.72f), 1.20f * s, 0.072f * s, 0.072f * s, 6, ColTayIndigo, rot * Quaternion.Euler(0f, 0f, -90f));

            // Smooth continuous multi-station warp-to-cloth sheet
            const float halfClothW = 0.49f;
            const float halfThick = 0.011f;
            Vector3[] SheetRing(float yCenter, float zCenter)
            {
                return new[]
                {
                    P(-halfClothW, yCenter - halfThick, zCenter),
                    P( halfClothW, yCenter - halfThick, zCenter),
                    P( halfClothW, yCenter + halfThick, zCenter),
                    P(-halfClothW, yCenter + halfThick, zCenter)
                };
            }

            Vector3[][] warpStations =
            {
                SheetRing(1.06f, -0.82f),
                SheetRing(1.03f, -0.24f),
                SheetRing(0.90f,  0.22f)
            };
            b.AddLoftedCrossSections(
                warpStations,
                new[] { ColCreamMarking, ColCreamMarking, GhibliMeshBuilder.Hex("#e8e0cc") },
                capStart: true,
                capEnd: false);

            Vector3[][] clothStations =
            {
                SheetRing(0.90f, 0.22f),
                SheetRing(0.84f, 0.48f),
                SheetRing(0.78f, 0.72f)
            };
            b.AddLoftedCrossSections(
                clothStations,
                new[] { ColTayIndigo, ColTayIndigo, ColTayIndigo },
                capStart: false,
                capEnd: true);

            // Selvedge borders, crimson/turmeric/madder weft bands & 3D sun-diamond motifs
            Quaternion clothSlopeRot = rot * Quaternion.Euler(13.5f, 0f, 0f);
            Quaternion clothTopFaceRot = clothSlopeRot * Quaternion.Euler(-90f, 0f, 0f);
            foreach (float selX in new[] { -0.455f, 0.455f })
            {
                b.AddBox(P(selX, 0.845f, 0.47f), new Vector3(0.032f * s, 0.018f * s, 0.50f * s), ColDaoCrimson, clothSlopeRot);
            }
            b.AddBox(P(0f, 0.875f, 0.33f), new Vector3(0.88f * s, 0.020f * s, 0.055f * s), ColDaoCrimson, clothSlopeRot);
            b.AddBox(P(0f, 0.812f, 0.60f), new Vector3(0.88f * s, 0.020f * s, 0.055f * s), ColTurmericGold, clothSlopeRot);
            b.AddBox(P(0f, 0.795f, 0.67f), new Vector3(0.88f * s, 0.020f * s, 0.045f * s), ColMadderRose, clothSlopeRot);
            foreach (float starX in new[] { -0.28f, 0f, 0.28f })
            {
                AddLeanTayStarMedallion(
                    b,
                    P(starX, 0.848f, 0.465f),
                    clothTopFaceRot,
                    0.068f * s,
                    0.014f * s,
                    ColDaoCrimson,
                    ColTurmericGold);
            }

            // Tiered bamboo heddle rods (go cửi), hollow bamboo warp-separator cylinder, reed beater & crimson boat shuttle
            for (int h = 0; h < 4; h++)
            {
                b.AddCylinderY(P(-0.52f, 1.28f + h * 0.085f, -0.14f + h * 0.035f), 1.04f * s, 0.015f * s, 0.015f * s, 4, ColBambooWall, rot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
            }
            b.AddCylinderY(P(-0.50f, 1.09f, -0.24f), 1.00f * s, 0.068f * s, 0.068f * s, 6, ColBambooJade, rot * Quaternion.Euler(0f, 0f, -90f));
            b.AddBox(P(0f, 0.94f, 0.22f), new Vector3(1.10f * s, 0.12f * s, 0.04f * s), ColWarmTimber, rot * Quaternion.Euler(-12f, 0f, 0f));
            b.AddCylinderY(P(-0.08f, 0.89f, 0.30f), 0.38f * s, 0.026f * s, 0.012f * s, 5, ColDaoCrimson, rot * Quaternion.Euler(0f, 0f, -90f));
        }

        public static void AppendTayFoothillCraftCourtyard(
            GhibliMeshBuilder b,
            float terraceY,
            bool skipBrocadePavilion = false,
            bool skipTeaPavilion = false)
        {
            // 1. Ceremonial Cây Nêu Festival Pole & Hát Then Sedge Mat Plaza at (-601.5, 66.20, -253.5)
            AppendCayNeuAndHatThenPlaza(b, new Vector3(-601.5f, terraceY, -253.5f));

            // 2. Thổ Cẩm Brocade Frame Loom, Sedge Mat & Chàm Indigo Dye Pavilion at (-609.0, 66.20, -261.5)
            if (!skipBrocadePavilion)
            {
                AppendThoCamBrocadeLoomPavilion(b, new Vector3(-609.0f, terraceY, -261.5f), Quaternion.Euler(0f, -38f, 0f));
            }

            // 3. Red Dao Ceremonial Barrel Drum & Graduated Bronze Bell Stand at (-608.5, 66.20, -244.0)
            AppendDaoCeremonialBellDrumCourtyard(b, new Vector3(-608.5f, terraceY, -244.0f), Quaternion.Euler(0f, -52f, 0f));

            // 4. Rượu Men Lá Distillery is instantiated directly from ruou_men_la_distillery.glb by FreeGuyRegionImporter.

            // 5. Shan Tuyết Tea Roaster (Cast-Iron Wok + Mẹt Tre Trays) & Tày Hollowed-Log Beehives at (-581.0, 66.20, -243.5)
            if (!skipTeaPavilion)
            {
                AppendShanTuyetTeaAndBeehivePavilion(b, new Vector3(-581.0f, terraceY, -243.5f), Quaternion.Euler(0f, -122f, 0f));
            }

            // 6. Organic Domed Flagstone Courtyard Garden Paths linking all 4 workshops & homesteads (deep -0.35m earth skirts!)
            AppendCourtyardSteppingStoneRun(b, new Vector3(-615.5f, terraceY, -268.0f), new Vector3(-603.5f, terraceY, -255.0f), 9, 1.4f, 11);
            AppendCourtyardSteppingStoneRun(b, new Vector3(-600.0f, terraceY, -255.0f), new Vector3(-590.5f, terraceY, -262.0f), 7, -1.1f, 23);
            AppendCourtyardSteppingStoneRun(b, new Vector3(-600.0f, terraceY, -252.0f), new Vector3(-585.5f, terraceY, -245.5f), 9, 1.3f, 37);
            AppendCourtyardSteppingStoneRun(b, new Vector3(-603.0f, terraceY, -251.5f), new Vector3(-607.0f, terraceY, -246.5f), 5, -0.6f, 53);
        }

        private static void AppendCourtyardSteppingStoneRun(
            GhibliMeshBuilder b,
            Vector3 start,
            Vector3 end,
            int count,
            float curveSagZ,
            int seed)
        {
            for (int s = 0; s < count; s++)
            {
                float t = count <= 1 ? 0.5f : s / (float)(count - 1);
                Vector3 p = Vector3.Lerp(start, end, t);
                p.z += Mathf.Sin(t * Mathf.PI) * curveSagZ;
                float rad = 0.48f + ((s * 17 + seed) % 5) * 0.035f;
                Color32 col = (s % 3 == 0) ? ColRiprapLight : ColBuffLimestone;
                b.AddCylinderY(new Vector3(p.x, p.y - 0.34f, p.z), 0.395f, rad * 1.06f, rad, 6, col, Quaternion.Euler(0f, s * 27f + seed, 0f));
            }
        }

        private static void AppendStoneIncensePedestal(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot, float scale = 1.0f)
        {
            float s = scale;
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x * s, y * s, z * s);

            // Grounded stepped buff-limestone base (-1.1m skirt so zero floating on slopes!), shaft & carved lotus bowl
            b.AddFrustumBox(P(0f, -1.10f, 0f), new Vector2(0.56f * s, 0.56f * s), new Vector2(0.46f * s, 0.46f * s), 1.22f * s, ColRiprapDark, ColBuffLimestone, rot);
            b.AddBox(P(0f, 0.16f, 0f), new Vector3(0.38f * s, 0.08f * s, 0.38f * s), ColRiprapLight, rot);
            b.AddCylinderY(P(0f, 0.20f, 0f), 0.56f * s, 0.115f * s, 0.098f * s, 6, ColBuffLimestone, rot);
            AddLowPolyCollarRing(b, P(0f, 0.76f, 0f), 0.135f * s, 0.028f * s, 6, ColRiprapLight, rot);
            // Carved stone lotus-petal capital platform + bronze/stone censer + glowing crimson incense sticks
            b.AddFrustumBox(P(0f, 0.78f, 0f), new Vector2(0.28f * s, 0.28f * s), new Vector2(0.38f * s, 0.38f * s), 0.11f * s, ColRiprapStone, ColBuffLimestone, rot);
            b.AddCylinderY(P(0f, 0.89f, 0f), 0.15f * s, 0.095f * s, 0.118f * s, 6, ColCastBronze, rot);
            AddLowPolyCollarRing(b, P(0f, 1.03f, 0f), 0.118f * s, 0.016f * s, 6, ColTurmericGold, rot);
            b.AddCylinderY(P(0f, 1.02f, 0f), 0.03f * s, 0.095f * s, 0.095f * s, 5, ColDryCornHusk, rot); // Incense ash bed
            for (int st = -1; st <= 1; st++)
            {
                b.AddCylinderY(P(st * 0.024f, 1.04f, 0f), 0.22f * s, 0.005f * s, 0.005f * s, 3, ColDaoCrimson, rot * Quaternion.Euler(0f, 0f, st * 8f), capTop: false);
                AddLowPolyOctahedron(b, P(st * 0.052f, 1.26f, 0f), new Vector3(0.012f * s, 0.012f * s, 0.012f * s), ColHearthCoalCore, ColHearthGoldCoal);
            }
        }

        private static void AppendCeremonialRitualScrollBanner(
            GhibliMeshBuilder b,
            Vector3 topAnchor,
            Quaternion rot,
            float width,
            float height,
            bool crimsonOuter)
        {
            Vector3 P(float x, float y, float z) => topAnchor + rot * new Vector3(x, y, z);
            Color32 borderCol = crimsonOuter ? ColDaoCrimson : ColTayIndigo;
            Color32 fieldCol  = crimsonOuter ? ColCreamMarking : ColDaoCrimson;

            // Hanging silk cord + top & bottom turned wooden scroll dowels with golden end-finials
            Vector3 cordApex = P(0f, 0f, 0f);
            foreach (float sideSign in new[] { -1f, 1f })
            {
                Vector3 cArm = P(sideSign * width * 0.36f, -0.14f, 0f);
                Vector3 d = cordApex - cArm;
                if (d.magnitude > 0.005f)
                {
                    b.AddCylinderY(cArm, d.magnitude, 0.009f, 0.009f, 3, ColTurmericGold, Quaternion.FromToRotation(Vector3.up, d.normalized), capTop: false);
                }
            }
            foreach (float dy in new[] { -0.15f, -0.15f - height })
            {
                b.AddCylinderY(P(-width * 0.58f, dy, 0f), width * 1.16f, 0.020f, 0.020f, 5, ColDarkTimber, rot * Quaternion.Euler(0f, 0f, -90f));
                AddLowPolyOctahedron(b, P(-width * 0.60f, dy, 0f), new Vector3(0.026f, 0.024f, 0.024f), ColCastBronze, ColTurmericGold, rot);
                AddLowPolyOctahedron(b, P( width * 0.60f, dy, 0f), new Vector3(0.026f, 0.024f, 0.024f), ColCastBronze, ColTurmericGold, rot);
            }

            // Brocade scroll backing + painted inner ritual talismanic parchment + sacred geometric Red Dao seals
            Vector3 mid = P(0f, -0.15f - height * 0.5f, 0f);
            b.AddBox(mid, new Vector3(width, height, 0.024f), borderCol, rot);
            b.AddBox(mid, new Vector3(width * 0.74f, height * 0.80f, 0.032f), fieldCol, rot);
            foreach (float faceSign in new[] { -1f, 1f })
            {
                Quaternion fRot = faceSign > 0f ? rot : rot * Quaternion.Euler(0f, 180f, 0f);
                AddLeanTayStarMedallion(
                    b,
                    mid + rot * new Vector3(0f, height * 0.16f, faceSign * 0.018f),
                    fRot,
                    width * 0.22f,
                    0.010f,
                    ColDaoCrimson,
                    ColTurmericGold);
                // Ritual calligraphy / talismanic horizontal seal bars
                for (int ln = 0; ln < 3; ln++)
                {
                    b.AddBox(
                        mid + rot * new Vector3(0f, -height * (0.06f + ln * 0.11f), faceSign * 0.019f),
                        new Vector3(width * (0.48f - (ln % 2) * 0.12f), 0.026f, 0.008f),
                        crimsonOuter ? ColDaoCrimson : ColTurmericGold,
                        rot);
                }
            }
            // Swaying crimson & gold silk bottom tassels
            foreach (float tx in new[] { -width * 0.26f, 0f, width * 0.26f })
            {
                b.AddCylinderY(P(tx, -0.15f - height - 0.18f, 0f), 0.18f, 0.010f, 0.028f, 4, (Mathf.Abs(tx) < 0.01f) ? ColTurmericGold : ColDaoCrimson, rot, capTop: false);
            }
        }

        private static void AppendCrimsonGoldFlameFinial(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot, float scale = 1.0f)
        {
            float s = scale;
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x * s, y * s, z * s);

            // Carved crimson lotus pedestal + golden solar ring + twin upturned flame/phoenix wings + gilded spire
            b.AddCylinderY(P(0f, 0f, 0f), 0.09f * s, 0.11f * s, 0.08f * s, 5, ColDaoCrimson, rot);
            AddLowPolyCollarRing(b, P(0f, 0.14f, 0f), 0.105f * s, 0.020f * s, 5, ColTurmericGold, rot * Quaternion.Euler(90f, 0f, 0f));
            foreach (float sideX in new[] { -1f, 1f })
            {
                b.AddBox(P(sideX * 0.14f, 0.22f, 0f), new Vector3(0.052f * s, 0.28f * s, 0.036f * s), ColDaoCrimson, rot * Quaternion.Euler(0f, 0f, -sideX * 30f));
            }
            b.AddCylinderY(P(0f, 0.09f, 0f), 0.34f * s, 0.038f * s, 0.010f * s, 4, ColTurmericGold, rot, capTop: false);
            AddLowPolyOctahedron(b, P(0f, 0.44f, 0f), new Vector3(0.038f * s, 0.054f * s, 0.038f * s), ColDaoCrimson, ColTurmericGold, rot);
        }

        private static void AppendCayNeuAndHatThenPlaza(GhibliMeshBuilder b, Vector3 poleOrigin)
        {
            // Octagonal carved buff-limestone pedestal plunging -3.5m + stone curb collar + ceremonial stone incense pedestal
            b.AddCylinderY(poleOrigin - Vector3.up * 3.5f, 3.88f, 1.95f, 1.72f, 8, ColBuffLimestone);
            AddLowPolyCollarRing(b, poleOrigin + Vector3.up * 0.38f, 1.66f, 0.065f, 10, ColRiprapLight);
            AppendStoneIncensePedestal(b, poleOrigin + new Vector3(0.0f, 0.38f, 1.48f), Quaternion.identity, scale: 0.92f);

            // 4 marigold & chrysanthemum earthenware planters around collar
            for (int p = 0; p < 4; p++)
            {
                float ang = (p + 0.5f) * Mathf.PI * 0.5f;
                Vector3 potPos = poleOrigin + new Vector3(Mathf.Cos(ang) * 1.26f, 0.38f, Mathf.Sin(ang) * 1.26f);
                b.AddCylinderY(potPos, 0.36f, 0.22f, 0.29f, 6, ColEarthenJar);
                b.AddOrganicFoliagePuff(potPos + Vector3.up * 0.44f, potPos, new Vector3(0.36f, 0.24f, 0.36f), 3, 4, ColMeadowCrown, 0.08f, p + 0.7f);
                b.AddOrganicFoliagePuff(potPos + Vector3.up * 0.56f, potPos, new Vector3(0.30f, 0.20f, 0.30f), 3, 4, ColTurmericGold, 0.12f, p + 2.3f);
            }

            // Checkered sedge mat (chiếu cói) & low hardwood Hát Then performance bench beside the plaza
            Vector3 benchPos = poleOrigin + new Vector3(-1.60f, 0.02f, 1.40f);
            Quaternion benchRot = Quaternion.Euler(0f, 22f, 0f);
            b.AddCheckeredSedgeMat(benchPos, 1.85f, 1.35f, 4, 3, ColSedgeLight, ColSedgeDark, ColDaoCrimson, benchRot);
            b.AddBox(benchPos + benchRot * new Vector3(0f, 0.22f, -0.28f), new Vector3(0.86f, 0.38f, 0.36f), ColWarmTimber, benchRot);

            // 9.85m tapering golden-jade bamboo culm with sculpted nodal rings & graceful whip-tip arc
            Vector3[] culmPts =
            {
                poleOrigin + new Vector3(0f, 0.35f, 0f),
                poleOrigin + new Vector3(0.05f, 3.5f, 0.02f),
                poleOrigin + new Vector3(0.22f, 6.8f, 0.10f),
                poleOrigin + new Vector3(0.68f, 9.1f, 0.28f),
                poleOrigin + new Vector3(1.25f, 9.85f, 0.48f)
            };
            b.AddTubeAlongPolyline(culmPts, 0.115f, 0.036f, 5, ColBambooWall, ColBambooJade);
            for (int nd = 1; nd <= 5; nd++)
            {
                float nt = nd / 6.2f;
                Vector3 nPos = Vector3.Lerp(culmPts[0], culmPts[2], Mathf.Clamp01(nt * 1.35f));
                AddLowPolyCollarRing(b, nPos, Mathf.Lerp(0.11f, 0.07f, nt), 0.015f, 5, ColRattanCord);
            }
            b.AddOrganicFoliagePuff(culmPts[4], culmPts[3], new Vector3(0.58f, 0.44f, 0.58f), 4, 5, ColMeadowCrown, 0.4f, 7.7f);

            // Woven cosmic crimson-and-gold sun/moon hoop + carved crimson/gold flame finial + bamboo wind-chime tubes
            Vector3 hoopCenter = poleOrigin + new Vector3(0.35f, 7.85f, 0.15f);
            AddLowPolyCollarRing(b, hoopCenter, 0.72f, 0.048f, 10, ColBambooWall, Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(hoopCenter - Vector3.forward * 0.04f, 0.08f, 0.68f, 0.68f, 8, ColDaoCrimson, Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(hoopCenter - Vector3.forward * 0.06f, 0.12f, 0.34f, 0.34f, 6, ColTurmericGold, Quaternion.Euler(90f, 0f, 0f));
            AppendCrimsonGoldFlameFinial(b, hoopCenter + new Vector3(0f, 0.72f, 0f), Quaternion.identity, scale: 1.15f);
            AppendHangingBambooLantern(b, hoopCenter - Vector3.up * 0.68f, Quaternion.identity, 1.15f);
            for (int ch = 0; ch < 5; ch++)
            {
                float ca = ch * Mathf.PI * 2f / 5f;
                b.AddCylinderY(hoopCenter + new Vector3(Mathf.Cos(ca) * 0.22f, -1.35f, Mathf.Sin(ca) * 0.22f), 0.34f, 0.018f, 0.018f, 4, ColBambooWall, capTop: false);
            }

            // Twin vertical crimson-and-gold Lồng Tồng ritual scroll banners at y = 4.95m + carved arm finials
            Vector3 bannerArm = poleOrigin + new Vector3(0.12f, 4.95f, 0.05f);
            b.AddCylinderY(bannerArm - Vector3.right * 0.78f, 1.56f, 0.028f, 0.028f, 5, ColBambooJade, Quaternion.Euler(0f, 0f, -90f));
            AppendCrimsonGoldFlameFinial(b, bannerArm - Vector3.right * 0.80f, Quaternion.Euler(0f, 0f,  90f), scale: 0.65f);
            AppendCrimsonGoldFlameFinial(b, bannerArm + Vector3.right * 0.80f, Quaternion.Euler(0f, 0f, -90f), scale: 0.65f);
            AppendCeremonialRitualScrollBanner(b, bannerArm + new Vector3(-0.46f, 0f, 0f), Quaternion.identity, 0.44f, 1.48f, crimsonOuter: true);
            AppendCeremonialRitualScrollBanner(b, bannerArm + new Vector3( 0.46f, 0f, 0f), Quaternion.identity, 0.44f, 1.48f, crimsonOuter: false);

            // 5-color flowing silk guy-ribbons + festive triangular bunting pennants + embroidered diamond quả còn tassels
            Color32[] ribbonCols = { ColDaoCrimson, ColTurmericGold, ColTayIndigo, ColBushingGreen, ColMadderRose };
            for (int r = 0; r < 5; r++)
            {
                float rAng = r * Mathf.PI * 2f / 5f;
                Vector3 rEnd = poleOrigin + new Vector3(Mathf.Cos(rAng) * 2.45f, 2.25f, Mathf.Sin(rAng) * 2.45f);
                b.AddCatenaryWire(hoopCenter, rEnd, 0.45f, 0.048f, 4, ribbonCols[r]);
                b.AddCylinderY(new Vector3(rEnd.x, poleOrigin.y - 1.2f, rEnd.z), 3.55f, 0.036f, 0.030f, 4, ColBambooJade);
                b.AddBox(rEnd, new Vector3(0.22f, 0.22f, 0.22f), ribbonCols[r], Quaternion.Euler(45f, r * 30f, 45f));
                b.AddCylinderY(rEnd - Vector3.up * 0.36f, 0.28f, 0.015f, 0.045f, 4, ribbonCols[(r + 1) % 5], capTop: false);
                for (int fl = 1; fl <= 3; fl++)
                {
                    float ft = fl / 4f;
                    Vector3 fp = Vector3.Lerp(hoopCenter, rEnd, ft) - Vector3.up * (4f * 0.45f * ft * (1f - ft) + 0.10f);
                    b.AddCylinderY(fp, 0.14f, 0.008f, 0.055f, 3, ribbonCols[(r + fl) % 5], capTop: false);
                }
            }
        }

        private static void AppendThoCamBrocadeLoomPavilion(GhibliMeshBuilder b, Vector3 loomOrigin, Quaternion loomRot)
        {
            Vector3 LW(float x, float y, float z) => loomOrigin + loomRot * new Vector3(x, y, z);

            // Dressed sandstone-and-limestone plinth (6.8m x 5.2m, -3.4m slope skirt to +0.18m) + dark-timber perimeter curbs
            b.AddFrustumBox(LW(0f, -3.4f, 0f), new Vector2(7.1f, 5.5f), new Vector2(6.4f, 4.8f), 3.58f, ColRiprapStone, ColBuffLimestone, loomRot);
            b.AddBox(LW(0f, 0.20f, -2.32f), new Vector3(6.35f, 0.09f, 0.12f), ColDarkTimber, loomRot);
            b.AddBox(LW(0f, 0.20f,  2.32f), new Vector3(6.35f, 0.09f, 0.12f), ColDarkTimber, loomRot);

            // Checkered woven sedge mat (chiếu cói) right beneath the wooden loom & weaver's bench
            b.AddCheckeredSedgeMat(LW(-0.85f, 0.18f, 0.15f), 2.85f, 2.65f, 4, 4, ColSedgeLight, ColSedgeDark, ColDaoCrimson, loomRot);

            // 4 Dark-timber pavilion posts + stone collars + diagonal knee braces + hipped palm-thatch roof & eave fringes
            foreach (float px in new[] { -2.55f, 2.25f })
            {
                foreach (float pz in new[] { -1.85f, 1.85f })
                {
                    b.AddCylinderY(LW(px, 0.18f, pz), 2.82f, 0.105f, 0.09f, 6, ColDarkTimber, loomRot, capTop: false);
                    b.AddCylinderY(LW(px, 0.18f, pz), 0.14f, 0.19f, 0.16f, 6, ColRiprapLight, loomRot);
                    float dirX = px < 0f ? 1f : -1f;
                    b.AddBox(LW(px + dirX * 0.28f, 2.68f, pz), new Vector3(0.68f, 0.075f, 0.075f), ColWarmTimber, loomRot * Quaternion.Euler(0f, 0f, dirX * 38f));
                }
            }
            b.AddBox(LW(-0.15f, 2.88f, -1.85f), new Vector3(5.15f, 0.14f, 0.12f), ColDarkTimber, loomRot);
            b.AddBox(LW(-0.15f, 2.88f,  1.85f), new Vector3(5.15f, 0.14f, 0.12f), ColDarkTimber, loomRot);
            AddLeanHippedRoof(b, LW(-0.15f, 2.95f, 0f), 6.3f, 1.48f, 4.8f, 0.56f, ColPalmThatch, ColDarkTimber, loomRot, includeRafterTails: true);
            b.AddPalmThatchEaveFringe(LW(-3.26f, 2.98f,  2.38f), LW( 2.96f, 2.98f,  2.38f), loomRot * Vector3.forward, 0.24f, 0.17f, 10, ColSedgeLight, ColPalmThatchDark);
            b.AddPalmThatchEaveFringe(LW( 2.96f, 2.98f, -2.38f), LW(-3.26f, 2.98f, -2.38f), loomRot * Vector3.back,    0.24f, 0.17f, 10, ColSedgeLight, ColPalmThatchDark);
            b.AddThatchRidgeSaddleCap(LW(-1.88f, 4.58f, 0f), LW(1.58f, 4.58f, 0f), 0.11f, 4, ColSedgeLight, ColBambooJade, ColRattanCord);

            // Carved wooden fascia signboard with 3D relief 'THỔ CẨM' lettering
            b.AddBox(LW(-0.15f, 2.92f, 2.18f), new Vector3(2.18f, 0.48f, 0.09f), ColDarkTimber, loomRot);
            b.AddBox(LW(-0.15f, 2.92f, 2.23f), new Vector3(1.96f, 0.34f, 0.04f), ColCreamMarking, loomRot);
            AppendSignboardReliefText(b, LW(-0.15f, 2.92f, 2.25f), loomRot, "THỔ CẨM", 1.62f, 0.22f, 0.032f, ColTayIndigo);
            AppendHangingBambooLantern(b, LW(1.25f, 2.86f, 1.85f), loomRot, 0.92f);

            // Articulated Hardwood Tày Frame Loom + Weaver Wooden Bench + Woven Rattan Yarn Spool Basket
            AppendTayWoodenBrocadeLoom(b, LW(-0.85f, 0.21f, -0.15f), loomRot, compactScale: 1.0f);
            b.AddBox(LW(-0.85f, 0.58f, 1.08f), new Vector3(0.92f, 0.065f, 0.32f), ColWarmTimber, loomRot);
            b.AddBox(LW(-1.22f, 0.38f, 1.08f), new Vector3(0.065f, 0.36f, 0.26f), ColDarkTimber, loomRot);
            b.AddBox(LW(-0.48f, 0.38f, 1.08f), new Vector3(0.065f, 0.36f, 0.26f), ColDarkTimber, loomRot);

            // Bamboo Wall Rack on Rear Pavilion Bay (-Z) Hung with Looped Skeins of Indigo, Turmeric-Gold & Madder-Red Yarn
            b.AddCylinderY(LW(-2.45f, 2.24f, -1.82f), 4.60f, 0.034f, 0.034f, 5, ColBambooJade, loomRot * Quaternion.Euler(0f, 0f, -90f));
            b.AddCylinderY(LW(-2.45f, 1.56f, -1.82f), 4.60f, 0.030f, 0.030f, 5, ColBambooWall, loomRot * Quaternion.Euler(0f, 0f, -90f));
            Color32[] skeinPalette = { ColTayIndigo, ColTurmericGold, ColDaoCrimson, ColMadderRose, ColCreamMarking, ColTayIndigo, ColTurmericGold, ColDaoCrimson };
            for (int sk = 0; sk < skeinPalette.Length; sk++)
            {
                float sx = Mathf.Lerp(-2.10f, 1.85f, sk / (float)(skeinPalette.Length - 1));
                float railY = (sk % 2 == 0) ? 2.24f : 1.56f;
                Color32 yCol = skeinPalette[sk];
                Vector3 hookPt = LW(sx, railY, -1.82f);
                b.AddCylinderY(hookPt - Vector3.up * 0.44f, 0.44f, 0.056f, 0.048f, 5, yCol, loomRot);
                AddLowPolyCollarRing(b, hookPt - Vector3.up * 0.24f, 0.056f, 0.014f, 5, (sk % 2 == 0) ? ColCreamMarking : ColTurmericGold, loomRot);
            }

            // Woven Rattan Cloth-Bolt Basket Holding Rolled Bolts of Finished Thổ Cẩm Brocade Cloth
            Vector3 boltBasket = LW(0.58f, 0.19f, -0.48f);
            b.AddCylinderY(boltBasket, 0.46f, 0.26f, 0.34f, 6, ColSedgeLight, loomRot);
            AddLowPolyCollarRing(b, boltBasket + Vector3.up * 0.04f, 0.265f, 0.018f, 6, ColRattanCord, loomRot);
            AddLowPolyCollarRing(b, boltBasket + Vector3.up * 0.24f, 0.305f, 0.016f, 6, ColBambooWall, loomRot);
            AddLowPolyCollarRing(b, boltBasket + Vector3.up * 0.46f, 0.345f, 0.022f, 6, ColRattanCord, loomRot);
            (float bx, float bz, float tiltX, float tiltZ, Color32 clothCol, Color32 stripeCol)[] bolts =
            {
                (-0.11f, -0.08f, -10f,  12f, ColTayIndigo,    ColDaoCrimson),
                ( 0.12f, -0.07f,  -8f, -14f, ColDaoCrimson,   ColTurmericGold),
                (-0.08f,  0.11f,  14f,   9f, ColTurmericGold, ColTayIndigo),
                ( 0.11f,  0.10f,  12f, -11f, ColMadderRose,   ColCreamMarking),
                ( 0.00f,  0.00f,   4f,  -4f, ColBoatTeal,     ColTurmericGold)
            };
            foreach (var blt in bolts)
            {
                Quaternion bRot = loomRot * Quaternion.Euler(blt.tiltX, 0f, blt.tiltZ);
                Vector3 bOrigin = boltBasket + loomRot * new Vector3(blt.bx, 0.16f, blt.bz);
                b.AddCylinderY(bOrigin, 0.62f, 0.068f, 0.068f, 5, blt.clothCol, bRot);
                AddLowPolyCollarRing(b, bOrigin + bRot * new Vector3(0f, 0.38f, 0f), 0.070f, 0.012f, 5, blt.stripeCol, bRot);
                AddLowPolyCollarRing(b, bOrigin + bRot * new Vector3(0f, 0.50f, 0f), 0.070f, 0.010f, 5, ColCreamMarking, bRot);
                b.AddCylinderY(bOrigin + bRot * new Vector3(0f, 0.615f, 0f), 0.015f, 0.044f, 0.044f, 5, ColCreamMarking, bRot);
            }
            // Partially unrolled indigo-and-crimson brocade tail draping gracefully over front rim of basket
            b.AddBox(boltBasket + loomRot * new Vector3(0.0f, 0.34f, 0.34f), new Vector3(0.28f, 0.30f, 0.028f), ColTayIndigo, loomRot * Quaternion.Euler(14f, 0f, 0f));
            b.AddBox(boltBasket + loomRot * new Vector3(0.0f, 0.22f, 0.38f), new Vector3(0.28f, 0.06f, 0.032f), ColDaoCrimson, loomRot * Quaternion.Euler(14f, 0f, 0f));

            // Woven rattan yarn spool basket filled with indigo, crimson, turmeric & ivory cotton spools
            Vector3 yarnPos = LW(0.08f, 0.21f, 0.98f);
            AddLowPolyBambooTray(b, yarnPos, 0.28f, 0.16f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, loomRot);
            Color32[] yarnCols = { ColDaoCrimson, ColTurmericGold, ColTayIndigo, ColCreamMarking, ColMadderRose };
            for (int ys = 0; ys < 5; ys++)
            {
                float ya = ys * 1.25f;
                b.AddCylinderY(yarnPos + loomRot * new Vector3(Mathf.Cos(ya) * 0.09f, 0.08f, Mathf.Sin(ya) * 0.09f), 0.16f, 0.042f, 0.042f, 5, yarnCols[ys], loomRot * Quaternion.Euler(24f, ys * 40f, 18f));
            }

            // Pair of Glazed Ceramic Chàm Indigo Dye Vats (2 chĩnh nhuộm chàm) with Deep Indigo Dye Bath & Wooden Stirring Sticks
            (float vx, float vz, float stickTilt)[] vats =
            {
                (-2.15f, 1.16f, -15f),
                (-1.58f, 1.66f,  14f)
            };
            foreach (var (vx, vz, stickTilt) in vats)
            {
                Vector3 vPos = LW(vx, 0.18f, vz);
                b.AddLatheY(vPos, IndigoVatProfile, 7, ColTayIndigo, ColEarthenJar, loomRot);
                AddLowPolyCollarRing(b, vPos + Vector3.up * 0.79f, 0.28f, 0.026f, 7, ColEarthenJar, loomRot);
                b.AddCylinderY(vPos + Vector3.up * 0.68f, 0.03f, 0.26f, 0.26f, 7, ColIndigoBath, loomRot);
                b.AddCylinderY(vPos + loomRot * new Vector3(0.05f, 0.34f, 0f), 0.88f, 0.020f, 0.017f, 4, ColWarmTimber, loomRot * Quaternion.Euler(8f, 0f, stickTilt));
            }

            // 3 Tall Stepped Bamboo Brocade Drying Racks draped with 6 multi-band geometric Tày & Red Dao textiles
            Color32[] brocades = { ColTayIndigo, ColDaoCrimson, ColTurmericGold, ColMadderRose, ColBushingGreen, ColBoatTeal };
            for (int rk = 0; rk < 3; rk++)
            {
                float rx = 1.45f + rk * 0.78f;
                float rz = 0.85f - rk * 0.95f;
                float rh = 2.08f + rk * 0.38f;
                b.AddCylinderY(LW(rx, -1.2f, rz - 1.02f), rh + 1.38f, 0.050f, 0.042f, 5, ColBambooJade, loomRot, capTop: false);
                b.AddCylinderY(LW(rx, -1.2f, rz + 1.02f), rh + 1.38f, 0.050f, 0.042f, 5, ColBambooJade, loomRot, capTop: false);
                b.AddCylinderY(LW(rx, rh, rz - 1.18f), 2.36f, 0.038f, 0.038f, 5, ColBambooWall, loomRot * Quaternion.Euler(90f, 0f, 0f));

                for (int slot = 0; slot < 2; slot++)
                {
                    float dz = (slot == 0) ? -0.48f : 0.48f;
                    int cIdx = rk * 2 + slot;
                    Color32 mainCloth = brocades[cIdx];
                    Color32 bandAccent = brocades[(cIdx + 2) % 6];
                    float dropH = rh - 0.52f;
                    Vector3 bannerCenter = LW(rx, rh - dropH * 0.5f - 0.04f, rz + dz);
                    b.AddBox(bannerCenter, new Vector3(0.045f, dropH, 0.74f), mainCloth, loomRot);
                    b.AddBox(bannerCenter + Vector3.up * (dropH * 0.26f), new Vector3(0.055f, 0.09f, 0.74f), bandAccent, loomRot);
                    b.AddBox(bannerCenter - Vector3.up * (dropH * 0.24f), new Vector3(0.055f, 0.09f, 0.74f), ColTurmericGold, loomRot);
                    foreach (float faceSign in new[] { -1f, 1f })
                    {
                        Quaternion starFace = loomRot * Quaternion.Euler(0f, faceSign > 0f ? 90f : -90f, 0f);
                        Vector3 faceOff = loomRot * new Vector3(faceSign * 0.028f, 0f, 0f);
                        AddLeanTayStarMedallion(b, bannerCenter + faceOff, starFace, 0.145f, 0.012f, bandAccent, ColTurmericGold);
                        AddLeanTayStarMedallion(b, bannerCenter + Vector3.up * (dropH * 0.26f) + faceOff, starFace, 0.072f, 0.012f, ColCreamMarking, ColTurmericGold);
                        AddLeanTayStarMedallion(b, bannerCenter - Vector3.up * (dropH * 0.24f) + faceOff, starFace, 0.072f, 0.012f, ColDaoCrimson, ColCreamMarking);
                    }
                    b.AddBox(LW(rx, rh - dropH - 0.09f, rz + dz), new Vector3(0.048f, 0.10f, 0.74f), ColCreamMarking, loomRot);
                }
            }
        }

        private static void AppendDaoCeremonialBellDrumCourtyard(GhibliMeshBuilder b, Vector3 daoOrigin, Quaternion daoRot)
        {
            Vector3 DW(float x, float y, float z) => daoOrigin + daoRot * new Vector3(x, y, z);

            // Circular dressed-limestone festival courtyard platform (-3.4m skirt to +0.22m) + stone curb ring & crimson sun medallion
            b.AddCylinderY(DW(0f, -3.4f, 0f), 3.62f, 3.25f, 3.05f, 10, ColBuffLimestone, daoRot);
            AddLowPolyCollarRing(b, DW(0f, 0.23f, 0f), 2.98f, 0.065f, 10, ColRiprapLight, daoRot);
            b.AddCylinderY(DW(0f, 0.22f, 0f), 0.02f, 1.28f, 1.28f, 10, ColDaoCrimson, daoRot);
            b.AddBox(DW(0f, 0.09f, 2.95f), new Vector3(1.55f, 0.16f, 0.62f), ColBuffLimestone, daoRot);

            // 1. Carved Dragon/Cloud Timber Drum Stand (giá trống chạm khắc) + Barrel-Staved Crimson Cowhide Drum & Mallets
            foreach (float dz in new[] { -0.76f, 0.76f })
            {
                b.AddBox(DW(-1.15f, 0.28f, dz), new Vector3(0.92f, 0.11f, 0.14f), ColDarkTimber, daoRot);
                b.AddCylinderY(DW(-1.15f, 0.28f, dz), 2.04f, 0.068f, 0.056f, 6, ColDaoCrimson, daoRot, capTop: false);
            }
            b.AddBox(DW(-1.15f, 0.56f, 0f), new Vector3(0.09f, 0.09f, 1.56f), ColWarmTimber, daoRot);
            b.AddBox(DW(-1.15f, 2.28f, 0f), new Vector3(0.18f, 0.20f, 2.08f), ColDaoCrimson, daoRot);
            // Upturned golden dragon-cloud finials on drum crossbeam
            foreach (float signZ in new[] { -1f, 1f })
            {
                b.AddTubeAlongPolyline(
                    new[]
                    {
                        DW(-1.15f, 2.28f, signZ * 0.98f),
                        DW(-1.15f, 2.38f, signZ * 1.18f),
                        DW(-1.15f, 2.58f, signZ * 1.28f)
                    },
                    0.052f, 0.022f, 4, ColTurmericGold, ColTurmericGold);
            }
            // Barrel-staved crimson drum + golden waist band + cowhide drumheads with Sun-Star Motif & Brass Rim Tacks
            Vector2[] drumBarrel =
            {
                new Vector2(0.42f, -0.48f),
                new Vector2(0.51f, -0.24f),
                new Vector2(0.55f,  0.00f),
                new Vector2(0.51f,  0.24f),
                new Vector2(0.42f,  0.48f)
            };
            b.AddLatheY(DW(-1.15f, 1.42f, 0f), drumBarrel, 9, ColTerracottaDark, ColDaoCrimson, daoRot * Quaternion.Euler(0f, 0f, -90f));
            AddLowPolyCollarRing(b, DW(-1.15f, 1.42f, 0f), 0.55f, 0.018f, 9, ColTurmericGold, daoRot * Quaternion.Euler(0f, 0f, -90f));
            foreach (float sideX in new[] { -1.64f, -0.66f })
            {
                bool posXHead = sideX > -1.15f;
                float outSign = posXHead ? 1f : -1f;
                Quaternion headAxisRot = daoRot * Quaternion.Euler(0f, 0f, posXHead ? -90f : 90f);
                b.AddCylinderY(DW(sideX, 1.42f, 0f), 0.026f, 0.415f, 0.415f, 10, ColDryCornHusk, headAxisRot);
                AddLowPolyCollarRing(b, DW(sideX + outSign * 0.024f, 1.42f, 0f), 0.255f, 0.012f, 9, ColDaoCrimson, daoRot * Quaternion.Euler(0f, 0f, 90f));
                b.AddCylinderY(DW(sideX + outSign * 0.025f, 1.42f, 0f), 0.016f, 0.115f, 0.115f, 8, ColDaoCrimson, headAxisRot);
                b.AddCylinderY(DW(sideX + outSign * 0.036f, 1.42f, 0f), 0.012f, 0.068f, 0.068f, 6, ColTurmericGold, headAxisRot);

                for (int ray = 0; ray < 8; ray++)
                {
                    float rAng = ray * Mathf.PI * 2f / 8f;
                    float ry = Mathf.Cos(rAng);
                    float rz = Mathf.Sin(rAng);
                    Vector3 rayBase = DW(sideX + outSign * 0.028f, 1.42f + ry * 0.11f, rz * 0.11f);
                    Vector3 rayTip  = DW(sideX + outSign * 0.028f, 1.42f + ry * 0.245f, rz * 0.245f);
                    Vector3 d = rayTip - rayBase;
                    if (d.magnitude > 0.005f)
                    {
                        b.AddCylinderY(rayBase, d.magnitude, 0.022f, 0.004f, 3, ColTurmericGold, Quaternion.FromToRotation(Vector3.up, d.normalized), capTop: false);
                    }
                }

                for (int tk = 0; tk < 16; tk++)
                {
                    float tAng = tk * Mathf.PI * 2f / 16f;
                    Vector3 tackPos = DW(sideX + outSign * 0.022f, 1.42f + Mathf.Cos(tAng) * 0.392f, Mathf.Sin(tAng) * 0.392f);
                    AddLowPolyOctahedron(b, tackPos, new Vector3(0.015f, 0.015f, 0.015f), ColCastBronze, ColBrassTack);
                }
            }
            b.AddCylinderY(DW(-1.15f, 1.88f, -0.32f), 0.40f, 0.016f, 0.016f, 3, ColDaoCrimson, daoRot, capTop: false);
            b.AddCylinderY(DW(-1.15f, 1.88f,  0.32f), 0.40f, 0.016f, 0.016f, 3, ColDaoCrimson, daoRot, capTop: false);
            b.AddCylinderY(DW(-1.05f, 1.02f,  0.82f), 0.44f, 0.016f, 0.016f, 4, ColWarmTimber, daoRot * Quaternion.Euler(28f, 0f, 0f), capTop: false);
            AddLowPolyOctahedron(b, DW(-1.05f, 1.42f, 1.03f), new Vector3(0.038f, 0.038f, 0.038f), ColTerracottaDark, ColDaoCrimson);

            // 2. Carved Timber Bell Rack + 3 Graduated Lathe-Sculpted Cast-Bronze Bells (chuông đồng) + Twin Brass Cymbals
            foreach (float bz in new[] { -1.02f, 1.02f })
            {
                b.AddBox(DW(1.15f, 0.27f, bz), new Vector3(0.84f, 0.10f, 0.13f), ColDarkTimber, daoRot);
                b.AddCylinderY(DW(1.15f, 0.27f, bz), 1.98f, 0.062f, 0.052f, 5, ColDarkTimber, daoRot, capTop: false);
            }
            b.AddBox(DW(1.15f, 2.22f, 0f), new Vector3(0.16f, 0.18f, 2.42f), ColDaoCrimson, daoRot);
            float[] bellZs = { -0.58f, 0.0f, 0.54f };
            float[] bellScales = { 1.06f, 0.90f, 0.76f };
            for (int bl = 0; bl < 3; bl++)
            {
                float sc = bellScales[bl];
                Vector2[] scaledBell = new Vector2[CastBronzeBellProfile.Length];
                for (int k = 0; k < CastBronzeBellProfile.Length; k++)
                {
                    scaledBell[k] = CastBronzeBellProfile[k] * sc;
                }
                Vector3 bellPos = DW(1.15f, 2.18f - 0.74f * sc, bellZs[bl]);
                b.AddCylinderY(DW(1.15f, 2.20f - 0.24f * sc, bellZs[bl]), 0.24f * sc, 0.012f, 0.012f, 3, ColDaoCrimson, daoRot, capTop: false);
                b.AddLatheY(bellPos, scaledBell, 7, GhibliMeshBuilder.ScaleRgb(ColCastBronze, 0.88f), ColTurmericGold, daoRot);
                AddLowPolyCollarRing(b, bellPos + Vector3.up * (0.52f * sc), 0.05f * sc, 0.014f * sc, 5, ColCastBronze, daoRot * Quaternion.Euler(90f, 0f, 0f));
                b.AddCylinderY(bellPos - Vector3.up * 0.14f, 0.16f, 0.012f, 0.032f, 4, ColDaoCrimson, daoRot, capTop: false);
            }
            // Hanging ceremonial brass cymbals (chập chỏa)
            b.AddCylinderY(DW(1.18f, 1.56f, 0.88f), 0.04f, 0.18f, 0.04f, 7, ColTurmericGold, daoRot * Quaternion.Euler(0f, 0f, -84f));
            b.AddCylinderY(DW(1.12f, 1.52f, 0.92f), 0.04f, 0.18f, 0.04f, 7, ColTurmericGold, daoRot * Quaternion.Euler(0f, 0f,  84f));

            // 3. Red-Brocade Draped Ritual Altar Table + Censer + Cấp Sắc Bronze Hand-Bell + Yin-Yang Divination Blocks + Gate-Arch Banner
            b.AddBox(DW(0f, 0.62f, -0.78f), new Vector3(1.18f, 0.78f, 0.58f), ColDarkTimber, daoRot);
            b.AddBox(DW(0f, 0.78f, -0.78f), new Vector3(1.24f, 0.52f, 0.64f), ColDaoCrimson, daoRot);
            b.AddBox(DW(0f, 0.56f, -0.45f), new Vector3(0.88f, 0.08f, 0.04f), ColTurmericGold, daoRot);
            AddLeanTayStarMedallion(b, DW(0f, 0.76f, -0.45f), daoRot, 0.11f, 0.015f, ColTurmericGold, ColCreamMarking);
            // Brass incense censer + 3 glowing incense sticks
            b.AddCylinderY(DW(0f, 1.04f, -0.78f), 0.16f, 0.09f, 0.11f, 6, ColCastBronze, daoRot);
            for (int st = -1; st <= 1; st++)
            {
                b.AddCylinderY(DW(st * 0.02f, 1.18f, -0.78f), 0.20f, 0.005f, 0.005f, 3, ColDaoCrimson, daoRot * Quaternion.Euler(0f, 0f, st * 7f), capTop: false);
                AddLowPolyOctahedron(b, DW(st * 0.045f, 1.38f, -0.78f), new Vector3(0.011f, 0.011f, 0.011f), ColHearthCoalCore, ColHearthGoldCoal);
            }
            // Handheld Red Dao Cấp Sắc ritual bronze bell (chuông lắc Cấp Sắc)
            Vector2[] capSacBellProf =
            {
                new Vector2(0.078f, 0.00f),
                new Vector2(0.062f, 0.045f),
                new Vector2(0.048f, 0.125f),
                new Vector2(0.032f, 0.165f),
                new Vector2(0.008f, 0.175f)
            };
            b.AddLatheY(DW(-0.34f, 1.04f, -0.74f), capSacBellProf, 7, ColCastBronze, ColBrassTack, daoRot);
            b.AddCylinderY(DW(-0.34f, 1.21f, -0.74f), 0.11f, 0.014f, 0.018f, 5, ColWarmTimber, daoRot);
            AddLowPolyCollarRing(b, DW(-0.34f, 1.33f, -0.74f), 0.026f, 0.008f, 5, ColBrassTack, daoRot * Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(DW(-0.28f, 1.05f, -0.72f), 0.09f, 0.008f, 0.020f, 4, ColDaoCrimson, daoRot * Quaternion.Euler(0f, 0f, -68f), capTop: false);

            // Pair of crescent Yin-Yang wooden divination blocks (quẻ âm dương / xin keo) on right of altar
            b.AddTorusRing(DW(0.28f, 1.055f, -0.72f), 0.068f, 0.022f, 6, 4, ColDaoCrimson, daoRot * Quaternion.Euler(0f, 18f, 0f), Mathf.PI * 0.85f);
            b.AddTorusRing(DW(0.41f, 1.060f, -0.76f), 0.068f, 0.022f, 6, 4, ColBambooWall, daoRot * Quaternion.Euler(180f, -24f, 14f), Mathf.PI * 0.85f);

            // Carved crimson-and-gold ceremonial finials on Drum Stand & Bell Rack crossbeams
            AppendCrimsonGoldFlameFinial(b, DW(-1.15f, 2.38f, -0.76f), daoRot * Quaternion.Euler(0f, 90f, 0f), scale: 0.72f);
            AppendCrimsonGoldFlameFinial(b, DW(-1.15f, 2.38f,  0.76f), daoRot * Quaternion.Euler(0f, 90f, 0f), scale: 0.72f);
            AppendCrimsonGoldFlameFinial(b, DW( 1.15f, 2.31f, -1.02f), daoRot * Quaternion.Euler(0f, 90f, 0f), scale: 0.72f);
            AppendCrimsonGoldFlameFinial(b, DW( 1.15f, 2.31f,  1.02f), daoRot * Quaternion.Euler(0f, 90f, 0f), scale: 0.72f);

            // Twin Stepped Stone Incense Pedestals flanking the ceremonial courtyard threshold
            AppendStoneIncensePedestal(b, DW(-1.42f, 0.22f, 2.32f), daoRot, scale: 0.94f);
            AppendStoneIncensePedestal(b, DW( 1.42f, 0.22f, 2.32f), daoRot, scale: 0.94f);

            // Ceremonial Gate-Arch + Carved Crimson-and-Gold Apex/Post Finial Motifs + Hanging Red Dao Ritual Scroll Banners
            foreach (float ax in new[] { -1.25f, 1.25f })
            {
                b.AddCylinderY(DW(ax, 0.22f, -1.95f), 3.45f, 0.075f, 0.062f, 5, ColBambooJade, daoRot);
                AppendCrimsonGoldFlameFinial(b, DW(ax, 3.67f, -1.95f), daoRot, scale: 0.78f);
            }
            b.AddCylinderY(DW(-1.45f, 3.55f, -1.95f), 2.90f, 0.055f, 0.055f, 5, ColBambooWall, daoRot * Quaternion.Euler(0f, 0f, -90f));
            AppendCrimsonGoldFlameFinial(b, DW(0f, 3.60f, -1.95f), daoRot, scale: 1.05f);
            b.AddBox(DW(0f, 3.12f, -1.95f), new Vector3(2.42f, 0.68f, 0.07f), ColDaoCrimson, daoRot);
            b.AddBox(DW(0f, 3.12f, -1.95f), new Vector3(2.18f, 0.44f, 0.09f), ColTayIndigo, daoRot);
            for (int gm = -2; gm <= 2; gm++)
            {
                b.AddBox(DW(gm * 0.42f, 3.12f, -1.95f), new Vector3(0.20f, 0.20f, 0.11f), ColTurmericGold, daoRot * Quaternion.Euler(0f, 0f, 45f));
            }
            AppendCeremonialRitualScrollBanner(b, DW(-0.84f, 2.78f, -1.92f), daoRot, 0.42f, 1.38f, crimsonOuter: true);
            AppendCeremonialRitualScrollBanner(b, DW( 0.84f, 2.78f, -1.92f), daoRot, 0.42f, 1.38f, crimsonOuter: true);
            AppendCeremonialRitualScrollBanner(b, DW( 0.00f, 2.78f, -1.93f), daoRot, 0.48f, 1.12f, crimsonOuter: false);

            AppendHangingBambooLantern(b, DW(-1.32f, 3.48f, -1.90f), daoRot, 1.02f);
            AppendHangingBambooLantern(b, DW( 1.32f, 3.48f, -1.90f), daoRot, 1.02f);
        }

        private static void AppendShanTuyetTeaAndBeehivePavilion(GhibliMeshBuilder b, Vector3 teaOrigin, Quaternion teaRot)
        {
            Vector3 TW(float x, float y, float z) => teaOrigin + teaRot * new Vector3(x, y, z);
            const float padY = 0.48f; // Elevated dry-stone highland tea terrace plinth (+0.48m above lawn so zero grass pokes through!)

            // 1. Battered Dry-Stone Highland Retaining Terrace (9.6m x 7.4m, -3.6m skirt to +0.48m) + Flagstone Entry Steps
            b.AddFrustumBox(TW(0f, -3.6f, 0f), new Vector2(10.6f, 8.4f), new Vector2(9.4f, 7.2f), 3.6f + padY, ColRiprapStone, ColBuffLimestone, teaRot);
            b.AddBox(TW(-0.35f, padY + 0.02f, 0f), new Vector3(5.6f, 0.05f, 5.4f), ColRiprapLight, teaRot);
            for (int st = 0; st < 3; st++)
            {
                b.AddBox(TW(0f, padY - 0.12f - st * 0.14f, 3.68f + st * 0.36f), new Vector3(2.15f - st * 0.12f, 0.14f, 0.42f), ColBuffLimestone, teaRot);
            }

            // 2. Open Timber & Palm-Thatch Sao Chè Tea Roaster Pavilion + 'CHÈ SHAN TUYẾT' Signboard
            foreach (float px in new[] { -2.45f, 1.85f })
            {
                foreach (float pz in new[] { -1.95f, 1.95f })
                {
                    b.AddCylinderY(TW(px, padY, pz), 2.68f, 0.11f, 0.095f, 6, ColDarkTimber, teaRot, capTop: false);
                    b.AddCylinderY(TW(px, padY, pz), 0.14f, 0.19f, 0.16f, 6, ColBuffLimestone, teaRot);
                }
            }
            AddLeanHippedRoof(b, TW(-0.30f, padY + 2.65f, 0f), 5.4f, 1.42f, 4.9f, 0.54f, ColPalmThatch, ColDarkTimber, teaRot, includeRafterTails: true);
            b.AddPalmThatchEaveFringe(TW(-2.96f, padY + 2.68f,  2.42f), TW( 2.36f, padY + 2.68f,  2.42f), teaRot * Vector3.forward, 0.24f, 0.16f, 10, ColSedgeLight, ColPalmThatchDark);
            b.AddPalmThatchEaveFringe(TW( 2.36f, padY + 2.68f, -2.42f), TW(-2.96f, padY + 2.68f, -2.42f), teaRot * Vector3.back,    0.24f, 0.16f, 10, ColSedgeLight, ColPalmThatchDark);
            b.AddThatchRidgeSaddleCap(TW(-1.68f, padY + 4.24f, 0f), TW(1.08f, padY + 4.24f, 0f), 0.11f, 4, ColSedgeLight, ColBambooJade, ColRattanCord);
            b.AddBox(TW(-0.30f, padY + 2.62f, 2.28f), new Vector3(2.65f, 0.52f, 0.09f), ColDarkTimber, teaRot);
            b.AddBox(TW(-0.30f, padY + 2.62f, 2.33f), new Vector3(2.42f, 0.36f, 0.04f), ColCreamMarking, teaRot);
            AppendSignboardReliefText(b, TW(-0.30f, padY + 2.61f, 2.35f), teaRot, "CHÈ SHAN TUYẾT", 2.18f, 0.21f, 0.032f, ColTayIndigo);
            AppendHangingBambooLantern(b, TW(-1.82f, padY + 2.58f, 1.85f), teaRot, 0.92f);

            // 3. Masonry Wood-Fired Stove + Tilted 0.86m Concave Cast-Iron Tea-Roasting Wok + Glowing Embers
            Vector3 stoveBase = TW(-1.15f, padY, -0.55f);
            b.AddFrustumBox(stoveBase, new Vector2(1.42f, 1.22f), new Vector2(1.28f, 1.08f), 0.72f, ColRiprapDark, ColConcreteWeathered, teaRot);
            b.AddCylinderY(TW(-0.68f, padY + 0.68f, -1.02f), 1.92f, 0.14f, 0.11f, 6, ColSteelDark, teaRot);
            b.AddBox(TW(-1.15f, padY + 0.32f, 0.02f), new Vector3(0.46f, 0.36f, 0.18f), ColSluiceVoid, teaRot);
            b.AddCylinderY(TW(-1.15f, padY + 0.14f, 0.00f), 0.12f, 0.22f, 0.16f, 6, ColHearthCoalCore, teaRot);
            b.AddBox(TW(-1.15f, padY + 0.22f, 0.04f), new Vector3(0.14f, 0.10f, 0.12f), ColHearthGoldCoal, teaRot * Quaternion.Euler(15f, 30f, 10f));
            AppendSplitFirewoodCrib(b, TW(-2.12f, padY, -0.55f), teaRot * Quaternion.Euler(0f, 90f, 0f), rows: 3, colsPerRow: 3, logLenM: 0.66f);

            // Concave cast-iron roasting wok tilted 16° toward operator
            Quaternion wokRot = teaRot * Quaternion.Euler(16f, 0f, 0f);
            Vector3 wokOrigin = TW(-1.15f, padY + 0.72f, -0.52f);
            Vector2[] wokProfile =
            {
                new Vector2(0.02f, 0.00f),
                new Vector2(0.18f, 0.03f),
                new Vector2(0.32f, 0.11f),
                new Vector2(0.43f, 0.22f),
                new Vector2(0.45f, 0.24f),
                new Vector2(0.39f, 0.23f)
            };
            b.AddLatheY(wokOrigin, wokProfile, 8, ColSluiceVoid, ColCastIronWok, wokRot);
            AddLowPolyCollarRing(b, wokOrigin + wokRot * new Vector3(-0.44f, 0.22f, 0f), 0.06f, 0.014f, 6, ColCastIronWok, wokRot * Quaternion.Euler(90f, 0f, 0f));
            AddLowPolyCollarRing(b, wokOrigin + wokRot * new Vector3( 0.44f, 0.22f, 0f), 0.06f, 0.014f, 6, ColCastIronWok, wokRot * Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(wokOrigin + wokRot * new Vector3(0f, 0.05f, 0f), 0.06f, 0.28f, 0.22f, 6, ColRoastedTea, wokRot);
            b.AddOrganicFoliagePuff(wokOrigin + wokRot * new Vector3(0.06f, 0.10f, 0.04f), wokOrigin, new Vector3(0.16f, 0.06f, 0.14f), 3, 4, ColSilverTeaBud, 0.02f, 2.2f);
            b.AddBox(wokOrigin + wokRot * new Vector3(0.14f, 0.24f, 0.26f), new Vector3(0.07f, 0.025f, 0.58f), ColBambooWall, wokRot * Quaternion.Euler(-24f, 14f, 0f));

            // 4. 3-Tier Bamboo Withering Rack & Courtyard Mẹt Tre Winnowing Trays + Overflowing Gùi Harvest Baskets + Sedge Tea Table
            Vector3 trayRack = TW(1.15f, padY, 0.25f);
            foreach (float dx in new[] { -0.52f, 0.52f })
            {
                foreach (float dz in new[] { -0.48f, 0.48f })
                {
                    b.AddCylinderY(trayRack + teaRot * new Vector3(dx, 0f, dz), 1.32f, 0.034f, 0.030f, 5, ColBambooWall, teaRot);
                }
            }
            for (int tr = 0; tr < 3; tr++)
            {
                Vector3 tp = trayRack + Vector3.up * (0.34f + tr * 0.40f);
                AddLowPolyBambooTray(b, tp, 0.46f, 0.042f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, teaRot);
                Color32 leafCol = (tr == 0) ? ColRoastedTea : ColBushingGreen;
                b.AddCylinderY(tp + Vector3.up * 0.016f, 0.045f, 0.34f, 0.24f, 6, leafCol, teaRot);
                if (tr > 0)
                {
                    b.AddOrganicFoliagePuff(tp + Vector3.up * 0.06f, tp, new Vector3(0.22f, 0.05f, 0.20f), 3, 4, ColSilverTeaBud, 0.02f, tr + 5.5f);
                }
            }
            foreach (var (gx, gz, isRoasted) in new[] { (0.25f, 1.85f, false), (1.35f, 1.65f, true) })
            {
                Vector3 gTray = TW(gx, padY + 0.03f, gz);
                AddLowPolyBambooTray(b, gTray, 0.48f, 0.044f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, teaRot);
                b.AddCylinderY(gTray + Vector3.up * 0.018f, 0.048f, 0.36f, 0.26f, 6, isRoasted ? ColRoastedTea : ColBushingGreen, teaRot);
            }
            foreach (var (bx, bz, gyaw) in new[] { (-2.15f, 1.45f, 18f), (-1.58f, 1.92f, -34f), (-2.58f, 0.86f, 65f) })
            {
                Quaternion gRot = teaRot * Quaternion.Euler(0f, gyaw, 0f);
                Vector3 gBase = TW(bx, padY + 0.02f, bz);
                b.AddCylinderY(gBase, 0.58f, 0.16f, 0.27f, 6, ColBambooWall, gRot);
                AddLowPolyCollarRing(b, gBase + Vector3.up * 0.04f, 0.165f, 0.016f, 6, ColRattanCord, gRot);
                AddLowPolyCollarRing(b, gBase + Vector3.up * 0.32f, 0.220f, 0.014f, 6, ColSedgeDark, gRot);
                AddLowPolyCollarRing(b, gBase + Vector3.up * 0.58f, 0.272f, 0.020f, 6, ColRattanCord, gRot);
                for (int st = 0; st < 4; st++)
                {
                    float sa = st * Mathf.PI * 0.5f;
                    Vector3 p0 = gBase + gRot * new Vector3(Mathf.Cos(sa) * 0.16f, 0.04f, Mathf.Sin(sa) * 0.16f);
                    Vector3 p1 = gBase + gRot * new Vector3(Mathf.Cos(sa) * 0.27f, 0.57f, Mathf.Sin(sa) * 0.27f);
                    Vector3 d = p1 - p0;
                    if (d.magnitude > 0.01f)
                    {
                        b.AddCylinderY(p0, d.magnitude, 0.011f, 0.010f, 3, ColRattanCord, Quaternion.FromToRotation(Vector3.up, d.normalized), capTop: false);
                    }
                }
                foreach (float strapX in new[] { -0.09f, 0.09f })
                {
                    b.AddBox(gBase + gRot * new Vector3(strapX, 0.30f, -0.24f), new Vector3(0.028f, 0.36f, 0.032f), ColRattanCord, gRot * Quaternion.Euler(-12f, 0f, 0f));
                }
                b.AddOrganicFoliagePuff(gBase + Vector3.up * 0.58f, gBase, new Vector3(0.28f, 0.14f, 0.28f), 3, 4, ColMeadowCrown, 0.04f, bx * 1.3f);
                b.AddOrganicFoliagePuff(gBase + gRot * new Vector3(0.01f, 0.69f, 0.01f), gBase, new Vector3(0.18f, 0.09f, 0.18f), 3, 4, ColSilverTeaBud, 0.06f, bx + 4.7f);
            }

            // Handcrafted Low Slatted Golden-Bamboo Tea-Tasting Table with Celadon Teapot, 4 Cups, Bamboo Tea Caddy & Sedge Cushions
            Vector3 teaTablePos = TW(0.95f, padY + 0.03f, -1.42f);
            b.AddCheckeredSedgeMat(teaTablePos, 1.95f, 1.42f, 4, 3, ColSedgeLight, ColSedgeDark, ColDaoCrimson, teaRot);
            foreach ((float cx, float cz) in new[] { (-0.68f, -0.28f), (-0.68f, 0.28f), (0.68f, -0.28f), (0.68f, 0.28f) })
            {
                b.AddCylinderY(teaTablePos + teaRot * new Vector3(cx, 0.02f, cz), 0.065f, 0.22f, 0.20f, 5, ColSedgeLight, teaRot);
                AddLowPolyCollarRing(b, teaTablePos + teaRot * new Vector3(cx, 0.055f, cz), 0.205f, 0.015f, 5, ColDaoCrimson, teaRot);
            }
            foreach (float lx in new[] { -0.44f, 0.44f })
            {
                foreach (float lz in new[] { -0.26f, 0.26f })
                {
                    b.AddCylinderY(teaTablePos + teaRot * new Vector3(lx, 0.02f, lz), 0.27f, 0.034f, 0.032f, 5, ColBambooJade, teaRot, capTop: false);
                    AddLowPolyCollarRing(b, teaTablePos + teaRot * new Vector3(lx, 0.24f, lz), 0.038f, 0.010f, 5, ColRattanCord, teaRot);
                }
                b.AddCylinderY(teaTablePos + teaRot * new Vector3(lx, 0.12f, -0.26f), 0.52f, 0.018f, 0.018f, 4, ColBambooWall, teaRot * Quaternion.Euler(90f, 0f, 0f), capTop: false);
            }
            for (int sl = 0; sl < 5; sl++)
            {
                float sz = Mathf.Lerp(-0.27f, 0.27f, sl / 4f);
                b.AddCylinderY(teaTablePos + teaRot * new Vector3(-0.52f, 0.29f, sz), 1.04f, 0.028f, 0.028f, 4, (sl % 2 == 0) ? ColBambooWall : ColBambooJade, teaRot * Quaternion.Euler(0f, 0f, -90f));
            }
            AddLowPolyBambooTray(b, teaTablePos + teaRot * new Vector3(0.02f, 0.315f, 0f), 0.25f, 0.024f, 6, ColSedgeLight, ColBambooWall, ColRattanCord, teaRot);
            Vector2[] celadonPotProf =
            {
                new Vector2(0.01f, 0.00f),
                new Vector2(0.068f, 0.00f),
                new Vector2(0.102f, 0.072f),
                new Vector2(0.076f, 0.148f),
                new Vector2(0.050f, 0.168f),
                new Vector2(0.01f, 0.180f)
            };
            Vector3 cPotBase = teaTablePos + teaRot * new Vector3(-0.08f, 0.33f, -0.02f);
            b.AddLatheY(cPotBase, celadonPotProf, 6, GhibliMeshBuilder.ScaleRgb(ColCeladonCup, 0.88f), ColCeladonCup, teaRot);
            AddLowPolyOctahedron(b, cPotBase + Vector3.up * 0.192f, new Vector3(0.022f, 0.020f, 0.022f), ColCeladonCup, ColSilverTeaBud, teaRot);
            Vector3 spoutBase = cPotBase + teaRot * new Vector3(0.07f, 0.08f, 0f);
            Vector3 spoutTip = cPotBase + teaRot * new Vector3(0.15f, 0.15f, 0f);
            Vector3 spoutDelta = spoutTip - spoutBase;
            b.AddCylinderY(spoutBase, spoutDelta.magnitude, 0.018f, 0.010f, 4, ColCeladonCup, Quaternion.FromToRotation(Vector3.up, spoutDelta.normalized));
            b.AddTorusRing(cPotBase + teaRot * new Vector3(-0.085f, 0.095f, 0f), 0.048f, 0.011f, 6, 4, ColCeladonCup, teaRot * Quaternion.Euler(0f, 90f, 90f), Mathf.PI);
            // Carved bamboo-node tea caddy (ống tre đựng trà Shan Tuyết)
            Vector3 caddyBase = teaTablePos + teaRot * new Vector3(-0.34f, 0.315f, 0.08f);
            b.AddCylinderY(caddyBase, 0.16f, 0.048f, 0.046f, 6, ColBambooJade, teaRot);
            AddLowPolyCollarRing(b, caddyBase + Vector3.up * 0.08f, 0.049f, 0.008f, 6, ColBambooWall, teaRot);
            b.AddCylinderY(caddyBase + Vector3.up * 0.155f, 0.036f, 0.051f, 0.048f, 6, ColDarkTimber, teaRot);
            b.AddBox(caddyBase + teaRot * new Vector3(0f, 0.08f, 0.048f), new Vector3(0.045f, 0.055f, 0.010f), ColDaoCrimson, teaRot);
            foreach ((float cupX, float cupZ) in new[] { (0.12f, -0.09f), (0.12f, 0.09f), (0.24f, -0.05f), (0.24f, 0.07f) })
            {
                Vector3 cCup = teaTablePos + teaRot * new Vector3(cupX, 0.33f, cupZ);
                b.AddCylinderY(cCup, 0.048f, 0.026f, 0.035f, 5, ColCeladonCup, teaRot);
                b.AddCylinderY(cCup + Vector3.up * 0.041f, 0.008f, 0.029f, 0.029f, 5, ColJadeStream, teaRot);
            }

            // 5. Three Gnarled Spline-Curved 4.8–6.0m Ancient Shan Tuyết Tea Trees (#b7b2a4 Silver-Lichen Bark, Orchids & Ladder)
            void AppendGnarledShanTuyetTree(Vector3 rootLocal, float totalHeightM, float trunkBaseR, float yawDeg, float seed)
            {
                Quaternion tRot = teaRot * Quaternion.Euler(0f, yawDeg, 0f);
                Vector3 T(float x, float y, float z) => rootLocal + tRot * new Vector3(x, y, z);
                float forkY = totalHeightM * 0.34f;
                Color32 barkBase = GhibliMeshBuilder.Hex("#7a7568");

                Vector3[] trunkSpine =
                {
                    T( 0.00f, -0.65f,  0.00f),
                    T( 0.14f,  forkY * 0.35f, -0.09f),
                    T(-0.16f,  forkY * 0.72f,  0.12f),
                    T( 0.06f,  forkY,         -0.05f)
                };
                b.AddTubeAlongPolyline(trunkSpine, trunkBaseR * 1.24f, trunkBaseR * 0.72f, 6, barkBase, ColLichenSilver);

                for (int lp = 0; lp < 5; lp++)
                {
                    float lt = 0.18f + lp * 0.16f;
                    float la = lp * 2.15f + seed;
                    float rBark = Mathf.Lerp(trunkBaseR * 1.05f, trunkBaseR * 0.72f, lt);
                    Vector3 spinePt = Vector3.Lerp(trunkSpine[1], trunkSpine[3], lt);
                    Vector3 patchPos = spinePt + tRot * new Vector3(Mathf.Cos(la) * rBark * 0.88f, 0f, Mathf.Sin(la) * rBark * 0.88f);
                    Color32 patchCol = (lp % 3 == 0) ? ColMossStone : ColLichenSilver;
                    AddLowPolyOctahedron(b, patchPos, new Vector3(0.088f, 0.138f, 0.068f), ColSilverBark, patchCol, tRot * Quaternion.Euler(0f, la * Mathf.Rad2Deg, 0f));
                }

                Vector3 crownCentroid = T(0f, totalHeightM * 0.78f, 0f);
                const int boughCount = 4;
                for (int bi = 0; bi < boughCount; bi++)
                {
                    float az = bi * (Mathf.PI * 2f / boughCount) + 0.35f + (bi % 2) * 0.18f;
                    float reach = (1.18f + (bi % 2) * 0.36f) * (totalHeightM / 5.4f);
                    float boughTopY = totalHeightM * (0.72f + (bi % 3) * 0.06f);
                    Vector3 forkStart = T(0.04f, forkY * 0.94f, -0.03f);
                    Vector3 kneePt = T(Mathf.Cos(az) * reach * 0.52f, forkY + (boughTopY - forkY) * 0.44f, Mathf.Sin(az) * reach * 0.52f);
                    Vector3 elbowPt = T(Mathf.Cos(az + 0.18f) * reach * 0.82f, forkY + (boughTopY - forkY) * 0.78f, Mathf.Sin(az + 0.18f) * reach * 0.82f);
                    Vector3 tipPt = T(Mathf.Cos(az + 0.10f) * reach, boughTopY, Mathf.Sin(az + 0.10f) * reach);

                    b.AddTubeAlongPolyline(new[] { forkStart, kneePt, elbowPt, tipPt }, trunkBaseR * 0.54f, 0.072f, 5, ColLichenSilver, ColSilverBark);

                    // Secondary gnarled twig fork + #b7b2a4 lichen patch
                    Vector3 subTip = elbowPt + tRot * new Vector3(-Mathf.Sin(az) * 0.48f, 0.44f, Mathf.Cos(az) * 0.48f);
                    Vector3 twigD = subTip - kneePt;
                    if (twigD.magnitude > 0.01f)
                    {
                        b.AddCylinderY(kneePt, twigD.magnitude, trunkBaseR * 0.28f, 0.048f, 4, ColLichenSilver, Quaternion.FromToRotation(Vector3.up, twigD.normalized), capTop: false);
                    }
                    AddLowPolyOctahedron(b, kneePt + Vector3.up * 0.05f, new Vector3(0.095f, 0.065f, 0.095f), ColSilverBark, ColLichenSilver, tRot);

                    // Branch-fork epiphytic emerald moss cushion & blooming forest orchids
                    Vector3 orchidBase = kneePt + Vector3.up * 0.09f;
                    AddLowPolyOctahedron(b, orchidBase, new Vector3(0.18f, 0.085f, 0.16f), ColNetOlive, ColMossStone, tRot);
                    for (int lf = 0; lf < 3; lf++)
                    {
                        float lAng = az + (lf - 1) * 0.75f;
                        Quaternion leafRot = tRot * Quaternion.Euler(46f, lAng * Mathf.Rad2Deg, 0f);
                        b.AddBox(orchidBase + leafRot * new Vector3(0f, 0.03f, 0.11f), new Vector3(0.042f, 0.014f, 0.22f), ColMeadowCrown, leafRot);
                    }
                    for (int bl = 0; bl < 3; bl++)
                    {
                        float bAng = az + (bl - 1) * 0.62f;
                        Vector3 bloomPos = orchidBase + tRot * new Vector3(Mathf.Cos(bAng) * 0.13f, 0.11f + (bl % 2) * 0.04f, Mathf.Sin(bAng) * 0.13f);
                        AddLowPolyOctahedron(b, bloomPos, new Vector3(0.050f, 0.038f, 0.050f), ColMadderRose, ColOrchidBlush, tRot);
                    }

                    // Normal-transferred Kazuo Oga emerald tea-leaf crown puffs + silvery-white búp chè tuyết young shoot clusters
                    Color32 boughPigment = (bi % 2 == 0) ? ColBushingGreen : ColMeadowCrown;
                    b.AddOrganicFoliagePuff(tipPt, crownCentroid, new Vector3(0.96f, 0.56f, 0.92f), 3, 5, boughPigment, 0.16f + bi * 0.07f, seed + bi * 1.9f);
                    b.AddOrganicFoliagePuff(tipPt + Vector3.up * 0.42f, crownCentroid, new Vector3(0.56f, 0.24f, 0.54f), 3, 4, ColSilverTeaBud, 0.24f + bi * 0.07f, seed + bi * 3.1f);
                }

                Vector3 apexCenter = T(0f, totalHeightM - 0.52f, 0f);
                b.AddOrganicFoliagePuff(apexCenter, crownCentroid, new Vector3(1.22f, 0.66f, 1.15f), 4, 6, ColBushingGreen, 0.28f, seed + 9.4f);
                b.AddOrganicFoliagePuff(apexCenter + Vector3.up * 0.48f, crownCentroid, new Vector3(0.72f, 0.28f, 0.68f), 3, 5, ColSilverTeaBud, 0.34f, seed + 11.2f);
            }

            AppendGnarledShanTuyetTree(TW(-3.65f, padY, -0.65f), totalHeightM: 5.95f, trunkBaseR: 0.38f, yawDeg:  16f, seed: 3.1f);
            AppendGnarledShanTuyetTree(TW(-3.35f, padY,  2.15f), totalHeightM: 5.35f, trunkBaseR: 0.32f, yawDeg: 118f, seed: 7.4f);
            AppendGnarledShanTuyetTree(TW( 0.85f, padY, -2.75f), totalHeightM: 4.90f, trunkBaseR: 0.29f, yawDeg: -64f, seed: 12.8f);

            // 9-rung lashed bamboo harvesting ladder leaning into primary fork of 5.95m hero Shan Tuyết trunk
            Quaternion ladderRot = teaRot * Quaternion.Euler(-21f, 26f, 0f);
            Vector3 ladderFoot = TW(-2.92f, padY, 0.38f);
            foreach (float lx in new[] { -0.21f, 0.21f })
            {
                b.AddCylinderY(ladderFoot + ladderRot * new Vector3(lx, -0.15f, 0f), 3.35f, 0.036f, 0.030f, 4, ColBambooJade, ladderRot, capTop: false);
            }
            for (int rg = 0; rg < 9; rg++)
            {
                b.AddCylinderY(ladderFoot + ladderRot * new Vector3(-0.23f, 0.28f + rg * 0.33f, 0f), 0.46f, 0.020f, 0.020f, 4, ColBambooWall, ladderRot * Quaternion.Euler(0f, 0f, -90f), capTop: false);
            }

            // 6. Traditional Tày Hollowed-Log Beehives (tổ ong / đõ ong) with Hexagonal Beeswax Honeycomb Relief Inside + Wild Crescent Comb
            void AppendHexHoneycombCluster(Vector3 combCenter, Quaternion faceRot, int rings, float cellRadius, float cellDepth)
            {
                Vector3 uAxis = faceRot * Vector3.right;
                Vector3 vAxis = faceRot * Vector3.up;
                Quaternion hexPrismRot = faceRot * Quaternion.Euler(90f, 0f, 0f);
                float dx = cellRadius * 1.82f;
                float dy = cellRadius * 1.58f;

                for (int row = -rings; row <= rings; row++)
                {
                    int colSpan = rings - Mathf.Abs(row) / 2;
                    for (int col = -colSpan; col <= colSpan; col++)
                    {
                        float ox = (col + ((row & 1) != 0 ? 0.5f : 0f)) * dx;
                        float oy = row * dy;
                        Vector3 cellPos = combCenter + uAxis * ox + vAxis * oy;
                        Color32 cellCol = (((row + col) & 1) == 0) ? ColBeeswaxGold : ColHoneyAmberDeep;
                        b.AddCylinderY(cellPos, cellDepth, cellRadius, cellRadius * 0.94f, 6, cellCol, hexPrismRot);
                    }
                }
            }

            foreach (float hz in new[] { -0.95f, 0.35f })
            {
                Vector3 hiveCenter = TW(3.35f, padY, hz);
                foreach (float sx in new[] { -0.36f, 0.36f })
                {
                    foreach (float sz in new[] { -0.16f, 0.16f })
                    {
                        b.AddCylinderY(hiveCenter + teaRot * new Vector3(sx, -2.2f, sz), 2.95f, 0.048f, 0.042f, 4, ColDarkTimber, teaRot, capTop: false);
                    }
                    b.AddBox(hiveCenter + teaRot * new Vector3(sx, 0.58f, 0f), new Vector3(0.07f, 0.08f, 0.42f), ColWarmTimber, teaRot);
                }
                b.AddCylinderY(hiveCenter + teaRot * new Vector3(-0.54f, 0.78f, 0f), 1.08f, 0.21f, 0.21f, 7, ColLichenSilver, teaRot * Quaternion.Euler(0f, 0f, -90f));
                b.AddCylinderY(hiveCenter + teaRot * new Vector3(-0.555f, 0.78f, 0f), 1.11f, 0.158f, 0.158f, 6, ColSluiceVoid, teaRot * Quaternion.Euler(0f, 0f, -90f));
                foreach (float endSign in new[] { -1f, 1f })
                {
                    Quaternion endFaceRot = teaRot * Quaternion.Euler(0f, endSign > 0f ? 90f : -90f, 0f);
                    AppendHexHoneycombCluster(
                        hiveCenter + teaRot * new Vector3(endSign * 0.545f, 0.79f, 0f),
                        endFaceRot,
                        rings: 1,
                        cellRadius: 0.036f,
                        cellDepth: 0.024f);
                }
                b.AddBox(hiveCenter + teaRot * new Vector3(0f, 0.78f, 0.19f), new Vector3(0.46f, 0.13f, 0.04f), ColSluiceVoid, teaRot);
                AppendHexHoneycombCluster(
                    hiveCenter + teaRot * new Vector3(0f, 0.78f, 0.202f),
                    teaRot,
                    rings: 1,
                    cellRadius: 0.024f,
                    cellDepth: 0.020f);
                b.AddBox(hiveCenter + teaRot * new Vector3(0f, 0.70f, 0.225f), new Vector3(0.34f, 0.025f, 0.07f), ColWarmTimber, teaRot);
                b.AddGableRoof(hiveCenter + Vector3.up * 1.00f, 0.82f, 0.30f, 1.32f, ColPalmThatch, ColDarkTimber, teaRot * Quaternion.Euler(0f, 90f, 0f));
            }
            // Glazed earthenware forest-honey jar + bilateral crescent wild honeycomb with hexagonal cell relief beneath arched bough
            b.AddLatheY(TW(3.35f, padY + 0.02f, 1.25f), EarthenJarProfile, 6, ColEarthenJar, ColBeeswaxGold, teaRot);
            b.AddTubeAlongPolyline(new[] { TW(3.95f, padY - 0.3f, -2.05f), TW(3.85f, padY + 2.45f, -1.85f), TW(2.75f, padY + 2.82f, -1.52f) }, 0.22f, 0.09f, 5, ColLichenSilver, ColSilverBark);
            Vector3 wildCombCenter = TW(3.32f, padY + 2.38f, -1.68f);
            b.AddGouacheSphere(wildCombCenter, new Vector3(0.48f, 0.34f, 0.11f), 4, 6, ColHoneyAmberDeep, ColBeeswaxGold, teaRot);
            AppendHexHoneycombCluster(wildCombCenter + teaRot * new Vector3(0f, 0f,  0.095f), teaRot, rings: 2, cellRadius: 0.044f, cellDepth: 0.024f);
            AppendHexHoneycombCluster(wildCombCenter + teaRot * new Vector3(0f, 0f, -0.095f), teaRot * Quaternion.Euler(0f, 180f, 0f), rings: 2, cellRadius: 0.044f, cellDepth: 0.024f);

            // Lush Studio Ghibli Nectar Wildflower Clumps blooming around hollowed-log beehives
            (float wx, float wz, Color32 bloomA, Color32 bloomB)[] beeWildflowers =
            {
                (2.72f, -1.35f, ColTurmericGold, ColGarlicIvory),
                (3.85f, -1.42f, ColMadderRose,   ColOrchidBlush),
                (2.76f, -0.32f, ColOrchidBlush,  ColTurmericGold),
                (3.92f, -0.28f, ColTurmericGold, ColBeeswaxGold),
                (2.78f,  0.86f, ColMadderRose,   ColGarlicIvory),
                (3.90f,  0.88f, ColTurmericGold, ColOrchidBlush),
                (3.02f,  1.62f, ColBeeswaxGold,  ColGarlicIvory),
                (3.75f,  1.58f, ColOrchidBlush,  ColMadderRose)
            };
            for (int wf = 0; wf < beeWildflowers.Length; wf++)
            {
                var fl = beeWildflowers[wf];
                Vector3 clumpPos = TW(fl.wx, padY + 0.01f, fl.wz);
                b.AddOrganicFoliagePuff(clumpPos + Vector3.up * 0.10f, clumpPos, new Vector3(0.24f, 0.12f, 0.22f), 3, 4, ColMeadowCrown, 0.10f, wf * 2.1f);
                for (int st = 0; st < 3; st++)
                {
                    float sa = st * (Mathf.PI * 2f / 3f) + wf * 0.7f;
                    float rOff = 0.06f + (st % 2) * 0.07f;
                    float hStalk = 0.22f + (st % 3) * 0.06f;
                    Vector3 stalkBase = clumpPos + Vector3.up * 0.02f;
                    Vector3 tip = clumpPos + teaRot * new Vector3(Mathf.Cos(sa) * rOff, hStalk, Mathf.Sin(sa) * rOff);
                    Vector3 sd = tip - stalkBase;
                    if (sd.magnitude > 0.01f)
                    {
                        b.AddCylinderY(stalkBase, sd.magnitude, 0.010f, 0.006f, 3, ColBushingGreen, Quaternion.FromToRotation(Vector3.up, sd.normalized), capTop: false);
                    }
                    Color32 bCol = (st % 2 == 0) ? fl.bloomA : fl.bloomB;
                    AddLowPolyOctahedron(b, tip, new Vector3(0.050f, 0.038f, 0.050f), bCol, ColTurmericGold, teaRot);
                }
            }
        }

        /// <summary>
        /// Translucent soft-puff rising gouache steam wisp column for the Rượu Men Lá copper stills and Shan Tuyết tea wok.
        /// Pairs seamlessly with Mat_GhibliSpillwayMist (_IsMistPuff = 1.0) for FBM-animated view-feathered rising vapor!
        /// </summary>
        public static Mesh BuildCraftSteamWispClusterMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 steamCrown = GhibliMeshBuilder.Hex("#fcfdf9");
            Color32 steamBelly = GhibliMeshBuilder.Hex("#dce6e4");
            Vector3 clusterOrigin = new Vector3(0f, -0.25f, 0f);

            (Vector3 offset, Vector3 radii, float seed)[] puffs =
            {
                (new Vector3( 0.00f, 0.14f,  0.00f), new Vector3(0.20f, 0.15f, 0.20f), 1.3f),
                (new Vector3( 0.06f, 0.38f, -0.04f), new Vector3(0.24f, 0.20f, 0.23f), 2.9f),
                (new Vector3(-0.07f, 0.66f,  0.05f), new Vector3(0.29f, 0.24f, 0.28f), 4.7f),
                (new Vector3( 0.09f, 0.98f,  0.04f), new Vector3(0.34f, 0.28f, 0.33f), 6.5f),
                (new Vector3(-0.06f, 1.32f, -0.06f), new Vector3(0.39f, 0.31f, 0.37f), 8.1f),
                (new Vector3( 0.11f, 1.66f,  0.05f), new Vector3(0.44f, 0.34f, 0.42f), 10.3f),
                (new Vector3(-0.02f, 1.98f,  0.02f), new Vector3(0.36f, 0.28f, 0.35f), 12.7f)
            };

            for (int i = 0; i < puffs.Length; i++)
            {
                var p = puffs[i];
                b.AddGouacheCloudPuff(p.offset, clusterOrigin, p.radii, rings: 7, sectors: 12, steamCrown, steamBelly, p.seed);
            }

            return b.ToMesh("CraftSteamWispCluster_Mesh");
        }

        /// <summary>
        /// Exact world-space emitter placements for rising gouache steam wisps above the Rượu Men Lá twin copper stills,
        /// distillery hearth flue, and Shan Tuyết cast-iron tea-roasting wok in the Foothill Craft Courtyard.
        /// </summary>
        public static (string id, Vector3 worldPos, Quaternion rotation, Vector3 scale)[] GetCraftSteamWispPlacements(float courtyardTerraceY = 66.20f)
        {
            Vector3 distOrigin = new Vector3(-586.5f, courtyardTerraceY, -264.5f);
            Quaternion distRot = Quaternion.Euler(0f, -138f, 0f);

            Vector3 teaOrigin = new Vector3(-581.0f, courtyardTerraceY, -243.5f);
            Quaternion teaRot = Quaternion.Euler(0f, -122f, 0f);

            return new (string id, Vector3 worldPos, Quaternion rotation, Vector3 scale)[]
            {
                (
                    "ruou_men_la_still_steam_0",
                    distOrigin + distRot * new Vector3(-2.92f, 2.46f, -1.05f),
                    Quaternion.Euler(0f, 18f, 0f),
                    new Vector3(0.88f, 1.05f, 0.88f)
                ),
                (
                    "ruou_men_la_still_steam_1",
                    distOrigin + distRot * new Vector3(-1.48f, 2.46f, -1.05f),
                    Quaternion.Euler(0f, 142f, 0f),
                    new Vector3(0.94f, 1.12f, 0.94f)
                ),
                (
                    "ruou_men_la_chimney_steam",
                    distOrigin + distRot * new Vector3(-2.20f, 2.82f, -2.02f),
                    Quaternion.Euler(0f, -55f, 0f),
                    new Vector3(0.76f, 1.18f, 0.76f)
                ),
                (
                    "shan_tuyet_wok_steam",
                    teaOrigin + teaRot * new Vector3(-1.15f, 1.44f, -0.46f),
                    Quaternion.Euler(0f, 68f, 0f),
                    new Vector3(1.02f, 1.15f, 1.02f)
                )
            };
        }

        // =====================================================================
        // 6. LA CÀ QUÁN RIVERSIDE CAFÉ, NA HANG CAMPING & CỌN NƯỚC WATERWHEELS
        // =====================================================================

        public static (Vector3 axlePos, Quaternion rotation)[] GetSongGamWaterwheelPlacements(float tailraceWaterY = 42.0f)
        {
            float axleY = tailraceWaterY + 2.8f;
            // Verified in-water Sông Gâm channel placements (terrain_y = 39.35m..40.07m < 42.0m river surface!):
            // Yaw 60..64 deg aligns local -Z downstream (WSW) with river current and local +X (SE) onto the riverbank,
            // eliminating the old (-518, -392) dry-slope bamboo frame anomaly in riverside_bridge_cafe!
            return new (Vector3 axlePos, Quaternion rotation)[]
            {
                (new Vector3(-575.5f, axleY, -412.5f), Quaternion.Euler(0f, 62f, 0f)),
                (new Vector3(-596.0f, axleY, -421.0f), Quaternion.Euler(0f, 64f, 0f)),
                (new Vector3(-460.0f, axleY, -358.5f), Quaternion.Euler(0f, 60f, 0f))
            };
        }

        public static Mesh BuildWaterwheelSupportFrameAndTroughMesh(float radiusM = 3.4f)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendStationaryWaterwheelTrestleAndFlume(b, Vector3.zero, Quaternion.identity, radiusM);
            return b.ToMesh("WaterwheelSupportFrameAndTrough_Mesh");
        }

        public static void AppendRiversideCafeAndCamping(GhibliMeshBuilder b, LandmarkAnchorManifest cafe, LandmarkAnchorManifest camp)
        {
            AppendRiversideCafeAndCamping(b, cafe, camp, includeWaterwheelTrestles: true);
        }

        public static void AppendRiversideCafeAndCamping(
            GhibliMeshBuilder b,
            LandmarkAnchorManifest cafe,
            LandmarkAnchorManifest camp,
            bool includeWaterwheelTrestles)
        {
            if (cafe != null)
            {
                // Orient +Z directly NW (-0.80, 0, +0.60) over the 42m Sông Gâm river channel (matching Preset riverside_bridge_cafe!)
                Vector3 pos = cafe.Position;
                Quaternion rot = Quaternion.LookRotation(new Vector3(-0.80f, 0f, 0.60f).normalized, Vector3.up);
                Vector3 P(float x, float y, float z) => pos + rot * new Vector3(x, y, z);

                // Battered stone bank abutment + 15 deep dark-timber river pilings plunging to y = -6.8m
                b.AddFrustumBox(P(0f, -6.5f, -3.2f), new Vector2(13.5f, 6.8f), new Vector2(12.2f, 5.8f), 7.25f, ColRiprapDark, ColRiprapStone, rot);
                foreach (float px in new[] { -6.8f, -3.4f, 0f, 3.4f, 6.8f })
                {
                    foreach (float pz in new[] { 0.4f, 3.2f, 5.8f })
                    {
                        b.AddCylinderY(P(px, -6.8f, pz), 7.65f, 0.19f, 0.16f, 6, ColDarkTimber, rot);
                    }
                }

                // Cantilevered warm-timber viewing deck + cross-braced wooden railings overlooking Sông Gâm
                // (leaving a clean 2.10m riverside pier stair gate at x = [3.55 .. 5.65] on z = 6.15!)
                const float deckY = 0.82f;
                b.AddBox(P(0f, deckY, 0.2f), new Vector3(15.2f, 0.26f, 12.2f), ColWarmTimber, rot);
                b.AddBox(P(-2.025f, deckY + 0.92f, 6.15f), new Vector3(11.15f, 0.10f, 0.12f), ColWarmTimber, rot);
                b.AddBox(P(-2.025f, deckY + 0.48f, 6.15f), new Vector3(11.05f, 0.68f, 0.08f), ColBambooWall, rot);
                b.AddBox(P( 6.625f, deckY + 0.92f, 6.15f), new Vector3( 1.95f, 0.10f, 0.12f), ColWarmTimber, rot);
                b.AddBox(P( 6.625f, deckY + 0.48f, 6.15f), new Vector3( 1.88f, 0.68f, 0.08f), ColBambooWall, rot);
                foreach (float gateX in new[] { 3.55f, 5.65f })
                {
                    b.AddBox(P(gateX, deckY + 0.64f, 6.15f), new Vector3(0.18f, 1.18f, 0.18f), ColDarkTimber, rot);
                    b.AddGouacheSphere(P(gateX, deckY + 1.32f, 6.15f), new Vector3(0.11f, 0.13f, 0.11f), 5, 8, ColLanternBulb, ColFestoonBulb, rot);
                }
                foreach (float side in new[] { -7.5f, 7.5f })
                {
                    b.AddBox(P(side, deckY + 0.92f, 0.8f), new Vector3(0.12f, 0.10f, 10.6f), ColWarmTimber, rot);
                }

                // Open-air timber & terracotta-tile café pavilion + Vietnamese Phin & Espresso Coffee Bar Counter + 'LA CÀ QUÁN' signboard
                b.AddBox(P(0f, deckY + 1.45f, -4.6f), new Vector3(10.6f, 2.75f, 0.18f), ColBambooWall, rot);
                // Back-bar wooden coffee/tea bottle shelves & rustic menu chalkboard on rear bamboo wall
                b.AddBox(P(-0.8f, deckY + 2.05f, -4.46f), new Vector3(4.8f, 0.08f, 0.28f), ColDarkTimber, rot);
                b.AddBox(P(-0.8f, deckY + 1.55f, -4.46f), new Vector3(4.8f, 0.08f, 0.28f), ColDarkTimber, rot);
                b.AddBox(P( 2.85f, deckY + 1.92f, -4.48f), new Vector3(1.55f, 0.96f, 0.07f), ColDarkTimber, rot);
                b.AddBox(P( 2.85f, deckY + 1.92f, -4.44f), new Vector3(1.38f, 0.80f, 0.03f), ColSluiceVoid, rot);
                AppendSignboardReliefText(b, P(2.85f, deckY + 2.06f, -4.42f), rot, "CÀ PHÊ PHIN", 1.18f, 0.14f, 0.020f, ColCreamMarking);
                for (int jb = 0; jb < 6; jb++)
                {
                    float jx = -2.85f + jb * 0.78f;
                    Color32 tinCol = (jb % 3 == 0) ? ColDaoCrimson : ((jb % 2 == 0) ? ColBoatTeal : ColTurmericGold);
                    b.AddCylinderY(P(jx, deckY + 2.09f, -4.45f), 0.24f, 0.075f, 0.072f, 7, tinCol, rot);
                    b.AddCylinderY(P(jx + 0.22f, deckY + 1.59f, -4.45f), 0.18f, 0.065f, 0.068f, 7, ColCeladonCup, rot);
                }

                // Artisanal slatted-bamboo & teak coffee bar counter + overhang bartop + brass footrail + 4 high wooden barstools!
                b.AddBox(P(-0.8f, deckY + 0.58f, -2.8f), new Vector3(6.2f, 1.04f, 0.88f), ColWarmTimber, rot);
                b.AddPhenNuaWeavePanel(P(-0.8f, deckY + 0.58f, -2.34f), 5.95f, 0.88f, ColSedgeLight, ColBambooWall, ColDarkTimber, rot);
                b.AddBox(P(-0.8f, deckY + 1.12f, -2.76f), new Vector3(6.48f, 0.08f, 1.08f), ColDarkTimber, rot);
                b.AddCylinderY(P(-3.85f, deckY + 0.24f, -2.18f), 6.10f, 0.024f, 0.024f, 6, ColBrassTack, rot * Quaternion.Euler(0f, 0f, -90f));
                for (int bs = 0; bs < 4; bs++)
                {
                    float bsx = -2.95f + bs * 1.38f;
                    b.AddCylinderY(P(bsx, deckY + 0.72f, -1.86f), 0.065f, 0.19f, 0.18f, 8, ColWarmTimber, rot);
                    foreach (float lx in new[] { -0.11f, 0.11f })
                        foreach (float lz in new[] { -0.11f, 0.11f })
                            b.AddCylinderY(P(bsx + lx, deckY + 0.12f, -1.86f + lz), 0.62f, 0.022f, 0.018f, 5, ColDarkTimber, rot);
                }

                // Twin-Group Copper & Steel Espresso Machine + Bean Grinder + Copper Gooseneck Kettle + 4 Vietnamese Phin Drip Filters & Cups!
                b.AddBox(P(-2.65f, deckY + 1.38f, -2.86f), new Vector3(0.76f, 0.44f, 0.48f), ColCopperBoiler, rot);
                b.AddBox(P(-2.65f, deckY + 1.62f, -2.86f), new Vector3(0.80f, 0.05f, 0.50f), ColSteelGalv, rot);
                foreach (float gx in new[] { -2.82f, -2.48f })
                {
                    b.AddCylinderY(P(gx, deckY + 1.30f, -2.58f), 0.08f, 0.045f, 0.042f, 7, ColSteelDark, rot);
                    b.AddCylinderY(P(gx, deckY + 1.33f, -2.58f), 0.18f, 0.014f, 0.016f, 5, ColDarkTimber, rot * Quaternion.Euler(85f, 18f, 0f));
                    b.AddCylinderY(P(gx, deckY + 1.16f, -2.56f), 0.09f, 0.036f, 0.042f, 7, ColCreamMarking, rot);
                }
                // Coffee grinder + dark-roast bean hopper
                b.AddCylinderY(P(-1.92f, deckY + 1.16f, -2.86f), 0.28f, 0.095f, 0.088f, 8, ColSteelDark, rot);
                b.AddCylinderY(P(-1.92f, deckY + 1.44f, -2.86f), 0.20f, 0.065f, 0.115f, 8, ColEarthenJar, rot);
                b.AddCylinderY(P(-1.92f, deckY + 1.64f, -2.86f), 0.03f, 0.120f, 0.115f, 8, ColDarkTimber, rot);

                // Hammered copper gooseneck pour-over kettle (ấm cổ ngỗng đồng) on bamboo trivet
                Vector3 kettlePos = P(-1.05f, deckY + 1.16f, -2.72f);
                b.AddCylinderY(kettlePos, 0.22f, 0.105f, 0.072f, 9, ColCopperBoiler, rot);
                b.AddGouacheSphere(kettlePos + Vector3.up * 0.23f, new Vector3(0.022f, 0.020f, 0.022f), 4, 6, ColDarkTimber, ColWarmTimber, rot);
                b.AddTubeAlongPolyline(
                    new[] { kettlePos + rot * new Vector3(0.08f, 0.06f, 0f), kettlePos + rot * new Vector3(0.16f, 0.14f, 0f), kettlePos + rot * new Vector3(0.22f, 0.21f, 0f) },
                    0.014f, 0.008f, 5, ColCopperBoiler, ColTurmericGold);
                b.AddTorusRing(kettlePos + rot * new Vector3(-0.09f, 0.11f, 0f), 0.062f, 0.012f, 7, 4, ColDarkTimber, rot * Quaternion.Euler(0f, 90f, 90f), Mathf.PI);

                // 4 Traditional Vietnamese Phin Coffee Drip Filters (phin cà phê sữa đá) perched atop condensed-milk & coffee glasses + wooden tray!
                b.AddBox(P(-0.05f, deckY + 1.175f, -2.66f), new Vector3(1.18f, 0.03f, 0.36f), ColBambooWall, rot);
                for (int ph = 0; ph < 4; ph++)
                {
                    Vector3 phPos = P(-0.46f + ph * 0.27f, deckY + 1.19f, -2.66f);
                    // Condensed milk bottom + dark Na Hang roast coffee + aluminum phin plate, chamber & lid!
                    b.AddCylinderY(phPos, 0.032f, 0.038f, 0.040f, 7, ColCreamMarking, rot);
                    b.AddCylinderY(phPos + Vector3.up * 0.032f, 0.068f, 0.040f, 0.044f, 7, ColDarkTimber, rot);
                    b.AddCylinderY(phPos + Vector3.up * 0.100f, 0.012f, 0.062f, 0.062f, 8, ColSteelGalv, rot);
                    b.AddCylinderY(phPos + Vector3.up * 0.112f, 0.072f, 0.044f, 0.046f, 8, ColSteelGalv, rot);
                    b.AddCylinderY(phPos + Vector3.up * 0.184f, 0.014f, 0.050f, 0.046f, 8, ColCreamMarking, rot);
                }
                // Stacked ceramic mugs & teapot at right end of counter
                for (int st = 0; st < 3; st++)
                {
                    b.AddCylinderY(P(1.15f + (st % 2) * 0.14f, deckY + 1.16f + (st / 2) * 0.09f, -2.72f), 0.09f, 0.042f, 0.046f, 7, ColCeladonCup, rot);
                }

                foreach (float px in new[] { -4.8f, -1.6f, 1.6f, 4.8f })
                {
                    foreach (float pz in new[] { -4.4f, -0.8f })
                    {
                        b.AddCylinderY(P(px, deckY + 0.1f, pz), 2.95f, 0.14f, 0.13f, 6, ColDarkTimber, rot);
                    }
                }
                b.AddHippedRoof(P(0f, deckY + 3.0f, -2.6f), 12.6f, 2.25f, 6.8f, 0.56f, ColTerracotta, ColDarkTimber, rot);
                // Hand-painted rustic 'LA CÀ QUÁN' fascia board with 3D relief lettering + Hanging Woven Rattan Lantern Shades!
                b.AddBox(P(0f, deckY + 3.15f, 0.95f), new Vector3(3.8f, 0.92f, 0.14f), ColDarkTimber, rot);
                b.AddBox(P(0f, deckY + 3.15f, 1.03f), new Vector3(3.4f, 0.62f, 0.06f), ColCreamMarking, rot);
                AppendSignboardReliefText(b, P(0f, deckY + 3.14f, 1.06f), rot, "LA CÀ QUÁN", 2.92f, 0.36f, 0.045f, ColTerracottaDark);
                foreach (float rlx in new[] { -4.25f, -2.35f, 2.35f, 4.25f })
                {
                    AppendWovenRattanLanternShade(b, P(rlx, deckY + 3.02f, 0.72f), rot, scale: 1.05f);
                }
                AppendWovenRattanLanternShade(b, P(-2.15f, deckY + 2.96f, -1.85f), rot, scale: 0.92f);
                AppendWovenRattanLanternShade(b, P( 0.85f, deckY + 2.96f, -1.85f), rot, scale: 0.92f);

                // 4 Octagonal Cream & Terracotta Canvas Parasols over Round Wooden Café Tables + 3 Stools + Phin Coffee Cups Each!
                float[] tableXs = { -5.1f, -1.7f, 1.5f, 5.8f };
                for (int i = 0; i < tableXs.Length; i++)
                {
                    float tx = tableXs[i];
                    float tz = (i == 1 || i == 2) ? 3.85f : (i == 3 ? 2.75f : 3.35f);
                    b.AddCylinderY(P(tx, deckY + 0.76f, tz), 0.08f, 0.72f, 0.72f, 10, ColWarmTimber, rot);
                    b.AddCylinderY(P(tx, deckY + 0.12f, tz), 2.48f, 0.05f, 0.05f, 6, ColDarkTimber, rot);
                    b.AddCylinderY(P(tx, deckY + 2.22f, tz), 0.58f, 1.56f, 0.08f, 8, (i % 2 == 0) ? ColBoatCream : ColTerracotta, rot);
                    // Iced cà phê phin cups & tiny wildflower vase on each café table
                    b.AddCylinderY(P(tx + 0.22f, deckY + 0.84f, tz + 0.14f), 0.09f, 0.036f, 0.042f, 6, ColCreamMarking, rot);
                    b.AddCylinderY(P(tx + 0.22f, deckY + 0.93f, tz + 0.14f), 0.055f, 0.042f, 0.044f, 6, ColSteelGalv, rot);
                    b.AddCylinderY(P(tx - 0.20f, deckY + 0.84f, tz - 0.16f), 0.08f, 0.035f, 0.040f, 6, ColCeladonCup, rot);
                    for (int s = 0; s < 3; s++)
                    {
                        float sa = s * Mathf.PI * 2f / 3f + i * 0.4f;
                        b.AddCylinderY(P(tx + Mathf.Cos(sa) * 0.98f, deckY + 0.12f, tz + Mathf.Sin(sa) * 0.98f), 0.44f, 0.22f, 0.24f, 8, ColWarmTimber, rot);
                    }
                }

                // Descending Timber Riverside Pier Steps & 42.0m Sông Gâm Boat Landing Stage!
                float waterLocalY = Mathf.Clamp(42.0f - pos.y, -7.5f, -1.8f);
                float pierDeckY = waterLocalY + 0.36f;
                const float stairX = 4.60f;
                // Upper stair threshold platform cantilevered off the café deck
                b.AddBox(P(stairX, deckY - 0.03f, 6.64f), new Vector3(2.24f, 0.22f, 0.96f), ColWarmTimber, rot);
                foreach (float sx in new[] { -0.96f, 0.96f })
                {
                    // Twin heavy inclined dark-timber stair stringers & sloped handrails descending to the 42m river landing
                    b.AddTubeAlongPolyline(
                        new[] { P(stairX + sx, deckY - 0.12f, 6.85f), P(stairX + sx, pierDeckY - 0.08f, 14.95f) },
                        0.095f, 0.088f, 6, ColDarkTimber, ColDarkTimber);
                    b.AddTubeAlongPolyline(
                        new[] { P(stairX + sx, deckY + 0.92f, 6.22f), P(stairX + sx, deckY + 0.92f, 6.85f), P(stairX + sx, pierDeckY + 0.92f, 14.95f) },
                        0.048f, 0.045f, 5, ColWarmTimber, ColWarmTimber);
                    b.AddTubeAlongPolyline(
                        new[] { P(stairX + sx, deckY + 0.48f, 6.85f), P(stairX + sx, pierDeckY + 0.48f, 14.95f) },
                        0.032f, 0.030f, 5, ColBambooWall, ColBambooWall);

                    // Intermediate riverbank timber support bents plunging deep into the bank/bed
                    foreach (float bt in new[] { 0.34f, 0.68f })
                    {
                        float by = Mathf.Lerp(deckY - 0.14f, pierDeckY - 0.08f, bt);
                        float bz = Mathf.Lerp(6.85f, 14.95f, bt);
                        float pileBottomY = waterLocalY - 4.6f;
                        b.AddCylinderY(P(stairX + sx, pileBottomY, bz), by - pileBottomY, 0.12f, 0.105f, 6, ColDarkTimber, rot);
                    }
                }
                const int riverStepCount = 18;
                for (int st = 0; st < riverStepCount; st++)
                {
                    float u = (st + 0.5f) / riverStepCount;
                    float ty = Mathf.Lerp(deckY - 0.08f, pierDeckY + 0.08f, u);
                    float tz = Mathf.Lerp(6.95f, 14.88f, u);
                    b.AddBox(P(stairX, ty, tz), new Vector3(1.96f, 0.10f, 0.46f), (st % 2 == 0) ? ColWarmTimber : ColBambooWall, rot);
                    if (st % 2 == 0)
                    {
                        b.AddBox(P(stairX - 0.96f, ty + 0.46f, tz), new Vector3(0.055f, 0.90f, 0.055f), ColDarkTimber, rot);
                        b.AddBox(P(stairX + 0.96f, ty + 0.46f, tz), new Vector3(0.055f, 0.90f, 0.055f), ColDarkTimber, rot);
                    }
                }

                // 42.0m Riverfront Timber Landing Pier Stage (3.8m x 3.5m) on 6 deep river pilings + bollards, fenders & lanterns
                float riverPileBotY = waterLocalY - 4.6f;
                foreach (float px in new[] { stairX - 1.72f, stairX, stairX + 1.72f })
                {
                    foreach (float pz in new[] { 15.10f, 18.05f })
                    {
                        b.AddCylinderY(P(px, riverPileBotY, pz), pierDeckY + 0.12f - riverPileBotY, 0.135f, 0.115f, 6, ColDarkTimber, rot);
                    }
                }
                b.AddBox(P(stairX, pierDeckY - 0.12f, 16.58f), new Vector3(3.84f, 0.14f, 3.52f), ColDarkTimber, rot);
                b.AddBox(P(stairX, pierDeckY, 16.58f), new Vector3(3.76f, 0.14f, 3.44f), ColWarmTimber, rot);
                foreach (float sideOff in new[] { -1.80f, 1.80f })
                {
                    b.AddBox(P(stairX + sideOff, pierDeckY + 0.90f, 16.40f), new Vector3(0.09f, 0.08f, 3.05f), ColWarmTimber, rot);
                    b.AddBox(P(stairX + sideOff, pierDeckY + 0.46f, 16.40f), new Vector3(0.06f, 0.06f, 3.05f), ColBambooJade, rot);
                    b.AddCylinderY(P(stairX + sideOff, pierDeckY + 0.06f, 17.95f), 2.55f, 0.065f, 0.052f, 6, ColDarkTimber, rot);
                    b.AddCylinderY(P(stairX + sideOff, pierDeckY + 2.32f, 17.95f), 0.32f, 0.15f, 0.15f, 8, ColLanternBulb, rot);
                    b.AddCylinderY(P(stairX + sideOff, pierDeckY + 2.62f, 17.95f), 0.12f, 0.22f, 0.02f, 8, ColPalmThatch, rot);
                }
                // Cast-iron & Wooden Moorings at the Riverside Pier Steps: Twin 3-Pile Lashed Timber Mooring Dolphins, T-Cleats & Hawsers!
                foreach (float dSide in new[] { -2.32f, 2.32f })
                {
                    float dpx = stairX + dSide;
                    foreach ((float ox, float oz) in new[] { (-0.14f, -0.10f), (0.14f, -0.10f), (0.00f, 0.16f) })
                    {
                        b.AddCylinderY(P(dpx + ox, riverPileBotY, 17.55f + oz), pierDeckY + 1.38f - riverPileBotY, 0.125f, 0.108f, 6, ColDarkTimber, rot);
                    }
                    b.AddTorusRing(P(dpx, pierDeckY + 0.92f, 17.55f), 0.26f, 0.036f, 9, 5, ColRattanCord, rot);
                    b.AddTorusRing(P(dpx, pierDeckY + 1.00f, 17.55f), 0.25f, 0.034f, 9, 5, ColRattanCord, rot);
                    // Mooring line slung from timber dolphin to pier T-post
                    b.AddCatenaryWire(P(dpx, pierDeckY + 0.88f, 17.55f), P(stairX + Mathf.Sign(dSide) * 1.56f, pierDeckY + 0.38f, 15.25f), 0.18f, 0.024f, 5, ColRattanCord);
                }
                // Heavy hardwood T-head mooring cleats (cọc gỗ buộc thuyền) at the foot of the pier steps & outer corners!
                foreach ((float mx, float mz) in new[] { (-1.56f, 15.25f), (1.56f, 15.25f), (-1.18f, 18.08f), (1.18f, 18.08f) })
                {
                    b.AddCylinderY(P(stairX + mx, pierDeckY + 0.06f, mz), 0.44f, 0.095f, 0.085f, 7, ColDarkTimber, rot);
                    b.AddCylinderY(P(stairX + mx - 0.22f, pierDeckY + 0.36f, mz), 0.44f, 0.048f, 0.048f, 6, ColWarmTimber, rot * Quaternion.Euler(0f, 0f, -90f));
                    b.AddTorusRing(P(stairX + mx, pierDeckY + 0.24f, mz), 0.105f, 0.022f, 8, 4, ColRattanCord, rot);
                }
                // Timber rub-strake wales wrapping the landing stage gunwale
                b.AddBox(P(stairX, pierDeckY - 0.04f, 18.34f), new Vector3(3.92f, 0.16f, 0.12f), ColDarkTimber, rot);
                for (int c = 0; c < 3; c++)
                {
                    b.AddTorusRing(P(stairX - 0.72f, pierDeckY + 0.09f + c * 0.03f, 17.65f), 0.21f - c * 0.04f, 0.024f, 9, 5, ColRattanCord, rot);
                }
                AppendRescueLifebuoy(b, P(stairX - 1.88f, pierDeckY + 0.62f, 16.8f), rot * Quaternion.Euler(0f, 0f, 90f), 0.27f, 0.072f);
                foreach (float fxOff in new[] { -1.25f, 0.0f, 1.25f })
                {
                    AppendRubberTireFender(b, P(stairX + fxOff, waterLocalY + 0.22f, 18.36f), rot * Quaternion.Euler(90f, 0f, 0f), lanyardLenM: 0.28f);
                }

                // Potted Tropical Broadleaf Banana & Cascading Sword-Fern Deck Planters + Catenary Festoon Lantern Strings!
                foreach (float bx in new[] { -6.8f, 0f, 6.8f })
                {
                    AppendBananaAndFernDeckPlanter(b, P(bx, deckY + 0.12f, 5.55f), rot, scale: 1.0f, seed: Mathf.RoundToInt(Mathf.Abs(bx) * 3f) + 1);
                    b.AddCylinderY(P(bx, deckY + 0.12f, 5.85f), 3.75f, 0.06f, 0.05f, 6, ColBambooJade, rot);
                }
                AppendBananaAndFernDeckPlanter(b, P(-6.55f, deckY + 0.12f, -1.10f), rot * Quaternion.Euler(0f, 35f, 0f), scale: 0.92f, seed: 11);
                AppendBananaAndFernDeckPlanter(b, P( 6.55f, deckY + 0.12f, -1.10f), rot * Quaternion.Euler(0f, -35f, 0f), scale: 0.92f, seed: 19);
                AppendFestoonLanternString(b, P(-6.8f, deckY + 3.8f, 5.85f), P(0f, deckY + 3.85f, 5.85f), 0.52f, 7);
                AppendFestoonLanternString(b, P(0f, deckY + 3.85f, 5.85f), P(6.8f, deckY + 3.8f, 5.85f), 0.52f, 7);
                AppendFestoonLanternString(b, P(-4.8f, deckY + 3.1f, -0.8f), P(-6.8f, deckY + 3.8f, 5.85f), 0.42f, 6);
                AppendFestoonLanternString(b, P(6.8f, deckY + 3.8f, 5.85f), P(stairX + 1.80f, pierDeckY + 2.52f, 17.95f), 0.58f, 8);
            }

            if (camp != null)
            {
                // Shift slightly SE onto the open meadow bench to keep QL279 bridge approach road 100% clear
                Quaternion cRot = Quaternion.LookRotation(new Vector3(-0.76f, 0f, 0.65f).normalized, Vector3.up);
                Vector3 cPos = camp.Position + new Vector3(5.5f, 0f, -3.5f);
                Vector3 CP(float x, float y, float z) => cPos + cRot * new Vector3(x, y, z);

                // 1. Lashed Golden-Bamboo Entry Pergola Arch + 3D 'NA HANG CAMPING' Relief Signboard!
                const float archZ = -6.20f;
                foreach (float side in new[] { -1f, 1f })
                {
                    float ax = side * 2.30f;
                    // Carved stone footing collar + river-cobble fern planter at pergola column base
                    b.AddLatheY(CP(ax, -0.06f, archZ), StonePadProfile, 8, ColRiprapStone, ColBuffLimestone, cRot);
                    b.AddBox(CP(ax, -1.85f, archZ), new Vector3(0.92f, 3.80f, 0.86f), ColRiprapDark, cRot);
                    b.AddOrganicFoliagePuff(CP(ax + side * 0.34f, 0.28f, archZ), CP(ax, 0f, archZ), new Vector3(0.46f, 0.32f, 0.42f), 4, 6, ColMeadowCrown, 0.14f, side * 3.1f);

                    // Triple-culm golden-jade bamboo column bundle + rattan lashings
                    foreach ((float ox, float oz) in new[] { (-0.09f, -0.06f), (0.09f, -0.06f), (0.00f, 0.09f) })
                    {
                        b.AddCylinderY(CP(ax + ox, -4.5f, archZ + oz), 8.28f, 0.082f, 0.068f, 6, (ox < 0f) ? ColBambooWall : ColBambooJade, cRot);
                    }
                    foreach (float ly in new[] { 0.55f, 1.85f, 3.25f })
                    {
                        b.AddTorusRing(CP(ax, ly, archZ), 0.165f, 0.024f, 9, 5, ColRattanCord, cRot);
                    }

                    // Curved bamboo knee braces supporting upper lintel + hanging woven-bamboo lantern
                    b.AddTubeAlongPolyline(
                        new[] { CP(ax - side * 0.08f, 2.32f, archZ), CP(ax - side * 0.48f, 3.02f, archZ), CP(ax - side * 1.02f, 3.44f, archZ) },
                        0.056f, 0.048f, 5, ColBambooWall, ColBambooJade);
                    b.AddCylinderY(CP(ax - side * 0.38f, 2.74f, archZ), 0.28f, 0.13f, 0.14f, 8, ColLanternBulb, cRot);
                    b.AddCylinderY(CP(ax - side * 0.38f, 3.02f, archZ), 0.10f, 0.20f, 0.02f, 8, ColPalmThatch, cRot);
                }
                // Twin bamboo arch cross-lintels, 9 transverse pergola bamboo rafters & pitched palm-thatch rain hood
                b.AddCylinderY(CP(-2.95f, 3.44f, archZ - 0.12f), 5.90f, 0.075f, 0.075f, 6, ColBambooJade, cRot * Quaternion.Euler(0f, 0f, -90f));
                b.AddCylinderY(CP(-2.95f, 3.44f, archZ + 0.12f), 5.90f, 0.075f, 0.075f, 6, ColBambooJade, cRot * Quaternion.Euler(0f, 0f, -90f));
                b.AddCylinderY(CP(-3.10f, 3.74f, archZ), 6.20f, 0.082f, 0.082f, 6, ColBambooWall, cRot * Quaternion.Euler(0f, 0f, -90f));
                for (int r = -4; r <= 4; r++)
                {
                    float rx = r * 0.62f;
                    b.AddCylinderY(CP(rx, 3.58f, archZ - 0.76f), 1.52f, 0.038f, 0.036f, 5, ColBambooWall, cRot * Quaternion.Euler(90f, 0f, 0f));
                }
                b.AddHippedRoof(CP(0f, 3.80f, archZ), 5.75f, 0.64f, 1.48f, 0.56f, ColPalmThatch, ColDarkTimber, cRot);

                // Double-sided wooden signboard suspended in the pergola arch with 3D 'NA HANG CAMPING' relief lettering!
                b.AddCylinderY(CP(-1.42f, 3.32f, archZ), 0.38f, 0.018f, 0.018f, 5, ColSteelDark, cRot);
                b.AddCylinderY(CP( 1.42f, 3.32f, archZ), 0.38f, 0.018f, 0.018f, 5, ColSteelDark, cRot);
                b.AddBox(CP(0f, 3.04f, archZ), new Vector3(4.06f, 0.72f, 0.14f), ColDarkTimber, cRot);
                b.AddBox(CP(0f, 3.04f, archZ - 0.06f), new Vector3(3.78f, 0.52f, 0.04f), ColCreamMarking, cRot);
                b.AddBox(CP(0f, 3.04f, archZ + 0.06f), new Vector3(3.78f, 0.52f, 0.04f), ColCreamMarking, cRot);
                AppendSignboardReliefText(b, CP(0f, 3.03f, archZ - 0.08f), cRot * Quaternion.Euler(0f, 180f, 0f), "NA HANG CAMPING", 3.48f, 0.28f, 0.040f, ColTerracottaDark);
                AppendSignboardReliefText(b, CP(0f, 3.03f, archZ + 0.08f), cRot, "NA HANG CAMPING", 3.48f, 0.28f, 0.040f, ColTerracottaDark);

                // 2. 2 Warm Sandstone-Linen Canvas Bell Tents + 1 Terracotta A-Frame Glamping Cabin on Stilt Platforms
                Color32 colTentLinen = GhibliMeshBuilder.Hex("#cbb58b");
                Color32 colTentWall  = GhibliMeshBuilder.Hex("#baa278");
                float[] tentXs = { -8.8f, 0f, 8.8f };
                for (int t = 0; t < tentXs.Length; t++)
                {
                    float gx = tentXs[t];
                    float gz = (t == 1) ? -1.4f : 0.4f;
                    foreach (float sx in new[] { -2.6f, 2.6f })
                        foreach (float sz in new[] { -2.6f, 2.6f })
                            b.AddCylinderY(CP(gx + sx, -4.8f, gz + sz), 5.15f, 0.14f, 0.12f, 6, ColDarkTimber, cRot);

                    b.AddBox(CP(gx, 0.32f, gz), new Vector3(5.8f, 0.24f, 5.8f), ColWarmTimber, cRot);

                    if (t != 2)
                    {
                        // Sculpted Warm Sandstone-Linen Canvas Bell/Ridge Tent + Taut Guy-Lines & Tent Pegs + Rolled Canvas Door Flaps!
                        b.AddCylinderY(CP(gx, 0.44f, gz), 1.35f, 2.38f, 2.26f, 12, colTentWall, cRot, capTop: false);
                        b.AddCylinderY(CP(gx, 1.79f, gz), 1.72f, 2.28f, 0.08f, 12, colTentLinen, cRot);
                        b.AddCylinderY(CP(gx, 3.48f, gz), 0.24f, 0.09f, 0.02f, 8, ColDarkTimber, cRot); // Center pole finial cap
                        if (t == 1)
                        {
                            // Raised sandstone-linen flysheet ridge crest bar & ridge-tent awning hood
                            b.AddGableRoof(CP(gx, 2.55f, gz + 0.65f), 3.15f, 0.88f, 2.95f, colTentLinen, ColWarmTimber, cRot);
                        }
                        b.AddBox(CP(gx, 1.12f, gz + 2.22f), new Vector3(0.92f, 1.32f, 0.22f), ColAmberWindow, cRot);
                        // Rolled-back sandstone-linen tent entry flaps tied with crimson toggles + woven welcome mat!
                        foreach (float fx in new[] { -0.52f, 0.52f })
                        {
                            b.AddCylinderY(CP(gx + fx, 0.48f, gz + 2.34f), 1.32f, 0.075f, 0.068f, 7, colTentLinen, cRot * Quaternion.Euler(0f, 0f, fx < 0f ? -8f : 8f));
                            b.AddTorusRing(CP(gx + fx * 1.05f, 1.14f, gz + 2.34f), 0.080f, 0.015f, 7, 4, ColDaoCrimson, cRot);
                        }
                        b.AddCheckeredSedgeMat(CP(gx, 0.445f, gz + 2.52f), 1.25f, 0.68f, 4, 2, ColSedgeLight, ColSedgeDark, ColDaoCrimson, cRot);
                        b.AddCylinderY(CP(gx - 0.85f, 0.44f, gz + 2.75f), 1.95f, 0.05f, 0.04f, 5, ColBambooWall, cRot);
                        b.AddCylinderY(CP(gx + 0.85f, 0.44f, gz + 2.75f), 1.95f, 0.05f, 0.04f, 5, ColBambooWall, cRot);
                        b.AddBox(CP(gx, 2.35f, gz + 2.50f), new Vector3(2.0f, 0.08f, 0.75f), ColPalmThatch, cRot);

                        // 8 Radial Taut Guy-Lines (dây chằng lều), Brass Tensioners & Angled Wooden/Steel Tent Pegs (cọc ghim lều)!
                        for (int gl = 0; gl < 8; gl++)
                        {
                            float ga = gl * Mathf.PI * 2f / 8f + 0.39f;
                            if (Mathf.Sin(ga) > 0.82f) continue; // Keep front entry threshold clear
                            Vector3 eaveAnchor = CP(gx + Mathf.Cos(ga) * 2.26f, 1.78f, gz + Mathf.Sin(ga) * 2.26f);
                            Vector3 pegPos     = CP(gx + Mathf.Cos(ga) * 2.78f, 0.45f, gz + Mathf.Sin(ga) * 2.78f);
                            b.AddTubeAlongPolyline(new[] { eaveAnchor, pegPos + Vector3.up * 0.09f }, 0.011f, 0.010f, 4, ColCreamMarking, ColRattanCord);
                            // Brass/crimson guy-line tensioner slider + angled tent peg driven into deck corner!
                            Vector3 tensioner = Vector3.Lerp(eaveAnchor, pegPos, 0.68f);
                            b.AddBox(tensioner, new Vector3(0.036f, 0.058f, 0.024f), ColDaoCrimson, cRot * Quaternion.Euler(0f, -ga * Mathf.Rad2Deg, 0f));
                            Quaternion pegRot = cRot * Quaternion.Euler(0f, -ga * Mathf.Rad2Deg, 26f);
                            b.AddCylinderY(pegPos - Vector3.up * 0.04f, 0.22f, 0.022f, 0.028f, 5, ColSteelGalv, pegRot);
                            b.AddBox(pegPos + pegRot * new Vector3(0f, 0.17f, 0f), new Vector3(0.055f, 0.024f, 0.028f), ColTurmericGold, pegRot);
                        }
                    }
                    else
                    {
                        // Timber & Terracotta A-Frame Glamping Cabin
                        b.AddGableRoof(CP(gx, 0.44f, gz), 4.4f, 3.15f, 4.8f, ColTerracotta, ColWarmTimber, cRot);
                        b.AddBox(CP(gx, 1.35f, gz + 2.42f), new Vector3(1.15f, 1.75f, 0.14f), ColAmberWindow, cRot);
                    }
                }

                // 3. Riverside Cobble Campfire Circle + Crackling Split-Log Ember Core + Driftwood Log Benches!
                Vector3 fireCenter = CP(0f, 0.02f, 6.6f);
                for (int c = 0; c < 12; c++)
                {
                    float a = c * Mathf.PI * 2f / 12f;
                    Color32 cobbleCol = (c % 3 == 0) ? ColMossStone : ((c % 2 == 0) ? ColRiprapStone : ColBuffLimestone);
                    b.AddCylinderY(fireCenter + new Vector3(Mathf.Cos(a) * 1.08f, -0.26f, Mathf.Sin(a) * 1.08f), 0.48f, 0.25f, 0.21f, 7, cobbleCol);
                }
                // Ash hearth bed + multi-lobe incandescent coal mound (nightGlow 253..254)
                b.AddCylinderY(fireCenter - Vector3.up * 0.10f, 0.16f, 0.88f, 0.82f, 10, ColSluiceVoid, cRot);
                b.AddGouacheSphere(fireCenter + Vector3.up * 0.08f, new Vector3(0.56f, 0.18f, 0.54f), 5, 9, ColHearthCoalCore, ColHearthGoldCoal, cRot);
                b.AddGouacheSphere(fireCenter + cRot * new Vector3(-0.18f, 0.13f, 0.14f), new Vector3(0.28f, 0.14f, 0.26f), 4, 7, ColCampfireEmber, ColHearthGoldCoal, cRot);
                b.AddGouacheSphere(fireCenter + cRot * new Vector3( 0.20f, 0.12f, -0.12f), new Vector3(0.26f, 0.13f, 0.25f), 4, 7, ColCampfireEmber, ColHearthGoldCoal, cRot);

                // 6 Radially Stacked Split Hardwood Campfire Logs with Glowing Inner Char Faces
                for (int sl = 0; sl < 6; sl++)
                {
                    float la = sl * Mathf.PI * 2f / 6f + 0.22f;
                    Quaternion logYaw = cRot * Quaternion.Euler(0f, la * Mathf.Rad2Deg, 0f);
                    float tiltDeg = (sl % 2 == 0) ? 26f : 34f;
                    Quaternion logRot = logYaw * Quaternion.Euler(-tiltDeg, 0f, 0f);
                    Vector3 logMid = fireCenter + logYaw * new Vector3(0f, 0.22f, -0.38f);
                    // Outer dark bark half-log + warm split heartwood face + glowing inner ember tip
                    b.AddBox(logMid, new Vector3(0.16f, 0.11f, 0.92f), ColDarkTimber, logRot);
                    b.AddBox(logMid + logRot * new Vector3(0f, 0.042f, 0.02f), new Vector3(0.14f, 0.036f, 0.88f), ColWarmTimber, logRot);
                    b.AddBox(logMid + logRot * new Vector3(0f, 0.035f, 0.30f), new Vector3(0.13f, 0.048f, 0.32f), (sl % 2 == 0) ? ColHearthCoalCore : ColHearthGoldCoal, logRot);
                }
                // Multi-tongued crackling gouache flames & rising ember sparks + wrought-iron camp kettle tripod
                b.AddCylinderY(fireCenter + Vector3.up * 0.14f, 0.68f, 0.38f, 0.04f, 8, ColCampfireEmber, cRot);
                b.AddCylinderY(fireCenter + cRot * new Vector3(-0.14f, 0.16f, 0.08f), 0.54f, 0.24f, 0.03f, 7, ColHearthGoldCoal, cRot * Quaternion.Euler(8f, 0f, -10f));
                b.AddCylinderY(fireCenter + cRot * new Vector3( 0.15f, 0.16f, -0.09f), 0.50f, 0.22f, 0.03f, 7, ColHearthCoalCore, cRot * Quaternion.Euler(-9f, 0f, 11f));
                b.AddGouacheSphere(fireCenter + cRot * new Vector3(-0.08f, 0.92f, 0.05f), new Vector3(0.045f, 0.065f, 0.045f), 4, 6, ColCampfireEmber, ColHearthGoldCoal);
                b.AddGouacheSphere(fireCenter + cRot * new Vector3( 0.11f, 1.08f, -0.06f), new Vector3(0.035f, 0.052f, 0.035f), 4, 6, ColCampfireEmber, ColHearthGoldCoal);
                for (int tr = 0; tr < 3; tr++)
                {
                    float ta = tr * Mathf.PI * 2f / 3f + 0.45f;
                    Vector3 foot = fireCenter + cRot * new Vector3(Mathf.Cos(ta) * 1.18f, -0.35f, Mathf.Sin(ta) * 1.18f);
                    b.AddTubeAlongPolyline(new[] { foot, fireCenter + Vector3.up * 1.56f }, 0.024f, 0.018f, 5, ColSteelDark, ColSteelDark);
                }
                b.AddCylinderY(fireCenter + Vector3.up * 0.98f, 0.56f, 0.010f, 0.010f, 4, ColSteelDark);
                b.AddGouacheSphere(fireCenter + Vector3.up * 0.92f, new Vector3(0.16f, 0.13f, 0.16f), 5, 8, ColCastIronWok, ColSteelDark);

                for (int lg = 0; lg < 3; lg++)
                {
                    float la = (lg - 1) * 1.05f;
                    Vector3 benchPos = fireCenter + cRot * new Vector3(Mathf.Sin(la) * 2.65f, 0.22f, -Mathf.Cos(la) * 2.65f);
                    b.AddBox(benchPos, new Vector3(1.55f, 0.36f, 0.42f), ColWarmTimber, cRot * Quaternion.Euler(0f, -la * Mathf.Rad2Deg, 0f));
                }

                // 5 Foldable Canvas Camp Chairs (ghế xếp vải bố cắm trại) + Acoustic Guitar + Hiker's Backpack + 2 Wooden Picnic Tables!
                (float chAng, Color32 canvasCol)[] campChairs =
                {
                    (-1.62f, ColBoatCream),
                    (-0.54f, ColTerracotta),
                    ( 0.54f, ColMossStone),
                    ( 1.62f, ColSedgeLight),
                    ( 2.48f, ColTurmericGold)
                };
                for (int cc = 0; cc < campChairs.Length; cc++)
                {
                    float ca = campChairs[cc].chAng;
                    Vector3 chPos = fireCenter + cRot * new Vector3(Mathf.Sin(ca) * 2.32f, 0.0f, -Mathf.Cos(ca) * 2.32f);
                    Quaternion chRot = cRot * Quaternion.Euler(0f, -ca * Mathf.Rad2Deg, 0f);
                    AppendFoldableCanvasCampChair(b, chPos, chRot, campChairs[cc].canvasCol);
                }

                // 3D Spruce-and-Mahogany Acoustic Guitar leaning beside camp chair + Stuffed Olive-Canvas Camp Backpack!
                AppendCampAcousticGuitar(
                    b,
                    fireCenter + cRot * new Vector3(-2.12f, 0.02f, -1.35f),
                    cRot * Quaternion.Euler(-18f, 42f, -8f));
                AppendCampHikerBackpack(
                    b,
                    fireCenter + cRot * new Vector3(2.15f, 0.02f, -1.28f),
                    cRot * Quaternion.Euler(0f, -35f, 0f));

                // 2 Rustic A-Frame Wooden Picnic Tables (bàn dã ngoại gỗ chữ A) flanking the campfire lawn!
                AppendWoodenCampPicnicTable(b, CP(-4.65f, 0.02f, 4.15f), cRot * Quaternion.Euler(0f, 18f, 0f));
                AppendWoodenCampPicnicTable(b, CP( 4.65f, 0.02f, 4.15f), cRot * Quaternion.Euler(0f, -18f, 0f));

                // Bamboo festoon poles flanking campfire + warm-glowing spherical festoon bulb strings across camp!
                foreach (float px in new[] { -4.2f, 4.2f })
                {
                    b.AddCylinderY(CP(px, -3.2f, 5.8f), 6.65f, 0.065f, 0.052f, 6, ColBambooJade, cRot);
                }
                AppendFestoonLanternString(b, CP(-2.25f, 3.46f, archZ), CP(-8.8f, 3.4f, 0.4f), 0.54f, 7);
                AppendFestoonLanternString(b, CP( 2.25f, 3.46f, archZ), CP( 8.8f, 3.4f, 0.4f), 0.54f, 7);
                AppendFestoonLanternString(b, CP(-8.8f, 3.4f, 0.4f), CP(0f, 3.4f, -1.4f), 0.48f, 7);
                AppendFestoonLanternString(b, CP(0f, 3.4f, -1.4f), CP(8.8f, 3.4f, 0.4f), 0.48f, 7);
                AppendFestoonLanternString(b, CP(-4.2f, 3.38f, 5.8f), CP(4.2f, 3.38f, 5.8f), 0.52f, 7);
            }

            if (includeWaterwheelTrestles)
            {
                // 3 Stationary Tày Cọn Nước Waterwheel Boulder-Crib Piers, Dark-Teak A-Frame Trestles,
                // Limestone Footing Collars, Shoreward-Raked Bamboo Struts & Glistening Water-Pour Flumes!
                var wheelPlacements = GetSongGamWaterwheelPlacements(42.0f);
                for (int w = 0; w < wheelPlacements.Length; w++)
                {
                    AppendStationaryWaterwheelTrestleAndFlume(b, wheelPlacements[w].axlePos, wheelPlacements[w].rotation, radiusM: 3.4f);
                }
            }
        }

        private static void AppendFestoonLanternString(GhibliMeshBuilder b, Vector3 start, Vector3 end, float sagM, int bulbCount)
        {
            b.AddCatenaryWire(start, end, sagM, 0.032f, 8, ColDarkTimber);
            for (int i = 1; i <= bulbCount; i++)
            {
                float t = i / (float)(bulbCount + 1);
                Vector3 cordAttach = Vector3.Lerp(start, end, t);
                cordAttach.y -= 4f * sagM * t * (1f - t);
                // Weatherproof bronze drop cord + socket cap + spherical warm-glowing glass festoon bulb (nightGlow 246..249 >= 245!)
                b.AddCylinderY(cordAttach - Vector3.up * 0.085f, 0.085f, 0.014f, 0.014f, 5, ColSteelDark);
                b.AddCylinderY(cordAttach - Vector3.up * 0.125f, 0.048f, 0.040f, 0.032f, 6, ColSteelDark);
                b.AddGouacheSphere(
                    cordAttach - Vector3.up * 0.215f,
                    new Vector3(0.098f, 0.118f, 0.098f),
                    rings: 5,
                    sectors: 8,
                    bottomCol: ColFestoonBulb,
                    topCol: ColLanternBulb);
            }
        }

        private static void AppendWovenRattanLanternShade(GhibliMeshBuilder b, Vector3 topAnchor, Quaternion rot, float scale = 1.0f)
        {
            float s = scale;
            Vector3 P(float x, float y, float z) => topAnchor + rot * new Vector3(x * s, y * s, z * s);

            // Rattan drop cord + lathe-sculpted bell/gourd woven rattan lantern shade (đèn lồng mây đan) + glowing warm bulb core!
            b.AddCylinderY(P(0f, -0.26f, 0f), 0.26f * s, 0.011f * s, 0.011f * s, 4, ColRattanCord, rot);
            Vector2[] shadeProf =
            {
                new Vector2(0.18f * s, 0.00f),
                new Vector2(0.24f * s, 0.10f * s),
                new Vector2(0.22f * s, 0.24f * s),
                new Vector2(0.13f * s, 0.36f * s),
                new Vector2(0.05f * s, 0.41f * s)
            };
            Vector3 shadeBase = P(0f, -0.66f, 0f);
            b.AddLatheY(shadeBase, shadeProf, 10, ColRattanCord, ColSedgeLight, rot);
            b.AddTorusRing(shadeBase + Vector3.up * (0.01f * s), 0.182f * s, 0.016f * s, 10, 4, ColDarkTimber, rot);
            b.AddTorusRing(shadeBase + Vector3.up * (0.16f * s), 0.235f * s, 0.013f * s, 10, 4, ColRattanCord, rot);
            b.AddGouacheSphere(shadeBase + Vector3.up * (0.14f * s), new Vector3(0.11f * s, 0.13f * s, 0.11f * s), 5, 8, ColFestoonBulb, ColLanternBulb, rot);
        }

        private static void AppendBananaAndFernDeckPlanter(GhibliMeshBuilder b, Vector3 baseCenter, Quaternion rot, float scale, int seed)
        {
            float s = scale;
            Vector3 P(float x, float y, float z) => baseCenter + rot * new Vector3(x * s, y * s, z * s);

            // Banded terracotta & dark-timber deck planter tub + rich soil bed
            b.AddFrustumBox(baseCenter, new Vector2(1.08f * s, 0.62f * s), new Vector2(1.24f * s, 0.74f * s), 0.50f * s, ColTerracottaDark, ColTerracotta, rot);
            b.AddBox(P(0f, 0.50f, 0f), new Vector3(1.28f * s, 0.045f * s, 0.78f * s), ColWarmTimber, rot);
            b.AddBox(P(0f, 0.48f, 0f), new Vector3(1.12f * s, 0.03f * s, 0.62f * s), ColDarkTimber, rot);

            //Cascading riverside sword-fern puffs (dương xỉ) & tropical blossoms around planter rim
            foreach (float fx in new[] { -0.38f, 0f, 0.38f })
            {
                b.AddOrganicFoliagePuff(P(fx, 0.60f, 0.06f), baseCenter, new Vector3(0.32f * s, 0.22f * s, 0.28f * s), 3, 6, ColMeadowCrown, 0.14f, seed + fx);
                b.AddTubeAlongPolyline(
                    new[] { P(fx, 0.56f, 0.16f), P(fx * 1.1f, 0.48f, 0.42f), P(fx * 1.15f, 0.28f, 0.54f) },
                    0.035f * s, 0.012f * s, 4, ColBushingGreen, ColMeadowCrown);
            }
            b.AddGouacheSphere(P(-0.28f, 0.76f, 0.14f), new Vector3(0.065f * s, 0.055f * s, 0.065f * s), 3, 5, ColDaoCrimson, ColLifebuoyOrange, rot);
            b.AddGouacheSphere(P( 0.30f, 0.74f, 0.12f), new Vector3(0.060f * s, 0.050f * s, 0.060f * s), 3, 5, ColMaizeDeep, ColTurmericGold, rot);

            // Potted Tropical Banana Pseudostem & 5 Broad Arching Emerald/Chartreuse Paddle Fronds (cây chuối cảnh lá bản rộng)!
            Vector3 stemTop = P(0.04f, 1.26f, -0.04f);
            b.AddTubeAlongPolyline(new[] { P(0f, 0.48f, -0.02f), P(0.02f, 0.88f, -0.03f), stemTop }, 0.085f * s, 0.058f * s, 6, ColBushingGreen, ColBambooJade);
            for (int bf = 0; bf < 5; bf++)
            {
                float yaw = bf * 72f + seed * 19f;
                Quaternion fRot = rot * Quaternion.Euler(0f, yaw, 0f);
                Vector3 F(float x, float y, float z) => stemTop + fRot * new Vector3(x * s, y * s, z * s);
                Color32 bladeBase = (bf % 2 == 0) ? ColBushingGreen : ColMeadowCrown;
                Color32 bladeTip  = GhibliMeshBuilder.ScaleRgb(ColMeadowCrown, 1.08f);
                Vector3 upHint = (fRot * new Vector3(0f, 0.85f, 0.52f)).normalized;

                b.AddTubeAlongPolyline(new[] { F(0f, 0f, 0f), F(0f, 0.28f, 0.42f), F(0f, 0.12f, 0.88f) }, 0.020f * s, 0.008f * s, 4, ColBambooJade, bladeTip);
                // Double-sided broad arching banana paddle blade
                b.AddRibbonQuad(F(-0.11f, 0.08f, 0.14f), F(0.11f, 0.08f, 0.14f), F(0.18f, 0.27f, 0.54f), F(-0.18f, 0.27f, 0.54f),
                    bladeBase, bladeBase, bladeTip, bladeTip, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upHint);
                b.AddShadedTri(F(-0.18f, 0.27f, 0.54f), F(0.18f, 0.27f, 0.54f), F(0f, 0.08f, 0.94f),
                    bladeTip, bladeTip, bladeTip, Vector2.zero, Vector2.right, Vector2.up, upHint);
                b.AddQuad(F(0.11f, 0.065f, 0.14f), F(-0.11f, 0.065f, 0.14f), F(-0.18f, 0.255f, 0.54f), F(0.18f, 0.255f, 0.54f), bladeBase, -upHint);
                b.AddTri(F(0.18f, 0.255f, 0.54f), F(-0.18f, 0.255f, 0.54f), F(0f, 0.065f, 0.94f), bladeBase, -upHint);
            }
        }

        private static void AppendFoldableCanvasCampChair(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot, Color32 canvasCol)
        {
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x, y, z);

            // Grounded X-frame hardwood/steel folding legs (plunging -0.45m below turf so zero floating on meadow micro-slope!)
            foreach (float sx in new[] { -0.28f, 0.28f })
            {
                b.AddTubeAlongPolyline(new[] { P(sx, -0.45f, -0.26f), P(sx, 0.44f,  0.24f) }, 0.022f, 0.020f, 5, ColDarkTimber, ColWarmTimber);
                b.AddTubeAlongPolyline(new[] { P(sx, -0.45f,  0.26f), P(sx, 0.44f, -0.24f) }, 0.022f, 0.020f, 5, ColDarkTimber, ColWarmTimber);
                b.AddTubeAlongPolyline(new[] { P(sx,  0.42f, -0.24f), P(sx, 0.92f, -0.32f) }, 0.022f, 0.019f, 5, ColWarmTimber, ColWarmTimber);
                b.AddBox(P(sx, 0.60f, 0.0f), new Vector3(0.065f, 0.032f, 0.54f), ColWarmTimber, rot);
            }
            // Slung canvas seat & reclined canvas backrest + enamel camp mug on right armrest!
            b.AddBox(P(0f, 0.43f, 0.0f), new Vector3(0.54f, 0.038f, 0.48f), canvasCol, rot * Quaternion.Euler(-4f, 0f, 0f));
            b.AddBox(P(0f, 0.74f, -0.29f), new Vector3(0.54f, 0.34f, 0.038f), canvasCol, rot * Quaternion.Euler(-11f, 0f, 0f));
            b.AddCylinderY(P(0.28f, 0.62f, 0.16f), 0.085f, 0.038f, 0.042f, 7, ColBoatTeal, rot);
        }

        private static void AppendWoodenCampPicnicTable(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot)
        {
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x, y, z);

            // Grounded stone pads + twin A-frame timber leg bents (-1.2m slope-safe skirt!) + attached side benches & plank top!
            foreach (float tz in new[] { -0.68f, 0.68f })
            {
                b.AddTubeAlongPolyline(new[] { P(-0.62f, -1.20f, tz), P(-0.26f, 0.76f, tz) }, 0.052f, 0.046f, 5, ColDarkTimber, ColWarmTimber);
                b.AddTubeAlongPolyline(new[] { P( 0.62f, -1.20f, tz), P( 0.26f, 0.76f, tz) }, 0.052f, 0.046f, 5, ColDarkTimber, ColWarmTimber);
                b.AddBox(P(0f, 0.42f, tz), new Vector3(1.62f, 0.065f, 0.08f), ColDarkTimber, rot);
            }
            for (int pl = -2; pl <= 2; pl++)
            {
                b.AddBox(P(pl * 0.19f, 0.78f, 0f), new Vector3(0.17f, 0.055f, 1.86f), (pl % 2 == 0) ? ColWarmTimber : ColBambooWall, rot);
            }
            foreach (float bx in new[] { -0.72f, 0.72f })
            {
                b.AddBox(P(bx, 0.46f, 0f), new Vector3(0.28f, 0.05f, 1.82f), ColWarmTimber, rot);
            }
            // Camp lantern, stainless thermos & woven fruit basket on picnic tabletop!
            b.AddCylinderY(P(-0.14f, 0.81f, -0.28f), 0.22f, 0.075f, 0.068f, 7, ColLanternBulb, rot);
            b.AddCylinderY(P(-0.14f, 1.03f, -0.28f), 0.06f, 0.105f, 0.02f, 7, ColDaoCrimson, rot);
            b.AddCylinderY(P( 0.16f, 0.81f,  0.22f), 0.26f, 0.048f, 0.045f, 7, ColSteelGalv, rot);
            b.AddWovenBambooTray(P(0.08f, 0.81f, -0.02f), 0.20f, 0.035f, 8, ColSedgeLight, ColBambooWall, ColRattanCord, rot);
            b.AddGouacheSphere(P(0.08f, 0.85f, -0.02f), new Vector3(0.09f, 0.05f, 0.09f), 3, 5, ColLifebuoyOrange, ColTurmericGold, rot);
        }

        private static void AppendCampAcousticGuitar(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot)
        {
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x, y, z);

            // Figure-8 spruce soundboard & mahogany body (lower bout + waist + upper bout), dark soundhole, bridge, neck & headstock!
            Color32 spruceTop = GhibliMeshBuilder.Hex("#dfba78");
            b.AddCylinderY(P(0f, 0.22f, -0.05f), 0.105f, 0.20f, 0.20f, 10, ColWarmTimber, rot * Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(P(0f, 0.22f,  0.048f), 0.015f, 0.195f, 0.195f, 10, spruceTop, rot * Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(P(0f, 0.42f, -0.05f), 0.098f, 0.155f, 0.155f, 10, ColWarmTimber, rot * Quaternion.Euler(90f, 0f, 0f));
            b.AddCylinderY(P(0f, 0.42f,  0.042f), 0.015f, 0.150f, 0.150f, 10, spruceTop, rot * Quaternion.Euler(90f, 0f, 0f));
            // Soundhole, ivory rosette ring & rosewood bridge
            b.AddCylinderY(P(0f, 0.36f, 0.052f), 0.012f, 0.055f, 0.055f, 9, ColSluiceVoid, rot * Quaternion.Euler(90f, 0f, 0f));
            b.AddTorusRing(P(0f, 0.36f, 0.058f), 0.062f, 0.007f, 9, 4, ColDaoCrimson, rot * Quaternion.Euler(90f, 0f, 0f));
            b.AddBox(P(0f, 0.20f, 0.062f), new Vector3(0.14f, 0.028f, 0.018f), ColDarkTimber, rot);
            // Mahogany neck, fretboard, headstock & 6 brass tuning pegs
            b.AddBox(P(0f, 0.72f, 0.032f), new Vector3(0.055f, 0.48f, 0.032f), ColDarkTimber, rot);
            b.AddBox(P(0f, 1.02f, 0.020f), new Vector3(0.072f, 0.15f, 0.024f), ColWarmTimber, rot * Quaternion.Euler(-12f, 0f, 0f));
            foreach (float px in new[] { -0.048f, 0.048f })
            {
                for (int pg = 0; pg < 3; pg++)
                {
                    b.AddGouacheSphere(P(px, 0.98f + pg * 0.038f, 0.020f), new Vector3(0.012f, 0.010f, 0.010f), 3, 5, ColCastBronze, ColBrassTack, rot);
                }
            }
            b.AddBox(P(0f, 0.56f, 0.064f), new Vector3(0.032f, 0.70f, 0.006f), ColCreamMarking, rot);
        }

        private static void AppendCampHikerBackpack(GhibliMeshBuilder b, Vector3 basePos, Quaternion rot)
        {
            Vector3 P(float x, float y, float z) => basePos + rot * new Vector3(x, y, z);

            // Stuffed olive-sage canvas rucksack + tan leather top flap & twin buckle straps + rolled ochre sleeping mat!
            b.AddFrustumBox(P(0f, -0.06f, 0f), new Vector2(0.42f, 0.28f), new Vector2(0.38f, 0.24f), 0.54f, ColNetOlive, ColMossStone, rot);
            b.AddGouacheSphere(P(0f, 0.46f, 0f), new Vector3(0.20f, 0.10f, 0.13f), 4, 7, ColWarmTimber, ColSedgeDark, rot);
            foreach (float sx in new[] { -0.10f, 0.10f })
            {
                b.AddBox(P(sx, 0.30f, 0.135f), new Vector3(0.036f, 0.28f, 0.020f), ColWarmTimber, rot);
                b.AddBox(P(sx, 0.22f, 0.146f), new Vector3(0.044f, 0.036f, 0.018f), ColBrassTack, rot);
            }
            // Rolled sleeping pad strapped horizontally atop the backpack + side water bottle + dangling red enamel mug!
            b.AddCylinderY(P(-0.24f, 0.55f, 0f), 0.48f, 0.078f, 0.078f, 8, ColTurmericGold, rot * Quaternion.Euler(0f, 0f, -90f));
            b.AddCylinderY(P( 0.22f, 0.08f, 0f), 0.22f, 0.048f, 0.045f, 7, ColPontoonBlue, rot);
            b.AddCylinderY(P(-0.22f, 0.26f, 0.06f), 0.08f, 0.036f, 0.040f, 6, ColDaoCrimson, rot * Quaternion.Euler(18f, 0f, 22f));
        }

        public static void AppendStationaryWaterwheelTrestleAndFlume(GhibliMeshBuilder b, Vector3 axleWorldPos, Quaternion rot, float radiusM = 3.4f)
        {
            Vector3 WP(float x, float y, float z) => axleWorldPos + rot * new Vector3(x, y, z);

            // 1. Submerged River Boulder-Crib Piers (descending 8.4m below axle to y = 36.4m riverbed!),
            //    Cross-Stacked Timber Crib Logs, Stepped Limestone Footing Collars & Twin Dark-Teak A-Frame Trestles!
            foreach (float sideX in new[] { -0.88f, 0.88f })
            {
                // Deep battered river-stone & mossy-cobble pier plunging deep into riverbed + riverside fern/moss cushions!
                b.AddFrustumBox(WP(sideX, -8.4f, 0f), new Vector2(1.24f, 3.65f), new Vector2(0.92f, 2.58f), 5.85f, ColRiprapDark, ColMossStone, rot);
                b.AddOrganicFoliagePuff(WP(sideX, -2.42f, -1.36f), WP(sideX, -2.7f, -1.36f), new Vector3(0.28f, 0.16f, 0.26f), 3, 5, ColMeadowCrown, 0.08f, sideX * 3f);
                b.AddOrganicFoliagePuff(WP(sideX, -2.44f,  1.36f), WP(sideX, -2.7f,  1.36f), new Vector3(0.26f, 0.15f, 0.25f), 3, 5, ColBushingGreen, 0.08f, sideX * 5f);

                // Waterline timber log-crib collar & mossy boulder shoulders
                foreach (float cz in new[] { -1.24f, 1.24f })
                {
                    b.AddBox(WP(sideX, -2.58f, cz), new Vector3(0.98f, 0.18f, 0.22f), ColDarkTimber, rot);
                    // Carved stepped buff-limestone footing collar (chân tảng đá) cradling each A-frame leg!
                    b.AddLatheY(WP(sideX, -2.52f, cz * 0.95f), StonePadProfile, 8, ColRiprapStone, ColBuffLimestone, rot);
                }
                foreach (float cx in new[] { sideX - 0.36f, sideX + 0.36f })
                {
                    b.AddBox(WP(cx, -2.72f, 0f), new Vector3(0.18f, 0.18f, 2.68f), ColDarkTimber, rot);
                }

                // Inclined dark-teak A-frame river-piling trestle legs crossing at apex + mid-tie & sway brace
                b.AddTubeAlongPolyline(new[] { WP(sideX, -2.28f, -1.18f), WP(sideX, 0.28f,  0.08f) }, 0.135f, 0.102f, 6, ColDarkTimber, ColWarmTimber);
                b.AddTubeAlongPolyline(new[] { WP(sideX, -2.28f,  1.18f), WP(sideX, 0.28f, -0.08f) }, 0.135f, 0.102f, 6, ColDarkTimber, ColWarmTimber);
                b.AddBox(WP(sideX, -1.18f, 0f), new Vector3(0.16f, 0.15f, 1.48f), ColDarkTimber, rot);
                b.AddTubeAlongPolyline(new[] { WP(sideX, -2.05f, -0.98f), WP(sideX, -1.18f, 0.58f) }, 0.065f, 0.058f, 5, ColBambooWall, ColBambooJade);

                // Carved hardwood axle journal bearing block & upper cap cradling the [-0.98..+0.98] rotor shaft (0.00m gap!)
                b.AddBox(WP(sideX, -0.10f, 0f), new Vector3(0.36f, 0.32f, 0.62f), ColWarmTimber, rot);
                b.AddBox(WP(sideX,  0.14f, 0f), new Vector3(0.32f, 0.14f, 0.44f), ColDarkTimber, rot);
                b.AddTorusRing(WP(sideX, 0.02f, -0.22f), 0.17f, 0.028f, 8, 5, ColRattanCord, rot * Quaternion.Euler(90f, 0f, 0f));
                b.AddTorusRing(WP(sideX, 0.02f,  0.22f), 0.17f, 0.028f, 8, 5, ColRattanCord, rot * Quaternion.Euler(90f, 0f, 0f));
            }

            // Submerged transverse tie-sills uniting the twin river piers safely below the r = 3.4m rotor sweep!
            foreach (float tz in new[] { -1.12f, 1.12f })
            {
                b.AddBox(WP(0f, -3.72f, tz), new Vector3(2.15f, 0.22f, 0.24f), ColDarkTimber, rot);
            }

            // 2. Shoreward Dark-Teak Flume Gantry Posts + Shoreward-Raked Bamboo Bank Struts Bracing into +X Riverbank!
            foreach (float gz in new[] { -0.82f, 0.96f })
            {
                b.AddCylinderY(WP(0.88f, -2.25f, gz), radiusM + 2.65f, 0.085f, 0.072f, 6, ColDarkTimber, rot);
                b.AddTorusRing(WP(0.88f, radiusM - 0.28f, gz), 0.095f, 0.024f, 8, 5, ColRattanCord, rot);

                // Primary upper & secondary mid-height shoreward-raked golden-bamboo bank struts plunging deep into the +X bank
                b.AddTubeAlongPolyline(
                    new[] { WP(0.90f, radiusM - 0.22f, gz), WP(2.85f, 0.42f, gz * 1.08f), WP(4.85f, -6.4f, gz * 1.18f) },
                    0.078f, 0.062f, 6, ColBambooJade, ColBambooWall);
                b.AddTubeAlongPolyline(
                    new[] { WP(0.90f, 0.95f, gz), WP(3.55f, -5.8f, gz * 1.10f) },
                    0.068f, 0.056f, 5, ColBambooWall, ColDarkTimber);
                b.AddTorusRing(WP(0.92f, 0.95f, gz), 0.092f, 0.022f, 8, 5, ColRattanCord, rot);
            }
            // Diagonal bamboo cross-sway tie uniting the shoreward-raked bank struts
            b.AddTubeAlongPolyline(
                new[] { WP(2.35f, 1.12f, -0.86f), WP(2.85f, -0.45f, 1.04f) },
                0.048f, 0.045f, 5, ColBambooWall, ColBambooJade);
            b.AddTubeAlongPolyline(
                new[] { WP(2.35f, 1.12f,  1.02f), WP(2.85f, -0.45f, -0.88f) },
                0.048f, 0.045f, 5, ColBambooWall, ColBambooJade);
            b.AddBox(WP(0.88f, radiusM + 0.26f, 0.07f), new Vector3(0.12f, 0.12f, 2.10f), ColDarkTimber, rot);

            // 3. Elevated Split-Bamboo Header Receiving Trough (máng hứng nước) + Glistening Cascading Water-Pour Arcs!
            float headerY = radiusM - 0.30f;
            b.AddBox(WP(0.66f, headerY, 0.08f), new Vector3(0.36f, 0.12f, 2.04f), ColBambooJade, rot);
            b.AddBox(WP(0.50f, headerY + 0.10f, 0.08f), new Vector3(0.06f, 0.18f, 2.04f), ColBambooWall, rot);
            b.AddBox(WP(0.82f, headerY + 0.12f, 0.08f), new Vector3(0.06f, 0.22f, 2.04f), ColBambooWall, rot);
            b.AddBox(WP(0.66f, headerY + 0.10f, -0.92f), new Vector3(0.36f, 0.18f, 0.06f), ColBambooJade, rot);
            b.AddBox(WP(0.66f, headerY + 0.10f,  1.08f), new Vector3(0.36f, 0.18f, 0.06f), ColBambooJade, rot);
            b.AddBox(WP(0.66f, headerY + 0.09f, 0.08f), new Vector3(0.24f, 0.05f, 1.88f), ColJadeStream, rot);

            // 5 Parabolic 3D Cascading Water-Pour Arcs + Sparkling Droplets & Splash Foam Cushions from Apex Ống Bương Tubes!
            Color32 colFoamCrest = GhibliMeshBuilder.Hex("#f4fefe");
            float[] pourDegs = { -22f, -10f, 2f, 13f, 24f };
            for (int pa = 0; pa < pourDegs.Length; pa++)
            {
                float aRad = pourDegs[pa] * Mathf.Deg2Rad;
                float mouthY = Mathf.Cos(aRad) * (radiusM - 0.04f) + 0.06f;
                float mouthZ = Mathf.Sin(aRad) * (radiusM - 0.04f) * 0.56f + 0.08f;
                float catchZ = Mathf.Clamp(mouthZ + 0.04f, -0.78f, 0.92f);
                Vector3 pStart = WP(0.34f, mouthY, mouthZ);
                Vector3 pEnd   = WP(0.66f, headerY + 0.11f, catchZ);
                Vector3[] arcPts = new Vector3[5];
                for (int s = 0; s < 5; s++)
                {
                    float u = s / 4f;
                    Vector3 lin = Vector3.Lerp(pStart, pEnd, u);
                    lin.y += Mathf.Sin(u * Mathf.PI) * 0.14f;
                    arcPts[s] = lin;
                }
                b.AddTubeAlongPolyline(arcPts, 0.036f, 0.050f, 6, colFoamCrest, ColJadeStream);
                // Frothy white-turquoise splash foam cushion & sunlit water droplets where each stream strikes the bamboo trough
                b.AddGouacheSphere(pEnd + Vector3.up * 0.02f, new Vector3(0.085f, 0.042f, 0.095f), 4, 7, ColJadeStream, colFoamCrest, rot);
                b.AddGouacheSphere(arcPts[2] + rot * new Vector3(0.03f, 0.05f, (pa % 2 == 0 ? 0.04f : -0.04f)), new Vector3(0.026f, 0.030f, 0.026f), 4, 6, ColJadeStream, colFoamCrest);
            }
            // Broad shimmering water curtain veil uniting the central apex pour
            b.AddRibbonQuad(
                WP(0.36f, radiusM + 0.02f, -0.34f), WP(0.36f, radiusM + 0.02f, 0.50f),
                WP(0.65f, headerY + 0.11f,  0.48f), WP(0.65f, headerY + 0.11f, -0.30f),
                colFoamCrest, colFoamCrest, ColJadeStream, ColJadeStream,
                Vector2.zero, Vector2.right, Vector2.one, Vector2.up, rot * new Vector3(0.7f, 0.7f, 0f).normalized);

            // 4. Two-Stage Sloped Shoreward Split-Bamboo Irrigation Aqueduct Flume (máng nước dẫn ruộng) + Shoreward-Raked Bents!
            Vector3 f1Start = WP(0.80f, headerY - 0.02f, 0.16f);
            Vector3 f1End   = WP(4.32f, headerY - 0.66f, 0.34f);
            Vector3 f2Start = WP(4.24f, headerY - 0.86f, 0.34f);
            Vector3 f2End   = WP(7.78f, headerY - 1.44f, 0.52f);

            void AddBambooOpenFlumeSpan(Vector3 a, Vector3 bEnd)
            {
                Vector3 dir = bEnd - a;
                float len = dir.magnitude;
                Quaternion spanRot = Quaternion.LookRotation(dir.normalized, Vector3.up);
                Vector3 mid = (a + bEnd) * 0.5f;
                b.AddBox(mid, new Vector3(0.28f, 0.08f, len), ColBambooJade, spanRot);
                b.AddBox(mid + spanRot * new Vector3(-0.12f, 0.08f, 0f), new Vector3(0.05f, 0.14f, len), ColBambooWall, spanRot);
                b.AddBox(mid + spanRot * new Vector3( 0.12f, 0.08f, 0f), new Vector3(0.05f, 0.14f, len), ColBambooWall, spanRot);
                b.AddBox(mid + spanRot * new Vector3( 0.00f, 0.06f, 0f), new Vector3(0.18f, 0.04f, len - 0.06f), ColJadeStream, spanRot);
                for (int n = 1; n <= 3; n++)
                {
                    Vector3 np = Vector3.Lerp(a, bEnd, n / 4f);
                    b.AddTorusRing(np, 0.155f, 0.022f, 8, 5, ColRattanCord, spanRot * Quaternion.Euler(90f, 0f, 0f));
                }
            }

            AddBambooOpenFlumeSpan(f1Start, f1End);
            AddBambooOpenFlumeSpan(f2Start, f2End);
            // Parabolic cascading water-pour arc & foam cushion between Stage 1 spout and Stage 2 flume!
            b.AddTubeAlongPolyline(
                new[]
                {
                    f1End + rot * new Vector3(-0.04f, 0.05f, 0f),
                    Vector3.Lerp(f1End, f2Start, 0.5f) + rot * new Vector3(0.08f, 0.06f, 0f),
                    f2Start + rot * new Vector3(0.10f, 0.05f, 0f)
                },
                0.044f, 0.052f, 6, colFoamCrest, ColJadeStream);
            b.AddGouacheSphere(f2Start + rot * new Vector3(0.10f, 0.07f, 0f), new Vector3(0.08f, 0.04f, 0.08f), 4, 7, ColJadeStream, colFoamCrest, rot);

            // 2 Cross-Braced Shoreward-Raked Bamboo & Dark-Timber X-Trestle Bents plunging -9.5m into the riverbank!
            (float bx, float topY, float bz)[] flumeBents =
            {
                (3.95f, headerY - 0.60f, 0.32f),
                (7.05f, headerY - 1.32f, 0.48f)
            };
            foreach (var fb in flumeBents)
            {
                b.AddTubeAlongPolyline(new[] { WP(fb.bx + 0.85f, -9.5f, fb.bz - 0.52f), WP(fb.bx, fb.topY + 0.16f, fb.bz + 0.14f) }, 0.085f, 0.062f, 6, ColDarkTimber, ColBambooJade);
                b.AddTubeAlongPolyline(new[] { WP(fb.bx + 0.85f, -9.5f, fb.bz + 0.52f), WP(fb.bx, fb.topY + 0.16f, fb.bz - 0.14f) }, 0.085f, 0.062f, 6, ColDarkTimber, ColBambooJade);
                // Shoreward-raked bamboo diagonal raker brace anchoring bent into +X bank
                b.AddTubeAlongPolyline(new[] { WP(fb.bx + 2.15f, -9.5f, fb.bz), WP(fb.bx + 0.04f, fb.topY - 0.08f, fb.bz) }, 0.072f, 0.056f, 5, ColBambooWall, ColBambooJade);
                b.AddBox(WP(fb.bx + 0.18f, fb.topY - 0.85f, fb.bz), new Vector3(0.07f, 0.07f, 0.62f), ColBambooWall, rot);
                b.AddTorusRing(WP(fb.bx, fb.topY - 0.06f, fb.bz), 0.12f, 0.024f, 8, 5, ColRattanCord, rot * Quaternion.Euler(0f, 0f, 90f));
            }

            // Slim 0.88m Warm-Timber & Bamboo Shoreline Receiving Crib Basin (bể gỗ chia nước) on 4 deep -9.5m timber posts + pour arc!
            float cribTopY = headerY - 1.46f;
            foreach (float cx in new[] { -0.36f, 0.36f })
            {
                foreach (float cz in new[] { -0.36f, 0.36f })
                {
                    b.AddCylinderY(WP(7.92f + cx, -9.5f, 0.54f + cz), cribTopY + 0.16f + 9.5f, 0.068f, 0.056f, 6, ColDarkTimber, rot);
                }
            }
            b.AddBox(WP(7.92f, cribTopY - 0.16f, 0.54f), new Vector3(0.88f, 0.08f, 0.88f), ColWarmTimber, rot);
            b.AddBox(WP(7.92f, cribTopY - 0.02f, 0.54f - 0.40f), new Vector3(0.88f, 0.26f, 0.08f), ColWarmTimber, rot);
            b.AddBox(WP(7.92f, cribTopY - 0.02f, 0.54f + 0.40f), new Vector3(0.88f, 0.26f, 0.08f), ColWarmTimber, rot);
            b.AddBox(WP(7.92f - 0.40f, cribTopY - 0.02f, 0.54f), new Vector3(0.08f, 0.26f, 0.72f), ColWarmTimber, rot);
            b.AddBox(WP(7.92f + 0.40f, cribTopY - 0.02f, 0.54f), new Vector3(0.08f, 0.26f, 0.72f), ColWarmTimber, rot);
            b.AddBox(WP(7.92f, cribTopY + 0.13f, 0.54f - 0.40f), new Vector3(0.90f, 0.05f, 0.09f), ColBambooJade, rot);
            b.AddBox(WP(7.92f, cribTopY + 0.13f, 0.54f + 0.40f), new Vector3(0.90f, 0.05f, 0.09f), ColBambooJade, rot);
            b.AddBox(WP(7.92f, cribTopY + 0.02f, 0.54f), new Vector3(0.72f, 0.06f, 0.72f), ColJadeStream, rot);
            b.AddTubeAlongPolyline(
                new[] { f2End + rot * new Vector3(-0.04f, 0.05f, 0f), WP(7.92f, cribTopY + 0.05f, 0.54f) },
                0.042f, 0.055f, 6, colFoamCrest, ColJadeStream);
            b.AddGouacheSphere(WP(7.92f, cribTopY + 0.06f, 0.54f), new Vector3(0.11f, 0.04f, 0.11f), 4, 7, ColJadeStream, colFoamCrest, rot);

            // Hanging woven-bamboo riverside lantern with conical rain hat on apex gantry!
            Vector3 lanternPos = WP(0.88f, radiusM + 0.08f, 1.18f);
            b.AddBox(WP(0.88f, radiusM + 0.32f, 1.04f), new Vector3(0.08f, 0.08f, 0.42f), ColDarkTimber, rot);
            b.AddCylinderY(lanternPos - Vector3.up * 0.24f, 0.32f, 0.15f, 0.15f, 8, ColLanternBulb, rot);
            b.AddCylinderY(lanternPos + Vector3.up * 0.08f, 0.14f, 0.24f, 0.02f, 8, ColPalmThatch, rot);
        }

        // =====================================================================
        // 7. FLOATING AQUACULTURE VILLAGES, HÀO NAM CRUISERS, SCOOTERS & ROTOR
        // =====================================================================

        private static void AppendRescueLifebuoy(GhibliMeshBuilder b, Vector3 center, Quaternion ringRot, float majorR = 0.30f, float tubeR = 0.082f)
        {
            b.AddTorusRing(center, majorR, tubeR, 14, 8, ColLifebuoyOrange, ringRot);
            for (int q = 0; q < 4; q++)
            {
                Quaternion bandRot = ringRot * Quaternion.Euler(0f, q * 90f - 10f, 0f);
                b.AddTorusRing(center, majorR, tubeR * 1.07f, 3, 7, ColCreamMarking, bandRot, arcRadians: 0.34f);
            }
        }

        private static void AppendRubberTireFender(GhibliMeshBuilder b, Vector3 center, Quaternion ringRot, float lanyardLenM = 0.44f)
        {
            b.AddTorusRing(center, 0.22f, 0.076f, 12, 7, ColRubberTire, ringRot);
            b.AddTorusRing(center, 0.15f, 0.022f, 10, 5, ColSteelDark, ringRot);
            b.AddCylinderY(center + Vector3.up * 0.20f, lanyardLenM, 0.016f, 0.014f, 5, ColRattanCord);
        }

        private static void AppendHangingNomCaFishTrap(GhibliMeshBuilder b, Vector3 hookPos, float cordLenM = 0.26f)
        {
            b.AddCylinderY(hookPos - Vector3.up * cordLenM, cordLenM, 0.012f, 0.012f, 4, ColRattanCord);
            Vector3 baseOrigin = hookPos - Vector3.up * (cordLenM + 0.74f);
            b.AddLatheY(baseOrigin, ConicalFishTrapProfile, 10, ColBambooWall, ColSedgeDark);
            b.AddTorusRing(baseOrigin + Vector3.up * 0.04f, 0.238f, 0.018f, 10, 5, ColRattanCord);
            b.AddTorusRing(baseOrigin + Vector3.up * 0.34f, 0.178f, 0.016f, 10, 5, ColRattanCord);
            b.AddTorusRing(baseOrigin + Vector3.up * 0.68f, 0.082f, 0.015f, 8, 5, ColDaoCrimson);
        }

        private static void AppendNetLiftingWinchAFrame(GhibliMeshBuilder b, Vector3 baseCenter, Quaternion rot)
        {
            Vector3 WP(float x, float y, float z) => baseCenter + rot * new Vector3(x, y, z);

            // 4-Legged Dark-Teak Timber A-Frame Net-Lifting Winch (trục tời kéo lưới chữ A)
            foreach (float sx in new[] { -0.68f, 0.68f })
            {
                b.AddTubeAlongPolyline(new[] { WP(sx, 0f, -0.58f), WP(sx, 2.08f, 0f) }, 0.075f, 0.062f, 6, ColDarkTimber, ColWarmTimber);
                b.AddTubeAlongPolyline(new[] { WP(sx, 0f,  0.58f), WP(sx, 2.08f, 0f) }, 0.075f, 0.062f, 6, ColDarkTimber, ColWarmTimber);
                b.AddTorusRing(WP(sx, 1.98f, 0f), 0.095f, 0.022f, 8, 5, ColRattanCord, rot * Quaternion.Euler(0f, 0f, 90f));
                b.AddBox(WP(sx, 1.28f, 0f), new Vector3(0.14f, 0.16f, 0.28f), ColDarkTimber, rot);
            }
            // Top ridge beam + horizontal bamboo/hardwood rope drum + coiled hawser wraps + wrought-iron hand crank!
            b.AddBox(WP(0f, 2.10f, 0f), new Vector3(1.68f, 0.10f, 0.12f), ColDarkTimber, rot);
            b.AddCylinderY(WP(-0.76f, 1.28f, 0f), 1.52f, 0.055f, 0.055f, 6, ColSteelDark, rot * Quaternion.Euler(0f, 0f, -90f));
            b.AddCylinderY(WP(-0.56f, 1.28f, 0f), 1.12f, 0.145f, 0.145f, 9, ColWarmTimber, rot * Quaternion.Euler(0f, 0f, -90f));
            for (int c = -2; c <= 2; c++)
            {
                b.AddTorusRing(WP(c * 0.18f, 1.28f, 0f), 0.152f, 0.022f, 10, 5, ColRattanCord, rot * Quaternion.Euler(0f, 0f, 90f));
            }
            // L-shaped iron hand crank on +X end + taut net-haul lines descending to cage corners
            b.AddTubeAlongPolyline(new[] { WP(0.76f, 1.28f, 0f), WP(0.84f, 1.02f, 0.22f), WP(0.98f, 1.02f, 0.22f) }, 0.026f, 0.024f, 5, ColSteelDark, ColWarmTimber);
            b.AddCylinderY(WP(-0.26f, -0.32f, -0.14f), 1.62f, 0.015f, 0.015f, 4, ColRattanCord, rot);
            b.AddCylinderY(WP( 0.26f, -0.32f,  0.14f), 1.62f, 0.015f, 0.015f, 4, ColRattanCord, rot);
        }

        public static Mesh BuildFloatingVillageMesh(bool includeSecondWing)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // 1. 6 Open-Water Square Fish Cages (3x2 grid) Framed by Warm-Timber Catwalks on Moulded Blue HDPE Pontoon Barrels
            const float deckY = 0.36f;
            float[] rowZs = { -5.2f, 0.0f, 5.2f };
            float[] colXs = { -7.8f, -2.6f, 2.6f, 7.8f };

            foreach (float rz in rowZs)
            {
                b.AddBox(new Vector3(0f, deckY, rz), new Vector3(16.8f, 0.16f, 1.08f), ColWarmTimber);
                b.AddBox(new Vector3(0f, deckY - 0.11f, rz), new Vector3(16.6f, 0.10f, 0.84f), ColSteelGalv);
                // Articulated cross-laid weathered hardwood catwalk planks (ván gỗ mặt cầu bè) + side toe-curbs!
                for (int pl = 0; pl < 28; pl++)
                {
                    float px = Mathf.Lerp(-8.22f, 8.22f, (pl + 0.5f) / 28f);
                    Color32 pCol = (pl % 3 == 0) ? ColDarkTimber : ((pl % 2 == 0) ? ColBambooWall : ColWarmTimber);
                    b.AddBox(new Vector3(px, deckY + 0.092f, rz), new Vector3(0.50f, 0.028f, 1.04f), pCol);
                }
                for (int d = -3; d <= 3; d++)
                {
                    Vector3 bPos = new Vector3(d * 2.45f - 0.5f, 0.02f, rz);
                    b.AddCylinderY(bPos, 1.02f, 0.32f, 0.32f, 9, ColPontoonBlue, Quaternion.Euler(0f, 0f, -90f));
                    b.AddTorusRing(bPos + new Vector3(0.25f, 0f, 0f), 0.325f, 0.020f, 9, 5, ColSteelDark, Quaternion.Euler(0f, 0f, 90f));
                    b.AddTorusRing(bPos + new Vector3(0.75f, 0f, 0f), 0.325f, 0.020f, 9, 5, ColSteelDark, Quaternion.Euler(0f, 0f, 90f));
                }
            }
            foreach (float cx in colXs)
            {
                b.AddBox(new Vector3(cx, deckY, 0f), new Vector3(1.08f, 0.16f, 11.48f), ColWarmTimber);
                b.AddBox(new Vector3(cx, deckY - 0.11f, 0f), new Vector3(0.84f, 0.10f, 11.30f), ColSteelGalv);
                for (int pl = 0; pl < 18; pl++)
                {
                    float pz = Mathf.Lerp(-4.55f, 4.55f, (pl + 0.5f) / 18f);
                    if (Mathf.Abs(pz) < 0.58f) continue;
                    Color32 pCol = (pl % 3 == 0) ? ColDarkTimber : ((pl % 2 == 0) ? ColBambooWall : ColWarmTimber);
                    b.AddBox(new Vector3(cx, deckY + 0.092f, pz), new Vector3(1.04f, 0.028f, 0.44f), pCol);
                }
                for (int d = -1; d <= 1; d += 2)
                {
                    b.AddCylinderY(new Vector3(cx, 0.02f, d * 2.6f - 0.45f), 0.96f, 0.30f, 0.30f, 9, ColPontoonBlue, Quaternion.Euler(90f, 0f, 0f));
                }
            }

            // 2. 6 Submerged Dark-Olive Aquaculture Mesh Net Cages + Galvanized Net-Tie Collar Pipes!
            for (int r = 0; r < 2; r++)
            {
                float cz = -2.6f + r * 5.2f;
                for (int c = 0; c < 3; c++)
                {
                    float cx = -5.2f + c * 5.2f;
                    b.AddFrustumBox(new Vector3(cx, -2.8f, cz), new Vector2(3.70f, 3.70f), new Vector2(3.96f, 3.96f), 3.14f, ColNetOlive, ColNetOlive, capTop: false);
                    // Galvanized top net-collar pipe frame & corner stanchions inside each cage well
                    b.AddBox(new Vector3(cx, deckY + 0.18f, cz - 1.96f), new Vector3(3.98f, 0.05f, 0.05f), ColSteelGalv);
                    b.AddBox(new Vector3(cx, deckY + 0.18f, cz + 1.96f), new Vector3(3.98f, 0.05f, 0.05f), ColSteelGalv);
                    b.AddBox(new Vector3(cx - 1.96f, deckY + 0.18f, cz), new Vector3(0.05f, 0.05f, 3.98f), ColSteelGalv);
                    b.AddBox(new Vector3(cx + 1.96f, deckY + 0.18f, cz), new Vector3(0.05f, 0.05f, 3.98f), ColSteelGalv);
                }
            }

            // 3. Lashed Golden-Bamboo Perimeter Safety Rails, 8 Rubber Tire Gunwale Fenders & 3 Orange Rescue Lifebuoys!
            foreach (float sideX in new[] { -8.24f, 8.24f })
            {
                b.AddBox(new Vector3(sideX, deckY + 0.78f, 0f), new Vector3(0.07f, 0.07f, 11.35f), ColBambooJade);
                b.AddBox(new Vector3(sideX, deckY + 0.42f, 0f), new Vector3(0.05f, 0.05f, 11.35f), ColBambooWall);
                for (int p = -2; p <= 2; p++)
                {
                    b.AddCylinderY(new Vector3(sideX, deckY, p * 2.6f), 0.86f, 0.045f, 0.042f, 6, ColDarkTimber);
                }
            }
            // Front docking catwalk rails leaving a central boat-boarding opening + tall solar catwalk mast lantern
            b.AddBox(new Vector3(-5.2f, deckY + 0.78f, 5.66f), new Vector3(5.6f, 0.07f, 0.07f), ColBambooJade);
            b.AddBox(new Vector3( 5.2f, deckY + 0.78f, 5.66f), new Vector3(5.6f, 0.07f, 0.07f), ColBambooJade);
            b.AddCylinderY(new Vector3(-8.15f, deckY, 5.55f), 2.75f, 0.055f, 0.045f, 6, ColDarkTimber);
            b.AddCylinderY(new Vector3(-8.15f, deckY + 2.48f, 5.55f), 0.34f, 0.15f, 0.15f, 8, ColLanternBulb);

            // 8 Hollow Toroidal Rubber Tire Gunwale Fenders along boat-docking perimeter (+Z & +X)
            foreach (float fx in new[] { -6.4f, -2.8f, 2.8f, 6.4f })
            {
                AppendRubberTireFender(b, new Vector3(fx, 0.20f, 5.80f), Quaternion.Euler(90f, 0f, 0f), lanyardLenM: 0.34f);
            }
            foreach (float fz in new[] { -3.8f, -1.2f, 1.4f, 4.0f })
            {
                AppendRubberTireFender(b, new Vector3(8.40f, 0.20f, fz), Quaternion.Euler(0f, 0f, 90f), lanyardLenM: 0.34f);
            }

            // 3 Plump 3D Safety-Orange Rescue Lifebuoys with White Reflective Grab-Bands on Catwalk Racks!
            AppendRescueLifebuoy(b, new Vector3(-3.6f, deckY + 0.58f, 5.74f), Quaternion.Euler(90f, 0f, 0f));
            AppendRescueLifebuoy(b, new Vector3( 8.32f, deckY + 0.58f, -2.6f), Quaternion.Euler(0f, 0f, 90f));

            // 4. 2 Articulated Timber A-Frame Net-Lifting Winches (trục tời kéo lưới) + Lidded Fish-Feed Barrels & Woven Basket!
            AppendNetLiftingWinchAFrame(b, new Vector3(5.2f, deckY + 0.06f, 5.18f), Quaternion.identity);
            AppendNetLiftingWinchAFrame(b, new Vector3(7.8f, deckY + 0.06f, 2.60f), Quaternion.Euler(0f, 90f, 0f));
            b.AddCylinderY(new Vector3(2.55f, deckY + 0.06f, 5.15f), 0.72f, 0.24f, 0.25f, 9, ColPontoonBlue);
            b.AddCylinderY(new Vector3(2.55f, deckY + 0.76f, 5.15f), 0.06f, 0.26f, 0.26f, 9, ColDarkTimber);
            b.AddCylinderY(new Vector3(3.12f, deckY + 0.06f, 5.22f), 0.64f, 0.22f, 0.23f, 9, ColPontoonBlue);
            b.AddWovenBambooTray(new Vector3(1.85f, deckY + 0.10f, 5.12f), 0.38f, 0.09f, 10, ColSedgeLight, ColSedgeDark, ColRattanCord);

            // 5. Floating Tày Dining Pavilion ('Ẩm Thực Làng Chài') + Extended Open-Air Waterside Dining Veranda!
            Vector3 housePos = new Vector3(-4.6f, deckY, -8.9f);
            // Expanded buoyant raft deck (11.6m x 8.8m) supporting rear kitchen/cabin + open front dining veranda (z = +1.8..+4.2)
            b.AddBox(housePos + new Vector3(0f, -0.04f, 0.65f), new Vector3(11.6f, 0.22f, 8.8f), ColWarmTimber);
            for (int px = -2; px <= 2; px++)
            {
                b.AddCylinderY(housePos + new Vector3(px * 2.2f, -0.34f, -2.5f), 1.35f, 0.34f, 0.34f, 9, ColPontoonBlue, Quaternion.Euler(90f, 0f, 0f));
                b.AddCylinderY(housePos + new Vector3(px * 2.2f, -0.34f,  0.6f), 1.35f, 0.34f, 0.34f, 9, ColPontoonBlue, Quaternion.Euler(90f, 0f, 0f));
                b.AddCylinderY(housePos + new Vector3(px * 2.2f, -0.34f,  3.1f), 1.25f, 0.32f, 0.32f, 9, ColPontoonBlue, Quaternion.Euler(90f, 0f, 0f));
            }

            // Cabin walls, warm timber wainscot & glowing amber windows
            b.AddBox(housePos + new Vector3(0f, 1.48f, -0.85f), new Vector3(8.6f, 2.75f, 4.8f), ColBambooWall);
            b.AddBox(housePos + new Vector3(0f, 0.62f, -0.85f), new Vector3(8.75f, 0.95f, 4.95f), ColWarmTimber);
            b.AddBox(housePos + new Vector3(-2.1f, 1.62f, 1.58f), new Vector3(2.0f, 1.12f, 0.14f), ColAmberWindow);
            b.AddBox(housePos + new Vector3( 2.1f, 1.62f, 1.58f), new Vector3(2.0f, 1.12f, 0.14f), ColAmberWindow);
            b.AddBox(housePos + new Vector3( 0.0f, 1.24f, 1.58f), new Vector3(1.22f, 2.05f, 0.15f), ColAmberWindow);

            // Open-air floating dining veranda columns, low bamboo balustrade, 3 sedge mats, low dining tables & 12 stools!
            foreach (float vx in new[] { -5.2f, -1.8f, 1.8f, 5.2f })
            {
                b.AddCylinderY(housePos + new Vector3(vx, 0.05f, 4.65f), 2.58f, 0.095f, 0.085f, 7, ColDarkTimber);
            }
            b.AddBox(housePos + new Vector3(0f, 2.58f, 4.65f), new Vector3(11.2f, 0.14f, 0.16f), ColDarkTimber);
            b.AddBox(housePos + new Vector3(-3.6f, 0.62f, 4.78f), new Vector3(3.6f, 0.07f, 0.07f), ColBambooJade);
            b.AddBox(housePos + new Vector3( 3.6f, 0.62f, 4.78f), new Vector3(3.6f, 0.07f, 0.07f), ColBambooJade);
            AppendRescueLifebuoy(b, housePos + new Vector3(-5.32f, 1.18f, 3.2f), Quaternion.Euler(0f, 0f, 90f), 0.28f, 0.075f);

            foreach (float tx in new[] { -3.35f, 0.0f, 3.35f })
            {
                Vector3 tCenter = housePos + new Vector3(tx, 0.09f, 3.18f);
                // Checkered chiếu cói sedge mat + low warm-timber dining table + 4 round rattan/timber stools + hotpot & tea cups!
                b.AddCheckeredSedgeMat(tCenter, 2.25f, 1.68f, 6, 4, ColSedgeLight, ColSedgeDark, ColDaoCrimson);
                b.AddBox(tCenter + new Vector3(0f, 0.30f, 0f), new Vector3(1.18f, 0.07f, 0.74f), ColWarmTimber);
                foreach (float lx in new[] { -0.48f, 0.48f })
                    foreach (float lz in new[] { -0.28f, 0.28f })
                        b.AddBox(tCenter + new Vector3(lx, 0.15f, lz), new Vector3(0.07f, 0.28f, 0.07f), ColDarkTimber);

                // Clay river-fish hotpot bowl + teapot & 4 celadon cups on table
                b.AddCylinderY(tCenter + new Vector3(-0.12f, 0.34f, 0f), 0.13f, 0.14f, 0.17f, 8, ColTerracottaDark);
                b.AddCylinderY(tCenter + new Vector3( 0.26f, 0.34f, 0.05f), 0.11f, 0.065f, 0.045f, 7, ColEarthenJar);
                foreach ((float sx, float sz) in new[] { (-0.82f, 0f), (0.82f, 0f), (0f, -0.62f), (0f, 0.62f) })
                {
                    b.AddCylinderY(tCenter + new Vector3(sx, 0.02f, sz), 0.19f, 0.18f, 0.20f, 8, ColWarmTimber);
                    b.AddTorusRing(tCenter + new Vector3(sx, 0.19f, sz), 0.18f, 0.022f, 8, 5, ColSedgeDark);
                    b.AddCylinderY(tCenter + new Vector3(sx * 0.42f, 0.34f, sz * 0.36f), 0.05f, 0.032f, 0.028f, 6, ColCeladonCup);
                }
            }

            // Main hipped roof + projecting veranda eave canopy (with exposed rafters & fascia from AddHippedRoof!)
            Color32 mainFloatingRoofCol = includeSecondWing ? ColTerracotta : ColPalmThatch;
            b.AddHippedRoof(housePos + new Vector3(0f, 2.82f, 0.45f), 11.8f, 2.45f, 9.6f, 0.56f, mainFloatingRoofCol, ColDarkTimber);
            if (!includeSecondWing)
            {
                b.AddHippedRoof(housePos + new Vector3(0f, 3.62f, 0.15f), 8.2f, 1.75f, 6.4f, 0.66f, ColPalmThatchDark, ColDarkTimber);
            }

            // Hand-painted 'ẨM THỰC LÀNG CHÀI' fascia signboard + glowing corner lanterns + 5 Hanging Conical Nơm Cá Fish Traps!
            b.AddBox(housePos + new Vector3(0f, 2.74f, 4.92f), new Vector3(4.35f, 0.68f, 0.12f), ColTayIndigo);
            b.AddBox(housePos + new Vector3(0f, 2.74f, 4.99f), new Vector3(4.05f, 0.48f, 0.04f), ColCreamMarking);
            AppendSignboardReliefText(b, housePos + new Vector3(0f, 2.73f, 5.01f), Quaternion.identity, "LÀNG CHÀI", 3.45f, 0.28f, 0.038f, ColTayIndigo);
            b.AddCylinderY(housePos + new Vector3(-4.95f, 2.22f, 4.78f), 0.38f, 0.16f, 0.17f, 8, ColLanternBulb);
            b.AddCylinderY(housePos + new Vector3( 4.95f, 2.22f, 4.78f), 0.38f, 0.16f, 0.17f, 8, ColLanternBulb);

            AppendHangingNomCaFishTrap(b, housePos + new Vector3(-4.35f, 2.54f, 4.66f), cordLenM: 0.22f);
            AppendHangingNomCaFishTrap(b, housePos + new Vector3(-3.55f, 2.54f, 4.66f), cordLenM: 0.38f);
            AppendHangingNomCaFishTrap(b, housePos + new Vector3( 3.45f, 2.54f, 4.66f), cordLenM: 0.32f);
            AppendHangingNomCaFishTrap(b, housePos + new Vector3( 4.25f, 2.54f, 4.66f), cordLenM: 0.18f);
            AppendHangingNomCaFishTrap(b, housePos + new Vector3( 5.15f, 2.54f, 2.40f), cordLenM: 0.26f);

            // Coiled hemp mooring hawser on raft corner
            for (int c = 0; c < 3; c++)
            {
                b.AddTorusRing(housePos + new Vector3(4.85f, 0.10f + c * 0.035f, 4.25f), 0.26f - c * 0.05f, 0.028f, 9, 5, ColRattanCord);
            }

            // Cleated Timber Plank Bridge Walkway uniting 'Ẩm Thực Làng Chài' Dining Raft cleanly with the Fish-Cage Catwalks!
            b.AddBox(new Vector3(-4.6f, deckY + 0.08f, -4.65f), new Vector3(1.88f, 0.10f, 1.35f), ColDarkTimber);
            for (int bp = 0; bp < 5; bp++)
            {
                float bz = Mathf.Lerp(-5.18f, -4.12f, (bp + 0.5f) / 5f);
                b.AddBox(new Vector3(-4.6f, deckY + 0.145f, bz), new Vector3(1.84f, 0.032f, 0.18f), (bp % 2 == 0) ? ColWarmTimber : ColBambooWall);
            }
            foreach (float side in new[] { -0.90f, 0.90f })
            {
                b.AddBox(new Vector3(-4.6f + side, deckY + 0.68f, -4.65f), new Vector3(0.06f, 0.06f, 1.35f), ColBambooJade);
            }

            // Potted Flowering Bougainvillea & Marigold Planters on the Floating Veranda & Catwalk Corners!
            (Vector3 potPos, Color32 flColA, Color32 flColB)[] raftPlanters =
            {
                (housePos + new Vector3(-4.85f, 0.08f, 4.35f), ColMadderRose,   ColDaoCrimson),
                (housePos + new Vector3(-1.85f, 0.08f, 4.65f), ColTurmericGold, ColMaizeDeep),
                (housePos + new Vector3( 1.85f, 0.08f, 4.65f), ColMadderRose,   ColOrchidBlush),
                (housePos + new Vector3( 4.85f, 0.08f, 4.35f), ColTurmericGold, ColDaoCrimson),
                (new Vector3(-7.65f, deckY + 0.08f, 5.15f),    ColDaoCrimson,   ColMadderRose),
                (new Vector3( 7.65f, deckY + 0.08f, 5.15f),    ColTurmericGold, ColOrchidBlush)
            };
            for (int rp = 0; rp < raftPlanters.Length; rp++)
            {
                var pt = raftPlanters[rp];
                b.AddCylinderY(pt.potPos, 0.36f, 0.22f, 0.28f, 8, ColTerracotta, Quaternion.identity);
                b.AddTorusRing(pt.potPos + Vector3.up * 0.35f, 0.28f, 0.018f, 8, 4, ColTerracottaDark);
                b.AddOrganicFoliagePuff(pt.potPos + Vector3.up * 0.44f, pt.potPos, new Vector3(0.32f, 0.22f, 0.32f), 3, 6, ColMeadowCrown, 0.10f, rp + 1.4f);
                b.AddGouacheSphere(pt.potPos + new Vector3(-0.08f, 0.58f,  0.06f), new Vector3(0.11f, 0.08f, 0.11f), 3, 5, pt.flColA, pt.flColB);
                b.AddGouacheSphere(pt.potPos + new Vector3( 0.09f, 0.56f, -0.05f), new Vector3(0.10f, 0.07f, 0.10f), 3, 5, pt.flColB, pt.flColA);
            }

            // Bamboo Fishing-Net Drying Frame along West Catwalk (-X) Draped with Olive Gill-Nets, Cork Floats & Lead Sinkers!
            b.AddCylinderY(new Vector3(-8.12f, deckY + 0.06f, -4.15f), 2.15f, 0.048f, 0.040f, 6, ColBambooJade);
            b.AddCylinderY(new Vector3(-8.12f, deckY + 0.06f,  1.25f), 2.15f, 0.048f, 0.040f, 6, ColBambooJade);
            b.AddCylinderY(new Vector3(-8.12f, deckY + 2.12f, -4.35f), 5.80f, 0.036f, 0.036f, 6, ColBambooWall, Quaternion.Euler(90f, 0f, 0f));
            for (int np = 0; np < 2; np++)
            {
                float nz0 = -3.85f + np * 2.55f;
                float nz1 = nz0 + 2.25f;
                Vector3 h0 = new Vector3(-8.12f, deckY + 2.10f, nz0);
                Vector3 h1 = new Vector3(-8.12f, deckY + 2.10f, nz1);
                b.AddCatenaryWire(h0, h1, 0.16f, 0.020f, 6, ColRattanCord);
                // Draped aquaculture net curtain + orange/ivory cork floats along headline + dark lead weights on footrope!
                Vector3 netCenter = new Vector3(-8.12f, deckY + 1.36f, (nz0 + nz1) * 0.5f);
                b.AddBox(netCenter, new Vector3(0.030f, 1.24f, 2.12f), (np == 0) ? ColNetOlive : ColTayIndigo);
                for (int fl = 0; fl < 5; fl++)
                {
                    float fz = Mathf.Lerp(nz0 + 0.18f, nz1 - 0.18f, fl / 4f);
                    b.AddGouacheSphere(new Vector3(-8.12f, deckY + 2.02f, fz), new Vector3(0.038f, 0.028f, 0.048f), 3, 5, ColDaoCrimson, ColLifebuoyOrange);
                    b.AddCylinderY(new Vector3(-8.12f, deckY + 0.68f, fz), 0.05f, 0.016f, 0.016f, 5, ColSteelDark);
                }
            }

            // Fluttering Villager Laundry Clothesline (dây phơi quần áo làng chài) on Side Deck of Floating House!
            Vector3 lPoleA = housePos + new Vector3(-5.35f, 0.06f, -3.20f);
            Vector3 lPoleB = housePos + new Vector3(-5.35f, 0.06f,  1.20f);
            b.AddCylinderY(lPoleA, 2.18f, 0.042f, 0.036f, 6, ColBambooJade);
            b.AddCylinderY(lPoleB, 2.18f, 0.042f, 0.036f, 6, ColBambooJade);
            Vector3 lineTopA = lPoleA + Vector3.up * 2.08f;
            Vector3 lineTopB = lPoleB + Vector3.up * 2.08f;
            b.AddCatenaryWire(lineTopA, lineTopB, 0.22f, 0.014f, 7, ColRattanCord);
            (float u, float wZ, float hY, Color32 clothCol, bool hasSleeves)[] laundry =
            {
                (0.18f, 0.52f, 0.64f, ColTayIndigo,    true),
                (0.40f, 0.44f, 0.58f, ColBoatCream,    true),
                (0.62f, 0.48f, 0.72f, ColDaoCrimson,   false),
                (0.82f, 0.38f, 0.52f, ColTurmericGold, false)
            };
            foreach (var gm in laundry)
            {
                Vector3 hangPt = Vector3.Lerp(lineTopA, lineTopB, gm.u) - Vector3.up * (4f * 0.22f * gm.u * (1f - gm.u));
                Quaternion sway = Quaternion.Euler(0f, 0f, (gm.u > 0.5f) ? 8f : -7f);
                b.AddBox(hangPt - Vector3.up * (gm.hY * 0.5f + 0.02f), new Vector3(0.032f, gm.hY, gm.wZ), gm.clothCol, sway);
                if (gm.hasSleeves)
                {
                    b.AddBox(hangPt + new Vector3(0f, -0.14f, -gm.wZ * 0.62f), new Vector3(0.028f, 0.22f, 0.18f), gm.clothCol, sway * Quaternion.Euler(-18f, 0f, 0f));
                    b.AddBox(hangPt + new Vector3(0f, -0.14f,  gm.wZ * 0.62f), new Vector3(0.028f, 0.22f, 0.18f), gm.clothCol, sway * Quaternion.Euler( 18f, 0f, 0f));
                }
            }

            if (includeSecondWing)
            {
                Vector3 wing = new Vector3(5.2f, deckY, -8.6f);
                b.AddBox(wing + new Vector3(0f, -0.04f, 0.35f), new Vector3(6.6f, 0.20f, 6.4f), ColWarmTimber);
                // Articulated plank bridge connecting second wing to main cage catwalk & dining house!
                for (int wp = 0; wp < 5; wp++)
                {
                    float wz = Mathf.Lerp(-5.35f, -4.45f, (wp + 0.5f) / 5f);
                    b.AddBox(new Vector3(5.2f, deckY + 0.12f, wz), new Vector3(1.56f, 0.045f, 0.16f), (wp % 2 == 0) ? ColWarmTimber : ColBambooWall);
                }
                b.AddCylinderY(wing + new Vector3(-1.9f, -0.34f, -1.4f), 1.25f, 0.32f, 0.32f, 9, ColPontoonBlue, Quaternion.Euler(90f, 0f, 0f));
                b.AddCylinderY(wing + new Vector3( 1.9f, -0.34f, -1.4f), 1.25f, 0.32f, 0.32f, 9, ColPontoonBlue, Quaternion.Euler(90f, 0f, 0f));
                b.AddCylinderY(wing + new Vector3( 0.0f, -0.34f,  1.8f), 1.25f, 0.32f, 0.32f, 9, ColPontoonBlue, Quaternion.Euler(90f, 0f, 0f));
                b.AddBox(wing + new Vector3(0f, 1.28f, -0.3f), new Vector3(5.2f, 2.35f, 4.4f), ColBambooWall);
                b.AddBox(wing + new Vector3(0f, 0.52f, -0.3f), new Vector3(5.35f, 0.82f, 4.55f), ColWarmTimber);
                b.AddBox(wing + new Vector3(0f, 1.38f, 1.94f), new Vector3(1.85f, 0.95f, 0.14f), ColAmberWindow);
                b.AddHippedRoof(wing + new Vector3(0f, 2.42f, 0.15f), 7.0f, 1.88f, 6.4f, 0.52f, ColPalmThatch, ColDarkTimber);
                b.AddPalmThatchEaveFringe(wing + new Vector3(-3.45f, 2.45f, 3.32f), wing + new Vector3(3.45f, 2.45f, 3.32f), Vector3.forward, 0.24f, 0.16f, 16, ColSedgeLight, ColPalmThatchDark);
                AppendHangingNomCaFishTrap(b, wing + new Vector3(2.35f, 2.28f, 2.65f), cordLenM: 0.24f);

                // Articulated plank shore gangplank extending from -Z with cleated boards & twin glowing bamboo lanterns!
                b.AddBox(new Vector3(0f, deckY + 0.12f, -13.6f), new Vector3(1.52f, 0.14f, 4.2f), ColWarmTimber);
                for (int gp = 0; gp < 11; gp++)
                {
                    float gz = Mathf.Lerp(-15.5f, -11.7f, (gp + 0.5f) / 11f);
                    b.AddBox(new Vector3(0f, deckY + 0.205f, gz), new Vector3(1.48f, 0.030f, 0.28f), (gp % 2 == 0) ? ColBambooWall : ColDarkTimber);
                }
                foreach (float gx in new[] { -0.72f, 0.72f })
                {
                    b.AddBox(new Vector3(gx, deckY + 0.86f, -13.6f), new Vector3(0.06f, 0.06f, 4.2f), ColBambooJade);
                    b.AddCylinderY(new Vector3(gx, deckY + 0.12f, -15.4f), 0.95f, 0.05f, 0.045f, 6, ColDarkTimber);
                }
                b.AddCylinderY(new Vector3( 0.72f, deckY + 0.98f, -15.4f), 0.30f, 0.14f, 0.14f, 8, ColLanternBulb);
                b.AddCylinderY(new Vector3(-0.72f, deckY + 0.98f, -15.4f), 0.30f, 0.14f, 0.14f, 8, ColLanternBulb);
            }

            return b.ToMesh("FloatingFishVillage_Mesh");
        }

        public static (
            Vector3 worldPos,
            Quaternion rotation,
            Vector3 mooredCruiserPos,
            Quaternion mooredCruiserRot,
            Vector3 mooredSampanPos,
            Quaternion mooredSampanRot) GetHaoNamTouristPierPlacement(float reservoirWaterY = 92.0f)
        {
            // DEM & bathymetry verified shoreline straddle for Hào Nam Pier (+Z points NE into 92.0m reservoir water;
            // z = -8..-2m sits on 95.2..92.2m dry bank while z = 0..+16m floats over 1.8..3.1m deep reservoir water!)
            Vector3 pierPos = new Vector3(-259.11f, reservoirWaterY, 291.93f);
            Quaternion pierRot = Quaternion.Euler(0f, 33.4f, 0f);
            Vector3 cruiserPos = pierPos + pierRot * new Vector3(-2.40f, 0f, 10.65f);
            Quaternion cruiserRot = pierRot * Quaternion.Euler(0f, 90f, 0f);
            Vector3 sampanPos = pierPos + pierRot * new Vector3(9.85f, 0f, 6.20f);
            Quaternion sampanRot = pierRot * Quaternion.Euler(0f, 12f, 0f);
            return (pierPos, pierRot, cruiserPos, cruiserRot, sampanPos, sampanRot);
        }

        public static Mesh BuildHaoNamTouristPierMesh(float shorePlazaHeightM = 2.45f)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // Local frame: y = 0.00m is 92.0m reservoir water surface; -Z is upland shore bank; +Z extends out into reservoir water!
            // 1. Deep -6.0m Grounded Concrete Shore Slipway, Stepped Bank Entry & Anti-Slip Grooved Boat Ramp
            b.AddFrustumBox(
                new Vector3(0f, -6.0f, -5.2f),
                new Vector2(9.4f, 6.8f),
                new Vector2(8.8f, 6.2f),
                6.0f + shorePlazaHeightM,
                ColConcreteWaterline,
                ColConcreteSunlit);

            // 4-step stone/concrete shore entry stairs rising from plaza (z = -7.2m) to upland bank (z = -8.6m, y = +3.25m)
            for (int st = 0; st < 4; st++)
            {
                float sy = shorePlazaHeightM + (st + 1) * 0.20f;
                float sz = -7.38f - st * 0.34f;
                b.AddFrustumBox(
                    new Vector3(0f, -6.0f, sz),
                    new Vector2(8.2f, 0.42f),
                    new Vector2(7.8f, 0.38f),
                    6.0f + sy,
                    ColRiprapDark,
                    ColConcreteIvory);
            }
            // Plaza paving border & warm buff flagstones
            b.AddBox(new Vector3(0f, shorePlazaHeightM + 0.04f, -5.2f), new Vector3(8.6f, 0.10f, 4.1f), ColConcreteIvory);

            // Sloped concrete slipway wedge descending from plaza (z = -3.15m, y = shorePlazaHeightM) into water (z = +1.45m, y = -0.36m)
            const int rampSlices = 10;
            for (int rs = 0; rs < rampSlices; rs++)
            {
                float u0 = rs / (float)rampSlices;
                float u1 = (rs + 1) / (float)rampSlices;
                float um = (u0 + u1) * 0.5f;
                float zMid = Mathf.Lerp(-3.15f, 1.45f, um);
                float yTop = Mathf.Lerp(shorePlazaHeightM, -0.36f, um);
                float segD = (4.60f / rampSlices) + 0.04f;
                Color32 topCol = yTop > 0.18f ? ColConcreteSunlit : ColConcreteWaterline;
                b.AddFrustumBox(
                    new Vector3(0f, -6.0f, zMid),
                    new Vector2(8.6f, segD + 0.12f),
                    new Vector2(8.0f, segD),
                    Mathf.Max(0.4f, yTop + 6.0f),
                    ColConcreteWaterline,
                    topCol);

                // Transverse anti-slip concrete traction rib + side pedestrian steps along slipway edges
                float slopeDeg = Mathf.Atan2(shorePlazaHeightM + 0.36f, 4.60f) * Mathf.Rad2Deg;
                b.AddBox(new Vector3(0f, yTop + 0.03f, zMid), new Vector3(5.6f, 0.05f, 0.10f), ColConcreteWeathered, Quaternion.Euler(slopeDeg, 0f, 0f));
                foreach (float side in new[] { -1f, 1f })
                {
                    b.AddBox(new Vector3(side * 3.55f, yTop + 0.08f, zMid), new Vector3(0.86f, 0.14f, segD * 0.94f), ColBuffLimestone);
                    b.AddBox(new Vector3(side * 3.96f, yTop + 0.18f, zMid), new Vector3(0.16f, 0.14f, segD), (rs % 2 == 0) ? ColGantryYellow : ColConcreteIvory);
                }
            }

            // 2. Battered Stone Riprap Wing-Walls (x = +-4.75m, plunging to -6.0m) + Pierhead Stone Bollards & Post Lanterns!
            foreach (float side in new[] { -1f, 1f })
            {
                float wx = side * 4.65f;
                b.AddFrustumBox(
                    new Vector3(wx, -6.0f, -5.1f),
                    new Vector2(1.55f, 6.9f),
                    new Vector2(0.92f, 6.2f),
                    6.0f + shorePlazaHeightM + 0.62f,
                    ColRiprapDark,
                    ColRiprapStone);
                b.AddBox(new Vector3(wx, shorePlazaHeightM + 0.66f, -5.1f), new Vector3(1.02f, 0.12f, 6.25f), ColBuffLimestone);

                // Sloped waterside stone wing-wall flanking the slipway down to z = +1.25m
                b.AddFrustumBox(
                    new Vector3(wx, -6.0f, -0.85f),
                    new Vector2(1.50f, 4.5f),
                    new Vector2(0.88f, 4.1f),
                    6.0f + 1.28f,
                    ColRiprapDark,
                    ColMossStone);
                b.AddBox(new Vector3(wx, 1.32f, -0.85f), new Vector3(0.96f, 0.12f, 4.15f), ColBuffLimestone);

                // Waterside stone pierhead bollard + iron mooring ring + glowing harbor post lantern
                b.AddBox(new Vector3(wx, 1.62f, 0.98f), new Vector3(0.68f, 0.62f, 0.68f), ColBuffLimestone);
                b.AddTorusRing(new Vector3(wx - side * 0.36f, 0.92f, 0.98f), 0.13f, 0.026f, 9, 5, ColSteelDark, Quaternion.Euler(0f, 90f, 0f));
                b.AddCylinderY(new Vector3(wx, 1.92f, 0.98f), 0.92f, 0.055f, 0.045f, 6, ColSteelDark);
                b.AddGouacheSphere(new Vector3(wx, 2.94f, 0.98f), new Vector3(0.14f, 0.16f, 0.14f), 5, 8, ColLanternBulb, ColFestoonBulb);
                b.AddCylinderY(new Vector3(wx, 3.08f, 0.98f), 0.11f, 0.21f, 0.02f, 8, ColTerracottaDark);
            }

            // 3. Shoreline Ticket Kiosk Pavilion (6-column open Tày-Ghibli timber & terracotta hipped roof at z = -5.25m)
            float ky = shorePlazaHeightM + 0.08f;
            foreach (float px in new[] { -3.15f, -1.15f, 1.15f, 3.15f })
            {
                foreach (float pz in new[] { -6.75f, -3.75f })
                {
                    if (Mathf.Abs(px) < 2.0f && pz > -4.5f) continue; // Keep central boarding aisle wide open!
                    b.AddLatheY(new Vector3(px, ky, pz), StonePadProfile, 8, ColRiprapStone, ColBuffLimestone);
                    b.AddCylinderY(new Vector3(px, ky + 0.14f, pz), 2.76f, 0.125f, 0.110f, 7, ColDarkTimber);
                }
            }
            // Ticket counter booth on -X wing with warm amber clerk window, wooden counter ledge & route map board
            b.AddBox(new Vector3(-2.15f, ky + 0.56f, -5.25f), new Vector3(1.92f, 1.04f, 2.55f), ColWarmTimber);
            b.AddBox(new Vector3(-2.15f, ky + 1.56f, -5.25f), new Vector3(1.82f, 1.02f, 2.42f), ColBambooWall);
            b.AddBox(new Vector3(-1.21f, ky + 1.54f, -5.25f), new Vector3(0.10f, 0.72f, 1.38f), ColAmberWindow);
            b.AddBox(new Vector3(-1.12f, ky + 1.08f, -5.25f), new Vector3(0.32f, 0.07f, 1.72f), ColDarkTimber);

            // Slatted timber passenger bench + covered safety-orange life-jacket rack (6 sculpted vests!) on +X wing
            b.AddBox(new Vector3(2.18f, ky + 0.44f, -6.25f), new Vector3(1.86f, 0.08f, 0.52f), ColWarmTimber);
            b.AddBox(new Vector3(2.18f, ky + 0.78f, -6.48f), new Vector3(1.86f, 0.32f, 0.08f), ColDarkTimber);
            b.AddCylinderY(new Vector3(1.32f, ky + 0.06f, -4.35f), 1.68f, 0.035f, 0.035f, 6, ColSteelGalv);
            b.AddCylinderY(new Vector3(3.04f, ky + 0.06f, -4.35f), 1.68f, 0.035f, 0.035f, 6, ColSteelGalv);
            b.AddCylinderY(new Vector3(1.30f, ky + 1.58f, -4.35f), 1.76f, 0.028f, 0.028f, 6, ColSteelGalv, Quaternion.Euler(0f, 0f, -90f));
            b.AddBox(new Vector3(2.18f, ky + 1.76f, -4.35f), new Vector3(1.96f, 0.07f, 0.58f), ColPalmThatch);
            for (int lj = 0; lj < 6; lj++)
            {
                float vx = 1.52f + lj * 0.26f;
                b.AddBox(new Vector3(vx, ky + 1.26f, -4.35f), new Vector3(0.16f, 0.44f, 0.28f), ColLifebuoyOrange);
                b.AddBox(new Vector3(vx, ky + 1.28f, -4.35f), new Vector3(0.17f, 0.06f, 0.29f), ColCreamMarking);
            }

            // Hipped terracotta kiosk roof (with exposed bamboo rafters!) + upland-facing 'BẾN THUYỀN HÀO NAM' sign
            b.AddHippedRoof(new Vector3(0f, ky + 2.86f, -5.25f), 7.65f, 1.78f, 4.35f, 0.56f, ColTerracotta, ColDarkTimber);
            b.AddBox(new Vector3(0f, ky + 2.94f, -7.48f), new Vector3(3.92f, 0.62f, 0.12f), ColTayIndigo);
            b.AddBox(new Vector3(0f, ky + 2.94f, -7.55f), new Vector3(3.66f, 0.44f, 0.04f), ColCreamMarking);
            AppendSignboardReliefText(
                b,
                new Vector3(0f, ky + 2.93f, -7.57f),
                Quaternion.Euler(0f, 180f, 0f),
                "BẾN THUYỀN HÀO NAM",
                3.42f,
                0.22f,
                0.034f,
                ColTayIndigo);

            // 4. Hinged Steel-and-Timber Articulated Gangplank (z = +0.18m shore hinge -> z = +4.12m pontoon roller)
            const float pontoonDeckY = 0.38f;
            Vector3 gpStart = new Vector3(0f, 0.66f, 0.18f);
            Vector3 gpEnd   = new Vector3(0f, pontoonDeckY + 0.08f, 4.12f);
            Vector3 gpDelta = gpEnd - gpStart;
            float gpLen = gpDelta.magnitude;
            Quaternion gpRot = Quaternion.LookRotation(gpDelta.normalized, Vector3.up);
            Vector3 gpMid = (gpStart + gpEnd) * 0.5f;

            // Shore concrete hinge pedestal + twin galvanized hinge knuckles + pontoon steel roller drum
            b.AddBox(new Vector3(0f, 0.54f, 0.10f), new Vector3(2.24f, 0.24f, 0.46f), ColConcreteIvory);
            foreach (float hx in new[] { -0.78f, 0.78f })
            {
                b.AddCylinderY(new Vector3(hx - 0.12f, 0.66f, 0.18f), 0.24f, 0.085f, 0.085f, 8, ColSteelDark, Quaternion.Euler(0f, 0f, -90f));
                b.AddBox(gpMid + gpRot * new Vector3(hx, -0.04f, 0f), new Vector3(0.09f, 0.14f, gpLen), ColSteelGalv, gpRot);
                b.AddTubeAlongPolyline(
                    new[] { gpStart + new Vector3(hx, 0.92f, 0f), gpEnd + new Vector3(hx, 0.92f, 0f) },
                    0.032f, 0.032f, 6, ColSteelGalv, ColSteelGalv);
                b.AddTubeAlongPolyline(
                    new[] { gpStart + new Vector3(hx, 0.48f, 0f), gpEnd + new Vector3(hx, 0.48f, 0f) },
                    0.022f, 0.022f, 5, ColSteelGalv, ColSteelGalv);
                for (int gp = 0; gp <= 4; gp++)
                {
                    Vector3 stBase = Vector3.Lerp(gpStart, gpEnd, gp / 4f) + new Vector3(hx, 0.02f, 0f);
                    b.AddCylinderY(stBase, 0.92f, 0.026f, 0.026f, 5, ColSteelGalv);
                }
            }
            b.AddCylinderY(new Vector3(-0.92f, pontoonDeckY + 0.05f, 4.12f), 1.84f, 0.065f, 0.065f, 8, ColSteelDark, Quaternion.Euler(0f, 0f, -90f));
            b.AddBox(gpMid + gpRot * new Vector3(0f, 0.03f, 0f), new Vector3(1.72f, 0.07f, gpLen), ColWarmTimber, gpRot);
            for (int cl = 1; cl < 9; cl++)
            {
                Vector3 cp = Vector3.Lerp(gpStart, gpEnd, cl / 9f) + new Vector3(0f, 0.075f, 0f);
                b.AddBox(cp, new Vector3(1.62f, 0.035f, 0.065f), ColDarkTimber, gpRot);
            }

            // 5. 16.0m Floating Tourist Landing Pontoon (widthX = 16.0m, depthZ = 4.6m, centered at z = +6.20m, deckY = +0.38m)
            const float ponZ = 6.20f;
            b.AddBox(new Vector3(0f, pontoonDeckY - 0.11f, ponZ), new Vector3(15.90f, 0.12f, 4.46f), ColSteelGalv);
            b.AddBox(new Vector3(0f, pontoonDeckY, ponZ), new Vector3(16.00f, 0.14f, 4.60f), ColWarmTimber);
            b.AddBox(new Vector3(0f, pontoonDeckY + 0.04f, ponZ + 2.24f), new Vector3(16.04f, 0.10f, 0.16f), ColGantryYellow);

            // 24 Moulded Blue HDPE Pontoon Floats (3 rows x 8 barrels) strapped beneath galvanized stringers
            for (int bx = 0; bx < 8; bx++)
            {
                float fx = -6.80f + bx * 1.94f;
                foreach (float fz in new[] { ponZ - 1.65f, ponZ, ponZ + 1.65f })
                {
                    b.AddCylinderY(new Vector3(fx - 0.58f, 0.02f, fz), 1.16f, 0.33f, 0.33f, 9, ColPontoonBlue, Quaternion.Euler(0f, 0f, -90f));
                    b.AddTorusRing(new Vector3(fx - 0.28f, 0.02f, fz), 0.336f, 0.020f, 9, 5, ColSteelDark, Quaternion.Euler(0f, 0f, 90f));
                    b.AddTorusRing(new Vector3(fx + 0.28f, 0.02f, fz), 0.336f, 0.020f, 9, 5, ColSteelDark, Quaternion.Euler(0f, 0f, 90f));
                }
            }

            // Shore-side (-Z) safety guardrails leaving central gangplank gate + 6 twin-horn bollards + coiled hawsers
            foreach (float side in new[] { -1f, 1f })
            {
                b.AddBox(new Vector3(side * 4.55f, pontoonDeckY + 0.88f, ponZ - 2.18f), new Vector3(6.60f, 0.065f, 0.065f), ColSteelGalv);
                b.AddBox(new Vector3(side * 4.55f, pontoonDeckY + 0.46f, ponZ - 2.18f), new Vector3(6.60f, 0.045f, 0.045f), ColSteelGalv);
                for (int sp = 0; sp < 4; sp++)
                {
                    float sx = side * (1.35f + sp * 2.12f);
                    b.AddCylinderY(new Vector3(sx, pontoonDeckY + 0.06f, ponZ - 2.18f), 0.86f, 0.032f, 0.032f, 6, ColSteelGalv);
                }
            }
            foreach (float bolX in new[] { -7.1f, -3.6f, 0.0f, 3.6f, 7.1f })
            {
                b.AddBox(new Vector3(bolX, pontoonDeckY + 0.10f, ponZ + 2.02f), new Vector3(0.42f, 0.08f, 0.22f), ColSteelDark);
                b.AddCylinderY(new Vector3(bolX - 0.12f, pontoonDeckY + 0.14f, ponZ + 2.02f), 0.22f, 0.045f, 0.056f, 7, ColSteelDark);
                b.AddCylinderY(new Vector3(bolX + 0.12f, pontoonDeckY + 0.14f, ponZ + 2.02f), 0.22f, 0.045f, 0.056f, 7, ColSteelDark);
            }
            for (int c = 0; c < 3; c++)
            {
                b.AddTorusRing(new Vector3(-6.35f, pontoonDeckY + 0.09f + c * 0.032f, ponZ + 1.52f), 0.24f - c * 0.045f, 0.026f, 9, 5, ColRattanCord);
                b.AddTorusRing(new Vector3( 6.35f, pontoonDeckY + 0.09f + c * 0.032f, ponZ + 1.52f), 0.24f - c * 0.045f, 0.026f, 9, 5, ColRattanCord);
            }

            // 10 Toroidal Rubber Tire Gunwale Fenders along +Z & +-X docking faces + 4 Safety-Orange Rescue Lifebuoys
            foreach (float fx in new[] { -6.5f, -3.9f, -1.3f, 1.3f, 3.9f, 6.5f })
            {
                AppendRubberTireFender(b, new Vector3(fx, 0.20f, ponZ + 2.38f), Quaternion.Euler(90f, 0f, 0f), lanyardLenM: 0.30f);
            }
            foreach (float side in new[] { -1f, 1f })
            {
                foreach (float fz in new[] { ponZ - 1.15f, ponZ + 1.15f })
                {
                    AppendRubberTireFender(b, new Vector3(side * 8.08f, 0.20f, fz), Quaternion.Euler(0f, 0f, 90f), lanyardLenM: 0.30f);
                }
                AppendRescueLifebuoy(b, new Vector3(side * 5.65f, pontoonDeckY + 0.56f, ponZ - 2.26f), Quaternion.Euler(90f, 0f, 0f), 0.29f, 0.078f);
            }

            // 4 Corner Timber Harbor Light Masts, Spherical Festoon Bulb Strings & Waterside 'BẾN THUYỀN HÀO NAM' Portal Sign!
            foreach (float lx in new[] { -7.55f, 7.55f })
            {
                foreach (float lz in new[] { ponZ - 2.05f, ponZ + 1.85f })
                {
                    b.AddCylinderY(new Vector3(lx, pontoonDeckY + 0.06f, lz), 2.95f, 0.065f, 0.052f, 6, ColDarkTimber);
                    b.AddGouacheSphere(new Vector3(lx, pontoonDeckY + 3.06f, lz), new Vector3(0.13f, 0.15f, 0.13f), 5, 8, ColLanternBulb, ColFestoonBulb);
                    b.AddCylinderY(new Vector3(lx, pontoonDeckY + 3.20f, lz), 0.11f, 0.22f, 0.02f, 8, ColTerracottaDark);
                }
            }
            // Central pontoon welcome portal arch + double-sided 'BẾN THUYỀN HÀO NAM' 3D relief signboard (elevated clear above cruiser flag mast!)
            foreach (float px in new[] { -2.45f, 2.45f })
            {
                b.AddCylinderY(new Vector3(px, pontoonDeckY + 0.06f, ponZ + 0.95f), 4.24f, 0.095f, 0.082f, 7, ColDarkTimber);
            }
            b.AddHippedRoof(new Vector3(0f, pontoonDeckY + 4.28f, ponZ + 0.95f), 5.85f, 0.68f, 1.32f, 0.55f, ColTerracotta, ColDarkTimber);
            b.AddBox(new Vector3(0f, pontoonDeckY + 3.82f, ponZ + 0.95f), new Vector3(4.56f, 0.72f, 0.14f), ColTayIndigo);
            b.AddBox(new Vector3(0f, pontoonDeckY + 3.82f, ponZ + 1.02f), new Vector3(4.28f, 0.52f, 0.04f), ColCreamMarking);
            b.AddBox(new Vector3(0f, pontoonDeckY + 3.82f, ponZ + 0.88f), new Vector3(4.28f, 0.52f, 0.04f), ColCreamMarking);
            AppendSignboardReliefText(b, new Vector3(0f, pontoonDeckY + 3.81f, ponZ + 1.04f), Quaternion.identity, "BẾN THUYỀN HÀO NAM", 3.96f, 0.25f, 0.038f, ColTayIndigo);
            AppendSignboardReliefText(b, new Vector3(0f, pontoonDeckY + 3.81f, ponZ + 0.86f), Quaternion.Euler(0f, 180f, 0f), "BẾN THUYỀN HÀO NAM", 3.96f, 0.25f, 0.038f, ColTayIndigo);

            AppendFestoonLanternString(b, new Vector3(-7.55f, pontoonDeckY + 2.92f, ponZ + 1.85f), new Vector3(-2.45f, pontoonDeckY + 3.85f, ponZ + 0.95f), 0.38f, 5);
            AppendFestoonLanternString(b, new Vector3( 2.45f, pontoonDeckY + 3.85f, ponZ + 0.95f), new Vector3( 7.55f, pontoonDeckY + 2.92f, ponZ + 1.85f), 0.38f, 5);

            return b.ToMesh("HaoNamTouristPier_Mesh");
        }

        public static (Vector3 worldPos, Quaternion rotation) GetDiemCauCaAnglingJettyPlacement(float reservoirWaterY = 92.0f)
        {
            // DEM & bathymetry verified SE reservoir shoreline straddle (+Z cantilevers out over 4.2..5.1m deep water;
            // z = -8..-2m anchors cleanly onto the 95.27m shoreline bench!)
            return (new Vector3(521.35f, reservoirWaterY, -434.74f), Quaternion.Euler(0f, 103.0f, 0f));
        }

        private static readonly Vector2[] WovenFishCreelProfile =
        {
            new Vector2(0.01f, 0.00f),
            new Vector2(0.14f, 0.00f),
            new Vector2(0.21f, 0.14f),
            new Vector2(0.19f, 0.28f),
            new Vector2(0.09f, 0.38f),
            new Vector2(0.12f, 0.45f),
            new Vector2(0.01f, 0.45f)
        };

        public static Mesh BuildDiemCauCaAnglingJettyMesh(float shoreRiseM = 3.32f)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // Local frame: y = 0.00m is 92.0m reservoir water surface; -Z is upland shore bench; +Z cantilevers over deep water!
            // 1. Grounded Mossy-Limestone Shore Abutment (-5.5m skirt) + Lashed Bamboo Entry Arch ('ĐIỂM CÂU CÁ')
            b.AddFrustumBox(
                new Vector3(0f, -5.5f, -7.2f),
                new Vector2(3.6f, 2.5f),
                new Vector2(2.8f, 1.9f),
                5.5f + shoreRiseM,
                ColRiprapDark,
                ColMossStone);
            b.AddBox(new Vector3(0f, shoreRiseM + 0.04f, -7.2f), new Vector3(2.86f, 0.10f, 1.94f), ColBuffLimestone);
            foreach (float side in new[] { -1f, 1f })
            {
                b.AddCylinderY(new Vector3(side * 1.18f, -4.5f, -6.55f), 4.5f + shoreRiseM + 2.85f, 0.075f, 0.062f, 6, ColBambooJade);
                b.AddTorusRing(new Vector3(side * 1.18f, shoreRiseM + 2.48f, -6.55f), 0.085f, 0.020f, 8, 4, ColRattanCord);
            }
            b.AddCylinderY(new Vector3(-1.46f, shoreRiseM + 2.66f, -6.55f), 2.92f, 0.068f, 0.068f, 6, ColBambooWall, Quaternion.Euler(0f, 0f, -90f));
            b.AddHippedRoof(new Vector3(0f, shoreRiseM + 2.74f, -6.55f), 3.15f, 0.48f, 0.92f, 0.54f, ColPalmThatch, ColDarkTimber);
            b.AddBox(new Vector3(0f, shoreRiseM + 2.28f, -6.55f), new Vector3(2.12f, 0.48f, 0.10f), ColDarkTimber);
            b.AddBox(new Vector3(0f, shoreRiseM + 2.28f, -6.61f), new Vector3(1.94f, 0.34f, 0.03f), ColCreamMarking);
            b.AddBox(new Vector3(0f, shoreRiseM + 2.28f, -6.49f), new Vector3(1.94f, 0.34f, 0.03f), ColCreamMarking);
            AppendSignboardReliefText(b, new Vector3(0f, shoreRiseM + 2.27f, -6.62f), Quaternion.Euler(0f, 180f, 0f), "ĐIỂM CÂU CÁ", 1.76f, 0.19f, 0.028f, ColTerracottaDark);
            AppendSignboardReliefText(b, new Vector3(0f, shoreRiseM + 2.27f, -6.48f), Quaternion.identity, "ĐIỂM CÂU CÁ", 1.76f, 0.19f, 0.028f, ColTerracottaDark);
            AppendHangingNomCaFishTrap(b, new Vector3(0.95f, shoreRiseM + 2.44f, -6.55f), cordLenM: 0.18f);

            // 2. Sloped Lashed-Bamboo Shore-to-Water Boardwalk (z = -6.35m, y = shoreRiseM -> z = -0.80m, y = +0.88m)
            const float pavDeckY = 0.88f;
            Vector3 bwStart = new Vector3(0f, shoreRiseM, -6.35f);
            Vector3 bwEnd   = new Vector3(0f, pavDeckY,   -0.80f);
            foreach (float sx in new[] { -0.84f, 0.84f })
            {
                b.AddTubeAlongPolyline(new[] { bwStart + new Vector3(sx, -0.06f, 0f), bwEnd + new Vector3(sx, -0.06f, 0f) }, 0.072f, 0.068f, 6, ColBambooJade, ColBambooWall);
                b.AddTubeAlongPolyline(new[] { bwStart + new Vector3(sx,  0.86f, 0f), bwEnd + new Vector3(sx,  0.86f, 0f) }, 0.042f, 0.040f, 5, ColBambooJade, ColBambooJade);
                for (int bp = 0; bp <= 3; bp++)
                {
                    Vector3 postTop = Vector3.Lerp(bwStart, bwEnd, bp / 3f) + new Vector3(sx, 0f, 0f);
                    b.AddCylinderY(new Vector3(postTop.x, -6.2f, postTop.z), postTop.y + 6.2f + 0.92f, 0.075f, 0.058f, 6, ColDarkTimber);
                    b.AddTorusRing(postTop, 0.088f, 0.020f, 8, 4, ColRattanCord);
                }
            }
            const int bwSlats = 22;
            for (int sl = 0; sl < bwSlats; sl++)
            {
                Vector3 sp = Vector3.Lerp(bwStart, bwEnd, (sl + 0.5f) / bwSlats);
                b.AddCylinderY(sp + new Vector3(-0.94f, 0.02f, 0f), 1.88f, 0.042f, 0.042f, 5, (sl % 2 == 0) ? ColBambooWall : ColBambooJade, Quaternion.Euler(0f, 0f, -90f));
            }

            // 3. Over-Water Bamboo & Mái Cọ Palm-Thatch Angling Shelter Pavilion (z = -0.80..+3.60m, y = +0.88m, -6.2m lakebed pilings)
            const float pavZ = 1.40f;
            foreach (float px in new[] { -2.05f, 0f, 2.05f })
            {
                foreach (float pz in new[] { -0.65f, 1.40f, 3.45f })
                {
                    if (Mathf.Abs(px) < 0.1f && Mathf.Abs(pz - 1.40f) > 0.5f) continue;
                    bool corner = Mathf.Abs(px) > 1.5f && Mathf.Abs(pz - 1.40f) > 1.5f;
                    float topH = corner ? (pavDeckY + 2.52f) : (pavDeckY + 0.04f);
                    b.AddCylinderY(new Vector3(px, -6.2f, pz), topH + 6.2f, 0.105f, 0.085f, 6, ColDarkTimber);
                }
            }
            b.AddBox(new Vector3(0f, pavDeckY - 0.06f, pavZ), new Vector3(4.45f, 0.12f, 4.45f), ColDarkTimber);
            for (int dp = 0; dp < 18; dp++)
            {
                float dz = -0.76f + dp * 0.25f;
                b.AddCylinderY(new Vector3(-2.18f, pavDeckY + 0.03f, dz), 4.36f, 0.042f, 0.042f, 5, (dp % 2 == 0) ? ColBambooWall : ColBambooJade, Quaternion.Euler(0f, 0f, -90f));
            }
            foreach (float side in new[] { -2.12f, 2.12f })
            {
                b.AddBox(new Vector3(side, pavDeckY + 0.72f, pavZ), new Vector3(0.065f, 0.065f, 4.25f), ColBambooJade);
                b.AddBox(new Vector3(side, pavDeckY + 0.38f, pavZ), new Vector3(0.048f, 0.048f, 4.25f), ColBambooWall);
            }
            // Layered mái cọ palm-thatch hipped shelter roof + eave fringes + sedge mat, low tea table, kettle & glowing bamboo lantern
            b.AddHippedRoof(new Vector3(0f, pavDeckY + 2.48f, pavZ), 5.25f, 1.56f, 5.25f, 0.52f, ColPalmThatch, ColDarkTimber);
            b.AddHippedRoof(new Vector3(0f, pavDeckY + 3.02f, pavZ), 3.65f, 1.12f, 3.65f, 0.58f, ColPalmThatchDark, ColDarkTimber);
            b.AddPalmThatchEaveFringe(new Vector3(-2.60f, pavDeckY + 2.51f, pavZ + 2.60f), new Vector3( 2.60f, pavDeckY + 2.51f, pavZ + 2.60f), Vector3.forward, 0.22f, 0.15f, 14, ColSedgeLight, ColPalmThatchDark);
            b.AddPalmThatchEaveFringe(new Vector3( 2.60f, pavDeckY + 2.51f, pavZ - 2.60f), new Vector3(-2.60f, pavDeckY + 2.51f, pavZ - 2.60f), Vector3.back,    0.22f, 0.15f, 14, ColSedgeLight, ColPalmThatchDark);
            b.AddCheckeredSedgeMat(new Vector3(-0.65f, pavDeckY + 0.06f, pavZ), 2.15f, 1.65f, 6, 4, ColSedgeLight, ColSedgeDark, ColDaoCrimson);
            b.AddBox(new Vector3(-0.65f, pavDeckY + 0.28f, pavZ), new Vector3(0.92f, 0.06f, 0.56f), ColWarmTimber);
            b.AddCylinderY(new Vector3(-0.55f, pavDeckY + 0.31f, pavZ), 0.12f, 0.065f, 0.048f, 7, ColEarthenJar);
            b.AddCylinderY(new Vector3(-0.78f, pavDeckY + 0.31f, pavZ + 0.12f), 0.048f, 0.028f, 0.025f, 6, ColCeladonCup);
            b.AddCylinderY(new Vector3( 0.00f, pavDeckY + 2.12f, pavZ), 0.32f, 0.14f, 0.15f, 8, ColLanternBulb);

            // 4. Cantilevered T-Head Bamboo Fishing Boardwalk (z = +3.55..+10.40m, y = +0.52m, T-head widthX = 7.60m!)
            const float jetY = 0.52f;
            // 3 bamboo steps down from shelter pavilion (+0.88m) onto low-freeboard cantilevered angling deck (+0.52m)
            for (int js = 0; js < 3; js++)
            {
                b.AddBox(new Vector3(0f, pavDeckY - (js + 1) * 0.11f, 3.68f + js * 0.28f), new Vector3(1.86f, 0.08f, 0.30f), ColWarmTimber);
            }
            // Neck boardwalk (z = +4.35..+7.85m, width = 2.05m) + wide cantilevered T-head deck (z = +7.85..+10.45m, width = 7.60m)
            foreach (float pz in new[] { 4.8f, 6.8f })
            {
                foreach (float px in new[] { -0.88f, 0.88f })
                {
                    b.AddCylinderY(new Vector3(px, -6.2f, pz), jetY + 6.26f, 0.085f, 0.072f, 6, ColDarkTimber);
                }
            }
            foreach (float tx in new[] { -2.45f, 0f, 2.45f })
            {
                b.AddCylinderY(new Vector3(tx, -6.2f, 8.35f), jetY + 6.26f, 0.095f, 0.080f, 6, ColDarkTimber);
                // Diagonal cantilevered bamboo raker struts thrusting forward (+Z) & outward (+-X) under the T-head overhang!
                b.AddTubeAlongPolyline(
                    new[] { new Vector3(tx, -0.85f, 8.35f), new Vector3(tx * 1.38f, jetY - 0.05f, 10.28f) },
                    0.068f, 0.055f, 5, ColBambooJade, ColBambooWall);
            }
            b.AddBox(new Vector3(0f, jetY - 0.06f, 6.10f), new Vector3(1.96f, 0.10f, 3.60f), ColBambooJade);
            for (int ns = 0; ns < 14; ns++)
            {
                b.AddCylinderY(new Vector3(-1.02f, jetY + 0.02f, 4.38f + ns * 0.25f), 2.04f, 0.038f, 0.038f, 5, (ns % 2 == 0) ? ColBambooWall : ColBambooJade, Quaternion.Euler(0f, 0f, -90f));
            }
            b.AddBox(new Vector3(0f, jetY - 0.06f, 9.15f), new Vector3(7.48f, 0.11f, 2.52f), ColDarkTimber);
            for (int ts = 0; ts < 11; ts++)
            {
                b.AddCylinderY(new Vector3(-3.80f, jetY + 0.02f, 7.92f + ts * 0.24f), 7.60f, 0.040f, 0.040f, 5, (ts % 2 == 0) ? ColBambooWall : ColBambooJade, Quaternion.Euler(0f, 0f, -90f));
            }
            // Low bamboo rod-rest front rail (y = jetY + 0.42m) along z = +10.32m + rattan lashings
            foreach (float rx in new[] { -3.62f, -1.25f, 1.25f, 3.62f })
            {
                b.AddCylinderY(new Vector3(rx, jetY + 0.02f, 10.30f), 0.48f, 0.038f, 0.035f, 5, ColDarkTimber);
                b.AddTorusRing(new Vector3(rx, jetY + 0.42f, 10.30f), 0.052f, 0.014f, 7, 4, ColRattanCord);
            }
            b.AddCylinderY(new Vector3(-3.72f, jetY + 0.42f, 10.30f), 7.44f, 0.036f, 0.036f, 6, ColBambooJade, Quaternion.Euler(0f, 0f, -90f));

            // 5. 2 Conical Layered Palm-Thatch Shade Umbrellas, Bamboo Stools, 3 Woven Fish Creels & 4 Arched Bamboo Fishing Rods!
            foreach (float ux in new[] { -2.35f, 2.35f })
            {
                Vector3 uBase = new Vector3(ux, jetY + 0.04f, 9.05f);
                b.AddCylinderY(uBase, 2.38f, 0.048f, 0.040f, 6, ColBambooJade);
                b.AddCylinderY(uBase + Vector3.up * 1.88f, 0.52f, 1.48f, 0.14f, 10, ColPalmThatch);
                b.AddCylinderY(uBase + Vector3.up * 2.14f, 0.36f, 0.96f, 0.04f, 10, ColPalmThatchDark);
                for (int rb = 0; rb < 8; rb++)
                {
                    float ra = rb * Mathf.PI * 2f / 8f;
                    b.AddTubeAlongPolyline(
                        new[]
                        {
                            uBase + new Vector3(0f, 2.24f, 0f),
                            uBase + new Vector3(Mathf.Cos(ra) * 1.52f, 1.84f, Mathf.Sin(ra) * 1.52f)
                        },
                        0.018f, 0.014f, 4, ColBambooWall, ColBambooWall);
                }
                // Low bamboo angling stool + ceramic bait bowl beside each umbrella
                b.AddCylinderY(uBase + new Vector3(0.46f, 0f, 0.36f), 0.34f, 0.19f, 0.21f, 8, ColWarmTimber);
                b.AddTorusRing(uBase + new Vector3(0.46f, 0.34f, 0.36f), 0.19f, 0.020f, 8, 4, ColSedgeDark);
                b.AddWovenBambooTray(uBase + new Vector3(-0.42f, 0.02f, 0.44f), 0.22f, 0.055f, 9, ColSedgeLight, ColSedgeDark, ColRattanCord);
            }

            // 3 Woven Bamboo Fish Creels (giỏ cá): 2 on bamboo deck + 1 tethered half-submerged in the emerald reservoir water!
            Vector3[] deckCreels =
            {
                new Vector3(-1.58f, jetY + 0.04f, 9.65f),
                new Vector3( 1.62f, jetY + 0.04f, 9.58f)
            };
            for (int cr = 0; cr < deckCreels.Length; cr++)
            {
                b.AddLatheY(deckCreels[cr], WovenFishCreelProfile, 9, ColSedgeDark, ColSedgeLight);
                b.AddTorusRing(deckCreels[cr] + Vector3.up * 0.38f, 0.095f, 0.016f, 8, 4, ColRattanCord);
            }
            // Live-keep fish creel suspended in the y = 0.0m water on a taut rattan tether cord!
            Vector3 waterCreelPos = new Vector3(3.98f, -0.18f, 8.95f);
            b.AddLatheY(waterCreelPos, WovenFishCreelProfile, 9, ColSedgeDark, ColSedgeLight);
            b.AddTorusRing(waterCreelPos + Vector3.up * 0.38f, 0.095f, 0.016f, 8, 4, ColDaoCrimson);
            b.AddTubeAlongPolyline(new[] { new Vector3(3.62f, jetY + 0.38f, 9.85f), waterCreelPos + Vector3.up * 0.44f }, 0.010f, 0.010f, 4, ColRattanCord, ColRattanCord);

            // 4 Arched Spline-Curved Bamboo Fishing Rods (cần câu trúc) + Taut Lines + Red/Ivory Bobbers on y = +0.02m Water!
            (float buttX, float buttZ, float yawDeg, float lenM)[] rodSpecs =
            {
                (-3.05f, 10.12f, -18f, 3.85f),
                (-0.92f, 10.15f,  -5f, 4.15f),
                ( 1.08f, 10.15f,   7f, 3.95f),
                ( 3.12f, 10.10f,  20f, 3.70f)
            };
            for (int r = 0; r < rodSpecs.Length; r++)
            {
                var rs = rodSpecs[r];
                Quaternion rYaw = Quaternion.Euler(0f, rs.yawDeg, 0f);
                Vector3 butt = new Vector3(rs.buttX, jetY + 0.16f, rs.buttZ);
                // Socketed bamboo rod-holder tube lashed to the front rail
                b.AddCylinderY(butt - new Vector3(0f, 0.08f, 0f), 0.38f, 0.036f, 0.038f, 6, ColBambooWall, rYaw * Quaternion.Euler(46f, 0f, 0f));

                // 6-segment parabolic arched bamboo rod flexing gracefully toward the water under line tension
                Vector3[] rodPts = new Vector3[6];
                for (int s = 0; s < 6; s++)
                {
                    float u = s / 5f;
                    float fwd = u * rs.lenM;
                    float archLift = u * 1.92f - u * u * 0.96f;
                    rodPts[s] = butt + rYaw * new Vector3(0f, archLift, fwd);
                }
                b.AddTubeAlongPolyline(rodPts, 0.024f, 0.006f, 5, ColBambooJade, ColSedgeLight);

                // Taut fine monofilament/silk line dropping from rod tip to red-and-ivory spherical bobber float + water ripple!
                Vector3 tip = rodPts[5];
                Vector3 bobber = new Vector3(tip.x, 0.025f, tip.z + 0.14f);
                b.AddTubeAlongPolyline(new[] { tip, bobber + Vector3.up * 0.055f }, 0.0050f, 0.0045f, 4, ColCreamMarking, ColCreamMarking);
                b.AddGouacheSphere(bobber, new Vector3(0.048f, 0.068f, 0.048f), 4, 7, ColGarlicIvory, ColChiliBright);
                b.AddTorusRing(new Vector3(bobber.x, 0.012f, bobber.z), 0.18f, 0.010f, 10, 4, ColJadeStream);
            }

            return b.ToMesh("DiemCauCaAnglingJetty_Mesh");
        }

        private static void AppendWatercraftWakeGeometry(GhibliMeshBuilder b, bool compactSampan)
        {
            Color32 wakeWhite = GhibliMeshBuilder.Hex("#f5fcfc");
            Color32 wakeSoft  = GhibliMeshBuilder.Hex("#cdeef0");

            if (compactSampan)
            {
                // Sleek feathered river sampan bow/stern V-wake & central oar/stern swirl foam trail
                b.AddRibbonQuad(
                    new Vector3(-0.62f, 0.04f, -3.2f), new Vector3(-0.34f, 0.04f, -3.2f),
                    new Vector3(-1.48f, 0.02f, -8.8f), new Vector3(-1.74f, 0.02f, -8.8f),
                    wakeWhite, wakeWhite, wakeSoft, wakeSoft, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Vector3.up);
                b.AddRibbonQuad(
                    new Vector3(0.34f, 0.04f, -3.2f), new Vector3(0.62f, 0.04f, -3.2f),
                    new Vector3(1.74f, 0.02f, -8.8f), new Vector3(1.48f, 0.02f, -8.8f),
                    wakeWhite, wakeWhite, wakeSoft, wakeSoft, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Vector3.up);
                b.AddRibbonQuad(
                    new Vector3(-0.22f, 0.035f, -4.1f), new Vector3(0.22f, 0.035f, -4.1f),
                    new Vector3( 0.12f, 0.020f, -7.6f), new Vector3(-0.12f, 0.020f, -7.6f),
                    wakeWhite, wakeWhite, wakeSoft, wakeSoft, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Vector3.up);
            }
            else
            {
                // Full tour-cruiser twin V-wake arms + central propeller-wash foam ribbon
                b.AddRibbonQuad(
                    new Vector3(-1.25f, 0.05f, -6.6f), new Vector3(-0.82f, 0.05f, -6.6f),
                    new Vector3(-2.75f, 0.03f, -15.2f), new Vector3(-3.05f, 0.03f, -15.2f),
                    wakeWhite, wakeWhite, wakeSoft, wakeSoft, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Vector3.up);
                b.AddRibbonQuad(
                    new Vector3(0.82f, 0.05f, -6.6f), new Vector3(1.25f, 0.05f, -6.6f),
                    new Vector3(3.05f, 0.03f, -15.2f), new Vector3(2.75f, 0.03f, -15.2f),
                    wakeWhite, wakeWhite, wakeSoft, wakeSoft, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Vector3.up);
                b.AddRibbonQuad(
                    new Vector3(-0.52f, 0.045f, -8.4f), new Vector3(0.52f, 0.045f, -8.4f),
                    new Vector3( 0.28f, 0.025f, -14.2f), new Vector3(-0.28f, 0.025f, -14.2f),
                    wakeWhite, wakeWhite, wakeSoft, wakeSoft, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Vector3.up);
            }
        }

        public static Mesh BuildWatercraftWakeMesh(bool compactSampan = false)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendWatercraftWakeGeometry(b, compactSampan);
            return b.ToMesh(compactSampan ? "SampanMovingWake_Mesh" : "CruiserMovingWake_Mesh");
        }

        public static Mesh BuildTourCruiserBoatMesh()
        {
            // Default to wake-free hull so static moored cruisers at piers & floating villages have ZERO baked white wake quads!
            // Moving corridor cruisers receive their wake via KineticCorridorSystem's 'MovingWake' child mesh (or includeWake: true).
            return BuildTourCruiserBoatMesh(includeWake: false);
        }

        public static Mesh BuildTourCruiserBoatMesh(bool includeWake)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // 1. Multi-Station Lofted Flared Naval Displacement Hull (17.8m long, cream topsides + teal waterline & terracotta sheer trim)
            (float z, float hbDeck, float hbChine, float keelY, float chineY, float deckY)[] hullSpec =
            {
                (-8.4f, 1.48f, 1.22f, -0.52f, -0.08f, 0.82f),
                (-5.2f, 1.76f, 1.52f, -0.68f, -0.14f, 0.78f),
                ( 0.0f, 1.84f, 1.58f, -0.72f, -0.15f, 0.80f),
                ( 4.6f, 1.62f, 1.24f, -0.66f, -0.10f, 0.92f),
                ( 7.4f, 0.88f, 0.48f, -0.48f,  0.02f, 1.12f),
                ( 9.2f, 0.08f, 0.04f,  0.08f,  0.38f, 1.32f)
            };

            Vector3[][] hullRings = new Vector3[hullSpec.Length][];
            Color32[] hullCols = new Color32[hullSpec.Length];
            for (int s = 0; s < hullSpec.Length; s++)
            {
                var st = hullSpec[s];
                float flareY = (st.deckY + st.chineY) * 0.55f;
                hullRings[s] = new[]
                {
                    new Vector3(-st.hbDeck,         st.deckY,  st.z),
                    new Vector3(-st.hbDeck * 0.94f, flareY,    st.z),
                    new Vector3(-st.hbChine,        st.chineY, st.z),
                    new Vector3( 0f,                st.keelY,  st.z),
                    new Vector3( st.hbChine,        st.chineY, st.z),
                    new Vector3( st.hbDeck * 0.94f, flareY,    st.z),
                    new Vector3( st.hbDeck,         st.deckY,  st.z)
                };
                hullCols[s] = ColBoatCream;
            }
            b.AddLoftedCrossSections(hullRings, hullCols, capStart: true, capEnd: true);

            // Teal waterline + teal/terracotta gunwale rub-rail trim + warm timber fore/aft decks + stern rudder
            b.AddBox(new Vector3(0f, 0.06f, -0.8f), new Vector3(3.62f, 0.28f, 13.4f), ColBoatTeal);
            b.AddBox(new Vector3(0f, 0.82f, -0.8f), new Vector3(3.76f, 0.14f, 12.8f), ColBoatTeal);
            b.AddBox(new Vector3(0f, 0.90f, -0.8f), new Vector3(3.78f, 0.05f, 12.8f), ColTerracotta);
            b.AddBox(new Vector3(0f, 0.80f, -0.6f), new Vector3(3.36f, 0.10f, 13.2f), ColWarmTimber);
            b.AddBox(new Vector3(0f, -0.45f, -8.65f), new Vector3(0.12f, 0.72f, 0.65f), ColBoatTeal);

            // Foredeck twin-horn mooring bollard, coiled hemp hawser & swept bow pulpit guardrails!
            b.AddBox(new Vector3(0f, 1.12f, 7.15f), new Vector3(0.46f, 0.10f, 0.24f), ColSteelDark);
            b.AddCylinderY(new Vector3(-0.14f, 1.16f, 7.15f), 0.22f, 0.045f, 0.055f, 6, ColTerracottaDark);
            b.AddCylinderY(new Vector3( 0.14f, 1.16f, 7.15f), 0.22f, 0.045f, 0.055f, 6, ColTerracottaDark);
            for (int c = 0; c < 3; c++)
            {
                b.AddTorusRing(new Vector3(0.42f, 1.06f + c * 0.032f, 6.25f), 0.22f - c * 0.045f, 0.025f, 9, 5, ColRattanCord);
            }
            foreach (float side in new[] { -1f, 1f })
            {
                b.AddTubeAlongPolyline(
                    new[]
                    {
                        new Vector3(side * 1.48f, 1.48f, 4.95f),
                        new Vector3(side * 0.86f, 1.66f, 7.35f),
                        new Vector3(side * 0.12f, 1.84f, 8.95f)
                    },
                    0.028f, 0.026f, 5, ColBoatCream, ColBoatCream);
                b.AddCylinderY(new Vector3(side * 1.46f, 0.92f, 5.0f), 0.56f, 0.025f, 0.025f, 5, ColSteelGalv);
                b.AddCylinderY(new Vector3(side * 0.84f, 1.10f, 7.3f), 0.56f, 0.025f, 0.025f, 5, ColSteelGalv);
            }

            // 2. Raised Forward Wheelhouse Cabin + Steering Helm Console + Port/Starboard Navigation Lights + Passenger Saloon!
            b.AddFrustumBox(new Vector3(0f, 0.84f, 3.1f), new Vector2(2.95f, 3.6f), new Vector2(2.75f, 3.2f), 1.52f, ColBoatCream, ColBoatCream);
            b.AddBox(new Vector3(0f, 1.72f, 4.78f), new Vector3(2.35f, 0.78f, 0.16f), ColAmberWindow);
            b.AddBox(new Vector3(0f, 1.72f, 4.86f), new Vector3(0.05f, 0.78f, 0.04f), ColDarkTimber);
            b.AddBox(new Vector3(-1.42f, 1.68f, 3.45f), new Vector3(0.12f, 0.72f, 1.75f), ColAmberWindow);
            b.AddBox(new Vector3( 1.42f, 1.68f, 3.45f), new Vector3(0.12f, 0.72f, 1.75f), ColAmberWindow);
            // Framed teak wheelhouse side companionway doors + brass grab handrails!
            foreach (float side in new[] { -1f, 1f })
            {
                b.AddBox(new Vector3(side * 1.44f, 1.46f, 2.05f), new Vector3(0.08f, 1.16f, 0.68f), ColWarmTimber);
                b.AddBox(new Vector3(side * 1.46f, 1.72f, 2.05f), new Vector3(0.06f, 0.48f, 0.48f), ColAmberWindow);
                b.AddCylinderY(new Vector3(side * 1.50f, 1.22f, 2.48f), 0.56f, 0.016f, 0.016f, 5, ColBrassTack);
            }

            // Wheelhouse Steering Helm (vô lăng tàu gỗ đồng) on Aft/Open Pilot Console + Throttle Levers + Brass Compass Binnacle!
            // Placed at the forward wheelhouse helm station & protruding crisply above the dash brow + aft fly-helm control stand
            // so the spoked ship's wheel is unmistakably visible through the windows & from dockside angles!
            Vector3 helmBase = new Vector3(0f, 0.86f, 1.15f);
            b.AddFrustumBox(helmBase, new Vector2(0.76f, 0.52f), new Vector2(0.66f, 0.44f), 0.78f, ColDarkTimber, ColWarmTimber);
            b.AddBox(helmBase + new Vector3(0f, 0.80f, 0f), new Vector3(0.72f, 0.06f, 0.48f), ColDarkTimber);
            // Brass compass dome + twin chrome/crimson throttle-and-gear levers
            b.AddCylinderY(helmBase + new Vector3(0f, 0.83f, 0.08f), 0.11f, 0.075f, 0.068f, 8, ColBrassTack);
            b.AddGouacheSphere(helmBase + new Vector3(0f, 0.95f, 0.08f), new Vector3(0.065f, 0.045f, 0.065f), 4, 7, ColCastBronze, ColTurmericGold);
            foreach (float lx in new[] { 0.22f, 0.28f })
            {
                b.AddCylinderY(helmBase + new Vector3(lx, 0.83f, 0.04f), 0.18f, 0.010f, 0.010f, 5, ColSteelGalv, Quaternion.Euler(-18f, 0f, 0f));
                b.AddGouacheSphere(helmBase + new Vector3(lx, 1.00f, -0.02f), new Vector3(0.020f, 0.020f, 0.020f), 3, 5, ColDaoCrimson, ColChiliBright);
            }
            // 8-Spoked Hardwood & Brass Ship's Steering Wheel (vô lăng tàu du lịch)!
            Quaternion wheelTilt = Quaternion.Euler(68f, 0f, 0f);
            Vector3 wheelHub = helmBase + new Vector3(0f, 0.86f, -0.26f);
            b.AddCylinderY(helmBase + new Vector3(0f, 0.78f, -0.14f), 0.16f, 0.038f, 0.032f, 7, ColBrassTack, Quaternion.Euler(-22f, 0f, 0f));
            b.AddTorusRing(wheelHub, 0.26f, 0.024f, 14, 6, ColWarmTimber, wheelTilt);
            b.AddTorusRing(wheelHub, 0.055f, 0.018f, 9, 5, ColBrassTack, wheelTilt);
            for (int sp = 0; sp < 8; sp++)
            {
                float sa = sp * Mathf.PI * 2f / 8f;
                Vector3 dirLocal = wheelTilt * new Vector3(Mathf.Cos(sa), 0f, Mathf.Sin(sa));
                b.AddTubeAlongPolyline(new[] { wheelHub, wheelHub + dirLocal * 0.33f }, 0.014f, 0.012f, 4, ColBrassTack, ColDarkTimber);
            }

            // Marine Navigation Sidelights: Port Red (-X) & Starboard Emerald-Green (+X) in Hooded Shields + Forward Brass Searchlight!
            Color32 portRedGlow   = GhibliMeshBuilder.Hex("#ff3b30", nightGlow: 250);
            Color32 stbdGreenGlow = GhibliMeshBuilder.Hex("#2ee675", nightGlow: 250);
            foreach (float side in new[] { -1f, 1f })
            {
                Vector3 navPos = new Vector3(side * 1.44f, 2.24f, 4.18f);
                b.AddBox(navPos, new Vector3(0.14f, 0.20f, 0.28f), ColSteelDark);
                b.AddBox(navPos + new Vector3(-side * 0.05f, 0f, -0.12f), new Vector3(0.04f, 0.22f, 0.06f), ColSteelDark);
                Color32 lampCol = side < 0f ? portRedGlow : stbdGreenGlow;
                b.AddGouacheSphere(navPos + new Vector3(side * 0.05f, 0f, 0.04f), new Vector3(0.058f, 0.072f, 0.068f), 4, 7, lampCol, lampCol);
            }
            // Hooded brass forward searchlight & twin air horns on wheelhouse brow!
            b.AddCylinderY(new Vector3(0f, 2.36f, 4.42f), 0.14f, 0.032f, 0.028f, 6, ColSteelDark);
            b.AddCylinderY(new Vector3(0f, 2.52f, 4.30f), 0.28f, 0.095f, 0.115f, 9, ColBrassTack, Quaternion.Euler(84f, 0f, 0f));
            b.AddGouacheSphere(new Vector3(0f, 2.50f, 4.58f), new Vector3(0.095f, 0.095f, 0.035f), 4, 8, ColFestoonBulb, ColLanternBulb);
            b.AddCylinderY(new Vector3(-0.52f, 2.40f, 4.25f), 0.34f, 0.022f, 0.055f, 7, ColSteelGalv, Quaternion.Euler(86f, 0f, 0f));
            b.AddCylinderY(new Vector3( 0.52f, 2.40f, 4.25f), 0.30f, 0.020f, 0.050f, 7, ColSteelGalv, Quaternion.Euler(86f, 0f, 0f));

            for (int row = 0; row < 4; row++)
            {
                float rz = -6.2f + row * 2.1f;
                // Slatted warm-timber benches + backrests
                b.AddBox(new Vector3(-1.02f, 1.10f, rz), new Vector3(0.88f, 0.42f, 1.22f), ColWarmTimber);
                b.AddBox(new Vector3( 1.02f, 1.10f, rz), new Vector3(0.88f, 0.42f, 1.22f), ColWarmTimber);
                b.AddBox(new Vector3(-1.38f, 1.46f, rz), new Vector3(0.12f, 0.34f, 1.22f), ColDarkTimber);
                b.AddBox(new Vector3( 1.38f, 1.46f, rz), new Vector3(0.12f, 0.34f, 1.22f), ColDarkTimber);
                // Center-aisle low sightseeing tea table with Shan Tuyết teapot & celadon cups
                b.AddBox(new Vector3(0f, 1.18f, rz), new Vector3(0.56f, 0.06f, 0.96f), ColWarmTimber);
                b.AddCylinderY(new Vector3(0f, 0.84f, rz), 0.34f, 0.045f, 0.04f, 6, ColDarkTimber);
                b.AddCylinderY(new Vector3(0f, 1.21f, rz), 0.10f, 0.055f, 0.04f, 7, ColTerracottaDark);
                b.AddCylinderY(new Vector3(-0.14f, 1.21f, rz + 0.22f), 0.045f, 0.028f, 0.025f, 6, ColCeladonCup);
                b.AddCylinderY(new Vector3( 0.14f, 1.21f, rz - 0.22f), 0.045f, 0.028f, 0.025f, 6, ColCeladonCup);
            }

            // 3. Cambered Teal Sun-Canopy Roof (with exposed rafters!), Rolled Bamboo Curtains,
            //    4 Plump 3D Orange Rescue Lifebuoys & 8 Toroidal Rubber Tire Gunwale Fenders!
            for (int st = 0; st < 5; st++)
            {
                float sz = -7.2f + st * 2.8f;
                b.AddCylinderY(new Vector3(-1.52f, 0.85f, sz), 1.62f, 0.05f, 0.05f, 6, ColSteelGalv);
                b.AddCylinderY(new Vector3( 1.52f, 0.85f, sz), 1.62f, 0.05f, 0.05f, 6, ColSteelGalv);
            }
            b.AddGableRoof(new Vector3(0f, 2.42f, -1.2f), 3.72f, 0.58f, 12.6f, ColBoatTeal, ColBoatCream);
            // Rooftop 'DU LỊCH NA HANG' signboard with 3D relief lettering
            b.AddBox(new Vector3(0f, 3.06f, 2.8f), new Vector3(2.25f, 0.36f, 0.10f), ColTayIndigo);
            b.AddBox(new Vector3(0f, 3.06f, 2.86f), new Vector3(2.05f, 0.24f, 0.04f), ColCreamMarking);
            AppendSignboardReliefText(b, new Vector3(0f, 3.06f, 2.88f), Quaternion.identity, "DU LỊCH NA HANG", 1.88f, 0.14f, 0.026f, ColTayIndigo);

            // Galvanized Tubular Roof Luggage Rack (giá chở hành lý trên mui tàu) + Strapped Traveler Suitcases, Rattan Hamper & Dry-Bags!
            const float rackY = 2.98f;
            foreach (float rx in new[] { -1.02f, 1.02f })
            {
                b.AddBox(new Vector3(rx, rackY + 0.12f, -1.85f), new Vector3(0.042f, 0.042f, 4.65f), ColSteelGalv);
                for (int rp = 0; rp < 4; rp++)
                {
                    float pz = Mathf.Lerp(-4.05f, 0.35f, rp / 3f);
                    b.AddCylinderY(new Vector3(rx, rackY - 0.16f, pz), 0.29f, 0.022f, 0.022f, 5, ColSteelGalv);
                }
            }
            for (int cb = 0; cb < 6; cb++)
            {
                float cz = Mathf.Lerp(-4.05f, 0.35f, cb / 5f);
                b.AddBox(new Vector3(0f, rackY + 0.02f, cz), new Vector3(2.08f, 0.035f, 0.05f), ColSteelGalv);
            }
            b.AddBox(new Vector3(0f, rackY + 0.12f, -4.15f), new Vector3(2.08f, 0.042f, 0.042f), ColSteelGalv);
            b.AddBox(new Vector3(0f, rackY + 0.12f,  0.45f), new Vector3(2.08f, 0.042f, 0.042f), ColSteelGalv);
            // Vintage leather suitcase + woven highland bamboo hamper + turmeric duffel + crimson backpack on roof rack!
            b.AddBox(new Vector3(-0.42f, rackY + 0.19f, -0.65f), new Vector3(0.72f, 0.28f, 0.52f), ColWarmTimber, Quaternion.Euler(0f, 8f, 0f));
            b.AddBox(new Vector3(-0.42f, rackY + 0.19f, -0.65f), new Vector3(0.74f, 0.29f, 0.08f), ColBrassTack, Quaternion.Euler(0f, 8f, 0f));
            b.AddCylinderY(new Vector3(0.46f, rackY + 0.04f, -0.75f), 0.44f, 0.26f, 0.28f, 8, ColSedgeLight);
            b.AddCylinderY(new Vector3(0.46f, rackY + 0.48f, -0.75f), 0.05f, 0.29f, 0.27f, 8, ColRattanCord);
            b.AddCylinderY(new Vector3(-0.36f, rackY + 0.20f, -2.25f), 0.78f, 0.18f, 0.18f, 8, ColTurmericGold, Quaternion.Euler(90f, 14f, 0f));
            b.AddBox(new Vector3(0.38f, rackY + 0.22f, -2.05f), new Vector3(0.56f, 0.34f, 0.46f), ColDaoCrimson, Quaternion.Euler(0f, -12f, 0f));
            b.AddBox(new Vector3(0.05f, rackY + 0.18f, -3.35f), new Vector3(0.86f, 0.26f, 0.58f), ColLifebuoyOrange);
            b.AddCatenaryWire(new Vector3(-1.02f, rackY + 0.12f, -1.45f), new Vector3(1.02f, rackY + 0.12f, -1.45f), -0.18f, 0.018f, 5, ColRubberTire);

            foreach (float side in new[] { -1f, 1f })
            {
                // Rolled bamboo weather curtains under canopy eaves + crimson tie-up ribbons
                b.AddCylinderY(new Vector3(side * 1.74f, 2.34f, -7.3f), 12.2f, 0.085f, 0.085f, 7, ColSedgeLight, Quaternion.Euler(90f, 0f, 0f));
                for (int tc = -2; tc <= 2; tc++)
                {
                    b.AddTorusRing(new Vector3(side * 1.74f, 2.34f, -1.2f + tc * 2.4f), 0.092f, 0.018f, 7, 5, ColDaoCrimson, Quaternion.Euler(90f, 0f, 0f));
                }

                // 2 Toroidal safety-orange rescue lifebuoys per side (4 total!)
                foreach (float lz in new[] { -4.4f, 0.4f })
                {
                    AppendRescueLifebuoy(b, new Vector3(side * 1.64f, 1.50f, lz), Quaternion.Euler(0f, 0f, 90f), majorR: 0.30f, tubeR: 0.082f);
                }

                // 4 Hollow toroidal rubber tire gunwale fenders per side (8 total!) suspended on rope lanyards
                foreach (float fz in new[] { -6.2f, -3.2f, -0.2f, 2.6f })
                {
                    AppendRubberTireFender(b, new Vector3(side * 1.88f, 0.44f, fz), Quaternion.Euler(0f, 0f, 90f), lanyardLenM: 0.36f);
                }
            }

            // Pair of hanging conical nơm cá bamboo fish traps lashed under aft canopy eave!
            AppendHangingNomCaFishTrap(b, new Vector3(-1.46f, 2.36f, -7.05f), cordLenM: 0.16f);
            AppendHangingNomCaFishTrap(b, new Vector3( 1.46f, 2.36f, -7.05f), cordLenM: 0.16f);

            // 4. Forward Mast Flying 3-Segment Wavy Red Vietnamese National Flag + Masthead Navigation Light + Stern Outboard/Marine Motor Housing!
            b.AddCylinderY(new Vector3(0f, 2.35f, 4.5f), 2.02f, 0.042f, 0.032f, 6, ColSteelGalv);
            b.AddGouacheSphere(new Vector3(0f, 4.42f, 4.5f), new Vector3(0.075f, 0.095f, 0.075f), 5, 8, ColFestoonBulb, ColLanternBulb); // All-round masthead nav light!
            b.AddBox(new Vector3(0.00f, 3.88f, 4.28f), new Vector3(0.045f, 0.58f, 0.34f), ColDaoCrimson, Quaternion.Euler(0f,  5f, 0f));
            b.AddBox(new Vector3(0.03f, 3.88f, 3.98f), new Vector3(0.045f, 0.58f, 0.34f), ColDaoCrimson, Quaternion.Euler(0f, 14f, 0f));
            b.AddBox(new Vector3(0.08f, 3.87f, 3.68f), new Vector3(0.045f, 0.56f, 0.34f), ColDaoCrimson, Quaternion.Euler(0f,  4f, 0f));
            b.AddBox(new Vector3(0.03f, 3.88f, 4.02f), new Vector3(0.068f, 0.19f, 0.19f), ColTurmericGold, Quaternion.Euler(45f, 11f, 0f));
            b.AddCylinderY(new Vector3(0f, 2.52f, -7.45f), 0.28f, 0.13f, 0.13f, 8, ColLanternBulb);

            // Stern Marine Motor Housing (vỏ máy thủy đuôi tàu) on Aft Deck + Transom Outboard Drive Leg, Cavitation Plate & Bronze Propeller!
            b.AddFrustumBox(new Vector3(0f, 0.84f, -7.75f), new Vector2(1.18f, 1.05f), new Vector2(1.06f, 0.94f), 0.68f, ColBoatTeal, ColBoatCream);
            for (int lv = 0; lv < 4; lv++)
            {
                b.AddBox(new Vector3(0f, 1.02f + lv * 0.10f, -8.26f), new Vector3(0.78f, 0.036f, 0.04f), ColSteelDark);
            }
            // Chrome engine-box grab rail + vertical exhaust stack with rain flap
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.46f, 1.52f, -7.45f), new Vector3(-0.46f, 1.66f, -7.75f), new Vector3(0.46f, 1.66f, -7.75f), new Vector3(0.46f, 1.52f, -7.45f) },
                0.018f, 0.018f, 5, ColSteelGalv, ColSteelGalv);
            b.AddCylinderY(new Vector3(0.42f, 1.50f, -8.05f), 0.58f, 0.042f, 0.038f, 7, ColSteelDark);
            b.AddCylinderY(new Vector3(0.42f, 2.04f, -8.05f), 0.14f, 0.038f, 0.038f, 7, ColSteelGalv, Quaternion.Euler(-38f, 0f, 0f));
            // Transom-mounted heavy marine outboard/stern-drive cowling, lower drive leg & 3-blade bronze propeller!
            b.AddFrustumBox(new Vector3(0f, 0.58f, -8.62f), new Vector2(0.48f, 0.54f), new Vector2(0.42f, 0.46f), 0.56f, ColSteelDark, ColBoatTeal);
            b.AddBox(new Vector3(0f, 0.96f, -8.64f), new Vector3(0.44f, 0.08f, 0.48f), ColDaoCrimson);
            b.AddBox(new Vector3(0f, 0.12f, -8.68f), new Vector3(0.14f, 0.92f, 0.24f), ColSteelDark);
            b.AddBox(new Vector3(0f, -0.18f, -8.72f), new Vector3(0.32f, 0.03f, 0.34f), ColSteelGalv); // Anti-cavitation plate
            b.AddCylinderY(new Vector3(0f, -0.34f, -8.88f), 0.24f, 0.055f, 0.042f, 7, ColSteelDark, Quaternion.Euler(90f, 0f, 0f));
            for (int bl = 0; bl < 3; bl++)
            {
                Quaternion pRot = Quaternion.Euler(0f, 0f, bl * 120f + 18f);
                b.AddBox(new Vector3(0f, -0.34f, -8.92f) + pRot * new Vector3(0f, 0.095f, 0f), new Vector3(0.065f, 0.16f, 0.018f), ColCastBronze, pRot * Quaternion.Euler(0f, 28f, 0f));
            }

            if (includeWake)
            {
                AppendWatercraftWakeGeometry(b, compactSampan: false);
            }

            return b.ToMesh(includeWake ? "NaHangTourCruiserWithWake_Mesh" : "NaHangTourCruiser_Mesh");
        }

        public static Mesh BuildWoodenSampanBoatMesh()
        {
            return BuildWoodenSampanBoatMesh(includeWake: false);
        }

        public static Mesh BuildWoodenSampanBoatMesh(bool includeWake)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // 1. 6-Station Lofted Tày Dark-Teak & Warm-Cedar River Sampan Hull (~8.8m long x 1.78m beam, upturned bow & stern)
            (float z, float hbGunwale, float hbChine, float keelY, float chineY, float gunwaleY)[] sampanSpec =
            {
                (-4.25f, 0.26f, 0.14f,  0.04f,  0.18f, 0.64f),
                (-2.85f, 0.72f, 0.54f, -0.26f, -0.06f, 0.48f),
                (-0.40f, 0.89f, 0.70f, -0.32f, -0.08f, 0.44f),
                ( 1.65f, 0.82f, 0.62f, -0.28f, -0.06f, 0.48f),
                ( 3.25f, 0.48f, 0.28f, -0.16f,  0.02f, 0.62f),
                ( 4.48f, 0.06f, 0.03f,  0.16f,  0.34f, 0.82f)
            };

            Vector3[][] hullRings = new Vector3[sampanSpec.Length][];
            Color32[] hullCols = new Color32[sampanSpec.Length];
            for (int s = 0; s < sampanSpec.Length; s++)
            {
                var st = sampanSpec[s];
                float midY = (st.gunwaleY + st.chineY) * 0.52f;
                hullRings[s] = new[]
                {
                    new Vector3(-st.hbGunwale,         st.gunwaleY, st.z),
                    new Vector3(-st.hbGunwale * 0.92f, midY,        st.z),
                    new Vector3(-st.hbChine,           st.chineY,   st.z),
                    new Vector3( 0f,                   st.keelY,    st.z),
                    new Vector3( st.hbChine,           st.chineY,   st.z),
                    new Vector3( st.hbGunwale * 0.92f, midY,        st.z),
                    new Vector3( st.hbGunwale,         st.gunwaleY, st.z)
                };
                hullCols[s] = (s == 0 || s == sampanSpec.Length - 1) ? ColDarkTimber : ColWarmTimber;
            }
            b.AddLoftedCrossSections(hullRings, hullCols, capStart: true, capEnd: true);

            // Teal waterline stripe, dark-teak gunwale wales, internal slatted floor duckboards & 4 transverse thwarts!
            b.AddBox(new Vector3(0f, 0.03f, -0.15f), new Vector3(1.52f, 0.14f, 6.20f), ColBoatTeal);
            foreach (float side in new[] { -1f, 1f })
            {
                b.AddTubeAlongPolyline(
                    new[]
                    {
                        new Vector3(side * 0.25f, 0.64f, -4.20f),
                        new Vector3(side * 0.74f, 0.49f, -2.80f),
                        new Vector3(side * 0.90f, 0.45f, -0.40f),
                        new Vector3(side * 0.83f, 0.49f,  1.65f),
                        new Vector3(side * 0.49f, 0.62f,  3.25f),
                        new Vector3(side * 0.06f, 0.82f,  4.45f)
                    },
                    0.038f, 0.032f, 5, ColDarkTimber, ColDarkTimber);
            }
            b.AddBox(new Vector3(0f, 0.14f, -0.25f), new Vector3(1.22f, 0.05f, 5.45f), ColBambooWall);
            foreach (float tz in new[] { -2.45f, -1.35f, 1.25f, 2.45f })
            {
                float tw = Mathf.Abs(tz) > 2.0f ? 1.28f : 1.56f;
                b.AddBox(new Vector3(0f, 0.36f, tz), new Vector3(tw, 0.055f, 0.28f), ColWarmTimber);
            }

            // Carved upturned bow stempost, wooden bow cleat, plump 5-turn coiled hemp mooring rope & glowing bamboo bow lantern!
            b.AddBox(new Vector3(0f, 0.88f, 4.38f), new Vector3(0.11f, 0.26f, 0.18f), ColDaoCrimson, Quaternion.Euler(-24f, 0f, 0f));
            b.AddBox(new Vector3(0f, 0.56f, 3.38f), new Vector3(0.24f, 0.045f, 0.06f), ColDarkTimber);
            for (int c = 0; c < 5; c++)
            {
                b.AddTorusRing(new Vector3(-0.22f, 0.40f + c * 0.022f, 2.52f), 0.20f - c * 0.028f, 0.022f, 9, 5, ColRattanCord);
            }
            b.AddTubeAlongPolyline(
                new[] { new Vector3(-0.18f, 0.48f, 2.68f), new Vector3(-0.06f, 0.54f, 3.35f), new Vector3(0f, 0.78f, 4.26f) },
                0.018f, 0.016f, 4, ColRattanCord, ColSedgeLight);
            b.AddTubeAlongPolyline(new[] { new Vector3(0f, 0.62f, 3.35f), new Vector3(0f, 1.22f, 3.88f) }, 0.026f, 0.020f, 5, ColBambooJade, ColBambooWall);
            b.AddCylinderY(new Vector3(0f, 0.94f, 3.88f), 0.24f, 0.095f, 0.105f, 7, ColLanternBulb);
            b.AddCylinderY(new Vector3(0f, 1.18f, 3.88f), 0.08f, 0.15f, 0.02f, 7, ColPalmThatch);

            // Folded Circular Casting Net (chài quăng cá xếp gọn) Draped Across Foredeck Thwart with Gathered Hand-Loop & Lead Sinkers!
            Vector3 netApex = new Vector3(0.20f, 0.49f, 2.96f);
            b.AddTorusRing(netApex + new Vector3(0f, 0.02f, 0.08f), 0.068f, 0.014f, 8, 4, ColRattanCord);
            for (int fd = 0; fd < 5; fd++)
            {
                float fanAng = (fd - 2) * 11f;
                Quaternion foldRot = Quaternion.Euler(12f, fanAng, 0f);
                Color32 foldCol = (fd % 2 == 0) ? ColNetOlive : ColTayIndigo;
                b.AddCylinderY(netApex, 0.96f, 0.036f, 0.115f, 6, foldCol, foldRot * Quaternion.Euler(-96f, 0f, 0f));
            }
            // Gleaming lead sinker weights (viên chì chân chài) along the scalloped hem of the folded casting net!
            for (int sw = 0; sw < 9; sw++)
            {
                float sx = Mathf.Lerp(-0.18f, 0.56f, sw / 8f);
                float sz = 2.02f + Mathf.Sin(sw * 1.1f) * 0.04f;
                b.AddCylinderY(new Vector3(sx, 0.39f, sz), 0.042f, 0.015f, 0.015f, 5, ColSteelGalv, Quaternion.Euler(90f, 0f, 0f));
            }

            // 2. Arched Woven-Mat Mui Thuyền Canopy (z = -1.65m .. +1.35m) with 6 Curved Golden-Bamboo Hoop Ribs!
            const int archPanels = 8;
            const float canopyZ0 = -1.65f;
            const float canopyZ1 =  1.35f;
            const float archHalfSpanX = 0.86f;
            const float archBaseY = 0.45f;
            const float archRiseY = 1.06f;

            for (int p = 0; p < archPanels; p++)
            {
                float a0 = Mathf.PI * p / archPanels;
                float a1 = Mathf.PI * (p + 1) / archPanels;
                float x0 = -Mathf.Cos(a0) * archHalfSpanX;
                float y0 = archBaseY + Mathf.Sin(a0) * archRiseY;
                float x1 = -Mathf.Cos(a1) * archHalfSpanX;
                float y1 = archBaseY + Mathf.Sin(a1) * archRiseY;
                Vector3 outDir = new Vector3(-Mathf.Cos((a0 + a1) * 0.5f), Mathf.Sin((a0 + a1) * 0.5f), 0f).normalized;

                // Alternating woven phên nứa / sedge-mat bands along Z for authentic mui thuyền texture
                for (int zb = 0; zb < 5; zb++)
                {
                    float za = Mathf.Lerp(canopyZ0, canopyZ1, zb / 5f);
                    float zbEnd = Mathf.Lerp(canopyZ0, canopyZ1, (zb + 1) / 5f);
                    Color32 matCol = ((p + zb) % 2 == 0) ? ColSedgeLight : ColSedgeDark;
                    Color32 underCol = GhibliMeshBuilder.ScaleRgb(ColBambooWall, 0.82f);
                    b.AddQuad(new Vector3(x0, y0, za), new Vector3(x0, y0, zbEnd), new Vector3(x1, y1, zbEnd), new Vector3(x1, y1, za), matCol, outDir);
                    b.AddQuad(new Vector3(x0, y0 - 0.018f, za), new Vector3(x1, y1 - 0.018f, za), new Vector3(x1, y1 - 0.018f, zbEnd), new Vector3(x0, y0 - 0.018f, zbEnd), underCol, -outDir);
                }
            }
            for (int hr = 0; hr < 6; hr++)
            {
                float hz = Mathf.Lerp(canopyZ0, canopyZ1, hr / 5f);
                Vector3[] hoopPts = new Vector3[9];
                for (int s = 0; s <= 8; s++)
                {
                    float a = Mathf.PI * s / 8f;
                    hoopPts[s] = new Vector3(-Mathf.Cos(a) * (archHalfSpanX + 0.025f), archBaseY + Mathf.Sin(a) * (archRiseY + 0.025f), hz);
                }
                b.AddTubeAlongPolyline(hoopPts, 0.028f, 0.028f, 5, (hr == 0 || hr == 5) ? ColBambooJade : ColRattanCord, ColBambooJade);
            }
            b.AddCylinderY(new Vector3(0f, archBaseY + archRiseY + 0.03f, canopyZ0 - 0.06f), canopyZ1 - canopyZ0 + 0.12f, 0.026f, 0.026f, 5, ColBambooJade, Quaternion.Euler(90f, 0f, 0f));

            // 3. Twin Wooden Sweep Oars (mái chèo gỗ) on Thole Pins + Starboard Bamboo Punting Pole (sào tre) + Fish Creels!
            foreach (float side in new[] { -1f, 1f })
            {
                Vector3 pinPos = new Vector3(side * 0.80f, 0.50f, -1.95f);
                b.AddCylinderY(pinPos - Vector3.up * 0.06f, 0.22f, 0.024f, 0.020f, 5, ColDarkTimber);
                b.AddTorusRing(pinPos + Vector3.up * 0.08f, 0.042f, 0.012f, 7, 4, ColRattanCord);

                Vector3 handleIn = new Vector3(side * 0.24f, 0.86f, -2.28f);
                Vector3 shaftOut = new Vector3(side * 1.92f, 0.10f, -1.35f);
                Vector3 bladeTip = new Vector3(side * 2.42f, 0.02f, -1.12f);
                b.AddTubeAlongPolyline(new[] { handleIn, pinPos + Vector3.up * 0.07f, shaftOut }, 0.026f, 0.020f, 5, ColWarmTimber, ColDarkTimber);
                Quaternion bladeRot = Quaternion.LookRotation((bladeTip - shaftOut).normalized, Vector3.up);
                b.AddBox((shaftOut + bladeTip) * 0.5f, new Vector3(0.16f, 0.028f, 0.62f), ColWarmTimber, bladeRot);
            }
            // 4.2m Golden-bamboo punting pole resting along starboard gunwale + Detailed Woven Fish Creels & Nơm Cá Trap on Foredeck!
            b.AddCylinderY(new Vector3(0.72f, 0.52f, -1.80f), 4.25f, 0.026f, 0.020f, 5, ColBambooJade, Quaternion.Euler(88f, 4f, 0f));
            foreach (Vector3 creelPos in new[] { new Vector3(-0.32f, 0.17f, 1.66f), new Vector3(0.32f, 0.17f, -1.78f) })
            {
                b.AddLatheY(creelPos, WovenFishCreelProfile, 9, ColSedgeDark, ColSedgeLight);
                b.AddTorusRing(creelPos + Vector3.up * 0.16f, 0.205f, 0.014f, 9, 4, ColRattanCord);
                b.AddTorusRing(creelPos + Vector3.up * 0.38f, 0.095f, 0.016f, 8, 4, ColDaoCrimson);
                b.AddTorusRing(creelPos + Vector3.up * 0.28f, 0.16f, 0.012f, 7, 4, ColRattanCord, Quaternion.Euler(0f, 25f, 90f), Mathf.PI);
            }
            // Silver-blue Sông Gâm Cá Lăng fish tail peeking out of the forward woven fish creel!
            b.AddTri(new Vector3(-0.32f, 0.62f, 1.66f), new Vector3(-0.39f, 0.72f, 1.63f), new Vector3(-0.25f, 0.71f, 1.69f), ColSteelGalv, Vector3.forward);
            b.AddTri(new Vector3(-0.32f, 0.62f, 1.66f), new Vector3(-0.25f, 0.71f, 1.69f), new Vector3(-0.39f, 0.72f, 1.63f), ColSteelGalv, Vector3.back);
            AppendHangingNomCaFishTrap(b, new Vector3(0.28f, 0.92f, 1.38f), cordLenM: 0.04f);

            // 4. Seated Tày Boatman in Chàm Indigo Tunic & Conical Nón Lá Palm Hat + Fluttering Crimson Stern Pennant!
            Vector3 bm = new Vector3(0f, 0.38f, -2.42f);
            b.AddBox(bm + new Vector3(0f, 0.34f, 0f), new Vector3(0.34f, 0.50f, 0.22f), ColTayIndigo, Quaternion.Euler(-8f, 0f, 0f));
            b.AddTubeAlongPolyline(new[] { bm + new Vector3(-0.18f, 0.50f, 0f), new Vector3(-0.24f, 0.86f, -2.28f) }, 0.048f, 0.040f, 5, ColTayIndigo, ColBuffLimestone);
            b.AddTubeAlongPolyline(new[] { bm + new Vector3( 0.18f, 0.50f, 0f), new Vector3( 0.24f, 0.86f, -2.28f) }, 0.048f, 0.040f, 5, ColTayIndigo, ColBuffLimestone);
            b.AddCylinderY(bm + new Vector3(0f, 0.60f, 0.02f), 0.20f, 0.10f, 0.095f, 7, GhibliMeshBuilder.Hex("#eac09e"));
            b.AddCylinderY(bm + new Vector3(0f, 0.73f, 0.02f), 0.22f, 0.34f, 0.02f, 10, ColPalmThatch);

            b.AddTubeAlongPolyline(new[] { new Vector3(0f, 0.58f, -3.95f), new Vector3(0f, 1.72f, -4.25f) }, 0.022f, 0.015f, 5, ColBambooJade, ColBambooWall);
            b.AddTri(new Vector3(0f, 1.68f, -4.24f), new Vector3(0f, 1.42f, -4.20f), new Vector3(0.04f, 1.54f, -4.78f), ColDaoCrimson, Vector3.right);
            b.AddTri(new Vector3(0f, 1.68f, -4.24f), new Vector3(0.04f, 1.54f, -4.78f), new Vector3(0f, 1.42f, -4.20f), ColDaoCrimson, Vector3.left);

            if (includeWake)
            {
                AppendWatercraftWakeGeometry(b, compactSampan: true);
            }

            return b.ToMesh(includeWake ? "NaHangWoodenSampanWithWake_Mesh" : "NaHangWoodenSampan_Mesh");
        }

        private static void AppendScooterWheelGeometry(GhibliMeshBuilder b, Vector3 wheelCenter)
        {
            // Watertight 18-segment rounded toroidal rubber tire (outer radius = 0.205 + 0.068 = 0.273m) strictly centered at x = wheelCenter.x!
            Quaternion wheelPlaneRot = Quaternion.Euler(0f, 0f, 90f);
            b.AddTorusRing(wheelCenter, majorRadius: 0.205f, tubeRadius: 0.068f, majorSegments: 18, tubeSegments: 10, ColRubberTire, wheelPlaneRot);
            b.AddTorusRing(wheelCenter, majorRadius: 0.140f, tubeRadius: 0.022f, majorSegments: 16, tubeSegments: 6, ColSteelGalv, wheelPlaneRot);

            // Double-capped symmetric alloy wheel hub + brake disc (watertight from BOTH +X and -X!)
            b.AddCylinderY(wheelCenter, 0.056f, 0.052f, 0.046f, 10, ColSteelGalv, Quaternion.Euler(0f, 0f, -90f));
            b.AddCylinderY(wheelCenter, 0.056f, 0.052f, 0.046f, 10, ColSteelGalv, Quaternion.Euler(0f, 0f,  90f));
            b.AddCylinderY(wheelCenter + new Vector3(0.036f, 0f, 0f), 0.012f, 0.105f, 0.105f, 12, ColSteelDark, Quaternion.Euler(0f, 0f, -90f));

            // 5 Radial cast-alloy spokes around the X axle so wheel rotation is crisp and visible
            for (int sp = 0; sp < 5; sp++)
            {
                float a = sp * Mathf.PI * 2f / 5f;
                Vector3 tip = wheelCenter + new Vector3(0f, Mathf.Cos(a) * 0.142f, Mathf.Sin(a) * 0.142f);
                b.AddTubeAlongPolyline(new[] { wheelCenter, tip }, 0.016f, 0.013f, 4, ColSteelGalv, ColCreamMarking);
            }
        }

        private static void AppendScooterBodyAndRiderGeometry(GhibliMeshBuilder b)
        {
            // Strictly symmetric x = 0.000f chassis, twin front fork legs, mudguard, rear shocks, exhaust, basket & villager rider!
            b.AddFrustumBox(new Vector3(0f, 0.34f, -0.22f), new Vector2(0.40f, 1.04f), new Vector2(0.35f, 0.90f), 0.42f, ColOxideRedGate, ColDaoCrimson);
            b.AddBox(new Vector3(0f, 0.64f, 0.48f), new Vector3(0.44f, 0.56f, 0.20f), ColCreamMarking, Quaternion.Euler(-16f, 0f, 0f));
            b.AddBox(new Vector3(0f, 0.49f, 0.64f), new Vector3(0.20f, 0.10f, 0.34f), ColOxideRedGate, Quaternion.Euler(18f, 0f, 0f));

            // Twin telescopic front fork tubes straddling the centered (0, 0.273, 0.64) front wheel + rear swingarm/shocks
            foreach (float fx in new[] { -0.086f, 0.086f })
            {
                b.AddTubeAlongPolyline(
                    new[] { new Vector3(fx, 0.94f, 0.44f), new Vector3(fx, 0.273f, 0.64f) },
                    0.022f, 0.018f, 5, ColSteelGalv, ColSteelDark);
                b.AddTubeAlongPolyline(
                    new[] { new Vector3(fx, 0.56f, -0.44f), new Vector3(fx, 0.273f, -0.62f) },
                    0.020f, 0.018f, 5, ColSteelDark, ColSteelGalv);
            }
            // Side exhaust muffler on +X + dual padded seat + rear woven bamboo market basket
            b.AddCylinderY(new Vector3(0.145f, 0.30f, -0.70f), 0.52f, 0.042f, 0.036f, 7, ColSteelGalv, Quaternion.Euler(-82f, 0f, 0f));
            b.AddBox(new Vector3(0f, 0.80f, -0.24f), new Vector3(0.34f, 0.14f, 0.78f), ColDarkTimber);
            b.AddCylinderY(new Vector3(0f, 0.78f, -0.78f), 0.22f, 0.14f, 0.17f, 8, ColSedgeLight);
            b.AddTorusRing(new Vector3(0f, 1.00f, -0.78f), 0.17f, 0.016f, 8, 4, ColRattanCord);

            // Handlebars, rubber grips, twin chrome mirrors, spherical warm headlamp & ruby tail lamp
            b.AddCylinderY(new Vector3(-0.34f, 0.98f, 0.42f), 0.68f, 0.022f, 0.022f, 6, ColSteelGalv, Quaternion.Euler(0f, 0f, -90f));
            foreach (float side in new[] { -1f, 1f })
            {
                b.AddCylinderY(new Vector3(side * 0.26f, 0.98f, 0.42f), 0.11f, 0.028f, 0.028f, 6, ColRubberTire, Quaternion.Euler(0f, 0f, side < 0f ? -90f : 90f));
                b.AddTubeAlongPolyline(new[] { new Vector3(side * 0.24f, 0.99f, 0.42f), new Vector3(side * 0.31f, 1.14f, 0.44f) }, 0.009f, 0.008f, 4, ColSteelGalv, ColSteelGalv);
                b.AddGouacheSphere(new Vector3(side * 0.32f, 1.15f, 0.44f), new Vector3(0.042f, 0.032f, 0.016f), 4, 6, ColSteelGalv, ColCreamMarking);
            }
            b.AddBox(new Vector3(0f, 0.96f, 0.48f), new Vector3(0.20f, 0.16f, 0.12f), ColCreamMarking);
            b.AddGouacheSphere(new Vector3(0f, 0.96f, 0.55f), new Vector3(0.082f, 0.082f, 0.045f), 5, 8, ColLanternBulb, ColFestoonBulb);
            b.AddGouacheSphere(new Vector3(0f, 0.72f, -0.72f), new Vector3(0.068f, 0.048f, 0.035f), 4, 7, ColDaoCrimson, ColChiliBright);

            // Seated Villager Rider in Tày Chàm Indigo Jacket, Trousers, Arms & Conical Nón Lá Palm Hat!
            b.AddBox(new Vector3(0f, 1.16f, -0.14f), new Vector3(0.36f, 0.56f, 0.24f), ColTayIndigo, Quaternion.Euler(10f, 0f, 0f));
            b.AddBox(new Vector3(-0.14f, 0.66f, 0.08f), new Vector3(0.12f, 0.44f, 0.16f), ColSteelDark, Quaternion.Euler(-28f, 0f, 0f));
            b.AddBox(new Vector3( 0.14f, 0.66f, 0.08f), new Vector3(0.12f, 0.44f, 0.16f), ColSteelDark, Quaternion.Euler(-28f, 0f, 0f));
            b.AddTubeAlongPolyline(new[] { new Vector3(-0.19f, 1.32f, -0.10f), new Vector3(-0.26f, 1.00f, 0.40f) }, 0.055f, 0.045f, 5, ColTayIndigo, ColBuffLimestone);
            b.AddTubeAlongPolyline(new[] { new Vector3( 0.19f, 1.32f, -0.10f), new Vector3( 0.26f, 1.00f, 0.40f) }, 0.055f, 0.045f, 5, ColTayIndigo, ColBuffLimestone);
            b.AddGouacheSphere(new Vector3(0f, 1.52f, -0.08f), new Vector3(0.105f, 0.118f, 0.105f), 5, 8, GhibliMeshBuilder.Hex("#dfa882"), GhibliMeshBuilder.Hex("#eac09e"));
            b.AddCylinderY(new Vector3(0f, 1.58f, -0.08f), 0.24f, 0.36f, 0.02f, 12, ColPalmThatch);
        }

        public static Mesh BuildScooterWheelMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendScooterWheelGeometry(b, Vector3.zero);
            return b.ToMesh("ScooterWheel_Mesh");
        }

        public static Mesh BuildScooterBodyWithoutWheelsMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendScooterBodyAndRiderGeometry(b);
            return b.ToMesh("ScooterBodyWithRider_Mesh");
        }

        public static Mesh BuildScooterWithRiderMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendScooterWheelGeometry(b, new Vector3(0f, 0.273f,  0.64f));
            AppendScooterWheelGeometry(b, new Vector3(0f, 0.273f, -0.62f));
            AppendScooterBodyAndRiderGeometry(b);
            return b.ToMesh("ScooterWithRider_Mesh");
        }

        public static Mesh BuildWaterwheelRotorMesh(float radiusM = 3.2f)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // Seasoned ironwood axle hub spanning [-0.98m..+0.98m] along local X (journaled into stationary A-frame trestles!)
            b.AddCylinderY(new Vector3(-0.98f, 0f, 0f), 1.96f, 0.155f, 0.155f, 9, ColDarkTimber, Quaternion.Euler(0f, 0f, -90f));
            b.AddCylinderY(new Vector3(-0.44f, 0f, 0f), 0.88f, 0.24f, 0.24f, 10, ColWarmTimber, Quaternion.Euler(0f, 0f, -90f));
            foreach (float hx in new[] { -0.38f, -0.14f, 0.14f, 0.38f })
            {
                b.AddTorusRing(new Vector3(hx, 0f, 0f), 0.246f, 0.024f, 10, 5, ColRattanCord, Quaternion.Euler(0f, 0f, 90f));
            }

            const float halfRimX = 0.36f;
            const int ringSegs = 28;
            // Twin parallel outer golden-jade bamboo rims + twin inner bamboo bracing rings
            foreach (float rx in new[] { -halfRimX, halfRimX })
            {
                List<Vector3> outerPts = new List<Vector3>(ringSegs + 1);
                List<Vector3> innerPts = new List<Vector3>(ringSegs + 1);
                for (int i = 0; i <= ringSegs; i++)
                {
                    float a = i * Mathf.PI * 2f / ringSegs;
                    outerPts.Add(new Vector3(rx, Mathf.Cos(a) * radiusM, Mathf.Sin(a) * radiusM));
                    innerPts.Add(new Vector3(rx * 0.90f, Mathf.Cos(a) * (radiusM - 0.52f), Mathf.Sin(a) * (radiusM - 0.52f)));
                }
                b.AddTubeAlongPolyline(outerPts, 0.056f, 0.056f, 6, ColBambooJade, ColBambooJade, capEnds: false);
                b.AddTubeAlongPolyline(innerPts, 0.036f, 0.036f, 5, ColBambooWall, ColBambooWall, capEnds: false);
            }

            // 20 Pairs of Diagonally Crossed Split-Bamboo Radial Spokes + Framed Woven Paddles + Hollow Ống Bương Water Tubes!
            const int spokeCount = 20;
            for (int i = 0; i < spokeCount; i++)
            {
                float ang = i * Mathf.PI * 2f / spokeCount;
                float cy = Mathf.Cos(ang);
                float sz = Mathf.Sin(ang);
                Quaternion spokeRot = Quaternion.Euler(ang * Mathf.Rad2Deg, 0f, 0f);

                // Crossed radial bamboo spoke pairs tensioning hub to opposite rims
                for (int k = 0; k < 2; k++)
                {
                    float hubX = k == 0 ? -0.38f : 0.38f;
                    float rimX = k == 0 ?  halfRimX : -halfRimX;
                    float aRim = ang + (k == 0 ? 0.075f : -0.075f);
                    b.AddTubeAlongPolyline(
                        new[]
                        {
                            new Vector3(hubX, cy * 0.21f, sz * 0.21f),
                            new Vector3(rimX, Mathf.Cos(aRim) * radiusM, Mathf.Sin(aRim) * radiusM)
                        },
                        0.026f, 0.022f, 4, ColBambooWall, ColBambooJade);
                }

                // Transverse bamboo tie-rung uniting the twin rims + braided rattan spoke-to-rim lashings!
                b.AddBox(new Vector3(0f, cy * (radiusM - 0.02f), sz * (radiusM - 0.02f)), new Vector3(halfRimX * 2.04f, 0.045f, 0.045f), ColBambooJade, spokeRot);
                b.AddTorusRing(new Vector3(-halfRimX, cy * radiusM, sz * radiusM), 0.062f, 0.013f, 6, 4, ColRattanCord, spokeRot);
                b.AddTorusRing(new Vector3( halfRimX, cy * radiusM, sz * radiusM), 0.062f, 0.013f, 6, 4, ColRattanCord, spokeRot);

                // Framed woven-bamboo current-catching paddle (phên tre cản nước)
                Vector3 paddlePos = new Vector3(0f, cy * (radiusM - 0.22f), sz * (radiusM - 0.22f));
                b.AddBox(paddlePos, new Vector3(0.66f, 0.42f, 0.038f), ColSedgeLight, spokeRot);
                b.AddBox(paddlePos + new Vector3(-0.31f, 0f, 0f), new Vector3(0.045f, 0.44f, 0.055f), ColBambooWall, spokeRot);
                b.AddBox(paddlePos + new Vector3( 0.31f, 0f, 0f), new Vector3(0.045f, 0.44f, 0.055f), ColBambooWall, spokeRot);

                // Angled hollow bamboo water-lifting tube (ống bương múc nước) tilted toward +X shoreward header trough!
                Vector3 tubeCenter = new Vector3(0.05f, cy * (radiusM - 0.06f), sz * (radiusM - 0.06f));
                Quaternion tubeRot = spokeRot * Quaternion.Euler(70f, 0f, 22f);
                Vector3 tubeBase = tubeCenter - tubeRot * new Vector3(0f, 0.40f, 0f);
                b.AddCylinderY(tubeBase, 0.80f, 0.064f, 0.068f, 7, ColBambooJade, tubeRot);
                // Glistening jade-turquoise river water brimming inside the pouring mouth + rattan lashing ring
                b.AddCylinderY(tubeBase + tubeRot * new Vector3(0f, 0.780f, 0f), 0.026f, 0.052f, 0.052f, 7, ColJadeStream, tubeRot);
                b.AddTorusRing(tubeBase + tubeRot * new Vector3(0f, 0.795f, 0f), 0.058f, 0.009f, 7, 4, ColDarkTimber, tubeRot);
                b.AddTorusRing(tubeCenter, 0.072f, 0.015f, 7, 4, ColRattanCord, tubeRot);
            }

            return b.ToMesh("WaterwheelRotor_Mesh");
        }

        // =====================================================================
        // 8. MULTI-SPECIES NORMAL-TRANSFERRED BOTANICAL MESHES & 3D CLOUDS
        // =====================================================================

        public static Mesh BuildBroadleafTreeMesh(int variantSeed, bool floweringHoaBan)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 barkDark  = GhibliMeshBuilder.Hex("#4a3322", nightGlow: 20); // alpha = 235 (high trunk AO on GhibliFoliageInstanced!)
            Color32 barkWarm  = GhibliMeshBuilder.Hex("#634630", nightGlow: 10);
            Vector2 trunkMeta = new Vector2(0.0f, (variantSeed * 0.17f) % 1.0f); // uv.x = 0.0 triggers bark gouache branch & anchors roots in wind!

            // Flared root collar plunging -1.0m below ground + curved primary trunk + 3 forked primary limbs
            b.AddTubeAlongPolyline(
                new[]
                {
                    new Vector3(0.00f, -1.00f,  0.00f),
                    new Vector3(0.04f,  0.65f, -0.03f),
                    new Vector3(-0.08f, 2.55f,  0.06f),
                    new Vector3(0.05f,  4.45f, -0.04f)
                },
                0.62f, 0.28f, 7, barkDark, barkWarm, capEnds: false, uvMeta: trunkMeta);

            b.AddTubeAlongPolyline(new[] { new Vector3(-0.04f, 3.8f,  0.02f), new Vector3(-1.45f, 5.6f,  0.75f) }, 0.22f, 0.10f, 5, barkWarm, barkWarm, capEnds: false, uvMeta: trunkMeta);
            b.AddTubeAlongPolyline(new[] { new Vector3( 0.06f, 4.0f, -0.02f), new Vector3( 1.50f, 5.8f, -0.65f) }, 0.21f, 0.10f, 5, barkWarm, barkWarm, capEnds: false, uvMeta: trunkMeta);
            b.AddTubeAlongPolyline(new[] { new Vector3( 0.02f, 4.1f,  0.05f), new Vector3( 0.25f, 6.1f,  1.35f) }, 0.18f, 0.09f, 5, barkWarm, barkWarm, capEnds: false, uvMeta: trunkMeta);

            // 4-tier Kazuo Oga gouache crown pigments (rich cool viridian interior -> sunlit chartreuse-olive crown!)
            Color32 cDeepShadow = floweringHoaBan ? GhibliMeshBuilder.Hex("#bf758b") : GhibliMeshBuilder.Hex("#2e6b40");
            Color32 cMidForest  = floweringHoaBan ? GhibliMeshBuilder.Hex("#df9ab0") : GhibliMeshBuilder.Hex("#529948");
            Color32 cSunCanopy  = floweringHoaBan ? GhibliMeshBuilder.Hex("#f5c6d4") : GhibliMeshBuilder.Hex("#80be4b");
            Color32 cCrownGold  = floweringHoaBan ? GhibliMeshBuilder.Hex("#fff0f5") : GhibliMeshBuilder.Hex("#a4d453");

            Vector3 crownOrigin = new Vector3(0f, 6.6f, 0f);
            float phase = (variantSeed * 0.23f) % 1.0f;

            // 9 overlapping asymmetric normal-transferred Kazuo Oga canopy puffs (~10.5m lush velvety crown spread, rings:5, sectors:9!)
            b.AddOrganicFoliagePuff(new Vector3( 0.00f, 5.55f,  0.00f), crownOrigin, new Vector3(3.35f, 2.15f, 3.25f), 5, 9, cDeepShadow, phase,          1.1f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3(-2.35f, 5.85f, -1.25f), crownOrigin, new Vector3(2.45f, 1.85f, 2.35f), 5, 9, cDeepShadow, phase + 0.09f,  2.1f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3( 2.30f, 5.95f,  1.35f), crownOrigin, new Vector3(2.50f, 1.90f, 2.40f), 5, 9, cMidForest,  phase + 0.18f,  3.2f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3(-2.25f, 6.65f,  1.10f), crownOrigin, new Vector3(2.75f, 2.10f, 2.65f), 5, 9, cMidForest,  phase + 0.27f,  4.4f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3( 2.35f, 6.80f, -0.95f), crownOrigin, new Vector3(2.80f, 2.15f, 2.65f), 5, 9, cMidForest,  phase + 0.36f,  5.6f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3( 0.55f, 6.50f,  2.35f), crownOrigin, new Vector3(2.60f, 2.00f, 2.50f), 5, 9, cSunCanopy,  phase + 0.45f,  6.8f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3(-0.75f, 6.60f, -2.25f), crownOrigin, new Vector3(2.65f, 2.05f, 2.50f), 5, 9, cSunCanopy,  phase + 0.54f,  8.1f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3(-0.95f, 8.15f, -0.45f), crownOrigin, new Vector3(2.65f, 2.05f, 2.55f), 5, 9, cSunCanopy,  phase + 0.63f,  9.3f + variantSeed);
            b.AddOrganicFoliagePuff(new Vector3( 1.05f, 8.35f,  0.75f), crownOrigin, new Vector3(2.45f, 1.95f, 2.35f), 5, 9, cCrownGold,  phase + 0.72f, 10.7f + variantSeed);

            return b.ToMesh(floweringHoaBan ? "HoaBanTree_Mesh" : $"BroadleafTree_{variantSeed}_Mesh");
        }

        public static Mesh BuildBroadleafTreeLod1Mesh(bool floweringHoaBan)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 cMidForest = floweringHoaBan
                ? GhibliMeshBuilder.Hex("#eab3c4")
                : GhibliMeshBuilder.Hex("#66a849");
            Vector3 crownOrigin = new Vector3(0f, 6.6f, 0f);
            // 42-triangle single normal-transferred canopy dome preserving uv.x rim/flutter & sRGB vertex colors
            b.AddOrganicFoliagePuff(
                new Vector3(0.0f, 6.65f, 0.0f),
                crownOrigin,
                new Vector3(4.25f, 3.20f, 4.10f),
                rings: 4,
                sectors: 7,
                cMidForest,
                windPhase: 0.25f,
                seed: floweringHoaBan ? 4.7f : 2.3f);
            return b.ToMesh(floweringHoaBan ? "HoaBanTree_LOD1_Mesh" : "BroadleafTree_LOD1_Mesh");
        }

        public static Mesh BuildBambooAndTeaClumpMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 culmDark  = GhibliMeshBuilder.Hex("#658c44", nightGlow: 20);
            Color32 culmGold  = GhibliMeshBuilder.Hex("#93b358", nightGlow: 5);
            Color32 leafShade = GhibliMeshBuilder.Hex("#4d9144");
            Color32 leafMid   = GhibliMeshBuilder.Hex("#78ba4d");
            Color32 leafSun   = GhibliMeshBuilder.Hex("#a6d658");
            Color32 teaBush   = GhibliMeshBuilder.Hex("#3d7d44");

            // 7 gracefully arching segmented bamboo culms fanning outward from root clump (-0.8m skirt)
            Vector2[] culmBases =
            {
                new Vector2(-0.52f, -0.36f),
                new Vector2( 0.54f, -0.30f),
                new Vector2( 0.05f,  0.55f),
                new Vector2(-0.42f,  0.34f),
                new Vector2( 0.44f,  0.38f),
                new Vector2(-0.12f, -0.48f),
                new Vector2( 0.08f,  0.02f)
            };

            for (int i = 0; i < culmBases.Length; i++)
            {
                Vector2 o = culmBases[i];
                Vector2 outDir = o.sqrMagnitude > 0.01f ? o.normalized : new Vector2(0.6f, 0.8f);
                float h = 6.2f + (i % 3) * 0.95f;
                Vector3 p0 = new Vector3(o.x, -0.8f, o.y);
                Vector3 p1 = new Vector3(o.x + outDir.x * 0.28f, h * 0.45f, o.y + outDir.y * 0.28f);
                Vector3 p2 = new Vector3(o.x + outDir.x * 1.15f, h, o.y + outDir.y * 1.15f);
                b.AddTubeAlongPolyline(new[] { p0, p1, p2 }, 0.105f, 0.042f, 5, culmDark, culmGold, capEnds: false, uvMeta: new Vector2(0.32f, i * 0.14f));
            }

            // 5 airy feathery layered bamboo canopy puffs + 2 Shan Tuyết tea bush mounds at base (rings:5, sectors:9 / 5, 8)
            Vector3 crown = new Vector3(0f, 6.4f, 0f);
            b.AddOrganicFoliagePuff(new Vector3( 0.0f, 5.4f,  0.0f), crown, new Vector3(2.25f, 1.25f, 2.15f), 5, 9, leafShade, 0.15f, 2.1f);
            b.AddOrganicFoliagePuff(new Vector3(-1.1f, 6.2f,  0.6f), crown, new Vector3(2.15f, 1.20f, 2.05f), 5, 9, leafMid,   0.32f, 4.3f);
            b.AddOrganicFoliagePuff(new Vector3( 1.2f, 6.4f, -0.5f), crown, new Vector3(2.20f, 1.25f, 2.05f), 5, 9, leafMid,   0.48f, 6.5f);
            b.AddOrganicFoliagePuff(new Vector3(-0.3f, 7.2f, -0.7f), crown, new Vector3(2.05f, 1.15f, 1.95f), 5, 9, leafSun,   0.64f, 8.7f);
            b.AddOrganicFoliagePuff(new Vector3( 0.5f, 7.5f,  0.7f), crown, new Vector3(1.90f, 1.10f, 1.85f), 5, 9, leafSun,   0.80f, 10.9f);

            b.AddOrganicFoliagePuff(new Vector3(-1.15f, 0.55f, -0.65f), new Vector3(-1.15f, 0f, -0.65f), new Vector3(1.15f, 0.75f, 1.05f), 5, 8, teaBush, 0.08f, 13.1f);
            b.AddOrganicFoliagePuff(new Vector3( 1.05f, 0.48f,  0.75f), new Vector3( 1.05f, 0f,  0.75f), new Vector3(0.98f, 0.68f, 0.95f), 5, 8, leafMid, 0.12f, 15.3f);

            return b.ToMesh("BambooGrove_Mesh");
        }

        public static Mesh BuildBambooClumpLod1Mesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 leafShade = GhibliMeshBuilder.Hex("#4d9144");
            Color32 leafMid   = GhibliMeshBuilder.Hex("#78ba4d");

            // 48-triangle 2-lobe clump (24 + 24 tris) preserving uv.x rim/flutter & sRGB vertex colors
            b.AddOrganicFoliagePuff(
                new Vector3(0.0f, 6.35f, 0.0f),
                new Vector3(0.0f, 6.40f, 0.0f),
                new Vector3(2.85f, 1.85f, 2.70f),
                rings: 3,
                sectors: 6,
                leafMid,
                windPhase: 0.40f,
                seed: 4.3f);
            b.AddOrganicFoliagePuff(
                new Vector3(0.0f, 1.35f, 0.0f),
                new Vector3(0.0f, 0.60f, 0.0f),
                new Vector3(1.85f, 1.55f, 1.75f),
                rings: 3,
                sectors: 6,
                leafShade,
                windPhase: 0.14f,
                seed: 13.1f);
            return b.ToMesh("BambooGrove_LOD1_Mesh");
        }

        public static Mesh BuildMossyKarstBoulderMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // Warm buff & weathered slate stratified limestone pigments (#9c998e -> #7d837d -> grounded base)
            Color32 limestoneCrown = GhibliMeshBuilder.Hex("#a6a194", nightGlow: 4);
            Color32 limestoneBuff  = GhibliMeshBuilder.Hex("#9c998e", nightGlow: 8);
            Color32 limestoneSlate = GhibliMeshBuilder.Hex("#7d837d", nightGlow: 14);
            Color32 karstSkirt     = GhibliMeshBuilder.Hex("#757a73", nightGlow: 20);

            // Cushioned Kazuo Oga emerald & sunlit olive moss caps
            Color32 mossEmerald = GhibliMeshBuilder.Hex("#5d9e44");
            Color32 mossSunlit  = GhibliMeshBuilder.Hex("#74b14b");
            Color32 mossShade   = GhibliMeshBuilder.Hex("#48863c");

            // 1. Primary low-slung stratified warm-buff limestone outcrop plunging -4.85m into steep 35+ deg slopes!
            b.AddStratifiedKarstBoulderLobe(
                new Vector3(0.00f, 0.00f, 0.00f),
                Vector3.zero,
                new Vector3(2.38f, 1.62f, 1.88f),
                skirtBottomY: -4.85f,
                rings: 5,
                sectors: 10,
                buffUpper: limestoneCrown,
                slateMid: limestoneSlate,
                skirtDark: karstSkirt,
                seed: 1.7f);

            // 2. Interlocking east-shoulder stratified limestone shelf (-4.80m skirt, zero downhill gap!)
            b.AddStratifiedKarstBoulderLobe(
                new Vector3(1.46f, -0.34f, 0.64f),
                Vector3.zero,
                new Vector3(1.44f, 1.12f, 1.24f),
                skirtBottomY: -4.80f,
                rings: 5,
                sectors: 8,
                buffUpper: limestoneBuff,
                slateMid: limestoneSlate,
                skirtDark: karstSkirt,
                seed: 5.3f);

            // 3. Crouched west-toe limestone boulder shelf (-4.80m skirt) creating natural stepped karst silhouette
            b.AddStratifiedKarstBoulderLobe(
                new Vector3(-1.34f, -0.58f, -0.56f),
                Vector3.zero,
                new Vector3(1.30f, 0.88f, 1.16f),
                skirtBottomY: -4.80f,
                rings: 5,
                sectors: 8,
                buffUpper: limestoneBuff,
                slateMid: limestoneSlate,
                skirtDark: karstSkirt,
                seed: 9.1f);

            // 4. Asymmetric cushioned emerald moss caps nestled atop the limestone strata ledges!
            b.AddOrganicFoliagePuff(new Vector3(-0.18f, 1.48f,  0.08f), new Vector3( 0.00f, 0.20f,  0.00f), new Vector3(1.48f, 0.42f, 1.20f), 5, 8, mossEmerald, 0.02f, 3.4f);
            b.AddOrganicFoliagePuff(new Vector3( 1.28f, 0.72f,  0.58f), new Vector3( 1.35f, 0.00f,  0.58f), new Vector3(0.92f, 0.30f, 0.78f), 5,  8, mossSunlit,  0.03f, 7.1f);
            b.AddOrganicFoliagePuff(new Vector3(-0.98f, 0.26f, -0.44f), new Vector3(-1.05f, -0.2f, -0.44f), new Vector3(0.76f, 0.26f, 0.68f), 5,  8, mossShade,   0.02f, 11.6f);

            return b.ToMesh("MossyKarstBoulder_Mesh");
        }

        public static Mesh BuildMossyKarstBoulderLod1Mesh()
        {
            const int sectors = 5;
            Color32 mossCrown      = GhibliMeshBuilder.Hex("#66a348");
            Color32 limestoneCrown = GhibliMeshBuilder.Hex("#a6a194", nightGlow: 4);
            Color32 limestoneSlate = GhibliMeshBuilder.Hex("#7d837d", nightGlow: 14);
            Color32 karstSkirt     = GhibliMeshBuilder.Hex("#757a73", nightGlow: 20);
            limestoneCrown.a = 248;
            limestoneSlate.a = 232;
            karstSkirt.a = 214;

            // 3x5 watertight boulder (12 verts, 20 tris): top cap (5) + mid band (10) + deep skirt (5)
            Vector3[] verts = new Vector3[2 + sectors * 2];
            Vector3[] norms = new Vector3[verts.Length];
            Vector2[] uvs   = new Vector2[verts.Length];
            Color32[] cols  = new Color32[verts.Length];

            verts[0] = new Vector3(0f, 1.68f, 0f);
            norms[0] = Vector3.up;
            uvs[0] = Vector2.zero;
            cols[0] = mossCrown;

            int botIdx = 1 + sectors * 2;
            verts[botIdx] = new Vector3(0f, -4.40f, 0f);
            norms[botIdx] = Vector3.down;
            uvs[botIdx] = Vector2.zero;
            cols[botIdx] = karstSkirt;

            for (int s = 0; s < sectors; s++)
            {
                float a = Mathf.PI * 2f * s / sectors;
                float ca = Mathf.Cos(a);
                float sa = Mathf.Sin(a);
                float mod1 = 1.0f + 0.12f * Mathf.Sin(a * 2.0f + 1.1f);
                float mod2 = 1.0f + 0.10f * Mathf.Cos(a * 3.0f - 0.7f);

                int i1 = 1 + s;
                verts[i1] = new Vector3(ca * 2.15f * mod1, 0.88f, sa * 1.75f * mod1);
                norms[i1] = new Vector3(ca * 0.72f, 0.69f, sa * 0.72f).normalized;
                uvs[i1] = Vector2.zero;
                cols[i1] = limestoneCrown;

                int i2 = 1 + sectors + s;
                verts[i2] = new Vector3(ca * 2.60f * mod2, -0.35f, sa * 2.10f * mod2);
                norms[i2] = new Vector3(ca * 0.90f, 0.44f, sa * 0.90f).normalized;
                uvs[i2] = Vector2.zero;
                cols[i2] = limestoneSlate;
            }

            List<int> tris = new List<int>(sectors * 12);
            void AddVerifiedTri(int a, int bIdx, int c, Vector3 outwardHint)
            {
                Vector3 n = Vector3.Cross(verts[bIdx] - verts[a], verts[c] - verts[a]);
                if (Vector3.Dot(n, outwardHint) >= 0f)
                {
                    tris.Add(a); tris.Add(bIdx); tris.Add(c);
                }
                else
                {
                    tris.Add(a); tris.Add(c); tris.Add(bIdx);
                }
            }

            for (int s = 0; s < sectors; s++)
            {
                int nextS = (s + 1) % sectors;
                int r1a = 1 + s;
                int r1b = 1 + nextS;
                int r2a = 1 + sectors + s;
                int r2b = 1 + sectors + nextS;

                Vector3 outMid = ((verts[r1a] + verts[r1b] + verts[r2a] + verts[r2b]) * 0.25f);
                outMid.y = 0.25f;

                AddVerifiedTri(0, r1b, r1a, Vector3.up);
                AddVerifiedTri(r1b, r2b, r2a, outMid);
                AddVerifiedTri(r1b, r2a, r1a, outMid);
                AddVerifiedTri(r2b, botIdx, r2a, new Vector3(outMid.x, -0.5f, outMid.z));
            }

            Mesh m = new Mesh { name = "MossyKarstBoulder_LOD1_Mesh" };
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetUVs(0, uvs);
            m.SetColors(cols);
            m.SetTriangles(tris, 0, calculateBounds: true);
            return m;
        }

        public static Mesh BuildMeadowGrassTuftMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            b.AddGrassBladeTuft(0.88f, 0.25f, GhibliMeshBuilder.Hex("#58993e"), GhibliMeshBuilder.Hex("#b2d956"), 0.37f);
            return b.ToMesh("MeadowGrassTuft_Mesh");
        }

        public static Mesh BuildCumulusCloudClusterMesh(int seed)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 ivoryCrown     = GhibliMeshBuilder.Hex("#fffdf6");
            Color32 creamMid       = GhibliMeshBuilder.Hex("#f5f2ea");
            Color32 periwinkleBase = GhibliMeshBuilder.Hex("#abc1e4");

            Vector3 center = new Vector3(0f, 10f, 0f);
            float s = seed * 1.37f;

            // Lightweight low-poly billowing horizon cumulus silhouette with smooth vertex normals (sky cathedral shader carries detail!)
            b.AddGouacheCloudPuff(new Vector3(  0f, -6f,   0f), center, new Vector3(84f, 20f, 42f), 4, 6, creamMid,   periwinkleBase, s + 1.1f);
            b.AddGouacheCloudPuff(new Vector3(-36f,  8f,   4f), center, new Vector3(48f, 26f, 32f), 4, 6, ivoryCrown, periwinkleBase, s + 5.1f);
            b.AddGouacheCloudPuff(new Vector3( 34f, 10f,  -4f), center, new Vector3(50f, 30f, 34f), 4, 6, ivoryCrown, periwinkleBase, s + 6.9f);
            b.AddGouacheCloudPuff(new Vector3(  2f, 24f,   2f), center, new Vector3(44f, 32f, 30f), 4, 6, ivoryCrown, creamMid,       s + 8.4f);

            return b.ToMesh($"CumulusCloud_{seed}_Mesh");
        }

        public static Mesh BuildMistPuffMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 sprayCrown = GhibliMeshBuilder.Hex("#f5fcfd");
            Color32 sprayBase  = GhibliMeshBuilder.Hex("#cfe8ee");
            Vector3 origin = new Vector3(0f, -1.0f, 0f);

            b.AddGouacheCloudPuff(Vector3.zero, origin, new Vector3(4.6f, 3.1f, 4.6f), 9, 16, sprayCrown, sprayBase, 3.3f);
            b.AddGouacheCloudPuff(new Vector3(-2.1f, 0.9f,  0.80f), origin, new Vector3(3.1f, 2.4f, 3.0f), 9, 16, sprayCrown, sprayBase, 6.7f);
            b.AddGouacheCloudPuff(new Vector3( 2.0f, 1.1f, -0.75f), origin, new Vector3(3.2f, 2.5f, 3.1f), 9, 16, sprayCrown, sprayBase, 9.1f);

            return b.ToMesh("SpillwayMistPuff_Mesh");
        }
    }
}
