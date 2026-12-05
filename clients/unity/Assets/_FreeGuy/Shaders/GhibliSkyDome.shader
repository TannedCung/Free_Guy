Shader "FreeGuy/GhibliSkyDome"
{
    Properties
    {
        _CloudTint ("Cumulus Deck Tint", Color) = (1.000, 0.996, 0.961, 1.0)
        _CloudShadowTint ("Cumulus Underside Periwinkle", Color) = (0.435, 0.584, 0.698, 1.0)
        _CloudCoverage ("Cumulus Coverage", Range(0.0, 1.0)) = 0.48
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

            // WGSL/WebGPU-safe overlapping cellular sphere-puff evaluator for crisp Kazuo Oga cauliflower lobes
            float SampleCauliflowerPuff2D(float2 p, float radiusScale, out float2 outNormal2D)
            {
                outNormal2D = float2(0.0, 1.0);
                float2 ip = floor(p);
                float2 fp = frac(p);
                float bestHeight = -1.0;

                [unroll]
                for (int j = -1; j <= 1; j++)
                {
                    [unroll]
                    for (int i = -1; i <= 1; i++)
                    {
                        float2 nb = float2((float)i, (float)j);
                        float2 rnd = GhibliHash22(ip + nb);
                        float2 center = nb + 0.5 + (rnd - 0.5) * 0.72;
                        float rad = radiusScale * (0.76 + 0.44 * frac(rnd.x * 7.13 + rnd.y * 3.71));
                        float2 diff = (fp - center) / max(rad, 0.05);
                        float h = 1.0 - dot(diff, diff);
                        if (h > bestHeight)
                        {
                            bestHeight = h;
                            outNormal2D = diff;
                        }
                    }
                }

                return sqrt(max(0.0, bestHeight));
            }

            // Pure-ALU 3-octave FBM for dynamic cloud silhouette branches (zero implicit texture derivatives)
            float SampleSkyAluNoise(float2 p)
            {
                float2 i = floor(p);
                float2 f = frac(p);
                float2 u = f * f * (3.0 - 2.0 * f);
                float a = GhibliHash21(i);
                float b = GhibliHash21(i + float2(1.0, 0.0));
                float c = GhibliHash21(i + float2(0.0, 1.0));
                float d = GhibliHash21(i + float2(1.0, 1.0));
                return lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
            }

            float SampleSkyAluFbm3(float2 p)
            {
                if (_FreeGuyNoiseLutReady > 0.5)
                {
                    return SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0).g;
                }
                float val = 0.0;
                float amp = 0.52;
                float2 q = p;
                [unroll]
                for (int i = 0; i < 3; i++)
                {
                    val += amp * SampleSkyAluNoise(q);
                    float2 rq = float2(0.80 * q.x - 0.60 * q.y, 0.60 * q.x + 0.80 * q.y);
                    q = rq * 2.05 + float2(13.7, 29.3);
                    amp *= 0.5;
                }
                return val;
            }

            // Explicit LOD-0 LUT tap (100% WebGPU/WGSL-safe inside elevation & mask branches)
            float4 SampleSkyNoiseLutLod0(float2 p)
            {
                if (_FreeGuyNoiseLutReady > 0.5)
                {
                    return SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0);
                }
                float n = SampleSkyAluNoise(p);
                return float4(n, n, n, n);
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

                float sunDot = saturate(dot(d, sunDir));
                float clearSkyMask = 1.0 - overcast * 0.85;
                float dayClearWeight = smoothstep(0.78, 0.96, dayF) * clearSkyMask;
                float sunsetWeight = saturate(1.0 - abs(dayF - 0.66) * 3.2) * clearSkyMask;
                float dawnWeight = saturate(1.0 - abs(dayF - 0.76) * 4.5) * (1.0 - dayClearWeight) * clearSkyMask;
                float nightWeight = 1.0 - smoothstep(0.08, 0.38, dayF);

                // 1. Vibrant Multi-Band Studio Ghibli Airbrushed Sky Gradient (100% locked to _FreeGuySkyHorizon!)
                //    Pull mid & zenith curve cleanly into scenic viewport elevations (elev 0.05..0.46) so
                //    deep Wind Rises cerulean (#007DB5 -> #2BA3D4 -> #9CD6EC) shines behind every landscape!
                float lowerMix = smoothstep(0.0, 0.15, elev);
                float upperMix = smoothstep(0.10, 0.46, elev);
                // Crisp sun-side horizon glow (warm ivory-azure in Day — zero dull grey-green!; #FDEDBC in Sunset/Dawn!)
                half3 daySunHaze = GhibliSRGB(0.840, 0.935, 0.970);        // crisp luminous sunlit azure-cream
                half3 sunsetSunCore = GhibliSRGB(0.9922, 0.9294, 0.7373);  // #FDEDBC
                float sunAzBlend = pow(max(sunDot, 0.0001), 3.0) * (1.0 - smoothstep(0.0, 0.28, abs(elev)));
                half3 horizonSolar = lerp(horizon, daySunHaze, (half)(sunAzBlend * dayClearWeight * 0.34));
                horizonSolar = lerp(horizonSolar, sunsetSunCore, (half)(sunAzBlend * (sunsetWeight * 0.52 + dawnWeight * 0.32)));

                half3 skyCol = lerp(horizonSolar, midSky, (half)lowerMix);
                skyCol = lerp(skyCol, zenith, (half)upperMix);

                // Below horizon blends cleanly from exact _FreeGuySkyHorizon into distant valley mist
                if (d.y < 0.0)
                {
                    half3 nadirTint = lerp(horizon * 0.72h, horizon * 0.88h, (half)dayF);
                    skyCol = lerp(horizonSolar, nadirTint, (half)saturate(-d.y * 3.0));
                }

                // 2. Solar Mie Aureole, Golden Sunset Halo & Soft HDR Sun / Moon Disc
                float clearDiscMask = 1.0 - overcast * 0.88;
                float wideMie   = pow(max(sunDot, 0.0001), 5.0) * 0.26;
                float tightMie  = pow(max(sunDot, 0.0001), 28.0) * 0.30;
                float coronaMie = pow(max(sunDot, 0.0001), 110.0) * 0.42;
                float mieAureole = (wideMie + tightMie + coronaMie) * (1.0 - overcast * 0.68);
                float sunDisc = smoothstep(0.9983, 0.99935, dot(d, sunDir)) * clearDiscMask;

                // Dreamy golden-sunset / dawn horizon glow band (Marnie #21 / Spirited Away #43)
                float lowSunFactor = saturate(sunsetWeight + dawnWeight * 0.75);
                float horizonBlush = (1.0 - smoothstep(0.0, 0.34, abs(elev))) * pow(max(sunDot, 0.0001), 1.8) * lowSunFactor;

                half3 mieTint = lerp(sunCol, sunsetSunCore, (half)saturate(sunsetWeight * 0.75 + dayClearWeight * 0.35));
                half3 lunarHaloTint = GhibliSRGB(0.72, 0.86, 0.98);
                skyCol += lerp(lunarHaloTint, mieTint, (half)smoothstep(0.08, 0.42, dayF))
                    * (half)(mieAureole * lerp(0.32, 0.88, dayF) + horizonBlush * 0.38);

                // HDR sun core (catches soft dreamy URP Bloom!) vs crisp silvery moon disc at night
                half3 discCol = lerp(GhibliSRGB(0.94, 0.97, 1.00), lerp(sunCol, sunsetSunCore, 0.55h), (half)smoothstep(0.08, 0.40, dayF));
                float discHdrGain = lerp(1.18, lerp(1.58, 1.88, sunsetWeight), smoothstep(0.08, 0.42, dayF));
                skyCol += discCol * (half)(sunDisc * discHdrGain);

                // 3. Nocturnal Twinkling Starfield (visible at night & dusk when sky is clear)
                float starIntensity = (_FreeGuyAtmosphereExtra.w > 0.5)
                    ? saturate(_FreeGuyWeatherParams.z)
                    : saturate(1.0 - dayF * 1.65);

                if (starIntensity > 0.01 && elev > 0.04)
                {
                    float2 starUV = d.xz / (d.y + 0.36) * 148.0;
                    float2 starCell = floor(starUV);
                    float2 starFrac = frac(starUV) - 0.5;
                    float rnd = GhibliHash21(starCell);
                    if (rnd > 0.964)
                    {
                        float dist = length(starFrac);
                        float twinkle = 0.62 + 0.38 * sin(_FreeGuyTime * (2.2 + rnd * 3.8) + rnd * 41.0);
                        float starSize = lerp(0.18, 0.28, frac(rnd * 29.0));
                        float starDot = smoothstep(starSize, 0.015, dist) * twinkle * smoothstep(0.04, 0.24, elev);
                        half3 starTint = lerp(GhibliSRGB(0.84, 0.92, 1.00), GhibliSRGB(1.00, 0.94, 0.76), (half)frac(rnd * 17.0));
                        // Brightest hero stars gently kiss HDR 1.25 for delicate starlight sparkle
                        float starHdr = (rnd > 0.990) ? 1.38 : 1.02;
                        skyCol += starTint * (half)(starDot * starIntensity * starHdr);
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
                        skyCol += GhibliRainbowSpectrum(bandT) * (half)(bell * aboveHor * rainbowIntensity * 0.28);
                    }
                }

                // 4.5 Delicate High-Altitude Painterly Cirrus Wisps (elev 0.22..0.88) across upper cerulean sky
                if (elev > 0.20 && elev < 0.92 && overcast < 0.85)
                {
                    float2 windDir = GhibliResolveWindDir();
                    float2 crossWind = float2(-windDir.y, windDir.x);
                    float windStr = GhibliResolveWindStrength();
                    float2 skyPlane = d.xz / (elev + 0.28);
                    float alongW = dot(skyPlane, windDir);
                    float acrossW = dot(skyPlane, crossWind);
                    float driftW = _FreeGuyTime * 0.014 * (0.45 + 0.85 * windStr);

                    // Sweeping jet-stream warped wispy filaments (hand-brushed dry-brush strokes, WGSL-safe LOD 0!)
                    float shearWarp = SampleSkyNoiseLutLod0(float2(alongW * 0.42 - driftW * 0.6, acrossW * 0.55 + 3.1)).g - 0.5;
                    float2 cirrusUV = float2(alongW * 0.36 - driftW, acrossW * 2.25 + shearWarp * 1.9);
                    float streakCoarse = SampleSkyNoiseLutLod0(cirrusUV).g;
                    float streakFine   = SampleSkyNoiseLutLod0(cirrusUV * float2(1.4, 2.4) + float2(5.7, -2.3)).b;
                    float wispMask = smoothstep(0.52, 0.80, streakCoarse * 0.66 + streakFine * 0.34);
                    float elevGate = smoothstep(0.22, 0.38, elev) * (1.0 - smoothstep(0.74, 0.91, elev));
                    float cirrusAlpha = wispMask * elevGate * (1.0 - overcast * 0.75) * lerp(0.16, 0.42, smoothstep(0.08, 0.50, dayF));

                    if (cirrusAlpha > 0.004)
                    {
                        half3 dayCirrus    = GhibliSRGB(0.985, 0.990, 0.975); // crisp sunlit cream-white cirrus
                        half3 sunsetCirrus = lerp(GhibliSRGB(0.969, 0.851, 0.761), sunsetSunCore, (half)(0.38 + 0.45 * pow(max(sunDot, 0.0001), 2.0)));
                        half3 nightCirrus  = GhibliSRGB(0.38, 0.54, 0.74);
                        half3 cirrusCol = lerp(dayCirrus, sunsetCirrus, (half)saturate(sunsetWeight + dawnWeight * 0.70));
                        cirrusCol = lerp(cirrusCol, nightCirrus, (half)nightWeight);
                        // Gentle HDR sunlit shimmer along sunward cirrus filaments
                        cirrusCol *= (half)(1.0 + 0.16 * pow(max(sunDot, 0.0001), 3.0) * smoothstep(0.15, 0.60, dayF));
                        skyCol = lerp(skyCol, cirrusCol, (half)cirrusAlpha);
                    }
                }

                // 5. Towering Painterly 2048x512 Kazuo Oga Cumulus Cathedrals
                //    Day (Ponyo #41 / Wind Rises #24 / Howl #09): #E8EDE9 HDR cream crowns -> #DCE1E9 -> #D4D8E0 lavender shadow
                //    Golden Dusk (Spirited Away #43 / Marnie #21): #E0AF95/#FDEDBC HDR sunlit crowns -> #6177C2 violet base
                if (elev > 0.006 && elev < 0.60)
                {
                    float2 windDir = GhibliResolveWindDir();
                    float windStrength = GhibliResolveWindStrength();
                    float2 hDir = d.xz / max(length(d.xz), 0.001);
                    float cloudMask = 0.0;
                    float celField = 0.0;
                    float rimHighlight = 0.0;

                    if (_FreeGuySkyLutReady > 0.5)
                    {
                        float azAngle = atan2(d.z, d.x);
                        float lutU = azAngle / 6.2831853 + 0.5 + _FreeGuyTime * 0.00038 * (0.45 + 0.95 * windStrength);
                        float lutV = saturate((elev - 0.006) / 0.594);
                        float4 skyLut = SAMPLE_TEXTURE2D_LOD(_FreeGuySkyCathedralLUT, sampler_FreeGuySkyCathedralLUT, float2(lutU, lutV), 0);
                        cloudMask = skyLut.r;
                        if (cloudMask > 0.006)
                        {
                            float combN2X = skyLut.g * 2.0 - 1.0;
                            float2 sunHoriz = length(sunDir.xz) > 0.001 ? normalize(sunDir.xz) : float2(0.78, 0.62);
                            float sunSideAlign = dot(float2(-hDir.y, hDir.x), sunHoriz);
                            float baseGroundWeight = smoothstep(0.018, 0.105, elev);
                            celField = (skyLut.b + combN2X * sunSideAlign * 0.28) * (0.30 + 0.70 * baseGroundWeight);
                            rimHighlight = skyLut.a;
                        }
                    }
                    else
                    {
                        float covScale = (_FreeGuyAtmosphereExtra.w > 0.5 && _FreeGuyWeatherParams.w > 0.01) ? _FreeGuyWeatherParams.w : 1.0;
                        float effCoverage = clamp(_CloudCoverage * covScale, 0.12, 0.92);
                        float coverageLift = (effCoverage - 0.48) * 0.42;
                        float2 drift = windDir * (_FreeGuyTime * 0.0038 * (0.45 + 0.95 * windStrength));

                        float cathedralMass = SampleSkyAluFbm3(hDir * 1.95 - drift);
                        float cathedralSpire = pow(max(SampleSkyAluFbm3(hDir * 3.95 + float2(5.1, -2.8) - drift * 1.25), 0.0001), 1.35);
                        float lowHorizonBank = SampleSkyAluFbm3(hDir * 5.8 + float2(-3.2, 8.4) - drift * 0.85);

                        float towerTopElev =
                            0.105 +
                            smoothstep(0.28 - coverageLift, 0.74 - coverageLift * 0.5, cathedralMass) * (0.30 + overcast * 0.08) +
                            smoothstep(0.32 - coverageLift, 0.78 - coverageLift * 0.5, cathedralSpire) * 0.18 +
                            smoothstep(0.34 - coverageLift, 0.72, lowHorizonBank) * 0.06;

                        float azMono = (atan2(d.z, d.x) / 6.2831853 + 0.5) * 16.0;
                        float2 cauliUv1 = float2(azMono, elev * 7.2) - drift * 1.4;
                        float2 normMacro = float2(0.0, 1.0);
                        float puffMacro = SampleCauliflowerPuff2D(cauliUv1, 0.92, normMacro);
                        float brushTooth = SampleSkyNoiseLutLod0(cauliUv1 * 2.8 + float2(9.1, -4.4)).r - 0.5;

                        float heightRatio = elev / max(towerTopElev, 0.08);
                        float cauliflowerDensity = (1.0 - heightRatio) * 0.64 + puffMacro * 0.52 + brushTooth * 0.05 + coverageLift * 0.16;
                        float baseCondensation = smoothstep(0.010, 0.042 + brushTooth * 0.008, elev);
                        float cathedralPresence = smoothstep(0.26 - coverageLift, 0.52 - coverageLift * 0.5, max(cathedralMass, lowHorizonBank * 0.88));
                        cloudMask = smoothstep(0.42, 0.55, cauliflowerDensity) * baseCondensation * cathedralPresence;

                        if (cloudMask > 0.006)
                        {
                            float nz = sqrt(max(0.08, 1.0 - saturate(dot(normMacro, normMacro) * 0.92)));
                            float2 sunHoriz = length(sunDir.xz) > 0.001 ? normalize(sunDir.xz) : float2(0.78, 0.62);
                            float sunSideAlign = dot(float2(-hDir.y, hDir.x), sunHoriz);
                            float lobeSun = normMacro.x * sunSideAlign * 0.44 + (-normMacro.y) * 0.54 + nz * 0.36;
                            float baseGroundWeight = smoothstep(0.016, 0.088, elev);
                            float crownHeightWeight = saturate((elev - 0.016) / max(towerTopElev - 0.016, 0.08));
                            celField = (0.28 + 0.40 * lobeSun + 0.40 * crownHeightWeight + brushTooth * 0.10) * (0.36 + 0.64 * baseGroundWeight);
                            rimHighlight = saturate(smoothstep(0.48, 0.92, crownHeightWeight) * 0.65 + puffMacro * 0.35);
                        }
                    }

                    if (cloudMask > 0.006)
                    {
                        // Sculptural Studio Ghibli Cumulus Cathedral Palette (Wind Rises / Howl / Ponyo):
                        // Bright warm cream-white crowns (#FAFBF5, HDR 1.14..1.24) + rich sculpted periwinkle undersides (#8BA4D0/#B4C5E0)!
                        half3 dayBand1 = GhibliSRGB(0.9804, 0.9843, 0.9608); // #FAFBF5 sunlit cream-white crown
                        half3 dayBand2 = GhibliSRGB(0.8863, 0.9255, 0.9608); // #E2ECF5 luminous pearl mid-billow
                        half3 dayBand3 = GhibliSRGB(0.7059, 0.7725, 0.8784); // #B4C5E0 sculpted lavender-blue fold
                        half3 dayBand4 = GhibliSRGB(0.5451, 0.6431, 0.8157); // #8BA4D0 rich cool periwinkle base

                        // Diurnal / Sunset / Dawn / Night / Overcast dynamic bands from GhibliAtmosphereController
                        half3 dynBelly = (_FreeGuyAtmosphereExtra.w > 0.5)
                            ? GhibliResolveCloudUnderside()
                            : (half3)_CloudShadowTint.rgb * (half)lerp(0.28, 1.0, dayF);
                        half3 dynCrown = (_FreeGuyAtmosphereExtra.w > 0.5)
                            ? GhibliResolveCloudTop()
                            : (half3)_CloudTint.rgb * (half)lerp(0.32, 1.0, dayF);
                        half3 dynFold  = lerp(dynBelly, dynCrown, 0.38h);
                        half3 dynPearl = lerp(dynBelly, dynCrown, 0.76h);

                        half3 band1 = lerp(dynCrown, dayBand1, (half)dayClearWeight);
                        half3 band2 = lerp(dynPearl, dayBand2, (half)dayClearWeight);
                        half3 band3 = lerp(dynFold,  dayBand3, (half)dayClearWeight);
                        half3 band4 = lerp(dynBelly, dayBand4, (half)dayClearWeight);

                        // Crisp-soft Kazuo Oga 4-band painterly transitions (high 3D sculptural volume, zero banding!)
                        float stepBaseToFold  = smoothstep(0.18, 0.34, celField);
                        float stepFoldToPearl = smoothstep(0.38, 0.56, celField);
                        float stepPearlToSun  = smoothstep(0.60, 0.76, celField);

                        half3 cloudPigment = lerp(band4, band3, (half)stepBaseToFold);
                        cloudPigment = lerp(cloudPigment, band2, (half)stepFoldToPearl);
                        cloudPigment = lerp(cloudPigment, band1, (half)stepPearlToSun);

                        // Warm HDR sunlit crown lift (1.14..1.24 HDR Day / 1.18..1.28 HDR Sunset) so cloud rims catch gentle Bloom!
                        float crownGlowMask = saturate(stepPearlToSun * (0.68 + 0.32 * rimHighlight)) * (1.0 - overcast * 0.72);
                        float sunSilverLining = pow(max(sunDot, 0.0001), 3.2) * saturate(rimHighlight * 0.8 + stepPearlToSun * 0.45) * (1.0 - overcast * 0.65);

                        half3 warmCrownLift = lerp(GhibliSRGB(1.000, 0.992, 0.955), sunsetSunCore, (half)saturate(sunsetWeight + dawnWeight * 0.5));
                        float hdrCrownScale = lerp(1.0, lerp(1.20, 1.26, sunsetWeight), crownGlowMask * smoothstep(0.18, 0.68, dayF));
                        cloudPigment = lerp(cloudPigment, cloudPigment * warmCrownLift, (half)(crownGlowMask * 0.24)) * (half)hdrCrownScale;
                        cloudPigment += lerp(sunCol, sunsetSunCore, (half)sunsetWeight) * (half)(sunSilverLining * lerp(0.08, 0.24, smoothstep(0.10, 0.65, dayF)));

                        // Minimal horizon tie-in strictly at lowest 1.8 deg so horizon haze NEVER erases the cloud cathedrals!
                        cloudPigment = lerp(lerp(horizonSolar, cloudPigment, 0.64h), cloudPigment, (half)smoothstep(0.008, 0.036, elev));
                        // Soft HDR ceiling preserves velvety bloom without harsh specular clipping
                        cloudPigment = min(cloudPigment, half3(1.34h, 1.30h, 1.24h));

                        skyCol = lerp(skyCol, cloudPigment, (half)saturate(cloudMask * 0.98));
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
