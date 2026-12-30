/*
 * 예시 두더지가 스스로 다니는 규칙. 화면을 전혀 모르는 순수한 계산만 둔다.
 * 묻힌 글 가까이에서는 비켜 간다. 글을 먼저 캐 가지 않게 하려는 것이다.
 */
import { NO_INPUT, SURFACE_Y, inSoil, type Input, type Mole } from './mole.ts'
import { SIZE, type Spot } from './treasure.ts'

const ROAM_X = 55 // 처음 자리에서 좌우로 다니는 범위
const ROAM_Y = 60 // 파고 내려가는 깊이
const PACE = 0.45 // 나보다 느긋하게 다닌다
const KEEP_AWAY = 20 // 글에서 이만큼 안으로 들어오면 비킨다

export type Npc = {
  home: number
  seed: number
  target: Spot | null
  /** 쉬거나 한 곳을 향해 갈 남은 시간 */
  ticks: number
}

export const createNpc = (home: number, seed: number): Npc => ({ home, seed, target: null, ticks: 120 })

function rand(npc: Npc) {
  npc.seed = (npc.seed + 0x6d2b79f5) | 0
  let n = Math.imul(npc.seed ^ (npc.seed >>> 15), 1 | npc.seed)
  n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n
  return ((n ^ (n >>> 14)) >>> 0) / 4294967296
}

/** 이번 1/60초의 움직임을 정한다. npc를 직접 고친다 */
export function npcInput(npc: Npc, m: Mole, minerals: readonly Spot[]): Input {
  npc.ticks--
  const { target } = npc
  if (!target) {
    if (npc.ticks > 0) return NO_INPUT
    const under = rand(npc) < 0.65
    npc.target = {
      x: npc.home + (rand(npc) * 2 - 1) * ROAM_X,
      y: under ? 8 + rand(npc) * (ROAM_Y - 8) : SURFACE_Y,
    }
    npc.ticks = 420
    return NO_INPUT
  }
  const dx = target.x - m.x
  const dy = target.y - m.y
  const left = Math.hypot(dx, dy)
  // 땅 위로 가는 길이면 몸이 다 나온 뒤에야 도착한 것이다
  const arrived = target.y === SURFACE_Y ? !inSoil(m) && Math.abs(dx) < 4 : left < 4
  if (arrived || npc.ticks <= 0) {
    npc.target = null
    npc.ticks = 40 + Math.floor(rand(npc) * 120)
    return NO_INPUT
  }
  let x = dx / left
  let y = dy / left
  if (inSoil(m) || y > 0)
    for (const s of minerals) {
      const ax = m.x - (s.x + SIZE / 2)
      const ay = m.y - (s.y + SIZE / 2)
      const d = Math.hypot(ax, ay) || 1
      if (d >= KEEP_AWAY) continue
      const push = (3 * (KEEP_AWAY - d)) / (KEEP_AWAY - 10)
      x += (ax / d) * push
      y += (ay / d) * push
    }
  const len = Math.hypot(x, y)
  return len < 0.05 ? NO_INPUT : { x: (x / len) * PACE, y: (y / len) * PACE }
}
