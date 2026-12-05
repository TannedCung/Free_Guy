import { useEffect, useRef } from 'react'
import Phaser from 'phaser'
import type { Agent } from '../api/simulations'
import { resolveAssetUrl } from '../config/env'

// Asset base path (served from local /assets in dev or Cloudflare R2 via VITE_ASSET_BASE_URL)
const ASSETS = resolveAssetUrl('/assets/the_ville/visuals')
const CHARACTERS_ASSETS = resolveAssetUrl('/assets/characters')
const TILE_WIDTH = 32
const MIN_CAMERA_ZOOM = 0.25
const MAX_CAMERA_ZOOM = 2.0
const DEFAULT_CANVAS_WIDTH = 1280
const DEFAULT_CANVAS_HEIGHT = 720

/**
 * Canonical 2D character spritesheets available under `/assets/characters/*.png`
 * sharing `/assets/characters/atlas.json` (`down`, `left`, `right`, `up`, `*-walk.000..003`).
 */
export const AVAILABLE_CHARACTER_SPRITES = [
  'Abigail_Chen',
  'Adam_Smith',
  'Arthur_Burton',
  'Ayesha_Khan',
  'Carlos_Gomez',
  'Carmen_Ortiz',
  'Eddy_Lin',
  'Francisco_Lopez',
  'Giorgio_Rossi',
  'Hailey_Johnson',
  'Isabella_Rodriguez',
  'Jane_Moreno',
  'Jennifer_Moore',
  'John_Lin',
  'Klaus_Mueller',
  'Latoya_Williams',
  'Maria_Lopez',
  'Mei_Lin',
  'Rajiv_Patel',
  'Ryan_Park',
  'Sam_Moore',
  'Tamara_Taylor',
  'Tom_Moreno',
  'Wolfgang_Schulz',
  'Yuriko_Yamamoto',
] as const

const CHARACTER_SPRITE_BY_LOWER = new Map<string, string>(
  AVAILABLE_CHARACTER_SPRITES.map((key) => [key.toLowerCase(), key]),
)

