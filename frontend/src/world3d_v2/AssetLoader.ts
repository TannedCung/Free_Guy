/**
 * Na Hang V2 — asset loader. Preloads every procedural .gltf, theme-gated CC0 .glb and .png texture with
 * Promise.all before the world reports ready.
 *
 * CC0 normalisation: the raw root is re-centred (x/z centre, min.y = 0) and scaled inside an inner
 * `normalizedNode` by min(targetHeightM / size.y, maxHorizontalSpanM / maxHoriz); callers clone the outer
 * container and scale it freely without clobbering the normalisation factor.
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export const ASSET_BASE = '/assets/na_hang_v2'

export interface AssetManifest {
  textures: string[]
  models: Record<string, { file: string; role: string; target_height_m: number | null; materials: string[] }>
  cc0: Record<string, { file: string; role: string; target_height_m: number; license: string }>
}

export interface LoadedAssets {
  manifest: AssetManifest
  models: Map<string, THREE.Group>
  textures: Map<string, THREE.Texture>
  errors: string[]
}

/** Clamp PBR so imported meshes harmonise with the painterly palette (Theme Gate). */
export function enforceThemeGate(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const sm = m as THREE.MeshStandardMaterial
      if (sm.isMeshStandardMaterial) {
        sm.roughness = Math.max(0.72, sm.roughness)
        sm.metalness = Math.min(0.08, sm.metalness)
      }
    }
  })
}

export function loadOpenCC0GlbGroup(raw: THREE.Object3D, targetHeightM: number, maxHorizontalSpanM?: number): THREE.Group {
  const container = new THREE.Group()
  const normalizedNode = new THREE.Group()
  normalizedNode.name = 'normalizedNode'
  raw.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(raw)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  raw.position.sub(new THREE.Vector3(center.x, box.min.y, center.z))
  normalizedNode.add(raw)
  const scaleY = targetHeightM / Math.max(0.001, size.y)
  const rawMaxHoriz = Math.max(0.001, size.x, size.z)
  const scaleXZ = maxHorizontalSpanM ? Math.min(scaleY, maxHorizontalSpanM / rawMaxHoriz) : scaleY
  normalizedNode.scale.set(scaleXZ, scaleY, scaleXZ)
  container.add(normalizedNode)
  enforceThemeGate(container)
  return container
}

export async function loadNaHangV2Assets(): Promise<LoadedAssets> {
  const errors: string[] = []
  const manifest = (await (await fetch(`${ASSET_BASE}/manifest.json`)).json()) as AssetManifest
  const loader = new GLTFLoader()
  const texLoader = new THREE.TextureLoader()
  const models = new Map<string, THREE.Group>()
  const textures = new Map<string, THREE.Texture>()
  const jobs: Promise<void>[] = []
  for (const [name, m] of Object.entries(manifest.models)) {
    jobs.push(
      loader.loadAsync(`${ASSET_BASE}/${m.file}`).then(
        (g) => {
          const root = g.scene as THREE.Group
          root.name = name
          enforceThemeGate(root)
          models.set(name, root)
        },
        (e) => void errors.push(`${name}: ${String(e)}`),
      ),
    )
  }
  for (const [name, m] of Object.entries(manifest.cc0)) {
    jobs.push(
      loader.loadAsync(`${ASSET_BASE}/${m.file}`).then(
        (g) => {
          const grp = loadOpenCC0GlbGroup(g.scene, m.target_height_m, m.target_height_m * 1.9)
          grp.name = name
          models.set(name, grp)
        },
        (e) => void errors.push(`${name}: ${String(e)}`),
      ),
    )
  }
  for (const t of manifest.textures) {
    jobs.push(
      texLoader.loadAsync(`${ASSET_BASE}/textures/${t}`).then(
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping
          textures.set(t, tex)
        },
        (e) => void errors.push(`${t}: ${String(e)}`),
      ),
    )
  }
  await Promise.all(jobs)
  for (const e of errors) console.error('[NaHangV2 assets]', e)
  return { manifest, models, textures, errors }
}

/** Measured height of a template (for the scale hierarchy audit). */
export function templateHeight(obj: THREE.Object3D): number {
  obj.updateMatrixWorld(true)
  const b = new THREE.Box3().setFromObject(obj)
  return b.max.y - Math.max(0, b.min.y)
}
