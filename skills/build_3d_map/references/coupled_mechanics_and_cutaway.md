# Coupled Interactive Mechanics, Inertial Kinematics & Architectural Cutaways (`coupled_mechanics_and_cutaway.md`)

Read this reference whenever a Studio Ghibli 3D scene includes **interactive water/wind/steam-driven machinery, mills, forges, craft workshops, sluice gates, or inspectable building interiors** — inspired by Hayao Miyazaki's love of honest working mechanisms (*Princess Mononoke*'s Tatara-ba ironworks & bellows, *Howl's Moving Castle* linkages, traditional Tày `cọn nước` & water-powered `cối giã gạo`, highland waterwheel sawmills, and cam-driven trip-hammer forges).

**Style Non-Negotiable**: Every structure, gear, flume, hearth, and spark must remain **100% faithful to the Studio Ghibli / Kazuo Oga hand-painted gouache aesthetic** (`references/ghibli_style_and_shaders.md`) — warm weathered timber, hand-dressed mossy stone, matte soot-slate forged iron, and warm gouache blackbody embers, **never** sterile CAD wireframe or glossy PBR chrome.

---

## 1. Interactive Actuator & Inertial Prime-Mover Physics (Ban `theta = uTime * speed`)

Never bind rotating wheels, shafts, or gears directly to `elapsedTime * speed` — changing `speed` snaps angles backward or freezes motion instantaneously in `1` frame. Model a **stateful causal chain** from user actuator $\to$ fluid/wind delivery $\to$ rotational inertia:

1. **Interactive Actuator State (`0.0 .. 1.0`)**:
   - Expose intuitive HUD + world-clickable controls (e.g., `sluiceGateOpening` `0%–100%` slider + presets, spillway gate lift, wind-vane trim) smoothed at the gate leaf (`gateLift = expDamp(gateLift, targetOpening, 6.0, dt)`).
2. **Advected Flume / Chute Delivery (`flowAtWheel`)**:
   - Propagate `gateLift` along the wooden flume / millrace with realistic transport lag ($\tau_{\text{flume}} \approx 0.35\text{s}–0.80\text{s}$) so opening the sluice gate visibly sends a foaming water tongue pouring down the flume lip onto the overshot/breastshot buckets before torque peaks, and closing the gate drains the flume sheet cleanly to a trickle/drip.
3. **Inertial Angular Velocity Integration (Smooth Spin-Up & Coast-to-Stop)**:
   - Integrate prime-mover angular velocity $\omega(t)$ ($\text{rad/s}$) every frame (`dt = Math.min(rawDt, 0.05)`):
     ```ts
     const driveTorque = maxHydraulicTorque * Math.pow(flowAtWheel, 1.15)
     const viscousDrag = viscousCoeff * omega
     const loadTorque = computeDownstreamLoadTorque(omega, masterAngle)
     const coulombDrag = omega > 1e-4 ? staticFrictionTorque * Math.tanh(omega / 0.08) : 0
     const alpha = (driveTorque - viscousDrag - loadTorque - coulombDrag) / wheelInertia
     omega = Math.max(0, omega + alpha * dt)
     if (flowAtWheel < 0.005 && omega < 0.012) omega = 0 // clean dead-band rest
     masterAngle += omega * dt
     ```
   - **Waterwheel Handedness Invariant**: Verify `sign(dtheta)` at the hydraulic contact point so bucket rims move **strictly in the direction of the water jet** ($\mathbf{v}_{\text{rim}} = \boldsymbol{\omega} \times (\mathbf{p}_{\text{contact}} - \mathbf{p}_{\text{axle}})$ satisfies $\mathbf{v}_{\text{rim}} \cdot \hat{\mathbf{t}}_{\text{flow}} > 0$ — e.g., top jet flowing $+X$ spins an overshot wheel clockwise in $(X, Y)$, whereas bottom river current flowing $+X$ spins an undershot `cọn nước` counter-clockwise).
   - **Coast-Down Gate**: Closing the sluice (`0%`) must smoothly decelerate the wheel, gear train, saw, bellows, and hammer over `2.5s–6.0s` to `omega === 0` with zero phase jumps.

