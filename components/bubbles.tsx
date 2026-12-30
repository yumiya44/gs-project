'use client'

import { useState } from 'react'
import { MessageCircle, SendHorizontal, X } from 'lucide-react'
import { PixelIcon } from '@/components/pixel-icon'
import { ExampleBadge, LevelBars, PixelMineral, buriedLabel } from '@/components/post-parts'
import { convertText } from '@/lib/gemini/client'
import { SAMPLE_MINERALS } from '@/lib/mineral/samples'
import type { Mineral, Palette, Post } from '@/lib/storage'

/* 땅 위에 뜨는 말풍선들. 자리는 GroundView가 정하고, --room은 말풍선이 쓸 수 있는 높이다 */

const CARD = 'max-h-[var(--room)] min-w-0 flex-1 overflow-y-auto rounded-2xl border border-border bg-card p-3.5 shadow-xl'
const ROUND = 'flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_3px_0_0_#9c7424] disabled:opacity-40'
const FIELD =
  'w-full rounded-xl border border-input bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground/60 focus:outline-2 focus:outline-ring'

export const SHOVEL = [
  '....kkkkk....',
  '....k...k....',
  '....kkkkk....',
  '.....kbk.....',
  '.....kbk.....',
  '.....kbk.....',
  '..kkkkkkkkk..',
  '..kwsssssdk..',
  '..kwsssssdk..',
  '..kwsssssdk..',
  '..kwsssssdk..',
  '...kwsssdk...',
  '....kssdk....',
  '.....kkk.....',
]
export const SHOVEL_COLOR = { k: '#3a2415', b: '#a8764c', w: '#ffffff', s: '#dfe3ea', d: '#a3a9b8' }

/* ── 찾은 글 ── */

export function PostBubble({
  post,
  now,
  onReply,
  onReport,
}: {
  post: Post
  now: number
  onReply: (text: string) => void
  onReport: () => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const send = () => text.trim() && onReply(text.trim())
  return (
    <div className="flex items-end gap-2" role="group" aria-label="찾은 글">
      <div className={CARD}>
        <div className="flex items-center gap-2">
          <h2 className="font-pixel text-sm text-primary">{post.mineral.name}</h2>
          {post.example && <ExampleBadge />}
          {post.mine && <ExampleBadge label="내가 묻은 글" />}
          <button type="button" onClick={onReport} className="-my-2 ml-auto shrink-0 py-2 pl-2 text-xs text-muted-foreground">
            신고
          </button>
        </div>
        <p className="mt-1.5 whitespace-pre-wrap text-pretty break-words text-base leading-relaxed">{post.text}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {post.author} · <LevelBars level={post.level} /> · {buriedLabel(now - post.buriedAt)}
        </p>
        {post.replies.map((r) => (
          <p key={r.id} className="mt-1.5 flex gap-1.5 text-sm leading-relaxed text-muted-foreground">
            <span aria-hidden="true">↳</span>
            <span className="min-w-0 break-words">{r.text}</span>
          </p>
        ))}
        {open && (
          <input
            autoFocus
            aria-label="댓글"
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && send()}
            placeholder="한마디 남겨 주세요"
            className={`${FIELD} mt-2.5`}
          />
        )}
      </div>
      {open ? (
        <button type="button" aria-label="댓글 보내기" title="댓글 보내기" disabled={!text.trim()} onClick={send} className={ROUND}>
          <SendHorizontal className="size-5" />
        </button>
      ) : (
        <button type="button" aria-label="댓글 달기" title="댓글 달기" onClick={() => setOpen(true)} className={ROUND}>
          <MessageCircle className="size-5" />
        </button>
      )}
    </div>
  )
}

/* ── 질문 돌 ── */

export function StoneBubble({ question, onAsk }: { question: string; onAsk: () => void }) {
  return (
    <div className="flex items-end gap-2" role="group" aria-label="질문 돌">
      <div className={CARD}>
        <h2 className="font-pixel text-sm text-muted-foreground">질문 돌</h2>
        <p className="mt-1 text-pretty text-base font-medium leading-relaxed">{question}</p>
      </div>
      <button type="button" aria-label="이 질문으로 묻기" title="이 질문으로 묻기" onClick={onAsk} className={ROUND}>
        <PixelIcon rows={SHOVEL} colors={SHOVEL_COLOR} dot={2.2} />
      </button>
    </div>
  )
}

/* ── 묻기 ── */

/** 쓰다 만 글. 말풍선을 닫아도 남지만, 가리기 전의 원문이라 저장하지는 않는다 */
export type Draft = { text: string; name: string; level: number }
export const EMPTY_DRAFT: Draft = { text: '', name: '', level: 1 }

const HARDEN_LABEL = ['1시간', '6시간', '1일', '3일', '7일', '14일', '30일', '90일', '180일', '365일']
const newSeed = () => Math.floor(Math.random() * 2 ** 31)

