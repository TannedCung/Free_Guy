# Na Hang 3D World Object Design Audit & Shared `glTF 2.0 (.glb)` Cross-Engine Architecture Specification

**Status:** Architectural Verdict & Engineering Specification (`v2.0`)
**Scope:** Cross-engine 3D asset audit (`Three.js WebGL2/WebGPU` vs `Unity 6 LTS 6000.0.85f2 URP`) and middle-format pipeline design for *Hồ Thủy Điện Tuyên Quang (Na Hang) — Studio Ghibli Living Diorama*
**Foundational Codebase Inputs:**
- Pure-Python glTF 2.0 & Palette Generator: `tools/dcc_blender/generate_clean_glb_kit.py` (`unity_client/Assets/_FreeGuy/Art/Models/asset_kit_manifest.json`)
- Declarative GIS Region Compiler: `regions/na_hang/region_spec.yaml` $\rightarrow$ `tools/gis_to_unity/compile_region.py` (`projection.py`, `region_schema.py`)
- Three.js Kazuo Oga Gouache & Foliage Pipeline: `frontend/src/world3d_nahang/GhibliMaterials.ts`, `frontend/src/world3d_nahang/objects/*`, `character_studio/*`, `fauna_studio/*`
- Unity 6 URP Gouache, Water & Instancing Pipeline: `unity_client/Assets/_FreeGuy/Shaders/{GhibliGouacheLit.shader,GhibliFoliageInstanced.shader,GhibliWaterBeerLambert.shader,Includes/GhibliLighting.hlsl}`, `FreeGuyRegionImporter.cs`, `NaHangLandmarkSynthesizer.cs`, `TayWatermillForgeSynthesizer.cs`, `InstancedBiomeRenderer.cs`

---

## Executive Summary

