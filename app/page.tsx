'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BuryBubble, EMPTY_DRAFT, PostBubble, StoneBubble, type Draft } from '@/components/bubbles'
import { GroundView, createWorld, type Near } from '@/components/ground-view'
import { GuestbookView, type GuestDraft } from '@/components/guestbook-view'
import { BellIcon, CloseIcon } from '@/components/icons'
import { PixelIcon } from '@/components/pixel-icon'
import { ExampleBadge, FIELD, LevelBars, PixelMineral, buriedLabel } from '@/components/post-parts'
import { settleAll, type Cell } from '@/lib/game/ground'
import { advance, statusOf } from '@/lib/game/timeline'
import { hardenMs, resolveShovel, SIZE, type IsOpen } from '@/lib/game/treasure'
import { EXAMPLE_REPLIES, STONE_QUESTIONS } from '@/lib/content/texts'
import { createSave } from '@/lib/start'
import { HOUR, clearGame, currentTime, loadGame, saveGame, type Noti, type Post, type SaveData } from '@/lib/storage'

/* ───────────────────────── 기본 데이터 ───────────────────────── */

/** 오른쪽 버튼으로 여는 것. 땅은 늘 뒤에 있다 */
type Panel = 'mine' | 'dug' | 'noti' | 'guest'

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
      className={`lantern h-11 shrink-0 px-4 font-pixel text-sm font-bold disabled:cursor-not-allowed ${className}`}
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
      className={`pixel font-pixel [--fill:var(--secondary)] h-11 px-4 text-sm text-foreground ${className}`}
    >
      {children}
    </button>
  )
}

function ConfirmDialog({
  message,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  message: string
  confirmLabel: string
  /** 되돌릴 수 없는 일이면 알림 색으로 보인다 */
  danger?: boolean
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
        className="floating relative flex w-full max-w-sm flex-col gap-4 p-4"
      >
        <p className="text-pretty text-base">{message}</p>
        <div className="flex gap-2">
          <GhostButton onClick={onCancel} className="flex-1">
            취소
          </GhostButton>
          {danger ? (
            <button
              type="button"
              onClick={onConfirm}
              className="pixel h-11 flex-1 px-4 font-pixel [--fill:var(--destructive)] text-sm font-bold text-primary-foreground"
            >
              {confirmLabel}
            </button>
          ) : (
            <PrimaryButton onClick={onConfirm} className="flex-1">
              {confirmLabel}
            </PrimaryButton>
          )}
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
const BOOK_ICON = ['.ppp....ppp.', 'cppppccppppc', 'cpttpccpttpc', 'cppppccppppc', 'cpttpccpttpc', 'cppppccppppc', 'cpttpccpttpc', 'cppppccppppc', 'cccccccccccc', '.....cc.....']
const ICON_COLOR: Record<string, string> = {
  o: '#1d3a4a', h: '#c3ecf4', w: '#ffffff', m: '#7cc4d8', d: '#3f7f9a',
}
const MOUND_COLOR: Record<string, string> = {
  w: '#f7cf6e', p: '#f2c14e', l: '#c49a6c', m: '#8a5a3a', g: '#6aa84f',
}

const BOOK_COLOR: Record<string, string> = {
  p: '#f5ebdd', t: '#a8764c', c: '#8a5a3a',
}

/** 누르면 왼쪽에 열리고, 켜져 있을 때 다시 누르면 닫힌다 */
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
      aria-label={active ? '닫기' : label}
      aria-expanded={active}
      title={active ? '닫기' : label}
      onClick={onClick}
      className={`relative flex size-11 items-center justify-center pixel ${
        active ? 'text-primary-foreground [--fill:var(--primary)] [--line:var(--primary-shade)]' : 'text-foreground [--fill:var(--popover)] [--line:var(--border)]'
      }`}
    >
      {active ? <CloseIcon /> : children}
    </button>
  )
}

/** 버튼 줄 바로 왼쪽에 뜨는 판. 모두 같은 자리, 같은 너비다. 아래의 이동하기 패드는 가리지 않는다 */
function SidePanel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className="floating absolute right-16 top-3 z-30 flex max-h-[calc(100%-188px)] w-[min(360px,calc(100%-76px))] animate-in flex-col overflow-hidden duration-200 fade-in-0 slide-in-from-right-2"
    >
      <div className="flex h-12 shrink-0 items-center justify-between px-4">
        <h2 className="font-pixel text-lg text-foreground">{title}</h2>
        {action}
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-3">{children}</div>
    </section>
  )
}

/* ───────────────────────── 캐진 글 화면 ───────────────────────── */

