using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using FreeGuy.Atmosphere;
using FreeGuy.Audio;
using FreeGuy.CameraSystem;
using FreeGuy.Gameplay;
using FreeGuy.Mechanics;
using FreeGuy.World;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace FreeGuy.Simulation
{
    /// <summary>
    /// Attached to the root GameObject named "SimulationBridge".
    /// Bootstraps Na Hang's compiled world vectors, seeds the 8 patrolling villagers + 6 stationed Master Craft Artisans,
    /// orchestrates emergent villager-to-villager Ghibli social encounters, simulation pace (0x/1x/2x), Whisper prompts,
    /// ~10 Hz zero-GC world-space thought/speech bubble viewport projection, [C] architectural cutaway, 0-100% sluice flow,
    /// 1.8m close-up craft station focus tour, and coupled foley.
    /// </summary>
    [DefaultExecutionOrder(30)]
    public sealed class SimulationBridgeController : MonoBehaviour
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern void FreeGuyJS_EmitEvent(string eventType, string jsonPayload);

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_ConnectSimSocket(string wsUrl);

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_SendSimMessage(string jsonMessage);

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_CloseSimSocket();
#endif

        [Serializable]
        private class SimulationContextMessage
        {
            public string simId = "";
            public string jwtToken = "";
            public string wsUrl = "";
            public bool isSimAdmin = false;
        }

        [Serializable]
        private class AgentListWrapper
        {
            public PersonaStatePayload[] agents = Array.Empty<PersonaStatePayload>();
        }

        [Serializable]
        private sealed class VillagerSelectedEventPayload
        {
            public string persona_id = "";
            public string personaId = "";
            public string id = "";
            public string name = "";
            public string displayName = "";
            public string occupation = "";
            public string role = "";
            public string ethnic_group = "";
            public string ethnicGroup = "";
            public string station_id = "";
            public string stationId = "";
            public string station_name = "";
            public string stationName = "";
            public string current_activity = "";
            public string activity = "";
            public string currently = "";
            public string pronunciatio = "";
            public string latest_utterance = "";
            public string heritage_note = "";
            public string heritageNote = "";
            public string acoustic_cue = "";
            public string acousticCue = "";
            public string current_landmark_id = "";
            public string chatting_with = "";
            public string chattingWith = "";
            public bool is_artisan;
            public float x;
            public float y;
            public float z;
            public int tile_x;
            public int tile_y;
            public int tileX;
            public int tileY;
        }

        [Serializable]
        private sealed class ArtisanFocusedEventPayload
        {
            public string station_id = "";
            public string stationId = "";
            public string station_name = "";
            public string stationName = "";
            public string persona_id = "";
            public string personaId = "";
            public string id = "";
            public string name = "";
            public string occupation = "";
            public string ethnic_group = "";
            public string ethnicGroup = "";
            public string activity = "";
            public string pronunciatio = "";
            public string latest_utterance = "";
            public string heritage_note = "";
            public string heritageNote = "";
            public string acoustic_cue = "";
            public string acousticCue = "";
            public bool cutaway_recommended;
        }

        [Serializable]
        private sealed class GhibliCornerVillagerJson
        {
            public string id = "";
            public string name = "";
            public string shortName = "";
            public string fullName = "";
            public string occupation = "";
            public string cornerId = "";
            public string landmarkId = "";
            public string emoji = "";
            public string walkActivity = "";
            public string stationActivity = "";
            public string utterance = "";
            public string ageTier = "adult";
            public float heightM = 1.65f;
            public string bodyBuild = "average";
            public float widthScale = 1.0f;
            public string glasses = "none";
            public string hatType = "none";
            public string hatColorHex = "";
            public string attireStyle = "tay_cham_indigo_tunic";
            public string primaryClothHex = "";
            public string secondaryClothHex = "";
            public string accentClothHex = "";
            public string trouserHex = "";
            public string shoeHex = "";
            public string heldProp = "none";
            public string stationPose = "";
            public float walkSpeedMps = 1.20f;
            public float initialU = 0.25f;
        }

        [Serializable]
        private sealed class GhibliVillagersEveryCornerResourceJson
        {
            public string schemaVersion = "1.0.0";
            public string regionSlug = "na_hang";
            public string coordinateSystem = "unity_left_handed_y_up";
            public GhibliCornerVillagerJson[] villagers = Array.Empty<GhibliCornerVillagerJson>();
        }

        [Serializable]
        private sealed class WhisperCommandPayload
        {
            public string persona_id = "";
            public string personaId = "";
            public string id = "";
            public string thought = "";
            public string whisper = "";
            public string prompt = "";
            public string utterance = "";
        }

        private struct OfflinePatrolState
        {
            public string PersonaId;
            public Vector3[] LoopKnots;
            public float LoopLengthM;
            public float WalkSpeedMps;
            public float NormalizedU;
            public float PauseRemainingSec;
            public float StationDurationSec;
            public float StationU0;
            public float StationU1;
            public int LastStationIndex;
            public string WalkActivity;
            public string StationActivity;
        }

        private struct MasterArtisanStationDef
        {
            public string StationId;
            public string PersonaId;
            public string Name;
            public string Title;
            public string EthnicGroup;
            public string StationLandmarkName;
            public string LandmarkId;
            public string Emoji;
            public string Activity;
            public string Utterance;
            public string HeritageNote;
            public string AcousticCue;
            public Vector3 WorldFootPos;
            public float YawRad;
            public Vector3 CloseUpCamPos;
            public Vector3 CloseUpLookTarget;
            public bool UseDynamicBlacksmithAnchor;
            public PersonaAppearancePayload Appearance;
        }

        private struct SocialDialogueExchange
        {
            public string LineA;
            public string LineB;
        }

        private struct SocialEncounterSlot
        {
            public bool Active;
            public string PersonaIdA;
            public string PersonaIdB;
            public string NameA;
            public string NameB;
            public Vector3 StandPosA;
            public Vector3 StandPosB;
            public float YawRadA;
            public float YawRadB;
            public string LineA;
            public string LineB;
            public string ChatActivityA;
            public string ChatActivityB;
            public string SavedUtteranceA;
            public string SavedUtteranceB;
            public string SavedActivityA;
            public string SavedActivityB;
            public float RemainingSec;
        }

        private struct PairCooldownSlot
        {
            public bool Active;
            public string PersonaIdA;
            public string PersonaIdB;
            public float RemainingSec;
        }

        private struct WhisperOverrideSlot
        {
            public bool Active;
            public string PersonaId;
            public string RawThought;
            public string BubbleUtterance;
            public string ActivityLabel;
            public string SavedEmoji;
            public string SavedUtterance;
            public float RemainingSec;
        }

        private const float SocialTriggerRadiusM = 6.5f;
        private const float SocialTriggerRadiusSq = SocialTriggerRadiusM * SocialTriggerRadiusM;
        private const float SocialConversationDurationSec = 7.0f;
        private const float SocialPairCooldownSec = 18.0f;
        private const float SocialStandoffHalfGapM = 1.12f;
        private const float MaxBubbleDistanceM = 105.0f;
        private const float BubbleEmitIntervalSec = 0.09f;

        private static readonly SocialDialogueExchange[] CuratedGhibliExchanges =
        {
            new SocialDialogueExchange
            {
                LineA = "Sương sớm hồ Na Hang dịu quá, búp chè Shan Tuyết nay ngọt hậu lắm!",
                LineB = "Ừ, pha ấm trà nóng bên hiên sàn rồi mình cùng dệt nốt tấm thổ cẩm nhé!"
            },
            new SocialDialogueExchange
            {
                LineA = "Nghe tiếng cọn nước tre bên bờ Sông Gâm quay đều thấy lòng yên ả ghê.",
                LineB = "Nước đầu nguồn trong vắt, chiều nay ghé xưởng cưa xem búa máy rèn dao nhé!"
            },
            new SocialDialogueExchange
            {
                LineA = "Tối nay sân cây nêu thắp đèn lồng tre, nhớ mang đàn Tính sang hát Then nha!",
                LineB = "Nhất định rồi, tiếng đàn Tính vang giữa sương núi nghe ấm cả bản mình."
            },
            new SocialDialogueExchange
            {
                LineA = "Nắng chiều nhuộm vàng vách đá Cọc Vài, phơi mẻ vải chàm lên màu đẹp tuyệt!",
                LineB = "Thảo nào hương chàm rừng thoảng khắp lối bậc thang bản Tày mình."
            },
            new SocialDialogueExchange
            {
                LineA = "Bếp củi lò men lá thơm mùi hai mươi vị thảo mộc rừng Sinh Long quá!",
                LineB = "Mùa này sương xuống se lạnh, quây quần bên bếp hồng kể chuyện bản làng là nhất."
            },
            new SocialDialogueExchange
            {
                LineA = "Gió núi thổi qua đồi hoa dại, tối nay đom đóm lại bay đầy bãi cỏ ven suối!",
                LineB = "Đẹp như tranh vẽ ấy, lát xong việc mình dạo xuống bến thuyền ngắm sao nhé."
            }
        };

        [SerializeField] private TextAsset worldVectorsJsonAsset = null;
        [SerializeField] private TextAsset terrainCoreRawAsset = null;
        [SerializeField] private Texture2D scatterDensityTexture = null;
        [SerializeField] private GameObject scooterCorridorPrefab = null;
        [SerializeField] private GameObject boatCorridorPrefab = null;
        [SerializeField] private GhibliAtmosphereController atmosphereController = null;
        [SerializeField] private SimulationAgentManager agentManager = null;
        [SerializeField] private FaunaHabitatController faunaController = null;
        [SerializeField] private KineticCorridorSystem corridorSystem = null;
        [SerializeField] private InstancedBiomeRenderer biomeRenderer = null;
        [SerializeField] private FreeGuyCameraDirector cameraDirector = null;
        [SerializeField] private PlayerAvatarController playerController = null;
        [SerializeField] private WebSpatialAudioDirector audioDirector = null;
        [SerializeField] private CoupledWorkshopController coupledWorkshop = null;
        [SerializeField] private SharedGhibliDetailDirector sharedDetailDirector = null;
        [SerializeField] private GhibliVividPondKoiDirector vividPondKoiDirector = null;
        [SerializeField] private Volume globalPostProcessVolume = null;
        [SerializeField] private GhibliVolumeDirector volumeDirector = null;
        [SerializeField] private GhibliWorldVfxDirector worldVfxDirector = null;
        [SerializeField] private GhibliTactileVfxDirector tactileVfxDirector = null;

        private WorldVectorsManifest _manifest;
        private WorldHeightSampler _heightSampler;
        private GeoProjector _projector;
        private DynamicSceneryAnimator _sceneryAnimator;
        private string _activeSimId = "";
        private string _cachedGraphicsApi = "WebGL2";
        private float _telemetryTimer;
        private float _bubbleEmitTimer;
        private bool _forceImmediateBubbleEmit = true;
        private bool _receivedLiveBackendFrame;
        private bool _dropModeActive;
        private bool _hasPointerDown;
        private Vector3 _pointerDownScreenPos;
        private PersonaStatePayload[] _offlinePersonas;
        private PersonaStatePayload[] _masterArtisanPayloads = Array.Empty<PersonaStatePayload>();
        private OfflinePatrolState[] _offlinePatrols = Array.Empty<OfflinePatrolState>();
        private MasterArtisanStationDef[] _masterArtisans = Array.Empty<MasterArtisanStationDef>();

        private readonly SocialEncounterSlot[] _socialEncounters = new SocialEncounterSlot[16];
        private readonly PairCooldownSlot[] _pairCooldowns = new PairCooldownSlot[48];
        private readonly WhisperOverrideSlot[] _whisperOverrides = new WhisperOverrideSlot[32];
        private readonly StringBuilder _bubbleJsonSb = new StringBuilder(12288);
        private readonly StringBuilder _rosterJsonSb = new StringBuilder(12288);
        private int _nextDialogueExchangeIndex;
        private float _simulationSpeedMultiplier = 1.0f;

        private bool _manualDiurnalOverride;
        private bool _manualWeatherOverride;
        private bool _cutawayOpen;
        private float _sluiceOpening01 = 0.85f;
        private float _lastCutawayCommandTime = -10f;
        private string _focusedStationId = "";
        private int _activeQualityLevel = 1;
        private GameObject _cumulusCloudRingObject;
        private GameObject _switchyardMicroObject;
        private Vector2 _switchyardCenterXZ;
        private bool _hasSwitchyardCenter;
        private bool _switchyardMicroVisible = true;
        private Camera _cachedBridgeCamera;
        private bool _isHeadlessMode;
        private int _savedVSyncCount = 1;
        private bool _savedVSyncCaptured;
        private string _lastEmittedRosterJson;

        public bool IsCutawayOpen => coupledWorkshop != null ? coupledWorkshop.IsCutawayOpen : _cutawayOpen;
        public float CurrentSluiceOpening => coupledWorkshop != null ? coupledWorkshop.SluiceOpening : _sluiceOpening01;
        public string FocusedStationId => _focusedStationId;
        public float SimulationSpeedMultiplier => _simulationSpeedMultiplier;
        public bool IsHeadlessMode => _isHeadlessMode;

        private void Start()
        {
            BootstrapWorldBundle();
            SetQualityTier(ResolveBootQualityTier());
            ApplyUrlBootQueryHooks();

            _cachedGraphicsApi = SystemInfo.graphicsDeviceType.ToString();
            string readyJson = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"renderer\":\"unity6_urp\",\"graphicsApi\":\"{0}\",\"status\":\"ready\"}}",
                _cachedGraphicsApi);
            EmitToReact("unity_ready", readyJson);
        }

        public void SetQualityTier(string tierName)
        {
            ResolveBridgeSubsystemRefs();

            string normalized = string.IsNullOrEmpty(tierName) ? "balanced" : tierName.Trim().ToLowerInvariant();
            int level = normalized == "fast" ? 0 : (normalized == "high" ? 2 : 1);
            _activeQualityLevel = level;

            Shader.SetGlobalFloat("_FreeGuyQualityLevel", level);
            if (biomeRenderer != null)
            {
                biomeRenderer.SetQualityLevel(level);
            }
            if (sharedDetailDirector != null)
            {
                sharedDetailDirector.SetQualityLevel(level);
            }
            if (faunaController != null)
            {
                faunaController.SetQualityLevel(level);
                faunaController.SetDistanceCullBudget(
                    level <= 0 ? 185.0f : (level == 1 ? 220.0f : 360.0f),
                    20.0f);
            }
            if (_sceneryAnimator != null)
            {
                _sceneryAnimator.SetQualityLevel(level);
            }
            if (agentManager != null)
            {
                agentManager.SetQualityLevel(level);
                agentManager.SetDistanceCullBudget(
                    level <= 0 ? 280.0f : (level == 1 ? 420.0f : 580.0f),
                    level <= 0 ? 30.0f : (level == 1 ? 35.0f : 40.0f));
            }
            if (_cumulusCloudRingObject != null)
            {
                _cumulusCloudRingObject.SetActive(level >= 1);
            }

            UniversalRenderPipelineAsset urpAsset =
                QualitySettings.renderPipeline as UniversalRenderPipelineAsset
                ?? GraphicsSettings.currentRenderPipeline as UniversalRenderPipelineAsset;
            if (urpAsset != null)
            {
                if (level == 0)
                {
                    urpAsset.renderScale = 0.75f;
                    urpAsset.msaaSampleCount = 1;
                    urpAsset.supportsHDR = false;
                    urpAsset.supportsCameraDepthTexture = false;
                    urpAsset.colorGradingMode = ColorGradingMode.LowDynamicRange;
                    urpAsset.shadowDistance = 0f;
                    urpAsset.shadowCascadeCount = 1;
                }
                else if (level == 1)
                {
                    urpAsset.renderScale = normalized == "balanced_low" ? 0.85f : 1.0f;
                    urpAsset.msaaSampleCount = 1;
                    urpAsset.upscalingFilter = UpscalingFilterSelection.Auto;
                    urpAsset.supportsHDR = true;
                    urpAsset.supportsCameraDepthTexture = true;
                    urpAsset.colorGradingMode = ColorGradingMode.HighDynamicRange;
                    urpAsset.shadowDistance = normalized == "balanced_low" ? 210f : 280f;
                    urpAsset.shadowCascadeCount = 2;
                }
                else
                {
                    urpAsset.renderScale = 1.0f;
                    urpAsset.msaaSampleCount = 2;
                    urpAsset.upscalingFilter = UpscalingFilterSelection.Auto;
                    urpAsset.supportsHDR = true;
                    urpAsset.supportsCameraDepthTexture = true;
                    urpAsset.colorGradingMode = ColorGradingMode.HighDynamicRange;
                    urpAsset.shadowDistance = 520f;
                    urpAsset.shadowCascadeCount = 4;
                }
            }

            Light[] lights = FindObjectsByType<Light>(FindObjectsSortMode.None);
            for (int i = 0; i < lights.Length; i++)
            {
                if (lights[i] != null && lights[i].type == LightType.Directional)
                {
                    lights[i].shadows = level == 0
                        ? LightShadows.None
                        : LightShadows.Soft;
                    break;
                }
            }

            Camera mainCam = Camera.main;
            if (mainCam != null)
            {
                _cachedBridgeCamera = mainCam;
            }
            else if (_cachedBridgeCamera == null && cameraDirector != null && cameraDirector.TargetCamera != null)
            {
                _cachedBridgeCamera = cameraDirector.TargetCamera;
            }
            if (mainCam != null && mainCam.TryGetComponent(out UniversalAdditionalCameraData camData))
            {
                camData.renderPostProcessing = level >= 1;
                if (level == 0)
                {
                    camData.antialiasing = AntialiasingMode.None;
                }
                else if (level == 1)
                {
                    camData.antialiasing = AntialiasingMode.FastApproximateAntialiasing;
                }
                else
                {
                    camData.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;
                    camData.antialiasingQuality = AntialiasingQuality.Medium;
                }
            }

            Volume[] volumes = FindObjectsByType<Volume>(FindObjectsSortMode.None);
            for (int i = 0; i < volumes.Length; i++)
            {
                if (volumes[i] != null && volumes[i].isGlobal)
                {
                    volumes[i].enabled = level >= 1;
                }
            }
            if (volumeDirector != null)
            {
                volumeDirector.SetQualityLevel(level);
            }
            if (worldVfxDirector != null)
            {
                worldVfxDirector.SetQualityLevel(level);
            }
            if (tactileVfxDirector != null)
            {
                tactileVfxDirector.SetQualityLevel(level);
            }
            UpdateSwitchyardMicroVisibility();
        }

        /// <summary>
        /// Smoothly nudges URP <c>renderScale</c> (clamped [0.75..1.0]) from the browser's
        /// dynamic iGPU frame-rate governor without changing geometry/shader quality tier.
        /// </summary>
        public void SetDynamicRenderScale(string scaleStr)
        {
            if (string.IsNullOrEmpty(scaleStr)) return;
            if (!float.TryParse(
                    scaleStr.Trim(),
                    NumberStyles.Float,
                    CultureInfo.InvariantCulture,
                    out float requested))
            {
                return;
            }
            float clamped = Mathf.Clamp(requested, 0.75f, 1.0f);
            UniversalRenderPipelineAsset urpAsset =
                QualitySettings.renderPipeline as UniversalRenderPipelineAsset
                ?? GraphicsSettings.currentRenderPipeline as UniversalRenderPipelineAsset;
            if (urpAsset != null && Mathf.Abs(urpAsset.renderScale - clamped) > 0.005f)
            {
                urpAsset.renderScale = clamped;
            }
        }

        private static string ResolveBootQualityTier()
        {
            string url = Application.absoluteURL;
            if (!string.IsNullOrEmpty(url))
            {
                if (TryReadUrlQueryParam(url, "capture", out string capVal) && capVal == "1")
                {
                    return "high";
                }
                if (TryReadUrlQueryParam(url, "quality", out string qualVal) && !string.IsNullOrEmpty(qualVal))
                {
                    string norm = qualVal.Trim().ToLowerInvariant();
                    if (norm == "fast" || norm == "balanced" || norm == "high")
                    {
                        return norm;
                    }
                }
            }
            return "balanced";
        }

        public void BootstrapWorldBundle()
        {
            Application.runInBackground = true;
            ResolveBridgeSubsystemRefs();

            if (worldVectorsJsonAsset != null && !string.IsNullOrEmpty(worldVectorsJsonAsset.text))
            {
                _manifest = JsonUtility.FromJson<WorldVectorsManifest>(worldVectorsJsonAsset.text);
            }
            else
            {
                _manifest = new WorldVectorsManifest();
            }

            _projector = new GeoProjector(_manifest.meta);
            byte[] rawBytes = terrainCoreRawAsset != null ? terrainCoreRawAsset.bytes : null;
            _heightSampler = new WorldHeightSampler(rawBytes, _manifest);

            ResolveWorkshopAndSceneryRefs();
            DisableSmallInteriorWorkshopShadows();
            if (atmosphereController != null &&
                _manifest.breeze_and_komorebi != null &&
                _manifest.breeze_and_komorebi.windField != null)
            {
                SharedWindFieldSpec wf = _manifest.breeze_and_komorebi.windField;
                atmosphereController.ConfigureSharedWindSpec(
                    wf.clearWindStrength,
                    wf.sunnyBreezeWindStrength,
                    wf.DefaultDirectionXZ);
            }
            _masterArtisans = BuildMasterCraftArtisans();
            _masterArtisanPayloads = BuildMasterArtisanPayloads(_masterArtisans, in _projector, coupledWorkshop);

            if (agentManager != null)
            {
                agentManager.ConfigureWorld(_heightSampler, in _projector);
                _offlinePersonas = BuildDefaultNaHangPersonas(
                    _heightSampler,
                    in _projector,
                    out _offlinePatrols);
                agentManager.SyncPersonas(_offlinePersonas, isOfflineSeed: true, pruneUnlistedOfflineDefaults: false);
                SyncMasterArtisans();
            }
            if (corridorSystem != null && _manifest.kinetic_corridors != null && _manifest.kinetic_corridors.Length > 0)
            {
                corridorSystem.SetHeightSampler(_heightSampler);
                GameObject scooterPfb = scooterCorridorPrefab != null ? scooterCorridorPrefab : CreateRuntimeVehicleTemplate(isBoat: false);
                GameObject boatPfb = boatCorridorPrefab != null ? boatCorridorPrefab : CreateRuntimeVehicleTemplate(isBoat: true);
                corridorSystem.InitializeCorridors(_manifest.kinetic_corridors, scooterPfb, boatPfb);
            }
            if (faunaController != null)
            {
                faunaController.SetHeightSampler(_heightSampler);
                faunaController.SyncEcologicalZones(_manifest.ecological_zones);
            }
            if (biomeRenderer != null && scatterDensityTexture != null)
            {
                biomeRenderer.BuildChunksFromScatterMap(scatterDensityTexture, _heightSampler, _manifest);
            }
            if (sharedDetailDirector != null)
            {
                sharedDetailDirector.BuildFromManifest(_heightSampler);
            }
            if (vividPondKoiDirector != null)
            {
                vividPondKoiDirector.Initialize(null, _heightSampler);
            }
            if (cameraDirector != null)
            {
                cameraDirector.ConfigurePresets(_manifest.camera_presets, _heightSampler);
            }
            if (playerController != null)
            {
                playerController.ConfigureWorld(_heightSampler, in _projector, this);
            }
            if (audioDirector != null)
            {
                audioDirector.SetHeightSampler(_heightSampler);
                if (coupledWorkshop != null)
                {
                    audioDirector.SetWorkshopOrigin(coupledWorkshop.SawmillFocusTarget);
                }
            }
            if (volumeDirector != null)
            {
                volumeDirector.Configure(globalPostProcessVolume, atmosphereController);
            }
            if (worldVfxDirector != null)
            {
                worldVfxDirector.Configure(atmosphereController, _heightSampler, coupledWorkshop, _sceneryAnimator);
            }
            if (tactileVfxDirector != null)
            {
                tactileVfxDirector.Configure(_heightSampler, atmosphereController);
            }

            _cumulusCloudRingObject = GameObject.Find("CumulusCloudRing_28");
            _switchyardMicroObject = GameObject.Find("Switchyard_220kV_MicroDetails");
            if (_switchyardMicroObject != null && _switchyardMicroObject.TryGetComponent(out Renderer swRenderer))
            {
                Vector3 c = swRenderer.bounds.center;
                _switchyardCenterXZ = new Vector2(c.x, c.z);
                _hasSwitchyardCenter = true;
            }
            _cachedBridgeCamera = (cameraDirector != null && cameraDirector.TargetCamera != null)
                ? cameraDirector.TargetCamera
                : Camera.main;
            if (_cachedBridgeCamera != null)
            {
                if (audioDirector != null)
                {
                    audioDirector.SetListenerCamera(_cachedBridgeCamera);
                }
                if (cameraDirector != null)
                {
                    cameraDirector.SetTargetCamera(_cachedBridgeCamera);
                }
            }
            UpdateSwitchyardMicroVisibility();
        }

        private void UpdateSwitchyardMicroVisibility()
        {
            if (_switchyardMicroObject == null)
            {
                return;
            }

            bool wantVisible = _activeQualityLevel >= 2;
            if (!wantVisible && _activeQualityLevel >= 1 && _hasSwitchyardCenter)
            {
                if (_cachedBridgeCamera != null && !_cachedBridgeCamera.isActiveAndEnabled)
                {
                    _cachedBridgeCamera = null;
                }
                if (_cachedBridgeCamera == null && (Time.frameCount & 15) == 0)
                {
                    _cachedBridgeCamera = (cameraDirector != null && cameraDirector.TargetCamera != null)
                        ? cameraDirector.TargetCamera
                        : Camera.main;
                }
                if (_cachedBridgeCamera != null)
                {
                    Vector3 camPos = _cachedBridgeCamera.transform.position;
                    float dx = camPos.x - _switchyardCenterXZ.x;
                    float dz = camPos.z - _switchyardCenterXZ.y;
                    float distSq = dx * dx + dz * dz;
                    float thresholdM = _switchyardMicroVisible ? 210.0f : 195.0f;
                    wantVisible = distSq <= (thresholdM * thresholdM);
                }
            }

            if (wantVisible != _switchyardMicroVisible)
            {
                _switchyardMicroVisible = wantVisible;
                _switchyardMicroObject.SetActive(wantVisible);
            }
        }

        private void ResolveWorkshopAndSceneryRefs()
        {
            if (_sceneryAnimator == null)
            {
                _sceneryAnimator = GetComponent<DynamicSceneryAnimator>() ?? FindFirstObjectByType<DynamicSceneryAnimator>();
            }

            if (coupledWorkshop == null)
            {
                coupledWorkshop = GetComponentInChildren<CoupledWorkshopController>(true);
                if (coupledWorkshop == null)
                {
                    coupledWorkshop = FindFirstObjectByType<CoupledWorkshopController>();
                }
            }
        }

        private void ResolveBridgeSubsystemRefs()
        {
            ResolveWorkshopAndSceneryRefs();
            DisableSmallInteriorWorkshopShadows();
            if (cameraDirector == null)
            {
                cameraDirector = GetComponent<FreeGuyCameraDirector>() ?? FindFirstObjectByType<FreeGuyCameraDirector>();
            }
            if (agentManager == null)
            {
                agentManager = GetComponent<SimulationAgentManager>() ?? FindFirstObjectByType<SimulationAgentManager>();
            }
            if (playerController == null)
            {
                playerController = GetComponent<PlayerAvatarController>() ?? FindFirstObjectByType<PlayerAvatarController>();
            }
            if (audioDirector == null)
            {
                audioDirector = GetComponent<WebSpatialAudioDirector>() ?? FindFirstObjectByType<WebSpatialAudioDirector>();
            }
            if (faunaController == null)
            {
                faunaController = GetComponent<FaunaHabitatController>() ?? FindFirstObjectByType<FaunaHabitatController>();
            }
            if (corridorSystem == null)
            {
                corridorSystem = GetComponent<KineticCorridorSystem>() ?? FindFirstObjectByType<KineticCorridorSystem>();
            }
            if (atmosphereController == null)
            {
                atmosphereController = GetComponent<GhibliAtmosphereController>() ?? FindFirstObjectByType<GhibliAtmosphereController>();
            }
            if (vividPondKoiDirector == null)
            {
                vividPondKoiDirector = GetComponent<GhibliVividPondKoiDirector>() ?? FindFirstObjectByType<GhibliVividPondKoiDirector>();
            }
            if (volumeDirector == null)
            {
                volumeDirector = GetComponent<GhibliVolumeDirector>() ?? FindFirstObjectByType<GhibliVolumeDirector>();
            }
            if (worldVfxDirector == null)
            {
                worldVfxDirector = GetComponent<GhibliWorldVfxDirector>() ?? FindFirstObjectByType<GhibliWorldVfxDirector>();
            }
            if (tactileVfxDirector == null)
            {
                tactileVfxDirector = GetComponent<GhibliTactileVfxDirector>() ?? FindFirstObjectByType<GhibliTactileVfxDirector>();
            }
            if (globalPostProcessVolume == null)
            {
                Volume[] vols = FindObjectsByType<Volume>(FindObjectsSortMode.None);
                for (int i = 0; i < vols.Length; i++)
                {
                    if (vols[i] != null && vols[i].isGlobal)
                    {
                        globalPostProcessVolume = vols[i];
                        break;
                    }
                }
            }
        }

        private void SyncMasterArtisans()
        {
            if (agentManager == null || _masterArtisans == null || _masterArtisans.Length == 0)
            {
                return;
            }
            if (_masterArtisanPayloads == null || _masterArtisanPayloads.Length != _masterArtisans.Length)
            {
                _masterArtisanPayloads = BuildMasterArtisanPayloads(_masterArtisans, in _projector, coupledWorkshop);
            }
            agentManager.SyncPersonas(_masterArtisanPayloads, isOfflineSeed: false, pruneUnlistedOfflineDefaults: false);
        }

        private void ApplyUrlBootQueryHooks()
        {
            string url = Application.absoluteURL;
            if (string.IsNullOrEmpty(url))
            {
                return;
            }

            if (TryReadUrlQueryParam(url, "diurnal", out string diurnalVal) && !string.IsNullOrEmpty(diurnalVal))
            {
                SetDiurnalPreset(diurnalVal);
            }
            if (TryReadUrlQueryParam(url, "weather", out string weatherVal) && !string.IsNullOrEmpty(weatherVal))
            {
                SetWeatherPreset(weatherVal);
            }
            if (TryReadUrlQueryParam(url, "cutaway", out string cutawayVal) && !string.IsNullOrEmpty(cutawayVal))
            {
                SetCutawayMode(cutawayVal);
            }
            if (TryReadUrlQueryParam(url, "sluice", out string sluiceVal) && !string.IsNullOrEmpty(sluiceVal))
            {
                SetSluiceOpening(sluiceVal);
            }
            if (TryReadUrlQueryParam(url, "speed", out string speedVal) && !string.IsNullOrEmpty(speedVal))
            {
                SetSimulationSpeed(speedVal);
            }
            if (TryReadUrlQueryParam(url, "station", out string stationVal) && !string.IsNullOrEmpty(stationVal))
            {
                FocusCraftStation(stationVal + ":immediate");
            }
            if (TryReadUrlQueryParam(url, "headless", out string headlessVal) && !string.IsNullOrEmpty(headlessVal))
            {
                string hNorm = headlessVal.Trim().ToLowerInvariant();
                if (hNorm == "1" || hNorm == "true" || hNorm == "always")
                {
                    SetHeadlessMode("1");
                }
            }
        }

        private GameObject CreateRuntimeVehicleTemplate(bool isBoat)
        {
            GameObject go = new GameObject(isBoat ? "RuntimeCruiserTemplate" : "RuntimeScooterTemplate");
            go.transform.SetParent(transform);
            MeshFilter mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = isBoat
                ? NaHangLandmarkSynthesizer.BuildTourCruiserBoatMesh()
                : NaHangLandmarkSynthesizer.BuildScooterWithRiderMesh();
            MeshRenderer mr = go.AddComponent<MeshRenderer>();
            Shader sh = Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit");
            if (sh != null)
            {
                Material mat = new Material(sh) { enableInstancing = false };
                mat.SetFloat("_UseVertexColorAlbedo", 1.0f);
                mr.sharedMaterial = mat;
            }
            go.transform.position = new Vector3(0f, -500f, 0f);
            go.SetActive(false);
            return go;
        }

        private static MasterArtisanStationDef[] BuildMasterCraftArtisans()
        {
            return new[]
            {
                new MasterArtisanStationDef
                {
                    StationId = "artisan_brocade",
                    PersonaId = "artisan_brocade",
                    Name = "Chị Ma Thị Chàm",
                    Title = "Nghệ nhân Dệt Thổ Cẩm",
                    EthnicGroup = "Tày Na Hang",
                    StationLandmarkName = "Xưởng Dệt Vải Thổ Cẩm Tày – Dao",
                    LandmarkId = "tay_homestead_west_1",
                    Emoji = "🧶",
                    Activity = "Seated on wooden bench weaving geometric Tày Thổ Cẩm indigo brocade & throwing boat shuttle",
                    Utterance = "Từng sợi bông nhuộm chàm rừng Na Hang dệt nên hoa văn mặt trời của người Tày mình đấy!",
                    HeritageNote = "Hand-spun cotton dyed in wild forest chàm indigo vats and woven into sacred Tày geometric sun-and-diamond brocade.",
                    AcousticCue = "Wooden boat shuttle slide & bamboo loom-beater clack",
                    WorldFootPos = new Vector3(-610.29f, 66.38f, -261.23f),
                    YawRad = 2.08f,
                    CloseUpCamPos = new Vector3(-608.54f, 67.16f, -260.95f),
                    CloseUpLookTarget = new Vector3(-610.12f, 67.26f, -261.36f),
                    Appearance = new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 0.98f,
                        body_build = -0.14f,
                        hat_type = "khan_cham_tay",
                        clothing_style = "tay_cham_indigo_tunic",
                        held_prop = "loom_shuttle_beater",
                        primary_cloth_hex = "#283c5e",
                        secondary_cloth_hex = "#bd352c",
                        accent_cloth_hex = "#ece5d4"
                    }
                },
                new MasterArtisanStationDef
                {
                    StationId = "artisan_distillery",
                    PersonaId = "artisan_distillery",
                    Name = "Ông Hoàng Văn Mèn",
                    Title = "Nghệ nhân Rượu Ngô Men Lá",
                    EthnicGroup = "Tày Na Hang",
                    StationLandmarkName = "Lò Nấu Rượu Ngô Men Lá 20 Vị",
                    LandmarkId = "tay_homestead_west_1",
                    Emoji = "🍶",
                    Activity = "Distilling highland corn liquor over glowing hearth coals & tending 20-herb forest men lá yeast cakes",
                    Utterance = "Rượu ngô Na Hang êm dịu nhờ hai mươi lá thuốc rừng ủ men truyền đời bên bếp củi hồng.",
                    HeritageNote = "Slow wood-fired copper-and-timber chõ still distilling mountain maize fermented with 20 wild forest medicinal leaves.",
                    AcousticCue = "Glowing wood hearth crackle & copper condenser trickle",
                    WorldFootPos = new Vector3(-586.10f, 66.42f, -265.43f),
                    YawRad = -1.65f,
                    CloseUpCamPos = new Vector3(-587.73f, 67.72f, -266.69f),
                    CloseUpLookTarget = new Vector3(-585.45f, 67.24f, -264.30f),
                    Appearance = new PersonaAppearancePayload
                    {
                        age_tier = "elder",
                        height_scale = 0.99f,
                        body_build = 0.14f,
                        hat_type = "khan_cham_tay",
                        clothing_style = "tay_cham_indigo_tunic",
                        held_prop = "bamboo_wine_ladle",
                        primary_cloth_hex = "#263859",
                        secondary_cloth_hex = "#944331",
                        accent_cloth_hex = "#deb048"
                    }
                },
                new MasterArtisanStationDef
                {
                    StationId = "artisan_tea",
                    PersonaId = "artisan_tea",
                    Name = "Cụ Triệu Văn Tuyết",
                    Title = "Nghệ nhân Sao Chè Shan Tuyết Cổ Thụ",
                    EthnicGroup = "Tày Na Hang",
                    StationLandmarkName = "Lò Sao Chè Shan Tuyết & Đõ Ong Rừng",
                    LandmarkId = "tay_homestead_west_1",
                    Emoji = "🍵",
                    Activity = "Hand-roasting silver-tip Shan Tuyết ancient mountain tea leaves in a cast-iron wok",
                    Utterance = "Búp chè Shan Tuyết ngậm sương núi Sinh Long sao trên chảo gang giữ trọn hương cốm non.",
                    HeritageNote = "Centuries-old high-mist Camellia sinensis buds hand-tossed in cast-iron woks and cooled on woven bamboo mẹt trays.",
                    AcousticCue = "Cast-iron wok leaf-tossing sizzle & mountain breeze",
                    WorldFootPos = new Vector3(-580.77f, 66.68f, -244.48f),
                    YawRad = 1.370f,
                    CloseUpCamPos = new Vector3(-578.50f, 67.98f, -244.95f),
                    CloseUpLookTarget = new Vector3(-580.50f, 67.58f, -243.96f),
                    Appearance = new PersonaAppearancePayload
                    {
                        age_tier = "elder",
                        height_scale = 0.96f,
                        body_build = 0.08f,
                        hat_type = "conical_non_la",
                        clothing_style = "shan_tea_harvester_tunic",
                        held_prop = "tea_roasting_paddle",
                        primary_cloth_hex = "#2d4563",
                        secondary_cloth_hex = "#547848",
                        accent_cloth_hex = "#f2ecdc"
                    }
                },
                new MasterArtisanStationDef
                {
                    StationId = "artisan_dao_ritual",
                    PersonaId = "artisan_dao_ritual",
                    Name = "Thầy Bàn Văn Lễ",
                    Title = "Nghệ nhân Trống & Chuông Lễ Hội Dao Đỏ",
                    EthnicGroup = "Dao Đỏ (Red Dao)",
                    StationLandmarkName = "Sân Chuông Trống Lễ Hội Người Dao",
                    LandmarkId = "tay_homestead_west_2",
                    Emoji = "🥁",
                    Activity = "Striking crimson cowhide festival barrel drum & ringing bronze Chuông Dao ceremonial bells",
                    Utterance = "Tiếng trống lễ Cấp Sắc hòa nhịp chuông đồng cầu mùa màng bình an cho khắp bản làng Na Hang!",
                    HeritageNote = "Sacred Red Dao (Dao Đỏ) Cấp Sắc & harvest festival choreography uniting painted barrel drums, bronze bells, and embroidered vestments.",
                    AcousticCue = "Ceremonial cowhide barrel drum & bronze Chuông Dao chime",
                    WorldFootPos = new Vector3(-608.37f, 66.42f, -244.51f),
                    YawRad = -0.727f,
                    CloseUpCamPos = new Vector3(-609.98f, 67.84f, -242.56f),
                    CloseUpLookTarget = new Vector3(-608.33f, 67.52f, -244.19f),
                    Appearance = new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 1.01f,
                        body_build = 0.10f,
                        hat_type = "dao_ritual_crown",
                        clothing_style = "dao_shaman_ritual_robe",
                        held_prop = "dao_drum_beater_bell",
                        primary_cloth_hex = "#232c43",
                        secondary_cloth_hex = "#bd352c",
                        accent_cloth_hex = "#e3b33b"
                    }
                },
                new MasterArtisanStationDef
                {
                    StationId = "artisan_hat_then",
                    PersonaId = "artisan_hat_then",
                    Name = "Bà Nông Thị Then",
                    Title = "Nghệ nhân Hát Then – Đàn Tính",
                    EthnicGroup = "Tày Na Hang",
                    StationLandmarkName = "Sân Lễ Hội Cây Nêu Bản Tày",
                    LandmarkId = "tay_homestead_west_1",
                    Emoji = "🎶",
                    Activity = "Playing two-string gourd Đàn Tính lute & singing UNESCO Hát Then ballad beneath the Cây Nêu",
                    Utterance = "Điệu Then bên cây nêu ngày hội đưa lời chúc phúc vượt núi vượt sông Gâm xanh biếc.",
                    HeritageNote = "UNESCO-inscribed Intangible Cultural Heritage of Humanity: Tày Hát Then ritual poetry accompanied by the gourd-resonator Đàn Tính.",
                    AcousticCue = "Pentatonic Đàn Tính gourd lute & Chùm Xóc Nhạc brass jingles",
                    WorldFootPos = new Vector3(-603.10f, 66.22f, -252.10f),
                    YawRad = -1.144f,
                    CloseUpCamPos = new Vector3(-605.15f, 67.68f, -250.35f),
                    CloseUpLookTarget = new Vector3(-602.55f, 67.35f, -252.65f),
                    Appearance = new PersonaAppearancePayload
                    {
                        age_tier = "elder",
                        height_scale = 0.96f,
                        body_build = -0.10f,
                        hat_type = "khan_cham_tay",
                        clothing_style = "tay_cham_indigo_tunic",
                        held_prop = "dan_tinh_lute",
                        primary_cloth_hex = "#283c5e",
                        secondary_cloth_hex = "#cf4e66",
                        accent_cloth_hex = "#ffd580"
                    }
                },
                new MasterArtisanStationDef
                {
                    StationId = "artisan_blacksmith",
                    PersonaId = "artisan_blacksmith",
                    Name = "Ông Bàn Văn Rèn",
                    Title = "Nghệ nhân Lò Rèn Búa Nước & Cưa Khung",
                    EthnicGroup = "Dao Đỏ (Red Dao)",
                    StationLandmarkName = "Xưởng Cưa Nước & Lò Rèn Búa Máy Tày – Dao",
                    LandmarkId = "la_ca_quan_cafe",
                    Emoji = "⚒️",
                    Activity = "Forging highland dao quắm blades on the iron anvil beside the water-driven cam trip-hammer",
                    Utterance = "Nước Sông Gâm quay bánh xe gỗ, kéo cưa xẻ ván nghiến và giã búa máy rèn thép sắc bền!",
                    HeritageNote = "Ingenious highland waterpower coupling an overshot timber millwheel to a pegged crown-gear sawmill, leather bellows, and 4-cam trip-hammer.",
                    AcousticCue = "Wooden waterwheel splash, frame-saw swish & cam-drop anvil chime",
                    WorldFootPos = new Vector3(-489.25f, 42.84f, -377.44f),
                    YawRad = 2.723f,
                    CloseUpCamPos = new Vector3(-490.45f, 44.95f, -376.85f),
                    CloseUpLookTarget = new Vector3(-489.15f, 44.10f, -379.85f),
                    UseDynamicBlacksmithAnchor = true,
                    Appearance = new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 1.03f,
                        body_build = 0.28f,
                        hat_type = "khan_do_dao_turban",
                        clothing_style = "barista_linen_apron",
                        held_prop = "forging_tongs_hammer",
                        primary_cloth_hex = "#2b3648",
                        secondary_cloth_hex = "#5c3c28",
                        accent_cloth_hex = "#bd352c"
                    }
                }
            };
        }

        private static PersonaStatePayload[] BuildMasterArtisanPayloads(
            MasterArtisanStationDef[] masterArtisans,
            in GeoProjector projector,
            CoupledWorkshopController workshop)
        {
            if (masterArtisans == null || masterArtisans.Length == 0)
            {
                return Array.Empty<PersonaStatePayload>();
            }

            PersonaStatePayload[] payloads = new PersonaStatePayload[masterArtisans.Length];
            for (int a = 0; a < masterArtisans.Length; a++)
            {
                MasterArtisanStationDef art = masterArtisans[a];
                Vector3 footPos = art.UseDynamicBlacksmithAnchor && workshop != null
                    ? workshop.BlacksmithAnvilWorldPos
                    : art.WorldFootPos;
                Vector2Int tile = projector.UnityXZToReverieTile(footPos.x, footPos.z);

                payloads[a] = new PersonaStatePayload
                {
                    persona_id = art.PersonaId,
                    name = art.Name,
                    occupation = art.Title,
                    x = footPos.x,
                    y = footPos.y,
                    z = footPos.z,
                    yaw_rad = art.YawRad,
                    speed_m_per_s = 0f,
                    tile_x = tile.x,
                    tile_y = tile.y,
                    current_landmark_id = art.LandmarkId,
                    current_activity = art.Activity,
                    pronunciatio = art.Emoji,
                    latest_utterance = art.Utterance,
                    appearance = art.Appearance
                };
            }
            return payloads;
        }

        private static PersonaStatePayload[] BuildDefaultNaHangPersonas(
            WorldHeightSampler sampler,
            in GeoProjector projector,
            out OfflinePatrolState[] patrolStates)
        {
            var defs = new (
                string id,
                string name,
                string role,
                string landmarkId,
                string emoji,
                string walkAct,
                string stationAct,
                string utterance,
                string ageTier,
                float heightScale,
                float bodyBuild,
                bool glasses,
                string hat,
                string attire,
                string prop,
                string primaryHex,
                string secondaryHex,
                string accentHex,
                float walkSpeed,
                float initialU,
                Vector2[] waypointsXZ)[]
            {
                (
                    "ky_su_minh",
                    "Kỹ sư Minh",
                    "EVN Dam & Spillway Inspector",
                    "cfrd_dam",
                    "📋",
                    "Walking CFRD dam crest toward radial floodgates",
                    "Inspecting spillway piezometer & radial-gate telemetry",
                    "Mực nước hồ 92m ổn định, cửa xả tràn vận hành êm!",
                    "adult", 1.04f, 0.12f, true,
                    "engineer_helmet", "evn_inspector_vest", "dam_clipboard_gauge",
                    "#3f5770", "#d98c2b", "#f2ecdc",
                    1.40f, 0.08f,
                    new[]
                    {
                        new Vector2(261.7f, -142.2f),
                        new Vector2(222.0f, -78.5f),
                        new Vector2(182.1f, -15.4f),
                        new Vector2(141.8f,  47.6f),
                        new Vector2(188.0f, -24.0f),
                        new Vector2(235.5f, -99.7f)
                    }
                ),
                (
                    "ba_luyen",
                    "Bà Luyến",
                    "Shan Tuyết Tea Elder",
                    "tay_homestead_west_1",
                    "🍵",
                    "Carrying fresh Shan Tuyết tea buds across the Tày terrace",
                    "Harvesting & sorting silvery Shan Tuyết tea leaves",
                    "Chè Shan Tuyết cổ thụ sương sớm nay thơm ngọt lắm cháu ơi!",
                    "elder", 0.96f, 0.22f, true,
                    "khan_cham_tay", "shan_tea_harvester_tunic", "shan_tea_gui_basket",
                    "#293b63", "#bd563e", "#f2ecdc",
                    1.12f, 0.14f,
                    new[]
                    {
                        new Vector2(-612.0f, -270.0f),
                        new Vector2(-596.0f, -262.0f),
                        new Vector2(-590.0f, -244.0f),
                        new Vector2(-602.0f, -234.0f),
                        new Vector2(-616.0f, -248.0f)
                    }
                ),
                (
                    "anh_tuan",
                    "Anh Tuấn",
                    "Hào Nam Boat Skipper",
                    "hao_nam_pier",
                    "🛥️",
                    "Walking Hào Nam pier overlook before reservoir cruise departure",
                    "Playing a welcoming Sáo Trúc bamboo flute melody by the pier",
                    "Tàu du lịch Hào Nam sắp rời bến đi thăm Cọc Vài Phạ rồi nhé!",
                    "adult", 1.03f, 0.18f, false,
                    "skipper_visored_cap", "skipper_life_vest", "bamboo_flute_sao",
                    "#f2ecdc", "#bd563e", "#2b737a",
                    1.34f, 0.26f,
                    new[]
                    {
                        new Vector2(-294.0f, 260.0f),
                        new Vector2(-286.0f, 250.0f),
                        new Vector2(-298.0f, 246.0f),
                        new Vector2(-310.0f, 258.0f),
                        new Vector2(-302.0f, 270.0f)
                    }
                ),
                (
                    "chi_ha",
                    "Chị Hà",
                    "La Cà Quán Riverside Barista",
                    "la_ca_quan_cafe",
                    "☕",
                    "Carrying hot phin drip coffee across the riverside garden",
                    "Serving fragrant mountain coffee & conversing with café guests",
                    "Mời bạn ghé La Cà Quán thưởng thức cà phê phin bên bờ Sông Gâm nhé!",
                    "adult", 0.98f, -0.15f, false,
                    "conical_non_la", "barista_linen_apron", "phin_coffee_tray",
                    "#547848", "#f2ecdc", "#bd563e",
                    1.24f, 0.35f,
                    new[]
                    {
                        new Vector2(-542.0f, -398.0f),
                        new Vector2(-550.0f, -393.0f),
                        new Vector2(-555.0f, -406.0f),
                        new Vector2(-556.0f, -415.0f),
                        new Vector2(-544.0f, -412.0f)
                    }
                ),
                (
                    "ong_phuc",
                    "Ông Phúc",
                    "Rượu Men Lá Master",
                    "tay_homestead_south_1",
                    "🍶",
                    "Tending 20-leaf forest men lá trays in the stilt courtyard",
                    "Crafting highland herbal yeast & roasting mountain grain",
                    "Men lá rừng ủ đủ hai mươi vị thảo mộc vùng cao Na Hang đấy!",
                    "elder", 0.99f, 0.16f, false,
                    "khan_do_dao_turban", "dao_do_ceremonial_tunic", "tea_roasting_paddle",
                    "#232c43", "#8f2d2d", "#deb048",
                    1.14f, 0.44f,
                    new[]
                    {
                        new Vector2(-388.0f, -422.0f),
                        new Vector2(-398.0f, -416.0f),
                        new Vector2(-414.0f, -424.0f),
                        new Vector2(-418.0f, -436.0f),
                        new Vector2(-400.0f, -438.0f)
                    }
                ),
                (
                    "em_linh",
                    "Em Linh",
                    "Tày Indigo Brocade Weaver",
                    "tay_homestead_west_2",
                    "🧶",
                    "Bringing hand-dyed chàm indigo cloth rolls to the drying rack",
                    "Weaving traditional Tày brocade patterns on bamboo shuttle",
                    "Vải chàm phơi nắng chiều Na Hang lên màu xanh thẫm đẹp lắm.",
                    "youth", 0.95f, -0.20f, false,
                    "tay_indigo_headscarf", "tay_cham_indigo_tunic", "woven_brocade_basket",
                    "#334b78", "#c94238", "#ece5d4",
                    1.22f, 0.43f,
                    new[]
                    {
                        new Vector2(-598.0f, -236.0f),
                        new Vector2(-588.0f, -250.0f),
                        new Vector2(-594.0f, -266.0f),
                        new Vector2(-610.0f, -264.0f),
                        new Vector2(-614.0f, -244.0f)
                    }
                ),
                (
                    "chu_hung",
                    "Chú Hùng",
                    "220kV Grid Technician",
                    "powerhouse",
                    "⚡",
                    "Patrolling 342 MW turbine hall & 220kV switchyard road",
                    "Inspecting 220kV step-up transformer thermals & gauges",
                    "Ba tổ máy phát đủ công suất lên lưới 220kV Tuyên Quang.",
                    "adult", 1.02f, 0.14f, false,
                    "engineer_helmet", "hv_grid_coveralls", "hv_insulated_meter",
                    "#445a6f", "#4f3624", "#e3a329",
                    1.36f, 0.65f,
                    new[]
                    {
                        new Vector2(-16.8f, 52.0f),
                        new Vector2(  5.1f, 46.9f),
                        new Vector2( 32.7f, 37.1f),
                        new Vector2( 54.6f, 16.6f),
                        new Vector2( 26.0f, 39.5f),
                        new Vector2( -4.0f, 49.5f)
                    }
                ),
                (
                    "co_mai",
                    "Cô Mai",
                    "Hát Then Musician & Cove Guide",
                    "na_hang_camping",
                    "🪕",
                    "Strolling from Na Hang Camping onto Cầu Sông Gâm bridge",
                    "Playing traditional Tày Đàn Tính lute & singing Hát Then",
                    "Tiếng đàn Tính vang trên mặt nước Sông Gâm nghe bình yên quá!",
                    "adult", 0.97f, -0.18f, false,
                    "conical_non_la", "river_fisher_shirt", "dan_tinh_lute",
                    "#36685a", "#c7ab74", "#bd563e",
                    1.20f, 0.74f,
                    new[]
                    {
                        new Vector2(-624.0f, -498.0f),
                        new Vector2(-634.0f, -476.0f),
                        new Vector2(-644.5f, -455.7f),
                        new Vector2(-656.0f, -428.0f),
                        new Vector2(-638.0f, -468.0f),
                        new Vector2(-616.0f, -490.0f)
                    }
                )
            };

            var allDefs = new List<(
                string id,
                string name,
                string role,
                string landmarkId,
                string emoji,
                string walkAct,
                string stationAct,
                string utterance,
                string ageTier,
                float heightScale,
                float bodyBuild,
                string buildType,
                bool glasses,
                string hat,
                string hatColorHex,
                string attire,
                string prop,
                string primaryHex,
                string secondaryHex,
                string accentHex,
                string trouserHex,
                string shoeHex,
                float walkSpeed,
                float initialU,
                Vector2[] waypointsXZ)>(36);
            var seenIds = new HashSet<string>(StringComparer.Ordinal);

            for (int i = 0; i < defs.Length; i++)
            {
                var d = defs[i];
                seenIds.Add(d.id);
                allDefs.Add((
                    d.id, d.name, d.role, d.landmarkId, d.emoji, d.walkAct, d.stationAct, d.utterance,
                    d.ageTier, d.heightScale, d.bodyBuild, "", d.glasses, d.hat, "", d.attire, d.prop,
                    d.primaryHex, d.secondaryHex, d.accentHex, "", "", d.walkSpeed, d.initialU, d.waypointsXZ));
            }

            TextAsset cornerAsset = Resources.Load<TextAsset>("ghibli_villagers_every_corner");
            if (cornerAsset != null && !string.IsNullOrEmpty(cornerAsset.text))
            {
                GhibliVillagersEveryCornerResourceJson cornerManifest =
                    JsonUtility.FromJson<GhibliVillagersEveryCornerResourceJson>(cornerAsset.text);
                if (cornerManifest != null && cornerManifest.villagers != null && cornerManifest.villagers.Length > 0)
                {
                    // Pre-converted unity_left_handed_y_up specs MUST NOT flip Z again!
                    bool isThreeRh = string.Equals(
                        cornerManifest.coordinateSystem,
                        "three_right_handed_y_up",
                        StringComparison.OrdinalIgnoreCase);

                    List<Vector2[]> parsedWaypoints = ExtractVillagerWaypointsXZ(cornerAsset.text, cornerManifest.villagers.Length);
                    for (int i = 0; i < cornerManifest.villagers.Length; i++)
                    {
                        GhibliCornerVillagerJson cv = cornerManifest.villagers[i];
                        if (cv == null || string.IsNullOrEmpty(cv.id) || !seenIds.Add(cv.id))
                        {
                            continue;
                        }

                        Vector2[] wps = i < parsedWaypoints.Count ? parsedWaypoints[i] : Array.Empty<Vector2>();
                        if (wps == null || wps.Length < 2)
                        {
                            continue;
                        }
                        if (isThreeRh)
                        {
                            for (int p = 0; p < wps.Length; p++)
                            {
                                wps[p] = new Vector2(wps[p].x, -wps[p].y);
                            }
                        }
                        if (wps.Length < 4)
                        {
                            // Pad loops with 2-3 waypoints to 4 knots so closed Catmull-Rom patrols always step cleanly
                            Vector2[] padded = new Vector2[4];
                            for (int k = 0; k < 4; k++)
                            {
                                padded[k] = wps[k % wps.Length];
                            }
                            wps = padded;
                        }

                        string ageTier = string.IsNullOrEmpty(cv.ageTier) ? "adult" : cv.ageTier;
                        float refAgeHeight = ageTier == "child" ? 1.23f : (ageTier == "youth" ? 1.53f : (ageTier == "elder" ? 1.58f : 1.66f));
                        float hScale = cv.heightM > 0.5f ? Mathf.Clamp(cv.heightM / refAgeHeight, 0.82f, 1.16f) : 1.0f;
                        float bBuild = cv.widthScale > 0.1f ? Mathf.Clamp((cv.widthScale - 1.0f) / 0.14f, -1.0f, 1.0f) : 0.0f;
                        bool hasGlasses = !string.IsNullOrEmpty(cv.glasses) &&
                            !string.Equals(cv.glasses, "none", StringComparison.OrdinalIgnoreCase) &&
                            !string.Equals(cv.glasses, "false", StringComparison.OrdinalIgnoreCase);

                        allDefs.Add((
                            cv.id,
                            !string.IsNullOrEmpty(cv.name) ? cv.name : cv.id,
                            !string.IsNullOrEmpty(cv.occupation) ? cv.occupation : "Na Hang Villager",
                            !string.IsNullOrEmpty(cv.landmarkId) ? cv.landmarkId : cv.cornerId,
                            !string.IsNullOrEmpty(cv.emoji) ? cv.emoji : "🌿",
                            !string.IsNullOrEmpty(cv.walkActivity) ? cv.walkActivity : "Strolling Na Hang village path",
                            !string.IsNullOrEmpty(cv.stationActivity) ? cv.stationActivity : "Taking in Na Hang mountain views",
                            cv.utterance ?? "",
                            ageTier,
                            hScale,
                            bBuild,
                            cv.bodyBuild ?? "",
                            hasGlasses,
                            !string.IsNullOrEmpty(cv.hatType) ? cv.hatType : "none",
                            cv.hatColorHex ?? "",
                            !string.IsNullOrEmpty(cv.attireStyle) ? cv.attireStyle : "tay_cham_indigo_tunic",
                            !string.IsNullOrEmpty(cv.heldProp) ? cv.heldProp : "none",
                            !string.IsNullOrEmpty(cv.primaryClothHex) ? cv.primaryClothHex : "#293b63",
                            !string.IsNullOrEmpty(cv.secondaryClothHex) ? cv.secondaryClothHex : "#bd563e",
                            !string.IsNullOrEmpty(cv.accentClothHex) ? cv.accentClothHex : "#ece5d4",
                            cv.trouserHex ?? "",
                            cv.shoeHex ?? "",
                            cv.walkSpeedMps > 0.2f ? cv.walkSpeedMps : 1.20f,
                            Mathf.Repeat(cv.initialU, 1.0f),
                            wps));
                    }
                }
            }

            PersonaStatePayload[] personas = new PersonaStatePayload[allDefs.Count];
            patrolStates = new OfflinePatrolState[allDefs.Count];

            for (int i = 0; i < allDefs.Count; i++)
            {
                var d = allDefs[i];
                Vector3[] knots = new Vector3[d.waypointsXZ.Length];
                float loopLen = 0f;

                for (int k = 0; k < d.waypointsXZ.Length; k++)
                {
                    Vector2 wp = EnsureDryWalkablePoint(sampler, d.waypointsXZ[k]);
                    float wy = sampler != null ? sampler.SampleWalkableHeight(wp.x, wp.y) : 55f;
                    knots[k] = new Vector3(wp.x, wy, wp.y);
                    if (k > 0)
                    {
                        loopLen += Vector3.Distance(knots[k - 1], knots[k]);
                    }
                }
                if (knots.Length >= 2)
                {
                    loopLen += Vector3.Distance(knots[knots.Length - 1], knots[0]);
                }

                KineticCorridorSystem.EvaluateCatmullRom(knots, closed: true, d.initialU, out Vector3 startPos, out Vector3 startFwd);
                if (sampler != null)
                {
                    startPos.y = sampler.SampleWalkableHeight(startPos.x, startPos.z);
                }
                float startYaw = Mathf.Atan2(startFwd.x, startFwd.z);
                Vector2Int startTile = projector.UnityXZToReverieTile(startPos.x, startPos.z);

                personas[i] = new PersonaStatePayload
                {
                    persona_id = d.id,
                    name = d.name,
                    occupation = d.role,
                    x = startPos.x,
                    y = startPos.y,
                    z = startPos.z,
                    yaw_rad = startYaw,
                    speed_m_per_s = d.walkSpeed,
                    tile_x = startTile.x,
                    tile_y = startTile.y,
                    current_landmark_id = d.landmarkId,
                    current_activity = d.walkAct,
                    pronunciatio = d.emoji,
                    latest_utterance = d.utterance,
                    appearance = new PersonaAppearancePayload
                    {
                        age_tier = d.ageTier,
                        height_scale = d.heightScale,
                        body_build = d.bodyBuild,
                        build_type = d.buildType,
                        has_glasses = d.glasses,
                        hat_type = d.hat,
                        hat_color = d.hatColorHex,
                        clothing_style = d.attire,
                        held_prop = d.prop,
                        primary_cloth_hex = d.primaryHex,
                        secondary_cloth_hex = d.secondaryHex,
                        accent_cloth_hex = d.accentHex,
                        pants_color = d.trouserHex,
                        shoe_color = d.shoeHex
                    }
                };

                patrolStates[i] = new OfflinePatrolState
                {
                    PersonaId = d.id,
                    LoopKnots = knots,
                    LoopLengthM = Mathf.Max(18f, loopLen),
                    WalkSpeedMps = d.walkSpeed,
                    NormalizedU = d.initialU,
                    PauseRemainingSec = 0f,
                    StationDurationSec = 3.4f + (i % 3) * 0.45f,
                    StationU0 = 0.22f,
                    StationU1 = 0.70f,
                    LastStationIndex = -1,
                    WalkActivity = d.walkAct,
                    StationActivity = d.stationAct
                };
            }

            return personas;
        }

        private static List<Vector2[]> ExtractVillagerWaypointsXZ(string rawJson, int expectedCount)
        {
            var result = new List<Vector2[]>(Mathf.Max(0, expectedCount));
            if (string.IsNullOrEmpty(rawJson))
            {
                return result;
            }

            int arrKey = rawJson.IndexOf("\"villagers\"", StringComparison.Ordinal);
            if (arrKey < 0)
            {
                return result;
            }
            int arrOpen = rawJson.IndexOf('[', arrKey + 11);
            if (arrOpen < 0)
            {
                return result;
            }

            bool inString = false;
            bool escaped = false;
            int braceDepth = 0;
            int objStart = -1;

            for (int i = arrOpen + 1; i < rawJson.Length; i++)
            {
                char ch = rawJson[i];
                if (inString)
                {
                    if (escaped)
                    {
                        escaped = false;
                    }
                    else if (ch == '\\')
                    {
                        escaped = true;
                    }
                    else if (ch == '"')
                    {
                        inString = false;
                    }
                    continue;
                }

                if (ch == '"')
                {
                    inString = true;
                    continue;
                }
                if (ch == '{')
                {
                    if (braceDepth == 0)
                    {
                        objStart = i;
                    }
                    braceDepth++;
                }
                else if (ch == '}')
                {
                    braceDepth--;
                    if (braceDepth == 0 && objStart >= 0)
                    {
                        string slice = rawJson.Substring(objStart, i - objStart + 1);
                        result.Add(WorldVectorsManifest.ParsePolyline2D(slice, "waypointsXZ"));
                        objStart = -1;
                    }
                }
                else if (ch == ']' && braceDepth == 0)
                {
                    break;
                }
            }

            return result;
        }

        private static Vector2 EnsureDryWalkablePoint(WorldHeightSampler sampler, Vector2 pt)
        {
            if (sampler == null)
            {
                return pt;
            }
            float walkY = sampler.SampleWalkableHeight(pt.x, pt.y);
            float waterY = sampler.SampleWaterSurfaceY(pt.x, pt.y);
            if (walkY >= waterY + 0.55f)
            {
                return pt;
            }

            for (float r = 4f; r <= 36f; r += 4f)
            {
                for (int k = 0; k < 16; k++)
                {
                    float ang = (k / 16f) * Mathf.PI * 2f;
                    float tx = pt.x + Mathf.Cos(ang) * r;
                    float tz = pt.y + Mathf.Sin(ang) * r;
                    if (sampler.SampleWalkableHeight(tx, tz) >= sampler.SampleWaterSurfaceY(tx, tz) + 0.75f)
                    {
                        return new Vector2(tx, tz);
                    }
                }
            }
            return pt;
        }

        // --- React -> Unity SendMessage entrypoints ---

        public void SetSimulationContext(string contextJson)
        {
            if (string.IsNullOrEmpty(contextJson))
            {
                return;
            }
            SimulationContextMessage ctx = JsonUtility.FromJson<SimulationContextMessage>(contextJson);
            _activeSimId = ctx.simId ?? "";

#if UNITY_WEBGL && !UNITY_EDITOR
            if (!string.IsNullOrEmpty(ctx.wsUrl))
            {
                FreeGuyJS_ConnectSimSocket(ctx.wsUrl);
            }
#endif
        }

        public void OnWebSocketSyncFrame(string frameJson)
        {
            if (string.IsNullOrEmpty(frameJson))
            {
                return;
            }
            bool firstLiveFrame = !_receivedLiveBackendFrame;
            _receivedLiveBackendFrame = true;

            WorldSyncFramePayload frame = JsonUtility.FromJson<WorldSyncFramePayload>(frameJson);
            if (frame == null)
            {
                return;
            }
            if (atmosphereController != null)
            {
                string nextDiurnal = _manualDiurnalOverride
                    ? atmosphereController.CurrentDiurnalPreset
                    : frame.diurnal_phase;
                string nextWeather = _manualWeatherOverride
                    ? atmosphereController.CurrentWeatherPreset
                    : frame.weather;
                atmosphereController.ApplyPresets(nextDiurnal, nextWeather);
            }
            if (agentManager != null && frame.personas != null && frame.personas.Length > 0)
            {
                if (firstLiveFrame || _simulationSpeedMultiplier > 0.001f)
                {
                    agentManager.SyncPersonas(frame.personas, isOfflineSeed: false, pruneUnlistedOfflineDefaults: false);
                    SyncMasterArtisans();
                    ApplyActiveSocialAndWhisperOverrides();
                }
            }
            if (faunaController != null && frame.ecological_zones != null && (firstLiveFrame || _simulationSpeedMultiplier > 0.001f))
            {
                faunaController.SyncEcologicalZones(frame.ecological_zones);
            }
        }

        public void SyncAgentsJson(string agentsJson)
        {
            if (string.IsNullOrEmpty(agentsJson) || agentManager == null)
            {
                return;
            }
            bool firstLiveFrame = !_receivedLiveBackendFrame;
            _receivedLiveBackendFrame = true;

            if (!firstLiveFrame && _simulationSpeedMultiplier <= 0.001f)
            {
                return;
            }

            string wrapped = agentsJson.TrimStart().StartsWith("[")
                ? "{\"agents\":" + agentsJson + "}"
                : agentsJson;
            AgentListWrapper parsed = JsonUtility.FromJson<AgentListWrapper>(wrapped);
            if (parsed != null && parsed.agents != null && parsed.agents.Length > 0)
            {
                agentManager.SyncPersonas(parsed.agents, isOfflineSeed: false, pruneUnlistedOfflineDefaults: false);
                SyncMasterArtisans();
                ApplyActiveSocialAndWhisperOverrides();
            }
        }

        public void SetDiurnalPreset(string presetId)
        {
            if (string.IsNullOrEmpty(presetId))
            {
                return;
            }
            string normalized = presetId.Trim().ToLowerInvariant();
            if (normalized == "sunset")
            {
                normalized = "golden_sunset";
            }
            _manualDiurnalOverride = true;
            if (atmosphereController != null)
            {
                atmosphereController.SetDiurnalPreset(normalized);
            }
        }

        public void SetWeatherPreset(string weatherId)
        {
            if (string.IsNullOrEmpty(weatherId))
            {
                return;
            }
            string normalized = weatherId.Trim().ToLowerInvariant();
            switch (normalized)
            {
                case "breeze": normalized = "sunny_breeze"; break;
                case "mist": normalized = "morning_valley_mist"; break;
                case "rainbow": normalized = "sun_shower_rainbow"; break;
                case "rain": normalized = "tropical_rain"; break;
                case "storm": normalized = "monsoon_storm"; break;
            }
            _manualWeatherOverride = true;
            if (atmosphereController != null)
            {
                atmosphereController.SetWeatherPreset(normalized);
            }
        }

        public void FlyToCameraPreset(string presetId)
        {
            _focusedStationId = "";
            if (cameraDirector != null)
            {
                cameraDirector.FlyToPreset(presetId);
            }
        }

        public void SetCinematicMode(string flag)
        {
            ResolveBridgeSubsystemRefs();
            if (cameraDirector != null)
            {
                cameraDirector.SendMessage("OnBridgeSetCinematicMode", flag ?? "", SendMessageOptions.DontRequireReceiver);
            }
        }

        public void StepCinematicShot(string deltaStr)
        {
            ResolveBridgeSubsystemRefs();
            if (cameraDirector != null)
            {
                cameraDirector.SendMessage("OnBridgeStepCinematicShot", deltaStr ?? "1", SendMessageOptions.DontRequireReceiver);
            }
        }

        public void JumpToCinematicShot(string indexStr)
        {
            ResolveBridgeSubsystemRefs();
            if (cameraDirector != null)
            {
                cameraDirector.SendMessage("OnBridgeJumpToCinematicShot", indexStr ?? "0", SendMessageOptions.DontRequireReceiver);
            }
        }

        public void SetCutawayMode(string flag)
        {
            ResolveWorkshopAndSceneryRefs();
            DisableSmallInteriorWorkshopShadows();

            string cleaned = string.IsNullOrEmpty(flag) ? "" : flag.Trim().ToLowerInvariant();
            if (cleaned == "toggle")
            {
                ToggleCutawayMode();
                return;
            }

            bool open = cleaned == "1" || cleaned == "true" || cleaned == "open" || cleaned == "on";
            _cutawayOpen = open;
            _lastCutawayCommandTime = Time.unscaledTime;

            if (coupledWorkshop != null)
            {
                coupledWorkshop.SetCutawayOpen(open);
            }
            if (audioDirector != null)
            {
                audioDirector.SetCutawayOpen(open);
            }
            EmitMechanicsStateToReact();
        }

        public void ToggleCutawayMode()
        {
            ResolveWorkshopAndSceneryRefs();
            DisableSmallInteriorWorkshopShadows();
            _lastCutawayCommandTime = Time.unscaledTime;

            if (coupledWorkshop != null)
            {
                _cutawayOpen = coupledWorkshop.ToggleCutaway();
            }
            else
            {
                _cutawayOpen = !_cutawayOpen;
            }

            if (audioDirector != null)
            {
                audioDirector.SetCutawayOpen(_cutawayOpen);
            }
            EmitMechanicsStateToReact();
        }

        public void SetSluiceOpening(string ratioStr)
        {
            if (string.IsNullOrEmpty(ratioStr))
            {
                return;
            }

            ResolveWorkshopAndSceneryRefs();
            DisableSmallInteriorWorkshopShadows();

            if (!float.TryParse(ratioStr.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out float parsed))
            {
                return;
            }

            if (parsed > 1.001f && parsed <= 100.0f)
            {
                parsed *= 0.01f;
            }
            float clamped = Mathf.Clamp01(parsed);
            _sluiceOpening01 = clamped;

            if (coupledWorkshop != null)
            {
                coupledWorkshop.SetSluiceOpening(clamped);
            }
            if (_sceneryAnimator != null)
            {
                _sceneryAnimator.SetRiverFlowFactor(0.45f + 0.75f * clamped);
            }
            if (audioDirector != null)
            {
                audioDirector.ApplySluiceOpening(clamped);
            }
            EmitMechanicsStateToReact();
        }

        public void FocusCraftStation(string stationId)
        {
            if (string.IsNullOrEmpty(stationId))
            {
                return;
            }

            ResolveWorkshopAndSceneryRefs();
            DisableSmallInteriorWorkshopShadows();

            bool immediate = false;
            string canonical = FreeGuyCameraDirector.NormalizeStationId(stationId, ref immediate);
            if (string.IsNullOrEmpty(canonical))
            {
                return;
            }

            // Release avatar possession when flying to a craft/cutaway inspection station
            if (playerController != null && playerController.HasControlledAvatar)
            {
                TakeControlOfAgent("");
            }

            Vector3 camPos;
            Vector3 lookTarget;
            if (canonical == "watermill_sawmill" && coupledWorkshop != null)
            {
                camPos = coupledWorkshop.SawmillCloseUpCameraPos;
                lookTarget = coupledWorkshop.SawmillFocusTarget;
            }
            else if (canonical == "powerhouse_rotors" && coupledWorkshop != null)
            {
                camPos = coupledWorkshop.PowerhouseCloseUpCameraPos;
                lookTarget = coupledWorkshop.PowerhouseFocusTarget;
            }
            else if (TryFindMasterArtisanByStation(canonical, out int artIdx))
            {
                MasterArtisanStationDef art = _masterArtisans[artIdx];
                if (art.UseDynamicBlacksmithAnchor && coupledWorkshop != null)
                {
                    Vector3 foot = coupledWorkshop.BlacksmithAnvilWorldPos;
                    lookTarget = foot + new Vector3(0.10f, 1.26f, -0.45f);
                    camPos = foot + new Vector3(-1.20f, 1.85f, 1.45f);
                }
                else
                {
                    camPos = art.CloseUpCamPos;
                    lookTarget = art.CloseUpLookTarget;
                }
            }
            else if (!FreeGuyCameraDirector.TryResolveDefaultStationPose(canonical, out camPos, out lookTarget))
            {
                return;
            }

            _focusedStationId = canonical;
            if (cameraDirector != null)
            {
                cameraDirector.SetActiveStationId(canonical);
                cameraDirector.FlyToCustomPose(camPos, lookTarget, immediate);
            }

            EmitStationHeritageFocus(canonical);
        }

        public void EnterDropMode(string enabledFlag)
        {
            bool enable = enabledFlag == "1" || string.Equals(enabledFlag, "true", StringComparison.OrdinalIgnoreCase);
            _dropModeActive = enable;
            if (playerController != null)
            {
                playerController.SetDropMode(enable);
            }
        }

        public void TakeControlOfAgent(string personaId)
        {
            if (agentManager == null || playerController == null)
            {
                return;
            }

            if (string.IsNullOrEmpty(personaId) || string.Equals(personaId, "none", StringComparison.OrdinalIgnoreCase))
            {
                agentManager.SetPlayerControlledAgent("");
                playerController.BindControlledAgent("", null);
                if (cameraDirector != null)
                {
                    cameraDirector.SetFollowTarget(null);
                }
                return;
            }

            _focusedStationId = "";
            Transform target = agentManager.TryGetAgentTransform(personaId);
            agentManager.SetPlayerControlledAgent(personaId);
            agentManager.SetSelectedVillager(personaId);
            playerController.BindControlledAgent(personaId, target);
            if (cameraDirector != null && target != null)
            {
                cameraDirector.SetFollowTarget(target);
            }
        }

        public void TriggerPlayerAction(string actionName)
        {
            if (playerController == null || !playerController.HasControlledAvatar || string.IsNullOrEmpty(actionName))
            {
                return;
            }
            string cleaned = actionName.Trim();
            if (string.Equals(cleaned, "wave", StringComparison.OrdinalIgnoreCase)
                || string.Equals(cleaned, "greet", StringComparison.OrdinalIgnoreCase))
            {
                playerController.TriggerWave();
            }
            else if (string.Equals(cleaned, "work", StringComparison.OrdinalIgnoreCase)
                || string.Equals(cleaned, "craft", StringComparison.OrdinalIgnoreCase)
                || string.Equals(cleaned, "emote", StringComparison.OrdinalIgnoreCase))
            {
                playerController.TriggerWorkAction();
            }
            else if (string.Equals(cleaned, "jump", StringComparison.OrdinalIgnoreCase))
            {
                playerController.TriggerJump();
            }
        }

        public void SelectVillager(string personaId)
        {
            if (agentManager == null)
            {
                return;
            }
            if (string.IsNullOrEmpty(personaId))
            {
                agentManager.SetSelectedVillager("");
                return;
            }

            SimulationAgentManager.VillagerEntity ent = agentManager.TryGetAgent(personaId);
            if (ent != null)
            {
                EmitVillagerSelected(ent);
            }
        }

        public void FocusVillager(string personaId)
        {
            if (string.IsNullOrEmpty(personaId) || agentManager == null)
            {
                return;
            }

            string cleaned = personaId.Trim();
            if (TryFindMasterArtisanByPersonaId(cleaned, out MasterArtisanStationDef artDef))
            {
                FocusCraftStation(artDef.StationId);
                return;
            }

            SimulationAgentManager.VillagerEntity ent = agentManager.TryGetAgent(cleaned);
            if (ent == null || ent.RootTransform == null)
            {
                return;
            }

            if (playerController != null && playerController.HasControlledAvatar)
            {
                TakeControlOfAgent("");
            }

            _focusedStationId = "";
            Vector3 pos = ent.RootTransform.position;
            float yawRad = ent.RootTransform.eulerAngles.y * Mathf.Deg2Rad;
            Vector3 fwd = new Vector3(Mathf.Sin(yawRad), 0f, Mathf.Cos(yawRad));
            Vector3 right = new Vector3(fwd.z, 0f, -fwd.x);
            Vector3 camPos = pos + fwd * 4.4f + right * 2.4f + new Vector3(0f, 2.35f, 0f);
            Vector3 lookTarget = pos + new Vector3(0f, 1.25f, 0f);

            if (cameraDirector != null)
            {
                cameraDirector.SetActiveStationId("");
                cameraDirector.FlyToCustomPose(camPos, lookTarget, immediate: false);
            }
            EmitVillagerSelected(ent);
        }

        public void SetSimulationSpeed(string mult)
        {
            if (string.IsNullOrEmpty(mult))
            {
                return;
            }

            string cleaned = mult.Trim().ToLowerInvariant();
            float nextMult = _simulationSpeedMultiplier;
            if (cleaned == "pause" || cleaned == "paused")
            {
                nextMult = 0.0f;
            }
            else if (cleaned == "normal" || cleaned == "play")
            {
                nextMult = 1.0f;
            }
            else if (cleaned == "fast")
            {
                nextMult = 2.0f;
            }
            else if (float.TryParse(cleaned.Replace("x", ""), NumberStyles.Float, CultureInfo.InvariantCulture, out float parsed))
            {
                nextMult = Mathf.Clamp(parsed, 0.0f, 4.0f);
            }

            _simulationSpeedMultiplier = nextMult;
            _forceImmediateBubbleEmit = true;

#if UNITY_WEBGL && !UNITY_EDITOR
            string wsMsg = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"type\":\"set_sim_speed\",\"speed\":{0:F2},\"time_scale\":{0:F2}}}",
                _simulationSpeedMultiplier);
            FreeGuyJS_SendSimMessage(wsMsg);
