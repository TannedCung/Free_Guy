using System;
using System.Collections.Generic;
using FreeGuy.Characters;
using FreeGuy.World;
using UnityEngine;

namespace FreeGuy.Simulation
{
    /// <summary>
    /// Hydrates, interpolates, and raycast-selects autonomous generative villagers (PersonaStatePayload)
    /// across offline Na Hang multi-waypoint landmark patrols, FastAPI v2 WorldSyncFramePayload streams,
    /// and legacy Django v1 Reverie tile snapshots.
    /// Zero per-frame managed heap allocations in Update().
    /// </summary>
    public sealed class SimulationAgentManager : MonoBehaviour
    {
        public sealed class VillagerEntity
        {
            public string PersonaId;
            public string DisplayName;
            public string Occupation;
            public string CurrentActivity;
            public string Pronunciatio;
            public string LatestUtterance;
            public string CurrentLandmarkId;
            public string ChattingWith;
            public bool IsPlayerControlled;
            public bool IsSeededOfflineDefault;
            public bool IsDistanceCulled;
            public bool CullStateInitialized;
            public Vector3 TargetPosition;
            public float TargetYawDeg;
            public float TargetSpeedMps;
            public Transform RootTransform;
            public CharacterAppearanceBinder AppearanceBinder;
            public VillagerAnimatorDriver AnimatorDriver;
            public AaaGlbClipPlayer AaaClipPlayer;
            public bool IsAaaCastPrefab;
            public Renderer[] ShadowRenderers;
            public bool ShadowsEnabled;
            public bool ShadowsInitialized;
        }

        [SerializeField] private GameObject villagerHumanoidPrefab;
        [SerializeField] private string[] aaaCastIds = Array.Empty<string>();
        [SerializeField] private GameObject[] aaaCastPrefabs = Array.Empty<GameObject>();

        private readonly Dictionary<string, VillagerEntity> _agentsById = new Dictionary<string, VillagerEntity>(64);
        private readonly List<VillagerEntity> _agentList = new List<VillagerEntity>(64);
        private readonly HashSet<string> _syncScratchIds = new HashSet<string>(64);

        private WorldHeightSampler _heightSampler;
        private GeoProjector _projector = GeoProjector.CreateDefaultNaHang();
        private string _locallyControlledPersonaId = "";
        private string _selectedPersonaId = "";
        private Transform _selectionRingTransform;
        private Camera _mainCam;
        private int _camLookupCounter;
        private int _qualityLevel = 1;
        private float _cullShowDistM = 420.0f;
        private float _cullHideDistM = 455.0f;
        private bool _hasCustomCullBudget;
        private bool _anyDistanceCulled;
        private bool _isHeadlessMode;

        public int ActiveAgentCount => _agentList.Count;
        public IReadOnlyList<VillagerEntity> Agents => _agentList;
        public string SelectedPersonaId => _selectedPersonaId;
        public string LocallyControlledPersonaId => _locallyControlledPersonaId;
        public bool IsHeadlessMode => _isHeadlessMode;

        public bool IsOfflineDefaultPersona(string personaId) =>
            !string.IsNullOrEmpty(personaId) &&
            _agentsById.TryGetValue(personaId, out VillagerEntity ent) &&
            ent != null &&
            ent.IsSeededOfflineDefault &&
            !ent.IsPlayerControlled;

        public void ApplyHeadlessState(bool headless)
        {
            _isHeadlessMode = headless;
            if (headless)
            {
                RestoreAllCulledAgents();
            }
        }

        public void SetQualityLevel(int level)
        {
            _qualityLevel = Mathf.Clamp(level, 0, 2);
            if (!_hasCustomCullBudget)
            {
                if (_qualityLevel == 0)
                {
                    _cullShowDistM = 280.0f;
                    _cullHideDistM = 310.0f;
                }
                else if (_qualityLevel == 1)
                {
                    _cullShowDistM = 420.0f;
                    _cullHideDistM = 455.0f;
                }
                else
                {
                    _cullShowDistM = 580.0f;
                    _cullHideDistM = 620.0f;
                }
            }
            if (_qualityLevel >= 2 || _isHeadlessMode)
            {
                RestoreAllCulledAgents();
            }
            else
            {
                ApplyDistanceCulling();
            }
        }

        public void SetDistanceCullBudget(float maxVisibleDistM, float hysteresisM = 15.0f)
        {
            _hasCustomCullBudget = true;
            _cullShowDistM = Mathf.Max(20.0f, maxVisibleDistM);
            _cullHideDistM = _cullShowDistM + Mathf.Max(0.0f, hysteresisM);
            if (_qualityLevel >= 2 || _isHeadlessMode)
            {
                RestoreAllCulledAgents();
            }
            else
            {
                ApplyDistanceCulling();
            }
        }

        public void ConfigureWorld(WorldHeightSampler sampler, in GeoProjector projector)
        {
            _heightSampler = sampler;
            _projector = projector;
        }

        public void AssignAaaCastPrefabs(string[] ids, GameObject[] prefabs)
        {
            aaaCastIds = ids ?? Array.Empty<string>();
            aaaCastPrefabs = prefabs ?? Array.Empty<GameObject>();
        }

        public void SyncPersonas(PersonaStatePayload[] personas)
        {
            SyncPersonas(personas, isOfflineSeed: false, pruneUnlistedOfflineDefaults: false);
        }

