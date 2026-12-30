'use client'

import { useRef } from 'react'

const REACH = 40 // 손잡이가 움직이는 거리(px)

/* 두더지 발바닥 */
const PAW = [
  '..c...c...c..',
  '..c...c...c..',
  '.ccc.ccc.ccc.',
  '.ppp.ppp.ppp.',
  '.ppppppppppp.',
  'pppppppppppp.',
  'ppplllllllppp',
  'pppllllllllpp',
  '.pplllllllpp.',
  '.pppplllpppp.',
  '..ppppppppp..',
]
const PAW_COLOR: Record<string, string> = { c: '#fff1e6', p: '#f3b0a6', l: '#d98a85' }

/** 바깥 고리. 도트로 된 동그라미라 땅 그림과 어울린다 */
const RING = (() => {
  const cells: { x: number; y: number; edge: boolean }[] = []
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5)
      if (d < 16 && d >= 13.6) cells.push({ x, y, edge: d >= 14.9 })
    }
  return cells
})()

/** 가운데 손잡이. 위는 밝고 아래는 어두운 나무 */
const KNOB = (() => {
  const cells: { x: number; y: number; color: string }[] = []
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5)
      if (d >= 8) continue
      cells.push({ x, y, color: d >= 6.6 ? (y > 9 ? '#2a1b12' : '#4a3325') : d >= 5.6 && y < 6 ? '#a8764c' : '#7d5436' })
    }
  return cells
})()

const ARROWS = [0, 90, 180, 270]

export function MovePad({ knob, onMove }: { knob: { x: number; y: number }; onMove: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const power = Math.hypot(knob.x, knob.y)
  const active = power > 0
  const angle = Math.atan2(knob.y, knob.x)

  const update = (e: React.PointerEvent) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    const dx = (e.clientX - (rect.left + rect.width / 2)) / REACH
    const dy = (e.clientY - (rect.top + rect.height / 2)) / REACH
    const len = Math.max(1, Math.hypot(dx, dy))
    onMove(dx / len, dy / len)
  }
  const release = () => {
    dragging.current = false
    onMove(0, 0)
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-label="이동하기"
      className="relative flex size-36 touch-none select-none items-center justify-center"
      onPointerDown={(e) => {
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        update(e)
      }}
      onPointerMove={(e) => dragging.current && update(e)}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <svg viewBox="0 0 32 32" shapeRendering="crispEdges" className="absolute inset-0 size-full" aria-hidden="true">
        <circle cx={16} cy={16} r={14} fill="var(--background)" opacity={0.6} />
        {RING.map(({ x, y, edge }) => {
          // 미는 쪽의 고리가 밝아진다
          const a = Math.atan2(y - 15.5, x - 15.5)
          const lit = active && Math.cos(a - angle) > 0.8
          return (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width={1}
              height={1}
              fill={lit ? 'var(--primary)' : edge ? '#4a3325' : '#a8764c'}
            />
          )
        })}
        {ARROWS.map((deg) => {
          const lit = active && Math.cos((deg * Math.PI) / 180 - angle) > 0.5
          return (
            <g key={deg} transform={`rotate(${deg} 16 16)`} fill={lit ? 'var(--primary)' : 'var(--foreground)'} opacity={lit ? 1 : 0.45}>
              <rect x={27} y={14} width={1} height={4} />
              <rect x={28} y={15} width={1} height={2} />
            </g>
          )
        })}
      </svg>
      <span
        aria-hidden="true"
        className={`relative flex size-16 items-center justify-center ${
          active ? '' : 'transition-transform duration-150'
        }`}
        style={{ transform: `translate(${knob.x * REACH}px, ${knob.y * REACH}px) scale(${active ? 0.95 : 1})` }}
      >
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute inset-0 size-full">
          {KNOB.map(({ x, y, color }) => (
            <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={color} />
          ))}
        </svg>
        <svg width={39} height={33} viewBox="0 0 13 11" shapeRendering="crispEdges" className="relative">
          {PAW.flatMap((row, y) =>
            [...row].map(
              (ch, x) => PAW_COLOR[ch] && <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={PAW_COLOR[ch]} />,
            ),
          )}
        </svg>
      </span>
    </div>
  )
}