#endif
            EmitSimStateToReact();
        }

        public void WhisperToVillager(string json)
        {
            if (string.IsNullOrEmpty(json) || agentManager == null)
            {
                return;
            }

            string personaId = "";
            string thought = "";
            string trimmed = json.Trim();
            if (trimmed.StartsWith("{", StringComparison.Ordinal))
            {
                WhisperCommandPayload cmd = JsonUtility.FromJson<WhisperCommandPayload>(trimmed);
                if (cmd != null)
                {
                    personaId = !string.IsNullOrEmpty(cmd.persona_id)
                        ? cmd.persona_id
                        : (!string.IsNullOrEmpty(cmd.personaId) ? cmd.personaId : cmd.id);
                    thought = !string.IsNullOrEmpty(cmd.thought)
                        ? cmd.thought
                        : (!string.IsNullOrEmpty(cmd.whisper)
                            ? cmd.whisper
                            : (!string.IsNullOrEmpty(cmd.prompt) ? cmd.prompt : cmd.utterance));
                }
            }
            else
            {
                int colonIdx = trimmed.IndexOf(':');
                if (colonIdx > 0 && colonIdx + 1 < trimmed.Length)
                {
                    personaId = trimmed.Substring(0, colonIdx).Trim();
                    thought = trimmed.Substring(colonIdx + 1).Trim();
                }
            }

            if (string.IsNullOrEmpty(personaId) || string.IsNullOrEmpty(thought))
            {
                return;
            }

            string cleanId = personaId.Trim();
            string cleanThought = thought.Trim();
            if (cleanThought.Length > 140)
            {
                cleanThought = cleanThought.Substring(0, 140);
            }

            SimulationAgentManager.VillagerEntity ent = agentManager.TryGetAgent(cleanId);
            if (ent == null)
            {
                return;
            }

            RegisterWhisperOverride(ent, cleanThought);
            ApplyActiveSocialAndWhisperOverrides();
            EmitVillagerSelected(ent);
            _forceImmediateBubbleEmit = true;

#if UNITY_WEBGL && !UNITY_EDITOR
            _rosterJsonSb.Clear();
            _rosterJsonSb.Append("{\"type\":\"whisper_thought\",\"persona_id\":\"");
            AppendJsonEscaped(_rosterJsonSb, cleanId);
            _rosterJsonSb.Append("\",\"thought\":\"");
            AppendJsonEscaped(_rosterJsonSb, cleanThought);
            _rosterJsonSb.Append("\"}");
            FreeGuyJS_SendSimMessage(_rosterJsonSb.ToString());
#endif
        }

        public void SetMusicMode(string musicMode)
        {
            if (audioDirector != null)
            {
                audioDirector.SetMusicMode(musicMode);
            }
        }

        /// <summary>
        /// WebGL SendMessage entrypoint ('SetHeadlessMode', '1'|'0') to stop all URP camera rendering,
        /// foliage, water koi, fauna, particles, and viewport bubble projection while keeping spatial audio
        /// and follow-character camera/listener tracking running at 10 Hz.
        /// Must remain uniquely named on SimulationBridgeController so SendMessage never collides with siblings.
        /// </summary>
        public void SetHeadlessMode(string enabledFlag)
        {
            string url = Application.absoluteURL;
            if (!string.IsNullOrEmpty(url) && TryReadUrlQueryParam(url, "capture", out string capVal) && capVal == "1")
            {
                return;
            }

            string norm = string.IsNullOrEmpty(enabledFlag) ? "" : enabledFlag.Trim().ToLowerInvariant();
            bool enable = norm == "1" || norm == "true" || norm == "on" || norm == "headless" || norm == "always";

            ResolveBridgeSubsystemRefs();

            if (_cachedBridgeCamera == null)
            {
                if (cameraDirector != null && cameraDirector.TargetCamera != null)
                {
                    _cachedBridgeCamera = cameraDirector.TargetCamera;
                }
                else
                {
                    _cachedBridgeCamera = Camera.main;
                    if (_cachedBridgeCamera == null)
                    {
                        _cachedBridgeCamera = FindFirstObjectByType<Camera>();
                    }
                }
            }
            if (_cachedBridgeCamera != null)
            {
                if (audioDirector != null)
                {
                    audioDirector.SetListenerCamera(_cachedBridgeCamera);
                }
                if (cameraDirector != null)
                {
                    cameraDirector.SetTargetCamera(_cachedBridgeCamera);
                }
            }

            Application.runInBackground = true;
            if (enable)
            {
                if (!_savedVSyncCaptured)
                {
                    _savedVSyncCount = QualitySettings.vSyncCount;
                    _savedVSyncCaptured = true;
                }
                QualitySettings.vSyncCount = 0;
                Application.targetFrameRate = 10;
            }
            else
            {
                if (_savedVSyncCaptured)
                {
                    QualitySettings.vSyncCount = _savedVSyncCount;
                }
                Application.targetFrameRate = -1;
            }

            _isHeadlessMode = enable;

            if (_cachedBridgeCamera != null)
            {
                _cachedBridgeCamera.enabled = !enable;
            }

            if (cameraDirector != null) cameraDirector.ApplyHeadlessState(enable);
            if (agentManager != null) agentManager.ApplyHeadlessState(enable);
            if (playerController != null) playerController.ApplyHeadlessState(enable);
            if (coupledWorkshop != null) coupledWorkshop.ApplyHeadlessState(enable);
            if (faunaController != null) faunaController.ApplyHeadlessState(enable);
            if (vividPondKoiDirector != null) vividPondKoiDirector.ApplyHeadlessState(enable);
            if (corridorSystem != null) corridorSystem.ApplyHeadlessState(enable);
            if (volumeDirector != null) volumeDirector.ApplyHeadlessState(enable);
            if (worldVfxDirector != null) worldVfxDirector.ApplyHeadlessState(enable);
            if (tactileVfxDirector != null) tactileVfxDirector.ApplyHeadlessState(enable);

            if (atmosphereController != null)
            {
                atmosphereController.enabled = !enable;
            }
            if (_sceneryAnimator != null)
            {
                _sceneryAnimator.enabled = !enable;
            }

            if (!enable)
            {
                _forceImmediateBubbleEmit = true;
                UpdateSwitchyardMicroVisibility();
            }

            EmitToReact("headless_state", enable ? "{\"headless\":true,\"hz\":10}" : "{\"headless\":false,\"hz\":60}");
        }

        /// <summary>
        /// WebGL SendMessage entrypoint ('FollowVillager', personaId|'') for passive third-person camera
        /// and 3D spatial audio listener tracking while letting the villager walk autonomously (no WASD takeover).
        /// Pass empty string or "none" to clear follow target.
        /// </summary>
        public void FollowVillager(string personaId)
        {
            ResolveBridgeSubsystemRefs();
            if (agentManager == null)
            {
                return;
            }

            // Release any active player possession so the villager keeps walking its autonomous path
            if (playerController != null && playerController.HasControlledAvatar)
            {
                agentManager.SetPlayerControlledAgent("");
                playerController.BindControlledAgent("", null);
            }

            string cleaned = string.IsNullOrEmpty(personaId) ? "" : personaId.Trim();
            if (string.IsNullOrEmpty(cleaned) || string.Equals(cleaned, "none", StringComparison.OrdinalIgnoreCase))
            {
                if (cameraDirector != null)
                {
                    cameraDirector.SetFollowTarget(null);
                }
                return;
            }

            SimulationAgentManager.VillagerEntity ent = agentManager.TryGetAgent(cleaned);
            if (ent == null || ent.RootTransform == null)
            {
                return;
            }

            _focusedStationId = "";
            agentManager.SetSelectedVillager(ent.PersonaId);
            if (cameraDirector != null)
            {
                cameraDirector.SetActiveStationId("");
                cameraDirector.SetFollowTarget(ent.RootTransform);
            }
            EmitVillagerSelected(ent);
        }

        // --- Outbound Unity -> FastAPI WS & React custom events ---

        public void EmitPlayerPoseToBackend(string personaId, Vector3 worldPos, float yawRad, Vector2Int tile)
        {
            string payload = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"type\":\"player_override\",\"persona_id\":\"{0}\",\"x\":{1:F2},\"y\":{2:F2},\"z\":{3:F2},\"yaw_rad\":{4:F3},\"tile_x\":{5},\"tile_y\":{6}}}",
                personaId, worldPos.x, worldPos.y, worldPos.z, yawRad, tile.x, tile.y);

