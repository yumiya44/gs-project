'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { GroundView, createWorld } from '@/components/ground-view'
import { settleAll, type Cell } from '@/lib/game/ground'
import { advance, statusOf } from '@/lib/game/timeline'
import { hardenMs, pickBuryX, resolveShovel, type IsOpen } from '@/lib/game/treasure'
import { EXAMPLE_REPLIES, STONE_QUESTIONS } from '@/lib/content/texts'
import { convertText } from '@/lib/gemini/client'
import { SAMPLE_MINERALS } from '@/lib/mineral/samples'
import { drawMineral } from '@/lib/mineral/shape'
import { moleAt } from '@/lib/mole-sprite'
import { SKY_LOW, SKY_TOP, SOIL_LIGHT, SOIL_MID, hash, hex, mix, shade, type RGB } from '@/lib/pixel'
import { createSave } from '@/lib/start'
import {
  DAY,
  HOUR,
  clearGame,
  currentTime,
  loadGame,
  saveGame,
  type Mineral,
  type Noti,
  type Palette,
  type Post,
  type SaveData,
} from '@/lib/storage'

/* ───────────────────────── 기본 데이터 ───────────────────────── */

type Tab = 'ground' | 'dug' | 'mine'

const STONE: Palette = ['#4a4652', '#948f9d', '#aaa5b3', '#bfbac8', '#e2dee9']

const HARDEN_LABEL = ['1시간', '6시간', '1일', '3일', '7일', '14일', '30일', '90일', '180일', '365일']

/** 파기 시작하면 사라진다 */
const GUIDE_INIT = '광물이 보이는 쪽으로 파 보세요'
const REVEAL_MS = 800 // 광물이 솟아오르는 장면을 보여준 뒤 결과 창을 연다

/* ───────────────────────── 도트 도우미 ───────────────────────── */

function stoneGrid() {
  const W = 22
  const H = 14
  const g: number[][] = Array.from({ length: H }, () => Array(W).fill(-1))
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = ((x - 10.5) / 10.8) ** 2 + ((y - 6.5) / 6.8) ** 2
      if (d <= 1 - hash(x, y, 9) * 0.08) g[y][x] = 2
    }
  return shadeGrid(g, 10.5, 6.5)
}

function shadeGrid(g: number[][], cx: number, cy: number) {
  const H = g.length
  const W = g[0].length
  const cells: { x: number; y: number; v: number }[] = []
  let highlights = 0
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (g[y][x] < 0) continue
      const edge = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => g[y + dy]?.[x + dx] === undefined || g[y + dy][x + dx] < 0)
      let v = 2
      if (edge) v = 0
      else {
        const d = ((x - cx) / W) * 1.2 + (y - cy) / H
        v = d < -0.12 ? 3 : d > 0.18 ? 1 : 2
        if (v === 3 && highlights < 2 && hash(x, y, 4) < 0.5) {
          v = 4
          highlights++
        }
      }
      cells.push({ x, y, v })
    }
  return cells
}

function PixelMineral({ mineral, size = 48 }: { mineral: Mineral; size?: number }) {
  const { palette, seed } = mineral
  const grid = useMemo(() => drawMineral(palette, seed), [palette, seed])
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      {grid.flatMap((row, y) =>
        row.map((c, x) => c && <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={c} />),
      )}
    </svg>
  )
}

/* ───────────────────────── 공통 조각 ───────────────────────── */

function ExampleBadge({ label = '예시' }: { label?: string }) {
  return (
    <span className="inline-flex items-center rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
      {label}
    </span>
  )
}

function Sheet({
  children,
  onBackdrop,
  label,
}: {
  children: React.ReactNode
  onBackdrop?: () => void
  label: string
}) {
  return (
    <div className="absolute inset-0 z-40 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-background/80" onClick={onBackdrop} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="relative flex max-h-[92%] w-full flex-col overflow-y-auto rounded-t-2xl border border-border bg-card p-5 sm:w-[92%] sm:max-w-[430px] sm:rounded-2xl"
      >
        {children}
      </div>
    </div>
  )
}

function PrimaryButton({
  children,
  disabled,
  onClick,
  className = '',
}: {
  children: React.ReactNode
  disabled?: boolean
  onClick?: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-35 ${className}`}
    >
      {children}
    </button>
  )
}

function GhostButton({
  children,
  onClick,
  className = '',
}: {
  children: React.ReactNode
  onClick?: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-11 rounded-xl border border-border bg-secondary px-4 text-sm font-medium text-foreground ${className}`}
    >
      {children}
    </button>
  )
}

