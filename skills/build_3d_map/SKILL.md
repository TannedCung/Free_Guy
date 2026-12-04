---
name: build-3d-map
description: Build, visually inspect, and hand-polish stylized Studio Ghibli & Nintendo-style 3D worlds, living dioramas, and interactive coupled mechanical workshops in Three.js (WebGPU/WebGL) — supporting both real-world geospatial places and original imaginary scenes, with architectural cutaways and multi-specialist 3D spatial soundscapes & musical scores.
---

# 3D Studio Ghibli World, Living Diorama & Interactive Craft Builder (`build-3d-map`)

Build stylized **Studio Ghibli & Nintendo-inspired 3D environments** in `Three.js` (`WebGPU`/`WebGL`) — whether reconstructing a **real-world geographical place** (`Mode A`) or crafting an **original imaginary Miyazaki-style scene** such as a mountain-gorge waterwheel sawmill & trip-hammer forge (`Mode B`) — always uniting **Kazuo Oga hand-painted look-dev, honest structural & mechanical kinematics, inspectable cutaway interiors, and 3D `HRTF` spatial acoustics**.

This file is the **always-loaded router**: classify the scene mode (`Mode A` vs `Mode B`) and execution gate (`Plan-First` vs `Unattended`), execute phases strictly in order (`Phase 0` $\to$ `Phase 7`), read each phase's reference file when entering that phase, and **never advance past a failed visual, kinematic, collision, or acoustic gate**.

---

## 1. Scene Modes & Swarm Orchestration

1. **Dual-Origin Scene Routing**:
   - **Mode A — Real-World Geospatial Diorama**: Driven by Copernicus DEM, Sentinel-2, OpenStreetMap, ESA WorldCover, `<= 5` real landmark photos per hero object, and topological Living Diorama Compression.
   - **Mode B — Original Imaginary / Concept Ghibli World**: Skip GIS network fetches cleanly; synthesize an analytical gorge/valley heightfield + monotonic hydraulic channel; ground mechanisms in `<= 3–5` functional craft references without nitpicking minor 2D concept ornament counts; prioritize **convincing 3D Ghibli craft, crisp close-up materials/lighting, cutaway interiors, and rock-solid coupled mechanics**.
   - **Universal Style Invariant**: Regardless of `Mode A` or `Mode B`, the visual & musical aesthetic MUST remain **Studio Ghibli / Kazuo Oga gouache & Miyazaki craft** (`references/ghibli_style_and_shaders.md`) — never generic glossy PBR photorealism.
2. **Plan-First Gate vs. Unattended `/goal` + `/swarm` Execution**:
   - **Plan-First Gate**: Whenever the user says *"Plan first, wait for go-ahead"* (or uses `/plan`), complete `Phase 0` inspection + author the complete spatial, heightfield, kinematic-graph, cutaway, and audio blueprint, present the plan concisely, and **stop for explicit approval**.
   - **Contract-First Parallel Sharding (`/swarm` or Subagents)**: Before fanning out parallel workers (`swarm` with `workspace:"share"` or `invoke_subagent`), lock shared TypeScript contracts (`contracts.ts`, heightfield `getWalkableSurfaceHeight`, prime-mover `MechanicalState`, and `audioContracts.ts`) so Terrain/Water Look-Dev, Exterior & Cutaway Architecture, Coupled Mechanisms, Articulated Characters/Fauna, and the 5 Audio/Music Specialists build cleanly in parallel, followed by an independent **Art Director, Collision & Kinematic QA Auditor**.

---

## 2. Phase-by-Phase Pipeline & Hard Exit Gates

