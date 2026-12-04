#ifndef FREEGUY_GHIBLI_LIGHTING_INCLUDED
#define FREEGUY_GHIBLI_LIGHTING_INCLUDED

#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
#include "Packages/com.unity.render-pipelines.core/ShaderLibrary/Color.hlsl"

// Global atmospheric uniforms updated O(1) per frame by GhibliAtmosphereController.cs (all RGBs in Linear space)
float  _FreeGuyTime;
float4 _FreeGuySunDir;           // xyz = normalized direction TOWARD sun/moon (+Y up)
float4 _FreeGuySunColor;         // linear rgb, w = sun intensity scale
float4 _FreeGuySkyZenith;        // linear rgb
float4 _FreeGuySkyMid;           // linear rgb
float4 _FreeGuySkyHorizon;       // linear rgb
float4 _FreeGuyCloudTop;         // linear rgb cumulus sunlit crown tint
float4 _FreeGuyCloudUnderside;   // linear rgb cumulus shadow belly tint
float  _FreeGuyDayFactor;        // 1.0 = midday, 0.06 = moonlit night
float  _FreeGuyWetness;          // 0.0 = dry, 1.0 = monsoon rain sheen
float4 _FreeGuyWindParams;       // xy = normalized windDirXZ, z = windStrength
float  _FreeGuyMistDensity;      // valley mist density [0.025 .. 0.85]
float  _FreeGuyRiverBaseY;       // 42.0m tailrace datum
float4 _FreeGuyWeatherParams;    // x = rainIntensity, y = rainbowIntensity, z = starIntensity, w = cloudCoverageScale
float4 _FreeGuyAtmosphereExtra;  // x = nocturnalGlow, y = lightningFlash, z = overcastDesat, w = activeFlag (1.0 when initialized)

TEXTURE2D(_FreeGuyNoiseLUT);
SAMPLER(sampler_FreeGuyNoiseLUT);
float  _FreeGuyNoiseLutReady;
TEXTURE2D(_FreeGuyVoronoiLUT);
SAMPLER(sampler_FreeGuyVoronoiLUT);
float  _FreeGuyVoronoiLutReady;
TEXTURE2D(_FreeGuySkyCathedralLUT);
SAMPLER(sampler_FreeGuySkyCathedralLUT);
float  _FreeGuySkyLutReady;
float  _FreeGuyQualityLevel;     // 0 = Fast, 1 = Balanced, 2 = High

float GhibliEffectiveQuality()
{
    return (_FreeGuyAtmosphereExtra.w > 0.5) ? _FreeGuyQualityLevel : 2.0;
}

half3 GhibliSRGB(float r, float g, float b)
{
    return (half3)SRGBToLinear((real3)saturate(float3(r, g, b)));
}

half3 GhibliSRGB3(float3 srgb)
{
    return (half3)SRGBToLinear((real3)saturate(srgb));
}

float GhibliSafeDayFactor()
{
    bool initialized = (_FreeGuyAtmosphereExtra.w > 0.5) || (_FreeGuyDayFactor > 0.001) || (_FreeGuyTime > 0.001);
    return initialized ? saturate(_FreeGuyDayFactor) : 1.0;
}

float3 GhibliResolveSunDir()
{
    if (dot(_FreeGuySunDir.xyz, _FreeGuySunDir.xyz) > 0.001)
    {
        return normalize(_FreeGuySunDir.xyz);
    }
    Light mainLight = GetMainLight();
    if (dot(mainLight.direction, mainLight.direction) > 0.001)
    {
        return normalize(mainLight.direction);
    }
    return normalize(float3(0.54, 0.72, 0.43));
}

half3 GhibliResolveSunColor()
{
    return dot(_FreeGuySunColor.rgb, _FreeGuySunColor.rgb) > 0.0001
        ? (half3)_FreeGuySunColor.rgb
        : GhibliSRGB(1.000, 0.953, 0.820); // #fff3d1
}

half3 GhibliResolveSkyZenith()
{
    return dot(_FreeGuySkyZenith.rgb, _FreeGuySkyZenith.rgb) > 0.0001
        ? (half3)_FreeGuySkyZenith.rgb
        : GhibliSRGB(0.129, 0.447, 0.800); // #2172cc
}

half3 GhibliResolveSkyHorizon()
{
    return dot(_FreeGuySkyHorizon.rgb, _FreeGuySkyHorizon.rgb) > 0.0001
        ? (half3)_FreeGuySkyHorizon.rgb
        : GhibliSRGB(0.824, 0.941, 0.969); // #d2f0f7
}

half3 GhibliResolveSkyMid()
{
    if (dot(_FreeGuySkyMid.rgb, _FreeGuySkyMid.rgb) > 0.0001)
    {
        return (half3)_FreeGuySkyMid.rgb;
    }
    return lerp(GhibliResolveSkyHorizon(), GhibliResolveSkyZenith(), 0.48h);
}

