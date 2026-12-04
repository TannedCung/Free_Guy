# Phase 2: Studio Ghibli Theme & Look-Dev Style Gate (`ghibli_style_and_shaders.md`)

Read this reference before writing any terrain, foliage, water, sky, or building materials. **Phase 2 is a mandatory visual gate**: the bare landscape + water + sky + 1 foliage cluster (`style_gate_proof.png`) must genuinely look like a **Studio Ghibli / Kazuo Oga background painting** before populating the map.

---

## 1. Why Programmer-Art Attempts Fail the Ghibli Test (Explicit Bans)

| Programmer-Art Anti-Pattern (BANNED) | Studio Ghibli / Kazuo Oga Replacement (REQUIRED) |
| :--- | :--- |
| Neon / oversaturated lime turf (`#4ce020`, `#66dd33`) | Desaturated warm sunlit sage (`#7fa650`), rich moss (`#4f7942`), deep viridian forest (`#2b5339`), golden straw-ochre (`#b8a45c`) |
| Smooth grey mountain cones (`#888888`) with scattered spherical boulders stuck on like polka dots | Sculpted directional ridge strata blending warm buff limestone (`#b9ae98`), weathered slate-indigo (`#6c7682`), and moss-draped crevices — boulders nested *into* talus bases and cliff ledges |
| Lollipop trees (`SphereGeometry` or `ConeGeometry` on a brown cylinder stick) | Multi-tuft **normal-transferred** canopy clusters (`5–9` overlapping organic foliage puffs shaded with a shared crown-center normal + backlit `foliageSSS` + soft rim highlight) |
| Pitch-black `#111111` highway ribbons & neon yellow stripes | Warm weathered blue-grey slate asphalt (`#4a5058`) with soft dusty ochre-earth shoulders (`#b79f78`) and muted cream markings (`#e6dfd0`) |
| Grey Lambertian `N·L` shadows & uniform grey `FogExp2` | Peach-gold halftone shadow terminator (`terminatorWarmth`) + luminous sky-cobalt shadow lift (`shadowCoolTint`) + warm solar Mie horizon scatter + valley mist |
| Heavy grey metaball cloud lumps | Soft, flat-bottomed, multi-layered painterly cumulus billows tinted cream-ivory (`#fffaf0`) on sun-facing tops and lavender-periwinkle (`#9fb2d4`) on undersides |

---

## 2. Kazuo Oga Color Script & Lighting Equations

1. **Master Palette Discipline**:
   - Keep saturation controlled (`S <= 0.52` on large terrain surfaces) so sunlit architectural accents (terracotta roofs `#b8523b`, indigo textiles `#2e4365`, warm lantern amber `#f6b94d`, *Hoa Ban* blush `#f2b8c6`) sing without visual harshness.
   - Clamp all stylized static/CC0 materials to **matte gouache finishes** (`roughness >= 0.74`, `metalness <= 0.08`), lowering roughness only on water, glass, and rain-wet stone.
2. **Painterly Terrain Shader (`TerrainAndMountains.ts` via `onBeforeCompile`)**:
   - **Multi-Band Gouache Albedo**: Blend elevation, slope, curvature, WorldCover biome, and subtle multi-octave FBM brush-stroke breakup (never periodic `sin(y)` zebra contour stripes!).
   - **Warm Terminator & Cool Cobalt Shadow Lift**:
     ```glsl
     float ndl = dot(normalW, uSunDirection);
     float terminator = smoothstep(-0.20, 0.05, ndl) * (1.0 - smoothstep(0.05, 0.40, ndl)) * uDayFactor;
     vec3 warmBand = vec3(1.0, 0.58, 0.30) * terminator * 0.18;
     vec3 coolShadow = mix(uSkyZenithColor, vec3(0.20, 0.35, 0.58), 0.55) * smoothstep(0.08, -0.35, ndl) * 0.24;
     ```
   - **Dual-Tone Aerial Perspective (`valleyMist` + `mieScatter`)**:
     - Stratify cool jade-white moisture in low river gorges (`exp(-max(0.0, worldY - riverY) * 0.022)`) and warm apricot solar Mie scatter toward the sun (`pow(max(dot(viewDir, uSunDirection), 0.0), 4.0)`).

---

## 3. Painterly Foliage, Layered Tropical Canopy & Lush Meadows

1. **Normal-Transferred Painterly Tree Crowns (`ForestsAndMeadows.ts`)**:
   - Never shade individual leaf sub-spheres with their own local sphere normals (which creates a lumpy bunch-of-grapes / lollipop look).
   - Build each tree crown from `6–11` asymmetrically massed puff clusters or crossed alpha-cutout brush-stroke cards, and **override vertex normals** to blend `75%` outward radial vector from the crown centroid `(vPos - crownCenter)` + `25%` upward `(0, 1, 0)`:
     ```ts
     // Produces cohesive, fluffy Kazuo Oga painted canopy volumes!
     normal.copy(pos).sub(crownCenter).normalize().lerp(UP, 0.25).normalize()
     ```
   - Inject `contactAO` (darker cool interior/base `#22422d`) and backlit `foliageSSS` (warm sunlit chartreuse `#b9e35b` when `dot(viewToCam, -sunDir) > 0`).
