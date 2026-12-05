#ifndef FREEGUY_GHIBLI_WATER_COMMON_INCLUDED
#define FREEGUY_GHIBLI_WATER_COMMON_INCLUDED

#include "GhibliLighting.hlsl"
#ifndef GHIBLI_WATER_DEEP_OPAQUE
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
#endif

TEXTURE2D(_BathymetryFlow);     SAMPLER(sampler_BathymetryFlow);
TEXTURE2D(_WaterNormalGradLUT); SAMPLER(sampler_WaterNormalGradLUT);
TEXTURE2D(_WaterStaticMasks);   SAMPLER(sampler_WaterStaticMasks);
TEXTURE2D(_SubmergedPebbleBed); SAMPLER(sampler_SubmergedPebbleBed);

CBUFFER_START(UnityPerMaterial)
    float4 _ShallowColor;
    float4 _MidColor;
    float4 _DeepColor;
    float4 _FoamColor;
    float4 _WorldBounds;
    float _IsReservoir;
    float _WaterLutsReady;
CBUFFER_END

struct WaterAttributes
{
    float4 positionOS : POSITION;
    float3 normalOS   : NORMAL;
};

struct WaterVaryings
{
    float4 positionCS : SV_POSITION;
    float3 positionWS : TEXCOORD0;
    float2 worldUV    : TEXCOORD1;
};

// Soft organic dancing Voronoi caustic lobes from 512x512 mipmapped _FreeGuyVoronoiLUT.b (ZERO honeycomb wireframe!)
float GhibliWaterVoronoi(float2 p, float animRate)
{
    float2 drift = float2(_FreeGuyTime * animRate * 0.032, -_FreeGuyTime * animRate * 0.024);
    float2 warp  = float2(
        sin(p.y * 0.75 + _FreeGuyTime * animRate * 0.65),
        cos(p.x * 0.70 - _FreeGuyTime * animRate * 0.58)) * 0.28;
    if (_FreeGuyVoronoiLutReady > 0.5)
    {
        float2 uvA = (p + warp) * 0.0625 + drift;
        float2 uvB = (p * 1.32 - warp * 0.8 + float2(7.1, 3.3)) * 0.0625 - drift * 0.82;
    #if defined(SHADER_STAGE_FRAGMENT) && !defined(SHADER_API_WEBGPU)
        float lobeA = SAMPLE_TEXTURE2D(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uvA).b;
        float lobeB = SAMPLE_TEXTURE2D(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uvB).b;
    #else
        float lobeA = SAMPLE_TEXTURE2D_LOD(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uvA, 0).b;
        float lobeB = SAMPLE_TEXTURE2D_LOD(_FreeGuyVoronoiLUT, sampler_FreeGuyVoronoiLUT, uvB, 0).b;
    #endif
        return saturate(lobeA * 0.58 + lobeB * 0.52);
    }
    else
    {
        float a = GhibliFbm2D((p + warp) * 0.55 + drift * 8.0);
        float b = GhibliFbm2D((p * 1.25 - warp) * 0.55 - drift * 6.5 + float2(7.1, 3.3));
        return saturate(a * b * 2.1);
    }
}

// Delicate Kazuo Oga dancing water sun-sparkles (#fffdf2) — crisp small horizontal/oval wavelet brush-glints
float GhibliOgaDancingSparkle(float2 worldXZ, float2 rippleAxis, float cellSize, float timeSec, float seedOffset)
{
    float2 p = worldXZ / cellSize + float2(seedOffset * 13.7, seedOffset * 7.3);
    float2 ip = floor(p);
    float2 fp = frac(p);
    float h1 = GhibliHash21(ip + float2(3.1, 8.7));
    float h2 = GhibliHash21(ip + float2(21.4, 15.9));
    float hPhase = GhibliHash21(ip + float2(43.2, 11.5));

    float activeCell = step(0.81, h1);
    float2 center = float2(0.24, 0.24) + 0.52 * float2(h2, frac(h1 * 7.13));
    float2 d = fp - center;

    float2 ax = normalize(rippleAxis + float2((h2 - 0.5) * 0.26, (frac(h1 * 3.7) - 0.5) * 0.26));
    float2 ay = float2(-ax.y, ax.x);
    float2 rd = float2(dot(d, ax), dot(d, ay));

    float osc = 0.5 + 0.5 * sin(timeSec * (2.5 + 2.2 * h2) + hPhase * 6.2831853);
    float twinkle = pow(max(osc, 0.0001), 7.0);

    float ovalMetric = sqrt(rd.x * rd.x * 0.34 + rd.y * rd.y * 2.95);
    float crispOvalDab = 1.0 - smoothstep(0.030, 0.078, ovalMetric);
    float microCross = exp(-abs(rd.x) * 32.0 - abs(rd.y) * 9.5) * 0.55
        + exp(-abs(rd.y) * 36.0 - abs(rd.x) * 10.5) * 0.35;
    return activeCell * twinkle * clamp(crispOvalDab * 1.35 + microCross, 0.0, 1.85);
}

#ifndef GHIBLI_WATER_DEEP_OPAQUE
// Crystal-clear shallow pebble-bed & sunlit sandbar refraction (1-tap pre-baked tileable LUT when ready!)
half3 SampleGhibliSubmergedPebbleBed(float2 refractXZ, float2 sunXZ, float dayF, out float outSandBarMask)
{
    if (_WaterLutsReady > 0.5)
    {
        half4 bakedPeb = SAMPLE_TEXTURE2D_LOD(_SubmergedPebbleBed, sampler_SubmergedPebbleBed, refractXZ * 0.125, 0);
        outSandBarMask = (float)bakedPeb.a;
        return bakedPeb.rgb * (half)lerp(0.32, 1.0, dayF);
    }

    outSandBarMask = 0.0;
    float edgeDist = 0.0;
    float cellHash = 0.5;
    float2 pillowGrad = float2(0.0, 0.0);

    float2 warp = float2(
        GhibliNoise2D(refractXZ * 0.55 + float2(3.1, -1.9)) - 0.5,
        GhibliNoise2D(refractXZ * 0.55 + float2(-6.4, 4.7)) - 0.5) * 0.16;
    GhibliCobbleVoronoi(refractXZ * 2.35 + warp, 0.84, edgeDist, cellHash, pillowGrad);

    float edgeSmall = 0.0;
    float hashSmall = 0.5;
    float2 gradSmall = float2(0.0, 0.0);
    GhibliCobbleVoronoi(refractXZ * 4.85 - warp * 1.4 + float2(11.3, 5.7), 0.80, edgeSmall, hashSmall, gradSmall);

    half3 colOchre      = half3(0.5776h, 0.3372h, 0.1329h);
    half3 colTerracotta = half3(0.4624h, 0.1470h, 0.0844h);
    half3 colMossJade   = half3(0.0685h, 0.2051h, 0.1119h);
    half3 colSlate      = half3(0.1329h, 0.1779h, 0.2232h);

    half3 pebbleCol = colOchre;
    if (cellHash < 0.27) pebbleCol = colSlate;
    else if (cellHash < 0.53) pebbleCol = colOchre;
    else if (cellHash < 0.76) pebbleCol = colMossJade;
    else pebbleCol = colTerracotta;

    half3 gravelTint = lerp(colSlate, colOchre, (half)hashSmall);
    float smallStoneMask = smoothstep(0.04, 0.14, edgeSmall) * (1.0 - smoothstep(0.11, 0.22, edgeDist));
    pebbleCol = lerp(pebbleCol * (half)(0.88 + 0.24 * frac(cellHash * 13.7)), gravelTint, (half)(smallStoneMask * 0.42));

    float sunPillow = saturate(0.56 - dot(pillowGrad, sunXZ) * 1.25);
    float mortarMask = smoothstep(0.024, 0.115, edgeDist);
    half3 creviceCol = half3(0.0185h, 0.0782h, 0.1022h);
    half3 shadedPebbles = lerp(creviceCol, pebbleCol * (half)(0.74 + 0.46 * sunPillow), (half)mortarMask);

    float sandPatch = smoothstep(0.56, 0.78, GhibliFbm2D(refractXZ * 0.14 + float2(7.3, -4.1)));
    outSandBarMask = sandPatch;
    half3 sunlitSandBar = half3(0.5149h, 0.8148h, 0.8550h);
    half3 bedCol = lerp(shadedPebbles, sunlitSandBar, (half)(sandPatch * 0.56));
    return bedCol * (half)lerp(0.32, 1.0, dayF);
}

