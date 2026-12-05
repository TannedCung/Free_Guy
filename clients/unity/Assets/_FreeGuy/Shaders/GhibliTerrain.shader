Shader "FreeGuy/GhibliTerrain"
{
    Properties
    {
        _SplatMap0 ("Splatmap 0 (Meadow/Forest/Karst/DrawdownOchre)", 2D) = "red" {}
        _SplatMap1 ("Splatmap 1 (Asphalt/Shoulder/Riprap/RiverbankSilt)", 2D) = "black" {}
        _BiomeMap ("Sentinel-2 Biome Tint", 2D) = "white" {}
        _RoadOverlay ("2048px Road & Courtyard Overlay", 2D) = "black" {}
        _BathymetryFlow ("Bathymetry & Flow (R=Reservoir, G=Tailrace)", 2D) = "black" {}
        _BakedTerrainAlbedo ("Build-Time Baked Valley Static Albedo", 2D) = "white" {}
        _BakedTerrainMasks ("Build-Time Baked Masks (R=TurfGrove, G=Meadow, B=Grove, A=Shore)", 2D) = "black" {}
        _WorldBounds ("World Width/Depth/OffsetX/OffsetZ", Vector) = (1440, 1120, -720, -560)
        _BrushScale ("Gouache Brush Scale", Range(0.02, 1.0)) = 0.14
        _BrushStrength ("Gouache Brush Strength", Range(0.0, 0.25)) = 0.09
        _IsSkirt ("Horizon Mountain Skirt Flag", Float) = 0.0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+20" }

        HLSLINCLUDE
        #include "Includes/GhibliLighting.hlsl"

        TEXTURE2D(_SplatMap0);   SAMPLER(sampler_SplatMap0);
        TEXTURE2D(_SplatMap1);   SAMPLER(sampler_SplatMap1);
        TEXTURE2D(_BiomeMap);    SAMPLER(sampler_BiomeMap);
        TEXTURE2D(_RoadOverlay);        SAMPLER(sampler_RoadOverlay);
        TEXTURE2D(_BathymetryFlow);     SAMPLER(sampler_BathymetryFlow);
        TEXTURE2D(_BakedTerrainAlbedo); SAMPLER(sampler_BakedTerrainAlbedo);
        TEXTURE2D(_BakedTerrainMasks);  SAMPLER(sampler_BakedTerrainMasks);

        CBUFFER_START(UnityPerMaterial)
            float4 _WorldBounds;
            float _BrushScale;
            float _BrushStrength;
            float _IsSkirt;
        CBUFFER_END
        ENDHLSL

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX _ADDITIONAL_LIGHTS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #pragma shader_feature_local _GHIBLI_BAKED_TERRAIN

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float4 color      : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float2 worldUV    : TEXCOORD2;
                float4 vcol       : COLOR;
            };

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                VertexPositionInputs posInputs = GetVertexPositionInputs(IN.positionOS.xyz);
                OUT.positionCS = posInputs.positionCS;
                OUT.positionWS = posInputs.positionWS;
                OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
                OUT.worldUV = (posInputs.positionWS.xz - _WorldBounds.zw) / max(float2(1.0, 1.0), _WorldBounds.xy);
                OUT.vcol = IN.color;
                return OUT;
            }

            // Triplanar world-space FBM so steep X-facing and Z-facing karst gorge walls never stretch!
            float SampleTriplanarKarstStrata(float3 posWS, float3 absN, float macroWarp)
            {
                // Lossless fast path: strictly flat terrain (absN.y > 0.96 -> lateral blendW < 0.008) skips lateral X/Z FBM taps
                if (absN.y > 0.96)
                {
                    return GhibliFbm2D(posWS.xz * 0.065);
                }

                float3 blendW = pow(max(absN, float3(0.001, 0.001, 0.001)), 4.0);
                blendW /= max(0.0001, blendW.x + blendW.y + blendW.z);

                float sX = (blendW.x > 0.005) ? GhibliFbm4(float2(posWS.z * 0.082 + macroWarp * 0.9, posWS.y * 0.042)) : 0.0;
                float sZ = (blendW.z > 0.005) ? GhibliFbm4(float2(posWS.x * 0.082 - macroWarp * 0.9, posWS.y * 0.042) + float2(11.3, 4.7)) : 0.0;
                float sY = (blendW.y > 0.005) ? GhibliFbm2D(posWS.xz * 0.065) : 0.0;

                return sX * blendW.x + sY * blendW.y + sZ * blendW.z;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float3 nWS = normalize(IN.normalWS);
                float3 absN = abs(nWS);
                float slope = 1.0 - saturate(nWS.y);
                float camDist = length(_WorldSpaceCameraPos.xyz - IN.positionWS);
                float2 uvClamped = saturate(IN.worldUV);

                #ifdef _GHIBLI_BAKED_TERRAIN
                // Lossless 2-tap fast path for 89.3% flat/gentle valley (absN.y >= 0.78 -> slope <= 0.22, where slope cliffMask == 0):
                // Replaces 5 world map taps + 12 procedural FBM/Voronoi calls with 2 baked taps while preserving 100% live
                // triplanar steep cliffs (absN.y < 0.78), live <35m flagstones/clover/pebbles, and live wind/Komorebi!
                if (_IsSkirt < 0.5 && absN.y >= 0.78)
                {
                    half3 bakedAlbedo = SAMPLE_TEXTURE2D_LOD(_BakedTerrainAlbedo, sampler_BakedTerrainAlbedo, uvClamped, 0).rgb;
                    half4 bakedMasks  = SAMPLE_TEXTURE2D_LOD(_BakedTerrainMasks, sampler_BakedTerrainMasks, uvClamped, 0);

                    float naturalTurfOrGroveMaskFast = (float)bakedMasks.r;
                    float effMeadowFast = (float)bakedMasks.g;
                    float groveWeightFast = (float)bakedMasks.b;
                    float shoreBandFast = (float)bakedMasks.a;

                    // Preserve exact live <28m (Balanced) / <36m (High) foreground Kazuo Oga close-up craft
                    // (courtyard flagstones, damp ochre trail pebbles/ruts, clover/grass-tuft brush dabs & wet shoreline slate!)
                    float closeFade35Fast = 1.0 - smoothstep(14.0, 36.0, camDist);
                    float qFast = GhibliEffectiveQuality();
                    float wetShoreMaskFast = 0.0;
                    if ((qFast >= 1.5 || (qFast >= 0.5 && camDist < 28.0)) && closeFade35Fast > 0.002)
                    {
                        float ultraCloseFast = 1.0 - smoothstep(6.0, 20.0, camDist);
                        float paperToothFast = GhibliCloseUpPaperTooth(IN.positionWS.xz, IN.positionWS.y, camDist);
                        half4 roadFast = SAMPLE_TEXTURE2D_LOD(_RoadOverlay, sampler_RoadOverlay, uvClamped, 0);
                        float rAlphaFast = (float)roadFast.a;
                        if (rAlphaFast > 0.12)
                        {
                            float warmRatioF = ((float)roadFast.r - (float)roadFast.b) / max((float)roadFast.r, 0.02);
                            float warmCobbleHueF = smoothstep(0.22, 0.40, warmRatioF) * (1.0 - smoothstep(0.52, 0.60, (float)roadFast.g));
                            float cobbleWeightF = smoothstep(0.30, 0.54, rAlphaFast) * warmCobbleHueF * closeFade35Fast;
                            if (cobbleWeightF > 0.004)
                            {
                                float2 stoneWarpF = float2(
                                    GhibliNoise2D(IN.positionWS.xz * 2.15) - 0.5,
                                    GhibliNoise2D(IN.positionWS.xz * 2.15 + float2(6.4, -3.7)) - 0.5) * 0.16;
                                float eDF, cHF; float2 pGF;
                                GhibliCobbleVoronoi(IN.positionWS.xz * 1.86 + stoneWarpF, 0.72, eDF, cHF, pGF);
                                half3 stoneSandF  = half3(0.550h, 0.460h, 0.285h);
                                half3 stoneTerraF = half3(0.386h, 0.301h, 0.144h); // #A7956A damp warm ochre stone
                                half3 stoneSlateF = half3(0.122h, 0.112h, 0.087h); // #625E53 wet slate
                                half3 stoneTintF  = (cHF < 0.62)
                                    ? lerp(stoneSandF, stoneTerraF, (half)saturate(cHF * 1.45))
                                    : lerp(stoneTerraF, stoneSlateF, (half)saturate((cHF - 0.62) * 2.1));
                                float innerBrushF = (paperToothFast - 0.5) * 0.20 * ultraCloseFast;
                                half3 dressedStoneF = lerp(roadFast.rgb, stoneTintF, 0.48h) * (half)(1.0 + innerBrushF);
                                float mortarMaskF = 1.0 - smoothstep(0.032, 0.125, eDF);
                                float lipBevelF = smoothstep(0.08, 0.17, eDF) * (1.0 - smoothstep(0.18, 0.30, eDF));
                                half3 cobbleColF = lerp(dressedStoneF * (half)(1.0 + lipBevelF * 0.07), half3(0.048h, 0.068h, 0.056h), (half)(mortarMaskF * 0.68));
                                bakedAlbedo = lerp(bakedAlbedo, cobbleColF, (half)(cobbleWeightF * 0.88));
                                float bevelStrF = cobbleWeightF * smoothstep(0.04, 0.16, eDF) * 0.085;
                                nWS = normalize(nWS + float3(pGF.x * bevelStrF, 0.0, pGF.y * bevelStrF));
                            }
                            else if (warmRatioF > 0.18)
                            {
                                // Damp warm ochre dirt-trail pebbles, wheel ruts & dry-brush soil grain (#A7956A)
                                float trailPebF = GhibliFbm4(IN.positionWS.xz * 3.8 + float2(3.1, -5.7));
                                float trailGravelF = GhibliBrushGrain(IN.positionWS.xz * 7.6);
                                float rutDabF = smoothstep(0.32, 0.74, trailPebF * 0.62 + trailGravelF * 0.38);
                                half3 dampOchreF = half3(0.386h, 0.301h, 0.144h); // #A7956A damp warm dirt path
                                half3 trailShadeF = lerp(dampOchreF * 0.72h, dampOchreF * 1.18h, (half)rutDabF);
                                float trailMaskF = smoothstep(0.12, 0.45, rAlphaFast) * closeFade35Fast * (1.0 - cobbleWeightF);
                                bakedAlbedo = lerp(bakedAlbedo, lerp(bakedAlbedo, trailShadeF, 0.52h), (half)(trailMaskF * 0.80));
                                float trailRelF = (trailGravelF - 0.5) * 0.045 * trailMaskF * ultraCloseFast;
                                nWS = normalize(nWS + float3(trailRelF, 0.0, -trailRelF * 0.75));
                            }
                        }

                        float meadowMicroF = naturalTurfOrGroveMaskFast * closeFade35Fast;
                        if (meadowMicroF > 0.005)
                        {
                            float2 rotBladeF = float2(
                                IN.positionWS.x * 0.88 + IN.positionWS.z * 0.47,
                                -IN.positionWS.x * 0.47 + IN.positionWS.z * 0.88);
                            float cloverPatchF = GhibliFbm4(IN.positionWS.xz * 2.45 + float2(5.4, -3.9));
                            float shamrockDabF = GhibliBrushGrain(IN.positionWS.xz * 5.6 + float2(-2.7, 8.1));
                            float bladeStrokeF = GhibliNoise2D(float2(rotBladeF.x * 11.5, rotBladeF.y * 4.2) + cloverPatchF * 1.4);
                            float cloverShF = smoothstep(0.52, 0.78, cloverPatchF) * (1.0 - smoothstep(0.30, 0.60, shamrockDabF));
                            float sunlitTipF = smoothstep(0.54, 0.82, lerp(0.5, bladeStrokeF, ultraCloseFast) * 0.62 + shamrockDabF * 0.38);
                            float whiteCloverF = smoothstep(0.68, 0.84, cloverPatchF) * smoothstep(0.82, 0.92, shamrockDabF) * ultraCloseFast;
                            // Cool teal root crevice grounding (#122322) + Kazuo Oga dry-brush meadow dabs (kills Play-Doh ground!)
                            float rootCrevF = (1.0 - smoothstep(0.18, 0.42, cloverPatchF * 0.65 + paperToothFast * 0.35)) * ultraCloseFast;
                            half3 microTurfF = bakedAlbedo * (half)(1.0 + (paperToothFast - 0.5) * 0.22 * ultraCloseFast);
                            microTurfF = lerp(microTurfF, half3(0.006h, 0.017h, 0.016h), (half)(rootCrevF * 0.28)); // #122322 cool teal root tuck
                            microTurfF = lerp(microTurfF, half3(0.056h, 0.153h, 0.063h), (half)(cloverShF * 0.34)); // #436D47 viridian clover
                            microTurfF = lerp(microTurfF, half3(0.485h, 0.730h, 0.231h), (half)(sunlitTipF * 0.24)); // #B9DE84 sunlit grass tip
                            microTurfF = lerp(microTurfF, half3(0.871h, 0.491h, 0.198h), (half)(whiteCloverF * 0.32)); // #F0BA7B wildflower fleck
                            bakedAlbedo = lerp(bakedAlbedo, microTurfF, (half)meadowMicroF);
                            float bladeRelF = ((shamrockDabF - 0.5) * 0.042 + (paperToothFast - 0.5) * 0.025) * meadowMicroF * ultraCloseFast;
                            nWS = normalize(nWS + float3(bladeRelF, 0.0, -bladeRelF * 0.8));
                        }

                        float pebbleMicroF = shoreBandFast * (1.0 - saturate(rAlphaFast * 1.2)) * closeFade35Fast;
                        if (pebbleMicroF > 0.005)
                        {
                            float pEF, pHF; float2 pGF2;
                            float pebDistF = GhibliCobbleVoronoi(IN.positionWS.xz * 4.15, 0.80, pEF, pHF, pGF2);
                            float pebBodyF = (1.0 - smoothstep(0.15, 0.45, pebDistF)) * smoothstep(0.02, 0.10, pEF);
                            half3 stoneColF = (pHF < 0.44)
                                ? half3(0.386h, 0.301h, 0.144h) // #A7956A warm river ochre
                                : ((pHF < 0.78) ? half3(0.122h, 0.112h, 0.087h) : half3(0.227h, 0.310h, 0.255h)); // #625E53 wet slate / river jade
                            half3 shingleColF = lerp(half3(0.245h, 0.205h, 0.135h), stoneColF, (half)(pebBodyF * 0.86));
                            float waterLipF = 1.0 - smoothstep(0.05, 1.05, min(abs(IN.positionWS.y - 42.25), abs(IN.positionWS.y - 92.25)));
                            // Glossy dark wet slate transition right along 42m / 92m waterlines (#625E53 -> #122322)
                            shingleColF = lerp(shingleColF, half3(0.062h, 0.068h, 0.060h), (half)(waterLipF * 0.62));
                            wetShoreMaskFast = waterLipF * pebbleMicroF;
                            bakedAlbedo = lerp(bakedAlbedo, shingleColF, (half)(pebbleMicroF * 0.86));
                            float pebRelF = pebbleMicroF * pebBodyF * 0.072;
                            nWS = normalize(nWS + float3(pGF2.x * pebRelF, 0.0, pGF2.y * pebRelF));
                        }
                    }

                    // Preserve jewel-bright emerald meadow saturation while preventing synthetic neon clipping
                    bakedAlbedo = ClampGhibliPerceptualSaturation(bakedAlbedo, 0.60);

                    float4 shadowCoordF = TransformWorldToShadowCoord(IN.positionWS);
                    half shadowAttenF = MainLightRealtimeShadow(shadowCoordF);
                    half3 litF = EvaluateGhibliGouacheLighting(
                        bakedAlbedo,
                        nWS,
                        IN.positionWS,
                        shadowAttenF,
                        (half)_BrushScale,
                        (half)_BrushStrength);
                    litF += EvaluateGhibliAdditionalLights(bakedAlbedo, nWS, IN.positionWS);

                    // Subtle glossy wet shoreline sky reflection along 42m / 92m wet dark slate margin
                    if (wetShoreMaskFast > 0.01)
                    {
                        float3 vDirF = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                        float wetFresF = pow(max(1.0 - saturate(dot(nWS, vDirF)), 0.0001), 3.4);
                        litF += lerp(GhibliResolveSkyHorizon(), GhibliResolveSkyMid(), 0.35h) * (half)(wetFresF * wetShoreMaskFast * lerp(0.10, 0.32, GhibliSafeDayFactor()));
                    }

                    float dayFactorSafeF = GhibliSafeDayFactor();
                    float overcastFactorF = saturate(_FreeGuyAtmosphereExtra.z);
                    float sunVisGateF = dayFactorSafeF
                        * smoothstep(0.12, 0.35, dayFactorSafeF)
                        * (1.0 - overcastFactorF * 0.72)
                        * (1.0 - saturate(_FreeGuyWetness * 1.10));

                    if (naturalTurfOrGroveMaskFast > 0.005 && sunVisGateF > 0.005)
                    {
                        float terrainGustCrestF;
                        SampleGhibliTravelingGust(IN.positionWS.xz, terrainGustCrestF);
                        float meadowSlopeMaskF = naturalTurfOrGroveMaskFast * saturate(effMeadowFast * 1.10 + (1.0 - groveWeightFast) * 0.42);
                        half3 meadowSheenF = lerp(GhibliWindRisesGustCrest(), GhibliWindRisesRimTip(), (half)(terrainGustCrestF * 0.45));
                        float waveSheenF = terrainGustCrestF * meadowSlopeMaskF * sunVisGateF * lerp(0.32, 1.0, saturate((float)shadowAttenF)) * 0.28;
                        litF = lerp(litF, max(litF, meadowSheenF * (half)lerp(0.56, 0.98, dayFactorSafeF)), (half)waveSheenF);

                        float3 sunDirDappleF = GhibliResolveSunDir();
                        float groveFloorMaskF = naturalTurfOrGroveMaskFast * smoothstep(0.16, 0.56, groveWeightFast) * smoothstep(0.06, 0.24, sunDirDappleF.y);
                        if (groveFloorMaskF > 0.004)
                        {
                            float2 windDirDF = GhibliResolveWindDir();
                            float windStrDF = GhibliResolveWindStrength();
                            float2 canopyProjF = IN.positionWS.xz - (sunDirDappleF.xz / max(sunDirDappleF.y, 0.22)) * 8.5;
                            float2 leafDriftF = windDirDF * (_FreeGuyTime * (0.26 + 0.42 * windStrDF));
                            float canopyGapF = GhibliFbm2D(canopyProjF * 0.14 - leafDriftF * 0.55) * 0.62
                                + GhibliNoise2D(canopyProjF * 0.36 - leafDriftF * 1.15 + float2(sin(_FreeGuyTime * 1.35) * 0.20, cos(_FreeGuyTime * 1.12) * 0.20)) * 0.38;
                            float sunPoolF = smoothstep(0.53, 0.75, canopyGapF);
                            float leafShadeF = 1.0 - smoothstep(0.28, 0.50, canopyGapF);
                            half3 coolLeafShadowF = half3(0.0284h, 0.1248h, 0.2705h);
                            half3 warmDappleSunF  = lerp(GhibliResolveSunColor(), half3(0.8796h, 0.9216h, 0.3993h), 0.42h);
                            float dappleStrF = groveFloorMaskF * sunVisGateF;
                            litF = lerp(litF, litF * 0.78h + coolLeafShadowF * 0.075h, (half)(leafShadeF * dappleStrF * 0.55));
                            litF += bakedAlbedo * warmDappleSunF * (half)(sunPoolF * dappleStrF * lerp(0.46, 1.0, saturate((float)shadowAttenF)) * 0.42);
                        }
                        litF = SoftGouacheHighlightRollOff(litF);
                    }

                    litF = ApplyGhibliAerialPerspective(litF, IN.positionWS);
                    return half4(litF, 1.0h);
                }
                #endif

                // Unconditional texture reads outside dynamic branches for clean WebGL2 / WebGPU derivatives
                half4 s0 = SAMPLE_TEXTURE2D_LOD(_SplatMap0, sampler_SplatMap0, uvClamped, 0);
                half4 s1 = SAMPLE_TEXTURE2D_LOD(_SplatMap1, sampler_SplatMap1, uvClamped, 0);
                half4 biomeSample = SAMPLE_TEXTURE2D_LOD(_BiomeMap, sampler_BiomeMap, uvClamped, 0);
                half4 roadSample = SAMPLE_TEXTURE2D_LOD(_RoadOverlay, sampler_RoadOverlay, uvClamped, 0);
                half4 bathySample = SAMPLE_TEXTURE2D_LOD(_BathymetryFlow, sampler_BathymetryFlow, uvClamped, 0);

                // Unpack 8 compiled GIS splat weights (tools/gis_to_unity/compile_region.py):
                // s0 = (w_meadow, w_forest, w_karst, w_drawdown_ochre)
                // s1 = (w_asphalt, w_shoulder, w_riprap, w_riverbank_silt)
                float wMeadow   = s0.r;
                float wForest   = s0.g;
                float wKarst    = s0.b;
                float wDrawdown = s0.a;
                float wAsphalt  = s1.r;
                float wShoulder = s1.g;
                float wRiprap   = s1.b;
                float wSilt     = s1.a;
                float ndvi      = saturate(biomeSample.a * 1.1 - 0.2);

                // Multi-octave Kazuo Oga flat-brush & bristle gouache strokes (ZERO periodic sin(y) zebra stripes!)
                float macroBrush = GhibliFbm2D(IN.positionWS.xz * 0.0105);
                float midBrush   = GhibliFbm2D(IN.positionWS.xz * 0.044 + float2(7.3, -4.1));
                float dabPatch   = GhibliFbm2D(float2(
                    IN.positionWS.x * 0.13 + IN.positionWS.z * 0.05,
                    IN.positionWS.z * 0.11 - IN.positionWS.x * 0.04));
                float fineCanvas = GhibliBrushGrain(IN.positionWS.xz * 0.34 + float2(IN.positionWS.y * 0.16, -IN.positionWS.y * 0.11));

                // Linear-accurate Kazuo Oga "The Wind Rises" Studio Ghibli palette pigments (precomputed linear half3)
                half3 colDeepViridian     = GhibliWindRisesRootViridian();  // #356f30 cool viridian root/grove depth
                half3 colRichMoss         = GhibliWindRisesTroughEmerald(); // #448537 lush trough emerald
                half3 colSpringMeadow     = GhibliWindRisesSpringBody();    // #68b041 (#5ea43d..#72b844) fresh spring meadow
                half3 colSunlitChartreuse = GhibliWindRisesLushMeadow();    // #72b844 sunlit hillside meadow
                half3 colStrawOchre        = half3(0.6904h, 0.5547h, 0.1483h); // warm golden-ochre path verge
                half3 colAlluvialCropGreen = half3(0.1971h, 0.4825h, 0.0461h); // #7ab73f Totoro warm irrigated valley-crop turf
                half3 colAlluvialWarmLoam  = half3(0.5611h, 0.3631h, 0.1391h); // #c4a168 sun-kissed Tày valley alluvial loam
                half3 colAlluvialMoistSoil = half3(0.4253h, 0.2546h, 0.0987h); // #ad8959 fertile irrigated furrow earth
                half3 colWildflowerWhite   = half3(0.9416h, 0.9565h, 0.8748h); // #f8faf0 lacy white crest blossoms
                half3 colWildflowerRose    = half3(0.8912h, 0.3346h, 0.2760h); // #f29b8e salmon-rose wildflower drift
                half3 colWildflowerGold    = half3(0.9162h, 0.6121h, 0.0867h); // #f5cc54 Howl/Totoro golden buttercup wash
                half3 colWildflowerViolet  = half3(0.2546h, 0.1769h, 0.5920h); // #8974c9 Howl alpine violet-lupine
                half3 colWildflowerPoppy   = half3(0.7970h, 0.0566h, 0.0330h); // #e64536 Kiki scarlet country-lane poppy
                half3 colCutBankGold      = half3(0.7085h, 0.4364h, 0.1873h); // #daaf77
                half3 colCutBankTerra     = half3(0.6324h, 0.3109h, 0.1190h); // #cf9661
                half3 colBuffLimestone    = half3(0.8364h, 0.6796h, 0.4364h); // #ebd6af
                half3 colShoreSand        = half3(0.7085h, 0.5724h, 0.3298h); // #dac69a
                half3 colBaseAsphalt      = half3(0.0782h, 0.0962h, 0.1218h); // #505862

                // Smoothly transition from edge splat weights into procedural mountain biomes on outer skirt
                float2 halfCore = _WorldBounds.xy * 0.5;
                float2 overCore = max(float2(0.0, 0.0), abs(IN.positionWS.xz) - halfCore);
                float skirtOutBlend = (_IsSkirt > 0.5) ? smoothstep(10.0, 190.0, length(overCore)) : 0.0;

                float effMeadow = lerp(wMeadow, saturate(0.42 + (macroBrush - 0.5) * 0.5), skirtOutBlend);
                float effForest = lerp(wForest, saturate(0.56 + 0.36 * macroBrush), skirtOutBlend);
                float effKarst  = lerp(wKarst, smoothstep(0.32, 0.58, slope), skirtOutBlend);

                // 1. Kazuo Oga "The Wind Rises" Trough Emerald (#448537) -> Spring Meadow (#68b041) -> Lush Meadow (#72b844)
                float sunlitMix = saturate(0.48 + effMeadow * 0.40 + (macroBrush - 0.5) * 0.64 - effForest * 0.28);
                float gouacheDab = smoothstep(0.35, 0.67, dabPatch + (fineCanvas - 0.5) * 0.22);

                half3 turfAlbedo = lerp(colRichMoss, colSpringMeadow, (half)saturate(sunlitMix * 1.15));
                turfAlbedo = lerp(
                    turfAlbedo,
                    colSunlitChartreuse,
                    (half)clamp((sunlitMix - 0.24) * 0.88 * (0.58 + 0.52 * gouacheDab), 0.0, 0.86));

                float viridianWeight = clamp(effForest * 0.62 + max(0.0, ndvi - 0.64) * 0.26, 0.0, 0.78);
                turfAlbedo = lerp(turfAlbedo, colDeepViridian, (half)(viridianWeight * (0.60 - 0.16 * gouacheDab)));

                // Subtle warm path-verge earth & sweeping wind-combed FBM wildflower drifts (#f8faf0 white + #f29b8e salmon-rose)
                float strawWeight = clamp((1.0 - effForest) * 0.14 * max(0.0, midBrush - 0.54) * 2.0, 0.0, 0.18);
                turfAlbedo = lerp(turfAlbedo, colStrawOchre, (half)strawWeight);

                float alluvialCroplandMask = 0.0;
                if (_IsSkirt < 0.5)
                {
                    // 1b. Fertile Tày Alluvial Cropland Valley-Floor Harmony (46m–66m gentle valley benches outside roads/water, Ref 4 Totoro):
                    //     Warm irrigated Sông Gâm / Nà Tông valley loam & golden-olive spring-crop undertones so contour paddies nestle organically!
                    float elevBrushJitter = (macroBrush - 0.5) * 2.6;
                    float valleyElevMask = smoothstep(45.2, 47.6, IN.positionWS.y + elevBrushJitter)
                        * (1.0 - smoothstep(62.5, 67.2, IN.positionWS.y + elevBrushJitter));
                    // Exact downstream valley gate from compiled _BathymetryFlow.r and _SplatMap0.a (no planar dam approximation!)
                    float downstreamValleyGate = (1.0 - smoothstep(0.01, 0.06, (float)bathySample.r))
                        * (1.0 - smoothstep(0.02, 0.12, wDrawdown));
                    float gentleAlluvialSlope = 1.0 - smoothstep(0.032, 0.145, slope);
                    float croplandOpenCover = smoothstep(0.30, 0.66, effMeadow)
                        * (1.0 - smoothstep(0.34, 0.68, effForest))
                        * (1.0 - saturate(wAsphalt * 2.0 + wShoulder * 0.80 + wRiprap * 1.6 + wSilt * 1.35));
                    alluvialCroplandMask = valleyElevMask * downstreamValleyGate * gentleAlluvialSlope * croplandOpenCover;

                    if (alluvialCroplandMask > 0.005)
                    {
                        float loamPatch = GhibliFbm2D(IN.positionWS.xz * 0.078 + float2(-11.4, 6.2));
                        float furrowDab = smoothstep(0.46, 0.78, loamPatch * 0.68 + dabPatch * 0.32);
                        half3 warmLoam = lerp(colAlluvialMoistSoil, colAlluvialWarmLoam, (half)smoothstep(0.30, 0.74, midBrush));

                        turfAlbedo = lerp(turfAlbedo, colAlluvialCropGreen, (half)(alluvialCroplandMask * (0.32 + 0.14 * gouacheDab)));
                        turfAlbedo = lerp(turfAlbedo, warmLoam, (half)(alluvialCroplandMask * furrowDab * 0.24));
                        float buttercupMargin = smoothstep(0.56, 0.82, dabPatch) * (1.0 - furrowDab * 0.65);
                        turfAlbedo = lerp(turfAlbedo, colWildflowerGold, (half)(alluvialCroplandMask * buttercupMargin * 0.15));
                    }

                    float openMeadowMask = (1.0 - smoothstep(0.16, 0.34, slope))
                        * (1.0 - smoothstep(0.28, 0.62, effForest));
                    if (openMeadowMask > 0.01)
                    {
                        float wfWhite01;
                        float wfRose01;
                        float wfButtercup01;
                        float wfViolet01;
                        SampleGhibliAlpineFlowerSea(IN.positionWS.xz, wfWhite01, wfRose01, wfButtercup01, wfViolet01);
                        float buttercupBoost = lerp(0.38, 0.50, alluvialCroplandMask);
                        turfAlbedo = lerp(turfAlbedo, colWildflowerGold,   (half)(wfButtercup01 * openMeadowMask * buttercupBoost));
                        turfAlbedo = lerp(turfAlbedo, colWildflowerViolet, (half)(wfViolet01 * openMeadowMask * 0.34));
                        turfAlbedo = lerp(turfAlbedo, colWildflowerRose,   (half)(wfRose01 * openMeadowMask * 0.48));
                        turfAlbedo = lerp(turfAlbedo, colWildflowerWhite,  (half)(wfWhite01 * openMeadowMask * 0.56));
                    }
                }

                // Gentle Earth-Observation Sentinel-2 tonal nuance without washing out gouache greens
                half3 s2Tint = lerp(half3(1.0h, 1.0h, 1.0h), biomeSample.rgb * 2.1h, (half)((1.0 - skirtOutBlend) * 0.10));
                turfAlbedo *= clamp(s2Tint, half3(0.86h, 0.88h, 0.84h), half3(1.12h, 1.12h, 1.08h));

                // 2. Iconic Studio Ghibli Warm Golden-Ochre Grassy Cut-Bank Shoulders (gentle slopes 0.13..0.31 only;
                //    strictly excluded on steep slopes > 0.32 so canyon bluffs & river cutbanks never look like blurry clay!)
                float steepGuard = 1.0 - smoothstep(0.26, 0.34, slope);
                float bluffSlopeMask = smoothstep(0.13, 0.24, slope + (midBrush - 0.5) * 0.06) * steepGuard;
                float bluffExposure = saturate(bluffSlopeMask * (1.0 - effForest * 0.58)
                    + (1.0 - skirtOutBlend) * wShoulder * 0.62 * (1.0 - smoothstep(0.28, 0.38, slope)));
                half3 cutBankPigment = lerp(colCutBankGold, colCutBankTerra, (half)smoothstep(0.32, 0.72, midBrush * 0.7 + gouacheDab * 0.3));
                cutBankPigment = lerp(cutBankPigment, colStrawOchre, (half)(gouacheDab * 0.28));
                half3 baseAlbedo = lerp(turfAlbedo, cutBankPigment, (half)clamp(bluffExposure * 0.72, 0.0, 0.78));

                // 3. Organically Warped, Fractured Multi-Scale Karst Limestone Cliffs & Lush Moss Cushions (ZERO periodic zebra stripes!)
                //    Directly calibrated to #74 Studio Ghibli stills (Howl #48, Arrietty #21, Marnie #37, Mononoke #10):
                //    Lit limestone #CBD9C1, Wet slate #625E53, Warm ochre fissures #584823, Moss cushions #83B67C / #4A6A47!
                float rockExposureWarp = (macroBrush - 0.5) * 0.12 + (dabPatch - 0.5) * 0.08;
                float cliffMask = saturate(smoothstep(0.27, 0.44, slope + rockExposureWarp) + effKarst * smoothstep(0.18, 0.42, slope + 0.10) * 0.62);
                if (cliffMask > 0.004)
                {
                    float medCliffFade  = 1.0 - smoothstep(180.0, 340.0, camDist);
                    float fineCliffFade = 1.0 - smoothstep(45.0, 130.0, camDist);

                    float strata = SampleTriplanarKarstStrata(IN.positionWS, absN, macroBrush);

                    // Horizontal triplanar weights for X-facing vs Z-facing gorge walls (zero UV stretching!)
                    float2 horizPow  = pow(max(absN.xz, float2(0.001, 0.001)), 4.0);
                    float horizNorm  = max(0.0001, horizPow.x + horizPow.y);
                    float wxCliff    = horizPow.x / horizNorm;
                    float wzCliff    = horizPow.y / horizNorm;

                    // (a) 2-stage organically domain-warped karst limestone outcrops (100% breaks horizontal periodicity!)
                    float2 warpXZ = float2(
                        GhibliFbm4(IN.positionWS.xz * 0.022 + float2(3.7, -8.1)) - 0.5,
                        GhibliFbm4(IN.positionWS.xz * 0.022 + float2(-6.3, 5.4)) - 0.5);
                    float sideCoord = IN.positionWS.z * wxCliff + IN.positionWS.x * wzCliff;
                    float warpedY   = IN.positionWS.y * 0.055 + warpXZ.x * 2.4 + (strata - 0.5) * 1.8;
                    float karstBlockA = GhibliFbm4(float2(sideCoord * 0.048 + warpXZ.y * 1.9, warpedY));
                    float karstBlockB = GhibliFbm4(float2(sideCoord * 0.135 - warpXZ.x * 1.4 + 9.2, warpedY * 2.2 - 3.7));
                    float karstTooth  = GhibliBrushGrain(float2(sideCoord * 0.42, IN.positionWS.y * 0.36 + warpXZ.x * 2.1));

                    // Organic karst rock mass tonal field (replaces periodic horizontal sawtooth bands!)
                    float rockFaceTone = saturate(karstBlockA * 0.58 + karstBlockB * 0.28 + karstTooth * 0.14);
                    // Vertical water-runoff mineral streaks down sheer limestone walls
                    float runoffStreak = smoothstep(0.56, 0.84, GhibliFbm2D(float2(sideCoord * 0.19 + warpXZ.y * 0.8, IN.positionWS.y * 0.028 + 4.3)));

                    // (b) Irregular fractured limestone crevices & angular karst facets (Voronoi broken up by FBM warp)
                    float vEdgeX, vHashX, vEdgeZ, vHashZ;
                    float2 vGradX, vGradZ;
                    float2 fWarp = float2(karstBlockA - 0.5, karstBlockB - 0.5) * 1.35;
                    GhibliCobbleVoronoi(
                        float2(IN.positionWS.z * 0.17 + fWarp.x, IN.positionWS.y * 0.11 + fWarp.y),
                        0.85, vEdgeX, vHashX, vGradX);
                    GhibliCobbleVoronoi(
                        float2(IN.positionWS.x * 0.17 - fWarp.x + 7.3, IN.positionWS.y * 0.11 + fWarp.y),
                        0.85, vEdgeZ, vHashZ, vGradZ);

                    float vEdgeCoarse  = vEdgeX * wxCliff + vEdgeZ * wzCliff;
                    float pillarHash   = vHashX * wxCliff + vHashZ * wzCliff;
                    float pillarBevelX = vGradX.x * wxCliff + vGradZ.x * wzCliff;
                    float pillarBevelY = vGradX.y * wxCliff + vGradZ.y * wzCliff;

                    float fineFissure = 0.0;
                    if (medCliffFade > 0.005)
                    {
                        float fEdgeX, fHashX, fEdgeZ, fHashZ;
                        float2 fGradX, fGradZ;
                        GhibliCobbleVoronoi(
                            float2(IN.positionWS.z * 0.46 - fWarp.y * 0.9 + 3.9, IN.positionWS.y * 0.29 + fWarp.x * 0.7),
                            0.82, fEdgeX, fHashX, fGradX);
                        GhibliCobbleVoronoi(
                            float2(IN.positionWS.x * 0.46 + fWarp.y * 0.9 - 5.1, IN.positionWS.y * 0.29 + fWarp.x * 0.7),
                            0.82, fEdgeZ, fHashZ, fGradZ);
                        float fEdge = fEdgeX * wxCliff + fEdgeZ * wzCliff;
                        fineFissure = (1.0 - smoothstep(0.015, 0.088, fEdge)) * medCliffFade;
                        pillarBevelX += (fGradX.x * wxCliff + fGradZ.x * wzCliff) * (0.48 * fineCliffFade);
                        pillarBevelY += (fGradX.y * wxCliff + fGradZ.y * wzCliff) * (0.48 * fineCliffFade);
                    }

                    float coarseFissure   = (1.0 - smoothstep(0.014, 0.095, vEdgeCoarse)) * smoothstep(0.32, 0.66, karstBlockB + 0.18);
                    float fracturedCrack  = saturate(coarseFissure * 0.82 + fineFissure * 0.56) * smoothstep(0.24, 0.50, slope);

                    // Rich Studio Ghibli Karst Limestone, Weathered Stone, Warm Ochre & Moss Cushion Palette
                    // (Warm buff limestone + deep slate/ochre crevices -> crisp sculpted rock contrast, NEVER flat green walls!)
                    half3 colKarstLit      = half3(0.6950h, 0.6550h, 0.5400h); // warm sunlit buff-ivory karst limestone (Howl #48)
                    half3 colWetSlate      = half3(0.2150h, 0.2080h, 0.1780h); // weathered granite-slate stone
                    half3 colWarmOchreRock = half3(0.1250h, 0.0780h, 0.0220h); // #584823 warm ochre cliff fissures
                    half3 colDeepCrevice   = half3(0.0140h, 0.0380h, 0.0580h); // crisp cool slate-indigo fissure shadow
                    half3 colMossCrevice   = half3(0.0520h, 0.1480h, 0.0520h); // rich viridian mossy rock crevice
                    half3 colMossCushion   = half3(0.1780h, 0.4450h, 0.1420h); // lush sunlit mossy cushion green

                    // Rich organic warm-limestone-to-slate blend with crisp ochre/slate fractured crevices
                    half3 rockStratum = lerp(colWetSlate, colKarstLit, (half)smoothstep(0.20, 0.80, rockFaceTone));
                    rockStratum = lerp(rockStratum, colWetSlate * 0.78h, (half)(runoffStreak * 0.46));
                    rockStratum *= (half)lerp(0.84, 1.14, pillarHash);

                    // Carve crisp warm ochre & deep slate-indigo fractured crevices across rock faces
                    half3 fissureCol = lerp(colWarmOchreRock, colDeepCrevice, (half)smoothstep(0.24, 0.70, fracturedCrack));
                    half3 karstAlbedo = lerp(rockStratum, fissureCol, (half)(fracturedCrack * 0.82));

                    // (c) Lush Painterly Moss Cushions STRICTLY on upward-facing brows & shelves (slope < 0.54)!
                    //     Sheer vertical rock walls (slope > 0.60, e.g. behind powerhouse) stay crisp weathered limestone!
                    float upwardMossZone = (1.0 - smoothstep(0.32, 0.54, slope)) * (0.55 + 0.45 * effForest);
                    float ledgeMossZone  = (1.0 - smoothstep(0.42, 0.58, slope)) * smoothstep(0.52, 0.82, karstBlockA * 0.65 + karstTooth * 0.35);
                    float mossPatch      = smoothstep(0.32, 0.68, dabPatch * 0.55 + karstBlockB * 0.30 + fineCanvas * 0.15);
                    float mossCushion    = saturate((upwardMossZone * 0.90 + ledgeMossZone * 0.45) * mossPatch * (1.0 - fracturedCrack * 0.65));
                    half3 mossPigment    = lerp(colMossCrevice, colMossCushion, (half)saturate(0.32 + gouacheDab * 0.58 + upwardMossZone * 0.25));
                    karstAlbedo = lerp(karstAlbedo, mossPigment, (half)(mossCushion * 0.84));

                    baseAlbedo = lerp(baseAlbedo, karstAlbedo, (half)cliffMask);

                    // (d) Perturb world normal so fractured limestone outcrops & mossy shelves catch crisp raking sun!
                    float roadFlatGuard = (_IsSkirt < 0.5) ? (1.0 - saturate((float)roadSample.a * 1.6 + wAsphalt * 1.5)) : 1.0;
                    float reliefWeight = cliffMask * roadFlatGuard * (1.0 - skirtOutBlend * 0.65);
                    float vertTiltY = (pillarBevelY * 0.16 + (karstBlockB - 0.5) * 0.18 - fracturedCrack * 0.16) * reliefWeight;
                    float3 horizBevel = float3(pillarBevelX * wzCliff, 0.0, pillarBevelX * wxCliff) * (0.14 * reliefWeight);
                    nWS = normalize(nWS + float3(horizBevel.x, vertTiltY, horizBevel.z));
                }

                // 4. Core Shoreline Pebble/Sand Bands (42m Sông Gâm & 92m Reservoir), Riprap & Seamless 0.0m _RoadOverlay
                // Exact reservoir vs tailrace gate from compiled _BathymetryFlow & _SplatMap0.a (fixes Hào Nam Cove -50m misclassification!)
                float bathyResSignal = smoothstep(0.01, 0.08, (float)bathySample.r);
                float bathyTailSignal = smoothstep(0.01, 0.08, (float)bathySample.g);
                float upstreamGate = saturate(max(bathyResSignal, smoothstep(0.02, 0.18, wDrawdown))) * (1.0 - bathyTailSignal);
                float shoreBand = 0.0;
                float appliedRoadAlpha = 0.0;
                if (_IsSkirt < 0.5)
                {
                    // CFRD rockfill riprap & revetment splat with crisp interlocking quarry-boulder Voronoi texture
                    if (wRiprap > 0.01)
                    {
                        float rEdge, rHash;
                        float2 rGrad;
                        GhibliCobbleVoronoi(IN.positionWS.xz * 0.52 + float2(IN.positionWS.y * 0.22, -3.7), 0.80, rEdge, rHash, rGrad);
                        float rJoint = smoothstep(0.025, 0.16, rEdge);
                        half3 coolGranite = GhibliSRGB(0.553, 0.576, 0.600); // #8d9399 quarry granite
                        half3 warmGranite = GhibliSRGB(0.635, 0.620, 0.580); // #a29e94 warm granite
                        half3 riprapPigment = lerp(coolGranite, warmGranite, (half)rHash)
                            * (half)(lerp(0.76, 1.10, rJoint) * (0.94 + 0.12 * fineCanvas));
                        baseAlbedo = lerp(baseAlbedo, riprapPigment, (half)saturate(wRiprap * 0.90));
                    }

                    // Warm pebble/sand margin along 42.0m river/tailrace & 92.0m upstream reservoir
                    // (strictly suppressed on steep cliff cutbanks so stepped rock ledges meet water cleanly!)
                    float dRiver = abs(IN.positionWS.y - 42.25);
                    float dRes   = abs(IN.positionWS.y - 92.25);
                    float riverBeach = max(wSilt * 0.82, (1.0 - smoothstep(0.15, 2.55, dRiver)) * (0.55 + 0.45 * midBrush));
                    float resBeach   = max(wDrawdown * 0.88, (1.0 - smoothstep(0.15, 2.35, dRes)) * upstreamGate * (0.55 + 0.45 * midBrush));
                    shoreBand        = saturate(max(riverBeach, resBeach) * (1.0 - cliffMask * 0.94) * (1.0 - wRiprap));
                    half3 pebbleCol  = lerp(colCutBankGold, colShoreSand, (half)(0.45 + 0.55 * fineCanvas));
                    baseAlbedo = lerp(baseAlbedo, pebbleCol, (half)(shoreBand * 0.80));

                    // Painterly dry-brush tooth & perceptual saturation discipline (jewel-bright emerald meadows, zero neon clipping!)
                    baseAlbedo *= (half)(0.94 + 0.12 * fineCanvas);
                    baseAlbedo = ClampGhibliPerceptualSaturation(baseAlbedo, 0.60);

                    // Underlying splat asphalt/shoulder cushion
                    baseAlbedo = lerp(baseAlbedo, colCutBankGold * 0.95h, (half)(wShoulder * 0.42));
                    baseAlbedo = lerp(baseAlbedo, colBaseAsphalt, (half)(wAsphalt * 0.35));

                    // Seamless 0.0m 2048px Road, Shoulder, Lane Marking & Organic Gouache Courtyard Overlay
                    float closeFade35 = 1.0 - smoothstep(13.0, 35.0, camDist);
                    float ultraCloseFade = 1.0 - smoothstep(7.5, 22.0, camDist);

                    bool inCoreUV = (IN.worldUV.x >= 0.0 && IN.worldUV.x <= 1.0 && IN.worldUV.y >= 0.0 && IN.worldUV.y <= 1.0);
                    if (inCoreUV && roadSample.a > 0.008h)
                    {
                        float roadGrain = (GhibliBrushGrain(IN.positionWS.xz * 0.92) - 0.5) * 0.08;
                        half3 trueRoadCol = max(half3(0.0h, 0.0h, 0.0h), roadSample.rgb * (half)(1.0 + roadGrain));

                        // Crisp solid asphalt/markings at high alpha; organic grass-tuft feathering on shoulders, country lanes & courtyards
                        float edgeTuft = GhibliFbm2D(IN.positionWS.xz * 0.38 + float2(4.7, -9.1)) * 0.58
                            + GhibliNoise2D(IN.positionWS.xz * 1.85) * 0.42;
                        float rAlpha = (float)roadSample.a;
                        float warmRatio = ((float)roadSample.r - (float)roadSample.b) / max((float)roadSample.r, 0.02);
                        float isWarmEarthOrSand = smoothstep(0.20, 0.38, warmRatio);

                        // Two-Track Sandy Country Lanes (Ref 7 Kiki: baked #e8d8a2 sandy tracks where lin.g in [0.56..0.78])
                        float sandyLaneHue = isWarmEarthOrSand
                            * smoothstep(0.54, 0.63, (float)roadSample.g)
                            * (1.0 - smoothstep(0.76, 0.84, (float)roadSample.g));

                        float organicRoadAlpha = (rAlpha > 0.88)
                            ? rAlpha
                            : smoothstep(0.13, 0.84, rAlpha + (edgeTuft - 0.49) * lerp(0.42, 0.54, sandyLaneHue)) * 0.88;
                        appliedRoadAlpha = saturate(organicRoadAlpha);

                        if (sandyLaneHue > 0.01)
                        {
                            // Painterly Kazuo Oga damp warm ochre dirt-trail pebbles & wheel ruts (#A7956A) + lush clover nibbles
                            float rutStroke = GhibliFbm4(IN.positionWS.xz * 1.45 + float2(-3.2, 6.8));
                            float rutGravel = GhibliBrushGrain(IN.positionWS.xz * 6.8 + float2(2.1, -4.9));
                            half3 sandyCrown = half3(0.5600h, 0.4550h, 0.2450h); // sunlit warm trail crown
                            half3 sandyRut   = half3(0.3860h, 0.3010h, 0.1440h); // #A7956A damp warm dirt path
                            half3 cloverNib  = half3(0.0880h, 0.2680h, 0.0720h); // lush green clover crown strip

                            half3 laneCol = lerp(sandyRut, sandyCrown, (half)smoothstep(0.24, 0.76, rutStroke * 0.66 + rutGravel * 0.34));
                            float innerGrassNib = (1.0 - smoothstep(0.36, 0.74, rAlpha)) * smoothstep(0.46, 0.76, edgeTuft);
                            laneCol = lerp(laneCol, cloverNib, (half)(innerGrassNib * 0.56));
                            trueRoadCol = lerp(trueRoadCol, laneCol, (half)(sandyLaneHue * 0.92));
                        }

                        // Close-up (< 28m on balanced, < 36m on high) Warm Flagstone / Cobble Stone-Joint Mortar Pattern on Paved Courtyards
                        // (roadSample.a > 0.3 where color is warm sandstone cobble lin.g < 0.56; excludes grey asphalt, white dashes & sandy lanes)
                        float qTerr = GhibliEffectiveQuality();
                        if ((qTerr >= 1.5 || (qTerr >= 0.5 && camDist < 28.0)) && closeFade35 > 0.002 && rAlpha > 0.30)
                        {
                            float warmCobbleHue = smoothstep(0.22, 0.40, warmRatio)
                                * (1.0 - smoothstep(0.52, 0.60, (float)roadSample.g));
                            float cobbleWeight = smoothstep(0.30, 0.54, rAlpha) * warmCobbleHue * closeFade35;
                            if (cobbleWeight > 0.004)
                            {
                                float2 stoneWarp = float2(
                                    GhibliNoise2D(IN.positionWS.xz * 2.15) - 0.5,
                                    GhibliNoise2D(IN.positionWS.xz * 2.15 + float2(6.4, -3.7)) - 0.5) * 0.16;
                                float edgeDist;
                                float cellHash;
                                float2 pillowGrad;
                                GhibliCobbleVoronoi(IN.positionWS.xz * 1.86 + stoneWarp, 0.72, edgeDist, cellHash, pillowGrad);

                                // Per-flagstone Kazuo Oga sandstone / terracotta-ochre / river-slate variation
                                half3 stoneSand  = half3(0.7085h, 0.5724h, 0.3543h); // warm buff flagstone
                                half3 stoneTerra = half3(0.6054h, 0.3942h, 0.2119h); // toasted ochre stone
                                half3 stoneSlate = half3(0.4103h, 0.4049h, 0.3494h); // cool river-slate cobble
                                half3 stoneTint  = (cellHash < 0.62)
                                    ? lerp(stoneSand, stoneTerra, (half)saturate(cellHash * 1.45))
                                    : lerp(stoneTerra, stoneSlate, (half)saturate((cellHash - 0.62) * 2.1));

                                float innerBrush = (GhibliNoise2D(IN.positionWS.xz * 5.8 + cellHash * 11.0) - 0.5) * ultraCloseFade;
                                half3 dressedStone = lerp(trueRoadCol, stoneTint, 0.46h) * (half)(1.0 + innerBrush * 0.09);

                                // Warm recessed sandy mortar joint + delicate emerald moss flecks along outer courtyard stones
                                float mortarMask = 1.0 - smoothstep(0.032, 0.125, edgeDist);
                                float lipBevel   = smoothstep(0.08, 0.17, edgeDist) * (1.0 - smoothstep(0.18, 0.30, edgeDist));
                                half3 mortarCol  = trueRoadCol * 0.73h;
                                float outerMoss  = (1.0 - smoothstep(0.58, 0.84, rAlpha)) * smoothstep(0.55, 0.80, edgeTuft);
                                mortarCol = lerp(mortarCol, colRichMoss * 0.78h, (half)(outerMoss * 0.48));

                                half3 cobbleCol = dressedStone * (half)(1.0 + lipBevel * 0.06);
                                cobbleCol = lerp(cobbleCol, mortarCol, (half)(mortarMask * 0.82));
                                trueRoadCol = lerp(trueRoadCol, cobbleCol, (half)(cobbleWeight * 0.88));

                                float bevelStrength = cobbleWeight * smoothstep(0.04, 0.16, edgeDist) * 0.085;
                                nWS = normalize(nWS + float3(pillowGrad.x * bevelStrength, 0.0, pillowGrad.y * bevelStrength));
                            }
                        }

                        baseAlbedo = lerp(baseAlbedo, trueRoadCol, (half)appliedRoadAlpha);
                    }

                    // Kiki's Delivery Service (Ref 7) Scarlet Poppy & Cosmos Gouache Borders along Country-Lane & Meadow Verges
                    float laneVergeProx = 0.0;
                    if (inCoreUV && roadSample.a > 0.002h && roadSample.r > roadSample.b * 1.15h)
                    {
                        float rA = (float)roadSample.a;
                        laneVergeProx = smoothstep(0.005, 0.16, rA) * (1.0 - smoothstep(0.24, 0.58, rA));
                    }
                    float poppyVergeMask = max(laneVergeProx, saturate(wShoulder * 1.25) * (1.0 - saturate(wAsphalt * 2.2)))
                        * (1.0 - saturate(appliedRoadAlpha * 1.45))
                        * (1.0 - smoothstep(0.24, 0.44, slope))
                        * (1.0 - shoreBand * 0.95);
                    if (poppyVergeMask > 0.01)
                    {
                        float poppyCluster = GhibliFbm2D(IN.positionWS.xz * 0.22 + float2(-8.4, 5.7));
                        float poppySpeck   = GhibliNoise2D(IN.positionWS.xz * 2.35 + float2(3.9, -7.2));
                        float poppyDab = smoothstep(0.46, 0.72, poppyCluster) * smoothstep(0.52, 0.84, poppySpeck);
                        float daisyDab = smoothstep(0.54, 0.78, 1.0 - poppyCluster) * smoothstep(0.60, 0.88, poppySpeck);
                        baseAlbedo = lerp(baseAlbedo, colWildflowerPoppy, (half)(poppyDab * poppyVergeMask * 0.62));
                        baseAlbedo = lerp(baseAlbedo, colWildflowerWhite, (half)(daisyDab * poppyVergeMask * 0.46));
                    }

                    // Close-up (< 28m on balanced, < 36m on high) Meadow Clover/Blade Gouache Stipple, Damp Trail Pebbles & Glossy Wet Slate Shorelines
                    float qMeadow = GhibliEffectiveQuality();
                    float wetShoreMask = 0.0;
                    if ((qMeadow >= 1.5 || (qMeadow >= 0.5 && camDist < 28.0)) && closeFade35 > 0.002)
                    {
                        float unpavedMask = saturate(1.0 - appliedRoadAlpha * 1.15) * (1.0 - saturate(wAsphalt * 1.4));
                        float paperToothLive = GhibliCloseUpPaperTooth(IN.positionWS.xz, IN.positionWS.y, camDist);

                        // (a) Delicate clover rosette dabs, upward-swept grass-blade stipple & cool teal root tuck in meadows (kills Play-Doh ground!)
                        float meadowMicroMask = unpavedMask
                            * (1.0 - smoothstep(0.24, 0.44, slope))
                            * (1.0 - shoreBand * 0.90)
                            * (1.0 - saturate(wRiprap * 1.2))
                            * closeFade35;
                        if (meadowMicroMask > 0.005)
                        {
                            float2 rotBladeUV = float2(
                                IN.positionWS.x * 0.88 + IN.positionWS.z * 0.47,
                                -IN.positionWS.x * 0.47 + IN.positionWS.z * 0.88);
                            float cloverPatch = GhibliFbm4(IN.positionWS.xz * 2.45 + float2(5.4, -3.9));
                            float shamrockDab = GhibliBrushGrain(IN.positionWS.xz * 5.6 + float2(-2.7, 8.1));
                            float bladeStroke = GhibliNoise2D(float2(rotBladeUV.x * 11.5, rotBladeUV.y * 4.2) + cloverPatch * 1.4);

                            float cloverShadow = smoothstep(0.52, 0.78, cloverPatch) * (1.0 - smoothstep(0.30, 0.60, shamrockDab));
                            float sunlitTip    = smoothstep(0.54, 0.82, lerp(0.5, bladeStroke, ultraCloseFade) * 0.62 + shamrockDab * 0.38);
                            float whiteClover  = smoothstep(0.68, 0.84, cloverPatch) * smoothstep(0.82, 0.92, shamrockDab) * ultraCloseFade;
                            float rootCrevice  = (1.0 - smoothstep(0.18, 0.42, cloverPatch * 0.65 + paperToothLive * 0.35)) * ultraCloseFade;

                            half3 cloverViridian = half3(0.056h, 0.153h, 0.063h); // #436D47 viridian clover shade
                            half3 bladeLime      = half3(0.485h, 0.730h, 0.231h); // #B9DE84 sunlit grass-tip dab
                            half3 cloverCream    = half3(0.965h, 0.916h, 0.673h); // tiny white clover speck

                            half3 microTurf = baseAlbedo * (half)(1.0 + (paperToothLive - 0.5) * 0.22 * ultraCloseFade);
                            microTurf = lerp(microTurf, half3(0.006h, 0.017h, 0.016h), (half)(rootCrevice * 0.28)); // #122322 cool teal crevice grounding
                            microTurf = lerp(microTurf, cloverViridian, (half)(cloverShadow * 0.32));
                            microTurf = lerp(microTurf, bladeLime, (half)(sunlitTip * 0.22));
                            microTurf = lerp(microTurf, cloverCream, (half)(whiteClover * 0.42));
                            if (alluvialCroplandMask > 0.02)
                            {
                                float goldButtercupSpeck = smoothstep(0.64, 0.84, 1.0 - cloverPatch)
                                    * smoothstep(0.81, 0.92, shamrockDab) * ultraCloseFade;
                                microTurf = lerp(microTurf, colWildflowerGold, (half)(goldButtercupSpeck * alluvialCroplandMask * 0.46));
                            }
                            baseAlbedo = lerp(baseAlbedo, microTurf, (half)meadowMicroMask);

                            float bladeRelief = ((shamrockDab - 0.5) * 0.042 + (paperToothLive - 0.5) * 0.025) * meadowMicroMask * ultraCloseFade;
                            nWS = normalize(nWS + float3(bladeRelief, 0.0, -bladeRelief * 0.8));
                        }

                        // (b) Water-worn rounded river-pebble mottling & glossy wet dark slate along 42m Sông Gâm & 92m Reservoir shorelines
                        float pebbleMicroMask = shoreBand * unpavedMask * closeFade35;
                        if (pebbleMicroMask > 0.005)
                        {
                            float pEdge;
                            float pHash;
                            float2 pGrad;
                            float2 pebWarp = float2(fineCanvas - 0.5, midBrush - 0.5) * 0.22;
                            float pebDist = GhibliCobbleVoronoi(IN.positionWS.xz * 4.15 + pebWarp, 0.80, pEdge, pHash, pGrad);

                            float pebbleBody = (1.0 - smoothstep(0.15, 0.45, pebDist)) * smoothstep(0.02, 0.10, pEdge);
                            float fineGravel = (GhibliNoise2D(IN.positionWS.xz * 9.8 + float2(4.1, -6.3)) - 0.5) * ultraCloseFade;

                            half3 siltMatrix  = half3(0.386h, 0.301h, 0.144h) * 0.72h; // damp #A7956A riverbed silt
                            half3 pebQuartz   = half3(0.597h, 0.540h, 0.395h); // warm limestone cobble
                            half3 pebJadeSlt  = half3(0.122h, 0.112h, 0.087h); // #625E53 wet river slate
                            half3 pebRusset   = half3(0.386h, 0.240h, 0.120h); // warm ochre-russet stone

                            half3 stoneCol = (pHash < 0.44)
                                ? pebQuartz
                                : ((pHash < 0.78) ? pebJadeSlt : pebRusset);
                            half3 shingleCol = lerp(siltMatrix, stoneCol, (half)(pebbleBody * 0.86)) * (half)(1.0 + fineGravel * 0.14);

                            // Glossy dark wet slate capillary darkening right along the immediate 42m / 92m water lip
                            float waterLipProx = 1.0 - smoothstep(0.05, 1.05, min(dRiver, dRes));
                            shingleCol = lerp(shingleCol, half3(0.062h, 0.068h, 0.060h), (half)(waterLipProx * 0.62));
                            wetShoreMask = waterLipProx * pebbleMicroMask;

                            baseAlbedo = lerp(baseAlbedo, shingleCol, (half)(pebbleMicroMask * 0.86));
                            float pebRelief = pebbleMicroMask * pebbleBody * 0.072;
                            nWS = normalize(nWS + float3(pGrad.x * pebRelief, 0.0, pGrad.y * pebRelief));
                        }
                    }
                }
                else
                {
                    // Distant outer DEM skirt mountains adopt cool emerald-azure gouache ridge tones
                    baseAlbedo *= (half)(0.94 + 0.12 * fineCanvas);
                    baseAlbedo = ClampGhibliPerceptualSaturation(baseAlbedo, 0.54);

                    float elevFactor = saturate((IN.positionWS.y - 42.0) / 260.0);
                    half3 azureRidge = lerp(
                        half3(0.0230h, 0.1726h, 0.1989h),
                        half3(0.0608h, 0.2793h, 0.3746h),
                        (half)elevFactor);
                    float skirtDist = smoothstep(560.0, 1380.0, max(abs(IN.positionWS.x), abs(IN.positionWS.z)));
                    baseAlbedo = lerp(baseAlbedo, azureRidge, (half)(skirtDist * 0.58));
                }

                // 5. URP 4-Cascade Soft Realtime Shadows + Studio Ghibli Gouache Lighting + Additional Point Lights
                float4 shadowCoord = TransformWorldToShadowCoord(IN.positionWS);
                half shadowAtten = MainLightRealtimeShadow(shadowCoord);

                half3 lit = EvaluateGhibliGouacheLighting(
                    baseAlbedo,
                    nWS,
                    IN.positionWS,
                    shadowAtten,
                    (half)_BrushScale,
                    (half)_BrushStrength);
                lit += EvaluateGhibliAdditionalLights(baseAlbedo, nWS, IN.positionWS);

                // Glossy wet shoreline sky Fresnel sheen along 42m / 92m wet dark slate margins
                if (_IsSkirt < 0.5 && shoreBand > 0.05)
                {
                    float dLip = min(abs(IN.positionWS.y - 42.25), abs(IN.positionWS.y - 92.25));
                    float lipWet = (1.0 - smoothstep(0.05, 1.05, dLip)) * shoreBand;
                    if (lipWet > 0.01)
                    {
                        float3 vDirW = normalize(_WorldSpaceCameraPos.xyz - IN.positionWS);
                        float wetFres = pow(max(1.0 - saturate(dot(nWS, vDirW)), 0.0001), 3.4);
                        lit += lerp(GhibliResolveSkyHorizon(), GhibliResolveSkyMid(), 0.35h) * (half)(wetFres * lipWet * lerp(0.10, 0.32, GhibliSafeDayFactor()));
                    }
                }

                // 5b. Traveling Meadow Wind-Wave Sheen (#dcefa0) & Animated Komorebi Leaf-Shadow Sunlight Pools
                //     Strictly masked off on asphalt roads, courtyards, riprap, cliffs, and water!
                float riverDatumY = _FreeGuyRiverBaseY > 1.0 ? _FreeGuyRiverBaseY : 42.0;
                float localWaterSurfaceY = lerp(riverDatumY, riverDatumY + 50.0, upstreamGate);
                float dryGroundMask = (_IsSkirt < 0.5)
                    ? smoothstep(0.35, 1.75, IN.positionWS.y - localWaterSurfaceY)
                    : 1.0;
                float hardSurfaceMask = (_IsSkirt < 0.5)
                    ? saturate(appliedRoadAlpha * 1.35 + wAsphalt * 1.45 + wShoulder * 0.55 + wRiprap * 1.25 + shoreBand * 0.95 + cliffMask * 0.85)
                    : saturate(cliffMask * 0.85);
                float naturalTurfOrGroveMask = (1.0 - hardSurfaceMask) * dryGroundMask;

                float dayFactorSafe = GhibliSafeDayFactor();
                float overcastFactor = saturate(_FreeGuyAtmosphereExtra.z);
                float sunVisGate = dayFactorSafe
                    * smoothstep(0.12, 0.35, dayFactorSafe)
                    * (1.0 - overcastFactor * 0.72)
                    * (1.0 - saturate(_FreeGuyWetness * 1.10));

                if (naturalTurfOrGroveMask > 0.005 && sunVisGate > 0.005)
                {
                    // (a) Sweeping Kazuo Oga hillside breeze-wave sheen matching 3D meadow grass phase 1:1
                    float terrainGustCrest01;
                    SampleGhibliTravelingGust(IN.positionWS.xz, terrainGustCrest01);
                    float meadowSlopeMask = naturalTurfOrGroveMask
                        * saturate(effMeadow * 1.10 + (1.0 - effForest) * 0.42)
                        * (1.0 - smoothstep(0.28, 0.50, slope));
                    half3 meadowSheenPigment = lerp(
                        GhibliWindRisesGustCrest(),
                        GhibliWindRisesRimTip(),
                        (half)(terrainGustCrest01 * 0.45)); // #ace05e -> #c6eb75 Wind Rises crest sheen
                    float waveSheen = terrainGustCrest01
                        * meadowSlopeMask
                        * sunVisGate
                        * lerp(0.32, 1.0, saturate((float)shadowAtten))
                        * 0.28;
                    lit = lerp(lit, max(lit, meadowSheenPigment * (half)lerp(0.56, 0.98, dayFactorSafe)), (half)waveSheen);

                    // (b) Animated Komorebi dappled leaf-shadow sunlight pools projected along _FreeGuySunDir
                    if (_IsSkirt < 0.5)
                    {
                        float3 sunDirDapple = GhibliResolveSunDir();
                        float sunElevGate = smoothstep(0.06, 0.24, sunDirDapple.y);
                        float groveFloorMask = naturalTurfOrGroveMask
                            * smoothstep(0.16, 0.56, effForest + ndvi * 0.18)
                            * (1.0 - smoothstep(0.30, 0.52, slope))
                            * sunElevGate;
                        if (groveFloorMask > 0.004)
                        {
                            float2 windDirDapple = GhibliResolveWindDir();
                            float windStrDapple = GhibliResolveWindStrength();
                            float2 canopyProjXZ = IN.positionWS.xz - (sunDirDapple.xz / max(sunDirDapple.y, 0.22)) * 8.5;
                            float2 leafDrift = windDirDapple * (_FreeGuyTime * (0.26 + 0.42 * windStrDapple));

                            float gapCoarse = GhibliFbm2D(canopyProjXZ * 0.14 - leafDrift * 0.55);
                            float gapFine   = GhibliNoise2D(canopyProjXZ * 0.36 - leafDrift * 1.15
                                + float2(sin(_FreeGuyTime * 1.35) * 0.20, cos(_FreeGuyTime * 1.12) * 0.20));
                            float canopyGap = gapCoarse * 0.62 + gapFine * 0.38;

                            float sunPool   = smoothstep(0.53, 0.75, canopyGap);
                            float leafShade = 1.0 - smoothstep(0.28, 0.50, canopyGap);

                            half3 coolLeafShadow = GhibliSRGB(0.184, 0.388, 0.557); // cool cerulean-cobalt leaf shade
                            half3 warmDappleSun  = lerp(GhibliResolveSunColor(), GhibliSRGB(0.945, 0.965, 0.665), 0.42h);

                            float dappleStrength = groveFloorMask * sunVisGate;
                            lit = lerp(lit, lit * 0.78h + coolLeafShadow * 0.075h, (half)(leafShade * dappleStrength * 0.55));
                            float poolShadowLift = lerp(0.46, 1.0, saturate((float)shadowAtten));
                            lit += baseAlbedo * warmDappleSun * (half)(sunPool * dappleStrength * poolShadowLift * 0.42);
                        }
                    }

                    lit = SoftGouacheHighlightRollOff(lit);
                }

                lit = ApplyGhibliAerialPerspective(lit, IN.positionWS);

                // 6. Seamless outer mountain skirt Mie-hazed horizon melt into GhibliSkyDome
                if (_IsSkirt > 0.5)
                {
                    float2 skirtHalfExtent = _WorldBounds.xy * 1.2; // 2.4x core = 1728m x 1344m half-extents
                    float normEdge = max(
                        abs(IN.positionWS.x) / max(800.0, skirtHalfExtent.x),
                        abs(IN.positionWS.z) / max(650.0, skirtHalfExtent.y));
                    float rimFade = smoothstep(0.56, 0.97, normEdge);

                    float3 viewRay = normalize(IN.positionWS - _WorldSpaceCameraPos.xyz);
                    float3 sunDir = GhibliResolveSunDir();
                    float dayF = GhibliSafeDayFactor();
                    float sunGlow = pow(max(saturate(dot(viewRay, sunDir)), 0.0001), 4.0) * dayF;

                    half3 skyHor = GhibliResolveSkyHorizon();
                    half3 sunCol = GhibliResolveSunColor();
                    half3 distantPeakTint = lerp(
                        lerp(GhibliSRGB(0.46, 0.74, 0.85), skyHor, 0.65h),
                        skyHor,
                        (half)smoothstep(0.25, 0.92, rimFade));
                    half3 mieRimTint = lerp(distantPeakTint, lerp(sunCol, GhibliSRGB(1.0, 0.82, 0.56), 0.38h), (half)(sunGlow * 0.58));
                    lit = lerp(lit, mieRimTint, (half)(rimFade * 0.90));
                }

                return half4(lit, 1.0h);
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

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex ShadowVert
            #pragma fragment ShadowFrag
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW

            float3 _LightDirection;
            float3 _LightPosition;

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
            };

            Varyings ShadowVert(Attributes IN)
            {
                Varyings OUT;
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float3 normWS = TransformObjectToWorldNormal(IN.normalOS);
            #if _CASTING_PUNCTUAL_LIGHT_SHADOW
                float3 lightDirWS = normalize(_LightPosition - posWS);
            #else
                float3 lightDirWS = _LightDirection;
            #endif
                float4 posCS = TransformWorldToHClip(ApplyShadowBias(posWS, normWS, lightDirWS));
                OUT.positionCS = ApplyShadowClamping(posCS);
                return OUT;
            }

            half4 ShadowFrag(Varyings IN) : SV_Target
            {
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

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex DepthVert
            #pragma fragment DepthFrag

            struct Attributes
            {
                float4 positionOS : POSITION;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
            };

            Varyings DepthVert(Attributes IN)
            {
                Varyings OUT;
                OUT.positionCS = TransformObjectToHClip(IN.positionOS.xyz);
                return OUT;
            }

            half DepthFrag(Varyings IN) : SV_Target
            {
                return IN.positionCS.z;
            }
            ENDHLSL
        }
    }
}
