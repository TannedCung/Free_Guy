using System;
using System.Collections.Generic;
using UnityEngine;

namespace FreeGuy.Characters
{
    /// <summary>
    /// Procedural Studio Ghibli / Miyazaki / Nintendo-style organic humanoid mesh synthesizer.
    /// Replaces rigid box/cylinder placeholders with smooth-normal sculpted oval faces, warm rosy cheeks,
    /// button noses, dark expressive oval irises with dual crisp white catchlights, arched eyebrows,
    /// gentle smiles, sculpted hair/chignon buns, tapered tunics, curved 5-panel Áo chàm skirt hems,
    /// organic joint-bridged limbs, mitten hands with opposable thumbs, and grounded rounded shoes.
    ///
    /// Usable both at Editor import time (via FreeGuyRegionImporter with optional meshAssetSaver)
    /// and at runtime with zero external asset dependencies.
    /// </summary>
    public static class GhibliHumanoidMeshSynthesizer
    {
        // Canonical 24+ bone local coordinates (cozy ~1:5.6 Miyazaki head-to-body canon, 55% shorter nestled neck)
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

        // Cozy Miyazaki oval head cranium parameters in Head-local space ((0,0,0) = skull base nestled into collar)
        private const float HeadCenterY = 0.118f;
        private const float HeadCenterZ = 0.004f;
        private const float HeadRadiusX = 0.115f;
        private const float HeadRadiusY = 0.120f;
        private const float HeadRadiusZ = 0.112f;

        // Neutral & warm peachy-cream sRGB tint carriers (multiplied by MaterialPropertyBlock _BaseColor)
        // Note: alpha is kept strictly >= 240 so GhibliGouacheLit never triggers nightGlow or muddy AO!
        private static readonly Color32 TintPure = new Color32(253, 251, 248, 255);
        private static readonly Color32 TintWarmLift = new Color32(255, 254, 251, 255);
        private static readonly Color32 TintSoftShade = new Color32(234, 230, 226, 250);
        private static readonly Color32 TintSelvedge = new Color32(216, 226, 240, 252);
        private static readonly Color32 TintSkinBase = new Color32(255, 249, 241, 255);
        private static readonly Color32 TintSkinCheekBlush = new Color32(255, 158, 146, 255);
        private static readonly Color32 TintSkinShadow = new Color32(244, 206, 188, 254);
        private static readonly Color32 TintSkinSmileLip = new Color32(222, 132, 124, 255);
        private static readonly Color32 TintSkinLowerLip = new Color32(234, 152, 142, 255);
        private static readonly Color32 TintSoleWelt = new Color32(168, 156, 146, 244);

        // Untinted expressive eye & standalone portrait sRGB pigments
        private static readonly Color32 EyeScleraIvory = new Color32(252, 248, 240, 255);
        private static readonly Color32 EyeIrisUpper = new Color32(42, 27, 20, 255);
        private static readonly Color32 EyeIrisLower = new Color32(94, 60, 40, 255);
        private static readonly Color32 EyePupilCore = new Color32(18, 14, 16, 255);
        private static readonly Color32 EyeCatchlightWhite = new Color32(255, 255, 255, 255);
        private static readonly Color32 EyeLashEspresso = new Color32(34, 24, 22, 255);
        private static readonly Color32 EyeCreaseWarm = new Color32(138, 92, 78, 255);
        private static readonly Color32 TintToggleBud = new Color32(255, 246, 214, 254);
        private static readonly Color32 StandaloneSkinPeach = new Color32(245, 204, 172, 255);
        private static readonly Color32 StandaloneHairEspresso = new Color32(32, 27, 24, 255);

        /// <summary>
        /// Convenience factory that allocates a new humanoid root GameObject and populates all 24+ bones,
        /// organic Studio Ghibli visual meshes, collider, CharacterAppearanceBinder, and VillagerAnimatorDriver.
        /// </summary>
        public static GameObject CreateHumanoidRoot(
            string name,
            Material sharedGouacheMat,
            Func<Mesh, string, Mesh> meshAssetSaver = null)
        {
            GameObject root = new GameObject(string.IsNullOrEmpty(name) ? "VillagerHumanoid" : name);
            PopulateHumanoidVisuals(root, sharedGouacheMat, meshAssetSaver);
            return root;
        }

