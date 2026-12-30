'use client'

import { useCallback, useEffect, useState } from 'react'
import { FIELD } from '@/components/post-parts'
import { MAX_BODY, MAX_NAME, loadEntries, writeEntry, writtenLabel, type Entry } from '@/lib/guestbook'

export type GuestDraft = { name: string; body: string }

/** 방명록 판의 안쪽. 땅의 글과 달리 서버에 저장되고 모두에게 보인다 */
export function GuestbookView({ draft, setDraft }: { draft: GuestDraft; setDraft: (d: GuestDraft) => void }) {
  /** 불러오는 중이면 null */
  const [entries, setEntries] = useState<Entry[] | 'failed' | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setEntries(null)
    const res = await loadEntries()
    setEntries(res.ok ? res.entries : 'failed')
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const send = async () => {
    if (sending || !draft.body.trim()) return
    setSending(true)
    setError('')
    const res = await writeEntry(draft.name, draft.body)
    setSending(false)
    if (!res.ok) {
      setError(res.reason === 'busy' ? '지금 글이 많이 올라오고 있어요. 잠시 뒤에 다시 남겨 주세요' : '글을 남기지 못했어요. 잠시 뒤에 다시 해 주세요')
      return
    }
    setDraft({ name: draft.name, body: '' })
    // 목록을 못 불러온 상태였으면 이참에 다시 부른다
    if (Array.isArray(entries)) setEntries([res.entry, ...entries])
    else load()
  }

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <input
          aria-label="이름"
          value={draft.name}
          maxLength={MAX_NAME}
          disabled={sending}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="익명"
          className={FIELD}
        />
        <textarea
          aria-label="방명록에 남길 글"
          value={draft.body}
          maxLength={MAX_BODY}
          disabled={sending}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          placeholder="한마디 남겨 주세요"
          rows={2}
          className={`${FIELD} block shrink-0 resize-none`}
        />
        <p className="text-xs text-muted-foreground">방명록은 모두에게 보여요. 실명과 개인정보는 적지 마세요.</p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={sending || !draft.body.trim()}
          className="lantern h-11 shrink-0 px-4 font-pixel text-sm font-bold disabled:cursor-not-allowed"
        >
          {sending ? '남기는 중…' : '남기기'}
        </button>
      </form>

      {entries === null ? (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          불러오는 중…
        </p>
      ) : entries === 'failed' ? (
        <div className="flex flex-col items-center gap-3 py-6">
          <p className="text-sm text-muted-foreground">방명록을 불러오지 못했어요</p>
          <button type="button" onClick={load} className="pixel h-11 px-4 font-pixel text-sm text-foreground [--fill:var(--secondary)]">
            다시 부르기
          </button>
        </div>
      ) : entries.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">아직 글이 없어요. 첫 글을 남겨 주세요</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((e) => (
            <li key={e.id} className="pixel flex flex-col gap-1 p-4 [--dot:3px] [--fill:var(--card)]">
              <div className="flex items-baseline gap-2">
                <h3 className="min-w-0 break-words font-pixel text-sm text-foreground">{e.name}</h3>
                <span className="shrink-0 text-xs text-muted-foreground">{writtenLabel(Date.now() - e.at)}</span>
              </div>
              <p className="whitespace-pre-line text-pretty text-base [overflow-wrap:anywhere]">{e.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
