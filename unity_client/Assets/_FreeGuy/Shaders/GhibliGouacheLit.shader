Shader "FreeGuy/GhibliGouacheLit"
{
    Properties
    {
        _BaseMap ("Palette Atlas", 2D) = "white" {}
        [MainColor] _BaseColor ("Tint Color", Color) = (1, 1, 1, 1)
        _Roughness ("Matte Roughness (>= 0.74)", Range(0.74, 1.0)) = 0.84
        _Metallic ("Metallic (<= 0.08)", Range(0.0, 0.08)) = 0.02
        _BrushScale ("Brush Grain Scale", Range(0.05, 3.0)) = 0.48
        _BrushStrength ("Brush Grain Strength", Range(0.0, 0.25)) = 0.07
        _UseVertexColorAlbedo ("1 = Vertex Color RGB is Albedo, 0 = Vertex Color R is AO", Float) = 1.0
        _EmissiveWindowWarmth ("Nocturnal Window Glow", Range(0.0, 5.0)) = 2.2
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }

        HLSLINCLUDE
        #include "Includes/GhibliLighting.hlsl"

        TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);

        #if defined(UNITY_INSTANCING_ENABLED) || defined(UNITY_PROCEDURAL_INSTANCING_ENABLED) || defined(UNITY_STEREO_INSTANCING_ENABLED)
            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(float4, _BaseColor)
            UNITY_INSTANCING_BUFFER_END(Props)
            #define GHIBLI_GET_BASE_COLOR() UNITY_ACCESS_INSTANCED_PROP(Props, _BaseColor)
        #endif

        CBUFFER_START(UnityPerMaterial)
        #if !defined(UNITY_INSTANCING_ENABLED) && !defined(UNITY_PROCEDURAL_INSTANCING_ENABLED) && !defined(UNITY_STEREO_INSTANCING_ENABLED)
            float4 _BaseColor;
        #endif
            float4 _BaseMap_ST;
            float _Roughness;
            float _Metallic;
            float _BrushScale;
            float _BrushStrength;
            float _UseVertexColorAlbedo;
            float _EmissiveWindowWarmth;
        CBUFFER_END

        #if !defined(UNITY_INSTANCING_ENABLED) && !defined(UNITY_PROCEDURAL_INSTANCING_ENABLED) && !defined(UNITY_STEREO_INSTANCING_ENABLED)
            #define GHIBLI_GET_BASE_COLOR() _BaseColor
        #endif
        ENDHLSL

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float4 color      : COLOR;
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

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);

                VertexPositionInputs posInputs = GetVertexPositionInputs(IN.positionOS.xyz);
                OUT.positionCS = posInputs.positionCS;
                OUT.positionWS = posInputs.positionWS;
                OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
                OUT.uv = TRANSFORM_TEX(IN.uv, _BaseMap);
                OUT.vcol = IN.color;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                float4 instTint = GHIBLI_GET_BASE_COLOR();
                half3 texCol = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, IN.uv).rgb;
                float3 nWS = normalize(IN.normalWS);
                float dayF = GhibliSafeDayFactor();

                // 1. High-altitude 3D sculpted cumulus cloud ring (y > 265m):
                //    Kazuo Oga 2-tone ivory cauliflower dome + periwinkle shadow belly + solar rim lining!
                if (IN.positionWS.y > 265.0)
                {
                    half3 cloudTop = GhibliResolveCloudTop();
                    half3 cloudBelly = GhibliResolveCloudUnderside();
                    half3 sunCol = GhibliResolveSunColor();
                    float3 sunDir = GhibliResolveSunDir();

                    // Vertex color luma distinguishes sunlit upper puffs (#fffdf6) from base belly (#b8cae8)
                    float vLuma = dot(IN.vcol.rgb, float3(0.299, 0.587, 0.114));
                    float puffAO = (_UseVertexColorAlbedo > 0.5) ? 1.0 : saturate(IN.vcol.a);
                    float domeWeight = saturate(smoothstep(0.76, 0.96, vLuma) * 0.55 + saturate(nWS.y * 0.5 + 0.5) * 0.45) * puffAO;
                    float sunFacing = smoothstep(-0.25, 0.55, dot(nWS, sunDir));
                    float billowStep = smoothstep(0.28, 0.76, domeWeight * 0.68 + sunFacing * 0.32);

                    half3 cloudCol = lerp(cloudBelly, cloudTop, (half)billowStep);

                    // Golden solar rim lining on towering cumulus crowns
                    float3 viewDir = normalize(IN.positionWS - _WorldSpaceCameraPos.xyz);
                    float sunRim = pow(max(saturate(dot(viewDir, sunDir)), 0.0001), 3.6) * (0.25 + 0.75 * dayF);
                    cloudCol += sunCol * (half)(sunRim * (0.08 + 0.18 * billowStep));

                    float lightning = saturate(_FreeGuyAtmosphereExtra.y);
                    cloudCol += GhibliSRGB(0.75, 0.84, 1.0) * (half)(lightning * billowStep * 0.48);

                    // Gentle distant horizon blend while keeping cumulonimbus crowns crisp ivory
                    float horizDist = length(IN.positionWS.xz - _WorldSpaceCameraPos.xz);
                    float horizBlend = smoothstep(1750.0, 3100.0, horizDist) * 0.24 * (1.0 - billowStep * 0.5);
                    cloudCol = SoftGouacheHighlightRollOff(lerp(cloudCol, GhibliResolveSkyHorizon(), (half)horizBlend));
                    return half4(cloudCol, 1.0h);
                }

                // 2. Linear-accurate sRGB vertex-color albedos + nocturnal window/lantern glow decoding
                half3 baseAlbedo;
                float nightGlowMask = 0.0;
                if (_UseVertexColorAlbedo > 0.5)
                {
                    // GhibliMeshBuilder.Hex() stores sRGB Color32 bytes in vertex COLOR -> convert sRGB to Linear!
                    // Note: AddOrganicFoliagePuff (mist puffs) stores AO [0.55..1.0] in alpha, whereas
                    // nocturnal windows/lanterns use nightGlow >= 140 (alpha < 0.48).
                    half3 vcolLinear = GhibliSRGB3(IN.vcol.rgb);
                    if (IN.vcol.a >= 0.50)
                    {
                        half puffAO = (half)lerp(0.76, 1.0, saturate((IN.vcol.a - 0.50) * 2.0));
                        baseAlbedo = vcolLinear * puffAO * texCol * (half3)instTint.rgb;
                        nightGlowMask = 0.0;
                    }
                    else
                    {
                        baseAlbedo = vcolLinear * texCol * (half3)instTint.rgb;
                        nightGlowMask = saturate(1.0 - IN.vcol.a); // alpha < 0.5 encodes nocturnal window/lantern glow!
                    }
                }
                else
                {
                    half ao = max(0.45h, (half)IN.vcol.r);
                    baseAlbedo = texCol * (half3)instTint.rgb * ao;
                    nightGlowMask = saturate(IN.vcol.g);
                }

                // During bright midday, glass casement/turbine windows (0.45 < nightGlowMask < 0.92) read as
                // cool-slate architectural window panes reflecting sky, before igniting warm amber at dusk/night!
                float nocturnalGlow = (_FreeGuyAtmosphereExtra.w > 0.5)
                    ? saturate(_FreeGuyAtmosphereExtra.x)
                    : saturate(1.12 - dayF * 1.35);

                if (nightGlowMask > 0.45 && nightGlowMask < 0.92)
                {
                    half3 dayGlassSlate = lerp(GhibliSRGB(0.24, 0.34, 0.44), GhibliResolveSkyHorizon() * 0.55h, 0.35h);
                    baseAlbedo = lerp(dayGlassSlate, baseAlbedo, (half)saturate(nocturnalGlow * 1.35 + 0.12));
                }

                // Close-up (< 25m) hand-painted gouache wood-grain & masonry brush fiber (zero aliasing at distance)
                ApplyGhibliCloseUpArchMicroDetail(baseAlbedo, nWS, IN.positionWS, nightGlowMask, instTint);

                // 3. Soft 4-cascade realtime shadows + Kazuo Oga matte gouache lighting
                float4 shadowCoord = TransformWorldToShadowCoord(IN.positionWS);
                half shadowAtten = MainLightRealtimeShadow(shadowCoord);

                half3 lit = EvaluateGhibliGouacheLighting(
                    baseAlbedo,
                    nWS,
                    IN.positionWS,
                    shadowAtten,
                    (half)_BrushScale,
                    (half)_BrushStrength);

                // 4. Warm Miyazaki amber hearthlight / powerhouse turbine hall / bridge streetlamp glow (HDR -> Bloom!)
                if (nightGlowMask > 0.01)
                {
                    float flicker = 0.96 + 0.04 * sin(_FreeGuyTime * 3.1 + IN.positionWS.x * 0.7 + IN.positionWS.z * 0.5);
                    half3 windowAmber = GhibliSRGB(1.000, 0.745, 0.325); // rich warm amber-gold
                    half3 bulbCore    = GhibliSRGB(1.000, 0.865, 0.560); // warm ivory-gold filament
                    half3 glowPigment = lerp(windowAmber, bulbCore, (half)smoothstep(0.84, 0.96, nightGlowMask));

                    float dayPilot = (nightGlowMask >= 0.92) ? 0.22 : 0.04;
                    float glowIntensity = nightGlowMask * (dayPilot + nocturnalGlow * _EmissiveWindowWarmth * 0.78) * flicker;
                    lit += glowPigment * (half)glowIntensity;
                }

                lit = ApplyGhibliAerialPerspective(lit, IN.positionWS);
                return half4(lit, 1.0h);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On
            ZTest LEqual
            ColorMask 0

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex ShadowVert
            #pragma fragment ShadowFrag
            #pragma multi_compile_instancing
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW

            float3 _LightDirection;
            float3 _LightPosition;

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings ShadowVert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);
            #if _CASTING_PUNCTUAL_LIGHT_SHADOW
                float3 lightDirWS = normalize(_LightPosition - posWS);
            #else
                float3 lightDirWS = _LightDirection;
            #endif
                float4 posCS = TransformWorldToHClip(ApplyShadowBias(posWS, normWS, lightDirWS));
                OUT.positionCS = ApplyShadowClamping(posCS);
                return OUT;
            }

            half4 ShadowFrag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                return 0;
            }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask R

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex DepthVert
            #pragma fragment DepthFrag
            #pragma multi_compile_instancing

            struct Attributes
            {
                float4 positionOS : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings DepthVert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);
                OUT.positionCS = TransformObjectToHClip(IN.positionOS.xyz);
                return OUT;
            }

            half DepthFrag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                return IN.positionCS.z;
            }
            ENDHLSL
        }
    }
}
