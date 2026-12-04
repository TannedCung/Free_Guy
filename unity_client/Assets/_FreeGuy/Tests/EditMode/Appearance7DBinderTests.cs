using FreeGuy.Characters;
using FreeGuy.World;
using NUnit.Framework;
using UnityEngine;

namespace FreeGuy.Tests.EditMode
{
    public sealed class Appearance7DBinderTests
    {
        [Test]
        public void ApplyAppearance_ConfiguresProportions_Colors_And_AttachmentSockets()
        {
            GameObject root = new GameObject("TestVillager");
            GameObject head = new GameObject("Head");
            head.transform.SetParent(root.transform);

            GameObject hatSocket = new GameObject("HeadHatSocket");
            hatSocket.transform.SetParent(head.transform);
            GameObject nonLa = new GameObject("ConicalNonLaMesh");
            nonLa.transform.SetParent(hatSocket.transform);

            GameObject glassesSocket = new GameObject("FaceGlassesSocket");
            glassesSocket.transform.SetParent(head.transform);

            GameObject propSocket = new GameObject("RightHandPropSocket");
            propSocket.transform.SetParent(root.transform);

            try
            {
                CharacterAppearanceBinder binder = root.AddComponent<CharacterAppearanceBinder>();
                binder.ApplyAppearance(new PersonaAppearancePayload
                {
                    age_tier = "elder",
                    height_scale = 1.04f,
                    body_build = 0.25f,
                    primary_cloth_hex = "#293b63",
                    accent_cloth_hex = "#b83232",
                    skin_tone_hex = "#eac09e",
                    hat_type = "conical",
                    has_glasses = true,
                    hand_prop = "none"
                });

                Assert.That(binder.ComputedBodyScale.y, Is.EqualTo(1.04f * 0.95f).Within(1e-3f));
                Assert.Greater(binder.ComputedBodyScale.x, binder.ComputedBodyScale.y);
                Assert.IsTrue(hatSocket.activeSelf);
                Assert.IsTrue(glassesSocket.activeSelf);
                Assert.IsFalse(propSocket.activeSelf);
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }

        [Test]
        public void ApplyAppearance_SynthesizesConsolidatedCulturalWardrobe_Headgear_And_BilateralProps()
        {
            GameObject root = BuildTestHumanoidHierarchy(
                out GameObject hatSocket,
                out GameObject glassesSocket,
                out GameObject leftPropSocket,
                out GameObject rightPropSocket,
                out GameObject backPackSocket);

            try
            {
                CharacterAppearanceBinder binder = root.AddComponent<CharacterAppearanceBinder>();

                string[] headgearSuite =
                {
                    "khan_do_dao_turban",
                    "dao_ritual_crown",
                    "khan_cham_tay",
                    "conical_non_la",
                    "engineer_helmet",
                    "skipper_visored_cap",
                    "sun_hat",
                    "red_dao_headdress",
                    "tay_indigo_headscarf"
                };

                string[] attireSuite =
                {
                    "tay_cham_indigo_tunic",
                    "dao_do_ceremonial_tunic",
                    "dao_shaman_ritual_robe",
                    "shan_tea_harvester_tunic",
                    "evn_inspector_vest",
                    "hv_grid_coveralls",
                    "barista_linen_apron",
                    "river_fisher_shirt",
                    "skipper_life_vest",
                    "plein_air_smock",
                    "school_scarf_uniform"
                };

                string[] propSuite =
                {
                    "dan_tinh_lute",
                    "shan_tea_gui_basket",
                    "bamboo_flute_sao",
                    "phin_coffee_tray",
                    "dam_clipboard_gauge",
                    "woven_brocade_basket",
                    "dao_drum_beater_bell",
                    "loom_shuttle_beater",
                    "forging_tongs_hammer",
                    "tea_roasting_paddle"
                };

                int count = Mathf.Max(headgearSuite.Length, Mathf.Max(attireSuite.Length, propSuite.Length));
                for (int i = 0; i < count; i++)
                {
                    string hat = headgearSuite[i % headgearSuite.Length];
                    string attire = attireSuite[i % attireSuite.Length];
                    string prop = propSuite[i % propSuite.Length];

                    binder.ApplyAppearance(new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 1.0f,
                        build_type = "slender",
                        hat_type = hat,
                        hat_color = "#dc2626",
                        clothing_style = attire,
                        primary_cloth_color = "#293b63",
                        secondary_cloth_color = "#b83232",
                        accent_cloth_color = "#e2b24a",
                        held_prop = prop,
                        has_glasses = (i % 2 == 0)
                    });

                    Assert.IsTrue(hatSocket.activeSelf, $"Expected HeadHatSocket active for {hat}");
                    Assert.Greater(hatSocket.transform.childCount, 0);
                    Assert.AreEqual(i % 2 == 0, glassesSocket.activeSelf);
                    Assert.IsTrue(rightPropSocket.activeSelf, $"Expected RightHandPropSocket active for {prop}");
                    Assert.Greater(rightPropSocket.transform.childCount, 0);

                    if (prop == "shan_tea_gui_basket" || attire == "shan_tea_harvester_tunic")
                    {
                        Assert.IsTrue(backPackSocket.activeSelf);
                        Assert.Greater(backPackSocket.transform.childCount, 0);
                    }
                    if (prop == "dao_drum_beater_bell" || prop == "loom_shuttle_beater" || prop == "forging_tongs_hammer")
                    {
                        Assert.IsTrue(leftPropSocket.activeSelf);
                        Assert.Greater(leftPropSocket.transform.childCount, 0);
                    }
                }
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }

        [Test]
        public void VillagerAnimatorDriver_ExecutesMultiJointBiomechanicalGait_And_All6CraftActivities()
        {
            GameObject root = BuildTestHumanoidHierarchy(
                out _, out _, out _, out _, out _);

            try
            {
                CharacterAppearanceBinder binder = root.AddComponent<CharacterAppearanceBinder>();
                binder.ApplyAppearance(new PersonaAppearancePayload
                {
                    hat_type = "khan_cham_tay",
                    clothing_style = "tay_cham_indigo_tunic",
                    held_prop = "dan_tinh_lute"
                });

                VillagerAnimatorDriver driver = root.AddComponent<VillagerAnimatorDriver>();
                driver.InitializeRigLinks();

                // Verify all 6 craft & social activity classifications
                Assert.AreEqual(VillagerAnimatorDriver.ActivityInspect, VillagerAnimatorDriver.ClassifyActivityId("inspect dam telemetry"));
                Assert.AreEqual(VillagerAnimatorDriver.ActivityTeaHarvest, VillagerAnimatorDriver.ClassifyActivityId("tea_harvest Shan Tuyet"));
                Assert.AreEqual(VillagerAnimatorDriver.ActivityFishRaft, VillagerAnimatorDriver.ClassifyActivityId("fish_raft on Song Gam"));
                Assert.AreEqual(VillagerAnimatorDriver.ActivityConverse, VillagerAnimatorDriver.ClassifyActivityId("converse over coffee"));
                Assert.AreEqual(VillagerAnimatorDriver.ActivityWeaveCraft, VillagerAnimatorDriver.ClassifyActivityId("weave_craft indigo brocade"));
                Assert.AreEqual(VillagerAnimatorDriver.ActivityMusicFluteLute, VillagerAnimatorDriver.ClassifyActivityId("music_flute_lute Hat Then"));

                // Sample 32 stride steps of multi-joint walking gait -> verify non-negative knee bend & grounded pelvis
                float maxKneeFlex = 0f;
                for (int step = 0; step < 32; step++)
                {
                    driver.TickLocomotion(2.2f, "walking QL279", null, 0.033f);
                    Assert.GreaterOrEqual(driver.LastLeftKneeFlexionDeg, 0f);
                    Assert.GreaterOrEqual(driver.LastRightKneeFlexionDeg, 0f);
                    Assert.That(driver.LastComputedPelvisY, Is.InRange(0.76f, 0.90f));
                    maxKneeFlex = Mathf.Max(maxKneeFlex, Mathf.Max(driver.LastLeftKneeFlexionDeg, driver.LastRightKneeFlexionDeg));
                }
                Assert.Greater(maxKneeFlex, 15f);

                // Stationary craft/music animation pose
                for (int step = 0; step < 16; step++)
                {
                    driver.TickLocomotion(0f, "music_flute_lute", null, 0.05f);
                }
                Assert.AreEqual(VillagerAnimatorDriver.ActivityMusicFluteLute, driver.ActiveActivityId);
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }

        private static GameObject BuildTestHumanoidHierarchy(
            out GameObject hatSocket,
            out GameObject glassesSocket,
            out GameObject leftPropSocket,
            out GameObject rightPropSocket,
            out GameObject backPackSocket)
        {
            GameObject root = new GameObject("VillagerHumanoidRoot");
            GameObject hips = CreateBone(root.transform, "Hips", new Vector3(0f, 0.84f, 0f));
            GameObject spine = CreateBone(hips.transform, "Spine", new Vector3(0f, 0.06f, 0f));
            GameObject chest = CreateBone(spine.transform, "Chest", new Vector3(0f, 0.18f, 0f));
            GameObject neck = CreateBone(chest.transform, "Neck", new Vector3(0f, 0.26f, 0f));
            GameObject head = CreateBone(neck.transform, "Head", new Vector3(0f, 0.08f, 0f));

            CreateBone(head.transform, "Jaw", new Vector3(0f, 0.042f, 0.036f));
            CreateBone(head.transform, "EyeL", new Vector3(-0.038f, 0.116f, 0.098f));
            CreateBone(head.transform, "EyeR", new Vector3(0.038f, 0.116f, 0.098f));

            hatSocket = CreateBone(head.transform, "HeadHatSocket", new Vector3(0f, 0.215f, 0f));
            glassesSocket = CreateBone(head.transform, "FaceGlassesSocket", new Vector3(0f, 0.116f, 0.112f));
            GameObject scarf0 = CreateBone(head.transform, "HeadscarfTail_0", new Vector3(0f, 0.135f, -0.112f));
            CreateBone(scarf0.transform, "HeadscarfTail_1", new Vector3(0f, -0.13f, -0.012f));

            GameObject lSh = CreateBone(chest.transform, "LeftShoulder", new Vector3(-0.065f, 0.22f, 0f));
            GameObject lUpArm = CreateBone(lSh.transform, "LeftUpperArm", new Vector3(-0.115f, -0.01f, 0f));
            GameObject lLoArm = CreateBone(lUpArm.transform, "LeftLowerArm", new Vector3(0f, -0.23f, 0f));
            GameObject lHand = CreateBone(lLoArm.transform, "LeftHand", new Vector3(0f, -0.21f, 0f));
            leftPropSocket = CreateBone(lHand.transform, "LeftHandPropSocket", new Vector3(0f, -0.05f, 0.055f));

            GameObject rSh = CreateBone(chest.transform, "RightShoulder", new Vector3(0.065f, 0.22f, 0f));
            GameObject rUpArm = CreateBone(rSh.transform, "RightUpperArm", new Vector3(0.115f, -0.01f, 0f));
            GameObject rLoArm = CreateBone(rUpArm.transform, "RightLowerArm", new Vector3(0f, -0.23f, 0f));
            GameObject rHand = CreateBone(rLoArm.transform, "RightHand", new Vector3(0f, -0.21f, 0f));
            rightPropSocket = CreateBone(rHand.transform, "RightHandPropSocket", new Vector3(0f, -0.05f, 0.055f));

            backPackSocket = CreateBone(chest.transform, "BackPackSocket", new Vector3(0f, 0.13f, -0.118f));

            GameObject lUpLeg = CreateBone(hips.transform, "LeftUpperLeg", new Vector3(-0.095f, 0f, 0f));
            GameObject lLoLeg = CreateBone(lUpLeg.transform, "LeftLowerLeg", new Vector3(0f, -0.39f, 0f));
            GameObject lFoot = CreateBone(lLoLeg.transform, "LeftFoot", new Vector3(0f, -0.39f, 0f));
            CreateBone(lFoot.transform, "LeftToes", new Vector3(0f, -0.045f, 0.09f));

            GameObject rUpLeg = CreateBone(hips.transform, "RightUpperLeg", new Vector3(0.095f, 0f, 0f));
            GameObject rLoLeg = CreateBone(rUpLeg.transform, "RightLowerLeg", new Vector3(0f, -0.39f, 0f));
            GameObject rFoot = CreateBone(rLoLeg.transform, "RightFoot", new Vector3(0f, -0.39f, 0f));
            CreateBone(rFoot.transform, "RightToes", new Vector3(0f, -0.045f, 0.09f));

            CreateBone(hips.transform, "TunicHemFront", new Vector3(0f, 0.04f, 0.088f));
            CreateBone(hips.transform, "TunicHemBack", new Vector3(0f, 0.04f, -0.088f));
            GameObject sash0 = CreateBone(spine.transform, "SashTail_0", new Vector3(0.115f, 0.03f, -0.088f));
            CreateBone(sash0.transform, "SashTail_1", new Vector3(0f, -0.14f, -0.01f));

            return root;
        }

        private static GameObject CreateBone(Transform parent, string name, Vector3 localPos)
        {
            GameObject go = new GameObject(name);
            go.transform.SetParent(parent, worldPositionStays: false);
            go.transform.localPosition = localPos;
            return go;
        }
    }
}
