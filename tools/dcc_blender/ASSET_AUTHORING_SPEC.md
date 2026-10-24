# Free Guy Clean-Slate DCC Asset & Animation Authoring Specification

This specification governs all 3D models, materials, armatures, and animations authored in **Blender 4.x** (`tools/dcc_blender/blender_asset_pipeline.py`) or procedurally bootstrapped via `tools/dcc_blender/generate_clean_glb_kit.py` for **Unity 6 LTS (`6000.0.38f1`) Universal Render Pipeline (URP)**.

> **Clean-Slate Rule**: Never export raw runtime meshes from `frontend/src/world3d_nahang/`. All Unity prefabs derive from clean topology, clean UVs, and the curated reference photography under `docs/na_hang_ghibli_refs/` (`<= 5` reference photos per hero object).

---

## 1. Coordinate System, Units & Pivot Conventions

| Property | Requirement |
|---|---|
| **Units** | `1.0 unit = 1.0 meter` (`metric`, unit scale `1.0`) |
| **Forward / Up** | `+Z Forward`, `+Y Up`, `+X Right` in Unity prefab space |
| **Ground Pivot** | Local origin `(0, 0, 0)` at **ground contact center** (or **waterline** for floating hulls/rafts) |
| **Architectural Skirt** | All shore/hillside structures (`tay_stilt_house_nha_san`, `powerhouse_220kv`, `gam_river_bridge`, `cultural_craft_pavilion`) MUST extend foundation stilts/piers to `y = -4.5 m` below local `(0, 0, 0)` so buildings never float on 25°–40° Na Hang slopes |
| **Rock Embed Skirt** | Karst boulders (`karst_limestone_boulder`) extend to `y = -2.0 m` below pivot |

---

## 2. Studio Ghibli / Kazuo Oga Gouache Material Rules

All static environment, architectural, vehicle, prop, and character surfaces use `FreeGuy/GhibliGouacheLit` (or `FreeGuy/GhibliFoliageInstanced`) paired with `KazuoOgaPaletteAtlas.png`:

- **Roughness clamp**: `roughness >= 0.74` (smoothness `<= 0.26`) — zero plastic or chrome highlights on stone, timber, thatch, foliage, or cloth.
- **Metallic clamp**: `metallic <= 0.08` across all non-water surfaces.
- **Palette Atlas Layout (`4 × 4` UV swatches in `KazuoOgaPaletteAtlas.png`)**:
  - `(0, 0)` Spring Meadow `#8bc44a` | `(1, 0)` Golden Chartreuse `#a6cf52` | `(2, 0)` Deep Viridian `#348552` | `(3, 0)` Backlit Foliage `#b9e35b`
  - `(0, 1)` Weathered Concrete `#d8d0be` | `(1, 1)` Karst Limestone `#8e938d` | `(2, 1)` Dark Teak Timber `#5e412c` | `(3, 1)` Warm Bamboo `#c7a263`
  - `(0, 2)` Palm Thatch `#b89655` | `(1, 2)` Terracotta Roof `#b85c3e` | `(2, 2)` Industrial Ochre `#d9922e` | `(3, 2)` Oxide Steel `#4d5d6b`
  - `(0, 3)` Tày Indigo Cloth `#293b63` | `(1, 3)` Dao Crimson Trim `#b83232` | `(2, 3)` Warm Skin Tone `#eac09e` | `(3, 3)` Lantern Amber `#ffb65c`

---

## 3. Reference Photo Lineage (`docs/na_hang_ghibli_refs/`)

