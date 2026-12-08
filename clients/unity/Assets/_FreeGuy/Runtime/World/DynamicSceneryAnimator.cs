using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-GC runtime animator for Na Hang's coupled ambient world &amp; spillway mechanics:
    /// 1. Inertial Tày bamboo waterwheels (Cọn Nước) driven by Sông Gâm current via stateful torque integration:
    ///    dOmega/dt = (tauFlow - damping * omega - tauLoad) / inertia, theta += omega * dt (NEVER Time.time * speed!)
    /// 2. Articulated NW 4-Bay Spillway Tainter radial gates gently modulating/opening around their trunnion pin axes
    /// 3. Multi-harmonic wave heave &amp; gentle roll on floating fish-cage villages &amp; moored Hào Nam cruisers
    /// 4. 48-puff multi-tier billowing waterfall vapor plume rising in the sunlit plunge pool clear of the NW bluff
    /// 5. Majestic drifting 3D Kazuo Oga cumulus cloud ring
    /// </summary>
    public sealed class DynamicSceneryAnimator : MonoBehaviour
    {
        private const float WheelInertiaKgM2 = 54.0f;
        private const float MaxRiverTorqueNm = 26.5f;
        private const float WheelViscousDamping = 58.0f;
        private const float BucketLiftLoadTorqueNm = 2.6f;
        private const float BearingFrictionTorqueNm = 1.8f;
        private const float MaxTainterGateOpenDeg = 18.5f;

        [SerializeField] private Transform[] waterwheelRotors = Array.Empty<Transform>();
        [SerializeField] private AaaGlbClipPlayer[] waterwheelClipPlayers = Array.Empty<AaaGlbClipPlayer>();
        [SerializeField] private Transform[] tainterGatePivots = Array.Empty<Transform>();
        [SerializeField] private Transform[] floatingStructures = Array.Empty<Transform>();
        [SerializeField] private Transform[] mistPuffs = Array.Empty<Transform>();
        [SerializeField] private Transform cloudRingRoot = null;
        [SerializeField] private Vector3 plungePoolOrigin = new Vector3(-194.95f, 43.40f, 7.38f);
        [SerializeField] [Range(0f, 1f)] private float baseGateOpening01 = 0.38f;

        private Quaternion[] _wheelBaseLocalRot = Array.Empty<Quaternion>();
        private MeshRenderer[] _wheelRenderers = Array.Empty<MeshRenderer>();
        private ShadowCastingMode[] _wheelOriginalShadowModes = Array.Empty<ShadowCastingMode>();
        private bool[] _wheelShadowDisabled = Array.Empty<bool>();
        private Quaternion[] _gateBaseLocalRot = Array.Empty<Quaternion>();
        private Vector3[] _floatingBasePos = Array.Empty<Vector3>();
        private Quaternion[] _floatingBaseRot = Array.Empty<Quaternion>();
        private Camera _cachedMainCam;
        private int _camLookupCounter;
        private int _qualityLevel = 1;
        private bool _isBalancedOrFast = true;
        private int _mistActiveMode = -1;

        // Stateful rotational kinematics (rad/s & integrated angle in radians; warm-started at ~3.6 RPM = 0.377 rad/s)
        private float _wheelOmegaRadS = 0.377f;
        private float _wheelAngleRad;
        private float _flowFactor = 0.85f;
        private float _smoothedRiverFlow = 0.85f;

        // Stateful damped Tainter gate hoist opening [0..1] + integrated governor phase (rad)
        private float _targetGateOpening01 = 0.38f;
        private float _smoothedGateOpening01 = 0.38f;
        private float _gateGovernorPhaseRad;
        private bool _gateTargetOverridden;

        public float RiverFlowFactor => _flowFactor;
        public float WaterwheelOmegaRadS => _wheelOmegaRadS;
        public float WaterwheelRpm => _wheelOmegaRadS * (60.0f / (Mathf.PI * 2.0f));
        public float WaterwheelAngleRad => _wheelAngleRad;
        public float TainterGateOpening01 => _smoothedGateOpening01;

        public Vector3 PlungePoolOrigin
        {
            get => plungePoolOrigin;
            set => plungePoolOrigin = value;
        }

        public void SetRiverFlowFactor(float factor)
        {
            _flowFactor = Mathf.Clamp(factor, 0f, 2f);
            if (!_gateTargetOverridden)
            {
                _targetGateOpening01 = Mathf.Clamp01(baseGateOpening01 * (0.35f + 0.76f * Mathf.Clamp01(_flowFactor)));
            }
        }

        public void SetTainterGateOpening(float opening01)
        {
            _gateTargetOverridden = true;
            _targetGateOpening01 = Mathf.Clamp01(opening01);
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
            _isBalancedOrFast = _qualityLevel <= 1;
            ApplyQualityAndDistanceVisibility(forceRefresh: true, out bool mistChanged);
            if (mistChanged)
            {
                StepMistTransforms(Time.time);
            }
        }

        public void ConfigureSpillwayRig(Transform[] gatePivots, Transform[] plumePuffs, Vector3 plumeOrigin)
        {
            if (gatePivots != null)
            {
                tainterGatePivots = gatePivots;
                CacheTainterGateBaselines();
            }
            if (plumePuffs != null)
            {
                mistPuffs = plumePuffs;
                _mistActiveMode = -1;
            }
            plungePoolOrigin = plumeOrigin;
        }

        private void Start()
        {
            _targetGateOpening01 = Mathf.Clamp01(baseGateOpening01);
            _smoothedGateOpening01 = _targetGateOpening01;
            _cachedMainCam = Camera.main;
            CacheWaterwheelBaselines();
            CacheTainterGateBaselines();
            CacheFloatingBaselines();
            ApplyQualityAndDistanceVisibility(forceRefresh: true, out bool mistChanged);
            if (mistChanged)
            {
                StepMistTransforms(0f);
            }
        }

        private void CacheWaterwheelBaselines()
        {
            if (waterwheelRotors == null || waterwheelRotors.Length == 0)
            {
                _wheelBaseLocalRot = Array.Empty<Quaternion>();
                _wheelRenderers = Array.Empty<MeshRenderer>();
                _wheelOriginalShadowModes = Array.Empty<ShadowCastingMode>();
                _wheelShadowDisabled = Array.Empty<bool>();
                return;
            }

            int n = waterwheelRotors.Length;
            _wheelBaseLocalRot = new Quaternion[n];
            _wheelRenderers = new MeshRenderer[n];
            _wheelOriginalShadowModes = new ShadowCastingMode[n];
            _wheelShadowDisabled = new bool[n];
            for (int i = 0; i < n; i++)
            {
                Transform tr = waterwheelRotors[i];
                _wheelBaseLocalRot[i] = tr != null ? tr.localRotation : Quaternion.identity;
                MeshRenderer mr = tr != null ? tr.GetComponent<MeshRenderer>() : null;
                _wheelRenderers[i] = mr;
                _wheelOriginalShadowModes[i] = mr != null ? mr.shadowCastingMode : ShadowCastingMode.On;
                _wheelShadowDisabled[i] = mr != null && mr.shadowCastingMode == ShadowCastingMode.Off;
            }
        }

        private void CacheTainterGateBaselines()
        {
            if (tainterGatePivots == null || tainterGatePivots.Length == 0)
            {
                _gateBaseLocalRot = Array.Empty<Quaternion>();
                return;
            }

            int n = tainterGatePivots.Length;
            _gateBaseLocalRot = new Quaternion[n];
            for (int i = 0; i < n; i++)
            {
                Transform tr = tainterGatePivots[i];
                _gateBaseLocalRot[i] = tr != null ? tr.localRotation : Quaternion.identity;
            }
        }

        private void CacheFloatingBaselines()
        {
            if (floatingStructures == null || floatingStructures.Length == 0)
            {
                _floatingBasePos = Array.Empty<Vector3>();
                _floatingBaseRot = Array.Empty<Quaternion>();
                return;
            }

            int n = floatingStructures.Length;
            _floatingBasePos = new Vector3[n];
            _floatingBaseRot = new Quaternion[n];
            for (int i = 0; i < n; i++)
            {
                Transform tr = floatingStructures[i];
                if (tr != null)
                {
                    _floatingBasePos[i] = tr.position;
                    _floatingBaseRot[i] = tr.rotation;
                }
            }
        }

        private void Update()
        {
            StepAnimator(Time.deltaTime, Time.time);
        }

        /// <summary>
        /// Advances all inertial waterwheels, articulated Tainter radial gates, floating coves,
        /// 48-puff multi-tier waterfall vapor plume &amp; cumulus drift with strictly 0 B GC allocations.
        /// </summary>
        public void StepAnimator(float rawDt, float elapsedSec)
        {
            float dt = Mathf.Clamp(rawDt, 0f, 0.1f);
            if (dt <= 0f)
            {
                return;
            }

            // 1. Inertial bamboo waterwheel integration: dOmega/dt = (tauFlow - damping * omega - tauLoad) / inertia
            float flowAlpha = 1.0f - Mathf.Exp(-2.2f * dt);
            _smoothedRiverFlow += (_flowFactor - _smoothedRiverFlow) * flowAlpha;
            if (_flowFactor <= 0.001f && _smoothedRiverFlow < 0.002f)
            {
                _smoothedRiverFlow = 0f;
            }

            float tauFlow = _smoothedRiverFlow > 0f
                ? MaxRiverTorqueNm * Mathf.Pow(_smoothedRiverFlow, 1.12f)
                : 0f;
            float viscousDrag = WheelViscousDamping * _wheelOmegaRadS;
            float tauLoad = _wheelOmegaRadS > 1e-4f
                ? (BucketLiftLoadTorqueNm * SmoothSign01(_wheelOmegaRadS / 0.08f)
                   + BearingFrictionTorqueNm * SmoothSign01(_wheelOmegaRadS / 0.05f))
                : 0f;

            float dOmegaDt = (tauFlow - viscousDrag - tauLoad) / WheelInertiaKgM2;
            float nextOmega = Mathf.Max(0f, _wheelOmegaRadS + dOmegaDt * dt);
            if (_flowFactor < 0.005f && _smoothedRiverFlow < 0.006f && nextOmega < 0.008f)
            {
                nextOmega = 0f;
            }

            _wheelOmegaRadS = nextOmega;
            _wheelAngleRad += _wheelOmegaRadS * dt;

            if (waterwheelRotors != null && waterwheelRotors.Length > 0)
            {
                if (_wheelBaseLocalRot.Length != waterwheelRotors.Length)
                {
                    CacheWaterwheelBaselines();
                }

                float angleDeg = _wheelAngleRad * Mathf.Rad2Deg;
                for (int i = 0; i < waterwheelRotors.Length; i++)
                {
                    Transform wheel = waterwheelRotors[i];
                    if (wheel != null)
                    {
                        // +X rotation sweeps submerged bottom (-Y) toward local -Z (downstream Sông Gâm current)
                        wheel.localRotation = _wheelBaseLocalRot[i] * Quaternion.Euler(angleDeg + i * 24.0f, 0f, 0f);
                    }
                }
            }

            if (waterwheelClipPlayers != null && waterwheelClipPlayers.Length > 0)
            {
                float flow = Mathf.Clamp(_smoothedRiverFlow, 0f, 2f);
                float briskW = Mathf.Clamp01((flow - 0.95f) / 0.65f);
                float steadyW = flow > 0.04f ? (1.0f - briskW) : 0f;
                float spinSpeed = Mathf.Clamp(flow, 0.25f, 1.85f);
                for (int i = 0; i < waterwheelClipPlayers.Length; i++)
                {
                    AaaGlbClipPlayer cp = waterwheelClipPlayers[i];
                    if (cp != null && cp.HasClips)
                    {
                        cp.SetStateWeights(steadyW, briskW, 0f, 0f, spinSpeed, spinSpeed);
                        cp.StepBlend(dt);
                    }
                }
            }

            // 2. Articulated NW 4-Bay Spillway Tainter Radial Gates rotating around local +X trunnion pin axis
            float gateAlpha = 1.0f - Mathf.Exp(-1.6f * dt);
            if (!_gateTargetOverridden)
            {
                _targetGateOpening01 = Mathf.Clamp01(baseGateOpening01 * (0.35f + 0.76f * Mathf.Clamp01(_smoothedRiverFlow)));
            }
            _smoothedGateOpening01 += (_targetGateOpening01 - _smoothedGateOpening01) * gateAlpha;
            _gateGovernorPhaseRad += dt * (0.32f + 0.24f * Mathf.Clamp01(_smoothedRiverFlow));
            if (_gateGovernorPhaseRad > Mathf.PI * 200f)
            {
                _gateGovernorPhaseRad -= Mathf.PI * 200f;
            }

            if (tainterGatePivots != null && tainterGatePivots.Length > 0)
            {
                if (_gateBaseLocalRot.Length != tainterGatePivots.Length)
                {
                    CacheTainterGateBaselines();
                }

                float meanOpenDeg = _smoothedGateOpening01 * MaxTainterGateOpenDeg;
                float modAmpDeg = 1.85f * Mathf.Clamp01(_smoothedGateOpening01 * 2.2f);
                for (int i = 0; i < tainterGatePivots.Length; i++)
                {
                    Transform gate = tainterGatePivots[i];
                    if (gate == null) continue;

                    // Gentle phased spillway gate hoist modulation (+X lifts upstream -Z curved skinplate upward)
                    float bayWave = Mathf.Sin(_gateGovernorPhaseRad + i * 0.92f) * modAmpDeg;
                    float openDeg = Mathf.Clamp(meanOpenDeg + bayWave, 0f, MaxTainterGateOpenDeg + 3.0f);
                    gate.localRotation = _gateBaseLocalRot[i] * Quaternion.Euler(openDeg, 0f, 0f);
                }
            }

            // 3. Floating cove & moored tour cruiser gentle wave heave + subtle roll/pitch
            if (floatingStructures != null && floatingStructures.Length > 0)
            {
                if (_floatingBasePos.Length != floatingStructures.Length)
                {
                    CacheFloatingBaselines();
                }
                for (int i = 0; i < floatingStructures.Length; i++)
                {
                    Transform tr = floatingStructures[i];
                    if (tr == null) continue;

                    float phase = elapsedSec * 1.35f + i * 1.73f;
                    float heave = Mathf.Sin(phase) * 0.075f + Mathf.Sin(phase * 0.61f + 0.8f) * 0.035f;
                    float pitchDeg = Mathf.Sin(phase * 0.88f + 0.4f) * 0.85f;
                    float rollDeg = Mathf.Cos(phase * 1.12f + i) * 1.15f;

                    Vector3 baseP = _floatingBasePos[i];
                    tr.SetPositionAndRotation(
                        new Vector3(baseP.x, baseP.y + heave, baseP.z),
                        _floatingBaseRot[i] * Quaternion.Euler(pitchDeg, 0f, rollDeg));
                }
            }

            // 4. Multi-tier 64-puff billowing waterfall vapor plume rising from the 38m ski-jump impact cauldron
            ApplyQualityAndDistanceVisibility(forceRefresh: false, out bool mistModeChanged);

            if (mistPuffs != null && mistPuffs.Length > 0)
            {
                Camera cam = ResolveActiveMainCamera();
                bool updateMist = true;
                if (cam != null)
                {
                    float distSq = (plungePoolOrigin - cam.transform.position).sqrMagnitude;
                    if (distSq > 960f * 960f)
                    {
                        updateMist = false;
                    }
                    else if (distSq > 460f * 460f && (Time.frameCount % 3) != 0)
                    {
                        updateMist = false;
                    }
                }

                if (updateMist || mistModeChanged)
                {
                    StepMistTransforms(elapsedSec);
                }
            }

            // 5. Slow horizon 3D cumulus cloud drift
            if (cloudRingRoot != null)
            {
                cloudRingRoot.Rotate(0f, 0.28f * dt, 0f, Space.World);
            }
        }

        private Camera ResolveActiveMainCamera()
        {
            if (_cachedMainCam != null && !_cachedMainCam.isActiveAndEnabled)
            {
                _cachedMainCam = null;
            }
            if (_cachedMainCam == null && (++_camLookupCounter & 15) == 1)
            {
                _cachedMainCam = Camera.main;
            }
            return _cachedMainCam;
        }

        private void ApplyQualityAndDistanceVisibility(bool forceRefresh, out bool mistModeChanged)
        {
            Camera cam = ResolveActiveMainCamera();
            bool hasCam = cam != null;
            Vector3 camPos = hasCam ? cam.transform.position : Vector3.zero;

            mistModeChanged = false;
            if (mistPuffs != null && mistPuffs.Length > 0)
            {
                bool useReducedMist = _isBalancedOrFast || (hasCam && (plungePoolOrigin - camPos).sqrMagnitude > (260.0f * 260.0f));
                int targetMode = useReducedMist ? 1 : 0;
                if (forceRefresh || targetMode != _mistActiveMode)
                {
                    _mistActiveMode = targetMode;
                    mistModeChanged = true;
                    for (int i = 0; i < mistPuffs.Length; i++)
                    {
                        Transform puff = mistPuffs[i];
                        if (puff == null) continue;
                        bool active = targetMode == 0 || (i % 3) == 1;
                        if (puff.gameObject.activeSelf != active)
                        {
                            puff.gameObject.SetActive(active);
                        }
                    }
                }
            }

            if (waterwheelRotors != null && waterwheelRotors.Length > 0)
            {
                if (_wheelRenderers.Length != waterwheelRotors.Length)
                {
                    CacheWaterwheelBaselines();
                }

                const float wheelShadowCullSq = 160.0f * 160.0f;
                for (int i = 0; i < waterwheelRotors.Length; i++)
                {
                    Transform wheel = waterwheelRotors[i];
                    if (wheel == null) continue;
                    bool wantShadowOff = _isBalancedOrFast && hasCam && (wheel.position - camPos).sqrMagnitude > wheelShadowCullSq;
                    if (forceRefresh || wantShadowOff != _wheelShadowDisabled[i])
                    {
                        _wheelShadowDisabled[i] = wantShadowOff;
                        MeshRenderer mr = _wheelRenderers[i];
                        if (mr != null)
                        {
                            mr.shadowCastingMode = wantShadowOff ? ShadowCastingMode.Off : _wheelOriginalShadowModes[i];
                        }
                    }
                }
            }
        }

        private void StepMistTransforms(float elapsedSec)
        {
            if (mistPuffs == null || mistPuffs.Length == 0)
            {
                return;
            }

            int count = mistPuffs.Length;
            float gateDrive = 0.72f + 0.42f * _smoothedGateOpening01;
            float flowVigor = Mathf.Clamp((0.45f + 0.55f * _smoothedRiverFlow) * gateDrive, 0.28f, 1.38f);
            float scaleMul = _mistActiveMode == 1 ? 1.30f : 1.0f;
            for (int i = 0; i < count; i++)
            {
                if (_mistActiveMode == 1 && (i % 3) != 1)
                {
                    continue;
                }
                Transform puff = mistPuffs[i];
                if (puff == null) continue;

                DamMasterpieceSynthesizer.EvaluateMasterPlumePuffTransform(
                    i,
                    count,
                    elapsedSec,
                    flowVigor,
                    plungePoolOrigin,
                    out Vector3 pPos,
                    out Quaternion pRot,
                    out Vector3 pScale);
                puff.SetPositionAndRotation(pPos, pRot);
                puff.localScale = pScale * scaleMul;
            }
        }

        private static float SmoothSign01(float x)
        {
            if (x <= 0f) return 0f;
            if (x >= 4.0f) return 1.0f;
            float e2 = Mathf.Exp(-2.0f * x);
            return (1.0f - e2) / (1.0f + e2);
        }
    }
}
