Shader "FreeGuy/GhibliGouacheLit"
{
    Properties
    {
        _BaseMap ("Palette Atlas / Base Color", 2D) = "white" {}
        [MainColor] _BaseColor ("Tint Color", Color) = (1, 1, 1, 1)
        _Roughness ("Roughness Factor", Range(0.0, 1.0)) = 0.84
        _Metallic ("Metallic Factor", Range(0.0, 1.0)) = 0.02
        _BrushScale ("Brush Grain Scale", Range(0.05, 3.0)) = 0.48
        _BrushStrength ("Brush Grain Strength", Range(0.0, 0.25)) = 0.07
        _UseVertexColorAlbedo ("1 = Vertex Color RGB is Albedo, 0 = Vertex Color R is AO", Float) = 1.0
        _EmissiveWindowWarmth ("Nocturnal Window Glow", Range(0.0, 5.0)) = 2.2
        _CraftMatIdOverride ("Craft Mat ID Override (<0=UV2.y, 0.85=Skin, 0.90=CharCloth/Fauna, 0.94=Hair)", Float) = -1.0

        // AAA Embedded PBR Properties (SRP Batcher compatible, active when _UseAaaPbr > 0.5)
        _UseAaaPbr ("1 = AAA Embedded PBR Textures", Float) = 0.0
        _BumpMap ("Normal Map (glTF RGB)", 2D) = "bump" {}
        _BumpScale ("Normal Scale", Float) = 1.0
        _HasBumpMap ("1 = Sample Normal Map", Float) = 0.0
        _MetallicGlossMap ("ORM Map (R=AO, G=Roughness, B=Metallic)", 2D) = "white" {}
        _HasOrmMap ("1 = Sample ORM Map", Float) = 0.0
        _OcclusionMap ("Separate Occlusion Map (R)", 2D) = "white" {}
        _HasOcclusionMap ("1 = Sample Separate Occlusion Map", Float) = 0.0
        _OcclusionStrength ("Occlusion Strength", Range(0.0, 1.0)) = 1.0
        _EmissionMap ("Emission Map", 2D) = "white" {}
        [HDR] _EmissionColor ("Emission Color", Color) = (0, 0, 0, 1)
        _HasEmissionMap ("1 = Sample Emission Map", Float) = 0.0
        _AlphaClip ("1 = Alpha Cutout (MASK)", Float) = 0.0
        _Cutoff ("Alpha Cutoff", Range(0.0, 1.0)) = 0.5
        _AuxUvChannel ("0 = UV0, 1 = UV1 for Normal/ORM/Occlusion", Float) = 0.0
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull Mode", Float) = 2
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }

        HLSLINCLUDE
        #include "Includes/GhibliLighting.hlsl"

        TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);
        TEXTURE2D(_BumpMap); SAMPLER(sampler_BumpMap);
        TEXTURE2D(_MetallicGlossMap); SAMPLER(sampler_MetallicGlossMap);
        TEXTURE2D(_OcclusionMap); SAMPLER(sampler_OcclusionMap);
        TEXTURE2D(_EmissionMap); SAMPLER(sampler_EmissionMap);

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
            float4 _EmissionColor;
            float _Roughness;
            float _Metallic;
            float _BrushScale;
            float _BrushStrength;
            float _UseVertexColorAlbedo;
            float _EmissiveWindowWarmth;
            float _CraftMatIdOverride;
            float _UseAaaPbr;
            float _BumpScale;
            float _HasBumpMap;
            float _HasOrmMap;
            float _HasOcclusionMap;
            float _OcclusionStrength;
            float _HasEmissionMap;
            float _AlphaClip;
            float _Cutoff;
            float _AuxUvChannel;
            float _Cull;
        CBUFFER_END

        #if !defined(UNITY_INSTANCING_ENABLED) && !defined(UNITY_PROCEDURAL_INSTANCING_ENABLED) && !defined(UNITY_STEREO_INSTANCING_ENABLED)
            #define GHIBLI_GET_BASE_COLOR() _BaseColor
        #endif

        float3 ApplyGhibliVertexWindSway(float3 positionOS, float4 color, float2 uv2)
        {
            if (_UseVertexColorAlbedo > 0.5 || _UseAaaPbr > 0.5)
            {
                return positionOS;
            }
            float windWeight = saturate(color.g);
            if (windWeight <= 0.001)
            {
                return positionOS;
            }
            float3 posWS = TransformObjectToWorld(positionOS);
            float windPhase = uv2.x * 6.2831853;
            float2 windDirXZ = _FreeGuyWindParams.xy;
            float windLenSq = dot(windDirXZ, windDirXZ);
            windDirXZ = (windLenSq > 0.0001) ? windDirXZ * rsqrt(windLenSq) : float2(0.84, 0.54);
            float windStrength = (_FreeGuyAtmosphereExtra.w > 0.5) ? saturate(_FreeGuyWindParams.z) : 0.35;
            float gust = sin(_FreeGuyTime * (1.85 + 1.15 * windStrength) + windPhase + posWS.x * 0.14 + posWS.z * 0.11);
            float flutter = sin(_FreeGuyTime * 4.3 + windPhase * 2.1 + posWS.y * 0.45) * 0.25;
            float swayAmp = windWeight * (0.04 + 0.16 * windStrength) * (gust + flutter);
            float3 worldOffset = float3(windDirXZ.x * swayAmp, abs(swayAmp) * 0.12, windDirXZ.y * swayAmp);
            return TransformWorldToObject(posWS + worldOffset);
        }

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

        // Enriches architectural quarry riprap / CFRD rockfill / buff-limestone masonry with crisp coursed &
        // interlocking quarry-granite boulder relief out to 240m (plus anti-aliased macro boulder clusters for
        // wide 240m-700m hero presets), and vertical golden bamboo walls (#c8ac74 / #ccb06a) with 45-deg weave (< 29m).
        void ApplyGhibliRiprapAndBambooWeaveDetail(
            inout half3 baseAlbedoLinear,
            inout float3 normalWS,
            float3 positionWS,
            float nightGlowMask,
            float4 instTint,
            float camDist)
        {
            if (GhibliEffectiveQuality() < 0.5)
            {
                return;
            }

            float maxRangeFade = 1.0 - smoothstep(540.0, 720.0, camDist);
            float glowGuard = 1.0 - smoothstep(0.18, 0.45, nightGlowMask);
            float tintDelta = abs(instTint.r - 1.0) + abs(instTint.g - 1.0) + abs(instTint.b - 1.0);
            float instGuard = 1.0 - smoothstep(0.06, 0.25, tintDelta);
            float baseGuards = maxRangeFade * glowGuard * instGuard;
            if (baseGuards <= 0.002)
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

            // 1. Warm Herringbone Split-Bamboo Weave (< 29m: phên nứa walls on stilt houses, pavilions & kiosks)
            float vertWallGate = 1.0 - smoothstep(0.32, 0.50, absN.y);
            float weaveFade = 1.0 - smoothstep(12.0, 29.0, camDist);
            float bambooMask = baseGuards * weaveFade * vertWallGate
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

            // 2. Interlocking Quarry-Granite Riprap & Coursed Buff-Limestone Masonry (0..240m block detail + wide hero boulder relief)
            //    Matches ColRiprapLight/Stone/Dark (#9c9589/#888277/#69655d), ColBuffLimestone (#cbb896), and cool-silver
            //    quarry granite (#8d9398/#a1a6aa/#72787e), while excluding smooth ConcreteIvory/Sunlit, Asphalt & SteelGalv!
            float stoneChroma = smoothstep(0.74, 0.80, rbRatio)
                * (1.0 - smoothstep(2.15, 2.55, rbRatio))
                * smoothstep(0.85, 0.90, gbRatio)
                * smoothstep(0.85, 0.89, rgRatio)
                * (1.0 - smoothstep(1.30, 1.42, rgRatio));
            float stoneLuma = smoothstep(0.105, 0.132, baseLuma) * (1.0 - smoothstep(0.53, 0.60, baseLuma));

            // Keep vertical poured-concrete spillway/intake piers (#a6a094, absN.y < 0.14) sleek beyond 40m,
            // while sloped CFRD rockfill tiers (absN.y ~ 0.55..0.85), battered stone wingwalls, cool granite & buff limestone stay 100% active!
            float isVertWeatheredConc = (1.0 - smoothstep(0.06, 0.16, absN.y))
                * smoothstep(1.20, 1.25, rbRatio)
                * (1.0 - smoothstep(1.32, 1.42, rbRatio))
                * smoothstep(0.32, 0.35, baseLuma);
            float concDistGate = lerp(1.0, 1.0 - smoothstep(28.0, 44.0, camDist), isVertWeatheredConc);

            float riprapMask = baseGuards * stoneChroma * stoneLuma * concDistGate * (1.0 - saturate(bambooMask * 2.0));

            if (riprapMask > 0.004)
            {
                // Layer A: Crisp coursed & polygonal quarry blocks out to 240m viewing distance!
                float fine240Fade = 1.0 - smoothstep(165.0, 240.0, camDist);
                float ultraClose38 = 1.0 - smoothstep(18.0, 38.0, camDist);
                // Layer B: Anti-aliased macro interlocking quarry-granite boulders (2.5m-4.6m) for 25m..720m hero views
                //          (powerhouse_grid, dam_spillway, overview) so CFRD dam tiers never flatten into solid grey-brown!
                float macroBoulderWeight = smoothstep(14.0, 48.0, camDist);

                float combinedShade = 1.0;
                float combinedHash = 0.5;
                float3 stonePerturb = float3(0.0, 0.0, 0.0);

                if (fine240Fade > 0.003)
                {
                    float2 scalePlane = lerp(float2(0.56, 0.56), float2(0.92, 0.92), ultraClose38);
                    float hX, hZ, jX, jZ;
                    float2 gX, gZ;
                    float blkX = EvaluateCoursedQuarryBlockPlane(positionWS.zy * scalePlane, hX, jX, gX);
                    float blkZ = EvaluateCoursedQuarryBlockPlane(positionWS.xy * scalePlane + float2(5.1, -2.3), hZ, jZ, gZ);

                    float cobEdge, cobHash;
                    float2 cobGrad;
                    float cobFreq = lerp(0.62, 1.12, ultraClose38);
                    GhibliCobbleVoronoi(positionWS.xz * cobFreq + float2(2.7, -4.1), 0.80, cobEdge, cobHash, cobGrad);
                    float topJoint = smoothstep(0.025, 0.165, cobEdge);
                    float blkY = topJoint * (0.76 + 0.24 * GhibliBrushGrain(positionWS.xz * 1.45));

                    float courseRelief = blkX * triW.x + blkY * triW.y + blkZ * triW.z;
                    float jointCrevice = jX * triW.x + topJoint * triW.y + jZ * triW.z;
                    float fineHash = hX * triW.x + cobHash * triW.y + hZ * triW.z;

                    float fineShade = lerp(0.76, 1.10, courseRelief) * lerp(0.82, 1.02, jointCrevice);
                    combinedShade = lerp(1.0, fineShade, fine240Fade);
                    combinedHash = lerp(0.5, fineHash, fine240Fade);

                    stonePerturb += float3(
                        (gZ.x * triW.z + cobGrad.x * triW.y),
                        (gX.y * triW.x + gZ.y * triW.z),
                        (gX.x * triW.x + cobGrad.y * triW.y)) * (0.105 * fine240Fade);
                }

                if (macroBoulderWeight > 0.003)
                {
                    // Triplanar-projected interlocking quarry-granite rockfill Voronoi (zero grid repetition)
                    float2 macroUV = positionWS.xz * 0.24 + float2(positionWS.y * 0.19, -positionWS.y * 0.15);
                    float2 macroWarp = float2(
                        GhibliFbm2D(macroUV * 0.35 + float2(3.1, -6.4)) - 0.5,
                        GhibliFbm2D(macroUV * 0.35 + float2(-8.2, 4.7)) - 0.5) * 0.42;

                    float mEdge1, mHash1;
                    float2 mGrad1;
                    float mDist1 = GhibliCobbleVoronoi(macroUV + macroWarp, 0.84, mEdge1, mHash1, mGrad1);

                    float mEdge2, mHash2;
                    float2 mGrad2;
                    GhibliCobbleVoronoi(macroUV * 2.15 - macroWarp * 1.3 + float2(7.4, 2.9), 0.80, mEdge2, mHash2, mGrad2);

                    float medFade = 1.0 - smoothstep(320.0, 520.0, camDist);
                    float boulderJoint1 = smoothstep(0.028, 0.175, mEdge1);
                    float boulderJoint2 = smoothstep(0.030, 0.180, mEdge2);
                    float boulderCrown  = 1.0 - smoothstep(0.12, 0.46, mDist1);

                    float macroCrevice = lerp(boulderJoint1, boulderJoint1 * (0.76 + 0.30 * boulderJoint2), medFade);
                    float macroShade   = lerp(0.75, 1.13, macroCrevice * (0.78 + 0.26 * boulderCrown));
                    float macroHash    = lerp(mHash1, mHash1 * 0.62 + mHash2 * 0.38, medFade);

                    float macroBlend = macroBoulderWeight * lerp(0.58, 0.92, 1.0 - fine240Fade);
                    combinedShade = lerp(combinedShade, combinedShade * macroShade, macroBlend);
                    combinedHash  = lerp(combinedHash, macroHash, macroBlend);

                    float2 mGrad = mGrad1 + mGrad2 * (0.55 * medFade);
                    stonePerturb += float3(mGrad.x, (boulderCrown - 0.45) * 0.65, mGrad.y) * (0.115 * macroBlend);
                }

                // Authentic Kazuo Oga cool-silver granite (#8b95a0) vs warm-buff feldspathic boulder (#b5ab98) variety
                half3 stoneVariety = lerp(
                    half3(0.89h, 0.94h, 1.02h),
                    half3(1.10h, 1.05h, 0.94h),
                    (half)combinedHash);

                baseAlbedoLinear = lerp(
                    baseAlbedoLinear,
                    baseAlbedoLinear * stoneVariety * (half)combinedShade,
                    (half)(riprapMask * 0.82));

                normalWS = normalize(normalWS + stonePerturb * riprapMask);
            }
        }
        ENDHLSL

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }
            Cull [_Cull]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX _ADDITIONAL_LIGHTS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float4 tangentOS  : TANGENT;
                float2 uv         : TEXCOORD0;
                float2 uv2        : TEXCOORD1;
                float4 color      : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float4 tangentWS  : TEXCOORD4;
                float2 uv         : TEXCOORD2;
                float2 uv2        : TEXCOORD3;
                float4 vcol       : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);

                float3 swayedOS = ApplyGhibliVertexWindSway(IN.positionOS.xyz, IN.color, IN.uv2);
                VertexPositionInputs posInputs = GetVertexPositionInputs(swayedOS);
                OUT.positionCS = posInputs.positionCS;
                OUT.positionWS = posInputs.positionWS;
                OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
                float tanLenSq = dot(IN.tangentOS.xyz, IN.tangentOS.xyz);
                if (tanLenSq > 1e-4)
                {
                    float3 tanWS = TransformObjectToWorldDir(IN.tangentOS.xyz);
                    float signW = (IN.tangentOS.w < 0.0 ? -1.0 : 1.0) * GetOddNegativeScale();
                    OUT.tangentWS = float4(tanWS, signW);
                }
                else
                {
                    OUT.tangentWS = float4(0.0, 0.0, 0.0, 0.0);
                }
                OUT.uv = TRANSFORM_TEX(IN.uv, _BaseMap);
                OUT.uv2 = IN.uv2;
                OUT.vcol = IN.color;
                return OUT;
            }

            float3 PerturbAaaNormalWS(float3 nWS, float4 tangentWS, float3 posWS, float2 uv, half3 normalTS)
            {
                float3 T;
                float3 B;
                float tanLenSq = dot(tangentWS.xyz, tangentWS.xyz);
                if (tanLenSq > 1e-4)
                {
                    T = normalize(tangentWS.xyz - nWS * dot(tangentWS.xyz, nWS));
                    B = cross(nWS, T) * tangentWS.w;
                }
                else
                {
                    // Screen-space cotangent frame fallback for GLB meshes without pre-baked vertex tangents
                    float3 dp1 = ddx(posWS);
                    float3 dp2 = ddy(posWS);
                    float2 duv1 = ddx(uv);
                    float2 duv2 = ddy(uv);
                    float3 dp2perp = cross(dp2, nWS);
                    float3 dp1perp = cross(nWS, dp1);
                    T = dp2perp * duv1.x + dp1perp * duv2.x;
                    B = dp2perp * duv1.y + dp1perp * duv2.y;
                    float invMax = rsqrt(max(dot(T, T), dot(B, B)) + 1e-8);
                    T *= invMax;
                    B *= invMax;
                }
                return normalize(T * (float)normalTS.x + B * (float)normalTS.y + nWS * (float)normalTS.z);
            }

            half4 frag(Varyings IN, bool isFrontFace : SV_IsFrontFace) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                float4 instTint = GHIBLI_GET_BASE_COLOR();
                half4 baseSample = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, IN.uv);
                half3 texCol = baseSample.rgb;
                float3 nWS = normalize(IN.normalWS);
                if (!isFrontFace && _Cull < 0.5)
                {
                    nWS = -nWS;
                }
                float dayF = GhibliSafeDayFactor();

                // 0. AAA Embedded PBR Material Path (preserves glTF BaseColor, Normal, ORM, Emissive, AlphaClip & DoubleSided!)
                if (_UseAaaPbr > 0.5)
                {
                    if (_AlphaClip > 0.5)
                    {
                        clip((float)baseSample.a * instTint.a - _Cutoff);
                    }

                    float2 auxUv = (_AuxUvChannel > 0.5) ? IN.uv2 : IN.uv;
                    if (_HasBumpMap > 0.5 && abs(_BumpScale) > 1e-4)
                    {
                        half4 rawNorm = SAMPLE_TEXTURE2D(_BumpMap, sampler_BumpMap, auxUv);
                        // glTFast loads embedded PNG/JPEG normal maps as standard tangent-space RGB (not DXT5nm)
                        half3 normalTS = UnpackNormalRGB(rawNorm, (half)_BumpScale);
                        nWS = PerturbAaaNormalWS(nWS, IN.tangentWS, IN.positionWS, auxUv, normalTS);
                    }

                    half ao = 1.0h;
                    half roughness = (half)saturate(_Roughness);
                    half metallic = (half)saturate(_Metallic);
                    if (_HasOrmMap > 0.5)
                    {
                        half3 orm = SAMPLE_TEXTURE2D(_MetallicGlossMap, sampler_MetallicGlossMap, auxUv).rgb;
                        ao = lerp(1.0h, orm.r, (half)_OcclusionStrength);
                        roughness = saturate(orm.g * (half)_Roughness);
                        metallic = saturate(orm.b * (half)_Metallic);
                    }
                    if (_HasOcclusionMap > 0.5)
                    {
                        half occ = SAMPLE_TEXTURE2D(_OcclusionMap, sampler_OcclusionMap, auxUv).r;
                        ao = min(ao, lerp(1.0h, occ, (half)_OcclusionStrength));
                    }

                    half3 baseAlbedo = texCol * (half3)instTint.rgb * max(0.32h, ao);
                    half craftMatId = (_CraftMatIdOverride >= 0.0) ? (half)_CraftMatIdOverride : 0.0h;
                    bool isCharOrFauna = (craftMatId >= 0.80h);

                    float4 shadowCoord = TransformWorldToShadowCoord(IN.positionWS);
                    half shadowAtten = MainLightRealtimeShadow(shadowCoord);

                    // Keep Kazuo Oga warm sunlight / cool teal shadow harmony with gentle paper grain so baked calligraphy & fur stay crisp
                    float unusedCloudAtten;
                    half3 lit = EvaluateGhibliGouacheLightingRole(
                        baseAlbedo * (1.0h - metallic * 0.65h),
                        nWS,
                        IN.positionWS,
                        shadowAtten,
                        (half)_BrushScale,
                        (half)(_BrushStrength * 0.25),
                        0.0h,
                        unusedCloudAtten);

                    lit += EvaluateGhibliAdditionalLights(baseAlbedo, nWS, IN.positionWS);

                    // Physically grounded dielectric & metallic specular sheen + sky reflection fallback
                    float3 sunDir = GhibliResolveSunDir();
                    half3 sunCol = GhibliResolveSunColor();
                    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float3 halfVec = normalize(sunDir + viewDir);
                    float ndh = saturate(dot(nWS, halfVec));
                    float ndv = saturate(dot(nWS, viewDir));
                    float smoothness = saturate(1.0 - (float)roughness);
                    float specExp = lerp(6.0, 96.0, smoothness * smoothness);
                    float specLobe = pow(max(ndh, 0.0001), specExp) * saturate(dot(nWS, sunDir) * 0.8 + 0.2) * saturate((float)shadowAtten * 0.75 + 0.25);
                    half3 f0 = lerp(half3(0.04h, 0.04h, 0.04h), baseAlbedo, metallic);
                    float fresnel = pow(1.0 - ndv, 4.0);
                    half3 skyRefl = lerp(GhibliResolveSkyHorizon(), GhibliResolveSkyZenith(), (half)saturate(nWS.y * 0.5 + 0.5));
                    float specEnergy = lerp(0.14, 0.85, smoothness) * (0.28 + 0.72 * dayF);
                    lit += f0 * sunCol * (half)(specLobe * specEnergy * 1.45);
                    lit += lerp(f0, half3(1.0h, 1.0h, 1.0h), (half)fresnel) * skyRefl * (half)(smoothness * (0.10 + 0.42 * (float)metallic) * (0.35 + 0.65 * dayF));

                    if (isCharOrFauna)
                    {
                        float sunSide = saturate(dot(nWS, sunDir) * 0.55 + 0.45);
                        float charRim = pow(1.0 - ndv, 2.6) * (0.38 + 0.62 * sunSide);
                        lit += lerp(GhibliResolveSkyHorizon(), sunCol, 0.64h) * (half)(charRim * lerp(0.08, 0.18, dayF));
                    }

                    lit = SoftGouacheHighlightRollOff(lit);

                    // Preserved glTF Emissive (lanterns, warm stilt-house windows, hearth coals, boat nav lamps!)
                    half3 emFactor = (half3)_EmissionColor.rgb;
                    if (dot(emFactor, half3(1.0h, 1.0h, 1.0h)) > 0.001h)
                    {
                        half3 emTex = (_HasEmissionMap > 0.5)
                            ? SAMPLE_TEXTURE2D(_EmissionMap, sampler_EmissionMap, IN.uv).rgb
                            : half3(1.0h, 1.0h, 1.0h);
                        float nocturnalGlow = (_FreeGuyAtmosphereExtra.w > 0.5)
                            ? saturate(_FreeGuyAtmosphereExtra.x)
                            : saturate(1.12 - dayF * 1.35);
                        float emBoost = 1.0 + nocturnalGlow * max(0.85, _EmissiveWindowWarmth * 0.55);
                        lit += emTex * emFactor * (half)emBoost;
                    }

                    lit = ApplyGhibliAerialPerspective(lit, IN.positionWS);
                    return half4(lit, 1.0h);
                }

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

                    // Golden solar rim lining on towering cumulus crowns (kisses 1.08-1.18 HDR for dreamy bloom!)
                    float3 viewDir = normalize(IN.positionWS - _WorldSpaceCameraPos.xyz);
                    float sunRim = pow(max(saturate(dot(viewDir, sunDir)), 0.0001), 3.4) * (0.28 + 0.72 * dayF);
                    cloudCol += sunCol * (half)(sunRim * (0.12 + 0.24 * billowStep));

                    float lightning = saturate(_FreeGuyAtmosphereExtra.y);
                    cloudCol += GhibliSRGB(0.75, 0.84, 1.0) * (half)(lightning * billowStep * 0.48);

                    // Gentle distant horizon blend while keeping cumulonimbus crowns crisp warm ivory
                    float horizDist = length(IN.positionWS.xz - _WorldSpaceCameraPos.xz);
                    float horizBlend = smoothstep(1750.0, 3100.0, horizDist) * 0.24 * (1.0 - billowStep * 0.5);
                    cloudCol = SoftGouacheHighlightRollOff(lerp(cloudCol, GhibliResolveSkyHorizon(), (half)horizBlend));
                    return half4(cloudCol, 1.0h);
                }

                // 2. Linear-accurate sRGB vertex-color albedos + hardened nocturnal window/lantern glow decoding
                //    (Prevents unbound/default-white (1,1,1,1) or zero-alpha wooden river boats from glowing yellow at night!)
                half3 baseAlbedo;
                float nightGlowMask = 0.0;
                half subsurfaceWeight = 0.0h;
                half craftMatId = (_CraftMatIdOverride >= 0.0) ? (half)_CraftMatIdOverride : 0.0h;
                if (_UseVertexColorAlbedo > 0.5)
                {
                    // GhibliMeshBuilder.Hex() stores sRGB Color32 bytes in vertex COLOR -> convert sRGB to Linear!
                    // Genuine nocturnal windows/lanterns/embers use nightGlow in [140..254] => IN.vcol.a in [0.0039..0.45].
                    // Strictly ignore IN.vcol.a <= 0.0015 (uninitialized alpha=0 or GLB color) so hulls NEVER glow at night!
                    half3 vcolLinear = GhibliSRGB3(IN.vcol.rgb);
                    if (IN.vcol.a >= 0.50)
                    {
                        half puffAO = (half)lerp(0.76, 1.0, saturate((IN.vcol.a - 0.50) * 2.0));
                        baseAlbedo = vcolLinear * puffAO * texCol * (half3)instTint.rgb;
                        nightGlowMask = 0.0;
                    }
                    else if (IN.vcol.a > 0.0015)
                    {
                        baseAlbedo = vcolLinear * texCol * (half3)instTint.rgb;
                        nightGlowMask = saturate(1.0 - IN.vcol.a);
                    }
                    else
                    {
                        baseAlbedo = vcolLinear * texCol * (half3)instTint.rgb;
                        nightGlowMask = 0.0;
                    }
                }
                else
                {
                    half bakedAO = max(0.38h, (half)IN.vcol.r);
                    // Detect missing/default-white (1,1,1,1) vertex color on non-emissive GLB boats/props!
                    bool isDefaultWhiteVcol = (IN.vcol.r > 0.98 && IN.vcol.g > 0.98 && IN.vcol.b > 0.98 && IN.vcol.a > 0.98);
                    bool isSuspectFullAlpha = (IN.vcol.a > 0.985 && (IN.vcol.g > 0.05 || IN.vcol.b > 0.05));
                    subsurfaceWeight = isDefaultWhiteVcol ? 0.0h : (half)saturate(IN.vcol.b);
                    nightGlowMask    = (isDefaultWhiteVcol || isSuspectFullAlpha) ? 0.0 : saturate(IN.vcol.a);
                    craftMatId = (_CraftMatIdOverride >= 0.0) ? (half)_CraftMatIdOverride : (half)IN.uv2.y;
                    baseAlbedo = texCol * (half3)instTint.rgb * bakedAO;
                }

                // During bright midday, glass casement/turbine windows (0.45 < nightGlowMask < 0.92) read as
                // cool-slate architectural window panes reflecting sky, before igniting warm amber at dusk/night!
                float nocturnalGlow = (_FreeGuyAtmosphereExtra.w > 0.5)
                    ? saturate(_FreeGuyAtmosphereExtra.x)
                    : saturate(1.12 - dayF * 1.35);

                if (nightGlowMask > 0.45 && nightGlowMask < 0.92)
                {
                    half3 dayGlassSlate = lerp(half3(0.0433h, 0.0932h, 0.1643h), GhibliResolveSkyHorizon() * 0.55h, 0.35h);
                    baseAlbedo = lerp(dayGlassSlate, baseAlbedo, (half)saturate(nocturnalGlow * 1.35 + 0.12));
                }

                // Hand-painted 1-6m Kazuo Oga close-up surface craft (< 28m on Balanced & High):
                // timber plank seams/pegs, terracotta tile scallops + moss, palm thatch straw, ochre plaster wash,
                // concrete water-stains + moss collars, forged iron hammer-dimples, bamboo weave & quarry riprap.
                // Characters & fauna tag craftMatId >= 0.80 (0.85=skin, 0.90=cloth/fauna, 0.94=hair) OR IN.uv.x >= 1.5
                // so architectural micro-detail NEVER bleeds onto skin, tunics, hair, or fauna!
                bool isCharacterOrFauna = (craftMatId >= 0.80h);
                bool isCharacterSkin    = (abs((float)craftMatId - 0.85) < 0.035);
                bool isCharacterCloth   = (abs((float)craftMatId - 0.90) < 0.035);
                bool isCharacterHair    = (abs((float)craftMatId - 0.94) < 0.035);

                if (IN.uv.x < 1.5 && !isCharacterOrFauna)
                {
                    float archCamDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float effQuality = GhibliEffectiveQuality();
                    if (effQuality >= 0.5 && archCamDist < 28.0)
                    {
                        ApplyGhibliCloseUpArchMicroDetailEx(baseAlbedo, nWS, IN.positionWS, nightGlowMask, instTint, (float)craftMatId);
                    }
                    if (effQuality >= 0.5 && archCamDist < 720.0)
                    {
                        ApplyGhibliRiprapAndBambooWeaveDetail(baseAlbedo, nWS, IN.positionWS, nightGlowMask, instTint, archCamDist);
                    }
                }

                // 3. Soft 4-cascade realtime shadows + Kazuo Oga matte gouache lighting + URP Additional Point Lights
                float4 shadowCoord = TransformWorldToShadowCoord(IN.positionWS);
                half shadowAtten = MainLightRealtimeShadow(shadowCoord);

                float unusedCloudAtten;
                half3 lit = EvaluateGhibliGouacheLightingRole(
                    baseAlbedo,
                    nWS,
                    IN.positionWS,
                    shadowAtten,
                    (half)_BrushScale,
                    (half)_BrushStrength,
                    isCharacterSkin ? 1.0h : 0.0h,
                    unusedCloudAtten);

                // Warm local point lights (forge hearth embers & patrol lanterns cast #FEEE6A -> #F87671 pools!)
                lit += EvaluateGhibliAdditionalLights(baseAlbedo, nWS, IN.positionWS);

                if (isCharacterOrFauna)
                {
                    float3 sunDir = GhibliResolveSunDir();
                    half3 sunCol = GhibliResolveSunColor();
                    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float ndv = saturate(dot(nWS, viewDir));
                    float omNdv = 1.0 - ndv;
                    float sunSide = saturate(dot(nWS, sunDir) * 0.55 + 0.45);

                    if (isCharacterSkin)
                    {
                        // Soft warm peach-sun subsurface rim around cheeks, jawline & hands
                        float skinRim = pow(max(omNdv, 0.0001), 2.8) * (0.35 + 0.65 * sunSide);
                        half3 warmSkinRim = lerp(half3(0.92h, 0.56h, 0.36h), sunCol, 0.52h);
                        lit += warmSkinRim * (half)(skinRim * lerp(0.08, 0.18, dayF));
                    }
                    else if (isCharacterHair)
                    {
                        // Subtle Miyazaki crown halo & sunlit hair-strand sheen
                        float3 halfVec = normalize(sunDir + viewDir);
                        float crownMask = saturate(nWS.y * 0.75 + 0.35);
                        float hairHalo = pow(max(saturate(dot(nWS, halfVec)), 0.0001), 16.0) * crownMask;
                        float hairRim = pow(max(omNdv, 0.0001), 2.6) * (0.40 + 0.60 * sunSide);
                        half3 haloCol = lerp(GhibliResolveSkyHorizon(), sunCol, 0.62h);
                        lit += haloCol * (half)((hairHalo * 0.20 + hairRim * 0.16) * lerp(0.30, 1.0, dayF));
                    }
                    else if (isCharacterCloth)
                    {
                        // Subtle cool teal-indigo floor lift keeps dark water buffalo legible without washing out rich Tày indigo tunics!
                        half3 coolFloorLift = half3(0.004h, 0.012h, 0.022h) * (half)lerp(0.45, 0.90, dayF);
                        lit += coolFloorLift * (half)(1.0 - sunSide * 0.65);
                        float clothRim = pow(max(omNdv, 0.0001), 2.5) * (0.42 + 0.58 * sunSide);
                        half3 rimCol = lerp(GhibliResolveSkyHorizon(), sunCol, 0.68h);
                        lit += rimCol * (half)(clothRim * lerp(0.09, 0.22, dayF));
                    }
                    lit = SoftGouacheHighlightRollOff(lit);
                }
                else if (_UseVertexColorAlbedo <= 0.5)
                {
                    float3 sunDir = GhibliResolveSunDir();
                    half3 sunCol = GhibliResolveSunColor();
                    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    if (subsurfaceWeight > 0.01h)
                    {
                        float backLight = pow(max(saturate(dot(-viewDir, sunDir)), 0.0001), 3.0) * 0.72
                            + saturate(dot(-nWS, sunDir) * 0.5 + 0.5) * 0.28;
                        half3 sssTint = lerp(half3(0.815h, 0.745h, 0.279h), sunCol, 0.35h); // #E9E090 backlit SSS
                        lit += baseAlbedo * sssTint * (half)(subsurfaceWeight * backLight * (0.30 + 0.56 * dayF));
                    }
                    if (abs((float)craftMatId - 0.25) < 0.08)
                    {
                        float omNdv = 1.0 - saturate(dot(nWS, viewDir));
                        float sheen = omNdv * omNdv * saturate(nWS.y * 0.65 + 0.35);
                        lit += lerp(GhibliResolveSkyHorizon(), sunCol, 0.25h) * (half)(sheen * (0.14 + 0.16 * dayF));
                    }
                    else if (abs((float)craftMatId - 0.50) < 0.08)
                    {
                        float3 halfVec = normalize(sunDir + viewDir);
                        float ironSpec = pow(max(saturate(dot(nWS, halfVec)), 0.0001), 22.0) * (0.30 + 0.70 * dayF);
                        float rim = pow(1.0 - saturate(dot(nWS, viewDir)), 3.0) * 0.16;
                        lit += lerp(GhibliSRGB(0.62, 0.70, 0.80), sunCol, 0.45h) * (half)(ironSpec * 0.28 + rim);
                    }
                    lit = SoftGouacheHighlightRollOff(lit);
                }

                // 4. Warm Spirited Away HDR Lantern / Window / Hearth Emissive (#FEEE6A core -> #F87671 halation, 1.4-2.2 HDR -> URP Bloom!)
                if (nightGlowMask > 0.01)
                {
                    float flicker = 0.95 + 0.05 * sin(_FreeGuyTime * 3.1 + IN.positionWS.x * 0.7 + IN.positionWS.z * 0.5);
                    half3 halationCoral = half3(0.940h, 0.180h, 0.170h); // #F87671 Spirited Away lantern halation falloff
                    half3 windowAmber   = half3(0.960h, 0.540h, 0.165h); // rich warm amber-apricot window glow
                    half3 lanternCore   = half3(0.990h, 0.850h, 0.140h); // #FEEE6A luminous golden-ivory filament core
                    half3 glowPigment   = lerp(
                        lerp(halationCoral, windowAmber, (half)smoothstep(0.35, 0.78, nightGlowMask)),
                        lanternCore,
                        (half)smoothstep(0.84, 0.97, nightGlowMask));

                    // Preserve colored port-red / starboard-green boat navigation lamps cleanly
                    float greenDom = (float)baseAlbedo.g - max((float)baseAlbedo.r, (float)baseAlbedo.b);
                    float redDom   = (float)baseAlbedo.r - max((float)baseAlbedo.g * 1.4, (float)baseAlbedo.b * 1.4);
                    if (greenDom > 0.12)
                    {
                        glowPigment = lerp(glowPigment, half3(0.08h, 0.92h, 0.34h), 0.85h);
                    }
                    else if (redDom > 0.18 && nightGlowMask > 0.94 && (float)baseAlbedo.g < 0.12)
                    {
                        glowPigment = lerp(glowPigment, half3(0.98h, 0.12h, 0.08h), 0.78h);
                    }

                    float dayPilot = (nightGlowMask >= 0.92) ? 0.32 : 0.05;
                    float glowIntensity = nightGlowMask * (dayPilot + nocturnalGlow * max(1.45, _EmissiveWindowWarmth * 0.92)) * flicker;
                    lit += glowPigment * (half)clamp(glowIntensity, 0.0, 2.35);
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
            Cull [_Cull]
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

            struct ShadowAttributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float2 uv2        : TEXCOORD1;
                float4 color      : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings ShadowVert(ShadowAttributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);
                float3 swayedOS = ApplyGhibliVertexWindSway(IN.positionOS.xyz, IN.color, IN.uv2);
                float3 posWS = TransformObjectToWorld(swayedOS);
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);
            #if _CASTING_PUNCTUAL_LIGHT_SHADOW
                float3 lightDirWS = normalize(_LightPosition - posWS);
            #else
                float3 lightDirWS = _LightDirection;
            #endif
                float4 posCS = TransformWorldToHClip(ApplyShadowBias(posWS, normWS, lightDirWS));
                OUT.positionCS = ApplyShadowClamping(posCS);
                OUT.uv = TRANSFORM_TEX(IN.uv, _BaseMap);
                return OUT;
            }

            half4 ShadowFrag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                if (_AlphaClip > 0.5)
                {
                    half alpha = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, IN.uv).a * (half)GHIBLI_GET_BASE_COLOR().a;
                    clip((float)alpha - _Cutoff);
                }
                return 0;
            }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            Cull [_Cull]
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
                float2 uv         : TEXCOORD0;
                float2 uv2        : TEXCOORD1;
                float4 color      : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings DepthVert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);
                float3 swayedOS = ApplyGhibliVertexWindSway(IN.positionOS.xyz, IN.color, IN.uv2);
                OUT.positionCS = TransformObjectToHClip(swayedOS);
                OUT.uv = TRANSFORM_TEX(IN.uv, _BaseMap);
                return OUT;
            }

            half DepthFrag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                if (_AlphaClip > 0.5)
                {
                    half alpha = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, IN.uv).a * (half)GHIBLI_GET_BASE_COLOR().a;
                    clip((float)alpha - _Cutoff);
                }
                return IN.positionCS.z;
            }
            ENDHLSL
        }
    }
}
