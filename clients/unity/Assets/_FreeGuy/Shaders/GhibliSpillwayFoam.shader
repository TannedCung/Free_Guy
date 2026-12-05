Shader "FreeGuy/GhibliSpillwayFoam"
{
    Properties
    {
        _DeepEmerald ("Reservoir Deep Emerald", Color) = (0.098, 0.427, 0.420, 0.72)
        _AccelEmerald ("Weir Accelerating Emerald", Color) = (0.212, 0.608, 0.580, 0.84)
        _TurquoiseBase ("Aerated Jade Turquoise", Color) = (0.498, 0.831, 0.812, 0.94)
        _WhitewaterFoam ("Whitewater Foam", Color) = (0.969, 0.984, 0.980, 1.0)
        _ScrollSpeed ("Flow Scroll Speed", Range(0.5, 8.0)) = 3.8
        _IsMistPuff ("Mist Puff Mode", Float) = 0.0
        _SunRainbowHint ("Sunlit Rainbow Prism Hint", Range(0.0, 1.0)) = 0.44
        _MistOpacity ("Mist Puff Master Opacity", Range(0.05, 0.65)) = 0.32
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Off
        Offset -2, -2

        Pass
        {
            Name "SpillwayForward"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing

            #include "Includes/GhibliLighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _DeepEmerald;
                float4 _AccelEmerald;
                float4 _TurquoiseBase;
                float4 _WhitewaterFoam;
                float _ScrollSpeed;
                float _IsMistPuff;
                float _SunRainbowHint;
                float _MistOpacity;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float4 color      : COLOR; // r = aeration [0..1], a = opacity / puff AO
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float2 uv         : TEXCOORD2;
                float3 positionOS : TEXCOORD3;
                float4 vcol       : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            // Explicit LOD-0 LUT tap (100% WebGPU/WGSL-safe inside per-mode & discard branches)
            float4 SampleSpillwayNoiseLod0(float2 p)
            {
                if (_FreeGuyNoiseLutReady > 0.5)
                {
                    return SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0);
                }
                float n = GhibliHash21(floor(p));
                return float4(n, n, n, n);
            }

            // Soft pastel Studio Ghibli mist-rainbow prism spectrum (linear space)
            half3 EvaluateGhibliMistRainbow(float spectralT)
            {
                float t = saturate(spectralT);
                half3 cRed    = GhibliSRGB(0.975, 0.655, 0.620); // sunlit coral-rose
                half3 cGold   = GhibliSRGB(0.988, 0.865, 0.545); // warm honey-amber
                half3 cMint   = GhibliSRGB(0.625, 0.925, 0.775); // jade-mint
                half3 cAzure  = GhibliSRGB(0.595, 0.835, 0.985); // cerulean sky
                half3 cViolet = GhibliSRGB(0.790, 0.705, 0.960); // soft iris-lavender

                half3 ab = lerp(cRed,   cGold,   (half)smoothstep(0.00, 0.26, t));
                ab       = lerp(ab,     cMint,   (half)smoothstep(0.26, 0.52, t));
                ab       = lerp(ab,     cAzure,  (half)smoothstep(0.52, 0.78, t));
                ab       = lerp(ab,     cViolet, (half)smoothstep(0.78, 1.00, t));
                return ab;
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);

                float3 rawPosOS = IN.positionOS.xyz;
                float3 scaledPosOS = rawPosOS;

                if (_IsMistPuff > 0.5 && _SunRainbowHint > 0.05)
                {
                    // Broaden spillway plunge mist puffs into wide overlapping veil layers across the 42.0m cauldron
                    // (Craft-village steam has _SunRainbowHint == 0.0 and preserves its exact compact 1.0x scale)
                    scaledPosOS = float3(rawPosOS.x * 2.04, rawPosOS.y * 1.36, rawPosOS.z * 2.04);
                }

                float3 posWS = TransformObjectToWorld(scaledPosOS);
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);

                if (_IsMistPuff > 0.5)
                {
                    if (_SunRainbowHint > 0.05)
                    {
                        // Smooth billowing vapor drift across the cohesive plunge-cauldron mist veil
                        float waveA = sin(posWS.x * 0.11 + _FreeGuyTime * 1.18 + posWS.z * 0.09);
                        float waveB = cos(posWS.y * 0.14 - _FreeGuyTime * 0.94 + posWS.x * 0.07);
                        posWS += normWS * (waveA * waveB * 0.62) + float3(waveB * 0.35, 0.18 * waveA, -waveA * 0.35);
                    }
                    else
                    {
                        // Delicate rising hearth/still steam wisp motion
                        float steamWave = sin(posWS.y * 2.1 - _FreeGuyTime * 2.25 + posWS.x * 1.7) * 0.035;
                        posWS.xz += float2(steamWave, -steamWave * 0.7);
                    }
                }
                else
                {
                    float2 relWeir = posWS.xz - float2(-103.02, 154.59);
                    float alongM = dot(relWeir, float2(-0.5297, -0.8482));
                    float acrossM = dot(relWeir, float2(-0.8482, 0.5297));

                    float abovePool = smoothstep(42.25, 45.5, posWS.y);
                    float upperCalm = smoothstep(-4.0, 26.0, alongM);
                    float aeration = saturate(IN.color.r) * (0.25 + 0.75 * upperCalm);

                    // Pin displacement to 0 right at the y = 53.5m mũi phun lip (uv.y == 2.20) so airborne jet never gaps
                    float dLip = (IN.uv.y - 2.20) * 9.5;
                    float lipWeldGuard = 1.0 - exp(-(dLip * dLip));

                    // Standing hydraulic-jump roller & ballistic rooster-tail surge along airborne parabolic ski-jump arc
                    float roller = sin(alongM * 0.32 - _FreeGuyTime * 15.6 + acrossM * 0.26) * 0.12
                        + cos(alongM * 0.18 - _FreeGuyTime * 11.2 - acrossM * 0.20) * 0.08;
                    float dBuck = (posWS.y - 52.8) * 0.22;
                    float bucketJump = exp(-(dBuck * dBuck))
                        * sin(alongM * 0.52 - _FreeGuyTime * 17.8 + acrossM * 0.16) * 0.14;

                    float inAirborneArc = smoothstep(2.24, 2.42, IN.uv.y) * (1.0 - smoothstep(3.02, 3.24, IN.uv.y));
                    float arcSurge = sin(IN.uv.y * 14.0 - _FreeGuyTime * 19.5 + acrossM * 0.22) * 0.22
                        + cos(IN.uv.y * 8.5 - _FreeGuyTime * 13.4 - acrossM * 0.31) * 0.12;
                    float sprayCurtainFlutter = (1.0 - saturate(IN.color.b)) * inAirborneArc
                        * sin(IN.uv.y * 18.0 - _FreeGuyTime * 21.0 + acrossM * 0.45) * 0.28;

                    posWS.y += ((roller * aeration + bucketJump) * (0.20 + 0.80 * abovePool) + arcSurge * inAirborneArc) * lipWeldGuard;
                    posWS += normWS * (sprayCurtainFlutter * lipWeldGuard);
                }

                OUT.positionWS = posWS;
                OUT.positionCS = TransformWorldToHClip(posWS);
                OUT.normalWS = normWS;
                OUT.uv = IN.uv;
                OUT.positionOS = rawPosOS;
                OUT.vcol = IN.color;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);

                float dayF = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);
                float riverY = _FreeGuyRiverBaseY > 1.0 ? _FreeGuyRiverBaseY : 42.0;

                // =========================================================================
                // MODE A: Cohesive, Feathered Painterly Mist Veil & Rising Craft Steam (_IsMistPuff > 0.5)
                // =========================================================================
                if (_IsMistPuff > 0.5)
                {
                    float3 nMist = length(IN.normalWS) > 0.001 ? normalize(IN.normalWS) : float3(0.0, 1.0, 0.0);
                    float3 camDelta = _WorldSpaceCameraPos.xyz - IN.positionWS;
                    float camDist = length(camDelta);
                    float3 viewDir = camDist > 0.001 ? (camDelta / camDist) : float3(0.0, 1.0, 0.0);

                    float ndvRaw = dot(nMist, viewDir);
                    if (ndvRaw <= 0.03)
                    {
                        discard;
                    }
                    float ndv = saturate(ndvRaw);
                    bool isSpillwayMist = (_SunRainbowHint > 0.05);

                    if (!isSpillwayMist)
                    {
                        // Compact Tày Craft Village / Forge steam wisps (preserve delicate hearth/still steam)
                        float steamRim = pow(max(ndv, 0.0001), 1.45) * smoothstep(0.03, 0.35, ndv);
                        float2 steamUV = IN.positionWS.xz * 0.85 + float2(IN.positionWS.y * 0.65, -_FreeGuyTime * 0.85);
                        float steamFbm = saturate(SampleSpillwayNoiseLod0(steamUV).g * 0.65 + SampleSpillwayNoiseLod0(steamUV * 1.9).b * 0.35);
                        float steamTop = saturate(nMist.y * 0.5 + 0.5) * lerp(0.78, 1.02, saturate(IN.vcol.a));
                        half3 steamDay = lerp(GhibliResolveSkyHorizon(), GhibliResolveCloudTop(), (half)(0.58 + 0.32 * steamTop));
                        half3 steamNight = GhibliSRGB(0.48, 0.76, 0.82) * 0.62h;
                        half3 steamCol = ApplyGhibliAerialPerspective(
                            lerp(steamNight, steamDay, (half)smoothstep(0.06, 0.56, dayF)),
                            IN.positionWS);
                        float steamOpacity = _MistOpacity > 0.01 ? _MistOpacity : 0.58;
                        float steamAlpha = steamRim * (0.42 + 0.58 * steamFbm) * smoothstep(1.2, 5.5, camDist) * steamOpacity;
                        clip((half)steamAlpha - 0.006h);
                        return half4(steamCol, (half)clamp(steamAlpha, 0.0, 0.44));
                    }

                    // Spillway Plunge-Cauldron Mist Veil:
                    // 1. Unified macro-volume envelope across all 6 puff sub-lobes (eliminates per-lobe cotton-ball spheres!)
                    float3 relMacro = (IN.positionOS - float3(0.0, 0.52, 0.0)) / float3(8.2, 5.4, 7.2);
                    float macroDist = length(relMacro);

                    // 2. Multi-layered world-coherent rising Kazuo Oga vapor billows using 512x512 5-octave (.a), 3-octave (.g) & dry-brush (.b)!
                    float2 mistUV1 = IN.positionWS.xz * 0.036 + float2(IN.positionWS.y * 0.030, -_FreeGuyTime * 0.28);
                    float2 mistUV2 = IN.positionWS.xz * 0.086 + float2(-IN.positionWS.y * 0.058 + 4.1, -_FreeGuyTime * 0.48);
                    float2 mistUV3 = IN.positionWS.xz * 0.185 + float2(IN.positionWS.y * 0.092 - 2.3, -_FreeGuyTime * 0.68);
                    float vaporCoarse = SampleSpillwayNoiseLod0(mistUV1).a;
                    float vaporMid    = SampleSpillwayNoiseLod0(mistUV2).g;
                    float vaporBrush  = SampleSpillwayNoiseLod0(mistUV3).b;
                    float vaporBillow = saturate(vaporCoarse * 0.46 + vaporMid * 0.34 + vaporBrush * 0.20);

                    // Deep FBM radial & grazing feather — ZERO circular polka-dot silhouettes!
                    float warpedMacroR = macroDist + (vaporCoarse - 0.5) * 0.48 + (vaporMid - 0.5) * 0.26;
                    float radialSoft = pow(saturate(1.0 - warpedMacroR * 0.90), 1.65);
                    float grazingSoft = smoothstep(0.03, 0.44, ndv) * pow(max(ndv, 0.0001), 0.68);
                    float wispyVeil = smoothstep(0.15, 0.74, radialSoft * (0.36 + 1.12 * vaporBillow)) * grazingSoft;

                    float waterDepthSoft = smoothstep(riverY - 0.55, riverY + 3.20, IN.positionWS.y);
                    float nearCamSoft = smoothstep(2.5, 11.5, camDist);

                    // 3. Lush Multi-Layered Spray Lighting:
                    //    Warm sunlit cream/honey crest (#E8EDE9 / #FDEDBC) + cool turquoise-jade cauldron bounce (#4AA5A1 / #B6E7EC)!
                    float3 sunDir = GhibliResolveSunDir();
                    half3 sunCol  = GhibliResolveSunColor();
                    float heightCrown = saturate((IN.positionWS.y - riverY) / 18.5);
                    float sunSideLobe = saturate(dot(nMist, sunDir) * 0.5 + 0.5);
                    float topLift = saturate(0.24 + 0.42 * heightCrown + 0.22 * vaporBillow + 0.18 * sunSideLobe) * lerp(0.84, 1.06, saturate(IN.vcol.a));

                    float sunsetMask = saturate(1.0 - abs(dayF - 0.66) * 3.2) * (1.0 - overcast * 0.7);
                    half3 warmMistCrown = lerp(
                        lerp(GhibliSRGB(0.910, 0.929, 0.914), GhibliResolveCloudTop(), 0.50h), // #E8EDE9 warm daylight cream
                        GhibliSRGB(0.992, 0.929, 0.737),                                       // #FDEDBC golden sunset halo
                        (half)(sunsetMask * 0.72));
                    half3 coolTurquoiseBounce = lerp(
                        GhibliSRGB(0.290, 0.647, 0.631), // #4AA5A1 Ponyo mid turquoise-jade cauldron shadow bounce
                        GhibliSRGB(0.714, 0.906, 0.925), // #B6E7EC airy aerated mist aqua
                        (half)(0.42 + 0.38 * heightCrown));
                    half3 lavenderFold = lerp(GhibliResolveSkyHorizon(), GhibliSRGB(0.831, 0.847, 0.878), 0.52h); // #D4D8E0

                    // Base catches turquoise water bounce, mid catches lavender-sky air, crown catches warm sunlight!
                    half3 dayMistCol = lerp(coolTurquoiseBounce, lavenderFold, (half)smoothstep(0.05, 0.52, topLift));
                    dayMistCol = lerp(dayMistCol, warmMistCrown, (half)smoothstep(0.42, 0.92, topLift));

                    float clearSunGate = dayF * smoothstep(0.18, 0.48, dayF) * (1.0 - overcast * 0.72);
                    float sunForward = pow(max(saturate(dot(-viewDir, sunDir)), 0.0001), 2.5) * clearSunGate;
                    float sunCrown = saturate(dot(nMist, sunDir) * 0.55 + 0.45) * clearSunGate * smoothstep(0.35, 0.92, topLift);
                    // Gentle HDR warm sunlit spray glow (1.08..1.22) so waterfall mist catches soft dreamy URP Bloom!
                    dayMistCol += lerp(sunCol, GhibliSRGB(0.992, 0.929, 0.737), (half)(sunsetMask * 0.6))
                        * (half)(sunForward * 0.28 + sunCrown * 0.18);

                    // 4. Subtle sunlit waterfall mist-rainbow prism (_SunRainbowHint)
                    float rainbowHint = _SunRainbowHint * (1.0 + saturate(_FreeGuyWeatherParams.y) * 0.45);
                    if (rainbowHint > 0.005 && clearSunGate > 0.02)
                    {
                        float antiSolarCos = dot(viewDir, sunDir);
                        float viewBowBand = 1.0 - smoothstep(0.0, 0.22, abs(antiSolarCos - 0.68));
                        float2 relPlume = IN.positionWS.xz - float2(-194.95, 7.38);
                        float arcRadius = length(float3(relPlume.x * 0.78, (IN.positionWS.y - 43.4) * 1.06, relPlume.y * 0.78));
                        float spatialArcT = saturate((arcRadius - 9.5) / 16.5);
                        float spatialBand = smoothstep(0.04, 0.26, spatialArcT) * (1.0 - smoothstep(0.74, 0.98, spatialArcT));

                        float bowMask = saturate(max(viewBowBand * 0.85, spatialBand * 0.78))
                            * smoothstep(riverY + 2.0, riverY + 10.5, IN.positionWS.y)
                            * (0.65 + 0.35 * vaporMid);
                        float spectralCoord = saturate(lerp(spatialArcT, saturate((antiSolarCos - 0.52) / 0.32), viewBowBand * 0.55));
                        half3 prismCol = EvaluateGhibliMistRainbow(spectralCoord);
                        dayMistCol = lerp(dayMistCol, prismCol, (half)clamp(bowMask * rainbowHint * clearSunGate * 0.30, 0.0, 0.28));
                    }

                    dayMistCol *= (half)lerp(1.0, 0.84, overcast * 0.45);

                    half3 nightMistCol = lerp(GhibliSRGB(0.090, 0.286, 0.435), GhibliSRGB(0.42, 0.70, 0.80), (half)saturate(topLift)) * 0.78h;
                    half3 mistCol = lerp(nightMistCol, dayMistCol, (half)smoothstep(0.06, 0.56, dayF));
                    mistCol = ApplyGhibliAerialPerspective(mistCol, IN.positionWS);

                    // Lush layered billowing alpha so overlapping veil puffs compound into a rich sunlit mist plume!
                    float baseOpacity = _MistOpacity > 0.01 ? _MistOpacity : 0.38;
                    float mistAlpha = wispyVeil * waterDepthSoft * nearCamSoft * (baseOpacity * 0.54);
                    clip((half)mistAlpha - 0.003h);
                    return half4(mistCol, (half)clamp(mistAlpha, 0.0, 0.185));
                }

                // =========================================================================
                // MODE B: 4-Bay Emerald Acceleration -> Streaked Kazuo Oga Chute Whitewater (#f7fbfa / #7fd4cf)
                //         -> Ski-Jump Jet, Wide-Open 42.0m Plunge Cauldron & Feathered Dividing-Mole Confluence Wake
                // =========================================================================
                float2 relWeir = IN.positionWS.xz - float2(-103.02, 154.59);
                float alongChuteM = dot(relWeir, float2(-0.5297, -0.8482));
                float acrossChuteM = dot(relWeir, float2(-0.8482, 0.5297));

                bool isRainStreak = (IN.vcol.g < 0.96 && IN.vcol.a < 0.68);
                bool inSpillwayCorridor = !isRainStreak
                    && (alongChuteM > -45.0 && alongChuteM < 560.0 && abs(acrossChuteM) < 175.0 && IN.positionWS.y < 96.0);
                if (!inSpillwayCorridor)
                {
                    half3 rainCol = lerp(GhibliResolveSkyHorizon(), GhibliSRGB(0.88, 0.95, 0.98), 0.55h);
                    rainCol *= (half)lerp(0.35, 0.95, dayF);
                    half rainAlpha = (half)saturate(IN.vcol.a * 0.42);
                    return half4(rainCol, rainAlpha);
                }

                // Normalized longitudinal flow progression:
                //   flowV < 0.00        : upstream 92m reservoir approach sheet
                //   flowV in 0.00..0.44 : 4 WES ogee spillway bays, Tainter gates & 3 splitter piers (emerald acceleration!)
                //   flowV in 0.44..1.85 : steep inclined chute progressive aeration into streaked Kazuo Oga whitewater
                //   flowV in 1.85..2.35 : concave bucket hydraulic-jump rollers & mũi phun flip-bucket launch
                //   flowV > 2.35        : ski-jump plunge cauldron & SW dividing-mole wake -> southern confluence
                float geomFlowV = alongChuteM / 63.4;
                float flowV = (abs(IN.uv.y) > 0.0001 || alongChuteM < 6.0) ? IN.uv.y : geomFlowV;

                float headDropM = max(0.0, 89.5 - IN.positionWS.y);
                float uCross = saturate(IN.uv.x);
                float onPoolWake = 1.0 - smoothstep(riverY + 0.35, riverY + 1.95, IN.positionWS.y);

                // Curved-ribbon local transverse coordinate + multi-octave FBM domain warp (ZERO rigid parallel stripes!)
                float speed = max(0.8, _ScrollSpeed) * 1.45;
                float streamCoord = lerp(alongChuteM * 0.080 + headDropM * 0.050, flowV * 4.6, onPoolWake * 0.72);
                float ribbonCrossM = (uCross - 0.5) * 52.0;

                float warpCoarse = SampleSpillwayNoiseLod0(float2(ribbonCrossM * 0.095, streamCoord * 0.42 - _FreeGuyTime * (speed * 0.36))).g;
                float warpMed    = SampleSpillwayNoiseLod0(IN.positionWS.xz * 0.068 - float2(-0.53, -0.85) * (_FreeGuyTime * 1.55)).g;
                float crossWarped = ribbonCrossM + (warpCoarse - 0.5) * (3.2 + 5.8 * saturate(flowV * 0.55)) + (warpMed - 0.5) * 2.8;

                float2 flowUV1 = float2(crossWarped * 0.165, streamCoord - _FreeGuyTime * speed);
                float2 flowUV2 = float2(crossWarped * 0.340 + 3.7, streamCoord * 1.62 - _FreeGuyTime * (speed * 1.38));
                float2 flowUV3 = float2(crossWarped * 0.720 - 7.1, streamCoord * 2.45 - _FreeGuyTime * (speed * 1.82));

                float streakMacro = SampleSpillwayNoiseLod0(flowUV1).a;
                float streakMid   = SampleSpillwayNoiseLod0(flowUV2).g;
                float sprayFine   = SampleSpillwayNoiseLod0(flowUV3).r;
                float brushGrain  = SampleSpillwayNoiseLod0(float2(crossWarped * 0.45, streamCoord * 1.25 - _FreeGuyTime * (speed * 1.05))).b;

                float filamentNoise = SampleSpillwayNoiseLod0(float2(crossWarped * 0.82, streamCoord * 0.54 - _FreeGuyTime * (speed * 1.22))).r;
                float waterfallFilaments = smoothstep(0.36, 0.76, filamentNoise * 0.54 + streakMid * 0.46);

                // 2. Upper 4 Gate Bays & 3 Splitter Piers: V-Spreading FBM-Meandering Pier Wakes (merges cleanly down glacis!)
                float onInclinedChute = smoothstep(riverY + 1.2, riverY + 9.5, IN.positionWS.y);
                float pierZone = smoothstep(0.04, 0.26, flowV) * (1.0 - smoothstep(0.52, 1.28, flowV)) * onInclinedChute;
                float pierSpreadW = 0.024 + max(0.0, flowV - 0.06) * 0.105;
                float uPier = uCross + (warpCoarse - 0.5) * (0.018 + saturate(flowV * 0.5) * 0.075);

                float dP0 = (uPier - 0.25) / pierSpreadW;
                float dP1 = (uPier - 0.50) / pierSpreadW;
                float dP2 = (uPier - 0.75) / pierSpreadW;
                float pierWake = saturate(exp(-dP0 * dP0) + exp(-dP1 * dP1) + exp(-dP2 * dP2))
                    * pierZone * (0.62 + 0.38 * streakMacro);

                // Subtle deep-sluice splitter turbulence in upper bay quarter only (zero full-chute stripes!)
                float bayLocal = frac(uPier * 4.0) - 0.5;
                float dSplit = bayLocal / (0.075 + max(0.0, flowV) * 0.14);
                float splitterWake = exp(-(dSplit * dSplit))
                    * smoothstep(0.10, 0.34, flowV) * (1.0 - smoothstep(0.46, 0.92, flowV)) * onInclinedChute;

                float sideWallSpray = smoothstep(0.39, 0.495, abs(uCross - 0.5 + (warpMed - 0.5) * 0.04))
                    * onInclinedChute * smoothstep(0.08, 0.38, flowV);

                // Progressive self-aeration curve: translucent emerald in upper 4 bays -> streaked whitewater down chute
                float upperBayEmeraldMask = 1.0 - smoothstep(0.05, 0.52, flowV);
                float glacisAeration = smoothstep(0.16, 1.28, flowV);
                float aeration = saturate(lerp(IN.vcol.r * 0.20, max(IN.vcol.r, glacisAeration * 0.90), 1.0 - upperBayEmeraldMask));

                // 3. Concave Bucket Rollers, Parabolic Airborne Ski-Jump Trajectory Arc & 38m Plunge-Cauldron Boil
                float bucketZone = smoothstep(1.50, 1.92, flowV) * (1.0 - smoothstep(2.45, 3.05, flowV));
                float rollerWave = 0.5 + 0.5 * sin(streamCoord * 5.2 - _FreeGuyTime * (speed * 1.90) + streakMacro * 3.8);
                float hydraulicJumpRoller = bucketZone * smoothstep(0.34, 0.86, rollerWave);

                float inAirborneJet = smoothstep(2.18, 2.38, flowV) * (1.0 - smoothstep(3.10, 3.35, flowV));
                float skiJumpCrest = max(
                    (1.0 - onInclinedChute) * smoothstep(riverY + 0.15, riverY + 4.8, IN.positionWS.y),
                    inAirborneJet * smoothstep(riverY + 0.8, riverY + 12.0, IN.positionWS.y));
                float isSprayCurtain = 1.0 - saturate(IN.vcol.b);

                float ribbonComposite = streakMacro * 0.44 + streakMid * 0.34 + sprayFine * 0.16 + (brushGrain - 0.5) * 0.14;
                float cascadeStreaks = smoothstep(0.32, 0.74, ribbonComposite) * (0.48 + 0.52 * waterfallFilaments);

                float weirStreamlines = smoothstep(0.64, 0.88, filamentNoise * 0.62 + sprayFine * 0.38)
                    * smoothstep(-0.18, 0.16, flowV) * upperBayEmeraldMask * 0.26;

                float foamMask = saturate(
                    weirStreamlines
                    + (1.0 - upperBayEmeraldMask * 0.88) * (
                        aeration * 0.44
                        + cascadeStreaks * (0.36 + 0.58 * glacisAeration)
                        + waterfallFilaments * glacisAeration * 0.24)
                    + pierWake * 0.40
                    + splitterWake * 0.24
                    + sideWallSpray * 0.34
                    + hydraulicJumpRoller * 0.46
                    + skiJumpCrest * 0.52
                    + inAirborneJet * (0.28 + 0.36 * waterfallFilaments));

                // Churning boil & broken gouache shockwave arcs in the 38m-wide parabolic ski-jump impact cauldron
                float dPlungeImpact = length(IN.positionWS.xz - float2(-194.95, 7.38));
                float dPlungeDown   = length(IN.positionWS.xz - float2(-208.0, -14.0));
                float dPlunge = min(dPlungeImpact, dPlungeDown * 0.96);
                if (onPoolWake > 0.05 && dPlunge < 78.0)
                {
                    float shockRing = sin(dPlunge * 0.44 - _FreeGuyTime * 5.6 + warpMed * 4.8) * 0.5 + 0.5;
                    float coreBoil = 1.0 - smoothstep(8.0, 22.0, dPlungeImpact);
                    float cauldronBoil = (1.0 - smoothstep(10.0, 62.0, dPlunge)) * (0.54 + 0.46 * shockRing) * (0.55 + 0.45 * streakMid);
                    foamMask = saturate(foamMask + cauldronBoil * 0.52 + coreBoil * 0.42);
                }

                // Downstream SW Dividing-Mole wake breakup -> calm jade-emerald southern confluence (ref_05.jpg)
                float wakeDownstreamT = saturate((flowV - 3.25) / 1.35) * onPoolWake;
                float confluenceFade = smoothstep(0.35, 0.98, wakeDownstreamT);
                foamMask = lerp(foamMask, foamMask * smoothstep(0.28, 0.82, ribbonComposite + warpMed * 0.25) * 0.68, confluenceFade);

                // Sparkling sunlit spray droplets along aerated cascade & ski-jump lip
                float2 dropletCellUV = float2(crossWarped * 1.65, streamCoord * 4.0 - _FreeGuyTime * (speed * 2.15));
                float dropletNoise = SampleSpillwayNoiseLod0(dropletCellUV).r;
                float sprayDroplets = smoothstep(0.74, 0.92, dropletNoise)
                    * smoothstep(0.22, 0.72, flowV) * (1.0 - onPoolWake * 0.75)
                    * (0.42 + 0.58 * skiJumpCrest + 0.35 * hydraulicJumpRoller);

                // 4. Linear-space Studio Ghibli Ponyo / Marnie Palette Progression (#74 Table 1D):
                //    Deep Cerulean-Teal (#218795) -> Mid Turquoise-Jade (#4AA5A1) -> Aerated Water Foam (#B6E7EC) -> Sunlit Cream Foam
                half3 deepEmeraldLin  = (_DeepEmerald.a > 0.01)   ? (half3)_DeepEmerald.rgb   : GhibliSRGB(0.129, 0.529, 0.584); // #218795
                half3 accelEmeraldLin = (_AccelEmerald.a > 0.01)  ? (half3)_AccelEmerald.rgb  : GhibliSRGB(0.290, 0.647, 0.631); // #4AA5A1
                half3 jadeTurqLin     = (_TurquoiseBase.a > 0.01) ? (half3)_TurquoiseBase.rgb : GhibliSRGB(0.714, 0.906, 0.925); // #B6E7EC
                half3 confluenceEmeraldLin = GhibliSRGB(0.290, 0.647, 0.631); // #4AA5A1 calm confluence turquoise-jade

                float accelPhase = smoothstep(-0.26, 0.22, flowV);
                float turquoisePhase = smoothstep(0.14, 0.62, flowV);
                half3 upperEmerald = lerp(deepEmeraldLin, accelEmeraldLin, (half)accelPhase);
                half3 aeratedTurquoise = lerp(accelEmeraldLin, jadeTurqLin, (half)(0.54 + 0.46 * streakMid));
                half3 jadeCore = lerp(upperEmerald, aeratedTurquoise, (half)turquoisePhase);
                jadeCore = lerp(jadeCore, confluenceEmeraldLin, (half)(confluenceFade * 0.74));

                float nightGlow = 1.0 - smoothstep(0.08, 0.52, dayF);
                float diurnalScale = lerp(0.55, 1.04, smoothstep(0.0, 0.85, dayF)) * lerp(1.0, 0.76, overcast);

                half3 dayBase = jadeCore * (half)diurnalScale;
                half3 nightBase = GhibliSRGB(0.10, 0.42, 0.54) * 0.72h;
                half3 waterCoreCol = lerp(dayBase, nightBase, (half)(nightGlow * 0.82));

                half3 creamFoamLin = (_WhitewaterFoam.a > 0.01) ? (half3)_WhitewaterFoam.rgb : GhibliSRGB(0.969, 0.984, 0.980); // #f7fbfa
                half3 dayFoam = creamFoamLin * (half)lerp(0.80, 1.08, dayF * (1.0 - overcast * 0.40));
                half3 nightFoam = GhibliSRGB(0.58, 0.84, 0.90) * 0.82h;
                half3 foamCol = lerp(nightFoam, dayFoam, (half)smoothstep(0.06, 0.68, dayF));

                half3 col = lerp(waterCoreCol, foamCol, (half)smoothstep(0.14, 0.84, foamMask));

                // Sunlit sky-Fresnel gleam on translucent upper-bay emerald sheet + sparkling HDR spray droplets
                float3 nWS = length(IN.normalWS) > 0.01 ? normalize(IN.normalWS) : float3(0.0, 1.0, 0.0);
                float3 viewDirWS = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float weirFresnel = pow(max(1.0 - saturate(dot(nWS, viewDirWS)), 0.0001), 3.0) * upperBayEmeraldMask;
                col += GhibliResolveSkyHorizon() * (half)(weirFresnel * 0.22 * dayF);

                float sunFacing = saturate(dot(nWS, GhibliResolveSunDir()));
                float sunSpecBoost = (0.34 + 0.66 * skiJumpCrest) * 0.16;
                col += GhibliResolveSunColor() * (half)(sunFacing * sunSpecBoost * dayF * (1.0 - overcast * 0.7));
                // Sparkling sunlit droplets kiss 1.18..1.38 HDR for soft dreamy spray bloom!
                col += lerp(GhibliResolveSunColor(), GhibliSRGB(1.0, 0.99, 0.92), 0.45h)
                    * (half)(sprayDroplets * (0.32 + 0.42 * sunFacing) * dayF * (1.0 - overcast * 0.65));

                col = ApplyGhibliAerialPerspective(col, IN.positionWS);

                // 5. Feathered Lateral Spray-Curtain & Downstream Wake Dissolution (ZERO straight polygon edges!)
                float chuteEdgeFade = 1.0 - smoothstep(0.42, 0.498, abs(uCross - 0.5));
                float wakeWispU = abs(uCross - 0.5 + (warpMed - 0.5) * 0.18 + (streakMid - 0.5) * 0.10);
                float wakeEdgeFade = 1.0 - smoothstep(0.20, 0.46, wakeWispU);
                float sprayCurtainBreakup = lerp(
                    1.0,
                    smoothstep(0.24, 0.78, waterfallFilaments * 0.62 + sprayFine * 0.38),
                    isSprayCurtain * 0.72);
                float lateralFade = lerp(chuteEdgeFade, wakeEdgeFade, onPoolWake) * sprayCurtainBreakup;

                float upperBayTranslucency = lerp(0.58, 0.86, smoothstep(-0.25, 0.32, flowV));
                float chuteBodyOpacity = lerp(upperBayTranslucency, 0.95, smoothstep(0.20, 0.68, flowV));

                float poolWakeOpacity = smoothstep(0.14, 0.72, IN.vcol.a * (0.64 + 0.52 * ribbonComposite) * (0.68 + 0.42 * warpMed))
                    * IN.vcol.a;
                float wakeBreakup = lerp(IN.vcol.a * chuteBodyOpacity, poolWakeOpacity, onPoolWake);

                half alpha = (half)clamp(wakeBreakup * (0.78 + foamMask * 0.24 + sprayDroplets * 0.08) * lateralFade, 0.0, 0.96);
                clip(alpha - 0.008h);

                return half4(col, alpha);
            }
            ENDHLSL
        }
    }
}
