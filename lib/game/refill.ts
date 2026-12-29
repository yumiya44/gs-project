/*
 * 굴 메워지기. 화면을 모르는 순수한 계산만 둔다.
 * 기준: docs/PRD.md 「굴」 「땅에 끼지 않게 하기」
 */
import { BODY_H, BODY_W, H, W, createActor, createSoil, fits, moveToSurface } from './engine.ts'
import type { Actor, Soil } from './engine.ts'

const DAY = 24 * 60 * 60 * 1000
export const REFILL_MS = 7 * DAY // 다 메워지는 데 걸리는 시간
export const MARK_MS = 60 * DAY // 메운 자국이 사라지는 데 걸리는 시간

/** 한 번 파고 들어간 굴. cells는 y * W + x, dugAt은 판 시각(ms) */
export type Hole = { cells: number[]; dugAt: number }

/** 같은 줄 안에서는 흩어진 순서로 채운다. 늘 같은 순서여야 해서 자리로 정한다 */
const scatter = (i: number) => Math.imul(i ^ (i >>> 7), 0x9e3779b1) >>> 0

/** 칸마다 메워지는 시각. 판 적 없는 칸은 -Infinity */
function fillTimes(holes: Hole[]) {
  const dug = new Float64Array(W * H).fill(-Infinity)
  const filled = new Float64Array(W * H).fill(-Infinity)
  for (const { cells, dugAt } of holes) {
    const order = [...new Set(cells)].sort(
      (a, b) => Math.floor(b / W) - Math.floor(a / W) || scatter(a) - scatter(b),
    )
    order.forEach((i, n) => {
      if (dugAt < dug[i]) return // 나중에 다시 판 칸이다
      dug[i] = dugAt
      filled[i] = dugAt + (REFILL_MS * (n + 1)) / order.length
    })
  }
  return filled
}

/** now 시각의 흙 */
export function soilAt(holes: Hole[], now: number): Soil {
  const soil = createSoil()
  fillTimes(holes).forEach((t, i) => {
    if (t > now) soil[i] = 0
  })
  return soil
}

/** now 시각에 칸마다 밝은 정도. 메워진 직후 1, 60일 뒤 0. 판 적 없거나 아직 빈 칸은 0 */
export function marksAt(holes: Hole[], now: number): Float32Array {
  const marks = new Float32Array(W * H)
  fillTimes(holes).forEach((t, i) => {
    if (t <= now) marks[i] = Math.max(0, 1 - (now - t) / MARK_MS)
  })
  return marks
}

/** 몸이 지나갈 틈이 땅 위까지 이어져 있는가 */
function isOpenToSky(soil: Soil, a: Actor) {
  const cols = W - BODY_W + 1
  const seen = new Uint8Array(cols * (H + BODY_H))
  const stack: [number, number][] = [[a.x, a.y]]
  while (stack.length) {
    const [x, y] = stack.pop()!
    if (y <= -BODY_H) return true
    const k = (y + BODY_H) * cols + x
    if (seen[k] || !fits(soil, x, y)) continue
    seen[k] = 1
    stack.push([x, y + 1], [x - 1, y], [x + 1, y], [x, y - 1])
  }
  return false
}

/**
 * 흙이 바뀐 뒤에 부른다. 캐릭터가 흙과 겹치거나 메워진 흙에 갇혔으면 땅 위로 옮긴다.
 * 옮겼으면 true
 */
export function freeActor(soil: Soil, a: Actor): boolean {
  if (fits(soil, a.x, a.y) && isOpenToSky(soil, a)) return false
  moveToSurface(soil, a)
  // 단단한 자리가 없으면 moveToSurface는 제자리에 둔다. 그때는 바로 위 하늘로 옮긴다
  if (a.y > -BODY_H) Object.assign(a, createActor(a.x, a.facing))
  return true
}
