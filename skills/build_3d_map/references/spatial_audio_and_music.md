# Phase 6: Spatial Soundscape, Flow-Field Acoustics & Regional Musical Score (`spatial_audio_and_music.md`)

Read this reference before designing or implementing any sound effects, ambient beds, or background music for a 3D map. **Phase 6 is a mandatory multi-specialist audio & music phase** built on the **AAA Asset-First (`.ogg`) + Real-Time 3D `HRTF` Spatial DSP** standard (*Breath of the Wild* / *Genshin Impact* architecture):
- **Pre-generated / studio-mastered `.ogg` assets own Timbre**: Real acoustic instruments, breath, wood, plumage, and turbulent water cannot be matched by runtime `OscillatorNode` synth, and pre-decoded `AudioBuffer` assets cost near-zero runtime CPU.
- **Real-time WebAudio DSP owns 3D Space & Physics**: Dry mono `.ogg` assets feed straight into `HRTF` `PannerNode`s, the **3-Point Sliding Tangent Triad** along river/spillway splines, radial Doppler `playbackRate`, distance air-absorption LPF, and 5-tap terrain ridge occlusion — while stereo `.ogg` BGM suites route strictly through a **non-spatial stereo bus** with valley breathing rests and cascade/storm ducking.

---

## 1. Asset-First (`.ogg`) Generation, Mastering & `AudioAssetBank` Pipeline

Always prefer generating/sourcing real `.ogg` audio assets via AI Audio APIs (`ELEVENLABS_API_KEY`, `GEMINI_API_KEY` Lyria, `REPLICATE_API_TOKEN`) or curated CC0 field recordings over pure runtime oscillator synthesis. Keep procedural WebAudio synthesis strictly as an **instant startup / offline unit-test fallback** when `assetBank.getBuffer(id)` has not yet resolved.

### A. Prompting & API Generation Rules (Hard Lessons)
1. **3D Spatial SFX Prompts Must Demand Dry, Isolated Close-Mic Mono**:
   - Every 3D emitter will be placed at a specific `(x, y, z)` coordinate in the world. If a bird call clip contains baked forest wind or distant river noise, that background noise will unnaturally radiate from a tiny point in a tree!
   - Always append isolation constraints to SFX prompts: `"close-mic dry mono field recording, isolated single source, no reverb, no music, no background wind or chatter"`.
   - For continuous beds (rivers, spillway roar, waterwheel, beehive, rain, wind, diesel boat, café), use seamless loop generation (e.g., ElevenLabs `/v1/sound-generation` with `model_id: "eleven_text_to_sound_v2"` and `loop: true`, `duration_seconds: 6.0–8.0`).
2. **BGM Prompts & `composition_plan`s Must Be Long-Form (`3.5–4.5 min`), Cyclic, and Pure Musical-Theory**:
   - Music APIs such as ElevenLabs `/v1/music` enforce `copyrighted_material_detected` guardrails and reject prompts mentioning trademarked studios or composers (e.g., `"Studio Ghibli"`, `"Joe Hisaishi"`).
   - Never generate tiny `30–45s` BGM snippets that quickly feel repetitive. Instead, author **6–8 section structured `composition_plan`s (`210,000–240,000 ms` = `3.5–4.0 minutes` per track, plus multiple movements for primary modes)** blending pastoral chamber harmony (`Lydian`, `add9`, `maj7`, `6/9`, upright felt piano, solo cello, string quartet, celesta) with authentic regional instruments (e.g., Tày *đàn tính* 3-string gourd lute, *sáo trúc* bamboo transverse flute, subtle *xóc nhạc* jingle rings).
   - **Built-In Breathing Interludes + Cyclic Intro $\leftrightarrow$ Outro**: Embed 1–2 sparse rubato chamber interludes *inside* each 4-minute composition so world birdsong and water naturally shine through, and match the final section's key, tempo, register, and sparse texture to Section 1 (`Cyclic Intro` $\leftrightarrow$ `Cyclic Return`) so **Dual-Deck Overlap Crossfading (`4.0–5.0s` equal-power overlap)** repeats infinitely with zero seam or dead-air cutoffs.
