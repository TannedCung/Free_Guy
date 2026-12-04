using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// Clean-topology procedural Studio Ghibli / Kazuo Oga mesh builder.
    /// Guarantees 100% outward Unity left-handed front-face winding (normal = Vector3.Cross(v1 - v0, v2 - v0)).
    /// Packs sRGB Color32 pigments (alpha &lt; 255 encodes nocturnal warm lantern/window glow on GhibliGouacheLit;
    /// alpha encodes crown ambient occlusion on GhibliFoliageInstanced; r/a encode aeration/opacity on GhibliSpillwayFoam).
    /// </summary>
    public sealed class GhibliMeshBuilder
    {
        private readonly List<Vector3> _verts = new List<Vector3>(16384);
        private readonly List<Vector3> _norms = new List<Vector3>(16384);
        private readonly List<Vector2> _uvs = new List<Vector2>(16384);
        private readonly List<Color32> _cols = new List<Color32>(16384);
        private readonly List<int> _tris = new List<int>(32768);

        public int VertexCount => _verts.Count;
        public int TriangleCount => _tris.Count / 3;

        public void Clear()
        {
            _verts.Clear();
            _norms.Clear();
            _uvs.Clear();
            _cols.Clear();
            _tris.Clear();
        }

        public static Color32 Hex(string hex, byte nightGlow = 0)
        {
            if (ColorUtility.TryParseHtmlString(hex, out Color c))
            {
                byte a = (byte)Mathf.Clamp(255 - nightGlow, 0, 255);
                return new Color32(
                    (byte)Mathf.RoundToInt(c.r * 255f),
                    (byte)Mathf.RoundToInt(c.g * 255f),
                    (byte)Mathf.RoundToInt(c.b * 255f),
                    a);
            }
            return new Color32(210, 205, 192, (byte)(255 - nightGlow));
        }

        public static Color32 ScaleRgb(Color32 c, float factor)
        {
            return new Color32(
                (byte)Mathf.Clamp(Mathf.RoundToInt(c.r * factor), 0, 255),
                (byte)Mathf.Clamp(Mathf.RoundToInt(c.g * factor), 0, 255),
                (byte)Mathf.Clamp(Mathf.RoundToInt(c.b * factor), 0, 255),
                c.a);
        }

        /// <summary>
        /// Adds quad (p0, p1, p2, p3) with outward normal = Cross(p1 - p0, p2 - p0).
        /// If expectedOutwardDir is provided and opposes Cross(p1 - p0, p2 - p0), flips winding automatically.
        /// </summary>
        public void AddQuad(
            Vector3 p0,
            Vector3 p1,
            Vector3 p2,
            Vector3 p3,
            Color32 color,
            Vector3? expectedOutwardDir = null,
            Vector2 uvMeta = default)
        {
            AddRibbonQuad(p0, p1, p2, p3, color, color, color, color, uvMeta, uvMeta, uvMeta, uvMeta, expectedOutwardDir);
        }

        /// <summary>
        /// Adds a quad with per-vertex colors and per-vertex UVs while guaranteeing outward left-handed winding.
        /// </summary>
        public void AddRibbonQuad(
            Vector3 p0,
            Vector3 p1,
            Vector3 p2,
            Vector3 p3,
            Color32 c0,
            Color32 c1,
            Color32 c2,
            Color32 c3,
            Vector2 uv0,
            Vector2 uv1,
            Vector2 uv2,
            Vector2 uv3,
            Vector3? expectedOutwardDir = null)
        {
            Vector3 n1 = Vector3.Cross(p1 - p0, p2 - p0);
            Vector3 n2 = Vector3.Cross(p2 - p0, p3 - p0);
            if (expectedOutwardDir.HasValue
                && expectedOutwardDir.Value.sqrMagnitude > 1e-8f
                && n1.sqrMagnitude > 1e-9f
                && n2.sqrMagnitude > 1e-9f
                && (Vector3.Dot(n1, expectedOutwardDir.Value) < 0f) != (Vector3.Dot(n2, expectedOutwardDir.Value) < 0f))
            {
                // Warped or folded quad across a tight bend: emit two independently outward-oriented triangles!
                AddShadedTri(p0, p1, p2, c0, c1, c2, uv0, uv1, uv2, expectedOutwardDir);
                AddShadedTri(p0, p2, p3, c0, c2, c3, uv0, uv2, uv3, expectedOutwardDir);
                return;
            }

            Vector3 n = n1 + n2;
            if (n.sqrMagnitude < 1e-8f)
            {
                n = n1.sqrMagnitude >= n2.sqrMagnitude ? n1 : n2;
            }
            if (n.sqrMagnitude < 1e-8f)
            {
                return;
            }
            n.Normalize();

            bool flip = expectedOutwardDir.HasValue
                && expectedOutwardDir.Value.sqrMagnitude > 1e-8f
                && Vector3.Dot(n, expectedOutwardDir.Value) < 0f;
            if (flip)
            {
                n = -n;
            }

            int b = _verts.Count;
            _verts.Add(p0); _verts.Add(p1); _verts.Add(p2); _verts.Add(p3);
            _norms.Add(n);  _norms.Add(n);  _norms.Add(n);  _norms.Add(n);
            _uvs.Add(uv0);  _uvs.Add(uv1);  _uvs.Add(uv2);  _uvs.Add(uv3);
            _cols.Add(c0);  _cols.Add(c1);  _cols.Add(c2);  _cols.Add(c3);

            if (!flip)
            {
                _tris.Add(b); _tris.Add(b + 1); _tris.Add(b + 2);
                _tris.Add(b); _tris.Add(b + 2); _tris.Add(b + 3);
            }
            else
            {
                _tris.Add(b); _tris.Add(b + 3); _tris.Add(b + 2);
                _tris.Add(b); _tris.Add(b + 2); _tris.Add(b + 1);
            }
        }

        public void AddTri(
            Vector3 p0,
            Vector3 p1,
            Vector3 p2,
            Color32 color,
            Vector3? expectedOutwardDir = null,
            Vector2 uvMeta = default)
        {
            AddShadedTri(p0, p1, p2, color, color, color, uvMeta, uvMeta, uvMeta, expectedOutwardDir);
        }

        public void AddShadedTri(
            Vector3 p0,
            Vector3 p1,
            Vector3 p2,
            Color32 c0,
            Color32 c1,
            Color32 c2,
            Vector2 uv0,
            Vector2 uv1,
            Vector2 uv2,
            Vector3? expectedOutwardDir = null)
        {
            Vector3 n = Vector3.Cross(p1 - p0, p2 - p0);
            if (n.sqrMagnitude < 1e-9f)
            {
                return;
            }
            n.Normalize();

            bool flip = expectedOutwardDir.HasValue
                && expectedOutwardDir.Value.sqrMagnitude > 1e-8f
                && Vector3.Dot(n, expectedOutwardDir.Value) < 0f;
            if (flip)
            {
                n = -n;
            }

            int b = _verts.Count;
            _verts.Add(p0); _verts.Add(p1); _verts.Add(p2);
            _norms.Add(n);  _norms.Add(n);  _norms.Add(n);
            _uvs.Add(uv0);  _uvs.Add(uv1);  _uvs.Add(uv2);
            _cols.Add(c0);  _cols.Add(c1);  _cols.Add(c2);

            if (!flip)
            {
                _tris.Add(b); _tris.Add(b + 1); _tris.Add(b + 2);
            }
            else
            {
                _tris.Add(b); _tris.Add(b + 2); _tris.Add(b + 1);
            }
        }

        public void AddBox(Vector3 center, Vector3 size, Color32 color, Quaternion? rot = null, Vector2 uvMeta = default)
        {
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 h = size * 0.5f;
            Vector3 V(float sx, float sy, float sz) => center + q * new Vector3(sx * h.x, sy * h.y, sz * h.z);

            Vector3 p000 = V(-1, -1, -1), p100 = V(1, -1, -1), p110 = V(1, 1, -1), p010 = V(-1, 1, -1);
            Vector3 p001 = V(-1, -1,  1), p101 = V(1, -1,  1), p111 = V(1, 1,  1), p011 = V(-1, 1,  1);

            AddQuad(p001, p101, p111, p011, color, q * Vector3.forward, uvMeta);
            AddQuad(p100, p000, p010, p110, color, q * Vector3.back, uvMeta);
            AddQuad(p101, p100, p110, p111, color, q * Vector3.right, uvMeta);
            AddQuad(p000, p001, p011, p010, color, q * Vector3.left, uvMeta);
            AddQuad(p011, p111, p110, p010, color, q * Vector3.up, uvMeta);
            AddQuad(p000, p100, p101, p001, color, q * Vector3.down, uvMeta);
        }

        /// <summary>
        /// Battered trapezoidal frustum prism (sloped-prism / lofted-embankment) with vertical gouache shading gradient.
        /// For height &gt; 0, horizontal outward vectors (forward/back/right/left) have strictly positive dot product with true sloped face normals.
        /// </summary>
        public void AddFrustumBox(
            Vector3 baseCenter,
            Vector2 bottomSizeXZ,
            Vector2 topSizeXZ,
            float height,
            Color32 bottomColor,
            Color32 topColor,
            Quaternion? rot = null,
            Vector2 topOffsetXZ = default,
            bool capTop = true,
            bool capBottom = false,
            Vector2 uvMeta = default)
        {
            if (height <= 1e-4f) return;
            Quaternion q = rot ?? Quaternion.identity;
            float bx = Mathf.Max(0.002f, bottomSizeXZ.x * 0.5f);
            float bz = Mathf.Max(0.002f, bottomSizeXZ.y * 0.5f);
            float tx = Mathf.Max(0.002f, topSizeXZ.x * 0.5f);
            float tz = Mathf.Max(0.002f, topSizeXZ.y * 0.5f);

            Vector3 B(float sx, float sz) => baseCenter + q * new Vector3(sx * bx, 0f, sz * bz);
            Vector3 T(float sx, float sz) => baseCenter + q * new Vector3(topOffsetXZ.x + sx * tx, height, topOffsetXZ.y + sz * tz);

            Vector3 b00 = B(-1f, -1f), b10 = B(1f, -1f), b11 = B(1f, 1f), b01 = B(-1f, 1f);
            Vector3 t00 = T(-1f, -1f), t10 = T(1f, -1f), t11 = T(1f, 1f), t01 = T(-1f, 1f);

            AddRibbonQuad(b01, b11, t11, t01, bottomColor, bottomColor, topColor, topColor, uvMeta, uvMeta, uvMeta, uvMeta, q * Vector3.forward);
            AddRibbonQuad(b10, b00, t00, t10, bottomColor, bottomColor, topColor, topColor, uvMeta, uvMeta, uvMeta, uvMeta, q * Vector3.back);
            AddRibbonQuad(b11, b10, t10, t11, bottomColor, bottomColor, topColor, topColor, uvMeta, uvMeta, uvMeta, uvMeta, q * Vector3.right);
            AddRibbonQuad(b00, b01, t01, t00, bottomColor, bottomColor, topColor, topColor, uvMeta, uvMeta, uvMeta, uvMeta, q * Vector3.left);

            if (capTop)
            {
                AddQuad(t01, t11, t10, t00, topColor, q * Vector3.up, uvMeta);
            }
            if (capBottom)
            {
                AddQuad(b00, b10, b11, b01, bottomColor, q * Vector3.down, uvMeta);
            }
        }

        public void AddCylinderY(
            Vector3 baseCenter,
            float height,
            float rBottom,
            float rTop,
            int segments,
            Color32 color,
            Quaternion? rot = null,
            bool capTop = true,
            Vector2 uvMeta = default)
        {
            if (segments < 3 || height <= 1e-4f) return;
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 Pt(float ang, float r, float y) => baseCenter + q * new Vector3(Mathf.Cos(ang) * r, y, Mathf.Sin(ang) * r);
            float dr = rTop - rBottom;

            for (int i = 0; i < segments; i++)
            {
                float a0 = Mathf.PI * 2f * i / segments;
                float a1 = Mathf.PI * 2f * (i + 1) / segments;
                float aMid = (a0 + a1) * 0.5f;
                Vector3 radialOut = q * new Vector3(Mathf.Cos(aMid) * height, -dr, Mathf.Sin(aMid) * height);

                Vector3 b0 = Pt(a0, rBottom, 0f);
                Vector3 b1 = Pt(a1, rBottom, 0f);
                Vector3 t1 = Pt(a1, rTop, height);
                Vector3 t0 = Pt(a0, rTop, height);
                if (rTop <= 0.002f)
                {
                    AddTri(b0, b1, baseCenter + q * new Vector3(0f, height, 0f), color, radialOut, uvMeta);
                }
                else if (rBottom <= 0.002f)
                {
                    AddTri(baseCenter, t1, t0, color, radialOut, uvMeta);
                }
                else
                {
                    AddQuad(b0, b1, t1, t0, color, radialOut, uvMeta);
                }

                if (capTop && rTop > 0.005f)
                {
                    AddTri(baseCenter + q * new Vector3(0f, height, 0f), t0, t1, color, q * Vector3.up, uvMeta);
                }
            }
        }

        /// <summary>
        /// Surface of revolution (lathe-cylindrical) around local +Y from a (radius, y) profile ordered bottom-to-top.
        /// Exact analytical outward normal at each band is (Cos(a)*dy, -dr, Sin(a)*dy).
        /// </summary>
        public void AddLatheY(
            Vector3 origin,
            IReadOnlyList<Vector2> profileRadiusY,
            int segments,
            Color32 bottomCol,
            Color32 topCol,
            Quaternion? rot = null,
            Vector2 uvMeta = default)
        {
            if (profileRadiusY == null || profileRadiusY.Count < 2 || segments < 3) return;
            Quaternion q = rot ?? Quaternion.identity;

            float yMin = profileRadiusY[0].y;
            float yMax = profileRadiusY[profileRadiusY.Count - 1].y;
            for (int j = 0; j < profileRadiusY.Count; j++)
            {
                if (profileRadiusY[j].y < yMin) yMin = profileRadiusY[j].y;
                if (profileRadiusY[j].y > yMax) yMax = profileRadiusY[j].y;
            }
            float ySpan = Mathf.Max(0.01f, yMax - yMin);

            Vector3 Pt(float ang, float r, float y) => origin + q * new Vector3(Mathf.Cos(ang) * r, y, Mathf.Sin(ang) * r);

            for (int j = 0; j < profileRadiusY.Count - 1; j++)
            {
                float r0 = Mathf.Max(0f, profileRadiusY[j].x);
                float y0 = profileRadiusY[j].y;
                float r1 = Mathf.Max(0f, profileRadiusY[j + 1].x);
                float y1 = profileRadiusY[j + 1].y;

                float dy = y1 - y0;
                float dr = r1 - r0;
                if (Mathf.Abs(dy) < 1e-5f && Mathf.Abs(dr) < 1e-5f) continue;
                if (r0 < 1e-4f && r1 < 1e-4f) continue;

                Color32 c0 = Color32.Lerp(bottomCol, topCol, Mathf.Clamp01((y0 - yMin) / ySpan));
                Color32 c1 = Color32.Lerp(bottomCol, topCol, Mathf.Clamp01((y1 - yMin) / ySpan));

                for (int i = 0; i < segments; i++)
                {
                    float a0 = Mathf.PI * 2f * i / segments;
                    float a1 = Mathf.PI * 2f * (i + 1) / segments;
                    float aMid = (a0 + a1) * 0.5f;
                    Vector3 expectedOut = q * new Vector3(Mathf.Cos(aMid) * dy, -dr, Mathf.Sin(aMid) * dy);

                    if (r0 < 1e-4f)
                    {
                        Vector3 apex = origin + q * new Vector3(0f, y0, 0f);
                        AddShadedTri(apex, Pt(a1, r1, y1), Pt(a0, r1, y1), c0, c1, c1, uvMeta, uvMeta, uvMeta, expectedOut);
                    }
                    else if (r1 < 1e-4f)
                    {
                        Vector3 apex = origin + q * new Vector3(0f, y1, 0f);
                        AddShadedTri(Pt(a0, r0, y0), Pt(a1, r0, y0), apex, c0, c0, c1, uvMeta, uvMeta, uvMeta, expectedOut);
                    }
                    else
                    {
                        AddRibbonQuad(
                            Pt(a0, r0, y0),
                            Pt(a1, r0, y0),
                            Pt(a1, r1, y1),
                            Pt(a0, r1, y1),
                            c0, c0, c1, c1,
                            uvMeta, uvMeta, uvMeta, uvMeta,
                            expectedOut);
                    }
                }
            }
        }

        /// <summary>
        /// Semicircular-cutwater (stadium-section) battered concrete pier lofted along local +Y.
        /// </summary>
        public void AddRoundedStadiumPierY(
            Vector3 baseCenter,
            float height,
            float bottomWidthX,
            float bottomLengthZ,
            float topWidthX,
            float topLengthZ,
            int noseSegments,
            Color32 bottomCol,
            Color32 topCol,
            Quaternion? rot = null,
            bool capTop = true)
        {
            if (height <= 1e-3f) return;
            Quaternion q = rot ?? Quaternion.identity;
            int segs = Mathf.Max(4, noseSegments);

            Vector3[] BuildRing(float widthX, float lengthZ, float y)
            {
                float hw = Mathf.Max(0.05f, widthX * 0.5f);
                float hl = Mathf.Max(hw + 0.02f, lengthZ * 0.5f);
                float straightZ = hl - hw;
                List<Vector3> pts = new List<Vector3>((segs + 1) * 2);
                for (int i = 0; i <= segs; i++)
                {
                    float a = Mathf.PI * i / segs;
                    pts.Add(baseCenter + q * new Vector3(Mathf.Cos(a) * hw, y, straightZ + Mathf.Sin(a) * hw));
                }
                for (int i = 0; i <= segs; i++)
                {
                    float a = Mathf.PI + Mathf.PI * i / segs;
                    pts.Add(baseCenter + q * new Vector3(Mathf.Cos(a) * hw, y, -straightZ + Mathf.Sin(a) * hw));
                }
                return pts.ToArray();
            }

            Vector3[] r0 = BuildRing(bottomWidthX, bottomLengthZ, 0f);
            Vector3[] rMid = BuildRing(
                Mathf.Lerp(bottomWidthX, topWidthX, 0.84f),
                Mathf.Lerp(bottomLengthZ, topLengthZ, 0.84f),
                height * 0.84f);
            Vector3[] rTop = BuildRing(topWidthX * 1.06f, topLengthZ * 1.04f, height);

            Color32 midCol = Color32.Lerp(bottomCol, topCol, 0.78f);
            AddLoftedCrossSections(
                new[] { r0, rMid, rTop },
                new[] { bottomCol, midCol, topCol },
                capStart: false,
                capEnd: capTop);
        }

        /// <summary>
        /// Watertight lofted prism across N closed 3D polygon cross-sections (convex OR concave, such as box-girders
        /// with cantilevered wings, asymmetric CFRD dams, and flared displacement boat hulls).
        /// Enforces positive signed 2D area in the plane orthogonal to the loft progression axis so every triangle
        /// and end-cap winds strictly outward!
        /// </summary>
        public void AddLoftedCrossSections(
            IReadOnlyList<Vector3[]> stations,
            IReadOnlyList<Color32> stationColors,
            bool capStart = true,
            bool capEnd = true,
            Vector2 uvMeta = default)
        {
            if (stations == null || stations.Count < 2) return;
            int ringLen = stations[0].Length;
            if (ringLen < 3) return;

            Vector3 firstCentroid = Vector3.zero;
            Vector3 lastCentroid = Vector3.zero;
            for (int j = 0; j < ringLen; j++)
            {
                firstCentroid += stations[0][j];
                lastCentroid += stations[stations.Count - 1][j];
            }
            firstCentroid /= ringLen;
            lastCentroid /= ringLen;

            Vector3 axis = lastCentroid - firstCentroid;
            if (axis.sqrMagnitude < 1e-8f) axis = Vector3.forward;
            axis.Normalize();

            Vector3 refUp = Mathf.Abs(axis.y) < 0.9f ? Vector3.up : Vector3.right;
            Vector3 basisU = Vector3.Cross(refUp, axis).normalized;
            Vector3 basisV = Vector3.Cross(axis, basisU).normalized;

            float signedArea2 = 0f;
            Vector3[] ring0 = stations[0];
            for (int j = 0; j < ringLen; j++)
            {
                Vector3 p0 = ring0[j];
                Vector3 p1 = ring0[(j + 1) % ringLen];
                float u0 = Vector3.Dot(p0, basisU);
                float v0 = Vector3.Dot(p0, basisV);
                float u1 = Vector3.Dot(p1, basisU);
                float v1 = Vector3.Dot(p1, basisV);
                signedArea2 += u0 * v1 - u1 * v0;
            }
            bool reverseRing = signedArea2 < 0f;

            Vector3 GetRingPt(int s, int j)
            {
                int idx = reverseRing ? (ringLen - 1 - j) : j;
                return stations[s][idx];
            }

            Color32 GetStationCol(int s)
            {
                if (stationColors == null || stationColors.Count == 0) return new Color32(210, 205, 192, 255);
                return stationColors[Mathf.Clamp(s, 0, stationColors.Count - 1)];
            }

            for (int s = 0; s < stations.Count - 1; s++)
            {
                Color32 cA = GetStationCol(s);
                Color32 cB = GetStationCol(s + 1);
                for (int j = 0; j < ringLen; j++)
                {
                    int jNext = (j + 1) % ringLen;
                    Vector3 a0 = GetRingPt(s, j);
                    Vector3 a1 = GetRingPt(s, jNext);
                    Vector3 b0 = GetRingPt(s + 1, j);
                    Vector3 b1 = GetRingPt(s + 1, jNext);

                    // With positive signedArea2 in (basisU, basisV) where Cross(basisU, basisV) = +axis,
                    // Cross(a1 - a0, b1 - a0) points strictly OUTWARD on every convex and concave edge!
                    AddShadedTri(a0, a1, b1, cA, cA, cB, uvMeta, uvMeta, uvMeta);
                    AddShadedTri(a0, b1, b0, cA, cB, cB, uvMeta, uvMeta, uvMeta);
                }
            }

            if (capStart)
            {
                Color32 cStart = GetStationCol(0);
                for (int j = 0; j < ringLen; j++)
                {
                    int jNext = (j + 1) % ringLen;
                    AddTri(firstCentroid, GetRingPt(0, jNext), GetRingPt(0, j), cStart, -axis, uvMeta);
                }
            }

            if (capEnd)
            {
                int last = stations.Count - 1;
                Color32 cEnd = GetStationCol(last);
                for (int j = 0; j < ringLen; j++)
                {
                    int jNext = (j + 1) % ringLen;
                    AddTri(lastCentroid, GetRingPt(last, j), GetRingPt(last, jNext), cEnd, axis, uvMeta);
                }
            }
        }

        /// <summary>
        /// Sweeps a tapered cylindrical tube along a 3D polyline with parallel-transported rings.
        /// </summary>
        public void AddTubeAlongPolyline(
            IReadOnlyList<Vector3> spine,
            float radiusStart,
            float radiusEnd,
            int radialSegments,
            Color32 startCol,
            Color32 endCol,
            bool capEnds = true,
            Vector2 uvMeta = default)
        {
            if (spine == null || spine.Count < 2 || radialSegments < 3) return;
            int n = spine.Count;
            Vector3[][] rings = new Vector3[n][];
            Color32[] cols = new Color32[n];

            Vector3 prevTangent = (spine[1] - spine[0]);
            if (prevTangent.sqrMagnitude < 1e-8f) prevTangent = Vector3.up;
            prevTangent.Normalize();
            Vector3 refAxis = Mathf.Abs(prevTangent.y) < 0.9f ? Vector3.up : Vector3.right;
            Vector3 normalU = Vector3.Cross(refAxis, prevTangent).normalized;

            for (int i = 0; i < n; i++)
            {
                Vector3 tang;
                if (i == 0) tang = spine[1] - spine[0];
                else if (i == n - 1) tang = spine[n - 1] - spine[n - 2];
                else tang = spine[i + 1] - spine[i - 1];
                if (tang.sqrMagnitude < 1e-8f) tang = prevTangent;
                tang.Normalize();

                Quaternion transport = Quaternion.FromToRotation(prevTangent, tang);
                normalU = (transport * normalU);
                normalU -= tang * Vector3.Dot(normalU, tang);
                if (normalU.sqrMagnitude < 1e-6f)
                {
                    normalU = Vector3.Cross(Mathf.Abs(tang.y) < 0.9f ? Vector3.up : Vector3.right, tang);
                }
                normalU.Normalize();
                Vector3 binormV = Vector3.Cross(tang, normalU).normalized;
                prevTangent = tang;

                float t = i / (float)(n - 1);
                float rad = Mathf.Max(0.004f, Mathf.Lerp(radiusStart, radiusEnd, t));
                cols[i] = Color32.Lerp(startCol, endCol, t);

                Vector3[] ring = new Vector3[radialSegments];
                for (int s = 0; s < radialSegments; s++)
                {
                    float ang = Mathf.PI * 2f * s / radialSegments;
                    ring[s] = spine[i] + (normalU * Mathf.Cos(ang) + binormV * Mathf.Sin(ang)) * rad;
                }
                rings[i] = ring;
            }

            AddLoftedCrossSections(rings, cols, capStart: capEnds, capEnd: capEnds, uvMeta: uvMeta);
        }

        public void AddHippedRoof(
            Vector3 baseCenter,
            float widthX,
            float ridgeHeight,
            float depthZ,
            float ridgeFraction,
            Color32 roofColor,
            Color32 ridgeTrimColor,
            Quaternion? rot = null)
        {
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 P(float x, float y, float z) => baseCenter + q * new Vector3(x, y, z);

            float hx = widthX * 0.5f;
            float hz = depthZ * 0.5f;
            float rx = hx * Mathf.Clamp(ridgeFraction, 0.05f, 0.92f);
            float fasciaT = Mathf.Clamp(ridgeHeight * 0.075f, 0.14f, 0.28f);
            Color32 eaveShade = ScaleRgb(roofColor, 0.86f);
            Color32 soffitCol = ScaleRgb(ridgeTrimColor, 0.92f);

            // Eave perimeter (bottom 0 and top fasciaT)
            Vector3 bFL = P(-hx, 0f,  hz), bFR = P( hx, 0f,  hz), bBR = P( hx, 0f, -hz), bBL = P(-hx, 0f, -hz);
            Vector3 cFL = P(-hx, fasciaT,  hz), cFR = P( hx, fasciaT,  hz), cBR = P( hx, fasciaT, -hz), cBL = P(-hx, fasciaT, -hz);
            Vector3 rL  = P(-rx, ridgeHeight + fasciaT, 0f);
            Vector3 rR  = P( rx, ridgeHeight + fasciaT, 0f);

            // 4 outer roof slopes with subtle eave-to-ridge sunlit gouache lift
            AddRibbonQuad(cFL, cFR, rR, rL, eaveShade, eaveShade, roofColor, roofColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, q * new Vector3(0f, 1f, 0.65f));
            AddRibbonQuad(cBR, cBL, rL, rR, eaveShade, eaveShade, roofColor, roofColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, q * new Vector3(0f, 1f, -0.65f));
            AddShadedTri(cBL, cFL, rL, eaveShade, eaveShade, roofColor, Vector2.zero, Vector2.right, Vector2.up, q * new Vector3(-0.7f, 1f, 0f));
            AddShadedTri(cFR, cBR, rR, eaveShade, eaveShade, roofColor, Vector2.zero, Vector2.right, Vector2.up, q * new Vector3(0.7f, 1f, 0f));

            // Eave fascia bands (4 sides) + underside soffit
            AddQuad(bFL, bFR, cFR, cFL, ridgeTrimColor, q * Vector3.forward);
            AddQuad(bBR, bBL, cBL, cBR, ridgeTrimColor, q * Vector3.back);
            AddQuad(bFR, bBR, cBR, cFR, ridgeTrimColor, q * Vector3.right);
            AddQuad(bBL, bFL, cFL, cBL, ridgeTrimColor, q * Vector3.left);
            AddQuad(bBL, bBR, bFR, bFL, soffitCol, q * Vector3.down);

            // Sculpted ridge cap beam + 4 diagonal hip-seam ribs
            AddBox(baseCenter + q * new Vector3(0f, ridgeHeight + fasciaT + 0.08f, 0f), new Vector3(rx * 2f + 0.36f, 0.22f, 0.30f), ridgeTrimColor, q);
            Color32 hipRibCol = ScaleRgb(ridgeTrimColor, 1.08f);
            AddTubeAlongPolyline(new[] { cFL, rL }, 0.075f, 0.065f, 4, ridgeTrimColor, hipRibCol, capEnds: true);
            AddTubeAlongPolyline(new[] { cFR, rR }, 0.075f, 0.065f, 4, ridgeTrimColor, hipRibCol, capEnds: true);
            AddTubeAlongPolyline(new[] { cBL, rL }, 0.075f, 0.065f, 4, ridgeTrimColor, hipRibCol, capEnds: true);
            AddTubeAlongPolyline(new[] { cBR, rR }, 0.075f, 0.065f, 4, ridgeTrimColor, hipRibCol, capEnds: true);

            // Vernacular close-up craft detail (for pavilions, stilt homesteads, cafés & floating houses):
            // carved timber lower fascia bead molding + exposed projecting eave rafter tails (rui mè)!
            if (widthX <= 28.0f && depthZ <= 24.0f)
            {
                Color32 carvedFasciaBead = Color32.Lerp(ridgeTrimColor, roofColor, 0.35f);
                carvedFasciaBead = ScaleRgb(carvedFasciaBead, 1.16f);
                float beadH = Mathf.Clamp(fasciaT * 0.32f, 0.045f, 0.075f);
                AddBox(P(0f, beadH * 0.5f,  hz + 0.025f), new Vector3(widthX + 0.08f, beadH, 0.05f), carvedFasciaBead, q);
                AddBox(P(0f, beadH * 0.5f, -hz - 0.025f), new Vector3(widthX + 0.08f, beadH, 0.05f), carvedFasciaBead, q);
                AddBox(P( hx + 0.025f, beadH * 0.5f, 0f), new Vector3(0.05f, beadH, depthZ + 0.08f), carvedFasciaBead, q);
                AddBox(P(-hx - 0.025f, beadH * 0.5f, 0f), new Vector3(0.05f, beadH, depthZ + 0.08f), carvedFasciaBead, q);

                Color32 rafterCol = Hex("#c7ac73");
                Color32 purlinCol = Hex("#98ab58");
                Color32 endCutCol = ScaleRgb(rafterCol, 1.15f);

                // Transverse bamboo purlins (mè tre) running beneath the 4 overhanging eaves
                foreach (float inset in new[] { 0.12f, 0.34f })
                {
                    float yPurlin = -0.045f - inset * 0.05f;
                    AddCylinderY(P(-hx + 0.16f, yPurlin,  hz - inset), widthX - 0.32f, 0.026f, 0.026f, 5, purlinCol, q * Quaternion.Euler(0f, 0f, -90f));
                    AddCylinderY(P(-hx + 0.16f, yPurlin, -hz + inset), widthX - 0.32f, 0.026f, 0.026f, 5, purlinCol, q * Quaternion.Euler(0f, 0f, -90f));
                    AddCylinderY(P( hx - inset, yPurlin, -hz + 0.16f), depthZ - 0.32f, 0.026f, 0.026f, 5, purlinCol, q * Quaternion.Euler(90f, 0f, 0f));
                    AddCylinderY(P(-hx + inset, yPurlin, -hz + 0.16f), depthZ - 0.32f, 0.026f, 0.026f, 5, purlinCol, q * Quaternion.Euler(90f, 0f, 0f));
                }

                // Exposed round bamboo rafter tails (rui tre) projecting cleanly past the eave fascia
                int rafterCountX = Mathf.Clamp(Mathf.RoundToInt(widthX / 0.78f), 5, 18);
                float slopeZ = ridgeHeight / Mathf.Max(0.45f, hz);
                for (int i = 0; i < rafterCountX; i++)
                {
                    float tx = (rafterCountX == 1) ? 0f : Mathf.Lerp(-hx + 0.34f, hx - 0.34f, i / (float)(rafterCountX - 1));
                    Vector3 fIn  = P(tx,  0.14f * slopeZ,  hz - 0.56f);
                    Vector3 fOut = P(tx, -0.095f,          hz + 0.15f);
                    AddTubeAlongPolyline(new[] { fIn, fOut }, 0.036f, 0.032f, 5, rafterCol, endCutCol, capEnds: true);

                    Vector3 bIn  = P(tx,  0.14f * slopeZ, -hz + 0.56f);
                    Vector3 bOut = P(tx, -0.095f,         -hz - 0.15f);
                    AddTubeAlongPolyline(new[] { bIn, bOut }, 0.036f, 0.032f, 5, rafterCol, endCutCol, capEnds: true);
                }

                int rafterCountZ = Mathf.Clamp(Mathf.RoundToInt(depthZ / 0.88f), 4, 12);
                float slopeX = ridgeHeight / Mathf.Max(0.45f, hx - rx);
                for (int j = 0; j < rafterCountZ; j++)
                {
                    float tz = (rafterCountZ == 1) ? 0f : Mathf.Lerp(-hz + 0.38f, hz - 0.38f, j / (float)(rafterCountZ - 1));
                    Vector3 rIn  = P( hx - 0.54f,  0.12f * slopeX, tz);
                    Vector3 rOut = P( hx + 0.14f, -0.095f,         tz);
                    AddTubeAlongPolyline(new[] { rIn, rOut }, 0.035f, 0.031f, 5, rafterCol, endCutCol, capEnds: true);

                    Vector3 lIn  = P(-hx + 0.54f,  0.12f * slopeX, tz);
                    Vector3 lOut = P(-hx - 0.14f, -0.095f,         tz);
                    AddTubeAlongPolyline(new[] { lIn, lOut }, 0.035f, 0.031f, 5, rafterCol, endCutCol, capEnds: true);
                }
            }
        }

        public void AddGableRoof(
            Vector3 baseCenter,
            float widthX,
            float ridgeHeight,
            float depthZ,
            Color32 roofColor,
            Color32 gableWallColor,
            Quaternion? rot = null)
        {
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 P(float x, float y, float z) => baseCenter + q * new Vector3(x, y, z);

            float hx = widthX * 0.5f;
            float hz = depthZ * 0.5f;
            Vector3 fL = P(-hx, 0f, hz), fR = P(hx, 0f, hz), fT = P(0f, ridgeHeight, hz);
            Vector3 bL = P(-hx, 0f, -hz), bR = P(hx, 0f, -hz), bT = P(0f, ridgeHeight, -hz);

            Color32 eaveShade = ScaleRgb(roofColor, 0.88f);
            Color32 trimDark = ScaleRgb(gableWallColor, 0.76f);
            AddRibbonQuad(bL, fL, fT, bT, eaveShade, eaveShade, roofColor, roofColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, q * new Vector3(-0.7f, 1f, 0f));
            AddRibbonQuad(fR, bR, bT, fT, eaveShade, eaveShade, roofColor, roofColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, q * new Vector3(0.7f, 1f, 0f));
            AddTri(fL, fR, fT, gableWallColor, q * Vector3.forward);
            AddTri(bR, bL, bT, gableWallColor, q * Vector3.back);
            AddQuad(bL, bR, fR, fL, ScaleRgb(gableWallColor, 0.88f), q * Vector3.down);

            // Ridge cap beam + carved gable bargeboards & eave fascia boards
            AddBox(P(0f, ridgeHeight + 0.06f, 0f), new Vector3(0.20f, 0.16f, depthZ + 0.24f), trimDark, q);
            AddBox(P(-hx, -0.04f, 0f), new Vector3(0.08f, 0.14f, depthZ + 0.16f), trimDark, q);
            AddBox(P( hx, -0.04f, 0f), new Vector3(0.08f, 0.14f, depthZ + 0.16f), trimDark, q);

            float slopeLen = Mathf.Sqrt(hx * hx + ridgeHeight * ridgeHeight);
            float slopeDeg = Mathf.Atan2(ridgeHeight, Mathf.Max(0.1f, hx)) * Mathf.Rad2Deg;
            foreach (float gz in new[] { hz + 0.04f, -hz - 0.04f })
            {
                AddBox(P(-hx * 0.5f, ridgeHeight * 0.5f, gz), new Vector3(slopeLen + 0.14f, 0.13f, 0.09f), trimDark, q * Quaternion.Euler(0f, 0f,  slopeDeg));
                AddBox(P( hx * 0.5f, ridgeHeight * 0.5f, gz), new Vector3(slopeLen + 0.14f, 0.13f, 0.09f), trimDark, q * Quaternion.Euler(0f, 0f, -slopeDeg));
            }

            if (widthX <= 18.0f && depthZ <= 20.0f)
            {
                Color32 rafterCol = ScaleRgb(gableWallColor, 0.94f);
                int rCount = Mathf.Clamp(Mathf.RoundToInt(depthZ / 1.1f), 3, 12);
                for (int i = 0; i < rCount; i++)
                {
                    float rz = (rCount == 1) ? 0f : Mathf.Lerp(-hz + 0.35f, hz - 0.35f, i / (float)(rCount - 1));
                    AddBox(P(-hx + 0.18f, -0.05f, rz), new Vector3(0.46f, 0.065f, 0.06f), rafterCol, q * Quaternion.Euler(0f, 0f,  slopeDeg * 0.6f));
                    AddBox(P( hx - 0.18f, -0.05f, rz), new Vector3(0.46f, 0.065f, 0.06f), rafterCol, q * Quaternion.Euler(0f, 0f, -slopeDeg * 0.6f));
                }
            }
        }

        public void AddLoftedTrapezoidPolyline(
            IReadOnlyList<Vector3> spine,
            float topHalfWidth,
            float bottomHalfWidth,
            float bottomYAbsolute,
            Color32 topColor,
            Color32 leftSlopeColor,
            Color32 rightSlopeColor)
        {
            if (spine == null || spine.Count < 2) return;

            int n = spine.Count;
            Vector3[] topL = new Vector3[n];
            Vector3[] topR = new Vector3[n];
            Vector3[] botL = new Vector3[n];
            Vector3[] botR = new Vector3[n];
            Vector3[] rights = new Vector3[n];

            for (int i = 0; i < n; i++)
            {
                Vector3 tangent;
                if (i == 0) tangent = spine[1] - spine[0];
                else if (i == n - 1) tangent = spine[n - 1] - spine[n - 2];
                else tangent = spine[i + 1] - spine[i - 1];

                tangent.y = 0f;
                if (tangent.sqrMagnitude < 1e-6f) tangent = Vector3.forward;
                tangent.Normalize();
                Vector3 right = new Vector3(tangent.z, 0f, -tangent.x);
                rights[i] = right;

                Vector3 c = spine[i];
                float botY = Mathf.Min(c.y - 0.5f, bottomYAbsolute);
                topL[i] = c - right * topHalfWidth;
                topR[i] = c + right * topHalfWidth;
                botL[i] = new Vector3(c.x, botY, c.z) - right * bottomHalfWidth;
                botR[i] = new Vector3(c.x, botY, c.z) + right * bottomHalfWidth;
            }

            Color32 leftBaseCol = ScaleRgb(leftSlopeColor, 0.84f);
            Color32 rightBaseCol = ScaleRgb(rightSlopeColor, 0.84f);
            for (int i = 0; i < n - 1; i++)
            {
                Vector3 segRight = (rights[i] + rights[i + 1]).normalized;
                if (segRight.sqrMagnitude < 1e-4f) segRight = rights[i];

                AddQuad(topL[i], topR[i], topR[i + 1], topL[i + 1], topColor, Vector3.up);
                AddRibbonQuad(botL[i], botL[i + 1], topL[i + 1], topL[i], leftBaseCol, leftBaseCol, leftSlopeColor, leftSlopeColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, -segRight + Vector3.up * 0.35f);
                AddRibbonQuad(botR[i], botR[i + 1], topR[i + 1], topR[i], rightBaseCol, rightBaseCol, rightSlopeColor, rightSlopeColor, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, segRight + Vector3.up * 0.35f);
            }
            Vector3 startFwd = (spine[1] - spine[0]);
            startFwd.y = 0f;
            if (startFwd.sqrMagnitude < 1e-6f) startFwd = Vector3.forward;
            startFwd.Normalize();

            Vector3 endFwd = (spine[n - 1] - spine[n - 2]);
            endFwd.y = 0f;
            if (endFwd.sqrMagnitude < 1e-6f) endFwd = Vector3.forward;
            endFwd.Normalize();

            AddQuad(botL[0], botR[0], topR[0], topL[0], leftSlopeColor, -startFwd);
            AddQuad(botR[n - 1], botL[n - 1], topL[n - 1], topR[n - 1], rightSlopeColor, endFwd);
        }

        public void AddCatenaryWire(Vector3 start, Vector3 end, float sagMeters, float thickness, int segments, Color32 color)
        {
            if (segments < 1) segments = 1;
            Vector3 prev = start;
            for (int i = 1; i <= segments; i++)
            {
                float t = i / (float)segments;
                Vector3 cur = Vector3.Lerp(start, end, t);
                cur.y -= 4f * sagMeters * t * (1f - t);
                Vector3 seg = cur - prev;
                float len = seg.magnitude;
                if (len > 0.01f)
                {
                    Vector3 dir = seg / len;
                    Vector3 upRef = Mathf.Abs(dir.y) < 0.95f ? Vector3.up : Vector3.forward;
                    Quaternion rot = Quaternion.LookRotation(dir, upRef);
                    AddBox((prev + cur) * 0.5f, new Vector3(thickness, thickness, len + thickness * 0.25f), color, rot);
                }
                prev = cur;
            }
        }

        public void AddOrganicFoliagePuff(
            Vector3 puffCenter,
            Vector3 crownTransferOrigin,
            Vector3 radii,
            int rings,
            int sectors,
            Color32 basePigment,
            float windPhase,
            float seed)
        {
            rings = Mathf.Max(3, rings);
            sectors = Mathf.Max(4, sectors);
            int baseIdx = _verts.Count;

            for (int r = 0; r <= rings; r++)
            {
                float vAng = Mathf.PI * r / rings;
                float sinV = Mathf.Sin(vAng);
                float cosV = Mathf.Cos(vAng);
                for (int s = 0; s <= sectors; s++)
                {
                    float uAng = Mathf.PI * 2f * s / sectors;
                    Vector3 unit = new Vector3(sinV * Mathf.Cos(uAng), cosV, sinV * Mathf.Sin(uAng));

                    // Smooth multi-harmonic Kazuo Oga cumulus-foliage silhouette breakup (velvety lobes, zero sharp kinks)
                    float lobe1 = Mathf.Sin(unit.x * 2.7f + seed * 5.7f) * Mathf.Cos(unit.z * 2.5f - seed * 3.3f);
                    float lobe2 = Mathf.Sin((unit.x + unit.y) * 4.4f + unit.z * 3.9f + seed * 11.1f);
                    float lobe3 = Mathf.Cos(unit.y * 3.6f - unit.x * 3.2f + seed * 7.3f);
                    float displace = 1.0f + 0.10f * lobe1 + 0.05f * lobe2 + 0.025f * lobe3;
                    float underFlatten = unit.y < -0.15f ? Mathf.Lerp(1.0f, 0.80f, Mathf.Clamp01((-unit.y - 0.15f) / 0.85f)) : 1.04f;

                    Vector3 scaled = new Vector3(
                        unit.x * radii.x * displace,
                        unit.y * radii.y * displace * underFlatten,
                        unit.z * radii.z * displace);
                    Vector3 pos = puffCenter + scaled;

                    // 75% outward radial from whole-crown centroid + 25% UP normal transfer (eliminates harsh sub-sphere seams!)
                    Vector3 crownOut = pos - crownTransferOrigin;
                    if (crownOut.sqrMagnitude < 1e-5f) crownOut = Vector3.up;
                    crownOut.Normalize();
                    Vector3 bakedNormal = (crownOut * 0.75f + Vector3.up * 0.25f).normalized;

                    float verticalLift = Mathf.Clamp01(unit.y * 0.5f + 0.5f);
                    float radialDist = Mathf.Clamp01((pos - crownTransferOrigin).magnitude / Mathf.Max(1.2f, radii.magnitude * 1.15f));
                    float ao = Mathf.Clamp01(0.52f + 0.30f * verticalLift + 0.22f * radialDist);
                    float rimFlutter = Mathf.Clamp01(0.32f + 0.68f * Mathf.Max(sinV * 0.85f, radialDist));

                    float toneBoost = Mathf.Lerp(0.88f, 1.07f, verticalLift);
                    Color32 col = new Color32(
                        (byte)Mathf.Clamp(Mathf.RoundToInt(basePigment.r * toneBoost), 0, 255),
                        (byte)Mathf.Clamp(Mathf.RoundToInt(basePigment.g * toneBoost), 0, 255),
                        (byte)Mathf.Clamp(Mathf.RoundToInt(basePigment.b * toneBoost), 0, 255),
                        (byte)Mathf.RoundToInt(ao * 255f));

                    _verts.Add(pos);
                    _norms.Add(bakedNormal);
                    _uvs.Add(new Vector2(rimFlutter, windPhase));
                    _cols.Add(col);
                }
            }

            // Sphere grid: vAng increases North (+Y) -> South (-Y), uAng increases (Cos u, Sin u) around +Y.
            // Cross(p[r,s+1] - p[r,s], p[r+1,s+1] - p[r,s]) = +sinV * du * dv * unit -> strictly OUTWARD!
            int stride = sectors + 1;
            for (int r = 0; r < rings; r++)
            {
                for (int s = 0; s < sectors; s++)
                {
                    int i0 = baseIdx + r * stride + s;
                    int i1 = i0 + 1;
                    int i2 = i0 + stride + 1;
                    int i3 = i0 + stride;
                    if (r > 0)
                    {
                        _tris.Add(i0); _tris.Add(i1); _tris.Add(i2);
                    }
                    if (r < rings - 1)
                    {
                        _tris.Add(i0); _tris.Add(i2); _tris.Add(i3);
                    }
                }
            }
        }

        /// <summary>
        /// Sculpted 3D Kazuo Oga cumulus cloud / mist puff with alpha = 255 (opaque gouache, zero nocturnal window glow)
        /// and smooth vertical ivory-to-periwinkle gouache shading.
        /// </summary>
        public void AddGouacheCloudPuff(
            Vector3 puffCenter,
            Vector3 clusterOrigin,
            Vector3 radii,
            int rings,
            int sectors,
            Color32 crownIvory,
            Color32 basePeriwinkle,
            float seed)
        {
            rings = Mathf.Max(4, rings);
            sectors = Mathf.Max(6, sectors);
            int baseIdx = _verts.Count;

            for (int r = 0; r <= rings; r++)
            {
                float vAng = Mathf.PI * r / rings;
                float sinV = Mathf.Sin(vAng);
                float cosV = Mathf.Cos(vAng);
                for (int s = 0; s <= sectors; s++)
                {
                    float uAng = Mathf.PI * 2f * s / sectors;
                    Vector3 unit = new Vector3(sinV * Mathf.Cos(uAng), cosV, sinV * Mathf.Sin(uAng));

                    float billow1 = Mathf.Sin(unit.x * 2.4f + seed * 4.1f) * Mathf.Cos(unit.z * 2.3f - seed * 2.9f);
                    float billow2 = Mathf.Sin(unit.y * 3.6f + (unit.x - unit.z) * 2.8f + seed * 8.3f);
                    float displace = 1.0f + 0.09f * billow1 + 0.045f * billow2;
                    // Classic Miyazaki cumulus: flat anvil base, tall velvety cauliflower crown turrets
                    float flatBase = unit.y < 0f ? Mathf.Lerp(1.0f, 0.58f, -unit.y) : 1.06f;

                    Vector3 pos = puffCenter + new Vector3(
                        unit.x * radii.x * displace,
                        unit.y * radii.y * displace * flatBase,
                        unit.z * radii.z * displace);

                    Vector3 outDir = pos - clusterOrigin;
                    if (outDir.sqrMagnitude < 1e-5f) outDir = Vector3.up;
                    outDir.Normalize();
                    Vector3 normal = (outDir * 0.72f + Vector3.up * 0.28f).normalized;

                    float sunBlend = Mathf.SmoothStep(0.0f, 1.0f, Mathf.Clamp01((pos.y - clusterOrigin.y + radii.y * 0.65f) / Mathf.Max(1f, radii.y * 1.95f)));
                    Color32 c = Color32.Lerp(basePeriwinkle, crownIvory, sunBlend);
                    c.a = 255; // Strictly opaque (prevents nocturnal lantern glow in GhibliGouacheLit!)

                    _verts.Add(pos);
                    _norms.Add(normal);
                    _uvs.Add(new Vector2(uAng / (Mathf.PI * 2f), vAng / Mathf.PI));
                    _cols.Add(c);
                }
            }

            int stride = sectors + 1;
            for (int r = 0; r < rings; r++)
            {
                for (int s = 0; s < sectors; s++)
                {
                    int i0 = baseIdx + r * stride + s;
                    int i1 = i0 + 1;
                    int i2 = i0 + stride + 1;
                    int i3 = i0 + stride;
                    if (r > 0)
                    {
                        _tris.Add(i0); _tris.Add(i1); _tris.Add(i2);
                    }
                    if (r < rings - 1)
                    {
                        _tris.Add(i0); _tris.Add(i2); _tris.Add(i3);
                    }
                }
            }
        }

        public void AddGrassBladeTuft(float heightM, float widthM, Color32 baseCol, Color32 tipCol, float seed)
        {
            // 7 clumped curved painterly Kazuo Oga meadow blades of varied heights, offsets & outward radial arcs
            const int bladeCount = 7;
            for (int b = 0; b < bladeCount; b++)
            {
                float frac = b / (float)bladeCount;
                float hash = Mathf.Sin(b * 12.9898f + seed * 78.233f) * 43758.5453f;
                hash -= Mathf.Floor(hash);

                float yawDeg = frac * 360f + (hash - 0.5f) * 32f;
                Quaternion rot = Quaternion.Euler(0f, yawDeg, 0f);
                float radialOffset = (b == 0) ? 0.0f : (0.06f + (b % 3) * 0.045f);
                Vector3 rootOffset = rot * new Vector3(0f, 0f, radialOffset);

                float hBlade = heightM * (0.68f + 0.44f * ((b * 37 % 11) / 10f));
                float lean = hBlade * (0.20f + 0.16f * hash);
                float hMid = hBlade * 0.52f;
                float wBase = widthM * (0.48f + 0.14f * (b % 2));
                float wMid = wBase * 0.66f;

                Vector3 p0L = rootOffset + rot * new Vector3(-wBase, -0.07f, 0f);
                Vector3 p0R = rootOffset + rot * new Vector3( wBase, -0.07f, 0f);
                Vector3 p1L = rootOffset + rot * new Vector3(-wMid, hMid, lean * 0.38f);
                Vector3 p1R = rootOffset + rot * new Vector3( wMid, hMid, lean * 0.38f);
                Vector3 pTip = rootOffset + rot * new Vector3(0f, hBlade, lean);

                int idx = _verts.Count;
                // Outward-and-upward crown normal so meadow tufts shade softly without harsh dark backfaces
                Vector3 n = (rot * new Vector3(0f, 0.86f, -0.51f)).normalized;
                _verts.Add(p0L); _verts.Add(p0R); _verts.Add(p1L); _verts.Add(p1R); _verts.Add(pTip);
                for (int k = 0; k < 5; k++) _norms.Add(n);

                float phase = (seed + b * 0.13f) % 1.0f;
                _uvs.Add(new Vector2(0.01f, phase));
                _uvs.Add(new Vector2(0.01f, phase));
                _uvs.Add(new Vector2(0.46f, phase));
                _uvs.Add(new Vector2(0.46f, phase));
                _uvs.Add(new Vector2(1.00f, phase));

                Color32 bCol = new Color32(baseCol.r, baseCol.g, baseCol.b, 168);
                Color32 midCol = Color32.Lerp(baseCol, tipCol, 0.54f);
                midCol.a = 218;
                Color32 tCol = new Color32(tipCol.r, tipCol.g, tipCol.b, 255);

                _cols.Add(bCol); _cols.Add(bCol);
                _cols.Add(midCol); _cols.Add(midCol);
                _cols.Add(tCol);

                // Cross(p1L - p0L, p1R - p0L) points (0, +Y, -Z), matching n!
                _tris.Add(idx + 0); _tris.Add(idx + 2); _tris.Add(idx + 3);
                _tris.Add(idx + 0); _tris.Add(idx + 3); _tris.Add(idx + 1);
                _tris.Add(idx + 2); _tris.Add(idx + 4); _tris.Add(idx + 3);
            }
        }

        /// <summary>
        /// Watertight toroidal ring or partial circular arc in the local XZ plane around +Y.
        /// Uses analytical outward normals on every quad so 100% of faces wind strictly outward.
        /// </summary>
        public void AddTorusRing(
            Vector3 center,
            float majorRadius,
            float tubeRadius,
            int majorSegments,
            int tubeSegments,
            Color32 color,
            Quaternion? rot = null,
            float arcRadians = Mathf.PI * 2f,
            Vector2 uvMeta = default)
        {
            if (majorRadius <= 1e-4f || tubeRadius <= 1e-4f) return;
            int majSegs = Mathf.Max(6, majorSegments);
            int tubSegs = Mathf.Max(4, tubeSegments);
            float clampedArc = Mathf.Clamp(arcRadians, 0.05f, Mathf.PI * 2f);
            bool closedLoop = clampedArc >= Mathf.PI * 2f - 1e-3f;
            Quaternion q = rot ?? Quaternion.identity;

            Color32 bellyShade = ScaleRgb(color, 0.86f);
            Color32 crownLift = ScaleRgb(color, 1.06f);

            Vector3 EvalPt(float u, float v, out Vector3 outLocal)
            {
                Vector3 radDir = new Vector3(Mathf.Cos(u), 0f, Mathf.Sin(u));
                outLocal = radDir * Mathf.Cos(v) + Vector3.up * Mathf.Sin(v);
                Vector3 localPos = radDir * majorRadius + outLocal * tubeRadius;
                return center + q * localPos;
            }

            for (int i = 0; i < majSegs; i++)
            {
                float u0 = clampedArc * i / majSegs;
                float u1 = closedLoop && (i == majSegs - 1) ? 0f : clampedArc * (i + 1) / majSegs;

                for (int j = 0; j < tubSegs; j++)
                {
                    float v0 = Mathf.PI * 2f * j / tubSegs;
                    float v1 = Mathf.PI * 2f * (j + 1) / tubSegs;

                    Vector3 p00 = EvalPt(u0, v0, out Vector3 n00);
                    Vector3 p10 = EvalPt(u1, v0, out Vector3 n10);
                    Vector3 p11 = EvalPt(u1, v1, out Vector3 n11);
                    Vector3 p01 = EvalPt(u0, v1, out Vector3 n01);

                    Color32 c0 = Color32.Lerp(bellyShade, crownLift, Mathf.Clamp01(Mathf.Sin(v0) * 0.5f + 0.5f));
                    Color32 c1 = Color32.Lerp(bellyShade, crownLift, Mathf.Clamp01(Mathf.Sin(v1) * 0.5f + 0.5f));
                    Vector3 avgOut = q * ((n00 + n10 + n11 + n01) * 0.25f);
                    AddRibbonQuad(p00, p10, p11, p01, c0, c0, c1, c1, uvMeta, uvMeta, uvMeta, uvMeta, avgOut);
                }
            }

            if (!closedLoop)
            {
                Vector3 startCenter = center + q * new Vector3(majorRadius, 0f, 0f);
                Vector3 startNormal = q * Vector3.back;
                Vector3 endCenter = center + q * new Vector3(Mathf.Cos(clampedArc) * majorRadius, 0f, Mathf.Sin(clampedArc) * majorRadius);
                Vector3 endNormal = q * new Vector3(-Mathf.Sin(clampedArc), 0f, Mathf.Cos(clampedArc));

                for (int j = 0; j < tubSegs; j++)
                {
                    float v0 = Mathf.PI * 2f * j / tubSegs;
                    float v1 = Mathf.PI * 2f * (j + 1) / tubSegs;
                    Vector3 s0 = EvalPt(0f, v0, out _);
                    Vector3 s1 = EvalPt(0f, v1, out _);
                    AddTri(startCenter, s1, s0, color, startNormal, uvMeta);

                    Vector3 e0 = EvalPt(clampedArc, v0, out _);
                    Vector3 e1 = EvalPt(clampedArc, v1, out _);
                    AddTri(endCenter, e0, e1, color, endNormal, uvMeta);
                }
            }
        }

        /// <summary>
        /// Traditional Vietnamese woven checkered sedge mat (chiếu cói kẻ ô) with madder-cloth hem border.
        /// </summary>
        public void AddCheckeredSedgeMat(
            Vector3 center,
            float widthX,
            float depthZ,
            int cellsX,
            int cellsZ,
            Color32 cellLight,
            Color32 cellDark,
            Color32 hemBorderCol,
            Quaternion? rot = null,
            float thickness = 0.026f)
        {
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 P(float x, float y, float z) => center + q * new Vector3(x, y, z);

            float hx = Mathf.Max(0.15f, widthX * 0.5f);
            float hz = Mathf.Max(0.15f, depthZ * 0.5f);
            float borderW = Mathf.Clamp(Mathf.Min(widthX, depthZ) * 0.045f, 0.045f, 0.09f);

            // Base woven backing & madder-crimson cloth hem border (viền chiếu đỏ)
            AddBox(P(0f, thickness * 0.5f, 0f), new Vector3(widthX, thickness, depthZ), hemBorderCol, q);

            int nx = Mathf.Clamp(cellsX, 2, 16);
            int nz = Mathf.Clamp(cellsZ, 2, 16);
            float innerW = Mathf.Max(0.08f, widthX - borderW * 2f);
            float innerD = Mathf.Max(0.08f, depthZ - borderW * 2f);
            float cw = innerW / nx;
            float cd = innerD / nz;
            float topY = thickness + 0.004f;
            Vector3 upWorld = q * Vector3.up;

            for (int iz = 0; iz < nz; iz++)
            {
                float z0 = -innerD * 0.5f + iz * cd;
                float z1 = z0 + cd;
                for (int ix = 0; ix < nx; ix++)
                {
                    float x0 = -innerW * 0.5f + ix * cw;
                    float x1 = x0 + cw;
                    Color32 cellCol = ((ix + iz) & 1) == 0 ? cellLight : cellDark;
                    AddQuad(P(x0, topY, z0), P(x0, topY, z1), P(x1, topY, z1), P(x1, topY, z0), cellCol, upWorld);
                }
            }
        }

        /// <summary>
        /// Radial-woven circular bamboo winnowing tray (mẹt tre / nong tre) with concave dish and braided rattan rim.
        /// </summary>
        public void AddWovenBambooTray(
            Vector3 center,
            float radius,
            float rimHeight,
            int sectors,
            Color32 weaveLight,
            Color32 weaveDark,
            Color32 rattanRimCol,
            Quaternion? rot = null)
        {
            if (radius <= 0.03f) return;
            Quaternion q = rot ?? Quaternion.identity;
            int segs = Mathf.Max(8, sectors);
            float rInner = radius * 0.90f;
            float dishDepth = Mathf.Max(0.012f, rimHeight * 0.35f);
            Vector3 upWorld = q * Vector3.up;
            Vector3 downWorld = q * Vector3.down;

            Vector3 P(float x, float y, float z) => center + q * new Vector3(x, y, z);
            Vector3 cTop = P(0f, 0.010f, 0f);
            Vector3 cBot = P(0f, 0.0f, 0f);

            for (int i = 0; i < segs; i++)
            {
                float a0 = Mathf.PI * 2f * i / segs;
                float a1 = Mathf.PI * 2f * (i + 1) / segs;
                Color32 secCol = (i % 2 == 0) ? weaveLight : weaveDark;
                Color32 underCol = ScaleRgb(weaveDark, 0.86f);

                Vector3 i0 = P(Mathf.Cos(a0) * rInner, 0.014f + dishDepth * 0.25f, Mathf.Sin(a0) * rInner);
                Vector3 i1 = P(Mathf.Cos(a1) * rInner, 0.014f + dishDepth * 0.25f, Mathf.Sin(a1) * rInner);
                Vector3 o0 = P(Mathf.Cos(a0) * radius, rimHeight, Mathf.Sin(a0) * radius);
                Vector3 o1 = P(Mathf.Cos(a1) * radius, rimHeight, Mathf.Sin(a1) * radius);

                AddTri(cTop, i1, i0, secCol, upWorld);
                AddQuad(i0, i1, o1, o0, secCol, upWorld);

                Vector3 b0 = P(Mathf.Cos(a0) * rInner, 0.0f, Mathf.Sin(a0) * rInner);
                Vector3 b1 = P(Mathf.Cos(a1) * rInner, 0.0f, Mathf.Sin(a1) * rInner);
                AddTri(cBot, b0, b1, underCol, downWorld);
                Vector3 radOut = q * new Vector3(Mathf.Cos((a0 + a1) * 0.5f), -0.35f, Mathf.Sin((a0 + a1) * 0.5f));
                AddQuad(b0, b1, o1, o0, underCol, radOut);
            }

            AddTorusRing(
                P(0f, rimHeight, 0f),
                radius,
                Mathf.Clamp(radius * 0.052f, 0.014f, 0.028f),
                segs,
                5,
                rattanRimCol,
                q);
        }

        /// <summary>
        /// Sculpted organic stratified karst limestone boulder lobe with horizontal sedimentary bedding ledges,
        /// flared deep slope-anchoring skirt (y = skirtBottomY, e.g. -2.3m), and smooth outward+upward gouache normals.
        /// Sets uv = (0, 0) and vertex alpha = contactAO so GhibliFoliageInstanced shades rock crisply with zero wind sway.
        /// </summary>
        public void AddStratifiedKarstBoulderLobe(
            Vector3 lobeCenter,
            Vector3 clusterOrigin,
            Vector3 radii,
            float skirtBottomY,
            int rings,
            int sectors,
            Color32 buffUpper,
            Color32 slateMid,
            Color32 skirtDark,
            float seed,
            Quaternion? rot = null)
        {
            int domeRings = Mathf.Max(5, rings);
            int skirtRings = 3;
            int totalRings = domeRings + skirtRings;
            int secs = Mathf.Max(8, sectors);
            Quaternion q = rot ?? Quaternion.identity;
            int baseIdx = _verts.Count;

            for (int r = 0; r <= totalRings; r++)
            {
                bool inSkirt = r > domeRings;
                float domeT = Mathf.Clamp01(r / (float)domeRings);
                float vAng = domeT * (Mathf.PI * 0.52f); // Zenith (0) -> slightly past equator (93.6 deg)
                float sinV = Mathf.Sin(vAng);
                float cosV = Mathf.Cos(vAng);

                float skirtT = inSkirt ? (r - domeRings) / (float)skirtRings : 0f;
                float skirtFlare = inSkirt ? Mathf.Lerp(1.0f, 1.16f, skirtT) : 1.0f;

                for (int s = 0; s <= secs; s++)
                {
                    float uAng = Mathf.PI * 2f * s / secs;
                    float cu = Mathf.Cos(uAng);
                    float su = Mathf.Sin(uAng);

                    // Multi-harmonic karst angularity + horizontal sedimentary limestone bedding strata steps
                    float facet1 = Mathf.Sin(cu * 2.3f + su * 1.9f + seed * 4.7f) * 0.12f;
                    float facet2 = Mathf.Cos(uAng * 3.0f - seed * 2.9f) * 0.075f;
                    float facet3 = Mathf.Sin(uAng * 5.0f + domeT * 4.2f + seed * 8.1f) * 0.038f;
                    float strataBand = Mathf.Sin(cosV * Mathf.PI * 3.6f + seed * 1.7f);
                    float strataLedge = strataBand * 0.058f * sinV;

                    float horizScale = (1.0f + facet1 + facet2 + facet3 + strataLedge) * skirtFlare;
                    float localX = cu * sinV * radii.x * horizScale;
                    float localZ = su * sinV * radii.z * horizScale;

                    float domeY = cosV * radii.y * (1.0f + 0.06f * Mathf.Sin(cu * 2.1f - su * 2.4f + seed * 3.3f));
                    // Flatten slight shelf terraces on upper crown so emerald moss cushions seat naturally
                    if (cosV > 0.55f)
                    {
                        domeY -= (cosV - 0.55f) * radii.y * 0.16f;
                    }
                    float localY = inSkirt
                        ? Mathf.Lerp(domeY, skirtBottomY - lobeCenter.y, skirtT)
                        : domeY;

                    Vector3 pos = lobeCenter + q * new Vector3(localX, localY, localZ);

                    Vector3 outVec = pos - new Vector3(clusterOrigin.x, Mathf.Min(pos.y - 0.35f, clusterOrigin.y), clusterOrigin.z);
                    if (outVec.sqrMagnitude < 1e-5f) outVec = Vector3.up;
                    outVec.Normalize();
                    float upLift = inSkirt ? 0.18f : Mathf.Lerp(0.46f, 0.26f, sinV);
                    Vector3 strataTilt = Vector3.up * (strataBand * 0.14f * (inSkirt ? 0f : 1f));
                    Vector3 bakedNormal = (outVec * (1.0f - upLift) + Vector3.up * upLift + strataTilt).normalized;

                    // Stratified warm buff limestone (#9c998e / #aba596) -> weathered slate (#7d837d) -> grounded skirt
                    Color32 rockCol;
                    byte aoByte;
                    if (inSkirt)
                    {
                        rockCol = Color32.Lerp(slateMid, skirtDark, Mathf.Clamp01(skirtT * 0.78f));
                        aoByte = (byte)Mathf.RoundToInt(Mathf.Lerp(236f, 214f, skirtT));
                    }
                    else
                    {
                        float sunStrata = Mathf.Clamp01(cosV * 0.82f + 0.18f + strataBand * 0.12f);
                        rockCol = Color32.Lerp(slateMid, buffUpper, sunStrata);
                        aoByte = (byte)Mathf.RoundToInt(Mathf.Lerp(232f, 255f, Mathf.Clamp01(cosV * 0.85f + 0.15f)));
                    }
                    rockCol.a = aoByte;

                    _verts.Add(pos);
                    _norms.Add(bakedNormal);
                    _uvs.Add(Vector2.zero); // uv.x = 0 -> rigid gouache rock shading, zero wind sway!
                    _cols.Add(rockCol);
                }
            }

            int stride = secs + 1;
            for (int r = 0; r < totalRings; r++)
            {
                for (int s = 0; s < secs; s++)
                {
                    int i0 = baseIdx + r * stride + s;
                    int i1 = i0 + 1;
                    int i2 = i0 + stride + 1;
                    int i3 = i0 + stride;
                    if (r > 0)
                    {
                        _tris.Add(i0); _tris.Add(i1); _tris.Add(i2);
                    }
                    _tris.Add(i0); _tris.Add(i2); _tris.Add(i3);
                }
            }
        }

        /// <summary>
        /// Watertight Kazuo Oga smooth ellipsoid/sphere preserving exact Color32 alpha (nightGlow for spherical festoon bulbs
        /// and lanterns, or opaque 255 for garlic bulbs, brass tacks, fishing bobbers, and water droplets).
        /// </summary>
        public void AddGouacheSphere(
            Vector3 center,
            Vector3 radii,
            int rings,
            int sectors,
            Color32 bottomCol,
            Color32 topCol,
            Quaternion? rot = null,
            Vector2 uvMeta = default)
        {
            rings = Mathf.Max(4, rings);
            sectors = Mathf.Max(6, sectors);
            Quaternion q = rot ?? Quaternion.identity;
            int baseIdx = _verts.Count;

            for (int r = 0; r <= rings; r++)
            {
                float vFrac = r / (float)rings;
                float vAng = Mathf.PI * vFrac;
                float sinV = Mathf.Sin(vAng);
                float cosV = Mathf.Cos(vAng);
                Color32 ringCol = Color32.Lerp(bottomCol, topCol, Mathf.Clamp01(cosV * 0.5f + 0.5f));

                for (int s = 0; s <= sectors; s++)
                {
                    float uAng = Mathf.PI * 2f * s / sectors;
                    float cu = Mathf.Cos(uAng);
                    float su = Mathf.Sin(uAng);
                    Vector3 unit = new Vector3(sinV * cu, cosV, sinV * su);
                    Vector3 localPos = new Vector3(unit.x * radii.x, unit.y * radii.y, unit.z * radii.z);
                    Vector3 localNorm = new Vector3(
                        unit.x / Mathf.Max(1e-4f, radii.x),
                        unit.y / Mathf.Max(1e-4f, radii.y),
                        unit.z / Mathf.Max(1e-4f, radii.z)).normalized;

                    _verts.Add(center + q * localPos);
                    _norms.Add((q * localNorm).normalized);
                    _uvs.Add(uvMeta);
                    _cols.Add(ringCol);
                }
            }

            int stride = sectors + 1;
            for (int r = 0; r < rings; r++)
            {
                for (int s = 0; s < sectors; s++)
                {
                    int i0 = baseIdx + r * stride + s;
                    int i1 = i0 + 1;
                    int i2 = i0 + stride + 1;
                    int i3 = i0 + stride;
                    if (r > 0)
                    {
                        _tris.Add(i0); _tris.Add(i1); _tris.Add(i2);
                    }
                    if (r < rings - 1)
                    {
                        _tris.Add(i0); _tris.Add(i2); _tris.Add(i3);
                    }
                }
            }
        }

        /// <summary>
        /// Framed Tày phên nứa diagonal herringbone split-bamboo wall trim panel (facing local +Z, or double-sided).
        /// </summary>
        public void AddPhenNuaWeavePanel(
            Vector3 center,
            float widthX,
            float heightY,
            Color32 bambooLight,
            Color32 bambooDark,
            Color32 frameTimber,
            Quaternion? rot = null,
            bool doubleSided = false)
        {
            if (widthX <= 0.12f || heightY <= 0.12f) return;
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 P(float x, float y, float z) => center + q * new Vector3(x, y, z);

            float hx = widthX * 0.5f;
            float hy = heightY * 0.5f;
            const float frameT = 0.045f;
            const float frameD = 0.048f;

            // Perimeter timber bay framing trim + horizontal mid-rail batten
            AddBox(P(0f,  hy - frameT * 0.5f, 0f), new Vector3(widthX, frameT, frameD), frameTimber, q);
            AddBox(P(0f, -hy + frameT * 0.5f, 0f), new Vector3(widthX, frameT, frameD), frameTimber, q);
            AddBox(P(-hx + frameT * 0.5f, 0f, 0f), new Vector3(frameT, heightY, frameD), frameTimber, q);
            AddBox(P( hx - frameT * 0.5f, 0f, 0f), new Vector3(frameT, heightY, frameD), frameTimber, q);
            AddBox(P(0f, 0f, 0.004f), new Vector3(widthX - frameT, 0.036f, frameD * 0.88f), frameTimber, q);

            // Diagonal herringbone split-bamboo battens (nan nứa đan chéo chữ nhân)
            float innerW = Mathf.Max(0.08f, widthX - frameT * 2.2f);
            float innerH = Mathf.Max(0.08f, heightY - frameT * 2.2f);
            int cols = Mathf.Clamp(Mathf.RoundToInt(innerW / 0.34f), 2, 10);
            float cellW = innerW / cols;
            float rowH = innerH * 0.46f;
            float zSides = doubleSided ? 2f : 1f;

            for (int side = 0; side < (int)zSides; side++)
            {
                float zOff = (side == 0) ? 0.016f : -0.016f;
                for (int r = 0; r < 2; r++)
                {
                    float yMid = (r == 0) ? -innerH * 0.25f : innerH * 0.25f;
                    for (int c = 0; c < cols; c++)
                    {
                        float xMid = -innerW * 0.5f + (c + 0.5f) * cellW;
                        bool zig = ((c + r) & 1) == 0;
                        float angDeg = zig ? 38f : -38f;
                        float stripLen = Mathf.Min(cellW, rowH) * 1.12f;
                        Color32 stripCol = zig ? bambooLight : bambooDark;
                        AddBox(
                            P(xMid, yMid, zOff),
                            new Vector3(0.034f, stripLen, 0.016f),
                            stripCol,
                            q * Quaternion.Euler(0f, 0f, angDeg));
                    }
                }
            }
        }

        /// <summary>
        /// Traditional 8-pointed Tày geometric brocade sun-diamond star motif (hoa văn mặt trời 8 cánh)
        /// oriented with outward face along faceRot * Vector3.forward.
        /// </summary>
        public void AddTayEightPointStarMedallion(
            Vector3 center,
            Quaternion faceRot,
            float radius,
            float depth,
            Color32 starPrimary,
            Color32 starSecondary,
            Color32 coreCol)
        {
            if (radius <= 0.01f) return;
            Vector3 outN = faceRot * Vector3.forward;
            float sq = radius * 1.38f;
            float innerSq = radius * 0.72f;
            float coreSq = radius * 0.34f;

            AddBox(center, new Vector3(sq, sq, depth), starPrimary, faceRot);
            AddBox(center + outN * (depth * 0.16f), new Vector3(sq, sq, depth), starSecondary, faceRot * Quaternion.Euler(0f, 0f, 45f));
            AddBox(center + outN * (depth * 0.34f), new Vector3(innerSq, innerSq, depth), coreCol, faceRot * Quaternion.Euler(0f, 0f, 45f));
            AddBox(center + outN * (depth * 0.50f), new Vector3(coreSq, coreSq, depth), starPrimary, faceRot);
        }

        /// <summary>
        /// Layered Tày mái cọ palm-thatch eave fringe (diềm lá cọ xòe) along a roof eave edge.
        /// Emits double-sided overlapping palm-frond fan scallops with clean outward gouache shading.
        /// </summary>
        public void AddPalmThatchEaveFringe(
            Vector3 eaveStart,
            Vector3 eaveEnd,
            Vector3 outwardHoriz,
            float dropLength,
            float flareOut,
            int frondCount,
            Color32 thatchLight,
            Color32 thatchDark)
        {
            Vector3 span = eaveEnd - eaveStart;
            float totalLen = span.magnitude;
            if (totalLen <= 0.10f || frondCount < 2) return;

            Vector3 along = span / totalLen;
            Vector3 outDir = outwardHoriz;
            outDir.y = 0f;
            if (outDir.sqrMagnitude < 1e-6f) outDir = Vector3.Cross(Vector3.up, along);
            outDir.Normalize();

            Vector3 upperFaceNormal = (outDir * 0.68f + Vector3.up * 0.73f).normalized;
            Vector3 underFaceNormal = -upperFaceNormal;
            Color32 underCol = ScaleRgb(thatchDark, 0.84f);

            int cnt = Mathf.Max(2, frondCount);
            float step = totalLen / cnt;

            for (int i = 0; i < cnt; i++)
            {
                float uMid = (i + 0.5f) / cnt;
                Vector3 rootCenter = Vector3.Lerp(eaveStart, eaveEnd, uMid);
                float vary = ((i * 7) % 3) * 0.09f;
                float halfW = step * 0.62f;
                float dLen = dropLength * (0.90f + vary);
                float fOut = flareOut * (0.92f + vary * 0.8f);
                Color32 topCol = (i % 2 == 0) ? thatchLight : Color32.Lerp(thatchLight, thatchDark, 0.55f);
                Color32 tipCol = ScaleRgb(topCol, 1.08f);

                Vector3 rL = rootCenter - along * halfW + Vector3.up * 0.025f;
                Vector3 rR = rootCenter + along * halfW + Vector3.up * 0.025f;
                Vector3 mL = rootCenter - along * (halfW * 0.82f) + outDir * (fOut * 0.62f) - Vector3.up * (dLen * 0.54f);
                Vector3 mR = rootCenter + along * (halfW * 0.82f) + outDir * (fOut * 0.62f) - Vector3.up * (dLen * 0.54f);
                Vector3 tip = rootCenter + along * (((i % 2 == 0) ? 1f : -1f) * step * 0.08f) + outDir * fOut - Vector3.up * dLen;

                // Upper sunlit palm-frond fan + pointed frond tip
                AddRibbonQuad(rL, rR, mR, mL, thatchDark, thatchDark, topCol, topCol, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, upperFaceNormal);
                AddShadedTri(mL, mR, tip, topCol, topCol, tipCol, Vector2.zero, Vector2.right, Vector2.up, upperFaceNormal);

                // Underside shaded soffit face (thickened by 1.6cm so zero z-fighting)
                Vector3 off = underFaceNormal * 0.016f;
                AddQuad(rR + off, rL + off, mL + off, mR + off, underCol, underFaceNormal);
                AddTri(mR + off, mL + off, tip + off, underCol, underFaceNormal);
            }
        }

        /// <summary>
        /// Woven mái cọ palm-thatch ridge saddle cap (bờ nóc lá cọ) pinned with crossed bamboo saddle-straps (nẹp tre kẹp nóc).
        /// </summary>
        public void AddThatchRidgeSaddleCap(
            Vector3 ridgeStart,
            Vector3 ridgeEnd,
            float capRadius,
            int saddlePairCount,
            Color32 thatchCapCol,
            Color32 bambooPinCol,
            Color32 rattanTieCol)
        {
            Vector3 span = ridgeEnd - ridgeStart;
            float len = span.magnitude;
            if (len <= 0.12f) return;

            Vector3 axis = span / len;
            Vector3 side = Vector3.Cross(Vector3.up, axis);
            if (side.sqrMagnitude < 1e-6f) side = Vector3.forward;
            side.Normalize();
            Quaternion ridgeRot = Quaternion.LookRotation(side, Vector3.up);

            // Plump bundled thatch ridge roll along the crest
            AddTubeAlongPolyline(
                new[] { ridgeStart - axis * 0.14f, (ridgeStart + ridgeEnd) * 0.5f + Vector3.up * 0.02f, ridgeEnd + axis * 0.14f },
                capRadius,
                capRadius,
                7,
                ScaleRgb(thatchCapCol, 0.92f),
                ScaleRgb(thatchCapCol, 1.05f),
                capEnds: true);

            int pins = Mathf.Clamp(saddlePairCount, 2, 14);
            float pinLen = capRadius * 5.2f;
            for (int p = 0; p < pins; p++)
            {
                float t = pins == 1 ? 0.5f : Mathf.Lerp(0.08f, 0.92f, p / (float)(pins - 1));
                Vector3 apex = Vector3.Lerp(ridgeStart, ridgeEnd, t) + Vector3.up * (capRadius * 0.78f);
                Vector3 footA = apex + side * (pinLen * 0.64f) - Vector3.up * (pinLen * 0.72f);
                Vector3 footB = apex - side * (pinLen * 0.64f) - Vector3.up * (pinLen * 0.72f);
                Vector3 hornA = apex - side * (capRadius * 1.15f) + Vector3.up * (capRadius * 1.05f);
                Vector3 hornB = apex + side * (capRadius * 1.15f) + Vector3.up * (capRadius * 1.05f);

                AddTubeAlongPolyline(new[] { footA, apex, hornA }, 0.024f, 0.018f, 4, bambooPinCol, ScaleRgb(bambooPinCol, 1.12f));
                AddTubeAlongPolyline(new[] { footB, apex, hornB }, 0.024f, 0.018f, 4, bambooPinCol, ScaleRgb(bambooPinCol, 1.12f));
                AddTorusRing(apex, capRadius * 0.36f, 0.014f, 6, 4, rattanTieCol, ridgeRot * Quaternion.Euler(90f, 0f, 0f));
            }
        }

        /// <summary>
        /// Traditional Tày / Thái carved crossed-horn gable ridge finial (khau cút) with serrated cloud notches & central lotus pin.
        /// </summary>
        public void AddCarvedKhauCutFinial(
            Vector3 ridgeApexPos,
            Quaternion roofRot,
            float endSignX,
            float scale,
            Color32 darkTimber,
            Color32 carvedWarm,
            Color32 accentTip)
        {
            float s = Mathf.Max(0.25f, scale);
            Quaternion q = roofRot;
            Vector3 P(float x, float y, float z) => ridgeApexPos + q * new Vector3(x * s, y * s, z * s);

            // Carved saddle pedestal boss straddling the ridge beam end
            AddBox(P(0f, -0.06f, 0f), new Vector3(0.22f * s, 0.20f * s, 0.28f * s), darkTimber, q);
            AddBox(P(endSignX * 0.05f, 0.04f, 0f), new Vector3(0.16f * s, 0.14f * s, 0.22f * s), carvedWarm, q);

            // Sweeping crossed buffalo-horn / crescent-bird blades flaring gracefully upward & outward along +-Z
            float cantX = endSignX * 0.08f;
            foreach (float dirZ in new[] { -1f, 1f })
            {
                Vector3[] hornSpine =
                {
                    P(-cantX * 0.4f, -0.26f, -dirZ * 0.22f),
                    P( 0.00f,         0.06f,  0.00f),
                    P( cantX * 0.55f, 0.42f,  dirZ * 0.24f),
                    P( cantX * 0.95f, 0.78f,  dirZ * 0.40f),
                    P( cantX * 1.18f, 1.06f,  dirZ * 0.34f)
                };
                AddTubeAlongPolyline(hornSpine, 0.052f * s, 0.018f * s, 5, darkTimber, carvedWarm);

                // Carved inner cloud/fern serration notches + gilded/painted tip finial
                for (int n = 0; n < 3; n++)
                {
                    float nt = 0.32f + n * 0.24f;
                    Vector3 basePt = Vector3.Lerp(hornSpine[1], hornSpine[4], nt);
                    AddBox(
                        basePt + q * new Vector3(cantX * 0.15f * s, 0.04f * s, -dirZ * 0.045f * s),
                        new Vector3(0.036f * s, 0.075f * s, 0.065f * s),
                        carvedWarm,
                        q * Quaternion.Euler(dirZ * -28f, 0f, 0f));
                }
                AddGouacheSphere(hornSpine[4], new Vector3(0.032f * s, 0.044f * s, 0.032f * s), 4, 6, carvedWarm, accentTip, q);
            }

            // Central carved solar medallion & lotus-bud spire at the X crossing
            AddTorusRing(P(endSignX * 0.055f, 0.10f, 0f), 0.085f * s, 0.018f * s, 8, 4, accentTip, q * Quaternion.Euler(0f, 0f, 90f));
            AddCylinderY(P(0f, 0.06f, 0f), 0.52f * s, 0.030f * s, 0.012f * s, 6, carvedWarm, q);
            AddGouacheSphere(P(0f, 0.60f, 0f), new Vector3(0.042f * s, 0.062f * s, 0.042f * s), 4, 6, carvedWarm, accentTip, q);
        }

        /// <summary>
        /// Open-lattice woven bamboo & rattan protective bottle-jacket (rọ tre / áo đan mây bọc chum rượu)
        /// hugging an earthenware jar with foot ring, belly hoops, meridian staves, and twin braided ear handles.
        /// </summary>
        public void AddWovenBambooJarJacket(
            Vector3 basePos,
            float height,
            float baseRadius,
            float bellyRadius,
            float neckRadius,
            int meridians,
            Color32 rattanDark,
            Color32 bambooLight,
            Quaternion? rot = null)
        {
            if (height <= 0.08f) return;
            Quaternion q = rot ?? Quaternion.identity;
            Vector3 P(float x, float y, float z) => basePos + q * new Vector3(x, y, z);

            float yFoot = height * 0.05f;
            float yLowBelly = height * 0.34f;
            float yHighBelly = height * 0.62f;
            float yShoulder = height * 0.84f;

            float rFoot = baseRadius * 1.04f;
            float rLow = bellyRadius * 0.96f;
            float rHigh = bellyRadius * 1.03f;
            float rShld = neckRadius * 1.06f;

            // 4 Horizontal braided rattan & split-bamboo compression hoops
            AddTorusRing(P(0f, yFoot, 0f), rFoot, 0.016f, 10, 4, rattanDark, q);
            AddTorusRing(P(0f, yLowBelly, 0f), rLow, 0.014f, 10, 4, bambooLight, q);
            AddTorusRing(P(0f, yHighBelly, 0f), rHigh, 0.015f, 10, 4, rattanDark, q);
            AddTorusRing(P(0f, yShoulder, 0f), rShld, 0.015f, 10, 4, bambooLight, q);

            // Diagonally crossed open-lattice bamboo meridian staves hugging the jar belly
            int cnt = Mathf.Clamp(meridians, 6, 14);
            for (int m = 0; m < cnt; m++)
            {
                float a0 = (m / (float)cnt) * Mathf.PI * 2f;
                float twist = (Mathf.PI / cnt) * ((m % 2 == 0) ? 0.85f : -0.85f);
                float a1 = a0 + twist * 0.45f;
                float a2 = a0 + twist * 0.85f;
                float a3 = a0 + twist;
                Color32 staveCol = (m % 2 == 0) ? bambooLight : rattanDark;
                AddTubeAlongPolyline(
                    new[]
                    {
                        P(Mathf.Cos(a0) * rFoot, yFoot,      Mathf.Sin(a0) * rFoot),
                        P(Mathf.Cos(a1) * rLow,  yLowBelly,  Mathf.Sin(a1) * rLow),
                        P(Mathf.Cos(a2) * rHigh, yHighBelly, Mathf.Sin(a2) * rHigh),
                        P(Mathf.Cos(a3) * rShld, yShoulder,  Mathf.Sin(a3) * rShld)
                    },
                    0.011f,
                    0.009f,
                    3,
                    rattanDark,
                    staveCol);
            }

            // Twin braided rattan shoulder carry-handles (quai xách chum rượu)
            foreach (float sideX in new[] { -1f, 1f })
            {
                AddTorusRing(
                    P(sideX * (rHigh * 0.95f), (yHighBelly + yShoulder) * 0.5f, 0f),
                    height * 0.095f,
                    0.013f,
                    7,
                    4,
                    rattanDark,
                    q * Quaternion.Euler(0f, 90f, sideX > 0f ? -90f : 90f),
                    Mathf.PI);
            }
        }

        public Mesh ToMesh(string meshName)
        {
            Mesh m = new Mesh { name = meshName };
            if (_verts.Count > 65000)
            {
                m.indexFormat = IndexFormat.UInt32;
            }
            m.SetVertices(_verts);
            m.SetNormals(_norms);
            m.SetUVs(0, _uvs);
            m.SetColors(_cols);
            m.SetTriangles(_tris, 0, calculateBounds: true);
            return m;
        }
    }
}
