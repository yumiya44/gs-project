/*
 * 두더지가 지나간 흙. 화면을 전혀 모르는 순수한 계산만 둔다.
 *
 * 흙은 사라지지 않는다. 몸이 있는 자리만 잠깐 비고, 밀려난 흙이 아래부터 흘러내려 다시 메운다.
 * 메워진 자리는 부슬부슬한 흙으로 남았다가 주변과 같아진다. 얕은 곳을 지나가면 땅 위가 솟는다.
 * 땅이 아래로 끝없이 깊어서 건드린 칸만 기억하고, 나머지는 모두 단단한 흙으로 본다.
 */
import { LAND_LEFT, LAND_RIGHT, R, TICKS_PER_SEC, inSoil, type Mole } from './mole.ts'

export const LOOSE_TICKS = 45 * TICKS_PER_SEC // 부슬부슬한 흙이 주변과 같아지기까지
const HEAP_REACH = 9 // 등이 이보다 얕으면 땅 위가 솟는다
const HEAP_MAX = 4
export const HEAP_TICKS = 6 * TICKS_PER_SEC // 솟은 흙이 한 알 낮아지기까지

export type Cell = { x: number; y: number }
export type Ground = {
  tick: number
  /** 건드린 칸 → 다시 메워지는 때(tick) */
  trail: Map<number, number>
  /** 가로 자리 → 땅 위로 솟은 높이와 솟은 때 */
  heaps: Map<number, { h: number; at: number }>
}

export const createGround = (): Ground => ({ tick: 0, trail: new Map(), heaps: new Map() })

const SPAN = 2 ** 24
export const keyOf = (x: number, y: number) => y * SPAN + x + SPAN / 2
export const cellOf = (key: number): Cell => ({ x: (key % SPAN) - SPAN / 2, y: Math.floor(key / SPAN) })

/** 최근에 건드려서 속이 드러난 칸인가 */
export const isDisturbed = (g: Ground, x: number, y: number) => g.trail.has(keyOf(x, y))

/** 자리마다 정해진 0~1의 수 */
export function hash(x: number, y: number, s: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

/** 두더지가 있는 자리의 흙을 밀어낸다. 단단하던 흙이 새로 풀린 칸을 돌려준다 */
export function disturb(g: Ground, m: Mole): Cell[] {
  if (!inSoil(m)) return []
  const fresh: Cell[] = []
  const nose = { x: m.x + Math.cos(m.angle) * 3, y: m.y + Math.sin(m.angle) * 3 }
  const reach = R + 4
  for (let y = Math.max(0, Math.floor(m.y - reach)); y <= m.y + reach; y++)
    for (let x = Math.max(LAND_LEFT, Math.floor(m.x - reach)); x <= m.x + reach && x < LAND_RIGHT; x++) {
      const body = Math.hypot(x + 0.5 - m.x, y + 0.5 - m.y) <= R
      if (!body && Math.hypot(x + 0.5 - nose.x, y + 0.5 - nose.y) > R - 0.5) continue
      const key = keyOf(x, y)
      if (!g.trail.has(key)) fresh.push({ x, y })
      // 흙이 위에서 흘러내리니 아래쪽이 먼저 찬다
      const high = Math.max(0, Math.min(1, (m.y + R - y) / (2 * R)))
      g.trail.set(key, g.tick + 6 + Math.round(high * 22 + hash(x, y, 11) * 14))
    }
  const back = m.y - R // 등에서 땅 위까지의 흙 두께
  if (m.moving && back < HEAP_REACH)
    for (let d = -R - 1; d <= R + 1; d++) {
      const x = Math.floor(m.x) + d
      const round = 1 - (d / (R + 2)) ** 2
      const h = Math.round(HEAP_MAX * round * Math.min(1, 1 - back / HEAP_REACH) - hash(x, 0, 12) * 0.8)
      const now = heapAt(g, x)
      if (h > 0 && h >= now) g.heaps.set(x, { h, at: g.tick })
    }
  return fresh
}

/** 지금 땅 위로 솟은 높이 */
export function heapAt(g: Ground, x: number) {
  const heap = g.heaps.get(x)
  return heap ? Math.max(0, heap.h - Math.floor((g.tick - heap.at) / HEAP_TICKS)) : 0
}

/** 주변과 같아진 칸을 잊는다. 가끔만 불러도 된다 */
export function settle(g: Ground) {
  for (const [key, fillAt] of g.trail) if (g.tick - fillAt >= LOOSE_TICKS) g.trail.delete(key)
  for (const x of g.heaps.keys()) if (heapAt(g, x) === 0) g.heaps.delete(x)
}

/** 시간을 크게 감았을 때. 모든 자국이 주변과 같아진다 */
export function settleAll(g: Ground) {
  g.trail.clear()
  g.heaps.clear()
}
