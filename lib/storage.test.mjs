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
  holes: [{ cells: [0, 145, 23039], dugAt: 1500 }],
  digLog: { day: 0, count: 2, shovels: 5 },
  notis: [{ id: 'n1', postId: 'm1', kind: 'dug', at: 3000, read: false, example: true }],
  hiddenIds: ['s1'],
  skippedMs: 7 * s.DAY,
})

test('저장한 그대로 불러온다. 광물의 seed도 같다', () => {
  assert.equal(s.saveGame(sample()), true)
  assert.deepEqual(s.loadGame(), sample())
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
    broken((d) => delete d.holes),
    broken((d) => (d.posts[0] = null)),
    broken((d) => (d.posts[0].level = 11)),
    broken((d) => (d.posts[0].mineral.palette = ['#000000'])),
    broken((d) => (d.posts[0].mineral.seed = null)),
    broken((d) => (d.posts[0].replies[0].from = 'someone')),
    broken((d) => (d.holes[0].cells = ['a'])),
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

test('자정이 지나면 캔 개수만 0으로 돌아간다', () => {
  const night = new Date(2026, 11, 29, 23, 59).getTime()
  const log = { day: s.startOfDay(night), count: 3, shovels: 4 }
  assert.equal(s.refreshDigLog(log, night), log)
  const next = night + 60_000
  assert.deepEqual(s.refreshDigLog(log, next), { day: next, count: 0, shovels: 4 })
})

test('1분 안에 이어 판 것은 한 굴로 묶는다', () => {
  const holes = []
  s.recordDig(holes, [1, 2], 1000)
  s.recordDig(holes, [3], 60_999)
  s.recordDig(holes, [4], 61_000)
  assert.deepEqual(holes, [
    { cells: [1, 2, 3], dugAt: 1000 },
    { cells: [4], dugAt: 61_000 },
  ])
})
