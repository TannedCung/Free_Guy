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

// Cached 2048x2048 +-520m Static-Sun Shadow Map (updated once per diurnal preset by GhibliStaticShadowCacheFeature)
TEXTURE2D(_GhibliStaticShadowMap);
SAMPLER(sampler_GhibliStaticShadowMap);
float4x4 _GhibliStaticShadowMatrix;   // World -> Light-Space Ortho [x,y in 0..1 UV, z in 0..1 linear depth]
float4   _GhibliStaticShadowParams;   // x = invRes (1/2048), y = depthBias, z = normalBiasM, w = activeFlag (1.0 when ready)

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

float DecodeGhibliStaticShadowDepth(float2 uv)
{
    float2 rg = SAMPLE_TEXTURE2D_LOD(_GhibliStaticShadowMap, sampler_GhibliStaticShadowMap, uv, 0).rg;
    return rg.r + rg.g * (1.0 / 255.0);
}

float SampleGhibliStaticShadow(float3 positionWS, float3 normalWS)
{
    if (_GhibliStaticShadowParams.w < 0.5)
    {
        return 1.0;
    }

    float3 sunDir = GhibliResolveSunDir();
    float3 biasedPos = positionWS + normalWS * _GhibliStaticShadowParams.z + sunDir * (_GhibliStaticShadowParams.z * 0.7);
    float4 ls = mul(_GhibliStaticShadowMatrix, float4(biasedPos, 1.0));
    float2 uv = ls.xy;
    float depth = ls.z;
    if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998 || depth <= 0.0 || depth >= 0.999)
    {
        return 1.0;
    }

    float texel = _GhibliStaticShadowParams.x * 1.35;
    float cmp = depth - _GhibliStaticShadowParams.y;
    float s0 = step(cmp, DecodeGhibliStaticShadowDepth(uv + float2(-texel, -texel * 0.5)));
    float s1 = step(cmp, DecodeGhibliStaticShadowDepth(uv + float2( texel,  texel * 0.5)));
    float s2 = step(cmp, DecodeGhibliStaticShadowDepth(uv + float2(-texel * 0.5,  texel)));
    float s3 = step(cmp, DecodeGhibliStaticShadowDepth(uv + float2( texel * 0.5, -texel)));
    float pcf = (s0 + s1 + s2 + s3) * 0.25;

    // Smooth edge fade near outer +-520m static shadow boundary
    float edgeFade = smoothstep(0.0, 0.04, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    return lerp(1.0, pcf, edgeFade);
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

// C1-continuous soft highlight shoulder with HDR headroom (knee = 0.88, asymptote = 1.32) so matte gouache
// midtones stay lush and painterly while genuine sunlit rims, backlit leaves & specular glints kiss 1.0-1.32 HDR
// and trigger dreamy URP Bloom instead of suffering double highlight compression.
half3 SoftGouacheHighlightRollOff(half3 col)
{
    float3 x = max((float3)col, float3(0.0, 0.0, 0.0));
    const float knee = 0.88;
    const float headroom = 0.44; // asymptote = 1.32 -> enables dreamy HDR bloom on sunlit rims & highlights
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

// Hardware mip-filtered 512x512 _FreeGuyNoiseLUT sampler (Trilinear + Aniso 4 in fragment; LOD 0 safe in vertex)
// Channel layout synced with GhibliAtmosphereController.cs:
//   R = smooth low-freq Value noise
//   G = 3-octave painterly FBM
//   B = crisp cold-press watercolor paper tooth + directional dry-brush bristle grain
//   A = 5-octave multi-scale detail FBM (for GhibliFbm4)
float4 GhibliSampleNoiseLut(float2 p)
{
#if defined(SHADER_STAGE_FRAGMENT) && !defined(SHADER_API_WEBGPU)
    return SAMPLE_TEXTURE2D(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125);
#else
    return SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, p * 0.03125, 0);
#endif
}

float GhibliNoise2D(float2 p)
{
    float result = 0.0;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        result = GhibliSampleNoiseLut(p).r;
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
        result = GhibliSampleNoiseLut(p).g;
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

// 5-octave multi-scale detail FBM for hero cliff strata, fractured rock & cumulonimbus billow detail
float GhibliFbm4(float2 p)
{
    float result = 0.0;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        // Channel A packs dedicated 5-octave multi-scale detail FBM (distinct from G's 3-octave FBM!)
        result = GhibliSampleNoiseLut(p).a;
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

// Directional Kazuo Oga dry-brush canvas & cold-press watercolor paper tooth
float GhibliBrushGrain(float2 p)
{
    float result = 0.0;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        result = GhibliSampleNoiseLut(p).b;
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

// Smooth 1-24m distance-faded Kazuo Oga cold-press watercolor paper tooth & dry-brush granulation
// (razor-crisp at 1-6m close-ups, smoothly attenuating to 0.5 beyond 24m for zero far-field shimmer!)
float GhibliCloseUpPaperTooth(float2 worldXZ, float worldY, float camDist)
{
    float nearMask = 1.0 - smoothstep(4.5, 24.0, camDist);
    if (nearMask <= 0.002)
    {
        return 0.5;
    }
    float2 paperUV = worldXZ * 1.85 + float2(worldY * 0.92, -worldY * 0.74);
    float fineTooth;
    float dryStroke;
    if (_FreeGuyNoiseLutReady > 0.5)
    {
        // Distance-driven hardware mip LOD (100% WebGPU/WGSL & WebGL2 safe, zero far-field shimmer!)
        float mipLod = clamp(log2(max(1.0, camDist * 0.38)), 0.0, 4.5);
        fineTooth = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, paperUV * 1.65 * 0.03125, mipLod).b;
        dryStroke = SAMPLE_TEXTURE2D_LOD(_FreeGuyNoiseLUT, sampler_FreeGuyNoiseLUT, (paperUV * 0.48 + float2(4.7, -3.3)) * 0.03125, max(0.0, mipLod - 0.5)).a;
    }
    else
    {
        fineTooth = GhibliBrushGrain(paperUV * 1.65);
        dryStroke = GhibliFbm4(paperUV * 0.48 + float2(4.7, -3.3));
    }
    return lerp(0.5, lerp(dryStroke, fineTooth, 0.58), nearMask);
}

float2 GhibliHash22(float2 p)
{
    float3 p3 = frac(float3(p.xyx) * float3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.xx + p3.yz) * p3.zy);
}

// Soft rounded organic caustic cell lobe from 512x512 mipmapped _FreeGuyVoronoiLUT.b (for Ponyo water caustics)
float GhibliWaterCausticLobe(float2 p)
{
    if (_FreeGuyVoronoiLutReady > 0.5)
    {
    #if defined(SHADER_STAGE_FRAGMENT) && !defined(SHADER_API_WEBGPU)
        return SAMPLE_TEXTURE2D(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, p * 0.0625).b;
    #else
        return SAMPLE_TEXTURE2D_LOD(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, p * 0.0625, 0).b;
    #endif
    }
    return GhibliFbm2D(p * 0.85);
}

// Hand-chiseled cellular Voronoi flagstones & rounded river pebbles (mip-filtered, zero derivative errors)
// Uses 512x512 mipmapped periodic _FreeGuyVoronoiLUT synced with GhibliAtmosphereController.cs:
//   R = soft organic F1 distance
//   G = soft rounded F2-F1 pebble/caustic ridge ([0..0.8] -> [0..1])
//   B = smooth rounded organic caustic cell lobe
//   A = per-cell deterministic random hue/value ID (cellHash)
float GhibliCobbleVoronoi(
    float2 p,
    float jitter,
    out float outEdgeDist,
    out float outCellHash,
    out float2 outPillowGrad)
{
    if (_FreeGuyVoronoiLutReady > 0.5)
    {
        float2 uv = p * 0.0625;
        const float eps = 0.00390625; // 2 texels on 512x512 for smooth finite-difference dome gradient
    #if defined(SHADER_STAGE_FRAGMENT) && !defined(SHADER_API_WEBGPU)
        float4 lut = SAMPLE_TEXTURE2D(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uv);
        float f1X  = SAMPLE_TEXTURE2D(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uv + float2(eps, 0.0)).r;
        float f1Y  = SAMPLE_TEXTURE2D(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uv + float2(0.0, eps)).r;
    #else
        float4 lut = SAMPLE_TEXTURE2D_LOD(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uv, 0);
        float f1X  = SAMPLE_TEXTURE2D_LOD(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uv + float2(eps, 0.0), 0).r;
        float f1Y  = SAMPLE_TEXTURE2D_LOD(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uv + float2(0.0, eps), 0).r;
    #endif
        outEdgeDist = lut.g * 0.8;
        outCellHash = lut.a;
        outPillowGrad = clamp(float2(f1X - lut.r, f1Y - lut.r) * 14.0, float2(-1.0, -1.0), float2(1.0, 1.0));
        return lut.r;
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

// Close-up (< 28m on Balanced & High) Kazuo Oga multi-material surface craft for architecture & props:
//   - Weathered timber plank seams, woodgrain growth rings & dowel/peg dots (#898E7D / #34362D)
//   - Overlapping terracotta roof tile scallops + subtle roof moss patina (#7F5656 + #83B67C)
//   - Palm thatch layered diagonal straw fibers & warm sunlit eave tips
//   - Weathered ochre plaster dry-brush gouache wash (#BCB36F)
//   - Aged dam/bridge/pier concrete aggregate, rain water-stains & damp moss collars (#606955 + #83B67C)
//   - Forged charcoal iron hammer-dimples & subtle metallic bevel edge wear (craftMatId ~0.50)
//   - Cool teal ground/waterline contact AO (#122322) grounding bases onto earth & water
// Strictly protects glowing lanterns/windows, pure-white eye catchlights, dark pupils, and characters/fauna!
void ApplyGhibliCloseUpArchMicroDetailEx(
    inout half3 baseAlbedoLinear,
    inout float3 normalWS,
    float3 positionWS,
    float nightGlowMask,
    float4 instTint,
    float craftMatId)
{
    if (GhibliEffectiveQuality() < 0.5 || craftMatId >= 0.80)
    {
        return;
    }
    float camDist = length(_WorldSpaceCameraPos.xyz - positionWS);
    float closeFade = 1.0 - smoothstep(10.0, 28.0, camDist);
    float glowGuard = 1.0 - smoothstep(0.18, 0.45, nightGlowMask);
    float envWeight = closeFade * glowGuard;
    if (envWeight <= 0.002)
    {
        return;
    }

    float fineFade = 1.0 - smoothstep(5.0, 16.5, camDist);
    float baseLuma = dot((float3)baseAlbedoLinear, float3(0.2126, 0.7152, 0.0722));

    // Preserve razor-crisp pure-white highlights (> 0.84) & jet-black details (< 0.015),
    // and soften grain on strongly MPB-tinted props.
    float lumaGuard = smoothstep(0.014, 0.048, baseLuma) * (1.0 - smoothstep(0.80, 0.92, baseLuma));
    float tintDelta = abs(instTint.r - 1.0) + abs(instTint.g - 1.0) + abs(instTint.b - 1.0);
    float charSoftener = lerp(1.0, 0.25, saturate(tintDelta * 3.5));
    float strength = envWeight * lumaGuard * charSoftener;
    if (strength <= 0.002)
    {
        return;
    }

    float3 absN = abs(normalWS);
    float3 triW = pow(max(absN, float3(0.001, 0.001, 0.001)), 4.0);
    triW /= max(0.0001, triW.x + triW.y + triW.z);

    float rCh = (float)baseAlbedoLinear.r;
    float gCh = (float)baseAlbedoLinear.g;
    float bCh = max((float)baseAlbedoLinear.b, 0.001);
    float rbRatio = rCh / bCh;
    float rgRatio = rCh / max(gCh, 0.001);
    float gbRatio = gCh / bCh;

    // Surface classification from linear albedo + surface slope + craftMatId
    float isSlopedRoof = smoothstep(0.24, 0.56, normalWS.y) * (1.0 - smoothstep(0.94, 0.995, normalWS.y));
    float isIronCraft  = smoothstep(0.08, 0.02, abs(craftMatId - 0.50));
    float terraMask    = isSlopedRoof * smoothstep(1.38, 1.85, rgRatio) * smoothstep(1.70, 2.35, rbRatio) * (1.0 - isIronCraft);
    float thatchMask   = isSlopedRoof * smoothstep(1.55, 2.25, rbRatio) * smoothstep(1.25, 1.75, gbRatio) * (1.0 - smoothstep(1.45, 1.85, rgRatio)) * (1.0 - terraMask) * (1.0 - isIronCraft);
    float plasterMask  = (1.0 - triW.y) * smoothstep(0.32, 0.52, baseLuma) * smoothstep(1.18, 1.58, rbRatio) * (1.0 - smoothstep(1.32, 1.65, rgRatio)) * (1.0 - isIronCraft);
    float woodChroma   = smoothstep(1.34, 1.82, rbRatio) * smoothstep(1.08, 1.36, gbRatio);
    float woodMask     = woodChroma * (1.0 - smoothstep(0.46, 0.66, baseLuma)) * (1.0 - terraMask) * (1.0 - thatchMask) * (1.0 - plasterMask) * (1.0 - isIronCraft);
    float concreteMask = saturate(1.0 - woodMask - terraMask - thatchMask - plasterMask - isIronCraft);

    float paperTooth = GhibliCloseUpPaperTooth(positionWS.xz, positionWS.y, camDist);
    float microRelief = 0.0;
    float3 reliefPerturb = float3(0.0, 0.0, 0.0);

    // 1. Weathered Timber Plank Seams, Woodgrain Growth Rings & Dowel/Peg Dots (#898E7D / #34362D)
    if (woodMask > 0.01)
    {
        float sideSpan = positionWS.x * triW.z + positionWS.z * triW.x;
        float2 woodVertUV   = float2(sideSpan * 10.5 + sin(positionWS.y * 1.6) * 0.22, positionWS.y * 1.9);
        float2 woodPlanarUV = float2(positionWS.x * 1.85 + sin(positionWS.z * 2.1) * 0.18, positionWS.z * 9.6);
        float2 woodUV = lerp(woodVertUV, woodPlanarUV, triW.y);

        // Plank board seams (decking ~0.22m boards, vertical posts/walls ~0.26m) + per-board value shift
        float boardCoord = lerp(sideSpan * 3.85, positionWS.z * 4.55, triW.y);
        float boardIdx   = floor(boardCoord);
        float boardFrac  = frac(boardCoord);
        float boardHash  = GhibliHash21(float2(boardIdx, 19.7 + floor(positionWS.y * 0.4)));
        float plankGroove = 1.0 - smoothstep(0.018, 0.075, min(boardFrac, 1.0 - boardFrac));

        // Butt joints & hand-driven dark wooden dowel peg dots near board ends
        float alongCoord = lerp(positionWS.y * 0.62, positionWS.x * 0.58, triW.y) + boardHash * 3.7;
        float alongFrac  = frac(alongCoord);
        float buttSeam   = (1.0 - smoothstep(0.008, 0.032, min(alongFrac, 1.0 - alongFrac))) * fineFade;
        float pegDist    = length(float2((boardFrac - 0.5) * 3.2, (min(alongFrac, 1.0 - alongFrac) - 0.065) * 14.0));
        float pegDot     = (1.0 - smoothstep(0.14, 0.28, pegDist)) * fineFade;

        float woodWarp    = GhibliFbm4(woodUV * 0.36 + float2(boardHash * 7.3, -5.1));
        float growthRing  = 0.5 + 0.5 * sin((woodUV.x * 0.58 + woodWarp * 2.45) * 6.2831853);
        float fineBristle = GhibliBrushGrain(float2(woodUV.x * 2.4, woodUV.y * 4.0) + float2(9.2, 1.4));
        float woodFiber   = lerp(growthRing * 0.62 + woodWarp * 0.38, fineBristle, 0.40 * fineFade) - 0.5;

        half3 timberWeathered = lerp(half3(0.90h, 0.91h, 0.87h), half3(1.11h, 1.06h, 0.96h), (half)boardHash);
        half3 timberShift = timberWeathered * half3(
            1.0h + (half)(woodFiber * 0.22),
            1.0h + (half)(woodFiber * 0.17),
            1.0h + (half)(woodFiber * 0.11));
        half3 seamDark = half3(0.034h, 0.038h, 0.028h); // #34362D shaded porch timber crevice
        half3 woodCol = baseAlbedoLinear * timberShift;
        float totalSeam = saturate(plankGroove * 0.72 + buttSeam * 0.55 + pegDot * 0.65);
        woodCol = lerp(woodCol, lerp(woodCol * 0.45h, seamDark, 0.48h), (half)(totalSeam * 0.76));

        baseAlbedoLinear = lerp(baseAlbedoLinear, woodCol, (half)(woodMask * strength));
        microRelief += (woodFiber * 0.048 - plankGroove * 0.065) * woodMask * strength;
    }

    // 2. Overlapping Terracotta Yin-Yang Roof Tile Scallops & Subtle Roof Moss (#7F5656 + #83B67C)
    if (terraMask > 0.01)
    {
        float2 roofUV = float2(
            positionWS.x * (1.0 - triW.x * 0.5) + positionWS.z * (triW.x * 0.5),
            positionWS.y * 1.45 + (positionWS.z * triW.z + positionWS.x * triW.x) * 0.85);
        float tileCol = roofUV.x * 4.6;
        float tileRow = roofUV.y * 3.4;
        float colIdx  = floor(tileCol);
        float rowIdx  = floor(tileRow);
        float fx = frac(tileCol);
        float fy = frac(tileRow);
        float tileHash = GhibliHash21(float2(colIdx + rowIdx * 13.0, rowIdx * 7.1 + 3.3));

        // Curved scalloped yin-yang tile barrel arch + overlapping lower lip shadow
        float barrelArch = sin(fx * 3.14159265);
        float channelDark = 1.0 - smoothstep(0.05, 0.22, min(fx, 1.0 - fx));
        float rowOverlap  = 1.0 - smoothstep(0.02, 0.18, fy);
        float clayGrain   = (paperTooth - 0.5) * 0.16;

        half3 tileVar = lerp(half3(0.88h, 0.84h, 0.82h), half3(1.13h, 1.06h, 0.96h), (half)tileHash);
        half3 terraCol = baseAlbedoLinear * tileVar * (half)(0.86 + 0.24 * barrelArch + clayGrain);
        terraCol *= (half)(1.0 - saturate(channelDark * 0.34 + rowOverlap * 0.40));

        // Delicate mossy cushion flecks nestled in roof tile valleys (#83B67C)
        float roofMossNoise = GhibliFbm2D(positionWS.xz * 0.85 + float2(4.1, -6.7));
        float roofMoss = smoothstep(0.60, 0.82, roofMossNoise) * (0.35 + 0.65 * channelDark) * fineFade;
        terraCol = lerp(terraCol, half3(0.227h, 0.468h, 0.202h), (half)(roofMoss * 0.38));

        baseAlbedoLinear = lerp(baseAlbedoLinear, terraCol, (half)(terraMask * strength * 0.92));
        reliefPerturb += float3(cos(fx * 3.14159265) * 0.08, -rowOverlap * 0.07, 0.0) * terraMask * strength;
    }

    // 3. Palm Thatch Roof Layered Diagonal Straw Fibers & Warm Sunlit Eave Tips
    if (thatchMask > 0.01)
    {
        float2 thatchUV = float2(positionWS.x + positionWS.z * 0.72, positionWS.y * 2.2);
        float tierFrac  = frac(thatchUV.y * 2.6 + (GhibliNoise2D(thatchUV * 1.4) - 0.5) * 0.28);
        float tierShadow = 1.0 - smoothstep(0.02, 0.20, tierFrac);
        float strawDiag = GhibliBrushGrain(float2(thatchUV.x * 6.5 + thatchUV.y * 2.4, thatchUV.y * 9.5));
        float strawTip  = smoothstep(0.68, 0.96, tierFrac) * smoothstep(0.45, 0.82, strawDiag);

        half3 thatchCol = baseAlbedoLinear * (half)(0.84 + 0.30 * strawDiag) * (half)(1.0 - tierShadow * 0.36);
        thatchCol = lerp(thatchCol, half3(0.58h, 0.48h, 0.24h), (half)(strawTip * 0.28));
        baseAlbedoLinear = lerp(baseAlbedoLinear, thatchCol, (half)(thatchMask * strength * 0.90));
        microRelief += ((strawDiag - 0.5) * 0.05 - tierShadow * 0.04) * thatchMask * strength;
    }

    // 4. Weathered Ochre Plaster Dry-Brush Gouache Wash (#BCB36F)
    if (plasterMask > 0.01)
    {
        float2 plUV = (positionWS.xy * triW.z + positionWS.zy * triW.x) * 1.65;
        float washCoarse = GhibliFbm4(plUV * 0.45 + float2(-2.9, 6.4));
        float washDab    = GhibliBrushGrain(plUV * 2.1);
        float patina     = (washCoarse * 0.55 + lerp(0.5, washDab, fineFade) * 0.45) - 0.5;
        half3 warmWash   = half3(1.0h + (half)(patina * 0.16), 1.0h + (half)(patina * 0.13), 1.0h + (half)(patina * 0.07));
        half3 plasterCol = baseAlbedoLinear * warmWash;
        baseAlbedoLinear = lerp(baseAlbedoLinear, plasterCol, (half)(plasterMask * strength * 0.88));
        microRelief += patina * 0.026 * plasterMask * strength;
    }

    // 5. Aged Dam / Bridge / Pier Concrete: Aggregate Tooth, Formwork Joints, Rain Water-Stains & Damp Moss Collar (#606955 + #83B67C)
    if (concreteMask > 0.01)
    {
        float2 masX = positionWS.zy * 2.15;
        float2 masZ = positionWS.xy * 2.15 + float2(7.3, -2.9);
        float2 masY = positionWS.xz * 2.15 + float2(-4.1, 8.6);
        float masCoarse  = GhibliFbm4(masX) * triW.x + GhibliFbm4(masY) * triW.y + GhibliFbm4(masZ) * triW.z;
        float masStipple = GhibliBrushGrain(masX * 2.5) * triW.x + GhibliBrushGrain(masY * 2.5) * triW.y + GhibliBrushGrain(masZ * 2.5) * triW.z;

        // Vertical rain water-stain streaks down concrete piers, spillway walls & retaining abutments
        float streakCoord = (positionWS.x * triW.z + positionWS.z * triW.x) * 2.6;
        float rainStreak  = (1.0 - triW.y) * smoothstep(0.58, 0.84, GhibliFbm2D(float2(streakCoord, positionWS.y * 0.24 + 3.1)));
        float liftJoint   = (1.0 - triW.y) * (1.0 - smoothstep(0.015, 0.065, frac(positionWS.y * 0.72 + masCoarse * 0.12)));

        float masonryTex = (masCoarse * 0.50 + lerp(0.5, masStipple, fineFade) * 0.36 + (paperTooth - 0.5) * 0.28) - 0.5;
        half3 concCol = baseAlbedoLinear * half3(
            1.0h + (half)(masonryTex * 0.17),
            1.0h + (half)(masonryTex * 0.16),
            1.0h + (half)(masonryTex * 0.13));
        // Subtle aged moss-slate rain-stain darkening (#606955) & crisp formwork joint seam
        concCol = lerp(concCol, concCol * half3(0.76h, 0.80h, 0.72h), (half)(rainStreak * 0.42));
        concCol *= (half)(1.0 - liftJoint * 0.18);

        // Damp painterly moss collar strictly on upward-facing ledges (normalWS.y > 0.52) OR within <= 2.2m of waterlines!
        // Keeps tall vertical dam & powerhouse concrete walls clean weathered warm-grey with only subtle rain streaks.
        float riverY = _FreeGuyRiverBaseY > 1.0 ? _FreeGuyRiverBaseY : 42.0;
        float distWater = min(abs(positionWS.y - riverY), abs(positionWS.y - (riverY + 50.0)));
        float waterBandGate = 1.0 - smoothstep(1.2, 2.2, distWater);
        float dampCollar = waterBandGate * smoothstep(0.42, 0.76, masCoarse);
        float ledgeMoss  = smoothstep(0.52, 0.80, normalWS.y) * smoothstep(0.54, 0.78, masCoarse) * 0.62;
        half3 mossCollarCol = lerp(half3(0.056h, 0.140h, 0.056h), half3(0.185h, 0.410h, 0.155h), (half)masStipple);
        concCol = lerp(concCol, mossCollarCol, (half)saturate((dampCollar * 0.48 + ledgeMoss) * 0.70));

        baseAlbedoLinear = lerp(baseAlbedoLinear, concCol, (half)(concreteMask * strength));
        microRelief += (masonryTex * 0.036 - liftJoint * 0.04) * concreteMask * strength;
    }

    // 6. Forged Charcoal Iron Hammer-Dimples & Bright Bevel Edge Wear (craftMatId ~0.50)
    if (isIronCraft > 0.01)
    {
        float iEdge, iHash;
        float2 iGrad;
        float2 ironUV = (positionWS.xy * triW.z + positionWS.zy * triW.x + positionWS.xz * triW.y) * 9.5;
        float iF1 = GhibliCobbleVoronoi(ironUV, 0.78, iEdge, iHash, iGrad);
        float hammerDimple = smoothstep(0.12, 0.46, iF1);
        float bevelWear    = (1.0 - smoothstep(0.04, 0.18, iEdge)) * smoothstep(0.42, 0.78, iHash) * fineFade;
        half3 ironCol = baseAlbedoLinear * (half)(0.84 + 0.26 * hammerDimple);
        ironCol = lerp(ironCol, baseAlbedoLinear * 1.45h + half3(0.08h, 0.09h, 0.10h), (half)(bevelWear * 0.48));
        baseAlbedoLinear = lerp(baseAlbedoLinear, ironCol, (half)(isIronCraft * strength));
        reliefPerturb += float3(iGrad.x, 0.0, iGrad.y) * (0.055 * isIronCraft * strength);
    }

    // 7. Cool Teal Waterline & Capillary Ground-Contact AO (#122322) so piers, steps & posts feel hand-painted into earth/water
    float riverDatum = _FreeGuyRiverBaseY > 1.0 ? _FreeGuyRiverBaseY : 42.0;
    float dWaterBase = min(abs(positionWS.y - riverDatum), abs(positionWS.y - (riverDatum + 50.0)));
    float waterlineAO = (1.0 - smoothstep(0.05, 1.35, dWaterBase)) * (1.0 - triW.y * 0.65) * (0.72 + 0.28 * paperTooth);
    half3 deepTealAO = half3(0.006h, 0.017h, 0.016h); // #122322 chromatic teal contact shadow (never black)
    baseAlbedoLinear = lerp(baseAlbedoLinear, lerp(baseAlbedoLinear * 0.56h, deepTealAO, 0.35h), (half)(waterlineAO * 0.52 * envWeight));

    // Subtle gouache normal micro-tooth so raking sun & hearthlight catch planks, roof tiles, stone & iron
    float3 tangPerturb = float3(microRelief * (triW.z + 0.5 * triW.y), 0.0, -microRelief * (triW.x + 0.5 * triW.y)) + reliefPerturb;
    normalWS = normalize(normalWS + tangPerturb);
}

// Backwards-compatible 5-arg wrapper preserving existing helper signature
void ApplyGhibliCloseUpArchMicroDetail(
    inout half3 baseAlbedoLinear,
    inout float3 normalWS,
    float3 positionWS,
    float nightGlowMask,
    float4 instTint)
{
    ApplyGhibliCloseUpArchMicroDetailEx(baseAlbedoLinear, normalWS, positionWS, nightGlowMask, instTint, 0.0);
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

// Canonical Studio Ghibli "The Wind Rises" / "Totoro" Jewel-Bright Meadow Palette (exact linear RGB)
half3 GhibliWindRisesRootViridian()  { return half3(0.0360h, 0.1320h, 0.0420h); } // #37643A deep viridian root/grove shade
half3 GhibliWindRisesTroughEmerald() { return half3(0.0660h, 0.2420h, 0.0480h); } // #48853D rich emerald valley trough
half3 GhibliWindRisesMidMeadow()     { return half3(0.1380h, 0.4680h, 0.0640h); } // #68B546 crisp emerald meadow
half3 GhibliWindRisesSpringBody()    { return half3(0.1720h, 0.5180h, 0.0780h); } // #72BE4E fresh Wind Rises spring meadow
half3 GhibliWindRisesLushMeadow()    { return half3(0.2120h, 0.5600h, 0.0980h); } // #7EC657 sunlit emerald hillside
half3 GhibliWindRisesGustCrest()     { return half3(0.4650h, 0.7300h, 0.1950h); } // #B6DE7A sunlit leaf/blade tip
half3 GhibliWindRisesRimTip()        { return half3(0.8150h, 0.7450h, 0.2550h); } // #E9E08A backlit golden SSS glow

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

// Painterly URP Additional Point Lights loop (forge hearth embers, patrol lanterns, tavern sconces):
// Soft cel-gouache wrap diffuse + warm Spirited Away #FEEE6A -> #F87671 halation shift along falloff!
half3 EvaluateGhibliAdditionalLights(half3 baseAlbedoLinear, float3 normalWS, float3 positionWS)
{
    half3 accum = half3(0.0h, 0.0h, 0.0h);
#if defined(_ADDITIONAL_LIGHTS)
    uint lightCount = GetAdditionalLightsCount();
    [loop]
    for (uint li = 0u; li < lightCount; li++)
    {
        Light addLight = GetAdditionalLight(li, positionWS);
        float atten = addLight.distanceAttenuation * addLight.shadowAttenuation;
        if (atten <= 0.001)
        {
            continue;
        }
        float ndl = dot(normalWS, addLight.direction);
        // Painterly soft cel-wrap illumination so warm lantern light hugs curved timber, stone & faces
        float softWrap = smoothstep(-0.28, 0.68, ndl);
        float poolAtten = saturate(atten) * (0.28 + 0.72 * softWrap);
        // Subtle warm #FEEE6A core -> #F87671 coral-amber edge shift along radial falloff
        half3 warmEdge = half3(0.940h, 0.180h, 0.170h); // #F87671 linear
        half3 warmCore = half3(0.990h, 0.850h, 0.140h); // #FEEE6A linear
        half3 halationTint = lerp(warmEdge, warmCore, (half)smoothstep(0.05, 0.55, atten));
        half3 lightRad = lerp((half3)addLight.color, (half3)addLight.color * halationTint * 1.25h, 0.30h);
        accum += (baseAlbedoLinear * 0.92h + half3(0.04h, 0.03h, 0.02h)) * lightRad * (half)(poolAtten * 1.15);
    }
#endif
    return accum;
}

// Studio Ghibli / Kazuo Oga matte gouache lighting:
// - Hand-painted dry-brush pigment breakup + smooth 1-24m cold-press paper tooth granulation
// - Warm ivory-gold poster-color sunlit planes + radiant Golden Sunset glow
// - Peach-apricot halftone shadow terminator (#F4C18F / #FF944D)
// - Luminous cool teal-indigo (#122322 - #1A3642 / #3D6DB2) lifted shadows (NEVER muddy grey/black!)
// - Green meadow & turquoise water upward bounce fill + subtle warm sunlit grazing rim
// - Character skin subsurface shadow warmth (skinWarmth01 > 0 shifts shadow lift to warm apricot-peach!)
half3 EvaluateGhibliGouacheLightingRole(
    half3 baseAlbedoLinear,
    float3 normalWS,
    float3 positionWS,
    half shadowAtten,
    half brushScale,
    half brushStrength,
    half skinWarmth01,
    out float outCloudAtten)
{
    float3 sunDir = GhibliResolveSunDir();
    half3 sunCol = GhibliResolveSunColor();
    half3 zenithCol = GhibliResolveSkyZenith();
    half3 horizonCol = GhibliResolveSkyHorizon();
    float dayF = GhibliSafeDayFactor();
    float overcast = saturate(_FreeGuyAtmosphereExtra.z);
    float sunEnergy = _FreeGuySunColor.w > 0.01 ? _FreeGuySunColor.w : lerp(0.32, 1.0, dayF);
    float camDist = length(_WorldSpaceCameraPos.xyz - positionWS);

    // 1. Directional dry-brush canvas tooth + 1-24m close-up cold-press watercolor paper granulation
    float bScale = max(0.03, (float)brushScale);
    float2 canvasCoord = positionWS.xz * bScale + float2(positionWS.y * 0.37, -positionWS.y * 0.29);
    float grain = GhibliBrushGrain(canvasCoord);
    float closeTooth = GhibliCloseUpPaperTooth(positionWS.xz, positionWS.y, camDist);
    float combinedGrain = lerp(grain, closeTooth, 0.42 * (1.0 - smoothstep(6.0, 22.0, camDist)));
    float warmCool = GhibliNoise2D(canvasCoord * 0.35 + float2(7.1, 3.9)) - 0.5;
    float strokeAmp = lerp(1.0, 0.28, (float)skinWarmth01);
    half3 strokeShift = half3(
        1.0h + (half)(warmCool * 0.055 * strokeAmp),
        1.0h + (half)(warmCool * 0.022 * strokeAmp),
        1.0h - (half)(warmCool * 0.048 * strokeAmp));
    half3 gouacheAlbedo = baseAlbedoLinear * strokeShift * (1.0h + (half)((combinedGrain - 0.5) * 2.0 * (float)brushStrength * strokeAmp));

    // Rain wetness deepens matte gouache pigment value cleanly
    float wetness = saturate(_FreeGuyWetness);
    gouacheAlbedo *= (half)lerp(1.0, 0.82, wetness * 0.72);

    // 2. Direct sunlit gouache step + soft cascade/cloud shadow integration
    float ndl = dot(normalWS, sunDir);
    float cloudAtten = SampleTravelingCloudShadow(positionWS.xz, _FreeGuyTime);
    outCloudAtten = cloudAtten;
    float staticShadow = SampleGhibliStaticShadow(positionWS, normalWS);
    float combinedShadow = min(saturate((float)shadowAtten), staticShadow);
    float directShadow = combinedShadow * cloudAtten;

    float brushJitter = (combinedGrain - 0.5) * 0.08;
    float formLit = smoothstep(-0.08, 0.46, ndl + brushJitter);
    float highBand = smoothstep(0.45, 0.84, ndl + brushJitter * 0.6);
    float directFactor = (0.76 * formLit + 0.26 * highBand) * directShadow;

    // Warm sunlit ivory-gold & luminous Miyazaki Golden Sunset apricot-honey light (#FDEDBC / #F4C18F)
    float goldenHourMask = saturate(1.0 - abs(dayF - 0.63) * 3.0) * (1.0 - overcast * 0.72);
    float sunlitDayCurve = lerp(dayF, pow(max(dayF, 0.0001), 0.62), 0.74);
    half3 warmPosterGold = lerp(half3(1.0000h, 0.9350h, 0.7200h), half3(0.9820h, 0.6400h, 0.2850h), (half)goldenHourMask);
    half3 warmSunTint = lerp(sunCol, warmPosterGold, (half)(0.38 + 0.16 * goldenHourMask));
    // Boost Golden Sunset direct radiance so valley glows honey-apricot (never dim overcast olive!)
    float goldenBoost = 1.0 + 0.22 * goldenHourMask;
    half sunDirectScale = (half)(lerp(0.18, 1.06, sunlitDayCurve) * goldenBoost * lerp(1.0, 0.48, overcast) * clamp(sunEnergy, 0.28, 1.42));
    half3 directLit = gouacheAlbedo * warmSunTint * (half)directFactor * sunDirectScale;

    // 3. Peach-apricot halftone shadow terminator along form & cast-shadow edges
    float formTerm = smoothstep(-0.18, 0.04, ndl) * (1.0 - smoothstep(0.06, 0.34, ndl)) * directShadow;
    float castPenumbra = smoothstep(0.08, 0.45, combinedShadow) * (1.0 - smoothstep(0.50, 0.92, combinedShadow)) * saturate(ndl + 0.15);
    float terminatorMask = saturate(formTerm + castPenumbra * 0.68) * (0.76 + 0.44 * combinedGrain) * sunlitDayCurve * (1.0 - overcast * 0.70);
    half3 apricotPigment = lerp(half3(0.9500h, 0.3900h, 0.1450h), half3(0.9850h, 0.4900h, 0.1750h), (half)goldenHourMask);
    half3 warmTerminator = apricotPigment * (half3(0.048h, 0.034h, 0.022h) + gouacheAlbedo * 0.86h) * (half)(terminatorMask * (0.34 + 0.14 * goldenHourMask));

    // 4. Chromatic Kazuo Oga Cool Teal-Indigo Shadow Floor (#122322 - #1A3642 / #3D6DB2)
    //    + Green Meadow (#436D47 / #84C763) & Turquoise Water (#4AA5A1) Upward Bounce Fill on Undersides!
    half3 cobaltShadowPigment = half3(0.0466h, 0.1526h, 0.4451h); // #3D6DB2 airy cerulean shadow
    half3 coolTealShadow      = half3(0.0110h, 0.0520h, 0.0720h); // #1A3642 luminous cool teal-indigo floor
    half3 deepTealFloor       = half3(0.0060h, 0.0170h, 0.0160h); // #122322 chromatic forest-teal floor (0% crushed black)
    half3 meadowBounce        = half3(0.1150h, 0.3200h, 0.1050h); // emerald meadow upward bounce
    half3 waterTurqBounce     = half3(0.0680h, 0.3760h, 0.3560h); // #4AA5A1 turquoise water upward bounce
    half3 sunlitCourtyardGold = lerp(half3(0.7199h, 0.5148h, 0.1831h), half3(0.9662h, 0.5462h, 0.1950h), (half)goldenHourMask);

    float riverY = _FreeGuyRiverBaseY > 1.0 ? _FreeGuyRiverBaseY : 42.0;
    float nearWaterProx = 1.0 - smoothstep(1.5, 14.0, min(abs(positionWS.y - riverY), abs(positionWS.y - (riverY + 50.0))));
    half3 envBounceBase = lerp(meadowBounce, waterTurqBounce, (half)(nearWaterProx * 0.68));
    half3 warmGroundPigment = lerp(envBounceBase, sunlitCourtyardGold, (half)(0.42 + 0.24 * goldenHourMask));

    half3 skyDomeFill = lerp(cobaltShadowPigment, lerp(zenithCol, horizonCol, 0.44h), 0.56h);
    // Warm apricot-peach skin subsurface pigment prevents grey-blue skin shadows!
    half3 warmSkinSubsurface  = half3(0.7180h, 0.2790h, 0.1640h);
    half3 warmSkinSkyFill     = lerp(half3(0.76h, 0.54h, 0.40h), horizonCol, 0.28h);
    skyDomeFill               = lerp(skyDomeFill, warmSkinSkyFill, skinWarmth01 * 0.62h);

    float upMask = saturate(normalWS.y * 0.5 + 0.5);
    half3 hemiAmbient = lerp(warmGroundPigment * 0.56h, skyDomeFill, (half)upMask);
    half ambScale = (half)lerp(0.22, 0.38, sunlitDayCurve);

    // Upward meadow / turquoise water / golden courtyard bounce onto undersides (eaves, cliffs, bridges, boats)
    float bounceMask = saturate(0.68 - normalWS.y * 0.56) * lerp(0.04, 0.16 + 0.09 * goldenHourMask, sunlitDayCurve) * (1.0 - overcast * 0.55);
    half3 warmGroundBounce = warmGroundPigment * (half3(0.010h, 0.009h, 0.006h) + gouacheAlbedo * 0.92h) * (half)bounceMask;

    // Crisp, deeply colored chromatic indigo-teal shadow harmony (NEVER chalky milky grey-blue wash!)
    float inShadeMask = saturate(1.0 - directFactor);
    float cloudShade01 = saturate((1.0 - cloudAtten) * 2.65);
    float lowSunBoost = 1.0 + 0.28 * goldenHourMask;
    half3 coolWash = lerp(lerp(deepTealFloor, coolTealShadow, 0.65h), cobaltShadowPigment, (half)saturate(0.30 + upMask * 0.44));
    half3 cloudPoolPigment = half3(0.0160h, 0.0880h, 0.0780h); // deep viridian-cobalt cumulus shadow wash
    coolWash = lerp(coolWash, cloudPoolPigment, (half)(cloudShade01 * 0.44 * upMask));
    half3 effectiveShadowWash = lerp(coolWash, warmSkinSubsurface, skinWarmth01 * 0.92h);
    // Keep additive base tiny so dark indigo tunics, crimson banners & shaded timber stay lush & deep (0% milky veil!)
    half3 shadowLiftBase = lerp(half3(0.005h, 0.011h, 0.018h), half3(0.022h, 0.012h, 0.008h), skinWarmth01);
    half3 shadowLift = effectiveShadowWash * (shadowLiftBase + gouacheAlbedo * 0.84h) * (half)(inShadeMask * lerp(0.12, 0.20, sunlitDayCurve) * lowSunBoost);

    half3 lit = directLit + gouacheAlbedo * hemiAmbient * ambScale + warmGroundBounce + warmTerminator + shadowLift;

    // 4.5 Subtle Warm Sunlit Grazing Rim on cliffs, eaves, architecture & props (kisses HDR for dreamy bloom!)
    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - positionWS);
    float ndv = saturate(dot(normalWS, viewDir));
    float omNdv = 1.0 - ndv;
    float sunRimAlign = saturate(dot(normalWS, sunDir) * 0.55 + 0.45) * lerp(0.22, 1.0, directShadow);
    float grazingRim = pow(max(omNdv, 0.0001), 3.8) * sunRimAlign * sunlitDayCurve * (1.0 - overcast * 0.72) * (1.0 - (float)skinWarmth01 * 0.65);
    half3 rimTint = lerp(half3(1.000h, 0.945h, 0.800h), half3(0.982h, 0.780h, 0.450h), (half)goldenHourMask);
    lit += lerp(sunCol, rimTint, 0.50h) * (half)(grazingRim * (0.10 + 0.14 * goldenHourMask));

    // 5. Subtle rain-wet sky reflection sheen on upward-facing road/rock/roof planes
    if (wetness > 0.02)
    {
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

half3 EvaluateGhibliGouacheLightingEx(
    half3 baseAlbedoLinear,
    float3 normalWS,
    float3 positionWS,
    half shadowAtten,
    half brushScale,
    half brushStrength,
    out float outCloudAtten)
{
    return EvaluateGhibliGouacheLightingRole(
        baseAlbedoLinear,
        normalWS,
        positionWS,
        shadowAtten,
        brushScale,
        brushStrength,
        0.0h,
        outCloudAtten);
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

// Clean Studio Ghibli Aerial Perspective (0% milky haze inside 0-160m; crisp sky-cerulean/periwinkle distant peaks!):
//   - 0-160m: Strictly 0.0 clear-day haze so 1-6m close-ups, artisans, village, dam & powerhouse stay jewel-bright!
//   - 180-1800m: Clean luminous sky-cerulean & periwinkle blue (#79B7D8 -> #A4D2E8 -> _FreeGuySkyHorizon), NEVER grey-green smog!
//   - Warm honey-apricot Mie solar forward scatter (#FDEDBC / #F4C18F) on distant sunlit ridges & golden hour!
half3 ApplyGhibliAerialPerspective(half3 litColor, float3 positionWS)
{
    float3 camVec = positionWS - _WorldSpaceCameraPos.xyz;
    float dist = length(camVec);
    float3 viewDir = dist > 0.001 ? camVec / dist : float3(0.0, 0.0, 1.0);

    float dayF = GhibliSafeDayFactor();
    float overcast = saturate(_FreeGuyAtmosphereExtra.z);
    float goldenHourMask = saturate(1.0 - abs(dayF - 0.63) * 3.0) * (1.0 - overcast * 0.72);
    float mistParam = _FreeGuyMistDensity > 0.0001 ? _FreeGuyMistDensity : 0.03;
    float riverY = _FreeGuyRiverBaseY > 1.0 ? _FreeGuyRiverBaseY : 42.0;

    // 1. Clean 2-Stage Aerial Depth strictly starting at 180m (0.0 clear-day haze inside 0-160m!)
    float midMountain = smoothstep(180.0, 780.0, dist) * (0.28 + 0.06 * goldenHourMask);
    float farHorizon  = smoothstep(620.0, 1800.0, dist) * (0.48 + 0.18 * saturate(mistParam));
    float farAerial   = saturate(midMountain + farHorizon * (1.0 - midMountain));

    // 2. Stratified low river-gorge valley mist (active in dawn / morning_valley_mist / rain, keeping foreground dam readable!)
    float gorgeMistStrength = smoothstep(0.08, 0.78, mistParam);
    float heightAboveRiver = max(0.0, positionWS.y - riverY);
    float valleyLayer = exp(-heightAboveRiver * 0.028);
    float gorgeDist = smoothstep(145.0, 860.0, dist);
    float valleyMist = gorgeDist * valleyLayer * gorgeMistStrength * 0.56;

    float fogFactor = clamp(farAerial + valleyMist * (1.0 - farAerial), 0.0, 0.88);
    if (fogFactor <= 0.001)
    {
        return litColor;
    }

    // 3. Clean Luminous Studio Ghibli Sky-Cerulean / Periwinkle Aerial Blue (#79B7D8 -> #A4D2E8 -> _FreeGuySkyHorizon)
    half3 horizonCol      = GhibliResolveSkyHorizon();
    half3 sunCol          = GhibliResolveSunColor();
    half3 ceruleanMidHaze = half3(0.191h, 0.474h, 0.687h); // #79B7D8 crisp luminous cerulean-periwinkle
    half3 periwinkleFar   = half3(0.371h, 0.644h, 0.807h); // #A4D2E8 airy distant sky-blue mist

    float tFarPeak = smoothstep(320.0, 980.0, dist);
    float tHorizon = smoothstep(740.0, 1700.0, dist);

    half3 dayBandCol = lerp(ceruleanMidHaze, periwinkleFar, (half)tFarPeak);
    dayBandCol = lerp(dayBandCol, horizonCol, (half)tHorizon);

    // Warm rose-apricot horizon lift during Golden Sunset (#D0908E -> #F4C18F)
    half3 sunsetAerial = lerp(half3(0.460h, 0.285h, 0.340h), half3(0.905h, 0.533h, 0.275h), (half)tFarPeak);
    dayBandCol = lerp(dayBandCol, lerp(sunsetAerial, horizonCol, (half)(tHorizon * 0.72)), (half)(goldenHourMask * 0.68));

    // Velvety moonlit sapphire-indigo aerial haze at night (#13222A -> #17496F)
    half3 nightMist = lerp(half3(0.007h, 0.018h, 0.032h), lerp(half3(0.009h, 0.067h, 0.159h), horizonCol * 0.85h, 0.55h), (half)tFarPeak);
    half3 baseMistTint = lerp(nightMist, dayBandCol, (half)smoothstep(0.04, 0.44, dayF));

    // Luminous pastel peach-pearl dawn/valley mist tint in misty weather
    half3 valleySteamTint = lerp(periwinkleFar, half3(0.930h, 0.785h, 0.680h), (half)(0.35 + 0.30 * goldenHourMask));
    baseMistTint = lerp(baseMistTint, lerp(baseMistTint, valleySteamTint, 0.44h), (half)(gorgeMistStrength * dayF));

    // 4. Warm Honey-Apricot Solar Mie Forward Scatter on distant ridges (> 200m)
    float3 sunDir = GhibliResolveSunDir();
    float sunAlign = saturate(dot(viewDir, sunDir));
    float mieScatter = pow(max(sunAlign, 0.0001), 4.2) * (0.22 + 0.78 * dayF) * smoothstep(200.0, 920.0, dist);
    half3 solarMieTint = lerp(half3(0.905h, 0.533h, 0.275h), half3(0.982h, 0.847h, 0.503h), (half)saturate(sunAlign * 1.1));
    solarMieTint = lerp(sunCol, solarMieTint, (half)(0.40 + 0.36 * goldenHourMask));
    half3 finalMistCol = lerp(baseMistTint, solarMieTint, (half)clamp(mieScatter * (0.48 + 0.28 * goldenHourMask), 0.0, 0.74));

    return lerp(litColor, finalMistCol, (half)fogFactor);
}

#endif