3. **Rate-Limit Resilience & Idempotent Caching**:
   - Wrap API calls with file-locked concurrency pacing, exponential backoff + jitter on `429 system_busy` / `5xx`, automatic fallback to `data.prompt_suggestion` on `400 bad_prompt`, and disk-cached `manifest.json` + `ffprobe` validation so re-runs skip already-mastered `.ogg` files.

### B. `ffmpeg` Mastering Rules (Why `.ogg` Vorbis — NEVER `.mp3` for Loops!)
- **BAN `.mp3` for Seamless Loops**: MP3 encoders/decoders always insert `~1152` silent padding samples at file boundaries, causing an audible click/hiccup every time `AudioBufferSourceNode.loop = true` wraps!
- **Master All Runtime Assets to `48 kHz` OGG Vorbis (`-c:a libvorbis`)**:
  - **3D Spatial Loops (`sfx/*_loop.ogg`)**: Downmix to **1-channel dry mono** (`-ac 1 -ar 48000`), high-pass DC/sub-rumble (`highpass=f=35`), apply a short equal-power seam crossfade (`acrossfade=d=0.35:c1=tri:c2=tri`) so start and end samples match with zero click, and normalize peak to `-3 dBFS`.
  - **3D Spatial One-Shots (`sfx/*_01.ogg`)**: Downmix to **1-channel dry mono** (`-ac 1 -ar 48000`), trim leading/trailing dead air (`silenceremove`), apply micro fade-in/out (`4ms` / `25ms`), and normalize peak to `-2 dBFS`. On playback, randomize `source.playbackRate.value` by `±6%` (`0.94–1.06`) and gain by `±1.5 dB` so repeated footsteps, bird phrases, or clinks never sound robotic!
  - **Non-Spatial BGM Suites (`bgm/*.ogg`)**: Keep **2-channel true stereo** (`-ac 2 -ar 48000`), master loudness to `-16 LUFS` (`loudnorm=I=-16:TP=-1.5:LRA=11`), and apply smooth `1.2s` fade-in / `2.0s` fade-out tails so cues enter and exit into valley breathing rests organically.

### C. Shared `AudioAssetBank` Contract
- Serve mastered assets + `manifest.json` from `/assets/<map_slug>_audio/` (`manifest.json`, `sfx/*.ogg`, `bgm/*.ogg`).
- `AudioAssetBank` asynchronously fetches `manifest.json`, decodes every `.ogg` via `ctx.decodeAudioData(...)` in bounded parallel batches, and exposes zero-GC lookups (`getBuffer(id)`, `hasBuffer(id)`, `getStats()`). Continuous emitters hot-swap from fallback noise/synth to their decoded `.ogg` `AudioBuffer` the instant loading finishes.

---

## 2. Mandatory Multi-Specialist Audio & Music Workflow

Never assign all sound effects, acoustic physics, asset prompting, and musical composition to a single rushed pass.

1. **Lock Shared `audioContracts.ts`, `AudioAssetBank` & `SpatialVoicePool` First**:
   - Define listener state, `AudioAssetBank`, `SpatialVoicePool` (`HRTF` `PannerNode` allocator with distance air-absorption LPF & terrain occlusion), spline-projection helpers, and live world entity snapshots (`world`, `kineticCorridors`, `placedStructures`, `avatars`, `player`, `diurnal`, `weather`) before spawning specialists.