        public void SyncPersonas(
            PersonaStatePayload[] personas,
            bool isOfflineSeed,
            bool pruneUnlistedOfflineDefaults)
        {
            if (personas == null)
            {
                return;
            }

            if (pruneUnlistedOfflineDefaults)
            {
                _syncScratchIds.Clear();
                for (int i = 0; i < personas.Length; i++)
                {
                    if (personas[i] != null && !string.IsNullOrEmpty(personas[i].persona_id))
                    {
                        _syncScratchIds.Add(personas[i].persona_id);
                    }
                }

                for (int i = _agentList.Count - 1; i >= 0; i--)
                {
                    VillagerEntity existing = _agentList[i];
                    if (existing.IsSeededOfflineDefault &&
                        !existing.IsPlayerControlled &&
                        !_syncScratchIds.Contains(existing.PersonaId))
                    {
                        _agentsById.Remove(existing.PersonaId);
                        _agentList.RemoveAt(i);
                        if (existing.RootTransform != null)
                        {
                            if (Application.isPlaying)
                            {
                                Destroy(existing.RootTransform.gameObject);
                            }
                            else
                            {
                                DestroyImmediate(existing.RootTransform.gameObject);
                            }
                        }
                    }
                }
            }

            for (int i = 0; i < personas.Length; i++)
            {
                PersonaStatePayload p = personas[i];
                if (p == null || string.IsNullOrEmpty(p.persona_id))
                {
                    continue;
                }

                float wx = p.x;
                float wz = p.z;
                if (Mathf.Abs(wx) < 0.001f && Mathf.Abs(wz) < 0.001f && (p.tile_x != 70 || p.tile_y != 50))
                {
                    Vector2 fromTile = _projector.ReverieTileToUnityXZ(p.tile_x, p.tile_y);
                    wx = fromTile.x;
                    wz = fromTile.y;
                }
                float wy = _heightSampler != null ? _heightSampler.SampleWalkableHeight(wx, wz) : p.y;

                bool isNew = false;
                if (!_agentsById.TryGetValue(p.persona_id, out VillagerEntity ent))
                {
                    ent = SpawnVillager(p, wx, wy, wz, i, isOfflineSeed);
                    _agentsById[p.persona_id] = ent;
                    _agentList.Add(ent);
                    isNew = true;
                }
                else if (!isOfflineSeed)
                {
                    ent.IsSeededOfflineDefault = false;
                }

                if (!string.IsNullOrEmpty(p.name)) ent.DisplayName = p.name;
                if (!string.IsNullOrEmpty(p.occupation)) ent.Occupation = p.occupation;
                ent.CurrentActivity = p.current_activity ?? "";
                if (!string.IsNullOrEmpty(p.pronunciatio)) ent.Pronunciatio = p.pronunciatio;
                if (!string.IsNullOrEmpty(p.latest_utterance)) ent.LatestUtterance = p.latest_utterance;
                if (!string.IsNullOrEmpty(p.current_landmark_id)) ent.CurrentLandmarkId = p.current_landmark_id;
                ent.ChattingWith = p.chatting_with ?? "";

                bool locallyPossessed = !string.IsNullOrEmpty(_locallyControlledPersonaId) &&
                    string.Equals(_locallyControlledPersonaId, p.persona_id, StringComparison.Ordinal);
                ent.IsPlayerControlled = p.is_player_controlled || locallyPossessed;

                if (!isNew && !ent.IsAaaCastPrefab && ent.AppearanceBinder != null && p.appearance != null && HasExplicitAppearanceOverride(p.appearance))
                {
                    ent.AppearanceBinder.ApplyAppearance(p.appearance);
                }

                if (!ent.IsPlayerControlled)
                {
                    Vector3 newTarget = new Vector3(wx, wy, wz);
                    float yawDeg = p.yaw_rad * Mathf.Rad2Deg;
                    // When legacy Reverie tile snapshots omit yaw_rad (0.0), orient toward travel direction
                    if (Mathf.Abs(p.yaw_rad) < 1e-4f && ent.RootTransform != null)
                    {
                        float dx = newTarget.x - ent.RootTransform.position.x;
                        float dz = newTarget.z - ent.RootTransform.position.z;
                        if (dx * dx + dz * dz > 0.04f)
                        {
                            yawDeg = Mathf.Atan2(dx, dz) * Mathf.Rad2Deg;
                        }
                        else
                        {
                            yawDeg = ent.TargetYawDeg;
                        }
                    }

                    ent.TargetPosition = newTarget;
                    ent.TargetYawDeg = yawDeg;
                    ent.TargetSpeedMps = p.speed_m_per_s;
                }
            }
        }

        /// <summary>
        /// Zero-GC per-frame target update used by offline multi-waypoint landmark patrol loops.
        /// </summary>
        public void UpdateOfflinePersonaMotion(
            string personaId,
            Vector3 targetPos,
            float yawRad,
            float speedMps,
            string activity)
        {
            if (!_agentsById.TryGetValue(personaId, out VillagerEntity ent) || ent.IsPlayerControlled)
            {
                return;
            }

            ent.TargetPosition = targetPos;
            ent.TargetYawDeg = yawRad * Mathf.Rad2Deg;
            ent.TargetSpeedMps = speedMps;
            if (activity != null)
            {
                ent.CurrentActivity = activity;
            }
        }

