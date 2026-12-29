/*
 * 묻기와 캐기 규칙. 화면을 전혀 모르는 순수한 계산만 둔다. 받은 값은 고치지 않는다.
 * 기준: docs/PRD.md 「묻기」 「굳는 시간」 「땅」 「캐기」
 *
 * 시각은 모두 ms 숫자이고, 현재 시각은 늘 인자로 받는다.
 */
import { H, REACH, W, type Soil } from './engine.ts'

export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR
export const SIZE = 6 // 묻힌 광물의 가로세로 알갱이 수
export const DAILY_LIMIT = 3
const STONE_MIN = 14 // 이만큼 파면 절반의 확률로 질문 돌이 나온다
const STONE_MAX = 15 // 이만큼 파면 반드시 나온다
const HALF_DEPTH_DAYS = 120 // 이만큼 지나면 땅 깊이의 절반까지 내려간다

export type Reply = { id: string; text: string; at: number; from: 'me' | 'example' }
export type Post = {
  id: string
  text: string
  author: string
  /** 1~10 */
  level: number
  /** 규칙은 광물의 겉모습을 보지 않는다 */
  mineral: unknown
  buriedAt: number
  hardenAt: number
  x: number
  dugAt: number | null
  replies: Reply[]
  example: boolean
  mine: boolean
}
/** 묻힌 광물의 왼쪽 위 알갱이 */
export type Spot = { x: number; y: number }
/** day는 그날 0시, count는 그날 캔 개수, shovels는 마지막으로 캔 뒤 글에 닿지 않은 삽질 수 */
export type DigLog = { day: number; count: number; shovels: number }
/** 0 이상 1 미만의 무작위 수 */
export type Rand = () => number

/* ── 굳는 시간과 깊이 ── */

const HARDEN_MS = [
  HOUR,
  6 * HOUR,
  DAY,
  3 * DAY,
  7 * DAY,
  14 * DAY,
  30 * DAY,
  90 * DAY,
  180 * DAY,
  365 * DAY,
]

/** 단계(1~10)별로 굳는 데 걸리는 시간 */
export function hardenMs(level: number) {
  const ms = HARDEN_MS[level - 1]
  if (ms === undefined) throw new RangeError(`단계는 1~10이어야 한다: ${level}`)
  return ms
}

/** 깊이 비율. 0이면 맨 위이고 1에는 닿지 않는다 */
export function depthRatio(buriedAt: number, now: number) {
  const days = Math.max(0, now - buriedAt) / DAY
  return days / (days + HALF_DEPTH_DAYS)
}

/** 묻은 시각으로 구한 광물 맨 윗줄의 y */
export function depthOf(buriedAt: number, now: number) {
  return Math.floor(depthRatio(buriedAt, now) * (H - SIZE))
}

/* ── 자리 ── */

const overlaps = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < SIZE && Math.abs(a.y - b.y) < SIZE

/** 가로 자리는 그대로 두고, y에서 가장 가까운 빈 깊이를 찾는다. 거리가 같으면 아래를 쓴다 */
function nearestFree(x: number, y: number, taken: Spot[]): Spot {
  const column = taken.filter((t) => Math.abs(t.x - x) < SIZE)
  for (let d = 0; d < H; d++)
    for (const cy of [y + d, y - d]) {
      const spot = { x, y: cy }
      if (cy >= 0 && cy <= H - SIZE && !column.some((t) => overlaps(t, spot))) return spot
    }
  return { x, y }
}

/**
 * 모든 글의 지금 자리. 광물을 그리거나 닿았는지 볼 때는 늘 이 함수를 쓴다.
 * 오래된 글일수록 천천히 내려가서 위아래 글의 간격이 점점 좁아진다. 겹치게 되면 나중 글이 비킨다.
 * 캐진 글도 넣어야 한다. 빼면 비켜 있던 글이 갑자기 움직인다.
 */
export function spotsOf(posts: readonly Post[], now: number): Map<string, Spot> {
  const spots = new Map<string, Spot>()
  const taken: Spot[] = []
  for (const p of [...posts].sort((a, b) => a.buriedAt - b.buriedAt)) {
    const x = Math.max(0, Math.min(W - SIZE, Math.round(p.x)))
    const spot = nearestFree(x, depthOf(p.buriedAt, now), taken)
    taken.push(spot)
    spots.set(p.id, spot)
  }
  return spots
}

/** 광물 자리에서 흙이 사라진 비율. 0이면 다 묻혀 있고 1이면 다 드러났다 */
export function exposure(soil: Soil, { x, y }: Spot) {
  let open = 0
  for (let cy = y; cy < y + SIZE; cy++)
    for (let cx = x; cx < x + SIZE; cx++) if (soil[cy * W + cx] !== 1) open++
  return open / SIZE ** 2
}

/** 절반 넘게 드러났으면 캔 것이다 */
export const isUncovered = (soil: Soil, spot: Spot) => exposure(soil, spot) > 0.5

/** 점수가 가장 낮은 자리들 가운데 하나를 무작위로 고른다 */
function pickLowest(spots: Spot[], score: (s: Spot) => number, rand: Rand) {
  const scores = spots.map(score)
  const low = scores.reduce((a, b) => Math.min(a, b), Infinity)
  const best = spots.filter((_, i) => scores[i] === low)
  return best[Math.floor(rand() * best.length)]
}

const COLUMNS = Array.from({ length: W - SIZE + 1 }, (_, x) => x)

