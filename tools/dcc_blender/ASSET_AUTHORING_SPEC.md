# Free Guy Clean-Slate DCC Asset & Animation Authoring Specification

This specification governs all 3D models, materials, armatures, and animations authored in **Blender 4.x** (`tools/dcc_blender/blender_asset_pipeline.py`) or procedurally sculpted via `tools/dcc_blender/generate_clean_glb_kit.py` for **1:1 cross-engine reuse across Unity 6 LTS (`6000.0.85f2`) Universal Render Pipeline (URP) and Three.js (`GLTFLoader`)**.

> **Clean-Slate & Dual-Engine Mirroring Rule**: Never export raw runtime meshes from `frontend/src/world3d_nahang/`. `generate_clean_glb_kit.py` writes all 27 deterministic `.glb` models, `KazuoOgaPaletteAtlas.png`, and `asset_kit_manifest.json` simultaneously into `unity_client/Assets/_FreeGuy/Art/{Models,Textures}/` and `frontend/public/ghibli-kit/` (both gitignored to prevent binary repository bloat) so Unity 6 URP (`com.unity.cloud.gltfast`) and Three.js (`GLTFLoader`) render the **exact same `.glb` geometry and gouache palette atlas**.

---

## 1. Coordinate System, Units & Pivot Conventions

| Property | Requirement |
|---|---|
| **Units** | `1.0 unit = 1.0 meter` (`metric`, unit scale `1.0`) |
| **Forward / Up** | `+Z Forward`, `+Y Up`, `+X Right` in glTF 2.0 right-handed local asset space |
| **Ground Pivot** | Local origin `(0, 0, 0)` at **ground contact center** (or **waterline / paddy datum** for floating hulls, pond islets, and rice seedlings) |
| **Architectural Skirt** | All shore/hillside structures (`tay_stilt_house_nha_san`, `powerhouse_220kv`, `gam_river_bridge`, `cultural_craft_pavilion`) MUST extend foundation stilts/piers to `y = -4.5 m` below local `(0, 0, 0)` so buildings never float on 25°–40° Na Hang slopes |
| **Tree, Pole & Shore Skirts** | `ghibli_weeping_willow` and `ghibli_countryside_utility_pole` extend to `y = -2.5 m`; `karst_limestone_boulder`, `ghibli_slender_cypress` (*Cây Cau*), `vn_areca_betel_palm`, `vn_livistona_fan_palm`, and `ghibli_flower_pond_islet_and_steps` extend to `y = -2.0 m`; `vn_banana_grove_fruiting` (`-1.88 m`) and `vn_papaya_fruiting_tree` (`-1.85 m`) extend `<= -1.8 m` below pivot |

---

## 2. Studio Ghibli / Kazuo Oga Gouache Material & Palette Atlas Rules

All static environment, architectural, botanical, vehicle, prop, and character surfaces use `FreeGuy/GhibliGouacheLit` (or `FreeGuy/GhibliFoliageInstanced` / Three.js Kazuo Oga gouache shaders) paired with `512 × 512` `KazuoOgaPaletteAtlas.png`:

