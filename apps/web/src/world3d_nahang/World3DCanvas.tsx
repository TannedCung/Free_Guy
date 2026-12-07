import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import cameraPresetsJson from '@regions/na_hang/camera_presets.json' with { type: 'json' }
import ghibliVfxSpecJson from '@regions/na_hang/ghibli_vfx_spec.json' with { type: 'json' }
import type { DiurnalPresetId, NaHangWeatherId } from './contracts'
import {
  CAMERA_PRESET_BUTTONS,
  DEFAULT_NA_HANG_ROSTER,
  type CinematicShotSpec,
  type NaHangPresetId,
  type World3DCanvasProps,
} from '../world_shared/contracts'
import { WorldHudShell } from '../world_shared/WorldHudShell'
import type { LandmarkAnchor, NaHangWorldModel } from './core/worldTypes'
import { getNaHangWorldModel } from './core/worldModel'
import {
  createGhibliShaderUniforms,
  disposeGhibliPackedWindDepthMaterials,
  enforceGhibliGouacheMaterial,
  type NaHangTerrainAccess,
} from './GhibliMaterials'
import { getSharedGlbAssetRegistry } from './SharedGlbAssetRegistry'
import { createNaHangTerrainSystem } from './TerrainShader'
import { createNaHangWaterAndHydraulics } from './WaterAndHydraulics'
import { createNaHangForestsAndMeadows } from './ForestsAndMeadows'
import { createGhibliSunbeams, type GhibliSunbeamsSystem } from './GhibliSunbeams'
import { GHIBLI_BREEZE_AND_KOMOREBI_SPEC } from './GhibliBreezeKomorebiSpec'
import {
  NAHANG_FIELDS_SPEC,
  createSharedGhibliDetailKit,
  type SharedGhibliDetailKitSystem,
} from './SharedGhibliDetailKit'
import {
  createGhibliVividPondsAndKoi,
  type GhibliVividPondsSystem,
} from './GhibliVividPondsAndKoi'
import {
  createGhibliPostProcessing,
  type GhibliPostAtmosphereFrame,
  type GhibliPostProcessingSystem,
} from './GhibliPostProcessing'
import {
  createGhibliWorldVfxDirector,
  type GhibliVfxSpec,
  type GhibliWorldVfxDiagnostics,
  type GhibliWorldVfxFrame,
  type GhibliWorldVfxSystem,
} from './GhibliWorldVfxDirector'
import {
  createNaHangSkyAndLighting,
  type SkyAndLightingSystem,
} from './SkyAndLighting'
import {
  assembleNaHangWorld,
  type CraftArtisanInstance,
  type WorldAssemblySystem,
} from './WorldAssembly'
import {
  createNaHangKineticCorridors,
  extractStaticTrunkAndBoulderCircles,
  type KineticCorridorsSystem,
} from './KineticCorridors'
import {
  createWorldCollisionAndSurface,
  type CapsuleMoveResult,
  type WorldCollisionAndSurfaceSystem,
} from './WorldCollisionAndSurface'
import {
  createNaHangInteractiveWorldEffects,
  type InteractiveEffectsDiagnostics,
  type InteractivePromptSnapshot,
  type InteractiveTriggerResult,
  type InteractiveWorldEffectsSystem,
} from './InteractiveWorldEffects'
import {
  NA_HANG_PERSONAS,
  createNaHangAgentAvatars,
  type AgentAvatarInstance,
  type NaHangAgentAvatarsHandle,
} from './AgentAvatar3D'
import {
  buildNaHangDropPlaces,
  createNaHangPlayerController,
  tileToWorldXZ,
  worldXZToTile,
  type DropPlaceOption,
  type NaHangPlayerControllerHandle,
  type PlayerCharacterSpec,
  type PlayerTelemetrySnapshot,
} from './PlayerController'
import {
  DropCharacterOverlay,
  type DropWizardStep,
  type NewSimCharacterForm,
} from './DropCharacterOverlay'
import {
  createNaHangSpatialAudioEngine,
  type NaHangSpatialAudioEngine,
} from './audio/NaHangSpatialAudioEngine'
import type {
  NaHangAudioDiagnostics,
  NaHangAudioMixerState,
  NaHangMusicMode,
} from './audio/audioContracts'
import type { NaHangCoupledMechanicsSnapshot } from './CoupledMechanics'
import { detectIntegratedGpu, detectSoftwareOrConstrainedGpu } from '../utils/renderQuality'
import { HEADLESS_TICK_INTERVAL_MS } from '../utils/headlessMode'

export type MillWorkshopFocusView = 'sluice_wheel' | 'sawmill_cutaway' | 'forge_anvil_closeup'

/**
 * Pure zero-GC carved terrain height sampler for Na Hang Valley.
 * Precomputes spillway chute axes, hoisted rockfill wing segments (`wingSegs`),
 * wing/knee AABB early-out bounds, powerhouse axes, and compound terrace pads once
 * so >100k boot/foliage queries allocate zero objects per call.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function createCarvedTerrainHeightSampler(
  world: NaHangWorldModel,
): (x: number, z: number) => number {
  const weirPt = world.spillwayProfile.weirCenter
  const chuteEndPt = world.spillwayProfile.chuteEnd
  const dxCh = chuteEndPt[0] - weirPt[0]
  const dzCh = chuteEndPt[1] - weirPt[1]
  const lenCh = Math.hypot(dxCh, dzCh) || 1
  const uxCh = dxCh / lenCh
  const uzCh = dzCh / lenCh
  const maxChuteReach = Math.max(lenCh + 14.0, 138.0)

  const kneePt = world.damCrestPolyline[7]
  const seEndPt = world.damCrestPolyline[world.damCrestPolyline.length - 1]
  const dxSe = seEndPt[0] - kneePt[0]
  const dzSe = seEndPt[1] - kneePt[1]
  const lenSe = Math.hypot(dxSe, dzSe) || 1
  const uxSe = dxSe / lenSe
  const uzSe = dzSe / lenSe

  const wingStartPt = world.damCrestPolyline[5]
  const wingMidPt = world.damCrestPolyline[6]
  const dxWingA = wingMidPt[0] - wingStartPt[0]
  const dzWingA = wingMidPt[1] - wingStartPt[1]
  const lenWingA = Math.hypot(dxWingA, dzWingA) || 1
  const uxWingA = dxWingA / lenWingA
  const uzWingA = dzWingA / lenWingA

  const dxWingB = kneePt[0] - wingMidPt[0]
  const dzWingB = kneePt[1] - wingMidPt[1]
  const lenWingB = Math.hypot(dxWingB, dzWingB) || 1
  const uxWingB = dxWingB / lenWingB
  const uzWingB = dzWingB / lenWingB

  // Hoisted once outside the hot sampler closure (0 allocations per call)
  const wingSegs: ReadonlyArray<{
    p0: readonly [number, number]
    ux: number
    uz: number
    len: number
  }> = [
    { p0: wingStartPt, ux: uxWingA, uz: uzWingA, len: lenWingA },
    { p0: wingMidPt, ux: uxWingB, uz: uzWingB, len: lenWingB },
  ]
  // Exact AABB around wing polyline `[5]->[6]->[7]` padded by 61m: outside this box,
  // both `minAbsWingDist >= 61 > 60` and `rKnee >= 61 > 58`, so wing/knee carving is strictly zero.
  const wingMinX = Math.min(wingStartPt[0], wingMidPt[0], kneePt[0]) - 61.0
  const wingMaxX = Math.max(wingStartPt[0], wingMidPt[0], kneePt[0]) + 61.0
  const wingMinZ = Math.min(wingStartPt[1], wingMidPt[1], kneePt[1]) - 61.0
  const wingMaxZ = Math.max(wingStartPt[1], wingMidPt[1], kneePt[1]) + 61.0

  const phAnchor = world.landmarks.powerhouse
  const nwUx = -uzCh
  const nwUz = uxCh
  const phCx = phAnchor.x + uxCh * 8.5 + nwUx * 3.0
  const phCz = phAnchor.z + uzCh * 8.5 + nwUz * 3.0

  // Precomputed terrestrial compound terrace pads (preserves exact `world.getTerrainHeight(x, z)` at centers!)
  const terracePadIds = [
    { lm: world.landmarks.la_ca_quan_cafe, rInner: 8.5, rOuter: 19.0, maxCut: 1.8 },
    { lm: world.landmarks.na_hang_camping, rInner: 10.5, rOuter: 22.0, maxCut: 1.2 },
    { lm: world.landmarks.substation_220kv, rInner: 34.0, rOuter: 54.0, maxCut: 2.2 },
    { lm: world.landmarks.tay_homestead_west_1, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_west_2, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_west_3, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_west_4, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_south_1, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_south_2, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_south_3, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
  ]
  const terracePads = [
    ...terracePadIds.map((p) => ({
      x: p.lm.x,
      z: p.lm.z,
      centerY: world.getTerrainHeight(p.lm.x, p.lm.z),
      rInner: p.rInner,
      rOuter: p.rOuter,
      maxCut: p.maxCut,
    })),
    { x: -584, z: 254, centerY: world.getTerrainHeight(-584, 254), rInner: 8.5, rOuter: 17.0, maxCut: 1.4 },
    { x: -598, z: 274, centerY: world.getTerrainHeight(-598, 274), rInner: 5.5, rOuter: 12.0, maxCut: 1.1 },
    { x: -622, z: 246, centerY: world.getTerrainHeight(-622, 246), rInner: 5.5, rOuter: 12.0, maxCut: 1.1 },
    { x: -576, z: 236, centerY: world.getTerrainHeight(-576, 236), rInner: 8.0, rOuter: 16.5, maxCut: 1.6 },
  ]
  let padMinX = Infinity
  let padMaxX = -Infinity
  let padMinZ = Infinity
  let padMaxZ = -Infinity
  for (let i = 0; i < terracePads.length; i++) {
    const tp = terracePads[i]
    if (tp.x - tp.rOuter < padMinX) padMinX = tp.x - tp.rOuter
    if (tp.x + tp.rOuter > padMaxX) padMaxX = tp.x + tp.rOuter
    if (tp.z - tp.rOuter < padMinZ) padMinZ = tp.z - tp.rOuter
    if (tp.z + tp.rOuter > padMaxZ) padMaxZ = tp.z + tp.rOuter
  }

  return (x: number, z: number): number => {
    let h = world.getTerrainHeight(x, z)

    // 1. Recess DEM strictly INSIDE the NW concrete ski-jump spillway chute (`latCh <= 39.8m`),
    //    and cap overhanging outer chute flanks (`latCh = 39.2..62.0m`) WITHOUT ever lifting
    //    `wallShoulderY` into a ridge at the chute toe or Dividing Mole neck!
    const rxCh = x - weirPt[0]
    const rzCh = z - weirPt[1]
    const sCh = rxCh * uxCh + rzCh * uzCh
    const seLatCh = rxCh * uzCh - rzCh * uxCh
    const latCh = Math.abs(seLatCh)
    if (sCh > -6.0 && sCh < maxChuteReach && latCh < 62.0) {
      let chuteFloorTarget = 80.0
      if (sCh <= 8.0) {
        chuteFloorTarget = 80.0
      } else if (sCh <= 56.0) {
        chuteFloorTarget = THREE.MathUtils.lerp(80.0, 48.0, (sCh - 8.0) / 48.0)
      } else if (sCh <= 84.0) {
        chuteFloorTarget = 45.8
      } else {
        chuteFloorTarget = THREE.MathUtils.lerp(
          45.8,
          37.0,
          THREE.MathUtils.clamp((sCh - 84.0) / 16.0, 0, 1),
        )
      }

      if (latCh < 40.2) {
        const wLong =
          THREE.MathUtils.smoothstep(sCh, -6.0, 4.0) *
          (1.0 - THREE.MathUtils.smoothstep(sCh, maxChuteReach - 14.0, maxChuteReach))
        const wLat = 1.0 - THREE.MathUtils.smoothstep(latCh, 36.8, 40.2)
        const w = wLong * wLat
        if (w > 0.001) {
          h = THREE.MathUtils.lerp(h, Math.min(h, chuteFloorTarget), w)
        }
      } else if (sCh > 2.0 && sCh < 92.0 && !world.isTailraceWater(x, z) && !world.isReservoirWater(x, z)) {
        const wLongSh =
          THREE.MathUtils.smoothstep(sCh, 2.0, 12.0) *
          (1.0 - THREE.MathUtils.smoothstep(sCh, 76.0, 92.0))
        const wLatSh =
          THREE.MathUtils.smoothstep(latCh, 39.2, 41.5) *
          (1.0 - THREE.MathUtils.smoothstep(latCh, 46.0, 62.0))
        const wSh = wLongSh * wLatSh * 0.72
        if (wSh > 0.001) {
          const wallShoulderCapY = Math.max(world.TAILRACE_WATER_Y + 5.5, chuteFloorTarget + 7.2)
          h = THREE.MathUtils.lerp(h, Math.min(h, wallShoulderCapY), wSh)
        }
      }
    }

    // 2. Recess DEM bulge inside the SE CFRD 1:1.45 stone riprap slope (`kneePt -> seEndPt`),
    //    the Powerhouse-to-knee rockfill wing (`damCrestPolyline[5] -> kneePt`), AND the radial convex fan at `kneePt`!
    const rxSe = x - kneePt[0]
    const rzSe = z - kneePt[1]
    const sSe = rxSe * uxSe + rzSe * uzSe
    const dDownSe = -rxSe * uzSe + rzSe * uxSe
    if (sSe > -6.0 && sSe < lenSe - 12.0 && dDownSe > 5.0 && dDownSe < 60.0) {
      const wLong =
        THREE.MathUtils.smoothstep(sSe, -6.0, 6.0) *
        (1.0 - THREE.MathUtils.smoothstep(sSe, lenSe - 24.0, lenSe - 12.0))
      const wDown =
        THREE.MathUtils.smoothstep(dDownSe, 5.0, 9.0) *
        (1.0 - THREE.MathUtils.smoothstep(dDownSe, 52.0, 60.0))
      const w = wLong * wDown
      if (w > 0.001) {
        const riprapSlopeY = 96.5 - (dDownSe - 5.5) / 1.45 - 2.6
        h = THREE.MathUtils.lerp(h, Math.min(h, riprapSlopeY), w)
      }
    }

    if (x >= wingMinX && x <= wingMaxX && z >= wingMinZ && z <= wingMaxZ) {
      // Compute true closest perpendicular distance to the 2-segment wing polyline `[5]->[6]->[7]`
      // so concave turns NEVER carve inside `±5.2m` of the adjacent crest road segment!
      let minAbsWingDist = Infinity
      let bestSignedDownWing = -999.0
      let bestAlongOk = false
      for (let wi = 0; wi < wingSegs.length; wi++) {
        const ws = wingSegs[wi]
        const rxW = x - ws.p0[0]
        const rzW = z - ws.p0[1]
        const sClamped = THREE.MathUtils.clamp(rxW * ws.ux + rzW * ws.uz, 0, ws.len)
        const cxW = ws.p0[0] + ws.ux * sClamped
        const czW = ws.p0[1] + ws.uz * sClamped
        const dSeg = Math.hypot(x - cxW, z - czW)
        if (dSeg < minAbsWingDist) {
          minAbsWingDist = dSeg
          bestSignedDownWing = -(x - cxW) * ws.uz + (z - czW) * ws.ux
          const rawS = rxW * ws.ux + rzW * ws.uz
          bestAlongOk = (wi > 0 || rawS > 2.0) && (wi < wingSegs.length - 1 || rawS < ws.len + 16.0)
        }
      }
      if (bestAlongOk && bestSignedDownWing > 5.0 && minAbsWingDist > 5.0 && minAbsWingDist < 60.0) {
        const wDownW =
          THREE.MathUtils.smoothstep(minAbsWingDist, 5.0, 8.2) *
          (1.0 - THREE.MathUtils.smoothstep(minAbsWingDist, 50.0, 60.0))
        if (wDownW > 0.001) {
          const wingSlopeY = 96.5 - Math.max(0, minAbsWingDist - 5.2) / 1.45 - 3.4
          h = THREE.MathUtils.lerp(h, Math.min(h, wingSlopeY), wDownW)
        }
      }

      // Radial convex bend recession at `kneePt` (`[7]`) strictly outside `5.0m` crest core
      const rKnee = Math.hypot(rxSe, rzSe)
      if (rKnee > 5.0 && rKnee < 58.0 && (dDownSe > 3.5 || bestSignedDownWing > 3.5)) {
        const wKnee =
          THREE.MathUtils.smoothstep(rKnee, 5.0, 8.5) *
          (1.0 - THREE.MathUtils.smoothstep(rKnee, 50.0, 58.0))
        if (wKnee > 0.001) {
          const kneeSlopeY = 96.5 - (rKnee - 5.5) / 1.45 - 3.2
          h = THREE.MathUtils.lerp(h, Math.min(h, kneeSlopeY), wKnee)
        }
      }
    }

    // 3. Powerhouse draft-tube forebay, rear stepped Intake Retaining Headwall cut, & SE bank shoulder grading
    const rxPh = x - phCx
    const rzPh = z - phCz
    const phLocalX = rxPh * nwUx + rzPh * nwUz
    const phLocalZ = rxPh * uxCh + rzPh * uzCh
    if (phLocalX > -45.0 && phLocalX < 25.0 && phLocalZ > 16.5 && phLocalZ < 48.0) {
      const wPx =
        THREE.MathUtils.smoothstep(phLocalX, -45.0, -40.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalX, 20.0, 25.0))
      const wPz =
        THREE.MathUtils.smoothstep(phLocalZ, 16.5, 20.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalZ, 40.0, 48.0))
      const wP = wPx * wPz
      if (wP > 0.001) {
        h = THREE.MathUtils.lerp(h, Math.min(h, 39.2), wP)
      }
    } else if (phLocalX > -47.0 && phLocalX < 49.0 && phLocalZ > -52.0 && phLocalZ < -19.5) {
      const wIx =
        THREE.MathUtils.smoothstep(phLocalX, -47.0, -41.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalX, 43.0, 49.0))
      const wIz =
        THREE.MathUtils.smoothstep(phLocalZ, -52.0, -46.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalZ, -22.5, -19.5))
      const wI = wIx * wIz
      if (wI > 0.001) {
        const uBack = THREE.MathUtils.clamp((-phLocalZ - 20.0) / 32.0, 0, 1)
        const intakeCutY = 47.0 + uBack * 44.5
        h = THREE.MathUtils.lerp(h, Math.min(h, intakeCutY), wI)
      }
    } else if (
      phLocalX > 43.0 &&
      phLocalX < 74.0 &&
      phLocalZ > -18.0 &&
      phLocalZ < 15.0 &&
      !world.isTailraceWater(x, z)
    ) {
      const wBx =
        THREE.MathUtils.smoothstep(phLocalX, 43.0, 47.5) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalX, 62.0, 74.0))
      const wBz =
        THREE.MathUtils.smoothstep(phLocalZ, -18.0, -12.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalZ, 9.5, 15.0))
      const wB = wBx * wBz * 0.65
      if (wB > 0.001) {
        h = THREE.MathUtils.lerp(h, 53.0, wB)
      }
    }

    // 4. Gentle perimeter terrace collar easing around terrestrial compounds (`centerY` strictly unchanged!)
    if (x >= padMinX && x <= padMaxX && z >= padMinZ && z <= padMaxZ) {
      for (let i = 0; i < terracePads.length; i++) {
        const tp = terracePads[i]
        const dxT = x - tp.x
        const dzT = z - tp.z
        if (Math.abs(dxT) > tp.rOuter || Math.abs(dzT) > tp.rOuter) continue
        const r = Math.hypot(dxT, dzT)
        if (r > 1.5 && r < tp.rOuter && !world.isTailraceWater(x, z) && !world.isReservoirWater(x, z)) {
          const wIn = THREE.MathUtils.smoothstep(r, 1.5, tp.rInner * 0.55)
          const wOut = 1.0 - THREE.MathUtils.smoothstep(r, tp.rInner, tp.rOuter)
          const wPad = wIn * wOut * 0.68
          if (wPad > 0.001) {
            const clampedTarget = THREE.MathUtils.clamp(tp.centerY, h - tp.maxCut, h + tp.maxCut * 0.65)
            h = THREE.MathUtils.lerp(h, clampedTarget, wPad)
          }
        }
      }
    }

    // 5. Keep open-channel reservoir shoal vertices submerged (`<= RESERVOIR_WATER_Y - 1.8m`)
    if (
      world.isReservoirWater(x, z) &&
      world.isReservoirWater(x + 8, z) &&
      world.isReservoirWater(x - 8, z) &&
      world.isReservoirWater(x, z + 8) &&
      world.isReservoirWater(x, z - 8)
    ) {
      h = Math.min(h, world.RESERVOIR_WATER_Y - 1.85)
    }

    return h
  }
}

export interface NaHangCollisionAndInteractTestApi {
  dropPlayerAt: (
    x: number,
    z: number,
    options?: {
      name?: string
      styleIndex?: number
      yawRad?: number
      frameCamera?: boolean
      skipSettle?: boolean
    },
  ) => { x: number; y: number; z: number; yawRad: number }
  removePlayer: () => void
  walkPlayerToward: (
    targetX: number,
    targetZ: number,
    options?: { steps?: number; dt?: number; run?: boolean; frameCamera?: boolean },
  ) => {
    startX: number
    startY: number
    startZ: number
    endX: number
    endY: number
    endZ: number
    surfaceY: number
    footSinkErrorM: number
    blockedAny: boolean
    lastHitObstacleId: string | null
    lastHitTag: string | null
  }
  sampleSurface: (
    x: number,
    z: number,
    refY?: number,
  ) => {
    trueWalkableY: number
    carvedTerrainY: number
    modelWalkableY: number
    isPointWalkable: boolean
    hasColliderOverlap: boolean
  }
  resolveCapsuleStep: (
    curX: number,
    curY: number,
    curZ: number,
    targetX: number,
    targetZ: number,
    radiusM?: number,
  ) => CapsuleMoveResult
  triggerInteraction: (
    hotspotId?: string,
    renderFrames?: number,
  ) => {
    triggered: InteractiveTriggerResult | null
    activePrompt: InteractivePromptSnapshot | null
    diagnostics: InteractiveEffectsDiagnostics
  }
  emitFootstepVfx: (kind?: 'step' | 'run_step' | 'jump_land', count?: number) => void
  stepFrames: (frames?: number, dt?: number) => void
  getState: () => {
    hasPlayer: boolean
    isControllingPlayer: boolean
    playerPos: { x: number; y: number; z: number; yawRad: number } | null
    surfaceYAtPlayer: number | null
    uInteractorPos: [number, number, number, number]
    staticColliderCount: number
    dynamicColliderCount: number
    placedColliderCount: number
    walkableDeckCount: number
    activePrompt: InteractivePromptSnapshot | null
    interactiveDiagnostics: InteractiveEffectsDiagnostics
    hotspots: ReadonlyArray<{
      id: string
      title: string
      actionLabel: string
      category: string
      worldX: number
      worldY: number
      worldZ: number
    }>
  }
}

export interface NaHangDebugTelemetry {
  readonly sunbeamCount: number
  readonly grassTuftCount: number
  readonly wildflowerCount: number
  readonly pollenMoteCount: number
  readonly canopyAnchorCount: number
  readonly sunbeamIntensity: number
  readonly pollenIntensity: number
  readonly sunbeamMeshVisible: boolean
  readonly windStrength: number
  readonly diurnal: DiurnalPresetId
  readonly weather: NaHangWeatherId
  readonly sharedSpecVersion: string
  readonly detailBotanicalCount: number
  readonly detailTotalCount: number
  readonly detailGlbHydrated: boolean
  readonly vividPondCount: number
  readonly koiCount: number
  readonly vfx: GhibliWorldVfxDiagnostics
  readonly postComposerActive: boolean
  readonly postBloomStrength: number
  readonly postVignette: number
  readonly rainIntensity: number
  readonly nocturnalGlow: number
  readonly mistDensity: number
  readonly lightningFlash: number
  readonly rendererCalls: number
  readonly rendererTriangles: number
  readonly pixelRatio: number
  readonly useHardwareMsaa: boolean
}

export interface NaHangHeadlessTestApi {
  isHeadless: () => boolean
  setHeadless: (next: boolean) => void
  stepHeadless: (dtSec?: number) => void
  getStats: () => {
    isHeadless: boolean
    renderFrameCount: number
    headlessTickCount: number
    camPos: [number, number, number]
    listenerPos: [number, number, number]
    following: ActiveFollowTarget | null
  }
}

declare global {
  interface Window {
    __naHangSetPreset?: (presetId: string) => void
    __naHangSetAtmosphere?: (
      diurnal?: DiurnalPresetId,
      weather?: NaHangWeatherId,
      immediate?: boolean,
    ) => void
    __naHangFlyImmediate?: (presetId: string) => void
    __naHangFocusArtisan?: (idOrIndex: string | number, immediate?: boolean) => boolean
    __naHangFocusMillView?: (view: MillWorkshopFocusView, immediate?: boolean) => void
    __naHangSetCinemaShot?: (shotIndex: number, immediate?: boolean) => void
    __naHangSetMillSluice?: (opening01: number) => void
    __naHangSetDamGates?: (opening01: number) => void
    __naHangSetCutaway?: (open: boolean | number) => void
    __naHangGetMechanics?: () => NaHangCoupledMechanicsSnapshot
    __naHangSetMusicMode?: (mode: NaHangMusicMode) => void
    __naHangAudioDiagnostics?: () => NaHangAudioDiagnostics
    __naHangUnlockAudio?: () => Promise<boolean>
    __naHangTestCollisionAndInteract?: NaHangCollisionAndInteractTestApi
    __naHangDebug?: NaHangDebugTelemetry
    __naHangHeadlessTestApi?: NaHangHeadlessTestApi
  }
}

export type { NaHangPresetId, World3DCanvasProps } from '../world_shared/contracts'

interface CameraPresetSpec {
  id: NaHangPresetId
  keyLabel: string
  shortLabel: string
  position: THREE.Vector3
  target: THREE.Vector3
}

interface SelectedVillagerInfo {
  id: string
  name: string
  role: string
  activity: string
  pronunciatio: string
  traitsSummary: string
}

interface SelectedFaunaInfo {
  id: string
  vietnameseName: string
  speciesSubtitle: string
  pronunciatio: string
  motionSummary: string
  acousticSummary: string
  root: THREE.Object3D
  eyeOffsetY: number
  camDistM: number
}

type ActiveFollowTarget =
  | { kind: 'villager'; id: string }
  | { kind: 'artisan'; id: string }
  | { kind: 'fauna'; id: string }

interface DevTelemetrySnapshot {
  fps: number
  drawCalls: number
  triangles: number
  camPos: [number, number, number]
  kineticConcentrationPct: number
  activeSpatialVoices: number
  audioAssetsSummary: string
  dominantHydraulicZone: string
  musicSummary: string
}


const DEFAULT_CAMERA_FOV_DEG = 46
const PORTRAIT_CAMERA_FOV_DEG = 34
const PORTRAIT_TARGET_HEIGHT_M = 1.32
const PORTRAIT_EYE_LIFT_M = 0.56
const PORTRAIT_HORIZ_DIST_M = 3.35

const CINEMATIC_REEL_SHOTS: ReadonlyArray<CinematicShotSpec> = (
  (cameraPresetsJson as { cinematicReelShots?: unknown[] }).cinematicReelShots ?? []
).map((raw) => {
  const s = raw as Record<string, unknown>
  const vec3 = (v: unknown): readonly [number, number, number] => {
    const arr = Array.isArray(v) ? v : [0, 0, 0]
    return [Number(arr[0] ?? 0), Number(arr[1] ?? 0), Number(arr[2] ?? 0)]
  }
  return {
    id: String(s.id ?? ''),
    title: String(s.title ?? ''),
    subtitle: String(s.subtitle ?? ''),
    corner: String(s.corner ?? ''),
    shotType: String(s.shotType ?? ''),
    posStart: vec3(s.posStart),
    posEnd: vec3(s.posEnd),
    targetStart: vec3(s.targetStart),
    targetEnd: vec3(s.targetEnd),
    fovDeg: Number(s.fovDeg ?? 36),
    durationSec: Number(s.durationSec ?? 5),
    dofFocusM: Number(s.dofFocusM ?? 12),
    dofAperture: Number(s.dofAperture ?? 3.2),
    diurnal: String(s.diurnal ?? 'day'),
    stationId: s.stationId ? String(s.stationId) : null,
    focusPersonaId: s.focusPersonaId ? String(s.focusPersonaId) : null,
  }
})

function normalizeCinemaQueryBoot(): { active: boolean; shotIndex: number } {
  if (typeof window === 'undefined' || CINEMATIC_REEL_SHOTS.length === 0) {
    return { active: false, shotIndex: 0 }
  }
  const params = new URLSearchParams(window.location.search)
  const rawShot = params.get('shot')
  let parsedShot: number | null = null
  if (rawShot !== null && rawShot.trim() !== '') {
    const n = Number(rawShot.trim())
    if (Number.isFinite(n)) {
      parsedShot = Math.max(0, Math.min(CINEMATIC_REEL_SHOTS.length - 1, Math.trunc(n)))
    }
  }
  const rawCinema = (params.get('cinema') || '').trim().toLowerCase()
  const explicitCinema =
    rawCinema === '1' || rawCinema === 'true' || rawCinema === 'on'
      ? true
      : rawCinema === '0' || rawCinema === 'false' || rawCinema === 'off'
        ? false
        : null
  const active = explicitCinema !== null ? explicitCinema : parsedShot !== null
  return { active, shotIndex: parsedShot ?? 0 }
}

function cubicEaseInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/** C2-continuous quintic Hermite ease for studio-grade camera dolly tracks */
function smoothstepC2(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t
  return x * x * x * (x * (x * 6 - 15) + 10)
}

