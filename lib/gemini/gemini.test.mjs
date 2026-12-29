import test, { beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { convertText } from './client.ts'
import { POST } from '../../app/api/mineral/route.ts'

// 진짜 Gemini는 부르지 않는다. 화면 → 서버 함수 → 가짜 Gemini 순서로 이어서 확인한다.

const TEXT = '김민수 앞에서 넘어졌다. 민수가 웃었다.'
const PALETTE = ['#101820', '#30404f', '#607080', '#a0b0c0', '#e8f0f8']
const GOOD = {
  names: ['민수', '김민수'],
  mineral: { name: '얼굴빨강석', desc: '밤마다 혼자 달아오르는 돌이에요', palette: PALETTE },
}

const realFetch = globalThis.fetch
const realEnv = { key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL }
const logs = []
let gemini // 가짜 Gemini: (url, init) => Response
let geminiCalls
let lastStatus

const setEnv = (name, value) => {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}
const envelope = (text, status = 'completed') =>
  Response.json({
    status,
    steps: [
      { type: 'thought', signature: 'x' },
      { type: 'model_output', content: [{ type: 'text', text }] },
    ],
  })
const answer = (value) => () => envelope(JSON.stringify(value))
const withMineral = (over) => ({ ...GOOD, mineral: { ...GOOD.mineral, ...over } })
const post = (body) =>
  POST(new Request('http://test/api/mineral', { method: 'POST', body: JSON.stringify(body) }))
const hang = (_url, init) =>
  new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason))
  })
const flush = () => new Promise((resolve) => setImmediate(resolve))

beforeEach(() => {
  setEnv('GEMINI_API_KEY', 'test-key')
  setEnv('GEMINI_MODEL', 'test-model')
  geminiCalls = []
  lastStatus = undefined
  logs.length = 0
  gemini = answer(GOOD)
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) {
    mock.method(console, m, (...args) => logs.push(args))
  }
  globalThis.fetch = async (url, init) => {
    if (url === '/api/mineral') {
      const res = await POST(new Request('http://test/api/mineral', init))
      lastStatus = res.status
      return res
    }
    geminiCalls.push({ url, init, body: JSON.parse(init.body) })
    return gemini(url, init)
  }
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
  globalThis.fetch = realFetch
  setEnv('GEMINI_API_KEY', realEnv.key)
  setEnv('GEMINI_MODEL', realEnv.model)
  assert.deepEqual(logs, [], '로그를 남기면 안 된다')
})

test('성공: 이름을 가린 글과 광물을 돌려준다', async () => {
  assert.deepEqual(await convertText(TEXT), {
    ok: true,
    text: '○○ 앞에서 넘어졌다. ○○가 웃었다.',
    mineral: GOOD.mineral,
  })
})

test('요청: 키는 헤더에만, 모델은 환경 변수에서, 저장은 끈다', async () => {
  await convertText(TEXT)
  const [{ url, init, body }] = geminiCalls
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
  assert.equal(init.headers['x-goog-api-key'], 'test-key')
  assert.ok(!init.body.includes('test-key'))
  assert.equal(body.model, 'test-model')
  assert.equal(body.store, false)
  assert.deepEqual(JSON.parse(body.input), { post: TEXT })
  assert.ok(!body.system_instruction.includes(TEXT))
})

test('이름이 없으면 글이 그대로이고, 색은 어두운 순서로 맞춘다', async () => {
  gemini = answer({ ...withMineral({ palette: [...PALETTE].reverse() }), names: [] })
  const result = await convertText(TEXT)
  assert.equal(result.text, TEXT)
  assert.deepEqual(result.mineral.palette, PALETTE)
})

test('광물 이름과 설명에 섞인 사람 이름도 가린다', async () => {
  gemini = answer(withMineral({ name: '민수석', desc: '김민수가 본 돌' }))
  const { mineral } = await convertText(TEXT)
  assert.equal(mineral.name, '○○석')
  assert.equal(mineral.desc, '○○가 본 돌')
})

test('시간 초과: 서버는 7초에 Gemini를 끊고 504를 준다', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  gemini = hang
  const pending = post({ text: TEXT })
  await flush()
  assert.equal(geminiCalls.length, 1)
  mock.timers.tick(6999)
  assert.equal(geminiCalls[0].init.signal.aborted, false)
  mock.timers.tick(1)
  assert.equal((await pending).status, 504)
})

test('시간 초과: 서버가 답이 없으면 화면은 8초에 실패로 본다', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  let done = false
  globalThis.fetch = hang
  const pending = convertText(TEXT).finally(() => (done = true))
  mock.timers.tick(7999)
  await flush()
  assert.equal(done, false)
  mock.timers.tick(1)
  assert.deepEqual(await pending, { ok: false })
})

