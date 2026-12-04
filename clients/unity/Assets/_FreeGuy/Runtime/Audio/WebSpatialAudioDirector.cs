using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using FreeGuy.Atmosphere;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Audio
{
    /// <summary>
    /// Phase 6 Multi-Specialist 3D Spatial Soundscape, Coupled Workshop Foley &amp; Non-Spatial Regional Tày Score Director:
    /// - Enforces &lt;= 24 active spatial voices sorted by distance to Camera.main with zero per-frame GC allocations
    /// - Protects against underwater listener clipping via a 380 Hz low-pass guard
    /// - Ducks non-spatial Tày Đàn Tính &amp; Sáo Trúc score near loud NW ski-jump spillway roar &amp; active watermill forge
    /// - Drives velocity-locked procedural WebAudio workshop foley (waterwheel paddle splash, frame-saw swish, soft anvil chime)
    ///   that modulates with sluice/wheel speed and goes 100% silent when the sluice closes to 0%
    /// </summary>
    public sealed class WebSpatialAudioDirector : MonoBehaviour
    {
        public const int MaxSpatialVoices = 24;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern void FreeGuyJS_UnlockWebAudio();

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_SetWebAudioMusicMode(string mode);

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_UpdateWebSoundscape(
            float spillwayProximity01,
            float wind01,
            int submergedFlag,
            int diurnalCode);

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_UpdateWorkshopFoley(
            float workshopProximity01,
            float sluice01,
            float wheelSpeed01,
            int hammerStrikeCount,
            int cutawayFlag);

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_UpdateListenerPose(
            float px,
            float py,
            float pz,
            float fx,
            float fy,
            float fz,
            int weatherCode,
            float rain01);

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_DisposeWebAudio();

        [DllImport("__Internal")]
        private static extern void FreeGuyJS_EmitEvent(string eventType, string jsonPayload);
#endif

        private sealed class SpatialDistanceComparer : IComparer<AudioSource>
        {
            public Vector3 CameraPosition;

            public int Compare(AudioSource a, AudioSource b)
            {
                if (ReferenceEquals(a, b)) return 0;
                if (a == null) return 1;
                if (b == null) return -1;
                float da = (a.transform.position - CameraPosition).sqrMagnitude;
                float db = (b.transform.position - CameraPosition).sqrMagnitude;
                return da.CompareTo(db);
            }
        }

        [SerializeField] private AudioSource regionalMusicSource = null;
        [SerializeField] private AudioLowPassFilter listenerLowPassFilter = null;
        [SerializeField] private Vector3 spillwayRoarOrigin = new Vector3(-198f, 52f, -14f);
        [SerializeField] private Vector3 watermillWorkshopOrigin = new Vector3(-491.63f, 44.22f, -380.42f);

        private readonly List<AudioSource> _spatialPool = new List<AudioSource>(32);
        private readonly SpatialDistanceComparer _distanceComparer = new SpatialDistanceComparer();

        private WorldHeightSampler _heightSampler;
        private GhibliAtmosphereController _atmosphereController;
        private Camera _listenerCamera;
        private AudioClip _proceduralFallbackClip;
        private string _musicMode = "auto";
        private bool _audioUnlocked;
        private float _webSyncTimer;

        // Coupled mechanical workshop foley state (zero-GC)
        private float _sluiceOpening01 = 0.85f;
        private float _wheelSpeed01 = 0.85f;
        private int _hammerStrikeCount;
        private int _lastSentStrikeCount = -1;
        private bool _hasLastWebAudioSync;
        private float _lastSentSpillway01;
        private float _lastSentWind01;
        private int _lastSentSubmerged;
        private int _lastSentDiurnalCode;
        private Vector3 _lastSentCamPos;
        private Vector3 _lastSentCamFwd;
        private int _lastSentWeatherCode;
        private float _lastSentRain01;
        private float _lastSentWorkshopProx01;
        private float _lastSentSluice01;
        private float _lastSentWheelSpeed01;
        private int _lastSentCutawayFlag;
        private bool _cutawayOpen;
        private bool _hasExternalWheelRpm;
        private bool _immediateWorkshopSync;

        public int ActiveSpatialVoices { get; private set; }
        public string CurrentMusicMode => _musicMode;
        public bool IsMuted => _musicMode == "off" || _musicMode == "muted";
        public bool IsAudioUnlocked => _audioUnlocked;
        public float CurrentWorkshopProximity01 { get; private set; }
        public float CurrentWheelSpeed01 => _wheelSpeed01;
        public float CurrentSluiceOpening01 => _sluiceOpening01;
        public Camera ListenerCamera => _listenerCamera;

        public void SetListenerCamera(Camera cam)
        {
            if (cam != null)
            {
                _listenerCamera = cam;
            }
        }

        private void Awake()
        {
            _atmosphereController = GetComponent<GhibliAtmosphereController>();
            string url = Application.absoluteURL;
            if (!string.IsNullOrEmpty(url) && url.IndexOf("capture=1", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                _musicMode = "muted";
            }
        }

        private void Start()
        {
#if !UNITY_WEBGL || UNITY_EDITOR
            EnsureEditorProceduralScoreSource();
#else
            FreeGuyJS_SetWebAudioMusicMode(_musicMode);
#endif
            ApplyMuteStateToLocalSources();
        }

        public void SetHeightSampler(WorldHeightSampler sampler)
        {
            _heightSampler = sampler;
        }

        public void SetWorkshopOrigin(Vector3 worldOrigin)
        {
            watermillWorkshopOrigin = worldOrigin;
        }

        public void ApplySluiceOpening(float sluice01)
        {
            _sluiceOpening01 = Mathf.Clamp01(sluice01);
            _immediateWorkshopSync = true;
        }

        public void SetCutawayOpen(bool cutawayOpen)
        {
            if (_cutawayOpen != cutawayOpen)
            {
                _cutawayOpen = cutawayOpen;
                _immediateWorkshopSync = true;
            }
        }

        /// <summary>
        /// Zero-GC per-frame coupled workshop foley update driven by SimulationBridgeController / CoupledWorkshopController.
        /// </summary>
        public void UpdateWorkshopMechanics(
            float sluice01,
            float wheelRpm,
            int hammerStrikeCount,
            bool cutawayOpen)
        {
            _hasExternalWheelRpm = true;
            _sluiceOpening01 = Mathf.Clamp01(sluice01);
            _wheelSpeed01 = (_sluiceOpening01 <= 0.001f && wheelRpm < 0.20f)
                ? 0.0f
                : Mathf.Clamp01(wheelRpm / 22.0f);
            _cutawayOpen = cutawayOpen;

            if (hammerStrikeCount != _hammerStrikeCount)
            {
                _hammerStrikeCount = hammerStrikeCount;
                if (_hammerStrikeCount > _lastSentStrikeCount)
                {
                    _immediateWorkshopSync = true;
                }
            }
        }

        public void RegisterSpatialEmitter(AudioSource emitter)
        {
            if (emitter != null && !_spatialPool.Contains(emitter))
            {
                emitter.spatialBlend = 1.0f;
                _spatialPool.Add(emitter);
            }
        }

        public void SetMusicMode(string mode)
        {
            string normalized = string.IsNullOrEmpty(mode) ? "auto" : mode.Trim().ToLowerInvariant();
            if (normalized != "muted" && normalized != "off" && normalized != "hat_then_dan_tinh")
            {
                normalized = "auto";
            }
            _musicMode = normalized;
            ApplyMuteStateToLocalSources();

#if UNITY_WEBGL && !UNITY_EDITOR
            FreeGuyJS_SetWebAudioMusicMode(_musicMode);
#endif
        }

        private void ApplyMuteStateToLocalSources()
        {
            bool muted = IsMuted;
            AudioListener.pause = false;
            AudioListener.volume = muted ? 0.0f : 1.0f;
            if (regionalMusicSource != null)
            {
                regionalMusicSource.spatialBlend = 0.0f; // Non-spatial regional score!
                regionalMusicSource.mute = muted;
            }
        }

        private void Update()
        {
            float dt = Mathf.Min(Time.unscaledDeltaTime > 0f ? Time.unscaledDeltaTime : Time.deltaTime, 0.1f);
            StepAudio(dt);
        }

        public void StepAudio(float dt)
        {
            if (Application.isPlaying)
            {
                // Unlock browser WebAudio on first pointer or keyboard gesture
                if (!_audioUnlocked && (Input.GetMouseButtonDown(0) || Input.GetMouseButtonDown(1) || Input.anyKeyDown))
                {
                    _audioUnlocked = true;
#if UNITY_WEBGL && !UNITY_EDITOR
                    FreeGuyJS_UnlockWebAudio();
                    FreeGuyJS_SetWebAudioMusicMode(_musicMode);
#else
                    if (regionalMusicSource != null && !regionalMusicSource.isPlaying && !IsMuted)
                    {
                        regionalMusicSource.Play();
                    }
#endif
                }

                // Keyboard [M] mute toggle inside Unity canvas
                if (Input.GetKeyDown(KeyCode.M))
                {
                    string nextMode = IsMuted ? "auto" : "muted";
                    SetMusicMode(nextMode);
#if UNITY_WEBGL && !UNITY_EDITOR
                    FreeGuyJS_EmitEvent(
                        "audio_state",
                        "{\"musicMode\":\"" + _musicMode + "\",\"unlocked\":" + (_audioUnlocked ? "true" : "false") + "}");
#endif
                }
            }

            // Smooth inertial wheel coast-down fallback when CoupledWorkshopController is not externally ticking
            if (!_hasExternalWheelRpm)
            {
                float coastRate = _sluiceOpening01 < _wheelSpeed01 ? 0.85f : 1.65f;
                _wheelSpeed01 = Mathf.Lerp(_wheelSpeed01, _sluiceOpening01, 1.0f - Mathf.Exp(-coastRate * dt));
                if (_sluiceOpening01 <= 0.001f && _wheelSpeed01 < 0.008f)
                {
                    _wheelSpeed01 = 0.0f;
                }
            }

            Camera cam = _listenerCamera != null ? _listenerCamera : Camera.main;
            if (_listenerCamera == null && cam != null)
            {
                _listenerCamera = cam;
            }
            if (cam == null)
            {
                return;
            }

            Transform camTransform = cam.transform;
            Vector3 camPos = camTransform.position;
            Vector3 camFwd = camTransform.forward;

            // 1. Underwater listener low-pass safety guard (380 Hz cutoff when submerged)
            bool submerged = false;
            if (_heightSampler != null)
            {
                float waterY = _heightSampler.SampleWaterSurfaceY(camPos.x, camPos.z);
                float terrainY = _heightSampler.SampleTerrainHeight(camPos.x, camPos.z);
                submerged = waterY > terrainY + 0.25f && camPos.y < waterY;
            }
            if (listenerLowPassFilter != null)
            {
                listenerLowPassFilter.cutoffFrequency = submerged ? 380.0f : 22000.0f;
            }

            // 2. Compute spillway & riverside watermill-forge proximity for ducking & foley spatialization
            float distToSpillway = Vector3.Distance(camPos, spillwayRoarOrigin);
            float spillwayProximity01 = 1.0f - Mathf.InverseLerp(32.0f, 225.0f, distToSpillway);

            float distToWorkshop = Vector3.Distance(camPos, watermillWorkshopOrigin);
            float workshopProximity01 = 1.0f - Mathf.InverseLerp(7.5f, 135.0f, distToWorkshop);
            CurrentWorkshopProximity01 = workshopProximity01;

            if (regionalMusicSource != null && !regionalMusicSource.mute)
            {
                float duckFactor = Mathf.Max(spillwayProximity01 * 0.72f, workshopProximity01 * _wheelSpeed01 * 0.30f);
                regionalMusicSource.volume = 0.42f * Mathf.Clamp01(1.0f - duckFactor);
            }

            // 3. Enforce <= 24 active spatial voices (closest emitters win, zero heap allocation)
            if (_spatialPool.Count > 1)
            {
                _distanceComparer.CameraPosition = camPos;
                _spatialPool.Sort(_distanceComparer);
            }

            bool globalMuted = IsMuted;
            int active = 0;
            for (int i = 0; i < _spatialPool.Count; i++)
            {
                AudioSource src = _spatialPool[i];
                if (src == null)
                {
                    continue;
                }
                bool allow = !globalMuted && active < MaxSpatialVoices;
                src.mute = !allow;
                if (allow && src.isPlaying)
                {
                    active++;
                }
            }
            ActiveSpatialVoices = active;

            // 4. Throttled 10 Hz dirty-gated sync (+ exact-frame hammer strike push) to browser WebAudio engine
            _webSyncTimer += dt;
            if (_webSyncTimer >= 0.10f || _immediateWorkshopSync)
            {
                _webSyncTimer = 0f;
                bool forcedWorkshop = _immediateWorkshopSync;
                _immediateWorkshopSync = false;
                _lastSentStrikeCount = _hammerStrikeCount;
#if UNITY_WEBGL && !UNITY_EDITOR
                float wind01 = _atmosphereController != null
                    ? Mathf.Clamp01(_atmosphereController.WindStrength)
                    : 0.38f;
                int diurnalCode = ResolveDiurnalCode(
                    _atmosphereController != null ? _atmosphereController.CurrentDiurnalPreset : "day");
                int weatherCode = ResolveWeatherCode(
                    _atmosphereController != null ? _atmosphereController.CurrentWeatherPreset : "clear");
                float rain01 = _atmosphereController != null
                    ? Mathf.Clamp01(_atmosphereController.RainIntensity)
                    : 0.0f;
                int submergedFlag = submerged ? 1 : 0;
                int cutawayFlag = _cutawayOpen ? 1 : 0;

                bool soundscapeDirty = !_hasLastWebAudioSync
                    || Mathf.Abs(spillwayProximity01 - _lastSentSpillway01) > 0.005f
                    || Mathf.Abs(wind01 - _lastSentWind01) > 0.005f
                    || submergedFlag != _lastSentSubmerged
                    || diurnalCode != _lastSentDiurnalCode;
                if (soundscapeDirty)
                {
                    _lastSentSpillway01 = spillwayProximity01;
                    _lastSentWind01 = wind01;
                    _lastSentSubmerged = submergedFlag;
                    _lastSentDiurnalCode = diurnalCode;
                    FreeGuyJS_UpdateWebSoundscape(spillwayProximity01, wind01, submergedFlag, diurnalCode);
                }

                bool listenerDirty = !_hasLastWebAudioSync
                    || (camPos - _lastSentCamPos).sqrMagnitude > 0.0025f
                    || (camFwd - _lastSentCamFwd).sqrMagnitude > 0.0004f
                    || weatherCode != _lastSentWeatherCode
                    || Mathf.Abs(rain01 - _lastSentRain01) > 0.005f;
                if (listenerDirty)
                {
                    _lastSentCamPos = camPos;
                    _lastSentCamFwd = camFwd;
                    _lastSentWeatherCode = weatherCode;
                    _lastSentRain01 = rain01;
                    FreeGuyJS_UpdateListenerPose(
                        camPos.x,
                        camPos.y,
                        camPos.z,
                        camFwd.x,
                        camFwd.y,
                        camFwd.z,
                        weatherCode,
                        rain01);
                }

                bool workshopDirty = !_hasLastWebAudioSync
                    || forcedWorkshop
                    || Mathf.Abs(workshopProximity01 - _lastSentWorkshopProx01) > 0.005f
                    || Mathf.Abs(_sluiceOpening01 - _lastSentSluice01) > 0.005f
                    || Mathf.Abs(_wheelSpeed01 - _lastSentWheelSpeed01) > 0.005f
                    || cutawayFlag != _lastSentCutawayFlag;
                if (workshopDirty)
                {
                    _lastSentWorkshopProx01 = workshopProximity01;
                    _lastSentSluice01 = _sluiceOpening01;
                    _lastSentWheelSpeed01 = _wheelSpeed01;
                    _lastSentCutawayFlag = cutawayFlag;
                    FreeGuyJS_UpdateWorkshopFoley(
                        workshopProximity01,
                        _sluiceOpening01,
                        _wheelSpeed01,
                        _hammerStrikeCount,
                        cutawayFlag);
                }

                _hasLastWebAudioSync = true;
#endif
            }
        }

        private static int ResolveDiurnalCode(string diurnal)
        {
            if (string.IsNullOrEmpty(diurnal)) return 1;
            switch (diurnal)
            {
                case "dawn": return 0;
                case "golden_sunset": return 2;
                case "night": return 3;
                default: return 1;
            }
        }

        private static int ResolveWeatherCode(string weather)
        {
            if (string.IsNullOrEmpty(weather)) return 0;
            switch (weather)
            {
                case "sunny_breeze": return 1;
                case "morning_valley_mist": return 2;
                case "sun_shower_rainbow": return 3;
                case "tropical_rain": return 4;
                case "monsoon_storm": return 5;
                default: return 0;
            }
        }

#if !UNITY_WEBGL || UNITY_EDITOR
        private void EnsureEditorProceduralScoreSource()
        {
            if (regionalMusicSource == null)
            {
                regionalMusicSource = gameObject.GetComponent<AudioSource>();
                if (regionalMusicSource == null)
                {
                    regionalMusicSource = gameObject.AddComponent<AudioSource>();
                }
            }

            if (regionalMusicSource.clip == null)
            {
                _proceduralFallbackClip = SynthesizeTayPentatonicClip();
                regionalMusicSource.clip = _proceduralFallbackClip;
                regionalMusicSource.loop = true;
                regionalMusicSource.playOnAwake = false;
                regionalMusicSource.spatialBlend = 0.0f;
                regionalMusicSource.volume = 0.36f;
            }
        }

        private static AudioClip SynthesizeTayPentatonicClip()
        {
            const int sampleRate = 24000;
            const float durationSec = 8.0f;
            int totalSamples = (int)(sampleRate * durationSec);
            float[] data = new float[totalSamples];

            // Gentle Tày Đàn Tính & Sáo Trúc D-pentatonic arpeggio (D4, F4, G4, A4, C5, D5)
            float[] notesHz = { 293.66f, 392.00f, 440.00f, 587.33f, 523.25f, 440.00f, 349.23f, 293.66f };
            int samplesPerStep = totalSamples / notesHz.Length;

            for (int i = 0; i < totalSamples; i++)
            {
                int step = Mathf.Min(notesHz.Length - 1, i / samplesPerStep);
                float localT = (i - step * samplesPerStep) / (float)sampleRate;
                float freq = notesHz[step];
                float env = Mathf.Min(1.0f, localT / 0.02f) * Mathf.Exp(-localT * 2.4f);
                float pluck = Mathf.Sin(2.0f * Mathf.PI * freq * localT) * 0.7f
                            + Mathf.Sin(4.0f * Mathf.PI * freq * localT) * 0.25f;
                float flutePad = Mathf.Sin(2.0f * Mathf.PI * 293.66f * (i / (float)sampleRate)) * 0.08f;
                data[i] = (pluck * env * 0.22f) + flutePad;
            }

            AudioClip clip = AudioClip.Create("ProceduralTayDanTinhLoop", totalSamples, 1, sampleRate, stream: false);
            clip.SetData(data, 0);
            return clip;
        }
#endif

        private void OnDestroy()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            FreeGuyJS_DisposeWebAudio();
#endif
            if (_proceduralFallbackClip != null)
            {
                Destroy(_proceduralFallbackClip);
                _proceduralFallbackClip = null;
            }
        }
    }
}
