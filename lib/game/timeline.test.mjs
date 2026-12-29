import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY, HOUR, hardenMs } from './treasure.ts'
import { advance, statusOf } from './timeline.ts'

const T0 = new Date(2026, 11, 29, 10).getTime()
const post = (id, over = {}) => {
  const { level = 1, buriedAt = T0 } = over
  return {
    id, text: id, author: '익명', level, mineral: null, buriedAt, hardenAt: buriedAt + hardenMs(level),
    x: 0, dugAt: null, replies: [], example: false, mine: true, ...over,
  }
}
const many = (n) => Array.from({ length: n }, (_, i) => post(`p${i}`, { buriedAt: T0 + i }))

test('첫 글은 다 굳고 하루 뒤 캐지고, 그 순간 예시 답장과 알림 두 개가 생긴다', () => {
  // 어떤 id여도 첫 글이면 반드시 일어난다
  for (let i = 0; i < 100; i++) {
    const before = [post(`first${i}`)]
    const at = T0 + HOUR + DAY
    assert.deepEqual(advance(before, T0, at - 1).notis, [])
    const { posts, notis } = advance(before, at - 1, at, ['가', '나'])
    assert.equal(posts[0].dugAt, at)
    assert.equal(posts[0].replies.length, 1)
    assert.equal(posts[0].replies[0].from, 'example')
    assert.equal(posts[0].replies[0].at, at)
    assert.ok(['가', '나'].includes(posts[0].replies[0].text))
    assert.deepEqual(notis.map((n) => [n.kind, n.at, n.example, n.read]), [
      ['dug', at, true, false],
      ['reply', at, true, false],
    ])
    assert.equal(before[0].dugAt, null, '받은 글을 고치면 안 된다')
  }
})

test('첫 글은 목록 순서가 아니라 묻은 시각으로 정한다', () => {
  const list = many(200).reverse()
  const { posts } = advance(list, T0, T0 + 9 * DAY)
  assert.equal(statusOf(posts.at(-1), T0 + 9 * DAY).kind, 'replied')
})

test('두 번째 글부터는 70%쯤만 캐지고, 답장은 달리기도 안 달리기도 한다', () => {
  const { posts, notis } = advance(many(4001), T0, T0 + 90 * DAY)
  const rest = posts.slice(1)
  const dug = rest.filter((p) => p.dugAt !== null)
  const replied = dug.filter((p) => p.replies.length > 0)
  assert.ok(Math.abs(dug.length / rest.length - 0.7) < 0.03, `${dug.length / rest.length}`)
  assert.ok(Math.abs(replied.length / dug.length - 0.6) < 0.04, `${replied.length / dug.length}`)
  // 답장이 없어도 캐졌다는 알림은 온다
  assert.equal(notis.filter((n) => n.kind === 'dug').length, dug.length + 1)
  assert.equal(notis.filter((n) => n.kind === 'reply').length, replied.length + 1)
})

test('90일을 한 번에 건너뛰어도 한 시간씩 흐른 것과 결과가 같고, 순서대로 나온다', () => {
  const start = [
    post('늦게 굳음', { level: 7 }),
    ...Array.from({ length: 30 }, (_, i) => post(`q${i}`, { level: (i % 7) + 1, buriedAt: T0 + i * HOUR })),
  ]
  const end = T0 + 90 * DAY
  const jump = advance(start, T0, end)
  let posts = start
  const notis = []
  for (let t = T0; t < end; t += HOUR) {
    const r = advance(posts, t, t + HOUR)
    posts = r.posts
    notis.push(...r.notis)
  }
  assert.deepEqual(jump.posts, posts)
  const order = (list) => list.map((n) => n.at)
  assert.deepEqual(order(jump.notis), order(jump.notis).toSorted((a, b) => a - b))
  const byId = (list) => list.toSorted((a, b) => (a.id < b.id ? -1 : 1))
  assert.deepEqual(byId(jump.notis), byId(notis))
})

test('같은 구간을 다시 계산해도 두 번 일어나지 않고, 안 캐진 글은 계속 안 캐진다', () => {
  const start = many(300)
  const end = T0 + 90 * DAY
  const once = advance(start, T0, end)
  const again = advance(once.posts, T0, end)
  assert.deepEqual(again.posts, once.posts)
  assert.deepEqual(again.notis, [])
  assert.deepEqual(advance(start, T0, end), once, '저장하기 전에 다시 계산해도 같다')
  assert.deepEqual(advance(once.posts, end, end + 900 * DAY).notis, [])
})

test('사이트를 닫아 둔 사이에 일어났어야 할 일도 놓치지 않는다', () => {
  const later = T0 + 5 * DAY
  assert.equal(advance([post('a')], later, later + 1).notis.length, 2)
})

test('시각이 거꾸로 가면 아무 일도 없다', () => {
  assert.deepEqual(advance([post('a')], T0 + 9 * DAY, T0 + 8 * DAY).notis, [])
})

test('내가 직접 캔 내 글은 캐짐이 되지만 알림과 예시 답장이 없다', () => {
  const mine = post('a', { dugAt: T0 + 2 * HOUR })
  const { posts, notis } = advance([mine], T0, T0 + 90 * DAY)
  assert.deepEqual(notis, [])
  assert.deepEqual(posts, [mine])
  assert.equal(statusOf(posts[0], T0 + 90 * DAY).kind, 'dug')
})

test('예시 글은 저절로 캐지지 않는다', () => {
  const { posts, notis } = advance([post('a', { mine: false, example: true })], T0, T0 + 90 * DAY)
  assert.equal(posts[0].dugAt, null)
  assert.deepEqual(notis, [])
})

test('상태는 굳는 중(남은 시간), 다 굳음, 캐짐, 답장 옴이다', () => {
  const p = post('a')
  assert.deepEqual(statusOf(p, T0 + HOUR / 4), { kind: 'hardening', remainingMs: (HOUR * 3) / 4 })
  assert.deepEqual(statusOf(p, T0 + HOUR), { kind: 'hardened' })
  const reply = (from) => ({ id: 'r', text: 'r', at: T0, from })
  assert.equal(statusOf({ ...p, dugAt: T0 }, T0).kind, 'dug')
  assert.equal(statusOf({ ...p, dugAt: T0, replies: [reply('me')] }, T0).kind, 'dug')
  assert.equal(statusOf({ ...p, dugAt: T0, replies: [reply('example')] }, T0).kind, 'replied')
})
