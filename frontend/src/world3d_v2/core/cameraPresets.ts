/**
 * Camera presets for Na Hang V2 (pure data so the validators can audit terrain clearance:
 * cam.y >= getTerrainHeight(cam.x, cam.z) + 18).
 */
export type CameraPresetId = 'overview' | 'dam' | 'village' | 'spillway' | 'lakeside' | 'valley'

export interface CameraPreset {
  id: CameraPresetId
  label: string
  shortcut: string
  position: [number, number, number]
  target: [number, number, number]
}

export const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'overview', label: 'Toàn cảnh Hồ Na Hang', shortcut: '1', position: [-520, 430, 620], target: [40, 30, -20] },
  { id: 'dam', label: 'Đập thủy điện', shortcut: '2', position: [330, 150, -40], target: [110, 50, 90] },
  { id: 'village', label: 'Bản Nà Hang', shortcut: '3', position: [-40, 95, 300], target: [-120, 20, 455] },
  { id: 'spillway', label: 'Đập tràn & Nhà máy', shortcut: '4', position: [-60, 140, -330], target: [-230, 45, -200] },
  { id: 'lakeside', label: 'Cà phê ven hồ', shortcut: '5', position: [-250, 100, -480], target: [-360, 66, -380] },
  { id: 'valley', label: 'Thung lũng sông Gâm', shortcut: '6', position: [-120, 120, 170], target: [-360, 5, 40] },
]
