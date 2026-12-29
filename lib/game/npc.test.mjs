import test from 'node:test'
import assert from 'node:assert/strict'
import * as g from './engine.ts'
import { HOLES_PER_DAY, MINERAL_SIZE, createNpc, npcInput } from './npc.ts'
import { freeActor, soilAt } from './refill.ts'

const DAY = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2026, 0, 1)
const TICKS = 5 * 60 * g.TICKS_PER_SEC // 하루를 5분으로 줄여 돌린다
const onSurface = (soil, a) => a.y + g.BODY_H <= 0 && !g.fits(soil, a.x, a.y + 1)

/** 땅 위에서 깊은 곳까지 겹치지 않게 흩어 놓은 광물 */
function scatterMinerals(seed, count) {
  let s = seed
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647
  const list = []
  while (list.length < count) {
    const m = { x: Math.floor(r() * (g.W - MINERAL_SIZE)), y: Math.floor(r() * r() * (g.H - MINERAL_SIZE)) }
    if (list.every((o) => Math.abs(o.x - m.x) >= MINERAL_SIZE || Math.abs(o.y - m.y) >= MINERAL_SIZE)) list.push(m)
  }
  return list
}

/** 두 명을 며칠 동안 돌린다. 굴은 하루에 여덟 번 다시 메운다 */
function simulate(seed, days, minerals) {
  const mineralCells = new Set(
    minerals.flatMap((m) =>
      Array.from({ length: MINERAL_SIZE ** 2 }, (_, i) =>
        (m.y + Math.floor(i / MINERAL_SIZE)) * g.W + m.x + (i % MINERAL_SIZE)),
    ),
  )
  let soil = g.createSoil()
  const holes = []
  const stats = { holes: 0, maxPerDay: 0, returns: 0, longest: 0, deepest: 0, slowest: 0, trace: [] }
  const crew = [30, 100].map((x, n) => ({
    npc: createNpc(seed * 10 + n), a: g.createActor(x), hole: null, below: 0, today: 0,
  }))
  for (let day = 0; day < days; day++) {
    for (const c of crew) {
      if (day) g.moveToSurface(soil, c.a)
      Object.assign(c, { hole: null, today: 0 })
    }
    for (let t = 0; t < TICKS; t++) {
      const now = T0 + (day + t / TICKS) * DAY
      if (t % (TICKS / 8) === 0) {
        soil = soilAt(holes, now)
        for (const c of crew) freeActor(soil, c.a)
      }
      for (const c of crew) {
        const began = performance.now()
        const input = npcInput(c.npc, { soil, actor: c.a, minerals, day })
        stats.slowest = Math.max(stats.slowest, performance.now() - began)
        const { removed } = g.step(soil, c.a, input)
        assert.ok(g.fits(soil, c.a.x, c.a.y), `흙에 낌: seed ${seed}, ${day}일`)
        assert.ok(!removed.some((i) => mineralCells.has(i)), `광물을 팜: seed ${seed}, ${day}일`)
        if (removed.length) {
          // 땅 위에서 내려온 뒤 처음 판 것이면 새 굴이다. npc가 센 값을 쓰지 않고 따로 센다
          if (!c.hole) {
            holes.push((c.hole = { cells: [], dugAt: now }))
            c.today++
            stats.holes++
          }
          c.hole.cells.push(...removed)
        }
        stats.maxPerDay = Math.max(stats.maxPerDay, c.today)
        stats.deepest = Math.max(stats.deepest, c.a.y + g.BODY_H)
        if (onSurface(soil, c.a)) {
          if (c.below > 0 && c.hole) {
            stats.returns++
            c.hole = null
          }
          c.below = 0
        } else stats.longest = Math.max(stats.longest, ++c.below)
      }
      if (t % 600 === 0) stats.trace.push(...crew.flatMap((c) => [c.a.x, c.a.y]))
    }
  }
  return stats
}

test('며칠을 돌려도 하루 2개까지만 파고, 광물을 파지 않고, 땅 위로 돌아온다', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const s = simulate(seed, 10, scatterMinerals(seed, 24))
    console.log(`seed ${seed}: 굴 ${s.holes}, 돌아옴 ${s.returns}, 가장 깊이 ${s.deepest}, 가장 오래 ${Math.round(s.longest / 60)}초, 가장 느린 판단 ${s.slowest.toFixed(1)}ms`)
    assert.ok(s.maxPerDay <= HOLES_PER_DAY)
    assert.ok(s.holes >= 10)
    assert.ok(s.returns >= s.holes * 0.8)
    assert.ok(s.longest < 90 * g.TICKS_PER_SEC, `너무 오래 땅속에 있음: ${s.longest}`)
  }
})

test('광물이 없으면 하루에 정확히 2개까지 판다', () => {
  const s = simulate(3, 3, [])
  assert.equal(s.maxPerDay, HOLES_PER_DAY)
})

test('seed가 같으면 똑같이 움직이고, 다르면 다르게 움직인다', () => {
  const minerals = scatterMinerals(1, 24)
  const first = simulate(1, 2, minerals).trace
  assert.deepEqual(simulate(1, 2, minerals).trace, first)
  assert.notDeepEqual(simulate(2, 2, minerals).trace, first)
})

test('발밑에 광물이 있으면 파지 않고, 깊은 광물 앞에서는 멈춘다', () => {
  for (const [y, digs] of [[2, false], [20, true]]) {
    const minerals = []
    for (let x = 0; x + MINERAL_SIZE <= g.W; x += MINERAL_SIZE) minerals.push({ x, y })
    const soil = g.createSoil()
    const a = g.createActor(60)
    const npc = createNpc(5)
    let lowest = -1
    for (let t = 0; t < TICKS; t++) {
      const { removed } = g.step(soil, a, npcInput(npc, { soil, actor: a, minerals, day: 0 }))
      for (const i of removed) lowest = Math.max(lowest, Math.floor(i / g.W))
    }
    assert.equal(lowest >= 0, digs)
    assert.ok(lowest < y)
  }
})
