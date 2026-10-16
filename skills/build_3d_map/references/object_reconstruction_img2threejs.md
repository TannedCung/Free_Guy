# Phase 3: Reference-Image Object Reconstruction (`<= 5` Downloaded Photos, `img2threejs` Pipeline)

Read this reference before building any hero landmark, civil structure (dam, spillway, powerhouse, bridge), vernacular building, or regional vehicle/prop.

Inspired directly by **[`img2threejs`](https://github.com/img2threejs/img2threejs)** (*reconstruction-by-code with staged sculpting passes and multi-angle AI-vision self-correction*), never one-shot or guess a 3D object from text descriptions alone.

---

## 1. Step 1: Download At Most 5 Real Reference Images (`<= 5` per Hero Object)

For every hero object inside the locked ROI (typically `4–8` hero archetypes per map — e.g., main dam & spillway complex, hydroelectric powerhouse & switchyard, river bridge, local vernacular house/shop, shrine/gate, regional boat/vehicle):

1. **Search & Download (`scripts/fetch_object_refs.py`)**:
   - Download **at most 5 high-clarity real-world reference photos** (`1` primary hero angle + `2–4` complementary structural/close-up angles) into:
     `docs/<map_slug>_refs/<object_id>/ref_01.jpg` .. `ref_05.jpg` (hard cap: **`<= 5` images per object**).
   - Verify each downloaded image is valid and inspect **every image via `read_file`** (multimodal vision) before writing any geometry code.
2. **State Unseen Sides Explicitly**:
   - When reference photos show only `1–3` sides of an asymmetric structure, infer unseen faces from engineering/architectural symmetry and explicitly note inferred faces in the spec rather than inventing random shapes.
3. **Mode B Exception — Original Imaginary / Concept Ghibli Scenes**:
   - When building an **imaginary world** (e.g., a sunlit gorge waterwheel sawmill & trip-hammer forge), **do not waste time nitpicking minor 2D concept sketch variations or ornament counts**.
   - Instead, optionally inspect `<= 3–5` real functional craft/mechanism photos (e.g., overshot wooden waterwheel buckets, timber crown-and-lantern gear trains, reciprocating sash frame-saws, cam-wiper helve trip-hammers, hinged leather forge bellows) strictly to ground **honest load-bearing joinery and working kinematics**, and prioritize **convincing 3D Ghibli craft, complete inspectable interiors (Zero Empty Shells — see `references/coupled_mechanics_and_cutaway.md`), crisp close-up materials, and rock-solid mechanics**.

---

## 2. Step 2: Mandatory `DetailInventory` & `ObjectSculptSpec` (Before Any Code)

Before writing Three.js / `.gltf` geometry for `<object_id>`, write a structured spec (`docs/<map_slug>_refs/<object_id>/sculpt_spec.json` or TypeScript `ObjectSculptSpec` constant) covering:

1. **Macro Proportions & Slope/Angle Measurements**:
   - Bounding dimensions `(widthM, heightM, depthM)` and key structural angles measured directly from the photos (e.g., for Tuyên Quang / Na Hang CFRD Dam: *sloped rockfill downstream embankment ~1:1.4 slope with horizontal berms & white slope lettering, reinforced-concrete upstream waterproof slab, non-overflow crest road with parapets & lamp posts, and a separate flank radial-gate weir + long inclined concrete ski-jump spillway chute (`dốc nước`) — NEVER a vertical gravity wall with 4 center gates!*).
2. **`topologyClass` Selection per Sub-Assembly** (prevents "Box-Soup Syndrome"):
   - Classify every component's true geometric topology before choosing primitives:
     - `sloped-prism / lofted-embankment`: trapezoidal cross-section extrusion (`ExtrudeGeometry` or indexed profile loft) for rockfill dams, retaining walls, battered piers, and pitched hip/gable roofs.
     - `swept-channel / curved-ribbon`: profile swept along a 3D curve for spillway chutes, ski-jump flip-buckets, upturned temple eaves, boat hulls, and aqueduct flumes.
     - `lathe / cylindrical`: turned columns, stilts (`cột nhà sàn`), waterwheel hubs, lanterns, insulators.
     - `instanced-repetition`: roof tile courses, balcony balusters, transmission truss bays, spillway gate piers, stair treads, stilt arrays.
3. **Complete `detailInventory` (100% Code-Mapped)**:
   - Enumerate the **5–12 strongest identity-defining features** visible in the `<= 5` photos (e.g., radial Tainter gate arms, flip-bucket lip & training walls, 220kV takeoff gantry & transformer bays, 8 timber stilts + notched wooden stair + woven bamboo wall panels + drying maize, bridge box-girder haunches & guardrails).
   - **Hard Rule (`img2threejs`)**: Prose-only descriptions are prohibited — **every item in `detailInventory` must map 1:1 to a named `THREE.Group` / mesh component or procedural texture override** in the builder code.
4. **Runtime Pivots, Sockets & Grounding**:
   - Define named hierarchy nodes (`THREE.Group`) for animated parts (e.g., `gateLeaf`, `wheelRotor`, `boatHull`, `wingLeft`/`wingRight`, `lanternGlow`), entrance `doorwaySocket`, and deep slope-safe foundation skirts (`y = -5m .. 0m`) so hillside seating never floats.

---

## 3. Step 3: Staged Procedural Build Passes (`create<Object>Model()`)

Build each hero object as a clean, deterministic TypeScript `THREE.Group` factory (or Python `.gltf` builder) in **4 progressive passes**:

1. **Pass 1 — `Blockout`**: Establish exact overall silhouette, aspect ratios, slope angles, and primary volume relationships.
2. **Pass 2 — `Structural`**: Refine into proper articulated sub-assemblies (`THREE.Group` hierarchy), trusses, piers, stilts, stairs, roof overhangs, and mechanical joints.
3. **Pass 3 — `Form & Strong Detail`**: Add every cataloged item from `detailInventory` — bevels, trim boards, railings, spillway training walls, radial gates, window mullions/shutters, signage, awnings, and cultural ornament.
4. **Pass 4 — `Ghibli Material & Weathering`**: Apply harmonized Studio Ghibli matte finishes (`roughness >= 0.74`, `metalness <= 0.08`), hand-painted/procedural surface grain (weathered concrete joints, warm timber planks, aged clay tiles, moss/waterline staining), and warm emissive window/lantern nodes for dusk/night.
   - *Open CC0 Assets*: Only use CC0 `.glb` props for minor secondary dressing if they pass the Ghibli palette/roughness gate (`roughness >= 0.74`, `skins` stripped, inner `normalizedNode` dual-axis bounded). **Never** substitute generic CC0 assets for hero regional landmarks!

---

## 4. Step 4: 4-Angle Turntable & Comparison Sheet Vision Gate (`Stage 4 Review`)

**A single front view hides broken depth, flat backs, and floating attachments.** Before placing any hero object into the world map:

1. **Render Isolated 4-Azimuth Turntable + Hero Match View**:
   - Render `<object_id>` in a clean neutral-lit turntable harness at **`0°` (front), `90°` (right), `180°` (rear), `270°` (left)** plus the **reference camera angle**, and composite them beside the downloaded reference photos into `docs/<map_slug>_captures/cmp_<object_id>.png`.
2. **Deterministic + Multimodal Vision Self-Correction Loop**:
   - Check bounding dimensions, zero self-intersections/floating sub-parts, and inspect `cmp_<object_id>.png` with `read_file`.
   - **Fail Closed**: Even if the model "compiles cleanly", **block progression and refine the code** if proportions are squashed, if structural topology was simplified into boxes, or if any strong detail from `detailInventory` is missing or unreadable!
   - Iterate (up to 3 sculpt-render-compare loops per hero object) until the 3D model unmistakably captures the real object's character under the Studio Ghibli art direction.
