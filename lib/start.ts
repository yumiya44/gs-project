/*
 * 처음 들어온 사람의 땅. 예시 글과 메워지는 중인 굴을 놓는다.
 * 기준: docs/PRD.md 「미리 넣어둘 내용」
 */
import { DIGGABLE_POSTS, DUG_POSTS, HARDENING_POSTS, type ExamplePost } from './content/posts.ts'
import { W } from './game/engine.ts'
import { hardenMs } from './game/treasure.ts'
import { DAY, HOUR, startOfDay, type Hole, type Palette, type Post, type SaveData } from './storage.ts'

/** 내 캐릭터가 처음 서는 자리 */
export const START_X = 66

/*
 * 캘 수 있는 글의 가로 자리. 얕은 글부터 차례대로다.
 * 무작위로 파는 사람을 돌려 보고, 첫날 글을 거의 만나면서 질문 돌도 절반쯤 나오는 배치를 골랐다.
 */
export const DIGGABLE_X = [24, 51, 79, 107, 44, 65, 93, 127, 100, 134, 58, 86, 38, 72, 10, 113, 120, 31, 3, 17]
const HARDENING_X = [6, 126, 18, 138]

type Box = { x: number; y: number; w: number; h: number }
const START_HOLES: { boxes: Box[]; daysAgo: number }[] = [
  { boxes: [{ x: 34, y: 0, w: 10, h: 50 }], daysAgo: 3.4 },
  {
    boxes: [
      { x: 96, y: 0, w: 10, h: 40 },
      { x: 74, y: 26, w: 22, h: 14 },
      { x: 74, y: 40, w: 10, h: 18 },
    ],
    daysAgo: 1.4,
  },
  // 다 메워져서 밝은 자국만 남은 굴
  { boxes: [{ x: 122, y: 0, w: 10, h: 34 }, { x: 108, y: 20, w: 14, h: 14 }], daysAgo: 20 },
]

export function startHoles(now: number): Hole[] {
  return START_HOLES.map(({ boxes, daysAgo }) => {
    const cells: number[] = []
    for (const b of boxes)
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) cells.push(y * W + x)
    return { cells, dugAt: now - daysAgo * DAY }
  })
}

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
    holes: startHoles(now),
    digLog: { day: startOfDay(now), count: 0, shovels: 0 },
    notis: [],
    hiddenIds: [],
    skippedMs: 0,
  }
}