2. **Spawn Dedicated Parallel Specialists (Strict Disjoint Ownership)**:
   - Spawn **5 domain specialists** in parallel (`invoke_subagent` / `swarm`), each owning **both** its domain `.ogg` asset spec/generation **and** its isolated TypeScript module under `audio/`:
     1. **Hydraulic & Flow-Field Spatial Audio Specialist (`HydraulicsAndRiverAudio.ts`)**: Generates dry mono river-riffle/rapids/cove/spillway-chute/plunge-pool `.ogg` loops & water-bubble one-shots, and drives the 3-Point Sliding Tangent Triad along splines.
     2. **Avian & Ecological Fauna Bio-Acoustics Specialist (`FaunaSpatialAudio.ts`)**: Generates dry mono regional songbird calls, nocturnal owl, soaring hawk/wingbeat, duck, rooster, buffalo bell, dog, beehive, cicada & night-chorus `.ogg` assets bound to live 3D perches and moving fauna.
     3. **Village, Craft, Vehicle & Footstep Foley Specialist (`VillageAndMechanicalAudio.ts`)**: Generates dry mono boat diesel/oar-slosh, scooter + horn, bamboo waterwheel, hydro turbine/corona, café, wooden loom, hearth, tea-roasting, ritual bell, and 5-surface footstep `.ogg` assets with live Doppler & stride sync.
     4. **Diurnal & Weather Acoustic Atmosphere Specialist (`WeatherAndAmbienceAudio.ts`)**: Generates dry mono canopy-wind, ridge-breeze, bamboo-chime, dew-drip, foliage/eaves rain, and close/distant gorge thunder `.ogg` assets coupled to `sampleTravelingWindGust(x, z, t)`.
     5. **Pastoral Chamber × Regional Musical Score Specialist (`GhibliTayMusicScore.ts` / `GhibliRegionalMusic.ts`)**: Generates instrumental stereo `.ogg` diurnal & regional-folk suites (`dawn`, `day`, `golden_sunset`, `night`, plus optional regional heritage mode) routed strictly through the non-spatial stereo bus with `35%–55%` breathing rests and cascade/storm ducking.

---

## 3. Non-Negotiable Spatial vs. Non-Spatial Bus Architecture

```text
[Dry Mono .ogg Loops & One-Shots (Birds, River Triad, Spillway, Boats, Scooters, Crafts, Steps, Thunder)]
   └──► AudioBufferSourceNode (loop=true or ±6% pitch-varied one-shot + Doppler playbackRate)
          └──► Pooled PannerNode (HRTF, inverse rolloff)
                 └──► Distance Air-Absorption LPF fc(d) + 5-Tap Terrain Ridge Occlusion
                        └──► SpatialSfxBus ──┬──► Outdoor Gorge Early-Reflection Convolver
                                             └──► MasterCompressorLimiter (-6 dBFS) ──► AudioContext.destination
                                             ▲
[Stereo .ogg Musical Score Suites (BGM)]     │
   └──► AudioBufferSourceNode (2ch stereo — NEVER 3D HRTF PannerNode!)
          └──► Suite Crossfade + Breathing Rests + Cascade/Storm Ducking ──► MusicBus ──┘
```

1. **Background Music (`BGM`) Must NEVER Be 3D-Spatialized**:
   - Route stereo `.ogg` BGM suites exclusively through the **2D stereo `MusicBus`** (`0` 3D `PannerNode`s). Rotating or orbiting the 3D camera must **never** swing the musical score between left and right ears.
2. **Every World Sound Effect MUST Be Truly 3D-Spatialized**:
   - Attach every ecological, hydraulic, mechanical, weather-point, and character `.ogg` sound to its **true 3D `(x, y, z)` world coordinates** via `PannerNode` (`panningModel = 'HRTF'`, synchronized to camera `AudioListener` smoothed via `setTargetAtTime` with $\tau \approx 0.025\text{s}$).

---

## 4. Continuous Flow-Along-Spline Hydraulics ("River Flow Must Go Along the Flow")

A river, stream, canal, or spillway chute is **neither** a single static point source (which sounds detached everywhere else along a `1.4 km` valley) **nor** `200` simultaneous point sources (which starves Web Audio and causes comb filtering).

### The 3-Point Sliding Tangent Triad (`Upstream` $\to$ `Center` $\to$ `Downstream`)

Represent every continuous flowing water body as an arc-length parameterized 3D polyline/spline $\mathbf{P}(s)$ with local flow tangent $\hat{\mathbf{t}}(s)$, channel width $w(s)$, flow speed $v(s)$, and whitewater aeration $\tau(s) \in [0, 1]$:

1. **Per-Frame Zero-GC Curve Projection**:
   - Project the listener position $\mathbf{L}$ onto $\mathbf{P}(s)$ to find closest arc-length station $s^*$, nearest 3D surface point $\mathbf{P}(s^*)$, perpendicular bank distance $d_\perp = \|\mathbf{L} - \mathbf{P}(s^*)\|$, and unit flow vector $\hat{\mathbf{t}}(s^*)$.
