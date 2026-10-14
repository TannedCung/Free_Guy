import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  RESERVOIR_WATER_Y,
  RIVER_WATER_Y,
  isUpstreamOfDam,
  sharedTerrainWeatherUniforms,
  type NaHangHeightSampler,
} from './TerrainAndMountains'
import type { NaHangAssetBundle } from './AssetLoader'

export interface FoliageAnimationHandle {
  update: (elapsedSec: number, windMultiplier?: number) => void
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/**
 * Creates a soft circular blossom-petal texture so THREE.Points renders delicate round
 * petals instead of sharp WebGL square pixel blocks.
 */
function createCircularPetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 28)
    grad.addColorStop(0, 'rgba(255, 230, 240, 1.0)')
    grad.addColorStop(0.55, 'rgba(255, 178, 204, 0.85)')
    grad.addColorStop(1, 'rgba(255, 178, 204, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * Builds a 13-blade full-bodied Studio Ghibli meadow grass clump geometry (0.82m–1.12m blade height,
 * 0.26m–0.32m wide leaf blades fanned across a 0.95m clump footprint) so each instanced tuft has
 * lush, thick painterly volume across the meadows and pastures.
 */
function buildMultiBladeGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = []
  const bladeConfigs = [
    { ox: 0.0, oz: 0.0, r: 0.3, h: 1.12, tiltX: 0.1, rotY: 0.0 },
    { ox: 0.22, oz: 0.12, r: 0.28, h: 1.02, tiltX: 0.24, rotY: 0.8 },
    { ox: -0.22, oz: 0.14, r: 0.28, h: 1.05, tiltX: 0.22, rotY: 1.9 },
    { ox: 0.15, oz: -0.22, r: 0.27, h: 0.98, tiltX: 0.26, rotY: 3.1 },
    { ox: -0.18, oz: -0.2, r: 0.28, h: 1.0, tiltX: 0.22, rotY: 4.2 },
    { ox: 0.32, oz: -0.04, r: 0.26, h: 0.92, tiltX: 0.32, rotY: 5.0 },
    { ox: -0.3, oz: 0.05, r: 0.26, h: 0.94, tiltX: 0.3, rotY: 1.4 },
    { ox: 0.06, oz: 0.32, r: 0.25, h: 0.9, tiltX: 0.34, rotY: 0.4 },
    { ox: -0.05, oz: -0.33, r: 0.25, h: 0.88, tiltX: 0.35, rotY: 3.6 },
    { ox: 0.28, oz: 0.26, r: 0.24, h: 0.86, tiltX: 0.38, rotY: 0.95 },
    { ox: -0.28, oz: 0.25, r: 0.24, h: 0.85, tiltX: 0.38, rotY: 2.35 },
    { ox: 0.26, oz: -0.28, r: 0.24, h: 0.84, tiltX: 0.39, rotY: 5.45 },
    { ox: -0.27, oz: -0.26, r: 0.24, h: 0.82, tiltX: 0.4, rotY: 4.05 },
  ]

  for (const cfg of bladeConfigs) {
    const g = new THREE.ConeGeometry(cfg.r, cfg.h, 5, 2)
    g.scale(1.15, 1.0, 0.58)
    g.translate(0, cfg.h * 0.5, 0)
    g.rotateX(cfg.tiltX)
    g.rotateY(cfg.rotY)
    g.translate(cfg.ox, 0, cfg.oz)
    blades.push(g)
  }
  return BufferGeometryUtils.mergeGeometries(blades, false)
}

/**
 * Builds a multi-clustered Studio Ghibli foliage crown geometry by merging 7 overlapping,
 * organically sculpted leaf sub-puffs with outward-spherized normals (eliminating smooth plastic spheres).
 */
function buildOrganicFoliageClusterGeometry(): THREE.BufferGeometry {
  const puffs: THREE.BufferGeometry[] = []
  const offsets: Array<[number, number, number, number, number, number]> = [
    [0.0, 0.2, 0.0, 3.1, 2.3, 3.0],
    [-2.1, -0.4, 1.2, 2.4, 1.9, 2.3],
    [2.2, -0.3, 1.1, 2.3, 1.85, 2.2],
    [-1.6, -0.2, -1.9, 2.35, 1.9, 2.3],
    [1.8, -0.35, -1.7, 2.25, 1.8, 2.2],
    [-0.9, 1.55, 0.6, 2.15, 1.75, 2.1],
    [1.1, 1.45, -0.7, 2.05, 1.7, 2.0],
  ]

  for (const [ox, oy, oz, sx, sy, sz] of offsets) {
    const g = new THREE.DodecahedronGeometry(1.0, 1)
    g.scale(sx, sy, sz)
    g.translate(ox, oy, oz)
    puffs.push(g)
  }
  const merged = BufferGeometryUtils.mergeGeometries(puffs, false)
  // Outward-spherize normals slightly for soft Ghibli lighting across leaf clusters
  const pos = merged.attributes.position
  const norm = merged.attributes.normal
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize()
    n.fromBufferAttribute(norm, i)
    n.lerp(v, 0.55).normalize()
    norm.setXYZ(i, n.x, n.y, n.z)
  }
  return merged
}

