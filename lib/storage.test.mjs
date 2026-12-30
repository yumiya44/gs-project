import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import * as s from './storage.ts'

const setStorage = (descriptor) =>
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...descriptor })

let box
beforeEach(() => {
  box = new Map()
  setStorage({
    value: {
      getItem: (k) => box.get(k) ?? null,
      setItem: (k, v) => box.set(k, v),
      removeItem: (k) => box.delete(k),
    },
  })
})

const sample = () => ({
  posts: [
    {
      id: 'm1',
      text: '○○이한테 잘못 보냈다',
      author: '익명',
      level: 1,
      mineral: { name: '홍조 루비', desc: '붉은 돌', palette: ['#000000', '#111111', '#222222', '#333333', '#FFFFFF'], seed: 77 },
      buriedAt: 1000,
      hardenAt: 1000 + s.HOUR,
      x: 12,
      dugAt: null,
      replies: [{ id: 'r1', text: '괜찮아', at: 2000, from: 'example' }],
      example: false,
      mine: true,
    },
  ],
  digLog: { shovels: 5 },
  notis: [{ id: 'n1', postId: 'm1', kind: 'dug', at: 3000, read: false, example: true }],
  hiddenIds: ['s1'],
  skippedMs: 7 * s.DAY,
})

test('저장한 그대로 불러온다. 광물의 seed도 같다', () => {
  assert.equal(s.saveGame(sample()), true)
  assert.deepEqual(s.loadGame(), sample())
})

test('묻은 깊이도 함께 저장하고, 이상한 값이면 읽지 않는다', () => {
  const data = sample()
  data.posts[0].startY = 42
  s.saveGame(data)
  assert.equal(s.loadGame().posts[0].startY, 42)
  data.posts[0].startY = -1
  s.saveGame(data)
  assert.equal(s.loadGame(), null)
})

test('저장된 것이 없거나 지웠으면 null이다', () => {
  assert.equal(s.loadGame(), null)
  s.saveGame(sample())
  s.clearGame()
  assert.equal(box.size, 0)
  assert.equal(s.loadGame(), null)
})

test('깨진 내용은 에러 없이 null이다', () => {
  s.saveGame(sample())
  const [key, good] = [...box][0]
  const broken = (change) => {
    const d = JSON.parse(good)
    change(d)
    return JSON.stringify(d)
  }
  const cases = [
    '',
    '{깨짐',
    'null',
    '[]',
    '{}',
    good.slice(0, 50),
    broken((d) => (d.version = 99)),
    broken((d) => delete d.digLog),
    broken((d) => (d.posts[0] = null)),
    broken((d) => (d.posts[0].level = 11)),
    broken((d) => (d.posts[0].mineral.palette = ['#000000'])),
    broken((d) => (d.posts[0].mineral.seed = null)),
    broken((d) => (d.posts[0].replies[0].from = 'someone')),
    broken((d) => (d.digLog.shovels = -1)),
    broken((d) => (d.skippedMs = '1')),
  ]
  for (const raw of cases) {
    box.set(key, raw)
    assert.equal(s.loadGame(), null, raw)
  }
})

test('브라우저가 저장을 막아도 에러가 나지 않는다', () => {
  const deny = () => {
    throw new Error('막힘')
  }
  for (const d of [{ get: deny }, { value: { getItem: deny, setItem: deny, removeItem: deny } }]) {
    setStorage(d)
    assert.equal(s.loadGame(), null)
    assert.equal(s.saveGame(sample()), false)
    s.clearGame()
  }
})

test('굴과 하루 개수가 들어 있던 예전 저장도 글을 잃지 않고 불러온다', () => {
  const old = { ...sample(), holes: [{ cells: [1], dugAt: 1 }], digLog: { day: 0, count: 3, shovels: 5 } }
  s.saveGame(old)
  assert.deepEqual(s.loadGame(), sample())
})

test('땅이 좁던 때의 저장은 가로 자리를 두 배로 벌려 불러오고, 다시 저장해도 또 벌리지 않는다', () => {
  s.saveGame(sample())
  const [key, raw] = [...box][0]
  box.set(key, JSON.stringify({ ...JSON.parse(raw), version: 2 }))
  const loaded = s.loadGame()
  assert.equal(loaded.posts[0].x, 24)
  s.saveGame(loaded)
  assert.equal(s.loadGame().posts[0].x, 24)
})

test('닿기만 해도 캐지던 때의 저장에서, 댓글을 달지 않은 예시 글은 땅으로 돌아간다', () => {
  const [base] = sample().posts
  const reply = { id: 'r', text: '응', at: 1, from: 'me' }
  const posts = [
    { ...base, id: 'read', example: true, mine: false, dugAt: 5 },
    { ...base, id: 'replied', example: true, mine: false, dugAt: 5, replies: [reply] },
    { ...base, id: 'mine', dugAt: 5 },
  ]
  s.saveGame({ ...sample(), posts })
  assert.deepEqual(s.loadGame().posts.map((p) => p.dugAt), [5, 5, 5])
  const [key, raw] = [...box][0]
  box.set(key, JSON.stringify({ ...JSON.parse(raw), version: 3 }))
  assert.deepEqual(s.loadGame().posts.map((p) => p.dugAt), [null, 5, 5])
})

test('끝없는 땅에서 멀리 묻은 글은 땅의 끝으로 옮겨진다', () => {
  const [base] = sample().posts
  s.saveGame({ ...sample(), posts: [{ ...base, x: -3000 }, { ...base, x: 100 }, { ...base, x: 3000 }] })
  assert.deepEqual(s.loadGame().posts.map((p) => p.x), [-96, 100, 378])
})
