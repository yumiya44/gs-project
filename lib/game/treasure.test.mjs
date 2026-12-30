import test from 'node:test'
import assert from 'node:assert/strict'
import * as g from './ground.ts'
import * as t from './treasure.ts'

const { DAY, HOUR, SIZE } = t
const NOW = new Date(2026, 11, 29, 10).getTime()
const post = (id, over = {}) => {
  const { level = 1, buriedAt = NOW } = over
  return {
    id, text: id, author: '익명', level, mineral: null, buriedAt, hardenAt: buriedAt + t.hardenMs(level),
    x: 0, dugAt: null, replies: [], example: true, mine: false, ...over,
  }
}
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let n = Math.imul(a ^ (a >>> 15), 1 | a)
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}
/** 건드린 칸을 기억하는 흙 */
const createSoil = () => {
  const open = new Set()
  return { open, isOpen: (x, y) => open.has(g.keyOf(x, y)) }
}
/** 네모난 자리를 파고 새로 풀린 칸을 돌려준다 */
const carve = ({ open }, x, y, w, h) => {
  const removed = []
  for (let cy = y; cy < y + h; cy++)
    for (let cx = x; cx < x + w; cx++) {
      const key = g.keyOf(cx, cy)
      if (!open.has(key)) removed.push({ x: cx, y: cy })
      open.add(key)
    }
  return removed
}
const assertApart = (spots) => {
  const list = [...spots.values()]
  list.forEach((a, i) => {
    assert.ok(a.y >= 0, `땅 밖: ${a.x},${a.y}`)
    for (const b of list.slice(i + 1))
      assert.ok(Math.abs(a.x - b.x) >= SIZE || Math.abs(a.y - b.y) >= SIZE, '글이 겹침')
  })
}
const shovel = ({ soil = createSoil(), ...over }) =>
  t.resolveShovel({ posts: [], log: { shovels: 0 }, isOpen: soil.isOpen, removed: [{ x: 0, y: 0 }], now: NOW, rand: rng(1), ...over })

test('단계별 굳는 시간은 PRD 표와 같다', () => {
  const hours = [1, 6, 24, 72, 168, 336, 720, 2160, 4320, 8760]
  assert.deepEqual(hours.map((_, i) => t.hardenMs(i + 1) / HOUR), hours)
  assert.throws(() => t.hardenMs(0), RangeError)
  assert.throws(() => t.hardenMs(11), RangeError)
})

test('오래전에 묻은 글일수록 깊이 있다', () => {
  assert.equal(t.depthRatio(NOW, NOW), 0)
  assert.equal(t.depthRatio(NOW - 120 * DAY, NOW), 0.5)
  assert.equal(t.depthRatio(NOW - 360 * DAY, NOW), 0.75)
  let prev = 0
  for (const days of [0, 1, 30, 365, 3650, 1e7]) {
    const y = t.depthOf(NOW - days * DAY, NOW)
    assert.ok(y >= prev)
    prev = y
  }
  assertApart(t.spotsOf([post('a', { x: 999 }), post('b', { x: -5 })], NOW))
})

test('묻는 자리는 무작위이고 겹치지 않으며, 맨 위가 차면 바로 아래를 쓴다', () => {
  const xs = new Set()
  for (let seed = 0; seed < 20; seed++) {
    const rand = rng(seed)
    const posts = []
    let prevY = 0
    for (let i = 0; i < 60; i++) {
      const p = post(`p${i}`, { x: t.pickBuryX(posts, NOW, rand) })
      const before = t.spotsOf(posts, NOW)
      posts.push(p)
      const spots = t.spotsOf(posts, NOW)
      const { y } = spots.get(p.id)
      if (i === 0) xs.add(p.x)
      assert.ok(y >= prevY && y - prevY <= SIZE, '위쪽 빈 곳부터 쓴다')
      prevY = y
      spots.delete(p.id)
      assert.deepEqual(spots, before, '먼저 묻힌 글은 움직이지 않는다')
    }
    assert.ok(prevY > 0)
    assertApart(t.spotsOf(posts, NOW))
  }
  assert.ok(xs.size > 10)
})