2. **Three Decorrelated `.ogg` Emitters Sliding Smoothly Along the Flow**:
   - Compute adaptive longitudinal spread $\Delta s = \text{clamp}(0.85 \cdot d_\perp + 18\text{m},\; 18\text{m},\; 68\text{m})$ and update three pooled `HRTF` panners (smoothed with `expDamp`):
     - **Upstream Emitter** at $\mathbf{P}(s^* - \Delta s)$: plays `river_gentle_loop.ogg` / `river_riffle_loop.ogg` (`playbackRate = 1.03`, offset `+0.00s`) — crisp incoming current.
     - **Center Current Emitter** at $\mathbf{P}(s^*)$: crossfades `river_riffle_loop.ogg` & `river_rapids_loop.ogg` by local turbulence $\tau(s^*)$ (`playbackRate = 1.00`, offset `+2.17s`).
     - **Downstream Emitter** at $\mathbf{P}(s^* + \Delta s)$: warm receding eddy wash (`playbackRate = 0.96`, offset `+4.63s` — prime-irrational offsets + distinct `playbackRate`s guarantee **zero comb filtering**!).
   - Spawn occasional `water_bubble_01.ogg` one-shots that physically translate downstream along $\hat{\mathbf{t}}(s^*)$ at local flow speed $v(s^*)$.
   - **Psychoacoustic Result**: Standing on a riverbank or bridge, water audibly approaches from the **upstream ear**, rushes past **center**, and washes away toward the **downstream ear** strictly along $\hat{\mathbf{t}}(s^*)$!
3. **End-to-End Hydraulic Acoustic Monotonicity**:
   - Calm Reservoir/Cove (`cove_lapping_loop.ogg`) $\to$ Spillway Chute (`spillway_chute_loop.ogg`) $\to$ Plunge Pool (`spillway_plunge_loop.ogg` sub-bass boil) $\to$ Tailrace Rapids (`river_rapids_loop.ogg`) $\to$ Downstream River (`river_riffle_loop.ogg`).

---

## 5. Entity-Attached Spatial Foley, Outdoor Propagation & Breathing Score

