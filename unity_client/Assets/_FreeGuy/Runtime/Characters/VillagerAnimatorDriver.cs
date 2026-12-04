using FreeGuy.Atmosphere;
using FreeGuy.World;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;
using UnityEngine;

namespace FreeGuy.Characters
{
    /// <summary>
    /// Drives Unity Mecanim Humanoid parameters (Speed, Slope, ActivityId) and provides a full
    /// 24+ bone Studio Ghibli biomechanical gait, two-foot slope IK grounding, secondary spring-bone
    /// follow-through, seated/standing Master Artisan craft choreography, and idle/social facial
    /// micro-life (asymmetric periodic blinks, saccades, warm nods, jaw speech).
    /// Strictly zero managed heap (GC) allocations per frame in TickLocomotion &amp; ClassifyActivityId.
    /// </summary>
    public sealed class VillagerAnimatorDriver : MonoBehaviour
    {
        public const int ActivityLocomotion = 0;
        public const int ActivityInspect = 1;
        public const int ActivityTeaHarvest = 2;
        public const int ActivityFishRaft = 3;
        public const int ActivityConverse = 4;
        public const int ActivityWeaveCraft = 5;
        public const int ActivityMusicFluteLute = 6;

        // Internal zero-GC sub-craft choreography modes
        private const int SubCraftNone = 0;
        private const int SubCraftWeaveLoom = 1;
        private const int SubCraftForgeBlacksmith = 2;
        private const int SubCraftDistillWine = 3;
        private const int SubCraftSketchArt = 4;
        private const int SubCraftTeaRoastWok = 5;
        private const int SubCraftTeaPluck = 6;
        private const int SubCraftDanTinhLute = 7;
        private const int SubCraftBambooFlute = 8;
        private const int SubCraftDaoRitualDrum = 9;
        private const int SubCraftServeCoffee = 10;
        private const int SubCraftFishingRod = 11;

        private static readonly int HashSpeed = Animator.StringToHash("Speed");
        private static readonly int HashSlope = Animator.StringToHash("Slope");
        private static readonly int HashActivityId = Animator.StringToHash("ActivityId");
        private static readonly int IdAtmosphereExtra = Shader.PropertyToID("_FreeGuyAtmosphereExtra");

        [SerializeField] private Animator animator;
        [SerializeField] private Transform hipsBone;
        [SerializeField] private Transform spineBone;
        [SerializeField] private Transform chestBone;
        [SerializeField] private Transform neckBone;
        [SerializeField] private Transform headBone;
        [SerializeField] private Transform jawBone;
        [SerializeField] private Transform eyeLBone;
        [SerializeField] private Transform eyeRBone;

        [SerializeField] private Transform leftShoulderBone;
        [SerializeField] private Transform leftArmBone;
        [SerializeField] private Transform leftLowerArmBone;
        [SerializeField] private Transform leftHandBone;

        [SerializeField] private Transform rightShoulderBone;
        [SerializeField] private Transform rightArmBone;
        [SerializeField] private Transform rightLowerArmBone;
        [SerializeField] private Transform rightHandBone;

        [SerializeField] private Transform leftLegBone;
        [SerializeField] private Transform leftLowerLegBone;
        [SerializeField] private Transform leftFootBone;
        [SerializeField] private Transform leftToesBone;

        [SerializeField] private Transform rightLegBone;
        [SerializeField] private Transform rightLowerLegBone;
        [SerializeField] private Transform rightFootBone;
        [SerializeField] private Transform rightToesBone;

        [SerializeField] private Transform tunicHemFrontBone;
        [SerializeField] private Transform tunicHemBackBone;
        [SerializeField] private Transform headscarfTail0Bone;
        [SerializeField] private Transform headscarfTail1Bone;
        [SerializeField] private Transform sashTail0Bone;
        [SerializeField] private Transform sashTail1Bone;
        [SerializeField] private Transform apronHem0Bone;
        [SerializeField] private Transform apronHem1Bone;

        private CharacterAppearanceBinder _appearanceBinder;
        private Camera _cachedMainCamera;

        // Measured anatomical rest metrics (local rig meters)
        private float _hipRestY = 0.84f;
        private float _hipHalfX = 0.095f;
        private float _upperLegLen = 0.39f;
        private float _lowerLegLen = 0.39f;
        private float _ankleHeight = 0.06f;
        private float _heelOffsetZ = -0.055f;
        private float _toeOffsetZ = 0.145f;

        private Vector3 _spineRestPos = new Vector3(0f, 0.06f, 0f);
        private Vector3 _chestRestPos = new Vector3(0f, 0.18f, 0f);
        private Vector3 _neckRestPos = new Vector3(0f, 0.26f, 0f);
        private Vector3 _headRestPos = new Vector3(0f, 0.036f, 0f);

        // Smoothed zero-GC biomechanical & micro-life state
        private float _walkPhase;
        private float _elapsedTime;
        private float _phaseSeed;
        private float _currentSpeed;
        private float _gaitBlend;
        private float _runBlend;
        private float _pelvisSwayX;
        private float _spineTwistDeg;
        private float _turnBankDeg;
        private float _prevYawDeg;
        private bool _hasPrevYaw;
        private Vector3 _prevWorldPos;
        private bool _hasPrevPos;
        private float _hemFrontPitchDeg;
        private float _hemBackPitchDeg;
        private float _activityBlend;
        private float _seatedBlend;
        private int _lastActivityId;
        private float _smoothedCamYawDeg;
        private float _smoothedCamPitchDeg;
        private float _lanternArmBlend;
        private bool _lanternActive;
        private bool _suppressedLeftPropForLantern;

        // Zero-GC cached activity & prop classification registers
        private string _cachedActivityStr;
        private string _cachedPropStr;
        private int _cachedActivityId;
        private int _cachedSubCraftMode;
        private bool _cachedSeatedRequest;
        private bool _hasActivityCache;

        private NativeArray<SpringBoneState> _springStates;
        private bool _springArrayCreated;

        public float CurrentGaitBlend => _gaitBlend;
        public float CurrentRunBlend => _runBlend;
        public int ActiveActivityId => _lastActivityId;
        public float LastComputedPelvisY { get; private set; } = 0.84f;
        public float LastLeftKneeFlexionDeg { get; private set; }
        public float LastRightKneeFlexionDeg { get; private set; }

        public void InitializeRigLinks()
        {
            if (animator == null) animator = GetComponentInChildren<Animator>();
            if (_appearanceBinder == null) _appearanceBinder = GetComponent<CharacterAppearanceBinder>();
            if (_cachedMainCamera == null) _cachedMainCamera = Camera.main;

            // Deterministic per-villager phase offset so courtyard neighbors never blink/nod in unison
            uint rawHash = (uint)GetInstanceID() * 2654435761u;
            _phaseSeed = (rawHash & 0xFFFFu) / 65535.0f * 37.0f;

            if (hipsBone == null) hipsBone = FindBone(transform, "Hips");
            if (spineBone == null) spineBone = FindBone(transform, "Spine");
            if (chestBone == null) chestBone = FindBone(transform, "Chest");
            if (neckBone == null) neckBone = FindBone(transform, "Neck");
            if (headBone == null) headBone = FindBone(transform, "Head");
            if (jawBone == null) jawBone = FindBone(transform, "Jaw");
            if (eyeLBone == null) eyeLBone = FindBone(transform, "EyeL");
            if (eyeRBone == null) eyeRBone = FindBone(transform, "EyeR");

            if (leftShoulderBone == null) leftShoulderBone = FindBone(transform, "LeftShoulder");
            if (leftArmBone == null) leftArmBone = FindBone(transform, "LeftUpperArm");
            if (leftLowerArmBone == null) leftLowerArmBone = FindBone(transform, "LeftLowerArm");
            if (leftHandBone == null) leftHandBone = FindBone(transform, "LeftHand");

            if (rightShoulderBone == null) rightShoulderBone = FindBone(transform, "RightShoulder");
            if (rightArmBone == null) rightArmBone = FindBone(transform, "RightUpperArm");
            if (rightLowerArmBone == null) rightLowerArmBone = FindBone(transform, "RightLowerArm");
            if (rightHandBone == null) rightHandBone = FindBone(transform, "RightHand");

            if (leftLegBone == null) leftLegBone = FindBone(transform, "LeftUpperLeg");
            if (leftLowerLegBone == null) leftLowerLegBone = FindBone(transform, "LeftLowerLeg");
            if (leftFootBone == null) leftFootBone = FindBone(transform, "LeftFoot");
            if (leftToesBone == null) leftToesBone = FindBone(transform, "LeftToes");

            if (rightLegBone == null) rightLegBone = FindBone(transform, "RightUpperLeg");
            if (rightLowerLegBone == null) rightLowerLegBone = FindBone(transform, "RightLowerLeg");
            if (rightFootBone == null) rightFootBone = FindBone(transform, "RightFoot");
            if (rightToesBone == null) rightToesBone = FindBone(transform, "RightToes");

            if (tunicHemFrontBone == null) tunicHemFrontBone = FindBone(transform, "TunicHemFront");
            if (tunicHemBackBone == null) tunicHemBackBone = FindBone(transform, "TunicHemBack");
            if (headscarfTail0Bone == null) headscarfTail0Bone = FindBone(transform, "HeadscarfTail_0");
            if (headscarfTail1Bone == null) headscarfTail1Bone = FindBone(transform, "HeadscarfTail_1");
            if (sashTail0Bone == null) sashTail0Bone = FindBone(transform, "SashTail_0");
            if (sashTail1Bone == null) sashTail1Bone = FindBone(transform, "SashTail_1");
            if (apronHem0Bone == null) apronHem0Bone = FindBone(transform, "ApronHem_0");
            if (apronHem1Bone == null) apronHem1Bone = FindBone(transform, "ApronHem_1");

            // Measure exact bone segment lengths from instantiated rig when present
            if (hipsBone != null && hipsBone.localPosition.y > 0.25f)
            {
                _hipRestY = hipsBone.localPosition.y;
            }
            if (leftLegBone != null && Mathf.Abs(leftLegBone.localPosition.x) > 0.02f)
            {
                _hipHalfX = Mathf.Abs(leftLegBone.localPosition.x);
            }
            if (leftLowerLegBone != null && leftLowerLegBone.localPosition.y < -0.1f)
            {
                _upperLegLen = -leftLowerLegBone.localPosition.y;
            }
            if (leftFootBone != null && leftFootBone.localPosition.y < -0.1f)
            {
                _lowerLegLen = -leftFootBone.localPosition.y;
                float residualAnkle = _hipRestY - (_upperLegLen + _lowerLegLen);
                if (residualAnkle > 0.01f && residualAnkle < 0.16f)
                {
                    _ankleHeight = residualAnkle;
                }
            }
            if (spineBone != null) _spineRestPos = spineBone.localPosition;
            if (chestBone != null) _chestRestPos = chestBone.localPosition;
            if (neckBone != null) _neckRestPos = neckBone.localPosition;
            if (headBone != null) _headRestPos = headBone.localPosition;

            if (_appearanceBinder != null)
            {
                _appearanceBinder.EnsureEveningPatrolLantern();
            }

            EnsureSpringBoneStates();
        }

