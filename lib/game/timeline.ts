/*
 * 시간이 흐르면 내 글에 일어나는 일. 화면을 전혀 모르는 순수한 계산만 둔다. 받은 값은 고치지 않는다.
 * 기준: docs/PRD.md 「답장과 알림」
 */
import { DAY, type Post, type Reply } from './treasure.ts'

const DIG_DELAY = DAY // 다 굳고 나서 캐지기까지
const DUG_CHANCE = 0.7 // 두 번째 글부터 캐질 확률
const REPLY_CHANCE = 0.6 // 두 번째 글부터, 캐졌을 때 예시 답장이 달릴 확률
const DEFAULT_REPLIES = ['나도 그런 적 있어. 생각보다 아무도 기억 못 하더라']

export type Noti = {
  id: string
  postId: string
  kind: 'dug' | 'reply'
  at: number
  read: boolean
  example: boolean
}

/** 글마다 정해진 0~1의 수. 같은 글과 용도면 늘 같다 */
function fate(post: Post, use: string) {
  let h = 0x811c9dc5
  for (const ch of `${use}:${post.id}:${post.buriedAt}`)
    h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 맨 처음 묻은 내 글의 id */
function firstMineId(posts: readonly Post[]) {
  let first: Post | null = null
  for (const p of posts) if (p.mine && (!first || p.buriedAt < first.buriedAt)) first = p
  return first?.id ?? null
}

/**
 * from에서 to까지 시간이 흐른 뒤의 글과, 새로 생긴 알림(오래된 것부터).
 * 이미 캐진 글은 건너뛰므로 같은 구간을 다시 계산해도 두 번 일어나지 않는다.
 * 사이트를 닫아 둔 사이의 일도 놓치지 않게, from보다 전에 일어났어야 할 일도 함께 처리한다.
 */
export function advance<P extends Post>(
  posts: readonly P[],
  from: number,
  to: number,
  replyTexts: readonly string[] = DEFAULT_REPLIES,
): { posts: P[]; notis: Noti[] } {
  if (to < from) return { posts: [...posts], notis: [] }
  const texts = replyTexts.length > 0 ? replyTexts : DEFAULT_REPLIES
  const firstId = firstMineId(posts)
  const notis: Noti[] = []

  const next = posts.map((post): P => {
    const at = post.hardenAt + DIG_DELAY
    if (!post.mine || post.dugAt !== null || at > to) return post
    const first = post.id === firstId
    if (!first && fate(post, 'dug') >= DUG_CHANCE) return post

    const noti = { postId: post.id, at, read: false, example: true }
    notis.push({ ...noti, id: `dug-${post.id}`, kind: 'dug' })
    if (!first && fate(post, 'reply') >= REPLY_CHANCE) return { ...post, dugAt: at }

    notis.push({ ...noti, id: `reply-${post.id}`, kind: 'reply' })
    const text = texts[Math.floor(fate(post, 'text') * texts.length)]
    const reply: Reply = { id: `example-${post.id}`, text, at, from: 'example' }
    return { ...post, dugAt: at, replies: [...post.replies, reply] }
  })
  // 정렬은 순서를 지키므로 같은 시각이면 캐짐이 답장보다 먼저다
  return { posts: next, notis: notis.sort((a, b) => a.at - b.at) }
}

export type Status =
  | { kind: 'hardening'; remainingMs: number }
  | { kind: 'hardened' }
  | { kind: 'dug' }
  | { kind: 'replied' }

/** 굳는 중, 다 굳음, 캐짐, 답장 옴. 내가 단 답장만 있으면 「캐짐」이다 */
export function statusOf(post: Post, now: number): Status {
  if (post.dugAt !== null)
    return { kind: post.replies.some((r) => r.from !== 'me') ? 'replied' : 'dug' }
  if (now < post.hardenAt) return { kind: 'hardening', remainingMs: post.hardenAt - now }
  return { kind: 'hardened' }
}
