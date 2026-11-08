Shader "FreeGuy/GhibliSpillwayFoam"
{
    Properties
    {
        _DeepEmerald ("Reservoir Deep Emerald", Color) = (0.106, 0.471, 0.455, 0.72)
        _AccelEmerald ("Weir Accelerating Emerald", Color) = (0.220, 0.659, 0.616, 0.84)
        _TurquoiseBase ("Aerated Turquoise", Color) = (0.322, 0.835, 0.796, 0.94)
        _WhitewaterFoam ("Whitewater Foam", Color) = (0.965, 0.988, 0.984, 1.0)
        _ScrollSpeed ("Flow Scroll Speed", Range(0.5, 8.0)) = 3.8
        _IsMistPuff ("Mist Puff Mode", Float) = 0.0
        _SunRainbowHint ("Sunlit Rainbow Prism Hint", Range(0.0, 1.0)) = 0.42
        _MistOpacity ("Mist Puff Master Opacity", Range(0.05, 0.65)) = 0.30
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
                float4 vcol       : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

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

                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);

                if (_IsMistPuff > 0.5)
                {
                    // Gentle organic turbulent vapor breathing on billowing plunge-pool mist puffs
                    float puffWave = sin(posWS.x * 0.21 + _FreeGuyTime * 1.45 + posWS.z * 0.17)
                        * cos(posWS.y * 0.19 - _FreeGuyTime * 1.12);
                    posWS += normWS * (puffWave * 0.22);
                }
                else
                {
                    float2 relWeir = posWS.xz - float2(-103.02, 154.59);
                    float alongM = dot(relWeir, float2(-0.5297, -0.8482));
                    float acrossM = dot(relWeir, float2(-0.8482, 0.5297));

                    float abovePool = smoothstep(42.25, 45.5, posWS.y);
                    float upperCalm = smoothstep(-4.0, 26.0, alongM);
                    float aeration = saturate(IN.color.r) * (0.25 + 0.75 * upperCalm);

                    // Standing hydraulic-jump roller & waterfall surge along the chute
                    float roller = sin(alongM * 0.34 - _FreeGuyTime * 16.2 + acrossM * 0.32) * 0.14
                        + cos(alongM * 0.19 - _FreeGuyTime * 11.6 - acrossM * 0.24) * 0.09;
                    float bucketJump = exp(-pow((posWS.y - 46.2) * 0.26, 2.0))
                        * sin(alongM * 0.55 - _FreeGuyTime * 18.5 + acrossM * 0.18) * 0.16;
                    posWS.y += (roller * aeration + bucketJump) * (0.22 + 0.78 * abovePool);
                }

                OUT.positionWS = posWS;
                OUT.positionCS = TransformWorldToHClip(posWS);
                OUT.normalWS = normWS;
                OUT.uv = IN.uv;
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
                // MODE A: Depth/Fresnel-Softened Billowing Waterfall Vapor Plume (_IsMistPuff > 0.5)
                // =========================================================================
                if (_IsMistPuff > 0.5)
                {
                    float3 nMist = length(IN.normalWS) > 0.001 ? normalize(IN.normalWS) : float3(0.0, 1.0, 0.0);
                    float3 camDelta = _WorldSpaceCameraPos.xyz - IN.positionWS;
                    float camDist = length(camDelta);
                    float3 viewDir = camDist > 0.001 ? (camDelta / camDist) : float3(0.0, 1.0, 0.0);

                    float ndvRaw = dot(nMist, viewDir);
                    if (ndvRaw <= 0.025)
                    {
                        discard; // Reject interior backfaces & grazing shell silhouettes cleanly
                    }
                    float ndv = saturate(ndvRaw);

                    // 1. Fresnel view-normal feathering + analytical water-plane & near-camera depth softening
                    float rimFade = pow(max(ndv, 0.0001), 1.52) * smoothstep(0.025, 0.34, ndv);
                    float waterDepthSoft = smoothstep(riverY - 0.20, riverY + 3.60, IN.positionWS.y);
                    float nearCamSoft = smoothstep(2.5, 11.5, camDist);

                    // 2. Multi-octave Kazuo Oga rising vapor cauliflower breakup
                    float2 mistUV1 = IN.positionWS.xz * 0.072 + float2(IN.positionWS.y * 0.055, -_FreeGuyTime * 0.46);
                    float2 mistUV2 = IN.positionWS.xz * 0.155 + float2(-IN.positionWS.y * 0.082 + 4.1, -_FreeGuyTime * 0.74);
                    float vaporCoarse = GhibliFbm4(mistUV1);
                    float vaporFine = GhibliFbm2D(mistUV2);
                    float vaporBillow = saturate(vaporCoarse * 0.64 + vaporFine * 0.36);

                    // 3. Sunlit ivory-aqua crown grading to cool cerulean-mist belly + nocturnal moonlit spray
                    float topLift = saturate(nMist.y * 0.52 + 0.48) * lerp(0.76, 1.04, saturate(IN.vcol.a));
                    half3 dayMistTop = lerp(GhibliResolveSkyHorizon(), GhibliResolveCloudTop(), 0.78h);
                    half3 dayMistBelly = lerp(GhibliResolveSkyHorizon(), GhibliSRGB(0.70, 0.89, 0.93), 0.54h);
                    half3 dayMistCol = lerp(dayMistBelly, dayMistTop, (half)saturate(topLift));

                    float3 sunDir = GhibliResolveSunDir();
                    float clearSunGate = dayF * smoothstep(0.18, 0.48, dayF) * (1.0 - overcast * 0.72);
                    float sunForward = pow(max(saturate(dot(-viewDir, sunDir)), 0.0001), 2.8) * clearSunGate;
                    float sunCrown = saturate(dot(nMist, sunDir) * 0.5 + 0.5) * clearSunGate;
                    dayMistCol += GhibliResolveSunColor() * (half)((sunForward * 0.16 + sunCrown * 0.09));

                    // 4. Subtle sunlit waterfall mist-rainbow prism (_SunRainbowHint)
                    float rainbowHint = (_SunRainbowHint > 0.001 ? _SunRainbowHint : 0.42)
                        * (1.0 + saturate(_FreeGuyWeatherParams.y) * 0.45);
                    if (rainbowHint > 0.005 && clearSunGate > 0.02)
                    {
                        // Antisolar view-cone bow + sunlit plunge-pool spatial mist arc so both wide & close-up views catch the prism
                        float antiSolarCos = dot(viewDir, sunDir); // +0.74 corresponds to ~42 deg rainbow cone
                        float viewBowBand = 1.0 - smoothstep(0.0, 0.22, abs(antiSolarCos - 0.68));
                        float2 relPlume = IN.positionWS.xz - float2(-176.0, 42.0);
                        float arcRadius = length(float3(relPlume.x * 0.85, (IN.positionWS.y - 43.0) * 1.15, relPlume.y * 0.85));
                        float spatialArcT = saturate((arcRadius - 9.5) / 13.5);
                        float spatialBand = smoothstep(0.04, 0.26, spatialArcT) * (1.0 - smoothstep(0.74, 0.98, spatialArcT));

                        float bowMask = saturate(max(viewBowBand * 0.85, spatialBand * 0.78))
                            * smoothstep(riverY + 2.2, riverY + 9.5, IN.positionWS.y)
                            * (0.65 + 0.35 * vaporFine);
                        float spectralCoord = saturate(lerp(spatialArcT, saturate((antiSolarCos - 0.52) / 0.32), viewBowBand * 0.55));
                        half3 prismCol = EvaluateGhibliMistRainbow(spectralCoord);
                        dayMistCol = lerp(dayMistCol, prismCol, (half)clamp(bowMask * rainbowHint * clearSunGate * 0.28, 0.0, 0.26));
                    }

                    dayMistCol = SoftGouacheHighlightRollOff(dayMistCol * (half)lerp(0.80, 1.0, overcast * 0.35));

                    half3 nightMistCol = GhibliSRGB(0.46, 0.77, 0.84) * (half)lerp(0.46, 0.74, saturate(topLift));
                    half3 mistCol = lerp(nightMistCol, dayMistCol, (half)smoothstep(0.06, 0.56, dayF));
                    mistCol = ApplyGhibliAerialPerspective(mistCol, IN.positionWS);

                    float baseOpacity = _MistOpacity > 0.01 ? _MistOpacity : 0.30;
                    float mistAlpha = rimFade * (0.46 + 0.54 * vaporBillow) * waterDepthSoft * nearCamSoft * baseOpacity;
                    clip((half)mistAlpha - 0.005h);
                    return half4(mistCol, (half)clamp(mistAlpha, 0.0, 0.38));
                }

                // =========================================================================
                // MODE B: Upper-Bay Emerald Weir Acceleration -> Roaring 4-Bay Waterfall & Rollers
                // =========================================================================
                float2 relWeir = IN.positionWS.xz - float2(-103.02, 154.59);
                float alongChuteM = dot(relWeir, float2(-0.5297, -0.8482));
                float acrossChuteM = dot(relWeir, float2(-0.8482, 0.5297));

                bool inSpillwayCorridor = (alongChuteM > -35.0 && alongChuteM < 470.0 && abs(acrossChuteM) < 95.0 && IN.positionWS.y < 96.0);
                if (!inSpillwayCorridor)
                {
                    half3 rainCol = lerp(GhibliResolveSkyHorizon(), GhibliSRGB(0.88, 0.95, 0.98), 0.55h);
                    rainCol *= (half)lerp(0.35, 0.95, dayF);
                    half rainAlpha = (half)saturate(IN.vcol.a * 0.42);
                    return half4(rainCol, rainAlpha);
                }

                // Normalized longitudinal flow progression:
                //   flowV < 0.00        : upstream 92m reservoir approach sheet
                //   flowV in 0.00..0.44 : 4 WES ogee spillway bays, Tainter gates & 8 deep-sluice portals (emerald acceleration!)
                //   flowV in 0.44..1.85 : steep inclined chute waterfall cascade
                //   flowV in 1.85..2.35 : concave bucket hydraulic-jump rollers & ski-jump flip-bucket launch
                //   flowV > 2.35        : ballistic splashdown & plunge-pool boiling wake
                float geomFlowV = alongChuteM / 63.4;
                float flowV = (abs(IN.uv.y) > 0.0001 || alongChuteM < 6.0) ? IN.uv.y : geomFlowV;

                float headDropM = max(0.0, 89.5 - IN.positionWS.y);
                float streamCoord = alongChuteM * 0.082 + headDropM * 0.052;
                float uCross = saturate(IN.uv.x);

                // 1. Multi-layer anisotropic waterfall velocity streaks, hydraulic-jump rollers & sunlit spray droplets
                float speed = max(0.8, _ScrollSpeed) * 1.50;
                float2 flowUV1 = float2(acrossChuteM * 0.17, streamCoord - _FreeGuyTime * speed);
                float2 flowUV2 = float2(acrossChuteM * 0.36 + 3.7, streamCoord * 1.65 - _FreeGuyTime * (speed * 1.42));
                float2 flowUV3 = float2(acrossChuteM * 0.78 - 7.1, streamCoord * 2.55 - _FreeGuyTime * (speed * 1.88));

                float streakMacro = GhibliFbm4(flowUV1);
                float streakMid   = GhibliFbm2D(flowUV2);
                float sprayFine   = GhibliNoise2D(flowUV3);

                // High-aspect longitudinal waterfall filaments (preserve translucent emerald lanes between white streaks!)
                float filamentNoise = GhibliNoise2D(float2(acrossChuteM * 0.92, streamCoord * 0.55 - _FreeGuyTime * (speed * 1.25)));
                float waterfallFilaments = smoothstep(0.44, 0.78, filamentNoise * 0.58 + streakMid * 0.42);

                // 2. 4-Bay Ogee Weir Channel Structure: 3 Main Pier Wakes + 4 Splitter-Pier Sluice Jets
                float onInclinedChute = smoothstep(43.2, 52.0, IN.positionWS.y);
                float pastRadialGates = smoothstep(0.05, 0.34, flowV);

                float dP0 = (uCross - 0.25) / 0.036;
                float dP1 = (uCross - 0.50) / 0.036;
                float dP2 = (uCross - 0.75) / 0.036;
                float pierWake = saturate(exp(-dP0 * dP0) + exp(-dP1 * dP1) + exp(-dP2 * dP2))
                    * onInclinedChute * pastRadialGates;

                // 4 intermediate splitter-pier wakes at bay midpoints (uCross = 0.125, 0.375, 0.625, 0.875)
                float bayLocal = frac(uCross * 4.0) - 0.5;
                float splitterWake = exp(-pow(bayLocal / 0.085, 2.0)) * smoothstep(0.14, 0.42, flowV)
                    * (1.0 - smoothstep(0.95, 1.65, flowV)) * onInclinedChute;

                float sideWallSpray = smoothstep(0.38, 0.49, abs(uCross - 0.5)) * onInclinedChute * pastRadialGates;

                // Smooth air entrainment curve: stays low (translucent emerald!) in upper bays, ramps down the glacis
                float upperBayEmeraldMask = 1.0 - smoothstep(0.06, 0.54, flowV);
                float glacisAeration = smoothstep(0.18, 1.35, flowV);
                float aeration = saturate(lerp(IN.vcol.r * 0.22, max(IN.vcol.r, glacisAeration * 0.88), 1.0 - upperBayEmeraldMask));

                // 3. Transverse Hydraulic-Jump Foam Rollers (concave bucket & splashdown) + Plunge-Pool Cauldron
                float bucketZone = smoothstep(1.55, 1.98, flowV) * (1.0 - smoothstep(2.45, 3.05, flowV));
                float rollerWave = 0.5 + 0.5 * sin(streamCoord * 5.6 - _FreeGuyTime * (speed * 1.95) + streakMacro * 3.8);
                float hydraulicJumpRoller = bucketZone * smoothstep(0.32, 0.86, rollerWave);

                float skiJumpCrest = (1.0 - onInclinedChute) * smoothstep(42.1, 46.8, IN.positionWS.y);

                float ribbonComposite = streakMacro * 0.46 + streakMid * 0.34 + sprayFine * 0.20;
                float cascadeStreaks = smoothstep(0.38, 0.74, ribbonComposite) * (0.45 + 0.55 * waterfallFilaments);

                // Delicate accelerating velocity streamlines over the emerald ogee weir crest
                float weirStreamlines = smoothstep(0.66, 0.88, filamentNoise * 0.65 + sprayFine * 0.35)
                    * smoothstep(-0.18, 0.14, flowV) * upperBayEmeraldMask * 0.26;

                float foamMask = saturate(
                    weirStreamlines
                    + (1.0 - upperBayEmeraldMask * 0.88) * (
                        aeration * 0.34
                        + cascadeStreaks * (0.38 + 0.54 * glacisAeration)
                        + waterfallFilaments * glacisAeration * 0.24)
                    + pierWake * 0.58
                    + splitterWake * 0.32
                    + sideWallSpray * 0.42
                    + hydraulicJumpRoller * 0.46
                    + skiJumpCrest * 0.36);

                // Plunge-pool impact cauldron boil & concentric shockwave rings around actual splashdown (-184, +18) & (-198, -8)
                float dPlungeNear = length(IN.positionWS.xz - float2(-184.0, 18.0));
                float dPlungeFar  = length(IN.positionWS.xz - float2(-198.0, -8.0));
                float dPlunge = min(dPlungeNear, dPlungeFar * 0.92);
                if (IN.positionWS.y < 43.8 && dPlunge < 62.0)
                {
                    float shockRing = sin(dPlunge * 0.46 - _FreeGuyTime * 5.8 + streakMacro * 4.0) * 0.5 + 0.5;
                    float cauldronBoil = (1.0 - smoothstep(8.0, 48.0, dPlunge)) * (0.52 + 0.48 * shockRing);
                    foamMask = saturate(foamMask + cauldronBoil * 0.48);
                }

                // Sparkling sunlit spray droplets dancing along aerated cascade & flip-bucket lip
                float2 dropletCellUV = float2(acrossChuteM * 1.85, streamCoord * 4.2 - _FreeGuyTime * (speed * 2.25));
                float dropletNoise = GhibliNoise2D(dropletCellUV);
                float sprayDroplets = smoothstep(0.76, 0.93, dropletNoise)
                    * smoothstep(0.22, 0.72, flowV) * (0.45 + 0.55 * skiJumpCrest + 0.35 * hydraulicJumpRoller);

                // 4. Linear-space Kazuo Oga Palette Progression:
                //    Deep Reservoir Emerald (#1b7874) -> Weir Accelerating Emerald (#38a89d) -> Aerated Turquoise -> Creamy Whitewater
                half3 deepEmeraldLin = (_DeepEmerald.a > 0.01) ? (half3)_DeepEmerald.rgb : GhibliSRGB(0.106, 0.471, 0.455);
                half3 accelEmeraldLin = (_AccelEmerald.a > 0.01) ? (half3)_AccelEmerald.rgb : GhibliSRGB(0.220, 0.659, 0.616);

                float accelPhase = smoothstep(-0.26, 0.24, flowV);
                float turquoisePhase = smoothstep(0.18, 0.68, flowV);
                half3 upperEmerald = lerp(deepEmeraldLin, accelEmeraldLin, (half)accelPhase);
                half3 aeratedTurquoise = lerp(accelEmeraldLin, (half3)_TurquoiseBase.rgb, (half)(0.42 + 0.58 * streakMid));
                half3 jadeCore = lerp(upperEmerald, aeratedTurquoise, (half)turquoisePhase);

                float nightGlow = 1.0 - smoothstep(0.08, 0.52, dayF);
                float diurnalScale = lerp(0.55, 1.0, smoothstep(0.0, 0.85, dayF)) * lerp(1.0, 0.74, overcast);

                half3 dayBase = jadeCore * (half)diurnalScale;
                half3 nightBase = GhibliSRGB(0.14, 0.58, 0.62) * 0.74h;
                half3 waterCoreCol = lerp(dayBase, nightBase, (half)(nightGlow * 0.82));

                half3 dayFoam = (half3)_WhitewaterFoam.rgb * (half)lerp(0.74, 1.04, dayF * (1.0 - overcast * 0.45));
                half3 nightFoam = GhibliSRGB(0.62, 0.88, 0.92) * 0.85h;
                half3 foamCol = lerp(nightFoam, dayFoam, (half)smoothstep(0.06, 0.68, dayF));

                half3 col = lerp(waterCoreCol, foamCol, (half)smoothstep(0.10, 0.86, foamMask));

                // Sunlit sky-fresnel gleam on translucent upper-bay emerald sheet + sparkling spray droplets
                float3 nWS = length(IN.normalWS) > 0.01 ? normalize(IN.normalWS) : float3(0.0, 1.0, 0.0);
                float3 viewDirWS = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float weirFresnel = pow(1.0 - saturate(dot(nWS, viewDirWS)), 3.0) * upperBayEmeraldMask;
                col += GhibliResolveSkyHorizon() * (half)(weirFresnel * 0.22 * dayF);

                float sunFacing = saturate(dot(nWS, GhibliResolveSunDir()));
                float sunSpecBoost = (0.35 + 0.65 * skiJumpCrest) * 0.13 + sprayDroplets * 0.22;
                col += GhibliResolveSunColor() * (half)(sunFacing * sunSpecBoost * dayF * (1.0 - overcast * 0.7));
                col = SoftGouacheHighlightRollOff(col);

                col = ApplyGhibliAerialPerspective(col, IN.positionWS);

                // 5. Translucent Upper-Bay Emerald Window -> Aerated Waterfall -> Organic Fingered Tailrace Wake Dissolution
                float lateralFade = 1.0 - smoothstep(0.42, 0.50, abs(uCross - 0.5));
                float upperBayTranslucency = lerp(0.56, 0.84, smoothstep(-0.25, 0.34, flowV));
                float chuteBodyOpacity = lerp(upperBayTranslucency, 0.94, smoothstep(0.24, 0.72, flowV));

                float wakeBreakup = (IN.positionWS.y < 42.5)
                    ? smoothstep(0.18, 0.68, IN.vcol.a * 0.72 + ribbonComposite * 0.52)
                    : (IN.vcol.a * chuteBodyOpacity);
                half alpha = (half)clamp(wakeBreakup * (0.78 + foamMask * 0.22 + sprayDroplets * 0.08) * lateralFade, 0.0, 0.97);
                clip(alpha - 0.01h);

                return half4(col, alpha);
            }
            ENDHLSL
        }
    }
}
