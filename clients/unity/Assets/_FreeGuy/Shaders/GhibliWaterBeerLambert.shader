Shader "FreeGuy/GhibliWaterBeerLambert"
{
    Properties
    {
        _BathymetryFlow ("Bathymetry (R=Res, G=River) & Flow (B,A)", 2D) = "gray" {}
        _WaterNormalGradLUT ("Pre-Baked Water Normal Gradient LUT", 2D) = "gray" {}
        _WaterStaticMasks ("Pre-Baked Water Static Masks (Rapid/Shoal/Calm/Lantern)", 2D) = "black" {}
        _SubmergedPebbleBed ("Pre-Baked Submerged Pebble Bed (RGB=Albedo, A=Sandbar)", 2D) = "gray" {}
        _ShallowColor ("Shallow Crystal Jade", Color) = (0.596, 0.773, 0.635, 0.88)
        _MidColor ("Mid Turquoise-Jade", Color) = (0.290, 0.647, 0.631, 0.95)
        _DeepColor ("Deep Cerulean-Teal", Color) = (0.129, 0.529, 0.584, 0.98)
        _FoamColor ("Pearlescent Contact Foam", Color) = (0.714, 0.906, 0.925, 1.0)
        _WorldBounds ("World Width/Depth/OffsetX/OffsetZ", Vector) = (1440, 1120, -720, -560)
        _IsReservoir ("1=Reservoir (R), 0=Tailrace/River (G)", Float) = 1.0
        _WaterLutsReady ("1=Pre-Baked Water LUTs Bound", Float) = 0.0
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent-10" "RenderPipeline"="UniversalPipeline" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off

        Pass
        {
            Name "WaterForward"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex WaterVert
            #pragma fragment WaterFrag

            #include "Includes/GhibliWaterCommon.hlsl"
            ENDHLSL
        }
    }
}