        public void SetPlayerControlledAgent(string personaId)
        {
            _locallyControlledPersonaId = personaId ?? "";
            for (int i = 0; i < _agentList.Count; i++)
            {
                VillagerEntity ent = _agentList[i];
                bool wasControlled = ent.IsPlayerControlled;
                ent.IsPlayerControlled = !string.IsNullOrEmpty(_locallyControlledPersonaId) &&
                    string.Equals(ent.PersonaId, _locallyControlledPersonaId, StringComparison.Ordinal);
                if (ent.IsPlayerControlled && ent.IsDistanceCulled && ent.RootTransform != null)
                {
                    ent.IsDistanceCulled = false;
                    ent.RootTransform.gameObject.SetActive(true);
                }
                if (wasControlled && !ent.IsPlayerControlled && ent.RootTransform != null)
                {
                    ent.TargetPosition = ent.RootTransform.position;
                    ent.TargetYawDeg = ent.RootTransform.eulerAngles.y;
                }
            }
        }

        public void SetSelectedVillager(string personaId)
        {
            _selectedPersonaId = personaId ?? "";
            if (string.IsNullOrEmpty(_selectedPersonaId) || !_agentsById.ContainsKey(_selectedPersonaId))
            {
                if (_selectionRingTransform != null)
                {
                    _selectionRingTransform.gameObject.SetActive(false);
                }
                return;
            }

            EnsureSelectionRing();
            if (_selectionRingTransform != null)
            {
                _selectionRingTransform.gameObject.SetActive(true);
            }
            if (_agentsById.TryGetValue(_selectedPersonaId, out VillagerEntity selectedEnt) &&
                selectedEnt.IsDistanceCulled &&
                selectedEnt.RootTransform != null)
            {
                selectedEnt.IsDistanceCulled = false;
                selectedEnt.RootTransform.gameObject.SetActive(true);
            }
        }

        public Transform TryGetAgentTransform(string personaId)
        {
            return !string.IsNullOrEmpty(personaId) && _agentsById.TryGetValue(personaId, out VillagerEntity ent)
                ? ent.RootTransform
                : null;
        }

        public VillagerEntity TryGetAgent(string personaId)
        {
            return !string.IsNullOrEmpty(personaId) && _agentsById.TryGetValue(personaId, out VillagerEntity ent)
                ? ent
                : null;
        }

        /// <summary>
        /// Picks the closest visible villager hit by a camera ray using both physics CapsuleCollider
        /// hit detection and forgiving diorama-scale ray-to-capsule distance testing.
        /// </summary>
        public VillagerEntity TryPickVillagerByRay(Ray ray, float maxDistanceM = 1800f)
        {
            if (_agentList.Count == 0)
            {
                return null;
            }

            // 1. Direct physics collider hit check
            float terrainHitDist = maxDistanceM;
            if (Physics.Raycast(ray, out RaycastHit hit, maxDistanceM))
            {
                VillagerEntity directEntity = FindEntityOwningTransform(hit.transform);
                if (directEntity != null)
                {
                    return directEntity;
                }
                terrainHitDist = hit.distance;
            }

            // 2. Forgiving ray-to-vertical-capsule pick for comfortable clicking from elevated diorama presets
            Vector3 ro = ray.origin;
            Vector3 rd = ray.direction.normalized;
            VillagerEntity best = null;
            float bestRayT = terrainHitDist + 1.5f;
            float bestRadialNorm = 1.0f;

            for (int i = 0; i < _agentList.Count; i++)
            {
                VillagerEntity ent = _agentList[i];
                if (ent.RootTransform == null || !ent.RootTransform.gameObject.activeInHierarchy)
                {
                    continue;
                }

                Vector3 basePos = ent.RootTransform.position;
                Vector3 center = basePos + new Vector3(0f, 0.92f, 0f);
                Vector3 toCenter = center - ro;
                float tProj = Vector3.Dot(toCenter, rd);
                if (tProj < 0.5f || tProj > terrainHitDist + 1.5f)
                {
                    continue;
                }

                Vector3 closestOnRay = ro + rd * tProj;
                float clampedY = Mathf.Clamp(closestOnRay.y, basePos.y - 0.15f, basePos.y + 1.95f);
                Vector3 closestOnSeg = new Vector3(basePos.x, clampedY, basePos.z);
                float distToAxis = Vector3.Distance(closestOnRay, closestOnSeg);

                // Slightly wider pick tolerance when camera is far away in overview mode
                float pickRadius = Mathf.Clamp(0.50f + tProj * 0.0045f, 0.50f, 1.40f);
                if (distToAxis <= pickRadius)
                {
                    float norm = distToAxis / pickRadius;
                    if (best == null || norm < bestRadialNorm - 0.12f || (Mathf.Abs(norm - bestRadialNorm) <= 0.12f && tProj < bestRayT))
                    {
                        best = ent;
                        bestRayT = tProj;
                        bestRadialNorm = norm;
                    }
                }
            }

            return best;
        }

        private VillagerEntity FindEntityOwningTransform(Transform hitTransform)
        {
            Transform cur = hitTransform;
            while (cur != null && cur != transform)
            {
                for (int i = 0; i < _agentList.Count; i++)
                {
                    if (_agentList[i].RootTransform == cur)
                    {
                        return _agentList[i];
                    }
                }
                cur = cur.parent;
            }
            return null;
        }

