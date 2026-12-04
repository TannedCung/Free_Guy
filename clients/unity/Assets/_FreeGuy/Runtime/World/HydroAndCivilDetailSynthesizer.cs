using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// Wave-4 Studio Ghibli / Kazuo Oga Civil &amp; Hydroelectric Micro-Detail Synthesizer:
    /// - Family 02: 4 Articulated Oxide-Red Tainter Radial Gates (skinplate ribs, V-struts, trunnion hubs)
    ///              + 48-Puff Multi-Tier Billowing Waterfall Vapor Plume out in the sunlit plunge pool (-176, 44.5, 42)
    /// - Family 01: 3D Lofted NW &amp; SE Dam Crest-to-Hillside Stone/Asphalt Abutment Collars,
    ///              Detailed Secondary Intake Gantry Crane, and Dam Toe Collector Road Shrub-Planter Medians
    /// - Family 04: 220kV Switchyard 24-Fin Radiators, Conservators, 11-Shed Lathe Porcelain Bushings (EVN R/Y/B),
    ///              Open X-Braced Lattice Portal Gantries, Copper-Gold Rigid Busbars, SF6 T-Head Breakers &amp; SCADA Accents
    /// - Family 05: Sông Gâm Bridge 24m C1 Lofted Bank Approach Embankments, 14-Step Riverside Inspection Stairs,
    ///              K0 Pier-Table Collars &amp; Rainwater Scuppers
    /// - Family 06: True 8-Column Octagonal Overlook Pavilion (-4.5m battered stone skirt, wooden safety railings,
    ///              viewing benches, entry steps &amp; 2-tier octagonal terracotta roof) for se_dam_viewpoint
    /// </summary>
    public static class HydroAndCivilDetailSynthesizer
    {
        public const int DefaultMistPlumePuffCount = 48;

        /// <summary>
        /// Open plunge-pool splashdown origin (-186.5, 43.2, 20.5) positioned ~18.5m downstream of the
        /// flip-bucket lip (-176.94, 42.0, 36.22) right in the sunlit 42m plunge cauldron (ref_02 &amp; ref_05).
        /// </summary>
        public static readonly Vector3 DefaultPlungePlumeOrigin = new Vector3(-186.5f, 43.2f, 20.5f);

        public struct TainterGatePlacement
        {
            public int bayIndex;
            public Vector3 trunnionWorldPos;
            public Quaternion trunnionWorldRot;
            public float clearBayWidthM;
            public float gateRadiusM;
        }

        // Kazuo Oga Gouache Pigments (sRGB Color32; alpha = 255 for matte gouache, < 255 for nocturnal glow)
        private static readonly Color32 ColConcreteIvory     = GhibliMeshBuilder.Hex("#ebe4d4");
        private static readonly Color32 ColConcreteSunlit    = GhibliMeshBuilder.Hex("#d8d1c2");
        private static readonly Color32 ColConcreteWeathered = GhibliMeshBuilder.Hex("#a6a094");
        private static readonly Color32 ColConcreteWaterline = GhibliMeshBuilder.Hex("#787d70");
        private static readonly Color32 ColRiprapLight       = GhibliMeshBuilder.Hex("#9c9589");
        private static readonly Color32 ColRiprapStone       = GhibliMeshBuilder.Hex("#888277");
        private static readonly Color32 ColRiprapDark        = GhibliMeshBuilder.Hex("#69655d");
        private static readonly Color32 ColBuffLimestone     = GhibliMeshBuilder.Hex("#cbb896");
        private static readonly Color32 ColMossStone         = GhibliMeshBuilder.Hex("#5c7e4d");
        private static readonly Color32 ColHumusSoil         = GhibliMeshBuilder.Hex("#564434");
        private static readonly Color32 ColAsphalt           = GhibliMeshBuilder.Hex("#505760");
        private static readonly Color32 ColCreamMarking      = GhibliMeshBuilder.Hex("#f0e9d8");
        private static readonly Color32 ColAmberDash         = GhibliMeshBuilder.Hex("#e5be5c");
        private static readonly Color32 ColTerracotta        = GhibliMeshBuilder.Hex("#bd563e");
        private static readonly Color32 ColTerracottaDark    = GhibliMeshBuilder.Hex("#944331");
        private static readonly Color32 ColDarkTimber        = GhibliMeshBuilder.Hex("#4d3423");
        private static readonly Color32 ColWarmTimber        = GhibliMeshBuilder.Hex("#7f5638");
        private static readonly Color32 ColCarvedWoodLight   = GhibliMeshBuilder.Hex("#ab7b4f");
        private static readonly Color32 ColOxideRedGate      = GhibliMeshBuilder.Hex("#bc3d33");
        private static readonly Color32 ColOxideRedShade     = GhibliMeshBuilder.Hex("#922d25");
        private static readonly Color32 ColDelugeFireRed     = GhibliMeshBuilder.Hex("#cf382e");
        private static readonly Color32 ColGantryYellow      = GhibliMeshBuilder.Hex("#e3a329");
        private static readonly Color32 ColEvnBlue           = GhibliMeshBuilder.Hex("#2c5a99");
        private static readonly Color32 ColPhaseRed          = GhibliMeshBuilder.Hex("#d6382e");
        private static readonly Color32 ColPhaseYellow       = GhibliMeshBuilder.Hex("#ebb42c");
        private static readonly Color32 ColPhaseBlue         = GhibliMeshBuilder.Hex("#2964b8");
        private static readonly Color32 ColCopperBusbar      = GhibliMeshBuilder.Hex("#d89e3c");
        private static readonly Color32 ColCopperBright      = GhibliMeshBuilder.Hex("#e8b958");
        private static readonly Color32 ColPorcelainGlaze    = GhibliMeshBuilder.Hex("#e6dfd2");
        private static readonly Color32 ColPorcelainBrown    = GhibliMeshBuilder.Hex("#8c5843");
        private static readonly Color32 ColSteelGalv         = GhibliMeshBuilder.Hex("#738392");
        private static readonly Color32 ColSteelMid          = GhibliMeshBuilder.Hex("#525e6b");
        private static readonly Color32 ColSteelDark         = GhibliMeshBuilder.Hex("#323942");
        private static readonly Color32 ColRubberSeal        = GhibliMeshBuilder.Hex("#23282e");
        private static readonly Color32 ColShrubEmerald      = GhibliMeshBuilder.Hex("#5ca044");
        private static readonly Color32 ColShrubChartreuse   = GhibliMeshBuilder.Hex("#87c44d");
        private static readonly Color32 ColBlossomCoral      = GhibliMeshBuilder.Hex("#e86a58");
        private static readonly Color32 ColBlossomGold       = GhibliMeshBuilder.Hex("#f2c649");
        private static readonly Color32 ColCeladonTile       = GhibliMeshBuilder.Hex("#9eb5a5");
        private static readonly Color32 ColAmberWindow       = GhibliMeshBuilder.Hex("#ffbf5e", nightGlow: 225);
        private static readonly Color32 ColLanternBulb       = GhibliMeshBuilder.Hex("#ffd580", nightGlow: 246);
        private static readonly Color32 ColTurbineGlassBlue  = GhibliMeshBuilder.Hex("#3d5a73", nightGlow: 192);
        private static readonly Color32 ColAluminumFrame     = GhibliMeshBuilder.Hex("#b8c2cc");
        private static readonly Color32 ColAluminumBright    = GhibliMeshBuilder.Hex("#d0d9e2");
        private static readonly Color32 ColQuarryGraniteLt   = GhibliMeshBuilder.Hex("#a1a6aa");
        private static readonly Color32 ColQuarryGraniteMid  = GhibliMeshBuilder.Hex("#8d9398");
        private static readonly Color32 ColQuarryGraniteDk   = GhibliMeshBuilder.Hex("#72787e");
        private static readonly Color32 ColSluiceVoid        = GhibliMeshBuilder.Hex("#1b2a32");
        private static readonly Color32 ColTerracottaLight   = GhibliMeshBuilder.Hex("#ce6349");
        private static readonly Color32 ColVnFlagCrimson     = GhibliMeshBuilder.Hex("#d82622");
        private static readonly Color32 ColVnFlagShade       = GhibliMeshBuilder.Hex("#aa1c19");
        private static readonly Color32 ColVnStarGold        = GhibliMeshBuilder.Hex("#f7cf36");
        private static readonly Color32 ColHighwayWhite      = GhibliMeshBuilder.Hex("#faf6ec");
        private static readonly Color32 ColHighwayYellow     = GhibliMeshBuilder.Hex("#f2c238");

        private static readonly Vector2[] PorcelainBushing11ShedProfile =
        {
            new Vector2(0.30f, 0.00f),
            new Vector2(0.24f, 0.22f),
            new Vector2(0.35f, 0.34f), new Vector2(0.19f, 0.46f),
            new Vector2(0.34f, 0.58f), new Vector2(0.19f, 0.70f),
            new Vector2(0.33f, 0.82f), new Vector2(0.18f, 0.94f),
            new Vector2(0.32f, 1.06f), new Vector2(0.18f, 1.18f),
            new Vector2(0.31f, 1.30f), new Vector2(0.17f, 1.42f),
            new Vector2(0.30f, 1.54f), new Vector2(0.17f, 1.66f),
            new Vector2(0.29f, 1.78f), new Vector2(0.16f, 1.90f),
            new Vector2(0.28f, 2.02f), new Vector2(0.16f, 2.14f),
            new Vector2(0.27f, 2.26f), new Vector2(0.15f, 2.38f),
            new Vector2(0.26f, 2.50f), new Vector2(0.15f, 2.62f),
            new Vector2(0.25f, 2.74f), new Vector2(0.14f, 2.88f),
            new Vector2(0.18f, 3.08f),
            new Vector2(0.02f, 3.16f)
        };

        private static readonly Vector2[] PorcelainInsulator9ShedProfile =
        {
            new Vector2(0.04f, 0.00f),
            new Vector2(0.21f, 0.10f), new Vector2(0.10f, 0.22f),
            new Vector2(0.21f, 0.34f), new Vector2(0.10f, 0.46f),
            new Vector2(0.21f, 0.58f), new Vector2(0.10f, 0.70f),
            new Vector2(0.21f, 0.82f), new Vector2(0.10f, 0.94f),
            new Vector2(0.21f, 1.06f), new Vector2(0.10f, 1.18f),
            new Vector2(0.21f, 1.30f), new Vector2(0.10f, 1.42f),
            new Vector2(0.21f, 1.54f), new Vector2(0.10f, 1.66f),
            new Vector2(0.21f, 1.78f), new Vector2(0.10f, 1.90f),
            new Vector2(0.20f, 2.02f), new Vector2(0.04f, 2.12f)
        };

        private static readonly Vector2[] PavilionColumnProfile =
        {
            new Vector2(0.02f, 0.00f),
            new Vector2(0.22f, 0.02f),
            new Vector2(0.20f, 0.45f),
            new Vector2(0.19f, 1.85f),
            new Vector2(0.17f, 2.85f),
            new Vector2(0.22f, 3.02f),
            new Vector2(0.22f, 3.16f),
            new Vector2(0.02f, 3.18f)
        };

        private static readonly Vector2[] PavilionStonePadProfile =
        {
            new Vector2(0.02f, -0.08f),
            new Vector2(0.38f, -0.08f),
            new Vector2(0.36f,  0.10f),
            new Vector2(0.30f,  0.24f),
            new Vector2(0.23f,  0.34f),
            new Vector2(0.02f,  0.35f)
        };

        private static readonly Vector2[] PavilionLotusFinialProfile =
        {
            new Vector2(0.02f, 0.00f),
            new Vector2(0.32f, 0.06f),
            new Vector2(0.20f, 0.22f),
            new Vector2(0.28f, 0.42f),
            new Vector2(0.13f, 0.68f),
            new Vector2(0.19f, 0.86f),
            new Vector2(0.06f, 1.16f),
            new Vector2(0.01f, 1.34f)
        };

        // =====================================================================
        // 1. FAMILY 02 — ARTICULATED TAINTER RADIAL GATES & 48-PUFF VAPOR PLUME
        // =====================================================================

        /// <summary>
        /// Computes exact world-space trunnion pivot transforms for the 4 NW spillway bays.
        /// Local +X is the horizontal trunnion pin axis across the bay; +X Euler rotation lifts the gate leaf open.
        /// </summary>
        public static TainterGatePlacement[] GetSpillwayTainterGatePlacements(
            SpillwayManifest sp,
            HydraulicDatumManifest hyd)
        {
            float weirY = hyd != null ? hyd.spillway_weir_y : 89.5f;
            Vector3 weirOrigin = (sp != null && sp.stations != null && sp.stations.Length > 0)
                ? new Vector3(sp.stations[0].x, weirY, sp.stations[0].z)
                : new Vector3(-103.02f, weirY, 154.59f);

            Vector2 flowDir2 = (sp != null && sp.flow_dir_xz != null && sp.flow_dir_xz.Length >= 2)
                ? new Vector2(sp.flow_dir_xz[0], sp.flow_dir_xz[1]).normalized
                : new Vector2(-0.5297f, -0.8482f).normalized;

            Vector3 flowFwd = new Vector3(flowDir2.x, 0f, flowDir2.y);
            Vector3 weirRight = new Vector3(flowFwd.z, 0f, -flowFwd.x);
            Quaternion weirRot = Quaternion.LookRotation(flowFwd, Vector3.up);

            float totalW = (sp != null && sp.weir_width_m > 10f) ? sp.weir_width_m : 91.1f;
            float bayPitch = totalW / 4.0f;
            float clearBayW = bayPitch - 4.4f;

            TainterGatePlacement[] placements = new TainterGatePlacement[4];
            for (int bay = 0; bay < 4; bay++)
            {
                float bayMid = -totalW * 0.5f + (bay + 0.5f) * bayPitch;
                Vector3 bayOrigin = weirOrigin + weirRight * bayMid;
                Vector3 trunnionCenter = bayOrigin + flowFwd * 9.6f + Vector3.up * 4.4f;
                placements[bay] = new TainterGatePlacement
                {
                    bayIndex = bay,
                    trunnionWorldPos = trunnionCenter,
                    trunnionWorldRot = weirRot,
                    clearBayWidthM = clearBayW,
                    gateRadiusM = 9.25f
                };
            }
            return placements;
        }

        /// <summary>
        /// Builds a lush 7-lobe Kazuo Oga cauliflower vapor puff mesh for the 48-puff plunge-pool waterfall plume.
        /// </summary>
        public static Mesh BuildBillowingMistPuffMesh(int variant = 0)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 sprayCrown = GhibliMeshBuilder.Hex("#f7fdfe");
            Color32 sprayBelly = GhibliMeshBuilder.Hex("#c9e5ec");
            Vector3 clusterOrigin = new Vector3(0f, -1.85f, 0f);
            float s = 2.7f + (variant % 3) * 4.3f;

            b.AddGouacheCloudPuff(Vector3.zero, clusterOrigin, new Vector3(5.8f, 3.9f, 5.6f), 8, 14, sprayCrown, sprayBelly, s);
            b.AddGouacheCloudPuff(new Vector3(-3.1f, 0.85f,  1.25f), clusterOrigin, new Vector3(4.1f, 3.1f, 3.9f), 7, 12, sprayCrown, sprayBelly, s + 3.1f);
            b.AddGouacheCloudPuff(new Vector3( 3.0f, 1.15f, -1.05f), clusterOrigin, new Vector3(4.2f, 3.3f, 4.0f), 7, 12, sprayCrown, sprayBelly, s + 6.4f);
            b.AddGouacheCloudPuff(new Vector3( 0.5f, 2.35f,  0.35f), clusterOrigin, new Vector3(3.8f, 3.2f, 3.7f), 7, 12, sprayCrown, sprayBelly, s + 9.8f);
            b.AddGouacheCloudPuff(new Vector3(-1.6f, -0.45f, -2.45f), clusterOrigin, new Vector3(3.9f, 2.5f, 3.6f), 6, 10, sprayCrown, sprayBelly, s + 13.2f);
            b.AddGouacheCloudPuff(new Vector3( 1.9f, -0.35f,  2.35f), clusterOrigin, new Vector3(3.7f, 2.4f, 3.5f), 6, 10, sprayCrown, sprayBelly, s + 16.5f);

            return b.ToMesh($"SpillwayBillowingMistPuff_{variant}_Mesh");
        }

        /// <summary>
        /// Zero-GC kinematic evaluator for the 48-puff 3-tier waterfall vapor plume centered at (-176, 44.5, 42),
        /// staying 100% in the sunlit plunge pool clear of the NW canyon bluff overhang.
        /// </summary>
        public static void EvaluateMistPuffTransform(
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
            int tier = index % 3; // 0 = impact cauldron base, 1 = mid billowing column, 2 = high sunlit crown turrets
            int tierIdx = index / 3;
            int tierCount = Mathf.Max(1, (safeCount + 2) / 3);

            float seed = (index * 0.6180339f) % 1.0f;
            float rate = (tier == 0 ? 0.28f : (tier == 1 ? 0.21f : 0.16f)) * (0.82f + 0.18f * flowVigor);
            float phaseOffset = tierIdx / (float)tierCount + seed * 0.17f;
            float life = (elapsedSec * rate + phaseOffset) % 1.0f;
            if (life < 0f) life += 1.0f;

            // Transverse chute lip axis (NW-SE): (-0.8482, 0, +0.5297); SW downstream drift (-0.5297, 0, -0.8482)
            const float rightX = -0.8482f;
            const float rightZ = 0.5297f;
            const float downFlowX = -0.5297f;
            const float downFlowZ = -0.8482f;

            float lateralSlot = ((tierIdx + 0.5f) / tierCount) * 2.0f - 1.0f; // [-1 .. +1] across 48m splashdown curtain
            float swirlAng = index * 2.399963f + elapsedSec * 0.20f;
            float swirlR = (2.8f + life * (tier == 0 ? 9.5f : 12.5f)) * (0.72f + 0.28f * seed);

            float acrossCurtainM = lateralSlot * (tier == 0 ? 22.0f : (tier == 1 ? 18.0f : 13.5f));
            float driftDownM = life * (tier == 0 ? 18.0f : 14.0f);
            float x = plumeOrigin.x + rightX * acrossCurtainM + Mathf.Cos(swirlAng) * swirlR + downFlowX * driftDownM;
            float z = plumeOrigin.z + rightZ * acrossCurtainM + Mathf.Sin(swirlAng) * (swirlR * 0.82f) + downFlowZ * driftDownM;

            float riseMax = (tier == 0 ? 7.5f : (tier == 1 ? 14.5f : 21.5f)) * flowVigor;
            float baseLift = tier == 0 ? -0.8f : (tier == 1 ? 1.8f : 5.0f);
            float y = plumeOrigin.y + baseLift + Mathf.Pow(life, 0.82f) * riseMax;

            // Broad cohesive billow envelope so overlapping vapor clouds read as one continuous veil (no detached spheres)
            float grow = Mathf.SmoothStep(0.0f, 1.0f, Mathf.Clamp01(life / 0.22f));
            float fade = 1.0f - Mathf.SmoothStep(0.60f, 1.0f, life);
            float env = Mathf.Max(0.18f, grow * (0.34f + 0.66f * fade));

            float sizeTier = tier == 0 ? 2.25f : (tier == 1 ? 2.50f : 2.05f);
            float sx = env * sizeTier * (0.90f + 0.22f * seed) * Mathf.Clamp(flowVigor, 0.65f, 1.25f);
            float sy = sx * (tier == 0 ? 0.62f : (tier == 1 ? 0.78f : 0.86f));

            worldPos = new Vector3(x, y, z);
            worldRot = Quaternion.Euler(0f, (index * 47.0f + elapsedSec * 6.5f) % 360.0f, 0f);
            localScale = new Vector3(sx, sy, sx);
        }

        // =====================================================================
        // 2. FAMILY 01 — DAM ABUTMENTS, SECONDARY GANTRY & TOE SHRUB PLANTERS
        // =====================================================================

        public static Mesh BuildDamAndCrestAccentsMesh(
            WorldVectorsManifest manifest,
            Vector2[] damCrestXZ,
            WorldHeightSampler sampler)
        {
            if (manifest == null)
            {
                return BuildDamAndCrestAccentsMesh(damCrestXZ, null, null, sampler, null);
            }
            return BuildDamAndCrestAccentsMesh(damCrestXZ, manifest.spillway, manifest.hydraulics, sampler, manifest.roads);
        }

        /// <summary>
        /// Synthesizes:
        /// (a) 3D lofted NW &amp; SE stone/asphalt crest-to-hillside abutment transition collars,
        /// (b) Detailed secondary intake gantry crane (bogies, A-frame legs, trolley, hoist drum, caged ladder &amp; handrails),
        /// (c) Manicured Ghibli shrub-planter medians along the dam toe collector road (DL 279).
        /// </summary>
        public static Mesh BuildDamAndCrestAccentsMesh(
            Vector2[] damCrestXZ,
            SpillwayManifest spillway,
            HydraulicDatumManifest hyd,
            WorldHeightSampler sampler,
            RoadSplineManifest[] roads = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            float crestY = hyd != null ? hyd.dam_crest_y : 96.5f;

            if (damCrestXZ != null && damCrestXZ.Length >= 2)
            {
                RoadSplineManifest crestRoad = FindRoadById(roads, "dam_crest_road");

                // 1A. NW Crest-to-Hillside Lofted Stone/Asphalt Abutment Collar
                Vector2 nwEnd = damCrestXZ[0];
                Vector2 nwNext = damCrestXZ[1];
                Vector2 nwOut = (nwEnd - nwNext).normalized;
                AppendDamAbutmentCollar(b, nwEnd, nwOut, crestY, lengthM: 26.0f, isNorthWest: true, crestRoad, sampler);

                // 1B. SE Crest-to-Hillside Lofted Stone/Asphalt Abutment Collar
                Vector2 seEnd = damCrestXZ[damCrestXZ.Length - 1];
                Vector2 sePrev = damCrestXZ[damCrestXZ.Length - 2];
                Vector2 seOut = (seEnd - sePrev).normalized;
                AppendDamAbutmentCollar(b, seEnd, seOut, crestY, lengthM: 28.0f, isNorthWest: false, crestRoad, sampler);

                // 2. Detailed Secondary Intake Gantry Crane on Powerhouse Intake Crest (x ~ -18m)
                AppendSecondaryIntakeGantryOnCrest(b, damCrestXZ, spillway, crestY);
            }

            // 3. Manicured Studio Ghibli Shrub-Planter Medians Along Dam Toe Collector Road (DL 279)
            AppendDamToeShrubPlanterMedians(b, damCrestXZ, roads, sampler);

            return b.ToMesh("DamAndCrestAccents_Mesh");
        }

        private static void AppendDamAbutmentCollar(
            GhibliMeshBuilder b,
            Vector2 damEndXZ,
            Vector2 outDirXZ,
            float crestY,
            float lengthM,
            bool isNorthWest,
            RoadSplineManifest crestRoad,
            WorldHeightSampler sampler)
        {
            const int slices = 16;
            const float overlapInDamM = -2.5f;
            Vector3[] centers = new Vector3[slices + 1];
            Vector3[] rights = new Vector3[slices + 1];

            // Locate nearest station on dam_crest_road if available for C1 curved hillside alignment
            SplineKnot3D[] knots = crestRoad != null ? crestRoad.knots : null;
            int nearestIdx = -1;
            int knotStepDir = 1;
            if (knots != null && knots.Length >= 3)
            {
                float bestD2 = float.MaxValue;
                for (int i = 0; i < knots.Length; i++)
                {
                    float dx = knots[i].x - damEndXZ.x;
                    float dz = knots[i].z - damEndXZ.y;
                    float d2 = dx * dx + dz * dz;
                    if (d2 < bestD2)
                    {
                        bestD2 = d2;
                        nearestIdx = i;
                    }
                }
                if (bestD2 > 1600f)
                {
                    nearestIdx = -1;
                }
                else
                {
                    int iNext = Mathf.Min(knots.Length - 1, nearestIdx + 1);
                    int iPrev = Mathf.Max(0, nearestIdx - 1);
                    Vector2 kTan = new Vector2(knots[iNext].x - knots[iPrev].x, knots[iNext].z - knots[iPrev].z);
                    knotStepDir = Vector2.Dot(kTan, outDirXZ) >= 0f ? 1 : -1;
                }
            }

            Vector3[][] stoneStations = new Vector3[slices + 1][];
            Color32[] stoneStationCols = new Color32[slices + 1];
            Vector3[][] asphaltStations = new Vector3[slices + 1][];
            Color32[] asphaltCols = new Color32[slices + 1];

            for (int s = 0; s <= slices; s++)
            {
                float u = s / (float)slices;
                float distM = Mathf.Lerp(overlapInDamM, lengthM, u);
                float outU = Mathf.Clamp01(distM / Mathf.Max(1f, lengthM));

                Vector2 straightXZ = damEndXZ + outDirXZ * distM;
                Vector2 tanXZ = outDirXZ;

                if (nearestIdx >= 0 && distM > 0f)
                {
                    SamplePolylineFromIndex(knots, nearestIdx, knotStepDir, distM, out Vector2 roadXZ, out Vector2 roadTan);
                    float splineBlend = SmoothStep01(0.15f, 0.78f, outU);
                    straightXZ = Vector2.Lerp(straightXZ, roadXZ, splineBlend);
                    Vector2 blendedTan = Vector2.Lerp(outDirXZ, roadTan, splineBlend);
                    if (blendedTan.sqrMagnitude > 1e-5f) tanXZ = blendedTan.normalized;
                }

                Vector3 right = new Vector3(tanXZ.y, 0f, -tanXZ.x);
                float hC = sampler != null ? sampler.SampleTerrainHeight(straightXZ.x, straightXZ.y) : crestY;
                float hL = sampler != null ? sampler.SampleTerrainHeight(straightXZ.x - right.x * 5.8f, straightXZ.y - right.z * 5.8f) : hC;
                float hR = sampler != null ? sampler.SampleTerrainHeight(straightXZ.x + right.x * 5.8f, straightXZ.y + right.z * 5.8f) : hC;
                float maxTerrain = Mathf.Max(hC, Mathf.Max(hL, hR));

                float gradeBlend = outU * outU * (3f - 2f * outU);
                float yRoad = Mathf.Lerp(crestY + 0.03f, hC + 0.08f, gradeBlend);
                if (distM > 1.0f)
                {
                    yRoad = Mathf.Max(yRoad, maxTerrain + Mathf.Lerp(0.10f, 0.05f, outU));
                }

                float halfAsphTop = Mathf.Lerp(5.8f, 4.5f, gradeBlend);
                float halfStoneTop = halfAsphTop + 0.95f;
                float halfStoneBot = halfStoneTop + 3.4f;
                float yStoneBot = Mathf.Min(hC - 5.2f, yRoad - 6.6f);

                Vector3 c = new Vector3(straightXZ.x, yRoad, straightXZ.y);
                centers[s] = c;
                rights[s] = right;

                stoneStations[s] = new[]
                {
                    new Vector3(c.x, yRoad - 0.05f, c.z) - right * halfStoneTop,
                    new Vector3(c.x, yStoneBot,     c.z) - right * halfStoneBot,
                    new Vector3(c.x, yStoneBot,     c.z) + right * halfStoneBot,
                    new Vector3(c.x, yRoad - 0.05f, c.z) + right * halfStoneTop
                };
                stoneStationCols[s] = (s % 2 == 0) ? ColBuffLimestone : ColRiprapLight;

                asphaltStations[s] = new[]
                {
                    new Vector3(c.x, yRoad + 0.03f, c.z) - right * halfAsphTop,
                    new Vector3(c.x, yRoad - 0.20f, c.z) - right * (halfAsphTop + 0.16f),
                    new Vector3(c.x, yRoad - 0.20f, c.z) + right * (halfAsphTop + 0.16f),
                    new Vector3(c.x, yRoad + 0.03f, c.z) + right * halfAsphTop
                };
                asphaltCols[s] = ColAsphalt;
            }

            b.AddLoftedCrossSections(stoneStations, stoneStationCols, capStart: true, capEnd: true);
            b.AddLoftedCrossSections(asphaltStations, asphaltCols, capStart: true, capEnd: true);

            // Stone curbs, W-beam transition guardrails, lane stripes & portal masonry pillars
            for (int s = 0; s < slices; s++)
            {
                Vector3 a = centers[s];
                Vector3 c = centers[s + 1];
                Vector3 seg = c - a;
                float segLen = seg.magnitude;
                if (segLen < 0.15f) continue;

                Quaternion sRot = Quaternion.LookRotation(seg / segLen, Vector3.up);
                Vector3 mid = (a + c) * 0.5f;
                Vector3 rDir = (rights[s] + rights[s + 1]).normalized;
                float uMid = (s + 0.5f) / slices;
                float halfW = Mathf.Lerp(5.8f, 4.5f, uMid * uMid * (3f - 2f * uMid));

                b.AddBox(mid - rDir * (halfW - 0.35f) + Vector3.up * 0.05f, new Vector3(0.16f, 0.04f, segLen), ColCreamMarking, sRot);
                b.AddBox(mid + rDir * (halfW - 0.35f) + Vector3.up * 0.05f, new Vector3(0.16f, 0.04f, segLen), ColCreamMarking, sRot);
                if (s % 2 == 0)
                {
                    b.AddBox(mid + Vector3.up * 0.055f, new Vector3(0.24f, 0.04f, segLen * 0.56f), ColCreamMarking, sRot);
                }

                float curbFade = 1.0f - SmoothStep01(0.55f, 0.98f, uMid);
                if (curbFade > 0.08f)
                {
                    foreach (float side in new[] { -1f, 1f })
                    {
                        Vector3 curbPos = mid + rDir * (side * (halfW + 0.45f)) + Vector3.up * (0.14f * curbFade);
                        b.AddBox(curbPos, new Vector3(0.68f, 0.32f * curbFade + 0.12f, segLen + 0.08f), ColConcreteSunlit, sRot);
                        b.AddBox(mid + rDir * (side * (halfW + 0.72f)) + Vector3.up * 0.62f, new Vector3(0.12f, 0.22f, segLen + 0.06f), ColSteelGalv, sRot);
                        b.AddBox(a + rDir * (side * (halfW + 0.75f)) + Vector3.up * 0.44f, new Vector3(0.14f, 0.88f, 0.14f), ColSteelDark, sRot);
                    }
                }
            }

            // Portal dressed-stone abutment bollards & flanking hillside shrubs (strictly outside roadway)
            Quaternion portalRot = Quaternion.LookRotation(new Vector3(outDirXZ.x, 0f, outDirXZ.y), Vector3.up);
            Vector3 pAnchor = centers[2];
            foreach (float side in new[] { -1f, 1f })
            {
                Vector3 pillarBase = pAnchor + rights[2] * (side * 6.55f) - Vector3.up * 3.8f;
                b.AddFrustumBox(pillarBase, new Vector2(1.85f, 2.2f), new Vector2(1.35f, 1.65f), 4.95f, ColRiprapDark, ColBuffLimestone, portalRot);
                b.AddBox(pillarBase + Vector3.up * 5.05f, new Vector3(1.52f, 0.22f, 1.82f), ColConcreteIvory, portalRot);
                b.AddBox(pillarBase + Vector3.up * 5.32f, new Vector3(0.32f, 0.34f, 0.32f), ColLanternBulb, portalRot);

                if (sampler != null)
                {
                    Vector3 shrubAnchor = centers[7] + rights[7] * (side * 8.6f);
                    float shY = sampler.SampleTerrainHeight(shrubAnchor.x, shrubAnchor.z);
                    if (shY > sampler.SampleWaterSurfaceY(shrubAnchor.x, shrubAnchor.z) + 0.8f)
                    {
                        Vector3 shPos = new Vector3(shrubAnchor.x, shY, shrubAnchor.z);
                        b.AddStratifiedKarstBoulderLobe(shPos + Vector3.up * 0.35f, shPos, new Vector3(1.35f, 0.92f, 1.15f), shY - 1.8f, 5, 8, ColBuffLimestone, ColRiprapStone, ColRiprapDark, isNorthWest ? 2.1f : 5.4f);
                        b.AddOrganicFoliagePuff(shPos + new Vector3(0.6f * side, 0.85f, 0.4f), shPos, new Vector3(1.45f, 1.05f, 1.35f), 4, 7, ColShrubChartreuse, 0.2f, side > 0 ? 1.7f : 4.3f);
                    }
                }
            }
        }

        private static void AppendSecondaryIntakeGantryOnCrest(
            GhibliMeshBuilder b,
            Vector2[] damCrestXZ,
            SpillwayManifest spillway,
            float crestY)
        {
            Vector2 weirCenter = (spillway != null && spillway.weir_center_xz != null && spillway.weir_center_xz.Length >= 2)
                ? new Vector2(spillway.weir_center_xz[0], spillway.weir_center_xz[1])
                : new Vector2(-103.02f, 154.59f);
            float spillwayGapR = (spillway != null ? spillway.weir_width_m : 91.1f) * 0.505f;

            // Match the exact resampled station on the intake run near x = -18m
            Vector3 gantryCrestPt = new Vector3(-18.04f, crestY, 102.18f);
            Vector3 crestTangent = new Vector3(0.933f, 0f, -0.359f);
            bool found = false;

            for (int i = 0; i < damCrestXZ.Length - 1 && !found; i++)
            {
                Vector2 p0 = damCrestXZ[i];
                Vector2 p1 = damCrestXZ[i + 1];
                float segLen = Vector2.Distance(p0, p1);
                int steps = Mathf.Max(1, Mathf.CeilToInt(segLen / 14.0f));
                for (int s = 0; s <= steps; s++)
                {
                    Vector2 pt = Vector2.Lerp(p0, p1, s / (float)steps);
                    if (Vector2.Distance(pt, weirCenter) < spillwayGapR) continue;
                    if (Mathf.Abs(pt.x - (-18.0f)) < 11.5f)
                    {
                        gantryCrestPt = new Vector3(pt.x, crestY, pt.y);
                        Vector2 d2 = (p1 - p0).normalized;
                        crestTangent = new Vector3(d2.x, 0f, d2.y);
                        found = true;
                        break;
                    }
                }
            }

            Vector3 dnRight = new Vector3(crestTangent.z, 0f, -crestTangent.x); // SW downstream
            Vector3 railCenter = gantryCrestPt - dnRight * 2.2f;
            Quaternion cRot = Quaternion.LookRotation(crestTangent, Vector3.up);
            Vector3 GP(float xCross, float y, float zAlong) => railCenter + cRot * new Vector3(xCross, y, zAlong);

            const float railGaugeX = 5.4f;
            const float legSpanZ = 8.4f;
            const float girderY = 8.15f;

            // 1. Twin steel crane rails embedded along the intake monolith crest + end buffer stops
            foreach (float sx in new[] { -1f, 1f })
            {
                float rx = sx * (railGaugeX * 0.5f);
                b.AddBox(GP(rx, 0.10f, 0f), new Vector3(0.24f, 0.20f, 22.0f), ColSteelDark, cRot);
                b.AddBox(GP(rx, 0.34f, -10.6f), new Vector3(0.44f, 0.46f, 0.42f), ColGantryYellow, cRot);
                b.AddBox(GP(rx, 0.34f,  10.6f), new Vector3(0.44f, 0.46f, 0.42f), ColGantryYellow, cRot);
            }

            // 2. 4 Bogie Wheel End-Trucks, Tapered A-Frame Portal Legs & Cross-Bracing
            foreach (float sx in new[] { -1f, 1f })
            {
                float rx = sx * (railGaugeX * 0.5f);
                foreach (float sz in new[] { -1f, 1f })
                {
                    float fz = sz * (legSpanZ * 0.5f);
                    b.AddBox(GP(rx, 0.42f, fz), new Vector3(0.76f, 0.68f, 2.35f), ColSteelDark, cRot);
                    b.AddCylinderY(GP(rx - 0.42f, 0.32f, fz - 0.68f), 0.84f, 0.28f, 0.28f, 8, ColSteelGalv, cRot * Quaternion.Euler(0f, 0f, -90f));
                    b.AddCylinderY(GP(rx - 0.42f, 0.32f, fz + 0.68f), 0.84f, 0.28f, 0.28f, 8, ColSteelGalv, cRot * Quaternion.Euler(0f, 0f, -90f));

                    Vector3 foot = GP(rx, 0.72f, fz);
                    Vector3 knee = GP(rx, girderY, fz * 0.84f);
                    AppendStrutBox(b, foot, knee, 0.48f, 0.52f, ColGantryYellow);
                }

                // Side K-brace & horizontal portal tie-beam
                AppendStrutBox(b, GP(rx, 4.1f, -legSpanZ * 0.45f), GP(rx, 4.1f, legSpanZ * 0.45f), 0.34f, 0.36f, ColGantryYellow);
                AppendStrutBox(b, GP(rx, 1.1f, -legSpanZ * 0.47f), GP(rx, 4.1f, 0f), 0.18f, 0.18f, ColSteelGalv);
                AppendStrutBox(b, GP(rx, 1.1f,  legSpanZ * 0.47f), GP(rx, 4.1f, 0f), 0.18f, 0.18f, ColSteelGalv);
            }

            // End cross-portal tie girders & diagonal sway braces
            foreach (float sz in new[] { -1f, 1f })
            {
                float kz = sz * (legSpanZ * 0.42f);
                b.AddBox(GP(0f, girderY - 0.35f, kz), new Vector3(railGaugeX + 1.2f, 0.68f, 0.62f), ColGantryYellow, cRot);
                AppendStrutBox(b, GP(-railGaugeX * 0.48f, 4.1f, kz), GP(railGaugeX * 0.48f, girderY - 0.4f, kz), 0.16f, 0.16f, ColSteelGalv);
                AppendStrutBox(b, GP( railGaugeX * 0.48f, 4.1f, kz), GP(-railGaugeX * 0.48f, girderY - 0.4f, kz), 0.16f, 0.16f, ColSteelGalv);
            }

            // 3. Twin Overhead Walked Box-Girders + Full Perimeter Safety Handrails
            foreach (float sx in new[] { -1f, 1f })
            {
                float gx = sx * (railGaugeX * 0.46f);
                b.AddBox(GP(gx, girderY + 0.55f, 0f), new Vector3(0.86f, 1.25f, legSpanZ + 2.4f), ColGantryYellow, cRot);
                b.AddBox(GP(gx + sx * 0.52f, girderY + 1.15f, 0f), new Vector3(0.65f, 0.08f, legSpanZ + 2.4f), ColSteelGalv, cRot);

                float railX = gx + sx * 0.80f;
                b.AddBox(GP(railX, girderY + 2.15f, 0f), new Vector3(0.07f, 0.07f, legSpanZ + 2.4f), ColSteelGalv, cRot);
                b.AddBox(GP(railX, girderY + 1.68f, 0f), new Vector3(0.05f, 0.05f, legSpanZ + 2.4f), ColSteelGalv, cRot);
                for (int p = -4; p <= 4; p++)
                {
                    b.AddBox(GP(railX, girderY + 1.68f, p * 1.28f), new Vector3(0.06f, 0.98f, 0.06f), ColSteelGalv, cRot);
                }
            }

            // 4. Traversing Hoist Trolley, Grooved Wire-Rope Drum, Gearbox, Machinery House & Trashrack Hook Beam
            b.AddBox(GP(0f, girderY + 1.32f, 0f), new Vector3(railGaugeX + 0.3f, 0.38f, 4.2f), ColSteelDark, cRot);
            b.AddCylinderY(GP(-1.35f, girderY + 1.95f, -0.55f), 2.7f, 0.56f, 0.56f, 10, ColSteelGalv, cRot * Quaternion.Euler(0f, 0f, -90f));
            b.AddBox(GP(1.55f, girderY + 1.95f, -0.55f), new Vector3(0.95f, 0.92f, 1.15f), ColEvnBlue, cRot);

            // Oxide-red hoist weather house + pitched roof + glowing operator cab overlooking upstream trashrack
            b.AddBox(GP(0f, girderY + 2.35f, 0.35f), new Vector3(3.4f, 1.95f, 3.8f), ColOxideRedGate, cRot);
            b.AddGableRoof(GP(0f, girderY + 3.32f, 0.35f), 3.8f, 0.55f, 4.2f, ColTerracottaDark, ColOxideRedGate, cRot);
            b.AddBox(GP(-1.95f, girderY + 0.65f, 1.85f), new Vector3(1.55f, 1.85f, 1.65f), ColGantryYellow, cRot);
            b.AddBox(GP(-2.74f, girderY + 0.72f, 1.85f), new Vector3(0.10f, 0.95f, 1.15f), ColAmberWindow, cRot);

            // Suspended trashrack grappling beam & 4 taut hoist cables
            const float beamY = 4.65f;
            b.AddBox(GP(-0.35f, beamY, 0f), new Vector3(0.75f, 0.52f, 4.6f), ColGantryYellow, cRot);
            b.AddBox(GP(-0.35f, beamY - 0.36f, -1.6f), new Vector3(0.32f, 0.42f, 0.32f), ColSteelDark, cRot);
            b.AddBox(GP(-0.35f, beamY - 0.36f,  1.6f), new Vector3(0.32f, 0.42f, 0.32f), ColSteelDark, cRot);
            foreach (float cz in new[] { -1.55f, -0.52f, 0.52f, 1.55f })
            {
                b.AddTubeAlongPolyline(new[] { GP(-0.35f, beamY + 0.25f, cz), GP(-0.35f, girderY + 1.55f, cz * 0.45f - 0.35f) }, 0.045f, 0.045f, 4, ColSteelDark, ColSteelDark);
            }

            // 5. Caged Safety Access Ladder (14 rungs + 6 safety hoops) up the NW downstream leg
            float ladX = railGaugeX * 0.5f + 0.42f;
            float ladZ = -legSpanZ * 0.46f;
            b.AddBox(GP(ladX, 4.8f, ladZ - 0.24f), new Vector3(0.06f, 8.8f, 0.06f), ColSteelGalv, cRot);
            b.AddBox(GP(ladX, 4.8f, ladZ + 0.24f), new Vector3(0.06f, 8.8f, 0.06f), ColSteelGalv, cRot);
            for (int rg = 0; rg < 14; rg++)
            {
                float ry = 0.85f + rg * 0.58f;
                b.AddBox(GP(ladX, ry, ladZ), new Vector3(0.05f, 0.05f, 0.48f), ColSteelGalv, cRot);
            }
            for (int hp = 0; hp < 6; hp++)
            {
                float hy = 2.6f + hp * 1.15f;
                b.AddTorusRing(GP(ladX + 0.34f, hy, ladZ), 0.38f, 0.028f, 8, 4, ColSteelGalv, cRot);
            }
        }

        private static void AppendDamToeShrubPlanterMedians(
            GhibliMeshBuilder b,
            Vector2[] damCrestXZ,
            RoadSplineManifest[] roads,
            WorldHeightSampler sampler)
        {
            RoadSplineManifest phRoad = FindRoadById(roads, "powerhouse_road");
            List<Vector3> planterAnchors = new List<Vector3>(12);
            List<Vector3> planterTangents = new List<Vector3>(12);

            if (phRoad != null && phRoad.knots != null && phRoad.knots.Length >= 20)
            {
                // Sample powerhouse_road along the rockfill dam toe corridor (x in 65..285, z in -310..5)
                float accumM = 0f;
                for (int i = 1; i < phRoad.knots.Length - 1; i++)
                {
                    Vector3 pPrev = phRoad.knots[i - 1].ToVector3();
                    Vector3 pCur  = phRoad.knots[i].ToVector3();
                    Vector3 pNext = phRoad.knots[i + 1].ToVector3();
                    accumM += Vector2.Distance(new Vector2(pPrev.x, pPrev.z), new Vector2(pCur.x, pCur.z));

                    if (pCur.x >= 68.0f && pCur.x <= 280.0f && pCur.z >= -308.0f && pCur.z <= 5.0f && accumM >= 32.0f)
                    {
                        accumM = 0f;
                        Vector3 tan = pNext - pPrev;
                        tan.y = 0f;
                        if (tan.sqrMagnitude < 1e-4f) continue;
                        tan.Normalize();
                        planterAnchors.Add(pCur);
                        planterTangents.Add(tan);
                        if (planterAnchors.Count >= 9) break;
                    }
                }
            }
            else if (damCrestXZ != null && damCrestXZ.Length >= 10)
            {
                for (int i = 6; i < damCrestXZ.Length - 1; i++)
                {
                    Vector2 a = damCrestXZ[i];
                    Vector2 c = damCrestXZ[i + 1];
                    Vector2 dir = (c - a).normalized;
                    Vector2 swRight = new Vector2(dir.y, -dir.x);
                    Vector2 toeXZ = Vector2.Lerp(a, c, 0.5f) + swRight * 82.0f;
                    float ty = sampler != null ? sampler.SampleTerrainHeight(toeXZ.x, toeXZ.y) : 67.5f;
                    planterAnchors.Add(new Vector3(toeXZ.x, ty, toeXZ.y));
                    planterTangents.Add(new Vector3(dir.x, 0f, dir.y));
                }
            }

            for (int idx = 0; idx < planterAnchors.Count; idx++)
            {
                Vector3 roadPt = planterAnchors[idx];
                Vector3 tan = planterTangents[idx];
                Vector3 right = new Vector3(tan.z, 0f, -tan.x);

                // Seat manicured planter median neatly along the uphill dam-toe shoulder (5.6m clear of road centerline!)
                Vector3 toDam = new Vector3(220f - roadPt.x, 0f, -90f - roadPt.z);
                float sideSign = Vector3.Dot(right, toDam) >= 0f ? 1f : -1f;
                Vector3 center = roadPt + right * (sideSign * 5.65f);
                float groundY = sampler != null ? sampler.SampleTerrainHeight(center.x, center.z) : roadPt.y;
                if (sampler != null && groundY < sampler.TailraceWaterY + 1.2f) continue;
                center.y = Mathf.Max(groundY, roadPt.y - 0.35f);

                Quaternion rot = Quaternion.LookRotation(tan, Vector3.up);
                Vector3 PP(float x, float y, float z) => center + rot * new Vector3(x, y, z);

                // Slope-safe -2.4m stone skirt + chamfered cream concrete planter curb + dark humus soil bed
                b.AddFrustumBox(PP(0f, -2.4f, 0f), new Vector2(2.85f, 11.4f), new Vector2(2.25f, 10.6f), 2.86f, ColRiprapDark, ColBuffLimestone, rot);
                b.AddBox(PP(0f, 0.52f, 0f), new Vector3(2.38f, 0.16f, 10.8f), ColConcreteIvory, rot);
                b.AddBox(PP(0f, 0.56f, 0f), new Vector3(1.86f, 0.12f, 10.2f), ColHumusSoil, rot);

                // 4 manicured Studio Ghibli topiary hedge domes + coral/buttercup blossom accents
                for (int sh = 0; sh < 4; sh++)
                {
                    float sz = -3.75f + sh * 2.50f;
                    Vector3 puffPos = PP(0f, 1.02f, sz);
                    Color32 leafCol = ((idx + sh) % 2 == 0) ? ColShrubChartreuse : ColShrubEmerald;
                    b.AddOrganicFoliagePuff(puffPos, PP(0f, 0.35f, sz), new Vector3(0.92f, 0.68f, 1.08f), 4, 8, leafCol, 0.15f, idx * 3.1f + sh * 1.7f);

                    Color32 flCol = (sh % 2 == 0) ? ColBlossomCoral : ColBlossomGold;
                    b.AddBox(PP(0.32f, 1.56f, sz + 0.22f), new Vector3(0.18f, 0.14f, 0.18f), flCol, rot * Quaternion.Euler(14f, sh * 35f, 0f));
                    b.AddBox(PP(-0.28f, 1.52f, sz - 0.24f), new Vector3(0.16f, 0.13f, 0.16f), flCol, rot * Quaternion.Euler(-12f, sh * 50f, 0f));
                }

                // Warm amber nocturnal garden bollard at planter end
                b.AddCylinderY(PP(0f, 0.58f, 4.85f), 0.72f, 0.13f, 0.11f, 6, ColSteelDark, rot);
                b.AddBox(PP(0f, 1.38f, 4.85f), new Vector3(0.24f, 0.26f, 0.24f), ColLanternBulb, rot);
            }
        }

        // =====================================================================
        // 2B. EVN POWERHOUSE EXTERIOR, 3x2 DRAFT-TUBE TAILRACE PORTALS & STEP-UP BAYS (M2 .GLB COMPLEMENT)
        // =====================================================================

        public static Mesh BuildPowerhouseExteriorAndTailraceMesh(
            WorldVectorsManifest manifest,
            LandmarkAnchorManifest phLm = null,
            WorldHeightSampler sampler = null)
        {
            LandmarkAnchorManifest resolvedPh = phLm;
            if (resolvedPh == null && manifest != null && manifest.landmarks != null)
            {
                for (int i = 0; i < manifest.landmarks.Length; i++)
                {
                    if (manifest.landmarks[i] != null && manifest.landmarks[i].id == "powerhouse")
                    {
                        resolvedPh = manifest.landmarks[i];
                        break;
                    }
                }
            }
            float tailraceY = (manifest != null && manifest.hydraulics != null && manifest.hydraulics.tailrace_water_y > 1f)
                ? manifest.hydraulics.tailrace_water_y
                : 42.0f;
            return BuildPowerhouseExteriorAndTailraceMesh(resolvedPh, tailraceY, null, sampler);
        }

        public static Mesh BuildPowerhouseExteriorAndTailraceMesh(
            LandmarkAnchorManifest phLm,
            HydraulicDatumManifest hyd,
            WorldHeightSampler sampler = null)
        {
            float tailraceY = (hyd != null && hyd.tailrace_water_y > 1f) ? hyd.tailrace_water_y : 42.0f;
            return BuildPowerhouseExteriorAndTailraceMesh(phLm, tailraceY, null, sampler);
        }

        public static Mesh BuildPowerhouseExteriorAndTailraceMesh(
            LandmarkAnchorManifest phLm,
            float tailraceWaterY = 42.0f,
            Vector2[] dividingMoleXZ = null,
            WorldHeightSampler sampler = null)
        {
            if (phLm == null)
            {
                return BuildPowerhouseExteriorAndTailraceMesh(
                    new Vector3(-26.34f, 48.0f, 55.58f),
                    Quaternion.Euler(0f, -2.8416f * Mathf.Rad2Deg, 0f),
                    tailraceWaterY,
                    dividingMoleXZ,
                    sampler);
            }
            return BuildPowerhouseExteriorAndTailraceMesh(
                phLm.Position,
                phLm.Rotation,
                tailraceWaterY,
                dividingMoleXZ,
                sampler);
        }

        /// <summary>
        /// Builds the Wave-5 EVN 3x114 MW Powerhouse Exterior &amp; Tailrace Masterpiece Mesh aligned 1:1 with
        /// <c>evn_powerhouse_342mw.glb</c> (<c>M2_EVNPowerhouse</c> in Unity left-handed space):
        /// - Clean submerged concrete tailrace apron &amp; 3 dual-bay draft-tube outlet portals (H1, H2, H3)
        ///   with hydrodynamic splitter piers, stoplog slot guides, safety railings, and flared concrete
        ///   tailrace training walls connecting smoothly to the 42.0m tailrace channel &amp; Dividing Mole;
        /// - Upstream/end-gable multi-mullion industrial turbine-hall window bays (blue-tinted glass + aluminum transoms),
        ///   fixed upstream standing-seam terracotta roof ribs, glazed SE entry portico &amp; EVN safety signage;
        /// - 3 outdoor step-up transformer bays with curbed crushed-granite oil pits, blast-firewall copings/cabinets,
        ///   24-fin radiator accents, 220kV surge arresters, and crisp X-braced steel lattice A-frame takeoff portals.
        /// Keeps the [C] cutaway aperture 100% unobstructed!
        /// </summary>
        public static Mesh BuildPowerhouseExteriorAndTailraceMesh(
            Vector3 powerhouseWorldPos,
            Quaternion powerhouseWorldRot,
            float tailraceWaterY = 42.0f,
            Vector2[] dividingMoleXZ = null,
            WorldHeightSampler sampler = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Vector3 pos = powerhouseWorldPos;
            Quaternion rot = powerhouseWorldRot;
            Quaternion invRot = Quaternion.Inverse(rot);
            float waterLocalY = tailraceWaterY - pos.y; // 42.0 - 48.0 = -6.0m

            Vector3 P(float x, float y, float z) => pos + rot * new Vector3(x, y, z);

            // =================================================================
            // 1. CLEAN CONCRETE TAILRACE APRON, 3x2 DRAFT-TUBE PORTALS (H1, H2, H3) & FLARED TRAINING WALLS
            //    (Aligned to evn_powerhouse_342mw.glb: deck ends at z = +23.4m, top_y = +0.52m; 6 draft bays span x = -28.5..+43.5m)
            // =================================================================
            const float deckJoinZ   = 23.36f;
            const float portalFaceZ = 27.10f;
            const float deckTopY    = 0.50f;
            const float apronFloorY = -8.85f; // 39.15m world Y (2.85m beneath 42.0m Beer-Lambert tailrace water)
            const float subBotY     = -12.40f;

            // 1A. Forward Downstream Concrete Tailrace Portal Deck Apron (z = 23.36 .. 27.10m, flush with GLB deck!)
            b.AddBox(P(-1.5f, deckTopY - 0.34f, 25.22f), new Vector3(93.8f, 0.68f, 3.76f), ColConcreteSunlit, rot);
            b.AddBox(P(-1.5f, deckTopY + 0.03f, 26.86f), new Vector3(94.0f, 0.12f, 0.56f), ColConcreteIvory, rot);

            // Continuous portal lintel header beam (y = -1.78 .. +0.22m) spanning all 3 generating units
            b.AddFrustumBox(
                P(7.5f, -1.82f, 25.25f),
                new Vector2(75.6f, 3.90f),
                new Vector2(76.2f, 4.15f),
                2.06f,
                ColConcreteWeathered,
                ColConcreteSunlit,
                rot);

            // Solid flank concrete cheeks outside H3 (-X: -48.2..-28.5) and outside H1 (+X: +43.5..+45.8)
            b.AddFrustumBox(
                P(-38.3f, subBotY, 24.8f),
                new Vector2(20.4f, 5.6f),
                new Vector2(19.6f, 4.8f),
                deckTopY - subBotY - 0.04f,
                ColRiprapDark,
                ColConcreteWeathered,
                rot);
            b.AddFrustumBox(
                P(44.8f, subBotY, 24.8f),
                new Vector2(4.2f, 5.6f),
                new Vector2(3.4f, 4.8f),
                deckTopY - subBotY - 0.04f,
                ColRiprapDark,
                ColConcreteWeathered,
                rot);

            // 1B. Three Generating Units: H1 (x = +31.5), H2 (x = +7.5), H3 (x = -16.5) — 24.0m draft-tube unit pitch!
            float[] draftUnitXs = { 31.5f, 7.5f, -16.5f };
            string[] unitLabels = { "H1", "H2", "H3" };

            // 4 main battered concrete unit-dividing piers at x = +43.5, +19.5, -4.5, -28.5
            float[] mainPierXs = { 43.5f, 19.5f, -4.5f, -28.5f };
            for (int mp = 0; mp < mainPierXs.Length; mp++)
            {
                float mpx = mainPierXs[mp];
                b.AddFrustumBox(
                    P(mpx, subBotY, 25.35f),
                    new Vector2(2.85f, 4.9f),
                    new Vector2(2.40f, 4.2f),
                    -1.72f - subBotY,
                    ColConcreteWaterline,
                    ColConcreteSunlit,
                    rot);
                b.AddBox(P(mpx, waterLocalY - 0.12f, 25.45f), new Vector3(2.75f, 1.60f, 4.55f), ColMossStone, rot);
            }

            for (int u = 0; u < 3; u++)
            {
                float ux = draftUnitXs[u];

                // Deep dark recessed draft-tube vault backplane so twin rectangular outlet bays read with crisp depth
                b.AddBox(P(ux, -5.55f, 23.85f), new Vector3(21.8f, 7.7f, 1.85f), ColSluiceVoid, rot);

                // Central hydrodynamic rounded-nose concrete splitter pier (trụ pin giữa ống xả) dividing each unit into 2 bays!
                b.AddRoundedStadiumPierY(
                    P(ux, subBotY, 25.60f),
                    -1.74f - subBotY,
                    1.95f, 5.15f,
                    1.65f, 4.55f,
                    6,
                    ColConcreteWaterline,
                    ColConcreteIvory,
                    rot);
                b.AddBox(P(ux, waterLocalY - 0.10f, 25.65f), new Vector3(1.90f, 1.52f, 4.75f), ColMossStone, rot);

                // Twin rectangular chamfered concrete draft-tube outlet portals per unit (clear bay width ~9.3m each)
                foreach (float baySign in new[] { -1f, 1f })
                {
                    float bx = ux + baySign * 5.60f;

                    // Chamfered concrete top portal hood & submerged invert sill
                    b.AddBox(P(bx, -2.02f, 26.45f), new Vector3(9.55f, 0.52f, 1.45f), ColConcreteIvory, rot);
                    b.AddBox(P(bx, apronFloorY + 0.34f, 25.8f), new Vector3(9.6f, 0.68f, 3.4f), ColConcreteWaterline, rot);

                    // Galvanized steel stoplog slot guide channels (khe phai hạ lưu) + upper dogging brackets on both jambs
                    foreach (float jambSign in new[] { -1f, 1f })
                    {
                        float jx = bx + jambSign * 4.58f;
                        b.AddBox(P(jx, -5.10f, 27.02f), new Vector3(0.30f, 7.15f, 0.44f), ColSteelGalv, rot);
                        b.AddBox(P(jx, -5.10f, 27.18f), new Vector3(0.13f, 7.15f, 0.20f), ColSteelDark, rot);
                        b.AddBox(P(jx, deckTopY + 0.02f, 26.45f), new Vector3(0.44f, 0.14f, 0.80f), ColSteelGalv, rot);
                    }
                }

                // 3D EVN Cobalt-Blue & Cream Unit Identification Plaque ('H1', 'H2', 'H3') on portal header lintel
                Vector3 plaqueCenter = P(ux, -0.74f, portalFaceZ + 0.16f);
                b.AddBox(plaqueCenter, new Vector3(4.65f, 1.24f, 0.20f), ColCreamMarking, rot);
                b.AddBox(plaqueCenter + (rot * Vector3.forward) * 0.07f, new Vector3(4.30f, 0.98f, 0.12f), ColEvnBlue, rot);
                AppendHydroReliefText(
                    b,
                    plaqueCenter + (rot * Vector3.forward) * 0.14f,
                    rot,
                    unitLabels[u],
                    maxSpanWidthM: 3.0f,
                    charHeightM: 0.68f,
                    reliefDepthM: 0.11f,
                    ColCreamMarking);
            }

            // Spare steel draft-tube bulkhead stoplog panel resting on maintenance chocks on SE tailrace deck
            b.AddBox(P(-41.5f, deckTopY + 0.18f, 25.0f), new Vector3(0.42f, 0.34f, 1.45f), ColDarkTimber, rot);
            b.AddBox(P(-34.0f, deckTopY + 0.18f, 25.0f), new Vector3(0.42f, 0.34f, 1.45f), ColDarkTimber, rot);
            b.AddBox(P(-37.75f, deckTopY + 0.68f, 25.0f), new Vector3(9.1f, 0.68f, 1.25f), ColEvnBlue, rot);
            b.AddBox(P(-37.75f, deckTopY + 1.06f, 25.0f), new Vector3(9.2f, 0.13f, 1.35f), ColGantryYellow, rot);

            // Outer tailrace apron safety-yellow kickplate, double tubular handrails & orange lifebuoys along z = 26.82m
            const float railEdgeZ = 26.82f;
            b.AddBox(P(-1.5f, deckTopY + 0.10f, railEdgeZ), new Vector3(93.2f, 0.16f, 0.14f), ColGantryYellow, rot);
            b.AddBox(P(-1.5f, deckTopY + 0.56f, railEdgeZ), new Vector3(93.2f, 0.065f, 0.065f), ColGantryYellow, rot);
            b.AddBox(P(-1.5f, deckTopY + 1.02f, railEdgeZ), new Vector3(93.2f, 0.085f, 0.085f), ColGantryYellow, rot);
            for (int rp = -14; rp <= 14; rp++)
            {
                float rpx = -1.5f + rp * 3.30f;
                b.AddBox(P(rpx, deckTopY + 0.54f, railEdgeZ), new Vector3(0.095f, 1.04f, 0.095f), ColGantryYellow, rot);
                if (Mathf.Abs(rp) == 3 || Mathf.Abs(rp) == 9)
                {
                    b.AddTorusRing(
                        P(rpx, deckTopY + 0.60f, railEdgeZ + 0.10f),
                        0.29f, 0.062f, 10, 5, ColBlossomCoral,
                        rot * Quaternion.Euler(90f, 0f, 0f));
                }
            }

            // 1C. Clean Submerged Concrete Tailrace Stilling Apron & Flow-Splitter Sills (z = 25.0 .. 68.5m)
            const int apronSegs = 8;
            Vector3[][] apronRings = new Vector3[apronSegs + 1][];
            Color32[] apronCols = new Color32[apronSegs + 1];
            for (int s = 0; s <= apronSegs; s++)
            {
                float t = s / (float)apronSegs;
                float az = Mathf.Lerp(25.0f, 68.5f, t);
                float westX = Mathf.Lerp(44.2f, 43.0f, SmoothStep01(0f, 1f, t));
                float eastX = Mathf.Lerp(-30.0f, -28.5f, SmoothStep01(0f, 1f, t));
                float yTop = Mathf.Lerp(apronFloorY, apronFloorY - 0.85f, t);
                float yBot = subBotY - 1.5f;

                apronRings[s] = new[]
                {
                    P(eastX - 2.5f, yTop, az),
                    P(eastX - 4.0f, yBot, az),
                    P(westX + 4.0f, yBot, az),
                    P(westX + 2.5f, yTop, az)
                };
                apronCols[s] = (s < 3) ? ColConcreteWaterline : ColConcreteWeathered;
            }
            b.AddLoftedCrossSections(apronRings, apronCols, capStart: true, capEnd: true);

            foreach (float sillX in new[] { 19.5f, -4.5f })
            {
                b.AddFrustumBox(
                    P(sillX, apronFloorY - 0.2f, 38.0f),
                    new Vector2(2.0f, 22.0f),
                    new Vector2(1.30f, 20.5f),
                    1.42f,
                    ColConcreteWaterline,
                    ColConcreteWeathered,
                    rot);
            }

            // 1D. Lateral Flared Concrete Tailrace Training Walls Connecting Smoothly to 42.0m Channel & Dividing Mole!
            Vector2 moleTieLocal = new Vector2(43.62f, 63.21f);
            if (dividingMoleXZ != null && dividingMoleXZ.Length >= 2)
            {
                Vector3 mWorld = new Vector3(dividingMoleXZ[1].x, pos.y, dividingMoleXZ[1].y);
                Vector3 mLoc = invRot * (mWorld - pos);
                if (mLoc.z > 35f && mLoc.z < 95f)
                {
                    moleTieLocal = new Vector2(mLoc.x, mLoc.z);
                }
            }

            const int wallSlices = 12;
            Vector3[][] westWallRings = new Vector3[wallSlices + 1][];
            Color32[] westWallCols = new Color32[wallSlices + 1];
            Vector3[] westWalkCenters = new Vector3[wallSlices + 1];

            for (int s = 0; s <= wallSlices; s++)
            {
                float u = s / (float)wallSlices;
                float smoothU = SmoothStep01(0f, 1f, u);
                float wz = Mathf.Lerp(deckJoinZ, moleTieLocal.y + 2.2f, u);
                float innerX = Mathf.Lerp(43.8f, moleTieLocal.x - 1.6f, smoothU);
                float outerTopX = Mathf.Lerp(64.0f, moleTieLocal.x + 8.5f, smoothU);
                float outerBotX = outerTopX + 7.5f;
                float topY = Mathf.Lerp(deckTopY, 0.60f, smoothU);

                westWalkCenters[s] = P(innerX + 1.35f, topY, wz);
                westWallRings[s] = new[]
                {
                    P(innerX,        topY,           wz),
                    P(innerX - 1.4f, subBotY - 1.0f, wz),
                    P(outerBotX,     subBotY - 1.0f, wz),
                    P(outerTopX,     topY - 0.18f,   wz)
                };
                westWallCols[s] = (s % 2 == 0) ? ColConcreteSunlit : ColConcreteWeathered;
            }
            b.AddLoftedCrossSections(westWallRings, westWallCols, capStart: true, capEnd: true);

            for (int s = 0; s < wallSlices; s++)
            {
                Vector3 a = westWalkCenters[s];
                Vector3 c = westWalkCenters[s + 1];
                Vector3 seg = c - a;
                float segL = seg.magnitude;
                if (segL < 0.1f) continue;
                Quaternion sRot = Quaternion.LookRotation(seg / segL, Vector3.up);
                Vector3 mid = (a + c) * 0.5f;

                b.AddBox(mid + Vector3.up * 0.08f, new Vector3(2.85f, 0.18f, segL + 0.08f), ColConcreteIvory, sRot);
                b.AddBox(new Vector3(mid.x, tailraceWaterY - 0.10f, mid.z) - (rot * Vector3.right) * 1.45f,
                    new Vector3(0.65f, 1.55f, segL + 0.12f), ColMossStone, sRot);

                Vector3 railMid = mid - (rot * Vector3.right) * 1.15f;
                b.AddBox(railMid + Vector3.up * 1.02f, new Vector3(0.08f, 0.08f, segL + 0.08f), ColGantryYellow, sRot);
                b.AddBox(railMid + Vector3.up * 0.56f, new Vector3(0.06f, 0.06f, segL + 0.08f), ColGantryYellow, sRot);
                b.AddBox(a - (rot * Vector3.right) * 1.15f + Vector3.up * 0.56f, new Vector3(0.09f, 1.02f, 0.09f), ColGantryYellow, sRot);
            }

            // West upper quarry-granite retaining berm sealing the NW corner beside Powerhouse (x = +45.5..+65.0, z = -12..+23.5)
            b.AddFrustumBox(
                P(54.8f, subBotY, 5.5f),
                new Vector2(23.5f, 38.0f),
                new Vector2(18.0f, 35.0f),
                deckTopY - subBotY - 0.06f,
                ColQuarryGraniteDk,
                ColQuarryGraniteMid,
                rot);
            b.AddBox(P(54.6f, deckTopY + 0.02f, 5.5f), new Vector3(17.8f, 0.20f, 34.6f), ColConcreteSunlit, rot);

            // East (-X) Flared Concrete Training Wall & Stepped Revetment (z = 23.36 .. 63.0m, flaring x = -30.5 -> -28.0m)
            Vector3[][] eastWallRings = new Vector3[wallSlices + 1][];
            Color32[] eastWallCols = new Color32[wallSlices + 1];
            Vector3[] eastCopingPts = new Vector3[wallSlices + 1];

            for (int s = 0; s <= wallSlices; s++)
            {
                float u = s / (float)wallSlices;
                float smoothU = SmoothStep01(0f, 1f, u);
                float ez = Mathf.Lerp(deckJoinZ, 63.0f, u);
                float innerX = Mathf.Lerp(-30.5f, -28.0f, smoothU);
                float outerTopX = Mathf.Lerp(-48.2f, -34.8f, smoothU);
                float outerBotX = outerTopX - 6.8f;
                float topY = Mathf.Lerp(deckTopY, waterLocalY + 2.35f, SmoothStep01(0.18f, 0.95f, u));

                eastCopingPts[s] = P(innerX - 1.10f, topY, ez);
                eastWallRings[s] = new[]
                {
                    P(outerTopX,     topY - 0.22f,   ez),
                    P(outerBotX,     subBotY - 1.0f, ez),
                    P(innerX + 1.3f, subBotY - 1.0f, ez),
                    P(innerX,        topY,           ez)
                };
                eastWallCols[s] = (s < 4) ? ColConcreteSunlit : ((s % 2 == 0) ? ColBuffLimestone : ColRiprapLight);
            }
            b.AddLoftedCrossSections(eastWallRings, eastWallCols, capStart: true, capEnd: true);

            for (int s = 0; s < wallSlices; s++)
            {
                Vector3 a = eastCopingPts[s];
                Vector3 c = eastCopingPts[s + 1];
                Vector3 seg = c - a;
                float segL = seg.magnitude;
                if (segL < 0.1f) continue;
                Quaternion sRot = Quaternion.LookRotation(seg / segL, Vector3.up);
                Vector3 mid = (a + c) * 0.5f;

                b.AddBox(mid + Vector3.up * 0.08f, new Vector3(2.35f, 0.18f, segL + 0.08f), ColConcreteIvory, sRot);
                b.AddBox(new Vector3(mid.x, tailraceWaterY - 0.10f, mid.z) + (rot * Vector3.right) * 1.25f,
                    new Vector3(0.62f, 1.55f, segL + 0.12f), ColMossStone, sRot);

                Vector3 railMid = mid + (rot * Vector3.right) * 0.88f;
                b.AddBox(railMid + Vector3.up * 0.98f, new Vector3(0.08f, 0.08f, segL + 0.08f), ColGantryYellow, sRot);
                b.AddBox(railMid + Vector3.up * 0.52f, new Vector3(0.06f, 0.06f, segL + 0.08f), ColGantryYellow, sRot);
                b.AddBox(a + (rot * Vector3.right) * 0.88f + Vector3.up * 0.52f, new Vector3(0.09f, 0.98f, 0.09f), ColGantryYellow, sRot);
            }

            // Red-and-white enameled EVN 42m Tailrace Water-Level Staff Gauge (thước đo mực nước hạ lưu) on East Training Wall
            for (int tick = 0; tick < 8; tick++)
            {
                float gy = waterLocalY - 0.4f + tick * 0.45f;
                b.AddBox(P(-29.95f, gy, 29.5f), new Vector3(0.10f, 0.43f, 0.36f),
                    (tick % 2 == 0) ? ColCreamMarking : ColPhaseRed, rot);
            }

            // =================================================================
            // 2. POWERHOUSE EXTERIOR WINDOWS, FIXED STANDING-SEAM ROOF & GLAZED ENTRY PORTICO
            // =================================================================
            const float hallBaySpan = 8.60f; // (79.0 - 1.6) / 9.0 in evn_powerhouse_342mw.glb
            for (int i = 0; i < 9; i++)
            {
                float wx = 44.2f - (i + 0.5f) * hallBaySpan;

                // Upstream (-Z = -16.4m in GLB) full-height multi-mullion blue-tinted glass + aluminum transoms
                AppendIndustrialMullionWindowBay(
                    b,
                    P(wx, 6.80f, -16.58f),
                    rot * Quaternion.Euler(0f, 180f, 0f),
                    widthX: 7.0f,
                    heightY: 8.8f,
                    cols: 3,
                    rows: 4);
                AppendIndustrialMullionWindowBay(
                    b,
                    P(wx, 14.80f, -16.58f),
                    rot * Quaternion.Euler(0f, 180f, 0f),
                    widthX: 7.0f,
                    heightY: 2.9f,
                    cols: 4,
                    rows: 1);

                // Downstream lower dado intake louver grilles (y = 1.95m < 3.2m, cleanly below cutaway shutter!)
                b.AddBox(P(wx, 1.95f, 14.42f), new Vector3(3.6f, 0.88f, 0.14f), ColSteelDark, rot);
                for (int lv = -1; lv <= 1; lv++)
                {
                    b.AddBox(P(wx, 1.95f + lv * 0.22f, 14.50f), new Vector3(3.42f, 0.065f, 0.12f), ColAluminumFrame, rot);
                }
            }

            // NW (+X = +45.0m) & SE (-X = -48.0m) End-Wall Multi-Mullion Industrial Windows
            foreach (float wz in new[] { -7.5f, 5.5f })
            {
                AppendIndustrialMullionWindowBay(
                    b,
                    P(45.08f, 10.4f, wz),
                    rot * Quaternion.Euler(0f, 90f, 0f),
                    widthX: 5.2f,
                    heightY: 8.4f,
                    cols: 3,
                    rows: 4);
            }
            AppendIndustrialMullionWindowBay(
                b,
                P(-48.08f, 11.4f, -6.8f),
                rot * Quaternion.Euler(0f, -90f, 0f),
                widthX: 5.2f,
                heightY: 7.4f,
                cols: 3,
                rows: 3);

            // SE Erection Bay Upper Front Window (x = -42.8m, clear of GLB guard booth at x = -36.2m!)
            AppendIndustrialMullionWindowBay(
                b,
                P(-42.8f, 11.6f, 14.66f),
                rot,
                widthX: 6.4f,
                heightY: 5.4f,
                cols: 4,
                rows: 3);

            // Enrich GLB SE Gable Heavy Crane Roll-Up Door (at Unity x = -48.16, y = 3.3, z = 2.6) with horizontal steel slats + plaque!
            for (int sl = 0; sl < 10; sl++)
            {
                float sy = 0.95f + sl * 0.50f;
                b.AddBox(P(-48.52f, sy, 2.6f), new Vector3(0.08f, 0.09f, 4.72f), ColTerracottaDark, rot);
            }
            foreach (float bzOff in new[] { -2.95f, 2.95f })
            {
                b.AddCylinderY(P(-48.65f, 0.50f, 2.6f + bzOff), 1.15f, 0.16f, 0.15f, 6, ColGantryYellow, rot);
                b.AddCylinderY(P(-48.65f, 0.92f, 2.6f + bzOff), 0.22f, 0.168f, 0.168f, 6, ColSteelDark, rot);
            }
            b.AddBox(P(-48.38f, 7.35f, 2.6f), new Vector3(0.18f, 1.02f, 5.8f), ColCreamMarking, rot);
            b.AddBox(P(-48.46f, 7.35f, 2.6f), new Vector3(0.12f, 0.80f, 5.5f), ColPhaseRed, rot);
            AppendHydroReliefText(
                b,
                P(-48.54f, 7.35f, 2.6f),
                rot * Quaternion.Euler(0f, -90f, 0f),
                "AN TOÀN ĐIỆN",
                maxSpanWidthM: 4.9f,
                charHeightM: 0.44f,
                reliefDepthM: 0.08f,
                ColCreamMarking);

            // Glazed Personnel Entry Portico on SE Erection Bay Front (Unity x = -42.8m, z = 14.6 .. 18.0m — clear of guard booth at -36.2m!)
            b.AddBox(P(-42.8f, 4.28f, 16.35f), new Vector3(5.2f, 0.26f, 3.50f), ColConcreteIvory, rot);
            b.AddBox(P(-42.8f, 4.58f, 16.35f), new Vector3(5.4f, 0.34f, 3.70f), ColEvnBlue, rot);
            b.AddBox(P(-42.8f, 4.10f, 17.15f), new Vector3(0.42f, 0.12f, 0.42f), ColLanternBulb, rot);
            foreach (float colOff in new[] { -2.20f, 2.20f })
            {
                b.AddCylinderY(P(-42.8f + colOff, deckTopY, 17.65f), 3.78f, 0.17f, 0.15f, 8, ColAluminumFrame, rot);
                b.AddBox(P(-42.8f + colOff, deckTopY + 0.22f, 17.65f), new Vector3(0.48f, 0.44f, 0.48f), ColConcreteIvory, rot);
            }
            b.AddBox(P(-42.8f, 2.32f, 14.68f), new Vector3(3.55f, 3.35f, 0.22f), ColAluminumFrame, rot);
            b.AddBox(P(-43.64f, 2.02f, 14.78f), new Vector3(1.42f, 2.45f, 0.12f), ColTurbineGlassBlue, rot);
            b.AddBox(P(-41.96f, 2.02f, 14.78f), new Vector3(1.42f, 2.45f, 0.12f), ColTurbineGlassBlue, rot);
            b.AddBox(P(-42.8f, 3.58f, 14.78f), new Vector3(3.15f, 0.56f, 0.12f), ColTurbineGlassBlue, rot);
            b.AddBox(P(-43.05f, 1.92f, 14.86f), new Vector3(0.06f, 0.48f, 0.08f), ColAluminumBright, rot);
            b.AddBox(P(-42.55f, 1.92f, 14.86f), new Vector3(0.06f, 0.48f, 0.08f), ColAluminumBright, rot);
            b.AddBox(P(-42.8f, deckTopY + 0.09f, 15.55f), new Vector3(4.3f, 0.18f, 1.65f), ColConcreteIvory, rot);

            // EVN Safety & Capacity Plaque ('EVN 342MW') on Glazed Entry Portico Fascia
            b.AddBox(P(-42.8f, 5.18f, 18.08f), new Vector3(5.0f, 0.84f, 0.18f), ColCreamMarking, rot);
            b.AddBox(P(-42.8f, 5.18f, 18.16f), new Vector3(4.72f, 0.64f, 0.12f), ColEvnBlue, rot);
            AppendHydroReliefText(
                b,
                P(-42.8f, 5.18f, 18.24f),
                rot,
                "EVN 342MW",
                maxSpanWidthM: 4.1f,
                charHeightM: 0.42f,
                reliefDepthM: 0.08f,
                ColCreamMarking);

            // Fixed Upstream (-Z) Roof Standing-Seam Terracotta Ribs + Galvanized Eave Gutter & Downspouts
            // (Matches evn_powerhouse_342mw.glb upstream roof x: [-49..+46], (z=-17.6, y=19.2) -> (z=-1.2, y=26.6), thick=0.42)
            for (int r = 0; r <= 32; r++)
            {
                float rx = Mathf.Lerp(-48.2f, 45.2f, r / 32.0f);
                AppendStrutBox(b, P(rx, 19.48f, -17.52f), P(rx, 26.88f, -1.28f), 0.14f, 0.13f,
                    (r % 2 == 0) ? ColTerracottaDark : ColTerracottaLight);
            }
            foreach (float pf in new[] { 0.28f, 0.56f, 0.82f })
            {
                b.AddBox(
                    P(-1.5f, Mathf.Lerp(19.50f, 26.86f, pf), Mathf.Lerp(-17.50f, -1.30f, pf)),
                    new Vector3(94.2f, 0.07f, 0.12f),
                    ColTerracottaDark,
                    rot);
            }
            b.AddBox(P(-1.5f, 19.22f, -17.78f), new Vector3(95.4f, 0.22f, 0.28f), ColAluminumFrame, rot);
            foreach (float dsX in new[] { -47.6f, -33.8f, 44.6f })
            {
                b.AddCylinderY(P(dsX, 0.9f, -16.65f), 18.3f, 0.11f, 0.11f, 6, ColAluminumFrame, rot);
            }

            // =================================================================
            // 3. 3 OUTDOOR STEP-UP TRANSFORMER BAYS (ALIGNED TO GLB ux = +31.8, +5.4, -21.0, z = -21.0)
            // =================================================================
            b.AddFrustumBox(
                P(5.5f, -9.8f, -22.2f),
                new Vector2(86.0f, 14.2f),
                new Vector2(82.5f, 12.2f),
                10.66f,
                ColConcreteWaterline,
                ColConcreteSunlit,
                rot);

            // Blast-firewall concrete coping caps, front nose pilasters & red fire-hydrant cabinets (GLB firewalls at +44.0, +18.6, -7.8, -33.0)
            float[] glbFirewallXs = { 44.0f, 18.6f, -7.8f, -33.0f };
            for (int fw = 0; fw < glbFirewallXs.Length; fw++)
            {
                float fx = glbFirewallXs[fw];
                b.AddBox(P(fx, 8.58f, -20.8f), new Vector3(0.84f, 0.22f, 8.65f), ColConcreteIvory, rot);
                b.AddBox(P(fx, 4.68f, -25.05f), new Vector3(0.82f, 7.65f, 0.42f), ColConcreteSunlit, rot);
                b.AddBox(P(fx + 0.42f, 2.25f, -24.1f), new Vector3(0.22f, 0.92f, 0.68f), ColDelugeFireRed, rot);
            }

            float[] trUnitXs = { 31.8f, 5.4f, -21.0f };
            Color32[] evnPhaseCols = { ColPhaseRed, ColPhaseYellow, ColPhaseBlue };
            for (int t = 0; t < 3; t++)
            {
                float tx = trUnitXs[t];

                // Curbed crushed-granite oil-containment basin framing around GLB transformer pad (z = -21.0m)
                b.AddBox(P(tx, 0.95f, -21.0f), new Vector3(9.2f, 0.16f, 7.2f), ColConcreteIvory, rot);
                b.AddBox(P(tx, 1.02f, -21.0f), new Vector3(8.6f, 0.08f, 6.6f), ColQuarryGraniteMid, rot);

                // 24-fin cooling radiator plates, red fire-deluge ring pipework & 11-shed porcelain bushing sheds
                AppendTransformer24FinAndPorcelainAccents(b, P(tx, 0.90f, -21.0f), rot, scale: 0.88f);

                // 3-phase 220kV porcelain lightning surge arresters (z = -23.3m)
                for (int ph = 0; ph < 3; ph++)
                {
                    float px = tx + (ph - 1) * 2.4f;
                    Vector3 arrBase = P(px, 0.92f, -23.35f);
                    b.AddBox(arrBase + Vector3.up * 0.95f, new Vector3(0.34f, 1.90f, 0.34f), ColSteelGalv, rot);
                    b.AddLatheY(arrBase + Vector3.up * 1.90f, ScaleProfile(PorcelainInsulator9ShedProfile, 0.88f), 6, ColPorcelainBrown, ColPorcelainGlaze, rot);
                    b.AddTorusRing(arrBase + Vector3.up * 3.70f, 0.24f, 0.030f, 8, 4, ColCopperBright, rot);
                    b.AddBox(P(tx + (ph - 1) * 1.4f, 3.84f, -17.9f), new Vector3(0.24f, 0.12f, 0.24f), evnPhaseCols[ph], rot);
                }

                // Crisp Galvanized-Steel X-Bracing & Truss Girders enriching GLB's 27.5m HV Takeoff Portal (ux ± 5.2m, z = -24.4m)
                const int portalTiers = 6;
                for (int pt = 0; pt < portalTiers; pt++)
                {
                    float f0 = pt / (float)portalTiers;
                    float f1 = (pt + 1) / (float)portalTiers;
                    float y0 = Mathf.Lerp(1.2f, 26.2f, f0);
                    float y1 = Mathf.Lerp(1.2f, 26.2f, f1);
                    foreach (float sx in new[] { -1f, 1f })
                    {
                        float cx = tx + sx * 5.2f;
                        float hw0 = Mathf.Lerp(0.46f, 0.24f, f0);
                        float hw1 = Mathf.Lerp(0.46f, 0.24f, f1);
                        AppendStrutBox(b, P(cx - hw0, y0, -24.4f - hw0), P(cx + hw1, y1, -24.4f + hw1), 0.065f, 0.065f, ColSteelGalv);
                        AppendStrutBox(b, P(cx + hw0, y0, -24.4f - hw0), P(cx - hw1, y1, -24.4f + hw1), 0.065f, 0.065f, ColSteelGalv);
                    }
                }
                // Knee braces & copper corona rings on the 27.5m portal spires
                foreach (float sx in new[] { -1f, 1f })
                {
                    AppendStrutBox(b, P(tx + sx * 5.05f, 24.2f, -24.4f), P(tx + sx * 3.1f, 26.3f, -24.4f), 0.11f, 0.11f, ColSteelGalv);
                    b.AddTorusRing(P(tx + sx * 5.2f, 29.5f, -24.4f), 0.24f, 0.026f, 8, 4, ColCopperBright, rot);
                }
            }

            return b.ToMesh("PowerhouseExteriorAndTailrace_Mesh");
        }

        /// <summary>
        /// Builds the 9-bay multi-mullion blue-tinted glass + brushed-aluminum transom curtain-wall overlay
        /// in <c>Cutaway_LowerFrontShutter</c> local space (pivoted at Powerhouse Unity local (5.5, 19.2, 14.6))
        /// so the downstream facade is richly detailed when closed and retracts cleanly when [C] opens!
        /// </summary>
        public static Mesh BuildPowerhouseCutawayShutterOverlayMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            const float baySpanX = 8.60f;
            for (int i = 0; i < 9; i++)
            {
                float wx = 38.7f - (i + 0.5f) * baySpanX;
                AppendIndustrialMullionWindowBay(
                    b,
                    new Vector3(wx, -9.60f, 0.24f),
                    Quaternion.identity,
                    widthX: 7.0f,
                    heightY: 10.6f,
                    cols: 3,
                    rows: 4);
            }
            return b.ToMesh("EVNPowerhouse_CutawayShutterMullions_Mesh");
        }

        /// <summary>
        /// Builds 32 standing-seam terracotta roof battens &amp; purlin lap seams in <c>Cutaway_RoofHatchPivot</c>
        /// local space (pivoted at Powerhouse Unity local (5.5, 26.6, -1.2), spanning x: -54.5..+40.5)
        /// so the downstream roof has crisp 3D standing-seam ribs and hinges open 76° with [C]!
        /// </summary>
        public static Mesh BuildPowerhouseCutawayRoofOverlayMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            for (int r = 0; r <= 31; r++)
            {
                float rx = Mathf.Lerp(-53.6f, 39.6f, r / 31.0f);
                Vector3 pTop = new Vector3(rx, 0.24f, 0.12f);
                Vector3 pBot = new Vector3(rx, -6.96f, 16.45f);
                AppendStrutBox(b, pBot, pTop, 0.14f, 0.13f, (r % 2 == 0) ? ColTerracottaDark : ColTerracottaLight);
            }

            foreach (float pf in new[] { 0.28f, 0.56f, 0.80f })
            {
                b.AddBox(
                    new Vector3(-7.0f, -7.4f * pf + 0.24f, 17.0f * pf),
                    new Vector3(93.8f, 0.07f, 0.12f),
                    ColTerracottaDark);
            }

            return b.ToMesh("EVNPowerhouse_CutawayRoofRibs_Mesh");
        }

        /// <summary>
        /// Builds the 16-bay louvered ridge ventilation monitor storm louvers, monitor standing-seam ribs,
        /// lightning spires, and 9 upper clerestory window mullions in <c>Cutaway_ClerestoryPivot</c> local space
        /// (pivoted at Powerhouse Unity local (5.5, 25.4, -1.2)) so they hinge open cleanly with [C]!
        /// </summary>
        public static Mesh BuildPowerhouseCutawayClerestoryOverlayMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // 16 louvered industrial ventilation bays along ridge monitor (local x: -28..+28, y = 1.35, z = ±1.64)
            const int monBays = 16;
            for (int mb = 0; mb < monBays; mb++)
            {
                float mx = -26.6f + (mb + 0.5f) * (53.2f / monBays);
                foreach (float mzSide in new[] { -1f, 1f })
                {
                    float mz = mzSide * 1.64f;
                    b.AddBox(new Vector3(mx, 1.35f, mz), new Vector3(3.05f, 0.72f, 0.10f), ColSteelDark);
                    b.AddBox(new Vector3(mx - 1.65f, 1.35f, mz + mzSide * 0.04f), new Vector3(0.14f, 0.78f, 0.14f), ColAluminumFrame);
                    for (int bl = -1; bl <= 1; bl++)
                    {
                        b.AddBox(
                            new Vector3(mx, 1.35f + bl * 0.21f, mz + mzSide * 0.06f),
                            new Vector3(2.98f, 0.055f, 0.16f),
                            ColAluminumBright,
                            Quaternion.Euler(mzSide * 24f, 0f, 0f));
                    }
                }
            }

            // Standing-seam ribs on monitor gable roof + 3 rooftop lightning arrestor spires
            for (int mr = 0; mr <= 20; mr++)
            {
                float mrx = Mathf.Lerp(-28.0f, 28.0f, mr / 20.0f);
                AppendStrutBox(b, new Vector3(mrx, 1.94f, -2.02f), new Vector3(mrx, 2.66f, 0f), 0.10f, 0.09f, ColTerracottaDark);
                AppendStrutBox(b, new Vector3(mrx, 1.94f,  2.02f), new Vector3(mrx, 2.66f, 0f), 0.10f, 0.09f, ColTerracottaDark);
            }
            foreach (float spireX in new[] { -27.5f, 0f, 27.5f })
            {
                b.AddCylinderY(new Vector3(spireX, 2.62f, 0f), 2.75f, 0.075f, 0.018f, 6, ColAluminumBright);
                b.AddBox(new Vector3(spireX, 3.85f, 0f), new Vector3(0.20f, 0.22f, 0.20f), ColLanternBulb);
            }

            // 9 upper clerestory brushed-aluminum window frames & mullions (local y = -7.6, z = +16.30)
            const float baySpanX = 8.60f;
            for (int i = 0; i < 9; i++)
            {
                float wx = 38.7f - (i + 0.5f) * baySpanX;
                AppendIndustrialMullionWindowBay(
                    b,
                    new Vector3(wx, -7.60f, 16.30f),
                    Quaternion.identity,
                    widthX: 7.0f,
                    heightY: 2.2f,
                    cols: 4,
                    rows: 1);
            }

            return b.ToMesh("EVNPowerhouse_CutawayClerestoryLouvers_Mesh");
        }

        /// <summary>
        /// Attaches standing-seam roof ribs, ridge monitor louvers, and multi-mullion blue-tinted window transoms
        /// directly onto <paramref name="cutawayRoofHatch"/>, sibling <c>Cutaway_ClerestoryPivot</c>, and
        /// <paramref name="cutawayLowerFrontShutter"/> using a SRP-Batcher-compatible vertex-color material!
        /// </summary>
        public static void AttachPowerhouseCutawayExteriorOverlays(
            Transform cutawayRoofHatch,
            Transform cutawayLowerFrontShutter,
            Material sharedGouacheMat,
            Func<Mesh, string, Mesh> meshAssetSaver = null)
        {
            Func<Mesh, string, Mesh> save = meshAssetSaver ?? ((m, _) => m);

            Material vcolMat = sharedGouacheMat;
            if (vcolMat == null || (vcolMat.HasProperty("_UseVertexColorAlbedo") && vcolMat.GetFloat("_UseVertexColorAlbedo") < 0.5f))
            {
                Shader sh = Shader.Find("FreeGuy/GhibliGouacheLit")
                    ?? (sharedGouacheMat != null ? sharedGouacheMat.shader : Shader.Find("Universal Render Pipeline/Lit"));
                if (sh == null) return;
                vcolMat = new Material(sh)
                {
                    name = "Mat_Powerhouse_CutawayVertexColor",
                    enableInstancing = false
                };
                if (vcolMat.HasProperty("_UseVertexColorAlbedo")) vcolMat.SetFloat("_UseVertexColorAlbedo", 1.0f);
                if (vcolMat.HasProperty("_BaseMap")) vcolMat.SetTexture("_BaseMap", Texture2D.whiteTexture);
                if (vcolMat.HasProperty("_Roughness")) vcolMat.SetFloat("_Roughness", 0.84f);
                if (vcolMat.HasProperty("_Metallic")) vcolMat.SetFloat("_Metallic", 0.02f);
            }
            else
            {
                vcolMat.enableInstancing = false;
            }

            void AttachChildMesh(Transform targetParent, string childName, Mesh mesh, bool castShadow)
            {
                if (targetParent == null || targetParent.Find(childName) != null) return;
                GameObject go = new GameObject(childName);
                go.transform.SetParent(targetParent, worldPositionStays: false);
                go.transform.localPosition = Vector3.zero;
                go.transform.localRotation = Quaternion.identity;
                MeshFilter mf = go.AddComponent<MeshFilter>();
                mf.sharedMesh = mesh;
                MeshRenderer mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = vcolMat;
                mr.SetPropertyBlock(null);
                mr.shadowCastingMode = castShadow ? ShadowCastingMode.On : ShadowCastingMode.Off;
                mr.receiveShadows = true;
            }

            if (cutawayRoofHatch != null)
            {
                Mesh ribsMesh = save(BuildPowerhouseCutawayRoofOverlayMesh(), "EVNPowerhouse_CutawayRoofRibs_Mesh");
                AttachChildMesh(cutawayRoofHatch, "PowerhouseCutawayRoofRibs", ribsMesh, castShadow: true);

                Transform clerestoryPivot = cutawayRoofHatch.parent != null
                    ? SharedGlbRigBinder.FindDeepChild(cutawayRoofHatch.parent, "Cutaway_ClerestoryPivot")
                    : null;
                if (clerestoryPivot != null)
                {
                    Mesh louverMesh = save(BuildPowerhouseCutawayClerestoryOverlayMesh(), "EVNPowerhouse_CutawayClerestoryLouvers_Mesh");
                    AttachChildMesh(clerestoryPivot, "PowerhouseCutawayClerestoryLouvers", louverMesh, castShadow: true);
                }
            }

            if (cutawayLowerFrontShutter != null)
            {
                Mesh mullionMesh = save(BuildPowerhouseCutawayShutterOverlayMesh(), "EVNPowerhouse_CutawayShutterMullions_Mesh");
                AttachChildMesh(cutawayLowerFrontShutter, "PowerhouseCutawayShutterMullions", mullionMesh, castShadow: false);
            }
        }

        private static void AppendIndustrialMullionWindowBay(
            GhibliMeshBuilder b,
            Vector3 faceCenter,
            Quaternion faceRot,
            float widthX,
            float heightY,
            int cols,
            int rows)
        {
            Vector3 WP(float x, float y, float z) => faceCenter + faceRot * new Vector3(x, y, z);
            float hx = widthX * 0.5f;
            float hy = heightY * 0.5f;

            // Blue-tinted architectural glass pane (nightGlow = 192 -> cool slate sky reflection by day, warm amber at night!)
            b.AddBox(WP(0f, 0f, 0.04f), new Vector3(widthX - 0.16f, heightY - 0.16f, 0.10f), ColTurbineGlassBlue, faceRot);

            // Anodized silver-aluminum outer casing frame + concrete sunshade eyebrow & sloped sill
            b.AddBox(WP(0f,  hy, 0.11f), new Vector3(widthX + 0.14f, 0.18f, 0.22f), ColAluminumFrame, faceRot);
            b.AddBox(WP(0f, -hy, 0.13f), new Vector3(widthX + 0.22f, 0.20f, 0.28f), ColConcreteIvory, faceRot);
            b.AddBox(WP(-hx, 0f, 0.11f), new Vector3(0.18f, heightY, 0.20f), ColAluminumFrame, faceRot);
            b.AddBox(WP( hx, 0f, 0.11f), new Vector3(0.18f, heightY, 0.20f), ColAluminumFrame, faceRot);
            if (heightY > 4.0f)
            {
                b.AddBox(WP(0f, hy + 0.22f, 0.30f), new Vector3(widthX + 0.44f, 0.16f, 0.58f), ColConcreteIvory, faceRot);
            }

            // Crisp vertical aluminum mullions & horizontal transoms
            int safeCols = Mathf.Max(1, cols);
            for (int c = 1; c < safeCols; c++)
            {
                float mx = Mathf.Lerp(-hx, hx, c / (float)safeCols);
                b.AddBox(WP(mx, 0f, 0.12f), new Vector3(0.11f, heightY - 0.12f, 0.15f), ColAluminumBright, faceRot);
            }
            int safeRows = Mathf.Max(1, rows);
            for (int r = 1; r < safeRows; r++)
            {
                float ty = Mathf.Lerp(-hy, hy, r / (float)safeRows);
                b.AddBox(WP(0f, ty, 0.13f), new Vector3(widthX - 0.08f, 0.13f, 0.17f), ColAluminumBright, faceRot);
            }
        }

        private static void AppendXBracedTakeoffAFramePortal(
            GhibliMeshBuilder b,
            Vector3 centerPos,
            Quaternion rot,
            float spanWidthX,
            float legSpreadZ,
            float beamHeightY,
            float spireHeightM)
        {
            Vector3 AP(float x, float y, float z) => centerPos + rot * new Vector3(x, y, z);
            float halfSpanX = spanWidthX * 0.5f;
            float halfFootZ = legSpreadZ * 0.5f;

            // 1. Left & Right Inclined X-Braced Steel A-Frame Portal Legs + Concrete Pedestals
            foreach (float sx in new[] { -1f, 1f })
            {
                float baseX = sx * (halfSpanX + 0.45f);
                float topX  = sx * (halfSpanX - 0.15f);

                foreach (float sz in new[] { -1f, 1f })
                {
                    b.AddBox(AP(baseX, 0.28f, sz * halfFootZ), new Vector3(0.76f, 0.56f, 0.76f), ColConcreteIvory, rot);
                }

                const int tiers = 5;
                for (int t = 0; t < tiers; t++)
                {
                    float f0 = t / (float)tiers;
                    float f1 = (t + 1) / (float)tiers;
                    float y0 = Mathf.Lerp(0.50f, beamHeightY, f0);
                    float y1 = Mathf.Lerp(0.50f, beamHeightY, f1);
                    float x0 = Mathf.Lerp(baseX, topX, f0);
                    float x1 = Mathf.Lerp(baseX, topX, f1);
                    float z0 = Mathf.Lerp(halfFootZ, 0.36f, f0);
                    float z1 = Mathf.Lerp(halfFootZ, 0.36f, f1);

                    // Front & back inclined chords + horizontal batten + X-diagonals
                    AppendStrutBox(b, AP(x0, y0, -z0), AP(x1, y1, -z1), 0.14f, 0.14f, ColSteelGalv);
                    AppendStrutBox(b, AP(x0, y0,  z0), AP(x1, y1,  z1), 0.14f, 0.14f, ColSteelGalv);
                    AppendStrutBox(b, AP(x1, y1, -z1), AP(x1, y1,  z1), 0.09f, 0.09f, ColSteelGalv);
                    AppendStrutBox(b, AP(x0, y0, -z0), AP(x1, y1,  z1), 0.075f, 0.075f, ColSteelGalv);
                    AppendStrutBox(b, AP(x0, y0,  z0), AP(x1, y1, -z1), 0.075f, 0.075f, ColSteelGalv);
                }

                // Tall tapered lightning arrestor spire + copper corona ring crowning each A-frame peak!
                if (spireHeightM > 0.2f)
                {
                    Vector3 peak = AP(topX, beamHeightY + 0.18f, 0f);
                    b.AddCylinderY(peak, spireHeightM, 0.11f, 0.018f, 6, ColAluminumBright, rot);
                    b.AddTorusRing(peak + Vector3.up * (spireHeightM * 0.72f), 0.22f, 0.025f, 8, 4, ColCopperBright, rot);
                }
            }

            // 2. Open Box-Truss Overhead Cross-Girder (6 X-Braced Bays) + Knee Gussets + 3 Porcelain Tension Insulator Strings
            const int bays = 6;
            float girderSpan = spanWidthX + 1.1f;
            float botY = beamHeightY - 0.92f;
            float topYBeam = beamHeightY + 0.16f;
            const float hz = 0.42f;

            for (int sb = 0; sb < bays; sb++)
            {
                float x0 = Mathf.Lerp(-girderSpan * 0.5f, girderSpan * 0.5f, sb / (float)bays);
                float x1 = Mathf.Lerp(-girderSpan * 0.5f, girderSpan * 0.5f, (sb + 1) / (float)bays);
                foreach (float sz in new[] { -1f, 1f })
                {
                    AppendStrutBox(b, AP(x0, topYBeam, sz * hz), AP(x1, topYBeam, sz * hz), 0.10f, 0.10f, ColSteelGalv);
                    AppendStrutBox(b, AP(x0, botY,     sz * hz), AP(x1, botY,     sz * hz), 0.10f, 0.10f, ColSteelGalv);
                    AppendStrutBox(b, AP(x0, botY,     sz * hz), AP(x1, topYBeam, sz * hz), 0.06f, 0.06f, ColSteelGalv);
                    AppendStrutBox(b, AP(x0, topYBeam, sz * hz), AP(x1, botY,     sz * hz), 0.06f, 0.06f, ColSteelGalv);
                }
                AppendStrutBox(b, AP(x0, topYBeam, -hz), AP(x1, topYBeam, hz), 0.055f, 0.055f, ColSteelGalv);
            }

            // Knee braces & 3-phase 9-shed porcelain suspension/dead-end insulator strings
            foreach (float sx in new[] { -1f, 1f })
            {
                AppendStrutBox(b, AP(sx * (halfSpanX - 0.1f), beamHeightY - 2.6f, 0f), AP(sx * (halfSpanX - 2.0f), botY, 0f), 0.11f, 0.11f, ColSteelGalv);
            }

            Color32[] phases = { ColPhaseRed, ColPhaseYellow, ColPhaseBlue };
            for (int p = 0; p < 3; p++)
            {
                float ix = (p - 1) * (spanWidthX * 0.28f);
                Vector3 insOrigin = AP(ix, botY - 1.95f, 0f);
                b.AddLatheY(insOrigin, ScaleProfile(PorcelainInsulator9ShedProfile, 0.92f), 6, ColPorcelainBrown, ColPorcelainGlaze, rot);
                b.AddBox(insOrigin + Vector3.up * 1.92f, new Vector3(0.26f, 0.18f, 0.26f), phases[p], rot);
            }
        }

        // =====================================================================
        // 3. FAMILY 04 — 220kV SWITCHYARD LATTICE GANTRIES, BUSHINGS & BUSBARS
        // =====================================================================

        /// <summary>
        /// Enriches the 220kV Switchyard &amp; Powerhouse transformer deck with:
        /// - Curbed crushed-granite switchyard pad framing, oil-containment beds, blast firewalls &amp; internal asphalt road
        /// - Full 4-side perimeter palisade security fence with barbed-wire outriggers, sliding vehicular gate &amp; guard booth
        /// - 4 freestanding 24.5m tall lightning arrestor spires + 10 gantry lightning finials with copper corona rings
        /// - 3 crisp steel X-braced A-frame outgoing line-takeoff portals + 5 open X-braced lattice bus gantries
        /// - 24-fin transformer cooling radiator banks, 11-shed porcelain bushings, copper-gold rigid busbars &amp; SF6 breakers
        /// </summary>
        public static Mesh BuildSwitchyardMicroDetailsMesh(
            LandmarkAnchorManifest subLm,
            LandmarkAnchorManifest phLm = null,
            WorldHeightSampler sampler = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            if (subLm == null)
            {
                return b.ToMesh("SwitchyardMicroDetails_Mesh");
            }

            Vector3 sPos = subLm.Position;
            Quaternion sRot = subLm.Rotation;
            Vector3 SP(float x, float y, float z) => sPos + sRot * new Vector3(x, y, z);

            // A2. Curbed Crushed-Granite Switchyard Pad Framing, Internal Asphalt Access Road & Blast Firewalls!
            AppendSwitchyardPadFramingAndPerimeterFence(b, sPos, sRot);

            // B. Switchyard 220kV Autotransformers (AT1 at x=-6, AT4 at x=+11) + Station Service Transformer (x=+26)
            AppendTransformer24FinAndPorcelainAccents(b, SP(-6.0f, 0.25f, -13.5f), sRot);
            AppendTransformer24FinAndPorcelainAccents(b, SP(11.0f, 0.25f, -13.5f), sRot);
            AppendTransformer24FinAndPorcelainAccents(b, SP(26.5f, 0.25f, -13.5f), sRot, scale: 0.78f);

            // C. 5 Open X-Braced Steel Lattice Portal Gantries + 10 Tall Lightning Spires + 3 Crisp X-Braced A-Frame Takeoff Portals!
            for (int g = -2; g <= 2; g++)
            {
                float gx = g * 14.5f + 10.0f;
                AppendOpenLatticePortalGantry(b, SP(gx, 0.2f, 0f), sRot, spanZ: 28.0f, heightY: 15.8f);

                // Tall lightning arrestor finials with copper corona rings atop each gantry column
                foreach (float sz in new[] { -14.0f, 14.0f })
                {
                    b.AddCylinderY(SP(gx, 16.0f, sz), 3.6f, 0.11f, 0.018f, 6, ColAluminumBright, sRot);
                    b.AddTorusRing(SP(gx, 18.5f, sz), 0.22f, 0.024f, 8, 4, ColCopperBright, sRot);
                }

                if (g < 2)
                {
                    float bayX = gx + 7.25f;
                    AppendSwitchyardBayApparatus(b, SP(bayX, 0.2f, 0f), sRot);
                }
            }

            // 3 Crisp Steel X-Braced A-Frame Outgoing Line-Takeoff Portals along the +Z HV corridor edge (z = +17.6m)
            foreach (float afX in new[] { -4.5f, 10.0f, 24.5f })
            {
                AppendXBracedTakeoffAFramePortal(
                    b,
                    SP(afX, 0.26f, 17.6f),
                    sRot,
                    spanWidthX: 8.8f,
                    legSpreadZ: 2.8f,
                    beamHeightY: 16.4f,
                    spireHeightM: 3.5f);

                // Overhead copper phase jumpers linking main busbars to outgoing A-frame takeoff portals
                for (int p = 0; p < 3; p++)
                {
                    float px = afX + (p - 1) * 2.45f;
                    float bz = 3.8f + p * 2.7f;
                    b.AddTubeAlongPolyline(
                        new[] { SP(px, 11.95f, bz), SP(px, 13.8f, 13.2f), SP(px, 15.4f, 17.6f) },
                        0.052f, 0.052f, 5, ColCopperBright, ColCopperBusbar);
                }
            }

            // 4 Dedicated 24.5m Tall Freestanding Tapered Lattice Lightning Arrestor Spires (Kim Thu Sét Độc Lập EVN)
            Vector2[] lightningMastXZ =
            {
                new Vector2(-43.2f, -20.2f),
                new Vector2( 43.5f, -20.2f),
                new Vector2( 43.5f,  20.2f),
                new Vector2(-15.5f,  20.2f)
            };
            for (int lm = 0; lm < lightningMastXZ.Length; lm++)
            {
                AppendTallLightningArrestorSpire(b, SP(lightningMastXZ[lm].x, 0.25f, lightningMastXZ[lm].y), sRot, totalHeightM: 24.5f);
            }

            // D. Dual 3-Phase Copper-Gold Rigid Tubular Busbars (Upper 220kV & Lower Transfer Bus) + Post Insulators
            float[] busZs = { -9.2f, -6.5f, -3.8f, 3.8f, 6.5f, 9.2f };
            Color32[] phaseCapCols = { ColPhaseRed, ColPhaseYellow, ColPhaseBlue };
            for (int bi = 0; bi < busZs.Length; bi++)
            {
                float bz = busZs[bi];
                Color32 phCol = phaseCapCols[bi % 3];
                Vector3 barStart = SP(-20.5f, 11.95f, bz);
                Vector3 barEnd   = SP( 40.5f, 11.95f, bz);
                b.AddTubeAlongPolyline(new[] { barStart, barEnd }, 0.11f, 0.11f, 6, ColCopperBusbar, ColCopperBright);

                // Post-insulator supports & copper vertical droppers at each bay
                for (int sup = -1; sup <= 2; sup++)
                {
                    float sx = sup * 14.5f + 2.75f;
                    b.AddCylinderY(SP(sx, 9.55f, bz), 2.35f, 0.14f, 0.12f, 6, ColPorcelainGlaze, sRot);
                    b.AddBox(SP(sx, 9.45f, bz), new Vector3(0.28f, 0.24f, 0.28f), phCol, sRot);
                    b.AddBox(SP(sx, 4.85f, bz), new Vector3(0.24f, 9.1f, 0.24f), ColSteelGalv, sRot);
                }
            }

            // Transverse copper-gold rigid feeder busbars linking AT1 & AT4 into main bus
            foreach (float tx in new[] { -6.0f, 11.0f })
            {
                for (int p = 0; p < 3; p++)
                {
                    float px = tx - 1.85f + p * 1.85f;
                    float targetZ = -9.2f + p * 2.7f;
                    b.AddTubeAlongPolyline(
                        new[] { SP(px, 9.15f, -13.15f), SP(px, 10.45f, -10.5f), SP(px, 11.92f, targetZ) },
                        0.065f, 0.065f, 5, ColCopperBright, ColCopperBusbar);
                }
            }

            // E. 2-Story SCADA Control House Architectural Accents, EVN Signboard, Rooftop Telemetry Mast & Gate
            AppendScadaControlHouseAccents(b, sPos, sRot);

            // F. Add ±X Lateral Face X-Bracing to the 5 SE Bluff Double-Circuit 220kV Lattice Pylons
            if (phLm != null)
            {
                AppendCorridorPylonLateralBracing(b, phLm, subLm, sampler);
            }

            return b.ToMesh("SwitchyardMicroDetails_Mesh");
        }

        private static void AppendSwitchyardPadFramingAndPerimeterFence(
            GhibliMeshBuilder b,
            Vector3 sPos,
            Quaternion sRot)
        {
            Vector3 SP(float x, float y, float z) => sPos + sRot * new Vector3(x, y, z);

            // 1. Chamfered Cream-Concrete Perimeter Pad Curb Wall (95.4m x 46.8m)
            const float padHX = 47.6f;
            const float padHZ = 23.4f;
            b.AddBox(SP(0f, 0.36f,  padHZ), new Vector3(padHX * 2f + 0.6f, 0.42f, 0.56f), ColConcreteIvory, sRot);
            b.AddBox(SP(-41.6f, 0.36f, -padHZ), new Vector3(12.6f, 0.42f, 0.56f), ColConcreteIvory, sRot);
            b.AddBox(SP( 10.8f, 0.36f, -padHZ), new Vector3(74.2f, 0.42f, 0.56f), ColConcreteIvory, sRot);
            b.AddBox(SP(-padHX, 0.36f, 0f), new Vector3(0.56f, 0.42f, padHZ * 2f), ColConcreteIvory, sRot);
            b.AddBox(SP( padHX, 0.36f, 0f), new Vector3(0.56f, 0.42f, padHZ * 2f), ColConcreteIvory, sRot);

            // 2. Curbed Crushed-Granite Switchyard Equipment Beds (catching 240m quarry-granite Voronoi relief!)
            for (int bay = 0; bay < 4; bay++)
            {
                float bx = -11.75f + bay * 14.5f;
                b.AddBox(SP(bx, 0.28f, 0f), new Vector3(12.8f, 0.10f, 25.6f), ColConcreteSunlit, sRot);
                b.AddBox(SP(bx, 0.32f, 0f), new Vector3(12.2f, 0.08f, 25.0f), (bay % 2 == 0) ? ColQuarryGraniteMid : ColQuarryGraniteLt, sRot);
            }

            // Curbed crushed-granite transformer oil-containment pads & reinforced-concrete blast firewall between AT4 and SST
            foreach (float tx in new[] { -6.0f, 11.0f, 26.5f })
            {
                b.AddBox(SP(tx, 0.28f, -13.5f), new Vector3(9.4f, 0.14f, 7.2f), ColConcreteIvory, sRot);
                b.AddBox(SP(tx, 0.33f, -13.5f), new Vector3(8.8f, 0.09f, 6.6f), ColQuarryGraniteMid, sRot);
            }
            b.AddBox(SP(19.2f, 4.15f, -13.5f), new Vector3(0.62f, 7.6f, 8.6f), ColConcreteSunlit, sRot);
            b.AddBox(SP(19.2f, 8.05f, -13.5f), new Vector3(0.84f, 0.22f, 8.9f), ColConcreteIvory, sRot);

            // Internal asphalt service driveway linking entrance gate (x=-31, z=-22.8) across front of transformer bays
            b.AddBox(SP(-2.5f, 0.29f, -19.6f), new Vector3(74.0f, 0.08f, 3.8f), ColAsphalt, sRot);
            b.AddBox(SP(-31.0f, 0.29f, -10.5f), new Vector3(6.2f, 0.08f, 24.5f), ColAsphalt, sRot);
            b.AddBox(SP(-2.5f, 0.34f, -17.65f), new Vector3(74.0f, 0.06f, 0.16f), ColCreamMarking, sRot);

            // 3. Full 4-Side Perimeter Palisade Security Fence (Concrete Piers + Steel Pickets + Barbed-Wire Outriggers)
            const float fenceHX = 46.8f;
            const float fenceHZ = 22.8f;
            AppendPerimeterFenceRun(b, SP(-fenceHX, 0.35f,  fenceHZ), SP( fenceHX, 0.35f,  fenceHZ), sRot, 16);
            AppendPerimeterFenceRun(b, SP(-fenceHX, 0.35f, -fenceHZ), SP(-36.0f,   0.35f, -fenceHZ), sRot, 3);
            AppendPerimeterFenceRun(b, SP(-26.0f,   0.35f, -fenceHZ), SP( fenceHX, 0.35f, -fenceHZ), sRot, 13);
            AppendPerimeterFenceRun(b, SP(-fenceHX, 0.35f, -fenceHZ), SP(-fenceHX, 0.35f,  fenceHZ), sRot * Quaternion.Euler(0f, 90f, 0f), 8);
            AppendPerimeterFenceRun(b, SP( fenceHX, 0.35f, -fenceHZ), SP( fenceHX, 0.35f,  fenceHZ), sRot * Quaternion.Euler(0f, 90f, 0f), 8);

            // EVN Security Guardhouse Booth beside Sliding Vehicular Gate + 'CẤM VÀO 220kV' Warning Plaque
            b.AddBox(SP(-38.6f, 1.65f, -20.2f), new Vector3(3.4f, 2.75f, 2.8f), ColConcreteIvory, sRot);
            b.AddHippedRoof(SP(-38.6f, 3.02f, -20.2f), 4.1f, 0.72f, 3.5f, 0.55f, ColTerracotta, ColTerracottaDark, sRot);
            b.AddBox(SP(-38.6f, 1.82f, -21.62f), new Vector3(1.65f, 1.05f, 0.12f), ColTurbineGlassBlue, sRot);
            b.AddBox(SP(-36.88f, 1.82f, -20.2f), new Vector3(0.12f, 1.05f, 1.35f), ColTurbineGlassBlue, sRot);

            // Upgraded Sliding Steel Vehicular Gate Lattice Bars, Track Rail & Hazard Chevrons (at x = -31.0, z = -22.8)
            b.AddBox(SP(-28.5f, 0.30f, -22.8f), new Vector3(16.5f, 0.08f, 0.24f), ColSteelDark, sRot);
            b.AddBox(SP(-31.0f, 2.32f, -22.8f), new Vector3(8.5f, 0.12f, 0.22f), ColSteelDark, sRot);
            b.AddBox(SP(-31.0f, 0.48f, -22.8f), new Vector3(8.5f, 0.22f, 0.22f), ColSteelDark, sRot);
            for (int gp = -8; gp <= 8; gp++)
            {
                b.AddBox(SP(-31.0f + gp * 0.48f, 1.40f, -22.8f), new Vector3(0.06f, 1.82f, 0.22f), ColSteelDark, sRot);
            }
            b.AddBox(SP(-23.2f, 1.55f, -22.92f), new Vector3(2.8f, 0.68f, 0.12f), ColCreamMarking, sRot);
            b.AddBox(SP(-23.2f, 1.55f, -22.98f), new Vector3(2.6f, 0.52f, 0.08f), ColPhaseRed, sRot);
            AppendHydroReliefText(
                b,
                SP(-23.2f, 1.55f, -23.04f),
                sRot * Quaternion.Euler(0f, 180f, 0f),
                "220KV",
                maxSpanWidthM: 2.1f,
                charHeightM: 0.34f,
                reliefDepthM: 0.06f,
                ColCreamMarking);
        }

        private static void AppendPerimeterFenceRun(
            GhibliMeshBuilder b,
            Vector3 startWorld,
            Vector3 endWorld,
            Quaternion panelRot,
            int bays)
        {
            int safeBays = Mathf.Max(1, bays);
            Vector3 span = endWorld - startWorld;
            float totalLen = span.magnitude;
            if (totalLen < 0.5f) return;
            Quaternion runRot = Quaternion.LookRotation(span / totalLen, Vector3.up);

            // Continuous upper & lower galvanized palisade rails + 3-strand angled barbed-wire security top
            Vector3 mid = (startWorld + endWorld) * 0.5f;
            b.AddBox(mid + Vector3.up * 1.86f, new Vector3(0.07f, 0.07f, totalLen), ColSteelDark, runRot);
            b.AddBox(mid + Vector3.up * 0.36f, new Vector3(0.07f, 0.07f, totalLen), ColSteelDark, runRot);
            b.AddBox(mid + Vector3.up * 2.24f, new Vector3(0.03f, 0.03f, totalLen), ColAluminumFrame, runRot);
            b.AddBox(mid + Vector3.up * 2.40f, new Vector3(0.03f, 0.03f, totalLen), ColAluminumFrame, runRot);

            for (int i = 0; i <= safeBays; i++)
            {
                Vector3 postBase = Vector3.Lerp(startWorld, endWorld, i / (float)safeBays);
                b.AddBox(postBase + Vector3.up * 1.05f, new Vector3(0.28f, 2.12f, 0.28f), ColConcreteIvory, panelRot);
                b.AddBox(postBase + Vector3.up * 2.16f, new Vector3(0.34f, 0.10f, 0.34f), ColConcreteSunlit, panelRot);
                // Angled barbed-wire steel outrigger arm
                b.AddBox(postBase + Vector3.up * 2.30f, new Vector3(0.05f, 0.36f, 0.05f), ColSteelGalv, panelRot * Quaternion.Euler(0f, 0f, 28f));

                if (i < safeBays)
                {
                    Vector3 nextBase = Vector3.Lerp(startWorld, endWorld, (i + 1) / (float)safeBays);
                    for (int pk = 1; pk <= 5; pk++)
                    {
                        Vector3 pkPos = Vector3.Lerp(postBase, nextBase, pk / 6.0f);
                        b.AddBox(pkPos + Vector3.up * 1.14f, new Vector3(0.045f, 1.68f, 0.045f), ColSteelGalv, runRot);
                    }
                }
            }
        }

        private static void AppendTallLightningArrestorSpire(
            GhibliMeshBuilder b,
            Vector3 basePos,
            Quaternion rot,
            float totalHeightM)
        {
            Vector3 LP(float x, float y, float z) => basePos + rot * new Vector3(x, y, z);
            float latticeH = totalHeightM * 0.56f;

            // Concrete pedestal + 4-chord X-braced lower steel lattice tower
            b.AddFrustumBox(LP(0f, 0f, 0f), new Vector2(1.65f, 1.65f), new Vector2(1.25f, 1.25f), 0.65f, ColConcreteWeathered, ColConcreteIvory, rot);
            const int tiers = 4;
            for (int t = 0; t < tiers; t++)
            {
                float f0 = t / (float)tiers;
                float f1 = (t + 1) / (float)tiers;
                float y0 = Mathf.Lerp(0.62f, latticeH, f0);
                float y1 = Mathf.Lerp(0.62f, latticeH, f1);
                float w0 = Mathf.Lerp(0.52f, 0.22f, f0);
                float w1 = Mathf.Lerp(0.52f, 0.22f, f1);

                foreach (float sx in new[] { -1f, 1f })
                {
                    foreach (float sz in new[] { -1f, 1f })
                    {
                        AppendStrutBox(b, LP(sx * w0, y0, sz * w0), LP(sx * w1, y1, sz * w1), 0.065f, 0.065f, ColSteelGalv);
                    }
                    AppendStrutBox(b, LP(sx * w0, y0, -w0), LP(sx * w1, y1,  w1), 0.042f, 0.042f, ColSteelGalv);
                    AppendStrutBox(b, LP(sx * w0, y0,  w0), LP(sx * w1, y1, -w1), 0.042f, 0.042f, ColSteelGalv);
                }
            }

            // Red-and-white aviation-banded upper tubular spire + copper corona ring + 3-prong Franklin crown!
            float upperH = totalHeightM - latticeH;
            const int bands = 4;
            for (int bd = 0; bd < bands; bd++)
            {
                float bf0 = bd / (float)bands;
                float bf1 = (bd + 1) / (float)bands;
                float by = latticeH + bf0 * upperH;
                float r0 = Mathf.Lerp(0.16f, 0.025f, bf0);
                float r1 = Mathf.Lerp(0.16f, 0.025f, bf1);
                Color32 bandCol = (bd % 2 == 0) ? ColPhaseRed : ColCreamMarking;
                b.AddCylinderY(LP(0f, by, 0f), upperH / bands + 0.04f, r0, r1, 6, bandCol, rot);
            }
            b.AddTorusRing(LP(0f, totalHeightM - 1.15f, 0f), 0.26f, 0.026f, 8, 4, ColCopperBright, rot);
            b.AddCylinderY(LP(0f, totalHeightM - 0.1f, 0f), 1.35f, 0.028f, 0.008f, 5, ColCopperBright, rot);
            AppendStrutBox(b, LP(0f, totalHeightM + 0.35f, 0f), LP(-0.28f, totalHeightM + 0.95f, 0f), 0.022f, 0.022f, ColCopperBright);
            AppendStrutBox(b, LP(0f, totalHeightM + 0.35f, 0f), LP( 0.28f, totalHeightM + 0.95f, 0f), 0.022f, 0.022f, ColCopperBright);
        }

        private static void AppendTransformer24FinAndPorcelainAccents(
            GhibliMeshBuilder b,
            Vector3 basePos,
            Quaternion rot,
            float scale = 1.0f)
        {
            Vector3 TP(float x, float y, float z) => basePos + rot * new Vector3(x * scale, y * scale, z * scale);

            // 1. 24-Fin High-Density Radiator Cooling Banks (12 front + 12 rear thin radiator plates + headers + fans)
            foreach (float sz in new[] { -1f, 1f })
            {
                float finZ = sz * 2.54f;
                b.AddBox(TP(0f, 4.38f, finZ * 0.92f), new Vector3(5.3f * scale, 0.18f * scale, 0.55f * scale), ColSteelGalv, rot);
                b.AddBox(TP(0f, 1.18f, finZ * 0.92f), new Vector3(5.3f * scale, 0.18f * scale, 0.55f * scale), ColSteelGalv, rot);

                for (int f = 0; f < 7; f++)
                {
                    float fx = Mathf.Lerp(-2.52f, 2.52f, f / 6.0f);
                    b.AddBox(TP(fx, 2.78f, finZ), new Vector3(0.085f * scale, 3.35f * scale, 0.82f * scale), ColSteelMid, rot);
                }

                // Twin forced-air cooling fan shrouds per bank
                foreach (float fanX in new[] { -1.35f, 1.35f })
                {
                    b.AddCylinderY(TP(fanX, 2.45f, finZ + sz * 0.44f), 0.18f * scale, 0.46f * scale, 0.46f * scale, 6, ColSteelDark,
                        rot * Quaternion.Euler(sz > 0f ? 90f : -90f, 0f, 0f));
                }
            }

            // 2. Detailed Conservator Tank End-Domes, Buchholz Relay Pipe, Silica-Gel Breather & Explosion Vent
            b.AddCylinderY(TP(-2.35f, 5.95f, -1.1f), 4.7f * scale, 0.62f * scale, 0.62f * scale, 10, ColSteelGalv, rot * Quaternion.Euler(0f, 0f, -90f));
            b.AddTubeAlongPolyline(new[] { TP(0.4f, 5.1f, -0.4f), TP(0.1f, 5.85f, -1.1f) }, 0.09f * scale, 0.09f * scale, 5, ColSteelDark, ColSteelGalv);
            b.AddTubeAlongPolyline(new[] { TP(1.8f, 5.15f, -0.8f), TP(2.55f, 6.85f, -1.25f), TP(2.75f, 6.65f, -1.55f) }, 0.12f * scale, 0.10f * scale, 5, ColSteelGalv, ColSteelDark);
            b.AddCylinderY(TP(-2.52f, 4.35f, -1.65f), 0.95f * scale, 0.14f * scale, 0.14f * scale, 6, ColEvnBlue, rot);

            // 3. EVN Safety-Red Fire-Deluge Ring Pipework & Spray Risers Around Transformer Pad
            const float ringX = 3.38f;
            const float ringZ = 3.08f;
            foreach (float ry in new[] { 1.35f, 4.55f })
            {
                Vector3 c00 = TP(-ringX, ry, -ringZ);
                Vector3 c10 = TP( ringX, ry, -ringZ);
                Vector3 c11 = TP( ringX, ry,  ringZ);
                Vector3 c01 = TP(-ringX, ry,  ringZ);
                b.AddTubeAlongPolyline(new[] { c00, c10, c11, c01, c00 }, 0.055f * scale, 0.055f * scale, 4, ColDelugeFireRed, ColDelugeFireRed, capEnds: false);
            }
            foreach (float sx in new[] { -ringX, ringX })
            {
                foreach (float sz in new[] { -ringZ, ringZ })
                {
                    b.AddCylinderY(TP(sx, 0.35f, sz), 4.25f * scale, 0.055f * scale, 0.055f * scale, 5, ColDelugeFireRed, rot);
                }
            }

            // 4. 3 HV 11-Shed Lathe Porcelain Bushings + 3 MV Bushings with EVN Red / Yellow / Blue Phase Caps!
            Color32[] evnPhases = { ColPhaseRed, ColPhaseYellow, ColPhaseBlue };
            for (int p = 0; p < 3; p++)
            {
                float bx = -1.85f + p * 1.85f;
                Vector3 hvOrigin = TP(bx, 5.22f, 0.35f);
                b.AddCylinderY(hvOrigin - Vector3.up * (0.25f * scale), 0.38f * scale, 0.38f * scale, 0.34f * scale, 8, ColSteelDark, rot);

                Vector2[] scaledHv = ScaleProfile(PorcelainBushing11ShedProfile, scale * 1.06f);
                b.AddLatheY(hvOrigin, scaledHv, 9, ColPorcelainBrown, ColPorcelainGlaze, rot);

                Vector3 capBase = hvOrigin + Vector3.up * (3.28f * scale);
                b.AddCylinderY(capBase, 0.62f * scale, 0.25f * scale, 0.16f * scale, 8, evnPhases[p], rot);
                b.AddTorusRing(capBase + Vector3.up * (0.52f * scale), 0.28f * scale, 0.045f * scale, 8, 4, ColCopperBright, rot);

                // Secondary MV angled porcelain bushing on +Z side
                Quaternion mvTilt = rot * Quaternion.Euler(18f, 0f, 0f);
                Vector3 mvOrigin = TP(bx, 5.05f, 1.48f);
                Vector2[] scaledMv = ScaleProfile(PorcelainInsulator9ShedProfile, scale * 0.78f);
                b.AddLatheY(mvOrigin, scaledMv, 8, ColPorcelainBrown, ColPorcelainGlaze, mvTilt);
                b.AddCylinderY(mvOrigin + (mvTilt * Vector3.up) * (1.62f * scale), 0.32f * scale, 0.15f * scale, 0.10f * scale, 6, evnPhases[p], mvTilt);
            }
        }

        private static void AppendOpenLatticePortalGantry(
            GhibliMeshBuilder b,
            Vector3 centerPos,
            Quaternion rot,
            float spanZ,
            float heightY)
        {
            float hz = spanZ * 0.5f;
            Vector3 GP(float x, float y, float z) => centerPos + rot * new Vector3(x, y, z);

            // 1. Open 4-Chord Angle-Iron Lattice Columns with 5 Tiers of 4-Face Diagonal X-Bracing
            foreach (float sz in new[] { -1f, 1f })
            {
                float cz = sz * hz;
                const int colTiers = 5;
                for (int t = 0; t < colTiers; t++)
                {
                    float f0 = t / (float)colTiers;
                    float f1 = (t + 1) / (float)colTiers;
                    float y0 = Mathf.Lerp(0.8f, heightY, f0);
                    float y1 = Mathf.Lerp(0.8f, heightY, f1);
                    float w0 = Mathf.Lerp(0.68f, 0.38f, f0);
                    float w1 = Mathf.Lerp(0.68f, 0.38f, f1);

                    // 4 corner chords + horizontal battens + 4-face X-bracing
                    foreach (float cx in new[] { -1f, 1f })
                    {
                        foreach (float czOff in new[] { -1f, 1f })
                        {
                            AppendStrutBox(b, GP(cx * w0, y0, cz + czOff * w0), GP(cx * w1, y1, cz + czOff * w1), 0.085f, 0.085f, ColSteelGalv);
                        }
                        // ±X face X-braces
                        AppendStrutBox(b, GP(cx * w0, y0, cz - w0), GP(cx * w1, y1, cz + w1), 0.055f, 0.055f, ColSteelGalv);
                        AppendStrutBox(b, GP(cx * w0, y0, cz + w0), GP(cx * w1, y1, cz - w1), 0.055f, 0.055f, ColSteelGalv);
                    }
                    // ±Z face X-braces
                    foreach (float czOff in new[] { -1f, 1f })
                    {
                        AppendStrutBox(b, GP(-w0, y0, cz + czOff * w0), GP( w1, y1, cz + czOff * w1), 0.055f, 0.055f, ColSteelGalv);
                        AppendStrutBox(b, GP( w0, y0, cz + czOff * w0), GP(-w1, y1, cz + czOff * w1), 0.055f, 0.055f, ColSteelGalv);
                    }
                }
            }

            // 2. Open Box-Truss Overhead Cross-Girder (8 X-Braced Bays) + Knee Gussets + 9-Shed Porcelain Strings
            const int beamBays = 8;
            float beamBotY = heightY - 1.15f;
            float beamTopY = heightY + 0.15f;
            const float beamHalfX = 0.56f;
            float totalSpan = spanZ + 2.2f;

            for (int sb = 0; sb < beamBays; sb++)
            {
                float z0 = Mathf.Lerp(-totalSpan * 0.5f, totalSpan * 0.5f, sb / (float)beamBays);
                float z1 = Mathf.Lerp(-totalSpan * 0.5f, totalSpan * 0.5f, (sb + 1) / (float)beamBays);

                foreach (float sx in new[] { -1f, 1f })
                {
                    float bx = sx * beamHalfX;
                    AppendStrutBox(b, GP(bx, beamTopY, z0), GP(bx, beamTopY, z1), 0.09f, 0.09f, ColSteelGalv);
                    AppendStrutBox(b, GP(bx, beamBotY, z0), GP(bx, beamBotY, z1), 0.09f, 0.09f, ColSteelGalv);
                    AppendStrutBox(b, GP(bx, beamBotY, z0), GP(bx, beamTopY, z1), 0.055f, 0.055f, ColSteelGalv);
                    AppendStrutBox(b, GP(bx, beamTopY, z0), GP(bx, beamBotY, z1), 0.055f, 0.055f, ColSteelGalv);
                }
                AppendStrutBox(b, GP(-beamHalfX, beamTopY, z0), GP(beamHalfX, beamTopY, z1), 0.05f, 0.05f, ColSteelGalv);
            }

            // Knee braces into columns
            foreach (float sz in new[] { -1f, 1f })
            {
                AppendStrutBox(b, GP(0f, heightY - 3.1f, sz * hz), GP(0f, beamBotY, sz * (hz - 2.4f)), 0.11f, 0.11f, ColSteelGalv);
            }

            // 6 Lathe-Turned 9-Shed Glazed Porcelain Suspension Insulator Strings + Copper Clamps
            float[] stringZs = { -9.2f, -6.5f, -3.8f, 3.8f, 6.5f, 9.2f };
            for (int iz = 0; iz < stringZs.Length; iz++)
            {
                Vector3 insTop = GP(0f, beamBotY - 2.12f, stringZs[iz]);
                b.AddLatheY(insTop, PorcelainInsulator9ShedProfile, 5, ColPorcelainBrown, ColPorcelainGlaze, rot);
                b.AddBox(insTop - Vector3.up * 0.12f, new Vector3(0.32f, 0.16f, 0.18f), ColCopperBright, rot);
            }
        }

        private static void AppendSwitchyardBayApparatus(GhibliMeshBuilder b, Vector3 bayCenter, Quaternion rot)
        {
            Vector3 BP(float x, float y, float z) => bayCenter + rot * new Vector3(x, y, z);
            Color32[] phases = { ColPhaseRed, ColPhaseYellow, ColPhaseBlue };
            float[] phaseZs = { -6.5f, 0.0f, 6.5f };

            for (int p = 0; p < 3; p++)
            {
                float pz = phaseZs[p];
                Color32 phCol = phases[p];

                // 1. SF6 Live-Tank T-Head Horizontal Twin-Interrupter Porcelain Circuit Breaker
                b.AddBox(BP(0f, 2.15f, pz + 0.65f), new Vector3(0.68f, 0.92f, 0.52f), ColConcreteIvory, rot);
                b.AddBox(BP(0f, 2.35f, pz + 0.92f), new Vector3(0.24f, 0.24f, 0.06f), phCol, rot);
                b.AddLatheY(BP(0f, 2.55f, pz), PorcelainInsulator9ShedProfile, 5, ColPorcelainBrown, ColPorcelainGlaze, rot);

                // Horizontal T-head twin interrupter chambers along local X
                b.AddBox(BP(0f, 4.82f, pz), new Vector3(0.62f, 0.58f, 0.58f), ColSteelGalv, rot);
                b.AddLatheY(BP(-0.30f, 4.82f, pz), ScaleProfile(PorcelainInsulator9ShedProfile, 0.68f), 5, ColPorcelainBrown, ColPorcelainGlaze, rot * Quaternion.Euler(0f, 0f, 90f));
                b.AddLatheY(BP( 0.30f, 4.82f, pz), ScaleProfile(PorcelainInsulator9ShedProfile, 0.68f), 5, ColPorcelainBrown, ColPorcelainGlaze, rot * Quaternion.Euler(0f, 0f, -90f));
                b.AddCylinderY(BP(-1.85f, 4.82f, pz), 0.28f, 0.20f, 0.20f, 6, ColCopperBright, rot * Quaternion.Euler(0f, 0f, 90f));
                b.AddCylinderY(BP( 1.85f, 4.82f, pz), 0.28f, 0.20f, 0.20f, 6, ColCopperBright, rot * Quaternion.Euler(0f, 0f, -90f));

                // 2. Rotary Center-Break Disconnector Switch (x = -3.4m) + Copper Contact Blade
                b.AddBox(BP(-3.4f, 1.35f, pz), new Vector3(0.32f, 2.3f, 2.1f), ColSteelGalv, rot);
                b.AddCylinderY(BP(-3.4f, 2.5f, pz - 0.78f), 1.65f, 0.13f, 0.11f, 6, ColPorcelainGlaze, rot);
                b.AddCylinderY(BP(-3.4f, 2.5f, pz + 0.78f), 1.65f, 0.13f, 0.11f, 6, ColPorcelainGlaze, rot);
                b.AddBox(BP(-3.4f, 4.22f, pz), new Vector3(0.12f, 0.10f, 1.82f), ColCopperBright, rot);
                b.AddCylinderY(BP(-3.4f, 0.4f, pz - 0.78f), 2.1f, 0.035f, 0.035f, 4, ColSteelDark, rot);

                // 3. Current / Capacitive Voltage Transformer (CT/CVT) Column (x = +3.5m)
                b.AddBox(BP(3.5f, 1.15f, pz), new Vector3(0.78f, 1.9f, 0.78f), ColSteelGalv, rot);
                b.AddLatheY(BP(3.5f, 2.1f, pz), ScaleProfile(PorcelainInsulator9ShedProfile, 1.05f), 5, ColPorcelainGlaze, ColConcreteIvory, rot);
                b.AddBox(BP(3.5f, 4.48f, pz), new Vector3(0.68f, 0.56f, 0.68f), ColSteelDark, rot);
                b.AddBox(BP(3.5f, 4.82f, pz), new Vector3(0.24f, 0.18f, 0.24f), phCol, rot);

                // Flexible copper phase jumper linking disconnector -> SF6 T-head -> CT -> overhead busbar
                b.AddTubeAlongPolyline(
                    new[] { BP(-3.4f, 4.28f, pz), BP(-1.95f, 4.82f, pz) },
                    0.045f, 0.045f, 4, ColCopperBusbar, ColCopperBright);
                b.AddTubeAlongPolyline(
                    new[] { BP(1.95f, 4.82f, pz), BP(3.5f, 4.75f, pz), BP(3.5f, 11.92f, pz) },
                    0.045f, 0.045f, 4, ColCopperBright, ColCopperBusbar);
            }
        }

        private static void AppendScadaControlHouseAccents(GhibliMeshBuilder b, Vector3 sPos, Quaternion sRot)
        {
            Vector3 SP(float x, float y, float z) => sPos + sRot * new Vector3(x, y, z);

            // 1. Cantilevered concrete entry portico canopy + 4-step stairs + handrails + glazed double doors (at z = 4.75f)
            b.AddBox(SP(-31.0f, 3.45f, 3.55f), new Vector3(5.6f, 0.28f, 2.45f), ColConcreteIvory, sRot);
            b.AddCylinderY(SP(-33.3f, 0.25f, 2.65f), 3.2f, 0.16f, 0.15f, 6, ColConcreteSunlit, sRot);
            b.AddCylinderY(SP(-28.7f, 0.25f, 2.65f), 3.2f, 0.16f, 0.15f, 6, ColConcreteSunlit, sRot);
            b.AddBox(SP(-31.0f, 1.75f, 4.68f), new Vector3(2.4f, 2.55f, 0.22f), ColSteelDark, sRot);
            b.AddBox(SP(-31.55f, 1.80f, 4.64f), new Vector3(0.88f, 2.15f, 0.18f), ColAmberWindow, sRot);
            b.AddBox(SP(-30.45f, 1.80f, 4.64f), new Vector3(0.88f, 2.15f, 0.18f), ColAmberWindow, sRot);

            for (int st = 0; st < 4; st++)
            {
                b.AddBox(SP(-31.0f, 0.22f + st * 0.16f, 2.15f + st * 0.42f), new Vector3(3.8f, 0.18f, 0.52f), ColConcreteSunlit, sRot);
            }

            // 2. EVN Cobalt-Blue & Cream Fascia Signboard ('TRẠM 220kV') + Concrete Window Sunshade Eyebrows
            b.AddBox(SP(-31.0f, 7.82f, 4.58f), new Vector3(13.6f, 1.18f, 0.28f), ColCreamMarking, sRot);
            b.AddBox(SP(-31.0f, 7.82f, 4.42f), new Vector3(13.1f, 0.92f, 0.16f), ColEvnBlue, sRot);
            b.AddBox(SP(-36.4f, 7.82f, 4.32f), new Vector3(0.72f, 0.72f, 0.14f), ColPhaseRed, sRot);
            b.AddBox(SP(-36.4f, 7.82f, 4.26f), new Vector3(0.36f, 0.36f, 0.12f), ColPhaseYellow, sRot * Quaternion.Euler(0f, 0f, 45f));

            for (int g = 0; g < 8; g++)
            {
                b.AddBox(SP(-34.8f + g * 1.18f, 7.82f, 4.30f), new Vector3(0.76f, 0.46f, 0.12f), ColCreamMarking, sRot);
            }

            for (int w = -2; w <= 2; w++)
            {
                float wx = -31.0f + w * 4.1f;
                b.AddBox(SP(wx, 7.15f, 4.38f), new Vector3(2.65f, 0.16f, 0.65f), ColConcreteIvory, sRot);
                if (w != 0)
                {
                    b.AddBox(SP(wx, 3.55f, 4.38f), new Vector3(2.65f, 0.16f, 0.65f), ColConcreteIvory, sRot);
                }
            }

            // Side HVAC outdoor split-unit condensers + precast concrete cable-trench checkerplates
            for (int ac = 0; ac < 3; ac++)
            {
                b.AddBox(SP(-42.85f, 1.85f + ac * 1.6f, 9.5f + ac * 1.8f), new Vector3(0.65f, 0.78f, 1.05f), ColConcreteSunlit, sRot);
            }
            b.AddBox(SP(-16.0f, 0.30f, 4.8f), new Vector3(28.0f, 0.08f, 1.35f), ColSteelGalv, sRot);

            // 3. Rooftop SCADA Microwave Telemetry Lattice Mast & Parabolic Dish
            Vector3 mastBase = SP(-36.5f, 11.4f, 11.5f);
            b.AddFrustumBox(mastBase, new Vector2(1.15f, 1.15f), new Vector2(0.32f, 0.32f), 6.8f, ColSteelGalv, ColPhaseRed, sRot);
            b.AddCylinderY(mastBase + sRot * new Vector3(0f, 4.6f, -0.35f), 0.32f, 0.92f, 0.25f, 10, ColConcreteIvory, sRot * Quaternion.Euler(-90f, 0f, 0f));
            b.AddBox(mastBase + Vector3.up * 7.0f, new Vector3(0.24f, 0.28f, 0.24f), ColLanternBulb, sRot);

            // 4. Yellow-Striped Sliding Vehicular Security Gate & Guard Pillars at Yard Entrance
            b.AddBox(SP(-31.0f, 1.35f, -22.8f), new Vector3(8.4f, 2.1f, 0.18f), ColGantryYellow, sRot);
            b.AddBox(SP(-35.6f, 1.35f, -22.8f), new Vector3(0.68f, 2.5f, 0.68f), ColConcreteIvory, sRot);
            b.AddBox(SP(-26.4f, 1.35f, -22.8f), new Vector3(0.68f, 2.5f, 0.68f), ColConcreteIvory, sRot);
        }

        private static void AppendCorridorPylonLateralBracing(
            GhibliMeshBuilder b,
            LandmarkAnchorManifest phLm,
            LandmarkAnchorManifest subLm,
            WorldHeightSampler sampler)
        {
            Vector2[] dryCorridorSeeds =
            {
                new Vector2( 58.0f,  -22.0f),
                new Vector2( 12.0f, -106.0f),
                new Vector2(-12.0f, -196.0f),
                new Vector2(-56.0f, -298.0f),
                new Vector2(-126.0f, -358.0f)
            };

            Vector3 pPos = phLm.Position;
            Quaternion pRot = phLm.Rotation;
            Vector3 sPos = subLm.Position;
            Quaternion sRot = subLm.Rotation;

            Vector3[] towerBases = new Vector3[dryCorridorSeeds.Length];
            for (int k = 0; k < dryCorridorSeeds.Length; k++)
            {
                float px = dryCorridorSeeds[k].x;
                float pz = dryCorridorSeeds[k].y;
                float py = sampler != null ? sampler.SampleTerrainHeight(px, pz) : Mathf.Lerp(pPos.y + 8f, sPos.y, (k + 1) / 6f);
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

            const float heightM = 28.5f;
            const float baseHalf = 3.2f;
            const float waistHalf = 1.35f;
            const float topHalf = 0.58f;
            float topArmY = heightM * 0.90f;

            for (int k = 0; k < towerBases.Length; k++)
            {
                Vector3 prevPt = (k == 0) ? (pPos + pRot * new Vector3(5.5f, 0f, -24.5f)) : towerBases[k - 1];
                Vector3 nextPt = (k == towerBases.Length - 1) ? (sPos + sRot * new Vector3(10f, 0f, 0f)) : towerBases[k + 1];
                Vector3 lineDir = nextPt - prevPt;
                lineDir.y = 0f;
                if (lineDir.sqrMagnitude < 1e-4f) lineDir = Vector3.back;
                Quaternion tRot = Quaternion.LookRotation(lineDir.normalized, Vector3.up);
                Vector3 LP(float x, float y, float z) => towerBases[k] + tRot * new Vector3(x, y, z);

                const int tiers = 5;
                for (int t = 0; t < tiers; t++)
                {
                    float f0 = t / (float)tiers;
                    float f1 = (t + 1) / (float)tiers;
                    float y0 = Mathf.Lerp(0.6f, topArmY, f0);
                    float y1 = Mathf.Lerp(0.6f, topArmY, f1);
                    float h0 = f0 < 0.56f ? Mathf.Lerp(baseHalf, waistHalf, f0 / 0.56f) : Mathf.Lerp(waistHalf, topHalf, (f0 - 0.56f) / 0.44f);
                    float h1 = f1 < 0.56f ? Mathf.Lerp(baseHalf, waistHalf, f1 / 0.56f) : Mathf.Lerp(waistHalf, topHalf, (f1 - 0.56f) / 0.44f);

                    foreach (float sx in new[] { -1f, 1f })
                    {
                        b.AddTubeAlongPolyline(new[] { LP(sx * h0, y0, -h0), LP(sx * h1, y1,  h1) }, 0.068f, 0.058f, 4, ColSteelGalv, ColSteelGalv);
                        b.AddTubeAlongPolyline(new[] { LP(sx * h0, y0,  h0), LP(sx * h1, y1, -h1) }, 0.068f, 0.058f, 4, ColSteelGalv, ColSteelGalv);
                    }
                }
            }
        }

        // =====================================================================
        // 4. FAMILY 05 — SÔNG GÂM BRIDGE 24m C1 APPROACH RAMPS, STAIRS & SCUPPERS
        // =====================================================================

        /// <summary>
        /// Builds smooth 24m C1 lofted stone/asphalt bank approach embankments + cutbank revetment cones
        /// (eliminating the cutbank drop under the side spans), 14-step riverside inspection stairs,
        /// K0 pier-table collars &amp; catwalks, and under-deck rainwater scupper drain spouts.
        /// </summary>
        public static Mesh BuildBridgeApproachRampsAndAccentsMesh(
            RoadSplineManifest[] roads,
            LandmarkAnchorManifest bridgeLm,
            float riverY,
            WorldHeightSampler sampler)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            RoadSplineManifest qlRoad = null;
            List<Vector3> deckPts = new List<Vector3>();
            int firstDeckIdx = -1;
            int lastDeckIdx = -1;

            if (roads != null)
            {
                foreach (RoadSplineManifest r in roads)
                {
                    if (r.id != null && r.id.Contains("ql279") && r.knots != null)
                    {
                        qlRoad = r;
                        for (int i = 0; i < r.knots.Length; i++)
                        {
                            SplineKnot3D k = r.knots[i];
                            if (k.on_deck && k.x < -400f)
                            {
                                if (firstDeckIdx < 0) firstDeckIdx = i;
                                lastDeckIdx = i;
                                deckPts.Add(k.ToVector3());
                            }
                        }
                        if (deckPts.Count >= 2) break;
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
            Quaternion bridgeRot = Quaternion.LookRotation(fwdDir, Vector3.up);

            const float halfDeckW = 5.75f;
            const float topWebHalfW = 3.35f;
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

            // 1. East (spanA) & West (spanB) 24m C1 Lofted Stone/Asphalt Bank Approach Embankments + 14-Step Inspection Stairs
            SplineKnot3D[] qlKnots = qlRoad != null ? qlRoad.knots : null;
            AppendBridgeBankApproachRampAndStairs(
                b, spanA, -fwdDir, qlKnots, firstDeckIdx, knotStepDir: -1, riverY, sampler, isWestBank: false);
            AppendBridgeBankApproachRampAndStairs(
                b, spanB,  fwdDir, qlKnots, lastDeckIdx,  knotStepDir:  1, riverY, sampler, isWestBank: true);

            // 2. Sculpted Hammerhead Pier Cap Crossheads, Laminated Elastomeric Bearing Pads & K0 Inspection Catwalks
            foreach (float pierT in new[] { pierT0, pierT1 })
            {
                Vector3 pDeck = Vector3.Lerp(spanA, spanB, pierT);
                float soffitY = EvalDeckY(pierT) - 0.05f - EvalGirderDepth(pierT);
                Vector3 k0Pos = new Vector3(pDeck.x, soffitY, pDeck.z);

                // Flared hammerhead reinforced-concrete pier cap crosshead (xà mũ trụ) with beveled cantilever corbel ears
                b.AddFrustumBox(
                    k0Pos - Vector3.up * 1.48f,
                    new Vector2(6.4f, 2.55f),
                    new Vector2(8.35f, 3.35f),
                    1.06f,
                    ColConcreteWeathered,
                    ColConcreteSunlit,
                    bridgeRot);
                // Upper crosshead cap beam & drip-edge coping collar beneath bearing pedestals
                b.AddBox(k0Pos - Vector3.up * 0.34f, new Vector3(8.55f, 0.24f, 3.52f), ColConcreteIvory, bridgeRot);
                b.AddBox(k0Pos + Vector3.up * 0.38f, new Vector3(5.65f, 0.72f, 3.85f), ColConcreteSunlit, bridgeRot);

                // Twin multi-shim laminated elastomeric pot bearing pads (gối cầu cao su cốt bản thép) + concrete pedestals
                foreach (float bxSide in new[] { -1.62f, 1.62f })
                {
                    foreach (float bzOff in new[] { -0.82f, 0.82f })
                    {
                        Vector3 brBase = k0Pos + rightDir * bxSide + fwdDir * bzOff - Vector3.up * 0.22f;
                        b.AddBox(brBase + Vector3.up * 0.04f, new Vector3(1.12f, 0.08f, 1.02f), ColConcreteIvory, bridgeRot);
                        b.AddBox(brBase + Vector3.up * 0.11f, new Vector3(0.92f, 0.06f, 0.86f), ColRubberSeal, bridgeRot);
                        b.AddBox(brBase + Vector3.up * 0.15f, new Vector3(0.94f, 0.025f, 0.88f), ColAluminumBright, bridgeRot);
                        b.AddBox(brBase + Vector3.up * 0.19f, new Vector3(0.92f, 0.06f, 0.86f), ColRubberSeal, bridgeRot);
                        b.AddBox(brBase + Vector3.up * 0.24f, new Vector3(0.98f, 0.05f, 0.92f), ColSteelDark, bridgeRot);
                    }
                }

                // Transverse seismic shear arrestor blocks & galvanized steel inspection catwalk with yellow handrail
                b.AddBox(k0Pos - rightDir * 2.68f - Vector3.up * 0.10f, new Vector3(0.58f, 0.52f, 1.95f), ColConcreteIvory, bridgeRot);
                b.AddBox(k0Pos + rightDir * 2.68f - Vector3.up * 0.10f, new Vector3(0.58f, 0.52f, 1.95f), ColConcreteIvory, bridgeRot);

                Vector3 catCenter = k0Pos - Vector3.up * 0.78f;
                b.AddBox(catCenter, new Vector3(9.1f, 0.12f, 3.65f), ColSteelGalv, bridgeRot);
                foreach (float sz in new[] { -1.78f, 1.78f })
                {
                    b.AddBox(catCenter + fwdDir * sz + Vector3.up * 0.92f, new Vector3(9.1f, 0.07f, 0.07f), ColGantryYellow, bridgeRot);
                    b.AddBox(catCenter + fwdDir * sz + Vector3.up * 0.48f, new Vector3(9.1f, 0.05f, 0.05f), ColGantryYellow, bridgeRot);
                }
                foreach (float sx in new[] { -4.50f, 4.50f })
                {
                    b.AddBox(catCenter + rightDir * sx + Vector3.up * 0.92f, new Vector3(0.07f, 0.07f, 3.65f), ColGantryYellow, bridgeRot);
                    b.AddBox(catCenter + rightDir * sx + Vector3.up * 0.46f, new Vector3(0.07f, 0.95f, 0.07f), ColGantryYellow, bridgeRot);
                }
            }

            // 3. 18 Pairs of Cantilevered Sidewalk Corbels + 12 Pairs of Scupper Grates & Drain Spouts
            const int corbelPairs = 18;
            for (int cb = 0; cb < corbelPairs; cb++)
            {
                float t = Mathf.Lerp(0.03f, 0.97f, cb / (float)(corbelPairs - 1));
                Vector3 baseXZ = Vector3.Lerp(spanA, spanB, t);
                float yDeck = EvalDeckY(t);
                float gDepth = EvalGirderDepth(t);

                foreach (float side in new[] { -1f, 1f })
                {
                    // Tapered concrete cantilever sidewalk corbel bracket bracing web -> outer sidewalk edge!
                    Vector3 corbelRoot = new Vector3(baseXZ.x, yDeck - Mathf.Min(1.22f, 0.42f + gDepth * 0.36f), baseXZ.z)
                        + rightDir * (side * (topWebHalfW - 0.18f));
                    Vector3 corbelTip  = new Vector3(baseXZ.x, yDeck - 0.30f, baseXZ.z)
                        + rightDir * (side * (halfDeckW - 0.12f));
                    AppendStrutBox(b, corbelRoot, corbelTip, 0.24f, 0.26f, ColConcreteIvory);

                    Vector3 upperTie = new Vector3(baseXZ.x, yDeck - 0.46f, baseXZ.z)
                        + rightDir * (side * (topWebHalfW - 0.05f));
                    AppendStrutBox(b, upperTie, corbelTip, 0.22f, 0.20f, ColConcreteSunlit);
                }
            }

            const int scupperPairs = 12;
            for (int sc = 0; sc < scupperPairs; sc++)
            {
                float t = Mathf.Lerp(0.05f, 0.95f, sc / (float)(scupperPairs - 1));
                Vector3 baseXZ = Vector3.Lerp(spanA, spanB, t);
                float yDeck = EvalDeckY(t);

                foreach (float side in new[] { -1f, 1f })
                {
                    Vector3 gratePos = new Vector3(baseXZ.x, yDeck + 0.028f, baseXZ.z) + rightDir * (side * 4.02f);
                    b.AddBox(gratePos, new Vector3(0.34f, 0.04f, 0.52f), ColSteelDark, bridgeRot);

                    Vector3 spoutTop = new Vector3(baseXZ.x, yDeck - 0.24f, baseXZ.z) + rightDir * (side * (halfDeckW - 0.35f));
                    Vector3 spoutTip = spoutTop + rightDir * (side * 0.32f) - Vector3.up * 0.62f;
                    b.AddTubeAlongPolyline(new[] { spoutTop, spoutTip }, 0.068f, 0.062f, 5, ColSteelDark, ColSteelGalv);

                    if (sc % 2 == 1)
                    {
                        float gDepth = EvalGirderDepth(t);
                        Vector3 webRib = new Vector3(baseXZ.x, yDeck - 0.35f - gDepth * 0.42f, baseXZ.z) + rightDir * (side * (topWebHalfW - 0.22f));
                        b.AddBox(webRib, new Vector3(0.16f, gDepth * 0.70f, 0.20f), ColConcreteWeathered, bridgeRot);
                    }
                }
            }

            // 4. Crisp Highway White Edge Lines, Dashed Yellow Centerline, Expansion Joints & Barrier Delineators (ref_05.jpg!)
            const float approachDeckExt = 8.5f;
            const int markSegs = 28;
            for (int m = 0; m < markSegs; m++)
            {
                float u0 = Mathf.Lerp(-approachDeckExt / spanLen, 1f + approachDeckExt / spanLen, m / (float)markSegs);
                float u1 = Mathf.Lerp(-approachDeckExt / spanLen, 1f + approachDeckExt / spanLen, (m + 1) / (float)markSegs);
                float cU0 = Mathf.Clamp01(u0);
                float cU1 = Mathf.Clamp01(u1);

                Vector3 p0 = new Vector3(spanA.x + fwdDir.x * (u0 * spanLen), EvalDeckY(cU0), spanA.z + fwdDir.z * (u0 * spanLen));
                Vector3 p1 = new Vector3(spanA.x + fwdDir.x * (u1 * spanLen), EvalDeckY(cU1), spanA.z + fwdDir.z * (u1 * spanLen));
                Vector3 seg = p1 - p0;
                float segL = seg.magnitude;
                if (segL < 0.1f) continue;

                Quaternion sRot = Quaternion.LookRotation(seg / segL, Vector3.up);
                Vector3 mid = (p0 + p1) * 0.5f;

                // Crisp 0.24m thermoplastic highway white edge lines & bold yellow centerline dashes (proud at +0.042m -> zero z-fight!)
                b.AddBox(mid - rightDir * 3.88f + Vector3.up * 0.042f, new Vector3(0.24f, 0.036f, segL + 0.04f), ColHighwayWhite, sRot);
                b.AddBox(mid + rightDir * 3.88f + Vector3.up * 0.042f, new Vector3(0.24f, 0.036f, segL + 0.04f), ColHighwayWhite, sRot);
                if (m % 2 == 0)
                {
                    b.AddBox(mid + Vector3.up * 0.046f, new Vector3(0.24f, 0.038f, segL * 0.62f), ColHighwayYellow, sRot);
                }

                // Retroreflective amber/red crash-barrier delineator reflectors along New Jersey parapet (ref_05.jpg)
                if (m % 2 == 1)
                {
                    b.AddBox(mid - rightDir * 4.24f + Vector3.up * 0.66f, new Vector3(0.05f, 0.11f, 0.16f), ColHighwayYellow, sRot);
                    b.AddBox(mid + rightDir * 4.24f + Vector3.up * 0.66f, new Vector3(0.05f, 0.11f, 0.16f), ColPhaseRed, sRot);
                }
            }

            // Galvanized steel finger-plate roadway expansion joints (khe co giãn răng lược) at spanA & spanB abutments
            foreach (Vector3 expPt in new[] { spanA, spanB })
            {
                b.AddBox(expPt + Vector3.up * 0.038f, new Vector3(8.52f, 0.042f, 0.44f), ColSteelGalv, bridgeRot);
                b.AddBox(expPt + Vector3.up * 0.044f, new Vector3(8.48f, 0.038f, 0.08f), ColSteelDark, bridgeRot);
            }

            // 5. Paired Festive Crimson Vietnamese Flags Fluttering on Angled V-Brackets Along All 5 Pairs of Bridge Lamp Posts (ref_01.jpg!)
            for (int l = 0; l <= 4; l++)
            {
                float lt = l / 4.0f;
                Vector3 lp = new Vector3(Mathf.Lerp(spanA.x, spanB.x, lt), EvalDeckY(lt), Mathf.Lerp(spanA.z, spanB.z, lt));
                foreach (float side in new[] { -1f, 1f })
                {
                    Vector3 poleBase = lp + rightDir * (side * 5.45f) + Vector3.up * 0.22f;
                    AppendBridgeLampPairedVietnameseFlags(
                        b,
                        poleBase,
                        fwdDir,
                        rightDir * side,
                        phaseSeed: l * 1.37f + (side > 0f ? 0.55f : 0f));
                }
            }

            return b.ToMesh("GamBridgeApproachAndAccents_Mesh");
        }

        private static void AppendBridgeBankApproachRampAndStairs(
            GhibliMeshBuilder b,
            Vector3 abutmentDeckPt,
            Vector3 bankOutDir,
            SplineKnot3D[] qlKnots,
            int deckEndKnotIdx,
            int knotStepDir,
            float riverY,
            WorldHeightSampler sampler,
            bool isWestBank)
        {
            const float bridgeApproachDeckExtM = 8.5f; // Existing bridge carriageway already covers 0..8.5m at deck Y
            const float rampTotalLenM = 24.0f;
            const int slices = 18;

            Vector2 abXZ = new Vector2(abutmentDeckPt.x, abutmentDeckPt.z);
            Vector2 outDir2 = new Vector2(bankOutDir.x, bankOutDir.z).normalized;
            Vector3 abRight = new Vector3(outDir2.y, 0f, -outDir2.x);
            Quaternion abRot = Quaternion.LookRotation(bankOutDir, Vector3.up);

            // 1A. Forward-sloping armored riprap & dressed-stone cutbank revetment cone beneath the side span!
            // Eliminates 100% of the vertical cutbank drop between abutment (t=0) and river waterline (riverY = 42m).
            Vector3 coneTopCenter = abutmentDeckPt - bankOutDir * 1.2f - Vector3.up * 2.15f;
            float coneHeight = Mathf.Max(8.5f, (abutmentDeckPt.y - 1.85f) - (riverY - 2.6f));
            b.AddFrustumBox(
                new Vector3(coneTopCenter.x, riverY - 2.6f, coneTopCenter.z) - bankOutDir * 3.4f,
                new Vector2(21.5f, 15.8f),
                new Vector2(13.8f, 8.8f),
                coneHeight,
                ColRiprapDark,
                ColRiprapLight,
                abRot,
                topOffsetXZ: new Vector2(0f, 3.4f));

            // Waterline mossy stone apron collar around the cutbank toe
            b.AddFrustumBox(
                new Vector3(abutmentDeckPt.x, riverY - 1.2f, abutmentDeckPt.z) - bankOutDir * 5.2f,
                new Vector2(22.4f, 14.5f),
                new Vector2(19.6f, 11.8f),
                2.05f,
                ColRiprapDark,
                ColMossStone,
                abRot);

            // 1B. 24m C1 Lofted Stone-Masonry Sub-Embankment & Weathered-Asphalt Carriageway Transition
            Vector3[][] embankmentStations = new Vector3[slices + 1][];
            Color32[] embankmentCols = new Color32[slices + 1];

            const int asphStartSlice = 5; // Starts seamlessly inside the 8.5m bridge approach deck extension (dist ~ 6.2m -> 24.0m)
            int asphCount = slices - asphStartSlice + 1;
            Vector3[][] asphaltStations = new Vector3[asphCount][];
            Color32[] asphaltCols = new Color32[asphCount];

            Vector3[] centers = new Vector3[slices + 1];
            Vector3[] rights = new Vector3[slices + 1];
            float[] halfWidths = new float[slices + 1];

            for (int s = 0; s <= slices; s++)
            {
                float u = s / (float)slices;
                float distM = Mathf.Lerp(0.0f, rampTotalLenM, u);

                Vector2 posXZ = abXZ + outDir2 * distM;
                Vector2 tanXZ = outDir2;

                if (qlKnots != null && deckEndKnotIdx >= 0 && distM > 2.0f)
                {
                    SamplePolylineFromIndex(qlKnots, deckEndKnotIdx, knotStepDir, distM, out Vector2 splineXZ, out Vector2 splineTan);
                    // Hold exact straight bridge centerline through the 8.5m deck collar, then C1-blend onto QL279 curve!
                    float curveBlend = SmoothStep01(0.28f, 0.78f, u);
                    posXZ = Vector2.Lerp(posXZ, splineXZ, curveBlend);
                    Vector2 mixTan = Vector2.Lerp(outDir2, splineTan, curveBlend);
                    if (mixTan.sqrMagnitude > 1e-5f) tanXZ = mixTan.normalized;
                }

                Vector3 rDir = new Vector3(tanXZ.y, 0f, -tanXZ.x);
                float hC = sampler != null ? sampler.SampleTerrainHeight(posXZ.x, posXZ.y) : abutmentDeckPt.y;
                float hL = sampler != null ? sampler.SampleTerrainHeight(posXZ.x - rDir.x * 5.2f, posXZ.y - rDir.z * 5.2f) : hC;
                float hR = sampler != null ? sampler.SampleTerrainHeight(posXZ.x + rDir.x * 5.2f, posXZ.y + rDir.z * 5.2f) : hC;
                float maxEdgeH = Mathf.Max(hC, Mathf.Max(hL, hR));

                // Smooth C1 Hermite grade from exact abutmentDeckPt.y (at dist <= 8.5m) into terrain + 0.05m at 24m!
                float postCollarU = Mathf.Clamp01((distM - bridgeApproachDeckExtM) / (rampTotalLenM - bridgeApproachDeckExtM));
                float gradeH = postCollarU * postCollarU * (3f - 2f * postCollarU);
                float yRoad = Mathf.Lerp(abutmentDeckPt.y, hC + 0.05f, gradeH);
                if (distM > bridgeApproachDeckExtM)
                {
                    yRoad = Mathf.Max(yRoad, maxEdgeH + Mathf.Lerp(0.06f, 0.03f, postCollarU));
                }

                float halfCarrW = Mathf.Lerp(4.25f, 4.65f, gradeH);
                float halfEmbTop = Mathf.Lerp(5.85f, 5.55f, gradeH);
                float halfEmbBot = Mathf.Lerp(10.6f, 8.4f, u);
                float yEmbBot = Mathf.Min(riverY - 1.5f, Mathf.Min(hC, yRoad) - 5.8f);
                // Keep sub-embankment top strictly -0.10m below road surface inside 0..8.5m so it never z-fights bridge deck!
                float yEmbTop = distM <= bridgeApproachDeckExtM + 0.4f ? (abutmentDeckPt.y - 0.12f) : (yRoad - 0.05f);

                Vector3 c = new Vector3(posXZ.x, yRoad, posXZ.y);
                centers[s] = c;
                rights[s] = rDir;
                halfWidths[s] = halfCarrW;

                embankmentStations[s] = new[]
                {
                    new Vector3(c.x, yEmbTop, c.z) - rDir * halfEmbTop,
                    new Vector3(c.x, yEmbBot, c.z) - rDir * halfEmbBot,
                    new Vector3(c.x, yEmbBot, c.z) + rDir * halfEmbBot,
                    new Vector3(c.x, yEmbTop, c.z) + rDir * halfEmbTop
                };
                embankmentCols[s] = (s < 5) ? ColBuffLimestone : ((s % 2 == 0) ? ColRiprapLight : ColRiprapStone);

                if (s >= asphStartSlice)
                {
                    int ai = s - asphStartSlice;
                    float yAsphTop = s == asphStartSlice ? (yRoad - 0.01f) : (yRoad + 0.02f);
                    asphaltStations[ai] = new[]
                    {
                        new Vector3(c.x, yAsphTop,       c.z) - rDir * halfCarrW,
                        new Vector3(c.x, yAsphTop - 0.22f, c.z) - rDir * (halfCarrW + 0.18f),
                        new Vector3(c.x, yAsphTop - 0.22f, c.z) + rDir * (halfCarrW + 0.18f),
                        new Vector3(c.x, yAsphTop,       c.z) + rDir * halfCarrW
                    };
                    asphaltCols[ai] = ColAsphalt;
                }
            }

            b.AddLoftedCrossSections(embankmentStations, embankmentCols, capStart: true, capEnd: true);
            b.AddLoftedCrossSections(asphaltStations, asphaltCols, capStart: true, capEnd: true);

            // Approach lane markings, concrete shoulder curbs, W-beam guardrails & yellow/black portal hazard posts
            for (int s = asphStartSlice + 1; s < slices; s++)
            {
                Vector3 a = centers[s];
                Vector3 c = centers[s + 1];
                Vector3 seg = c - a;
                float segL = seg.magnitude;
                if (segL < 0.15f) continue;

                Quaternion sRot = Quaternion.LookRotation(seg / segL, Vector3.up);
                Vector3 mid = (a + c) * 0.5f;
                Vector3 rDir = (rights[s] + rights[s + 1]).normalized;
                float hw = (halfWidths[s] + halfWidths[s + 1]) * 0.5f;

                b.AddBox(mid - rDir * (hw - 0.37f) + Vector3.up * 0.044f, new Vector3(0.24f, 0.036f, segL + 0.04f), ColHighwayWhite, sRot);
                b.AddBox(mid + rDir * (hw - 0.37f) + Vector3.up * 0.044f, new Vector3(0.24f, 0.036f, segL + 0.04f), ColHighwayWhite, sRot);
                if (s % 2 == 0)
                {
                    b.AddBox(mid + Vector3.up * 0.048f, new Vector3(0.24f, 0.038f, segL * 0.60f), ColHighwayYellow, sRot);
                }

                float railFade = 1.0f - SmoothStep01(0.72f, 1.0f, s / (float)slices);
                if (railFade > 0.1f)
                {
                    foreach (float side in new[] { -1f, 1f })
                    {
                        b.AddBox(mid + rDir * (side * (hw + 0.52f)) + Vector3.up * 0.10f, new Vector3(0.76f, 0.22f, segL + 0.06f), ColConcreteSunlit, sRot);
                        b.AddBox(mid + rDir * (side * (hw + 0.84f)) + Vector3.up * 0.58f, new Vector3(0.10f, 0.22f, segL + 0.06f), ColSteelGalv, sRot);
                        b.AddBox(a + rDir * (side * (hw + 0.88f)) + Vector3.up * 0.42f, new Vector3(0.12f, 0.84f, 0.12f), ColSteelDark, sRot);
                    }
                }
            }

            // 1B-ii. Splayed 24° Battered Stone-Masonry Abutment Wingwalls (tường cánh mố cầu xây đá hộc + gờ mũ bê tông)
            foreach (float side in new[] { -1f, 1f })
            {
                Quaternion wingRot = abRot * Quaternion.Euler(0f, side * 24f, 0f);
                Vector3 wingFwd = wingRot * Vector3.forward;
                Vector3 wingOut = wingRot * (Vector3.right * side);
                Vector3 wingRoot = abutmentDeckPt + bankOutDir * 1.35f + abRight * (side * 5.95f);

                const int wingSteps = 6;
                const float wingLenM = 11.4f;
                Vector3[][] wingRings = new Vector3[wingSteps + 1][];
                Color32[] wingCols = new Color32[wingSteps + 1];

                for (int ws = 0; ws <= wingSteps; ws++)
                {
                    float wu = ws / (float)wingSteps;
                    Vector3 wc = wingRoot + wingFwd * (wu * wingLenM);
                    float yTop = Mathf.Lerp(abutmentDeckPt.y + 0.42f, Mathf.Max(riverY + 2.2f, abutmentDeckPt.y - 4.6f), wu);
                    float yBot = riverY - 2.4f;

                    wingRings[ws] = new[]
                    {
                        new Vector3(wc.x, yTop, wc.z) - wingOut * 0.45f,
                        new Vector3(wc.x, yBot, wc.z) - wingOut * 0.55f,
                        new Vector3(wc.x, yBot, wc.z) + wingOut * 1.55f,
                        new Vector3(wc.x, yTop, wc.z) + wingOut * 0.48f
                    };
                    wingCols[ws] = (ws % 2 == 0) ? ColBuffLimestone : ColRiprapLight;
                }
                b.AddLoftedCrossSections(wingRings, wingCols, capStart: true, capEnd: true);

                // Sloped cream-concrete wingwall coping cap, ashlar corner quoins & cast-iron weep-hole drainage pipes
                Vector3 copeA = wingRoot + Vector3.up * 0.46f;
                Vector3 copeB = wingRoot + wingFwd * wingLenM + Vector3.up * (Mathf.Max(riverY + 2.24f, abutmentDeckPt.y - 4.56f) - abutmentDeckPt.y);
                AppendStrutBox(b, copeA, copeB, 1.12f, 0.22f, ColConcreteIvory);

                for (int q = 0; q < 5; q++)
                {
                    float qy = abutmentDeckPt.y - 0.35f - q * 1.15f;
                    if (qy < riverY + 0.5f) break;
                    Vector3 quoinPos = new Vector3(wingRoot.x, qy, wingRoot.z) + wingOut * 0.58f + wingFwd * 0.45f;
                    b.AddBox(quoinPos, new Vector3((q % 2 == 0) ? 0.95f : 0.65f, 0.48f, 0.92f), ColConcreteSunlit, wingRot);
                }

                for (int wp = 1; wp <= 3; wp++)
                {
                    Vector3 weepPos = wingRoot + wingFwd * (wp * 2.65f) + wingOut * 0.85f;
                    weepPos.y = Mathf.Max(riverY + 1.35f, abutmentDeckPt.y - 3.2f - wp * 0.45f);
                    b.AddCylinderY(weepPos, 0.38f, 0.055f, 0.055f, 6, ColSteelDark,
                        Quaternion.LookRotation(wingOut, Vector3.up) * Quaternion.Euler(90f, 0f, 0f));
                }
            }

            // Bridge portal black-and-yellow striped hazard marker bollards at end of 8.5m bridge barrier
            Vector3 portalMid = centers[asphStartSlice + 1];
            foreach (float side in new[] { -1f, 1f })
            {
                Vector3 hzPos = portalMid + rights[asphStartSlice + 1] * (side * 5.45f);
                b.AddBox(hzPos + Vector3.up * 0.58f, new Vector3(0.26f, 1.16f, 0.26f), ColGantryYellow, abRot);
                b.AddBox(hzPos + Vector3.up * 0.78f, new Vector3(0.28f, 0.22f, 0.28f), ColSteelDark, abRot);
                b.AddBox(hzPos + Vector3.up * 0.36f, new Vector3(0.28f, 0.22f, 0.28f), ColSteelDark, abRot);
            }

            // 1C. 14-Step Concrete Riverside Inspection Staircase Descending Embankment Slope to Waterline Landing!
            const int stairCount = 14;
            float stairSide = isWestBank ? -1f : 1f; // Downstream/scenic side clearly visible in riverside_bridge_cafe!
            Vector3 stairTop = centers[4] + rights[4] * (stairSide * 6.05f) - Vector3.up * 0.10f;
            Vector3 stairBot = abutmentDeckPt - bankOutDir * 2.8f + abRight * (stairSide * 8.45f);
            stairBot.y = riverY + 0.88f;

            Vector3 stairSpan = stairBot - stairTop;
            Vector3 stairHoriz = new Vector3(stairSpan.x, 0f, stairSpan.z);
            Quaternion stairRot = stairHoriz.sqrMagnitude > 0.01f
                ? Quaternion.LookRotation(stairHoriz.normalized, Vector3.up)
                : abRot;
            Vector3 stairRight = stairRot * Vector3.right;

            for (int st = 0; st < stairCount; st++)
            {
                float t = (st + 0.5f) / stairCount;
                Vector3 treadPos = Vector3.Lerp(stairTop, stairBot, t);
                // Grounded stone riser block beneath each tread so zero air-gaps appear on slope
                b.AddBox(treadPos - Vector3.up * 0.55f, new Vector3(1.52f, 1.25f, 0.76f), ColBuffLimestone, stairRot);
                b.AddBox(treadPos + Vector3.up * 0.06f, new Vector3(1.46f, 0.14f, 0.68f), ColConcreteIvory, stairRot);
            }

            // Lower riverside concrete inspection landing pad + mooring ring bollard
            b.AddFrustumBox(stairBot - Vector3.up * 2.2f + (stairRot * Vector3.forward) * 0.85f,
                new Vector2(2.4f, 2.4f), new Vector2(1.95f, 1.95f), 2.28f, ColRiprapDark, ColConcreteSunlit, stairRot);

            // Stepped concrete side stringers + twin galvanized pipe handrails & stanchions
            foreach (float hrSide in new[] { -0.72f, 0.72f })
            {
                Vector3 rTop = stairTop + stairRight * hrSide + Vector3.up * 0.96f;
                Vector3 rBot = stairBot + stairRight * hrSide + Vector3.up * 0.96f;
                b.AddTubeAlongPolyline(new[] { rTop, rBot }, 0.042f, 0.042f, 5, ColSteelGalv, ColSteelGalv);
                b.AddTubeAlongPolyline(new[] { rTop - Vector3.up * 0.42f, rBot - Vector3.up * 0.42f }, 0.032f, 0.032f, 4, ColSteelGalv, ColSteelGalv);

                for (int post = 0; post <= 4; post++)
                {
                    Vector3 pBase = Vector3.Lerp(stairTop, stairBot, post / 4.0f) + stairRight * hrSide;
                    b.AddCylinderY(pBase, 0.98f, 0.042f, 0.038f, 5, ColSteelDark);
                }
            }

            // Flanking riverside boulders & Ghibli shrubs along the outer embankment toe
            if (sampler != null)
            {
                foreach (float side in new[] { -1f, 1f })
                {
                    for (int k = 0; k < 3; k++)
                    {
                        int sl = 6 + k * 4;
                        Vector3 bAnchor = centers[sl] + rights[sl] * (side * (8.4f + k * 0.6f));
                        float by = sampler.SampleTerrainHeight(bAnchor.x, bAnchor.z);
                        if (by < riverY + 0.4f) continue;
                        Vector3 bPos = new Vector3(bAnchor.x, by, bAnchor.z);
                        b.AddStratifiedKarstBoulderLobe(bPos + Vector3.up * 0.32f, bPos, new Vector3(1.42f, 0.95f, 1.22f), by - 1.8f, 5, 8, ColBuffLimestone, ColRiprapStone, ColRiprapDark, k * 2.7f + (side > 0 ? 1.1f : 3.9f));
                        b.AddOrganicFoliagePuff(bPos + new Vector3(0.45f * side, 0.88f, 0.35f), bPos, new Vector3(1.38f, 0.98f, 1.28f), 4, 7, (k % 2 == 0) ? ColShrubChartreuse : ColShrubEmerald, 0.2f, k * 1.9f);
                    }
                }
            }
        }

        // =====================================================================
        // 5. FAMILY 06 — TRUE 8-COLUMN OCTAGONAL OVERLOOK PAVILION
        // =====================================================================

        /// <summary>
        /// Builds the True 8-Column Octagonal Scenic Overlook Pavilion (Lầu Vọng Cảnh Bát Giác) centered at local (0,0,0)
        /// for se_dam_viewpoint, featuring true 8-fold symmetry, -4.5m battered octagonal stone skirt,
        /// 7-bay carved wooden safety railings, viewing benches, 6-step entry staircase, and 2-tier swept octagonal roof.
        /// </summary>
        public static Mesh BuildOctagonalOverlookPavilionMesh(float scale = 1.0f)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            AppendOctagonalOverlookPavilion(b, Vector3.zero, Quaternion.identity, scale);
            return b.ToMesh("OctagonalOverlookPavilion_Mesh");
        }

        public static void AppendOctagonalOverlookPavilion(
            GhibliMeshBuilder b,
            Vector3 worldPos,
            Quaternion worldRot,
            float scale = 1.0f)
        {
            float s = Mathf.Max(0.35f, scale);
            Vector3 P(float x, float y, float z) => worldPos + worldRot * new Vector3(x * s, y * s, z * s);
            Vector3 Dir(float x, float y, float z) => worldRot * new Vector3(x, y, z);

            const int N = 8;
            const float floorTopY = 0.44f;
            const float skirtBotY = -4.50f;
            const float rBot = 6.35f;
            const float rTop = 5.45f;
            const float rCol = 4.32f;

            // Vertex k at angle (k + 0.5) * 45 deg around +Y puts Face 0 flat across +Z (front entry bay!)
            Vector2 OctUnit(int k)
            {
                float ang = (Mathf.PI * 0.5f) - (k - 0.5f) * (Mathf.PI * 2f / N);
                return new Vector2(Mathf.Cos(ang), Mathf.Sin(ang));
            }

            // 1. -4.5m Battered 8-Sided Stone-Masonry Foundation Skirt + Moulded Granite Coping + Octagonal Tile Floor
            Vector3 copeCenter = P(0f, floorTopY + 0.02f, 0f);
            for (int k = 0; k < N; k++)
            {
                Vector2 u0 = OctUnit(k);
                Vector2 u1 = OctUnit((k + 1) % N);
                Vector2 uMid = (u0 + u1).normalized;
                Vector3 outN = Dir(uMid.x, 0.18f, uMid.y);

                Vector3 sb0 = P(u0.x * rBot, skirtBotY, u0.y * rBot);
                Vector3 sb1 = P(u1.x * rBot, skirtBotY, u1.y * rBot);
                Vector3 st0 = P(u0.x * rTop, floorTopY - 0.10f, u0.y * rTop);
                Vector3 st1 = P(u1.x * rTop, floorTopY - 0.10f, u1.y * rTop);

                b.AddRibbonQuad(sb0, sb1, st1, st0,
                    ColRiprapDark, ColRiprapDark, (k % 2 == 0) ? ColBuffLimestone : ColRiprapLight, (k % 2 == 0) ? ColBuffLimestone : ColRiprapLight,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, outN);

                // Moulded stone coping rim
                float rCope = rTop + 0.16f;
                Vector3 cb0 = P(u0.x * rCope, floorTopY - 0.10f, u0.y * rCope);
                Vector3 cb1 = P(u1.x * rCope, floorTopY - 0.10f, u1.y * rCope);
                Vector3 ct0 = P(u0.x * rCope, floorTopY, u0.y * rCope);
                Vector3 ct1 = P(u1.x * rCope, floorTopY, u1.y * rCope);
                b.AddQuad(cb0, cb1, ct1, ct0, ColConcreteIvory, outN);

                // Two-tone octagonal terracotta & celadon floor mosaic
                Vector3 fi0 = P(u0.x * (rCol * 0.72f), floorTopY + 0.01f, u0.y * (rCol * 0.72f));
                Vector3 fi1 = P(u1.x * (rCol * 0.72f), floorTopY + 0.01f, u1.y * (rCol * 0.72f));
                b.AddTri(copeCenter, fi1, fi0, (k % 2 == 0) ? ColCeladonTile : ColConcreteIvory, Dir(0f, 1f, 0f));
                b.AddQuad(fi0, fi1, ct1, ct0, ColBuffLimestone, Dir(0f, 1f, 0f));
            }

            // 2. True 8-Column Octagonal Symmetry, Chân Tảng Stone Pads, Ring-Beams, Railings & Viewing Benches
            Vector2[] colProf = ScaleProfile(PavilionColumnProfile, s);
            Vector2[] padProf = ScaleProfile(PavilionStonePadProfile, s);
            const float ringBeamY = floorTopY + 3.12f;

            for (int k = 0; k < N; k++)
            {
                Vector2 u0 = OctUnit(k);
                Vector2 u1 = OctUnit((k + 1) % N);
                Vector3 c0 = P(u0.x * rCol, floorTopY, u0.y * rCol);
                Vector3 c1 = P(u1.x * rCol, floorTopY, u1.y * rCol);

                // Lathe-turned ironwood column & stepped lotus stone pad at every octagonal vertex
                b.AddLatheY(c0, padProf, 8, ColRiprapStone, ColBuffLimestone, worldRot);
                b.AddLatheY(c0, colProf, 8, ColDarkTimber, ColWarmTimber, worldRot);

                // Octagonal mortised upper ring-beam (xà vòng) + carved decorative fret frieze
                Vector3 b0 = P(u0.x * rCol, ringBeamY, u0.y * rCol);
                Vector3 b1 = P(u1.x * rCol, ringBeamY, u1.y * rCol);
                AppendStrutBox(b, b0, b1, 0.22f * s, 0.26f * s, ColDarkTimber);
                AppendStrutBox(b, b0 - Dir(0f, 0.24f * s, 0f), b1 - Dir(0f, 0.24f * s, 0f), 0.10f * s, 0.14f * s, ColCarvedWoodLight);

                // Outward carved eave bracket (kẻ bẩy) at each column
                Vector3 eaveTip = P(u0.x * (rCol + 1.15f), ringBeamY - 0.08f, u0.y * (rCol + 1.15f));
                AppendStrutBox(b, P(u0.x * rCol, ringBeamY - 0.68f, u0.y * rCol), eaveTip, 0.11f * s, 0.14f * s, ColWarmTimber);

                // Bay 0 (+Z front face) is the open entry staircase portal; Bays 1..7 get wooden safety railings & benches!
                Vector3 baySpan = c1 - c0;
                float bayLen = baySpan.magnitude;
                Quaternion bayRot = bayLen > 0.01f ? Quaternion.LookRotation((baySpan / bayLen), Dir(0f, 1f, 0f)) : worldRot;
                Vector2 uMid = (u0 + u1).normalized;

                if (k != 0)
                {
                    // Waist-high wooden safety balustrade (top rail, lower rail, 7 balusters & Tày diamond medallion)
                    Vector3 topR0 = c0 + Dir(0f, 0.94f * s, 0f);
                    Vector3 topR1 = c1 + Dir(0f, 0.94f * s, 0f);
                    Vector3 botR0 = c0 + Dir(0f, 0.18f * s, 0f);
                    Vector3 botR1 = c1 + Dir(0f, 0.18f * s, 0f);
                    AppendStrutBox(b, topR0, topR1, 0.13f * s, 0.09f * s, ColWarmTimber);
                    AppendStrutBox(b, botR0, botR1, 0.10f * s, 0.08f * s, ColDarkTimber);

                    for (int bl = 1; bl <= 7; bl++)
                    {
                        Vector3 blBase = Vector3.Lerp(c0, c1, bl / 8.0f) + Dir(0f, 0.18f * s, 0f);
                        b.AddBox(blBase + Dir(0f, 0.38f * s, 0f), new Vector3(0.055f * s, 0.74f * s, 0.055f * s), (bl % 2 == 0) ? ColCarvedWoodLight : ColWarmTimber, bayRot);
                    }

                    Vector3 medPos = (c0 + c1) * 0.5f + Dir(0f, 0.56f * s, 0f);
                    b.AddBox(medPos, new Vector3(0.08f * s, 0.30f * s, 0.30f * s), ColDarkTimber, bayRot * Quaternion.Euler(45f, 0f, 0f));

                    // Built-in inward wooden viewing bench (seat plank, 3 bench legs & angled backrest rail)
                    Vector3 benchIn = Dir(-uMid.x * 0.34f * s, 0f, -uMid.y * 0.34f * s);
                    Vector3 seatA = Vector3.Lerp(c0, c1, 0.10f) + benchIn + Dir(0f, 0.46f * s, 0f);
                    Vector3 seatB = Vector3.Lerp(c0, c1, 0.90f) + benchIn + Dir(0f, 0.46f * s, 0f);
                    AppendStrutBox(b, seatA, seatB, 0.42f * s, 0.075f * s, ColCarvedWoodLight);
                    for (int lg = 0; lg < 3; lg++)
                    {
                        Vector3 legPos = Vector3.Lerp(seatA, seatB, lg / 2.0f) - Dir(0f, 0.23f * s, 0f);
                        b.AddBox(legPos, new Vector3(0.34f * s, 0.46f * s, 0.09f * s), ColDarkTimber, bayRot);
                    }
                }
            }

            // Central octagonal stone tea table & 4 celadon teacups + hanging warm nocturnal silk lantern
            b.AddCylinderY(P(0f, floorTopY, 0f), 0.66f * s, 0.34f * s, 0.28f * s, 8, ColBuffLimestone, worldRot);
            b.AddCylinderY(P(0f, floorTopY + 0.66f, 0f), 0.10f * s, 0.92f * s, 0.95f * s, 8, ColConcreteIvory, worldRot);
            for (int tc = 0; tc < 4; tc++)
            {
                float ta = tc * Mathf.PI * 0.5f + 0.4f;
                b.AddCylinderY(P(Mathf.Cos(ta) * 0.42f, floorTopY + 0.76f, Mathf.Sin(ta) * 0.42f), 0.08f * s, 0.055f * s, 0.045f * s, 6, ColCeladonTile, worldRot);
            }

            b.AddCylinderY(P(0f, ringBeamY + 0.65f, 0f), 0.72f * s, 0.02f * s, 0.02f * s, 4, ColDarkTimber, worldRot);
            b.AddCylinderY(P(0f, ringBeamY + 0.12f, 0f), 0.56f * s, 0.32f * s, 0.32f * s, 8, ColLanternBulb, worldRot);
            b.AddCylinderY(P(0f, ringBeamY + 0.66f, 0f), 0.08f * s, 0.40f * s, 0.28f * s, 8, ColDarkTimber, worldRot);
            b.AddCylinderY(P(0f, ringBeamY + 0.06f, 0f), 0.07f * s, 0.36f * s, 0.24f * s, 8, ColDarkTimber, worldRot);

            // 3. 6-Step Grounded Dressed-Stone Entry Staircase & Cheek-Walls on Bay 0 (+Z)
            const int entrySteps = 6;
            for (int st = 0; st < entrySteps; st++)
            {
                float t = st / (float)(entrySteps - 1);
                float sy = Mathf.Lerp(floorTopY - 0.08f, -0.46f, t);
                float sz = Mathf.Lerp(rTop * 0.92f + 0.28f, rTop * 0.92f + 2.35f, t);
                // Deep -3.2m grounded stone foundation block beneath steps so sloped hilltop never gaps!
                b.AddBox(P(0f, (sy + skirtBotY * 0.65f) * 0.5f, sz), new Vector3(2.55f * s, (sy - skirtBotY * 0.65f) * s, 0.46f * s), ColRiprapStone, worldRot);
                b.AddBox(P(0f, sy + 0.05f, sz), new Vector3(2.48f * s, 0.12f * s, 0.44f * s), ColConcreteIvory, worldRot);
            }
            foreach (float sideX in new[] { -1.38f, 1.38f })
            {
                b.AddFrustumBox(P(sideX, skirtBotY * 0.65f, rTop * 0.92f + 1.32f),
                    new Vector2(0.42f * s, 2.55f * s), new Vector2(0.32f * s, 2.35f * s),
                    (floorTopY + 0.48f - skirtBotY * 0.65f) * s, ColRiprapDark, ColBuffLimestone, worldRot);
                AppendStrutBox(b, P(sideX, floorTopY + 0.68f, rTop * 0.88f), P(sideX, 0.22f, rTop * 0.92f + 2.42f), 0.26f * s, 0.16f * s, ColConcreteIvory);
            }

            // 4. 2-Tier Swept 8-Sided Octagonal Terracotta Pavilion Roof (Mái Bát Giác Hai Tầng Cổ Diêm)
            const float lowerEaveY = ringBeamY + 0.16f;
            const float lowerTopY  = lowerEaveY + 1.12f;
            const float rLowerEave = 5.95f;
            const float rNeck      = 3.05f;
            const float upperEaveY = lowerTopY + 0.46f;
            const float apexY      = upperEaveY + 1.78f;
            const float rUpperEave = 3.92f;

            Vector3 apexPt = P(0f, apexY, 0f);
            Vector3 soffitCenter = P(0f, lowerEaveY - 0.04f, 0f);
            Color32 roofEaveShade = GhibliMeshBuilder.ScaleRgb(ColTerracotta, 0.86f);

            for (int k = 0; k < N; k++)
            {
                Vector2 u0 = OctUnit(k);
                Vector2 u1 = OctUnit((k + 1) % N);
                Vector2 uMid = (u0 + u1).normalized;

                // Lower octagonal roof slope, fascia band, soffit & exposed projecting rafters (rui mè)
                Vector3 le0 = P(u0.x * rLowerEave, lowerEaveY, u0.y * rLowerEave);
                Vector3 le1 = P(u1.x * rLowerEave, lowerEaveY, u1.y * rLowerEave);
                Vector3 lt0 = P(u0.x * rNeck, lowerTopY, u0.y * rNeck);
                Vector3 lt1 = P(u1.x * rNeck, lowerTopY, u1.y * rNeck);

                b.AddRibbonQuad(le0, le1, lt1, lt0, roofEaveShade, roofEaveShade, ColTerracotta, ColTerracotta,
                    Vector2.zero, Vector2.right, Vector2.one, Vector2.up, Dir(uMid.x * 0.55f, 1f, uMid.y * 0.55f));
                b.AddQuad(le0 - Dir(0f, 0.16f * s, 0f), le1 - Dir(0f, 0.16f * s, 0f), le1, le0, ColDarkTimber, Dir(uMid.x, 0f, uMid.y));
                b.AddTri(soffitCenter, le0 - Dir(0f, 0.16f * s, 0f), le1 - Dir(0f, 0.16f * s, 0f), ColWarmTimber, Dir(0f, -1f, 0f));
                b.AddTubeAlongPolyline(new[] { le0 + Dir(0f, 0.05f * s, 0f), lt0 + Dir(0f, 0.06f * s, 0f) }, 0.085f * s, 0.07f * s, 4, ColTerracottaDark, ColTerracottaDark);

                for (int rf = 1; rf <= 3; rf++)
                {
                    Vector3 rfOuter = Vector3.Lerp(le0, le1, rf / 4.0f) - Dir(0f, 0.12f * s, 0f);
                    Vector3 rfInner = Vector3.Lerp(P(u0.x * rCol, ringBeamY, u0.y * rCol), P(u1.x * rCol, ringBeamY, u1.y * rCol), rf / 4.0f);
                    AppendStrutBox(b, rfInner, rfOuter, 0.065f * s, 0.075f * s, ColCarvedWoodLight);
                }

                // Recessed octagonal clerestory neck (cổ diêm) with warm carved wood lattice band
                Vector3 nk0 = P(u0.x * rNeck, upperEaveY, u0.y * rNeck);
                Vector3 nk1 = P(u1.x * rNeck, upperEaveY, u1.y * rNeck);
                b.AddQuad(lt0, lt1, nk1, nk0, ColCarvedWoodLight, Dir(uMid.x, 0f, uMid.y));

                // Upper octagonal crown roof slope, upturned hip-ridge rib & eave trim
                Vector3 ue0 = P(u0.x * rUpperEave, upperEaveY - 0.08f, u0.y * rUpperEave);
                Vector3 ue1 = P(u1.x * rUpperEave, upperEaveY - 0.08f, u1.y * rUpperEave);
                b.AddShadedTri(ue0, ue1, apexPt, roofEaveShade, roofEaveShade, ColTerracotta,
                    Vector2.zero, Vector2.right, Vector2.up, Dir(uMid.x * 0.6f, 1f, uMid.y * 0.6f));
                b.AddQuad(ue0 - Dir(0f, 0.14f * s, 0f), ue1 - Dir(0f, 0.14f * s, 0f), ue1, ue0, ColDarkTimber, Dir(uMid.x, 0f, uMid.y));
                b.AddQuad(nk0, nk1, ue1 - Dir(0f, 0.14f * s, 0f), ue0 - Dir(0f, 0.14f * s, 0f), ColDarkTimber, Dir(0f, -1f, 0f));
                b.AddTubeAlongPolyline(new[] { ue0 + Dir(0f, 0.05f * s, 0f), apexPt + Dir(0f, 0.06f * s, 0f) }, 0.075f * s, 0.055f * s, 4, ColTerracottaDark, ColTerracottaDark);
            }

            // Lathe-turned ceramic lotus-gourd finial crowning the octagonal apex
            b.AddLatheY(apexPt - Dir(0f, 0.05f * s, 0f), ScaleProfile(PavilionLotusFinialProfile, s), 10, ColTerracottaDark, ColAmberDash, worldRot);
        }

        // =====================================================================
        // SHARED GEOMETRY & SPLINE HELPERS
        // =====================================================================

        private static void AppendStrutBox(
            GhibliMeshBuilder b,
            Vector3 start,
            Vector3 end,
            float widthX,
            float heightY,
            Color32 color)
        {
            Vector3 delta = end - start;
            float len = delta.magnitude;
            if (len < 1e-4f) return;
            Vector3 dir = delta / len;
            Vector3 upRef = Mathf.Abs(dir.y) < 0.94f ? Vector3.up : Vector3.forward;
            Quaternion rot = Quaternion.LookRotation(dir, upRef);
            b.AddBox((start + end) * 0.5f, new Vector3(widthX, heightY, len + Mathf.Min(widthX, heightY) * 0.25f), color, rot);
        }

        private static Vector2[] ScaleProfile(Vector2[] src, float scale)
        {
            if (Mathf.Abs(scale - 1.0f) < 1e-4f) return src;
            Vector2[] dst = new Vector2[src.Length];
            for (int i = 0; i < src.Length; i++)
            {
                dst[i] = src[i] * scale;
            }
            return dst;
        }

        private static float SmoothStep01(float edge0, float edge1, float x)
        {
            float t = Mathf.Clamp01((x - edge0) / Mathf.Max(1e-5f, edge1 - edge0));
            return t * t * (3.0f - 2.0f * t);
        }

        private static RoadSplineManifest FindRoadById(RoadSplineManifest[] roads, string id)
        {
            if (roads == null || string.IsNullOrEmpty(id)) return null;
            for (int i = 0; i < roads.Length; i++)
            {
                if (roads[i] != null && roads[i].id == id)
                {
                    return roads[i];
                }
            }
            return null;
        }

        private static void SamplePolylineFromIndex(
            SplineKnot3D[] knots,
            int startIdx,
            int stepDir,
            float distanceM,
            out Vector2 outPosXZ,
            out Vector2 outTanXZ)
        {
            int cur = Mathf.Clamp(startIdx, 0, knots.Length - 1);
            Vector2 curP = new Vector2(knots[cur].x, knots[cur].z);
            float rem = Mathf.Max(0f, distanceM);

            int nextInit = Mathf.Clamp(cur + stepDir, 0, knots.Length - 1);
            Vector2 lastTan = new Vector2(knots[nextInit].x - curP.x, knots[nextInit].z - curP.y);
            if (lastTan.sqrMagnitude > 1e-5f) lastTan.Normalize();
            else lastTan = Vector2.up;

            while (rem > 1e-4f)
            {
                int nxt = cur + stepDir;
                if (nxt < 0 || nxt >= knots.Length)
                {
                    curP += lastTan * rem;
                    break;
                }
                Vector2 nxtP = new Vector2(knots[nxt].x, knots[nxt].z);
                Vector2 seg = nxtP - curP;
                float segLen = seg.magnitude;
                if (segLen > 1e-4f)
                {
                    lastTan = seg / segLen;
                    if (rem <= segLen)
                    {
                        curP += lastTan * rem;
                        break;
                    }
                    rem -= segLen;
                }
                curP = nxtP;
                cur = nxt;
            }

            outPosXZ = curP;
            outTanXZ = lastTan;
        }

        private static void AppendBridgeLampPairedVietnameseFlags(
            GhibliMeshBuilder b,
            Vector3 poleBasePos,
            Vector3 bridgeFwdDir,
            Vector3 outwardRiverDir,
            float phaseSeed)
        {
            Vector3 bracketPos = poleBasePos + Vector3.up * 3.35f;

            // Galvanized steel mounting collar clamp & V-socket gusset around lamp pole
            b.AddCylinderY(bracketPos - Vector3.up * 0.14f, 0.28f, 0.145f, 0.140f, 8, ColSteelDark);
            b.AddCylinderY(bracketPos - Vector3.up * 0.05f, 0.10f, 0.165f, 0.165f, 8, ColAluminumFrame);

            const float staffLen = 2.05f;
            const float flagHoistH = 0.90f;
            const float flagFlyW = 1.34f;
            const int waveSegs = 5;

            // Twin angled flagstaffs splaying symmetrically (+fwd & -fwd along bridge span + slight riverward rake)
            foreach (float branchSign in new[] { -1f, 1f })
            {
                Vector3 staffAxis = (Vector3.up * 0.84f + bridgeFwdDir * (branchSign * 0.50f) + outwardRiverDir * 0.21f).normalized;
                Vector3 staffTip = bracketPos + staffAxis * staffLen;

                // Brushed aluminum/white flagstaff + golden spearhead ball finial
                b.AddTubeAlongPolyline(new[] { bracketPos, staffTip }, 0.028f, 0.022f, 6, ColAluminumFrame, ColAluminumBright);
                b.AddGouacheSphere(staffTip + staffAxis * 0.045f, new Vector3(0.055f, 0.068f, 0.055f), 5, 8, ColCopperBusbar, ColVnStarGold);

                // Flag fly direction streams gracefully outward & along the span so flags read boldly from BOTH river & highway views!
                Vector3 rawFly = (bridgeFwdDir * (branchSign * 0.88f) + outwardRiverDir * 0.44f - Vector3.up * 0.16f);
                rawFly -= staffAxis * Vector3.Dot(rawFly, staffAxis);
                Vector3 flyDir = rawFly.sqrMagnitude > 1e-4f ? rawFly.normalized : bridgeFwdDir * branchSign;
                Vector3 waveBinorm = Vector3.Cross(staffAxis, flyDir).normalized;

                Vector3 hoistTop = staffTip - staffAxis * 0.08f;
                Vector3 hoistBot = hoistTop - staffAxis * flagHoistH;

                Vector3 EvalFlagPt(float uFly, float vUp)
                {
                    Vector3 basePt = Vector3.Lerp(hoistBot, hoistTop, vUp) + flyDir * (uFly * flagFlyW);
                    float flutter = Mathf.Sin(uFly * 4.35f + phaseSeed + branchSign * 0.85f) * (0.14f * uFly)
                        + Mathf.Sin(uFly * 8.2f + vUp * 1.9f + phaseSeed) * (0.032f * uFly);
                    float gravitySag = -0.09f * uFly * uFly;
                    return basePt + waveBinorm * flutter + Vector3.up * gravitySag;
                }

                // Double-sided S-curved fluttering crimson cloth (5 wave segments)
                for (int s = 0; s < waveSegs; s++)
                {
                    float u0 = s / (float)waveSegs;
                    float u1 = (s + 1) / (float)waveSegs;

                    Vector3 p00 = EvalFlagPt(u0, 0f);
                    Vector3 p10 = EvalFlagPt(u1, 0f);
                    Vector3 p11 = EvalFlagPt(u1, 1f);
                    Vector3 p01 = EvalFlagPt(u0, 1f);

                    Vector3 segN = Vector3.Cross(p01 - p00, p10 - p00);
                    if (segN.sqrMagnitude < 1e-6f) segN = waveBinorm;
                    segN.Normalize();

                    float foldTone0 = 0.5f + 0.5f * Mathf.Cos(u0 * 4.35f + phaseSeed);
                    float foldTone1 = 0.5f + 0.5f * Mathf.Cos(u1 * 4.35f + phaseSeed);
                    Color32 c0 = Color32.Lerp(ColVnFlagShade, ColVnFlagCrimson, foldTone0);
                    Color32 c1 = Color32.Lerp(ColVnFlagShade, ColVnFlagCrimson, foldTone1);

                    Vector3 off = segN * 0.008f;
                    b.AddRibbonQuad(p00 + off, p10 + off, p11 + off, p01 + off, c0, c1, c1, c0,
                        Vector2.zero, Vector2.right, Vector2.one, Vector2.up, segN);
                    b.AddRibbonQuad(p10 - off, p00 - off, p01 - off, p11 - off, c1, c0, c0, c1,
                        Vector2.zero, Vector2.right, Vector2.one, Vector2.up, -segN);
                }

                // Crisp 5-Pointed Golden Star (Ngôi sao vàng năm cánh) centered on BOTH faces of each fluttering flag!
                Vector3 starCenter = EvalFlagPt(0.46f, 0.50f);
                Vector3 dU = (EvalFlagPt(0.56f, 0.50f) - EvalFlagPt(0.36f, 0.50f)).normalized;
                Vector3 dV = (EvalFlagPt(0.46f, 0.62f) - EvalFlagPt(0.46f, 0.38f)).normalized;
                Vector3 starN = Vector3.Cross(dV, dU).normalized;
                if (starN.sqrMagnitude < 1e-4f) starN = waveBinorm;

                const float outerR = 0.235f;
                const float innerR = 0.092f;
                foreach (float faceSign in new[] { 1f, -1f })
                {
                    Vector3 fCenter = starCenter + starN * (faceSign * 0.015f);
                    Vector3 fOut = starN * faceSign;
                    for (int pt = 0; pt < 5; pt++)
                    {
                        float aTip   = Mathf.PI * 0.5f + pt * (Mathf.PI * 2f / 5f);
                        float aLeft  = aTip + Mathf.PI / 5f;
                        float aRight = aTip - Mathf.PI / 5f;

                        Vector3 vTip   = fCenter + (dU * Mathf.Cos(aTip)   + dV * Mathf.Sin(aTip))   * outerR;
                        Vector3 vLeft  = fCenter + (dU * Mathf.Cos(aLeft)  + dV * Mathf.Sin(aLeft))  * innerR;
                        Vector3 vRight = fCenter + (dU * Mathf.Cos(aRight) + dV * Mathf.Sin(aRight)) * innerR;

                        b.AddTri(fCenter, vTip, vLeft, ColVnStarGold, fOut);
                        b.AddTri(fCenter, vRight, vTip, ColVnStarGold, fOut);
                    }
                }
            }
        }

        private static void AppendHydroReliefText(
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

            // Outward normal is boardRot * +Z; standing in front looking -Z, left-to-right reading axis is -(boardRot * +X)!
            Vector3 outN = boardRot * Vector3.forward;
            Vector3 upDir = boardRot * Vector3.up;
            Vector3 rightDir = -(boardRot * Vector3.right);

            float units = 0f;
            for (int i = 0; i < inscription.Length; i++)
            {
                units += inscription[i] == ' ' ? 0.55f : 1.0f;
                if (i + 1 < inscription.Length && inscription[i] != ' ' && inscription[i + 1] != ' ')
                {
                    units += 0.24f;
                }
            }
            if (units < 0.1f) return;

            float cw = Mathf.Min(charHeightM * 0.76f, maxSpanWidthM / units);
            float totalW = units * cw;
            float strokeW = Mathf.Max(0.020f, charHeightM * 0.165f);
            float cursorX = -totalW * 0.5f;
            float baseOffsetY = -charHeightM * 0.44f;

            for (int i = 0; i < inscription.Length; i++)
            {
                char ch = inscription[i];
                if (ch == ' ')
                {
                    cursorX += 0.55f * cw;
                    continue;
                }

                Vector3 charOrigin = faceCenter + rightDir * cursorX + upDir * baseOffsetY + outN * (reliefDepthM * 0.5f);
                float[] segs = GetHydroGlyphStrokes(ch);
                for (int s = 0; s + 3 < segs.Length; s += 4)
                {
                    Vector3 a = charOrigin + rightDir * (segs[s] * cw) + upDir * (segs[s + 1] * charHeightM);
                    Vector3 c = charOrigin + rightDir * (segs[s + 2] * cw) + upDir * (segs[s + 3] * charHeightM);
                    Vector3 delta = c - a;
                    float len = delta.magnitude;
                    if (len > 0.004f)
                    {
                        Quaternion sRot = Quaternion.LookRotation(delta / len, outN);
                        b.AddBox((a + c) * 0.5f, new Vector3(strokeW, reliefDepthM, len + strokeW * 0.34f), strokeColor, sRot);
                    }
                }

                cursorX += cw;
                if (i + 1 < inscription.Length && inscription[i + 1] != ' ')
                {
                    cursorX += 0.24f * cw;
                }
            }
        }

        private static float[] GetHydroGlyphStrokes(char ch)
        {
            switch (char.ToUpperInvariant(ch))
            {
                case '0':
                case 'O':
                    return new[] { 0.14f, 0.18f, 0.14f, 0.68f,  0.14f, 0.68f, 0.32f, 0.84f,  0.32f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.86f, 0.68f,
                                   0.86f, 0.68f, 0.86f, 0.18f,  0.86f, 0.18f, 0.68f, 0.02f,  0.68f, 0.02f, 0.32f, 0.02f,  0.32f, 0.02f, 0.14f, 0.18f };
                case '1':
                    return new[] { 0.52f, 0.02f, 0.52f, 0.84f,  0.28f, 0.66f, 0.52f, 0.84f,  0.26f, 0.02f, 0.78f, 0.02f };
                case '2':
                    return new[] { 0.14f, 0.68f, 0.32f, 0.84f,  0.32f, 0.84f, 0.70f, 0.84f,  0.70f, 0.84f, 0.86f, 0.66f,
                                   0.86f, 0.66f, 0.14f, 0.02f,  0.14f, 0.02f, 0.88f, 0.02f };
                case '3':
                    return new[] { 0.16f, 0.70f, 0.32f, 0.84f,  0.32f, 0.84f, 0.70f, 0.84f,  0.70f, 0.84f, 0.86f, 0.66f,  0.86f, 0.66f, 0.66f, 0.44f,
                                   0.40f, 0.44f, 0.66f, 0.44f,  0.66f, 0.44f, 0.88f, 0.22f,  0.88f, 0.22f, 0.68f, 0.02f,  0.68f, 0.02f, 0.28f, 0.02f,  0.28f, 0.02f, 0.14f, 0.16f };
                case '4':
                    return new[] { 0.70f, 0.00f, 0.70f, 0.84f,  0.70f, 0.84f, 0.12f, 0.28f,  0.12f, 0.28f, 0.90f, 0.28f };
                case 'A':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.84f,  0.50f, 0.84f, 0.92f, 0.00f,  0.24f, 0.30f, 0.76f, 0.30f };
                case 'À':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.76f,  0.50f, 0.76f, 0.92f, 0.00f,  0.24f, 0.28f, 0.76f, 0.28f,  0.52f, 0.84f, 0.26f, 1.02f };
                case 'Á':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.76f,  0.50f, 0.76f, 0.92f, 0.00f,  0.24f, 0.28f, 0.76f, 0.28f,  0.48f, 0.84f, 0.74f, 1.02f };
                case 'Ấ':
                    return new[] { 0.08f, 0.00f, 0.50f, 0.70f,  0.50f, 0.70f, 0.92f, 0.00f,  0.24f, 0.26f, 0.76f, 0.26f,
                                   0.26f, 0.78f, 0.50f, 0.92f,  0.50f, 0.92f, 0.74f, 0.78f,  0.62f, 0.92f, 0.86f, 1.04f };
                case 'C':
                    return new[] { 0.86f, 0.68f, 0.68f, 0.84f,  0.68f, 0.84f, 0.30f, 0.84f,  0.30f, 0.84f, 0.14f, 0.66f,
                                   0.14f, 0.66f, 0.14f, 0.18f,  0.14f, 0.18f, 0.30f, 0.02f,  0.30f, 0.02f, 0.68f, 0.02f,  0.68f, 0.02f, 0.86f, 0.18f };
                case 'D':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.84f,  0.16f, 0.84f, 0.64f, 0.84f,  0.64f, 0.84f, 0.88f, 0.64f,
                                   0.88f, 0.64f, 0.88f, 0.22f,  0.88f, 0.22f, 0.64f, 0.02f,  0.64f, 0.02f, 0.16f, 0.02f };
                case 'Đ':
                    return new[] { 0.20f, 0.02f, 0.20f, 0.84f,  0.20f, 0.84f, 0.68f, 0.84f,  0.68f, 0.84f, 0.90f, 0.64f,  0.90f, 0.64f, 0.90f, 0.22f,
                                   0.90f, 0.22f, 0.68f, 0.02f,  0.68f, 0.02f, 0.20f, 0.02f,  0.02f, 0.45f, 0.54f, 0.45f };
                case 'E':
                    return new[] { 0.16f, 0.02f, 0.16f, 0.84f,  0.16f, 0.84f, 0.86f, 0.84f,  0.16f, 0.44f, 0.76f, 0.44f,  0.16f, 0.02f, 0.86f, 0.02f };
                case 'Ệ':
                    return new[] { 0.16f, 0.14f, 0.16f, 0.78f,  0.16f, 0.78f, 0.86f, 0.78f,  0.16f, 0.46f, 0.76f, 0.46f,  0.16f, 0.14f, 0.86f, 0.14f,
                                   0.26f, 0.86f, 0.52f, 1.02f,  0.52f, 1.02f, 0.78f, 0.86f,  0.43f, -0.02f, 0.59f, -0.02f };
                case 'H':
                    return new[] { 0.12f, 0.00f, 0.12f, 0.84f,  0.88f, 0.00f, 0.88f, 0.84f,  0.12f, 0.44f, 0.88f, 0.44f };
                case 'I':
                    return new[] { 0.50f, 0.02f, 0.50f, 0.84f,  0.24f, 0.84f, 0.76f, 0.84f,  0.24f, 0.02f, 0.76f, 0.02f };
                case 'K':
                    return new[] { 0.16f, 0.00f, 0.16f, 0.84f,  0.86f, 0.84f, 0.16f, 0.42f,  0.34f, 0.52f, 0.88f, 0.00f };
                case 'M':
                    return new[] { 0.10f, 0.00f, 0.10f, 0.84f,  0.10f, 0.84f, 0.50f, 0.34f,  0.50f, 0.34f, 0.90f, 0.84f,  0.90f, 0.84f, 0.90f, 0.00f };
                case 'N':
                    return new[] { 0.12f, 0.00f, 0.12f, 0.84f,  0.12f, 0.84f, 0.88f, 0.00f,  0.88f, 0.00f, 0.88f, 0.84f };
                case 'T':
                    return new[] { 0.04f, 0.84f, 0.96f, 0.84f,  0.50f, 0.00f, 0.50f, 0.84f };
                case 'V':
                    return new[] { 0.10f, 0.84f, 0.50f, 0.00f,  0.50f, 0.00f, 0.90f, 0.84f };
                case 'W':
                    return new[] { 0.06f, 0.84f, 0.26f, 0.02f,  0.26f, 0.02f, 0.50f, 0.52f,  0.50f, 0.52f, 0.74f, 0.02f,  0.74f, 0.02f, 0.94f, 0.84f };
                case '-':
                    return new[] { 0.20f, 0.44f, 0.80f, 0.44f };
                default:
                    return new[] { 0.16f, 0.02f, 0.84f, 0.82f };
            }
        }
    }
}
