import { useMemo } from 'react'
import { drawMineral } from '@/lib/mineral/shape'
import { DAY, HOUR, type Mineral } from '@/lib/storage'

/* 글을 보여주는 곳마다 함께 쓰는 조각 */

/** 쓰는 칸. 고르면 테두리가 랜턴 색이 된다 */
export const FIELD =
  'pixel w-full px-3 py-[9px] [--fill:var(--background)] [--line:var(--input)] text-base text-foreground placeholder:text-muted-foreground focus:[--line:var(--primary)] focus:outline-none'

export function PixelMineral({ mineral, size = 48 }: { mineral: Mineral; size?: number }) {
  const { palette, seed } = mineral
  const grid = useMemo(() => drawMineral(palette, seed), [palette, seed])
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      {grid.flatMap((row, y) =>
        row.map((c, x) => c && <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={c} />),
      )}
    </svg>
  )
}

export function ExampleBadge({ label = '예시' }: { label?: string }) {
  return (
    <span className="inline-flex items-center pixel shrink-0 px-2 py-0.5 font-pixel text-xs [--fill:var(--secondary)] text-muted-foreground">
      {label}
    </span>
  )
}

export function buriedLabel(ms: number) {
  const days = Math.floor(ms / DAY)
  if (ms < HOUR) return '방금 묻음'
  if (days < 1) return `${Math.floor(ms / HOUR)}시간 전에 묻음`
  if (days === 1) return '어제 묻음'
  if (days < 30) return `${days}일 전에 묻음`
  if (days < 365) return `${Math.floor(days / 30)}달 전에 묻음`
  return `${Math.floor(days / 365)}년 전에 묻음`
}

/** 창피한 정도. 막대 10칸 가운데 채워지지 않은 칸은 회색이다 */
export function LevelBars({ level }: { level: number }) {
  return (
    <span role="img" aria-label={`창피한 정도 10칸 중 ${level}칸`} className="inline-flex gap-[2px] align-[-1px]">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={`h-2.5 w-[3px] ${i < level ? '' : 'bg-muted-foreground/35'}`} style={i < level ? { background: `var(--level-${i + 1})` } : undefined} />
      ))}
    </span>
  )
}
