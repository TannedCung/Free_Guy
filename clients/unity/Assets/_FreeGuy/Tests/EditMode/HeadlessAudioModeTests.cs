using System.Collections.Generic;
using FreeGuy.Audio;
using FreeGuy.CameraSystem;
using FreeGuy.Gameplay;
using FreeGuy.Mechanics;
using FreeGuy.Simulation;
using FreeGuy.World;
using NUnit.Framework;
using UnityEngine;

namespace FreeGuy.Tests.EditMode
{
    public sealed class HeadlessAudioModeTests
    {
        private static List<Camera> DisableExistingCameras()
        {
            Camera[] all = Camera.allCameras;
            List<Camera> disabled = new List<Camera>(all.Length);
            for (int i = 0; i < all.Length; i++)
            {
                if (all[i] != null && all[i].enabled)
                {
                    all[i].enabled = false;
                    disabled.Add(all[i]);
                }
            }
            return disabled;
        }

        private static void RestoreDisabledCameras(List<Camera> disabled)
        {
            if (disabled == null) return;
            for (int i = 0; i < disabled.Count; i++)
            {
                if (disabled[i] != null)
                {
                    disabled[i].enabled = true;
                }
            }
        }

        private static void CleanupSpawnedVillagers(SimulationAgentManager agentManager)
        {
            if (agentManager == null)
            {
                return;
            }
            for (int i = 0; i < agentManager.Agents.Count; i++)
            {
                SimulationAgentManager.VillagerEntity v = agentManager.Agents[i];
                if (v != null && v.RootTransform != null)
                {
                    Object.DestroyImmediate(v.RootTransform.gameObject);
                }
            }
        }

        [Test]
        public void SetHeadlessMode_DisablesCameraAndThrottlesTo10Hz_ThenRestoresOnWake()
        {
            int savedTargetFps = Application.targetFrameRate;
            int savedVSync = QualitySettings.vSyncCount;
            List<Camera> disabledExisting = DisableExistingCameras();

            GameObject camGo = new GameObject("TestMainCamera");
            camGo.tag = "MainCamera";
            Camera cam = camGo.AddComponent<Camera>();
            camGo.transform.position = new Vector3(-220f, 110f, 140f);

            GameObject bridgeGo = new GameObject("SimulationBridge");
            SimulationBridgeController bridge = bridgeGo.AddComponent<SimulationBridgeController>();
            FreeGuyCameraDirector cameraDirector = bridgeGo.AddComponent<FreeGuyCameraDirector>();
            SimulationAgentManager agentManager = bridgeGo.AddComponent<SimulationAgentManager>();
            bridgeGo.AddComponent<PlayerAvatarController>();
            WebSpatialAudioDirector audioDirector = bridgeGo.AddComponent<WebSpatialAudioDirector>();

            try
            {
                cameraDirector.SetTargetCamera(cam);
                bridge.BootstrapWorldBundle();

                bridge.SetHeadlessMode("1");
                Assert.IsTrue(bridge.IsHeadlessMode);
                Assert.IsFalse(cam.enabled);
                Assert.IsNull(Camera.main);
                Assert.AreEqual(10, Application.targetFrameRate);
                Assert.AreEqual(0, QualitySettings.vSyncCount);
                Assert.AreSame(cam, audioDirector.ListenerCamera);
                Assert.IsTrue(cameraDirector.IsHeadlessMode);

                bridge.SetHeadlessMode("0");
                Assert.IsFalse(bridge.IsHeadlessMode);
                Assert.IsTrue(cam.enabled);
                Assert.AreEqual(-1, Application.targetFrameRate);
                Assert.IsFalse(cameraDirector.IsHeadlessMode);
            }
            finally
            {
                CleanupSpawnedVillagers(agentManager);
                Object.DestroyImmediate(bridgeGo);
                Object.DestroyImmediate(camGo);
                RestoreDisabledCameras(disabledExisting);
                Application.targetFrameRate = savedTargetFps;
                QualitySettings.vSyncCount = savedVSync;
            }
        }

