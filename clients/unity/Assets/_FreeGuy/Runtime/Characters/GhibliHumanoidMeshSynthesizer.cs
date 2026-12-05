using System;
using System.Collections.Generic;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Characters
{
    /// <summary>
    /// Binds Studio Ghibli humanoid rigs imported from <c>character_ghibli_villager_base.glb</c>
    /// (+ optional modular props from <c>character_headgear_props_pack.glb</c>), wiring all 24+ bones
    /// &amp; attachment sockets to <see cref="CharacterAppearanceBinder"/>, <see cref="CapsuleCollider"/>,
    /// and <see cref="VillagerAnimatorDriver"/> with URP SRP Batcher compatibility.
    /// </summary>
    public static class GhibliHumanoidMeshSynthesizer
    {
        private static readonly Vector3 HipsLocalPos = new Vector3(0f, 0.84f, 0f);
        private static readonly Vector3 SpineLocalPos = new Vector3(0f, 0.06f, 0f);
        private static readonly Vector3 ChestLocalPos = new Vector3(0f, 0.18f, 0f);
        private static readonly Vector3 NeckLocalPos = new Vector3(0f, 0.255f, 0f);
        private static readonly Vector3 HeadLocalPos = new Vector3(0f, 0.036f, 0f);
        private static readonly Vector3 JawLocalPos = new Vector3(0f, 0.042f, 0.040f);
        private static readonly Vector3 EyeLLocalPos = new Vector3(-0.042f, 0.120f, 0.108f);
        private static readonly Vector3 EyeRLocalPos = new Vector3(0.042f, 0.120f, 0.108f);
        private static readonly Vector3 HeadHatSocketPos = new Vector3(0f, 0.230f, 0f);
        private static readonly Vector3 FaceGlassesSocketPos = new Vector3(0f, 0.120f, 0.122f);
        private static readonly Vector3 ScarfTail0Pos = new Vector3(0f, 0.136f, -0.122f);
        private static readonly Vector3 ScarfTail1Pos = new Vector3(0f, -0.13f, -0.012f);
        private static readonly Vector3 BackPackSocketPos = new Vector3(0f, 0.13f, -0.118f);
        private static readonly Vector3 ShoulderLPos = new Vector3(-0.068f, 0.215f, 0f);
        private static readonly Vector3 ShoulderRPos = new Vector3(0.068f, 0.215f, 0f);
        private static readonly Vector3 UpperArmLPos = new Vector3(-0.112f, -0.01f, 0f);
        private static readonly Vector3 UpperArmRPos = new Vector3(0.112f, -0.01f, 0f);
        private static readonly Vector3 LowerArmPos = new Vector3(0f, -0.23f, 0f);
        private static readonly Vector3 HandPos = new Vector3(0f, -0.21f, 0f);
        private static readonly Vector3 HandPropSocketPos = new Vector3(0f, -0.05f, 0.055f);
        private static readonly Vector3 TunicHemFrontPos = new Vector3(0f, 0.04f, 0.088f);
        private static readonly Vector3 TunicHemBackPos = new Vector3(0f, 0.04f, -0.088f);
        private static readonly Vector3 SashTail0Pos = new Vector3(0.115f, 0.03f, -0.088f);
        private static readonly Vector3 SashTail1Pos = new Vector3(0f, -0.14f, -0.01f);
        private static readonly Vector3 UpperLegLPos = new Vector3(-0.095f, 0f, 0f);
        private static readonly Vector3 UpperLegRPos = new Vector3(0.095f, 0f, 0f);
        private static readonly Vector3 LowerLegPos = new Vector3(0f, -0.39f, 0f);
        private static readonly Vector3 FootPos = new Vector3(0f, -0.39f, 0f);
        private static readonly Vector3 ToesPos = new Vector3(0f, -0.045f, 0.09f);

        private static readonly string[] HatPackNodeNames =
        {
            "Hat_NonLa",
            "Hat_DaoTurban",
            "Hat_DaoCrown",
            "Hat_TayIndigoScarf",
            "Hat_HardHat",
            "Hat_SkipperCap"
        };

        private static readonly string[] HandPropPackNodeNames =
        {
            "Prop_NightLantern",
            "Prop_DanTinh",
            "Prop_ForgeHammer",
            "Prop_BambooFishingRod",
            "Prop_TeaPaddle",
            "Prop_WineLadle"
        };

        /// <summary>
        /// Creates or wraps a humanoid root GameObject from an imported <c>character_ghibli_villager_base.glb</c>
        /// hierarchy (plus optional <c>character_headgear_props_pack.glb</c> children) and binds runtime components.
        /// </summary>
        public static GameObject CreateHumanoidRoot(
            string name,
            Material sharedGouacheMat,
            Func<Mesh, string, Mesh> meshAssetSaver = null,
            GameObject existingVillagerGlbInstance = null,
            GameObject existingHeadgearPropsPackInstance = null)
        {
            GameObject root = existingVillagerGlbInstance != null
                ? existingVillagerGlbInstance
                : new GameObject(string.IsNullOrEmpty(name) ? "VillagerHumanoid" : name);
            if (!string.IsNullOrEmpty(name))
            {
                root.name = name;
            }
            PopulateHumanoidVisuals(root, sharedGouacheMat, meshAssetSaver, existingHeadgearPropsPackInstance);
            return root;
        }

        /// <summary>
        /// Binds skeleton bones, attachment sockets, modular M3 headgear/props, <see cref="CapsuleCollider"/>,
        /// <see cref="CharacterAppearanceBinder"/>, and <see cref="VillagerAnimatorDriver"/> onto <paramref name="root"/>.
        /// </summary>
        public static void PopulateHumanoidVisuals(
            GameObject root,
            Material sharedGouacheMat,
            Func<Mesh, string, Mesh> meshAssetSaver = null,
            GameObject existingHeadgearPropsPackInstance = null)
        {
            if (root == null)
            {
                throw new ArgumentNullException(nameof(root));
            }

            if (sharedGouacheMat != null)
            {
                SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(root, sharedGouacheMat);
            }

            Transform EnsureBone(Transform parent, string boneName, Vector3 fallbackLocalPos)
            {
                Transform existing = SharedGlbRigBinder.FindDeepChild(root.transform, boneName);
                if (existing != null)
                {
                    return existing;
                }
                GameObject go = new GameObject(boneName);
                go.transform.SetParent(parent, worldPositionStays: false);
                go.transform.localPosition = fallbackLocalPos;
                go.transform.localRotation = Quaternion.identity;
                go.transform.localScale = Vector3.one;
                return go.transform;
            }

            // 1. Resolve or ensure canonical 24+ skeleton bones & sockets
            Transform hips = EnsureBone(root.transform, "Hips", HipsLocalPos);
            Transform spine = EnsureBone(hips, "Spine", SpineLocalPos);
            Transform chest = EnsureBone(spine, "Chest", ChestLocalPos);
            Transform neck = EnsureBone(chest, "Neck", NeckLocalPos);
            Transform head = EnsureBone(neck, "Head", HeadLocalPos);

            EnsureBone(head, "Jaw", JawLocalPos);
            EnsureBone(head, "EyeL", EyeLLocalPos);
            EnsureBone(head, "EyeR", EyeRLocalPos);

            Transform hatSocket = EnsureBone(head, "HeadHatSocket", HeadHatSocketPos);
            Transform glassesSocket = EnsureBone(head, "FaceGlassesSocket", FaceGlassesSocketPos);
            Transform scarf0 = EnsureBone(head, "HeadscarfTail_0", ScarfTail0Pos);
            EnsureBone(scarf0, "HeadscarfTail_1", ScarfTail1Pos);

            Transform backPackSocket = EnsureBone(chest, "BackPackSocket", BackPackSocketPos);
            Transform ornamentSocket = EnsureBone(chest, "AttireOrnamentSocket", Vector3.zero);

            Transform lSh = EnsureBone(chest, "LeftShoulder", ShoulderLPos);
            Transform lArm = EnsureBone(lSh, "LeftUpperArm", UpperArmLPos);
            Transform lFore = EnsureBone(lArm, "LeftLowerArm", LowerArmPos);
            Transform lHand = EnsureBone(lFore, "LeftHand", HandPos);
            Transform lProp = EnsureBone(lHand, "LeftHandPropSocket", HandPropSocketPos);

            Transform rSh = EnsureBone(chest, "RightShoulder", ShoulderRPos);
            Transform rArm = EnsureBone(rSh, "RightUpperArm", UpperArmRPos);
            Transform rFore = EnsureBone(rArm, "RightLowerArm", LowerArmPos);
            Transform rHand = EnsureBone(rFore, "RightHand", HandPos);
            Transform rProp = EnsureBone(rHand, "RightHandPropSocket", HandPropSocketPos);

            EnsureBone(hips, "TunicHemFront", TunicHemFrontPos);
            EnsureBone(hips, "TunicHemBack", TunicHemBackPos);
            Transform sash0 = EnsureBone(spine, "SashTail_0", SashTail0Pos);
            EnsureBone(sash0, "SashTail_1", SashTail1Pos);

            Transform lLeg = EnsureBone(hips, "LeftUpperLeg", UpperLegLPos);
            Transform lShin = EnsureBone(lLeg, "LeftLowerLeg", LowerLegPos);
            Transform lFoot = EnsureBone(lShin, "LeftFoot", FootPos);
            EnsureBone(lFoot, "LeftToes", ToesPos);

            Transform rLeg = EnsureBone(hips, "RightUpperLeg", UpperLegRPos);
            Transform rShin = EnsureBone(rLeg, "RightLowerLeg", LowerLegPos);
            Transform rFoot = EnsureBone(rShin, "RightFoot", FootPos);
            EnsureBone(rFoot, "RightToes", ToesPos);

            // 2. Mount modular headgear & craft props from character_headgear_props_pack.glb if provided
            if (existingHeadgearPropsPackInstance != null)
            {
                if (sharedGouacheMat != null)
                {
                    SharedGlbRigBinder.ApplyGhibliGlbMaterialToHierarchy(existingHeadgearPropsPackInstance, sharedGouacheMat);
                }

                MountSocketChildren(existingHeadgearPropsPackInstance.transform, hatSocket, HatPackNodeNames);
                MountSocketChildren(existingHeadgearPropsPackInstance.transform, backPackSocket, new[] { "Prop_GuiTeaBasket" });
                MountSocketChildren(existingHeadgearPropsPackInstance.transform, rProp, HandPropPackNodeNames);
            }

            // Default socket children inactive until CharacterAppearanceBinder selects persona's active hat/prop
            SetAllChildrenInactive(hatSocket);
            SetAllChildrenInactive(glassesSocket);
            SetAllChildrenInactive(backPackSocket);
            SetAllChildrenInactive(lProp);
            SetAllChildrenInactive(rProp);

            // 3. Bucket all non-socket body renderers for binder discovery & SRP Batcher setup
            List<Renderer> primaryCloth = new List<Renderer>(10);
            List<Renderer> accentCloth = new List<Renderer>(4);
            List<Renderer> skinRends = new List<Renderer>(5);
            List<Renderer> hairRends = new List<Renderer>(1);
            List<Renderer> trouserRends = new List<Renderer>(4);
            List<Renderer> shoeRends = new List<Renderer>(2);

            Renderer[] allRends = root.GetComponentsInChildren<Renderer>(includeInactive: true);
            for (int i = 0; i < allRends.Length; i++)
            {
                Renderer r = allRends[i];
                if (r == null) continue;
                r.SetPropertyBlock(null);
                if (IsDescendantOf(r.transform, hatSocket)
                    || IsDescendantOf(r.transform, glassesSocket)
                    || IsDescendantOf(r.transform, backPackSocket)
                    || IsDescendantOf(r.transform, ornamentSocket)
                    || IsDescendantOf(r.transform, lProp)
                    || IsDescendantOf(r.transform, rProp))
                {
                    continue;
                }

                string n = r.gameObject.name;
                if (n == "EyeL" || n == "EyeR") continue;
                if (n == "HeadHair" || n.StartsWith("Hair", StringComparison.Ordinal) ||
                    (r.transform.parent != null && r.transform.parent.name == "HeadHair"))
                {
                    hairRends.Add(r);
                }
                else if (n == "LeftFoot" || n == "RightFoot" || n.Contains("Shoe"))
                {
                    shoeRends.Add(r);
                }
                else if (n.Contains("Leg"))
                {
                    trouserRends.Add(r);
                }
                else if (n == "Head" || n == "Neck" || n == "Jaw" || n == "LeftHand" || n == "RightHand")
                {
                    skinRends.Add(r);
                }
                else if (n.StartsWith("Headscarf", StringComparison.Ordinal)
                    || n.StartsWith("Apron", StringComparison.Ordinal)
                    || n.StartsWith("Sash", StringComparison.Ordinal))
                {
                    accentCloth.Add(r);
                }
                else
                {
                    primaryCloth.Add(r);
                }
            }

            // 4. Selection Collider + Appearance Binder + Biomechanical Animator Driver
            CapsuleCollider col = root.GetComponent<CapsuleCollider>();
            if (col == null) col = root.AddComponent<CapsuleCollider>();
            col.center = new Vector3(0f, 0.90f, 0f);
            col.radius = 0.34f;
            col.height = 1.80f;

            CharacterAppearanceBinder binder = root.GetComponent<CharacterAppearanceBinder>();
            if (binder == null) binder = root.AddComponent<CharacterAppearanceBinder>();
            binder.ConfigureRigBindings(
                hips,
                hatSocket,
                glassesSocket,
                lProp,
                rProp,
                backPackSocket,
                ornamentSocket,
                primaryCloth.ToArray(),
                accentCloth.ToArray(),
                skinRends.ToArray(),
                hairRends.ToArray(),
                trouserRends.ToArray(),
                shoeRends.ToArray());

            if (root.GetComponent<VillagerAnimatorDriver>() == null)
            {
                root.AddComponent<VillagerAnimatorDriver>();
            }
        }

        private static void MountSocketChildren(Transform propsPackRoot, Transform targetSocket, string[] nodeNames)
        {
            if (propsPackRoot == null || targetSocket == null || nodeNames == null) return;
            for (int i = 0; i < nodeNames.Length; i++)
            {
                string nodeName = nodeNames[i];
                Transform src = SharedGlbRigBinder.FindDeepChild(propsPackRoot, nodeName);
                if (src == null) continue;
                if (SharedGlbRigBinder.FindDeepChild(targetSocket, nodeName) != null) continue;

                GameObject clone = UnityEngine.Object.Instantiate(src.gameObject, targetSocket, worldPositionStays: false);
                clone.name = nodeName;
                clone.transform.localPosition = Vector3.zero;
                clone.transform.localRotation = Quaternion.identity;
                clone.transform.localScale = Vector3.one;
                clone.SetActive(false);
            }
        }

        private static void SetAllChildrenInactive(Transform socket)
        {
            if (socket == null) return;
            for (int i = 0; i < socket.childCount; i++)
            {
                socket.GetChild(i).gameObject.SetActive(false);
            }
        }

        private static bool IsDescendantOf(Transform t, Transform ancestor)
        {
            if (t == null || ancestor == null) return false;
            Transform cur = t;
            while (cur != null)
            {
                if (cur == ancestor) return true;
                cur = cur.parent;
            }
            return false;
        }
    }
}
