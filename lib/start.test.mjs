import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY } from './storage.ts'
import * as g from './game/engine.ts'
import * as t from './game/treasure.ts'
import { marksAt, soilAt } from './game/refill.ts'
import { START_X, createSave } from './start.ts'

const NOW = new Date(2026, 11, 29, 12).getTime()

test('예시 글은 캘 수 있는 것 20, 굳는 중 4, 캐진 것 6개다', () => {
  const { posts } = createSave(NOW)
  const buried = posts.filter((p) => p.dugAt === null)
  assert.equal(buried.filter((p) => NOW >= p.hardenAt).length, 20)
  assert.equal(buried.filter((p) => NOW < p.hardenAt).length, 4)
  assert.equal(posts.length - buried.length, 6)
  assert.ok(posts.every((p) => p.example && !p.mine))
})

test('처음 땅에서는 광물이 하나도 드러나 있지 않다', () => {
  const { posts, holes } = createSave(NOW)
  const soil = soilAt(holes, NOW)
  const spots = t.spotsOf(posts, NOW)
  for (const p of posts) if (p.dugAt === null) assert.equal(t.exposure(soil, spots.get(p.id)), 0, p.id)
})

test('처음 서는 자리는 단단하고, 굴 두 개가 메워지는 중이다', () => {
  const { holes } = createSave(NOW)
  const soil = soilAt(holes, NOW)
  assert.equal(g.findSurfaceSpot(soil, START_X), START_X)
  const filling = holes.filter((h) => {
    const open = h.cells.filter((c) => soil[c] === 0).length
    return open > 0 && open < h.cells.length
  })
  assert.equal(filling.length, 2)
  assert.ok(marksAt(holes, NOW).some((m) => m > 0))
  assert.ok(soilAt(holes, NOW + 7 * DAY).every((c) => c === 1))
})

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let q = Math.imul(a ^ (a >>> 15), 1 | a)
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296
  }
}

test('첫날 무작위로 파도 거의 글을 만난다', (ctx) => {
  const { posts, holes } = createSave(NOW)
  const start = soilAt(holes, NOW)
  const marks = marksAt(holes, NOW)
  const DAYS = 100
  let met = 0
  let share = 0
  for (let seed = 1; seed <= DAYS; seed++) {
    const rand = rng(seed * 104729)
    const soil = start.slice()
    const a = g.createActor(START_X)
    let state = { posts, log: t.newDigLog(NOW) }
    const found = []
    let input = { x: 0, y: 1, dig: true }
    for (let turn = 0; turn < 400 && t.digsLeft(state.log, NOW) > 0; turn++) {
      const spots = t.spotsOf(state.posts, NOW)
      const shiny = state.posts.find((p) => {
        const s = spots.get(p.id)
        const near = Math.hypot(s.x - a.x, s.y - a.y) < 25
        return p.dugAt === null && NOW >= p.hardenAt && near && t.exposure(soil, s) > 0
      })
      if (shiny && rand() < 0.8) {
        const s = spots.get(shiny.id)
        input = { x: s.x - 1 - a.x, y: s.y - 3 - a.y, dig: true }
      } else if (turn > 0) {
        const ang = rand() * Math.PI
        input = { x: Math.cos(ang), y: Math.sin(ang), dig: rand() < 0.7 }
      }
      for (let i = 0; i < 34 && t.digsLeft(state.log, NOW) > 0; i++) {
        const { removed } = g.step(soil, a, input)
        if (removed.length === 0) continue
        state = t.resolveShovel({ ...state, soil, removed, now: NOW, rand, isFilled: (c) => marks[c] > 0 })
        if (state.found) found.push(state.found.kind)
      }
    }
    if (found.includes('post')) met++
    share += found.filter((k) => k === 'post').length / found.length / DAYS
  }
  ctx.diagnostic(`글을 만난 날 ${met}/${DAYS}, 캔 것 중 글 ${Math.round(share * 100)}%`)
  assert.ok(met >= 95, `${met}`)
})