half3 GhibliResolveCloudTop()
{
    return dot(_FreeGuyCloudTop.rgb, _FreeGuyCloudTop.rgb) > 0.0001
        ? (half3)_FreeGuyCloudTop.rgb
        : GhibliSRGB(1.000, 0.992, 0.965); // #fffdf6
}

half3 GhibliResolveCloudUnderside()
{
    return dot(_FreeGuyCloudUnderside.rgb, _FreeGuyCloudUnderside.rgb) > 0.0001
        ? (half3)_FreeGuyCloudUnderside.rgb
        : GhibliSRGB(0.580, 0.682, 0.878); // #94aee0
}

// Perceptual sRGB-space saturation ceiling so Kazuo Oga greens stay radiant & lush without synthetic neon
half3 ClampGhibliPerceptualSaturation(half3 linearRgb, float maxPerceptualSat)
{
    float3 srgb = (float3)LinearToSRGB((real3)max((float3)linearRgb, float3(0.0, 0.0, 0.0)));
    float maxC = max(srgb.r, max(srgb.g, srgb.b));
    float minC = min(srgb.r, min(srgb.g, srgb.b));
    float sat = (maxC - minC) / max(maxC, 0.0001);
    if (sat <= maxPerceptualSat)
    {
        return linearRgb;
    }
    float luma = dot(srgb, float3(0.299, 0.587, 0.114));
    float3 clampedSrgb = lerp(float3(luma, luma, luma), srgb, maxPerceptualSat / sat);
    return (half3)SRGBToLinear((real3)saturate(clampedSrgb));
}

// C1-continuous soft highlight shoulder keeping matte gouache diffuse below Bloom threshold (1.02)
// so cream concrete & ivory cumulus domes preserve 3D sculptural shading instead of clipping flat white.
half3 SoftGouacheHighlightRollOff(half3 col)
{
    float3 x = max((float3)col, float3(0.0, 0.0, 0.0));
    const float knee = 0.76;
    const float headroom = 0.23; // asymptote = 0.99 < 1.02 Bloom threshold
    float3 over = max(x - knee, float3(0.0, 0.0, 0.0));
    float3 compressed = knee + (headroom * over) / (headroom + over);
    return (half3)lerp(x, compressed, step(float3(knee, knee, knee), x));
}

float GhibliHash21(float2 p)
{
    float2 q = frac(p * float2(127.1, 311.7));
    q += dot(q, q + 34.23);
    return frac(q.x * q.y);
}

float GhibliNoise2D(float2 p)
{
    float result = 0.0;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        result = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0).r;
    }
    else
    {
        float2 i = floor(p);
        float2 f = frac(p);
        float2 u = f * f * (3.0 - 2.0 * f);

        float a = GhibliHash21(i);
        float b = GhibliHash21(i + float2(1.0, 0.0));
        float c = GhibliHash21(i + float2(0.0, 1.0));
        float d = GhibliHash21(i + float2(1.0, 1.0));

        result = lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
    }
    return result;
}

// Domain-rotated 3-octave FBM for hand-painted Kazuo Oga gouache brush grain (zero grid artifacts)
float GhibliFbm2D(float2 p)
{
    float result = 0.0;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        result = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0).g;
    }
    else
    {
        float val = 0.0;
        float amp = 0.52;
        float2 q = p;
        [unroll]
        for (int i = 0; i < 3; i++)
        {
            val += amp * GhibliNoise2D(q);
            float2 rq = float2(0.80 * q.x - 0.60 * q.y, 0.60 * q.x + 0.80 * q.y);
            q = rq * 2.07 + float2(13.7, 29.3);
            amp *= 0.5;
        }
        result = val;
    }
    return result;
}

// 4-octave domain-rotated FBM for hero cliff strata & cumulonimbus billow detail
float GhibliFbm4(float2 p)
{
    float result = 0.0;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        result = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0).g;
    }
    else
    {
        float val = 0.0;
        float amp = 0.52;
        float2 q = p;
        [unroll]
        for (int i = 0; i < 4; i++)
        {
            val += amp * GhibliNoise2D(q);
            float2 rq = float2(0.80 * q.x - 0.60 * q.y, 0.60 * q.x + 0.80 * q.y);
            q = rq * 2.05 + float2(19.1, 7.7);
            amp *= 0.5;
        }
        result = val;
    }
    return result;
}

// Directional Kazuo Oga dry-brush canvas paper tooth
float GhibliBrushGrain(float2 p)
{
    float result = 0.0;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        result = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0).b;
    }
    else
    {
        float2 stretched = float2(p.x * 1.65 + p.y * 0.45, p.y * 0.85 - p.x * 0.35);
        float coarse = GhibliFbm2D(stretched * 0.55);
        float fine = GhibliNoise2D(stretched * 3.4);
        result = lerp(coarse, fine, 0.35);
    }
    return result;
}

