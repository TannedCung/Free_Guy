import type { UnityTelemetryState, UnityVillagerBubble } from '../world_shared/contracts'

export type DeoverlappedVillagerBubble = UnityVillagerBubble & {
  renderNy: number
  expanded: boolean
}

export const EMPTY_BUBBLES: ReadonlyArray<UnityVillagerBubble> = Object.freeze([])
export const EMPTY_DEOVERLAPPED_BUBBLES: ReadonlyArray<DeoverlappedVillagerBubble> = Object.freeze(
  [],
)
const BUBBLE_POS_EPSILON = 1e-4

function bubblesShallowEqual(
  prev: ReadonlyArray<UnityVillagerBubble>,
  next: ReadonlyArray<UnityVillagerBubble>,
): boolean {
  if (prev === next) return true
  if (prev.length !== next.length) return false
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i]
    const b = next[i]
    if (
      a.id !== b.id ||
      a.name !== b.name ||
      a.emoji !== b.emoji ||
      a.activity !== b.activity ||
      a.utterance !== b.utterance ||
      a.chattingWith !== b.chattingWith ||
      a.isArtisan !== b.isArtisan ||
      a.isWhispered !== b.isWhispered ||
      Math.abs(a.nx - b.nx) > BUBBLE_POS_EPSILON ||
      Math.abs(a.ny - b.ny) > BUBBLE_POS_EPSILON ||
      Math.abs(a.dist - b.dist) > 0.05
    ) {
      return false
    }
  }
  return true
}

export function deoverlapViewportBubbles(
  bubbles: ReadonlyArray<UnityVillagerBubble>,
  selectedId: string | null,
): ReadonlyArray<DeoverlappedVillagerBubble> {
  const len = bubbles.length
  if (len === 0) return EMPTY_DEOVERLAPPED_BUBBLES
  if (len === 1) {
    const b = bubbles[0]
    const expanded = Boolean(b.chattingWith) || b.isWhispered || b.id === selectedId
    return [{ ...b, renderNy: b.ny, expanded }]
  }

  const decorated: Array<DeoverlappedVillagerBubble & { priority: number }> = new Array(len)
  for (let i = 0; i < len; i += 1) {
    const b = bubbles[i]
    const isSel = b.id === selectedId
    const expanded = Boolean(b.chattingWith) || b.isWhispered || isSel
    const priority =
      (isSel ? 1000 : 0) + (b.isWhispered ? 500 : 0) + (b.chattingWith ? 250 : 0) - b.dist
    decorated[i] = { ...b, renderNy: b.ny, expanded, priority }
  }
  decorated.sort((a, b) => b.priority - a.priority)

  for (let i = 1; i < len; i += 1) {
    const cur = decorated[i]
    for (let j = 0; j < i; j += 1) {
      const placed = decorated[j]
      const minDx = cur.expanded || placed.expanded ? 0.145 : 0.085
      const minDy = cur.expanded || placed.expanded ? 0.068 : 0.04
      if (
        Math.abs(cur.nx - placed.nx) < minDx &&
        Math.abs(cur.renderNy - placed.renderNy) < minDy
      ) {
        cur.renderNy = Math.max(0.055, placed.renderNy - minDy)
      }
    }
  }
  return decorated
}

export function formatUnityTelemetryText(
  rendererName: string,
  graphicsApi: string,
  effectiveHeadless: boolean,
  telemetry: UnityTelemetryState,
): string {
  if (effectiveHeadless) {
    return `${rendererName} (${graphicsApi}) · Headless 10 Hz (0 GPU) · ${telemetry.agents} Villagers · ${telemetry.spatialVoices}/24 Voices`
  }
  return `${rendererName} (${graphicsApi}) · ${Math.round(telemetry.fps)} FPS · ${telemetry.agents} Villagers · ${telemetry.spatialVoices}/24 Voices`
}

export interface UnityLiveStore {
  getBubbles: () => ReadonlyArray<UnityVillagerBubble>
  setBubbles: (next: ReadonlyArray<UnityVillagerBubble>) => void
  applyWhisperToBubble: (targetId: string, cleanThought: string) => void
  subscribeBubbles: (listener: () => void) => () => void
  getTelemetry: () => UnityTelemetryState
  setTelemetry: (next: UnityTelemetryState) => void
  subscribeTelemetry: (listener: () => void) => () => void
}

export function createUnityLiveStore(initialTelemetry: UnityTelemetryState): UnityLiveStore {
  let bubbles: ReadonlyArray<UnityVillagerBubble> = EMPTY_BUBBLES
  let telemetry: UnityTelemetryState = initialTelemetry
  const bubbleListeners = new Set<() => void>()
  const telemetryListeners = new Set<() => void>()

  const notifyBubbles = () => {
    for (const listener of bubbleListeners) {
      listener()
    }
  }

  const notifyTelemetry = () => {
    for (const listener of telemetryListeners) {
      listener()
    }
  }

  return {
    getBubbles: () => bubbles,
    setBubbles: (next) => {
      const normalized = next.length === 0 ? EMPTY_BUBBLES : next
      if (bubblesShallowEqual(bubbles, normalized)) return
      bubbles = normalized
      notifyBubbles()
    },
    applyWhisperToBubble: (targetId, cleanThought) => {
      if (bubbles.length === 0) return
      let changed = false
      const updated = bubbles.map((b) => {
        if (b.id !== targetId) return b
        changed = true
        return {
          ...b,
          emoji: '💭',
          utterance: cleanThought,
          activity: `Pondering whisper: ${cleanThought}`,
          isWhispered: true,
        }
      })
      if (!changed) return
      bubbles = updated
      notifyBubbles()
    },
    subscribeBubbles: (listener) => {
      bubbleListeners.add(listener)
      return () => {
        bubbleListeners.delete(listener)
      }
    },
    getTelemetry: () => telemetry,
    setTelemetry: (next) => {
      if (
        Math.round(telemetry.fps) === Math.round(next.fps) &&
        telemetry.agents === next.agents &&
        telemetry.spatialVoices === next.spatialVoices
      ) {
        return
      }
      telemetry = next
      notifyTelemetry()
    },
    subscribeTelemetry: (listener) => {
      telemetryListeners.add(listener)
      return () => {
        telemetryListeners.delete(listener)
      }
    },
  }
}
