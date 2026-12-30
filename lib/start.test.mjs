import test from 'node:test'
import assert from 'node:assert/strict'
import { SIZE, spotsOf } from './game/treasure.ts'
import { createSave } from './start.ts'

const NOW = new Date(2026, 11, 29, 12).getTime()

test('예시 글은 캘 수 있는 것 20, 굳는 중 4, 캐진 것 6개다', () => {
  const { posts } = createSave(NOW)
  const buried = posts.filter((p) => p.dugAt === null)
  assert.equal(buried.filter((p) => NOW >= p.hardenAt).length, 20)
  assert.equal(buried.filter((p) => NOW < p.hardenAt).length, 4)
  assert.equal(posts.length - buried.length, 6)
  assert.ok(posts.every((p) => p.example && !p.mine))
})

test('오래전에 묻은 예시 글일수록 깊이 있고, 서로 겹치지 않는다', () => {
  const { posts } = createSave(NOW)
  const spots = spotsOf(posts, NOW)
  const buried = posts.filter((p) => p.dugAt === null).sort((a, b) => b.buriedAt - a.buriedAt)
  const ys = buried.map((p) => spots.get(p.id).y)
  assert.ok(ys.at(-1) > ys[0] + 60)
  buried.forEach((p, i) => {
    const a = spots.get(p.id)
    for (const q of buried.slice(i + 1)) {
      const b = spots.get(q.id)
      assert.ok(Math.abs(a.x - b.x) >= SIZE || Math.abs(a.y - b.y) >= SIZE)
    }
  })
})