float2 GhibliHash22(float2 p)
{
    float3 p3 = frac(float3(p.xyx) * float3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.xx + p3.yz) * p3.zy);
}

// Hand-chiseled cellular Voronoi flagstones & rounded river pebbles (zero derivative instructions)
// Uses 256x256 seamless periodic _FreeGuyVoronoiLUT (1 bilinear tap) when bound, with procedural 3x3 fallback.
float GhibliCobbleVoronoi(
    float2 p,
    float jitter,
    out float outEdgeDist,
    out float outCellHash,
    out float2 outPillowGrad)
{
    if (_FreeGuyVoronoiLutReady > 0.5)
    {
        float4 lut = SAMPLE_TEXTURE2D_LOD(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, p * 0.0625, 0);
        outEdgeDist = lut.r * 0.8;
        outCellHash = lut.g;
        outPillowGrad = lut.ba * 2.0 - 1.0;
        return length(outPillowGrad);
    }

    float2 ip = floor(p);
    float2 fp = frac(p);

    float d1 = 8.0;
    float d2 = 8.0;
    float bestHash = 0.5;
    float2 bestVec = float2(0.0, 0.0);

    [unroll]
    for (int j = -1; j <= 1; j++)
    {
        [unroll]
        for (int i = -1; i <= 1; i++)
        {
            float2 nb = float2((float)i, (float)j);
            float2 rnd = GhibliHash22(ip + nb);
            float2 site = nb + 0.5 + (rnd - 0.5) * jitter;
            float2 diff = fp - site; // points outward from stone center toward sample
            float dist = length(diff);
            if (dist < d1)
            {
                d2 = d1;
                d1 = dist;
                bestVec = diff;
                bestHash = frac(rnd.x * 0.63 + rnd.y * 0.37);
            }
            else if (dist < d2)
            {
                d2 = dist;
            }
        }
    }

    outEdgeDist = max(0.0, d2 - d1);
    outCellHash = bestHash;
    outPillowGrad = bestVec;
    return d1;
}

// Close-up (< 25m) Kazuo Oga directional wood-grain & masonry brush fiber for architecture & craft props.
// Protects glowing windows, pure-white eye catchlights, dark pupils, and character skin tones.
void ApplyGhibliCloseUpArchMicroDetail(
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
    float closeFade = 1.0 - smoothstep(8.5, 25.0, camDist);
    float glowGuard = 1.0 - smoothstep(0.20, 0.48, nightGlowMask);
    float envWeight = closeFade * glowGuard;
    if (envWeight <= 0.002)
    {
        return;
    }

    float fineFade = 1.0 - smoothstep(4.5, 14.5, camDist);
    float baseLuma = dot((float3)baseAlbedoLinear, float3(0.2126, 0.7152, 0.0722));

    // Preserve razor-crisp pure-white eye catchlights (> 0.82) & jet-black irises (< 0.022),
    // and soften grain on MPB-tinted character skin/attire so villager portraits stay velvety smooth.
    float lumaGuard = smoothstep(0.018, 0.055, baseLuma) * (1.0 - smoothstep(0.78, 0.90, baseLuma));
    float tintDelta = abs(instTint.r - 1.0) + abs(instTint.g - 1.0) + abs(instTint.b - 1.0);
    float charSoftener = lerp(1.0, 0.22, saturate(tintDelta * 3.5));
    float strength = envWeight * lumaGuard * charSoftener;
    if (strength <= 0.002)
    {
        return;
    }

    float3 absN = abs(normalWS);
    float3 triW = pow(max(absN, float3(0.001, 0.001, 0.001)), 4.0);
    triW /= max(0.0001, triW.x + triW.y + triW.z);

    // Warm timber / teak stilt / loom frame / bamboo wall detection (R > B * 1.40, warm amber-brown chroma)
    float rCh = (float)baseAlbedoLinear.r;
    float gCh = (float)baseAlbedoLinear.g;
    float bCh = max((float)baseAlbedoLinear.b, 0.001);
    float woodChroma = smoothstep(1.36, 1.85, rCh / bCh) * smoothstep(1.10, 1.38, gCh / bCh);
    float woodMask = woodChroma * (1.0 - smoothstep(0.46, 0.68, baseLuma));

    // 1. Directional Gouache Wood-Grain & Split-Bamboo Bristle Fiber (stilts, looms, rafters, boats)
    float sideSpan = positionWS.x * triW.z + positionWS.z * triW.x;
    float2 woodVertUV = float2(sideSpan * 12.5 + sin(positionWS.y * 1.7) * 0.28, positionWS.y * 1.85);
    float2 woodPlanarUV = float2(positionWS.x * 2.1 + sin(positionWS.z * 2.4) * 0.22, positionWS.z * 11.8);
    float2 woodUV = lerp(woodVertUV, woodPlanarUV, triW.y);

    float woodWarp = GhibliFbm2D(woodUV * 0.42 + float2(3.7, -5.1));
    float growthRing = 0.5 + 0.5 * sin((woodUV.x * 0.62 + woodWarp * 2.35) * 6.2831853);
    float fineBristle = GhibliNoise2D(float2(woodUV.x * 2.8, woodUV.y * 4.2) + float2(9.2, 1.4));
    float woodFiber = lerp(growthRing * 0.68 + woodWarp * 0.32, fineBristle, 0.36 * fineFade) - 0.5;

    half3 woodWarmShift = half3(
        1.0h + (half)(woodFiber * 0.19 * strength),
        1.0h + (half)(woodFiber * 0.15 * strength),
        1.0h + (half)(woodFiber * 0.09 * strength));

    // 2. Triplanar Masonry, Dressed Concrete Pier & Earthenware Gouache Wash (bridge piers, dam, hearths)
    float2 masX = positionWS.zy * 2.35;
    float2 masZ = positionWS.xy * 2.35 + float2(7.3, -2.9);
    float2 masY = positionWS.xz * 2.35 + float2(-4.1, 8.6);
    float masCoarse = GhibliFbm2D(masX) * triW.x + GhibliFbm2D(masY) * triW.y + GhibliFbm2D(masZ) * triW.z;
    float masStipple = (GhibliBrushGrain(masX * 2.4) * triW.x
        + GhibliBrushGrain(masY * 2.4) * triW.y
        + GhibliBrushGrain(masZ * 2.4) * triW.z);
    // Subtle horizontal formwork / stone-course lift band on vertical piers & pilasters
    float liftCourse = (1.0 - triW.y) * (0.5 + 0.5 * sin(positionWS.y * 5.2 + masCoarse * 1.8));
    float masonryTex = (masCoarse * 0.56 + lerp(0.5, masStipple, fineFade) * 0.30 + liftCourse * 0.14) - 0.5;

    half3 masonryShift = half3(
        1.0h + (half)(masonryTex * 0.13 * strength),
        1.0h + (half)(masonryTex * 0.11 * strength),
        1.0h + (half)(masonryTex * 0.08 * strength));

    baseAlbedoLinear *= lerp(masonryShift, woodWarmShift, (half)woodMask);

    // Subtle gouache normal micro-tooth so raking sun & hearthlight catch wood fibers & stone courses
    float microRelief = lerp(masonryTex * 0.030, woodFiber * 0.045, woodMask) * strength;
    float3 tangPerturb = float3(microRelief * (triW.z + 0.5 * triW.y), 0.0, -microRelief * (triW.x + 0.5 * triW.y));
    normalWS = normalize(normalWS + tangPerturb);
}

