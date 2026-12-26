import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import {
  GripVertical,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  RotateCcw,
} from 'lucide-react'
import { t, type Language } from '../../i18n/translations'
import { translateText } from '../../i18n/runtime'
import './TradeDeskLayout.css'

export type TradePanelId = 'chart' | 'book' | 'ticket' | 'account'

type Rect = { x: number; y: number; w: number; h: number }
type Layout = Record<TradePanelId, Rect>
type Edge = 'n' | 's' | 'e' | 'w'
type Direction = Edge | 'ne' | 'nw' | 'se' | 'sw'

const STORAGE_KEY = 'strand.trade.layout.v3'
const PANEL_IDS: TradePanelId[] = ['chart', 'book', 'ticket', 'account']
const EPS = 0.15
const MIN_W = 12
const MIN_H = 22

// Horizontal values are percentages of the desk width.
// Vertical values are percentages of the visible desk height.
const DEFAULT_LAYOUT: Layout = {
  chart: { x: 0, y: 0, w: 60, h: 100 },
  book: { x: 60, y: 0, w: 19, h: 100 },
  ticket: { x: 79, y: 0, w: 21, h: 155 },
  account: { x: 0, y: 100, w: 79, h: 55 },
}

const MEDIUM_LAYOUT: Layout = {
  chart: { x: 0, y: 0, w: 51, h: 100 },
  book: { x: 51, y: 0, w: 23, h: 100 },
  ticket: { x: 74, y: 0, w: 26, h: 155 },
  account: { x: 0, y: 100, w: 74, h: 55 },
}

function sameLayout(a: Layout, b: Layout) {
  return PANEL_IDS.every((id) =>
    (['x', 'y', 'w', 'h'] as const).every((key) => near(a[id][key], b[id][key]))
  )
}

function defaultForWidth(width: number): Layout {
  return clone(width > 900 && width < 1200 ? MEDIUM_LAYOUT : DEFAULT_LAYOUT)
}

const COPY = {
  en: {
    move: 'Drag to move or swap panels',
    resize: 'Resize panel',
    maximize: 'Maximize panel',
    restore: 'Restore panel',
    options: 'Panel options',
    swap: 'Swap with',
    reset: 'Reset layout',
    dock: 'Place here',
    swapHint: 'Swap panels',
  },
  zh: {
    move: '拖动以移动或交换面板',
    resize: '调整面板大小',
    maximize: '放大面板',
    restore: '还原面板',
    options: '面板选项',
    swap: '交换位置',
    reset: '重置布局',
    dock: '放置到这里',
    swapHint: '交换面板',
  },
  id: {
    move: 'Seret untuk memindahkan atau menukar panel',
    resize: 'Ubah ukuran panel',
    maximize: 'Perbesar panel',
    restore: 'Pulihkan panel',
    options: 'Opsi panel',
    swap: 'Tukar dengan',
    reset: 'Reset tata letak',
    dock: 'Tempatkan di sini',
    swapHint: 'Tukar panel',
  },
}

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v))
const near = (a: number, b: number) => Math.abs(a - b) < EPS
const right = (r: Rect) => r.x + r.w
const bottom = (r: Rect) => r.y + r.h
const clone = (l: Layout): Layout =>
  Object.fromEntries(PANEL_IDS.map((id) => [id, { ...l[id] }])) as Layout

function overlaps(a: Rect, b: Rect) {
  return (
    Math.min(right(a), right(b)) - Math.max(a.x, b.x) > EPS &&
    Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y) > EPS
  )
}

function valid(l: Layout, minW = MIN_W, minH = MIN_H) {
  return PANEL_IDS.every((id, i) => {
    const r = l[id]
    if (
      ![r.x, r.y, r.w, r.h].every(Number.isFinite) ||
      r.x < -EPS ||
      r.y < -EPS ||
      right(r) > 100 + EPS ||
      bottom(r) > 500 ||
      r.w < minW - EPS ||
      r.h < minH - EPS
    )
      return false
    return PANEL_IDS.slice(i + 1).every((other) => !overlaps(r, l[other]))
  })
}

