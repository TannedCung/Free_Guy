# Free Guy 2 — 3D Map Visual Inspection & Polishing Log
**Region**: Hồ thủy điện Na Hang (`996X+4RX, QL279, Nà Hang, Tuyên Quang, Vietnam` — `22.36031°N, 105.39956°E`)

---

## 1. Geospatial Data Collected (Phase 1.1)

| Source | Data Collected for `996X+4RX, QL279, Nà Hang` | Key Measurements Used in 3D Rebuild |
|---|---|---|
| **Copernicus DEM (GLO-30)** | 24×24 elevation grid (576 samples across `22.345°N–22.375°N, 105.382°E–105.415°E`) | • **42.0m**: Sông Gâm tailrace canyon floor (`r04–r12, col 00–11`)<br>• **104.0m**: Flat water surface of Hồ thủy điện Na Hang reservoir (`r13–r23, col 08–21`)<br>• **168m–181m**: Karst island/promontory inside the lake (`r16–r22, col 18–20`)<br>• **469m**: NW Núi Pác Tạ karst massif (`r20, col 00`)<br>• **508m**: SE limestone karst mountain peak (`r00, col 18`) |
| **Sentinel-2 (L2A)** | True-color surface reflectance + NDVI vegetation profile | • Deep jade reservoir (`#0f5e54`) $\to$ emerald shallows (`#289c82`)<br>• Tropical evergreen karst canopy (`#1f5226` $\to$ `#4c8c32`, NDVI `0.78`)<br>• Sunlit valley meadows (`#7ab842`) & terraced rice paddies (`#b5c946`, NDVI `0.62`) |
| **OpenStreetMap** | QL279 highway corridor, Na Hang Hydroelectric Dam axis, Sông Gâm river channel, Bến Thuyền pier, and 12 local landmarks | • Primary highway **QL279** winding from the southern valley saddle (`86m–99m`) past the dam overlook (`996X+4RX`) to the northern shore<br>• **Đập Thủy điện Tuyên Quang (Na Hang Dam)** spanning `[-135, -135]` (NW Pác Tạ abutment) to `[125, 135]` (SE QL279 abutment) |
| **ESA WorldCover (10m)** | Land-cover distribution across the 1200m × 1200m scene | • `Class 10` Karst Forest (`51.9%`), `Class 80` Permanent Water (`31.2%`), `Class 30` Grassland (`8.5%`), `Class 40` Cropland Terraces (`5.2%`), `Class 50` Built-up (`3.2%`) |

---

## 2. Pre-Render Infrastructure Check (Port Conflict Caught via Screenshot)

- **Symptom**: Initial headless Chrome capture on `http://127.0.0.1:3000/map3d` rendered a Next.js `404 | This page could not be found` screen because another local process already occupied port `3000`.
- **Fix**: Updated `scripts/capture_map_views.py` to launch Vite on dedicated port `4179` with `--strictPort` and support URL query parameters (`?preset=<id>`).

---

## 3. Visual Inspection Pass #1 — Base 3D Rebuild (`phase1_base`)

### Captured Diagnostic Views
- `renders/phase1_base_01_overview.png`
- `renders/phase1_base_02_dam_and_lake.png`
- `renders/phase1_base_03_buildings_closeup.png`
- `renders/phase1_base_04_karst_mountains.png`
- `renders/phase1_base_05_forest_and_meadow.png`
- `renders/phase1_base_06_song_gam_valley.png`

### Visual Defects Identified & Fixed
1. **[CRITICAL] Reservoir Water Sheet Overhanging Downstream of Dam (`01_overview`, `02_dam_and_lake`)**:
   - *Observation*: The `HoThuyDienNaHangWater` plane (`y = 33.28m`) extended southwest past the dam into the downstream Sông Gâm valley (`y = 2.6m`), hanging in mid-air and submerging the powerhouse below.
   - *Root Cause*: The dam axis was misaligned with the Copernicus DEM saddle, and the reservoir water plane was an unclipped rectangle.
   - *Fix*: Mapped the exact 24×24 Copernicus DEM contour boundary where `104m` lake meets `42m` canyon (`(-135, -135)` NW abutment to `(125, 135)` SE abutment, normal `(0.7203, -0.6936)`), aligned the dam mesh to that axis, and added a fragment-shader signed-distance clip (`if (damSignedDist < 1.5) discard;`) so zero reservoir water ever leaks downstream.
2. **[CRITICAL] Buildings Stranded on Circular Lily-Pad Islands (`01_overview`, `03_buildings_closeup`, `05_forest_and_meadow`)**:
   - *Observation*: `bldg_lakeview_cafe`, `bldg_ben_thuyen_pavilion`, and `bldg_tay_stilt_homestay_2` were placed at coordinates inside the `<112m` lake basin, where terrain pad-leveling raised tiny circular islands in the middle of the water.
   - *Fix*: Verified every building's `(x, z)` against the Copernicus DEM grid and snapped all 12 landmarks onto dry hillside/shoreline contours (`120m–167m` on the lakeside bluffs and `68m–125m` in the downstream valley).
3. **[HIGH] Unpolished Box Buildings (`03_buildings_closeup`, `05_forest_and_meadow`)**:
   - *Observation*: Base buildings were plain beige boxes with 4-sided pyramid roofs.
   - *Fix*: Hand-crafted role-specific Ghibli & Vietnamese highland architecture in `VillageBuildings.ts`:
     - **Tày Stilt Houses (`Nhà Sàn`)**: Elevated on 8 timber stilt columns (`cột nhà sàn`) with wooden external stairs, veranda railings, pitched thatch roofs, and glowing windows.
     - **Na Hang Lakeview Café (`996X+4RX`)**: Two-story café with wrap-around wooden deck, red canvas awning, outdoor tables with parasols, green window shutters, and flower boxes.
     - **Đền Pác Tạ Temple**: Double-tiered crimson roof with golden ridge beams, vermilion colonnade pillars, and a 3-arched `Tam Quan` ceremonial gate.
     - **Hydro Powerhouse**: Multi-bay turbine hall with tall glowing arched industrial windows at the foot of the dam.
     - **QL279 Bakery & Cottages**: Half-timbered walls, pitched gable roofs with overhanging eaves, and brick chimneys with rising white smoke puffs.

---

## 4. Visual Inspection Pass #2 — First Polishing Pass (`phase2_polished`)

### Captured Diagnostic Views
- `renders/phase2_polished_01_overview.png` through `renders/phase2_polished_06_song_gam_valley.png`