// Soft, organic dancing Ponyo sunlit caustic shimmer (replaces rigid Voronoi honeycomb wireframe lines!)
float SampleGhibliSoftOrganicCaustics(float2 worldXZ, float2 nXZ, float timeSec)
{
    float2 q = worldXZ * 0.38 + nXZ * 1.45;
    float lobeA = GhibliWaterVoronoi(q, 0.95);
    float lobeB = GhibliWaterVoronoi(q * 1.42 + float2(4.7, -6.3), 1.25);
    // Soft feathered interference maxima (NO sharp geometric polygon outlines!)
    float softWeb = smoothstep(0.54, 0.86, lobeA * 0.56 + lobeB * 0.54);
    float gentleBreak = smoothstep(0.28, 0.78, GhibliFbm2D(worldXZ * 0.24 - float2(timeSec * 0.14, -timeSec * 0.11)));
    return saturate(softWeb * (0.45 + 0.55 * gentleBreak));
}

// Procedural V-shaped boulder/stepping-stone wakes & stepped riffle ribbons in shallow streams
float2 SampleStreamBoulderVWakes(float2 worldXZ, float2 flowDir, float2 perpDir, float timeSec)
{
    float cellSize = 4.8;
    float2 flowSpace = float2(dot(worldXZ, perpDir), dot(worldXZ, flowDir));
    float2 p = flowSpace / cellSize;
    float2 ip = floor(p);
    float2 fp = frac(p);

    float turqHalo = 0.0;
    float whiteCore = 0.0;

    [unroll]
    for (int j = -1; j <= 0; j++)
    {
        [unroll]
        for (int i = -1; i <= 1; i++)
        {
            float2 nb = float2((float)i, (float)j);
            float2 cellId = ip + nb;
            float hAct = GhibliHash21(cellId + float2(13.1, 29.7));
            if (hAct > 0.66)
            {
                float hX = GhibliHash21(cellId + float2(5.3, 9.1));
                float hY = GhibliHash21(cellId + float2(17.9, 3.7));
                float2 boulderLocal = nb + float2(0.25 + 0.50 * hX, 0.20 + 0.45 * hY);
                float2 relM = (fp - boulderLocal) * cellSize;

                float along = relM.y;
                float across = abs(relM.x);
                if (along > -0.22 && along < 3.85)
                {
                    float wakeSpread = 0.24 + sqrt(max(0.02, along + 0.24)) * 0.46;
                    float armDist = abs(across - wakeSpread);
                    float downstreamFade = (1.0 - smoothstep(1.35, 3.80, along)) * smoothstep(-0.22, 0.08, along);
                    float rippleScroll = GhibliNoise2D(float2(relM.x * 2.4, along * 2.2 - timeSec * 4.2 + hX * 6.0));

                    float haloArm = (1.0 - smoothstep(0.08, 0.34, armDist)) * downstreamFade;
                    float centerBoil = (1.0 - smoothstep(0.06, 0.42, length(float2(across * 1.25, along - 0.18)))) * 0.95;
                    float coreArm = (1.0 - smoothstep(0.02, 0.14, armDist)) * smoothstep(0.36, 0.76, rippleScroll) * downstreamFade;

                    turqHalo = max(turqHalo, clamp(haloArm * 0.85 + centerBoil, 0.0, 1.0));
                    whiteCore = max(whiteCore, clamp(coreArm + centerBoil * 0.82, 0.0, 1.0));
                }
            }
        }
    }
    return float2(turqHalo, whiteCore);
}
#endif

// Painterly Kazuo Oga Mirror Sky, 4-Step Cumulonimbus Cloud Billows & Lush Shoreline Canopy Reflection
half3 SampleGhibliMirrorSkyCloudCanopy(
    float3 posWS,
    float3 nWS,
    float3 reflDir,
    float2 windDir,
    float depthM,
    float dayF,
    float overcast,
    float mirrorCalm01,
    out float outCanopyMask)
{
    outCanopyMask = 0.0;
    half3 skyZen = GhibliResolveSkyZenith();
    half3 skyHor = GhibliResolveSkyHorizon();
    half3 skyMid = lerp(GhibliResolveSkyMid(), half3(0.0262h, 0.3712h, 0.6240h), (half)(0.42 * dayF)); // #2da4cf

    float elev01 = saturate(0.22 + max(reflDir.y, 0.0) * 0.78);
    half3 skyRefl = lerp(skyHor, skyMid, (half)smoothstep(0.0, 0.46, elev01));
    skyRefl = lerp(skyRefl, skyZen, (half)smoothstep(0.42, 0.96, elev01));

    float rippleDistort = lerp(28.0, 11.5, mirrorCalm01);
    float2 brushCoord = posWS.xz * float2(0.18, 0.52) + nWS.xz * 4.5;
    float brushTooth = (GhibliBrushGrain(brushCoord) - 0.5) * lerp(0.12, 0.06, mirrorCalm01);

    float2 cloudUV = (posWS.xz + nWS.xz * rippleDistort) * 0.0028 - windDir * (_FreeGuyTime * 0.010);
    float cloudBase = GhibliFbm2D(cloudUV * 2.1 + float2(2.3, -1.7));
    float cloudField = cloudBase + brushTooth * 0.85;

    float cloudMask = smoothstep(0.50, 0.58, cloudField);
    if (cloudMask > 0.005)
    {
        float litGrad = cloudBase + brushTooth * 0.85;
        half3 cBase       = lerp(skyHor * 0.82h, half3(0.1590h, 0.3005h, 0.4452h), (half)dayF);
        half3 cPeriwinkle = lerp(GhibliResolveCloudUnderside(), half3(0.3050h, 0.4800h, 0.6240h), 0.55h);
        half3 cPearlAqua  = half3(0.7379h, 0.8632h, 0.8963h);
        half3 cIvoryCrown = lerp(GhibliResolveCloudTop(), half3(1.0000h, 0.9911h, 0.9131h), 0.5h);

        half3 celCloud = cBase;
        celCloud = lerp(celCloud, cPeriwinkle, (half)smoothstep(0.49, 0.54, litGrad));
        celCloud = lerp(celCloud, cPearlAqua,  (half)smoothstep(0.58, 0.64, litGrad));
        celCloud = lerp(celCloud, cIvoryCrown, (half)smoothstep(0.67, 0.73, litGrad));
        celCloud *= (half)lerp(0.35, 1.0, smoothstep(0.04, 0.78, dayF)) * (half)lerp(1.0, 0.76, overcast);

        float cloudWeight = cloudMask * lerp(0.36, 0.76, mirrorCalm01) * (1.0 - overcast * 0.45);
        skyRefl = lerp(skyRefl, celCloud, (half)cloudWeight);
    }

#ifndef GHIBLI_WATER_DEEP_OPAQUE
    if (depthM < 5.2 && depthM > 0.01)
    {
        float canopyNoiseA = GhibliFbm2D(posWS.xz * 0.052 + nWS.xz * 1.85);
        float maxCanopyReachM = (1.15 + 3.15 * smoothstep(0.32, 0.78, canopyNoiseA)) * lerp(0.55, 1.18, mirrorCalm01);
        float rippleEdge = depthM + brushTooth * 2.4 + (canopyNoiseA - 0.5) * 0.65;
        float canopySil = (1.0 - smoothstep(maxCanopyReachM * 0.58, maxCanopyReachM, rippleEdge))
            * smoothstep(0.02, 0.18, depthM);

        outCanopyMask = saturate(canopySil);
        if (outCanopyMask > 0.005)
        {
            half3 deepCanopyViridian = half3(0.0168h, 0.0823h, 0.0356h);
            half3 midCanopyMoss      = half3(0.0382h, 0.1559h, 0.0545h);
            half3 sunlitCanopyCrown  = half3(0.0976h, 0.2705h, 0.0648h);

            float crownBand = smoothstep(0.45, 0.78, canopyNoiseA + brushTooth);
            half3 canopyCol = lerp(deepCanopyViridian, midCanopyMoss, (half)smoothstep(0.25, 0.62, canopyNoiseA));
            canopyCol = lerp(canopyCol, sunlitCanopyCrown, (half)(crownBand * 0.55 * dayF * (1.0 - overcast * 0.65)));
            canopyCol *= (half)lerp(0.24, 0.96, smoothstep(0.02, 0.75, dayF));

            skyRefl = lerp(skyRefl, canopyCol, (half)(outCanopyMask * lerp(0.42, 0.78, mirrorCalm01)));
        }
    }
#endif

    return skyRefl;
}