        [Test]
        public void FollowVillager_UpdatesDisabledCameraPoseAsVillagerMoves_WithoutRendering()
        {
            int savedTargetFps = Application.targetFrameRate;
            int savedVSync = QualitySettings.vSyncCount;
            List<Camera> disabledExisting = DisableExistingCameras();

            GameObject camGo = new GameObject("TestFollowMainCamera");
            camGo.tag = "MainCamera";
            Camera cam = camGo.AddComponent<Camera>();
            camGo.transform.position = new Vector3(0f, 58f, -10f);

            GameObject bridgeGo = new GameObject("SimulationBridge");
            SimulationBridgeController bridge = bridgeGo.AddComponent<SimulationBridgeController>();
            FreeGuyCameraDirector cameraDirector = bridgeGo.AddComponent<FreeGuyCameraDirector>();
            SimulationAgentManager agentManager = bridgeGo.AddComponent<SimulationAgentManager>();
            bridgeGo.AddComponent<PlayerAvatarController>();
            WebSpatialAudioDirector audioDirector = bridgeGo.AddComponent<WebSpatialAudioDirector>();

            try
            {
                cameraDirector.SetTargetCamera(cam);
                audioDirector.SetListenerCamera(cam);

                agentManager.SyncPersonas(new[]
                {
                    new PersonaStatePayload
                    {
                        persona_id = "ba_luyen",
                        name = "Bà Luyến",
                        occupation = "Shan Tuyết Tea Elder",
                        x = 0f,
                        y = 50f,
                        z = 0f,
                        speed_m_per_s = 4.0f,
                        current_activity = "Walking across terrace"
                    }
                });

                SimulationAgentManager.VillagerEntity villager = agentManager.TryGetAgent("ba_luyen");
                Assert.IsNotNull(villager);
                Assert.IsNotNull(villager.RootTransform);

                bridge.FollowVillager("ba_luyen");
                bridge.SetHeadlessMode("1");

                Assert.IsTrue(bridge.IsHeadlessMode);
                Assert.IsFalse(cam.enabled);
                Assert.AreSame(villager.RootTransform, cameraDirector.FollowTarget);

                // Seed initial smoothed follow camera pose, then walk villager +25m East/+12m North
                cameraDirector.StepCamera(0.1f);
                Vector3 initialCamPos = cam.transform.position;

                agentManager.UpdateOfflinePersonaMotion(
                    "ba_luyen",
                    new Vector3(25f, 50f, 12f),
                    0.42f,
                    5.5f,
                    "Strolling along river path");

                for (int step = 0; step < 18; step++)
                {
                    agentManager.StepAgents(0.1f);
                    cameraDirector.StepCamera(0.1f);
                    audioDirector.StepAudio(0.1f);
                }

                Assert.IsFalse(cam.enabled, "Camera rendering must remain disabled during headless follow.");
                Assert.Greater(
                    Vector3.Distance(cam.transform.position, initialCamPos),
                    5.0f,
                    "Follow camera must track the moving villager even while Camera.enabled == false.");
                Assert.AreSame(cam, audioDirector.ListenerCamera);
                Assert.Less(
                    Vector3.Distance(audioDirector.ListenerCamera.transform.position, cam.transform.position),
                    1e-4f);

                bridge.FollowVillager("");
                Assert.IsNull(cameraDirector.FollowTarget);
                Assert.AreEqual(FreeGuyCameraDirector.CameraMode.OrbitPreset, cameraDirector.CurrentMode);
            }
            finally
            {
                CleanupSpawnedVillagers(agentManager);
                Object.DestroyImmediate(bridgeGo);
                Object.DestroyImmediate(camGo);
                RestoreDisabledCameras(disabledExisting);
                Application.targetFrameRate = savedTargetFps;
                QualitySettings.vSyncCount = savedVSync;
            }
        }

        [Test]
        public void CoupledWorkshop_HeadlessStep_AdvancesWheelAndHammerStrikesWithoutSparkChurn()
        {
            GameObject go = new GameObject("WorkshopHeadlessTest");
            CoupledWorkshopController workshop = go.AddComponent<CoupledWorkshopController>();

            try
            {
                workshop.SetSluiceOpening(0.95f);
                workshop.ApplyHeadlessState(true);
                Assert.IsTrue(workshop.IsHeadlessMode);

                for (int i = 0; i < 80; i++)
                {
                    workshop.StepMechanics(0.05f);
                }

                Assert.Greater(workshop.WheelRpm, 5.0f);
                Assert.Greater(workshop.HammerStrikeCount, 0);

                workshop.ApplyHeadlessState(false);
                Assert.IsFalse(workshop.IsHeadlessMode);
            }
            finally
            {
                Object.DestroyImmediate(go);
            }
        }
    }
}