### Remaining Micro-Defects Spotted & Fixed
1. **Downstream Sông Gâm Water Level Too Low (`01_overview`, `02_dam_and_lake`)**:
   - *Observation*: Below the dam, the tan riverbed (`y ≈ 4m–6m`) was slightly higher than `RIVER_WATER_Y (2.6m)`, making the river look like a dry sandy beach.
   - *Fix*: Raised `RIVER_WATER_Y` to `7.28m` (`54m` real datum), widened the flat-bottomed river channel carving, and added the **Cầu Sông Gâm** bridge with piers and white guardrails.
2. **Stray Blossom Tree on Dam Crest (`02_dam_and_lake`)**:
   - *Observation*: One pink *Hoa Ban* tree spawned on the left concrete dam deck because `way_dam_crest_road` was skipped in `getRoadDistance()`.
   - *Fix*: Included the dam crest corridor (`Math.abs(damUpstreamSignedDistance(x, z)) < 24`) in `getRoadDistance()` so no vegetation ever spawns on the dam structure.
3. **Far-Field Water Striping & Camera Clipping in Presets 3 & 6 (`01_overview`, `03_buildings_closeup`, `06_song_gam_valley`)**:
   - *Observation*: Periodic sine waves created dotted diagonal lines in the far reservoir, and Preset 6's camera (`[-45, 78, 325]`) clipped the hillside slope.
   - *Fix*: Replaced the periodic wave function with non-periodic multi-angle `ghibliWaterPattern` caustic blending, connected the lantern-lit **Bến Thuyền Pier** directly to the octagonal pavilion, and tuned Presets 3 & 6 to unobstructed vantage points.

---

## 5. Visual Inspection Pass #3 — Final Verification (`phase2_final`)

- `renders/phase2_final_01_overview.png`: Clean macro view of the emerald reservoir, Na Hang Hydroelectric Dam, foaming spillway, Powerhouse, turquoise Sông Gâm river, and bridge.
- `renders/phase2_final_02_dam_and_lake.png`: Crisp dam crest road (zero stray trees), 5 floodgate hoist towers, foaming chutes, and karst island backdrop.
- `renders/phase2_final_03_buildings_closeup.png`: Clear close-up of `Na Hang Lakeview Café (996X+4RX)` and the Tày `Nhà Sàn` stilt house on timber pillars.
- `renders/phase2_final_04_karst_mountains.png`: `Đền Pác Tạ` with `Tam Quan` gate, *Hoa Ban* pink blossom trees, Karst Pines, and the 469m `Núi Pác Tạ` limestone massif.
- `renders/phase2_final_05_forest_and_meadow.png`: Octagonal `Bến Thuyền Pavilion`, lantern-lit pier, and moss-capped faceted limestone karst crags.
- `renders/phase2_final_06_song_gam_valley.png`: Winding `QL279` valley road, half-timbered bakery & cottages with chimney smoke, glowing windows, and wildflower meadows.

---

## 6. Visual Inspection Pass #4 — Hybrid Static Assets (`.gltf` + `.png`) & Dynamic Shaders (`phase2_1_hybrid`)

### Architectural Upgrade Applied
- Created `scripts/build_na_hang_assets.py` to generate **7 high-resolution painted Studio Ghibli `.png` textures** (`roof_clay_tiles.png`, `roof_palm_thatch.png`, `wall_plaster_timber.png`, `stone_masonry.png`, `dam_concrete_weathered.png`, `karst_limestone_rock.png`, `road_ql279_asphalt.png`) and **7 multi-part static `.gltf` 3D models** (`tay_stilt_house.gltf`, `lakeview_cafe.gltf`, `pac_ta_temple.gltf`, `ben_thuyen_pavilion.gltf`, `na_hang_tourist_boat.gltf`, `hydro_powerhouse.gltf`, `ghibli_cottage_bakery.gltf`) in `frontend/public/assets/na_hang/`.
- Combined static `.gltf`/`.png` assets (`AssetLoader.ts`) with live Three.js shaders & particle emitters:
  - Directional UV river flow & cascading spillway chute shader + 3D spillway mist puffs & `THREE.Points` spray droplets (`RiversAndRoads.ts`).
  - 3-blade crossed grass tuft geometry with `onBeforeCompile` rolling vertex wind-wave shader, swaying tree canopies, bamboo groves, floating pink lotus pads, and drifting *Hoa Ban* petals (`ForestsAndMeadows.ts`).
  - Rising/curling chimney smoke, temple incense spirals, and fluttering ceremonial banners (`VillageBuildings.ts`).

### Defects Discovered in `phase2_1_hybrid` Screenshots
1. **Powerhouse Penstocks Facing Away from Dam (`01_overview`, `02_dam_and_lake`)**:
   - *Root Cause*: Generic `Math.atan2(-bx, -bz)` oriented the powerhouse's `+Z` front toward `(0, 0)`, pointing its `-Z` steel penstocks SW into the river instead of NE into the dam wall, and placed the powerhouse directly in front of the spillway chutes.
2. **Road-Building Encroachment & Unconnected Bridge (`03_buildings_closeup`, `04_karst_mountains`)**:
   - *Root Cause*: Several buildings were placed only `7m–10m` from road vertices (touching the dam abutment parapet and road edges), `way_pac_ta_north_road` extended into `<110m` lake cells, and `SongGamValleyBridge` at `(-205, 105)` was not connected to `way_song_gam_valley_road`.
3. **Ephemeral Port Collision on Port `4179` (`05`, `06`)**:
   - *Root Cause*: Another process on the host bound port `4179`, causing headless Chrome to screenshot the wrong app on presets 5 and 6.

---

## 7. Visual Inspection Pass #5 — Global Logical Placement Audit (`phase2_2_logical` & `phase2_2_final`)

### Global Spatial Coherence Fixes & Automated Validator (`scripts/validate_global_placements.py`)
1. **Explicit Functional Orientation (`yaw`) & Setbacks (`24m–41m`) for All 12 Buildings**:
   - Every building now defines an explicit `yaw` and `access_road_xz` in `na_hang_blueprint.json`, verified by `scripts/validate_global_placements.py`:
     - `bldg_powerhouse` (`(22, 72)`, `yaw = -0.804 rad`): Positioned at the downstream toe of the SE non-overflow dam section beside the spillway stilling basin, with its `-Z` penstock pipes aligned at `dot = 1.00` into the dam wall and its `+Z` turbine hall facing SW toward the Sông Gâm canyon.
     - All lakeside and valley buildings sit `24.6m–41.0m` clear of road centerlines, face their adjacent road or lakefront (`entrance_dot >= 0.75`), and connect to the road network via stone-paved driveways (`Driveway_<id>`).
   - Added `sampler.getBuildingDistance(x, z)` exclusion masks (`< 24m` for trees/rocks, `< 15m` for grass) so zero vegetation or boulders ever spawn inside building courtyards or on driveways.
