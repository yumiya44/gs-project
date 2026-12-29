/*
 * 예시 캐릭터가 무엇을 할지 정한다. 화면을 모르는 계산만 둔다.
 * 기준: docs/PRD.md 「예시 캐릭터」
 *
 * 걷기(walk) → 파기(dig) → 쉬기(rest) → 오르기(climb) → 걷기를 되풀이한다.
 */
import { BODY_H, BODY_W, NO_INPUT, W, fits, step } from './engine.ts'
import type { Actor, Input, Soil } from './engine.ts'

export const HOLES_PER_DAY = 2 // 한 명이 하루에 파는 굴
export const MINERAL_SIZE = 6
export const KEEP_AWAY = 4 // 광물 둘레에 남겨 두는 흙의 두께
const WALL = 6 // 새 굴과 옛 굴 사이에 남기는 땅
const LOW_STEP = 3 // 걸어서 오르내리는 턱. engine의 STEP과 같다
const ADVANCE = 18 // 옆으로 판 만큼 걸어 들어가는 시간
const PAD_TICKS = 6 // 오르는 길을 찾을 때 한 방향을 누르는 시간
const CLIMB_PER_PAD = 2.6 // 그동안 기어오르는 높이
const MAX_SEARCH = 20000

/** 왼쪽 위 좌표 */
export type Mineral = { x: number; y: number }
export type Pad = readonly [x: number, y: number]

/** JSON으로 저장할 수 있다 */
export type Npc = {
  seed: number
  phase: 'walk' | 'dig' | 'rest' | 'climb'
  /** 지금 하는 일이 끝날 때까지 남은 틱 */
  ticks: number
  dir: 1 | -1
  day: number | string | null
  /** 오늘 판 굴 */
  holes: number
  /** 땅 위에서 내려온 뒤로 팠는가 */
  dug: boolean
  /** 앞의 굴로 들어가기로 했는가 */
  enter: boolean
  /** 남은 삽질 */
  down: number
  side: number
  plan: Pad[]
}

export type Situation = {
  soil: Soil
  actor: Actor
  minerals: Mineral[]
  /** 오늘을 나타내는 값. 바뀌면 다시 2개를 팔 수 있다 */
  day: number | string
}

export function createNpc(seed: number): Npc {
  const npc: Npc = {
    seed, phase: 'walk', ticks: 0, dir: 1, day: null,
    holes: 0, dug: false, enter: false, down: 0, side: 0, plan: [],
  }
  npc.dir = random(npc) < 0.5 ? 1 : -1
  startWalk(npc)
  return npc
}

