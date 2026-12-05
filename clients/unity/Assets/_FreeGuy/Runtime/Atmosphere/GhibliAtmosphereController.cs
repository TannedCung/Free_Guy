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
        private static Texture2D _sharedNoiseLut;

        // Overcast monsoon slate-jade desaturation targets (sRGB)
        private static readonly Color OvercastSlateZenith = SrgbHex(0x4A, 0x5F, 0x78);
        private static readonly Color OvercastSlateMid = SrgbHex(0x6C, 0x82, 0x96);
        private static readonly Color OvercastJadeHorizon = SrgbHex(0x9A, 0xB0, 0xB5);
        private static readonly Color OvercastCloudTop = SrgbHex(0xAE, 0xBB, 0xC9);
        private static readonly Color OvercastCloudBelly = SrgbHex(0x5A, 0x6B, 0x82);

        [SerializeField] private Light directionalSunLight;
        [SerializeField] private ParticleSystem rainParticleSystem;
        [SerializeField] private Texture2D noiseLutTexture = null;
        [SerializeField] private Texture2D skyCathedralLutTexture = null;
        [SerializeField] private Texture2D voronoiLutTexture = null;
        [SerializeField] private float riverBaseY = 42.0f;

        private string _diurnalPreset = "day";
        private string _weatherPreset = "clear";

        // sRGB state converted cleanly to Linear when pushing global shader vectors
        // Calibrated directly to official Studio Ghibli stills (The Wind Rises #24, Howl #48/#09, Ponyo #41)
        private Vector3 _sunDir = new Vector3(0.54f, 0.72f, 0.43f).normalized;
        private Color _sunColor = SrgbHex(0xFF, 0xF7, 0xDE);
        private float _sunLightIntensity = 1.42f;
        private Color _skyZenith = SrgbHex(0x00, 0x7D, 0xB5);
        private Color _skyMid = SrgbHex(0x2B, 0xA3, 0xD4);
        private Color _skyHorizon = SrgbHex(0x9C, 0xD6, 0xEC);
        private Color _hemiSky = SrgbHex(0x6E, 0xBC, 0xE0);
        private Color _hemiGround = SrgbHex(0x43, 0x88, 0x66);
        private Color _cloudTop = SrgbHex(0xFA, 0xFB, 0xF5);
        private Color _cloudUnderside = SrgbHex(0x8B, 0xA4, 0xD0);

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
        private bool _checkedLegacyCloudRing;
        private Transform _rainFollowTransform;
        private Material _runtimeRainMaterial;
        private bool _noiseLutBound;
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
            HideLegacyLowPolyCloudRing();
            ApplyPresets(_diurnalPreset, _weatherPreset);
        }

        private void HideLegacyLowPolyCloudRing()
        {
            if (_checkedLegacyCloudRing)
            {
                return;
            }
            _checkedLegacyCloudRing = true;
            // Disable renderer on the legacy faceted low-poly CumulusCloudRing_28 marshmallow mesh so
            // our towering 2048x512 painterly sky-dome cumulus cathedrals & cirrus wisps shine unobstructed
            // (disabling MeshRenderer instead of SetActive preserves SimulationBridgeController tier toggles cleanly).
            GameObject cloudRing = GameObject.Find("CumulusCloudRing_28");
            if (cloudRing != null && cloudRing.TryGetComponent(out Renderer cloudRenderer))
            {
                cloudRenderer.enabled = false;
            }
        }

        public void EnsureNoiseLutBound()
        {
            // Upgrade to 2048x512 SkyCathedral LUT if serialized texture is missing or legacy 256px height
            Texture2D skyLut = (skyCathedralLutTexture != null && skyCathedralLutTexture.height >= 512)
                ? skyCathedralLutTexture
                : _sharedSkyCathedralLut;
            if (skyLut == null)
            {
                _sharedSkyCathedralLut = BuildSkyCathedralLutTexture();
                skyLut = _sharedSkyCathedralLut;
            }
            if (skyLut != null)
            {
                Shader.SetGlobalTexture(IdSkyCathedralLut, skyLut);
                Shader.SetGlobalFloat(IdSkyLutReady, 1.0f);
            }

            // Upgrade to 512x512 mipmapped Trilinear Voronoi LUT (R=softF1, G=softF2-F1 ridge, B=caustic lobe, A=cellHash)
            Texture2D vorLut = (voronoiLutTexture != null && voronoiLutTexture.width >= 512 && voronoiLutTexture.mipmapCount > 1)
                ? voronoiLutTexture
                : _sharedVoronoiLut;
            if (vorLut == null)
            {
                _sharedVoronoiLut = BuildSeamlessVoronoiLutTexture();
                vorLut = _sharedVoronoiLut;
            }
            if (vorLut != null)
            {
                Shader.SetGlobalTexture(IdVoronoiLut, vorLut);
                Shader.SetGlobalFloat(IdVoronoiLutReady, 1.0f);
            }

            // Upgrade to 512x512 mipmapped Trilinear Noise LUT (R=Value, G=3-oct FBM, B=paper tooth+bristle, A=5-oct FBM)
            // Always supersede legacy 256x256 or non-mipmapped serialized noise_lut.png assets!
            bool hasUpgradedNoise = noiseLutTexture != null && noiseLutTexture.width >= 512 && noiseLutTexture.mipmapCount > 1;
            if (_noiseLutBound && hasUpgradedNoise)
            {
                return;
            }
            if (!hasUpgradedNoise)
            {
                if (_sharedNoiseLut == null)
                {
                    _sharedNoiseLut = BuildSeamlessNoiseLutTexture();
                }
                noiseLutTexture = _sharedNoiseLut;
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
                    // Luminous pastel peach-rose-gold horizon (#F7D9C2) melting into crisp periwinkle-azure zenith
                    _sunDir = new Vector3(0.78f, 0.30f, 0.32f).normalized;
                    _sunColor = SrgbHex(0xFF, 0xE4, 0xBA);
                    baseSunIntensity = 1.32f;
                    _skyZenith = SrgbHex(0x43, 0x76, 0xBE);
                    _skyMid = SrgbHex(0x9E, 0xC4, 0xE6);
                    _skyHorizon = SrgbHex(0xF7, 0xD9, 0xC2);
                    _hemiSky = SrgbHex(0x96, 0xBD, 0xE6);
                    _hemiGround = SrgbHex(0x4B, 0x85, 0x6E);
                    _cloudTop = SrgbHex(0xFF, 0xF2, 0xE6);
                    _cloudUnderside = SrgbHex(0x92, 0xA8, 0xD6);
                    _dayFactor = 0.78f;
                    baseStar = 0.08f;
                    baseNocturnal = 0.28f;
                    baseMist = 0.09f;
                    break;

                case "golden_sunset":
                    // Radiant Miyazaki Golden Hour (When Marnie Was There #21 / Spirited Away #43):
                    // Zenith #5872A7 -> Mid Rose #D0908E -> Horizon Apricot #F4C18F + glowing #FDEDBC honey sun!
                    // Elevated sun & ambient energy ensures the valley glows golden-honey (never dim/overcast).
                    _sunDir = new Vector3(-0.74f, 0.30f, -0.46f).normalized;
                    _sunColor = SrgbHex(0xFF, 0xD4, 0x8C);
                    baseSunIntensity = 1.48f;
                    _skyZenith = SrgbHex(0x58, 0x72, 0xA7);
                    _skyMid = SrgbHex(0xD0, 0x90, 0x8E);
                    _skyHorizon = SrgbHex(0xF4, 0xC1, 0x8F);
                    _hemiSky = SrgbHex(0xB8, 0x9E, 0xC4);
                    _hemiGround = SrgbHex(0x6B, 0x78, 0x58);
                    _cloudTop = SrgbHex(0xE0, 0xAF, 0x95);
                    _cloudUnderside = SrgbHex(0x61, 0x77, 0xC2);
                    _dayFactor = 0.66f;
                    baseStar = 0.16f;
                    baseNocturnal = 0.58f;
                    baseMist = 0.06f;
                    break;

                case "night":
                    // Velvety moonlit indigo Studio Ghibli night (Marnie #22 #17496F / Spirited Away #11 #2B2A2F)
                    // Keeps P05 shadow floor >= 11% with rich moonlit indigo-teal — never pitch-black #000000!
                    _sunDir = new Vector3(-0.46f, 0.64f, 0.61f).normalized;
                    _sunColor = SrgbHex(0x9C, 0xC2, 0xEE);
                    baseSunIntensity = 0.42f;
                    _skyZenith = SrgbHex(0x1A, 0x26, 0x3C);
                    _skyMid = SrgbHex(0x17, 0x49, 0x6F);
                    _skyHorizon = SrgbHex(0x2A, 0x5C, 0x82);
                    _hemiSky = SrgbHex(0x31, 0x5C, 0x8A);
                    _hemiGround = SrgbHex(0x1A, 0x35, 0x3B);
                    _cloudTop = SrgbHex(0x6C, 0x8C, 0xB8);
                    _cloudUnderside = SrgbHex(0x28, 0x39, 0x5B);
                    _dayFactor = 0.06f;
                    baseStar = 1.0f;
                    baseNocturnal = 1.0f;
                    baseMist = 0.06f;
                    break;

                default: // "day"
                    // Unmistakably vibrant Miyazaki cerulean summer sky (The Wind Rises #24 / Howl #48):
                    // Deep Cerulean Zenith #007DB5 -> Rich Mid #2BA3D4 -> Crisp Luminous Horizon #9CD6EC!
                    _sunDir = new Vector3(0.54f, 0.72f, 0.43f).normalized;
                    _sunColor = SrgbHex(0xFF, 0xF7, 0xDE);
                    baseSunIntensity = 1.42f;
                    _skyZenith = SrgbHex(0x00, 0x7D, 0xB5);
                    _skyMid = SrgbHex(0x2B, 0xA3, 0xD4);
                    _skyHorizon = SrgbHex(0x9C, 0xD6, 0xEC);
                    _hemiSky = SrgbHex(0x6E, 0xBC, 0xE0);
                    _hemiGround = SrgbHex(0x43, 0x88, 0x66);
                    _cloudTop = SrgbHex(0xFA, 0xFB, 0xF5);
                    _cloudUnderside = SrgbHex(0x8B, 0xA4, 0xD0);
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
                    // Airy poetic Dawn Mist: cut foreground veil by ~50% & keep sky pastel (zero muddy grey-tan!)
                    _windStrength = 0.24f;
                    _windDir = new Vector2(0.76f, 0.65f).normalized;
                    weatherMist = 0.42f;
                    _wetness = 0.14f;
                    _rainIntensity = 0.0f;
                    _rainbowIntensity = 0.0f;
                    _cloudCoverageScale = 0.96f;
                    _overcastDesat = 0.04f;
                    sunAtten = 0.96f;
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

        /// <summary>
        /// Bakes a seamless 512x512 mipmapped Trilinear Noise LUT (period = 32 -> UV = p * 0.03125):
        ///   R = smooth low-frequency quintic Value/Perlin noise
        ///   G = 3-octave painterly FBM
        ///   B = crisp high-frequency cold-press watercolor paper tooth + directional dry-brush bristle grain
        ///   A = 5-octave multi-scale detail FBM
        /// </summary>
        public static Texture2D BuildSeamlessNoiseLutTexture(bool keepReadable = false)
        {
            const int size = 512;
            const float invSize = 1.0f / size;

            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, mipChain: true, linear: true)
            {
                name = "FreeGuy_SeamlessNoiseLUT_512",
                wrapMode = TextureWrapMode.Repeat,
                filterMode = FilterMode.Trilinear,
                anisoLevel = 4
            };

            Color32[] pixels = new Color32[size * size];
            for (int py = 0; py < size; py++)
            {
                float v = (py + 0.5f) * invSize;
                for (int px = 0; px < size; px++)
                {
                    float u = (px + 0.5f) * invSize;

                    // R: smooth low-frequency quintic Value/Perlin noise (32x32 period)
                    float r = PeriodicQuinticNoise01(u, v, 32, 32, 11u);

                    // G: 3-octave painterly FBM (32, 64, 128)
                    float g0 = PeriodicQuinticNoise01(u, v, 32, 32, 23u);
                    float g1 = PeriodicQuinticNoise01(u, v, 64, 64, 59u);
                    float g2 = PeriodicQuinticNoise01(u, v, 128, 128, 97u);
                    float g = 0.56f * g0 + 0.28f * g1 + 0.16f * g2;

                    // B: crisp cold-press watercolor paper tooth + directional dry-brush bristle grain
                    // Integer unimodular lattice transform (u + v, 2*v - u) is 100% seamless on [0..1)^2!
                    float uBristle = u + v;
                    float vBristle = 2.0f * v - u;
                    float bristleCoarse = PeriodicQuinticNoise01(uBristle, vBristle, 64, 32, 131u);
                    float bristleFine   = PeriodicQuinticNoise01(uBristle, vBristle, 192, 64, 173u);
                    float paperMid      = PeriodicQuinticNoise01(u, v, 128, 128, 211u);
                    float paperTooth    = PeriodicQuinticNoise01(u, v, 256, 256, 257u);
                    float paperMicro    = PeriodicHash21(px, py, 313u);
                    float b = 0.30f * bristleCoarse
                            + 0.28f * bristleFine
                            + 0.18f * paperMid
                            + 0.16f * paperTooth
                            + 0.08f * paperMicro;

                    // A: 5-octave multi-scale detail FBM (32, 64, 128, 256, 512)
                    float a3 = PeriodicQuinticNoise01(u, v, 256, 256, 353u);
                    float a4 = PeriodicHash21(px, py, 409u);
                    float a = 0.44f * g0
                            + 0.25f * g1
                            + 0.15f * g2
                            + 0.10f * a3
                            + 0.06f * a4;

                    pixels[py * size + px] = new Color32(
                        ToByte01(r),
                        ToByte01(g),
                        ToByte01(b),
                        ToByte01(a));
                }
            }

            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: true, makeNoLongerReadable: !keepReadable);
            return tex;
        }

        /// <summary>
        /// Bakes a seamless 512x512 mipmapped Trilinear 16x16-cell Voronoi LUT (period = 16 -> UV = p * 0.0625):
        ///   R = soft organic F1 distance (smoothly rounded, zero sharp wireframe creases)
        ///   G = soft rounded F2-F1 pebble/caustic ridge ([0..0.8] -> [0..1])
        ///   B = smooth rounded organic caustic cell lobe (Ponyo water caustics without polygonal lines)
        ///   A = per-cell deterministic random hue/value ID ([0..1])
        /// </summary>
        public static Texture2D BuildSeamlessVoronoiLutTexture(bool keepReadable = false)
        {
            const int size = 512;
            const int periodInt = 16;
            const float jitter = 0.78f;

            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, mipChain: true, linear: true)
            {
                name = "FreeGuy_SeamlessVoronoiLUT_512",
                wrapMode = TextureWrapMode.Repeat,
                filterMode = FilterMode.Trilinear,
                anisoLevel = 4
            };

            // Precompute all 16x16 cell site offsets & deterministic cell IDs once before the 512x512 loop
            float[] siteOffX = new float[periodInt * periodInt];
            float[] siteOffY = new float[periodInt * periodInt];
            float[] cellHashArr = new float[periodInt * periodInt];
            for (int cy = 0; cy < periodInt; cy++)
            {
                for (int cx = 0; cx < periodInt; cx++)
                {
                    int idx = cy * periodInt + cx;
                    float rx = PeriodicHash21(cx, cy, 521u);
                    float ry = PeriodicHash21(cx, cy, 733u);
                    siteOffX[idx] = 0.5f + (rx - 0.5f) * jitter;
                    siteOffY[idx] = 0.5f + (ry - 0.5f) * jitter;
                    float hMix = rx * 0.63f + ry * 0.37f;
                    cellHashArr[idx] = hMix - Mathf.Floor(hMix);
                }
            }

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
                    float expSum = 0.0f;
                    const float smoothK = 7.5f; // smooth-min softness eliminates hard polygonal Voronoi creases!

                    for (int dj = -1; dj <= 1; dj++)
                    {
                        int cy = WrapMod(iy + dj, periodInt);
                        int rowBase = cy * periodInt;
                        for (int di = -1; di <= 1; di++)
                        {
                            int cx = WrapMod(ix + di, periodInt);
                            int idx = rowBase + cx;
                            float sx = di + siteOffX[idx];
                            float sy = dj + siteOffY[idx];
                            float dx = fx - sx;
                            float dy = fy - sy;
                            float dist = Mathf.Sqrt(dx * dx + dy * dy);
                            expSum += Mathf.Exp(-smoothK * dist);

                            if (dist < d1)
                            {
                                d2 = d1;
                                d1 = dist;
                                bestHash = cellHashArr[idx];
                            }
                            else if (dist < d2)
                            {
                                d2 = dist;
                            }
                        }
                    }

                    // Smooth organic F1 (log-sum-exp smin avoids harsh polygonal cusps at equidistant boundaries)
                    float smoothF1 = Mathf.Clamp01(-Mathf.Log(Mathf.Max(expSum, 1e-6f)) / smoothK);
                    float rawEdge = Mathf.Max(0.0f, d2 - d1);
                    float softRidge = Mathf.Clamp01(Mathf.Pow(Mathf.Clamp01(rawEdge * 1.25f), 0.85f));

                    // Smooth rounded organic caustic cell lobe (soft sunlit caustic pillow + gentle bright webbing)
                    float lobeDome = HlslSmoothStep(0.08f, 0.86f, 1.0f - smoothF1 * 1.08f);
                    float softCausticWeb = Mathf.Exp(-rawEdge * rawEdge * 18.0f);
                    float causticLobe = Mathf.Clamp01(lobeDome * 0.42f + softCausticWeb * 0.68f);

                    pixels[py * size + px] = new Color32(
                        ToByte01(smoothF1),      // R: soft organic F1 distance
                        ToByte01(softRidge),     // G: soft rounded F2-F1 pebble/caustic ridge
                        ToByte01(causticLobe),   // B: smooth rounded organic caustic cell lobe
                        ToByte01(bestHash));     // A: per-cell deterministic random hue/value ID
                }
            }

            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: true, makeNoLongerReadable: !keepReadable);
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
            float ux = fx * fx * fx * (fx * (fx * 6.0f - 15.0f) + 10.0f);
            float uy = fy * fy * fy * (fy * (fy * 6.0f - 15.0f) + 10.0f);
            float a = SkyLutHash21(ix, iy);
            float b = SkyLutHash21(ix + 1f, iy);
            float c = SkyLutHash21(ix, iy + 1f);
            float d = SkyLutHash21(ix + 1f, iy + 1f);
            return Mathf.Lerp(Mathf.Lerp(a, b, ux), Mathf.Lerp(c, d, ux), uy);
        }

        private static float SkyLutFbm3Normalized(float px, float py)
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
            return Mathf.Clamp01(val / 0.91f);
        }

        private static void SkyLutCauliflowerPuffSoftPeriodic(
            float px,
            float py,
            int periodX,
            float radiusScale,
            uint seedA,
            uint seedB,
            uint seedC,
            out float height,
            out float nx,
            out float ny)
        {
            int ipx = Mathf.FloorToInt(px);
            int ipy = Mathf.FloorToInt(py);
            float fpx = px - ipx;
            float fpy = py - ipy;

            float weightSum = 0.0001f;
            float bestHeight = 0.0f;
            float accNx = 0.0f;
            float accNy = 0.0f;

            for (int j = -1; j <= 1; j++)
            {
                int cy0 = ipy + j;
                for (int i = -1; i <= 1; i++)
                {
                    int cx0 = WrapMod(ipx + i, periodX);
                    float rx = PeriodicHash21(cx0, cy0, seedA);
                    float ry = PeriodicHash21(cx0, cy0, seedB);
                    float rr = PeriodicHash21(cx0, cy0, seedC);

                    float cPosX = i + 0.5f + (rx - 0.5f) * 0.64f;
                    float cPosY = j + 0.5f + (ry - 0.5f) * 0.64f;
                    float rad = Mathf.Max(0.10f, radiusScale * (0.80f + 0.38f * rr));
                    float dx = (fpx - cPosX) / rad;
                    float dy = (fpy - cPosY) / rad;
                    float hSq = 1.0f - (dx * dx + dy * dy);
                    if (hSq > 0.0f)
                    {
                        float h = Mathf.Sqrt(hSq);
                        // Smooth soft-blend weights across overlapping lobes prevent sharp geometric seam lines!
                        float w = h * h * h;
                        weightSum += w;
                        accNx += dx * w;
                        accNy += dy * w;
                        if (h > bestHeight)
                        {
                            bestHeight = h;
                        }
                    }
                }
            }

            height = bestHeight;
            nx = accNx / weightSum;
            ny = accNy / weightSum;
        }

        private static float SkyLutNoisePeriodicX(float px, float py, int periodX, uint seed)
        {
            int ix0 = Mathf.FloorToInt(px);
            int iy0 = Mathf.FloorToInt(py);
            float fx = px - ix0;
            float fy = py - iy0;
            float ux = fx * fx * fx * (fx * (fx * 6.0f - 15.0f) + 10.0f);
            float uy = fy * fy * fy * (fy * (fy * 6.0f - 15.0f) + 10.0f);
            int wx0 = WrapMod(ix0, periodX);
            int wx1 = WrapMod(ix0 + 1, periodX);
            float a = PeriodicHash21(wx0, iy0, seed);
            float b = PeriodicHash21(wx1, iy0, seed);
            float c = PeriodicHash21(wx0, iy0 + 1, seed);
            float d = PeriodicHash21(wx1, iy0 + 1, seed);
            return Mathf.Lerp(Mathf.Lerp(a, b, ux), Mathf.Lerp(c, d, ux), uy);
        }

        private static float SkyLutFbm3PeriodicX(float uNorm, float py, int basePeriodX)
        {
            float val = 0f;
            float amp = 0.52f;
            int pX = basePeriodX;
            float qy = py;
            for (int i = 0; i < 3; i++)
            {
                val += amp * SkyLutNoisePeriodicX(uNorm * pX, qy, pX, (uint)(2003 + i * 317));
                pX *= 2;
                qy = qy * 2.05f + 13.7f;
                amp *= 0.5f;
            }
            return val / 0.91f;
        }

        /// <summary>
        /// Bakes a 2048x512 painterly Kazuo Oga cumulus cathedral sky-dome LUT (zero 8-bit vertical banding):
        ///   R = crisp painterly cumulus silhouette mask (0..1 via HlslSmoothStep, never Mathf.SmoothStep!)
        ///   G = horizontal lobe normal (combNx * 0.5 + 0.5) for dynamic sun-side shading
        ///   B = continuous painterly billow/elevation shading field
        ///   A = sunlit crown-rim / anvil puff highlight weight (for dreamy HDR warm cream Bloom!)
        /// </summary>
        public static Texture2D BuildSkyCathedralLutTexture(bool keepReadable = false)
        {
            const int width = 2048;
            const int height = 512;
            // Radian-matched isotropic billowing periods (360 deg = 2*pi rad vs 0.6 rad elev) -> plump cauliflower domes!
            const int macroPeriodX = 28;
            const int midPeriodX = 60;
            const int floretPeriodX = 124;
            const int toothPeriodX = 160;

            Texture2D tex = new Texture2D(width, height, TextureFormat.RGBA32, mipChain: false, linear: true)
            {
                name = "FreeGuy_SkyCathedralLUT_2048x512",
                wrapModeU = TextureWrapMode.Repeat,
                wrapModeV = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear
            };

            Color32[] pixels = new Color32[width * height];
            for (int x = 0; x < width; x++)
            {
                // Monotonic periodic azimuth uNorm in [0..1) eliminates direction-reversal horizontal smears!
                float uNorm = (x + 0.5f) / width;
                float az = (uNorm - 0.5f) * Mathf.PI * 2.0f;
                float hx = Mathf.Cos(az);
                float hz = Mathf.Sin(az);

                // Sculpt 4 sweeping majestic Kazuo Oga cumulus cathedrals soaring ABOVE distant karst peaks
                // separated by clean open cerulean sky bays (smooth envelope -> zero vertical massGate curtains!)
                float bankWave = 0.5f + 0.5f * Mathf.Sin(az * 4.0f + 0.40f + Mathf.Sin(az * 2.0f - 0.85f) * 0.52f);
                float cathedralMass = SkyLutFbm3Normalized(hx * 1.85f + 1.3f, hz * 1.85f - 0.8f);
                float spireNoise = SkyLutFbm3Normalized(hx * 3.80f + 5.1f, hz * 3.80f - 2.8f);
                float lowHorizonBank = SkyLutFbm3Normalized(hx * 5.20f - 3.2f, hz * 5.20f + 8.4f);

                float bankProfile = HlslSmoothStep(0.24f, 0.80f, cathedralMass * 0.46f + bankWave * 0.54f);
                float spireProfile = HlslSmoothStep(0.32f, 0.80f, spireNoise) * bankProfile;
                float lowBank = HlslSmoothStep(0.38f, 0.78f, lowHorizonBank) * 0.065f;
                float towerTopElev = 0.020f + bankProfile * 0.255f + spireProfile * 0.145f + lowBank;
                float towerPresent = HlslSmoothStep(0.032f, 0.085f, towerTopElev);

                float uv1x = uNorm * macroPeriodX;
                float uv2x = uNorm * midPeriodX + 4.7f;
                float uv3x = uNorm * floretPeriodX - 9.3f;

                for (int y = 0; y < height; y++)
                {
                    float elev = 0.006f + ((y + 0.5f) / height) * 0.594f;
                    float uv1y = elev * 5.8f;
                    float uv2y = elev * 12.2f - 2.3f;
                    float uv3y = elev * 24.5f + 5.1f;

                    SkyLutCauliflowerPuffSoftPeriodic(uv1x, uv1y, macroPeriodX, 0.96f, 919u, 1237u, 1613u, out float pMacro, out float n1x, out float n1y);
                    SkyLutCauliflowerPuffSoftPeriodic(uv2x, uv2y, midPeriodX, 0.88f, 1871u, 2143u, 2503u, out float pMid, out float n2x, out float n2y);
                    SkyLutCauliflowerPuffSoftPeriodic(uv3x, uv3y, floretPeriodX, 0.78f, 2801u, 3109u, 3499u, out float pFloret, out float n3x, out float n3y);
                    float brushTooth = SkyLutFbm3PeriodicX(uNorm, uv2y * 1.25f - 4.4f, toothPeriodX) - 0.5f;

                    // Plump billowing cauliflower silhouette (soft overshoot prevents pointy peaks & detached confetti!)
                    float elevOvershoot = Mathf.Max(0.0f, elev - towerTopElev);
                    float heightField = 1.0f - (elev / Mathf.Max(towerTopElev, 0.055f));
                    float puffSculpt = pMacro * 0.44f + pMid * 0.24f + pFloret * 0.11f + brushTooth * 0.055f;
                    float density = heightField * 0.68f + puffSculpt - elevOvershoot * 1.65f;

                    // Crisp painterly gouache cloud silhouette (alpha 0.92..1.00 across billows!)
                    float baseCond = HlslSmoothStep(0.012f, 0.040f + brushTooth * 0.008f, elev);
                    float cathedralMask = HlslSmoothStep(0.38f, 0.47f, density) * baseCond * towerPresent;

                    float combNx = n1x * 0.54f + n2x * 0.30f + n3x * 0.16f;
                    float combNy = n1y * 0.54f + n2y * 0.30f + n3y * 0.16f;
                    float lenSq = Mathf.Clamp(combNx * combNx + combNy * combNy, 0f, 0.92f);
                    float nz = Mathf.Sqrt(Mathf.Max(0.08f, 1.0f - lenSq));
                    float crownWeight = Mathf.Clamp01((elev - 0.018f) / Mathf.Max(towerTopElev - 0.018f, 0.07f));

                    // Sculptural 3D Miyazaki cloud volume: rich lavender-periwinkle undersides & folds vs sunlit crowns!
                    float baseCel = 0.16f
                        + (-combNy * 0.62f + nz * 0.26f) * 0.48f
                        + 0.42f * crownWeight
                        + (pMid - 0.40f) * 0.16f
                        + brushTooth * 0.08f;

                    // Sunlit cauliflower crown-rim highlight weight (drives 1.14..1.24 HDR cream Bloom!)
                    float rimHighlight = Mathf.Clamp01(
                        HlslSmoothStep(0.42f, 0.88f, crownWeight) * 0.62f
                        + HlslSmoothStep(0.32f, 0.82f, pMacro * 0.55f + pMid * 0.45f) * 0.38f
                        + Mathf.Clamp01(-combNy) * 0.25f);

                    pixels[y * width + x] = new Color32(
                        ToByte01(cathedralMask),
                        ToByte01(combNx * 0.5f + 0.5f),
                        ToByte01(baseCel),
                        ToByte01(rimHighlight));
                }
            }

            tex.SetPixels32(pixels);
            tex.Apply(updateMipmaps: false, makeNoLongerReadable: !keepReadable);
            return tex;
        }

        private static float HlslSmoothStep(float edge0, float edge1, float x)
        {
            float denom = edge1 - edge0;
            if (Mathf.Abs(denom) < 1e-6f)
            {
                return x >= edge1 ? 1.0f : 0.0f;
            }
            float t = Mathf.Clamp01((x - edge0) / denom);
            return t * t * (3.0f - 2.0f * t);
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

        private static float PeriodicQuinticNoise01(float u, float v, int freqX, int freqY, uint seed)
        {
            float gx = u * freqX;
            float gy = v * freqY;
            int ix = Mathf.FloorToInt(gx);
            int iy = Mathf.FloorToInt(gy);
            float fx = gx - ix;
            float fy = gy - iy;
            // C2-continuous quintic interpolation eliminates grid crease artifacts at close range!
            float ux = fx * fx * fx * (fx * (fx * 6.0f - 15.0f) + 10.0f);
            float uy = fy * fy * fy * (fy * (fy * 6.0f - 15.0f) + 10.0f);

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