// Shared wind direction & strength resolvers with safe studio defaults when globals are uninitialized
float2 GhibliResolveWindDir()
{
    float lenSq = dot(_FreeGuyWindParams.xy, _FreeGuyWindParams.xy);
    return (lenSq > 0.0001) ? (_FreeGuyWindParams.xy * rsqrt(lenSq)) : normalize(float2(0.82, -0.57));
}

float GhibliResolveWindStrength()
{
    return (_FreeGuyAtmosphereExtra.w > 0.5 || _FreeGuyWindParams.z > 0.01)
        ? max(0.06, _FreeGuyWindParams.z)
        : 0.46;
}

// Canonical Studio Ghibli "The Wind Rises" (Kaze Tachinu / Kazuo Oga) Meadow Palette (precomputed exact linear RGB)
half3 GhibliWindRisesRootViridian()  { return half3(0.0357h, 0.1587h, 0.0295h); } // #356f30
half3 GhibliWindRisesTroughEmerald() { return half3(0.0579h, 0.2350h, 0.0383h); } // #448537
half3 GhibliWindRisesMidMeadow()     { return half3(0.1122h, 0.3711h, 0.0466h); } // #5ea43d
half3 GhibliWindRisesSpringBody()    { return half3(0.1385h, 0.4339h, 0.0529h); } // #68b041
half3 GhibliWindRisesLushMeadow()    { return half3(0.1682h, 0.4800h, 0.0579h); } // #72b844
half3 GhibliWindRisesGustCrest()     { return half3(0.4132h, 0.7446h, 0.1122h); } // #ace05e
half3 GhibliWindRisesRimTip()        { return half3(0.5639h, 0.8317h, 0.1780h); } // #c6eb75

