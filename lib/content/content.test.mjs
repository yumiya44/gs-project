import test from 'node:test'
import assert from 'node:assert/strict'
import { DIGGABLE_POSTS, DUG_POSTS, HARDENING_POSTS } from './posts.ts'
import { EXAMPLE_REPLIES, STONE_QUESTIONS } from './texts.ts'
import { SAMPLE_MINERALS } from '../mineral/samples.ts'

const HARDEN_DAYS = [1 / 24, 6 / 24, 1, 3, 7, 14, 30, 90, 180, 365]
const posts = [...DIGGABLE_POSTS, ...HARDENING_POSTS, ...DUG_POSTS]
const minerals = [...posts.map((p) => p.mineral), ...SAMPLE_MINERALS]
const hardenDays = (post) => HARDEN_DAYS[post.level - 1]
const assertUnique = (list) => assert.deepEqual(list.filter((v, i) => list.indexOf(v) !== i), [])
const brightness = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)
}

test('정해진 개수만큼 있다', () => {
  assert.equal(DIGGABLE_POSTS.length, 20)
  assert.equal(HARDENING_POSTS.length, 4)
  assert.equal(DUG_POSTS.length, 6)
  assert.equal(EXAMPLE_REPLIES.length, 15)
  assert.equal(STONE_QUESTIONS.length, 10)
  assert.equal(SAMPLE_MINERALS.length, 12)
})

test('겹치는 id, 글, 광물 이름, 답장, 질문이 없다', () => {
  assertUnique(posts.map((p) => p.id))
  assertUnique(posts.map((p) => p.text))
  assertUnique(minerals.map((m) => m.name))
  assertUnique([...EXAMPLE_REPLIES, ...DUG_POSTS.flatMap((p) => p.replies)])
  assertUnique(STONE_QUESTIONS)
})

test('글자 수와 단계가 앱의 제한 안에 있다', () => {
  for (const p of posts) {
    assert.ok(p.text.length > 0 && p.text.length <= 500, p.id)
    assert.ok(p.author.length > 0 && p.author.length <= 10, p.id)
    assert.ok(Number.isInteger(p.level) && p.level >= 1 && p.level <= 10, p.id)
    for (const reply of p.replies) assert.ok(reply.length > 0 && reply.length <= 200, p.id)
  }
  for (const reply of EXAMPLE_REPLIES) assert.ok(reply.length > 0 && reply.length <= 200)
})

test('캘 수 있는 글과 캐진 글은 다 굳었고, 굳는 중인 글은 아직이다', () => {
  for (const p of [...DIGGABLE_POSTS, ...DUG_POSTS]) assert.ok(p.daysAgo > hardenDays(p), p.id)
  for (const p of HARDENING_POSTS) assert.ok(p.daysAgo > 0 && p.daysAgo < hardenDays(p), p.id)
})

test('캘 수 있는 글은 얕은 곳부터 깊은 곳까지 고르게 퍼져 있다', () => {
  const depths = DIGGABLE_POSTS.map((p) => p.daysAgo / (p.daysAgo + 120))
  assert.ok(depths[0] < 0.05)
  assert.ok(depths.at(-1) > 0.85)
  for (let i = 1; i < depths.length; i++) {
    const gap = depths[i] - depths[i - 1]
    assert.ok(gap > 0.03 && gap < 0.06, `${DIGGABLE_POSTS[i].id}: ${gap}`)
  }
})

test('광물마다 이름, 설명, seed와 어두운 색에서 밝은 색 순서의 hex 5개가 있다', () => {
  for (const m of minerals) {
    assert.ok(m.name && m.desc, m.name)
    assert.ok(Number.isInteger(m.seed), m.name)
    assert.equal(m.palette.length, 5, m.name)
    for (const color of m.palette) assert.match(color, /^#[0-9a-f]{6}$/, m.name)
    for (let i = 1; i < 5; i++) assert.ok(brightness(m.palette[i]) > brightness(m.palette[i - 1]), m.name)
  }
})