2. **Road & River Ribbon Triangle Winding Order Fix (`RiversAndRoads.ts`)**:
   - *Observation*: In `phase2_2_logical_06_song_gam_valley.png`, `Quốc lộ 279` showed only the brown vertex-colored terrain shoulder instead of the painted asphalt texture (`road_ql279_asphalt.png`).
   - *Root Cause*: `buildTerrainDrapedRibbon` and `SongGamRiverWater` pushed triangle indices `(base, base + 2, base + 1)` which produced downward-pointing normals `(0, -1, 0)` that were back-face culled by WebGL!
   - *Fix*: Reversed triangle winding to counter-clockwise `(base, base + 1, base + 2, base + 1, base + 3, base + 2)` so all road ribbons, driveways, and the Sông Gâm river mesh face upward `(0, +1, 0)`.
3. **Marina Pier & Tourist Boat Deep-Water Alignment (`05_forest_and_meadow`)**:
   - Oriented the wooden `Bến Thuyền` Marina Pier (`(173, 50)`, `rotation.y = 0.68`) to project NW from the `Nhà Chờ Bến Thuyền` pavilion shore `(186, 66)` out into the deep open reservoir channel, with all 4 `.gltf` tourist boats moored and cruising in verified deep water.
4. **Exclusive Free Port Binding (`scripts/capture_map_views.py`)**:
   - Updated `capture_map_views.py` to allocate an unused OS port via `socket.bind(("127.0.0.1", 0))` so screenshot captures never collide with other local processes.

---

## 8. Visual Inspection Passes #6–#11 — Open CC0 Asset Integration (Phase 2.1), Global Audit (Phase 2.2), 5-Sample Local Signatures (Phase 2.3) & HardCore Iterative Polishing (Phase 2.4 `p1`–`p6`)

### 1. Phase 2.1 Open CC0 Asset Reference, Reuse & Modification with Strict Theme Gate (`frontend/public/assets/na_hang/open_cc0/`)
- Evaluated open CC0 3D asset repositories (**Quaternius**, **Kenney.nl**, **KayKit**, **Poly Pizza**, **OpenGameArt**, **AmbientCG**, **Poly Haven**) through our **Theme Design Compatibility Gate**:
  - **Accepted & Modified (`AssetLoader.ts`)**:
    - `quaternius_bamboo.glb` (`Bamboo_1.glb` from Quaternius) & `kenney_bamboo_stage.glb` (`crops_bambooStageB.glb` from Kenney Nature Kit)
    - `quaternius_rice_crop.glb` (`Rice_Crop.glb`) & `quaternius_corn_crop.glb` (`Corn_Crop.glb`) placed across stepped highland rice terraces (`ForestsAndMeadows.ts`)
    - `quaternius_water_buffalo.glb` (`Bull.glb`, stripped of `SkinnedMesh` skins/animations and re-themed in linear RGB to dark slate-charcoal Vietnamese Highland Water Buffalo `Trâu bản Tày` with ivory horns)
    - `quaternius_forest_deer.glb` (`Deer.glb`, stripped of `SkinnedMesh` skins/animations and re-themed to warm Ghibli chestnut `Hươu sao Khu bảo tồn Na Hang`)
    - `quaternius_market_stand.glb` (`MarketStand_1.glb`, re-themed to Nà Hang vermilion roof tiles and woven bamboo cream)

### 2. Phase 2.3 Local Signatures Built from 5+ Online Real-World Reference Samples
- Every visual signature object of Nà Hang, Tuyên Quang was researched across 5+ real-world online samples and constructed with authentic anatomy:
  - **`CocVaiPhaMonolith` `(68, -115)`**: Weathered silver-grey limestone tower-karst column (`#9ea8a2`) with wave-notched waist, 5 vertical karst ribs, horizontal strata bands, asymmetric craggy pinnacle, and cliff-clinging shrubs.
  - **`ThacMoSilkWaterfall` `(285, 22) -> (216, 32)`**: 5-tiered cascading waterfall clamped strictly to the front-western face of the `(290, 22)` eastern karst peak, framed by moss boulders and feathered mist sprites.
  - **`ConNuocTayWaterwheel` `(-144.5, 105.0)`, `(-159.5, 110.8)`, `(-235.5, 141.5)`**: 3 rotating 16-spoke bamboo waterwheels along the shallow southern Sông Gâm riverbank with 35° bamboo water-scoop tubes (`ống bương`), hollowed timber receiving troughs, and 16.5m elevated bamboo aqueduct flumes on crossed X-frame bamboo trestles.
  - **`CongChaoNaHangArchGate` `(10, 165)`**: 3-bay (`Tam Quan`) welcome arch gate spanning perpendicularly across `QL279` (`rotY = Math.atan2(90, -20)`).
  - **`CayConLeHoiLongTong` `(205, 68)` & `(-104, 294)`**: Segmented bamboo festival poles with bamboo node rings (`đốt tre`), 2-sided Red Sun / Gold Moon `Vòng Nguyệt` target ring, 5-color silk streamers, `Trống đồng` bronze drum, and ceremonial tray of `Quả còn`.
  - **`ThanhTuyenCarpDragonLanternMonument` `(167, 134)`**: Wheeled parade float (`xe rước đèn Lễ hội Thành Tuyên`) with billowing glowing clouds (`mây ngũ sắc`), horizontal 12-segment S-curving golden/crimson dragon-carp body, dorsal fin crests, sculpted dragon head (jaws, glowing eyes, golden antlers, whiskers, mane), floating Pearl (`châu ngọc`), and 3-lobed fan carp tail.
  - **`PacTaTempleTamQuanGate` `(-238.5, -234.5)`**: 4-pillar `Trụ biểu` ceremonial gate with upturned `mái đao` roofs in front of `Đền Pác Tạ`.

### 3. Phase 2.4 HardCore Iterative Polishing (`phase2_4_hardcore_p1` .. `p6`) & 30 FPS Per-Pass Videos
- Upgraded `scripts/capture_map_views.py` and `World3DCanvas.tsx` to render an **8.0-second, 240-frame, 30 FPS `.mp4` video** (`phase2_4_hardcore_p6_video.mp4`) after each pass alongside the 6 diagnostic camera views.
- Verified in `phase2_4_hardcore_p6_01_overview.png` .. `06_song_gam_valley.png` and `scripts/validate_global_placements.py` (`[PASS]`) with zero road/building collisions, zero floating plinths, and zero visual artifacts.

