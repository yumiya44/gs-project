import test from 'node:test'
import assert from 'node:assert/strict'
import * as g from './engine.ts'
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
/** 네모난 자리를 파고 파낸 알갱이를 돌려준다 */
const carve = (soil, x, y, w, h) => {
  const removed = []
  for (let cy = y; cy < y + h; cy++)
    for (let cx = x; cx < x + w; cx++) {
      const i = cy * g.W + cx
      if (soil[i]) removed.push(i)
      soil[i] = 0
    }
  return removed
}
const assertApart = (spots) => {
  const list = [...spots.values()]
  list.forEach((a, i) => {
    assert.ok(a.x >= 0 && a.x + SIZE <= g.W && a.y >= 0 && a.y + SIZE <= g.H, `땅 밖: ${a.x},${a.y}`)
    for (const b of list.slice(i + 1))
      assert.ok(Math.abs(a.x - b.x) >= SIZE || Math.abs(a.y - b.y) >= SIZE, '글이 겹침')
  })
}
const log = (over) => ({ ...t.newDigLog(NOW), ...over })
const shovel = (over) =>
  t.resolveShovel({ posts: [], log: log(), soil: g.createSoil(), removed: [0], now: NOW, rand: rng(1), ...over })

test('단계별 굳는 시간은 PRD 표와 같다', () => {
  const hours = [1, 6, 24, 72, 168, 336, 720, 2160, 4320, 8760]
  assert.deepEqual(hours.map((_, i) => t.hardenMs(i + 1) / HOUR), hours)
  assert.throws(() => t.hardenMs(0), RangeError)
  assert.throws(() => t.hardenMs(11), RangeError)
})

test('깊이는 지난 날 수로 정해지고, 아무리 오래돼도 땅 밖으로 나가지 않는다', () => {
  assert.equal(t.depthRatio(NOW, NOW), 0)
  assert.equal(t.depthRatio(NOW - 120 * DAY, NOW), 0.5)
  assert.equal(t.depthRatio(NOW - 360 * DAY, NOW), 0.75)
  let prev = 0
  for (const days of [0, 1, 30, 365, 3650, 1e7]) {
    const y = t.depthOf(NOW - days * DAY, NOW)
    assert.ok(y >= prev && y + SIZE <= g.H)
    prev = y
  }
  assertApart(t.spotsOf([post('a', { x: 999 }), post('b', { x: -5 })], NOW))
})