        /// <summary>
        /// Attaches sculpted Studio Ghibli body-part meshes, sockets, CapsuleCollider, CharacterAppearanceBinder
        /// renderer arrays, and VillagerAnimatorDriver onto <paramref name="root"/>.
        /// When called from FreeGuyRegionImporter, pass <c>SaveGeneratedMesh</c> as <paramref name="meshAssetSaver"/>
        /// so every procedural Mesh is persisted as a sub-asset/asset before PrefabUtility.SaveAsPrefabAsset.
        /// </summary>
        public static void PopulateHumanoidVisuals(
            GameObject root,
            Material sharedGouacheMat,
            Func<Mesh, string, Mesh> meshAssetSaver = null)
        {
            if (root == null)
            {
                throw new ArgumentNullException(nameof(root));
            }

            Material mat = sharedGouacheMat != null ? sharedGouacheMat : CreateFallbackGouacheMaterial();
            Mesh SaveIfProvided(Mesh m, string assetName) => meshAssetSaver != null ? meshAssetSaver(m, assetName) : m;

            Mesh hipsMesh = SaveIfProvided(BuildPelvisHipsMesh(), "HumanoidHips_Mesh");
            Mesh spineMesh = SaveIfProvided(BuildTorsoTunicMesh(), "HumanoidSpine_Mesh");
            Mesh chestMesh = SaveIfProvided(BuildChestMesh(), "HumanoidChest_Mesh");
            Mesh neckMesh = SaveIfProvided(BuildNeckMesh(), "HumanoidNeck_Mesh");
            Mesh headCraniumMesh = SaveIfProvided(BuildGhibliHeadMesh(includeEyesBrowsAndHair: false), "HumanoidHead_Mesh");
            Mesh jawMesh = SaveIfProvided(BuildGhibliJawLipMesh(), "HumanoidJaw_Mesh");
            Mesh eyeLMesh = SaveIfProvided(BuildGhibliEyeMesh(isLeft: true), "HumanoidEyeL_Mesh");
            Mesh eyeRMesh = SaveIfProvided(BuildGhibliEyeMesh(isLeft: false), "HumanoidEyeR_Mesh");
            Mesh hairMesh = SaveIfProvided(BuildGhibliHairAndBrowsMesh(), "HumanoidHairBrows_Mesh");

            Mesh uArmMesh = SaveIfProvided(
                BuildLimbSegmentMesh("HumanoidUpperArm_Mesh", 0.23f, 0.064f, 0.056f, 0.052f, 0.96f, flaredCuff: false, baseColor: null, overlapJointCuff: true),
                "HumanoidUpperArm_Mesh");
            Mesh lArmMesh = SaveIfProvided(
                BuildLimbSegmentMesh("HumanoidLowerArm_Mesh", 0.21f, 0.047f, 0.048f, 0.058f, 0.96f, flaredCuff: true, baseColor: null, overlapJointCuff: false),
                "HumanoidLowerArm_Mesh");
            Mesh handLMesh = SaveIfProvided(BuildHandMesh(isLeft: true), "HumanoidHandL_Mesh");
            Mesh handRMesh = SaveIfProvided(BuildHandMesh(isLeft: false), "HumanoidHandR_Mesh");

            Mesh hemFrontMesh = SaveIfProvided(BuildTunicSkirtHemMesh(isFront: true), "HumanoidTunicHemFront_Mesh");
            Mesh hemBackMesh = SaveIfProvided(BuildTunicSkirtHemMesh(isFront: false), "HumanoidTunicHemBack_Mesh");
            Mesh sash0Mesh = SaveIfProvided(BuildRibbonTailMesh("HumanoidSashTail0_Mesh", 0.145f, 0.062f, 0.050f, isTerminalTip: false), "HumanoidSashTail0_Mesh");
            Mesh sash1Mesh = SaveIfProvided(BuildRibbonTailMesh("HumanoidSashTail1_Mesh", 0.155f, 0.050f, 0.032f, isTerminalTip: true), "HumanoidSashTail1_Mesh");
            Mesh scarf0Mesh = SaveIfProvided(BuildRibbonTailMesh("HumanoidScarfTail0_Mesh", 0.135f, 0.056f, 0.045f, isTerminalTip: false), "HumanoidScarfTail0_Mesh");
            Mesh scarf1Mesh = SaveIfProvided(BuildRibbonTailMesh("HumanoidScarfTail1_Mesh", 0.145f, 0.045f, 0.028f, isTerminalTip: true), "HumanoidScarfTail1_Mesh");

            Mesh uLegMesh = SaveIfProvided(
                BuildLimbSegmentMesh("HumanoidUpperLeg_Mesh", 0.39f, 0.080f, 0.071f, 0.061f, 0.96f, flaredCuff: false, baseColor: null, overlapJointCuff: true),
                "HumanoidUpperLeg_Mesh");
            Mesh lLegMesh = SaveIfProvided(
                BuildLimbSegmentMesh("HumanoidLowerLeg_Mesh", 0.385f, 0.056f, 0.061f, 0.065f, 0.96f, flaredCuff: true, baseColor: null, overlapJointCuff: false),
                "HumanoidLowerLeg_Mesh");
            Mesh shoeLMesh = SaveIfProvided(BuildShoeMesh(isLeft: true), "HumanoidShoeL_Mesh");
            Mesh shoeRMesh = SaveIfProvided(BuildShoeMesh(isLeft: false), "HumanoidShoeR_Mesh");

            List<Renderer> primaryCloth = new List<Renderer>(10);
            List<Renderer> accentCloth = new List<Renderer>(4);
            List<Renderer> skinRends = new List<Renderer>(5);
            List<Renderer> hairRends = new List<Renderer>(1);
            List<Renderer> trouserRends = new List<Renderer>(4);
            List<Renderer> shoeRends = new List<Renderer>(2);

            Transform EnsureBone(Transform parent, string boneName, Vector3 localPos, Mesh mesh = null, List<Renderer> bucket = null)
            {
                Transform existing = FindDirectChild(parent, boneName);
                GameObject go;
                if (existing != null)
                {
                    go = existing.gameObject;
                }
                else
                {
                    go = new GameObject(boneName);
                    go.transform.SetParent(parent, worldPositionStays: false);
                    go.transform.localPosition = localPos;
                    go.transform.localRotation = Quaternion.identity;
                    go.transform.localScale = Vector3.one;
                }

                if (mesh != null)
                {
                    MeshFilter mf = go.GetComponent<MeshFilter>();
                    if (mf == null) mf = go.AddComponent<MeshFilter>();
                    mf.sharedMesh = mesh;

                    MeshRenderer mr = go.GetComponent<MeshRenderer>();
                    if (mr == null) mr = go.AddComponent<MeshRenderer>();
                    mr.sharedMaterial = mat;
                    bucket?.Add(mr);
                }
                return go.transform;
            }

            // 1. Axial Spine -> Neck -> Sculpted Head & Facial Nodes
            Transform hips = EnsureBone(root.transform, "Hips", HipsLocalPos, hipsMesh, primaryCloth);
            Transform spine = EnsureBone(hips, "Spine", SpineLocalPos, spineMesh, primaryCloth);
            Transform chest = EnsureBone(spine, "Chest", ChestLocalPos, chestMesh, primaryCloth);
            Transform neck = EnsureBone(chest, "Neck", NeckLocalPos, neckMesh, skinRends);
            Transform head = EnsureBone(neck, "Head", HeadLocalPos, headCraniumMesh, skinRends);

            EnsureBone(head, "Jaw", JawLocalPos, jawMesh, skinRends);
            // If existing bones were pre-created, ensure Neck & Head rest positions use the cozy Miyazaki neck height
            neck.localPosition = NeckLocalPos;
            head.localPosition = HeadLocalPos;
            // preserving 100% crisp pure-white dual catchlight dots & warm ivory sclera!
            EnsureBone(head, "EyeL", EyeLLocalPos, eyeLMesh, null);
            EnsureBone(head, "EyeR", EyeRLocalPos, eyeRMesh, null);
            EnsureBone(head, "HeadHair", Vector3.zero, hairMesh, hairRends);

            Transform hatSocket = EnsureBone(head, "HeadHatSocket", HeadHatSocketPos);
            Transform glassesSocket = EnsureBone(head, "FaceGlassesSocket", FaceGlassesSocketPos);
            Transform scarf0 = EnsureBone(head, "HeadscarfTail_0", ScarfTail0Pos, scarf0Mesh, accentCloth);
            EnsureBone(scarf0, "HeadscarfTail_1", ScarfTail1Pos, scarf1Mesh, accentCloth);

            // 2. Torso Attachments & Bilateral Articulated Arms + Mitten Hands
            Transform backPackSocket = EnsureBone(chest, "BackPackSocket", BackPackSocketPos);
            Transform ornamentSocket = EnsureBone(chest, "AttireOrnamentSocket", Vector3.zero);

            Transform lSh = EnsureBone(chest, "LeftShoulder", ShoulderLPos);
            Transform lArm = EnsureBone(lSh, "LeftUpperArm", UpperArmLPos, uArmMesh, primaryCloth);
            Transform lFore = EnsureBone(lArm, "LeftLowerArm", LowerArmPos, lArmMesh, primaryCloth);
            Transform lHand = EnsureBone(lFore, "LeftHand", HandPos, handLMesh, skinRends);
            Transform lProp = EnsureBone(lHand, "LeftHandPropSocket", HandPropSocketPos);

            Transform rSh = EnsureBone(chest, "RightShoulder", ShoulderRPos);
            Transform rArm = EnsureBone(rSh, "RightUpperArm", UpperArmRPos, uArmMesh, primaryCloth);
            Transform rFore = EnsureBone(rArm, "RightLowerArm", LowerArmPos, lArmMesh, primaryCloth);
            Transform rHand = EnsureBone(rFore, "RightHand", HandPos, handRMesh, skinRends);
            Transform rProp = EnsureBone(rHand, "RightHandPropSocket", HandPropSocketPos);

            // 3. Secondary Split Áo Chàm Skirt Hems & Trailing Sash Ribbons
            EnsureBone(hips, "TunicHemFront", TunicHemFrontPos, hemFrontMesh, primaryCloth);
            EnsureBone(hips, "TunicHemBack", TunicHemBackPos, hemBackMesh, primaryCloth);
            Transform sash0 = EnsureBone(spine, "SashTail_0", SashTail0Pos, sash0Mesh, accentCloth);
            EnsureBone(sash0, "SashTail_1", SashTail1Pos, sash1Mesh, accentCloth);

            // 4. Bilateral Legs & Grounded Rounded Ghibli Shoes (sole flush at y = 0.000m)
            Transform lLeg = EnsureBone(hips, "LeftUpperLeg", UpperLegLPos, uLegMesh, trouserRends);
            Transform lShin = EnsureBone(lLeg, "LeftLowerLeg", LowerLegPos, lLegMesh, trouserRends);
            Transform lFoot = EnsureBone(lShin, "LeftFoot", FootPos, shoeLMesh, shoeRends);
            EnsureBone(lFoot, "LeftToes", ToesPos);

            Transform rLeg = EnsureBone(hips, "RightUpperLeg", UpperLegRPos, uLegMesh, trouserRends);
            Transform rShin = EnsureBone(rLeg, "RightLowerLeg", LowerLegPos, lLegMesh, trouserRends);
            Transform rFoot = EnsureBone(rShin, "RightFoot", FootPos, shoeRMesh, shoeRends);
            EnsureBone(rFoot, "RightToes", ToesPos);

            // 5. Selection Collider + Appearance Binder + Biomechanical Animator Driver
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

        // =====================================================================
        // 1. Sculpted Studio Ghibli Head, Eyes (Dual Catchlights), Hair & Smile
        // =====================================================================

        /// <summary>
        /// Builds the sculpted Studio Ghibli oval cranium, warm rosy cheeks, button nose, cupped ears,
        /// and gentle curved smile. When <paramref name="includeEyesBrowsAndHair"/> is true (default for
        /// standalone previews), also bakes the expressive oval irises, dual white catchlight dots,
        /// arched eyebrows, and sculpted hair/bun into a single self-contained mesh.
        /// When false (used by PopulateHumanoidVisuals), eyes and hair attach onto EyeL/EyeR/HeadHair
        /// so SkinColor MaterialPropertyBlock tinting never dims the crisp white eye catchlights.
        /// </summary>
        public static Mesh BuildGhibliHeadMesh(bool includeEyesBrowsAndHair = true)
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(1280);
            Color32 baseSkin = includeEyesBrowsAndHair ? StandaloneSkinPeach : TintSkinBase;
            Color32 blushSkin = includeEyesBrowsAndHair ? new Color32(238, 140, 130, 255) : TintSkinCheekBlush;
            Color32 shadowSkin = includeEyesBrowsAndHair ? new Color32(218, 174, 146, 252) : TintSkinShadow;
            Color32 smileLip = includeEyesBrowsAndHair ? new Color32(204, 116, 108, 255) : TintSkinSmileLip;

            // A. Smooth rounded Miyazaki cranium with zygomatic cheek fullness, orbital sockets & heart chin
            AppendCraniumEllipsoid(buf, baseSkin, blushSkin, shadowSkin);

            // B. Sculpted Miyazaki button/bridge nose + delicate under-tip cel shadow
            AppendButtonNose(buf, baseSkin, shadowSkin);

            // C. Left & right cupped Ghibli ears + warm inner concha hollow
            AppendSculptedEar(buf, sideSign: -1f, baseSkin, shadowSkin);
            AppendSculptedEar(buf, sideSign: 1f, baseSkin, shadowSkin);

            // D. Gentle curved upper gouache smile arc locked to exact cranium surface
            Vector3[] smilePts = new Vector3[5];
            for (int i = 0; i < 5; i++)
            {
                float t = (i / 4f) * 2f - 1f; // -1..+1
                float sx = t * 0.022f;
                float smileLift = (t * t) * 0.0052f;
                float sy = 0.065f + smileLift;
                float sz = SampleCraniumFrontZ(sx, sy) + 0.0022f;
                smilePts[i] = new Vector3(sx, sy, sz);
            }
            buf.AppendSmoothTube(smilePts, 0.0024f, 0.0018f, 6, smileLip, smileLip);

            if (includeEyesBrowsAndHair)
            {
                AppendEyeLayers(buf, EyeLLocalPos, isLeft: true);
                AppendEyeLayers(buf, EyeRLocalPos, isLeft: false);
                AppendLowerJawLip(buf, Vector3.zero, new Color32(218, 130, 122, 255));
                AppendHairCapBrowsAndBun(buf, StandaloneHairEspresso, new Color32(22, 18, 16, 255));
            }

            return buf.ToMesh(includeEyesBrowsAndHair ? "GhibliHeadComplete_Mesh" : "HumanoidHead_Mesh");
        }

        /// <summary>
        /// Builds a layered 3D Studio Ghibli eye mesh in EyeL/EyeR local space:
        /// warm ivory sclera, rich dark-espresso/chestnut oval iris, deep velvet pupil,
        /// curved upper eyelash wing, and DUAL crisp pure-white Miyazaki catchlight dots.
        /// </summary>
        public static Mesh BuildGhibliEyeMesh(bool isLeft)
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(320);
            AppendEyeLayers(buf, Vector3.zero, isLeft);
            return buf.ToMesh(isLeft ? "HumanoidEyeL_Mesh" : "HumanoidEyeR_Mesh");
        }