// Shared wind-combed FBM wildflower drift swaths (driftFreqXZ = [0.055, 0.11]) for seamless 3D + terrain melt
void SampleGhibliWindCombedWildflowerDrifts(float2 worldXZ, out float outWhiteCrest01, out float outSalmonRose01)
{
    float2 d = GhibliResolveWindDir();
    float alongW = dot(worldXZ, d);
    float acrossW = worldXZ.x * (-d.y) + worldXZ.y * d.x;
    float warp = GhibliFbm2D(worldXZ * 0.024 + float2(4.3, -7.1)) * 2.4;

    float whiteRaw = GhibliFbm2D(float2(alongW * 0.055 + warp, acrossW * 0.11 - 5.2));
    float roseRaw  = GhibliFbm2D(float2(alongW * 0.055 - 11.7 + warp * 0.8, acrossW * 0.11 + 8.9));
    float fineLace = GhibliNoise2D(worldXZ * 1.45 + float2(3.1, -8.4));

    outWhiteCrest01 = smoothstep(0.54, 0.75, whiteRaw) * smoothstep(0.38, 0.80, fineLace);
    outSalmonRose01 = smoothstep(0.53, 0.74, roseRaw) * smoothstep(0.42, 0.82, fineLace);
}

// Multi-species Howl's Moving Castle / Kiki alpine flower-sea dabs (white lace, salmon cosmos, golden buttercup, violet lupine)
void SampleGhibliAlpineFlowerSea(
    float2 worldXZ,
    out float outWhiteCrest01,
    out float outSalmonRose01,
    out float outButtercup01,
    out float outVioletLupine01)
{
    SampleGhibliWindCombedWildflowerDrifts(worldXZ, outWhiteCrest01, outSalmonRose01);

    float2 d = GhibliResolveWindDir();
    float alongW = dot(worldXZ, d);
    float acrossW = worldXZ.x * (-d.y) + worldXZ.y * d.x;
    float warp = GhibliFbm2D(worldXZ * 0.021 + float2(-6.4, 3.8)) * 2.1;

    float goldRaw   = GhibliFbm2D(float2(alongW * 0.048 + 7.3 + warp * 0.75, acrossW * 0.095 - 12.4));
    float violetRaw = GhibliFbm2D(float2(alongW * 0.062 - 16.2 + warp * 0.65, acrossW * 0.125 + 14.1));
    float petalDab  = GhibliNoise2D(worldXZ * 1.85 + float2(-5.7, 4.9));

    outButtercup01    = smoothstep(0.56, 0.76, goldRaw) * smoothstep(0.44, 0.84, petalDab);
    outVioletLupine01 = smoothstep(0.60, 0.79, violetRaw) * smoothstep(0.48, 0.86, petalDab);
}

// Exact GPU counterpart to WindField.SampleTravelingWindGust on CPU
float SampleTravelingWindGust(float2 worldXZ, float timeSec, float2 windDir, float windStrength)
{
    float dirLen = max(length(windDir), 0.0001);
    float2 d = windDir / dirLen;
    float along = dot(worldXZ, d);
    float across = worldXZ.x * (-d.y) + worldXZ.y * d.x;

    float warp = sin(across * 0.026 + timeSec * 0.42) * 1.35;
    float primaryWave = sin(along * 0.038 - timeSec * 1.65 + warp);
    float secondaryWave = sin(along * 0.089 - timeSec * 2.75 + across * 0.034);
    float microFlutter = sin(along * 0.22 - timeSec * 4.4 + across * 0.17);

    float rawEnv = saturate(0.5 + 0.5 * (primaryWave * 0.62 + secondaryWave * 0.38));
    float gustSwell = rawEnv * rawEnv * (3.0 - 2.0 * rawEnv);
    float strengthScale = max(0.05, windStrength);

    return (0.18 + 0.82 * gustSwell + 0.14 * microFlutter * gustSwell) * strengthScale;
}

// WGSL/WebGPU-safe traveling hillside breeze sampler driven by _FreeGuyTime & _FreeGuyWindParams.
// Outputs normalized [0..1] gustCrest01 for Kazuo Oga wind-crest chartreuse-ivory sheen (#dcefa0).
float SampleGhibliTravelingGustPhase(float2 worldXZ, float phaseOffsetSec, out float gustCrest01)
{
    gustCrest01 = 0.0;
    float2 d = GhibliResolveWindDir();
    float windStrength = GhibliResolveWindStrength();
    float timeSec = _FreeGuyTime + phaseOffsetSec;

    float along = dot(worldXZ, d);
    float across = worldXZ.x * (-d.y) + worldXZ.y * d.x;

    float warp = sin(across * 0.026 + timeSec * 0.42) * 1.35;
    float primaryWave = sin(along * 0.038 - timeSec * 1.65 + warp);
    float secondaryWave = sin(along * 0.089 - timeSec * 2.75 + across * 0.034);
    float microFlutter = sin(along * 0.22 - timeSec * 4.4 + across * 0.17);

    float rawEnv = saturate(0.5 + 0.5 * (primaryWave * 0.62 + secondaryWave * 0.38));
    float gustSwell = rawEnv * rawEnv * (3.0 - 2.0 * rawEnv);

    float crestWave = smoothstep(0.36, 0.90, gustSwell + microFlutter * 0.08);
    gustCrest01 = saturate(crestWave * saturate(windStrength * 1.45));

    float strengthScale = max(0.05, windStrength);
    return (0.18 + 0.82 * gustSwell + 0.14 * microFlutter * gustSwell) * strengthScale;
}

