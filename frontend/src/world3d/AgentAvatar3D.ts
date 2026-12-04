import * as THREE from 'three'
import blueprintData from './data/na_hang_blueprint.json'
import type { NaHangHeightSampler } from './TerrainAndMountains'

export type ActivityState3D =
  | 'sleeping'
  | 'routine'
  | 'commuting'
  | 'exploring'
  | 'socializing'
  | 'reacting'

export type HeightClass3D = 'short' | 'average' | 'tall'
export type BuildType3D = 'skinny' | 'slender' | 'athletic' | 'stocky' | 'plump'
export type HairLength3D = 'short' | 'medium' | 'long'
export type HairStyle3D =
  | 'long_twin_braids'
  | 'wavy_bob'
  | 'high_bun_with_tendrils'
  | 'short_side_part'
  | 'cropped_captain_with_mustache'
  | 'elder_topknot_and_long_beard'
  | 'ponytail_with_headband'

export type HatType3D =
  | 'tay_indigo_headscarf'
  | 'engineer_hard_hat'
  | 'artist_beret'
  | 'captain_non_la'
  | 'traditional_khan_xep'
  | 'baker_kerchief'
  | 'red_dao_headdress'
  | 'tay_bamboo_hat'

export type ClothingStyle3D =
  | 'tay_indigo_tunic'
  | 'hydro_engineer_vest'
  | 'barista_apron_blouse'
  | 'boat_captain_vest'
  | 'temple_ao_dai_robe'
  | 'baker_bib_apron'
  | 'red_dao_embroidered'
  | 'tay_brocade_musician'

/**
 * Phase 2.7 Character Design Specification:
 * Theme-coherent Studio Ghibli / Nintendo + Nà Hang Highland visual & physical traits
 * distinguishing every character by height (tall/average/short), body build (skinny/slender/athletic/plump/stocky),
 * skin tone, hair color, hair length & style, custom 3D hat, multi-layered ethnic/occupational clothes,
 * and held/worn 3D props.
 */
export interface PersonaAppearance3D {
  height_m: number
  height_class: HeightClass3D
  height_scale: number
  build_type: BuildType3D
  width_scale: number
  skin_tone: string
  skin_label: string
  hair_color: string
  hair_color_label: string
  hair_length: HairLength3D
  hair_style: HairStyle3D
  hat_type: HatType3D
  hat_color: string
  hat_label: string
  clothing_style: ClothingStyle3D
  primary_cloth_color: string
  secondary_cloth_color: string
  pants_color: string
  shoe_color: string
  outfit_label: string
  held_prop_label: string
  has_glasses?: boolean
  initial_spawn_xz: [number, number]
  initial_facing_yaw: number
}

export interface Waypoint3D {
  x: number
  y: number
  z: number
  landmark_id?: string | null
  road_id?: string | null
}

export interface DialogueTurn3D {
  speaker_id: string
  speaker_name: string
  listener_id: string
  listener_name: string
  utterance: string
  emotion?: string
}

export interface PersonaIdentity3D {
  persona_id: string
  name: string
  age: number
  occupation: string
  traits: string[]
  backstory: string
  home_landmark_id: string
  workplace_landmark_id: string
  daily_goals: string[]
  avatar_color: string
  appearance?: PersonaAppearance3D
}

export interface PersonaState3D {
  identity: PersonaIdentity3D
  current_x: number
  current_y: number
  current_z: number
  current_landmark_id: string
  current_landmark_name: string
  activity_state: ActivityState3D
  current_action: string
  current_emoji: string
  target_landmark_id?: string | null
  waypoints_3d: Waypoint3D[]
  retrieval_cadence_s: number
  retrieval_count: number
  recent_memories: string[]
  active_dialogue: DialogueTurn3D[]
}

export interface WorldSyncFrame3D {
  frame_id: number
  sim_time: string
  map_refresh_interval_s: number
  seconds_until_map_refresh: number
  time_scale: number
  global_sync_count: number
  last_global_sync_triggered: boolean
  personas: PersonaState3D[]
}

const CADENCE_BY_STATE: Record<ActivityState3D, number> = {
  sleeping: 900,
  routine: 300,
  commuting: 150,
  exploring: 120,
  socializing: 60,
  reacting: 30,
}

const STATE_RING_COLORS: Record<ActivityState3D, number> = {
  sleeping: 0x64748b,
  routine: 0x34d399,
  commuting: 0x38bdf8,
  exploring: 0xfbbf24,
  socializing: 0xf472b6,
  reacting: 0xfb7185,
}

interface LandmarkMeta {
  id: string
  name: string
  x: number
  z: number
  access_road_xz: [number, number]
}

const LANDMARKS: LandmarkMeta[] = blueprintData.openstreetmap.buildings.map((b) => ({
  id: b.id,
  name: b.name,
  x: b.x,
  z: b.z,
  access_road_xz: (b.access_road_xz ?? [b.x, b.z]) as [number, number],
}))

function findLandmark(id: string): LandmarkMeta {
  return LANDMARKS.find((l) => l.id === id) ?? LANDMARKS[0]
}

interface RoadGraphNode {
  x: number
  z: number
  roadId: string
  neighbors: number[]
}

const ROAD_GRAPH: RoadGraphNode[] = (() => {
  const nodes: RoadGraphNode[] = []
  const findOrAdd = (x: number, z: number, roadId: string): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i].x - x, nodes[i].z - z) < 3.5) return i
    }
    nodes.push({ x, z, roadId, neighbors: [] })
    return nodes.length - 1
  }
  const addEdge = (a: number, b: number) => {
    if (a === b) return
    if (!nodes[a].neighbors.includes(b)) nodes[a].neighbors.push(b)
    if (!nodes[b].neighbors.includes(a)) nodes[b].neighbors.push(a)
  }

  for (const r of blueprintData.openstreetmap.roads) {
    const pts = r.points_xz
    for (let i = 0; i < pts.length; i++) {
      const idx = findOrAdd(pts[i][0], pts[i][1], r.id)
      if (i > 0) {
        const prevIdx = findOrAdd(pts[i - 1][0], pts[i - 1][1], r.id)
        addEdge(prevIdx, idx)
      }
    }
  }
  // Connect each building's access_road_xz to its two nearest road graph nodes
  const baseCount = nodes.length
  for (const lm of LANDMARKS) {
    const [ax, az] = lm.access_road_xz
    const aIdx = findOrAdd(ax, az, `driveway_${lm.id}`)
    const dists = Array.from({ length: baseCount }, (_, idx) => ({
      idx,
      d: Math.hypot(nodes[idx].x - ax, nodes[idx].z - az),
    })).sort((u, v) => u.d - v.d)
    for (const item of dists.slice(0, 2)) {
      addEdge(aIdx, item.idx)
    }
  }
  return nodes
})()

function buildRoadWaypoints(
  sampler: NaHangHeightSampler,
  startX: number,
  startZ: number,
  targetLandmarkId: string,
): Waypoint3D[] {
  const target = findLandmark(targetLandmarkId)
  const [ax, az] = target.access_road_xz

  let startNode = 0
  let endNode = 0
  let bestStartD = Infinity
  let bestEndD = Infinity
  for (let i = 0; i < ROAD_GRAPH.length; i++) {
    const ds = Math.hypot(ROAD_GRAPH[i].x - startX, ROAD_GRAPH[i].z - startZ)
    if (ds < bestStartD) {
      bestStartD = ds
      startNode = i
    }
    const de = Math.hypot(ROAD_GRAPH[i].x - ax, ROAD_GRAPH[i].z - az)
    if (de < bestEndD) {
      bestEndD = de
      endNode = i
    }
  }

  const dist = new Array(ROAD_GRAPH.length).fill(Infinity)
  const prev = new Array(ROAD_GRAPH.length).fill(-1)
  const visited = new Array(ROAD_GRAPH.length).fill(false)
  dist[startNode] = 0

  for (let step = 0; step < ROAD_GRAPH.length; step++) {
    let u = -1
    let best = Infinity
    for (let i = 0; i < ROAD_GRAPH.length; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i]
        u = i
      }
    }
    if (u === -1 || u === endNode) break
    visited[u] = true
    for (const v of ROAD_GRAPH[u].neighbors) {
      const w = Math.hypot(ROAD_GRAPH[u].x - ROAD_GRAPH[v].x, ROAD_GRAPH[u].z - ROAD_GRAPH[v].z)
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w
        prev[v] = u
      }
    }
  }

  const pathIndices: number[] = []
  let curr = endNode
  while (curr !== -1) {
    pathIndices.unshift(curr)
    if (curr === startNode) break
    curr = prev[curr]
  }

  const waypoints: Waypoint3D[] = pathIndices.map((idx) => {
    const n = ROAD_GRAPH[idx]
    return {
      x: Number(n.x.toFixed(1)),
      y: Number(sampler.getWalkableSurfaceHeight(n.x, n.z).toFixed(2)),
      z: Number(n.z.toFixed(1)),
      road_id: n.roadId,
    }
  })

  const dx = ax - target.x
  const dz = az - target.z
  const dLen = Math.hypot(dx, dz) || 1
  const destX = Number((target.x + (dx / dLen) * Math.min(11.5, dLen * 0.65)).toFixed(1))
  const destZ = Number((target.z + (dz / dLen) * Math.min(11.5, dLen * 0.65)).toFixed(1))
  waypoints.push({
    x: destX,
    y: Number(sampler.getWalkableSurfaceHeight(destX, destZ).toFixed(2)),
    z: destZ,
    landmark_id: target.id,
  })

  return waypoints
}

