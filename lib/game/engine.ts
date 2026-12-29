/*
 * 땅 게임 규칙. 화면(React, Canvas)을 전혀 모르는 순수한 계산만 둔다.
 * 기준: docs/PRD.md 「캐릭터와 조작」 「땅에 끼지 않게 하기」
 *
 * 좌표는 흙 알갱이 단위다. y=0이 땅의 맨 윗줄이고 아래로 갈수록 커진다. y<0은 하늘이다.
 */

export const W = 144
export const H = 160
export const BODY_W = 8
export const BODY_H = 12
export const TICKS_PER_SEC = 60

const WALK = 34 / TICKS_PER_SEC
const CLIMB = 26 / TICKS_PER_SEC
const GRAVITY = 220 / TICKS_PER_SEC ** 2
const MAX_FALL = 110 / TICKS_PER_SEC
const JUMP = 45 / TICKS_PER_SEC
const STEP = 3 // 저절로 오르내리는 턱 높이
const HAND = 2 // 손이 닿는 거리
const HEADROOM = 2 // 몸보다 더 넓게 파는 여유
export const SHOVEL = 20 // 한 삽에 퍼내는 알갱이
export const REACH = 10 // 삽이 닿는 거리
const DIG_TICKS = 16 // 한 삽에 걸리는 시간
const LOOSE_MAX = 80 // 이보다 작은 뜬 흙덩이는 무너진다

export type Sign = -1 | 0 | 1
export type Dir = { dx: Sign; dy: Sign }
/** x, y는 -1~1. 이동하기 패드나 방향키의 기울기 */
export type Input = { x: number; y: number; dig: boolean }
export type Soil = Uint8Array // 1이면 흙, 0이면 빈 곳

export type Actor = {
  x: number
  y: number
  facing: 1 | -1
  aim: Dir
  vy: number
  /** 한 칸이 안 되는 움직임을 모아 두는 곳 */
  fx: number
  fy: number
  climbing: boolean
  upHeld: boolean
  cooldown: number
}

export type StepResult = {
  /** 이번에 사라진 알갱이의 자리(y * W + x) */
  removed: number[]
  /** 삽질했지만 팔 흙이 없었을 때의 이유 */
  blocked: 'empty' | 'edge' | null
}

export const NO_INPUT: Input = { x: 0, y: 0, dig: false }

export function createSoil(): Soil {
  return new Uint8Array(W * H).fill(1)
}

export function createActor(x: number, facing: 1 | -1 = 1): Actor {
  return {
    x,
    y: -BODY_H,
    facing,
    aim: { dx: 0, dy: 1 },
    vy: 0,
    fx: 0,
    fy: 0,
    climbing: false,
    upHeld: false,
    cooldown: 0,
  }
}

/** 땅의 양옆과 바닥 바깥은 팔 수 없는 단단한 벽으로 본다 */
function isSolid(soil: Soil, x: number, y: number) {
  if (x < 0 || x >= W || y >= H) return true
  return y >= 0 && soil[y * W + x] === 1
}

export function fits(soil: Soil, x: number, y: number) {
  for (let cy = y; cy < y + BODY_H; cy++)
    for (let cx = x; cx < x + BODY_W; cx++) if (isSolid(soil, cx, cy)) return false
  return true
}

/** 벽이나 천장에 손이 닿는가. 이미 매달린 중이면 발치의 턱도 짚을 수 있다 */
function hasGrip(soil: Soil, x: number, y: number, climbing: boolean) {
  const bottom = y + BODY_H + (climbing ? HAND : 0)
  for (let cy = Math.max(0, y - HAND); cy < bottom; cy++)
    for (let d = 1; d <= HAND; d++)
      if (isSolid(soil, x - d, cy) || isSolid(soil, x + BODY_W - 1 + d, cy)) return true
  for (let cy = Math.max(0, y - HAND); cy < y; cy++)
    for (let cx = x; cx < x + BODY_W; cx++) if (isSolid(soil, cx, cy)) return true
  return false
}