#if UNITY_WEBGL && !UNITY_EDITOR
            FreeGuyJS_SendSimMessage(payload);
#endif
            EmitToReact("player_tile_change", payload);
        }

        public void EmitMapClickTile(Vector2Int tile, Vector3 worldPos)
        {
            string payload = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"tileX\":{0},\"tileY\":{1},\"worldX\":{2:F2},\"worldY\":{3:F2},\"worldZ\":{4:F2}}}",
                tile.x, tile.y, worldPos.x, worldPos.y, worldPos.z);
            EmitToReact("map_click", payload);
        }

        public void EmitVillagerSelected(SimulationAgentManager.VillagerEntity villager)
        {
            if (villager == null || villager.RootTransform == null)
            {
                return;
            }

            if (agentManager != null)
            {
                agentManager.SetSelectedVillager(villager.PersonaId);
            }

            bool isMasterArtisan = TryFindMasterArtisanByPersonaId(villager.PersonaId, out MasterArtisanStationDef artDef);
            Vector3 pos = villager.RootTransform.position;
            Vector2Int tile = _projector.UnityXZToReverieTile(pos.x, pos.z);

            VillagerSelectedEventPayload evt = new VillagerSelectedEventPayload
            {
                persona_id = villager.PersonaId ?? "",
                personaId = villager.PersonaId ?? "",
                id = villager.PersonaId ?? "",
                name = villager.DisplayName ?? "",
                displayName = villager.DisplayName ?? "",
                occupation = villager.Occupation ?? "",
                role = villager.Occupation ?? "",
                ethnic_group = isMasterArtisan ? artDef.EthnicGroup : "Na Hang Valley",
                ethnicGroup = isMasterArtisan ? artDef.EthnicGroup : "Na Hang Valley",
                station_id = isMasterArtisan ? artDef.StationId : "",
                stationId = isMasterArtisan ? artDef.StationId : "",
                station_name = isMasterArtisan ? artDef.StationLandmarkName : "",
                stationName = isMasterArtisan ? artDef.StationLandmarkName : "",
                current_activity = villager.CurrentActivity ?? "",
                activity = villager.CurrentActivity ?? "",
                currently = villager.CurrentActivity ?? "",
                pronunciatio = villager.Pronunciatio ?? "",
                latest_utterance = villager.LatestUtterance ?? "",
                heritage_note = isMasterArtisan ? artDef.HeritageNote : "",
                heritageNote = isMasterArtisan ? artDef.HeritageNote : "",
                acoustic_cue = isMasterArtisan ? artDef.AcousticCue : "",
                acousticCue = isMasterArtisan ? artDef.AcousticCue : "",
                current_landmark_id = villager.CurrentLandmarkId ?? "",
                chatting_with = villager.ChattingWith ?? "",
                chattingWith = villager.ChattingWith ?? "",
                is_artisan = isMasterArtisan,
                x = pos.x,
                y = pos.y,
                z = pos.z,
                tile_x = tile.x,
                tile_y = tile.y,
                tileX = tile.x,
                tileY = tile.y
            };
            EmitToReact("villager_selected", JsonUtility.ToJson(evt));

            if (isMasterArtisan)
            {
                EmitArtisanFocusedPayload(
                    artDef.StationId,
                    artDef.StationLandmarkName,
                    artDef.PersonaId,
                    artDef.Name,
                    artDef.Title,
                    artDef.EthnicGroup,
                    villager.CurrentActivity ?? artDef.Activity,
                    villager.Pronunciatio ?? artDef.Emoji,
                    villager.LatestUtterance ?? artDef.Utterance,
                    artDef.HeritageNote,
                    artDef.AcousticCue,
                    cutawayRecommended: artDef.StationId == "artisan_blacksmith");
            }
        }

        private void EmitStationHeritageFocus(string canonicalStationId)
        {
            if (canonicalStationId == "watermill_sawmill")
            {
                if (TryFindMasterArtisanByPersonaId("artisan_blacksmith", out MasterArtisanStationDef smith))
                {
                    if (agentManager != null)
                    {
                        agentManager.SetSelectedVillager(smith.PersonaId);
                    }
                    EmitArtisanFocusedPayload(
                        "watermill_sawmill",
                        smith.StationLandmarkName,
                        smith.PersonaId,
                        smith.Name,
                        smith.Title,
                        smith.EthnicGroup,
                        "Coupled overshot waterwheel driving 24T-to-10T frame-saw, leather bellows & 4-cam trip-hammer",
                        "🪚",
                        smith.Utterance,
                        smith.HeritageNote,
                        smith.AcousticCue,
                        cutawayRecommended: true);
                }
                return;
            }

            if (canonicalStationId == "powerhouse_rotors")
            {
                if (agentManager != null)
                {
                    agentManager.SetSelectedVillager("chu_hung");
                }
                EmitArtisanFocusedPayload(
                    "powerhouse_rotors",
                    "Nhà máy Thủy điện Tuyên Quang (3 × 114 MW)",
                    "chu_hung",
                    "Chú Hùng",
                    "342 MW Hydro Turbine Hall",
                    "EVN Tuyên Quang",
                    "Three vertical-shaft Francis hydro-generators spinning in phase with reservoir penstock discharge",
                    "⚡",
                    "Ba tổ máy Francis 342 MW vận hành đồng bộ đưa điện sạch lên lưới 220kV!",
                    "Commissioned on the Gâm River at Na Hang, three 114 MW vertical Francis units pair flood regulation with clean highland hydropower.",
                    "342 MW Francis generator hum & tailrace draft-tube surge",
                    cutawayRecommended: true);
                return;
            }

            if (TryFindMasterArtisanByStation(canonicalStationId, out int idx))
            {
                MasterArtisanStationDef art = _masterArtisans[idx];
                if (agentManager != null)
                {
                    SimulationAgentManager.VillagerEntity ent = agentManager.TryGetAgent(art.PersonaId);
                    if (ent != null)
                    {
                        EmitVillagerSelected(ent);
                        return;
                    }
                }
                EmitArtisanFocusedPayload(
                    art.StationId,
                    art.StationLandmarkName,
                    art.PersonaId,
                    art.Name,
                    art.Title,
                    art.EthnicGroup,
                    art.Activity,
                    art.Emoji,
                    art.Utterance,
                    art.HeritageNote,
                    art.AcousticCue,
                    cutawayRecommended: false);
            }
        }

        private void EmitArtisanFocusedPayload(
            string stationId,
            string stationName,
            string personaId,
            string name,
            string occupation,
            string ethnicGroup,
            string activity,
            string emoji,
            string utterance,
            string heritageNote,
            string acousticCue,
            bool cutawayRecommended)
        {
            ArtisanFocusedEventPayload payload = new ArtisanFocusedEventPayload
            {
                station_id = stationId,
                stationId = stationId,
                station_name = stationName,
                stationName = stationName,
                persona_id = personaId,
                personaId = personaId,
                id = personaId,
                name = name,
                occupation = occupation,
                ethnic_group = ethnicGroup,
                ethnicGroup = ethnicGroup,
                activity = activity,
                pronunciatio = emoji,
                latest_utterance = utterance,
                heritage_note = heritageNote,
                heritageNote = heritageNote,
                acoustic_cue = acousticCue,
                acousticCue = acousticCue,
                cutaway_recommended = cutawayRecommended
            };
            EmitToReact("artisan_focused", JsonUtility.ToJson(payload));
        }

        private void EmitMechanicsStateToReact()
        {
            bool open = IsCutawayOpen;
            float sluice = CurrentSluiceOpening;
            float wheelRpm = coupledWorkshop != null ? coupledWorkshop.WheelRpm : (sluice * 21.5f);
            int strikes = coupledWorkshop != null ? coupledWorkshop.HammerStrikeCount : 0;

            string json = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"cutawayOpen\":{0},\"sluiceOpening\":{1:F3},\"wheelRpm\":{2:F1},\"hammerStrikes\":{3}}}",
                open ? "true" : "false",
                sluice,
                wheelRpm,
                strikes);
            EmitToReact("mechanics_state", json);
        }

        private void EmitSimStateToReact()
        {
            int activeChats = CountActiveSocialEncounters();
            string json = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"speed\":{0:F2},\"paused\":{1},\"activeChats\":{2}}}",
                _simulationSpeedMultiplier,
                _simulationSpeedMultiplier <= 0.001f ? "true" : "false",
                activeChats);
            EmitToReact("sim_state", json);
        }

        public void EmitToReact(string eventType, string jsonPayload)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            FreeGuyJS_EmitEvent(eventType, jsonPayload);
