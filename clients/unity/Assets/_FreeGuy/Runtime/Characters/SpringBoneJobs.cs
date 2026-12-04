using Unity.Burst;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;

namespace FreeGuy.Characters
{
    public struct SpringBoneState
    {
        public float3 WorldAnchor;
        public float3 TipPosition;
        public float3 TipVelocity;
        public float3 RestLocalDir;
        public float3 ColliderCenter;
        public float ColliderRadius;
        public float LengthM;
        public float Stiffness;
        public float Damping;
    }

    /// <summary>
    /// Burst-compiled secondary cloth & hair spring-bone solver (HeadscarfTail_0..1,
    /// SashTail_0..1, TunicHemFront, TunicHemBack, ApronHem_0..1).
    /// Includes coherent traveling wind gusts, locomotion velocity inertia, and sphere
    /// anti-clipping push-out with zero managed heap allocations per frame.
    /// </summary>
    [BurstCompile]
    public struct SpringBoneStepJob : IJobParallelFor
    {
        public NativeArray<SpringBoneState> Bones;
        public float DeltaTime;
        public float TimeSec;
        public float2 WindDirXZ;
        public float WindStrength;
        public float3 CharacterVelocity;

        public void Execute(int index)
        {
            SpringBoneState state = Bones[index];
            float len = math.max(0.05f, state.LengthM);
            float dt = math.clamp(DeltaTime, 0.0f, 0.05f);

            float3 restDir = math.lengthsq(state.RestLocalDir) > 1e-4f
                ? math.normalize(state.RestLocalDir)
                : new float3(0f, -1f, 0f);
            float3 restTarget = state.WorldAnchor + restDir * len;

            // Coherent traveling wind gust matching GhibliLighting.hlsl
            float2 d = math.normalizesafe(WindDirXZ, new float2(0.82f, 0.57f));
            float along = state.WorldAnchor.x * d.x + state.WorldAnchor.z * d.y;
            float across = -state.WorldAnchor.x * d.y + state.WorldAnchor.z * d.x;
            float warp = math.sin(across * 0.026f + TimeSec * 0.42f) * 1.35f;
            float primary = math.sin(along * 0.038f - TimeSec * 1.65f + warp);
            float secondary = math.sin(along * 0.089f - TimeSec * 2.75f + across * 0.034f);
            float env = math.saturate(0.5f + 0.5f * (primary * 0.62f + secondary * 0.38f));
            float gust = (0.18f + 0.82f * env * env * (3.0f - 2.0f * env)) * math.max(0.05f, WindStrength);

            float3 windOffset = new float3(d.x, 0.12f, d.y) * (gust * len * 0.45f);
            float3 inertiaOffset = -CharacterVelocity * (len * 0.18f);
            float3 goal = restTarget + windOffset + inertiaOffset;

            float3 disp = goal - state.TipPosition;
            float3 accel = disp * state.Stiffness - state.TipVelocity * state.Damping;
            state.TipVelocity += accel * dt;
            state.TipPosition += state.TipVelocity * dt;

            // Sphere anti-clipping push-out against swinging thighs / torso
            if (state.ColliderRadius > 1e-4f)
            {
                float3 fromCol = state.TipPosition - state.ColliderCenter;
                float colDist = math.length(fromCol);
                if (colDist < state.ColliderRadius)
                {
                    float3 pushDir = colDist > 1e-4f ? (fromCol / colDist) : new float3(0f, 0f, 1f);
                    state.TipPosition = state.ColliderCenter + pushDir * state.ColliderRadius;
                }
            }

            // Enforce inextensible tether length from anchor
            float3 rel = state.TipPosition - state.WorldAnchor;
            float dist = math.length(rel);
            if (dist > 1e-4f)
            {
                state.TipPosition = state.WorldAnchor + (rel / dist) * len;
            }

            Bones[index] = state;
        }
    }
}
