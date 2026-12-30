/*
 * 방명록. 글자 검사는 화면과 서버(app/api/guestbook/route.ts)가 함께 쓰고, 아래쪽 함수는 화면에서만 부른다.
 * DB 접속 주소는 여기 없고 서버에만 있다.
 */

export const MAX_NAME = 10
export const MAX_BODY = 200
export const NO_NAME = '익명'

export type Entry = { id: string; name: string; body: string; at: number }
export type ListResult = { ok: true; entries: Entry[] } | { ok: false }
export type WriteResult = { ok: true; entry: Entry } | { ok: false; reason: 'busy' | 'failed' }

const TIMEOUT_MS = 10_000

/** 보낸 내용을 다듬는다. 받을 수 없는 글이면 null */
export function cleanEntry(v: unknown): { name: string; body: string } | null {
  if (typeof v !== 'object' || v === null) return null
  const { name, body } = v as Record<string, unknown>
  if (typeof name !== 'string' || typeof body !== 'string') return null
  const cleanName = name.normalize('NFC').replace(/[\p{Cc}\s]+/gu, ' ').trim() || NO_NAME
  const cleanBody = body
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    // 줄바꿈만 남기고 보이지 않는 제어 문자는 지운다. DB가 받지 않는 글자도 있다
    .replace(/[^\P{Cc}\n]/gu, '')
    // 빈 줄로 목록을 길게 늘이지 못하게 한다
    .replace(/\n\s*\n/g, '\n\n')
    .trim()
  if (!cleanBody || cleanName.length > MAX_NAME || cleanBody.length > MAX_BODY) return null
  return { name: cleanName, body: cleanBody }
}

/** 쓴 때. 시연 도구로 감은 시간은 넣지 않는다 */
export function writtenLabel(ms: number): string {
  const min = Math.floor(ms / 60_000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`
  const days = Math.floor(min / (60 * 24))
  if (days < 30) return `${days}일 전`
  if (days < 365) return `${Math.floor(days / 30)}달 전`
  return `${Math.floor(days / 365)}년 전`
}

/** 최신 글부터 불러온다. 예외를 던지지 않는다 */
export async function loadEntries(): Promise<ListResult> {
  try {
    const res = await fetch('/api/guestbook', { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) return { ok: false }
    const data = await res.json()
    return Array.isArray(data?.entries) ? { ok: true, entries: data.entries } : { ok: false }
  } catch {
    return { ok: false }
  }
}

/** 글 하나를 남긴다. 예외를 던지지 않는다 */
export async function writeEntry(name: string, body: string): Promise<WriteResult> {
  try {
    const res = await fetch('/api/guestbook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status === 429) return { ok: false, reason: 'busy' }
    if (!res.ok) return { ok: false, reason: 'failed' }
    const data = await res.json()
    return data?.entry ? { ok: true, entry: data.entry } : { ok: false, reason: 'failed' }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}