function ConfirmDialog({
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-background/80" onClick={onCancel} aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={message}
        className="relative flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-border bg-card p-5"
      >
        <p className="text-pretty text-base leading-relaxed">{message}</p>
        <div className="flex gap-2">
          <GhostButton onClick={onCancel} className="flex-1">
            취소
          </GhostButton>
          <PrimaryButton onClick={onConfirm} className="flex-1">
            {confirmLabel}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}

function fmtDuration(h: number) {
  if (h < 24) return `${Math.max(1, Math.ceil(h))}시간`
  return `${Math.ceil(h / 24)}일`
}

function buriedLabel(ms: number) {
  const days = Math.floor(ms / DAY)
  if (ms < HOUR) return '방금 묻음'
  if (days < 1) return `${Math.floor(ms / HOUR)}시간 전에 묻음`
  if (days === 1) return '어제 묻음'
  if (days < 30) return `${days}일 전에 묻음`
  if (days < 365) return `${Math.floor(days / 30)}달 전에 묻음`
  return `${Math.floor(days / 365)}년 전에 묻음`
}

/* ───────────────────────── 묻기 창 ───────────────────────── */

/** 쓰다 만 글. 창을 닫아도 남지만, 가리기 전의 원문이라 저장하지는 않는다 */
type Draft = { text: string; mode: 'anon' | 'nick'; nick: string; level: number | null }
const EMPTY_DRAFT: Draft = { text: '', mode: 'anon', nick: '', level: null }

const newSeed = () => Math.floor(Math.random() * 2 ** 31)

function BuryModal({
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
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const { text, mode, nick, level } = draft
  const [loading, setLoading] = useState(false)
  const [masked, setMasked] = useState('')
  const [mineral, setMineral] = useState<Mineral | null>(null)
  const [failed, setFailed] = useState(false)
  /** 마지막으로 광물로 바꾼 글. 「뒤로」 갔다가 고치지 않고 오면 다시 보내지 않는다 */
  const [converted, setConverted] = useState<string | null>(null)

  const next = async () => {
    if (text === converted) {
      setStep(2)
      return
    }
    setLoading(true)
    const r = await convertText(text)
    if (r.ok) setMineral({ ...r.mineral, palette: r.mineral.palette as Palette, seed: newSeed() })
    else {
      // 광물만 샘플로 하고, 글은 쓴 그대로 둔다
      const { name, desc, palette } = SAMPLE_MINERALS[Math.floor(Math.random() * SAMPLE_MINERALS.length)]
      setMineral({ name, desc, palette: [...palette] as Palette, seed: newSeed() })
    }
    setMasked(r.ok ? r.text : text)
    setFailed(!r.ok)
    setConverted(text)
    setLoading(false)
    setStep(2)
  }

  const bury = () => {
    if (!mineral || level === null) return
    onBury({ text: masked, author: mode === 'nick' && nick.trim() ? nick.trim() : '익명', level, mineral })
    setStep(3)
  }

  return (
    <Sheet label="묻기 창">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-pixel text-lg text-foreground">묻기</h2>
        {step !== 3 && (
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary"
          >
            <X className="size-5" />
          </button>
        )}
      </div>

      {step === 1 && (
        <div className="flex flex-col gap-4">
          {question && (
            <p className="rounded-lg bg-secondary px-3 py-2 text-sm font-medium text-foreground">
              <span className="text-muted-foreground">질문 · </span>
              {question}
            </p>
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor="bury-text" className="sr-only">
              묻을 글
            </label>
            <textarea
              id="bury-text"
              value={text}
              maxLength={500}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              disabled={loading}
              placeholder="창피했던 일을 적어 주세요"
              rows={5}
              className="w-full resize-none rounded-xl border border-input bg-background p-3 text-base leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:outline-2 focus:outline-ring"
            />
            <span className="self-end text-xs text-muted-foreground">{text.length}/500</span>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">이름</legend>
            <div className="flex gap-2">
              {(
                [
                  ['anon', '익명'],
                  ['nick', '닉네임'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={mode === v}
                  onClick={() => setDraft({ ...draft, mode: v })}
                  className={`h-10 flex-1 rounded-lg border text-sm ${
                    mode === v ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {mode === 'nick' && (
              <>
                <label htmlFor="bury-nick" className="sr-only">
                  닉네임
                </label>
                <input
                  id="bury-nick"
                  value={nick}
                  maxLength={10}
                  onChange={(e) => setDraft({ ...draft, nick: e.target.value })}
                  placeholder="10자까지, 비워 두면 익명"
                  className="h-10 rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground/60 focus:outline-2 focus:outline-ring"
                />
              </>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">수치 단계</legend>
            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={level === n}
                  onClick={() => setDraft({ ...draft, level: n })}
                  className={`h-10 rounded-lg border font-pixel text-sm ${
                    level === n ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="min-h-5 text-sm text-primary">
              {level !== null && `${level}단계, ${HARDEN_LABEL[level - 1]} 뒤부터 캘 수 있어요`}
            </p>
          </fieldset>

          <p className="rounded-lg bg-secondary p-3 text-xs leading-relaxed text-muted-foreground">
            지금은 체험판이라 글이 이 브라우저에만 저장돼요. 이름을 가리고 광물로 바꾸려고 글을 Google Gemini 무료판으로
            보내요. 구글이 서비스 개선에 쓰거나 사람이 볼 수 있으니 실명과 개인정보는 빼고 적어 주세요. 만 18세 이상만 쓸
            수 있어요.
          </p>

          <PrimaryButton disabled={!text.trim() || level === null || loading} onClick={next} className="w-full">
            {loading ? '광물로 바꾸는 중…' : '다음'}
          </PrimaryButton>
        </div>
      )}

      {step === 2 && mineral && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-4 rounded-xl bg-background p-4">
            <PixelMineral mineral={mineral} size={72} />
            <div className="flex flex-col gap-1">
              <h3 className="font-pixel text-base text-primary">{mineral.name}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{mineral.desc}</p>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="bury-masked" className="text-sm font-medium">
              {failed ? '내가 쓴 글' : '이름을 가린 글'}
            </label>
            <textarea
              id="bury-masked"
              value={masked}
              maxLength={500}
              onChange={(e) => setMasked(e.target.value)}
              rows={5}
              className="w-full resize-none rounded-xl border border-input bg-background p-3 text-base leading-relaxed text-foreground focus:outline-2 focus:outline-ring"
            />
            <p className={`text-xs ${failed ? 'font-bold text-primary' : 'text-muted-foreground'}`} role="status">
              {failed ? '이름을 자동으로 못 가렸어요. 직접 확인해 주세요' : '가려지지 않은 이름이 있으면 고쳐 주세요'}
            </p>
          </div>
          <div className="flex gap-2">
            <GhostButton onClick={() => setStep(1)} className="flex-1">
              뒤로
            </GhostButton>
            <PrimaryButton disabled={!masked.trim()} onClick={bury} className="flex-1">
              묻기
            </PrimaryButton>
          </div>
        </div>
      )}

      {step === 3 && mineral && <BuryScene mineral={mineral} onDone={onClose} />}
    </Sheet>
  )
}

function BuryScene({ mineral, onDone }: { mineral: Mineral; onDone: () => void }) {
  const [phase, setPhase] = useState(0)
  const doneRef = useRef(onDone)
  useEffect(() => {
    doneRef.current = onDone
  }, [onDone])
  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 700),
      setTimeout(() => setPhase(2), 1500),
      setTimeout(() => setPhase(3), 2300),
      setTimeout(() => setPhase(4), 3000),
      setTimeout(() => doneRef.current(), 5200),
    ]
    return () => timers.forEach(clearTimeout)
  }, [])

  const SW = 48
  const SH = 30
  const top = 14
  const hole = { x: 24, y: top, w: 7, h: 8 }
  const cells = useMemo(() => {
    const out: { x: number; y: number; c: string }[] = []
    for (let y = 0; y < SH; y++)
      for (let x = 0; x < SW; x++) {
        let c: RGB
        if (y < top) c = mix(SKY_TOP, SKY_LOW, y / top)
        else if (y < top + 1) c = hex('#6aa84f')
        else {
          const t = (y - top) / (SH - top)
          c = shade(mix(SOIL_LIGHT, SOIL_MID, t), (hash(x, y, 5) - 0.5) * 0.16)
        }
        out.push({ x, y, c: `rgb(${c.map(Math.round).join(',')})` })
      }
    return out
  }, [])

  const inHole = (x: number, y: number) => x >= hole.x && x < hole.x + hole.w && y >= hole.y && y < hole.y + hole.h
  const holeCells = cells.filter((c) => inHole(c.x, c.y))

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="w-full overflow-hidden rounded-xl">
        <svg
          viewBox={`0 0 ${SW} ${SH}`}
          shapeRendering="crispEdges"
          className="block w-full"
          role="img"
          aria-label="내 두더지가 땅을 파고, 광물을 넣고, 흙을 덮는 장면"
        >
          {cells.map((c) => (
            <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={1} height={1} fill={c.c} />
          ))}
          {phase >= 1 &&
            phase < 3 &&
            holeCells.map((c) => (
              <rect key={`h-${c.x}-${c.y}`} x={c.x} y={c.y} width={1} height={1} fill="#100b0a" />
            ))}
          {phase === 1 &&
            [0, 1, 2, 3, 4].map((i) => (
              <rect
                key={`p-${i}`}
                x={hole.x + 1 + i}
                y={top - 2 - (i % 3)}
                width={1}
                height={1}
                fill={i % 2 ? '#c49a6c' : '#8a5a3a'}
              />
            ))}
          {phase === 2 && (
            <svg x={hole.x + 0.5} y={hole.y + 2} width={6} height={6} viewBox="0 0 6 6">
              {drawMineral(mineral.palette, mineral.seed, 6).flatMap((row, y) =>
                row.map((c, x) => c && <rect key={`g-${x}-${y}`} x={x} y={y} width={1} height={1} fill={c} />),
              )}
            </svg>
          )}
          {phase >= 3 &&
            holeCells.map((c) => (
              <rect
                key={`f-${c.x}-${c.y}`}
                x={c.x}
                y={c.y}
                width={1}
                height={1}
                fill={hash(c.x, c.y, 8) < 0.35 ? '#d8b58c' : '#c9a57b'}
              />
            ))}
          <g transform={`translate(${hole.x - 9} ${top - 5})`}>
            {/* 애니메이션의 transform이 자리를 덮어쓰지 않게 안쪽에만 건다 */}
            <g style={{ animation: phase < 4 ? 'burygo-dig 300ms steps(2) infinite' : undefined }}>
            {Array.from({ length: 17 * 17 }, (_, i) => {
              const x = (i % 17) - 8
              const y = Math.floor(i / 17) - 8
              const c = moleAt(x, y, 0, 0)
              return c && <rect key={i} x={x} y={y} width={1} height={1} fill={c} />
            })}
            </g>
          </g>
        </svg>
      </div>
      <p className="min-h-6 text-center text-base font-medium text-foreground" aria-live="polite">
        {phase >= 4 ? '묻었어요. 어디 있는지는 이제 아무도 몰라요' : phase >= 3 ? '흙을 덮는 중…' : phase >= 2 ? '광물을 넣는 중…' : '땅을 파는 중…'}
      </p>
    </div>
  )
}

/* ───────────────────────── 캐기 결과 창 ───────────────────────── */

function PostResult({
  post,
  now,
  onReply,
  onClose,
}: {
  post: Post
  now: number
  onReply: (text: string) => void
  onClose: () => void
}) {
  const [reply, setReply] = useState('')
  return (
    <Sheet label="캐기 결과 창">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-2 pt-2">
          <PixelMineral mineral={post.mineral} size={96} />
          <div className="flex items-center gap-2">
            <h2 className="font-pixel text-lg text-primary">{post.mineral.name}</h2>
            {post.example && <ExampleBadge />}
            {post.mine && <ExampleBadge label="내가 묻은 글" />}
          </div>
        </div>
        <p className="text-pretty rounded-xl bg-background p-4 text-base leading-relaxed text-foreground">{post.text}</p>
        <p className="text-sm text-muted-foreground">
          {post.author} · {post.level}단계 · {buriedLabel(now - post.buriedAt)}
        </p>
        {post.replies.length > 0 && (
          <ul className="flex flex-col gap-2">
            {post.replies.map((r) => (
              <li key={r.id} className="flex items-start gap-2 rounded-lg bg-secondary px-3 py-2 text-sm leading-relaxed">
                <span className="flex-1">{r.text}</span>
                <ExampleBadge label={r.from === 'example' ? '예시' : '나'} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="result-reply" className="sr-only">
            답장
          </label>
          <textarea
            id="result-reply"
            value={reply}
            maxLength={200}
            onChange={(e) => setReply(e.target.value)}
            placeholder="한마디 남겨 주세요"
            rows={3}
            className="w-full resize-none rounded-xl border border-input bg-background p-3 text-base leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:outline-2 focus:outline-ring"
          />
          <span className="self-end text-xs text-muted-foreground">{reply.length}/200</span>
        </div>
        <div className="flex gap-2">
          <GhostButton onClick={onClose} className="flex-1">
            닫기
          </GhostButton>
          <PrimaryButton
            disabled={!reply.trim()}
            onClick={() => {
              onReply(reply.trim())
              setReply('')
            }}
            className="flex-1"
          >
            답장하기
          </PrimaryButton>
        </div>
      </div>
    </Sheet>
  )
}

function StoneResult({ question, onAsk, onClose }: { question: string; onAsk: () => void; onClose: () => void }) {
  const cells = useMemo(() => stoneGrid(), [])
  return (
    <Sheet label="캐기 결과 창">
      <div className="flex flex-col gap-5">
        <h2 className="font-pixel text-center text-lg text-foreground">질문 돌</h2>
        <div className="relative mx-auto w-full max-w-72">
          <svg viewBox="0 0 22 14" shapeRendering="crispEdges" className="block w-full" aria-hidden="true">
            {cells.map((c) => (
              <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={1} height={1} fill={STONE[c.v]} />
            ))}
          </svg>
          <p className="absolute inset-0 flex items-center justify-center px-10 text-center text-base font-bold leading-snug text-[#15131a] text-balance">
            {question}
          </p>
        </div>
        <div className="flex gap-2">
          <GhostButton onClick={onClose} className="flex-1">
            닫기
          </GhostButton>
          <PrimaryButton onClick={onAsk} className="flex-1">
            이 질문으로 묻기
          </PrimaryButton>
        </div>
      </div>
    </Sheet>
  )
}

/* ───────────────────────── 위쪽 버튼 ───────────────────────── */

const ORE_ICON = ['....oooo....', '..oohhmmoo..', '.ohhhmmmmdo.', 'ohhwhmmmmddo', 'ohwhhmmmdddo', 'ohhhmmmmdddo', '.ommmmmdddo.', '.odmmmddddo.', '..odddddoo..', '...ooooo....']
const MOUND_ICON = ['.....ww.....', '....wppw....', '....wppw....', '.....ww.....', '.....ll.....', '...llllll...', '..lllmmlll..', '.llmmlllmml.', 'lmmlllmmlllm', 'gggggggggggg']
const ICON_COLOR: Record<string, string> = {
  o: '#1d3a4a', h: '#c3ecf4', w: '#ffffff', m: '#7cc4d8', d: '#3f7f9a',
}
const MOUND_COLOR: Record<string, string> = {
  w: '#f7cf6e', p: '#f2c14e', l: '#c49a6c', m: '#8a5a3a', g: '#6aa84f',
}

function PixelIcon({ rows, colors }: { rows: string[]; colors: Record<string, string> }) {
  return (
    <svg width={26} height={22} viewBox="0 0 12 10" shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) =>
        [...row].map((ch, x) => colors[ch] && <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={colors[ch]} />),
      )}
    </svg>
  )
}

/** 누르면 그 화면으로 가고, 켜져 있을 때 다시 누르면 땅으로 돌아온다 */
function ViewButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={active ? '땅으로 돌아가기' : label}
      title={active ? '땅으로 돌아가기' : label}
      onClick={onClick}
      className={`flex size-11 items-center justify-center rounded-xl border ${
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card/85 text-foreground'
      }`}
    >
      {active ? <X className="size-5" /> : children}
    </button>
  )
}

/* ───────────────────────── 캐진 글 화면 ───────────────────────── */

/** 화면이 넓으면 카드를 여러 줄로 놓는다 */
const CARD_GRID = 'grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'

function DugView({
  posts,
  now,
  onReply,
  onReport,
}: {
  posts: Post[]
  now: number
  onReply: (id: string, text: string) => void
  onReport: (id: string) => void
}) {
  const [mineOnly, setMineOnly] = useState(false)
  const shown = mineOnly ? posts.filter((p) => p.mine) : posts
  return (
    <>
      <div className="size-full overflow-y-auto px-4 pb-24 pt-16">
        <h1 className="sr-only">캐진 글</h1>
        {shown.length === 0 ? (
          <p className="py-16 text-center text-sm leading-relaxed text-muted-foreground">
            {mineOnly ? '아직 캐진 내 글이 없어요' : '아직 캐진 글이 없어요. 땅을 파 보세요'}
          </p>
        ) : (
          <ul className={CARD_GRID}>
            {shown.map((p) => (
              <DugCard key={p.id} post={p} now={now} onReply={(t) => onReply(p.id, t)} onReport={() => onReport(p.id)} />
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        aria-pressed={mineOnly}
        aria-label="내 글만 보기"
        onClick={() => setMineOnly((v) => !v)}
        className={`absolute bottom-5 right-5 h-12 rounded-full border px-5 font-pixel text-base shadow-lg ${
          mineOnly ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground'
        }`}
      >
        my
      </button>
    </>
  )
}

function DugCard({
  post,
  now,
  onReply,
  onReport,
}: {
  post: Post
  now: number
  onReply: (t: string) => void
  onReport: () => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <PixelMineral mineral={post.mineral} size={44} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2">
            <h2 className="font-pixel text-sm text-primary">{post.mineral.name}</h2>
            {post.example && <ExampleBadge />}
          </div>
          <span className="text-xs text-muted-foreground">
            {post.level}단계 · {buriedLabel(now - post.buriedAt)}
          </span>
        </div>
      </div>
      <p className="text-pretty text-base leading-relaxed">{post.text}</p>
      <div className="flex flex-col gap-1.5 border-t border-border pt-3">
        {post.replies.length === 0 ? (
          <p className="text-sm text-muted-foreground">아직 답장이 없어요</p>
        ) : (
          post.replies.map((r) => (
            <p key={r.id} className="flex items-start gap-2 text-sm leading-relaxed">
              <span aria-hidden="true" className="text-muted-foreground">
                ↳
              </span>
              <span className="flex-1">{r.text}</span>
              <ExampleBadge label={r.from === 'example' ? '예시' : '나'} />
            </p>
          ))
        )}
      </div>
      {open && (
        <div className="flex gap-2">
          <label htmlFor={`reply-${post.id}`} className="sr-only">
            답장
          </label>
          <input
            id={`reply-${post.id}`}
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
            placeholder="한마디 남겨 주세요"
            className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground/60 focus:outline-2 focus:outline-ring"
          />
          <PrimaryButton
            disabled={!text.trim()}
            onClick={() => {
              onReply(text.trim())
              setText('')
              setOpen(false)
            }}
            className="h-10"
          >
            답장하기
          </PrimaryButton>
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="h-9 rounded-lg bg-secondary px-4 text-sm font-medium"
        >
          답장
        </button>
        <button type="button" onClick={onReport} className="h-9 rounded-lg px-3 text-sm text-muted-foreground">
          신고
        </button>
      </div>
    </li>
  )
}

/* ───────────────────────── 내가 묻은 글 화면 ───────────────────────── */

function MineView({
  posts,
  now,
  expanded,
  setExpanded,
  onBury,
}: {
  posts: Post[]
  now: number
  expanded: string | null
  setExpanded: (id: string | null) => void
  onBury: () => void
}) {
  const statusLabel = (p: Post) => {
    const status = statusOf(p, now)
    if (status.kind === 'hardening') return `굳는 중, ${fmtDuration(status.remainingMs / HOUR)} 남음`
    return { hardened: '다 굳음', dug: '캐짐', replied: '답장 옴' }[status.kind]
  }
  return (
    <div className="size-full overflow-y-auto px-4 pb-6 pt-16">
      <h1 className="pb-4 font-pixel text-xl text-foreground">내가 묻은 글</h1>
      {posts.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-16">
          <p className="text-sm text-muted-foreground">아직 묻은 글이 없어요</p>
          <PrimaryButton onClick={onBury} className="px-8">
            묻기
          </PrimaryButton>
        </div>
      ) : (
        <ul className={CARD_GRID}>
          {posts.map((p) => {
            const openable = p.dugAt !== null
            const isOpen = openable && expanded === p.id
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={!openable}
                  aria-expanded={openable ? isOpen : undefined}
                  onClick={() => setExpanded(isOpen ? null : p.id)}
                  className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-left disabled:cursor-default"
                >
                  <div className="flex items-center gap-3">
                    <PixelMineral mineral={p.mineral} size={44} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <h2 className="font-pixel text-sm text-primary">{p.mineral.name}</h2>
                      <span className="text-xs text-muted-foreground">
                        {p.level}단계 · 위치 나도 모름
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium ${
                        openable ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'
                      }`}
                    >
                      {statusLabel(p)}
                    </span>
                  </div>
                  <p className="text-pretty text-base leading-relaxed text-foreground">{p.text}</p>
                  {isOpen && (
                    <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                      {p.replies.length === 0 ? (
                        <p className="text-sm text-muted-foreground">아직 답장이 없어요</p>
                      ) : (
                        p.replies.map((r) => (
                          <p key={r.id} className="flex items-start gap-2 text-sm leading-relaxed">
                            <span aria-hidden="true" className="text-muted-foreground">
                              ↳
                            </span>
                            <span className="flex-1">{r.text}</span>
                            <ExampleBadge label={r.from === 'example' ? '예시' : '나'} />
                          </p>
                        ))
                      )}
                    </div>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/* ───────────────────────── 알림 창 ───────────────────────── */

function NotiModal({ notis, onPick, onClose }: { notis: Noti[]; onPick: (n: Noti) => void; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-40">
      <div className="absolute inset-0 bg-background/70" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="알림 창"
        className="absolute right-3 top-14 w-[86%] max-w-80 rounded-2xl border border-border bg-card p-2"
      >
        <h2 className="px-3 py-2 font-pixel text-sm text-foreground">알림</h2>
        {notis.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">아직 알림이 없어요</p>
        ) : (
          <ul className="flex max-h-80 flex-col overflow-y-auto">
            {notis.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onPick(n)}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm hover:bg-secondary ${
                    n.read ? 'font-normal text-muted-foreground' : 'font-bold text-foreground'
                  }`}
                >
                  {!n.read && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="안 읽음" />}
                  <span className="flex-1">{n.kind === 'dug' ? '누군가 내 글을 캤어요' : '내 글에 답장이 달렸어요'}</span>
                  {n.example && <ExampleBadge />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/* ───────────────────────── 페이지 ───────────────────────── */

let uid = 0
const newId = (p: string) => `${p}-${Date.now()}-${uid++}`

export default function Page() {
  const [saved, setSaved] = useState<SaveData | null>(null)
  // 저장된 내용은 브라우저에만 있어서, 화면이 뜬 뒤에 읽는다
  useEffect(() => setSaved(loadGame() ?? createSave(Date.now())), [])
  return saved ? <Game saved={saved} /> : <div className="min-h-dvh bg-background" />
}

function Game({ saved }: { saved: SaveData }) {
  const [tab, setTab] = useState<Tab>('ground')
  const [game, setGame] = useState(saved)
  // 게임 루프는 화면이 다시 그려지기를 기다리지 않고 여기서 최신 값을 읽는다
  const live = useRef(game)
  const update = useCallback((patch: Partial<SaveData>) => {
    live.current = { ...live.current, ...patch }
    setGame(live.current)
  }, [])
  const clock = useCallback(() => currentTime(live.current.skippedMs), [])

  const [now, setNow] = useState(() => currentTime(saved.skippedMs))
  const [world, setWorld] = useState(createWorld)
  const [guide, setGuide] = useState(GUIDE_INIT)
  const [bury, setBury] = useState<{ question?: string } | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [result, setResult] = useState<{ type: 'post'; id: string } | { type: 'stone'; q: string } | null>(null)
  const [notiOpen, setNotiOpen] = useState(false)
  const [confirm, setConfirm] = useState<{ message: string; label: string; onConfirm: () => void } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const { posts, notis, hiddenIds } = game
  const mine = posts.filter((p) => p.mine)
  const dug = posts
    .filter((p) => p.dugAt !== null && !hiddenIds.includes(p.id))
    .sort((a, b) => (b.dugAt ?? 0) - (a.dugAt ?? 0))
  const unread = notis.filter((n) => !n.read).length
  const anyModal = !!bury || !!result || notiOpen || !!confirm

  const closeResult = () => {
    setResult(null)
  }

  // 1초마다, 그리고 화면을 떠날 때 저장한다
  useEffect(() => {
    let last: SaveData | null = null
    const save = () => {
      if (live.current !== last && saveGame(live.current)) last = live.current
    }
    save()
    const timer = setInterval(save, 1000)
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      save()
      clearInterval(timer)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', save)
    }
  }, [])

  // 시간이 흐른 만큼 글과 알림을 한꺼번에 바꾼다
  const moveClock = useCallback(
    (skippedMs: number) => {
      const from = clock()
      const to = currentTime(skippedMs)
      const { posts, notis } = live.current
      const next = advance(posts, from, to, EXAMPLE_REPLIES)
      update({
        skippedMs,
        ...(next.notis.length > 0 && { posts: next.posts, notis: [...next.notis.reverse(), ...notis] }),
      })
      // 시간을 감으면 지나간 자국도 그만큼 오래된 것이 된다
      if (to - from >= HOUR) settleAll(world.ground)
      setNow(to)
    },
    [clock, update, world],
  )
  // 사이트를 닫아 둔 사이의 일을 먼저 처리하고, 10초마다 다시 본다
  useEffect(() => {
    moveClock(live.current.skippedMs)
    const timer = setInterval(() => moveClock(live.current.skippedMs), 10_000)
    return () => clearInterval(timer)
  }, [moveClock])

  /** 내가 흙을 한 삽 팔 때마다 부른다 */
  const onShovel = useCallback(
    (removed: Cell[], isOpen: IsOpen) => {
      const { posts, digLog } = live.current
      const at = clock()
      const r = resolveShovel({
        posts,
        log: digLog,
        isOpen,
        removed,
        now: at,
        rand: Math.random,
      })
      const moved = r.posts.some((p, i) => p !== posts[i])
      update({ digLog: r.log, ...(moved && { posts: r.posts }) })
      setGuide('')
      if (!r.found) return null
      const next =
        r.found.kind === 'post'
          ? { type: 'post' as const, id: r.found.post.id }
          : { type: 'stone' as const, q: STONE_QUESTIONS[Math.floor(Math.random() * STONE_QUESTIONS.length)] }
      setTimeout(() => {
        setNow(clock())
        setResult(next)
      }, REVEAL_MS)
      return r.found.kind === 'post' ? r.found.post.mineral : { palette: STONE, seed: 7 }
    },
    [clock, update],
  )

  const reset = () =>
    setConfirm({
      message: '정말 지울까요? 묻은 글과 캐진 글이 모두 지워지고 새 땅으로 바뀌어요.',
      label: '지우기',
      onConfirm: () => {
        clearGame()
        const at = Date.now()
        update(createSave(at))
        setNow(at)
        setWorld(createWorld())
        setGuide(GUIDE_INIT)
        setDraft(EMPTY_DRAFT)
        setExpanded(null)
        setConfirm(null)
      },
    })

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2600)
  }

  const addDugReply = (id: string, text: string) =>
    update({
      posts: live.current.posts.map((p) =>
        p.id === id ? { ...p, replies: [...p.replies, { id: newId('r'), text, at: clock(), from: 'me' }] } : p,
      ),
    })

  const resultPost = result?.type === 'post' ? dug.find((p) => p.id === result.id) : undefined

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-background">
        <header
          className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex h-14 items-center justify-between px-3 *:pointer-events-auto ${
            tab === 'ground' ? '' : 'bg-background'
          }`}
        >
          <span className="px-1 font-pixel text-xl tracking-wide text-primary">BuryGo</span>
          <div className="flex items-center gap-2">
            <ViewButton label="내가 묻은 글" active={tab === 'mine'} onClick={() => setTab(tab === 'mine' ? 'ground' : 'mine')}>
              <PixelIcon rows={MOUND_ICON} colors={MOUND_COLOR} />
            </ViewButton>
            <ViewButton label="캐진 글" active={tab === 'dug'} onClick={() => setTab(tab === 'dug' ? 'ground' : 'dug')}>
              <PixelIcon rows={ORE_ICON} colors={ICON_COLOR} />
            </ViewButton>
            <button
              type="button"
              onClick={() => setNotiOpen(true)}
              aria-label={unread ? `알림, 안 읽은 알림 ${unread}개` : '알림'}
              className="relative flex size-11 items-center justify-center rounded-xl border border-border bg-card/85 text-foreground"
            >
              <Bell className="size-5" />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground">
                  {unread}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="absolute inset-0">
          {tab === 'ground' && (
            <GroundView
              world={world}
              live={live}
              clock={clock}
              onShovel={onShovel}
              paused={anyModal}
              guide={guide}
              onBury={() => setBury({})}
              onTime={(h) => moveClock(live.current.skippedMs + h * HOUR)}
              onReset={reset}
            />
          )}
          {tab === 'dug' && (
            <DugView
              posts={dug}
              now={now}
              onReply={addDugReply}
              onReport={(id) =>
                setConfirm({
                  message: '정말 신고할까요?',
                  label: '신고',
                  onConfirm: () => {
                    update({ hiddenIds: [...live.current.hiddenIds, id] })
                    setConfirm(null)
                    showToast('체험판에서는 내 화면에서만 숨겨져요')
                  },
                })
              }
            />
          )}
          {tab === 'mine' && (
            <MineView posts={mine} now={now} expanded={expanded} setExpanded={setExpanded} onBury={() => setBury({})} />
          )}
        </main>

        {bury && (
          <BuryModal
            question={bury.question}
            draft={draft}
            setDraft={setDraft}
            onClose={() => {
              setBury(null)
            }}
            onBury={(p) => {
              const at = clock()
              const post: Post = {
                id: newId('m'),
                ...p,
                buriedAt: at,
                hardenAt: at + hardenMs(p.level),
                x: pickBuryX(live.current.posts, at, Math.random),
                dugAt: null,
                replies: [],
                example: false,
                mine: true,
              }
              update({ posts: [post, ...live.current.posts] })
              setDraft(EMPTY_DRAFT)
              setNow(at)
              setTab('ground')
            }}
          />
        )}

        {resultPost && <PostResult post={resultPost} now={now} onReply={(t) => addDugReply(resultPost.id, t)} onClose={closeResult} />}
        {result?.type === 'stone' && (
          <StoneResult
            question={result.q}
            onClose={closeResult}
            onAsk={() => {
              const q = result.q
              closeResult()
              setBury({ question: q })
            }}
          />
        )}

        {notiOpen && (
          <NotiModal
            notis={notis}
            onClose={() => setNotiOpen(false)}
            onPick={(n) => {
              update({ notis: notis.map((x) => (x.id === n.id ? { ...x, read: true } : x)) })
              setNotiOpen(false)
              setTab('mine')
              setExpanded(n.postId)
            }}
          />
        )}

        {confirm && (
          <ConfirmDialog
            message={confirm.message}
            confirmLabel={confirm.label}
            onConfirm={confirm.onConfirm}
            onCancel={() => setConfirm(null)}
          />
        )}

        {toast && (
          <div
            role="status"
            className="absolute bottom-20 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-4 py-2 text-sm text-background"
          >
            {toast}
          </div>
        )}
    </div>
  )
}