function createInitialPersonas(sampler: NaHangHeightSampler): PersonaState3D[] {
  const defs: Array<{
    identity: PersonaIdentity3D
    startLandmark: string
    targetLandmark: string
    state: ActivityState3D
    emoji: string
    action: string
  }> = [
    {
      identity: {
        persona_id: 'linh_tay',
        name: 'Linh Tày',
        age: 27,
        occupation: 'Tày Stilt Homestay Host & Indigo Weaver',
        traits: ['warm', 'observant', 'artistic', 'hospitable'],
        backstory: 'Hosts eco-travelers at Bản Tày Homestay overlooking Hồ thủy điện Na Hang.',
        home_landmark_id: 'bldg_tay_stilt_homestay_2',
        workplace_landmark_id: 'bldg_tay_stilt_homestay_1',
        daily_goals: ['Welcome guests at Bản Tày Homestay', 'Share mountain tea at Lakeview Café'],
        avatar_color: '#f472b6',
        appearance: {
          height_m: 1.92,
          height_class: 'average',
          height_scale: 0.94,
          build_type: 'slender',
          width_scale: 0.86,
          skin_tone: '#f0c4a2',
          skin_label: 'Warm Rosy Peach',
          hair_color: '#16141c',
          hair_color_label: 'Jet Indigo-Black',
          hair_length: 'long',
          hair_style: 'long_twin_braids',
          hat_type: 'tay_indigo_headscarf',
          hat_color: '#1b2d52',
          hat_label: 'Khăn Chàm Tày & Trâm Bạc',
          clothing_style: 'tay_indigo_tunic',
          primary_cloth_color: '#1e325c',
          secondary_cloth_color: '#e11d48',
          pants_color: '#121d38',
          shoe_color: '#2d2320',
          outfit_label: 'Áo Chàm Tày + Thắt Lưng Lụa Đỏ & Kiềng Bạc',
          held_prop_label: 'Giỏ Tre Chè Shan Tuyết & Ấm Trà',
          initial_spawn_xz: [171.5, 113.5],
          initial_facing_yaw: -2.45,
        },
      },
      startLandmark: 'bldg_tay_stilt_homestay_2',
      targetLandmark: 'bldg_lakeview_cafe',
      state: 'socializing',
      emoji: '🫖',
      action: 'Bringing Shan Tuyết tea to Na Hang Lakeview Café',
    },
    {
      identity: {
        persona_id: 'kien_kysu',
        name: 'Kiên Kỹ Sư',
        age: 34,
        occupation: 'Hydroelectric Dam & Turbine Engineer',
        traits: ['analytical', 'calm', 'dedicated', 'curious'],
        backstory: 'Lead engineer at Nhà máy Thủy điện Tuyên Quang (342 MW).',
        home_landmark_id: 'bldg_valley_cottage_1',
        workplace_landmark_id: 'bldg_powerhouse',
        daily_goals: ['Inspect turbine hall telemetry', 'Check spillway floodgates'],
        avatar_color: '#38bdf8',
        appearance: {
          height_m: 2.22,
          height_class: 'tall',
          height_scale: 1.09,
          build_type: 'athletic',
          width_scale: 1.02,
          skin_tone: '#ce9265',
          skin_label: 'Sun-Kissed Amber Olive',
          hair_color: '#2e1c12',
          hair_color_label: 'Dark Espresso Brown',
          hair_length: 'short',
          hair_style: 'short_side_part',
          hat_type: 'engineer_hard_hat',
          hat_color: '#facc15',
          hat_label: 'Mũ Bảo Hộ Kỹ Sư Thủy Điện (Vàng)',
          clothing_style: 'hydro_engineer_vest',
          primary_cloth_color: '#38bdf8',
          secondary_cloth_color: '#f97316',
          pants_color: '#1e293b',
          shoe_color: '#452715',
          outfit_label: 'Áo Phản Quang Kỹ Sư Cam-Bạc & Sơ Mi Xanh',
          held_prop_label: 'Bảng Kẹp Hồ Sơ Tuabin & Cờ Lê',
          has_glasses: true,
          initial_spawn_xz: [0.5, 92.5],
          initial_facing_yaw: -1.25,
        },
      },
      startLandmark: 'bldg_powerhouse',
      targetLandmark: 'bldg_ql279_town_hall',
      state: 'routine',
      emoji: '⚡',
      action: 'Inspecting turbine hall penstocks at Nhà máy Thủy điện',
    },
    {
      identity: {
        persona_id: 'mai_cafe',
        name: 'Mai Café',
        age: 25,
        occupation: 'Lakeview Specialty Coffee Roaster',
        traits: ['energetic', 'expressive', 'creative', 'sociable'],
        backstory: 'Roasts highland Arabica beans on the eastern Na Hang ridge.',
        home_landmark_id: 'bldg_valley_cottage_2',
        workplace_landmark_id: 'bldg_lakeview_cafe',
        daily_goals: ['Brew specialty coffee on the terrace', 'Sketch mist over Núi Pác Tạ'],
        avatar_color: '#fbbf24',
        appearance: {
          height_m: 1.73,
          height_class: 'short',
          height_scale: 0.85,
          build_type: 'skinny',
          width_scale: 0.74,
          skin_tone: '#f7d8bf',
          skin_label: 'Fair Highland Ivory',
          hair_color: '#84351b',
          hair_color_label: 'Warm Cinnamon Auburn',
          hair_length: 'medium',
          hair_style: 'wavy_bob',
          hat_type: 'artist_beret',
          hat_color: '#c83e4d',
          hat_label: 'Mũ Nồi Beret Nghệ Sĩ Đỏ Đất',
          clothing_style: 'barista_apron_blouse',
          primary_cloth_color: '#fff8eb',
          secondary_cloth_color: '#15803d',
          pants_color: '#3b5998',
          shoe_color: '#7c4324',
          outfit_label: 'Áo Blouse Kem Tay Phồng & Tạp Dề Barista Xanh Rừng',
          held_prop_label: 'Ấm Cổ Ngỗng Pha Cà Phê & Túi Phác Thảo Da',
          initial_spawn_xz: [144.5, 136.5],
          initial_facing_yaw: -2.9,
        },
      },
      startLandmark: 'bldg_lakeview_cafe',
      targetLandmark: 'bldg_ben_thuyen_pavilion',
      state: 'exploring',
      emoji: '☕',
      action: 'Brewing mountain coffee on the Lakeview terrace',
    },
    {
      identity: {
        persona_id: 'bac_hung',
        name: 'Bác Hùng',
        age: 52,
        occupation: 'Na Hang Reservoir Eco-Boat Captain',
        traits: ['seasoned', 'storyteller', 'protective', 'jovial'],
        backstory: 'Veteran boat captain at Bến Thuyền Du Lịch Na Hang.',
        home_landmark_id: 'bldg_valley_farmhouse_1',
        workplace_landmark_id: 'bldg_ben_thuyen_pavilion',
        daily_goals: ['Prepare sightseeing boats at Bến Thuyền', 'Guide tourists across the lake'],
        avatar_color: '#34d399',
        appearance: {
          height_m: 2.02,
          height_class: 'average',
          height_scale: 0.99,
          build_type: 'stocky',
          width_scale: 1.36,
          skin_tone: '#b57449',
          skin_label: 'Weathered River Bronze',
          hair_color: '#4a5058',
          hair_color_label: 'Charcoal Salt-and-Pepper',
          hair_length: 'short',
          hair_style: 'cropped_captain_with_mustache',
          hat_type: 'captain_non_la',
          hat_color: '#d99b38',
          hat_label: 'Nón Lá Tre Già Thuyền Trưởng',
          clothing_style: 'boat_captain_vest',
          primary_cloth_color: '#0d9488',
          secondary_cloth_color: '#fb923c',
          pants_color: '#786c58',
          shoe_color: '#382a1e',
          outfit_label: 'Áo Ghi-Lê Thuyền Trưởng Xanh Ngọc & Cổ Phao Cứu Sinh Cam',
          held_prop_label: 'Mái Chèo Gỗ Lòng Hồ Na Hang',
          initial_spawn_xz: [180.5, 95.0],
          initial_facing_yaw: 0.95,
        },
      },
      startLandmark: 'bldg_ben_thuyen_pavilion',
      targetLandmark: 'bldg_lakeview_cafe',
      state: 'exploring',
      emoji: '⛵',
      action: 'Preparing green-canopy tourist boats at Bến Thuyền',
    },
    {
      identity: {
        persona_id: 'thay_tam',
        name: 'Thầy Tâm',
        age: 64,
        occupation: 'Keeper of Đền Pác Tạ & Local Historian',
        traits: ['serene', 'wise', 'reflective', 'kind'],
        backstory: 'Custodian of Đền Pác Tạ at the foot of Pác Tạ Mountain.',
        home_landmark_id: 'bldg_pac_ta_temple',
        workplace_landmark_id: 'bldg_pac_ta_temple',
        daily_goals: ['Light morning incense at Đền Pác Tạ', 'Record Tuyên Quang folklore'],
        avatar_color: '#c084fc',
        appearance: {
          height_m: 2.15,
          height_class: 'tall',
          height_scale: 1.06,
          build_type: 'skinny',
          width_scale: 0.78,
          skin_tone: '#e6ba95',
          skin_label: 'Aged Sandalwood Beige',
          hair_color: '#e8edf5',
          hair_color_label: 'Pure Silver-White (Tóc Bạc & Râu Dài)',
          hair_length: 'long',
          hair_style: 'elder_topknot_and_long_beard',
          hat_type: 'traditional_khan_xep',
          hat_color: '#58152c',
          hat_label: 'Khăn Xếp Truyền Thống Đỏ Sẫm & Đen',
          clothing_style: 'temple_ao_dai_robe',
          primary_cloth_color: '#6b1d4a',
          secondary_cloth_color: '#fbbf24',
          pants_color: '#f8fafc',
          shoe_color: '#291c24',
          outfit_label: 'Áo Dài Lễ Phục Đỏ Rượu Vang Thêu Chữ Thọ Vàng & Quần Lụa Trắng',
          held_prop_label: 'Gậy Gỗ Đầu Rồng Treo Đèn Lồng Đỏ',
          initial_spawn_xz: [-226.0, -220.0],
          initial_facing_yaw: 0.78,
        },
      },
      startLandmark: 'bldg_pac_ta_temple',
      targetLandmark: 'bldg_ql279_town_hall',
      state: 'commuting',
      emoji: '🏮',
      action: 'Tending red courtyard lanterns at Đền Pác Tạ',
    },
    {
      identity: {
        persona_id: 'lan_banh_ngo',
        name: 'Lan Bánh Ngô',
        age: 29,
        occupation: 'Artisan Corn Cake Baker & Herbal Tea Maker',
        traits: ['cheerful', 'hardworking', 'generous', 'inventive'],
        backstory: 'Bakes golden highland corn cakes at Tiệm Bánh & Trà QL279.',
        home_landmark_id: 'bldg_tay_stilt_homestay_1',
        workplace_landmark_id: 'bldg_ql279_bakery_shop',
        daily_goals: ['Bake fresh bánh ngô at Tiệm Bánh QL279', 'Deliver pastries to Lakeview Café'],
        avatar_color: '#fb923c',
        appearance: {
          height_m: 1.82,
          height_class: 'short',
          height_scale: 0.89,
          build_type: 'plump',
          width_scale: 1.28,
          skin_tone: '#dead80',
          skin_label: 'Golden Honey Tan',
          hair_color: '#4a2414',
          hair_color_label: 'Rich Chestnut-Mahogany',
          hair_length: 'long',
          hair_style: 'high_bun_with_tendrils',
          hat_type: 'baker_kerchief',
          hat_color: '#f59e0b',
          hat_label: 'Khăn Buộc Đầu Bếp Nghệ Vàng',
          clothing_style: 'baker_bib_apron',
          primary_cloth_color: '#ea580c',
          secondary_cloth_color: '#fffbeb',
          pants_color: '#432818',
          shoe_color: '#5c341d',
          outfit_label: 'Áo Cam Đất & Tạp Dề Yếm Trắng Làm Bánh',
          held_prop_label: 'Mẹt Tre Đựng Bánh Ngô Vàng Nà Hang',
          initial_spawn_xz: [148.5, 134.0],
          initial_facing_yaw: -2.85,
        },
      },
      startLandmark: 'bldg_lakeview_cafe',
      targetLandmark: 'bldg_ql279_bakery_shop',
      state: 'routine',
      emoji: '🥐',
      action: 'Delivering warm highland bánh ngô to Lakeview Café',
    },
    {
      identity: {
        persona_id: 'chao_may',
        name: 'Chảo Mẩy',
        age: 24,
        occupation: 'Dao Đỏ Forest Herbalist & Brocade Embroiderer',
        traits: ['graceful', 'botanical', 'artisan', 'serene'],
        backstory: 'Gathers rare forest herbs in Khu bảo tồn Na Hang and embroiders Red Dao scarlet brocade.',
        home_landmark_id: 'bldg_tay_stilt_homestay_2',
        workplace_landmark_id: 'bldg_ql279_town_hall',
        daily_goals: ['Share forest herbal remedies', 'Display Red Dao brocade at the promenade'],
        avatar_color: '#ef4444',
        appearance: {
          height_m: 2.1,
          height_class: 'tall',
          height_scale: 1.03,
          build_type: 'slender',
          width_scale: 0.84,
          skin_tone: '#f3cbb0',
          skin_label: 'Warm Porcelain Peach',
          hair_color: '#18161d',
          hair_color_label: 'Glossy Raven Black',
          hair_length: 'long',
          hair_style: 'long_twin_braids',
          hat_type: 'red_dao_headdress',
          hat_color: '#dc2626',
          hat_label: 'Khăn Đỏ Dao Đỏ Đính Chùm Bông Len Đỏ-Trắng',
          clothing_style: 'red_dao_embroidered',
          primary_cloth_color: '#171926',
          secondary_cloth_color: '#dc2626',
          pants_color: '#141622',
          shoe_color: '#7f1d1d',
          outfit_label: 'Áo Chàm Dao Đỏ Nẹp Ngực Thêu Đỏ & Chuông Bạc',
          held_prop_label: 'Giỏ Thảo Dược Rừng & Hoa Đỏ',
          initial_spawn_xz: [167.5, 116.5],
          initial_facing_yaw: -2.35,
        },
      },
      startLandmark: 'bldg_tay_stilt_homestay_2',
      targetLandmark: 'bldg_pac_ta_temple',
      state: 'socializing',
      emoji: '🌺',
      action: 'Showing Red Dao brocade & forest herbs by Bản Tày Homestay',
    },
    {
      identity: {
        persona_id: 'sung_a_pao',
        name: 'Sùng A Páo',
        age: 38,
        occupation: 'Sông Gâm Bamboo Waterwheel & Đàn Tính Craftsman',
        traits: ['musical', 'skilled', 'warm-hearted', 'resilient'],
        backstory: 'Maintains the Cọn nước bamboo waterwheels along Sông Gâm and plays traditional Tày Tính Tẩu melodies.',
        home_landmark_id: 'bldg_valley_farmhouse_1',
        workplace_landmark_id: 'bldg_ql279_bakery_shop',
        daily_goals: ['Tune bamboo waterwheel paddles on Sông Gâm', 'Play Đàn Tính by Cầu Sông Gâm'],
        avatar_color: '#818cf8',
        appearance: {
          height_m: 1.8,
          height_class: 'short',
          height_scale: 0.88,
          build_type: 'stocky',
          width_scale: 1.18,
          skin_tone: '#c8895c',
          skin_label: 'Highland Copper Tan',
          hair_color: '#522917',
          hair_color_label: 'Warm Dark-Amber Chestnut',
          hair_length: 'medium',
          hair_style: 'ponytail_with_headband',
          hat_type: 'tay_bamboo_hat',
          hat_color: '#c6934b',
          hat_label: 'Nón Tre Đan Vùng Cao Viền Chàm',
          clothing_style: 'tay_brocade_musician',
          primary_cloth_color: '#312e81',
          secondary_cloth_color: '#e7dcc8',
          pants_color: '#1e1b4b',
          shoe_color: '#3b2818',
          outfit_label: 'Áo Ghi-Lê Thổ Cẩm Tím Chàm & Áo Đũi Mộc',
          held_prop_label: 'Đàn Tính Bầu Hồ Lô Ba Dây Tày',
          initial_spawn_xz: [-174.5, 129.5],
          initial_facing_yaw: 0.82,
        },
      },
      startLandmark: 'bldg_valley_farmhouse_1',
      targetLandmark: 'bldg_lakeview_cafe',
      state: 'exploring',
      emoji: '🪕',
      action: 'Playing Đàn Tính beside Cầu Sông Gâm & Cọn nước waterwheels',
    },
  ]

  return defs.map((d) => {
    const startLm = findLandmark(d.startLandmark)
    const [spawnX, spawnZ] = d.identity.appearance?.initial_spawn_xz ?? [
      startLm.access_road_xz[0],
      startLm.access_road_xz[1],
    ]
    const y = sampler.getWalkableSurfaceHeight(spawnX, spawnZ)
    const wps = buildRoadWaypoints(sampler, spawnX, spawnZ, d.targetLandmark)
    return {
      identity: d.identity,
      current_x: spawnX,
      current_y: Number(y.toFixed(2)),
      current_z: spawnZ,
      current_landmark_id: startLm.id,
      current_landmark_name: startLm.name,
      activity_state: d.state,
      current_action: d.action,
      current_emoji: d.emoji,
      target_landmark_id: d.targetLandmark,
      waypoints_3d: wps,
      retrieval_cadence_s: CADENCE_BY_STATE[d.state],
      retrieval_count: 1,
      recent_memories: [d.identity.backstory, d.action],
      active_dialogue: [],
    }
  })
}

