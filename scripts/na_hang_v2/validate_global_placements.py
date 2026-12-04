#!/usr/bin/env python3
"""Na Hang V2 — Phase 2.2 global logical placement validator.

Terrain/hydrology facts come from the REAL TypeScript world core (`node world_probe.ts facts`), so every
check audits the exact geometry the browser renders.

Checks (exit code 0 only when every check passes):
  1. pairwise building separation >= 32 m
  2. terrestrial building setback from road centrelines 13.5 m <= d <= 45 m (driveways excluded)
  3. entrance orientation: front (sin yaw, cos yaw) . dir(access_road_xz) >= 0.70
  4. driveway access point lies on its road (<= 1.5 m)
  5. dry sites: no building footprint sample in water; pad above its water body
  6. powerhouse: at the dam toe (downstream, <= 150 m from the crest), penstock (-Z) aimed at the intake
     (dot >= 0.98), intake inside the reservoir, tailrace ends in river water
  7. bridge colinearity: spillway bridge endpoints on the curated road polyline (<= 1.0 m)
  8. fauna habitat zoning: terrestrial routes dry & >= 12 m from roads, aquatic routes wet,
     wading routes shallow (0.05–1.6 m), perches on structures, flying flocks >= 18 m above ground
  9. camera presets: cam.y >= ground + 18
 10. local signatures (Phase 2.3) — placement & clearance rules from layout["signatures"]
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LAYOUT = json.loads((ROOT / "frontend/src/world3d_v2/data/na_hang_v2_layout.json").read_text())
FAUNA = json.loads((ROOT / "frontend/src/world3d_v2/data/na_hang_v2_fauna.json").read_text())
SIGPATH = ROOT / "frontend/src/world3d_v2/data/na_hang_v2_signatures.json"
SIGS = json.loads(SIGPATH.read_text())["signatures"] if SIGPATH.exists() else []

errors: list[str] = []
passes: list[str] = []


def check(ok: bool, msg: str) -> None:
    (passes if ok else errors).append(msg)


def seg_dist(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    L = dx * dx + dz * dz
    t = 0 if L == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def poly_dist(p, pts):
    return min(seg_dist(p, pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def main() -> int:
    facts_path = HERE / ".cache/facts.json"
    facts_path.parent.mkdir(exist_ok=True)
    subprocess.run(["node", str(HERE / "world_probe.ts"), "facts", str(facts_path)], check=True, capture_output=True)
    F = json.loads(facts_path.read_text())
    fb = {b["id"]: b for b in F["buildings"]}
    roads = {r["id"]: r for r in LAYOUT["roads"]}
    blds = LAYOUT["buildings"]
    ph = LAYOUT["powerhouse"]
    all_b = blds + [{**ph, "footprint": [ph["w"], ph["d"]]}]

    # 1. separation
    for i in range(len(all_b)):
        for j in range(i + 1, len(all_b)):
            a, b = all_b[i], all_b[j]
            d = math.hypot(a["x"] - b["x"], a["z"] - b["z"])
            check(d >= 32, f"[1] spacing {a['id']} <-> {b['id']} = {d:.1f} m (>= 32)")
    for b in blds:
        f = fb[b["id"]]
        # 2. setback (curated roads only, driveways excluded)
        d = f["center"]["road_dist"]
        check(13.5 <= d <= 45, f"[2] setback {b['id']} = {d:.1f} m (13.5..45)")
        # 3. entrance orientation
        fx, fz = math.sin(b["yaw"]), math.cos(b["yaw"])
        ax, az = b["access_road_xz"][0] - b["x"], b["access_road_xz"][1] - b["z"]
        L = math.hypot(ax, az)
        dot = (fx * ax + fz * az) / L
        check(dot >= 0.70, f"[3] entrance {b['id']} dot = {dot:.3f} (>= 0.70)")
        # 4. driveway on its road
        dd = poly_dist(b["access_road_xz"], roads[b["access_road_id"]]["points"])
        check(dd <= 1.5, f"[4] driveway mouth of {b['id']} on {b['access_road_id']} ({dd:.2f} m <= 1.5)")
    # 5. dry sites
    for b in all_b:
        f = fb[b["id"]]
        wet = [c for c in f["corners"] if c["water"]]
        check(not wet, f"[5] dry footprint {b['id']} ({len(wet)} wet samples)")
        water_y = LAYOUT["datum"]["RESERVOIR_WATER_Y"] if f["center"]["divide"] > 0 else LAYOUT["datum"]["RIVER_WATER_Y"]
        check(f["padY"] >= water_y + 2.0, f"[5] pad above water {b['id']} padY={f['padY']:.2f} water={water_y}")
    # 6. powerhouse engineering
    fr = F["powerhouse_frame"]
    check(fr["s"] < 0 and abs(fr["s"]) <= 150, f"[6] powerhouse at downstream toe (crest offset {fr['s']:.1f} m, t={fr['t']:.1f})")
    back = (-math.sin(ph["yaw"]), -math.cos(ph["yaw"]))
    ix, iz = ph["intake_xz"][0] - ph["x"], ph["intake_xz"][1] - ph["z"]
    L = math.hypot(ix, iz)
    pdot = (back[0] * ix + back[1] * iz) / L
    check(pdot >= 0.98, f"[6] penstock -Z aimed at intake dot = {pdot:.4f} (>= 0.98)")
    check(F["intake"]["water"] == "reservoir" and F["intake"]["divide"] > 0, f"[6] intake in reservoir (water={F['intake']['water']})")
    check(F["tailrace_end"]["water"] == "river", f"[6] tailrace ends in Sông Gâm (water={F['tailrace_end']['water']})")
    front = (math.sin(ph["yaw"]), math.cos(ph["yaw"]))
    t0 = ph["tailrace"][0]
    tdot = (front[0] * (t0[0] - ph["x"]) + front[1] * (t0[1] - ph["z"])) / math.hypot(t0[0] - ph["x"], t0[1] - ph["z"])
    check(tdot >= 0.98, f"[6] tailrace leaves the draft-tube (front) face dot = {tdot:.3f}")
    # 7. bridge colinearity
    sl = roads["spillway_link"]["points"]
    for p in LAYOUT["dam"]["spillway_bridge"]:
        d = poly_dist(p, sl)
        check(d <= 1.0, f"[7] spillway bridge endpoint {p} on road ({d:.2f} m <= 1.0)")
    # 8. fauna habitats
    count = 0
    species = set()
    for g in F["fauna"]:
        count += g["count"]
        species.add(g["species"])
        beh = g["behavior"]
        if beh in ("herd", "troop"):
            bad = [p for p in g["points"] if p["water"] or p["road_dist_all"] < 12 or p["building_dist"] < 20]
            check(not bad, f"[8] {g['id']} terrestrial circuit dry & clear ({len(bad)} bad samples)")
            if g["habitat"] == "karst_crag":
                steep = sum(p["slope_deg"] > 18 for p in g["points"]) / len(g["points"])
                check(steep >= 0.8, f"[8] {g['id']} on steep karst ({steep:.0%} samples > 18 deg)")
        elif beh in ("swimming_flock", "fish_school"):
            bad = [p for p in g["points"] if not p["water"] or p["depth"] < 1.2]
            check(not bad, f"[8] {g['id']} aquatic route in open water ({len(bad)} bad samples)")
        elif beh == "wading":
            bad = [p for p in g["points"] if not p["water"] or not (0.05 <= p["depth"] <= 1.6)]
            check(not bad, f"[8] {g['id']} wading route in shallows ({len(bad)} bad samples)")
        elif beh == "perching":
            bad = [p for p in g["perches"] if p["y"] < p["ground"] + 1.0 or (p["on"] != "dam_parapet" and p["bdist"] > 14)]
            check(not bad and len(g["perches"]) >= 12, f"[8] {g['id']} {len(g['perches'])} perches on structures ({len(bad)} bad)")
        elif beh == "flying_flock":
            check(g["altitude"] - g["center"]["y"] >= 18 or g["center"]["water"] is not None, f"[8] {g['id']} flight altitude clears terrain")
        elif beh == "swarm":
            bad = [p for p in g["points"] if p["water"] or p["road_dist_all"] < 8]
            check(not bad, f"[8] {g['id']} swarm over dry meadow ({len(bad)} bad)")
    check(count >= 179 and len(species) >= 10, f"[8] collective fauna {count} creatures / {len(species)} species (>= 179 / 10)")
    # 9. cameras
    for c in F["cams"]:
        check(c["cam_y"] >= c["ground"] + 18, f"[9] camera {c['id']} y={c['cam_y']:.0f} ground={c['ground']:.1f}")
    # 10. signatures (Phase 2.3)
    pillars = {s["pillar"] for s in SIGS}
    check(len(pillars) >= 6 or not SIGS, f"[10] signatures cover {len(pillars)} cultural/environmental pillars (>= 6)")
    sig_facts = {s["id"]: s for s in F.get("signatures", [])}
    for sgn in SIGS:
        rule = sgn.get("rule", {})
        p = (sgn["x"], sgn["z"])
        if "on_road" in rule:
            d = poly_dist(p, roads[rule["on_road"]]["points"])
            check(d <= rule.get("tol", 1.0), f"[10] {sgn['id']} straddles {rule['on_road']} ({d:.2f} m)")
            if "yaw_along_road" in rule:
                pts = roads[rule["on_road"]]["points"]
                best = min(range(len(pts) - 1), key=lambda i: seg_dist(p, pts[i], pts[i + 1]))
                tx, tz = pts[best + 1][0] - pts[best][0], pts[best + 1][1] - pts[best][1]
                Lt = math.hypot(tx, tz)
                adot = abs(math.sin(sgn["yaw"]) * tx / Lt + math.cos(sgn["yaw"]) * tz / Lt)
                check(adot >= 0.98, f"[10] {sgn['id']} passage axis along road tangent |dot|={adot:.3f}")
        if "min_road" in rule:
            d = min(poly_dist(p, r["points"]) for r in LAYOUT["roads"])
            check(d >= rule["min_road"], f"[10] {sgn['id']} road clearance {d:.1f} m (>= {rule['min_road']})")
        if "max_building" in rule:
            d = min(math.hypot(p[0] - b["x"], p[1] - b["z"]) for b in all_b)
            check(d <= rule["max_building"], f"[10] {sgn['id']} within {rule['max_building']} m of its building ({d:.1f})")
        if rule.get("in_river"):
            sf = sig_facts.get(sgn["id"], {})
            check(sf.get("water") == "river", f"[10] {sgn['id']} stands in the Sông Gâm (water={sf.get('water')})")
            bank = sf.get("bank_dry")
            check(bool(bank), f"[10] {sgn['id']} aqueduct lands on a dry bank")
            fl = sgn["extra"]["flow"]
            # wheel plane (local X axis) parallel to streamlines: |dot((cos yaw, -sin yaw), flow)| >= 0.99
            ax = (math.cos(sgn["yaw"]), -math.sin(sgn["yaw"]))
            pd = abs(ax[0] * fl[0] + ax[1] * fl[1])
            check(pd >= 0.99, f"[10] {sgn['id']} wheel plane parallel to river flow |dot|={pd:.3f}")
            vb = sgn["extra"]["spin"] * (ax[0] * fl[0] + ax[1] * fl[1])
            check(vb > 0, f"[10] {sgn['id']} undershot: submerged paddles move downstream (spin={sgn['extra']['spin']}, v.flow={vb:.2f})")
        if "on_driveway_of" in rule:
            b = next(bb for bb in blds if bb["id"] == rule["on_driveway_of"])
            front = (b["x"] + math.sin(b["yaw"]) * b["footprint"][1] / 2, b["z"] + math.cos(b["yaw"]) * b["footprint"][1] / 2)
            d = seg_dist(p, front, b["access_road_xz"])
            check(d <= 1.0, f"[10] {sgn['id']} straddles the driveway of {b['id']} ({d:.2f} m)")
        if sgn["kind"] == "thac_mo":
            path = sgn["extra"]["path"]
            sf = sig_facts.get(sgn["id"], {})
            check(sf.get("ends_in_water") and sf.get("monotonic"), f"[10] Thác Mơ descends one hill face into water (monotonic={sf.get('monotonic')}, water={sf.get('ends_in_water')})")
        if "min_building" in rule:
            d = min(math.hypot(p[0] - b["x"], p[1] - b["z"]) for b in all_b)
            check(d >= rule["min_building"], f"[10] {sgn['id']} building clearance {d:.1f} m (>= {rule['min_building']})")
    for m in passes:
        print("PASS", m)
    for m in errors:
        print("FAIL", m)
    print(f"\nvalidate_global_placements: {len(passes)} passed, {len(errors)} errors")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