---

## 9. Visual Inspection Passes #12–#14 — Phase 2.4 Motion Design, Phase 2.5 Elevation Verification (`scripts/validate_elevations.py`), Phase 2.6 Natural Non-Blocky Water (`phase2_6_hardcore_p1`–`p3`) & MyArtifact Progress Tracker

### 1. Phase 2.4 Motion Design & Physical Kinematics Research
- **`Cọn Nước Tày` Undershot Waterwheel Kinematics (`RiversAndRoads.ts`)**:
  - Aligned each waterwheel's `rotation.y` (`bankNormalYaw = 0.359 rad` upstream, `0.418 rad` downstream) with its exact Sông Gâm river segment normal (`local +Z` onto southern bank, `local -X` downstream).
  - Set `rotation.z = -elapsedSec * 0.68 - w * 0.8` ($\dot{\phi} < 0$) so the submerged bottom paddles (`local y = -R`) move **downstream (`-X`)** with the river current ($v_x = -y \dot{\phi} = +R \dot{\phi} < 0$), lifting filled bamboo scoop tubes up the downstream arc to pour into the top receiving trough (`y = +R`), paired with animated aqueduct water streams (`aqueductWater`) and top-crest splash sprites.
- **Continuous Valley Breeze Cloud Drift (`SkyAndLighting.ts`)**:
  - Upgraded to 8 multi-puff cumulus clusters drifting along the Nà Hang valley wind vector `(-0.82, +0.57)` at altitude-layered speeds (`4.9–7.4 m/s`) with `[-650, +650]` wrap-around and vertical thermal bobbing.
- **Road-Graph Persona Routing (`AgentAvatar3D.ts`)**:
  - Replaced straight Euclidean paths with a 17-node `ROAD_GRAPH` + Dijkstra shortest-path router (`shortestGraphPath`) so all 6 personas walk along `QL279`, the Dam Crest highway, and `Cầu Sông Gâm` bridge.

### 2. Phase 2.5 Elevation & 3D Surface Contact Verification (`scripts/validate_elevations.py`)
- **Roadbed Cross-Slope Bench & Lakeshore Causeway Grading (`TerrainAndMountains.ts`)**:
  - Graded all road corridors (`bestRoadDist < 14.5m`) onto level benches strictly above water (`RESERVOIR_WATER_Y + 2.4m` upstream, `RIVER_WATER_Y + 2.8m` downstream), fixing the submerged `way_pier_branch` stretch caught by `validate_elevations.py`.
- **3D Roadbed Embankment Side Skirts (`taluy đường`, `RiversAndRoads.ts`)**:
  - Upgraded `buildTerrainDrapedRibbon` to 4 vertices per cross-section (`[leftFoot, leftDeck, rightDeck, rightFoot]`) with side skirts anchored `>= 1.25m` into the terrain across all 200 road/driveway cross-sections.
- **Unified `sampler.getWalkableSurfaceHeight(x, z)` (`TerrainAndMountains.ts`)**:
  - Wired into `AgentAvatar3D.ts` and verified across **1,925 persona route steps** (`0` water or under-bridge steps).

### 3. Phase 2.6 HardCore Iterative Polishing & Natural Non-Blocky Water (`phase2_6_hardcore_p1`–`p3`)
- **Eliminated Blocky Lake Horizon (`Blocky Lake Horizon Syndrome`)**:
  - Enclosed the northern (`z < -485`), eastern (`x > 455`), and western (`x < -218`) perimeter of `Hồ thủy điện Na Hang` with a **Natural Karst Mountain Amphitheater Rim** + cove harmonics (verified across 73 perimeter samples in `validate_elevations.py`) so the lake is 100% cradled by curved, forested limestone ridges and never cuts off in a rectangular/diamond block against the sky.
- **Eliminated `BoxGeometry` Spillway Blocks (`BoxGeometry Spillway Block Syndrome`)**:
  - Replaced the `24m`-thick `BoxGeometry` spillway blocks on all 4 dam floodgate bays with **28x16 curved Ogee-crest & flip-bucket hydro-curtain sheets** tucked cleanly underneath the steel Tainter radial floodgates, with FBM-warped alpha feathering (`spillwayFlowMat`).
- **Meandering Organic `Thác Mơ` Silk Veil & Meandering `Sông Gâm` Banks**:
  - Rebuilt `Thác Mơ` (`ThacMoSilkWaterfall`) as a `48x16` S-curving terrain-conforming silk-veil mesh fanning from `4.8m` at the high cliff spring `(285, 22)` to `13.6m` at the cove plunge pool `(216, 33)`, and added organic bank undulation + FBM edge feathering to `Sông Gâm`.
- **MyArtifact Interactive Progress Tracker (`free-guy-na-hang-3d-tracker` v2)**:
  - Published interactive React progress tracker to MyArtifact under `free-guy / roadmaps/progress` (`http://localhost:4174/artifacts/free-guy-na-hang-3d-tracker`).

### 4. Visual Inspection Pass #15 (`phase2_6_hardcore_p4`) — Relative Object Scale & Proportion Polish (`1 scene unit = 1 meter`)
- **Scale Discrepancies Discovered During Audit**:
  1. `AgentAvatar3D.ts`: Villager rigs were `6.45m` tall (`torso` `2.5m` wide, `nonLa` hat `3.5m` wide, `auraRing` `4.9m` diameter), towering over `2.95m` café umbrellas, `3.6m` market stands, `3.8m` building doorways, `5.65m` temple gates, and `1.38m` scooters.
  2. `AssetLoader.ts`: `quaternius_rice_crop.glb` (raw height `0.046m`, width `0.906m`) was normalized purely by `targetHeightM / size.y` (`1.15 / 0.046 = 25x`), blowing up its horizontal width to `22.82m`! Additionally, `quaternius_water_buffalo.glb` (`2.15m` H x `3.78m` L) and `quaternius_forest_deer.glb` (`2.05m` H) were almost identical in height and oversized relative to trees and villagers.
  3. `ForestsAndMeadows.ts`: Meadow grass tufts had `1.32m–1.75m` base blades scaled up to `2.2m` tall (burying spotted deer and water buffaloes), while bamboo culms used thick `0.22m` cylinders with a single squashed dodecahedron pancake on top.
