using System;
using FreeGuy.Atmosphere;
using FreeGuy.Characters;
using FreeGuy.Simulation;
using FreeGuy.World;
using NUnit.Framework;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;
using UnityEngine;

namespace FreeGuy.Tests.EditMode
{
    public sealed class ZeroGCAllocationTests
    {
        [Test]
        public void HotLoopSystems_Run120Frames_WithZeroManagedHeapAllocations()
        {
            GameObject go = new GameObject("CorridorTestHost");
            NativeArray<SpringBoneState> springBones = new NativeArray<SpringBoneState>(8, Allocator.TempJob);
            for (int i = 0; i < springBones.Length; i++)
            {
                springBones[i] = new SpringBoneState
                {
                    WorldAnchor = new float3(i * 2.0f, 1.5f, 0f),
                    TipPosition = new float3(i * 2.0f, 1.2f, 0f),
                    TipVelocity = float3.zero,
                    LengthM = 0.28f,
                    Stiffness = 48.0f,
                    Damping = 6.0f
                };
            }

            try
            {
                KineticCorridorSystem sys = go.AddComponent<KineticCorridorSystem>();
                sys.InitializeCorridors(new[]
                {
                    new KineticCorridorManifest
                    {
                        id = "corridor_test_scooters",
                        closed = true,
                        lane_offset_m = 1.5f,
                        default_speed_mps = 6.0f,
                        knots = new[]
                        {
                            new SplineKnot3D { x = 0f, y = 50f, z = 0f },
                            new SplineKnot3D { x = 40f, y = 50f, z = 0f },
                            new SplineKnot3D { x = 40f, y = 50f, z = 40f },
                            new SplineKnot3D { x = 0f, y = 50f, z = 40f }
                        }
                    }
                }, scooterPrefab: null, boatPrefab: null);

                // Warm up JIT
                sys.StepSimulation(0.016f, 1.0f);
                _ = WindField.SampleTravelingWindGust(12f, -18f, 1.0f);

                long beforeBytes = GC.GetAllocatedBytesForCurrentThread();
                float gustAcc = 0f;
                for (int frame = 0; frame < 120; frame++)
                {
                    float t = frame * 0.016f;
                    sys.StepSimulation(0.016f, t);
                    gustAcc += WindField.SampleTravelingWindGust(24.0f, -16.0f, t);

                    SpringBoneStepJob job = new SpringBoneStepJob
                    {
                        Bones = springBones,
                        DeltaTime = 0.016f,
                        TimeSec = t,
                        WindDirXZ = new float2(0.82f, 0.57f),
                        WindStrength = 0.42f
                    };
                    job.Run(springBones.Length);
                }
                long afterBytes = GC.GetAllocatedBytesForCurrentThread();

                Assert.Greater(gustAcc, 0f);
                Assert.LessOrEqual(afterBytes - beforeBytes, 0L, "Expected 0 B managed heap allocation in hot per-frame loops.");
            }
            finally
            {
                springBones.Dispose();
                UnityEngine.Object.DestroyImmediate(go);
            }
        }
    }
}