        private void EnsureSpringBoneStates()
        {
            if (_springArrayCreated) return;
            _springStates = new NativeArray<SpringBoneState>(3, Allocator.Persistent);
            for (int i = 0; i < 3; i++)
            {
                _springStates[i] = new SpringBoneState
                {
                    WorldAnchor = new float3(transform.position.x, transform.position.y + 1.1f, transform.position.z),
                    TipPosition = new float3(transform.position.x, transform.position.y + 0.85f, transform.position.z),
                    TipVelocity = float3.zero,
                    RestLocalDir = new float3(0f, -1f, i == 0 ? -0.18f : (i == 1 ? -0.12f : 0.12f)),
                    LengthM = 0.24f,
                    Stiffness = 44.0f,
                    Damping = 6.2f
                };
            }
            _springArrayCreated = true;
        }

        public void TickLocomotion(
            float speedMps,
            string activityDescription,
            WorldHeightSampler heightSampler,
            float dt)
        {
            float clampedDt = Mathf.Clamp(dt, 0f, 0.1f);
            _elapsedTime += clampedDt;
            float animTime = _elapsedTime + _phaseSeed;

            _currentSpeed = ExpDamp(_currentSpeed, Mathf.Max(0f, speedMps), 10.5f, clampedDt);

            string canonicalProp = _appearanceBinder != null ? _appearanceBinder.CanonicalHandProp : "none";
            if (!_hasActivityCache ||
                !ReferenceEquals(activityDescription, _cachedActivityStr) ||
                !ReferenceEquals(canonicalProp, _cachedPropStr))
            {
                _cachedActivityStr = activityDescription;
                _cachedPropStr = canonicalProp;
                _cachedActivityId = ClassifyActivityId(activityDescription);
                _cachedSubCraftMode = ClassifySubCraftMode(_cachedActivityId, activityDescription, canonicalProp);
                _cachedSeatedRequest = !string.IsNullOrEmpty(activityDescription) &&
                    (ContainsIgnoreCase(activityDescription, "seated") || ContainsIgnoreCase(activityDescription, "bench"));
                _hasActivityCache = true;
            }

            int activityId = _cachedActivityId;
            int subCraftMode = _cachedSubCraftMode;
            _lastActivityId = activityId;

            Vector3 worldPos = transform.position;
            Vector3 worldVel = Vector3.zero;
            if (_hasPrevPos && clampedDt > 1e-4f)
            {
                worldVel = (worldPos - _prevWorldPos) / clampedDt;
            }
            _prevWorldPos = worldPos;
            _hasPrevPos = true;

            float currentYawDeg = transform.eulerAngles.y;
            float yawRateDegPerSec = 0f;
            if (_hasPrevYaw && clampedDt > 1e-4f)
            {
                yawRateDegPerSec = Mathf.DeltaAngle(_prevYawDeg, currentYawDeg) / clampedDt;
            }
            _prevYawDeg = currentYawDeg;
            _hasPrevYaw = true;

            // Sample longitudinal road/trail slope & bilateral stance-foot terrain offsets
            float slopeGrade = 0f;
            float footTerrainDeltaL = 0f;
            float footTerrainDeltaR = 0f;
            if (heightSampler != null)
            {
                Vector3 fwd = transform.forward;
                Vector3 right = transform.right;
                float hFront = heightSampler.SampleWalkableHeight(worldPos.x + fwd.x * 0.45f, worldPos.z + fwd.z * 0.45f);
                float hBack = heightSampler.SampleWalkableHeight(worldPos.x - fwd.x * 0.45f, worldPos.z - fwd.z * 0.45f);
                slopeGrade = Mathf.Clamp((hFront - hBack) / 0.90f, -0.65f, 0.65f);

                float hCenter = heightSampler.SampleWalkableHeight(worldPos.x, worldPos.z);
                float hLeft = heightSampler.SampleWalkableHeight(worldPos.x - right.x * _hipHalfX, worldPos.z - right.z * _hipHalfX);
                float hRight = heightSampler.SampleWalkableHeight(worldPos.x + right.x * _hipHalfX, worldPos.z + right.z * _hipHalfX);
                footTerrainDeltaL = Mathf.Clamp(hLeft - hCenter, -0.18f, 0.18f);
                footTerrainDeltaR = Mathf.Clamp(hRight - hCenter, -0.18f, 0.18f);
            }

            if (animator != null && animator.runtimeAnimatorController != null)
            {
                animator.SetFloat(HashSpeed, _currentSpeed);
                animator.SetFloat(HashSlope, slopeGrade);
                animator.SetInteger(HashActivityId, activityId);
                return;
            }

            // --- Multi-Joint Biomechanical Humanoid Gait, Seated Loom Pose & Two-Foot Slope IK Solver ---
            float targetGait = Mathf.Clamp01(_currentSpeed / 1.85f);
            float targetRun = Mathf.Clamp01((_currentSpeed - 2.8f) / 3.2f);
            _gaitBlend = ExpDamp(_gaitBlend, targetGait, 9.5f, clampedDt);
            _runBlend = ExpDamp(_runBlend, targetRun, 7.5f, clampedDt);

            float targetActBlend = (activityId > 0 && _gaitBlend < 0.35f) ? (1.0f - _gaitBlend / 0.35f) : 0.0f;
            _activityBlend = ExpDamp(_activityBlend, targetActBlend, 6.5f, clampedDt);

            float targetSeated = (_cachedSeatedRequest && _gaitBlend < 0.15f) ? _activityBlend : 0.0f;
            _seatedBlend = ExpDamp(_seatedBlend, targetSeated, 7.0f, clampedDt);

            float cadenceHz = Mathf.Lerp(1.55f, 2.75f, _runBlend) * (0.45f + 0.55f * _gaitBlend);
            if (_gaitBlend > 0.01f)
            {
                _walkPhase = Mathf.Repeat(_walkPhase + clampedDt * cadenceHz * Mathf.PI * 2f, Mathf.PI * 2f);
            }

            float pL = _walkPhase;
            float pR = _walkPhase + Mathf.PI;
            float breath = Mathf.Sin(animTime * 2.15f) * (1.0f - _gaitBlend * 0.45f);
            float idlePresence = Mathf.Clamp01(1.0f - _gaitBlend * 3.5f);
            float contrapposto = Mathf.Sin(animTime * 0.68f) * idlePresence * (1.0f - _seatedBlend);

            // 1. Bilateral Hip -> Knee -> Ankle -> Toes heel-to-toe roll + seated loom treadle kinematics
            EvaluateLegCycle(
                pL, _gaitBlend, _runBlend, slopeGrade, footTerrainDeltaL,
                out float hipLPitchDeg, out float kneeLPitchDeg, out float ankleLPitchDeg, out float toeLPitchDeg);
            EvaluateLegCycle(
                pR, _gaitBlend, _runBlend, slopeGrade, footTerrainDeltaR,
                out float hipRPitchDeg, out float kneeRPitchDeg, out float ankleRPitchDeg, out float toeRPitchDeg);

            if (_seatedBlend > 0.005f)
            {
                float treadle = subCraftMode == SubCraftWeaveLoom ? Mathf.Sin(animTime * 2.8f) : 0f;
                hipLPitchDeg = Mathf.Lerp(hipLPitchDeg, -78f, _seatedBlend);
                kneeLPitchDeg = Mathf.Lerp(kneeLPitchDeg, 80f, _seatedBlend);
                ankleLPitchDeg = Mathf.Lerp(ankleLPitchDeg, -2f - Mathf.Max(0f, -treadle) * 5f, _seatedBlend);
                toeLPitchDeg = Mathf.Lerp(toeLPitchDeg, Mathf.Max(0f, treadle) * 12f, _seatedBlend);

                hipRPitchDeg = Mathf.Lerp(hipRPitchDeg, -78f, _seatedBlend);
                kneeRPitchDeg = Mathf.Lerp(kneeRPitchDeg, 80f, _seatedBlend);
                ankleRPitchDeg = Mathf.Lerp(ankleRPitchDeg, -2f - Mathf.Max(0f, treadle) * 5f, _seatedBlend);
                toeRPitchDeg = Mathf.Lerp(toeRPitchDeg, Mathf.Max(0f, -treadle) * 12f, _seatedBlend);
            }
            else if (_activityBlend > 0.05f && subCraftMode == SubCraftDanTinhLute)
            {
                // Subtle ~2.1 Hz Chùm Xóc Nhạc brass ankle-ring rhythm tap on right foot during Hát Then
                float xocTap = Mathf.Max(0f, Mathf.Sin(animTime * 13.2f)) * _activityBlend;
                hipRPitchDeg -= xocTap * 3.5f;
                kneeRPitchDeg += xocTap * 4.2f;
                toeRPitchDeg -= xocTap * 8.0f;
            }
            else if (_activityBlend > 0.05f && (subCraftMode == SubCraftForgeBlacksmith || subCraftMode == SubCraftDaoRitualDrum))
            {
                // Grounded craft knee cushion bounce during hammer strike / ritual drum beat
                float craftKnee = Mathf.Max(0f, Mathf.Sin(animTime * 4.2f)) * 5.5f * _activityBlend;
                hipLPitchDeg -= craftKnee * 0.5f;
                kneeLPitchDeg += craftKnee;
                ankleLPitchDeg -= craftKnee * 0.5f;
                hipRPitchDeg -= craftKnee * 0.5f;
                kneeRPitchDeg += craftKnee;
                ankleRPitchDeg -= craftKnee * 0.5f;
            }

            LastLeftKneeFlexionDeg = kneeLPitchDeg;
            LastRightKneeFlexionDeg = kneeRPitchDeg;

            if (leftLegBone != null) leftLegBone.localRotation = Quaternion.Euler(hipLPitchDeg, 0f, -contrapposto * 0.8f);
            if (leftLowerLegBone != null) leftLowerLegBone.localRotation = Quaternion.Euler(kneeLPitchDeg, 0f, 0f);
            if (leftFootBone != null) leftFootBone.localRotation = Quaternion.Euler(ankleLPitchDeg, 0f, contrapposto * 0.8f);
            if (leftToesBone != null) leftToesBone.localRotation = Quaternion.Euler(toeLPitchDeg, 0f, 0f);

            if (rightLegBone != null) rightLegBone.localRotation = Quaternion.Euler(hipRPitchDeg, 0f, -contrapposto * 0.8f);
            if (rightLowerLegBone != null) rightLowerLegBone.localRotation = Quaternion.Euler(kneeRPitchDeg, 0f, 0f);
            if (rightFootBone != null) rightFootBone.localRotation = Quaternion.Euler(ankleRPitchDeg, 0f, contrapposto * 0.8f);
            if (rightToesBone != null) rightToesBone.localRotation = Quaternion.Euler(toeRPitchDeg, 0f, 0f);

            // 2. Pelvic lateral weight-shift, pelvic list/roll, turn-rate banking & closed-form stance-foot grounding
            float sinPL = Mathf.Sin(pL);
            float pelvisRollDeg = sinPL * 2.1f * _gaitBlend + contrapposto * 1.1f;
            float targetSwayX = -sinPL * 0.024f * _gaitBlend + contrapposto * 0.010f;
            _pelvisSwayX = ExpDamp(_pelvisSwayX, targetSwayX, 12.0f, clampedDt);

            float targetBankDeg = Mathf.Clamp(-yawRateDegPerSec * 0.045f * _gaitBlend, -6.5f, 6.5f);
            _turnBankDeg = ExpDamp(_turnBankDeg, targetBankDeg, 8.0f, clampedDt);

            float sinRoll = Mathf.Sin(pelvisRollDeg * Mathf.Deg2Rad);
            float minFootRelHipsL = -_hipHalfX * sinRoll
                + ComputeFootMinYRelHips(hipLPitchDeg, kneeLPitchDeg, ankleLPitchDeg, toeLPitchDeg)
                - Mathf.Max(0f, footTerrainDeltaL);
            float minFootRelHipsR = _hipHalfX * sinRoll
                + ComputeFootMinYRelHips(hipRPitchDeg, kneeRPitchDeg, ankleRPitchDeg, toeRPitchDeg)
                - Mathf.Max(0f, footTerrainDeltaR);
            float lowestSoleRelHips = Mathf.Min(minFootRelHipsL, minFootRelHipsR);

            float runAerialLift = _runBlend > 0.05f
                ? Mathf.Max(0f, Mathf.Abs(Mathf.Sin(pL)) - 0.72f) * 0.045f * _runBlend
                : 0f;
            float groundedPelvisY = -lowestSoleRelHips + runAerialLift - Mathf.Abs(slopeGrade) * 0.02f;
            LastComputedPelvisY = groundedPelvisY;

            if (hipsBone != null)
            {
                hipsBone.localPosition = new Vector3(_pelvisSwayX, groundedPelvisY, 0f);
                hipsBone.localRotation = Quaternion.Euler(slopeGrade * 4.0f * (1f - _seatedBlend), -sinPL * 2.4f * _gaitBlend, pelvisRollDeg + _turnBankDeg);
            }

            // 3. Axial Spine & Chest counter-twist + breathing + slope lean + Master Artisan craft choreography
            float targetTwistDeg = Mathf.Cos(pL) * Mathf.Lerp(8.5f, 14.0f, _runBlend) * _gaitBlend;
            _spineTwistDeg = ExpDamp(_spineTwistDeg, targetTwistDeg, 11.0f, clampedDt);
            float forwardLeanDeg = (2.2f + _runBlend * 7.5f) * _gaitBlend + Mathf.Max(0f, slopeGrade) * 10.0f;

            float actSpinePitch = 0f, actSpineYaw = 0f;
            float actShLPitch = 0f, actShLYaw = 0f, actShLRoll = 0f, actElbLPitch = 0f, actWrLRoll = 0f;
            float actShRPitch = 0f, actShRYaw = 0f, actShRRoll = 0f, actElbRPitch = 0f, actWrRPitch = 0f, actWrRRoll = 0f;
            float actHeadPitch = 0f, actHeadYaw = 0f, actHeadRoll = 0f, actJawOpenDeg = 0f;

            if (_activityBlend > 0.01f)
            {
                EvaluateActivityOverlay(
                    activityId,
                    subCraftMode,
                    animTime,
                    _activityBlend,
                    ref actSpinePitch,
                    ref actSpineYaw,
                    ref actShLPitch,
                    ref actShLYaw,
                    ref actShLRoll,
                    ref actElbLPitch,
                    ref actWrLRoll,
                    ref actShRPitch,
                    ref actShRYaw,
                    ref actShRRoll,
                    ref actElbRPitch,
                    ref actWrRPitch,
                    ref actWrRRoll,
                    ref actHeadPitch,
                    ref actHeadYaw,
                    ref actHeadRoll,
                    ref actJawOpenDeg);
            }

            // Gentle idle micro-life: curious head gaze drift + periodic warm affirmative nod when stationary
            float idleGazeYaw = 0f;
            float idleNodPitch = 0f;
            float idleTiltRoll = 0f;
            if (idlePresence > 0.02f && _activityBlend < 0.85f)
            {
                float freeIdle = idlePresence * (1f - _activityBlend * 0.7f);
                idleGazeYaw = (Mathf.Sin(animTime * 0.58f) * 5.2f + Mathf.Sin(animTime * 1.17f) * 2.4f) * freeIdle;
                idleTiltRoll = Mathf.Sin(animTime * 0.47f + 1.1f) * 2.2f * freeIdle;
                float nodWindow = Mathf.Sin(animTime * 0.82f);
                idleNodPitch = (nodWindow > 0.72f ? Mathf.Sin(((nodWindow - 0.72f) / 0.28f) * Mathf.PI) * 3.8f : 0f) * freeIdle;
            }

            if (spineBone != null)
            {
                spineBone.localPosition = _spineRestPos;
                spineBone.localRotation = Quaternion.Euler(
                    forwardLeanDeg * 0.45f + actSpinePitch * 0.5f,
                    _spineTwistDeg * 0.45f + actSpineYaw * 0.45f,
                    -pelvisRollDeg * 0.4f);
            }
            if (chestBone != null)
            {
                chestBone.localPosition = _chestRestPos + new Vector3(0f, breath * 0.004f, 0f);
                chestBone.localRotation = Quaternion.Euler(
                    forwardLeanDeg * 0.55f + breath * 1.1f + actSpinePitch * 0.5f,
                    _spineTwistDeg * 0.55f + actSpineYaw * 0.55f + idleGazeYaw * 0.18f,
                    -pelvisRollDeg * 0.35f);
            }

            // 4. Clavicle lag + 2-joint arm pendulum + wrist follow-through + prop rest posture + craft overlay
            float restShL = _appearanceBinder != null ? _appearanceBinder.RestShoulderLPitchDeg : 0f;
            float restShLRoll = _appearanceBinder != null ? _appearanceBinder.RestShoulderLRollDeg : -3.5f;
            float restElbL = _appearanceBinder != null ? _appearanceBinder.RestElbowLPitchDeg : -10f;
            float restShR = _appearanceBinder != null ? _appearanceBinder.RestShoulderRPitchDeg : 0f;
            float restShRRoll = _appearanceBinder != null ? _appearanceBinder.RestShoulderRRollDeg : 3.5f;
            float restElbR = _appearanceBinder != null ? _appearanceBinder.RestElbowRPitchDeg : -10f;

            float propDampR = canonicalProp != "none" ? 0.35f : 1.0f;
            float propDampL = (canonicalProp == "bamboo_flute_sao" ||
                               canonicalProp == "dan_tinh_lute" ||
                               canonicalProp == "plein_air_sketchbook" ||
                               canonicalProp == "dam_clipboard_gauge" ||
                               canonicalProp == "hv_insulated_meter" ||
                               canonicalProp == "bamboo_fishing_rod") ? 0.30f : 1.0f;

            float armAmpDeg = Mathf.Lerp(22.0f, 38.0f, _runBlend) * _gaitBlend;
            float armSwingLDeg = Mathf.Cos(pL) * armAmpDeg * propDampL;
            float armSwingRDeg = -Mathf.Cos(pL) * armAmpDeg * propDampR;
            // Phase-lagged elbow flexion (strictly <= 0 deg forward bend, never hyperextended!)
            float elbowLagLDeg = -Mathf.Max(0f, -Mathf.Cos(pL - 0.35f)) * Mathf.Lerp(16f, 44f, _runBlend) * _gaitBlend * propDampL;
            float elbowLagRDeg = -Mathf.Max(0f, Mathf.Cos(pL - 0.35f)) * Mathf.Lerp(16f, 44f, _runBlend) * _gaitBlend * propDampR;

            // 4b. Automatic Sunset/Night Patrol Handheld Bamboo Lantern (0 B GC via global _FreeGuyAtmosphereExtra)
            Vector4 atmosExtra = Shader.GetGlobalVector(IdAtmosphereExtra);
            bool isSunsetOrNight = atmosExtra.w > 0.5f && atmosExtra.x >= 0.48f;
            bool shouldCarryLantern = isSunsetOrNight &&
                (_gaitBlend > 0.08f || activityId == ActivityLocomotion || activityId == ActivityConverse);

            Transform lanternPivot = _appearanceBinder != null ? _appearanceBinder.EveningPatrolLanternPivot : null;
            if (lanternPivot != null && shouldCarryLantern != _lanternActive)
            {
                _lanternActive = shouldCarryLantern;
                lanternPivot.gameObject.SetActive(_lanternActive);

                Transform leftPropSock = _appearanceBinder.LeftHandPropSocketTransform;
                if (_lanternActive)
                {
                    if (leftPropSock != null && leftPropSock.gameObject.activeSelf)
                    {
                        leftPropSock.gameObject.SetActive(false);
                        _suppressedLeftPropForLantern = true;
                    }
                }
                else if (_suppressedLeftPropForLantern)
                {
                    if (leftPropSock != null)
                    {
                        leftPropSock.gameObject.SetActive(true);
                    }
                    _suppressedLeftPropForLantern = false;
                }
            }
            else if (lanternPivot == null)
            {
                _lanternActive = false;
            }

            _lanternArmBlend = ExpDamp(_lanternArmBlend, _lanternActive ? 1.0f : 0.0f, 8.5f, clampedDt);

            float baseShLPitch = restShL * (1f - _activityBlend) + armSwingLDeg + actShLPitch;
            float baseShLRoll = restShLRoll * (1f - _activityBlend) + actShLRoll;
            float baseElbLPitch = Mathf.Min(0f, restElbL * (1f - _activityBlend) - _runBlend * 24f + elbowLagLDeg + actElbLPitch);

            float lanternShLPitch = -34f + armSwingLDeg * 0.16f;
            float lanternElbLPitch = Mathf.Min(0f, -46f + elbowLagLDeg * 0.15f);

            float finalShLPitch = Mathf.Lerp(baseShLPitch, lanternShLPitch, _lanternArmBlend);
            float finalShLYaw = Mathf.Lerp(actShLYaw, 6f, _lanternArmBlend);
            float finalShLRoll = Mathf.Lerp(baseShLRoll, -5f, _lanternArmBlend);
            float finalElbLPitch = Mathf.Lerp(baseElbLPitch, lanternElbLPitch, _lanternArmBlend);
            float finalHandLPitch = Mathf.Lerp(armSwingLDeg * 0.14f, 0f, _lanternArmBlend);
            float finalHandLRoll = Mathf.Lerp(actWrLRoll, 0f, _lanternArmBlend);

            if (leftShoulderBone != null)
            {
                leftShoulderBone.localRotation = Quaternion.Euler(
                    0f,
                    armSwingLDeg * 0.18f * (1f - _lanternArmBlend * 0.7f),
                    breath * 0.8f + Mathf.Max(0f, -armSwingLDeg) * 0.08f);
            }
            if (rightShoulderBone != null)
            {
                rightShoulderBone.localRotation = Quaternion.Euler(
                    0f,
                    armSwingRDeg * 0.18f,
                    -breath * 0.8f - Mathf.Max(0f, -armSwingRDeg) * 0.08f);
            }

            if (leftArmBone != null)
            {
                leftArmBone.localRotation = Quaternion.Euler(finalShLPitch, finalShLYaw, finalShLRoll);
            }
            if (leftLowerArmBone != null)
            {
                leftLowerArmBone.localRotation = Quaternion.Euler(finalElbLPitch, 0f, 0f);
            }
            if (leftHandBone != null)
            {
                leftHandBone.localRotation = Quaternion.Euler(finalHandLPitch, 0f, finalHandLRoll);
            }

            if (_lanternActive && _appearanceBinder != null)
            {
                Light ptLight = _appearanceBinder.EveningLanternPointLight;
                if (ptLight != null)
                {
                    float glowT = Mathf.Clamp01((atmosExtra.x - 0.48f) / 0.52f);
                    float candleFlicker = 1.0f + Mathf.Sin(animTime * 7.3f) * 0.045f + Mathf.Sin(animTime * 13.7f) * 0.025f;
                    ptLight.intensity = Mathf.Lerp(0.82f, 1.38f, glowT) * candleFlicker;
                }

                Transform swingBody = _appearanceBinder.EveningLanternSwingBody;
                if (swingBody != null)
                {
                    // Keep bamboo lantern plumb under gravity (+80 deg pivot offset) plus gentle stride & breeze swing
                    float armResidualPitch = (finalShLPitch + finalElbLPitch + finalHandLPitch) + 80f;
                    float stridePendulumPitch = -Mathf.Sin(pL - 0.45f) * 7.5f * _gaitBlend + Mathf.Sin(animTime * 2.1f) * 1.8f;
                    float stridePendulumRoll = -pelvisRollDeg * 0.8f - _turnBankDeg * 0.9f + Mathf.Cos(animTime * 1.75f) * 2.2f;
                    swingBody.localRotation = Quaternion.Euler(-armResidualPitch + stridePendulumPitch, 0f, stridePendulumRoll);
                }
            }

            if (rightArmBone != null)
            {
                rightArmBone.localRotation = Quaternion.Euler(
                    restShR * (1f - _activityBlend) + armSwingRDeg + actShRPitch,
                    actShRYaw,
                    restShRRoll * (1f - _activityBlend) + actShRRoll);
            }
            if (rightLowerArmBone != null)
            {
                float elbR = Mathf.Min(0f, restElbR * (1f - _activityBlend) - _runBlend * 24f + elbowLagRDeg + actElbRPitch);
                rightLowerArmBone.localRotation = Quaternion.Euler(elbR, 0f, 0f);
            }
            if (rightHandBone != null)
            {
                rightHandBone.localRotation = Quaternion.Euler(armSwingRDeg * 0.14f + actWrRPitch, 0f, actWrRRoll);
            }

            // 5. Neck, Head banking anticipation, Clamped Close-Up Gaze Awareness, Jaw, Saccades & Organic Blink!
            float targetCamYaw = 0f;
            float targetCamPitch = 0f;
            if (idlePresence > 0.1f)
            {
                if (_cachedMainCamera == null) _cachedMainCamera = Camera.main;
                if (_cachedMainCamera != null)
                {
                    Vector3 toCam = _cachedMainCamera.transform.position - (worldPos + new Vector3(0f, 1.44f, 0f));
                    float distSq = toCam.sqrMagnitude;
                    if (distSq > 0.25f && distSq < 42.25f) // Within 6.5m close-up inspection range
                    {
                        float dist = Mathf.Sqrt(distSq);
                        float proximityWeight = Mathf.SmoothStep(6.5f, 3.2f, dist) * idlePresence;
                        float camYawDeg = Mathf.Atan2(toCam.x, toCam.z) * Mathf.Rad2Deg;
                        float relYaw = Mathf.DeltaAngle(currentYawDeg, camYawDeg);
                        // Strictly clamp frontal gaze cone (|relYaw| < 80 deg, max +/-32 deg) so over-the-shoulder cameras never twist necks backward!
                        if (Mathf.Abs(relYaw) < 80f)
                        {
                            float angleWindow = Mathf.SmoothStep(80f, 52f, Mathf.Abs(relYaw));
                            targetCamYaw = Mathf.Clamp(relYaw * 0.50f, -32f, 32f) * proximityWeight * angleWindow;
                            float horizDist = Mathf.Max(0.4f, Mathf.Sqrt(toCam.x * toCam.x + toCam.z * toCam.z));
                            float elevDeg = -Mathf.Atan2(toCam.y, horizDist) * Mathf.Rad2Deg;
                            targetCamPitch = Mathf.Clamp(elevDeg * 0.48f, -15f, 14f) * proximityWeight * angleWindow;
                        }
                    }
                }
            }

            _smoothedCamYawDeg = ExpDamp(_smoothedCamYawDeg, targetCamYaw, 7.5f, clampedDt);
            _smoothedCamPitchDeg = ExpDamp(_smoothedCamPitchDeg, targetCamPitch, 7.5f, clampedDt);
            float camLookYaw = _smoothedCamYawDeg;
            float camLookPitch = _smoothedCamPitchDeg;

            float headTurnLeadYaw = Mathf.Clamp(yawRateDegPerSec * 0.08f, -18f, 18f);
            float totalHeadPitch = Mathf.Lerp(actHeadPitch + idleNodPitch, camLookPitch, Mathf.Clamp01(Mathf.Abs(camLookYaw) / 36f) * 0.65f);
            float totalHeadYaw = actHeadYaw * (1f - Mathf.Clamp01(Mathf.Abs(camLookYaw) / 40f) * 0.6f) + idleGazeYaw + camLookYaw;
            float totalHeadRoll = actHeadRoll + idleTiltRoll;

            if (neckBone != null)
            {
                neckBone.localPosition = _neckRestPos;
                neckBone.localRotation = Quaternion.Euler(
                    breath * 0.8f + totalHeadPitch * 0.35f,
                    headTurnLeadYaw * 0.35f + totalHeadYaw * 0.35f,
                    -_turnBankDeg * 0.35f + totalHeadRoll * 0.3f);
            }
            if (headBone != null)
            {
                headBone.localPosition = _headRestPos;
                headBone.localRotation = Quaternion.Euler(
                    -forwardLeanDeg * 0.35f + breath * 1.2f + totalHeadPitch * 0.65f,
                    -_spineTwistDeg * 0.45f + headTurnLeadYaw * 0.65f + totalHeadYaw * 0.65f,
                    -_turnBankDeg * 0.5f + totalHeadRoll * 0.7f);
            }
            if (jawBone != null)
            {
                jawBone.localRotation = Quaternion.Euler(actJawOpenDeg, 0f, 0f);
            }
            if (eyeLBone != null && eyeRBone != null)
            {
                float saccadeYaw = Mathf.Sin(animTime * 0.85f) * 2.8f + Mathf.Sin(animTime * 2.3f) * 0.9f;
                float saccadePitch = Mathf.Cos(animTime * 0.62f) * 1.1f;
                Quaternion eyeRot = Quaternion.Euler(saccadePitch, saccadeYaw, 0f);
                eyeLBone.localRotation = eyeRot;
                eyeRBone.localRotation = eyeRot;

                // Natural periodic Miyazaki eye blink (0.13s smooth close-open + occasional double-blink)
                float blinkScaleL = EvaluateOrganicBlinkScaleY(animTime, _phaseSeed, 0f);
                float blinkScaleR = EvaluateOrganicBlinkScaleY(animTime, _phaseSeed, 0.012f);
                eyeLBone.localScale = new Vector3(1f, blinkScaleL, 1f);
                eyeRBone.localScale = new Vector3(1f, blinkScaleR, 1f);
            }

            // 6. Zero-GC Secondary Cloth, Sash & Headscarf Follow-Through (Burst SpringBoneStepJob + thigh anti-clipping)
            TickSecondaryClothAndSprings(worldPos, worldVel, hipLPitchDeg, hipRPitchDeg, clampedDt);
        }

