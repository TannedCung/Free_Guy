"""Na Hang 31-villager character catalog & concrete hero vertical-slice targets.

Loads the 23 corner villagers directly from the canonical single-source JSON
`packages/regions/na_hang/ghibli_villagers_every_corner.json` and combines them with
the 8 core signature heroes (matching `HeroPersonasCatalog.ts`) to expose all 31
Na Hang villagers plus curated hero vertical-slice specifications backed by
`docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/`.
"""

from __future__ import annotations

import json
from pathlib import Path

from tools.character_pipeline.models import CharacterTargetSpec

STUDIO_GHIBLI_NEGATIVE_PROMPT = (
    "photorealistic pore skin, glossy plastic, metallic chrome reflection, "
    "anime hyper-sexualized proportions, modern western streetwear, floating detached props, "
    "asymmetric twisted pose, cropped legs, missing feet, noisy background"
)

# Canonical 8 core signature heroes (mirroring HeroPersonasCatalog.ts CORE_HERO_PERSONAS)
_CORE_SIGNATURE_HEROES: tuple[dict[str, object], ...] = (
    {
        "id": "nahang_evn_inspector",
        "name": "Kỹ sư Minh",
        "fullName": "Kỹ sư Trần Quang Minh",
        "occupation": "EVN Tuyên Quang Dam & Spillway Inspector",
        "culture": "evn_staff",
        "ageTier": "adult",
        "heightM": 1.76,
        "bodyBuild": "athletic",
        "hatType": "evn_hard_hat",
        "attireStyle": "evn_inspector_vest",
        "primaryClothHex": "#52687a",
        "secondaryClothHex": "#d98c2b",
        "accentClothHex": "#f4ecd8",
        "heldProp": "dam_clipboard_gauge",
        "refs": [],
    },
    {
        "id": "nahang_tay_weaver",
        "name": "Bà Liên",
        "fullName": "Bà Nông Thị Liên",
        "occupation": "Tày Brocade Elder & Master Weaver (Khăn Chàm)",
        "culture": "tay",
        "ageTier": "elder",
        "heightM": 1.52,
        "bodyBuild": "plump",
        "hatType": "khan_cham_tay",
        "attireStyle": "tay_cham_indigo_tunic",
        "primaryClothHex": "#2b3d5c",
        "secondaryClothHex": "#b8553d",
        "accentClothHex": "#f4ecd8",
        "heldProp": "woven_brocade_basket",
        "refs": ["docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_01.jpg"],
        "hero_vertical_slice": True,
        "custom_prompt": (
            "Full-body A-pose 3D character turnaround of Bà Liên, a warm Tày highland elder master "
            "weaver from Na Hang, Vietnam, in Studio Ghibli matte hand-painted gouache style. "
            "Wearing traditional five-panel side-slit deep-indigo Áo chàm tunic, folded indigo "
            "Khăn chàm headscarf over silver-streaked chignon bun, wide black woven waist sash, "
            "silver Kiềng cổ neck torque, loose indigo trousers, and upturned embroidered Tày cloth "
            "slippers resting flat on the ground plane. Round wire spectacles, gentle smile, matte "
            "fabric shading, symmetrical arms at 35-degree A-pose, clean solid neutral backdrop."
        ),
    },
    {
        "id": "nahang_grid_tech",
        "name": "Anh Tuấn",
        "fullName": "Anh Lê Quốc Tuấn",
        "occupation": "220kV Switchyard & Powerhouse Grid Engineer",
        "culture": "evn_staff",
        "ageTier": "adult",
        "heightM": 1.70,
        "bodyBuild": "athletic",
        "hatType": "evn_hard_hat",
        "attireStyle": "hv_grid_coveralls",
        "primaryClothHex": "#445a6f",
        "secondaryClothHex": "#4d382a",
        "accentClothHex": "#e6a43e",
        "heldProp": "hv_insulated_meter",
        "refs": [],
    },
    {
        "id": "nahang_barista",
        "name": "Chị Hương",
        "fullName": "Chị Hoàng Thu Hương",
        "occupation": "La Cà Quán Lakeview Café Barista",
        "culture": "highland_villager",
        "ageTier": "adult",
        "heightM": 1.61,
        "bodyBuild": "slender",
        "hatType": "none",
        "attireStyle": "barista_linen_apron",
        "primaryClothHex": "#4c6d45",
        "secondaryClothHex": "#f3ebd7",
        "accentClothHex": "#9a6c44",
        "heldProp": "phin_coffee_tray",
        "refs": [],
    },
    {
        "id": "nahang_fisherman",
        "name": "Ông Páo",
        "fullName": "Ông Ma Văn Páo",
        "occupation": "Làng Chài Sông Gâm Fisherman (Nón Lá)",
        "culture": "tay",
        "ageTier": "elder",
        "heightM": 1.62,
        "bodyBuild": "stocky",
        "hatType": "non_la_conical",
        "attireStyle": "river_fisher_shirt",
        "primaryClothHex": "#507867",
        "secondaryClothHex": "#cfb782",
        "accentClothHex": "#b5965a",
        "heldProp": "bamboo_fish_trap",
        "refs": [],
    },
    {
        "id": "nahang_boat_skipper",
        "name": "Anh Đức",
        "fullName": "Anh Nguyễn Minh Đức",
        "occupation": "Na Hang Tourist Boat Skipper",
        "culture": "highland_villager",
        "ageTier": "adult",
        "heightM": 1.73,
        "bodyBuild": "stocky",
        "hatType": "skipper_visored_cap",
        "attireStyle": "skipper_life_vest",
        "primaryClothHex": "#f3ebd7",
        "secondaryClothHex": "#b8553d",
        "accentClothHex": "#2d767c",
        "heldProp": "coiled_mooring_rope",
        "refs": [],
    },
    {
        "id": "nahang_sketch_artist",
        "name": "Cô Mai",
        "fullName": "Cô Vũ Thanh Mai",
        "occupation": "Na Hang Plein-Air Landscape Painter",
        "culture": "highland_villager",
        "ageTier": "adult",
        "heightM": 1.61,
        "bodyBuild": "slender",
        "hatType": "canvas_sun_hat",
        "attireStyle": "plein_air_smock",
        "primaryClothHex": "#d6a046",
        "secondaryClothHex": "#2d767c",
        "accentClothHex": "#b8553d",
        "heldProp": "plein_air_sketchbook",
        "refs": [],
    },
    {
        "id": "nahang_tay_schoolchild",
        "name": "Bé Hà",
        "fullName": "Bé Nông Thu Hà",
        "occupation": "Tày Valley Highland Student",
        "culture": "tay",
        "ageTier": "child",
        "heightM": 1.26,
        "bodyBuild": "slender",
        "hatType": "none",
        "attireStyle": "school_scarf_uniform",
        "primaryClothHex": "#f3ebd7",
        "secondaryClothHex": "#b8553d",
        "accentClothHex": "#2b3d5c",
        "heldProp": "school_satchel_pinwheel",
        "refs": [],
    },
)

