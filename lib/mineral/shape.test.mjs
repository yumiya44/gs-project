import test from 'node:test'
import assert from 'node:assert/strict'
import { drawMineral } from './shape.ts'
import { SAMPLE_MINERALS } from './samples.ts'

const PALETTE = ['#101010', '#404040', '#808080', '#c0c0c0', '#ffffff']
const seeds = Array.from({ length: 300 }, (_, i) => i)
const outline = (seed) => drawMineral(PALETTE, seed).flat().map((c) => c !== null)
const difference = (a, b) => a.filter((v, i) => v !== b[i]).length

test('크기는 12×12와 6×6이고, 칸은 palette의 색이거나 null이다', () => {
  for (const size of [12, 6])
    for (const seed of seeds) {
      const grid = drawMineral(PALETTE, seed, size)
      assert.equal(grid.length, size)
      for (const row of grid) {
        assert.equal(row.length, size)
        for (const c of row) assert.ok(c === null || PALETTE.includes(c))
      }
    }
  assert.equal(drawMineral(PALETTE, 1).length, 12)
})

test('같은 seed는 늘 같은 그림이고, 색을 바꿔도 윤곽은 같다', () => {
  const other = ['#000001', '#000002', '#000003', '#000004', '#000005']
  for (const seed of seeds)
    for (const size of [12, 6]) {
      const grid = drawMineral(PALETTE, seed, size)
      assert.deepEqual(drawMineral(PALETTE, seed, size), grid)
      const recolored = drawMineral(other, seed, size)
      assert.deepEqual(recolored.map((r) => r.map((c) => c === null)), grid.map((r) => r.map((c) => c === null)))
    }
})

test('어떤 seed도 너무 작거나 칸을 꽉 채운 네모가 되지 않는다', () => {
  for (const seed of [...seeds, -1, 2 ** 31, 2 ** 32 - 1]) {
    const big = outline(seed).filter(Boolean).length
    const small = drawMineral(PALETTE, seed, 6).flat().filter(Boolean).length
    assert.ok(big >= 25 && big < 144, `seed ${seed}: ${big}칸`)
    assert.ok(small >= 5 && small < 36, `seed ${seed}: ${small}칸`)
  }
})

test('seed가 다르면 대부분 윤곽이 12칸 넘게 다르다', () => {
  const outlines = seeds.map(outline)
  let pairs = 0
  let distinct = 0
  for (let i = 0; i < outlines.length; i++)
    for (let j = 0; j < i; j++) {
      pairs++
      if (difference(outlines[i], outlines[j]) >= 12) distinct++
    }
  assert.ok(distinct / pairs > 0.97, `${distinct}/${pairs}`)
})

test('샘플 광물은 윤곽과 색이 모두 서로 다르다', () => {
  const outlines = SAMPLE_MINERALS.map((m) => outline(m.seed))
  for (let i = 0; i < outlines.length; i++)
    for (let j = 0; j < i; j++)
      assert.ok(difference(outlines[i], outlines[j]) >= 12, `${SAMPLE_MINERALS[i].name} / ${SAMPLE_MINERALS[j].name}`)
  assert.equal(new Set(SAMPLE_MINERALS.map((m) => m.palette[2])).size, SAMPLE_MINERALS.length)
})
