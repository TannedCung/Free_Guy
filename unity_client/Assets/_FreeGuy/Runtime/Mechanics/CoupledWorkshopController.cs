using System;
using System.Globalization;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Mechanics
{
    /// <summary>
    /// Zero-GC stateful inertial physics &amp; architectural [C] cutaway controller for Na Hang's coupled workshops:
    /// 1. Interactive Sluice Gate (0..1, default 0.85) -&gt; advected headrace flume delivery -&gt;
    ///    inertial overshot waterwheel angular velocity integration:
    ///      dOmega/dt = (tauFlow - damping * omega - tauLoad) / inertia,  theta += omega * dt
    ///    (NEVER theta = Time.time * speed!).
    /// 2. Exact tooth-ratio phase-locked wooden gear train (24T driver -&gt; 10T saw pinion, 16T bellows, 18T cam),
    ///    0.000m-pinned vertical slider-crank timber frame saw + ratchet log carriage feed,
    ///    pumping leather bellows -&gt; blackbody hearth &amp; billet incandescence, and
    ///    4-lobe cam-lift + ballistic gravity-drop trip-hammer with exact-frame anvil impact sparks.
    /// 3. Coupled EVN 3x114 MW Powerhouse Cutaway Roof Hatch + 3 spinning Francis Generator Spider Rotors
    ///    and DynamicSceneryAnimator riverside Cọn Nước waterwheels.
    /// </summary>
    public sealed class CoupledWorkshopController : MonoBehaviour
    {
        private static readonly int BaseColorPropId = Shader.PropertyToID("_BaseColor");

        // Calibrated physical inertia & torque constants (~3.6s natural coast-to-stop when sluice closes to 0%)
        private const float WheelInertiaKgM2 = 42.0f;
        private const float MaxHydraulicTorqueNm = 138.0f;
        private const float WheelViscousDamping = 34.5f;
        private const float BearingCoulombTorqueNm = 9.2f;
        private const float HammerMaxLiftRad = 0.42f;
        private const float HammerGravityAccRadS2 = 26.5f;
        private const float LogCarriageTravelM = 1.28f;

        private const float TurbineInertiaKgM2 = 68.0f;
        private const float MaxTurbineTorqueNm = 620.0f;
        private const float TurbineViscousDamping = 68.0f;

        private struct SparkParticle
        {
            public bool Active;
            public float Age;
            public float Lifetime;
            public Vector3 LocalPos;
            public Vector3 LocalVel;
        }

        [SerializeField] private TayWatermillForgeRig watermillRig = new TayWatermillForgeRig();
        [SerializeField] private PowerhouseCutawayRig powerhouseRig = new PowerhouseCutawayRig();
        [SerializeField] private DynamicSceneryAnimator dynamicSceneryAnimator = null;
        [SerializeField] [Range(0f, 1f)] private float initialSluiceOpening = 0.85f;
        [SerializeField] private bool initialCutawayOpen = false;

        // Actuators & smooth [C] cutaway state
        private float _sluiceOpeningTarget01 = 0.85f;
        private float _sluiceGateLift01 = 0.85f;
        private float _flumeFlowAtWheel01 = 0.85f;
        private float _cutawayTarget01;
        private float _cutawayAmount01;
        private bool _isCaptureUrl;

        // Inertial prime movers (rad/s & integrated radians)
        private float _wheelOmegaRadS;
        private float _wheelAngleRad;
        private float _turbineOmegaRadS;
        private float _turbineAngleRad;

        // Phase-locked gear train & downstream workshop states
        private float _mainShaftAngleRad;
        private float _sawPinionAngleRad;
        private float _bellowsShaftAngleRad;
        private float _camShaftAngleRad;

        private float _logCarriageAdvanceM = 0.16f;
        private float _sawdustIntensity01;
        private float _prevLeftBellowsComp = 1.0f;
        private float _prevRightBellowsComp = 0.0f;
        private float _bellowsAirflow01 = 0.64f;
        private float _hearthGlow01 = 0.75f;
        private float _billetGlow01 = 0.72f;
        private float _billetStrikeBoost;

        private float _hammerAngleRad;
        private float _hammerOmegaRadS;
        private int _hammerStrikeCount;
        private float _lastAnvilImpactVelocity;

        private float _elapsedSec;
        private bool _initialized;
        private bool _flumeJetActive = true;
        private bool _phShutterActive = true;
        private bool _millFrontPostsActive = true;
        private bool _millEastShutterActive = true;
        private Camera _cachedMainCam;
        private bool _isHeadlessMode;

        // Pre-allocated zero-GC buffers & MaterialPropertyBlocks
        private readonly SparkParticle[] _sparks = new SparkParticle[TayWatermillForgeSynthesizer.SparkPoolCount];
        private int _sparkCursor;
        private uint _sparkRngState = 0x51A7C39Du;
        private MaterialPropertyBlock _emberPropBlock;
        private MaterialPropertyBlock _billetPropBlock;
        private MaterialPropertyBlock _sparkPropBlock;

        // Public Properties for SimulationBridgeController, Audio Foley & FreeGuyRegionImporter
        public float SluiceOpening => _sluiceOpeningTarget01;
        public float SluiceGateLift01 => _sluiceGateLift01;
        public float FlumeFlow01 => _flumeFlowAtWheel01;
        public bool IsCutawayOpen => _cutawayTarget01 >= 0.5f;
        public float CutawayAmount01 => _cutawayAmount01;
        public float WheelOmegaRadS => _wheelOmegaRadS;
        public float WheelRpm => _wheelOmegaRadS * (60.0f / (Mathf.PI * 2.0f));
        public float TurbineOmegaRadS => _turbineOmegaRadS;
        public float TurbineRpm => _turbineOmegaRadS * (60.0f / (Mathf.PI * 2.0f));
        public float HearthGlow01 => _hearthGlow01;
        public int HammerStrikeCount => _hammerStrikeCount;
        public float LastAnvilImpactVelocity => _lastAnvilImpactVelocity;
        public bool IsHeadlessMode => _isHeadlessMode;

        public void ApplyHeadlessState(bool headless)
        {
            bool wasHeadless = _isHeadlessMode;
            _isHeadlessMode = headless;
            if (wasHeadless && !headless && _initialized)
            {
                ApplyVisualTransforms();
            }
        }

        public Vector3 SawmillFocusTarget =>
            watermillRig != null && watermillRig.RootObject != null
                ? watermillRig.RootObject.transform.TransformPoint(TayWatermillForgeSynthesizer.LocalSawmillFocusTarget)
                : TayWatermillForgeSynthesizer.DefaultMillWorldPosition
                  + TayWatermillForgeSynthesizer.DefaultMillWorldRotation * TayWatermillForgeSynthesizer.LocalSawmillFocusTarget;

        public Vector3 SawmillCloseUpCameraPos =>
            watermillRig != null && watermillRig.RootObject != null
                ? watermillRig.RootObject.transform.TransformPoint(TayWatermillForgeSynthesizer.LocalSawmillCloseUpCamPos)
                : TayWatermillForgeSynthesizer.DefaultMillWorldPosition
                  + TayWatermillForgeSynthesizer.DefaultMillWorldRotation * TayWatermillForgeSynthesizer.LocalSawmillCloseUpCamPos;

        public Vector3 BlacksmithAnvilWorldPos =>
            watermillRig != null && watermillRig.RootObject != null
                ? watermillRig.RootObject.transform.TransformPoint(TayWatermillForgeSynthesizer.LocalBlacksmithStandPos)
                : TayWatermillForgeSynthesizer.DefaultMillWorldPosition
                  + TayWatermillForgeSynthesizer.DefaultMillWorldRotation * TayWatermillForgeSynthesizer.LocalBlacksmithStandPos;

        public Vector3 PowerhouseFocusTarget =>
            powerhouseRig != null && powerhouseRig.RootObject != null
                ? powerhouseRig.RootObject.transform.TransformPoint(TayWatermillForgeSynthesizer.LocalPowerhouseFocusTarget)
                : new Vector3(-26.34f, 48.00f, 55.58f)
                  + Quaternion.Euler(0f, -162.8117f, 0f) * TayWatermillForgeSynthesizer.LocalPowerhouseFocusTarget;

        public Vector3 PowerhouseCloseUpCameraPos =>
            powerhouseRig != null && powerhouseRig.RootObject != null
                ? powerhouseRig.RootObject.transform.TransformPoint(TayWatermillForgeSynthesizer.LocalPowerhouseCloseUpCamPos)
                : new Vector3(-26.34f, 48.00f, 55.58f)
                  + Quaternion.Euler(0f, -162.8117f, 0f) * TayWatermillForgeSynthesizer.LocalPowerhouseCloseUpCamPos;

        public void BindRigs(
            TayWatermillForgeRig millRig,
            PowerhouseCutawayRig phRig,
            DynamicSceneryAnimator sceneryAnimator = null)
        {
            if (millRig != null) watermillRig = millRig;
            if (phRig != null) powerhouseRig = phRig;
            if (sceneryAnimator != null) dynamicSceneryAnimator = sceneryAnimator;
        }

        public void BindDynamicSceneryAnimator(DynamicSceneryAnimator sceneryAnimator)
        {
            dynamicSceneryAnimator = sceneryAnimator;
        }

        public void SetSluiceOpening(float ratio01)
        {
            EnsureInitialized();
            _sluiceOpeningTarget01 = Mathf.Clamp01(ratio01);
            if (_isCaptureUrl)
            {
                _sluiceGateLift01 = _sluiceOpeningTarget01;
                _flumeFlowAtWheel01 = _sluiceOpeningTarget01;
                if (_sluiceOpeningTarget01 <= 0.001f)
                {
                    _wheelOmegaRadS = 0f;
                    for (int i = 0; i < _sparks.Length; i++)
                    {
                        _sparks[i].Active = false;
                    }
                }
                ApplyVisualTransforms();
            }
            if (dynamicSceneryAnimator != null)
            {
                dynamicSceneryAnimator.SetRiverFlowFactor(_sluiceOpeningTarget01);
            }
        }

        public void SetCutawayOpen(bool open)
        {
            EnsureInitialized();
            _cutawayTarget01 = open ? 1.0f : 0.0f;
            if (_isCaptureUrl)
            {
                _cutawayAmount01 = _cutawayTarget01;
                ApplyVisualTransforms();
            }
        }

        public bool ToggleCutaway()
        {
            bool next = !IsCutawayOpen;
            SetCutawayOpen(next);
            return next;
        }

        private void Awake()
        {
            EnsureInitialized();
        }

        private void Start()
        {
            AutoResolveSceneBindingsIfMissing();
            ApplyVisualTransforms();
        }

        private void Update()
        {
            StepMechanics(Time.deltaTime);
        }

        /// <summary>
        /// Deterministic zero-GC kinematic &amp; rotational-inertia step (sub-stepped &lt;= 1/120s for exact cam-strike physics).
        /// </summary>
        public void StepMechanics(float rawDt)
        {
            EnsureInitialized();

            float totalDt = Mathf.Clamp(rawDt, 0f, 0.1f);
            _lastAnvilImpactVelocity = 0f;
            if (totalDt <= 0f)
            {
                return;
            }

            _elapsedSec += totalDt;

            int subSteps = Mathf.Clamp(Mathf.CeilToInt(totalDt * 120.0f), 1, 12);
            float subDt = totalDt / subSteps;
            for (int s = 0; s < subSteps; s++)
            {
                StepSubframePhysics(subDt);
            }

            if (_isHeadlessMode)
            {
                return;
            }

            StepParticles(totalDt);

            if (dynamicSceneryAnimator != null)
            {
                dynamicSceneryAnimator.SetRiverFlowFactor(_flumeFlowAtWheel01);
            }

            bool applyVisuals = true;
            if (!_isCaptureUrl && (Time.frameCount & 3) != 0)
            {
                if (_cachedMainCam == null && (Time.frameCount & 63) == 1)
                {
                    _cachedMainCam = Camera.main;
                }
                if (_cachedMainCam != null)
                {
                    Vector3 camPos = _cachedMainCam.transform.position;
                    float sawDistSq = (SawmillFocusTarget - camPos).sqrMagnitude;
                    float phDistSq = (PowerhouseFocusTarget - camPos).sqrMagnitude;
                    const float throttleDistSq = 220f * 220f;
                    if (sawDistSq > throttleDistSq && phDistSq > throttleDistSq)
                    {
                        applyVisuals = false;
                    }
                }
            }

            if (applyVisuals)
            {
                ApplyVisualTransforms();
            }
        }

        private void EnsureInitialized()
        {
            if (_initialized) return;
            _initialized = true;

            _emberPropBlock = new MaterialPropertyBlock();
            _billetPropBlock = new MaterialPropertyBlock();
            _sparkPropBlock = new MaterialPropertyBlock();

            _sluiceOpeningTarget01 = Mathf.Clamp01(initialSluiceOpening);
            _cutawayTarget01 = initialCutawayOpen ? 1.0f : 0.0f;

            ParseUrlBootOverrides();

            _sluiceGateLift01 = _sluiceOpeningTarget01;
            _flumeFlowAtWheel01 = _sluiceOpeningTarget01;
            _cutawayAmount01 = _cutawayTarget01;

            // Warm-start steady-state angular velocities & mid-flight parabolic anvil sparks when sluice > 0
            _wheelOmegaRadS = _sluiceOpeningTarget01 > 0.04f
                ? 2.48f * Mathf.Pow(_sluiceOpeningTarget01, 0.85f)
                : 0f;
            _wheelAngleRad = _sluiceOpeningTarget01 > 0.04f ? 0.56f : 0f;
            _turbineOmegaRadS = 7.8f * (0.48f + 0.52f * _sluiceOpeningTarget01);
            _hearthGlow01 = _sluiceOpeningTarget01 > 0.04f ? 0.18f + 0.76f * _sluiceOpeningTarget01 : 0.14f;
            _billetGlow01 = _hearthGlow01 * 0.94f;

            SyncGearAnglesFromMasterWheel();
            _prevLeftBellowsComp = 0.5f + 0.5f * Mathf.Cos(_bellowsShaftAngleRad);
            _prevRightBellowsComp = 0.5f - 0.5f * Mathf.Cos(_bellowsShaftAngleRad);

            if (_sluiceOpeningTarget01 > 0.04f && !_isHeadlessMode)
            {
                WarmStartParabolicAnvilSparks();
            }
        }

        private void WarmStartParabolicAnvilSparks()
        {
            SpawnAnvilSparkBurst(3.2f);
            for (int i = 0; i < _sparks.Length; i++)
            {
                float warmDt = 0.025f + (i / (float)_sparks.Length) * 0.24f;
                const int steps = 6;
                float sub = warmDt / steps;
                SparkParticle sp = _sparks[i];
                for (int s = 0; s < steps; s++)
                {
                    sp.Age += sub;
                    sp.LocalVel.y -= 9.8f * sub;
                    sp.LocalPos += sp.LocalVel * sub;
                    if (sp.LocalPos.y < TayWatermillForgeSynthesizer.FloorSurfaceY + 0.03f && sp.LocalVel.y < 0f)
                    {
                        sp.LocalPos.y = TayWatermillForgeSynthesizer.FloorSurfaceY + 0.03f;
                        sp.LocalVel.y = -sp.LocalVel.y * 0.32f;
                        sp.LocalVel.x *= 0.80f;
                        sp.LocalVel.z *= 0.80f;
                    }
                }
                _sparks[i] = sp;
            }
        }

        private void ParseUrlBootOverrides()
        {
            string url = Application.absoluteURL;
            if (string.IsNullOrEmpty(url)) return;

            if (url.IndexOf("capture=1", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                _isCaptureUrl = true;
            }
            if (url.IndexOf("cutaway=1", StringComparison.OrdinalIgnoreCase) >= 0 ||
                url.IndexOf("cutaway=true", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                _cutawayTarget01 = 1.0f;
            }
            else if (url.IndexOf("cutaway=0", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                _cutawayTarget01 = 0.0f;
            }

            int sluiceIdx = url.IndexOf("sluice=", StringComparison.OrdinalIgnoreCase);
            if (sluiceIdx >= 0)
            {
                int valStart = sluiceIdx + "sluice=".Length;
                int valEnd = url.IndexOf('&', valStart);
                string token = valEnd >= 0 ? url.Substring(valStart, valEnd - valStart) : url.Substring(valStart);
                if (float.TryParse(token, NumberStyles.Float, CultureInfo.InvariantCulture, out float parsedSluice))
                {
                    _sluiceOpeningTarget01 = parsedSluice > 1.001f
                        ? Mathf.Clamp01(parsedSluice * 0.01f)
                        : Mathf.Clamp01(parsedSluice);
                }
            }
        }

        private void AutoResolveSceneBindingsIfMissing()
        {
            if (dynamicSceneryAnimator == null)
            {
                dynamicSceneryAnimator = GetComponent<DynamicSceneryAnimator>();
                if (dynamicSceneryAnimator == null)
                {
                    dynamicSceneryAnimator = FindFirstObjectByType<DynamicSceneryAnimator>();
                }
            }

            if (watermillRig == null) watermillRig = new TayWatermillForgeRig();
            if (watermillRig.RootObject == null)
            {
                GameObject millRoot = GameObject.Find("Tay_Watermill_Sawmill_And_Forge");
                if (millRoot != null)
                {
                    Transform t = millRoot.transform;
                    watermillRig.RootObject = millRoot;
                    watermillRig.SluiceGateBlade = t.Find("SluiceGateBlade");
                    watermillRig.SluiceHandwheel = t.Find("SluiceHandwheel");
                    watermillRig.FlumeWaterSheet = t.Find("FlumeWaterSheet");
                    watermillRig.FlumePourJet = t.Find("FlumePourJet");
                    watermillRig.MillWheelRotor = t.Find("MillWheelRotor");
                    watermillRig.MainAxleShaft = t.Find("MainAxleShaft");
                    if (watermillRig.MainAxleShaft != null)
                    {
                        watermillRig.DriveGear = watermillRig.MainAxleShaft.Find("DriveGear");
                    }
                    watermillRig.SawPinionGear = t.Find("SawPinionGear");
                    watermillRig.BellowsPinionGear = t.Find("BellowsPinionGear");
                    watermillRig.ForgeCamShaftGear = t.Find("ForgeCamShaftGear");
                    watermillRig.SawCrankWheel = t.Find("SawCrankWheel");
                    watermillRig.SawPitmanRod = t.Find("SawPitmanRod");
                    watermillRig.SawFrameVertical = t.Find("SawFrameVertical");
                    watermillRig.SawLogCarriage = t.Find("SawLogCarriage");
                    watermillRig.SawRatchetWheel = t.Find("SawRatchetWheel");
                    watermillRig.SawFeedPawl = t.Find("SawFeedPawl");
                    watermillRig.HearthEmberCore = t.Find("HearthEmberCore");
                    if (watermillRig.HearthEmberCore != null)
                    {
                        watermillRig.HearthEmberRenderer = watermillRig.HearthEmberCore.GetComponent<MeshRenderer>();
                    }
                    Transform lightTr = t.Find("HearthPointLight");
                    if (lightTr != null) watermillRig.HearthPointLight = lightTr.GetComponent<Light>();
                    watermillRig.BellowsAccordion = t.Find("BellowsAccordion");
                    watermillRig.BellowsTopPlate = t.Find("BellowsTopPlate");
                    watermillRig.BellowsRightAccordion = t.Find("BellowsRightAccordion");
                    watermillRig.BellowsRightTopPlate = t.Find("BellowsRightTopPlate");
                    watermillRig.BellowsLeftPitmanRod = t.Find("BellowsLeftPitmanRod");
                    watermillRig.BellowsRightPitmanRod = t.Find("BellowsRightPitmanRod");
                    watermillRig.TripHammerArm = t.Find("TripHammerArm");
                    watermillRig.HotIronBillet = t.Find("HotIronBillet");
                    if (watermillRig.HotIronBillet != null)
                    {
                        watermillRig.HotIronBilletRenderer = watermillRig.HotIronBillet.GetComponent<MeshRenderer>();
                    }
                    watermillRig.CutawayRoofPanel = t.Find("CutawayRoofPanel");
                    watermillRig.CutawayShutterWest = t.Find("CutawayShutterWest");
                    watermillRig.CutawayShutterEast = t.Find("CutawayShutterEast");
                    watermillRig.CutawayFrontCenterPosts = t.Find("CutawayFrontCenterPosts");

                    if (watermillRig.ForgeSparks == null || watermillRig.ForgeSparks.Length != TayWatermillForgeSynthesizer.SparkPoolCount)
                    {
                        watermillRig.ForgeSparks = new Transform[TayWatermillForgeSynthesizer.SparkPoolCount];
                        watermillRig.ForgeSparkRenderers = new MeshRenderer[TayWatermillForgeSynthesizer.SparkPoolCount];
                        for (int i = 0; i < TayWatermillForgeSynthesizer.SparkPoolCount; i++)
                        {
                            Transform sp = t.Find($"ForgeSpark_{i}");
                            watermillRig.ForgeSparks[i] = sp;
                            if (sp != null)
                            {
                                watermillRig.ForgeSparkRenderers[i] = sp.GetComponent<MeshRenderer>();
                            }
                        }
                    }
                    if (watermillRig.SawdustPuffs == null || watermillRig.SawdustPuffs.Length != TayWatermillForgeSynthesizer.SawdustPuffCount)
                    {
                        watermillRig.SawdustPuffs = new Transform[TayWatermillForgeSynthesizer.SawdustPuffCount];
                        for (int i = 0; i < TayWatermillForgeSynthesizer.SawdustPuffCount; i++)
                        {
                            watermillRig.SawdustPuffs[i] = t.Find($"SawdustPuff_{i}");
                        }
                    }
                }
            }

            if (powerhouseRig == null) powerhouseRig = new PowerhouseCutawayRig();
            if (powerhouseRig.RootObject == null)
            {
                GameObject phRoot = GameObject.Find("EVN_Powerhouse_Cutaway_And_Rotors");
                if (phRoot != null)
                {
                    Transform pt = phRoot.transform;
                    powerhouseRig.RootObject = phRoot;
                    powerhouseRig.CutawayRoofHatch = pt.Find("PowerhouseCutawayRoofHatch");
                    powerhouseRig.CutawayLowerFrontShutter = pt.Find("PowerhouseCutawayFrontShutter");
                    powerhouseRig.FrancisRotors = new[]
                    {
                        pt.Find("PowerhouseRotor_0"),
                        pt.Find("PowerhouseRotor_1"),
                        pt.Find("PowerhouseRotor_2")
                    };
                }
            }
        }

        private void StepSubframePhysics(float dt)
        {
            // 1. Actuator & advected wooden headrace flume flow
            _sluiceGateLift01 = ExpDamp(_sluiceGateLift01, _sluiceOpeningTarget01, 6.2f, dt);
            float flumeRate = _sluiceGateLift01 >= _flumeFlowAtWheel01 ? 2.15f : 1.75f;
            _flumeFlowAtWheel01 = ExpDamp(_flumeFlowAtWheel01, _sluiceGateLift01, flumeRate, dt);
            if (_sluiceOpeningTarget01 <= 0.001f && _flumeFlowAtWheel01 < 0.002f)
            {
                _flumeFlowAtWheel01 = 0f;
            }

            _cutawayAmount01 = ExpDamp(_cutawayAmount01, _cutawayTarget01, 5.8f, dt);
            if (Mathf.Abs(_cutawayAmount01 - _cutawayTarget01) < 0.001f)
            {
                _cutawayAmount01 = _cutawayTarget01;
            }

            // 2. Inertial Waterwheel Angular Velocity Integration:
            //    dOmega/dt = (tauFlow - damping * omega - tauLoad) / inertia,  theta += omega * dt
            EvaluateCamLobeSupport(_camShaftAngleRad, out bool camEngagedBefore, out _);
            float camLiftLoad = (camEngagedBefore && _wheelOmegaRadS > 0.02f) ? 8.6f : 1.4f;
            float sawCutLoad = _wheelOmegaRadS > 0.02f
                ? 2.4f * Mathf.Max(0f, Mathf.Sin(_sawPinionAngleRad))
                : 0f;
            float coulombDrag = _wheelOmegaRadS > 1e-4f
                ? BearingCoulombTorqueNm * SmoothSign01(_wheelOmegaRadS / 0.08f)
                : 0f;

            float tauFlow = _flumeFlowAtWheel01 > 0f
                ? MaxHydraulicTorqueNm * Mathf.Pow(_flumeFlowAtWheel01, 1.15f)
                : 0f;
            float tauLoad = camLiftLoad + sawCutLoad + coulombDrag;
            float dOmegaDt = (tauFlow - WheelViscousDamping * _wheelOmegaRadS - tauLoad) / WheelInertiaKgM2;

            float nextOmega = Mathf.Max(0f, _wheelOmegaRadS + dOmegaDt * dt);
            if (_sluiceOpeningTarget01 < 0.005f && _flumeFlowAtWheel01 < 0.006f && nextOmega < 0.014f)
            {
                nextOmega = 0f;
            }
            _wheelOmegaRadS = nextOmega;
            _wheelAngleRad += _wheelOmegaRadS * dt;

            // 3. Inertial 3x114 MW Powerhouse Francis Turbine-Generator Rotors
            float hydroHeadFactor = 0.48f + 0.52f * _flumeFlowAtWheel01;
            float tauTurbine = MaxTurbineTorqueNm * hydroHeadFactor;
            float dTurbineOmega = (tauTurbine - TurbineViscousDamping * _turbineOmegaRadS) / TurbineInertiaKgM2;
            _turbineOmegaRadS = Mathf.Max(0f, _turbineOmegaRadS + dTurbineOmega * dt);
            _turbineAngleRad += _turbineOmegaRadS * dt;

            // 4. Exact Tooth-Ratio Gear Train, Ratchet Saw Feed & Bellows -> Hearth Thermal Reservoir
            SyncGearAnglesFromMasterWheel();

            float sawOmegaMag = (TayWatermillForgeSynthesizer.DriveGearTeeth / (float)TayWatermillForgeSynthesizer.SawPinionTeeth) * _wheelOmegaRadS;
            bool isCuttingDownstroke = _wheelOmegaRadS > 0.02f && Mathf.Sin(_sawPinionAngleRad) > 0.05f;
            if (isCuttingDownstroke)
            {
                float feedDelta = Mathf.Max(0f, Mathf.Sin(_sawPinionAngleRad)) * sawOmegaMag * dt * 0.015f;
                _logCarriageAdvanceM = (_logCarriageAdvanceM + feedDelta) % LogCarriageTravelM;
            }
            float targetDust = isCuttingDownstroke ? Mathf.Clamp01(sawOmegaMag / 4.8f) : 0f;
            _sawdustIntensity01 = ExpDamp(_sawdustIntensity01, targetDust, 9.0f, dt);

            // Double-acting 180°-opposed Twin Tatara Bellows -> continuous air blast into Hearth
            float leftComp = 0.5f + 0.5f * Mathf.Cos(_bellowsShaftAngleRad);
            float rightComp = 0.5f - 0.5f * Mathf.Cos(_bellowsShaftAngleRad);
            float invDt = 1.0f / Mathf.Max(1e-5f, dt);
            float dLeft = Mathf.Max(0f, (leftComp - _prevLeftBellowsComp) * invDt);
            float dRight = Mathf.Max(0f, (rightComp - _prevRightBellowsComp) * invDt);
            _prevLeftBellowsComp = leftComp;
            _prevRightBellowsComp = rightComp;
            float rawBlast = _wheelOmegaRadS > 0.005f ? Mathf.Clamp01((dLeft + dRight) * 0.52f) : 0f;
            _bellowsAirflow01 = ExpDamp(_bellowsAirflow01, rawBlast, 7.2f, dt);

            float targetHearth = Mathf.Clamp01(0.14f + _bellowsAirflow01 * 0.90f);
            float hearthRate = targetHearth > _hearthGlow01 ? 2.4f : 0.42f;
            _hearthGlow01 = ExpDamp(_hearthGlow01, targetHearth, hearthRate, dt);

            // 5. Discontinuous 4-Lobe Cam-Lift & Ballistic Gravity-Drop Trip-Hammer
            EvaluateCamLobeSupport(_camShaftAngleRad, out bool camEngagedAfter, out float camLiftRad);
            if (camEngagedAfter && camLiftRad >= _hammerAngleRad - 0.004f)
            {
                float prevAngle = _hammerAngleRad;
                _hammerAngleRad = camLiftRad;
                _hammerOmegaRadS = (camLiftRad - prevAngle) / Mathf.Max(1e-5f, dt);
            }
            else
            {
                _hammerOmegaRadS -= HammerGravityAccRadS2 * dt;
                float nextHammerAngle = _hammerAngleRad + _hammerOmegaRadS * dt;
                if (nextHammerAngle <= 0f)
                {
                    float downSpeed = -_hammerOmegaRadS;
                    _hammerAngleRad = 0f;
                    if (downSpeed > 0.55f)
                    {
                        if (downSpeed > _lastAnvilImpactVelocity)
                        {
                            _lastAnvilImpactVelocity = downSpeed;
                        }
                        _hammerStrikeCount++;
                        _billetStrikeBoost = Mathf.Min(0.32f, downSpeed * 0.09f);
                        SpawnAnvilSparkBurst(downSpeed);
                        _hammerOmegaRadS = downSpeed * 0.14f;
                    }
                    else
                    {
                        _hammerOmegaRadS = 0f;
                    }
                }
                else
                {
                    _hammerAngleRad = nextHammerAngle;
                }
            }

            _billetStrikeBoost = ExpDamp(_billetStrikeBoost, 0f, 5.5f, dt);
            _billetGlow01 = Mathf.Clamp01(_hearthGlow01 * 0.92f + _billetStrikeBoost);
        }

        private void SyncGearAnglesFromMasterWheel()
        {
            const float nDrive = TayWatermillForgeSynthesizer.DriveGearTeeth;
            const float nSaw   = TayWatermillForgeSynthesizer.SawPinionTeeth;
            const float nBel   = TayWatermillForgeSynthesizer.BellowsGearTeeth;
            const float nCam   = TayWatermillForgeSynthesizer.ForgeCamGearTeeth;

            _mainShaftAngleRad = _wheelAngleRad;
            _sawPinionAngleRad = -(nDrive / nSaw) * _wheelAngleRad + (Mathf.PI / nSaw);
            _bellowsShaftAngleRad = -(nDrive / nBel) * _wheelAngleRad + (Mathf.PI / nBel);
            _camShaftAngleRad = -(nDrive / nCam) * _wheelAngleRad + (Mathf.PI / nCam);
        }

        private static void EvaluateCamLobeSupport(float camShaftAngleRad, out bool engaged, out float liftRad)
        {
            const float sectorSpan = (Mathf.PI * 2.0f) / TayWatermillForgeSynthesizer.CamLobeCount;
            float mag = Mathf.Abs(camShaftAngleRad);
            float phase01 = (mag % sectorSpan) / sectorSpan;
            const float liftWindow = 0.44f;
            if (phase01 <= liftWindow)
            {
                float u = phase01 / liftWindow;
                float smoothQuartic = u * u * (2.0f - u * u);
                engaged = true;
                liftRad = smoothQuartic * HammerMaxLiftRad;
                return;
            }
            engaged = false;
            liftRad = 0f;
        }

        private void SpawnAnvilSparkBurst(float impactSpeed)
        {
            int count = _sparks.Length;
            if (count == 0) return;

            int burstCount = Mathf.Clamp(Mathf.RoundToInt(10f + impactSpeed * 2.4f), 10, count);
            float speedScale = 0.90f + Mathf.Min(1.55f, impactSpeed * 0.24f);
            for (int b = 0; b < burstCount; b++)
            {
                int idx = _sparkCursor;
                _sparkCursor = (_sparkCursor + 1) % count;

                // Bias azimuth slightly toward front/sides (+Z / ±X) so parabolic arcs shine clearly toward camera & anvil floor!
                float baseAz = (b / (float)burstCount) * Mathf.PI * 2.0f + (NextRand01() - 0.5f) * 0.42f;
                float hSpeed = (1.45f + NextRand01() * 2.35f) * speedScale;
                float vz = Mathf.Sin(baseAz) * hSpeed + 0.35f * speedScale;

                _sparks[idx] = new SparkParticle
                {
                    Active = true,
                    Age = 0f,
                    Lifetime = 0.44f + NextRand01() * 0.28f,
                    LocalPos = new Vector3(
                        TayWatermillForgeSynthesizer.HammerX + (NextRand01() - 0.5f) * 0.10f,
                        0.948f,
                        TayWatermillForgeSynthesizer.AnvilZ + (NextRand01() - 0.5f) * 0.08f),
                    LocalVel = new Vector3(
                        Mathf.Cos(baseAz) * hSpeed,
                        (1.05f + NextRand01() * 1.95f) * speedScale,
                        vz)
                };
            }
        }

        private void StepParticles(float dt)
        {
            for (int i = 0; i < _sparks.Length; i++)
            {
                if (!_sparks[i].Active) continue;
                SparkParticle sp = _sparks[i];
                sp.Age += dt;
                if (sp.Age >= sp.Lifetime)
                {
                    sp.Active = false;
                    _sparks[i] = sp;
                    continue;
                }

                sp.LocalVel.y -= 9.8f * dt;
                sp.LocalPos += sp.LocalVel * dt;
                if (sp.LocalPos.y < TayWatermillForgeSynthesizer.FloorSurfaceY + 0.03f && sp.LocalVel.y < 0f)
                {
                    sp.LocalPos.y = TayWatermillForgeSynthesizer.FloorSurfaceY + 0.03f;
                    sp.LocalVel.y = -sp.LocalVel.y * 0.30f;
                    sp.LocalVel.x *= 0.78f;
                    sp.LocalVel.z *= 0.78f;
                }
                _sparks[i] = sp;
            }
        }

        private void ApplyVisualTransforms()
        {
            // --- A. Tày Watermill Sawmill & Trip-Hammer Forge ---
            if (watermillRig != null)
            {
                if (watermillRig.SluiceGateBlade != null)
                {
                    watermillRig.SluiceGateBlade.localPosition = new Vector3(
                        TayWatermillForgeSynthesizer.WheelCenterX,
                        TayWatermillForgeSynthesizer.SluiceGateBaseY + _sluiceGateLift01 * 0.62f,
                        TayWatermillForgeSynthesizer.SluiceGateZ);
                }
                if (watermillRig.SluiceHandwheel != null)
                {
                    watermillRig.SluiceHandwheel.localRotation = Quaternion.Euler(_sluiceGateLift01 * 580.0f, 0f, 0f);
                }

                float flow = Mathf.Clamp01(_flumeFlowAtWheel01);
                if (watermillRig.FlumeWaterSheet != null)
                {
                    float sy = Mathf.Max(0.04f, flow);
                    watermillRig.FlumeWaterSheet.localScale = new Vector3(1.0f, sy, 1.0f);
                }
                if (watermillRig.FlumePourJet != null)
                {
                    bool showJet = flow > 0.015f;
                    if (showJet != _flumeJetActive)
                    {
                        _flumeJetActive = showJet;
                        watermillRig.FlumePourJet.gameObject.SetActive(showJet);
                    }
                    if (showJet)
                    {
                        float jetScale = 0.25f + 0.75f * flow;
                        watermillRig.FlumePourJet.localScale = new Vector3(1.0f, 1.0f, 1.0f);
                        // Subtle thickness pulse around wheel center X without shifting world X
                        float sx = 0.55f + 0.45f * jetScale;
                        watermillRig.FlumePourJet.localPosition = new Vector3(
                            TayWatermillForgeSynthesizer.WheelCenterX * (1.0f - sx),
                            0f,
                            0f);
                        watermillRig.FlumePourJet.localScale = new Vector3(sx, 1.0f, 1.0f);
                    }
                }

                // +X rotation moves top crown (+Y) toward +Z with the pouring flume jet!
                float wheelDeg = _wheelAngleRad * Mathf.Rad2Deg;
                float sawPinionDeg = _sawPinionAngleRad * Mathf.Rad2Deg;
                float bellowsDeg = _bellowsShaftAngleRad * Mathf.Rad2Deg;
                float camDeg = _camShaftAngleRad * Mathf.Rad2Deg;

                if (watermillRig.MillWheelRotor != null)
                {
                    watermillRig.MillWheelRotor.localRotation = Quaternion.Euler(wheelDeg, 0f, 0f);
                }
                if (watermillRig.MainAxleShaft != null)
                {
                    watermillRig.MainAxleShaft.localRotation = Quaternion.Euler(_mainShaftAngleRad * Mathf.Rad2Deg, 0f, 0f);
                }
                if (watermillRig.SawPinionGear != null)
                {
                    watermillRig.SawPinionGear.localRotation = Quaternion.Euler(sawPinionDeg, 0f, 0f);
                }
                if (watermillRig.BellowsPinionGear != null)
                {
                    watermillRig.BellowsPinionGear.localRotation = Quaternion.Euler(bellowsDeg, 0f, 0f);
                }
                if (watermillRig.ForgeCamShaftGear != null)
                {
                    watermillRig.ForgeCamShaftGear.localRotation = Quaternion.Euler(camDeg, 0f, 0f);
                }

                // Exact 0.000m-pinned Vertical Slider-Crank Frame Saw
                Quaternion crankRot = Quaternion.Euler(0f, 0f, -sawPinionDeg);
                if (watermillRig.SawCrankWheel != null)
                {
                    watermillRig.SawCrankWheel.localRotation = crankRot;
                }

                Vector3 crankCenter = new Vector3(
                    TayWatermillForgeSynthesizer.SawCrankX,
                    TayWatermillForgeSynthesizer.SawSubShaftY,
                    TayWatermillForgeSynthesizer.SawCrankZ);
                Vector3 crankPin = crankCenter + crankRot * new Vector3(0f, TayWatermillForgeSynthesizer.SawCrankRadiusM, 0f);
                float dxPin = TayWatermillForgeSynthesizer.SawCrankX - crankPin.x;
                float rodLen = TayWatermillForgeSynthesizer.SawRodLengthM;
                float rodVert = Mathf.Sqrt(Mathf.Max(1e-5f, rodLen * rodLen - dxPin * dxPin));
                Vector3 crossheadPin = new Vector3(
                    TayWatermillForgeSynthesizer.SawCrankX,
                    crankPin.y + rodVert,
                    TayWatermillForgeSynthesizer.SawCrankZ);

                if (watermillRig.SawPitmanRod != null)
                {
                    Vector3 rodDir = (crossheadPin - crankPin).normalized;
                    watermillRig.SawPitmanRod.SetLocalPositionAndRotation(
                        (crankPin + crossheadPin) * 0.5f,
                        Quaternion.FromToRotation(Vector3.up, rodDir));
                }
                if (watermillRig.SawFrameVertical != null)
                {
                    watermillRig.SawFrameVertical.localPosition = new Vector3(
                        0f,
                        crossheadPin.y,
                        TayWatermillForgeSynthesizer.SawBladeZ);
                }
                if (watermillRig.SawLogCarriage != null)
                {
                    watermillRig.SawLogCarriage.localPosition = new Vector3(
                        TayWatermillForgeSynthesizer.SawLogX,
                        TayWatermillForgeSynthesizer.LogCarriageRailTopY,
                        TayWatermillForgeSynthesizer.LogCarriageBaseZ + _logCarriageAdvanceM * 0.58f);
                }
                if (watermillRig.SawRatchetWheel != null)
                {
                    watermillRig.SawRatchetWheel.localRotation = Quaternion.Euler(-_logCarriageAdvanceM * 380.0f, 0f, 0f);
                }
                if (watermillRig.SawFeedPawl != null)
                {
                    float pawlRockDeg = _wheelOmegaRadS > 0.01f ? 9.5f * Mathf.Sin(_sawPinionAngleRad) : 0f;
                    watermillRig.SawFeedPawl.localRotation = Quaternion.Euler(pawlRockDeg, 0f, 0f);
                }

                // Sawdust puffs during active downstroke
                if (watermillRig.SawdustPuffs != null)
                {
                    int nDust = watermillRig.SawdustPuffs.Length;
                    for (int i = 0; i < nDust; i++)
                    {
                        Transform puff = watermillRig.SawdustPuffs[i];
                        if (puff == null) continue;
                        if (_sawdustIntensity01 <= 0.02f)
                        {
                            puff.localScale = Vector3.zero;
                            continue;
                        }
                        float u = (_elapsedSec * (2.1f + (i % 3) * 0.35f) + i / (float)nDust) % 1.0f;
                        float sx = ((i % 5) - 2) * 0.045f * u;
                        float sz = ((i % 3) - 1) * 0.055f * u + 0.04f;
                        puff.localPosition = new Vector3(
                            TayWatermillForgeSynthesizer.SawLogX + sx,
                            1.06f - u * u * 0.72f,
                            TayWatermillForgeSynthesizer.SawBladeZ + sz);
                        float scale = Mathf.Sin(u * Mathf.PI) * (0.55f + 0.85f * _sawdustIntensity01);
                        puff.localScale = new Vector3(scale, scale, scale);
                    }
                }

                // Twin 180°-Opposed Tatara Leather-and-Timber Bellows + Visible Reciprocating Crank Pitman Rods!
                float leftBelComp = 0.5f + 0.5f * Mathf.Cos(_bellowsShaftAngleRad);
                float rightBelComp = 0.5f - 0.5f * Mathf.Cos(_bellowsShaftAngleRad);

                Quaternion leftLeafRot = Quaternion.Euler(-16.5f + leftBelComp * 19.0f, 0f, 0f);
                Quaternion rightLeafRot = Quaternion.Euler(-16.5f + rightBelComp * 19.0f, 0f, 0f);

                if (watermillRig.BellowsAccordion != null)
                {
                    watermillRig.BellowsAccordion.localScale = new Vector3(1.0f, 1.04f - 0.56f * leftBelComp, 1.0f);
                }
                if (watermillRig.BellowsRightAccordion != null)
                {
                    watermillRig.BellowsRightAccordion.localScale = new Vector3(1.0f, 1.04f - 0.56f * rightBelComp, 1.0f);
                }
                if (watermillRig.BellowsTopPlate != null)
                {
                    watermillRig.BellowsTopPlate.localRotation = leftLeafRot;
                }
                if (watermillRig.BellowsRightTopPlate != null)
                {
                    watermillRig.BellowsRightTopPlate.localRotation = rightLeafRot;
                }

                Quaternion belShaftRot = Quaternion.Euler(bellowsDeg, 0f, 0f);
                Vector3 belShaftOrigin = new Vector3(
                    TayWatermillForgeSynthesizer.BellowsGearX,
                    TayWatermillForgeSynthesizer.BellowsSubShaftY,
                    TayWatermillForgeSynthesizer.MainShaftZ);
                Vector3 lugLocalOffset = new Vector3(
                    0f,
                    TayWatermillForgeSynthesizer.BellowsLugLocalY,
                    TayWatermillForgeSynthesizer.BellowsLugLocalZ);

                if (watermillRig.BellowsLeftPitmanRod != null)
                {
                    Vector3 leftCrankPin = belShaftOrigin + belShaftRot * new Vector3(
                        TayWatermillForgeSynthesizer.BellowsLeftX - TayWatermillForgeSynthesizer.BellowsGearX,
                        -TayWatermillForgeSynthesizer.BellowsCrankRadiusM,
                        0f);
                    Vector3 leftLug = new Vector3(
                        TayWatermillForgeSynthesizer.BellowsLeftX,
                        TayWatermillForgeSynthesizer.BellowsHingeY,
                        TayWatermillForgeSynthesizer.BellowsHingeZ) + leftLeafRot * lugLocalOffset;
                    AlignUnitPitmanRod(watermillRig.BellowsLeftPitmanRod, leftCrankPin, leftLug);
                }
                if (watermillRig.BellowsRightPitmanRod != null)
                {
                    Vector3 rightCrankPin = belShaftOrigin + belShaftRot * new Vector3(
                        TayWatermillForgeSynthesizer.BellowsRightX - TayWatermillForgeSynthesizer.BellowsGearX,
                        TayWatermillForgeSynthesizer.BellowsCrankRadiusM,
                        0f);
                    Vector3 rightLug = new Vector3(
                        TayWatermillForgeSynthesizer.BellowsRightX,
                        TayWatermillForgeSynthesizer.BellowsHingeY,
                        TayWatermillForgeSynthesizer.BellowsHingeZ) + rightLeafRot * lugLocalOffset;
                    AlignUnitPitmanRod(watermillRig.BellowsRightPitmanRod, rightCrankPin, rightLug);
                }

                float hGlow = Mathf.Clamp01(_hearthGlow01);
                if (watermillRig.HearthEmberRenderer != null)
                {
                    Color emberHdr = SampleBlackbodyHdrTint(hGlow, 0.55f + 1.95f * hGlow);
                    _emberPropBlock.SetColor(BaseColorPropId, emberHdr);
                    watermillRig.HearthEmberRenderer.SetPropertyBlock(_emberPropBlock);
                }
                if (watermillRig.HearthPointLight != null)
                {
                    float flicker = 0.96f + 0.04f * Mathf.Sin(_elapsedSec * 10.7f) * Mathf.Cos(_elapsedSec * 6.9f);
                    watermillRig.HearthPointLight.intensity = (0.35f + 3.10f * hGlow) * flicker;
                }

                // Cam-Drop Trip-Hammer (negative X Euler lifts +Z hammer head UPWARD above anvil!)
                if (watermillRig.TripHammerArm != null)
                {
                    watermillRig.TripHammerArm.localRotation = Quaternion.Euler(-_hammerAngleRad * Mathf.Rad2Deg, 0f, 0f);
                }
                if (watermillRig.HotIronBilletRenderer != null)
                {
                    float bGlow = Mathf.Clamp01(_billetGlow01);
                    Color billetHdr = SampleBlackbodyHdrTint(bGlow, 0.48f + 2.15f * bGlow);
                    _billetPropBlock.SetColor(BaseColorPropId, billetHdr);
                    watermillRig.HotIronBilletRenderer.SetPropertyBlock(_billetPropBlock);
                }

                // 16 Pre-Allocated Zero-GC Glowing Orange-Gold Parabolic Anvil Streak Sparks
                if (watermillRig.ForgeSparks != null)
                {
                    int nSparks = Mathf.Min(_sparks.Length, watermillRig.ForgeSparks.Length);
                    MeshRenderer[] sparkRends = watermillRig.ForgeSparkRenderers;
                    int nRends = sparkRends != null ? sparkRends.Length : 0;

                    for (int i = 0; i < nSparks; i++)
                    {
                        Transform spTr = watermillRig.ForgeSparks[i];
                        if (spTr == null) continue;
                        SparkParticle sp = _sparks[i];
                        if (!sp.Active)
                        {
                            spTr.localScale = Vector3.zero;
                            continue;
                        }
                        float life01 = Mathf.Clamp01(sp.Age / Mathf.Max(0.05f, sp.Lifetime));
                        float fade = 1.0f - life01 * 0.72f;
                        float speed = sp.LocalVel.magnitude;
                        Quaternion rot = speed > 1e-3f
                            ? Quaternion.FromToRotation(Vector3.up, sp.LocalVel / speed)
                            : Quaternion.identity;
                        spTr.SetLocalPositionAndRotation(sp.LocalPos, rot);
                        float stretch = Mathf.Min(2.4f, 0.75f + speed * 0.28f) * fade;
                        spTr.localScale = new Vector3(1.05f * fade, stretch, 1.05f * fade);

                        if (i < nRends && sparkRends[i] != null)
                        {
                            Color sparkHdr = SampleBlackbodyHdrTint(1.0f - life01 * 0.58f, 1.65f + 1.45f * (1.0f - life01));
                            _sparkPropBlock.SetColor(BaseColorPropId, sparkHdr);
                            sparkRends[i].SetPropertyBlock(_sparkPropBlock);
                        }
                    }
                }

                // Smooth [C] Cutaway Roof, Shutters & Retractable Front-Center Posts (100% unobstructed gear view!)
                float cut = Mathf.Clamp01(_cutawayAmount01);
                if (watermillRig.CutawayRoofPanel != null)
                {
                    watermillRig.CutawayRoofPanel.localRotation = Quaternion.Euler(-80.0f * cut, 0f, 0f);
                }
                if (watermillRig.CutawayShutterWest != null)
                {
                    watermillRig.CutawayShutterWest.localRotation = Quaternion.Euler(0f, -125.0f * cut, 0f);
                }
                if (watermillRig.CutawayShutterEast != null)
                {
                    bool showEastShutter = cut < 0.96f;
                    if (showEastShutter != _millEastShutterActive)
                    {
                        _millEastShutterActive = showEastShutter;
                        watermillRig.CutawayShutterEast.gameObject.SetActive(showEastShutter);
                    }
                    if (showEastShutter)
                    {
                        watermillRig.CutawayShutterEast.localRotation = Quaternion.Euler(104.0f * cut, 0f, 0f);
                    }
                }
                if (watermillRig.CutawayFrontCenterPosts != null)
                {
                    bool showPosts = cut < 0.96f;
                    if (showPosts != _millFrontPostsActive)
                    {
                        _millFrontPostsActive = showPosts;
                        watermillRig.CutawayFrontCenterPosts.gameObject.SetActive(showPosts);
                    }
                    if (showPosts)
                    {
                        float remain = Mathf.Max(0.02f, 1.0f - cut * 0.95f);
                        watermillRig.CutawayFrontCenterPosts.localRotation = Quaternion.Euler(102.0f * cut, 0f, 0f);
                        watermillRig.CutawayFrontCenterPosts.localScale = new Vector3(remain, remain, remain);
                    }
                }
            }

            // --- B. EVN 3x114 MW Powerhouse Cutaway Hatch & 3 Francis Spider Rotors ---
            if (powerhouseRig != null)
            {
                float cut = Mathf.Clamp01(_cutawayAmount01);
                if (powerhouseRig.CutawayRoofHatch != null)
                {
                    powerhouseRig.CutawayRoofHatch.localRotation = Quaternion.Euler(-76.0f * cut, 0f, 0f);
                }
                if (powerhouseRig.CutawayLowerFrontShutter != null)
                {
                    bool showShutter = cut < 0.985f;
                    if (showShutter != _phShutterActive)
                    {
                        _phShutterActive = showShutter;
                        powerhouseRig.CutawayLowerFrontShutter.gameObject.SetActive(showShutter);
                    }
                    if (showShutter)
                    {
                        float remain = Mathf.Max(0.01f, 1.0f - cut);
                        powerhouseRig.CutawayLowerFrontShutter.localPosition = new Vector3(
                            5.5f,
                            3.2f + 16.0f * remain,
                            14.6f);
                        powerhouseRig.CutawayLowerFrontShutter.localScale = new Vector3(1.0f, remain, 1.0f);
                    }
                }

                if (powerhouseRig.FrancisRotors != null)
                {
                    float turbineDeg = _turbineAngleRad * Mathf.Rad2Deg;
                    for (int i = 0; i < powerhouseRig.FrancisRotors.Length; i++)
                    {
                        Transform rotor = powerhouseRig.FrancisRotors[i];
                        if (rotor != null)
                        {
                            rotor.localRotation = Quaternion.Euler(0f, turbineDeg + i * 120.0f, 0f);
                        }
                    }
                }
            }
        }

        private static void AlignUnitPitmanRod(Transform rodTr, Vector3 pA, Vector3 pB)
        {
            Vector3 delta = pB - pA;
            float len = delta.magnitude;
            if (len <= 1e-4f) return;

            rodTr.SetLocalPositionAndRotation(
                (pA + pB) * 0.5f,
                Quaternion.FromToRotation(Vector3.up, delta / len));
            rodTr.localScale = new Vector3(1.0f, len, 1.0f);
        }

        private static Color SampleBlackbodyHdrTint(float glow01, float hdrGain)
        {
            Color coldUmber = new Color(0.36f, 0.12f, 0.07f, 1.0f);
            Color vermilion = new Color(0.94f, 0.36f, 0.10f, 1.0f);
            Color marigold  = new Color(1.00f, 0.86f, 0.46f, 1.0f);

            Color basePigment = glow01 < 0.5f
                ? Color.Lerp(coldUmber, vermilion, glow01 * 2.0f)
                : Color.Lerp(vermilion, marigold, (glow01 - 0.5f) * 2.0f);
            return new Color(
                basePigment.r * hdrGain,
                basePigment.g * hdrGain,
                basePigment.b * hdrGain,
                1.0f);
        }

        private uint NextXorShift()
        {
            uint x = _sparkRngState;
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            _sparkRngState = x != 0 ? x : 0x51A7C39Du;
            return _sparkRngState;
        }

        private float NextRand01()
        {
            return (NextXorShift() & 0x00FFFFFFu) / 16777216.0f;
        }

        private static float ExpDamp(float current, float target, float rate, float dt)
        {
            return current + (target - current) * (1.0f - Mathf.Exp(-rate * dt));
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
