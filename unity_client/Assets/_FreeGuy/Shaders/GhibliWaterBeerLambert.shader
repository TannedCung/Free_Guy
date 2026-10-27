Shader "FreeGuy/GhibliWaterBeerLambert"
{
    Properties
    {
        _BathymetryFlow ("Bathymetry (R=Res, G=River) & Flow (B,A)", 2D) = "gray" {}
        _ShallowColor ("Shallow Turquoise Jade", Color) = (0.322, 0.812, 0.753, 0.88)
        _MidColor ("Mid River Teal", Color) = (0.141, 0.525, 0.557, 0.95)
        _DeepColor ("Deep Reservoir Cobalt-Emerald", Color) = (0.086, 0.329, 0.388, 0.98)
        _FoamColor ("Shoreline Gouache Foam", Color) = (0.957, 0.969, 0.961, 1.0)
        _WorldBounds ("World Width/Depth/OffsetX/OffsetZ", Vector) = (1440, 1120, -720, -560)
        _IsReservoir ("1=Reservoir (R), 0=Tailrace/River (G)", Float) = 1.0
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent-10" "RenderPipeline"="UniversalPipeline" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off

        Pass
        {
            Name "WaterForward"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag

            #include "Includes/GhibliLighting.hlsl"

            TEXTURE2D(_BathymetryFlow); SAMPLER(sampler_BathymetryFlow);

            CBUFFER_START(UnityPerMaterial)
                float4 _ShallowColor;
                float4 _MidColor;
                float4 _DeepColor;
                float4 _FoamColor;
                float4 _WorldBounds;
                float _IsReservoir;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float2 worldUV    : TEXCOORD1;
            };

            // Non-periodic cellular Voronoi facets for sunlit shallow caustics & painterly wave glints
            float GhibliWaterVoronoi(float2 p, float animRate)
            {
                float result = 1.0;
                if (_FreeGuyNoiseLutReady > 0.5)
                {
                    float2 drift = float2(_FreeGuyTime * animRate * 0.035, -_FreeGuyTime * animRate * 0.027);
                    float a = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125 + drift, 0).a;
                    float b = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, (p * 1.37 + float2(7.1, 3.3)) * 0.03125 - drift * 0.85, 0).a;
                    result = min(a, b) * 1.15;
                }
                else
                {
                    float2 ip = floor(p);
                    float2 fp = frac(p);
                    float minDist = 1.0;
                    [unroll]
                    for (int j = -1; j <= 1; j++)
                    {
                        [unroll]
                        for (int i = -1; i <= 1; i++)
                        {
                            float2 nb = float2((float)i, (float)j);
                            float h1 = GhibliHash21(ip + nb);
                            float h2 = GhibliHash21(ip + nb + float2(17.3, 9.1));
                            float2 pt = nb + 0.5 + 0.36 * sin(_FreeGuyTime * animRate + 6.28318 * float2(h1, h2));
                            minDist = min(minDist, length(pt - fp));
                        }
                    }
                    result = minDist;
                }
                return result;
            }

            // Discrete 4-point Studio Ghibli anime diamond/star sun-glint sparkles
            float GhibliDiamondSparkle(float2 worldXZ, float cellSize, float timeSec, float seedOffset)
            {
                float2 p = worldXZ / cellSize + float2(seedOffset * 13.7, seedOffset * 7.3);
                float2 ip = floor(p);
                float2 fp = frac(p);
                float h1 = GhibliHash21(ip + float2(3.1, 8.7));
                float h2 = GhibliHash21(ip + float2(21.4, 15.9));
                float hPhase = GhibliHash21(ip + float2(43.2, 11.5));

                float activeCell = step(0.86, h1);
                float2 center = float2(0.28, 0.28) + 0.44 * float2(h2, frac(h1 * 7.13));
                float2 d = fp - center;
                float ang = (h2 - 0.5) * 0.36;
                float ca = cos(ang);
                float sa = sin(ang);
                float2 rd = float2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);

                float twinkle = pow(max(0.5 + 0.5 * sin(timeSec * (2.3 + 2.0 * h2) + hPhase * 6.28318), 0.0001), 8.0);
                float starRays = exp(-abs(rd.x) * 26.0 - abs(rd.y) * 5.2)
                    + exp(-abs(rd.y) * 26.0 - abs(rd.x) * 5.2);
                float coreDot = exp(-length(rd) * 18.0) * 1.25;
                return activeCell * twinkle * clamp(starRays * 0.90 + coreDot, 0.0, 2.2);
            }

            // Streamlined Studio Ghibli river carp / cá lăng silhouette with S-curve tail undulation
            float EvaluateSingleFishBody(float2 deltaMeters, float2 swimDir, float fishLen, float wagPhase)
            {
                float2 rightDir = float2(swimDir.y, -swimDir.x);
                float along = dot(deltaMeters, swimDir);
                float across = dot(deltaMeters, rightDir);
                if (abs(along) > fishLen * 0.68 || abs(across) > fishLen * 0.28)
                {
                    return 0.0;
                }

                float u = along / max(0.05, fishLen * 0.5); // +1.0 = snout, -0.70 = peduncle, -1.20 = tail tips
                float wagAmp = (0.040 * fishLen) * saturate((0.82 - u) * 0.72);
                float spineOffset = sin(wagPhase - u * 2.85) * wagAmp;
                float lat = abs(across - spineOffset);

                // Teardrop spindle body
                float tBody = saturate((1.0 - u) / 1.74);
                float bodyHalfW = fishLen * (0.142 * sin(pow(max(tBody, 0.0001), 0.62) * 3.14159265)
                    + 0.025 * smoothstep(0.55, 0.95, tBody));
                float inBody = step(-0.74, u) * step(u, 1.0)
                    * (1.0 - smoothstep(bodyHalfW * 0.64, bodyHalfW + 0.018, lat));

                // Swept pectoral fins
                float tFin = saturate((u - 0.04) / 0.34);
                float finHalfW = fishLen * 0.205 * sin(tFin * 3.14159265);
                float inPectoral = step(0.04, u) * step(u, 0.38)
                    * (1.0 - smoothstep(finHalfW * 0.55, finHalfW + 0.015, lat)) * 0.52;

                // Forked V-caudal tail fin
                float tTail = saturate((-0.66 - u) / 0.54);
                float tailOuterW = fishLen * lerp(0.028, 0.145, tTail);
                float tailNotchW = fishLen * smoothstep(0.40, 1.0, tTail) * 0.068;
                float inTail = step(-1.20, u) * step(u, -0.66)
                    * (1.0 - smoothstep(tailOuterW * 0.72, tailOuterW + 0.016, lat))
                    * smoothstep(tailNotchW * 0.45, tailNotchW + 0.015, lat);

                return saturate(max(max(inBody, inPectoral), inTail));
            }

            // Glitch-free single-cell cruising fish pairs (orbit stays inside cell margin -> zero boundary clipping!)
            float SampleShallowFishSchoolLayer(float2 seabedXZ, float cellSize, float seedOffset)
            {
                float2 p = seabedXZ / cellSize + float2(seedOffset * 11.3, -seedOffset * 7.9);
                float2 ip = floor(p);
                float2 fp = frac(p);

                float hAct = GhibliHash21(ip + float2(5.1, 13.7));
                if (hAct < 0.46)
                {
                    return 0.0;
                }

                float hRot = GhibliHash21(ip + float2(19.3, 4.7));
                float hSpd = GhibliHash21(ip + float2(31.7, 23.1));
                float hPhs = GhibliHash21(ip + float2(47.9, 11.2));

                float angCell = hRot * 6.2831853;
                float ca = cos(angCell);
                float sa = sin(angCell);
                float rate = 0.34 + 0.24 * hSpd;
                float t = _FreeGuyTime * rate + hPhs * 6.2831853;

                float rx = 0.22 * cellSize;
                float rz = 0.16 * cellSize;
                float2 localPos1 = float2(rx * sin(t), rz * cos(t));
                float2 localVel1 = float2(rx * cos(t), -rz * sin(t));
                float2 orbit1 = float2(localPos1.x * ca - localPos1.y * sa, localPos1.x * sa + localPos1.y * ca);
                float2 dir1 = normalize(float2(localVel1.x * ca - localVel1.y * sa, localVel1.x * sa + localVel1.y * ca));

                float2 sampleM = (fp - float2(0.5, 0.5)) * cellSize;
                float fishLen = lerp(0.44, 0.64, frac(hAct * 7.31));
                float wagPhase = _FreeGuyTime * (6.2 + 2.5 * hSpd) + hPhs * 12.566;

                float silhouette = EvaluateSingleFishBody(sampleM - orbit1, dir1, fishLen, wagPhase);
                if (hSpd > 0.42)
                {
                    float t2 = t - 0.56;
                    float2 localPos2 = float2(rx * sin(t2), rz * cos(t2) + 0.088 * cellSize);
                    float2 localVel2 = float2(rx * cos(t2), -rz * sin(t2));
                    float2 orbit2 = float2(localPos2.x * ca - localPos2.y * sa, localPos2.x * sa + localPos2.y * ca);
                    float2 dir2 = normalize(float2(localVel2.x * ca - localVel2.y * sa, localVel2.x * sa + localVel2.y * ca));
                    float companion = EvaluateSingleFishBody(sampleM - orbit2, dir2, fishLen * 0.80, wagPhase + 1.85);
                    silhouette = max(silhouette, companion * 0.88);
                }
                return silhouette;
            }

            // Habitat envelope covering Floating Aquaculture Coves (x in [-20..120], z in [400..560]) & Riverside Piers
            float SampleCoveAndPierFishHabitat(float2 posXZ, float isRes)
            {
                if (isRes > 0.5)
                {
                    float coveBox = smoothstep(-42.0, -16.0, posXZ.x) * (1.0 - smoothstep(116.0, 142.0, posXZ.x))
                        * smoothstep(378.0, 402.0, posXZ.y) * (1.0 - smoothstep(556.0, 578.0, posXZ.y));
                    float dHaoNam = length(posXZ - float2(-284.85, 263.97));
                    float dCauCa  = length(posXZ - float2(494.59, -426.49));
                    float pierZones = max(1.0 - smoothstep(28.0, 66.0, dHaoNam), 1.0 - smoothstep(28.0, 66.0, dCauCa));
                    return saturate(max(coveBox, pierZones));
                }

                // Downstream Sông Gâm riverside piers: La Cà Quán, Cọn Nước waterwheels, Tày Watermill & Bridge piers
                float2 segA = float2(-648.0, -430.0);
                float2 segB = float2(-452.0, -360.0);
                float2 ab = segB - segA;
                float tSeg = saturate(dot(posXZ - segA, ab) / max(1.0, dot(ab, ab)));
                float dRiverCorridor = length(posXZ - (segA + ab * tSeg));
                return 1.0 - smoothstep(36.0, 78.0, dRiverCorridor);
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float windStr = (_FreeGuyAtmosphereExtra.w > 0.5 || _FreeGuyWindParams.z > 0.01) ? _FreeGuyWindParams.z : 0.42;
                float freqScale = lerp(2.1, 1.0, saturate(_IsReservoir));
                float wave = sin(posWS.x * 0.075 + _FreeGuyTime * 1.45 * freqScale)
                    * cos(posWS.z * 0.068 - _FreeGuyTime * 1.18 * freqScale)
                    * (0.018 + 0.018 * windStr);
                posWS.y += wave;

                OUT.positionWS = posWS;
                OUT.positionCS = TransformWorldToHClip(posWS);
                OUT.worldUV = (posWS.xz - _WorldBounds.zw) / max(float2(1.0, 1.0), _WorldBounds.xy);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float quality = GhibliEffectiveQuality();
                float isRes = saturate(_IsReservoir);
                float isTail = 1.0 - isRes;
                float2 uvClamped = clamp(IN.worldUV, 0.001, 0.999);

                // 5-tap smooth filter on 512x512 Bathymetry & Flow LUT for silky organic shorelines & flow streamlines
                float4 bathyC = SAMPLE_TEXTURE2D(_BathymetryFlow, sampler_BathymetryFlow, uvClamped);
                float4 bathySmooth = bathyC;
                if (quality >= 0.5)
                {
                    float2 texel = float2(1.75 / 512.0, 1.75 / 512.0);
                    float4 bathyL = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped - float2(texel.x, 0.0), 0.001, 0.999), 0);
                    float4 bathyR = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped + float2(texel.x, 0.0), 0.001, 0.999), 0);
                    float4 bathyD = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped - float2(0.0, texel.y), 0.001, 0.999), 0);
                    float4 bathyU = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped + float2(0.0, texel.y), 0.001, 0.999), 0);
                    bathySmooth = (bathyC * 2.0 + bathyL + bathyR + bathyD + bathyU) / 6.0;
                }

                // Signed depth encoded in compile_region.py as (depth_m + 4.0) / 30.0
                float rawChannel = lerp(bathySmooth.g, bathySmooth.r, isRes);
                float signedDepthM = rawChannel * 30.0 - 4.0;

                // Outside core [-720..720, -560..560]:
                // - Reservoir extends ONLY upstream NE of the dam waterproof barrier (opaque skirt mountains Z-occlude peaks > 92m)
                // - Tailrace/River continues ONLY out the SW Sông Gâm gorge
                float2 halfCore = _WorldBounds.xy * 0.5;
                float2 overCore = max(float2(0.0, 0.0), abs(IN.positionWS.xz) - halfCore);
                float outBlend = smoothstep(0.0, 36.0, max(overCore.x, overCore.y));
                if (outBlend > 0.001)
                {
                    float damUpstreamSide = IN.positionWS.x * 0.76 + IN.positionWS.z * 0.65;
                    if (isRes > 0.5)
                    {
                        float openResDepth = (damUpstreamSide > 132.0) ? 14.0 : -4.0;
                        signedDepthM = lerp(signedDepthM, openResDepth, outBlend);
                    }
                    else
                    {
                        bool swRiverExit = (damUpstreamSide < -320.0) && (IN.positionWS.x < -280.0);
                        if (!swRiverExit)
                        {
                            signedDepthM = lerp(signedDepthM, -4.0, outBlend);
                        }
                    }
                }

                // STRICT DRY-LAND CLIP: 92m reservoir & 42m tailrace NEVER bleed over shores, dam, or downstream valleys!
                clip(signedDepthM + 0.05);
                float depthM = max(0.0, signedDepthM);

                // Smooth flow vector (Unity LH: reservoir drifts gently SW toward weir/intake; Sông Gâm surges SW)
                float2 analyticFlow = isRes > 0.5
                    ? normalize(float2(-0.55, -0.45))
                    : normalize(float2(-0.74, -0.67));
                float2 rawFlow = bathySmooth.ba * 2.0 - 1.0;
                float rawFlowLen = length(rawFlow);
                float2 flowDir = (rawFlowLen > 0.08 && outBlend < 0.95)
                    ? normalize(lerp(rawFlow / rawFlowLen, analyticFlow, 0.25 + 0.75 * outBlend))
                    : analyticFlow;
                float2 perpDir = float2(-flowDir.y, flowDir.x);

                // Energetic downstream hydraulic hotspots (Plunge Pool, Powerhouse Tailrace, Confluence, Cầu Sông Gâm)
                float dPlunge = length(IN.positionWS.xz - float2(-219.6, -63.2));
                float dPowerhouse = length(IN.positionWS.xz - float2(-42.0, 28.0));
                float dConfluence = length(IN.positionWS.xz - float2(-201.4, -256.1));
                float dBridge = length(IN.positionWS.xz - float2(-575.0, -405.0));

                float rapidHotspot = isTail * saturate(
                    (1.0 - smoothstep(18.0, 95.0, dPlunge)) * 0.95 +
                    (1.0 - smoothstep(14.0, 92.0, dPowerhouse)) * 0.85 +
                    (1.0 - smoothstep(16.0, 90.0, dConfluence)) * 0.78 +
                    (1.0 - smoothstep(14.0, 88.0, dBridge)) * 0.68);

                // 1. 3-Stop Beer-Lambert Optical Absorption:
                //    Shallow turquoise-jade (#52cfc0) -> Mid river teal (#24868e) -> Deep cobalt-emerald (#165463)
                half3 shallowPigment = GhibliSRGB(0.322, 0.812, 0.753); // #52cfc0
                half3 midPigment     = GhibliSRGB(0.141, 0.525, 0.557); // #24868e
                half3 deepPigment    = GhibliSRGB(0.086, 0.329, 0.388); // #165463

                // Blend material Color properties (already Linear in Unity) with exact Kazuo Oga reference stops
                half3 colShallow = lerp(shallowPigment, (half3)_ShallowColor.rgb, 0.5h);
                half3 colMid     = lerp(midPigment,     (half3)_MidColor.rgb,     0.5h);
                half3 colDeep    = lerp(deepPigment,    (half3)_DeepColor.rgb,    0.5h);

                float tMid  = saturate(1.0 - exp(-depthM * 0.58));
                float tDeep = saturate(1.0 - exp(-max(0.0, depthM - 1.35) * 0.28));
                half3 dayWaterBody = lerp(colShallow, colMid, (half)tMid);
                dayWaterBody = lerp(dayWaterBody, colDeep, (half)(tDeep * 0.92));

                // 2. Glitch-Free Dual-Phase Cosine Valve Flow Advection (zero UV stretch or loop snap!)
                float cycleRate = lerp(0.115, 0.068, isRes);
                float phase0 = frac(_FreeGuyTime * cycleRate);
                float phase1 = frac(_FreeGuyTime * cycleRate + 0.5);
                float w0 = 0.5 - 0.5 * cos(phase0 * 6.2831853);
                float advectSpan = lerp(34.0, 4.2, isRes);

                float2 windDir = length(_FreeGuyWindParams.xy) > 0.01 ? normalize(_FreeGuyWindParams.xy) : float2(0.82, 0.57);
                float windStr = (_FreeGuyAtmosphereExtra.w > 0.5 || _FreeGuyWindParams.z > 0.01) ? _FreeGuyWindParams.z : 0.42;
                float2 contDrift = analyticFlow * (_FreeGuyTime * lerp(1.55, 0.16, isRes));

                float2 advXZ0 = IN.positionWS.xz - flowDir * ((phase0 - 0.5) * advectSpan) - contDrift;
                float2 advXZ1 = IN.positionWS.xz - flowDir * ((phase1 - 0.5) * advectSpan) - contDrift + float2(37.3, 19.7);

                float rA0 = GhibliFbm2D(advXZ0 * 0.082 - windDir * (_FreeGuyTime * 0.12));
                float rA1 = GhibliFbm2D(advXZ1 * 0.082 - windDir * (_FreeGuyTime * 0.12));
                float rA  = lerp(rA1, rA0, w0);

                float2 rotB0 = float2(0.80 * advXZ0.x - 0.60 * advXZ0.y, 0.60 * advXZ0.x + 0.80 * advXZ0.y) * 0.135;
                float2 rotB1 = float2(0.80 * advXZ1.x - 0.60 * advXZ1.y, 0.60 * advXZ1.x + 0.80 * advXZ1.y) * 0.135;
                float rB  = lerp(GhibliFbm2D(rotB1), GhibliFbm2D(rotB0), w0);

                float vor = lerp(
                    GhibliWaterVoronoi(advXZ1 * 0.105, 1.15 + isTail * 0.9),
                    GhibliWaterVoronoi(advXZ0 * 0.105, 1.15 + isTail * 0.9),
                    w0);

                // Hand-painted elongated directional river current ribbons & swirling confluence eddies
                float alongCoord  = dot(IN.positionWS.xz, analyticFlow);
                float acrossCoord = dot(IN.positionWS.xz, perpDir);
                float ribbonNoiseA = GhibliFbm2D(float2(acrossCoord * 0.30 + (rA - 0.5) * 0.9, alongCoord * 0.022 - _FreeGuyTime * lerp(0.95, 0.14, isRes)));
                float ribbonNoiseB = GhibliNoise2D(float2(acrossCoord * 0.52 - (rB - 0.5) * 0.7 + 4.3, alongCoord * 0.036 - _FreeGuyTime * lerp(1.32, 0.19, isRes)));
                float currentRibbon = smoothstep(0.62, 0.86, ribbonNoiseA * 0.62 + ribbonNoiseB * 0.38)
                    * isTail * smoothstep(0.35, 1.65, depthM) * (0.30 + 0.70 * rapidHotspot);

                // Perturbed analytical water normal from dual-phase FBM wavelets
                float3 nWS;
                if (quality >= 0.5)
                {
                    float eps = 0.45;
                    float rAx = lerp(
                        GhibliFbm2D((advXZ1 + float2(eps, 0.0)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                        GhibliFbm2D((advXZ0 + float2(eps, 0.0)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                        w0);
                    float rAz = lerp(
                        GhibliFbm2D((advXZ1 + float2(0.0, eps)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                        GhibliFbm2D((advXZ0 + float2(0.0, eps)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                        w0);
                    float waveAmp = (0.045 + 0.052 * windStr) * (0.72 + 0.45 * isTail + 0.32 * rapidHotspot);
                    nWS = normalize(float3((rA - rAx) * waveAmp * 8.5, 1.0, (rA - rAz) * waveAmp * 8.5));
                }
                else
                {
                    nWS = normalize(float3((rA - 0.5) * 0.12, 1.0, (rB - 0.5) * 0.12));
                }

                // 3. Diurnal & Magical Studio Ghibli Spirit-River Night Illumination
                float dayF = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);
                float nightGlow = 1.0 - smoothstep(0.08, 0.52, dayF);
                float dayRadiance = lerp(0.58, 1.0, smoothstep(0.0, 0.85, dayF)) * lerp(1.0, 0.68, overcast);

                half3 nightShallow = GhibliSRGB(0.20, 0.66, 0.64);
                half3 nightMid     = GhibliSRGB(0.09, 0.38, 0.44);
                half3 nightDeep    = GhibliSRGB(0.04, 0.18, 0.28);
                half3 nightWaterBody = lerp(nightMid, nightShallow, (half)exp(-depthM * 0.65));
                nightWaterBody = lerp(nightWaterBody, nightDeep, (half)(tDeep * 0.85));

                half3 waterCol = lerp(dayWaterBody * (half)dayRadiance, nightWaterBody, (half)(nightGlow * 0.88));

                // Sunlit shallow Voronoi caustic facets + nocturnal aqua current threads
                float vorFacet = smoothstep(0.58, 0.86, vor);
                float shallowCaustic = vorFacet * exp(-depthM * 0.55);
                waterCol += colShallow * (half)(shallowCaustic * 0.22 * dayF * (1.0 - overcast * 0.6));
                waterCol += GhibliSRGB(0.32, 0.84, 0.80) * (half)(nightGlow * (shallowCaustic * 0.18 + currentRibbon * 0.36));

                // Luminous aqua-mint river current streaks in daylight
                half3 streamTint = lerp(colShallow, GhibliSRGB(0.76, 0.96, 0.93), 0.34h) * (half)dayRadiance;
                waterCol = lerp(waterCol, streamTint, (half)clamp(currentRibbon * 0.46 * dayF, 0.0, 0.45));

                float3 sunDir = GhibliResolveSunDir();
                half3 sunCol = GhibliResolveSunColor();
                float clearSunMask = (1.0 - overcast * 0.85);
                float camDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);

                // 3.5 Clear Shallow Cove & Pier Underwater Caustic Dapples + Swimming Dark-Teal Fish Silhouettes
                //     Strictly gated to clear shallow water (0.4m < depthM < 4.5m) underneath sky Fresnel & foam!
                float clearShallowBand = smoothstep(0.40, 0.72, depthM) * (1.0 - smoothstep(3.55, 4.50, depthM));
                float underDistFade = 1.0 - smoothstep(78.0, 142.0, camDist);
                if (quality >= 0.5 && clearShallowBand > 0.004 && underDistFade > 0.004)
                {
                    float habitatMask = SampleCoveAndPierFishHabitat(IN.positionWS.xz, isRes);
                    float2 seabedXZ = IN.positionWS.xz - sunDir.xz * (depthM * 0.36) + nWS.xz * (depthM * 0.52);

                    // Delicate sunlit refracted seabed caustic web & golden-turquoise dapples
                    float causA = GhibliWaterVoronoi(seabedXZ * 0.38, 1.32);
                    float causB = GhibliWaterVoronoi(seabedXZ * 0.55 + float2(9.4, -6.1), 1.02);
                    float causticDapple = smoothstep(0.48, 0.78, (causA + causB) * 0.52)
                        + smoothstep(0.68, 0.86, causA) * 0.38;
                    half3 causticPigment = lerp(colShallow, sunCol, 0.44h);
                    float causticWeight = clearShallowBand * underDistFade * (0.52 + 0.48 * habitatMask)
                        * (0.14 + 0.86 * dayF) * clearSunMask * (1.0 - rapidHotspot * 0.65);
                    waterCol += causticPigment * (half)(causticDapple * 0.19 * causticWeight);

                    // Subtle swimming dark-teal fish silhouettes near floating aquaculture coves & riverside piers
                    float fishEnv = clearShallowBand * underDistFade * habitatMask * (1.0 - rapidHotspot * 0.85);
                    if (fishEnv > 0.01)
                    {
                        float2 rotFishXZ = float2(
                            seabedXZ.x * 0.891 - seabedXZ.y * 0.454,
                            seabedXZ.x * 0.454 + seabedXZ.y * 0.891);
                        float fishLayerA = SampleShallowFishSchoolLayer(seabedXZ, 3.15, 1.0);
                        float fishLayerB = SampleShallowFishSchoolLayer(rotFishXZ, 3.85, 2.7) * 0.85;
                        float fishMask = saturate(max(fishLayerA, fishLayerB)) * fishEnv;

                        half3 deepFishTeal = GhibliSRGB(0.039, 0.196, 0.247); // submerged dark viridian-teal silhouette
                        half3 dorsalGlint  = GhibliSRGB(0.098, 0.314, 0.325);
                        half3 fishCol = lerp(deepFishTeal, dorsalGlint, (half)(saturate(causticDapple) * 0.35 * dayF));
                        float depthVeil = lerp(0.42, 0.24, saturate((depthM - 0.5) / 3.8));
                        waterCol = lerp(waterCol, fishCol, (half)(fishMask * depthVeil * lerp(0.55, 1.0, dayF)));
                    }
                }

                // 4. Cerulean Sky & Cumulus Cloud Fresnel Reflection
                float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float ndv = saturate(dot(nWS, viewDir));
                float fresnel = 0.028 + 0.972 * pow(max(1.0 - ndv, 0.0001), 4.4);
                float3 reflDir = reflect(-viewDir, nWS);

                half3 skyZen = GhibliResolveSkyZenith();
                half3 skyHor = GhibliResolveSkyHorizon();
                half3 skyRefl = lerp(skyHor, skyZen, (half)saturate(0.30 + max(reflDir.y, 0.0) * 0.64));

                // Soft reflected cumulus billows across calm reservoir expanses
                float2 cloudReflUV = (IN.positionWS.xz + nWS.xz * 22.0) * 0.0023 - windDir * (_FreeGuyTime * 0.011);
                float cloudBillow = smoothstep(0.54, 0.78, GhibliFbm2D(cloudReflUV * 2.1));
                half3 cloudReflCol = lerp(skyHor, GhibliResolveCloudTop(), (half)(0.65 * dayF));
                skyRefl = lerp(skyRefl, cloudReflCol, (half)(cloudBillow * lerp(0.18, 0.38, isRes)));

                waterCol = lerp(waterCol, skyRefl, (half)clamp(fresnel * (0.48 - 0.18 * nightGlow), 0.03, 0.42));

                // 5. Crisp Solar Glint + Selective 4-Point Studio Ghibli Anime Diamond Sparkles (HDR -> Bloom!)
                float3 halfVec = normalize(sunDir + viewDir);
                float ndh = saturate(dot(nWS, halfVec));

                float sunGlint = (pow(max(ndh, 0.0001), 150.0) * 1.15 + pow(max(ndh, 0.0001), 26.0) * 0.12) * clearSunMask;
                waterCol += sunCol * (half)(sunGlint * (0.12 + 0.88 * dayF));

                // Moonlit silver-aqua path at night
                float moonShimmer = pow(max(ndh, 0.0001), 80.0) * 0.55 * nightGlow * clearSunMask;
                waterCol += GhibliSRGB(0.52, 0.88, 0.95) * (half)moonShimmer;

                float sparkleRangeFade = (quality < 1.5)
                    ? (1.0 - smoothstep(95.0, 220.0, camDist))
                    : (1.0 - smoothstep(380.0, 1150.0, camDist));
                float sparkleDistFade = sparkleRangeFade * smoothstep(0.35, 1.25, depthM);
                if (GhibliEffectiveQuality() >= 0.5 && sparkleDistFade > 0.005)
                {
                    float sunCorridor = pow(max(ndh, 0.0001), 18.0) * 1.15 + pow(max(ndh, 0.0001), 7.0) * vorFacet * 0.18;
                    float sparkles = GhibliDiamondSparkle(IN.positionWS.xz + nWS.xz * 2.0, 5.4, _FreeGuyTime, 1.0)
                        + GhibliDiamondSparkle(IN.positionWS.xz - nWS.xz * 1.6, 8.9, _FreeGuyTime * 0.86, 2.7) * 0.88;
                    half3 sparkleTint = lerp(GhibliSRGB(0.62, 0.94, 0.98), lerp(GhibliSRGB(1.0, 0.99, 0.92), sunCol, 0.35h), (half)dayF);
                    waterCol += sparkleTint * (half)(sparkles * sunCorridor * sparkleDistFade * clearSunMask * (0.35 + 0.95 * dayF));
                }

                // 6. Crisp Kazuo Oga White Gouache Shoreline Foam Rings & Rapid Whitewater Streaks
                float shoreZone = (1.0 - smoothstep(0.05, 1.55, depthM)) * smoothstep(0.0, 0.04, depthM);
                float brushGrain = GhibliBrushGrain(IN.positionWS.xz * 0.24 + flowDir * (_FreeGuyTime * 0.20));
                float ringWave = sin(depthM * 12.5 - _FreeGuyTime * 2.25 + (rA - 0.5) * 1.9 + (brushGrain - 0.5) * 1.2);
                float lapRings = smoothstep(0.40, 0.86, ringWave) * shoreZone * (0.55 + 0.45 * brushGrain);
                float immediateLip = (1.0 - smoothstep(0.0, 0.30, depthM)) * (0.68 + 0.32 * smoothstep(0.28, 0.76, rB * 0.6 + brushGrain * 0.4));

                float rapidWhitewater = currentRibbon * (0.08 + 0.68 * rapidHotspot);
                float stormWhitecaps = smoothstep(0.70, 0.88, (rA + rB) * 0.5) * smoothstep(0.55, 0.95, windStr) * 0.30;
                float foamFactor = clamp(immediateLip * 0.86 + lapRings * 0.66 + rapidWhitewater + stormWhitecaps, 0.0, 0.94);

                half3 dayFoam = (half3)_FoamColor.rgb * (half)lerp(0.68, 1.0, overcast * 0.5);
                half3 nightFoam = GhibliSRGB(0.42, 0.78, 0.82);
                half3 foamRadiance = lerp(nightFoam, dayFoam, (half)smoothstep(0.06, 0.68, dayF));
                waterCol = lerp(waterCol, foamRadiance, (half)foamFactor);

                // 7. Aerial perspective + outer reservoir horizon melt
                waterCol = ApplyGhibliAerialPerspective(waterCol, IN.positionWS);
                if (outBlend > 0.01)
                {
                    float farWaterFade = smoothstep(680.0, 1480.0, max(abs(IN.positionWS.x), abs(IN.positionWS.z)));
                    waterCol = lerp(waterCol, skyHor, (half)(farWaterFade * 0.88));
                }

                // Smooth shoreline feather right at signedDepthM -> 0m (zero jagged stair-step aliasing!)
                half alpha = (half)clamp(smoothstep(-0.04, 0.26, signedDepthM) * lerp(0.80, 0.98, saturate(depthM * 0.48)) + foamFactor * 0.45, 0.0, 0.98);
                return half4(waterCol, alpha);
            }
            ENDHLSL
        }
    }
}