/**
 * Builds the 6 canonical camera presets directly from `NaHangWorldModel` landmark & hydraulic anchors.
 */
function buildCameraPresets(world: NaHangWorldModel): Record<NaHangPresetId, CameraPresetSpec> {
  const weir = world.spillwayProfile.weirCenter
  const pool = world.spillwayProfile.plungePoolCenter
  const ph = world.landmarks.powerhouse
  const cafe = world.landmarks.la_ca_quan_cafe
  const bridge = world.landmarks.gam_river_bridge
  const pier = world.landmarks.hao_nam_pier
  const lc = world.landmarks.lang_chai_floating_village
  const bc = world.landmarks.be_ca_fish_cages
  const hs2 = world.landmarks.tay_homestead_west_2

  const safeCamPos = (x: number, minLiftY: number, absY: number, z: number): THREE.Vector3 => {
    const cx = THREE.MathUtils.clamp(x, -world.HALF_WORLD_W + 24, world.HALF_WORLD_W - 24)
    const cz = THREE.MathUtils.clamp(z, -world.HALF_WORLD_D + 24, world.HALF_WORLD_D - 24)
    const groundY = Math.max(world.getWalkableHeight(cx, cz), world.getWaterSurfaceY(cx, cz) ?? -Infinity)
    return new THREE.Vector3(cx, Math.max(absY, groundY + minLiftY), cz)
  }

  return {
    overview: {
      id: 'overview',
      keyLabel: '1',
      shortLabel: 'Overview',
      position: safeCamPos(-295, 58, 202, 342),
      target: new THREE.Vector3(44, 68, -32),
    },
    dam_spillway: {
      id: 'dam_spillway',
      keyLabel: '2',
      shortLabel: 'Spillway',
      position: safeCamPos(pool[0] - 86, 36, world.TAILRACE_WATER_Y + 66, pool[1] + 92),
      target: new THREE.Vector3(weir[0] + 22, world.TAILRACE_WATER_Y + 26, weir[1] + 36),
    },
    powerhouse_grid: {
      id: 'powerhouse_grid',
      keyLabel: '3',
      shortLabel: 'Powerhouse & 220kV',
      position: safeCamPos(ph.x - 164, 28, world.TAILRACE_WATER_Y + 58, ph.z + 176),
      target: new THREE.Vector3(ph.x + 14, world.TAILRACE_WATER_Y + 18, ph.z + 46),
    },
    riverside_bridge_cafe: {
      id: 'riverside_bridge_cafe',
      keyLabel: '4',
      shortLabel: 'Bridge & Café',
      position: safeCamPos(cafe.x + 54, 22, world.TAILRACE_WATER_Y + 34, cafe.z - 66),
      target: new THREE.Vector3((bridge.x + cafe.x) * 0.5, world.TAILRACE_WATER_Y + 8, (bridge.z + cafe.z) * 0.5),
    },
    floating_village_cove: {
      id: 'floating_village_cove',
      keyLabel: '5',
      shortLabel: 'Floating Cove',
      position: safeCamPos(lc.x + 88, 18, world.RESERVOIR_WATER_Y + 21, lc.z - 32),
      target: new THREE.Vector3(0.5 * (lc.x + bc.x) - 2 + pier.x * 0.0, world.RESERVOIR_WATER_Y + 2.5, 0.5 * (lc.z + bc.z)),
    },
    tay_foothill_terraces: {
      id: 'tay_foothill_terraces',
      keyLabel: '6',
      shortLabel: 'Tày Craft Village',
      position: safeCamPos(-552, 20, hs2.y + 22, 304),
      target: new THREE.Vector3(-598, hs2.y + 3.5, 254),
    },
    watermill_forge: {
      id: 'watermill_forge',
      keyLabel: '7',
      shortLabel: 'Mill & Forge',
      position: new THREE.Vector3(-622.5, 70.6, 236.2),
      target: new THREE.Vector3(-632.5, 68.0, 226.0),
    },
  }
}

/**
 * Prevents the interactive camera from dipping below terrain, bridge decks, or water surfaces.
 */
function clampCameraAboveTerrain(
  world: NaHangWorldModel,
  pos: THREE.Vector3,
  minClearanceM = 3.8,
  sampleSurfaceY?: (x: number, z: number) => number,
): void {
  pos.x = THREE.MathUtils.clamp(pos.x, -world.HALF_WORLD_W + 14, world.HALF_WORLD_W + 14)
  pos.z = THREE.MathUtils.clamp(pos.z, -world.HALF_WORLD_D + 14, world.HALF_WORLD_D + 14)
  const terrainY = sampleSurfaceY ? sampleSurfaceY(pos.x, pos.z) : world.getWalkableHeight(pos.x, pos.z)
  const waterY = world.getWaterSurfaceY(pos.x, pos.z) ?? -Infinity
  const floorY = Math.max(terrainY, waterY) + minClearanceM
  if (pos.y < floorY) {
    pos.y = floorY
  }
}

/**
 * Ray-marches the heightfield + 3D decks along a world camera ray (`O(1)` zero-mesh-raycast cost)
 * to convert `dropMode` & click-to-walk clicks into world/tile coordinates.
 */
function raymarchHeightfieldClick(
  world: NaHangWorldModel,
  rayOrigin: THREE.Vector3,
  rayDir: THREE.Vector3,
  outHit: THREE.Vector3,
  sampleSurfaceY?: (x: number, z: number) => number,
): boolean {
  const maxDist = 2400
  const getSurf = sampleSurfaceY ?? ((x: number, z: number) => world.getWalkableHeight(x, z))
  let prevT = 1.5
  let prevDiff =
    rayOrigin.y +
    rayDir.y * prevT -
    Math.max(
      getSurf(rayOrigin.x + rayDir.x * prevT, rayOrigin.z + rayDir.z * prevT),
      world.getWaterSurfaceY(rayOrigin.x + rayDir.x * prevT, rayOrigin.z + rayDir.z * prevT) ?? -Infinity,
    )
  for (let t = 4.5; t <= maxDist; t += 3.5) {
    const px = rayOrigin.x + rayDir.x * t
    const py = rayOrigin.y + rayDir.y * t
    const pz = rayOrigin.z + rayDir.z * t
    if (Math.abs(px) > world.HALF_WORLD_W && Math.abs(pz) > world.HALF_WORLD_D && t > 400) continue
    const h = Math.max(getSurf(px, pz), world.getWaterSurfaceY(px, pz) ?? -Infinity)
    const diff = py - h
    if (diff <= 0 && prevDiff >= 0) {
      const frac = prevDiff / Math.max(1e-4, prevDiff - diff)
      const hitT = prevT + (t - prevT) * frac
      outHit.set(rayOrigin.x + rayDir.x * hitT, rayOrigin.y + rayDir.y * hitT, rayOrigin.z + rayDir.z * hitT)
      return true
    }
    prevT = t
    prevDiff = diff
  }
  return false
}

function formatVillagerInfo(av: AgentAvatarInstance): SelectedVillagerInfo {
  const ap = av.persona.appearance
  return {
    id: av.id,
    name: av.persona.name,
    role: av.persona.roleTitle,
    activity: av.currentActivity,
    pronunciatio: av.pronunciatio,
    traitsSummary: `${ap.stature} • ${ap.bodyBuild} • ${ap.headgear.replace(/_/g, ' ')} • ${ap.heldProp.replace(/_/g, ' ')}`,
  }
}

function inferPersonaStyleIndex(text: string, fallback = 6): number {
  const hay = text.toLowerCase()
  if (hay.includes('dam') || hay.includes('evn') || hay.includes('inspect')) return 0
  if (hay.includes('weav') || hay.includes('chàm') || hay.includes('artisan')) return 1
  if (hay.includes('220') || hay.includes('grid') || hay.includes('power') || hay.includes('tech')) return 2
  if (hay.includes('cafe') || hay.includes('coffee') || hay.includes('barista') || hay.includes('tea')) return 3
  if (hay.includes('fish') || hay.includes('angler')) return 4
  if (hay.includes('boat') || hay.includes('skipper') || hay.includes('captain')) return 5
  if (hay.includes('pinwheel') || hay.includes('school') || hay.includes('runner')) return 7
  return fallback
}

interface RuntimeController {
  flyToPreset: (presetId: NaHangPresetId, immediate?: boolean) => void
  flyToPoint: (x: number, y: number, z: number) => void
  flyToCameraTarget: (
    camX: number,
    camY: number,
    camZ: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    durationSec?: number,
  ) => void
  flyToPlayer3rdPerson: (x: number, y: number, z: number, yawRad?: number) => void
  focusCraftArtisan: (artisanId: string, immediate?: boolean) => CraftArtisanInstance | null
  focusMillView: (view: MillWorkshopFocusView, immediate?: boolean) => void
  focusVillagerPortrait: (villagerId: string) => AgentAvatarInstance | null
  focusFaunaPortrait: (faunaId: string) => SelectedFaunaInfo | null
  getFaunaList: () => ReadonlyArray<SelectedFaunaInfo>
  resetPlayerFollowAnchor: () => void
  setDiurnal: (preset: DiurnalPresetId) => void
  setWeatherState: (weather: NaHangWeatherId) => void
  setCinematicMode: (active: boolean, shotIndex?: number) => void
  stepCinematicShot: (delta: number) => void
  jumpToCinematicShot: (index: number) => void
  setFollowTarget: (target: ActiveFollowTarget | null) => void
  setSelectedAvatarId: (id: string | null) => void
  setDevDebug: (enabled: boolean) => void
  skySys: SkyAndLightingSystem
  sunbeamsSys: GhibliSunbeamsSystem
  detailKitSys: SharedGhibliDetailKitSystem
  vividPondsSys: GhibliVividPondsSystem
  worldVfxSys: GhibliWorldVfxSystem
  postProcessSys: GhibliPostProcessingSystem
  assemblySys: WorldAssemblySystem
  collisionSys: WorldCollisionAndSurfaceSystem
  interactiveSys: InteractiveWorldEffectsSystem
  kineticSys: KineticCorridorsSystem
  avatarSys: NaHangAgentAvatarsHandle
  playerSys: NaHangPlayerControllerHandle
  audioSys: NaHangSpatialAudioEngine
  triggerActiveObjectInteraction: () => InteractiveTriggerResult | null
}
// Pre-allocated scratch vectors for zero-GC camera flight, WASD & Follow-Cam
const _camForward = new THREE.Vector3()
const _camRight = new THREE.Vector3()
const _upAxis = new THREE.Vector3(0, 1, 0)
const _followPos = new THREE.Vector3()
const _followLook = new THREE.Vector3()
const _desiredFollowCam = new THREE.Vector3()
const _npcFollowAnchor = new THREE.Vector3()
const _faunaWorldPos = new THREE.Vector3()
const _faunaPickProj = new THREE.Vector3()
const _playerPos = new THREE.Vector3()
const _prevPlayerPos = new THREE.Vector3()
const _playerFollowAnchor = new THREE.Vector3()
const _desiredPlayerAnchor = new THREE.Vector3()
const _rayOrigin = new THREE.Vector3()
const _rayDir = new THREE.Vector3()
const _dropHit = new THREE.Vector3()
const _cinemaDollyPos = new THREE.Vector3()
const _cinemaDollyTarget = new THREE.Vector3()
const _cinemaFwd = new THREE.Vector3()
const _cinemaRight = new THREE.Vector3()
const _cinemaUp = new THREE.Vector3()
const _walkTestCam = new THREE.PerspectiveCamera(46, 16 / 9, 0.3, 5400)
const _capsuleStepScratch: CapsuleMoveResult = {
  x: 0,
  y: 0,
  z: 0,
  blocked: false,
  hitObstacleId: null,
  hitTag: null,
}


