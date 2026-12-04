Shader "FreeGuy/GhibliWaterBeerLambert"
{
    Properties
    {
        _BathymetryFlow ("Bathymetry (R=Res, G=River) & Flow (B,A)", 2D) = "gray" {}
        _ShallowColor ("Shallow Turquoise Jade", Color) = (0.349, 0.796, 0.769, 0.88)
        _MidColor ("Mid River Teal", Color) = (0.118, 0.533, 0.596, 0.95)
        _DeepColor ("Deep Reservoir Cobalt-Emerald", Color) = (0.078, 0.325, 0.439, 0.98)
        _FoamColor ("Shoreline Gouache Foam", Color) = (0.980, 0.992, 0.969, 1.0)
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

            // Delicate Kazuo Oga dancing water sun-sparkles (Ref 6 Howl pond):
            // Crisp, small horizontal/oval warm-ivory wavelet brush-glints (#fffdf2) — never giant blurry Phong blobs!
            float GhibliOgaDancingSparkle(float2 worldXZ, float2 rippleAxis, float cellSize, float timeSec, float seedOffset)
            {
                float2 p = worldXZ / cellSize + float2(seedOffset * 13.7, seedOffset * 7.3);
                float2 ip = floor(p);
                float2 fp = frac(p);
                float h1 = GhibliHash21(ip + float2(3.1, 8.7));
                float h2 = GhibliHash21(ip + float2(21.4, 15.9));
                float hPhase = GhibliHash21(ip + float2(43.2, 11.5));

                float activeCell = step(0.81, h1);
                float2 center = float2(0.24, 0.24) + 0.52 * float2(h2, frac(h1 * 7.13));
                float2 d = fp - center;

                // Orient crisp oval wavelet dab across prevailing ripple/wind crest (like Ref 6 pond glints)
                float2 ax = normalize(rippleAxis + float2((h2 - 0.5) * 0.26, (frac(h1 * 3.7) - 0.5) * 0.26));
                float2 ay = float2(-ax.y, ax.x);
                float2 rd = float2(dot(d, ax), dot(d, ay));

                float osc = 0.5 + 0.5 * sin(timeSec * (2.5 + 2.2 * h2) + hPhase * 6.2831853);
                float twinkle = pow(max(osc, 0.0001), 7.0);

                // Crisp small oval gouache brush dab (rx ~ 3.0x ry) + tiny star pinpoint
                float ovalMetric = sqrt(rd.x * rd.x * 0.34 + rd.y * rd.y * 2.95);
                float crispOvalDab = 1.0 - smoothstep(0.030, 0.078, ovalMetric);
                float microCross = exp(-abs(rd.x) * 32.0 - abs(rd.y) * 9.5) * 0.55
                    + exp(-abs(rd.y) * 36.0 - abs(rd.x) * 10.5) * 0.35;
                return activeCell * twinkle * clamp(crispOvalDab * 1.35 + microCross, 0.0, 1.85);
            }

            // Crystal-clear shallow pebble-bed & sunlit sandbar refraction (Ref 8 & babbling mountain streams):
            // Multi-colored rounded river pebbles: warm ochre (#c89d66), muted terracotta (#b56b52),
            // mossy jade (#4a7d5e), and river slate (#667582) + pale sunlit aqua sandbar pockets (#bee9ee).
            half3 SampleGhibliSubmergedPebbleBed(float2 refractXZ, float2 sunXZ, float dayF, out float outSandBarMask)
            {
                outSandBarMask = 0.0;
                float edgeDist = 0.0;
                float cellHash = 0.5;
                float2 pillowGrad = float2(0.0, 0.0);

                float2 warp = float2(
                    GhibliNoise2D(refractXZ * 0.55 + float2(3.1, -1.9)) - 0.5,
                    GhibliNoise2D(refractXZ * 0.55 + float2(-6.4, 4.7)) - 0.5) * 0.16;
                GhibliCobbleVoronoi(refractXZ * 2.35 + warp, 0.84, edgeDist, cellHash, pillowGrad);

                // Secondary smaller gravel scatter for organic river-bed richness
                float edgeSmall = 0.0;
                float hashSmall = 0.5;
                float2 gradSmall = float2(0.0, 0.0);
                GhibliCobbleVoronoi(refractXZ * 4.85 - warp * 1.4 + float2(11.3, 5.7), 0.80, edgeSmall, hashSmall, gradSmall);

                half3 colOchre      = GhibliSRGB(0.784, 0.616, 0.400); // #c89d66 warm ochre
                half3 colTerracotta = GhibliSRGB(0.710, 0.420, 0.322); // #b56b52 muted terracotta
                half3 colMossJade   = GhibliSRGB(0.290, 0.490, 0.369); // #4a7d5e mossy jade
                half3 colSlate      = GhibliSRGB(0.400, 0.459, 0.510); // #667582 river slate

                half3 pebbleCol = colOchre;
                if (cellHash < 0.27)
                {
                    pebbleCol = colSlate;
                }
                else if (cellHash < 0.53)
                {
                    pebbleCol = colOchre;
                }
                else if (cellHash < 0.76)
                {
                    pebbleCol = colMossJade;
                }
                else
                {
                    pebbleCol = colTerracotta;
                }

                // Subtle per-pebble value variation & secondary gravel blend
                half3 gravelTint = lerp(colSlate, colOchre, (half)hashSmall);
                float smallStoneMask = smoothstep(0.04, 0.14, edgeSmall) * (1.0 - smoothstep(0.11, 0.22, edgeDist));
                pebbleCol = lerp(pebbleCol * (half)(0.88 + 0.24 * frac(cellHash * 13.7)), gravelTint, (half)(smallStoneMask * 0.42));

                // Rounded 3D cobble pillow top-light + cool teal-slate crevice mortar
                float sunPillow = saturate(0.56 - dot(pillowGrad, sunXZ) * 1.25);
                float mortarMask = smoothstep(0.024, 0.115, edgeDist);
                half3 creviceCol = GhibliSRGB(0.145, 0.310, 0.355);
                half3 shadedPebbles = lerp(creviceCol, pebbleCol * (half)(0.74 + 0.46 * sunPillow), (half)mortarMask);

                // Luminous pale-aqua sandbar openings (Ref 8 sunlit stream bed)
                float sandPatch = smoothstep(0.56, 0.78, GhibliFbm2D(refractXZ * 0.14 + float2(7.3, -4.1)));
                outSandBarMask = sandPatch;
                half3 sunlitSandBar = GhibliSRGB(0.745, 0.914, 0.933); // #bee9ee
                half3 bedCol = lerp(shadedPebbles, sunlitSandBar, (half)(sandPatch * 0.56));
                return bedCol * (half)lerp(0.32, 1.0, dayF);
            }

            // Delicate bright-white Y-shaped surface caustic lines (Ref 9 vivid turquoise Koi pond):
            // Evaluates wave-warped Voronoi tri-junctions (zero derivative instructions -> 100% WebGPU WGSL-safe!).
            float SampleGhibliWhiteYCaustic(float2 worldXZ, float2 nXZ, float timeSec)
            {
                float edgeDist = 0.0;
                float cellHash = 0.5;
                float2 pillowGrad = float2(0.0, 0.0);

                float2 shimmer = float2(
                    sin(timeSec * 0.92 + worldXZ.y * 0.48),
                    cos(timeSec * 0.79 - worldXZ.x * 0.44)) * 0.16;
                float2 q = (worldXZ + nXZ * 1.35) * 0.62 + shimmer;
                float d1 = GhibliCobbleVoronoi(q, 0.78, edgeDist, cellHash, pillowGrad);

                // Voronoi cell borders meet in 120-degree Y-junctions where edgeDist -> 0 and d1 is near vertices
                float thinEdge = 1.0 - smoothstep(0.012, 0.064, edgeDist);
                float yCornerFocus = smoothstep(0.14, 0.34, d1);
                float strokeBreakup = smoothstep(0.34, 0.72, GhibliNoise2D(worldXZ * 0.85 - float2(timeSec * 0.22, -timeSec * 0.18)));
                return saturate(thinEdge * yCornerFocus * (0.45 + 0.55 * strokeBreakup));
            }

            // Procedural V-shaped boulder/stepping-stone wakes & stepped riffle ribbons in shallow streams:
            // Returns x = aerated turquoise halo (#9be0dc), y = crisp gouache whitewater streak (#fafdf7).
            float2 SampleStreamBoulderVWakes(float2 worldXZ, float2 flowDir, float2 perpDir, float timeSec)
            {
                float cellSize = 4.8;
                float2 flowSpace = float2(dot(worldXZ, perpDir), dot(worldXZ, flowDir));
                float2 p = flowSpace / cellSize;
                float2 ip = floor(p);
                float2 fp = frac(p);

                float turqHalo = 0.0;
                float whiteCore = 0.0;

                [unroll]
                for (int j = -1; j <= 0; j++)
                {
                    [unroll]
                    for (int i = -1; i <= 1; i++)
                    {
                        float2 nb = float2((float)i, (float)j);
                        float2 cellId = ip + nb;
                        float hAct = GhibliHash21(cellId + float2(13.1, 29.7));
                        if (hAct > 0.66)
                        {
                            float hX = GhibliHash21(cellId + float2(5.3, 9.1));
                            float hY = GhibliHash21(cellId + float2(17.9, 3.7));
                            float2 boulderLocal = nb + float2(0.25 + 0.50 * hX, 0.20 + 0.45 * hY);
                            float2 relM = (fp - boulderLocal) * cellSize; // x = across, y = downstream along flow

                            float along = relM.y;
                            float across = abs(relM.x);
                            if (along > -0.22 && along < 3.85)
                            {
                                float wakeSpread = 0.24 + sqrt(max(0.02, along + 0.24)) * 0.46;
                                float armDist = abs(across - wakeSpread);
                                float downstreamFade = (1.0 - smoothstep(1.35, 3.80, along)) * smoothstep(-0.22, 0.08, along);
                                float rippleScroll = GhibliNoise2D(float2(relM.x * 2.4, along * 2.2 - timeSec * 4.2 + hX * 6.0));

                                float haloArm = (1.0 - smoothstep(0.08, 0.34, armDist)) * downstreamFade;
                                float centerBoil = (1.0 - smoothstep(0.06, 0.42, length(float2(across * 1.25, along - 0.18)))) * 0.95;
                                float coreArm = (1.0 - smoothstep(0.02, 0.14, armDist)) * smoothstep(0.36, 0.76, rippleScroll) * downstreamFade;

                                turqHalo = max(turqHalo, clamp(haloArm * 0.85 + centerBoil, 0.0, 1.0));
                                whiteCore = max(whiteCore, clamp(coreArm + centerBoil * 0.82, 0.0, 1.0));
                            }
                        }
                    }
                }
                return float2(turqHalo, whiteCore);
            }

            // Painterly Kazuo Oga Mirror Sky, 4-Step Cumulonimbus Cloud Billows & Lush Shoreline Canopy Reflection
            // (Matching Ref 4 Totoro flooded paddies/coves & Ref 6 Howl mirror pond).
            half3 SampleGhibliMirrorSkyCloudCanopy(
                float3 posWS,
                float3 nWS,
                float3 reflDir,
                float2 windDir,
                float depthM,
                float dayF,
                float overcast,
                float mirrorCalm01,
                out float outCanopyMask)
            {
                outCanopyMask = 0.0;
                half3 skyZen = GhibliResolveSkyZenith();
                half3 skyHor = GhibliResolveSkyHorizon();
                half3 skyMid = lerp(GhibliResolveSkyMid(), GhibliSRGB(0.176, 0.643, 0.812), (half)(0.42 * dayF)); // #2da4cf cerulean-turquoise

                float elev01 = saturate(0.22 + max(reflDir.y, 0.0) * 0.78);
                half3 skyRefl = lerp(skyHor, skyMid, (half)smoothstep(0.0, 0.46, elev01));
                skyRefl = lerp(skyRefl, skyZen, (half)smoothstep(0.42, 0.96, elev01));

                // Horizontal gouache brush-ripple distortion (high mirror clarity in calm coves/ponds)
                float rippleDistort = lerp(28.0, 11.5, mirrorCalm01);
                float2 brushCoord = posWS.xz * float2(0.18, 0.52) + nWS.xz * 4.5;
                float brushTooth = (GhibliBrushGrain(brushCoord) - 0.5) * lerp(0.12, 0.06, mirrorCalm01);

                // Towering 4-band cel-gouache cumulonimbus cloud billows reflected on the water plane (1 LUT tap!)
                float2 cloudUV = (posWS.xz + nWS.xz * rippleDistort) * 0.0028 - windDir * (_FreeGuyTime * 0.010);
                float cloudBase = GhibliFbm2D(cloudUV * 2.1 + float2(2.3, -1.7));
                float cloudField = cloudBase + brushTooth * 0.85;

                float cloudMask = smoothstep(0.50, 0.58, cloudField);
                if (cloudMask > 0.005)
                {
                    float litGrad = cloudBase + brushTooth * 0.85;
                    half3 cBase       = lerp(skyHor * 0.82h, GhibliSRGB(0.435, 0.584, 0.698), (half)dayF); // #6f95b2 flat cloud base
                    half3 cPeriwinkle = lerp(GhibliResolveCloudUnderside(), GhibliSRGB(0.588, 0.722, 0.812), 0.55h); // #96b8cf interior fold
                    half3 cPearlAqua  = GhibliSRGB(0.875, 0.937, 0.953); // #dfeff3 warm pearl-aqua
                    half3 cIvoryCrown = lerp(GhibliResolveCloudTop(), GhibliSRGB(1.000, 0.996, 0.961), 0.5h); // #fffef5 sunlit top

                    half3 celCloud = cBase;
                    celCloud = lerp(celCloud, cPeriwinkle, (half)smoothstep(0.49, 0.54, litGrad));
                    celCloud = lerp(celCloud, cPearlAqua,  (half)smoothstep(0.58, 0.64, litGrad));
                    celCloud = lerp(celCloud, cIvoryCrown, (half)smoothstep(0.67, 0.73, litGrad));
                    celCloud *= (half)lerp(0.35, 1.0, smoothstep(0.04, 0.78, dayF)) * (half)lerp(1.0, 0.76, overcast);

                    float cloudWeight = cloudMask * lerp(0.36, 0.76, mirrorCalm01) * (1.0 - overcast * 0.45);
                    skyRefl = lerp(skyRefl, celCloud, (half)cloudWeight);
                }

                // Lush dark-green shoreline tree-canopy reflection (gated to depthM < 5.2m so open water skips canopy math!)
                if (depthM < 5.2 && depthM > 0.01)
                {
                    float canopyNoiseA = GhibliFbm2D(posWS.xz * 0.052 + nWS.xz * 1.85);
                    float maxCanopyReachM = (1.15 + 3.15 * smoothstep(0.32, 0.78, canopyNoiseA)) * lerp(0.55, 1.18, mirrorCalm01);
                    float rippleEdge = depthM + brushTooth * 2.4 + (canopyNoiseA - 0.5) * 0.65;
                    float canopySil = (1.0 - smoothstep(maxCanopyReachM * 0.58, maxCanopyReachM, rippleEdge))
                        * smoothstep(0.02, 0.18, depthM);

                    outCanopyMask = saturate(canopySil);
                    if (outCanopyMask > 0.005)
                    {
                        half3 deepCanopyViridian = GhibliSRGB(0.137, 0.318, 0.208); // #235135 dark forest reflection
                        half3 midCanopyMoss      = GhibliSRGB(0.216, 0.431, 0.259); // #376e42 rich green foliage
                        half3 sunlitCanopyCrown  = GhibliSRGB(0.345, 0.557, 0.282); // #588e48 sunlit crown edge

                        float crownBand = smoothstep(0.45, 0.78, canopyNoiseA + brushTooth);
                        half3 canopyCol = lerp(deepCanopyViridian, midCanopyMoss, (half)smoothstep(0.25, 0.62, canopyNoiseA));
                        canopyCol = lerp(canopyCol, sunlitCanopyCrown, (half)(crownBand * 0.55 * dayF * (1.0 - overcast * 0.65)));
                        canopyCol *= (half)lerp(0.24, 0.96, smoothstep(0.02, 0.75, dayF));

                        skyRefl = lerp(skyRefl, canopyCol, (half)(outCanopyMask * lerp(0.42, 0.78, mirrorCalm01)));
                    }
                }

                return skyRefl;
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

            // Slackwater Shoal & Moored Sampan Cove Envelope (8 shoals + 3 sampans in Unity LH coordinates)
            float SampleSlackwaterShoalEnvelope(float2 posXZ, float isRes)
            {
                if (isRes > 0.5)
                {
                    float s0 = 1.0 - smoothstep(14.0, 26.0, length(posXZ - float2(-244.0,  290.0))); // shoal_hao_nam_cove
                    float s1 = 1.0 - smoothstep(15.0, 28.0, length(posXZ - float2( 522.0, -414.0))); // shoal_diem_cau_ca
                    float s2 = 1.0 - smoothstep(13.0, 25.0, length(posXZ - float2( 538.0,  -12.0))); // shoal_eastern_island
                    float s3 = 1.0 - smoothstep(15.0, 28.0, length(posXZ - float2(  16.0,  472.0))); // shoal_lang_chai_lagoon
                    float s4 = 1.0 - smoothstep(14.0, 26.0, length(posXZ - float2( 232.0,  -62.0))); // shoal_dam_intake_cove
                    return saturate(max(max(max(s0, s1), max(s2, s3)), s4));
                }

                float t0 = 1.0 - smoothstep(14.0, 26.0, length(posXZ - float2(-238.0, -162.0))); // shoal_dividing_mole_tailrace
                float t1 = 1.0 - smoothstep(13.0, 25.0, length(posXZ - float2(-555.0, -354.0))); // shoal_con_nuoc_pool
                float t2 = 1.0 - smoothstep(14.0, 28.0, length(posXZ - float2(-636.0, -435.0))); // shoal_gam_bridge_bar
                float t3 = 1.0 - smoothstep(10.0, 22.0, length(posXZ - float2(-642.0, -412.0))); // sampan_gam_tailrace_angler
                return saturate(max(max(t0, t1), max(t2, t3)));
            }

            // Warm honey-amber (#ffb84d) underwater lantern glow pools around moored sampans, piers & sheltered shoals
            float SampleSlackwaterLanternPool(float2 posXZ, float isRes)
            {
                if (isRes > 0.5)
                {
                    float l0 = 1.0 - smoothstep(2.5, 17.5, length(posXZ - float2(-236.0,  296.0))); // sampan_hao_nam_angler
                    float l1 = 1.0 - smoothstep(2.5, 17.5, length(posXZ - float2( 530.0, -412.0))); // sampan_diem_cau_ca_angler
                    float l2 = 1.0 - smoothstep(4.0, 24.0, length(posXZ - float2(  16.0,  472.0))); // Làng Chài floating lanterns
                    float l3 = 1.0 - smoothstep(3.0, 18.0, length(posXZ - float2(-244.0,  290.0))); // Hào Nam cove
                    return saturate(max(max(l0, l1), max(l2, l3)));
                }

                float r0 = 1.0 - smoothstep(2.5, 18.0, length(posXZ - float2(-642.0, -412.0))); // sampan_gam_tailrace_angler
                float r1 = 1.0 - smoothstep(3.0, 19.0, length(posXZ - float2(-555.0, -354.0))); // Cọn Nước / La Cà Quán pool
                float r2 = 1.0 - smoothstep(3.0, 18.0, length(posXZ - float2(-238.0, -162.0))); // Dividing Mole pool
                return saturate(max(r0, max(r1, r2)));
            }

            // Habitat envelope covering Floating Aquaculture Coves (x in [-20..120], z in [400..560]) & Riverside Piers
            float SampleCoveAndPierFishHabitat(float2 posXZ, float isRes, float shoalEnv)
            {
                if (isRes > 0.5)
                {
                    float coveBox = smoothstep(-42.0, -16.0, posXZ.x) * (1.0 - smoothstep(116.0, 142.0, posXZ.x))
                        * smoothstep(378.0, 402.0, posXZ.y) * (1.0 - smoothstep(556.0, 578.0, posXZ.y));
                    float dHaoNam = length(posXZ - float2(-284.85, 263.97));
                    float dCauCa  = length(posXZ - float2(494.59, -426.49));
                    float pierZones = max(1.0 - smoothstep(28.0, 66.0, dHaoNam), 1.0 - smoothstep(28.0, 66.0, dCauCa));
                    return saturate(max(max(coveBox, pierZones), shoalEnv));
                }

                // Downstream Sông Gâm riverside piers: La Cà Quán, Cọn Nước waterwheels, Tày Watermill & Bridge piers
                float2 segA = float2(-648.0, -430.0);
                float2 segB = float2(-452.0, -360.0);
                float2 ab = segB - segA;
                float tSeg = saturate(dot(posXZ - segA, ab) / max(1.0, dot(ab, ab)));
                float dRiverCorridor = length(posXZ - (segA + ab * tSeg));
                return saturate(max(1.0 - smoothstep(36.0, 78.0, dRiverCorridor), shoalEnv));
            }

            // Sheltered mirror cove / calm pond calmness factor [0..1] (high in coves, bays & quiet banks; lower in rapids)
            float SampleShelteredMirrorCalmness(float2 posXZ, float isRes, float rapidHotspot, float shoalEnv)
            {
                if (isRes > 0.5)
                {
                    float dHaoNam = length(posXZ - float2(-284.85, 263.97));
                    float dCauCa  = length(posXZ - float2(494.59, -426.49));
                    float dLangChai = length(posXZ - float2(47.0, 480.0));
                    float shelteredCove = max(
                        max(1.0 - smoothstep(35.0, 130.0, dHaoNam), 1.0 - smoothstep(35.0, 130.0, dCauCa)),
                        1.0 - smoothstep(45.0, 145.0, dLangChai));
                    return saturate(0.68 + 0.30 * max(shelteredCove, shoalEnv));
                }

                float dCafe = length(posXZ - float2(-551.6, -405.3));
                float dMill = length(posXZ - float2(-492.0, -380.0));
                float riversidePool = max(1.0 - smoothstep(18.0, 68.0, dCafe), 1.0 - smoothstep(18.0, 62.0, dMill));
                return saturate((0.30 + 0.48 * max(riversidePool, shoalEnv)) * (1.0 - saturate(rapidHotspot) * 0.72));
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float windStr = (_FreeGuyAtmosphereExtra.w > 0.5 || _FreeGuyWindParams.z > 0.01) ? _FreeGuyWindParams.z : 0.42;
                float freqScale = lerp(2.1, 1.0, saturate(_IsReservoir));
                float wave = sin(posWS.x * 0.075 + _FreeGuyTime * 1.45 * freqScale)
                    * cos(posWS.z * 0.068 - _FreeGuyTime * 1.18 * freqScale)
                    * (0.015 + 0.016 * windStr);
                posWS.y += wave;

                OUT.positionWS = posWS;
                OUT.positionCS = TransformWorldToHClip(posWS);
                OUT.worldUV = (posWS.xz - _WorldBounds.zw) / max(float2(1.0, 1.0), _WorldBounds.xy);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float quality = GhibliEffectiveQuality();
                float camDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float isRes = saturate(_IsReservoir);
                float isTail = 1.0 - isRes;
                float2 uvClamped = clamp(IN.worldUV, 0.001, 0.999);

                // 5-tap smooth filter on 512x512 Bathymetry & Flow LUT for silky organic shorelines & flow streamlines
                float4 bathyC = SAMPLE_TEXTURE2D(_BathymetryFlow, sampler_BathymetryFlow, uvClamped);
                float4 bathySmooth = bathyC;
                if (quality >= 1.5)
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

                // Smooth shoreline alpha feathering (dry-land triangles already trimmed in FreeGuyRegionImporter);
                // omitting clip() preserves hardware Early-Z / Hi-Z across the reservoir and river!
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

                float shoalMask = SampleSlackwaterShoalEnvelope(IN.positionWS.xz, isRes);
                float mirrorCalm01 = SampleShelteredMirrorCalmness(IN.positionWS.xz, isRes, rapidHotspot, shoalMask);
                float effectiveDepthM = lerp(depthM, min(depthM, 2.15), shoalMask * 0.85);
                float crystalShallow01 = 1.0 - smoothstep(1.35, 2.65, effectiveDepthM);

                // 1. Lush Slackwater Emerald-Jade Beer-Lambert Optical Absorption:
                //    Crystal shallow emerald (#44c298) -> deep jade (#1c7a78) for signedDepthM < 2.6,
                //    transitioning cleanly into mid river teal (#1e8898) -> deep cobalt-emerald (#155373).
                half3 emeraldShallow   = half3(0.0547h, 0.5483h, 0.3203h); // #44c298
                half3 deepJade         = half3(0.0078h, 0.1971h, 0.1908h); // #1c7a78
                half3 vividTurqPigment = half3(0.0987h, 0.6054h, 0.5611h); // #59cbc4
                half3 crystalAquaShoal = half3(0.2631h, 0.6940h, 0.8126h); // #8bd8e8
                half3 midPigment       = half3(0.0091h, 0.2505h, 0.3203h); // #1e8898
                half3 deepPigment      = half3(0.0041h, 0.0844h, 0.1735h); // #155373

                float jadeT = saturate(effectiveDepthM / 2.6);
                half3 slackwaterJade = lerp(emeraldShallow, deepJade, (half)smoothstep(0.0, 1.0, jadeT));

                half3 colShallow = lerp(emeraldShallow, lerp(vividTurqPigment, (half3)_ShallowColor.rgb, 0.35h), 0.32h);
                colShallow = lerp(colShallow, crystalAquaShoal, (half)(isTail * 0.22));
                half3 colMid     = lerp(deepJade, lerp(midPigment, (half3)_MidColor.rgb, 0.35h), 0.38h);
                half3 colDeep    = lerp(deepPigment, (half3)_DeepColor.rgb, 0.35h);

                float tMid  = saturate(1.0 - exp(-effectiveDepthM * 0.58));
                float tDeep = saturate(1.0 - exp(-max(0.0, effectiveDepthM - 1.45) * 0.32));
                half3 dayWaterBody = lerp(colShallow, colMid, (half)tMid);
                dayWaterBody = lerp(dayWaterBody, slackwaterJade, (half)(crystalShallow01 * 0.65));
                dayWaterBody = lerp(dayWaterBody, colDeep, (half)(tDeep * (1.0 - crystalShallow01 * 0.70) * 0.92));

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

                float rA;
                float rB;
                float vor;
                if (quality < 1.5)
                {
                    rA = GhibliFbm2D(advXZ0 * 0.082 - windDir * (_FreeGuyTime * 0.12));
                    float2 rotB0 = float2(0.80 * advXZ0.x - 0.60 * advXZ0.y, 0.60 * advXZ0.x + 0.80 * advXZ0.y) * 0.135;
                    rB = GhibliFbm2D(rotB0);
                    vor = GhibliWaterVoronoi(advXZ0 * 0.105, 1.15 + isTail * 0.9);
                }
                else
                {
                    float rA0 = GhibliFbm2D(advXZ0 * 0.082 - windDir * (_FreeGuyTime * 0.12));
                    float rA1 = GhibliFbm2D(advXZ1 * 0.082 - windDir * (_FreeGuyTime * 0.12));
                    rA  = lerp(rA1, rA0, w0);

                    float2 rotB0 = float2(0.80 * advXZ0.x - 0.60 * advXZ0.y, 0.60 * advXZ0.x + 0.80 * advXZ0.y) * 0.135;
                    float2 rotB1 = float2(0.80 * advXZ1.x - 0.60 * advXZ1.y, 0.60 * advXZ1.x + 0.80 * advXZ1.y) * 0.135;
                    rB  = lerp(GhibliFbm2D(rotB1), GhibliFbm2D(rotB0), w0);

                    vor = lerp(
                        GhibliWaterVoronoi(advXZ1 * 0.105, 1.15 + isTail * 0.9),
                        GhibliWaterVoronoi(advXZ0 * 0.105, 1.15 + isTail * 0.9),
                        w0);
                }

                // Hand-painted elongated directional river/stream current ribbons (skipped on calm reservoir!)
                float currentRibbon = 0.0;
                if (isTail > 0.5)
                {
                    float alongCoord  = dot(IN.positionWS.xz, flowDir);
                    float acrossCoord = dot(IN.positionWS.xz, perpDir);
                    float ribbonNoiseA = GhibliFbm2D(float2(acrossCoord * 0.30 + (rA - 0.5) * 0.9, alongCoord * 0.024 - _FreeGuyTime * 1.05));
                    float ribbonNoiseB = GhibliNoise2D(float2(acrossCoord * 0.56 - (rB - 0.5) * 0.7 + 4.3, alongCoord * 0.040 - _FreeGuyTime * 1.42));
                    currentRibbon = smoothstep(0.58, 0.82, ribbonNoiseA * 0.62 + ribbonNoiseB * 0.38)
                        * smoothstep(0.18, 1.45, depthM) * (0.36 + 0.64 * rapidHotspot);
                }

                // Gentle wind-rippled gouache brush water normal (high mirror smoothness in calm coves/ponds!)
                float3 nWS;
                if (quality >= 1.5 || camDist < 38.0)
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
                    float calmDamp = lerp(1.0, 0.48, mirrorCalm01);
                    float waveAmp = (0.040 + 0.048 * windStr) * calmDamp * (0.72 + 0.48 * isTail + 0.32 * rapidHotspot);
                    nWS = normalize(float3((rA - rAx) * waveAmp * 8.5, 1.0, (rA - rAz) * waveAmp * 8.5));
                }
                else
                {
                    nWS = normalize(float3((rA - 0.5) * 0.09, 1.0, (rB - 0.5) * 0.09));
                }

                float dayF = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);
                float nightGlow = 1.0 - smoothstep(0.08, 0.52, dayF);
                float dayRadiance = lerp(0.58, 1.0, smoothstep(0.0, 0.85, dayF)) * lerp(1.0, 0.68, overcast);

                float3 sunDir = GhibliResolveSunDir();
                half3 sunCol = GhibliResolveSunColor();
                float clearSunMask = (1.0 - overcast * 0.85);

                // 2.5 Crystal-Clear Shallow Pebble-Bed Refraction (depth < 1.25m, Ref 8 & mountain/riverside streams!)
                float shallowPebbleGate = (1.0 - smoothstep(0.58, 1.38, effectiveDepthM)) * smoothstep(0.02, 0.12, effectiveDepthM);
                float pebbleDistFade = 1.0 - smoothstep(58.0, 128.0, camDist);
                if ((quality >= 1.5 || camDist < 38.0) && shallowPebbleGate > 0.005 && pebbleDistFade > 0.005)
                {
                    float2 refractXZ = IN.positionWS.xz + nWS.xz * (effectiveDepthM * 0.56) - sunDir.xz * (effectiveDepthM * 0.24);
                    float sandBarMask = 0.0;
                    half3 pebbleBedCol = SampleGhibliSubmergedPebbleBed(refractXZ, sunDir.xz, dayF, sandBarMask);

                    // Tint refracted pebbles through vivid crystal-aqua / emerald-jade Beer-Lambert water column
                    half3 waterVeilTint = lerp(emeraldShallow, crystalAquaShoal, (half)(0.38 + 0.42 * sandBarMask));
                    float beerTransmittance = exp(-effectiveDepthM * 1.05) * (0.66 + 0.22 * isTail);
                    half3 refractedShoal = lerp(dayWaterBody, lerp(pebbleBedCol, pebbleBedCol * waterVeilTint * 1.44h, 0.44h), (half)beerTransmittance);
                    dayWaterBody = lerp(dayWaterBody, refractedShoal, (half)(shallowPebbleGate * pebbleDistFade * (1.0 - rapidHotspot * 0.65)));
                }

                // 2.8 Grassy/Flowery Bank Reflection Collar & Crisp Cel Dark-Indigo Canopy Shadow Bands (Ref 4, 6 & 8!)
                // Grassy/flowery banks cast a rich viridian-ultramarine collar along the shoreline, with crisp cel-indigo
                // foliage shadow bands (#1e4968) alternating with luminous sunlit aqua openings!
                float bankCollarBand = (1.0 - smoothstep(0.28, 2.25, depthM)) * smoothstep(0.01, 0.09, depthM);
                if (bankCollarBand > 0.004)
                {
                    float bankCanopyFbm = GhibliFbm2D(IN.positionWS.xz * 0.052 + nWS.xz * 1.4 - float2(2.7, 5.1));
                    float bankBrush = GhibliBrushGrain(IN.positionWS.xz * 0.28 + flowDir * (_FreeGuyTime * 0.08));
                    // Crisp cel-stepped overhanging foliage shadow pockets (Ref 8) + soft shoreline viridian collar (Ref 4 & 6)
                    float celShadowStep = smoothstep(0.49, 0.57, bankCanopyFbm + (bankBrush - 0.5) * 0.14);
                    half3 viridianBankCollar = half3(0.0045h, 0.0697h, 0.0495h); // #164c41 lush grassy-bank reflection
                    half3 celIndigoShadow    = half3(0.0091h, 0.0637h, 0.1391h); // #1e4968 crisp Ref 8 cel indigo shadow

                    half3 collarPigment = lerp(viridianBankCollar, celIndigoShadow, (half)(0.46 + 0.42 * celShadowStep));
                    float collarStrength = bankCollarBand * (0.30 + 0.42 * celShadowStep) * (0.45 + 0.55 * mirrorCalm01) * dayF;
                    dayWaterBody = lerp(dayWaterBody, collarPigment, (half)clamp(collarStrength, 0.0, 0.58));
                }

                // 3. Diurnal & Magical Studio Ghibli Spirit-River Night Illumination
                half3 nightShallow = half3(0.0230h, 0.3494h, 0.3017h);
                half3 nightMid     = half3(0.0050h, 0.1190h, 0.1643h);
                half3 nightDeep    = half3(0.0008h, 0.0230h, 0.0608h);
                half3 nightWaterBody = lerp(nightMid, nightShallow, (half)exp(-effectiveDepthM * 0.65));
                nightWaterBody = lerp(nightWaterBody, nightDeep, (half)(tDeep * 0.85));

                half3 waterCol = lerp(dayWaterBody * (half)dayRadiance, nightWaterBody, (half)(nightGlow * 0.88));

                // Sunlit shallow Voronoi caustic facets + nocturnal aqua current threads
                float vorFacet = smoothstep(0.58, 0.86, vor);
                float shallowCaustic = vorFacet * exp(-effectiveDepthM * 0.55);
                waterCol += colShallow * (half)(shallowCaustic * 0.20 * dayF * (1.0 - overcast * 0.6));
                waterCol += half3(0.0815h, 0.6814h, 0.6121h) * (half)(nightGlow * (shallowCaustic * 0.18 + currentRibbon * 0.36));

                // Luminous aerated turquoise (#9be0dc) river & stream current ribbons in daylight
                half3 aeratedTurquoise = half3(0.3346h, 0.7511h, 0.7231h); // #9be0dc
                half3 streamTint = lerp(colShallow, aeratedTurquoise, 0.52h) * (half)dayRadiance;
                waterCol = lerp(waterCol, streamTint, (half)clamp(currentRibbon * 0.50 * dayF, 0.0, 0.48));

                // 3.5 Clear Shallow Cove & Pier Underwater Caustic Dapples, White Y-Network Caustics (Ref 9) & Fish Silhouettes
                float clearShallowBand = smoothstep(0.14, 0.48, effectiveDepthM) * (1.0 - smoothstep(3.45, 4.50, effectiveDepthM));
                float underDistFade = 1.0 - smoothstep(78.0, 145.0, camDist);
                if (quality >= 0.5 && clearShallowBand > 0.004 && underDistFade > 0.004)
                {
                    float habitatMask = SampleCoveAndPierFishHabitat(IN.positionWS.xz, isRes, shoalMask);
                    float2 seabedXZ = IN.positionWS.xz - sunDir.xz * (effectiveDepthM * 0.34) + nWS.xz * (effectiveDepthM * 0.52);

                    // Delicate sunlit refracted seabed caustic web
                    float causA = GhibliWaterVoronoi(seabedXZ * 0.38, 1.32);
                    float causB = GhibliWaterVoronoi(seabedXZ * 0.55 + float2(9.4, -6.1), 1.02);
                    float causticDapple = smoothstep(0.48, 0.78, (causA + causB) * 0.52)
                        + smoothstep(0.68, 0.86, causA) * 0.38;
                    half3 causticPigment = lerp(colShallow, sunCol, 0.44h);
                    float causticWeight = clearShallowBand * underDistFade * (0.52 + 0.48 * habitatMask)
                        * (0.14 + 0.86 * dayF) * clearSunMask * (1.0 - rapidHotspot * 0.65);
                    waterCol += causticPigment * (half)(causticDapple * 0.18 * causticWeight);

                    // Crisp white Y-shaped surface caustic network (Ref 9 vivid turquoise pond & clear stream margins)
                    float yCausticFade = (1.0 - smoothstep(38.0, 92.0, camDist)) * (1.0 - smoothstep(2.1, 3.3, effectiveDepthM));
                    if (yCausticFade > 0.01 && (quality >= 1.5 || camDist < 38.0))
                    {
                        float yLine = SampleGhibliWhiteYCaustic(IN.positionWS.xz, nWS.xz, _FreeGuyTime);
                        half3 yCausticWhite = lerp(aeratedTurquoise, half3(0.9458h, 0.9912h, 0.9825h), 0.78h);
                        waterCol = lerp(
                            waterCol,
                            yCausticWhite,
                            (half)clamp(yLine * yCausticFade * clearShallowBand * dayF * clearSunMask * 0.46, 0.0, 0.44));
                    }

                    // Subtle swimming dark-teal fish silhouettes near floating aquaculture coves & riverside piers
                    float fishDepthGate = smoothstep(0.40, 0.72, effectiveDepthM);
                    float fishEnv = fishDepthGate * clearShallowBand * underDistFade * habitatMask * (1.0 - rapidHotspot * 0.85);
                    if (fishEnv > 0.01 && (quality >= 1.5 || camDist < 38.0))
                    {
                        float2 rotFishXZ = float2(
                            seabedXZ.x * 0.891 - seabedXZ.y * 0.454,
                            seabedXZ.x * 0.454 + seabedXZ.y * 0.891);
                        float fishLayerA = SampleShallowFishSchoolLayer(seabedXZ, 3.15, 1.0);
                        float fishLayerB = SampleShallowFishSchoolLayer(rotFishXZ, 3.85, 2.7) * 0.85;
                        float fishMask = saturate(max(fishLayerA, fishLayerB)) * fishEnv;

                        half3 deepFishTeal = half3(0.0008h, 0.0277h, 0.0461h);
                        half3 dorsalGlint  = half3(0.0060h, 0.0782h, 0.0844h);
                        half3 fishCol = lerp(deepFishTeal, dorsalGlint, (half)(saturate(causticDapple) * 0.35 * dayF));
                        float depthVeil = lerp(0.44, 0.24, saturate((effectiveDepthM - 0.5) / 3.8));
                        waterCol = lerp(waterCol, fishCol, (half)(fishMask * depthVeil * lerp(0.55, 1.0, dayF)));
                    }
                }

                // 3.8 Sunset / Night Honey-Amber (#ffb84d) Underwater Lantern Glow when _FreeGuyAtmosphereExtra.x > 0.45
                float lanternAlphaBoost = 0.0;
                float noctExtra = _FreeGuyAtmosphereExtra.x;
                if (noctExtra > 0.45)
                {
                    float lanternGate = smoothstep(0.45, 0.72, noctExtra);
                    float lanternPool = SampleSlackwaterLanternPool(IN.positionWS.xz, isRes);
                    float shallowLantern = (1.0 - smoothstep(0.45, 2.75, effectiveDepthM)) * smoothstep(0.02, 0.18, depthM);
                    float lanternNoise = 0.86 + 0.14 * sin(_FreeGuyTime * 2.85 + IN.positionWS.x * 0.35 - IN.positionWS.z * 0.28);
                    float lanternField = saturate(max(lanternPool * 0.92, shallowLantern * (0.34 + 0.66 * shoalMask))) * lanternGate * lanternNoise;
                    if (lanternField > 0.005)
                    {
                        half3 honeyAmber = half3(1.0000h, 0.4884h, 0.0718h); // #ffb84d
                        half3 amberCore  = half3(1.0000h, 0.7176h, 0.2373h);
                        half3 lanternCol = lerp(honeyAmber, amberCore, (half)smoothstep(0.45, 0.95, lanternField));
                        waterCol = lerp(waterCol, lanternCol, (half)clamp(lanternField * 0.64, 0.0, 0.64));
                        waterCol += honeyAmber * (half)(lanternField * 0.28);
                        lanternAlphaBoost = lanternField * 0.22;
                    }
                }

                // 4. Mirror Cerulean Sky, 4-Step Cumulonimbus Clouds & Lush Canopy Reflections (Ref 4 & Ref 6)
                float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float ndv = saturate(dot(nWS, viewDir));
                float fresnelBase = lerp(0.032, 0.088, mirrorCalm01);
                float fresnel = fresnelBase + (1.0 - fresnelBase) * pow(max(1.0 - ndv, 0.0001), lerp(4.5, 3.3, mirrorCalm01));
                float3 reflDir = reflect(-viewDir, nWS);

                float canopyReflMask = 0.0;
                half3 mirrorRefl = SampleGhibliMirrorSkyCloudCanopy(
                    IN.positionWS,
                    nWS,
                    reflDir,
                    windDir,
                    depthM,
                    dayF,
                    overcast,
                    mirrorCalm01,
                    canopyReflMask);

                float reflStrength = clamp(
                    (fresnel * lerp(0.44, 0.72, mirrorCalm01) + canopyReflMask * lerp(0.10, 0.26, mirrorCalm01))
                    * (1.0 - 0.42 * nightGlow),
                    0.04,
                    0.66);
                waterCol = lerp(waterCol, mirrorRefl, (half)reflStrength);

                // 5. Delicate Kazuo Oga Dancing Water Sun-Sparkles (#fffdf2, Ref 6) — ZERO giant blurry Phong blobs!
                float3 halfVec = normalize(sunDir + viewDir);
                float ndh = saturate(dot(nWS, halfVec));

                // Tight crisp solar reflection pinpoint ONLY (no wide pow(ndh, 26) specular smudge!)
                float tightSolarPinpoint = pow(max(ndh, 0.0001), 240.0) * 0.92 * clearSunMask;
                waterCol += half3(1.0000h, 0.9825h, 0.8912h) * (half)(tightSolarPinpoint * (0.12 + 0.88 * dayF));

                // Moonlit silver-aqua shimmer path at night
                float moonShimmer = pow(max(ndh, 0.0001), 110.0) * 0.52 * nightGlow * clearSunMask;
                waterCol += half3(0.2373h, 0.7549h, 0.8933h) * (half)moonShimmer;

                float sparkleRangeFade = (quality < 1.5)
                    ? (1.0 - smoothstep(95.0, 220.0, camDist))
                    : (1.0 - smoothstep(380.0, 1150.0, camDist));
                float sparkleDistFade = sparkleRangeFade * smoothstep(0.18, 0.85, depthM);
                if (quality >= 0.5 && sparkleDistFade > 0.005)
                {
                    float2 rippleCrestAxis = normalize(float2(-windDir.y, windDir.x) + perpDir * 0.35);
                    // Sun corridor + ambient sunlit pond wavelet catchlights (like the left pond in Ref 6!)
                    float sunCorridor = pow(max(ndh, 0.0001), 26.0) * 1.08
                        + (0.20 + 0.22 * mirrorCalm01) * smoothstep(0.18, 0.65, sunDir.y) * (1.0 - canopyReflMask * 0.65);

                    float sparkles = GhibliOgaDancingSparkle(IN.positionWS.xz + nWS.xz * 1.7, rippleCrestAxis, 3.85, _FreeGuyTime, 1.0)
                        + GhibliOgaDancingSparkle(IN.positionWS.xz - nWS.xz * 1.3, rippleCrestAxis, 6.40, _FreeGuyTime * 0.88, 2.7) * 0.85;

                    half3 warmIvoryGlint = half3(1.0000h, 0.9825h, 0.8912h); // #fffdf2 exact Ref 6 warm ivory glint
                    half3 sparkleTint = lerp(half3(0.3494h, 0.8727h, 0.9565h), lerp(warmIvoryGlint, sunCol, 0.22h), (half)dayF);
                    waterCol += sparkleTint * (half)(sparkles * sunCorridor * sparkleDistFade * clearSunMask * (0.32 + 0.88 * dayF));
                }

                // 5.5 Crisp 2-Step Cel Sun-Ripple Ribbons (#ffffff core + #9ef0e6 aqua rim)
                float celRibbonFade = (1.0 - smoothstep(48.0, 130.0, camDist)) * smoothstep(0.06, 0.28, depthM);
                float celRimMask = 0.0;
                float celCoreMask = 0.0;
                if (quality >= 0.5 && celRibbonFade > 0.004)
                {
                    float2 rAxis = normalize(float2(-windDir.y, windDir.x) + perpDir * 0.25);
                    float2 rPerp = float2(-rAxis.y, rAxis.x);
                    float2 rCoord = float2(dot(IN.positionWS.xz, rPerp) * 0.55, dot(IN.positionWS.xz, rAxis) * 1.35);
                    float rWarp = GhibliFbm2D(IN.positionWS.xz * 0.22 - windDir * (_FreeGuyTime * 0.16));
                    float rFine = GhibliNoise2D(rCoord * 0.95 + float2(rWarp * 2.4, -_FreeGuyTime * 0.38));
                    float rWave = 0.5 + 0.5 * sin(rCoord.y * 1.65 + rWarp * 5.2 - _FreeGuyTime * 1.75);
                    float rCluster = smoothstep(0.36, 0.64, GhibliFbm2D(IN.positionWS.xz * 0.12 + float2(4.2, -3.1) - windDir * (_FreeGuyTime * 0.05)));
                    float rSignal = (rWave * 0.46 + rFine * 0.54) * (0.58 + 0.42 * rCluster);
                    float sunRibbonGate = celRibbonFade * (0.36 + 0.64 * mirrorCalm01) * (0.18 + 0.82 * dayF) * clearSunMask;
                    celRimMask  = smoothstep(0.685, 0.715, rSignal) * sunRibbonGate;
                    celCoreMask = smoothstep(0.755, 0.785, rSignal) * sunRibbonGate;

                    half3 celAquaRim = half3(0.3494h, 0.8748h, 0.7970h); // #9ef0e6
                    half3 celCoreWhite = half3(1.0h, 1.0h, 1.0h);       // #ffffff
                    half3 rimLit = lerp(half3(0.1726h, 0.5789h, 0.5789h), celAquaRim, (half)smoothstep(0.08, 0.65, dayF));
                    half3 coreLit = lerp(half3(0.5789h, 0.8727h, 0.9141h), celCoreWhite, (half)smoothstep(0.08, 0.65, dayF));
                    waterCol = lerp(waterCol, rimLit, (half)(celRimMask * 0.85));
                    waterCol = lerp(waterCol, coreLit, (half)(celCoreMask * 0.95));
                }

                // 6. Crisp Shoreline & Boulder Cel-Foam Collars + Curved Stream Ribbons & Boulder V-Wakes (#62)
                float brushGrain = GhibliBrushGrain(IN.positionWS.xz * 0.30 + flowDir * (_FreeGuyTime * 0.20));
                float beadScallop = GhibliNoise2D(IN.positionWS.xz * 0.95 + flowDir * (_FreeGuyTime * 0.35));

                // 2-step cel shoreline & emerging-rock foam collar (#9ef0e6 outer aqua step + #ffffff inner lip)
                float collarBreath = sin(_FreeGuyTime * 1.95 - depthM * 12.0 + beadScallop * 3.8) * 0.035;
                float collarDepth = max(0.0, depthM + collarBreath);
                float celCollarOuter = (1.0 - smoothstep(0.22, 0.42, collarDepth))
                    * smoothstep(0.24, 0.48, beadScallop * 0.55 + brushGrain * 0.45);
                float immediateLip = (1.0 - smoothstep(0.02, 0.21, collarDepth))
                    * smoothstep(0.26, 0.56, beadScallop * 0.65 + brushGrain * 0.35);
                float shoreZone = (1.0 - smoothstep(0.05, 1.18, depthM)) * smoothstep(0.02, 0.06, depthM);
                float ringWave = sin(depthM * 15.5 - _FreeGuyTime * 2.15 + (rA - 0.5) * 1.75 + (brushGrain - 0.5) * 1.1);
                float lapRings = smoothstep(0.56, 0.90, ringWave) * shoreZone * smoothstep(0.32, 0.74, brushGrain);

                // Shallow stream/riffle boulder V-wakes & curved whitewater streaks (depth < 1.65m in river/streams)
                float streamWakeBand = isTail * (1.0 - smoothstep(0.85, 1.68, depthM)) * smoothstep(0.06, 0.22, depthM)
                    * (1.0 - smoothstep(65.0, 140.0, camDist));
                float2 boulderWake = float2(0.0, 0.0);
                if ((quality >= 1.5 || camDist < 42.0) && streamWakeBand > 0.01)
                {
                    boulderWake = SampleStreamBoulderVWakes(IN.positionWS.xz, flowDir, perpDir, _FreeGuyTime) * streamWakeBand;
                }

                // Aerated turquoise (#9be0dc / #9ef0e6) under-foam halo beneath boulder V-wakes & shoreline cel-foam collars
                half3 celFoamCollarAqua = half3(0.3494h, 0.8748h, 0.7970h); // #9ef0e6
                float turqUnderlay = clamp(boulderWake.x * 0.68 + currentRibbon * 0.35 + celCollarOuter * 0.85, 0.0, 0.86);
                waterCol = lerp(waterCol, lerp(aeratedTurquoise, celFoamCollarAqua, (half)celCollarOuter) * (half)dayRadiance, (half)(turqUnderlay * (0.28 + 0.58 * dayF)));

                float rapidWhitewater = smoothstep(0.32, 0.74, currentRibbon) * (0.14 + 0.68 * rapidHotspot);
                float stormWhitecaps = smoothstep(0.72, 0.89, (rA + rB) * 0.5) * smoothstep(0.55, 0.95, windStr) * 0.28;
                float foamFactor = clamp(
                    immediateLip * 0.95 + lapRings * 0.56 + boulderWake.y * 0.88 + rapidWhitewater + stormWhitecaps,
                    0.0,
                    0.96);

                half3 crispGouacheWhite = lerp((half3)_FoamColor.rgb, half3(1.0h, 1.0h, 1.0h), 0.75h); // #ffffff
                half3 dayFoam = crispGouacheWhite * (half)lerp(0.78, 1.0, overcast * 0.35);
                half3 nightFoam = half3(0.1812h, 0.6121h, 0.6814h);
                half3 foamRadiance = lerp(nightFoam, dayFoam, (half)smoothstep(0.06, 0.68, dayF));
                waterCol = lerp(waterCol, foamRadiance, (half)foamFactor);

                // 7. Aerial perspective + outer reservoir horizon melt
                waterCol = ApplyGhibliAerialPerspective(waterCol, IN.positionWS);
                if (outBlend > 0.01)
                {
                    half3 skyHor = GhibliResolveSkyHorizon();
                    float farWaterFade = smoothstep(680.0, 1480.0, max(abs(IN.positionWS.x), abs(IN.positionWS.z)));
                    waterCol = lerp(waterCol, skyHor, (half)(farWaterFade * 0.88));
                }

                // Crystal-clear optical transmittance for signedDepthM < 2.6 so Queue 2980..2986 boulders, kelp, carp & rays read vividly,
                // while cel sun-ripple ribbons & cel-foam collars boost surface alpha crisply and deep water (> 2.6m) stays richly opaque.
                float edgeFeather = smoothstep(-0.04, 0.22, signedDepthM);
                float tCrystal = smoothstep(1.95, 2.85, effectiveDepthM);
                float shallowBeerAlpha = lerp(0.30, 0.50, saturate(effectiveDepthM / 2.6));
                float deepBeerAlpha = lerp(0.50, 0.95, saturate(1.0 - exp(-max(0.0, effectiveDepthM - 1.80) * 0.42)));
                float distAlphaBoost = smoothstep(150.0, 420.0, camDist) * 0.32 * (1.0 - shoalMask * 0.65);
                float beerOpacity = saturate(lerp(shallowBeerAlpha, deepBeerAlpha, tCrystal) + distAlphaBoost);
                float surfaceOpaqueBoost = saturate(foamFactor * 0.76 + celRimMask * 0.62 + celCoreMask * 0.82 + celCollarOuter * 0.45 + lanternAlphaBoost);
                half alpha = (half)clamp(edgeFeather * lerp(beerOpacity, 0.97, surfaceOpaqueBoost), 0.0, 0.98);
                return half4(waterCol, alpha);
            }
            ENDHLSL
        }
    }
}