2. **Ecological Clumping Over Uniform Random Scatter**:
   - Real Ghibli hillsides are **not** uniformly polka-dotted with equally spaced single trees!
   - Group trees into **dense interlocking forest groves** on upper slopes/ravines (where canopies overlap into continuous lush masses) alternating with **open sunlit grassy clearings** and **curated village/riverside plantings** (bamboo clumps, banana palms, shade banyans, blossom avenues).
3. **Concentrated Ribbon Grass Meadows**:
   - Build full-bodied multi-blade ribbon grass tufts whose base color **matches the underlying terrain meadow shader** at `(x, z)` (with subtle tip brightening), so grass melts into the painted ground like *My Neighbor Totoro* / *Breath of the Wild* rather than looking like dark spiky triangles glued onto bright green plastic.

---

## 4. Painterly Water & Hydrological Optics

1. **Beer-Lambert Jade-to-Cerulean Depth Absorption**:
   - Shallow banks/shoals: luminous aqua-jade (`#4cb8a8`); deep reservoir/gorge: rich teal-emerald (`#17565e`), modulated by Schlick Fresnel sky reflection and subtle dual-panning non-periodic Voronoi/FBM ripples.
2. **Painterly Foam & Plumes**:
   - Paint soft, layered whitewater streaks and billowing mist puffs along spillway chutes, flip-bucket jets, tailrace boils, and shoreline laps using soft radial/streaked alpha masks — never hard-edged cyan rectangles or square particles.

---

## 5. Close-Up Miyazaki Craft Materials (`1.5m–3m` Mill, Forge & Workshop Inspection)

When camera presets zoom to `1.5m–3m` to inspect waterwheels, cutaway timber gear trains, frame-saws, bellows, or blacksmith anvils (*Princess Mononoke* Tatara-ba / *Howl* craft scenes), keep the **Studio Ghibli gouache foundation** (never glossy photorealistic PBR chrome!) while adding crisp tactile close-up craft:

1. **Hand-Dressed Timber, End-Grain & Mossy Masonry**:
   - Paint directional wood-plank grain, pegged mortise-and-tenon joinery, warm golden end-grain on sawn logs (`#d8b47c` concentric growth rings), and damp moss-darkened stone bases (`roughness >= 0.76`).
2. **Controlled Wet-Surface Sheen (Coupled to Water Flow)**:
   - Darken albedo by `18%–28%` and lower roughness selectively (`roughness = 0.28–0.44`) **only** on wet wooden flume troughs, splashed waterwheel buckets, quench-barrel rims, and stream-side boulders (`wetness` modulated live by `flowAtWheel` on flumes/wheels!).
3. **Hand-Forged Charcoal Iron (Ban Mirror Chrome)**:
   - Render anvils, trip-hammer heads, cams, sawblades, and strap hinges in matte soot-charcoal slate (`#343941`, `roughness = 0.52–0.68`, `metalness <= 0.22`) with subtle warm hand-painted edge wear (`#7b828c`) along struck anvil faces and gear contact teeth — **never** `metalness = 1.0` mirror reflections.
4. **Gouache Blackbody Forge Embers, Glowing Billet & Painterly Sparks**:
   - Shade coal hearths and hot iron billets with a warm **Miyazaki gouache blackbody ramp** driven by live bellows airflow: deep cherry-umber (`#4a160c`) $\to$ vermilion-orange (`#e85618`) $\to$ luminous marigold-ivory core (`#ffd875`), illuminating nearby timber and stone via a warm damped `PointLight`.
   - Render anvil impact sparks and hearth embers as **warm streak-billboards / tapered droplets** (`#ffae38` $\to$ `#ff5912`) with ballistic arc and rapid cool-down — never harsh white sci-fi laser dots.

---

## 6. Phase 2 Hard Exit Gate (`style_gate_proof.png`)

Before proceeding to Phase 3/4:
1. Render `style_gate_proof.png` (`1360×768`) showing the real sculpted ROI terrain, water, sky/clouds, and one test grove + meadow clearing under daylight and golden-hour light.
2. Inspect via `read_file` against 4 checks:
   - [ ] Does the color palette feel warm, cohesive, and painterly (zero neon greens or harsh greys)?
   - [ ] Do tree groves read as soft overlapping painted masses rather than spheres/cones on sticks?
   - [ ] Does grass blend seamlessly into the ground color below it?
   - [ ] Are shadows tinted cool sky-indigo with a warm sunlit transition band?
