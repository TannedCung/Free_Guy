using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace FreeGuy.Atmosphere
{
    /// <summary>
    /// Zero-GC runtime controller for Na Hang's global URP post-processing Volume.
    /// Smoothly modulates selective HDR warm Bloom, Neutral Tonemapping (preserving Kazuo Oga greens
    /// and shadow clarity without ACES olive-shift or milky black-point wash), diurnal SplitToning,
    /// LiftGammaGain, WhiteBalance, ColorAdjustments, and cool cerulean-indigo optical Vignette across
    /// diurnal presets, valley mist, nocturnal glow, and monsoon sheet-lightning flashes.
    /// Self-heals missing VolumeProfile sub-assets at runtime.
    /// </summary>
    public sealed class GhibliVolumeDirector : MonoBehaviour
    {
        // Warm honey-cream Bloom tint (#FFE4BA) for Studio Ghibli sun-rim, cloud-crown & lantern halation
        private static readonly Color BloomWarmTint = new Color(1.000f, 0.894f, 0.729f, 1.0f);
        // Cool cerulean-indigo optical vignette (#1A3642)
        private static readonly Color CoolCeruleanVignetteColor = new Color(0.102f, 0.212f, 0.259f, 1.0f);

        // Diurnal ColorAdjustments filter tints (crystal clear Day; warm honey Sunset; sapphire Night)
        private static readonly Color DayFilterColor = Color.white;
        private static readonly Color DawnFilterColor = new Color(1.000f, 0.961f, 0.925f, 1.0f);
        private static readonly Color GoldenSunsetFilterColor = new Color(1.000f, 0.922f, 0.839f, 1.0f);
        private static readonly Color NightFilterColor = new Color(0.902f, 0.941f, 1.000f, 1.0f);

        // Diurnal SplitToning shadows (deep cobalt/slate centered <= 0.5 luma so dark reds & indigo stay rich, never milky cyan)
        private static readonly Color DaySplitShadowColor = new Color(0.408f, 0.459f, 0.541f, 1.0f);          // #68758A
        private static readonly Color DawnSplitShadowColor = new Color(0.416f, 0.455f, 0.565f, 1.0f);         // #6A7490
        private static readonly Color GoldenSunsetSplitShadowColor = new Color(0.400f, 0.435f, 0.580f, 1.0f); // #666F94
        private static readonly Color NightSplitShadowColor = new Color(0.329f, 0.416f, 0.557f, 1.0f);        // #546A8E

        // Diurnal SplitToning highlights (warm sunlit cream / apricot / lantern amber)
        private static readonly Color DaySplitHighlightColor = new Color(0.929f, 0.890f, 0.816f, 1.0f);          // #EDE3D0
        private static readonly Color DawnSplitHighlightColor = new Color(0.957f, 0.871f, 0.784f, 1.0f);         // #F4DEC8
        private static readonly Color GoldenSunsetSplitHighlightColor = new Color(1.000f, 0.831f, 0.627f, 1.0f); // #FFD4A0
        private static readonly Color NightSplitHighlightColor = new Color(1.000f, 0.878f, 0.675f, 1.0f);        // #FFE0AC

        // Diurnal LiftGammaGain — strictly ZERO black-point lift in Day/Dawn/Sunset (neutral identity = (1,1,1,0)),
        // tiny <= 0.005 velvety sapphire floor at Night so dark indigo tunics, crimson drums & shadows stay punchy!
        private static readonly Vector4 NeutralLgg = new Vector4(1.0f, 1.0f, 1.0f, 0.0f);

        private static readonly Vector4 DayLift = NeutralLgg;
        private static readonly Vector4 DayGamma = NeutralLgg;
        private static readonly Vector4 DayGain = new Vector4(1.015f, 1.005f, 0.985f, 0.01f);

        private static readonly Vector4 DawnLift = NeutralLgg;
        private static readonly Vector4 DawnGamma = new Vector4(1.01f, 1.00f, 1.00f, 0.01f);
        private static readonly Vector4 DawnGain = new Vector4(1.04f, 1.00f, 0.96f, 0.01f);

        private static readonly Vector4 GoldenSunsetLift = NeutralLgg;
        private static readonly Vector4 GoldenSunsetGamma = new Vector4(1.05f, 1.00f, 0.95f, 0.03f);
        private static readonly Vector4 GoldenSunsetGain = new Vector4(1.08f, 1.01f, 0.90f, 0.04f);

        private static readonly Vector4 NightLift = new Vector4(0.96f, 0.99f, 1.05f, 0.005f);
        private static readonly Vector4 NightGamma = new Vector4(0.97f, 0.99f, 1.03f, 0.00f);
        private static readonly Vector4 NightGain = new Vector4(1.05f, 1.00f, 0.95f, 0.03f);

        [SerializeField] private Volume globalVolume;
        [SerializeField] private GhibliAtmosphereController atmosphere;

        private VolumeProfile _boundProfile;
        private VolumeProfile _ownedRuntimeProfile;
        private Bloom _bloom;
        private Tonemapping _tonemapping;
        private ColorAdjustments _colorAdjustments;
        private SplitToning _splitToning;
        private LiftGammaGain _liftGammaGain;
        private WhiteBalance _whiteBalance;
        private Vignette _vignette;

        private bool _overridesReady;
        private bool _searchedSceneRefs;
        private bool _isHeadlessMode;
        private bool _hasStepped;
        private int _qualityLevel = 2;

        // Smoothed grading state (strictly value types — 0 B per-frame GC)
        private float _curBloomIntensity = 0.22f;
        private float _curBloomThreshold = 1.04f;
        private float _curBloomScatter = 0.62f;
        private float _curContrast = 16.0f;
        private float _curSaturation = 15.0f;
        private float _curPostExposure = 0.06f;
        private float _curVignetteIntensity = 0.10f;
        private float _curSplitBalance = -12.0f;
        private float _curTemperature = 2.0f;
        private float _curTint = -1.0f;
        private Color _curColorFilter = DayFilterColor;
        private Color _curSplitShadow = DaySplitShadowColor;
        private Color _curSplitHighlight = DaySplitHighlightColor;
        private Vector4 _curLift = DayLift;
        private Vector4 _curGamma = DayGamma;
        private Vector4 _curGain = DayGain;

        public int QualityLevel => _qualityLevel;
        public bool IsHeadlessMode => _isHeadlessMode;
        public Volume GlobalVolume => globalVolume;

        private void Awake()
        {
            ResolveMissingSceneRefsOnce();
            EnsureProfileOverrides();
            ApplyQualityFlags();
        }

        private void OnDestroy()
        {
            if (_ownedRuntimeProfile != null)
            {
                if (Application.isPlaying)
                {
                    Destroy(_ownedRuntimeProfile);
                }
                else
                {
                    DestroyImmediate(_ownedRuntimeProfile);
                }
                _ownedRuntimeProfile = null;
            }
        }

        public void Configure(Volume globalVolume, GhibliAtmosphereController atmosphere)
        {
            if (globalVolume != null)
            {
                this.globalVolume = globalVolume;
            }
            if (atmosphere != null)
            {
                this.atmosphere = atmosphere;
            }

            _overridesReady = false;
            _hasStepped = false;
            ResolveMissingSceneRefsOnce();
            EnsureProfileOverrides();
            ApplyQualityFlags();
            ApplyHeadlessState(_isHeadlessMode);
            StepVolumeGrading(0f);
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
            ApplyQualityFlags();
        }

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
            if (globalVolume != null)
            {
                globalVolume.enabled = !headless;
            }
        }

        private void Update()
        {
            StepVolumeGrading(Time.deltaTime);
        }

        /// <summary>
        /// Advances diurnal &amp; weather URP Volume post-processing parameters with strictly 0 B GC allocations.
        /// Self-heals missing VolumeProfile override components if any are null.
        /// </summary>
        public void StepVolumeGrading(float dt)
        {
            if (_isHeadlessMode)
            {
                return;
            }

            if (globalVolume == null)
            {
                if (!_searchedSceneRefs)
                {
                    ResolveMissingSceneRefsOnce();
                }
                if (globalVolume == null)
                {
                    return;
                }
            }

            VolumeProfile activeProfile = globalVolume.sharedProfile;
            if (!_overridesReady
                || _boundProfile != activeProfile
                || _bloom == null
                || _tonemapping == null
                || _colorAdjustments == null
                || _splitToning == null
                || _liftGammaGain == null
                || _whiteBalance == null
                || _vignette == null)
            {
                EnsureProfileOverrides();
                ApplyQualityFlags();
                if (!_overridesReady)
                {
                    return;
                }
            }

            // Read live atmosphere scalars without heap allocations
            string diurnal = atmosphere != null ? atmosphere.CurrentDiurnalPreset : "day";
            float dayFactor = atmosphere != null ? Mathf.Clamp01(atmosphere.DayFactor) : 1.0f;
            float nocturnal = atmosphere != null ? Mathf.Clamp01(atmosphere.NocturnalGlowFactor) : 0.0f;
            float mist = atmosphere != null ? Mathf.Clamp01(atmosphere.MistDensity) : 0.03f;
            float lightning = atmosphere != null ? Mathf.Clamp01(atmosphere.LightningFlash) : 0.0f;

            // Diurnal Studio Ghibli grading targets synchronized with ghibli_vfx_spec.json & official film stills
            float targetBloom;
            float targetBloomThreshold;
            float targetBloomScatter;
            float targetVignette;
            float targetContrast;
            float targetSaturation;
            float targetExposure;
            float targetSplitBalance;
            float targetTemperature;
            float targetTint;
            Color targetFilter;
            Color targetSplitShadow;
            Color targetSplitHighlight;
            Vector4 targetLift;
            Vector4 targetGamma;
            Vector4 targetGain;

            switch (diurnal)
            {
                case "dawn":
                    targetBloom = 0.28f;
                    targetBloomThreshold = 0.96f;
                    targetBloomScatter = 0.68f;
                    targetVignette = 0.13f;
                    targetContrast = 11.0f;
                    targetSaturation = 13.0f;
                    targetExposure = 0.06f;
                    targetSplitBalance = -6.0f;
                    targetTemperature = 7.0f;
                    targetTint = 4.0f;
                    targetFilter = DawnFilterColor;
                    targetSplitShadow = DawnSplitShadowColor;
                    targetSplitHighlight = DawnSplitHighlightColor;
                    targetLift = DawnLift;
                    targetGamma = DawnGamma;
                    targetGain = DawnGain;
                    break;
                case "golden_sunset":
                    targetBloom = 0.42f;
                    targetBloomThreshold = 0.88f;
                    targetBloomScatter = 0.74f;
                    targetVignette = 0.14f;
                    targetContrast = 12.0f;
                    targetSaturation = 12.0f;
                    targetExposure = 0.14f;
                    targetSplitBalance = 6.0f;
                    targetTemperature = 18.0f;
                    targetTint = 6.0f;
                    targetFilter = GoldenSunsetFilterColor;
                    targetSplitShadow = GoldenSunsetSplitShadowColor;
                    targetSplitHighlight = GoldenSunsetSplitHighlightColor;
                    targetLift = GoldenSunsetLift;
                    targetGamma = GoldenSunsetGamma;
                    targetGain = GoldenSunsetGain;
                    break;
                case "night":
                    targetBloom = 0.50f;
                    targetBloomThreshold = 0.85f;
                    targetBloomScatter = 0.76f;
                    targetVignette = 0.19f;
                    targetContrast = 10.0f;
                    targetSaturation = 8.0f;
                    targetExposure = 0.02f;
                    targetSplitBalance = -18.0f;
                    targetTemperature = -12.0f;
                    targetTint = 2.0f;
                    targetFilter = NightFilterColor;
                    targetSplitShadow = NightSplitShadowColor;
                    targetSplitHighlight = NightSplitHighlightColor;
                    targetLift = NightLift;
                    targetGamma = NightGamma;
                    targetGain = NightGain;
                    break;
                default: // "day"
                    targetBloom = 0.22f;
                    targetBloomThreshold = 1.04f;
                    targetBloomScatter = 0.62f;
                    targetVignette = 0.10f;
                    targetContrast = 16.0f;
                    targetSaturation = 15.0f;
                    targetExposure = 0.06f;
                    targetSplitBalance = -12.0f;
                    targetTemperature = 2.0f;
                    targetTint = -1.0f;
                    targetFilter = DayFilterColor;
                    targetSplitShadow = DaySplitShadowColor;
                    targetSplitHighlight = DaySplitHighlightColor;
                    targetLift = DayLift;
                    targetGamma = DayGamma;
                    targetGain = DayGain;
                    break;
            }

            // Weather & twilight modulations (mist gently softens contrast without washing out daylight clarity)
            float mistSoften = Mathf.Clamp01((mist - 0.10f) / 0.78f);
            targetBloom += mistSoften * 0.04f + nocturnal * 0.03f;
            targetBloomScatter = Mathf.Clamp(targetBloomScatter + mistSoften * 0.02f, 0.58f, 0.78f);
            targetContrast -= mistSoften * 3.0f;
            targetSaturation -= mistSoften * 2.0f;
            targetVignette = Mathf.Clamp(targetVignette + (1.0f - dayFactor) * 0.03f + nocturnal * 0.02f, 0.08f, 0.23f);

            float clampedDt = Mathf.Clamp(dt, 0f, 0.1f);
            float blend = (!_hasStepped || clampedDt <= 0f)
                ? 1.0f
                : 1.0f - Mathf.Exp(-4.5f * clampedDt);
            _hasStepped = true;

            _curBloomIntensity = Mathf.Lerp(_curBloomIntensity, targetBloom, blend);
            _curBloomThreshold = Mathf.Lerp(_curBloomThreshold, targetBloomThreshold, blend);
            _curBloomScatter = Mathf.Lerp(_curBloomScatter, targetBloomScatter, blend);
            _curContrast = Mathf.Lerp(_curContrast, targetContrast, blend);
            _curSaturation = Mathf.Lerp(_curSaturation, targetSaturation, blend);
            _curPostExposure = Mathf.Lerp(_curPostExposure, targetExposure, blend);
            _curVignetteIntensity = Mathf.Lerp(_curVignetteIntensity, targetVignette, blend);
            _curSplitBalance = Mathf.Lerp(_curSplitBalance, targetSplitBalance, blend);
            _curTemperature = Mathf.Lerp(_curTemperature, targetTemperature, blend);
            _curTint = Mathf.Lerp(_curTint, targetTint, blend);

            LerpColorNoAlloc(ref _curColorFilter, targetFilter, blend);
            LerpColorNoAlloc(ref _curSplitShadow, targetSplitShadow, blend);
            LerpColorNoAlloc(ref _curSplitHighlight, targetSplitHighlight, blend);
            LerpVector4NoAlloc(ref _curLift, targetLift, blend);
            LerpVector4NoAlloc(ref _curGamma, targetGamma, blend);
            LerpVector4NoAlloc(ref _curGain, targetGain, blend);

            // Quality-tier scaling: 0 = Fast (no Bloom/Vignette), 1 = Balanced (real HDR Bloom + Grading + Vignette), 2 = High (full HDR Bloom + Grading + Vignette)
            if (_bloom != null && _qualityLevel >= 1)
            {
                float qualityBloomScale = _qualityLevel == 1 ? 0.90f : 1.0f;
                float finalBloom = Mathf.Clamp((_curBloomIntensity + lightning * 0.16f) * qualityBloomScale, 0.0f, 0.75f);
                float finalThreshold = _qualityLevel == 1
                    ? Mathf.Clamp(_curBloomThreshold + 0.02f, 0.82f, 1.12f)
                    : Mathf.Clamp(_curBloomThreshold, 0.82f, 1.12f);
                float finalScatter = _qualityLevel == 1
                    ? Mathf.Clamp(_curBloomScatter - 0.01f, 0.56f, 0.78f)
                    : Mathf.Clamp(_curBloomScatter, 0.56f, 0.78f);

                if (Mathf.Abs(_bloom.intensity.value - finalBloom) > 1e-4f)
                    _bloom.intensity.value = finalBloom;
                if (Mathf.Abs(_bloom.threshold.value - finalThreshold) > 1e-4f)
                    _bloom.threshold.value = finalThreshold;
                if (Mathf.Abs(_bloom.scatter.value - finalScatter) > 1e-4f)
                    _bloom.scatter.value = finalScatter;
            }

            if (_colorAdjustments != null)
            {
                if (Mathf.Abs(_colorAdjustments.contrast.value - _curContrast) > 1e-3f)
                    _colorAdjustments.contrast.value = _curContrast;
                if (Mathf.Abs(_colorAdjustments.saturation.value - _curSaturation) > 1e-3f)
                    _colorAdjustments.saturation.value = _curSaturation;
                float targetExp = _curPostExposure + lightning * 0.16f;
                if (Mathf.Abs(_colorAdjustments.postExposure.value - targetExp) > 1e-4f)
                    _colorAdjustments.postExposure.value = targetExp;
                if (ColorDiffers(_colorAdjustments.colorFilter.value, _curColorFilter))
                    _colorAdjustments.colorFilter.value = _curColorFilter;
            }

            if (_splitToning != null)
            {
                if (ColorDiffers(_splitToning.shadows.value, _curSplitShadow))
                    _splitToning.shadows.value = _curSplitShadow;
                if (ColorDiffers(_splitToning.highlights.value, _curSplitHighlight))
                    _splitToning.highlights.value = _curSplitHighlight;
                if (Mathf.Abs(_splitToning.balance.value - _curSplitBalance) > 1e-3f)
                    _splitToning.balance.value = _curSplitBalance;
            }

            if (_liftGammaGain != null)
            {
                if (Vector4Differs(_liftGammaGain.lift.value, _curLift))
                    _liftGammaGain.lift.value = _curLift;
                if (Vector4Differs(_liftGammaGain.gamma.value, _curGamma))
                    _liftGammaGain.gamma.value = _curGamma;
                if (Vector4Differs(_liftGammaGain.gain.value, _curGain))
                    _liftGammaGain.gain.value = _curGain;
            }

            if (_whiteBalance != null)
            {
                if (Mathf.Abs(_whiteBalance.temperature.value - _curTemperature) > 1e-3f)
                    _whiteBalance.temperature.value = _curTemperature;
                if (Mathf.Abs(_whiteBalance.tint.value - _curTint) > 1e-3f)
                    _whiteBalance.tint.value = _curTint;
            }

            if (_vignette != null && _qualityLevel >= 1)
            {
                float qualityVignetteScale = _qualityLevel == 1 ? 0.85f : 1.0f;
                float finalVignette = _curVignetteIntensity * qualityVignetteScale;
                if (Mathf.Abs(_vignette.intensity.value - finalVignette) > 1e-4f)
                {
                    _vignette.intensity.value = finalVignette;
                }
            }
        }

        private static void LerpColorNoAlloc(ref Color current, Color target, float t)
        {
            current.r = Mathf.Lerp(current.r, target.r, t);
            current.g = Mathf.Lerp(current.g, target.g, t);
            current.b = Mathf.Lerp(current.b, target.b, t);
            current.a = 1.0f;
        }

        private static void LerpVector4NoAlloc(ref Vector4 current, Vector4 target, float t)
        {
            current.x = Mathf.Lerp(current.x, target.x, t);
            current.y = Mathf.Lerp(current.y, target.y, t);
            current.z = Mathf.Lerp(current.z, target.z, t);
            current.w = Mathf.Lerp(current.w, target.w, t);
        }

        private static bool ColorDiffers(Color a, Color b)
        {
            return Mathf.Abs(a.r - b.r) > 1e-4f
                || Mathf.Abs(a.g - b.g) > 1e-4f
                || Mathf.Abs(a.b - b.b) > 1e-4f;
        }

        private static bool Vector4Differs(Vector4 a, Vector4 b)
        {
            return Mathf.Abs(a.x - b.x) > 1e-4f
                || Mathf.Abs(a.y - b.y) > 1e-4f
                || Mathf.Abs(a.z - b.z) > 1e-4f
                || Mathf.Abs(a.w - b.w) > 1e-4f;
        }

        private void ResolveMissingSceneRefsOnce()
        {
            if (_searchedSceneRefs)
            {
                return;
            }
            _searchedSceneRefs = true;

            if (globalVolume == null)
            {
                globalVolume = GetComponent<Volume>();
                if (globalVolume == null)
                {
                    globalVolume = FindFirstObjectByType<Volume>();
                }
            }

            if (atmosphere == null)
            {
                atmosphere = GetComponent<GhibliAtmosphereController>();
                if (atmosphere == null)
                {
                    atmosphere = FindFirstObjectByType<GhibliAtmosphereController>();
                }
            }
        }

        private void EnsureProfileOverrides()
        {
            _overridesReady = false;
            if (globalVolume == null)
            {
                return;
            }

            VolumeProfile profile = globalVolume.sharedProfile;
            if (profile == null)
            {
                if (_ownedRuntimeProfile == null)
                {
                    _ownedRuntimeProfile = ScriptableObject.CreateInstance<VolumeProfile>();
                    _ownedRuntimeProfile.name = "Runtime_FreeGuy_GhibliVolumeProfile";
                }
                profile = _ownedRuntimeProfile;
                globalVolume.sharedProfile = profile;
            }

            // Self-heal corrupted/missing sub-asset references inside profile.components
            List<VolumeComponent> components = profile.components;
            if (components != null)
            {
                for (int i = components.Count - 1; i >= 0; i--)
                {
                    if (components[i] == null)
                    {
                        components.RemoveAt(i);
                    }
                }
            }

            if (!profile.TryGet(out _bloom) || _bloom == null)
            {
                _bloom = profile.Add<Bloom>(overrides: true);
            }
            _bloom.threshold.overrideState = true;
            _bloom.threshold.value = _curBloomThreshold;
            _bloom.intensity.overrideState = true;
            _bloom.intensity.value = _curBloomIntensity;
            _bloom.scatter.overrideState = true;
            _bloom.scatter.value = _curBloomScatter;
            _bloom.tint.overrideState = true;
            _bloom.tint.value = BloomWarmTint;
            _bloom.clamp.overrideState = true;
            _bloom.clamp.value = 12.0f;
            _bloom.highQualityFiltering.overrideState = true;
            _bloom.highQualityFiltering.value = true;
            _bloom.downscale.overrideState = true;
            _bloom.downscale.value = BloomDownscaleMode.Half;
            _bloom.maxIterations.overrideState = true;
            _bloom.maxIterations.value = 6;

            if (!profile.TryGet(out _tonemapping) || _tonemapping == null)
            {
                _tonemapping = profile.Add<Tonemapping>(overrides: true);
            }
            _tonemapping.mode.overrideState = true;
            _tonemapping.mode.value = TonemappingMode.Neutral;
            _tonemapping.active = true;

            if (!profile.TryGet(out _colorAdjustments) || _colorAdjustments == null)
            {
                _colorAdjustments = profile.Add<ColorAdjustments>(overrides: true);
            }
            _colorAdjustments.contrast.overrideState = true;
            _colorAdjustments.contrast.value = _curContrast;
            _colorAdjustments.saturation.overrideState = true;
            _colorAdjustments.saturation.value = _curSaturation;
            _colorAdjustments.postExposure.overrideState = true;
            _colorAdjustments.postExposure.value = _curPostExposure;
            _colorAdjustments.colorFilter.overrideState = true;
            _colorAdjustments.colorFilter.value = _curColorFilter;
            _colorAdjustments.active = true;

            if (!profile.TryGet(out _splitToning) || _splitToning == null)
            {
                _splitToning = profile.Add<SplitToning>(overrides: true);
            }
            _splitToning.shadows.overrideState = true;
            _splitToning.shadows.value = _curSplitShadow;
            _splitToning.highlights.overrideState = true;
            _splitToning.highlights.value = _curSplitHighlight;
            _splitToning.balance.overrideState = true;
            _splitToning.balance.value = _curSplitBalance;
            _splitToning.active = true;

            if (!profile.TryGet(out _liftGammaGain) || _liftGammaGain == null)
            {
                _liftGammaGain = profile.Add<LiftGammaGain>(overrides: true);
            }
            _liftGammaGain.lift.overrideState = true;
            _liftGammaGain.lift.value = _curLift;
            _liftGammaGain.gamma.overrideState = true;
            _liftGammaGain.gamma.value = _curGamma;
            _liftGammaGain.gain.overrideState = true;
            _liftGammaGain.gain.value = _curGain;
            _liftGammaGain.active = true;

            if (!profile.TryGet(out _whiteBalance) || _whiteBalance == null)
            {
                _whiteBalance = profile.Add<WhiteBalance>(overrides: true);
            }
            _whiteBalance.temperature.overrideState = true;
            _whiteBalance.temperature.value = _curTemperature;
            _whiteBalance.tint.overrideState = true;
            _whiteBalance.tint.value = _curTint;
            _whiteBalance.active = true;

            if (!profile.TryGet(out _vignette) || _vignette == null)
            {
                _vignette = profile.Add<Vignette>(overrides: true);
            }
            _vignette.color.overrideState = true;
            _vignette.color.value = CoolCeruleanVignetteColor;
            _vignette.intensity.overrideState = true;
            _vignette.intensity.value = _curVignetteIntensity;
            _vignette.smoothness.overrideState = true;
            _vignette.smoothness.value = 0.52f;

            _boundProfile = profile;
            _overridesReady = true;
        }

        private void ApplyQualityFlags()
        {
            if (!_overridesReady)
            {
                return;
            }

            if (_bloom != null)
            {
                _bloom.active = _qualityLevel >= 1;
                _bloom.tint.value = BloomWarmTint;
                _bloom.highQualityFiltering.value = true;
                _bloom.downscale.value = BloomDownscaleMode.Half;
                _bloom.maxIterations.value = _qualityLevel == 1 ? 5 : 6;
                _bloom.threshold.value = _qualityLevel == 1
                    ? Mathf.Clamp(_curBloomThreshold + 0.02f, 0.82f, 1.12f)
                    : Mathf.Clamp(_curBloomThreshold, 0.82f, 1.12f);
                _bloom.scatter.value = _qualityLevel == 1
                    ? Mathf.Clamp(_curBloomScatter - 0.01f, 0.56f, 0.78f)
                    : Mathf.Clamp(_curBloomScatter, 0.56f, 0.78f);
            }

            if (_tonemapping != null)
            {
                _tonemapping.active = true;
                _tonemapping.mode.value = TonemappingMode.Neutral;
            }

            if (_colorAdjustments != null)
            {
                _colorAdjustments.active = true;
            }

            if (_splitToning != null)
            {
                _splitToning.active = true;
            }

            if (_liftGammaGain != null)
            {
                _liftGammaGain.active = true;
            }

            if (_whiteBalance != null)
            {
                _whiteBalance.active = true;
            }

            if (_vignette != null)
            {
                _vignette.active = _qualityLevel >= 1;
                _vignette.color.value = CoolCeruleanVignetteColor;
                _vignette.smoothness.value = 0.52f;
            }
        }
    }
}