        private VillagerEntity SpawnVillager(
            PersonaStatePayload p,
            float wx,
            float wy,
            float wz,
            int indexHint,
            bool isOfflineSeed)
        {
            PersonaAppearancePayload appearance = ResolveOrSynthesizeAppearance(p, indexHint);
            GameObject aaaPrefab = ResolveAaaCastPrefab(p, appearance, indexHint);
            bool useAaaCast = aaaPrefab != null;

            GameObject go;
            if (useAaaCast)
            {
                go = Instantiate(aaaPrefab, transform);
            }
            else
            {
                go = villagerHumanoidPrefab != null
                    ? Instantiate(villagerHumanoidPrefab, transform)
                    : new GameObject($"Villager_{p.persona_id}");
            }
            go.name = $"Villager_{p.persona_id}";
            go.SetActive(true);

            go.transform.SetPositionAndRotation(
                new Vector3(wx, wy, wz),
                Quaternion.Euler(0f, p.yaw_rad * Mathf.Rad2Deg, 0f));

            CharacterAppearanceBinder binder = null;
            VillagerAnimatorDriver anim = null;
            AaaGlbClipPlayer clipPlayer = null;
            Renderer[] shadowRenderers = null;

            if (useAaaCast)
            {
                if (appearance != null && appearance.height_scale > 0.5f && appearance.height_scale < 1.35f)
                {
                    float hs = Mathf.Clamp(appearance.height_scale, 0.86f, 1.12f);
                    go.transform.localScale = new Vector3(hs, hs, hs);
                }
                clipPlayer = go.GetComponent<AaaGlbClipPlayer>();
                if (clipPlayer != null)
                {
                    clipPlayer.SetPhaseOffset((indexHint * 0.73f) % 4.0f);
                }
                shadowRenderers = ConfigureAaaCastShadowRenderers(go);
            }
            else
            {
                binder = go.GetComponent<CharacterAppearanceBinder>();
                if (binder == null)
                {
                    binder = go.AddComponent<CharacterAppearanceBinder>();
                }
                binder.ApplyAppearance(appearance);

                anim = go.GetComponent<VillagerAnimatorDriver>();
                if (anim == null)
                {
                    anim = go.AddComponent<VillagerAnimatorDriver>();
                }
                anim.InitializeRigLinks();
            }

            CapsuleCollider col = go.GetComponent<CapsuleCollider>();
            if (col == null)
            {
                col = go.AddComponent<CapsuleCollider>();
            }
            col.center = new Vector3(0f, 0.90f, 0f);
            col.radius = 0.34f;
            col.height = 1.80f;

            string defaultEmoji = !string.IsNullOrEmpty(p.pronunciatio) ? p.pronunciatio : "🌿";
            return new VillagerEntity
            {
                PersonaId = p.persona_id,
                DisplayName = !string.IsNullOrEmpty(p.name) ? p.name : p.persona_id,
                Occupation = !string.IsNullOrEmpty(p.occupation) ? p.occupation : "Na Hang Villager",
                CurrentActivity = p.current_activity ?? "",
                Pronunciatio = defaultEmoji,
                LatestUtterance = p.latest_utterance ?? "",
                CurrentLandmarkId = p.current_landmark_id ?? "",
                ChattingWith = p.chatting_with ?? "",
                IsSeededOfflineDefault = isOfflineSeed,
                RootTransform = go.transform,
                TargetPosition = new Vector3(wx, wy, wz),
                TargetYawDeg = p.yaw_rad * Mathf.Rad2Deg,
                TargetSpeedMps = p.speed_m_per_s,
                AppearanceBinder = binder,
                AnimatorDriver = anim,
                AaaClipPlayer = clipPlayer,
                IsAaaCastPrefab = useAaaCast,
                ShadowRenderers = shadowRenderers,
                ShadowsEnabled = true,
                ShadowsInitialized = false
            };
        }

        private static readonly string[] NonShadowSubmeshTokens =
        {
            "cornea", "eyes", "eye_", "teeth", "tongue", "visor", "clasp",
            "hardware", "tassel", "mustache", "tools", "lash", "brow", "flute", "gourd"
        };

        private static Renderer[] ConfigureAaaCastShadowRenderers(GameObject root)
        {
            if (root == null) return Array.Empty<Renderer>();
            Renderer[] all = root.GetComponentsInChildren<Renderer>(includeInactive: true);
            if (all == null || all.Length == 0) return Array.Empty<Renderer>();
            List<Renderer> mainCasters = new List<Renderer>(all.Length);
            for (int i = 0; i < all.Length; i++)
            {
                Renderer r = all[i];
                if (r == null) continue;
                string rName = (r.gameObject.name ?? "").ToLowerInvariant();
                string mName = (r.sharedMaterial != null && r.sharedMaterial.name != null)
                    ? r.sharedMaterial.name.ToLowerInvariant()
                    : "";
                bool skipShadow = false;
                for (int k = 0; k < NonShadowSubmeshTokens.Length; k++)
                {
                    string tok = NonShadowSubmeshTokens[k];
                    if (rName.Contains(tok) || mName.Contains(tok))
                    {
                        skipShadow = true;
                        break;
                    }
                }
                if (skipShadow)
                {
                    r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                }
                else
                {
                    mainCasters.Add(r);
                }
            }
            return mainCasters.ToArray();
        }