#endif
        }

        private void Update()
        {
            float unscaledDt = Mathf.Min(Time.unscaledDeltaTime > 0f ? Time.unscaledDeltaTime : Time.deltaTime, 0.1f);

            // Sync possession release when PlayerAvatarController drops control via Escape or preset hotkey
            if (agentManager != null &&
                playerController != null &&
                !string.IsNullOrEmpty(agentManager.LocallyControlledPersonaId) &&
                !playerController.HasControlledAvatar)
            {
                agentManager.SetPlayerControlledAgent("");
            }

            // Keyboard [C] architectural cutaway shortcut & click picking skipped in headless standby
            if (!_isHeadlessMode)
            {
                if (Input.GetKeyDown(KeyCode.C) &&
                    !Input.GetKey(KeyCode.LeftControl) &&
                    !Input.GetKey(KeyCode.RightControl) &&
                    !Input.GetKey(KeyCode.LeftCommand) &&
                    !Input.GetKey(KeyCode.RightCommand) &&
                    (Time.unscaledTime - _lastCutawayCommandTime) > 0.18f)
                {
                    ToggleCutawayMode();
                }

                HandleVillagerClickSelection();
            }

            // Smooth multi-waypoint landmark patrol loops across standalone + offline corner villagers
            if (_offlinePatrols.Length > 0 && agentManager != null)
            {
                if (_simulationSpeedMultiplier > 0.001f)
                {
                    StepOfflinePatrolLoops(Time.deltaTime * _simulationSpeedMultiplier, _simulationSpeedMultiplier);
                }
            }

            // Emergent villager-to-villager Ghibli social encounters + user Whisper prompt overrides
            if (agentManager != null)
            {
                StepSocialEncounters(Time.deltaTime);
                StepWhisperOverrides(unscaledDt);
                ApplyActiveSocialAndWhisperOverrides();
            }

            // Zero-GC per-frame coupled mechanical workshop -> spatial WebAudio foley bridge
            if (audioDirector != null && coupledWorkshop != null)
            {
                audioDirector.UpdateWorkshopMechanics(
                    coupledWorkshop.SluiceOpening,
                    coupledWorkshop.WheelRpm,
                    coupledWorkshop.HammerStrikeCount,
                    coupledWorkshop.IsCutawayOpen);
            }

            if (!_isHeadlessMode && (Time.frameCount & 7) == 0)
            {
                UpdateSwitchyardMicroVisibility();
            }

            _telemetryTimer += unscaledDt;
            if (_telemetryTimer >= 1.0f)
            {
                _telemetryTimer = 0f;
                float fps = unscaledDt > 1e-4f ? 1.0f / unscaledDt : 60.0f;
                int voices = audioDirector != null ? audioDirector.ActiveSpatialVoices : 0;
                int agents = agentManager != null ? agentManager.ActiveAgentCount : 0;
                string telemetry = string.Format(
                    CultureInfo.InvariantCulture,
                    "{{\"simId\":\"{0}\",\"fps\":{1:F1},\"agents\":{2},\"spatialVoices\":{3},\"graphicsApi\":\"{4}\"}}",
                    _activeSimId, fps, agents, voices, _cachedGraphicsApi);
                EmitToReact("telemetry", telemetry);
                EmitSimRosterToReact();
            }
        }

        private void LateUpdate()
        {
            if (agentManager == null)
            {
                return;
            }

            // 1. When simulation pace is paused (0x), hold autonomous villagers gracefully in place with idle breathing
            if (_simulationSpeedMultiplier <= 0.001f)
            {
                IReadOnlyList<SimulationAgentManager.VillagerEntity> all = agentManager.Agents;
                for (int i = 0; i < all.Count; i++)
                {
                    SimulationAgentManager.VillagerEntity v = all[i];
                    if (v == null || v.RootTransform == null || v.IsPlayerControlled)
                    {
                        continue;
                    }
                    v.TargetPosition = v.RootTransform.position;
                    v.TargetSpeedMps = 0f;
                }
            }

            // 2. Keep stationed Master Craft Artisans grounded flush on their elevated stone plinths & sawmill deck (zero GC)
            if (_masterArtisans != null)
            {
                for (int i = 0; i < _masterArtisans.Length; i++)
                {
                    ref MasterArtisanStationDef art = ref _masterArtisans[i];
                    SimulationAgentManager.VillagerEntity ent = agentManager.TryGetAgent(art.PersonaId);
                    if (ent == null || ent.RootTransform == null || ent.IsPlayerControlled)
                    {
                        continue;
                    }

                    Vector3 pinnedPos = art.UseDynamicBlacksmithAnchor && coupledWorkshop != null
                        ? coupledWorkshop.BlacksmithAnvilWorldPos
                        : art.WorldFootPos;
                    ent.TargetPosition = pinnedPos;
                    ent.TargetYawDeg = art.YawRad * Mathf.Rad2Deg;
                    ent.TargetSpeedMps = 0f;
                    ent.RootTransform.position = pinnedPos;
                }
            }

            // 3. Project visible villagers (< 105m, front of camera) via Camera.main.WorldToViewportPoint at ~10 Hz (zero GC)
            if (!_isHeadlessMode)
            {
                float unscaledDt = Mathf.Min(Time.unscaledDeltaTime > 0f ? Time.unscaledDeltaTime : 0.016f, 0.1f);
                _bubbleEmitTimer += unscaledDt;
                if (_forceImmediateBubbleEmit || _bubbleEmitTimer >= BubbleEmitIntervalSec)
                {
                    _bubbleEmitTimer = 0f;
                    bool sendRosterToo = _forceImmediateBubbleEmit;
                    _forceImmediateBubbleEmit = false;
                    EmitVillagerBubblesToReact();
                    if (sendRosterToo)
                    {
                        EmitSimRosterToReact();
                    }
                }
            }
        }

        private void StepOfflinePatrolLoops(float scaledDt, float speedMult)
        {
            float clampedDt = Mathf.Clamp(scaledDt, 0f, 0.25f);
            if (clampedDt <= 0f)
            {
                return;
            }

            for (int i = 0; i < _offlinePatrols.Length; i++)
            {
                ref OfflinePatrolState st = ref _offlinePatrols[i];
                if (st.LoopKnots == null || st.LoopKnots.Length < 4)
                {
                    continue;
                }
                if (_receivedLiveBackendFrame && !agentManager.IsOfflineDefaultPersona(st.PersonaId))
                {
                    continue;
                }

                // Pause patrol progression while engaged in a face-to-face Ghibli village conversation
                if (IsPersonaInActiveSocialEncounter(st.PersonaId))
                {
                    continue;
                }

                if (st.PauseRemainingSec > 0f)
                {
                    st.PauseRemainingSec -= clampedDt;
                    KineticCorridorSystem.EvaluateCatmullRom(st.LoopKnots, closed: true, st.NormalizedU, out Vector3 pausePos, out Vector3 pauseFwd);
                    if (_heightSampler != null)
                    {
                        pausePos.y = _heightSampler.SampleWalkableHeight(pausePos.x, pausePos.z);
                    }
                    float pauseYaw = Mathf.Atan2(pauseFwd.x, pauseFwd.z);
                    agentManager.UpdateOfflinePersonaMotion(st.PersonaId, pausePos, pauseYaw, 0f, st.StationActivity);
                    continue;
                }

                float prevU = st.NormalizedU;
                float du = (st.WalkSpeedMps * clampedDt) / st.LoopLengthM;
                st.NormalizedU += du;
                if (st.NormalizedU >= 1.0f)
                {
                    st.NormalizedU -= Mathf.Floor(st.NormalizedU);
                    st.LastStationIndex = -1;
                }

                // Trigger role-authentic highland craft / gauge inspection / music station pauses
                if (st.LastStationIndex != 0 && prevU < st.StationU0 && st.NormalizedU >= st.StationU0)
                {
                    st.NormalizedU = st.StationU0;
                    st.LastStationIndex = 0;
                    st.PauseRemainingSec = st.StationDurationSec;
                }
                else if (st.LastStationIndex != 1 && prevU < st.StationU1 && st.NormalizedU >= st.StationU1)
                {
                    st.NormalizedU = st.StationU1;
                    st.LastStationIndex = 1;
                    st.PauseRemainingSec = st.StationDurationSec;
                }

                KineticCorridorSystem.EvaluateCatmullRom(st.LoopKnots, closed: true, st.NormalizedU, out Vector3 targetPos, out Vector3 fwd);
                if (_heightSampler != null)
                {
                    targetPos.y = _heightSampler.SampleWalkableHeight(targetPos.x, targetPos.z);
                }
                float yawRad = Mathf.Atan2(fwd.x, fwd.z);
                bool pausedNow = st.PauseRemainingSec > 0f;
                agentManager.UpdateOfflinePersonaMotion(
                    st.PersonaId,
                    targetPos,
                    yawRad,
                    pausedNow ? 0f : st.WalkSpeedMps * Mathf.Max(0.5f, speedMult),
                    pausedNow ? st.StationActivity : st.WalkActivity);
            }
        }

        private void StepSocialEncounters(float rawDt)
        {
            if (_simulationSpeedMultiplier <= 0.001f)
            {
                return;
            }

            float simDt = Mathf.Clamp(rawDt * _simulationSpeedMultiplier, 0f, 0.25f);
            if (simDt <= 0f)
            {
                return;
            }

            // 1. Tick pair cooldowns
            for (int c = 0; c < _pairCooldowns.Length; c++)
            {
                if (_pairCooldowns[c].Active)
                {
                    _pairCooldowns[c].RemainingSec -= simDt;
                    if (_pairCooldowns[c].RemainingSec <= 0f)
                    {
                        _pairCooldowns[c].Active = false;
                    }
                }
            }

            // 2. Tick active 7s village encounters
            for (int s = 0; s < _socialEncounters.Length; s++)
            {
                if (!_socialEncounters[s].Active)
                {
                    continue;
                }

                _socialEncounters[s].RemainingSec -= simDt;
                if (_socialEncounters[s].RemainingSec <= 0f)
                {
                    FinishSocialEncounter(ref _socialEncounters[s]);
                    _forceImmediateBubbleEmit = true;
                }
            }

            // 3. Detect new proximity encounters (<= 6.5m) between patrolling villagers
            IReadOnlyList<SimulationAgentManager.VillagerEntity> agents = agentManager.Agents;
            int count = agents.Count;
            for (int i = 0; i < count; i++)
            {
                SimulationAgentManager.VillagerEntity entA = agents[i];
                if (entA == null || entA.RootTransform == null || entA.IsPlayerControlled)
                {
                    continue;
                }
                if (IsMasterArtisanId(entA.PersonaId) || IsPersonaInActiveSocialEncounter(entA.PersonaId))
                {
                    continue;
                }
                if (!string.IsNullOrEmpty(entA.ChattingWith))
                {
                    continue;
                }

                Vector3 posA = entA.RootTransform.position;
                for (int j = i + 1; j < count; j++)
                {
                    SimulationAgentManager.VillagerEntity entB = agents[j];
                    if (entB == null || entB.RootTransform == null || entB.IsPlayerControlled)
                    {
                        continue;
                    }
                    if (IsMasterArtisanId(entB.PersonaId) || IsPersonaInActiveSocialEncounter(entB.PersonaId))
                    {
                        continue;
                    }
                    if (!string.IsNullOrEmpty(entB.ChattingWith))
                    {
                        continue;
                    }
                    if (IsPairOnSocialCooldown(entA.PersonaId, entB.PersonaId))
                    {
                        continue;
                    }

                    Vector3 posB = entB.RootTransform.position;
                    if (Mathf.Abs(posA.y - posB.y) > 2.8f)
                    {
                        continue;
                    }

                    float dx = posB.x - posA.x;
                    float dz = posB.z - posA.z;
                    float distSq = dx * dx + dz * dz;
                    if (distSq <= SocialTriggerRadiusSq && distSq >= 0.04f)
                    {
                        if (TryStartSocialEncounter(entA, entB, posA, posB, dx, dz, Mathf.Sqrt(distSq)))
                        {
                            _forceImmediateBubbleEmit = true;
                            break;
                        }
                    }
                }
            }
        }

        private bool TryStartSocialEncounter(
            SimulationAgentManager.VillagerEntity entA,
            SimulationAgentManager.VillagerEntity entB,
            Vector3 posA,
            Vector3 posB,
            float dx,
            float dz,
            float horizDist)
        {
            int freeSlot = -1;
            for (int s = 0; s < _socialEncounters.Length; s++)
            {
                if (!_socialEncounters[s].Active)
                {
                    freeSlot = s;
                    break;
                }
            }
            if (freeSlot < 0)
            {
                return false;
            }

            Vector2 dirXZ = new Vector2(dx / horizDist, dz / horizDist);
            Vector2 midXZ = new Vector2((posA.x + posB.x) * 0.5f, (posA.z + posB.z) * 0.5f);
            Vector2 dryA = EnsureDryWalkablePoint(_heightSampler, midXZ - dirXZ * SocialStandoffHalfGapM);
            Vector2 dryB = EnsureDryWalkablePoint(_heightSampler, midXZ + dirXZ * SocialStandoffHalfGapM);
            float yA = _heightSampler != null ? _heightSampler.SampleWalkableHeight(dryA.x, dryA.y) : posA.y;
            float yB = _heightSampler != null ? _heightSampler.SampleWalkableHeight(dryB.x, dryB.y) : posB.y;

            Vector3 standA = new Vector3(dryA.x, yA, dryA.y);
            Vector3 standB = new Vector3(dryB.x, yB, dryB.y);
            float yawA = Mathf.Atan2(standB.x - standA.x, standB.z - standA.z);
            float yawB = Mathf.Atan2(standA.x - standB.x, standA.z - standB.z);

            SocialDialogueExchange ex = CuratedGhibliExchanges[_nextDialogueExchangeIndex % CuratedGhibliExchanges.Length];
            _nextDialogueExchangeIndex++;

            string nameA = !string.IsNullOrEmpty(entA.DisplayName) ? entA.DisplayName : entA.PersonaId;
            string nameB = !string.IsNullOrEmpty(entB.DisplayName) ? entB.DisplayName : entB.PersonaId;

            _socialEncounters[freeSlot] = new SocialEncounterSlot
            {
                Active = true,
                PersonaIdA = entA.PersonaId,
                PersonaIdB = entB.PersonaId,
                NameA = nameA,
                NameB = nameB,
                StandPosA = standA,
                StandPosB = standB,
                YawRadA = yawA,
                YawRadB = yawB,
                LineA = ex.LineA,
                LineB = ex.LineB,
                ChatActivityA = "Chatting warmly with " + nameB,
                ChatActivityB = "Chatting warmly with " + nameA,
                SavedUtteranceA = entA.LatestUtterance ?? "",
                SavedUtteranceB = entB.LatestUtterance ?? "",
                SavedActivityA = entA.CurrentActivity ?? "",
                SavedActivityB = entB.CurrentActivity ?? "",
                RemainingSec = SocialConversationDurationSec
            };
            return true;
        }

        private void FinishSocialEncounter(ref SocialEncounterSlot slot)
        {
            slot.Active = false;
            AddPairSocialCooldown(slot.PersonaIdA, slot.PersonaIdB, SocialPairCooldownSec);

            SimulationAgentManager.VillagerEntity entA = agentManager != null ? agentManager.TryGetAgent(slot.PersonaIdA) : null;
            if (entA != null)
            {
                entA.ChattingWith = "";
                if (!HasActiveWhisperOverride(entA.PersonaId))
                {
                    entA.LatestUtterance = slot.SavedUtteranceA;
                    entA.CurrentActivity = slot.SavedActivityA;
                }
            }

            SimulationAgentManager.VillagerEntity entB = agentManager != null ? agentManager.TryGetAgent(slot.PersonaIdB) : null;
            if (entB != null)
            {
                entB.ChattingWith = "";
                if (!HasActiveWhisperOverride(entB.PersonaId))
                {
                    entB.LatestUtterance = slot.SavedUtteranceB;
                    entB.CurrentActivity = slot.SavedActivityB;
                }
            }
        }

        private void RegisterWhisperOverride(SimulationAgentManager.VillagerEntity ent, string cleanThought)
        {
            int targetIdx = -1;
            for (int i = 0; i < _whisperOverrides.Length; i++)
            {
                if (_whisperOverrides[i].Active && string.Equals(_whisperOverrides[i].PersonaId, ent.PersonaId, StringComparison.Ordinal))
                {
                    targetIdx = i;
                    break;
                }
                if (!_whisperOverrides[i].Active && targetIdx < 0)
                {
                    targetIdx = i;
                }
            }
            if (targetIdx < 0)
            {
                targetIdx = 0;
            }

            string prevEmoji = _whisperOverrides[targetIdx].Active
                ? _whisperOverrides[targetIdx].SavedEmoji
                : (string.IsNullOrEmpty(ent.Pronunciatio) ? "🌿" : ent.Pronunciatio);
            string prevUtterance = _whisperOverrides[targetIdx].Active
                ? _whisperOverrides[targetIdx].SavedUtterance
                : (ent.LatestUtterance ?? "");

            _whisperOverrides[targetIdx] = new WhisperOverrideSlot
            {
                Active = true,
                PersonaId = ent.PersonaId,
                RawThought = cleanThought,
                BubbleUtterance = cleanThought,
                ActivityLabel = "Pondering whisper: " + cleanThought,
                SavedEmoji = prevEmoji,
                SavedUtterance = prevUtterance,
                RemainingSec = 25.0f
            };
        }

        private void StepWhisperOverrides(float unscaledDt)
        {
            for (int i = 0; i < _whisperOverrides.Length; i++)
            {
                if (!_whisperOverrides[i].Active)
                {
                    continue;
                }

                _whisperOverrides[i].RemainingSec -= unscaledDt;
                if (_whisperOverrides[i].RemainingSec <= 0f)
                {
                    string pid = _whisperOverrides[i].PersonaId;
                    string savedEmoji = _whisperOverrides[i].SavedEmoji;
                    string savedUtt = _whisperOverrides[i].SavedUtterance;
                    _whisperOverrides[i].Active = false;

                    SimulationAgentManager.VillagerEntity ent = agentManager != null ? agentManager.TryGetAgent(pid) : null;
                    if (ent != null)
                    {
                        ent.Pronunciatio = savedEmoji;
                        ent.LatestUtterance = savedUtt;
                    }
                    _forceImmediateBubbleEmit = true;
                }
            }
        }

        private void ApplyActiveSocialAndWhisperOverrides()
        {
            if (agentManager == null)
            {
                return;
            }

            // 1. Apply active face-to-face Ghibli village chats (honoring live WS positions when connected!)
            for (int s = 0; s < _socialEncounters.Length; s++)
            {
                if (!_socialEncounters[s].Active)
                {
                    continue;
                }

                ref SocialEncounterSlot slot = ref _socialEncounters[s];
                SimulationAgentManager.VillagerEntity entA = agentManager.TryGetAgent(slot.PersonaIdA);
                SimulationAgentManager.VillagerEntity entB = agentManager.TryGetAgent(slot.PersonaIdB);

                if (entA != null && !entA.IsPlayerControlled)
                {
                    if (!_receivedLiveBackendFrame)
                    {
                        float stepSpeed = _simulationSpeedMultiplier > 0.001f ? 1.15f * _simulationSpeedMultiplier : 0f;
                        entA.TargetPosition = slot.StandPosA;
                        entA.TargetYawDeg = slot.YawRadA * Mathf.Rad2Deg;
                        entA.TargetSpeedMps = stepSpeed;
                    }
                    else if (entB != null && entA.RootTransform != null && entB.RootTransform != null)
                    {
                        Vector3 diff = entB.RootTransform.position - entA.RootTransform.position;
                        if (diff.x * diff.x + diff.z * diff.z > 0.04f)
                        {
                            entA.TargetYawDeg = Mathf.Atan2(diff.x, diff.z) * Mathf.Rad2Deg;
                        }
                    }

                    if (string.IsNullOrEmpty(entA.ChattingWith))
                    {
                        entA.ChattingWith = slot.NameB;
                    }
                    entA.CurrentActivity = slot.ChatActivityA;
                    entA.LatestUtterance = slot.LineA;
                }

                if (entB != null && !entB.IsPlayerControlled)
                {
                    if (!_receivedLiveBackendFrame)
                    {
                        float stepSpeed = _simulationSpeedMultiplier > 0.001f ? 1.15f * _simulationSpeedMultiplier : 0f;
                        entB.TargetPosition = slot.StandPosB;
                        entB.TargetYawDeg = slot.YawRadB * Mathf.Rad2Deg;
                        entB.TargetSpeedMps = stepSpeed;
                    }
                    else if (entA != null && entA.RootTransform != null && entB.RootTransform != null)
                    {
                        Vector3 diff = entA.RootTransform.position - entB.RootTransform.position;
                        if (diff.x * diff.x + diff.z * diff.z > 0.04f)
                        {
                            entB.TargetYawDeg = Mathf.Atan2(diff.x, diff.z) * Mathf.Rad2Deg;
                        }
                    }

                    if (string.IsNullOrEmpty(entB.ChattingWith))
                    {
                        entB.ChattingWith = slot.NameA;
                    }
                    entB.CurrentActivity = slot.ChatActivityB;
                    entB.LatestUtterance = slot.LineB;
                }
            }

            // 2. Apply active user Whisper prompt overrides on top (preserving artisan seated keyword when needed)
            for (int w = 0; w < _whisperOverrides.Length; w++)
            {
                if (!_whisperOverrides[w].Active)
                {
                    continue;
                }

                ref WhisperOverrideSlot ws = ref _whisperOverrides[w];
                SimulationAgentManager.VillagerEntity ent = agentManager.TryGetAgent(ws.PersonaId);
                if (ent == null)
                {
                    continue;
                }

                ent.Pronunciatio = "💭";
                ent.LatestUtterance = ws.BubbleUtterance;
                if (!string.Equals(ws.PersonaId, "artisan_brocade", StringComparison.Ordinal))
                {
                    ent.CurrentActivity = ws.ActivityLabel;
                }
            }
        }

        private bool IsMasterArtisanId(string personaId)
        {
            if (string.IsNullOrEmpty(personaId) || _masterArtisans == null)
            {
                return false;
            }
            for (int i = 0; i < _masterArtisans.Length; i++)
            {
                if (string.Equals(_masterArtisans[i].PersonaId, personaId, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private bool IsPersonaInActiveSocialEncounter(string personaId)
        {
            if (string.IsNullOrEmpty(personaId))
            {
                return false;
            }
            for (int s = 0; s < _socialEncounters.Length; s++)
            {
                if (_socialEncounters[s].Active &&
                    (string.Equals(_socialEncounters[s].PersonaIdA, personaId, StringComparison.Ordinal) ||
                     string.Equals(_socialEncounters[s].PersonaIdB, personaId, StringComparison.Ordinal)))
                {
                    return true;
                }
            }
            return false;
        }

        private int CountActiveSocialEncounters()
        {
            int total = 0;
            for (int s = 0; s < _socialEncounters.Length; s++)
            {
                if (_socialEncounters[s].Active)
                {
                    total++;
                }
            }
            return total;
        }

        private bool HasActiveWhisperOverride(string personaId)
        {
            if (string.IsNullOrEmpty(personaId))
            {
                return false;
            }
            for (int i = 0; i < _whisperOverrides.Length; i++)
            {
                if (_whisperOverrides[i].Active && string.Equals(_whisperOverrides[i].PersonaId, personaId, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private bool IsPairOnSocialCooldown(string idA, string idB)
        {
            for (int i = 0; i < _pairCooldowns.Length; i++)
            {
                if (!_pairCooldowns[i].Active)
                {
                    continue;
                }
                bool match =
                    (string.Equals(_pairCooldowns[i].PersonaIdA, idA, StringComparison.Ordinal) &&
                     string.Equals(_pairCooldowns[i].PersonaIdB, idB, StringComparison.Ordinal)) ||
                    (string.Equals(_pairCooldowns[i].PersonaIdA, idB, StringComparison.Ordinal) &&
                     string.Equals(_pairCooldowns[i].PersonaIdB, idA, StringComparison.Ordinal));
                if (match)
                {
                    return true;
                }
            }
            return false;
        }

        private void AddPairSocialCooldown(string idA, string idB, float durationSec)
        {
            int freeIdx = 0;
            float minRem = float.MaxValue;
            for (int i = 0; i < _pairCooldowns.Length; i++)
            {
                if (!_pairCooldowns[i].Active)
                {
                    freeIdx = i;
                    break;
                }
                if (_pairCooldowns[i].RemainingSec < minRem)
                {
                    minRem = _pairCooldowns[i].RemainingSec;
                    freeIdx = i;
                }
            }
            _pairCooldowns[freeIdx] = new PairCooldownSlot
            {
                Active = true,
                PersonaIdA = idA,
                PersonaIdB = idB,
                RemainingSec = durationSec
            };
        }

        private void EmitVillagerBubblesToReact()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            if (agentManager == null)
            {
                return;
            }

            Camera cam = Camera.main;
            if (cam == null)
            {
                return;
            }

            Vector3 camPos = cam.transform.position;
            IReadOnlyList<SimulationAgentManager.VillagerEntity> agents = agentManager.Agents;
            int count = agents.Count;

            _bubbleJsonSb.Clear();
            _bubbleJsonSb.Append("{\"speed\":");
            AppendFixed2(_bubbleJsonSb, _simulationSpeedMultiplier);
            _bubbleJsonSb.Append(",\"activeChats\":");
            _bubbleJsonSb.Append(CountActiveSocialEncounters());
            _bubbleJsonSb.Append(",\"bubbles\":[");

            bool first = true;
            for (int i = 0; i < count; i++)
            {
                SimulationAgentManager.VillagerEntity ent = agents[i];
                if (ent == null || ent.RootTransform == null || !ent.RootTransform.gameObject.activeInHierarchy)
                {
                    continue;
                }

                Vector3 worldPos = ent.RootTransform.position;
                float dist = Vector3.Distance(camPos, worldPos);
                if (dist > MaxBubbleDistanceM)
                {
                    continue;
                }

                bool isSeatedWeaver = string.Equals(ent.PersonaId, "artisan_brocade", StringComparison.Ordinal);
                float headTopM = isSeatedWeaver ? 1.36f : 1.72f;
                float extraFloatM = Mathf.Lerp(0.16f, 0.42f, Mathf.InverseLerp(2.2f, 10.0f, dist));
                Vector3 anchorPos = worldPos + new Vector3(0f, headTopM + extraFloatM, 0f);
                Vector3 vp = cam.WorldToViewportPoint(anchorPos);

                if (vp.z <= 0.35f || vp.x < -0.05f || vp.x > 1.05f || vp.y < -0.05f || vp.y > 1.05f)
                {
                    continue;
                }

                float nx = vp.x;
                float ny = 1.0f - vp.y;
                bool isArtisan = IsMasterArtisanId(ent.PersonaId);
                bool isWhispered = HasActiveWhisperOverride(ent.PersonaId);

                if (!first)
                {
                    _bubbleJsonSb.Append(',');
                }
                first = false;

                _bubbleJsonSb.Append("{\"id\":\"");
                AppendJsonEscaped(_bubbleJsonSb, ent.PersonaId);
                _bubbleJsonSb.Append("\",\"name\":\"");
                AppendJsonEscaped(_bubbleJsonSb, ent.DisplayName);
                _bubbleJsonSb.Append("\",\"emoji\":\"");
                AppendJsonEscaped(_bubbleJsonSb, ent.Pronunciatio);
                _bubbleJsonSb.Append("\",\"activity\":\"");
                AppendJsonEscaped(_bubbleJsonSb, ent.CurrentActivity);
                _bubbleJsonSb.Append("\",\"utterance\":\"");
                AppendJsonEscaped(_bubbleJsonSb, ent.LatestUtterance);
                _bubbleJsonSb.Append("\",\"chattingWith\":\"");
                AppendJsonEscaped(_bubbleJsonSb, ent.ChattingWith);
                _bubbleJsonSb.Append("\",\"nx\":");
                AppendFixed4(_bubbleJsonSb, nx);
                _bubbleJsonSb.Append(",\"ny\":");
                AppendFixed4(_bubbleJsonSb, ny);
                _bubbleJsonSb.Append(",\"dist\":");
                AppendFixed2(_bubbleJsonSb, dist);
                _bubbleJsonSb.Append(",\"isArtisan\":");
                _bubbleJsonSb.Append(isArtisan ? "true" : "false");
                _bubbleJsonSb.Append(",\"isWhispered\":");
                _bubbleJsonSb.Append(isWhispered ? "true" : "false");
                _bubbleJsonSb.Append('}');
            }

            _bubbleJsonSb.Append("]}");
            FreeGuyJS_EmitEvent("villager_bubbles", _bubbleJsonSb.ToString());
#endif
        }

        private void EmitSimRosterToReact()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            if (agentManager == null)
            {
                return;
            }

            IReadOnlyList<SimulationAgentManager.VillagerEntity> agents = agentManager.Agents;
            int count = agents.Count;

            _rosterJsonSb.Clear();
            _rosterJsonSb.Append("{\"speed\":");
            AppendFixed2(_rosterJsonSb, _simulationSpeedMultiplier);
            _rosterJsonSb.Append(",\"activeChats\":");
            _rosterJsonSb.Append(CountActiveSocialEncounters());
            _rosterJsonSb.Append(",\"villagers\":[");

            bool first = true;
            for (int i = 0; i < count; i++)
            {
                SimulationAgentManager.VillagerEntity ent = agents[i];
                if (ent == null || string.IsNullOrEmpty(ent.PersonaId))
                {
                    continue;
                }

                bool isArtisan = TryFindMasterArtisanByPersonaId(ent.PersonaId, out MasterArtisanStationDef artDef);
                if (!first)
                {
                    _rosterJsonSb.Append(',');
                }
                first = false;

                _rosterJsonSb.Append("{\"id\":\"");
                AppendJsonEscaped(_rosterJsonSb, ent.PersonaId);
                _rosterJsonSb.Append("\",\"name\":\"");
                AppendJsonEscaped(_rosterJsonSb, ent.DisplayName);
                _rosterJsonSb.Append("\",\"role\":\"");
                AppendJsonEscaped(_rosterJsonSb, ent.Occupation);
                _rosterJsonSb.Append("\",\"emoji\":\"");
                AppendJsonEscaped(_rosterJsonSb, ent.Pronunciatio);
                _rosterJsonSb.Append("\",\"activity\":\"");
                AppendJsonEscaped(_rosterJsonSb, ent.CurrentActivity);
                _rosterJsonSb.Append("\",\"utterance\":\"");
                AppendJsonEscaped(_rosterJsonSb, ent.LatestUtterance);
                _rosterJsonSb.Append("\",\"chattingWith\":\"");
                AppendJsonEscaped(_rosterJsonSb, ent.ChattingWith);
                _rosterJsonSb.Append("\",\"stationId\":\"");
                AppendJsonEscaped(_rosterJsonSb, isArtisan ? artDef.StationId : "");
                _rosterJsonSb.Append("\",\"isArtisan\":");
                _rosterJsonSb.Append(isArtisan ? "true" : "false");
                _rosterJsonSb.Append('}');
            }

            _rosterJsonSb.Append("]}");
            string rosterPayload = _rosterJsonSb.ToString();
            if (string.Equals(rosterPayload, _lastEmittedRosterJson, StringComparison.Ordinal))
            {
                return;
            }
            _lastEmittedRosterJson = rosterPayload;
            FreeGuyJS_EmitEvent("sim_roster", rosterPayload);
#endif
        }

        private static readonly string[] SmallInteriorShadowPartSubstrings =
        {
            "SawFeedPawl",
            "SawPitmanRod",
            "SawRatchetWheel",
            "SawZCrankWheel",
            "SawLogCarriage",
            "SawPinionCountershaft",
            "TripHammerHelve",
            "ForgeCamShaft",
            "HearthEmberCore",
            "HotIronBillet",
            "BellowsLeftPitmanRod",
            "BellowsRightPitmanRod",
            "BellowsRightLeaf",
            "BellowsRightAccordion",
            "BellowsLeftLeaf",
            "BellowsLeftAccordion",
            "SluiceHandwheel",
            "LanternPivot",
            "HookBlock",
            "FrancisRotor",
            "PowerhouseTurbineHallInterior"
        };

        private void DisableSmallInteriorWorkshopShadows()
        {
            MeshRenderer[] allRenderers = FindObjectsByType<MeshRenderer>(FindObjectsInactive.Include, FindObjectsSortMode.None);
            for (int i = 0; i < allRenderers.Length; i++)
            {
                MeshRenderer mr = allRenderers[i];
                if (mr == null || mr.shadowCastingMode == ShadowCastingMode.Off)
                {
                    continue;
                }
                string goName = mr.gameObject.name;
                for (int k = 0; k < SmallInteriorShadowPartSubstrings.Length; k++)
                {
                    if (goName.IndexOf(SmallInteriorShadowPartSubstrings[k], StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        mr.shadowCastingMode = ShadowCastingMode.Off;
                        break;
                    }
                }
            }
        }

        private static void AppendFixed2(StringBuilder sb, float value)
        {
            if (float.IsNaN(value) || float.IsInfinity(value))
            {
                sb.Append("0.00");
                return;
            }
            if (value < 0f)
            {
                sb.Append('-');
                value = -value;
            }
            int scaled = (int)(value * 100.0f + 0.5f);
            int whole = scaled / 100;
            int frac = scaled % 100;
            sb.Append(whole);
            sb.Append('.');
            sb.Append((char)('0' + (frac / 10)));
            sb.Append((char)('0' + (frac % 10)));
        }

        private static void AppendFixed4(StringBuilder sb, float value)
        {
            if (float.IsNaN(value) || float.IsInfinity(value))
            {
                sb.Append("0.0000");
                return;
            }
            if (value < 0f)
            {
                sb.Append('-');
                value = -value;
            }
            int scaled = (int)(value * 10000.0f + 0.5f);
            int whole = scaled / 10000;
            int frac = scaled % 10000;
            sb.Append(whole);
            sb.Append('.');
            sb.Append((char)('0' + ((frac / 1000) % 10)));
            sb.Append((char)('0' + ((frac / 100) % 10)));
            sb.Append((char)('0' + ((frac / 10) % 10)));
            sb.Append((char)('0' + (frac % 10)));
        }

        private static void AppendJsonEscaped(StringBuilder sb, string raw)
        {
            if (string.IsNullOrEmpty(raw))
            {
                return;
            }
            for (int i = 0; i < raw.Length; i++)
            {
                char c = raw[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c >= ' ')
                        {
                            sb.Append(c);
                        }
                        break;
                }
            }
        }

        private void HandleVillagerClickSelection()
        {
            if (agentManager == null)
            {
                return;
            }

            if (Input.GetMouseButtonDown(0))
            {
                _hasPointerDown = true;
                _pointerDownScreenPos = Input.mousePosition;
            }

            if (Input.GetMouseButtonUp(0) && _hasPointerDown)
            {
                _hasPointerDown = false;
                if (_dropModeActive)
                {
                    return;
                }

                // Ignore camera orbit drags (> 8px pointer displacement)
                Vector3 delta = Input.mousePosition - _pointerDownScreenPos;
                if (delta.sqrMagnitude > 64.0f)
                {
                    return;
                }

                Camera cam = Camera.main;
                if (cam == null)
                {
                    return;
                }

                Ray ray = cam.ScreenPointToRay(Input.mousePosition);
                SimulationAgentManager.VillagerEntity hitVillager = agentManager.TryPickVillagerByRay(ray, 1800f);
                if (hitVillager != null)
                {
                    EmitVillagerSelected(hitVillager);
                }
            }
        }

        private bool TryFindMasterArtisanByStation(string stationId, out int index)
        {
            if (_masterArtisans != null)
            {
                for (int i = 0; i < _masterArtisans.Length; i++)
                {
                    if (string.Equals(_masterArtisans[i].StationId, stationId, StringComparison.OrdinalIgnoreCase))
                    {
                        index = i;
                        return true;
                    }
                }
            }
            index = -1;
            return false;
        }

        private bool TryFindMasterArtisanByPersonaId(string personaId, out MasterArtisanStationDef def)
        {
            if (!string.IsNullOrEmpty(personaId) && _masterArtisans != null)
            {
                for (int i = 0; i < _masterArtisans.Length; i++)
                {
                    if (string.Equals(_masterArtisans[i].PersonaId, personaId, StringComparison.Ordinal))
                    {
                        def = _masterArtisans[i];
                        return true;
                    }
                }
            }
            def = default;
            return false;
        }

        private static bool TryReadUrlQueryParam(string url, string key, out string value)
        {
            value = null;
            int qIdx = url.IndexOf('?');
            if (qIdx < 0 || qIdx + 1 >= url.Length)
            {
                return false;
            }

            string query = url.Substring(qIdx + 1);
            int hashIdx = query.IndexOf('#');
            if (hashIdx >= 0)
            {
                query = query.Substring(0, hashIdx);
            }

            int start = 0;
            while (start < query.Length)
            {
                int amp = query.IndexOf('&', start);
                int end = amp >= 0 ? amp : query.Length;
                int eq = query.IndexOf('=', start);
                if (eq > start && eq < end)
                {
                    string k = query.Substring(start, eq - start);
                    if (string.Equals(k, key, StringComparison.OrdinalIgnoreCase))
                    {
                        value = Uri.UnescapeDataString(query.Substring(eq + 1, end - eq - 1));
                        return true;
                    }
                }
                start = end + 1;
            }
            return false;
        }

        private void OnDestroy()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            FreeGuyJS_CloseSimSocket();
#endif
        }
    }
}