Free Guy currently renders the Na Hang hydroelectric & Tày–Dao highland diorama across **two full 3D engines** — the mature reference **Three.js** client (`frontend/src/world3d_nahang/`) and the **Unity 6 LTS URP WebGL** client (`unity_client/Assets/_FreeGuy/`). While both engines already share a deterministic geospatial foundation (`regions/na_hang/bundle/world_vectors.json` + `.raw`/`.png` terrain/biome rasters), nearly all discrete 3D buildings, craft workshops, mechanical cutaways, characters, boats, and fauna are **procedurally synthesized twice in code** (~9,000+ lines of TypeScript geometry builders mirrored into ~6,500+ lines of C# `GhibliMeshBuilder` / synthesizer code), alongside an early Wave-0 starter kit of 15 simplified box-primitive `.glb` files in `tools/dcc_blender/generate_clean_glb_kit.py`.

A comprehensive parallel visual and geometry audit across all **20 object families** in the Na Hang world reveals a clear systemic pattern:

1. **Three.js (`Mean Quality: 9.18 / 10`)** excels at **hand-crafted micro-storytelling, rich procedural craft weaves/calligraphy decals, open-bore mechanical interiors, C² smooth organic character/fauna rigs, and coupled kinetic motion** (e.g., perforated turbine-hall floors, 8-pointed-star Tày/Dao brocades, Vietnamese signboard typography, swaying `Cây Nêu` ribbons, 4-limb ungulate buffalo rigs, and dynamic foliage parting).
2. **Unity 6 URP (`Mean Quality: 8.15 / 10` in v2 captures, rising with Wave-3 fixes)** excels at **4-cascade `4096` soft realtime shadow integration, single-draw-call `Color32` batching, deep hillside/river grounding skirts (`-4.8m` to `-14.0m`), 3D meadow wildflower clusters, zero-draw-call Beer-Lambert swimming fish silhouettes, and camera-facing HDR spirit fireflies**, but suffers from **duplicated-code drift** on complex discrete meshes — including triangle-deletion cutaway seams (`CarvePowerhouseCutawayAperture`), terrazzo floor poke-throughs, center-post camera occlusion in the `Rượu Men Lá` distillery, blank fascia signboards, rigid mannequin character joints, static cylinder-leg mammal proxies, and merged static banners that cannot sway in the wind.

> [!IMPORTANT]
> **Architectural Verdict — Should Three.js & Unity Share Assets via a Middle File Format?**
> **YES — via a strict Hybrid 3-Tier Pipeline (`glTF 2.0 .glb` + Declarative GIS Bundle + Engine-Native GPU Shaders), NOT a monolithic scene export.**
> - **Tier 1 (`Shared glTF 2.0 .glb Kit + 1024px KazuoOgaPaletteAtlas.png` on S3/CDN):** Author all discrete buildings, craft workshops, `[C]` cutaway rigs, articulated rotors/waterwheels, bridges, pylons, boats, scooters, 28-bone LBS humanoid characters, 3D fauna, and crown-normal-baked foliage/karst prototypes **once** as standards-compliant `.glb` binaries served from S3/CDN, with **mandatory engine-native Kazuo Oga shader replacement on load** so `.glb` assets never render as plastic PBR.
> - **Tier 2 (`Shared Declarative GIS & Simulation Bundle`):** Keep terrain heightmaps (`terrain_core.raw`, `terrain_skirt.raw`), splat/biome/bathymetry/scatter maps, `92.0m`/`42.0m` hydraulic datums, continuous terrain-conforming sweeps (676m dogleg CFRD embankment, 120m spillway chute massif, 24m C1 bridge approach ramps, catenary conductors, `2048px` road overlays), and walkable `nav_graph` coordinates in `region_spec.yaml` $\rightarrow$ `world_vectors.json`.
> - **Tier 3 (`Engine-Native GPU Shaders & Instancing`):** Keep Beer-Lambert water + shallow-cove fish caustics, Kazuo Oga sky/clouds, and 10k–20k `Halton(2,3)` GPU-instanced grass, wildflowers, foliage wind, character parting, and spirit fireflies 100% engine-native in GLSL/WGSL (Three.js) and HLSL URP (Unity).

---

## Part 1 — Complete Map Object & Asset Design Scorecard (20 Object Families)

### 1.1 Master Cross-Engine Scorecard Overview

| ID | Domain | Object Family | Unity (`1–10`) | Three.js (`1–10`) | Target Tier & Canonical Shared Artifact(s) |
|---:|---|---|---:|---:|---|
| **01** | Civil / Hydro | **CFRD Rockfill Dam & `THỦY ĐIỆN TUYÊN QUANG` Slope Relief Banner** | **8.6** | **9.2** | **Tier 2 + Tier 1**: `world_vectors.json` dogleg sweep + `dam_gantry_crane.glb`, `crest_guard_kiosk.glb`, `dam_slope_banner_relief.glb` |
| **02** | Civil / Hydro | **4-Bay Ogee Spillway, Tainter Radial Gates, Chute & Vapor Plume** | **8.5** | **9.3** | **Tier 1 + 2 + 3**: `spillway_headworks_4bay.glb` (`RadialGate_0..3`) + Tier 2 chute sweep + Tier 3 aerated flow & mist |
| **03** | Civil / Hydro | **EVN 342 MW Turbine Hall Powerhouse (`[C]` Cutaway, Crane & 3 Francis Rotors)** | **7.8** | **9.5** | **Tier 1 Articulated `.glb`**: `evn_powerhouse_342mw.glb` (eliminates `CarvePowerhouseCutawayAperture`) |
| **04** | Civil / Hydro | **220kV / 110kV Switchyard Compound, Lattice Pylons & Catenary Conductors** | **8.3** | **9.4** | **Tier 1 + Tier 2**: `substation_220kv_compound.glb`, `pylon_220kv_double_circuit.glb` + Tier 2 socket-to-socket catenaries |
| **05** | Civil / Hydro | **3-Span Haunched Box-Girder Sông Gâm Bridge (`QL279`), Cutwaters & Lamps** | **8.8** | **9.4** | **Tier 1 + Tier 2**: `gam_river_bridge_168m.glb` + Tier 2 24m C1 lofted bank approach ramps |
| **06** | Civil / Hydro | **Terrain-Conforming Road Ribbons & SE Dam Overlook Pavilion / EVN Stele** | **7.9** | **8.9** | **Strict Split**: Tier 2 `2048px` C1 Bezier road splat + **Tier 1** `se_overlook_octagon_pavilion.glb`, `evn_belvedere_stele_plaza.glb` |
| **07** | Village / Craft | **Tày *Nhà Sàn* Stilt Homesteads (`Mái Cọ` Thatch & Terracotta Tile)** | **8.8** | **9.1** | **Tier 1 `.glb`**: `tay_stilt_house_thatch.glb`, `tay_stilt_house_tile.glb` (w/ `Cutaway_HippedRoof`) |
| **08** | Village / Craft | **Tày Watermill Sawmill & Red Dao Trip-Hammer Forge (`[C]` Cutaway)** | **9.1** | **9.6** | **Tier 1 Articulated `.glb`**: `tay_watermill_forge.glb` (coupled gears, saw, twin bellows, cam hammer) |
| **09** | Village / Craft | **`Thổ Cẩm` Brocade Weaving Pavilion, 6-Post Loom & Indigo Dye Vats** | **8.7** | **9.2** | **Tier 1 Articulated `.glb`**: `tho_cam_brocade_pavilion.glb` (loom pivots + wind-weighted banners) |
| **10** | Village / Craft | **`Rượu Men Lá` Herbal Distillery Pavilion & Twin 3-Tier `Chõ Gỗ` Stills** | **8.0** | **9.4** | **Tier 1 `.glb`**: `ruou_men_la_distillery.glb` (wide 4-post open center portal + Tier 3 steam) |
| **11** | Village / Craft | **`Shan Tuyết` Ancient Tea Roaster Pavilion & Hollowed `Tổ Ong` Apiary** | **8.6** | **9.4** | **Tier 1 `.glb`**: `shan_tuyet_tea_pavilion.glb`, `tay_log_beehive_cluster.glb` (+ Tier 3 wok steam & bees) |
| **12** | Village / Craft | **Red Dao Ceremonial Drum / Bronze Bell Stand & `Cây Nêu` Festival Pole** | **8.7** | **9.3** | **Tier 1 Articulated `.glb`**: `dao_bell_drum_courtyard.glb`, `cay_neu_festival_pole.glb` |
| **13** | Village / Craft | **`La Cà Quán` Riverside Café & `Na Hang Camping` Linen Glamping Circle** | **8.5** | **8.9** | **Tier 1 `.glb`**: `la_ca_quan_cafe.glb`, `na_hang_camping_glamping.glb` |
| **14** | Life / Ecology | **Ghibli Villagers & 6 Master Craft Artisans (28-Bone LBS Rig & 7D Attire)** | **7.4** | **9.2** | **Tier 1 Skinned `.glb`**: `character_ghibli_villager_base.glb` + modular `headgear_*.glb` & `prop_*.glb` |
| **15** | Life / Ecology | **Floating Aquaculture Villages (`Làng Chài`, `Bè Cá`), `Hào Nam` & `Điểm Câu Cá` Piers** | **7.9** | **9.0** | **Tier 1 `.glb`**: `floating_village_restaurant.glb`, `floating_fish_cage_grid.glb`, `hao_nam_tourist_pier.glb`, `diem_cau_ca_angling_pier.glb` |
| **16** | Life / Ecology | **Na Hang Tour Cruisers, `Mui Thuyền` Wooden Sampans & Mountain Scooters** | **7.8** | **9.1** | **Tier 1 Articulated `.glb`**: `boat_hao_nam_cruiser.glb`, `boat_wooden_sampan.glb`, `vehicle_mountain_scooter.glb` + Tier 3 wakes |
| **17** | Life / Ecology | **`Cọn Nước` Giant Bamboo Waterwheels & `Máng Nước` Irrigation Flumes** | **8.1** | **9.1** | **Tier 1 Articulated `.glb`**: `tay_waterwheel_con_nuoc.glb` (`WaterwheelRotor`) + Tier 3 pouring water arcs |
| **18** | Life / Ecology | **Canopy Trees, Bamboo, Banana Palms, Ferns, Meadow Grass & Wildflowers** | **8.9** | **8.8** | **Hybrid Tier 1 + 2 + 3**: 8 crown-normal `.glb` prototypes + `scatter_density.png` Halton GPU instancing |
| **19** | Life / Ecology | **Stratified Mossy Karst Limestone Outcrops, Talus & Shoreline Boulders** | **6.6** | **8.5** | **Hybrid Tier 1 + 3**: 3 angular strata `.glb` prototypes + contour-aligned (`atan2(-n.z, n.x)`) GPU instancing |
| **20** | Life / Ecology | **Highland/River Fauna (`Trâu`, Egrets, Swallows, Butterflies, Carp) & Ambient Magic** | **7.6** | **9.3** | **Strict Split**: **Tier 1 Skinned/Hinged `.glb`** for 7 3D fauna species + **Tier 3 Native Shaders** for fireflies, cove fish & clouds |

---

### 1.2 Detailed Object-by-Object Engineering & Storytelling Audit

#### Section A — Civil & Hydroelectric Infrastructure (`@audit-hydro-infra`)

##### 01. CFRD Rockfill Dam & `THỦY ĐIỆN TUYÊN QUANG` Slope Relief Banner
- **Scores:** Unity `8.6 / 10` | Three.js `9.2 / 10`
- **Ghibli Simulation Storytelling Role:** Anchors the macro-scale contrast between monumental Vietnamese hydroelectric engineering impounding the `92.0m` emerald reservoir and the serene `42.0m` Sông Gâm valley below; hosts `Kỹ sư Minh`'s dam-crest telemetry patrols (`cfrd_dam` landmark).
- **Strengths & Polish Notes:**
  - *Unity (`BuildDoglegCfrdDamMesh`)* sweeps a continuous 14m-step cross-section along `dam_crest_polyline_xz` with 3-pass miter normal smoothing (preventing 90m downstream toe self-intersections), blends smoothly into the concrete intake monolith behind the Powerhouse, grounds down to `y = 33.0m` bedrock, and extrudes shadow-casting **3D vector-stroke relief glyphs** (`THỦY ĐIỆN TUYÊN QUANG`) + twin EVN star medallions `+0.22m` proud of Tier 2.
  - *Three.js (`DamAndSpillway.ts`)* applies a `1024×1024` coursed quarry riprap texture, concrete lift joints/rain streaks, olive berm-toe moss crevices, a crisp `2048×384` Vietnamese plaque, manicured shrub-planter toe road (`DL 279`), and 3D lofted NW/SE hillside abutment road collars, though its embankment splits `'nw_headworks'` and `'se_embankment'` at a straight prism knee wedge.
  - *Remaining Unity Flaws:* Downstream rockfill tiers read as smooth vertex-colored grey-taupe bands lacking coursed riprap stone relief; stick-built 3D box strokes show minor kerning seams; secondary intake gantry (`x ≈ -18m`) is a 4-box proxy; lacks crest-to-hillside 3D stone/asphalt transition collars.
- **Middle-Format Verdict:** Keep the 676m terrain-hugging dogleg embankment & `y = 33m` hydraulic skirt as a **Tier 2 `world_vectors.json` polyline sweep** (with coursed riprap triplanar micro-detail in shader), and promote discrete hero assemblies (`dam_gantry_crane.glb`, `crest_guard_kiosk.glb`, beveled `dam_slope_banner_relief.glb`, `streetlamp_gooseneck.glb`) to **Tier 1 `.glb`**.

##### 02. 4-Bay Ogee Spillway, Tainter Radial Gates, Chute Training Walls & Flip-Bucket Plume
- **Scores:** Unity `8.5 / 10` | Three.js `9.3 / 10`
- **Ghibli Simulation Storytelling Role:** Delivers the kinetic spectacle of floodgate discharge — reservoir water accelerating over the `89.5m` WES ogee weir past 8 deep-sluice portals and launching off the `mũi phun` flip-bucket into sunlit mist rainbows observed from `dividing_mole`.
- **Strengths & Polish Notes:**
  - *Both Engines* model 5 semicircular-cutwater piers, 8 recessed deep-sluice portals with splitter piers, 4 curved oxide-red Tainter radial gates with V-strut arms & trunnion bearings, T-girder hoist bridge, yellow A-frame gantry crane, 3-joint `dốc nước` chute, and riprap/concrete Dividing Mole.
  - *Three.js* animates `radialGateLeaf_0..3` around true trunnion axes (`setDamRadialGateOpening`), transitions spillway water from translucent emerald acceleration in the 4 bays into aerated whitewater, and billows a prominent multi-lobe vapor plume.
  - *Remaining Unity Flaws:* All 4 Tainter gates are statically baked into `NWSpillwayHeadworks_Mesh` (cannot rotate); opaque cyan-white foam begins immediately under the gates (hiding the 4-bay emerald acceleration & splitter piers); the 32 `_IsMistPuff` meshes at `(-182, 43.2, 22)` are small and partially tucked beneath the overhanging NW canyon bluff (`z = 36 -> 14`).
- **Middle-Format Verdict:** Export `spillway_headworks_4bay.glb` + `gantry_crane_spillway.glb` (**Tier 1** with articulated `RadialGate_0..3` trunnion child pivots); sweep the 120m terrain-conforming chute massif & dividing mole from `world_vectors.json` `SpillwayProfileManifest` (**Tier 2**); render aerated bay-to-chute whitewater & depth-faded mist plumes via **Tier 3 engine-native shaders**.

##### 03. EVN 342 MW Turbine Hall Powerhouse (`[C]` Cutaway, Terrazzo Floor, 340T Crane & 3 Francis Rotors)
- **Scores:** Unity `7.8 / 10` | Three.js `9.5 / 10`
- **Ghibli Simulation Storytelling Role:** Flagship industrial cutaway (`[C]` key) revealing how hydraulic head spins three 114 MW Francis generator spider rotors under an indoor 340T bridge crane while engineers monitor illuminated SCADA consoles (`powerhouse` landmark).
- **Strengths & Polish Notes:**
  - *Three.js (`PowerhouseAndGrid.ts`)* is a reference-grade hollow concrete industrial diorama: `createPerforatedTerrazzoFloorGeometry` with 3 true circular `R = 4.92m` turbine-pit cutouts, open-bore EVN blue stator barrels (laminated iron cores, copper end-coils, 12 air coolers, unit stairs, 45° bracket bridges), spinning 24-pole copper rotors + exciter fans, governors + red/blue oil accumulators + IPB ducts + 5-screen SCADA desks, SE erection-bay spare 13-blade copper Francis runner on timber cribbing, 340T bridge crane on 20 runway columns, and `78°` ridge-hinged cutaway roof.
  - *Critical Unity Flaws (`unity_v2_closeup_2_powerhouse_cutaway.png`):* (1) Two green/grey hillside/substructure triangles poke up through the upper-left checkered terrazzo floor behind Rotor 0; (2) solid `12×4` `AddBox` floor tiles lack circular turbine-pit cutouts and omit governors, IPB risers, stator stairs, indoor crane columns/cables, and the spare Francis runner; (3) fascia signboard renders 12 blank cream rectangles instead of `NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG`; (4) `CarvePowerhouseCutawayAperture` deletes triangles post-hoc, leaving a raw upper-wall cut edge.
- **Middle-Format Verdict:** **Top-Priority Tier 1 Shared Articulated `.glb` (`evn_powerhouse_342mw.glb`)** with `-14.0m` tailrace/hillside skirt, perforated terrazzo floor, full 3-unit open-bore interior, and articulated `CutawayRoofHatchPivot`, `CutawayClerestoryPivot`, `CutawayLowerFrontShutter`, `IndoorBridgeCrane340T` $\rightarrow$ `CrabTrolley` $\rightarrow$ `HookBlock`, `FrancisRotor_0..2`, and `TakeoffSocket_U{1..3}_P{0..2}`. Eliminates `CarvePowerhouseCutawayAperture` permanently.

##### 04. 220kV / 110kV Switchyard Compound, Steel Lattice Pylons & Sagging Catenary Conductors
- **Scores:** Unity `8.3 / 10` | Three.js `9.4 / 10`
- **Ghibli Simulation Storytelling Role:** Visually traces generated clean energy from the turbine hall step-up transformers across the Sông Gâm valley ridges via double-circuit steel lattice towers (`substation_220kv`).
- **Strengths & Polish Notes:**
  - *Three.js* models 24-fin transformer radiators, conservator tanks, 11-shed lathe porcelain bushings with EVN R/G/Y phase caps, red fire-deluge ring pipes, open X-braced lattice portal gantries, copper-gold rigid busbars, SF6 T-head breakers, rotary disconnectors, 2-story SCADA house, lattice floodlights, and 4-face X-braced pylons with crisp `0.055m` conductors.
  - *Unity* grounds SE bluff pylons with `-5.5m` 4-corner concrete pedestals and river-clearance guards, but uses solid box beams for substation portal gantries, omits rigid busbars/disconnectors/deluge pipes, omits `±X` face X-bracing on pylons, and sweeps slightly heavy `0.10m` dark conductor tubes.
- **Middle-Format Verdict:** Share **`substation_220kv_compound.glb`** and instanced **`pylon_220kv_double_circuit.glb`** (**Tier 1**, exposing `InsulatorSocket_L0..2`, `InsulatorSocket_R0..2`, `EarthPeakSocket`, and `LineLanding_B{1..3}_P{0..2}`), while sweeping `0.055m` parabolic catenary conductor tubes **engine-natively (Tier 2)** between world-space socket transforms.

##### 05. 3-Span Haunched Box-Girder Sông Gâm Bridge (`QL279`), Flared Piers, Cutwaters & Streetlamps
- **Scores:** Unity `8.8 / 10` | Three.js `9.4 / 10`
- **Ghibli Simulation Storytelling Role:** Primary valley arterial crossing (`gam_river_bridge`) linking the west-bank market/café/terraces with the east-bank camp and dam access road, framing wooden sampans and wading egrets beneath parabolic concrete haunches.
- **Strengths & Polish Notes:**
  - *Both Engines* achieve strong visual parity on the 168m 3-span variable-depth parabolic box-girder, `0.00m`-step cambered asphalt deck (`QL279` `on_deck` knots), New Jersey barriers, scenic Na Hang teal balustrade panels, red/white waterway navigation diamonds, twin semicircular-cutwater river piers (`-9m/-10m` riverbed piles + green river-moss waterline collars), wing-walls, and 5 pairs of gooseneck streetlamps.
  - *Remaining Unity Flaws:* Lacks Three.js's 24m C1 lofted stone/asphalt bank approach transition ramps (`gam_bridge_approach_embankment_west/east`) and 14-step riverside inspection stairs, leaving an abrupt cutbank drop beneath the side spans; omits K0 pier-table collars and under-deck rainwater scupper spouts.
- **Middle-Format Verdict:** Share **`gam_river_bridge_168m.glb`** (**Tier 1**, including K0 collars, scuppers, teal railings, navigation signs, lamps, `-10m` piles, and `ApproachWestSocket`/`ApproachEastSocket`) paired with **Tier 2 engine-native 24m C1 lofted approach ramps** swept along `world_vectors.json` `ql279_main` into local DEM height.

##### 06. Terrain-Conforming Asphalt / Gravel Road Ribbons & SE Dam Overlook Pavilion / EVN Belvedere Stele
- **Scores:** Unity `7.9 / 10` *(Roads `7.6`, Pavilion `8.2`)* | Three.js `8.9 / 10` *(Roads `8.9`, Pavilion `8.8`)*
- **Ghibli Simulation Storytelling Role:** Connects all 21 landmarks along walkable/rideable corridors culminating at the panoramic `se_dam_viewpoint` shrine overlooking Hồ Thủy Điện Tuyên Quang.
- **Strengths & Polish Notes:**
  - *Both Engines* share `world_vectors.json` road splines & walkable height queries with zero z-fighting, plus the battered-stone SE Dam Crest Belvedere Bastion (`-8m..-42m` skirt + crimson/gold EVN monument stele) and octagonal overlook pavilion.
  - *Remaining Flaws:* Unity bakes `road_courtyard_overlay.png` at `1024×1024` (`~1.66m/px`, half of Three.js's `2048×2048`) using straight segment projection, causing `0.22m` cream center dashes to alias/vanish; `se_dam_viewpoint` places 4 square-grid posts (Unity) or 6 posts (Three.js) inside an 8-sided plinth/roof and lacks perimeter safety railings, viewing benches, and entry steps.
- **Middle-Format Verdict:** Keep roads & courtyards **100% Tier 2 (`world_vectors.json` C1-resampled Bezier splines + `2048×2048` or SDF terrain shader overlay + lofted portal collars — NEVER `.glb`)**, and promote **`se_overlook_octagon_pavilion.glb`** (true 8-column symmetry, railings, bench, steps, `-4.5m` skirt) and **`evn_belvedere_stele_plaza.glb`** (`-12m` bastion skirt) to **Tier 1 `.glb`**.

---

#### Section B — Tày–Dao Vernacular Homesteads, Craft Workshops & Eco-Tourism Venues (`@audit-village-craft`)

##### 07. Tày *Nhà Sàn* Stilt Homesteads (`Mái Cọ` Palm-Thatch & Terracotta Tile Variants)
- **Scores:** Unity `8.8 / 10` | Three.js `9.1 / 10`
- **Ghibli Simulation Storytelling Role:** Living heart of the western foothill and southern valley Tày villages (`tay_homestead_west_1..4`, `tay_homestead_south_1..3`) — elevated timber living quarters above shaded livestock/tool undercrofts, warm amber dusk shutters, and morning tea verandas.
- **Strengths & Polish Notes:**
  - *Both Engines* build authentic 4×3 turned ironwood stilt grids + 4 veranda stilts on lathe `chân tảng` stone pads, mortised `xà ngang/dọc` tie-beams, 9-tread `cầu thang 9 bậc`, `sàn phơi` bamboo verandas, propped casement shutters (`COLOR_0.a` nightGlow), hanging maize, `mẹt tre` trays, indigo racks, firewood cribs, and `chum sành` rainwater jars.
  - *Cross-Pollination Wins:* Unity adds `khau cút` crossed ridge horns, Tày key-fret diamond balustrade medallions, veranda `chiếu cói` sedge tea mats, and undercroft `cối giã gạo` foot-mortars; Three.js adds rich `phên nứa` herringbone bamboo-weave wall textures, layered `mái cọ` frond / yin-yang tile relief, and wind-swaying hanging props.
- **Middle-Format Verdict:** Combine the best of both into **`tay_stilt_house_thatch.glb`** and **`tay_stilt_house_tile.glb`** (**Tier 1**, `-5.8m` stilt/pad skirts, hollow wall bays, liftable `Cutaway_HippedRoof` with `khau cút` & exposed `rui mè` rafters, `phên nứa` atlas UVs, `COLOR_0.g` swaying maize/lanterns, `cối giã gạo`, and `DoorwaySocket`).

##### 08. Tày Watermill Sawmill & Red Dao Trip-Hammer Forge (`[C]` Coupled Mechanical Cutaway)
- **Scores:** Unity `9.1 / 10` | Three.js `9.6 / 10`
- **Ghibli Simulation Storytelling Role:** Miyazaki *Princess Mononoke* / *Howl*-inspired coupled mechanical centerpiece where stream water drives a 20-bucket overshot wheel, wooden peg-gears, a reciprocating `gỗ nghiến` frame-saw, Tatara bellows, and a cam-lifted trip-hammer forging glowing red-hot iron (`dao quắm`).
- **Strengths & Polish Notes:**
  - *Both Engines* achieve extraordinary mechanical fidelity (`m = 0.048m` pegged `24T` $\rightarrow$ `10T`/`16T`/`18T` gear trains, grounded pillow-block bearings, `0.000m`-pinned vertical frame-saw sash, concentric-ring log carriage, brick hearth + chimney, 4-wiper cam drum, iron-banded helve hammer, horned anvil, quench barrel). Unity adds `-6.5m` river boardwalk pilings; Three.js adds twin `180°`-opposed Tatara bellows with visible pitmans, log-carriage ratchet/pawl feed, wet-flume sheen, and 28 floor-bouncing streak sparks.
  - *Remaining Unity Flaws (`closeup_1_watermill_cutaway.png`):* Blank tan signboard top-left (missing `'CƯA NƯỚC & LÒ RÈN'`), single-chamber bellows without visible pitman rod, and opaque front structural posts (`x = -0.52, +1.52`) partially occluding the gear train in `[C]` cutaway mode.
- **Middle-Format Verdict:** **Tier 1 Articulated `.glb` (`tay_watermill_forge.glb`)** uniting `-6.5m` boardwalk pilings, atlas-lettered signboard, all 21 named kinematic gear/saw/twin-bellows/ratchet/hammer pivot nodes, `Cutaway_RoofFrontFlap` + `Cutaway_FrontPostsFade`, `COLOR_0.a = 0.99` hot billet/embers, and `BlacksmithStandSocket` (+ Tier 3 GPU anvil sparks).

##### 09. `Thổ Cẩm` Brocade Weaving Pavilion, 6-Post Hardwood Loom & Indigo Dye Vats
- **Scores:** Unity `8.7 / 10` | Three.js `9.2 / 10`
- **Ghibli Simulation Storytelling Role:** Showcases Tày women's indigo dyeing and geometric star-motif brocade weaving (`tay_homestead_west_1`), pairing tactile bilateral hand/shuttle/treadle choreography with colorful hanging textiles catching hillside breezes.
- **Strengths & Polish Notes:**
  - *Unity (`closeup_3_artisan_brocade.png`)* frames the workshop in a superior 4-post hipped-thatch timber pavilion over a 3D checkered `chiếu cói` sedge mat; *Three.js* renders authentic 8-pointed-star Tày/Dao brocade textures and wind-rippling hanging banners. Unity's warp-to-cloth transition has a minor step seam and rigid 3-stripe box banners.
- **Middle-Format Verdict:** **Tier 1 Articulated `.glb` (`tho_cam_brocade_pavilion.glb`)** combining Unity's 4-post hipped thatch pavilion + `chiếu cói` mat (`-3.6m` skirt) with Three.js's continuous warp sheet, `ReedBeaterPivot` / `BoatShuttlePivot` / `FootTreadle_L/R`, indigo dye vats, `WeaverSeatSocket`, and `BrocadeBanner_0..5` (`COLOR_0.g = 0 -> 1` wind weight + star brocade atlas UVs).

##### 10. `Rượu Men Lá` Herbal Corn-Wine Distillery Pavilion & Twin 3-Tier `Chõ Gỗ` Stills
- **Scores:** Unity `8.0 / 10` | Three.js `9.4 / 10`
- **Ghibli Simulation Storytelling Role:** Embodies highland forest-herb fermentation and slow hearth distillation (`tay_homestead_west_2`) — glowing twin brick fireboxes, copper/wooden `chõ` stills, bamboo mountain-spring cooling flume, 4-tier `men lá` yeast racks, and 9 red-cloth-sealed `chum rượu` aging jars.
- **Strengths & Polish Notes:**
  - *Critical Unity Flaw (`closeup_4_artisan_distillery.png`):* A front-center ironwood column (`px = 0, pz = 3.3`) stands directly in front of the inspection camera, blocking ~35% of the frame in dark silhouette and splitting the `men lá` rack from the `chõ` stills, compounded by a blank signboard and missing rising steam wisps.
- **Middle-Format Verdict:** **Tier 1 `.glb` (`ruou_men_la_distillery.glb`)** redesigned with a **wide 4-column open central portal (`px = {-5.0, -1.85, +1.85, +5.0}`, zero center post at `px = 0`!)**, liftable `Cutaway_MonitorThatchRoof`, `'RƯỢU NGÔ MEN LÁ NA HANG'` signboard decal, `COLOR_0.a = 0.98` hearth embers, `SteamEmitterSocket_0/1` (driving Tier 3 rising gouache steam puffs), and `DistillerStandSocket`.

##### 11. `Shan Tuyết` Ancient Highland Tea Roaster Pavilion & Hollowed `Tổ Ong` Log Apiary
- **Scores:** Unity `8.6 / 10` | Three.js `9.4 / 10`
- **Ghibli Simulation Storytelling Role:** Links ancient lichen-draped mountain tea trees and wild forest beekeeping (`tay_homestead_west_3..4`) with hand-panning emerald tea leaves over a tilted cast-iron `chảo gang` wok stove.
- **Strengths & Polish Notes:**
  - *Unity* anchors a grass-safe `+0.48m` dry-stone terrace (`-4.5m` skirt); *Three.js* adds 3 spline-gnarled `4.8–6.6m` ancient tea trees with silver-lichen bark & branch-fork orchids, hexagonal honeycomb relief, rising wok steam, and Lissajous honeybee swarms (whereas Unity places 1 small `3.6m` straight-segment tree and blank signboard).
- **Middle-Format Verdict:** **Tier 1 `.glb` pair (`shan_tuyet_tea_pavilion.glb` + modular `tay_log_beehive_cluster.glb`)** on a `+0.48m` dry-stone pad (`-4.5m` skirt) with 2 gnarled crown-normal-baked `Shan Tuyết` trees + orchids + bamboo ladder, `'CHÈ SHAN TUYẾT'` sign, `WokSteamSocket`, and `BeeSwarmOriginSocket` (+ Tier 3 wok steam & GPU/pooled Lissajous bees).

##### 12. Red Dao Ceremonial Drum / Bronze Bell Stand & `Cây Nêu` Festival Pole
- **Scores:** Unity `8.7 / 10` | Three.js `9.3 / 10`
- **Ghibli Simulation Storytelling Role:** Provides the spiritual and seasonal focal point of the foothill courtyard — Lồng Tồng spring festival `Cây Nêu` pole with sun-moon hoop and `quả còn` tassels alongside Red Dao ritual percussion and crimson gate-arch lanterns.
- **Strengths & Polish Notes:**
  - *Unity* adds grounded perimeter ribbon stakes and a `Hát Then` sedge mat, but merges all ribbons, `quả còn`, bronze bells, cymbals, and scroll banners into a static mesh (freezing wind & bell swing) and omits the 12-ray Dao sun drumhead, 40 brass tacks, `Cấp Sắc` hand-bell, and divination blocks present in *Three.js*.
- **Middle-Format Verdict:** **Tier 1 Articulated `.glb` pair (`cay_neu_festival_pole.glb` + `dao_bell_drum_courtyard.glb`)** preserving `UpperWhipArcPivot`, `CosmicSunMoonHoopPivot`, `BronzeBellPivot_0..2`, `BrassCymbalPivot_0..1`, `COLOR_0.g` wind-swaying 5-color ribbons/scrolls, 12-ray cowhide drumhead atlas UVs, and `ShamanStandSocket`.

##### 13. `La Cà Quán` Cantilevered Riverside Café & `Na Hang Camping` Linen Glamping Circle
- **Scores:** Unity `8.5 / 10` | Three.js `8.9 / 10`
- **Ghibli Simulation Storytelling Role:** Modern Na Hang eco-tourism social hubs (`la_ca_quan_cafe` & `na_hang_camping` town-hall meadow) where villagers and travelers gather under warm catenary festoon lights beside the `42.0m` Sông Gâm river.
- **Strengths & Polish Notes:**
  - *Unity* nails `-6.8m` river pilings, warm sandstone-linen (`#cbb58b`) bell tents with bamboo entry pergolas, and 4 octagonal café parasols, but omits `'LA CÀ QUÁN'` & `'NA HANG CAMPING'` sign lettering, the bamboo pergola entry arch, riverside pier steps, and uses box festoon bulbs (while *Three.js* uses cooler `#f2ecdc` tent canvas and a placeholder cone on the café deck).
- **Middle-Format Verdict:** **Tier 1 `.glb` (`la_ca_quan_cafe.glb`, `na_hang_camping_glamping.glb`)** combining `-6.8m` river pilings, `#cbb58b` sandstone-linen bell tents (`COLOR_0.b = 0.75` nocturnal canvas SSS), bamboo pergola gate + lettered signs, spherical festoon bulbs (`COLOR_0.a = 0.92`), campfire ember core (`COLOR_0.a = 0.98`), riverside pier steps, and `PatronSeatSocket_0..11` / `CamperSeatSocket_0..5`.

---

#### Section C — Characters, Rivercraft, Botanical Prototypes & Living Ecology (`@audit-life-ecology`)

##### 14. Ghibli Villagers & 6 Master Craft Artisans (28-Bone LBS Rig, Miyazaki Portraits & 7D Attire)
- **Scores:** Unity `7.4 / 10` *(v2 close-up: `6.6`; Wave-3 `#63` neck/bangs/gaze/lantern polish $\rightarrow$ `8.5`)* | Three.js `9.2 / 10`
- **Ghibli Simulation Storytelling Role:** Embodies Free Guy's autonomous Reverie personas (`Kỹ sư Minh`, Tày brocade weavers, Dao blacksmiths, distillers, tea masters, boatmen) with expressive eye gaze, slope-conforming foot IK, social conversation gestures, evening patrol lanterns, and 10 craft choreographies.
- **Strengths & Polish Notes:**
  - *Three.js (`character_studio/*`)* features Miyazaki age canons (`5.2` to `6.8` heads), C² Fritsch-Carlson Hermite lathe limbs with welded normals, crescent blinking `eyelidL/R`, dual catchlights, opposable thumb + 4-finger hands, heel-toe shoes flush at `y = 0.000m`, and 4 woven Tày/Dao textile textures.
  - *Unity (`VillagerAnimatorDriver.cs`)* runs zero-GC two-foot slope IK, Burst `SpringBoneStepJob`, and zero-clone `MaterialPropertyBlock` 7D tinting (keeping `EyeL/EyeR` untinted). In v2 close-ups (`unity_v2_closeup_3_artisan_brocade.png`), separate per-bone capsules exposed wooden-mannequin ball seams at waist/shoulder/elbow/thigh, a tall `0.08m` neck offset, stiff cylinder scarf/sash rods, plain box lapels, and missing evening patrol lanterns *(Wave-3 `#63` resolved the neck proportion `0.036m`, fuller 5-lock Ghibli bangs, clamped `±32°` gaze, and added `EveningPatrolLanternPivot`)*. Neither engine yet uses continuous linear-blend skinning (`LBS`) across shoulder/hip/knee bends.
- **Middle-Format Verdict:** **Tier 1 Skinned `.glb` (`character_ghibli_villager_base.glb` + modular `headgear_*.glb` & `prop_*.glb` kit)** — a single continuous **Linear-Blend Skinned (`JOINTS_0`, `WEIGHTS_0`)** watertight mesh across the canonical **28-bone + 6-socket hierarchy** with 7 material tint slots (`Skin`, `PrimaryCloth`, `AccentCloth`, `Trousers`, `Shoes`, `Hair`, `EyeUntinted`) + `KazuoOgaPaletteAtlas.png` brocade/indigo weave UVs and a shared `prop_night_lantern.glb` (`COLOR_0.a = 0.95`).

##### 15. Floating Aquaculture Villages (`Làng Chài` & `Bè Cá`), `Hào Nam` Tourist Pier & `Điểm Câu Cá` Angling Jetty
- **Scores:** Unity `7.9 / 10` | Three.js `9.0 / 10`
- **Ghibli Simulation Storytelling Role:** Anchors life on the `92.0m` emerald reservoir (`lang_chai_floating_village`, `be_ca_fish_cages`, `hao_nam_pier`, `diem_cau_ca_fishing_spot`) — floating timber houses, submerged `Cá Lăng` net cages, winch A-frames, and eco-tourist boat departures.
- **Strengths & Polish Notes:**
  - *Both Engines* craft charming blue HDPE barrel pontoons, `-3.0m` submerged olive aquaculture net cages visible through Beer-Lambert water refraction, 4-legged timber A-frame winches, lathe `nơm cá` bamboo traps, orange lifebuoys, and rubber tire fenders.
  - *Remaining Unity Flaws:* `FreeGuyRegionImporter.cs` reuses `FloatingVillageA_Mesh` for `hao_nam_pier` (spawning a 3rd fish-cage raft instead of Three.js's `-6m` concrete shore slipway, stone wing-walls, shore ticket pavilion, hinged gangway & 16m landing pontoon!), and spawns a generic cylinder pavilion at `diem_cau_ca_fishing_spot` with no bamboo angling boardwalk/jetty.
- **Middle-Format Verdict:** **Tier 1 `.glb` (`floating_village_restaurant.glb`, `floating_fish_cage_grid.glb`, `hao_nam_tourist_pier.glb`, `diem_cau_ca_angling_pier.glb`)** seated at `y = 0.000m` waterline (`seating_mode: reservoir_water` -> `92.0m`) or `-6.0m` slipway skirt, with `GangplankHinge` and `WinchDrumPivot` child nodes.

##### 16. Na Hang Tour Cruisers, `Mui Thuyền` Wooden Sampans & Articulated Mountain Scooters
- **Scores:** Unity `7.8 / 10` | Three.js `9.1 / 10`
- **Ghibli Simulation Storytelling Role:** Kinetic corridor vehicles carrying travelers across reservoir coves (`DU LỊCH NA HANG` cruisers), fishermen along Sông Gâm (`mui thuyền` sampans), and commuters across Cầu Sông Gâm (`QL279` scooters).
- **Strengths & Polish Notes:**
  - *Both Engines* build sleek 18m lofted tour cruisers with teal/terracotta sheer trim, canopy curtains, and wavy VN flags; *Three.js* adds arched-mat `wooden_sampan` boats and articulated scooters.
  - *Remaining Unity Flaws:* Baked opaque white wake quads on `NaHangTourCruiser_Mesh` trail behind stationary moored cruisers at piers; `wooden_sampan` is absent; `BuildScooterWithRiderMesh` merges a blocky static rider with X-offset (`-0.07m`) non-spinning wheels.
- **Middle-Format Verdict:** **Tier 1 Articulated `.glb` (`boat_hao_nam_cruiser.glb`, `boat_wooden_sampan.glb`, `vehicle_mountain_scooter.glb` with `WheelFront`, `WheelRear`, `SteeringFork`, `RiderSeatSocket`)** — strictly **zero baked wake geometry in `.glb`**, pairing instead with **Tier 3 speed-modulated shader wakes**.

##### 17. `Cọn Nước` Giant Bamboo Irrigation Waterwheels & Shoreward `Máng Nước` Aqueducts
- **Scores:** Unity `8.1 / 10` *(v2 shot: `6.8`; Wave-3 `#58` pile fix $\rightarrow$ `8.5`)* | Three.js `9.1 / 10`
- **Ghibli Simulation Storytelling Role:** Iconic Tày valley kinetic sculpture (`tay_homestead_south_1` & Sông Gâm banks) lifting `42.0m` river current in diagonal `ống bương` bamboo tubes to irrigate orchard/rice terraces via split-bamboo aqueducts.
- **Strengths & Polish Notes:**
  - *Three.js* models 80 crossed split-bamboo radial spokes, 20 woven paddles, 20 `38°` `ống bương` tubes, mossy boulder log cribs, swaying lantern, and 36 zero-GC animated water-droplet arcs + flowing flume stream coupled to `riverWheelSpeedFactor`.
  - *Unity* builds a 6.8m 20-spoke wheel + 2-stage shoreward aqueduct; v2 capture (`closeup_5`) showed floating grey stone flume footing blocks (fixed in Wave-3 `#58` via `-9.5m` timber X-bent pilings, though shoreward-angled bank struts look even more natural), and its top water pour is a static frozen quad.
- **Middle-Format Verdict:** **Tier 1 Articulated `.glb` (`tay_waterwheel_con_nuoc.glb`)** with `RiverCribAndAFrameTrestle` + shoreward-raked `HeaderTroughAndShoreFlume` (`-9.5m` bank/bed skirts) + child `WaterwheelRotor` at `(0, 3.4, 0)` + `ApexLanternPivot`, paired with **Tier 3 GPU water-pour droplets & UV-scrolling jade flume stream**.

##### 18. Canopy Trees, Bamboo Groves, Banana Palms, Ferns, Feathery Meadow Grass & 3D Wildflowers
- **Scores:** Unity `8.9 / 10` *(Wave-3 `#61` 11-blade grass $\rightarrow$ `9.2`)* | Three.js `8.8 / 10`
- **Ghibli Simulation Storytelling Role:** Blankets 85% of screen pixels in Kazuo Oga poster-color botanical warmth — sunlit `#b8dc56` broadleaf crowns (`Chò chỉ`, `Sau sau`, `Hoa Ban`), cool `#2a6e6d` viridian undersides, rippling meadows, and daisy/buttercup/lavender clearings.
- **Strengths & Polish Notes:**
  - *Both Engines* bake **75% radial + 25% `+Y` crown-normal transfer**, root-flared trunks (`-0.8m`), backlit chartreuse SSS, segmented bamboo culms, banana palms (Unity adds burgundy `bắp chuối` buds!), and riverbank ferns.
  - *Unity* leads with ~2,440 GPU-instanced 3D 5-petal `WildflowerCluster_Mesh` blossoms (and Wave-3 `#61` upgraded 1-triangle grass wedges into 11-blade 3-segment `FeatheryGhibliGrass_Mesh`), but reuses 1 coarse (`rings:5, sectors:9`) broadleaf seed across 3,350 trees and lacks character-proximity grass parting. *Three.js* has smooth 4-segment ribbon grass + `uInteractorPos` character parting, but lacks 3D multi-petal wildflower clusters.
- **Middle-Format Verdict:** **Hybrid Tier 1 `.glb` Prototype Kit** (8 small crown-normal-baked prototypes: `foliage_broadleaf_wide.glb`, `foliage_broadleaf_tall.glb`, `foliage_hoa_ban.glb`, `foliage_bamboo_clump.glb`, `foliage_banana_palm.glb`, `foliage_riverbank_fern.glb`, `foliage_ribbon_grass_tuft.glb`, `foliage_wildflower_cluster.glb`) scattered via **Tier 2 `scatter_density.png` + Tier 3 `Halton(2,3)` chunked GPU instancing, wind & character-parting shaders**.

##### 19. Stratified Mossy Karst Limestone Cliff Outcrops, Talus Wedges & Shoreline Boulders
- **Scores:** Unity `6.6 / 10` *(Wave-3 `#58` `-4.85m` skirt $\rightarrow$ `7.4`)* | Three.js `8.5 / 10`
- **Ghibli Simulation Storytelling Role:** Defines Tuyên Quang / Na Hang's signature stepped limestone gorge geology, mossy emerald shoreline coves, and weathered cliff shelves.
- **Strengths & Polish Notes:**
  - *Three.js* quantizes stepped horizontal bedding cleavage planes (`cliff_outcrop` & `talus_wedge`), yaw-aligned to terrain slope contours (`atan2(-n.z, n.x)`) and tucked `-n.xz * 0.65 * scale` into steep gorge walls.
  - *Unity* (`floating_village_cove.png` & `riverside_bridge_cafe.png`) uses a smooth `rings:5, sectors:10` dome capped by a separate foliage puff ("grey pebble wearing a green beret") with random `0..360°` yaw and zero `-n.xz` cliff tucking (Wave-3 `#58` fixed slope undercut gaps by extending skirts to `-4.85m`).
- **Middle-Format Verdict:** **Tier 1 `.glb` Prototypes** (`karst_cliff_stratum_shelf.glb`, `karst_angular_talus_cluster.glb`, `karst_mossy_shore_boulder.glb` with angular beveled cleavage planes & `-4.85m` battered skirts) + **Tier 3 contour-aligned (`atan2(-n.z, n.x)`) & cliff-tucked GPU instancing**.

##### 20. Highland/River Fauna (`Trâu`, Egrets, Swallows, `Papilio` Butterflies, `Cá Lăng` Carp) & Ambient Magic (Spirit Fireflies & Cumulus Clouds)
- **Scores:** Unity `7.6 / 10` *(Fireflies `9.4`, Cove Fish `8.6`, Mammals `6.2`)* | Three.js `9.3 / 10`
- **Ghibli Simulation Storytelling Role:** Breathes autonomous ecological life into meadows, coves, and night skies — grazing water buffalo with symbiotic cattle egrets, thermal-soaring white egrets, turquoise swallowtail butterflies, shallow-cove fish schools, dusk spirit fireflies, and towering Kazuo Oga cumulonimbus horizons.
- **Strengths & Polish Notes:**
  - *3D Mammals & Birds:* Three.js animates 4-joint ungulate buffalo legs, breathing spines, cud-chewing jaws, mother–calf pairs, perched egrets, `Chó Bắc Hà` dogs, `Voọc Mũi Hếch` Tonkin snub-nosed monkeys, 3-joint S-neck wading egrets, passerine swallows, and `Papilio paris` butterfly swarms. Unity builds a rigid 4-cylinder-leg sliding buffalo statue and **rescales/retints that horned buffalo mesh for deer, horses, goats & monkeys**, shrinks the long-necked egret for songbirds, and omits butterflies.
  - *Underwater Carp, Spirit Fireflies & Cumulus Clouds:* Unity's `GhibliWaterBeerLambert.shader` (`EvaluateSingleFishBody`) renders delightful **zero-draw-call procedural S-curve swimming fish pairs** in shallow coves, and Unity's 320 camera-facing quad **Spirit Fireflies** (`GhibliFoliageInstanced.shader` `_IsFirefly=1`) with 3D Lissajous drift & HDR bloom (`9.4/10`) outperform Three.js `THREE.Points` (avoiding WebGPU's `1px` point-size clamp). Three.js's brush-feathered `512×256` gouache cloud cards (`9.1/10`) avoid the hard geometric sphere-intersection edges seen on Unity's 3D `rings:6, sectors:10` cloud puffs (`8.0/10`).
- **Middle-Format Verdict:** **Strict Tier 1 vs Tier 3 Split** — author 7 lightweight skinned/hinged **Tier 1 `.glb` fauna rigs** (`fauna_water_buffalo.glb` w/ `EgretPerchSocket`, `fauna_bac_ha_dog.glb`, `fauna_tonkin_monkey.glb`, `fauna_white_egret.glb`, `fauna_river_swallow.glb`, `fauna_stream_duck.glb`, `fauna_papilio_butterfly.glb` + optional hero `fauna_golden_carp.glb`), while keeping **Spirit Fireflies, Shallow-Cove Beer-Lambert Fish Silhouettes, and Brush-Feathered Cumulus Clouds 100% Tier 3 Engine-Native Shaders**.

---

## Part 2 — Should Three.js & Unity Share Assets via a Middle File Format?

### 2.1 Why Naive Single-Format Approaches Fail (and Why Hybrid 3-Tier Wins)

| Candidate Architecture | Fatal Failure Mode in a Dual-Engine Studio Ghibli Simulation |
|---|---|
| **Option A: Export Entire `1440×1120m` Scene as One Giant `.glb` / `FBX` / `USD`** | Breaks GPU terrain splatting, explodes WebGL download/VRAM (`>150 MB` if 20k foliage instances are baked), destroys `WorldHeightSampler` / FastAPI nav-graph height parity, and forces standard glTF PBR (`MeshStandardMaterial` / `URP Lit`) that turns Kazuo Oga gouache into plastic. |
| **Option B: Duplicate All Procedural Geometry Builders in TypeScript + C#** *(Current State)* | Requires ~15,500 lines of hand-maintained math across two languages; causes chronic visual drift (blank Unity signboards, `CarvePowerhouseCutawayAperture` triangle-carving seams, center-post camera blocks, rigid mannequin seams, horned-buffalo-as-monkey proxies). |
| **Option C (Verdict): Hybrid 3-Tier `glTF 2.0 (.glb)` Kit + Declarative GIS Bundle + Native Gouache Shaders** | **Zero duplication, zero Git binary bloat, zero plastic PBR, 100% coordinate/nav parity.** Discrete & articulated assets are authored once as compact `.glb` files on S3/CDN (`~1.8–3.2 MB` meshopt-compressed total), placed onto identical `world_vectors.json` anchors, and bound at load time to engine-native Kazuo Oga gouache & instanced foliage shaders. |

```mermaid
flowchart TD
    subgraph Authoring["Single Source of Truth (Offline / CI Build)"]
        SPEC["regions/na_hang/region_spec.yaml + EO STAC/OSM"] --> GIS["tools/gis_to_unity/compile_region.py"]
        DCC["Blender .blend Sources + tools/dcc_blender/generate_clean_glb_kit.py"] --> GLBKIT["Tier 1: S3/CDN Shared glTF 2.0 (.glb) Kit + 1024px KazuoOgaPaletteAtlas.png"]
        GIS --> BUNDLE["Tier 2: Declarative Region Bundle (world_vectors.json + .raw + .png maps)"]
    end

    subgraph RuntimeEngines["Dual Runtime Engines + Simulation Backend"]
        BUNDLE --> PY["FastAPI v2 Simulation (spatial_world.py)"]
        BUNDLE --> THREE["Three.js WebGL2/WebGPU (WorldAssembly.ts)"]
        BUNDLE --> UNITY["Unity 6 LTS URP (FreeGuyRegionImporter / glTFast)"]

        GLBKIT -->|"GLTFLoader + MeshoptDecoder"| THREESWAP["Shader Swap: GhibliMaterials.ts (enforceGhibliGouacheMaterial)"]
        GLBKIT -->|"glTFast / Addressables"| UNITYSWAP["Shader Swap: FreeGuy/GhibliGouacheLit & GhibliFoliageInstanced"]

        THREESWAP --> THREE
        UNITYSWAP --> UNITY

        T3_THREE["Tier 3 (Three.js GLSL): Beer-Lambert Water, Sky, Halton Grass/Fireflies"] --> THREE
        T3_UNITY["Tier 3 (Unity HLSL URP): GhibliWaterBeerLambert, SkyDome, InstancedBiomeRenderer"] --> UNITY
    end
```

---

### 2.2 Tier 1 — Shared `glTF 2.0 (.glb)` Asset Kit + `KazuoOgaPaletteAtlas.png` (S3/CDN-Ready, Zero Git Binary Bloat)

#### A. Coordinate System, Units, Winding & Grounding Skirt Contract
glTF 2.0 mandates a **right-handed, `+Y Up`, `+Z Forward`, `-X Left` (`+X Right`) metric coordinate system** (`1.0 unit = 1.0 meter`, counter-clockwise `CCW` front-facing triangle winding).

1. **Local Asset Space (`.glb` Authoring Law):**
   - **Up Axis:** `+Y` (`1.0 = 1.0m`).
   - **Forward / Courtyard-Front / Bow Axis:** `+Z` (character eyes, building front verandas/signboards, boat bows, and scooter headlights face `+Z` in glTF local space).
   - **Datum (`y = 0.000m`) & Integral Grounding Skirts:**
     - **Humanoid & Fauna Rigs:** Shoe soles / hooves sit flush at `y = 0.000m` (`±0.0005m` tolerance; zero floating ankles or buried toes).
     - **Buoyant Watercraft & Floating Rafts (`seating_mode: reservoir_water | tailrace_water`):** Calm-water displacement waterline sits at `y = 0.000m`; submerged pontoons/aquaculture net cages extend down to `-0.8m .. -3.2m`.
     - **Foliage Prototypes:** Trunk root flare originates at `y = 0.000m` with a tapered subterranean root skirt down to `y = -0.80m` so `35°` karst slopes never expose floating tree bases.
     - **Vernacular Buildings, Piers, Pylons & Landmarks (`seating_mode: terrain`):** Walkable threshold / plinth base sits at `y = 0.000m` (`+0.48m` grass-safe stone terrace top on highland workshops), while **integral battered stone foundations or ironwood/concrete pilings plunge below `y = 0.000m`** (`-3.6m` pavilions, `-4.85m` karst boulders, `-5.8m` *Nhà Sàn* stilts, `-6.8m` `La Cà Quán` river pilings, `-9.5m` `Cọn Nước` X-bents, `-10.0m` Sông Gâm bridge piles, `-14.0m` EVN Powerhouse substructure).
2. **Automatic Cross-Engine Handedness Conversion (`RH` $\leftrightarrow$ `LH`):**
   - **Three.js (`GLTFLoader`):** Right-handed (`+X East`, `+Y Up`, `+Z South`). Loads `.glb` vertices directly with zero axis flip. World placement reads `world_vectors.json` (stored in Unity LH `+X East, +Z North`) via the exact involution in `tools/gis_to_unity/projection.py`:
     $$x_{\text{three}} = x_{\text{unity}}, \qquad z_{\text{three}} = -z_{\text{unity}}, \qquad \psi_{\text{three}} = \operatorname{wrap}_{\pi}(\pi - \psi_{\text{unity}})$$
   - **Unity 6 URP (`com.unity.cloud.gltfast` / Scripted Importer):** Left-handed (`+X East`, `+Y Up`, `+Z North`). On `.glb` load, `glTFast` automatically negates vertex/node `Z` (`(x, y, z) -> (x, y, -z)`), mirrors quaternions `(-qx, -qy, qz, qw)`, and flips triangle index winding `(i0, i1, i2) -> (i0, i2, i1)` so outward normals and `Cull Back` remain 100% intact, placing the asset directly at `(anchor.x, anchor.y, anchor.z)` with `Quaternion.Euler(0f, anchor.yaw_rad * Mathf.Rad2Deg, 0f)`.
   - **Asymmetry Guard for Lettered Signboards:** Because `glTFast` reflects local mesh X or Z depending on root import convention (` glTF +Z Forward` mapped to `Unity -Z` unless rotated `180°` around `+Y`, whereas `glTFast` reflects X `(-x, y, z)` so `+Z` stays `+Z`), **all asymmetric Vietnamese signboard UVs and asymmetric workshops (`tay_watermill_forge.glb`, `evn_powerhouse_342mw.glb`) MUST use `glTF` standard right-handed UVs (`(0,0) = upper-left` per glTF 2.0 spec §3.7.2.1)** and verify via automated golden test that `glTFast` uses standard Z-axis reflection + `180°` root yaw alignment (never horizontal mirror-flipping text!).

#### B. `TEXCOORD_0` & Upgraded `KazuoOgaPaletteAtlas.png` (`1024×1024` RGBA8, 8×8 Grid)
Currently `tools/dcc_blender/generate_clean_glb_kit.py` generates a `512×512` `4×4` solid gouache swatch atlas, which forces Unity buildings to have blank signboards and plain untextured bamboo walls. Upgrading `KazuoOgaPaletteAtlas.png` to **`1024×1024` RGBA8 (`8×8` cells of `128×128px` with `8px` dilated mip-safe gutters, `< 420 KB` PNG / `< 180 KB` KTX2/ASTC)** preserves 100% backward compatibility while adding authentic Tày–Dao craft weaves and Vietnamese fascias:

| Atlas Rows (`8 cols/row`) | Cell Contents (`128×128px` Gouache Paper-Grain Tiles & Decals) | Primary `.glb` Consumers |
|---|---|---|
| **Rows `0–1`** *(16 Legacy Swatches)* | `spring_meadow` (`#8bc44a`), `golden_chartreuse` (`#a6cf52`), `deep_viridian` (`#348552`), `backlit_foliage` (`#b9e35b`), `weathered_concrete` (`#d8d0be`), `karst_limestone` (`#8e938d`), `dark_teak_timber` (`#5e412c`), `warm_bamboo` (`#c7a263`), `palm_thatch` (`#b89655`), `terracotta_roof` (`#b85c3e`), `industrial_ochre` (`#d9922e`), `oxide_steel` (`#4d5d6b`), `tay_indigo_cloth` (`#293b63`), `dao_crimson_trim` (`#b83232`), `warm_skin_tone` (`#eac09e`), `lantern_amber` (`#ffb65c`) | All 38 `.glb` assets (base gouache pigments) |
| **Rows `2–3`** *(Extended Palette)* | `sandstone_linen` (`#cbb58b`), `evn_stator_blue` (`#24588a`), `copper_winding` (`#b86835`), `forged_charcoal_iron` (`#2c3034`), `scenic_bridge_teal` (`#2f7a78`), `hdpe_pontoon_blue` (`#2668a8`), `river_moss_collar` (`#446b3c`), `terrazzo_cream_check` (`#dfd8c6`) + 8 secondary trim/flora swatches | Powerhouse, Bridge, Camping tents, Floating rafts, Villager attire |
| **Rows `4–5`** *(Tày–Dao Craft Weaves)* | `phen_nua_herringbone` (split-bamboo wall), `nong_tre_radial` (winnowing tray), `chieu_coi_checker` (sedge mat w/ madder trim), `tay_dao_brocade_star` (8-pointed star tapestry), `palm_thatch_fronds` (`mái cọ`), `yin_yang_terracotta` (`ngói âm dương`), `log_endgrain_rings` (`gỗ nghiến`), `dao_sun_drumhead` (12-ray cowhide) + `coursed_quarry_riprap`, `silver_lichen_bark`, `hex_honeycomb`, `woven_rattan_gui` | *Nhà Sàn*, Brocade Loom, Watermill, Tea Apiary, Dao Drum, Villager tunics |
| **Rows `6–7`** *(Wide Signboard & Plaque Decals)* | Hand-painted Kazuo Oga gouache Vietnamese calligraphy plaques (`2×1` / `4×1` merged spans): `'NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG'`, `'CƯA NƯỚC & LÒ RÈN BẢN TÀY'`, `'RƯỢU NGÔ MEN LÁ NA HANG'`, `'CHÈ SHAN TUYẾT CỔ THỤ'`, `'LA CÀ QUÁN'`, `'NA HANG CAMPING'`, `'DU LỊCH NA HANG'`, `'RƯỢU MEN LÁ'` red-jar diamond label | Powerhouse, Watermill, Distillery, Tea Roaster, Café, Camping, Cruisers |

> [!NOTE]
> **glTF vs Unity UV V-Axis Convention:** Per glTF 2.0 specification, `TEXCOORD_0` origin `(0, 0)` is the **top-left** pixel of `KazuoOgaPaletteAtlas.png`. `glTFast` and `GLTFLoader` (`tex.flipY = false`) both obey top-left `(0, 0)` natively. (Note: `generate_clean_glb_kit.py` line 52 previously flipped V assuming manual Unity `Texture2D` import without `glTFast`; v2 standardizes on strict glTF top-left `(0, 0)` across all `.glb` exporters.)

#### C. Unified `COLOR_0` & `TEXCOORD_1` Vertex Attribute Schema
Currently, vertex color semantics differ slightly across `generate_clean_glb_kit.py`, `GhibliGouacheLit.shader`, and `GhibliFoliageInstanced.shader`. Tier 1 v2 unifies **every `.glb` primitive** onto one unambiguous vertex attribute contract (`POSITION`, `NORMAL`, `TEXCOORD_0`, `TEXCOORD_1`, `COLOR_0`, plus `JOINTS_0`/`WEIGHTS_0` on skinned rigs):

| Attribute | glTF Accessor | Channel / Semantic | Exact Cross-Engine Shader Meaning (`Three.js` & `Unity 6 URP`) |
|---|---|---|---|
| `POSITION` | `VEC3` (`FLOAT`) | `(x, y, z)` meters | Right-handed `+Y Up, +Z Forward` local meters with integral grounding skirts (`y < 0`). |
| `NORMAL` | `VEC3` (`FLOAT`) | `(nx, ny, nz)` unit | **Foliage puffs:** pre-baked `normalize(lerp(radialFromCrown, +Y, 0.25))`; **Characters/Fauna/Hulls:** C² spatial-hash welded smooth normals; **Karst/Timber:** crisp beveled face normals. |
| `TEXCOORD_0` | `VEC2` (`FLOAT`) | `(u, v)` `[0..1]` | Sample coordinates into `KazuoOgaPaletteAtlas.png` (`flipY = false`, `sRGB` color space). |
| `COLOR_0.r` | `VEC4` (`NORM_U8` or `FLOAT`) | **`bakedAO`** `[0.12..1.0]` | Static ambient/contact occlusion (`1.0` = exposed crown/wall, `0.38` = interior leaf crown / under-eave / timber mortise crevice / shoe welt). Never `0.0` so shadows stay luminous! |
| `COLOR_0.g` | — | **`windWeight`** `[0.0..1.0]` | Coherent traveling wind sway & flutter mask (`0.0` = rigid stone/bark/hull; `0.0 -> 1.0` quadratic cantilever weight on leaf tips, grass blades, `Cây Nêu` ribbons, `Thổ Cẩm` banners, boat flags, or axial carp spine undulation). |
| `COLOR_0.b` | — | **`subsurfaceWeight`** `[0.0..1.0]` | Backlit warm solar translucency (`0.0` = opaque wood/concrete; `0.75` = nocturnal campfire glow through `#cbb58b` linen tents; `0.80` = wildflower golden stamen; `0.90..1.0` = Kazuo Oga `#c2eb63` backlit chartreuse leaf SSS / wildflower corolla petals). |
| `COLOR_0.a` | — | **`nightGlow`** `[0.0..1.0]` | Diurnal/nocturnal emissive mask: `0.0` = non-emissive opaque; `0.55..0.88` = glass casement/powerhouse windows (cool sky-slate reflection by day, warm `#ffbe53` Miyazaki hearthlight at dusk/night); `0.92..1.0` = 24h pilot lanterns, hearth/campfire embers, and red-hot forge billets feeding HDR Bloom! |
| `TEXCOORD_1` | `VEC2` (`FLOAT`) | `(windPhase, craftMatId)` | `x`: per-branch/banner phase hash `[0..1]` (freeing `COLOR_0.a` exclusively for `nightGlow`!); `y`: craft material surface hint (`0.00` = standard matte gouache `roughness >= 0.74, metalness <= 0.08`; `0.25` = wet mill flume `roughness >= 0.30`; `0.50` = forged charcoal iron / cast bronze `roughness >= 0.52, metalness <= 0.22`; `0.75` = low `<3.2m` frond/grass character-parting mask). |

#### D. Mandatory Engine-Native Shader Swap on Load (Never Plastic glTF PBR!)
Every `.glb` file embeds a fallback `pbrMetallicRoughness` material (`baseColorTexture = KazuoOgaPaletteAtlas.png`, `metallicFactor = 0.02`, `roughnessFactor = 0.84`) **solely so external previewers (`Blender`, `gltf.report`, macOS QuickLook) inspect cleanly**. At runtime/import in Free Guy, **glTF PBR shaders are 100% discarded and replaced by engine-native Kazuo Oga gouache shaders**:

1. **Three.js Load-Time Material Swap (`frontend/src/world3d_nahang/GhibliMaterials.ts`):**
   - After `GLTFLoader.loadAsync(url)` resolves, a shared `bindLoadedGlbToGhibliPipeline(gltf, sharedUniforms)` pass traverses every `THREE.Mesh` / `THREE.SkinnedMesh`:
     - **Architecture, Workshops, Vehicles, Characters & Fauna:** Replaces `mesh.material` with `createGhibliGouacheMaterial({ map: sharedPaletteAtlas, vertexColors: false, sharedUniforms })` (or `enforceGhibliGouacheMaterial`), reading `COLOR_0` `(AO, windWeight, subsurfaceWeight, nightGlow)` and `TEXCOORD_1` `(windPhase, craftMatId)`. Enforces `roughness >= 0.74`, `metalness <= 0.08` (except `craftMatId` `0.25`/`0.50`), `fog: false`, procedural `uNoiseLut` dry-brush canvas grain, peach-apricot halftone terminator, cobalt-cerulean (`#3d6db2`) / viridian-teal (`#2b7076`) shadow lift, and `applyGhibliAerialPerspective` (`valleyMist` + warm solar `mieScatter`).
     - **Foliage & Karst Prototypes:** Extracts prototype `BufferGeometry` directly into `THREE.InstancedMesh` bound to `ForestsAndMeadows.ts`'s normal-transferred Kazuo Oga canopy/grass shader (`GHIBLI_WIND_GLSL` + `uInteractorPos` parting).
2. **Unity 6 URP Material Swap (`IGltfMaterialGenerator` / `FreeGuyGlbPostprocessor`):**
   - Custom `GhibliGltfMaterialGenerator : MaterialGenerator` in `glTFast` (and Editor `AssetPostprocessor` for pre-bundled assets) maps glTF material names to pre-compiled URP asset materials (ensuring zero WebGL shader stripping):
     - `KazuoOgaGouacheMat` $\rightarrow$ **`FreeGuy/GhibliGouacheLit`** (`_UseVertexColorAlbedo = 0.0`, `_BaseMap = KazuoOgaPaletteAtlas`, `enableInstancing = true`), evaluating `EvaluateGhibliGouacheLighting`, `ApplyGhibliCloseUpArchMicroDetail` (`< 25m` wood fiber & masonry courses), nocturnal window/ember HDR bloom, and `ApplyGhibliAerialPerspective`.
     - `KazuoOgaFoliageMat` $\rightarrow$ **`FreeGuy/GhibliFoliageInstanced`** (`enableInstancing = true`), evaluating `ApplyGhibliCoherentFoliageWind`, crown-top `#b8dc56` / belly `#2a6e6d` gouache shading, and backlit chartreuse SSS.
     - `CharSlot_{Skin|PrimaryCloth|AccentCloth|Trousers|Shoes|Hair|EyeUntinted}` $\rightarrow$ **`FreeGuy/GhibliGouacheLit`** driven per-villager via **palette-atlas UV cell indexing (`TEXCOORD_0` into `KazuoOgaPaletteAtlas.png`) or cached shared `Material` instances (`SetPropertyBlock(null)`, NEVER `MaterialPropertyBlock` — any non-null `MaterialPropertyBlock` breaks Unity's URP SRP Batcher!)**, keeping `EyeUntinted` at pure `(1, 1, 1)` so dual white catchlights stay razor-crisp.

#### E. Canonical Node Hierarchy, `[C]` Cutaway Hinges, Rotor Pivots & 28-Bone Humanoid Contract
To let C# (`TayWatermillForgeSynthesizer.cs`, `DynamicSceneryAnimator.cs`, `VillagerAnimatorDriver.cs`) and TypeScript (`PowerhouseAndGrid.ts`, `TayWatermillAndForge.ts`, `AgentAvatar3D.ts`) animate `.glb` instances with **zero mesh modification**, Tier 1 standardizes node naming conventions:

- **Interactive `[C]` Cutaway Child Nodes (`Cutaway_*`):**
  - `Cutaway_RoofHatchPivot` / `Cutaway_RoofFrontFlap`: Hinged along exact roof ridge axes (`localRotation.x` opens `0° -> -78°` smoothly on `[C]` toggle).
  - `Cutaway_LowerFrontShutter` / `Cutaway_ShutterWest` / `Cutaway_ShutterEast`: Wall inspection shutters.
  - `Cutaway_FrontPostsFade`: Structural front columns that smoothly alpha-fade/hide during close-up cutaway inspection so internal gear trains remain 100% unobstructed.
- **Articulated Mechanical & Hydraulic Pivots:**
  - `evn_powerhouse_342mw.glb`: `FrancisRotor_0..2` (spin around `+Y`), `IndoorBridgeCrane340T` $\rightarrow$ `CrabTrolley` $\rightarrow$ `HookBlock`, `TakeoffSocket_U{1..3}_P{0..2}`.
  - `spillway_headworks_4bay.glb`: `RadialGate_0..3` (origin placed at exact Tainter gate trunnion bearing pin axis).
  - `tay_watermill_forge.glb`: `SluiceGateLeaf`, `SluiceHandwheel`, `MillWheelRotor`, `MainDriveShaft`, `SawPinionCountershaft`, `SawZCrankWheel`, `SawPitmanRod`, `SawFrameSash`, `SawRatchetWheel`, `SawFeedPawl`, `SawLogCarriage`, `BellowsSubShaft`, `BellowsLeftLeaf`/`RightLeaf`, `ForgeCamShaft`, `TripHammerHelve`.
  - `tay_waterwheel_con_nuoc.glb`: `WaterwheelRotor` at `(0, 3.4, 0)`, `ApexLanternPivot`.
  - `pylon_220kv_double_circuit.glb`: Empty socket nodes `InsulatorSocket_L0..2`, `InsulatorSocket_R0..2`, `EarthPeakSocket`.
- **Canonical 28-Bone + 6-Socket Ghibli Humanoid Rig (`character_ghibli_villager_base.glb`):**
  - **22 Core Humanoid Bones** (Unity Mecanim Humanoid & Three.js `Skeleton` compatible): `Hips`, `Spine`, `Chest`, `Neck`, `Head`, `Jaw`, `EyeL`, `EyeR`, `LeftShoulder`, `LeftUpperArm`, `LeftLowerArm`, `LeftHand`, `RightShoulder`, `RightUpperArm`, `RightLowerArm`, `RightHand`, `LeftUpperLeg`, `LeftLowerLeg`, `LeftFoot`, `LeftToes`, `RightUpperLeg`, `RightLowerLeg`, `RightFoot`, `RightToes` (plus morph targets or child crescents `EyelidL`, `EyelidR` for soft blinks).
  - **6 Secondary Cloth / Spring-Bone Chains:** `TunicHemFront`, `TunicHemBack`, `HeadscarfTail_0` $\rightarrow$ `HeadscarfTail_1`, `SashTail_0` $\rightarrow$ `SashTail_1` (driven by Unity Burst `SpringBoneStepJob` and Three.js Verlet cloth spring solver).
  - **6 Standardized Attachment Sockets:** `HeadHatSocket` (`headgear_non_la.glb`, `headgear_dao_turban.glb`, `headgear_dao_crown.glb`, `headgear_tay_indigo_scarf.glb`, `headgear_hard_hat.glb`), `FaceGlassesSocket`, `LeftHandPropSocket`, `RightHandPropSocket` (`prop_dan_tinh.glb`, `prop_forge_tongs_billet.glb`, `prop_loom_shuttle.glb`, `prop_bamboo_fishing_rod.glb`, `prop_night_lantern.glb`), `BackPackSocket` (`prop_gui_tea_basket.glb`), `AttireOrnamentSocket`.

#### F. Complete Tier 1 Shared `.glb` Asset Kit Manifest (`38` Modular Assets, `~2.4 MB` Meshopt Total)

| Sub-Kit | Canonical `.glb` Filenames (`s3://.../assets/v2/`) | Count | Est. Meshopt Size |
|---|---|---:|---:|
| **Hydro & Civil** | `evn_powerhouse_342mw.glb`, `spillway_headworks_4bay.glb`, `gantry_crane_spillway.glb`, `dam_gantry_crane.glb`, `crest_guard_kiosk.glb`, `dam_slope_banner_relief.glb`, `substation_220kv_compound.glb`, `pylon_220kv_double_circuit.glb`, `gam_river_bridge_168m.glb`, `se_overlook_octagon_pavilion.glb`, `evn_belvedere_stele_plaza.glb`, `streetlamp_gooseneck.glb` | 12 | `~780 KB` |
| **Village & Craft** | `tay_stilt_house_thatch.glb`, `tay_stilt_house_tile.glb`, `tay_watermill_forge.glb`, `tho_cam_brocade_pavilion.glb`, `ruou_men_la_distillery.glb`, `shan_tuyet_tea_pavilion.glb`, `tay_log_beehive_cluster.glb`, `dao_bell_drum_courtyard.glb`, `cay_neu_festival_pole.glb`, `la_ca_quan_cafe.glb`, `na_hang_camping_glamping.glb` | 11 | `~820 KB` |
| **River & Vehicles** | `floating_village_restaurant.glb`, `floating_fish_cage_grid.glb`, `hao_nam_tourist_pier.glb`, `diem_cau_ca_angling_pier.glb`, `boat_hao_nam_cruiser.glb`, `boat_wooden_sampan.glb`, `vehicle_mountain_scooter.glb`, `tay_waterwheel_con_nuoc.glb` | 8 | `~340 KB` |
| **Characters & Fauna** | `character_ghibli_villager_base.glb` (+ bundled modular `character_headgear_props_pack.glb`), `fauna_water_buffalo.glb`, `fauna_bac_ha_dog.glb`, `fauna_tonkin_monkey.glb`, `fauna_white_egret.glb`, `fauna_river_swallow.glb`, `fauna_stream_duck.glb`, `fauna_papilio_butterfly.glb` *( grouped into 4 compact packs or individual files)* | 7+ | `~360 KB` |
| **Botanical & Karst Prototypes** | `foliage_broadleaf_wide.glb`, `foliage_broadleaf_tall.glb`, `foliage_hoa_ban.glb`, `foliage_bamboo_clump.glb`, `foliage_banana_palm.glb`, `foliage_riverbank_fern.glb`, `foliage_ribbon_grass_tuft.glb`, `foliage_wildflower_cluster.glb`, `karst_cliff_stratum_shelf.glb`, `karst_angular_talus_cluster.glb`, `karst_mossy_shore_boulder.glb` *(exported as `foliage_karst_prototypes_pack.glb`)* | 1 pack (11 meshes) | `~140 KB` |

---

### 2.3 Tier 2 — Shared Declarative Geospatial & Simulation Bundle (`region_spec.yaml` $\rightarrow$ `world_vectors.json` + `.raw`/`.png` Maps)

Continuous earthworks, hydrological surfaces, road networks, and AI navigation graphs **must never be baked into static `.glb` files** because they govern continuous `(x, z) -> y` ground-height queries across Python, TypeScript, and C#. Tier 2 (`tools/gis_to_unity/compile_region.py`) compiles `regions/na_hang/region_spec.yaml` + Earth Observation inputs into `regions/na_hang/bundle/`:

1. **Raster & Heightmap Ground Truth (`~1.6 MB` total, deterministic):**
   - `terrain_core.raw` (`513×513 uint16 LE`, row `0` = South `-Z`, row `512` = North `+Z` across `1440×1120m` core diorama) & `terrain_skirt.raw` (`257×257 uint16 LE`, `3456×2688m` `2.4×` surrounding karst horizon welded seamlessly at core boundary).
   - `splatmap_0.png` (`Meadow, Forest, Karst, DrawdownOchre`), `splatmap_1.png` (`Asphalt, Shoulder, Riprap, RiverbankSilt`), `sentinel2_biome.png` (`RGB` gouache tint + `A` NDVI), `bathymetry_flow.png` (`R` = `92.0m` reservoir depth, `G` = `42.0m` Sông Gâm depth, `BA` = flow vector XZ), and `scatter_density.png` (`Broadleaf, Bamboo/Banana, Grass, Rock`).
   - **v2 Bundle Upgrade:** Bake `road_courtyard_overlay.png` directly in `compile_region.py` at **`2048×2048` (`~0.70m/px`)** from C1-continuous Catmull-Rom/Bezier road splines so both Three.js and Unity render identical razor-crisp `0.22m` cream highway dashes and courtyard cobble borders.
2. **Continuous Spline & Cross-Section Sweeps in `world_vectors.json` (`WorldVectorsManifest`):**
   - **Dogleg CFRD Embankment & Dividing Mole:** `dam_crest_polyline_xz`, `dam_waterproof_polyline_xz`, `dividing_mole_polygon_xz`, and `SpillwayProfileManifest` (`stations[]` with width, elevation & aeration) swept engine-natively down to `y = 33.0m` bedrock.
   - **Deck-to-Terrain Lofted Approach Collars:** `RoadDeckSpanManifest` (`on_deck` spans on `ql279_main` & `dam_crest_road`) drives engine-native 24m C1 lofted stone/asphalt approach embankments so vehicles and villagers transition onto `gam_river_bridge_168m.glb` and the dam crest with `0.000m` vertical step.
   - **Socket-to-Socket High-Voltage Catenaries:** Powerline corridor anchors place `pylon_220kv_double_circuit.glb` instances, then sweep `0.055m` parabolic catenary tubes between world-space `InsulatorSocket_*` positions.
3. **1:1 Multi-Engine Agent Coordinate & Elevation Parity:**
   - Python (`backend/persona/spatial_world.py`), Three.js (`WorldCollisionAndSurface.ts`), and Unity (`WorldHeightSampler.cs`) all consume the exact same `GeoProjector` (`tanh_diorama` `warp_x` / `warp_z`), hydraulic levels (`dam_crest_y = 96.5m`, `reservoir_water_y = 92.0m`, `spillway_weir_y = 89.5m`, `tailrace_water_y = 42.0m`), `LandmarkAnchorManifest` (`x, y, z, yaw_rad, seating_mode`), and `nav_graph` (`NavNodeManifest` / `NavEdgeManifest`).
   - Result: When FastAPI v2 broadcasts `Kỹ sư Minh` walking across Cầu Sông Gâm or `Nghệ nhân Thổ Cẩm` seated at `tay_homestead_west_1`, both Three.js and Unity place the avatar at the **exact same centimeter-level ground/deck/veranda elevation**.

---

### 2.4 Tier 3 — Engine-Native GPU Shaders, Hydraulics & Scatter Instancing

Phenomena governed by optical depth, volumetric atmosphere, or `10,000+` dynamic instances stay **100% engine-native** (`GLSL/WGSL` in Three.js, `HLSL` URP in Unity 6), sharing only mathematical laws (`sampleTravelingWindGust` $\equiv$ `SampleTravelingWindGust`, `256×256` periodic `noise_lut`) and Tier 1 prototype meshes:

1. **Beer-Lambert Bathymetric Water, Shallow-Cove Fish & Hydraulic Plumes (`FreeGuy/GhibliWaterBeerLambert` & `WaterAndHydraulics.ts`):**
   - Separate physically bounded `92.0m` reservoir and `42.0m` tailrace/river meshes (`192×168` grids clipped against `dam_waterproof_polyline_xz` for zero downstream flooding).
   - Beer-Lambert depth absorption (`#52cfc0` shallow turquoise jade $\rightarrow$ `#24868e` mid river teal $\rightarrow$ `#165463` deep reservoir cobalt-emerald) driven by `bathymetry_flow.png`, animated dual-drift Voronoi caustics, 4-point anime diamond sun-glints (`GhibliDiamondSparkle`), and **zero-draw-call procedural S-curve swimming fish pairs** (`EvaluateSingleFishBody`) in shallow coves.
   - Dynamic boat V-wakes modulated by live vessel speed (`0` wake when moored at `hao_nam_pier`), 4-bay translucent emerald $\rightarrow$ aerated whitewater spillway acceleration (`GhibliSpillwayFoam`), soft depth-faded flip-bucket vapor plumes, and `Cọn Nước` pouring water-droplet arcs.
2. **Kazuo Oga Sky Dome, Diurnal/Monsoon Lighting & Cumulus Horizon (`GhibliAtmosphereController.cs` / `SkyAndLighting.ts`):**
   - `O(1)` per-frame global atmospheric uniforms (`uSunDirection`/`_FreeGuySunDir`, `uDayFactor`/`_FreeGuyDayFactor`, `uWetness`/`_FreeGuyWetness`, `uMistDensity`/`_FreeGuyMistDensity`, `_FreeGuyWeatherParams`) driving golden-hour bounce, monsoon rain slate sheen, sheet-lightning bounce, stratified `42.0m` river-gorge mist, and brush-feathered flat-bottomed Kazuo Oga cumulus clouds.
3. **10k–20k `Halton(2, 3)` Chunked GPU Instancing, Wind & Spirit Fireflies (`InstancedBiomeRenderer.cs` / `ForestsAndMeadows.ts`):**
   - Deterministic `Halton(2, 3)` sampling of `scatter_density.png` (with road/building/waterwheel SDF clearance rings) feeds spatial-chunked `Graphics.DrawMeshInstanced` / `THREE.InstancedMesh` batches using Tier 1 `.glb` prototypes.
   - **Cross-Engine Parity Upgrades:** Port Three.js's character-proximity grass/fern parting (`_FreeGuyInteractorPos`) and `atan2(-n.z, n.x)` `-n.xz` karst cliff-tucking into Unity's `InstancedBiomeRenderer.cs`, and port Unity's 3D `foliage_wildflower_cluster.glb` scatter + camera-facing quad Lissajous **Spirit Fireflies** (`_FreeGuyDayFactor < 0.65` gate, WebGPU-safe quad instancing + HDR bloom) into Three.js.

---

## Part 3 — Concrete Migration & S3/CDN Rollout Roadmap

### 3.1 Dual-Track DCC Compiler & Content-Addressed S3/CDN Layout

To keep the Git repository fast and binary-free (`Zero Git Binary Bloat`), `.glb` binaries are never committed to `main`. Instead, the asset pipeline compiles deterministic artifacts into a versioned S3 / CloudFront (or Cloudflare R2) bucket:

```mermaid
flowchart LR
    subgraph DCC["tools/dcc_blender/ (Git-Tracked Python & .blend Scripts)"]
        GEN["generate_clean_glb_kit.py (v2 Parametric Sculptor)"]
        BLD["headless Blender export_v2_kit.py (Hero Sculpted Rigs)"]
        ATLAS["generate_palette_atlas() -> 1024x1024 KazuoOgaPaletteAtlas.png"]
    end

    subgraph Optimizer["CI Asset Build & Validation"]
        VAL["gltf-Pipeline Validator (CCW, Skirts, Sockets, COLOR_0, Bone Count)"]
        OPT["gltfpack / meshopt (-cc -tc, ~65% smaller)"]
        MAN["asset_kit_manifest.v2.json (SHA-256 + Node Contracts)"]
    end

    subgraph CDN["Immutable S3 / CDN Bucket"]
        S3["s3://freeguy-assets/na_hang/assets/v2/*.<sha8>.glb"]
    end

    GEN --> VAL
    BLD --> VAL
    ATLAS --> VAL
    VAL --> OPT --> MAN --> S3

    S3 -->|"HTTPS + MeshoptDecoder (IndexedDB Cache)"| WEB["Three.js (GLTFLoader)"]
    S3 -->|"Build-Time Hydrate OR Runtime glTFast / Addressables"| U6["Unity 6 LTS URP"]
```

#### S3 / CDN Bucket Structure (`s3://freeguy-assets/na_hang/assets/v2/`)
```text
s3://freeguy-assets/na_hang/assets/v2/
├── asset_kit_manifest.v2.json                         # Canonical manifest (prefab_key -> filename, sha256, bytes, sockets, cutaway_nodes)
├── textures/
│   ├── KazuoOgaPaletteAtlas.d94a12c8.png              # 1024x1024 RGBA8 PNG fallback
│   └── KazuoOgaPaletteAtlas.d94a12c8.ktx2             # BasisU UASTC supercompressed GPU texture (Three.js KTX2Loader + Unity glTFast)
└── models/
    ├── evn_powerhouse_342mw.8f31b04a.glb              # Articulated hollow turbine hall + 3 Francis rotors + [C] roof hatch
    ├── spillway_headworks_4bay.2c91e771.glb           # 4-bay weir + RadialGate_0..3 trunnion pivots
    ├── gam_river_bridge_168m.71a09c12.glb             # 3-span haunched box-girder + -10m cutwater piers
    ├── tay_watermill_forge.5e82d409.glb               # Coupled waterwheel, peg-gears, frame saw, twin bellows & trip-hammer
    ├── tay_stilt_house_thatch.41b8c203.glb            # Vernacular Nhà Sàn + Cutaway_HippedRoof + phên nứa UVs
    ├── ruou_men_la_distillery.9a04f118.glb            # Open 4-post portal + twin chõ stills + men lá racks
    ├── character_ghibli_villager_base.c73e1055.glb    # 28-bone + 6-socket LBS humanoid rig (7 tint submeshes)
    ├── foliage_karst_prototypes_pack.3d77a901.glb     # 8 crown-normal foliage + 3 beveled karst prototypes
    └── ... (all 38 modular Tier 1 .glb assets, Cache-Control: public, max-age=31536000, immutable)
```

---

### 3.2 How Both Engines Consume `s3://.../assets/v2/*.glb`

1. **Three.js (`frontend/src/world3d_nahang/`):**
   - `SharedGlbAssetRegistry.ts` fetches `${VITE_ASSET_CDN_URL}/na_hang/assets/v2/asset_kit_manifest.v2.json` at startup (falling back seamlessly to local `/assets/v2/` generated by `python3 tools/dcc_blender/generate_clean_glb_kit.py --out frontend/public/assets/v2` during offline dev/CI).
   - Uses `GLTFLoader` configured with `MeshoptDecoder` and `KTX2Loader`, runs `bindLoadedGlbToGhibliPipeline(gltf, sharedUniforms)` once per prototype, caches prototypes in memory, and clones articulated node hierarchies (`SkeletonUtils.clone` for skinned villagers/fauna, lightweight `Object3D.clone` sharing `BufferGeometry` + gouache `Material` for buildings/boats/pylons).
2. **Unity 6 LTS (`unity_client/`):**
   - Supports **two interchangeable delivery modes** backed by the exact same S3 bucket and `GhibliGltfMaterialGenerator`:
     - **Mode A — Build-Time S3 Hydration (`Default for Self-Contained Brotli WebGL`):** `./scripts/fetch_shared_glb_kit.py` pulls/verifies SHA-256 `.glb` files from `s3://.../assets/v2/` into gitignored `unity_client/Assets/_FreeGuy/Art/Models/` (or runs `generate_clean_glb_kit.py` offline in air-gapped CI) prior to `FreeGuyRegionImporter.ImportRegionBundle("na_hang")`. Keeps the single-download Brotli WebGL build well inside the `<= 30.0 MB` budget (`~18.5 MB` projected).
     - **Mode B — Runtime Streaming via `com.unity.cloud.gltfast` / Addressables (`Multi-Region Scaling`):** As Free Guy expands beyond `na_hang` to new `regions/<slug>/` worlds, `RegionRuntimeLoader.cs` fetches `world_vectors.json` + streams `s3://.../assets/v2/*.glb` on demand via `GltfImport.Load(cdnUrl)` using `GhibliGltfMaterialGenerator`, keeping initial WebGL WASM+Data startup under `9 MB`!

---

### 3.3 Phased 4-Milestone Engineering Rollout

| Milestone | Scope & Deliverables | Automated Verification Gate |
|---|---|---|
| **M1 — v2 `.glb` Contract, `1024px` Craft Atlas & Loader Shader-Swap Parity** | 1. Upgrade `tools/dcc_blender/generate_clean_glb_kit.py` to emit the `1024×1024` `8×8` `KazuoOgaPaletteAtlas.png` (swatches + Tày/Dao weaves + Vietnamese signboards) and unified `COLOR_0` `(AO, windWeight, subsurfaceWeight, nightGlow)` + `TEXCOORD_1` `(windPhase, craftMatId)`.<br>2. Add `bindLoadedGlbToGhibliPipeline` in Three.js (`GhibliMaterials.ts`) and `GhibliGltfMaterialGenerator` (`com.unity.cloud.gltfast`) in Unity (`_UseVertexColorAlbedo = 0`).<br>3. Upgrade `compile_region.py` to bake C1 Bezier `2048×2048` `road_courtyard_overlay.png`. | Python `pytest` schema/accessor checks (`CCW` winding, `min_y` skirts, `0` non-manifold edges); `0.0%` magenta & identical swatch/window-glow luminance in Three.js vs Unity headless Chrome WebGL2 captures. |
| **M2 — Hero Cutaway Landmarks & Vernacular Craft Kit (`23` Static/Articulated `.glb`s)** | 1. Export high-craft `.glb`s for `evn_powerhouse_342mw.glb` (hollow hall, perforated terrazzo floor, 3 Francis rotors, `[C]` hatch — **deleting `CarvePowerhouseCutawayAperture`**), `spillway_headworks_4bay.glb` (`RadialGate_0..3`), `gam_river_bridge_168m.glb` (+ Tier 2 24m C1 approach ramps), `substation_220kv_compound.glb`, and `pylon_220kv_double_circuit.glb`.<br>2. Export all 11 Tày–Dao vernacular & craft workshops (including open-portal `ruou_men_la_distillery.glb`, coupled `tay_watermill_forge.glb`, swaying `cay_neu_festival_pole.glb`, `la_ca_quan_cafe.glb`, `na_hang_camping_glamping.glb`, `se_overlook_octagon_pavilion.glb`). | `[C]` cutaway toggle exercises identical hinge rotations in both engines; zero terrazzo poke-through in `closeup_2`; unobstructed distillery still view in `closeup_4`; legible Vietnamese fascias on all 7 signboards. |
| **M3 — 28-Bone LBS Humanoid, 3D Fauna Rigs, Rivercraft & Botanical/Karst Prototypes** | 1. Export continuous LBS `character_ghibli_villager_base.glb` (28 bones + 6 sockets + 7 UV-atlas / cached shared `Material` slots (`SetPropertyBlock(null)` to preserve URP SRP Batcher) + `prop_night_lantern.glb`) eliminating Unity mannequin capsule seams & neck offset.<br>2. Export 8 river/vehicle `.glb`s (`hao_nam_tourist_pier.glb` slipway, `diem_cau_ca_angling_pier.glb`, wake-free `boat_hao_nam_cruiser.glb`, `boat_wooden_sampan.glb`, articulated `vehicle_mountain_scooter.glb`, `tay_waterwheel_con_nuoc.glb`).<br>3. Export 7 skinned/hinged fauna `.glb`s (retiring Unity's scaled-buffalo mammal proxies) + `foliage_karst_prototypes_pack.glb`; port `_FreeGuyInteractorPos` grass parting & contour-aligned karst placement to Unity, and 3D wildflowers + quad fireflies to Three.js. | `VillagerAnimatorDriver` & `AgentAvatar3D` pass all 10 craft choreographies + 2-foot slope IK on shared `.glb` rig; moored cruisers show `0` static wake; karst boulders align flush to cliff contours. |
| **M4 — S3/CDN Cutover, Legacy Procedural Code Retirement & CI Visual Gate** | 1. Publish `asset_kit_manifest.v2.json` + meshopt `.glb` kit to `s3://freeguy-assets/na_hang/assets/v2/` with SHA-256 integrity checks.<br>2. Retire ~7,500+ lines of duplicated procedural C#/TS landmark/character/fauna mesh builders (`NaHangLandmarkSynthesizer.cs`, `GhibliHumanoidMeshSynthesizer.cs`, corresponding TS procedural mesh builders), keeping thin kinematic/socket drivers.<br>3. Lock 6-preset + 6-closeup + diurnal visual regression suite in CI (`<= 30 MB` Brotli WebGL budget). | Full CI green (`pytest`, `eslint`, `tsc`, `vitest`, Unity EditMode + headless WebGL build `<= 30 MB`, `0` console/shader errors). |
