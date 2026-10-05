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

## 3. Phase 5C: 7-Dimension Individualized Personas (`AgentAvatar3D.ts`)

Every simulated villager/agent must be stylized in the Studio Ghibli / Nintendo aesthetic, scaled for clear readability alongside architecture (while staying strictly shorter than doorways, awnings, and boats), and individualized across **7 visual dimensions**:
1. **Stature** (`short` / `average` / `tall`),
2. **Body Build** (`slender` / `athletic` / `stocky` / `plump` torso & limb proportions),
3. **Warm Skin Tone & Expressive 3D Face** (eyes with catchlights, brows, nose, blush, optional glasses/beard),
4. **Sculpted 3D Hairstyle**,
5. **Role/Regional 3D Headgear** (e.g., *Khăn chàm Tày*, *Nón lá*, engineer hard hat, sun hat),
6. **Layered Vernacular/Occupational Attire**,
7. **3D Held/Worn Prop** matching their daily simulation role, walking `100%` flush (`shoe sole y = +0.005m`) on `getWalkableSurfaceHeight(x, z)` via connected `ROAD_GRAPH` routing.

---

## 4. Phase 7: Climate-True Atmosphere, Spatial UI & 60 FPS Performance

1. **Climate-Authentic Diurnal & Weather States (`SkyAndLighting.ts`)**:
   - Support smooth `dawn` / `day` / `golden_sunset` / `night` orbital lighting (warm nocturnal window/lantern glow, stars, fireflies in calm coves) and **climate-authentic weather presets** (e.g., `clear`, `sunny_breeze`, `morning_valley_mist`, `sun_shower_rainbow`, `tropical_rain`, `monsoon_storm` for Northern Vietnam — omit `snow`/`blizzard` unless the real region experiences snow!).
   - Interpolate all sky, fog, sun/moon, wind, wave, and wet-roughness parameters smoothly via cubic smoothstep.
2. **Progressive-Disclosure Spatial HUD (`<= 12%` Viewport Occlusion)**:
   - Keep at least **`88%` of the 3D canvas unobstructed** by default: compact region/time/weather pill (top-left with rotating `CompassRose`), collapsible Agent/Landmark inspector chip (top-right), concise `[1]–[6]` camera preset dock (bottom), smooth `0.9s–1.3s` cubic camera flights with `clampCameraAboveTerrain`, locked `Follow-Cam`, 3-tier distance-LOD persona badges (`near` / `mid` / `far`), and gated `Dev (D)` telemetry.
3. **Rock-Solid 60 FPS & Clean VRAM Hygiene**:
   - Pre-bake a `Float32Array` terrain heightfield LUT (`O(1)` bilinear `getTerrainHeight(x, z)` + fast heightfield ray-marching on `20 Hz` throttled hover).
   - Pre-allocate all `Vector3`/`Color`/trail `Float32Array` buffers outside `requestAnimationFrame` (**zero per-frame heap allocations**).
   - Hide zero-intensity nocturnal `PointLight`s during daytime (`visible = false`), freeze static world matrices (`matrixAutoUpdate = false`), and dispose every `BufferGeometry`, `Material`, and `Texture` on unmount.
