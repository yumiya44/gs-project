// 화면에서 부르는 함수. 키는 여기 없고 서버(app/api/mineral/route.ts)에만 있다.

export type Mineral = {
  name: string
  desc: string
  /** 어두운 색에서 밝은 색 순서의 #rrggbb 5개 */
  palette: string[]
}

export type ConvertResult = { ok: true; text: string; mineral: Mineral } | { ok: false }

const TIMEOUT_MS = 8000

function isMineral(v: unknown): v is Mineral {
  if (typeof v !== 'object' || v === null) return false
  const m = v as Record<string, unknown>
  return (
    typeof m.name === 'string' &&
    typeof m.desc === 'string' &&
    Array.isArray(m.palette) &&
    m.palette.length === 5 &&
    m.palette.every((c) => typeof c === 'string')
  )
}

/** 이름을 가린 글과 광물을 받아 온다. 예외를 던지지 않고, 실패하면 { ok: false }를 돌려준다. */
export async function convertText(text: string): Promise<ConvertResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/mineral', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    })
    if (!res.ok) return { ok: false }
    const data = await res.json()
    if (typeof data?.text !== 'string' || !isMineral(data.mineral)) return { ok: false }
    return { ok: true, text: data.text, mineral: data.mineral }
  } catch {
    return { ok: false }
  } finally {
    clearTimeout(timer)
  }
}