        private static float EvaluateOrganicBlinkScaleY(float animTime, float seed, float sideLagSec)
        {
            float period = 3.4f + ((seed * 0.137f) % 1.0f) * 1.9f;
            float t = Mathf.Max(0f, animTime - sideLagSec);
            int cycleIdx = Mathf.FloorToInt(t / period);
            float localT = t - cycleIdx * period;
            const float blinkDur = 0.13f;

            float closure = 0f;
            if (localT >= 0f && localT < blinkDur)
            {
                closure = Mathf.Sin((localT / blinkDur) * Mathf.PI);
            }
            else if ((cycleIdx % 3) == 1 && localT >= 0.20f && localT < 0.20f + blinkDur * 0.9f)
            {
                closure = Mathf.Sin(((localT - 0.20f) / (blinkDur * 0.9f)) * Mathf.PI) * 0.92f;
            }
            return 1.0f - closure * 0.88f;
        }

        private void EvaluateLegCycle(
            float phaseRad,
            float gaitBlend,
            float runBlend,
            float slopeGrade,
            float footTerrainDelta,
            out float hipPitchDeg,
            out float kneePitchDeg,
            out float anklePitchDeg,
            out float toePitchDeg)
        {
            float cosP = Mathf.Cos(phaseRad);
            float sinP = Mathf.Sin(phaseRad);

            float hipAmp = Mathf.Lerp(26.0f, 42.0f, runBlend);
            float uphillHipLift = Mathf.Max(0f, footTerrainDelta) * 55.0f + Mathf.Max(0f, slopeGrade) * 8.0f;
            hipPitchDeg = (-cosP * hipAmp - uphillHipLift) * gaitBlend;

            // Swing phase [pi..2pi] lifts knee cleanly; early stance [0..pi/2] cushions impact
            float swingArc = Mathf.Max(0f, -Mathf.Sin(phaseRad + 0.24f));
            float stanceCushion = sinP > 0f ? Mathf.Max(0f, Mathf.Sin(phaseRad * 2.0f)) * 4.5f : 0f;
            float kneeSwingAmp = Mathf.Lerp(36.0f, 64.0f, runBlend);
            float uphillKneeFlex = Mathf.Max(0f, footTerrainDelta) * 95.0f;
            kneePitchDeg = Mathf.Max(0f, (swingArc * kneeSwingAmp + stanceCushion) * gaitBlend + uphillKneeFlex);

            // Heel-strike dorsiflexion (-X) -> late-stance push-off plantarflexion (+X) + slope alignment
            anklePitchDeg = (-9.0f * cosP - 10.5f * swingArc) * gaitBlend - slopeGrade * 12.0f;

            // Ball/Toes roll upward (-X dorsiflexion) during late-stance heel-off
            float pushOffWindow = Mathf.Max(0f, Mathf.Sin(phaseRad - 0.85f));
            toePitchDeg = -pushOffWindow * Mathf.Lerp(16.0f, 26.0f, runBlend) * gaitBlend;
        }

