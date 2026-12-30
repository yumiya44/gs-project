import test from 'node:test'
import assert from 'node:assert/strict'
import * as m from './mole.ts'
import * as g from './ground.ts'

const run = (mole, input, ticks, ground) => {
  const fresh = []
  for (let i = 0; i < ticks; i++) {
    m.stepMole(mole, input)
    if (ground) {
      ground.tick++
      fresh.push(...g.disturb(ground, mole))
    }
  }
  return fresh
}

test('땅 위에서 옆으로 밀면 걷기만 하고 흙은 그대로다', () => {
  const mole = m.createMole(0)
  const ground = g.createGround()
  assert.equal(run(mole, { x: -1, y: 0 }, 60, ground).length, 0)
  assert.ok(mole.x < -30)
  assert.equal(mole.y, m.SURFACE_Y)
  assert.equal(ground.trail.size, 0)
})

test('흙 속에서는 여덟 방향 어디로든 가고, 손을 떼면 떨어지지 않고 멈춘다', () => {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const mole = { ...m.createMole(140), y: 200 }
    run(mole, { x: Math.cos(a), y: Math.sin(a) }, 240)
    assert.ok(Math.abs(m.angleDiff(Math.atan2(mole.y - 200, mole.x - 140), a)) < 0.1, `${i}`)
    const at = { ...mole }
    run(mole, m.NO_INPUT, 60)
    assert.equal(mole.x, at.x)
    assert.equal(mole.y, at.y)
  }
})

test('아래로 끝이 없고, 어디서든 땅 위로 돌아온다', () => {
  const mole = m.createMole(0)
  run(mole, { x: -1, y: 1 }, 6000)
  assert.ok(mole.y > 1500)
  run(mole, { x: 0, y: -1 }, 6000)
  assert.equal(mole.y, m.SURFACE_Y)
})

test('밀려난 흙은 다시 메워지고, 나중에는 주변과 같아진다', () => {
  const mole = m.createMole(0)
  const ground = g.createGround()
  const fresh = run(mole, { x: 0, y: 1 }, 120, ground)
  assert.ok(fresh.length > 300)
  assert.equal(new Set(fresh.map((c) => g.keyOf(c.x, c.y))).size, fresh.length, '같은 칸을 두 번 세지 않는다')
  assert.ok(ground.heaps.size > 0, '파고든 자리가 솟는다')
  for (const [key, fillAt] of ground.trail) {
    const { x, y } = g.cellOf(key)
    // 늦어도 42/60초 안에 메워진다. 그동안 두더지는 30칸쯤 가고, 몸 반지름이 5칸이다
    if (mole.y - y > 36) assert.ok(fillAt <= ground.tick, `지나온 자리가 아직 비어 있다: ${x},${y}`)
  }
  assert.ok(fresh.every((c) => g.isDisturbed(ground, c.x, c.y)), '흙은 사라지지 않고 풀린 채로 남는다')
  ground.tick += g.LOOSE_TICKS + 100
  g.settle(ground)
  assert.equal(ground.trail.size, 0)
  assert.equal(ground.heaps.size, 0)
})

test('칸 번호는 음수 자리에서도 되돌릴 수 있다', () => {
  for (const c of [{ x: 0, y: 0 }, { x: -5000, y: 3 }, { x: 5000, y: 9000 }]) assert.deepEqual(g.cellOf(g.keyOf(c.x, c.y)), c)
})

test('끝까지 밀면 살살 밀 때보다 빠르고, 이미 풀린 흙은 더 빨리 지나간다', () => {
  const go = (power, loose) => {
    const mole = { ...m.createMole(0), y: 100 }
    for (let i = 0; i < 180; i++) m.stepMole(mole, { x: power, y: 0 }, loose)
    return mole.x
  }
  assert.ok(go(1, false) > go(0.4, false) * 1.4)
  assert.ok(go(1, true) > go(1, false) * 1.3)
})

test('땅의 양 끝을 넘어가지 못하고, 아래로는 끝이 없다', () => {
  for (const [x, edge] of [[-1, m.LAND_LEFT + m.R], [1, m.LAND_RIGHT - m.R]])
    for (const y of [m.SURFACE_Y, 100]) {
      const mole = { ...m.createMole(140), y }
      const ground = g.createGround()
      for (let i = 0; i < 1200; i++) {
        m.stepMole(mole, { x, y: 0 })
        for (const c of g.disturb(ground, mole)) assert.ok(c.x >= m.LAND_LEFT && c.x < m.LAND_RIGHT)
      }
      assert.equal(mole.x, edge)
    }
  const deep = m.createMole(140)
  for (let i = 0; i < 6000; i++) m.stepMole(deep, { x: 0, y: 1 })
  assert.ok(deep.y > 3000)
})