| Phase | Focus | Reference to Read | Hard Exit Gate (Must Pass Before Advancing) |
| :--- | :--- | :--- | :--- |
| **Phase 0: Mode Lock, Scope & Blueprint** | Classify `Mode A` (Real GIS ROI) vs `Mode B` (Imaginary Ghibli Scene); lock hydraulic head chain, kinematic graph & plan gate | `references/geospatial_and_diorama_compression.md` & `references/coupled_mechanics_and_cutaway.md` | `Mode A`: bbox/screenshot verified (`0` out-of-ROI imports). `Mode B`: gorge/valley + machine causal chain specified. Pause if Plan-First requested |
| **Phase 1: Landform & Diorama / Gorge Layout** | `Mode A`: Fetch DEM (`96×96`–`128×128`), Sentinel-2, OSM & WorldCover + Diorama Compression. `Mode B`: Analytical ridge/gorge DEM + stream/flume carving | `references/geospatial_and_diorama_compression.md` | `terrain_blockout.png` (+ `dem_osm_vs_satellite.png` in `Mode A`) inspected: natural ridges, `C²` terraces, monotonic stream/flume head, `0` bowls/pimples |
| **Phase 2: Studio Ghibli Theme & Style Gate** | Lock Kazuo Oga gouache palette, normal-transferred painterly foliage, Beer-Lambert water, sky haze & close-up craft materials (wet wood, forged iron, gouache embers) | `references/ghibli_style_and_shaders.md` | `style_gate_proof.png` passes visual review: warm gouache greens/ochres, cobalt shadows, soft foliage masses — zero neon plastic, mirror chrome, or grey cones |
| **Phase 3: Hero Architecture, Cutaways & Mechanisms** | Reconstruct hero landmarks & workshops via staged `img2threejs` passes (`<= 5` real/craft refs), full interior framing (**Zero Empty Shells**), `[C]` cutaway shutters/roofs & gear/cam pivots | `references/object_reconstruction_img2threejs.md` & `references/coupled_mechanics_and_cutaway.md` | Every hero structure/machine has a `DetailInventory`, staged build code, working cutaway & shaft bearings, and passes 4-angle `cmp_<object>.png` review |
| **Phase 4: World Assembly & Forensic Collision Audit** | Seat structures into terrain (`0.0m` true-color road union, `C²` stone/stilt benches, continuous flume/spillway-to-river chain, local flora & workshop props) | `references/geospatial_and_diorama_compression.md` & `references/ghibli_style_and_shaders.md` | `validate_world` & `audit_junctions` pass (`0` flags: bridge steps `<= 0.03m`, roads above water, `0` floating foundations/axles) + multi-angle sheet verified |
| **Phase 5: Coupled Mechanics, Smooth Motion & Life** | Inertial actuator-to-machine physics (sluice $\to$ wheel $\omega$ $\to$ gears, saw, bellows+hearth glow, cam trip-hammer+sparks; smooth coast-to-stop) + `C²` splines & articulated personas/fauna | `references/coupled_mechanics_and_cutaway.md` & `references/concentrated_motion_and_simulation.md` | Kinematic unit tests (`0%–100%` spin-up, coast-to-stop, pin/gear lock, cam impact) + native `30 FPS` `.mp4` (`dt = 1/30s`) pass with zero slippage or jitter |
| **Phase 6: Spatial Soundscape & Musical Score** | Spawn 5 parallel specialists to master **gapless `48 kHz` `.ogg` assets** routed through `HRTF` 3D emitters, 3-point river flow triads, velocity/phase-locked machine foley, cutaway occlusion & non-spatial Ghibli score | `references/spatial_audio_and_music.md` | All `.ogg` assets pass `ffprobe` + `AudioAssetBank` load; spatial & coupled-foley unit tests pass (`ω -> 0` silence, cam-impact `HRTF` strike, cutaway LPF, BGM yaw invariance) |
| **Phase 7: Multi-Scale Inspection, Atmosphere & 60 FPS** | Diurnal/weather states, interactive HUD (`<= 12%` viewport: sluice slider, `[C]` cutaway, `[M]` audio, multi-scale presets `Establishing -> 1.5m Close-Up`, `360°` Follow-Cam) & zero-GC `60 FPS` | `references/concentrated_motion_and_simulation.md` & `references/coupled_mechanics_and_cutaway.md` | `tsc`, `eslint`, `vitest`, Vite build, multi-preset PNGs (wide, sluice/wheel, open cutaway interior, anvil/craft close-up) + `30 FPS` tour video pass; sync to MyArtifact |

---

## 3. Thirteen Non-Negotiable Rules

