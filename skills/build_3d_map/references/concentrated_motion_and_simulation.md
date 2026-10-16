# Phase 5 & Phase 7: Concentrated Smooth Motion, 7D Agent Life, Spatial UI & 60 FPS Engineering

Read this reference when executing **Phase 5 (Concentrated Smooth Motion & Agent Life)** and **Phase 7 (Climate-True Atmosphere, Spatial UI & 60 FPS Optimization)**.

---

## 1. Phase 5A: Concentrated Motion Principle (`85%+` in 3–5 Focal Zones)

Scattering hundreds of tiny moving objects uniformly across an entire valley creates visual static where nothing feels alive or smooth. Instead, compose motion like a **Studio Ghibli film shot**:

1. **Spatial Concentration (`3–5` Primary Kinetic Corridors)**:
   - Concentrate **`85%+` of moving entities** into the map's active human & ecological focal zones:
     1. **Main Town / Homestead Street & Market/Café Promenade** (walking/chatting villagers, scooters/carts, swaying lanterns/awnings, perched songbirds),
     2. **River Bridge & Waterfront Pier Hub** (moored & cruising local boats with gentle wake ripples, wading egrets, golden carp schools in clear shallows),
     3. **Dam Spillway, Tailrace & River Current Chain** (continuous gravity-accelerated chute flow, billowing spray mist, turning riverside bamboo waterwheels where ecologically present),
     4. **Foreground Wind-Swept Meadow & Sky Framing** (rolling wind gusts across lush ribbon grass & tree canopies, `1–2` cohesive wheeling bird flocks, drifting cumulus clouds).
   - Keep distant mountain backdrops calm and majestic so focal foreground/midground life reads with crystal clarity.

---

## 2. Phase 5B: Mathematical Smoothness (`C²` Splines, Damping & Native `dt` Video)

Eliminate robotic linear segments, jerky heading snaps, and ghosted frame-blended videos:

1. **Arc-Length Parameterized Closed Catmull-Rom Splines (`centripetal`)**:
   - Drive all continuous loops (boats, bird flocks, grazing animals, patrolling vehicles) along `THREE.CatmullRomCurve3(..., true, 'centripetal')` sampled by arc-length (`getPointAt(u)`, `getTangentAt(u)`), guaranteeing $C^1$/$C^2$-smooth curvature with **zero sharp corner snaps**.
   - Smoothly round road-graph corners for walking agents (`quadratic/cubic fillet` over `3m–5m` around junction nodes) so villagers never pivot `90°` in `1` frame.
2. **Frame-Rate-Independent Exponential Damping**:
   - Smooth all yaw headings, bird banking rolls (`roll = clamp(-curvature * speed, -0.35, 0.35)`), boat wave pitch/roll, and Follow-Cam tracking via exponential decay:
     ```ts
     const alpha = 1.0 - Math.exp(-stiffness * dt)
     currentValue += (targetValue - currentValue) * alpha
     ```
3. **Coherent Traveling Wind Field (`uTime` + Spatial Wave Vector)**:
   - Drive grass blades, bamboo culms, tree crowns, clotheslines, and banners from a **single shared traveling wind-gust function** `gust(x, z, t)` so visible wind waves roll smoothly across an entire hillside meadow into the trees.
4. **Native `30 FPS` Deterministic Video Capture (Ban `minterpolate=blend`)**:
   - When capturing verification `.mp4` videos (`capture_map_views.py`), step simulation time natively at **`dt = 1 / 30` seconds (`90–150` real rendered frames for `3–5s` clips)** and encode directly at `30 FPS` (`ffmpeg -framerate 30 ... -pix_fmt yuv420p`).
   - **Never** step `0.22s` apart and smear frames with `ffmpeg minterpolate=mi_mode=blend`, which creates double-image ghosting and hides jerky motion!

---

## 3. Phase 5C: Coupled Interactive Machines, Articulated Characters & 7D Personas

1. **Interactive Coupled Water/Wind-to-Machine Kinematics**:
   - Whenever the scene includes sluice gates, waterwheels, gear trains, sawmills, bellows, or cam-driven trip-hammers, follow **`references/coupled_mechanics_and_cutaway.md`** (`inertial omega integration` + `exact tooth/crank/cam phase lock` + `[C]` architectural cutaway toggle — **never** uncoupled `uTime * speed` loops).
2. **Articulated `img2threejs` Craft Artisans, 7D Personas & Regional Fauna**:
   - Sculpt humans and local fauna with multi-joint hierarchies (pelvis, torso, clavicles, upper/forearms, hands + craft props, thighs, calves, ankles, head/neck; quadruped spine, scapulae, hocks, tail, ears) driven by phase-coordinated gait & craft-work cycles (`shoe/hoof sole y = +0.005m` flush on `getWalkableSurfaceHeight(x, z)`).
   - Individualize simulated villagers across **7 visual dimensions**: (1) Stature, (2) Body Build, (3) Warm Skin Tone & Expressive 3D Face, (4) Sculpted 3D Hairstyle, (5) Regional/Role Headgear, (6) Layered Vernacular/Occupational Attire, and (7) 3D Held/Worn Prop.

---

## 4. Phase 7: Climate-True Atmosphere, Multi-Scale Camera Inspection & 60 FPS Performance

1. **Climate-Authentic Diurnal & Weather States (`SkyAndLighting.ts`)**:
   - Support smooth `dawn` / `day` / `golden_sunset` / `night` orbital lighting (warm nocturnal window/lantern/hearth glow, stars, fireflies) and **climate-authentic weather presets** matching the setting's real or Alpine/highland gorge ecology, interpolated smoothly via cubic smoothstep.
2. **Multi-Scale Camera Presets, Cutaway Controls & 360° Follow-Cam (`<= 12%` HUD)**:
   - Keep at least **`88%` of the 3D canvas unobstructed** by default while exposing compact interactive controls for any active scene mechanics (e.g., `0%–100%` Sluice Flow slider, `[C]` Cutaway / Open-Mill toggle, `[M]` Audio Mixer).
   - **Mandatory Multi-Scale Camera Presets**: Always wire smooth `0.9s–1.3s` cubic presets spanning **all focal scales** of the scene — e.g., `[1]` Wide Gorge/Valley Establishing, `[2]` Hydraulic Driver (Sluice, Flume & Waterwheel), `[3]` Cutaway Mechanism Interior (Shafts, Gears & Frame-Saw), and `[4]` `1.5m–2.8m` Craft/Forge Close-Up (Trip-Hammer, Glowing Billet & Anvil) — with `clampCameraAboveTerrain`.
   - **Delta-Coupled 360° Orbit & Zoom Follow-Cam**: When inspecting any moving villager, craft artisan, animal, or mechanism, translate both `camera.position` and `controls.target` by the target's frame delta $\Delta\mathbf{p}$ while preserving full `OrbitControls` `360°` drag rotation and scroll zoom down to `1.8m–2.8m` (framing roofed artisans from open-eave oblique `3/4` front angles, never from behind solid back walls).
3. **Rock-Solid 60 FPS & Clean VRAM Hygiene**:
   - Pre-bake a `Float32Array` terrain heightfield LUT (`O(1)` bilinear `getTerrainHeight(x, z)` + fast heightfield ray-marching on `20 Hz` throttled hover).
   - Pre-allocate all `Vector3`/`Color`/particle `Float32Array` buffers outside `requestAnimationFrame` (**zero per-frame heap allocations**), freeze static matrices (`matrixAutoUpdate = false`), and dispose every `BufferGeometry`, `Material`, and `Texture` on unmount.
