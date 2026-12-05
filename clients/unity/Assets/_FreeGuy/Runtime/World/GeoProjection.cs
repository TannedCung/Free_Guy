using System;
using UnityEngine;

namespace FreeGuy.World
{
    /// <summary>
    /// Exact C# port of tools/gis_to_unity/projection.py (GeoProjector).
    /// Maps WGS84 (lat, lon) <-> Real Metric ENU (rx East, rz North)
    /// <-> Left-handed Unity World XZ (+X East, +Z North)
    /// <-> Legacy Reverie 2D Tiles [0..139, 0..99].
    /// Pure value-type math — zero heap allocations.
    /// </summary>
    public readonly struct GeoProjector
    {
        public const int TileGridWidth = 140;
        public const int TileGridHeight = 100;

        public readonly double CenterLat;
        public readonly double CenterLon;
        public readonly double MetersPerDegLat;
        public readonly double MetersPerDegLon;
        public readonly float WorldWidthM;
        public readonly float WorldDepthM;
        public readonly bool UseTanhWarp;
        public readonly WarpAxisSpec WarpX;
        public readonly WarpAxisSpec WarpZ;

        public GeoProjector(RegionMetaManifest meta)
        {
            if (meta == null)
            {
                CenterLat = 22.360805;
                CenterLon = 105.396820;
                MetersPerDegLat = 110574.0;
                MetersPerDegLon = 111320.0 * Math.Cos(CenterLat * Math.PI / 180.0);
                WorldWidthM = 1440.0f;
                WorldDepthM = 1120.0f;
                UseTanhWarp = true;
                WarpX = WarpAxisSpec.DefaultX;
                WarpZ = WarpAxisSpec.DefaultZ;
                return;
            }

            CenterLat = meta.center_lat;
            CenterLon = meta.center_lon;
            MetersPerDegLat = meta.m_per_deg_lat > 1.0 ? meta.m_per_deg_lat : 110574.0;
            MetersPerDegLon = meta.m_per_deg_lon > 1.0
                ? meta.m_per_deg_lon
                : 111320.0 * Math.Cos(meta.center_lat * Math.PI / 180.0);
            WorldWidthM = meta.world_width_m > 1f ? meta.world_width_m : 1440.0f;
            WorldDepthM = meta.world_depth_m > 1f ? meta.world_depth_m : 1120.0f;
            UseTanhWarp = meta.projection_mode != "metric_1to1" && meta.projection_mode != "metric_1_to_1";
            WarpX = meta.warp_x.knee_m > 1f ? meta.warp_x : WarpAxisSpec.DefaultX;
            WarpZ = meta.warp_z.knee_m > 1f ? meta.warp_z : WarpAxisSpec.DefaultZ;
        }

        public static GeoProjector CreateDefaultNaHang() => new GeoProjector(null);

        public static float WarpAxisForward(float r, in WarpAxisSpec cfg)
        {
            double d = r - cfg.rc;
            double k = Math.Max(1e-6, cfg.knee_m);
            double warped = cfg.s_outer * d + (cfg.s_inner - cfg.s_outer) * k * Math.Tanh(d / k) + cfg.offset_m;
            return (float)warped;
        }

        public static float WarpAxisInverse(float w, in WarpAxisSpec cfg)
        {
            double target = w - cfg.offset_m;
            double k = Math.Max(1e-6, cfg.knee_m);
            double d = target / Math.Max(0.15, (cfg.s_inner + cfg.s_outer) * 0.5);

            for (int iter = 0; iter < 14; iter++)
            {
                double th = Math.Tanh(d / k);
                double sech2 = 1.0 - th * th;
                double f = cfg.s_outer * d + (cfg.s_inner - cfg.s_outer) * k * th - target;
                double df = Math.Max(1e-6, cfg.s_outer + (cfg.s_inner - cfg.s_outer) * sech2);
                double step = f / df;
                d -= step;
                if (Math.Abs(step) < 1e-7)
                {
                    break;
                }
            }

            return (float)(cfg.rc + d);
        }

        public Vector2 LatLonToRealMeters(double lat, double lon)
        {
            float rx = (float)((lon - CenterLon) * MetersPerDegLon);
            float rz = (float)((lat - CenterLat) * MetersPerDegLat);
            return new Vector2(rx, rz);
        }

        public void RealMetersToLatLon(float rx, float rz, out double lat, out double lon)
        {
            lat = CenterLat + rz / MetersPerDegLat;
            lon = CenterLon + rx / MetersPerDegLon;
        }

        public Vector2 RealMetersToUnityXZ(float rx, float rz)
        {
            if (!UseTanhWarp)
            {
                return new Vector2(rx, rz);
            }
            return new Vector2(WarpAxisForward(rx, in WarpX), WarpAxisForward(rz, in WarpZ));
        }

        public Vector2 UnityXZToRealMeters(float wx, float wz)
        {
            if (!UseTanhWarp)
            {
                return new Vector2(wx, wz);
            }
            return new Vector2(WarpAxisInverse(wx, in WarpX), WarpAxisInverse(wz, in WarpZ));
        }

        public Vector2 LatLonToUnityXZ(double lat, double lon)
        {
            Vector2 real = LatLonToRealMeters(lat, lon);
            return RealMetersToUnityXZ(real.x, real.y);
        }

        public void UnityXZToLatLon(float wx, float wz, out double lat, out double lon)
        {
            Vector2 real = UnityXZToRealMeters(wx, wz);
            RealMetersToLatLon(real.x, real.y, out lat, out lon);
        }

        /// <summary>
        /// Maps Unity XZ (+X East, +Z North) to Reverie 2D tile [0..139, 0..99] where tileY=0 is North (+Z).
        /// </summary>
        public Vector2Int UnityXZToReverieTile(float wx, float wz)
        {
            float halfW = WorldWidthM * 0.5f;
            float halfD = WorldDepthM * 0.5f;
            float u = Mathf.Clamp01((wx + halfW) / WorldWidthM);
            float vSouth = Mathf.Clamp01((halfD - wz) / WorldDepthM);
            int tx = Mathf.Clamp(Mathf.RoundToInt(u * (TileGridWidth - 1)), 0, TileGridWidth - 1);
            int ty = Mathf.Clamp(Mathf.RoundToInt(vSouth * (TileGridHeight - 1)), 0, TileGridHeight - 1);
            return new Vector2Int(tx, ty);
        }

        public Vector2 ReverieTileToUnityXZ(int tileX, int tileY)
        {
            int cx = Mathf.Clamp(tileX, 0, TileGridWidth - 1);
            int cy = Mathf.Clamp(tileY, 0, TileGridHeight - 1);
            float u = cx / (float)(TileGridWidth - 1);
            float vSouth = cy / (float)(TileGridHeight - 1);
            float wx = -WorldWidthM * 0.5f + u * WorldWidthM;
            float wz = WorldDepthM * 0.5f - vSouth * WorldDepthM;
            return new Vector2(wx, wz);
        }

        /// <summary>
        /// Converts legacy right-handed Three.js (x3 East, z3 South) into left-handed Unity (x East, z North).
        /// </summary>
        public static Vector2 ThreeRhToUnityLhXZ(float x3, float z3) => new Vector2(x3, -z3);

        /// <summary>
        /// Converts legacy Three.js yaw (atan2(dx, dz_south)) into left-handed Unity yaw (atan2(dx, dz_north)).
        /// </summary>
        public static float ThreeRhYawToUnityLhYaw(float yaw3Rad)
        {
            float dx = Mathf.Sin(yaw3Rad);
            float dzNorth = -Mathf.Cos(yaw3Rad);
            return Mathf.Atan2(dx, dzNorth);
        }
    }
}
