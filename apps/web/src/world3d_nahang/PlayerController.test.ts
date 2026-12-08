import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { getNaHangWorldModel } from './core/worldModel'
import {
  MAX_STEP_HEIGHT_DELTA_M,
  PLAYER_CAPSULE_RADIUS_M,
  buildNaHangDropPlaces,
  buildWalkableNavGraph,
  createNaHangPlayerController,
  isPointWalkable,
  planWalkWaypoints,
  resolveNearestWalkablePoint,
  stepWalkableMove,
  tileToWorldXZ,
  worldXZToTile,
  type PlayerCollisionAdapter,
  type PlayerFootstepOrLandEvent,
} from './PlayerController'
import { createNaHangAgentAvatars } from './AgentAvatar3D'
import { createNaHangKineticCorridors } from './KineticCorridors'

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

  describe('Solid PlayerCollisionAdapter, Carved Road Foot-Planting & Interactive Hooks', () => {
    interface TestObbWall {
      id: string
      tag: string
      cx: number
      cz: number
      yawRad: number
      hx: number
      hz: number
    }

    function createObbTestCollisionAdapter(
      walls: readonly TestObbWall[],
      customSurfaceY?: (x: number, z: number, refY?: number) => number,
    ): PlayerCollisionAdapter {
      const sampleGroundY = (x: number, z: number, refY?: number): number =>
        customSurfaceY ? customSurfaceY(x, z, refY) : world.getWalkableHeight(x, z)

      const pushOutCircleVsObb = (
        px: number,
        pz: number,
        r: number,
        w: TestObbWall,
      ): { x: number; z: number; hit: boolean } => {
        const cos = Math.cos(w.yawRad)
        const sin = Math.sin(w.yawRad)
        const dx = px - w.cx
        const dz = pz - w.cz
        const lx = dx * cos - dz * sin
        const lz = dx * sin + dz * cos
        const clampedX = Math.max(-w.hx, Math.min(w.hx, lx))
        const clampedZ = Math.max(-w.hz, Math.min(w.hz, lz))
        const ex = lx - clampedX
        const ez = lz - clampedZ
        const dist = Math.hypot(ex, ez)
        if (dist >= r) return { x: px, z: pz, hit: false }

        let nlx = 0
        let nlz = 0
        let pen = 0
        if (dist > 1e-6) {
          nlx = ex / dist
          nlz = ez / dist
          pen = r - dist
        } else {
          const overlapX = w.hx - Math.abs(lx)
          const overlapZ = w.hz - Math.abs(lz)
          if (overlapX < overlapZ) {
            nlx = lx >= 0 ? 1 : -1
            pen = overlapX + r
          } else {
            nlz = lz >= 0 ? 1 : -1
            pen = overlapZ + r
          }
        }
        const resolvedLx = lx + nlx * pen
        const resolvedLz = lz + nlz * pen
        return {
          x: w.cx + resolvedLx * cos + resolvedLz * sin,
          z: w.cz - resolvedLx * sin + resolvedLz * cos,
          hit: true,
        }
      }

      const isPointWalkableAdapter = (x: number, z: number, radiusM: number): boolean => {
        if (!isPointWalkable(world, x, z)) return false
        for (const w of walls) {
          if (pushOutCircleVsObb(x, z, radiusM, w).hit) return false
        }
        return true
      }

      return {
        sampleGroundY,
        isPointWalkable: isPointWalkableAdapter,
        isSegmentWalkable(ax, az, bx, bz, radiusM) {
          const dist = Math.hypot(bx - ax, bz - az)
          const steps = Math.max(1, Math.ceil(dist / 0.5))
          for (let i = 1; i <= steps; i++) {
            const t = i / steps
            if (!isPointWalkableAdapter(ax + (bx - ax) * t, az + (bz - az) * t, radiusM)) {
              return false
            }
          }
          return true
        },
        resolveCapsuleMove(curX, curY, curZ, targetX, targetZ, radiusM, out) {
          const totalDist = Math.hypot(targetX - curX, targetZ - curZ)
          const subSteps = Math.max(1, Math.ceil(totalDist / 0.3))
          let rx = curX
          let rz = curZ
          let ry = curY
          let hitId: string | null = null
          let hitTag: string | null = null
          let blocked = false

          for (let s = 1; s <= subSteps; s++) {
            let nx = rx + (targetX - curX) / subSteps
            let nz = rz + (targetZ - curZ) / subSteps
            for (let iter = 0; iter < 3; iter++) {
              for (const w of walls) {
                const res = pushOutCircleVsObb(nx, nz, radiusM, w)
                if (res.hit) {
                  nx = res.x
                  nz = res.z
                  hitId = w.id
                  hitTag = w.tag
                }
              }
            }
            const ny = sampleGroundY(nx, nz, ry)
            if (!isPointWalkable(world, nx, nz) || Math.abs(ny - ry) > 0.72) {
              blocked = true
              break
            }
            rx = nx
            rz = nz
            ry = ny
          }

          const moved = Math.hypot(rx - curX, rz - curZ) > 1e-5
          out.x = rx
          out.y = ry
          out.z = rz
          out.blocked = blocked || (!moved && hitId !== null)
          out.hitObstacleId = hitId
          out.hitTag = hitTag
          return moved
        },
      }
    }

    it('enforces tightened 0.75m fallback step-height delta and blocks/slides cleanly along solid OBB walls', () => {
      expect(MAX_STEP_HEIGHT_DELTA_M).toBeCloseTo(0.75, 3)
      expect(PLAYER_CAPSULE_RADIUS_M).toBeCloseTo(0.42, 3)

      const cafe = buildNaHangDropPlaces(world).find((p) => p.id === 'la_ca_quan_cafe')!
      // Place a solid house wall directly north (-Z) of the player, then angle it 40 deg for smooth sliding
      const perpendicularWall: TestObbWall = {
        id: 'tay_homestead_wall',
        tag: 'building_wall',
        cx: cafe.x,
        cz: cafe.z - 2.2,
        yawRad: 0,
        hx: 6.0,
        hz: 0.6,
      }
      const bumps: Array<{ id: string; tag: string | null }> = []
      const collisionWorld = createObbTestCollisionAdapter([perpendicularWall])
      const ctrl = createNaHangPlayerController({
        world,
        collisionWorld,
        onObstacleBump: (id, tag) => bumps.push({ id, tag }),
      })

      ctrl.dropPlayerAt(
        { name: 'Wall Tester', pronunciatio: '🧭', styleIndex: 6 },
        cafe.x,
        cafe.z,
        Math.PI,
      )

      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 1, 2000)
      cam.position.set(cafe.x, cafe.y + 8, cafe.z + 14)
      cam.lookAt(cafe.x, cafe.y + 1.5, cafe.z - 5)
      cam.updateMatrixWorld()

      // Walk straight north (-Z) into the perpendicular wall: capsule must stop outside wall face + radius!
      const keys = new Set<string>(['w'])
      for (let i = 0; i < 35; i++) {
        ctrl.update(0.05, i * 0.05, cam, keys, true, 0.25)
      }
      const posStopped = new THREE.Vector3()
      ctrl.getPosition(posStopped)
      const wallSouthFaceZ = perpendicularWall.cz + perpendicularWall.hz
      expect(posStopped.z).toBeGreaterThanOrEqual(wallSouthFaceZ + PLAYER_CAPSULE_RADIUS_M - 0.02)
      expect(bumps.some((b) => b.id === 'tay_homestead_wall')).toBe(true)
      ctrl.dispose()

      // Now place an angled 40-degree house wall and verify smooth lateral wall sliding
      const angledWall: TestObbWall = {
        id: 'la_ca_angled_wall',
        tag: 'building_wall',
        cx: cafe.x,
        cz: cafe.z - 2.4,
        yawRad: 0.68,
        hx: 8.0,
        hz: 0.55,
      }
      const slideAdapter = createObbTestCollisionAdapter([angledWall])
      const slideCtrl = createNaHangPlayerController({ world, collisionWorld: slideAdapter })
      slideCtrl.dropPlayerAt(
        { name: 'Slide Tester', pronunciatio: '🧭', styleIndex: 6 },
        cafe.x,
        cafe.z,
        Math.PI,
      )
      for (let i = 0; i < 35; i++) {
        slideCtrl.update(0.05, i * 0.05, cam, keys, true, 0.25)
      }
      const posSlid = new THREE.Vector3()
      slideCtrl.getPosition(posSlid)
      // Must slide laterally along X while never penetrating the OBB interior
      expect(Math.abs(posSlid.x - cafe.x)).toBeGreaterThan(0.85)
      expect(slideAdapter.isPointWalkable(posSlid.x, posSlid.z, PLAYER_CAPSULE_RADIUS_M - 0.02)).toBe(
        true,
      )
      slideCtrl.dispose()
    })

    it('contains the player cleanly inside Cầu Sông Gâm bridge guardrails without falling into river water', () => {
      const bridge = world.landmarks.gam_river_bridge
      // Align two thin 0.24m guardrails on either side of bridge center
      const cosY = Math.cos(bridge.yawRad)
      const sinY = Math.sin(bridge.yawRad)
      const railOffsetM = 3.8
      const railLeft: TestObbWall = {
        id: 'gam_bridge_parapet_left',
        tag: 'railing_parapet',
        cx: bridge.x - cosY * railOffsetM,
        cz: bridge.z + sinY * railOffsetM,
        yawRad: bridge.yawRad,
        hx: 0.14,
        hz: 45.0,
      }
      const railRight: TestObbWall = {
        id: 'gam_bridge_parapet_right',
        tag: 'railing_parapet',
        cx: bridge.x + cosY * railOffsetM,
        cz: bridge.z - sinY * railOffsetM,
        yawRad: bridge.yawRad,
        hx: 0.14,
        hz: 45.0,
      }

      const bridgeAdapter = createObbTestCollisionAdapter([railLeft, railRight])
      const ctrl = createNaHangPlayerController({ world, collisionWorld: bridgeAdapter })
      ctrl.dropPlayerAt(
        { name: 'Bridge Walker', pronunciatio: '🌉', styleIndex: 0 },
        bridge.x,
        bridge.z,
        bridge.yawRad,
      )

      // Aim camera directly toward the right bridge guardrail and sprint into it
      const rightDirX = cosY
      const rightDirZ = -sinY
      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 1, 2000)
      cam.position.set(bridge.x - rightDirX * 10, 62, bridge.z - rightDirZ * 10)
      cam.lookAt(bridge.x + rightDirX * 10, 52, bridge.z + rightDirZ * 10)
      cam.updateMatrixWorld()

      const keys = new Set<string>(['w', 'shift'])
      for (let i = 0; i < 30; i++) {
        ctrl.update(0.05, i * 0.05, cam, keys, true, 0.2)
      }

      const pos = new THREE.Vector3()
      ctrl.getPosition(pos)
      const latFromCenter = (pos.x - bridge.x) * rightDirX + (pos.z - bridge.z) * rightDirZ
      expect(latFromCenter).toBeLessThanOrEqual(railOffsetM - 0.14 - PLAYER_CAPSULE_RADIUS_M + 0.03)
      expect(pos.y).toBeGreaterThan(world.TAILRACE_WATER_Y + 6)
      ctrl.dispose()
    })

    it('plants feet at exact carved road sampleGroundY (0.000m sink) and supports faceTowardsAndEmote + footstep events', () => {
      const qlSample = world.roads.ql279_main.samples[Math.floor(world.roads.ql279_main.samples.length * 0.5)]
      const carvedOffsetM = -0.64
      const customSurfaceY = (x: number, z: number): number =>
        world.getWalkableHeight(x, z) + carvedOffsetM

      const footEvents: PlayerFootstepOrLandEvent[] = []
      const roadAdapter = createObbTestCollisionAdapter([], customSurfaceY)
      const ctrl = createNaHangPlayerController({
        world,
        collisionWorld: roadAdapter,
        onFootstepOrLand: (ev) => footEvents.push(ev),
      })

      const dropped = ctrl.dropPlayerAt(
        { name: 'Road Trekker', pronunciatio: '🍵', styleIndex: 10 },
        qlSample.x,
        qlSample.z,
        0,
      )
      const expectedGroundY = customSurfaceY(dropped.x, dropped.z)
      expect(dropped.y).toBeCloseTo(expectedGroundY, 4)

      const preview = ctrl.setDropPreviewPoint({ x: dropped.x, z: dropped.z })
      expect(preview?.y).toBeCloseTo(expectedGroundY, 4)

      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 1, 2000)
      cam.position.set(dropped.x, expectedGroundY + 8, dropped.z + 14)
      cam.lookAt(dropped.x, expectedGroundY + 1.5, dropped.z)
      cam.updateMatrixWorld()

      // Settle initial 0.34s drop-in entrance arc so character stands flush on the carved road
      const idleKeys = new Set<string>()
      for (let i = 0; i < 10; i++) {
        ctrl.update(0.05, i * 0.05, cam, idleKeys, true, 0.2)
      }

      const pos = new THREE.Vector3()
      ctrl.getPosition(pos)
      expect(pos.y).toBeCloseTo(customSurfaceY(pos.x, pos.z), 4)

      // Avatar rig root sits at exact `posY + 0.005m` sole seating (`0.000m` road sinking!)
      const avatarRoot = ctrl.group.children.find(
        (c) =>
          c.name !== 'drop_place_preview_beacon' && c.name !== 'player_walk_waypoint_marker',
      )!
      expect(avatarRoot.position.y - customSurfaceY(pos.x, pos.z)).toBeCloseTo(0.005, 4)
      expect(footEvents.some((e) => e.kind === 'jump_land')).toBe(true)

      // Sprint for a few frames to emit `run_step` events
      const runKeys = new Set<string>(['w', 'shift'])
      for (let i = 0; i < 16; i++) {
        ctrl.update(0.05, 1.0 + i * 0.05, cam, runKeys, true, 0.2)
      }
      expect(footEvents.some((e) => e.kind === 'run_step')).toBe(true)

      // Verify `faceTowardsAndEmote` turns directly toward target XZ and activates requested pose
      ctrl.getPosition(pos)
      const interactTargetX = pos.x + 3.0
      const interactTargetZ = pos.z - 4.0
      ctrl.faceTowardsAndEmote(interactTargetX, interactTargetZ, 'drumming_ritual')

      const expectedYaw = Math.atan2(interactTargetX - pos.x, interactTargetZ - pos.z)
      expect(ctrl.getHeadingYaw()).toBeCloseTo(expectedYaw, 4)
      expect(ctrl.sampleTelemetry()?.activeEmote).toBe('drumming_ritual')

      ctrl.dispose()
    })

    it('upgrades the player avatar to a 65-joint AAA Cast GLB with live Idle/Walk/Run/Wave clip transitions and zero procedural bleed-through', async () => {
      const makeMockPlayerGlb = (): GLTF => {
        const scene = new THREE.Group()
        const hips = new THREE.Bone()
        hips.name = 'hips'
        const head = new THREE.Bone()
        head.name = 'head'
        hips.add(head)
        const geo = new THREE.BoxGeometry(0.4, 1.65, 0.25)
        geo.translate(0, 0.825, 0)
        const posCount = geo.attributes.position.count
        const skinWeights = new Float32Array(posCount * 4)
        for (let i = 0; i < posCount; i++) skinWeights[i * 4] = 1
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(posCount * 4), 4))
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))
        const skinned = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: '#455a78' }))
        skinned.add(hips)
        skinned.bind(new THREE.Skeleton([hips, head]))
        scene.add(skinned)

        const mk = (name: string, dur: number) =>
          new THREE.AnimationClip(name, dur, [
            new THREE.VectorKeyframeTrack('hips.position', [0, dur], [0, 0.9, 0, 0, 0.95, 0]),
          ])
        return {
          scene,
          scenes: [scene],
          animations: [
            mk('Idle_Alive', 3.6),
            mk('Walk_Natural', 1.2),
            mk('Run_Natural', 0.7),
            mk('Greet_Wave_Talk', 3.0),
            mk('Work_Craft', 3.2),
          ],
          cameras: [],
          asset: { version: '2.0' },
          parser: {},
          userData: {},
        } as unknown as GLTF
      }

      const loadedUrls: string[] = []
      const ctrl = createNaHangPlayerController({
        world,
        enableAaaCastGlbs: true,
        vrmLoadGltf: async (url) => {
          loadedUrls.push(url)
          return makeMockPlayerGlb()
        },
      })

      const dropSpot = ctrl.dropPlaces[0]
      ctrl.dropPlayerAt(
        { name: 'Player Hero', pronunciatio: '☕', styleIndex: 3 },
        dropSpot.x,
        dropSpot.z,
        0,
      )
      const adapter = ctrl.getVrmAdapter?.()
      expect(adapter).not.toBeNull()
      expect(await adapter!.readyPromise).toBe('skinned_glb')
      expect(loadedUrls[0]).toContain('nahang_barista.glb')
      expect(adapter!.proceduralRig.bodyGroup.visible).toBe(false)

      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 1, 2000)
      cam.position.set(dropSpot.x, dropSpot.y + 8, dropSpot.z + 14)
      cam.lookAt(dropSpot.x, dropSpot.y + 1.5, dropSpot.z)
      cam.updateMatrixWorld()

      const idleKeys = new Set<string>()
      for (let i = 0; i < 12; i++) ctrl.update(0.05, i * 0.05, cam, idleKeys, true, 0.2)
      expect(adapter!.activeClipName).toBe('Idle_Alive')
      expect(adapter!.proceduralRig.bodyGroup.visible).toBe(false)

      const walkKeys = new Set<string>(['w'])
      for (let i = 0; i < 10; i++) ctrl.update(0.05, 1.0 + i * 0.05, cam, walkKeys, true, 0.2)
      expect(adapter!.activeClipName).toBe('Walk_Natural')

      const runKeys = new Set<string>(['w', 'shift'])
      for (let i = 0; i < 12; i++) ctrl.update(0.05, 2.0 + i * 0.05, cam, runKeys, true, 0.2)
      expect(adapter!.activeClipName).toBe('Run_Natural')

      for (let i = 0; i < 12; i++) ctrl.update(0.05, 3.0 + i * 0.05, cam, idleKeys, true, 0.2)
      ctrl.triggerEmote('waving')
      ctrl.update(0.05, 4.0, cam, idleKeys, true, 0.2)
      expect(adapter!.activeClipName).toBe('Greet_Wave_Talk')

      ctrl.dispose()
      expect(adapter!.isDisposed()).toBe(true)
    })
  })

  describe('Villagers (AgentAvatar3D) & KineticCorridors Player Yield / Fauna Reactions', () => {
    it('makes villagers sidestep or yield politely within 2.4m of the player and respond to triggerGreetingNear', () => {
      const playerPos = new THREE.Vector3(0, 0, 0)
      let playerActive = false
      const avatarSys = createNaHangAgentAvatars({
        world: {
          getWalkableHeight: (x, z) => world.getWalkableHeight(x, z),
          sampleGroundY: (x, z) => world.getWalkableHeight(x, z) - 0.25,
          getPlayerPosition: (out) => {
            if (!playerActive) return false
            out.copy(playerPos)
            return true
          },
        },
      })

      const targetAv = avatarSys.avatars[0]
      expect(targetAv.position.y).toBeCloseTo(
        world.getWalkableHeight(targetAv.position.x, targetAv.position.z) - 0.25 + 0.005,
        3,
      )

      // Place player 1.5m ahead on the villager's spline path and advance frames
      const uAhead = (targetAv.uStation + 1.5 / targetAv.curveLengthM) % 1.0
      const aheadPt = new THREE.Vector3()
      targetAv.curve.getPointAt(uAhead, aheadPt)
      playerPos.set(
        aheadPt.x,
        world.getWalkableHeight(aheadPt.x, aheadPt.z) - 0.25,
        aheadPt.z,
      )
      playerActive = true

      for (let i = 0; i < 45; i++) {
        avatarSys.update(0.05, i * 0.05, null, null, 0.2)
        const distXZ = Math.hypot(
          targetAv.root.position.x - playerPos.x,
          targetAv.root.position.z - playerPos.z,
        )
        // Villager never ghosts through the player capsule!
        expect(distXZ).toBeGreaterThanOrEqual(0.84)
      }

      // Pressing `[E]` via `triggerGreetingNear` makes the villager pause, turn, and wave
      const greeted = avatarSys.triggerGreetingNear(
        targetAv.root.position.x + 1.2,
        targetAv.root.position.z + 1.0,
        4.5,
      )
      expect(greeted).toBe(true)
      avatarSys.update(0.05, 3.0, null, null, 0.2)
      expect(targetAv.activePose).toBe('waving')
      expect(targetAv.liveSpeedMps).toBeLessThan(0.05)

      avatarSys.dispose()
    })

    it('decelerates road scooters to a stop with gentle horn within 7.5m of player and triggers fauna reactions', () => {
      const playerPos = new THREE.Vector3()
      let hasPlayer = false
      let hornCount = 0

      const kineticSys = createNaHangKineticCorridors({
        world,
        getPlayerPosition: (out) => {
          if (!hasPlayer) return false
          out.copy(playerPos)
          return true
        },
        onScooterYieldHorn: () => {
          hornCount++
        },
      })

      const sc0 = kineticSys.acousticEntities.scooters[0]
      const yaw = sc0.getYawRad()
      // Stand 4.2m directly ahead of scooter_0 on its road lane
      const aheadX = sc0.root.position.x + Math.sin(yaw) * 4.2
      const aheadZ = sc0.root.position.z + Math.cos(yaw) * 4.2
      playerPos.set(aheadX, world.getWalkableHeight(aheadX, aheadZ), aheadZ)
      hasPlayer = true

      for (let i = 0; i < 30; i++) {
        kineticSys.update(0.05, 1.0 + i * 0.05)
      }

      expect(sc0.speedFactor).toBeLessThan(0.05)
      expect(sc0.speedMps).toBeLessThan(0.35)
      expect(sc0.hornActive).toBe(true)
      expect(hornCount).toBeGreaterThanOrEqual(1)
      expect(Math.hypot(sc0.root.position.x - playerPos.x, sc0.root.position.z - playerPos.z)).toBeGreaterThan(1.4)

      // Trigger `[E]` fauna interaction on both `Chó Bắc Hà` and `Trâu Bản`
      expect(kineticSys.triggerFaunaInteraction('dog_0_0')).toBe(true)
      expect(kineticSys.triggerFaunaInteraction('buffalo_0_0')).toBe(true)
      kineticSys.update(0.05, 3.0)
      expect(kineticSys.getDynamicObstacles().length).toBeGreaterThanOrEqual(14)

      kineticSys.dispose()
    })
  })
})