| Clean-Slate Asset (`.glb`) | Reference Folder (`<= 5` photos) | Named Articulated Child Nodes | LOD0 / LOD1 / LOD2 Budget |
|---|---|---|---|
| `cfrd_dam_spillway.glb` | `docs/na_hang_ghibli_refs/cfrd_dam_spillway/` | `RadialGateArm_0..3` | `4,800 / 1,800 / 600` tris |
| `powerhouse_220kv.glb` | `docs/na_hang_ghibli_refs/powerhouse_220kv/` | `TransformerBay_0..2`, `GantryTower` | `4,200 / 1,600 / 500` tris |
| `gam_river_bridge.glb` | `docs/na_hang_ghibli_refs/gam_river_bridge/` | `ArchSpan`, `DeckRoadway` | `2,800 / 1,100 / 400` tris |
| `tay_stilt_house_nha_san.glb` | `docs/na_hang_ghibli_refs/tay_vernacular_village/` | `WindowGlowPane`, `StairFlight` | `2,400 / 950 / 320` tris |
| `floating_fish_raft.glb` | `docs/na_hang_ghibli_refs/floating_village_boats/` | `PontoonDeck`, `LanternPost` | `1,600 / 650 / 220` tris |
| `tay_waterwheel_cluster.glb` | `docs/na_hang_ghibli_refs/tay_dao_cultural_props/` | `WaterwheelRotor` | `2,200 / 850 / 280` tris |
| `cultural_craft_pavilion.glb` | `docs/na_hang_ghibli_refs/ruou_men_la_distillery/`, `shan_tuyet_tea_and_bees/` | `DistilleryStill`, `TeaRoaster` | `2,200 / 850 / 280` tris |
| `foliage_broadleaf_canopy.glb` | `docs/na_hang_ghibli_refs/_area_vibe/` | `CanopyCrown`, `Trunk` | `900 / 360 / 64` tris |
| `foliage_bamboo_shan_tea.glb` | `docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees/` | `BambooCulms`, `LeafClusters` | `750 / 280 / 48` tris |
| `karst_limestone_boulder.glb` | `docs/na_hang_ghibli_refs/_roi_target/` | `BoulderBody` | `480 / 180 / 60` tris |
| `vehicle_wooden_motorboat.glb` | `docs/na_hang_ghibli_refs/floating_village_boats/` | `Canopy`, `PropellerShaft` | `1,200 / 480 / 160` tris |
| `vehicle_mountain_scooter.glb` | `docs/na_hang_ghibli_refs/gam_river_bridge/` | `WheelFront`, `WheelRear`, `SteeringFork`, `HeadlightCone` | `1,400 / 560 / 180` tris |
| `character_ghibli_villager_base.glb` | `docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/` | 24-bone Unity Humanoid (`Hips -> Spine -> Chest -> Neck -> Head` + `Jaw`, `EyeL/R`, bilateral `Shoulder -> UpperArm -> LowerArm -> Hand`, bilateral `UpperLeg -> LowerLeg -> Foot -> Toes`) + `HeadHatSocket`, `FaceGlassesSocket`, `LeftHandPropSocket`, `RightHandPropSocket`, `BackPackSocket` + spring chains | `3,200 / 1,400 / 480` tris |
| `fauna_water_buffalo.glb` | `docs/na_hang_ghibli_refs/nahang_water_buffalo_dog/` | `HeadPivot`, `TailPivot` | `1,400 / 550 / 180` tris |
| `fauna_mountain_egret.glb` | `docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/` | `WingLeft`, `WingRight` | `640 / 240 / 80` tris |

---

## 4. Foliage Normal Transfer & Vertex Color Packing

Every tree/shrub canopy mesh processed by `blender_asset_pipeline.py` or `generate_clean_glb_kit.py` MUST bake:

1. **Spherized Gouache Normals**:
   $$\mathbf{n}_{\text{baked}} = \text{normalize}\!\left(0.75 \cdot \frac{\mathbf{p} - \mathbf{c}_{\text{crown}}}{\|\mathbf{p} - \mathbf{c}_{\text{crown}}\|} + 0.25 \cdot (0, 1, 0)\right)$$
   eliminating harsh polygon card self-shadowing and producing soft Kazuo Oga cloud-like leaf clusters.
