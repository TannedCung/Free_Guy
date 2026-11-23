using System;
using System.Collections.Generic;
using FreeGuy.Gameplay;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.CameraSystem
{
    /// <summary>
    /// Studio Ghibli Camera Director for Na Hang (Unity 6 URP WebGPU / WebGL2):
    /// - Frame-rate-independent exponential damping (1 - exp(-lambda * dt)) across all 6 wide camera presets (keys 1..6 &amp; FlyToPreset)
    /// - 1.8m close-up craft &amp; cutaway station inspection via FlyToCustomPose (+0.65m floor clearance so indoor cutaway/eave views never push onto roofs!)
    /// - Intuitive Left/Right mouse drag 360° orbit, Middle-drag / Shift-drag screen pan, Scroll logarithmic zoom,
    ///   and WASD / Arrow / Q / E free-camera valley exploration when no villager avatar is possessed
    /// - Smooth 360° third-person follow-cam with orbit + zoom when controlling a villager
    /// </summary>
    [DefaultExecutionOrder(20)]
    public sealed class FreeGuyCameraDirector : MonoBehaviour
    {
        public enum CameraMode
        {
            OrbitPreset = 0,
            ThirdPersonFollow = 1
        }

        [SerializeField] private Camera targetCamera;
        [SerializeField] private float flyTransitionDuration = 1.15f;
        [SerializeField] private float orbitYawSpeed = 135.0f;
        [SerializeField] private float zoomSpeed = 48.0f;
        [SerializeField] private float presetDampingLambda = 6.2f;
        [SerializeField] private float orbitDampingLambda = 14.5f;
        [SerializeField] private float followDampingLambda = 11.5f;

        private const string CameraPresetsResourceKey = "camera_presets";
        private const float DragThresholdPx = 4.0f;

        [Serializable]
        private sealed class CameraControllerConfigJson
        {
            public float flyTransitionDuration = 1.15f;
            public float orbitYawSpeed = 135.0f;
            public float zoomSpeed = 48.0f;
            public float presetDampingLambda = 6.2f;
            public float orbitDampingLambda = 14.5f;
            public float followDampingLambda = 11.5f;
            public float minOrbitClearanceM = 2.4f;
            public float minFollowClearanceM = 1.65f;
            public float minCloseUpClearanceM = 0.50f;
            public float[] overviewDefaultPivot;
            public float overviewDefaultDistance = 522.0f;
            public float overviewDefaultYawDeg = 42.2f;
            public float overviewDefaultPitchDeg = 14.9f;
            public float defaultFollowPitchDeg = 18.0f;
            public float defaultFollowDist = 6.8f;
        }

        [Serializable]
        private sealed class CameraStationPoseJson
        {
            public string id = "";
            public string[] aliases;
            public float[] pos_xyz;
            public float[] target_xyz;
        }

        [Serializable]
        private sealed class CameraPresetsResourceJson
        {
            public string coordinateSystem = "unity_left_handed_y_up";
            public CameraControllerConfigJson controllerConfig = new CameraControllerConfigJson();
            public CameraPresetManifest[] presets;
            public CameraPresetManifest[] extraPresets;
            public CameraPresetManifest[] closeupPresets;
            public CameraStationPoseJson[] stationPoses;
        }

        private float _minOrbitClearanceM = 2.4f;
        private float _minFollowClearanceM = 1.65f;
        private float _minCloseUpClearanceM = 0.50f;

        private static bool _specLoaded;
        private static CameraPresetsResourceJson _cachedSpec;
        private static readonly Dictionary<string, string> _stationAliases =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private static readonly Dictionary<string, CameraStationPoseJson> _stationPoseMap =
            new Dictionary<string, CameraStationPoseJson>(StringComparer.OrdinalIgnoreCase);

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        private static void ResetCameraSpecCache()
        {
            _specLoaded = false;
            _cachedSpec = null;
            _stationAliases.Clear();
            _stationPoseMap.Clear();
        }

        private static CameraPresetsResourceJson EnsureCameraSpecLoaded()
        {
            if (_specLoaded)
            {
                return _cachedSpec;
            }

            _specLoaded = true;
            _stationAliases.Clear();
            _stationPoseMap.Clear();

            TextAsset asset = Resources.Load<TextAsset>(CameraPresetsResourceKey);
            if (asset == null || string.IsNullOrEmpty(asset.text))
            {
                Debug.LogWarning(
                    "[FreeGuyCameraDirector] Resources/camera_presets.json not found; using minimal default camera configuration.");
                return null;
            }

            _cachedSpec = JsonUtility.FromJson<CameraPresetsResourceJson>(asset.text);
            if (_cachedSpec == null)
            {
                return null;
            }

            bool isThreeRh = string.Equals(
                _cachedSpec.coordinateSystem,
                "three_right_handed_y_up",
                StringComparison.OrdinalIgnoreCase);

            if (_cachedSpec.stationPoses != null)
            {
                for (int i = 0; i < _cachedSpec.stationPoses.Length; i++)
                {
                    CameraStationPoseJson pose = _cachedSpec.stationPoses[i];
                    if (pose == null || string.IsNullOrEmpty(pose.id)) continue;
                    if (isThreeRh)
                    {
                        if (pose.pos_xyz != null && pose.pos_xyz.Length >= 3) pose.pos_xyz[2] = -pose.pos_xyz[2];
                        if (pose.target_xyz != null && pose.target_xyz.Length >= 3) pose.target_xyz[2] = -pose.target_xyz[2];
                    }
                    _stationPoseMap[pose.id] = pose;
                    _stationAliases[pose.id] = pose.id;
                    if (pose.aliases != null)
                    {
                        for (int a = 0; a < pose.aliases.Length; a++)
                        {
                            string alias = pose.aliases[a];
                            if (!string.IsNullOrEmpty(alias))
                            {
                                _stationAliases[alias] = pose.id;
                            }
                        }
                    }
                }
            }

            if (isThreeRh)
            {
                if (_cachedSpec.controllerConfig?.overviewDefaultPivot != null &&
                    _cachedSpec.controllerConfig.overviewDefaultPivot.Length >= 3)
                {
                    _cachedSpec.controllerConfig.overviewDefaultPivot[2] =
                        -_cachedSpec.controllerConfig.overviewDefaultPivot[2];
                }
                ConvertPresetArrayRhToLh(_cachedSpec.presets);
                ConvertPresetArrayRhToLh(_cachedSpec.extraPresets);
                ConvertPresetArrayRhToLh(_cachedSpec.closeupPresets);
                _cachedSpec.coordinateSystem = "unity_left_handed_y_up";
            }

            return _cachedSpec;
        }

        private static void ConvertPresetArrayRhToLh(CameraPresetManifest[] arr)
        {
            if (arr == null) return;
            for (int i = 0; i < arr.Length; i++)
            {
                CameraPresetManifest p = arr[i];
                if (p == null) continue;
                if (p.pos_xyz != null && p.pos_xyz.Length >= 3) p.pos_xyz[2] = -p.pos_xyz[2];
                if (p.target_xyz != null && p.target_xyz.Length >= 3) p.target_xyz[2] = -p.target_xyz[2];
            }
        }

        private void ApplyControllerConfigFromResources()
        {
            CameraPresetsResourceJson spec = EnsureCameraSpecLoaded();
            CameraControllerConfigJson cfg = spec?.controllerConfig;
            if (cfg == null) return;

            flyTransitionDuration = cfg.flyTransitionDuration;
            orbitYawSpeed = cfg.orbitYawSpeed;
            zoomSpeed = cfg.zoomSpeed;
            presetDampingLambda = cfg.presetDampingLambda;
            orbitDampingLambda = cfg.orbitDampingLambda;
            followDampingLambda = cfg.followDampingLambda;
            _minOrbitClearanceM = cfg.minOrbitClearanceM;
            _minFollowClearanceM = cfg.minFollowClearanceM;
            _minCloseUpClearanceM = cfg.minCloseUpClearanceM;
            _desiredFollowPitchDeg = cfg.defaultFollowPitchDeg;
            _currentFollowPitchDeg = cfg.defaultFollowPitchDeg;
            _desiredFollowDist = cfg.defaultFollowDist;
            _currentFollowDist = cfg.defaultFollowDist;

            if (!_hasCustomPoseApplied && !_isPresetFlying)
            {
                if (cfg.overviewDefaultPivot != null && cfg.overviewDefaultPivot.Length >= 3)
                {
                    Vector3 pivot = new Vector3(
                        cfg.overviewDefaultPivot[0],
                        cfg.overviewDefaultPivot[1],
                        cfg.overviewDefaultPivot[2]);
                    _desiredPivot = pivot;
                    _currentPivot = pivot;
                }
                _desiredDistance = cfg.overviewDefaultDistance;
                _currentDistance = cfg.overviewDefaultDistance;
                _desiredYawDeg = cfg.overviewDefaultYawDeg;
                _currentYawDeg = cfg.overviewDefaultYawDeg;
                _desiredPitchDeg = cfg.overviewDefaultPitchDeg;
                _currentPitchDeg = cfg.overviewDefaultPitchDeg;
            }
        }

        private CameraPresetManifest[] _presets = Array.Empty<CameraPresetManifest>();
        private WorldHeightSampler _heightSampler;
        private PlayerAvatarController _playerController;
        private Transform _followTarget;
        private CameraMode _mode = CameraMode.OrbitPreset;
        private string _activePresetId = "overview";
        private string _activeStationId = "";
        private string _pendingPresetId;
        private string _pendingStationId;
        private bool _pendingPresetImmediate;
        private bool _isCaptureUrl;
        private bool _isCloseUpInspection;
        private bool _hasCustomPoseApplied;

        // Desired vs exponentially damped spherical orbit state
        private Vector3 _desiredPivot = new Vector3(44f, 68f, 32f);
        private Vector3 _currentPivot = new Vector3(44f, 68f, 32f);
        private float _desiredDistance = 522f;
        private float _currentDistance = 522f;
        private float _desiredYawDeg = 42.2f;
        private float _currentYawDeg = 42.2f;
        private float _desiredPitchDeg = 14.9f;
        private float _currentPitchDeg = 14.9f;
        private bool _isPresetFlying;

        // 360-degree third-person follow-cam state
        private bool _followAnchorInitialized;
        private Vector3 _smoothedFollowAnchor;
        private float _desiredFollowYawDeg;
        private float _currentFollowYawDeg;
        private float _desiredFollowPitchDeg = 18.0f;
        private float _currentFollowPitchDeg = 18.0f;
        private float _desiredFollowDist = 6.8f;
        private float _currentFollowDist = 6.8f;

        // Pointer gesture tracking (prevents orbit jitter on single clicks)
        private Vector3 _lastMousePos;
        private Vector3 _leftDownPos;
        private bool _leftDragging;
        private bool _pointerInitialized;
        private bool _isHeadlessMode;

        public CameraMode CurrentMode => _mode;
        public string ActivePresetId => _activePresetId;
        public string ActiveStationId => _activeStationId;
        public bool IsCloseUpInspection => _isCloseUpInspection;
        public bool IsHeadlessMode => _isHeadlessMode;
        public Transform FollowTarget => _followTarget;
        public Camera TargetCamera => targetCamera;

        public void SetTargetCamera(Camera cam)
        {
            if (cam != null)
            {
                targetCamera = cam;
            }
        }

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
            _leftDragging = false;
            _pointerInitialized = false;
        }

        private void Awake()
        {
            if (targetCamera == null)
            {
                targetCamera = Camera.main;
            }
            ApplyControllerConfigFromResources();
            _playerController = GetComponent<PlayerAvatarController>();
            DetectUrlBootFlags(out _isCaptureUrl, out string urlPreset, out string urlStation);
            if (!string.IsNullOrEmpty(urlStation))
            {
                _pendingStationId = urlStation;
            }
            if (!string.IsNullOrEmpty(urlPreset))
            {
                _pendingPresetId = urlPreset;
                _pendingPresetImmediate = true;
            }
        }

        public void ConfigurePresets(CameraPresetManifest[] presets, WorldHeightSampler heightSampler)
        {
            ApplyControllerConfigFromResources();
            if (presets != null && presets.Length > 0)
            {
                _presets = presets;
            }
            else
            {
                CameraPresetsResourceJson spec = EnsureCameraSpecLoaded();
                _presets = (spec != null && spec.presets != null)
                    ? spec.presets
                    : Array.Empty<CameraPresetManifest>();
            }
            _heightSampler = heightSampler;
            if (_playerController == null)
            {
                _playerController = GetComponent<PlayerAvatarController>();
            }

            DetectUrlBootFlags(out bool captureFlag, out string urlPreset, out string urlStation);
            if (captureFlag)
            {
                _isCaptureUrl = true;
            }
            if (!string.IsNullOrEmpty(urlStation) && string.IsNullOrEmpty(_pendingStationId))
            {
                _pendingStationId = urlStation;
            }

            if (_hasCustomPoseApplied)
            {
                return;
            }

            if (!string.IsNullOrEmpty(_pendingStationId))
            {
                string stId = _pendingStationId;
                _pendingStationId = null;
                if (TryFlyToInspectionStation(stId, immediate: true))
                {
                    return;
                }
            }

            if (_presets.Length > 0)
            {
                string initialId = !string.IsNullOrEmpty(_pendingPresetId)
                    ? _pendingPresetId
                    : (!string.IsNullOrEmpty(urlPreset) ? urlPreset : _presets[0].id);
                bool immediate = _pendingPresetImmediate || _isCaptureUrl || string.IsNullOrEmpty(_pendingPresetId);
                _pendingPresetId = null;
                FlyToPreset(initialId, immediate: immediate);
            }
        }

        public void SetFollowTarget(Transform target)
        {
            _followTarget = target;
            _isPresetFlying = false;

            if (target != null)
            {
                _mode = CameraMode.ThirdPersonFollow;
                _isCloseUpInspection = false;
                _activeStationId = "";
                _followAnchorInitialized = false;
                _desiredFollowYawDeg = target.eulerAngles.y;
                _currentFollowYawDeg = _desiredFollowYawDeg;
                _desiredFollowPitchDeg = 18.5f;
                _currentFollowPitchDeg = 18.5f;
                _desiredFollowDist = 6.8f;
                _currentFollowDist = 6.8f;
                if (targetCamera != null)
                {
                    targetCamera.nearClipPlane = 0.35f;
                }
            }
            else
            {
                if (_mode == CameraMode.ThirdPersonFollow && targetCamera != null)
                {
                    SyncOrbitStateFromCurrentCamera();
                }
                _mode = CameraMode.OrbitPreset;
            }
        }

        public void FlyToPreset(string presetId, bool immediate = false)
        {
            if (string.IsNullOrEmpty(presetId))
            {
                presetId = "overview";
            }

            string cleanedId = presetId.Trim();
            if (cleanedId.EndsWith(":immediate", StringComparison.OrdinalIgnoreCase))
            {
                cleanedId = cleanedId.Substring(0, cleanedId.Length - ":immediate".Length);
                immediate = true;
            }

            if (_presets == null || _presets.Length == 0)
            {
                _pendingPresetId = cleanedId;
                _pendingPresetImmediate = immediate;
                return;
            }

            if (targetCamera == null)
            {
                targetCamera = Camera.main;
                if (targetCamera == null)
                {
                    return;
                }
            }

            CameraPresetManifest chosen = FindPreset(cleanedId) ?? _presets[0];
            _activePresetId = chosen.id;
            _activeStationId = "";
            _isCloseUpInspection = false;
            _mode = CameraMode.OrbitPreset;
            _followTarget = null;
            targetCamera.nearClipPlane = 0.50f;

            Vector3 safeEndPos = ClampCameraPosition(chosen.Position, _minOrbitClearanceM);
            Vector3 safeTarget = chosen.Target;
            DecomposeOrbitOffset(safeEndPos - safeTarget, out float dist, out float yawDeg, out float pitchDeg);

            _desiredPivot = safeTarget;
            _desiredDistance = dist;
            _desiredYawDeg = yawDeg;
            _desiredPitchDeg = pitchDeg;

            if (immediate || _isCaptureUrl)
            {
                _isPresetFlying = false;
                _currentPivot = _desiredPivot;
                _currentDistance = _desiredDistance;
                _currentYawDeg = _desiredYawDeg;
                _currentPitchDeg = _desiredPitchDeg;
                ApplyLookTransform(safeEndPos, _currentPivot);
                return;
            }

            SyncCurrentOrbitFromCameraPose(_currentPivot);
            _isPresetFlying = true;
        }

        /// <summary>
        /// Flies (or snaps immediately when immediate=true or ?capture=1) to an unobstructed 1.8m-scale
        /// close-up craft/cutaway inspection pose, lowering floor clearance to +0.65m so indoor &amp; under-eave
        /// camera angles never get pushed onto pavilion or workshop roofs.
        /// </summary>
        public void FlyToCustomPose(Vector3 camPos, Vector3 lookTarget, bool immediate = false)
        {
            if (targetCamera == null)
            {
                targetCamera = Camera.main;
                if (targetCamera == null)
                {
                    return;
                }
            }

            _mode = CameraMode.OrbitPreset;
            _followTarget = null;
            _isCloseUpInspection = true;
            _hasCustomPoseApplied = true;
            targetCamera.nearClipPlane = 0.20f;

            Vector3 safeEndPos = ClampCameraPosition(camPos, _minCloseUpClearanceM);
            DecomposeOrbitOffset(safeEndPos - lookTarget, out float dist, out float yawDeg, out float pitchDeg);

            _desiredPivot = lookTarget;
            _desiredDistance = dist;
            _desiredYawDeg = yawDeg;
            _desiredPitchDeg = pitchDeg;

            if (immediate || _isCaptureUrl)
            {
                _isPresetFlying = false;
                _currentPivot = _desiredPivot;
                _currentDistance = _desiredDistance;
                _currentYawDeg = _desiredYawDeg;
                _currentPitchDeg = _desiredPitchDeg;
                ApplyLookTransform(safeEndPos, _currentPivot);
                return;
            }

            SyncCurrentOrbitFromCameraPose(_currentPivot);
            _isPresetFlying = true;
        }

        /// <summary>
        /// Built-in canonical close-up station resolver for watermill_sawmill, powerhouse_rotors,
        /// artisan_brocade, artisan_distillery, artisan_tea, artisan_dao_ritual, and bonus views.
        /// </summary>
        public bool TryFlyToInspectionStation(string stationId, bool immediate = false)
        {
            if (string.IsNullOrEmpty(stationId))
            {
                return false;
            }

            string normalized = NormalizeStationId(stationId, ref immediate);
            if (!TryResolveDefaultStationPose(normalized, out Vector3 camPos, out Vector3 lookTarget))
            {
                return false;
            }

            _activeStationId = normalized;
            FlyToCustomPose(camPos, lookTarget, immediate);
            return true;
        }

        public void SetActiveStationId(string stationId)
        {
            _activeStationId = stationId ?? "";
        }

        public static string NormalizeStationId(string rawStationId, ref bool immediate)
        {
            if (string.IsNullOrEmpty(rawStationId))
            {
                return "";
            }

            string cleaned = rawStationId.Trim();
            if (cleaned.EndsWith(":immediate", StringComparison.OrdinalIgnoreCase))
            {
                cleaned = cleaned.Substring(0, cleaned.Length - ":immediate".Length);
                immediate = true;
            }

            string key = cleaned.ToLowerInvariant();
            switch (key)
            {
                case "dam_intake_spillway":
                case "dam_intake":
                case "spillway_ski_jump":
                    return "dam_intake_spillway";
                case "dam_crest_emblem":
                case "dam_crest":
                case "dam_emblem":
                    return "dam_crest_emblem";
            }

            EnsureCameraSpecLoaded();
            return _stationAliases.TryGetValue(key, out string canonical) ? canonical : key;
        }

        public static bool TryResolveDefaultStationPose(
            string canonicalStationId,
            out Vector3 camPos,
            out Vector3 lookTarget)
        {
            if (string.IsNullOrEmpty(canonicalStationId))
            {
                camPos = Vector3.zero;
                lookTarget = Vector3.zero;
                return false;
            }

            switch (canonicalStationId)
            {
                case "dam_intake_spillway":
                    camPos = new Vector3(-226.00f, 74.50f, -52.00f);
                    lookTarget = new Vector3(-136.00f, 67.50f, 88.00f);
                    return true;

                case "dam_crest_emblem":
                    camPos = new Vector3(69.50f, 88.50f, -92.00f);
                    lookTarget = new Vector3(153.50f, 76.80f, -36.50f);
                    return true;

                case "dam_powerhouse_tailrace":
                    camPos = new Vector3(-68.50f, 67.50f, -42.50f);
                    lookTarget = new Vector3(-19.50f, 63.50f, 66.00f);
                    return true;

                case "dam_crest_highway":
                    camPos = new Vector3(222.50f, 99.15f, -78.40f);
                    lookTarget = new Vector3(145.00f, 97.60f, 42.30f);
                    return true;

                case "dam_switchyard_220kv":
                    camPos = new Vector3(-224.00f, 86.50f, -442.00f);
                    lookTarget = new Vector3(-178.00f, 75.00f, -398.00f);
                    return true;

                case "dam_bridge_flags":
                    camPos = new Vector3(-614.00f, 56.50f, -396.00f);
                    lookTarget = new Vector3(-656.50f, 51.80f, -431.00f);
                    return true;

                case "village_nha_san_close":
                    camPos = new Vector3(-607.50f, 70.20f, -287.50f);
                    lookTarget = new Vector3(-622.50f, 68.80f, -275.00f);
                    return true;

                case "village_craft_courtyard":
                    camPos = new Vector3(-574.20f, 71.20f, -254.50f);
                    lookTarget = new Vector3(-593.50f, 67.60f, -256.50f);
                    return true;

                case "village_hao_nam_pier":
                    camPos = new Vector3(-224.00f, 98.40f, 309.50f);
                    lookTarget = new Vector3(-251.00f, 93.40f, 289.50f);
                    return true;

                case "village_buffalo_egret":
                    camPos = new Vector3(-560.20f, 68.75f, -279.80f);
                    lookTarget = new Vector3(-568.20f, 66.95f, -273.80f);
                    return true;

                case "village_cafe_camping":
                    camPos = new Vector3(-603.50f, 53.60f, -468.50f);
                    lookTarget = new Vector3(-617.20f, 50.60f, -487.10f);
                    return true;

                case "village_la_ca_quan":
                    camPos = new Vector3(-535.50f, 50.60f, -392.00f);
                    lookTarget = new Vector3(-551.60f, 48.20f, -405.30f);
                    return true;
            }

            EnsureCameraSpecLoaded();
            if (_stationPoseMap.TryGetValue(canonicalStationId, out CameraStationPoseJson pose) &&
                pose.pos_xyz != null && pose.pos_xyz.Length >= 3 &&
                pose.target_xyz != null && pose.target_xyz.Length >= 3)
            {
                camPos = new Vector3(pose.pos_xyz[0], pose.pos_xyz[1], pose.pos_xyz[2]);
                lookTarget = new Vector3(pose.target_xyz[0], pose.target_xyz[1], pose.target_xyz[2]);
                return true;
            }

            camPos = Vector3.zero;
            lookTarget = Vector3.zero;
            return false;
        }

        private void LateUpdate()
        {
            float rawDt = Time.unscaledDeltaTime > 0f ? Time.unscaledDeltaTime : Time.deltaTime;
            StepCamera(rawDt);
        }

        /// <summary>
        /// Steps camera orbit/follow transforms. In Headless Audio-Only Mode, skips all mouse/keyboard polling
        /// and free-orbit computation while continuing to track a followed villager or active preset fly-to
        /// so spatial audio listener position/orientation stays locked to moving characters.
        /// </summary>
        public void StepCamera(float rawDt)
        {
            if (targetCamera == null)
            {
                targetCamera = Camera.main;
                if (targetCamera == null)
                {
                    return;
                }
            }

            float dt = Mathf.Clamp(rawDt, 0f, 0.1f);

            if (_isHeadlessMode)
            {
                if (_mode == CameraMode.ThirdPersonFollow && _followTarget != null)
                {
                    StepThirdPersonFollowPose(dt);
                    return;
                }
                if (_mode == CameraMode.ThirdPersonFollow && _followTarget == null)
                {
                    _mode = CameraMode.OrbitPreset;
                }
                if (_isPresetFlying)
                {
                    StepOrbitDampingAndApply(dt);
                }
                return;
            }

            Vector2 mouseDeltaPx = SampleMouseDeltaPixels();

            HandlePresetHotkeys();

            if (_mode == CameraMode.ThirdPersonFollow && _followTarget != null)
            {
                UpdateThirdPersonFollow(dt, mouseDeltaPx);
                return;
            }

            if (_mode == CameraMode.ThirdPersonFollow && _followTarget == null)
            {
                _mode = CameraMode.OrbitPreset;
            }

            UpdateFreeOrbitAndPan(dt, mouseDeltaPx);
        }

        private void UpdateThirdPersonFollow(float dt, Vector2 mouseDeltaPx)
        {
            if (!_isHeadlessMode)
            {
                // 360-degree mouse orbit around possessed villager
                bool rightHeld = Input.GetMouseButton(1);
                bool leftOrbit = _leftDragging && Input.GetMouseButton(0);
                if (rightHeld || leftOrbit)
                {
                    float sensScale = orbitYawSpeed / 135.0f;
                    _desiredFollowYawDeg += mouseDeltaPx.x * 0.24f * sensScale;
                    _desiredFollowPitchDeg = Mathf.Clamp(
                        _desiredFollowPitchDeg - mouseDeltaPx.y * 0.18f * sensScale,
                        6.0f,
                        72.0f);
                }

                float scroll = Input.mouseScrollDelta.y;
                if (Mathf.Abs(scroll) > 0.005f)
                {
                    float zoomFactor = Mathf.Clamp(zoomSpeed / 48.0f, 0.4f, 2.5f);
                    _desiredFollowDist = Mathf.Clamp(
                        _desiredFollowDist * Mathf.Exp(-scroll * 0.11f * zoomFactor),
                        1.8f,
                        28.0f);
                }
            }

            StepThirdPersonFollowPose(dt);
        }

        public void StepThirdPersonFollowPose(float rawDt)
        {
            if (targetCamera == null || _followTarget == null)
            {
                return;
            }

            float dt = Mathf.Clamp(rawDt, 0f, 0.1f);
            Vector3 targetAnchor = _followTarget.position + Vector3.up * 1.62f;
            if (!_followAnchorInitialized)
            {
                _smoothedFollowAnchor = targetAnchor;
                _followAnchorInitialized = true;
            }
            else
            {
                float anchorAlpha = ExpDamp(followDampingLambda, dt);
                _smoothedFollowAnchor = Vector3.Lerp(_smoothedFollowAnchor, targetAnchor, anchorAlpha);
            }

            float orbitAlpha = ExpDamp(orbitDampingLambda, dt);
            _currentFollowYawDeg = Mathf.LerpAngle(_currentFollowYawDeg, _desiredFollowYawDeg, orbitAlpha);
            _currentFollowPitchDeg = Mathf.Lerp(_currentFollowPitchDeg, _desiredFollowPitchDeg, orbitAlpha);
            _currentFollowDist = Mathf.Lerp(_currentFollowDist, _desiredFollowDist, orbitAlpha);

            Quaternion rot = Quaternion.Euler(_currentFollowPitchDeg, _currentFollowYawDeg, 0f);
            Vector3 desiredCamPos = _smoothedFollowAnchor + rot * new Vector3(0f, 0f, -_currentFollowDist);
            Vector3 clampedPos = ClampCameraPosition(desiredCamPos, _minFollowClearanceM);

            ApplyLookTransform(clampedPos, _smoothedFollowAnchor);
        }

        private void UpdateFreeOrbitAndPan(float dt, Vector2 mouseDeltaPx)
        {
            bool shiftHeld = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
            bool middleHeld = Input.GetMouseButton(2);
            bool rightHeld = Input.GetMouseButton(1);
            bool leftOrbitDrag = _leftDragging && Input.GetMouseButton(0);

            // 1. Middle-drag or Shift + mouse drag pans the pivot in camera-aligned plane
            if (middleHeld || (shiftHeld && (rightHeld || leftOrbitDrag)))
            {
                if (mouseDeltaPx.sqrMagnitude > 0.01f)
                {
                    _isPresetFlying = false;
                    float panMetersPerPx = Mathf.Clamp(_currentDistance * 0.00145f, 0.008f, 1.4f);
                    Vector3 right = targetCamera.transform.right;
                    Vector3 forwardFlat = Vector3.ProjectOnPlane(targetCamera.transform.forward, Vector3.up);
                    if (forwardFlat.sqrMagnitude > 1e-4f)
                    {
                        forwardFlat.Normalize();
                    }
                    else
                    {
                        forwardFlat = Vector3.forward;
                    }
                    _desiredPivot -= right * (mouseDeltaPx.x * panMetersPerPx);
                    _desiredPivot -= forwardFlat * (mouseDeltaPx.y * panMetersPerPx);
                    ClampPivotWithinWorld(ref _desiredPivot);
                }
            }
            // 2. Left-drag or Right-drag orbits 360° yaw + clamped pitch
            else if (rightHeld || leftOrbitDrag)
            {
                if (mouseDeltaPx.sqrMagnitude > 0.01f)
                {
                    _isPresetFlying = false;
                    float sensScale = orbitYawSpeed / 135.0f;
                    _desiredYawDeg += mouseDeltaPx.x * 0.22f * sensScale;
                    _desiredPitchDeg = Mathf.Clamp(
                        _desiredPitchDeg - mouseDeltaPx.y * 0.16f * sensScale,
                        _isCloseUpInspection ? -8.0f : 4.0f,
                        84.0f);
                }
            }

            // 3. Logarithmic scroll-wheel zoom (allows 1.25m close-up portraits without artificial push-back)
            float scroll = Input.mouseScrollDelta.y;
            if (Mathf.Abs(scroll) > 0.005f)
            {
                _isPresetFlying = false;
                float zoomFactor = Mathf.Clamp(zoomSpeed / 48.0f, 0.4f, 2.5f);
                float minDist = _isCloseUpInspection ? 1.20f : 1.80f;
                _desiredDistance = Mathf.Clamp(
                    _desiredDistance * Mathf.Exp(-scroll * 0.11f * zoomFactor),
                    minDist,
                    1350.0f);
                if (_isCloseUpInspection && _desiredDistance > 28.0f)
                {
                    _isCloseUpInspection = false;
                    targetCamera.nearClipPlane = 0.50f;
                }
            }

            // 4. WASD / Arrow horizontal pan + Q / E vertical altitude pan when no villager is possessed
            bool avatarPossessed = _playerController != null && _playerController.HasControlledAvatar;
            if (!avatarPossessed)
            {
                float moveX = 0f;
                float moveZ = 0f;
                float moveY = 0f;

                if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) moveX += 1f;
                if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) moveX -= 1f;
                if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) moveZ += 1f;
                if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) moveZ -= 1f;
                if (Input.GetKey(KeyCode.E)) moveY += 1f;
                if (Input.GetKey(KeyCode.Q)) moveY -= 1f;

                if (Mathf.Abs(moveX) > 0.01f || Mathf.Abs(moveZ) > 0.01f || Mathf.Abs(moveY) > 0.01f)
                {
                    _isPresetFlying = false;
                    float minPanSpeed = _isCloseUpInspection ? 3.5f : 18.0f;
                    float basePanSpeed = Mathf.Clamp(_currentDistance * 0.45f, minPanSpeed, 175.0f);
                    if (shiftHeld)
                    {
                        basePanSpeed *= 1.85f;
                    }

                    Vector3 camFwd = Vector3.ProjectOnPlane(targetCamera.transform.forward, Vector3.up);
                    camFwd = camFwd.sqrMagnitude > 1e-4f ? camFwd.normalized : Vector3.forward;
                    Vector3 camRight = Vector3.ProjectOnPlane(targetCamera.transform.right, Vector3.up);
                    camRight = camRight.sqrMagnitude > 1e-4f ? camRight.normalized : Vector3.right;

                    Vector3 planar = camRight * moveX + camFwd * moveZ;
                    if (planar.sqrMagnitude > 1.0f)
                    {
                        planar.Normalize();
                    }

                    _desiredPivot += planar * (basePanSpeed * dt);
                    _desiredPivot.y += moveY * (basePanSpeed * 0.65f * dt);
                    ClampPivotWithinWorld(ref _desiredPivot);
                }
            }

            // 5. Smooth frame-rate-independent exponential damping: alpha = 1 - exp(-lambda * dt)
            StepOrbitDampingAndApply(dt);
        }

        private void StepOrbitDampingAndApply(float dt)
        {
            if (targetCamera == null)
            {
                return;
            }

            float lambda = _isPresetFlying
                ? Mathf.Max(2.5f, presetDampingLambda / Mathf.Max(0.35f, flyTransitionDuration))
                : orbitDampingLambda;
            float alpha = ExpDamp(lambda, dt);

            _currentPivot = Vector3.Lerp(_currentPivot, _desiredPivot, alpha);
            _currentDistance = Mathf.Lerp(_currentDistance, _desiredDistance, alpha);
            _currentYawDeg = Mathf.LerpAngle(_currentYawDeg, _desiredYawDeg, alpha);
            _currentPitchDeg = Mathf.Lerp(_currentPitchDeg, _desiredPitchDeg, alpha);

            if (_isPresetFlying)
            {
                bool settled = (_currentPivot - _desiredPivot).sqrMagnitude < 0.0025f
                    && Mathf.Abs(_currentDistance - _desiredDistance) < 0.03f
                    && Mathf.Abs(Mathf.DeltaAngle(_currentYawDeg, _desiredYawDeg)) < 0.05f
                    && Mathf.Abs(_currentPitchDeg - _desiredPitchDeg) < 0.05f;
                if (settled)
                {
                    _currentPivot = _desiredPivot;
                    _currentDistance = _desiredDistance;
                    _currentYawDeg = _desiredYawDeg;
                    _currentPitchDeg = _desiredPitchDeg;
                    _isPresetFlying = false;
                }
            }

            Quaternion orbitRot = Quaternion.Euler(_currentPitchDeg, _currentYawDeg, 0f);
            Vector3 orbitPos = _currentPivot + orbitRot * new Vector3(0f, 0f, -_currentDistance);
            float clearanceM = _isCloseUpInspection ? _minCloseUpClearanceM : _minOrbitClearanceM;
            orbitPos = ClampCameraPosition(orbitPos, clearanceM);
            ApplyLookTransform(orbitPos, _currentPivot);
        }

        private void HandlePresetHotkeys()
        {
            if (Input.GetKeyDown(KeyCode.Alpha1) || Input.GetKeyDown(KeyCode.Keypad1)) FlyToPreset("1");
            else if (Input.GetKeyDown(KeyCode.Alpha2) || Input.GetKeyDown(KeyCode.Keypad2)) FlyToPreset("2");
            else if (Input.GetKeyDown(KeyCode.Alpha3) || Input.GetKeyDown(KeyCode.Keypad3)) FlyToPreset("3");
            else if (Input.GetKeyDown(KeyCode.Alpha4) || Input.GetKeyDown(KeyCode.Keypad4)) FlyToPreset("4");
            else if (Input.GetKeyDown(KeyCode.Alpha5) || Input.GetKeyDown(KeyCode.Keypad5)) FlyToPreset("5");
            else if (Input.GetKeyDown(KeyCode.Alpha6) || Input.GetKeyDown(KeyCode.Keypad6)) FlyToPreset("6");
        }

        private Vector2 SampleMouseDeltaPixels()
        {
            Vector3 cur = Input.mousePosition;
            if (!_pointerInitialized)
            {
                _lastMousePos = cur;
                _pointerInitialized = true;
            }

            if (Input.GetMouseButtonDown(0))
            {
                _leftDownPos = cur;
                _leftDragging = false;
            }
            else if (Input.GetMouseButton(0) && !_leftDragging)
            {
                if ((cur - _leftDownPos).sqrMagnitude >= DragThresholdPx * DragThresholdPx)
                {
                    _leftDragging = true;
                }
            }
            else if (!Input.GetMouseButton(0))
            {
                _leftDragging = false;
            }

            Vector2 delta = new Vector2(cur.x - _lastMousePos.x, cur.y - _lastMousePos.y);
            _lastMousePos = cur;
            return delta;
        }

        private CameraPresetManifest FindPreset(string presetId)
        {
            if (_presets == null)
            {
                return null;
            }
            for (int i = 0; i < _presets.Length; i++)
            {
                CameraPresetManifest candidate = _presets[i];
                if (candidate == null) continue;
                if (string.Equals(candidate.id, presetId, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(candidate.key_label, presetId, StringComparison.OrdinalIgnoreCase))
                {
                    return candidate;
                }
            }
            return null;
        }

        private void SyncOrbitStateFromCurrentCamera()
        {
            if (targetCamera == null) return;
            Vector3 camPos = targetCamera.transform.position;
            Vector3 lookForward = targetCamera.transform.forward;
            float pivotDist = Mathf.Clamp(_currentDistance, 2.0f, 180f);
            Vector3 pivot = camPos + lookForward * pivotDist;
            ClampPivotWithinWorld(ref pivot);
            DecomposeOrbitOffset(camPos - pivot, out float dist, out float yawDeg, out float pitchDeg);

            _desiredPivot = _currentPivot = pivot;
            _desiredDistance = _currentDistance = dist;
            _desiredYawDeg = _currentYawDeg = yawDeg;
            _desiredPitchDeg = _currentPitchDeg = pitchDeg;
        }

        private void SyncCurrentOrbitFromCameraPose(Vector3 referencePivot)
        {
            if (targetCamera == null) return;
            Vector3 offset = targetCamera.transform.position - referencePivot;
            if (offset.sqrMagnitude < 0.25f) return;
            DecomposeOrbitOffset(offset, out float dist, out float yawDeg, out float pitchDeg);
            _currentPivot = referencePivot;
            _currentDistance = dist;
            _currentYawDeg = yawDeg;
            _currentPitchDeg = pitchDeg;
        }

        /// <summary>
        /// Exact inverse of orbitRot * (0, 0, -dist) in Unity's left-handed Y-up coordinate frame:
        /// Euler(pitch, yaw, 0) * (0, 0, -dist) = (-dist*cos(pitch)*sin(yaw), +dist*sin(pitch), -dist*cos(pitch)*cos(yaw)).
        /// </summary>
        private static void DecomposeOrbitOffset(Vector3 offset, out float dist, out float yawDeg, out float pitchDeg)
        {
            dist = Mathf.Max(1.05f, offset.magnitude);
            float sinPitch = Mathf.Clamp(offset.y / dist, -0.985f, 0.985f);
            pitchDeg = Mathf.Asin(sinPitch) * Mathf.Rad2Deg;
            if (Mathf.Abs(offset.x) < 1e-4f && Mathf.Abs(offset.z) < 1e-4f)
            {
                yawDeg = 0f;
            }
            else
            {
                yawDeg = Mathf.Atan2(-offset.x, -offset.z) * Mathf.Rad2Deg;
            }
        }

        private void ClampPivotWithinWorld(ref Vector3 pivot)
        {
            if (_heightSampler != null)
            {
                float halfW = _heightSampler.WorldWidthM * 0.48f;
                float halfD = _heightSampler.WorldDepthM * 0.48f;
                pivot.x = Mathf.Clamp(pivot.x, -halfW, halfW);
                pivot.z = Mathf.Clamp(pivot.z, -halfD, halfD);
                float minGround = Mathf.Max(
                    _heightSampler.SampleWalkableHeight(pivot.x, pivot.z),
                    _heightSampler.SampleWaterSurfaceY(pivot.x, pivot.z));
                pivot.y = Mathf.Clamp(pivot.y, minGround - 1.5f, 360.0f);
            }
            else
            {
                pivot.y = Mathf.Clamp(pivot.y, 28.0f, 360.0f);
            }
        }

        private Vector3 ClampCameraPosition(Vector3 pos, float clearanceM)
        {
            if (_heightSampler == null)
            {
                pos.y = Mathf.Max(pos.y, 42.0f + clearanceM);
                return pos;
            }

            float halfW = _heightSampler.WorldWidthM * 0.495f;
            float halfD = _heightSampler.WorldDepthM * 0.495f;
            pos.x = Mathf.Clamp(pos.x, -halfW, halfW);
            pos.z = Mathf.Clamp(pos.z, -halfD, halfD);

            float surfaceY = Mathf.Max(
                _heightSampler.SampleWalkableHeight(pos.x, pos.z),
                _heightSampler.SampleWaterSurfaceY(pos.x, pos.z));
            float minSafeY = surfaceY + clearanceM;
            if (pos.y < minSafeY)
            {
                pos.y = minSafeY;
            }
            return pos;
        }

        private void ApplyLookTransform(Vector3 camPos, Vector3 targetPos)
        {
            Vector3 viewVec = targetPos - camPos;
            Quaternion lookRot = viewVec.sqrMagnitude > 1e-5f
                ? Quaternion.LookRotation(viewVec.normalized, Vector3.up)
                : targetCamera.transform.rotation;
            targetCamera.transform.SetPositionAndRotation(camPos, lookRot);
        }

        private static float ExpDamp(float lambda, float dt)
        {
            return 1.0f - Mathf.Exp(-Mathf.Max(0.01f, lambda) * Mathf.Max(0.0f, dt));
        }

        private static void DetectUrlBootFlags(out bool isCapture, out string presetParam, out string stationParam)
        {
            isCapture = false;
            presetParam = null;
            stationParam = null;

            string url = Application.absoluteURL;
            if (string.IsNullOrEmpty(url))
            {
                return;
            }

            if (TryReadQueryParam(url, "capture", out string capVal) && capVal == "1")
            {
                isCapture = true;
            }
            if (TryReadQueryParam(url, "preset", out string presetVal) && !string.IsNullOrEmpty(presetVal))
            {
                presetParam = presetVal;
            }
            if (TryReadQueryParam(url, "station", out string stationVal) && !string.IsNullOrEmpty(stationVal))
            {
                stationParam = stationVal;
            }
        }

        private static bool TryReadQueryParam(string url, string key, out string value)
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
    }
}