_HERO_OVERRIDES: dict[str, dict[str, object]] = {
    "south2_homestead_grandmother": {
        "culture": "red_dao",
        "hero_vertical_slice": True,
        "refs": [
            "docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_02.jpg",
            "docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_03.jpg",
        ],
        "custom_prompt": (
            "Full-body A-pose 3D character turnaround of Bà Hoa, a cheerful Red Dao (Dao Đỏ) "
            "festival matriarch from Na Hang, Tuyên Quang, Vietnam, in Studio Ghibli matte "
            "hand-painted gouache style. Wearing a wide folded scarlet Khăn đỏ turban with "
            "black-and-white striped arch band and crimson yarn ear tassels, deep-indigo "
            "ceremonial tunic trimmed with 18 crimson wool collar pom-poms (chùm bông đỏ), "
            "7 embossed square silver chest clasps (nẹp bạc), intricate red-white-gold geometric "
            "cross-stitch lapels and striped cuffs, dark indigo trousers, and soft cloth shoes "
            "resting flat at y=0. Warm expressive smile, symmetrical arms at 35-degree A-pose, "
            "matte gouache textiles (no glossy plastic), solid neutral studio background."
        ),
    },
}


def find_repo_root(start: Path | None = None) -> Path:
    """Walk upward from `start` to locate the Free Guy repository root."""
    cur = (start or Path(__file__)).resolve()
    for parent in (cur, *cur.parents):
        if (parent / "packages" / "regions" / "na_hang").is_dir():
            return parent
    return Path.cwd().resolve()


def _resolve_ref_photos(rel_paths: list[str], repo_root: Path) -> list[str]:
    """Resolve reference photo paths against either the worktree or main git checkout."""
    resolved: list[str] = []
    main_repo_root: Path | None = None
    git_entry = repo_root / ".git"
    if git_entry.is_file():
        # git worktree file points to `<main>/.git/worktrees/<name>`
        txt = git_entry.read_text(encoding="utf-8", errors="ignore")
        if "gitdir:" in txt:
            gitdir = Path(txt.split("gitdir:", 1)[1].strip())
            if gitdir.parent.name == "worktrees":
                main_repo_root = gitdir.parent.parent.parent

    for rel in rel_paths:
        p = repo_root / rel
        if p.is_file():
            resolved.append(str(p))
        elif main_repo_root and (main_repo_root / rel).is_file():
            resolved.append(str(main_repo_root / rel))
        else:
            resolved.append(rel)
    return resolved


def _infer_culture(attire_style: str, hat_type: str) -> str:
    lower = f"{attire_style} {hat_type}".lower()
    if "dao" in lower or "khan_do" in lower:
        return "red_dao"
    if "tay" in lower or "cham" in lower or "shan" in lower:
        return "tay"
    if "evn" in lower or "hv_grid" in lower or "engineer" in lower:
        return "evn_staff"
    return "highland_villager"


