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
        /// Sunlit plunge-pool origin (-176, 44.5, 42) positioned right in front of the ski-jump splashdown
        /// and strictly clear of the overhanging NW canyon rock bluff (x &lt; -185, z &lt; 24).
        /// </summary>
        public static readonly Vector3 DefaultPlungePlumeOrigin = new Vector3(-176.0f, 44.5f, 42.0f);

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
        /// Cleanly strips the 4 static baked oxide-red Tainter gate proxies (y &lt; 103m) from NWSpillwayHeadworks_Mesh
        /// while preserving 100% of piers, deep sluices, trunnion bearings, hoist bridge, and the y = 110.5m gantry cabin.
        /// </summary>
        public static void StripBakedTainterGatesFromHeadworksMesh(Mesh headworksMesh)
        {
            if (headworksMesh == null) return;

            Vector3[] verts = headworksMesh.vertices;
            Color32[] cols = headworksMesh.colors32;
            int[] tris = headworksMesh.GetTriangles(0);
            if (verts == null || cols == null || cols.Length != verts.Length || tris == null || tris.Length == 0)
            {
                return;
            }

            List<int> kept = new List<int>(tris.Length);
            for (int t = 0; t + 2 < tris.Length; t += 3)
            {
                int i0 = tris[t];
                int i1 = tris[t + 1];
                int i2 = tris[t + 2];
                float maxY = Mathf.Max(verts[i0].y, Mathf.Max(verts[i1].y, verts[i2].y));
                Color32 c = cols[i0];
                bool isOxideGate = maxY < 103.0f && c.r >= 135 && c.g <= 82 && c.b <= 75;
                if (!isOxideGate)
                {
                    kept.Add(i0);
                    kept.Add(i1);
                    kept.Add(i2);
                }
            }

            if (kept.Count != tris.Length)
            {
                headworksMesh.SetTriangles(kept, 0, calculateBounds: true);
            }
        }

        /// <summary>
        /// Builds an articulated curved oxide-red Tainter radial spillway gate centered at its local trunnion pin axis (0,0,0).
        /// Local -Z faces upstream into the 92m reservoir; +X rotation lifts the curved skinplate open above the ogee crest.
        /// </summary>
        public static Mesh BuildArticulatedTainterGateMesh(
            float clearBayWidthM = 18.375f,
            float gateRadiusM = 9.25f)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            float leafW = Mathf.Max(4.0f, clearBayWidthM - 0.14f);
            float halfW = leafW * 0.5f;
            float radius = Mathf.Max(4.5f, gateRadiusM);

            // 1. 9-segment curved cylindrical steel skinplate (-25.5 deg sill -> +32.5 deg top crest)
            const int arcSegs = 9;
            const float degMin = -25.5f;
            const float degMax = 32.5f;

            for (int s = 0; s < arcSegs; s++)
            {
                float a0 = Mathf.Lerp(degMin, degMax, s / (float)arcSegs) * Mathf.Deg2Rad;
                float a1 = Mathf.Lerp(degMin, degMax, (s + 1) / (float)arcSegs) * Mathf.Deg2Rad;
                Vector3 p0 = new Vector3(0f, Mathf.Sin(a0) * radius, -Mathf.Cos(a0) * radius);
                Vector3 p1 = new Vector3(0f, Mathf.Sin(a1) * radius, -Mathf.Cos(a1) * radius);
                Vector3 seg = p1 - p0;
                float segLen = seg.magnitude;
                Vector3 mid = (p0 + p1) * 0.5f;
                Vector3 radInward = new Vector3(0f, -Mathf.Sin((a0 + a1) * 0.5f), Mathf.Cos((a0 + a1) * 0.5f)).normalized;
                Quaternion panelRot = Quaternion.LookRotation(radInward, seg.normalized);

                Color32 panelCol = Color32.Lerp(ColOxideRedShade, ColOxideRedGate, (s + 0.5f) / arcSegs);
                b.AddBox(mid, new Vector3(leafW, segLen + 0.08f, 0.42f), panelCol, panelRot);

                // Side black EPDM rubber J-seal strips sliding against pier cheek plates
                b.AddBox(mid - Vector3.right * (halfW + 0.03f), new Vector3(0.09f, segLen + 0.06f, 0.50f), ColRubberSeal, panelRot);
                b.AddBox(mid + Vector3.right * (halfW + 0.03f), new Vector3(0.09f, segLen + 0.06f, 0.50f), ColRubberSeal, panelRot);
            }

            // Bottom sill rubber seal bar & top splash-lip wave deflector + inspection catwalk grating
            float aBot = degMin * Mathf.Deg2Rad;
            Vector3 sillCenter = new Vector3(0f, Mathf.Sin(aBot) * radius, -Mathf.Cos(aBot) * radius);
            b.AddBox(sillCenter - Vector3.up * 0.12f, new Vector3(leafW + 0.08f, 0.22f, 0.54f), ColRubberSeal);

            float aTop = degMax * Mathf.Deg2Rad;
            Vector3 crestCenter = new Vector3(0f, Mathf.Sin(aTop) * radius, -Mathf.Cos(aTop) * radius);
            b.AddBox(crestCenter + new Vector3(0f, 0.18f, 0.42f), new Vector3(leafW, 0.18f, 0.92f), ColSteelGalv);
            b.AddBox(crestCenter + new Vector3(0f, 0.98f, 0.80f), new Vector3(leafW - 0.2f, 0.08f, 0.08f), ColGantryYellow);
            b.AddBox(crestCenter + new Vector3(0f, 0.58f, 0.80f), new Vector3(leafW - 0.2f, 0.06f, 0.06f), ColGantryYellow);
            for (int hp = -4; hp <= 4; hp++)
            {
                b.AddBox(crestCenter + new Vector3(hp * (leafW * 0.11f), 0.58f, 0.80f), new Vector3(0.07f, 0.84f, 0.07f), ColGantryYellow);
            }

            // 2. 6 Horizontal Curved H-Beam Circumferential Ribs + 5 Vertical Radial T-Stiffener Diaphragms
            for (int r = 0; r < 6; r++)
            {
                float ang = Mathf.Lerp(degMin + 5.0f, degMax - 4.5f, r / 5.0f) * Mathf.Deg2Rad;
                Vector3 ribPos = new Vector3(0f, Mathf.Sin(ang) * (radius - 0.46f), -Mathf.Cos(ang) * (radius - 0.46f));
                Vector3 radIn = new Vector3(0f, -Mathf.Sin(ang), Mathf.Cos(ang)).normalized;
                Vector3 tangUp = new Vector3(0f, Mathf.Cos(ang), Mathf.Sin(ang)).normalized;
                Quaternion ribRot = Quaternion.LookRotation(radIn, tangUp);
                b.AddBox(ribPos, new Vector3(leafW - 0.28f, 0.20f, 0.58f), ColOxideRedShade, ribRot);
                b.AddBox(ribPos + radIn * 0.28f, new Vector3(leafW - 0.24f, 0.36f, 0.11f), ColOxideRedGate, ribRot);
            }

            float[] vertWebXs = { -leafW * 0.42f, -leafW * 0.21f, 0f, leafW * 0.21f, leafW * 0.42f };
            for (int vw = 0; vw < vertWebXs.Length; vw++)
            {
                float vx = vertWebXs[vw];
                for (int s = 0; s < 5; s++)
                {
                    float a0 = Mathf.Lerp(degMin + 4f, degMax - 4f, s / 5f) * Mathf.Deg2Rad;
                    float a1 = Mathf.Lerp(degMin + 4f, degMax - 4f, (s + 1) / 5f) * Mathf.Deg2Rad;
                    Vector3 w0 = new Vector3(vx, Mathf.Sin(a0) * (radius - 0.48f), -Mathf.Cos(a0) * (radius - 0.48f));
                    Vector3 w1 = new Vector3(vx, Mathf.Sin(a1) * (radius - 0.48f), -Mathf.Cos(a1) * (radius - 0.48f));
                    Vector3 seg = w1 - w0;
                    Quaternion wRot = Quaternion.LookRotation(new Vector3(0f, -Mathf.Sin((a0 + a1) * 0.5f), Mathf.Cos((a0 + a1) * 0.5f)), seg.normalized);
                    b.AddBox((w0 + w1) * 0.5f, new Vector3(0.18f, seg.magnitude + 0.08f, 0.62f), ColOxideRedShade, wRot);
                }
            }

            // 3. Twin Heavy V-Strut Radial Box-Girder Arms, Internal K-Gussets & Cast-Steel Trunnion Pin Hubs at (x, 0, 0)
            float armX = leafW * 0.42f;
            float hubX = clearBayWidthM * 0.445f;
            float aUpper = 21.5f * Mathf.Deg2Rad;
            float aLower = -16.5f * Mathf.Deg2Rad;

            foreach (float side in new[] { -1f, 1f })
            {
                Vector3 trunnionHub = new Vector3(side * hubX, 0f, 0f);
                Vector3 upperGirderAttach = new Vector3(side * armX, Mathf.Sin(aUpper) * (radius - 0.55f), -Mathf.Cos(aUpper) * (radius - 0.55f));
                Vector3 lowerGirderAttach = new Vector3(side * armX, Mathf.Sin(aLower) * (radius - 0.55f), -Mathf.Cos(aLower) * (radius - 0.55f));

                // Upper & lower radial box-strut arms
                AppendStrutBox(b, trunnionHub, upperGirderAttach, 0.52f, 0.62f, ColOxideRedGate);
                AppendStrutBox(b, trunnionHub, lowerGirderAttach, 0.52f, 0.62f, ColOxideRedGate);

                // Internal K-bracing between V-strut arms
                Vector3 midUp1 = Vector3.Lerp(trunnionHub, upperGirderAttach, 0.52f);
                Vector3 midLo1 = Vector3.Lerp(trunnionHub, lowerGirderAttach, 0.52f);
                Vector3 midV   = (midUp1 + midLo1) * 0.5f;
                AppendStrutBox(b, midUp1, midLo1, 0.24f, 0.28f, ColOxideRedShade);
                AppendStrutBox(b, midV, Vector3.Lerp(trunnionHub, upperGirderAttach, 0.82f), 0.18f, 0.22f, ColOxideRedShade);
                AppendStrutBox(b, midV, Vector3.Lerp(trunnionHub, lowerGirderAttach, 0.82f), 0.18f, 0.22f, ColOxideRedShade);

                // Cylindrical cast-steel trunnion hub, bronze bushing collar & bolted pin end-cap along +X axis
                Quaternion xCylRot = Quaternion.Euler(0f, 0f, side > 0f ? -90f : 90f);
                b.AddCylinderY(trunnionHub - Vector3.right * (side * 0.52f), 1.08f, 0.76f, 0.76f, 10, ColSteelDark, xCylRot);
                b.AddCylinderY(trunnionHub - Vector3.right * (side * 0.58f), 1.20f, 0.48f, 0.48f, 10, ColCopperBusbar, xCylRot);
                b.AddCylinderY(trunnionHub - Vector3.right * (side * 0.64f), 1.32f, 0.34f, 0.34f, 8, ColOxideRedGate, xCylRot);

                // Upstream hoist wire-rope lug ear + taut steel hoist cable rising toward hoist bridge
                Vector3 lugPos = new Vector3(side * (leafW * 0.45f), Mathf.Sin(12f * Mathf.Deg2Rad) * (radius + 0.22f), -Mathf.Cos(12f * Mathf.Deg2Rad) * (radius + 0.22f));
                b.AddBox(lugPos, new Vector3(0.22f, 0.55f, 0.48f), ColSteelGalv);
                b.AddTubeAlongPolyline(new[] { lugPos, lugPos + new Vector3(0f, 5.4f, -0.35f) }, 0.055f, 0.055f, 4, ColSteelDark, ColSteelDark);
            }

            // Transverse tie-beam & X-sway brace linking left and right V-struts for torsional rigidity
            Vector3 tieL = new Vector3(-armX * 0.96f, 0.35f, -radius * 0.48f);
            Vector3 tieR = new Vector3( armX * 0.96f, 0.35f, -radius * 0.48f);
            AppendStrutBox(b, tieL, tieR, 0.28f, 0.28f, ColOxideRedShade);

            return b.ToMesh("ArticulatedTainterGate_Mesh");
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

            // Transverse chute lip axis (NW-SE): (-0.8482, 0, +0.5297); SE/open-pool drift keeps puffs away from NW bluff!
            const float rightX = -0.8482f;
            const float rightZ = 0.5297f;
            const float openPoolX = 0.36f;
            const float openPoolZ = -0.32f;

            float lateralSlot = ((tierIdx + 0.5f) / tierCount) * 2.0f - 1.0f; // [-1 .. +1] across 48m splashdown curtain
            float swirlAng = index * 2.399963f + elapsedSec * 0.22f;
            float swirlR = (2.4f + life * (tier == 0 ? 8.5f : 11.5f)) * (0.65f + 0.35f * seed);

            float acrossCurtainM = lateralSlot * (tier == 0 ? 20.5f : (tier == 1 ? 16.5f : 12.5f));
            // Bias slightly toward +Z / SE so NW flank never tucks under the (-195, 22) bluff overhang
            float x = plumeOrigin.x + rightX * acrossCurtainM + Mathf.Cos(swirlAng) * swirlR + openPoolX * (life * 8.5f);
            float z = plumeOrigin.z + rightZ * acrossCurtainM + Mathf.Sin(swirlAng) * (swirlR * 0.78f) + openPoolZ * (life * 7.5f);
            if (x < -184.0f && z < 29.0f)
            {
                z = Mathf.Lerp(z, 31.5f, 0.65f);
                x = Mathf.Lerp(x, -179.5f, 0.55f);
            }

            float riseMax = (tier == 0 ? 8.5f : (tier == 1 ? 16.5f : 24.0f)) * flowVigor;
            float baseLift = tier == 0 ? -0.6f : (tier == 1 ? 2.4f : 6.2f);
            float y = plumeOrigin.y + baseLift + Mathf.Pow(life, 0.82f) * riseMax;

            // Smooth billow growth & top vapor dissipation envelope
            float grow = Mathf.SmoothStep(0.0f, 1.0f, Mathf.Clamp01(life / 0.24f));
            float fade = 1.0f - Mathf.SmoothStep(0.62f, 1.0f, life);
            float env = Mathf.Max(0.10f, grow * (0.28f + 0.72f * fade));

            float sizeTier = tier == 0 ? 1.88f : (tier == 1 ? 2.15f : 1.78f);
            float sx = env * sizeTier * (0.86f + 0.28f * seed) * Mathf.Clamp(flowVigor, 0.65f, 1.25f);
            float sy = sx * (tier == 0 ? 0.66f : (tier == 1 ? 0.82f : 0.90f));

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
        // 3. FAMILY 04 — 220kV SWITCHYARD LATTICE GANTRIES, BUSHINGS & BUSBARS
        // =====================================================================

        /// <summary>
        /// Enriches the 220kV Switchyard &amp; Powerhouse transformer deck with:
        /// - 24-fin transformer cooling radiator banks, oil conservators, Buchholz/explosion vents &amp; red fire-deluge ring pipes
        /// - 11-shed lathe-turned porcelain bushings with EVN Phase A/B/C Red/Yellow/Blue caps
        /// - Open 4-chord X-braced steel lattice portal gantries &amp; ±X SE hillside pylon bracing
        /// - Dual 3-phase copper-gold rigid tubular busbars, vertical droppers, SF6 T-head breakers &amp; rotary disconnectors
        /// - 2-story SCADA control house entry portico, Vietnamese EVN fascia sign, HVAC units &amp; microwave telemetry mast
        /// </summary>
        public static Mesh BuildSwitchyardMicroDetailsMesh(
            LandmarkAnchorManifest subLm,
            LandmarkAnchorManifest phLm = null,
            WorldHeightSampler sampler = null)
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();

            // A. Powerhouse 220kV Step-Up Transformer Deck Micro-Details (3 Main Generator Transformers)
            if (phLm != null)
            {
                Vector3 pPos = phLm.Position;
                Quaternion pRot = phLm.Rotation;
                for (int t = 0; t < 3; t++)
                {
                    float tx = -18.0f + t * 23.5f;
                    Vector3 trBase = pPos + pRot * new Vector3(tx, 1.2f, -21.5f);
                    AppendTransformer24FinAndPorcelainAccents(b, trBase, pRot);
                }
            }

            if (subLm == null)
            {
                return b.ToMesh("SwitchyardMicroDetails_Mesh");
            }

            Vector3 sPos = subLm.Position;
            Quaternion sRot = subLm.Rotation;
            Vector3 SP(float x, float y, float z) => sPos + sRot * new Vector3(x, y, z);

            // B. Switchyard 220kV Autotransformers (AT1 at x=-6, AT4 at x=+11) + Station Service Transformer (x=+26)
            AppendTransformer24FinAndPorcelainAccents(b, SP(-6.0f, 0.25f, -13.5f), sRot);
            AppendTransformer24FinAndPorcelainAccents(b, SP(11.0f, 0.25f, -13.5f), sRot);
            AppendTransformer24FinAndPorcelainAccents(b, SP(26.5f, 0.25f, -13.5f), sRot, scale: 0.78f);

            // C. 5 Open X-Braced Steel Lattice Portal Gantries + 9-Shed Porcelain Suspension Insulators
            for (int g = -2; g <= 2; g++)
            {
                float gx = g * 14.5f + 10.0f;
                AppendOpenLatticePortalGantry(b, SP(gx, 0.2f, 0f), sRot, spanZ: 28.0f, heightY: 15.8f);

                if (g < 2)
                {
                    float bayX = gx + 7.25f;
                    AppendSwitchyardBayApparatus(b, SP(bayX, 0.2f, 0f), sRot);
                }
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

                for (int f = 0; f < 12; f++)
                {
                    float fx = Mathf.Lerp(-2.52f, 2.52f, f / 11.0f);
                    b.AddBox(TP(fx, 2.78f, finZ), new Vector3(0.075f * scale, 3.35f * scale, 0.82f * scale), ColSteelMid, rot);
                }

                // Twin forced-air cooling fan shrouds per bank
                foreach (float fanX in new[] { -1.35f, 1.35f })
                {
                    b.AddCylinderY(TP(fanX, 2.45f, finZ + sz * 0.44f), 0.18f * scale, 0.46f * scale, 0.46f * scale, 8, ColSteelDark,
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

            // 1. Open 4-Chord Angle-Iron Lattice Columns with 8 Tiers of 4-Face Diagonal X-Bracing
            foreach (float sz in new[] { -1f, 1f })
            {
                float cz = sz * hz;
                const int colTiers = 8;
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

            // 2. Open Box-Truss Overhead Cross-Girder (12 X-Braced Bays) + Knee Gussets + 9-Shed Porcelain Strings
            const int beamBays = 12;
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
                b.AddLatheY(insTop, PorcelainInsulator9ShedProfile, 8, ColPorcelainBrown, ColPorcelainGlaze, rot);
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
                b.AddLatheY(BP(0f, 2.55f, pz), PorcelainInsulator9ShedProfile, 8, ColPorcelainBrown, ColPorcelainGlaze, rot);

                // Horizontal T-head twin interrupter chambers along local X
                b.AddBox(BP(0f, 4.82f, pz), new Vector3(0.62f, 0.58f, 0.58f), ColSteelGalv, rot);
                b.AddLatheY(BP(-0.30f, 4.82f, pz), ScaleProfile(PorcelainInsulator9ShedProfile, 0.68f), 8, ColPorcelainBrown, ColPorcelainGlaze, rot * Quaternion.Euler(0f, 0f, 90f));
                b.AddLatheY(BP( 0.30f, 4.82f, pz), ScaleProfile(PorcelainInsulator9ShedProfile, 0.68f), 8, ColPorcelainBrown, ColPorcelainGlaze, rot * Quaternion.Euler(0f, 0f, -90f));
                b.AddCylinderY(BP(-1.85f, 4.82f, pz), 0.28f, 0.20f, 0.20f, 8, ColCopperBright, rot * Quaternion.Euler(0f, 0f, 90f));
                b.AddCylinderY(BP( 1.85f, 4.82f, pz), 0.28f, 0.20f, 0.20f, 8, ColCopperBright, rot * Quaternion.Euler(0f, 0f, -90f));

                // 2. Rotary Center-Break Disconnector Switch (x = -3.4m) + Copper Contact Blade
                b.AddBox(BP(-3.4f, 1.35f, pz), new Vector3(0.32f, 2.3f, 2.1f), ColSteelGalv, rot);
                b.AddCylinderY(BP(-3.4f, 2.5f, pz - 0.78f), 1.65f, 0.13f, 0.11f, 6, ColPorcelainGlaze, rot);
                b.AddCylinderY(BP(-3.4f, 2.5f, pz + 0.78f), 1.65f, 0.13f, 0.11f, 6, ColPorcelainGlaze, rot);
                b.AddBox(BP(-3.4f, 4.22f, pz), new Vector3(0.12f, 0.10f, 1.82f), ColCopperBright, rot);
                b.AddCylinderY(BP(-3.4f, 0.4f, pz - 0.78f), 2.1f, 0.035f, 0.035f, 4, ColSteelDark, rot);

                // 3. Current / Capacitive Voltage Transformer (CT/CVT) Column (x = +3.5m)
                b.AddBox(BP(3.5f, 1.15f, pz), new Vector3(0.78f, 1.9f, 0.78f), ColSteelGalv, rot);
                b.AddLatheY(BP(3.5f, 2.1f, pz), ScaleProfile(PorcelainInsulator9ShedProfile, 1.05f), 8, ColPorcelainGlaze, ColConcreteIvory, rot);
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

            // 2. K0 Balanced-Cantilever Pier-Table Capital Collars, Shear Blocks & Maintenance Catwalks
            foreach (float pierT in new[] { pierT0, pierT1 })
            {
                Vector3 pDeck = Vector3.Lerp(spanA, spanB, pierT);
                float soffitY = EvalDeckY(pierT) - 0.05f - EvalGirderDepth(pierT);
                Vector3 k0Pos = new Vector3(pDeck.x, soffitY, pDeck.z);

                // Sculpted K0 concrete capital collar & transverse diaphragm blisters
                b.AddFrustumBox(k0Pos - Vector3.up * 0.95f, new Vector2(7.6f, 2.85f), new Vector2(6.2f, 3.65f), 1.05f, ColConcreteWeathered, ColConcreteIvory, bridgeRot);
                b.AddBox(k0Pos + Vector3.up * 0.38f, new Vector3(5.65f, 0.72f, 3.85f), ColConcreteSunlit, bridgeRot);

                // Seismic shear arrestor blocks & galvanized steel inspection catwalk with yellow handrail
                b.AddBox(k0Pos - rightDir * 2.55f - Vector3.up * 0.14f, new Vector3(0.55f, 0.48f, 1.85f), ColConcreteIvory, bridgeRot);
                b.AddBox(k0Pos + rightDir * 2.55f - Vector3.up * 0.14f, new Vector3(0.55f, 0.48f, 1.85f), ColConcreteIvory, bridgeRot);

                Vector3 catCenter = k0Pos - Vector3.up * 0.68f;
                b.AddBox(catCenter, new Vector3(8.6f, 0.12f, 3.45f), ColSteelGalv, bridgeRot);
                foreach (float sz in new[] { -1.68f, 1.68f })
                {
                    b.AddBox(catCenter + fwdDir * sz + Vector3.up * 0.92f, new Vector3(8.6f, 0.07f, 0.07f), ColGantryYellow, bridgeRot);
                    b.AddBox(catCenter + fwdDir * sz + Vector3.up * 0.48f, new Vector3(8.6f, 0.05f, 0.05f), ColGantryYellow, bridgeRot);
                }
                foreach (float sx in new[] { -4.25f, 4.25f })
                {
                    b.AddBox(catCenter + rightDir * sx + Vector3.up * 0.92f, new Vector3(0.07f, 0.07f, 3.45f), ColGantryYellow, bridgeRot);
                    b.AddBox(catCenter + rightDir * sx + Vector3.up * 0.46f, new Vector3(0.07f, 0.95f, 0.07f), ColGantryYellow, bridgeRot);
                }
            }

            // 3. 12 Pairs of Deck Curb Scupper Grates & Under-Deck Rainwater Drain Spouts
            const int scupperPairs = 12;
            for (int sc = 0; sc < scupperPairs; sc++)
            {
                float t = Mathf.Lerp(0.05f, 0.95f, sc / (float)(scupperPairs - 1));
                Vector3 baseXZ = Vector3.Lerp(spanA, spanB, t);
                float yDeck = EvalDeckY(t);

                foreach (float side in new[] { -1f, 1f })
                {
                    // Cast-iron drainage scupper grate along inner curb line
                    Vector3 gratePos = new Vector3(baseXZ.x, yDeck + 0.025f, baseXZ.z) + rightDir * (side * 4.02f);
                    b.AddBox(gratePos, new Vector3(0.34f, 0.04f, 0.52f), ColSteelDark, bridgeRot);

                    // Projecting galvanized rainwater drain pipe spout beneath cantilever wing soffit
                    Vector3 spoutTop = new Vector3(baseXZ.x, yDeck - 0.24f, baseXZ.z) + rightDir * (side * (halfDeckW - 0.35f));
                    Vector3 spoutTip = spoutTop + rightDir * (side * 0.32f) - Vector3.up * 0.62f;
                    b.AddTubeAlongPolyline(new[] { spoutTop, spoutTip }, 0.068f, 0.062f, 5, ColSteelDark, ColSteelGalv);

                    // Vertical segmental box-girder web blister rib accent every 2nd scupper
                    if (sc % 2 == 1)
                    {
                        float gDepth = EvalGirderDepth(t);
                        Vector3 webRib = new Vector3(baseXZ.x, yDeck - 0.35f - gDepth * 0.42f, baseXZ.z) + rightDir * (side * (topWebHalfW - 0.22f));
                        b.AddBox(webRib, new Vector3(0.14f, gDepth * 0.68f, 0.18f), ColConcreteWeathered, bridgeRot);
                    }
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

                b.AddBox(mid - rDir * (hw - 0.35f) + Vector3.up * 0.04f, new Vector3(0.16f, 0.03f, segL), ColCreamMarking, sRot);
                b.AddBox(mid + rDir * (hw - 0.35f) + Vector3.up * 0.04f, new Vector3(0.16f, 0.03f, segL), ColCreamMarking, sRot);
                if (s % 2 == 0)
                {
                    b.AddBox(mid + Vector3.up * 0.045f, new Vector3(0.22f, 0.03f, segL * 0.58f), ColAmberDash, sRot);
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
    }
}
