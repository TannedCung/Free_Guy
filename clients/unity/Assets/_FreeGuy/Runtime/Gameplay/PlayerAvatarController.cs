using FreeGuy.CameraSystem;
using FreeGuy.Characters;
using FreeGuy.Simulation;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Gameplay
{
    /// <summary>
    /// Controls the dropped or possessed player villager:
    /// - Camera-relative WASD / Arrow keys + Shift sprint grounded to WorldHeightSampler (including bridge decks & dam crest)
    /// - True click-vs-drag disambiguation for Click-to-Walk waypoints & Drop Character ground placement
    /// - Escape or preset camera switch cleanly releases possession back to autonomous villager life
    /// - Throttled 4 Hz pose & Reverie [0..139, 0..99] tile telemetry back to FastAPI v2 + React
    /// </summary>
    [DefaultExecutionOrder(50)]
    public sealed class PlayerAvatarController : MonoBehaviour
    {
        [SerializeField] private float walkSpeedMps = 4.2f;
        [SerializeField] private float sprintSpeedMps = 7.6f;
        [SerializeField] private LayerMask groundRaycastMask = ~0;
        [SerializeField] private GhibliTactileVfxDirector tactileVfxDirector;

        private const float MaxClickDragSqPx = 36.0f; // 6px click threshold
        private const float MaxWadeDepthM = 0.42f;
        private const float WalkStrideMeters = 1.15f;
        private const float SprintStrideMeters = 0.95f;

        private WorldHeightSampler _heightSampler;
        private GeoProjector _projector = GeoProjector.CreateDefaultNaHang();
        private SimulationBridgeController _bridge;
        private FreeGuyCameraDirector _cameraDirector;

        private string _controlledPersonaId = "";
        private Transform _avatarTransform;
        private VillagerAnimatorDriver _animDriver;
        private Vector3 _playerWorldPos;
        private float _playerYawDeg;
        private bool _dropModeActive;
        private bool _hasClickDestination;
        private Vector3 _clickDestination;
        private Vector3 _mouseDownScreenPos;
        private bool _mouseDownPending;
        private float _poseEmitTimer;
        private float _stepDistAccum;
        private Vector2Int _lastTile = new Vector2Int(-1, -1);
        private bool _isHeadlessMode;

        public bool HasControlledAvatar => _avatarTransform != null;
        public string ControlledPersonaId => _controlledPersonaId;
        public bool IsHeadlessMode => _isHeadlessMode;

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
            _mouseDownPending = false;
        }

        private void Awake()
        {
            _cameraDirector = GetComponent<FreeGuyCameraDirector>();
            ResolveTactileVfxDirector();
        }

        public void ConfigureWorld(
            WorldHeightSampler heightSampler,
            in GeoProjector projector,
            SimulationBridgeController bridge)
        {
            _heightSampler = heightSampler;
            _projector = projector;
            _bridge = bridge;
            if (_cameraDirector == null)
            {
                _cameraDirector = GetComponent<FreeGuyCameraDirector>();
            }
            ResolveTactileVfxDirector();
        }

        private void ResolveTactileVfxDirector()
        {
            if (tactileVfxDirector == null)
            {
                tactileVfxDirector = GetComponent<GhibliTactileVfxDirector>() ?? FindFirstObjectByType<GhibliTactileVfxDirector>();
            }
        }

        public void SetDropMode(bool enabled)
        {
            _dropModeActive = enabled;
        }

        public void BindControlledAgent(string personaId, Transform agentTransform)
        {
            _hasClickDestination = false;
            _stepDistAccum = 0f;

            if (agentTransform == null || string.IsNullOrEmpty(personaId))
            {
                bool hadAvatar = _avatarTransform != null;
                _controlledPersonaId = "";
                _avatarTransform = null;
                _animDriver = null;
                if (_cameraDirector != null && _cameraDirector.CurrentMode == FreeGuyCameraDirector.CameraMode.ThirdPersonFollow)
                {
                    _cameraDirector.SetFollowTarget(null);
                }
                if (hadAvatar && _bridge != null)
                {
                    _bridge.EmitToReact("player_control_changed", "{\"persona_id\":\"\",\"controlled\":false}");
                }
                return;
            }

            _controlledPersonaId = personaId;
            _avatarTransform = agentTransform;
            _playerWorldPos = agentTransform.position;
            if (_heightSampler != null)
            {
                _playerWorldPos.y = _heightSampler.SampleWalkableHeight(_playerWorldPos.x, _playerWorldPos.z);
            }
            _playerYawDeg = agentTransform.eulerAngles.y;
            _animDriver = agentTransform.GetComponent<VillagerAnimatorDriver>();

            if (_bridge != null)
            {
                string safeId = _controlledPersonaId.Replace("\"", "");
                _bridge.EmitToReact(
                    "player_control_changed",
                    "{\"persona_id\":\"" + safeId + "\",\"controlled\":true}");
            }
        }

        private void Update()
        {
            if (!_isHeadlessMode)
            {
                HandleGroundClicks();
            }

            if (_avatarTransform == null)
            {
                return;
            }

            // Release possession if Escape is pressed or if camera switched back to a scenic preset (keys 1..6 / HUD)
            bool escapePressed = !_isHeadlessMode && Input.GetKeyDown(KeyCode.Escape);
            if (escapePressed
                || (_cameraDirector != null && _cameraDirector.CurrentMode != FreeGuyCameraDirector.CameraMode.ThirdPersonFollow))
            {
                BindControlledAgent("", null);
                return;
            }

            float dt = Mathf.Min(Time.deltaTime, 0.1f);
            float h = 0f;
            float v = 0f;
            bool sprinting = false;
            if (!_isHeadlessMode)
            {
                if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) h += 1f;
                if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) h -= 1f;
                if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) v += 1f;
                if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) v -= 1f;
                sprinting = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
            }
            float moveSpeed = sprinting ? sprintSpeedMps : walkSpeedMps;

            Vector3 moveDir = Vector3.zero;
            Camera cam = _cameraDirector != null && _cameraDirector.TargetCamera != null
                ? _cameraDirector.TargetCamera
                : Camera.main;
            if (Mathf.Abs(h) > 0.01f || Mathf.Abs(v) > 0.01f)
            {
                _hasClickDestination = false;
                Vector3 camFwd = cam != null ? Vector3.ProjectOnPlane(cam.transform.forward, Vector3.up) : Vector3.forward;
                camFwd = camFwd.sqrMagnitude > 1e-4f ? camFwd.normalized : Vector3.forward;
                Vector3 camRight = cam != null ? Vector3.ProjectOnPlane(cam.transform.right, Vector3.up) : Vector3.right;
                camRight = camRight.sqrMagnitude > 1e-4f ? camRight.normalized : Vector3.right;
                moveDir = (camFwd * v + camRight * h).normalized;
            }
            else if (_hasClickDestination)
            {
                Vector3 toDest = _clickDestination - _playerWorldPos;
                toDest.y = 0f;
                if (toDest.magnitude > 0.45f)
                {
                    moveDir = toDest.normalized;
                }
                else
                {
                    _hasClickDestination = false;
                }
            }

            float actualSpeed = 0f;
            Vector3 prevPlayerPos = _playerWorldPos;
            float waterSurfaceY = _playerWorldPos.y - 10.0f;
            bool isWet = false;
            if (moveDir.sqrMagnitude > 0.001f)
            {
                Vector3 candidatePos = _playerWorldPos + moveDir * (moveSpeed * dt);
                if (_heightSampler != null)
                {
                    float halfW = _heightSampler.WorldWidthM * 0.49f;
                    float halfD = _heightSampler.WorldDepthM * 0.49f;
                    candidatePos.x = Mathf.Clamp(candidatePos.x, -halfW, halfW);
                    candidatePos.z = Mathf.Clamp(candidatePos.z, -halfD, halfD);

                    float curWalkY = _heightSampler.SampleWalkableHeight(_playerWorldPos.x, _playerWorldPos.z);
                    float curWaterDepth = _heightSampler.SampleWaterSurfaceY(_playerWorldPos.x, _playerWorldPos.z) - curWalkY;
                    float nextWalkY = _heightSampler.SampleWalkableHeight(candidatePos.x, candidatePos.z);
                    float nextWaterY = _heightSampler.SampleWaterSurfaceY(candidatePos.x, candidatePos.z);
                    float nextWaterDepth = nextWaterY - nextWalkY;

                    // Prevent walking from shoreline into deep open reservoir/river water
                    if (nextWaterDepth <= MaxWadeDepthM || nextWaterDepth < curWaterDepth)
                    {
                        candidatePos.y = nextWalkY;
                        _playerWorldPos = candidatePos;
                        actualSpeed = moveSpeed;
                        waterSurfaceY = nextWaterY;
                        isWet = nextWaterDepth > 0.01f;
                    }
                    else
                    {
                        _hasClickDestination = false;
                    }
                }
                else
                {
                    _playerWorldPos = candidatePos;
                    actualSpeed = moveSpeed;
                }

                float desiredYawDeg = Mathf.Atan2(moveDir.x, moveDir.z) * Mathf.Rad2Deg;
                float turnAlpha = 1.0f - Mathf.Exp(-14.0f * dt);
                _playerYawDeg = Mathf.LerpAngle(_playerYawDeg, desiredYawDeg, turnAlpha);

                float stepDx = _playerWorldPos.x - prevPlayerPos.x;
                float stepDz = _playerWorldPos.z - prevPlayerPos.z;
                float movedDist = Mathf.Sqrt(stepDx * stepDx + stepDz * stepDz);
                if (movedDist > 1e-4f)
                {
                    _stepDistAccum += movedDist;
                    float strideThreshold = sprinting ? SprintStrideMeters : WalkStrideMeters;
                    if (_stepDistAccum >= strideThreshold)
                    {
                        _stepDistAccum -= strideThreshold;
                        if (_stepDistAccum >= strideThreshold)
                        {
                            _stepDistAccum = 0f;
                        }
                        if (!_isHeadlessMode && tactileVfxDirector != null)
                        {
                            tactileVfxDirector.NotifyLocomotionStep(_playerWorldPos, sprinting, isWet, waterSurfaceY);
                        }
                    }
                }
            }
            else if (_heightSampler != null)
            {
                _playerWorldPos.y = _heightSampler.SampleWalkableHeight(_playerWorldPos.x, _playerWorldPos.z);
            }

            // Pin authoritative player pose after SimulationAgentManager.Update()
            _avatarTransform.SetPositionAndRotation(_playerWorldPos, Quaternion.Euler(0f, _playerYawDeg, 0f));

            if (!_isHeadlessMode && _animDriver != null)
            {
                _animDriver.TickLocomotion(actualSpeed, "exploring Na Hang valley", _heightSampler, dt);
            }

            // Throttled 4 Hz pose & Reverie tile emission
            _poseEmitTimer += dt;
            if (_poseEmitTimer >= 0.25f && _bridge != null)
            {
                _poseEmitTimer = 0f;
                Vector2Int tile = _projector.UnityXZToReverieTile(_playerWorldPos.x, _playerWorldPos.z);
                if (actualSpeed > 0.05f || tile != _lastTile)
                {
                    _lastTile = tile;
                    float yawRad = _playerYawDeg * Mathf.Deg2Rad;
                    _bridge.EmitPlayerPoseToBackend(_controlledPersonaId, _playerWorldPos, yawRad, tile);
                }
            }
        }

        private void HandleGroundClicks()
        {
            if (Input.GetMouseButtonDown(0))
            {
                _mouseDownScreenPos = Input.mousePosition;
                _mouseDownPending = true;
                return;
            }

            if (!Input.GetMouseButtonUp(0) || !_mouseDownPending)
            {
                return;
            }
            _mouseDownPending = false;

            // Ignore orbit drags (> 6px movement)
            if ((Input.mousePosition - _mouseDownScreenPos).sqrMagnitude > MaxClickDragSqPx)
            {
                return;
            }

            Camera cam = Camera.main;
            if (cam == null)
            {
                return;
            }

            Ray ray = cam.ScreenPointToRay(Input.mousePosition);
            if (Physics.Raycast(ray, out RaycastHit hit, 2500f, groundRaycastMask))
            {
                Vector2Int tile = _projector.UnityXZToReverieTile(hit.point.x, hit.point.z);
                if (_dropModeActive && _bridge != null)
                {
                    _bridge.EmitMapClickTile(tile, hit.point);
                    return;
                }

                // Let villager click-selection handle clicks directly on NPCs instead of walking onto them
                if (hit.collider != null && hit.collider.GetComponentInParent<CharacterAppearanceBinder>() != null)
                {
                    return;
                }

                if (_avatarTransform != null)
                {
                    _clickDestination = hit.point;
                    _hasClickDestination = true;
                    if (tactileVfxDirector != null)
                    {
                        tactileVfxDirector.NotifyClickDestination(_clickDestination);
                    }
                }
            }
        }
    }
}