export type BadgeLodTier = 'near' | 'mid' | 'far'

function drawBadgeCanvas(
  canvas: HTMLCanvasElement,
  persona: PersonaState3D,
  lodTier: BadgeLodTier = 'near',
  isSelected = false,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)

  // Warm Studio Ghibli / Tày Indigo & Lantern-Amber tactile card surface
  ctx.fillStyle = isSelected ? 'rgba(23, 37, 84, 0.94)' : 'rgba(15, 23, 42, 0.88)'
  ctx.strokeStyle = isSelected ? '#fbbf24' : persona.identity.avatar_color
  ctx.lineWidth = isSelected ? 6 : 4

  if (lodTier === 'far') {
    // Far LOD (> 220m): Compact centered high-contrast pill for valley-scale readability
    const padX = 76
    const padY = 18
    ctx.beginPath()
    ctx.roundRect(padX, padY, w - padX * 2, h - padY * 2, 34)
    ctx.fill()
    ctx.stroke()

    const shortParts = persona.identity.name.split(' ')
    const shortName = shortParts.slice(-2).join(' ')
    const label = `${persona.current_emoji} ${shortName}`
    ctx.font = 'bold 30px Inter, system-ui, sans-serif'
    ctx.fillStyle = '#fef3c7'
    const textW = ctx.measureText(label).width
    ctx.fillText(label, Math.max(padX + 18, (w - textW) * 0.5), 67)
    return
  }

  ctx.beginPath()
  ctx.roundRect(8, 8, w - 16, h - 16, 22)
  ctx.fill()
  ctx.stroke()

  if (lodTier === 'mid') {
    // Mid LOD (65m - 220m): Clean name + role pill and semantic activity line
    ctx.font = 'bold 25px Inter, system-ui, sans-serif'
    ctx.fillStyle = '#fef3c7'
    ctx.fillText(`${persona.current_emoji} ${persona.identity.name}`, 22, 46)

    const roleTag = persona.identity.occupation.slice(0, 20)
    ctx.font = 'bold 16px Inter, system-ui, sans-serif'
    ctx.fillStyle = persona.identity.avatar_color
    ctx.fillText(roleTag, w - ctx.measureText(roleTag).width - 22, 44)

    ctx.font = '19px Inter, system-ui, sans-serif'
    ctx.fillStyle = '#e2e8f0'
    ctx.fillText(persona.current_action.slice(0, 46), 22, 84)
    return
  }

  // Near LOD (< 65m or Selected): Full rich character card with stature/build & live speech bubble
  const app = persona.identity.appearance
  const specTag = app ? ` (${app.height_m.toFixed(2)}m · ${app.build_type})` : ''
  ctx.font = 'bold 24px Inter, system-ui, sans-serif'
  ctx.fillStyle = isSelected ? '#fef08a' : '#f8fafc'
  ctx.fillText(`${persona.current_emoji} ${persona.identity.name}${specTag}`, 22, 46)

  const stateBadge = isSelected ? '🎯 Following' : persona.activity_state
  ctx.font = 'bold 17px Inter, system-ui, sans-serif'
  ctx.fillStyle = isSelected ? '#fbbf24' : persona.identity.avatar_color
  ctx.fillText(stateBadge, w - ctx.measureText(stateBadge).width - 22, 44)

  const lastChat = persona.active_dialogue[persona.active_dialogue.length - 1]
  const lineText = lastChat
    ? `💬 "${lastChat.utterance.slice(0, 44)}..."`
    : app
      ? `${app.hat_label.slice(0, 24)} · ${app.outfit_label.slice(0, 26)}`
      : persona.current_action.slice(0, 48)
  ctx.font = '19px Inter, system-ui, sans-serif'
  ctx.fillStyle = lastChat ? '#fde047' : '#cbd5e1'
  ctx.fillText(lineText, 22, 84)
}