/**
 * Builds a multi-puff Hoa Ban blossom crown with 8 airy flower clusters so blossom trees
 * never look like two intersecting smooth spheres.
 */
function buildHoaBanBlossomCrownGeometry(): THREE.BufferGeometry {
  const puffs: THREE.BufferGeometry[] = []
  const offsets: Array<[number, number, number, number]> = [
    [0.0, 0.6, 0.0, 2.1],
    [-1.9, 0.1, 1.1, 1.65],
    [1.85, 0.15, 1.0, 1.6],
    [-1.5, 0.2, -1.6, 1.65],
    [1.6, 0.05, -1.5, 1.55],
    [0.0, 1.6, 0.5, 1.5],
    [-1.1, 1.3, -0.6, 1.45],
    [1.2, 1.25, 0.4, 1.4],
  ]
  for (const [ox, oy, oz, r] of offsets) {
    const g = new THREE.DodecahedronGeometry(r, 1)
    g.scale(1.15, 0.78, 1.15)
    g.translate(ox, oy, oz)
    puffs.push(g)
  }
  return BufferGeometryUtils.mergeGeometries(puffs, false)
}

/**
 * Builds a 3-tiered scalloped mountain pine bough geometry.
 */
function buildTieredPineGeometry(): THREE.BufferGeometry {
  const tiers: THREE.BufferGeometry[] = []
  const configs = [
    { y: 0.0, r: 3.6, h: 4.2 },
    { y: 2.5, r: 2.85, h: 3.8 },
    { y: 4.8, r: 2.0, h: 3.4 },
  ]
  for (const c of configs) {
    const cone = new THREE.ConeGeometry(c.r, c.h, 8)
    cone.translate(0, c.y + c.h * 0.5, 0)
    tiers.push(cone)
  }
  return BufferGeometryUtils.mergeGeometries(tiers, false)
}

/**
 * Attaches a custom GLSL vertex wind-wave displacement hook to a MeshStandardMaterial
 * so instanced grass blades or tree canopies sway in rolling mountain wind waves.
 */
const sharedFoliageWindStrength = { value: 1.0 }