export function World3DCanvas({
  className = '',
  agents,
  dropMode = false,
  onMapClick,
  initialCharacterId = null,
  initialOpenDropWizard = false,
  simId,
  isSimAdmin = false,
  isAuthenticated = false,
  defaultExplorerName = 'Valley Explorer',
  openDropWizardNonce,
  externalControlRequest = null,
  onDropCharacterToSimulation,
  onPlayerTileChange,
  qualityTier = 'high',
  onAutoDowngradeQuality,
  headless = false,
}: World3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const compassDialRef = useRef<SVGSVGElement | null>(null)
  const ctrlRef = useRef<RuntimeController | null>(null)

  const dropModeRef = useRef(dropMode)
  const onMapClickRef = useRef(onMapClick)
  const agentsRef = useRef(agents)

  const [isCaptureMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('capture') === '1'
  })
  const [isSimHudMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('simhud') === '1'
  })
  const [bootCinema] = useState<{ active: boolean; shotIndex: number }>(normalizeCinemaQueryBoot)

  const worldModel = useMemo(() => getNaHangWorldModel(), [])
  const dropPlaces = useMemo(() => buildNaHangDropPlaces(worldModel), [worldModel])

  const [activePreset, setActivePreset] = useState<NaHangPresetId>('overview')
  const [cinematicActive, setCinematicActive] = useState<boolean>(bootCinema.active)
  const [cinematicShotIndex, setCinematicShotIndex] = useState<number>(bootCinema.shotIndex)
  const [diurnal, setDiurnal] = useState<DiurnalPresetId>('day')
  const [weather, setWeather] = useState<NaHangWeatherId>('sunny_breeze')
  const [audioMixerOpen, setAudioMixerOpen] = useState<boolean>(false)
  const [mechanicsOpen, setMechanicsOpen] = useState<boolean>(false)
  const [cutawayOpen, setCutawayOpen] = useState<boolean>(false)
  const [millSluicePct, setMillSluicePct] = useState<number>(84)
  const [damGatesPct, setDamGatesPct] = useState<number>(85)
  const [mechHudReadout, setMechHudReadout] = useState<{
    wheelRpm: number
    hearthTempC: number
    turbineRpm: number
    anvilStrikes: number
  }>({ wheelRpm: 20.6, hearthTempC: 1015, turbineRpm: 115, anvilStrikes: 0 })
  const [audioMixer, setAudioMixer] = useState<NaHangAudioMixerState>(() => ({
    unlocked: false,
    muted: isCaptureMode,
    masterVolume: 0.85,
    spatialVolume: 0.92,
    musicVolume: 0.68,
    musicMode: 'auto_diurnal',
  }))
  const [selectedArtisan, setSelectedArtisan] = useState<CraftArtisanInstance | null>(null)
  const [selectedVillager, setSelectedVillager] = useState<SelectedVillagerInfo | null>(null)
  const [selectedFauna, setSelectedFauna] = useState<SelectedFaunaInfo | null>(null)
  const [selectedLandmark, setSelectedLandmark] = useState<LandmarkAnchor | null>(null)
  const [followTarget, setFollowTargetState] = useState<ActiveFollowTarget | null>(null)
  const [devOpen, setDevOpen] = useState<boolean>(false)
  const [telemetry, setTelemetry] = useState<DevTelemetrySnapshot>({
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    camPos: [0, 0, 0],
    kineticConcentrationPct: 96.8,
    activeSpatialVoices: 0,
    audioAssetsSummary: '0 .ogg',
    dominantHydraulicZone: 'song_gam_river',
    musicSummary: 'day',
  })

  // Drop Character -> Pick Place -> Real-Time Player Control state
  const [wizardStep, setWizardStep] = useState<DropWizardStep>(() => {
    if (isCaptureMode) return 'closed'
    if (initialCharacterId) return 'place'
    if (initialOpenDropWizard) return 'character'
    return 'closed'
  })
  const [pendingSpec, setPendingSpec] = useState<PlayerCharacterSpec>(() => ({
    characterId: initialCharacterId ?? null,
    agentId: null,
    name: defaultExplorerName || 'Valley Explorer',
    pronunciatio: '🧭',
    styleIndex: 6,
    currently: 'Exploring Na Hang Valley',
  }))
  const [previewPlaceId, setPreviewPlaceId] = useState<string | null>(null)
  const [activePlayer, setActivePlayer] = useState<PlayerCharacterSpec | null>(null)
  const [isControllingPlayer, setIsControllingPlayer] = useState<boolean>(false)
  const [playerTelemetry, setPlayerTelemetry] = useState<PlayerTelemetrySnapshot | null>(null)
  const [activeInteractPrompt, setActiveInteractPrompt] =
    useState<InteractivePromptSnapshot | null>(null)
  const [dropSubmitting, setDropSubmitting] = useState<boolean>(false)
  const [dropError, setDropError] = useState<string | null>(null)

  const wizardStepRef = useRef<DropWizardStep>(wizardStep)
  const isControllingPlayerRef = useRef<boolean>(isControllingPlayer)
  const pendingSpecRef = useRef<PlayerCharacterSpec>(pendingSpec)
  const onPlayerTileChangeRef = useRef(onPlayerTileChange)
  const confirmMapClickDropRef = useRef<(worldX: number, worldZ: number) => void>(() => {})
  const lastPromptKeyRef = useRef<string>('')
  const effectiveQualityTier: 'fast' | 'balanced' | 'high' = isCaptureMode ? 'high' : qualityTier
  const qualityTierRef = useRef<'fast' | 'balanced' | 'high'>(effectiveQualityTier)
  const applyQualityTierRef = useRef<(tier: 'fast' | 'balanced' | 'high') => void>(() => {})
  const onAutoDowngradeQualityRef = useRef(onAutoDowngradeQuality)
  const mechanicsOpenRef = useRef<boolean>(mechanicsOpen)
  const bootCinemaRef = useRef<{ active: boolean; shotIndex: number }>(bootCinema)
  const headlessRef = useRef<boolean>(Boolean(headless) && !isCaptureMode)
  const applyHeadlessModeRef = useRef<(next: boolean) => void>(() => {})

  useEffect(() => {
    dropModeRef.current = dropMode
    onMapClickRef.current = onMapClick
  }, [dropMode, onMapClick])

  useEffect(() => {
    wizardStepRef.current = wizardStep
    if (wizardStep !== 'place') {
      ctrlRef.current?.playerSys.setDropPreviewPoint(null)
    } else if (ctrlRef.current && dropPlaces.length > 0) {
      const targetPlace =
        dropPlaces.find((p) => p.id === previewPlaceId) ?? dropPlaces[0]
      ctrlRef.current.playerSys.setDropPreviewPoint({ x: targetPlace.x, z: targetPlace.z })
    }
  }, [wizardStep, previewPlaceId, dropPlaces])

  useEffect(() => {
    isControllingPlayerRef.current = isControllingPlayer
    if (isControllingPlayer) {
      ctrlRef.current?.resetPlayerFollowAnchor()
    }
  }, [isControllingPlayer])

  useEffect(() => {
    pendingSpecRef.current = pendingSpec
  }, [pendingSpec])

  useEffect(() => {
    onPlayerTileChangeRef.current = onPlayerTileChange
  }, [onPlayerTileChange])

  useEffect(() => {
    onAutoDowngradeQualityRef.current = onAutoDowngradeQuality
  }, [onAutoDowngradeQuality])

  useEffect(() => {
    mechanicsOpenRef.current = mechanicsOpen
  }, [mechanicsOpen])

  useEffect(() => {
    qualityTierRef.current = effectiveQualityTier
    applyQualityTierRef.current(effectiveQualityTier)
  }, [effectiveQualityTier])

  useEffect(() => {
    const effective = Boolean(headless) && !isCaptureMode
    headlessRef.current = effective
    applyHeadlessModeRef.current(effective)
  }, [headless, isCaptureMode])

  useEffect(() => {
    agentsRef.current = agents
    if (agents && ctrlRef.current) {
      ctrlRef.current.avatarSys.syncExternalAgents(agents)
    }
  }, [agents])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const initW = host.clientWidth || 1360
    const initH = host.clientHeight || 768
    const initTier: 'fast' | 'balanced' | 'high' = isCaptureMode ? 'high' : qualityTierRef.current
    const isConstrainedGpu = !isCaptureMode && detectSoftwareOrConstrainedGpu()
    const isIntegratedGpu = !isCaptureMode && !isConstrainedGpu && detectIntegratedGpu()
    const rawDeviceDpr = window.devicePixelRatio || 1
    // Never combine 4x hardware MSAA + DPR > 1.0 or run 4x MSAA on integrated/constrained GPUs:
    // - Capture mode keeps native MSAA at DPR 1.0.
    // - HiDPI displays (>= 1.5x) rely on native pixel density (up to 1.5x on HIGH) with antialias:false.
    // - Detected HiDPI integrated GPUs decouple internal HDR render scale (~1.1x) + 5-tap AMD CAS
    //   reconstruction onto the native 1.5x swapchain (full HIGH detail, ~46% fewer fragments).
    const useHardwareMsaa =
      isCaptureMode ||
      (initTier !== 'fast' && !isConstrainedGpu && !isIntegratedGpu && rawDeviceDpr < 1.5)
    const resolveTierDpr = (tier: 'fast' | 'balanced' | 'high'): number => {
      if (isCaptureMode) return 1
      if (tier === 'fast') return 0.75
      if (tier === 'balanced') return 1.0
      return useHardwareMsaa ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5)
    }
    const resolveInternalPostScale = (
      tier: 'fast' | 'balanced' | 'high',
      displayDpr: number,
    ): { internalDpr: number; casSharpness: number } => {
      if (!isCaptureMode && isIntegratedGpu && tier === 'high' && displayDpr > 1.15) {
        return { internalDpr: 1.1, casSharpness: 0.55 }
      }
      return { internalDpr: displayDpr, casSharpness: 0.0 }
    }
    const initDpr = resolveTierDpr(initTier)
    const initPostScale = resolveInternalPostScale(initTier, initDpr)

    const renderer = new THREE.WebGLRenderer({
      antialias: useHardwareMsaa,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isCaptureMode,
    })
    renderer.setSize(initW, initH)
    renderer.setPixelRatio(initDpr)
    renderer.shadowMap.enabled = initTier !== 'fast'
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.06
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    host.innerHTML = ''
    host.appendChild(renderer.domElement)

    const world = getNaHangWorldModel()
    const presets = buildCameraPresets(world)
    const sharedUniforms = createGhibliShaderUniforms(world.TAILRACE_WATER_Y)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(DEFAULT_CAMERA_FOV_DEG, initW / initH, 0.3, 5400)
    camera.position.copy(presets.overview.position)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.085
    controls.maxPolarAngle = Math.PI * 0.488
    controls.minDistance = 1.65
    controls.maxDistance = 1350
    controls.target.copy(presets.overview.target)
    controls.update()

    // Precomputed zero-GC carved terrain height sampler (hoisted wingSegs + AABB guards)
    const sampleCarvedTerrainHeight = createCarvedTerrainHeightSampler(world)

    // Forward reference so `terrainAccess.isStructureFootprint` uses exact assembled footprints
    let assemblyRef: WorldAssemblySystem | null = null
    const normalScratch = new THREE.Vector3()
    const nonNaturalLandmarks = Object.values(world.landmarks).filter(
      (lm) => lm.category !== 'natural_feature',
    )
    const terrainAccess: NaHangTerrainAccess = {
      worldWidthM: world.WORLD_WIDTH_M,
      worldDepthM: world.WORLD_DEPTH_M,
      reservoirWaterY: world.RESERVOIR_WATER_Y,
      spillwayWeirY: world.SPILLWAY_WEIR_Y,
      tailraceWaterY: world.TAILRACE_WATER_Y,
      getTerrainHeight: sampleCarvedTerrainHeight,
      getSkirtTerrainHeight: sampleCarvedTerrainHeight,
      getTerrainNormal: (x, z, out) => {
        const dst = out ?? normalScratch
        const n = world.getTerrainNormal(x, z)
        return dst.set(n[0], n[1], n[2])
      },
      getBiomeSample: (x, z) => world.biomeSampler.sampleBiome(x, z),
      isReservoirWater: (x, z) => world.isReservoirWater(x, z),
      isTailraceWater: (x, z) => world.isTailraceWater(x, z),
      getRoadDistance: (x, z) => world.queryRoadNearest(x, z).distanceM,
      isStructureFootprint: (x, z) => {
        if (assemblyRef) return assemblyRef.isStructureFootprint(x, z)
        for (let i = 0; i < nonNaturalLandmarks.length; i++) {
          const lm = nonNaturalLandmarks[i]
          if (
            Math.abs(x - lm.x) <= lm.footprintM[0] * 0.56 + 6 &&
            Math.abs(z - lm.z) <= lm.footprintM[1] * 0.56 + 6
          ) {
            return true
          }
        }
        return false
      },
    }

    // 1. Sky, Cumulus Billows, Weather & Diurnal Lighting
    const skySys = createNaHangSkyAndLighting({
      sharedUniforms,
      terrain: terrainAccess,
      initialDiurnal: 'day',
      initialWeather: 'sunny_breeze',
      enableShadows: initTier !== 'fast',
      shadowMapSize: initTier === 'balanced' ? 1024 : 2048,
    })
    scene.add(skySys.group)

    // 2. Water & Hydraulics (updated immediately with exact DamAndSpillway chute profile below)
    const waterSys = createNaHangWaterAndHydraulics({
      terrain: terrainAccess,
      sharedUniforms,
      skirtHalfExtentM: world.SKIRT_HALF_EXTENT_M,
      spillwayFlowRate: 0.88,
    })
    scene.add(waterSys.group)

    // 3. World Assembly (Hero Engineering, Bridges, Tày Homesteads, Floating Village, 220kV Grid)
    const paddyPolygons = NAHANG_FIELDS_SPEC.parcels.map((p) => p.verticesXZ)
    const assemblySys = assembleNaHangWorld({
      world,
      sharedUniforms,
      skySys,
      waterSys,
      qualityTier: initTier,
      isCaptureMode,
      paddyPolygons,
    })
    assemblyRef = assemblySys
    scene.add(assemblySys.group)

    // 4. Terrain & Horizon Skirt (using exact road & courtyard gouache overlays from WorldAssembly)
    const terrainSys = createNaHangTerrainSystem({
      terrain: terrainAccess,
      sharedUniforms,
      skirtHalfExtentM: world.SKIRT_HALF_EXTENT_M,
      roads: assemblySys.roadOverlays,
      courtyards: assemblySys.courtyardOverlays,
    })
    ;(terrainSys as { bakeStaticAlbedo?: (r: THREE.WebGLRenderer) => void }).bakeStaticAlbedo?.(
      renderer,
    )
    scene.add(terrainSys.group)

    // 5. Normal-Transferred Canopy Groves, Bamboo, Banana & Sunlit Ribbon Grass Meadows
    const foliageSys = createNaHangForestsAndMeadows({
      terrain: terrainAccess,
      sharedUniforms,
      meadowClearings: assemblySys.meadowClearings,
      fieldsSpec: NAHANG_FIELDS_SPEC,
      chunkedMeadowsOnly: true,
    })
    scene.add(foliageSys.group)

    // 5A. Studio Ghibli Volumetric *Komorebi* Canopy Sunbeams & Sunlit Forest Pollen Motes
    const sunbeamTerrainSource = {
      worldWidthM: terrainAccess.worldWidthM,
      worldDepthM: terrainAccess.worldDepthM,
      sampleRenderedHeight: terrainSys.sampleRenderedHeight,
      isReservoirWater: terrainAccess.isReservoirWater,
      isTailraceWater: terrainAccess.isTailraceWater,
      getRoadDistance: terrainAccess.getRoadDistance,
      isStructureFootprint: terrainAccess.isStructureFootprint,
    }
    const sunbeamsSys = createGhibliSunbeams({
      terrain: sunbeamTerrainSource,
      sharedUniforms,
      anchors: foliageSys.canopySunbeamAnchors,
      optics: GHIBLI_BREEZE_AND_KOMOREBI_SPEC.komorebi,
    })
    scene.add(sunbeamsSys.group)

    // 5B. Cross-Engine Shared .glb Botanical & Countryside Micro-Detail Scatter (23 .glb kit + catenary wires)
    const detailKitSys = createSharedGhibliDetailKit({
      terrain: terrainAccess,
      sharedUniforms,
      qualityTier: initTier,
    })
    scene.add(detailKitSys.group)

    // 5C. Vivid Turquoise Koi Ponds & Clear Weir-Stream Pools (Kohaku Koi + crisp offset floor shadows)
    const vividPondsSys = createGhibliVividPondsAndKoi({
      terrain: sunbeamTerrainSource,
      sharedUniforms,
      initialQualityTier: initTier,
    })
    scene.add(vividPondsSys.group)

    // 5D. 7-Layer GPU-Instanced Kazuo Oga World VFX Director (Petals, Smoke, Campfires, Lanterns, Mist, Rain, Spillway Spray)
    const worldVfxSys = createGhibliWorldVfxDirector({
      terrain: terrainAccess,
      sharedUniforms,
      initialTier: initTier,
      isCaptureMode,
      vfxSpec: ghibliVfxSpecJson as unknown as GhibliVfxSpec,
      registerCampfireLantern: skySys.registerNocturnalLantern,
    })
    scene.add(worldVfxSys.group)

    // 5E. Fused Selective HDR Dual-Kawase Bloom + Kazuo Oga Filmic Grading + Optional CAS (tiered + zero-GC)
    const postProcessSys = createGhibliPostProcessing({
      renderer,
      scene,
      camera,
      width: initW,
      height: initH,
      pixelRatio: initDpr,
      internalPixelRatio: initPostScale.internalDpr,
      casSharpness: initPostScale.casSharpness,
      initialTier: initTier,
      isConstrainedGpu,
      isCaptureMode,
      useMsaa: useHardwareMsaa,
    })
    const renderFrame = (): void => {
      postProcessSys.render()
    }

    // 5B. Zero-GC 2.5D Surface-Height & 16m Spatial-Hash Capsule Collision Engine
    //     Fuses exact rendered `terrainSys.sampleRenderedHeight`, road/dam deckSpans, 27 `walkableDecks`, 296 `placedColliders` + forest trunks!
    const collisionSys = createWorldCollisionAndSurface({
      world,
      sampleRenderedTerrainHeight: terrainSys.sampleRenderedHeight,
      staticColliders: assemblySys.placedColliders,
      walkableDecks: assemblySys.walkableDecks,
      placedStructures: assemblySys.placedStructures,
    })
    const trunkCircles = extractStaticTrunkAndBoulderCircles(foliageSys.group, {
      minRadiusM: 0.24,
      maxRadiusM: 0.62,
      tag: 'tree_trunk',
    })
    for (let i = 0; i < trunkCircles.length; i++) {
      const tc = trunkCircles[i]
      if (
        world.queryRoadNearest(tc.x, tc.z).distanceM >= 4.2 &&
        !assemblySys.isStructureFootprint(tc.x, tc.z)
      ) {
        collisionSys.registerStaticCircle(
          tc.x,
          tc.z,
          tc.radiusM,
          tc.bottomY,
          tc.topY,
          tc.id,
          tc.tag,
        )
      }
    }

    // Forward references so villagers, scooters & audio cross-link cleanly with zero circular init issues
    let playerSysRef: NaHangPlayerControllerHandle | null = null
    let audioSysRef: NaHangSpatialAudioEngine | null = null
    const getActivePlayerPosition = (out: THREE.Vector3): boolean =>
      playerSysRef ? playerSysRef.getPosition(out) : false

    // 6. Concentrated Kinetic Corridors (`>= 85%` in 4 Focal Zones: Boats, Scooters, Carp, Egrets, Birds)
    const kineticSys = createNaHangKineticCorridors({
      world,
      sampleGroundY: collisionSys.sampleTrueWalkableSurfaceY,
      getPlayerPosition: getActivePlayerPosition,
      onScooterYieldHorn: (_scooterId, hx, hy, hz) => {
        audioSysRef?.playInteractionCue('scooter_yield_horn', hx, hy, hz)
      },
      sharedUniforms,
      skySys,
      qualityTier: initTier,
      isCaptureMode,
      showDebugRoutes: false,
    })
    scene.add(kineticSys.group)
    const kineticAudit = kineticSys.getKineticAuditStats()

    // 7. Individualized 7D Studio Ghibli / Tày Personas (`+0.005m` exact road/bridge/plinth seating + player yield)
    const avatarSys = createNaHangAgentAvatars(
      {
        getWalkableHeight: (x, z) => collisionSys.sampleTrueWalkableSurfaceY(x, z),
        sampleGroundY: collisionSys.sampleTrueWalkableSurfaceY,
        getPlayerPosition: getActivePlayerPosition,
        isPointWalkable: collisionSys.isPointWalkable,
      },
      {
        sharedUniforms,
        externalAgents: agentsRef.current,
        qualityTier: initTier,
        isCaptureMode,
        showDebugRoutes: false,
        sampleGroundY: collisionSys.sampleTrueWalkableSurfaceY,
        getPlayerPosition: getActivePlayerPosition,
      },
    )
    scene.add(avatarSys.group)

    const applyGouacheToRoot = (root: THREE.Object3D): void => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            enforceGhibliGouacheMaterial(m, sharedUniforms)
          }
        }
      })
    }

    // 8. Interactive User-Dropped Player Avatar, Ground Preview Beacon & Capsule-Collision Waypoint Controller
    const playerSys = createNaHangPlayerController({
      world,
      collisionWorld: collisionSys,
      sharedUniforms,
      onMaterialCreated: (root) => {
        applyGouacheToRoot(root)
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (obj.renderOrder === 0) {
              const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material
              if (mat && !mat.transparent && mat.depthWrite !== false) {
                obj.renderOrder = -4
              }
            }
            if (obj.castShadow) {
              obj.layers.enable(2)
            }
          }
        })
      },
    })
    playerSysRef = playerSys
    scene.add(playerSys.group)
    if (wizardStepRef.current === 'place' && playerSys.dropPlaces.length > 0) {
      const p0 = playerSys.dropPlaces[0]
      playerSys.setDropPreviewPoint({ x: p0.x, z: p0.z })
    }

    // Bind live `sharedUniforms` + Kazuo Oga gouache shader across all dynamic corridor & avatar meshes
    for (const grp of [kineticSys.group, avatarSys.group]) {
      applyGouacheToRoot(grp)
    }

    // Explicit Hardware Early-Z Opaque Draw Order (100% bit-identical, rejects 40-65% occluded Terrain fragments):
    //   -4: Hero opaque structures & moving characters/vehicles (WorldAssembly, Avatars, Player, KineticCorridors)
    //   -3: Opaque foliage, detail kit & pond beds (ForestsAndMeadows, SharedGhibliDetailKit, VividPonds)
    //   -2: Opaque deep-water core (set directly in WaterAndHydraulics)
    //    0: CoreTerrainMesh & HorizonSkirtMesh LAST among all opaques
    //    1: SkyDomeMesh; 2+: transparent meshes (untouched)
    const applyOpaqueEarlyZRenderOrder = (root: THREE.Object3D, order: number): void => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.renderOrder !== 0) return
        const mat = obj.material
        if (Array.isArray(mat)) {
          let allOpaque = true
          for (let i = 0; i < mat.length; i++) {
            const m = mat[i]
            if (!m || m.transparent || m.depthWrite === false) {
              allOpaque = false
              break
            }
          }
          if (allOpaque) obj.renderOrder = order
        } else if (mat && !mat.transparent && mat.depthWrite !== false) {
          obj.renderOrder = order
        }
      })
    }
    applyOpaqueEarlyZRenderOrder(assemblySys.group, -4)
    applyOpaqueEarlyZRenderOrder(avatarSys.group, -4)
    applyOpaqueEarlyZRenderOrder(playerSys.group, -4)
    applyOpaqueEarlyZRenderOrder(kineticSys.group, -4)
    applyOpaqueEarlyZRenderOrder(foliageSys.group, -3)
    applyOpaqueEarlyZRenderOrder(detailKitSys.group, -3)
    applyOpaqueEarlyZRenderOrder(vividPondsSys.group, -3)

    // 9. Phase 6 Multi-Specialist 3D Spatial Soundscape & Non-Spatial Ghibli × Tày Score
    const audioSys = createNaHangSpatialAudioEngine({
      world,
      placedStructures: assemblySys.placedStructures,
      spillwayProfileSpec: assemblySys.spillwayProfileSpec,
      kineticEntities: kineticSys.acousticEntities,
      getAvatars: () => avatarSys.avatars,
      isCaptureMode,
      onStateChange: (st) => setAudioMixer(st),
    })
    audioSysRef = audioSys

    // 10. Tactile Studio Ghibli Interactive World Effects (`[E]` Hotspots, Contact Springs, Dust & Water Ripples)
    const interactiveSys = createNaHangInteractiveWorldEffects({
      world,
      sharedUniforms,
      placedStructures: assemblySys.placedStructures,
      craftArtisans: assemblySys.craftArtisans,
      getVillagers: () => avatarSys.avatars,
      buffaloes: kineticSys.acousticEntities.buffaloes,
      dogs: kineticSys.acousticEntities.dogs,
      isCaptureMode,
      onToggleCutaway: () => {
        const nextOpen = assemblySys.mechanics.toggleCutaway()
        setCutawayOpen(nextOpen)
      },
      onToggleMillSluice: () => {
        const next = assemblySys.mechanics.snapshot.millSluiceTarget01 > 0.15 ? 0.0 : 0.92
        assemblySys.mechanics.setMillSluiceOpening(next)
        setMillSluicePct(Math.round(next * 100))
      },
      onStokeForgeBellows: () => {
        assemblySys.mechanics.setMillSluiceOpening(1.0)
        setMillSluicePct(100)
      },
      onAdjustDamGates: () => {
        const cur = assemblySys.mechanics.snapshot.damGateTarget01
        const next = cur > 0.75 ? 0.35 : cur > 0.15 ? 0.0 : 0.9
        assemblySys.mechanics.setDamGateOpening(next)
        setDamGatesPct(Math.round(next * 100))
      },
      onGreetVillager: (_villagerId, vx, vz) => {
        avatarSys.triggerGreetingNear(vx, vz, 5.2)
      },
      onGreetArtisan: () => {
        // Artisan continues craft gesture while player waves & 3D greeting chime plays
      },
      onInteractFauna: (faunaId, _species, fx, fz) => {
        if (!kineticSys.triggerFaunaInteraction(faunaId)) {
          kineticSys.triggerFaunaInteractionNear(fx, fz, 5.5)
        }
      },
      onContactFoley: (kind, worldPos) => {
        audioSys.playInteractionCue(kind, worldPos.x, worldPos.y, worldPos.z)
      },
      onPlaySpatialEffect: (effectKind, worldPos) => {
        audioSys.playInteractionCue(effectKind, worldPos.x, worldPos.y, worldPos.z)
      },
      onPlayerInteractPose: (targetPos, pose) => {
        playerSys.faceTowardsAndEmote(targetPos.x, targetPos.z, pose)
      },
    })
    scene.add(interactiveSys.group)

    let lastBumpObstacleId: string | null = null
    let lastBumpTag: string | null = null
    playerSys.onFootstepOrLand = (ev) => {
      interactiveSys.handleFootstepOrLand(ev)
    }
    playerSys.onObstacleBump = (hitId, hitTag, bx, by, bz) => {
      lastBumpObstacleId = hitId
      lastBumpTag = hitTag
      interactiveSys.notifyObstacleBump(hitId, hitTag, bx, by, bz)
    }

    // Pre-cache stationary 7 craft artisan world positions once for zero-GC dynamic circle push each frame
    const artisanObstacleCoords: Array<{ id: string; x: number; y: number; z: number }> = []
    for (let i = 0; i < assemblySys.craftArtisans.length; i++) {
      const ca = assemblySys.craftArtisans[i]
      ca.getWorldFocusTarget(_followPos, _followLook, _desiredFollowCam)
      artisanObstacleCoords.push({
        id: ca.id,
        x: _followPos.x,
        y: _followPos.y,
        z: _followPos.z,
      })
    }

    const interactivePlayerScratch = {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      yawRad: 0,
      speedMps: 0,
      isRunning: false,
      isGrounded: true,
      jumpOffsetY: 0,
    }
    let hasPrevPlayerFrame = false

    const playerAudioScratch = {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      isMoving: false,
      isRunning: false,
    }

    // Build pickable & followable Highland Fauna registry from `kineticSys.acousticEntities`
    const faunaTargets: SelectedFaunaInfo[] = []
    kineticSys.acousticEntities.buffaloes.forEach((b, idx) => {
      faunaTargets.push({
        id: b.id,
        vietnameseName: `Trâu Bản & Cò Đậu Lưng #${idx + 1}`,
        speciesSubtitle: 'Highland Water Buffalo & Cattle Egret',
        pronunciatio: '🐃',
        motionSummary: 'Grazing highland meadow with nodding crescent horns, ear flicks & perched white egret',
        acousticSummary: 'Deep nasal nghé ọ chest call + weathered bronze/bamboo neck-bell clinks',
        root: b.root,
        eyeOffsetY: 1.25,
        camDistM: 6.4,
      })
    })
    kineticSys.acousticEntities.dogs.forEach((d, idx) => {
      faunaTargets.push({
        id: d.id,
        vietnameseName: `Chó Bắc Hà #${idx + 1}`,
        speciesSubtitle: 'Fluffy Northern Highland Spitz',
        pronunciatio: '🐕',
        motionSummary: 'Alert bounding highland gait with plumed tail wag & curious head tilt',
        acousticSummary: 'Friendly highland double-bark & playful greeting yips within 28m',
        root: d.root,
        eyeOffsetY: 0.58,
        camDistM: 4.4,
      })
    })
    kineticSys.acousticEntities.wadingEgrets.forEach((eg, idx) => {
      faunaTargets.push({
        id: eg.id,
        vietnameseName: `Cò Trắng Sông Gâm #${idx + 1}`,
        speciesSubtitle: 'Sculpted Riverbank White Egret',
        pronunciatio: '🦩',
        motionSummary: 'S-curved neck wading, patient water-pecking & preening along Sông Gâm',
        acousticSummary: 'Gentle river-edge wading ripples & shorebird reed rustle',
        root: eg.root,
        eyeOffsetY: 0.72,
        camDistM: 4.6,
      })
    })
    kineticSys.acousticEntities.chickenFlocks.forEach((cf, idx) => {
      faunaTargets.push({
        id: cf.id,
        vietnameseName: `Đàn Gà Bản Tày #${idx + 1}`,
        speciesSubtitle: 'Village Rooster, Hens & Scurrying Chicks',
        pronunciatio: '🐓',
        motionSummary: 'Scratching courtyard earth, bobbing combs & foraging yellow chicks',
        acousticSummary: 'Morning rooster crow & soft courtyard hen clucking',
        root: cf.root,
        eyeOffsetY: 0.45,
        camDistM: 4.5,
      })
    })
    kineticSys.acousticEntities.duckFlocks.forEach((df, idx) => {
      faunaTargets.push({
        id: df.id,
        vietnameseName: `Đàn Vịt Bầu Suối #${idx + 1}`,
        speciesSubtitle: 'Paddling Stream Mallards & Ducks',
        pronunciatio: '🦆',
        motionSummary: 'Bobbing & paddling across the clear mountain stream cove',
        acousticSummary: 'Soft rhythmic quacking & webbed-foot water ripples',
        root: df.root,
        eyeOffsetY: 0.42,
        camDistM: 4.8,
      })
    })

    const faunaMap = new Map<string, SelectedFaunaInfo>()
    for (let i = 0; i < faunaTargets.length; i++) {
      faunaMap.set(faunaTargets[i].id, faunaTargets[i])
    }

    const pickFaunaAtNDC = (
      ndcX: number,
      ndcY: number,
      cam: THREE.Camera,
      maxNdcDist = 0.058,
    ): SelectedFaunaInfo | null => {
      let best: SelectedFaunaInfo | null = null
      let bestD2 = maxNdcDist * maxNdcDist
      for (let i = 0; i < faunaTargets.length; i++) {
        const f = faunaTargets[i]
        if (!f.root.visible) continue
        f.root.updateWorldMatrix(true, false)
        _faunaWorldPos.setFromMatrixPosition(f.root.matrixWorld)
        _faunaPickProj
          .set(_faunaWorldPos.x, _faunaWorldPos.y + f.eyeOffsetY * 0.85, _faunaWorldPos.z)
          .project(cam)
        if (_faunaPickProj.z < -1 || _faunaPickProj.z > 1) continue
        const dx = _faunaPickProj.x - ndcX
        const dy = _faunaPickProj.y - ndcY
        const d2 = dx * dx + dy * dy
        if (d2 < bestD2) {
          bestD2 = d2
          best = f
        }
      }
      return best
    }

    // Smooth camera flight & delta-coupled 360° Follow-Cam state
    const tweenStartPos = new THREE.Vector3()
    const tweenEndPos = new THREE.Vector3()
    const tweenStartTarget = new THREE.Vector3()
    const tweenEndTarget = new THREE.Vector3()
    let tweenActive = false
    let tweenElapsed = 0
    let activeTweenDuration = 0.95
    let followAnchorInitialized = false
    let npcFollowAnchorInit = false

    let currentFollowTarget: ActiveFollowTarget | null = null
    let currentSelectedAvatarId: string | null = null
    let lastArtisanCycleIdx = -1
    let devEnabled = false
    let manualCaptureOverride = isCaptureMode
    let simElapsedSec = 0
    let lastCaptureSimT = 0

    // Zero-GC @Hmdnshi_Yuri Studio Ghibli Cinematic Reel + dynamic FOV controller
    let cinemaActiveRuntime = false
    let cinemaShotIdxRuntime = bootCinemaRef.current.shotIndex
    let cinemaShotElapsedSec = 0
    let desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
    let preCinemaDiurnal: DiurnalPresetId = 'day'

    const syncCameraFov = (stepDt: number, immediate = false): void => {
      const nextFov = immediate
        ? desiredCameraFovDeg
        : Math.abs(camera.fov - desiredCameraFovDeg) < 0.015
          ? desiredCameraFovDeg
          : THREE.MathUtils.lerp(camera.fov, desiredCameraFovDeg, 1.0 - Math.exp(-5.5 * stepDt))
      if (Math.abs(nextFov - camera.fov) > 1e-4) {
        camera.fov = nextFov
        camera.updateProjectionMatrix()
      }
    }

    const resolveShotDiurnal = (raw: string | undefined): DiurnalPresetId => {
      if (raw === 'dawn' || raw === 'day' || raw === 'golden_sunset' || raw === 'night') {
        return raw
      }
      return 'day'
    }

    const enterCinematicShotRuntime = (index: number, immediate = false): void => {
      if (CINEMATIC_REEL_SHOTS.length === 0) return
      const total = CINEMATIC_REEL_SHOTS.length
      const nextIdx = ((index % total) + total) % total
      cinemaShotIdxRuntime = nextIdx
      cinemaShotElapsedSec = 0
      setCinematicShotIndex(nextIdx)

      const shot = CINEMATIC_REEL_SHOTS[nextIdx]
      desiredCameraFovDeg = THREE.MathUtils.clamp(shot.fovDeg, 31, 44)
      const shotDiurnal = resolveShotDiurnal(shot.diurnal)
      skySys.setDiurnalPreset(shotDiurnal, immediate)
      setDiurnal(shotDiurnal)

      if (immediate) {
        _cinemaDollyPos.set(shot.posStart[0], shot.posStart[1], shot.posStart[2])
        _cinemaDollyTarget.set(shot.targetStart[0], shot.targetStart[1], shot.targetStart[2])
        clampCameraAboveTerrain(world, _cinemaDollyPos, 0.55, collisionSys.sampleTrueWalkableSurfaceY)
        camera.position.copy(_cinemaDollyPos)
        controls.target.copy(_cinemaDollyTarget)
        syncCameraFov(0, true)
        camera.lookAt(controls.target)
        camera.updateMatrixWorld()
      }
    }

    const setCinematicModeRuntime = (
      active: boolean,
      shotIndex?: number,
      immediate = false,
      restoreDiurnalOnExit = true,
    ): void => {
      if (!active) {
        const wasActive = cinemaActiveRuntime
        cinemaActiveRuntime = false
        desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
        if (wasActive) {
          setCinematicActive(false)
          if (restoreDiurnalOnExit) {
            skySys.setDiurnalPreset(preCinemaDiurnal, immediate)
            setDiurnal(preCinemaDiurnal)
          }
          if (immediate) {
            syncCameraFov(0, true)
          }
        }
        return
      }

      if (CINEMATIC_REEL_SHOTS.length === 0) return
      if (!cinemaActiveRuntime) {
        preCinemaDiurnal = skySys.getDiurnalPreset()
      }
      if (isControllingPlayerRef.current) {
        isControllingPlayerRef.current = false
        setIsControllingPlayer(false)
      }
      tweenActive = false
      currentFollowTarget = null
      npcFollowAnchorInit = false
      followAnchorInitialized = false
      currentSelectedAvatarId = null
      setFollowTargetState(null)
      setSelectedArtisan(null)
      setSelectedVillager(null)
      setSelectedFauna(null)
      setSelectedLandmark(null)

      cinemaActiveRuntime = true
      setCinematicActive(true)
      const targetIdx = shotIndex !== undefined ? shotIndex : cinemaShotIdxRuntime
      enterCinematicShotRuntime(targetIdx, immediate)
    }

    const stepCinematicShotRuntime = (delta: number, immediate = false): void => {
      if (CINEMATIC_REEL_SHOTS.length === 0) return
      const total = CINEMATIC_REEL_SHOTS.length
      if (!cinemaActiveRuntime) {
        const startIdx = delta >= 0 ? 0 : total - 1
        setCinematicModeRuntime(true, startIdx, immediate)
        return
      }
      const nextIdx = (((cinemaShotIdxRuntime + delta) % total) + total) % total
      enterCinematicShotRuntime(nextIdx, immediate)
    }

    const pressedKeys = new Set<string>()

    const flyToPreset = (presetId: NaHangPresetId, immediate = false): void => {
      setCinematicModeRuntime(false, undefined, immediate, true)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      const spec = presets[presetId] ?? presets.overview
      currentFollowTarget = null
      npcFollowAnchorInit = false
      if (immediate) {
        tweenActive = false
        syncCameraFov(0, true)
        camera.position.copy(spec.position)
        controls.target.copy(spec.target)
        camera.lookAt(spec.target)
        controls.update()
      } else {
        tweenStartPos.copy(camera.position)
        tweenEndPos.copy(spec.position)
        tweenStartTarget.copy(controls.target)
        tweenEndTarget.copy(spec.target)
        activeTweenDuration = 0.95
        tweenElapsed = 0
        tweenActive = true
      }
    }

    const flyToPoint = (x: number, y: number, z: number): void => {
      setCinematicModeRuntime(false, undefined, false, true)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      currentFollowTarget = null
      npcFollowAnchorInit = false
      tweenStartPos.copy(camera.position)
      tweenEndPos.set(x - 42, Math.max(y + 26, world.getWalkableHeight(x - 42, z + 48) + 16), z + 48)
      tweenStartTarget.copy(controls.target)
      tweenEndTarget.set(x, y + 3, z)
      activeTweenDuration = 0.95
      tweenElapsed = 0
      tweenActive = true
    }

    const flyToCameraTarget = (
      camX: number,
      camY: number,
      camZ: number,
      targetX: number,
      targetY: number,
      targetZ: number,
      durationSec = 0.9,
    ): void => {
      setCinematicModeRuntime(false, undefined, false, true)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      currentFollowTarget = null
      npcFollowAnchorInit = false
      tweenStartPos.copy(camera.position)
      tweenEndPos.set(camX, camY, camZ)
      clampCameraAboveTerrain(world, tweenEndPos, 1.4)
      tweenStartTarget.copy(controls.target)
      tweenEndTarget.set(targetX, targetY, targetZ)
      activeTweenDuration = durationSec
      tweenElapsed = 0
      tweenActive = true
    }

    const flyToPlayer3rdPerson = (x: number, y: number, z: number, yawRad = 0): void => {
      setCinematicModeRuntime(false, undefined, false, true)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      currentFollowTarget = null
      npcFollowAnchorInit = false
      followAnchorInitialized = false
      const backDist = 15.5
      const camX = x - Math.sin(yawRad) * backDist
      const camZ = z - Math.cos(yawRad) * backDist
      const camY = Math.max(y + 6.8, world.getWalkableHeight(camX, camZ) + 4.2)
      flyToCameraTarget(camX, camY, camZ, x, y + 1.85, z, 0.72)
    }

    const focusCraftArtisan = (
      artisanId: string,
      immediate = false,
    ): CraftArtisanInstance | null => {
      setCinematicModeRuntime(false, undefined, immediate, true)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      const ca = assemblySys.getCraftArtisanById(artisanId)
      if (!ca) return null
      const idx = assemblySys.craftArtisans.findIndex((item) => item.id === ca.id)
      if (idx >= 0) lastArtisanCycleIdx = idx
      if (isControllingPlayerRef.current) {
        isControllingPlayerRef.current = false
        setIsControllingPlayer(false)
      }
      currentSelectedAvatarId = null
      ca.getWorldFocusTarget(_followPos, _followLook, _desiredFollowCam)
      clampCameraAboveTerrain(world, _desiredFollowCam, 1.35)
      const nextFollow: ActiveFollowTarget = { kind: 'artisan', id: ca.id }
      currentFollowTarget = nextFollow
      npcFollowAnchorInit = false
      setSelectedArtisan(ca)
      setSelectedVillager(null)
      setSelectedFauna(null)
      setSelectedLandmark(null)
      setFollowTargetState(nextFollow)
      if (immediate) {
        tweenActive = false
        syncCameraFov(0, true)
        camera.position.copy(_desiredFollowCam)
        controls.target.copy(_followLook)
        camera.lookAt(controls.target)
        controls.update()
        syncShadowUpdateCadence(false)
        renderFrame()
      } else {
        tweenStartPos.copy(camera.position)
        tweenEndPos.copy(_desiredFollowCam)
        tweenStartTarget.copy(controls.target)
        tweenEndTarget.copy(_followLook)
        activeTweenDuration = 0.78
        tweenElapsed = 0
        tweenActive = true
      }
      return ca
    }

    const focusMillView = (view: MillWorkshopFocusView, immediate = false): void => {
      setCinematicModeRuntime(false, undefined, immediate, true)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      if (isControllingPlayerRef.current) {
        isControllingPlayerRef.current = false
        setIsControllingPlayer(false)
      }
      currentFollowTarget = null
      npcFollowAnchorInit = false
      currentSelectedAvatarId = null
      setFollowTargetState(null)
      setSelectedArtisan(null)
      setSelectedVillager(null)
      setSelectedFauna(null)
      setSelectedLandmark(null)
      setActivePreset('watermill_forge')
      if (view === 'sawmill_cutaway') {
        assemblySys.mechanics.setCutawayOpen(true)
        setCutawayOpen(true)
        assemblySys.watermillForgeBuild.updateMechanics(
          0.016,
          sharedUniforms.uTime.value,
          assemblySys.mechanics.snapshot,
        )
      }
      assemblySys.watermillForgeBuild.getFocusPose(view, _followLook, _desiredFollowCam)
      clampCameraAboveTerrain(world, _desiredFollowCam, 1.25)
      if (immediate) {
        tweenActive = false
        syncCameraFov(0, true)
        camera.position.copy(_desiredFollowCam)
        controls.target.copy(_followLook)
        camera.lookAt(controls.target)
        controls.update()
        syncShadowUpdateCadence(false)
        renderFrame()
      } else {
        tweenStartPos.copy(camera.position)
        tweenEndPos.copy(_desiredFollowCam)
        tweenStartTarget.copy(controls.target)
        tweenEndTarget.copy(_followLook)
        activeTweenDuration = 0.78
        tweenElapsed = 0
        tweenActive = true
      }
    }

    const focusVillagerPortrait = (villagerId: string): AgentAvatarInstance | null => {
      setCinematicModeRuntime(false, undefined, false, true)
      const av = avatarSys.getAvatarById(villagerId)
      if (!av) return null
      if (isControllingPlayerRef.current) {
        isControllingPlayerRef.current = false
        setIsControllingPlayer(false)
      }
      currentSelectedAvatarId = av.id
      avatarSys.getFollowTarget(av.id, _followPos, _followLook)
      // Flattering 3/4 Ghibli portrait camera: ~3.4m distance, +1.32m chest/eye target height, 34 deg FOV
      _followLook.set(_followPos.x, _followPos.y + PORTRAIT_TARGET_HEIGHT_M, _followPos.z)
      const yaw = av.headingYawRad
      const fwdX = Math.sin(yaw)
      const fwdZ = Math.cos(yaw)
      const sideX = Math.cos(yaw)
      const sideZ = -Math.sin(yaw)
      const dirX = fwdX * 0.84 + sideX * 0.54
      const dirZ = fwdZ * 0.84 + sideZ * 0.54
      const dirLen = Math.hypot(dirX, dirZ) || 1
      const camX = _followPos.x + (dirX / dirLen) * PORTRAIT_HORIZ_DIST_M
      const camZ = _followPos.z + (dirZ / dirLen) * PORTRAIT_HORIZ_DIST_M
      const camY = Math.max(
        _followPos.y + PORTRAIT_TARGET_HEIGHT_M + PORTRAIT_EYE_LIFT_M,
        world.getWalkableHeight(camX, camZ) + 0.95,
      )
      _desiredFollowCam.set(camX, camY, camZ)
      clampCameraAboveTerrain(world, _desiredFollowCam, 0.95, collisionSys.sampleTrueWalkableSurfaceY)
      desiredCameraFovDeg = PORTRAIT_CAMERA_FOV_DEG
      const nextFollow: ActiveFollowTarget = { kind: 'villager', id: av.id }
      currentFollowTarget = nextFollow
      npcFollowAnchorInit = false
      setSelectedVillager(formatVillagerInfo(av))
      setSelectedArtisan(null)
      setSelectedFauna(null)
      setSelectedLandmark(null)
      setFollowTargetState(nextFollow)
      tweenStartPos.copy(camera.position)
      tweenEndPos.copy(_desiredFollowCam)
      tweenStartTarget.copy(controls.target)
      tweenEndTarget.copy(_followLook)
      activeTweenDuration = 0.76
      tweenElapsed = 0
      tweenActive = true
      return av
    }

    const focusFaunaPortrait = (faunaId: string): SelectedFaunaInfo | null => {
      setCinematicModeRuntime(false, undefined, false, true)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      const f = faunaMap.get(faunaId)
      if (!f) return null
      if (isControllingPlayerRef.current) {
        isControllingPlayerRef.current = false
        setIsControllingPlayer(false)
      }
      currentSelectedAvatarId = null
      f.root.updateWorldMatrix(true, false)
      _faunaWorldPos.setFromMatrixPosition(f.root.matrixWorld)
      _followLook.set(_faunaWorldPos.x, _faunaWorldPos.y + f.eyeOffsetY, _faunaWorldPos.z)
      const cx = _faunaWorldPos.x - f.camDistM * 0.68
      const cz = _faunaWorldPos.z + f.camDistM * 0.74
      const cy = Math.max(
        _faunaWorldPos.y + f.eyeOffsetY + 1.45,
        world.getWalkableHeight(cx, cz) + 1.85,
      )
      _desiredFollowCam.set(cx, cy, cz)
      clampCameraAboveTerrain(world, _desiredFollowCam, 1.55)
      const nextFollow: ActiveFollowTarget = { kind: 'fauna', id: f.id }
      currentFollowTarget = nextFollow
      npcFollowAnchorInit = false
      setSelectedFauna(f)
      setSelectedArtisan(null)
      setSelectedVillager(null)
      setSelectedLandmark(null)
      setFollowTargetState(nextFollow)
      tweenStartPos.copy(camera.position)
      tweenEndPos.copy(_desiredFollowCam)
      tweenStartTarget.copy(controls.target)
      tweenEndTarget.copy(_followLook)
      activeTweenDuration = 0.78
      tweenElapsed = 0
      tweenActive = true
      return f
    }

    const resolveActiveFollowAnchor = (
      target: ActiveFollowTarget,
      outAnchor: THREE.Vector3,
    ): boolean => {
      if (target.kind === 'villager') {
        if (!avatarSys.getFollowTarget(target.id, _followPos, outAnchor)) return false
        outAnchor.set(_followPos.x, _followPos.y + PORTRAIT_TARGET_HEIGHT_M, _followPos.z)
        return true
      }
      if (target.kind === 'artisan') {
        const ca = assemblySys.getCraftArtisanById(target.id)
        if (!ca) return false
        ca.getWorldFocusTarget(_followPos, outAnchor, _desiredFollowCam)
        return true
      }
      const f = faunaMap.get(target.id)
      if (!f) return false
      f.root.updateWorldMatrix(true, false)
      _faunaWorldPos.setFromMatrixPosition(f.root.matrixWorld)
      outAnchor.set(_faunaWorldPos.x, _faunaWorldPos.y + f.eyeOffsetY, _faunaWorldPos.z)
      return true
    }

    const pushDynamicObstaclesZeroGC = (): void => {
      collisionSys.beginDynamicFrame()

      // 1. 12 Walking Villagers (skip hidden avatar when controlled by player)
      const avatars = avatarSys.avatars
      for (let i = 0; i < avatars.length; i++) {
        const av = avatars[i]
        if (!av.root.visible) continue
        collisionSys.pushDynamicCircle(
          av.position.x,
          av.position.z,
          0.38,
          av.id,
          'villager',
          av.position.y - 0.1,
          av.position.y + 1.72,
        )
      }

      // 2. 7 Station-Bound Tày & Red Dao Craft Artisans
      for (let i = 0; i < artisanObstacleCoords.length; i++) {
        const art = artisanObstacleCoords[i]
        collisionSys.pushDynamicCircle(
          art.x,
          art.z,
          0.42,
          art.id,
          'artisan',
          art.y - 0.1,
          art.y + 1.72,
        )
      }

      // 3. Road Scooters, Water Buffaloes (`Trâu Bản`) & Highland Spitz Dogs (`Chó Bắc Hà`)
      const dynKinetic = kineticSys.getDynamicObstacles()
      for (let i = 0; i < dynKinetic.length; i++) {
        const ob = dynKinetic[i]
        collisionSys.pushDynamicCircle(
          ob.x,
          ob.z,
          ob.radiusM,
          ob.id,
          ob.tag,
          ob.y - 0.15,
          ob.y + 1.85,
        )
      }
    }

    const computeRainIntensityZeroGC = (): number => {
      const wth = skySys.getWeather()
      if (wth === 'monsoon_storm') return 1.0
      if (wth === 'tropical_rain') return 0.78
      if (wth === 'sun_shower_rainbow') return 0.38
      return 0.0
    }

    const interactiveUpdateScratch = {
      dt: 0,
      elapsedSec: 0,
      player: interactivePlayerScratch,
      rainIntensity: 0,
      wetness: 0,
      cameraPos: camera.position,
    }

    const syncInteractiveWorldZeroGC = (dt: number, absTimeSec: number): void => {
      if (playerSys.getPosition(_playerPos)) {
        const groundY = collisionSys.sampleTrueWalkableSurfaceY(
          _playerPos.x,
          _playerPos.z,
          _playerPos.y,
        )
        const moveStepM = hasPrevPlayerFrame
          ? Math.hypot(_playerPos.x - _prevPlayerPos.x, _playerPos.z - _prevPlayerPos.z)
          : 0
        const speedMps = dt > 1e-4 ? moveStepM / dt : 0
        const jumpLift = Math.max(0, _playerPos.y - groundY - 0.01)

        interactivePlayerScratch.active = true
        interactivePlayerScratch.x = _playerPos.x
        interactivePlayerScratch.y = _playerPos.y
        interactivePlayerScratch.z = _playerPos.z
        interactivePlayerScratch.yawRad = playerSys.getHeadingYaw()
        interactivePlayerScratch.speedMps = speedMps
        interactivePlayerScratch.isRunning = speedMps >= 4.15
        interactivePlayerScratch.isGrounded = jumpLift <= 0.04
        interactivePlayerScratch.jumpOffsetY = jumpLift

        _prevPlayerPos.copy(_playerPos)
        hasPrevPlayerFrame = true
      } else {
        interactivePlayerScratch.active = false
        interactivePlayerScratch.speedMps = 0
        interactivePlayerScratch.isRunning = false
        interactivePlayerScratch.isGrounded = true
        interactivePlayerScratch.jumpOffsetY = 0
        hasPrevPlayerFrame = false
      }

      interactiveUpdateScratch.dt = dt
      interactiveUpdateScratch.elapsedSec = absTimeSec
      interactiveUpdateScratch.rainIntensity = computeRainIntensityZeroGC()
      interactiveUpdateScratch.wetness = sharedUniforms.uWetness.value
      interactiveSys.update(interactiveUpdateScratch)

      const prompt = interactiveSys.getActivePrompt()
      const nextKey = prompt ? `${prompt.id}|${prompt.actionLabel}` : ''
      if (nextKey !== lastPromptKeyRef.current) {
        lastPromptKeyRef.current = nextKey
        setActiveInteractPrompt(prompt ? { ...prompt } : null)
      }
    }

    const triggerActiveObjectInteraction = (): InteractiveTriggerResult | null => {
      if (!isCaptureMode && !audioSys.getMixerState().muted && !audioSys.getMixerState().unlocked) {
        void audioSys.unlock()
      }
      const res = interactiveSys.triggerActiveInteraction()
      const refreshed = interactiveSys.getActivePrompt()
      const nextKey = refreshed ? `${refreshed.id}|${refreshed.actionLabel}` : ''
      if (nextKey !== lastPromptKeyRef.current) {
        lastPromptKeyRef.current = nextKey
        setActiveInteractPrompt(refreshed ? { ...refreshed } : null)
      }
      return res
    }

    const recordAndSetGroupShadows = (grp: THREE.Object3D, allowShadows: boolean): void => {
      grp.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return
        if (obj.userData.__baseCastShadow === undefined) {
          obj.userData.__baseCastShadow = obj.castShadow
        }
        obj.castShadow = allowShadows ? Boolean(obj.userData.__baseCastShadow) : false
      })
    }

    let balancedSubscaled = false
    let lowFpsConsecutiveWindows = 0
    let subscaleConsecutiveWindows = 0
    let shadowWarmupFrames = 2
    let lastShadowDiurnal = ''
    let lastShadowWeather = ''
    let lastShadowCutaway01 = -1
    let lastShadowGateLift01 = -1

    // Dual-Layer Static-Cached ±480m Shadow System (100% lossless live soft shadows on interactive HIGH):
    // Static casters (buildings, dam, terrain outcrops, detail kit, static forest) bake once per diurnal/gate/cutaway
    // or async GLB hydration into `staticShadowCacheRT` (2048x2048 DepthTexture); steady-state frames copy static depth
    // via hardware WebGL2 `gl.blitFramebuffer(..., DEPTH_BUFFER_BIT, NEAREST)` (~0.05ms iGPU, 0 fragment shaders,
    // preserves Hi-Z) and overlay ONLY the 3 dynamic actor roots (`avatarSys`, `playerSys`, `kineticSys`) without
    // traversing the 5,000+ static scene nodes.
    const SHADOW_STATIC_FRONT_LAYER = 1
    const SHADOW_DYNAMIC_LAYER = 2
    const SHADOW_STATIC_DOUBLE_LAYER = 3
    let staticShadowCacheRT: THREE.WebGLRenderTarget | null = null
    let shadowDepthMatFront: THREE.MeshDepthMaterial | null = null
    let shadowDepthMatDouble: THREE.MeshDepthMaterial | null = null
    let staticShadowCacheDirty = true
    let hasBakedStaticShadow = false

    const markStaticShadowDirty = (): void => {
      staticShadowCacheDirty = true
    }

    const ensureDualLayerShadowResources = (): boolean => {
      if (!renderer.capabilities.isWebGL2) return false
      const mapSize = Math.max(256, skySys.sunLight.shadow.mapSize.x || 2048)
      if (staticShadowCacheRT && staticShadowCacheRT.width !== mapSize) {
        staticShadowCacheRT.depthTexture?.dispose()
        staticShadowCacheRT.dispose()
        staticShadowCacheRT = null
        hasBakedStaticShadow = false
      }
      if (!staticShadowCacheRT) {
        const depthTex = new THREE.DepthTexture(mapSize, mapSize, THREE.UnsignedIntType)
        depthTex.name = 'NaHangStaticShadowCacheDepth'
        depthTex.format = THREE.DepthFormat
        depthTex.minFilter = THREE.NearestFilter
        depthTex.magFilter = THREE.NearestFilter
        depthTex.compareFunction = null
        staticShadowCacheRT = new THREE.WebGLRenderTarget(mapSize, mapSize, {
          depthBuffer: true,
          stencilBuffer: false,
          depthTexture: depthTex,
        })
        staticShadowCacheRT.texture.name = 'NaHangStaticShadowCacheColor'
      }
      if (!shadowDepthMatFront) {
        shadowDepthMatFront = new THREE.MeshDepthMaterial({
          side: THREE.FrontSide,
          colorWrite: false,
        })
      }
      if (!shadowDepthMatDouble) {
        shadowDepthMatDouble = new THREE.MeshDepthMaterial({
          side: THREE.DoubleSide,
          colorWrite: false,
        })
      }
      return true
    }

    const dynamicShadowRootList: THREE.Object3D[] = [
      avatarSys.group,
      playerSys.group,
      kineticSys.group,
    ]
    const dynamicShadowRoots = new Set<THREE.Object3D>(dynamicShadowRootList)

    const tagDualLayerShadowCasters = (): void => {
      const assignTree = (obj: THREE.Object3D, inDynamic: boolean): void => {
        const nextDynamic = inDynamic || dynamicShadowRoots.has(obj)
        if (obj instanceof THREE.Mesh) {
          obj.layers.disable(SHADOW_STATIC_FRONT_LAYER)
          obj.layers.disable(SHADOW_DYNAMIC_LAYER)
          obj.layers.disable(SHADOW_STATIC_DOUBLE_LAYER)
          if (obj.castShadow) {
            if (nextDynamic) {
              obj.layers.enable(SHADOW_DYNAMIC_LAYER)
            } else {
              const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material
              const isDouble = mat?.side === THREE.DoubleSide
              obj.layers.enable(isDouble ? SHADOW_STATIC_DOUBLE_LAYER : SHADOW_STATIC_FRONT_LAYER)
            }
          }
        }
        const kids = obj.children
        for (let i = 0; i < kids.length; i++) {
          assignTree(kids[i], nextDynamic)
        }
      }
      assignTree(scene, false)
    }

    const runDualLayerHighShadowPass = (): void => {
      const sunShadow = skySys.sunLight.shadow
      if (!sunShadow.map || !ensureDualLayerShadowResources()) {
        renderer.shadowMap.needsUpdate = true
        return
      }
      if (!staticShadowCacheRT || !shadowDepthMatFront || !shadowDepthMatDouble) {
        renderer.shadowMap.needsUpdate = true
        return
      }

      const gl = renderer.getContext() as WebGL2RenderingContext
      const sunShadowRT = sunShadow.map as THREE.WebGLRenderTarget
      const prevRT = renderer.getRenderTarget()
      const prevAutoClear = renderer.autoClear
      const prevOverride = scene.overrideMaterial
      const prevShadowEnabled = renderer.shadowMap.enabled
      const prevSceneChildren = scene.children
      const prevSceneAutoUpdate = scene.matrixWorldAutoUpdate
      const shadowCam = sunShadow.camera
      const prevCamMask = shadowCam.layers.mask

      try {
        // Prevent nested shadow-map updates while rendering depth passes
        renderer.shadowMap.enabled = false
        sunShadow.updateMatrices(skySys.sunLight)

        if (staticShadowCacheDirty || !hasBakedStaticShadow) {
          tagDualLayerShadowCasters()
          renderer.setRenderTarget(staticShadowCacheRT)
          renderer.autoClear = true
          scene.overrideMaterial = shadowDepthMatFront
          shadowCam.layers.set(SHADOW_STATIC_FRONT_LAYER)
          renderer.render(scene, shadowCam)

          renderer.autoClear = false
          scene.overrideMaterial = shadowDepthMatDouble
          shadowCam.layers.set(SHADOW_STATIC_DOUBLE_LAYER)
          renderer.render(scene, shadowCam)

          staticShadowCacheDirty = false
          hasBakedStaticShadow = true
        }

        // Ensure sunShadow.map FBO is initialized in Three.js properties before DMA depth blit
        const srcProps = renderer.properties.get(staticShadowCacheRT) as {
          __webglFramebuffer?: WebGLFramebuffer | null
        }
        const dstProps = renderer.properties.get(sunShadowRT) as {
          __webglFramebuffer?: WebGLFramebuffer | null
        }
        if (!dstProps.__webglFramebuffer) {
          renderer.setRenderTarget(sunShadowRT)
        }
        const srcFbo = srcProps.__webglFramebuffer ?? null
        const dstFbo = dstProps.__webglFramebuffer ?? null
        if (!srcFbo || !dstFbo) {
          renderer.shadowMap.needsUpdate = true
          return
        }

        // 1. Hardware DMA depth copy (0 fragment shader invocations, preserves Hi-Z, ~0.05ms iGPU / ~2ms SwiftShader)
        const mapW = staticShadowCacheRT.width
        const mapH = staticShadowCacheRT.height
        renderer.state.setScissorTest(false)
        renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, srcFbo)
        renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dstFbo)
        gl.blitFramebuffer(0, 0, mapW, mapH, 0, 0, mapW, mapH, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
        renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null)

        // 2. Overlay ONLY live dynamic actor roots without walking the 5,000+ static scene nodes
        renderer.setRenderTarget(sunShadowRT)
        renderer.autoClear = false
        scene.matrixWorldAutoUpdate = false
        for (let i = 0; i < dynamicShadowRootList.length; i++) {
          dynamicShadowRootList[i].updateMatrixWorld(true)
        }
        scene.children = dynamicShadowRootList
        scene.overrideMaterial = shadowDepthMatFront
        shadowCam.layers.set(SHADOW_DYNAMIC_LAYER)
        renderer.render(scene, shadowCam)
      } finally {
        scene.children = prevSceneChildren
        scene.matrixWorldAutoUpdate = prevSceneAutoUpdate
        scene.overrideMaterial = prevOverride
        shadowCam.layers.mask = prevCamMask
        renderer.shadowMap.enabled = prevShadowEnabled
        renderer.autoClear = prevAutoClear
        renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
        renderer.setRenderTarget(prevRT)
      }
    }

    const disposeDualLayerShadowResources = (): void => {
      staticShadowCacheRT?.depthTexture?.dispose()
      staticShadowCacheRT?.dispose()
      shadowDepthMatFront?.dispose()
      shadowDepthMatDouble?.dispose()
      staticShadowCacheRT = null
      shadowDepthMatFront = null
      shadowDepthMatDouble = null
      hasBakedStaticShadow = false
    }

    const syncShadowUpdateCadence = (forceUpdate = false): void => {
      if (!renderer.shadowMap.enabled) return
      const curDiurnal = skySys.getDiurnalPreset()
      const curWeather = skySys.getWeather()
      const mech = assemblySys.mechanics.snapshot
      const frustumUpdated = skySys.syncShadowCameraToFocus(controls.target, forceUpdate)
      const mechanicsChanged =
        Math.abs(mech.cutawayAmount01 - lastShadowCutaway01) > 0.015 ||
        Math.abs(mech.damGateLift01 - lastShadowGateLift01) > 0.015
      const stateChanged =
        forceUpdate ||
        frustumUpdated ||
        shadowWarmupFrames > 0 ||
        curDiurnal !== lastShadowDiurnal ||
        curWeather !== lastShadowWeather ||
        mechanicsChanged

      if (stateChanged) {
        staticShadowCacheDirty = true
        if (shadowWarmupFrames > 0) shadowWarmupFrames--
        lastShadowDiurnal = curDiurnal
        lastShadowWeather = curWeather
        lastShadowCutaway01 = mech.cutawayAmount01
        lastShadowGateLift01 = mech.damGateLift01
      }

      // Capture mode & initial warmup/force updates use native full shadowMap pass for 100% parity
      if (isCaptureMode || forceUpdate || !skySys.sunLight.shadow.map) {
        if (stateChanged || !skySys.sunLight.shadow.map) {
          renderer.shadowMap.needsUpdate = true
        }
        return
      }

      // Interactive HIGH: Dual-Layer Static-Cached ±480m Shadows (world-anchored at origin -> 0 re-bakes on camera move)
      if (appliedQualityTier === 'high') {
        runDualLayerHighShadowPass()
        return
      }

      // Balanced tier: on-demand ±280m texel-snapped shadow updates
      if (stateChanged) {
        renderer.shadowMap.needsUpdate = true
      }
    }

    const shadowRecompileMats = new Set<THREE.Material>()
    let appliedQualityTier: 'fast' | 'balanced' | 'high' = initTier

    // Mount-time initialization for subsystems that do not accept `qualityTier` in their constructor
    // (avoids redundantly re-applying tier onto skySys/assemblySys/detailKitSys/vividPondsSys/kineticSys/avatarSys).
    sharedUniforms.uQualityLevel.value = initTier === 'fast' ? 0 : initTier === 'balanced' ? 1 : 2
    foliageSys.applyQualityTier?.(initTier)
    sunbeamsSys.applyQualityTier(initTier)
    recordAndSetGroupShadows(avatarSys.group, initTier === 'high')
    recordAndSetGroupShadows(kineticSys.group, initTier === 'high')

    const applyRendererDpr = (nextDpr: number): void => {
      const clamped = Math.round(Math.max(0.5, Math.min(2.0, nextDpr)) * 100) / 100
      const ps = resolveInternalPostScale(appliedQualityTier, clamped)
      if (
        Math.abs(renderer.getPixelRatio() - clamped) < 0.005 &&
        Math.abs(postProcessSys.getInternalPixelRatio() - ps.internalDpr) < 0.005
      ) {
        return
      }
      renderer.setPixelRatio(clamped)
      const w = host.clientWidth || 1360
      const h = host.clientHeight || 768
      renderer.setSize(w, h, false)
      postProcessSys.setSize(w, h, clamped, ps.internalDpr, ps.casSharpness)
    }

    const applySceneQualityTier = (rawTier: 'fast' | 'balanced' | 'high'): void => {
      const tier: 'fast' | 'balanced' | 'high' = isCaptureMode ? 'high' : rawTier
      const targetDpr = resolveTierDpr(tier)
      if (
        tier === appliedQualityTier &&
        !balancedSubscaled &&
        Math.abs(renderer.getPixelRatio() - targetDpr) < 0.005
      ) {
        return
      }
      appliedQualityTier = tier
      balancedSubscaled = false
      lowFpsConsecutiveWindows = 0
      subscaleConsecutiveWindows = 0
      applyRendererDpr(targetDpr)

      sharedUniforms.uQualityLevel.value = tier === 'fast' ? 0 : tier === 'balanced' ? 1 : 2

      const prevShadowEnabled = renderer.shadowMap.enabled
      const prevShadowType = renderer.shadowMap.type
      const nextShadowEnabled = tier !== 'fast'
      const nextShadowType = THREE.PCFShadowMap
      renderer.shadowMap.enabled = nextShadowEnabled
      renderer.shadowMap.type = nextShadowType
      renderer.shadowMap.autoUpdate = false
      markStaticShadowDirty()

      // Only mark unique shadow-receiving MeshStandardMaterials for shader recompile when
      // a shadow-map shader define (`USE_SHADOWMAP` or `SHADOWMAP_TYPE_*`) actually changes.
      const shadowDefinesChanged =
        prevShadowEnabled !== nextShadowEnabled ||
        (nextShadowEnabled && prevShadowType !== nextShadowType)
      if (shadowDefinesChanged) {
        shadowRecompileMats.clear()
        scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.receiveShadow) return
          const mat = obj.material
          if (Array.isArray(mat)) {
            for (let i = 0; i < mat.length; i++) {
              const m = mat[i]
              if (m instanceof THREE.MeshStandardMaterial && !shadowRecompileMats.has(m)) {
                shadowRecompileMats.add(m)
                m.needsUpdate = true
              }
            }
          } else if (mat instanceof THREE.MeshStandardMaterial && !shadowRecompileMats.has(mat)) {
            shadowRecompileMats.add(mat)
            mat.needsUpdate = true
          }
        })
        shadowRecompileMats.clear()
        renderer.shadowMap.needsUpdate = true
      } else if (nextShadowEnabled) {
        renderer.shadowMap.needsUpdate = true
      }
      shadowWarmupFrames = 2

      skySys.applyQualityTier(tier)
      assemblySys.setQualityTier?.(tier)
      foliageSys.applyQualityTier?.(tier)
      sunbeamsSys.applyQualityTier(tier)
      detailKitSys.applyQualityTier(tier)
      vividPondsSys.applyQualityTier(tier)
      worldVfxSys.applyQualityTier(tier)
      postProcessSys.setQualityTier(tier, isConstrainedGpu)
      kineticSys.setQualityTier?.(tier)
      avatarSys.setQualityTier?.(tier)

      const allowDynamicActorShadows = tier === 'high'
      recordAndSetGroupShadows(avatarSys.group, allowDynamicActorShadows)
      recordAndSetGroupShadows(kineticSys.group, allowDynamicActorShadows)
    }

    applyQualityTierRef.current = applySceneQualityTier

    const worldVfxFrameScratch: GhibliWorldVfxFrame = {
      cameraPos: camera.position,
      rainIntensity: 0,
      nocturnalGlow: 0,
      spillwayDischarge01: 0.88,
      hearthGlow01: 0.5,
      bellowsAirflow01: 0,
    }
    const postAtmosphereScratch: GhibliPostAtmosphereFrame = {
      diurnal: 'day',
      dayFactor: 1,
      nocturnalGlow: 0,
      mistDensity: 0.04,
      lightningFlash: 0,
      timeSec: 0,
    }

    const stepWorldSystems = (dt: number, absTimeSec: number): void => {
      skySys.update(dt, absTimeSec, controls.target)
      waterSys.update(dt, absTimeSec, camera.position)
      assemblySys.update(dt, absTimeSec, camera.position)
      foliageSys.update(dt, absTimeSec, camera.position)
      sunbeamsSys.update(dt, absTimeSec, camera.position)
      detailKitSys.update(dt, absTimeSec, camera.position)
      vividPondsSys.update(dt, absTimeSec, camera.position)
      const mechSnap = assemblySys.mechanics.snapshot
      worldVfxFrameScratch.cameraPos = camera.position
      worldVfxFrameScratch.rainIntensity = skySys.getRainIntensity()
      worldVfxFrameScratch.nocturnalGlow = skySys.getNocturnalFactor()
      worldVfxFrameScratch.spillwayDischarge01 = mechSnap.spillwayDischarge01
      worldVfxFrameScratch.hearthGlow01 = mechSnap.hearthGlow01
      worldVfxFrameScratch.bellowsAirflow01 = mechSnap.bellowsAirflow01
      worldVfxSys.update(dt, absTimeSec, worldVfxFrameScratch)
      postAtmosphereScratch.diurnal = skySys.getDiurnalPreset()
      postAtmosphereScratch.dayFactor = sharedUniforms.uDayFactor.value
      postAtmosphereScratch.nocturnalGlow = skySys.getNocturnalFactor()
      postAtmosphereScratch.mistDensity = sharedUniforms.uMistDensity.value
      postAtmosphereScratch.lightningFlash = skySys.getLightningFlash()
      postAtmosphereScratch.timeSec = absTimeSec
      postProcessSys.updateAtmosphere(postAtmosphereScratch)
      kineticSys.update(dt, absTimeSec, camera.position)
      getSharedGlbAssetRegistry(sharedUniforms).updateAnimations(dt, camera.position)
      avatarSys.update(
        dt,
        absTimeSec,
        camera,
        currentSelectedAvatarId,
        sharedUniforms.uWindStrength.value,
      )
    }

    const stepSimulation = (dt: number, absTimeSec: number): void => {
      pushDynamicObstaclesZeroGC()
      playerSys.update(
        dt,
        absTimeSec,
        camera,
        pressedKeys,
        isControllingPlayerRef.current && wizardStepRef.current === 'closed',
        sharedUniforms.uWindStrength.value,
      )
      stepWorldSystems(dt, absTimeSec)
      syncInteractiveWorldZeroGC(dt, absTimeSec)
    }

    // Warm-up 1 crisp initial frame before signaling `__naHangMapReady = true`
    stepSimulation(1 / 30, 0.5)
    lastCaptureSimT = 0.5
    simElapsedSec = 0.5
    if (bootCinemaRef.current.active && CINEMATIC_REEL_SHOTS.length > 0) {
      setCinematicModeRuntime(true, bootCinemaRef.current.shotIndex, true)
    }
    syncShadowUpdateCadence(true)
    renderFrame()

    // Register deterministic headless capture hooks for `scripts/na_hang_ghibli/capture_gates.py`
    window.__naHangSetPreset = (rawId: string) => {
      manualCaptureOverride = true
      const id = (rawId in presets ? rawId : 'overview') as NaHangPresetId
      flyToPreset(id, true)
    }
    window.__naHangSetCamera = (px, py, pz, tx, ty, tz) => {
      manualCaptureOverride = true
      setCinematicModeRuntime(false, undefined, true, false)
      desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
      syncCameraFov(0, true)
      tweenActive = false
      currentFollowTarget = null
      npcFollowAnchorInit = false
      camera.position.set(px, py, pz)
      controls.target.set(tx, ty, tz)
      camera.lookAt(controls.target)
      controls.update()
      syncShadowUpdateCadence(true)
    }
    window.__naHangSetTimePreset = (tod: DiurnalPresetId) => {
      skySys.setDiurnalPreset(tod, true)
      setDiurnal(tod)
      stepWorldSystems(0, simElapsedSec)
      syncShadowUpdateCadence(true)
    }
    window.__naHangSetWeather = (wth: NaHangWeatherId) => {
      skySys.setWeather(wth, true)
      setWeather(wth)
      stepWorldSystems(0, simElapsedSec)
      syncShadowUpdateCadence(true)
    }
    window.__naHangSetAtmosphere = (
      nextDiurnal?: DiurnalPresetId,
      nextWeather?: NaHangWeatherId,
      immediate = true,
    ) => {
      if (nextDiurnal) {
        skySys.setDiurnalPreset(nextDiurnal, immediate)
        setDiurnal(nextDiurnal)
      }
      if (nextWeather) {
        skySys.setWeather(nextWeather, immediate)
        setWeather(nextWeather)
      }
      stepWorldSystems(immediate ? 1 / 60 : 0, simElapsedSec)
      syncShadowUpdateCadence(true)
      if (immediate) {
        renderFrame()
      }
    }
    window.__naHangSetStageMode = (mode) => {
      const showDetail = mode !== 'terrain_blockout'
      foliageSys.group.visible = showDetail
      sunbeamsSys.group.visible = showDetail
      detailKitSys.group.visible = showDetail
      vividPondsSys.group.visible = showDetail
      worldVfxSys.group.visible = showDetail
      assemblySys.group.visible = showDetail
      kineticSys.group.visible = showDetail
      avatarSys.group.visible = showDetail
      playerSys.group.visible = showDetail
      interactiveSys.group.visible = showDetail
    }
    window.__naHangRenderAt = (simTimeSec: number) => {
      manualCaptureOverride = true
      const delta = simTimeSec - lastCaptureSimT
      const fixedDt = 1 / 30
      if (delta > 0 && delta <= 0.12) {
        stepSimulation(delta, simTimeSec)
      } else {
        // Smooth deterministic warmup substeps when jumping to a new timestamp (up to 8.0s coast-down)
        const substeps = Math.min(240, Math.max(1, Math.round(Math.abs(delta) / fixedDt)))
        const startT = simTimeSec - substeps * fixedDt
        for (let s = 1; s <= substeps; s++) {
          stepSimulation(fixedDt, startT + s * fixedDt)
        }
      }
      lastCaptureSimT = simTimeSec
      simElapsedSec = simTimeSec
      syncShadowUpdateCadence(true)
      renderFrame()
    }
    window.__naHangFlyImmediate = (rawId: string) => {
      const id = (rawId in presets ? rawId : 'overview') as NaHangPresetId
      setActivePreset(id)
      flyToPreset(id, true)
    }
    window.__naHangFocusArtisan = (idOrIndex: string | number, immediate = true) => {
      const list = assemblySys.craftArtisans
      const resolved =
        typeof idOrIndex === 'number'
          ? list[((idOrIndex % list.length) + list.length) % list.length]?.id
          : idOrIndex
      if (!resolved) return false
      return Boolean(focusCraftArtisan(resolved, immediate))
    }
    window.__naHangFocusMillView = (view: MillWorkshopFocusView, immediate = true) => {
      focusMillView(view, immediate)
    }
    window.__naHangSetCinemaShot = (shotIndex: number, immediate = true) => {
      setCinematicModeRuntime(true, shotIndex, immediate)
    }
    window.__naHangSetMillSluice = (opening01: number) => {
      const clamped = Math.max(0, Math.min(1, opening01))
      assemblySys.mechanics.setMillSluiceOpening(clamped)
      setMillSluicePct(Math.round(clamped * 100))
    }
    window.__naHangSetDamGates = (opening01: number) => {
      const clamped = Math.max(0, Math.min(1, opening01))
      assemblySys.mechanics.setDamGateOpening(clamped)
      setDamGatesPct(Math.round(clamped * 100))
    }
    window.__naHangSetCutaway = (open: boolean | number) => {
      assemblySys.mechanics.setCutawayOpen(open)
      const isOpen = typeof open === 'boolean' ? open : open >= 0.5
      setCutawayOpen(isOpen)
      assemblySys.watermillForgeBuild.updateMechanics(
        0.016,
        sharedUniforms.uTime.value,
        assemblySys.mechanics.snapshot,
      )
      syncShadowUpdateCadence(true)
    }
    window.__naHangGetMechanics = () => ({ ...assemblySys.mechanics.snapshot })
    window.__naHangSetMusicMode = (mode: NaHangMusicMode) => {
      audioSys.setMusicMode(mode)
    }
    window.__naHangAudioDiagnostics = () => audioSys.getDiagnostics()
    window.__naHangUnlockAudio = () => audioSys.unlock()

    const simWalkKeys = new Set<string>()
    window.__naHangTestCollisionAndInteract = {
      dropPlayerAt: (x, z, opts) => {
        const spec: PlayerCharacterSpec = {
          characterId: null,
          agentId: null,
          name: opts?.name ?? 'Valley Explorer',
          pronunciatio: '🧭',
          styleIndex: opts?.styleIndex ?? 6,
          currently: 'Exploring Na Hang Valley',
        }
        const resolved = playerSys.dropPlayerAt(spec, x, z, opts?.yawRad)
        setActivePlayer(spec)
        setPendingSpec(spec)
        setWizardStep('closed')
        wizardStepRef.current = 'closed'
        setIsControllingPlayer(true)
        isControllingPlayerRef.current = true

        const yaw = opts?.yawRad ?? playerSys.getHeadingYaw()
        if (opts?.frameCamera !== false) {
          tweenActive = false
          currentFollowTarget = null
          npcFollowAnchorInit = false
          followAnchorInitialized = false
          const backDist = 11.5
          const camX = resolved.x - Math.sin(yaw) * backDist
          const camZ = resolved.z - Math.cos(yaw) * backDist
          const camY = Math.max(
            resolved.y + 4.8,
            collisionSys.sampleTrueWalkableSurfaceY(camX, camZ, resolved.y) + 3.2,
          )
          camera.position.set(camX, camY, camZ)
          controls.target.set(resolved.x, resolved.y + 1.45, resolved.z)
          camera.lookAt(controls.target)
          controls.update()
        }

        if (!opts?.skipSettle) {
          const settleFrames = 24
          const dtStep = 1 / 30
          for (let f = 0; f < settleFrames; f++) {
            simElapsedSec += dtStep
            stepSimulation(dtStep, simElapsedSec)
          }
          lastCaptureSimT = simElapsedSec
        } else {
          simElapsedSec += 1 / 30
          stepSimulation(1 / 30, simElapsedSec)
          lastCaptureSimT = simElapsedSec
        }
        setPlayerTelemetry(playerSys.sampleTelemetry())
        syncShadowUpdateCadence(false)
        renderFrame()
        playerSys.getPosition(_playerPos)
        return {
          x: _playerPos.x,
          y: _playerPos.y,
          z: _playerPos.z,
          yawRad: playerSys.getHeadingYaw(),
        }
      },
      removePlayer: () => {
        playerSys.removePlayer()
        avatarSys.setHiddenAvatarId(null)
        setActivePlayer(null)
        setPlayerTelemetry(null)
        setIsControllingPlayer(false)
        isControllingPlayerRef.current = false
        lastPromptKeyRef.current = ''
        setActiveInteractPrompt(null)
        simElapsedSec += 1 / 30
        stepSimulation(1 / 30, simElapsedSec)
        syncShadowUpdateCadence(false)
        renderFrame()
      },
      walkPlayerToward: (targetX, targetZ, opts) => {
        const steps = opts?.steps ?? 45
        const dtStep = opts?.dt ?? 1 / 30
        const run = Boolean(opts?.run)
        playerSys.getPosition(_playerPos)
        const startX = _playerPos.x
        const startY = _playerPos.y
        const startZ = _playerPos.z

        lastBumpObstacleId = null
        lastBumpTag = null
        let blockedAny = false

        simWalkKeys.clear()
        simWalkKeys.add('w')
        if (run) simWalkKeys.add('shift')

        for (let s = 0; s < steps; s++) {
          playerSys.getPosition(_playerPos)
          const dx = targetX - _playerPos.x
          const dz = targetZ - _playerPos.z
          const dist = Math.hypot(dx, dz)
          if (dist < 0.12) break
          const dirX = dx / dist
          const dirZ = dz / dist

          _walkTestCam.position.set(
            _playerPos.x - dirX * 10.0,
            _playerPos.y + 4.2,
            _playerPos.z - dirZ * 10.0,
          )
          _walkTestCam.lookAt(_playerPos.x + dirX * 10.0, _playerPos.y + 1.4, _playerPos.z + dirZ * 10.0)
          _walkTestCam.updateMatrixWorld(true)

          simElapsedSec += dtStep
          pushDynamicObstaclesZeroGC()
          const beforeX = _playerPos.x
          const beforeZ = _playerPos.z
          playerSys.update(
            dtStep,
            simElapsedSec,
            _walkTestCam,
            simWalkKeys,
            true,
            sharedUniforms.uWindStrength.value,
          )
          playerSys.getPosition(_playerPos)
          const stepDist = Math.hypot(_playerPos.x - beforeX, _playerPos.z - beforeZ)
          if (lastBumpObstacleId !== null || stepDist < (run ? 5.45 : 3.15) * dtStep * 0.65) {
            blockedAny = true
          }
          stepWorldSystems(dtStep, simElapsedSec)
          syncInteractiveWorldZeroGC(dtStep, simElapsedSec)
        }
        simWalkKeys.clear()

        playerSys.getPosition(_playerPos)
        const endX = _playerPos.x
        const endY = _playerPos.y
        const endZ = _playerPos.z
        const surfaceY = collisionSys.sampleTrueWalkableSurfaceY(endX, endZ, endY)

        if (opts?.frameCamera) {
          tweenActive = false
          const yaw = playerSys.getHeadingYaw()
          const backDist = 11.0
          const camX = endX - Math.sin(yaw) * backDist
          const camZ = endZ - Math.cos(yaw) * backDist
          const camY = Math.max(
            endY + 4.5,
            collisionSys.sampleTrueWalkableSurfaceY(camX, camZ, endY) + 3.0,
          )
          camera.position.set(camX, camY, camZ)
          controls.target.set(endX, endY + 1.4, endZ)
          camera.lookAt(controls.target)
          controls.update()
        }

        lastCaptureSimT = simElapsedSec
        setPlayerTelemetry(playerSys.sampleTelemetry())
        syncShadowUpdateCadence(false)
        renderFrame()
        return {
          startX,
          startY,
          startZ,
          endX,
          endY,
          endZ,
          surfaceY,
          footSinkErrorM: Math.abs(endY - surfaceY),
          blockedAny,
          lastHitObstacleId: lastBumpObstacleId,
          lastHitTag: lastBumpTag,
        }
      },
      sampleSurface: (x, z, refY) => {
        const trueWalkableY = collisionSys.sampleTrueWalkableSurfaceY(x, z, refY)
        return {
          trueWalkableY,
          carvedTerrainY: terrainSys.sampleRenderedHeight(x, z),
          modelWalkableY: world.getWalkableHeight(x, z),
          isPointWalkable: collisionSys.isCapsulePointWalkable(x, z, 0.42, refY),
          hasColliderOverlap: collisionSys.hasColliderOverlap(x, z, 0.42, refY),
        }
      },
      resolveCapsuleStep: (curX, curY, curZ, targetX, targetZ, radiusM = 0.42) => {
        pushDynamicObstaclesZeroGC()
        collisionSys.resolveCapsuleMoveZeroGC(
          curX,
          curY,
          curZ,
          targetX,
          targetZ,
          radiusM,
          _capsuleStepScratch,
        )
        return { ..._capsuleStepScratch }
      },
      triggerInteraction: (hotspotId, renderFrames = 10) => {
        const triggered = hotspotId
          ? interactiveSys.triggerInteractionById(hotspotId, true)
          : triggerActiveObjectInteraction()
        const dtStep = 1 / 30
        for (let f = 0; f < Math.max(1, renderFrames); f++) {
          simElapsedSec += dtStep
          stepSimulation(dtStep, simElapsedSec)
        }
        lastCaptureSimT = simElapsedSec
        syncShadowUpdateCadence(false)
        renderFrame()
        return {
          triggered,
          activePrompt: interactiveSys.getActivePrompt(),
          diagnostics: interactiveSys.getDiagnostics(),
        }
      },
      emitFootstepVfx: (kind = 'run_step', count = 4) => {
        if (!playerSys.getPosition(_playerPos)) return
        const yaw = playerSys.getHeadingYaw()
        for (let i = 0; i < count; i++) {
          const back = i * 0.48
          const sx = _playerPos.x - Math.sin(yaw) * back + (i % 2 === 0 ? 0.16 : -0.16)
          const sz = _playerPos.z - Math.cos(yaw) * back
          const sy = collisionSys.sampleTrueWalkableSurfaceY(sx, sz, _playerPos.y)
          interactiveSys.handleFootstepOrLand({ kind, x: sx, y: sy, z: sz })
        }
        simElapsedSec += 1 / 30
        stepSimulation(1 / 30, simElapsedSec)
        lastCaptureSimT = simElapsedSec
        syncShadowUpdateCadence(false)
        renderFrame()
      },
      stepFrames: (frames = 10, dtStep = 1 / 30) => {
        for (let f = 0; f < Math.max(1, frames); f++) {
          simElapsedSec += dtStep
          stepSimulation(dtStep, simElapsedSec)
        }
        lastCaptureSimT = simElapsedSec
        syncShadowUpdateCadence(false)
        renderFrame()
      },
      getState: () => {
        const hasPlayer = playerSys.getPosition(_playerPos)
        const uVec = sharedUniforms.uInteractorPos.value
        return {
          hasPlayer,
          isControllingPlayer: isControllingPlayerRef.current,
          playerPos: hasPlayer
            ? {
                x: _playerPos.x,
                y: _playerPos.y,
                z: _playerPos.z,
                yawRad: playerSys.getHeadingYaw(),
              }
            : null,
          surfaceYAtPlayer: hasPlayer
            ? collisionSys.sampleTrueWalkableSurfaceY(_playerPos.x, _playerPos.z, _playerPos.y)
            : null,
          uInteractorPos: [uVec.x, uVec.y, uVec.z, uVec.w],
          staticColliderCount: collisionSys.getStaticColliderCount(),
          dynamicColliderCount: collisionSys.getDynamicColliderCount(),
          placedColliderCount: assemblySys.placedColliders.length,
          walkableDeckCount: assemblySys.walkableDecks.length,
          activePrompt: interactiveSys.getActivePrompt(),
          interactiveDiagnostics: interactiveSys.getDiagnostics(),
          hotspots: interactiveSys.hotspots.map((h) => ({
            id: h.id,
            title: h.title,
            actionLabel: h.actionLabel,
            category: h.category,
            worldX: h.worldX,
            worldY: h.worldY,
            worldZ: h.worldZ,
          })),
        }
      },
    }
    window.__naHangDebug = {
      get sunbeamCount() {
        return sunbeamsSys.activeShaftCount
      },
      get grassTuftCount() {
        return foliageSys.grassMeadowMesh.count
      },
      get wildflowerCount() {
        return foliageSys.meadowWildflowerMesh.count
      },
      get pollenMoteCount() {
        return sunbeamsSys.pollenPoints.geometry.drawRange.count
      },
      get canopyAnchorCount() {
        return foliageSys.canopySunbeamAnchors.length
      },
      get sunbeamIntensity() {
        return sunbeamsSys.getEffectiveIntensity()
      },
      get pollenIntensity() {
        return sunbeamsSys.getCurrentPollenIntensity()
      },
      get sunbeamMeshVisible() {
        return sunbeamsSys.shaftMesh.visible
      },
      get windStrength() {
        return sharedUniforms.uWindStrength.value
      },
      get diurnal() {
        return skySys.getDiurnalPreset()
      },
      get weather() {
        return skySys.getWeather()
      },
      get sharedSpecVersion() {
        return GHIBLI_BREEZE_AND_KOMOREBI_SPEC.schemaVersion
      },
      get detailBotanicalCount() {
        return detailKitSys.getActiveCounts().botanicalActive
      },
      get detailTotalCount() {
        return detailKitSys.getActiveCounts().totalActive
      },
      get detailGlbHydrated() {
        return detailKitSys.isGlbHydrated()
      },
      get vividPondCount() {
        return vividPondsSys.pondCount
      },
      get koiCount() {
        return vividPondsSys.activeKoiCount
      },
      get vfx() {
        return worldVfxSys.getDiagnostics()
      },
      get postComposerActive() {
        return postProcessSys.isComposerActive()
      },
      get postBloomStrength() {
        return postProcessSys.getCurrentBloomStrength()
      },
      get postVignette() {
        return postProcessSys.getCurrentVignette()
      },
      get rainIntensity() {
        return skySys.getRainIntensity()
      },
      get nocturnalGlow() {
        return skySys.getNocturnalFactor()
      },
      get mistDensity() {
        return sharedUniforms.uMistDensity.value
      },
      get lightningFlash() {
        return skySys.getLightningFlash()
      },
      get rendererCalls() {
        return renderer.info.render.calls
      },
      get rendererTriangles() {
        return renderer.info.render.triangles
      },
      get pixelRatio() {
        return renderer.getPixelRatio()
      },
      get useHardwareMsaa() {
        return useHardwareMsaa
      },
    }
    let effectDisposed = false
    const pendingHeroGlbHydrations: Promise<unknown>[] = []
    assemblySys.group.traverse((obj) => {
      const p = obj.userData?.__glbHydrationPromise
      if (p && typeof (p as Promise<unknown>).then === 'function') {
        pendingHeroGlbHydrations.push(p as Promise<unknown>)
      }
    })
    const allAsyncAssetsReady = Promise.allSettled([
      detailKitSys.readyPromise,
      ...pendingHeroGlbHydrations,
    ])
    if (isCaptureMode) {
      window.__naHangMapReady = false
      void Promise.race([
        allAsyncAssetsReady,
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ]).finally(() => {
        if (effectDisposed) return
        applyOpaqueEarlyZRenderOrder(assemblySys.group, -4)
        applyOpaqueEarlyZRenderOrder(detailKitSys.group, -3)
        markStaticShadowDirty()
        stepSimulation(0, simElapsedSec)
        syncShadowUpdateCadence(true)
        renderFrame()
        window.__naHangMapReady = true
      })
    } else {
      window.__naHangMapReady = true
      void allAsyncAssetsReady.finally(() => {
        if (effectDisposed) return
        applyOpaqueEarlyZRenderOrder(assemblySys.group, -4)
        applyOpaqueEarlyZRenderOrder(detailKitSys.group, -3)
        markStaticShadowDirty()
      })
    }

    ctrlRef.current = {
      flyToPreset,
      flyToPoint,
      flyToCameraTarget,
      flyToPlayer3rdPerson,
      focusCraftArtisan,
      focusMillView,
      focusVillagerPortrait,
      focusFaunaPortrait,
      getFaunaList: () => faunaTargets,
      resetPlayerFollowAnchor: () => {
        followAnchorInitialized = false
      },
      setDiurnal: (p) => skySys.setDiurnalPreset(p, false),
      setWeatherState: (w) => skySys.setWeather(w, false),
      setCinematicMode: (active, shotIndex) => setCinematicModeRuntime(active, shotIndex, false),
      stepCinematicShot: (delta) => stepCinematicShotRuntime(delta, false),
      jumpToCinematicShot: (index) => setCinematicModeRuntime(true, index, false),
      setFollowTarget: (target) => {
        if (target === null) {
          desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
        }
        currentFollowTarget = target
        npcFollowAnchorInit = false
        tweenActive = false
      },
      setSelectedAvatarId: (id) => {
        currentSelectedAvatarId = id
      },
      setDevDebug: (enabled) => {
        devEnabled = enabled
        avatarSys.setDebugRoutesVisible(enabled)
        kineticSys.setDebugRoutesVisible(enabled)
      },
      skySys,
      sunbeamsSys,
      detailKitSys,
      vividPondsSys,
      worldVfxSys,
      postProcessSys,
      assemblySys,
      collisionSys,
      interactiveSys,
      kineticSys,
      avatarSys,
      playerSys,
      audioSys,
      triggerActiveObjectInteraction,
    }

    // Pointer interaction (`<= 20 Hz` throttled hover + click picking + `dropMode` / Place-Pick / Click-to-Walk)
    let pointerDownX = 0
    let pointerDownY = 0
    let lastHoverMs = 0
    let lastGroundClickMs = 0
    let cachedCanvasRect: DOMRect | null = null
    let lastCursorStyle = ''

    const setCanvasCursor = (nextCursor: string): void => {
      if (nextCursor !== lastCursorStyle) {
        lastCursorStyle = nextCursor
        renderer.domElement.style.cursor = nextCursor
      }
    }

    const getCanvasRect = (): DOMRect => {
      if (!cachedCanvasRect) {
        cachedCanvasRect = renderer.domElement.getBoundingClientRect()
      }
      return cachedCanvasRect
    }

    const onPointerDown = (ev: PointerEvent): void => {
      pointerDownX = ev.clientX
      pointerDownY = ev.clientY
      if (cinemaActiveRuntime) {
        setCinematicModeRuntime(false, undefined, false, true)
      }
      if (!isCaptureMode && !audioSys.getMixerState().muted && !audioSys.getMixerState().unlocked) {
        void audioSys.unlock()
      }
    }

    const onWheelExitCinema = (): void => {
      if (cinemaActiveRuntime) {
        setCinematicModeRuntime(false, undefined, false, true)
      }
    }

    const onPointerMove = (ev: PointerEvent): void => {
      if (ev.buttons !== 0) return
      const now = performance.now()
      if (now - lastHoverMs < 50) return // Throttle hover picking to 20 Hz
      lastHoverMs = now
      if (dropModeRef.current) {
        setCanvasCursor('crosshair')
        return
      }
      const rect = getCanvasRect()
      const ndcX = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
      const ndcY = -(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1)

      if (wizardStepRef.current === 'place') {
        _rayOrigin.copy(camera.position)
        _rayDir.set(ndcX, ndcY, 0.5).unproject(camera).sub(_rayOrigin).normalize()
        if (
          raymarchHeightfieldClick(
            world,
            _rayOrigin,
            _rayDir,
            _dropHit,
            collisionSys.sampleTrueWalkableSurfaceY,
          )
        ) {
          playerSys.setDropPreviewPoint({ x: _dropHit.x, z: _dropHit.z })
        }
        setCanvasCursor('crosshair')
        return
      }

      const hitArtisan = assemblySys.pickCraftArtisanAtNDC(ndcX, ndcY, camera, 0.068)
      const hitAv = hitArtisan ? null : avatarSys.pickAvatarAtNDC(ndcX, ndcY, camera)
      const hitFauna = hitArtisan || hitAv ? null : pickFaunaAtNDC(ndcX, ndcY, camera, 0.056)
      const hitHotspot =
        hitArtisan || hitAv || hitFauna
          ? null
          : isControllingPlayerRef.current && playerSys.hasActivePlayer()
            ? interactiveSys.pickHotspotAtNDC(ndcX, ndcY, camera, 0.065)
            : null
      const hitLm =
        hitArtisan || hitAv || hitFauna || hitHotspot
          ? null
          : assemblySys.pickLandmarkAtNDC(ndcX, ndcY, camera, 0.055)
      if (hitArtisan || hitAv || hitFauna || hitHotspot || hitLm) {
        setCanvasCursor('pointer')
      } else if (isControllingPlayerRef.current && wizardStepRef.current === 'closed') {
        setCanvasCursor('default')
      } else {
        setCanvasCursor('grab')
      }
    }

    const onPointerUp = (ev: PointerEvent): void => {
      if (ev.button !== 0) return
      if (Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY) > 6) return
      cachedCanvasRect = renderer.domElement.getBoundingClientRect()
      const rect = cachedCanvasRect
      const ndcX = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
      const ndcY = -(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1)

      if (dropModeRef.current && onMapClickRef.current) {
        _rayOrigin.copy(camera.position)
        _rayDir.set(ndcX, ndcY, 0.5).unproject(camera).sub(_rayOrigin).normalize()
        if (
          raymarchHeightfieldClick(
            world,
            _rayOrigin,
            _rayDir,
            _dropHit,
            collisionSys.sampleTrueWalkableSurfaceY,
          )
        ) {
          const tile = worldXZToTile(world, _dropHit.x, _dropHit.z)
          onMapClickRef.current(tile.x, tile.y)
        }
        return
      }

      // Step 2 ("Pick a Place"): clicking anywhere walkable on the 3D map drops the character right there
      if (wizardStepRef.current === 'place') {
        _rayOrigin.copy(camera.position)
        _rayDir.set(ndcX, ndcY, 0.5).unproject(camera).sub(_rayOrigin).normalize()
        if (
          raymarchHeightfieldClick(
            world,
            _rayOrigin,
            _rayDir,
            _dropHit,
            collisionSys.sampleTrueWalkableSurfaceY,
          )
        ) {
          confirmMapClickDropRef.current(_dropHit.x, _dropHit.z)
        }
        return
      }

      // 1. Station-bound Craft Artisans (`Đàn Tính`, `Rượu Men Lá`, `Thổ Cẩm`, `Trống Dao`, `Shan Tuyết`, `Sáo Trâu`)
      const hitArtisan = assemblySys.pickCraftArtisanAtNDC(ndcX, ndcY, camera, 0.068)
      if (hitArtisan) {
        focusCraftArtisan(hitArtisan.id, false)
        return
      }

      // 2. Walking 7D Personas -> flattering 3/4 Ghibli portrait camera (3.4m, +1.32m, 34 deg FOV)
      const hitAv = avatarSys.pickAvatarAtNDC(ndcX, ndcY, camera)
      if (hitAv) {
        focusVillagerPortrait(hitAv.id)
        return
      }

      // 3. Sculpted Highland Fauna (`Trâu Bản`, `Chó Bắc Hà`, `Cò Trắng`, `Đàn Gà`, `Vịt Bầu`)
      const hitFauna = pickFaunaAtNDC(ndcX, ndcY, camera, 0.058)
      if (hitFauna) {
        focusFaunaPortrait(hitFauna.id)
        return
      }

      // Active Player Control: clicking an in-range interactive object triggers `[E]`, otherwise click-to-walks!
      if (
        isControllingPlayerRef.current &&
        wizardStepRef.current === 'closed' &&
        playerSys.hasActivePlayer()
      ) {
        const activePromptNow = interactiveSys.getActivePrompt()
        const clickedHotspot = interactiveSys.pickHotspotAtNDC(ndcX, ndcY, camera, 0.072)
        if (clickedHotspot && activePromptNow && clickedHotspot.id === activePromptNow.id) {
          triggerActiveObjectInteraction()
          return
        }
        _rayOrigin.copy(camera.position)
        _rayDir.set(ndcX, ndcY, 0.5).unproject(camera).sub(_rayOrigin).normalize()
        if (
          raymarchHeightfieldClick(
            world,
            _rayOrigin,
            _rayDir,
            _dropHit,
            collisionSys.sampleTrueWalkableSurfaceY,
          )
        ) {
          const nowMs = performance.now()
          const isDoubleClick = nowMs - lastGroundClickMs <= 340
          lastGroundClickMs = nowMs
          playerSys.setWalkDestination(_dropHit.x, _dropHit.z, ev.shiftKey || isDoubleClick)
        }
        return
      }

      // 4. Geographic & Cultural Landmarks
      const hitLm = assemblySys.pickLandmarkAtNDC(ndcX, ndcY, camera, 0.065)
      if (hitLm) {
        currentSelectedAvatarId = null
        currentFollowTarget = null
        npcFollowAnchorInit = false
        setFollowTargetState(null)
        setSelectedArtisan(null)
        setSelectedVillager(null)
        setSelectedFauna(null)
        setSelectedLandmark(hitLm)
      }
    }

    const onKeyDown = (ev: KeyboardEvent): void => {
      const tag = (ev.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const key = ev.key.toLowerCase()
      const activelyControlling =
        isControllingPlayerRef.current && wizardStepRef.current === 'closed'

      if (
        activelyControlling &&
        (key === ' ' ||
          key === 'arrowup' ||
          key === 'arrowdown' ||
          key === 'arrowleft' ||
          key === 'arrowright')
      ) {
        ev.preventDefault()
      }

      pressedKeys.add(key)

      if (key === 'm' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        const st = audioSys.getMixerState()
        if (!st.unlocked && !st.muted) {
          void audioSys.unlock()
        } else {
          audioSys.toggleMute()
        }
        return
      }

      if (!isCaptureMode && !audioSys.getMixerState().muted && !audioSys.getMixerState().unlocked) {
        void audioSys.unlock()
      }

      if (key === 'e' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (!ev.repeat && interactiveSys.getActivePrompt()) {
          ev.preventDefault()
          triggerActiveObjectInteraction()
          return
        }
      }

      if (key === 'g' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        const list = assemblySys.craftArtisans
        if (list.length > 0) {
          const nextIdx = (lastArtisanCycleIdx + 1) % list.length
          lastArtisanCycleIdx = nextIdx
          focusCraftArtisan(list[nextIdx].id, false)
        }
        return
      }

      if (key === 'c' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        const nextOpen = assemblySys.mechanics.toggleCutaway()
        setCutawayOpen(nextOpen)
        return
      }

      if (key === 'v' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault()
        setCinematicModeRuntime(!cinemaActiveRuntime)
        return
      }

      if (key === '8' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        focusMillView('sawmill_cutaway', false)
        return
      }

      if (key === '9' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        focusMillView('forge_anvil_closeup', false)
        return
      }

      if (key >= '1' && key <= '7') {
        const idx = Number(key) - 1
        const chosen = CAMERA_PRESET_BUTTONS[idx]
        if (chosen) {
          setActivePreset(chosen.id)
          setFollowTargetState(null)
          if (isControllingPlayerRef.current) {
            isControllingPlayerRef.current = false
            setIsControllingPlayer(false)
          }
          flyToPreset(chosen.id, false)
        }
      } else if (
        key === 'f3' ||
        key === '`' ||
        (key === 'd' && !activelyControlling && !ev.ctrlKey && !ev.metaKey)
      ) {
        const next = !devEnabled
        devEnabled = next
        avatarSys.setDebugRoutesVisible(next)
        kineticSys.setDebugRoutesVisible(next)
        setDevOpen(next)
      } else if (key === 'escape') {
        if (wizardStepRef.current !== 'closed') {
          wizardStepRef.current = 'closed'
          setWizardStep('closed')
          playerSys.setDropPreviewPoint(null)
          return
        }
        if (isControllingPlayerRef.current) {
          isControllingPlayerRef.current = false
          setIsControllingPlayer(false)
          return
        }
        if (cinemaActiveRuntime) {
          setCinematicModeRuntime(false, undefined, false, true)
          return
        }
        desiredCameraFovDeg = DEFAULT_CAMERA_FOV_DEG
        currentFollowTarget = null
        npcFollowAnchorInit = false
        currentSelectedAvatarId = null
        setFollowTargetState(null)
        setSelectedArtisan(null)
        setSelectedVillager(null)
        setSelectedFauna(null)
        setSelectedLandmark(null)
      }
    }

    const onKeyUp = (ev: KeyboardEvent): void => {
      pressedKeys.delete(ev.key.toLowerCase())
    }

    let lastResizeW = initW
    let lastResizeH = initH
    let resizeRafId = 0

    const applyResizeNow = (): void => {
      resizeRafId = 0
      if (effectDisposed) return
      const w = host.clientWidth || 1360
      const h = host.clientHeight || 768
      cachedCanvasRect = renderer.domElement.getBoundingClientRect()
      if (w === lastResizeW && h === lastResizeH) return
      lastResizeW = w
      lastResizeH = h
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      const displayDpr = renderer.getPixelRatio()
      const ps = resolveInternalPostScale(appliedQualityTier, displayDpr)
      postProcessSys.setSize(w, h, displayDpr, ps.internalDpr, ps.casSharpness)
      cachedCanvasRect = renderer.domElement.getBoundingClientRect()
    }

    const onResize = (): void => {
      if (resizeRafId !== 0) return
      resizeRafId = requestAnimationFrame(applyResizeNow)
    }

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null
    resizeObserver?.observe(host)

    const onGlobalUserGesture = (ev: Event): void => {
      if (isCaptureMode) return
      const targetEl = ev.target as Element | null
      if (targetEl?.closest?.('[data-audio-mute-toggle="true"]')) return
      const st = audioSys.getMixerState()
      if (!st.muted && !st.unlocked) {
        void audioSys.unlock()
      }
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('wheel', onWheelExitCinema, { passive: true })
    window.addEventListener('pointerup', onGlobalUserGesture, { capture: true })
    window.addEventListener('click', onGlobalUserGesture, { capture: true })
    window.addEventListener('touchend', onGlobalUserGesture, { capture: true })
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('resize', onResize)

    // Interactive Zero-GC `requestAnimationFrame` + 10 Hz Headless Audio-Only Loop
    let rafId = 0
    let headlessTimerId: number | null = null
    let isRuntimeHeadless = headlessRef.current && !isCaptureMode
    let renderFrameCount = 0
    let headlessTickCount = 0
    let lastFrameMs = performance.now()
    let fpsFrames = 0
    let fpsAccumMs = 0
    let autoDowngradeTriggered = false
    let autoWarmupAccumMs = 0
    let autoFpsFrames = 0
    let autoFpsAccumMs = 0
    let playerTelAccumMs = 0
    let lastReportedTileX = -1
    let lastReportedTileY = -1
    let lastTileReportMs = 0

    const resetFpsGovernor = (): void => {
      autoFpsFrames = 0
      autoFpsAccumMs = 0
      lowFpsConsecutiveWindows = 0
      subscaleConsecutiveWindows = 0
    }

    const stepFollowCameraAndListener = (
      stepDt: number,
      controllingNow: boolean,
      allowWasdPan: boolean,
    ): void => {
      // Zero-GC @Hmdnshi_Yuri Studio Ghibli Cinematic Reel (C2 Hermite dolly + handheld breathing sway + dynamic FOV)
      if (cinemaActiveRuntime && CINEMATIC_REEL_SHOTS.length > 0) {
        cinemaShotElapsedSec += stepDt
        let shot = CINEMATIC_REEL_SHOTS[cinemaShotIdxRuntime] ?? CINEMATIC_REEL_SHOTS[0]
        let durationSec = Math.max(0.5, shot.durationSec || 5.0)
        if (cinemaShotElapsedSec >= durationSec) {
          enterCinematicShotRuntime((cinemaShotIdxRuntime + 1) % CINEMATIC_REEL_SHOTS.length, false)
          shot = CINEMATIC_REEL_SHOTS[cinemaShotIdxRuntime] ?? CINEMATIC_REEL_SHOTS[0]
          durationSec = Math.max(0.5, shot.durationSec || 5.0)
        }

        const t = Math.min(1, cinemaShotElapsedSec / durationSec)
        const e = smoothstepC2(t)
        _cinemaDollyPos.set(
          shot.posStart[0] + (shot.posEnd[0] - shot.posStart[0]) * e,
          shot.posStart[1] + (shot.posEnd[1] - shot.posStart[1]) * e,
          shot.posStart[2] + (shot.posEnd[2] - shot.posStart[2]) * e,
        )
        _cinemaDollyTarget.set(
          shot.targetStart[0] + (shot.targetEnd[0] - shot.targetStart[0]) * e,
          shot.targetStart[1] + (shot.targetEnd[1] - shot.targetStart[1]) * e,
          shot.targetStart[2] + (shot.targetEnd[2] - shot.targetStart[2]) * e,
        )

        // Subtle Miyazaki handheld breathing sway (~0.22Hz & ~0.37Hz)
        _cinemaFwd.subVectors(_cinemaDollyTarget, _cinemaDollyPos)
        const spanM = _cinemaFwd.length()
        if (spanM > 1e-4) {
          _cinemaFwd.multiplyScalar(1 / spanM)
        } else {
          _cinemaFwd.set(0, 0, -1)
        }
        _cinemaRight.crossVectors(_cinemaFwd, _upAxis)
        if (_cinemaRight.lengthSq() > 1e-5) {
          _cinemaRight.normalize()
        } else {
          _cinemaRight.set(1, 0, 0)
        }
        _cinemaUp.crossVectors(_cinemaRight, _cinemaFwd)

        const swayAmp = Math.min(0.14, Math.max(0.025, spanM * 0.0022))
        const phase1 = simElapsedSec * (Math.PI * 2 * 0.22)
        const phase2 = simElapsedSec * (Math.PI * 2 * 0.37)
        const swayX = (Math.sin(phase1) * 0.62 + Math.sin(phase2 + 1.15) * 0.38) * swayAmp
        const swayY =
          (Math.cos(phase1 * 0.92 + 0.4) * 0.58 + Math.sin(phase2 * 1.04 + 2.2) * 0.42) *
          (swayAmp * 0.7)

        _cinemaDollyPos.addScaledVector(_cinemaRight, swayX)
        _cinemaDollyPos.addScaledVector(_cinemaUp, swayY)
        _cinemaDollyTarget.addScaledVector(_cinemaRight, swayX * 0.25)
        _cinemaDollyTarget.addScaledVector(_cinemaUp, swayY * 0.25)

        clampCameraAboveTerrain(
          world,
          _cinemaDollyPos,
          0.55,
          collisionSys.sampleTrueWalkableSurfaceY,
        )
        camera.position.copy(_cinemaDollyPos)
        controls.target.copy(_cinemaDollyTarget)
        desiredCameraFovDeg = THREE.MathUtils.clamp(shot.fovDeg, 31, 44)
        syncCameraFov(stepDt, false)
        camera.lookAt(controls.target)
        camera.updateMatrixWorld()
        return
      }

      // Smooth cubic ease-in-out preset / focus flight OR delta-coupled 360° Orbit Follow-Cam
      if (tweenActive) {
        tweenElapsed += stepDt
        const t = Math.min(1, tweenElapsed / activeTweenDuration)
        const e = cubicEaseInOut(t)
        camera.position.lerpVectors(tweenStartPos, tweenEndPos, e)
        controls.target.lerpVectors(tweenStartTarget, tweenEndTarget, e)
        if (t >= 1) {
          tweenActive = false
          followAnchorInitialized = false
          npcFollowAnchorInit = false
        }
      } else if (controllingNow && playerSys.getPosition(_playerPos)) {
        // Delta-coupled 3rd-person Follow-Cam: lets user freely orbit 360 deg & scroll-zoom while WASD moves!
        _desiredPlayerAnchor.set(_playerPos.x, _playerPos.y + 1.85, _playerPos.z)
        if (!followAnchorInitialized) {
          _playerFollowAnchor.copy(_desiredPlayerAnchor)
          followAnchorInitialized = true
        } else {
          const damp = 1.0 - Math.exp(-11.0 * stepDt)
          const dx = (_desiredPlayerAnchor.x - _playerFollowAnchor.x) * damp
          const dy = (_desiredPlayerAnchor.y - _playerFollowAnchor.y) * damp
          const dz = (_desiredPlayerAnchor.z - _playerFollowAnchor.z) * damp
          _playerFollowAnchor.x += dx
          _playerFollowAnchor.y += dy
          _playerFollowAnchor.z += dz
          controls.target.x += dx
          controls.target.y += dy
          controls.target.z += dz
          camera.position.x += dx
          camera.position.y += dy
          camera.position.z += dz
        }
      } else if (
        currentFollowTarget &&
        resolveActiveFollowAnchor(currentFollowTarget, _followLook)
      ) {
        // Delta-coupled 360° Orbit + Zoom Follow-Cam for Artisans, Walking Villagers & Highland Fauna
        if (!npcFollowAnchorInit) {
          _npcFollowAnchor.copy(_followLook)
          npcFollowAnchorInit = true
        } else {
          const damp = 1.0 - Math.exp(-9.0 * stepDt)
          const dx = (_followLook.x - _npcFollowAnchor.x) * damp
          const dy = (_followLook.y - _npcFollowAnchor.y) * damp
          const dz = (_followLook.z - _npcFollowAnchor.z) * damp
          _npcFollowAnchor.x += dx
          _npcFollowAnchor.y += dy
          _npcFollowAnchor.z += dz
          controls.target.x += dx
          controls.target.y += dy
          controls.target.z += dz
          camera.position.x += dx
          camera.position.y += dy
          camera.position.z += dz
        }
      } else if (allowWasdPan && pressedKeys.size > 0) {
        const panSpeed = (pressedKeys.has('shift') ? 135 : 68) * stepDt
        camera.getWorldDirection(_camForward)
        _camForward.y = 0
        if (_camForward.lengthSq() > 1e-5) _camForward.normalize()
        _camRight.crossVectors(_camForward, _upAxis).normalize()

        if (pressedKeys.has('w') || pressedKeys.has('arrowup')) {
          camera.position.addScaledVector(_camForward, panSpeed)
          controls.target.addScaledVector(_camForward, panSpeed)
        }
        if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) {
          camera.position.addScaledVector(_camForward, -panSpeed)
          controls.target.addScaledVector(_camForward, -panSpeed)
        }
        if (pressedKeys.has('d') || pressedKeys.has('arrowright')) {
          camera.position.addScaledVector(_camRight, panSpeed)
          controls.target.addScaledVector(_camRight, panSpeed)
        }
        if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) {
          camera.position.addScaledVector(_camRight, -panSpeed)
          controls.target.addScaledVector(_camRight, -panSpeed)
        }
      }

      const camSpan = camera.position.distanceTo(controls.target)
      clampCameraAboveTerrain(
        world,
        camera.position,
        currentFollowTarget || camSpan < 18.0 ? 1.25 : controllingNow ? 2.4 : 3.8,
        collisionSys.sampleTrueWalkableSurfaceY,
      )
      syncCameraFov(stepDt, false)
      if (allowWasdPan) {
        controls.update()
      } else {
        camera.lookAt(controls.target)
        camera.updateMatrixWorld()
      }
    }

    const audioUpdateScratch = {
      dt: 0,
      elapsedSec: 0,
      camera,
      diurnal: skySys.getDiurnalPreset(),
      nocturnalFactor: 0,
      weather: skySys.getWeather(),
      windStrength: 0,
      windDirX: 0,
      windDirZ: 0,
      rainIntensity: 0,
      spillwayFlowRate: 0,
      coupledMechanics: assemblySys.mechanics.snapshot,
      player: playerAudioScratch,
    }

    const pumpSpatialAudio = (dt: number): void => {
      if (interactivePlayerScratch.active) {
        playerAudioScratch.active = true
        playerAudioScratch.x = interactivePlayerScratch.x
        playerAudioScratch.y = interactivePlayerScratch.y
        playerAudioScratch.z = interactivePlayerScratch.z
        playerAudioScratch.isMoving = interactivePlayerScratch.speedMps > 0.12
        playerAudioScratch.isRunning = interactivePlayerScratch.isRunning
      } else {
        playerAudioScratch.active = false
        playerAudioScratch.isMoving = false
        playerAudioScratch.isRunning = false
      }
      const mechSnap = assemblySys.mechanics.snapshot
      audioUpdateScratch.dt = dt
      audioUpdateScratch.elapsedSec = simElapsedSec
      audioUpdateScratch.diurnal = skySys.getDiurnalPreset()
      audioUpdateScratch.nocturnalFactor = skySys.getNocturnalFactor()
      audioUpdateScratch.weather = skySys.getWeather()
      audioUpdateScratch.windStrength = sharedUniforms.uWindStrength.value
      audioUpdateScratch.windDirX = sharedUniforms.uWindDir.value.x
      audioUpdateScratch.windDirZ = sharedUniforms.uWindDir.value.y
      audioUpdateScratch.rainIntensity = computeRainIntensityZeroGC()
      audioUpdateScratch.spillwayFlowRate = 0.05 + 0.92 * mechSnap.spillwayDischarge01
      audioUpdateScratch.coupledMechanics = mechSnap
      audioSys.update(audioUpdateScratch)
    }

    const runHeadlessStep = (totalRawDtSec: number, nowMs: number): void => {
      if (effectDisposed || manualCaptureOverride) return
      const clampedTotal = Math.max(0.001, Math.min(1.0, totalRawDtSec))
      const steps = Math.max(1, Math.ceil(clampedTotal / 0.1))
      const stepDt = clampedTotal / steps

      for (let s = 0; s < steps; s++) {
        simElapsedSec += stepDt
        const controllingNow =
          isControllingPlayerRef.current && wizardStepRef.current === 'closed'
        pushDynamicObstaclesZeroGC()
        playerSys.update(
          stepDt,
          simElapsedSec,
          camera,
          pressedKeys,
          controllingNow,
          sharedUniforms.uWindStrength.value,
        )
        if (playerSys.getPosition(_playerPos)) {
          const moveStepM = hasPrevPlayerFrame
            ? Math.hypot(_playerPos.x - _prevPlayerPos.x, _playerPos.z - _prevPlayerPos.z)
            : 0
          const speedMps = stepDt > 1e-4 ? moveStepM / stepDt : 0
          interactivePlayerScratch.active = true
          interactivePlayerScratch.x = _playerPos.x
          interactivePlayerScratch.y = _playerPos.y
          interactivePlayerScratch.z = _playerPos.z
          interactivePlayerScratch.speedMps = speedMps
          interactivePlayerScratch.isRunning = speedMps >= 4.15
          _prevPlayerPos.copy(_playerPos)
          hasPrevPlayerFrame = true
        } else {
          interactivePlayerScratch.active = false
          interactivePlayerScratch.speedMps = 0
          interactivePlayerScratch.isRunning = false
          hasPrevPlayerFrame = false
        }

        stepFollowCameraAndListener(stepDt, controllingNow, false)
        assemblySys.mechanics.step(stepDt)
        kineticSys.update(stepDt, simElapsedSec, camera.position, true)
        avatarSys.updateKinematicsOnly(stepDt, simElapsedSec)
      }

      pumpSpatialAudio(Math.min(0.12, clampedTotal))

      if (playerSys.hasActivePlayer() && onPlayerTileChangeRef.current) {
        const snap = playerSys.sampleTelemetry()
        const spec = playerSys.getPlayerSpec()
        if (
          snap &&
          spec?.agentId &&
          (snap.tileX !== lastReportedTileX || snap.tileY !== lastReportedTileY) &&
          nowMs - lastTileReportMs >= 1400
        ) {
          lastReportedTileX = snap.tileX
          lastReportedTileY = snap.tileY
          lastTileReportMs = nowMs
          onPlayerTileChangeRef.current(spec.agentId, {
            x: snap.tileX,
            y: snap.tileY,
          })
        }
      }
      headlessTickCount++
    }

    let lastCompassHeadingTenth = NaN
    let lastMechWheelRpm = NaN
    let lastMechHearthTempC = NaN
    let lastMechTurbineRpm = NaN
    let lastMechAnvilStrikes = -1
    let lastPlayerTelKey = ''
    let lastDevTelKey = ''

    const animate = (nowMs: number): void => {
      if (isRuntimeHeadless) {
        rafId = 0
        return
      }
      rafId = requestAnimationFrame(animate)
      if (manualCaptureOverride) return

      const rawDt = (nowMs - lastFrameMs) * 0.001
      lastFrameMs = nowMs
      const dt = Math.max(0.001, Math.min(0.066, rawDt))
      simElapsedSec += dt

      const controllingNow =
        isControllingPlayerRef.current && wizardStepRef.current === 'closed'
      pushDynamicObstaclesZeroGC()
      playerSys.update(
        dt,
        simElapsedSec,
        camera,
        pressedKeys,
        controllingNow,
        sharedUniforms.uWindStrength.value,
      )

      stepFollowCameraAndListener(dt, controllingNow, true)

      stepWorldSystems(dt, simElapsedSec)
      syncInteractiveWorldZeroGC(dt, simElapsedSec)

      // Step Phase 6 Spatial Soundscape & Non-Spatial Ghibli × Tày Score (`0` per-frame allocations)
      const mechSnap = assemblySys.mechanics.snapshot
      pumpSpatialAudio(dt)

      syncShadowUpdateCadence(false)
      renderFrame()
      renderFrameCount++

      // Live rotating Compass Rose needle via GPU-composited CSS transform (`0` React re-renders, isolated layer)
      if (compassDialRef.current) {
        camera.getWorldDirection(_camForward)
        // North is `-Z`: heading 0 deg when looking `-Z`, +90 deg when looking `+X` (East)
        const headingDeg = (Math.atan2(_camForward.x, -_camForward.z) * 180) / Math.PI
        const headingTenth = Math.round(-headingDeg * 10)
        if (headingTenth !== lastCompassHeadingTenth) {
          lastCompassHeadingTenth = headingTenth
          compassDialRef.current.style.transform = `rotate(${(headingTenth * 0.1).toFixed(1)}deg)`
        }
      }

      // Throttled Player & Coupled Mechanics Telemetry HUD (`~4.5 Hz` UI, dirty-checked for 0 idle re-renders)
      playerTelAccumMs += rawDt * 1000
      if (playerTelAccumMs >= 220) {
        playerTelAccumMs = 0
        if (mechanicsOpenRef.current) {
          const nextWheelRpm = Math.round(mechSnap.wheelRpm * 10) / 10
          const nextHearthTempC = mechSnap.hearthTempCelsius
          const nextTurbineRpm = Math.round(mechSnap.turbineRpm * 10) / 10
          const nextAnvilStrikes = mechSnap.anvilImpactCount
          if (
            nextWheelRpm !== lastMechWheelRpm ||
            nextHearthTempC !== lastMechHearthTempC ||
            nextTurbineRpm !== lastMechTurbineRpm ||
            nextAnvilStrikes !== lastMechAnvilStrikes
          ) {
            lastMechWheelRpm = nextWheelRpm
            lastMechHearthTempC = nextHearthTempC
            lastMechTurbineRpm = nextTurbineRpm
            lastMechAnvilStrikes = nextAnvilStrikes
            setMechHudReadout({
              wheelRpm: nextWheelRpm,
              hearthTempC: nextHearthTempC,
              turbineRpm: nextTurbineRpm,
              anvilStrikes: nextAnvilStrikes,
            })
          }
        }
        if (playerSys.hasActivePlayer()) {
          const snap = playerSys.sampleTelemetry()
          if (snap) {
            const qx = Math.round(snap.x * 10)
            const qy = Math.round(snap.y * 10)
            const qz = Math.round(snap.z * 10)
            const nextPlayerTelKey = `${qx}|${qy}|${qz}|${snap.tileX}|${snap.tileY}|${snap.locationLabel}|${snap.isMoving ? 1 : 0}|${snap.isRunning ? 1 : 0}|${snap.hasDestination ? 1 : 0}|${snap.activeEmote ?? ''}`
            if (nextPlayerTelKey !== lastPlayerTelKey) {
              lastPlayerTelKey = nextPlayerTelKey
              setPlayerTelemetry(snap)
            }
          } else if (lastPlayerTelKey !== '') {
            lastPlayerTelKey = ''
            setPlayerTelemetry(null)
          }
          if (snap && onPlayerTileChangeRef.current) {
            const spec = playerSys.getPlayerSpec()
            if (
              spec?.agentId &&
              (snap.tileX !== lastReportedTileX || snap.tileY !== lastReportedTileY) &&
              nowMs - lastTileReportMs >= 1400
            ) {
              lastReportedTileX = snap.tileX
              lastReportedTileY = snap.tileY
              lastTileReportMs = nowMs
              onPlayerTileChangeRef.current(spec.agentId, {
                x: snap.tileX,
                y: snap.tileY,
              })
            }
          }
        }
      }

      if (!isCaptureMode && !autoDowngradeTriggered && onAutoDowngradeQualityRef.current) {
        if (typeof document !== 'undefined' && document.hidden) {
          resetFpsGovernor()
        } else {
          const clampedFrameMs = Math.min(rawDt * 1000, 500)
          if (autoWarmupAccumMs < 1500) {
            autoWarmupAccumMs += clampedFrameMs
          } else {
            autoFpsFrames++
            autoFpsAccumMs += clampedFrameMs
            if (autoFpsAccumMs >= 1100) {
              const rollingFps = (autoFpsFrames * 1000) / autoFpsAccumMs
              autoFpsFrames = 0
              autoFpsAccumMs = 0
              if (rollingFps < 32) {
                lowFpsConsecutiveWindows++
                subscaleConsecutiveWindows = 0
                if (lowFpsConsecutiveWindows >= 2) {
                  autoDowngradeTriggered = true
                  onAutoDowngradeQualityRef.current?.()
                }
              } else if (rollingFps < 38) {
                lowFpsConsecutiveWindows = 0
                if (!balancedSubscaled && qualityTierRef.current === 'balanced') {
                  subscaleConsecutiveWindows++
                  if (subscaleConsecutiveWindows >= 2) {
                    balancedSubscaled = true
                    subscaleConsecutiveWindows = 0
                    applyRendererDpr(0.85)
                  }
                }
              } else {
                lowFpsConsecutiveWindows = 0
                subscaleConsecutiveWindows = 0
              }
            }
          }
        }
      }

      if (devEnabled) {
        fpsFrames++
        fpsAccumMs += rawDt * 1000
        if (fpsAccumMs >= 500) {
          const currentFps = Math.round((fpsFrames * 1000) / fpsAccumMs)
          fpsFrames = 0
          fpsAccumMs = 0
          const audioDiag = audioSys.getDiagnostics()
          const nextCalls = renderer.info.render.calls
          const nextTris = renderer.info.render.triangles
          const camX = Math.round(camera.position.x)
          const camY = Math.round(camera.position.y)
          const camZ = Math.round(camera.position.z)
          const nextAudioAssets =
            (audioDiag.assetBankTotalCount ?? 0) > 0
              ? `${audioDiag.assetBankLoadedCount ?? 0}/${audioDiag.assetBankTotalCount} .ogg`
              : 'synth'
          const nextMusic = audioDiag.musicIsResting
            ? `${audioDiag.musicSuite} (breathing rest)`
            : `${audioDiag.musicCueName}${audioDiag.musicUsingAsset ? ` [${audioDiag.musicAssetId}.ogg]` : ''}`
          const nextDevTelKey = `${currentFps}|${nextCalls}|${nextTris}|${camX}|${camY}|${camZ}|${audioDiag.activeSpatialVoices}|${nextAudioAssets}|${audioDiag.dominantHydraulicZone}|${nextMusic}`
          if (nextDevTelKey !== lastDevTelKey) {
            lastDevTelKey = nextDevTelKey
            setTelemetry({
              fps: currentFps,
              drawCalls: nextCalls,
              triangles: nextTris,
              camPos: [camX, camY, camZ],
              kineticConcentrationPct: Math.round(kineticAudit.concentrationRatio * 1000) / 10,
              activeSpatialVoices: audioDiag.activeSpatialVoices,
              audioAssetsSummary: nextAudioAssets,
              dominantHydraulicZone: audioDiag.dominantHydraulicZone,
              musicSummary: nextMusic,
            })
          }
        }
      }
    }

    const applyHeadlessMode = (nextHeadless: boolean): void => {
      const target = Boolean(nextHeadless) && !isCaptureMode && !manualCaptureOverride
      if (target === isRuntimeHeadless) return
      isRuntimeHeadless = target
      if (target) {
        pressedKeys.clear()
        if (rafId !== 0) {
          cancelAnimationFrame(rafId)
          rafId = 0
        }
        resetFpsGovernor()
        lastFrameMs = performance.now()
        if (headlessTimerId === null) {
          headlessTimerId = window.setInterval(() => {
            const now = performance.now()
            const rawDt = (now - lastFrameMs) * 0.001
            lastFrameMs = now
            runHeadlessStep(rawDt, now)
          }, HEADLESS_TICK_INTERVAL_MS)
        }
      } else {
        if (headlessTimerId !== null) {
          window.clearInterval(headlessTimerId)
          headlessTimerId = null
        }
        lastFrameMs = performance.now()
        resetFpsGovernor()
        stepWorldSystems(1 / 60, simElapsedSec)
        syncInteractiveWorldZeroGC(1 / 60, simElapsedSec)
        syncShadowUpdateCadence(true)
        renderFrame()
        renderFrameCount++
        if (rafId === 0) {
          rafId = requestAnimationFrame(animate)
        }
      }
    }
    applyHeadlessModeRef.current = applyHeadlessMode

    window.__naHangHeadlessTestApi = {
      isHeadless: () => isRuntimeHeadless,
      setHeadless: (next: boolean) => applyHeadlessMode(next),
      stepHeadless: (dtSec = HEADLESS_TICK_INTERVAL_MS / 1000) => {
        runHeadlessStep(dtSec, performance.now())
      },
      getStats: () => ({
        isHeadless: isRuntimeHeadless,
        renderFrameCount,
        headlessTickCount,
        camPos: [camera.position.x, camera.position.y, camera.position.z],
        listenerPos: [camera.position.x, camera.position.y, camera.position.z],
        following: currentFollowTarget,
      }),
    }

    if (isRuntimeHeadless) {
      lastFrameMs = performance.now()
      headlessTimerId = window.setInterval(() => {
        const now = performance.now()
        const rawDt = (now - lastFrameMs) * 0.001
        lastFrameMs = now
        runHeadlessStep(rawDt, now)
      }, HEADLESS_TICK_INTERVAL_MS)
    } else {
      rafId = requestAnimationFrame(animate)
    }

    return () => {
      effectDisposed = true
      if (rafId !== 0) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
      if (resizeRafId !== 0) {
        cancelAnimationFrame(resizeRafId)
        resizeRafId = 0
      }
      resizeObserver?.disconnect()
      if (headlessTimerId !== null) {
        window.clearInterval(headlessTimerId)
        headlessTimerId = null
      }
      applyHeadlessModeRef.current = () => {}
      delete window.__naHangHeadlessTestApi
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('wheel', onWheelExitCinema)
      window.removeEventListener('pointerup', onGlobalUserGesture, { capture: true })
      window.removeEventListener('click', onGlobalUserGesture, { capture: true })
      window.removeEventListener('touchend', onGlobalUserGesture, { capture: true })
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('resize', onResize)

      delete window.__naHangMapReady
      delete window.__naHangSetPreset
      delete window.__naHangSetAtmosphere
      delete window.__naHangSetCamera
      delete window.__naHangSetTimePreset
      delete window.__naHangSetWeather
      delete window.__naHangSetStageMode
      delete window.__naHangRenderAt
      delete window.__naHangFlyImmediate
      delete window.__naHangFocusArtisan
      delete window.__naHangFocusMillView
      delete window.__naHangSetCinemaShot
      delete window.__naHangSetMillSluice
      delete window.__naHangSetDamGates
      delete window.__naHangSetCutaway
      delete window.__naHangGetMechanics
      delete window.__naHangSetMusicMode
      delete window.__naHangAudioDiagnostics
      delete window.__naHangUnlockAudio
      delete window.__naHangTestCollisionAndInteract
      delete window.__naHangDebug
      ctrlRef.current = null
      applyQualityTierRef.current = () => {}

      disposeDualLayerShadowResources()
      postProcessSys.dispose()
      audioSys.dispose()
      interactiveSys.dispose()
      playerSys.dispose()
      avatarSys.dispose()
      kineticSys.dispose()
      worldVfxSys.dispose()
      assemblySys.dispose()
      vividPondsSys.dispose()
      detailKitSys.dispose()
      sunbeamsSys.dispose()
      foliageSys.dispose()
      waterSys.dispose()
      terrainSys.dispose()
      skySys.dispose()
      disposeGhibliPackedWindDepthMaterials(sharedUniforms)
      getSharedGlbAssetRegistry(sharedUniforms).dispose()
      controls.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement)
      }
    }
  }, [isCaptureMode])

  const activatePlayerAt = useCallback(
    (spec: PlayerCharacterSpec, worldX: number, worldZ: number, yawRad?: number) => {
      const ctrl = ctrlRef.current
      if (!ctrl) return
      const resolved = ctrl.playerSys.dropPlayerAt(spec, worldX, worldZ, yawRad)
      ctrl.avatarSys.setHiddenAvatarId(spec.agentId ?? null)
      ctrl.setFollowTarget(null)
      setFollowTargetState(null)
      setSelectedArtisan(null)
      setSelectedVillager(null)
      setSelectedFauna(null)
      setSelectedLandmark(null)
      setActivePlayer(spec)
      setPendingSpec(spec)
      setWizardStep('closed')
      wizardStepRef.current = 'closed'
      setIsControllingPlayer(true)
      isControllingPlayerRef.current = true
      setPlayerTelemetry(ctrl.playerSys.sampleTelemetry())
      ctrl.flyToPlayer3rdPerson(
        resolved.x,
        resolved.y,
        resolved.z,
        yawRad ?? ctrl.playerSys.getHeadingYaw(),
      )
    },
    [],
  )

  const handlePreviewPlace = useCallback((place: DropPlaceOption) => {
    setPreviewPlaceId(place.id)
    const ctrl = ctrlRef.current
    if (!ctrl) return
    const resolved = ctrl.playerSys.setDropPreviewPoint({ x: place.x, z: place.z })
    const tx = resolved?.x ?? place.x
    const ty = resolved?.y ?? place.y
    const tz = resolved?.z ?? place.z
    ctrl.flyToCameraTarget(
      place.camPos[0],
      place.camPos[1],
      place.camPos[2],
      tx,
      ty + 2.0,
      tz,
      0.78,
    )
  }, [])

  const handleConfirmDropAtPlace = useCallback(
    async (
      spec: PlayerCharacterSpec,
      place: { x: number; z: number; yawRad?: number; label?: string },
      newSimCharForm?: NewSimCharacterForm,
    ) => {
      setDropError(null)
      let finalSpec: PlayerCharacterSpec = {
        ...spec,
        name: spec.name.trim() || defaultExplorerName || 'Valley Explorer',
      }

      if (onDropCharacterToSimulation) {
        setDropSubmitting(true)
        try {
          const tilePos = worldXZToTile(worldModel, place.x, place.z)
          const res = await onDropCharacterToSimulation({
            spec: finalSpec,
            tilePos,
            worldPos: { x: place.x, z: place.z },
            newSimCharForm,
          })
          if (res?.agentId) {
            finalSpec = { ...finalSpec, agentId: res.agentId }
          }
          if (res?.characterId !== undefined) {
            finalSpec = { ...finalSpec, characterId: res.characterId }
          }
        } catch (err) {
          setDropError(err instanceof Error ? err.message : 'Failed to drop character into simulation')
          setDropSubmitting(false)
          return
        }
        setDropSubmitting(false)
      }

      activatePlayerAt(finalSpec, place.x, place.z, place.yawRad)
    },
    [activatePlayerAt, defaultExplorerName, onDropCharacterToSimulation, worldModel],
  )

  useEffect(() => {
    confirmMapClickDropRef.current = (worldX: number, worldZ: number) => {
      void handleConfirmDropAtPlace(pendingSpecRef.current, { x: worldX, z: worldZ })
    }
  }, [handleConfirmDropAtPlace])

  const handleToggleControlling = useCallback(() => {
    const ctrl = ctrlRef.current
    if (!ctrl || !ctrl.playerSys.hasActivePlayer()) return
    setIsControllingPlayer((prev) => {
      const next = !prev
      isControllingPlayerRef.current = next
      if (next && ctrl.playerSys.getPosition(_playerPos)) {
        ctrl.flyToPlayer3rdPerson(
          _playerPos.x,
          _playerPos.y,
          _playerPos.z,
          ctrl.playerSys.getHeadingYaw(),
        )
      }
      return next
    })
  }, [])

  const handleExitPlayer = useCallback(() => {
    const ctrl = ctrlRef.current
    if (ctrl) {
      ctrl.playerSys.removePlayer()
      ctrl.avatarSys.setHiddenAvatarId(null)
    }
    setActivePlayer(null)
    setPlayerTelemetry(null)
    setActiveInteractPrompt(null)
    lastPromptKeyRef.current = ''
    setIsControllingPlayer(false)
    isControllingPlayerRef.current = false
  }, [])

  const handleControlVillager = useCallback(
    (villager: SelectedVillagerInfo) => {
      const ctrl = ctrlRef.current
      if (!ctrl) return
      const av = ctrl.avatarSys.getAvatarById(villager.id)
      const personaIdx = NA_HANG_PERSONAS.findIndex((p) => p.id === villager.id)
      const styleIdx =
        personaIdx >= 0
          ? personaIdx
          : inferPersonaStyleIndex(`${villager.name} ${villager.role} ${villager.activity}`, 6)
      const targetX = av ? av.position.x : dropPlaces[0].x
      const targetZ = av ? av.position.z : dropPlaces[0].z
      const targetYaw = av ? av.headingYawRad : 0

      activatePlayerAt(
        {
          characterId: null,
          agentId: villager.id,
          name: villager.name,
          pronunciatio: villager.pronunciatio || '🧭',
          styleIndex: styleIdx,
          currently: villager.activity,
        },
        targetX,
        targetZ,
        targetYaw,
      )
    },
    [activatePlayerAt, dropPlaces],
  )

  // External parent triggers (`openDropWizardNonce` & `externalControlRequest` from SimulatePage)
  const lastWizardNonceRef = useRef<number | undefined>(openDropWizardNonce)
  useEffect(() => {
    if (openDropWizardNonce !== undefined && openDropWizardNonce !== lastWizardNonceRef.current) {
      lastWizardNonceRef.current = openDropWizardNonce
      if (openDropWizardNonce > 0) {
        setDropError(null)
        setWizardStep('character')
      }
    }
  }, [openDropWizardNonce])

  const lastExternalControlNonceRef = useRef<number | undefined>(externalControlRequest?.nonce)
  useEffect(() => {
    if (
      externalControlRequest &&
      externalControlRequest.nonce !== lastExternalControlNonceRef.current
    ) {
      lastExternalControlNonceRef.current = externalControlRequest.nonce
      const ag = externalControlRequest.agent
      const ctrl = ctrlRef.current
      const av = ctrl?.avatarSys.getAvatarById(ag.id)
      let targetX = dropPlaces[0]?.x ?? 0
      let targetZ = dropPlaces[0]?.z ?? 0
      let targetYaw = 0
      if (av) {
        targetX = av.position.x
        targetZ = av.position.z
        targetYaw = av.headingYawRad
      } else if (ag.location) {
        const xz = tileToWorldXZ(worldModel, ag.location.x, ag.location.y)
        targetX = xz[0]
        targetZ = xz[1]
      }
      activatePlayerAt(
        {
          characterId: null,
          agentId: ag.id,
          name: ag.name,
          pronunciatio: ag.pronunciatio?.trim() || '🧭',
          styleIndex: inferPersonaStyleIndex(
            `${ag.name} ${ag.innate ?? ''} ${ag.currently ?? ''}`,
            6,
          ),
          currently: ag.currently || 'Exploring Na Hang Valley',
        },
        targetX,
        targetZ,
        targetYaw,
      )
    }
  }, [externalControlRequest, activatePlayerAt, dropPlaces, worldModel])

  const handleSelectPreset = useCallback((presetId: NaHangPresetId) => {
    setActivePreset(presetId)
    setFollowTargetState(null)
    if (isControllingPlayerRef.current) {
      isControllingPlayerRef.current = false
      setIsControllingPlayer(false)
    }
    ctrlRef.current?.flyToPreset(presetId, false)
  }, [])

  const handleSelectDiurnal = useCallback((next: DiurnalPresetId) => {
    setDiurnal(next)
    ctrlRef.current?.setDiurnal(next)
  }, [])

  const handleSelectWeather = useCallback((next: NaHangWeatherId) => {
    setWeather(next)
    ctrlRef.current?.setWeatherState(next)
  }, [])

  const handleSetMusicMode = useCallback((mode: NaHangMusicMode) => {
    const ctrl = ctrlRef.current
    if (!ctrl) return
    if (!ctrl.audioSys.getMixerState().unlocked && !ctrl.audioSys.getMixerState().muted) {
      void ctrl.audioSys.unlock()
    }
    ctrl.audioSys.setMusicMode(mode)
  }, [])

  const handleToggleVillagerFollow = useCallback(() => {
    const ctrl = ctrlRef.current
    if (!ctrl || !selectedVillager) return
    const isFollowingThis =
      followTarget?.kind === 'villager' && followTarget.id === selectedVillager.id
    if (isFollowingThis) {
      setFollowTargetState(null)
      ctrl.setFollowTarget(null)
    } else {
      ctrl.focusVillagerPortrait(selectedVillager.id)
    }
  }, [selectedVillager, followTarget])

  const handleCycleArtisan = useCallback(
    (delta: number) => {
      const ctrl = ctrlRef.current
      if (!ctrl) return
      const list = ctrl.assemblySys.craftArtisans
      if (list.length === 0) return
      const curIdx = selectedArtisan ? list.findIndex((a) => a.id === selectedArtisan.id) : -1
      const nextIdx =
        curIdx < 0
          ? 0
          : (((curIdx + delta) % list.length) + list.length) % list.length
      if (!ctrl.audioSys.getMixerState().unlocked && !ctrl.audioSys.getMixerState().muted) {
        void ctrl.audioSys.unlock()
      }
      ctrl.focusCraftArtisan(list[nextIdx].id, false)
    },
    [selectedArtisan],
  )

  const handleCycleVillager = useCallback(
    (delta: number) => {
      const ctrl = ctrlRef.current
      if (!ctrl) return
      const list = ctrl.avatarSys.avatars
      if (list.length === 0) return
      const curIdx = selectedVillager ? list.findIndex((a) => a.id === selectedVillager.id) : -1
      const nextIdx =
        curIdx < 0
          ? 0
          : (((curIdx + delta) % list.length) + list.length) % list.length
      ctrl.focusVillagerPortrait(list[nextIdx].id)
    },
    [selectedVillager],
  )

  const handleCycleFauna = useCallback(
    (delta: number) => {
      const ctrl = ctrlRef.current
      if (!ctrl) return
      const list = ctrl.getFaunaList()
      if (list.length === 0) return
      const curIdx = selectedFauna ? list.findIndex((f) => f.id === selectedFauna.id) : -1
      const nextIdx =
        curIdx < 0
          ? 0
          : (((curIdx + delta) % list.length) + list.length) % list.length
      if (!ctrl.audioSys.getMixerState().unlocked && !ctrl.audioSys.getMixerState().muted) {
        void ctrl.audioSys.unlock()
      }
      ctrl.focusFaunaPortrait(list[nextIdx].id)
    },
    [selectedFauna],
  )

  const handleToggleCinematic = useCallback(() => {
    const ctrl = ctrlRef.current
    if (!ctrl || CINEMATIC_REEL_SHOTS.length === 0) return
    if (!ctrl.audioSys.getMixerState().unlocked && !ctrl.audioSys.getMixerState().muted) {
      void ctrl.audioSys.unlock()
    }
    ctrl.setCinematicMode(!cinematicActive)
  }, [cinematicActive])

  const handleStepCinematic = useCallback((delta: number) => {
    const ctrl = ctrlRef.current
    if (!ctrl || CINEMATIC_REEL_SHOTS.length === 0) return
    if (!ctrl.audioSys.getMixerState().unlocked && !ctrl.audioSys.getMixerState().muted) {
      void ctrl.audioSys.unlock()
    }
    ctrl.stepCinematicShot(delta)
  }, [])

  const activeCinemaShot = CINEMATIC_REEL_SHOTS[cinematicShotIndex] ?? null

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none bg-[#1c2d35] ${className}`}
      style={{ minHeight: '480px' }}
    >
      <div ref={hostRef} className="w-full h-full" />

      {/* Progressive-Disclosure Spatial HUD & Drop Wizard (<= 12% viewport occlusion; hidden in ?capture=1 unless ?simhud=1) */}
      <WorldHudShell
        visible={!isCaptureMode || isSimHudMode}
        rendererName="Three.js"
        graphicsApi="WebGL"
        diurnal={diurnal}
        onSelectDiurnal={handleSelectDiurnal}
        weather={weather}
        onSelectWeather={handleSelectWeather}
        atmosphereCollapsible
        compactWeatherLabels
        musicMuted={audioMixer.muted}
        audioUnlocked={audioMixer.unlocked}
        musicMode={audioMixer.musicMode}
        musicToggleLabel={audioMixer.muted ? '🔇 [M]' : audioMixer.unlocked ? '🔊 [M]' : '🔈 [M]'}
        onToggleMusic={() => {
          const ctrl = ctrlRef.current
          if (!ctrl) return
          const st = ctrl.audioSys.getMixerState()
          if (!st.unlocked && !st.muted) {
            void ctrl.audioSys.unlock()
          } else {
            ctrl.audioSys.toggleMute()
          }
        }}
        onChangeMusicMode={handleSetMusicMode}
        cutawayOpen={cutawayOpen}
        onToggleCutaway={() => {
          const ctrl = ctrlRef.current
          if (!ctrl) return
          const next = ctrl.assemblySys.mechanics.toggleCutaway()
          setCutawayOpen(next)
        }}
        sluicePct={millSluicePct}
        onSluiceChange={(pct) => {
          setMillSluicePct(pct)
          ctrlRef.current?.assemblySys.mechanics.setMillSluiceOpening(pct / 100)
        }}
        activeStationLabel={
          selectedArtisan ? `${selectedArtisan.pronunciatio} ${selectedArtisan.name}` : null
        }
        onCycleCraftTour={handleCycleArtisan}
        onClickCraftTour={() => handleCycleArtisan(1)}
        cinematicActive={cinematicActive}
        cinematicShotIndex={cinematicShotIndex}
        cinematicShotCount={CINEMATIC_REEL_SHOTS.length}
        cinematicShotTitle={activeCinemaShot?.title ?? null}
        cinematicShotSubtitle={activeCinemaShot?.subtitle ?? null}
        onToggleCinematic={handleToggleCinematic}
        onStepCinematic={handleStepCinematic}
        presets={CAMERA_PRESET_BUTTONS}
        activePreset={activePreset}
        suppressPresetHighlight={isControllingPlayer || cinematicActive}
        useShortPresetLabels
        onSelectPreset={handleSelectPreset}
        telemetry={{
          fps: telemetry.fps,
          agents: agents?.length || DEFAULT_NA_HANG_ROSTER.length,
          spatialVoices: telemetry.activeSpatialVoices,
        }}
        telemetryText={
          Boolean(headless) && !isCaptureMode
            ? `Three.js (WebGL) · Headless 10 Hz (0 GPU) · ${agents?.length ?? 14} Villagers · ${telemetry.activeSpatialVoices}/24 Voices`
            : undefined
        }
        topLeftHeaderSlot={
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div
                className="relative h-8 w-8 shrink-0"
                style={{ contain: 'strict' }}
              >
                <svg width="32" height="32" viewBox="0 0 32 32" className="block">
                  <circle cx="16" cy="16" r="14.5" fill="#152228" stroke="#c4ae88" strokeWidth="1.2" />
                </svg>
                <svg
                  ref={compassDialRef}
                  width="32"
                  height="32"
                  viewBox="0 0 32 32"
                  className="pointer-events-none absolute inset-0"
                  style={{ willChange: 'transform', contain: 'strict' }}
                >
                  <polygon points="16,4 19,16 16,13.8 13,16" fill="#d95d43" />
                  <polygon points="16,28 19,16 16,18.2 13,16" fill="#e6dfd0" fillOpacity="0.72" />
                  <text x="16" y="10.5" textAnchor="middle" fontSize="5.2" fontWeight="700" fill="#ffe4a8">
                    N
                  </text>
                </svg>
              </div>
              <div className="leading-tight">
                <div className="text-xs font-bold tracking-wide text-[#faf4e4]">
                  Na Hang • Tuyên Quang 342 MW
                </div>
                <div className="text-[10px] text-[#cbbfa8]">
                  Sông Gâm Gorge &amp; Tày Foothills
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAudioMixerOpen((v) => !v)}
                title="Audio Mixer (Spatial World vs Ghibli × Tày Score)"
                className="rounded-lg border border-[#e6dfd0]/20 bg-[#263840]/80 px-1.5 py-1 text-[10px] text-[#e6dfd0] hover:bg-[#324954]"
              >
                {audioMixerOpen ? '▴' : '🎚️'}
              </button>
              <button
                type="button"
                onClick={() => setMechanicsOpen((v) => !v)}
                title="Coupled Sluice, Waterwheel, Sawmill, Forge & Dam Gate Controls"
                className={`rounded-lg border px-1.5 py-1 text-[10px] transition ${
                  mechanicsOpen
                    ? 'border-[#4cb8a8]/60 bg-[#21454a]/90 text-[#9ff0e2]'
                    : 'border-[#e6dfd0]/20 bg-[#263840]/80 text-[#e6dfd0] hover:bg-[#324954]'
                }`}
              >
                {mechanicsOpen ? '▴' : '⚙️'}
              </button>
            </div>
          </div>
        }
        topLeftExtraSlot={
          mechanicsOpen || audioMixerOpen ? (
            <>

                {mechanicsOpen && (
                  <div className="flex flex-col gap-1.5 border-t border-[#e6dfd0]/15 pt-1.5 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-24 shrink-0 whitespace-nowrap font-semibold text-[#9ff0e2]">
                        Mill Sluice
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={millSluicePct}
                        onChange={(e) => {
                          const pct = Number(e.target.value)
                          setMillSluicePct(pct)
                          ctrlRef.current?.assemblySys.mechanics.setMillSluiceOpening(pct / 100)
                        }}
                        className="h-1.5 min-w-0 flex-1 accent-[#4cb8a8]"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[#faf4e4]">
                        {millSluicePct}%
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = millSluicePct > 0 ? 0 : 90
                          setMillSluicePct(next)
                          ctrlRef.current?.assemblySys.mechanics.setMillSluiceOpening(next / 100)
                        }}
                        className="rounded bg-[#263840] px-1.5 py-0.5 text-[9px] font-semibold text-[#ffe29e] hover:bg-[#344d58]"
                      >
                        {millSluicePct > 0 ? 'Coast 0%' : 'Open 90%'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-24 shrink-0 whitespace-nowrap font-semibold text-[#f7dca1]">
                        Dam Gates
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={damGatesPct}
                        onChange={(e) => {
                          const pct = Number(e.target.value)
                          setDamGatesPct(pct)
                          ctrlRef.current?.assemblySys.mechanics.setDamGateOpening(pct / 100)
                        }}
                        className="h-1.5 min-w-0 flex-1 accent-[#e5a946]"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[#faf4e4]">
                        {damGatesPct}%
                      </span>
                      <span className="shrink-0 font-mono text-[9px] text-[#cbbfa8]">
                        {mechHudReadout.turbineRpm.toFixed(0)} RPM
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-md bg-[#152228]/80 px-2 py-1 font-mono text-[9.5px] text-[#d8e8e4]">
                      <span>🎡 Wheel {mechHudReadout.wheelRpm.toFixed(1)} RPM</span>
                      <span className="text-[#ffad66]">🔥 Hearth {mechHudReadout.hearthTempC}°C</span>
                      <span className="text-[#ffe29e]">⚒️ {mechHudReadout.anvilStrikes} strikes</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={() => ctrlRef.current?.focusMillView('sluice_wheel', false)}
                        className="rounded-md bg-[#263840] px-2 py-0.5 text-[9.5px] font-semibold text-[#9ff0e2] hover:bg-[#324954]"
                      >
                        💧 Sluice &amp; Wheel
                      </button>
                      <button
                        type="button"
                        onClick={() => ctrlRef.current?.focusMillView('sawmill_cutaway', false)}
                        className="rounded-md bg-[#263840] px-2 py-0.5 text-[9.5px] font-semibold text-[#ffe29e] hover:bg-[#324954]"
                      >
                        🪚 Gears &amp; Saw [8]
                      </button>
                      <button
                        type="button"
                        onClick={() => ctrlRef.current?.focusMillView('forge_anvil_closeup', false)}
                        className="rounded-md bg-[#3c2b22] px-2 py-0.5 text-[9.5px] font-semibold text-[#ffbe85] hover:bg-[#4f382c]"
                      >
                        ⚒️ Anvil &amp; Hammer [9]
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const ctrl = ctrlRef.current
                          if (!ctrl) return
                          ctrl.assemblySys.mechanics.setCutawayOpen(true)
                          setCutawayOpen(true)
                          setActivePreset('powerhouse_grid')
                          ctrl.flyToPreset('powerhouse_grid', false)
                        }}
                        className="rounded-md bg-[#263840] px-2 py-0.5 text-[9.5px] font-semibold text-[#c7dff7] hover:bg-[#324954]"
                      >
                        ⚡ 342MW Cutaway
                      </button>
                    </div>
                  </div>
                )}

                {audioMixerOpen && (
                  <div className="flex flex-col gap-1 border-t border-[#e6dfd0]/15 pt-1.5 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-28 shrink-0 whitespace-nowrap text-[#cbbfa8]">Master</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(audioMixer.masterVolume * 100)}
                        onChange={(e) => ctrlRef.current?.audioSys.setMasterVolume(Number(e.target.value) / 100)}
                        className="h-1.5 min-w-0 flex-1 accent-[#e5a946]"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[#faf4e4]">
                        {Math.round(audioMixer.masterVolume * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-28 shrink-0 whitespace-nowrap text-[#8fd4c8]">3D Spatial</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(audioMixer.spatialVolume * 100)}
                        onChange={(e) => ctrlRef.current?.audioSys.setSpatialVolume(Number(e.target.value) / 100)}
                        className="h-1.5 min-w-0 flex-1 accent-[#4cb8a8]"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[#faf4e4]">
                        {Math.round(audioMixer.spatialVolume * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-28 shrink-0 whitespace-nowrap text-[#f7dca1]">Ghibli × Tày</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(audioMixer.musicVolume * 100)}
                        onChange={(e) => ctrlRef.current?.audioSys.setMusicVolume(Number(e.target.value) / 100)}
                        className="h-1.5 min-w-0 flex-1 accent-[#f6b94d]"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[#faf4e4]">
                        {Math.round(audioMixer.musicVolume * 100)}%
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 pt-0.5">
                      <span className="shrink-0 text-[9.5px] text-[#cbbfa8]">Score:</span>
                      <button
                        type="button"
                        onClick={() => handleSetMusicMode('signature_theme')}
                        className={`flex-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                          audioMixer.musicMode === 'signature_theme'
                            ? 'bg-[#f5b942] text-[#182228]'
                            : 'bg-[#263840] text-[#ffe29e] hover:bg-[#324954]'
                        }`}
                      >
                        ✨ Signature
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetMusicMode('auto_diurnal')}
                        className={`flex-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                          !audioMixer.musicMode || audioMixer.musicMode === 'auto_diurnal'
                            ? 'bg-[#e5a946] text-[#182228]'
                            : 'bg-[#263840] text-[#e6dfd0] hover:bg-[#324954]'
                        }`}
                      >
                        Auto Diurnal
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetMusicMode('hat_then_dan_tinh')}
                        className={`flex-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                          audioMixer.musicMode === 'hat_then_dan_tinh'
                            ? 'bg-[#d95d43] text-[#faf4e4]'
                            : 'bg-[#263840] text-[#ffe29e] hover:bg-[#324954]'
                        }`}
                      >
                        🎶 Hát Then
                      </button>
                    </div>
                  </div>
                )}

            </>
          ) : undefined
        }
        topRightSlot={
          <div
            className="pointer-events-auto absolute top-11 right-3 z-10 max-w-[308px] rounded-xl border border-[#e6dfd0]/25 bg-[#1d2b32]/94 px-3 py-2 text-xs text-[#f6f1e3] shadow-md"
            style={{ contain: 'layout style paint' }}
          >
                {selectedArtisan ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-[#ffe29e]">
                        {selectedArtisan.pronunciatio} {selectedArtisan.name}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCycleArtisan(-1)}
                          title="Previous Craft Artisan"
                          className="rounded bg-[#263840] px-1.5 py-0.5 text-[9.5px] text-[#e6dfd0] hover:bg-[#344d58]"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCycleArtisan(1)}
                          title="Next Craft Artisan [G]"
                          className="rounded bg-[#263840] px-1.5 py-0.5 text-[9.5px] text-[#e6dfd0] hover:bg-[#344d58]"
                        >
                          ▶
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedArtisan(null)
                            setFollowTargetState(null)
                            ctrlRef.current?.setFollowTarget(null)
                          }}
                          className="ml-0.5 text-[10px] text-[#cbbfa8] hover:text-white"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                      <span className="rounded bg-[#2e4652] px-1.5 py-0.5 font-semibold text-[#9ff0e2]">
                        {selectedArtisan.ethnicGroup}
                      </span>
                      <span className="font-medium text-[#f7dca1]">{selectedArtisan.title}</span>
                    </div>
                    <div className="text-[10px] text-[#cbbfa8]">
                      📍 {selectedArtisan.stationLandmarkName}
                    </div>
                    <div className="text-[10.5px] leading-snug text-[#f4efe3]">
                      {selectedArtisan.activity}
                    </div>
                    <div className="rounded-md border border-[#4cb8a8]/30 bg-[#16272d]/80 px-2 py-1 text-[9.5px] text-[#9de7da]">
                      🔊 {selectedArtisan.acousticCueSummary}
                    </div>
                    <div className="text-[9.5px] italic text-[#bfb49d]">
                      {selectedArtisan.heritageNote}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const ctrl = ctrlRef.current
                          if (!ctrl) return
                          if (
                            !ctrl.audioSys.getMixerState().unlocked &&
                            !ctrl.audioSys.getMixerState().muted
                          ) {
                            void ctrl.audioSys.unlock()
                          }
                          ctrl.focusCraftArtisan(selectedArtisan.id, false)
                        }}
                        className={`flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                          followTarget?.kind === 'artisan' && followTarget.id === selectedArtisan.id
                            ? 'bg-[#e5a946] text-[#182228]'
                            : 'bg-[#2c434d] text-[#f6f1e3] hover:bg-[#395663]'
                        }`}
                      >
                        {followTarget?.kind === 'artisan' && followTarget.id === selectedArtisan.id
                          ? '🎥 360° Orbit Active'
                          : '🔊 Focus & Listen'}
                      </button>
                      {selectedArtisan.role === 'tay_hat_then_singer' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSetMusicMode(
                              audioMixer.musicMode === 'hat_then_dan_tinh'
                                ? 'auto_diurnal'
                                : 'hat_then_dan_tinh',
                            )
                          }
                          className={`rounded-md px-2 py-1 text-[10px] font-bold transition ${
                            audioMixer.musicMode === 'hat_then_dan_tinh'
                              ? 'bg-[#d95d43] text-[#faf4e4]'
                              : 'bg-[#4cb8a8] text-[#102126] hover:bg-[#5ec8b8]'
                          }`}
                        >
                          {audioMixer.musicMode === 'hat_then_dan_tinh'
                            ? '🎶 Hát Then On'
                            : '🎵 Hát Then Score'}
                        </button>
                      )}
                    </div>
                  </div>
                ) : selectedVillager ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-[#ffe29e]">
                        {selectedVillager.pronunciatio} {selectedVillager.name}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCycleVillager(-1)}
                          title="Previous Villager"
                          className="rounded bg-[#263840] px-1.5 py-0.5 text-[9.5px] text-[#e6dfd0] hover:bg-[#344d58]"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCycleVillager(1)}
                          title="Next Villager"
                          className="rounded bg-[#263840] px-1.5 py-0.5 text-[9.5px] text-[#e6dfd0] hover:bg-[#344d58]"
                        >
                          ▶
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVillager(null)
                            setFollowTargetState(null)
                            ctrlRef.current?.setFollowTarget(null)
                            ctrlRef.current?.setSelectedAvatarId(null)
                          }}
                          className="ml-0.5 text-[10px] text-[#cbbfa8] hover:text-white"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="text-[10px] font-medium text-[#8fd4c8]">{selectedVillager.role}</div>
                    <div className="text-[11px] text-[#f2ece0]">{selectedVillager.activity}</div>
                    <div className="text-[9.5px] text-[#b9ae98]">{selectedVillager.traitsSummary}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleToggleVillagerFollow}
                        className={`flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                          followTarget?.kind === 'villager' &&
                          followTarget.id === selectedVillager.id
                            ? 'bg-[#e5a946] text-[#182228]'
                            : 'bg-[#2c434d] text-[#f6f1e3] hover:bg-[#395663]'
                        }`}
                      >
                        {followTarget?.kind === 'villager' &&
                        followTarget.id === selectedVillager.id
                          ? 'Following 360° (ESC)'
                          : '🎥 Follow'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleControlVillager(selectedVillager)}
                        className="flex-1 rounded-md bg-[#4cb8a8] px-2 py-1 text-[10px] font-bold text-[#102126] transition hover:bg-[#5ec8b8]"
                      >
                        🎮 Control
                      </button>
                    </div>
                  </div>
                ) : selectedFauna ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-[#ffe29e]">
                        {selectedFauna.pronunciatio} {selectedFauna.vietnameseName}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCycleFauna(-1)}
                          title="Previous Highland Fauna"
                          className="rounded bg-[#263840] px-1.5 py-0.5 text-[9.5px] text-[#e6dfd0] hover:bg-[#344d58]"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCycleFauna(1)}
                          title="Next Highland Fauna"
                          className="rounded bg-[#263840] px-1.5 py-0.5 text-[9.5px] text-[#e6dfd0] hover:bg-[#344d58]"
                        >
                          ▶
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFauna(null)
                            setFollowTargetState(null)
                            ctrlRef.current?.setFollowTarget(null)
                          }}
                          className="ml-0.5 text-[10px] text-[#cbbfa8] hover:text-white"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="text-[10px] font-medium text-[#8fd4c8]">
                      {selectedFauna.speciesSubtitle}
                    </div>
                    <div className="text-[10.5px] text-[#f2ece0]">{selectedFauna.motionSummary}</div>
                    <div className="rounded-md border border-[#4cb8a8]/30 bg-[#16272d]/80 px-2 py-1 text-[9.5px] text-[#9de7da]">
                      🔊 {selectedFauna.acousticSummary}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => ctrlRef.current?.focusFaunaPortrait(selectedFauna.id)}
                        className={`flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                          followTarget?.kind === 'fauna' && followTarget.id === selectedFauna.id
                            ? 'bg-[#e5a946] text-[#182228]'
                            : 'bg-[#2c434d] text-[#f6f1e3] hover:bg-[#395663]'
                        }`}
                      >
                        {followTarget?.kind === 'fauna' && followTarget.id === selectedFauna.id
                          ? '🎥 Following 360° (ESC)'
                          : '🔊 Focus & Listen'}
                      </button>
                    </div>
                  </div>
                ) : selectedLandmark ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#ffe29e]">{selectedLandmark.realWorldName}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedLandmark(null)}
                        className="text-[10px] text-[#cbbfa8] hover:text-white"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="text-[10px] text-[#8fd4c8]">
                      {selectedLandmark.category.replace(/_/g, ' ')} • {selectedLandmark.y.toFixed(1)}m
                    </div>
                    <div className="text-[10px] text-[#ddd5c4]">{selectedLandmark.notes}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          ctrlRef.current?.flyToPoint(
                            selectedLandmark.x,
                            selectedLandmark.y,
                            selectedLandmark.z,
                          )
                        }
                        className="flex-1 rounded-md bg-[#2c434d] px-2 py-1 text-[10px] font-semibold text-[#f6f1e3] hover:bg-[#395663]"
                      >
                        Focus Here
                      </button>
                      {activePlayer ? (
                        <button
                          type="button"
                          onClick={() => {
                            const ctrl = ctrlRef.current
                            if (!ctrl) return
                            ctrl.playerSys.setWalkDestination(
                              selectedLandmark.x,
                              selectedLandmark.z,
                              false,
                            )
                            setIsControllingPlayer(true)
                            isControllingPlayerRef.current = true
                            setSelectedLandmark(null)
                          }}
                          className="flex-1 rounded-md bg-[#4cb8a8] px-2 py-1 text-[10px] font-bold text-[#102126] hover:bg-[#5ec8b8]"
                        >
                          🚶 Walk Here
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDropError(null)
                            setWizardStep('character')
                          }}
                          className="flex-1 rounded-md bg-[#e5a946] px-2 py-1 text-[10px] font-bold text-[#182228] hover:bg-[#f0b857]"
                        >
                          🪂 Drop Here
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1 text-[10.5px] text-[#d8d0bf]">
                    {dropMode ? (
                      <span className="font-semibold text-[#ffe29e]">
                        Drop Mode: Click terrain to place character
                      </span>
                    ) : isControllingPlayer ? (
                      <span className="text-[#8fd4c8]">
                        Controlling <strong>{activePlayer?.name}</strong> • Click ground to walk
                      </span>
                    ) : (
                      <>
                        <span>Click artisan, villager, fauna or landmark</span>
                        <div className="flex items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleCycleArtisan(1)}
                            className="rounded-md border border-[#e5a946]/45 bg-[#342f22]/85 px-2 py-0.5 text-[10px] font-semibold text-[#ffe29e] hover:bg-[#463f2c]"
                          >
                            🎶 Artisans [G]
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCycleFauna(1)}
                            className="rounded-md border border-[#4cb8a8]/40 bg-[#20383c]/85 px-2 py-0.5 text-[10px] font-semibold text-[#9ff0e2] hover:bg-[#2a4a4f]"
                          >
                            🐃 Fauna
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
          </div>
        }
        devTelemetrySlot={
          devOpen ? (
            <div
              className="pointer-events-auto absolute bottom-10 right-3 z-10 rounded-xl border border-[#8fd4c8]/35 bg-[#152228]/90 px-3 py-1.5 font-mono text-[10px] text-[#bfe8df] shadow-md"
              style={{ contain: 'layout style paint' }}
            >
              <div>
                {telemetry.fps} FPS • {telemetry.drawCalls} draws • {(telemetry.triangles / 1000).toFixed(1)}k tris
              </div>
              <div>
                Cam [{telemetry.camPos.join(', ')}] • Motion {telemetry.kineticConcentrationPct}% in 4 corridors
              </div>
              <div>
                Audio {telemetry.activeSpatialVoices} 3D voices • {telemetry.audioAssetsSummary} ({telemetry.dominantHydraulicZone}) • BGM {telemetry.musicSummary}
              </div>
            </div>
          ) : undefined
        }
        bottomCenterExtraSlot={
          wizardStep === 'closed' && activePlayer && activeInteractPrompt ? (
            <button
              type="button"
              data-testid="interactive-prompt-pill"
              onClick={() => {
                ctrlRef.current?.triggerActiveObjectInteraction()
              }}
              className="pointer-events-auto absolute bottom-[86px] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border border-[#f5c76b]/65 bg-[#1b2c33]/95 px-4 py-1.5 text-xs font-semibold text-[#faf4e4] shadow-xl transition hover:scale-[1.02] hover:border-[#ffe29e] hover:bg-[#243b44] active:scale-[0.98] whitespace-nowrap"
            >
              <span className="text-sm leading-none">{activeInteractPrompt.icon || '✨'}</span>
              <span className="rounded-md border border-[#ffe29e]/50 bg-[#e5a946] px-1.5 py-0.5 text-[10.5px] font-extrabold tracking-wide text-[#162025] shadow-sm">
                [E]
              </span>
              <span className="text-[#ffe6ad]">
                {activeInteractPrompt.actionLabel.replace(/^\[E\]\s*/i, '')}
              </span>
              <span className="text-[10px] font-normal text-[#9de0d3]">
                • {activeInteractPrompt.distanceM.toFixed(1)}m
              </span>
            </button>
          ) : undefined
        }
        overlaySlot={
          <DropCharacterOverlay
            wizardStep={wizardStep}
            onChangeWizardStep={(step) => {
              setDropError(null)
              setWizardStep(step)
            }}
            dropPlaces={dropPlaces}
            previewPlaceId={previewPlaceId}
            onPreviewPlace={handlePreviewPlace}
            onConfirmDropAtPlace={handleConfirmDropAtPlace}
            pendingSpec={pendingSpec}
            onChangePendingSpec={setPendingSpec}
            activePlayer={activePlayer}
            playerTelemetry={playerTelemetry}
            isControlling={isControllingPlayer}
            onToggleControlling={handleToggleControlling}
            onExitPlayer={handleExitPlayer}
            initialCharacterId={initialCharacterId}
            simId={simId}
            isSimAdmin={isSimAdmin}
            simAgents={agents}
            isAuthenticated={isAuthenticated}
            defaultExplorerName={defaultExplorerName}
            dropSubmitting={dropSubmitting}
            dropError={dropError}
          />
        }
      />
    </div>
  )
}

export default World3DCanvas
