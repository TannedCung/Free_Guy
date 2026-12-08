using System;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-GC 5-channel Playables animation driver for AAA glTFast-imported <see cref="AnimationClip"/> assets
    /// (16 Cast villagers, 7 Fauna v2 species, kinetic vehicles, and spinning waterwheels).
    /// Blends smoothly across canonical semantic channels:
    /// <list type="bullet">
    ///   <item><b>Idle</b> (<c>Idle_Alive</c>, <c>Idle_Moored</c>, <c>Idle_Engine</c>)</item>
    ///   <item><b>Walk / Move</b> (<c>Walk_Natural</c>, <c>Fly_Soar</c>, <c>Fly_Flutter</c>, <c>Cruise_Lake</c>, <c>Drive_Cruise</c>, <c>Row_Scull</c>, <c>Spin_Steady</c>)</item>
    ///   <item><b>Run / Brisk</b> (<c>Run_Natural</c>, <c>Spin_Brisk</c>, <c>Dive_Swoop</c>)</item>
    ///   <item><b>Wave / Greet / Express</b> (<c>Greet_Wave_Talk</c>, <c>Play_Wag</c>, <c>Reach_Greet</c>, <c>Flap_Quack</c>, <c>Glide_Soar</c>)</item>
    ///   <item><b>Work / Craft / Graze / Steer</b> (<c>Work_Craft</c>, <c>Graze_Ruminate</c>, <c>Helm_Turn</c>, <c>Steer_Turn</c>)</item>
    /// </list>
    /// Guarantees seamless infinite looping even on glTFast clips without <c>m_LoopTime</c> metadata,
    /// velocity-matched playback speed (zero foot-sliding), and optional additive root banking/turn-lean.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class AaaGlbClipPlayer : MonoBehaviour
    {
        [SerializeField] private AnimationClip[] clips = Array.Empty<AnimationClip>();
        [SerializeField] private int idleClipIndex = 0;
        [SerializeField] private int walkClipIndex = -1;
        [SerializeField] private int runClipIndex = -1;
        [SerializeField] private int waveClipIndex = -1;
        [SerializeField] private int workClipIndex = -1;
        [SerializeField] private bool autoPlayOnEnable = true;

        private PlayableGraph _graph;
        private AnimationMixerPlayable _mixer;
        private AnimationClipPlayable[] _clipPlayables;
        private float[] _clipLengths;
        private bool[] _clipIsLooping;
        private bool[] _clipPlaying;
        private float[] _lastWeights;
        private Animator _animator;
        private bool _graphValid;
        private bool _isPaused;
        private bool _isDistancePaused;

        private static Camera s_cachedMainCam;
        private static Vector3 s_cachedCamPos;
        private static int s_cachedCamFrame = -1;
        private const float DistancePauseEnterSqr = 175f * 175f;
        private const float DistancePauseExitSqr = 155f * 155f;

        private float _targetWalkWeight;
        private float _targetRunWeight;
        private float _targetWaveWeight;
        private float _targetWorkWeight;
        private float _currentWalkWeight;
        private float _currentRunWeight;
        private float _currentWaveWeight;
        private float _currentWorkWeight;
        private float _activeIdleWeight = 1.0f;
        private float _activeWalkSpeed = 1.0f;
        private float _activeRunSpeed = 1.0f;
        private float _phaseOffsetSec;

        // Subtle additive turn-lean / head-look posture overlay (applied on visual child if present, zero bone fighting)
        private Transform _leanTarget;
        private Quaternion _leanBaseLocalRot = Quaternion.identity;
        private bool _leanTargetResolved;
        private float _smoothedTurnLeanDeg;

        public bool HasClips => clips != null && clips.Length > 0;
        public int ClipCount => clips != null ? clips.Length : 0;
        public int IdleClipIndex => idleClipIndex;
        public int WalkClipIndex => walkClipIndex;
        public int RunClipIndex => runClipIndex;
        public int WaveClipIndex => waveClipIndex;
        public int WorkClipIndex => workClipIndex;

        public float ActiveIdleWeight => _activeIdleWeight;
        public float ActiveWalkWeight => _currentWalkWeight;
        public float ActiveRunWeight => _currentRunWeight;
        public float ActiveWaveWeight => _currentWaveWeight;
        public float ActiveWorkWeight => _currentWorkWeight;
        public float ActiveWalkSpeed => _activeWalkSpeed;
        public float ActiveRunSpeed => _activeRunSpeed;
        public bool IsPaused => _isPaused;

        /// <summary>
        /// Assigns extracted glTF <see cref="AnimationClip"/> sub-assets at import/build time and resolves
        /// semantic Idle / Walk / Run / Wave / Work slot indices from canonical clip names.
        /// </summary>
        public void ConfigureClips(AnimationClip[] importedClips, bool autoPlay = true)
        {
            clips = importedClips ?? Array.Empty<AnimationClip>();
            autoPlayOnEnable = autoPlay;
            ResolveSemanticClipIndices();
        }

        public void SetPhaseOffset(float offsetSec)
        {
            _phaseOffsetSec = Mathf.Max(0f, offsetSec);
            if (_graphValid && _clipPlayables != null)
            {
                for (int i = 0; i < _clipPlayables.Length; i++)
                {
                    if (_clipPlayables[i].IsValid())
                    {
                        float len = (_clipLengths != null && i < _clipLengths.Length && _clipLengths[i] > 0.01f)
                            ? _clipLengths[i]
                            : 1.0f;
                        _clipPlayables[i].SetTime(_phaseOffsetSec % len);
                    }
                }
            }
        }

        /// <summary>
        /// Sets desired 5-channel blend targets and velocity-matched playback speeds. Strictly 0 B GC.
        /// </summary>
        public void SetStateWeights(
            float walkWeight01,
            float runWeight01,
            float waveWeight01,
            float workWeight01,
            float walkPlaybackSpeed = 1.0f,
            float runPlaybackSpeed = 1.0f)
        {
            _targetWalkWeight = Mathf.Clamp01(walkWeight01);
            _targetRunWeight = Mathf.Clamp01(runWeight01);
            _targetWaveWeight = Mathf.Clamp01(waveWeight01);
            _targetWorkWeight = Mathf.Clamp01(workWeight01);

            // If asset has no dedicated Run clip, promote Run weight cleanly into brisk Walk!
            if (runClipIndex < 0 && _targetRunWeight > 0.001f)
            {
                _targetWalkWeight = Mathf.Clamp01(Mathf.Max(_targetWalkWeight, _targetRunWeight));
                walkPlaybackSpeed = Mathf.Max(walkPlaybackSpeed, runPlaybackSpeed * 1.35f);
                _targetRunWeight = 0f;
            }
            // If asset has no dedicated Work clip, fall back cleanly to Wave/Action clip if present
            if (workClipIndex < 0 && _targetWorkWeight > 0.001f && waveClipIndex >= 0)
            {
                _targetWaveWeight = Mathf.Clamp01(Mathf.Max(_targetWaveWeight, _targetWorkWeight));
                _targetWorkWeight = 0f;
            }
            // If asset has no dedicated Wave clip, fall back cleanly to Work clip if present
            if (waveClipIndex < 0 && _targetWaveWeight > 0.001f && workClipIndex >= 0)
            {
                _targetWorkWeight = Mathf.Clamp01(Mathf.Max(_targetWorkWeight, _targetWaveWeight));
                _targetWaveWeight = 0f;
            }

            _activeWalkSpeed = Mathf.Clamp(walkPlaybackSpeed, 0.25f, 2.5f);
            _activeRunSpeed = Mathf.Clamp(runPlaybackSpeed, 0.35f, 2.6f);

            if (!_graphValid || _clipPlayables == null)
            {
                return;
            }

            if (walkClipIndex >= 0 && walkClipIndex < _clipPlayables.Length && _clipPlayables[walkClipIndex].IsValid())
            {
                _clipPlayables[walkClipIndex].SetSpeed(_activeWalkSpeed);
            }
            if (runClipIndex >= 0 && runClipIndex < _clipPlayables.Length && _clipPlayables[runClipIndex].IsValid())
            {
                _clipPlayables[runClipIndex].SetSpeed(_activeRunSpeed);
            }
        }

        /// <summary>
        /// Legacy 2-channel overload preserved for backward compatibility. Strictly 0 B GC.
        /// </summary>
        public void SetBlendTargets(float moveWeight01, float actionWeight01 = 0f, float playbackSpeed = 1f)
        {
            SetStateWeights(moveWeight01, 0f, actionWeight01, 0f, playbackSpeed, playbackSpeed);
        }

        /// <summary>
        /// Zero-GC explicit blend &amp; seamless loop wrap step. Works in both PlayMode (with PlayableGraph)
        /// and EditMode unit tests (updating smoothed state weights deterministically without PlayableGraph).
        /// </summary>
        public void StepBlend(float dt)
        {
            if (_isPaused || dt <= 0f)
            {
                return;
            }

            float k = 1.0f - Mathf.Exp(-8.5f * Mathf.Min(dt, 0.1f));
            _currentWalkWeight = Mathf.Lerp(_currentWalkWeight, _targetWalkWeight, k);
            _currentRunWeight = Mathf.Lerp(_currentRunWeight, _targetRunWeight, k);
            _currentWaveWeight = Mathf.Lerp(_currentWaveWeight, _targetWaveWeight, k);
            _currentWorkWeight = Mathf.Lerp(_currentWorkWeight, _targetWorkWeight, k);

            ComputeNormalizedWeights(out float wIdle, out float wWalk, out float wRun, out float wWave, out float wWork);
            _activeIdleWeight = wIdle;

            if (!_graphValid || _clipPlayables == null)
            {
                return;
            }

            ApplyMixerWeights(wIdle, wWalk, wRun, wWave, wWork);
            EnsureSeamlessLooping();
        }

        /// <summary>
        /// Applies subtle damped turn-banking lean on the first child root node (never clobbering skeleton bones).
        /// Strictly 0 B GC.
        /// </summary>
        public void ApplyTurnLean(float targetBankDeg, float dt)
        {
            if (dt <= 0f)
            {
                return;
            }
            if (!_leanTargetResolved)
            {
                _leanTargetResolved = true;
                if (transform.childCount > 0)
                {
                    _leanTarget = transform.GetChild(0);
                    _leanBaseLocalRot = _leanTarget.localRotation;
                }
            }
            if (_leanTarget == null)
            {
                return;
            }

            float clampedBank = Mathf.Clamp(targetBankDeg, -9.0f, 9.0f);
            float k = 1.0f - Mathf.Exp(-9.0f * Mathf.Min(dt, 0.1f));
            _smoothedTurnLeanDeg = Mathf.Lerp(_smoothedTurnLeanDeg, clampedBank, k);
            if (Mathf.Abs(_smoothedTurnLeanDeg) > 0.02f)
            {
                _leanTarget.localRotation = _leanBaseLocalRot * Quaternion.Euler(0f, 0f, _smoothedTurnLeanDeg);
            }
            else
            {
                _leanTarget.localRotation = _leanBaseLocalRot;
            }
        }

        public void SetPaused(bool paused)
        {
            if (_isPaused == paused)
            {
                return;
            }
            _isPaused = paused;
            if (!_graphValid)
            {
                return;
            }
            SyncGraphPlayState();
        }

        private void SyncGraphPlayState()
        {
            if (!_graphValid || !_graph.IsValid())
            {
                return;
            }
            bool shouldPlay = !_isPaused && !_isDistancePaused;
            if (shouldPlay)
            {
                if (!_graph.IsPlaying())
                {
                    _graph.Play();
                }
            }
            else
            {
                if (_graph.IsPlaying())
                {
                    _graph.Stop();
                }
            }
        }

        private void OnEnable()
        {
            if (Application.isPlaying && autoPlayOnEnable && HasClips)
            {
                EnsureGraph();
            }
        }

        private void OnDisable()
        {
            DestroyGraph();
        }

        private void OnDestroy()
        {
            DestroyGraph();
        }

        private void Update()
        {
            if (!_graphValid || _isPaused)
            {
                return;
            }

            // Zero-GC once-per-frame main camera cache for distance-LOD PlayableGraph culling
            int frame = Time.frameCount;
            if (s_cachedCamFrame != frame)
            {
                s_cachedCamFrame = frame;
                if (s_cachedMainCam == null || !s_cachedMainCam.isActiveAndEnabled)
                {
                    s_cachedMainCam = Camera.main;
                }
                if (s_cachedMainCam != null)
                {
                    s_cachedCamPos = s_cachedMainCam.transform.position;
                }
            }

            if (s_cachedMainCam != null)
            {
                Vector3 delta = transform.position - s_cachedCamPos;
                float sqrDist = delta.sqrMagnitude;
                if (!_isDistancePaused && sqrDist > DistancePauseEnterSqr)
                {
                    _isDistancePaused = true;
                    SyncGraphPlayState();
                    return;
                }
                if (_isDistancePaused)
                {
                    if (sqrDist < DistancePauseExitSqr)
                    {
                        _isDistancePaused = false;
                        SyncGraphPlayState();
                    }
                    else
                    {
                        return;
                    }
                }
            }

            StepBlend(Time.deltaTime);
        }

        private void EnsureGraph()
        {
            if (_graphValid || !HasClips)
            {
                return;
            }

            ResolveSemanticClipIndices();
            _animator = GetComponent<Animator>();
            if (_animator == null)
            {
                _animator = GetComponentInChildren<Animator>(includeInactive: true);
            }
            if (_animator == null)
            {
                _animator = gameObject.AddComponent<Animator>();
            }
            _animator.applyRootMotion = false;
            _animator.cullingMode = AnimatorCullingMode.CullUpdateTransforms;

            Animation legacyAnim = GetComponent<Animation>();
            if (legacyAnim != null)
            {
                legacyAnim.enabled = false;
            }

            int count = clips.Length;
            _graph = PlayableGraph.Create(name);
            _graph.SetTimeUpdateMode(DirectorUpdateMode.GameTime);

            _mixer = AnimationMixerPlayable.Create(_graph, count);
            _clipPlayables = new AnimationClipPlayable[count];
            _clipLengths = new float[count];
            _clipIsLooping = new bool[count];
            _clipPlaying = new bool[count];
            _lastWeights = new float[count];

            int connected = 0;
            for (int i = 0; i < count; i++)
            {
                AnimationClip clip = clips[i];
                if (clip == null)
                {
                    continue;
                }
                clip.wrapMode = WrapMode.Loop;
                float len = Mathf.Max(0.05f, clip.length);
                _clipLengths[i] = len;
                _clipIsLooping[i] = clip.isLooping;

                AnimationClipPlayable playable = AnimationClipPlayable.Create(_graph, clip);
                playable.SetApplyFootIK(false);
                playable.SetApplyPlayableIK(false);
                if (_phaseOffsetSec > 0f)
                {
                    playable.SetTime(_phaseOffsetSec % len);
                }
                _graph.Connect(playable, 0, _mixer, i);
                playable.Pause();
                _clipPlayables[i] = playable;
                _clipPlaying[i] = false;
                _lastWeights[i] = -1f;
                connected++;
            }

            if (connected == 0)
            {
                _graph.Destroy();
                _clipPlayables = null;
                _clipLengths = null;
                _clipIsLooping = null;
                _clipPlaying = null;
                _lastWeights = null;
                return;
            }

            AnimationPlayableOutput output = AnimationPlayableOutput.Create(_graph, "AaaGlbAnim", _animator);
            output.SetSourcePlayable(_mixer);

            _graphValid = true;
            if (walkClipIndex >= 0 && walkClipIndex < count && _clipPlayables[walkClipIndex].IsValid())
            {
                _clipPlayables[walkClipIndex].SetSpeed(_activeWalkSpeed);
            }
            if (runClipIndex >= 0 && runClipIndex < count && _clipPlayables[runClipIndex].IsValid())
            {
                _clipPlayables[runClipIndex].SetSpeed(_activeRunSpeed);
            }

            ComputeNormalizedWeights(out float wIdle, out float wWalk, out float wRun, out float wWave, out float wWork);
            _activeIdleWeight = wIdle;
            ApplyMixerWeights(wIdle, wWalk, wRun, wWave, wWork);
            if (!_isPaused)
            {
                _graph.Play();
            }
        }

        private void EnsureSeamlessLooping()
        {
            if (_clipPlayables == null || _clipLengths == null || _clipIsLooping == null)
            {
                return;
            }

            int count = _clipPlayables.Length;
            for (int i = 0; i < count; i++)
            {
                if (_clipIsLooping[i] || (_clipPlaying != null && !_clipPlaying[i]) || !_clipPlayables[i].IsValid())
                {
                    continue;
                }
                double len = _clipLengths[i];
                if (len <= 0.02)
                {
                    continue;
                }
                double t = _clipPlayables[i].GetTime();
                if (t >= len)
                {
                    _clipPlayables[i].SetTime(t % len);
                }
            }
        }

        private void ComputeNormalizedWeights(
            out float wIdle,
            out float wWalk,
            out float wRun,
            out float wWave,
            out float wWork)
        {
            int count = clips != null ? clips.Length : 0;
            // Priority layering: expressive Wave/Work overlay on idle; locomotion (Run/Walk) takes precedence when moving
            float rawRun = (runClipIndex >= 0 && runClipIndex < count) ? _currentRunWeight : 0f;
            float rawWalk = (walkClipIndex >= 0 && walkClipIndex < count) ? _currentWalkWeight * (1f - rawRun) : 0f;
            float locoSum = Mathf.Clamp01(rawRun + rawWalk);
            float remainForAction = Mathf.Max(0f, 1f - locoSum);

            float rawWave = (waveClipIndex >= 0 && waveClipIndex < count) ? _currentWaveWeight * remainForAction : 0f;
            float rawWork = (workClipIndex >= 0 && workClipIndex < count) ? _currentWorkWeight * Mathf.Max(0f, remainForAction - rawWave) : 0f;
            float rawIdle = (idleClipIndex >= 0 && idleClipIndex < count)
                ? Mathf.Max(0f, 1f - rawRun - rawWalk - rawWave - rawWork)
                : 0f;

            float total = rawIdle + rawWalk + rawRun + rawWave + rawWork;
            if (total < 1e-4f)
            {
                wIdle = 1f;
                wWalk = 0f;
                wRun = 0f;
                wWave = 0f;
                wWork = 0f;
                return;
            }

            float inv = 1f / total;
            wIdle = rawIdle * inv;
            wWalk = rawWalk * inv;
            wRun = rawRun * inv;
            wWave = rawWave * inv;
            wWork = rawWork * inv;
        }

        private void ApplyMixerWeights(float wIdle, float wWalk, float wRun, float wWave, float wWork)
        {
            if (!_graphValid || _clipPlayables == null)
            {
                return;
            }

            int count = _clipPlayables.Length;
            for (int i = 0; i < count; i++)
            {
                float w = 0f;
                if (i == idleClipIndex) w += wIdle;
                if (i == walkClipIndex) w += wWalk;
                if (i == runClipIndex) w += wRun;
                if (i == waveClipIndex) w += wWave;
                if (i == workClipIndex) w += wWork;

                bool active = w > 0.002f;
                float appliedW = active ? w : 0f;
                if (_lastWeights == null || Mathf.Abs(_lastWeights[i] - appliedW) > 0.0005f)
                {
                    _mixer.SetInputWeight(i, appliedW);
                    if (_lastWeights != null) _lastWeights[i] = appliedW;
                }

                // Pause zero-weight clip playables so Unity does NOT sample 4× unused 66-bone clips every frame!
                if (_clipPlaying != null && _clipPlaying[i] != active && _clipPlayables[i].IsValid())
                {
                    if (active)
                    {
                        _clipPlayables[i].Play();
                    }
                    else
                    {
                        _clipPlayables[i].Pause();
                    }
                    _clipPlaying[i] = active;
                }
            }
        }

        private void DestroyGraph()
        {
            if (_graphValid)
            {
                if (_graph.IsValid())
                {
                    _graph.Destroy();
                }
                _graphValid = false;
            }
            _clipPlayables = null;
            _clipLengths = null;
            _clipIsLooping = null;
            _clipPlaying = null;
            _lastWeights = null;
            _isDistancePaused = false;
        }

        public void ResolveSemanticClipIndices()
        {
            idleClipIndex = 0;
            walkClipIndex = -1;
            runClipIndex = -1;
            waveClipIndex = -1;
            workClipIndex = -1;
            if (clips == null || clips.Length == 0)
            {
                return;
            }

            bool foundExplicitIdle = false;
            for (int i = 0; i < clips.Length; i++)
            {
                AnimationClip c = clips[i];
                if (c == null || string.IsNullOrEmpty(c.name)) continue;
                string n = c.name;

                if (n.IndexOf("Idle", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (!foundExplicitIdle)
                    {
                        idleClipIndex = i;
                        foundExplicitIdle = true;
                    }
                }
                else if (n.IndexOf("Run", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Sprint", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Brisk", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Dive", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (runClipIndex < 0) runClipIndex = i;
                }
                else if (n.IndexOf("Walk", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Fly", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Cruise", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Drive", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Row", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Spin", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (walkClipIndex < 0)
                    {
                        walkClipIndex = i;
                    }
                    else if (runClipIndex < 0 && n.IndexOf("Fly", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        // Species with both Walk_Natural & Fly_Soar (e.g. Little Egret): bind Fly_Soar to Run/Aerial channel!
                        runClipIndex = i;
                    }
                }
                else if (n.IndexOf("Work", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Craft", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Graze", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Forage", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Dabble", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Turn", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Steer", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (workClipIndex < 0) workClipIndex = i;
                }
                else if (n.IndexOf("Wave", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Greet", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Play", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Reach", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Flap", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Glide", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (waveClipIndex < 0) waveClipIndex = i;
                }
            }

            // Fallback mapping if a custom GLB uses non-standard clip names
            if (walkClipIndex < 0 && clips.Length >= 2)
            {
                for (int i = 0; i < clips.Length; i++)
                {
                    if (i != idleClipIndex && i != runClipIndex && i != waveClipIndex && i != workClipIndex)
                    {
                        walkClipIndex = i;
                        break;
                    }
                }
            }
            if (waveClipIndex < 0 && workClipIndex < 0 && clips.Length >= 3)
            {
                for (int i = 0; i < clips.Length; i++)
                {
                    if (i != idleClipIndex && i != walkClipIndex && i != runClipIndex)
                    {
                        waveClipIndex = i;
                        break;
                    }
                }
            }
        }
    }
}
