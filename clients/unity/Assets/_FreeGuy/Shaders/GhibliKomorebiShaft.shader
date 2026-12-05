Shader "FreeGuy/GhibliKomorebiShaft"
{
    Properties
    {
        [MainColor] _BaseColor ("Shaft Instance Tint & Intensity", Color) = (1, 1, 1, 1)
        _ShaftOpacity ("Shaft Master Opacity", Range(0.0, 1.0)) = 0.25
        _FresnelPower ("View-Normal Edge Feather Power", Range(0.5, 4.0)) = 1.55
        _LeafShutterSpeed ("Leaf-Gap Shutter Scroll Speed", Range(0.05, 2.5)) = 0.48
        _TyndallMistBoost ("Morning Valley Mist Tyndall Boost", Range(0.0, 1.5)) = 0.52
        _RainSuppressionScale ("Wetness Rain Suppression Scale", Range(0.5, 2.5)) = 1.25
        _NearFadeStart ("Camera Near Fade Start (m)", Float) = 1.5
        _NearFadeEnd ("Camera Near Fade End (m)", Float) = 6.0
        _IsPollenMote ("Daytime Sunlit Pollen Mote Mode", Float) = 0.0
    }
    SubShader
    {
        Tags
        {
            "RenderType"="Transparent"
            "Queue"="Transparent"
            "RenderPipeline"="UniversalPipeline"
            "IgnoreProjector"="True"
        }
        Blend SrcAlpha One
        ZWrite Off
        ZTest LEqual
        Cull Off

        Pass
        {
            Name "KomorebiForward"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing

            #include "Includes/GhibliLighting.hlsl"

            #if defined(UNITY_INSTANCING_ENABLED) || defined(UNITY_PROCEDURAL_INSTANCING_ENABLED) || defined(UNITY_STEREO_INSTANCING_ENABLED)
            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(float4, _BaseColor)
            UNITY_INSTANCING_BUFFER_END(Props)
            #define GHIBLI_KOMOREBI_BASE_COLOR() UNITY_ACCESS_INSTANCED_PROP(Props, _BaseColor)
            #endif

            CBUFFER_START(UnityPerMaterial)
            #if !defined(UNITY_INSTANCING_ENABLED) && !defined(UNITY_PROCEDURAL_INSTANCING_ENABLED) && !defined(UNITY_STEREO_INSTANCING_ENABLED)
                float4 _BaseColor;
            #endif
                float _ShaftOpacity;
                float _FresnelPower;
                float _LeafShutterSpeed;
                float _TyndallMistBoost;
                float _RainSuppressionScale;
                float _NearFadeStart;
                float _NearFadeEnd;
                float _IsPollenMote;
            CBUFFER_END

            #ifndef GHIBLI_KOMOREBI_BASE_COLOR
            #define GHIBLI_KOMOREBI_BASE_COLOR() _BaseColor
            #endif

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
                float4 crownMeta  : TEXCOORD3; // xy = crownOriginWS.xz, z = diurnalWeatherGate, w = instSeed
                float4 vcol       : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            float EvaluateKomorebiGate(float3 sunDir, out float outDayFactor)
            {
                outDayFactor = GhibliSafeDayFactor();
                // GhibliAtmosphereController sets _dayFactor = 0.06 and _sunDir = moonDir (+0.58 Y) at night.
                // nightGate forces strict 0.0 at night while preserving 1.0 across golden_sunset (0.62), dawn (0.72), and day (1.0).
                float nightGate = smoothstep(0.10, 0.30, outDayFactor);
                float sunElevGate = smoothstep(0.06, 0.24, sunDir.y);
                float rainGate = 1.0 - saturate(_FreeGuyWetness * _RainSuppressionScale);
                float overcastGate = 1.0 - saturate(_FreeGuyAtmosphereExtra.z) * 0.72;
                float mistBoost = 1.0 + smoothstep(0.05, 0.75, saturate(_FreeGuyMistDensity)) * _TyndallMistBoost;
                float goldenHourBoost = 1.0 + 0.34 * (1.0 - smoothstep(0.28, 0.58, sunDir.y)) * nightGate;
                return outDayFactor * nightGate * sunElevGate * rainGate * overcastGate * mistBoost * goldenHourBoost;
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);

                float3 sunDir = GhibliResolveSunDir();
                float dayF;
                float komorebiGate = EvaluateKomorebiGate(sunDir, dayF);

                if (komorebiGate <= 0.001)
                {
                    OUT.positionWS = float3(0.0, 0.0, 0.0);
                    OUT.positionCS = float4(0.0, 0.0, 0.0, 0.0);
                    OUT.normalWS = float3(0.0, 1.0, 0.0);
                    OUT.uv = float2(0.0, 0.0);
                    OUT.crownMeta = float4(0.0, 0.0, 0.0, 0.0);
                    OUT.vcol = float4(0.0, 0.0, 0.0, 0.0);
                    return OUT;
                }

                // Mode B: Daytime Sunlit Forest Pollen & Spore Motes drifting lazily beneath canopy shafts
                if (_IsPollenMote > 0.5)
                {
                    float3 anchorWS = TransformObjectToWorld(IN.positionOS.xyz);
                    float seed = GhibliHash21(floor(anchorWS.xz * 2.13) + float2(anchorWS.y * 1.77, 23.9));
                    float seed2 = frac(seed * 9.17 + 0.31);

                    float2 windDir = GhibliResolveWindDir();
                    float windStr = GhibliResolveWindStrength();
                    float2 crossDir = float2(-windDir.y, windDir.x);

                    // Bounded wind-borne drift + gentle thermal float under sunlit tree crowns (zero unbounded runaway)
                    float windTravel = frac(_FreeGuyTime * (0.045 + 0.055 * windStr) * (0.75 + 0.50 * seed2) + seed) - 0.5;
                    float tFloat = _FreeGuyTime * (0.58 + 0.34 * seed2) + seed * 6.2831853;
                    float2 horizOffset = windDir * (windTravel * 4.4)
                        + crossDir * (sin(tFloat * 0.91 + seed2 * 5.1) * 0.95);
                    float vertOffset = sin(tFloat * 1.23 + seed * 4.7) * 0.68 + cos(tFloat * 0.61) * 0.28;
                    float3 moteWS = anchorWS + float3(horizOffset.x, vertOffset, horizOffset.y);

                    float camDist = length(_WorldSpaceCameraPos.xyz - moteWS);
                    float nearFade = smoothstep(1.2, 4.5, camDist);
                    float farFade = 1.0 - smoothstep(105.0, 175.0, camDist);
                    float moteVis = komorebiGate * nearFade * farFade;

                    // Soft leaf-gap twinkle as pollen motes drift into & out of sunbeams
                    float twinkleWave = 0.5 + 0.5 * sin(_FreeGuyTime * (1.65 + 1.35 * seed) + seed2 * 25.1327);
                    float twinkle = 0.30 + 0.70 * pow(max(twinkleWave, 0.0001), 1.7);

                    float distScale = 1.0 + clamp(camDist * 0.018, 0.0, 2.1);
                    float moteRadius = (0.058 + 0.036 * seed2) * distScale * (0.82 + 0.24 * twinkle);

                    float3 camRight = normalize(UNITY_MATRIX_V[0].xyz);
                    float3 camUp    = normalize(UNITY_MATRIX_V[1].xyz);
                    float3 billWS   = moteWS + (camRight * IN.uv.x + camUp * IN.uv.y) * moteRadius;

                    OUT.positionWS = billWS;
                    OUT.positionCS = (moteVis > 0.002) ? TransformWorldToHClip(billWS) : float4(0.0, 0.0, 0.0, 0.0);
                    OUT.normalWS = float3(twinkle, moteVis, dayF);
                    OUT.uv = IN.uv;
                    OUT.crownMeta = float4(anchorWS.xz, komorebiGate, seed);
                    OUT.vcol = IN.color;
                    return OUT;
                }

                // Mode A: Volumetric Painterly Komorebi Canopy Sunbeam Shafts
                float3 crownOriginWS = TransformObjectToWorld(float3(0.0, 0.0, 0.0));
                float3 unslantedWS = TransformObjectToWorld(IN.positionOS.xyz);

                // Slant vertices dynamically along -normalize(_FreeGuySunDir.xyz) so shafts track dawn, day & golden_sunset!
                float3 rayDir = normalize(float3(-sunDir.x, -max(sunDir.y, 0.24), -sunDir.z));
                float dropMeters = max(0.0, crownOriginWS.y - unslantedWS.y);
                float2 sunSlantXZ = (rayDir.xz / max(-rayDir.y, 0.22)) * dropMeters;

                // Subtle canopy-breeze shimmer at shaft origin synced with overhead foliage
                float2 windDir = GhibliResolveWindDir();
                float instSeed = GhibliHash21(floor(crownOriginWS.xz * 1.37) + float2(7.3, 19.1));
                float gustCrest01;
                float gust = SampleGhibliTravelingGustPhase(crownOriginWS.xz, instSeed * 1.4, gustCrest01);
                float2 canopySwayXZ = windDir * ((gust - 0.25) * 0.26) * saturate(IN.uv.y);

                float3 posWS = unslantedWS;
                posWS.xz += sunSlantXZ + canopySwayXZ;

                // Analytical world normal of the slanted ribbon plane so Fresnel edge fade leaves ZERO hard quad borders
                float3 rawNormWS = TransformObjectToWorldNormal(IN.normalOS);
                float2 rawNormXZ = length(rawNormWS.xz) > 0.001 ? normalize(rawNormWS.xz) : float2(0.0, 1.0);
                float3 ribbonTangentWS = float3(rawNormXZ.y, 0.0, -rawNormXZ.x);
                float3 slantedNormalWS = normalize(cross(ribbonTangentWS, rayDir));

                OUT.positionWS = posWS;
                OUT.positionCS = TransformWorldToHClip(posWS);
                OUT.normalWS = slantedNormalWS;
                OUT.uv = IN.uv;
                OUT.crownMeta = float4(crownOriginWS.xz, komorebiGate, instSeed);
                OUT.vcol = IN.color;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);
                float4 instTint = GHIBLI_KOMOREBI_BASE_COLOR();

                float3 sunDir = GhibliResolveSunDir();
                half3 sunCol = GhibliResolveSunColor();
                float lowSunBlend = 1.0 - smoothstep(0.28, 0.60, sunDir.y);

                // Mode B: Daytime Sunlit Forest Pollen & Spore Motes
                if (_IsPollenMote > 0.5)
                {
                    float r = length(IN.uv);
                    clip(0.992 - r);

                    float twinkle = IN.normalWS.x;
                    float moteVis = saturate(IN.normalWS.y);
                    float core = exp(-r * r * 18.0);
                    float softHalo = pow(max(1.0 - r, 0.0001), 2.25);

                    half3 dayCoreCol    = GhibliSRGB(0.996, 0.933, 0.416); // #FEEE6A warm sunlit golden core
                    half3 sunsetCoreCol = GhibliSRGB(0.957, 0.757, 0.561); // #F4C18F golden-apricot pollen
                    half3 creamHaloCol  = GhibliSRGB(0.992, 0.929, 0.737); // #FDEDBC dreamy cream halo
                    half3 pollenTint    = lerp(dayCoreCol, sunsetCoreCol, (half)lowSunBlend) * (half3)instTint.rgb;
                    pollenTint = lerp(creamHaloCol, pollenTint, (half)saturate(core * 1.2 + 0.25));
                    pollenTint = lerp(pollenTint, sunCol, 0.22h);

                    // Warm HDR core (1.28..1.68) catches soft dreamy URP Bloom like Princess Mononoke forest spores!
                    half3 moteRgb = pollenTint * (half)((core * 1.52 + softHalo * 0.76) * (0.62 + 0.52 * twinkle));
                    moteRgb = ApplyGhibliAerialPerspective(moteRgb, IN.positionWS);
                    half moteAlpha = (half)clamp((core * 0.80 + softHalo * 0.46) * moteVis * instTint.a, 0.0, 0.72);
                    return half4(moteRgb, moteAlpha);
                }

                // Mode A: Volumetric Painterly Komorebi Canopy Sunbeam Shafts
                float komorebiGate = IN.crownMeta.z;
                if (komorebiGate <= 0.001)
                {
                    return half4(0.0h, 0.0h, 0.0h, 0.0h);
                }

                float3 camVec = _WorldSpaceCameraPos.xyz - IN.positionWS;
                float camDist = length(camVec);
                float3 viewDir = camDist > 0.001 ? (camVec / camDist) : float3(0.0, 0.0, 1.0);

                // 1. Camera proximity near-fade (smoothstep(1.5, 6.0, camDist)) & far-grove distance fade
                float nearFade = smoothstep(_NearFadeStart, _NearFadeEnd, camDist);
                float farFade = 1.0 - smoothstep(310.0, 460.0, camDist);
                float distEnvelope = nearFade * farFade;
                if (distEnvelope <= 0.001)
                {
                    return half4(0.0h, 0.0h, 0.0h, 0.0h);
                }

                // 2. Soft Fresnel view-normal edge fade + horizontal UV bell-curve taper + crown/ground feather
                float3 nWS = length(IN.normalWS) > 0.001 ? normalize(IN.normalWS) : float3(0.0, 0.0, 1.0);
                float ndv = abs(dot(viewDir, nWS));
                float fresnelFade = pow(max(ndv, 0.0001), _FresnelPower);

                float u = saturate(IN.uv.x);
                float v = saturate(IN.uv.y); // v = 1.0 inside canopy crown, v = 0.0 at ground
                float sinU = sin(u * 3.14159265);
                float horizBell = pow(max(sinU, 0.0001), 1.85);
                float topCanopyFade = smoothstep(1.0, 0.72, v);
                float bottomGroundFade = smoothstep(0.0, 0.28, v);
                float verticalTaper = topCanopyFade * bottomGroundFade * lerp(0.56, 1.0, v);

                // 3. Animated leaf-gap shuttering streaks scrolling with _FreeGuyWindParams.xy * _FreeGuyTime
                float2 windDir = GhibliResolveWindDir();
                float windStr = GhibliResolveWindStrength();
                float scroll = _FreeGuyTime * _LeafShutterSpeed * (0.55 + 0.95 * windStr);
                float instSeed = IN.crownMeta.w;
                float planeOffset = IN.vcol.r * 5.7 + instSeed * 13.3;

                float rayCoord = u * 3.4 + dot(IN.crownMeta.xy, windDir) * 0.09 - scroll + planeOffset;
                float2 gapMacroUV = float2(rayCoord, v * 0.58 - scroll * 0.20);
                float2 gapFineUV  = float2(rayCoord * 2.15 + 4.3, v * 1.10 + scroll * 0.15);
                float gapMacro = (_FreeGuyNoiseLutReady > 0.5)
                    ? SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, gapMacroUV * 0.03125, 0).g
                    : GhibliFbm2D(gapMacroUV);
                float gapFine  = (_FreeGuyNoiseLutReady > 0.5)
                    ? SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, gapFineUV * 0.03125, 0).r
                    : GhibliNoise2D(gapFineUV);
                float shutterStreaks = smoothstep(0.22, 0.76, gapMacro * 0.62 + gapFine * 0.38);
                float leafShutter = 0.36 + 0.88 * shutterStreaks;

                // 4. Studio Ghibli Diurnal Komorebi Palette (Princess Mononoke #10 / Marnie #21):
                //    Midday: sunlit ivory-cream (#FFF8DA) -> backlit leaf SSS gold (#E9E090) -> sunlit leaf tip (#B9DE84)
                //    Dawn / Golden Sunset: glowing sun halo (#FDEDBC) -> warm apricot-gold (#F4C18F)
                half3 dayCrownTint    = GhibliSRGB(1.000, 0.973, 0.855); // #FFF8DA
                half3 dayMidTint      = GhibliSRGB(0.914, 0.878, 0.565); // #E9E090 (mononoke010 backlit SSS glow!)
                half3 dayLeafTint     = GhibliSRGB(0.725, 0.871, 0.518); // #B9DE84
                half3 goldenCrownTint = GhibliSRGB(0.992, 0.929, 0.737); // #FDEDBC (marnie021 sun halo!)
                half3 goldenBaseTint  = GhibliSRGB(0.957, 0.757, 0.561); // #F4C18F (marnie021 horizon apricot!)

                half3 dayGrad = lerp(dayLeafTint, dayMidTint, (half)smoothstep(0.08, 0.52, v));
                dayGrad = lerp(dayGrad, dayCrownTint, (half)smoothstep(0.48, 0.92, v));
                half3 goldenGrad = lerp(goldenBaseTint, goldenCrownTint, (half)smoothstep(0.15, 0.88, v));
                half3 shaftCol = lerp(dayGrad, goldenGrad, (half)lowSunBlend);
                shaftCol = lerp(shaftCol, sunCol, 0.28h) * (half3)instTint.rgb;

                // Dreamy HDR lift (no highlight compression ceiling!) so golden shafts glow gently in URP Bloom
                float forwardMie = pow(max(saturate(dot(-viewDir, sunDir)), 0.0001), 2.4);
                float crownHdrLift = lerp(1.08, 1.32, smoothstep(0.25, 0.90, v)) * (1.0 + 0.42 * forwardMie);
                shaftCol *= (half)crownHdrLift;

                float rawAlpha = _ShaftOpacity
                    * instTint.a
                    * komorebiGate
                    * distEnvelope
                    * fresnelFade
                    * horizBell
                    * verticalTaper
                    * leafShutter;

                half finalAlpha = (half)clamp(rawAlpha, 0.0, 0.36);
                return half4(shaftCol, finalAlpha);
            }
            ENDHLSL
        }
    }
}