- **Roughness clamp**: `roughness >= 0.74` (smoothness `<= 0.26`) — zero plastic or chrome highlights on stone, timber, thatch, foliage, petals, or cloth.
- **Metallic clamp**: `metallic <= 0.08` across all non-water surfaces.
- **glTF 2.0 Top-Left `(0, 0)` UV Origin**: `TEXCOORD_0` uses standard glTF 2.0 top-left `(0, 0)` UV coordinates (`flipY = false` in Three.js `GLTFLoader` / `TextureLoader`; automatically converted via `uv.y = 1 - uv.y` on import by Unity `com.unity.cloud.gltfast`).
- **Primary `4 × 4` Swatch Grid (`128 × 128` px cells in `KazuoOgaPaletteAtlas.png`)**:
  - `(0, 0)` Spring Meadow `#8bc44a` | `(1, 0)` Golden Chartreuse `#a6cf52` | `(2, 0)` Deep Viridian `#348552` | `(3, 0)` Backlit Foliage `#b9e35b`
  - `(0, 1)` Weathered Concrete `#d8d0be` | `(1, 1)` Karst Limestone `#8e938d` | `(2, 1)` Dark Teak Timber `#5e412c` | `(3, 1)` Warm Bamboo `#c7a263`
  - `(0, 2)` Palm Thatch `#b89655` | `(1, 2)` Terracotta Roof `#b85c3e` | `(2, 2)` Industrial Ochre `#d9922e` | `(3, 2)` Oxide Steel `#4d5d6b`
  - `(0, 3)` Tày Indigo Cloth `#293b63` | `(1, 3)` Dao Crimson Trim `#b83232` | `(2, 3)` Warm Skin Tone `#eac09e` | `(3, 3)` Lantern Amber `#ffb65c`
- **Backward-Compatible `64 × 32` px Botanical & Countryside Sub-Swatches** (tucked into outer strips `y = 480..512` and `x = 256..512, y = 384..416`, preserving 100% of existing `(col + 0.5)/4` cell centers):
  - `poppy_scarlet` `#e64536` | `cosmos_coral_pink` `#f2889b` | `daylily_orange` `#f08a2b` | `sunflower_gold` `#f5c63c`
  - `lupine_lavender` `#8974c9` | `blossom_ivory` `#f8faf0` | `sunflower_umber` `#432b1d` | `emerald_rice_blade` `#4aa33e`
  - `willow_chartreuse` `#b2d856` | `cypress_viridian` `#2b6e44` | `mossy_cobble_ochre` `#a8987a` | `weathered_pole_bark` `#4b382a`

---

## 3. Reference Photo Lineage (`docs/na_hang_ghibli_refs/` — 27 Shared `.glb` Assets)