test('며칠씩 떨어져 묻은 글들은 시간이 지나 내려가도 겹치지 않는다', () => {
  const rand = rng(5)
  const posts = []
  for (let i = 0; i < 60; i++) {
    const now = NOW + i * 2 * DAY
    posts.push(post(`p${i}`, { buriedAt: now, x: t.pickBuryX(posts, now, rand) }))
    assertApart(t.spotsOf(posts, now))
  }
  for (let d = 120; d < 1500; d += 9) assertApart(t.spotsOf(posts, NOW + d * DAY))
})

test('절반 넘게 드러나야 캔 것이다', () => {
  const p = post('a', { x: 50, buriedAt: NOW - 120 * DAY })
  const spot = t.spotsOf([p], NOW).get('a')
  const soil = createSoil()
  const half = carve(soil, spot.x, spot.y, SIZE, SIZE / 2)
  assert.equal(t.exposure(soil.isOpen, spot), 0.5)
  const first = shovel({ posts: [p], soil, removed: half, log: { shovels: 9 } })
  assert.equal(first.found, null)
  assert.equal(first.glimpse, true)
  assert.equal(first.log.shovels, 0)

  const more = carve(soil, spot.x, spot.y + SIZE / 2, 1, 1)
  const second = shovel({ posts: first.posts, soil, removed: more, log: first.log })
  assert.equal(second.found.post.id, 'a')
  assert.equal(second.posts[0].dugAt, NOW)
  assert.equal(p.dugAt, null, '받은 글을 고치면 안 된다')
})

test('한 삽에 두 글이 드러나면 하나씩 나온다', () => {
  const buriedAt = NOW - 120 * DAY
  const posts = [post('a', { x: 50, buriedAt }), post('b', { x: 56, buriedAt })]
  const { y } = t.spotsOf(posts, NOW).get('a')
  const soil = createSoil()
  const first = shovel({ posts, soil, removed: carve(soil, 50, y, 12, SIZE) })
  const second = shovel({ ...first, soil, removed: carve(soil, 50, y + SIZE, 1, 1) })
  assert.deepEqual(new Set([first.found.post.id, second.found.post.id]), new Set(['a', 'b']))
})

test('굳는 중인 글에 닿으면 같은 깊이의 파이지 않은 자리로 옮기고 알리지 않는다', () => {
  for (let seed = 0; seed < 200; seed++) {
    const buriedAt = NOW - 100 * DAY
    const soft = post('soft', { level: 10, x: 50, buriedAt })
    const posts = [soft, post('x', { level: 10, x: 80, buriedAt }), post('y', { x: 100, buriedAt })]
    const before = t.spotsOf(posts, NOW)
    const { y } = before.get('soft')
    const soil = createSoil()
    carve(soil, 0, y - 5, 45, 20)
    const removed = carve(soil, 48, y, 10, SIZE)
    const r = shovel({ posts, soil, removed, rand: rng(seed) })
    const after = t.spotsOf(r.posts, NOW)
    assert.equal(after.get('soft').y, y)
    assert.notEqual(after.get('soft').x, 50)
    assert.equal(t.exposure(soil.isOpen, after.get('soft')), 0)
    assert.deepEqual(after.get('x'), before.get('x'))
    assertApart(after)
    assert.equal(r.found, null)
    assert.equal(r.glimpse, false)
    assert.equal(r.log.shovels, 1)
  }
})

test('질문 돌은 글에 닿지 않고 70~80삽을 파면 나온다', () => {
  const seen = new Set()
  for (let seed = 0; seed < 100; seed++) {
    const rand = rng(seed)
    let state = { log: { shovels: 0 } }
    let n = 0
    do {
      state = shovel({ log: state.log, rand })
      n++
    } while (!state.found)
    assert.equal(state.found.kind, 'stone')
    assert.equal(state.log.shovels, 0)
    seen.add(n)
  }
  assert.ok(Math.min(...seen) >= 70 && Math.max(...seen) <= 80 && seen.size > 3)
})

test('개수 제한 없이 계속 캘 수 있다', () => {
  let log = { shovels: 0 }
  let stones = 0
  const rand = rng(9)
  for (let i = 0; i < 1600; i++) {
    const r = shovel({ log, rand })
    log = r.log
    if (r.found) stones++
  }
  assert.ok(stones >= 20, `${stones}`)
})