/**
 * 새 글을 묻을 가로 자리. 맨 위에서 겹치지 않고 파이지 않은 곳을 고르고, 없으면 바로 아래를 본다.
 * 파이지 않은 곳이 하나도 없으면 가장 덜 파인 곳을 쓴다.
 */
export function pickBuryX(posts: readonly Post[], soil: Soil, now: number, rand: Rand): number {
  const taken = [...spotsOf(posts, now).values()]
  const spots = COLUMNS.map((x) => nearestFree(x, 0, taken))
  return pickLowest(spots, (s) => exposure(soil, s) * H * 2 + s.y / H, rand).x
}

/** 같은 깊이의 다른 자리로 옮긴 글. 옮길 빈자리가 없으면 그대로 돌려준다 */
export function relocate<P extends Post>(
  post: P,
  posts: readonly Post[],
  soil: Soil,
  now: number,
  rand: Rand,
): P {
  const others = [...spotsOf(posts.filter((p) => p.id !== post.id), now).values()]
  const y = depthOf(post.buriedAt, now)
  const here = spotsOf(posts, now).get(post.id) ?? { x: post.x, y }
  const free = COLUMNS.map((x) => ({ x, y })).filter(
    (s) => Math.abs(s.x - here.x) >= SIZE && !others.some((o) => overlaps(o, s)),
  )
  if (free.length === 0) return post
  return { ...post, x: pickLowest(free, (s) => exposure(soil, s), rand).x }
}

/* ── 하루 3개 ── */

/** 그 시각이 속한 날의 0시. 사용자 기기의 시간대를 따른다 */
export function startOfDay(at: number) {
  return new Date(at).setHours(0, 0, 0, 0)
}

export function newDigLog(now: number): DigLog {
  return { day: startOfDay(now), count: 0, shovels: 0 }
}

/** 날이 바뀌었으면 캔 개수를 다시 채운다 */
export function refreshLog(log: DigLog, now: number): DigLog {
  const day = startOfDay(now)
  return log.day === day ? log : { ...log, day, count: 0 }
}

/** 오늘 더 캘 수 있는 개수. 0이면 파내기를 막는다 */
export function digsLeft(log: DigLog, now: number) {
  return Math.max(0, DAILY_LIMIT - refreshLog(log, now).count)
}

/* ── 한 삽 ── */

export type Shovel<P extends Post> = {
  posts: readonly P[]
  log: DigLog
  /** 이번 삽질까지 반영된 흙 */
  soil: Soil
  /** engine의 step이 돌려준 removed */
  removed: readonly number[]
  now: number
  rand: Rand
  /** 메워진 흙인지 알려주는 함수. 없으면 모두 처음 파는 흙으로 본다 */
  isFilled?: (cell: number) => boolean
}
export type Found<P extends Post> = { kind: 'post'; post: P } | { kind: 'stone' } | null
export type ShovelResult<P extends Post> = {
  posts: P[]
  log: DigLog
  found: Found<P>
  /** 다 굳은 글에 닿았지만 아직 덜 드러났다. 「뭔가 반짝여요」를 띄울 때다 */
  glimpse: boolean
}

/** 알갱이가 광물 자리에서 margin 안에 있는가 */
const isNear = (cell: number, { x, y }: Spot, margin: number) => {
  const cx = cell % W
  const cy = Math.floor(cell / W)
  return (
    cx >= x - margin && cx < x + SIZE + margin && cy >= y - margin && cy < y + SIZE + margin
  )
}

/** 한 삽의 결과. 흙이 파인 삽질마다 한 번 부른다 */
export function resolveShovel<P extends Post>(s: Shovel<P>): ShovelResult<P> {
  const { soil, removed, now, rand } = s
  const log = refreshLog(s.log, now)
  let posts = [...s.posts]
  if (removed.length === 0 || log.count >= DAILY_LIMIT)
    return { posts, log, found: null, glimpse: false }

  const spots = spotsOf(posts, now)
  let touched = false
  let best: { post: P; open: number } | null = null
  const softPosts: P[] = []
  for (const post of posts) {
    if (post.dugAt !== null) continue
    const spot = spots.get(post.id)!
    const hit = removed.some((c) => isNear(c, spot, 0))
    if (now < post.hardenAt) {
      if (hit) softPosts.push(post)
      continue
    }
    if (hit) touched = true
    // 한 삽에 두 개가 드러나면 하나는 남는다. 다 드러난 광물도 가까이를 파면 캘 수 있게 한다
    const open = exposure(soil, spot)
    if (open > (best?.open ?? 0.5) && removed.some((c) => isNear(c, spot, REACH)))
      best = { post, open }
  }

  for (const post of softPosts) {
    const moved = relocate(post, posts, soil, now, rand)
    posts = posts.map((p) => (p.id === moved.id ? moved : p))
  }

  if (best) {
    const post: P = { ...best.post, dugAt: now }
    posts = posts.map((p) => (p.id === post.id ? post : p))
    const next = { ...log, count: log.count + 1, shovels: 0 }
    return { posts, log: next, found: { kind: 'post', post }, glimpse: false }
  }
  if (touched) return { posts, log: { ...log, shovels: 0 }, found: null, glimpse: true }

  const { isFilled } = s
  if (isFilled && removed.every((c) => isFilled(c)))
    return { posts, log, found: null, glimpse: false }
  const shovels = log.shovels + 1
  if (shovels >= STONE_MAX || (shovels >= STONE_MIN && rand() < 0.5)) {
    const next = { ...log, count: log.count + 1, shovels: 0 }
    return { posts, log: next, found: { kind: 'stone' }, glimpse: false }
  }
  return { posts, log: { ...log, shovels }, found: null, glimpse: false }
}