2. **`COLOR_0` (`RGBA` float/byte) Vertex Attributes**:
   - `R`: Interior canopy Ambient Occlusion (`0.35` interior core -> `1.0` outer crown tips)
   - `G`: Subsurface scattering / backlit chartreuse rim mask (`0.0` trunk -> `1.0` thin outer leaves)
   - `B`: Per-branch wind phase offset `[0..1]`
   - `A`: Leaf tip micro-flutter weight (`0.0` rigid trunk/branch -> `1.0` outer leaf tips)

---

## 5. Humanoid Character Rig & Consolidated 7D Appearance Sockets

`character_ghibli_villager_base.glb` follows Unity Mecanim **Humanoid** 24-bone standards consolidated 1:1 with the Three.js Character Studio (`CharacterStudioContracts.ts`) and FastAPI v2 `PersonaAppearance3D`:

- **Core 24-Bone Anatomical Hierarchy (sole plane flush at `y = 0.000 m`)**:
  - Axial & Facial: `Hips -> Spine -> Chest -> Neck -> Head` (`Head -> Jaw, EyeL, EyeR`)
  - Upper Limbs: `Chest -> LeftShoulder -> LeftUpperArm -> LeftLowerArm -> LeftHand`, `Chest -> RightShoulder -> RightUpperArm -> RightLowerArm -> RightHand`
  - Lower Limbs & Upturned Slipper Roll: `Hips -> LeftUpperLeg -> LeftLowerLeg -> LeftFoot -> LeftToes`, `Hips -> RightUpperLeg -> RightLowerLeg -> RightFoot -> RightToes`
- **Attachment Sockets (driven by `CharacterAppearanceBinder.cs` from `PersonaAppearance3D` / `PersonaAppearancePayload`)**:
  - `HeadHatSocket` (child of `Head`): `none | khan_do_dao_turban | dao_ritual_crown | khan_cham_tay | conical_non_la | engineer_helmet | skipper_visored_cap | sun_hat` (plus legacy aliases `evn_hard_hat | non_la_conical | canvas_sun_hat | tay_indigo_headscarf | red_dao_headdress | traditional_khan_xep | captain_non_la | tay_bamboo_hat | artist_beret | baker_kerchief`)
  - `FaceGlassesSocket` (child of `Head`): eyewear toggle (`has_glasses` / `round_wire | safety_clear | none`)
  - `LeftHandPropSocket` (child of `LeftHand`) & `RightHandPropSocket` (child of `RightHand`): `none | dan_tinh_lute | shan_tea_gui_basket | bamboo_flute_sao | phin_coffee_tray | dam_clipboard_gauge | woven_brocade_basket | hv_insulated_meter | bamboo_fish_trap | coiled_mooring_rope | plein_air_sketchbook | school_satchel_pinwheel | bamboo_wine_ladle | dao_drum_beater_bell | loom_shuttle_beater | forging_tongs_hammer | tea_roasting_paddle` (plus legacy aliases `clipboard | tea_basket | fishing_net | bamboo_pole | lantern | camera`)
  - `BackPackSocket` (child of `Chest`): woven bamboo `Gùi` tea-harvest back-basket (`shan_tea_gui_basket`) & highland school satchel (`school_satchel_pinwheel`)
- **Consolidated Attire Styles**:
  - `tay_cham_indigo_tunic | dao_do_ceremonial_tunic | dao_shaman_ritual_robe | shan_tea_harvester_tunic | evn_inspector_vest | hv_grid_coveralls | barista_linen_apron | river_fisher_shirt | skipper_life_vest | plein_air_smock | school_scarf_uniform` (plus legacy aliases)
- **Secondary Motion Chains (`SpringBoneJobs.cs` & `VillagerAnimatorDriver.cs`)**:
  - `HeadscarfTail_0..1`, `SashTail_0..1`, `TunicHemFront`, `TunicHemBack`, `ApronHem_0..1` evaluated in zero-GC Burst `IJobParallelFor` with character velocity inertia, traveling wind gusts (`WindField.SampleTravelingWindGust`), and thigh/torso sphere anti-clipping.