float SampleGhibliTravelingGust(float2 worldXZ, out float gustCrest01)
{
    return SampleGhibliTravelingGustPhase(worldXZ, 0.0, gustCrest01);
}

float SampleTravelingCloudShadow(float2 worldXZ, float timeSec)
{
    float result = 1.0;
    if (GhibliEffectiveQuality() >= 0.5)
    {
        float dayF = GhibliSafeDayFactor();
        float overcast = saturate(_FreeGuyAtmosphereExtra.z);
        float wetness = saturate(_FreeGuyWetness);
        float dayGate = dayF * smoothstep(0.12, 0.34, dayF) * (1.0 - overcast * 0.75) * (1.0 - wetness * 0.85);
        if (dayGate > 0.005)
        {
            float2 windDir = GhibliResolveWindDir();
            // Macro-scale Howl's Moving Castle cumulonimbus shadow field gliding slowly across hillsides
            float2 drift = worldXZ * 0.0038 - windDir * (timeSec * 0.018);
            float coarseCloud = GhibliFbm2D(drift);
            float cauliflowerLobe = GhibliFbm2D(drift * 2.35 + float2(5.7, -3.4));
            float cloudBillow = coarseCloud * 0.68 + cauliflowerLobe * 0.32;
            float cloudMask = smoothstep(0.47, 0.64, cloudBillow);
            float shadowStrength = 0.34 * dayGate;
            result = lerp(1.0, 1.0 - shadowStrength, cloudMask);
        }
    }
    return result;
}

