import test from 'node:test'
import assert from 'node:assert/strict'
import { Worker } from 'node:worker_threads'
import * as g from './engine.ts'

const count = (soil) => soil.reduce((n, v) => n + v, 0)
const run = (soil, a, input, ticks) => {
  const out = []
  for (let i = 0; i < ticks; i++) out.push(g.step(soil, a, { ...g.NO_INPUT, ...input }))
  return out
}
const carve = (soil, x, y, w, h) => {
  for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) soil[cy * g.W + cx] = 0
}
const onSurface = (a) => a.y + g.BODY_H <= 0
test('이동만으로는 흙이 한 알도 파이지 않는다', () => {
  const soil = g.createSoil()
  const a = g.createActor(60)
  const before = count(soil)
  run(soil, a, { x: 1 }, 60)
  assert.ok(a.x > 80)
  run(soil, a, { y: 1 }, 60)
  run(soil, a, { x: -1, y: -1 }, 60)
  assert.equal(count(soil), before)
})

test('한 삽은 20알이고, 땅 위에서는 옆을 봐도 아래로 판다', () => {
  const soil = g.createSoil()
  const a = g.createActor(60)
  const { removed } = g.step(soil, a, { x: 1, y: 0, dig: true })
  assert.equal(removed.length, g.SHOVEL)
  assert.ok(removed.every((i) => Math.floor(i / g.W) < 3))
})

test('누르고 있으면 계속 내려가고, 파는 동안 옆으로 걷지 않는다', () => {
  const soil = g.createSoil()
  const a = g.createActor(60)
  run(soil, a, { dig: true }, 300)
  assert.ok(a.y > 10)
  const x = a.x
  run(soil, a, { x: 1, dig: true }, 120)
  assert.equal(a.x, x)
})

test('삽은 열 알 앞까지만 닿고, 다 파면 앞이 비었다고 알린다', () => {
  const soil = g.createSoil()
  const a = g.createActor(60)
  run(soil, a, { dig: true }, 300)
  const right = a.x + g.BODY_W
  const out = run(soil, a, { x: 1, dig: true }, 600)
  const xs = out.flatMap((r) => r.removed).map((i) => i % g.W)
  assert.equal(Math.max(...xs), right + g.REACH - 1)
  assert.equal(out.findLast((r) => r.blocked).blocked, 'empty')
})

test('땅 바닥 끝에서는 단단하다고 알린다', () => {
  const soil = g.createSoil()
  const a = g.createActor(60)
  const out = run(soil, a, { dig: true }, 3000)
  assert.equal(a.y + g.BODY_H, g.H)
  assert.equal(out.findLast((r) => r.blocked).blocked, 'edge')
})

test('발밑이 비면 떨어지고, 벽을 짚고 올라오다 놓으면 다시 떨어진다', () => {
  const soil = g.createSoil()
  carve(soil, 59, 0, 10, 60)
  const a = g.createActor(60)
  run(soil, a, {}, 200)
  assert.equal(a.y + g.BODY_H, 60)
  run(soil, a, { y: -1 }, 60)
  const high = a.y
  assert.ok(high < 60 - g.BODY_H - 15)
  run(soil, a, {}, 200)
  assert.equal(a.y + g.BODY_H, 60)
  run(soil, a, { y: -1 }, 300)
  run(soil, a, { x: 1 }, 60)
  assert.ok(onSurface(a) && a.x > 68)
})

test('짚을 데가 없으면 제자리에서 조금만 뛴다', () => {
  const soil = g.createSoil()
  const a = g.createActor(60)
  let top = a.y
  for (let i = 0; i < 120; i++) {
    g.step(soil, a, { x: 0, y: -1, dig: false })
    top = Math.min(top, a.y)
  }
  assert.ok(-g.BODY_H - top >= 2 && -g.BODY_H - top <= 6)
  assert.equal(a.y, -g.BODY_H)
})

test('낮은 턱은 걸어서 오르고, 높은 턱에서는 선다', () => {
  const soil = g.createSoil()
  carve(soil, 0, 0, 40, 3)
  carve(soil, 0, 3, 20, 9)
  const low = g.createActor(24)
  run(soil, low, {}, 60)
  run(soil, low, { x: 1 }, 90)
  assert.ok(onSurface(low) && low.x > 40)
  const high = g.createActor(4)
  run(soil, high, {}, 60)
  run(soil, high, { x: 1 }, 90)
  assert.equal(high.x, 12)
})

test('걸어서 굴에 다다르면 건너가지 않고 떨어진다', () => {
  for (const [start, x] of [[16, 1], [60, -1]]) {
    const soil = g.createSoil()
    carve(soil, 34, 0, 10, 26)
    const a = g.createActor(start)
    run(soil, a, { x }, 120)
    assert.equal(a.y + g.BODY_H, 26)
  }
})

test('공중에 뜬 작은 흙덩이는 무너진다', () => {
  const soil = g.createSoil()
  carve(soil, 80, 80, 20, 20)
  for (let y = 88; y < 92; y++) for (let x = 88; x < 92; x++) soil[y * g.W + x] = 1
  g.step(soil, g.createActor(20), { x: 0, y: 0, dig: true })
  assert.equal(soil[90 * g.W + 90], 0)
})

test('날이 바뀌면 단단한 땅 위로 옮긴다', () => {
  const soil = g.createSoil()
  const a = g.createActor(60)
  run(soil, a, { dig: true }, 600)
  g.moveToSurface(soil, a)
  run(soil, a, {}, 60)
  assert.equal(a.y, -g.BODY_H)
})

test('아무렇게나 움직이고 파도 끼지 않고 땅 위로 돌아올 수 있다', async () => {
  const PARTS = 6
  const seeds = Array.from({ length: 60 }, (_, i) => i + 1)
  const parts = await Promise.all(
    Array.from({ length: PARTS }, (_, p) =>
      new Promise((resolve, reject) => {
        const w = new Worker(new URL('./random-play.mjs', import.meta.url), {
          workerData: { seeds: seeds.filter((n) => n % PARTS === p) },
        })
        w.once('message', resolve)
        w.once('error', reject)
      }),
    ),
  )
  const checks = parts.reduce((n, p) => n + p.checks, 0)
  assert.equal(checks, 1200)
  console.log(`확인 ${checks}번, 가장 깊이 ${Math.max(...parts.map((p) => p.deepest))}알`)
})