        private float ComputeFootMinYRelHips(
            float hipPitchDeg,
            float kneePitchDeg,
            float anklePitchDeg,
            float toePitchDeg)
        {
            float a1 = hipPitchDeg * Mathf.Deg2Rad;
            float a2 = a1 + kneePitchDeg * Mathf.Deg2Rad;
            float a3 = a2 + anklePitchDeg * Mathf.Deg2Rad;
            float a4 = a3 + toePitchDeg * Mathf.Deg2Rad;

            float yAnkle = -_upperLegLen * Mathf.Cos(a1) - _lowerLegLen * Mathf.Cos(a2);
            float cosA3 = Mathf.Cos(a3);
            float sinA3 = Mathf.Sin(a3);

            float yHeel = yAnkle - _ankleHeight * cosA3 - _heelOffsetZ * sinA3;
            float yBall = yAnkle - _ankleHeight * cosA3 - 0.09f * sinA3;
            float yToe = yBall - (_toeOffsetZ - 0.09f) * Mathf.Sin(a4);
            return Mathf.Min(yHeel, Mathf.Min(yBall, yToe));
        }

        private static void EvaluateActivityOverlay(
            int activityId,
            int subCraftMode,
            float t,
            float w,
            ref float spinePitch,
            ref float spineYaw,
            ref float shLPitch,
            ref float shLYaw,
            ref float shLRoll,
            ref float elbLPitch,
            ref float wrLRoll,
            ref float shRPitch,
            ref float shRYaw,
            ref float shRRoll,
            ref float elbRPitch,
            ref float wrRPitch,
            ref float wrRRoll,
            ref float headPitch,
            ref float headYaw,
            ref float headRoll,
            ref float jawOpenDeg)
        {
            switch (activityId)
            {
                case ActivityInspect:
                {
                    // EVN dam/grid engineer holding gauge clipboard in L hand, jotting notes & glancing up at gates
                    float lookUp = Mathf.SmoothStep(0.35f, 0.85f, Mathf.Sin(t * 0.95f));
                    float jot = Mathf.Sin(t * 5.8f) * (1f - lookUp);
                    spinePitch = 4.5f * (1f - lookUp * 0.6f) * w;
                    spineYaw = 3.5f * lookUp * w;
                    shLPitch = -34f * w;
                    shLYaw = 14f * w;
                    shLRoll = -6f * w;
                    elbLPitch = -62f * w;
                    shRPitch = (-38f - lookUp * 20f + jot * 3.5f) * w;
                    shRYaw = -12f * (1f - lookUp) * w;
                    shRRoll = 6f * w;
                    elbRPitch = (-66f + lookUp * 28f + Mathf.Cos(t * 5.8f) * 4.5f * (1f - lookUp)) * w;
                    wrRRoll = jot * 9f * w;
                    headPitch = Mathf.Lerp(12f, -5f, lookUp) * w;
                    headYaw = (Mathf.Sin(t * 1.1f) * 7f + lookUp * 9f) * w;
                    break;
                }

                case ActivityTeaHarvest:
                {
                    if (subCraftMode == SubCraftTeaRoastWok)
                    {
                        // Shan Tuyết tea master stirring & tossing fragrant leaves in cast-iron wok with wooden paddle (R) + aroma scoop (L)
                        float stirSin = Mathf.Sin(t * 2.8f);
                        float stirCos = Mathf.Cos(t * 2.8f);
                        float aromaCheck = Mathf.SmoothStep(0.65f, 0.98f, Mathf.Sin(t * 0.75f));

                        spinePitch = (8.5f - aromaCheck * 4.0f + stirCos * 2.2f) * w;
                        spineYaw = stirSin * 6.5f * w;

                        shLPitch = Mathf.Lerp(-36f - Mathf.Max(0f, stirCos) * 10f, -58f, aromaCheck) * w;
                        shLYaw = Mathf.Lerp(10f, 22f, aromaCheck) * w;
                        shLRoll = 8f * w;
                        elbLPitch = Mathf.Lerp(-52f, -86f, aromaCheck) * w;

                        shRPitch = (-46f + stirCos * 14f) * w;
                        shRYaw = (-8f + stirSin * 18f) * w;
                        shRRoll = (-10f + stirSin * 8f) * w;
                        elbRPitch = (-58f - Mathf.Max(0f, -stirCos) * 16f) * w;
                        wrRPitch = -stirCos * 12f * w;
                        wrRRoll = stirSin * 15f * w;

                        headPitch = Mathf.Lerp(13f, 5f, aromaCheck) * w;
                        headYaw = stirSin * 6.5f * (1f - aromaCheck) * w;
                    }
                    else
                    {
                        // Plucking Shan Tuyết tea buds & tossing over right shoulder into Gùi back-basket
                        float pluckCycle = Mathf.Sin(t * 2.4f);
                        float tossOverShoulder = Mathf.Max(0f, -pluckCycle);
                        spinePitch = (7.5f + Mathf.Max(0f, pluckCycle) * 4.5f) * w;
                        spineYaw = -pluckCycle * 7.5f * w;
                        shLPitch = (-36f + Mathf.Cos(t * 2.4f) * 8f) * w;
                        elbLPitch = -48f * w;
                        shRPitch = (-58f - tossOverShoulder * 44f) * w;
                        shRRoll = tossOverShoulder * 18f * w;
                        elbRPitch = (-54f - tossOverShoulder * 42f) * w;
                        wrRPitch = -tossOverShoulder * 16f * w;
                        headPitch = (10f - tossOverShoulder * 4f) * w;
                        headYaw = pluckCycle * 6f * w;
                    }
                    break;
                }

                case ActivityFishRaft:
                {
                    if (subCraftMode == SubCraftFishingRod)
                    {
                        // Two-handed bamboo fishing rod cycle: brief wind-up & crisp forward cast, then calm tending & waterward bobber gaze
                        float u = Mathf.Repeat(t * 0.22f, 1.0f);
                        float windUp = u < 0.16f ? Mathf.SmoothStep(0f, 1f, u / 0.16f) : 0f;
                        float castLerp = (u >= 0.16f && u < 0.28f) ? Mathf.SmoothStep(0f, 1f, (u - 0.16f) / 0.12f) : 0f;
                        float settle = (u >= 0.28f && u < 0.40f) ? Mathf.SmoothStep(0f, 1f, (u - 0.28f) / 0.12f) : (u >= 0.40f ? 1f : 0f);

                        float breathTend = Mathf.Sin(t * 1.45f);
                        float microJig = Mathf.Sin(t * 2.9f) * 0.5f + Mathf.Cos(t * 0.85f) * 0.5f;

                        float shRBase = -36f + breathTend * 2.8f;
                        float elbRBase = -58f - breathTend * 3.5f;
                        float wrRBase = 6f + microJig * 4.5f;
                        float shLBase = -30f + breathTend * 1.8f;
                        float elbLBase = -56f - breathTend * 2.2f;
                        float spineBase = 4.5f + breathTend * 0.8f;

                        if (u < 0.16f)
                        {
                            shRPitch = Mathf.Lerp(shRBase, -68f, windUp) * w;
                            elbRPitch = Mathf.Lerp(elbRBase, -82f, windUp) * w;
                            wrRPitch = Mathf.Lerp(wrRBase, -14f, windUp) * w;
                            shLPitch = Mathf.Lerp(shLBase, -46f, windUp) * w;
                            elbLPitch = Mathf.Lerp(elbLBase, -66f, windUp) * w;
                            spinePitch = Mathf.Lerp(spineBase, -1.5f, windUp) * w;
                        }
                        else if (u < 0.28f)
                        {
                            shRPitch = Mathf.Lerp(-68f, -24f, castLerp) * w;
                            elbRPitch = Mathf.Lerp(-82f, -34f, castLerp) * w;
                            wrRPitch = Mathf.Lerp(-14f, 16f, castLerp) * w;
                            shLPitch = Mathf.Lerp(-46f, -28f, castLerp) * w;
                            elbLPitch = Mathf.Lerp(-66f, -44f, castLerp) * w;
                            spinePitch = Mathf.Lerp(-1.5f, 9.5f, castLerp) * w;
                        }
                        else if (u < 0.40f)
                        {
                            shRPitch = Mathf.Lerp(-24f, shRBase, settle) * w;
                            elbRPitch = Mathf.Lerp(-34f, elbRBase, settle) * w;
                            wrRPitch = Mathf.Lerp(16f, wrRBase, settle) * w;
                            shLPitch = Mathf.Lerp(-28f, shLBase, settle) * w;
                            elbLPitch = Mathf.Lerp(-44f, elbLBase, settle) * w;
                            spinePitch = Mathf.Lerp(9.5f, spineBase, settle) * w;
                        }
                        else
                        {
                            shRPitch = shRBase * w;
                            elbRPitch = elbRBase * w;
                            wrRPitch = wrRBase * w;
                            shLPitch = shLBase * w;
                            elbLPitch = elbLBase * w;
                            spinePitch = spineBase * w;
                        }

                        spineYaw = Mathf.Sin(t * 0.62f) * 3.0f * w;
                        shLYaw = 14f * w;
                        shLRoll = 8f * w;
                        wrLRoll = microJig * 3.5f * w;
                        shRYaw = -8f * w;
                        shRRoll = -6f * w;
                        wrRRoll = microJig * 5.0f * w;

                        // Calm waterward gaze tracking the floating bobber
                        headPitch = (6.5f + Mathf.Sin(t * 0.90f) * 2.6f) * w;
                        headYaw = Mathf.Sin(t * 0.55f) * 6.0f * w;
                        headRoll = Mathf.Sin(t * 0.70f) * 1.8f * w;
                    }
                    else
                    {
                        // Balanced rowing / bamboo pole sweep / lifting đó tre fish trap on Sông Gâm
                        float stroke = Mathf.Sin(t * 2.0f);
                        spinePitch = (8.0f + stroke * 9.5f) * w;
                        spineYaw = Mathf.Cos(t * 2.0f) * 4.5f * w;
                        shLPitch = (-42f - stroke * 22f) * w;
                        elbLPitch = (-46f + stroke * 18f) * w;
                        shRPitch = (-44f - stroke * 22f) * w;
                        elbRPitch = (-48f + stroke * 18f) * w;
                        headPitch = -stroke * 4.5f * w;
                    }
                    break;
                }

                case ActivityConverse:
                {
                    if (subCraftMode == SubCraftServeCoffee)
                    {
                        // La Cà Quán barista balancing wooden Phin tray level on right palm while welcoming guests
                        float sway = Mathf.Sin(t * 1.8f);
                        float offer = Mathf.Max(0f, Mathf.Sin(t * 1.1f));
                        spinePitch = (2.5f + offer * 3.0f) * w;
                        spineYaw = sway * 4.5f * w;
                        shLPitch = (-26f + Mathf.Cos(t * 2.6f) * 10f) * w;
                        shLRoll = -8f * w;
                        elbLPitch = (-46f + Mathf.Sin(t * 2.6f) * 10f) * w;

                        shRPitch = (-36f - offer * 7f) * w;
                        shRRoll = 7f * w;
                        elbRPitch = (-58f + offer * 6f) * w;
                        wrRPitch = 16f * w; // Keep coffee tray level!

                        headPitch = (3.0f + Mathf.Sin(t * 2.5f) * 3.5f) * w;
                        headYaw = sway * 7.5f * w;
                        headRoll = sway * 2.5f * w;
                        jawOpenDeg = Mathf.Max(0f, Mathf.Sin(t * 9.2f) * Mathf.Sin(t * 2.2f)) * 8.5f * w;
                    }
                    else
                    {
                        // Warm 2-phase Studio Ghibli conversing/chatting choreography: animated bilateral hand talk + empathetic listening nods
                        float turnWave = Mathf.Sin(t * 1.02f);
                        float speakGate = Mathf.SmoothStep(-0.25f, 0.35f, turnWave);
                        float listenGate = 1.0f - speakGate;
                        float rTalk = Mathf.Sin(t * 3.3f);
                        float lTalk = Mathf.Sin(t * 2.5f + 1.1f);

                        spinePitch = (3.2f + listenGate * 1.6f) * w;
                        spineYaw = Mathf.Sin(t * 1.25f) * 5.2f * w;

                        shLPitch = (Mathf.Lerp(-16f, -32f, speakGate) + lTalk * 9f * speakGate) * w;
                        shLYaw = 8f * speakGate * w;
                        shLRoll = (-6f - lTalk * 5f * speakGate) * w;
                        elbLPitch = (Mathf.Lerp(-32f, -54f, speakGate) - Mathf.Cos(t * 2.5f + 1.1f) * 10f * speakGate) * w;
                        wrLRoll = -lTalk * 9f * speakGate * w;

                        shRPitch = (Mathf.Lerp(-18f, -36f, speakGate) + rTalk * 12f * speakGate) * w;
                        shRYaw = -8f * speakGate * w;
                        shRRoll = (8f + rTalk * 7f * speakGate) * w;
                        elbRPitch = (Mathf.Lerp(-36f, -60f, speakGate) - Mathf.Cos(t * 3.3f) * 12f * speakGate) * w;
                        wrRPitch = rTalk * 6f * speakGate * w;
                        wrRRoll = rTalk * 11f * speakGate * w;

                        float affirmNod = Mathf.Max(0f, Mathf.Sin(t * 4.8f)) * 5.2f * listenGate;
                        headPitch = (2.2f + affirmNod + Mathf.Sin(t * 2.7f) * 3.6f * speakGate) * w;
                        headYaw = Mathf.Cos(t * 1.35f) * 7.2f * w;
                        headRoll = (Mathf.Sin(t * 1.1f) * 2.8f + listenGate * 2.0f) * w;

                        float syllable = Mathf.Max(0f, Mathf.Sin(t * 9.8f) * (0.55f + 0.45f * Mathf.Sin(t * 2.9f)));
                        jawOpenDeg = syllable * 9.5f * speakGate * w;
                    }
                    break;
                }

                case ActivityWeaveCraft:
                {
                    if (subCraftMode == SubCraftForgeBlacksmith)
                    {
                        // Highland blacksmith: crisp 3-phase cross-peen hammer swing (R) + glowing billet tong twist (L)
                        float u = Mathf.Repeat(t * 0.68f, 1.0f);
                        float hammerLift01;
                        if (u < 0.56f)
                        {
                            hammerLift01 = Mathf.SmoothStep(0f, 1f, u / 0.56f);
                        }
                        else if (u < 0.74f)
                        {
                            float downT = (u - 0.56f) / 0.18f;
                            hammerLift01 = 1f - downT * downT;
                        }
                        else
                        {
                            float rebT = (u - 0.74f) / 0.26f;
                            hammerLift01 = Mathf.Sin(rebT * Mathf.PI) * 0.16f;
                        }

                        float billetTurn = u > 0.76f ? Mathf.Sin(((u - 0.76f) / 0.24f) * Mathf.PI) : 0f;
                        float impactFollow = (u >= 0.70f && u < 0.88f) ? Mathf.Sin(((u - 0.70f) / 0.18f) * Mathf.PI) : 0f;

                        spinePitch = (7.5f - hammerLift01 * 6.5f + impactFollow * 5.5f) * w;
                        spineYaw = (-hammerLift01 * 6.0f + billetTurn * 4.5f) * w;

                        shLPitch = (-42f + billetTurn * 3.5f) * w;
                        shLYaw = 8f * w;
                        shLRoll = 6f * w;
                        elbLPitch = -44f * w;
                        wrLRoll = billetTurn * 24f * w; // Turn hot iron billet on anvil between blows!

                        shRPitch = (-36f - hammerLift01 * 54f + impactFollow * 10f) * w;
                        shRRoll = (8f + hammerLift01 * 6f) * w;
                        elbRPitch = (-40f - hammerLift01 * 38f + impactFollow * 12f) * w;
                        wrRPitch = (-hammerLift01 * 16f + impactFollow * 20f) * w;

                        headPitch = (13f - hammerLift01 * 4f + impactFollow * 3.5f) * w;
                        headYaw = billetTurn * 4f * w;
                    }
                    else if (subCraftMode == SubCraftDistillWine)
                    {
                        // Rượu Men Lá master ladling herbal grain mash into copper still + periodic warm brow-wipe
                        float cycle2 = Mathf.Repeat(t * 0.32f, 2.0f);
                        bool wipeBrow = cycle2 > 1.58f;
                        float ladle = Mathf.Sin(t * 2.0f);
                        float pour = Mathf.Cos(t * 2.0f);

                        spinePitch = (6.5f + ladle * 3.5f) * w;
                        spineYaw = Mathf.Cos(t * 1.0f) * 7.5f * w;

                        shRPitch = (-38f + ladle * 16f) * w;
                        shRRoll = 8f * w;
                        elbRPitch = (-48f + pour * 14f) * w;
                        wrRPitch = pour * 15f * w;

                        if (wipeBrow)
                        {
                            float bw = Mathf.Sin(((cycle2 - 1.58f) / 0.42f) * Mathf.PI);
                            shLPitch = Mathf.Lerp(-22f, -82f, bw) * w;
                            shLRoll = Mathf.Lerp(-6f, 18f, bw) * w;
                            elbLPitch = Mathf.Lerp(-36f, -76f, bw) * w;
                            headRoll = 5f * bw * w;
                        }
                        else
                        {
                            shLPitch = (-24f + ladle * 5f) * w;
                            elbLPitch = -38f * w;
                        }
                        headPitch = (9f + ladle * 3.5f) * w;
                        headYaw = Mathf.Cos(t * 1.0f) * 5.5f * w;
                    }
                    else if (subCraftMode == SubCraftSketchArt)
                    {
                        // Plein-air painter glancing at Na Hang peaks & sweeping gouache brush across sketchbook
                        float vista = Mathf.SmoothStep(0.38f, 0.82f, Mathf.Sin(t * 0.85f));
                        float sweepX = Mathf.Sin(t * 4.6f) * (1f - vista);
                        float sweepY = Mathf.Cos(t * 3.6f) * (1f - vista);

                        spinePitch = 4.0f * (1f - vista) * w;
                        shLPitch = -32f * w;
                        shLYaw = 12f * w;
                        elbLPitch = -60f * w;
                        shRPitch = (-36f + sweepY * 6f - vista * 6f) * w;
                        shRYaw = (-10f + sweepX * 8f) * w;
                        elbRPitch = (-62f + sweepY * 8f) * w;
                        wrRRoll = sweepX * 14f * w;
                        headPitch = Mathf.Lerp(13f, -6f, vista) * w;
                        headYaw = (vista * 10f + sweepX * 3f) * w;
                    }
                    else
                    {
                        // Tày brocade loom weaver: upright proud artisan poise (headPitch <= 4 deg so face, smile & dual catchlights shine!)
                        float shuttle = Mathf.Sin(t * 2.8f);
                        float beater = Mathf.Max(0f, Mathf.Cos(t * 2.8f));
                        spinePitch = (2.8f + beater * 2.4f) * w;
                        spineYaw = -shuttle * 6.5f * w;

                        shLPitch = (-42f - beater * 11f) * w;
                        shLYaw = (10f - shuttle * 14f) * w;
                        shLRoll = (8f + shuttle * 10f) * w;
                        elbLPitch = (-56f + beater * 14f) * w;
                        wrLRoll = shuttle * 10f * w;

                        shRPitch = (-42f - beater * 11f) * w;
                        shRYaw = (-10f - shuttle * 16f) * w;
                        shRRoll = (-8f + shuttle * 10f) * w;
                        elbRPitch = (-56f + beater * 14f) * w;
                        wrRRoll = shuttle * 14f * w;

                        headPitch = (3.8f - beater * 1.8f) * w;
                        headYaw = -shuttle * 7.5f * w;
                    }
                    break;
                }

                case ActivityMusicFluteLute:
                {
                    if (subCraftMode == SubCraftBambooFlute)
                    {
                        // Transverse Sáo Trúc bamboo flute poised at lips + melodic phrase sway & finger trill
                        float melody = Mathf.Sin(t * 1.6f);
                        float phrase = Mathf.Sin(t * 0.85f + 0.5f);
                        float trill = Mathf.Sin(t * 11.0f);

                        spinePitch = (-1.5f + phrase * 2.5f) * w;
                        spineYaw = Mathf.Cos(t * 1.1f) * 5.5f * w;

                        shLPitch = (-52f + phrase * 3f) * w;
                        shLYaw = 22f * w;
                        shLRoll = 16f * w;
                        elbLPitch = -74f * w;
                        wrLRoll = -trill * 4f * w;

                        shRPitch = (-54f + phrase * 3f) * w;
                        shRYaw = -10f * w;
                        shRRoll = -14f * w;
                        elbRPitch = -76f * w;
                        wrRRoll = trill * 4f * w;

                        headPitch = (-3.0f + Mathf.Sin(t * 3.1f) * 2.8f) * w;
                        headYaw = (-6f + phrase * 4f) * w;
                        headRoll = melody * 4.5f * w;
                    }
                    else if (subCraftMode == SubCraftDaoRitualDrum)
                    {
                        // Thầy Tào ceremonial drum strikes (R) + bronze Chuông Dao ritual bell shimmer (L)
                        float beat = Mathf.Sin(t * 4.2f);
                        float snap = beat > 0f ? Mathf.Sqrt(beat) : beat;
                        float bellShimmer = Mathf.Sin(t * 8.4f);

                        spinePitch = (4.0f + Mathf.Max(0f, snap) * 3.8f) * w;
                        spineYaw = Mathf.Sin(t * 2.1f) * 7.0f * w;

                        shLPitch = (-42f + bellShimmer * 12f) * w;
                        shLRoll = -10f * w;
                        elbLPitch = (-54f + Mathf.Cos(t * 8.4f) * 10f) * w;
                        wrLRoll = bellShimmer * 18f * w;

                        shRPitch = (-46f + snap * 26f) * w;
                        shRRoll = 10f * w;
                        elbRPitch = (-52f - Mathf.Max(0f, -snap) * 20f) * w;
                        wrRPitch = snap * 18f * w;

                        headPitch = (3.5f + Mathf.Max(0f, snap) * 4.5f) * w;
                        headYaw = Mathf.Sin(t * 2.1f) * 6.5f * w;
                    }
                    else
                    {
                        // Tày Hát Then – Đàn Tính 3-string gourd lute: ~2.1 Hz strum/pluck, L-hand luyến láy slide & singing jaw
                        float strum = Mathf.Sin(t * 13.2f);
                        float luyenLay = Mathf.Sin(t * 1.85f);
                        float lyricSway = Mathf.Sin(t * 2.4f);
                        float singGate = Mathf.Clamp01(Mathf.Sin(t * 0.78f) * 1.4f + 0.45f);

                        spinePitch = 2.5f * w;
                        spineYaw = lyricSway * 6.0f * w;

                        shLPitch = (-54f - luyenLay * 6.5f) * w;
                        shLYaw = 20f * w;
                        shLRoll = (10f + luyenLay * 8f) * w;
                        elbLPitch = (-80f + luyenLay * 10f) * w;
                        wrLRoll = -8f * w;

                        shRPitch = (-44f + strum * 5.0f) * w;
                        shRYaw = -16f * w;
                        shRRoll = -12f * w;
                        elbRPitch = (-74f + strum * 9.5f) * w;
                        wrRPitch = strum * 10f * w;
                        wrRRoll = strum * 12f * w;

                        headPitch = (-2.5f - strum * 2.2f) * w;
                        headYaw = (5.0f + luyenLay * 7.0f) * w;
                        headRoll = lyricSway * 3.8f * w;
                        jawOpenDeg = (2.5f + Mathf.Max(0f, Mathf.Sin(t * 9.6f)) * 7.5f) * singGate * w;
                    }
                    break;
                }
            }
        }

