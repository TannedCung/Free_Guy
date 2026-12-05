Shader "FreeGuy/GhibliWaterDeepOpaque"
{
    Properties
    {
        _BathymetryFlow ("Bathymetry (R=Res, G=River) & Flow (B,A)", 2D) = "gray" {}
        _WaterNormalGradLUT ("Pre-Baked Water Normal Gradient LUT", 2D) = "gray" {}
        _WaterStaticMasks ("Pre-Baked Water Static Masks (Rapid/Shoal/Calm/Lantern)", 2D) = "black" {}
        _SubmergedPebbleBed ("Pre-Baked Submerged Pebble Bed (RGB=Albedo, A=Sandbar)", 2D) = "gray" {}
        _ShallowColor ("Shallow Turquoise Jade", Color) = (0.349, 0.796, 0.769, 1.0)
        _MidColor ("Mid River Teal", Color) = (0.118, 0.533, 0.596, 1.0)
        _DeepColor ("Deep Reservoir Cobalt-Emerald", Color) = (0.078, 0.325, 0.439, 1.0)
        _FoamColor ("Shoreline Gouache Foam", Color) = (0.980, 0.992, 0.969, 1.0)
        _WorldBounds ("World Width/Depth/OffsetX/OffsetZ", Vector) = (1440, 1120, -720, -560)
        _IsReservoir ("1=Reservoir (R), 0=Tailrace/River (G)", Float) = 1.0
        _WaterLutsReady ("1=Pre-Baked Water LUTs Bound", Float) = 0.0
    }
    SubShader
    {
        // Renders at Geometry+10 BEFORE CoreTerrain (Geometry+20) with ZWrite On so hardware Early-Z
        // rejects 100% of submerged deep-water terrain fragments (~35% of the valley) with zero visual loss!
        Tags { "RenderType"="Opaque" "Queue"="Geometry+10" "RenderPipeline"="UniversalPipeline" }
        ZWrite On
        ZTest LEqual
        Blend Off

        Pass
        {
            Name "WaterDeepOpaqueForward"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex WaterVert
            #pragma fragment WaterFrag
            #define GHIBLI_WATER_DEEP_OPAQUE 1

            #include "Includes/GhibliWaterCommon.hlsl"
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
            #pragma vertex WaterVert
            #pragma fragment WaterDepthFrag
            #define GHIBLI_WATER_DEEP_OPAQUE 1

            #include "Includes/GhibliWaterCommon.hlsl"

            half WaterDepthFrag(WaterVaryings IN) : SV_Target
            {
                return IN.positionCS.z;
            }
            ENDHLSL
        }
    }
}