/** 기울기를 여덟 방향 중 하나로 바꾼다 */
export function toDir(x: number, y: number): Dir {
  if (Math.hypot(x, y) < 0.3) return { dx: 0, dy: 0 }
  const a = Math.round(Math.atan2(y, x) / (Math.PI / 4)) * (Math.PI / 4)
  return { dx: Math.round(Math.cos(a)) as Sign, dy: Math.round(Math.sin(a)) as Sign }
}

function moveSideways(soil: Soil, a: Actor, dx: Sign, grounded: boolean) {
  const nx = a.x + dx
  if (fits(soil, nx, a.y)) {
    a.x = nx
    if (grounded)
      for (let s = STEP; s >= 1; s--) {
        // 낮은 내리막이면 떨어지지 않고 발을 붙인 채 내려간다
        let clear = !fits(soil, nx, a.y + s + 1)
        for (let k = 1; clear && k <= s; k++) clear = fits(soil, nx, a.y + k)
        if (clear) {
          a.y += s
          break
        }
      }
    return
  }
  if (a.vy < 0) return
  for (let s = 1; s <= STEP; s++) {
    if (!fits(soil, a.x, a.y - s)) return
    if (fits(soil, nx, a.y - s)) {
      a.x = nx
      a.y -= s
      return
    }
  }
}

/** 파는 방향으로 몸이 지나갈 자리에서, 가까운 흙부터 한 삽을 고른다 */
function pickShovel(soil: Soil, a: Actor, { dx, dy }: Dir) {
  const side = dx === 0 ? 1 : 0
  const top = dx === 0 && dy === 1 ? 0 : HEADROOM
  const picked: number[] = []
  const seen = new Set<number>()
  let edge = false
  const reach = dx !== 0 && dy !== 0 ? Math.round(REACH * Math.SQRT1_2) : REACH
  for (let t = 0; t <= reach; t++)
    for (let cy = a.y + BODY_H - 1 + dy * t; cy >= a.y - top + dy * t; cy--)
      for (let cx = a.x - side + dx * t; cx < a.x + BODY_W + side + dx * t; cx++) {
        if (cx < 0 || cx >= W || cy >= H) {
          edge = true
          continue
        }
        if (cy < 0) continue
        const i = cy * W + cx
        if (soil[i] !== 1 || seen.has(i)) continue
        seen.add(i)
        picked.push(i)
        if (picked.length === SHOVEL) return { picked, edge }
      }
  return { picked, edge }
}

/** 땅에서 떨어져 나와 공중에 뜬 작은 흙덩이를 무너뜨린다 */
function collapseLoose(soil: Soil): number[] {
  const seen = new Uint8Array(W * H)
  const removed: number[] = []
  const flood = (starts: number[]) => {
    const group: number[] = []
    const stack: number[] = []
    const visit = (i: number) => {
      if (soil[i] !== 1 || seen[i]) return
      seen[i] = 1
      stack.push(i)
    }
    starts.forEach(visit)
    while (stack.length) {
      const i = stack.pop()!
      group.push(i)
      const x = i % W
      if (x > 0) visit(i - 1)
      if (x < W - 1) visit(i + 1)
      if (i >= W) visit(i - W)
      if (i < W * (H - 1)) visit(i + W)
    }
    return group
  }
  const anchors: number[] = []
  for (let x = 0; x < W; x++) anchors.push((H - 1) * W + x)
  for (let y = 0; y < H; y++) anchors.push(y * W, y * W + W - 1)
  flood(anchors)
  for (let i = 0; i < W * H; i++) {
    if (soil[i] !== 1 || seen[i]) continue
    const group = flood([i])
    if (group.length > LOOSE_MAX) continue
    for (const g of group) {
      soil[g] = 0
      removed.push(g)
    }
  }
  return removed
}

