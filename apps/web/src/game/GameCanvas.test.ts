import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('phaser', () => ({ default: {} }))

import {
  AVAILABLE_CHARACTER_SPRITES,
  computeCanvasViewportSize,
  resolveAgentSpriteKey,
  resolveSpriteTextureBinding,
  resolveUsedTilesetsForLayer,
  syncAgentLabelIfDirty,
} from './GameCanvas'

describe('GameCanvas Phaser 3 runtime optimizations', () => {
  it('syncAgentLabelIfDirty avoids redundant setText and setPosition calls on stationary frames', () => {
    const label = {
      x: 100,
      y: 200,
      text: '☕',
      setPosition: vi.fn(function (this: { x: number; y: number }, x: number, y: number) {
        this.x = x
        this.y = y
      }),
      setText: vi.fn(function (this: { text: string }, value: string) {
        this.text = value
      }),
    }

    // Identical position & text -> 0 Phaser calls
    const resSame = syncAgentLabelIfDirty(label, 100, 200, '☕')
    expect(resSame).toEqual({ moved: false, textUpdated: false })
    expect(label.setPosition).not.toHaveBeenCalled()
    expect(label.setText).not.toHaveBeenCalled()

    // Position moves, text stays identical -> setPosition only (no Canvas2D re-rasterization)
    const resMove = syncAgentLabelIfDirty(label, 112, 200, '☕')
    expect(resMove).toEqual({ moved: true, textUpdated: false })
    expect(label.setPosition).toHaveBeenCalledTimes(1)
    expect(label.setText).not.toHaveBeenCalled()

    // Text changes -> setText called once
    const resText = syncAgentLabelIfDirty(label, 112, 200, '📚')
    expect(resText).toEqual({ moved: false, textUpdated: true })
    expect(label.setPosition).toHaveBeenCalledTimes(1)
    expect(label.setText).toHaveBeenCalledTimes(1)
    expect(label.text).toBe('📚')
  })

  it('computeCanvasViewportSize sizes the canvas to the viewport instead of 4300x2800', () => {
    expect(computeCanvasViewportSize(1024, 640)).toEqual({ width: 1024, height: 640 })
    expect(computeCanvasViewportSize(0, 0)).toEqual({ width: 1280, height: 720 })
  })

  it('resolveUsedTilesetsForLayer prunes unused tilesets on synthetic multi-tileset layers', () => {
    const candidates = [
      { name: 'ground', firstgid: 1, total: 100 },
      { name: 'props', firstgid: 101, total: 50 },
      { name: 'unused', firstgid: 151, total: 50 },
    ]
    const layerData = {
      data: [
        [{ index: 0 }, { index: 12 }, { index: 110 }],
        [{ index: 4 }, { index: 0 }, { index: 0 }],
      ],
    }
    const resolved = resolveUsedTilesetsForLayer(layerData, candidates)
    expect(resolved.map((ts) => ts.name)).toEqual(['ground', 'props'])
  })

  const realMapPath = path.resolve(
    __dirname,
    '../../../api/static_dirs/assets/the_ville/visuals/the_ville_jan7.json',
  )

  it.runIf(fs.existsSync(realMapPath))(
    'resolveUsedTilesetsForLayer prunes unused tilesets on the real the_ville_jan7.json tilemap',
    () => {
      const raw = JSON.parse(fs.readFileSync(realMapPath, 'utf8')) as {
      width: number
      height: number
      tilesets: Array<{ name: string; firstgid: number; tilecount: number }>
      layers: Array<{ name: string; type: string; data?: number[] }>
    }

    const candidates = raw.tilesets.map((ts) => ({
      name: ts.name,
      firstgid: ts.firstgid,
      total: ts.tilecount,
    }))

    const visualLayers = [
      'Bottom Ground',
      'Exterior Ground',
      'Exterior Decoration L1',
      'Exterior Decoration L2',
      'Interior Ground',
      'Wall',
      'Interior Furniture L1',
      'Interior Furniture L2 ',
      'Foreground L1',
      'Foreground L2',
    ]

    let totalResolved = 0
    for (const layerName of visualLayers) {
      const layer = raw.layers.find((l) => l.name === layerName)
      expect(layer?.data).toBeDefined()
      const data = layer!.data!
      // Wrap 1D Tiled GID array into 2D Phaser Tile-like rows
      const rows: Array<Array<{ index: number }>> = []
      for (let r = 0; r < raw.height; r++) {
        const row: Array<{ index: number }> = []
        const base = r * raw.width
        for (let c = 0; c < raw.width; c++) {
          row.push({ index: data[base + c] & 0x1fffffff })
        }
        rows.push(row)
      }

      const resolved = resolveUsedTilesetsForLayer({ data: rows }, candidates)
      totalResolved += resolved.length

      // Verify every single non-zero tile in this layer belongs to a resolved tileset
      for (let i = 0; i < data.length; i++) {
        const gid = data[i] & 0x1fffffff
        if (gid === 0) continue
        const covered = resolved.some((ts) => gid >= ts.firstgid && gid < ts.firstgid + ts.total)
        expect(covered).toBe(true)
      }
    }

      // Previously 9 * 15 + 2 = 137 tileset bindings; pruned down to 42 exact bindings
      expect(totalResolved).toBe(42)
    },
  )

  it('resolveAgentSpriteKey maps named and custom agents deterministically to character spritesheets', () => {
    expect(resolveAgentSpriteKey('agent-1', 'Maria Lopez')).toBe('Maria_Lopez')
    expect(resolveAgentSpriteKey('Isabella_Rodriguez')).toBe('Isabella_Rodriguez')

    const customA = resolveAgentSpriteKey('tay-01', 'Bà Nông Thị Then')
    const customB = resolveAgentSpriteKey('tay-02', 'Ông Hoàng Văn Mèn')
    expect(AVAILABLE_CHARACTER_SPRITES).toContain(customA)
    expect(AVAILABLE_CHARACTER_SPRITES).toContain(customB)
    // Deterministic across repeated calls
    expect(resolveAgentSpriteKey('tay-01', 'Bà Nông Thị Then')).toBe(customA)
    // Different agents should not collapse to a single hardcoded clone
    const distinctKeys = new Set(
      [
        'Bà Nông Thị Then',
        'Ông Hoàng Văn Mèn',
        'Chị Ma Thị Chàm',
        'Thầy Bàn Văn Lễ',
        'Cụ Triệu Văn Tuyết',
        'Em Nông Văn Sáo',
      ].map((name, idx) => resolveAgentSpriteKey(`villager-${idx}`, name)),
    )
    expect(distinctKeys.size).toBeGreaterThanOrEqual(4)
  })

  it('resolveSpriteTextureBinding uses loaded per-agent atlas and safely falls back to atlas/misa-front', () => {
    const loadedTextures = {
      exists: (k: string) => k === 'Maria_Lopez',
      get: (k: string) => (k === 'Maria_Lopez' ? { has: (f: string) => f === 'down' } : undefined),
    }
    expect(resolveSpriteTextureBinding(loadedTextures, 'Maria_Lopez')).toEqual({
      textureKey: 'Maria_Lopez',
      idleFrame: 'down',
      animPrefix: 'Maria_Lopez',
    })
    expect(resolveSpriteTextureBinding(loadedTextures, 'Missing_Sprite')).toEqual({
      textureKey: 'atlas',
      idleFrame: 'misa-front',
      animPrefix: 'misa',
    })
  })
})