        private void TickSecondaryClothAndSprings(
            Vector3 worldPos,
            Vector3 worldVel,
            float hipLPitchDeg,
            float hipRPitchDeg,
            float dt)
        {
            float gust = WindField.SampleTravelingWindGust(worldPos.x, worldPos.z, _elapsedTime);

            // Drape split 5-panel Áo chàm front/back hems ahead of swinging/seated thighs so legs never clip
            float leadForwardPitch = Mathf.Min(0f, Mathf.Min(hipLPitchDeg, hipRPitchDeg));
            float trailBackPitch = Mathf.Max(0f, Mathf.Max(hipLPitchDeg, hipRPitchDeg));
            float flutter = Mathf.Sin((_elapsedTime + _phaseSeed) * 4.2f) * gust * 5.5f;

            _hemFrontPitchDeg = ExpDamp(_hemFrontPitchDeg, leadForwardPitch * 0.92f - gust * 3.5f + flutter, 14.0f, dt);
            _hemBackPitchDeg = ExpDamp(_hemBackPitchDeg, trailBackPitch * 0.88f + gust * 7.5f - flutter, 13.0f, dt);

            if (tunicHemFrontBone != null)
            {
                tunicHemFrontBone.localRotation = Quaternion.Euler(_hemFrontPitchDeg, 0f, 0f);
            }
            if (tunicHemBackBone != null)
            {
                tunicHemBackBone.localRotation = Quaternion.Euler(_hemBackPitchDeg, 0f, 0f);
            }

            if (_springArrayCreated && _springStates.IsCreated)
            {
                for (int i = 0; i < 3; i++)
                {
                    SpringBoneState st = _springStates[i];
                    st.WorldAnchor = new float3(worldPos.x, worldPos.y + (i == 0 ? 1.52f : 0.92f), worldPos.z);
                    st.ColliderCenter = new float3(worldPos.x, worldPos.y + (i == 0 ? 1.32f : 0.68f), worldPos.z);
                    st.ColliderRadius = i == 0 ? 0.12f : 0.15f;
                    _springStates[i] = st;
                }

                SpringBoneStepJob job = new SpringBoneStepJob
                {
                    Bones = _springStates,
                    DeltaTime = dt,
                    TimeSec = _elapsedTime,
                    WindDirXZ = new float2(0.82f, 0.57f),
                    WindStrength = 0.35f + gust * 0.65f,
                    CharacterVelocity = new float3(worldVel.x, worldVel.y, worldVel.z)
                };
                job.Run(_springStates.Length);
            }

            float scarfSway = 6.0f * _gaitBlend + gust * 16.0f + Mathf.Sin((_elapsedTime + _phaseSeed) * 3.8f) * 6.0f * gust;
            if (headscarfTail0Bone != null) headscarfTail0Bone.localRotation = Quaternion.Euler(scarfSway, 0f, -_turnBankDeg * 0.8f);
            if (headscarfTail1Bone != null) headscarfTail1Bone.localRotation = Quaternion.Euler(scarfSway * 0.75f, 0f, Mathf.Sin((_elapsedTime + _phaseSeed) * 4.6f) * 7.0f * gust);

            float sashSway = 5.0f * _gaitBlend + gust * 14.0f;
            if (sashTail0Bone != null) sashTail0Bone.localRotation = Quaternion.Euler(sashSway, 0f, -_spineTwistDeg * 0.5f);
            if (sashTail1Bone != null) sashTail1Bone.localRotation = Quaternion.Euler(sashSway * 0.8f, 0f, Mathf.Cos((_elapsedTime + _phaseSeed) * 4.1f) * 8.0f * gust);

            if (apronHem0Bone != null) apronHem0Bone.localRotation = Quaternion.Euler(_hemFrontPitchDeg * 0.85f, 0f, 0f);
            if (apronHem1Bone != null) apronHem1Bone.localRotation = Quaternion.Euler(Mathf.Min(0f, _hemFrontPitchDeg * 0.45f) - gust * 4.0f, 0f, 0f);
        }

