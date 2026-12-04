using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.Atmosphere
{
    /// <summary>
    /// Drives the 4 Studio Ghibli diurnal presets (dawn, day, golden_sunset, night)
    /// and 6 authentic Northern Vietnam / Tuyên Quang subtropical highland weather states
    /// (clear, sunny_breeze, morning_valley_mist, sun_shower_rainbow, tropical_rain, monsoon_storm).
    /// Zero snow/blizzard presets (climatically faithful to Na Hang).
    /// Pushes true Linear-space Kazuo Oga pigments to global shader uniforms in O(1) time per frame
    /// with strictly zero per-frame managed heap allocations.
    /// </summary>
    public sealed class GhibliAtmosphereController : MonoBehaviour
    {
        private static readonly int IdTime = Shader.PropertyToID("_FreeGuyTime");
        private static readonly int IdSunDir = Shader.PropertyToID("_FreeGuySunDir");
        private static readonly int IdSunColor = Shader.PropertyToID("_FreeGuySunColor");
        private static readonly int IdSkyZenith = Shader.PropertyToID("_FreeGuySkyZenith");
        private static readonly int IdSkyMid = Shader.PropertyToID("_FreeGuySkyMid");
        private static readonly int IdSkyHorizon = Shader.PropertyToID("_FreeGuySkyHorizon");
        private static readonly int IdCloudTop = Shader.PropertyToID("_FreeGuyCloudTop");
        private static readonly int IdCloudUnderside = Shader.PropertyToID("_FreeGuyCloudUnderside");
        private static readonly int IdDayFactor = Shader.PropertyToID("_FreeGuyDayFactor");
        private static readonly int IdWetness = Shader.PropertyToID("_FreeGuyWetness");
        private static readonly int IdWindParams = Shader.PropertyToID("_FreeGuyWindParams");
        private static readonly int IdMistDensity = Shader.PropertyToID("_FreeGuyMistDensity");
        private static readonly int IdRiverBaseY = Shader.PropertyToID("_FreeGuyRiverBaseY");
        private static readonly int IdWeatherParams = Shader.PropertyToID("_FreeGuyWeatherParams");
        private static readonly int IdAtmosphereExtra = Shader.PropertyToID("_FreeGuyAtmosphereExtra");
        private static readonly int IdNoiseLut = Shader.PropertyToID("_FreeGuyNoiseLUT");
        private static readonly int IdNoiseLutReady = Shader.PropertyToID("_FreeGuyNoiseLutReady");
        private static readonly int IdVoronoiLut = Shader.PropertyToID("_FreeGuyVoronoiLUT");
        private static readonly int IdVoronoiLutReady = Shader.PropertyToID("_FreeGuyVoronoiLutReady");
        private static readonly int IdSkyCathedralLut = Shader.PropertyToID("_FreeGuySkyCathedralLUT");
        private static readonly int IdSkyLutReady = Shader.PropertyToID("_FreeGuySkyLutReady");
        private static Texture2D _sharedSkyCathedralLut;
        private static Texture2D _sharedVoronoiLut;

        // Overcast monsoon slate-jade desaturation targets (sRGB)
        private static readonly Color OvercastSlateZenith = SrgbHex(0x4A, 0x5F, 0x78);
        private static readonly Color OvercastSlateMid = SrgbHex(0x6C, 0x82, 0x96);
        private static readonly Color OvercastJadeHorizon = SrgbHex(0x9A, 0xB0, 0xB5);
        private static readonly Color OvercastCloudTop = SrgbHex(0xAE, 0xBB, 0xC9);
        private static readonly Color OvercastCloudBelly = SrgbHex(0x5A, 0x6B, 0x82);

        [SerializeField] private Light directionalSunLight;
        [SerializeField] private ParticleSystem rainParticleSystem;
        [SerializeField] private Texture2D noiseLutTexture;
        [SerializeField] private float riverBaseY = 42.0f;

        private string _diurnalPreset = "day";
        private string _weatherPreset = "clear";

        // sRGB state converted cleanly to Linear when pushing global shader vectors
        private Vector3 _sunDir = new Vector3(0.54f, 0.72f, 0.43f).normalized;
        private Color _sunColor = SrgbHex(0xFF, 0xF3, 0xD1);
        private float _sunLightIntensity = 1.32f;
        private Color _skyZenith = SrgbHex(0x21, 0x72, 0xCC);
        private Color _skyMid = SrgbHex(0x5D, 0xB4, 0xF0);
        private Color _skyHorizon = SrgbHex(0xD2, 0xF0, 0xF7);
        private Color _hemiSky = SrgbHex(0x6E, 0xC2, 0xF7);
        private Color _hemiGround = SrgbHex(0x3D, 0x87, 0x68);
        private Color _cloudTop = SrgbHex(0xFF, 0xFD, 0xF6);
        private Color _cloudUnderside = SrgbHex(0x94, 0xAE, 0xE0);

        private float _dayFactor = 1.0f;
        private float _wetness = 0.0f;
        private float _clearWindStrength = 0.46f;
        private float _sunnyBreezeWindStrength = 0.68f;
        private Vector2 _defaultWindDir = new Vector2(0.82f, 0.57f).normalized;
        private float _windStrength = 0.46f;
        private Vector2 _windDir = new Vector2(0.82f, 0.57f).normalized;
        private float _mistDensity = 0.03f;
        private float _rainIntensity = 0.0f;
        private float _rainbowIntensity = 0.0f;
        private float _starIntensity = 0.0f;
        private float _cloudCoverageScale = 1.0f;
        private float _nocturnalGlow = 0.0f;
        private float _overcastDesat = 0.0f;
        private float _lightningChance = 0.0f;
        private float _lightningFlash = 0.0f;

        private bool _searchedDirectionalLight;
        private Transform _rainFollowTransform;
        private Material _runtimeRainMaterial;
        private bool _noiseLutBound;
        private Texture2D _runtimeFallbackNoiseLut;
        private bool _staticGlobalsDirty = true;
        private float _lastPushedLightningFlash = -1.0f;

        public string CurrentDiurnalPreset => _diurnalPreset;
        public string CurrentWeatherPreset => _weatherPreset;
        public Vector2 WindDirection => _windDir;
        public float WindStrength => _windStrength;
        public float DayFactor => _dayFactor;
        public float Wetness => _wetness;
        public float MistDensity => _mistDensity;
        public float RainIntensity => _rainIntensity;
        public float NocturnalGlowFactor => _nocturnalGlow;
        public float LightningFlash => _lightningFlash;

        private void Awake()
        {
            EnsureNoiseLutBound();
            ApplyPresets(_diurnalPreset, _weatherPreset);
        }

        public void EnsureNoiseLutBound()
        {
            if (_sharedSkyCathedralLut == null)
            {
                _sharedSkyCathedralLut = BuildSkyCathedralLutTexture();
            }
            if (_sharedSkyCathedralLut != null)
            {
                Shader.SetGlobalTexture(IdSkyCathedralLut, _sharedSkyCathedralLut);
                Shader.SetGlobalFloat(IdSkyLutReady, 1.0f);
            }

            if (_sharedVoronoiLut == null)
            {
                _sharedVoronoiLut = BuildSeamlessVoronoiLutTexture();
            }
            if (_sharedVoronoiLut != null)
            {
                Shader.SetGlobalTexture(IdVoronoiLut, _sharedVoronoiLut);
                Shader.SetGlobalFloat(IdVoronoiLutReady, 1.0f);
            }

            if (_noiseLutBound && noiseLutTexture != null)
            {
                return;
            }
            if (noiseLutTexture == null)
            {
                if (_runtimeFallbackNoiseLut == null)
                {
                    _runtimeFallbackNoiseLut = BuildSeamlessNoiseLutTexture();
                }
                noiseLutTexture = _runtimeFallbackNoiseLut;
            }
            if (noiseLutTexture != null)
            {
                Shader.SetGlobalTexture(IdNoiseLut, noiseLutTexture);
                Shader.SetGlobalFloat(IdNoiseLutReady, 1.0f);
                _noiseLutBound = true;
            }
        }

        private void OnDestroy()
        {
            if (_runtimeFallbackNoiseLut != null)
            {
                if (Application.isPlaying)
                {
                    Destroy(_runtimeFallbackNoiseLut);
                }
                else
                {
                    DestroyImmediate(_runtimeFallbackNoiseLut);
                }
                _runtimeFallbackNoiseLut = null;
            }
            if (_runtimeRainMaterial != null)
            {
                if (Application.isPlaying)
                {
                    Destroy(_runtimeRainMaterial);
                }
                else
                {
                    DestroyImmediate(_runtimeRainMaterial);
                }
                _runtimeRainMaterial = null;
            }
        }

        public void SetDiurnalPreset(string presetId)
        {
            if (string.IsNullOrEmpty(presetId))
            {
                return;
            }
            ApplyPresets(presetId, _weatherPreset);
        }

        public void SetWeatherPreset(string weatherId)
        {
            if (string.IsNullOrEmpty(weatherId))
            {
                return;
            }
            ApplyPresets(_diurnalPreset, weatherId);
        }

        public void ConfigureSharedWindSpec(float clearWindStrength, float sunnyBreezeWindStrength, Vector2 defaultWindDirXZ)
        {
            if (clearWindStrength > 0.01f)
            {
                _clearWindStrength = clearWindStrength;
            }
            if (sunnyBreezeWindStrength > 0.01f)
            {
                _sunnyBreezeWindStrength = sunnyBreezeWindStrength;
            }
            if (defaultWindDirXZ.sqrMagnitude > 0.0001f)
            {
                _defaultWindDir = defaultWindDirXZ.normalized;
            }
            ApplyPresets(_diurnalPreset, _weatherPreset);
        }

        public void ApplyPresets(string diurnalId, string weatherId)
        {
            _diurnalPreset = NormalizeDiurnal(diurnalId);
            _weatherPreset = NormalizeWeather(weatherId);

            // 1. Base Studio Ghibli / Kazuo Oga Diurnal Palette (4 canonical states)
            float baseMist;
            float baseNocturnal;
            float baseStar;
            float baseSunIntensity;

            switch (_diurnalPreset)
            {
                case "dawn":
                    // Warm peach-rose horizon + periwinkle sky + gentle morning valley mist
                    _sunDir = new Vector3(0.78f, 0.31f, 0.32f).normalized;
                    _sunColor = SrgbHex(0xFF, 0xC8, 0x96);
                    baseSunIntensity = 1.08f;
                    _skyZenith = SrgbHex(0x2C, 0x62, 0xAB);
                    _skyMid = SrgbHex(0x6E, 0xA8, 0xDE);
                    _skyHorizon = SrgbHex(0xFF, 0xD2, 0xB3);
                    _hemiSky = SrgbHex(0x7A, 0xB2, 0xEB);
                    _hemiGround = SrgbHex(0x3B, 0x73, 0x62);
                    _cloudTop = SrgbHex(0xFF, 0xEF, 0xE0);
                    _cloudUnderside = SrgbHex(0x8D, 0xA4, 0xD4);
                    _dayFactor = 0.72f;
                    baseStar = 0.10f;
                    baseNocturnal = 0.32f;
                    baseMist = 0.14f;
                    break;

                case "golden_sunset":
                    // Luminous apricot-gold sunlit crowns contrasting against cool cobalt-cerulean shadows
                    _sunDir = new Vector3(-0.75f, 0.28f, -0.48f).normalized;
                    _sunColor = SrgbHex(0xFF, 0xB6, 0x64);
                    baseSunIntensity = 1.18f;
                    _skyZenith = SrgbHex(0x1F, 0x50, 0x9C);
                    _skyMid = SrgbHex(0x56, 0x88, 0xCC);
                    _skyHorizon = SrgbHex(0xFF, 0xAD, 0x73);
                    _hemiSky = SrgbHex(0x6A, 0x9B, 0xE6);
                    _hemiGround = SrgbHex(0x35, 0x69, 0x63);
                    _cloudTop = SrgbHex(0xFF, 0xE0, 0xBA);
                    _cloudUnderside = SrgbHex(0x7F, 0x93, 0xC7);
                    _dayFactor = 0.62f;
                    baseStar = 0.14f;
                    baseNocturnal = 0.56f;
                    baseMist = 0.05f;
                    break;

                case "night":
                    // Moonlit indigo Studio Ghibli night — rich cerulean-indigo, never pitch-black #000000!
                    _sunDir = new Vector3(-0.46f, 0.64f, 0.61f).normalized;
                    _sunColor = SrgbHex(0x8F, 0xB4, 0xE8);
                    baseSunIntensity = 0.36f;
                    _skyZenith = SrgbHex(0x0E, 0x1F, 0x40);
                    _skyMid = SrgbHex(0x1A, 0x35, 0x63);
                    _skyHorizon = SrgbHex(0x2A, 0x4D, 0x7A);
                    _hemiSky = SrgbHex(0x32, 0x56, 0x8F);
                    _hemiGround = SrgbHex(0x1C, 0x33, 0x33);
                    _cloudTop = SrgbHex(0x64, 0x82, 0xB0);
                    _cloudUnderside = SrgbHex(0x2D, 0x42, 0x6B);
                    _dayFactor = 0.06f;
                    baseStar = 1.0f;
                    baseNocturnal = 1.0f;
                    baseMist = 0.06f;
                    break;

                default: // "day"
                    // Radiant Miyazaki summer sky: deep cerulean-cobalt (#2172cc) -> azure (#5db4f0) -> creamy-aqua (#d2f0f7)
                    _sunDir = new Vector3(0.54f, 0.72f, 0.43f).normalized;
                    _sunColor = SrgbHex(0xFF, 0xF3, 0xD1);
                    baseSunIntensity = 1.32f;
                    _skyZenith = SrgbHex(0x21, 0x72, 0xCC);
                    _skyMid = SrgbHex(0x5D, 0xB4, 0xF0);
                    _skyHorizon = SrgbHex(0xD2, 0xF0, 0xF7);
                    _hemiSky = SrgbHex(0x6E, 0xC2, 0xF7);
                    _hemiGround = SrgbHex(0x3D, 0x87, 0x68);
                    _cloudTop = SrgbHex(0xFF, 0xFD, 0xF6);
                    _cloudUnderside = SrgbHex(0x94, 0xAE, 0xE0);
                    _dayFactor = 1.0f;
                    baseStar = 0.0f;
                    baseNocturnal = 0.0f;
                    baseMist = 0.025f;
                    break;
            }

            // 2. Climate-Authentic Northern Vietnam / Na Hang Weather State (6 canonical states)
            float weatherMist;
            float sunAtten;

            switch (_weatherPreset)
            {
                case "sunny_breeze":
                    _windStrength = _sunnyBreezeWindStrength;
                    _windDir = new Vector2(0.85f, 0.52f).normalized;
                    weatherMist = 0.03f;
                    _wetness = 0.0f;
                    _rainIntensity = 0.0f;
                    _rainbowIntensity = 0.0f;
                    _cloudCoverageScale = 1.04f;
                    _overcastDesat = 0.0f;
                    sunAtten = 1.02f;
                    _lightningChance = 0.0f;
                    break;

                case "morning_valley_mist":
                    _windStrength = 0.24f;
                    _windDir = new Vector2(0.76f, 0.65f).normalized;
                    weatherMist = 0.82f;
                    _wetness = 0.18f;
                    _rainIntensity = 0.0f;
                    _rainbowIntensity = 0.0f;
                    _cloudCoverageScale = 0.96f;
                    _overcastDesat = 0.16f;
                    sunAtten = 0.88f;
                    _lightningChance = 0.0f;
                    break;

                case "sun_shower_rainbow":
                    _windStrength = 0.46f;
                    _windDir = new Vector2(0.80f, 0.60f).normalized;
                    weatherMist = 0.22f;
                    _wetness = 0.48f;
                    _rainIntensity = 0.34f;
                    _rainbowIntensity = 0.88f * Mathf.Max(0.0f, _dayFactor - 0.15f);
                    _cloudCoverageScale = 1.02f;
                    _overcastDesat = 0.12f;
                    sunAtten = 0.94f;
                    _lightningChance = 0.0f;
                    break;

                case "tropical_rain":
                    _windStrength = 0.64f;
                    _windDir = new Vector2(0.78f, 0.62f).normalized;
                    weatherMist = 0.56f;
                    _wetness = 0.86f;
                    _rainIntensity = 0.78f;
                    _rainbowIntensity = 0.0f;
                    _cloudCoverageScale = 1.28f;
                    _overcastDesat = 0.56f;
                    sunAtten = 0.54f;
                    _lightningChance = 0.0f;
                    break;

                case "monsoon_storm":
                    _windStrength = 0.96f;
                    _windDir = new Vector2(0.72f, 0.69f).normalized;
                    weatherMist = 0.68f;
                    _wetness = 1.0f;
                    _rainIntensity = 1.0f;
                    _rainbowIntensity = 0.0f;
                    _cloudCoverageScale = 1.45f;
                    _overcastDesat = 0.78f;
                    sunAtten = 0.36f;
                    _lightningChance = 1.0f;
                    break;

                default: // "clear"
                    _windStrength = _clearWindStrength;
                    _windDir = _defaultWindDir;
                    weatherMist = 0.03f;
                    _wetness = 0.0f;
                    _rainIntensity = 0.0f;
                    _rainbowIntensity = 0.0f;
                    _cloudCoverageScale = 0.92f;
                    _overcastDesat = 0.0f;
                    sunAtten = 1.0f;
                    _lightningChance = 0.0f;
                    break;
            }

            // 3. Composite Diurnal x Weather State
            float dayDesat = _overcastDesat * Mathf.Clamp01(_dayFactor + 0.15f);
            _skyZenith = Color.Lerp(_skyZenith, OvercastSlateZenith, dayDesat);
            _skyMid = Color.Lerp(_skyMid, OvercastSlateMid, dayDesat);
            _skyHorizon = Color.Lerp(_skyHorizon, OvercastJadeHorizon, dayDesat);
            _cloudTop = Color.Lerp(_cloudTop, OvercastCloudTop, dayDesat * 0.72f);
            _cloudUnderside = Color.Lerp(_cloudUnderside, OvercastCloudBelly, dayDesat * 0.72f);
            _hemiSky = Color.Lerp(_hemiSky, OvercastSlateMid, _overcastDesat * 0.60f);

            _sunLightIntensity = baseSunIntensity * sunAtten;
            _dayFactor = _dayFactor * (1.0f - _overcastDesat * 0.22f);
            _mistDensity = Mathf.Max(baseMist, weatherMist);
            _starIntensity = baseStar * (1.0f - _overcastDesat * 0.92f);
            _nocturnalGlow = Mathf.Clamp01(baseNocturnal + _overcastDesat * 0.22f);
            _lightningFlash = 0.0f;

            // 4. Synchronize URP Directional Light & Trilight Ambient
            EnsureDirectionalLightReference();
            if (directionalSunLight != null)
            {
                directionalSunLight.transform.rotation = Quaternion.LookRotation(-_sunDir, Vector3.up);
                directionalSunLight.color = _sunColor;
                directionalSunLight.intensity = _sunLightIntensity;
                directionalSunLight.shadowStrength = Mathf.Lerp(0.78f, 0.38f, _overcastDesat);
            }

            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = _hemiSky;
            RenderSettings.ambientEquatorColor = Color.Lerp(_skyHorizon, _hemiSky, 0.45f);
            RenderSettings.ambientGroundColor = _hemiGround;

            UpdateRainParticlePlayback();
            _staticGlobalsDirty = true;
            PushShaderGlobals(Application.isPlaying ? Time.time : 0.0f);
        }

        private void Update()
        {
            float t = Time.time;

            // Deterministic distant monsoon sheet-lightning flicker (zero GC, zero RNG state)
            if (_lightningChance > 0.01f)
            {
                float waveA = Mathf.Sin(t * 1.73f) * Mathf.Sin(t * 4.19f + 1.2f);
                float spike = Mathf.Max(0.0f, (waveA - 0.86f) / 0.14f);
                float flutter = 0.6f + 0.4f * Mathf.Sin(t * 29.0f);
                _lightningFlash = spike * spike * flutter * _lightningChance;
            }
            else
            {
                _lightningFlash = 0.0f;
            }

            if (_rainIntensity > 0.01f && _rainFollowTransform != null)
            {
                Camera cam = Camera.main;
                if (cam != null)
                {
                    Vector3 cp = cam.transform.position;
                    _rainFollowTransform.position = new Vector3(cp.x, cp.y + 28.0f, cp.z);
                }
            }

            if (_staticGlobalsDirty)
            {
                PushShaderGlobals(t);
            }
            else
            {
                Shader.SetGlobalFloat(IdTime, t);
                if (Mathf.Abs(_lightningFlash - _lastPushedLightningFlash) > 0.0005f)
                {
                    _lastPushedLightningFlash = _lightningFlash;
                    Shader.SetGlobalVector(
                        IdAtmosphereExtra,
                        new Vector4(_nocturnalGlow, _lightningFlash, _overcastDesat, 1.0f));
                }
            }
        }

        public void PushShaderGlobals(float timeSec)
        {
            _staticGlobalsDirty = false;
            _lastPushedLightningFlash = _lightningFlash;
            Shader.SetGlobalFloat(IdTime, timeSec);
            Shader.SetGlobalVector(IdSunDir, new Vector4(_sunDir.x, _sunDir.y, _sunDir.z, 0f));

            // Explicitly convert sRGB palette colors to Linear when ColorSpace.Linear is active!
            Vector4 sunLinear = ToShaderColorVector(_sunColor, _sunLightIntensity);
            Shader.SetGlobalVector(IdSunColor, sunLinear);
            Shader.SetGlobalVector(IdSkyZenith, ToShaderColorVector(_skyZenith, 1f));
            Shader.SetGlobalVector(IdSkyMid, ToShaderColorVector(_skyMid, 1f));
            Shader.SetGlobalVector(IdSkyHorizon, ToShaderColorVector(_skyHorizon, 1f));
            Shader.SetGlobalVector(IdCloudTop, ToShaderColorVector(_cloudTop, 1f));
            Shader.SetGlobalVector(IdCloudUnderside, ToShaderColorVector(_cloudUnderside, 1f));

            Shader.SetGlobalFloat(IdDayFactor, _dayFactor);
            Shader.SetGlobalFloat(IdWetness, _wetness);
            Shader.SetGlobalVector(IdWindParams, new Vector4(_windDir.x, _windDir.y, _windStrength, 0f));
            Shader.SetGlobalFloat(IdMistDensity, _mistDensity);
            Shader.SetGlobalFloat(IdRiverBaseY, riverBaseY);
            Shader.SetGlobalVector(
                IdWeatherParams,
                new Vector4(_rainIntensity, _rainbowIntensity, _starIntensity, _cloudCoverageScale));
            Shader.SetGlobalVector(
                IdAtmosphereExtra,
                new Vector4(_nocturnalGlow, _lightningFlash, _overcastDesat, 1.0f));
        }

        public static string NormalizeDiurnal(string raw)
        {
            if (string.IsNullOrEmpty(raw))
            {
                return "day";
            }
            switch (raw.Trim().ToLowerInvariant())
            {
                case "dawn":
                case "morning":
                case "sunrise":
                    return "dawn";
                case "sunset":
                case "golden_sunset":
                case "dusk":
                case "golden_hour":
                    return "golden_sunset";
                case "night":
                case "evening":
                case "midnight":
                    return "night";
                default:
                    return "day";
            }
        }

        public static string NormalizeWeather(string raw)
        {
            if (string.IsNullOrEmpty(raw))
            {
                return "clear";
            }
            switch (raw.Trim().ToLowerInvariant())
            {
                case "sunny_breeze":
                case "partly_cloudy":
                case "breeze":
                case "cloudy":
                    return "sunny_breeze";
                case "morning_valley_mist":
                case "mountain_mist":
                case "valley_mist":
                case "mist":
                case "fog":
                    return "morning_valley_mist";
                case "sun_shower_rainbow":
                case "clearing_after_rain":
                case "sun_shower":
                case "rainbow":
                    return "sun_shower_rainbow";
                case "tropical_rain":
                case "drizzle":
                case "light_rain":
                case "rain":
                    return "tropical_rain";
                case "monsoon_storm":
                case "monsoon_rain":
                case "heavy_rain":
                case "storm":
                case "monsoon":
                    return "monsoon_storm";
                default:
                    return "clear";
            }
        }

        private void EnsureDirectionalLightReference()
        {
            if (directionalSunLight != null || _searchedDirectionalLight)
            {
                return;
            }
            _searchedDirectionalLight = true;
            Light[] lights = FindObjectsByType<Light>(FindObjectsSortMode.None);
            for (int i = 0; i < lights.Length; i++)
            {
                if (lights[i] != null && lights[i].type == LightType.Directional)
                {
                    directionalSunLight = lights[i];
                    break;
                }
            }
        }

        private void UpdateRainParticlePlayback()
        {
            bool shouldRain = _rainIntensity > 0.05f;
            if (shouldRain && rainParticleSystem == null && Application.isPlaying)
            {
                BuildRuntimeRainParticleSystem();
            }

            if (rainParticleSystem == null)
            {
                return;
            }

            if (shouldRain)
            {
                ParticleSystem.EmissionModule emission = rainParticleSystem.emission;
                emission.rateOverTime = Mathf.Lerp(180f, 950f, _rainIntensity);

                ParticleSystem.VelocityOverLifetimeModule vel = rainParticleSystem.velocityOverLifetime;
                vel.enabled = true;
                vel.space = ParticleSystemSimulationSpace.World;
                vel.x = -_windDir.x * (4.0f + 9.0f * _windStrength);
                vel.y = -(32.0f + 16.0f * _rainIntensity);
                vel.z = -_windDir.y * (4.0f + 9.0f * _windStrength);

                if (!rainParticleSystem.isPlaying)
                {
                    rainParticleSystem.Play();
                }
            }
            else if (rainParticleSystem.isPlaying)
            {
                rainParticleSystem.Stop();
            }
        }

        private void BuildRuntimeRainParticleSystem()
        {
            Shader rainShader = Shader.Find("FreeGuy/GhibliVfxBillboards");
            bool usingVfxBillboards = rainShader != null;
            if (!usingVfxBillboards)
            {
                rainShader = Shader.Find("FreeGuy/GhibliSpillwayFoam");
            }
            if (rainShader == null)
            {
                return;
            }

            GameObject rainGo = new GameObject("RuntimeTropicalRainStreaks");
            rainGo.transform.SetParent(transform, worldPositionStays: false);
            _rainFollowTransform = rainGo.transform;

            rainParticleSystem = rainGo.AddComponent<ParticleSystem>();
            rainParticleSystem.Stop(withChildren: true, ParticleSystemStopBehavior.StopEmittingAndClear);

            ParticleSystem.MainModule main = rainParticleSystem.main;
            main.loop = true;
            main.playOnAwake = false;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.startLifetime = 1.6f;
            main.startSpeed = 0.0f;
            main.startSize = 0.075f;
            main.maxParticles = 1600;
            main.startColor = new Color(0.86f, 0.94f, 0.98f, 0.55f);

            ParticleSystem.ShapeModule shape = rainParticleSystem.shape;
            shape.enabled = true;
            shape.shapeType = ParticleSystemShapeType.Box;
            shape.scale = new Vector3(135f, 4f, 135f);

            ParticleSystemRenderer psr = rainGo.GetComponent<ParticleSystemRenderer>();
            if (psr != null)
            {
                psr.renderMode = ParticleSystemRenderMode.Stretch;
                psr.velocityScale = 0.055f;
                psr.lengthScale = 3.2f;
                psr.shadowCastingMode = ShadowCastingMode.Off;
                psr.receiveShadows = false;
                _runtimeRainMaterial = new Material(rainShader) { name = "Runtime_GhibliRainMat" };
                if (usingVfxBillboards)
                {
                    if (_runtimeRainMaterial.HasProperty("_VfxMode")) _runtimeRainMaterial.SetFloat("_VfxMode", 5.0f);
                    if (_runtimeRainMaterial.HasProperty("_SrcBlend")) _runtimeRainMaterial.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
                    if (_runtimeRainMaterial.HasProperty("_DstBlend")) _runtimeRainMaterial.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
                }
                psr.sharedMaterial = _runtimeRainMaterial;
            }
        }

        public static Texture2D BuildSeamlessNoiseLutTexture()
        {
            const int size = 256;
            const float period = 32.0f;

            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, mipChain: false, linear: true)
            {
                name = "FreeGuy_SeamlessNoiseLUT",
                wrapMode = TextureWrapMode.Repeat,
                filterMode = FilterMode.Bilinear
            };

            Color32[] pixels = new Color32[size * size];
            for (int py = 0; py < size; py++)
            {
                float y = (py / (float)size) * period;
                for (int px = 0; px < size; px++)
                {
                    float x = (px / (float)size) * period;

                    float r = PeriodicValueNoise(x, y, 32, 32, 11u);
                    float g = 0.54f * PeriodicValueNoise(x, y, 32, 32, 23u)
                            + 0.29f * PeriodicValueNoise(x, y, 64, 64, 59u)
                            + 0.17f * PeriodicValueNoise(x, y, 128, 128, 97u);
                    float b = 0.62f * (0.58f * PeriodicValueNoise(x, y, 32, 32, 131u)
                                     + 0.42f * PeriodicValueNoise(x, y, 64, 64, 173u))
                            + 0.38f * PeriodicValueNoise(x, y, 256, 128, 211u);
                    float a = PeriodicVoronoi(x, y, 32);

                    pixels[py * size + px] = new Color32(
                        ToByte01(r),
                        ToByte01(g),
                        ToByte01(b),
                        ToByte01(a));
                }
            }

            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: false, makeNoLongerReadable: false);
            return tex;
        }

        /// <summary>
        /// Bakes a seamless 256x256 periodic 16x16-cell Voronoi LUT (R=edgeDist/0.8, G=cellHash,
        /// B=pillowGrad.x*0.5+0.5, A=pillowGrad.y*0.5+0.5) replacing 3x3 nested ALU sqrt loops in
        /// GhibliTerrain, GhibliGouacheLit, and GhibliWaterBeerLambert with a single bilinear tap.
        /// </summary>
        public static Texture2D BuildSeamlessVoronoiLutTexture()
        {
            const int size = 256;
            const int periodInt = 16;
            const float jitter = 0.80f;

            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, mipChain: false, linear: true)
            {
                name = "FreeGuy_SeamlessVoronoiLUT_256",
                wrapMode = TextureWrapMode.Repeat,
                filterMode = FilterMode.Bilinear
            };

            Color32[] pixels = new Color32[size * size];
            for (int py = 0; py < size; py++)
            {
                float y = ((py + 0.5f) / size) * periodInt;
                int iy = Mathf.FloorToInt(y);
                float fy = y - iy;

                for (int px = 0; px < size; px++)
                {
                    float x = ((px + 0.5f) / size) * periodInt;
                    int ix = Mathf.FloorToInt(x);
                    float fx = x - ix;

                    float d1 = 8.0f;
                    float d2 = 8.0f;
                    float bestHash = 0.5f;
                    float bestDx = 0.0f;
                    float bestDy = 0.0f;

                    for (int dj = -1; dj <= 1; dj++)
                    {
                        int cy = WrapMod(iy + dj, periodInt);
                        for (int di = -1; di <= 1; di++)
                        {
                            int cx = WrapMod(ix + di, periodInt);
                            float rx = PeriodicHash21(cx, cy, 521u);
                            float ry = PeriodicHash21(cx, cy, 733u);
                            float sx = di + 0.5f + (rx - 0.5f) * jitter;
                            float sy = dj + 0.5f + (ry - 0.5f) * jitter;
                            float dx = fx - sx;
                            float dy = fy - sy;
                            float dist = Mathf.Sqrt(dx * dx + dy * dy);
                            if (dist < d1)
                            {
                                d2 = d1;
                                d1 = dist;
                                bestDx = dx;
                                bestDy = dy;
                                float hMix = rx * 0.63f + ry * 0.37f;
                                bestHash = hMix - Mathf.Floor(hMix);
                            }
                            else if (dist < d2)
                            {
                                d2 = dist;
                            }
                        }
                    }

                    float edgeDist = Mathf.Max(0.0f, d2 - d1);
                    pixels[py * size + px] = new Color32(
                        ToByte01(edgeDist * 1.25f),         // [0..0.8] -> [0..1]
                        ToByte01(bestHash),                 // [0..1]
                        ToByte01(bestDx * 0.5f + 0.5f),     // [-1..1] -> [0..1]
                        ToByte01(bestDy * 0.5f + 0.5f));    // [-1..1] -> [0..1]
                }
            }

            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: false, makeNoLongerReadable: true);
            return tex;
        }

        private static float SkyLutHash21(float px, float py)
        {
            float qx = (px * 234.34f) - Mathf.Floor(px * 234.34f);
            float qy = (py * 435.345f) - Mathf.Floor(py * 435.345f);
            float d = qx * (qx + 34.23f) + qy * (qy + 34.23f);
            float prod = (qx + d) * (qy + d);
            return prod - Mathf.Floor(prod);
        }

        private static float SkyLutNoise(float px, float py)
        {
            float ix = Mathf.Floor(px);
            float iy = Mathf.Floor(py);
            float fx = px - ix;
            float fy = py - iy;
            float ux = fx * fx * (3.0f - 2.0f * fx);
            float uy = fy * fy * (3.0f - 2.0f * fy);
            float a = SkyLutHash21(ix, iy);
            float b = SkyLutHash21(ix + 1f, iy);
            float c = SkyLutHash21(ix, iy + 1f);
            float d = SkyLutHash21(ix + 1f, iy + 1f);
            return Mathf.Lerp(Mathf.Lerp(a, b, ux), Mathf.Lerp(c, d, ux), uy);
        }

        private static float SkyLutFbm3(float px, float py)
        {
            float val = 0f;
            float amp = 0.52f;
            float qx = px;
            float qy = py;
            for (int i = 0; i < 3; i++)
            {
                val += amp * SkyLutNoise(qx, qy);
                float rx = (0.80f * qx - 0.60f * qy) * 2.05f + 13.7f;
                float ry = (0.60f * qx + 0.80f * qy) * 2.05f + 29.3f;
                qx = rx;
                qy = ry;
                amp *= 0.5f;
            }
            return val;
        }

        private static void SkyLutCauliflowerPuff(float px, float py, float radiusScale, out float height, out float nx, out float ny)
        {
            float ipx = Mathf.Floor(px);
            float ipy = Mathf.Floor(py);
            float fpx = px - ipx;
            float fpy = py - ipy;
            float bestHeight = -1f;
            nx = 0f;
            ny = 1f;
            for (int j = -1; j <= 1; j++)
            {
                for (int i = -1; i <= 1; i++)
                {
                    float cx0 = ipx + i;
                    float cy0 = ipy + j;
                    float p3x = (cx0 * 0.1031f) - Mathf.Floor(cx0 * 0.1031f);
                    float p3y = (cy0 * 0.1030f) - Mathf.Floor(cy0 * 0.1030f);
                    float p3z = (cx0 * 0.0973f) - Mathf.Floor(cx0 * 0.0973f);
                    float d = p3x * (p3y + 33.33f) + p3y * (p3z + 33.33f) + p3z * (p3x + 33.33f);
                    float rx = ((p3x + d + p3y + d) * (p3z + d));
                    rx -= Mathf.Floor(rx);
                    float ry = ((p3x + d + p3z + d) * (p3y + d));
                    ry -= Mathf.Floor(ry);

                    float cPosX = i + 0.5f + (rx - 0.5f) * 0.72f;
                    float cPosY = j + 0.5f + (ry - 0.5f) * 0.72f;
                    float sMix = rx * 7.13f + ry * 3.71f;
                    float rad = Mathf.Max(0.05f, radiusScale * (0.76f + 0.44f * (sMix - Mathf.Floor(sMix))));
                    float dx = (fpx - cPosX) / rad;
                    float dy = (fpy - cPosY) / rad;
                    float h = 1.0f - (dx * dx + dy * dy);
                    if (h > bestHeight)
                    {
                        bestHeight = h;
                        nx = dx;
                        ny = dy;
                    }
                }
            }
            height = Mathf.Sqrt(Mathf.Max(0f, bestHeight));
        }

        public static Texture2D BuildSkyCathedralLutTexture()
        {
            const int width = 512;
            const int height = 128;
            Texture2D tex = new Texture2D(width, height, TextureFormat.RGBA32, mipChain: false, linear: true)
            {
                name = "FreeGuy_SkyCathedralLUT_512x128",
                wrapModeU = TextureWrapMode.Repeat,
                wrapModeV = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear
            };

            Color32[] pixels = new Color32[width * height];
            for (int x = 0; x < width; x++)
            {
                float az = ((x + 0.5f) / width - 0.5f) * Mathf.PI * 2.0f;
                float hx = Mathf.Cos(az);
                float hz = Mathf.Sin(az);

                float cathedralMass = SkyLutFbm3(hx * 2.15f, hz * 2.15f);
                float spireRaw = Mathf.Clamp01(SkyLutFbm3(hx * 4.35f + 5.1f, hz * 4.35f - 2.8f));
                float cathedralSpire = Mathf.Pow(spireRaw, 1.35f);
                float lowHorizonBank = SkyLutFbm3(hx * 6.4f - 3.2f, hz * 6.4f + 8.4f);

                float towerTopElev =
                    0.060f +
                    Mathf.SmoothStep(0.35f, 0.77f, cathedralMass) * 0.27f +
                    Mathf.SmoothStep(0.45f, 0.83f, cathedralSpire) * 0.22f +
                    Mathf.SmoothStep(0.40f, 0.74f, lowHorizonBank) * 0.07f;

                float arcCoord = (hx * 0.82f - hz * 0.57f) * 4.2f + (hx * 0.57f + hz * 0.82f) * 2.9f;
                float massGate = Mathf.SmoothStep(0.33f, 0.53f, Mathf.Max(cathedralMass, lowHorizonBank * 0.92f));

                for (int y = 0; y < height; y++)
                {
                    float elev = 0.006f + ((y + 0.5f) / height) * 0.594f;
                    float uv1x = arcCoord * 1.55f;
                    float uv1y = elev * 8.2f;
                    float uv2x = arcCoord * 3.35f + 4.7f;
                    float uv2y = elev * 17.5f - 2.3f;

                    SkyLutCauliflowerPuff(uv1x, uv1y, 0.86f, out float pMacro, out float n1x, out float n1y);
                    SkyLutCauliflowerPuff(uv2x, uv2y, 0.78f, out float pFloret, out float n2x, out float n2y);
                    float brushTooth = SkyLutFbm3(uv2x * 2.8f + 9.1f, uv2y * 2.8f - 4.4f) - 0.5f;

                    float heightRatio = elev / Mathf.Max(towerTopElev, 0.06f);
                    float density =
                        (1.0f - heightRatio) * 0.68f +
                        pMacro * 0.44f +
                        pFloret * 0.20f +
                        brushTooth * 0.045f;
                    float baseCond = Mathf.SmoothStep(0.010f, 0.032f + brushTooth * 0.008f, elev);
                    float cathedralMask = Mathf.SmoothStep(0.47f, 0.52f, density) * baseCond * massGate;

                    float combNx = Mathf.Lerp(n1x, n2x, 0.36f);
                    float combNy = Mathf.Lerp(n1y, n2y, 0.36f);
                    float lenSq = Mathf.Clamp(combNx * combNx + combNy * combNy, 0f, 0.92f);
                    float nz = Mathf.Sqrt(Mathf.Max(0.08f, 1.0f - lenSq));
                    float crownWeight = Mathf.Clamp01((elev - 0.014f) / Mathf.Max(towerTopElev - 0.014f, 0.06f));
                    float baseCel = 0.34f + (-combNy * 0.58f + nz * 0.34f) * 0.42f + 0.36f * crownWeight + brushTooth * 0.13f;

                    pixels[y * width + x] = new Color32(
                        ToByte01(cathedralMask),
                        ToByte01(combNx * 0.5f + 0.5f),
                        ToByte01(baseCel),
                        255);
                }
            }

            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: false, makeNoLongerReadable: true);
            return tex;
        }

        private static byte ToByte01(float v)
        {
            return (byte)Mathf.Clamp(Mathf.RoundToInt(v * 255.0f), 0, 255);
        }

        private static int WrapMod(int v, int periodInt)
        {
            int r = v % periodInt;
            return r < 0 ? r + periodInt : r;
        }

        private static float PeriodicHash21(int ix, int iy, uint seed)
        {
            uint h = (uint)ix * 374761393u + (uint)iy * 668265263u + seed * 1442695041u;
            h = (h ^ (h >> 13)) * 1274126177u;
            h ^= h >> 16;
            return (h & 0x00FFFFFFu) / 16777216.0f;
        }

        private static float PeriodicValueNoise(float x, float y, int freqX, int freqY, uint seed)
        {
            float gx = x * (freqX / 32.0f);
            float gy = y * (freqY / 32.0f);
            int ix = Mathf.FloorToInt(gx);
            int iy = Mathf.FloorToInt(gy);
            float fx = gx - ix;
            float fy = gy - iy;
            float ux = fx * fx * (3.0f - 2.0f * fx);
            float uy = fy * fy * (3.0f - 2.0f * fy);

            int x0 = WrapMod(ix, freqX);
            int x1 = WrapMod(ix + 1, freqX);
            int y0 = WrapMod(iy, freqY);
            int y1 = WrapMod(iy + 1, freqY);

            float a = PeriodicHash21(x0, y0, seed);
            float b = PeriodicHash21(x1, y0, seed);
            float c = PeriodicHash21(x0, y1, seed);
            float d = PeriodicHash21(x1, y1, seed);

            return Mathf.Lerp(Mathf.Lerp(a, b, ux), Mathf.Lerp(c, d, ux), uy);
        }

        private static float PeriodicVoronoi(float x, float y, int periodInt)
        {
            int ix = Mathf.FloorToInt(x);
            int iy = Mathf.FloorToInt(y);
            float fx = x - ix;
            float fy = y - iy;

            float minDist = 8.0f;
            for (int dj = -1; dj <= 1; dj++)
            {
                int cy = WrapMod(iy + dj, periodInt);
                for (int di = -1; di <= 1; di++)
                {
                    int cx = WrapMod(ix + di, periodInt);
                    float hx = PeriodicHash21(cx, cy, 307u);
                    float hy = PeriodicHash21(cx, cy, 401u);
                    float sx = di + 0.5f + (hx - 0.5f) * 0.78f;
                    float sy = dj + 0.5f + (hy - 0.5f) * 0.78f;
                    float dx = fx - sx;
                    float dy = fy - sy;
                    float dist = Mathf.Sqrt(dx * dx + dy * dy);
                    if (dist < minDist)
                    {
                        minDist = dist;
                    }
                }
            }
            return Mathf.Clamp01(minDist);
        }

        private static Color SrgbHex(byte r, byte g, byte b)
        {
            return new Color(r / 255f, g / 255f, b / 255f, 1f);
        }

        private static Vector4 ToShaderColorVector(Color srgb, float wComponent)
        {
            Color c = QualitySettings.activeColorSpace == ColorSpace.Linear ? srgb.linear : srgb;
            return new Vector4(c.r, c.g, c.b, wComponent);
        }
    }
}