        private GameObject ResolveAaaCastPrefab(PersonaStatePayload p, PersonaAppearancePayload app, int indexHint)
        {
            if (aaaCastPrefabs == null || aaaCastPrefabs.Length == 0)
            {
                return null;
            }

            string idLow = (p.persona_id ?? "").ToLowerInvariant();
            string occLow = (p.occupation ?? "").ToLowerInvariant();
            string styleLow = (app != null ? (app.clothing_style ?? "") : "").ToLowerInvariant();
            string hatLow = (app != null ? (app.hat_type ?? "") : "").ToLowerInvariant();
            string propLow = (app != null ? (app.held_prop ?? "") : "").ToLowerInvariant();
            string ageLow = (app != null ? (app.age_tier ?? "") : "").ToLowerInvariant();

            string desiredKey = null;
            if (idLow.Contains("blacksmith") || occLow.Contains("blacksmith") || occLow.Contains("forge") || propLow.Contains("hammer"))
                desiredKey = "sim_archetype_blacksmith";
            else if (idLow.Contains("distill") || occLow.Contains("distill") || occLow.Contains("rượu") || propLow.Contains("wine"))
                desiredKey = "sim_archetype_ruou_distiller";
            else if (idLow.Contains("artisan_tea") || idLow.Contains("ba_luyen") || styleLow.Contains("shan_tea") || occLow.Contains("tea"))
                desiredKey = "sim_archetype_shan_tea_harvester";
            else if (idLow.Contains("dao_ritual") || hatLow.Contains("dao_ritual_crown") || occLow.Contains("ritual"))
                desiredKey = "sim_archetype_dao_ritual_master";
            else if (idLow.Contains("hat_then") || propLow.Contains("dan_tinh") || occLow.Contains("then") || occLow.Contains("musician"))
                desiredKey = "sim_archetype_hat_then_musician";
            else if (idLow.Contains("brocade") || idLow.Contains("weaver") || occLow.Contains("weaver") || occLow.Contains("brocade"))
                desiredKey = "nahang_tay_weaver";
            else if (idLow.Contains("ky_su") || idLow.Contains("evn_inspector") || styleLow.Contains("evn_inspector") || occLow.Contains("dam"))
                desiredKey = "nahang_evn_inspector";
            else if (idLow.Contains("grid") || occLow.Contains("grid") || occLow.Contains("substation") || occLow.Contains("electric"))
                desiredKey = "nahang_grid_tech";
            else if (idLow.Contains("anh_tuan") || idLow.Contains("skipper") || styleLow.Contains("skipper") || occLow.Contains("boat"))
                desiredKey = "nahang_boat_skipper";
            else if (idLow.Contains("chi_ha") || idLow.Contains("barista") || styleLow.Contains("barista") || occLow.Contains("cafe"))
                desiredKey = "nahang_barista";
            else if (idLow.Contains("fish") || styleLow.Contains("fisher") || occLow.Contains("fish") || propLow.Contains("fishing"))
                desiredKey = "nahang_fisherman";
            else if (idLow.Contains("sketch") || idLow.Contains("artist") || occLow.Contains("artist") || occLow.Contains("paint"))
                desiredKey = "nahang_sketch_artist";
            else if (ageLow == "child" || idLow.Contains("child") || occLow.Contains("student") || occLow.Contains("school"))
                desiredKey = "nahang_tay_schoolchild";
            else if (ageLow == "youth" || idLow.Contains("flute") || propLow.Contains("flute"))
                desiredKey = "sim_archetype_flute_youth";
            else if (idLow.Contains("ba_hoa") || (hatLow.Contains("dao") && ageLow == "elder"))
                desiredKey = "ba_hoa_red_dao_matriarch";
            else if (idLow.Contains("red_dao") || hatLow.Contains("dao") || occLow.Contains("dao"))
                desiredKey = "sim_archetype_red_dao_woman";

            if (!string.IsNullOrEmpty(desiredKey) && aaaCastIds != null)
            {
                int count = Mathf.Min(aaaCastIds.Length, aaaCastPrefabs.Length);
                for (int i = 0; i < count; i++)
                {
                    if (aaaCastPrefabs[i] != null && string.Equals(aaaCastIds[i], desiredKey, StringComparison.OrdinalIgnoreCase))
                    {
                        return aaaCastPrefabs[i];
                    }
                }
            }

            // Deterministic spread across all loaded AAA cast prefabs so every villager in Na Hang is AAA!
            uint h = HashFnv1a(!string.IsNullOrEmpty(p.persona_id) ? p.persona_id : indexHint.ToString());
            int start = (int)(h % (uint)aaaCastPrefabs.Length);
            for (int k = 0; k < aaaCastPrefabs.Length; k++)
            {
                GameObject cand = aaaCastPrefabs[(start + k) % aaaCastPrefabs.Length];
                if (cand != null)
                {
                    return cand;
                }
            }
            return null;
        }

        private static bool HasExplicitAppearanceOverride(PersonaAppearancePayload a)
        {
            if (a == null) return false;
            return (!string.IsNullOrEmpty(a.hat_type) && a.hat_type != "none")
                || !string.IsNullOrEmpty(a.headgear)
                || !string.IsNullOrEmpty(a.clothing_style)
                || !string.IsNullOrEmpty(a.outfit_set)
                || (!string.IsNullOrEmpty(a.held_prop) && a.held_prop != "none")
                || (!string.IsNullOrEmpty(a.hand_prop) && a.hand_prop != "none");
        }