function readLayout(): Layout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return clone(DEFAULT_LAYOUT)
    const parsed = JSON.parse(raw) as Layout
    if (parsed && PANEL_IDS.every((id) => parsed[id]) && valid(parsed, 8, 10))
      return clone(parsed)
  } catch {
    /* Use the default layout when storage is unavailable. */
  }
  return clone(DEFAULT_LAYOUT)
}

function swap(l: Layout, a: TradePanelId, b: TradePanelId): Layout {
  return { ...clone(l), [a]: { ...l[b] }, [b]: { ...l[a] } }
}

// Expand neighboring panels into the space vacated by a moved panel.
function fillHole(l: Layout, hole: Rect, excluded: TradePanelId[]): Layout {
  for (const allowAll of [false, true]) {
    const candidates = PANEL_IDS.filter(
      (id) => allowAll || !excluded.includes(id)
    )
    for (const side of ['n', 's', 'w', 'e'] as Edge[]) {
      const vertical = side === 'n' || side === 's'
      const touching = candidates.filter((id) => {
        const r = l[id]
        if (side === 'n')
          return (
            near(bottom(r), hole.y) &&
            r.x >= hole.x - EPS &&
            right(r) <= right(hole) + EPS
          )
        if (side === 's')
          return (
            near(r.y, bottom(hole)) &&
            r.x >= hole.x - EPS &&
            right(r) <= right(hole) + EPS
          )
        if (side === 'w')
          return (
            near(right(r), hole.x) &&
            r.y >= hole.y - EPS &&
            bottom(r) <= bottom(hole) + EPS
          )
        return (
          near(r.x, right(hole)) &&
          r.y >= hole.y - EPS &&
          bottom(r) <= bottom(hole) + EPS
        )
      })
      const covered = touching.reduce(
        (sum, id) => sum + (vertical ? l[id].w : l[id].h),
        0
      )
      if (!touching.length || !near(covered, vertical ? hole.w : hole.h))
        continue
      const next = clone(l)
      for (const id of touching) {
        const r = next[id]
        if (side === 'n') r.h += hole.h
        if (side === 's') {
          r.y -= hole.h
          r.h += hole.h
        }
        if (side === 'w') r.w += hole.w
        if (side === 'e') {
          r.x -= hole.w
          r.w += hole.w
        }
      }
      if (valid(next, 8, 10)) return next
    }
  }
  return l
}

function dock(
  l: Layout,
  source: TradePanelId,
  target: TradePanelId,
  edge: Edge
): Layout {
  const next = clone(l)
  const r = { ...l[target] }
  const a = { ...r }
  const b = { ...r }
  if (edge === 'w' || edge === 'e') {
    a.w = r.w / 2
    b.w = r.w / 2
    if (edge === 'w') b.x = r.x + a.w
    else a.x = r.x + b.w
  } else {
    a.h = r.h / 2
    b.h = r.h / 2
    if (edge === 'n') b.y = r.y + a.h
    else a.y = r.y + b.h
  }
  if (a.w < MIN_W || a.h < MIN_H) return swap(l, source, target)
  next[source] = a
  next[target] = b
  return fillHole(next, l[source], [source, target])
}

