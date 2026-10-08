import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import * as THREE from 'three'
import { getNaHangWorldModel } from './core/worldModel'
import {
  buildNaHangDropPlaces,
  buildWalkableNavGraph,
  createNaHangPlayerController,
  isPointWalkable,
  planWalkWaypoints,
  resolveNearestWalkablePoint,
  stepWalkableMove,
  tileToWorldXZ,
  worldXZToTile,
} from './PlayerController'

describe('PlayerController — Na Hang 3D Drop & Control', () => {
  const world = getNaHangWorldModel()

  beforeAll(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  afterAll(() => {
    vi.restoreAllMocks()
  })

  describe('Reverie Tile <-> Diorama Meter mapping', () => {
    it('maps diorama bounds and center cleanly between [0..139, 0..99] and [-720..720, -560..560]', () => {
      const nw = tileToWorldXZ(world, 0, 0)
      expect(nw[0]).toBeCloseTo(-world.HALF_WORLD_W, 3)
      expect(nw[1]).toBeCloseTo(-world.HALF_WORLD_D, 3)

      const se = tileToWorldXZ(world, 139, 99)
      expect(se[0]).toBeCloseTo(world.HALF_WORLD_W, 3)
      expect(se[1]).toBeCloseTo(world.HALF_WORLD_D, 3)

      const sampleTile = { x: 84, y: 57 }
      const worldXZ = tileToWorldXZ(world, sampleTile.x, sampleTile.y)
      const roundTrip = worldXZToTile(world, worldXZ[0], worldXZ[1])
      expect(roundTrip).toEqual(sampleTile)
    })
  })

  describe('Curated Drop Places & Walkability', () => {
    const dropPlaces = buildNaHangDropPlaces(world)

    it('provides 10 curated drop places that all resolve to dry/deck walkable ground', () => {
      expect(dropPlaces).toHaveLength(10)
      for (const place of dropPlaces) {
        expect(isPointWalkable(world, place.x, place.z)).toBe(true)
        expect(place.y).toBeCloseTo(world.getWalkableHeight(place.x, place.z), 1)
        expect(place.camPos[1]).toBeGreaterThan(place.y + 4)
      }
    })

    it('allows walking on Cầu Sông Gâm bridge deck above tailrace water while blocking open water & spillway chute', () => {
      const bridge = world.landmarks.gam_river_bridge
      expect(isPointWalkable(world, bridge.x, bridge.z)).toBe(true)
      expect(world.getWalkableHeight(bridge.x, bridge.z)).toBeGreaterThan(world.TAILRACE_WATER_Y + 6)

      // Deep open reservoir water upstream of the dam is non-walkable on foot
      const openReservoirX = 220
      const openReservoirZ = -240
      expect(world.isReservoirWater(openReservoirX, openReservoirZ)).toBe(true)
      expect(isPointWalkable(world, openReservoirX, openReservoirZ)).toBe(false)

      // Concrete ski-jump spillway chute interior is non-walkable
      const sp = world.spillwayProfile
      const chuteMidX = sp.weirCenter[0] + sp.flowDir[0] * 45
      const chuteMidZ = sp.weirCenter[1] + sp.flowDir[1] * 45
      expect(isPointWalkable(world, chuteMidX, chuteMidZ)).toBe(false)

      // Out-of-bounds world border is non-walkable
      expect(isPointWalkable(world, -world.HALF_WORLD_W + 2, 0)).toBe(false)
    })

    it('snaps clicks on open water onto the nearest walkable shoreline or deck', () => {
      const openTailrace = world.spillwayProfile.plungePoolCenter
      expect(world.isTailraceWater(openTailrace[0], openTailrace[1])).toBe(true)
      const snapped = resolveNearestWalkablePoint(world, openTailrace[0], openTailrace[1], 140)
      expect(snapped.snapped).toBe(true)
      expect(isPointWalkable(world, snapped.x, snapped.z)).toBe(true)
    })
  })

  describe('Collision Sliding & Bridge-Aware Waypoint Navigation', () => {
    it('moves cleanly along walkable surfaces and prevents stepping off high bridge parapets', () => {
      const cafePlace = buildNaHangDropPlaces(world).find((p) => p.id === 'la_ca_quan_cafe')!
      const outXZ: [number, number] = [0, 0]
      const moved = stepWalkableMove(world, cafePlace.x, cafePlace.z, 1.4, 0.8, outXZ)
      expect(moved).toBe(true)
      expect(Math.hypot(outXZ[0] - cafePlace.x, outXZ[1] - cafePlace.z)).toBeGreaterThan(0.4)
      expect(isPointWalkable(world, outXZ[0], outXZ[1])).toBe(true)

      // Attempt a large perpendicular step off the side of Cầu Sông Gâm into deep tailrace water (~8.7m drop)
      const bridge = world.landmarks.gam_river_bridge
      const stepOffXZ: [number, number] = [0, 0]
      stepWalkableMove(world, bridge.x, bridge.z, 12.0, -12.0, stepOffXZ)
      // Even if deflected along the bridge deck, height never drops into the 41.5m river surface
      expect(world.getWalkableHeight(stepOffXZ[0], stepOffXZ[1])).toBeGreaterThan(
        world.TAILRACE_WATER_Y + 5,
      )
    })

    it('routes multi-waypoint click-to-walk paths across roads/bridges when crossing Sông Gâm river', () => {
      const navGraph = buildWalkableNavGraph(world)
      expect(navGraph.nodes.length).toBeGreaterThan(20)

      const places = buildNaHangDropPlaces(world)
      const eastCafe = places.find((p) => p.id === 'la_ca_quan_cafe')!
      const westVillage = places.find((p) => p.id === 'tay_village')!

      const path = planWalkWaypoints(
        world,
        navGraph,
        eastCafe.x,
        eastCafe.z,
        westVillage.x,
        westVillage.z,
      )
      expect(path.length).toBeGreaterThanOrEqual(2)
      for (const [wx, wz] of path) {
        expect(isPointWalkable(world, wx, wz)).toBe(true)
      }
      const last = path[path.length - 1]
      expect(Math.hypot(last[0] - westVillage.x, last[1] - westVillage.z)).toBeLessThan(2.5)
    })
  })

  describe('Interactive 3D Player Controller lifecycle & movement', () => {
    it('spawns character at chosen place, responds to WASD + Space + click-to-walk, and disposes cleanly', () => {
      const ctrl = createNaHangPlayerController({ world })
      expect(ctrl.hasActivePlayer()).toBe(false)

      const cafe = ctrl.dropPlaces[0]
      const dropped = ctrl.dropPlayerAt(
        {
          characterId: 7,
          agentId: 'Linh Explorer',
          name: 'Linh Explorer',
          pronunciatio: '🧭',
          styleIndex: 6,
        },
        cafe.x,
        cafe.z,
        0,
      )
      expect(ctrl.hasActivePlayer()).toBe(true)

      const posBefore = new THREE.Vector3()
      expect(ctrl.getPosition(posBefore)).toBe(true)
      expect(posBefore.x).toBeCloseTo(dropped.x, 2)
      expect(posBefore.z).toBeCloseTo(dropped.z, 2)

      // Set up a camera looking north (-Z) and hold W + Shift to run forward
      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 1, 2000)
      cam.position.set(dropped.x, dropped.y + 8, dropped.z + 16)
      cam.lookAt(dropped.x, dropped.y + 1.5, dropped.z)
      cam.updateMatrixWorld()

      const keys = new Set<string>(['w', 'shift'])
      for (let i = 0; i < 12; i++) {
        ctrl.update(0.05, 1.0 + i * 0.05, cam, keys, true, 0.3)
      }

      const posAfter = new THREE.Vector3()
      ctrl.getPosition(posAfter)
      expect(Math.hypot(posAfter.x - posBefore.x, posAfter.z - posBefore.z)).toBeGreaterThan(1.2)

      const snap = ctrl.sampleTelemetry()
      expect(snap).not.toBeNull()
      expect(snap!.isMoving).toBe(true)
      expect(snap!.isRunning).toBe(true)

      // Click-to-walk destination sets `hasDestination === true`
      keys.clear()
      const camping = ctrl.dropPlaces.find((p) => p.id === 'na_hang_camping')!
      ctrl.setWalkDestination(camping.x, camping.z, false)
      ctrl.update(0.05, 2.0, cam, keys, true, 0.3)
      expect(ctrl.sampleTelemetry()?.hasDestination).toBe(true)

      ctrl.removePlayer()
      expect(ctrl.hasActivePlayer()).toBe(false)
      ctrl.dispose()
    })
  })
})
