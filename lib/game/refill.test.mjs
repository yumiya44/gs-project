import test from 'node:test'
import assert from 'node:assert/strict'
import * as g from './engine.ts'
import { MARK_MS, REFILL_MS, freeActor, marksAt, soilAt } from './refill.ts'
import { planClimb } from './npc.ts'

const T0 = Date.UTC(2026, 0, 1)
const box = (x, y, w, h) => {
  const cells = []
  for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) cells.push(cy * g.W + cx)
  return cells
}
const empties = (soil) => soil.reduce((n, v) => n + (v === 0), 0)

test('판 직후에는 비어 있고, 7일이 되는 순간 다 메워진다', () => {
  const holes = [{ cells: box(50, 0, 10, 40), dugAt: T0 }]
  assert.equal(empties(soilAt(holes, T0)), 400)
  assert.equal(empties(soilAt(holes, T0 + REFILL_MS - 1)), 1)
  assert.equal(empties(soilAt(holes, T0 + REFILL_MS)), 0)
  assert.equal(empties(soilAt([], T0)), 0)
})

test('아래부터 차오르고, 절반이 지나면 아래 절반이 차 있다', () => {
  const holes = [{ cells: box(50, 0, 10, 40), dugAt: T0 }]
  const half = soilAt(holes, T0 + REFILL_MS / 2)
  for (const i of box(50, 0, 10, 20)) assert.equal(half[i], 0)
  for (const i of box(50, 20, 10, 20)) assert.equal(half[i], 1)
  for (let k = 0; k <= 50; k++) {
    const soil = soilAt(holes, T0 + (REFILL_MS * k) / 50)
    const rows = Array.from({ length: 40 }, (_, y) => box(50, y, 10, 1).filter((i) => soil[i]).length)
    // 어떤 줄에 흙이 있으면 그 아랫줄은 가득 차 있다
    for (let y = 0; y < 39; y++) if (rows[y]) assert.equal(rows[y + 1], 10)
  }
})

test('다시 판 칸은 목록 순서와 상관없이 나중에 판 시각을 따른다', () => {
  const old = { cells: box(50, 0, 10, 10), dugAt: T0 }
  const again = { cells: box(50, 0, 10, 5), dugAt: T0 + REFILL_MS / 2 }
  for (const holes of [[old, again], [again, old]]) {
    const soil = soilAt(holes, T0 + REFILL_MS)
    assert.equal(empties(soil), 25)
    assert.equal(empties(soilAt(holes, T0 + REFILL_MS * 1.5)), 0)
    assert.equal(marksAt(holes, T0 + REFILL_MS)[0 * g.W + 50], 0)
  }
})

test('밝은 자국은 메워진 직후 1이고 60일 뒤 0이다', () => {
  const holes = [{ cells: [500], dugAt: T0 }]
  const at = (t) => marksAt(holes, T0 + t)[500]
  assert.equal(at(REFILL_MS - 1), 0)
  assert.equal(at(REFILL_MS), 1)
  assert.equal(at(REFILL_MS + MARK_MS / 2), 0.5)
  assert.equal(at(REFILL_MS + MARK_MS), 0)
  assert.equal(at(REFILL_MS + MARK_MS * 2), 0)
  assert.equal(marksAt(holes, T0 + REFILL_MS)[501], 0)
})

test('겹치면 땅 위로 옮기고, 괜찮으면 그대로 둔다', () => {
  const holes = [{ cells: box(50, 0, 10, 40), dugAt: T0 }]
  const a = { ...g.createActor(51), y: 28 }
  assert.equal(freeActor(soilAt(holes, T0), a), false)
  assert.equal(a.y, 28)
  const soil = soilAt(holes, T0 + REFILL_MS / 2)
  assert.equal(freeActor(soil, a), true)
  assert.equal(a.y, -g.BODY_H)
  assert.ok(!g.fits(soil, a.x, a.y + 1))
})

test('겹치지 않아도 나갈 길이 메워졌으면 땅 위로 옮긴다', () => {
  // 내려갔다가 옆으로 가서 다시 위로 판 굴. 가운데 낮은 곳이 먼저 메워진다
  const cells = [...box(40, 0, 10, 60), ...box(50, 46, 20, 14), ...box(70, 20, 10, 40)]
  const holes = [{ cells, dugAt: T0 }]
  const a = { ...g.createActor(71), y: 22 }
  assert.equal(freeActor(soilAt(holes, T0), a), false)
  const soil = soilAt(holes, T0 + REFILL_MS * 0.6)
  assert.ok(g.fits(soil, a.x, a.y))
  assert.equal(freeActor(soil, a), true)
  assert.equal(a.y, -g.BODY_H)
})

test('땅 윗줄에 단단한 자리가 없어도 흙에 끼지 않는다', () => {
  const holes = [{ cells: box(0, 0, g.W, 40), dugAt: T0 }]
  const soil = soilAt(holes, T0 + REFILL_MS / 2)
  const a = { ...g.createActor(60), y: 28 }
  assert.ok(!g.fits(soil, a.x, a.y))
  assert.equal(freeActor(soil, a), true)
  assert.ok(g.fits(soil, a.x, a.y))
})

test('아무렇게나 판 굴이 메워지는 내내 아무도 끼거나 갇히지 않는다', () => {
  let moved = 0
  for (let seed = 1; seed <= 8; seed++) {
    let s = seed
    const r = () => (s = (s * 48271) % 2147483647) / 2147483647
    const soil = g.createSoil()
    const a = g.createActor(Math.floor(r() * (g.W - g.BODY_W)))
    const cells = []
    const stops = [] // 굴 곳곳에 캐릭터를 세워 둔다
    for (let n = 0; n < 60; n++) {
      const ang = r() * Math.PI * 2
      const input = { x: Math.cos(ang), y: Math.sin(ang), dig: r() < 0.7 }
      for (let i = 0; i < 50; i++) cells.push(...g.step(soil, a, input).removed)
      if (n % 6 === 5) stops.push({ ...a })
    }
    const holes = [{ cells, dugAt: T0 }]
    for (let k = 0; k <= 28; k++) {
      const now = soilAt(holes, T0 + (REFILL_MS * k) / 28)
      for (const b of stops) {
        if (freeActor(now, b)) moved++
        for (let i = 0; i < 30; i++) {
          g.step(now, b, g.NO_INPUT)
          assert.ok(g.fits(now, b.x, b.y), `흙에 낌: seed ${seed}, ${k}`)
        }
        if (k % 4 === 0) assert.ok(planClimb(now, b), `길 막힘: seed ${seed}, ${k}, ${b.x}, ${b.y}`)
      }
    }
  }
  assert.ok(moved > 0)
})