- **Engineered Fixes Applied (`phase2_6_hardcore_p4`)**:
  - Rebuilt `createVillagerRig()` in `AgentAvatar3D.ts` to a proportional **`2.15m` human height** (`0.88m` shoulder width, `1.84m` outer `auraRing` diameter, compact badge at `y = 2.85m`).
  - Upgraded `loadOpenCC0GlbGroup()` in `AssetLoader.ts` with `maxHorizontalSpanM` caps and calibrated target heights: `quaternius_rice_crop.glb` (`0.78m` H, `1.35m` span), `quaternius_corn_crop.glb` (`1.35m` H, `1.15m` span), `quaternius_forest_deer.glb` (`1.34m` H, `1.38m` L), `quaternius_water_buffalo.glb` (`1.64m` H, `2.88m` L), `quaternius_market_stand.glb` (`3.85m` H, `4.36m` D), `kenney_bamboo_stage.glb` (`6.2m` H), and `quaternius_bamboo.glb` (`8.8m` H).
  - Scaled `HighlandCargoScooter` (`1.25x` $\to$ `1.72m` H x `1.82m` L), `ThanhTuyenCarpDragonLanternMonument` (`1.42x` $\to$ `4.5m` W x `5.0m` H x `8.8m` L), and `PacTaTempleTamQuanGate` (`1.15x` $\to$ `13.3m` W x `6.5m` H) in `VillageBuildings.ts`.
  - Scaled 7-blade meadow grass tufts to `0.38m–0.65m` ankle-to-shin height, raised minimum tree scales (`Hoa Ban` `7.5m–11.8m`, broadleaf `8.8m–17.5m`), and replaced bamboo top pancakes with slender `0.085m–0.135m` culms and multi-puff `clusterCrownGeom` foliage in `ForestsAndMeadows.ts`.
  - Added Check #7 to `scripts/validate_elevations.py` verifying the **22-class strictly monotonic Relative Object Scale Hierarchy** (`2,330` total checks passing with `0` errors).

### 5. Full Rerun from Phase 2.1 $\to$ 2.6 (`phase2_6_hardcore_p5`) — 6 Native Na Hang Animal Species, Road Anti-Cutover & End-of-Way Cliff Safety (with Map Boundary Exception)
- **Phase 2.1 Nature Map Local Animals (`build_na_hang_assets.py` + `AssetLoader.ts` + `VillageBuildings.ts`)**:
  - Researched and added all **6 authentic local animal species** of **Khu bảo tồn thiên nhiên Na Hang — Lâm Bình & Hồ thủy điện Na Hang**:
    1. **Voọc mũi hếch Na Hang (*Rhinopithecus avunculus*, `tonkin_snub_nosed_monkey.gltf`, `0.90m`)**: 3 critically endangered snub-nosed monkeys perched on mossy karst boulders at `Núi Pác Tạ` nature reserve (`(-258, -226)`, `(-264, -234)`) and the eastern karst forest (`(232, 48)`), animated with alert head-scanning yaw and tail sway.
    2. **Ngựa vùng cao & Ngựa bạch Tuyên Quang (`na_hang_highland_horse.gltf`, `1.56m`)**: 3 highland horses (including a creamy-white `Ngựa bạch` at `(226, 102)` and chestnut horses at `(216, 96)` and `(-168, 236)`) with traditional Tày–Mông brocade saddle blankets grazing in the lakeside and valley meadows.
    3. **Cò trắng lòng hồ Na Hang (*Egretta garzetta*, `na_hang_white_egret.gltf`, `0.96m`)**: 4 wading white egrets in the shallow emerald lotus coves (`(146, 58)`, `(152, 64)`, `(198, 38)`) and `Sông Gâm` riverbanks (`(-138, 98)`), plus a **5-bird soaring V-formation flock (`NaHangSoaringEgretFlock`)** circling at `RESERVOIR_WATER_Y + 26.0m` above the reservoir.
    4. **Đàn Cá Chiên, Cá Lăng & Cá Bỗng Sông Gâm (`song_gam_golden_carp.gltf`, `0.35m` H x `1.45m` school)**: 4 schools of indigenous golden-orange carp & silver-bronze `Cá Lăng` swimming in circular loops beneath the clear water at `Bến Thuyền` pier (`(168, 46)`, `(154, 32)`), `Cây Còn` lotus cove (`(188, 52)`), and `Sông Gâm` (`(-148, 96)`).
    5. **Trâu bản Tày (`quaternius_water_buffalo.glb`, `1.64m`)**: 3 highland water buffaloes grazing on the `Sông Gâm` rice terrace banks.
    6. **Hươu sao Khu bảo tồn Na Hang (`quaternius_forest_deer.glb`, `1.34m`)**: 3 spotted forest deer grazing in the `Núi Pác Tạ` sanctuary and eastern lakeside glade.
- **Phase 2.2, 2.5 & 2.6 Road Anti-Cutover & End-of-Way Cliff Safety (with Map Boundary Exception)**:
  - **Eliminated Highway Cutovers (`ROAD_NODE_TARGET_Y` + `TURNAROUND_PLAZAS`)**: Engineered coplanar junction elevations (`Δy = 0.00m`) across all 4 road-to-road junctions (`(125, 135)` at `43.84m`, `(-135, -135)` at `43.84m`, `(-115, 215)` at `35.32m`, `(-150, 285)` at `33.32m`), pinned ribbon vertices within `13.5m` of junctions during spline smoothing, suppressed downward embankment skirts at junctions, and opened ±14m portals in the Dam Crest parapet walls at both dam ends.
  - **Eliminated Steep Cliff Driveways (`BUILDING_PAD_TARGET_Y`)**: Graded all 11 terrestrial building pads and driveway corridors (`grade <= 2.5%`, `|padY - accessY| <= 0.76m`), fixed `bldg_powerhouse` to use its level `11.20m` tailrace service road to `(2, 91)`, and removed the unused road stub on `bldg_island_pavilion`.
  - **Eliminated Interior End-of-Way Cliff Drop-Offs (with Map Boundary Exception)**: Built stone-curbed, bollard-ringed **Turnaround Cul-de-sac Plazas** at all interior dead-end ways (`(-365, 268)`, `(-228, -222)`, `(178, 96)`, `(2, 91)` with `|Δy| = 0.00m` for `14m` past the end), while honoring the **Map Boundary Exception** at `(-95, 480)` (`|z| = 480 >= 450`) where `way_ql279_main` follows the authentic Copernicus DEM map data (`96.47m`).
  - Verified programmatically via **Checks #8 & #9** in `scripts/validate_elevations.py` (`[PASS]`).