const CARD_LIST = 'flex flex-col gap-2'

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
  /** 댓글 칸은 한 번에 한 글에서만 연다 */
  const [replying, setReplying] = useState<string | null>(null)
  const shown = mineOnly ? posts.filter((p) => p.mine) : posts
  return (
    <SidePanel
      title="캐진 글"
      action={
        <button
          type="button"
          aria-pressed={mineOnly}
          aria-label="내 글만 보기"
          onClick={() => setMineOnly((v) => !v)}
          className={`pixel relative h-8 px-4 font-pixel text-sm font-bold after:absolute after:-inset-1.5 ${
            mineOnly ? 'text-primary-foreground [--fill:var(--primary)]' : 'text-foreground [--fill:var(--secondary)]'
          }`}
        >
          my
        </button>
      }
    >
      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {mineOnly ? '아직 캐진 내 글이 없어요' : '아직 캐진 글이 없어요. 땅속 글에 댓글을 달면 여기에 모여요'}
        </p>
      ) : (
        <ul className={CARD_LIST}>
          {shown.map((p) => (
            <DugCard
              key={p.id}
              post={p}
              now={now}
              open={replying === p.id}
              setOpen={(open) => setReplying(open ? p.id : null)}
              onReply={(t) => onReply(p.id, t)}
              onReport={() => onReport(p.id)}
            />
          ))}
        </ul>
      )}
    </SidePanel>
  )
}

