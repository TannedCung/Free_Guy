import * as THREE from 'three'
import blueprintData from './data/na_hang_blueprint.json'
import type { NaHangAssetBundle } from './AssetLoader'
import {
  RESERVOIR_WATER_Y,
  RIVER_WATER_Y,
  isUpstreamOfDam,
  type NaHangHeightSampler,
} from './TerrainAndMountains'

export interface BuildingLandmarkInfo {
  id: string
  name: string
  role: string
  position: THREE.Vector3
}

export interface BuildingAnimationHandle {
  update: (
    elapsedSec: number,
    windMultiplier?: number,
    nightFactor?: number,
    cameraPosition?: THREE.Vector3,
  ) => void
}

interface AnimatedSmokePuff {
  mesh: THREE.Mesh
  origin: THREE.Vector3
  phase: number
  speed: number
  maxRise: number
}

interface AnimatedBanner {
  mesh: THREE.Mesh
  baseRotZ: number
  phase: number
}

/**
 * Phase 2.1 Hybrid Static-Asset (.gltf + painted .png textures) & Dynamic Three.js Reconstruction
 * of all 12 Nà Hang landmarks:
 * - Static architectural geometry & painted textures come from `frontend/public/assets/na_hang/`
 *   (`tay_stilt_house.gltf`, `lakeview_cafe.gltf`, `pac_ta_temple.gltf`, `ben_thuyen_pavilion.gltf`,
 *    `hydro_powerhouse.gltf`, `ghibli_cottage_bakery.gltf`).
 * - Dynamic Three.js animations drive rising chimney smoke puffs, temple incense spirals,
 *   and fluttering ceremonial banners.
 */