def _default_prompt(entry: dict[str, object]) -> str:
    return (
        f"Full-body A-pose 3D character turnaround of {entry['name']} ({entry['occupation']}) "
        f"from Na Hang highland valley, Vietnam, in Studio Ghibli Kazuo Oga matte gouache style. "
        f"Age tier: {entry['ageTier']}, build: {entry['bodyBuild']}, height: {entry['heightM']}m. "
        f"Headgear: {entry['hatType']}, attire: {entry['attireStyle']} "
        f"(primary {entry['primaryClothHex']}, secondary {entry['secondaryClothHex']}, "
        f"accent {entry['accentClothHex']}). Symmetrical arms at 35-degree A-pose, both feet "
        f"flat on y=0 ground plane, no held props fused to hands, clean matte fabric shading."
    )


def load_na_hang_cast(repo_root: Path | None = None) -> list[CharacterTargetSpec]:
    """Load all 31 Na Hang villagers (8 core signature + 23 all-corner villagers)."""
    root = find_repo_root(repo_root)
    specs: list[CharacterTargetSpec] = []

    for core in _CORE_SIGNATURE_HEROES:
        refs = _resolve_ref_photos(list(core.get("refs", [])), root)  # type: ignore[arg-type]
        specs.append(
            CharacterTargetSpec(
                character_id=str(core["id"]),
                display_name=str(core["name"]),
                full_name=str(core["fullName"]),
                role_title=str(core["occupation"]),
                culture_group=str(core["culture"]),
                height_m=float(core["heightM"]),  # type: ignore[arg-type]
                age_tier=str(core["ageTier"]),
                body_build=str(core["bodyBuild"]),
                headgear=str(core["hatType"]),
                attire_style=str(core["attireStyle"]),
                primary_color_hex=str(core["primaryClothHex"]),
                secondary_color_hex=str(core["secondaryClothHex"]),
                accent_color_hex=str(core["accentClothHex"]),
                held_prop=str(core["heldProp"]),
                concept_prompt=str(core.get("custom_prompt") or _default_prompt(core)),
                negative_prompt=STUDIO_GHIBLI_NEGATIVE_PROMPT,
                reference_photos=refs,
                is_hero_vertical_slice=bool(core.get("hero_vertical_slice", False)),
            )
        )

    corner_json = root / "packages" / "regions" / "na_hang" / "ghibli_villagers_every_corner.json"
    if corner_json.is_file():
        payload = json.loads(corner_json.read_text(encoding="utf-8"))
        for raw in payload.get("villagers", []):
            cid = str(raw["id"])
            override = _HERO_OVERRIDES.get(cid, {})
            culture = str(
                override.get(
                    "culture",
                    _infer_culture(str(raw.get("attireStyle", "")), str(raw.get("hatType", ""))),
                )
            )
            refs = _resolve_ref_photos(list(override.get("refs", [])), root)  # type: ignore[arg-type]
            specs.append(
                CharacterTargetSpec(
                    character_id=cid,
                    display_name=str(raw["name"]),
                    full_name=str(raw.get("fullName", raw["name"])),
                    role_title=str(raw.get("occupation", "Na Hang Villager")),
                    culture_group=culture,
                    height_m=float(raw.get("heightM", 1.62)),
                    age_tier=str(raw.get("ageTier", "adult")),
                    body_build=str(raw.get("bodyBuild", "average")),
                    headgear=str(raw.get("hatType", "none")),
                    attire_style=str(raw.get("attireStyle", "tay_cham_indigo_tunic")),
                    primary_color_hex=str(raw.get("primaryClothHex", "#2e466f")),
                    secondary_color_hex=str(raw.get("secondaryClothHex", "#c4453a")),
                    accent_color_hex=str(raw.get("accentClothHex", "#f0e8d6")),
                    held_prop=str(raw.get("heldProp", "none")),
                    concept_prompt=str(override.get("custom_prompt") or _default_prompt(raw)),
                    negative_prompt=STUDIO_GHIBLI_NEGATIVE_PROMPT,
                    reference_photos=refs,
                    is_hero_vertical_slice=bool(override.get("hero_vertical_slice", False)),
                )
            )

    return specs


def get_character_target(
    character_id: str,
    repo_root: Path | None = None,
) -> CharacterTargetSpec:
    """Look up a single character target by canonical ID."""
    cast = load_na_hang_cast(repo_root=repo_root)
    for spec in cast:
        if spec.character_id == character_id:
            return spec
    available = ", ".join(s.character_id for s in cast[:8])
    raise KeyError(f"Unknown character_id '{character_id}'. Examples: {available} ...")


def get_hero_vertical_slice_targets(
    repo_root: Path | None = None,
) -> list[CharacterTargetSpec]:
    """Return curated concrete hero vertical-slice targets (Red Dao woman & Tày weaver)."""
    return [s for s in load_na_hang_cast(repo_root=repo_root) if s.is_hero_vertical_slice]
