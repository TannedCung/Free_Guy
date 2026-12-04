# Hồ Thủy Điện Na Hang — V2 Build Log (build-3d-map skill)

> Clean-sheet rebuild. V1 (`frontend/src/world3d/`, `scripts/*.py`) is **not read, imported or copied**.
> V2 lives in `frontend/src/world3d_v2/`, `scripts/na_hang_v2/`, `frontend/public/assets/na_hang_v2/`, route `/map3d-v2`.

## 1. Structure & Architecture

| Layer | Path | Role |
|---|---|---|
| Data acquisition | `scripts/na_hang_v2/collect_map_data.py` | 4-source fusion → `na_hang_v2_blueprint.json` |
| Layout (single source of truth) | `scripts/na_hang_v2/build_layout.py` → `world3d_v2/data/na_hang_v2_layout.json` | curated road graph, functional placements (road + station + side + setback → x, z, yaw, access_road_xz) |
| Pure world core (Node-runnable TS) | `world3d_v2/core/*.ts` | height field, hydrology, road graph, habitat routes, personas, weather profiles — executed by validators through `node` type-stripping, so the validators test the *real* runtime code |
| Three.js scene | `world3d_v2/*.ts(x)` | canonical skill modules (`TerrainAndMountains`, `RiversAndRoads`, `VillageBuildings`, `ForestsAndMeadows`, `SkyAndLighting`, `AgentAvatar3D`, `AssetLoader`, `World3DCanvas`) |
| Validators | `scripts/na_hang_v2/validate_*.py`, `capture_map_views.py` | exit gates |

## 2. Phase 1 — Geospatial Blueprint & ASCII DEM Audit

### Window
- Centre = OSM way 482791233 *Đập thủy điện Tuyên Quang* centroid (22.3601552 N, 105.3981508 E); 1200 m × 1200 m; +X east, −Z north.

### Sources (all live, open data)
| Source | Endpoint | Result |
|---|---|---|
| Copernicus DSM GLO-30 | AWS COG `Copernicus_DSM_COG_10_N22_00_E105_00_DEM` via `/vsicurl/` windowed read | 81×81 (15 m) cubic grid + 24×24 audit; 36–215 m |
| Sentinel-2 L2A | Element84 Earth-Search STAC → `S2A_48QWK_20250112_0_L2A` (cloud 0.024 %) | 120×120 B02/B03/B04/B08/SCL, NDVI, per-biome palette |
| OpenStreetMap | Overpass (POST + UA + mirror back-off) | 37 roads, dam polygon, powerhouse, substation, Sông Gâm, spillway bridge |
| ESA WorldCover 2021 v200 | AWS COG N21E105 | 120×120 classes: water 44 %, forest 25 %, built 12 %, grass 11 % |

### Audit findings (24×24, 50 m/cell)
- **Reservoir** flat at **104 m** over the NE half (GLO-30 acquired during drawdown; NWL 120 m) → `RESERVOIR_WATER_Y = 64.4` (scene = elev − 40 m).
- **Downstream Sông Gâm** channels & flood plain flat at **42 m** → `RIVER_WATER_Y = 2.8`. *Flood plain and river share the same DEM value*, so the river mask must come from WorldCover class 80, not from elevation.
- **CFRD dam** = NW→SE diagonal slope 104 → 42 m; abutment DSM ≈ 106 m → `DAM_CREST_Y = 70.0` (110 m). Crest axis = OSM crest road 938727073 extended to 717.9 m (published crest length).
- Peaks: SE massif 215 m, NW ridge 131 m; spit between spillway & tailrace channels 54–59 m.

### Design decisions
1. **Water divide polyline** (`WATER_DIVIDE`) instead of one straight dam line: NW ridge road → spillway weir (bridge 938726543) → dam crest → SE hill. `damUpstreamSignedDistance` = signed distance to this polyline. A single line mislabels the NW reservoir arm as downstream.
2. **CFRD embankment is terrain-integrated** (rock-fill is earthwork): analytic crest/face profile max-blended into the height field; only the wave wall, parapets, spillway piers and bridge are separate meshes. Crest road therefore sits at `ROAD_SURFACE_OFFSET = 0` like every terrestrial road.
3. Sentinel-2 palette keeps the *measured hue* per WorldCover biome and enforces Ghibli saturation/lightness bands (Jan dry-season BOA reflectance is greyish).

