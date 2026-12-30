/*
 * 저장하고 불러오는 코드는 모두 여기에 둔다. 나중에 DB를 붙일 때 이 파일을 중심으로 고친다.
 * 기준: docs/PRD.md 「저장되는 것」
 *
 * 시각은 모두 ms 숫자다. 현재 시각은 늘 currentTime(skippedMs)로 구한다.
 * 이름을 가리기 전의 원문과 캐릭터 위치는 저장하지 않는다.
 */

import { LAND_LEFT, LAND_RIGHT } from './game/mole.ts'
import { SIZE } from './game/treasure.ts'

export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR

/** 어두운 색에서 밝은 색 순서의 hex 색 5개 */
export type Palette = [string, string, string, string, string]
/** seed가 모양을 정한다. 함께 저장해서 같은 글은 늘 같은 모양으로 보인다 */
export type Mineral = { name: string; desc: string; palette: Palette; seed: number }
export type Reply = { id: string; text: string; at: number; from: 'me' | 'example' }
export type Post = {
  id: string
  /** 이름을 가린 글 */
  text: string
  author: string
  /** 1~10 */
  level: number
  mineral: Mineral
  buriedAt: number
  hardenAt: number
  /** 땅에서의 가로 위치. 깊이는 buriedAt으로 계산한다 */
  x: number
  /** 묻을 때의 깊이. 없으면 땅 맨 위에 묻은 것이다 */
  startY?: number
  /** 아직 캐지지 않았으면 null */
  dugAt: number | null
  replies: Reply[]
  example: boolean
  mine: boolean
}
/** shovels는 마지막으로 캔 뒤 글에 닿지 않고 판 횟수 */
export type DigLog = { shovels: number }
export type Noti = {
  id: string
  postId: string
  kind: 'dug' | 'reply'
  at: number
  read: boolean
  example: boolean
}
export type SaveData = {
  posts: Post[]
  digLog: DigLog
  notis: Noti[]
  /** 신고해서 내 화면에서 숨긴 글의 id */
  hiddenIds: string[]
  /** 시연 도구로 감은 시간의 합 */
  skippedMs: number
}

const KEY = 'burygo'
const VERSION = 4
/** 땅의 가로가 절반이던 때의 저장. 불러올 때 가로 자리를 두 배로 벌린다 */
const NARROW_VERSION = 2
/** 글에 닿기만 해도 캐지던 때의 저장. 댓글을 달지 않은 글은 땅으로 돌려보낸다 */
const AUTO_DIG_VERSION = 3

/** 감은 시간을 더한 현재 시각 */
export const currentTime = (skippedMs: number) => Date.now() + skippedMs

/* ── 읽은 내용이 형식에 맞는지 확인 ── */

type Check = (v: unknown) => boolean
const str: Check = (v) => typeof v === 'string'
const bool: Check = (v) => typeof v === 'boolean'
const num: Check = (v) => Number.isFinite(v)
const count: Check = (v) => Number.isInteger(v) && (v as number) >= 0
const oneOf =
  (...all: unknown[]): Check =>
  (v) =>
    all.includes(v)
const list =
  (item: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(item)
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    typeof v === 'object' &&
    v !== null &&
    Object.entries(fields).every(([k, check]) => check((v as Record<string, unknown>)[k]))

const isColor: Check = (v) => str(v) && /^#[0-9a-f]{6}$/i.test(v as string)
const isPalette: Check = (v) => list(isColor)(v) && (v as unknown[]).length === 5
const isReply = shape({ id: str, text: str, at: num, from: oneOf('me', 'example') })
const isPost = shape({
  id: str,
  text: str,
  author: str,
  level: (v) => count(v) && (v as number) >= 1 && (v as number) <= 10,
  mineral: shape({ name: str, desc: str, palette: isPalette, seed: num }),
  buriedAt: num,
  hardenAt: num,
  x: num,
  startY: (v) => v === undefined || count(v),
  dugAt: (v) => v === null || num(v),
  replies: list(isReply),
  example: bool,
  mine: bool,
})
const isSaveData = shape({
  version: oneOf(VERSION, AUTO_DIG_VERSION, NARROW_VERSION),
  posts: list(isPost),
  digLog: shape({ shovels: count }),
  notis: list(shape({ id: str, postId: str, kind: oneOf('dug', 'reply'), at: num, read: bool, example: bool })),
  hiddenIds: list(str),
  skippedMs: num,
})

/* ── 저장, 불러오기, 지우기. 브라우저가 저장을 막아도 에러를 던지지 않는다 ── */

/** 저장된 것이 없거나, 깨졌거나, 읽을 수 없으면 null */
export function loadGame(): SaveData | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!isSaveData(data)) return null
    const { version, digLog, notis, hiddenIds, skippedMs, ...rest } = data as SaveData & { version: number }
    const posts = rest.posts.map((p) => ({
      ...p,
      // 땅의 가로가 끝없던 때 멀리 묻은 글은 땅의 끝으로 옮긴다
      x: Math.max(LAND_LEFT, Math.min(LAND_RIGHT - SIZE, version <= NARROW_VERSION ? p.x * 2 : p.x)),
      // 처음부터 캐져 있던 예시는 자리(x)가 0이다. 그것은 그대로 둔다
      dugAt: version <= AUTO_DIG_VERSION && p.example && p.x !== 0 && !p.replies.some((r) => r.from === 'me') ? null : p.dugAt,
    }))
    return { posts, digLog: { shovels: digLog.shovels }, notis, hiddenIds, skippedMs }
  } catch {
    return null
  }
}

/** 저장했으면 true */
export function saveGame(data: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, ...data }))
    return true
  } catch {
    return false
  }
}

export function clearGame() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // 저장이 막힌 브라우저에는 지울 것도 없다
  }
}
