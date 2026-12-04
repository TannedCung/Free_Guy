using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace FreeGuy.Atmosphere
{
    /// <summary>
    /// Zero-GC runtime controller for Na Hang's global URP post-processing Volume.
    /// Smoothly modulates selective HDR Bloom, ACES Tonemapping, Kazuo Oga ColorAdjustments,
    /// and cool-indigo optical Vignette across diurnal presets, valley mist, nocturnal glow,
    /// and monsoon sheet-lightning flashes. Self-heals missing VolumeProfile sub-assets at runtime.
    /// </summary>
    public sealed class GhibliVolumeDirector : MonoBehaviour
    {
        private static readonly Color CoolIndigoVignetteColor = new Color(0.11f, 0.17f, 0.28f, 1.0f);
        private static readonly Color DayFilterColor = new Color(1.00f, 0.995f, 0.980f, 1.0f);
        private static readonly Color DawnFilterColor = new Color(1.00f, 0.965f, 0.930f, 1.0f);
        private static readonly Color GoldenSunsetFilterColor = new Color(1.00f, 0.945f, 0.875f, 1.0f);
        private static readonly Color NightFilterColor = new Color(0.92f, 0.95f, 1.00f, 1.0f);

        [SerializeField] private Volume globalVolume;
        [SerializeField] private GhibliAtmosphereController atmosphere;

        private VolumeProfile _boundProfile;
        private VolumeProfile _ownedRuntimeProfile;
        private Bloom _bloom;
        private Tonemapping _tonemapping;
        private ColorAdjustments _colorAdjustments;
        private Vignette _vignette;

        private bool _overridesReady;
        private bool _searchedSceneRefs;
        private bool _isHeadlessMode;
        private bool _hasStepped;
        private int _qualityLevel = 2;

        // Smoothed grading state (strictly value types — 0 B per-frame GC)
        private float _curBloomIntensity = 0.24f;
        private float _curContrast = 7.0f;
        private float _curSaturation = 6.0f;
        private float _curPostExposure = 0.04f;
        private float _curVignetteIntensity = 0.12f;
        private Color _curColorFilter = DayFilterColor;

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

            // Diurnal Kazuo Oga grading targets synchronized with ghibli_vfx_spec.json
            float targetBloom;
            float targetVignette;
            float targetContrast;
            float targetSaturation;
            float targetExposure;
            Color targetFilter;

            switch (diurnal)
            {
                case "dawn":
                    targetBloom = 0.30f;
                    targetVignette = 0.15f;
                    targetContrast = 6.5f;
                    targetSaturation = 8.0f;
                    targetExposure = 0.02f;
                    targetFilter = DawnFilterColor;
                    break;
                case "golden_sunset":
                    targetBloom = 0.34f;
                    targetVignette = 0.17f;
                    targetContrast = 9.0f;
                    targetSaturation = 10.0f;
                    targetExposure = 0.05f;
                    targetFilter = GoldenSunsetFilterColor;
                    break;
                case "night":
                    targetBloom = 0.42f;
                    targetVignette = 0.22f;
                    targetContrast = 6.0f;
                    targetSaturation = 4.0f;
                    targetExposure = -0.04f;
                    targetFilter = NightFilterColor;
                    break;
                default: // "day"
                    targetBloom = 0.24f;
                    targetVignette = 0.12f;
                    targetContrast = 7.0f;
                    targetSaturation = 6.0f;
                    targetExposure = 0.04f;
                    targetFilter = DayFilterColor;
                    break;
            }

            // Weather & twilight modulations (mist softens contrast; dusk/nocturnal deepens indigo vignette)
            float mistSoften = Mathf.Clamp01((mist - 0.06f) / 0.76f);
            targetBloom += mistSoften * 0.05f + nocturnal * 0.04f;
            targetContrast -= mistSoften * 3.2f;
            targetSaturation -= mistSoften * 2.5f;
            targetVignette = Mathf.Clamp(targetVignette + (1.0f - dayFactor) * 0.035f + nocturnal * 0.025f, 0.08f, 0.26f);

            float clampedDt = Mathf.Clamp(dt, 0f, 0.1f);
            float blend = (!_hasStepped || clampedDt <= 0f)
                ? 1.0f
                : 1.0f - Mathf.Exp(-4.5f * clampedDt);
            _hasStepped = true;

            _curBloomIntensity = Mathf.Lerp(_curBloomIntensity, targetBloom, blend);
            _curContrast = Mathf.Lerp(_curContrast, targetContrast, blend);
            _curSaturation = Mathf.Lerp(_curSaturation, targetSaturation, blend);
            _curPostExposure = Mathf.Lerp(_curPostExposure, targetExposure, blend);
            _curVignetteIntensity = Mathf.Lerp(_curVignetteIntensity, targetVignette, blend);
            _curColorFilter.r = Mathf.Lerp(_curColorFilter.r, targetFilter.r, blend);
            _curColorFilter.g = Mathf.Lerp(_curColorFilter.g, targetFilter.g, blend);
            _curColorFilter.b = Mathf.Lerp(_curColorFilter.b, targetFilter.b, blend);
            _curColorFilter.a = 1.0f;

            // Quality-tier scaling: 0 = Fast (no Bloom/Vignette), 1 = Balanced (light Bloom + ColorAdj), 2 = High (full HDR Bloom + Vignette)
            if (_bloom != null && _qualityLevel >= 1)
            {
                float qualityBloomScale = _qualityLevel == 1 ? 0.65f : 1.0f;
                float finalBloom = Mathf.Clamp((_curBloomIntensity + lightning * 0.14f) * qualityBloomScale, 0.0f, 0.72f);
                if (Mathf.Abs(_bloom.intensity.value - finalBloom) > 1e-4f)
                {
                    _bloom.intensity.value = finalBloom;
                }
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
                Color curFilt = _colorAdjustments.colorFilter.value;
                if (Mathf.Abs(curFilt.r - _curColorFilter.r) > 1e-4f
                    || Mathf.Abs(curFilt.g - _curColorFilter.g) > 1e-4f
                    || Mathf.Abs(curFilt.b - _curColorFilter.b) > 1e-4f)
                {
                    _colorAdjustments.colorFilter.value = _curColorFilter;
                }
            }

            if (_vignette != null && _qualityLevel >= 2)
            {
                if (Mathf.Abs(_vignette.intensity.value - _curVignetteIntensity) > 1e-4f)
                {
                    _vignette.intensity.value = _curVignetteIntensity;
                }
            }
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
            _bloom.threshold.value = 1.02f;
            _bloom.intensity.overrideState = true;
            _bloom.intensity.value = _curBloomIntensity;
            _bloom.scatter.overrideState = true;
            _bloom.scatter.value = 0.65f;

            if (!profile.TryGet(out _tonemapping) || _tonemapping == null)
            {
                _tonemapping = profile.Add<Tonemapping>(overrides: true);
            }
            _tonemapping.mode.overrideState = true;
            _tonemapping.mode.value = TonemappingMode.ACES;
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

            if (!profile.TryGet(out _vignette) || _vignette == null)
            {
                _vignette = profile.Add<Vignette>(overrides: true);
            }
            _vignette.color.overrideState = true;
            _vignette.color.value = CoolIndigoVignetteColor;
            _vignette.intensity.overrideState = true;
            _vignette.intensity.value = _curVignetteIntensity;
            _vignette.smoothness.overrideState = true;
            _vignette.smoothness.value = 0.45f;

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
                _bloom.threshold.value = _qualityLevel == 1 ? 1.04f : 1.02f;
                _bloom.scatter.value = _qualityLevel == 1 ? 0.58f : 0.65f;
            }

            if (_tonemapping != null)
            {
                _tonemapping.active = true;
                _tonemapping.mode.value = TonemappingMode.ACES;
            }

            if (_colorAdjustments != null)
            {
                _colorAdjustments.active = true;
            }

            if (_vignette != null)
            {
                _vignette.active = _qualityLevel >= 2;
                _vignette.color.value = CoolIndigoVignetteColor;
            }
        }
    }
}