        private static PersonaAppearancePayload ResolveOrSynthesizeAppearance(PersonaStatePayload p, int indexHint)
        {
            if (p.appearance != null && HasExplicitAppearanceOverride(p.appearance))
            {
                return p.appearance;
            }

            // Deterministic highland cultural archetype fallback for legacy Django/FastAPI agents lacking 7D appearance
            uint h = HashFnv1a(p.persona_id ?? p.name ?? indexHint.ToString());
            int slot = (int)(h % 6u);
            switch (slot)
            {
                case 0:
                    return new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 1.0f,
                        hat_type = "khan_cham_tay",
                        clothing_style = "tay_cham_indigo_tunic",
                        held_prop = "woven_brocade_basket",
                        primary_cloth_hex = "#293b63",
                        secondary_cloth_hex = "#bd563e",
                        accent_cloth_hex = "#ece5d4"
                    };
                case 1:
                    return new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 0.98f,
                        hat_type = "khan_do_dao_turban",
                        clothing_style = "dao_do_ceremonial_tunic",
                        held_prop = "shan_tea_gui_basket",
                        primary_cloth_hex = "#232c43",
                        secondary_cloth_hex = "#8f2d2d",
                        accent_cloth_hex = "#deb048"
                    };
                case 2:
                    return new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 1.04f,
                        hat_type = "engineer_helmet",
                        clothing_style = "evn_inspector_vest",
                        held_prop = "dam_clipboard_gauge",
                        primary_cloth_hex = "#3f5770",
                        secondary_cloth_hex = "#d98c2b",
                        accent_cloth_hex = "#f2ecdc"
                    };
                case 3:
                    return new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 0.96f,
                        hat_type = "conical_non_la",
                        clothing_style = "barista_linen_apron",
                        held_prop = "phin_coffee_tray",
                        primary_cloth_hex = "#547848",
                        secondary_cloth_hex = "#f2ecdc",
                        accent_cloth_hex = "#bd563e"
                    };
                case 4:
                    return new PersonaAppearancePayload
                    {
                        age_tier = "adult",
                        height_scale = 1.02f,
                        hat_type = "skipper_visored_cap",
                        clothing_style = "skipper_life_vest",
                        held_prop = "bamboo_flute_sao",
                        primary_cloth_hex = "#f2ecdc",
                        secondary_cloth_hex = "#bd563e",
                        accent_cloth_hex = "#2b737a"
                    };
                default:
                    return new PersonaAppearancePayload
                    {
                        age_tier = "elder",
                        height_scale = 0.95f,
                        hat_type = "conical_non_la",
                        clothing_style = "river_fisher_shirt",
                        held_prop = "dan_tinh_lute",
                        primary_cloth_hex = "#36685a",
                        secondary_cloth_hex = "#c7ab74",
                        accent_cloth_hex = "#bd563e"
                    };
            }
        }

        private static uint HashFnv1a(string s)
        {
            uint h = 2166136261u;
            if (string.IsNullOrEmpty(s)) return h;
            for (int i = 0; i < s.Length; i++)
            {
                h ^= s[i];
                h *= 16777619u;
            }
            return h;
        }

        private void EnsureSelectionRing()
        {
            if (_selectionRingTransform != null)
            {
                return;
            }

            GameObject ringGo = new GameObject("SelectedVillagerRing");
            ringGo.transform.SetParent(transform, worldPositionStays: false);

            GhibliMeshBuilder b = new GhibliMeshBuilder();
            const int segs = 20;
            const float innerR = 0.44f;
            const float outerR = 0.58f;
            Color32 ringCol = GhibliMeshBuilder.Hex("#ffd27d", nightGlow: 235);
            for (int i = 0; i < segs; i++)
            {
                float a0 = (i / (float)segs) * Mathf.PI * 2f;
                float a1 = ((i + 1) / (float)segs) * Mathf.PI * 2f;
                Vector3 i0 = new Vector3(Mathf.Cos(a0) * innerR, 0.03f, Mathf.Sin(a0) * innerR);
                Vector3 o0 = new Vector3(Mathf.Cos(a0) * outerR, 0.03f, Mathf.Sin(a0) * outerR);
                Vector3 o1 = new Vector3(Mathf.Cos(a1) * outerR, 0.03f, Mathf.Sin(a1) * outerR);
                Vector3 i1 = new Vector3(Mathf.Cos(a1) * innerR, 0.03f, Mathf.Sin(a1) * innerR);
                b.AddQuad(i0, i1, o1, o0, ringCol, Vector3.up);
            }

            ringGo.AddComponent<MeshFilter>().sharedMesh = b.ToMesh("SelectedVillagerRing_Mesh");
            MeshRenderer mr = ringGo.AddComponent<MeshRenderer>();
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;

            Shader sh = Shader.Find("FreeGuy/GhibliGouacheLit") ?? Shader.Find("Universal Render Pipeline/Lit");
            if (sh != null)
            {
                Material mat = new Material(sh) { name = "Runtime_SelectionRingMat" };
                mat.SetFloat("_UseVertexColorAlbedo", 1.0f);
                mr.sharedMaterial = mat;
            }

            _selectionRingTransform = ringGo.transform;
        }

        private void Update()
        {
            StepAgents(Time.deltaTime);
        }

        public void StepAgents(float dt)
        {
            if (dt <= 0f)
            {
                return;
            }

            Camera cam = ResolveActiveMainCamera();
            bool hasCam = cam != null;
            bool shouldCull = hasCam && _qualityLevel <= 1;
            if (!shouldCull)
            {
                RestoreAllCulledAgents();
            }

            Vector3 camPos = hasCam ? cam.transform.position : Vector3.zero;
            int frameCount = Time.frameCount;
            float farThrottleDist = _qualityLevel <= 0 ? 210f : (_qualityLevel == 1 ? 310f : 420f);
            float cullAnimDist = _qualityLevel <= 0 ? 310f : (_qualityLevel == 1 ? 460f : 620f);
            float farThrottleSq = farThrottleDist * farThrottleDist;
            float cullAnimSq = cullAnimDist * cullAnimDist;
            float showSq = _cullShowDistM * _cullShowDistM;
            float hideSq = _cullHideDistM * _cullHideDistM;
            bool anyCulledNow = false;

            int count = _agentList.Count;
            for (int i = 0; i < count; i++)
            {
                VillagerEntity ent = _agentList[i];
                if (ent.RootTransform == null)
                {
                    continue;
                }

                bool isSelected = !string.IsNullOrEmpty(_selectedPersonaId) &&
                                  string.Equals(ent.PersonaId, _selectedPersonaId, StringComparison.Ordinal);

                if (ent.IsPlayerControlled)
                {
                    if (ent.IsDistanceCulled)
                    {
                        ent.IsDistanceCulled = false;
                        ent.RootTransform.gameObject.SetActive(true);
                    }
                    continue;
                }

                Vector3 cur = ent.RootTransform.position;
                float stepRate = ent.TargetSpeedMps > 0.05f
                    ? Mathf.Max(1.05f, ent.TargetSpeedMps * 1.18f)
                    : 1.6f;
                Vector3 next = Vector3.MoveTowards(cur, ent.TargetPosition, stepRate * dt);
                if (_heightSampler != null)
                {
                    next.y = _heightSampler.SampleWalkableHeight(next.x, next.z);
                }
                if (string.Equals(ent.CurrentLandmarkId, "substation_220kv", StringComparison.Ordinal))
                {
                    if (Physics.Raycast(new Vector3(next.x, next.y + 4.5f, next.z), Vector3.down, out RaycastHit deckHit, 8.0f))
                    {
                        if (deckHit.point.y > next.y && deckHit.point.y < next.y + 3.5f)
                        {
                            next.y = deckHit.point.y;
                        }
                    }
                }
                ent.RootTransform.position = next;

                // Zero-GC distance shadow culling on multi-submesh AAA Cast villagers (45m cutoff w/ 42m hysteresis)
                if (hasCam && ent.ShadowRenderers != null && ent.ShadowRenderers.Length > 0)
                {
                    float camDistSqShadow = (next - camPos).sqrMagnitude;
                    bool wantShadows = isSelected || ent.IsPlayerControlled || (ent.ShadowsEnabled ? camDistSqShadow <= 45f * 45f : camDistSqShadow <= 42f * 42f);
                    if (!ent.ShadowsInitialized || ent.ShadowsEnabled != wantShadows)
                    {
                        ent.ShadowsInitialized = true;
                        ent.ShadowsEnabled = wantShadows;
                        UnityEngine.Rendering.ShadowCastingMode mode = wantShadows
                            ? UnityEngine.Rendering.ShadowCastingMode.On
                            : UnityEngine.Rendering.ShadowCastingMode.Off;
                        for (int sr = 0; sr < ent.ShadowRenderers.Length; sr++)
                        {
                            if (ent.ShadowRenderers[sr] != null)
                            {
                                ent.ShadowRenderers[sr].shadowCastingMode = mode;
                            }
                        }
                    }
                }

                if (shouldCull)
                {
                    UpdateAgentDistanceCulling(ent, next, camPos, showSq, hideSq, isSelected);
                    if (ent.IsDistanceCulled)
                    {
                        anyCulledNow = true;
                        continue;
                    }
                }

                float horizMoved = Vector2.Distance(new Vector2(cur.x, cur.z), new Vector2(next.x, next.z));
                float movedSpeed = dt > 1e-4f ? horizMoved / dt : 0f;

                float desiredYawDeg = ent.TargetYawDeg;
                string animActivity = ent.CurrentActivity;

                // Zero-GC proximity social encounter: when paused near a neighbor (<= 2.7m), face & greet warmly
                if (movedSpeed < 0.18f)
                {
                    for (int j = 0; j < count; j++)
                    {
                        if (j == i) continue;
                        VillagerEntity other = _agentList[j];
                        if (other.RootTransform == null || other.IsDistanceCulled) continue;
                        Vector3 diff = other.RootTransform.position - next;
                        diff.y = 0f;
                        float distSq = diff.sqrMagnitude;
                        if (distSq > 0.09f && distSq <= 7.29f)
                        {
                            desiredYawDeg = Mathf.Atan2(diff.x, diff.z) * Mathf.Rad2Deg;
                            if (VillagerAnimatorDriver.ClassifyActivityId(animActivity) == VillagerAnimatorDriver.ActivityLocomotion)
                            {
                                animActivity = "converse";
                            }
                            break;
                        }
                    }
                }

                float prevYawDeg = ent.RootTransform.eulerAngles.y;
                Quaternion targetRot = Quaternion.Euler(0f, desiredYawDeg, 0f);
                ent.RootTransform.rotation = Quaternion.Slerp(
                    ent.RootTransform.rotation,
                    targetRot,
                    1.0f - Mathf.Exp(-8.5f * dt));
                float newYawDeg = ent.RootTransform.eulerAngles.y;
                float turnRateDegPerSec = dt > 1e-4f ? Mathf.DeltaAngle(prevYawDeg, newYawDeg) / dt : 0f;

                if (!_isHeadlessMode && ent.AaaClipPlayer != null && ent.AaaClipPlayer.HasClips)
                {
                    bool isMoving = movedSpeed > 0.12f;
                    bool isRunning = isMoving && movedSpeed > 2.45f;
                    float run01 = isRunning ? Mathf.Clamp01((movedSpeed - 2.2f) / 2.2f) : 0f;
                    float walk01 = isMoving ? Mathf.Clamp01(movedSpeed / 1.15f) * (1f - run01) : 0f;

                    float wave01 = 0f;
                    float work01 = 0f;
                    if (!isMoving)
                    {
                        int actId = VillagerAnimatorDriver.ClassifyActivityId(animActivity);
                        if (actId == VillagerAnimatorDriver.ActivityConverse
                            || !string.IsNullOrEmpty(ent.ChattingWith))
                        {
                            wave01 = 0.92f;
                        }
                        else if (actId != VillagerAnimatorDriver.ActivityLocomotion)
                        {
                            work01 = 0.95f;
                        }
                    }

                    float walkSpeed = Mathf.Clamp(movedSpeed / 1.25f, 0.70f, 1.65f);
                    float runSpeed = Mathf.Clamp(movedSpeed / 3.80f, 0.85f, 1.80f);
                    ent.AaaClipPlayer.SetPaused(false);
                    ent.AaaClipPlayer.SetStateWeights(walk01, run01, wave01, work01, walkSpeed, runSpeed);
                    if (!Application.isPlaying)
                    {
                        ent.AaaClipPlayer.StepBlend(dt);
                    }
                    float leanDeg = isMoving ? Mathf.Clamp(-turnRateDegPerSec * 0.03f, -6.5f, 6.5f) : 0f;
                    ent.AaaClipPlayer.ApplyTurnLean(leanDeg, dt);
                }
                else if (!_isHeadlessMode && ent.AnimatorDriver != null)
                {
                    if (!hasCam || isSelected)
                    {
                        ent.AnimatorDriver.TickLocomotion(movedSpeed, animActivity, _heightSampler, dt);
                    }
                    else
                    {
                        float camDistSq = (next - camPos).sqrMagnitude;
                        if (camDistSq <= farThrottleSq)
                        {
                            ent.AnimatorDriver.TickLocomotion(movedSpeed, animActivity, _heightSampler, dt);
                        }
                        else if (camDistSq <= cullAnimSq && ((frameCount + i) & 3) == 0)
                        {
                            ent.AnimatorDriver.TickLocomotion(movedSpeed, animActivity, _heightSampler, dt * 4f);
                        }
                    }
                }
            }

            if (shouldCull)
            {
                _anyDistanceCulled = anyCulledNow;
            }

            if (!_isHeadlessMode && _selectionRingTransform != null && _selectionRingTransform.gameObject.activeSelf)
            {
                if (!string.IsNullOrEmpty(_selectedPersonaId) &&
                    _agentsById.TryGetValue(_selectedPersonaId, out VillagerEntity sel) &&
                    sel.RootTransform != null)
                {
                    float pulse = 1.0f + Mathf.Sin(Time.unscaledTime * 3.8f) * 0.06f;
                    _selectionRingTransform.position = sel.RootTransform.position;
                    _selectionRingTransform.localScale = new Vector3(pulse, 1.0f, pulse);
                }
                else
                {
                    _selectionRingTransform.gameObject.SetActive(false);
                }
            }
        }

        private Camera ResolveActiveMainCamera()
        {
            if (_isHeadlessMode)
            {
                return null;
            }
            if (_mainCam != null && !_mainCam.isActiveAndEnabled)
            {
                _mainCam = null;
            }
            if (_mainCam == null && (++_camLookupCounter & 15) == 1)
            {
                _mainCam = Camera.main;
            }
            return _mainCam;
        }

        private void ApplyDistanceCulling()
        {
            Camera cam = ResolveActiveMainCamera();
            if (cam == null || _qualityLevel >= 2)
            {
                RestoreAllCulledAgents();
                return;
            }

            Vector3 camPos = cam.transform.position;
            float showSq = _cullShowDistM * _cullShowDistM;
            float hideSq = _cullHideDistM * _cullHideDistM;
            bool anyCulledNow = false;
            int count = _agentList.Count;
            for (int i = 0; i < count; i++)
            {
                VillagerEntity ent = _agentList[i];
                if (ent.RootTransform == null) continue;
                bool isSelected = !string.IsNullOrEmpty(_selectedPersonaId) &&
                                  string.Equals(ent.PersonaId, _selectedPersonaId, StringComparison.Ordinal);
                UpdateAgentDistanceCulling(ent, ent.RootTransform.position, camPos, showSq, hideSq, isSelected);
                if (ent.IsDistanceCulled)
                {
                    anyCulledNow = true;
                }
            }
            _anyDistanceCulled = anyCulledNow;
        }

        private void RestoreAllCulledAgents()
        {
            if (!_anyDistanceCulled)
            {
                return;
            }
            _anyDistanceCulled = false;
            int count = _agentList.Count;
            for (int i = 0; i < count; i++)
            {
                VillagerEntity ent = _agentList[i];
                if (ent.IsDistanceCulled)
                {
                    ent.IsDistanceCulled = false;
                    if (ent.RootTransform != null)
                    {
                        ent.RootTransform.gameObject.SetActive(true);
                    }
                }
            }
        }

        private static void UpdateAgentDistanceCulling(
            VillagerEntity ent,
            Vector3 worldPos,
            Vector3 camPos,
            float showSq,
            float hideSq,
            bool isSelected)
        {
            if (ent.IsPlayerControlled || isSelected)
            {
                if (ent.IsDistanceCulled)
                {
                    ent.IsDistanceCulled = false;
                    ent.RootTransform.gameObject.SetActive(true);
                }
                ent.CullStateInitialized = true;
                return;
            }

            float distSq = (worldPos - camPos).sqrMagnitude;
            bool wantCulled;
            if (!ent.CullStateInitialized)
            {
                ent.CullStateInitialized = true;
                wantCulled = distSq > showSq;
            }
            else if (ent.IsDistanceCulled)
            {
                wantCulled = distSq > showSq;
            }
            else
            {
                wantCulled = distSq > hideSq;
            }

            if (wantCulled != ent.IsDistanceCulled)
            {
                ent.IsDistanceCulled = wantCulled;
                ent.RootTransform.gameObject.SetActive(!wantCulled);
            }
        }
    }
}
