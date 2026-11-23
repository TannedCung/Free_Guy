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
    /// Custom glTFast <see cref="IMaterialGenerator"/> that routes every imported .glb node
    /// onto a single shared URP <c>FreeGuy/GhibliGouacheLit</c> atlas material with
    /// <c>_UseVertexColorAlbedo = 0</c> and <c>enableInstancing = false</c> for SRP Batcher efficiency.
    /// </summary>
    public sealed class GhibliGltfMaterialGenerator : IMaterialGenerator
    {
        private static readonly int IdBaseMap = Shader.PropertyToID("_BaseMap");
        private static readonly int IdBaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int IdUseVertexColorAlbedo = Shader.PropertyToID("_UseVertexColorAlbedo");

        private readonly UnityEngine.Material _sharedMaterial;

        public GhibliGltfMaterialGenerator(UnityEngine.Material templateMaterial = null, Texture2D paletteAtlas = null)
        {
            if (templateMaterial != null)
            {
                _sharedMaterial = new UnityEngine.Material(templateMaterial);
            }
            else
            {
                Shader shader = Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit");
                _sharedMaterial = new UnityEngine.Material(shader);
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
            return _sharedMaterial;
        }

        public void SetLogger(ICodeLogger logger)
        {
        }
    }

    /// <summary>
    /// Zero-GC hierarchy lookup and URP SRP Batcher material binding helpers for imported M1/M2/M3 .glb rigs.
    /// </summary>
    public static class SharedGlbRigBinder
    {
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

        /// <summary>
        /// Assigns <paramref name="gouacheMat"/> to every renderer in <paramref name="root"/> (including inactive children),
        /// disables GPU instancing on scene materials, and clears MaterialPropertyBlocks so URP SRP Batcher batches draws.
        /// </summary>
        public static void ApplyGhibliGlbMaterialToHierarchy(GameObject root, UnityEngine.Material gouacheMat)
        {
            if (root == null || gouacheMat == null)
            {
                return;
            }

            gouacheMat.enableInstancing = false;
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
                    int slotCount = existing != null ? existing.Length : 1;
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