/**
 * Deterministically maps an agent ID / display name to one of the available
 * per-agent character spritesheets (exact name match first, then FNV-1a hash fallback).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveAgentSpriteKey(agentId: string, agentName?: string): string {
  for (const candidate of [agentName, agentId]) {
    if (!candidate) continue
    const normalized = candidate.trim().replace(/\s+/g, '_').toLowerCase()
    const exact = CHARACTER_SPRITE_BY_LOWER.get(normalized)
    if (exact) return exact
  }
  const seed = (agentName?.trim() || agentId || 'villager').toLowerCase()
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const idx = (hash >>> 0) % AVAILABLE_CHARACTER_SPRITES.length
  return AVAILABLE_CHARACTER_SPRITES[idx]
}

export interface ResolvedAgentSpriteBinding {
  textureKey: string
  idleFrame: string
  animPrefix: string
}

/**
 * Safely binds an agent to its resolved character spritesheet when loaded,
 * falling back cleanly to the default `'atlas'` / `'misa-front'` spritesheet.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveSpriteTextureBinding(
  textures:
    | {
        exists(key: string): boolean
        get(key: string): { has(frame: string): boolean } | undefined
      }
    | undefined,
  spriteKey: string,
): ResolvedAgentSpriteBinding {
  if (textures?.exists(spriteKey) && textures.get(spriteKey)?.has('down')) {
    return {
      textureKey: spriteKey,
      idleFrame: 'down',
      animPrefix: spriteKey,
    }
  }
  return {
    textureKey: 'atlas',
    idleFrame: 'misa-front',
    animPrefix: 'misa',
  }
}

export interface TilesetRangeLike {
  firstgid: number
  total: number
}

export interface TilemapLayerDataLike {
  data: ReadonlyArray<ReadonlyArray<{ index: number } | null | undefined>>
}

/**
 * Resolves the exact subset of tilesets actually referenced by non-empty tiles in a tilemap layer.
 * Avoids binding all 15 tilesets on every layer (reduces bindings on `the_ville_jan7.json` from 137 to 42).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveUsedTilesetsForLayer<T extends TilesetRangeLike>(
  layerData: TilemapLayerDataLike | null | undefined,
  candidateTilesets: ReadonlyArray<T>,
): T[] {
  if (!layerData || !Array.isArray(layerData.data) || candidateTilesets.length === 0) {
    return [...candidateTilesets]
  }
  const used = new Set<T>()
  const rows = layerData.data
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    if (!row) continue
    for (let c = 0; c < row.length; c++) {
      const tile = row[c]
      if (!tile || tile.index <= 0) continue
      const idx = tile.index
      for (let t = 0; t < candidateTilesets.length; t++) {
        const ts = candidateTilesets[t]
        if (idx >= ts.firstgid && idx < ts.firstgid + ts.total) {
          used.add(ts)
          break
        }
      }
    }
  }
  return used.size > 0 ? candidateTilesets.filter((ts) => used.has(ts)) : [...candidateTilesets]
}

/**
 * Computes a viewport-sized Phaser canvas dimension from the host element, avoiding
 * allocating a hardcoded 4300×2800 (12 MP) WebGL framebuffer.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function computeCanvasViewportSize(
  clientWidth: number,
  clientHeight: number,
): { width: number; height: number } {
  const width = clientWidth > 0 ? Math.round(clientWidth) : DEFAULT_CANVAS_WIDTH
  const height = clientHeight > 0 ? Math.round(clientHeight) : DEFAULT_CANVAS_HEIGHT
  return { width: Math.max(1, width), height: Math.max(1, height) }
}

/**
 * Updates a Phaser text label's position and text only when they actually change,
 * avoiding per-frame Canvas2D re-rasterization and WebGL texture re-uploads.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function syncAgentLabelIfDirty(
  label: {
    x: number
    y: number
    text: string
    setPosition(x: number, y: number): unknown
    setText(value: string): unknown
  } | undefined,
  nextX: number,
  nextY: number,
  nextText: string,
): { moved: boolean; textUpdated: boolean } {
  if (!label) return { moved: false, textUpdated: false }
  let moved = false
  let textUpdated = false
  if (label.x !== nextX || label.y !== nextY) {
    label.setPosition(nextX, nextY)
    moved = true
  }
  if (label.text !== nextText) {
    label.setText(nextText)
    textUpdated = true
  }
  return { moved, textUpdated }
}

// ─── Bridge: shared mutable state between React and Phaser ───────────────────

interface AgentTarget {
  targetX: number
  targetY: number
  pronunciatio: string
  spriteKey: string
}

interface SceneBridge {
  scene: Phaser.Scene | null
  agentTargets: Map<string, AgentTarget>
  agentSprites: Map<string, Phaser.Physics.Arcade.Sprite>
  agentSpriteBindings: Map<string, ResolvedAgentSpriteBinding>
  agentLabels: Map<string, Phaser.GameObjects.Text>
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}

function createAgentSprite(
  scene: Phaser.Scene,
  bridge: SceneBridge,
  agentId: string,
  target: AgentTarget,
): void {
  if (bridge.agentSprites.has(agentId)) return

  const binding = resolveSpriteTextureBinding(scene.textures, target.spriteKey)
  const sprite = scene.physics.add
    .sprite(target.targetX, target.targetY, binding.textureKey, binding.idleFrame)
    .setSize(30, 40)
    .setOffset(0, binding.textureKey === 'atlas' ? 32 : 0)
    .setDepth(1)

  const label = scene.add
    .text(target.targetX, target.targetY - 74, target.pronunciatio, {
      font: '14px monospace',
      color: '#000000',
      padding: { x: 6, y: 4 },
      backgroundColor: '#ffffffcc',
    })
    .setDepth(3)

  bridge.agentSprites.set(agentId, sprite)
  bridge.agentSpriteBindings.set(agentId, binding)
  bridge.agentLabels.set(agentId, label)
}

// ─── Component ───────────────────────────────────────────────────────────────

export interface GameCanvasProps {
  /** Optional CSS class for the wrapper div */
  className?: string
  /** Agents to render as sprites on the map */
  agents?: Agent[]
  /** When true, clicking the map fires onMapClick with tile coordinates */
  dropMode?: boolean
  /** Called with tile (x, y) when user clicks in dropMode */
  onMapClick?: (tileX: number, tileY: number) => void
  /** Headless standby: pauses Phaser render/update loop while tab or app is unfocused */
  headless?: boolean
}