1. **Entity-Bound Bio-Acoustics & Doppler Foley**:
   - Bind bird `.ogg` calls directly to 3D canopy perches and overhead `soaringBirds[i]` (with radial Doppler $f' = f \cdot \text{clamp}(\frac{343}{343 + v_r}, 0.86, 1.16)$ and close-pass wing flaps); bind boat diesel/oar `.ogg` loops to live watercraft; bind scooter engine/horn `.ogg` to road vehicles; bind craft `.ogg` loops/one-shots to exact `placedStructures` coordinates; trigger surface-classified `.ogg` footsteps phase-locked to player & villager stride.
2. **Distance Air-Absorption, 5-Tap Ridge Occlusion & Bounded Pool (`<= 36` Voices)**:
   - Apply $f_c(d) = \text{clamp}(18000 \cdot e^{-d / 185} + 420,\; 420,\; 18000)\text{ Hz}$ air-absorption LPF and 5-tap `getTerrainHeight` line-of-sight ridge occlusion along $\overline{\mathbf{L}\mathbf{S}}$; pre-allocate all frame math structs for zero GC.
3. **Long-Form Repeatable Score (`3.5–4.0 min` Multi-Movement Suites + Dual-Deck Overlap Loop)**:
   - Play `210–240s` instrumental stereo `.ogg` multi-section chamber movements (with quiet rubato interludes woven inside the arrangement) through a **Dual-Deck Overlap Crossfader (`4.0–5.0s` overlap)** rotating across movements (`Movement I` $\leftrightarrow$ `Movement II`) in `.ogg` mode so exploration stays fresh and seamless for hours, while smoothly ducking BGM (`-2.5 dB` to `-8 dB`) near roaring spillways or monsoon storms (keeping discrete cue+rest scheduling for short offline synth fallback).
4. **Coupled Mechanical Spatial Foley, Phase-Locked Impacts & Cutaway Occlusion**:
   - Whenever machinery is driven by an interactive actuator (`sluiceOpening`, prime-mover $\omega$ — see `references/coupled_mechanics_and_cutaway.md`), **ban uncoupled constant-speed machine loops**:
     - Scale flume rush gain & LPF cutoff directly by `flowAtWheel`; modulate waterwheel splash & wooden gear-train rumble gain by $\text{clamp}(\omega / \omega_{\text{nom}}, 0, 1)$ and `playbackRate` by $0.78 + 0.32\,(\omega / \omega_{\text{nom}})$ so coasting to $\omega = 0$ brings every rotating loop smoothly to silence.
     - Fire **phase-locked 3D `HRTF` one-shots** strictly on kinematic events: cam-drop trip-hammer anvil ring + spark crackle on exact $\gamma \to 0^+$ impact (`gain` scaled by impact velocity), saw-kerf bite on downstroke (`|\omega| > 0.15`), bellows leather breath on compression stroke, and quench-barrel steam hiss.
     - Couple building shell occlusion to `cutawayAmount`: closed mill walls apply warm timber muffling (`LPF ~ 1900 Hz`) to interior gear/saw emitters, whereas opening the cutaway (`[C]`, `cutawayAmount -> 1`) opens the LPF (`-> 14000 Hz`) in lockstep.
5. **WebAudio 60 FPS Performance & Browser Autoplay Rules (Hard Lessons)**:
   - **Never `decodeAudioData` Long BGM Tracks (`> 30s`)**: Decoding a 4-minute `48 kHz` stereo `.ogg` allocates **`92 MB` of uncompressed Float32 PCM per track** and stalls the main thread. Stream long BGM tracks via two reusable `<audio>` elements (`MediaElementAudioSourceNode` $\to$ Dual-Deck `GainNode`s $\to$ `MusicBus`), using `< 512 KB` RAM and `0.0 ms` JS decode time, while trickle-decoding short one-shot SFX in the background with frame yields (`setTimeout(..., 24)`).
   - **Ban Permanent FFT `ConvolverNode`s & Sever Retired Fallback Subgraphs**: Replace outdoor slapback `ConvolverNode`s with a lightweight low-passed `DelayNode` (`~115 ms`), and call `.disconnect()` on procedural `fallbackGainNode`s once `.ogg` loops take over so WebAudio's pull engine stops evaluating upstream oscillators/filters.
   - **Disconnect Silent `HRTF` `PannerNode`s & Prune `AudioParam` Queues**: Disconnect `panner` from `spatialDestination` whenever `effectiveGain <= 0.001` (`0%` binaural FFT CPU for silent emitters), cap JS acoustic modulation at `~30 Hz`, delta-gate `setTargetAtTime`, and call `cancelScheduledValues(now)` every ~48 updates so Chromium's `AudioParam` event lists never accumulate over hours.
   - **First-Gesture Autoplay & `[M]` Shortcut Hygiene**: Warm-fetch `.ogg` bytes over HTTP without creating a pre-gesture `AudioContext` (unless `navigator.userActivation.hasBeenActive` is already true), attach global capture-phase `click`/`pointerup`/`touchend` unlock listeners so HUD buttons also unlock audio, and check `if (key === 'm')` *before* generic key auto-unlock so pressing `[M]` unlocks rather than immediately muting.

---

## 6. Progressive-Disclosure Audio HUD & Phase 6 Hard Exit Gate

1. **Compact Audio Pill (`<= 1%` Viewport)**:
   - Provide `[M]` mute toggle + expandable `Master`, `3D Spatial`, and `Music` sliders; surface active 3D voice count, asset-bank load count, dominant hydraulic zone, and active BGM cue in `[F3]` telemetry.
2. **Phase 6 Hard Exit Gate (Must Pass Before Phase 7 Final Sign-Off)**:
   - [ ] All `.ogg` assets in `manifest.json` pass `ffprobe` validation (`48 kHz`, `1ch` mono for 3D SFX, `2ch` stereo for BGM, `0` corrupt/empty files) and load cleanly into `AudioAssetBank` (`loadedAssets == totalAssets`).
   - [ ] Unit tests (`vitest`) verify: (a) 3-Point Sliding Tangent Triad ordering & `180°` yaw ear-dominance flip, (b) hydraulic intensity monotonicity, (c) terrain ridge occlusion & air-absorption LPF, (d) BGM stereo bus yaw invariance (`0` 3D panners), and (e) voice-pool cap (`<= 36`).
   - [ ] `tsc`, `eslint`, `vite build`, and headless browser WebAudio + HUD check pass with `0` console/network errors.
