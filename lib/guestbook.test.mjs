import test, { beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { cleanEntry, loadEntries, writeEntry, writtenLabel } from './guestbook.ts'
import { GET, POST } from '../app/api/guestbook/route.ts'

// 진짜 DB는 부르지 않는다. 화면 → 서버 함수 → 가짜 Neon 순서로 이어서 확인한다.

const realFetch = globalThis.fetch
const realUrl = process.env.DATABASE_URL
const logs = []
let db // 가짜 Neon: (보낸 SQL) => 줄 목록
let calls

const ROW = ['7', '두더지', '잘 놀다 가요', '2026-12-30 09:00:00+00']
const answer = (rows) =>
  Response.json({
    command: 'SELECT',
    rowCount: rows.length,
    rowAsArray: true,
    fields: [
      { name: 'id', dataTypeID: 20 },
      { name: 'name', dataTypeID: 25 },
      { name: 'body', dataTypeID: 25 },
      { name: 'created_at', dataTypeID: 1184 },
    ],
    rows,
  })

beforeEach(() => {
  process.env.DATABASE_URL = 'postgresql://user:secret-pw@ep-test.us-east-1.aws.neon.tech/db'
  calls = []
  logs.length = 0
  db = () => answer([ROW])
  mock.method(console, 'error', (...args) => logs.push(args.join(' ')))
  globalThis.fetch = async (url, init) => {
    if (url === '/api/guestbook') {
      return init?.method === 'POST' ? POST(new Request('http://test/api/guestbook', init)) : GET()
    }
    const body = JSON.parse(init.body)
    calls.push(body)
    return db(body)
  }
})
afterEach(() => {
  globalThis.fetch = realFetch
  if (realUrl === undefined) delete process.env.DATABASE_URL
  else process.env.DATABASE_URL = realUrl
  mock.restoreAll()
})

test('이름을 비우면 익명이 되고 앞뒤 빈칸은 지운다', () => {
  assert.deepEqual(cleanEntry({ name: '  ', body: ' 안녕 ' }), { name: '익명', body: '안녕' })
  assert.deepEqual(cleanEntry({ name: ' 땅 \n 속 ', body: '가\r\n나' }), { name: '땅 속', body: '가\n나' })
})

test('빈 글, 긴 글, 글자가 아닌 것은 받지 않는다', () => {
  for (const bad of [null, 'x', {}, { name: '나' }, { name: 1, body: '글' }, { name: '나', body: ' \n ' }]) {
    assert.equal(cleanEntry(bad), null)
  }
  assert.ok(cleanEntry({ name: '가'.repeat(10), body: '가'.repeat(200) }))
  assert.equal(cleanEntry({ name: '가'.repeat(11), body: '글' }), null)
  assert.equal(cleanEntry({ name: '나', body: '가'.repeat(201) }), null)
})

test('제어 문자는 지우고 빈 줄은 하나까지만 남긴다', () => {
  assert.equal(cleanEntry({ name: '나', body: 'a\u0000b\n\n\n\n\nc' }).body, 'ab\n\nc')
})

test('쓴 때를 알아보기 쉽게 적는다', () => {
  const MIN = 60_000
  const cases = [[-5, '방금'], [59_999, '방금'], [MIN, '1분 전'], [60 * MIN, '1시간 전'], [1440 * MIN, '1일 전'], [30 * 1440 * MIN, '1달 전'], [365 * 1440 * MIN, '1년 전']]
  for (const [ms, label] of cases) assert.equal(writtenLabel(ms), label)
})

test('목록을 불러온다', async () => {
  assert.deepEqual(await loadEntries(), {
    ok: true,
    entries: [{ id: '7', name: '두더지', body: '잘 놀다 가요', at: Date.UTC(2026, 11, 30, 9) }],
  })
})

test('글은 SQL에 섞지 않고 값으로 따로 보낸다', async () => {
  const evil = "'); drop table guestbook; --"
  const res = await writeEntry('두더지', evil)
  assert.equal(res.ok, true)
  assert.ok(!calls[0].query.includes('drop table'))
  assert.ok(calls[0].params.includes(evil))
})

test('잘못된 글은 DB까지 가지 않는다', async () => {
  assert.deepEqual(await writeEntry('나', ' '), { ok: false, reason: 'failed' })
  const res = await POST(new Request('http://test', { method: 'POST', body: '{깨짐' }))
  assert.equal(res.status, 400)
  assert.equal(calls.length, 0)
})

test('1분에 받는 수를 넘으면 붐빈다고 알린다', async () => {
  db = () => answer([])
  assert.deepEqual(await writeEntry('나', '글'), { ok: false, reason: 'busy' })
})

test('DB가 실패해도 예외가 없고 글과 접속 주소를 로그에 남기지 않는다', async () => {
  db = () => {
    throw new Error('secret-pw 비밀글')
  }
  assert.deepEqual(await loadEntries(), { ok: false })
  assert.deepEqual(await writeEntry('나', '비밀글'), { ok: false, reason: 'failed' })
  assert.equal(logs.length, 2)
  assert.ok(!logs.join().match(/secret-pw|비밀글/))
})

test('접속 주소가 없거나 잘못돼도 실패로만 알린다', async () => {
  for (const url of ['', 'not-a-url']) {
    process.env.DATABASE_URL = url
    assert.deepEqual(await loadEntries(), { ok: false })
  }
})
