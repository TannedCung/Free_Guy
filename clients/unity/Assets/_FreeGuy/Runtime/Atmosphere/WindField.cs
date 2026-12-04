using UnityEngine;

namespace FreeGuy.Atmosphere
{
    /// <summary>
    /// CPU mirror of SampleTravelingWindGust in GhibliLighting.hlsl so moored boats,
    /// banners, lanterns, and Burst cloth spring-bones move in exact phase with GPU foliage.
    /// Pure scalar math — zero heap allocations.
    /// </summary>
    public static class WindField
    {
        public static float SampleTravelingWindGust(
            float x,
            float z,
            float timeSec,
            float windDirX = 0.82f,
            float windDirZ = 0.57f,
            float windStrength = 0.42f)
        {
            float dirLen = Mathf.Sqrt(windDirX * windDirX + windDirZ * windDirZ);
            if (dirLen < 0.0001f)
            {
                dirLen = 1.0f;
            }
            float dx = windDirX / dirLen;
            float dz = windDirZ / dirLen;

            float along = x * dx + z * dz;
            float across = -x * dz + z * dx;

            float warp = Mathf.Sin(across * 0.026f + timeSec * 0.42f) * 1.35f;
            float primaryWave = Mathf.Sin(along * 0.038f - timeSec * 1.65f + warp);
            float secondaryWave = Mathf.Sin(along * 0.089f - timeSec * 2.75f + across * 0.034f);
            float microFlutter = Mathf.Sin(along * 0.22f - timeSec * 4.4f + across * 0.17f);

            float rawEnv = Mathf.Clamp01(0.5f + 0.5f * (primaryWave * 0.62f + secondaryWave * 0.38f));
            float gustSwell = rawEnv * rawEnv * (3.0f - 2.0f * rawEnv);
            float strengthScale = Mathf.Max(0.05f, windStrength);

            return (0.18f + 0.82f * gustSwell + 0.14f * microFlutter * gustSwell) * strengthScale;
        }
    }
}