---

## 2. Zero-Slippage Kinematic Graph (Gears, Linkages, Bellows & Cam Trip-Hammer)

Derive every downstream shaft, linkage, and craft tool deterministically from `masterAngle` (`θ₀`) and `omega` (`ω₀`) so nothing drifts out of phase or floats disconnected:

1. **Meshed Wooden & Iron Gear Trains (Spur, Crown & Lantern Gears)**:
   - Enforce exact tooth-count pitch geometry (`R_i = 0.5 * moduleM * teeth_i`) and sign-inverting mesh ratios:
     $$\theta_k = -\frac{N_{k-1}}{N_k}\,\theta_{k-1} + \phi_{k,\text{mesh}}, \qquad \omega_k = -\frac{N_{k-1}}{N_k}\,\omega_{k-1}$$
   - Set $\phi_{k,\text{mesh}} = \pi / N_k$ (plus shaft orientation offset for `90°` crown-to-lantern bevels) so mating wooden cogs interleave cleanly inside their tooth spaces without intersecting.
   - Support every rotating shaft at **both ends** with timber/stone pillow-block bearings anchored to real beams or piers (**ban floating mid-air axles**).
2. **Exact Pin-Locked Slider-Crank & Reciprocating Mechanisms (Frame-Saw, Loom, Carriage)**:
   - For crank radius $r$, connecting rod length $L > 2.4\,r$, and crank angle $\phi = \theta_{\text{crank}}$:
     $$s(\phi) = r\cos\phi + \sqrt{L^2 - r^2\sin^2\phi}, \qquad \beta_{\text{rod}}(\phi) = \arcsin\!\left(\frac{-r\sin\phi}{L}\right)$$
   - Pin the connecting rod's big end at $(r\cos\phi, r\sin\phi)$ and small end at the reciprocating saw-sash crosshead $(s(\phi), 0)$ to `0.000m` tolerance.
   - **Ratchet Timber Carriage Feed**: Advance the log carriage intermittently via a pawl-and-ratchet wheel only during the cutting stroke ($\Delta z_{\text{log}} \propto \max(0, -\sin\phi)\,|\omega_{\text{crank}}|\,\Delta t$), emitting painterly warm-ochre sawdust puffs at the kerf exclusively while $|\omega_{\text{crank}}| > 0.15$.
