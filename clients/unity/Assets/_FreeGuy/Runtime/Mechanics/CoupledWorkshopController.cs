using System;
using System.Globalization;
using FreeGuy.World;
using UnityEngine;
using UnityEngine.Rendering;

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
    /// 3. Coupled EVN 3x114 MW Powerhouse Cutaway Roof Hatch + Clerestory + Shutter + 3 spinning Francis Rotors
    ///    and DynamicSceneryAnimator riverside Cọn Nước waterwheels, rendered cleanly via SRP-Batcher material pools.
    /// </summary>
    public sealed class CoupledWorkshopController : MonoBehaviour
    {
        private static readonly int BaseColorPropId = Shader.PropertyToID("_BaseColor");
        private static readonly int EmissiveWarmthPropId = Shader.PropertyToID("_EmissiveWindowWarmth");

        private const int IncandescenceLevels = 12;
        private const int SparkFadeLevels = 8;
        private const int WheelSplashPoolCount = 24;

        // Default calibrated physics constants synchronized with Resources/coupled_mechanics.json
        private float _wheelInertiaKgM2 = 42.0f;
        private float _maxHydraulicTorqueNm = 136.0f;
        private float _wheelViscousDamping = 34.5f;
        private float _bearingCoulombTorqueNm = 9.5f;
        private float _hammerMaxLiftRad = 0.42f;
        private float _hammerGravityAccRadS2 = 26.5f;
        private float _logCarriageTravelM = 1.35f;

        private float _turbineInertiaKgM2 = 68.0f;
        private float _maxTurbineTorqueNm = 620.0f;
        private float _turbineViscousDamping = 68.0f;

        [Serializable]
        private sealed class CoupledMechanicsPhysicsDto
        {
            public float wheelInertiaKgM2 = 42.0f;
            public float wheelViscousDamping = 34.5f;
            public float maxHydraulicTorqueNm = 136.0f;
            public float bearingCoulombTorqueNm = 9.5f;
            public float turbineInertiaKgM2 = 68.0f;
            public float maxTurbineTorqueNm = 620.0f;
            public float turbineViscousDamping = 68.0f;
            public float logCarriageTravelM = 1.35f;
            public float hammerMaxLiftRad = 0.42f;
            public float hammerGravityAccRadS2 = 26.5f;
        }

        [Serializable]
        private sealed class CoupledMechanicsManifestDto
        {
            public CoupledMechanicsPhysicsDto physics;
        }

        private struct SparkParticle
        {
            public bool Active;
            public byte BounceCount;
            public float Age;
            public float Lifetime;
            public Vector3 LocalPos;
            public Vector3 LocalVel;
        }

        private struct WheelSplashDroplet
        {
            public bool Active;
            public float Age;
            public float Lifetime;
            public float Scale;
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
        private bool _powerhouseInteriorVisible = true;
        private bool _watermillDetailVisible = true;
        private Transform _phBridgeCraneRoot;
        private Transform _phWave5MicroDetails;
        private bool _phWave5MicroSeparate;
        private Transform _millWave5MicroDetails;
        private Camera _cachedMainCam;
        private int _camLookupCounter;
        private bool _isHeadlessMode;

        // Cached glTFast (-X) rest local transforms from bound hierarchy nodes
        private Vector3 _sluiceRestPos = new Vector3(-TayWatermillForgeSynthesizer.WheelCenterX, TayWatermillForgeSynthesizer.SluiceGateBaseY + 0.527f, TayWatermillForgeSynthesizer.SluiceGateZ);
        private Vector3 _flumePourJetRestPos = Vector3.zero;
        private float _flumePourJetPivotCenterX = -TayWatermillForgeSynthesizer.WheelCenterX;
        private Vector3 _sawCrankWheelRestPos = new Vector3(-TayWatermillForgeSynthesizer.SawCrankX, TayWatermillForgeSynthesizer.SawSubShaftY, TayWatermillForgeSynthesizer.SawCrankZ);
        private Vector3 _sawFrameRestPos = new Vector3(0f, TayWatermillForgeSynthesizer.SawSubShaftY + TayWatermillForgeSynthesizer.SawCrankRadiusM + TayWatermillForgeSynthesizer.SawRodLengthM, TayWatermillForgeSynthesizer.SawBladeZ);
        private Vector3 _sawLogCarriageRestPos = new Vector3(-TayWatermillForgeSynthesizer.SawLogX, TayWatermillForgeSynthesizer.LogCarriageRailTopY, TayWatermillForgeSynthesizer.LogCarriageBaseZ);
        private Vector2 _sawdustOriginXZ = new Vector2(-TayWatermillForgeSynthesizer.SawLogX, TayWatermillForgeSynthesizer.SawBladeZ);
        private Vector3 _bellowsSubShaftRestPos = new Vector3(-TayWatermillForgeSynthesizer.BellowsGearX, TayWatermillForgeSynthesizer.BellowsSubShaftY, TayWatermillForgeSynthesizer.MainShaftZ);
        private Vector3 _bellowsLeftLeafRestPos = new Vector3(-TayWatermillForgeSynthesizer.BellowsLeftX, TayWatermillForgeSynthesizer.BellowsHingeY, TayWatermillForgeSynthesizer.BellowsHingeZ);
        private Vector3 _bellowsRightLeafRestPos = new Vector3(-TayWatermillForgeSynthesizer.BellowsRightX, TayWatermillForgeSynthesizer.BellowsHingeY, TayWatermillForgeSynthesizer.BellowsHingeZ);
        private Vector3 _hotIronBilletRestPos = new Vector3(-TayWatermillForgeSynthesizer.HammerX, 0.948f, TayWatermillForgeSynthesizer.AnvilZ);
        private Vector3 _wheelCenterLocalPos = new Vector3(-TayWatermillForgeSynthesizer.WheelCenterX, TayWatermillForgeSynthesizer.MainShaftY, TayWatermillForgeSynthesizer.MainShaftZ);
        private float _cutawayShutterWestSign = 1.0f;
        private Vector3 _phShutterRestPos = new Vector3(5.5f, 19.2f, 14.6f);

        // Pre-allocated zero-GC buffers & URP SRP-Batcher quantized material pools (zero MaterialPropertyBlock)
        private readonly SparkParticle[] _sparks = new SparkParticle[TayWatermillForgeSynthesizer.SparkPoolCount];
        private readonly WheelSplashDroplet[] _wheelSplashes = new WheelSplashDroplet[WheelSplashPoolCount];
        private readonly Matrix4x4[] _wheelSplashMatrices = new Matrix4x4[WheelSplashPoolCount];
        private int _sparkCursor;
        private int _wheelSplashCursor;
        private float _wheelSplashSpawnAccum;
        private int _activeWheelSplashCount;
        private uint _sparkRngState = 0x51A7C39Du;

        private bool _materialPoolsPrepared;
        private bool _wheelSplashAssetsPrepared;
        private Mesh _wheelSplashMesh;
        private Material _wheelSplashMaterial;
        private Material[] _emberMaterials;
        private Material[] _billetMaterials;
        private Material[] _sparkMaterials;
        private int _lastEmberMatIdx = -1;
        private int _lastBilletMatIdx = -1;
        private readonly int[] _lastSparkMatIdx = new int[TayWatermillForgeSynthesizer.SparkPoolCount];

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
        public float BellowsAirflow01 => _bellowsAirflow01;
        public float HearthGlow01 => _hearthGlow01;
        public int HammerStrikeCount => _hammerStrikeCount;
        public float LastAnvilImpactVelocity => _lastAnvilImpactVelocity;
        public int ActiveWheelSplashCount => _activeWheelSplashCount;
        public bool IsHeadlessMode => _isHeadlessMode;

        public void ApplyHeadlessState(bool headless)
        {
            bool wasHeadless = _isHeadlessMode;
            _isHeadlessMode = headless;
            if (headless)
            {
                SetWatermillDetailVisible(true);
            }
            else if (wasHeadless && _initialized)
            {
                _cachedMainCam = Camera.main;
                PrepareMaterialPoolsIfNeeded();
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
            watermillRig != null && watermillRig.BlacksmithStandSocket != null
                ? watermillRig.BlacksmithStandSocket.position
                : (watermillRig != null && watermillRig.RootObject != null
                    ? watermillRig.RootObject.transform.TransformPoint(TayWatermillForgeSynthesizer.LocalBlacksmithStandPos)
                    : TayWatermillForgeSynthesizer.DefaultMillWorldPosition
                      + TayWatermillForgeSynthesizer.DefaultMillWorldRotation * TayWatermillForgeSynthesizer.LocalBlacksmithStandPos);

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
            CacheBoundRestTransforms();
            PrepareMaterialPoolsIfNeeded();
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
                    ClearWheelSplashPool();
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
            _cachedMainCam = Camera.main;
            AutoResolveSceneBindingsIfMissing();
            CacheBoundRestTransforms();
            PrepareMaterialPoolsIfNeeded();
            ApplyVisualTransforms();
        }

        private void Update()
        {
            StepMechanics(Time.deltaTime);
        }

        private void OnDestroy()
        {
            DestroyMaterialPool(ref _emberMaterials);
            DestroyMaterialPool(ref _billetMaterials);
            DestroyMaterialPool(ref _sparkMaterials);
            if (_wheelSplashMesh != null)
            {
                if (Application.isPlaying) Destroy(_wheelSplashMesh);
                else DestroyImmediate(_wheelSplashMesh);
                _wheelSplashMesh = null;
            }
            if (_wheelSplashMaterial != null)
            {
                if (Application.isPlaying) Destroy(_wheelSplashMaterial);
                else DestroyImmediate(_wheelSplashMaterial);
                _wheelSplashMaterial = null;
            }
            _materialPoolsPrepared = false;
            _wheelSplashAssetsPrepared = false;
        }

        private static void DestroyMaterialPool(ref Material[] pool)
        {
            if (pool == null) return;
            for (int i = 0; i < pool.Length; i++)
            {
                Material m = pool[i];
                if (m != null)
                {
                    if (Application.isPlaying)
                    {
                        Destroy(m);
                    }
                    else
                    {
                        DestroyImmediate(m);
                    }
                    pool[i] = null;
                }
            }
            pool = null;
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
            if (!_isCaptureUrl
                && Mathf.Abs(_cutawayAmount01 - _cutawayTarget01) <= 0.001f
                && (Time.frameCount & 3) != 0)
            {
                Camera cam = ResolveActiveMainCamera();
                if (cam != null)
                {
                    Vector3 camPos = cam.transform.position;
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

            if (_watermillDetailVisible && _activeWheelSplashCount > 0)
            {
                RenderWheelSplashDroplets();
            }
        }

        private void EnsureInitialized()
        {
            if (_initialized) return;
            _initialized = true;

            LoadPhysicsSpecFromResources();

            for (int i = 0; i < _lastSparkMatIdx.Length; i++)
            {
                _lastSparkMatIdx[i] = -1;
            }

            _sluiceOpeningTarget01 = Mathf.Clamp01(initialSluiceOpening);
            _cutawayTarget01 = initialCutawayOpen ? 1.0f : 0.0f;

            ParseUrlBootOverrides();
            CacheBoundRestTransforms();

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

            if (_sluiceOpeningTarget01 > 0.04f)
            {
                WarmStartParabolicAnvilSparks();
            }
        }

        private void LoadPhysicsSpecFromResources()
        {
            TextAsset jsonAsset = Resources.Load<TextAsset>("coupled_mechanics");
            if (jsonAsset == null || string.IsNullOrEmpty(jsonAsset.text))
            {
                return;
            }
            CoupledMechanicsManifestDto dto = JsonUtility.FromJson<CoupledMechanicsManifestDto>(jsonAsset.text);
            if (dto == null || dto.physics == null)
            {
                return;
            }
            CoupledMechanicsPhysicsDto p = dto.physics;
            if (p.wheelInertiaKgM2 > 0.1f) _wheelInertiaKgM2 = p.wheelInertiaKgM2;
            if (p.maxHydraulicTorqueNm > 0.1f) _maxHydraulicTorqueNm = p.maxHydraulicTorqueNm;
            if (p.wheelViscousDamping > 0.1f) _wheelViscousDamping = p.wheelViscousDamping;
            if (p.bearingCoulombTorqueNm >= 0f) _bearingCoulombTorqueNm = p.bearingCoulombTorqueNm;
            if (p.turbineInertiaKgM2 > 0.1f) _turbineInertiaKgM2 = p.turbineInertiaKgM2;
            if (p.maxTurbineTorqueNm > 0.1f) _maxTurbineTorqueNm = p.maxTurbineTorqueNm;
            if (p.turbineViscousDamping > 0.1f) _turbineViscousDamping = p.turbineViscousDamping;
            if (p.logCarriageTravelM > 0.1f) _logCarriageTravelM = p.logCarriageTravelM;
            if (p.hammerMaxLiftRad > 0.05f) _hammerMaxLiftRad = p.hammerMaxLiftRad;
            if (p.hammerGravityAccRadS2 > 0.5f) _hammerGravityAccRadS2 = p.hammerGravityAccRadS2;
        }

        private void PrepareMaterialPoolsIfNeeded()
        {
            if (_isHeadlessMode)
            {
                return;
            }

            PrepareWheelSplashAssetsIfNeeded();

            if (_materialPoolsPrepared)
            {
                return;
            }

            bool anyRenderer = (watermillRig != null &&
                (watermillRig.HearthEmberRenderer != null
                 || watermillRig.HotIronBilletRenderer != null
                 || (watermillRig.ForgeSparkRenderers != null && watermillRig.ForgeSparkRenderers.Length > 0)));
            if (!anyRenderer)
            {
                return;
            }

            _materialPoolsPrepared = true;
            if (watermillRig.HearthEmberRenderer != null)
            {
                watermillRig.HearthEmberRenderer.SetPropertyBlock(null);
                _emberMaterials = BuildIncandescenceMaterialPool(
                    watermillRig.HearthEmberRenderer.sharedMaterial,
                    IncandescenceLevels,
                    0.55f,
                    2.45f,
                    "Mat_HearthEmber_Level");
            }
            if (watermillRig.HotIronBilletRenderer != null)
            {
                watermillRig.HotIronBilletRenderer.SetPropertyBlock(null);
                _billetMaterials = BuildIncandescenceMaterialPool(
                    watermillRig.HotIronBilletRenderer.sharedMaterial,
                    IncandescenceLevels,
                    0.48f,
                    2.60f,
                    "Mat_HotBillet_Level");
            }
            if (watermillRig.ForgeSparkRenderers != null && watermillRig.ForgeSparkRenderers.Length > 0)
            {
                Material sparkBase = null;
                for (int i = 0; i < watermillRig.ForgeSparkRenderers.Length; i++)
                {
                    MeshRenderer sr = watermillRig.ForgeSparkRenderers[i];
                    if (sr != null)
                    {
                        sr.SetPropertyBlock(null);
                        if (sparkBase == null) sparkBase = sr.sharedMaterial;
                    }
                }
                if (sparkBase != null)
                {
                    _sparkMaterials = BuildIncandescenceMaterialPool(
                        sparkBase,
                        SparkFadeLevels,
                        1.15f,
                        3.25f,
                        "Mat_ForgeSpark_Level");
                }
            }
        }

        private void PrepareWheelSplashAssetsIfNeeded()
        {
            if (_wheelSplashAssetsPrepared || _isHeadlessMode)
            {
                return;
            }
            _wheelSplashAssetsPrepared = true;

            if (_wheelSplashMesh == null)
            {
                _wheelSplashMesh = BuildWheelSplashDropletMesh();
            }
            if (_wheelSplashMaterial == null)
            {
                Shader sh = Shader.Find("FreeGuy/GhibliVfxBillboards");
                bool usingVfxShader = sh != null;
                if (!usingVfxShader)
                {
                    sh = Shader.Find("FreeGuy/GhibliFoliageInstanced")
                        ?? Shader.Find("FreeGuy/GhibliGouacheLit")
                        ?? Shader.Find("Universal Render Pipeline/Lit");
                }
                if (sh != null)
                {
                    _wheelSplashMaterial = new Material(sh)
                    {
                        name = "Mat_WaterwheelSplashDroplets",
                        enableInstancing = true
                    };
                    if (usingVfxShader)
                    {
                        if (_wheelSplashMaterial.HasProperty("_VfxMode")) _wheelSplashMaterial.SetFloat("_VfxMode", 4.0f);
                        if (_wheelSplashMaterial.HasProperty("_SrcBlend")) _wheelSplashMaterial.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
                        if (_wheelSplashMaterial.HasProperty("_DstBlend")) _wheelSplashMaterial.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
                        if (_wheelSplashMaterial.HasProperty(BaseColorPropId)) _wheelSplashMaterial.SetColor(BaseColorPropId, new Color(0.86f, 0.97f, 0.97f, 0.82f));
                    }
                    else
                    {
                        if (_wheelSplashMaterial.HasProperty("_UseVertexColorAlbedo")) _wheelSplashMaterial.SetFloat("_UseVertexColorAlbedo", 1.0f);
                        if (_wheelSplashMaterial.HasProperty("_SwayAmplitude")) _wheelSplashMaterial.SetFloat("_SwayAmplitude", 0.0f);
                        if (_wheelSplashMaterial.HasProperty("_CastShadowFlag")) _wheelSplashMaterial.SetFloat("_CastShadowFlag", 0.0f);
                        if (_wheelSplashMaterial.HasProperty(BaseColorPropId)) _wheelSplashMaterial.SetColor(BaseColorPropId, new Color(0.90f, 0.98f, 0.98f, 1.0f));
                    }
                }
            }
        }

        private static Mesh BuildWheelSplashDropletMesh()
        {
            GhibliMeshBuilder b = new GhibliMeshBuilder();
            Color32 colFoamTop = GhibliMeshBuilder.Hex("#f4fcfb");
            Color32 colAquaMid = GhibliMeshBuilder.Hex("#a4ece5");
            Color32 colMistTail = GhibliMeshBuilder.Hex("#6bc8c2");

            const float r = 0.042f;
            Vector3 top = new Vector3(0f, 0.095f, 0f);
            Vector3 bot = new Vector3(0f, -0.075f, 0f);
            Vector3 px = new Vector3(r, 0.01f, 0f);
            Vector3 nx = new Vector3(-r, 0.01f, 0f);
            Vector3 pz = new Vector3(0f, 0.01f, r);
            Vector3 nz = new Vector3(0f, 0.01f, -r);

            b.AddShadedTri(pz, top, px, colAquaMid, colFoamTop, colAquaMid, Vector2.zero, Vector2.up, Vector2.right, new Vector3(1f, 1f, 1f).normalized);
            b.AddShadedTri(px, top, nz, colAquaMid, colFoamTop, colAquaMid, Vector2.zero, Vector2.up, Vector2.right, new Vector3(1f, 1f, -1f).normalized);
            b.AddShadedTri(nz, top, nx, colAquaMid, colFoamTop, colAquaMid, Vector2.zero, Vector2.up, Vector2.right, new Vector3(-1f, 1f, -1f).normalized);
            b.AddShadedTri(nx, top, pz, colAquaMid, colFoamTop, colAquaMid, Vector2.zero, Vector2.up, Vector2.right, new Vector3(-1f, 1f, 1f).normalized);

            b.AddShadedTri(px, bot, pz, colAquaMid, colMistTail, colAquaMid, Vector2.zero, Vector2.down, Vector2.right, new Vector3(1f, -1f, 1f).normalized);
            b.AddShadedTri(nz, bot, px, colAquaMid, colMistTail, colAquaMid, Vector2.zero, Vector2.down, Vector2.right, new Vector3(1f, -1f, -1f).normalized);
            b.AddShadedTri(nx, bot, nz, colAquaMid, colMistTail, colAquaMid, Vector2.zero, Vector2.down, Vector2.right, new Vector3(-1f, -1f, -1f).normalized);
            b.AddShadedTri(pz, bot, nx, colAquaMid, colMistTail, colAquaMid, Vector2.zero, Vector2.down, Vector2.right, new Vector3(-1f, -1f, 1f).normalized);

            return b.ToMesh("TayMill_WheelSplashDroplet_Mesh");
        }

        private static Material[] BuildIncandescenceMaterialPool(
            Material baseMat,
            int levels,
            float minHdrGain,
            float maxHdrGain,
            string prefix)
        {
            Shader fallback = Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit");
            Material[] pool = new Material[levels];
            for (int i = 0; i < levels; i++)
            {
                float t = levels > 1 ? i / (float)(levels - 1) : 1.0f;
                Material m = baseMat != null ? new Material(baseMat) : new Material(fallback);
                m.name = $"{prefix}_{i}";
                m.enableInstancing = false;
                if (m.HasProperty(BaseColorPropId))
                {
                    m.SetColor(BaseColorPropId, SampleBlackbodyHdrTint(t, Mathf.Lerp(minHdrGain, maxHdrGain, t)));
                }
                if (m.HasProperty(EmissiveWarmthPropId))
                {
                    m.SetFloat(EmissiveWarmthPropId, Mathf.Lerp(0.6f, 4.4f, t));
                }
                pool[i] = m;
            }
            return pool;
        }

        private void CacheBoundRestTransforms()
        {
            if (watermillRig != null)
            {
                if (watermillRig.SluiceGateBlade != null)
                {
                    _sluiceRestPos = watermillRig.SluiceGateBlade.localPosition;
                }
                if (watermillRig.FlumePourJet != null)
                {
                    _flumePourJetRestPos = watermillRig.FlumePourJet.localPosition;
                    MeshFilter mf = watermillRig.FlumePourJet.GetComponent<MeshFilter>();
                    if (mf != null && mf.sharedMesh != null)
                    {
                        Vector3 localBoundsCenter = _flumePourJetRestPos + mf.sharedMesh.bounds.center;
                        _flumePourJetPivotCenterX = Mathf.Abs(localBoundsCenter.x) > 0.1f
                            ? localBoundsCenter.x
                            : _sluiceRestPos.x;
                    }
                    else
                    {
                        _flumePourJetPivotCenterX = _sluiceRestPos.x;
                    }
                }
                if (watermillRig.SawCrankWheel != null)
                {
                    _sawCrankWheelRestPos = watermillRig.SawCrankWheel.localPosition;
                }
                if (watermillRig.SawFrameVertical != null)
                {
                    _sawFrameRestPos = watermillRig.SawFrameVertical.localPosition;
                }
                if (watermillRig.SawLogCarriage != null)
                {
                    _sawLogCarriageRestPos = watermillRig.SawLogCarriage.localPosition;
                    _sawdustOriginXZ = new Vector2(_sawLogCarriageRestPos.x, _sawFrameRestPos.z);
                }
                if (watermillRig.BellowsPinionGear != null)
                {
                    _bellowsSubShaftRestPos = watermillRig.BellowsPinionGear.localPosition;
                }
                if (watermillRig.BellowsTopPlate != null)
                {
                    _bellowsLeftLeafRestPos = watermillRig.BellowsTopPlate.localPosition;
                }
                if (watermillRig.BellowsRightTopPlate != null)
                {
                    _bellowsRightLeafRestPos = watermillRig.BellowsRightTopPlate.localPosition;
                }
                if (watermillRig.HotIronBillet != null)
                {
                    _hotIronBilletRestPos = watermillRig.HotIronBillet.localPosition;
                }
                if (watermillRig.MillWheelRotor != null)
                {
                    _wheelCenterLocalPos = watermillRig.MillWheelRotor.localPosition;
                }
                if (watermillRig.CutawayShutterWest != null)
                {
                    _cutawayShutterWestSign = watermillRig.CutawayShutterWest.localPosition.x >= 0f ? 1.0f : -1.0f;
                }
                _millWave5MicroDetails = watermillRig.RootObject != null
                    ? SharedGlbRigBinder.FindDeepChild(watermillRig.RootObject.transform, "TayWorkshop_Wave5MicroDetails")
                    : null;
            }
            else
            {
                _millWave5MicroDetails = null;
            }

            _phBridgeCraneRoot = null;
            _phWave5MicroDetails = null;
            _phWave5MicroSeparate = false;
            if (powerhouseRig != null)
            {
                if (powerhouseRig.CutawayLowerFrontShutter != null)
                {
                    _phShutterRestPos = powerhouseRig.CutawayLowerFrontShutter.localPosition;
                }
                if (powerhouseRig.RootObject != null)
                {
                    Transform phRootTr = powerhouseRig.RootObject.transform;
                    if (powerhouseRig.PowerhouseInteriorRoot == null)
                    {
                        powerhouseRig.PowerhouseInteriorRoot = SharedGlbRigBinder.FindDeepChild(phRootTr, "PowerhouseTurbineHallInterior");
                    }
                    _phBridgeCraneRoot = SharedGlbRigBinder.FindDeepChild(phRootTr, "IndoorBridgeCrane340T");
                    _phWave5MicroDetails = SharedGlbRigBinder.FindDeepChild(phRootTr, "PowerhouseTurbineHallMicroDetails")
                        ?? SharedGlbRigBinder.FindDeepChild(phRootTr, "Powerhouse_Wave5MicroDetails");
                    _phWave5MicroSeparate = _phWave5MicroDetails != null
                        && (powerhouseRig.PowerhouseInteriorRoot == null
                            || !_phWave5MicroDetails.IsChildOf(powerhouseRig.PowerhouseInteriorRoot));
                }
            }
        }

        private Camera ResolveActiveMainCamera()
        {
            if (_isHeadlessMode)
            {
                return null;
            }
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

        private void UpdateWatermillDetailVisibility()
        {
            bool wantVisible = true;
            if (!_isHeadlessMode && watermillRig != null && watermillRig.RootObject != null)
            {
                Camera cam = ResolveActiveMainCamera();
                if (cam != null)
                {
                    Vector3 diff = cam.transform.position - watermillRig.RootObject.transform.position;
                    wantVisible = diff.sqrMagnitude <= (135.0f * 135.0f);
                }
            }
            SetWatermillDetailVisible(wantVisible);
        }

        private void SetWatermillDetailVisible(bool visible)
        {
            if (visible == _watermillDetailVisible)
            {
                return;
            }
            _watermillDetailVisible = visible;

            if (watermillRig != null)
            {
                if (watermillRig.ForgeSparks != null)
                {
                    for (int i = 0; i < watermillRig.ForgeSparks.Length; i++)
                    {
                        Transform sp = watermillRig.ForgeSparks[i];
                        if (sp != null)
                        {
                            sp.gameObject.SetActive(visible);
                        }
                    }
                }
                if (watermillRig.SawdustPuffs != null)
                {
                    for (int i = 0; i < watermillRig.SawdustPuffs.Length; i++)
                    {
                        Transform sd = watermillRig.SawdustPuffs[i];
                        if (sd != null)
                        {
                            sd.gameObject.SetActive(visible);
                        }
                    }
                }
            }
            if (_millWave5MicroDetails != null)
            {
                _millWave5MicroDetails.gameObject.SetActive(visible);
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
                if (millRoot == null) millRoot = GameObject.Find("TayWatermillForgeRoot");
                if (millRoot != null)
                {
                    TayWatermillForgeRig bound = TayWatermillForgeSynthesizer.BindWatermillNodes(millRoot);
                    Transform rt = millRoot.transform;
                    if (bound.ForgeSparks == null || bound.ForgeSparks.Length != TayWatermillForgeSynthesizer.SparkPoolCount)
                    {
                        bound.ForgeSparks = new Transform[TayWatermillForgeSynthesizer.SparkPoolCount];
                        bound.ForgeSparkRenderers = new MeshRenderer[TayWatermillForgeSynthesizer.SparkPoolCount];
                        for (int i = 0; i < TayWatermillForgeSynthesizer.SparkPoolCount; i++)
                        {
                            Transform sp = SharedGlbRigBinder.FindDeepChild(rt, $"ForgeSpark_{i}");
                            bound.ForgeSparks[i] = sp;
                            if (sp != null)
                            {
                                bound.ForgeSparkRenderers[i] = sp.GetComponent<MeshRenderer>();
                            }
                        }
                    }
                    if (bound.SawdustPuffs == null || bound.SawdustPuffs.Length != TayWatermillForgeSynthesizer.SawdustPuffCount)
                    {
                        bound.SawdustPuffs = new Transform[TayWatermillForgeSynthesizer.SawdustPuffCount];
                        for (int i = 0; i < TayWatermillForgeSynthesizer.SawdustPuffCount; i++)
                        {
                            bound.SawdustPuffs[i] = SharedGlbRigBinder.FindDeepChild(rt, $"SawdustPuff_{i}");
                        }
                    }
                    watermillRig = bound;
                }
            }

            if (powerhouseRig == null) powerhouseRig = new PowerhouseCutawayRig();
            if (powerhouseRig.RootObject == null)
            {
                GameObject phRoot = GameObject.Find("EVN_Powerhouse_Cutaway_And_Rotors");
                if (phRoot == null) phRoot = GameObject.Find("EVNPowerhouse342MWRoot");
                if (phRoot != null)
                {
                    powerhouseRig = TayWatermillForgeSynthesizer.BindPowerhouseNodes(phRoot);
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
            EvaluateCamLobeSupport(_camShaftAngleRad, _hammerMaxLiftRad, out bool camEngagedBefore, out _);
            float camLiftLoad = (camEngagedBefore && _wheelOmegaRadS > 0.02f) ? 8.6f : 1.4f;
            float sawCutLoad = _wheelOmegaRadS > 0.02f
                ? 2.4f * Mathf.Max(0f, Mathf.Sin(_sawPinionAngleRad))
                : 0f;
            float coulombDrag = _wheelOmegaRadS > 1e-4f
                ? _bearingCoulombTorqueNm * SmoothSign01(_wheelOmegaRadS / 0.08f)
                : 0f;

            float tauFlow = _flumeFlowAtWheel01 > 0f
                ? _maxHydraulicTorqueNm * Mathf.Pow(_flumeFlowAtWheel01, 1.15f)
                : 0f;
            float tauLoad = camLiftLoad + sawCutLoad + coulombDrag;
            float dOmegaDt = (tauFlow - _wheelViscousDamping * _wheelOmegaRadS - tauLoad) / _wheelInertiaKgM2;

            float nextOmega = Mathf.Max(0f, _wheelOmegaRadS + dOmegaDt * dt);
            if (_sluiceOpeningTarget01 < 0.005f && _flumeFlowAtWheel01 < 0.006f && nextOmega < 0.014f)
            {
                nextOmega = 0f;
            }
            _wheelOmegaRadS = nextOmega;
            _wheelAngleRad += _wheelOmegaRadS * dt;

            // 3. Inertial 3x114 MW Powerhouse Francis Turbine-Generator Rotors
            float hydroHeadFactor = 0.48f + 0.52f * _flumeFlowAtWheel01;
            float tauTurbine = _maxTurbineTorqueNm * hydroHeadFactor;
            float dTurbineOmega = (tauTurbine - _turbineViscousDamping * _turbineOmegaRadS) / _turbineInertiaKgM2;
            _turbineOmegaRadS = Mathf.Max(0f, _turbineOmegaRadS + dTurbineOmega * dt);
            _turbineAngleRad += _turbineOmegaRadS * dt;

            // 4. Exact Tooth-Ratio Gear Train, Ratchet Saw Feed & Bellows -> Hearth Thermal Reservoir
            SyncGearAnglesFromMasterWheel();

            float sawOmegaMag = (TayWatermillForgeSynthesizer.DriveGearTeeth / (float)TayWatermillForgeSynthesizer.SawPinionTeeth) * _wheelOmegaRadS;
            bool isCuttingDownstroke = _wheelOmegaRadS > 0.02f && Mathf.Sin(_sawPinionAngleRad) > 0.05f;
            if (isCuttingDownstroke)
            {
                float feedDelta = Mathf.Max(0f, Mathf.Sin(_sawPinionAngleRad)) * sawOmegaMag * dt * 0.015f;
                _logCarriageAdvanceM = (_logCarriageAdvanceM + feedDelta) % _logCarriageTravelM;
            }
            float targetDust = isCuttingDownstroke ? Mathf.Clamp01(sawOmegaMag / 4.8f) : 0f;
            _sawdustIntensity01 = ExpDamp(_sawdustIntensity01, targetDust, 9.0f, dt);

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
            EvaluateCamLobeSupport(_camShaftAngleRad, _hammerMaxLiftRad, out bool camEngagedAfter, out float camLiftRad);
            if (camEngagedAfter && camLiftRad >= _hammerAngleRad - 0.004f)
            {
                float prevAngle = _hammerAngleRad;
                _hammerAngleRad = camLiftRad;
                _hammerOmegaRadS = (camLiftRad - prevAngle) / Mathf.Max(1e-5f, dt);
            }
            else
            {
                _hammerOmegaRadS -= _hammerGravityAccRadS2 * dt;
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

        private static void EvaluateCamLobeSupport(float camShaftAngleRad, float maxLiftRad, out bool engaged, out float liftRad)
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
                liftRad = smoothQuartic * maxLiftRad;
                return;
            }
            engaged = false;
            liftRad = 0f;
        }

        private void SpawnAnvilSparkBurst(float impactSpeed)
        {
            if (_isHeadlessMode) return;
            int count = _sparks.Length;
            if (count == 0) return;

            int burstCount = Mathf.Clamp(Mathf.RoundToInt(10f + impactSpeed * 2.4f), 10, count);
            float speedScale = 0.90f + Mathf.Min(1.55f, impactSpeed * 0.24f);
            for (int b = 0; b < burstCount; b++)
            {
                int idx = _sparkCursor;
                _sparkCursor = (_sparkCursor + 1) % count;

                float baseAz = (b / (float)burstCount) * Mathf.PI * 2.0f + (NextRand01() - 0.5f) * 0.42f;
                float hSpeed = (1.45f + NextRand01() * 2.35f) * speedScale;
                float vz = Mathf.Sin(baseAz) * hSpeed + 0.35f * speedScale;

                _sparks[idx] = new SparkParticle
                {
                    Active = true,
                    BounceCount = 0,
                    Age = 0f,
                    Lifetime = 0.48f + NextRand01() * 0.30f,
                    LocalPos = new Vector3(
                        _hotIronBilletRestPos.x + (NextRand01() - 0.5f) * 0.10f,
                        0.948f,
                        _hotIronBilletRestPos.z + (NextRand01() - 0.5f) * 0.08f),
                    LocalVel = new Vector3(
                        Mathf.Cos(baseAz) * hSpeed,
                        (1.15f + NextRand01() * 2.05f) * speedScale,
                        vz)
                };
            }
        }

        private void ClearWheelSplashPool()
        {
            for (int i = 0; i < _wheelSplashes.Length; i++)
            {
                _wheelSplashes[i].Active = false;
            }
            _activeWheelSplashCount = 0;
            _wheelSplashSpawnAccum = 0f;
        }

        private void StepParticles(float dt)
        {
            // 1. Parabolic glowing HDR forge sparks with subtle drag and damped floor bounce
            float sparkDrag = Mathf.Max(0.85f, 1.0f - 0.55f * dt);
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

                sp.LocalVel.x *= sparkDrag;
                sp.LocalVel.z *= sparkDrag;
                sp.LocalVel.y -= 9.8f * dt;
                sp.LocalPos += sp.LocalVel * dt;
                if (sp.LocalPos.y < TayWatermillForgeSynthesizer.FloorSurfaceY + 0.03f && sp.LocalVel.y < 0f)
                {
                    sp.LocalPos.y = TayWatermillForgeSynthesizer.FloorSurfaceY + 0.03f;
                    sp.LocalVel.y = -sp.LocalVel.y * 0.36f;
                    sp.LocalVel.x *= 0.76f;
                    sp.LocalVel.z *= 0.76f;
                    if (sp.BounceCount == 0)
                    {
                        sp.LocalVel.x += (NextRand01() - 0.5f) * 0.55f;
                        sp.LocalVel.z += (NextRand01() - 0.5f) * 0.55f;
                    }
                    if (sp.BounceCount < 255)
                    {
                        sp.BounceCount++;
                    }
                }
                _sparks[i] = sp;
            }

            // 2. Overshot waterwheel bucket splash droplet pool (24 droplets, 0 active when _wheelOmegaRadS < 0.02f)
            if (_wheelOmegaRadS < 0.02f)
            {
                if (_activeWheelSplashCount > 0 || _wheelSplashSpawnAccum > 0f)
                {
                    ClearWheelSplashPool();
                }
                return;
            }

            float flowBoost = 0.45f + 0.55f * Mathf.Clamp01(_flumeFlowAtWheel01);
            float spawnRate = _wheelOmegaRadS * (6.8f + 7.2f * flowBoost);
            _wheelSplashSpawnAccum = Mathf.Min(_wheelSplashSpawnAccum + spawnRate * dt, 4.0f);
            while (_wheelSplashSpawnAccum >= 1.0f)
            {
                _wheelSplashSpawnAccum -= 1.0f;
                SpawnWheelSplashDroplet();
            }

            int activeCount = 0;
            float floorCutoffY = TayWatermillForgeSynthesizer.FloorSurfaceY - 0.42f;
            for (int i = 0; i < _wheelSplashes.Length; i++)
            {
                if (!_wheelSplashes[i].Active) continue;
                WheelSplashDroplet d = _wheelSplashes[i];
                d.Age += dt;
                if (d.Age >= d.Lifetime)
                {
                    d.Active = false;
                    _wheelSplashes[i] = d;
                    continue;
                }

                d.LocalVel.y -= 9.8f * dt;
                d.LocalPos += d.LocalVel * dt;
                if (d.LocalPos.y <= floorCutoffY)
                {
                    d.Active = false;
                    _wheelSplashes[i] = d;
                    continue;
                }

                _wheelSplashes[i] = d;
                activeCount++;
            }
            _activeWheelSplashCount = activeCount;
        }

        private void SpawnWheelSplashDroplet()
        {
            int idx = _wheelSplashCursor;
            _wheelSplashCursor = (_wheelSplashCursor + 1) % WheelSplashPoolCount;

            // Overshot wheel rotates around +X so wet buckets descend on the +Z front arc (theta in 0.12..2.75 rad)
            float bucketTheta = 0.12f + NextRand01() * 2.63f;
            float sinT = Mathf.Sin(bucketTheta);
            float cosT = Mathf.Cos(bucketTheta);
            float r = TayWatermillForgeSynthesizer.WheelRadiusM + 0.04f;
            float halfW = TayWatermillForgeSynthesizer.WheelWidthM * 0.48f;
            float sideX = (NextRand01() * 2.0f - 1.0f) * halfW;

            Vector3 localPos = new Vector3(
                _wheelCenterLocalPos.x + sideX,
                _wheelCenterLocalPos.y + cosT * r,
                _wheelCenterLocalPos.z + sinT * r);

            // Tangential rim velocity omega * R * (0, -sinT, cosT) + outward centrifugal bucket lip spill
            float rimSpeed = _wheelOmegaRadS * r;
            float outward = rimSpeed * (0.24f + 0.30f * NextRand01());
            float lateralSpray = (sideX >= 0f ? 1f : -1f) * (0.18f + 0.45f * NextRand01()) * Mathf.Min(1.6f, _wheelOmegaRadS * 0.55f);

            Vector3 localVel = new Vector3(
                lateralSpray,
                -sinT * rimSpeed * 0.72f + cosT * outward + 0.18f,
                cosT * rimSpeed * 0.72f + sinT * outward);

            _wheelSplashes[idx] = new WheelSplashDroplet
            {
                Active = true,
                Age = 0f,
                Lifetime = 0.42f + NextRand01() * 0.38f,
                Scale = 0.78f + NextRand01() * 0.62f,
                LocalPos = localPos,
                LocalVel = localVel
            };
        }

        private void RenderWheelSplashDroplets()
        {
            if (!_wheelSplashAssetsPrepared
                || _wheelSplashMesh == null
                || _wheelSplashMaterial == null
                || _activeWheelSplashCount <= 0
                || !SystemInfo.supportsInstancing)
            {
                return;
            }

            Matrix4x4 rootLocalToWorld = (watermillRig != null && watermillRig.RootObject != null)
                ? watermillRig.RootObject.transform.localToWorldMatrix
                : transform.localToWorldMatrix;

            int count = 0;
            for (int i = 0; i < _wheelSplashes.Length; i++)
            {
                WheelSplashDroplet d = _wheelSplashes[i];
                if (!d.Active) continue;

                float life01 = Mathf.Clamp01(d.Age / Mathf.Max(0.05f, d.Lifetime));
                float fade = Mathf.Sin(life01 * Mathf.PI);
                if (fade <= 0.01f) continue;

                float speed = d.LocalVel.magnitude;
                Quaternion localRot = AlignUpToVelocity(d.LocalVel, speed);
                float stretchY = d.Scale * Mathf.Clamp(0.85f + speed * 0.32f, 0.85f, 2.35f) * (0.45f + 0.55f * fade);
                float radiusXZ = d.Scale * (0.55f + 0.45f * fade);
                Matrix4x4 localM = Matrix4x4.TRS(d.LocalPos, localRot, new Vector3(radiusXZ, stretchY, radiusXZ));
                _wheelSplashMatrices[count++] = rootLocalToWorld * localM;
            }

            if (count > 0)
            {
                RenderParams rp = new RenderParams(_wheelSplashMaterial)
                {
                    shadowCastingMode = ShadowCastingMode.Off,
                    receiveShadows = false,
                    layer = 0,
                    lightProbeUsage = LightProbeUsage.Off,
                    reflectionProbeUsage = ReflectionProbeUsage.Off,
                    worldBounds = new Bounds(rootLocalToWorld.GetPosition(), new Vector3(16f, 14f, 16f))
                };
                Graphics.RenderMeshInstanced(in rp, _wheelSplashMesh, 0, _wheelSplashMatrices, count);
            }
        }

        private static Quaternion AlignUpToVelocity(Vector3 vel, float speed)
        {
            if (speed <= 1e-3f)
            {
                return Quaternion.identity;
            }
            Vector3 dir = vel / speed;
            if (dir.y < -0.999f)
            {
                return Quaternion.Euler(180.0f, 0f, 0f);
            }
            return Quaternion.FromToRotation(Vector3.up, dir);
        }

        private void ApplyVisualTransforms()
        {
            // --- A. Tày Watermill Sawmill & Trip-Hammer Forge ---
            if (watermillRig != null)
            {
                UpdateWatermillDetailVisibility();

                if (watermillRig.SluiceGateBlade != null)
                {
                    watermillRig.SluiceGateBlade.localPosition = new Vector3(
                        _sluiceRestPos.x,
                        TayWatermillForgeSynthesizer.SluiceGateBaseY + _sluiceGateLift01 * 0.62f,
                        _sluiceRestPos.z);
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
                        float sx = 0.55f + 0.45f * jetScale;
                        watermillRig.FlumePourJet.localPosition = new Vector3(
                            _flumePourJetPivotCenterX * (1.0f - sx),
                            _flumePourJetRestPos.y,
                            _flumePourJetRestPos.z);
                        watermillRig.FlumePourJet.localScale = new Vector3(sx, 1.0f, 1.0f);
                    }
                }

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

                // Exact 0.000m-pinned Vertical Slider-Crank Frame Saw (using glTFast-imported rest localPosition)
                Quaternion crankRot = Quaternion.Euler(0f, 0f, -sawPinionDeg);
                if (watermillRig.SawCrankWheel != null)
                {
                    watermillRig.SawCrankWheel.localRotation = crankRot;
                }

                Vector3 crankPin = _sawCrankWheelRestPos + crankRot * new Vector3(0f, TayWatermillForgeSynthesizer.SawCrankRadiusM, 0f);
                float dxPin = _sawCrankWheelRestPos.x - crankPin.x;
                float rodLen = TayWatermillForgeSynthesizer.SawRodLengthM;
                float rodVert = Mathf.Sqrt(Mathf.Max(1e-5f, rodLen * rodLen - dxPin * dxPin));
                Vector3 crossheadPin = new Vector3(
                    _sawCrankWheelRestPos.x,
                    crankPin.y + rodVert,
                    _sawCrankWheelRestPos.z);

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
                        _sawFrameRestPos.x,
                        crossheadPin.y,
                        _sawFrameRestPos.z);
                }
                if (watermillRig.SawLogCarriage != null)
                {
                    watermillRig.SawLogCarriage.localPosition = new Vector3(
                        _sawLogCarriageRestPos.x,
                        _sawLogCarriageRestPos.y,
                        _sawLogCarriageRestPos.z + _logCarriageAdvanceM * 0.58f);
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

                // Sawdust puffs during active downstroke (skipped when watermill micro-details are distance-culled)
                if (_watermillDetailVisible && watermillRig.SawdustPuffs != null)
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
                            _sawdustOriginXZ.x + sx,
                            1.06f - u * u * 0.72f,
                            _sawdustOriginXZ.y + sz);
                        float scale = Mathf.Sin(u * Mathf.PI) * (0.55f + 0.85f * _sawdustIntensity01);
                        puff.localScale = new Vector3(scale, scale, scale);
                    }
                }

                // Twin 180°-Opposed Tatara Leather-and-Timber Bellows + Visible Reciprocating Crank Pitman Rods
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
                Vector3 lugLocalOffset = new Vector3(
                    0f,
                    TayWatermillForgeSynthesizer.BellowsLugLocalY,
                    TayWatermillForgeSynthesizer.BellowsLugLocalZ);

                if (watermillRig.BellowsLeftPitmanRod != null)
                {
                    Vector3 leftCrankPin = _bellowsSubShaftRestPos + belShaftRot * new Vector3(
                        _bellowsLeftLeafRestPos.x - _bellowsSubShaftRestPos.x,
                        -TayWatermillForgeSynthesizer.BellowsCrankRadiusM,
                        0f);
                    Vector3 leftLug = _bellowsLeftLeafRestPos + leftLeafRot * lugLocalOffset;
                    AlignUnitPitmanRod(watermillRig.BellowsLeftPitmanRod, leftCrankPin, leftLug);
                }
                if (watermillRig.BellowsRightPitmanRod != null)
                {
                    Vector3 rightCrankPin = _bellowsSubShaftRestPos + belShaftRot * new Vector3(
                        _bellowsRightLeafRestPos.x - _bellowsSubShaftRestPos.x,
                        TayWatermillForgeSynthesizer.BellowsCrankRadiusM,
                        0f);
                    Vector3 rightLug = _bellowsRightLeafRestPos + rightLeafRot * lugLocalOffset;
                    AlignUnitPitmanRod(watermillRig.BellowsRightPitmanRod, rightCrankPin, rightLug);
                }

                // Quantized SRP-Batcher material swaps for hearth ember & hot billet (ZERO MaterialPropertyBlock)
                float hGlow = Mathf.Clamp01(_hearthGlow01);
                if (watermillRig.HearthEmberRenderer != null && _emberMaterials != null && _emberMaterials.Length > 0)
                {
                    int idx = Mathf.Clamp(Mathf.RoundToInt(hGlow * (_emberMaterials.Length - 1)), 0, _emberMaterials.Length - 1);
                    if (idx != _lastEmberMatIdx)
                    {
                        _lastEmberMatIdx = idx;
                        watermillRig.HearthEmberRenderer.sharedMaterial = _emberMaterials[idx];
                    }
                }
                if (watermillRig.HearthPointLight != null)
                {
                    float flicker = 0.95f + 0.05f * Mathf.Sin(_elapsedSec * 10.7f) * Mathf.Cos(_elapsedSec * 6.9f);
                    watermillRig.HearthPointLight.intensity = (0.35f + 2.85f * hGlow + 0.55f * _bellowsAirflow01) * flicker;
                }

                // Cam-Drop Trip-Hammer (negative X Euler lifts +Z hammer head UPWARD above anvil!)
                if (watermillRig.TripHammerArm != null)
                {
                    watermillRig.TripHammerArm.localRotation = Quaternion.Euler(-_hammerAngleRad * Mathf.Rad2Deg, 0f, 0f);
                }
                if (watermillRig.HotIronBilletRenderer != null && _billetMaterials != null && _billetMaterials.Length > 0)
                {
                    float bGlow = Mathf.Clamp01(_billetGlow01);
                    int idx = Mathf.Clamp(Mathf.RoundToInt(bGlow * (_billetMaterials.Length - 1)), 0, _billetMaterials.Length - 1);
                    if (idx != _lastBilletMatIdx)
                    {
                        _lastBilletMatIdx = idx;
                        watermillRig.HotIronBilletRenderer.sharedMaterial = _billetMaterials[idx];
                    }
                }

                // 16 Pre-Allocated Zero-GC Glowing Orange-Gold Parabolic Anvil Streak Sparks
                if (_watermillDetailVisible && watermillRig.ForgeSparks != null)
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
                        Quaternion rot = AlignUpToVelocity(sp.LocalVel, speed);
                        spTr.SetLocalPositionAndRotation(sp.LocalPos, rot);
                        float stretchY = Mathf.Clamp(0.62f + speed * 0.42f, 0.55f, 3.15f) * (0.42f + 0.58f * fade);
                        float widthXZ = Mathf.Lerp(0.95f, 0.64f, Mathf.Clamp01(speed * 0.16f)) * (0.35f + 0.65f * fade);
                        spTr.localScale = new Vector3(widthXZ, stretchY, widthXZ);

                        if (i < nRends && sparkRends[i] != null && _sparkMaterials != null && _sparkMaterials.Length > 0)
                        {
                            int idx = Mathf.Clamp(Mathf.RoundToInt((1.0f - life01) * (_sparkMaterials.Length - 1)), 0, _sparkMaterials.Length - 1);
                            if (idx != _lastSparkMatIdx[i])
                            {
                                _lastSparkMatIdx[i] = idx;
                                sparkRends[i].sharedMaterial = _sparkMaterials[idx];
                            }
                        }
                    }
                }

                // Smooth [C] Cutaway Roof, Shutters & Retractable Front-Center Posts
                float cut = Mathf.Clamp01(_cutawayAmount01);
                if (watermillRig.CutawayRoofPanel != null)
                {
                    watermillRig.CutawayRoofPanel.localRotation = Quaternion.Euler(-80.0f * cut, 0f, 0f);
                }
                if (watermillRig.CutawayShutterWest != null)
                {
                    watermillRig.CutawayShutterWest.localRotation = Quaternion.Euler(0f, 125.0f * cut * _cutawayShutterWestSign, 0f);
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

            // --- B. EVN 3x114 MW Powerhouse Cutaway Hatch, Clerestory, Shutter & 3 Francis Spider Rotors ---
            if (powerhouseRig != null)
            {
                float cut = Mathf.Clamp01(_cutawayAmount01);
                if (powerhouseRig.CutawayRoofHatch != null)
                {
                    powerhouseRig.CutawayRoofHatch.localRotation = Quaternion.Euler(-76.0f * cut, 0f, 0f);
                }
                if (powerhouseRig.CutawayClerestoryPivot != null)
                {
                    powerhouseRig.CutawayClerestoryPivot.localRotation = Quaternion.Euler(-76.0f * cut, 0f, 0f);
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
                        powerhouseRig.CutawayLowerFrontShutter.localPosition = _phShutterRestPos;
                        powerhouseRig.CutawayLowerFrontShutter.localScale = new Vector3(1.0f, remain, 1.0f);
                    }
                }

                bool showPhInterior = cut >= 0.01f;
                if (showPhInterior != _powerhouseInteriorVisible)
                {
                    _powerhouseInteriorVisible = showPhInterior;
                    if (powerhouseRig.PowerhouseInteriorRoot != null)
                    {
                        powerhouseRig.PowerhouseInteriorRoot.gameObject.SetActive(showPhInterior);
                    }
                    if (_phWave5MicroSeparate && _phWave5MicroDetails != null)
                    {
                        _phWave5MicroDetails.gameObject.SetActive(showPhInterior);
                    }
                    if (_phBridgeCraneRoot != null)
                    {
                        _phBridgeCraneRoot.gameObject.SetActive(showPhInterior);
                    }
                    if (powerhouseRig.FrancisRotors != null)
                    {
                        for (int i = 0; i < powerhouseRig.FrancisRotors.Length; i++)
                        {
                            Transform rotor = powerhouseRig.FrancisRotors[i];
                            if (rotor != null)
                            {
                                rotor.gameObject.SetActive(showPhInterior);
                            }
                        }
                    }
                }

                if (showPhInterior && powerhouseRig.FrancisRotors != null)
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
