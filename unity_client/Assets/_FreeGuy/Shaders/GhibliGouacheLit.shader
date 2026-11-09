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

        float EvaluateCoursedQuarryBlockPlane(
            float2 planeUV,
            out float outBlockHash,
            out float outJointMask,
            out float2 outBevelGrad)
        {
            float warp = GhibliFbm2D(planeUV * 0.55 + float2(4.3, -7.1));
            float courseCoord = planeUV.y * 1.58 + (warp - 0.5) * 0.30;
            float courseIdx = floor(courseCoord);
            float fy = frac(courseCoord);

            float rowShift = GhibliHash21(float2(courseIdx, 11.7)) * 4.3;
            float widthScale = 0.82 + 0.42 * GhibliHash21(float2(courseIdx, 29.3));
            float cellX = planeUV.x * widthScale + rowShift + (warp - 0.5) * 0.44;
            float blockIdx = floor(cellX);
            float fx = frac(cellX);

            outBlockHash = GhibliHash21(float2(blockIdx + courseIdx * 17.0, courseIdx * 3.1 + 5.7));
            float edgeX = min(fx, 1.0 - fx);
            float edgeY = min(fy, 1.0 - fy);
            outJointMask = smoothstep(0.022, 0.125, edgeX) * smoothstep(0.030, 0.155, edgeY);
            outBevelGrad = float2(0.5 - fx, 0.5 - fy) * (1.0 - smoothstep(0.06, 0.36, min(edgeX, edgeY)));

            float chisel = GhibliBrushGrain(planeUV * 2.1 + float2(outBlockHash * 5.3, -courseIdx * 1.7));
            return outJointMask * (0.76 + 0.24 * chisel);
        }

        float EvaluateHerringboneBambooPlane(
            float2 wallUV,
            out float outStripHash,
            out float2 outWeaveGrad)
        {
            // 2/2 diagonal split-bamboo herringbone weave (phên nứa, ~6.5cm laths)
            float s1 = (wallUV.x + wallUV.y) * 7.6;
            float s2 = (wallUV.x - wallUV.y) * 7.6;
            float idx1 = floor(s1);
            float idx2 = floor(s2);
            float f1 = frac(s1);
            float f2 = frac(s2);

            float over1 = step(0.5, frac((idx1 + floor(idx2 * 0.5)) * 0.5));
            float arch1 = sin(f1 * 3.14159265);
            float arch2 = sin(f2 * 3.14159265);
            float topArch = lerp(arch2, arch1, over1);
            float crossTuck = lerp(arch1, arch2, over1);

            outStripHash = lerp(
                GhibliHash21(float2(idx2, 19.3)),
                GhibliHash21(float2(idx1, 7.1)),
                over1);

            float2 fiberUV = lerp(float2(s2 * 0.28, s1 * 3.8), float2(s1 * 0.28, s2 * 3.8), over1);
            float culmFiber = GhibliNoise2D(fiberUV + float2(3.1, 8.7));

            float slope1 = cos(f1 * 3.14159265);
            float slope2 = cos(f2 * 3.14159265);
            outWeaveGrad = lerp(float2(slope2, -slope2), float2(slope1, slope1), over1) * 0.7071;

            return topArch * (0.80 + 0.20 * crossTuck) * (0.88 + 0.16 * culmFiber);
        }

        // Enriches close-up (< 35m) architectural quarry riprap / dry-stone embankments with coursed stone blocks
        // and vertical golden bamboo walls (#c8ac74 / #ccb06a) with warm 45-degree herringbone weave.
        void ApplyGhibliRiprapAndBambooWeaveDetail(
            inout half3 baseAlbedoLinear,
            inout float3 normalWS,
            float3 positionWS,
            float nightGlowMask,
            float4 instTint)
        {
            if (GhibliEffectiveQuality() < 0.5)
            {
                return;
            }

            float camDist = length(_WorldSpaceCameraPos.xyz - positionWS);
            float range35Fade = 1.0 - smoothstep(18.0, 35.0, camDist);
            float glowGuard = 1.0 - smoothstep(0.18, 0.45, nightGlowMask);
            float tintDelta = abs(instTint.r - 1.0) + abs(instTint.g - 1.0) + abs(instTint.b - 1.0);
            float instGuard = 1.0 - smoothstep(0.06, 0.25, tintDelta);
            float env = range35Fade * glowGuard * instGuard;
            if (env <= 0.002)
            {
                return;
            }

            float rCh = (float)baseAlbedoLinear.r;
            float gCh = (float)baseAlbedoLinear.g;
            float bCh = max((float)baseAlbedoLinear.b, 0.001);
            float baseLuma = dot((float3)baseAlbedoLinear, float3(0.2126, 0.7152, 0.0722));
            float rbRatio = rCh / bCh;
            float gbRatio = gCh / bCh;
            float rgRatio = rCh / max(gCh, 0.001);

            float3 absN = abs(normalWS);
            float3 triW = pow(max(absN, float3(0.001, 0.001, 0.001)), 4.0);
            triW /= max(0.0001, triW.x + triW.y + triW.z);

            // 1. Warm Herringbone Split-Bamboo Weave (phên nứa walls on stilt houses, pavilions & kiosks)
            float vertWallGate = 1.0 - smoothstep(0.32, 0.50, absN.y);
            float weaveFade = 1.0 - smoothstep(12.0, 29.0, camDist);
            float bambooMask = env * weaveFade * vertWallGate
                * smoothstep(2.10, 2.85, rbRatio)
                * smoothstep(1.55, 2.15, gbRatio)
                * smoothstep(0.22, 0.34, baseLuma)
                * (1.0 - smoothstep(0.56, 0.68, baseLuma));

            if (bambooMask > 0.004)
            {
                float hashX, hashZ;
                float2 gradX, gradZ;
                float wvX = EvaluateHerringboneBambooPlane(positionWS.zy, hashX, gradX);
                float wvZ = EvaluateHerringboneBambooPlane(positionWS.xy + float2(1.37, 0.61), hashZ, gradZ);
                float horizSum = max(0.001, triW.x + triW.z);
                float wx = triW.x / horizSum;
                float wz = triW.z / horizSum;

                float weaveVal = wvX * wx + wvZ * wz;
                float stripTone = hashX * wx + hashZ * wz;
                float2 weaveGrad = gradX * wx + gradZ * wz;

                float lathShade = lerp(0.84, 1.10, weaveVal);
                half3 rattanTint = lerp(
                    half3(0.95h, 0.92h, 0.86h),
                    half3(1.06h, 1.02h, 0.94h),
                    (half)stripTone);
                baseAlbedoLinear = lerp(
                    baseAlbedoLinear,
                    baseAlbedoLinear * rattanTint * (half)lathShade,
                    (half)(bambooMask * 0.78));

                float3 weavePerturb = float3(
                    weaveGrad.x * wz * 0.065,
                    weaveGrad.y * 0.055,
                    weaveGrad.x * wx * 0.065) * bambooMask;
                normalWS = normalize(normalWS + weavePerturb);
            }

            // 2. Coursed Quarry Riprap & Dry-Stone Plinth Blocks (< 35m: CFRD dam face, embankments, stone plinths)
            float stoneNeutral = smoothstep(1.03, 1.18, rbRatio)
                * (1.0 - smoothstep(2.10, 2.60, rbRatio))
                * smoothstep(1.00, 1.08, gbRatio)
                * (1.0 - smoothstep(1.28, 1.42, rgRatio));
            float stoneLuma = smoothstep(0.075, 0.125, baseLuma) * (1.0 - smoothstep(0.55, 0.68, baseLuma));
            float riprapMask = env * stoneNeutral * stoneLuma * (1.0 - saturate(bambooMask * 2.0));

            if (riprapMask > 0.004)
            {
                float hX, hZ, jX, jZ;
                float2 gX, gZ;
                float blkX = EvaluateCoursedQuarryBlockPlane(positionWS.zy, hX, jX, gX);
                float blkZ = EvaluateCoursedQuarryBlockPlane(positionWS.xy + float2(5.1, -2.3), hZ, jZ, gZ);

                float cobEdge, cobHash;
                float2 cobGrad;
                GhibliCobbleVoronoi(positionWS.xz * 1.18 + float2(2.7, -4.1), 0.76, cobEdge, cobHash, cobGrad);
                float topJoint = smoothstep(0.03, 0.16, cobEdge);
                float blkY = topJoint * (0.78 + 0.22 * GhibliBrushGrain(positionWS.xz * 1.9));

                float courseRelief = blkX * triW.x + blkY * triW.y + blkZ * triW.z;
                float jointCrevice = jX * triW.x + topJoint * triW.y + jZ * triW.z;
                float stoneHash = hX * triW.x + cobHash * triW.y + hZ * triW.z;

                // Subtle warm-buff vs cool-slate quarry block variety + recessed dry-stone mortar joints
                half3 stoneVariety = lerp(
                    half3(0.93h, 0.95h, 0.99h),
                    half3(1.07h, 1.04h, 0.96h),
                    (half)stoneHash);
                float creviceShade = lerp(0.82, 1.06, courseRelief) * lerp(0.88, 1.0, jointCrevice);

                baseAlbedoLinear = lerp(
                    baseAlbedoLinear,
                    baseAlbedoLinear * stoneVariety * (half)creviceShade,
                    (half)(riprapMask * 0.72));

                float3 stonePerturb = float3(
                    (gZ.x * triW.z + cobGrad.x * triW.y) * 0.085,
                    (gX.y * triW.x + gZ.y * triW.z) * 0.085,
                    (gX.x * triW.x + cobGrad.y * triW.y) * 0.085) * riprapMask;
                normalWS = normalize(normalWS + stonePerturb);
            }
        }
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

                // Close-up hand-painted gouache wood-grain, coursed quarry riprap blocks (< 35m) & bamboo herringbone weave.
                // Humanoid characters & sockets encode IN.uv.x >= 2.0 so portraits, skin & eyes remain 100% velvety smooth!
                if (IN.uv.x < 1.5)
                {
                    ApplyGhibliCloseUpArchMicroDetail(baseAlbedo, nWS, IN.positionWS, nightGlowMask, instTint);
                    ApplyGhibliRiprapAndBambooWeaveDetail(baseAlbedo, nWS, IN.positionWS, nightGlowMask, instTint);
                }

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
