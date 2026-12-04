import { describe, expect, it } from 'vitest'
import { getNaHangWorldModel } from './core/worldModel'
import {
  WorldCollisionAndSurface,
  createWorldCollisionAndSurface,
  type CapsuleMoveResult,
  type WalkableDeckInput,
  type WorldStaticColliderInput,
} from './WorldCollisionAndSurface'

function emptyMoveResult(): CapsuleMoveResult {
  return {
    x: 0,
    y: 0,
    z: 0,
    blocked: false,
    hitObstacleId: null,
    hitTag: null,
  }
}

describe('WorldCollisionAndSurface — 2.5D Surface-Height & 16m Spatial-Hash Capsule Engine', () => {
  const world = getNaHangWorldModel()
  // Flat, dry riverside meadow anchor near Na Hang Camping for deterministic local geometry tests
  const dryAnchor = world.landmarks.na_hang_camping
  const ax = dryAnchor.x + 8
  const az = dryAnchor.z - 8
  const baseGroundY = world.getTerrainHeight(ax, az)

  describe('1. OBB Wall Stop, Rotated Angled Wall-Sliding & 3-Iteration Corner Containment', () => {
    it('stops dead on perpendicular 90° OBB wall impact and slides smoothly along angled walls with 0 penetration', () => {
      const yaw = 0.58 // ~33.2° rotated stilt-house timber wall
      const cos = Math.cos(yaw)
      const sin = Math.sin(yaw)
      const hx = 4.5
      const hz = 1.6
      const wall: WorldStaticColliderInput = {
        id: 'tay_house_core_obb',
        parentStructureId: 'tay_homestead_south_1',
        kind: 'obb',
        x: ax,
        z: az,
        yawRad: yaw,
        halfExtentsXZ: [hx, hz],
        bottomY: baseGroundY - 2.0,
        topY: baseGroundY + 6.0,
        tag: 'building_wall',
      }

      const sys = createWorldCollisionAndSurface({
        world,
        staticColliders: [wall],
      })

      const radius = 0.42
      // Place character flush outside the local -Z face (`lz = -(hz + radius)`)
      // Under Three.js R_y(yaw): world offset = (lx * cos + lz * sin, -lx * sin + lz * cos)
      const startLz = -(hz + radius + 0.0005)
      const startX = ax + startLz * sin
      const startZ = az + startLz * cos
      const startY = sys.sampleTrueWalkableSurfaceY(startX, startZ)

      expect(sys.isCapsulePointWalkable(startX, startZ, radius, startY)).toBe(true)
      expect(sys.isCapsulePointWalkable(ax, az, radius, startY)).toBe(false)

      // A. Pure perpendicular head-on push (+localZ into wall): must stop with blocked = true
      const perpStep = 0.85
      const perpTargetX = startX + perpStep * sin
      const perpTargetZ = startZ + perpStep * cos
      const outStop = emptyMoveResult()
      const movedPerp = sys.resolveCapsuleMoveZeroGC(
        startX,
        startY,
        startZ,
        perpTargetX,
        perpTargetZ,
        radius,
        outStop,
      )

      expect(movedPerp).toBe(false)
      expect(outStop.blocked).toBe(true)
      expect(outStop.hitObstacleId).toBe('tay_house_core_obb')
      expect(outStop.hitTag).toBe('building_wall')

      // Verify zero penetration into OBB local space
      const stopDx = outStop.x - ax
      const stopDz = outStop.z - az
      const stopLz = stopDx * sin + stopDz * cos
      expect(Math.abs(stopLz)).toBeGreaterThanOrEqual(hz + radius - 1e-4)

      // B. 45° diagonal push (+localX tangent AND +localZ inward): must smoothly slide along local +X!
      const diagMag = 1.6
      const localStepX = diagMag * Math.SQRT1_2
      const localStepZ = diagMag * Math.SQRT1_2
      const diagTargetX = startX + localStepX * cos + localStepZ * sin
      const diagTargetZ = startZ - localStepX * sin + localStepZ * cos
      const outSlide = emptyMoveResult()
      const movedSlide = sys.resolveCapsuleMoveZeroGC(
        startX,
        startY,
        startZ,
        diagTargetX,
        diagTargetZ,
        radius,
        outSlide,
      )

      expect(movedSlide).toBe(true)
      expect(outSlide.blocked).toBe(false)
      expect(outSlide.hitObstacleId).toBe('tay_house_core_obb')
      expect(outSlide.hitTag).toBe('building_wall')

      const slideDx = outSlide.x - ax
      const slideDz = outSlide.z - az
      const slideLx = slideDx * cos - slideDz * sin
      const slideLz = slideDx * sin + slideDz * cos
      // Tangential travel preserved (~1.13m along local +X), normal distance strictly outside hz + radius
      expect(slideLx).toBeCloseTo(localStepX, 2)
      expect(slideLz).toBeLessThanOrEqual(-(hz + radius) + 1e-4)
      expect(sys.isCapsulePointWalkable(outSlide.x, outSlide.z, radius, outSlide.y)).toBe(true)
    })

    it('prevents corner squeeze-through when wedged into an L-shaped two-wall junction (3 iterations)', () => {
      const sys = new WorldCollisionAndSurface({
        world,
        staticColliders: [
          {
            id: 'wall_north',
            kind: 'obb',
            x: ax,
            z: az - 2.0,
            yawRad: 0,
            halfExtentsXZ: [4.0, 0.25],
            tag: 'building_wall',
          },
          {
            id: 'wall_east',
            kind: 'obb',
            x: ax + 2.0,
            z: az,
            yawRad: 0,
            halfExtentsXZ: [0.25, 4.0],
            tag: 'building_wall',
          },
        ],
      })

      const radius = 0.42
      const startX = ax + 0.6
      const startZ = az - 0.6
      const startY = sys.sampleGroundY(startX, startZ)
      const out = emptyMoveResult()

      // Drive hard diagonally into the inner NE corner seam
      sys.resolveCapsuleMove(startX, startY, startZ, ax + 3.2, az - 3.2, radius, out)
      expect(out.x).toBeLessThanOrEqual(ax + 2.0 - 0.25 - radius + 1e-3)
      expect(out.z).toBeGreaterThanOrEqual(az - 2.0 + 0.25 + radius - 1e-3)
      expect(sys.isPointWalkable(out.x, out.z, radius, out.y)).toBe(true)
    })
  })

  describe('2. Thin 0.22m Bridge Guardrail Anti-Tunneling', () => {
    it('never tunnels through a thin 0.22m bridge parapet under extreme multi-meter steps', () => {
      // Simulate a bridge deck over deep river water with two 0.22m-thick (`halfExtent = 0.11m`) parapets
      const bridgeLm = world.landmarks.gam_river_bridge
      const bx = bridgeLm.x
      const bz = bridgeLm.z
      const byaw = bridgeLm.yawRad
      const deckY = 51.4
      const cos = Math.cos(byaw)
      const sin = Math.sin(byaw)

      const deckSpec: WalkableDeckInput = {
        id: 'gam_river_bridge_deck',
        kind: 'bridge_arch',
        sampleSurfaceY(wx, wz) {
          const dx = wx - bx
          const dz = wz - bz
          const lx = dx * cos - dz * sin
          const lz = dx * sin + dz * cos
          if (Math.abs(lx) <= 85 && Math.abs(lz) <= 5.6) {
            // Parabolic bridge camber peaking at midspan
            return deckY + 0.85 * (1 - (lx / 85) * (lx / 85))
          }
          return null
        },
      }

      // Thin 0.22m guardrail (`hz = 0.11m`) at local `lz = +5.35m`
      const parapetLz = 5.35
      const parapet: WorldStaticColliderInput = {
        id: 'gam_bridge_parapet_south',
        parentStructureId: 'gam_river_bridge',
        kind: 'obb',
        x: bx + parapetLz * sin,
        z: bz + parapetLz * cos,
        yawRad: byaw,
        halfExtentsXZ: [85.0, 0.11],
        bottomY: deckY - 0.4,
        topY: deckY + 2.2,
        tag: 'railing_parapet',
      }

      const sys = createWorldCollisionAndSurface({
        world,
        staticColliders: [parapet],
        walkableDecks: [deckSpec],
      })

      const radius = 0.42
      const startY = sys.sampleTrueWalkableSurfaceY(bx, bz)
      expect(startY).toBeCloseTo(deckY + 0.85, 3)

      // Attempt a huge 6.5m perpendicular+oblique lunge straight across the 0.22m parapet into mid-air
      const localTargetX = 3.2
      const localTargetZ = 8.5 // well past parapetLz = 5.35!
      const targetX = bx + localTargetX * cos + localTargetZ * sin
      const targetZ = bz - localTargetX * sin + localTargetZ * cos

      const out = emptyMoveResult()
      const moved = sys.resolveCapsuleMoveZeroGC(bx, startY, bz, targetX, targetZ, radius, out)
      expect(moved).toBe(true)
      expect(out.hitObstacleId).toBe('gam_bridge_parapet_south')
      expect(out.hitTag).toBe('railing_parapet')

      const resDx = out.x - bx
      const resDz = out.z - bz
      const resLx = resDx * cos - resDz * sin
      const resLz = resDx * sin + resDz * cos

      // Strictly contained inside the 0.22m guardrail (`lz <= 5.35 - 0.11 - 0.42 = 4.82m`) while sliding +3.2m along bridge!
      expect(resLz).toBeLessThanOrEqual(parapetLz - 0.11 - radius + 1e-3)
      expect(resLx).toBeCloseTo(localTargetX, 1)
      expect(out.y).toBeGreaterThan(deckY)

      // Segment walkability for click-to-walk also catches the 0.22m guardrail
      expect(sys.isCapsuleSegmentWalkable(bx, bz, targetX, targetZ, radius, startY)).toBe(false)
    })
  })

  describe('3. Elevated Deck vs Under-Bridge Height Disambiguation & Plinth Merging', () => {
    it('disambiguates walking ON an elevated bridge vs walking UNDER it on dry ground, and merges low plinths', () => {
      const groundY = sysGroundAt(ax, az)
      const overheadBridgeY = groundY + 8.6 // 8.6m overhead span (> 2.1m headroom)

      const overheadDeck: WalkableDeckInput = {
        id: 'test_overhead_span',
        kind: 'bridge_arch',
        sampleSurfaceY(wx, wz) {
          return Math.abs(wx - ax) <= 6.0 && Math.abs(wz - az) <= 3.5 ? overheadBridgeY : null
        },
      }

      // Elevated bridge parapet that should block walkers ON the bridge but NEVER block walkers UNDER the bridge
      const overheadRailing: WorldStaticColliderInput = {
        id: 'overhead_span_railing',
        kind: 'obb',
        x: ax,
        z: az,
        yawRad: 0,
        halfExtentsXZ: [6.0, 0.15],
        bottomY: overheadBridgeY - 0.2,
        topY: overheadBridgeY + 1.4,
        tag: 'railing_parapet',
      }

      // Low +0.24m craft forge plinth nearby (no underpass — must step UP onto plinth with 0.000m sink!)
      const px = ax + 18.0
      const pz = az
      const plinthBaseY = world.getTerrainHeight(px, pz)
      const plinthTopY = plinthBaseY + 0.24
      const forgePlinth: WalkableDeckInput = {
        id: 'tay_forge_plinth',
        kind: 'flat_plinth',
        sampleSurfaceY(wx, wz) {
          return Math.abs(wx - px) <= 4.0 && Math.abs(wz - pz) <= 4.0 ? plinthTopY : null
        },
      }

      const sys = createWorldCollisionAndSurface({
        world,
        staticColliders: [overheadRailing],
        walkableDecks: [overheadDeck, forgePlinth],
      })

      // 1. Top-down query without refY picks the highest deck
      expect(sys.sampleTrueWalkableSurfaceY(ax, az)).toBeCloseTo(overheadBridgeY, 4)

      // 2. Character walking on the bridge (`refY ~ overheadBridgeY`) stays on the bridge (even during a +1.0m Space hop)
      expect(sys.sampleTrueWalkableSurfaceY(ax, az, overheadBridgeY - 0.15)).toBeCloseTo(
        overheadBridgeY,
        4,
      )
      expect(sys.sampleTrueWalkableSurfaceY(ax, az, overheadBridgeY + 1.05)).toBeCloseTo(
        overheadBridgeY,
        4,
      )

      // 3. Character walking UNDER the bridge (`refY ~ groundY`) stays on `groundY` and passes straight under overhead railing!
      expect(sys.sampleTrueWalkableSurfaceY(ax, az, groundY + 0.1)).toBeCloseTo(groundY, 4)
      const underOut = emptyMoveResult()
      const underMoved = sys.resolveCapsuleMoveZeroGC(
        ax,
        groundY,
        az - 1.2,
        ax,
        az + 1.2,
        0.42,
        underOut,
      )
      expect(underMoved).toBe(true)
      expect(underOut.hitObstacleId).toBeNull()
      expect(underOut.z).toBeCloseTo(az + 1.2, 3)
      expect(underOut.y).toBeCloseTo(world.getTerrainHeight(ax, az + 1.2), 3)

      // 4. Low +0.24m plinth supersedes buried ground even when `refY = plinthBaseY` (zero leg sinking!)
      expect(sys.sampleTrueWalkableSurfaceY(px, pz, plinthBaseY)).toBeCloseTo(plinthTopY, 4)
    })
  })

  describe('4. Carved Road & Terrace Height Fidelity', () => {
    it('tracks sampleRenderedTerrainHeight with 0.000m error across carved roads and compound pads', () => {
      // Simulate World3DCanvas's `sampleCarvedTerrainHeight` carving a -0.68m road bench cut
      const sampleCarved = (x: number, z: number): number => {
        const raw = world.getTerrainHeight(x, z)
        const distToTestRoad = Math.abs(z - az)
        if (distToTestRoad <= 4.0) {
          return raw - 0.68
        }
        return raw
      }

      const sys = createWorldCollisionAndSurface({
        world,
        sampleRenderedTerrainHeight: sampleCarved,
      })

      const uncarvedY = world.getTerrainHeight(ax, az)
      const sampledY = sys.sampleTrueWalkableSurfaceY(ax, az)
      expect(sampledY).toBeCloseTo(uncarvedY - 0.68, 5)

      const out = emptyMoveResult()
      const moved = sys.resolveCapsuleMoveZeroGC(ax, sampledY, az, ax + 1.5, az, 0.42, out)
      expect(moved).toBe(true)
      expect(out.y).toBeCloseTo(sampleCarved(out.x, out.z), 5)
    })
  })

  describe('5. Water Blocking vs Walkable Pier & Footbridge Decks', () => {
    it('blocks open reservoir & tailrace water while allowing walking on pier/footbridge decks and blocking deck-edge drops', () => {
      // Open reservoir coordinate (`isReservoirWater === true`)
      const resX = 220
      const resZ = -240
      expect(world.isReservoirWater(resX, resZ)).toBe(true)

      const pierDeckY = world.RESERVOIR_WATER_Y + 0.85
      const pierDeck: WalkableDeckInput = {
        id: 'hao_nam_pier_test_deck',
        kind: 'pier_deck',
        sampleSurfaceY(wx, wz) {
          // 6m-wide wooden pier extending across reservoir water around (resX, resZ)
          if (Math.abs(wx - resX) <= 12.0 && Math.abs(wz - resZ) <= 3.0) {
            return pierDeckY
          }
          return null
        },
      }

      const sys = createWorldCollisionAndSurface({
        world,
        walkableDecks: [pierDeck],
      })

      // Open water away from the pier is strictly blocked
      expect(sys.isCapsulePointWalkable(resX, resZ + 12, 0.42)).toBe(false)

      // On the pier deck above reservoir water: walkable at exact pierDeckY!
      expect(sys.isCapsulePointWalkable(resX, resZ, 0.42, pierDeckY)).toBe(true)
      expect(sys.sampleTrueWalkableSurfaceY(resX, resZ, pierDeckY)).toBeCloseTo(pierDeckY, 4)

      // Walking along the pier deck succeeds smoothly
      const alongOut = emptyMoveResult()
      expect(
        sys.resolveCapsuleMoveZeroGC(resX - 2, pierDeckY, resZ, resX + 2, resZ, 0.42, alongOut),
      ).toBe(true)
      expect(alongOut.x).toBeCloseTo(resX + 2, 3)
      expect(alongOut.y).toBeCloseTo(pierDeckY, 4)

      // Attempting to walk perpendicularly off the un-railed pier edge into open reservoir water:
      // 1) From 0.15m inside the edge, advances up to the edge (<= resZ + 3.0) and never enters open water
      const toEdgeOut = emptyMoveResult()
      sys.resolveCapsuleMoveZeroGC(
        resX,
        pierDeckY,
        resZ + 2.85,
        resX,
        resZ + 4.5,
        0.42,
        toEdgeOut,
      )
      expect(Math.abs(toEdgeOut.z - resZ)).toBeLessThanOrEqual(3.0)
      expect(toEdgeOut.y).toBeCloseTo(pierDeckY, 4)

      // 2) Right at the pier edge, further perpendicular push stops dead with blocked = true and zero crab-walk
      const offEdgeOut = emptyMoveResult()
      const steppedOff = sys.resolveCapsuleMoveZeroGC(
        toEdgeOut.x,
        pierDeckY,
        toEdgeOut.z,
        resX,
        resZ + 4.5,
        0.42,
        offEdgeOut,
      )
      expect(steppedOff).toBe(false)
      expect(offEdgeOut.blocked).toBe(true)
      expect(offEdgeOut.x).toBeCloseTo(resX, 3)
      expect(Math.abs(offEdgeOut.z - resZ)).toBeLessThanOrEqual(3.0)
      expect(offEdgeOut.y).toBeCloseTo(pierDeckY, 4)

      // 3) Oblique 45° walk against the pier edge slides smoothly along the pier (+X) without dropping off!
      const obliqueEdgeOut = emptyMoveResult()
      const slidAlongEdge = sys.resolveCapsuleMoveZeroGC(
        toEdgeOut.x,
        pierDeckY,
        toEdgeOut.z,
        toEdgeOut.x + 1.4,
        resZ + 4.4,
        0.42,
        obliqueEdgeOut,
      )
      expect(slidAlongEdge).toBe(true)
      expect(obliqueEdgeOut.blocked).toBe(false)
      expect(obliqueEdgeOut.x).toBeGreaterThan(toEdgeOut.x + 0.3)
      expect(Math.abs(obliqueEdgeOut.z - resZ)).toBeLessThanOrEqual(3.0)
      expect(obliqueEdgeOut.y).toBeCloseTo(pierDeckY, 4)
    })
  })

  describe('6. Dynamic Per-Frame NPC, Fauna & Scooter Circle Pushout + Static Trunk Registration', () => {
    it('prevents ghosting through dynamic villagers/buffaloes, depenetrates overlaps, and clears cleanly next frame', () => {
      const sys = createWorldCollisionAndSurface({ world })

      // Register a static ancient Shan Tuyết tea tree trunk
      const trunkX = ax - 4.0
      const trunkZ = az
      sys.registerStaticCircle(
        trunkX,
        trunkZ,
        0.55,
        baseGroundY - 1.0,
        baseGroundY + 8.0,
        'shan_tea_trunk_1',
        'foliage_trunk',
      )
      expect(sys.getStaticColliderCount()).toBe(1)
      expect(sys.isCapsulePointWalkable(trunkX, trunkZ, 0.42, baseGroundY)).toBe(false)

      // Frame 1: Push a dynamic water buffalo (`Trâu Bản`) at `(ax + 1.5, az)`
      sys.beginDynamicFrame()
      sys.pushDynamicCircle(ax + 1.5, az, 0.75, 'fauna_trau_ban_1', 'fauna')
      expect(sys.getDynamicColliderCount()).toBe(1)

      const radius = 0.42
      const combinedR = 0.75 + radius

      // Walk obliquely toward the buffalo: should deflect/slide around its 0.75m circle and report `fauna_trau_ban_1`
      const out = emptyMoveResult()
      const moved = sys.resolveCapsuleMoveZeroGC(
        ax,
        baseGroundY,
        az - 0.25,
        ax + 2.4,
        az - 0.25,
        radius,
        out,
      )
      expect(moved).toBe(true)
      expect(out.hitObstacleId).toBe('fauna_trau_ban_1')
      expect(out.hitTag).toBe('fauna')
      expect(Math.hypot(out.x - (ax + 1.5), out.z - az)).toBeGreaterThanOrEqual(combinedR - 1e-4)

      // Stationary overlap pushout: if a villager steps slightly inside player's capsule, next tick pushes cleanly apart
      sys.beginDynamicFrame()
      sys.pushDynamicCircle(ax + 0.3, az, 0.4, 'villager_ban_tay', 'villager')
      const depenOut = emptyMoveResult()
      const depenMoved = sys.resolveCapsuleMoveZeroGC(
        ax,
        baseGroundY,
        az,
        ax,
        az,
        radius,
        depenOut,
      )
      expect(depenMoved).toBe(true)
      expect(depenOut.hitObstacleId).toBe('villager_ban_tay')
      expect(Math.hypot(depenOut.x - (ax + 0.3), depenOut.z - az)).toBeGreaterThanOrEqual(
        0.4 + radius - 1e-4,
      )

      // Frame 3: Empty dynamic frame clears previous dynamic obstacles in O(touchedCells)
      sys.beginDynamicFrame()
      expect(sys.getDynamicColliderCount()).toBe(0)
      expect(sys.isCapsulePointWalkable(ax + 1.5, az, radius, baseGroundY)).toBe(true)
    })

    it('synthesizes fallback colliders from placedStructures when staticColliders is omitted', () => {
      const ph = world.landmarks.powerhouse
      const bridge = world.landmarks.gam_river_bridge
      const sys = createWorldCollisionAndSurface({
        world,
        placedStructures: [
          {
            id: 'powerhouse_342mw',
            category: 'hydro_engineering',
            worldX: ph.x,
            worldY: ph.y,
            worldZ: ph.z,
            yawRad: ph.yawRad,
            footprintM: ph.footprintM,
          },
          {
            id: 'gam_river_bridge',
            category: 'infrastructure',
            worldX: bridge.x,
            worldY: world.TAILRACE_WATER_Y,
            worldZ: bridge.z,
            yawRad: 0,
            footprintM: [120, 14],
          },
        ],
      })

      // 1 powerhouse hall + 2 bridge side parapets = 3 fallback colliders
      expect(sys.getStaticColliderCount()).toBe(3)
      expect(sys.isCapsulePointWalkable(ph.x, ph.z, 0.42, ph.y)).toBe(false)
      expect(sys.hasColliderOverlap(ph.x, ph.z, 0.42, ph.y)).toBe(true)
      // Bridge roadway center stays walkable!
      expect(sys.isCapsulePointWalkable(bridge.x, bridge.z)).toBe(true)
      expect(sys.hasColliderOverlap(bridge.x, bridge.z, 0.42)).toBe(false)
    })
  })

  describe('7. Cliff Step Limit (0.72m), Dam Crest Spans & 16m Spatial-Hash Cell Seam Continuity', () => {
    it('allows <= 0.72m terrace steps while blocking > 0.72m cliff drops and sheer wall climbs', () => {
      const flatBase = 54.0
      const sys = createWorldCollisionAndSurface({
        world,
        sampleRenderedTerrainHeight(x) {
          if (x < ax) return flatBase
          if (x < ax + 2.0) return flatBase + 0.48 // +0.48m stone step (walkable <= 0.72m)
          return flatBase + 1.85 // +1.37m sheer ledge jump (> 0.72m, blocked!)
        },
      })

      // Step 1: +0.48m terrace step is allowed
      const stepUpOut = emptyMoveResult()
      expect(
        sys.resolveCapsuleMoveZeroGC(ax - 0.3, flatBase, az, ax + 0.4, az, 0.42, stepUpOut),
      ).toBe(true)
      expect(stepUpOut.y).toBeCloseTo(flatBase + 0.48, 4)

      // Step 2: +1.37m sheer wall jump at `ax + 2.0` is blocked
      const sheerOut = emptyMoveResult()
      const climbedWall = sys.resolveCapsuleMoveZeroGC(
        ax + 1.9995,
        flatBase + 0.48,
        az,
        ax + 2.6,
        az,
        0.42,
        sheerOut,
      )
      expect(climbedWall).toBe(false)
      expect(sheerOut.blocked).toBe(true)
      expect(sheerOut.x).toBeLessThanOrEqual(ax + 2.0)
    })

    it('resolves dam crest road & spillway crest bridge elevations and slides cleanly across 16m grid seams', () => {
      // Exact 16m grid seam (`gridMinX = -720 - 64 = -784`, `-784 + 16 * 14 = -560.0`)
      const seamX = -560.0
      const seamZ = 240.0
      const seamY = world.getTerrainHeight(seamX, seamZ)
      const sys = createWorldCollisionAndSurface({
        world,
        staticColliders: [
          {
            id: 'seam_boulder_obb',
            kind: 'obb',
            x: seamX,
            z: seamZ,
            yawRad: 0.35,
            halfExtentsXZ: [1.4, 1.1],
            bottomY: seamY - 2,
            topY: seamY + 3,
            tag: 'boulder',
          },
        ],
      })

      const out = emptyMoveResult()
      sys.resolveCapsuleMoveZeroGC(seamX - 2.4, seamY, seamZ + 0.3, seamX + 2.4, seamZ + 0.3, 0.42, out)
      expect(out.hitObstacleId).toBe('seam_boulder_obb')
      expect(sys.hasColliderOverlap(out.x, out.z, 0.42, out.y)).toBe(false)

      // Dam crest road deck span resolves to ~96.5m above spillway trough while spillway chute interior is blocked
      const damSample = world.roads.dam_crest_road.samples[
        Math.floor(world.roads.dam_crest_road.samples.length * 0.42)
      ]
      expect(sys.isCapsulePointWalkable(damSample.x, damSample.z, 0.42)).toBe(true)
      expect(sys.sampleTrueWalkableSurfaceY(damSample.x, damSample.z)).toBeCloseTo(
        world.getWalkableHeight(damSample.x, damSample.z),
        2,
      )

      const sp = world.spillwayProfile
      const chuteMidX = sp.weirCenter[0] + sp.flowDir[0] * 45
      const chuteMidZ = sp.weirCenter[1] + sp.flowDir[1] * 45
      expect(sys.isCapsulePointWalkable(chuteMidX, chuteMidZ, 0.42)).toBe(false)
    })
  })
})

function sysGroundAt(x: number, z: number): number {
  return getNaHangWorldModel().getTerrainHeight(x, z)
}
