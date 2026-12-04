import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react'
import type { UnityVillagerBubble } from '../world_shared/contracts'
import {
  EMPTY_DEOVERLAPPED_BUBBLES,
  deoverlapViewportBubbles,
  formatUnityTelemetryText,
  type DeoverlappedVillagerBubble,
  type UnityLiveStore,
} from './unityLiveStore'

const MAX_VISIBLE_FLOATING_BUBBLES = 8
const BUBBLE_LAYER_CONTAIN_STYLE = { contain: 'layout style paint' } as const

interface ViewportSize {
  width: number
  height: number
}

function measureContainer(el: HTMLDivElement | null): ViewportSize {
  const width = el?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280)
  const height = el?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720)
  return { width, height }
}

interface UnityBubblePillProps {
  bubble: DeoverlappedVillagerBubble
  xPx: number
  yPx: number
  isSelected: boolean
  onSelectBubble: (bubble: UnityVillagerBubble) => void
}

const UnityBubblePill = memo(function UnityBubblePill({
  bubble: b,
  xPx,
  yPx,
  isSelected,
  onSelectBubble,
}: UnityBubblePillProps) {
  const quoteText = b.utterance || b.activity
  return (
    <button
      type="button"
      data-testid={`unity-villager-bubble-${b.id}`}
      onClick={() => onSelectBubble(b)}
      style={{
        left: 0,
        top: 0,
        transform: `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) translate(-50%, -100%)`,
        zIndex: b.expanded ? 14 : 9,
      }}
      className={`pointer-events-auto absolute text-left ${
        b.expanded
          ? 'max-w-[242px] rounded-xl border-[1.5px] border-[#8c6d46] bg-[#f7f0dc]/96 px-2.5 py-1.5 text-[#23333d] shadow-[0_1px_2px_rgba(20,30,36,0.30)]'
          : 'max-w-[168px] rounded-full border border-[#8c6d46]/80 bg-[#f7f0dc]/95 px-2 py-0.5 text-[#23333d] shadow-[0_1px_2px_rgba(20,30,36,0.24)] hover:bg-[#fbf6e8]'
      } ${isSelected ? 'ring-2 ring-[#d98c2b]' : ''}`}
    >
      <div className="flex items-center gap-1">
        <span className="text-[11px] leading-none">{b.emoji}</span>
        <span className="truncate text-[10px] font-bold tracking-tight text-[#23333d]">
          {b.name}
        </span>
        {b.chattingWith && (
          <span className="shrink-0 rounded-full bg-[#bd563e]/18 px-1.5 py-0.2 text-[8.5px] font-bold text-[#8f2d2d]">
            💬 {b.chattingWith}
          </span>
        )}
        {b.isWhispered && !b.chattingWith && (
          <span className="shrink-0 rounded-full bg-[#334b78]/15 px-1.5 py-0.2 text-[8.5px] font-bold text-[#283c5e]">
            Whisper
          </span>
        )}
      </div>
      {b.expanded && quoteText && (
        <div className="mt-0.5 line-clamp-2 border-t border-[#8c6d46]/25 pt-0.5 text-[9.5px] italic leading-snug text-[#2d404d]">
          “{quoteText}”
        </div>
      )}
      {/* Hand-cut parchment speech pointer tail */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[5px] left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-r border-b border-[#8c6d46] bg-[#f7f0dc]"
      />
    </button>
  )
})

export interface UnityOverlayBubblesProps {
  store: UnityLiveStore
  visible: boolean
  selectedVillagerId: string | null
  onSelectBubble: (bubble: UnityVillagerBubble) => void
}

export const UnityOverlayBubbles = memo(function UnityOverlayBubbles({
  store,
  visible,
  selectedVillagerId,
  onSelectBubble,
}: UnityOverlayBubblesProps) {
  const layerRef = useRef<HTMLDivElement | null>(null)
  const bubbles = useSyncExternalStore(store.subscribeBubbles, store.getBubbles, store.getBubbles)
  const [viewportSize, setViewportSize] = useState<ViewportSize>(() => measureContainer(null))

  const renderedBubbles = useMemo(() => {
    if (!visible) return EMPTY_DEOVERLAPPED_BUBBLES
    const all = deoverlapViewportBubbles(bubbles, selectedVillagerId)
    return all.length > MAX_VISIBLE_FLOATING_BUBBLES
      ? all.slice(0, MAX_VISIBLE_FLOATING_BUBBLES)
      : all
  }, [visible, bubbles, selectedVillagerId])

  const hasBubbles = renderedBubbles.length > 0

  useLayoutEffect(() => {
    if (!hasBubbles) return
    const el = layerRef.current
    const updateSize = () => {
      const next = measureContainer(el)
      setViewportSize((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      )
    }
    updateSize()

    if (typeof ResizeObserver !== 'undefined' && el) {
      const observer = new ResizeObserver(updateSize)
      observer.observe(el)
      return () => observer.disconnect()
    }
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [hasBubbles])

  if (!hasBubbles) {
    return null
  }

  return (
    <div
      ref={layerRef}
      data-testid="unity-villager-bubbles-layer"
      style={BUBBLE_LAYER_CONTAIN_STYLE}
      className="pointer-events-none absolute inset-0 z-[8] overflow-hidden"
    >
      {renderedBubbles.map((b) => (
        <UnityBubblePill
          key={b.id}
          bubble={b}
          xPx={b.nx * viewportSize.width}
          yPx={b.renderNy * viewportSize.height}
          isSelected={selectedVillagerId === b.id}
          onSelectBubble={onSelectBubble}
        />
      ))}
    </div>
  )
})

export interface UnityTelemetrySyncProps {
  store: UnityLiveStore
  containerRef: RefObject<HTMLDivElement | null>
  rendererName: string
  graphicsApi: string
  effectiveHeadless: boolean
  visible: boolean
}

export const UnityTelemetrySync = memo(function UnityTelemetrySync({
  store,
  containerRef,
  rendererName,
  graphicsApi,
  effectiveHeadless,
  visible,
}: UnityTelemetrySyncProps) {
  const telemetry = useSyncExternalStore(
    store.subscribeTelemetry,
    store.getTelemetry,
    store.getTelemetry,
  )

  useLayoutEffect(() => {
    if (!visible) return
    const pill = containerRef.current?.querySelector<HTMLElement>(
      '[data-testid="unity-telemetry-pill"]',
    )
    if (!pill) return
    const nextText = formatUnityTelemetryText(rendererName, graphicsApi, effectiveHeadless, telemetry)
    if (pill.textContent !== nextText) {
      pill.textContent = nextText
    }
  }, [containerRef, effectiveHeadless, graphicsApi, rendererName, telemetry, visible])

  return null
})