// Studio Ghibli / Kazuo Oga matte gouache lighting:
// - Hand-painted dry-brush pigment breakup
// - Warm ivory-gold poster-color sunlit planes
// - Peach-apricot halftone shadow terminator (#ff944d)
// - Luminous cobalt-cerulean (#3b69ad) & viridian-teal (#2a6c72) lifted cast/form shadows
// - Wet rain slate sheen & distant monsoon sheet-lightning bounce
half3 EvaluateGhibliGouacheLightingEx(
    half3 baseAlbedoLinear,
    float3 normalWS,
    float3 positionWS,
    half shadowAtten,
    half brushScale,
    half brushStrength,
    out float outCloudAtten)
{
    float3 sunDir = GhibliResolveSunDir();
    half3 sunCol = GhibliResolveSunColor();
    half3 zenithCol = GhibliResolveSkyZenith();
    half3 horizonCol = GhibliResolveSkyHorizon();
    float dayF = GhibliSafeDayFactor();
    float overcast = saturate(_FreeGuyAtmosphereExtra.z);
    float sunEnergy = _FreeGuySunColor.w > 0.01 ? _FreeGuySunColor.w : lerp(0.32, 1.0, dayF);

    // 1. Directional dry-brush canvas tooth & warm/cool bristle micro-shift
    float bScale = max(0.03, (float)brushScale);
    float2 canvasCoord = positionWS.xz * bScale + float2(positionWS.y * 0.37, -positionWS.y * 0.29);
    float grain = GhibliBrushGrain(canvasCoord);
    float warmCool = GhibliNoise2D(canvasCoord * 0.35 + float2(7.1, 3.9)) - 0.5;
    half3 strokeShift = half3(
        1.0h + (half)(warmCool * 0.045),
        1.0h + (half)(warmCool * 0.018),
        1.0h - (half)(warmCool * 0.040));
    half3 gouacheAlbedo = baseAlbedoLinear * strokeShift * (1.0h + (half)((grain - 0.5) * 2.0 * (float)brushStrength));

    // Rain wetness deepens matte gouache pigment value cleanly
    float wetness = saturate(_FreeGuyWetness);
    gouacheAlbedo *= (half)lerp(1.0, 0.82, wetness * 0.72);

    // 2. Direct sunlit gouache step + soft cascade/cloud shadow integration
    float ndl = dot(normalWS, sunDir);
    float cloudAtten = SampleTravelingCloudShadow(positionWS.xz, _FreeGuyTime);
    outCloudAtten = cloudAtten;
    float directShadow = saturate((float)shadowAtten) * cloudAtten;

    float brushJitter = (grain - 0.5) * 0.08;
    float formLit = smoothstep(-0.08, 0.46, ndl + brushJitter);
    float highBand = smoothstep(0.45, 0.84, ndl + brushJitter * 0.6);
    float directFactor = (0.76 * formLit + 0.26 * highBand) * directShadow;

    // Warm sunlit ivory-gold & golden-hour honey poster-color light (precomputed exact linear constants)
    float goldenHourMask = saturate(1.0 - abs(dayF - 0.63) * 3.0) * (1.0 - overcast * 0.72);
    float sunlitDayCurve = lerp(dayF, pow(max(dayF, 0.0001), 0.66), 0.72);
    half3 warmPosterGold = lerp(half3(1.0000h, 0.9287h, 0.6739h), half3(1.0000h, 0.6829h, 0.2379h), (half)goldenHourMask);
    half3 warmSunTint = lerp(sunCol, warmPosterGold, 0.42h);
    half sunDirectScale = (half)(lerp(0.16, 1.02, sunlitDayCurve) * lerp(1.0, 0.46, overcast) * clamp(sunEnergy, 0.25, 1.38));
    half3 directLit = gouacheAlbedo * warmSunTint * (half)directFactor * sunDirectScale;

    // 3. Peach-apricot halftone shadow terminator (#ff964f) along form & cast-shadow edges
    float formTerm = smoothstep(-0.18, 0.04, ndl) * (1.0 - smoothstep(0.06, 0.34, ndl)) * directShadow;
    float castPenumbra = smoothstep(0.08, 0.45, (float)shadowAtten) * (1.0 - smoothstep(0.50, 0.92, (float)shadowAtten)) * saturate(ndl + 0.15);
    float terminatorMask = saturate(formTerm + castPenumbra * 0.68) * (0.76 + 0.44 * grain) * sunlitDayCurve * (1.0 - overcast * 0.70);
    half3 apricotPigment = lerp(half3(1.0000h, 0.3047h, 0.0783h), half3(1.0000h, 0.4132h, 0.1005h), (half)goldenHourMask);
    half3 warmTerminator = apricotPigment * (half3(0.045h, 0.032h, 0.020h) + gouacheAlbedo * 0.86h) * (half)(terminatorMask * (0.34 + 0.10 * goldenHourMask));

    // 4. Harmonized Kazuo Oga cobalt-cerulean (#3d6db2) & viridian-teal (#2b7076) sky shadows
    //    paired with warm sunlit meadow/courtyard upward ground-bounce onto eaves, walls & villager faces!
    half3 cobaltShadowPigment = half3(0.0466h, 0.1526h, 0.4451h); // #3d6db2
    half3 coolTealShadow      = half3(0.0243h, 0.1619h, 0.1814h); // #2b7076
    half3 meadowBounce        = half3(0.0862h, 0.2792h, 0.1035h);
    half3 sunlitCourtyardGold = lerp(half3(0.7199h, 0.5148h, 0.1831h), half3(0.9662h, 0.5462h, 0.1587h), (half)goldenHourMask);
    half3 warmGroundPigment   = lerp(meadowBounce, sunlitCourtyardGold, 0.60h);
    half3 skyDomeFill         = lerp(cobaltShadowPigment, lerp(zenithCol, horizonCol, 0.42h), 0.54h);

    float upMask = saturate(normalWS.y * 0.5 + 0.5);
    half3 hemiAmbient = lerp(warmGroundPigment * 0.62h, skyDomeFill, (half)upMask);
    half ambScale = (half)lerp(0.30, 0.50, sunlitDayCurve);

    // Warm sunlit ground bounce lifting under-eave workshops, stilt columns, roofs & villager portraits
    float bounceMask = saturate(0.68 - normalWS.y * 0.52) * lerp(0.04, 0.19 + 0.08 * goldenHourMask, sunlitDayCurve) * (1.0 - overcast * 0.62);
    half3 warmGroundBounce = warmGroundPigment * (half3(0.022h, 0.018h, 0.010h) + gouacheAlbedo * 0.90h) * (half)bounceMask;

    // Soft cobalt-teal sky shadow harmony on shaded upward & side planes + Howl viridian-cobalt cloud shadow pool lift
    float inShadeMask = saturate(1.0 - directFactor);
    float cloudShade01 = saturate((1.0 - cloudAtten) * 2.65);
    float lowSunBoost = 1.0 + 0.30 * goldenHourMask;
    half3 coolWash = lerp(coolTealShadow, cobaltShadowPigment, (half)saturate(0.38 + upMask * 0.42));
    half3 cloudPoolPigment = half3(0.0253h, 0.1246h, 0.0975h); // #2c6358 cool viridian-cobalt cumulus shadow wash
    coolWash = lerp(coolWash, cloudPoolPigment, (half)(cloudShade01 * 0.42 * upMask));
    half3 shadowLift = coolWash * (half3(0.032h, 0.048h, 0.064h) + gouacheAlbedo * 0.86h) * (half)(inShadeMask * lerp(0.15, 0.28, sunlitDayCurve) * lowSunBoost);

    half3 lit = directLit + gouacheAlbedo * hemiAmbient * ambScale + warmGroundBounce + warmTerminator + shadowLift;

    // 5. Subtle rain-wet sky reflection sheen on upward-facing road/rock/roof planes
    if (wetness > 0.02)
    {
        float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - positionWS);
        float omNdv = 1.0 - saturate(dot(normalWS, viewDir));
        float omNdv2 = omNdv * omNdv;
        float wetFresnel = omNdv2 * omNdv2 * saturate(normalWS.y * 0.75 + 0.25);
        lit += lerp(horizonCol, zenithCol, 0.35h) * (half)(wetFresnel * wetness * lerp(0.08, 0.24, dayF));
    }

    // Distant monsoon sheet-lightning ambient bounce
    float lightning = saturate(_FreeGuyAtmosphereExtra.y);
    if (lightning > 0.005)
    {
        lit += gouacheAlbedo * GhibliSRGB(0.68, 0.78, 0.96) * (half)(lightning * 0.35 * upMask);
    }

    return SoftGouacheHighlightRollOff(lit);
}

