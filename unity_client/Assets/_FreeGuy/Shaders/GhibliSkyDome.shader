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

                half3 baseZenith  = GhibliResolveSkyZenith();
                half3 baseMidSky  = GhibliResolveSkyMid();
                half3 baseHorizon = GhibliResolveSkyHorizon();
                half3 sunCol      = GhibliResolveSunColor();
                float3 sunDir     = GhibliResolveSunDir();
                float dayF        = GhibliSafeDayFactor();
                float overcast    = saturate(_FreeGuyAtmosphereExtra.z);

                // Studio Ghibli Kazuo Oga poster-color cerulean-turquoise daytime palette (Ref 3 & Ref 7):
                // #157ec2 zenith -> #2da4cf mid-sky -> #8ad9e2 luminous aqua-cream horizon
                float posterDayWeight = smoothstep(0.76, 0.94, dayF) * (1.0 - overcast * 0.88);
                half3 posterZenith  = GhibliSRGB(0.0824, 0.4941, 0.7608); // #157ec2
                half3 posterMidSky  = GhibliSRGB(0.1765, 0.6431, 0.8118); // #2da4cf
                half3 posterHorizon = GhibliSRGB(0.5412, 0.8510, 0.8863); // #8ad9e2

                half3 zenith  = lerp(baseZenith, posterZenith, (half)posterDayWeight);
                half3 midSky  = lerp(baseMidSky, posterMidSky, (half)posterDayWeight);
                half3 horizon = lerp(baseHorizon, posterHorizon, (half)posterDayWeight);

                // 1. Multi-Band Studio Ghibli / Kazuo Oga Gouache Sky Gradient
                float lowerMix = smoothstep(-0.01, 0.22, elev);
                float upperMix = smoothstep(0.18, 0.68, elev);
                half3 skyCol = lerp(horizon, midSky, (half)lowerMix);
                skyCol = lerp(skyCol, zenith, (half)upperMix);

                // Below horizon blends cleanly into distant valley mist
                if (d.y < 0.0)
                {
                    half3 nadirTint = lerp(GhibliSRGB(0.08, 0.14, 0.26), GhibliSRGB(0.42, 0.72, 0.80), (half)dayF);
                    skyCol = lerp(horizon, nadirTint, (half)saturate(-d.y * 3.2));
                }

                // 2. Solar Mie Aureole, Sunrise/Sunset Apricot Horizon Band & Crisp-Soft Sun / Moon Disc
                float sunDot = saturate(dot(d, sunDir));
                float clearDiscMask = 1.0 - overcast * 0.88;
                float mieAureole = (pow(max(sunDot, 0.0001), 6.5) * 0.22 + pow(max(sunDot, 0.0001), 26.0) * 0.18) * (1.0 - overcast * 0.65);
                float sunDisc = smoothstep(0.9985, 0.9994, dot(d, sunDir)) * clearDiscMask;

                // Warm low-sun horizon blush during dawn & golden_sunset
                float lowSunFactor = saturate(1.0 - abs(dayF - 0.64) * 2.4) * (1.0 - overcast * 0.7);
                float horizonBlush = (1.0 - smoothstep(0.0, 0.30, abs(elev))) * pow(max(sunDot, 0.0001), 2.2) * lowSunFactor;

                skyCol += sunCol * (half)(mieAureole * (0.24 + 0.66 * dayF) + horizonBlush * 0.24);
                skyCol += lerp(GhibliSRGB(0.92, 0.96, 1.0), sunCol, (half)smoothstep(0.05, 0.35, dayF))
                    * (half)(sunDisc * lerp(0.95, 1.45, dayF));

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

                // 5. Towering Kazuo Oga Multi-Lobed Cumulonimbus Cloud Cathedrals & Mid-Sky Cumulus Puffs (Ref 3 & Ref 7)
                //    Stepped 4-band gouache cel-shading:
                //    #fffef5 sunlit cauliflower tops -> #dfeff3 warm pearl-aqua -> #96b8cf periwinkle folds -> #6f95b2 flat base
                if (elev > 0.006 && elev < 0.62)
                {
                    float2 windDir = GhibliResolveWindDir();
                    float windStrength = GhibliResolveWindStrength();
                    float covScale = (_FreeGuyAtmosphereExtra.w > 0.5 && _FreeGuyWeatherParams.w > 0.01) ? _FreeGuyWeatherParams.w : 1.0;
                    float effCoverage = clamp(_CloudCoverage * covScale, 0.12, 0.92);
                    float coverageLift = (effCoverage - 0.48) * 0.42;

                    float2 hDir = d.xz / max(length(d.xz), 0.001);
                    float2 drift = windDir * (_FreeGuyTime * 0.0038 * (0.45 + 0.95 * windStrength));

                    // Seamless 360-degree horizon cumulonimbus cathedral massifs + soaring central spires
                    float cathedralMass = SampleSkyAluFbm3(hDir * 2.15 - drift);
                    float cathedralSpire = pow(max(SampleSkyAluFbm3(hDir * 4.35 + float2(5.1, -2.8) - drift * 1.25), 0.0001), 1.35);
                    float lowHorizonBank = SampleSkyAluFbm3(hDir * 6.4 + float2(-3.2, 8.4) - drift * 0.85);

                    float towerTopElev =
                        0.060 +
                        smoothstep(0.35 - coverageLift, 0.77 - coverageLift * 0.5, cathedralMass) * (0.27 + overcast * 0.08) +
                        smoothstep(0.45 - coverageLift, 0.83 - coverageLift * 0.5, cathedralSpire) * 0.22 +
                        smoothstep(0.40 - coverageLift, 0.74, lowHorizonBank) * 0.07;

                    float arcCoord = dot(hDir, float2(0.82, -0.57)) * 4.2 + dot(hDir, float2(0.57, 0.82)) * 2.9;
                    float2 cauliUv1 = float2(arcCoord * 1.55, elev * 8.2) - drift * 1.4;
                    float2 cauliUv2 = float2(arcCoord * 3.35 + 4.7, elev * 17.5 - 2.3) - drift * 2.1;

                    float2 normMacro = float2(0.0, 1.0);
                    float2 normFloret = float2(0.0, 1.0);
                    float puffMacro = SampleCauliflowerPuff2D(cauliUv1, 0.86, normMacro);
                    float puffFloret = SampleCauliflowerPuff2D(cauliUv2, 0.78, normFloret);
                    float brushTooth = SampleSkyAluFbm3(cauliUv2 * 2.8 + float2(9.1, -4.4)) - 0.5;

                    float heightRatio = elev / max(towerTopElev, 0.06);
                    float cauliflowerDensity =
                        (1.0 - heightRatio) * 0.68 +
                        puffMacro * 0.44 +
                        puffFloret * 0.20 +
                        brushTooth * 0.045 +
                        coverageLift * 0.16;
                    float baseCondensation = smoothstep(0.010, 0.032 + brushTooth * 0.008, elev);
                    float cathedralPresence = smoothstep(0.33 - coverageLift, 0.53 - coverageLift * 0.5, max(cathedralMass, lowHorizonBank * 0.92));
                    float cathedralMask = smoothstep(0.47, 0.52, cauliflowerDensity) * baseCondensation * cathedralPresence;

                    // Detached Ref 7 Kiki flat-bottomed mid-sky cumulus puffs floating in open cerulean bays
                    float midPuffMask = 0.0;
                    float2 midPuffNorm = float2(0.0, 1.0);
                    if (elev > 0.16 && elev < 0.50)
                    {
                        float2 midUv = float2(arcCoord * 1.95 - 3.4, (elev - 0.18) * 10.5) - drift * 1.85;
                        float midEnvelope = SampleSkyAluFbm3(hDir * 3.6 + float2(-6.1, 4.3) - drift * 1.5);
                        float midPuff = SampleCauliflowerPuff2D(midUv, 0.82, midPuffNorm);
                        float midFlatBase = smoothstep(0.185, 0.215 + brushTooth * 0.010, elev);
                        float midHeightFade = 1.0 - smoothstep(0.28, 0.46, elev);
                        float midDensity = midPuff * 0.62 + midHeightFade * 0.46 + brushTooth * 0.05;
                        midPuffMask = smoothstep(0.54, 0.60, midDensity) * midFlatBase * smoothstep(0.56 - coverageLift, 0.70, midEnvelope);
                    }

                    float cloudMask = max(cathedralMask, midPuffMask);
                    if (cloudMask > 0.008)
                    {
                        bool useMidPuff = (midPuffMask > cathedralMask);
                        float2 combN2 = useMidPuff ? midPuffNorm : lerp(normMacro, normFloret, 0.36);
                        float nz = sqrt(max(0.08, 1.0 - saturate(dot(combN2, combN2) * 0.92)));
                        float2 sunHoriz = length(sunDir.xz) > 0.001 ? normalize(sunDir.xz) : float2(0.78, 0.62);
                        float sunSideAlign = dot(float2(-hDir.y, hDir.x), sunHoriz);
                        float lobeSun = combN2.x * sunSideAlign * 0.52 + (-combN2.y) * 0.58 + nz * 0.34;

                        float localBaseY = useMidPuff ? 0.188 : 0.014;
                        float localTopY  = useMidPuff ? 0.390 : max(towerTopElev, 0.10);
                        float baseGroundWeight = smoothstep(localBaseY, localBaseY + 0.062, elev);
                        float crownHeightWeight = saturate((elev - localBaseY) / max(localTopY - localBaseY, 0.06));

                        float celField =
                            (0.34 + 0.42 * lobeSun + 0.36 * crownHeightWeight + brushTooth * 0.13) *
                            (0.34 + 0.66 * baseGroundWeight);

                        // Exact 4-band Kazuo Oga daytime cumulonimbus palette
                        half3 dayBand1 = GhibliSRGB(1.0000, 0.9961, 0.9608); // #fffef5 sunlit cauliflower tops
                        half3 dayBand2 = GhibliSRGB(0.8745, 0.9373, 0.9529); // #dfeff3 warm pearl-aqua
                        half3 dayBand3 = GhibliSRGB(0.5882, 0.7216, 0.8118); // #96b8cf periwinkle interior folds
                        half3 dayBand4 = GhibliSRGB(0.4353, 0.5843, 0.6980); // #6f95b2 flat atmospheric cloud base

                        // Diurnal / weather adaptation for dawn, golden sunset, night & monsoon overcast
                        half3 dynBelly = (_FreeGuyAtmosphereExtra.w > 0.5)
                            ? GhibliResolveCloudUnderside()
                            : (half3)_CloudShadowTint.rgb * (half)lerp(0.28, 1.0, dayF);
                        half3 dynCrown = (_FreeGuyAtmosphereExtra.w > 0.5)
                            ? GhibliResolveCloudTop()
                            : (half3)_CloudTint.rgb * (half)lerp(0.32, 1.0, dayF);
                        half3 dynFold  = lerp(dynBelly, dynCrown, 0.34h);
                        half3 dynPearl = lerp(dynBelly, dynCrown, 0.74h);

                        half3 band1 = lerp(dynCrown, dayBand1, (half)posterDayWeight);
                        half3 band2 = lerp(dynPearl, dayBand2, (half)posterDayWeight);
                        half3 band3 = lerp(dynFold,  dayBand3, (half)posterDayWeight);
                        half3 band4 = lerp(dynBelly, dayBand4, (half)posterDayWeight);

                        float stepBaseToFold  = smoothstep(0.24, 0.29, celField);
                        float stepFoldToPearl = smoothstep(0.49, 0.54, celField);
                        float stepPearlToSun  = smoothstep(0.71, 0.76, celField);

                        half3 cloudPigment = lerp(band4, band3, (half)stepBaseToFold);
                        cloudPigment = lerp(cloudPigment, band2, (half)stepFoldToPearl);
                        cloudPigment = lerp(cloudPigment, band1, (half)stepPearlToSun);

                        float silverLining = pow(max(sunDot, 0.0001), 4.0) * stepPearlToSun * (0.25 + 0.75 * dayF) * (1.0 - overcast * 0.5);
                        cloudPigment += sunCol * (half)(silverLining * 0.08);

                        // Gentle horizon tie-in strictly at the lowest 2 degrees while keeping cauliflower crowns crisp
                        cloudPigment = lerp(lerp(horizon, cloudPigment, 0.58h), cloudPigment, (half)smoothstep(0.008, 0.055, elev));
                        // Keep below URP 1.02 Bloom threshold while preserving crisp #fffef5 vs #dfeff3 band separation
                        cloudPigment = min(cloudPigment, half3(1.005h, 1.000h, 0.968h));

                        skyCol = lerp(skyCol, cloudPigment, (half)saturate(cloudMask * 0.97));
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
