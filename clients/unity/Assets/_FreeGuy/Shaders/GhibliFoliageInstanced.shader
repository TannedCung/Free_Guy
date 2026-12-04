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

                    half3 hotCore  = half3(1.0000h, 0.9825h, 0.6462h);
                    half3 moteAura = (half3)instTint.rgb;
                    half3 glowRgb  = (hotCore * (half)(core * 2.55) + moteAura * (half)(halo * 1.25)) * (half)(0.55 + 0.65 * pulse);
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

                    // Soft translucent petal rim glow in afternoon / sunset light + gentle wind-crest shimmer
                    float sunVisPetal = dayF * smoothstep(0.12, 0.35, dayF) * (1.0 - overcast * 0.6);
                    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float backGlow = pow(max(saturate(dot(viewDir, -sunDir)), 0.0001), 2.0) * sunVisPetal;
                    litPetal += petalAlbedo * sunCol * (half)((backGlow * 0.34) + gustCrest01 * 0.12 * sunVisPetal * effShadow);

                    litPetal = SoftGouacheHighlightRollOff(litPetal);
                    litPetal = ApplyGhibliAerialPerspective(litPetal, IN.positionWS);
                    return half4(litPetal, 1.0h);
                }
            #endif

                // Rigid bark trunks & mossy karst boulders (metaUV.x == 0, non-grass) use standard gouache shading
            #if defined(_GHIBLI_FOLIAGE_TREE)
                if (rimWeight <= 0.015)
                {
                    half3 barkCol = vcolLinear * (half)lerp(0.62, 1.04, contactAO);
                    half3 litBark = EvaluateGhibliGouacheLighting(barkCol, nWS, IN.positionWS, shadowAtten, 0.52h, 0.09h);
                    litBark = ApplyGhibliAerialPerspective(litBark, IN.positionWS);
                    return half4(litBark, 1.0h);
                }
            #elif !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                bool isGroundFoliage = (_IsGroundFoliage > 0.5) || (_IsWildflower > 0.5);
                if (rimWeight <= 0.015 && !isGroundFoliage)
                {
                    half3 barkCol = vcolLinear * (half)lerp(0.62, 1.04, contactAO);
                    half3 litBark = EvaluateGhibliGouacheLighting(barkCol, nWS, IN.positionWS, shadowAtten, 0.52h, 0.09h);
                    litBark = ApplyGhibliAerialPerspective(litBark, IN.positionWS);
                    return half4(litBark, 1.0h);
                }
            #endif

                // Kazuo Oga "The Wind Rises" Ground-Normal-Transferred Meadow Grass, Stems & Ferns:
                // Shades with transferred terrain/upward normal (zero flat polygon faceting!) and exact
                // #356f30 -> #68b041 -> #b4e362 / #ace05e / #c6eb75 gradient matched 1:1 to GhibliTerrain.shader!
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

                    // Root-to-tip Kazuo Oga gouache blade pigment harmonized with hillside turf below
                    half3 rootViridian  = GhibliWindRisesRootViridian();  // #356f30
                    half3 troughEmerald = GhibliWindRisesTroughEmerald(); // #448537
                    half3 springBody    = lerp(GhibliWindRisesMidMeadow(), GhibliWindRisesLushMeadow(), (half)saturate(0.35 + macroPatch * 0.65));
                    half3 sunlitTipCol  = lerp(GhibliWindRisesGustCrest(), GhibliWindRisesRimTip(), 0.42h); // #b4e362

                    float rootT = smoothstep(0.0, 0.34, bladeSpan01);
                    float tipT  = smoothstep(0.42, 0.98, bladeSpan01);
                    half3 gradCol = lerp(rootViridian, lerp(troughEmerald, springBody, (half)rootT), (half)smoothstep(0.0, 0.55, bladeSpan01));
                    gradCol = lerp(gradCol, sunlitTipCol, (half)(tipT * 0.72));

                    // Blend baked vertex stroke variation & per-instance meadow tint seamlessly
                    half3 grassAlbedo = lerp(vcolLinear, gradCol * (half3)instTint.rgb, 0.56h);
                    grassAlbedo *= (half)(0.94 + 0.12 * brushDab) * (half)lerp(0.80, 1.04, contactAO);

                    // Evaluate exact same gouache hillside lighting as GhibliTerrain.shader for zero color seam!
                    // Reuse cloudAttenG returned by EvaluateGhibliGouacheLightingEx to avoid duplicate SampleTravelingCloudShadow call!
                    float cloudAttenG;
                    half3 litGrass = EvaluateGhibliGouacheLightingEx(grassAlbedo, terrainUpN, IN.positionWS, shadowAtten, 0.22h, 0.05h, cloudAttenG);

                    float3 sunDirG = GhibliResolveSunDir();
                    float dayFG = GhibliSafeDayFactor();
                    float overcastG = saturate(_FreeGuyAtmosphereExtra.z);
                    float effShadowG = saturate((float)shadowAtten) * cloudAttenG;
                    float goldenMaskG = saturate(1.0 - abs(dayFG - 0.63) * 3.0) * (1.0 - overcastG * 0.72);

                    // Sweeping Kazuo Oga Wind-Crest Sheen (#ace05e -> #c6eb75) + backlit grazing rim translucency
                    float sunVisGrass = dayFG * smoothstep(0.12, 0.35, dayFG) * (1.0 - overcastG * 0.65);
                    half3 crestPigment = lerp(GhibliWindRisesGustCrest(), GhibliWindRisesRimTip(), (half)(0.35 + 0.55 * gustCrest01));
                    crestPigment = lerp(crestPigment, half3(0.9673h, 0.7268h, 0.1684h), (half)(goldenMaskG * 0.38));

                    float tipWeight = smoothstep(0.14, 0.92, bladeSpan01);
                    float crestSheen = max(gustCrest01 * 0.44, partAmount01 * 0.28) * tipWeight * sunVisGrass * lerp(0.36, 1.0, effShadowG);
                    litGrass = lerp(litGrass, max(litGrass, crestPigment * (half)lerp(0.58, 1.04, dayFG)), (half)crestSheen);

                    float3 viewDirG = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                    float backRim = pow(max(saturate(dot(viewDirG, -sunDirG)), 0.0001), 2.1) * tipWeight * sunVisGrass * lerp(0.35, 1.0, effShadowG);
                    litGrass += crestPigment * (half)(backRim * 0.30);

                    litGrass = SoftGouacheHighlightRollOff(litGrass);
                    litGrass = ApplyGhibliAerialPerspective(litGrass, IN.positionWS);
                    return half4(litGrass, 1.0h);
                }
            #endif

            #if !defined(_GHIBLI_FOLIAGE_GRASS) && !defined(_GHIBLI_FOLIAGE_WILDFLOWER)
                // Painterly Kazuo Oga Normal-Transferred Canopy Shading:
                // 1. Bristle-dab leaf cluster breakup so spherical puffs read as hand-painted leaf dabs
                float leafCluster = GhibliFbm2D(IN.positionWS.xz * 0.56 + float2(IN.positionWS.y * 0.62, -IN.positionWS.y * 0.34));
                float leafBrush   = GhibliBrushGrain(IN.positionWS.xz * 0.94 + float2(-IN.positionWS.y * 0.52, IN.positionWS.y * 0.38));
                float dabStep     = smoothstep(0.32, 0.68, leafCluster + (leafBrush - 0.5) * 0.28);

                // Detect flowering Hoa Ban blossom material (pink/warm _BacklitColor where R > G)
                bool isBlossom = (_BacklitColor.r > _BacklitColor.g * 1.04);
                half3 colSunlitRim     = isBlossom ? half3(1.0000h, 0.8830h, 0.9352h) : half3(0.4884h, 0.7231h, 0.0962h); // #b8dc58
                half3 colUndersideTeal = isBlossom ? half3(0.2273h, 0.1602h, 0.3942h) : half3(0.0211h, 0.1635h, 0.1769h); // #2c7074
                half3 colInteriorAO    = isBlossom ? half3(0.2804h, 0.1115h, 0.2352h) : half3(0.0161h, 0.1303h, 0.1246h); // cool viridian AO

                float3 sunDir = GhibliResolveSunDir();
                half3 sunCol = GhibliResolveSunColor();
                float dayF = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);
                float goldenHourMask = saturate(1.0 - abs(dayF - 0.63) * 3.0) * (1.0 - overcast * 0.72);
                float sunlitDayCurve = lerp(dayF, pow(max(dayF, 0.0001), 0.66), 0.72);

                half3 canopyAlbedo = vcolLinear * (half)(0.90 + 0.22 * dabStep);

                // Sunlit #b8dc58 golden-chartreuse crown tips + cool viridian-teal undersides
                half3 warmTipTarget = lerp(colSunlitRim, half3(0.9246h, 0.6904h, 0.1483h), (half)(goldenHourMask * 0.42));
                float topSun = smoothstep(-0.08, 0.72, nWS.y);
                canopyAlbedo = lerp(
                    canopyAlbedo,
                    lerp(canopyAlbedo, warmTipTarget, 0.48h),
                    (half)(topSun * contactAO * (0.55 + 0.35 * dabStep)));

                float underBelly = smoothstep(0.22, -0.56, nWS.y);
                canopyAlbedo = lerp(canopyAlbedo, lerp(canopyAlbedo, colUndersideTeal, 0.54h), (half)(underBelly * 0.62));
                canopyAlbedo = lerp(colInteriorAO, canopyAlbedo, (half)smoothstep(0.18, 0.92, contactAO));

                float wetness = saturate(_FreeGuyWetness);
                canopyAlbedo *= (half)lerp(1.0, 0.84, wetness * 0.65);

                // 2. Crisp Kazuo Oga crown cel-gouache golden sun + cobalt-teal shadow wrap harmony
                float cloudAtten = SampleTravelingCloudShadow(IN.positionWS.xz, _FreeGuyTime);
                float effShadow = saturate((float)shadowAtten) * cloudAtten;

                float ndl = dot(nWS, sunDir);
                float rustleSunMod = sin(_FreeGuyTime * 4.6 + IN.metaUV.y * 19.0 + dot(IN.positionWS.xz, float2(1.28, -1.04))) * 0.05 * gustCrest01;
                float crownSunBand = smoothstep(-0.06, 0.52, ndl + (dabStep - 0.5) * 0.14 + rustleSunMod) * effShadow;
                half sunScale = (half)(lerp(0.16, 0.98, sunlitDayCurve) * lerp(1.0, 0.48, overcast));
                half3 directSun = canopyAlbedo * lerp(sunCol, warmTipTarget, 0.26h) * (half)crownSunBand * sunScale;

                // Generous cerulean-cobalt & viridian-teal sky hemisphere + warm sunlit meadow ground-bounce
                half3 skyFill = lerp(colUndersideTeal, lerp(GhibliResolveSkyZenith(), GhibliResolveSkyHorizon(), 0.40h), 0.50h);
                half3 warmMeadowBounce = lerp(half3(0.1089h, 0.3432h, 0.1024h), half3(0.8424h, 0.5233h, 0.1483h), (half)(0.35 + 0.45 * goldenHourMask));
                float upHemisphere = saturate(nWS.y * 0.5 + 0.5);
                half3 ambFill = canopyAlbedo * lerp(warmMeadowBounce * 0.78h, skyFill, (half)upHemisphere) * (half)lerp(0.32, 0.54, sunlitDayCurve);

                float shadeMask = saturate(1.0 - crownSunBand);
                half3 coolShadowWrap = skyFill * (half3(0.032h, 0.050h, 0.058h) + canopyAlbedo * 0.86h) * (half)(shadeMask * lerp(0.14, 0.28, sunlitDayCurve));

                half3 lit = directSun + ambFill + coolShadowWrap;

                // 3. Backlit warm Kazuo Oga chartreuse-gold subsurface scattering (#c2eb63) + overhead breeze leaf shimmer
                float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float backScatter = pow(max(saturate(dot(viewDir, -sunDir)), 0.0001), 2.1);
                float grazRim = pow(max(1.0 - abs(dot(nWS, viewDir)), 0.0001), 2.0) * saturate(ndl * 0.5 + 0.5);
                float sssMask = (backScatter * (0.38 + 0.62 * rimWeight) + grazRim * 0.28 * rimWeight)
                    * sunlitDayCurve * (1.0 - overcast * 0.65) * (0.42 + 0.58 * contactAO) * lerp(0.38, 1.0, effShadow);

                float leafWave = 0.5 + 0.5 * sin(_FreeGuyTime * 4.9 + IN.metaUV.y * 23.0 + dot(IN.positionWS.xz, float2(1.42, -1.18)));
                float sssShimmer = 0.84 + (0.28 + 0.26 * gustCrest01) * leafWave;
                half3 sssPigment = lerp((half3)_BacklitColor.rgb, half3(0.9673h, 0.7085h, 0.1522h), (half)(goldenHourMask * 0.35));
                lit += sssPigment * (half)(sssMask * sssShimmer * (isBlossom ? 0.30 : 0.48));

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