function DugCard({
  post,
  now,
  open,
  setOpen,
  onReply,
  onReport,
}: {
  post: Post
  now: number
  open: boolean
  setOpen: (open: boolean) => void
  onReply: (t: string) => void
  onReport: () => void
}) {
  const [text, setText] = useState('')
  return (
    <li className="flex flex-col gap-3 pixel [--dot:3px] [--fill:var(--card)] p-4">
      <div className="flex items-center gap-3">
        <PixelMineral mineral={post.mineral} size={44} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2">
            <h2 className="font-pixel text-sm text-foreground">{post.mineral.name}</h2>
            {post.example && <ExampleBadge />}
          </div>
          <span className="text-xs text-muted-foreground">
            <LevelBars level={post.level} /> · {buriedLabel(now - post.buriedAt)}
          </span>
        </div>
      </div>
      <p className="text-pretty text-base">{post.text}</p>
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        {post.replies.length === 0 ? (
          <p className="text-sm text-muted-foreground">아직 댓글이 없어요</p>
        ) : (
          post.replies.map((r) => (
            <p key={r.id} className="flex items-start gap-2 text-sm">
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
            className={`${FIELD} min-w-0 flex-1`}
          />
          <PrimaryButton
            disabled={!text.trim()}
            onClick={() => {
              onReply(text.trim())
              setText('')
              setOpen(false)
            }}
          >
            달기
          </PrimaryButton>
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="pixel font-pixel [--fill:var(--secondary)] h-11 px-4 text-sm"
        >
          댓글
        </button>
        <button type="button" onClick={onReport} className="h-11 px-3 font-pixel text-sm text-muted-foreground">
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
    <SidePanel title="내가 묻은 글">
      {posts.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-10">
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
                  className="flex w-full flex-col gap-3 pixel [--dot:3px] [--fill:var(--card)] p-4 text-left disabled:cursor-default"
                >
                  <div className="flex items-center gap-3">
                    <PixelMineral mineral={p.mineral} size={44} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <h2 className="font-pixel text-sm text-foreground">{p.mineral.name}</h2>
                      <span className="text-xs text-muted-foreground">
                        <LevelBars level={p.level} /> <span className="whitespace-nowrap">위치 나도 모름</span>
                      </span>
                    </div>
                    <span
                      className={`pixel shrink-0 px-2 py-1 font-pixel text-xs [--fill:var(--secondary)] ${
                        openable ? 'font-bold text-foreground' : 'font-medium text-muted-foreground'
                      }`}
                    >
                      {statusLabel(p)}
                    </span>
                  </div>
                  <p className="text-pretty text-base text-foreground">{p.text}</p>
                  {isOpen && (
                    <div className="flex flex-col gap-2 border-t border-border pt-3">
                      {p.replies.length === 0 ? (
                        <p className="text-sm text-muted-foreground">아직 댓글이 없어요</p>
                      ) : (
                        p.replies.map((r) => (
                          <p key={r.id} className="flex items-start gap-2 text-sm">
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
    </SidePanel>
  )
}

/* ───────────────────────── 알림 목록 ───────────────────────── */

function NotiList({ notis, onPick }: { notis: Noti[]; onPick: (n: Noti) => void }) {
  return (
    <SidePanel title="알림">
      {notis.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">아직 알림이 없어요</p>
      ) : (
        <ul className="flex flex-col">
          {notis.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => onPick(n)}
                className={`flex w-full items-center gap-2 min-h-11 px-3 py-2 text-left text-sm hover:bg-secondary ${
                  n.read ? 'font-normal text-muted-foreground' : 'font-bold text-foreground'
                }`}
              >
                {!n.read && <span className="size-2 shrink-0 bg-destructive" aria-label="안 읽음" />}
                <span className="flex-1">{n.kind === 'dug' ? '누군가 내 글을 캤어요' : '내 글에 댓글이 달렸어요'}</span>
                {n.example && <ExampleBadge />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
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
  const [panel, setPanel] = useState<Panel | null>(null)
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
  /** 방명록에 쓰던 글. 판을 닫아도 남는다 */
  const [guestDraft, setGuestDraft] = useState<GuestDraft>({ name: '', body: '' })
  /** 내 두더지 곁에 있어서 말풍선으로 보여줄 것 */
  const [near, setNear] = useState<Near>(null)
  const [confirm, setConfirm] = useState<{ message: string; label: string; danger?: boolean; onConfirm: () => void } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const { posts, notis, hiddenIds } = game
  const mine = posts.filter((p) => p.mine)
  // 누가 캤든 캐진 글은 모두 모은다. 남이 캔 내 글에도 여기서 댓글을 단다
  const dug = posts
    .filter((p) => p.dugAt !== null && !hiddenIds.includes(p.id))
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
      danger: true,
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
    setPanel(null)
    setBury({ question })
  }

  const onNear = useCallback(
    (next: Near) => {
      setNow(clock())
      setNear(next)
    },
    [clock],
  )
  const toggle = (p: Panel) => setPanel((now) => (now === p ? null : p))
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
        <main className="absolute inset-0">
          <GroundView
            world={world}
            live={live}
            clock={clock}
            onShovel={onShovel}
            paused={!!confirm}
            writing={!!bury}
            bubble={panel ? null : bubble}
            onNear={onNear}
            guide={panel ? '' : guide}
            onBury={() => startBury()}
            onTime={(h) => moveClock(live.current.skippedMs + h * HOUR)}
            onReset={reset}
          />
        </main>

        {panel === 'mine' && (
          <MineView posts={mine} now={now} expanded={expanded} setExpanded={setExpanded} onBury={() => startBury()} />
        )}
        {panel === 'dug' && <DugView posts={dug} now={now} onReply={addReply} onReport={report} />}
        {panel === 'noti' && (
          <NotiList
            notis={notis}
            onPick={(n) => {
              update({ notis: notis.map((x) => (x.id === n.id ? { ...x, read: true } : x)) })
              setPanel('mine')
              setExpanded(n.postId)
            }}
          />
        )}

        {panel === 'guest' && (
          <SidePanel title="방명록">
            <GuestbookView draft={guestDraft} setDraft={setGuestDraft} />
          </SidePanel>
        )}

        {/* 글을 쓰는 동안에는 말풍선이 넓게 쓰도록 비켜 준다 */}
        {!bury && (
          <nav aria-label="글과 알림" className="absolute right-3 top-3 z-30 flex flex-col gap-2">
            <ViewButton label="내가 묻은 글" active={panel === 'mine'} onClick={() => toggle('mine')}>
              <PixelIcon rows={MOUND_ICON} colors={MOUND_COLOR} dot={2.2} />
            </ViewButton>
            <ViewButton label="캐진 글" active={panel === 'dug'} onClick={() => toggle('dug')}>
              <PixelIcon rows={ORE_ICON} colors={ICON_COLOR} dot={2.2} />
            </ViewButton>
            <ViewButton
              label={unread ? `알림, 안 읽은 알림 ${unread}개` : '알림'}
              active={panel === 'noti'}
              onClick={() => toggle('noti')}
            >
              <BellIcon />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center pixel px-1 font-pixel text-xs [--fill:var(--destructive)] font-bold text-primary-foreground">
                  {unread}
                </span>
              )}
            </ViewButton>
            <ViewButton label="방명록" active={panel === 'guest'} onClick={() => toggle('guest')}>
              <PixelIcon rows={BOOK_ICON} colors={BOOK_COLOR} dot={2.2} />
            </ViewButton>
          </nav>
        )}

        {confirm && (
          <ConfirmDialog
            message={confirm.message}
            confirmLabel={confirm.label}
            danger={confirm.danger}
            onConfirm={confirm.onConfirm}
            onCancel={() => setConfirm(null)}
          />
        )}

        {toast && (
          <div
            role="status"
            className="absolute bottom-48 left-1/2 z-50 -translate-x-1/2 animate-in whitespace-nowrap pixel px-4 py-2 [--fill:var(--foreground)] duration-200 fade-in-0 text-sm text-background"
          >
            {toast}
          </div>
        )}
    </div>
  )
}
