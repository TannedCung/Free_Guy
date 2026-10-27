Shader "FreeGuy/GhibliSkyDome"
{
    Properties
    {
        _CloudTint ("Cumulus Deck Tint", Color) = (0.996, 0.992, 0.965, 1.0)
        _CloudShadowTint ("Cumulus Underside Periwinkle", Color) = (0.580, 0.682, 0.878, 1.0)
        _CloudCoverage ("Cumulus Coverage", Range(0.0, 1.0)) = 0.44
    }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" "RenderPipeline"="UniversalPipeline" }
        Cull Off
        ZWrite Off

        Pass
        {
            Name "GhibliSky"
            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag

            #include "Includes/GhibliLighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _CloudTint;
                float4 _CloudShadowTint;
                float _CloudCoverage;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 dirWS      : TEXCOORD0;
            };

            // Pastel Studio Ghibli spectral rainbow LUT (violet -> azure -> jade -> butter -> rose)
            half3 GhibliRainbowSpectrum(float t)
            {
                half3 v = GhibliSRGB(0.68, 0.54, 0.92);
                half3 b = GhibliSRGB(0.46, 0.72, 0.96);
                half3 g = GhibliSRGB(0.52, 0.88, 0.62);
                half3 y = GhibliSRGB(0.98, 0.86, 0.48);
                half3 r = GhibliSRGB(0.96, 0.46, 0.42);

                if (t < 0.25) return lerp(v, b, (half)(t * 4.0));
                if (t < 0.50) return lerp(b, g, (half)((t - 0.25) * 4.0));
                if (t < 0.75) return lerp(g, y, (half)((t - 0.50) * 4.0));
                return lerp(y, r, (half)((t - 0.75) * 4.0));
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                OUT.positionCS = TransformObjectToHClip(IN.positionOS.xyz);
                OUT.dirWS = IN.positionOS.xyz;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float3 d = normalize(IN.dirWS);
                float elev = clamp(d.y, -0.25, 1.0);

                half3 zenith  = GhibliResolveSkyZenith();
                half3 midSky  = GhibliResolveSkyMid();
                half3 horizon = GhibliResolveSkyHorizon();
                half3 sunCol  = GhibliResolveSunColor();
                float3 sunDir = GhibliResolveSunDir();
                float dayF    = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);

                // 1. Multi-Band Radiant Studio Ghibli / Kazuo Oga Gouache Sky Gradient:
                //    creamy-aqua horizon (#d2f0f7) -> summer azure (#5db4f0) -> deep cerulean-cobalt (#2172cc)
                float lowerMix = smoothstep(-0.02, 0.20, elev);
                float upperMix = pow(max(smoothstep(0.14, 0.74, elev), 0.0001), 0.82);
                half3 skyCol = lerp(horizon, midSky, (half)lowerMix);
                skyCol = lerp(skyCol, zenith, (half)upperMix);

                // Below horizon blends cleanly into distant valley mist
                if (d.y < 0.0)
                {
                    half3 nadirTint = lerp(GhibliSRGB(0.08, 0.14, 0.26), GhibliSRGB(0.54, 0.74, 0.82), (half)dayF);
                    skyCol = lerp(horizon, nadirTint, (half)saturate(-d.y * 3.2));
                }

                // 2. Solar Mie Aureole, Sunrise/Sunset Apricot Horizon Band & Crisp-Soft Sun / Moon Disc
                float sunDot = saturate(dot(d, sunDir));
                float clearDiscMask = 1.0 - overcast * 0.88;
                float mieAureole = (pow(max(sunDot, 0.0001), 5.5) * 0.28 + pow(max(sunDot, 0.0001), 24.0) * 0.24) * (1.0 - overcast * 0.65);
                float sunDisc = smoothstep(0.9985, 0.9994, dot(d, sunDir)) * clearDiscMask;

                // Warm low-sun horizon blush during dawn & golden_sunset
                float lowSunFactor = saturate(1.0 - abs(dayF - 0.64) * 2.4) * (1.0 - overcast * 0.7);
                float horizonBlush = (1.0 - smoothstep(0.0, 0.30, abs(elev))) * pow(max(sunDot, 0.0001), 2.2) * lowSunFactor;

                skyCol += sunCol * (half)(mieAureole * (0.24 + 0.76 * dayF) + horizonBlush * 0.24);
                skyCol += lerp(GhibliSRGB(0.92, 0.96, 1.0), sunCol, (half)smoothstep(0.05, 0.35, dayF))
                    * (half)(sunDisc * lerp(0.95, 1.55, dayF));

                // 3. Nocturnal Twinkling Starfield (visible at night & dusk when sky is clear)
                float starIntensity = (_FreeGuyAtmosphereExtra.w > 0.5)
                    ? saturate(_FreeGuyWeatherParams.z)
                    : saturate(1.0 - dayF * 1.65);

                if (starIntensity > 0.01 && elev > 0.04)
                {
                    float2 starUV = d.xz / (d.y + 0.36) * 145.0;
                    float2 starCell = floor(starUV);
                    float2 starFrac = frac(starUV) - 0.5;
                    float rnd = GhibliHash21(starCell);
                    if (rnd > 0.968)
                    {
                        float dist = length(starFrac);
                        float twinkle = 0.68 + 0.32 * sin(_FreeGuyTime * (2.1 + rnd * 3.4) + rnd * 41.0);
                        float starDot = smoothstep(0.24, 0.02, dist) * twinkle * smoothstep(0.04, 0.26, elev);
                        half3 starTint = lerp(GhibliSRGB(0.82, 0.91, 1.00), GhibliSRGB(1.00, 0.93, 0.78), (half)frac(rnd * 17.0));
                        skyCol += starTint * (half)(starDot * starIntensity * 1.15);
                    }
                }

                // 4. Climate-Authentic Sun-Shower 42-Degree Gorge Rainbow Arc (sun_shower_rainbow)
                float rainbowIntensity = saturate(_FreeGuyWeatherParams.y);
                if (rainbowIntensity > 0.01 && elev > -0.02)
                {
                    float3 antiSolar = normalize(float3(-sunDir.x, max(0.08, -sunDir.y + 0.32), -sunDir.z));
                    float antiCos = dot(d, antiSolar);
                    float bandT = (antiCos - 0.726) / 0.034; // cos(42 deg) ~= 0.743
                    if (bandT > 0.0 && bandT < 1.0)
                    {
                        float bell = sin(bandT * 3.14159265);
                        float aboveHor = smoothstep(-0.01, 0.16, elev);
                        skyCol += GhibliRainbowSpectrum(bandT) * (half)(bell * aboveHor * rainbowIntensity * 0.26);
                    }
                }

                // 5. Hand-Painted Studio Ghibli Flat-Bottomed Towering Cumulus Horizon Deck
                if (d.y > 0.022)
                {
                    float2 windDir = length(_FreeGuyWindParams.xy) > 0.01 ? normalize(_FreeGuyWindParams.xy) : float2(0.82, 0.57);
                    float covScale = (_FreeGuyAtmosphereExtra.w > 0.5 && _FreeGuyWeatherParams.w > 0.01) ? _FreeGuyWeatherParams.w : 1.0;
                    float effCoverage = clamp(_CloudCoverage * covScale, 0.05, 0.92);

                    float2 skyUV = d.xz / (d.y + 0.26) * 1.08 - windDir * (_FreeGuyTime * 0.0075);
                    float cMacro  = GhibliFbm4(skyUV);
                    float cBillow = GhibliFbm2D(skyUV * 2.35 + float2(5.2, -3.1));
                    // Flat horizontal condensation base around d.y = 0.06..0.14 with billowing cauliflower domes above
                    float cVal = cMacro * 0.74 + cBillow * 0.26;
                    float thresh = 1.0 - effCoverage;

                    float baseCondensation = smoothstep(0.025, 0.11, d.y);
                    float zenithClear = 1.0 - smoothstep(0.46 + overcast * 0.30, 0.78 + overcast * 0.18, d.y);
                    float cloudMask = smoothstep(thresh, thresh + 0.12, cVal) * baseCondensation * zenithClear;

                    if (cloudMask > 0.002)
                    {
                        float domeTop = smoothstep(thresh + 0.03, thresh + 0.25, cVal + (d.y - 0.08) * 0.22);
                        half3 cBelly = (_FreeGuyAtmosphereExtra.w > 0.5)
                            ? GhibliResolveCloudUnderside()
                            : (half3)_CloudShadowTint.rgb * (half)lerp(0.28, 1.0, dayF);
                        half3 cCrown = (_FreeGuyAtmosphereExtra.w > 0.5)
                            ? GhibliResolveCloudTop()
                            : (half3)_CloudTint.rgb * (half)lerp(0.32, 1.0, dayF);

                        half3 cloudPigment = lerp(cBelly, cCrown, (half)domeTop);
                        float silverLining = pow(max(sunDot, 0.0001), 4.0) * domeTop * (0.25 + 0.75 * dayF) * (1.0 - overcast * 0.5);
                        cloudPigment += sunCol * (half)(silverLining * 0.18);

                        // Blend distant low horizon clouds gently into horizon mist
                        cloudPigment = lerp(horizon, cloudPigment, (half)smoothstep(0.022, 0.12, d.y));
                        cloudPigment = SoftGouacheHighlightRollOff(cloudPigment);
                        skyCol = lerp(skyCol, cloudPigment, (half)(cloudMask * 0.92));
                    }
                }

                // 6. Distant Monsoon Sheet-Lightning Illumination + Subtle Anti-Banding Dither
                float lightning = saturate(_FreeGuyAtmosphereExtra.y);
                if (lightning > 0.005)
                {
                    skyCol += GhibliSRGB(0.58, 0.70, 0.90) * (half)(lightning * (0.22 + 0.78 * smoothstep(0.0, 0.5, elev)));
                }

                float dither = (GhibliHash21(IN.positionCS.xy) - 0.5) * (1.5 / 255.0);
                skyCol = max(half3(0.0h, 0.0h, 0.0h), skyCol + (half)dither);

                return half4(skyCol, 1.0h);
            }
            ENDHLSL
        }
    }
}
