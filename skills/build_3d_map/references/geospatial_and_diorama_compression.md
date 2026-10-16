# Phase 0, Phase 1 & Phase 4A: ROI Scope Lock, Geospatial Ground-Truth & Living Diorama Compression

Read this reference when executing **Phase 0**, **Phase 1**, and **Phase 4 (Terrain & Road Integration)**.

---

## 1. Phase 0: Origin Mode Classification, ROI Scope Lock & Vibe Reconnaissance

First classify whether the user is requesting **Mode A (Real-World Geospatial Place)** or **Mode B (Original Imaginary / Concept Ghibli Scene)**:

### Mode A — Real-World Geospatial Place
1. **Inspect User Reference Image / Bounding Box First**:
   - When the user provides a map screenshot, aerial photo, or coordinate box, inspect it immediately with `read_file` before writing any script.
   - **Hard Stop Rule**: If a referenced screenshot path does not exist in the workspace (e.g., saved on a different local machine), **stop and ask the user to attach or copy it** — never invent an approximate bounding box.
2. **Strict In-Bounds Feature Policy**:
   - Inventory only the structures, river bends, roads, hills, and settlements that **actually exist inside** (or on the immediate visual horizon of) that exact ROI.
   - **Never teleport distant regional icons** from `5–30 km` away into the ROI. Capture regional identity through authentic local architecture, flora, watercraft, signage, and everyday cultural props that genuinely belong in that area.
3. **Local Vibe Study (`<= 5` Area Context Photos)**:
   - Search and download `3–5` real ground-level / oblique aerial photos of the exact target area (`docs/<slug>_refs/_area_vibe/`) and inspect them with `read_file` to lock down slope steepness, rock strata, vegetation layering, shoreline character, and how buildings cluster along riverbanks and footslopes.

### Mode B — Original Imaginary / Concept Studio Ghibli Scene
When the user requests a **fictional / imaginary world** (e.g., a sunlit mountain-gorge waterwheel sawmill & blacksmith trip-hammer forge, a Miyazaki bathhouse valley, or a highland windmill workshop):
1. **Skip GIS Network Fetches Cleanly**: Do **not** fabricate fake Sentinel-2/OSM coordinates or waste time nitpicking incidental 2D sketch ornament counts. Prioritize **convincing 3D Ghibli craft, crisp close-up materials/lighting, clean focal framing, and rock-solid working mechanics**.
2. **Author an Analytical Landform & Hydraulic Gorge/Valley Blueprint**:
   - Synthesize a continuous `96×96`–`160×160` `Float32Array` heightfield from directional ridge spines + multi-octave FBM rock strata + smooth $C^2$ carved stream/gorge channels + wide terraced stone/timber building benches + an outer horizon ridge skirt with Mie valley mist.
   - Enforce the exact same **Ban on Circular Bowls & Volcano Pimples** and **Monotonic Hydraulic Head** ($Y_{\text{headpond}} > Y_{\text{sluice}} > Y_{\text{flume}}(s) > Y_{\text{wheel\_top}} > Y_{\text{tailrace\_stream}}$) as Mode A.
   - Render `terrain_blockout.png` (top-down + gorge/valley establishing angle) to verify framing, sightlines, bridge crossings, and hydraulic drop before populating structures.

---

## 2. Phase 1A: Four-Source Real Geospatial Ground-Truth (`scripts/collect_map_data.py`)

Extract real Earth-observation data over the exact locked `[min_lon, min_lat, max_lon, max_lat]` ROI (plus an outer `1.5×–2.0×` background DEM context ring for natural horizon ridges):

1. **Copernicus DEM GLO-30 (`96×96`–`128×128` Core Grid + Context Skirt)**:
   - Sample at fine resolution (`~8–15m` grid spacing via bicubic/bilinear resampling from COG) so real river gorges, saddle ridges, dam embankments, and valley benches are preserved cleanly instead of aliased `24×24` blocks.
   - Export `dem_hillshade.png` (analytical azimuth/altitude hillshade with water level contours marked).
2. **Sentinel-2 L2A True-Color & NDVI**:
   - Export `sentinel2_truecolor.png` (`B04/B03/B02` with `boa_offset` respected) and `ndvi_grid` to see exact water boundaries, dam/road scars, bare rock, and forest density.
3. **OpenStreetMap (Overpass API)**:
   - Extract real `waterway=dam` polygons/ways, `waterway=river` / `natural=water` shorelines, `highway=*` polylines, `bridge=yes` spans, `power=plant|substation`, and `building=*` footprints inside the ROI.
   - Render `osm_over_sentinel2.png` plotting the extracted OSM polylines/polygons directly on top of `sentinel2_truecolor.png` + DEM contours to verify `0.0m` coordinate registration (`+X = East`, `-Z = North`).
4. **ESA WorldCover 10m**:
   - Extract `10` (Forest), `30` (Grassland), `40` (Cropland), `50` (Built-up), `60` (Bare/Rock), `80` (Water) masks to drive biome shading and foliage clustering.

---

## 3. Phase 1B: Living Diorama Spatial Compression (For Agent Life Simulation)

A simulation world for autonomous agents should **not** be a sterile 1:1 civil-CAD survey with `400m` of empty asphalt between buildings, **nor** should it warp the site into an unrecognizable bowl. Apply **Topological-Preserving Diorama Compression**:

1. **Preserve the Topological Invariants (The "Place Signature")**:
   - Keep the **exact compass orientation and curvature** of primary landforms (e.g., if the dam runs NW–SE with a ski-jump spillway on the NW flank, the powerhouse at the SW toe, and the river curving West toward town, preserve every one of those directional and bank-side relationships).
   - Keep the **relative elevation story** (high reservoir behind the embankment, deep tailrace below, terraced hillside town overlooking the river bend).
2. **Piecewise Non-Linear Corridor Compression (`0.35×–0.60×` on Dead Stretch Segments)**:
   - Identify **Activity Hubs** (e.g., Dam Crest Viewpoint, Powerhouse & Switchyard Courtyard, Bridgehead Market/Café Cluster, Riverside Pier, Foothill Homestead/Shrine).
   - Along boring, empty transit road segments *between* hubs, apply smooth monotonic coordinate compression (`0.35×–0.60×`) or pull hubs closer along the real road/river curve so agents walk between social/work nodes in `15–45 seconds` of simulation time.
3. **Hero Landmark & Social Space Emphasis (`1.25×–1.8×` Readability Scale)**:
   - Give hero landmarks and social gathering spots generous, readable courtyards, verandas, steps, seating, and clear sightlines so agent interactions (chatting, trading, inspecting, resting) are visually legible from medium orbit cameras.
4. **Phase 1 Hard Visual Gate (`terrain_vs_reality_audit.png`)**:
   - Render the bare compressed 3D terrain + water planes from top-down and oblique overview alongside `osm_over_sentinel2.png` and real aerial reference photos.
   - **Fail & fix immediately** if the terrain looks like a generic circular pond, if the dam/river orientation disagrees with satellite imagery, or if any synthetic bumps/trenches appear.

---

## 4. Phase 4A: Logical Terrain Grading, Hydraulic Continuity & `0.0m` Roads

1. **Zero Synthetic Rim / Zero Volcano Pad Rule**:
   - **Never** ring an open reservoir edge with an artificial circular wall inside the playable box. Instead, extend a low-cost **outer background DEM skirt** (`1.5×–2.5×` playable width) beyond the walkable boundary and blend distant water/ridges softly into directional Mie horizon mist.
   - **Never** create steep local circular pads (`skirtR = 12m`) under hillside buildings (which produce ugly grey volcano cones). Instead:
     - Place settlement clusters on **natural valley/footslope contours** from the DEM,
     - Grade shared, wide $C^2$-quintic hillside terraces (`blendWidth = 35m–60m`) for multi-building streets, and
     - Absorb remaining local slope inside **architectural stone retaining walls, stepped plinths, or timber stilts (`Nhà sàn`)**.
2. **Continuous End-to-End Hydraulic Monotonicity**:
   - Verify strictly decreasing water surface elevation along every flow path:
     $$Y_{\text{reservoir}} > Y_{\text{spillway\_weir}} > Y_{\text{chute}}(s) > Y_{\text{flip\_bucket / stilling\_basin}} = Y_{\text{tailrace\_river}}$$
   - Clip the upper reservoir plane strictly along the **true 3D dam waterproof face polyline** (never a wrong axis that leaves water overhanging downstream or dry gaps upstream).
   - Connect spillway chutes/flip-buckets directly into a foamy stilling basin / plunge pool continuous with the downstream river mesh — zero dry rock ridges blocking flow!
3. **True-Color Terrain-Integrated Roads (`ROAD_SURFACE_OFFSET = 0.0m`)**:
   - Grade smooth cross-slope benches (`flatHalfW`, quintic smoothstep shoulder `24m–40m`) into the `Float32Array` heightfield LUT; keep separate 3D decks **only** for bridges, dam crests, and piers over water, meeting terrain portals within `Δy <= 0.03m`.
   - Render terrestrial roads, junctions, and courtyard aprons via a high-res world-space `CanvasTexture` (`uRoadOverlayMap`) injected **after** `#include <color_fragment>` (suppressing green terrain vertex tint wherever `roadSample.a > 0.01`) so warm ochre paths, sandstone cobbles, and weathered grey-slate asphalt keep their exact hand-painted colors.
   - **Never render debug route polylines** (e.g. red/cyan `THREE.Line` road graphs) in user-facing or captured views (`visible = false` unless Dev Telemetry is toggled on).
4. **Automated Forensic Junction & Grounding Audit (`audit_junctions.ts` + Multi-Angle Sheet)**:
   - Never trust a single high-altitude overview for terrain-asset collisions. Run a programmatic junction audit + multi-angle close-up sheet verifying `0` flags across:
     - **Bridge / Footbridge Portals**: abutment decks meet graded terrain approaches within `|Δy| <= 0.03m` (no sudden vertical steps).
     - **Road & Trail Freeboard**: `y_road(s) >= y_water(s) + 0.35m` everywhere (zero submerged road segments) and dam/flume parapets sit cleanly above adjacent grass berms (`0` grass poking through road decks).
     - **Foundation, Stilt & Flume Trestle Embedment**: every stone plinth, timber stilt, retaining wall, and flume bent extends `-1.5m .. -5.0m` into solid rock/earth with zero floating gaps.