export function BuryBubble({
  question,
  draft,
  setDraft,
  onClose,
  onBury,
}: {
  question?: string
  draft: Draft
  setDraft: (d: Draft) => void
  onClose: () => void
  onBury: (p: { text: string; author: string; level: number; mineral: Mineral }) => void
}) {
  const { text, name, level } = draft
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [masked, setMasked] = useState('')
  const [mineral, setMineral] = useState<Mineral | null>(null)
  const [failed, setFailed] = useState(false)
  /** 마지막으로 광물로 바꾼 글. 「뒤로」 갔다가 고치지 않고 오면 다시 보내지 않는다 */
  const [converted, setConverted] = useState<string | null>(null)

  const next = async () => {
    if (text !== converted) {
      setLoading(true)
      const r = await convertText(text)
      // 실패하면 광물만 샘플로 하고, 글은 쓴 그대로 둔다
      const made = r.ok ? r.mineral : SAMPLE_MINERALS[Math.floor(Math.random() * SAMPLE_MINERALS.length)]
      setMineral({ name: made.name, desc: made.desc, palette: [...made.palette] as Palette, seed: newSeed() })
      setMasked(r.ok ? r.text : text)
      setFailed(!r.ok)
      setConverted(text)
      setLoading(false)
    }
    setChecking(true)
  }

  if (checking && mineral)
    return (
      <div className={`${CARD} flex flex-col gap-3`} role="group" aria-label="묻기 전에 확인">
        <div className="flex items-center gap-3">
          <PixelMineral mineral={mineral} size={52} />
          <div className="min-w-0">
            <h2 className="font-pixel text-base text-primary">{mineral.name}</h2>
            <p className="text-sm leading-snug text-muted-foreground">{mineral.desc}</p>
          </div>
        </div>
        <div>
          <textarea
            aria-label={failed ? '내가 쓴 글' : '이름을 가린 글'}
            value={masked}
            maxLength={500}
            onChange={(e) => setMasked(e.target.value)}
            rows={4}
            className={`${FIELD} block resize-none leading-relaxed`}
          />
          <p className={`mt-1 text-xs ${failed ? 'font-bold text-primary' : 'text-muted-foreground'}`} role="status">
            {failed ? '이름을 자동으로 못 가렸어요. 직접 확인해 주세요' : '가려지지 않은 이름이 있으면 고쳐 주세요'}
          </p>
        </div>
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => setChecking(false)} className="h-11 rounded-xl px-3 text-sm text-muted-foreground">
            뒤로
          </button>
          <button
            type="button"
            aria-label="묻기"
            title="묻기"
            disabled={!masked.trim()}
            onClick={() => onBury({ text: masked, author: name.trim() || '익명', level, mineral })}
            className="flex h-14 w-20 items-center justify-center rounded-2xl bg-primary shadow-[0_3px_0_0_#9c7424] disabled:opacity-40"
          >
            <PixelIcon rows={SHOVEL} colors={SHOVEL_COLOR} dot={2.75} />
          </button>
        </div>
      </div>
    )

  return (
    <div className={`${CARD} flex flex-col gap-2.5`} role="group" aria-label="묻을 글 쓰기">
      {question && <p className="pr-8 text-sm font-medium leading-snug text-primary">{question}</p>}
      <div className="flex items-center gap-1">
        <input
          aria-label="이름"
          value={name}
          maxLength={10}
          disabled={loading}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="익명"
          className={FIELD}
        />
        <button
          type="button"
          aria-label="닫기"
          onClick={onClose}
          className="-mr-1.5 flex size-10 shrink-0 items-center justify-center text-muted-foreground"
        >
          <X className="size-5" />
        </button>
      </div>
      <textarea
        aria-label="묻을 글"
        value={text}
        maxLength={500}
        disabled={loading}
        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
        placeholder="창피했던 일을 적어 주세요"
        rows={3}
        className={`${FIELD} block shrink-0 resize-none leading-relaxed`}
      />
      <div>
        <p className="flex justify-between text-sm">
          <span className="font-medium">
            창피한 정도 <LevelBars level={level} />
          </span>
          <span className="text-primary">{HARDEN_LABEL[level - 1]} 뒤부터 캘 수 있어요</span>
        </p>
        <input
          type="range"
          aria-label="창피한 정도"
          aria-valuetext={`${level}단계, ${HARDEN_LABEL[level - 1]} 뒤부터 캘 수 있어요`}
          min={1}
          max={10}
          step={1}
          value={level}
          disabled={loading}
          onChange={(e) => setDraft({ ...draft, level: Number(e.target.value) })}
          className="step-slider mt-1"
        />
      </div>
      <p className="text-xs leading-snug text-muted-foreground">
        글은 이 브라우저에만 저장돼요. 이름을 가리고 광물로 바꾸려고 Google Gemini 무료판으로 보내요. 구글이 서비스 개선에
        쓰거나 사람이 볼 수 있으니 실명과 개인정보는 빼 주세요. 만 18세 이상만 쓸 수 있어요.
      </p>
      <button
        type="button"
        disabled={!text.trim() || loading}
        onClick={next}
        className="h-11 shrink-0 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-35"
      >
        {loading ? '광물로 바꾸는 중…' : '다음'}
      </button>
    </div>
  )
}