half3 EvaluateGhibliGouacheLighting(
    half3 baseAlbedoLinear,
    float3 normalWS,
    float3 positionWS,
    half shadowAtten,
    half brushScale,
    half brushStrength)
{
    float unusedCloudAtten;
    return EvaluateGhibliGouacheLightingEx(
        baseAlbedoLinear,
        normalWS,
        positionWS,
        shadowAtten,
        brushScale,
        brushStrength,
        unusedCloudAtten);
}

// Dual-tone stratified valley mist + azure karst ridge layering + warm solar Mie scatter:
// - Keeps 0m-360m foreground & midground crisp and vibrant in clear / sunny_breeze
// - Layers distant karst ridges (380m-1850m) into luminous azure-teal silhouettes
// - Activates low river-gorge valley mist strongly in morning_valley_mist & rain presets
half3 ApplyGhibliAerialPerspective(half3 litColor, float3 positionWS)
{
    float3 camVec = positionWS - _WorldSpaceCameraPos.xyz;
    float dist = length(camVec);
    float3 viewDir = dist > 0.001 ? camVec / dist : float3(0.0, 0.0, 1.0);

    float dayF = GhibliSafeDayFactor();
    float mistParam = _FreeGuyMistDensity > 0.0001 ? _FreeGuyMistDensity : 0.03;
    float riverY = _FreeGuyRiverBaseY > 1.0 ? _FreeGuyRiverBaseY : 42.0;

    // 1. Distant mountain aerial perspective (380m -> 1850m)
    float midMountain = smoothstep(380.0, 1150.0, dist) * 0.40;
    float farHorizon = smoothstep(800.0, 1850.0, dist) * (0.44 + 0.22 * saturate(mistParam));
    float farAerial = saturate(midMountain + farHorizon);

    // 2. Stratified low river-gorge valley mist (strong in morning_valley_mist / tropical_rain / monsoon_storm)
    float gorgeMistStrength = smoothstep(0.06, 0.78, mistParam);
    float heightAboveRiver = max(0.0, positionWS.y - riverY);
    float valleyLayer = exp(-heightAboveRiver * 0.026);
    float gorgeDist = smoothstep(95.0, 820.0, dist);
    float valleyMist = gorgeDist * valleyLayer * gorgeMistStrength * 0.76;

    float fogFactor = clamp(farAerial + valleyMist * (1.0 - farAerial), 0.0, 0.90);
    if (fogFactor <= 0.001)
    {
        return litColor;
    }

    // 3. Layered azure-teal distant karst tint -> sky horizon + warm solar Mie scatter
    half3 horizonCol = GhibliResolveSkyHorizon();
    half3 sunCol = GhibliResolveSunColor();
    half3 azureKarst = lerp(GhibliSRGB(0.32, 0.62, 0.76), horizonCol, (half)smoothstep(420.0, 1580.0, dist));
    half3 nightMist = lerp(GhibliSRGB(0.08, 0.15, 0.28), horizonCol * 0.85h, 0.65h);
    half3 baseMistTint = lerp(nightMist, azureKarst, (half)smoothstep(0.04, 0.45, dayF));

    // Soft jade-cream valley mist tint in misty weather
    half3 valleySteamTint = GhibliSRGB(0.84, 0.93, 0.93);
    baseMistTint = lerp(baseMistTint, lerp(baseMistTint, valleySteamTint, 0.42h), (half)(gorgeMistStrength * dayF));

    float3 sunDir = GhibliResolveSunDir();
    float sunAlign = saturate(dot(viewDir, sunDir));
    float mieScatter = pow(max(sunAlign, 0.0001), 4.5) * (0.20 + 0.80 * dayF) * smoothstep(260.0, 1150.0, dist);
    half3 solarMieTint = lerp(sunCol, GhibliSRGB(1.00, 0.82, 0.56), 0.35h);
    half3 finalMistCol = lerp(baseMistTint, solarMieTint, (half)clamp(mieScatter * 0.62, 0.0, 0.72));

    return lerp(litColor, finalMistCol, (half)fogFactor);
}

#endif