#ifndef GHIBLI_WATER_DEEP_OPAQUE
float EvaluateSingleFishBody(float2 deltaMeters, float2 swimDir, float fishLen, float wagPhase)
{
    float2 rightDir = float2(swimDir.y, -swimDir.x);
    float along = dot(deltaMeters, swimDir);
    float across = dot(deltaMeters, rightDir);
    if (abs(along) > fishLen * 0.68 || abs(across) > fishLen * 0.28)
    {
        return 0.0;
    }

    float u = along / max(0.05, fishLen * 0.5);
    float wagAmp = (0.040 * fishLen) * saturate((0.82 - u) * 0.72);
    float spineOffset = sin(wagPhase - u * 2.85) * wagAmp;
    float lat = abs(across - spineOffset);

    float tBody = saturate((1.0 - u) / 1.74);
    float bodyHalfW = fishLen * (0.142 * sin(pow(max(tBody, 0.0001), 0.62) * 3.14159265)
        + 0.025 * smoothstep(0.55, 0.95, tBody));
    float inBody = step(-0.74, u) * step(u, 1.0)
        * (1.0 - smoothstep(bodyHalfW * 0.64, bodyHalfW + 0.018, lat));

    float tFin = saturate((u - 0.04) / 0.34);
    float finHalfW = fishLen * 0.205 * sin(tFin * 3.14159265);
    float inPectoral = step(0.04, u) * step(u, 0.38)
        * (1.0 - smoothstep(finHalfW * 0.55, finHalfW + 0.015, lat)) * 0.52;

    float tTail = saturate((-0.66 - u) / 0.54);
    float tailOuterW = fishLen * lerp(0.028, 0.145, tTail);
    float tailNotchW = fishLen * smoothstep(0.40, 1.0, tTail) * 0.068;
    float inTail = step(-1.20, u) * step(u, -0.66)
        * (1.0 - smoothstep(tailOuterW * 0.72, tailOuterW + 0.016, lat))
        * smoothstep(tailNotchW * 0.45, tailNotchW + 0.015, lat);

    return saturate(max(max(inBody, inPectoral), inTail));
}

float SampleShallowFishSchoolLayer(float2 seabedXZ, float cellSize, float seedOffset)
{
    float2 p = seabedXZ / cellSize + float2(seedOffset * 11.3, -seedOffset * 7.9);
    float2 ip = floor(p);
    float2 fp = frac(p);

    float hAct = GhibliHash21(ip + float2(5.1, 13.7));
    if (hAct < 0.46)
    {
        return 0.0;
    }

    float hRot = GhibliHash21(ip + float2(19.3, 4.7));
    float hSpd = GhibliHash21(ip + float2(31.7, 23.1));
    float hPhs = GhibliHash21(ip + float2(47.9, 11.2));

    float angCell = hRot * 6.2831853;
    float ca = cos(angCell);
    float sa = sin(angCell);
    float rate = 0.34 + 0.24 * hSpd;
    float t = _FreeGuyTime * rate + hPhs * 6.2831853;

    float rx = 0.22 * cellSize;
    float rz = 0.16 * cellSize;
    float2 localPos1 = float2(rx * sin(t), rz * cos(t));
    float2 localVel1 = float2(rx * cos(t), -rz * sin(t));
    float2 orbit1 = float2(localPos1.x * ca - localPos1.y * sa, localPos1.x * sa + localPos1.y * ca);
    float2 dir1 = normalize(float2(localVel1.x * ca - localVel1.y * sa, localVel1.x * sa + localVel1.y * ca));

    float2 sampleM = (fp - float2(0.5, 0.5)) * cellSize;
    float fishLen = lerp(0.44, 0.64, frac(hAct * 7.31));
    float wagPhase = _FreeGuyTime * (6.2 + 2.5 * hSpd) + hPhs * 12.566;

    float silhouette = EvaluateSingleFishBody(sampleM - orbit1, dir1, fishLen, wagPhase);
    if (hSpd > 0.42)
    {
        float t2 = t - 0.56;
        float2 localPos2 = float2(rx * sin(t2), rz * cos(t2) + 0.088 * cellSize);
        float2 localVel2 = float2(rx * cos(t2), -rz * sin(t2));
        float2 orbit2 = float2(localPos2.x * ca - localPos2.y * sa, localPos2.x * sa + localPos2.y * ca);
        float2 dir2 = normalize(float2(localVel2.x * ca - localVel2.y * sa, localVel2.x * sa + localVel2.y * ca));
        float companion = EvaluateSingleFishBody(sampleM - orbit2, dir2, fishLen * 0.80, wagPhase + 1.85);
        silhouette = max(silhouette, companion * 0.88);
    }
    return silhouette;
}

float SampleCoveAndPierFishHabitat(float2 posXZ, float isRes, float shoalEnv)
{
    if (isRes > 0.5)
    {
        float coveBox = smoothstep(-42.0, -16.0, posXZ.x) * (1.0 - smoothstep(116.0, 142.0, posXZ.x))
            * smoothstep(378.0, 402.0, posXZ.y) * (1.0 - smoothstep(556.0, 578.0, posXZ.y));
        float dHaoNam = length(posXZ - float2(-284.85, 263.97));
        float dCauCa  = length(posXZ - float2(494.59, -426.49));
        float pierZones = max(1.0 - smoothstep(28.0, 66.0, dHaoNam), 1.0 - smoothstep(28.0, 66.0, dCauCa));
        return saturate(max(max(coveBox, pierZones), shoalEnv));
    }

    float2 segA = float2(-648.0, -430.0);
    float2 segB = float2(-452.0, -360.0);
    float2 ab = segB - segA;
    float tSeg = saturate(dot(posXZ - segA, ab) / max(1.0, dot(ab, ab)));
    float dRiverCorridor = length(posXZ - (segA + ab * tSeg));
    return saturate(max(1.0 - smoothstep(36.0, 78.0, dRiverCorridor), shoalEnv));
}
#endif

float SampleSlackwaterShoalEnvelopeFallback(float2 posXZ, float isRes)
{
    if (isRes > 0.5)
    {
        float s0 = 1.0 - smoothstep(14.0, 26.0, length(posXZ - float2(-244.0,  290.0)));
        float s1 = 1.0 - smoothstep(15.0, 28.0, length(posXZ - float2( 522.0, -414.0)));
        float s2 = 1.0 - smoothstep(13.0, 25.0, length(posXZ - float2( 538.0,  -12.0)));
        float s3 = 1.0 - smoothstep(15.0, 28.0, length(posXZ - float2(  16.0,  472.0)));
        float s4 = 1.0 - smoothstep(14.0, 26.0, length(posXZ - float2( 232.0,  -62.0)));
        return saturate(max(max(max(s0, s1), max(s2, s3)), s4));
    }
    float t0 = 1.0 - smoothstep(14.0, 26.0, length(posXZ - float2(-238.0, -162.0)));
    float t1 = 1.0 - smoothstep(13.0, 25.0, length(posXZ - float2(-555.0, -354.0)));
    float t2 = 1.0 - smoothstep(14.0, 28.0, length(posXZ - float2(-636.0, -435.0)));
    float t3 = 1.0 - smoothstep(10.0, 22.0, length(posXZ - float2(-642.0, -412.0)));
    return saturate(max(max(t0, t1), max(t2, t3)));
}

float SampleSlackwaterLanternPoolFallback(float2 posXZ, float isRes)
{
    if (isRes > 0.5)
    {
        float l0 = 1.0 - smoothstep(2.5, 17.5, length(posXZ - float2(-236.0,  296.0)));
        float l1 = 1.0 - smoothstep(2.5, 17.5, length(posXZ - float2( 530.0, -412.0)));
        float l2 = 1.0 - smoothstep(4.0, 24.0, length(posXZ - float2(  16.0,  472.0)));
        float l3 = 1.0 - smoothstep(3.0, 18.0, length(posXZ - float2(-244.0,  290.0)));
        return saturate(max(max(l0, l1), max(l2, l3)));
    }
    float r0 = 1.0 - smoothstep(2.5, 18.0, length(posXZ - float2(-642.0, -412.0)));
    float r1 = 1.0 - smoothstep(3.0, 19.0, length(posXZ - float2(-555.0, -354.0)));
    float r2 = 1.0 - smoothstep(3.0, 18.0, length(posXZ - float2(-238.0, -162.0)));
    return saturate(max(r0, max(r1, r2)));
}