### Pitfalls
- Earth-Search v1 COGs already have the L2A +1000 BOA offset removed (`earthsearch:boa_offset_applied`) — subtracting it again clips everything to 0 → black palette, NDVI = 1.
- Overpass returns 406 without a User-Agent / on GET; use POST + UA + mirror back-off.
- QL279 dips 10 m outside the window (z = 610) → clamp shallow excursions (<15 m) so the highway stays one routable polyline.

### Building program (dry-site verified, 0 errors)
| id | role | (x, z) | ground elev |
|---|---|---|---|
| tay_stilt_house_luong | Tày stilt house | (−238, 421) | 60 m |
| tay_stilt_house_hoang | Tày stilt house | (−195, 490) | 68 m |
| ban_tay_homestay | homestay | (−119, 456) | 59 m |
| nha_van_hoa | community house | (−61, 445) | 60 m |
| cho_phien | market hall | (3, 415) | 63 m |
| tiem_banh_ngo | bakery | (24, 494) | 86 m |
| mieu_than_song_gam | river-god shrine | (−133, 557) | 95 m |
| ca_phe_ho_na_hang | lakeview café (NW shore) | (−364, −374) | 106 m |
| nha_trung_bay_thuy_dien | dam visitor centre (SE abutment) | (356, 357) | 117 m |
| + powerhouse (real OSM), substation (real OSM) | | | |

Captures: `docs/na_hang_v2_captures/phase1_*.png`.

## 3. Phase 2.1 — Hybrid Static Assets & Collective Fauna (gate: PASS)
- `scripts/na_hang_v2/build_assets.py`: 8 seamless 512² PNGs (clay tiles, palm thatch, bamboo weave, plaster-timber, timber, stone, limestone, dam concrete) + 18 multi-material glTF (9 buildings incl. powerhouse, tourist boat, 8 fauna) + 2 Quaternius CC0 GLBs (poly.pizza Bull → *Trâu bản Tày*, Deer → *Hươu sao*).
- Theme Gate: skins/animations/JOINTS_0/WEIGHTS_0 stripped from the GLB JSON chunk, palette re-tinted, roughness ≥ 0.72, metalness ≤ 0.08 (enforced again at load in `AssetLoader.enforceThemeGate`). CC0 normalised in an inner `normalizedNode` with `maxHorizontalSpanM` cap.
- Birds: separate `bird_wing_left/right` materials **and nodes whose origin is the shoulder**, so `rotation.z` flaps around the joint.
- `scripts/na_hang_v2/plan_fauna.ts` (runs the real TS core): **243 creatures / 12 species / 34 groups** — buffalo, horse, deer, goat herds; monkey troops; 4 duck V-flocks; 8 dual-ring fish schools; 3 wading egret colonies traced along the 0.5 m depth contour (~20 m beats); 4 flying flocks; 22 perches (verandas, ridges, café railing, dam parapet); 4 butterfly/dragonfly swarms.
- Load: 20 models + 8 textures via `Promise.all`, **0 console errors**.