const MAX_TRAIL_POINTS = 28

interface AvatarRig {
  root: THREE.Group
  headGroup: THREE.Group
  leftLeg: THREE.Group
  rightLeg: THREE.Group
  leftArm: THREE.Group
  rightArm: THREE.Group
  auraRing: THREE.Mesh
  badgeSprite: THREE.Sprite
  badgeCanvas: HTMLCanvasElement
  badgeTexture: THREE.CanvasTexture
  pathLine: THREE.Line
  trailPositions: Float32Array
  trailAttr: THREE.BufferAttribute
  lastBadgeKey: string
  lastWaypointKey: string
}

/**
 * Phase 2.7 Studio Ghibli / Nintendo + Nà Hang Highland Character Builder:
 * Constructs an individualized, multi-part 3D character rig with:
 * - Distinct stature (`height_scale`: 1.73m short .. 2.22m tall, base unscaled ~2.03m)
 * - Distinct body build (`width_scale`: 0.74x skinny .. 1.36x stocky/plump, with sculpted belly or V-taper shoulders)
 * - Natural human skin tone (`skin_tone`) + expressive Ghibli face (glossy eyes with white catchlights,
 *   eyebrows, rosy cheek blush, nose, smile, eyeglasses, captain mustache, or flowing elder beard)
 * - Distinct hair color, length & 3D hairstyle (`long_twin_braids`, `wavy_bob`, `high_bun_with_tendrils`,
 *   `short_side_part`, `cropped_captain_with_mustache`, `elder_topknot_and_long_beard`, `ponytail_with_headband`)
 * - 8 custom 3D regional/occupational hats (`tay_indigo_headscarf`, `engineer_hard_hat`, `artist_beret`,
 *   `captain_non_la`, `traditional_khan_xep`, `baker_kerchief`, `red_dao_headdress`, `tay_bamboo_hat`)
 * - Multi-layered ethnic/occupational garments + 3D held/worn props.
 */
