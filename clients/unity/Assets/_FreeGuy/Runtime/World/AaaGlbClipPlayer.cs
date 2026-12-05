using System;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace FreeGuy.World
{
    /// <summary>
    /// Zero-GC Playables animation driver for AAA glTFast-imported <see cref="AnimationClip"/> assets
    /// (16 Cast villagers, 7 Fauna v2 species, kinetic vehicles, and spinning waterwheels).
    /// Blends smoothly between Idle (slot 0), Locomotion/Move (slot 1), and Action/Greet/Graze (slot 2)
    /// without requiring per-asset RuntimeAnimatorController files.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class AaaGlbClipPlayer : MonoBehaviour
    {
        [SerializeField] private AnimationClip[] clips = Array.Empty<AnimationClip>();
        [SerializeField] private int idleClipIndex = 0;
        [SerializeField] private int moveClipIndex = -1;
        [SerializeField] private int actionClipIndex = -1;
        [SerializeField] private bool autoPlayOnEnable = true;

        private PlayableGraph _graph;
        private AnimationMixerPlayable _mixer;
        private AnimationClipPlayable[] _clipPlayables;
        private Animator _animator;
        private bool _graphValid;
        private bool _isPaused;
        private float _targetMoveWeight;
        private float _targetActionWeight;
        private float _currentMoveWeight;
        private float _currentActionWeight;
        private float _phaseOffsetSec;

        public bool HasClips => clips != null && clips.Length > 0;
        public int ClipCount => clips != null ? clips.Length : 0;

        /// <summary>
        /// Assigns extracted glTF <see cref="AnimationClip"/> sub-assets at import/build time and resolves
        /// semantic Idle / Move / Action slot indices from canonical clip names.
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
                        _clipPlayables[i].SetTime(_phaseOffsetSec);
                    }
                }
            }
        }

        /// <summary>
        /// Sets desired locomotion/action blend weights (0..1). Strictly 0 B GC.
        /// </summary>
        public void SetBlendTargets(float moveWeight01, float actionWeight01 = 0f, float playbackSpeed = 1f)
        {
            _targetMoveWeight = Mathf.Clamp01(moveWeight01);
            _targetActionWeight = Mathf.Clamp01(actionWeight01);

            if (!_graphValid)
            {
                return;
            }

            if (moveClipIndex >= 0 && moveClipIndex < _clipPlayables.Length && _clipPlayables[moveClipIndex].IsValid())
            {
                _clipPlayables[moveClipIndex].SetSpeed(Mathf.Clamp(playbackSpeed, 0.25f, 2.5f));
            }
        }

        /// <summary>
        /// Zero-GC explicit blend step (called from SimulationAgentManager / FaunaHabitatController).
        /// </summary>
        public void StepBlend(float dt)
        {
            if (!_graphValid || _isPaused || dt <= 0f)
            {
                return;
            }

            float k = 1.0f - Mathf.Exp(-7.5f * dt);
            _currentMoveWeight = Mathf.Lerp(_currentMoveWeight, _targetMoveWeight, k);
            _currentActionWeight = Mathf.Lerp(_currentActionWeight, _targetActionWeight, k);
            ApplyMixerWeights();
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
            if (paused)
            {
                _graph.Stop();
            }
            else
            {
                _graph.Play();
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
            if (_graphValid && !_isPaused)
            {
                StepBlend(Time.deltaTime);
            }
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

            // Remove any legacy Animation component so Playables owns transform writes cleanly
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

            int connected = 0;
            for (int i = 0; i < count; i++)
            {
                AnimationClip clip = clips[i];
                if (clip == null)
                {
                    continue;
                }
                clip.wrapMode = WrapMode.Loop;
                AnimationClipPlayable playable = AnimationClipPlayable.Create(_graph, clip);
                playable.SetApplyFootIK(false);
                playable.SetApplyPlayableIK(false);
                if (_phaseOffsetSec > 0f)
                {
                    playable.SetTime(_phaseOffsetSec);
                }
                _graph.Connect(playable, 0, _mixer, i);
                _clipPlayables[i] = playable;
                connected++;
            }

            if (connected == 0)
            {
                _graph.Destroy();
                _clipPlayables = null;
                return;
            }

            AnimationPlayableOutput output = AnimationPlayableOutput.Create(_graph, "AaaGlbAnim", _animator);
            output.SetSourcePlayable(_mixer);

            _graphValid = true;
            ApplyMixerWeights();
            if (!_isPaused)
            {
                _graph.Play();
            }
        }

        private void ApplyMixerWeights()
        {
            if (!_graphValid || _clipPlayables == null)
            {
                return;
            }

            int count = _clipPlayables.Length;
            float wAction = actionClipIndex >= 0 && actionClipIndex < count ? _currentActionWeight : 0f;
            float wMove = moveClipIndex >= 0 && moveClipIndex < count ? _currentMoveWeight * (1f - wAction) : 0f;
            float wIdle = Mathf.Max(0f, 1f - wAction - wMove);

            if (idleClipIndex < 0 || idleClipIndex >= count)
            {
                wIdle = 0f;
            }

            float total = wIdle + wMove + wAction;
            if (total < 1e-4f)
            {
                wIdle = 1f;
                total = 1f;
            }
            float inv = 1f / total;

            for (int i = 0; i < count; i++)
            {
                float w = 0f;
                if (i == idleClipIndex) w += wIdle * inv;
                if (i == moveClipIndex) w += wMove * inv;
                if (i == actionClipIndex) w += wAction * inv;
                _mixer.SetInputWeight(i, w);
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
        }

        private void ResolveSemanticClipIndices()
        {
            idleClipIndex = 0;
            moveClipIndex = -1;
            actionClipIndex = -1;
            if (clips == null || clips.Length == 0)
            {
                return;
            }

            for (int i = 0; i < clips.Length; i++)
            {
                AnimationClip c = clips[i];
                if (c == null || string.IsNullOrEmpty(c.name)) continue;
                string n = c.name;
                if (n.IndexOf("Idle", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    idleClipIndex = i;
                }
                else if (n.IndexOf("Walk", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Fly", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Cruise", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Drive", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Row", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Spin", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (moveClipIndex < 0) moveClipIndex = i;
                }
                else if (n.IndexOf("Greet", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Graze", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Play", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Reach", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Flap", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Dive", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Glide", StringComparison.OrdinalIgnoreCase) >= 0
                    || n.IndexOf("Turn", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (actionClipIndex < 0) actionClipIndex = i;
                }
            }

            if (moveClipIndex < 0 && clips.Length >= 2)
            {
                moveClipIndex = idleClipIndex == 0 ? 1 : 0;
            }
            if (actionClipIndex < 0 && clips.Length >= 3)
            {
                for (int i = 0; i < clips.Length; i++)
                {
                    if (i != idleClipIndex && i != moveClipIndex)
                    {
                        actionClipIndex = i;
                        break;
                    }
                }
            }
        }
    }
}