function attachWindShader(
  material: THREE.MeshStandardMaterial,
  uTimeUniform: { value: number },
  amplitude: number,
  heightNorm: number,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTimeUniform
    shader.uniforms.uWindStrength = sharedFoliageWindStrength
    shader.uniforms.uSunDirection = sharedTerrainWeatherUniforms.uSunDirection
    shader.uniforms.uDayFactor = sharedTerrainWeatherUniforms.uDayFactor
    shader.uniforms.uGoldenFactor = sharedTerrainWeatherUniforms.uGoldenFactor
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWindStrength;\nvarying float vBendFactor;\nvarying vec3 vFoliageWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 instWorld = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 instWorld = vec3(0.0);
        #endif
        float windWave = sin(instWorld.x * 0.065 + instWorld.z * 0.055 + uTime * (2.5 * max(0.8, sqrt(uWindStrength))))
                       + 0.45 * cos(instWorld.x * 0.11 - instWorld.z * 0.08 + uTime * (1.8 * max(0.8, sqrt(uWindStrength))));
        float bendFactor = clamp((position.y + 0.5) / ${heightNorm.toFixed(2)}, 0.0, 1.0);
        vBendFactor = bendFactor;
        transformed.x += windWave * bendFactor * bendFactor * ${amplitude.toFixed(3)} * uWindStrength;
        transformed.z += windWave * bendFactor * bendFactor * ${(amplitude * 0.65).toFixed(3)} * uWindStrength;
        vFoliageWorldPos = instWorld + transformed;
        `,
      )
    shader.fragmentShader =
      `uniform vec3 uSunDirection;\nuniform float uDayFactor;\nuniform float uGoldenFactor;\nvarying float vBendFactor;\nvarying vec3 vFoliageWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Phase 2.11: Ground-Contact Ambient Occlusion + Backlit Foliage Subsurface Translucency & Rim Glow
        float contactAO = mix(0.72, 1.0, smoothstep(0.0, 0.45, vBendFactor));
        diffuseColor.rgb *= contactAO;
        vec3 viewToCam = normalize(cameraPosition - vFoliageWorldPos);
        vec3 sunDirNorm = normalize(uSunDirection);
        float backLight = pow(max(dot(viewToCam, -sunDirNorm), 0.0), 2.2);
        float foliageSSS = (0.28 + 0.72 * backLight) * vBendFactor * uDayFactor;
        vec3 sssTint = mix(vec3(0.74, 0.96, 0.34), vec3(1.0, 0.78, 0.38), uGoldenFactor * 0.65);
        diffuseColor.rgb = mix(diffuseColor.rgb, sssTint, clamp(foliageSSS * (0.18 + 0.16 * uGoldenFactor), 0.0, 0.42));
        `,
      )
  }
}

/**
 * Phase 2.3 HardCore Polished ESA WorldCover Tropical Karst Forests (Class 10),
 * Multi-Blade Wind-Swaying Grasslands & Wildflowers (Class 30),
 * Contoured Sông Gâm Valley Rice Terraces (Class 40), Bamboo Groves, Lakeside Lotus Pads & Soft Petals.
 */
export function buildForestsAndMeadows(
  sampler: NaHangHeightSampler,
  assets?: NaHangAssetBundle,
): {
  group: THREE.Group
  foliageHandle: FoliageAnimationHandle
} {
  const group = new THREE.Group()
  group.name = 'NaHangForestsAndMeadows'
  const rand = seededRandom(20261103)
  const sharedWindTime = { value: 0 }

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#593b22', roughness: 0.9 })
  const canopyDarkMat = new THREE.MeshStandardMaterial({ color: '#215c27', roughness: 0.82 })
  const canopyMidMat = new THREE.MeshStandardMaterial({ color: '#3b8032', roughness: 0.78 })
  const canopyBrightMat = new THREE.MeshStandardMaterial({ color: '#62ad3b', roughness: 0.74 })
  const pineMat = new THREE.MeshStandardMaterial({ color: '#1f522e', roughness: 0.85 })
  const blossomPinkMat = new THREE.MeshStandardMaterial({ color: '#f396b2', roughness: 0.7 })
  const blossomSoftMat = new THREE.MeshStandardMaterial({ color: '#ffbad2', roughness: 0.7 })

  attachWindShader(canopyDarkMat, sharedWindTime, 0.26, 4.5)
  attachWindShader(canopyMidMat, sharedWindTime, 0.3, 4.5)
  attachWindShader(canopyBrightMat, sharedWindTime, 0.35, 4.5)
  attachWindShader(blossomPinkMat, sharedWindTime, 0.32, 4.5)
  attachWindShader(blossomSoftMat, sharedWindTime, 0.32, 4.5)

  // 1. Multi-Clustered Studio Ghibli Broadleaf Trees with Gnarled Root Buttresses
  const treeCount = 620
  const trunkGeom = new THREE.CylinderGeometry(0.52, 1.32, 6.2, 7)
  const clusterCrownGeom = buildOrganicFoliageClusterGeometry()
  const topHighlightGeom = new THREE.DodecahedronGeometry(2.6, 1)
  topHighlightGeom.scale(1.25, 0.72, 1.2)

  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, treeCount)
  const crownBaseInst = new THREE.InstancedMesh(clusterCrownGeom, canopyDarkMat, treeCount)
  const crownMidInst = new THREE.InstancedMesh(clusterCrownGeom, canopyMidMat, treeCount)
  const crownSunInst = new THREE.InstancedMesh(topHighlightGeom, canopyBrightMat, treeCount)

  trunkInst.castShadow = true
  crownBaseInst.castShadow = true
  crownMidInst.castShadow = true
  crownSunInst.castShadow = true
  crownMidInst.receiveShadow = true

  const dummy = new THREE.Object3D()
  let placed = 0
  let attempts = 0

  while (placed < treeCount && attempts < treeCount * 8) {
    attempts++
    const x = (rand() - 0.5) * 1120
    const z = (rand() - 0.5) * 1120

    if (sampler.getWaterHeight(x, z) !== null) continue
    if (sampler.getRoadDistance(x, z) < 16) continue
    if (sampler.getBuildingDistance(x, z) < 25) continue
    const y = sampler.getTerrainHeight(x, z)
    if (isUpstreamOfDam(x, z) && y < RESERVOIR_WATER_Y + 2.2) continue
    const slope = sampler.getSlope(x, z)
    if (slope > 0.68) continue

    const wc = sampler.getWorldCoverClass(x, z)
    if (wc !== 10 && rand() > 0.25) continue

    // Phase 2.6 Scale Polish: Broadleaf trees 8.8m–17.5m tall (towering naturally over 2.15m villagers & 1.64m water buffaloes)
    const scale = 0.92 + rand() * 0.96
    const rotY = rand() * Math.PI * 2

    dummy.position.set(x, y + 2.4 * scale, z)
    dummy.rotation.set(0, rotY, 0)
    dummy.scale.set(scale, scale, scale)
    dummy.updateMatrix()
    trunkInst.setMatrixAt(placed, dummy.matrix)

    dummy.position.set(x, y + 5.4 * scale, z)
    dummy.rotation.set(0, rotY + 0.6, 0)
    dummy.scale.set(scale * 0.96, scale * 0.85, scale * 0.96)
    dummy.updateMatrix()
    crownBaseInst.setMatrixAt(placed, dummy.matrix)

    dummy.position.set(x, y + 6.4 * scale, z)
    dummy.rotation.set(0, rotY, 0)
    dummy.scale.set(scale * 0.88, scale * 0.84, scale * 0.88)
    dummy.updateMatrix()
    crownMidInst.setMatrixAt(placed, dummy.matrix)

    dummy.position.set(x - 0.4 * scale, y + 8.3 * scale, z + 0.3 * scale)
    dummy.rotation.set(0, rotY * 0.5, 0)
    dummy.scale.set(scale * 0.95, scale * 0.88, scale * 0.95)
    dummy.updateMatrix()
    crownSunInst.setMatrixAt(placed, dummy.matrix)

    placed++
  }

  trunkInst.count = placed
  crownBaseInst.count = placed
  crownMidInst.count = placed
  crownSunInst.count = placed
  group.add(trunkInst, crownBaseInst, crownMidInst, crownSunInst)

  // 2. 3-Tiered Limestone Karst Pines on Upper Ridges
  const pineCount = 220
  const pineTierGeom = buildTieredPineGeometry()
  const pineInst = new THREE.InstancedMesh(pineTierGeom, pineMat, pineCount)
  const pineTrunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, pineCount)
  pineInst.castShadow = true
  pineInst.receiveShadow = true

  let pinesPlaced = 0
  for (let i = 0; i < pineCount * 6 && pinesPlaced < pineCount; i++) {
    const px = (rand() - 0.5) * 1100
    const pz = (rand() - 0.5) * 1100
    if (sampler.getWaterHeight(px, pz) !== null) continue
    if (sampler.getRoadDistance(px, pz) < 15) continue
    if (sampler.getBuildingDistance(px, pz) < 25) continue
    const py = sampler.getTerrainHeight(px, pz)
    if (py < RESERVOIR_WATER_Y + 12) continue
    if (sampler.getSlope(px, pz) > 0.65) continue

    const s = 0.88 + rand() * 0.82
    const rotY = rand() * Math.PI * 2
    dummy.position.set(px, py + 2.0 * s, pz)
    dummy.rotation.set(0, rotY, 0)
    dummy.scale.set(s * 0.65, s * 0.85, s * 0.65)
    dummy.updateMatrix()
    pineTrunkInst.setMatrixAt(pinesPlaced, dummy.matrix)

    dummy.position.set(px, py + 3.2 * s, pz)
    dummy.rotation.set(0, rotY, 0)
    dummy.scale.set(s, s, s)
    dummy.updateMatrix()
    pineInst.setMatrixAt(pinesPlaced, dummy.matrix)
    pinesPlaced++
  }
  pineTrunkInst.count = pinesPlaced
  pineInst.count = pinesPlaced
  group.add(pineTrunkInst, pineInst)

  // 3. Tuyên Quang Hoa Ban & Forest Peach Blossom Trees (Multi-Puff Airy Blossoms, No Two-Tone Spheres!)
  const blossomCount = 88
  const blossomCrownGeom = buildHoaBanBlossomCrownGeometry()
  const bTrunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, blossomCount)
  const bPinkInst = new THREE.InstancedMesh(blossomCrownGeom, blossomPinkMat, blossomCount)
  const bSoftInst = new THREE.InstancedMesh(blossomCrownGeom, blossomSoftMat, blossomCount)
  bPinkInst.castShadow = true
  bSoftInst.castShadow = true

  let blossomPlaced = 0
  for (let i = 0; i < blossomCount * 10 && blossomPlaced < blossomCount; i++) {
    const bx = (rand() - 0.5) * 860
    const bz = (rand() - 0.5) * 860
    if (sampler.getWaterHeight(bx, bz) !== null) continue
    const rDist = sampler.getRoadDistance(bx, bz)
    if (rDist < 14 || rDist > 88) continue
    if (sampler.getBuildingDistance(bx, bz) < 26) continue
    const by = sampler.getTerrainHeight(bx, bz)
    if (isUpstreamOfDam(bx, bz) && by < RESERVOIR_WATER_Y + 2.0) continue
    if (sampler.getSlope(bx, bz) > 0.55) continue

    // Phase 2.6 Scale Polish: Hoa Ban blossom trees 7.5m–11.8m tall (never shrub-sized next to water buffaloes)
    const s = 0.96 + rand() * 0.54
    const rotY = rand() * Math.PI * 2
    dummy.position.set(bx, by + 2.1 * s, bz)
    dummy.rotation.set(0, rotY, 0)
    dummy.scale.set(s * 0.7, s * 0.82, s * 0.7)
    dummy.updateMatrix()
    bTrunkInst.setMatrixAt(blossomPlaced, dummy.matrix)

    dummy.position.set(bx, by + 5.2 * s, bz)
    dummy.rotation.set(0, rotY, 0)
    dummy.scale.set(s, s, s)
    dummy.updateMatrix()
    bPinkInst.setMatrixAt(blossomPlaced, dummy.matrix)

    dummy.position.set(bx, by + 5.6 * s, bz)
    dummy.rotation.set(0, rotY + 0.78, 0)
    dummy.scale.set(s * 0.92, s * 0.95, s * 0.92)
    dummy.updateMatrix()
    bSoftInst.setMatrixAt(blossomPlaced, dummy.matrix)
    blossomPlaced++
  }
  bTrunkInst.count = blossomPlaced
  bPinkInst.count = blossomPlaced
  bSoftInst.count = blossomPlaced
  group.add(bTrunkInst, bPinkInst, bSoftInst)

  // 4. Tropical Bamboo Culm Groves (Cụm Tre / Trúc Nà Hang — Slender Culms & Feathery Multi-Puff Foliage)
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#589e38', roughness: 0.68 })
  attachWindShader(bambooMat, sharedWindTime, 0.55, 8.8)
  const bambooCulmGeom = new THREE.CylinderGeometry(0.085, 0.135, 8.8, 6, 4)
  bambooCulmGeom.translate(0, 4.4, 0)
  const bambooCount = 280
  const bambooInst = new THREE.InstancedMesh(bambooCulmGeom, bambooMat, bambooCount)
  const bambooLeafInst = new THREE.InstancedMesh(
    clusterCrownGeom,
    canopyBrightMat,
    bambooCount,
  )
  bambooInst.castShadow = true

  let bambooPlaced = 0
  for (let i = 0; i < bambooCount * 10 && bambooPlaced < bambooCount; i++) {
    const cx = (rand() - 0.5) * 920
    const cz = (rand() - 0.5) * 920
    if (sampler.getWaterHeight(cx, cz) !== null) continue
    if (sampler.getRoadDistance(cx, cz) < 14) continue
    if (sampler.getBuildingDistance(cx, cz) < 24) continue
    const cy = sampler.getTerrainHeight(cx, cz)
    if (cy > RESERVOIR_WATER_Y + 26 || cy < RIVER_WATER_Y + 1.5) continue
    if (sampler.getSlope(cx, cz) > 0.48) continue

    const clusterStalks = Math.min(4, bambooCount - bambooPlaced)
    for (let k = 0; k < clusterStalks; k++) {
      const ox = cx + (rand() - 0.5) * 1.9
      const oz = cz + (rand() - 0.5) * 1.9
      const oy = sampler.getTerrainHeight(ox, oz)
      const hScale = 0.88 + rand() * 0.44
      dummy.position.set(ox, oy, oz)
      dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22)
      dummy.scale.set(1, hScale, 1)
      dummy.updateMatrix()
      bambooInst.setMatrixAt(bambooPlaced, dummy.matrix)

      dummy.position.set(ox, oy + 7.4 * hScale, oz)
      dummy.scale.set(hScale * 0.48, hScale * 0.38, hScale * 0.48)
      dummy.updateMatrix()
      bambooLeafInst.setMatrixAt(bambooPlaced, dummy.matrix)
      bambooPlaced++
    }
  }
  bambooInst.count = bambooPlaced
  bambooLeafInst.count = bambooPlaced
  group.add(bambooInst, bambooLeafInst)

  // 5. Contoured Stepped Highland Rice Terraces (Ruộng Bậc Thang Sông Gâm in road-free agricultural zones)
  const terraceBundMat = new THREE.MeshStandardMaterial({ color: '#658534', roughness: 0.88 })
  const terracePaddyMat = new THREE.MeshStandardMaterial({
    color: '#c4dc4e',
    roughness: 0.52,
    metalness: 0.08,
  })
  const terraceCenters = [
    { x: -195, z: 235, tiers: 4, baseR: 15 },
    { x: -88, z: 298, tiers: 4, baseR: 16 },
  ]
  for (const tc of terraceCenters) {
    const baseGround = sampler.getTerrainHeight(tc.x, tc.z)
    for (let t = 0; t < tc.tiers; t++) {
      const r = tc.baseR - t * 3.1
      const ty = baseGround + t * 0.85
      const bund = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r + 1.4, 6.0, 18),
        terraceBundMat,
      )
      bund.position.set(tc.x, ty - 2.4, tc.z)
      bund.scale.set(1.25, 1.0, 0.85)
      bund.receiveShadow = true
      group.add(bund)

      const paddy = new THREE.Mesh(
        new THREE.CylinderGeometry(r - 0.4, r - 0.4, 0.18, 18),
        terracePaddyMat,
      )
      paddy.position.set(tc.x, ty + 0.58, tc.z)
      paddy.scale.set(1.25, 1.0, 0.85)
      paddy.receiveShadow = true
      group.add(paddy)

      // Populate stepped rice terrace tiers with Open CC0 Quaternius Rice & Maize Crops
      if (assets?.models.openCC0.quaterniusRiceCrop.children.length) {
        const cropCount = Math.max(4, Math.floor((r - 2.0) * 0.85))
        for (let c = 0; c < cropCount; c++) {
          const ang = (c / cropCount) * Math.PI * 2 + t * 0.5
          const rad = (r - 1.6) * 0.72
          const cx = tc.x + Math.cos(ang) * rad * 1.2
          const cz = tc.z + Math.sin(ang) * rad * 0.8
          const cropTemplate =
            t === tc.tiers - 1 && c % 2 === 0
              ? assets.models.openCC0.quaterniusCornCrop
              : assets.models.openCC0.quaterniusRiceCrop
          const cropClone = cropTemplate.clone(true)
          cropClone.position.set(cx, ty + 0.65, cz)
          cropClone.rotation.y = ang + c
          group.add(cropClone)
        }
      }
    }
  }

  // 5b. Open CC0 Quaternius & Kenney Bamboo Groves along Sông Gâm Valley & Stilt House Gardens
  if (assets?.models.openCC0.quaterniusBamboo.children.length) {
    const cc0BambooSpots: [number, number, number][] = [
      [-148.0, 128.0, 1.05],
      [-178.0, 142.0, 0.95],
      [-228.0, 158.0, 1.1],
      [-145.0, 212.0, 0.92],
      [142.0, 152.0, 0.98],
      [182.0, 108.0, 1.04],
      [-262.0, -238.0, 0.95],
      [-64.0, 232.0, 1.0],
    ]
    for (let idx = 0; idx < cc0BambooSpots.length; idx++) {
      const [bx, bz, bScale] = cc0BambooSpots[idx]
      if (sampler.getRoadDistance(bx, bz) < 15 || sampler.getWaterHeight(bx, bz) !== null) continue
      const by = sampler.getTerrainHeight(bx, bz)
      const bClone = assets.models.openCC0.quaterniusBamboo.clone(true)
      bClone.position.set(bx, by - 0.15, bz)
      bClone.rotation.y = idx * 1.15
      bClone.scale.setScalar(bScale)
      group.add(bClone)

      if (assets.models.openCC0.kenneyBambooStage.children.length > 0) {
        const kClone = assets.models.openCC0.kenneyBambooStage.clone(true)
        kClone.position.set(bx + 1.6, sampler.getTerrainHeight(bx + 1.6, bz - 1.2) - 0.1, bz - 1.2)
        kClone.rotation.y = idx * 1.7 + 0.6
        kClone.scale.setScalar(bScale * 0.9)
        group.add(kClone)
      }
    }
  }

  // 6. 13-Blade Studio Ghibli Meadow Grass Clumps (21,600 tufts = 60% density, 50% scale of max-tuft)
  const grassCountPrimary = 12000
  const grassCountSunlit = 9600
  const tuftGeom = buildMultiBladeGrassTuftGeometry()
  const grassMat = new THREE.MeshStandardMaterial({ color: '#58ad32', roughness: 0.74 })
  const grassSunMat = new THREE.MeshStandardMaterial({ color: '#78c63e', roughness: 0.72 })
  attachWindShader(grassMat, sharedWindTime, 0.36, 1.12)
  attachWindShader(grassSunMat, sharedWindTime, 0.38, 1.12)
  const grassInst = new THREE.InstancedMesh(tuftGeom, grassMat, grassCountPrimary)
  const grassSunInst = new THREE.InstancedMesh(tuftGeom, grassSunMat, grassCountSunlit)

  const flowerCount = 2880
  const flowerGeom = new THREE.DodecahedronGeometry(0.22, 0)
  const flowerYellowMat = new THREE.MeshStandardMaterial({ color: '#ffd449', roughness: 0.62 })
  attachWindShader(flowerYellowMat, sharedWindTime, 0.32, 1.12)
  const flowerInst = new THREE.InstancedMesh(flowerGeom, flowerYellowMat, flowerCount)

  // Focal meadow & pasture zones for grass carpet density
  const focalMeadowZones: Array<[number, number, number]> = [
    [-165, 165, 145], // Sông Gâm Valley & Waterwheel Pastures
    [-115, 255, 130], // Tiệm Bánh QL279, Town Hall & Rice Terrace Meadows
    [168, 118, 125],  // Bản Tày Homestay, Lakeview Café & Promenade Hills
    [205, 68, 115],   // Bến Thuyền Marina, Lotus Cove Shore & Horse Meadow
    [-238, -225, 110],// Đền Pác Tạ Sanctuary Clearing & Deer Glade
    [15, 115, 95],    // Powerhouse & QL279 Arch Gate Slopes
  ]

  let grassPlaced = 0
  let grassSunPlaced = 0
  let flowersPlaced = 0
  const totalTargetGrass = grassCountPrimary + grassCountSunlit

  for (let i = 0; i < totalTargetGrass * 2.5 && (grassPlaced < grassCountPrimary || grassSunPlaced < grassCountSunlit); i++) {
    let gx: number
    let gz: number
    if (i < totalTargetGrass * 1.35) {
      // High-density carpet seeding inside focal meadows & pastures
      const zone = focalMeadowZones[i % focalMeadowZones.length]
      const angle = rand() * Math.PI * 2
      const r = Math.sqrt(rand()) * zone[2]
      gx = zone[0] + Math.cos(angle) * r
      gz = zone[1] + Math.sin(angle) * r
    } else {
      gx = (rand() - 0.5) * 1040
      gz = (rand() - 0.5) * 1040
    }

    if (sampler.getWaterHeight(gx, gz) !== null) continue
    if (sampler.getRoadDistance(gx, gz) < 7.2) continue
    if (sampler.getBuildingDistance(gx, gz) < 13.5) continue
    const gy = sampler.getTerrainHeight(gx, gz)
    if (isUpstreamOfDam(gx, gz) && gy < RESERVOIR_WATER_Y + 0.7) continue
    if (sampler.getSlope(gx, gz) > 0.56) continue

    const s = 1.18 + rand() * 0.68
    dummy.position.set(gx, gy - 0.04, gz)
    dummy.rotation.set(0, rand() * Math.PI * 2, 0)
    dummy.scale.set(s * 0.69, s * 0.56, s * 0.69)
    dummy.updateMatrix()

    if ((i % 9 < 5 && grassPlaced < grassCountPrimary) || grassSunPlaced >= grassCountSunlit) {
      grassInst.setMatrixAt(grassPlaced++, dummy.matrix)
    } else if (grassSunPlaced < grassCountSunlit) {
      grassSunInst.setMatrixAt(grassSunPlaced++, dummy.matrix)
    }

    if (flowersPlaced < flowerCount && rand() < 0.16) {
      dummy.position.set(gx, gy + 0.68 * s, gz)
      dummy.scale.set(1.15, 0.85, 1.15)
      dummy.updateMatrix()
      flowerInst.setMatrixAt(flowersPlaced++, dummy.matrix)
    }
  }
  grassInst.count = grassPlaced
  grassSunInst.count = grassSunPlaced
  flowerInst.count = flowersPlaced
  group.add(grassInst, grassSunInst, flowerInst)

  // 7. Lakeside Floating Lotus Pads (0.95m–1.35m diameter) & Pink Lotus Blossoms near Bến Thuyền Coves
  const lotusPadGeom = new THREE.CylinderGeometry(0.68, 0.68, 0.06, 14, 1, false, 0.25, Math.PI * 1.85)
  const lotusPadMat = new THREE.MeshStandardMaterial({ color: '#39853b', roughness: 0.65 })
  const lotusFlowerMat = new THREE.MeshStandardMaterial({
    color: '#ff8ab5',
    emissive: '#e05288',
    emissiveIntensity: 0.18,
    roughness: 0.5,
  })
  const lotusCount = 72
  const lotusPadInst = new THREE.InstancedMesh(lotusPadGeom, lotusPadMat, lotusCount)
  const lotusBloomInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.28, 0.38, 8),
    lotusFlowerMat,
    lotusCount,
  )

  let lotusPlaced = 0
  for (let i = 0; i < lotusCount * 16 && lotusPlaced < lotusCount; i++) {
    const lx = 128 + (rand() - 0.5) * 190
    const lz = 18 + (rand() - 0.5) * 130
    if (sampler.getWaterHeight(lx, lz) !== RESERVOIR_WATER_Y) continue
    if (sampler.getBuildingDistance(lx, lz) < 28) continue
    if (sampler.getRoadDistance(lx, lz) < 24) continue
    const bedY = sampler.getTerrainHeight(lx, lz)
    const depth = RESERVOIR_WATER_Y - bedY
    if (depth < 2.2 || depth > 5.2) continue

    const ls = 0.72 + rand() * 0.42
    dummy.position.set(lx, RESERVOIR_WATER_Y + 0.06, lz)
    dummy.rotation.set(0, rand() * Math.PI * 2, 0)
    dummy.scale.set(ls, 1, ls)
    dummy.updateMatrix()
    lotusPadInst.setMatrixAt(lotusPlaced, dummy.matrix)

    dummy.position.set(lx, RESERVOIR_WATER_Y + 0.24, lz)
    dummy.rotation.set(Math.PI, rand() * Math.PI * 2, 0)
    dummy.scale.set(ls, ls, ls)
    dummy.updateMatrix()
    lotusBloomInst.setMatrixAt(lotusPlaced, dummy.matrix)
    lotusPlaced++
  }
  lotusPadInst.count = lotusPlaced
  lotusBloomInst.count = lotusPlaced
  group.add(lotusPadInst, lotusBloomInst)

  // 8. Drifting Circular Pink Hoa Ban Blossom Petals in the Breeze (No Square Blocks!)
  const petalCount = 180
  const petalPositions = new Float32Array(petalCount * 3)
  for (let i = 0; i < petalCount; i++) {
    const px = (rand() - 0.5) * 480
    const pz = (rand() - 0.5) * 480
    const py = sampler.getTerrainHeight(px, pz) + 4.0 + rand() * 18.0
    petalPositions[i * 3] = px
    petalPositions[i * 3 + 1] = py
    petalPositions[i * 3 + 2] = pz
  }
  const petalGeom = new THREE.BufferGeometry()
  petalGeom.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3))
  const petalMat = new THREE.PointsMaterial({
    color: '#ffb8d0',
    map: createCircularPetalTexture(),
    size: 1.8,
    transparent: true,
    alphaTest: 0.05,
    depthWrite: false,
    opacity: 0.88,
  })
  const petalPoints = new THREE.Points(petalGeom, petalMat)
  group.add(petalPoints)

  return {
    group,
    foliageHandle: {
      update: (elapsedSec: number, windMultiplier = 1.0) => {
        sharedWindTime.value = elapsedSec
        sharedFoliageWindStrength.value = windMultiplier

        const pAttr = petalGeom.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < petalCount; i++) {
          let x =
            pAttr.getX(i) +
            (Math.sin(elapsedSec * 1.2 + i) * 0.08 + 0.05 * windMultiplier) *
              Math.max(0.7, windMultiplier * 0.75)
          let y = pAttr.getY(i) - 0.04
          const z = pAttr.getZ(i) + Math.cos(elapsedSec * 1.1 + i) * 0.06 * windMultiplier
          const ground = sampler.getTerrainHeight(x, z)
          if (y < ground + 1.5) {
            y = ground + 16.0
            x -= 15.0
          }
          pAttr.setXYZ(i, x, y, z)
        }
        pAttr.needsUpdate = true
      },
    },
  }
}
