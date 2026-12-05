Shader "FreeGuy/GhibliFoliageInstanced"
{
    Properties
    {
        [MainColor] _BaseColor ("Canopy Base Tint", Color) = (1, 1, 1, 1)
        _BacklitColor ("Backlit SSS Chartreuse", Color) = (0.761, 0.922, 0.388, 1)
        _SwayAmplitude ("Wind Sway Amplitude (m)", Range(0.0, 1.5)) = 0.32
        _SteadyWindLean ("Steady Prevailing Wind Lean (m)", Range(0.0, 0.8)) = 0.0
        _CastShadowFlag ("Enable Shadow", Float) = 1.0
        _IsWildflower ("Wildflower Petal Mode", Float) = 0.0
        _IsFirefly ("Nocturnal Spirit Firefly Mode", Float) = 0.0
        _IsGroundFoliage ("Ground Grass & Fern Ribbon Mode", Float) = 0.0
        _UseBakedChunkPivot ("Use Baked Static Chunk Attributes", Float) = 0.0
        _SrcBlend ("Src Blend", Float) = 1.0
        _DstBlend ("Dst Blend", Float) = 0.0
        _ZWrite ("ZWrite", Float) = 1.0
        _CullMode ("Cull Mode (0=Off, 2=Back)", Float) = 2.0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+10" "RenderPipeline"="UniversalPipeline" }
        Cull [_CullMode]

        HLSLINCLUDE
        #include "Includes/GhibliLighting.hlsl"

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
            float4 _BacklitColor;
            float _SwayAmplitude;
            float _SteadyWindLean;
            float _CastShadowFlag;
            float _IsWildflower;
            float _IsFirefly;
            float _IsGroundFoliage;
            float _UseBakedChunkPivot;
            float _SrcBlend;
            float _DstBlend;
            float _ZWrite;
            float _CullMode;
        CBUFFER_END

        #ifndef GHIBLI_GET_BASE_COLOR
        #define GHIBLI_GET_BASE_COLOR() _BaseColor
        #endif

        // Tactile character & villager meadow parting globals (xyz = worldPos, w = partingRadiusM; <= 0.05 = inactive)
        float4 _FreeGuyInteractorPos;
        float4 _FreeGuyInteractorExtra0;
        float4 _FreeGuyInteractorExtra1;
        float4 _FreeGuyInteractorExtra2;

        void AccumulateGhibliInteractorParting(
            float4 interactor,
            float2 sampleXZ,
            float instOriginY,
            inout float2 sumPushXZ,
            inout float maxPart01)
        {
            float radius = interactor.w;
            if (radius <= 0.05)
            {
                return;
            }

            float2 deltaXZ = sampleXZ - interactor.xz;
            float distSq = dot(deltaXZ, deltaXZ);
            if (distSq >= radius * radius)
            {
                return;
            }

            float vertGate = 1.0 - smoothstep(1.15, 3.10, abs(instOriginY - interactor.y));
            if (vertGate <= 0.001)
            {
                return;
            }

            float dist = sqrt(max(distSq, 0.0004));
            float2 outDir = deltaXZ / dist;
            float radial = 1.0 - smoothstep(0.14, radius, dist);
            float cushion = radial * radial * (3.0 - 2.0 * radial) * vertGate;
            sumPushXZ += outDir * cushion;
            maxPart01 = max(maxPart01, cushion);
        }

        float EvaluateFireflyDiurnalGate()
        {
            float dayF = GhibliSafeDayFactor();
            // Strictly 0 when _FreeGuyDayFactor >= 0.65 (day=1.0, dawn=0.72);
            // softly glowing in golden_sunset (0.62) and radiant in night (0.06)!
            float gate = smoothstep(0.65, 0.595, dayF);
            float nightBoost = lerp(0.86, 1.0, smoothstep(0.60, 0.12, dayF));
            float heavyRainAtten = 1.0 - saturate(_FreeGuyWeatherParams.x) * 0.55;
            return gate * nightBoost * heavyRainAtten;
        }

        float3 ApplyGhibliCoherentFoliageWindEx(
            float3 positionOS,
            float3 normalOS,
            float2 metaUV,
            float4 pivotHeight,
            out float outBladeSpan01,
            out float outGustCrest01,
            out float2 outPartDirXZ,
            out float outPartAmount01)
        {
            outBladeSpan01 = 0.0;
            outGustCrest01 = 0.0;
            outPartDirXZ = float2(0.0, 0.0);
            outPartAmount01 = 0.0;

            float3 posWS = TransformObjectToWorld(positionOS);
            float flutterWeight = saturate(metaUV.x);
            if (_SwayAmplitude <= 0.0005)
            {
                return posWS;
            }

            float3 instOriginWS = (_UseBakedChunkPivot > 0.5)
                ? float3(pivotHeight.x, posWS.y - pivotHeight.z, pivotHeight.y)
                : TransformObjectToWorld(float3(0.0, 0.0, 0.0));
            float localY = (_UseBakedChunkPivot > 0.5) ? pivotHeight.z : positionOS.y;
            float2 windDir = GhibliResolveWindDir();
            float2 crossDir = float2(-windDir.y, windDir.x);
            float instSeed = GhibliHash21(floor(instOriginWS.xz * 1.73) + float2(13.7, 29.1));
            float phase = metaUV.y;

            // Ground Ribbon Grass, Wildflowers & Riverbank Ferns ("The Wind Rises" wind-combed sea of grass):
            // Roots (localY <= 0 / base UV) stay 100% locked at 0.00m while upper blades comb downwind with
            // steady prevailing lean (~0.28m) + cohesive traveling gust wave bow (+0.46m) + tactile character parting!
            if (_IsGroundFoliage > 0.5 || _IsWildflower > 0.5)
            {
                float rootGate = smoothstep(0.0, 0.035, max(0.0, localY));
                float heightNorm = saturate(max(0.0, localY) / 0.88);
                float uvSpanNorm = saturate((flutterWeight - 0.015) / 0.96);
                float span01 = rootGate * max(heightNorm, uvSpanNorm * 0.92);
                outBladeSpan01 = span01;

                float macroCrest01;
                SampleGhibliTravelingGust(posWS.xz, macroCrest01);
                if (span01 <= 0.0005)
                {
                    outGustCrest01 = macroCrest01;
                    return posWS;
                }

                float windStr = GhibliResolveWindStrength();
                float phaseSec = (instSeed - 0.5) * 0.34 + (phase - 0.5) * 0.26;
                float instCrest01;
                float gust = SampleGhibliTravelingGustPhase(posWS.xz, phaseSec, instCrest01);
                outGustCrest01 = lerp(macroCrest01, instCrest01, 0.22);

                float quadBend = span01 * span01;
                float steadyLean = _SteadyWindLean * (0.62 + 0.72 * windStr) * pow(max(span01, 0.0001), 1.38);
                float bladeFlutter = sin(_FreeGuyTime * 5.1 + phase * 17.9 + instSeed * 29.3 + dot(posWS.xz, float2(1.25, -1.05)))
                    * 0.048 * (0.30 + 0.70 * outGustCrest01);
                float latSway = sin(_FreeGuyTime * 2.95 + instSeed * 21.7 + phase * 11.1)
                    * 0.036 * (0.25 + 0.75 * gust);

                float alongDisp = steadyLean + (gust * _SwayAmplitude * 1.08 + bladeFlutter) * quadBend;
                float2 horizDisp = windDir * alongDisp + crossDir * (latSway * quadBend);

                // Tactile Studio Ghibli meadow parting around _FreeGuyInteractorPos (+ up to 3 nearby villagers)
                float2 sampleXZ = lerp(instOriginWS.xz, posWS.xz, 0.35);
                float2 sumPushXZ = float2(0.0, 0.0);
                float maxPart01 = 0.0;
                AccumulateGhibliInteractorParting(_FreeGuyInteractorPos, sampleXZ, instOriginWS.y, sumPushXZ, maxPart01);
                AccumulateGhibliInteractorParting(_FreeGuyInteractorExtra0, sampleXZ, instOriginWS.y, sumPushXZ, maxPart01);
                AccumulateGhibliInteractorParting(_FreeGuyInteractorExtra1, sampleXZ, instOriginWS.y, sumPushXZ, maxPart01);
                AccumulateGhibliInteractorParting(_FreeGuyInteractorExtra2, sampleXZ, instOriginWS.y, sumPushXZ, maxPart01);

                float partFalloff = 0.0;
                float2 partDispXZ = float2(0.0, 0.0);
                if (maxPart01 > 0.001)
                {
                    float pushLen = length(sumPushXZ);
                    float2 pushDir = (pushLen > 0.0001) ? (sumPushXZ / pushLen) : windDir;
                    float clampedPart = min(max(pushLen, maxPart01), 1.12);
                    float partBend = span01 * (0.36 + 0.64 * span01);
                    horizDisp *= lerp(1.0, 0.42, saturate(clampedPart));
                    partDispXZ = pushDir * (clampedPart * 0.68 * partBend);
                    partFalloff = clampedPart * 0.27 * partBend;
                    outPartDirXZ = pushDir;
                    outPartAmount01 = saturate(clampedPart);
                }

                posWS.xz += horizDisp + partDispXZ;
                // Circular-arc vertical foreshortening so wind-combed & parted blades curve gracefully instead of stretching
                posWS.y -= (length(horizDisp) * 0.26 + partFalloff) * span01;
                return posWS;
            }

            if (flutterWeight <= 0.001)
            {
                return posWS;
            }

            // Overhead Broadleaf, Hoa Ban, Bamboo & Banana Palm Canopies:
            // Trunks/roots stay anchored at ground while overhead leaf clusters sway & rustle gently in 3D
            float heightFactor = smoothstep(0.08, 5.8, max(0.0, localY));
            float swayMask = flutterWeight * heightFactor;
            outBladeSpan01 = swayMask;

            float treePhaseSec = phase * 1.65 + (instSeed - 0.5) * 1.15;
            float gust = SampleGhibliTravelingGustPhase(instOriginWS.xz, treePhaseSec, outGustCrest01);

            float3 normWS = TransformObjectToWorldNormal(normalOS);
            float3 seedSamplePos = (_UseBakedChunkPivot > 0.5)
                ? float3(positionOS.x - pivotHeight.x, localY, positionOS.z - pivotHeight.y)
                : positionOS.xyz;
            float clusterSeed = dot(seedSamplePos, float3(1.65, 0.95, -1.35)) + instSeed * 19.7 + phase * 17.3;
            float rustlePrimary = sin(_FreeGuyTime * 4.4 + clusterSeed) * 0.078;
            float rustleFine = cos(_FreeGuyTime * 7.1 - clusterSeed * 1.37) * 0.036;
            float leafRustle = (rustlePrimary + rustleFine) * flutterWeight * (0.32 + 0.68 * outGustCrest01);
            float canopyCross = sin(_FreeGuyTime * 2.35 + instSeed * 15.1 + phase * 9.3)
                * 0.065 * swayMask * (0.35 + 0.65 * gust);

            posWS.xz += windDir * (gust * _SwayAmplitude * swayMask) + crossDir * canopyCross + normWS.xz * leafRustle;
            posWS.y += normWS.y * leafRustle * 0.72 - gust * _SwayAmplitude * 0.14 * swayMask;
            return posWS;
        }

        float3 ApplyGhibliCoherentFoliageWind(float3 positionOS, float3 normalOS, float2 metaUV, float4 pivotHeight)
        {
            float dummySpan;
            float dummyCrest;
            float2 dummyPartDir;
            float dummyPartAmt;
            return ApplyGhibliCoherentFoliageWindEx(
                positionOS,
                normalOS,
                metaUV,
                pivotHeight,
                dummySpan,
                dummyCrest,
                dummyPartDir,
                dummyPartAmt);
        }
        ENDHLSL

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }
            Blend [_SrcBlend] [_DstBlend]
            ZWrite [_ZWrite]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX _ADDITIONAL_LIGHTS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #pragma shader_feature_local _ _GHIBLI_FOLIAGE_TREE _GHIBLI_FOLIAGE_GRASS _GHIBLI_FOLIAGE_WILDFLOWER _GHIBLI_FOLIAGE_FIREFLY _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH

            struct Attributes
            {
                float4 positionOS  : POSITION;
                float3 normalOS    : NORMAL;
                float2 uv          : TEXCOORD0; // uv.x = rimSSS/flutter (or billboard X), uv.y = windPhase (or billboard Y)
                float4 pivotHeight : TEXCOORD1; // xz = instance origin WS, z = local Y above instance root
                float3 bakedTint   : TEXCOORD2; // linear per-instance tint when _UseBakedChunkPivot > 0.5
                float4 color       : COLOR;     // sRGB vertex pigment (trunk vs multi-tier canopy puff vs grass), a = AO
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float2 metaUV     : TEXCOORD2;
                float3 windMeta   : TEXCOORD3; // x = bladeSpan01, y = gustCrest01, z = partAmount01
                float3 bakedTint  : TEXCOORD4;
                float4 vcol       : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);

                // Nocturnal Spirit Fireflies: zero-GC GPU buoyant Lissajous drift + camera-facing radial glow billboard
            #if defined(_GHIBLI_FOLIAGE_FIREFLY)
                {
            #elif !defined(_GHIBLI_FOLIAGE_TREE) && !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                if (_IsFirefly > 0.5)
                {
            #endif
            #if defined(_GHIBLI_FOLIAGE_FIREFLY) || (!defined(_GHIBLI_FOLIAGE_TREE) && !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER))
                    float fireflyVis = EvaluateFireflyDiurnalGate();
                    if (fireflyVis <= 0.001)
                    {
                        OUT.positionWS = float3(0.0, 0.0, 0.0);
                        OUT.positionCS = float4(0.0, 0.0, 0.0, 0.0);
                        OUT.normalWS = float3(0.0, 0.0, 0.0);
                        OUT.metaUV = float2(0.0, 0.0);
                        OUT.windMeta = float3(0.0, 0.0, 0.0);
                        OUT.bakedTint = float3(1.0, 1.0, 1.0);
                        OUT.vcol = float4(0.0, 0.0, 0.0, 0.0);
                        return OUT;
                    }

                    float3 anchorWS = TransformObjectToWorld(IN.positionOS.xyz);
                    float seed = GhibliHash21(floor(anchorWS.xz * 2.37) + float2(anchorWS.y * 1.91, 17.3));
                    float seed2 = frac(seed * 7.43 + 0.19);

                    float t = _FreeGuyTime * (0.72 + 0.36 * seed2) + seed * 6.2831853;
                    float3 driftWS = float3(
                        sin(t * 1.13 + seed2 * 4.1) * 1.15 + cos(t * 0.49) * 0.45,
                        0.62 + 0.52 * sin(t * 1.47 + seed * 5.3),
                        cos(t * 0.97 + seed2 * 2.7) * 1.15 + sin(t * 0.53) * 0.45);
                    float3 moteCenterWS = anchorWS + driftWS;

                    float rawWave = 0.5 + 0.5 * sin(_FreeGuyTime * (1.85 + 1.45 * seed) + seed2 * 31.4159);
                    float pulse = 0.38 + 0.62 * pow(max(rawWave, 0.0001), 1.55);

                    float camDist = length(_WorldSpaceCameraPos.xyz - moteCenterWS);
                    float distFade = 1.0 - smoothstep(155.0, 235.0, camDist);
                    float distRadiusBoost = 1.0 + clamp(camDist * 0.025, 0.0, 2.85);
                    float quadRadius = (0.130 + 0.055 * seed2) * distRadiusBoost * (0.82 + 0.28 * pulse);

                    float3 camRight = normalize(UNITY_MATRIX_V[0].xyz);
                    float3 camUp    = normalize(UNITY_MATRIX_V[1].xyz);
                    float3 billWS   = moteCenterWS + (camRight * IN.uv.x + camUp * IN.uv.y) * quadRadius;

                    OUT.positionWS = billWS;
                    OUT.positionCS = (distFade > 0.002) ? TransformWorldToHClip(billWS) : float4(0.0, 0.0, 0.0, 0.0);
                    OUT.normalWS = float3(pulse, fireflyVis * distFade, seed);
                    OUT.metaUV = IN.uv;
                    OUT.windMeta = float3(0.0, 0.0, 0.0);
                    OUT.bakedTint = float3(1.0, 1.0, 1.0);
                    OUT.vcol = IN.color;
                    return OUT;
                }
            #endif

            #if !defined(_GHIBLI_FOLIAGE_FIREFLY)
                float bladeSpan01;
                float gustCrest01;
                float2 partDirXZ;
                float partAmount01;
                float3 posWS = ApplyGhibliCoherentFoliageWindEx(
                    IN.positionOS.xyz,
                    IN.normalOS,
                    IN.uv,
                    IN.pivotHeight,
                    bladeSpan01,
                    gustCrest01,
                    partDirXZ,
                    partAmount01);
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);
            #if defined(_GHIBLI_FOLIAGE_GRASS) || defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                {
            #elif !defined(_GHIBLI_FOLIAGE_TREE)
                if (_IsGroundFoliage > 0.5 || _IsWildflower > 0.5)
                {
            #endif
            #if !defined(_GHIBLI_FOLIAGE_TREE)
                    // Ground-normal shading transfer (86% upward + terrain slope, zero flat ribbon faceting!)
                    float3 transferredUp = normalize(lerp(normWS, float3(0.0, 1.0, 0.0), 0.72));
                    float2 wDir = GhibliResolveWindDir();
                    float3 combedNormal = normalize(float3(-wDir.x * 0.24, 0.97, -wDir.y * 0.24));
                    normWS = normalize(lerp(transferredUp, combedNormal, (0.18 + 0.42 * gustCrest01) * bladeSpan01));
                    if (partAmount01 > 0.005)
                    {
                        float3 partedNormal = normalize(float3(partDirXZ.x * 0.38, 0.925, partDirXZ.y * 0.38));
                        normWS = normalize(lerp(normWS, partedNormal, partAmount01 * bladeSpan01 * 0.72));
                    }
                }
            #endif

                OUT.positionWS = posWS;
                OUT.positionCS = TransformWorldToHClip(posWS);
                OUT.normalWS = normWS;
                OUT.metaUV = IN.uv;
                OUT.windMeta = float3(bladeSpan01, gustCrest01, partAmount01);
                OUT.bakedTint = IN.bakedTint;
                OUT.vcol = IN.color;
                return OUT;
            #endif
            }

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                float4 instTint = (_UseBakedChunkPivot > 0.5) ? float4(IN.bakedTint, 1.0) : GHIBLI_GET_BASE_COLOR();

                // 0. Nocturnal Spirit Firefly Bioluminescent Halo + Warm Ivory-Chartreuse Core (HDR -> URP Bloom!)
            #if defined(_GHIBLI_FOLIAGE_FIREFLY)
                {
            #elif !defined(_GHIBLI_FOLIAGE_TREE) && !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                if (_IsFirefly > 0.5)
                {
            #endif
            #if defined(_GHIBLI_FOLIAGE_FIREFLY) || (!defined(_GHIBLI_FOLIAGE_TREE) && !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER))
                    float r = length(IN.metaUV);
                    clip(0.995 - r);

                    float pulse = IN.normalWS.x;
                    float vis = saturate(IN.normalWS.y);
                    float core = exp(-r * r * 24.0);
                    float halo = pow(max(1.0 - r, 0.0001), 2.35);

                    half3 hotCore  = half3(0.9900h, 0.8800h, 0.2200h); // #FEEE6A Spirited Away lantern/firefly core
                    half3 moteAura = lerp((half3)instTint.rgb, half3(0.9050h, 0.5330h, 0.2750h), 0.35h); // warm #F4C18F halation aura
                    half3 glowRgb  = (hotCore * (half)(core * 2.65) + moteAura * (half)(halo * 1.35)) * (half)(0.58 + 0.65 * pulse);
                    half glowAlpha = (half)saturate((core + halo * 0.86) * vis);
                    return half4(glowRgb, glowAlpha);
                }
            #endif

            #if !defined(_GHIBLI_FOLIAGE_FIREFLY)
                // Convert sRGB vertex color (from GhibliMeshBuilder.Hex) into true Linear space!
                half3 rawVertLinear = GhibliSRGB3(IN.vcol.rgb);
            #if defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                half3 vcolLinear = rawVertLinear;
            #elif defined(_GHIBLI_FOLIAGE_TREE) || defined(_GHIBLI_FOLIAGE_GRASS)
                half3 vcolLinear = rawVertLinear * (half3)instTint.rgb;
            #else
                half3 vcolLinear = (_IsWildflower > 0.5) ? rawVertLinear : (rawVertLinear * (half3)instTint.rgb);
            #endif
                float contactAO = saturate(IN.vcol.a);
                float rimWeight = saturate(IN.metaUV.x);
                float bladeSpan01 = saturate(IN.windMeta.x);
                float gustCrest01 = saturate(IN.windMeta.y);
                float partAmount01 = saturate(IN.windMeta.z);
                float3 nWS = normalize(IN.normalWS);

                float4 shadowCoord = TransformWorldToShadowCoord(IN.positionWS);
                half shadowAtten = MainLightRealtimeShadow(shadowCoord);

                // Wildflower Blossom Corolla Petals & Stamen Buttons (stems have rimWeight < 0.74 and stay meadow green!)
            #if defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                if (rimWeight >= 0.74)
            #elif !defined(_GHIBLI_FOLIAGE_TREE) && !defined(_GHIBLI_FOLIAGE_GRASS)
                if (_IsWildflower > 0.5 && rimWeight >= 0.74)
            #endif
            #if defined(_GHIBLI_FOLIAGE_WILDFLOWER) || (!defined(_GHIBLI_FOLIAGE_TREE) && !defined(_GHIBLI_FOLIAGE_GRASS))
                {
                    half3 petalAlbedo = (rimWeight >= 0.85)
                        ? (rawVertLinear * (half3)instTint.rgb)
                        : rawVertLinear; // golden-amber pollen disk center

                    float3 sunDir = GhibliResolveSunDir();
                    half3 sunCol = GhibliResolveSunColor();
                    float dayF = GhibliSafeDayFactor();
                    float overcast = saturate(_FreeGuyAtmosphereExtra.z);
                    float cloudAtten = SampleTravelingCloudShadow(IN.positionWS.xz, _FreeGuyTime);
                    float effShadow = saturate((float)shadowAtten) * cloudAtten;

                    // Luminous upward poster-color blossom shading (never muddy on petal undersides!)
                    float petalSun = (0.38 + 0.62 * saturate(dot(nWS, sunDir) * 0.5 + 0.5)) * lerp(0.45, 1.0, effShadow);
                    half3 skyWrap = lerp(GhibliResolveSkyHorizon(), GhibliResolveSkyZenith(), 0.28h);
                    half3 litPetal = petalAlbedo * (
                        lerp(sunCol, half3(1.0h, 0.98h, 0.94h), 0.30h) * (half)(petalSun * lerp(0.18, 0.92, dayF) * lerp(1.0, 0.55, overcast))
                        + skyWrap * (half)lerp(0.32, 0.48, dayF));

                    // Soft jewel-like translucent petal rim glow in afternoon / sunset light (kisses 1.05-1.18 HDR!)
                    float sunVisPetal = dayF * smoothstep(0.12, 0.35, dayF) * (1.0 - overcast * 0.6);
                    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float backGlow = pow(max(saturate(dot(viewDir, -sunDir)), 0.0001), 2.0) * sunVisPetal;
                    float petalEdge = pow(max(1.0 - abs(dot(nWS, viewDir)), 0.0001), 2.2) * sunVisPetal;
                    litPetal += petalAlbedo * lerp(sunCol, half3(0.982h, 0.847h, 0.503h), 0.35h)
                        * (half)((backGlow * 0.44 + petalEdge * 0.16) + gustCrest01 * 0.14 * sunVisPetal * effShadow);
                    litPetal += EvaluateGhibliAdditionalLights(petalAlbedo, nWS, IN.positionWS);

                    litPetal = SoftGouacheHighlightRollOff(litPetal);
                    litPetal = ApplyGhibliAerialPerspective(litPetal, IN.positionWS);
                    return half4(litPetal, 1.0h);
                }
            #endif

                // Rigid bark trunks & mossy karst boulders (metaUV.x == 0, non-grass):
                // Close-up (< 18m) vertical ochre bark furrows (#584823) + mossy sage lichen streaks (#83B67C / #4A6A47)!
            #if defined(_GHIBLI_FOLIAGE_TREE)
                if (rimWeight <= 0.015)
                {
                    half3 barkCol = vcolLinear * (half)lerp(0.64, 1.04, contactAO);
                    float barkCamDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float barkCloseFade = 1.0 - smoothstep(6.0, 18.0, barkCamDist);
                    if (barkCloseFade > 0.004 && GhibliEffectiveQuality() >= 0.5)
                    {
                        float trunkAz = atan2(nWS.z, nWS.x) * 2.2 + (IN.positionWS.x + IN.positionWS.z) * 1.45;
                        float barkWarp = GhibliFbm4(float2(trunkAz * 0.65, IN.positionWS.y * 0.45 + 3.1));
                        float furrow   = GhibliBrushGrain(float2(trunkAz * 2.8 + barkWarp * 1.6, IN.positionWS.y * 0.85));
                        float deepBarkCrack = 1.0 - smoothstep(0.22, 0.54, furrow * 0.65 + barkWarp * 0.35);
                        half3 warmOchreBark = half3(0.098h, 0.065h, 0.017h); // #584823 warm ochre bark crevice
                        half3 barkRidge     = barkCol * half3(1.16h, 1.10h, 0.98h);
                        half3 craftedBark   = lerp(barkRidge, lerp(barkCol * 0.52h, warmOchreBark, 0.55h), (half)(deepBarkCrack * 0.72));

                        // Upward & north/shaded painterly moss & pale sage lichen streaks (#83B67C / #4A6A47)
                        float lichenNoise = GhibliFbm4(float2(trunkAz * 1.35 + 4.7, IN.positionWS.y * 0.72 - 2.3));
                        float mossMask = smoothstep(0.54, 0.80, lichenNoise) * (0.45 + 0.55 * saturate(-nWS.z * 0.5 + 0.5 + nWS.y * 0.4)) * (1.0 - deepBarkCrack * 0.5);
                        half3 mossStreakCol = lerp(half3(0.068h, 0.144h, 0.063h), half3(0.227h, 0.468h, 0.202h), (half)furrow);
                        craftedBark = lerp(craftedBark, mossStreakCol, (half)(mossMask * 0.56));

                        barkCol = lerp(barkCol, craftedBark, (half)barkCloseFade);
                        float barkRelief = (furrow - 0.5) * 0.09 * barkCloseFade;
                        nWS = normalize(nWS + float3(-nWS.z * barkRelief, 0.0, nWS.x * barkRelief));
                    }
                    half3 litBark = EvaluateGhibliGouacheLighting(barkCol, nWS, IN.positionWS, shadowAtten, 0.52h, 0.09h);
                    litBark += EvaluateGhibliAdditionalLights(barkCol, nWS, IN.positionWS);
                    litBark = ApplyGhibliAerialPerspective(litBark, IN.positionWS);
                    return half4(litBark, 1.0h);
                }
            #elif !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                bool isGroundFoliage = (_IsGroundFoliage > 0.5) || (_IsWildflower > 0.5);
                if (rimWeight <= 0.015 && !isGroundFoliage)
                {
                    half3 barkCol = vcolLinear * (half)lerp(0.64, 1.04, contactAO);
                    float barkCamDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float barkCloseFade = 1.0 - smoothstep(6.0, 18.0, barkCamDist);
                    if (barkCloseFade > 0.004 && GhibliEffectiveQuality() >= 0.5)
                    {
                        float trunkAz = atan2(nWS.z, nWS.x) * 2.2 + (IN.positionWS.x + IN.positionWS.z) * 1.45;
                        float barkWarp = GhibliFbm4(float2(trunkAz * 0.65, IN.positionWS.y * 0.45 + 3.1));
                        float furrow   = GhibliBrushGrain(float2(trunkAz * 2.8 + barkWarp * 1.6, IN.positionWS.y * 0.85));
                        float deepBarkCrack = 1.0 - smoothstep(0.22, 0.54, furrow * 0.65 + barkWarp * 0.35);
                        half3 warmOchreBark = half3(0.098h, 0.065h, 0.017h);
                        half3 barkRidge     = barkCol * half3(1.16h, 1.10h, 0.98h);
                        half3 craftedBark   = lerp(barkRidge, lerp(barkCol * 0.52h, warmOchreBark, 0.55h), (half)(deepBarkCrack * 0.72));

                        float lichenNoise = GhibliFbm4(float2(trunkAz * 1.35 + 4.7, IN.positionWS.y * 0.72 - 2.3));
                        float mossMask = smoothstep(0.54, 0.80, lichenNoise) * (0.45 + 0.55 * saturate(-nWS.z * 0.5 + 0.5 + nWS.y * 0.4)) * (1.0 - deepBarkCrack * 0.5);
                        half3 mossStreakCol = lerp(half3(0.068h, 0.144h, 0.063h), half3(0.227h, 0.468h, 0.202h), (half)furrow);
                        craftedBark = lerp(craftedBark, mossStreakCol, (half)(mossMask * 0.56));

                        barkCol = lerp(barkCol, craftedBark, (half)barkCloseFade);
                        float barkRelief = (furrow - 0.5) * 0.09 * barkCloseFade;
                        nWS = normalize(nWS + float3(-nWS.z * barkRelief, 0.0, nWS.x * barkRelief));
                    }
                    half3 litBark = EvaluateGhibliGouacheLighting(barkCol, nWS, IN.positionWS, shadowAtten, 0.52h, 0.09h);
                    litBark += EvaluateGhibliAdditionalLights(barkCol, nWS, IN.positionWS);
                    litBark = ApplyGhibliAerialPerspective(litBark, IN.positionWS);
                    return half4(litBark, 1.0h);
                }
            #endif

                // Kazuo Oga "The Wind Rises" Ground-Normal-Transferred Fibrous Meadow Grass, Stems & Ferns:
                // Shades with transferred terrain/upward normal (zero flat polygon faceting, zero plastic specular!)
                // and exact #74 Table 1C root-to-tip gradient (#436D47 -> #74BD52/#84C763 -> #B9DE84/#E9E090)!
            #if defined(_GHIBLI_FOLIAGE_GRASS) || defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                {
            #elif !defined(_GHIBLI_FOLIAGE_TREE)
                if (isGroundFoliage)
                {
            #endif
            #if !defined(_GHIBLI_FOLIAGE_TREE)
                    float3 terrainUpN = normalize(lerp(nWS, float3(0.0, 1.0, 0.0), 0.62));
                    float macroPatch = GhibliFbm2D(IN.positionWS.xz * 0.0105);
                    float brushDab   = GhibliBrushGrain(IN.positionWS.xz * 0.42 + float2(IN.positionWS.y * 0.18, -IN.positionWS.y * 0.14));

                    // Root-to-tip fibrous Kazuo Oga gouache blade pigment harmonized 1:1 with GhibliTerrain.shader
                    half3 deepRootTeal  = half3(0.0060h, 0.0170h, 0.0160h); // #122322 cool deep root shadow
                    half3 rootViridian  = GhibliWindRisesRootViridian();    // #436D47
                    half3 troughEmerald = GhibliWindRisesTroughEmerald();   // #538B4C
                    half3 springBody    = lerp(GhibliWindRisesMidMeadow(), GhibliWindRisesLushMeadow(), (half)saturate(0.35 + macroPatch * 0.65));
                    half3 sunlitTipCol  = lerp(GhibliWindRisesGustCrest(), GhibliWindRisesRimTip(), 0.36h); // #B9DE84 -> #E9E090

                    float rootT = smoothstep(0.0, 0.34, bladeSpan01);
                    float tipT  = smoothstep(0.42, 0.98, bladeSpan01);
                    half3 gradCol = lerp(lerp(deepRootTeal, rootViridian, 0.68h), lerp(troughEmerald, springBody, (half)rootT), (half)smoothstep(0.0, 0.52, bladeSpan01));
                    gradCol = lerp(gradCol, sunlitTipCol, (half)(tipT * 0.72));

                    // Close-up (< 14m) longitudinal grass-blade fiber striation & subtle dry-brush gouache tooth
                    float grassCamDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float fiberFade = 1.0 - smoothstep(4.0, 14.0, grassCamDist);
                    float bladeFiber = 0.5;
                    if (fiberFade > 0.005)
                    {
                        bladeFiber = GhibliBrushGrain(float2(IN.metaUV.y * 14.0 + IN.positionWS.x * 2.4, bladeSpan01 * 5.2 + IN.positionWS.z * 1.8));
                    }

                    // Blend baked vertex stroke variation & per-instance meadow tint seamlessly
                    half3 grassAlbedo = lerp(vcolLinear, gradCol * (half3)instTint.rgb, 0.58h);
                    grassAlbedo *= (half)(0.92 + 0.16 * lerp(brushDab, bladeFiber, fiberFade * 0.55)) * (half)lerp(0.76, 1.04, contactAO);

                    // Evaluate exact same gouache hillside lighting as GhibliTerrain.shader for zero color seam!
                    float cloudAttenG;
                    half3 litGrass = EvaluateGhibliGouacheLightingEx(grassAlbedo, terrainUpN, IN.positionWS, shadowAtten, 0.22h, 0.05h, cloudAttenG);
                    litGrass += EvaluateGhibliAdditionalLights(grassAlbedo, terrainUpN, IN.positionWS);

                    float3 sunDirG = GhibliResolveSunDir();
                    float dayFG = GhibliSafeDayFactor();
                    float overcastG = saturate(_FreeGuyAtmosphereExtra.z);
                    float effShadowG = saturate((float)shadowAtten) * cloudAttenG;
                    float goldenMaskG = saturate(1.0 - abs(dayFG - 0.63) * 3.0) * (1.0 - overcastG * 0.72);

                    // Sweeping Kazuo Oga Wind-Crest Sheen (#B9DE84 -> #E9E090) + backlit golden blade tips
                    float sunVisGrass = dayFG * smoothstep(0.12, 0.35, dayFG) * (1.0 - overcastG * 0.65);
                    half3 crestPigment = lerp(GhibliWindRisesGustCrest(), GhibliWindRisesRimTip(), (half)(0.38 + 0.52 * gustCrest01));
                    crestPigment = lerp(crestPigment, half3(0.982h, 0.760h, 0.240h), (half)(goldenMaskG * 0.42));

                    float tipWeight = smoothstep(0.16, 0.94, bladeSpan01);
                    float crestSheen = max(gustCrest01 * 0.42, partAmount01 * 0.26) * tipWeight * sunVisGrass * lerp(0.36, 1.0, effShadowG);
                    litGrass = lerp(litGrass, max(litGrass, crestPigment * (half)lerp(0.58, 1.06, dayFG)), (half)crestSheen);

                    // Luminous golden backlit blade tips (kisses 1.04-1.16 HDR when looking toward sun, zero plastic spec!)
                    float3 viewDirG = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float backRim = pow(max(saturate(dot(viewDirG, -sunDirG)), 0.0001), 2.1) * tipWeight * sunVisGrass * lerp(0.35, 1.0, effShadowG);
                    litGrass += crestPigment * (half)(backRim * (0.38 + 0.16 * fiberFade));

                    litGrass = SoftGouacheHighlightRollOff(litGrass);
                    litGrass = ApplyGhibliAerialPerspective(litGrass, IN.positionWS);
                    return half4(litGrass, 1.0h);
                }
            #endif

            #if !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                // Painterly Kazuo Oga Normal-Transferred Canopy Shading (Zero Plastic Specular!):
                // 1. Multi-scale bristle-dab leaf cluster breakup (< 18m close-up painted leaf clusters!)
                float treeCamDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float leafCloseFade = 1.0 - smoothstep(6.0, 18.0, treeCamDist);
                float leafCluster = GhibliFbm4(IN.positionWS.xz * 0.56 + float2(IN.positionWS.y * 0.62, -IN.positionWS.y * 0.34));
                float leafBrush   = GhibliBrushGrain(IN.positionWS.xz * 0.94 + float2(-IN.positionWS.y * 0.52, IN.positionWS.y * 0.38));
                float closeLeafDab = lerp(0.5, GhibliCloseUpPaperTooth(IN.positionWS.xz * 1.4, IN.positionWS.y * 1.4, treeCamDist), leafCloseFade);
                float dabStep     = smoothstep(0.28, 0.72, leafCluster * 0.58 + leafBrush * 0.24 + closeLeafDab * 0.18);

                // Detect flowering Hoa Ban blossom material (pink/warm _BacklitColor where R > G)
                bool isBlossom = (_BacklitColor.r > _BacklitColor.g * 1.04);
                // Exact #74 Table 1C Studio Ghibli Canopy Palette:
                //   Sunlit Leaf Tip #B9DE84, Backlit SSS #E9E090, Mid Viridian #436D47, Deep Teal Shadow #122322
                half3 colSunlitRim     = isBlossom ? half3(1.0000h, 0.8830h, 0.9352h) : half3(0.4850h, 0.7300h, 0.2310h); // #B9DE84
                half3 colMidViridian   = isBlossom ? half3(0.6800h, 0.4400h, 0.5600h) : half3(0.0560h, 0.1530h, 0.0630h); // #436D47
                half3 colUndersideTeal = isBlossom ? half3(0.2273h, 0.1602h, 0.3942h) : half3(0.0140h, 0.0700h, 0.0670h); // #204B49
                half3 colInteriorAO    = isBlossom ? half3(0.2400h, 0.0950h, 0.2100h) : half3(0.0060h, 0.0170h, 0.0160h); // #122322 deep teal

                float3 sunDir = GhibliResolveSunDir();
                half3 sunCol = GhibliResolveSunColor();
                float dayF = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);
                float goldenHourMask = saturate(1.0 - abs(dayF - 0.63) * 3.0) * (1.0 - overcast * 0.72);
                float sunlitDayCurve = lerp(dayF, pow(max(dayF, 0.0001), 0.62), 0.74);

                half3 canopyAlbedo = lerp(vcolLinear, lerp(vcolLinear, colMidViridian, 0.36h), (half)(1.0 - dabStep * 0.65));
                canopyAlbedo *= (half)(0.86 + 0.28 * dabStep);

                // Sunlit #B9DE84 crown leaf tips + cool viridian-teal undersides (#204B49 / #122322)
                half3 warmTipTarget = lerp(colSunlitRim, half3(0.9246h, 0.7100h, 0.2200h), (half)(goldenHourMask * 0.45));
                float topSun = smoothstep(-0.08, 0.72, nWS.y);
                canopyAlbedo = lerp(
                    canopyAlbedo,
                    lerp(canopyAlbedo, warmTipTarget, 0.52h),
                    (half)(topSun * contactAO * (0.55 + 0.35 * dabStep)));

                float underBelly = smoothstep(0.22, -0.56, nWS.y);
                canopyAlbedo = lerp(canopyAlbedo, lerp(canopyAlbedo, colUndersideTeal, 0.58h), (half)(underBelly * 0.64));
                canopyAlbedo = lerp(colInteriorAO, canopyAlbedo, (half)smoothstep(0.16, 0.92, contactAO));

                float wetness = saturate(_FreeGuyWetness);
                canopyAlbedo *= (half)lerp(1.0, 0.84, wetness * 0.65);

                // 2. Kazuo Oga Crown Cel-Gouache Golden Sun + Missing Warm Peach-Apricot Shadow Terminator + Cool Teal Shadow Wrap
                float cloudAtten = SampleTravelingCloudShadow(IN.positionWS.xz, _FreeGuyTime);
                float staticSh = SampleGhibliStaticShadow(IN.positionWS, nWS);
                float combinedSh = min(saturate((float)shadowAtten), staticSh);
                float effShadow = combinedSh * cloudAtten;

                float ndl = dot(nWS, sunDir);
                float rustleSunMod = sin(_FreeGuyTime * 4.6 + IN.metaUV.y * 19.0 + dot(IN.positionWS.xz, float2(1.28, -1.04))) * 0.05 * gustCrest01;
                float crownSunBand = smoothstep(-0.06, 0.52, ndl + (dabStep - 0.5) * 0.16 + rustleSunMod) * effShadow;
                half sunScale = (half)(lerp(0.18, 1.04, sunlitDayCurve) * (1.0 + 0.20 * goldenHourMask) * lerp(1.0, 0.48, overcast));
                half3 directSun = canopyAlbedo * lerp(sunCol, warmTipTarget, 0.26h) * (half)crownSunBand * sunScale;

                // Warm Peach-Apricot / Gold Halftone Shadow Terminator along crown form & cast-shadow penumbra!
                float crownFormTerm = smoothstep(-0.20, 0.04, ndl) * (1.0 - smoothstep(0.06, 0.36, ndl)) * effShadow;
                float crownCastPen  = smoothstep(0.08, 0.45, combinedSh) * (1.0 - smoothstep(0.50, 0.92, combinedSh)) * saturate(ndl + 0.18);
                float crownTermMask = saturate(crownFormTerm + crownCastPen * 0.65) * (0.72 + 0.48 * dabStep) * sunlitDayCurve * (1.0 - overcast * 0.70);
                half3 crownPeachPigment = isBlossom
                    ? half3(0.980h, 0.560h, 0.420h)
                    : lerp(half3(0.940h, 0.480h, 0.165h), half3(0.985h, 0.580h, 0.205h), (half)goldenHourMask);
                half3 crownWarmTerminator = crownPeachPigment * (half3(0.035h, 0.030h, 0.015h) + canopyAlbedo * 0.88h)
                    * (half)(crownTermMask * (0.34 + 0.16 * goldenHourMask));

                // Crisp cerulean-cobalt & deep forest-teal sky hemisphere + warm sunlit meadow ground-bounce (rich contrast, zero milky lift!)
                half3 skyFill = lerp(colUndersideTeal, lerp(GhibliResolveSkyZenith(), GhibliResolveSkyHorizon(), 0.42h), 0.52h);
                half3 warmMeadowBounce = lerp(half3(0.095h, 0.310h, 0.090h), half3(0.842h, 0.523h, 0.165h), (half)(0.35 + 0.45 * goldenHourMask));
                float upHemisphere = saturate(nWS.y * 0.5 + 0.5);
                half3 ambFill = canopyAlbedo * lerp(warmMeadowBounce * 0.72h, skyFill, (half)upHemisphere) * (half)lerp(0.24, 0.42, sunlitDayCurve);

                float shadeMask = saturate(1.0 - crownSunBand);
                half3 coolShadowWrap = lerp(colInteriorAO, skyFill, 0.58h) * (half3(0.008h, 0.018h, 0.024h) + canopyAlbedo * 0.86h) * (half)(shadeMask * lerp(0.12, 0.22, sunlitDayCurve));

                half3 lit = directSun + crownWarmTerminator + ambFill + coolShadowWrap;
                lit += EvaluateGhibliAdditionalLights(canopyAlbedo, nWS, IN.positionWS);

                // 3. Luminous Backlit Leaf SSS Glow (#E9E090 / #B9DE84 when looking toward sun — kisses 1.05-1.20 HDR!)
                float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float backScatter = pow(max(saturate(dot(viewDir, -sunDir)), 0.0001), 1.9);
                float grazRim = pow(max(1.0 - abs(dot(nWS, viewDir)), 0.0001), 2.1) * saturate(ndl * 0.55 + 0.45);
                float closeVeinBoost = 1.0 + 0.28 * leafCloseFade * dabStep;
                float sssMask = (backScatter * (0.44 + 0.56 * rimWeight) + grazRim * 0.30 * rimWeight)
                    * sunlitDayCurve * (1.0 - overcast * 0.65) * (0.42 + 0.58 * contactAO) * lerp(0.38, 1.0, effShadow);

                float leafWave = 0.5 + 0.5 * sin(_FreeGuyTime * 4.9 + IN.metaUV.y * 23.0 + dot(IN.positionWS.xz, float2(1.42, -1.18)));
                float sssShimmer = 0.84 + (0.28 + 0.26 * gustCrest01) * leafWave;
                half3 ghibliBacklitGold = isBlossom
                    ? half3(1.0000h, 0.8900h, 0.9200h)
                    : lerp(half3(0.4850h, 0.7300h, 0.2310h), half3(0.8150h, 0.7450h, 0.2790h), (half)saturate(backScatter * 1.1 + 0.35)); // #B9DE84 -> #E9E090
                half3 sssPigment = lerp(ghibliBacklitGold, half3(0.9820h, 0.7800h, 0.2800h), (half)(goldenHourMask * 0.42));
                lit += sssPigment * (half)(sssMask * sssShimmer * closeVeinBoost * (isBlossom ? 0.36 : 0.58));

                float lightning = saturate(_FreeGuyAtmosphereExtra.y);
                lit += canopyAlbedo * half3(0.4281h, 0.5789h, 0.9141h) * (half)(lightning * 0.32 * upHemisphere);

                lit = SoftGouacheHighlightRollOff(lit);
                lit = ApplyGhibliAerialPerspective(lit, IN.positionWS);
                return half4(lit, 1.0h);
            #endif
            #endif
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
            Cull [_CullMode]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex ShadowVert
            #pragma fragment ShadowFrag
            #pragma multi_compile_instancing
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW
            #pragma shader_feature_local _ _GHIBLI_FOLIAGE_TREE _GHIBLI_FOLIAGE_GRASS _GHIBLI_FOLIAGE_WILDFLOWER _GHIBLI_FOLIAGE_FIREFLY

            float3 _LightDirection;
            float3 _LightPosition;

            struct Attributes
            {
                float4 positionOS  : POSITION;
                float3 normalOS    : NORMAL;
                float2 uv          : TEXCOORD0;
                float4 pivotHeight : TEXCOORD1;
                float3 bakedTint   : TEXCOORD2;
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

            #if defined(_GHIBLI_FOLIAGE_FIREFLY) || defined(_GHIBLI_FOLIAGE_GRASS) || defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                OUT.positionCS = float4(0.0, 0.0, 0.0, 0.0);
                return OUT;
            #else
                if (_IsFirefly > 0.5 || _IsGroundFoliage > 0.5)
                {
                    OUT.positionCS = float4(0.0, 0.0, 0.0, 0.0);
                    return OUT;
                }

                // Lightweight 1-sine wind approximation in ShadowCaster (skips 4-interactor parting & multi-wave gust math)
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float flutterWeight = saturate(IN.uv.x);
                if (_SwayAmplitude > 0.0005 && flutterWeight > 0.001)
                {
                    float localY = (_UseBakedChunkPivot > 0.5) ? IN.pivotHeight.z : IN.positionOS.y;
                    float swayMask = flutterWeight * smoothstep(0.08, 5.8, max(0.0, localY));
                    float2 windDir = GhibliResolveWindDir();
                    float windStr = GhibliResolveWindStrength();
                    float simpleWave = (0.55 + 0.45 * sin(dot(posWS.xz, windDir) * 0.038 - _FreeGuyTime * 1.65)) * windStr;
                    posWS.xz += windDir * (simpleWave * _SwayAmplitude * swayMask);
                }
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);
            #if _CASTING_PUNCTUAL_LIGHT_SHADOW
                float3 lightDirWS = normalize(_LightPosition - posWS);
            #else
                float3 lightDirWS = _LightDirection;
            #endif
                float4 posCS = TransformWorldToHClip(ApplyShadowBias(posWS, normWS, lightDirWS));
                OUT.positionCS = ApplyShadowClamping(posCS);
                return OUT;
            #endif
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
            Cull [_CullMode]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex DepthVert
            #pragma fragment DepthFrag
            #pragma multi_compile_instancing

            struct Attributes
            {
                float4 positionOS  : POSITION;
                float3 normalOS    : NORMAL;
                float2 uv          : TEXCOORD0;
                float4 pivotHeight : TEXCOORD1;
                float3 bakedTint   : TEXCOORD2;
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
                if (_IsFirefly > 0.5)
                {
                    OUT.positionCS = float4(0.0, 0.0, 0.0, 0.0);
                    return OUT;
                }
                float3 posWS = ApplyGhibliCoherentFoliageWind(IN.positionOS.xyz, IN.normalOS, IN.uv, IN.pivotHeight);
                OUT.positionCS = TransformWorldToHClip(posWS);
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