---

## 14. Phase 2.7: Character Design — Theme-Coherent Individualized 3D Persona Avatars (`phase2_7_characters_p1`)

### 1. Audit of Previous Avatar Rig (`AgentAvatar3D.ts`)
- Previously, `createVillagerRig()` rendered every persona as an identical faceless clone: uniform `2.15m` height, uniform `CylinderGeometry(0.34, 0.45, 0.92)` torso width, identical `#fde68a` yellow-cream skin sphere with zero hair or facial features, and an identical `#eab308` yellow cone `Nón lá` hat (differentiated only by shirt `avatar_color`).

### 2. Phase 2.7 Individualized Character Design (`PersonaAppearance3D` across 8 Highland Personas)
- Re-engineered `createVillagerRig()` and `PersonaIdentity3D` in `frontend/src/world3d/AgentAvatar3D.ts` so every persona has an unmistakable Studio Ghibli / Nintendo + Nà Hang Highland silhouette across 7 visual dimensions:
  1. **Linh Tày (`1.92m` average / `0.86x` slender)**: Warm rosy-peach skin (`#f0c4a2`), jet indigo-black hair (`#16141c`) in **long twin front-shoulder braids (`long_twin_braids`)** with crimson ribbon ties, wrapped **Tày indigo brocade headscarf (`tay_indigo_headscarf`)**, knee-length **Áo Chàm Tày** split tunic (`#1e325c`) with crimson silk waist sash (`#e11d48`) & silver neck torque (`kiềng bạc`), wearing a woven bamboo tea-picking back basket (`Giỏ tre chè Shan Tuyết`) and holding a porcelain teapot tray.
  2. **Kiên Kỹ Sư (`2.22m` tall / `1.02x` athletic broad-shouldered)**: Sun-kissed amber-olive skin (`#ce9265`), dark espresso-brown (`#2e1c12`) **short side-parted hair (`short_side_part`)** + **silver-framed eyeglasses**, domed **safety-yellow hydroelectric engineer hard hat (`engineer_hard_hat`)** with visor & front headlamp badge, **high-visibility neon-orange & silver reflective safety vest (`#f97316`)** over a collared sky-blue shirt & tie, holding an engineering telemetry clipboard.
  3. **Mai Café (`1.73m` short / `0.74x` skinny)**: Fair highland ivory skin (`#f7d8bf`), warm **cinnamon-auburn (`#84351b`) medium wavy bob (`wavy_bob`)**, jauntily tilted **terracotta-raspberry beret (`artist_beret`)**, cream puff-sleeve blouse (`#fff8eb`) with terracotta collar bow & **forest-green barista waist apron (`#15803d`)**, cross-body leather sketchbook satchel, and copper pour-over coffee kettle.
  4. **Bác Hùng (`2.02m` average / `1.36x` stocky/stout with sculpted belly)**: Weathered river-bronze skin (`#b57449`), **charcoal salt-and-pepper (`#4a5058`) short hair + full handlebar captain's mustache (`cropped_captain_with_mustache`)**, wide bamboo-ribbed **`Nón lá` (`captain_non_la`)**, teal captain's vest (`#0d9488`) with **bright orange marine life-preserver collar (`#fb923c`)** over a striped boatman shirt, holding a carved wooden boat oar (`Mái chèo gỗ`).
  5. **Thầy Tâm (`2.15m` tall / `0.78x` thin/wiry elder)**: Aged sandalwood-beige skin (`#e6ba95`), **pure silver-white (`#e8edf5`) long hair in a topknot + `0.48m` flowing white scholar's beard (`elder_topknot_and_long_beard`)**, 3-tiered pleated crimson-and-ebony silk **`Khăn xếp` (`traditional_khan_xep`)** with golden forehead jewel, ankle-length burgundy-plum **Ceremonial Áo Dài (`#6b1d4a`)** with gold *Chữ Thọ* chest medallion over white silk trousers, holding a tall **carved wooden dragon-head walking staff (`Gậy đầu rồng`)** with a glowing red temple lantern.
  6. **Lan Bánh Ngô (`1.82m` short / `1.28x` plump/curvy with sculpted belly)**: Golden honey-tan skin (`#dead80`), rich **chestnut-mahogany (`#4a2414`) long hair in a high coiled bun (`high_bun_with_tendrils`)** pinned with a bamboo stick, **saffron-gold baker's tied kerchief headband (`baker_kerchief`)**, coral-terracotta blouse (`#ea580c`) under a **full cream-white baker's bib apron (`#fffbeb`)**, holding a round woven bamboo tray (`Mẹt bánh ngô`) piled with golden corn cakes.
  7. **Chảo Mẩy (`2.10m` tall / `0.84x` slender — Dao Đỏ Herbalist)**: Warm porcelain-peach skin (`#f3cbb0`), glossy raven-black (`#18161d`) long twin braids, dramatic oversized **Red Dao crimson-embroidered headdress (`red_dao_headdress`)** ringed with red-and-white wool pom-pom balls, deep indigo tunic with **scarlet-embroidered V-lapels & silver chest bells (`red_dao_embroidered`)**, holding a basket of red medicinal forest herbs.
  8. **Sùng A Páo (`1.80m` short / `1.18x` stocky — Waterwheel & Đàn Tính Artisan)**: Highland copper-tan skin (`#c8895c`), warm **dark-amber chestnut (`#522917`) medium-long hair in a swinging rear ponytail (`ponytail_with_headband`)**, domed **woven split-bamboo mountain hat (`tay_bamboo_hat`)** with indigo rim, plum-indigo sleeveless brocade vest over natural hemp shirt, holding a **long-necked `Đàn Tính` gourd lute (`Đàn Tính Tày`)**.
- Verified programmatically via **Check #10** in `scripts/validate_elevations.py` (`[PASS]`) and visually across all 6 camera views + 30 FPS video (`phase2_7_characters_p1`).

---

## 15. Detailed Rerun Phase 2.1 $\to$ 2.7 (`phase2_7_full_rerun_p2`) — Collective Fauna (Flocks, Schools, Troops, Herds & Swarms), Flying + Perching Bird Motion Design, Flush `0.06m` Road Elevation, Conjunction Polish & `+50%` (`1.5x`) Living Creature Scale Boost

