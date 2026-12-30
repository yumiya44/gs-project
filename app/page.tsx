'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { BuryBubble, EMPTY_DRAFT, PostBubble, StoneBubble, type Draft } from '@/components/bubbles'
import { GroundView, createWorld, type Near } from '@/components/ground-view'
import { PixelIcon } from '@/components/pixel-icon'
import { ExampleBadge, LevelBars, PixelMineral, buriedLabel } from '@/components/post-parts'
import { settleAll, type Cell } from '@/lib/game/ground'
import { advance, statusOf } from '@/lib/game/timeline'
import { hardenMs, resolveShovel, SIZE, type IsOpen } from '@/lib/game/treasure'
import { EXAMPLE_REPLIES, STONE_QUESTIONS } from '@/lib/content/texts'
import { createSave } from '@/lib/start'
import { HOUR, clearGame, currentTime, loadGame, saveGame, type Noti, type Post, type SaveData } from '@/lib/storage'

/* ───────────────────────── 기본 데이터 ───────────────────────── */

type Tab = 'ground' | 'dug' | 'mine'

/** 파기 시작하면 사라진다 */
const GUIDE_INIT = '광물이 보이는 쪽으로 파 보세요\n땅속에서 멈추면 그 자리에 묻을 수 있어요'

/* ───────────────────────── 공통 조각 ───────────────────────── */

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

/* ───────────────────────── 위쪽 버튼 ───────────────────────── */