export function buildVillageBuildings(
  sampler: NaHangHeightSampler,
  assets?: NaHangAssetBundle,
): {
  group: THREE.Group
  landmarks: BuildingLandmarkInfo[]
  buildingHandle: BuildingAnimationHandle
} {
  const group = new THREE.Group()
  group.name = 'NaHangVillageBuildings'
  const landmarks: BuildingLandmarkInfo[] = []
  const smokePuffs: AnimatedSmokePuff[] = []
  const banners: AnimatedBanner[] = []

  const plinthStoneMat = new THREE.MeshStandardMaterial({
    color: '#b8bfbc',
    map: assets?.textures.stoneMasonry ?? null,
    roughness: 0.86,
  })
  const woodPropMat = new THREE.MeshStandardMaterial({
    color: '#6b3e23',
    roughness: 0.84,
  })
  const brocadeRedMat = new THREE.MeshStandardMaterial({
    color: '#d93b2b',
    roughness: 0.7,
    side: THREE.DoubleSide,
  })
  const brocadeIndigoMat = new THREE.MeshStandardMaterial({
    color: '#284578',
    roughness: 0.75,
    side: THREE.DoubleSide,
  })
  const terracottaJarMat = new THREE.MeshStandardMaterial({
    color: '#b55338',
    roughness: 0.65,
  })
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe89e',
    emissive: '#ffbe42',
    emissiveIntensity: 0.8,
    roughness: 0.25,
  })
  const smokeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.72,
    roughness: 1.0,
  })
  const incenseMat = new THREE.MeshStandardMaterial({
    color: '#f2e8ff',
    emissive: '#d8c8f0',
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.62,
    roughness: 1.0,
  })

  for (const b of blueprintData.openstreetmap.buildings) {
    const bx = b.x
    const bz = b.z
    const role = (b as { role?: string }).role || b.building_type

    // Sample corners across +-13m to size a deep stone-masonry retaining plinth so no slope overhang ever occurs
    const hCenter = sampler.getTerrainHeight(bx, bz)
    const hCorners = [
      sampler.getTerrainHeight(bx - 13, bz - 13),
      sampler.getTerrainHeight(bx + 13, bz - 13),
      sampler.getTerrainHeight(bx - 13, bz + 13),
      sampler.getTerrainHeight(bx + 13, bz + 13),
    ]
    const minCornerY = Math.min(hCenter, ...hCorners)
    const groundY = isUpstreamOfDam(bx, bz)
      ? Math.max(hCenter, RESERVOIR_WATER_Y + 1.8)
      : hCenter

    const bldgGroup = new THREE.Group()
    bldgGroup.name = b.id
    bldgGroup.position.set(bx, groundY, bz)

    // Phase 2.2 Logical Orientation: Use explicit functional yaw (facing road, lakefront, or dam wall)
    const explicitYaw = (b as { yaw?: number }).yaw
    const faceAngle = typeof explicitYaw === 'number' ? explicitYaw : Math.atan2(-bx, -bz)
    bldgGroup.rotation.y = faceAngle

    const plinthDepthDown = Math.max(10.5, groundY - minCornerY + 7.5)

    if (role === 'stilt_house' || role === 'homestay') {
      // ── 1. Tày Ethnic Stilt House (`tay_stilt_house.gltf`) + Courtyard Props ──
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(19.5, plinthDepthDown, 17.5),
        plinthStoneMat,
      )
      pad.position.y = -plinthDepthDown * 0.5
      pad.receiveShadow = true
      bldgGroup.add(pad)

      if (assets && assets.models.tayStiltHouse.children.length > 0) {
        bldgGroup.add(assets.models.tayStiltHouse.clone(true))
      }

      // Courtyard details: Bamboo brocade drying rack (Khung phơi thổ cẩm Tày) & clay water jars
      const rackPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.4, 6), woodPropMat)
      rackPostL.position.set(-6.5, 1.2, 6.2)
      const rackPostR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.4, 6), woodPropMat)
      rackPostR.position.set(-3.5, 1.2, 6.2)
      const rackBar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.4, 6), woodPropMat)
      rackBar.position.set(-5.0, 2.3, 6.2)
      rackBar.rotation.z = Math.PI * 0.5
      bldgGroup.add(rackPostL, rackPostR, rackBar)

      const cloth1 = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), brocadeRedMat)
      cloth1.position.set(-5.6, 1.55, 6.2)
      const cloth2 = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), brocadeIndigoMat)
      cloth2.position.set(-4.3, 1.55, 6.2)
      bldgGroup.add(cloth1, cloth2)
      banners.push({ mesh: cloth1, baseRotZ: 0, phase: bx * 0.1 })
      banners.push({ mesh: cloth2, baseRotZ: 0, phase: bz * 0.1 + 1.2 })

      // 2 Glazed Terracotta Corn-Wine Jars (Chum Rượu Ngô Men Lá Nà Hang) sealed with crimson cloth covers
      for (const jx of [6.8, 7.9]) {
        const jar = new THREE.Mesh(new THREE.SphereGeometry(0.58, 10, 8), terracottaJarMat)
        jar.scale.set(1.0, 1.25, 1.0)
        jar.position.set(jx, 0.65, 5.2)
        jar.castShadow = true
        bldgGroup.add(jar)

        const redClothSeal = new THREE.Mesh(
          new THREE.ConeGeometry(0.42, 0.35, 8),
          brocadeRedMat,
        )
        redClothSeal.position.set(jx, 1.42, 5.2)
        bldgGroup.add(redClothSeal)
      }

      // Traditional Tày Wooden Brocade Loom (Khung cửi dệt thổ cẩm) under the front veranda
      const loomFrame = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.35, 1.4), woodPropMat)
      loomFrame.position.set(4.5, 0.68, 5.5)
      bldgGroup.add(loomFrame)
      const loomFabric = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.2), brocadeIndigoMat)
      loomFabric.position.set(4.5, 0.95, 5.5)
      loomFabric.rotation.x = -0.55
      bldgGroup.add(loomFabric)
    } else if (role === 'cafe') {
      // ── 2. Na Hang Lakeview Café (`lakeview_cafe.gltf`) + Overhead Festoon Lights + Culinary & Scooter Signatures ──
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(25, plinthDepthDown, 22),
        plinthStoneMat,
      )
      plinth.position.y = -plinthDepthDown * 0.5
      plinth.receiveShadow = true
      bldgGroup.add(plinth)

      if (assets && assets.models.lakeviewCafe.children.length > 0) {
        bldgGroup.add(assets.models.lakeviewCafe.clone(true))
      }

      // Warm festoon string light bulbs across the front café terrace
      for (let lx = -7.5; lx <= 7.5; lx += 2.5) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), lanternGlowMat)
        bulb.position.set(lx, 3.6 - Math.cos((lx / 8.0) * Math.PI) * 0.35, 9.2)
        bldgGroup.add(bulb)
      }

      // Phase 2.3 Culinary Signature: Quầy Cá Lăng Sông Gâm Nướng Than Hoa & Cơm Lam Ống Tre
      const grillTable = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 1.3), woodPropMat)
      grillTable.position.set(-9.2, 0.48, 7.6)
      grillTable.castShadow = true
      bldgGroup.add(grillTable)

      const brazierCoal = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.25, 0.75),
        new THREE.MeshStandardMaterial({
          color: '#ff4518',
          emissive: '#ff3300',
          emissiveIntensity: 0.85,
        }),
      )
      brazierCoal.position.set(-9.2, 1.02, 7.6)
      bldgGroup.add(brazierCoal)

      // Golden Grilled Cá Lăng Fish Skewers & Green Cơm Lam Bamboo Tubes
      const fishGoldMat = new THREE.MeshStandardMaterial({ color: '#e3962b', roughness: 0.55 })
      const comLamGreenMat = new THREE.MeshStandardMaterial({ color: '#5b8c3a', roughness: 0.7 })
      for (const fx of [-9.6, -9.2, -8.8]) {
        const fishSkewer = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.75, 6), fishGoldMat)
        fishSkewer.rotation.x = Math.PI * 0.5
        fishSkewer.position.set(fx, 1.22, 7.6)
        bldgGroup.add(fishSkewer)
      }
      for (let ct = 0; ct < 4; ct++) {
        const tube = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 0.68, 6),
          comLamGreenMat,
        )
        tube.position.set(-10.1 + ct * 0.14, 1.22, 7.6)
        tube.rotation.z = -0.32
        bldgGroup.add(tube)
      }

      // Rising aromatic grill smoke puffs
      for (let gs = 0; gs < 3; gs++) {
        const gPuff = new THREE.Mesh(new THREE.SphereGeometry(0.32 + gs * 0.12, 8, 8), smokeMat)
        const gOrigin = new THREE.Vector3(-9.2, 1.4, 7.6)
        gPuff.position.copy(gOrigin)
        bldgGroup.add(gPuff)
        smokePuffs.push({
          mesh: gPuff,
          origin: gOrigin,
          phase: gs * 1.1,
          speed: 0.85,
          maxRise: 3.8,
        })
      }
    } else if (role === 'temple') {
      // ── 3. Đền Pác Tạ (`pac_ta_temple.gltf`) + Ceremonial Flags & Rising Incense Smoke ──
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(26, plinthDepthDown, 28),
        plinthStoneMat,
      )
      plinth.position.y = -plinthDepthDown * 0.5
      plinth.receiveShadow = true
      bldgGroup.add(plinth)

      if (assets && assets.models.pacTaTemple.children.length > 0) {
        bldgGroup.add(assets.models.pacTaTemple.clone(true))
      }

      // Twin Ceremonial Festival Flagpoles (Cờ Hội Đền Pác Tạ) flanking the Tam Quan Gate
      for (const fx of [-7.5, 7.5]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 8.5, 8), woodPropMat)
        pole.position.set(fx, 4.25, 13.0)
        pole.castShadow = true
        bldgGroup.add(pole)

        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.8), brocadeRedMat)
        flag.position.set(fx + 0.95, 7.1, 13.0)
        bldgGroup.add(flag)
        banners.push({ mesh: flag, baseRotZ: 0, phase: fx })
      }

      // Dynamic Rising Incense Smoke Spirals above the Forecourt Stone Urn (Lư Hương)
      for (let ip = 0; ip < 5; ip++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.42 + ip * 0.15, 8, 8), incenseMat)
        const origin = new THREE.Vector3(0, 3.8, 10.4)
        puff.position.copy(origin)
        bldgGroup.add(puff)
        smokePuffs.push({
          mesh: puff,
          origin,
          phase: ip * 1.25,
          speed: 0.9,
          maxRise: 5.5,
        })
      }
    } else if (role === 'hydro_station') {
      // ── 4. Na Hang Hydroelectric Powerhouse (`hydro_powerhouse.gltf`) ──
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(36, plinthDepthDown + 2.5, 24),
        plinthStoneMat,
      )
      plinth.position.y = -(plinthDepthDown + 2.5) * 0.5
      plinth.receiveShadow = true
      bldgGroup.add(plinth)

      if (assets && assets.models.hydroPowerhouse.children.length > 0) {
        bldgGroup.add(assets.models.hydroPowerhouse.clone(true))
      }
    } else if (role === 'marina_pavilion' || role === 'lookout_pavilion') {
      // ── 5. Octagonal Lake Pavilion (`ben_thuyen_pavilion.gltf`) ──
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(8.2, 9.0, plinthDepthDown, 8),
        plinthStoneMat,
      )
      plinth.position.y = -plinthDepthDown * 0.5
      plinth.receiveShadow = true
      bldgGroup.add(plinth)

      if (assets && assets.models.benThuyenPavilion.children.length > 0) {
        bldgGroup.add(assets.models.benThuyenPavilion.clone(true))
      }
    } else {
      // ── 6. Studio Ghibli Valley Cottages, QL279 Bakery & Town Hall (`ghibli_cottage_bakery.gltf`) ──
      const scaleW = role === 'town_hall' ? 1.25 : 1.0
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(17 * scaleW, plinthDepthDown, 15 * scaleW),
        plinthStoneMat,
      )
      plinth.position.y = -plinthDepthDown * 0.5
      plinth.receiveShadow = true
      bldgGroup.add(plinth)

      if (assets && assets.models.ghibliCottageBakery.children.length > 0) {
        const modelClone = assets.models.ghibliCottageBakery.clone(true)
        modelClone.scale.set(scaleW, scaleW, scaleW)
        bldgGroup.add(modelClone)
      }

      // Low Wooden Picket Garden Fence & Gate Posts around the Cottage Forecourt
      for (let px = -6.5 * scaleW; px <= 6.5 * scaleW; px += 1.3) {
        if (Math.abs(px) < 1.8) continue // Leave front path open
        const picket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), woodPropMat)
        picket.position.set(px, 0.58, 6.8 * scaleW)
        bldgGroup.add(picket)
      }

      // Dynamic Rising Ghibli Chimney Smoke Puffs
      const chimneyTop = new THREE.Vector3(3.78 * scaleW, 12.2 * scaleW, -2.1 * scaleW)
      for (let sp = 0; sp < 4; sp++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.65 + sp * 0.25, 8, 8), smokeMat)
        puff.position.copy(chimneyTop)
        bldgGroup.add(puff)
        smokePuffs.push({
          mesh: puff,
          origin: chimneyTop,
          phase: sp * 1.57 + bx * 0.05,
          speed: 1.1,
          maxRise: 6.8,
        })
      }
    }

    group.add(bldgGroup)
    landmarks.push({
      id: b.id,
      name: b.name,
      role,
      position: new THREE.Vector3(bx, groundY, bz),
    })
  }

  // ── 7. PHASE 2.3 LOCAL SIGNATURES: CULTURAL PLEDGES, GIANT LANTERN MONUMENT & HIGHLAND SCOOTER TRANSIT ──
  const culturalSigGroup = new THREE.Group()
  culturalSigGroup.name = 'NaHangCulturalAndTransitSignatures'

  const bambooPoleMat = new THREE.MeshStandardMaterial({ color: '#7ea346', roughness: 0.68 })
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: '#f5c445',
    metalness: 0.4,
    roughness: 0.38,
  })
  const streamerMats = [
    brocadeRedMat,
    goldAccentMat,
    new THREE.MeshStandardMaterial({ color: '#2ea86c', side: THREE.DoubleSide }),
    brocadeIndigoMat,
    new THREE.MeshStandardMaterial({ color: '#e04f8a', side: THREE.DoubleSide }),
  ]

  // 7a. Lễ Hội Lồng Tông Ceremonial "Cây Còn" (5-Sample Reference Synthesis):
  //     - Segmented tall bamboo pole with visible node rings (đốt tre),
  //     - Two-sided Vòng Nguyệt target hoop: Red paper on the Sun/Yang face (+Z) & Gold/Yellow paper on the Moon/Yin face (-Z),
  //     - Radiating 5-color silk streamers (tua rua ngũ sắc),
  //     - Octagonal stone stage with Dong Son Bronze Drum (Trống đồng) & ceremonial tray of 4-corner tasseled Quả còn!
  for (const [cx, cz] of [
    [205, 68],
    [-104, 294],
  ]) {
    const cayCon = new THREE.Group()
    cayCon.name = 'CayConLeHoiLongTong'
    const cy = Math.max(sampler.getTerrainHeight(cx, cz), sampler.reservoirWaterY + 3.0)
    cayCon.position.set(cx, cy, cz)

    const stageBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.9, 3.6, 2.2, 8),
      plinthStoneMat,
    )
    stageBase.position.y = 0.2
    stageBase.castShadow = true
    cayCon.add(stageBase)

    const bronzeDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.82, 0.78, 12),
      goldAccentMat,
    )
    bronzeDrum.position.set(1.35, 1.65, 0.85)
    bronzeDrum.castShadow = true
    cayCon.add(bronzeDrum)

    // Ceremonial wooden tray holding colorful square Quả Còn (4-corner tasseled seed pouches)
    const quaConTray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.65, 0.45, 8),
      woodPropMat,
    )
    quaConTray.position.set(-1.3, 1.5, 0.85)
    cayCon.add(quaConTray)
    for (let qc = 0; qc < 4; qc++) {
      const qAng = (qc * Math.PI) / 2 + 0.3
      const quaCon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        streamerMats[qc % streamerMats.length],
      )
      quaCon.position.set(-1.3 + Math.cos(qAng) * 0.3, 1.85, 0.85 + Math.sin(qAng) * 0.3)
      cayCon.add(quaCon)
    }

    // 14.2m segmented bamboo festival pole with bamboo node rings (đốt tre)
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.28, 14.2, 8),
      bambooPoleMat,
    )
    pole.position.y = 7.8
    pole.castShadow = true
    cayCon.add(pole)

    for (let nodeY = 2.5; nodeY <= 13.5; nodeY += 1.8) {
      const bambooNode = new THREE.Mesh(
        new THREE.TorusGeometry(0.22 - (nodeY / 15) * 0.06, 0.035, 6, 12),
        woodPropMat,
      )
      bambooNode.rotation.x = Math.PI * 0.5
      bambooNode.position.y = nodeY
      cayCon.add(bambooNode)
    }

    // Vòng Nguyệt (Bamboo Hoop with Red Sun face on +Z and Gold Moon face on -Z)
    const targetHoop = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.16, 8, 24),
      goldAccentMat,
    )
    targetHoop.position.y = 15.2
    cayCon.add(targetHoop)

    const sunFaceRed = new THREE.Mesh(
      new THREE.CircleGeometry(1.22, 20),
      brocadeRedMat,
    )
    sunFaceRed.position.set(0, 15.2, 0.05)
    cayCon.add(sunFaceRed)

    const moonFaceGold = new THREE.Mesh(
      new THREE.CircleGeometry(1.22, 20),
      goldAccentMat,
    )
    moonFaceGold.rotation.y = Math.PI
    moonFaceGold.position.set(0, 15.2, -0.05)
    cayCon.add(moonFaceGold)

    // 5 Fluttering Tày Festival Silk Streamers (Cờ / Tua Rua Ngũ Sắc) radiating from the Vòng Nguyệt
    for (let st = 0; st < 5; st++) {
      const ang = (st * Math.PI * 2) / 5
      const streamer = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 4.2),
        streamerMats[st % streamerMats.length],
      )
      streamer.position.set(Math.cos(ang) * 1.1, 12.6, Math.sin(ang) * 1.1)
      streamer.rotation.z = Math.cos(ang) * 0.22
      cayCon.add(streamer)
      banners.push({ mesh: streamer, baseRotZ: streamer.rotation.z, phase: st * 1.1 + cx * 0.05 })
    }

    culturalSigGroup.add(cayCon)
  }

  // 7b. Lễ Hội Thành Tuyên Giant Glowing Carp-Dragon Parade Float (Mô Hình Đèn Trung Thu Khổng Lồ Cá Chép Hóa Rồng — 5-Sample Reference Synthesis)
  //     Mounted on a festive wheeled parade float base at (167, 134) with billowing glowing clouds (mây ngũ sắc),
  //     a horizontal 12-segment S-curving luminous Golden/Crimson Dragon-Carp body, dorsal fin crests,
  //     sculpted Dragon Head with golden antlers, whiskers, open jaws, floating Pearl (Châu ngọc), and 3-lobed fan Carp tail!
  const carpDragonGroup = new THREE.Group()
  carpDragonGroup.name = 'ThanhTuyenCarpDragonLanternMonument'
  const cdX = 167
  const cdZ = 134
  const cdY = sampler.getTerrainHeight(cdX, cdZ)
  carpDragonGroup.position.set(cdX, cdY, cdZ)
  carpDragonGroup.rotation.y = -1.65 // Oriented in expressive profile toward the lakeside promenade & camera
  // Phase 2.6 Scale Polish: Scale parade float to ~4.5m W x 5.0m H x 8.8m L (2.3x human height, ~35% of adjacent 14m buildings)
  carpDragonGroup.scale.setScalar(1.42)

  // Ornate stone & red-gold wheeled parade float chassis (Bệ xe rước đèn Lễ hội Thành Tuyên)
  const cdPedestal = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.1, 6.2),
    plinthStoneMat,
  )
  cdPedestal.position.y = 0.25
  cdPedestal.castShadow = true
  carpDragonGroup.add(cdPedestal)

  const floatSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 0.65, 5.8),
    brocadeRedMat,
  )
  floatSkirt.position.y = 1.05
  carpDragonGroup.add(floatSkirt)

  const floatGoldTrim = new THREE.Mesh(
    new THREE.BoxGeometry(3.02, 0.16, 5.92),
    goldAccentMat,
  )
  floatGoldTrim.position.y = 1.38
  carpDragonGroup.add(floatGoldTrim)

  const carpGoldGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffc642',
    emissive: '#ff9419',
    emissiveIntensity: 0.82,
    roughness: 0.32,
  })
  const carpRedGlowMat = new THREE.MeshStandardMaterial({
    color: '#ff422e',
    emissive: '#d92616',
    emissiveIntensity: 0.75,
    roughness: 0.38,
  })
  const cloudGlowMat = new THREE.MeshStandardMaterial({
    color: '#e8f7ff',
    emissive: '#78d4ff',
    emissiveIntensity: 0.55,
    roughness: 0.45,
  })

  // Billowing luminous cloud & wave puffs along the float deck (Mây sóng Vũ Môn)
  for (let cl = 0; cl < 7; cl++) {
    const czOff = -2.2 + cl * 0.72
    const cxOff = (cl % 2 === 0 ? 1 : -1) * 0.65
    const cloudPuff = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), cloudGlowMat)
    cloudPuff.scale.set(1.25, 0.72, 1.15)
    cloudPuff.position.set(cxOff, 1.58, czOff)
    carpDragonGroup.add(cloudPuff)
  }

  // Horizontal 12-segment S-curving luminous Golden/Crimson Dragon-Carp body (z from +1.9m head to -2.2m tail)
  for (let seg = 0; seg < 12; seg++) {
    const u = seg / 11
    const r = (0.72 - u * 0.32) * (seg === 1 ? 1.12 : 1.0)
    const sx = Math.sin(u * Math.PI * 2.0) * 0.48
    const sy = 2.75 + Math.sin(u * Math.PI * 1.65 + 0.35) * 0.82 - u * 0.25
    const sz = 1.85 - u * 4.05

    const segMesh = new THREE.Mesh(
      new THREE.SphereGeometry(r, 12, 10),
      seg % 3 === 1 ? carpRedGlowMat : carpGoldGlowMat,
    )
    segMesh.scale.set(0.92, 1.05, 1.28)
    segMesh.position.set(sx, sy, sz)
    carpDragonGroup.add(segMesh)

    // Glowing dorsal fin spine crest (Vây lưng rồng phát sáng)
    if (seg >= 1 && seg <= 9) {
      const dorsalSpine = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.58, 4),
        carpRedGlowMat,
      )
      dorsalSpine.position.set(sx, sy + r + 0.2, sz)
      dorsalSpine.rotation.x = -0.35
      carpDragonGroup.add(dorsalSpine)
    }
  }

  // Sculpted Dragon Head (Đầu rồng uy nghi) at front (+Z)
  const headGroup = new THREE.Group()
  headGroup.position.set(0.0, 3.15, 2.25)

  const upperSnout = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 1.15), carpGoldGlowMat)
  upperSnout.position.set(0, 0.18, 0.25)
  upperSnout.rotation.x = -0.15
  headGroup.add(upperSnout)

  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.32, 0.95), carpRedGlowMat)
  lowerJaw.position.set(0, -0.24, 0.22)
  lowerJaw.rotation.x = 0.28
  headGroup.add(lowerJaw)

  // Glowing eyes, twin branching golden antlers (sừng rồng), and whiskers (râu rồng)
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), cloudGlowMat)
    eye.position.set(side * 0.42, 0.42, 0.35)
    headGroup.add(eye)

    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 1.25, 6), carpGoldGlowMat)
    horn.position.set(side * 0.35, 0.85, -0.15)
    horn.rotation.set(-0.55, 0, side * -0.28)
    headGroup.add(horn)

    const maneCrest = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.85, 5), carpRedGlowMat)
    maneCrest.position.set(side * 0.48, 0.35, -0.35)
    maneCrest.rotation.set(-0.45, 0, side * -0.45)
    headGroup.add(maneCrest)

    const whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.15, 6), carpGoldGlowMat)
    whisker.position.set(side * 0.52, 0.05, 0.72)
    whisker.rotation.set(0.65, 0, side * -0.52)
    headGroup.add(whisker)
  }
  carpDragonGroup.add(headGroup)

  // Glowing Pearl of Wisdom (Châu Ngọc) floating on a golden spiral bracket in front of the Dragon's jaws
  const dragonPearl = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), lanternGlowMat)
  dragonPearl.position.set(0, 3.05, 3.35)
  carpDragonGroup.add(dragonPearl)

  // 3-lobed fan-shaped Carp Tail Fin (Đuôi cá chép xòe quạt) at rear (-Z)
  const carpTailLobes: THREE.Mesh[] = []
  for (const fanPitch of [-0.45, 0.0, 0.45]) {
    const tailLobe = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.52, 1.35),
      fanPitch === 0 ? carpGoldGlowMat : carpRedGlowMat,
    )
    tailLobe.position.set(0.0, 2.55 + Math.sin(fanPitch) * 0.45, -2.55)
    tailLobe.rotation.x = 0.45 + fanPitch
    carpDragonGroup.add(tailLobe)
    carpTailLobes.push(tailLobe)
  }

  culturalSigGroup.add(carpDragonGroup)

  // 7d. Cổng Tam Quan Đền Pác Tạ (4-Pillar Trụ Biểu Ceremonial Temple Gate with Upturned Mái Đao Roofs — 5-Sample Reference Synthesis)
  const tamQuanGroup = new THREE.Group()
  tamQuanGroup.name = 'PacTaTempleTamQuanGate'
  const tqX = -238.5
  const tqZ = -234.5
  const tqY = sampler.getTerrainHeight(tqX, tqZ)
  tamQuanGroup.position.set(tqX, tqY, tqZ)
  tamQuanGroup.rotation.y = 0.78 // Aligned with Đền Pác Tạ front courtyard axis facing the emerald lake
  // Phase 2.6 Scale Polish: 13.3m total span x 6.5m height (~3x human height, framing the 14.6m temple sanctuary)
  tamQuanGroup.scale.setScalar(1.15)

  for (const [px, pHeight, hasLotus] of [
    [-3.2, 5.2, true],
    [3.2, 5.2, true],
    [-5.8, 4.1, false],
    [5.8, 4.1, false],
  ] as [number, number, boolean][]) {
    const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.8, 0.95), plinthStoneMat)
    pBase.position.set(px, 0.2, 0)
    tamQuanGroup.add(pBase)

    const pCol = new THREE.Mesh(new THREE.BoxGeometry(0.58, pHeight, 0.58), brocadeRedMat)
    pCol.position.set(px, 0.8 + pHeight * 0.5, 0)
    pCol.castShadow = true
    tamQuanGroup.add(pCol)

    const topGuardian = new THREE.Mesh(
      new THREE.SphereGeometry(hasLotus ? 0.38 : 0.3, 8, 8),
      goldAccentMat,
    )
    topGuardian.scale.set(0.9, 1.35, 0.9)
    topGuardian.position.set(px, 1.0 + pHeight, 0)
    tamQuanGroup.add(topGuardian)
  }

  // Central Tam Quan curved dragon-tail roof (Mái đao lưỡng long chầu nguyệt)
  const tqBeam = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.65, 0.68), brocadeRedMat)
  tqBeam.position.set(0, 4.6, 0)
  tamQuanGroup.add(tqBeam)

  const tqRoof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.55, 2.2), terracottaJarMat)
  tqRoof.position.set(0, 5.15, 0)
  tqRoof.castShadow = true
  tamQuanGroup.add(tqRoof)

  for (const eaveX of [-4.1, 4.1]) {
    const daoTip = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 4), goldAccentMat)
    daoTip.position.set(eaveX, 5.65, 0)
    daoTip.rotation.z = eaveX < 0 ? 0.55 : -0.55
    tamQuanGroup.add(daoTip)
  }
  culturalSigGroup.add(tamQuanGroup)

  // 7c. Xe Máy Thồ Hàng Vùng Cao (Highland Scooters with Woven Bamboo Pannier Baskets parked on stone pads beside footpaths)
  const scooterConfigs: { x: number; z: number; rotY: number; color: string }[] = [
    { x: 137.0, z: 137.5, rotY: 0.65, color: '#d93829' },
    { x: 207.0, z: 86.0, rotY: -0.78, color: '#2b6cb0' },
    { x: -231.0, z: -226.0, rotY: 0.78, color: '#2f855a' },
    { x: -102.0, z: 222.0, rotY: -1.2, color: '#d93829' },
  ]
  const tireDarkMat = new THREE.MeshStandardMaterial({ color: '#1f2428', roughness: 0.9 })
  const basketWeaveMat = new THREE.MeshStandardMaterial({ color: '#b58d4b', roughness: 0.85 })

  for (const sc of scooterConfigs) {
    const scGroup = new THREE.Group()
    scGroup.name = 'HighlandCargoScooter'
    const sy = sampler.getTerrainHeight(sc.x, sc.z)
    scGroup.position.set(sc.x, sy, sc.z)
    scGroup.rotation.y = sc.rotY
    // Phase 2.6 Scale Polish: ~1.15m W x 1.72m H x 1.82m L (proportional to a 2.15m villager & 4.2m driveway)
    scGroup.scale.setScalar(1.25)

    // Neat stone parking pad so the scooter never floats on sloped grass or blocks pedestrian walkways
    const parkPad = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 2.5), plinthStoneMat)
    parkPad.position.y = -0.3
    scGroup.add(parkPad)

    const bodyMat = new THREE.MeshStandardMaterial({
      color: sc.color,
      roughness: 0.42,
      metalness: 0.25,
    })

    for (const wz of [-0.72, 0.72]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.11, 8, 16), tireDarkMat)
      wheel.rotation.y = Math.PI * 0.5
      wheel.position.set(0, 0.42, wz)
      scGroup.add(wheel)
    }

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 1.45), bodyMat)
    frame.position.set(0, 0.68, 0)
    frame.castShadow = true
    scGroup.add(frame)

    const frontShield = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.92, 0.24), bodyMat)
    frontShield.position.set(0, 0.96, 0.56)
     frontShield.rotation.x = -0.18
    scGroup.add(frontShield)

    const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), lanternGlowMat)
    headlamp.position.set(0, 1.38, 0.62)
    scGroup.add(headlamp)

    // Twin woven bamboo cargo saddle-baskets (Sọt tre thồ hàng vùng cao) filled with golden maize
    for (const sideX of [-0.52, 0.52]) {
      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.28, 0.68, 8),
        basketWeaveMat,
      )
      basket.position.set(sideX, 0.88, -0.35)
      basket.castShadow = true
      scGroup.add(basket)

      const maizeLoad = new THREE.Mesh(new THREE.SphereGeometry(0.31, 8, 6), goldAccentMat)
      maizeLoad.position.set(sideX, 1.22, -0.35)
      scGroup.add(maizeLoad)
    }

    culturalSigGroup.add(scGroup)
  }

  // 7e. Phase 2.1 Open CC0 Asset Integration (Theme-Gated & Palette-Modified Quaternius & Kenney Models)
  // - Highland Market Stands (`quaternius_market_stand.glb`, re-themed to Nà Hang vermilion roof & woven bamboo cream)
  const marketStandConfigs: { name: string; x: number; z: number; rotY: number }[] = [
    { name: 'QuaterniusMarketStand_Bakery', x: -72.0, z: 222.0, rotY: -0.45 },
    { name: 'QuaterniusMarketStand_TownHall', x: -102.0, z: 298.0, rotY: 0.52 },
    { name: 'QuaterniusMarketStand_Marina', x: 212.0, z: 76.0, rotY: -0.82 },
  ]
  for (const ms of marketStandConfigs) {
    const msGroup = new THREE.Group()
    msGroup.name = ms.name
    const my = sampler.getTerrainHeight(ms.x, ms.z)
    msGroup.position.set(ms.x, my, ms.z)
    msGroup.rotation.y = ms.rotY

    const pad = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.2, 3.6), plinthStoneMat)
    pad.position.y = -0.45
    pad.receiveShadow = true
    msGroup.add(pad)

    if (assets?.models.openCC0.quaterniusMarketStand.children.length) {
      const standClone = assets.models.openCC0.quaterniusMarketStand.clone(true)
      standClone.position.y = 0.15
      msGroup.add(standClone)
    }

    // Add woven bamboo produce baskets & warm lantern on the market stand
    for (const bx of [-0.95, 0.0, 0.95]) {
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.36, 8), basketWeaveMat)
      basket.position.set(bx, 1.05, 0.35)
      msGroup.add(basket)
    }
    const msLantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), lanternGlowMat)
    msLantern.position.set(1.35, 2.55, 0.65)
    msGroup.add(msLantern)

    culturalSigGroup.add(msGroup)
  }

  // ── 7f. PHASE 2.1, 2.4 & 2.6 ABUNDANT COLLECTIVE LOCAL FAUNA (FLOCKS, SCHOOLS, TROOPS, HERDS & SWARMS) ──
  // Phase 2.6 Size Reasoning: +50% (1.5x) scale boost on all living creatures so every herd, troop, flock,
  // school, and flying/perching bird is immediately spottable across overview and close-up camera angles.
  const ANIMAL_SCALE_BOOST = 1.5

  const extractBirdWingMeshes = (rootObj: THREE.Object3D): { leftWings: THREE.Object3D[]; rightWings: THREE.Object3D[] } => {
    const leftWings: THREE.Object3D[] = []
    const rightWings: THREE.Object3D[] = []
    rootObj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial
        if (mat && mat.name) {
          if (mat.name.includes('bird_wing_left')) leftWings.push(child)
          else if (mat.name.includes('bird_wing_right')) rightWings.push(child)
        }
      }
    })
    return { leftWings, rightWings }
  }

  // Multi-waypoint closed habitat route sampler with smooth corner rounding & tangent heading
  const sampleHabitatRoute = (
    waypoints: [number, number][],
    distanceTraveled: number,
    lateralOffset = 0,
  ): { x: number; z: number; rotY: number } => {
    const n = waypoints.length
    const segLengths: number[] = []
    let totalLen = 0
    for (let i = 0; i < n; i++) {
      const [ax, az] = waypoints[i]
      const [bx, bz] = waypoints[(i + 1) % n]
      const len = Math.max(0.001, Math.hypot(bx - ax, bz - az))
      segLengths.push(len)
      totalLen += len
    }
    let d = ((distanceTraveled % totalLen) + totalLen) % totalLen
    let segIdx = 0
    for (let i = 0; i < n; i++) {
      if (d <= segLengths[i] || i === n - 1) {
        segIdx = i
        break
      }
      d -= segLengths[i]
    }
    const segLen = segLengths[segIdx]
    const u = d / segLen
    const [ax, az] = waypoints[segIdx]
    const [bx, bz] = waypoints[(segIdx + 1) % n]
    const [cx, cz] = waypoints[(segIdx + 2) % n]
    const dirX = (bx - ax) / segLen
    const dirZ = (bz - az) / segLen
    const nextLen = segLengths[(segIdx + 1) % n]
    const nextDirX = (cx - bx) / nextLen
    const nextDirZ = (cz - bz) / nextLen

    // Smoothly blend tangent direction near waypoint corners (last 20% of segment)
    const cornerBlend = u > 0.8 ? (u - 0.8) / 0.2 : 0.0
    const smoothDirX = dirX * (1 - cornerBlend * 0.5) + nextDirX * (cornerBlend * 0.5)
    const smoothDirZ = dirZ * (1 - cornerBlend * 0.5) + nextDirZ * (cornerBlend * 0.5)
    const norm = Math.max(0.001, Math.hypot(smoothDirX, smoothDirZ))
    const tx = smoothDirX / norm
    const tz = smoothDirZ / norm
    const perpX = -tz
    const perpZ = tx

    const x = ax + (bx - ax) * u + perpX * lateralOffset
    const z = az + (bz - az) * u + perpZ * lateralOffset
    const rotY = Math.atan2(tx, tz)
    return { x, z, rotY }
  }

  // Habitat-specific multi-waypoint closed routes for each terrestrial herd & troop
  const BUFFALO_TERRACE_ROUTE: [number, number][] = [
    [-154.0, 142.0],
    [-144.0, 158.0],
    [-158.0, 174.0],
    [-174.0, 160.0],
    [-166.0, 144.0],
  ]
  const BUFFALO_VALLEY_ROUTE: [number, number][] = [
    [-192.0, 225.0],
    [-178.0, 240.0],
    [-194.0, 256.0],
    [-210.0, 238.0],
  ]
  const DEER_PACTA_ROUTE: [number, number][] = [
    [-268.0, -218.0],
    [-286.0, -204.0],
    [-296.0, -224.0],
    [-278.0, -240.0],
    [-260.0, -228.0],
  ]
  const DEER_EAST_GLADE_ROUTE: [number, number][] = [
    [222.0, 58.0],
    [244.0, 48.0],
    [250.0, 70.0],
    [228.0, 78.0],
    [216.0, 66.0],
  ]
  const HORSE_MEADOW_ROUTE: [number, number][] = [
    [216.0, 96.0],
    [244.0, 88.0],
    [254.0, 114.0],
    [228.0, 124.0],
    [212.0, 108.0],
  ]
  const HORSE_VALLEY_ROUTE: [number, number][] = [
    [-168.0, 236.0],
    [-150.0, 252.0],
    [-170.0, 268.0],
    [-188.0, 250.0],
  ]
  const GOAT_PACTA_KARST_ROUTE: [number, number][] = [
    [-206.0, -242.0],
    [-190.0, -254.0],
    [-208.0, -268.0],
    [-224.0, -254.0],
  ]
  const GOAT_VILLAGE_HILL_ROUTE: [number, number][] = [
    [202.0, 134.0],
    [222.0, 142.0],
    [216.0, 158.0],
    [196.0, 148.0],
  ]
  const MONKEY_PACTA_CLIFF_ROUTE: [number, number][] = [
    [-254.0, -224.0],
    [-272.0, -232.0],
    [-266.0, -250.0],
    [-248.0, -238.0],
  ]
  const MONKEY_EAST_KARST_ROUTE: [number, number][] = [
    [231.0, 46.0],
    [248.0, 38.0],
    [252.0, 56.0],
    [234.0, 60.0],
  ]

  const animatedFauna: {
    group: THREE.Group
    baseX: number
    baseZ: number
    baseRotY: number
    route: [number, number][]
    speed: number
    alongOffset: number
    lateralOffset: number
    hopHeight: number
    gaitFreq: number
    phase: number
  }[] = []

  // 1. HERD OF VIETNAMESE HIGHLAND WATER BUFFALOES (`quaternius_water_buffalo.glb`, 6 buffaloes in Sông Gâm valley & bridge meadow)
  const buffaloConfigs: { name: string; x: number; z: number; rotY: number; scale: number }[] = [
    { name: 'QuaterniusWaterBuffalo_Terrace1', x: -154.0, z: 142.0, rotY: 0.85, scale: 1.05 },
    { name: 'QuaterniusWaterBuffalo_Terrace2', x: -165.0, z: 148.0, rotY: 1.35, scale: 0.94 },
    { name: 'QuaterniusWaterBuffalo_Calf3', x: -159.0, z: 152.0, rotY: 1.05, scale: 0.72 },
    { name: 'QuaterniusWaterBuffalo_BridgeMeadow4', x: -146.0, z: 148.0, rotY: 0.55, scale: 1.0 },
    { name: 'QuaterniusWaterBuffalo_Valley5', x: -192.0, z: 225.0, rotY: -0.65, scale: 1.02 },
    { name: 'QuaterniusWaterBuffalo_Valley6', x: -201.0, z: 232.0, rotY: -0.45, scale: 0.88 },
  ]
  buffaloConfigs.forEach((wb, idx) => {
    const wbGroup = new THREE.Group()
    wbGroup.name = wb.name
    const wy = sampler.getTerrainHeight(wb.x, wb.z)
    wbGroup.position.set(wb.x, wy, wb.z)
    wbGroup.rotation.y = wb.rotY
    wbGroup.scale.setScalar(wb.scale * ANIMAL_SCALE_BOOST)

    if (assets?.models.openCC0.quaterniusWaterBuffalo.children.length) {
      wbGroup.add(assets.models.openCC0.quaterniusWaterBuffalo.clone(true))
    }
    culturalSigGroup.add(wbGroup)
    const isValley = idx >= 4
    animatedFauna.push({
      group: wbGroup,
      baseX: wb.x,
      baseZ: wb.z,
      baseRotY: wb.rotY,
      route: isValley ? BUFFALO_VALLEY_ROUTE : BUFFALO_TERRACE_ROUTE,
      speed: isValley ? 3.2 : 3.4,
      alongOffset: (idx % 4) * 11.5,
      lateralOffset: ((idx % 3) - 1) * 2.8,
      hopHeight: 0.06,
      gaitFreq: 3.2,
      phase: idx * 1.1,
    })
  })

  // 2. HERDS OF NA HANG NATURE RESERVE SPOTTED DEER (`quaternius_forest_deer.glb`, 7 deer across Pác Tạ & East Marina glades)
  const deerConfigs: { name: string; x: number; z: number; rotY: number; scale: number }[] = [
    { name: 'QuaterniusForestDeer_PacTa1', x: -268.0, z: -218.0, rotY: 0.65, scale: 1.04 },
    { name: 'QuaterniusForestDeer_PacTa2', x: -275.0, z: -210.0, rotY: -0.45, scale: 0.90 },
    { name: 'QuaterniusForestDeer_PacTa3', x: -262.0, z: -212.0, rotY: 0.95, scale: 0.96 },
    { name: 'QuaterniusForestDeer_PacTaFawn4', x: -271.0, z: -223.0, rotY: 0.25, scale: 0.72 },
    { name: 'QuaterniusForestDeer_EastGlade5', x: 222.0, z: 58.0, rotY: -1.15, scale: 1.0 },
    { name: 'QuaterniusForestDeer_EastGlade6', x: 228.0, z: 63.0, rotY: -0.85, scale: 0.92 },
    { name: 'QuaterniusForestDeer_EastGladeFawn7', x: 217.0, z: 62.0, rotY: -1.35, scale: 0.74 },
  ]
  deerConfigs.forEach((dr, idx) => {
    const drGroup = new THREE.Group()
    drGroup.name = dr.name
    const dy = sampler.getTerrainHeight(dr.x, dr.z)
    drGroup.position.set(dr.x, dy, dr.z)
    drGroup.rotation.y = dr.rotY
    drGroup.scale.setScalar(dr.scale * ANIMAL_SCALE_BOOST)

    if (assets?.models.openCC0.quaterniusForestDeer.children.length) {
      drGroup.add(assets.models.openCC0.quaterniusForestDeer.clone(true))
    }
    culturalSigGroup.add(drGroup)
    const isEast = idx >= 4
    animatedFauna.push({
      group: drGroup,
      baseX: dr.x,
      baseZ: dr.z,
      baseRotY: dr.rotY,
      route: isEast ? DEER_EAST_GLADE_ROUTE : DEER_PACTA_ROUTE,
      speed: isEast ? 5.0 : 5.2,
      alongOffset: (idx % 4) * 10.5,
      lateralOffset: ((idx % 3) - 1) * 2.4,
      hopHeight: 0.22,
      gaitFreq: 5.4,
      phase: 2.2 + idx * 1.25,
    })
  })

  // 3. HERD OF NGỰA VÙNG CAO & NGỰA BẠCH TUYÊN QUANG (`na_hang_highland_horse.gltf`, 6 horses in Marina meadow & Sông Gâm valley)
  const horseConfigs: { name: string; x: number; z: number; rotY: number; scale: number; isWhiteHorse: boolean }[] = [
    { name: 'NaHangHighlandHorse_Meadow1', x: 216.0, z: 96.0, rotY: -0.55, scale: 1.02, isWhiteHorse: false },
    { name: 'NaHangHighlandHorse_White2', x: 226.0, z: 102.0, rotY: -1.15, scale: 0.96, isWhiteHorse: true },
    { name: 'NaHangHighlandHorse_Meadow3', x: 221.0, z: 108.0, rotY: -0.85, scale: 0.98, isWhiteHorse: false },
    { name: 'NaHangHighlandHorse_WhiteFoal4', x: 231.0, z: 97.0, rotY: -0.95, scale: 0.76, isWhiteHorse: true },
    { name: 'NaHangHighlandHorse_Valley5', x: -168.0, z: 236.0, rotY: 0.72, scale: 1.04, isWhiteHorse: false },
    { name: 'NaHangHighlandHorse_ValleyWhite6', x: -176.0, z: 242.0, rotY: 0.48, scale: 0.96, isWhiteHorse: true },
  ]
  horseConfigs.forEach((hr, idx) => {
    const hrGroup = new THREE.Group()
    hrGroup.name = hr.name
    const hy = sampler.getTerrainHeight(hr.x, hr.z)
    hrGroup.position.set(hr.x, hy, hr.z)
    hrGroup.rotation.y = hr.rotY
    hrGroup.scale.setScalar(hr.scale * ANIMAL_SCALE_BOOST)

    if (assets?.models.naHangHighlandHorse.children.length) {
      const horseClone = assets.models.naHangHighlandHorse.clone(true)
      if (hr.isWhiteHorse) {
        const whiteCoat = new THREE.Color('#f4f1ea')
        horseClone.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh
            const mat = m.material as THREE.MeshStandardMaterial
            if (mat && mat.name && mat.name.includes('horse_coat')) {
              const clonedMat = mat.clone()
              clonedMat.color.copy(whiteCoat)
              m.material = clonedMat
            }
          }
        })
      }
      hrGroup.add(horseClone)
    }
    culturalSigGroup.add(hrGroup)
    const isValley = idx >= 4
    animatedFauna.push({
      group: hrGroup,
      baseX: hr.x,
      baseZ: hr.z,
      baseRotY: hr.rotY,
      route: isValley ? HORSE_VALLEY_ROUTE : HORSE_MEADOW_ROUTE,
      speed: isValley ? 6.0 : 6.4,
      alongOffset: (idx % 4) * 12.0,
      lateralOffset: ((idx % 3) - 1) * 3.0,
      hopHeight: 0.18,
      gaitFreq: 6.2,
      phase: 4.8 + idx * 1.3,
    })
  })

  // 4. HERDS OF DÊ NÚI ĐÁ VÔI NA HANG (`na_hang_mountain_goat.gltf`, 7 nimble karst mountain goats on rocky slopes)
  const goatConfigs: { name: string; x: number; z: number; rotY: number; scale: number }[] = [
    { name: 'NaHangMountainGoat_PacTaKarst1', x: -206.0, z: -242.0, rotY: 0.55, scale: 1.05 },
    { name: 'NaHangMountainGoat_PacTaKarst2', x: -212.0, z: -246.0, rotY: 0.82, scale: 0.96 },
    { name: 'NaHangMountainGoat_PacTaKarst3', x: -201.0, z: -248.0, rotY: 0.35, scale: 0.92 },
    { name: 'NaHangMountainGoat_PacTaKid4', x: -208.0, z: -251.0, rotY: 0.68, scale: 0.75 },
    { name: 'NaHangMountainGoat_VillageHill5', x: 202.0, z: 134.0, rotY: -1.45, scale: 1.02 },
    { name: 'NaHangMountainGoat_VillageHill6', x: 207.0, z: 138.0, rotY: -1.15, scale: 0.94 },
    { name: 'NaHangMountainGoat_VillageHill7', x: 198.0, z: 141.0, rotY: -1.65, scale: 0.86 },
  ]
  goatConfigs.forEach((gt, idx) => {
    const gtGroup = new THREE.Group()
    gtGroup.name = gt.name
    const gy = sampler.getTerrainHeight(gt.x, gt.z)
    gtGroup.position.set(gt.x, gy, gt.z)
    gtGroup.rotation.y = gt.rotY
    gtGroup.scale.setScalar(gt.scale * ANIMAL_SCALE_BOOST)

    if (assets?.models.naHangMountainGoat.children.length) {
      gtGroup.add(assets.models.naHangMountainGoat.clone(true))
    }
    culturalSigGroup.add(gtGroup)
    const isVillageHill = idx >= 4
    animatedFauna.push({
      group: gtGroup,
      baseX: gt.x,
      baseZ: gt.z,
      baseRotY: gt.rotY,
      route: isVillageHill ? GOAT_VILLAGE_HILL_ROUTE : GOAT_PACTA_KARST_ROUTE,
      speed: 4.2,
      alongOffset: (idx % 4) * 9.5,
      lateralOffset: ((idx % 3) - 1) * 2.1,
      hopHeight: 0.26,
      gaitFreq: 5.0,
      phase: 7.5 + idx * 1.15,
    })
  })

  // 5. TROOPS OF VOỌC MŨI HẾCH NA HANG (`tonkin_snub_nosed_monkey.gltf`, 9 primates in 2 social karst troops)
  const monkeyConfigs: { name: string; x: number; z: number; rotY: number; scale: number }[] = [
    { name: 'TonkinSnubNosedMonkey_PacTa1', x: -254.0, z: -224.0, rotY: 0.85, scale: 1.15 },
    { name: 'TonkinSnubNosedMonkey_PacTa2', x: -259.0, z: -228.0, rotY: -0.35, scale: 1.08 },
    { name: 'TonkinSnubNosedMonkey_PacTa3', x: -264.0, z: -234.0, rotY: 0.55, scale: 1.02 },
    { name: 'TonkinSnubNosedMonkey_PacTa4', x: -250.0, z: -229.0, rotY: 1.15, scale: 0.95 },
    { name: 'TonkinSnubNosedMonkey_PacTaInfant5', x: -256.0, z: -232.0, rotY: 0.25, scale: 0.78 },
    { name: 'TonkinSnubNosedMonkey_EastKarst6', x: 231.0, z: 46.0, rotY: -1.25, scale: 1.12 },
    { name: 'TonkinSnubNosedMonkey_EastKarst7', x: 236.0, z: 50.0, rotY: -0.95, scale: 1.04 },
    { name: 'TonkinSnubNosedMonkey_EastKarst8', x: 228.0, z: 52.0, rotY: -1.55, scale: 0.98 },
    { name: 'TonkinSnubNosedMonkey_EastKarst9', x: 234.0, z: 43.0, rotY: -0.75, scale: 0.86 },
  ]
  const animatedMonkeys: {
    group: THREE.Group
    baseX: number
    baseZ: number
    baseY: number
    baseRotY: number
    route: [number, number][]
    speed: number
    alongOffset: number
    lateralOffset: number
    phase: number
  }[] = []
  monkeyConfigs.forEach((mk, idx) => {
    const mkGroup = new THREE.Group()
    mkGroup.name = mk.name
    const my = sampler.getTerrainHeight(mk.x, mk.z)
    mkGroup.position.set(mk.x, my, mk.z)
    mkGroup.rotation.y = mk.rotY
    mkGroup.scale.setScalar(mk.scale * ANIMAL_SCALE_BOOST)

    if (assets?.models.tonkinSnubNosedMonkey.children.length) {
      mkGroup.add(assets.models.tonkinSnubNosedMonkey.clone(true))
    }
    culturalSigGroup.add(mkGroup)
    const isEastKarst = idx >= 5
    animatedMonkeys.push({
      group: mkGroup,
      baseX: mk.x,
      baseZ: mk.z,
      baseY: my,
      baseRotY: mk.rotY,
      route: isEastKarst ? MONKEY_EAST_KARST_ROUTE : MONKEY_PACTA_CLIFF_ROUTE,
      speed: isEastKarst ? 4.5 : 4.6,
      alongOffset: (idx % 5) * 8.2,
      lateralOffset: ((idx % 3) - 1) * 1.9,
      phase: idx * 1.35,
    })
  })

  // 6. BIRDS — PART A: WADING WHITE EGRET COLONIES (`na_hang_white_egret.gltf`, 10 wading egrets in 3 shoreline colonies)
  const egretConfigs: { name: string; x: number; z: number; y: number; rotY: number; scale: number }[] = [
    { name: 'NaHangWhiteEgret_LotusCove1', x: 145.0, z: 57.0, y: RESERVOIR_WATER_Y - 0.14, rotY: 0.65, scale: 1.06 },
    { name: 'NaHangWhiteEgret_LotusCove2', x: 151.0, z: 62.0, y: RESERVOIR_WATER_Y - 0.14, rotY: -0.45, scale: 1.0 },
    { name: 'NaHangWhiteEgret_LotusCove3', x: 156.0, z: 66.0, y: RESERVOIR_WATER_Y - 0.14, rotY: 0.25, scale: 0.96 },
    { name: 'NaHangWhiteEgret_LotusCove4', x: 141.0, z: 61.0, y: RESERVOIR_WATER_Y - 0.14, rotY: 1.05, scale: 0.98 },
    { name: 'NaHangWhiteEgret_MarinaShore5', x: 198.0, z: 38.0, y: RESERVOIR_WATER_Y - 0.12, rotY: -0.95, scale: 1.04 },
    { name: 'NaHangWhiteEgret_MarinaShore6', x: 204.0, z: 41.0, y: RESERVOIR_WATER_Y - 0.12, rotY: -1.25, scale: 0.98 },
    { name: 'NaHangWhiteEgret_MarinaShore7', x: 209.0, z: 36.0, y: RESERVOIR_WATER_Y - 0.12, rotY: -0.65, scale: 1.0 },
    { name: 'NaHangWhiteEgret_SongGam8', x: -136.0, z: 97.0, y: RIVER_WATER_Y - 0.12, rotY: 1.15, scale: 1.04 },
    { name: 'NaHangWhiteEgret_SongGam9', x: -141.0, z: 100.0, y: RIVER_WATER_Y - 0.12, rotY: 0.75, scale: 0.96 },
    { name: 'NaHangWhiteEgret_SongGam10', x: -188.0, z: 126.0, y: RIVER_WATER_Y - 0.12, rotY: 0.95, scale: 1.02 },
  ]
  const animatedEgrets: {
    group: THREE.Group
    baseX: number
    baseZ: number
    baseY: number
    baseRotY: number
    patrolRadiusX: number
    patrolRadiusZ: number
    patrolSpeed: number
    phase: number
  }[] = []
  egretConfigs.forEach((eg, idx) => {
    const egGroup = new THREE.Group()
    egGroup.name = eg.name
    egGroup.position.set(eg.x, eg.y, eg.z)
    egGroup.rotation.y = eg.rotY
    egGroup.scale.setScalar(eg.scale * ANIMAL_SCALE_BOOST)

    if (assets?.models.naHangWhiteEgret.children.length) {
      egGroup.add(assets.models.naHangWhiteEgret.clone(true))
    }
    culturalSigGroup.add(egGroup)
    animatedEgrets.push({
      group: egGroup,
      baseX: eg.x,
      baseZ: eg.z,
      baseY: eg.y,
      baseRotY: eg.rotY,
      patrolRadiusX: 8.5 + (idx % 3) * 2.2,
      patrolRadiusZ: 5.5 + (idx % 2) * 2.0,
      patrolSpeed: 0.38 + (idx % 3) * 0.06,
      phase: idx * 1.15,
    })
  })

  // 7. BIRDS — PART B: PERCHING BIRDS ON ROOFS, RAILINGS, PIER BOLLARDS, KARST ROCKS & WATERWHEELS (14 perched birds)
  //    Uses both `na_hang_forest_bird.gltf` (colorful emerald-blue/orange songbird/kingfisher) and `na_hang_white_egret.gltf`
  const perchedBirdConfigs: {
    name: string
    x: number
    y: number
    z: number
    rotY: number
    scale: number
    species: 'forest_bird' | 'egret'
  }[] = [
    // View 3 (Village & Lakeview Café): Perched on Café terrace railing, pergola beam, Homestay veranda & Carp-Dragon lantern
    {
      name: 'NaHangPerchedBird_CafeTerrace1',
      x: 141.2,
      y: sampler.getTerrainHeight(141.2, 134.2) + 1.18,
      z: 134.2,
      rotY: 0.75,
      scale: 1.25,
      species: 'forest_bird',
    },
    {
      name: 'NaHangPerchedBird_CafePergola2',
      x: 144.8,
      y: sampler.getTerrainHeight(144.8, 131.5) + 3.85,
      z: 131.5,
      rotY: 0.45,
      scale: 1.22,
      species: 'forest_bird',
    },
    {
      name: 'NaHangPerchedBird_StiltVeranda3',
      x: 176.2,
      y: sampler.getTerrainHeight(176.2, 110.2) + 1.65,
      z: 110.2,
      rotY: -0.85,
      scale: 1.25,
      species: 'forest_bird',
    },
    {
      name: 'NaHangPerchedBird_CarpDragon4',
      x: 161.2,
      y: sampler.getTerrainHeight(161.2, 127.2) + 2.65,
      z: 127.2,
      rotY: -0.35,
      scale: 1.28,
      species: 'forest_bird',
    },
    // View 5 (Marina & Cove): Perched on Bến Thuyền Pier posts/railings & Cây Còn plaza shrine
    {
      name: 'NaHangPerchedBird_PierPost5',
      x: 172.4,
      y: RESERVOIR_WATER_Y + 4.35,
      z: 50.2,
      rotY: -0.75,
      scale: 0.95,
      species: 'egret',
    },
    {
      name: 'NaHangPerchedBird_PierPost6',
      x: 165.8,
      y: RESERVOIR_WATER_Y + 4.35,
      z: 42.4,
      rotY: 0.65,
      scale: 1.25,
      species: 'forest_bird',
    },
    {
      name: 'NaHangPerchedBird_PierRail7',
      x: 179.2,
      y: RESERVOIR_WATER_Y + 2.95,
      z: 58.6,
      rotY: -1.15,
      scale: 0.92,
      species: 'egret',
    },
    {
      name: 'NaHangPerchedBird_CayCon8',
      x: 204.2,
      y: sampler.getTerrainHeight(204.2, 68.4) + 1.45,
      z: 68.4,
      rotY: -0.95,
      scale: 1.25,
      species: 'forest_bird',
    },
    // View 4 (Đền Pác Tạ & Karst Sanctuary): Perched on Tam Quan gate eave & mossy karst boulder
    {
      name: 'NaHangPerchedBird_PacTaGate9',
      x: -225.2,
      y: sampler.getTerrainHeight(-228.0, -222.0) + 5.75,
      z: -219.2,
      rotY: 0.78,
      scale: 1.28,
      species: 'forest_bird',
    },
    {
      name: 'NaHangPerchedBird_PacTaBoulder10',
      x: -252.0,
      y: sampler.getTerrainHeight(-252.0, -222.0) + 0.45,
      z: -222.0,
      rotY: 0.55,
      scale: 0.98,
      species: 'egret',
    },
    // View 6 (Sông Gâm Valley): Perched on Cọn nước bamboo aqueduct frames & Cầu Sông Gâm bridge pylon
    {
      name: 'NaHangPerchedBird_Waterwheel11',
      x: -144.5,
      y: RIVER_WATER_Y + 8.85,
      z: 112.5,
      rotY: 0.95,
      scale: 0.96,
      species: 'egret',
    },
    {
      name: 'NaHangPerchedBird_Waterwheel12',
      x: -159.5,
      y: RIVER_WATER_Y + 8.25,
      z: 118.2,
      rotY: 0.65,
      scale: 1.26,
      species: 'forest_bird',
    },
    {
      name: 'NaHangPerchedBird_BridgePylon13',
      x: -184.5,
      y: RIVER_WATER_Y + 10.4,
      z: 124.2,
      rotY: 0.85,
      scale: 0.96,
      species: 'egret',
    },
    {
      name: 'NaHangPerchedBird_RiverBoulder14',
      x: -148.0,
      y: sampler.getTerrainHeight(-148.0, 108.0) + 0.35,
      z: 108.0,
      rotY: 1.15,
      scale: 1.24,
      species: 'forest_bird',
    },
  ]

  const animatedPerchedBirds: {
    group: THREE.Group
    baseX: number
    baseY: number
    baseZ: number
    baseRotY: number
    phase: number
    leftWings: THREE.Object3D[]
    rightWings: THREE.Object3D[]
  }[] = []

  perchedBirdConfigs.forEach((pb, idx) => {
    const pbGroup = new THREE.Group()
    pbGroup.name = pb.name
    pbGroup.position.set(pb.x, pb.y, pb.z)
    pbGroup.rotation.y = pb.rotY
    pbGroup.scale.setScalar(pb.scale * ANIMAL_SCALE_BOOST)

    const srcModel =
      pb.species === 'egret' ? assets?.models.naHangWhiteEgret : assets?.models.naHangForestBird
    let wings = { leftWings: [] as THREE.Object3D[], rightWings: [] as THREE.Object3D[] }
    if (srcModel && srcModel.children.length > 0) {
      const birdClone = srcModel.clone(true)
      wings = extractBirdWingMeshes(birdClone)
      pbGroup.add(birdClone)
    }
    culturalSigGroup.add(pbGroup)
    animatedPerchedBirds.push({
      group: pbGroup,
      baseX: pb.x,
      baseY: pb.y,
      baseZ: pb.z,
      baseRotY: pb.rotY,
      phase: idx * 0.95,
      leftWings: wings.leftWings,
      rightWings: wings.rightWings,
    })
  })

  // 8. BIRDS — PART C: 4 FLYING BIRD FLOCKS (23 flying birds with outspread flapping wings & wide 3D regional flight paths)
  interface FlyingBirdInstance {
    wrap: THREE.Group
    baseY: number
    leftWings: THREE.Object3D[]
    rightWings: THREE.Object3D[]
    phase: number
  }
  interface FlyingFlockInstance {
    group: THREE.Group
    centerX: number
    centerY: number
    centerZ: number
    radiusX: number
    radiusZ: number
    speed: number
    phase: number
    figureEight: boolean
    birds: FlyingBirdInstance[]
  }
  const animatedFlyingFlocks: FlyingFlockInstance[] = []

  const flockDefinitions: {
    name: string
    centerX: number
    centerY: number
    centerZ: number
    radiusX: number
    radiusZ: number
    speed: number
    phase: number
    figureEight: boolean
    species: 'flying_egret' | 'forest_bird'
    birdScale: number
    offsets: [number, number, number][]
  }[] = [
    // Flock 1: High V-Formation of 7 White Egrets soaring widely above Hồ thủy điện Na Hang (View 1 & 2)
    {
      name: 'NaHangSoaringEgretFlock',
      centerX: 115.0,
      centerY: RESERVOIR_WATER_Y + 24.0,
      centerZ: -45.0,
      radiusX: 58.0,
      radiusZ: 46.0,
      speed: 0.48,
      phase: 0.0,
      figureEight: false,
      species: 'flying_egret',
      birdScale: 1.15,
      offsets: [
        [0.0, 0.0, 0.0],
        [-2.8, 0.35, -2.5],
        [2.8, 0.35, -2.5],
        [-5.5, 0.7, -5.0],
        [5.5, 0.7, -5.0],
        [-8.2, 1.05, -7.5],
        [8.2, 1.05, -7.5],
      ],
    },
    // Flock 2: Low-gliding Flock of 6 White Egrets skimming across Bến Thuyền Marina Cove & Lotus Lagoon (View 5)
    {
      name: 'NaHangFlyingEgretFlock_Marina',
      centerX: 162.0,
      centerY: RESERVOIR_WATER_Y + 8.8,
      centerZ: 46.0,
      radiusX: 42.0,
      radiusZ: 28.0,
      speed: 0.56,
      phase: 1.4,
      figureEight: true,
      species: 'flying_egret',
      birdScale: 1.08,
      offsets: [
        [0.0, 0.0, 0.0],
        [-2.4, 0.3, -2.1],
        [2.4, 0.3, -2.1],
        [-4.8, 0.6, -4.2],
        [4.8, 0.6, -4.2],
        [0.0, 0.45, -3.6],
      ],
    },
    // Flock 3: Wheeling Flock of 5 Colorful Forest Songbirds above Bản Tày Homestay & Lakeview Café (View 3)
    {
      name: 'NaHangFlyingSongbirdFlock_Village',
      centerX: 158.0,
      centerY: 48.2,
      centerZ: 124.0,
      radiusX: 34.0,
      radiusZ: 24.0,
      speed: 0.68,
      phase: 2.6,
      figureEight: true,
      species: 'forest_bird',
      birdScale: 1.35,
      offsets: [
        [0.0, 0.0, 0.0],
        [-1.8, 0.25, -1.6],
        [1.8, 0.25, -1.6],
        [-3.4, 0.5, -3.1],
        [3.4, 0.5, -3.1],
      ],
    },
    // Flock 4: River Canyon Flock of 5 White Egrets flying along Sông Gâm past Cầu Sông Gâm & Cọn nước (View 6)
    {
      name: 'NaHangFlyingBirdFlock_SongGam',
      centerX: -168.0,
      centerY: RIVER_WATER_Y + 9.6,
      centerZ: 112.0,
      radiusX: 48.0,
      radiusZ: 26.0,
      speed: 0.58,
      phase: 3.9,
      figureEight: false,
      species: 'flying_egret',
      birdScale: 1.06,
      offsets: [
        [0.0, 0.0, 0.0],
        [-2.5, 0.3, -2.2],
        [2.5, 0.3, -2.2],
        [-5.0, 0.6, -4.4],
        [5.0, 0.6, -4.4],
      ],
    },
  ]

  for (const fDef of flockDefinitions) {
    const flockGroup = new THREE.Group()
    flockGroup.name = fDef.name
    flockGroup.position.set(fDef.centerX, fDef.centerY, fDef.centerZ)
    const birds: FlyingBirdInstance[] = []

    fDef.offsets.forEach(([vx, vy, vz], bIdx) => {
      const birdWrap = new THREE.Group()
      birdWrap.position.set(vx, vy, vz)
      birdWrap.scale.setScalar(fDef.birdScale * ANIMAL_SCALE_BOOST)

      const srcModel =
        fDef.species === 'flying_egret'
          ? assets?.models.naHangFlyingEgret
          : assets?.models.naHangForestBird
      let wings = { leftWings: [] as THREE.Object3D[], rightWings: [] as THREE.Object3D[] }
      if (srcModel && srcModel.children.length > 0) {
        const birdClone = srcModel.clone(true)
        if (fDef.species === 'forest_bird') {
          birdClone.rotation.x = 0.38
        }
        wings = extractBirdWingMeshes(birdClone)
        birdWrap.add(birdClone)
      }
      flockGroup.add(birdWrap)
      birds.push({
        wrap: birdWrap,
        baseY: vy,
        leftWings: wings.leftWings,
        rightWings: wings.rightWings,
        phase: bIdx * 0.85,
      })
    })

    culturalSigGroup.add(flockGroup)
    animatedFlyingFlocks.push({
      group: flockGroup,
      centerX: fDef.centerX,
      centerY: fDef.centerY,
      centerZ: fDef.centerZ,
      radiusX: fDef.radiusX,
      radiusZ: fDef.radiusZ,
      speed: fDef.speed,
      phase: fDef.phase,
      figureEight: fDef.figureEight,
      birds,
    })
  }

  // 9. SWIMMING WATERFOWL DUCK FLOCKS (`na_hang_lake_duck.gltf`, 3 V-formation paddling flocks = 19 ducks)
  const duckFlockConfigs: {
    name: string
    centerX: number
    centerZ: number
    waterY: number
    radius: number
    speed: number
    phase: number
    count: number
  }[] = [
    { name: 'NaHangDuckFlock_MarinaCove1', centerX: 164.0, centerZ: 40.0, waterY: RESERVOIR_WATER_Y + 0.02, radius: 16.5, speed: 0.48, phase: 0.0, count: 7 },
    { name: 'NaHangDuckFlock_LotusLagoon2', centerX: 138.0, centerZ: 48.0, waterY: RESERVOIR_WATER_Y + 0.02, radius: 14.5, speed: 0.46, phase: 2.1, count: 6 },
    { name: 'NaHangDuckFlock_SongGam3', centerX: -150.0, centerZ: 96.0, waterY: RIVER_WATER_Y + 0.02, radius: 18.0, speed: 0.54, phase: 4.2, count: 6 },
  ]
  const animatedDuckFlocks: {
    group: THREE.Group
    ducks: THREE.Group[]
    centerX: number
    centerZ: number
    waterY: number
    radius: number
    speed: number
    phase: number
  }[] = []

  for (const df of duckFlockConfigs) {
    const dfGroup = new THREE.Group()
    dfGroup.name = df.name
    dfGroup.position.set(df.centerX, df.waterY, df.centerZ)
    const ducks: THREE.Group[] = []

    for (let dIdx = 0; dIdx < df.count; dIdx++) {
      const duckWrap = new THREE.Group()
      const row = Math.ceil(dIdx / 2)
      const side = dIdx === 0 ? 0 : dIdx % 2 === 1 ? -1 : 1
      duckWrap.position.set(side * row * 0.95, 0, -row * 1.15)
      duckWrap.scale.setScalar((dIdx === 0 ? 1.08 : 0.92) * ANIMAL_SCALE_BOOST)
      if (assets?.models.naHangLakeDuck.children.length) {
        duckWrap.add(assets.models.naHangLakeDuck.clone(true))
      }
      dfGroup.add(duckWrap)
      ducks.push(duckWrap)
    }
    culturalSigGroup.add(dfGroup)
    animatedDuckFlocks.push({
      group: dfGroup,
      ducks,
      centerX: df.centerX,
      centerZ: df.centerZ,
      waterY: df.centerZ > 80 ? RIVER_WATER_Y + 0.02 : df.waterY,
      radius: df.radius,
      speed: df.speed,
      phase: df.phase,
    })
  }

  // 10. MULTI-RING SCHOOLS OF CÁ CHIÊN, CÁ LĂNG & CÁ BỖNG (`song_gam_golden_carp.gltf`, 8 dense schools = 48 fish)
  const fishSchoolConfigs: { name: string; x: number; z: number; y: number; radius: number; speed: number; phase: number }[] = [
    { name: 'SongGamGoldenCarpSchool_Pier1', x: 168.0, z: 46.0, y: RESERVOIR_WATER_Y - 0.22, radius: 9.2, speed: 0.78, phase: 0.0 },
    { name: 'SongGamGoldenCarpSchool_Pier2', x: 154.0, z: 32.0, y: RESERVOIR_WATER_Y - 0.22, radius: 10.5, speed: 0.72, phase: 1.2 },
    { name: 'SongGamGoldenCarpSchool_Marina3', x: 176.0, z: 40.0, y: RESERVOIR_WATER_Y - 0.22, radius: 8.5, speed: 0.84, phase: 2.4 },
    { name: 'SongGamGoldenCarpSchool_CayCon4', x: 188.0, z: 52.0, y: RESERVOIR_WATER_Y - 0.22, radius: 8.8, speed: 0.76, phase: 3.1 },
    { name: 'SongGamGoldenCarpSchool_Lotus5', x: 144.0, z: 52.0, y: RESERVOIR_WATER_Y - 0.22, radius: 9.0, speed: 0.75, phase: 4.0 },
    { name: 'SongGamGoldenCarpSchool_Tailrace6', x: -82.0, z: 58.0, y: RIVER_WATER_Y - 0.22, radius: 9.8, speed: 0.88, phase: 4.8 },
    { name: 'SongGamGoldenCarpSchool_River7', x: -148.0, z: 96.0, y: RIVER_WATER_Y - 0.22, radius: 10.2, speed: 0.86, phase: 5.5 },
    { name: 'SongGamGoldenCarpSchool_Bridge8', x: -182.0, z: 114.0, y: RIVER_WATER_Y - 0.22, radius: 9.5, speed: 0.82, phase: 6.2 },
  ]
  const animatedFishSchools: {
    group: THREE.Group
    centerX: number
    centerZ: number
    baseY: number
    radius: number
    speed: number
    phase: number
  }[] = []
  fishSchoolConfigs.forEach((fs) => {
    const fsGroup = new THREE.Group()
    fsGroup.name = fs.name
    fsGroup.position.set(fs.x, fs.y, fs.z)
    fsGroup.scale.setScalar(1.05 * ANIMAL_SCALE_BOOST)

    if (assets?.models.songGamGoldenCarp.children.length) {
      // Primary 3-fish shoal + secondary trailing 3-fish shoal = 6 fish per school
      fsGroup.add(assets.models.songGamGoldenCarp.clone(true))
      const subShoal = assets.models.songGamGoldenCarp.clone(true)
      subShoal.position.set(0.45, -0.05, -0.65)
      subShoal.rotation.y = 0.22
      subShoal.scale.setScalar(0.88)
      fsGroup.add(subShoal)
    }
    culturalSigGroup.add(fsGroup)
    animatedFishSchools.push({
      group: fsGroup,
      centerX: fs.x,
      centerZ: fs.z,
      baseY: fs.y,
      radius: fs.radius,
      speed: fs.speed,
      phase: fs.phase,
    })
  })

  // 11. FLUTTERING BUTTERFLY & DRAGONFLY SWARMS (`NaHangButterflySwarm_*`, 5 swarms = 30 insects)
  const butterflyColors = ['#38bdf8', '#fbbf24', '#f43f5e', '#a855f7', '#34d399']
  const swarmConfigs: { name: string; x: number; z: number; heightOffset: number }[] = [
    { name: 'NaHangButterflySwarm_Cafe1', x: 136.5, z: 132.5, heightOffset: 1.8 },
    { name: 'NaHangButterflySwarm_Promenade2', x: 160.5, z: 126.5, heightOffset: 2.1 },
    { name: 'NaHangButterflySwarm_LotusCove3', x: 148.0, z: 60.0, heightOffset: 1.4 },
    { name: 'NaHangButterflySwarm_PacTa4', x: -234.0, z: -222.0, heightOffset: 1.9 },
    { name: 'NaHangButterflySwarm_SongGam5', x: -168.0, z: 132.0, heightOffset: 1.7 },
  ]
  const animatedSwarms: {
    group: THREE.Group
    baseX: number
    baseZ: number
    insects: { wrap: THREE.Group; leftWing: THREE.Mesh; rightWing: THREE.Mesh; phase: number; radius: number }[]
    baseY: number
    phase: number
  }[] = []
  const wingGeo = new THREE.BoxGeometry(0.14 * ANIMAL_SCALE_BOOST, 0.015, 0.18 * ANIMAL_SCALE_BOOST)

  swarmConfigs.forEach((sw, sIdx) => {
    const swGroup = new THREE.Group()
    swGroup.name = sw.name
    const baseGroundY =
      sampler.getWaterHeight(sw.x, sw.z) ?? sampler.getTerrainHeight(sw.x, sw.z)
    const baseY = baseGroundY + sw.heightOffset
    swGroup.position.set(sw.x, baseY, sw.z)

    const insects: { wrap: THREE.Group; leftWing: THREE.Mesh; rightWing: THREE.Mesh; phase: number; radius: number }[] = []
    for (let b = 0; b < 6; b++) {
      const bWrap = new THREE.Group()
      const wMat = new THREE.MeshStandardMaterial({
        color: butterflyColors[(sIdx + b) % butterflyColors.length],
        emissive: butterflyColors[(sIdx + b) % butterflyColors.length],
        emissiveIntensity: 0.35,
        roughness: 0.4,
      })
      const lw = new THREE.Mesh(wingGeo, wMat)
      lw.position.x = -0.07 * ANIMAL_SCALE_BOOST
      const rw = new THREE.Mesh(wingGeo, wMat)
      rw.position.x = 0.07 * ANIMAL_SCALE_BOOST
      bWrap.add(lw, rw)
      swGroup.add(bWrap)
      insects.push({
        wrap: bWrap,
        leftWing: lw,
        rightWing: rw,
        phase: b * 1.05,
        radius: 2.2 + (b % 3) * 1.15,
      })
    }
    culturalSigGroup.add(swGroup)
    animatedSwarms.push({ group: swGroup, baseX: sw.x, baseZ: sw.z, insects, baseY, phase: sIdx * 1.4 })
  })

  group.add(culturalSigGroup)

  // Perform an initial animation tick at t=1.2s so static screenshots show natural rising smoke curves & dynamic animal poses
  const updateAnimations = (
    elapsedSec: number,
    windMultiplier = 1.0,
    nightFactor = 0.0,
    cameraPosition?: THREE.Vector3,
  ) => {
    lanternGlowMat.emissiveIntensity = 0.8 + nightFactor * 2.4
    for (const sp of smokePuffs) {
      const cycle = ((elapsedSec * sp.speed + sp.phase) % sp.maxRise) / sp.maxRise
      sp.mesh.position.x =
        sp.origin.x +
        Math.sin(cycle * Math.PI * 2 + sp.phase) * 0.65 +
        cycle * 1.4 * windMultiplier
      sp.mesh.position.y = sp.origin.y + cycle * sp.maxRise
      sp.mesh.position.z =
        sp.origin.z + Math.cos(cycle * Math.PI * 1.5 + sp.phase) * 0.45 * windMultiplier
      const s = 0.65 + Math.sin(cycle * Math.PI) * 0.85
      sp.mesh.scale.set(s, s, s)
    }
    const windClamp = Math.min(2.6, Math.max(0.7, windMultiplier))
    for (const ban of banners) {
      ban.mesh.rotation.y = Math.sin(elapsedSec * 2.8 * windClamp + ban.phase) * 0.24 * windClamp
      ban.mesh.rotation.z =
        ban.baseRotZ + Math.cos(elapsedSec * 2.2 * windClamp + ban.phase) * 0.09 * windClamp
    }
    // Animate Thành Tuyên Carp-Dragon Pearl, Head & Fan Tail
    dragonPearl.position.y = 3.05 + Math.sin(elapsedSec * 3.2) * 0.18
    headGroup.rotation.x = Math.sin(elapsedSec * 2.1) * 0.06
    carpTailLobes.forEach((lobe, idx) => {
      lobe.rotation.y = Math.sin(elapsedSec * 3.4 + idx * 0.6) * 0.18
    })

    // 1. Animate Herds (Water Buffaloes, Spotted Deer, Highland Horses & Karst Mountain Goats) along habitat loops
    for (const f of animatedFauna) {
      const dist = elapsedSec * f.speed + f.alongOffset
      const { x: fx, z: fz, rotY } = sampleHabitatRoute(f.route, dist, f.lateralOffset)
      const strideHop = Math.abs(Math.sin(elapsedSec * f.gaitFreq + f.phase)) * f.hopHeight
      f.group.position.set(fx, sampler.getTerrainHeight(fx, fz) + strideHop, fz)
      f.group.rotation.y = rotY + Math.sin(elapsedSec * 1.4 + f.phase) * 0.08
      f.group.rotation.x = Math.sin(elapsedSec * f.gaitFreq + f.phase) * 0.07
    }

    // 2. Animate Troops of Voọc Mũi Hếch Na Hang along Karst Cliff & Canopy circuits with acrobatic leaps
    for (const mk of animatedMonkeys) {
      const dist = elapsedSec * mk.speed + mk.alongOffset
      const { x: mx, z: mz, rotY } = sampleHabitatRoute(mk.route, dist, mk.lateralOffset)
      const leap = Math.abs(Math.sin(elapsedSec * 4.8 + mk.phase)) * 0.42
      mk.group.position.set(mx, sampler.getTerrainHeight(mx, mz) + leap, mz)
      mk.group.rotation.y = rotY + Math.sin(elapsedSec * 2.2 + mk.phase) * 0.14
      mk.group.rotation.z = Math.cos(elapsedSec * 3.1 + mk.phase) * 0.06
    }

    // 3. Animate Wading White Lake Egret Colonies along shallow shoreline foraging ovals
    for (const eg of animatedEgrets) {
      const ang = elapsedSec * eg.patrolSpeed + eg.phase
      const nextAng = ang + 0.08
      const ex = eg.baseX + Math.sin(ang) * eg.patrolRadiusX - Math.sin(eg.phase) * eg.patrolRadiusX
      const ez = eg.baseZ + Math.cos(ang) * eg.patrolRadiusZ - Math.cos(eg.phase) * eg.patrolRadiusZ
      const nx = eg.baseX + Math.sin(nextAng) * eg.patrolRadiusX - Math.sin(eg.phase) * eg.patrolRadiusX
      const nz = eg.baseZ + Math.cos(nextAng) * eg.patrolRadiusZ - Math.cos(eg.phase) * eg.patrolRadiusZ
      const wadeBob = Math.abs(Math.sin(elapsedSec * 3.6 + eg.phase)) * 0.08
      eg.group.position.set(ex, eg.baseY + wadeBob, ez)
      eg.group.rotation.y = Math.atan2(nx - ex, nz - ez)
      eg.group.rotation.x = Math.sin(elapsedSec * 2.4 + eg.phase) * 0.14
    }

    // 4. Animate Perching Birds (perched scanning + periodic perch-to-perch short flight shuttle arcs)
    for (const pb of animatedPerchedBirds) {
      const cycle = (elapsedSec * 0.35 + pb.phase) % (Math.PI * 2)
      // Flight shuttle window when sin(cycle) > 0.35 (active flight arc out and back to perch)
      const flightWave = Math.max(0, (Math.sin(cycle) - 0.35) / 0.65)
      const shuttleDist = Math.sin(flightWave * Math.PI) * 9.5
      const shuttleLift = Math.sin(flightWave * Math.PI) * 2.4
      const dirX = Math.sin(pb.baseRotY)
      const dirZ = Math.cos(pb.baseRotY)
      pb.group.position.set(
        pb.baseX + dirX * shuttleDist,
        pb.baseY + shuttleLift,
        pb.baseZ + dirZ * shuttleDist,
      )
      pb.group.rotation.y =
        pb.baseRotY +
        (flightWave > 0.02
          ? Math.cos(flightWave * Math.PI) * 0.45
          : Math.sin(elapsedSec * 1.9 + pb.phase) * 0.32)
      pb.group.rotation.x =
        flightWave > 0.02 ? 0.18 : Math.cos(elapsedSec * 3.4 + pb.phase) * 0.09
      const flutter =
        flightWave > 0.02
          ? Math.sin(elapsedSec * 18.0 + pb.phase) * 0.56
          : Math.sin(elapsedSec * 2.5 + pb.phase) * 0.06
      for (const lw of pb.leftWings) lw.rotation.z = flutter
      for (const rw of pb.rightWings) rw.rotation.z = -flutter
    }

    // 5. Animate 4 Flying Bird Flocks (wide 3D elliptical/figure-8 regional flight paths, banking roll & wing-flapping)
    for (const fl of animatedFlyingFlocks) {
      const t = elapsedSec * fl.speed + fl.phase
      const nextT = t + 0.05
      const curX = fl.centerX + Math.cos(t) * fl.radiusX
      const curZ = fl.centerZ + (fl.figureEight ? Math.sin(t * 2.0) * fl.radiusZ : Math.sin(t) * fl.radiusZ)
      const nextX = fl.centerX + Math.cos(nextT) * fl.radiusX
      const nextZ = fl.centerZ + (fl.figureEight ? Math.sin(nextT * 2.0) * fl.radiusZ : Math.sin(nextT) * fl.radiusZ)

      fl.group.position.set(
        curX,
        fl.centerY + Math.sin(elapsedSec * 1.4 + fl.phase) * 2.2,
        curZ,
      )
      fl.group.rotation.y = Math.atan2(nextX - curX, nextZ - curZ)
      fl.group.rotation.z = Math.sin(t) * 0.18

      for (const b of fl.birds) {
        const flap = Math.sin(elapsedSec * 10.5 + b.phase) * 0.46
        b.wrap.position.y = b.baseY + Math.cos(elapsedSec * 10.5 + b.phase) * 0.15
        for (const lw of b.leftWings) lw.rotation.z = flap
        for (const rw of b.rightWings) rw.rotation.z = -flap
      }
    }

    // 6. Animate Swimming Waterfowl Duck Flocks (wide V-formation cove/river cruising loops & wave bobbing)
    for (const df of animatedDuckFlocks) {
      const ang = elapsedSec * df.speed + df.phase
      const nextAng = ang + 0.05
      const dx = df.centerX + Math.cos(ang) * df.radius
      const dz = df.centerZ + Math.sin(ang) * (df.radius * 0.72)
      const nx = df.centerX + Math.cos(nextAng) * df.radius
      const nz = df.centerZ + Math.sin(nextAng) * (df.radius * 0.72)
      df.group.position.set(dx, df.waterY + Math.sin(elapsedSec * 2.4 + df.phase) * 0.03, dz)
      df.group.rotation.y = Math.atan2(nx - dx, nz - dz)
      df.ducks.forEach((dWrap, dIdx) => {
        dWrap.rotation.z = Math.sin(elapsedSec * 4.5 + dIdx * 0.8) * 0.05
        dWrap.rotation.x = Math.cos(elapsedSec * 3.8 + dIdx * 0.6) * 0.04
      })
    }

    // 7. Animate Multi-Ring Schools of Cá Lăng, Cá Chiên & Cá Bỗng (with Phase 2.10 distance LOD culling > 340m)
    for (const fs of animatedFishSchools) {
      if (cameraPosition) {
        const dx = cameraPosition.x - fs.centerX
        const dz = cameraPosition.z - fs.centerZ
        const distSq = dx * dx + dz * dz
        fs.group.visible = distSq <= 360 * 360
        if (!fs.group.visible) continue
      }
      const ang = elapsedSec * fs.speed + fs.phase
      const nextAng = ang + 0.06
      const fx = fs.centerX + Math.cos(ang) * fs.radius
      const fz = fs.centerZ + Math.sin(ang) * (fs.radius * 0.78)
      const nx = fs.centerX + Math.cos(nextAng) * fs.radius
      const nz = fs.centerZ + Math.sin(nextAng) * (fs.radius * 0.78)
      fs.group.position.set(
        fx,
        fs.baseY + Math.sin(elapsedSec * 2.8 + fs.phase) * 0.04,
        fz,
      )
      fs.group.rotation.y = Math.atan2(nx - fx, nz - fz) + Math.sin(elapsedSec * 6.5 + fs.phase) * 0.11
    }

    // 8. Animate Fluttering Butterfly & Dragonfly Swarms (with Phase 2.10 distance LOD culling > 320m)
    for (const sw of animatedSwarms) {
      if (cameraPosition) {
        const dx = cameraPosition.x - sw.baseX
        const dz = cameraPosition.z - sw.baseZ
        const distSq = dx * dx + dz * dz
        sw.group.visible = distSq <= 320 * 320
        if (!sw.group.visible) continue
      }
      const swarmAng = elapsedSec * 0.42 + sw.phase
      sw.group.position.x = sw.baseX + Math.cos(swarmAng) * 5.8
      sw.group.position.z = sw.baseZ + Math.sin(swarmAng * 2.0) * 4.2
      for (const ins of sw.insects) {
        const a = elapsedSec * 1.8 + ins.phase + sw.phase
        ins.wrap.position.set(
          Math.cos(a) * ins.radius,
          Math.sin(elapsedSec * 3.6 + ins.phase) * 0.55,
          Math.sin(a * 2.0) * ins.radius * 0.8,
        )
        ins.wrap.rotation.y = -a
        const wFlap = Math.sin(elapsedSec * 16.0 + ins.phase) * 0.65
        ins.leftWing.rotation.z = wFlap
        ins.rightWing.rotation.z = -wFlap
      }
    }
  }
  updateAnimations(1.2)

  return {
    group,
    landmarks,
    buildingHandle: {
      update: updateAnimations,
    },
  }
}