| Clean-Slate Asset (`.glb`) | Reference Folder | Named Articulated / Socket Child Nodes | LOD0 / Target Budget |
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
| `character_ghibli_villager_base.glb` | `docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/` | 24-bone Unity Humanoid + `HeadHatSocket`, `FaceGlassesSocket`, `LeftHandPropSocket`, `RightHandPropSocket`, `BackPackSocket` + spring chains | `3,200 / 1,400 / 480` tris |
| `fauna_water_buffalo.glb` | `docs/na_hang_ghibli_refs/nahang_water_buffalo_dog/` | `HeadPivot`, `TailPivot` | `1,400 / 550 / 180` tris |
| `fauna_mountain_egret.glb` | `docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/` | `WingLeft`, `WingRight` | `640 / 240 / 80` tris |
| `ghibli_daylily_clump.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Ref 2 Totoro*) | `StrapLeafRosette`, `FlowerScapesAndBlooms` | `420–680` tris (`618` tris) |
| `ghibli_sunflower_cluster.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Ref 3 Summer Clouds*) | `SunflowerStalksAndLeaves`, `SunflowerHeads` | `520–800` tris (`776` tris) |
| `ghibli_poppy_cosmos_tapestry.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Ref 6 Howl & Ref 7 Kiki*) | `MeadowFoliageBase`, `WildflowerCorollas` | `650–950` tris (`948` tris) |
| `ghibli_weeping_willow.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Ref 5 Village Creek*) | `GnarledTrunkAndRoots` (`-2.5 m` skirt), `WillowCrownAndCurtains` | `950–1,400` tris (`1,150` tris) |
| `ghibli_slender_cypress.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Vietnamese Cây Cau replacement*) | `TrunkSkirt` (`-2.0 m` skirt), `ArecaCrownshaftAndFronds`, `BetelNutClusters` | `580–850` tris (`810` tris) |
| `ghibli_rice_seedling_row.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Ref 4 Totoro Paddies*) | `SeedlingClumps` (`8` multi-blade `mạ non` clumps, `0.38 m` tall) | `360–520` tris (`448` tris) |
| `ghibli_countryside_utility_pole.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Ref 5 Village*) | `CrossArmsAndInsulators`, `WireSocket_0`, `WireSocket_1`, `WireSocket_2` (`-2.5 m` skirt) | `420–620` tris (`586` tris) |
| `ghibli_flower_pond_islet_and_steps.glb` | `docs/na_hang_ghibli_refs/ghibli_detail_targets/` (*Ref 5, 6, 8, 9*) | `MossyStoneStepsAndCobbles` (`-2.0 m` skirt), `FlowerTurfCushion` | `580–850` tris (`824` tris) |
| `vn_areca_betel_palm.glb` | `docs/na_hang_ghibli_refs/tay_vernacular_village/` (*Cây Cau — Areca catechu*) | `RingedTrunkSkirt` (`-2.0 m` skirt), `ArecaCrownshaftAndFronds`, `BetelNutClusters` | `580–850` tris (`810` tris) |
| `vn_banana_grove_fruiting.glb` | `docs/na_hang_ghibli_refs/tay_vernacular_village/` (*Bụi Chuối Tiêu — Musa balbisiana*) | `ClumpingPseudostemsAndSucker` (`-1.88 m` skirt), `ArchingWindTornPaddleFronds` (`12` fronds), `BananaBunchAndCrimsonBell` (`dao_crimson_trim` `bắp chuối`) | `1,250–1,900` tris (`1,740` tris) |
| `vn_livistona_fan_palm.glb` | `docs/na_hang_ghibli_refs/_area_vibe/` (*Cây Cọ Tuyên Quang — Livistona saribus*) | `CrossHatchedTrunkSkirt` (`-2.0 m` skirt), `PleatedFanFrondRosette` (`16` fan fronds) | `950–1,450` tris (`1,238` tris) |
| `vn_papaya_fruiting_tree.glb` | `docs/na_hang_ghibli_refs/tay_vernacular_village/` (*Cây Đu Đủ Vườn Nhà — Carica papaya*) | `RingedPapayaTrunkSkirt` (`-1.85 m` skirt), `CauliflorousPapayaCluster` (`7` papayas), `PalmateUmbrellaCanopy` (`11` 7-lobed leaves) | `850–1,350` tris (`1,079` tris) |

---

## 4. Foliage Normal Transfer & Vertex Color Packing

Every tree/shrub canopy and botanical blossom/ribbon mesh processed by `blender_asset_pipeline.py` or `generate_clean_glb_kit.py` MUST bake:

1. **Spherized / Upward Gouache Normals**:
   $$\mathbf{n}_{\text{baked}} = \text{normalize}\!\left(0.75 \cdot \frac{\mathbf{p} - \mathbf{c}_{\text{crown}}}{\|\mathbf{p} - \mathbf{c}_{\text{crown}}\|} + 0.25 \cdot (0, 1, 0)\right)$$
   (or upward-blended two-sided cambered ribbon normals on meadow blades, seedlings, and petals), eliminating harsh polygon card self-shadowing and producing soft Kazuo Oga painted clusters under `Cull Back`.
2. **`COLOR_0` (`RGBA` float/byte) Vertex Attributes**:
   - `R`: Interior canopy / ground contact Ambient Occlusion (`0.38` interior core/root -> `1.0` outer crown/petal tips)
   - `G`: Subsurface scattering (`GhibliFoliageInstanced`) or nocturnal window glow mask (`GhibliGouacheLit` when `_UseVertexColorAlbedo = 0.0` — keep `G = 0.0` on non-emissive cross-engine `.glb` assets!)
   - `B`: Per-branch / per-clump wind phase offset `[0..1]`
   - `A`: Leaf/petal tip sway & micro-flutter weight (`0.0` strictly locked at grounded base `y <= 0.0` -> `1.0` at outer petals, rice tips, and cascading willow curtains)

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
