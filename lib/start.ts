/*
 * 처음 들어온 사람의 땅. 예시 글을 놓는다.
 * 기준: docs/PRD.md 「미리 넣어둘 내용」
 */
import { DIGGABLE_POSTS, DUG_POSTS, HARDENING_POSTS, type ExamplePost } from './content/posts.ts'
import { hardenMs } from './game/treasure.ts'
import { DAY, HOUR, type Palette, type Post, type SaveData } from './storage.ts'

/** 내 두더지가 처음 서는 자리 */
export const START_X = 70

/*
 * 캘 수 있는 글의 가로 자리. 얕은 글부터 차례대로다.
 * 무작위로 파는 사람을 돌려 보고, 첫날 글을 거의 만나면서 질문 돌도 절반쯤 나오는 배치를 골랐다.
 */
export const DIGGABLE_X = [24, 51, 79, 107, 44, 65, 93, 127, 100, 134, 58, 86, 38, 72, 10, 113, 120, 31, 3, 17]
const HARDENING_X = [6, 126, 18, 138]

function toPost(p: ExamplePost, x: number, now: number, dugAt: number | null): Post {
  const buriedAt = now - p.daysAgo * DAY
  return {
    id: p.id,
    text: p.text,
    author: p.author,
    level: p.level,
    mineral: { ...p.mineral, palette: [...p.mineral.palette] as Palette },
    buriedAt,
    hardenAt: buriedAt + hardenMs(p.level),
    x,
    dugAt,
    replies: p.replies.map((text, i) => ({ id: `${p.id}-r${i}`, text, at: dugAt ?? now, from: 'example' })),
    example: true,
    mine: false,
  }
}

export function startPosts(now: number, xs = DIGGABLE_X): Post[] {
  const diggable = [...DIGGABLE_POSTS].sort((a, b) => a.daysAgo - b.daysAgo)
  return [
    ...diggable.map((p, i) => toPost(p, xs[i], now, null)),
    ...HARDENING_POSTS.map((p, i) => toPost(p, HARDENING_X[i], now, null)),
    ...DUG_POSTS.map((p, i) => toPost(p, 0, now, now - (i + 1) * HOUR)),
  ]
}

export function createSave(now: number): SaveData {
  return {
    posts: startPosts(now),
    digLog: { shovels: 0 },
    notis: [],
    hiddenIds: [],
    skippedMs: 0,
  }
}