        /// <summary>
        /// Zero-allocation case-insensitive activity classifier (0 B managed heap allocation).
        /// </summary>
        public static int ClassifyActivityId(string activity)
        {
            if (string.IsNullOrEmpty(activity))
            {
                return ActivityLocomotion;
            }
            if (ContainsIgnoreCase(activity, "music") || ContainsIgnoreCase(activity, "flute") ||
                ContainsIgnoreCase(activity, "lute") || ContainsIgnoreCase(activity, "đàn tính") ||
                ContainsIgnoreCase(activity, "dan tinh") || ContainsIgnoreCase(activity, "hát then") ||
                ContainsIgnoreCase(activity, "hat then") || ContainsIgnoreCase(activity, "sáo") ||
                ContainsIgnoreCase(activity, "drum") || ContainsIgnoreCase(activity, "chuông") ||
                ContainsIgnoreCase(activity, "ballad") || ContainsIgnoreCase(activity, "rehears"))
            {
                return ActivityMusicFluteLute;
            }
            if (ContainsIgnoreCase(activity, "weave") || ContainsIgnoreCase(activity, "weaving") ||
                ContainsIgnoreCase(activity, "brocade") || ContainsWordIgnoreCase(activity, "loom") ||
                ContainsIgnoreCase(activity, "shuttle") || ContainsIgnoreCase(activity, "thổ cẩm") ||
                ContainsIgnoreCase(activity, "craft") || ContainsIgnoreCase(activity, "distill") ||
                ContainsIgnoreCase(activity, "men lá") || ContainsIgnoreCase(activity, "rượu") ||
                ContainsIgnoreCase(activity, "forge") || ContainsIgnoreCase(activity, "forging") ||
                ContainsIgnoreCase(activity, "blacksmith") || ContainsIgnoreCase(activity, "anvil") ||
                ContainsIgnoreCase(activity, "sketch"))
            {
                return ActivityWeaveCraft;
            }
            if (ContainsIgnoreCase(activity, "inspect") || ContainsIgnoreCase(activity, "telemetry") ||
                ContainsWordIgnoreCase(activity, "dam") || ContainsIgnoreCase(activity, "penstock") ||
                ContainsIgnoreCase(activity, "turbine") || ContainsIgnoreCase(activity, "gauge"))
            {
                return ActivityInspect;
            }
            if (ContainsWordIgnoreCase(activity, "tea") || ContainsIgnoreCase(activity, "roast") ||
                ContainsWordIgnoreCase(activity, "wok") || ContainsIgnoreCase(activity, "harvest") ||
                ContainsIgnoreCase(activity, "forage") || ContainsIgnoreCase(activity, "herb"))
            {
                return ActivityTeaHarvest;
            }
            if (ContainsIgnoreCase(activity, "fish") || ContainsIgnoreCase(activity, "boat") ||
                ContainsIgnoreCase(activity, "raft") || ContainsIgnoreCase(activity, "marina") ||
                ContainsWordIgnoreCase(activity, "oar") || ContainsIgnoreCase(activity, "bobber") ||
                ContainsIgnoreCase(activity, "casting") || ContainsIgnoreCase(activity, "bamboo rod") ||
                ContainsIgnoreCase(activity, "bamboo pole"))
            {
                return ActivityFishRaft;
            }
            if (ContainsIgnoreCase(activity, "chat") || ContainsIgnoreCase(activity, "converse") ||
                ContainsIgnoreCase(activity, "talk") || ContainsIgnoreCase(activity, "greet") ||
                ContainsIgnoreCase(activity, "speak") || ContainsIgnoreCase(activity, "whisper") ||
                ContainsIgnoreCase(activity, "discuss") || ContainsIgnoreCase(activity, "coffee") ||
                ContainsIgnoreCase(activity, "story") || ContainsIgnoreCase(activity, "welcome") ||
                ContainsIgnoreCase(activity, "bake") || ContainsIgnoreCase(activity, "barista"))
            {
                return ActivityConverse;
            }
            return ActivityLocomotion;
        }