test('한도 초과(429)', async () => {
  gemini = () => Response.json({ error: { code: 'quota_exceeded', message: TEXT } }, { status: 429 })
  assert.deepEqual(await convertText(TEXT), { ok: false })
  assert.equal(lastStatus, 429)
  assert.equal(geminiCalls.length, 1)
})

test('Gemini 오류와 네트워크 오류: 내용은 화면으로 넘기지 않는다', async () => {
  gemini = () => Response.json({ error: { message: 'secret' } }, { status: 403 })
  const res = await post({ text: TEXT })
  assert.equal(res.status, 502)
  assert.deepEqual(await res.json(), { error: 'gemini_failed' })
  gemini = () => {
    throw new TypeError('fetch failed')
  }
  assert.deepEqual(await convertText(TEXT), { ok: false })
  assert.equal(lastStatus, 502)
})

test('Gemini가 잠깐 붐비면(503) 다시 불러서 성공한다', async () => {
  gemini = () => (geminiCalls.length === 1 ? Response.json({}, { status: 503 }) : answer(GOOD)())
  assert.equal((await convertText(TEXT)).ok, true)
  assert.equal(geminiCalls.length, 2)
})

test('계속 붐비면 세 번까지만 부르고 실패로 본다', async () => {
  gemini = () => Response.json({}, { status: 503 })
  assert.deepEqual(await convertText(TEXT), { ok: false })
  assert.equal(lastStatus, 502)
  assert.equal(geminiCalls.length, 3)
})

test('다시 부르는 중에도 7초가 지나면 504를 준다', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  gemini = (url, init) => (geminiCalls.length === 1 ? Response.json({}, { status: 503 }) : hang(url, init))
  const pending = post({ text: TEXT })
  await flush()
  mock.timers.tick(300)
  await flush()
  assert.equal(geminiCalls.length, 2)
  mock.timers.tick(6700)
  assert.equal((await pending).status, 504)
})

const strange = {
  'JSON이 아닌 껍데기': () => new Response('<html>'),
  'JSON이 아닌 답': () => envelope('네, 바꿔 드릴게요'),
  '중간에 끊긴 답': () => envelope(JSON.stringify(GOOD), 'incomplete'),
  '빈 답': () => Response.json({ status: 'completed', steps: [] }),
  'null': answer(null),
  '광물 없음': answer({ names: [] }),
  '이름 목록 없음': answer({ mineral: GOOD.mineral }),
  '글에 없는 이름': answer({ ...GOOD, names: ['박철수'] }),
  '한 글자 이름': answer({ ...GOOD, names: ['민'] }),
  '글자가 없는 이름': answer({ ...GOOD, names: ['. '] }),
  '긴 광물 이름': answer(withMineral({ name: '돌'.repeat(21) })),
  '긴 설명': answer(withMineral({ desc: '돌'.repeat(81) })),
  '빈 설명': answer(withMineral({ desc: ' ' })),
  '줄이 바뀌는 설명': answer(withMineral({ desc: '돌\n돌' })),
  '색 4개': answer(withMineral({ palette: PALETTE.slice(1) })),
  '색이 아닌 값': answer(withMineral({ palette: [...PALETTE.slice(1), 'red'] })),
  '같은 색': answer(withMineral({ palette: Array(5).fill('#101820') })),
}
for (const [label, fake] of Object.entries(strange)) {
  test(`이상한 응답: ${label}`, async () => {
    gemini = fake
    assert.deepEqual(await convertText(TEXT), { ok: false })
    assert.equal(lastStatus, 502)
  })
}

test('키나 모델이 없으면 Gemini를 부르지 않고 실패한다', async () => {
  for (const name of ['GEMINI_API_KEY', 'GEMINI_MODEL']) {
    const before = process.env[name]
    delete process.env[name]
    assert.deepEqual(await convertText(TEXT), { ok: false })
    assert.equal(lastStatus, 503)
    process.env[name] = before
  }
  assert.equal(geminiCalls.length, 0)
})

test('글은 500자까지만 받는다', async () => {
  gemini = answer({ ...GOOD, names: [] })
  assert.equal((await post({ text: '가'.repeat(500) })).status, 200)
  for (const text of ['가'.repeat(501), '', '  ', 3, undefined]) {
    assert.equal((await post({ text })).status, 400)
  }
  assert.equal((await post(null)).status, 400)
  assert.equal(geminiCalls.length, 1)
})