float SampleShelteredMirrorCalmnessFallback(float2 posXZ, float isRes, float rapidHotspot, float shoalEnv)
{
    if (isRes > 0.5)
    {
        float dHaoNam = length(posXZ - float2(-284.85, 263.97));
        float dCauCa  = length(posXZ - float2(494.59, -426.49));
        float dLangChai = length(posXZ - float2(47.0, 480.0));
        float shelteredCove = max(
            max(1.0 - smoothstep(35.0, 130.0, dHaoNam), 1.0 - smoothstep(35.0, 130.0, dCauCa)),
            1.0 - smoothstep(45.0, 145.0, dLangChai));
        return saturate(0.68 + 0.30 * max(shelteredCove, shoalEnv));
    }
    float dCafe = length(posXZ - float2(-551.6, -405.3));
    float dMill = length(posXZ - float2(-492.0, -380.0));
    float riversidePool = max(1.0 - smoothstep(18.0, 68.0, dCafe), 1.0 - smoothstep(18.0, 62.0, dMill));
    return saturate((0.30 + 0.48 * max(riversidePool, shoalEnv)) * (1.0 - saturate(rapidHotspot) * 0.72));
}

WaterVaryings WaterVert(WaterAttributes IN)
{
    WaterVaryings OUT;
    float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
    float windStr = (_FreeGuyAtmosphereExtra.w > 0.5 || _FreeGuyWindParams.z > 0.01) ? _FreeGuyWindParams.z : 0.42;
    float freqScale = lerp(2.1, 1.0, saturate(_IsReservoir));
    float wave = sin(posWS.x * 0.075 + _FreeGuyTime * 1.45 * freqScale)
        * cos(posWS.z * 0.068 - _FreeGuyTime * 1.18 * freqScale)
        * (0.015 + 0.016 * windStr);
    posWS.y += wave;

    OUT.positionWS = posWS;
    OUT.positionCS = TransformWorldToHClip(posWS);
    OUT.worldUV = (posWS.xz - _WorldBounds.zw) / max(float2(1.0, 1.0), _WorldBounds.xy);
    return OUT;
}

half4 WaterFrag(WaterVaryings IN) : SV_Target
{
    float quality = GhibliEffectiveQuality();
    float camDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
    float isRes = saturate(_IsReservoir);
    float isTail = 1.0 - isRes;
    float2 uvClamped = clamp(IN.worldUV, 0.001, 0.999);
    bool useLuts = (_WaterLutsReady > 0.5);

    // 1-tap pre-blurred Bathymetry & Flow LUT when baked; otherwise 5-tap smooth filter active on BOTH Balanced & High!
    float4 bathySmooth = SAMPLE_TEXTURE2D(_BathymetryFlow, sampler_BathymetryFlow, uvClamped);
    if (!useLuts && quality >= 0.5)
    {
        float2 texel = float2(1.75 / 512.0, 1.75 / 512.0);
        float4 bathyL = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped - float2(texel.x, 0.0), 0.001, 0.999), 0);
        float4 bathyR = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped + float2(texel.x, 0.0), 0.001, 0.999), 0);
        float4 bathyD = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped - float2(0.0, texel.y), 0.001, 0.999), 0);
        float4 bathyU = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, clamp(uvClamped + float2(0.0, texel.y), 0.001, 0.999), 0);
        bathySmooth = (bathySmooth * 2.0 + bathyL + bathyR + bathyD + bathyU) / 6.0;
    }

    float rawChannel = lerp(bathySmooth.g, bathySmooth.r, isRes);
    float signedDepthM = rawChannel * 30.0 - 4.0;

    float2 halfCore = _WorldBounds.xy * 0.5;
    float2 overCore = max(float2(0.0, 0.0), abs(IN.positionWS.xz) - halfCore);
    float outBlend = smoothstep(0.0, 36.0, max(overCore.x, overCore.y));
    if (outBlend > 0.001)
    {
        float damUpstreamSide = IN.positionWS.x * 0.76 + IN.positionWS.z * 0.65;
        if (isRes > 0.5)
        {
            float openResDepth = (damUpstreamSide > 132.0) ? 14.0 : -4.0;
            signedDepthM = lerp(signedDepthM, openResDepth, outBlend);
        }
        else
        {
            bool swRiverExit = (damUpstreamSide < -320.0) && (IN.positionWS.x < -280.0);
            if (!swRiverExit)
            {
                signedDepthM = lerp(signedDepthM, -4.0, outBlend);
            }
        }
    }

    float depthM = max(0.0, signedDepthM);

    float2 analyticFlow = isRes > 0.5
        ? normalize(float2(-0.55, -0.45))
        : normalize(float2(-0.74, -0.67));
    float2 rawFlow = bathySmooth.ba * 2.0 - 1.0;
    float rawFlowLen = length(rawFlow);
    float2 flowDir = (rawFlowLen > 0.08 && outBlend < 0.95)
        ? normalize(lerp(rawFlow / rawFlowLen, analyticFlow, 0.25 + 0.75 * outBlend))
        : analyticFlow;
    float2 perpDir = float2(-flowDir.y, flowDir.x);

    // 1-tap pre-baked static hydraulic hotspots, shoals, calm coves & lantern pools (replaces ~18 length() calls!)
    float rapidHotspot;
    float shoalMask;
    float mirrorCalm01;
    float lanternPoolBaked;
    if (useLuts && outBlend < 0.05)
    {
        float4 staticMasks = SAMPLE_TEXTURE2D_LOD(_WaterStaticMasks, sampler_WaterStaticMasks, uvClamped, 0);
        rapidHotspot     = isTail * staticMasks.r;
        shoalMask        = staticMasks.g;
        mirrorCalm01     = staticMasks.b;
        lanternPoolBaked = staticMasks.a;
    }
    else
    {
        float dPlunge = length(IN.positionWS.xz - float2(-219.6, -63.2));
        float dPowerhouse = length(IN.positionWS.xz - float2(-42.0, 28.0));
        float dConfluence = length(IN.positionWS.xz - float2(-201.4, -256.1));
        float dBridge = length(IN.positionWS.xz - float2(-575.0, -405.0));
        rapidHotspot = isTail * saturate(
            (1.0 - smoothstep(18.0, 95.0, dPlunge)) * 0.95 +
            (1.0 - smoothstep(14.0, 92.0, dPowerhouse)) * 0.85 +
            (1.0 - smoothstep(16.0, 90.0, dConfluence)) * 0.78 +
            (1.0 - smoothstep(14.0, 88.0, dBridge)) * 0.68);
        shoalMask = SampleSlackwaterShoalEnvelopeFallback(IN.positionWS.xz, isRes);
        mirrorCalm01 = SampleShelteredMirrorCalmnessFallback(IN.positionWS.xz, isRes, rapidHotspot, shoalMask);
        lanternPoolBaked = SampleSlackwaterLanternPoolFallback(IN.positionWS.xz, isRes);
    }

#ifdef GHIBLI_WATER_DEEP_OPAQUE
    shoalMask = 0.0;
    float effectiveDepthM = max(depthM, 4.4);
    float crystalShallow01 = 0.0;
#else
    float effectiveDepthM = lerp(depthM, min(depthM, 2.15), shoalMask * 0.85);
    float crystalShallow01 = 1.0 - smoothstep(1.35, 2.65, effectiveDepthM);
#endif

    // 1. Crystal-Clear Ponyo / Marnie Beer-Lambert Optical Absorption (exact #74 Table 1D linear pigments):
    //    Shallow Crystal Jade (#98C5A2) -> Mid Turquoise-Jade (#4AA5A1) -> Deep Cerulean-Teal (#218795)
    half3 shallowJade      = half3(0.3140h, 0.5580h, 0.3610h); // #98C5A2 shallow crystal jade (ponyo041)
    half3 midTurqJade      = half3(0.0680h, 0.3760h, 0.3560h); // #4AA5A1 mid turquoise-jade (ponyo044)
    half3 deepCeruleanTeal = half3(0.0150h, 0.2420h, 0.3010h); // #218795 deep cerulean-teal (ponyo044)
    half3 crystalAquaShoal = half3(0.2850h, 0.6400h, 0.6100h); // luminous shallow turquoise stream margin

    half3 colShallow = lerp(shallowJade, lerp(midTurqJade, (half3)_ShallowColor.rgb, 0.25h), 0.28h);
    colShallow = lerp(colShallow, crystalAquaShoal, (half)(isTail * 0.24));
    half3 colMid     = lerp(midTurqJade, (half3)_MidColor.rgb, 0.22h);
    half3 colDeep    = lerp(deepCeruleanTeal, (half3)_DeepColor.rgb, 0.25h);

    float tMid  = saturate(1.0 - exp(-effectiveDepthM * 0.52));
    float tDeep = saturate(1.0 - exp(-max(0.0, effectiveDepthM - 1.55) * 0.30));
    half3 dayWaterBody = lerp(colShallow, colMid, (half)tMid);
