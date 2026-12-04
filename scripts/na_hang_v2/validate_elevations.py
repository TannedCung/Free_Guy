#!/usr/bin/env python3
"""Na Hang V2 — terrain-contact, road-integrity, character, weather, UX, performance & lighting validator.

Geometry facts are produced by the REAL TS world core (`node world_probe.ts elev`); checks #9 and #11–#14 also
audit the TypeScript sources for the required systems. Usage: python3 scripts/na_hang_v2/validate_elevations.py [--upto N]

  #1  road cross-sections flush on the terrain (ROAD_SURFACE_OFFSET = 0, |terrain - profile| <= 0.15 m, dry)
  #2  bridge / dam-crest portals coplanar with the terrain road (<= 0.05 m)
  #3  building plinths anchored >= 1.5 m below the lowest footprint corner
  #4  signatures & fauna grounded (terrestrial on terrain, aquatic in water)
  #5  persona route steps dry & flush (walkable == terrain or bridge deck; on a road)
  #6  coplanar junctions (dy = 0.00 m)
  #7  interior dead ends end in flat turnarounds (|dy| <= 0.25 m for 14 m); map-boundary ends follow the DEM (<= 0.60 m)
  #8  no highway cut-over: secondaries only touch the primary at junctions
  #9  +50 % living-creature boost + monotonic scale hierarchy
  #10 8 distinct personas across 7 dimensions (height range >= 0.45 m, build 0.74–1.36, dry spawns)
  #11 diurnal (4) + 12 weather states + sub-systems + smooth transitions
  #12 spatial UI/UX & camera choreography symbols
  #13 60 FPS performance symbols
  #14 cinematic light engineering symbols
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = ROOT / "frontend/src/world3d_v2"
errors: list[str] = []
passes: list[str] = []


def check(ok: bool, msg: str) -> None:
    (passes if ok else errors).append(msg)


def src(name: str) -> str:
    p = SRC / name
    return p.read_text() if p.exists() else ""


def symbols(file: str, names: list[str], tag: str) -> None:
    text = src(file)
    for n in names:
        check(n in text, f"{tag} `{n}` present in {file}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upto", type=int, default=14)
    args = ap.parse_args()
    out = HERE / ".cache/elev.json"
    out.parent.mkdir(exist_ok=True)
    subprocess.run(["node", str(HERE / "world_probe.ts"), "elev", str(out)], check=True, capture_output=True)
    E = json.loads(out.read_text())
    U = args.upto

    # 1
    check(E["ROAD_SURFACE_OFFSET"] == 0, "[1] ROAD_SURFACE_OFFSET == 0.0")
    bad = []
    for s in E["sections"]:
        dev = max(abs(t - s["profile"]) for t in s["terrain"])
        flush = max(abs(w - t) for w, t in zip(s["walk"], s["terrain"]))
        if dev > 0.15 or flush > 1e-6 or any(s["water"]):
            bad.append((s["road"], s["station"], round(dev, 3)))
    check(len(E["sections"]) >= 200, f"[1] {len(E['sections'])} road cross-sections sampled (>= 200)")
    check(not bad, f"[1] cross-sections flush & dry ({len(bad)} bad) {bad[:6]}")
    # 2
    for p in E["portals"]:
        d = abs(p["terrainAtPortal"] - p["deckY"])
        check(d <= 0.05, f"[2] portal {p['id']} deck {p['deckY']:.2f} vs terrain road {p['terrainAtPortal']:.3f} (|dy| {d:.3f} <= 0.05)")
    # 3
    for p in E["plinths"]:
        check(p["plinthBottom"] <= p["minCorner"] - 1.5, f"[3] plinth {p['id']} bottom {p['plinthBottom']:.2f} <= min corner {p['minCorner']:.2f} - 1.5")
    # 4 (re-uses Phase 2.2 facts for fauna/signatures)
    facts = json.loads((HERE / ".cache/facts.json").read_text()) if (HERE / ".cache/facts.json").exists() else {"fauna": []}
    grounded = sum(1 for g in facts["fauna"] if g["behavior"] in ("herd", "troop") and all(not p["water"] for p in g["points"]))
    aquatic = sum(1 for g in facts["fauna"] if g["behavior"] in ("swimming_flock", "fish_school") and all(p["water"] for p in g["points"]))
    check(grounded >= 10 and aquatic >= 12, f"[4] fauna grounded: {grounded} terrestrial groups on land, {aquatic} aquatic groups in water")
    sigs = json.loads((SRC / "data/na_hang_v2_signatures.json").read_text())["signatures"]
    check(len(sigs) >= 6, f"[4] {len(sigs)} local signatures instantiated")
    # 5
    steps = E["persona_steps"]
    bad5 = [s for s in steps if s["water"] or (not s["bridge"] and abs(s["walk"] - s["terrain"]) > 1e-6) or s["roadDist"] > s["roadHalfW"] + 0.6]
    check(len(steps) >= 1900, f"[5] {len(steps)} persona route steps sampled (>= 1,900)")
    check(not bad5, f"[5] persona steps dry, flush & on roads ({len(bad5)} bad)")
    if U >= 6:
        for j in E["junctions"]:
            spread = max(j["roadYs"]) - min(j["roadYs"])
            check(spread <= 0.01, f"[6] junction ({j['x']:.0f},{j['z']:.0f}) coplanar dy={spread:.3f} m")
        for t in E["turnarounds"]:
            dy = max(t["past"]) - min(t["past"])
            check(dy <= 0.25, f"[7] turnaround at end of {t['road']} flat for 14 m (dy={dy:.3f})")
        for b in E["boundary_ends"]:
            d = abs(b["actual"] - b["dem"])
            check(d <= 0.60, f"[7] boundary end {b['road']} ({b['x']:.0f},{b['z']:.0f}) follows DEM (|dy|={d:.2f})")
        cut = [c for c in E["crossings"] if not c["nearJunction"]]
        check(not cut, f"[8] no highway cut-over ({len(cut)} secondary samples touch QL279 away from junctions)")
        check(E["LIVING_CREATURE_SCALE_BOOST"] == 1.5, "[9] LIVING_CREATURE_SCALE_BOOST = 1.5")
        check("ANIMAL_SCALE_BOOST = 1.5" in src("VillageBuildings.ts"), "[9] ANIMAL_SCALE_BOOST = 1.5")
        hier = json.loads((SRC / "data/scale_hierarchy.json").read_text()) if (SRC / "data/scale_hierarchy.json").exists() else []
        mono = all(hier[i]["height_m"] < hier[i + 1]["height_m"] for i in range(len(hier) - 1))
        check(len(hier) >= 29 and mono, f"[9] {len(hier)}-class strictly monotonic scale hierarchy")
    if U >= 10:
        P = E["personas"]
        dims = ["height_class", "build_type", "skin_tone", "hair_style", "hat_type", "clothing_style", "held_prop"]
        for d in dims:
            vals = [p["appearance"][d] for p in P]
            uniq = len(set(vals))
            need = 3 if d in ("height_class",) else 5 if d == "build_type" else 7 if d == "hair_style" else 8
            check(uniq >= need, f"[10] persona dimension {d}: {uniq} distinct values (>= {need})")
        hs = [p["appearance"]["height_m"] for p in P]
        ws = [p["appearance"]["width_scale"] for p in P]
        check(max(hs) - min(hs) >= 0.45 and abs(min(hs) * 1.5 - 2.6) < 0.05 and abs(max(hs) * 1.5 - 3.33) < 0.05, f"[10] height {min(hs)}–{max(hs)} m (x1.5 = {min(hs)*1.5:.2f}–{max(hs)*1.5:.2f})")
        check(min(ws) <= 0.74 + 1e-6 and max(ws) >= 1.36 - 1e-6, f"[10] build width {min(ws)}x–{max(ws)}x")
        check(all(p["spawn"]["water"] is None for p in P), "[10] all spawns dry")
    if U >= 11:
        w = src("core/weather.ts")
        for st in ["clear", "shiny", "cloudy", "windy", "misty", "drizzling", "rain", "showering", "thundery", "thunderstorm", "snowy", "blizzard"]:
            check(re.search(rf"\b{st}\s*:", w) is not None, f"[11] WEATHER_PROFILES.{st}")
        for d in ["dawn", "day", "sunset", "night"]:
            check(re.search(rf"\b{d}\s*:", w) is not None, f"[11] diurnal preset {d}")
        symbols("core/weather.ts", ["lerpProfile", "WEATHER_PROFILES", "smoothstep01"], "[11]")
        symbols("SkyAndLighting.ts", ["setWeatherTransition", "NaHangNightStarfield", "NaHangNocturnalVillageLights", "NaHangNightFireflies", "GodRaysGroup", "SunMotesPoints",
                                      "NaHangWindStreaksAndLeaves", "NaHangValleyMistLayers", "WaterSplashRingsGroup", "NaHangRainbowGroup", "NaHangLightningBolts", "NaHangSnowAndBlizzard", "thunderFlashLight", "moonLight"], "[11]")
    if U >= 12:
        symbols("World3DCanvas.tsx", ["flyCameraTo", "clampCameraAboveTerrain", "followingPersonaId", "THREE.Raycaster", "DropReticleRing", "showWeatherPopover", "showDevTelemetry", "prefersReducedMotion", "CompassRose"], "[12]")
        symbols("AgentAvatar3D.ts", ["BadgeLodTier", "'near'", "'mid'", "'far'"], "[12]")
    if U >= 13:
        symbols("core/worldModel.ts", ["terrainHeightLut", "sampleTerrainHeightLut"], "[13]")
        symbols("AgentAvatar3D.ts", ["MAX_TRAIL_POINTS", "trailAttr", "lastWaypointKey"], "[13]")
        symbols("SkyAndLighting.ts", ["nightLightsGroup.visible", "scratchSunDir"], "[13]")
        symbols("World3DCanvas.tsx", ["intersectTerrainHeightfield", "pickAvatarByRay", "disposeSceneGpuResources"], "[13]")
        symbols("VillageBuildings.ts", ["distSq", "matrixAutoUpdate"], "[13]")
    if U >= 14:
        symbols("TerrainAndMountains.ts", ["terminatorWarmth", "shadowCoolTint", "mieScatter", "roughnessFactor", "valleyMistFactor"], "[14]")
        symbols("ForestsAndMeadows.ts", ["foliageSSS", "contactAO"], "[14]")
        symbols("SkyAndLighting.ts", ["shadowHalfExtent", "recommendedExposure"], "[14]")
        symbols("World3DCanvas.tsx", ["adaptiveHudGlassClass"], "[14]")
    for m in passes:
        print("PASS", m)
    for m in errors:
        print("FAIL", m)
    print(f"\nvalidate_elevations (checks 1..{U}): {len(passes)} passed, {len(errors)} errors")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