function createVillagerRig(persona: PersonaState3D): AvatarRig {
  const root = new THREE.Group()
  root.name = `Avatar_${persona.identity.persona_id}`
  root.userData = {
    personaId: persona.identity.persona_id,
    personaName: persona.identity.name,
  }

  const app: PersonaAppearance3D = persona.identity.appearance ?? {
    height_m: 2.0,
    height_class: 'average',
    height_scale: 0.98,
    build_type: 'slender',
    width_scale: 0.95,
    skin_tone: '#f0c4a2',
    skin_label: 'Warm Peach',
    hair_color: '#1e1b18',
    hair_color_label: 'Dark Brown',
    hair_length: 'medium',
    hair_style: 'wavy_bob',
    hat_type: 'captain_non_la',
    hat_color: '#eab308',
    hat_label: 'Nón Lá',
    clothing_style: 'tay_indigo_tunic',
    primary_cloth_color: persona.identity.avatar_color,
    secondary_cloth_color: '#e11d48',
    pants_color: '#1e293b',
    shoe_color: '#3b2818',
    outfit_label: 'Highland Tunic',
    held_prop_label: 'Basket',
    initial_spawn_xz: [persona.current_x, persona.current_z],
    initial_facing_yaw: 0,
  }

  const ws = app.width_scale
  const hs = app.height_scale
  const limbScale = 0.78 + 0.22 * ws
  const isStout = app.build_type === 'plump' || app.build_type === 'stocky'
  const isAthletic = app.build_type === 'athletic'

  const skinMat = new THREE.MeshStandardMaterial({
    color: app.skin_tone,
    roughness: 0.62,
  })
  const hairMat = new THREE.MeshStandardMaterial({
    color: app.hair_color,
    roughness: 0.72,
  })
  const primaryClothMat = new THREE.MeshStandardMaterial({
    color: app.primary_cloth_color,
    roughness: 0.68,
  })
  const secondaryClothMat = new THREE.MeshStandardMaterial({
    color: app.secondary_cloth_color,
    roughness: 0.62,
  })
  const pantsMat = new THREE.MeshStandardMaterial({
    color: app.pants_color,
    roughness: 0.76,
  })
  const shoeMat = new THREE.MeshStandardMaterial({
    color: app.shoe_color,
    roughness: 0.8,
  })
  const hatMat = new THREE.MeshStandardMaterial({
    color: app.hat_color,
    roughness: 0.65,
  })
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    metalness: 0.35,
    roughness: 0.38,
  })
  const silverMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.55,
    roughness: 0.28,
  })
  const bambooMat = new THREE.MeshStandardMaterial({
    color: '#c89d54',
    roughness: 0.78,
  })
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: '#5c341d',
    roughness: 0.82,
  })
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    roughness: 0.65,
  })
  const whiteMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.55,
  })

  // Phase 2.6 Size Reasoning: +50% (1.5x) scale boost on all living creatures (characters & animals)
  // so every character's stature (2.60m short .. 3.33m tall), build, hat, hair, skin & outfit is easily spottable
  const LIVING_CREATURE_SCALE_BOOST = 1.5
  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'CharacterBodyScaled'
  bodyGroup.scale.set(
    LIVING_CREATURE_SCALE_BOOST,
    hs * LIVING_CREATURE_SCALE_BOOST,
    LIVING_CREATURE_SCALE_BOOST,
  )
  root.add(bodyGroup)

  // ── 1. ARTICULATED LEGS, CUFFS & FOOTWEAR (Hip pivot at y = 0.78m) ──
  const legSpacing = 0.165 * (0.82 + 0.18 * ws)
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const legPivot = new THREE.Group()
    legPivot.position.set(side * legSpacing, 0.78, 0)

    const thighCalf = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.112 * limbScale, 0.42, 6, 10),
      pantsMat,
    )
    thighCalf.position.set(0, -0.32, 0)
    thighCalf.castShadow = true
    legPivot.add(thighCalf)

    // Trouser cuff trim
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12 * limbScale, 0.125 * limbScale, 0.08, 10),
      secondaryClothMat,
    )
    cuff.position.set(0, -0.54, 0)
    legPivot.add(cuff)

    // Sculpted Ghibli shoe / boot (sole bottom at y = 0.78 - 0.71 - 0.065 = +0.005m flush on top of road/driveway)
    const shoeBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.19 * limbScale, 0.13, 0.31),
      shoeMat,
    )
    shoeBase.position.set(0, -0.71, 0.045)
    shoeBase.castShadow = true
    legPivot.add(shoeBase)

    const shoeToe = new THREE.Mesh(
      new THREE.SphereGeometry(0.095 * limbScale, 10, 8),
      shoeMat,
    )
    shoeToe.scale.set(1.0, 0.7, 1.15)
    shoeToe.position.set(0, -0.71, 0.18)
    legPivot.add(shoeToe)

    return legPivot
  }

  const leftLeg = buildLeg(-1)
  const rightLeg = buildLeg(1)
  bodyGroup.add(leftLeg, rightLeg)

  // ── 2. TORSO, BELLY CURVATURE & MULTI-LAYERED ETHNIC / OCCUPATIONAL CLOTHING ──
  const torsoGroup = new THREE.Group()
  bodyGroup.add(torsoGroup)

  const topTorsoR = (isAthletic ? 0.36 : 0.31) * ws
  const botTorsoR = (isAthletic ? 0.31 : isStout ? 0.42 : 0.35) * ws
  const torsoMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(topTorsoR, botTorsoR, 0.78, 16),
    primaryClothMat,
  )
  torsoMesh.position.y = 1.12
  torsoMesh.scale.set(1.06, 1.0, 0.88)
  torsoMesh.castShadow = true
  torsoGroup.add(torsoMesh)

  // Rounded belly for plump / stocky builds (Bác Hùng, Lan Bánh Ngô, Sùng A Páo)
  if (isStout) {
    const belly = new THREE.Mesh(
      new THREE.SphereGeometry(0.32 * ws, 14, 12),
      app.clothing_style === 'baker_bib_apron' ? secondaryClothMat : primaryClothMat,
    )
    belly.scale.set(1.04, 0.92, 0.95)
    belly.position.set(0, 1.02, 0.11 * ws)
    belly.castShadow = true
    torsoGroup.add(belly)
  }

  // Neck cylinder
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105 * limbScale, 0.125 * limbScale, 0.18, 10),
    skinMat,
  )
  neck.position.y = 1.54
  torsoGroup.add(neck)

  // Clothing Style Specific Layers
  if (app.clothing_style === 'tay_indigo_tunic') {
    // Knee-length Áo Chàm split tunic hem
    const tunicSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 0.98, botTorsoR * 1.18, 0.42, 16),
      primaryClothMat,
    )
    tunicSkirt.position.y = 0.68
    tunicSkirt.scale.set(1.05, 1.0, 0.88)
    torsoGroup.add(tunicSkirt)

    // Crimson silk waist sash (Thắt lưng lụa đỏ) + hanging sash ribbons
    const sash = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 1.04, botTorsoR * 1.05, 0.14, 16),
      secondaryClothMat,
    )
    sash.position.y = 0.94
    sash.scale.set(1.06, 1.0, 0.9)
    torsoGroup.add(sash)

    const sashTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.42, 0.04),
      secondaryClothMat,
    )
    sashTail.position.set(0.18 * ws, 0.72, botTorsoR * 0.92)
    sashTail.rotation.z = -0.12
    torsoGroup.add(sashTail)

    // Silver Tày neck torque (Kiềng bạc Tày)
    const silverRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.175, 0.022, 8, 20),
      silverMat,
    )
    silverRing.rotation.x = Math.PI * 0.5 + 0.22
    silverRing.position.set(0, 1.48, 0.03)
    torsoGroup.add(silverRing)

    // Woven bamboo tea-picking back basket (Giỏ tre hái chè Shan Tuyết) on -Z
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.16, 0.44, 12),
      bambooMat,
    )
    basket.position.set(0, 1.18, -botTorsoR * 0.95 - 0.14)
    basket.rotation.x = -0.12
    basket.castShadow = true
    torsoGroup.add(basket)

    const teaLeavesMat = new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.7 })
    for (const [lx, lz] of [
      [-0.07, 0.04],
      [0.08, 0.03],
      [0.0, -0.06],
    ]) {
      const leafPuff = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), teaLeavesMat)
      leafPuff.position.set(lx, 1.42, -botTorsoR * 0.95 - 0.14 + lz)
      torsoGroup.add(leafPuff)
    }
  } else if (app.clothing_style === 'hydro_engineer_vest') {
    // High-visibility safety-orange engineer vest over sky-blue shirt
    const vest = new THREE.Mesh(
      new THREE.CylinderGeometry(topTorsoR * 1.03, botTorsoR * 1.03, 0.66, 16),
      secondaryClothMat,
    )
    vest.position.y = 1.14
    vest.scale.set(1.06, 1.0, 0.9)
    torsoGroup.add(vest)

    // Blue shirt V-opening & dark tie on front (+Z)
    const shirtFront = new THREE.Mesh(
      new THREE.BoxGeometry(0.22 * ws, 0.64, 0.06),
      primaryClothMat,
    )
    shirtFront.position.set(0, 1.15, topTorsoR * 0.88)
    torsoGroup.add(shirtFront)

    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.38, 0.075), pantsMat)
    tie.position.set(0, 1.2, topTorsoR * 0.9)
    torsoGroup.add(tie)

    // Twin horizontal silver reflective safety bands
    for (const ry of [0.96, 1.18]) {
      const reflStripe = new THREE.Mesh(
        new THREE.CylinderGeometry(topTorsoR * 1.05, botTorsoR * 1.05, 0.055, 16),
        silverMat,
      )
      reflStripe.position.y = ry
      reflStripe.scale.set(1.06, 1.0, 0.91)
      torsoGroup.add(reflStripe)
    }
  } else if (app.clothing_style === 'barista_apron_blouse') {
    // Puffed cream blouse shoulders + terracotta collar bow
    const collarBow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.08), hatMat)
    collarBow.position.set(0, 1.44, topTorsoR * 0.88)
    torsoGroup.add(collarBow)

    // Forest-green barista waist apron & front pocket
    const apronSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 1.02, botTorsoR * 1.14, 0.44, 16),
      secondaryClothMat,
    )
    apronSkirt.position.y = 0.84
    apronSkirt.scale.set(1.06, 1.0, 0.91)
    torsoGroup.add(apronSkirt)

    const apronPocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.26 * ws, 0.18, 0.06),
      whiteMat,
    )
    apronPocket.position.set(0, 0.86, botTorsoR * 0.96)
    torsoGroup.add(apronPocket)

    // Cross-body leather sketchbook satchel at left hip
    const satchel = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.28, 0.24),
      darkWoodMat,
    )
    satchel.position.set(-botTorsoR * 1.08, 0.82, -0.04)
    satchel.rotation.z = 0.15
    torsoGroup.add(satchel)
  } else if (app.clothing_style === 'boat_captain_vest') {
    // Striped undershirt chest panel + bright orange marine life-preserver collar
    const stripePanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.28 * ws, 0.56, 0.06),
      whiteMat,
    )
    stripePanel.position.set(0, 1.18, topTorsoR * 0.85)
    torsoGroup.add(stripePanel)

    const lifeCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.24 * ws, 0.072, 10, 18, Math.PI * 1.35),
      secondaryClothMat,
    )
    lifeCollar.rotation.x = Math.PI * 0.5 + 0.35
    lifeCollar.rotation.z = -Math.PI * 0.18
    lifeCollar.position.set(0, 1.38, 0.05)
    torsoGroup.add(lifeCollar)

    // Captain's brass belt buckle
    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 1.04, botTorsoR * 1.04, 0.09, 16),
      darkWoodMat,
    )
    belt.position.y = 0.82
    belt.scale.set(1.06, 1.0, 0.94)
    torsoGroup.add(belt)
  } else if (app.clothing_style === 'temple_ao_dai_robe') {
    // Flowing ankle-length burgundy-plum ceremonial Áo Dài robe
    const longRobe = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 0.98, botTorsoR * 1.32, 0.62, 16),
      primaryClothMat,
    )
    longRobe.position.y = 0.58
    longRobe.scale.set(1.06, 1.0, 0.9)
    torsoGroup.add(longRobe)

    // Gold brocade hem & circular chest medallion (Chữ Thọ)
    const goldHem = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 1.31, botTorsoR * 1.34, 0.07, 16),
      goldMat,
    )
    goldHem.position.y = 0.3
    goldHem.scale.set(1.06, 1.0, 0.91)
    torsoGroup.add(goldHem)

    const chestMedallion = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14),
      goldMat,
    )
    chestMedallion.rotation.x = Math.PI * 0.5
    chestMedallion.position.set(0, 1.24, topTorsoR * 0.88)
    torsoGroup.add(chestMedallion)
  } else if (app.clothing_style === 'baker_bib_apron') {
    // Full cream-white baker's bib apron covering chest & rounded skirt
    const bibFront = new THREE.Mesh(
      new THREE.BoxGeometry(0.38 * ws, 0.42, 0.08),
      secondaryClothMat,
    )
    bibFront.position.set(0, 1.22, topTorsoR * 0.88)
    torsoGroup.add(bibFront)

    const apronSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 1.03, botTorsoR * 1.15, 0.46, 16),
      secondaryClothMat,
    )
    apronSkirt.position.y = 0.78
    apronSkirt.scale.set(1.06, 1.0, 0.94)
    torsoGroup.add(apronSkirt)

    const waistSash = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 1.05, botTorsoR * 1.05, 0.08, 16),
      hatMat,
    )
    waistSash.position.y = 0.98
    waistSash.scale.set(1.06, 1.0, 0.95)
    torsoGroup.add(waistSash)
  } else if (app.clothing_style === 'red_dao_embroidered') {
    // Red Dao scarlet embroidered chest lapels + silver coin tassels
    for (const side of [-1, 1]) {
      const redLapel = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.58, 0.06),
        crimsonMat,
      )
      redLapel.position.set(side * 0.1 * ws, 1.16, topTorsoR * 0.88)
      redLapel.rotation.z = side * -0.14
      torsoGroup.add(redLapel)
    }
    for (const cx of [-0.12, 0, 0.12]) {
      const silverBell = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), silverMat)
      silverBell.position.set(cx, 1.12, topTorsoR * 0.94)
      torsoGroup.add(silverBell)
    }
    const daoSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 0.98, botTorsoR * 1.2, 0.44, 16),
      primaryClothMat,
    )
    daoSkirt.position.y = 0.68
    daoSkirt.scale.set(1.05, 1.0, 0.88)
    torsoGroup.add(daoSkirt)
  } else if (app.clothing_style === 'tay_brocade_musician') {
    // Woven brocade collar & belt over natural hemp undershirt
    const brocadeBelt = new THREE.Mesh(
      new THREE.CylinderGeometry(botTorsoR * 1.04, botTorsoR * 1.04, 0.12, 16),
      crimsonMat,
    )
    brocadeBelt.position.y = 0.9
    brocadeBelt.scale.set(1.06, 1.0, 0.94)
    torsoGroup.add(brocadeBelt)
  }

  // ── 3. ARTICULATED ARMS, SLEEVES, HANDS & HELD 3D OCCUPATIONAL PROPS ──
  const shoulderX = topTorsoR * 1.06 + 0.11 * limbScale
  const buildArm = (side: -1 | 1): THREE.Group => {
    const armPivot = new THREE.Group()
    armPivot.position.set(side * shoulderX, 1.4, 0)

    const sleeveMat =
      app.clothing_style === 'tay_brocade_musician' ? secondaryClothMat : primaryClothMat
    const upperSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11 * limbScale, 0.1 * limbScale, 0.26, 10),
      sleeveMat,
    )
    upperSleeve.position.set(0, -0.12, 0)
    upperSleeve.castShadow = true
    armPivot.add(upperSleeve)

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.082 * limbScale, 0.22, 6, 8),
      app.clothing_style === 'temple_ao_dai_robe' || app.clothing_style === 'tay_indigo_tunic'
        ? primaryClothMat
        : skinMat,
    )
    forearm.position.set(0, -0.32, 0.04)
    forearm.rotation.x = -0.25
    armPivot.add(forearm)

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.088 * limbScale, 10, 8),
      skinMat,
    )
    hand.position.set(0, -0.46, 0.1)
    armPivot.add(hand)

    // Attach persona-specific held 3D prop to the right hand (side === 1)
    if (side === 1) {
      const propGroup = new THREE.Group()
      propGroup.position.set(0, -0.46, 0.16)

      if (app.clothing_style === 'tay_indigo_tunic') {
        // Porcelain Shan Tuyết teapot on a small bamboo tray
        const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.03, 12), bambooMat)
        const pot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), whiteMat)
        pot.position.y = 0.09
        propGroup.add(tray, pot)
      } else if (app.clothing_style === 'hydro_engineer_vest') {
        // Engineer's clipboard with white telemetry sheet
        const board = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.03), darkWoodMat)
        board.rotation.x = -0.6
        const paper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.036), whiteMat)
        paper.rotation.x = -0.6
        propGroup.add(board, paper)
      } else if (app.clothing_style === 'barista_apron_blouse') {
        // Copper pour-over coffee kettle
        const kettle = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.22, 10),
          new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.5, roughness: 0.35 }),
        )
        kettle.position.y = 0.08
        propGroup.add(kettle)
      } else if (app.clothing_style === 'boat_captain_vest') {
        // Carved wooden boatman's oar / paddle (Mái chèo gỗ)
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 8), bambooMat)
        shaft.position.set(0.04, 0.18, 0.05)
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.035), darkWoodMat)
        blade.position.set(0.04, -0.38, 0.05)
        propGroup.add(shaft, blade)
      } else if (app.clothing_style === 'temple_ao_dai_robe') {
        // Tall carved wooden dragon-head walking staff with hanging red lantern tassel
        const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 1.68, 8), darkWoodMat)
        staff.position.set(0.05, 0.28, 0.08)
        const crook = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 6, 12), goldMat)
        crook.position.set(0.05, 1.12, 0.12)
        const miniLantern = new THREE.Mesh(
          new THREE.SphereGeometry(0.075, 8, 8),
          new THREE.MeshStandardMaterial({
            color: '#ef4444',
            emissive: '#ff4500',
            emissiveIntensity: 0.7,
          }),
        )
        miniLantern.position.set(0.05, 0.96, 0.2)
        propGroup.add(staff, crook, miniLantern)
      } else if (app.clothing_style === 'baker_bib_apron') {
        // Round woven bamboo winnowing tray (Mẹt bánh ngô) piled with golden corn cakes
        const metTray = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.25, 0.045, 14),
          bambooMat,
        )
        metTray.position.set(-0.14, 0.04, 0.12)
        propGroup.add(metTray)
        for (const [cx, cz] of [
          [-0.14, 0.12],
          [-0.23, 0.08],
          [-0.05, 0.08],
          [-0.18, 0.2],
          [-0.09, 0.2],
        ]) {
          const cake = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), goldMat)
          cake.scale.set(1.1, 0.55, 1.1)
          cake.position.set(cx, 0.08, cz)
          propGroup.add(cake)
        }
      } else if (app.clothing_style === 'red_dao_embroidered') {
        // Woven bamboo basket of red medicinal forest flowers & herbs
        const herbBasket = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.12, 0.18, 10),
          bambooMat,
        )
        const redHerb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), crimsonMat)
        redHerb.position.y = 0.1
        propGroup.add(herbBasket, redHerb)
      } else if (app.clothing_style === 'tay_brocade_musician') {
        // Long-necked Đàn Tính gourd lute (Đàn Tính Tày)
        const gourdBody = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), bambooMat)
        gourdBody.position.set(-0.08, 0.05, 0.08)
        const luteNeck = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.026, 0.95, 8),
          darkWoodMat,
        )
        luteNeck.position.set(-0.22, 0.42, 0.12)
        luteNeck.rotation.z = 0.35
        const redTassel = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 6), crimsonMat)
        redTassel.position.set(-0.36, 0.78, 0.14)
        propGroup.add(gourdBody, luteNeck, redTassel)
      }

      armPivot.add(propGroup)
    }

    return armPivot
  }

  const leftArm = buildArm(-1)
  const rightArm = buildArm(1)
  bodyGroup.add(leftArm, rightArm)

  // ── 4. EXPRESSIVE STUDIO GHIBLI / NINTENDO HEAD, FACE, HAIR & CUSTOM 3D HAT ──
  const headGroup = new THREE.Group()
  headGroup.position.set(0, 1.82, 0)
  bodyGroup.add(headGroup)

  const headScaleX = 0.94 + (ws - 1.0) * 0.28
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.31, 18, 16), skinMat)
  headMesh.scale.set(headScaleX, 1.0, 0.96)
  headMesh.castShadow = true
  headGroup.add(headMesh)

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 8), skinMat)
    ear.scale.set(0.65, 1.05, 0.8)
    ear.position.set(side * 0.3 * headScaleX, -0.01, -0.02)
    headGroup.add(ear)
  }

  // Sculpted button nose on +Z face
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), skinMat)
  nose.position.set(0, -0.015, 0.3)
  headGroup.add(nose)

  // Expressive glossy dark eyes with white catchlights, arched eyebrows & rosy Ghibli cheek blush
  const eyeDarkMat = new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.2 })
  const blushMat = new THREE.MeshStandardMaterial({
    color: '#fb7185',
    roughness: 0.75,
    transparent: true,
    opacity: 0.65,
  })
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), eyeDarkMat)
    eye.scale.set(0.9, 1.15, 0.6)
    eye.position.set(side * 0.11 * headScaleX, 0.035, 0.278)
    headGroup.add(eye)

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), whiteMat)
    catchlight.position.set(side * 0.11 * headScaleX + 0.014, 0.052, 0.3)
    headGroup.add(catchlight)

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.024, 0.025), hairMat)
    brow.position.set(side * 0.11 * headScaleX, 0.115, 0.282)
    brow.rotation.z = side * -0.08
    headGroup.add(brow)

    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), blushMat)
    blush.scale.set(1.25, 0.72, 0.4)
    blush.position.set(side * 0.18 * headScaleX, -0.045, 0.25)
    headGroup.add(blush)
  }

  // Eyeglasses for Kiên Kỹ Sư
  if (app.has_glasses) {
    for (const side of [-1, 1]) {
      const frameRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.068, 0.011, 6, 14),
        silverMat,
      )
      frameRim.position.set(side * 0.11 * headScaleX, 0.035, 0.295)
      headGroup.add(frameRim)
    }
    const bridgeBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.014, 0.014), silverMat)
    bridgeBar.position.set(0, 0.04, 0.3)
    headGroup.add(bridgeBar)
  }

  // ── 5. 3D HAIRSTYLE & HAIR LENGTH GEOMETRY (`short` / `medium` / `long`) ──
  // Upper/back cranial hair cap
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.322, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  )
  hairCap.scale.set(headScaleX * 1.02, 1.02, 1.02)
  hairCap.rotation.x = -0.28
  hairGroupAdd(headGroup, hairCap)

  // Sculpted front bangs framing the forehead
  for (const bx of [-0.12, 0, 0.12]) {
    const bangLock = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), hairMat)
    bangLock.scale.set(0.85, 0.65, 0.55)
    bangLock.position.set(bx * headScaleX, 0.18, 0.24)
    headGroup.add(bangLock)
  }

  if (app.hair_style === 'long_twin_braids') {
    // Long back hair cape + two long segmented front-shoulder braids with crimson ribbon ties
    const backCape = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.15), hairMat)
    backCape.position.set(0, -0.24, -0.22)
    headGroup.add(backCape)

    for (const side of [-1, 1]) {
      for (let seg = 0; seg < 6; seg++) {
        const bead = new THREE.Mesh(
          new THREE.SphereGeometry(0.068 - seg * 0.005, 8, 8),
          hairMat,
        )
        bead.position.set(
          side * (0.23 * headScaleX + seg * 0.012),
          -0.06 - seg * 0.095,
          0.12 + seg * 0.018,
        )
        headGroup.add(bead)
      }
      const ribbonTie = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), crimsonMat)
      ribbonTie.position.set(side * (0.29 * headScaleX), -0.56, 0.22)
      headGroup.add(ribbonTie)
    }
  } else if (app.hair_style === 'wavy_bob') {
    // Bouncy shoulder-length wavy bob clusters framing cheeks & nape
    for (const [wx, wy, wz] of [
      [-0.27, -0.06, 0.08],
      [0.27, -0.06, 0.08],
      [-0.28, -0.18, -0.04],
      [0.28, -0.18, -0.04],
      [-0.18, -0.2, -0.22],
      [0.18, -0.2, -0.22],
      [0.0, -0.22, -0.25],
    ]) {
      const bobWave = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), hairMat)
      bobWave.scale.set(0.85, 1.15, 0.95)
      bobWave.position.set(wx * headScaleX, wy, wz)
      headGroup.add(bobWave)
    }
  } else if (app.hair_style === 'high_bun_with_tendrils') {
    // Cheek tendrils + large braided high bun pinned with a carved bamboo stick
    for (const side of [-1, 1]) {
      const tendril = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.16, 4, 8), hairMat)
      tendril.position.set(side * 0.27 * headScaleX, -0.08, 0.14)
      headGroup.add(tendril)
    }
    const highBun = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10), hairMat)
    highBun.position.set(0, 0.34, -0.1)
    headGroup.add(highBun)

    const hairPin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.44, 6), bambooMat)
    hairPin.rotation.z = Math.PI * 0.45
    hairPin.position.set(0, 0.35, -0.1)
    headGroup.add(hairPin)
  } else if (app.hair_style === 'short_side_part') {
    // Crisp side-parted short crop with sideburns
    for (const side of [-1, 1]) {
      const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.09), hairMat)
      sideburn.position.set(side * 0.29 * headScaleX, 0.02, 0.06)
      headGroup.add(sideburn)
    }
  } else if (app.hair_style === 'cropped_captain_with_mustache') {
    // Thick salt-and-pepper side fringe + full handlebar captain's mustache
    for (const side of [-1, 1]) {
      const sideFringe = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), hairMat)
      sideFringe.position.set(side * 0.28 * headScaleX, 0.02, -0.05)
      headGroup.add(sideFringe)

      const mustacheLobe = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.034, 0.095, 4, 8),
        hairMat,
      )
      mustacheLobe.rotation.z = Math.PI * 0.5 + side * -0.25
      mustacheLobe.position.set(side * 0.068, -0.062, 0.295)
      headGroup.add(mustacheLobe)
    }
  } else if (app.hair_style === 'elder_topknot_and_long_beard') {
    // Flowing silver-white scholar's beard (0.48m long) + mustache + temple locks
    for (const side of [-1, 1]) {
      const templeLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.22, 4, 8), hairMat)
      templeLock.position.set(side * 0.27 * headScaleX, -0.1, 0.08)
      headGroup.add(templeLock)
    }
    const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.06), hairMat)
    mustache.position.set(0, -0.065, 0.29)
    headGroup.add(mustache)

    const longBeard = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.48, 12), hairMat)
    longBeard.rotation.x = Math.PI + 0.15
    longBeard.position.set(0, -0.32, 0.23)
    headGroup.add(longBeard)
  } else if (app.hair_style === 'ponytail_with_headband') {
    // Swinging rear ponytail tied with a crimson cord
    const tieRing = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), crimsonMat)
    tieRing.position.set(0, 0.02, -0.31)
    const ponytail = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.42, 10), hairMat)
    ponytail.rotation.x = Math.PI * 0.72
    ponytail.position.set(0, -0.14, -0.44)
    headGroup.add(tieRing, ponytail)
  }

  // ── 6. 8 CUSTOM 3D REGIONAL & OCCUPATIONAL HATS ──
  const hatGroup = new THREE.Group()
  headGroup.add(hatGroup)

  if (app.hat_type === 'tay_indigo_headscarf') {
    // Wrapped Tày indigo fabric turban with crimson-gold brocade band
    const turbanRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.275 * headScaleX, 0.095, 10, 22),
      hatMat,
    )
    turbanRing.rotation.x = Math.PI * 0.5 - 0.15
    turbanRing.position.set(0, 0.2, -0.02)
    const brocadeBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.33 * headScaleX, 0.33 * headScaleX, 0.055, 18),
      secondaryClothMat,
    )
    brocadeBand.position.set(0, 0.17, 0)
    hatGroup.add(turbanRing, brocadeBand)
  } else if (app.hat_type === 'engineer_hard_hat') {
    // Domed safety-yellow hydroelectric engineer hard hat with visor & front headlamp badge
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.345 * headScaleX, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hatMat,
    )
    dome.position.set(0, 0.08, 0)
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36 * headScaleX, 0.39 * headScaleX, 0.04, 18),
      hatMat,
    )
    visor.position.set(0, 0.1, 0.04)
    const topRidge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.52), hatMat)
    topRidge.position.set(0, 0.39, 0)
    const badgeLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), silverMat)
    badgeLamp.rotation.x = Math.PI * 0.5
    badgeLamp.position.set(0, 0.22, 0.34)
    hatGroup.add(dome, visor, topRidge, badgeLamp)
  } else if (app.hat_type === 'artist_beret') {
    // Jauntily tilted terracotta-raspberry beret with dark headband rim & top stem
    const beretWrap = new THREE.Group()
    beretWrap.position.set(0.04, 0.24, -0.02)
    beretWrap.rotation.set(-0.14, 0, -0.26)
    const beretDisc = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), hatMat)
    beretDisc.scale.set(1.05, 0.42, 1.05)
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.08, 6), hatMat)
    stem.position.y = 0.16
    beretWrap.add(beretDisc, stem)
    hatGroup.add(beretWrap)
  } else if (app.hat_type === 'captain_non_la') {
    // Wide-brimmed weathered bamboo Nón Lá with concentric bamboo ribs
    const nonCone = new THREE.Mesh(new THREE.ConeGeometry(0.66, 0.36, 22), hatMat)
    nonCone.position.set(0, 0.32, 0)
    hatGroup.add(nonCone)
    for (const [r, ry] of [
      [0.64, 0.15],
      [0.44, 0.26],
    ]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(r, 0.015, 6, 22), darkWoodMat)
      rib.rotation.x = Math.PI * 0.5
      rib.position.set(0, ry, 0)
      hatGroup.add(rib)
    }
  } else if (app.hat_type === 'traditional_khan_xep') {
    // 3-tiered pleated crimson & ebony silk Khăn Xếp turban with golden forehead emblem
    for (let tier = 0; tier < 3; tier++) {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(
          (0.34 - tier * 0.018) * headScaleX,
          (0.33 - tier * 0.018) * headScaleX,
          0.085,
          18,
        ),
        tier % 2 === 0 ? hatMat : pantsMat,
      )
      ring.position.set(0, 0.15 + tier * 0.072, 0)
      hatGroup.add(ring)
    }
    const browJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), goldMat)
    browJewel.position.set(0, 0.2, 0.34)
    hatGroup.add(browJewel)
  } else if (app.hat_type === 'baker_kerchief') {
    // Saffron-gold baker's bandana kerchief with twin knotted ties at the back
    const headband = new THREE.Mesh(
      new THREE.TorusGeometry(0.305 * headScaleX, 0.068, 8, 20),
      hatMat,
    )
    headband.rotation.x = Math.PI * 0.5 - 0.22
    headband.position.set(0, 0.17, 0)
    hatGroup.add(headband)
    for (const side of [-1, 1]) {
      const knotEar = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 6), hatMat)
      knotEar.position.set(side * 0.09, 0.24, -0.34)
      knotEar.rotation.set(-0.8, 0, side * -0.45)
      hatGroup.add(knotEar)
    }
  } else if (app.hat_type === 'red_dao_headdress') {
    // Dramatic oversized Dao Đỏ crimson embroidered headdress with wool pom-pom halo
    const crownBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.24, 0.56),
      hatMat,
    )
    crownBox.position.set(0, 0.28, -0.04)
    crownBox.rotation.x = -0.15
    hatGroup.add(crownBox)

    const whiteStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.055, 0.58),
      whiteMat,
    )
    whiteStripe.position.set(0, 0.28, -0.04)
    whiteStripe.rotation.x = -0.15
    hatGroup.add(whiteStripe)

    for (let p = -3; p <= 3; p++) {
      const pom = new THREE.Mesh(
        new THREE.SphereGeometry(0.058, 8, 8),
        p % 2 === 0 ? crimsonMat : whiteMat,
      )
      pom.position.set(p * 0.1, 0.29, 0.26 - Math.abs(p) * 0.03)
      hatGroup.add(pom)
    }
  } else if (app.hat_type === 'tay_bamboo_hat') {
    // Domed woven split-bamboo mountain hat with indigo cloth rim
    const domeHat = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      hatMat,
    )
    domeHat.position.set(0, 0.06, 0)
    const indigoRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.51, 0.025, 8, 22),
      primaryClothMat,
    )
    indigoRim.rotation.x = Math.PI * 0.5
    indigoRim.position.set(0, 0.14, 0)
    hatGroup.add(domeHat, indigoRim)
  }

  // Ground activity cadence aura ring (2.36m outer diameter — proportional to 1.5x character scale & fits inside 4.2m driveways)
  const auraGeo = new THREE.RingGeometry(0.88, 1.18, 24)
  auraGeo.rotateX(-Math.PI / 2)
  const auraMat = new THREE.MeshBasicMaterial({
    color: STATE_RING_COLORS[persona.activity_state] ?? 0x34d399,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.8,
  })
  const auraRing = new THREE.Mesh(auraGeo, auraMat)
  auraRing.position.y = 0.025
  root.add(auraRing)

  // Floating Canvas Sprite Badge above avatar (raised above 1.5x boosted character hats)
  const badgeCanvas = document.createElement('canvas')
  badgeCanvas.width = 512
  badgeCanvas.height = 112
  drawBadgeCanvas(badgeCanvas, persona)
  const badgeTexture = new THREE.CanvasTexture(badgeCanvas)
  badgeTexture.needsUpdate = true

  const spriteMat = new THREE.SpriteMaterial({
    map: badgeTexture,
    transparent: true,
    depthTest: true,
  })
  const sprite = new THREE.Sprite(spriteMat)
  sprite.name = 'PersonaBadgeSprite'
  sprite.position.set(0, 3.95, 0)
  sprite.scale.set(5.2, 1.15, 1)
  root.add(sprite)

  // Phase 2.10 Pre-Allocated Fixed-Capacity 3D Waypoint Trail Buffer (Zero Per-Frame VBO Re-Allocation)
  const trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3)
  trailPositions[0] = persona.current_x
  trailPositions[1] = persona.current_y + 0.65
  trailPositions[2] = persona.current_z
  trailPositions[3] = persona.current_x
  trailPositions[4] = persona.current_y + 0.65
  trailPositions[5] = persona.current_z
  const trailAttr = new THREE.BufferAttribute(trailPositions, 3)
  trailAttr.setUsage(THREE.DynamicDrawUsage)
  const lineGeo = new THREE.BufferGeometry()
  lineGeo.setAttribute('position', trailAttr)
  lineGeo.setDrawRange(0, 2)
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(persona.identity.avatar_color),
    transparent: true,
    opacity: 0.65,
  })
  const pathLine = new THREE.Line(lineGeo, lineMat)

  return {
    root,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    auraRing,
    badgeSprite: sprite,
    badgeCanvas,
    badgeTexture,
    pathLine,
    trailPositions,
    trailAttr,
    lastBadgeKey: '',
    lastWaypointKey: '',
  }
}