## 4. Phase 2.2 — Global Logical Placement (gate: PASS, 144 checks / 0 errors)
- `validate_global_placements.py` consumes facts from `node world_probe.ts facts` (the browser's own height/hydrology code).
- Design adaptation: the skill's "powerhouse at −38..−12 m" assumed a gravity dam; for a CFRD whose bermed 1:1.6 face reaches the river ~120 m downstream, the rule is "downstream toe ≤ 150 m from the crest" + penstock (−Z) aimed at the OSM headrace intake (dot ≥ 0.98) + tailrace from the draft-tube face into river water.
- Pitfall: the dam crest is NOT straight — OSM crest road = 608 m straight embankment + curved left-abutment arm (total 729 m ≈ published 717.9 m). Using a straight axis put the crest 79 m off the road.
- Pitfall: GLO-30 is a DSM — the real dam is baked into the DEM as a soft ramp; replace (not max-blend) the downstream ramp by the engineered bermed profile clamped to the toe ground.

## 5. Phase 2.3 — Local Signatures (gate: PASS, 172 placement checks / 0 errors)
- 5-sample protocol executed by a research sub-agent (≥ 5 sources each) → `docs/na_hang_v2_signature_references.md`.
- `scripts/na_hang_v2/plan_signatures.ts` places 9 signature objects with the real core across **6 pillars**:
  Thác Mơ 3-tier cascade (NW karst cove, 26.9 m drop, monotonic single-face path into the reservoir, ≥ 90 m from the spillway chute),
  Cây Còn festival field, Cá chép hóa rồng float on the market forecourt, Cổng Tam Quan straddling the temple driveway,
  3 Cọn nước on the Sông Gâm bank, cá lăng nướng + cơm lam stall by the café, Cổng chào straddling QL279 (passage axis = road tangent).
- Cọn nước kinematics proven in the validator: wheel plane ∥ streamlines (|dot| ≥ 0.99) and `spin · (localX · flow) > 0`
  (bottom paddles move WITH the current). When the bank lies on the right of the flow, the wheel is turned 180° and the spin flips.
- Pitfalls: a gentle 17 m / 40 m slope reads as "white lines on grass" — require drop/horizontal ≥ 0.62 for a waterfall;
  cushion boulders around tier pools must flank the curtain (never in front); the pier must target ≥ 2 m deep water 20–30 m out,
  not the nearest shallow inlet; Cổng chào text must be auto-fitted to the frieze width.

## 6. Phase 2.4 — Motion Design & Physical Kinematics (gate: PASS)
- **Hydrology & Hydraulics (`RiversAndRoads.ts`, `LocalSignatures.ts`)**:
  - Reservoir waves & Sông Gâm downstream river currents driven by Gerstner + FBM ripple shader (`uFlowSpeed`, shoreline foam, plunge-pool & tailrace churn, Fresnel sky reflection).
  - Spillway chute bays (`open_bays: [0, 1]`) discharge animated supercritical whitewater sheets into a 260-particle ballistic plunge-pool spray (`SpillwayPlungeSpray`).
  - Thác Mơ 3-tier waterfall cascade with animated falling foam sheets and tier-pool mist sprites.
  - 3 *Cọn nước* bamboo waterwheels rotating in undershot direction (`wheel.rotation.z += dt * spin`) with tipping water troughs and aqueduct splash.
- **Atmospheric & Botanical Motion (`SkyAndLighting.ts`, `ForestsAndMeadows.ts`)**:
  - Cumulus cloud clusters drifting along the Gâm valley breeze vector `(-0.82, 0.57)` with altitude-layered parallax and seamless `[-650, +650]` wrap-around.
  - GPU vertex-shader wind sway on 2,970 trees (1,341 broadleaf, 932 pine, 490 bamboo, 207 blossom), 21,600 13-blade ribbon grass tufts, 4,500 wildflowers, and 380 lotus clusters.
- **Fauna & Villager Kinematics (`VillageBuildings.ts`, `AgentAvatar3D.ts`, `core/roadGraph.ts`, `core/personaRoutes.ts`)**:
  - 243 creatures across 12 species / 34 groups: V-formation flying flocks with shoulder-hinged wing flapping, perch-to-perch shuttling songbirds (`9.5m` parabolic arc), contour-traced wading egrets, dual-ring fish schools, and terrain-following herds/troops.
  - 8 villagers walking the Dijkstra road graph (`buildRoadGraph`, `buildPersonaPlan`, `samplePersona`) with counter-phase leg/arm swing.
- Captures inspected via `read_file`: `phase2_4_overview.png`, `phase2_4_valley.png`, `phase2_4_village.png`, `phase2_4_lakeside.png`, `phase2_4_video.mp4`, `phase2_4_video_contact.png`.

## 7. Phase 2.5 — Terrain-Integrated Road Grading & Flush Surface Contact (gate: PASS)
- `ROAD_SURFACE_OFFSET = 0.0` in `core/worldModel.ts` and `TerrainAndMountains.ts`.
- All 5 terrestrial roads (`ql279`, `dam_crest`, `spillway_link`, `toe_road`, `powerhouse_road`) and 10 driveways are carved and embanked directly into the `361×361` `terrainHeightLut` (`flatHalfW = width * 0.5 + 3.4..3.6 m` so bilinear LUT interpolation across the carriageway stays flat within `<= 0.15 m`).
- `TerrainAndMountains.ts` paints a `4096×4096` (`0.29 m/px`) 7-pass road union texture (`uRoadOverlayMap`) directly onto `CopernicusDEMTerrain`, splitting terrestrial segments cleanly at bridge spans (`cau_tran_xa_lu`).
- Bridge & dam-crest portals meet terrain roads with `|dy| <= 0.05 m` (`0.000–0.015 m` measured).
- Building plinths sample all 4 footprint corners (`hCorners`) and extend `>= 4.5 m` (`>= 1.5 m` below `minCorner`).

## 8. Phase 2.6 — HardCore Road Polish, Coplanar Junctions & Scale Hierarchy (gate: PASS)
- **Coplanar Junctions**: All 5 road junctions share a single elevation (`dy = 0.000 m`) via tiered priority blending and junction pinning in `worldModel.ts`.
- **7-Pass Seamless Road Union**: Pass 1 earth/gravel halo → Pass 2 continuous outer stone curb + bell-mouth flares → Pass 3 cobblestone secondary/driveway/turnaround interiors → Pass 4 primary white edge stripe → Pass 5 branch/driveway throat re-opening → Pass 6 unbroken primary asphalt carriageway → Pass 7 dashed yellow centreline paused within `7.2 m` of junctions.
- **Interior Dead-End Turnaround vs Map-Boundary Termination**:
  - Interior dead-end (`powerhouse_road`) terminates in a flat `8.5 m` radius cul-de-sac (`dy = 0.000 m` over `14 m`) ringed by physical 3D stone curbs and red-and-white safety bollards (`TurnaroundStoneCurbs`, `TurnaroundBollardWhite`, `TurnaroundBollardRed`).
  - Map-boundary road ends (`|x|` or `|z| >= 540 m`) blend smoothly into natural Copernicus DEM elevation (`|dy| <= 0.11 m`).
- **+50 % Creature Scale Boost & Monotonic Scale Hierarchy**:
  - `LIVING_CREATURE_SCALE_BOOST = 1.5` and `ANIMAL_SCALE_BOOST = 1.5` applied across all villagers and fauna.
  - `frontend/src/world3d_v2/data/scale_hierarchy.json` defines 31 strictly monotonic object classes (`0.26 m` `WildflowerBloom` → `44.00 m` `NaHangHydroDam`).

## 9. Phase 2.7 — 7-Dimension Character Individualization (gate: PASS)
- `frontend/src/world3d_v2/core/personas.ts` & `AgentAvatar3D.ts` implement 8 culturally grounded Tày / Dao / Kinh personas (`Lương Thị Mai`, `Hoàng Văn Páo`, `Nguyễn Quốc Bảo`, `Trần Thu Hà`, `Đặng Thị Xuân`, `Ma Văn Thắng`, `Vi Thị Ngọc`, `Phạm Minh Khôi`) differentiated across all 7 dimensions:
  1. `height_class`: 3 classes (`short`, `average`, `tall`), `1.73–2.22 m` (`×1.5 = 2.59–3.33 m`)
  2. `build_type`: 5 classes (`petite`, `slim`, `athletic`, `medium`, `stocky`), torso/limb width `0.74×–1.36×`
  3. `skin_tone`: 8 distinct tones
  4. `hair_style`: 7 distinct styles (`long_braid`, `short_cropped`, `top_bun`, `ponytail`, `bob_cut`, `tucked`, `parted`)
  5. `hat_type`: 8 distinct hats (`tay_headscarf`, `indigo_cap`, `hard_hat`, `sun_hat`, `conical_non_la`, `straw_hat`, `dao_red_turban`, `baseball_cap`)
  6. `clothing_style`: 8 distinct outfits (`tay_indigo_tunic`, `work_vest`, `engineer_jacket`, `summer_blouse`, `market_apron`, `fisherman_shirt`, `dao_embroidered`, `trekking_vest`)
  7. `held_prop`: 8 distinct hand props (`bamboo_basket`, `wooden_hoe`, `clipboard`, `camera`, `herb_bundle`, `fishing_net`, `dan_tinh_lute`, `walking_stick`)
- Facial landmarks: white sclera + dark pupils, eyebrows, nose bridge, and warm smile arc on the `-Z` forward face.

## 10. Phase 2.8 — Diurnal Cycle & 12-State Atmospheric Weather System (gate: PASS)
- `core/weather.ts` + `SkyAndLighting.ts` implement the 24h orbital clock (`dawn`, `day`, `sunset`, `night`) and all 12 `WEATHER_PROFILES` (`clear`, `shiny`, `cloudy`, `windy`, `misty`, `drizzling`, `rain`, `showering`, `thundery`, `thunderstorm`, `snowy`, `blizzard`) with smooth cubic interpolation (`lerpProfile`, `smoothstep01`, `setWeatherTransition`).
- 10 dedicated 3D sub-systems: `NaHangNightStarfield` (950 stars), `NaHangNocturnalVillageLights` (8 point lights + halos), `NaHangNightFireflies` (260 fireflies), `GodRaysGroup` (6 cones) + `SunMotesPoints` (320 motes), `NaHangWindStreaksAndLeaves` (28 ribbons), `NaHangValleyMistLayers` (12 banks), `WaterSplashRingsGroup` (64 rings), `NaHangRainbowGroup` (double rainbow), `NaHangLightningBolts` (forked bolts + 2,200 3D rain streaks + `thunderFlashLight`), `NaHangSnowAndBlizzard` (2,000 snowflakes), and `moonLight`.

## 11. Phase 2.9, 2.10 & 2.11 — Spatial UI/UX, 60 FPS Performance & Cinematic Polish (gate: PASS)
- **Spatial UI/UX (`World3DCanvas.tsx`)**:
  - Progressive-disclosure Studio Ghibli / Tày tactile HUD (`<= 15%` viewport occlusion): top-left `CompassRose` + atmospheric pill (`showWeatherPopover`), top-right collapsible villager & landmark inspector dock + `DropReticleRing` placement mode, bottom `[1]`–`[6]` camera preset dock, gated `showDevTelemetry` (`[D]`), and postcard loading curtain.
  - Smooth camera choreography: `flyCameraTo` (`0.95 s` cubic smoothstep, honoring `prefersReducedMotion`), continuous locked `followingPersonaId`, and `clampCameraAboveTerrain` (`3.2 m` floor).
  - 3-tier distance LOD villager badges (`'near'`, `'mid'`, `'far'`) in `AgentAvatar3D.ts`.
- **60 FPS Performance Engineering**:
  - `361×361` `Float32Array` `terrainHeightLut` (`sampleTerrainHeightLut`) eliminates runtime bicubic/hydrology/road evaluation.
  - Daytime point-light culling (`nightLightsGroup.visible = nightLightIntensity > 0.005`), pre-allocated `MAX_TRAIL_POINTS` trail buffer (`lastWaypointKey`), 13-blade open-ribbon grass geometry (`39` tris/tuft), `matrixAutoUpdate = false` on static meshes, `distSq` culling on distant fish schools & insect swarms, analytical `intersectTerrainHeightfield`, bounding-sphere `pickAvatarByRay`, and `disposeSceneGpuResources`.
- **Cinematic Light Engineering**:
  - Golden-hour `terminatorWarmth`, `shadowCoolTint`, `valleyMistFactor` with anisotropic `mieScatter`, wet-surface specular `roughnessFactor`, `foliageSSS` + `contactAO`, adaptive `shadowHalfExtent`, `recommendedExposure`, and `adaptiveHudGlassClass`.
- **Automated Validator Results**:
  - `validate_global_placements.py`: **172 passed, 0 errors**
  - `validate_elevations.py` (Checks #1–#14): **112 passed, 0 errors**
  - `npx tsc --noEmit` & `npx eslint src/world3d_v2/` & `npx vite build`: **0 errors**
- **Runbook notes added**:
  - Always pass `-nostdin` and `stdin=subprocess.DEVNULL` to `ffmpeg` when invoked from headless background tasks so `ffmpeg` never suspends (`SIGTTIN`) waiting for tty input.
  - Re-run `node scripts/na_hang_v2/plan_fauna.ts` whenever road/pad grading changes in `worldModel.ts` so baked structure perch heights (`perching_songbirds`) stay exact.