function placeFree(l: Layout, id: TradePanelId, desired: Rect): Layout {
  const next = clone(l)
  const r = { ...desired }
  r.x = clamp(r.x, 0, 100 - r.w)
  r.y = clamp(r.y, 0, 350)

  // Snap to nearby panel edges.
  const xs = [0, 100]
  const ys = [0]
  for (const other of PANEL_IDS) {
    if (other === id) continue
    xs.push(l[other].x, right(l[other]))
    ys.push(l[other].y, bottom(l[other]))
  }
  const snap = (value: number, size: number, points: number[]) => {
    let best = value
    let distance = 2
    for (const p of points) {
      for (const candidate of [p, p - size]) {
        const d = Math.abs(candidate - value)
        if (d < distance) {
          distance = d
          best = candidate
        }
      }
    }
    return best
  }
  r.x = clamp(snap(r.x, r.w, xs), 0, 100 - r.w)
  r.y = Math.max(0, snap(r.y, r.h, ys))
  next[id] = r

  // Push colliding panels below the moved panel.
  for (let pass = 0; pass < 20; pass++) {
    let changed = false
    const order = [
      id,
      ...PANEL_IDS.filter((p) => p !== id).sort(
        (a, b) => next[a].y - next[b].y
      ),
    ]
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = next[order[i]]
        const b = next[order[j]]
        if (overlaps(a, b)) {
          b.y = bottom(a)
          changed = true
        }
      }
    }
    if (!changed) break
  }
  return valid(next, 8, 10) ? next : l
}

function resizeAxis(
  l: Layout,
  id: TradePanelId,
  axis: 'x' | 'y',
  side: 'start' | 'end',
  delta: number
): Layout {
  const size = axis === 'x' ? 'w' : 'h'
  const cross = axis === 'x' ? 'y' : 'x'
  const crossSize = axis === 'x' ? 'h' : 'w'
  const edge = (r: Rect, s: 'start' | 'end') =>
    s === 'start' ? r[axis] : r[axis] + r[size]
  const coordinate = edge(l[id], side)
  const group = new Map<TradePanelId, 'start' | 'end'>([[id, side]])

  let changed = true
  while (changed) {
    changed = false
    for (const [a, aSide] of [...group]) {
      const opposite = aSide === 'start' ? 'end' : 'start'
      for (const b of PANEL_IDS) {
        if (group.has(b)) continue
        const ra = l[a]
        const rb = l[b]
        const shared =
          Math.min(ra[cross] + ra[crossSize], rb[cross] + rb[crossSize]) -
          Math.max(ra[cross], rb[cross])
        if (near(edge(rb, opposite), coordinate) && shared > EPS) {
          group.set(b, opposite)
          changed = true
        }
      }
    }
  }

  const apply = (d: number) => {
    const next = clone(l)
    for (const [panel, s] of group) {
      if (s === 'start') {
        next[panel][axis] += d
        next[panel][size] -= d
      } else {
        next[panel][size] += d
      }
    }
    return next
  }
  const direct = apply(delta)
  if (valid(direct)) return direct
  let low = 0
  let high = 1
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2
    if (valid(apply(delta * mid))) low = mid
    else high = mid
  }
  return apply(delta * low)
}

function resize(
  l: Layout,
  id: TradePanelId,
  dir: Direction,
  dx: number,
  dy: number
) {
  let next = l
  if (dir.includes('e')) next = resizeAxis(next, id, 'x', 'end', dx)
  if (dir.includes('w')) next = resizeAxis(next, id, 'x', 'start', dx)
  if (dir.includes('s')) next = resizeAxis(next, id, 'y', 'end', dy)
  if (dir.includes('n')) next = resizeAxis(next, id, 'y', 'start', dy)
  return next
}

type Preview = { rect: Rect; label: string; next: Layout }