        /// <summary>
        /// Builds the sculpted Ghibli hair dome, parted forehead bangs, temple sideburn locks,
        /// back chignon bun (búi tóc), and warm arched 3D eyebrows (tintable via HairColor).
        /// </summary>
        public static Mesh BuildGhibliHairAndBrowsMesh()
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(512);
            AppendHairCapBrowsAndBun(buf, TintWarmLift, TintSoftShade);
            return buf.ToMesh("HumanoidHairBrows_Mesh");
        }

        /// <summary>
        /// Builds the articulated lower lip cushion mounted on the Jaw bone for speech &amp; Hát Then singing.
        /// </summary>
        public static Mesh BuildGhibliJawLipMesh()
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(96);
            AppendLowerJawLip(buf, -JawLocalPos, TintSkinLowerLip);
            return buf.ToMesh("HumanoidJaw_Mesh");
        }

        // =====================================================================
        // 2. Rounded Tapered Torso, Áo Chàm Skirt Hems, Limbs, Hands & Shoes
        // =====================================================================

        public static Mesh BuildPelvisHipsMesh()
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(384);
            // Continuous draped Áo chàm hip-to-waist yoke (matched r = 0.142f, scaleZ = 0.74f -> zero waist ball seam!)
            Vector2[] profile =
            {
                new Vector2(0.001f, -0.078f),
                new Vector2(0.106f, -0.064f),
                new Vector2(0.138f, -0.022f),
                new Vector2(0.144f,  0.026f),
                new Vector2(0.142f,  0.068f),
                new Vector2(0.139f,  0.094f),
                new Vector2(0.001f,  0.100f)
            };
            buf.AppendEllipticalLatheY(Vector3.zero, profile, 16, scaleZ: 0.74f, TintSoftShade, TintPure);

            // Sculpted multi-fold woven Tày/Dao waist sash (thắt lưng thổ cẩm) + gathered side-back knot at SashTail_0
            Vector2[] sashBand =
            {
                new Vector2(0.142f, 0.028f),
                new Vector2(0.149f, 0.044f),
                new Vector2(0.150f, 0.066f),
                new Vector2(0.148f, 0.082f),
                new Vector2(0.140f, 0.092f)
            };
            buf.AppendEllipticalLatheY(Vector3.zero, sashBand, 16, scaleZ: 0.745f, TintSelvedge, TintWarmLift);
            buf.AppendRotatedEllipsoid(
                new Vector3(0.114f, 0.062f, -0.084f),
                new Vector3(0.028f, 0.024f, 0.022f),
                Quaternion.Euler(8f, 34f, -12f),
                6,
                10,
                TintWarmLift,
                TintSelvedge);
            return buf.ToMesh("HumanoidHips_Mesh");
        }

        public static Mesh BuildTorsoTunicMesh()
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(320);
            // Continuous draped Áo chàm waist-to-ribcage tunic overlap bridging Hips -> Spine -> Chest seamlessly!
            Vector2[] profile =
            {
                new Vector2(0.001f, -0.074f),
                new Vector2(0.140f, -0.062f),
                new Vector2(0.143f, -0.018f),
                new Vector2(0.138f,  0.036f),
                new Vector2(0.136f,  0.095f),
                new Vector2(0.141f,  0.178f),
                new Vector2(0.139f,  0.208f),
                new Vector2(0.001f,  0.216f)
            };
            buf.AppendEllipticalLatheY(Vector3.zero, profile, 16, scaleZ: 0.74f, TintSoftShade, TintPure);
            return buf.ToMesh("HumanoidSpine_Mesh");
        }

        public static Mesh BuildChestMesh()
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(768);
            // Continuous lower tunic overlap (-0.068m) + cozy rounded Miyazaki ribcage & shoulders
            Vector2[] profile =
            {
                new Vector2(0.001f, -0.068f),
                new Vector2(0.139f, -0.054f),
                new Vector2(0.142f, -0.012f),
                new Vector2(0.146f,  0.042f),
                new Vector2(0.162f,  0.128f),
                new Vector2(0.172f,  0.196f),
                new Vector2(0.146f,  0.234f),
                new Vector2(0.076f,  0.248f),
                new Vector2(0.066f,  0.256f),
                new Vector2(0.001f,  0.258f)
            };
            buf.AppendEllipticalLatheY(Vector3.zero, profile, 18, scaleZ: 0.74f, TintSoftShade, TintWarmLift);

            // 1. Bilateral rounded draped shoulder caps (kimono/Áo chàm deltoid sleeve heads) eliminating shoulder ball seams!
            for (int side = -1; side <= 1; side += 2)
            {
                Quaternion capRot = Quaternion.Euler(0f, 0f, -side * 34f);
                buf.AppendRotatedEllipsoid(
                    new Vector3(side * 0.156f, 0.206f, 0f),
                    new Vector3(0.066f, 0.062f, 0.064f),
                    capRot,
                    8,
                    14,
                    TintWarmLift,
                    TintSoftShade);

                // Subtle tailored armhole selvedge welt stitch around draped sleeve head
                Vector3[] armholeWelt = new Vector3[7];
                for (int k = 0; k < 7; k++)
                {
                    float a = (k / 6f) * Mathf.PI * 1.35f - Mathf.PI * 0.675f;
                    armholeWelt[k] = new Vector3(
                        side * (0.146f + Mathf.Abs(Mathf.Cos(a)) * 0.012f),
                        0.204f + Mathf.Cos(a) * 0.056f,
                        Mathf.Sin(a) * 0.058f);
                }
                buf.AppendSmoothTube(armholeWelt, 0.0036f, 0.0032f, 5, TintSelvedge, TintSelvedge);
            }

            // 2. Sculpted V-notched mandarin stand collar (cổ đứng áo chàm) with pale indigo-selvedge piping
            const int collarSegs = 14;
            Vector3[] collarArc = new Vector3[collarSegs];
            for (int i = 0; i < collarSegs; i++)
            {
                float t = i / (float)(collarSegs - 1);
                // Sweep from right front V-notch (+18 deg from +Z) around back to left front V-notch (-18 deg from +Z)
                float ang = Mathf.Lerp(Mathf.PI * 0.40f, -Mathf.PI * 1.40f, t);
                float cx = Mathf.Cos(ang) * 0.069f;
                float cz = Mathf.Sin(ang) * 0.063f;
                float cy = 0.262f - (1f - Mathf.Abs(t - 0.5f) * 2f) * 0.003f;
                collarArc[i] = new Vector3(cx, cy, cz);
            }
            buf.AppendEllipticalTube(collarArc, new Vector2(0.0065f, 0.0155f), new Vector2(0.0065f, 0.0155f), 8, TintSelvedge, TintWarmLift);

            // Left inner throat crossover lapel selvedge fold
            Vector3[] leftInnerLapel =
            {
                new Vector3(-0.022f, 0.258f, 0.058f),
                new Vector3(-0.004f, 0.236f, 0.078f),
                new Vector3( 0.016f, 0.214f, 0.092f)
            };
            buf.AppendEllipticalTube(leftInnerLapel, new Vector2(0.0095f, 0.0042f), new Vector2(0.0075f, 0.0035f), 6, TintSelvedge, TintPure);

            // 3. Sculpted 3D diagonal crossover indigo-selvedge collar lapel (nẹp chéo áo năm thân) & 5 brass button toggles!
            Vector3[] rightLapelBand =
            {
                new Vector3(0.010f, 0.258f, 0.060f),
                new Vector3(0.044f, 0.228f, 0.096f),
                new Vector3(0.084f, 0.186f, 0.108f),
                new Vector3(0.118f, 0.132f, 0.104f),
                new Vector3(0.136f, 0.068f, 0.090f),
                new Vector3(0.140f, 0.004f, 0.074f)
            };
            buf.AppendEllipticalTube(rightLapelBand, new Vector2(0.0135f, 0.0048f), new Vector2(0.0105f, 0.0040f), 8, TintSelvedge, TintSelvedge);

            // Crisp pale selvedge piping edge + 5 horizontal cloth frog-loops (khuyết áo) & spherical button toggle buds
            Vector3[] togglePositions =
            {
                new Vector3(0.016f, 0.246f, 0.072f),
                new Vector3(0.052f, 0.212f, 0.104f),
                new Vector3(0.090f, 0.170f, 0.109f),
                new Vector3(0.122f, 0.120f, 0.104f),
                new Vector3(0.137f, 0.064f, 0.089f)
            };
            for (int b = 0; b < togglePositions.Length; b++)
            {
                Vector3 tp = togglePositions[b];
                Vector3 loopIn = tp + new Vector3(-0.014f, 0.002f, 0.002f);
                Vector3 loopOut = tp + new Vector3(0.012f, -0.002f, -0.002f);
                buf.AppendSmoothTube(new[] { loopIn, tp, loopOut }, 0.0026f, 0.0024f, 5, TintSelvedge, TintSelvedge);
                buf.AppendRoundedEllipsoid(
                    tp + new Vector3(0.002f, 0f, 0.0035f),
                    new Vector3(0.0056f, 0.0056f, 0.0048f),
                    5,
                    8,
                    TintToggleBud,
                    TintToggleBud);
            }

            return buf.ToMesh("HumanoidChest_Mesh");
        }

        public static Mesh BuildNeckMesh()
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(128);
            // Short, cozy Miyazaki neck (~55% shorter exposed span; Head sits at y = 0.036f)
            Vector2[] profile =
            {
                new Vector2(0.001f, -0.022f),
                new Vector2(0.058f, -0.006f),
                new Vector2(0.050f,  0.022f),
                new Vector2(0.052f,  0.048f),
                new Vector2(0.036f,  0.060f),
                new Vector2(0.001f,  0.064f)
            };
            buf.AppendEllipticalLatheY(Vector3.zero, profile, 12, scaleZ: 0.94f, TintSkinShadow, TintSkinBase);
            return buf.ToMesh("HumanoidNeck_Mesh");
        }

        /// <summary>
        /// Builds a wide-wrapping (~164 deg), continuous draped Tày/Dao Áo chàm skirt panel
        /// (for TunicHemFront / TunicHemBack) tucked cleanly into the waist sash to conceal hip-to-thigh joints
        /// while preserving authentic highland side slits and 3D selvedge cloth thickness.
        /// </summary>
        public static Mesh BuildTunicSkirtHemMesh(bool isFront)
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(384);
            float signZ = isFront ? 1f : -1f;
            const int cols = 10;
            const int rows = 6;
            const float topY = 0.038f;
            const float dropH = 0.312f;
            const float thickness = 0.014f;

            // Curved shell surface wrapping ~164 degrees around front or rear hip arc with soft vertical cloth pleat wave
            int frontBase = buf.VertexCount;
            for (int r = 0; r <= rows; r++)
            {
                float v = r / (float)rows; // 0 tucked waist yoke -> 1 bottom selvedge
                float y = topY - v * dropH;
                float flare = 1.0f + v * 0.24f + v * v * 0.10f;
                float zKick = signZ * (v * v * 0.026f);

                for (int c = 0; c <= cols; c++)
                {
                    float u = (c / (float)cols) * 2f - 1f; // -1..+1
                    bool isBorder = (v > 0.85f) || (Mathf.Abs(u) > 0.88f && v > 0.18f);
                    Color32 vertCol = isBorder ? TintSelvedge : Color32.Lerp(TintPure, TintSoftShade, v * 0.34f);

                    float ang = u * 1.42f; // +/-81.4 deg wrap -> covers lateral hip joints cleanly!
                    float pleatWave = Mathf.Sin(u * Mathf.PI * 2.5f) * 0.0045f * v;
                    float px = Mathf.Sin(ang) * (0.145f * flare + pleatWave);
                    // TunicHem bone is offset at z = +/-0.088f from Hips
                    float pz = signZ * ((Mathf.Cos(ang) * (0.106f * flare + pleatWave)) - 0.088f) + zKick;
                    Vector3 nOut = new Vector3(Mathf.Sin(ang) * 0.78f, 0.14f, signZ * Mathf.Cos(ang)).normalized;
                    Vector3 thickOff = new Vector3(Mathf.Sin(ang), 0f, signZ * Mathf.Cos(ang)).normalized * (thickness * 0.5f);
                    buf.AddVertex(new Vector3(px, y, pz) + thickOff, nOut, new Vector2((u + 1f) * 0.5f, 1f - v), vertCol);
                }
            }

            int backBase = buf.VertexCount;
            for (int r = 0; r <= rows; r++)
            {
                float v = r / (float)rows;
                float y = topY - v * dropH;
                float flare = 1.0f + v * 0.24f + v * v * 0.10f;
                float zKick = signZ * (v * v * 0.026f);

                for (int c = 0; c <= cols; c++)
                {
                    float u = (c / (float)cols) * 2f - 1f;
                    float ang = u * 1.42f;
                    float pleatWave = Mathf.Sin(u * Mathf.PI * 2.5f) * 0.0045f * v;
                    float px = Mathf.Sin(ang) * (0.145f * flare + pleatWave);
                    float pz = signZ * ((Mathf.Cos(ang) * (0.106f * flare + pleatWave)) - 0.088f) + zKick;
                    Vector3 nIn = new Vector3(-Mathf.Sin(ang) * 0.78f, -0.05f, -signZ * Mathf.Cos(ang)).normalized;
                    Vector3 thickOff = new Vector3(Mathf.Sin(ang), 0f, signZ * Mathf.Cos(ang)).normalized * (thickness * 0.5f);
                    buf.AddVertex(new Vector3(px, y, pz) - thickOff, nIn, new Vector2((u + 1f) * 0.5f, 1f - v), TintSoftShade);
                }
            }

            int stride = cols + 1;
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    int a = frontBase + r * stride + c;
                    int b = a + 1;
                    int d = a + stride;
                    int e = d + 1;
                    float uMid = ((c + 0.5f) / cols) * 2f - 1f;
                    float angMid = uMid * 1.42f;
                    Vector3 outHint = new Vector3(Mathf.Sin(angMid), 0.08f, signZ * Mathf.Cos(angMid));
                    buf.AddOrientedTri(a, b, e, outHint);
                    buf.AddOrientedTri(a, e, d, outHint);

                    int ba = backBase + r * stride + c;
                    int bb = ba + 1;
                    int bd = ba + stride;
                    int be = bd + 1;
                    buf.AddOrientedTri(ba, be, bb, -outHint);
                    buf.AddOrientedTri(ba, bd, be, -outHint);
                }
            }

            // Stitch bottom hem & both side-slit selvedge rims for clean 3D cloth thickness from every camera angle
            for (int c = 0; c < cols; c++)
            {
                int f0 = frontBase + rows * stride + c;
                int f1 = f0 + 1;
                int b0 = backBase + rows * stride + c;
                int b1 = b0 + 1;
                buf.AddOrientedTri(f0, f1, b1, Vector3.down);
                buf.AddOrientedTri(f0, b1, b0, Vector3.down);
            }
            for (int r = 0; r < rows; r++)
            {
                int fl0 = frontBase + r * stride;
                int fl1 = fl0 + stride;
                int bl0 = backBase + r * stride;
                int bl1 = bl0 + stride;
                buf.AddOrientedTri(fl0, fl1, bl1, Vector3.left);
                buf.AddOrientedTri(fl0, bl1, bl0, Vector3.left);

                int fr0 = frontBase + r * stride + cols;
                int fr1 = fr0 + stride;
                int br0 = backBase + r * stride + cols;
                int br1 = br0 + stride;
                buf.AddOrientedTri(fr0, br1, fr1, Vector3.right);
                buf.AddOrientedTri(fr0, br0, br1, Vector3.right);
            }

            return buf.ToMesh(isFront ? "HumanoidTunicHemFront_Mesh" : "HumanoidTunicHemBack_Mesh");
        }

        /// <summary>
        /// Builds an organic capsule-lathe limb segment extending downward from (0, 0, 0) to (0, -length, 0)
        /// with a rounded proximal joint dome, optional overlapping elbow/knee sleeve drape (<paramref name="overlapJointCuff"/>),
        /// or folded highland wrist/ankle cuff (<paramref name="flaredCuff"/>) eliminating wooden-mannequin ball seams.
        /// </summary>
        public static Mesh BuildLimbSegmentMesh(
            string meshName,
            float length,
            float rProximal,
            float rBelly,
            float rDistal,
            float scaleZ = 0.94f,
            bool flaredCuff = false,
            Color32? baseColor = null,
            bool overlapJointCuff = false)
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(320);
            Color32 mainCol = baseColor ?? TintPure;
            Color32 shadeCol = baseColor.HasValue ? ScaleColor(baseColor.Value, 0.90f) : TintSoftShade;
            Color32 cuffCol = baseColor.HasValue ? ScaleColor(baseColor.Value, 1.05f) : TintSelvedge;

            if (flaredCuff)
            {
                // Flared Áo chàm / Quần chàm wrist or ankle cuff with folded selvedge rim & recessed inner sleeve opening
                float endR = rDistal * 1.15f;
                Vector2[] profile =
                {
                    new Vector2(0.001f, -length + 0.012f),
                    new Vector2(rDistal * 0.62f, -length + 0.008f),
                    new Vector2(endR * 0.92f, -length - rDistal * 0.08f),
                    new Vector2(endR, -length + 0.004f),
                    new Vector2(endR * 0.98f, -length + 0.022f),
                    new Vector2(rDistal * 0.98f, -length * 0.74f),
                    new Vector2(rBelly, -length * 0.42f),
                    new Vector2(rProximal, 0.0f),
                    new Vector2(rProximal * 0.80f, rProximal * 0.42f),
                    new Vector2(0.001f, rProximal * 0.64f)
                };
                buf.AppendEllipticalLatheY(Vector3.zero, profile, 14, scaleZ, shadeCol, mainCol);

                // Crisp folded selvedge cuff band at distal sleeve/trouser edge
                Vector2[] cuffTrim =
                {
                    new Vector2(endR * 0.96f, -length - rDistal * 0.06f),
                    new Vector2(endR * 1.025f, -length + 0.006f),
                    new Vector2(endR * 0.99f, -length + 0.026f)
                };
                buf.AppendEllipticalLatheY(Vector3.zero, cuffTrim, 14, scaleZ, cuffCol, cuffCol);
            }
            else if (overlapJointCuff)
            {
                // Upper sleeve / upper trouser drape overlapping cleanly over the elbow/knee pivot (-length - 0.018m)
                float cuffBellR = rDistal * 1.08f;
                Vector2[] profile =
                {
                    new Vector2(0.001f, -length - rDistal * 0.34f),
                    new Vector2(rDistal * 0.82f, -length - rDistal * 0.32f),
                    new Vector2(cuffBellR, -length - 0.012f),
                    new Vector2(cuffBellR * 0.99f, -length + 0.014f),
                    new Vector2((rBelly + rDistal) * 0.52f, -length * 0.70f),
                    new Vector2(rBelly, -length * 0.40f),
                    new Vector2(rProximal, 0.0f),
                    new Vector2(rProximal * 0.84f, rProximal * 0.46f),
                    new Vector2(rProximal * 0.48f, rProximal * 0.72f),
                    new Vector2(0.001f, rProximal * 0.82f)
                };
                buf.AppendEllipticalLatheY(Vector3.zero, profile, 14, scaleZ, shadeCol, mainCol);
            }
            else
            {
                Vector2[] profile =
                {
                    new Vector2(0.001f, -length - rDistal * 0.30f),
                    new Vector2(rDistal * 0.74f, -length - rDistal * 0.20f),
                    new Vector2(rDistal, -length),
                    new Vector2((rBelly + rDistal) * 0.51f, -length * 0.72f),
                    new Vector2(rBelly, -length * 0.42f),
                    new Vector2(rProximal, 0.0f),
                    new Vector2(rProximal * 0.78f, rProximal * 0.40f),
                    new Vector2(0.001f, rProximal * 0.58f)
                };
                buf.AppendEllipticalLatheY(Vector3.zero, profile, 14, scaleZ, shadeCol, mainCol);
            }

            return buf.ToMesh(string.IsNullOrEmpty(meshName) ? "HumanoidLimb_Mesh" : meshName);
        }

        /// <summary>
        /// Builds an expressive Studio Ghibli mitten hand in LeftHand/RightHand local space ((0,0,0) = wrist),
        /// featuring a sculpted rounded palm, curled 4-finger mitten pad, and opposable thumb framing
        /// the prop socket at (0, -0.05, +0.055).
        /// </summary>
        public static Mesh BuildHandMesh(bool isLeft)
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(256);
            float side = isLeft ? 1f : -1f; // Thumb sits on medial/radial (+X for LeftHand, -X for RightHand in palm-forward rest)

            // 1. Rounded wrist-to-palm cushion
            buf.AppendRoundedEllipsoid(
                new Vector3(0f, -0.032f, 0.008f),
                new Vector3(0.030f, 0.038f, 0.019f),
                8, 12,
                TintPure,
                TintSoftShade);

            // 2. Curled 4-finger mitten cluster arcing gently forward (+Z) around held prop grip
            Vector3[] fingerArc =
            {
                new Vector3(0f, -0.048f, 0.010f),
                new Vector3(0f, -0.072f, 0.022f),
                new Vector3(0f, -0.088f, 0.038f),
                new Vector3(0f, -0.084f, 0.052f)
            };
            buf.AppendEllipticalTube(fingerArc, new Vector2(0.027f, 0.014f), new Vector2(0.022f, 0.011f), 10, TintPure, TintSoftShade);

            // 3. Opposable Ghibli thumb curving forward & across palm
            Vector3[] thumbArc =
            {
                new Vector3(side * 0.022f, -0.026f, 0.012f),
                new Vector3(side * 0.031f, -0.044f, 0.030f),
                new Vector3(side * 0.024f, -0.056f, 0.048f)
            };
            buf.AppendSmoothTube(thumbArc, 0.0115f, 0.0085f, 8, TintWarmLift, TintSoftShade);

            return buf.ToMesh(isLeft ? "HumanoidHandL_Mesh" : "HumanoidHandR_Mesh");
        }

        /// <summary>
        /// Builds a rounded Studio Ghibli shoe / highland cloth slipper in LeftFoot/RightFoot local space
        /// ((0,0,0) = ankle joint at +0.060m above ground). Plantar sole sits flush at localY = -0.060f
        /// with gentle heel &amp; toe rocker bevels so walking IK never penetrates the ground.
        /// </summary>
        public static Mesh BuildShoeMesh(bool isLeft = false)
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(320);
            const float soleY = -0.060f;
            const int rings = 9;
            const int sectors = 14;

            // Sculpted rounded Ghibli shoe upper + flat plantar sole at y = -0.060f
            int baseIdx = buf.VertexCount;
            for (int r = 0; r <= rings; r++)
            {
                float v = r / (float)rings;
                float phi = v * Mathf.PI;
                float sinP = Mathf.Sin(phi);
                float cosP = Mathf.Cos(phi);

                for (int s = 0; s <= sectors; s++)
                {
                    float u = s / (float)sectors;
                    float theta = u * Mathf.PI * 2f;
                    float ux = sinP * Mathf.Cos(theta);
                    float uy = cosP;
                    float uz = sinP * Mathf.Sin(theta);

                    float tZ = (uz + 1f) * 0.5f; // 0 heel (-0.062f) -> 1 toe (+0.150f)
                    float pz = Mathf.Lerp(-0.062f, 0.150f, tZ);
                    float halfW = 0.048f * (0.84f + 0.22f * Mathf.Sin(tZ * Mathf.PI * 0.78f)) * (1f - 0.16f * tZ * tZ);
                    float asymX = isLeft ? (tZ * 0.003f) : (-tZ * 0.003f);
                    float px = ux * halfW + asymX;

                    // Subtle heel & toe-spring rocker bevels at extreme ends
                    float heelRocker = tZ < 0.14f ? Mathf.Pow((0.14f - tZ) / 0.14f, 2f) * 0.006f : 0f;
                    float toeSpring = tZ > 0.80f ? Mathf.Pow((tZ - 0.80f) / 0.20f, 2f) * 0.011f : 0f;
                    float floorLift = heelRocker + toeSpring;

                    float vampH = Mathf.Lerp(0.064f, 0.040f, Mathf.SmoothStep(0.18f, 0.88f, tZ));
                    float py = uy <= 0f
                        ? soleY + floorLift
                        : soleY + floorLift + uy * vampH;

                    Vector3 pos = new Vector3(px, py, pz);
                    Vector3 n = uy <= -0.15f
                        ? Vector3.down
                        : new Vector3(ux * 1.1f, Mathf.Max(0.18f, uy * 0.95f), uz * 0.65f).normalized;

                    bool isWelt = py < soleY + floorLift + 0.013f;
                    Color32 col = isWelt ? TintSoleWelt : Color32.Lerp(TintSoftShade, TintWarmLift, Mathf.Clamp01(uy * 0.5f + 0.5f));
                    buf.AddVertex(pos, n, new Vector2(u, 1f - v), col);
                }
            }
            buf.ConnectSphereGrid(baseIdx, rings, sectors, new Vector3(0f, -0.032f, 0.042f));

            // Ankle cuff collar bridging cleanly into LowerLeg
            Vector2[] cuff =
            {
                new Vector2(0.040f, -0.018f),
                new Vector2(0.044f,  0.002f),
                new Vector2(0.038f,  0.016f),
                new Vector2(0.001f,  0.018f)
            };
            buf.AppendEllipticalLatheY(new Vector3(0f, 0f, -0.008f), cuff, 10, scaleZ: 1.05f, TintSoftShade, TintPure);

            return buf.ToMesh(isLeft ? "HumanoidShoeL_Mesh" : "HumanoidShoeR_Mesh");
        }

        /// <summary>
        /// Builds a supple, double-sided S-curved fluttering cloth ribbon for HeadscarfTail and SashTail
        /// (replacing stiff cylinder rods with thin cambered woven cloth, brocade end-bands &amp; swallowtail fringe).
        /// </summary>
        public static Mesh BuildRibbonTailMesh(
            string meshName,
            float length,
            float widthTop,
            float widthBottom,
            bool isTerminalTip = false)
        {
            OrganicSculptBuffer buf = new OrganicSculptBuffer(256);
            const int cols = 4;
            const int rows = 8;
            const float thickness = 0.0042f;
            float topOverlapY = 0.014f;

            void EvalRibbonPoint(float uNorm, float v, out Vector3 centerPt, out Vector3 surfNormal)
            {
                float u = uNorm * 2f - 1f; // -1..+1 across cloth width
                float taperCurve = isTerminalTip
                    ? Mathf.Lerp(1f, widthBottom / Mathf.Max(0.008f, widthTop), Mathf.Pow(v, 0.85f))
                    : Mathf.Lerp(1f, widthBottom / Mathf.Max(0.008f, widthTop), v);
                // Slight natural pinch right at the knot (v = 0) before billowing into soft woven cloth
                float knotPinch = (!isTerminalTip && v < 0.18f) ? Mathf.Lerp(0.76f, 1.0f, v / 0.18f) : 1.0f;
                float halfW = widthTop * 0.5f * taperCurve * knotPinch;

                // Swallowtail V-notch fringe at distal ribbon tip
                float swallowDrop = (isTerminalTip && v > 0.82f)
                    ? ((v - 0.82f) / 0.18f) * (Mathf.Abs(u) * 0.018f - 0.006f)
                    : 0f;
                float y = Mathf.Lerp(topOverlapY, -length, v) - swallowDrop;

                // Graceful Studio Ghibli S-curve cloth billow + subtle lateral breeze twist
                float sWaveZ = isTerminalTip
                    ? (-0.018f * v - 0.011f * Mathf.Sin(v * Mathf.PI * 1.35f))
                    : (-0.012f * v + 0.008f * Mathf.Sin(v * Mathf.PI * 1.25f));
                float camberZ = (1f - u * u) * 0.0032f;
                float swayX = (isTerminalTip ? Mathf.Sin(v * Mathf.PI * 1.1f) * 0.006f : 0f) + u * halfW;
                float twistZ = u * Mathf.Sin(v * Mathf.PI) * 0.0035f;

                centerPt = new Vector3(swayX, y, sWaveZ - camberZ + twistZ);
                surfNormal = new Vector3(-u * 0.18f, -0.14f, -1f).normalized; // outward dorsal (-Z) cloth normal
            }

            int dorsalBase = buf.VertexCount;
            for (int r = 0; r <= rows; r++)
            {
                float v = r / (float)rows;
                bool brocadeStripe = isTerminalTip && ((v > 0.72f && v < 0.80f) || v > 0.90f);
                Color32 rowCol = brocadeStripe
                    ? TintSelvedge
                    : Color32.Lerp(TintWarmLift, TintPure, v * 0.6f);

                for (int c = 0; c <= cols; c++)
                {
                    float uNorm = c / (float)cols;
                    bool edgeTrim = c == 0 || c == cols;
                    Color32 col = edgeTrim ? Color32.Lerp(rowCol, TintSelvedge, 0.55f) : rowCol;
                    EvalRibbonPoint(uNorm, v, out Vector3 pt, out Vector3 nBack);
                    buf.AddVertex(pt + nBack * (thickness * 0.5f), nBack, new Vector2(uNorm, 1f - v), col);
                }
            }

            int ventralBase = buf.VertexCount;
            for (int r = 0; r <= rows; r++)
            {
                float v = r / (float)rows;
                bool brocadeStripe = isTerminalTip && ((v > 0.72f && v < 0.80f) || v > 0.90f);
                Color32 rowCol = brocadeStripe ? TintSelvedge : TintSoftShade;

                for (int c = 0; c <= cols; c++)
                {
                    float uNorm = c / (float)cols;
                    EvalRibbonPoint(uNorm, v, out Vector3 pt, out Vector3 nBack);
                    buf.AddVertex(pt - nBack * (thickness * 0.5f), -nBack, new Vector2(uNorm, 1f - v), rowCol);
                }
            }

            int stride = cols + 1;
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    int a = dorsalBase + r * stride + c;
                    int b = a + 1;
                    int d = a + stride;
                    int e = d + 1;
                    buf.AddOrientedTri(a, b, e, Vector3.back);
                    buf.AddOrientedTri(a, e, d, Vector3.back);

                    int va = ventralBase + r * stride + c;
                    int vb = va + 1;
                    int vd = va + stride;
                    int ve = vd + 1;
                    buf.AddOrientedTri(va, ve, vb, Vector3.forward);
                    buf.AddOrientedTri(va, vd, ve, Vector3.forward);
                }
            }

            // Stitch side & distal ribbon selvedges so the thin cloth reads cleanly from profile angles
            for (int r = 0; r < rows; r++)
            {
                int dl0 = dorsalBase + r * stride;
                int dl1 = dl0 + stride;
                int vl0 = ventralBase + r * stride;
                int vl1 = vl0 + stride;
                buf.AddOrientedTri(dl0, dl1, vl1, Vector3.left);
                buf.AddOrientedTri(dl0, vl1, vl0, Vector3.left);

                int dr0 = dorsalBase + r * stride + cols;
                int dr1 = dr0 + stride;
                int vr0 = ventralBase + r * stride + cols;
                int vr1 = vr0 + stride;
                buf.AddOrientedTri(dr0, vr1, dr1, Vector3.right);
                buf.AddOrientedTri(dr0, vr0, vr1, Vector3.right);
            }
            for (int c = 0; c < cols; c++)
            {
                int d0 = dorsalBase + rows * stride + c;
                int d1 = d0 + 1;
                int v0 = ventralBase + rows * stride + c;
                int v1 = v0 + 1;
                buf.AddOrientedTri(d0, d1, v1, Vector3.down);
                buf.AddOrientedTri(d0, v1, v0, Vector3.down);
            }

            return buf.ToMesh(meshName);
        }

        // =====================================================================
        // Internal Facial Surface Math & Sub-Sculptors
        // =====================================================================

        private static Vector3 DeformCraniumUnitPoint(float ux, float uy, float uz)
        {
            float x = ux * HeadRadiusX;
            float y = uy * HeadRadiusY;
            float z = uz * HeadRadiusZ;

            // 1. Warm Miyazaki zygomatic cheek fullness around lower-mid face (uy in [-0.55..+0.08])
            if (uy < 0.08f && uy > -0.58f)
            {
                float cheekEnv = Mathf.Cos(((uy + 0.24f) / 0.34f) * Mathf.PI * 0.5f);
                x *= 1.0f + 0.072f * Mathf.Max(0f, cheekEnv);
                if (uz > 0.2f)
                {
                    z += 0.0025f * Mathf.Max(0f, cheekEnv) * uz;
                }
            }

            // 2. Graceful Studio Ghibli tapered jawline & defined chin contour
            if (uy < -0.14f)
            {
                float tJaw = Mathf.Clamp01((-0.14f - uy) / 0.86f);
                float jawTaperX = 1.0f - 0.30f * Mathf.Pow(tJaw, 1.32f);
                x *= jawTaperX;
                if (uz > 0f)
                {
                    z *= 1.0f - 0.10f * Mathf.Pow(tJaw, 1.75f);
                    if (uz > 0.25f && uy < -0.50f)
                    {
                        float chinArc = Mathf.Sin(Mathf.Clamp01((-0.50f - uy) / 0.46f) * Mathf.PI);
                        z += 0.0026f * chinArc;
                    }
                }
                else
                {
                    z *= 1.0f - 0.15f * Mathf.Pow(tJaw, 1.4f);
                }
            }

            // 3. Subtle orbital eye-socket nestling around (+/-0.038, 0.116)
            if (uz > 0.52f && Mathf.Abs(uy - 0.02f) < 0.22f)
            {
                float dL = Mathf.Sqrt(Mathf.Pow(ux + 0.365f, 2f) + Mathf.Pow((uy - 0.02f) * 1.15f, 2f));
                float dR = Mathf.Sqrt(Mathf.Pow(ux - 0.365f, 2f) + Mathf.Pow((uy - 0.02f) * 1.15f, 2f));
                float minD = Mathf.Min(dL, dR);
                if (minD < 0.20f)
                {
                    float cup = Mathf.Cos((minD / 0.20f) * Mathf.PI * 0.5f);
                    z -= 0.0022f * cup;
                }
            }

            // 4. Gentle brow fullness
            if (uz > 0.30f && uy > 0.18f && uy < 0.45f)
            {
                z += 0.0018f * Mathf.Cos(((uy - 0.315f) / 0.135f) * Mathf.PI * 0.5f);
            }

            return new Vector3(x, HeadCenterY + y, HeadCenterZ + z);
        }

        private static float SampleCraniumFrontZ(float targetX, float targetY)
        {
            float uy = Mathf.Clamp((targetY - HeadCenterY) / HeadRadiusY, -0.96f, 0.96f);
            float remSq = Mathf.Max(0.02f, 1f - uy * uy);
            float approxUx = Mathf.Clamp(targetX / HeadRadiusX, -Mathf.Sqrt(remSq) * 0.96f, Mathf.Sqrt(remSq) * 0.96f);
            float uz = Mathf.Sqrt(Mathf.Max(0.01f, 1f - uy * uy - approxUx * approxUx));
            return DeformCraniumUnitPoint(approxUx, uy, uz).z;
        }

        private static void AppendCraniumEllipsoid(
            OrganicSculptBuffer buf,
            Color32 skinCol,
            Color32 blushCol,
            Color32 shadowCol)
        {
            const int rings = 18;
            const int sectors = 24;
            int baseIdx = buf.VertexCount;
            Vector3 center = new Vector3(0f, HeadCenterY, HeadCenterZ);

            for (int r = 0; r <= rings; r++)
            {
                float v = r / (float)rings;
                float phi = v * Mathf.PI;
                float sinP = Mathf.Sin(phi);
                float cosP = Mathf.Cos(phi);

                for (int s = 0; s <= sectors; s++)
                {
                    float u = s / (float)sectors;
                    float theta = u * Mathf.PI * 2f;
                    float ux = sinP * Mathf.Cos(theta);
                    float uy = cosP;
                    float uz = sinP * Mathf.Sin(theta);

                    Vector3 p = DeformCraniumUnitPoint(ux, uy, uz);

                    // Warm rosy Miyazaki gouache cheek ovals below outer eye corners
                    float cheekDistX = (Mathf.Abs(p.x) - 0.054f) / 0.030f;
                    float cheekDistY = (p.y - 0.092f) / 0.020f;
                    float cheekMask = p.z > 0.055f
                        ? Mathf.Clamp01(1f - Mathf.Sqrt(cheekDistX * cheekDistX + cheekDistY * cheekDistY))
                        : 0f;
                    cheekMask = cheekMask * cheekMask * (3f - 2f * cheekMask);

                    float underJawShade = p.y < 0.042f ? Mathf.Clamp01((0.042f - p.y) / 0.042f) * 0.36f : 0f;
                    Color32 c = Color32.Lerp(skinCol, shadowCol, underJawShade);
                    if (cheekMask > 0.01f)
                    {
                        c = Color32.Lerp(c, blushCol, cheekMask * 0.92f);
                    }

                    // Softened spherical normal transfer + gentle upward sky-warmth lift for luminous Kazuo Oga facial shading
                    Vector3 radial = (p - new Vector3(0f, HeadCenterY - 0.004f, HeadCenterZ - 0.008f)).normalized;
                    Vector3 unitN = new Vector3(ux, uy, uz).normalized;
                    Vector3 softN = (radial * 0.56f + unitN * 0.34f + Vector3.up * 0.10f).normalized;

                    buf.AddVertex(p, softN, new Vector2(u, 1f - v), c);
                }
            }

            buf.ConnectSphereGrid(baseIdx, rings, sectors, center);
        }

        private static void AppendButtonNose(OrganicSculptBuffer buf, Color32 skinCol, Color32 shadowCol)
        {
            // Delicate Miyazaki nose bridge & button tip anchored directly onto the cranium midline
            float zTop = SampleCraniumFrontZ(0f, 0.118f);
            float zTip = SampleCraniumFrontZ(0f, 0.096f) + 0.0155f;
            float zBase = SampleCraniumFrontZ(0f, 0.085f);

            Vector3[] bridge =
            {
                new Vector3(0f, 0.118f, zTop - 0.002f),
                new Vector3(0f, 0.105f, Mathf.Lerp(zTop, zTip, 0.65f)),
                new Vector3(0f, 0.095f, zTip),
                new Vector3(0f, 0.085f, zBase - 0.001f)
            };
            buf.AppendEllipticalTube(
                bridge,
                new Vector2(0.0052f, 0.0045f),
                new Vector2(0.0078f, 0.0070f),
                8,
                skinCol,
                shadowCol);
        }

        private static void AppendSculptedEar(OrganicSculptBuffer buf, float sideSign, Color32 skinCol, Color32 shadowCol)
        {
            Vector3 earCenter = new Vector3(sideSign * 0.113f, 0.112f, -0.004f);
            Quaternion earRot = Quaternion.Euler(0f, -sideSign * 14f, -sideSign * 5f);
            buf.AppendRotatedEllipsoid(earCenter, new Vector3(0.014f, 0.025f, 0.019f), earRot, 6, 8, skinCol, shadowCol);
            buf.AppendRotatedEllipsoid(
                earCenter + new Vector3(sideSign * 0.0055f, 0.001f, 0.0045f),
                new Vector3(0.006f, 0.013f, 0.010f),
                earRot,
                5, 6,
                shadowCol,
                shadowCol);
        }

        private static void AppendEyeLayers(OrganicSculptBuffer buf, Vector3 offset, bool isLeft)
        {
            float side = isLeft ? -1f : 1f;
            // Bake natural +/-16 deg facial curvature into the eye so outer canthus hugs the cheek/temple
            Quaternion faceContourRot = Quaternion.Euler(0f, side * 16f, side * 2.5f);
            Vector3 P(Vector3 local) => offset + faceContourRot * local;

            // 1. Warm ivory sclera cushion (rear hemisphere tucks into orbital socket, zero gap!)
            buf.AppendRotatedEllipsoid(
                P(new Vector3(0f, 0f, -0.0014f)),
                new Vector3(0.0172f, 0.0188f, 0.0062f),
                faceContourRot,
                7, 12,
                EyeScleraIvory,
                EyeScleraIvory);

            // 2. Dark expressive oval iris (espresso top -> warm chestnut lower crescent)
            float gazeOutX = side * 0.0009f;
            buf.AppendRotatedEllipsoid(
                P(new Vector3(gazeOutX, -0.0004f, 0.0025f)),
                new Vector3(0.0124f, 0.0148f, 0.0046f),
                faceContourRot,
                7, 12,
                EyeIrisUpper,
                EyeIrisLower);

            // 3. Deep velvet pupil core
            buf.AppendRotatedEllipsoid(
                P(new Vector3(gazeOutX, -0.0004f, 0.0042f)),
                new Vector3(0.0066f, 0.0084f, 0.0036f),
                faceContourRot,
                6, 10,
                EyePupilCore,
                EyePupilCore);

            // 4. DUAL CRISP PURE-WHITE CATCHLIGHT DOTS (Miyazaki upper-sunward primary + lower-opposite sparkle)
            buf.AppendRotatedEllipsoid(
                P(new Vector3(gazeOutX + 0.0044f, 0.0052f, 0.0062f)),
                new Vector3(0.0045f, 0.0047f, 0.0028f),
                faceContourRot,
                5, 8,
                EyeCatchlightWhite,
                EyeCatchlightWhite);

            buf.AppendRotatedEllipsoid(
                P(new Vector3(gazeOutX - 0.0036f, -0.0048f, 0.0060f)),
                new Vector3(0.0026f, 0.0027f, 0.0024f),
                faceContourRot,
                5, 8,
                EyeCatchlightWhite,
                EyeCatchlightWhite);

            // 5. Expressive Miyazaki crescent upper eyelid lash arc + upturned outer lash wing & warm crease
            const int lashStations = 9;
            Vector3[] lashPts = new Vector3[lashStations];
            for (int i = 0; i < lashStations; i++)
            {
                float u = i / (float)(lashStations - 1);
                float t = u * 2f - 1f; // -1..+1 along X
                // Medial (-side) tear-duct corner -> full upper crescent crown -> upturned lateral (+side) wing
                float isOuter = side * t; // -1 medial .. +1 lateral
                float lx = t * 0.0186f + (isOuter > 0.65f ? side * (isOuter - 0.65f) * 0.0058f : 0f);
                float wingLift = isOuter > 0.55f ? Mathf.Pow((isOuter - 0.55f) / 0.45f, 1.5f) * 0.0046f : 0f;
                float ly = 0.0180f - (t * t) * 0.0086f - isOuter * 0.0012f + wingLift;
                float lz = 0.0056f - (t * t) * 0.0030f;
                lashPts[i] = P(new Vector3(lx, ly, lz));
            }
            buf.AppendEllipticalTube(
                lashPts,
                new Vector2(0.0034f, 0.0024f),
                new Vector2(0.0028f, 0.0020f),
                8,
                EyeLashEspresso,
                EyeLashEspresso);

            // Subtle warm upper eyelid fold crease arched gently above the upper lash line
            Vector3[] creasePts = new Vector3[7];
            for (int i = 0; i < 7; i++)
            {
                float t = (i / 6f) * 1.76f - 0.88f;
                float lx = t * 0.0176f;
                float ly = 0.0222f - (t * t) * 0.0070f - (side * t) * 0.0010f;
                float lz = 0.0044f - (t * t) * 0.0024f;
                creasePts[i] = P(new Vector3(lx, ly, lz));
            }
            buf.AppendSmoothTube(creasePts, 0.0014f, 0.0012f, 5, EyeCreaseWarm, EyeCreaseWarm);

            // Delicate lower-outer lash accent cradling the bottom-lateral iris rim
            Vector3[] lowerOuterLash = new Vector3[4];
            for (int i = 0; i < 4; i++)
            {
                float u = i / 3f; // 0 mid-lower -> 1 outer corner
                float lx = side * Mathf.Lerp(0.002f, 0.0168f, u);
                float tNorm = lx / 0.0178f;
                float ly = -0.0168f + (tNorm * tNorm) * 0.0068f;
                float lz = 0.0046f - (tNorm * tNorm) * 0.0022f;
                lowerOuterLash[i] = P(new Vector3(lx, ly, lz));
            }
            buf.AppendSmoothTube(lowerOuterLash, 0.0014f, 0.0011f, 5, EyeCreaseWarm, EyeLashEspresso);
        }

        private static void AppendLowerJawLip(OrganicSculptBuffer buf, Vector3 headToLocalOffset, Color32 lipCol)
        {
            Vector3[] lowerLip = new Vector3[5];
            for (int i = 0; i < 5; i++)
            {
                float t = (i / 4f) * 2f - 1f;
                float lx = t * 0.0180f;
                float ly = 0.0600f + (t * t) * 0.0040f;
                float lz = SampleCraniumFrontZ(lx, ly) + 0.0020f;
                lowerLip[i] = new Vector3(lx, ly, lz) + headToLocalOffset;
            }
            buf.AppendSmoothTube(lowerLip, 0.0023f, 0.0017f, 6, lipCol, lipCol);
        }

        private static void AppendHairCapBrowsAndBun(OrganicSculptBuffer buf, Color32 crownCol, Color32 shadeCol)
        {
            // 1. Warm arched 3D Studio Ghibli eyebrows surface-locked above EyeL & EyeR
            for (int side = -1; side <= 1; side += 2)
            {
                Vector3[] brow = new Vector3[5];
                for (int i = 0; i < 5; i++)
                {
                    float u = i / 4f; // 0 medial -> 1 lateral
                    float bx = side * Mathf.Lerp(0.023f, 0.063f, u);
                    float arch = Mathf.Sin(u * Mathf.PI) * 0.0062f - u * 0.0028f;
                    float by = 0.148f + arch;
                    float bz = SampleCraniumFrontZ(bx, by) + 0.0032f;
                    brow[i] = new Vector3(bx, by, bz);
                }
                buf.AppendSmoothTube(brow, 0.0031f, 0.0021f, 6, crownCol, shadeCol);
            }

            // 2. Sculpted organic hair dome hugging upper & posterior cranium (leaves forehead, brows & eyes 100% open!)
            const int hRings = 12;
            const int hSectors = 24;
            int baseIdx = buf.VertexCount;
            Vector3 hCenter = new Vector3(0f, HeadCenterY + 0.012f, HeadCenterZ - 0.008f);
            for (int r = 0; r <= hRings; r++)
            {
                float v = r / (float)hRings;
                for (int s = 0; s <= hSectors; s++)
                {
                    float u = s / (float)hSectors;
                    float theta = u * Mathf.PI * 2f;
                    float ct = Mathf.Cos(theta);
                    float st = Mathf.Sin(theta); // +1 = front (+Z), 0 = temples (+/-X), -1 = back (-Z)

                    float phiMax;
                    if (st >= 0f)
                    {
                        float frontEase = st * st * (3f - 2f * st);
                        phiMax = Mathf.Lerp(1.34f, 0.88f, frontEase);
                    }
                    else
                    {
                        float backT = -st;
                        float backEase = backT * backT * (3f - 2f * backT);
                        phiMax = Mathf.Lerp(1.34f, 2.24f, backEase);
                    }

                    float phi = v * phiMax;
                    float sinP = Mathf.Sin(phi);
                    float cosP = Mathf.Cos(phi);
                    float ux = sinP * ct;
                    float uy = cosP;
                    float uz = sinP * st;

                    Vector3 skullPt = DeformCraniumUnitPoint(ux, uy, uz);
                    Vector3 outDir = (skullPt - new Vector3(0f, HeadCenterY, HeadCenterZ)).normalized;
                    float hairThickness = Mathf.Lerp(0.011f, 0.0055f, Mathf.Clamp01(uz * 0.65f + 0.35f));
                    Vector3 p = skullPt + outDir * hairThickness;

                    Color32 c = Color32.Lerp(shadeCol, crownCol, Mathf.Clamp01(uy * 0.5f + 0.5f));
                    buf.AddVertex(p, outDir, new Vector2(u, 1f - v), c);
                }
            }
            buf.ConnectSphereGrid(baseIdx, hRings, hSectors, hCenter);

            // 3. Fuller 5-lock Studio Ghibli brow-framing bangs (mái tóc) + lush temple side-locks
            float[] bangStartX = { -0.056f, -0.026f, 0.000f, 0.024f, 0.052f };
            float[] bangTipX   = { -0.068f, -0.036f, -0.006f, 0.028f, 0.064f };
            float[] bangTipY   = {  0.156f,  0.160f,  0.163f, 0.161f, 0.156f };
            float[] bangWidth  = {  0.023f,  0.025f,  0.024f, 0.025f, 0.023f };
            for (int b = 0; b < bangStartX.Length; b++)
            {
                float x0 = bangStartX[b];
                float x2 = bangTipX[b];
                float x1 = Mathf.Lerp(x0, x2, 0.55f);
                float y2 = bangTipY[b];
                float y1 = Mathf.Lerp(0.214f, y2, 0.54f);
                Vector3[] lockPts =
                {
                    new Vector3(x0, 0.214f, SampleCraniumFrontZ(x0, 0.214f) + 0.0055f),
                    new Vector3(x1, y1,     SampleCraniumFrontZ(x1, y1) + 0.0068f),
                    new Vector3(x2, y2,     SampleCraniumFrontZ(x2, y2) + 0.0042f)
                };
                buf.AppendEllipticalTube(lockPts, new Vector2(bangWidth[b], 0.0068f), new Vector2(0.0065f, 0.0032f), 8, crownCol, shadeCol);
            }

            for (int side = -1; side <= 1; side += 2)
            {
                Vector3[] sideburn =
                {
                    new Vector3(side * 0.096f, 0.182f, 0.044f),
                    new Vector3(side * 0.109f, 0.142f, 0.034f),
                    new Vector3(side * 0.106f, 0.102f, 0.022f)
                };
                buf.AppendEllipticalTube(sideburn, new Vector2(0.009f, 0.016f), new Vector2(0.0045f, 0.0075f), 7, crownCol, shadeCol);
            }

            // 4. Sculpted Tày/Dao rear chignon hair bun (búi tóc)
            Vector3 bunCenter = new Vector3(0f, 0.132f, -0.124f);
            buf.AppendRoundedEllipsoid(bunCenter, new Vector3(0.048f, 0.044f, 0.040f), 8, 12, crownCol, shadeCol);
        }

        private static Color32 ScaleColor(Color32 c, float f)
        {
            return new Color32(
                (byte)Mathf.Clamp(Mathf.RoundToInt(c.r * f), 0, 255),
                (byte)Mathf.Clamp(Mathf.RoundToInt(c.g * f), 0, 255),
                (byte)Mathf.Clamp(Mathf.RoundToInt(c.b * f), 0, 255),
                c.a);
        }

        private static Transform FindDirectChild(Transform parent, string exactName)
        {
            if (parent == null) return null;
            for (int i = 0; i < parent.childCount; i++)
            {
                Transform ch = parent.GetChild(i);
                if (ch.name == exactName) return ch;
            }
            return null;
        }

        private static Material CreateFallbackGouacheMaterial()
        {
            Shader sh = Shader.Find("FreeGuy/GhibliGouacheLit")
                ?? Shader.Find("Universal Render Pipeline/Lit")
                ?? Shader.Find("Standard")
                ?? Shader.Find("Sprites/Default");
            Material m = new Material(sh) { name = "Runtime_HumanoidGouacheMat", enableInstancing = true };
            if (m.HasProperty("_UseVertexColorAlbedo")) m.SetFloat("_UseVertexColorAlbedo", 1.0f);
            return m;
        }

        // =====================================================================
        // Self-Contained Smooth-Normal Organic Mesh Accumulator
        // =====================================================================

        private sealed class OrganicSculptBuffer
        {
            private readonly List<Vector3> _verts;
            private readonly List<Vector3> _norms;
            private readonly List<Vector2> _uvs;
            private readonly List<Color32> _cols;
            private readonly List<int> _tris;

            public int VertexCount => _verts.Count;

            public OrganicSculptBuffer(int capacity)
            {
                _verts = new List<Vector3>(capacity);
                _norms = new List<Vector3>(capacity);
                _uvs = new List<Vector2>(capacity);
                _cols = new List<Color32>(capacity);
                _tris = new List<int>(capacity * 3);
            }

            public void AddVertex(Vector3 pos, Vector3 normal, Vector2 uv, Color32 col)
            {
                _verts.Add(pos);
                _norms.Add(normal.sqrMagnitude > 1e-8f ? normal.normalized : Vector3.up);
                // Offset UV.x into [2..3] domain so GhibliGouacheLit preserves smooth character portraits/eyes
                // while applying close-up riprap & bamboo-weave grain exclusively to architectural surfaces.
                _uvs.Add(new Vector2(uv.x + 2.0f, uv.y));
                _cols.Add(col);
            }

            /// <summary>
            /// Emits a triangle guaranteed to wind outward in Unity's left-handed coordinate system
            /// (Dot(Cross(p1 - p0, p2 - p0), expectedOutward) &gt;= 0).
            /// </summary>
            public void AddOrientedTri(int i0, int i1, int i2, Vector3 expectedOutward)
            {
                Vector3 p0 = _verts[i0];
                Vector3 p1 = _verts[i1];
                Vector3 p2 = _verts[i2];
                Vector3 faceN = Vector3.Cross(p1 - p0, p2 - p0);
                if (faceN.sqrMagnitude < 1e-11f) return;

                if (Vector3.Dot(faceN, expectedOutward) >= 0f)
                {
                    _tris.Add(i0); _tris.Add(i1); _tris.Add(i2);
                }
                else
                {
                    _tris.Add(i0); _tris.Add(i2); _tris.Add(i1);
                }
            }

            public void ConnectSphereGrid(int baseIdx, int rings, int sectors, Vector3 interiorCenter)
            {
                int stride = sectors + 1;
                for (int r = 0; r < rings; r++)
                {
                    for (int s = 0; s < sectors; s++)
                    {
                        int i0 = baseIdx + r * stride + s;
                        int i1 = i0 + 1;
                        int i2 = i0 + stride + 1;
                        int i3 = i0 + stride;

                        if (r > 0)
                        {
                            Vector3 midA = (_verts[i0] + _verts[i1] + _verts[i2]) * (1f / 3f);
                            Vector3 hintA = midA - interiorCenter;
                            if (hintA.sqrMagnitude < 1e-6f) hintA = _norms[i0] + _norms[i1] + _norms[i2];
                            AddOrientedTri(i0, i1, i2, hintA);
                        }
                        if (r < rings - 1)
                        {
                            Vector3 midB = (_verts[i0] + _verts[i2] + _verts[i3]) * (1f / 3f);
                            Vector3 hintB = midB - interiorCenter;
                            if (hintB.sqrMagnitude < 1e-6f) hintB = _norms[i0] + _norms[i2] + _norms[i3];
                            AddOrientedTri(i0, i2, i3, hintB);
                        }
                    }
                }
            }

            public void AppendRoundedEllipsoid(
                Vector3 center,
                Vector3 radii,
                int rings,
                int sectors,
                Color32 topCol,
                Color32 botCol)
            {
                AppendRotatedEllipsoid(center, radii, Quaternion.identity, rings, sectors, topCol, botCol);
            }

            public void AppendRotatedEllipsoid(
                Vector3 center,
                Vector3 radii,
                Quaternion rot,
                int rings,
                int sectors,
                Color32 topCol,
                Color32 botCol)
            {
                int baseIdx = _verts.Count;
                for (int r = 0; r <= rings; r++)
                {
                    float v = r / (float)rings;
                    float phi = v * Mathf.PI;
                    float sinP = Mathf.Sin(phi);
                    float cosP = Mathf.Cos(phi);
                    Color32 c = Color32.Lerp(botCol, topCol, cosP * 0.5f + 0.5f);

                    for (int s = 0; s <= sectors; s++)
                    {
                        float u = s / (float)sectors;
                        float theta = u * Mathf.PI * 2f;
                        Vector3 unit = new Vector3(sinP * Mathf.Cos(theta), cosP, sinP * Mathf.Sin(theta));
                        Vector3 localPos = new Vector3(unit.x * radii.x, unit.y * radii.y, unit.z * radii.z);
                        Vector3 localNorm = new Vector3(
                            unit.x / Mathf.Max(1e-4f, radii.x),
                            unit.y / Mathf.Max(1e-4f, radii.y),
                            unit.z / Mathf.Max(1e-4f, radii.z)).normalized;
                        AddVertex(center + rot * localPos, rot * localNorm, new Vector2(u, 1f - v), c);
                    }
                }
                ConnectSphereGrid(baseIdx, rings, sectors, center);
            }

            public void AppendEllipticalLatheY(
                Vector3 origin,
                IReadOnlyList<Vector2> profileRadiusY,
                int sectors,
                float scaleZ,
                Color32 bottomCol,
                Color32 topCol)
            {
                int rings = profileRadiusY.Count;
                if (rings < 2 || sectors < 4) return;

                float yMin = profileRadiusY[0].y;
                float yMax = profileRadiusY[rings - 1].y;
                for (int i = 0; i < rings; i++)
                {
                    if (profileRadiusY[i].y < yMin) yMin = profileRadiusY[i].y;
                    if (profileRadiusY[i].y > yMax) yMax = profileRadiusY[i].y;
                }
                float ySpan = Mathf.Max(0.005f, yMax - yMin);

                int baseIdx = _verts.Count;
                for (int j = 0; j < rings; j++)
                {
                    float r = Mathf.Max(0.0002f, profileRadiusY[j].x);
                    float y = profileRadiusY[j].y;

                    int jPrev = Mathf.Max(0, j - 1);
                    int jNext = Mathf.Min(rings - 1, j + 1);
                    float dy = profileRadiusY[jNext].y - profileRadiusY[jPrev].y;
                    float dr = profileRadiusY[jNext].x - profileRadiusY[jPrev].x;

                    float vT = Mathf.Clamp01((y - yMin) / ySpan);
                    Color32 col = Color32.Lerp(bottomCol, topCol, vT);

                    for (int s = 0; s <= sectors; s++)
                    {
                        float u = s / (float)sectors;
                        float ang = u * Mathf.PI * 2f;
                        float ca = Mathf.Cos(ang);
                        float sa = Mathf.Sin(ang);

                        Vector3 pos = origin + new Vector3(ca * r, y, sa * r * scaleZ);
                        Vector3 n;
                        if (j == 0 && profileRadiusY[0].x <= 0.002f)
                        {
                            n = Vector3.down;
                        }
                        else if (j == rings - 1 && profileRadiusY[rings - 1].x <= 0.002f)
                        {
                            n = Vector3.up;
                        }
                        else
                        {
                            n = new Vector3(ca * dy, -dr, (sa * dy) / Mathf.Max(0.2f, scaleZ)).normalized;
                        }
                        AddVertex(pos, n, new Vector2(u, vT), col);
                    }
                }

                int stride = sectors + 1;
                for (int j = 0; j < rings - 1; j++)
                {
                    float yMid = (profileRadiusY[j].y + profileRadiusY[j + 1].y) * 0.5f;
                    Vector3 axisCenter = origin + new Vector3(0f, yMid, 0f);
                    for (int s = 0; s < sectors; s++)
                    {
                        int a = baseIdx + j * stride + s;
                        int b = a + 1;
                        int c = b + stride;
                        int d = a + stride;

                        Vector3 triMid1 = (_verts[a] + _verts[b] + _verts[c]) * (1f / 3f);
                        Vector3 out1 = triMid1 - axisCenter;
                        if (out1.sqrMagnitude < 1e-7f) out1 = _norms[a] + _norms[c];
                        AddOrientedTri(a, b, c, out1);

                        Vector3 triMid2 = (_verts[a] + _verts[c] + _verts[d]) * (1f / 3f);
                        Vector3 out2 = triMid2 - axisCenter;
                        if (out2.sqrMagnitude < 1e-7f) out2 = _norms[a] + _norms[d];
                        AddOrientedTri(a, c, d, out2);
                    }
                }
            }

            public void AppendSmoothTube(
                IReadOnlyList<Vector3> spine,
                float rStart,
                float rEnd,
                int sectors,
                Color32 colStart,
                Color32 colEnd)
            {
                AppendEllipticalTube(spine, new Vector2(rStart, rStart), new Vector2(rEnd, rEnd), sectors, colStart, colEnd);
            }

            public void AppendEllipticalTube(
                IReadOnlyList<Vector3> spine,
                Vector2 radiiStart,
                Vector2 radiiEnd,
                int sectors,
                Color32 colStart,
                Color32 colEnd)
            {
                if (spine == null || spine.Count < 2 || sectors < 4) return;
                int count = spine.Count;
                int baseIdx = _verts.Count;

                Vector3 prevTang = spine[1] - spine[0];
                if (prevTang.sqrMagnitude < 1e-8f) prevTang = Vector3.up;
                prevTang.Normalize();
                Vector3 refUp = Mathf.Abs(prevTang.z) < 0.9f ? Vector3.forward : Vector3.up;
                Vector3 axisU = Vector3.Cross(refUp, prevTang).normalized;

                for (int i = 0; i < count; i++)
                {
                    Vector3 tang = i == 0
                        ? (spine[1] - spine[0])
                        : (i == count - 1 ? (spine[count - 1] - spine[count - 2]) : (spine[i + 1] - spine[i - 1]));
                    if (tang.sqrMagnitude < 1e-8f) tang = prevTang;
                    tang.Normalize();

                    Quaternion q = Quaternion.FromToRotation(prevTang, tang);
                    axisU = q * axisU;
                    axisU -= tang * Vector3.Dot(axisU, tang);
                    if (axisU.sqrMagnitude < 1e-6f)
                    {
                        axisU = Vector3.Cross(Mathf.Abs(tang.z) < 0.9f ? Vector3.forward : Vector3.up, tang);
                    }
                    axisU.Normalize();
                    Vector3 axisV = Vector3.Cross(tang, axisU).normalized;
                    prevTang = tang;

                    float t = i / (float)(count - 1);
                    Vector2 r = Vector2.Lerp(radiiStart, radiiEnd, t);
                    Color32 col = Color32.Lerp(colStart, colEnd, t);

                    for (int s = 0; s <= sectors; s++)
                    {
                        float u = s / (float)sectors;
                        float ang = u * Mathf.PI * 2f;
                        float ca = Mathf.Cos(ang);
                        float sa = Mathf.Sin(ang);
                        Vector3 radialOffset = axisU * (ca * r.x) + axisV * (sa * r.y);
                        Vector3 radialNorm = (axisU * (ca / Mathf.Max(1e-4f, r.x)) + axisV * (sa / Mathf.Max(1e-4f, r.y))).normalized;
                        AddVertex(spine[i] + radialOffset, radialNorm, new Vector2(u, t), col);
                    }
                }

                int stride = sectors + 1;
                for (int i = 0; i < count - 1; i++)
                {
                    Vector3 segMid = (spine[i] + spine[i + 1]) * 0.5f;
                    for (int s = 0; s < sectors; s++)
                    {
                        int a = baseIdx + i * stride + s;
                        int b = a + 1;
                        int c = b + stride;
                        int d = a + stride;

                        AddOrientedTri(a, b, c, (_verts[a] + _verts[b] + _verts[c]) * (1f / 3f) - segMid);
                        AddOrientedTri(a, c, d, (_verts[a] + _verts[c] + _verts[d]) * (1f / 3f) - segMid);
                    }
                }

                // Smooth rounded end-caps
                int startCap = _verts.Count;
                AddVertex(spine[0] - (spine[1] - spine[0]).normalized * (radiiStart.y * 0.35f), -(spine[1] - spine[0]).normalized, new Vector2(0.5f, 0f), colStart);
                int endCap = _verts.Count;
                Vector3 endDir = (spine[count - 1] - spine[count - 2]).normalized;
                AddVertex(spine[count - 1] + endDir * (radiiEnd.y * 0.35f), endDir, new Vector2(0.5f, 1f), colEnd);

                for (int s = 0; s < sectors; s++)
                {
                    AddOrientedTri(startCap, baseIdx + s + 1, baseIdx + s, -(spine[1] - spine[0]).normalized);
                    int lastRing = baseIdx + (count - 1) * stride;
                    AddOrientedTri(endCap, lastRing + s, lastRing + s + 1, endDir);
                }
            }

            public Mesh ToMesh(string meshName)
            {
                Mesh m = new Mesh { name = meshName };
                m.SetVertices(_verts);
                m.SetNormals(_norms);
                m.SetUVs(0, _uvs);
                m.SetColors(_cols);
                m.SetTriangles(_tris, 0, calculateBounds: true);
                return m;
            }
        }
    }
}
