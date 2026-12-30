import { neon } from '@neondatabase/serverless'
import { cleanEntry, type Entry } from '../../../lib/guestbook.ts'

// 방명록을 읽고 쓴다. DB 접속 주소는 여기서만 쓴다. 표는 db/guestbook.sql에 있다.

// 화면(10초)보다 먼저 끝낸다. 쉬던 DB가 깨는 시간까지 기다려 준다.
const TIMEOUT_MS = 8000
const LIST_SIZE = 50
/** 도배 막기. 사이트 전체에서 1분에 받는 글의 수다. IP는 저장하지 않는다 */
const MAX_PER_MINUTE = 10

type Row = { id: string; name: string; body: string; created_at: Date | string }

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

function connect() {
  const url = process.env.DATABASE_URL?.trim()
  return url ? neon(url, { fetchOptions: { signal: AbortSignal.timeout(TIMEOUT_MS) } }) : null
}

const toEntry = (r: Row): Entry => ({ id: String(r.id), name: r.name, body: r.body, at: new Date(r.created_at).getTime() })

/** 오류 내용에 글이나 접속 주소가 섞일 수 있어서 종류만 남긴다 */
function logFailure(where: string, e: unknown) {
  const code = (e as { code?: unknown } | null)?.code
  console.error(`guestbook ${where} failed`, e instanceof Error ? e.name : 'unknown', typeof code === 'string' ? code : '')
}

export async function GET() {
  try {
    const sql = connect()
    if (!sql) return reply({ error: 'not_configured' }, 503)
    const rows = await sql`select id, name, body, created_at from guestbook order by id desc limit ${LIST_SIZE}`
    return reply({ entries: (rows as Row[]).map(toEntry) })
  } catch (e) {
    logFailure('read', e)
    return reply({ error: 'db_failed' }, 502)
  }
}

export async function POST(request: Request) {
  let data: unknown
  try {
    data = await request.json()
  } catch {
    return reply({ error: 'bad_request' }, 400)
  }
  const entry = cleanEntry(data)
  if (!entry) return reply({ error: 'bad_request' }, 400)

  try {
    const sql = connect()
    if (!sql) return reply({ error: 'not_configured' }, 503)
    // 최근 1분의 글이 적을 때만 넣는다. 넣지 않았으면 돌아오는 줄이 없다
    const rows = await sql`
      insert into guestbook (name, body)
      select ${entry.name}::text, ${entry.body}::text
      where (select count(*) from guestbook where created_at > now() - interval '1 minute') < ${MAX_PER_MINUTE}
      returning id, name, body, created_at`
    return rows.length > 0 ? reply({ entry: toEntry(rows[0] as Row) }, 201) : reply({ error: 'too_many' }, 429)
  } catch (e) {
    logFailure('write', e)
    return reply({ error: 'db_failed' }, 502)
  }
}
