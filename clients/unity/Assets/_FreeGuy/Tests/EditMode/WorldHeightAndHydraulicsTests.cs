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
        }
    }
}