function hairGroupAdd(parent: THREE.Group, mesh: THREE.Object3D): void {
  parent.add(mesh)
}

export interface AgentSimulationHandle {
  group: THREE.Group
  update: (
    elapsedSec: number,
    dtSec: number,
    cameraPosition?: THREE.Vector3,
    selectedPersonaId?: string | null,
  ) => void
  syncFromServerFrame: (frame: WorldSyncFrame3D) => void
  triggerGlobal5MinSyncNow: () => WorldSyncFrame3D
  setTimeScale: (scale: number) => void
  getSnapshot: () => WorldSyncFrame3D
}

export function buildNaHangAgentAvatars(
  sampler: NaHangHeightSampler,
  showBadges = true,
): AgentSimulationHandle {
  const group = new THREE.Group()
  group.name = 'NaHangPersonaAvatars3D'

  const personas = createInitialPersonas(sampler)
  const rigs = new Map<string, AvatarRig>()
  const lastRetrievalSimTime = new Map<string, number>()

  for (const p of personas) {
    const rig = createVillagerRig(p)
    const badge = rig.root.getObjectByName('PersonaBadgeSprite')
    if (badge) badge.visible = showBadges
    rig.pathLine.visible = showBadges
    rig.root.position.set(p.current_x, p.current_y, p.current_z)
    rig.root.rotation.y = p.identity.appearance?.initial_facing_yaw ?? 0
    group.add(rig.root)
    group.add(rig.pathLine)
    rigs.set(p.identity.persona_id, rig)
    lastRetrievalSimTime.set(p.identity.persona_id, 0)
  }

  let frameId = 1
  let simElapsedSec = 0
  let mapRefreshIntervalSec = 300
  let lastGlobalRefreshSimSec = 0
  let timeScale = 1
  let globalSyncCount = 1
  let lastGlobalSyncTriggered = false

  const rotateDestination = (p: PersonaState3D, stepOffset: number) => {
    const idx =
      (stepOffset + p.retrieval_count + p.identity.persona_id.charCodeAt(0)) %
      LANDMARKS.length
    let nextLm = LANDMARKS[idx]
    if (nextLm.id === p.current_landmark_id) {
      nextLm = LANDMARKS[(idx + 1) % LANDMARKS.length]
    }
    p.target_landmark_id = nextLm.id
    p.waypoints_3d = buildRoadWaypoints(sampler, p.current_x, p.current_z, nextLm.id)
    const states: ActivityState3D[] = [
      'routine',
      'commuting',
      'exploring',
      'socializing',
    ]
    p.activity_state = states[(p.retrieval_count + idx) % states.length]
    p.retrieval_cadence_s = CADENCE_BY_STATE[p.activity_state]
    p.current_action = `Walking along QL279 to ${nextLm.name}`
  }

  const updateRigVisuals = (
    p: PersonaState3D,
    rig: AvatarRig,
    elapsedSec: number,
    isMoving: boolean,
    cameraPosition?: THREE.Vector3,
    selectedPersonaId?: string | null,
  ) => {
    rig.root.position.set(p.current_x, p.current_y, p.current_z)
    const phase = p.identity.persona_id.charCodeAt(0) * 0.4
    const swing = isMoving ? Math.sin(elapsedSec * 7.2 + phase) * 0.52 : Math.sin(elapsedSec * 2.0 + phase) * 0.08
    rig.leftLeg.rotation.x = swing
    rig.rightLeg.rotation.x = -swing
    rig.leftArm.rotation.x = -swing * 0.78
    rig.rightArm.rotation.x = swing * 0.65 - 0.18
    rig.headGroup.rotation.y = Math.sin(elapsedSec * 1.6 + phase) * 0.12
    rig.headGroup.rotation.z = Math.cos(elapsedSec * 2.1 + phase) * 0.04

    const isSelected = selectedPersonaId === p.identity.persona_id
    const ringMat = rig.auraRing.material as THREE.MeshBasicMaterial
    ringMat.color.setHex(
      isSelected ? 0xfbbf24 : (STATE_RING_COLORS[p.activity_state] ?? 0x34d399),
    )
    const ringScale = isSelected ? 1.28 + Math.sin(elapsedSec * 5.2) * 0.08 : 1.0
    rig.auraRing.scale.setScalar(ringScale)

    // Phase 2.9 3-Tier Distance LOD for in-world badges
    let lodTier: BadgeLodTier = 'near'
    if (cameraPosition && !isSelected) {
      const camDist = Math.hypot(
        cameraPosition.x - p.current_x,
        cameraPosition.y - p.current_y,
        cameraPosition.z - p.current_z,
      )
      if (camDist > 220) {
        lodTier = 'far'
      } else if (camDist > 65) {
        lodTier = 'mid'
      }
    }

    if (lodTier === 'far') {
      rig.badgeSprite.scale.set(3.6, 0.85, 1)
    } else if (lodTier === 'mid') {
      rig.badgeSprite.scale.set(4.6, 1.05, 1)
    } else {
      rig.badgeSprite.scale.set(isSelected ? 5.6 : 5.2, isSelected ? 1.24 : 1.15, 1)
    }

    const badgeKey = `${lodTier}|${isSelected ? 1 : 0}|${p.current_emoji}|${p.retrieval_cadence_s}|${p.activity_state}|${p.current_action}|${p.active_dialogue.length}`
    if (badgeKey !== rig.lastBadgeKey) {
      drawBadgeCanvas(rig.badgeCanvas, p, lodTier, isSelected)
      rig.badgeTexture.needsUpdate = true
      rig.lastBadgeKey = badgeKey
    }

    // Phase 2.10 In-Place Trail Buffer Update (Zero GC / Zero VBO Disposal)
    const wpCount = Math.min(MAX_TRAIL_POINTS - 1, p.waypoints_3d.length)
    if (showBadges && wpCount >= 1) {
      const firstWp = p.waypoints_3d[0]
      const wpKey = `${wpCount}|${p.target_landmark_id ?? ''}|${firstWp.x},${firstWp.z}`
      rig.trailPositions[0] = p.current_x
      rig.trailPositions[1] = p.current_y + 0.65
      rig.trailPositions[2] = p.current_z
      if (wpKey !== rig.lastWaypointKey) {
        for (let wIdx = 0; wIdx < wpCount; wIdx++) {
          const wp = p.waypoints_3d[wIdx]
          const base = (wIdx + 1) * 3
          rig.trailPositions[base] = wp.x
          rig.trailPositions[base + 1] = sampler.getWalkableSurfaceHeight(wp.x, wp.z) + 0.65
          rig.trailPositions[base + 2] = wp.z
        }
        rig.pathLine.geometry.setDrawRange(0, wpCount + 1)
        rig.lastWaypointKey = wpKey
      }
      rig.trailAttr.needsUpdate = true
      rig.pathLine.visible = true
    } else {
      rig.pathLine.visible = false
    }
  }

  const update = (
    elapsedSec: number,
    dtSec: number,
    cameraPosition?: THREE.Vector3,
    selectedPersonaId?: string | null,
  ) => {
    const clampedDt = Math.min(0.25, Math.max(0.001, dtSec))
    const simDt = clampedDt * timeScale
    simElapsedSec += simDt
    lastGlobalSyncTriggered = false

    // 1. Check 5-minute (300s) Whole-Map Refresh Cycle
    if (simElapsedSec - lastGlobalRefreshSimSec >= mapRefreshIntervalSec) {
      lastGlobalRefreshSimSec = simElapsedSec
      globalSyncCount += 1
      lastGlobalSyncTriggered = true
      personas.forEach((p, idx) => {
        p.retrieval_count += 1
        lastRetrievalSimTime.set(p.identity.persona_id, simElapsedSec)
        if (p.waypoints_3d.length === 0) {
          rotateDestination(p, idx)
        }
      })
    }

    // 2. Advance each persona along their 3D waypoints & check per-persona adaptive retrieval clock
    const walkSpeedMps = 4.2
    personas.forEach((p, idx) => {
      const lastRet = lastRetrievalSimTime.get(p.identity.persona_id) ?? 0
      if (simElapsedSec - lastRet >= p.retrieval_cadence_s) {
        p.retrieval_count += 1
        lastRetrievalSimTime.set(p.identity.persona_id, simElapsedSec)
        if (p.waypoints_3d.length === 0) {
          rotateDestination(p, idx)
        }
      }

      let isMoving = false
      // Preserve initial greeting pose & camera-facing orientation during the initial static frame (simElapsedSec <= 0.1s)
      if (simElapsedSec > 0.1 && p.waypoints_3d.length > 0) {
        const wp = p.waypoints_3d[0]
        const dx = wp.x - p.current_x
        const dz = wp.z - p.current_z
        const dist = Math.hypot(dx, dz)
        const stepDist = walkSpeedMps * simDt
        if (dist <= stepDist || dist < 0.4) {
          p.current_x = wp.x
          p.current_z = wp.z
          p.current_y = Number(sampler.getWalkableSurfaceHeight(wp.x, wp.z).toFixed(2))
          if (wp.landmark_id) {
            const lm = findLandmark(wp.landmark_id)
            p.current_landmark_id = lm.id
            p.current_landmark_name = lm.name
          }
          p.waypoints_3d.shift()
          if (p.waypoints_3d.length === 0) {
            rotateDestination(p, idx + 1)
          }
        } else {
          isMoving = true
          const r = stepDist / dist
          p.current_x = Number((p.current_x + dx * r).toFixed(2))
          p.current_z = Number((p.current_z + dz * r).toFixed(2))
          p.current_y = Number(
            sampler.getWalkableSurfaceHeight(p.current_x, p.current_z).toFixed(2),
          )
          const rig = rigs.get(p.identity.persona_id)
          if (rig) {
            rig.root.rotation.y = Math.atan2(dx, dz)
          }
        }
      }

      const rig = rigs.get(p.identity.persona_id)
      if (rig) {
        updateRigVisuals(p, rig, elapsedSec, isMoving, cameraPosition, selectedPersonaId)
      }
    })
  }

  const syncFromServerFrame = (frame: WorldSyncFrame3D) => {
    frameId = frame.frame_id
    mapRefreshIntervalSec = frame.map_refresh_interval_s
    timeScale = frame.time_scale
    globalSyncCount = frame.global_sync_count
    lastGlobalSyncTriggered = frame.last_global_sync_triggered
    lastGlobalRefreshSimSec =
      simElapsedSec - (frame.map_refresh_interval_s - frame.seconds_until_map_refresh)

    frame.personas.forEach((srvP) => {
      const localP = personas.find(
        (lp) => lp.identity.persona_id === srvP.identity.persona_id,
      )
      if (localP) {
        localP.current_x = srvP.current_x
        localP.current_z = srvP.current_z
        localP.current_y = Number(
          sampler.getWalkableSurfaceHeight(srvP.current_x, srvP.current_z).toFixed(2),
        )
        localP.current_landmark_id = srvP.current_landmark_id
        localP.current_landmark_name = srvP.current_landmark_name
        localP.activity_state = srvP.activity_state
        localP.current_action = srvP.current_action
        localP.current_emoji = srvP.current_emoji
        localP.waypoints_3d = srvP.waypoints_3d
        localP.retrieval_cadence_s = srvP.retrieval_cadence_s
        localP.retrieval_count = srvP.retrieval_count
        localP.recent_memories = srvP.recent_memories
        localP.active_dialogue = srvP.active_dialogue
      }
    })
  }

  const triggerGlobal5MinSyncNow = (): WorldSyncFrame3D => {
    lastGlobalRefreshSimSec = simElapsedSec
    globalSyncCount += 1
    lastGlobalSyncTriggered = true
    frameId += 1
    personas.forEach((p, idx) => {
      p.retrieval_count += 1
      lastRetrievalSimTime.set(p.identity.persona_id, simElapsedSec)
      rotateDestination(p, idx + globalSyncCount)
    })
    return getSnapshot()
  }

  const setTimeScale = (scale: number) => {
    timeScale = Math.max(1, Math.min(120, scale))
  }

  const getSnapshot = (): WorldSyncFrame3D => {
    const rem = Math.max(
      0,
      mapRefreshIntervalSec - (simElapsedSec - lastGlobalRefreshSimSec),
    )
    return {
      frame_id: frameId,
      sim_time: new Date().toISOString(),
      map_refresh_interval_s: mapRefreshIntervalSec,
      seconds_until_map_refresh: Number(rem.toFixed(1)),
      time_scale: timeScale,
      global_sync_count: globalSyncCount,
      last_global_sync_triggered: lastGlobalSyncTriggered,
      personas: personas.map((p) => ({ ...p })),
    }
  }

  return {
    group,
    update,
    syncFromServerFrame,
    triggerGlobal5MinSyncNow,
    setTimeScale,
    getSnapshot,
  }
}
