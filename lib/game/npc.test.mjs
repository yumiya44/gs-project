import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY } from './treasure.ts'
import * as g from './ground.ts'
import * as t from './treasure.ts'
import { SURFACE_Y, createMole, stepMole } from './mole.ts'
import { createNpc, npcInput } from './npc.ts'
import { createSave } from '../start.ts'

const NOW = 2000 * DAY

test('예시 두더지는 땅속과 땅 위를 오가고, 묻힌 글을 캐지 않는다', () => {
  const { posts } = createSave(NOW)
  const spots = t.spotsOf(posts, NOW)
  const buried = posts.filter((p) => p.dugAt === null).map((p) => spots.get(p.id))
  for (let seed = 1; seed <= 12; seed++)
    for (const home of [90, 188]) {
      const npc = createNpc(home, seed * 7919)
      const mole = createMole(home)
      const ground = g.createGround()
      let under = 0
      let above = 0
      let deepest = 0
      for (let i = 0; i < 60 * 180; i++) {
        ground.tick++
        stepMole(mole, npcInput(npc, mole, buried))
        g.disturb(ground, mole)
        if (i % 120 === 0) g.settle(ground)
        if (mole.y > SURFACE_Y) under++
        else above++
        deepest = Math.max(deepest, mole.y)
        if (i % 16 === 0)
          for (const s of buried) assert.ok(t.exposure((x, y) => g.isDisturbed(ground, x, y), s) <= 0.5, `${seed}`)
      }
      assert.ok(under > 600 && above > 300, `${seed}: ${under}, ${above}`)
      assert.ok(deepest > 15 && deepest < 90, `${deepest}`)
      assert.ok(Math.abs(mole.x - home) < 90)
    }
})
