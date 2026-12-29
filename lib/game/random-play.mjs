/* 아무렇게나 움직이고 파면서 끼지 않는지 확인하는 일꾼. engine.test.mjs가 여러 개를 동시에 돌린다 */
import assert from 'node:assert/strict'
import { parentPort, workerData } from 'node:worker_threads'
import * as g from './engine.ts'

const onSurface = (a) => a.y + g.BODY_H <= 0
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* 실제 규칙(step)만 써서, 이동만으로 땅 위까지 가는 길이 있는지 찾는다 */
const PADS = [[0, 0], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]]
function canReachSurface(soil, start) {
  const key = (a) => `${a.x},${a.y},${a.climbing},${a.upHeld},${Math.round(a.vy * 4)}`
  const seen = new Set([key(start)])
  const stack = [{ ...start }]
  while (stack.length) {
    const from = stack.pop()
    for (const [x, y] of PADS) {
      const a = { ...from }
      for (let i = 0; i < 6; i++) g.step(soil, a, { x, y, dig: false })
      if (onSurface(a) && !g.fits(soil, a.x, a.y + 1)) return true
      const k = key(a)
      if (!seen.has(k)) {
        seen.add(k)
        stack.push(a)
      }
    }
  }
  return false
}

let checks = 0
let deepest = 0
for (const seed of workerData.seeds) {
  const r = rng(seed)
  const soil = g.createSoil()
  const a = g.createActor(Math.floor(r() * (g.W - g.BODY_W)))
  for (let n = 0; n < 120; n++) {
    const ang = r() * Math.PI * 2
    const still = r() < 0.15
    const input = { x: still ? 0 : Math.cos(ang), y: still ? 0 : Math.sin(ang), dig: r() < 0.6 }
    const ticks = 5 + Math.floor(r() * 80)
    for (let i = 0; i < ticks; i++) {
      g.step(soil, a, input)
      assert.ok(g.fits(soil, a.x, a.y), `흙에 낌: seed ${seed}, ${n}번째`)
    }
    deepest = Math.max(deepest, a.y + g.BODY_H)
    if (n % 6 === 5) {
      checks++
      assert.ok(canReachSurface(soil, a), `길 막힘: seed ${seed}, ${n}번째, x ${a.x}, y ${a.y}`)
    }
  }
}
parentPort.postMessage({ checks, deepest })