        private static int ClassifySubCraftMode(int activityId, string activity, string canonicalProp)
        {
            if (activityId == ActivityLocomotion)
            {
                return SubCraftNone;
            }

            if (activityId == ActivityWeaveCraft)
            {
                if (canonicalProp == "forging_tongs_hammer" ||
                    ContainsIgnoreCase(activity, "forge") || ContainsIgnoreCase(activity, "forging") ||
                    ContainsIgnoreCase(activity, "blacksmith") || ContainsIgnoreCase(activity, "anvil"))
                {
                    return SubCraftForgeBlacksmith;
                }
                if (canonicalProp == "bamboo_wine_ladle" ||
                    ContainsIgnoreCase(activity, "distill") || ContainsIgnoreCase(activity, "men lá") ||
                    ContainsIgnoreCase(activity, "rượu"))
                {
                    return SubCraftDistillWine;
                }
                if (canonicalProp == "plein_air_sketchbook" || ContainsIgnoreCase(activity, "sketch"))
                {
                    return SubCraftSketchArt;
                }
                return SubCraftWeaveLoom;
            }

            if (activityId == ActivityTeaHarvest)
            {
                if (canonicalProp == "tea_roasting_paddle" ||
                    ContainsIgnoreCase(activity, "roast") || ContainsIgnoreCase(activity, "wok") ||
                    ContainsIgnoreCase(activity, "stir"))
                {
                    return SubCraftTeaRoastWok;
                }
                return SubCraftTeaPluck;
            }

            if (activityId == ActivityMusicFluteLute)
            {
                if (canonicalProp == "bamboo_flute_sao" ||
                    ContainsIgnoreCase(activity, "flute") || ContainsIgnoreCase(activity, "sáo"))
                {
                    return SubCraftBambooFlute;
                }
                if (canonicalProp == "dao_drum_beater_bell" ||
                    ContainsIgnoreCase(activity, "drum") || ContainsIgnoreCase(activity, "chuông"))
                {
                    return SubCraftDaoRitualDrum;
                }
                return SubCraftDanTinhLute;
            }

            if (activityId == ActivityFishRaft)
            {
                if (canonicalProp == "bamboo_fishing_rod" ||
                    ContainsIgnoreCase(activity, "bobber") ||
                    ContainsIgnoreCase(activity, "casting") ||
                    ContainsIgnoreCase(activity, "bamboo rod") ||
                    ContainsIgnoreCase(activity, "bamboo pole"))
                {
                    return SubCraftFishingRod;
                }
                return SubCraftNone;
            }

            if (activityId == ActivityConverse && canonicalProp == "phin_coffee_tray")
            {
                return SubCraftServeCoffee;
            }

            return SubCraftNone;
        }