/** 0 이상 1 미만. seed가 같으면 늘 같은 순서로 나온다 */
function random(npc: Npc) {
  npc.seed = (npc.seed + 0x6d2b79f5) | 0
  let t = Math.imul(npc.seed ^ (npc.seed >>> 15), 1 | npc.seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (npc: Npc, min: number, max: number) =>
  min + Math.floor(random(npc) * (max - min + 1))

function startWalk(npc: Npc) {
  npc.phase = 'walk'
  npc.ticks = between(npc, 120, 360)
}
function startRest(npc: Npc) {
  npc.phase = 'rest'
  npc.ticks = between(npc, 60, 180)
}
function startDig(npc: Npc) {
  npc.phase = 'dig'
  npc.ticks = 0
  npc.down = between(npc, 8, 16)
  npc.side = between(npc, 0, 14)
  npc.dir = random(npc) < 0.5 ? 1 : -1
}

const feet = (a: Actor) => a.y + BODY_H
const isGrounded = (soil: Soil, a: Actor) => !fits(soil, a.x, a.y + 1)
const isOnSurface = (soil: Soil, a: Actor) => feet(a) <= 0 && isGrounded(soil, a)

/** 바로 앞에 걸어서 건널 수 없는 굴이 있는가 */
function holeAhead(soil: Soil, a: Actor, dir: 1 | -1) {
  for (let d = 1; d <= 4; d++) {
    const x = dir === 1 ? a.x + BODY_W - 1 + d : a.x - d
    if (x < 0 || x >= W) return false
    let depth = 0
    while (depth <= LOW_STEP && soil[depth * W + x] === 0) depth++
    if (depth > LOW_STEP) return true
  }
  return false
}

/** 새 굴을 파도 옆 굴과 이어지지 않을 만큼 땅이 넓은가 */
function hasRoom(soil: Soil, a: Actor) {
  for (let x = a.x - WALL; x < a.x + BODY_W + WALL; x++)
    if (x < 0 || x >= W || soil[x] !== 1) return false
  return true
}

const nearMineral = (cell: number, minerals: Mineral[]) => {
  const x = cell % W
  const y = Math.floor(cell / W)
  return minerals.some(
    (m) =>
      x >= m.x - KEEP_AWAY && x < m.x + MINERAL_SIZE + KEEP_AWAY &&
      y >= m.y - KEEP_AWAY && y < m.y + MINERAL_SIZE + KEEP_AWAY,
  )
}

const PADS: Pad[] = [[0, 0], [-1, 0], [1, 0], [-1, -1], [1, -1], [0, -1]]

/**
 * 파지 않고 땅 위로 올라가는 길을 engine의 step으로 미리 움직여 보며 찾는다.
 * 돌려준 방향을 하나에 PAD_TICKS 틱씩 누르면 된다. 길이 없으면 null
 */
export function planClimb(soil: Soil, start: Actor): Pad[] | null {
  type Node = { a: Actor; pad: Pad | null; from: Node | null; steps: number }
  const keyOf = (a: Actor) => `${a.x},${a.y},${a.climbing},${a.upHeld},${Math.round(a.vy * 4)}`
  const queue: Node[][] = [] // 땅 위까지 남은 걸음이 적어 보이는 순서로 묶는다
  const push = (n: Node) => {
    const rank = Math.round(n.steps + (1.2 * Math.max(0, feet(n.a))) / CLIMB_PER_PAD)
    ;(queue[rank] ??= []).push(n)
    return rank
  }
  const seen = new Set([keyOf(start)])
  let rank = push({ a: { ...start }, pad: null, from: null, steps: 0 })
  while (rank < queue.length) {
    const node = queue[rank]?.pop()
    if (!node) {
      rank++
      continue
    }
    for (const pad of PADS) {
      const a = { ...node.a }
      for (let i = 0; i < PAD_TICKS; i++) step(soil, a, { x: pad[0], y: pad[1], dig: false })
      const next: Node = { a, pad, from: node, steps: node.steps + 1 }
      if (isOnSurface(soil, a)) {
        const plan: Pad[] = []
        for (let n: Node | null = next; n?.pad; n = n.from) plan.push(n.pad)
        return plan.reverse()
      }
      const key = keyOf(a)
      if (seen.has(key)) continue
      if (seen.size >= MAX_SEARCH) return null
      seen.add(key)
      rank = Math.min(rank, push(next))
    }
  }
  return null
}

/**
 * 이번 1/60초에 할 일을 정한다. npc를 직접 고치고, soil과 actor는 고치지 않는다.
 * 부른 뒤 흙이 바뀌기 전에 바로 step(soil, actor, 돌려받은 값)을 불러야 한다.
 */
export function npcInput(npc: Npc, now: Situation): Input {
  if (npc.day !== now.day) {
    npc.day = now.day
    npc.holes = 0
    if (npc.phase === 'dig') startRest(npc)
  }
  switch (npc.phase) {
    case 'walk':
      return walk(npc, now)
    case 'dig':
      return dig(npc, now)
    case 'rest':
      return rest(npc, now)
    case 'climb':
      return climb(npc, now)
  }
}

function walk(npc: Npc, { soil, actor }: Situation): Input {
  if (!isGrounded(soil, actor)) return NO_INPUT
  if (feet(actor) > LOW_STEP) {
    // 굴에 떨어졌다
    npc.enter = false
    startRest(npc)
    return NO_INPUT
  }
  if (feet(actor) <= 0) npc.dug = false
  if (--npc.ticks <= 0) {
    if (npc.holes < HOLES_PER_DAY && random(npc) < 0.6 && hasRoom(soil, actor)) startDig(npc)
    else startRest(npc)
    return NO_INPUT
  }
  if (!holeAhead(soil, actor, npc.dir)) npc.enter = false
  else if (!npc.enter) {
    // 굴 앞에서는 돌아서거나 들어간다
    if (random(npc) < 0.4) npc.enter = true
    else npc.dir = npc.dir === 1 ? -1 : 1
  }
  if (npc.dir === 1 ? actor.x >= W - BODY_W : actor.x <= 0) npc.dir = npc.dir === 1 ? -1 : 1
  return { x: npc.dir, y: 0, dig: false }
}

function dig(npc: Npc, { soil, actor, minerals }: Situation): Input {
  if (npc.ticks > 0) {
    npc.ticks--
    return isGrounded(soil, actor) ? { x: npc.dir, y: 0, dig: false } : NO_INPUT
  }
  const goingDown = npc.down > 0
  if (!goingDown && npc.side <= 0) {
    startRest(npc)
    return NO_INPUT
  }
  if (!goingDown && !isGrounded(soil, actor)) return NO_INPUT
  const input: Input = goingDown ? { x: 0, y: 1, dig: true } : { x: npc.dir, y: 0, dig: true }
  if (actor.cooldown > 1) return input // 아직 삽을 드는 중이라 파이지 않는다

  // 실제로 파기 전에 복사본에서 파 보고, 무너지는 흙까지 광물에서 떨어져 있는지 본다
  const { removed, blocked } = step(soil.slice(), { ...actor }, input)
  if (removed.some((cell) => nearMineral(cell, minerals))) {
    if (isOnSurface(soil, actor)) startWalk(npc)
    else startRest(npc)
    return NO_INPUT
  }
  if (removed.length === 0) {
    if (goingDown) {
      if (blocked === 'edge') npc.down = 0
    } else if (blocked === 'edge') npc.side = 0
    else {
      npc.side--
      npc.ticks = ADVANCE
    }
    return NO_INPUT
  }
  if (!npc.dug) {
    npc.dug = true
    npc.holes++
  }
  if (goingDown) npc.down--
  else npc.side--
  return input
}

function rest(npc: Npc, { soil, actor }: Situation): Input {
  if (--npc.ticks > 0) return NO_INPUT
  if (isOnSurface(soil, actor)) startWalk(npc)
  else if (!npc.dug && npc.holes < HOLES_PER_DAY && random(npc) < 0.5) startDig(npc) // 옛 굴을 이어서 판다
  else {
    npc.phase = 'climb'
    npc.plan = []
    npc.ticks = 0
  }
  return NO_INPUT
}

function climb(npc: Npc, { soil, actor }: Situation): Input {
  if (isOnSurface(soil, actor)) {
    npc.plan = []
    if (holeAhead(soil, actor, npc.dir)) npc.dir = npc.dir === 1 ? -1 : 1
    startWalk(npc)
    return NO_INPUT
  }
  if (npc.plan.length === 0) {
    const plan = planClimb(soil, actor)
    if (!plan) {
      startRest(npc) // 길이 막혔으면 조금 뒤에 다시 찾는다
      return NO_INPUT
    }
    npc.plan = plan
    npc.ticks = PAD_TICKS
  }
  const [x, y] = npc.plan[0]
  if (--npc.ticks <= 0) {
    npc.plan.shift()
    npc.ticks = PAD_TICKS
  }
  return { x, y, dig: false }
}
