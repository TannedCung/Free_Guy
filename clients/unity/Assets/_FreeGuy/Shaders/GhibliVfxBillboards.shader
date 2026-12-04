Shader "FreeGuy/GhibliVfxBillboards"
{
    Properties
    {
        [MainColor] _BaseColor ("Instance Tint & Alpha", Color) = (1, 1, 1, 1)
        _VfxMode ("VFX Mode (0=Petal,1=Smoke,2=Flame,3=Lantern,4=Mist/Spray,5=Rain/Splash)", Float) = 0.0
        _VfxParams ("VFX Params (x=Phase, y=Alpha, z=SubMode, w=Extra)", Vector) = (0, 1, 0, 0)
        _SrcBlend ("Src Blend", Float) = 5.0
        _DstBlend ("Dst Blend", Float) = 10.0
        _NearFadeStart ("Camera Near Fade Start (m)", Float) = 1.2
        _NearFadeEnd ("Camera Near Fade End (m)", Float) = 5.0
        _FarFadeStart ("Camera Far Fade Start (m)", Float) = 210.0
        _FarFadeEnd ("Camera Far Fade End (m)", Float) = 360.0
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
        Blend [_SrcBlend] [_DstBlend]
        ZWrite Off
        ZTest LEqual
        Cull Off

        Pass
        {
            Name "GhibliVfxForward"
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
                UNITY_DEFINE_INSTANCED_PROP(float4, _VfxParams)
            UNITY_INSTANCING_BUFFER_END(Props)
            #define GHIBLI_VFX_BASE_COLOR() UNITY_ACCESS_INSTANCED_PROP(Props, _BaseColor)
            #define GHIBLI_VFX_PARAMS() UNITY_ACCESS_INSTANCED_PROP(Props, _VfxParams)
            #endif

            CBUFFER_START(UnityPerMaterial)
            #if !defined(UNITY_INSTANCING_ENABLED) && !defined(UNITY_PROCEDURAL_INSTANCING_ENABLED) && !defined(UNITY_STEREO_INSTANCING_ENABLED)
                float4 _BaseColor;
                float4 _VfxParams;
            #endif
                float _VfxMode;
                float _SrcBlend;
                float _DstBlend;
                float _NearFadeStart;
                float _NearFadeEnd;
                float _FarFadeStart;
                float _FarFadeEnd;
            CBUFFER_END

            #ifndef GHIBLI_VFX_BASE_COLOR
            #define GHIBLI_VFX_BASE_COLOR() _BaseColor
            #define GHIBLI_VFX_PARAMS() _VfxParams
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
                float2 uv         : TEXCOORD1;
                float4 instColor  : TEXCOORD2;
                float4 vfxParams  : TEXCOORD3;
                float4 vcol       : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            float ResolveNocturnalGlow()
            {
                return (_FreeGuyAtmosphereExtra.w > 0.5) ? saturate(_FreeGuyAtmosphereExtra.x) : 1.0;
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);

                float4 instColor = GHIBLI_VFX_BASE_COLOR();
                float4 vfxParams = GHIBLI_VFX_PARAMS();
                int mode = (int)floor(_VfxMode + 0.5);

                // Mode 3 (Nocturnal Lantern Halos & Moths): zero fragment cost during bright midday
                if (mode == 3)
                {
                    float noct = ResolveNocturnalGlow();
                    if (noct <= 0.01)
                    {
                        OUT.positionCS = float4(0.0, 0.0, 0.0, 0.0);
                        OUT.positionWS = float3(0.0, 0.0, 0.0);
                        OUT.uv = IN.uv;
                        OUT.instColor = instColor;
                        OUT.vfxParams = vfxParams;
                        OUT.vcol = IN.color;
                        return OUT;
                    }
                }

                float3 posOS = IN.positionOS.xyz;
                float phase = vfxParams.x;
                float subMode = vfxParams.z;
                float t = _FreeGuyTime;

                if (mode == 0)
                {
                    // Mode 0: GPU wind tumble & flutter for Hoa Ban petals and bamboo leaves
                    float windStr = GhibliResolveWindStrength();
                    float spin = t * (2.2 + 2.6 * windStr) + phase * 6.2831853;
                    float flutter = sin(t * (4.1 + 3.0 * windStr) + phase * 11.3);
                    float s = sin(spin);
                    float c = cos(spin);
                    float2 rotXY = float2(posOS.x * c - posOS.y * s, posOS.x * s + posOS.y * c);
                    float curlZ = flutter * (0.14 + 0.16 * windStr) * (IN.uv.x - 0.5);
                    posOS = float3(rotXY.x, rotXY.y, posOS.z + curlZ);
                }
                else if (mode == 2)
                {
                    // Mode 2: Animated campfire flame tongue sway (anchored at uv.y == 0) or ember spiral
                    if (subMode < 0.5)
                    {
                        float tipWeight = saturate(IN.uv.y);
                        float sway = sin(t * 7.8 + phase * 9.4 + IN.uv.y * 3.6) * 0.11
                                   + cos(t * 12.6 - phase * 5.2 + IN.uv.y * 5.2) * 0.05;
                        posOS.x += sway * tipWeight * tipWeight;
                    }
                    else
                    {
                        float wiggle = sin(t * 6.4 + phase * 12.0) * 0.06;
                        posOS.x += wiggle;
                    }
                }
                else if (mode == 3 && subMode >= 0.5)
                {
                    // Mode 3 (subMode 1): Subtle nocturnal moth wingbeat tilt
                    float wingFlap = sin(t * 22.0 + phase * 17.0);
                    posOS.y += abs(IN.uv.x - 0.5) * wingFlap * 0.28;
                }

                float3 posWS = TransformObjectToWorld(posOS);

                if (mode == 1)
                {
                    // Mode 1: Gentle rising thermal curl for woodsmoke & craft steam
                    float2 windDir = GhibliResolveWindDir();
                    float windStr = GhibliResolveWindStrength();
                    float curl = sin(t * 1.45 + phase * 6.2831853 + posWS.y * 0.42) * (0.12 + 0.14 * windStr);
                    posWS.xz += float2(-windDir.y, windDir.x) * curl;
                }
                else if (mode == 4 && subMode < 0.5)
                {
                    // Mode 4 (subMode 0): Gentle valley mist ribbon undulation
                    float swell = sin(t * 0.42 + phase * 6.2831853 + posWS.x * 0.025) * 0.35;
                    posWS.y += swell;
                }

                OUT.positionWS = posWS;
                OUT.positionCS = TransformWorldToHClip(posWS);
                OUT.uv = IN.uv;
                OUT.instColor = instColor;
                OUT.vfxParams = vfxParams;
                OUT.vcol = IN.color;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);

                int mode = (int)floor(_VfxMode + 0.5);
                float4 instColor = IN.instColor;
                float4 vfxParams = IN.vfxParams;
                float phase = vfxParams.x;
                float alphaParam = saturate(vfxParams.y);
                clip(alphaParam - 0.001);
                float subMode = vfxParams.z;
                float extra = vfxParams.w;

                float dayF = GhibliSafeDayFactor();
                float overcast = saturate(_FreeGuyAtmosphereExtra.z);
                float3 sunDir = GhibliResolveSunDir();
                half3 sunCol = GhibliResolveSunColor();
                float3 camDelta = _WorldSpaceCameraPos.xyz - IN.positionWS;
                float camDist = length(camDelta);
                float3 viewDir = camDist > 0.001 ? (camDelta / camDist) : float3(0.0, 1.0, 0.0);

                // =========================================================================
                // MODE 0: Windborne Hoa Ban Petals (subMode < 0.5) & Bamboo Leaves (subMode >= 0.5)
                // =========================================================================
                if (mode == 0)
                {
                    float nearFade = smoothstep(_NearFadeStart, _NearFadeEnd, camDist);
                    float farFade = 1.0 - smoothstep(_FarFadeStart, _FarFadeEnd, camDist);
                    float distMask = nearFade * farFade;
                    clip(distMask - 0.004);

                    float2 p = IN.uv * 2.0 - 1.0;
                    float shapeMask;
                    half3 baseTint;
                    half3 tipTint;

                    if (subMode < 0.5)
                    {
                        // Organic curved Hoa Ban orchid petal (soft teardrop with delicate upper notch)
                        float curvedX = p.x - p.y * p.y * 0.16;
                        float widthEnv = lerp(0.52, 0.92, smoothstep(-0.85, 0.35, p.y));
                        float2 q = float2(curvedX / max(widthEnv, 0.18), p.y * 1.08);
                        float notch = exp(-curvedX * curvedX * 26.0) * smoothstep(0.18, 0.92, p.y) * 0.24;
                        float r = length(q) + notch;
                        shapeMask = 1.0 - smoothstep(0.70, 0.96, r);

                        half3 petalCore = half3(1.0000h, 0.9246h, 0.9480h);  // warm ivory-blush
                        half3 petalEdge = half3(0.8995h, 0.4884h, 0.6188h);  // soft Hoa Ban orchid-rose
                        baseTint = lerp(petalEdge, petalCore, (half)saturate(1.0 - r * 0.85));
                        tipTint = half3(1.0000h, 0.8748h, 0.7454h);
                    }
                    else
                    {
                        // Slender arched bamboo leaf lancet
                        float archX = p.x - (p.y * p.y - 0.35) * 0.22;
                        float taper = saturate(1.0 - p.y * p.y * 0.96);
                        float halfW = max(0.06, 0.34 * pow(max(taper, 0.0001), 0.78));
                        float dEdge = abs(archX) / halfW;
                        float endMask = 1.0 - smoothstep(0.86, 0.99, abs(p.y));
                        shapeMask = (1.0 - smoothstep(0.72, 1.00, dEdge)) * endMask;

                        float midrib = exp(-dEdge * dEdge * 14.0);
                        half3 leafBody = GhibliWindRisesSpringBody();
                        half3 leafTip  = GhibliWindRisesRimTip();
                        baseTint = lerp(leafBody, leafTip, (half)saturate(IN.uv.y * 0.72 + midrib * 0.25));
                        tipTint = leafTip;
                    }

                    clip(shapeMask - 0.02);

                    float brush = GhibliBrushGrain(IN.uv * 4.2 + float2(phase * 7.1, phase * 3.7));
                    // Sunlit translucent subsurface lift when backlit by sun
                    float backlit = pow(max(saturate(dot(-viewDir, sunDir)), 0.0001), 2.4) * dayF * (1.0 - overcast * 0.65);
                    half3 litCol = baseTint * (half3)instColor.rgb * (half)(lerp(0.30, 1.02, dayF) * (0.90 + 0.18 * brush));
                    litCol += lerp(tipTint, sunCol, 0.45h) * (half)(backlit * 0.38);
                    litCol = SoftGouacheHighlightRollOff(litCol);
                    litCol = ApplyGhibliAerialPerspective(litCol, IN.positionWS);

                    half alpha = (half)saturate(shapeMask * distMask * instColor.a * alphaParam);
                    clip(alpha - 0.01h);
                    return half4(litCol, alpha);
                }

                // =========================================================================
                // MODE 1: Curling Gouache Woodsmoke, Craft Steam & Tactile Footstep Dust
                // =========================================================================
                if (mode == 1)
                {
                    float nearFade = smoothstep(0.8, 3.8, camDist);
                    float farFade = 1.0 - smoothstep(260.0, 460.0, camDist);
                    float distMask = nearFade * farFade;
                    clip(distMask - 0.004);

                    float2 p = IN.uv * 2.0 - 1.0;
                    float pLen = length(p);
                    clip(0.99 - pLen);

                    float scrollT = _FreeGuyTime * 0.36;
                    float2 fbmUV = IN.uv * 2.35 + float2(phase * 5.7, -scrollT + phase * 2.3);
                    float fbm = GhibliFbm2D(fbmUV);
                    float brush = GhibliBrushGrain(IN.uv * 3.6 + float2(phase * 3.1, -scrollT * 0.7));

                    // Multi-lobed organic Kazuo Oga puff silhouette (zero circular polka-dot outline)
                    float d0 = length((p - float2(0.00, 0.04)) * float2(1.02, 1.06));
                    float d1 = length((p - float2(-0.26, -0.10)) * float2(1.28, 1.25));
                    float d2 = length((p - float2(0.27, -0.06)) * float2(1.26, 1.22));
                    float d3 = length((p - float2(0.04, 0.24)) * float2(1.32, 1.26));
                    float lobeDist = min(min(d0, d1), min(d2, d3));

                    float warpedR = lobeDist + (fbm - 0.5) * 0.46 + (brush - 0.5) * 0.14;
                    float edgeContain = 1.0 - smoothstep(0.74, 0.99, pLen);
                    float puffMask = (1.0 - smoothstep(0.28, 0.88, warpedR)) * edgeContain;
                    puffMask *= smoothstep(0.16, 0.72, fbm * 0.72 + 0.32 * (1.0 - lobeDist));
                    clip(puffMask - 0.008);

                    // Warm sunlit ivory-cream crown vs cool periwinkle-indigo shadow belly
                    float crownShade = saturate(IN.uv.y * 0.72 + (fbm - 0.5) * 0.36 + 0.14);
                    half3 warmCrown = lerp(GhibliResolveCloudTop(), half3(0.9825h, 0.9331h, 0.8364h), 0.42h);
                    half3 coolBase  = lerp(GhibliResolveCloudUnderside(), half3(0.2716h, 0.3889h, 0.6532h), 0.50h);
                    half3 daySmoke  = lerp(coolBase, warmCrown, (half)crownShade);
                    half3 nightSmoke = lerp(half3(0.0230h, 0.0561h, 0.1643h), half3(0.1483h, 0.2373h, 0.4281h), (half)crownShade);

                    half3 smokeCol = lerp(nightSmoke, daySmoke, (half)smoothstep(0.06, 0.54, dayF));
                    smokeCol *= (half3)instColor.rgb;
                    smokeCol = SoftGouacheHighlightRollOff(smokeCol);
                    smokeCol = ApplyGhibliAerialPerspective(smokeCol, IN.positionWS);

                    half alpha = (half)clamp(puffMask * distMask * instColor.a * alphaParam, 0.0, 0.82);
                    clip(alpha - 0.006h);
                    return half4(smokeCol, alpha);
                }

                // =========================================================================
                // MODE 2: Stylized Gouache Campfire Flame (subMode < 0.5) & Crackling Embers (subMode >= 0.5)
                // =========================================================================
                if (mode == 2)
                {
                    float farFade = 1.0 - smoothstep(220.0, 380.0, camDist);
                    clip(farFade - 0.004);

                    if (subMode < 0.5)
                    {
                        // Procedural animated 3-band Kazuo Oga cel flame (#fff4b8 -> #ff9c38 -> #d9481e)
                        float2 uv = IN.uv;
                        float animT = _FreeGuyTime * 3.4;
                        float warp = GhibliFbm2D(float2(uv.x * 2.5 + phase * 4.1, uv.y * 1.9 - animT));
                        float lick = sin(uv.y * 7.2 - _FreeGuyTime * 11.5 + phase * 6.2831853) * 0.14 * uv.y;

                        float cx = (uv.x - 0.5) * 2.0 + lick + (warp - 0.5) * (0.28 + 0.52 * uv.y);
                        float cy = uv.y;
                        // Wide rounded teardrop base tapering sharply toward dancing tongue tip
                        float halfWidth = saturate(sin(saturate(cy) * 3.14159265) * 0.82 + (1.0 - cy) * 0.42) * (1.0 - smoothstep(0.68, 1.02, cy));
                        float radial = abs(cx) / max(halfWidth, 0.04);
                        float baseClip = smoothstep(0.00, 0.14, cy);
                        float flameField = (1.0 - radial) * baseClip + (warp - 0.5) * 0.24 * cy;

                        float outerMask = smoothstep(0.06, 0.22, flameField);
                        clip(outerMask - 0.02);

                        float midMask  = smoothstep(0.30, 0.48, flameField - cy * 0.14);
                        float coreMask = smoothstep(0.56, 0.74, flameField - cy * 0.30);

                        half3 colOuter = half3(0.7012h, 0.0617h, 0.0091h); // #d9481e cinnabar-vermilion
                        half3 colMid   = half3(1.0000h, 0.3395h, 0.0358h); // #ff9c38 tangerine-amber
                        half3 colCore  = half3(1.0000h, 0.9078h, 0.4884h); // #fff4b8 warm cream-gold

                        half3 celFlame = lerp(colOuter, colMid, (half)midMask);
                        celFlame = lerp(celFlame, colCore, (half)coreMask);

                        // HDR 1.6x boost ONLY on the hot luminous flame core so URP Bloom (threshold 1.02) catches true emissives
                        float flicker = 0.92 + 0.14 * sin(_FreeGuyTime * 14.3 + phase * 19.1);
                        float hdrGain = lerp(0.95, 1.60, coreMask) * flicker;
                        half3 finalFlame = celFlame * (half3)instColor.rgb * (half)hdrGain;

                        half alpha = (half)saturate(outerMask * farFade * instColor.a * alphaParam);
                        return half4(finalFlame, alpha);
                    }
                    else
                    {
                        // Crackling rising campfire embers with HDR bloom sparkle
                        float2 p = IN.uv * 2.0 - 1.0;
                        float r = length(p * float2(1.25, 0.85));
                        clip(0.99 - r);

                        float core = exp(-r * r * 11.0);
                        float halo = pow(max(1.0 - r, 0.0001), 2.2);
                        float twinkle = 0.68 + 0.32 * sin(_FreeGuyTime * 18.0 + phase * 27.3);

                        half3 emberRim  = half3(1.0000h, 0.1971h, 0.0134h); // #ff7a24
                        half3 emberCore = half3(1.0000h, 0.8504h, 0.3494h); // #ffed9e
                        half3 col = lerp(emberRim, emberCore, (half)saturate(core * 1.35)) * (half3)instColor.rgb;
                        col *= (half)((0.85 + 0.75 * core) * 1.35 * twinkle); // HDR > 1.2 at spark core

                        half alpha = (half)saturate((core * 0.92 + halo * 0.42) * farFade * instColor.a * alphaParam);
                        clip(alpha - 0.01h);
                        return half4(col, alpha);
                    }
                }

                // =========================================================================
                // MODE 3: Nocturnal Amber Lantern Halos (subMode < 0.5) & Moths (subMode >= 0.5)
                // =========================================================================
                if (mode == 3)
                {
                    float noct = ResolveNocturnalGlow();
                    clip(noct - 0.01);

                    float farFade = 1.0 - smoothstep(260.0, 480.0, camDist);
                    float2 p = IN.uv * 2.0 - 1.0;
                    float r = length(p);
                    clip(0.992 - r);

                    if (subMode < 0.5)
                    {
                        // Soft radial amber lantern halo — strictly zero quad edges, restrained for clustered porch lanterns
                        float edgeMask = saturate(1.0 - r);
                        float softHalo = pow(max(edgeMask, 0.0001), 3.0);
                        float hotCore  = exp(-r * r * 18.0) * 0.48;
                        float gentlePulse = 0.94 + 0.06 * sin(_FreeGuyTime * 3.1 + phase * 12.7);

                        half3 warmOuter = half3(1.0000h, 0.3995h, 0.0478h); // #ffa840
                        half3 warmCore  = half3(1.0000h, 0.8666h, 0.5233h); // #ffefbe
                        half3 haloCol = lerp(warmOuter, warmCore, (half)hotCore) * (half3)instColor.rgb;
                        float hdrBoost = lerp(0.84, 1.12, hotCore) * gentlePulse;
                        haloCol *= (half)hdrBoost;

                        half alpha = (half)clamp((softHalo * 0.28 + hotCore) * noct * farFade * instColor.a * alphaParam, 0.0, 0.72);
                        clip(alpha - 0.004h);
                        return half4(haloCol, alpha);
                    }
                    else
                    {
                        // Delicate nocturnal moth circling warm lantern
                        float wingWave = 0.65 + 0.35 * sin(_FreeGuyTime * 22.0 + phase * 19.0);
                        float2 wL = (p - float2(-0.32 * wingWave, 0.04)) * float2(1.85, 1.35);
                        float2 wR = (p - float2( 0.32 * wingWave, 0.04)) * float2(1.85, 1.35);
                        float wingMask = 1.0 - smoothstep(0.52, 0.86, min(length(wL), length(wR)));
                        float bodyMask = 1.0 - smoothstep(0.14, 0.26, length(p * float2(2.8, 1.1)));
                        float mothMask = saturate(max(wingMask, bodyMask));
                        clip(mothMask - 0.05);

                        half3 mothCol = half3(0.9825h, 0.8126h, 0.5049h) * (half3)instColor.rgb * 0.92h;
                        half alpha = (half)saturate(mothMask * noct * farFade * instColor.a * alphaParam);
                        return half4(mothCol, alpha);
                    }
                }

                // =========================================================================
                // MODE 4: Valley River Mist Ribbons (subMode < 0.5) & Spillway Spray Droplets (subMode >= 0.5)
                // =========================================================================
                if (mode == 4)
                {
                    if (subMode < 0.5)
                    {
                        // Feathered Valley River Mist Ribbon with mandatory camera near-fade smoothstep(10, 26, camDist)
                        float nearFade = smoothstep(10.0, 26.0, camDist);
                        float farFade  = 1.0 - smoothstep(460.0, 860.0, camDist);
                        float distMask = nearFade * farFade;
                        clip(distMask - 0.003);

                        float2 p = IN.uv * 2.0 - 1.0;
                        // Smooth elliptical feather early-out BEFORE noise taps — zero quad borders
                        float radialX = 1.0 - smoothstep(0.18, 0.98, abs(p.x));
                        float radialY = 1.0 - smoothstep(0.12, 0.98, abs(p.y));
                        float radialMask = radialX * radialY;
                        clip(radialMask - 0.004);

                        float2 windDir = GhibliResolveWindDir();
                        float drift = _FreeGuyTime * (0.045 + 0.05 * GhibliResolveWindStrength());
                        float2 mistUV1 = IN.uv * float2(2.6, 1.6) - windDir * (drift * 1.4) + float2(phase * 4.3, phase * 1.9);
                        float2 mistUV2 = IN.uv * float2(5.2, 3.1) - windDir * (drift * 0.85) - float2(phase * 2.1, 3.7);
                        float fbm = GhibliFbm2D(mistUV1) * 0.65 + GhibliFbm2D(mistUV2) * 0.35;

                        float mistMask = radialMask * smoothstep(0.24, 0.78, fbm * 0.85 + 0.22);
                        clip(mistMask - 0.004);

                        half3 dayMist = lerp(GhibliResolveSkyHorizon(), half3(0.9037h, 0.9651h, 0.9480h), (half)(0.42 + 0.36 * IN.uv.y));
                        half3 nightMist = half3(0.0815h, 0.1989h, 0.3746h) * 0.68h;
                        half3 mistCol = lerp(nightMist, dayMist, (half)smoothstep(0.06, 0.52, dayF)) * (half3)instColor.rgb;
                        mistCol = SoftGouacheHighlightRollOff(mistCol);
                        mistCol = ApplyGhibliAerialPerspective(mistCol, IN.positionWS);

                        half alpha = (half)clamp(mistMask * distMask * instColor.a * alphaParam, 0.0, 0.42);
                        clip(alpha - 0.003h);
                        return half4(mistCol, alpha);
                    }
                    else
                    {
                        // Crisp sunlit spillway ballistic spray droplets
                        float nearFade = smoothstep(1.5, 5.5, camDist);
                        float farFade  = 1.0 - smoothstep(260.0, 440.0, camDist);
                        float distMask = nearFade * farFade;
                        clip(distMask - 0.004);

                        float2 p = IN.uv * 2.0 - 1.0;
                        float r = length(p * float2(1.15, 0.92));
                        clip(0.98 - r);

                        float bead = 1.0 - smoothstep(0.36, 0.92, r);
                        float glint = exp(-length(p - float2(-0.18, 0.22)) * 5.5) * dayF * (1.0 - overcast * 0.65);

                        half3 aquaCore = half3(0.6940h, 0.9331h, 0.9416h); // #d8f7f8
                        half3 foamCrown = half3(0.9480h, 0.9825h, 0.9738h);
                        half3 col = lerp(aquaCore, foamCrown, (half)saturate(bead * 0.65 + glint * 0.45)) * (half3)instColor.rgb;
                        col *= (half)lerp(0.48, 1.0, dayF);
                        col += sunCol * (half)(glint * 0.24);
                        col = SoftGouacheHighlightRollOff(col);
                        col = ApplyGhibliAerialPerspective(col, IN.positionWS);

                        half alpha = (half)clamp(bead * distMask * instColor.a * alphaParam, 0.0, 0.84);
                        clip(alpha - 0.008h);
                        return half4(col, alpha);
                    }
                }

                // =========================================================================
                // MODE 5: Weather Rain Ribbons (subMode < 0.5) & Ground/Water Splash / Tactile Rings (subMode >= 0.5)
                // =========================================================================
                if (subMode < 0.5)
                {
                    // Translucent velocity-stretched rain streak ribbon (works with ParticleSystemRenderer & Instancing)
                    float uDist = abs(IN.uv.x * 2.0 - 1.0);
                    float streakWidth = 1.0 - smoothstep(0.10, 0.95, uDist);
                    float lengthTaper = sin(saturate(IN.uv.y) * 3.14159265);
                    float rainMask = streakWidth * pow(max(lengthTaper, 0.0001), 0.72);
                    clip(rainMask - 0.01);

                    // Respect ParticleSystem vertex color when present; guard unbound zero vertex color on WebGL2
                    float hasVcol = step(0.001, dot(IN.vcol.rgb, IN.vcol.rgb) + IN.vcol.a);
                    float4 vc = lerp(float4(1.0, 1.0, 1.0, 1.0), IN.vcol, hasVcol);

                    half3 rainTint = lerp(GhibliResolveSkyHorizon(), half3(0.7454h, 0.8912h, 0.9480h), 0.58h);
                    rainTint *= (half3)(instColor.rgb * vc.rgb) * (half)lerp(0.38, 0.96, dayF);
                    rainTint = SoftGouacheHighlightRollOff(rainTint);

                    half alpha = (half)clamp(rainMask * instColor.a * vc.a * alphaParam * 0.62, 0.0, 0.68);
                    clip(alpha - 0.006h);
                    return half4(rainTint, alpha);
                }
                else
                {
                    // Concentric expanding splash / water ripple / click-to-walk ground focus ring
                    float nearFade = smoothstep(0.6, 2.2, camDist);
                    float farFade  = 1.0 - smoothstep(140.0, 260.0, camDist);
                    float2 p = IN.uv * 2.0 - 1.0;
                    float r = length(p);
                    clip(0.992 - r);

                    float ringMask;
                    if (extra >= 0.5)
                    {
                        // Click-to-walk warm-ivory/celadon ground focus beacon (outer crisp ring + gentle inner pulse)
                        float pulse = 0.5 + 0.5 * sin(_FreeGuyTime * 5.2 + phase * 6.2831853);
                        float outerR = 0.78 + 0.06 * pulse;
                        float innerR = 0.44 - 0.05 * pulse;
                        float outerRing = 1.0 - smoothstep(0.045, 0.11, abs(r - outerR));
                        float innerRing = (1.0 - smoothstep(0.035, 0.095, abs(r - innerR))) * 0.72;
                        float centerDot = exp(-r * r * 36.0) * 0.55;
                        ringMask = saturate(max(outerRing, max(innerRing, centerDot)));
                    }
                    else
                    {
                        // Concentric expanding raindrop splash / footstep aqua-jade water ripple
                        float prog = saturate(phase);
                        float rPrimary = lerp(0.22, 0.86, prog);
                        float rSecond  = lerp(0.10, 0.58, prog);
                        float wPrimary = lerp(0.095, 0.055, prog);
                        float wSecond  = lerp(0.080, 0.045, prog);

                        float ring1 = 1.0 - smoothstep(wPrimary * 0.45, wPrimary, abs(r - rPrimary));
                        float ring2 = (1.0 - smoothstep(wSecond * 0.45, wSecond, abs(r - rSecond))) * 0.64;
                        float edgeFade = 1.0 - smoothstep(0.84, 0.99, r);
                        ringMask = saturate(max(ring1, ring2)) * edgeFade;
                    }

                    clip(ringMask - 0.01);

                    half3 ringCol = (half3)instColor.rgb * (half)lerp(0.45, 1.02, dayF);
                    ringCol = SoftGouacheHighlightRollOff(ringCol);
                    ringCol = ApplyGhibliAerialPerspective(ringCol, IN.positionWS);

                    half alpha = (half)clamp(ringMask * nearFade * farFade * instColor.a * alphaParam, 0.0, 0.88);
                    clip(alpha - 0.008h);
                    return half4(ringCol, alpha);
                }
            }
            ENDHLSL
        }
    }
}
