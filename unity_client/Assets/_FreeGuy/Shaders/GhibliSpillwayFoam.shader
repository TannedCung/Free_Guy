Shader "FreeGuy/GhibliSpillwayFoam"
{
    Properties
    {
        _TurquoiseBase ("Aerated Turquoise", Color) = (0.322, 0.835, 0.796, 0.94)
        _WhitewaterFoam ("Whitewater Foam", Color) = (0.961, 0.984, 0.980, 1.0)
        _ScrollSpeed ("Flow Scroll Speed", Range(0.5, 8.0)) = 3.5
        _IsMistPuff ("Mist Puff Mode", Float) = 0.0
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

            #include "Includes/GhibliLighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _TurquoiseBase;
                float4 _WhitewaterFoam;
                float _ScrollSpeed;
                float _IsMistPuff;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float4 color      : COLOR; // r = aeration [0..1], a = opacity / puff AO
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float2 uv         : TEXCOORD2;
                float4 vcol       : COLOR;
            };

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);

                // Skip chute vertex wave surge when rendering billowing plunge-pool mist puffs (_IsMistPuff > 0.5)
                if (_IsMistPuff < 0.5)
                {
                    float2 relWeir = posWS.xz - float2(-103.02, 154.59);
                    float alongM = dot(relWeir, float2(-0.5297, -0.8482));
                    float acrossM = dot(relWeir, float2(-0.8482, 0.5297));

                    float abovePool = smoothstep(42.25, 45.5, posWS.y);
                    float aeration = saturate(IN.color.r);
                    float surge = (sin(alongM * 0.28 - _FreeGuyTime * 15.5 + acrossM * 0.35) * 0.13
                        + cos(alongM * 0.17 - _FreeGuyTime * 11.2 - acrossM * 0.22) * 0.09)
                        * aeration * (0.22 + 0.78 * abovePool);
                    posWS.y += surge;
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
                float dayF = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);

                // Dedicated Translucent Plunge-Pool Waterfall Spray Mist Mode (_IsMistPuff > 0.5)
                if (_IsMistPuff > 0.5)
                {
                    float3 nMist = length(IN.normalWS) > 0.001 ? normalize(IN.normalWS) : float3(0.0, 1.0, 0.0);
                    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float ndvRaw = dot(nMist, viewDir);
                    if (ndvRaw <= 0.02)
                    {
                        discard; // Reject interior backfaces & grazing shell edges cleanly
                    }
                    float ndv = saturate(ndvRaw);

                    // Smooth view-normal silhouette feather (zero hard sphere edges!) + drifting FBM vapor breakup
                    float rimFade = pow(max(ndv, 0.0001), 1.65);
                    float2 mistUV = IN.positionWS.xz * 0.085 + float2(IN.positionWS.y * 0.06, -_FreeGuyTime * 0.42);
                    float vaporFbm = GhibliFbm2D(mistUV);
                    float heightSoft = smoothstep(41.8, 44.2, IN.positionWS.y);

                    // Sunlit ivory-aqua top grading gently to soft sky-mist belly, with cool cyan-silver moonlit spray at night
                    half3 dayMistTop = lerp(GhibliResolveSkyHorizon(), GhibliResolveCloudTop(), 0.72h);
                    half3 dayMistBelly = lerp(GhibliResolveSkyHorizon(), GhibliSRGB(0.76, 0.91, 0.94), 0.50h);
                    float topLift = saturate(nMist.y * 0.5 + 0.5);
                    half3 dayMistCol = lerp(dayMistBelly, dayMistTop, (half)topLift);

                    float3 sunDir = GhibliResolveSunDir();
                    float sunForward = pow(max(saturate(dot(-viewDir, sunDir)), 0.0001), 3.0) * dayF * (1.0 - overcast * 0.6);
                    dayMistCol += GhibliResolveSunColor() * (half)(sunForward * 0.14);
                    dayMistCol = SoftGouacheHighlightRollOff(dayMistCol * (half)lerp(0.76, 1.0, overcast * 0.4));

                    half3 nightMistCol = GhibliSRGB(0.46, 0.76, 0.82) * (half)lerp(0.48, 0.72, topLift);
                    half3 mistCol = lerp(nightMistCol, dayMistCol, (half)smoothstep(0.06, 0.58, dayF));
                    mistCol = ApplyGhibliAerialPerspective(mistCol, IN.positionWS);

                    float mistAlpha = rimFade * (0.58 + 0.42 * vaporFbm) * heightSoft * 0.22;
                    clip((half)mistAlpha - 0.006h);
                    return half4(mistCol, (half)clamp(mistAlpha, 0.0, 0.28));
                }

                // Detect runtime tropical rain particle streaks (high altitude or tiny billboards far from spillway)
                // vs the monumental NW 4-bay ski-jump spillway & plunge-pool whitewater torrent:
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

                // Continuous world-space arc-length & normalized cross-chute coordinate (seamless across all quads!)
                float headDropM = max(0.0, 89.5 - IN.positionWS.y);
                float streamCoord = alongChuteM * 0.078 + headDropM * 0.048;
                float uCross = saturate(IN.uv.x);

                // 1. Multi-layer high-velocity rushing Studio Ghibli whitewater ribbons & spray droplets
                float speed = max(0.8, _ScrollSpeed) * 1.45;
                float2 flowUV1 = float2(acrossChuteM * 0.16, streamCoord - _FreeGuyTime * speed);
                float2 flowUV2 = float2(acrossChuteM * 0.31 + 3.7, streamCoord * 1.55 - _FreeGuyTime * (speed * 1.37));
                float2 flowUV3 = float2(acrossChuteM * 0.62 - 7.1, streamCoord * 2.40 - _FreeGuyTime * (speed * 1.78));

                float streakMacro = GhibliFbm4(flowUV1);
                float streakMid   = GhibliFbm2D(flowUV2);
                float sprayFine   = GhibliNoise2D(flowUV3);

                // 2. 4-Bay Radial Gate Jet Channels & 3 Concrete Splitter-Pier Aerated Rooster-Tail Wakes!
                float onInclinedChute = smoothstep(43.5, 52.0, IN.positionWS.y);
                float dP0 = (uCross - 0.25) / 0.042;
                float dP1 = (uCross - 0.50) / 0.042;
                float dP2 = (uCross - 0.75) / 0.042;
                float pierWake = exp(-dP0 * dP0) + exp(-dP1 * dP1) + exp(-dP2 * dP2);
                pierWake = saturate(pierWake) * onInclinedChute;

                float sideWallSpray = smoothstep(0.36, 0.49, abs(uCross - 0.5)) * onInclinedChute;

                float aeration = saturate(max(IN.vcol.r, smoothstep(89.0, 52.0, IN.positionWS.y) * 0.85));
                float skiJumpCrest = (1.0 - onInclinedChute) * smoothstep(42.1, 46.5, IN.positionWS.y);
                float bayCoreWindow = (1.0 - pierWake) * onInclinedChute * (1.0 - aeration * 0.55) * 0.34;

                float ribbonComposite = streakMacro * 0.50 + streakMid * 0.34 + sprayFine * 0.16;
                float streakMask = smoothstep(0.34, 0.70, ribbonComposite);

                float foamMask = saturate(
                    aeration * 0.42
                    - bayCoreWindow
                    + streakMask * (0.56 + 0.42 * aeration)
                    + pierWake * 0.58
                    + sideWallSpray * 0.44
                    + skiJumpCrest * 0.34);

                // Plunge-pool impact cauldron boil & concentric shockwave rings around (-219.6, -63.2)
                float dPlunge = length(IN.positionWS.xz - float2(-219.6, -63.2));
                if (IN.positionWS.y < 43.2 && dPlunge < 75.0)
                {
                    float shockRing = sin(dPlunge * 0.42 - _FreeGuyTime * 5.2 + streakMacro * 4.2) * 0.5 + 0.5;
                    float cauldronBoil = (1.0 - smoothstep(10.0, 58.0, dPlunge)) * (0.55 + 0.45 * shockRing);
                    foamMask = saturate(foamMask + cauldronBoil * 0.45);
                }

                // 3. Linear-space Kazuo Oga Aerated Jade-Turquoise -> Creamy Whitewater Shading + Night Bioluminescence
                float nightGlow = 1.0 - smoothstep(0.08, 0.52, dayF);
                float diurnalScale = lerp(0.55, 1.0, smoothstep(0.0, 0.85, dayF)) * lerp(1.0, 0.72, overcast);

                half3 jadeCore = lerp(GhibliSRGB(0.098, 0.510, 0.545), (half3)_TurquoiseBase.rgb, (half)(0.45 + 0.55 * streakMid));
                half3 dayBase = jadeCore * (half)diurnalScale;
                half3 nightBase = GhibliSRGB(0.18, 0.68, 0.70) * 0.75h;
                half3 waterCoreCol = lerp(dayBase, nightBase, (half)(nightGlow * 0.82));

                half3 dayFoam = (half3)_WhitewaterFoam.rgb * (half)lerp(0.72, 1.04, dayF * (1.0 - overcast * 0.45));
                half3 nightFoam = GhibliSRGB(0.62, 0.88, 0.92) * 0.85h;
                half3 foamCol = lerp(nightFoam, dayFoam, (half)smoothstep(0.06, 0.68, dayF));

                half3 col = lerp(waterCoreCol, foamCol, (half)smoothstep(0.12, 0.88, foamMask));

                float3 nWS = length(IN.normalWS) > 0.01 ? normalize(IN.normalWS) : float3(0.0, 1.0, 0.0);
                float sunFacing = saturate(dot(nWS, GhibliResolveSunDir()));
                col += GhibliResolveSunColor() * (half)(sunFacing * 0.14 * dayF * (1.0 - overcast * 0.7) * (0.4 + 0.6 * skiJumpCrest));

                col = ApplyGhibliAerialPerspective(col, IN.positionWS);

                // 4. Organic fingered edge & downstream tailrace wake dissolution (ZERO boxy ribbon edges!)
                float lateralFade = 1.0 - smoothstep(0.41, 0.50, abs(uCross - 0.5));
                float wakeBreakup = (IN.positionWS.y < 42.5)
                    ? smoothstep(0.18, 0.68, IN.vcol.a * 0.72 + ribbonComposite * 0.52)
                    : IN.vcol.a;
                half alpha = (half)clamp(wakeBreakup * (0.76 + foamMask * 0.24) * lateralFade, 0.0, 0.97);
                clip(alpha - 0.01h);

                return half4(col, alpha);
            }
            ENDHLSL
        }
    }
}
