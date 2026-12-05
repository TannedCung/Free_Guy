Shader "Hidden/FreeGuy/StaticShadowDepth"
{
    Properties
    {
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }
        Cull Back
        ZWrite On
        ZTest LEqual
        Blend Off

        Pass
        {
            Name "GhibliStaticShadowDepth"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
            CBUFFER_END

            float4x4 _GhibliStaticShadowClipMatrix;
            float4x4 _GhibliStaticShadowMatrix;

            struct Attributes
            {
                float4 positionOS : POSITION;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float  lightDepth : TEXCOORD0;
            };

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                OUT.positionCS = mul(_GhibliStaticShadowClipMatrix, float4(posWS, 1.0));
                float4 ls = mul(_GhibliStaticShadowMatrix, float4(posWS, 1.0));
                OUT.lightDepth = saturate(ls.z);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                // Pack 16-bit linear light depth into RG of RGBA8_UNorm (100% WebGPU 1.0 core filterable & renderable)
                float d = saturate(IN.lightDepth);
                float scaled = d * 255.0;
                float hi = floor(scaled) * (1.0 / 255.0);
                float lo = frac(scaled);
                return half4((half)hi, (half)lo, 0.0h, 1.0h);
            }
            ENDHLSL
        }
    }
}
