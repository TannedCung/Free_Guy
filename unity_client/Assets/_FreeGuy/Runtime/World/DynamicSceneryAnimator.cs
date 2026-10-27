using System;
using UnityEngine;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-GC runtime animator for Na Hang's coupled ambient world mechanics:
    /// 1. Inertial Tày bamboo waterwheels (Cọn Nước) driven by Sông Gâm current via stateful torque integration:
    ///    dOmega/dt = (tauFlow - damping * omega - tauLoad) / inertia, theta += omega * dt (NEVER Time.time * speed!)
    /// 2. Multi-harmonic wave heave &amp; gentle roll on floating fish-cage villages &amp; moored Hào Nam cruisers
    /// 3. Billowing plunge-pool Ghibli mist puffs rising from the ski-jump flip-bucket splashdown
    /// 4. Majestic drifting 3D Kazuo Oga cumulus cloud ring
    /// </summary>
    public sealed class DynamicSceneryAnimator : MonoBehaviour
    {
        private const float WheelInertiaKgM2 = 54.0f;
        private const float MaxRiverTorqueNm = 26.5f;
        private const float WheelViscousDamping = 58.0f;
        private const float BucketLiftLoadTorqueNm = 2.6f;
        private const float BearingFrictionTorqueNm = 1.8f;

        [SerializeField] private Transform[] waterwheelRotors = Array.Empty<Transform>();
        [SerializeField] private Transform[] floatingStructures = Array.Empty<Transform>();
        [SerializeField] private Transform[] mistPuffs = Array.Empty<Transform>();
        [SerializeField] private Transform cloudRingRoot = null;
        [SerializeField] private Vector3 plungePoolOrigin = new Vector3(-182.0f, 43.2f, 22.0f);

        private Quaternion[] _wheelBaseLocalRot = Array.Empty<Quaternion>();
        private Vector3[] _floatingBasePos = Array.Empty<Vector3>();
        private Quaternion[] _floatingBaseRot = Array.Empty<Quaternion>();

        // Stateful rotational kinematics (rad/s & integrated angle in radians; warm-started at ~3.6 RPM = 0.377 rad/s)
        private float _wheelOmegaRadS = 0.377f;
        private float _wheelAngleRad;
        private float _flowFactor = 0.85f;
        private float _smoothedRiverFlow = 0.85f;

        public float RiverFlowFactor => _flowFactor;
        public float WaterwheelOmegaRadS => _wheelOmegaRadS;
        public float WaterwheelRpm => _wheelOmegaRadS * (60.0f / (Mathf.PI * 2.0f));
        public float WaterwheelAngleRad => _wheelAngleRad;

        public void SetRiverFlowFactor(float factor)
        {
            _flowFactor = Mathf.Clamp(factor, 0f, 2f);
        }

        private void Start()
        {
            CacheWaterwheelBaselines();
            CacheFloatingBaselines();
        }

        private void CacheWaterwheelBaselines()
        {
            if (waterwheelRotors == null || waterwheelRotors.Length == 0)
            {
                _wheelBaseLocalRot = Array.Empty<Quaternion>();
                return;
            }

            int n = waterwheelRotors.Length;
            _wheelBaseLocalRot = new Quaternion[n];
            for (int i = 0; i < n; i++)
            {
                Transform tr = waterwheelRotors[i];
                _wheelBaseLocalRot[i] = tr != null ? tr.localRotation : Quaternion.identity;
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
        /// Advances all inertial waterwheels, floating coves, spillway mist &amp; cumulus drift with zero GC allocations.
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

            // 2. Floating cove & moored tour cruiser gentle wave heave + subtle roll/pitch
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

            // 3. Plunge-pool billowing spray & mist plume drifting down the tailrace gorge
            if (mistPuffs != null)
            {
                bool updateMist = true;
                Camera cam = Camera.main;
                if (cam != null)
                {
                    float distSq = (plungePoolOrigin - cam.transform.position).sqrMagnitude;
                    if (distSq > 440f * 440f)
                    {
                        updateMist = false;
                    }
                    else if (distSq > 220f * 220f && (Time.frameCount % 3) != 0)
                    {
                        updateMist = false;
                    }
                }

                if (updateMist)
                {
                    int count = mistPuffs.Length;
                    for (int i = 0; i < count; i++)
                    {
                        Transform puff = mistPuffs[i];
                        if (puff == null) continue;

                        float life = (elapsedSec * 0.24f + i / (float)Mathf.Max(1, count)) % 1.0f;
                        float spreadAngle = i * 2.399963f; // Golden-angle spiral
                        float rad = 3.2f + life * 11.5f;
                        float x = plungePoolOrigin.x + Mathf.Cos(spreadAngle) * rad - life * 6.0f;
                        float z = plungePoolOrigin.z + Mathf.Sin(spreadAngle) * rad - life * 14.0f;
                        float y = plungePoolOrigin.y + 0.6f + life * 14.0f;

                        float envelope = Mathf.Sin(life * Mathf.PI);
                        float sx = Mathf.Max(0.06f, envelope * (0.85f + (i % 4) * 0.18f));
                        float sy = sx * 0.72f;
                        puff.position = new Vector3(x, y, z);
                        puff.localScale = new Vector3(sx, sy, sx);
                    }
                }
            }

            // 4. Slow horizon 3D cumulus cloud drift
            if (cloudRingRoot != null)
            {
                cloudRingRoot.Rotate(0f, 0.28f * dt, 0f, Space.World);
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