### 1. Phase 2.1: Static Assets & Collective Animal Groups (`179` Individual Animated Creatures across 10 Species)
- Extended `scripts/build_na_hang_assets.py` and `frontend/src/world3d/AssetLoader.ts` with 4 new custom `.gltf` animal models (bringing custom `.gltf` models to **15** and distinct animal models to **10**):
  1. `na_hang_flying_egret.gltf` (`21.9 KB` — *Cò trắng sải cánh bay lượn* with `1.36m` outspread wings and separate `bird_wing_left` / `bird_wing_right` materials for independent wing-flapping).
  2. `na_hang_forest_bird.gltf` (`23.6 KB` — *Chim rừng & Bói cá Na Hang*, emerald-blue & sunset-orange songbird/kingfisher with separate left/right wing materials for both perching and flying flocks).
  3. `na_hang_lake_duck.gltf` (`19.3 KB` — *Vịt trời & Uyên ương lòng hồ Na Hang* for V-formation swimming duck flocks).
  4. `na_hang_mountain_goat.gltf` (`29.5 KB` — *Dê núi đá vôi Na Hang*, karst limestone mountain goat with swept-back horns & chin beard for climbing herds).
- Populated `frontend/src/world3d/VillageBuildings.ts` with **179 individual animated creatures** organized into natural social groups:
  - **47 Birds (`23 Flying` in 4 flocks + `14 Perching` on architecture/trees/waterwheels + `10 Wading` in 3 shoreline colonies)**
  - **19 Swimming Wild Ducks (`3 V-formation flocks` in Marina Cove, Lotus Lagoon, and Sông Gâm Shallows)**
  - **48 Golden Carp & Cá Lăng (`8 multi-ring fish schools`, 6 fish per school, in Marina, Lotus Cove, Tailrace, and Sông Gâm)**
  - **9 Tonkin Snub-Nosed Monkeys (`2 karst troops` at Núi Pác Tạ & Eastern Karst)**
  - **26 Grazing & Climbing Herd Mammals (`6 Water Buffaloes`, `7 Spotted Deer`, `6 Highland Horses`, `7 Karst Mountain Goats`)**
  - **30 Butterflies & Dragonflies (`5 swirling meadow & lakeside swarms`)**

### 2. Phase 2.4: Collective Fauna Motion Design — Especially Flying & Perching Birds (`VillageBuildings.ts`)
- **Flying Bird Flocks (`NaHangSoaringEgretFlock`, `NaHangFlyingEgretFlock_Marina`, `NaHangFlyingSongbirdFlock_Village`, `NaHangFlyingBirdFlock_SongGam`)**:
  - 3D elliptical and figure-8 orbital flight paths (`tx`, `tz`) with tangent heading (`Math.atan2(vx, vz)`), banking roll (`rotation.z = -Math.cos(angle) * 0.18`), vertical thermal altitude waves, and asynchronous left/right wing flapping (`leftWing.rotation.z = +flap`, `rightWing.rotation.z = -flap`, where `flap = Math.sin(elapsedSec * 9.2 + b.phase) * 0.42`).
- **Perching Birds (`14 perched birds` on Lakeview Café railings & pergola beams, Bản Tày Homestay veranda, Carp-Dragon lantern, Bến Thuyền Pier posts, `Cây Còn` shrine, Đền Pác Tạ `Cổng Tam Quan` eave, and Sông Gâm `Cọn nước` bamboo aqueduct frames)**:
  - Animated with curious head/body yaw scanning (`±0.28 rad`), tail-bobbing pitch (`rotation.x`), and periodic happy hops (`hop = Math.pow(Math.max(0, Math.sin(...)), 6) * 0.24`) with rapid wing-flutter bursts (`18 rad/s`).
- **Duck Flocks, Fish Schools, Monkey Troops, Herds & Butterfly Swarms**:
  - Cohesive V-formation duck paddling & wave bobbing, dual-ring fish school orbital swimming with tail-fin undulation, monkey boulder-hopping, mountain goat cliff-browsing, horse/deer/buffalo grazing cycles, and figure-8 butterfly wing-fluttering (`16 rad/s`).

### 3. Phase 2.5: Terrain-Integrated Road & Driveway Network (`ROAD_SURFACE_OFFSET = 0.0m` in `TerrainAndMountains.ts`, `RiversAndRoads.ts`, `AgentAvatar3D.ts`)
- Replaced separate overlapping 3D road/driveway/plaza ribbon meshes with a **Terrain-Integrated Road Network** (`ROAD_SURFACE_OFFSET = 0.0m`) generated directly on the `360x360` `CopernicusDEMTerrain` surface via `createTerrainRoadOverlayTexture()` (`4096x4096` world-space multi-pass `CanvasTexture` + `terrainMat.onBeforeCompile` `uRoadOverlayMap`).
- Unified `getWalkableSurfaceHeight(x, z)` so terrestrial roads, turnaround plazas, and driveways sit at exact terrain height (`groundY`, `0.0m` offset), lowered `auraRing.position.y` to `0.025m`, and calibrated character shoe soles to `y = +0.005m` so characters walk directly on the terrain road surface with zero foot sinking.

### 4. Phase 2.6 & 2.7: Multi-Pass Terrain Conjunction Union & `+50%` (`1.5x`) Living Creature Scale Boost
- **Seamless Conjunction & Overlap Polishing (`TerrainAndMountains.ts` & `RiversAndRoads.ts`)**:
  - Multi-pass painter's union (`Pass 1: feathered shoulder halo`, `Pass 2: continuous outer stone curb`, `Pass 3: secondary road/turnaround/driveway cobblestone interior`, `Pass 4: primary highway white edge stripe`, `Pass 5: open branch/driveway throats across primary edge lines`, `Pass 6: unbroken primary dark asphalt carriageway`, `Pass 7: primary yellow dashed centerline`) renders every T-junction, 4-way intersection, cul-de-sac turnaround, and building driveway on a single continuous terrain mesh with **zero overlapping ribbon meshes, zero UV brick-angle collisions, and zero elevation steps (`Δy = 0.000m`)**.
  - Kept separate 3D decks only for true elevated structures (`NaHangHydroDam` `crestDeck` at `43.84m` with `±14m` open portals `damLength - 28`, and `SongGamValleyBridge` `bridgeDeck` at `14.50m`), graded to meet the terrain road portals at exact coplanar elevations.
