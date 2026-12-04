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

        public float WorldWidthM => _worldWidthM;
        public float WorldDepthM => _worldDepthM;
        public float DamCrestY => _hydraulics.dam_crest_y;
        public float ReservoirWaterY => _hydraulics.reservoir_water_y;
        public float SpillwayWeirY => _hydraulics.spillway_weir_y;
        public float TailraceWaterY => _hydraulics.tailrace_water_y;

        public WorldHeightSampler(byte[] raw16LeBytes, WorldVectorsManifest manifest)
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
        /// Returns walkable height including elevated bridge decks (e.g., Sông Gâm Highway Bridge).
        /// </summary>
        public float SampleWalkableHeight(float wx, float wz)
        {
            float baseY = SampleTerrainHeight(wx, wz);
            for (int r = 0; r < _roads.Length; r++)
            {
                RoadSplineManifest road = _roads[r];
                SplineKnot3D[] knots = road.knots;
                if (knots == null || knots.Length < 2)
                {
                    continue;
                }

                float halfDeckW = road.width_m * 0.65f;
                float halfDeckWSq = halfDeckW * halfDeckW;
                for (int i = 0; i < knots.Length - 1; i++)
                {
                    if (!knots[i].on_deck && !knots[i + 1].on_deck)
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
                    if (dx * dx + dz * dz <= halfDeckWSq)
                    {
                        float deckY = Mathf.Lerp(knots[i].y, knots[i + 1].y, t);
                        if (deckY > baseY)
                        {
                            baseY = deckY;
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

        public bool IsUpstreamOfDam(float wx, float wz)
        {
            // NW-SE CFRD dam axis separates NE reservoir (+X, +Z) from SW tailrace/valley
            return (wx * 0.76f + wz * 0.65f) > 105.0f;
        }

        public float SampleWaterSurfaceY(float wx, float wz)
        {
            return IsUpstreamOfDam(wx, wz) ? _hydraulics.reservoir_water_y : _hydraulics.tailrace_water_y;
        }
    }
}