#ifndef GHIBLI_WATER_DEEP_OPAQUE
    float jadeT = saturate(effectiveDepthM / 2.8);
    half3 slackwaterJade = lerp(shallowJade, midTurqJade, (half)smoothstep(0.0, 1.0, jadeT));
    dayWaterBody = lerp(dayWaterBody, slackwaterJade, (half)(crystalShallow01 * 0.62));
#endif
    dayWaterBody = lerp(dayWaterBody, colDeep, (half)(tDeep * (1.0 - crystalShallow01 * 0.68) * 0.90));

    // 2. Glitch-Free Dual-Phase Cosine Valve Flow Advection + Finite-Difference Ripple Normals (active on Balanced & High!)
    float cycleRate = lerp(0.115, 0.068, isRes);
    float phase0 = frac(_FreeGuyTime * cycleRate);
    float phase1 = frac(_FreeGuyTime * cycleRate + 0.5);
    float w0 = 0.5 - 0.5 * cos(phase0 * 6.2831853);
    float advectSpan = lerp(34.0, 4.2, isRes);

    float2 windDir = length(_FreeGuyWindParams.xy) > 0.01 ? normalize(_FreeGuyWindParams.xy) : float2(0.82, 0.57);
    float windStr = (_FreeGuyAtmosphereExtra.w > 0.5 || _FreeGuyWindParams.z > 0.01) ? _FreeGuyWindParams.z : 0.42;
    float2 contDrift = analyticFlow * (_FreeGuyTime * lerp(1.55, 0.16, isRes));

    float2 advXZ0 = IN.positionWS.xz - flowDir * ((phase0 - 0.5) * advectSpan) - contDrift;
    float2 advXZ1 = IN.positionWS.xz - flowDir * ((phase1 - 0.5) * advectSpan) - contDrift + float2(37.3, 19.7);

    float rA;
    float rB;
    float vor;
    float3 nWS;

    if (useLuts)
    {
        float2 uv0 = (advXZ0 * 0.082 - windDir * (_FreeGuyTime * 0.12)) * 0.03125;
        float4 ng0 = SAMPLE_TEXTURE2D_LOD(_WaterNormalGradLUT, sampler_WaterNormalGradLUT, uv0, 0);
        float dX;
        float dZ;
        if (quality < 0.5)
        {
            rA = ng0.r;
            dX = (ng0.g - 0.5) * 0.125;
            dZ = (ng0.b - 0.5) * 0.125;
            float2 rotB0 = float2(0.80 * advXZ0.x - 0.60 * advXZ0.y, 0.60 * advXZ0.x + 0.80 * advXZ0.y) * 0.135;
            rB = GhibliFbm2D(rotB0);
            vor = GhibliWaterVoronoi(advXZ0 * 0.105, 1.05 + isTail * 0.75);
        }
        else
        {
            float2 uv1 = (advXZ1 * 0.082 - windDir * (_FreeGuyTime * 0.12)) * 0.03125;
            float4 ng1 = SAMPLE_TEXTURE2D_LOD(_WaterNormalGradLUT, sampler_WaterNormalGradLUT, uv1, 0);
            float4 ngMix = lerp(ng1, ng0, w0);
            rA = ngMix.r;
            dX = (ngMix.g - 0.5) * 0.125;
            dZ = (ngMix.b - 0.5) * 0.125;

            float2 rotB0 = float2(0.80 * advXZ0.x - 0.60 * advXZ0.y, 0.60 * advXZ0.x + 0.80 * advXZ0.y) * 0.135;
            float2 rotB1 = float2(0.80 * advXZ1.x - 0.60 * advXZ1.y, 0.60 * advXZ1.x + 0.80 * advXZ1.y) * 0.135;
            rB = lerp(GhibliFbm2D(rotB1), GhibliFbm2D(rotB0), w0);
            vor = lerp(
                GhibliWaterVoronoi(advXZ1 * 0.105, 1.05 + isTail * 0.75),
                GhibliWaterVoronoi(advXZ0 * 0.105, 1.05 + isTail * 0.75),
                w0);
        }

        float calmDamp = lerp(1.0, 0.45, mirrorCalm01);
        float waveAmp = (0.036 + 0.044 * windStr) * calmDamp * (0.72 + 0.45 * isTail + 0.30 * rapidHotspot);
        nWS = normalize(float3(dX * waveAmp * 8.5, 1.0, dZ * waveAmp * 8.5));
    }
    else
    {
        if (quality < 0.5)
        {
            rA = GhibliFbm2D(advXZ0 * 0.082 - windDir * (_FreeGuyTime * 0.12));
            float2 rotB0 = float2(0.80 * advXZ0.x - 0.60 * advXZ0.y, 0.60 * advXZ0.x + 0.80 * advXZ0.y) * 0.135;
            rB = GhibliFbm2D(rotB0);
            vor = GhibliWaterVoronoi(advXZ0 * 0.105, 1.05 + isTail * 0.75);
        }
        else
        {
            float rA0 = GhibliFbm2D(advXZ0 * 0.082 - windDir * (_FreeGuyTime * 0.12));
            float rA1 = GhibliFbm2D(advXZ1 * 0.082 - windDir * (_FreeGuyTime * 0.12));
            rA  = lerp(rA1, rA0, w0);

            float2 rotB0 = float2(0.80 * advXZ0.x - 0.60 * advXZ0.y, 0.60 * advXZ0.x + 0.80 * advXZ0.y) * 0.135;
            float2 rotB1 = float2(0.80 * advXZ1.x - 0.60 * advXZ1.y, 0.60 * advXZ1.x + 0.80 * advXZ1.y) * 0.135;
            rB  = lerp(GhibliFbm2D(rotB1), GhibliFbm2D(rotB0), w0);

            vor = lerp(
                GhibliWaterVoronoi(advXZ1 * 0.105, 1.05 + isTail * 0.75),
                GhibliWaterVoronoi(advXZ0 * 0.105, 1.05 + isTail * 0.75),
                w0);
        }

        if (quality >= 0.5)
        {
            float eps = 0.45;
            float rAx = lerp(
                GhibliFbm2D((advXZ1 + float2(eps, 0.0)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                GhibliFbm2D((advXZ0 + float2(eps, 0.0)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                w0);
            float rAz = lerp(
                GhibliFbm2D((advXZ1 + float2(0.0, eps)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                GhibliFbm2D((advXZ0 + float2(0.0, eps)) * 0.082 - windDir * (_FreeGuyTime * 0.12)),
                w0);
            float calmDamp = lerp(1.0, 0.45, mirrorCalm01);
            float waveAmp = (0.036 + 0.044 * windStr) * calmDamp * (0.72 + 0.45 * isTail + 0.30 * rapidHotspot);
            nWS = normalize(float3((rA - rAx) * waveAmp * 8.5, 1.0, (rA - rAz) * waveAmp * 8.5));
        }
        else
        {
            nWS = normalize(float3((rA - 0.5) * 0.09, 1.0, (rB - 0.5) * 0.09));
        }
    }

    // Hand-painted elongated directional river/stream current ribbons (skipped on calm reservoir!)
    float currentRibbon = 0.0;
    if (isTail > 0.5)
    {
        float alongCoord  = dot(IN.positionWS.xz, flowDir);
        float acrossCoord = dot(IN.positionWS.xz, perpDir);
        float ribbonNoiseA = GhibliFbm2D(float2(acrossCoord * 0.30 + (rA - 0.5) * 0.9, alongCoord * 0.024 - _FreeGuyTime * 1.05));
        float ribbonNoiseB = GhibliNoise2D(float2(acrossCoord * 0.56 - (rB - 0.5) * 0.7 + 4.3, alongCoord * 0.040 - _FreeGuyTime * 1.42));
        currentRibbon = smoothstep(0.58, 0.82, ribbonNoiseA * 0.62 + ribbonNoiseB * 0.38)
            * smoothstep(0.18, 1.45, depthM) * (0.36 + 0.64 * rapidHotspot);
    }

    float dayF = GhibliSafeDayFactor();
    float overcast = saturate(_FreeGuyAtmosphereExtra.z);
    float nightGlow = 1.0 - smoothstep(0.08, 0.52, dayF);
    float dayRadiance = lerp(0.58, 1.0, smoothstep(0.0, 0.85, dayF)) * lerp(1.0, 0.68, overcast);

    float3 sunDir = GhibliResolveSunDir();
    half3 sunCol = GhibliResolveSunColor();
    float clearSunMask = (1.0 - overcast * 0.85);

#ifndef GHIBLI_WATER_DEEP_OPAQUE
    // 2.5 Crystal-Clear Shallow Pebble-Bed Refraction (active in BOTH Balanced & High!)
    float shallowPebbleGate = (1.0 - smoothstep(0.62, 1.55, effectiveDepthM)) * smoothstep(0.02, 0.12, effectiveDepthM);
    float pebbleDistFade = 1.0 - smoothstep(65.0, 140.0, camDist);
    if (quality >= 0.5 && shallowPebbleGate > 0.005 && pebbleDistFade > 0.005)
    {
        float2 refractXZ = IN.positionWS.xz + nWS.xz * (effectiveDepthM * 0.56) - sunDir.xz * (effectiveDepthM * 0.24);
        float sandBarMask = 0.0;
        half3 pebbleBedCol = SampleGhibliSubmergedPebbleBed(refractXZ, sunDir.xz, dayF, sandBarMask);

        half3 waterVeilTint = lerp(shallowJade, crystalAquaShoal, (half)(0.38 + 0.42 * sandBarMask));
        float beerTransmittance = exp(-effectiveDepthM * 1.02) * (0.68 + 0.22 * isTail);
        half3 refractedShoal = lerp(dayWaterBody, lerp(pebbleBedCol, pebbleBedCol * waterVeilTint * 1.42h, 0.44h), (half)beerTransmittance);
        dayWaterBody = lerp(dayWaterBody, refractedShoal, (half)(shallowPebbleGate * pebbleDistFade * (1.0 - rapidHotspot * 0.65)));
    }

    // 2.8 Grassy/Flowery Bank Reflection Collar & Crisp Cel Dark-Indigo Canopy Shadow Bands
    float bankCollarBand = (1.0 - smoothstep(0.28, 2.25, depthM)) * smoothstep(0.01, 0.09, depthM);
    if (bankCollarBand > 0.004)
    {
        float bankCanopyFbm = GhibliFbm2D(IN.positionWS.xz * 0.052 + nWS.xz * 1.4 - float2(2.7, 5.1));
        float bankBrush = GhibliBrushGrain(IN.positionWS.xz * 0.28 + flowDir * (_FreeGuyTime * 0.08));
        float celShadowStep = smoothstep(0.49, 0.57, bankCanopyFbm + (bankBrush - 0.5) * 0.14);
        half3 viridianBankCollar = half3(0.0045h, 0.0697h, 0.0495h);
        half3 celIndigoShadow    = half3(0.0091h, 0.0637h, 0.1391h);

        half3 collarPigment = lerp(viridianBankCollar, celIndigoShadow, (half)(0.46 + 0.42 * celShadowStep));
        float collarStrength = bankCollarBand * (0.30 + 0.42 * celShadowStep) * (0.45 + 0.55 * mirrorCalm01) * dayF;
        dayWaterBody = lerp(dayWaterBody, collarPigment, (half)clamp(collarStrength, 0.0, 0.58));
    }
#endif

    // 3. Diurnal & Velvety Moonlit Indigo Nocturnal Water (exact #74 Marnie #22 #13222A & Dusk Mirror #917B8B)
    float goldenMaskW = saturate(1.0 - abs(dayF - 0.63) * 3.0) * (1.0 - overcast * 0.72);
    half3 duskMirrorCol = half3(0.2830h, 0.1980h, 0.2580h); // #917B8B dusk mirror water (chihiro043)
    dayWaterBody = lerp(dayWaterBody, lerp(dayWaterBody, duskMirrorCol, 0.52h), (half)(goldenMaskW * 0.65));

    half3 nightShallow = half3(0.0110h, 0.0360h, 0.0520h);
    half3 nightMid     = half3(0.0070h, 0.0160h, 0.0230h); // #13222A velvety Marnie night indigo water
    half3 nightDeep    = half3(0.0045h, 0.0110h, 0.0200h);
    half3 nightWaterBody = lerp(nightMid, nightShallow, (half)exp(-effectiveDepthM * 0.65));
    nightWaterBody = lerp(nightWaterBody, nightDeep, (half)(tDeep * 0.85));

    half3 waterCol = lerp(dayWaterBody * (half)dayRadiance, nightWaterBody, (half)(nightGlow * 0.92));

    // Soft organic sunlit dancing Voronoi light caustics (ZERO rigid wireframe honeycomb!)
    float vorFacet = smoothstep(0.56, 0.88, vor);
    float shallowCaustic = vorFacet * exp(-effectiveDepthM * 0.50);
    waterCol += lerp(colShallow, half3(0.468h, 0.799h, 0.839h), 0.35h) * (half)(shallowCaustic * 0.18 * dayF * (1.0 - overcast * 0.6));
    waterCol += half3(0.032h, 0.095h, 0.135h) * (half)(nightGlow * (shallowCaustic * 0.05 + currentRibbon * 0.08));

    half3 pearlescentAqua = half3(0.4680h, 0.7990h, 0.8390h); // #B6E7EC Ponyo water foam / sparkle aqua
    half3 streamTint = lerp(colShallow, pearlescentAqua, 0.45h) * (half)dayRadiance;
    waterCol = lerp(waterCol, streamTint, (half)clamp(currentRibbon * 0.42 * dayF, 0.0, 0.42));

#ifndef GHIBLI_WATER_DEEP_OPAQUE
    // 3.5 Clear Shallow Cove & Pier Organic Dancing Light Caustics & Swimming Fish Silhouettes (active on Balanced & High!)
    float clearShallowBand = smoothstep(0.12, 0.46, effectiveDepthM) * (1.0 - smoothstep(3.45, 4.50, effectiveDepthM));
    float underDistFade = 1.0 - smoothstep(80.0, 150.0, camDist);
    if (quality >= 0.5 && clearShallowBand > 0.004 && underDistFade > 0.004)
    {
        float habitatMask = SampleCoveAndPierFishHabitat(IN.positionWS.xz, isRes, shoalMask);
        float2 seabedXZ = IN.positionWS.xz - sunDir.xz * (effectiveDepthM * 0.34) + nWS.xz * (effectiveDepthM * 0.52);

        float causA = GhibliWaterVoronoi(seabedXZ * 0.36, 1.15);
        float causB = GhibliWaterVoronoi(seabedXZ * 0.52 + float2(9.4, -6.1), 0.92);
        float causticDapple = smoothstep(0.48, 0.82, (causA + causB) * 0.54);
        half3 causticPigment = lerp(colShallow, sunCol, 0.42h);
        float causticWeight = clearShallowBand * underDistFade * (0.52 + 0.48 * habitatMask)
            * (0.14 + 0.86 * dayF) * clearSunMask * (1.0 - rapidHotspot * 0.65);
        waterCol += causticPigment * (half)(causticDapple * 0.16 * causticWeight);

        // Soft organic dancing sunlit shimmer caustics (NO Voronoi polygon wireframe!)
        float orgCausticFade = (1.0 - smoothstep(42.0, 105.0, camDist)) * (1.0 - smoothstep(2.0, 3.3, effectiveDepthM));
        if (orgCausticFade > 0.01)
        {
            float softCaustic = SampleGhibliSoftOrganicCaustics(IN.positionWS.xz, nWS.xz, _FreeGuyTime);
            half3 causticTint = lerp(pearlescentAqua, half3(0.95h, 0.98h, 0.94h), 0.45h);
            waterCol += causticTint * (half)(softCaustic * orgCausticFade * clearShallowBand * dayF * clearSunMask * 0.18);
        }

        float fishDepthGate = smoothstep(0.40, 0.72, effectiveDepthM);
        float fishEnv = fishDepthGate * clearShallowBand * underDistFade * habitatMask * (1.0 - rapidHotspot * 0.85);
        if (fishEnv > 0.01 && (quality >= 1.5 || camDist < 42.0))
        {
            float2 rotFishXZ = float2(
                seabedXZ.x * 0.891 - seabedXZ.y * 0.454,
                seabedXZ.x * 0.454 + seabedXZ.y * 0.891);
            float fishLayerA = SampleShallowFishSchoolLayer(seabedXZ, 3.15, 1.0);
            float fishLayerB = SampleShallowFishSchoolLayer(rotFishXZ, 3.85, 2.7) * 0.85;
            float fishMask = saturate(max(fishLayerA, fishLayerB)) * fishEnv;

            half3 deepFishTeal = half3(0.0008h, 0.0277h, 0.0461h);
            half3 dorsalGlint  = half3(0.0060h, 0.0782h, 0.0844h);
            half3 fishCol = lerp(deepFishTeal, dorsalGlint, (half)(saturate(causticDapple) * 0.35 * dayF));
            float depthVeil = lerp(0.44, 0.24, saturate((effectiveDepthM - 0.5) / 3.8));
            waterCol = lerp(waterCol, fishCol, (half)(fishMask * depthVeil * lerp(0.55, 1.0, dayF)));
        }
    }
#endif

    // 3.8 Delicate Organically Rippled Vertical Amber Night Reflections (Marnie #22 — ZERO giant flat orange circles!)
    float lanternAlphaBoost = 0.0;
    float noctExtra = _FreeGuyAtmosphereExtra.x;
    float3 viewDir = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
    if (noctExtra > 0.42)
    {
        float lanternGate = smoothstep(0.42, 0.72, noctExtra);
        // Project water ripples perpendicular to horizontal view direction to create fine horizontal reflection dashes
        float2 viewHoriz = normalize(float2(viewDir.x, viewDir.z) + float2(0.0001, 0.0001));
        float2 viewRight = float2(-viewHoriz.y, viewHoriz.x);
        float alongView  = dot(IN.positionWS.xz, viewHoriz);
        float acrossView = dot(IN.positionWS.xz, viewRight);

        // Tight vertical column shimmer broken into delicate horizontal wavy dashes (like Marnie #22 window reflections!)
        float colNoise   = GhibliFbm2D(float2(acrossView * 0.42 + nWS.x * 2.2, alongView * 0.045));
        float horizDash  = 0.5 + 0.5 * sin(alongView * 3.8 + nWS.x * 16.0 - _FreeGuyTime * 2.1 + colNoise * 5.0);
        float fineDash   = GhibliNoise2D(float2(acrossView * 1.45 + nWS.z * 3.5, alongView * 0.95 - _FreeGuyTime * 0.55));
        float rippleRibbon = smoothstep(0.54, 0.86, colNoise)
            * smoothstep(0.42, 0.82, horizDash * 0.58 + fineDash * 0.42);

        // Strictly confine warm rippled amber reflections to real pier/cafe/sampan lantern zones (ZERO stray dots on dark empty banks!)
        float lanternColumn = saturate(lanternPoolBaked * lanternPoolBaked * 0.95) * rippleRibbon * lanternGate;
        if (lanternColumn > 0.005)
        {
            half3 marnieAmberRefl = half3(0.3100h, 0.2200h, 0.0400h); // #978039 Marnie #22 night window reflect
            half3 warmGoldGlint   = half3(0.9900h, 0.7600h, 0.1800h); // #FEEE6A lantern reflection glint
            half3 reflCol = lerp(marnieAmberRefl, warmGoldGlint, (half)smoothstep(0.35, 0.85, lanternColumn));
            // Pure additive rippled reflection shimmer on velvety #13222A indigo water (never opaque beige sticker!)
            waterCol += reflCol * (half)(lanternColumn * 0.62);
            lanternAlphaBoost = lanternColumn * 0.06;
        }
    }

    // 4. Mirror Sky, Cumulonimbus Clouds & Lush Canopy Fresnel Reflections (calibrated to #A6C0C5 Reservoir Sky Reflect!)
    float ndv = saturate(dot(nWS, viewDir));
    float fresnelBase = lerp(0.036, 0.095, mirrorCalm01);
    float fresnel = fresnelBase + (1.0 - fresnelBase) * pow(max(1.0 - ndv, 0.0001), lerp(4.2, 3.1, mirrorCalm01));
    float3 reflDir = reflect(-viewDir, nWS);

    float canopyReflMask = 0.0;
    half3 mirrorRefl = SampleGhibliMirrorSkyCloudCanopy(
        IN.positionWS,
        nWS,
        reflDir,
        windDir,
        depthM,
        dayF,
        overcast,
        mirrorCalm01,
        canopyReflMask);
    // Blend softly toward #A6C0C5 Marnie reservoir sky reflection harmony in daylight
    mirrorRefl = lerp(mirrorRefl, half3(0.381h, 0.527h, 0.558h), (half)(0.18 * dayF * (1.0 - canopyReflMask)));

    float reflStrength = clamp(
        (fresnel * lerp(0.46, 0.74, mirrorCalm01) + canopyReflMask * lerp(0.10, 0.26, mirrorCalm01))
        * (1.0 - 0.36 * nightGlow),
        0.04,
        0.68);
    waterCol = lerp(waterCol, mirrorRefl, (half)reflStrength);

    // 5. Crisp Dancing #FFFDF2 Sunlit Water Sparkles (1.30-1.55 HDR for dreamy URP Bloom!) — ZERO toothpaste blobs!
    float3 halfVec = normalize(sunDir + viewDir);
    float ndh = saturate(dot(nWS, halfVec));

    float tightSolarPinpoint = pow(max(ndh, 0.0001), 220.0) * 1.15 * clearSunMask;
    waterCol += half3(1.0000h, 0.9850h, 0.9050h) * (half)(tightSolarPinpoint * (0.14 + 0.95 * dayF));

    float moonShimmer = pow(max(ndh, 0.0001), 95.0) * 0.58 * nightGlow * clearSunMask;
    waterCol += half3(0.2800h, 0.6200h, 0.7800h) * (half)moonShimmer;

    float sparkleRangeFade = (quality < 0.5)
        ? (1.0 - smoothstep(95.0, 220.0, camDist))
        : (1.0 - smoothstep(380.0, 1150.0, camDist));
    float sparkleDistFade = sparkleRangeFade * smoothstep(0.14, 0.75, depthM);
    if (quality >= 0.5 && sparkleDistFade > 0.005)
    {
        float2 rippleCrestAxis = normalize(float2(-windDir.y, windDir.x) + perpDir * 0.35);
        float sunCorridor = pow(max(ndh, 0.0001), 22.0) * 1.35
            + (0.24 + 0.24 * mirrorCalm01) * smoothstep(0.16, 0.62, sunDir.y) * (1.0 - canopyReflMask * 0.65);

        float sparkles = GhibliOgaDancingSparkle(IN.positionWS.xz + nWS.xz * 1.7, rippleCrestAxis, 3.65, _FreeGuyTime, 1.0)
            + GhibliOgaDancingSparkle(IN.positionWS.xz - nWS.xz * 1.3, rippleCrestAxis, 6.20, _FreeGuyTime * 0.88, 2.7) * 0.85;

        half3 warmIvoryGlint = half3(1.0000h, 0.9880h, 0.9100h); // #FFFDF2 sunlit water sparkle
        half3 sparkleTint = lerp(half3(0.3500h, 0.7400h, 0.8800h), lerp(warmIvoryGlint, sunCol, 0.20h), (half)dayF);
        // Lift genuine sun-sparkle peaks into 1.30-1.55 HDR for soft dreamy bloom!
        waterCol += sparkleTint * (half)(sparkles * sunCorridor * sparkleDistFade * clearSunMask * (0.42 + 1.05 * dayF));
    }

    // 5.5 Subtle Organic Horizontal Wavelet Shimmer (softly FBM-broken, zero regular stripes or white blobs!)
    float celRimMask = 0.0;
    float celCoreMask = 0.0;
    float waveletFade = (1.0 - smoothstep(50.0, 150.0, camDist)) * smoothstep(0.10, 0.42, depthM);
    if (quality >= 0.5 && waveletFade > 0.004)
    {
        float2 wAxis = normalize(float2(-windDir.y, windDir.x) + perpDir * 0.20);
        float2 wPerp = float2(-wAxis.y, wAxis.x);
        float2 wCoord = float2(dot(IN.positionWS.xz, wPerp) * 0.18, dot(IN.positionWS.xz, wAxis) * 1.45);
        float wBreak  = GhibliFbm2D(IN.positionWS.xz * 0.12 - windDir * (_FreeGuyTime * 0.08));
        float wRipple = GhibliNoise2D(wCoord * 1.25 + float2(wBreak * 2.2 + nWS.x * 3.5, -_FreeGuyTime * 0.40));
        float wCrest = smoothstep(0.72, 0.94, wRipple) * smoothstep(0.42, 0.76, wBreak) * pow(max(1.0 - ndv, 0.0001), 1.8) * waveletFade * clearSunMask;
        half3 softWaveTint = lerp(half3(0.08h, 0.18h, 0.28h), pearlescentAqua * 1.08h, (half)smoothstep(0.08, 0.65, dayF));
        waterCol += softWaveTint * (half)(wCrest * (0.06 + 0.09 * dayF));
    }

    // 6. Pearlescent #B6E7EC Depth-Buffer Soft Contact Foam (Shorelines, Piers, Boats, Boulders) + Rapids
    float rapidWhitewater = smoothstep(0.34, 0.76, currentRibbon) * (0.14 + 0.68 * rapidHotspot);
    float stormWhitecaps = smoothstep(0.74, 0.91, (rA + rB) * 0.5) * smoothstep(0.55, 0.95, windStr) * 0.26;
    float nightFoamDamp = lerp(0.20, 1.0, smoothstep(0.08, 0.55, dayF));

#ifdef GHIBLI_WATER_DEEP_OPAQUE
    float foamFactor = clamp((rapidWhitewater + stormWhitecaps) * lerp(0.45, 1.0, nightFoamDamp), 0.0, 0.92);
    float turqUnderlay = clamp(currentRibbon * 0.32, 0.0, 0.80);
    waterCol = lerp(waterCol, pearlescentAqua * (half)dayRadiance, (half)(turqUnderlay * (0.20 + 0.52 * dayF)));
#else
    float brushGrain = GhibliBrushGrain(IN.positionWS.xz * 0.36 + flowDir * (_FreeGuyTime * 0.18));
    float beadScallop = GhibliNoise2D(IN.positionWS.xz * 1.15 + flowDir * (_FreeGuyTime * 0.32));

    // URP _CameraDepthTexture (SampleSceneDepth) soft organic contact foam around piers, boats, pilings & boulders!
    // Uses seamGuard (smoothstep 0.018..0.068m) to 100% eliminate any 1px coplanar seam against WaterDeepOpaque!
    float depthContactFoam = 0.0;
    float depthContactHalo = 0.0;
    {
        float2 screenUV = GetNormalizedScreenSpaceUV(IN.positionCS.xy);
        float rawSceneDepth = SampleSceneDepth(screenUV);
        float sceneEyeDepth = LinearEyeDepth(rawSceneDepth, _ZBufferParams);
        float waterEyeDepth = LinearEyeDepth(IN.positionCS.z, _ZBufferParams);
        if (sceneEyeDepth > waterEyeDepth + 0.018 && sceneEyeDepth < _ProjectionParams.z * 0.96)
        {
            float contactDiffM = sceneEyeDepth - waterEyeDepth;
            float seamGuard = smoothstep(0.018, 0.068, contactDiffM);
            float breathM = sin(_FreeGuyTime * 2.1 - contactDiffM * 10.5 + beadScallop * 4.2) * 0.055;
            float effContact = max(0.0, contactDiffM + breathM);
            float foamTex = smoothstep(0.24, 0.72, beadScallop * 0.62 + brushGrain * 0.38);
            depthContactFoam = seamGuard * (1.0 - smoothstep(0.06, 0.42, effContact)) * (0.45 + 0.55 * foamTex) * nightFoamDamp;
            depthContactHalo = seamGuard * (1.0 - smoothstep(0.20, 0.82, effContact)) * (0.35 + 0.65 * foamTex) * nightFoamDamp;
        }
    }

    // Soft bathymetric shoreline foam & gentle breathing lap rings (damped cleanly at night -> zero bright cyan rings!)
    float collarBreath = sin(_FreeGuyTime * 1.95 - depthM * 11.0 + beadScallop * 3.8) * 0.032;
    float collarDepth = max(0.0, depthM + collarBreath);
    float celCollarOuter = saturate(
        (1.0 - smoothstep(0.18, 0.44, collarDepth)) * smoothstep(0.24, 0.56, beadScallop * 0.55 + brushGrain * 0.45) * nightFoamDamp
        + depthContactHalo * 0.78);
    float immediateLip = saturate(
        (1.0 - smoothstep(0.02, 0.20, collarDepth)) * smoothstep(0.28, 0.62, beadScallop * 0.65 + brushGrain * 0.35) * nightFoamDamp
        + depthContactFoam * 0.88);
    float shoreZone = (1.0 - smoothstep(0.05, 1.05, depthM)) * smoothstep(0.02, 0.06, depthM);
    float ringWave = sin(depthM * 14.5 - _FreeGuyTime * 2.05 + (rA - 0.5) * 1.65 + (brushGrain - 0.5) * 1.0);
    float lapRings = smoothstep(0.62, 0.93, ringWave) * shoreZone * smoothstep(0.36, 0.78, brushGrain) * nightFoamDamp;

    float streamWakeBand = isTail * (1.0 - smoothstep(0.85, 1.68, depthM)) * smoothstep(0.06, 0.22, depthM)
        * (1.0 - smoothstep(65.0, 140.0, camDist));
    float2 boulderWake = float2(0.0, 0.0);
    if (quality >= 0.5 && streamWakeBand > 0.01)
    {
        boulderWake = SampleStreamBoulderVWakes(IN.positionWS.xz, flowDir, perpDir, _FreeGuyTime) * streamWakeBand;
    }

    float turqUnderlay = clamp(boulderWake.x * 0.64 + currentRibbon * 0.32 + celCollarOuter * 0.76, 0.0, 0.82);
    waterCol = lerp(waterCol, pearlescentAqua * (half)dayRadiance, (half)(turqUnderlay * (0.20 + 0.52 * dayF)));

    float foamFactor = clamp(
        immediateLip * 0.88 + lapRings * 0.42 + boulderWake.y * 0.82 * nightFoamDamp + (rapidWhitewater + stormWhitecaps) * lerp(0.45, 1.0, nightFoamDamp),
        0.0,
        0.92);
#endif

    // Pearlescent #B6E7EC Ponyo foam in day; subtle velvety moonlit slate-indigo foam at night (never bright cyan outlines!)
    half3 pearlFoamBase = lerp(pearlescentAqua, half3(0.860h, 0.960h, 0.965h), 0.52h);
    half3 dayFoam = pearlFoamBase * (half)lerp(0.82, 1.04, 1.0 - overcast * 0.35);
    half3 nightFoam = half3(0.018h, 0.042h, 0.064h);
    half3 foamRadiance = lerp(nightFoam, dayFoam, (half)smoothstep(0.06, 0.68, dayF));
    waterCol = lerp(waterCol, foamRadiance, (half)foamFactor);

    // 7. Aerial perspective + outer reservoir horizon melt
    waterCol = ApplyGhibliAerialPerspective(waterCol, IN.positionWS);
    if (outBlend > 0.01)
    {
        half3 skyHor = GhibliResolveSkyHorizon();
        float farWaterFade = smoothstep(680.0, 1480.0, max(abs(IN.positionWS.x), abs(IN.positionWS.z)));
        waterCol = lerp(waterCol, skyHor, (half)(farWaterFade * 0.88));
    }

#ifdef GHIBLI_WATER_DEEP_OPAQUE
    return half4(waterCol, 1.0h);
#else
    float edgeFeather = smoothstep(-0.04, 0.22, signedDepthM);
    float tCrystal = smoothstep(1.95, 2.85, effectiveDepthM);
    float shallowBeerAlpha = lerp(0.30, 0.50, saturate(effectiveDepthM / 2.6));
    float deepBeerAlpha = lerp(0.50, 0.95, saturate(1.0 - exp(-max(0.0, effectiveDepthM - 1.80) * 0.42)));
    // Smoothly converge to 1.0 by depth = 4.45m so the Geometry+10 Deep Opaque mesh boundary is 100% seamless!
    float deepOpaqueConverge = smoothstep(3.15, 4.45, effectiveDepthM) * (1.0 - shoalMask);
    deepBeerAlpha = lerp(deepBeerAlpha, 1.0, deepOpaqueConverge);
    float distAlphaBoost = smoothstep(150.0, 420.0, camDist) * 0.32 * (1.0 - shoalMask * 0.65);
    float beerOpacity = saturate(lerp(shallowBeerAlpha, deepBeerAlpha, tCrystal) + distAlphaBoost);
    float surfaceOpaqueBoost = saturate(foamFactor * 0.76 + celRimMask * 0.62 + celCoreMask * 0.82 + celCollarOuter * 0.45 + lanternAlphaBoost);
    half alpha = (half)clamp(edgeFeather * lerp(beerOpacity, 1.0, surfaceOpaqueBoost), 0.0, 1.0);
    return half4(waterCol, alpha);
#endif
}

#endif