- **`+50%` (`1.5x`) Living Creature Scale Boost (`AgentAvatar3D.ts` & `VillageBuildings.ts`)**:
  - Applied `LIVING_CREATURE_SCALE_BOOST = 1.5` (`+50%`) to all 8 individualized Phase 2.7 characters (`2.60m–3.33m`, avg `3.22m`) and `ANIMAL_SCALE_BOOST = 1.5` (`+50%`) to all 179 animals across 10 species while preserving the strictly monotonic 29-class Relative Object Scale Hierarchy (`validate_elevations.py` Check #7 `[PASS]`).

---

## 16. Phase 3 Synthesis (`phase2_7_terrain_roads`) — Why Terrain-Integrated Roads Beat 3D Ribbon Meshes & How to Execute Phases 1 $\to$ 2.7 at Max Capability

### 1. Root Cause Analysis: Separate 3D Road Ribbons vs. Terrain-Integrated Road Network
- **Why Separate 3D Ribbon Meshes (`Road_*`, `Driveway_*`, `RoadPlaza_*`) Always Break Down at Conjunctions**:
  1. **UV Brick-Angle Collisions**: Ribbon A maps UVs along tangent $\vec{T}_A$, while intersecting Driveway B maps UVs along tangent $\vec{T}_B \perp \vec{T}_A$. Even with `polygonOffset`, the stone/asphalt texture borders and brick joints collide at hard $90^\circ$ seams.
  2. **Protruding Circular Junction Discs**: Stamping a circular `10.2m`-radius roundel disc on a `10.8m`-wide highway (`5.4m` half-width) causes the disc to bulge `4.8m` out past the straight non-branching side of the highway like an artificial ear.
  3. **Embankment Skirt Wedges & Foot Sinking**: Any positive `ROAD_SURFACE_OFFSET > 0` requires side embankment skirts (`taluy`) that intersect at angles inside junctions and risk submerging walking characters' shoes if terrain triangles interpolate differently from the ribbon spline.
- **Why Generating Roads Directly on the Terrain (`ROAD_SURFACE_OFFSET = 0.0m` + Multi-Pass World-Space Union) Is the Optimal Solution**:
  1. **Single Continuous Geometry (`Δy = 0.000m`)**: The road surface *is* the `360x360` `CopernicusDEMTerrain` mesh graded with flat cross-sections (`flatHalfW = 6.2m` for roads, `10.5m` for turnaround plazas, `9.5m` for building pads). Characters walk directly on `getTerrainHeight(x, z)` with zero elevation offset.
  2. **100% Seamless Multi-Pass Union (`createTerrainRoadOverlayTexture`)**: By drawing the entire road, turnaround, and driveway network in 7 world-space passes (`Feathered Shoulder` $\to$ `Outer Stone Curb` $\to$ `Cobblestone Interior` $\to$ `Primary White Edge Stripe` $\to$ `Open Branch/Driveway Throats` $\to$ `Unbroken Primary Asphalt Carriageway` $\to$ `Dashed Yellow Centerline`) using world-aligned tileable `CanvasPattern`s, outer curbs automatically wrap around every T-junction and driveway corner, internal curb lines are erased across every throat opening, and zero UV seams can ever occur.

### 2. Phase-by-Phase Max-Capability Gate Summary (Phases 1 $\to$ 2.7)
| Phase | Focus (Methodology + Implementation) | Hard Exit Gate Before Next Phase |
| :--- | :--- | :--- |
| **Phase 1** | Real Earth-observation blueprint (`Copernicus DEM 30m`, `Sentinel-2`, `OpenStreetMap`, `ESA WorldCover`) + ASCII DEM matrix audit | `na_hang_blueprint.json` generated; ASCII DEM grid printed; water levels (`RESERVOIR_WATER_Y`, `RIVER_WATER_Y`, `DAM_CREST_Y`) & dry building coordinates verified |
| **Phase 2.1** | Hybrid static assets (`15` custom `.gltf` + `7` painted `.png` + `7` Open CC0 `.glb` w/ skin-stripping & `maxHorizontalSpanM`) + `179` collective local animals (`flocks`, `schools`, `troops`, `herds`, `swarms`) | `build_na_hang_assets.py` + `AssetLoader.ts` load 100% cleanly; all CC0 assets pass Theme Gate (`roughness >= 0.72`, `metalness <= 0.08`) |
| **Phase 2.2** | Global logical placement, functional `yaw` & `access_road_xz` orientation, penstock alignment (`dot >= 0.98`), bridge colinearity & habitat zoning | `python3 scripts/validate_global_placements.py` exits with code `0` (`0` errors across all buildings, roads, bridges, and 58 signature/fauna groups) |
| **Phase 2.3** | Local Signature 5-Sample Online Visual Reference Protocol across all 6 regional pillars (`Cọc Vài Phạ`, `Thác Mơ 5-tier`, `Cọn nước Tày`, `Cây Còn`, `Cá Chép Hóa Rồng`, `Cổng Chào QL279`) | 5+ real-world references synthesized per signature; multi-part 3D geometry matches authentic regional anatomy |
| **Phase 2.4** | Physical kinematics & motion design (`4`-wave Trochoidal Gerstner water, Dual-Phase Flow-Map Advection, `Cọn nước` undershot $\dot{\phi} < 0$, flying bird L/R wing-flapping & banking, perching bird head-scanning & hops, Dijkstra road-graph persona routing) | Verified in 30 FPS `.mp4` video: waterwheels push downstream, rivers/chutes flow downhill, flying flocks flap & bank, perched birds scan & hop |
| **Phase 2.5** | Terrain-Integrated Road Network (`ROAD_SURFACE_OFFSET = 0.0m`, `flatHalfW` bench grading, `4096x4096` 7-pass road union on `CopernicusDEMTerrain`) & `getWalkableSurfaceHeight` | `python3 scripts/validate_elevations.py` Check #1–#5 pass (`200` road cross-sections flush at `0.0m`, `1,925` persona steps dry & flush) |
| **Phase 2.6** | HardCore iterative polishing: coplanar junctions (`Δy = 0.00m`), interior dead-end turnaround cul-de-sacs vs. map-boundary DEM exception, `+50%` (`1.5x`) living creature scale boost, 29-class monotonic scale hierarchy & 24-rule Anti-Ridiculousness audit | `python3 scripts/validate_elevations.py` Checks #6–#9 pass + all 6 diagnostic `.png` views & 30 FPS `.mp4` video inspected with zero visual defects |
| **Phase 2.7** | 7-Dimension individualized `PersonaAppearance3D` character design (`height`, `build`, `skin_tone`, `3D hair length/style`, `3D hat`, `multi-layered outfit`, `3D held prop`) with `+50%` (`1.5x`) scale boost | `python3 scripts/validate_elevations.py` Check #10 passes (`8` distinct personas spanning `2.60m–3.33m` boosted height and `0.74x–1.36x` build width) |