1. **Respect Scene Origin (`Mode A` Strict ROI vs. `Mode B` Craft Focus)**: In `Mode A` (real places), cover **only** the user-specified bbox/screenshot (stop & ask if a referenced file is missing; never teleport distant landmarks). In `Mode B` (imaginary scenes), skip fake GIS queries and minor 2D ornament nitpicking — focus 100% on convincing 3D Ghibli craft, crisp close-up materials, and working mechanics.
2. **Natural Landforms Only — Ban Synthetic Bowls & Volcano Pads**: Never invent circular walls inside open reservoirs, sharp grey V-trenches for roads, or conical "volcano pimples" under hillside buildings. Use real resampled DEM (`Mode A`) or multi-scale analytical ridge/gorge strata (`Mode B`), wide $C^2$ terraces (`35m–60m`), stone retaining walls or stilts, and Mie-hazed horizon skirts.
3. **Living Diorama Spatial Compression**: Preserve topological orientation and elevation drops while compressing empty transit stretches (`0.35×–0.60×`) and giving hero workshops, courtyards, bridges, and viewpoints generous `1.25×–1.8×` readability.
4. **Staged `img2threejs` Craft (`<= 5` Refs, 4-Angle Gate)**: Build hero structures and creatures through `DetailInventory` + 4 passes (`Blockout` $\to$ `Structural` $\to$ `Form/Detail` $\to$ `Ghibli Material`) + 4-azimuth turntable inspection — never box-soup primitives.
5. **Studio Ghibli Style Gate & Tactile Close-Up Materials**: Enforce Kazuo Oga gouache palettes, normal-transferred multi-tuft foliage, peach-gold shadow terminators, and cobalt shadow lift. Keep `roughness >= 0.74` on terrain/foliage/dry wood, using selective wet-flume sheen, matte soot-charcoal forged iron (never mirror chrome), and warm gouache blackbody embers/sparks for `1.5m` close-ups.
6. **Lived-In Vernacular & Workshop Micro-Vibe**: Frame scenes with cohesive ecological & craft storytelling (mossy gorge boulders, stacked sawn timber, coal hearths, quench barrels, hand tools, woven textiles, layered groves) instead of isolated props on bare green turf.
7. **End-to-End Hydraulic Logic & Correct Wheel Handedness**: Water must descend monotonically ($Y_{\text{head}} > Y_{\text{sluice/weir}} > Y_{\text{flume/chute}}(s) > Y_{\text{wheel/basin}} \ge Y_{\text{tailrace}}$), and waterwheel bucket rims must rotate strictly **with** the impacting jet or current vector.
8. **True-Color `0.0m` Road Union & Forensic Junction Audit**: Grade flat roadbeds into the heightfield, apply road pigments **after** terrain vertex color, and verify `0` collision flags across bridge abutments (`|Δy| <= 0.03m`), water freeboard, and embedded foundations/stilts.
9. **Inertial Coupled Mechanics (`Ban theta = uTime * speed`)**: Drive interactive machinery via stateful angular velocity integration ($\dot{\omega} = (\tau_{\text{flow}} - b\omega - \tau_{\text{load}})/I$, $\theta += \omega\,\Delta t$) so closing a sluice smoothly coasts the wheel, meshed gears, pinned slider-crank saw, thermal-coupled bellows/hearth, and cam-drop trip-hammer to rest with zero slippage.
10. **Zero Empty Shells & Smooth Cutaway Inspection (`[C]`)**: Working mills, forges, powerhouses, and artisan workshops must contain complete timber/stone interior framing, bearings, and linkages, inspectable in motion via a smooth hinged/faded roof-and-shutter cutaway toggle coupled to interior fill light and acoustic occlusion.
11. **Concentrated Smooth Motion**: Focus `85%+` of ambient life into `3–5` primary corridors using arc-length $C^2$ Catmull-Rom splines, `expDamp` smoothing, articulated `img2threejs` gaits, and native `dt = 1/30s` video capture (never `ffmpeg minterpolate=blend`).
12. **Asset-First (`.ogg`) + 3D `HRTF` Spatial Soundscape & Breathing Score**: Master `48 kHz` `.ogg` assets (dry mono 3D SFX + `-16 LUFS` stereo BGM; never `.mp3` loops), route flowing water through the 3-point sliding tangent triad, lock machine foley & anvil strikes to live $\omega$ and cam-impact events, and keep the Ghibli chamber/folk score non-spatial stereo with `35%–55%` breathing rests.
13. **Multi-Scale Presets, Clean HUD (`<= 12%`) & 60 FPS**: Wire smooth camera presets from wide gorge/valley establishing views down to `1.5m–2.8m` cutaway interior & anvil/artisan close-ups plus `360°` delta-coupled Follow-Cam, pre-bake `Float32Array` height LUTs, and enforce zero per-frame GC allocations.

---

## 4. Documentation & Artifact Hygiene (`myartifact`)

- Store reference photos (`<= 5` per hero object) in `docs/<map_slug>_refs/<object_id>/` and comparison/cutaway/gate sheets in `docs/<map_slug>_captures/`.
- Push concise visual, kinematic & acoustic verification summaries to **MyArtifact** (`--project <project-slug> --category architecture/world3d`) at major milestones.