/**
 * GameCanvas wraps a Phaser 3 game instance inside a React component.
 * The game is initialised on mount and destroyed on unmount (no memory leaks).
 * Pass `agents` to render agent sprites on the map; updates are picked up each frame.
 */
export default function GameCanvas({
  className,
  agents,
  dropMode,
  onMapClick,
  headless = false,
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Phaser.Game | null>(null)
  const headlessRef = useRef<boolean>(Boolean(headless))

  // Keep drop-mode state accessible inside the long-lived Phaser closure
  const dropModeRef = useRef(false)
  const onMapClickRef = useRef<((tileX: number, tileY: number) => void) | undefined>(undefined)

  useEffect(() => { dropModeRef.current = dropMode ?? false }, [dropMode])
  useEffect(() => { onMapClickRef.current = onMapClick }, [onMapClick])

  // Bridge: React writes targets here; Phaser reads each frame
  const bridgeRef = useRef<SceneBridge>({
    scene: null,
    agentTargets: new Map(),
    agentSprites: new Map(),
    agentSpriteBindings: new Map(),
    agentLabels: new Map(),
  })

  // ── Update agent targets when React agents prop changes ──────────────────
  useEffect(() => {
    if (!agents) return
    const bridge = bridgeRef.current
    for (const agent of agents) {
      if (!agent.location) continue
      const targetX = agent.location.x * TILE_WIDTH
      const targetY = agent.location.y * TILE_WIDTH
      bridge.agentTargets.set(agent.id, {
        targetX,
        targetY,
        pronunciatio: agent.pronunciatio ?? getInitials(agent.name),
        spriteKey: resolveAgentSpriteKey(agent.id, agent.name),
      })
    }
    // Phaser's update() will create/move sprites on the next frame
  }, [agents])

  // ── Initialise Phaser game once on mount ─────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || gameRef.current) return

    const bridge = bridgeRef.current

    function preload(this: Phaser.Scene) {
      this.load.image('blocks_1', `${ASSETS}/map_assets/blocks/blocks_1.png`)
      this.load.image('walls', `${ASSETS}/map_assets/v1/Room_Builder_32x32.png`)
      this.load.image('interiors_pt1', `${ASSETS}/map_assets/v1/interiors_pt1.png`)
      this.load.image('interiors_pt2', `${ASSETS}/map_assets/v1/interiors_pt2.png`)
      this.load.image('interiors_pt3', `${ASSETS}/map_assets/v1/interiors_pt3.png`)
      this.load.image('interiors_pt4', `${ASSETS}/map_assets/v1/interiors_pt4.png`)
      this.load.image('interiors_pt5', `${ASSETS}/map_assets/v1/interiors_pt5.png`)
      this.load.image(
        'CuteRPG_Field_B',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Field_B.png`,
      )
      this.load.image(
        'CuteRPG_Field_C',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Field_C.png`,
      )
      this.load.image(
        'CuteRPG_Harbor_C',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Harbor_C.png`,
      )
      this.load.image(
        'CuteRPG_Village_B',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Village_B.png`,
      )
      this.load.image(
        'CuteRPG_Forest_B',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Forest_B.png`,
      )
      this.load.image(
        'CuteRPG_Desert_C',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Desert_C.png`,
      )
      this.load.image(
        'CuteRPG_Mountains_B',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Mountains_B.png`,
      )
      this.load.image(
        'CuteRPG_Desert_B',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Desert_B.png`,
      )
      this.load.image(
        'CuteRPG_Forest_C',
        `${ASSETS}/map_assets/cute_rpg_word_VXAce/tilesets/CuteRPG_Forest_C.png`,
      )
      this.load.tilemapTiledJSON('map', `${ASSETS}/the_ville_jan7.json`)
      this.load.atlas(
        'atlas',
        resolveAssetUrl('/assets/atlas/atlas.png'),
        resolveAssetUrl('/assets/atlas/atlas.json'),
      )
      const sharedCharacterAtlasJson = `${CHARACTERS_ASSETS}/atlas.json`
      for (const charKey of AVAILABLE_CHARACTER_SPRITES) {
        this.load.atlas(charKey, `${CHARACTERS_ASSETS}/${charKey}.png`, sharedCharacterAtlasJson)
      }
    }

    function create(this: Phaser.Scene) {
      bridge.scene = this

      const map = this.make.tilemap({ key: 'map' })

      const collisions = map.addTilesetImage('blocks', 'blocks_1')
      const walls = map.addTilesetImage('Room_Builder_32x32', 'walls')
      const interiors_pt1 = map.addTilesetImage('interiors_pt1', 'interiors_pt1')
      const interiors_pt2 = map.addTilesetImage('interiors_pt2', 'interiors_pt2')
      const interiors_pt3 = map.addTilesetImage('interiors_pt3', 'interiors_pt3')
      const interiors_pt4 = map.addTilesetImage('interiors_pt4', 'interiors_pt4')
      const interiors_pt5 = map.addTilesetImage('interiors_pt5', 'interiors_pt5')
      const CuteRPG_Field_B = map.addTilesetImage('CuteRPG_Field_B', 'CuteRPG_Field_B')
      const CuteRPG_Field_C = map.addTilesetImage('CuteRPG_Field_C', 'CuteRPG_Field_C')
      const CuteRPG_Harbor_C = map.addTilesetImage('CuteRPG_Harbor_C', 'CuteRPG_Harbor_C')
      const CuteRPG_Village_B = map.addTilesetImage('CuteRPG_Village_B', 'CuteRPG_Village_B')
      const CuteRPG_Forest_B = map.addTilesetImage('CuteRPG_Forest_B', 'CuteRPG_Forest_B')
      const CuteRPG_Desert_C = map.addTilesetImage('CuteRPG_Desert_C', 'CuteRPG_Desert_C')
      const CuteRPG_Mountains_B = map.addTilesetImage(
        'CuteRPG_Mountains_B',
        'CuteRPG_Mountains_B',
      )
      const CuteRPG_Desert_B = map.addTilesetImage('CuteRPG_Desert_B', 'CuteRPG_Desert_B')
      const CuteRPG_Forest_C = map.addTilesetImage('CuteRPG_Forest_C', 'CuteRPG_Forest_C')

      const tileset_group_1 = [
        CuteRPG_Field_B,
        CuteRPG_Field_C,
        CuteRPG_Harbor_C,
        CuteRPG_Village_B,
        CuteRPG_Forest_B,
        CuteRPG_Desert_C,
        CuteRPG_Mountains_B,
        CuteRPG_Desert_B,
        CuteRPG_Forest_C,
        interiors_pt1,
        interiors_pt2,
        interiors_pt3,
        interiors_pt4,
        interiors_pt5,
        walls,
      ].filter((t): t is Phaser.Tilemaps.Tileset => t !== null)

      const layerTilesets = (name: string) =>
        resolveUsedTilesetsForLayer(map.getLayer(name), tileset_group_1)

      map.createLayer('Bottom Ground', layerTilesets('Bottom Ground'), 0, 0)
      map.createLayer('Exterior Ground', layerTilesets('Exterior Ground'), 0, 0)
      map.createLayer('Exterior Decoration L1', layerTilesets('Exterior Decoration L1'), 0, 0)
      map.createLayer('Exterior Decoration L2', layerTilesets('Exterior Decoration L2'), 0, 0)
      map.createLayer('Interior Ground', layerTilesets('Interior Ground'), 0, 0)
      map.createLayer(
        'Wall',
        resolveUsedTilesetsForLayer(
          map.getLayer('Wall'),
          [CuteRPG_Field_C, walls].filter((t): t is Phaser.Tilemaps.Tileset => t !== null),
        ),
        0,
        0,
      )
      map.createLayer('Interior Furniture L1', layerTilesets('Interior Furniture L1'), 0, 0)
      const interiorFurnitureL2 = map.createLayer(
        'Interior Furniture L2 ',
        layerTilesets('Interior Furniture L2 '),
        0,
        0,
      )
      const foregroundL1 = map.createLayer('Foreground L1', layerTilesets('Foreground L1'), 0, 0)
      const foregroundL2 = map.createLayer('Foreground L2', layerTilesets('Foreground L2'), 0, 0)
      foregroundL1?.setDepth(2)
      foregroundL2?.setDepth(2)
      interiorFurnitureL2?.setDepth(1)

      if (collisions) {
        const collisionsLayer = map.createLayer('Collisions', collisions, 0, 0)
        collisionsLayer?.setCollisionByProperty({ collide: true })
        collisionsLayer?.setDepth(-1)
      }

      // Walking animations
      const anims = this.anims
      anims.create({
        key: 'misa-left-walk',
        frames: anims.generateFrameNames('atlas', {
          prefix: 'misa-left-walk.',
          start: 0,
          end: 3,
          zeroPad: 3,
        }),
        frameRate: 4,
        repeat: -1,
      })
      anims.create({
        key: 'misa-right-walk',
        frames: anims.generateFrameNames('atlas', {
          prefix: 'misa-right-walk.',
          start: 0,
          end: 3,
          zeroPad: 3,
        }),
        frameRate: 4,
        repeat: -1,
      })
      anims.create({
        key: 'misa-front-walk',
        frames: anims.generateFrameNames('atlas', {
          prefix: 'misa-front-walk.',
          start: 0,
          end: 3,
          zeroPad: 3,
        }),
        frameRate: 4,
        repeat: -1,
      })
      anims.create({
        key: 'misa-back-walk',
        frames: anims.generateFrameNames('atlas', {
          prefix: 'misa-back-walk.',
          start: 0,
          end: 3,
          zeroPad: 3,
        }),
        frameRate: 4,
        repeat: -1,
      })

      // Register directional walk animations for every loaded per-agent character spritesheet
      const dirSpecs = [
        { suffix: 'left-walk', prefix: 'left-walk.' },
        { suffix: 'right-walk', prefix: 'right-walk.' },
        { suffix: 'front-walk', prefix: 'down-walk.' },
        { suffix: 'back-walk', prefix: 'up-walk.' },
      ] as const
      for (const charKey of AVAILABLE_CHARACTER_SPRITES) {
        if (!this.textures.exists(charKey) || !this.textures.get(charKey).has('down')) continue
        for (const dir of dirSpecs) {
          const animKey = `${charKey}-${dir.suffix}`
          if (anims.exists(animKey)) continue
          anims.create({
            key: animKey,
            frames: anims.generateFrameNames(charKey, {
              prefix: dir.prefix,
              start: 0,
              end: 3,
              zeroPad: 3,
            }),
            frameRate: 4,
            repeat: -1,
          })
        }
      }

      // Camera: follows invisible player sprite (keyboard pan + drag-pan + wheel zoom)
      this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels)
      const player = this.physics.add
        .sprite(800, 288, 'atlas', 'misa-front')
        .setSize(30, 40)
        .setOffset(0, 0)
        .setCollideWorldBounds(true)
      player.setDepth(-1)

      const camera = this.cameras.main
      camera.startFollow(player)
      camera.setBounds(0, 0, map.widthInPixels, map.heightInPixels)

      // createCursorKeys() adds arrow/space/shift to Phaser's capture list;
      // disableGlobalCapture() must come AFTER so it clears that list and
      // lets keydown events reach HTML input/textarea elements.
      const cursors = this.input.keyboard!.createCursorKeys()
      this.input.keyboard!.disableGlobalCapture()
      this.data.set('player', player)
      this.data.set('cursors', cursors)

      // Drag-to-pan (when not in dropMode) & smooth wheel zoom inside viewport-sized canvas
      let isDragging = false
      let lastDragX = 0
      let lastDragY = 0

      // Drop-mode: convert pointer click → tile coordinates → React callback
      this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (dropModeRef.current) {
          const tileX = Math.floor(pointer.worldX / TILE_WIDTH)
          const tileY = Math.floor(pointer.worldY / TILE_WIDTH)
          onMapClickRef.current?.(tileX, tileY)
          return
        }
        isDragging = true
        lastDragX = pointer.x
        lastDragY = pointer.y
      })

      this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
        if (!isDragging || !pointer.isDown || dropModeRef.current) return
        const zoom = Math.max(MIN_CAMERA_ZOOM, camera.zoom)
        const dx = (pointer.x - lastDragX) / zoom
        const dy = (pointer.y - lastDragY) / zoom
        lastDragX = pointer.x
        lastDragY = pointer.y
        player.setPosition(
          Phaser.Math.Clamp(player.x - dx, 0, map.widthInPixels),
          Phaser.Math.Clamp(player.y - dy, 0, map.heightInPixels),
        )
      })

      this.input.on('pointerup', () => {
        isDragging = false
      })

      this.input.on(
        'wheel',
        (
          _pointer: Phaser.Input.Pointer,
          _currentlyOver: Phaser.GameObjects.GameObject[],
          _deltaX: number,
          deltaY: number,
        ) => {
          const fitMinZoom = Math.min(
            camera.width / Math.max(1, map.widthInPixels),
            camera.height / Math.max(1, map.heightInPixels),
          )
          const minZoom = Math.max(MIN_CAMERA_ZOOM, fitMinZoom)
          const nextZoom = Phaser.Math.Clamp(
            camera.zoom * (deltaY > 0 ? 0.9 : 1.1),
            minZoom,
            MAX_CAMERA_ZOOM,
          )
          camera.setZoom(nextZoom)
        },
      )

      // Create sprites for any agents that arrived before the scene was ready
      for (const [id, target] of bridge.agentTargets) {
        createAgentSprite(this, bridge, id, target)
      }
    }

    function update(this: Phaser.Scene) {
      // Camera pan via arrow keys
      const player = this.data.get('player') as Phaser.Physics.Arcade.Sprite
      const cursors = this.data.get('cursors') as Phaser.Types.Input.Keyboard.CursorKeys
      if (player && cursors) {
        const body = player.body as Phaser.Physics.Arcade.Body
        const speed = 400
        body.setVelocity(0)
        if (cursors.left.isDown) {
          body.setVelocityX(-speed)
          player.anims.play('misa-left-walk', true)
        } else if (cursors.right.isDown) {
          body.setVelocityX(speed)
          player.anims.play('misa-right-walk', true)
        } else if (cursors.up.isDown) {
          body.setVelocityY(-speed)
          player.anims.play('misa-back-walk', true)
        } else if (cursors.down.isDown) {
          body.setVelocityY(speed)
          player.anims.play('misa-front-walk', true)
        } else {
          if (player.anims.isPlaying) {
            player.anims.stop()
          }
          if (player.frame.name !== 'misa-front') {
            player.setTexture('atlas', 'misa-front')
          }
        }
      }

      // Create any newly discovered agents and update sprite positions
      for (const [id, target] of bridge.agentTargets) {
        if (!bridge.agentSprites.has(id)) {
          createAgentSprite(this, bridge, id, target)
        }

        const sprite = bridge.agentSprites.get(id)
        const binding = bridge.agentSpriteBindings.get(id) ?? {
          textureKey: 'atlas',
          idleFrame: 'misa-front',
          animPrefix: 'misa',
        }
        const label = bridge.agentLabels.get(id)
        if (!sprite) continue

        const body = sprite.body as Phaser.Physics.Arcade.Body
        const MOVEMENT_SPEED = 4
        // Use sprite.x/y (not body.x/y) — body has a 32 px Y offset from the
        // sprite origin, so body.y is always 32 px below sprite.y and would
        // produce a residual dy=-32 even when the sprite is exactly at target,
        // causing the walk animation to loop forever and make the character
        // appear to spin.
        const dx = target.targetX - sprite.x
        const dy = target.targetY - sprite.y

        // Animate sprite toward target position using the agent's own character spritesheet
        if (Math.abs(dx) > MOVEMENT_SPEED || Math.abs(dy) > MOVEMENT_SPEED) {
          if (Math.abs(dx) >= Math.abs(dy)) {
            body.setVelocityX(dx > 0 ? MOVEMENT_SPEED * 60 : -MOVEMENT_SPEED * 60)
            body.setVelocityY(0)
            const animKey = `${binding.animPrefix}-${dx > 0 ? 'right-walk' : 'left-walk'}`
            if (this.anims.exists(animKey)) {
              sprite.anims.play(animKey, true)
            }
          } else {
            body.setVelocityY(dy > 0 ? MOVEMENT_SPEED * 60 : -MOVEMENT_SPEED * 60)
            body.setVelocityX(0)
            const animKey = `${binding.animPrefix}-${dy > 0 ? 'front-walk' : 'back-walk'}`
            if (this.anims.exists(animKey)) {
              sprite.anims.play(animKey, true)
            }
          }
        } else {
          if (
            body.velocity.x !== 0 ||
            body.velocity.y !== 0 ||
            sprite.x !== target.targetX ||
            sprite.y !== target.targetY
          ) {
            body.setVelocity(0)
            body.reset(target.targetX, target.targetY)
          }
          if (sprite.anims.isPlaying) {
            sprite.anims.stop()
          }
          if (sprite.frame.name !== binding.idleFrame) {
            sprite.setTexture(binding.textureKey, binding.idleFrame)
          }
        }

        syncAgentLabelIfDirty(label, sprite.x - 6, sprite.y - 74, target.pronunciatio)
      }
    }

    const hostEl = containerRef.current
    const initialSize = computeCanvasViewportSize(hostEl.clientWidth, hostEl.clientHeight)

    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      width: initialSize.width,
      height: initialSize.height,
      parent: hostEl,
      pixelArt: true,
      physics: {
        default: 'arcade',
        arcade: { gravity: { x: 0, y: 0 } },
      },
      scene: { preload, create, update },
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
      },
    }

    const game = new Phaser.Game(config)
    gameRef.current = game
    if (headlessRef.current || (typeof document !== 'undefined' && document.hidden)) {
      game.loop.sleep()
    }

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        const next = computeCanvasViewportSize(hostEl.clientWidth, hostEl.clientHeight)
        if (game.scale.width !== next.width || game.scale.height !== next.height) {
          game.scale.resize(next.width, next.height)
        }
      })
      resizeObserver.observe(hostEl)
    }

    return () => {
      resizeObserver?.disconnect()
      resizeObserver = null
      gameRef.current?.destroy(true)
      gameRef.current = null
      bridge.scene = null
      bridge.agentSprites.clear()
      bridge.agentSpriteBindings.clear()
      bridge.agentLabels.clear()
    }
  }, []) // runs once on mount

  // ── Pause Phaser render/update loop when tab/window loses focus ──────────
  useEffect(() => {
    headlessRef.current = Boolean(headless)
    let windowBlurred = false

    const syncLoopState = () => {
      const game = gameRef.current
      if (!game || !game.loop) return
      const shouldSleep =
        headlessRef.current ||
        (typeof document !== 'undefined' && document.hidden) ||
        windowBlurred
      if (shouldSleep) {
        game.loop.sleep()
      } else {
        game.loop.wake()
      }
    }

    const onVisibilityChange = () => syncLoopState()
    const onBlur = () => {
      windowBlurred = true
      syncLoopState()
    }
    const onFocusOrPointer = () => {
      windowBlurred = false
      syncLoopState()
    }

    syncLoopState()
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', onBlur)
      window.addEventListener('focus', onFocusOrPointer)
      window.addEventListener('pointerdown', onFocusOrPointer)
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('blur', onBlur)
        window.removeEventListener('focus', onFocusOrPointer)
        window.removeEventListener('pointerdown', onFocusOrPointer)
      }
    }
  }, [headless])

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: '100%', height: '100%', cursor: dropMode ? 'crosshair' : undefined }}
    />
  )
}