const ORE_ICON = ['....oooo....', '..oohhmmoo..', '.ohhhmmmmdo.', 'ohhwhmmmmddo', 'ohwhhmmmdddo', 'ohhhmmmmdddo', '.ommmmmdddo.', '.odmmmddddo.', '..odddddoo..', '...ooooo....']
const MOUND_ICON = ['.....ww.....', '....wppw....', '....wppw....', '.....ww.....', '.....ll.....', '...llllll...', '..lllmmlll..', '.llmmlllmml.', 'lmmlllmmlllm', 'gggggggggggg']
const ICON_COLOR: Record<string, string> = {
  o: '#1d3a4a', h: '#c3ecf4', w: '#ffffff', m: '#7cc4d8', d: '#3f7f9a',
}
const MOUND_COLOR: Record<string, string> = {
  w: '#f7cf6e', p: '#f2c14e', l: '#c49a6c', m: '#8a5a3a', g: '#6aa84f',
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

/** 넓은 화면에서도 커뮤니티 글 목록처럼 가운데 한 줄로 놓는다 */
const CARD_LIST = 'mx-auto flex w-full max-w-[600px] flex-col gap-3'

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
            {mineOnly ? '아직 댓글을 단 내 글이 없어요' : '아직 캐진 글이 없어요. 땅속 글에 댓글을 달면 여기에 모여요'}
          </p>
        ) : (
          <ul className={CARD_LIST}>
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
            <LevelBars level={post.level} /> · {buriedLabel(now - post.buriedAt)}
          </span>
        </div>
      </div>
      <p className="text-pretty text-base leading-relaxed">{post.text}</p>
      <div className="flex flex-col gap-1.5 border-t border-border pt-3">
        {post.replies.length === 0 ? (
          <p className="text-sm text-muted-foreground">아직 댓글이 없어요</p>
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
            댓글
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
            달기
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
          댓글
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
    return { hardened: '다 굳음', dug: '캐짐', replied: '댓글 옴' }[status.kind]
  }
  return (
    <div className="size-full overflow-y-auto px-4 pb-6 pt-16">
      <h1 className="mx-auto max-w-[600px] pb-4 font-pixel text-xl text-foreground">내가 묻은 글</h1>
      {posts.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-16">
          <p className="text-sm text-muted-foreground">아직 묻은 글이 없어요</p>
          <PrimaryButton onClick={onBury} className="px-8">
            묻기
          </PrimaryButton>
        </div>
      ) : (
        <ul className={CARD_LIST}>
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
                        <LevelBars level={p.level} />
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
                        <p className="text-sm text-muted-foreground">아직 댓글이 없어요</p>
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

/* ───────────────────────── 알림 목록 ───────────────────────── */

function NotiList({ notis, onPick, onClose }: { notis: Noti[]; onPick: (n: Noti) => void; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-40">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="group"
        aria-label="알림"
        className="absolute right-3 top-14 w-[86%] max-w-80 rounded-2xl border border-border bg-card p-2 shadow-xl"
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
                  <span className="flex-1">{n.kind === 'dug' ? '누군가 내 글을 캤어요' : '내 글에 댓글이 달렸어요'}</span>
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
  /** 내 두더지 곁에 있어서 말풍선으로 보여줄 것 */
  const [near, setNear] = useState<Near>(null)
  const [notiOpen, setNotiOpen] = useState(false)
  const [confirm, setConfirm] = useState<{ message: string; label: string; onConfirm: () => void } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const { posts, notis, hiddenIds } = game
  const mine = posts.filter((p) => p.mine)
  // 내가 댓글을 단 글만 모은다. 다른 사람이 댓글을 달았는지는 상관없다
  const dug = posts
    .filter((p) => p.replies.some((r) => r.from === 'me') && !hiddenIds.includes(p.id))
    .sort((a, b) => (b.dugAt ?? 0) - (a.dugAt ?? 0))
  const unread = notis.filter((n) => !n.read).length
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
    (removed: Cell[], isOpen: IsOpen): string | null => {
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
      return r.stone ? STONE_QUESTIONS[Math.floor(Math.random() * STONE_QUESTIONS.length)] : null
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
        setNear(null)
        setBury(null)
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

  /** 댓글을 달면 그 글은 땅에서 나와 캐진 글이 된다 */
  const addReply = (id: string, text: string) => {
    const at = clock()
    update({
      posts: live.current.posts.map((p) =>
        p.id === id
          ? { ...p, dugAt: p.dugAt ?? at, replies: [...p.replies, { id: newId('r'), text, at, from: 'me' as const }] }
          : p,
      ),
    })
    setNow(at)
  }

  const report = (id: string) =>
    setConfirm({
      message: '정말 신고할까요?',
      label: '신고',
      onConfirm: () => {
        update({ hiddenIds: [...live.current.hiddenIds, id] })
        setConfirm(null)
        showToast('체험판에서는 내 화면에서만 숨겨져요')
      },
    })

  const startBury = (question?: string) => {
    setTab('ground')
    setBury({ question })
  }

  const onNear = useCallback(
    (next: Near) => {
      setNow(clock())
      setNear(next)
    },
    [clock],
  )
  const nearPost = near?.type === 'post' ? posts.find((p) => p.id === near.id) : undefined

  const bubble = bury ? (
    <BuryBubble
      question={bury.question}
      draft={draft}
      setDraft={setDraft}
      onClose={() => setBury(null)}
      onBury={(p) => {
        const at = clock()
        const { x, y } = world.moles[0]
        const post: Post = {
          id: newId('m'),
          ...p,
          buriedAt: at,
          hardenAt: at + hardenMs(p.level),
          // 내 두더지가 있는 바로 그 자리에 묻는다
          x: Math.round(x - SIZE / 2),
          startY: Math.max(0, Math.round(y - SIZE / 2)),
          dugAt: null,
          replies: [],
          example: false,
          mine: true,
        }
        update({ posts: [post, ...live.current.posts] })
        world.drop = { palette: p.mineral.palette, seed: p.mineral.seed, x, y, age: 0 }
        world.stone = null
        setDraft(EMPTY_DRAFT)
        setNow(at)
        setBury(null)
        showToast('묻었어요. 이제 천천히 더 깊이 내려가요')
      }}
    />
  ) : nearPost ? (
    <PostBubble
      key={nearPost.id}
      post={nearPost}
      now={now}
      onReport={() => report(nearPost.id)}
      onReply={(text) => {
        addReply(nearPost.id, text)
        showToast('댓글을 달았어요. 캐진 글에 담아 뒀어요')
      }}
    />
  ) : near?.type === 'stone' ? (
    <StoneBubble question={near.question} onAsk={() => startBury(near.question)} />
  ) : null

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-background">
        <header
          className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex h-14 items-center justify-end px-3 *:pointer-events-auto ${
            tab === 'ground' ? '' : 'bg-background'
          }`}
        >
          <div className="flex items-center gap-2">
            <ViewButton label="내가 묻은 글" active={tab === 'mine'} onClick={() => setTab(tab === 'mine' ? 'ground' : 'mine')}>
              <PixelIcon rows={MOUND_ICON} colors={MOUND_COLOR} dot={2.2} />
            </ViewButton>
            <ViewButton label="캐진 글" active={tab === 'dug'} onClick={() => setTab(tab === 'dug' ? 'ground' : 'dug')}>
              <PixelIcon rows={ORE_ICON} colors={ICON_COLOR} dot={2.2} />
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
              paused={!!confirm}
              writing={!!bury}
              bubble={bubble}
              onNear={onNear}
              guide={guide}
              onBury={() => startBury()}
              onTime={(h) => moveClock(live.current.skippedMs + h * HOUR)}
              onReset={reset}
            />
          )}
          {tab === 'dug' && (
            <DugView
              posts={dug}
              now={now}
              onReply={addReply}
              onReport={report}
            />
          )}
          {tab === 'mine' && (
            <MineView posts={mine} now={now} expanded={expanded} setExpanded={setExpanded} onBury={() => startBury()} />
          )}
        </main>

        {notiOpen && (
          <NotiList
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
            className="absolute bottom-48 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-4 py-2 text-sm text-background"
          >
            {toast}
          </div>
        )}
    </div>
  )
}
