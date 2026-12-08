using System;
using System.Collections.Generic;
using GLTFast;
using GLTFast.Logging;
using GLTFast.Materials;
using GLTFast.Schema;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// Custom glTFast <see cref="IMaterialGenerator"/> supporting two seamless paths:
    /// <list type="bullet">
    ///   <item><b>AAA Embedded PBR path</b> (auto-detected when a glTF material carries real embedded PBR maps:
    ///   BaseColor != KazuoOgaPaletteAtlas, Normal, ORM/MetallicRoughness, Occlusion, Emissive, or MASK cutout):
    ///   generates a URP SRP-Batcher-compatible <c>FreeGuy/GhibliGouacheLit</c> material with <c>_UseAaaPbr = 1</c>
    ///   preserving every baked PBR texture, alpha cutoff, and double-sided flag.</item>
    ///   <item><b>Legacy Palette-Atlas path</b> (non-AAA procedural glTFs using <c>KazuoOgaPaletteAtlas</c>):
    ///   routes all nodes onto a single shared <c>Mat_SharedGlbGouache_Runtime</c> material for SRP Batcher efficiency.</item>
    /// </list>
    /// </summary>
    public sealed class GhibliGltfMaterialGenerator : IMaterialGenerator
    {
        private static readonly int IdBaseMap = Shader.PropertyToID("_BaseMap");
        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdUseVertexColorAlbedo = Shader.PropertyToID("_UseVertexColorAlbedo");

        private readonly UnityEngine.Material _sharedMaterial;
        private readonly Shader _ghibliShader;
        private readonly Texture2D _paletteAtlas;
        private readonly bool _isCharacterOrFauna;

        public GhibliGltfMaterialGenerator(
            UnityEngine.Material templateMaterial = null,
            Texture2D paletteAtlas = null,
            bool isCharacterOrFauna = false)
        {
            _paletteAtlas = paletteAtlas;
            _isCharacterOrFauna = isCharacterOrFauna;
            _ghibliShader = templateMaterial != null && templateMaterial.shader != null
                ? templateMaterial.shader
                : (Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit"));

            if (templateMaterial != null)
            {
                _sharedMaterial = new UnityEngine.Material(templateMaterial);
            }
            else
            {
                _sharedMaterial = new UnityEngine.Material(_ghibliShader);
            }

            _sharedMaterial.name = "Mat_SharedGlbGouache_Runtime";
            if (paletteAtlas != null && _sharedMaterial.HasProperty(IdBaseMap))
            {
                _sharedMaterial.SetTexture(IdBaseMap, paletteAtlas);
            }
            if (_sharedMaterial.HasProperty(IdBaseColor))
            {
                _sharedMaterial.SetColor(IdBaseColor, Color.white);
            }
            if (_sharedMaterial.HasProperty(IdUseVertexColorAlbedo))
            {
                _sharedMaterial.SetFloat(IdUseVertexColorAlbedo, 0.0f);
            }
            _sharedMaterial.enableInstancing = false;
        }

        public UnityEngine.Material SharedMaterial => _sharedMaterial;

        public UnityEngine.Material GetDefaultMaterial(bool pointsSupport = false)
        {
            return _sharedMaterial;
        }

        public UnityEngine.Material GenerateMaterial(
            MaterialBase gltfMaterial,
            IGltfReadable gltf,
            bool pointsSupport = false)
        {
            if (gltfMaterial == null || gltf == null || _ghibliShader == null)
            {
                return _sharedMaterial;
            }

            Texture2D baseTex = ResolveGltfTexture(gltfMaterial.PbrMetallicRoughness?.BaseColorTexture, gltf);
            Texture2D normTex = ResolveGltfTexture(gltfMaterial.NormalTexture, gltf);
            Texture2D ormTex = ResolveGltfTexture(gltfMaterial.PbrMetallicRoughness?.MetallicRoughnessTexture, gltf);
            Texture2D occTex = ResolveGltfTexture(gltfMaterial.OcclusionTexture, gltf);
            Texture2D emTex = ResolveGltfTexture(gltfMaterial.EmissiveTexture, gltf);

            bool hasNonAtlasBase = baseTex != null && baseTex != _paletteAtlas && !SharedGlbRigBinder.IsPaletteAtlasTexture(baseTex);
            bool hasAuxPbr = normTex != null || ormTex != null || occTex != null || emTex != null;
            bool isMask = gltfMaterial.GetAlphaMode() == MaterialBase.AlphaMode.Mask;

            if (!hasNonAtlasBase && !hasAuxPbr && !isMask)
            {
                return _sharedMaterial;
            }

            UnityEngine.Material mat = new UnityEngine.Material(_ghibliShader)
            {
                name = string.IsNullOrEmpty(gltfMaterial.name) ? "Mat_AaaGlbGhibli" : $"Mat_Aaa_{gltfMaterial.name}",
                enableInstancing = false
            };

            Color baseColor = gltfMaterial.PbrMetallicRoughness != null
                ? gltfMaterial.PbrMetallicRoughness.BaseColor.gamma
                : Color.white;
            float metallic = gltfMaterial.PbrMetallicRoughness != null ? gltfMaterial.PbrMetallicRoughness.metallicFactor : 0.0f;
            float roughness = gltfMaterial.PbrMetallicRoughness != null ? gltfMaterial.PbrMetallicRoughness.roughnessFactor : 0.85f;
            float bumpScale = gltfMaterial.NormalTexture != null ? gltfMaterial.NormalTexture.scale : 1.0f;
            float occStrength = gltfMaterial.OcclusionTexture != null ? gltfMaterial.OcclusionTexture.strength : 1.0f;
            Color emissive = gltfMaterial.Emissive;

            bool useAuxUv1 = (gltfMaterial.NormalTexture != null && gltfMaterial.NormalTexture.texCoord > 0)
                || (gltfMaterial.PbrMetallicRoughness?.MetallicRoughnessTexture != null && gltfMaterial.PbrMetallicRoughness.MetallicRoughnessTexture.texCoord > 0)
                || (gltfMaterial.OcclusionTexture != null && gltfMaterial.OcclusionTexture.texCoord > 0);

            SharedGlbRigBinder.PopulateAaaGhibliMaterial(
                mat,
                baseTex,
                baseColor,
                normTex,
                bumpScale,
                ormTex,
                occTex,
                occStrength,
                roughness,
                metallic,
                emTex,
                emissive,
                isMask,
                gltfMaterial.alphaCutoff,
                gltfMaterial.doubleSided,
                _isCharacterOrFauna,
                enableInstancing: false,
                auxUvChannel: useAuxUv1 ? 1.0f : 0.0f);

            return mat;
        }

        private static Texture2D ResolveGltfTexture(TextureInfoBase texInfo, IGltfReadable gltf)
        {
            if (texInfo == null || texInfo.index < 0 || gltf == null)
            {
                return null;
            }
            return gltf.GetTexture(texInfo.index);
        }

        public void SetLogger(ICodeLogger logger)
        {
        }
    }

    /// <summary>
    /// Zero-GC hierarchy lookup and URP SRP Batcher material binding helpers for imported M1/M2/M3 and AAA PBR .glb rigs.
    /// </summary>
    public static class SharedGlbRigBinder
    {
        private static readonly int IdBaseMap = Shader.PropertyToID("_BaseMap");
        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdRoughness = Shader.PropertyToID("_Roughness");
        private static readonly int IdMetallic = Shader.PropertyToID("_Metallic");
        private static readonly int IdUseVertexColorAlbedo = Shader.PropertyToID("_UseVertexColorAlbedo");
        private static readonly int IdCraftMatIdOverride = Shader.PropertyToID("_CraftMatIdOverride");
        private static readonly int IdUseAaaPbr = Shader.PropertyToID("_UseAaaPbr");
        private static readonly int IdBumpMap = Shader.PropertyToID("_BumpMap");
        private static readonly int IdBumpScale = Shader.PropertyToID("_BumpScale");
        private static readonly int IdHasBumpMap = Shader.PropertyToID("_HasBumpMap");
        private static readonly int IdMetallicGlossMap = Shader.PropertyToID("_MetallicGlossMap");
        private static readonly int IdHasOrmMap = Shader.PropertyToID("_HasOrmMap");
        private static readonly int IdOcclusionMap = Shader.PropertyToID("_OcclusionMap");
        private static readonly int IdHasOcclusionMap = Shader.PropertyToID("_HasOcclusionMap");
        private static readonly int IdOcclusionStrength = Shader.PropertyToID("_OcclusionStrength");
        private static readonly int IdEmissionMap = Shader.PropertyToID("_EmissionMap");
        private static readonly int IdEmissionColor = Shader.PropertyToID("_EmissionColor");
        private static readonly int IdHasEmissionMap = Shader.PropertyToID("_HasEmissionMap");
        private static readonly int IdAlphaClip = Shader.PropertyToID("_AlphaClip");
        private static readonly int IdCutoff = Shader.PropertyToID("_Cutoff");
        private static readonly int IdAuxUvChannel = Shader.PropertyToID("_AuxUvChannel");
        private static readonly int IdCull = Shader.PropertyToID("_Cull");

        // glTFast URP ShaderGraph property IDs
        private static readonly int IdGltfBaseColorTex = Shader.PropertyToID("baseColorTexture");
        private static readonly int IdGltfBaseColorFactor = Shader.PropertyToID("baseColorFactor");
        private static readonly int IdGltfNormalTex = Shader.PropertyToID("normalTexture");
        private static readonly int IdGltfNormalScale = Shader.PropertyToID("normalTexture_scale");
        private static readonly int IdGltfNormalTexCoord = Shader.PropertyToID("normalTexture_texCoord");
        private static readonly int IdGltfOrmTex = Shader.PropertyToID("metallicRoughnessTexture");
        private static readonly int IdGltfOrmTexCoord = Shader.PropertyToID("metallicRoughnessTexture_texCoord");
        private static readonly int IdGltfMetallicFactor = Shader.PropertyToID("metallicFactor");
        private static readonly int IdGltfRoughnessFactor = Shader.PropertyToID("roughnessFactor");
        private static readonly int IdGltfOccTex = Shader.PropertyToID("occlusionTexture");
        private static readonly int IdGltfOccTexCoord = Shader.PropertyToID("occlusionTexture_texCoord");
        private static readonly int IdGltfOccStrength = Shader.PropertyToID("occlusionTexture_strength");
        private static readonly int IdGltfEmissiveTex = Shader.PropertyToID("emissiveTexture");
        private static readonly int IdGltfEmissiveFactor = Shader.PropertyToID("emissiveFactor");
        private static readonly int IdGltfAlphaCutoff = Shader.PropertyToID("alphaCutoff");

        private static readonly List<Renderer> s_reusableRenderers = new List<Renderer>(64);

        /// <summary>
        /// Zero-GC recursive DFS lookup for an exact node name under <paramref name="root"/>.
        /// </summary>
        public static Transform FindDeepChild(Transform root, string exactName)
        {
            if (root == null || string.IsNullOrEmpty(exactName))
            {
                return null;
            }
            if (string.Equals(root.name, exactName, StringComparison.Ordinal))
            {
                return root;
            }

            int childCount = root.childCount;
            for (int i = 0; i < childCount; i++)
            {
                Transform found = FindDeepChild(root.GetChild(i), exactName);
                if (found != null)
                {
                    return found;
                }
            }
            return null;
        }

        public static bool IsPaletteAtlasTexture(UnityEngine.Texture tex)
        {
            return tex != null
                && !string.IsNullOrEmpty(tex.name)
                && tex.name.IndexOf("KazuoOgaPaletteAtlas", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        /// <summary>
        /// Returns true if <paramref name="mat"/> carries embedded AAA PBR textures (glTFast or URP Lit
        /// maps distinct from the legacy <c>KazuoOgaPaletteAtlas</c>) or is already an AAA <c>GhibliGouacheLit</c> material.
        /// </summary>
        public static bool IsAaaPbrMaterial(UnityEngine.Material mat)
        {
            if (mat == null)
            {
                return false;
            }

            if (mat.HasProperty(IdUseAaaPbr) && mat.GetFloat(IdUseAaaPbr) > 0.5f)
            {
                return true;
            }

            UnityEngine.Texture baseTex = GetTextureIfPresent(mat, IdGltfBaseColorTex)
                ?? GetTextureIfPresent(mat, IdBaseMap);
            if (baseTex != null && !IsPaletteAtlasTexture(baseTex))
            {
                return true;
            }

            if (GetTextureIfPresent(mat, IdGltfNormalTex) != null
                || GetTextureIfPresent(mat, IdBumpMap) != null
                || GetTextureIfPresent(mat, IdGltfOrmTex) != null
                || GetTextureIfPresent(mat, IdMetallicGlossMap) != null
                || GetTextureIfPresent(mat, IdGltfOccTex) != null
                || GetTextureIfPresent(mat, IdOcclusionMap) != null
                || GetTextureIfPresent(mat, IdGltfEmissiveTex) != null
                || GetTextureIfPresent(mat, IdEmissionMap) != null)
            {
                return true;
            }

            return false;
        }

        /// <summary>
        /// Returns true if any renderer in <paramref name="root"/> carries an AAA PBR material.
        /// Checking at hierarchy level preserves companion untextured slots (e.g. solid cornea/window glow)
        /// alongside textured PBR slots on the same AAA asset.
        /// </summary>
        public static bool IsAaaPbrHierarchy(GameObject root)
        {
            if (root == null)
            {
                return false;
            }

            s_reusableRenderers.Clear();
            try
            {
                root.GetComponentsInChildren(true, s_reusableRenderers);
                for (int i = 0; i < s_reusableRenderers.Count; i++)
                {
                    Renderer r = s_reusableRenderers[i];
                    if (r == null) continue;
                    UnityEngine.Material[] mats = r.sharedMaterials;
                    if (mats == null) continue;
                    for (int m = 0; m < mats.Length; m++)
                    {
                        if (IsAaaPbrMaterial(mats[m]))
                        {
                            return true;
                        }
                    }
                }
                return false;
            }
            finally
            {
                s_reusableRenderers.Clear();
            }
        }

        /// <summary>
        /// Converts a glTFast (<c>glTF-pbrMetallicRoughness</c>) or URP Lit material into a URP SRP-Batcher-compatible
        /// <c>FreeGuy/GhibliGouacheLit</c> material with <c>_UseAaaPbr = 1.0</c>, preserving all embedded PBR maps,
        /// alpha cutout, emissive, and double-sided culling state.
        /// </summary>
        public static UnityEngine.Material ConvertGlbMaterialToAaaGhibli(
            UnityEngine.Material srcMat,
            Shader ghibliShader,
            bool isCharacterOrFauna = false,
            bool enableInstancing = false)
        {
            Shader targetShader = ghibliShader != null
                ? ghibliShader
                : (Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit"));

            if (srcMat == null)
            {
                UnityEngine.Material fallback = new UnityEngine.Material(targetShader)
                {
                    name = "Mat_AaaFallback",
                    enableInstancing = enableInstancing
                };
                PopulateAaaGhibliMaterial(
                    fallback, null, Color.white, null, 1f, null, null, 1f, 0.85f, 0.0f, null, Color.black,
                    alphaClip: false, cutoff: 0.5f, doubleSided: false, isCharacterOrFauna, enableInstancing);
                return fallback;
            }

            // Already an AAA GhibliGouacheLit material -> clone cleanly if instancing/role differs, else reuse!
            if (srcMat.shader == targetShader && srcMat.HasProperty(IdUseAaaPbr) && srcMat.GetFloat(IdUseAaaPbr) > 0.5f)
            {
                if (srcMat.enableInstancing == enableInstancing)
                {
                    return srcMat;
                }
                UnityEngine.Material cloned = new UnityEngine.Material(srcMat)
                {
                    name = enableInstancing ? $"{srcMat.name}_Instanced" : srcMat.name,
                    enableInstancing = enableInstancing
                };
                return cloned;
            }

            UnityEngine.Texture baseTex = GetTextureIfPresent(srcMat, IdGltfBaseColorTex) ?? GetTextureIfPresent(srcMat, IdBaseMap);
            Color baseColor = Color.white;
            if (srcMat.HasProperty(IdGltfBaseColorFactor))
            {
                baseColor = srcMat.GetColor(IdGltfBaseColorFactor);
            }
            else if (srcMat.HasProperty(IdBaseColor))
            {
                baseColor = srcMat.GetColor(IdBaseColor);
            }

            UnityEngine.Texture normTex = GetTextureIfPresent(srcMat, IdGltfNormalTex) ?? GetTextureIfPresent(srcMat, IdBumpMap);
            float bumpScale = 1.0f;
            if (srcMat.HasProperty(IdGltfNormalScale)) bumpScale = srcMat.GetFloat(IdGltfNormalScale);
            else if (srcMat.HasProperty(IdBumpScale)) bumpScale = srcMat.GetFloat(IdBumpScale);

            UnityEngine.Texture ormTex = GetTextureIfPresent(srcMat, IdGltfOrmTex) ?? GetTextureIfPresent(srcMat, IdMetallicGlossMap);
            UnityEngine.Texture occTex = GetTextureIfPresent(srcMat, IdGltfOccTex) ?? GetTextureIfPresent(srcMat, IdOcclusionMap);
            float occStrength = 1.0f;
            if (srcMat.HasProperty(IdGltfOccStrength)) occStrength = srcMat.GetFloat(IdGltfOccStrength);
            else if (srcMat.HasProperty(IdOcclusionStrength)) occStrength = srcMat.GetFloat(IdOcclusionStrength);

            float roughness = 0.85f;
            if (srcMat.HasProperty(IdGltfRoughnessFactor)) roughness = srcMat.GetFloat(IdGltfRoughnessFactor);
            else if (srcMat.HasProperty(IdRoughness)) roughness = srcMat.GetFloat(IdRoughness);

            float metallic = 0.0f;
            if (srcMat.HasProperty(IdGltfMetallicFactor)) metallic = srcMat.GetFloat(IdGltfMetallicFactor);
            else if (srcMat.HasProperty(IdMetallic)) metallic = srcMat.GetFloat(IdMetallic);

            UnityEngine.Texture emTex = GetTextureIfPresent(srcMat, IdGltfEmissiveTex) ?? GetTextureIfPresent(srcMat, IdEmissionMap);
            Color emissive = Color.black;
            if (srcMat.HasProperty(IdGltfEmissiveFactor)) emissive = srcMat.GetColor(IdGltfEmissiveFactor);
            else if (srcMat.HasProperty(IdEmissionColor)) emissive = srcMat.GetColor(IdEmissionColor);

            float cutoff = 0.5f;
            if (srcMat.HasProperty(IdGltfAlphaCutoff)) cutoff = srcMat.GetFloat(IdGltfAlphaCutoff);
            else if (srcMat.HasProperty(IdCutoff)) cutoff = srcMat.GetFloat(IdCutoff);

            bool alphaClip = (srcMat.HasProperty(IdAlphaClip) && srcMat.GetFloat(IdAlphaClip) > 0.5f)
                || srcMat.IsKeywordEnabled("_ALPHATEST_ON")
                || srcMat.renderQueue == (int)RenderQueue.AlphaTest;

            string safeName = string.IsNullOrEmpty(srcMat.name) ? "AaaMat" : srcMat.name;
            bool isAlphaBlendGlass = !alphaClip && (
                srcMat.renderQueue >= (int)RenderQueue.Transparent
                || baseColor.a < 0.85f
                || safeName.IndexOf("Cornea", StringComparison.OrdinalIgnoreCase) >= 0
                || safeName.IndexOf("VisorGlass", StringComparison.OrdinalIgnoreCase) >= 0);

            if (isAlphaBlendGlass)
            {
                Shader urpLit = Shader.Find("Universal Render Pipeline/Lit") ?? targetShader;
                UnityEngine.Material glassDst = new UnityEngine.Material(urpLit)
                {
                    name = $"Mat_AaaGlass_{safeName}",
                    enableInstancing = enableInstancing
                };
                if (glassDst.HasProperty("_Surface")) glassDst.SetFloat("_Surface", 1.0f); // Transparent
                if (glassDst.HasProperty("_Blend")) glassDst.SetFloat("_Blend", 0.0f);     // Alpha
                if (glassDst.HasProperty("_SrcBlend")) glassDst.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
                if (glassDst.HasProperty("_DstBlend")) glassDst.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
                if (glassDst.HasProperty("_ZWrite")) glassDst.SetFloat("_ZWrite", 0.0f);
                if (glassDst.HasProperty("_AlphaClip")) glassDst.SetFloat("_AlphaClip", 0.0f);
                if (glassDst.HasProperty("_Cull")) glassDst.SetFloat("_Cull", (srcMat.HasProperty(IdCull) && srcMat.GetFloat(IdCull) < 0.5f) ? 0.0f : 2.0f);
                if (glassDst.HasProperty(IdBaseColor)) glassDst.SetColor(IdBaseColor, baseColor);
                if (glassDst.HasProperty(IdBaseMap) && baseTex != null) glassDst.SetTexture(IdBaseMap, baseTex);
                if (glassDst.HasProperty("_Smoothness")) glassDst.SetFloat("_Smoothness", Mathf.Clamp01(1.0f - roughness));
                if (glassDst.HasProperty("_Metallic")) glassDst.SetFloat("_Metallic", Mathf.Clamp01(metallic));
                glassDst.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                glassDst.DisableKeyword("_ALPHATEST_ON");
                glassDst.SetOverrideTag("RenderType", "Transparent");
                glassDst.renderQueue = (int)RenderQueue.Transparent;
                return glassDst;
            }

            bool doubleSided = srcMat.HasProperty(IdCull) && srcMat.GetFloat(IdCull) < 0.5f;
            float auxUvChannel = 0.0f;
            if ((srcMat.HasProperty(IdGltfNormalTexCoord) && srcMat.GetFloat(IdGltfNormalTexCoord) > 0.5f)
                || (srcMat.HasProperty(IdGltfOrmTexCoord) && srcMat.GetFloat(IdGltfOrmTexCoord) > 0.5f)
                || (srcMat.HasProperty(IdGltfOccTexCoord) && srcMat.GetFloat(IdGltfOccTexCoord) > 0.5f)
                || (srcMat.HasProperty(IdAuxUvChannel) && srcMat.GetFloat(IdAuxUvChannel) > 0.5f))
            {
                auxUvChannel = 1.0f;
            }

            UnityEngine.Material dst = new UnityEngine.Material(targetShader)
            {
                name = $"Mat_Aaa_{safeName}",
                enableInstancing = enableInstancing
            };

            PopulateAaaGhibliMaterial(
                dst,
                baseTex,
                baseColor,
                normTex,
                bumpScale,
                ormTex,
                occTex,
                occStrength,
                roughness,
                metallic,
                emTex,
                emissive,
                alphaClip,
                cutoff,
                doubleSided,
                isCharacterOrFauna,
                enableInstancing,
                auxUvChannel);

            return dst;
        }

        internal static void PopulateAaaGhibliMaterial(
            UnityEngine.Material dst,
            UnityEngine.Texture baseTex,
            Color baseColor,
            UnityEngine.Texture normTex,
            float bumpScale,
            UnityEngine.Texture ormTex,
            UnityEngine.Texture occTex,
            float occStrength,
            float roughness,
            float metallic,
            UnityEngine.Texture emTex,
            Color emissive,
            bool alphaClip,
            float cutoff,
            bool doubleSided,
            bool isCharacterOrFauna,
            bool enableInstancing,
            float auxUvChannel = 0.0f)
        {
            dst.enableInstancing = enableInstancing;
            if (dst.HasProperty(IdUseAaaPbr)) dst.SetFloat(IdUseAaaPbr, 1.0f);
            if (dst.HasProperty(IdUseVertexColorAlbedo)) dst.SetFloat(IdUseVertexColorAlbedo, 0.0f);
            if (dst.HasProperty(IdBaseMap)) dst.SetTexture(IdBaseMap, baseTex);
            if (dst.HasProperty(IdBaseColor)) dst.SetColor(IdBaseColor, baseColor);

            if (dst.HasProperty(IdBumpMap)) dst.SetTexture(IdBumpMap, normTex);
            if (dst.HasProperty(IdBumpScale)) dst.SetFloat(IdBumpScale, bumpScale);
            if (dst.HasProperty(IdHasBumpMap)) dst.SetFloat(IdHasBumpMap, normTex != null ? 1.0f : 0.0f);

            if (dst.HasProperty(IdMetallicGlossMap)) dst.SetTexture(IdMetallicGlossMap, ormTex);
            if (dst.HasProperty(IdHasOrmMap)) dst.SetFloat(IdHasOrmMap, ormTex != null ? 1.0f : 0.0f);

            bool hasDistinctOcc = occTex != null && occTex != ormTex;
            if (dst.HasProperty(IdOcclusionMap)) dst.SetTexture(IdOcclusionMap, hasDistinctOcc ? occTex : null);
            if (dst.HasProperty(IdHasOcclusionMap)) dst.SetFloat(IdHasOcclusionMap, hasDistinctOcc ? 1.0f : 0.0f);
            if (dst.HasProperty(IdOcclusionStrength)) dst.SetFloat(IdOcclusionStrength, Mathf.Clamp01(occStrength));

            if (dst.HasProperty(IdRoughness)) dst.SetFloat(IdRoughness, Mathf.Clamp01(roughness));
            if (dst.HasProperty(IdMetallic)) dst.SetFloat(IdMetallic, Mathf.Clamp01(metallic));

            if (dst.HasProperty(IdEmissionMap)) dst.SetTexture(IdEmissionMap, emTex);
            if (dst.HasProperty(IdHasEmissionMap)) dst.SetFloat(IdHasEmissionMap, emTex != null ? 1.0f : 0.0f);
            if (dst.HasProperty(IdEmissionColor))
            {
                // If an emissive texture exists with zero factor, default to white so the map stays visible
                bool hasEmFactor = emissive.r > 0.001f || emissive.g > 0.001f || emissive.b > 0.001f;
                dst.SetColor(IdEmissionColor, (emTex != null && !hasEmFactor) ? Color.white : emissive);
            }

            if (dst.HasProperty(IdAlphaClip)) dst.SetFloat(IdAlphaClip, alphaClip ? 1.0f : 0.0f);
            if (dst.HasProperty(IdCutoff)) dst.SetFloat(IdCutoff, Mathf.Clamp(cutoff, 0.01f, 0.99f));
            if (dst.HasProperty(IdAuxUvChannel)) dst.SetFloat(IdAuxUvChannel, auxUvChannel);
            if (dst.HasProperty(IdCull)) dst.SetFloat(IdCull, doubleSided ? (float)CullMode.Off : (float)CullMode.Back);
            if (dst.HasProperty(IdCraftMatIdOverride)) dst.SetFloat(IdCraftMatIdOverride, isCharacterOrFauna ? 0.90f : -1.0f);

            if (alphaClip)
            {
                dst.SetOverrideTag("RenderType", "TransparentCutout");
                dst.renderQueue = (int)RenderQueue.AlphaTest;
            }
            else
            {
                dst.SetOverrideTag("RenderType", "Opaque");
                dst.renderQueue = (int)RenderQueue.Geometry;
            }
        }

        private static UnityEngine.Texture GetTextureIfPresent(UnityEngine.Material mat, int propId)
        {
            return mat != null && mat.HasProperty(propId) ? mat.GetTexture(propId) : null;
        }

        /// <summary>
        /// Binds URP SRP-Batcher-compatible <c>FreeGuy/GhibliGouacheLit</c> materials to every renderer in
        /// <paramref name="root"/>. Automatically preserves and converts embedded AAA PBR textures when detected,
        /// while falling back to <paramref name="gouacheMat"/> for legacy palette-atlas GLBs.
        /// </summary>
        public static void ApplyGhibliGlbMaterialToHierarchy(GameObject root, UnityEngine.Material gouacheMat)
        {
            ApplyGhibliGlbMaterialToHierarchy(root, gouacheMat, isCharacterOrFauna: false, materialAssetSaver: null);
        }

        /// <summary>
        /// Extended hierarchy binder supporting AAA PBR preservation, character/fauna shading role tagging,
        /// and build-time <see cref="UnityEngine.Material"/> asset persistence.
        /// </summary>
        public static void ApplyGhibliGlbMaterialToHierarchy(
            GameObject root,
            UnityEngine.Material gouacheMat,
            bool isCharacterOrFauna,
            Func<UnityEngine.Material, string, UnityEngine.Material> materialAssetSaver = null)
        {
            if (root == null)
            {
                return;
            }

            bool isAaa = IsAaaPbrHierarchy(root);
            if (!isAaa && gouacheMat == null)
            {
                return;
            }

            Shader ghibliShader = gouacheMat != null && gouacheMat.shader != null
                ? gouacheMat.shader
                : (Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit"));

            if (gouacheMat != null)
            {
                gouacheMat.enableInstancing = false;
            }

            Dictionary<UnityEngine.Material, UnityEngine.Material> convertedCache = isAaa
                ? new Dictionary<UnityEngine.Material, UnityEngine.Material>(16)
                : null;
            int matIdx = 0;

            s_reusableRenderers.Clear();
            try
            {
                root.GetComponentsInChildren(true, s_reusableRenderers);
                for (int i = 0; i < s_reusableRenderers.Count; i++)
                {
                    Renderer r = s_reusableRenderers[i];
                    if (r == null)
                    {
                        continue;
                    }

                    UnityEngine.Material[] existing = r.sharedMaterials;
                    int slotCount = existing != null && existing.Length > 0 ? existing.Length : 1;

                    if (!isAaa)
                    {
                        if (slotCount <= 1)
                        {
                            r.sharedMaterial = gouacheMat;
                        }
                        else
                        {
                            UnityEngine.Material[] slots = new UnityEngine.Material[slotCount];
                            for (int m = 0; m < slotCount; m++)
                            {
                                slots[m] = gouacheMat;
                            }
                            r.sharedMaterials = slots;
                        }
                    }
                    else
                    {
                        UnityEngine.Material[] slots = new UnityEngine.Material[slotCount];
                        for (int m = 0; m < slotCount; m++)
                        {
                            UnityEngine.Material src = (existing != null && m < existing.Length) ? existing[m] : null;
                            if (src == null)
                            {
                                slots[m] = gouacheMat;
                                continue;
                            }

                            if (!convertedCache.TryGetValue(src, out UnityEngine.Material converted))
                            {
                                converted = ConvertGlbMaterialToAaaGhibli(
                                    src,
                                    ghibliShader,
                                    isCharacterOrFauna,
                                    enableInstancing: false);
                                if (materialAssetSaver != null && converted != null && converted != src)
                                {
                                    string token = string.IsNullOrEmpty(src.name) ? $"Slot{matIdx}" : src.name;
                                    converted = materialAssetSaver(converted, $"{matIdx++}_{token}");
                                }
                                convertedCache[src] = converted;
                            }
                            slots[m] = converted;
                        }
                        r.sharedMaterials = slots;
                    }

                    r.SetPropertyBlock(null);
                }
            }
            finally
            {
                s_reusableRenderers.Clear();
            }
        }
    }
}
