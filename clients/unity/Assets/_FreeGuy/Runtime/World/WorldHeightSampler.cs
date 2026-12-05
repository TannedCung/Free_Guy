using System;
using UnityEngine;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-allocation bilinear height, normal, road-deck, and hydraulic sampler
    /// backed by compiled 16-bit little-endian terrain_core.raw (513x513) and world_vectors.json.
    /// </summary>
    public sealed class WorldHeightSampler
    {
        private readonly ushort[] _heights;
        private readonly int _res;
        private readonly float _worldWidthM;
        private readonly float _worldDepthM;
        private readonly float _elevMinM;
        private readonly float _elevSpanM;
        private readonly HydraulicDatumManifest _hydraulics;
        private readonly RoadSplineManifest[] _roads;
        private readonly Vector2[] _damWaterproofPolylineXZ;

        // Canonical Na Hang dam waterproof barrier polyline in Unity LH XZ (+X East, +Z North),
        // matching packages/regions/na_hang/bundle/world_vectors.json (0 B GC fallback when JSON polyline is not passed).
        private static readonly Vector2[] DefaultNaHangDamWaterproofPolylineXZ =
        {
            new Vector2(-156.38f,  223.65f),
            new Vector2(-140.30f,  214.40f),
            new Vector2(-106.44f,  164.44f),
            new Vector2( -74.08f,  136.52f),
            new Vector2( -49.97f,  120.38f),
            new Vector2(  17.10f,   94.38f),
            new Vector2(  85.26f,   98.15f),
            new Vector2( 129.13f,   77.63f),
            new Vector2( 160.60f,   28.18f),
            new Vector2( 221.72f,  -67.01f),
            new Vector2( 283.10f, -166.22f),
            new Vector2( 334.46f, -249.59f),
            new Vector2( 370.74f, -305.76f)
        };

        public float WorldWidthM => _worldWidthM;
        public float WorldDepthM => _worldDepthM;
        public float DamCrestY => _hydraulics.dam_crest_y;
        public float ReservoirWaterY => _hydraulics.reservoir_water_y;
        public float SpillwayWeirY => _hydraulics.spillway_weir_y;
        public float TailraceWaterY => _hydraulics.tailrace_water_y;

        public WorldHeightSampler(
            byte[] raw16LeBytes,
            WorldVectorsManifest manifest,
            Vector2[] damWaterproofPolylineXZ = null)
        {
            if (manifest == null)
            {
                throw new ArgumentNullException(nameof(manifest));
            }

            _res = Mathf.Max(2, manifest.meta.core_heightmap_res);
            _worldWidthM = Mathf.Max(1f, manifest.meta.world_width_m);
            _worldDepthM = Mathf.Max(1f, manifest.meta.world_depth_m);
            _elevMinM = manifest.meta.elev_min_m;
            _elevSpanM = Mathf.Max(0.01f, manifest.meta.elev_span_m);
            _hydraulics = manifest.hydraulics ?? new HydraulicDatumManifest();
            _roads = manifest.roads ?? Array.Empty<RoadSplineManifest>();

            if (damWaterproofPolylineXZ != null && damWaterproofPolylineXZ.Length >= 2)
            {
                _damWaterproofPolylineXZ = damWaterproofPolylineXZ;
            }
            else if (manifest.meta == null
                || string.IsNullOrEmpty(manifest.meta.slug)
                || string.Equals(manifest.meta.slug, "na_hang", StringComparison.OrdinalIgnoreCase))
            {
                _damWaterproofPolylineXZ = DefaultNaHangDamWaterproofPolylineXZ;
            }
            else
            {
                _damWaterproofPolylineXZ = Array.Empty<Vector2>();
            }

            int expectedSamples = _res * _res;
            _heights = new ushort[expectedSamples];
            if (raw16LeBytes != null && raw16LeBytes.Length >= expectedSamples * 2)
            {
                Buffer.BlockCopy(raw16LeBytes, 0, _heights, 0, expectedSamples * 2);
            }
        }

        public float SampleTerrainHeight(float wx, float wz)
        {
            if (_heights.Length == 0)
            {
                return _hydraulics.tailrace_water_y;
            }

            float u = Mathf.Clamp01((wx + _worldWidthM * 0.5f) / _worldWidthM) * (_res - 1);
            float v = Mathf.Clamp01((wz + _worldDepthM * 0.5f) / _worldDepthM) * (_res - 1);

            int c0 = Mathf.Clamp((int)u, 0, _res - 2);
            int r0 = Mathf.Clamp((int)v, 0, _res - 2);
            float fu = u - c0;
            float fv = v - r0;

            float h00 = _heights[r0 * _res + c0] / 65535.0f;
            float h10 = _heights[r0 * _res + (c0 + 1)] / 65535.0f;
            float h01 = _heights[(r0 + 1) * _res + c0] / 65535.0f;
            float h11 = _heights[(r0 + 1) * _res + (c0 + 1)] / 65535.0f;

            float h0 = Mathf.Lerp(h00, h10, fu);
            float h1 = Mathf.Lerp(h01, h11, fu);
            float norm = Mathf.Lerp(h0, h1, fv);
            return _elevMinM + norm * _elevSpanM;
        }

        /// <summary>
        /// Returns walkable height including elevated bridge decks (e.g., Sông Gâm Highway Bridge)
        /// and the 96.5m dam crest roadway cap, matching Sim V2 spatial_world.py (flat_half_w + 0.5m).
        /// </summary>
        public float SampleWalkableHeight(float wx, float wz)
        {
            float baseY = SampleTerrainHeight(wx, wz);
            float damCrestY = _hydraulics.dam_crest_y;

            for (int r = 0; r < _roads.Length; r++)
            {
                RoadSplineManifest road = _roads[r];
                SplineKnot3D[] knots = road.knots;
                if (knots == null || knots.Length < 2)
                {
                    continue;
                }

                bool isDamCrestRoad = string.Equals(road.id, "dam_crest_road", StringComparison.OrdinalIgnoreCase);
                float flatHalfW = road.flat_half_w > 0.1f ? road.flat_half_w : road.width_m * 0.5f;
                float halfBand = flatHalfW + 0.5f;
                float halfBandSq = halfBand * halfBand;

                for (int i = 0; i < knots.Length - 1; i++)
                {
                    bool segOnDeck = knots[i].on_deck || knots[i + 1].on_deck;
                    if (!segOnDeck && !isDamCrestRoad)
                    {
                        continue;
                    }

                    float ax = knots[i].x;
                    float az = knots[i].z;
                    float bx = knots[i + 1].x;
                    float bz = knots[i + 1].z;
                    float abx = bx - ax;
                    float abz = bz - az;
                    float lenSq = Mathf.Max(1e-5f, abx * abx + abz * abz);
                    float t = Mathf.Clamp01(((wx - ax) * abx + (wz - az) * abz) / lenSq);
                    float px = ax + abx * t;
                    float pz = az + abz * t;
                    float dx = wx - px;
                    float dz = wz - pz;
                    if (dx * dx + dz * dz <= halfBandSq)
                    {
                        float roadY = Mathf.Lerp(knots[i].y, knots[i + 1].y, t);
                        if (segOnDeck)
                        {
                            if (roadY > baseY)
                            {
                                baseY = roadY;
                            }
                        }
                        else if (isDamCrestRoad && Mathf.Abs(roadY - damCrestY) <= 0.35f && roadY > baseY)
                        {
                            baseY = roadY;
                        }
                    }
                }
            }
            return baseY;
        }

        public Vector3 SampleTerrainNormal(float wx, float wz, float eps = 1.5f)
        {
            float hL = SampleTerrainHeight(wx - eps, wz);
            float hR = SampleTerrainHeight(wx + eps, wz);
            float hD = SampleTerrainHeight(wx, wz - eps);
            float hU = SampleTerrainHeight(wx, wz + eps);
            return new Vector3(hL - hR, 2.0f * eps, hD - hU).normalized;
        }

        /// <summary>
        /// Zero-GC exact signed distance from a NW-to-SE Unity LH XZ dam waterproof polyline.
        /// Positive = NE upstream reservoir side; negative = SW downstream tailrace/valley side.
        /// First and last segments extend outward as rays so outer-valley &amp; Hào Nam Cove queries stay exact.
        /// </summary>
        public static float SignedUpstreamDistFromPolyline(float wx, float wz, Vector2[] polylineXZ)
        {
            if (polylineXZ == null || polylineXZ.Length < 2)
            {
                return (wx * 0.76f + wz * 0.65f) - 105.0f;
            }

            int n = polylineXZ.Length;
            float bestDistSq = float.MaxValue;
            float bestSigned = 0f;

            for (int i = 0; i < n - 1; i++)
            {
                Vector2 a = polylineXZ[i];
                Vector2 b = polylineXZ[i + 1];
                float dx = b.x - a.x;
                float dz = b.y - a.y;
                float lenSq = dx * dx + dz * dz;
                if (lenSq < 1e-6f)
                {
                    continue;
                }

                float t = ((wx - a.x) * dx + (wz - a.y) * dz) / lenSq;
                if (i == 0)
                {
                    if (t > 1f) t = 1f;
                }
                else if (i == n - 2)
                {
                    if (t < 0f) t = 0f;
                }
                else
                {
                    t = Mathf.Clamp01(t);
                }

                float qx = a.x + dx * t;
                float qz = a.y + dz * t;
                float ex = wx - qx;
                float ez = wz - qz;
                float dSq = ex * ex + ez * ez;
                if (dSq < bestDistSq)
                {
                    bestDistSq = dSq;
                    float invLen = 1.0f / Mathf.Sqrt(lenSq);
                    // NW->SE tangent (dx>0, dz<0): +90 deg CCW normal (-dz, dx) points NE (upstream reservoir)
                    bestSigned = (ex * (-dz) + ez * dx) * invLen;
                }
            }

            return bestSigned;
        }

        public bool IsUpstreamOfDam(float wx, float wz)
        {
            if (_damWaterproofPolylineXZ != null && _damWaterproofPolylineXZ.Length >= 2)
            {
                return SignedUpstreamDistFromPolyline(wx, wz, _damWaterproofPolylineXZ) >= 0.0f;
            }
            return (wx * 0.76f + wz * 0.65f) > 105.0f;
        }

        public float SampleWaterSurfaceY(float wx, float wz)
        {
            return IsUpstreamOfDam(wx, wz) ? _hydraulics.reservoir_water_y : _hydraulics.tailrace_water_y;
        }
    }
}