test('묻는 자리는 무작위이고 겹치지 않으며, 맨 위가 차면 바로 아래를 쓴다', () => {
  const xs = new Set()
  for (let seed = 0; seed < 20; seed++) {
    const rand = rng(seed)
    const soil = g.createSoil()
    const posts = []
    let prevY = 0
    for (let i = 0; i < 60; i++) {
      const p = post(`p${i}`, { x: t.pickBuryX(posts, soil, NOW, rand) })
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

test('파인 자리에는 묻지 않는다', () => {
  const soil = g.createSoil()
  carve(soil, 0, 0, 100, 30)
  const rand = rng(3)
  for (let i = 0; i < 200; i++) assert.ok(t.pickBuryX([], soil, NOW, rand) >= 100)
  assert.ok(t.pickBuryX([], new Uint8Array(g.W * g.H), NOW, rand) >= 0, '다 파였어도 고른다')
})

test('며칠씩 떨어져 묻은 글들은 시간이 지나 내려가도 겹치지 않는다', () => {
  const rand = rng(5)
  const soil = g.createSoil()
  const posts = []
  for (let i = 0; i < 60; i++) {
    const now = NOW + i * 2 * DAY
    posts.push(post(`p${i}`, { buriedAt: now, x: t.pickBuryX(posts, soil, now, rand) }))
    assertApart(t.spotsOf(posts, now))
  }
  for (let d = 120; d < 1500; d += 9) assertApart(t.spotsOf(posts, NOW + d * DAY))
})

test('절반 넘게 드러나야 캔 것이다', () => {
  const p = post('a', { x: 50, buriedAt: NOW - 120 * DAY })
  const spot = t.spotsOf([p], NOW).get('a')
  const soil = g.createSoil()
  const half = carve(soil, spot.x, spot.y, SIZE, SIZE / 2)
  assert.equal(t.exposure(soil, spot), 0.5)
  assert.equal(t.isUncovered(soil, spot), false)
  const first = shovel({ posts: [p], soil, removed: half, log: log({ shovels: 9 }) })
  assert.equal(first.found, null)
  assert.equal(first.glimpse, true)
  assert.equal(first.log.shovels, 0)

  const more = carve(soil, spot.x, spot.y + SIZE / 2, 1, 1)
  const second = shovel({ posts: first.posts, soil, removed: more, log: first.log })
  assert.equal(second.found.post.id, 'a')
  assert.equal(second.posts[0].dugAt, NOW)
  assert.equal(second.log.count, 1)
  assert.equal(p.dugAt, null, '받은 글을 고치면 안 된다')
})

test('한 삽에 두 글이 드러나면 하나씩 나온다', () => {
  const buriedAt = NOW - 120 * DAY
  const posts = [post('a', { x: 50, buriedAt }), post('b', { x: 56, buriedAt })]
  const { y } = t.spotsOf(posts, NOW).get('a')
  const soil = g.createSoil()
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
    const soil = g.createSoil()
    carve(soil, 0, y - 5, 45, 20)
    const removed = carve(soil, 48, y, 10, SIZE)
    const r = shovel({ posts, soil, removed, rand: rng(seed) })
    const after = t.spotsOf(r.posts, NOW)
    assert.equal(after.get('soft').y, y)
    assert.notEqual(after.get('soft').x, 50)
    assert.equal(t.exposure(soil, after.get('soft')), 0)
    assert.deepEqual(after.get('x'), before.get('x'))
    assertApart(after)
    assert.equal(r.found, null)
    assert.equal(r.glimpse, false)
    assert.equal(r.log.shovels, 1)
  }
})

test('질문 돌은 글에 닿지 않고 14~15삽을 파면 나온다', () => {
  const seen = new Set()
  for (let seed = 0; seed < 100; seed++) {
    const rand = rng(seed)
    let state = { log: log() }
    let n = 0
    do {
      state = shovel({ log: state.log, rand })
      n++
    } while (!state.found)
    assert.equal(state.found.kind, 'stone')
    assert.equal(state.log.count, 1)
    assert.equal(state.log.shovels, 0)
    seen.add(n)
  }
  assert.deepEqual([...seen].sort(), [14, 15])
})

test('메워진 흙만 판 삽질은 세지 않는다', () => {
  const isFilled = (c) => c < 10
  assert.equal(shovel({ removed: [1, 2], isFilled, log: log({ shovels: 14 }) }).log.shovels, 14)
  assert.equal(shovel({ removed: [1, 20], isFilled }).log.shovels, 1)
})

test('하루에 3개까지 캐고, 현지 시각 자정에 다시 채운다', () => {
  let l = log()
  for (let i = 3; i > 0; i--) {
    assert.equal(t.digsLeft(l, NOW), i)
    l = shovel({ log: { ...l, shovels: 14 } }).log
  }
  assert.equal(t.digsLeft(l, NOW), 0)
  assert.equal(shovel({ log: { ...l, shovels: 14 } }).found, null)
  const midnight = new Date(2026, 11, 30).getTime()
  assert.equal(t.digsLeft(l, midnight - 1), 0)
  assert.equal(t.digsLeft(l, midnight), 3)
})

/* 처음 온 사람이 하루 동안 파는 모습. 반짝이는 것이 보이면 그쪽으로, 아니면 아무 쪽으로나 판다 */
function playDay(seed) {
  const rand = rng(seed)
  const soil = g.createSoil()
  let posts = []
  const add = (id, y, over) => {
    // depthOf의 반대. 원하는 깊이가 나오는 묻은 시각을 구한다
    const ratio = (y + 0.5) / (g.H - SIZE)
    const buriedAt = NOW - ((120 * ratio) / (1 - ratio)) * DAY
    posts.push(post(id, { buriedAt, x: Math.floor(rand() * (g.W - SIZE + 1)), ...over }))
  }
  for (let i = 0; i < 20; i++) add(`e${i}`, Math.floor(((i + rand()) / 20) * 150))
  for (let i = 0; i < 4; i++) add(`s${i}`, Math.floor(rand() * 100), { hardenAt: NOW + DAY })
  const a = g.createActor(Math.floor(rand() * (g.W - g.BODY_W)))
  let state = { posts, log: log() }
  const found = []
  let deepest = 0
  let input = { x: 0, y: 1, dig: true }
  for (let turn = 0; turn < 400 && t.digsLeft(state.log, NOW) > 0; turn++) {
    const spots = t.spotsOf(state.posts, NOW)
    const shiny = state.posts.find((p) => {
      const s = spots.get(p.id)
      return p.dugAt === null && NOW >= p.hardenAt && t.exposure(soil, s) > 0 &&
        Math.hypot(s.x - a.x, s.y - a.y) < 25
    })
    if (shiny && rand() < 0.8) {
      const s = spots.get(shiny.id)
      input = { x: s.x + 3 - a.x - 4, y: s.y + 3 - a.y - 6, dig: true }
    } else if (turn > 0) {
      const ang = rand() * Math.PI // 옆이나 아래
      input = { x: Math.cos(ang), y: Math.sin(ang), dig: rand() < 0.7 }
    }
    for (let i = 0; i < 34 && t.digsLeft(state.log, NOW) > 0; i++) {
      const { removed } = g.step(soil, a, input)
      if (removed.length === 0) continue
      state = t.resolveShovel({ ...state, soil, removed, now: NOW, rand })
      if (state.found) found.push(state.found.kind)
    }
    deepest = Math.max(deepest, a.y + g.BODY_H)
  }
  return { found, deepest }
}

/*
 * 시안의 97%보다 낮다. 비율은 예시 글을 놓는 깊이와 개수에 크게 좌우된다.
 * 20개를 땅 전체에 고르게 두면 약 66%, 위쪽 50알 안에 모으면 약 95%, 40개를 위쪽 100알 안에 두면 약 98%다.
 * 여기서는 PRD대로 20개를 고르게 두고, 규칙이 망가져 크게 떨어지는 것만 잡는다.
 */
test('무작위로 하루를 파면 글을 만나는 비율', (ctx) => {
  const days = Array.from({ length: 200 }, (_, seed) => playDay(seed))
  const all = days.flatMap((d) => d.found)
  const met = days.filter((d) => d.found.includes('post')).length / days.length
  const share = all.filter((k) => k === 'post').length / all.length
  const depth = days.reduce((n, d) => n + d.deepest, 0) / days.length / g.H
  const pct = (n) => `${Math.round(n * 100)}%`
  ctx.diagnostic(`하루에 글을 하나 이상 만남 ${pct(met)}, 캔 것 중 글 ${pct(share)}, 깊이 ${pct(depth)}`)
  assert.ok(days.every((d) => d.found.length === 3), '하루 세 개를 다 캔다')
  assert.ok(met >= 0.5, pct(met))
})