3. **Pumping Bellows $\to$ Hearth Thermal & Lighting Coupling**:
   - Drive hinged leather-and-timber forge bellows (single or alternating double-chamber like *Princess Mononoke*'s Tatara-ba) from their eccentric cam/crank rod so leather pleats accordion smoothly (`scaleY` / multi-rib fan interpolation) and iron nozzle (`tuyere`) seats directly into the stone coal hearth.
   - Integrate normalized hearth heat `hearthGlow` $\in [0.12, 1.0]$ from instantaneous bellows exhalation airflow $Q(\phi, \omega) \propto \max(0, -dV_{\text{bellows}}/dt)$:
     ```ts
     const targetHeat = Math.min(1.0, 0.14 + airflowRate * 0.86)
     const rate = targetHeat > hearthGlow ? 2.4 : 0.45 // fast brighten on puff, slow ember cool-down
     hearthGlow = expDamp(hearthGlow, targetHeat, rate, dt)
     ```
   - Couple `hearthGlow` simultaneously to: (a) coal-bed & hot-billet gouache blackbody emissive color (`#3a140c` $\to$ `#e85618` $\to$ `#ffd46b`), (b) warm hearth `PointLight` intensity & subtle draft flicker, and (c) rising ember motes & chimney smoke density.
4. **Discontinuous Cam-Wiper & Gravity Drop (Trip-Hammer / `Cối Giã Gạo` Pestle)**:
   - A trip-hammer is **not** a sine wave! Model a two-state cam-and-gravity cycle on helve angle $\gamma \ge 0$:
     - **Cam Engagement (Lift)**: When cam wiper $m \in \{0..M-1\}$ enters the tail-engagement window $\psi \in [0, \psi_{\text{lift}}]$, $\gamma_{\text{cam}}(\psi)$ lifts the heavy iron hammer head smoothly upward while slightly loading `computeDownstreamLoadTorque`.
     - **Cam Drop-Off (Free-Fall & Strike)**: The instant $\psi > \psi_{\text{lift}}$ (or when `omega === 0` outside the wiper arc), release contact and integrate gravity $\ddot{\gamma} = -g_{\text{eff}}$ downward onto the glowing billet resting on the anvil ($\gamma = 0$).
     - **Exact-Frame Anvil Strike**: On crossing $\gamma \le 0$ with downward velocity $\dot{\gamma} < -\dot{\gamma}_{\min}$:
       1. Spawn `12–28` warm painterly gouache anvil sparks bursting radially across the shop floor with gravity & rapid fade,
       2. Pulse billet incandescence + slight damped anvil rebound ($\dot{\gamma} \leftarrow -e_{\text{restitution}}\dot{\gamma}$, $e \approx 0.12$),
       3. Fire an **event-locked 3D `HRTF` hammer-on-anvil strike SFX** (`playAnvilStrike(impactVelocity, billetTemp)`).

---

## 3. Architectural Cutaway / Open-Shell Inspection ("Zero Empty Shells")

Never hide working Ghibli craftsmanship inside hollow boxes or force the camera to clip clumsily through closed walls:

1. **Complete Structural & Craft Interiors**:
   - Every working mill, forge, powerhouse, distillery, or artisan house must model honest interior timber posts, rafters, collar ties, plank floors, shaft bearings, stone hearths, quench barrels, log stacks, and wall-hung hand tools.
2. **Smooth Cutaway / Open-Mill Toggle (`[C]` Shortcut + HUD Pill)**:
   - Organize shell geometry into articulated groups (`hingedRoofFlaps[]`, `wallShutters[]`, `gableCutawayPanels[]`).
   - Animate `cutawayAmount` (`0.0` closed $\leftrightarrow$ `1.0` open via `expDamp(..., 5.5, dt)`):
     - Swing wooden wall shutters and double doors outward on iron strap hinges (`0° -> 115°`),
     - Fold or lift cutaway roof sections cleanly along the ridge beam (or cross-dissolve secondary shingle courses cleanly) so every shaft, gear mesh, saw sash, bellows linkage, and trip-hammer cam is **100% unobstructed from orbit and preset cameras**.
3. **Lighting & Spatial Audio Cutaway Coupling**:
   - Blend gentle interior sky bounce fill with `cutawayAmount` so dark timber rafters remain readable in cutaway mode without washing out the warm orange forge glow.
   - Pass `cutawayAmount` into `SpatialVoicePool` / `VillageAndMechanicalAudio` so closed timber walls gently muffle interior gear/saw high frequencies (`fc ≈ 1900 Hz`), whereas opening the cutaway (`cutawayAmount -> 1`) opens the acoustic shutters (`fc -> 14000 Hz`) in real time!

---

## 4. Hard Mechanical & Cutaway Verification Gate

Before signing off any scene with coupled mechanics:
- [ ] **Kinematic Unit Tests (`vitest`)**:
  1. `sluiceOpening = 1.0` accelerates $\omega$ monotonically from `0` to steady state; subsequently setting `sluiceOpening = 0.0` smoothly coasts $\omega \to 0$ over `> 1.5s` without angle reversal.
  2. Every driven gear $\theta_k$, saw crosshead $s(\phi)$ (`|rodLength - L| < 1e-4`), bellows volume, and cam wiper maintains exact phase lock across variable `dt`.
  3. Trip-hammer strikes fire `onAnvilImpact` events strictly at $\gamma \to 0^+$ crossings when $\omega > 0$, and fire `0` impacts once coasted to rest.
- [ ] **Multi-Preset Close-Up Visual Gate (`mechanics_and_cutaway_sheet.png`)**:
  - Render & inspect via `read_file` across **all required focal scales**: (1) Wide Gorge/Valley Establishing, (2) Sluice Flume & Waterwheel (`0%` vs `100%` flow), (3) Cutaway Interior Gear Train & Frame-Saw, and (4) `1.5m–2.5m` Forge Trip-Hammer, Glowing Billet & Anvil Close-Up.