function dig(soil: Soil, a: Actor, grounded: boolean): StepResult {
  if (a.y + BODY_H <= 0 && grounded) a.aim = { dx: 0, dy: 1 } // 땅 위에서는 늘 아래로
  const { picked, edge } = pickShovel(soil, a, a.aim)
  if (picked.length === 0) return { removed: [], blocked: edge ? 'edge' : 'empty' }
  for (const i of picked) soil[i] = 0
  return { removed: [...picked, ...collapseLoose(soil)], blocked: null }
}

/** 1/60초를 진행한다. soil과 a를 직접 고친다 */
export function step(soil: Soil, a: Actor, input: Input): StepResult {
  const dir = toDir(input.x, input.y)
  if (dir.dx || dir.dy) a.aim = dir
  if (dir.dx) a.facing = dir.dx
  if (a.cooldown > 0) a.cooldown--

  const grounded = !fits(soil, a.x, a.y + 1)
  const up = dir.dy < 0
  let result: StepResult = { removed: [], blocked: null }

  if (input.dig) {
    // 파는 동안에는 걷지 않는다. 매달린 채 옆이나 위를 파는 것만 버틸 수 있다
    a.fx = 0
    if (a.cooldown === 0) {
      result = dig(soil, a, grounded)
      a.cooldown = DIG_TICKS
    }
    a.climbing = a.climbing && (dir.dx !== 0 || up) && dir.dy <= 0 && hasGrip(soil, a.x, a.y, true)
  } else {
    const wasClimbing = a.climbing
    a.climbing = up && hasGrip(soil, a.x, a.y, wasClimbing)
    if (a.climbing) {
      if (!wasClimbing) a.fy = 0
      a.fy -= CLIMB
      if (a.fy <= -1) {
        a.fy += 1
        if (fits(soil, a.x, a.y - 1) && hasGrip(soil, a.x, a.y - 1, true)) a.y--
      }
    } else if (up && grounded && !a.upHeld) {
      a.vy = -JUMP
    }
    if (dir.dx) {
      if (Math.sign(a.fx) !== dir.dx) a.fx = 0
      a.fx += dir.dx * (a.climbing ? CLIMB : WALK)
      if (Math.abs(a.fx) >= 1) {
        a.fx -= dir.dx
        moveSideways(soil, a, dir.dx, grounded && !a.climbing && a.vy >= 0)
      }
    } else a.fx = 0
  }
  a.upHeld = up

  if (a.climbing) {
    a.vy = 0
    return result
  }
  if (a.vy >= 0 && !fits(soil, a.x, a.y + 1)) {
    a.vy = 0
    a.fy = 0
    return result
  }
  a.vy = Math.min(MAX_FALL, a.vy + GRAVITY)
  a.fy += a.vy
  while (Math.abs(a.fy) >= 1) {
    const s = Math.sign(a.fy)
    if (!fits(soil, a.x, a.y + s)) {
      a.vy = 0
      a.fy = 0
      break
    }
    a.y += s
    a.fy -= s
  }
  return result
}

/** near에서 가장 가까운, 발밑이 단단한 땅 위 자리 */
export function findSurfaceSpot(soil: Soil, near: number) {
  const firm = (x: number) => {
    if (x < 0 || x > W - BODY_W) return false
    for (let cx = x; cx < x + BODY_W; cx++) if (!isSolid(soil, cx, 0)) return false
    return true
  }
  for (let d = 0; d < W; d++) {
    if (firm(near - d)) return near - d
    if (firm(near + d)) return near + d
  }
  return null
}

/** 날이 바뀌었을 때 캐릭터를 땅 위의 단단한 자리로 옮긴다 */
export function moveToSurface(soil: Soil, a: Actor) {
  const x = findSurfaceSpot(soil, a.x)
  // 땅 윗줄이 모두 파였으면 제자리에 둔다. 빈 곳에 서 있으니 끼지는 않는다
  if (x !== null) Object.assign(a, createActor(x, a.facing))
}