        private static bool ContainsWordIgnoreCase(string haystack, string wordLower)
        {
            if (string.IsNullOrEmpty(haystack) || string.IsNullOrEmpty(wordLower))
            {
                return false;
            }
            int hLen = haystack.Length;
            int wLen = wordLower.Length;
            if (wLen > hLen)
            {
                return false;
            }
            char first = wordLower[0];
            int maxStart = hLen - wLen;
            for (int i = 0; i <= maxStart; i++)
            {
                if (i > 0 && IsAsciiAlphaNum(haystack[i - 1]))
                {
                    continue;
                }
                if (i + wLen < hLen && IsAsciiAlphaNum(haystack[i + wLen]))
                {
                    continue;
                }
                if (ToLowerFast(haystack[i]) != first)
                {
                    continue;
                }
                bool match = true;
                for (int j = 1; j < wLen; j++)
                {
                    if (ToLowerFast(haystack[i + j]) != wordLower[j])
                    {
                        match = false;
                        break;
                    }
                }
                if (match)
                {
                    return true;
                }
            }
            return false;
        }

        private static bool IsAsciiAlphaNum(char c)
        {
            return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
        }

        private static bool ContainsIgnoreCase(string haystack, string needleLower)
        {
            if (string.IsNullOrEmpty(haystack) || string.IsNullOrEmpty(needleLower))
            {
                return false;
            }
            int hLen = haystack.Length;
            int nLen = needleLower.Length;
            if (nLen > hLen)
            {
                return false;
            }
            char first = needleLower[0];
            int maxStart = hLen - nLen;
            for (int i = 0; i <= maxStart; i++)
            {
                if (ToLowerFast(haystack[i]) != first)
                {
                    continue;
                }
                bool match = true;
                for (int j = 1; j < nLen; j++)
                {
                    if (ToLowerFast(haystack[i + j]) != needleLower[j])
                    {
                        match = false;
                        break;
                    }
                }
                if (match)
                {
                    return true;
                }
            }
            return false;
        }

        private static char ToLowerFast(char c)
        {
            if (c >= 'A' && c <= 'Z')
            {
                return (char)(c + 32);
            }
            return c < 128 ? c : char.ToLowerInvariant(c);
        }

        private static float ExpDamp(float current, float target, float stiffness, float dt)
        {
            float alpha = 1.0f - Mathf.Exp(-stiffness * Mathf.Max(0f, dt));
            return current + (target - current) * alpha;
        }

        private void OnDestroy()
        {
            if (_springArrayCreated && _springStates.IsCreated)
            {
                _springStates.Dispose();
                _springArrayCreated = false;
            }
        }

        private static Transform FindBone(Transform root, string boneName)
        {
            for (int i = 0; i < root.childCount; i++)
            {
                Transform c = root.GetChild(i);
                if (c.name == boneName)
                {
                    return c;
                }
                Transform sub = FindBone(c, boneName);
                if (sub != null)
                {
                    return sub;
                }
            }
            return null;
        }
    }
}
