using System.IO;
using FreeGuy.World;
using NUnit.Framework;
using UnityEngine;

namespace FreeGuy.Tests.EditMode
{
    public sealed class WorldHeightAndHydraulicsTests
    {
        private static string GetNaHangBundleDir()
        {
            string projectRoot = Directory.GetParent(Application.dataPath)!.FullName;
            string monorepoBundle = Path.GetFullPath(Path.Combine(projectRoot, "..", "..", "packages", "regions", "na_hang", "bundle"));
            if (Directory.Exists(monorepoBundle))
            {
                return monorepoBundle;
            }
            string repoRoot = Directory.GetParent(projectRoot)!.FullName;
            return Path.Combine(repoRoot, "regions", "na_hang", "bundle");
        }

        [Test]
        public void CompiledNaHangBundle_Has21Landmarks_Hydraulics_And_BridgeDeckClearance()
        {
            string bundleDir = GetNaHangBundleDir();
            string jsonPath = Path.Combine(bundleDir, "world_vectors.json");
            string rawPath = Path.Combine(bundleDir, "terrain_core.raw");

            Assert.IsTrue(File.Exists(jsonPath), $"Missing {jsonPath}");
            Assert.IsTrue(File.Exists(rawPath), $"Missing {rawPath}");

            WorldVectorsManifest manifest = JsonUtility.FromJson<WorldVectorsManifest>(File.ReadAllText(jsonPath));
            byte[] rawBytes = File.ReadAllBytes(rawPath);
            WorldHeightSampler sampler = new WorldHeightSampler(rawBytes, manifest);

            Assert.AreEqual(21, manifest.landmarks.Length);
            Assert.AreEqual(5, manifest.roads.Length);
            Assert.AreEqual(4, manifest.kinetic_corridors.Length);
            Assert.AreEqual(10, manifest.ecological_zones.Length);
            Assert.AreEqual(6, manifest.camera_presets.Length);

            // Physical hydraulic datum ordering: Dam Crest (96.5) > Reservoir (92.0) > Spillway Weir (89.5) > Tailrace (42.0)
            Assert.Greater(sampler.DamCrestY, sampler.ReservoirWaterY);
            Assert.Greater(sampler.ReservoirWaterY, sampler.SpillwayWeirY);
            Assert.Greater(sampler.SpillwayWeirY, sampler.TailraceWaterY);

            // Verify elevated bridge deck span samples above the Sông Gâm riverbed
            bool verifiedDeckSpan = false;
            foreach (RoadSplineManifest road in manifest.roads)
            {
                foreach (SplineKnot3D knot in road.knots)
                {
                    if (knot.on_deck)
                    {
                        float bedY = sampler.SampleTerrainHeight(knot.x, knot.z);
                        float walkY = sampler.SampleWalkableHeight(knot.x, knot.z);
                        if (walkY > bedY + 1.0f)
                        {
                            verifiedDeckSpan = true;
                            break;
                        }
                    }
                }
            }
            Assert.IsTrue(verifiedDeckSpan, "Expected at least one elevated road bridge deck knot above riverbed.");

            // Verify NW shoreline revetment + rock-cut collar mesh is grounded & free of synthetic NW green terrace lawns
            Mesh nwMesh = DamMasterpieceSynthesizer.BuildNwExcavationBenchesAndDividingMoleMesh(manifest, null, sampler);
            try
            {
                Assert.IsNotNull(nwMesh, "Expected non-null NW shoreline revetment mesh.");
                Assert.Greater(nwMesh.vertexCount, 100, "Expected grounded NW shoreline revetment geometry.");
                Vector3[] nwVerts = nwMesh.vertices;
                Color32[] nwCols = nwMesh.colors32;
                int syntheticGreenNwVerts = 0;
                for (int i = 0; i < nwVerts.Length; i++)
                {
                    // Synthetic bright-green terrace grass (#7db946) must never appear on the NW abutment!
                    if (nwCols != null && i < nwCols.Length && nwCols[i].g > nwCols[i].r + 25 && nwCols[i].g > nwCols[i].b + 25)
                    {
                        syntheticGreenNwVerts++;
                    }
                }
                Assert.AreEqual(0, syntheticGreenNwVerts, "Found unexpected synthetic bright-green lawn terrace vertices on NW spillway abutment.");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(nwMesh);
            }

            // Verify enlarged billowing broadleaf canopy silhouette (~1.75-1.95x wider world crowns)
            Mesh broadleafSample = InstancedBiomeRenderer.BuildBroadleafTreeVariantMesh(0);
            try
            {
                Assert.IsNotNull(broadleafSample);
                Assert.GreaterOrEqual(broadleafSample.bounds.size.x, 9.5f, "Expected wider billowing Chò chỉ umbrella canopy mesh.");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(broadleafSample);
            }

            // Verify reduced tree instance count (~40-50% fewer trees) & GPU vertex savings on Na Hang scatter map
            string genDir = Path.Combine(Application.dataPath, "_FreeGuy", "GeneratedBundle");
            string scatterPath = Path.Combine(genDir, "scatter_density.png");
            if (File.Exists(scatterPath))
            {
                Texture2D scatterTex = new Texture2D(2, 2, TextureFormat.RGBA32, mipChain: false, linear: true);
                GameObject go = new GameObject("BiomeMetricsTestHost");
                try
                {
                    ImageConversion.LoadImage(scatterTex, File.ReadAllBytes(scatterPath));
                    InstancedBiomeRenderer biome = go.AddComponent<InstancedBiomeRenderer>();
                    biome.BuildChunksFromScatterMap(scatterTex, sampler, manifest);
                    int totalTrees = biome.BroadleafInstanceCount + biome.HoaBanInstanceCount + biome.BambooInstanceCount;
                    Debug.Log($"[BIOME_METRICS] Broadleaf={biome.BroadleafInstanceCount} HoaBan={biome.HoaBanInstanceCount} Bamboo={biome.BambooInstanceCount} Karst={biome.KarstInstanceCount} TotalTrees={totalTrees} TreeLod0Verts={biome.TreeLod0VertexCount} TreeLod0Tris={biome.TreeLod0TriangleCount} TreeLod0DrawCalls={biome.TreeLod0DrawCallCount} TotalInst={biome.TotalInstanceCount}");
                    Assert.GreaterOrEqual(biome.BroadleafInstanceCount, 1200, "Expected lush broadleaf forest population.");
                    Assert.LessOrEqual(totalTrees, 2950, "Expected ~40-50% tree instance reduction from 4,723 baseline.");
                    Assert.LessOrEqual(biome.TreeLod0VertexCount, 3500000, "Expected substantial tree LOD0 GPU vertex reduction from 6.03M baseline.");
                }
                finally
                {
                    UnityEngine.Object.DestroyImmediate(go);
                    UnityEngine.Object.DestroyImmediate(scatterTex);
                }
            }
        }
    }
}