export function TradeDeskLayout({
  language,
  chart,
  book,
  ticket,
  account,
}: {
  language: Language
  chart: ReactNode
  book: ReactNode
  ticket: ReactNode
  account: ReactNode
}) {
  const [layout, setLayout] = useState<Layout>(readLayout)
  const layoutRef = useRef(layout)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [mobile, setMobile] = useState(
    () => window.matchMedia('(max-width: 900px)').matches
  )
  const [maximized, setMaximized] = useState<TradePanelId | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [dragging, setDragging] = useState<TradePanelId | null>(null)
  const [menu, setMenu] = useState<{
    id: TradePanelId
    x: number
    y: number
  } | null>(null)
  const deskRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const [fixedRect, setFixedRect] = useState({ top: 0, left: 0, width: 0, height: 0 })

  const copy = language === 'zh' || language === 'id' ? COPY[language] : COPY.en
  const slots = { chart, book, ticket, account }
  const labels: Record<TradePanelId, string> = {
    chart: t('tradePanelChart', language),
    book: t('tradePanelBook', language),
    ticket: t('tradePanelTicket', language),
    account: t('tradePanelAccount', language),
  }
  const unit = Math.max(size.height, 480)
  const unitRef = useRef(unit)
  useLayoutEffect(() => {
    unitRef.current = unit
  }, [unit])

  useLayoutEffect(() => {
    const desk = deskRef.current
    if (!desk) return
    const measure = () => {
      const r = desk.getBoundingClientRect()
      setSize((prev) =>
        prev.width === desk.clientWidth && prev.height === desk.clientHeight
          ? prev
          : { width: desk.clientWidth, height: desk.clientHeight }
      )
      setFixedRect({
        top: r.top,
        left: r.left,
        width: desk.clientWidth,
        height: desk.clientHeight,
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(desk)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [mobile])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)')
    const change = () => {
      setMobile(media.matches)
      setMaximized(null)
    }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])

  useEffect(() => () => cleanupRef.current?.(), [])

  useEffect(() => {
    if (!menu && !maximized) return
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (
        menuRef.current?.contains(target) ||
        target.closest?.('[data-panel-menu]')
      )
        return
      setMenu(null)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (menu) setMenu(null)
      else setMaximized(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', key)
    }
  }, [menu, maximized])

  const commit = (next: Layout) => {
    layoutRef.current = next
    setLayout(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* Layout still works for this session. */
    }
  }

  const reset = () => {
    setMaximized(null)
    setMenu(null)
    commit(clone(DEFAULT_LAYOUT))
    deskRef.current?.scrollTo({ top: 0 })
  }

  const startGesture = (
    event: ReactPointerEvent<HTMLElement>,
    id: TradePanelId,
    direction?: Direction
  ) => {
    if (event.button !== 0 || mobile) return
    if (!direction && (event.target as HTMLElement).closest('button')) return
    if (maximized) return
    event.preventDefault()
    event.stopPropagation()
    cleanupRef.current?.()
    setMenu(null)

    const desk = deskRef.current
    const canvas = canvasRef.current
    if (!desk || !canvas) return
    const initial = clone(
      sameLayout(layoutRef.current, DEFAULT_LAYOUT)
        ? defaultForWidth(desk.clientWidth)
        : layoutRef.current
    )
    const startX = event.clientX
    const startY = event.clientY
    const startScroll = desk.scrollTop
    let lastX = startX
    let lastY = startY
    let active = false
    let result = initial
    let frame = 0

    const update = () => {
      const dx = lastX - startX
      const dy = lastY - startY + desk.scrollTop - startScroll
      if (!active && Math.abs(dx) + Math.abs(dy) < 4) return
      active = true
      setDragging(id)
      document.body.classList.add(
        direction ? 'trade-desk-resizing' : 'trade-desk-dragging'
      )
      const width = canvas.getBoundingClientRect().width || 1
      const height = unitRef.current || 1

      if (direction) {
        result = resize(initial, id, direction, (dx / width) * 100, (dy / height) * 100)
        layoutRef.current = result
        setLayout(result)
        return
      }

      const cr = canvas.getBoundingClientRect()
      const px = ((lastX - cr.left) / width) * 100
      const py = ((lastY - cr.top) / height) * 100
      const target = PANEL_IDS.find((other) => {
        const r = initial[other]
        return px >= r.x && px <= right(r) && py >= r.y && py <= bottom(r)
      })

      if (target === id) {
        result = initial
        setPreview(null)
      } else if (target) {
        const r = initial[target]
        const fx = (px - r.x) / r.w
        const fy = (py - r.y) / r.h
        const edges: [Edge, number][] = [
          ['w', fx],
          ['e', 1 - fx],
          ['n', fy],
          ['s', 1 - fy],
        ]
        edges.sort((a, b) => a[1] - b[1])
        const [edge, distance] = edges[0]
        // Narrow panels swap; wider panels can also be split by dropping near an edge.
        const canDock =
          edge === 'w' || edge === 'e'
            ? r.w / 2 >= MIN_W
            : r.h / 2 >= MIN_H
        if (distance < 0.2 && canDock) {
          result = dock(initial, id, target, edge)
          setPreview({ rect: result[id], label: copy.dock, next: result })
        } else {
          result = swap(initial, id, target)
          setPreview({ rect: r, label: copy.swapHint, next: result })
        }
      } else {
        const desired = {
          ...initial[id],
          x: initial[id].x + (dx / width) * 100,
          y: initial[id].y + (dy / height) * 100,
        }
        result = placeFree(initial, id, desired)
        setPreview({ rect: result[id], label: copy.dock, next: result })
      }
    }

    const autoScroll = () => {
      if (active) {
        const r = desk.getBoundingClientRect()
        let step = 0
        if (lastY < r.top + 36) step = -12
        else if (lastY > r.bottom - 36) step = 12
        if (step) {
          const before = desk.scrollTop
          desk.scrollTop += step
          if (desk.scrollTop !== before) update()
        }
      }
      frame = requestAnimationFrame(autoScroll)
    }

    const move = (e: PointerEvent) => {
      lastX = e.clientX
      lastY = e.clientY
      update()
    }
    const finish = (cancel = false) => {
      cleanup()
      if (active) commit(cancel ? initial : result)
      setDragging(null)
      setPreview(null)
    }
    const up = () => finish(false)
    const cancel = () => finish(true)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(true)
    }
    const cleanup = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key)
      document.body.classList.remove('trade-desk-resizing', 'trade-desk-dragging')
      cleanupRef.current = null
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key)
    cleanupRef.current = cleanup
    frame = requestAnimationFrame(autoScroll)
  }

  const displayed = sameLayout(layout, DEFAULT_LAYOUT)
    ? defaultForWidth(size.width)
    : layout
  const total = Math.max(100, ...PANEL_IDS.map((id) => bottom(displayed[id])))
  const customized = !sameLayout(layout, DEFAULT_LAYOUT)

  const position = (r: Rect): CSSProperties => ({
    left: `${r.x}%`,
    top: `${(r.y * unit) / 100}px`,
    width: `${r.w}%`,
    height: `${(r.h * unit) / 100}px`,
  })

  const mobileOrder = [...PANEL_IDS].sort(
    (a, b) => layout[a].y - layout[b].y || layout[a].x - layout[b].x
  )

  return (
    <div
      ref={deskRef}
      className="trade-desk"
      onScroll={() => {
        if (menu) setMenu(null)
      }}
    >
      <div
        ref={canvasRef}
        className="trade-desk-canvas"
        style={mobile ? undefined : { height: `${(total * unit) / 100}px` }}
      >
        {PANEL_IDS.map((id) => {
          const isMax = maximized === id
          const r = displayed[id]
          let style: CSSProperties | undefined = mobile ? undefined : position(r)
          if (mobile) style = { order: mobileOrder.indexOf(id) }
          if (isMax && !mobile) {
            style = {
              position: 'fixed',
              top: fixedRect.top,
              left: fixedRect.left,
              width: fixedRect.width,
              height: fixedRect.height,
              zIndex: 30,
            }
          }
          const sticky =
            !mobile &&
            !isMax &&
            id === 'ticket' &&
            r.y === 0 &&
            r.h > 100
          return (
            <section
              key={id}
              className={`trade-desk-panel${dragging === id ? ' is-dragging' : ''}${isMax ? ' is-maximized' : ''}`}
              data-panel={id}
              aria-label={labels[id]}
              style={style}
            >
              <header
                className="trade-desk-handle"
                title={mobile ? undefined : copy.move}
                onPointerDown={(event) => startGesture(event, id)}
                onDoubleClick={(event) => {
                  if ((event.target as HTMLElement).closest('button')) return
                  if (!mobile) setMaximized(isMax ? null : id)
                }}
              >
                <GripVertical size={13} aria-hidden="true" className="trade-desk-grip" />
                <span>{labels[id]}</span>
                <div className="trade-desk-actions">
                  {customized && id === 'chart' && (
                    <button
                      type="button"
                      className="trade-desk-reset"
                      onClick={reset}
                      title={copy.reset}
                      aria-label={copy.reset}
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    title={isMax ? copy.restore : copy.maximize}
                    aria-label={`${translateText(isMax ? copy.restore : copy.maximize, language)}: ${translateText(labels[id], language)}`}
                    aria-pressed={isMax}
                    onClick={() => {
                      setMenu(null)
                      setMaximized(isMax ? null : id)
                    }}
                  >
                    {isMax ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  </button>
                  <button
                    type="button"
                    data-panel-menu
                    title={copy.options}
                    aria-label={`${translateText(copy.options, language)}: ${translateText(labels[id], language)}`}
                    aria-expanded={menu?.id === id}
                    aria-haspopup="menu"
                    onClick={(event) => {
                      if (menu?.id === id) {
                        setMenu(null)
                        return
                      }
                      const b = event.currentTarget.getBoundingClientRect()
                      setMenu({
                        id,
                        x: clamp(b.right - 210, 8, window.innerWidth - 218),
                        y: clamp(b.bottom + 4, 8, window.innerHeight - 230),
                      })
                    }}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                </div>
              </header>
              <div
                className={`trade-desk-body${sticky ? ' is-sticky' : ''}`}
                style={
                  sticky
                    ? { height: `${Math.max(0, size.height - 30)}px` }
                    : undefined
                }
              >
                {slots[id]}
              </div>
              {!mobile && !isMax && (
                <>
                  {(['n', 's', 'e', 'w', 'se', 'sw', 'ne', 'nw'] as Direction[]).map(
                    (dir) => (
                      <div
                        key={dir}
                        className={`trade-desk-resize trade-desk-resize-${dir}`}
                        role={dir.length === 1 ? 'separator' : undefined}
                        aria-label={dir.length === 1 ? `${translateText(copy.resize, language)}: ${translateText(labels[id], language)}` : undefined}
                        aria-orientation={
                          dir === 'n' || dir === 's'
                            ? 'horizontal'
                            : dir === 'e' || dir === 'w'
                              ? 'vertical'
                              : undefined
                        }
                        tabIndex={dir === 's' || dir === 'e' ? 0 : undefined}
                        onPointerDown={(event) => startGesture(event, id, dir)}
                        onKeyDown={(event) => {
                          const amount = event.shiftKey ? 5 : 2
                          let dx = 0
                          let dy = 0
                          if (dir === 'e' && event.key === 'ArrowLeft') dx = -amount
                          if (dir === 'e' && event.key === 'ArrowRight') dx = amount
                          if (dir === 's' && event.key === 'ArrowUp') dy = -amount
                          if (dir === 's' && event.key === 'ArrowDown') dy = amount
                          if (!dx && !dy) return
                          event.preventDefault()
                          commit(resize(displayed, id, dir, dx, dy))
                        }}
                      />
                    )
                  )}
                </>
              )}
            </section>
          )
        })}
        {preview && (
          <div className="trade-desk-preview" style={position(preview.rect)}>
            <span>{preview.label}</span>
          </div>
        )}
      </div>
      {menu &&
        createPortal(
          <div
            ref={menuRef}
            className="trade-desk-menu"
            role="menu"
            style={{ left: menu.x, top: menu.y }}
          >
            <div className="trade-desk-menu-label">{copy.swap}</div>
            {PANEL_IDS.filter((id) => id !== menu.id).map((id) => (
              <button
                type="button"
                role="menuitem"
                key={id}
                onClick={() => {
                  commit(swap(displayed, menu.id, id))
                  setMaximized(null)
                  setMenu(null)
                }}
              >
                {labels[id]}
              </button>
            ))}
            <button type="button" role="menuitem" onClick={reset}>
              <RotateCcw size={13} /> {copy.reset}
            </button>
          </div>,
          document.body
        )}
    </div>
  )
}
