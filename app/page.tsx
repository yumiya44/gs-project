'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, X } from 'lucide-react'
import {
  BODY_W,
  H,
  NO_INPUT,
  TICKS_PER_SEC,
  W,
  createActor,
  createSoil,
  moveToSurface,
  step,
  type Actor,
  type Input,
  type Soil,
} from '@/lib/game/engine'
import {
  DAY,
  HOUR,
  clearGame,
  currentTime,
  loadGame,
  recordDig,
  refreshDigLog,
  saveGame,
  startOfDay,
  type Hole,
  type Mineral,
  type Noti,
  type Palette,
  type Post,
  type SaveData,
} from '@/lib/storage'

/* ───────────────────────── 기본 데이터 ───────────────────────── */

type Tab = 'ground' | 'dug' | 'mine'

const PALETTES: Record<string, Palette> = {
  crystal: ['#1d3a4a', '#3f7f9a', '#7cc4d8', '#c3ecf4', '#ffffff'],
  amber: ['#4a2a08', '#a3600f', '#e09a2a', '#f7cf6e', '#fff3c4'],
  obsidian: ['#0b0a10', '#1f1b2b', '#3a3350', '#6b628a', '#cfc8ee'],
  amethyst: ['#2c1740', '#5e3489', '#9a63c9', '#cfa6ef', '#f6ecff'],
  lapis: ['#0e1840', '#1f3a8c', '#3d64c8', '#8fb0f0', '#f3d46a'],
  jade: ['#123222', '#2c6b48', '#56a676', '#9fd8b0', '#e8fff0'],
  ruby: ['#3a0d14', '#8a1f2e', '#d0435a', '#f39aa6', '#fff0f2'],
  topaz: ['#3e2a06', '#9a6d12', '#e3b33a', '#f8e08a', '#fffbe6'],
}
const STONE: Palette = ['#1e1c22', '#4a4652', '#77727f', '#a39fac', '#d8d4df']

const HARDEN_LABEL = ['1시간', '6시간', '1일', '3일', '7일', '14일', '30일', '90일', '180일', '365일']
const HARDEN_HOURS = [1, 6, 24, 72, 168, 336, 720, 2160, 4320, 8760]

type Sample = { id: string; mineral: Mineral; text: string; level: number; daysAgo: number; reply?: string }
const SAMPLES: Sample[] = [
  {
    id: 's1',
    mineral: { name: '메아리 수정', desc: '', palette: PALETTES.crystal, seed: 11 },
    text: '수업 중에 교수님을 엄마라고 불렀다. 앞줄이 다 돌아봤다.',
    level: 4,
    daysAgo: 60,
    reply: '나도 지난주에 그랬어. 난 아빠라고 했어.',
  },
  {
    id: 's2',
    mineral: { name: '헛손질 호박석', desc: '', palette: PALETTES.amber, seed: 23 },
    text: '모르는 사람이 손을 흔들길래 반갑게 인사했다. 내 뒷사람한테 한 거였다.',
    level: 2,
    daysAgo: 5,
    reply: '그 사람도 집에 가서 네 생각 했을걸.',
  },
  {
    id: 's3',
    mineral: { name: '식은땀 흑요석', desc: '', palette: PALETTES.obsidian, seed: 37 },
    text: '친구 흉을 보는 메시지를 그 친구한테 보냈다.',
    level: 9,
    daysAgo: 240,
  },
  {
    id: 's4',
    mineral: { name: '스텝 자수정', desc: '', palette: PALETTES.amethyst, seed: 41 },
    text: '엘리베이터에 혼자인 줄 알고 춤을 췄다. 문이 열려 있었다.',
    level: 3,
    daysAgo: 150,
    reply: '본 사람은 하루 종일 기분 좋았을 거야.',
  },
  {
    id: 's5',
    mineral: { name: '유턴 청금석', desc: '', palette: PALETTES.lapis, seed: 53 },
    text: '알바 첫날 큰 소리로 퇴근 인사를 하고 창고로 들어갔다. 나올 수가 없었다.',
    level: 5,
    daysAgo: 180,
  },
  {
    id: 's6',
    mineral: { name: '미지근 옥', desc: '', palette: PALETTES.jade, seed: 67 },
    text: '카페에서 따뜻한 아이스 아메리카노를 시켰다. 직원분이 한참 생각했다.',
    level: 1,
    daysAgo: 1,
    reply: '그래서 뭐가 나왔는지가 제일 궁금해.',
  },
]

const QUESTIONS = ['최근에 이불 찬 일은?', '지금 생각해도 얼굴이 빨개지는 말실수는?', '아무도 못 봤기를 바라는 순간은?']

const AI_MINERALS: { name: string; desc: string; palette: Palette }[] = [
  { name: '홍조 루비', desc: '떠올릴 때마다 얼굴이 달아오르는 붉은 돌', palette: PALETTES.ruby },
  { name: '이불킥 황옥', desc: '밤마다 발끝이 저절로 움직이게 만드는 노란 돌', palette: PALETTES.topaz },
  { name: '말실수 석영', desc: '입보다 마음이 늦게 따라온 날 생긴 투명한 돌', palette: PALETTES.crystal },
  { name: '삐끗 자수정', desc: '한 박자 어긋난 순간이 굳어 생긴 보랏빛 돌', palette: PALETTES.amethyst },
]

const EXAMPLE_REPLIES = ['괜찮아, 다들 한 번씩 그래.', '읽다가 소리 내서 웃었어. 고마워.']

const GUIDE_INIT = '왼쪽으로 움직이고 오른쪽 버튼으로 파요. 아래로 갈수록 오래전에 묻힌 글이에요'
const GUIDE_SHINE = '뭔가 반짝여요. 조금만 더 파 보세요'
const GUIDE_EMPTY = '앞이 비었어요. 이동해서 더 파 보세요'
const GUIDE_EDGE = '단단해서 더는 못 파요. 다른 쪽으로 파 보세요'
const GUIDE_DONE = '오늘은 다 팠어요. 자정에 다시 팔 수 있어요'

/* ───────────────────────── 도트 도우미 ───────────────────────── */

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash(x: number, y: number, s: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

type RGB = [number, number, number]
function hex(h: string): RGB {
  const v = parseInt(h.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}
function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
function shade(c: RGB, f: number): RGB {
  return f >= 0 ? mix(c, [255, 255, 255], f) : mix(c, [0, 0, 0], -f)
}

function gemGrid(seed: number) {
  const N = 12
  const r = rng(seed)
  const g: number[][] = Array.from({ length: N }, () => Array(N).fill(-1))
  const top = 1 + Math.floor(r() * 2)
  const bottom = N - 1 - Math.floor(r() * 2)
  const widest = top + 1 + Math.floor(r() * (bottom - top - 2))
  const maxHalf = 3.2 + r() * 2.2
  const cx = 5.5 + (r() - 0.5)
  for (let y = top; y <= bottom; y++) {
    const t = y <= widest ? (y - top + 1) / (widest - top + 1) : (bottom - y + 1) / (bottom - widest + 1)
    const half = maxHalf * Math.pow(t, 0.7) + (r() - 0.5) * 0.8
    const shift = (r() - 0.5) * 0.6
    for (let x = 0; x < N; x++) if (Math.abs(x - (cx + shift)) <= half) g[y][x] = 2
  }
  return shadeGrid(g, cx, widest)
}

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
  const cells = useMemo(() => gemGrid(mineral.seed), [mineral.seed])
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={1} height={1} fill={mineral.palette[c.v]} />
      ))}
    </svg>
  )
}

/* 삽 든 도트 사람: 12×12, 오른쪽을 보고 있음 */
const SPRITE = [
  '....hhhh....',
  '...hhhhhh...',
  '...hsssse...',
  '...hsssss...',
  '....ssss..w.',
  '...cccccc.w.',
  '..dcccccccs.',
  '..s.cccc..w.',
  '....pppp..w.',
  '....p..p..w.',
  '...bb..bb.w.',
  '.........mmm',
]
type Outfit = { c: string; d: string }
const OUTFIT_ME: Outfit = { c: '#e2603b', d: '#a83c22' }
const OUTFIT_A: Outfit = { c: '#5b8bd6', d: '#3a5f9e' }
const OUTFIT_B: Outfit = { c: '#6fbf73', d: '#3f8a4a' }
function spriteColor(ch: string, o: Outfit) {
  const map: Record<string, string> = {
    h: '#3b2a20',
    s: '#f1c7a0',
    e: '#1a1214',
    c: o.c,
    d: o.d,
    p: '#3a3f5c',
    b: '#2a1d16',
    w: '#a8743f',
    m: '#c9ced6',
  }
  return map[ch]
}

function DotPerson({ outfit, facing = 1, size = 48 }: { outfit: Outfit; facing?: 1 | -1; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{ transform: facing === -1 ? 'scaleX(-1)' : undefined }}
    >
      {SPRITE.flatMap((row, y) =>
        row.split('').map((ch, x) =>
          ch === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={spriteColor(ch, outfit)} />,
        ),
      )}
    </svg>
  )
}

/* ───────────────────────── 땅 그리기 ───────────────────────── */

const SKY = 20
const GW = W
const GH = SKY + H
const CHARS: { x: number; outfit: Outfit; facing: 1 | -1; me: boolean }[] = [
  { x: 16, outfit: OUTFIT_A, facing: 1, me: false },
  { x: 66, outfit: OUTFIT_ME, facing: 1, me: true },
  { x: 112, outfit: OUTFIT_B, facing: -1, me: false },
]
const ME = CHARS.findIndex((c) => c.me)

/* 처음부터 있는 굴. 캐릭터 몸(8×12)보다 넓어서 들어갈 수 있다 */
type StartHole = { x: number; y: number; w: number; h: number; kind: 'open' | 'filled' }
const HOLES: StartHole[] = [
  { x: 34, y: 0, w: 10, h: 26, kind: 'open' },
  { x: 34, y: 26, w: 10, h: 24, kind: 'filled' },
  { x: 96, y: 0, w: 10, h: 40, kind: 'open' },
  { x: 74, y: 26, w: 22, h: 14, kind: 'open' },
  { x: 74, y: 40, w: 10, h: 18, kind: 'filled' },
]

const SKY_TOP = hex('#141932')
const SKY_LOW = hex('#2a3058')
const SOIL_LIGHT = hex('#c49a6c')
const SOIL_MID = hex('#8a5a3a')
const SOIL_DARK = hex('#2f1e17')
const CAVITY = hex('#100b0a')

type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string }
/** unsaved는 마지막으로 저장한 뒤에 굴을 더 팠다는 뜻이다 */
type World = { soil: Soil; actors: Actor[]; particles: Particle[]; holes: Hole[]; unsaved: boolean }

/** 저장된 굴을 파낸 땅을 만들고, 모두 땅 위에 세운다 */
function createWorld(holes: Hole[]): World {
  const soil = createSoil()
  for (const h of holes) for (const cell of h.cells) soil[cell] = 0
  const actors = CHARS.map((c) => createActor(c.x, c.facing))
  for (const a of actors) moveToSurface(soil, a)
  return { soil, actors, particles: [], holes, unsaved: false }
}

/** 처음 들어온 사람의 땅 */
function createSave(): SaveData {
  const now = Date.now()
  const posts = SAMPLES.map((p, i): Post => {
    const buriedAt = now - p.daysAgo * DAY
    const dugAt = now - (i + 1) * HOUR
    return {
      id: p.id,
      text: p.text,
      author: '익명',
      level: p.level,
      mineral: p.mineral,
      buriedAt,
      hardenAt: buriedAt + HARDEN_HOURS[p.level - 1] * HOUR,
      x: 0,
      dugAt,
      replies: p.reply ? [{ id: `${p.id}-r`, text: p.reply, at: dugAt, from: 'example' }] : [],
      example: true,
      mine: false,
    }
  })
  const holes = HOLES.filter((h) => h.kind === 'open').map((h): Hole => {
    const cells: number[] = []
    for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) cells.push(y * W + x)
    return { cells, dugAt: now - 2 * DAY }
  })
  return { posts, holes, digLog: { day: startOfDay(now), count: 0, shovels: 0 }, notis: [], hiddenIds: [], skippedMs: 0 }
}

function skyColor(x: number, y: number): RGB {
  if (y < SKY - 6 && hash(x, y, 1) < 0.012) return hex('#e8e4ff')
  if (y === SKY - 1 && hash(x, 0, 2) < 0.3) return hex('#7ab35a')
  return mix(SKY_TOP, SKY_LOW, y / SKY)
}

function soilColor(x: number, y: number): RGB {
  if (y < 2) return shade(hex(y === 0 ? '#6aa84f' : '#4f8a3c'), (hash(x, y, 3) - 0.5) * 0.15)
  const t = (y - 2) / (H - 3)
  let c = t < 0.5 ? mix(SOIL_LIGHT, SOIL_MID, t / 0.5) : mix(SOIL_MID, SOIL_DARK, (t - 0.5) / 0.5)
  c = shade(c, (hash(x, y, 5) - 0.5) * 0.16)
  if (hash(x, y, 6) < 0.03) c = shade(c, -0.25)
  const filled = HOLES.some((h) => h.kind === 'filled' && x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h)
  return filled ? shade(c, hash(x, y, 8) < 0.3 ? 0.18 : 0.08) : c
}

function paint(img: ImageData, x: number, y: number, c: RGB) {
  img.data.set([c[0], c[1], c[2], 255], (y * GW + x) * 4)
}
function paintCavity(img: ImageData, x: number, y: number) {
  paint(img, x, y + SKY, shade(CAVITY, (hash(x, y, 7) - 0.5) * 0.2))
}

function paintGround(soil: Soil) {
  const img = new ImageData(GW, GH)
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < SKY; y++) paint(img, x, y, skyColor(x, y))
    for (let y = 0; y < H; y++) {
      if (soil[y * W + x]) paint(img, x, y + SKY, soilColor(x, y))
      else paintCavity(img, x, y)
    }
  }
  return img
}

function drawActor(ctx: CanvasRenderingContext2D, a: Actor, outfit: Outfit) {
  // 그림은 12칸이고 가운데 8칸이 몸이다. 맨 아랫줄은 땅에 꽂힌 삽날이라 한 칸 내려 그린다
  SPRITE.forEach((row, py) =>
    row.split('').forEach((p, px) => {
      if (p === '.') return
      ctx.fillStyle = spriteColor(p, outfit)
      ctx.fillRect(a.x - 2 + (a.facing === 1 ? px : 11 - px), a.y + SKY + py + 1, 1, 1)
    }),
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
        className="relative flex max-h-[92%] w-full flex-col overflow-y-auto rounded-t-2xl border border-border bg-card p-5 sm:w-[92%] sm:rounded-2xl"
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
        className="relative flex w-full flex-col gap-4 rounded-2xl border border-border bg-card p-5"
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

/* ───────────────────────── 땅 화면 ───────────────────────── */

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

function GroundView({
  world,
  skippedMs,
  paused,
  guide,
  setGuide,
  onBury,
  onTime,
  onReset,
}: {
  world: World
  skippedMs: number
  paused: boolean
  guide: string
  setGuide: (g: string) => void
  onBury: () => void
  onTime: (h: number) => void
  onReset: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([])
  const input = useRef<Input>({ ...NO_INPUT })
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [scale, setScale] = useState(2)
  const [toolsOpen, setToolsOpen] = useState(false)

  const move = (x: number, y: number) => {
    input.current.x = x
    input.current.y = y
    setKnob({ x, y })
  }
  const setDig = (on: boolean) => {
    input.current.dig = on
  }

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setScale(Math.max(1, Math.min(width / GW, height / GH)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 화면을 그리면서 1/60초씩 규칙을 진행한다. 창이 떠 있으면 멈춘다
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { soil, actors } = world
    const img = paintGround(soil)

    const draw = () => {
      ctx.putImageData(img, 0, 0)
      actors.forEach((a, i) => {
        if (i !== ME) drawActor(ctx, a, CHARS[i].outfit)
      })
      drawActor(ctx, actors[ME], CHARS[ME].outfit)
      for (const p of world.particles) {
        ctx.fillStyle = p.color
        ctx.fillRect(Math.round(p.x), Math.round(p.y) + SKY, 1, 1)
      }
      actors.forEach((a, i) => {
        const el = labelRefs.current[i]
        if (!el) return
        el.style.left = `${((a.x + BODY_W / 2) / GW) * 100}%`
        el.style.top = `${((a.y + SKY) / GH) * 100}%`
      })
    }

    const tick = () => {
      actors.forEach((a, i) => {
        const { removed, blocked } = step(soil, a, i === ME ? input.current : NO_INPUT)
        if (removed.length) {
          recordDig(world.holes, removed, currentTime(skippedMs))
          world.unsaved = true
        }
        for (const cell of removed) {
          const x = cell % W
          const y = Math.floor(cell / W)
          paintCavity(img, x, y)
          if (Math.random() < 0.5) {
            const [r, g, b] = soilColor(x, y)
            world.particles.push({
              x,
              y,
              vx: (Math.random() - 0.5) * 0.9,
              vy: -0.4 - Math.random() * 0.7,
              life: 30 + Math.random() * 15,
              color: `rgb(${r} ${g} ${b})`,
            })
          }
        }
        if (removed.length) setGuide(GUIDE_INIT)
        else if (blocked) setGuide(blocked === 'edge' ? GUIDE_EDGE : GUIDE_EMPTY)
      })
      for (const p of world.particles) {
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.06
        p.life--
      }
      world.particles = world.particles.filter((p) => p.life > 0)
    }

    draw()
    if (paused) return
    let last = performance.now()
    let owed = 0
    let frame = requestAnimationFrame(function loop(now) {
      owed += Math.min(100, Math.max(0, now - last))
      last = now
      while (owed >= 1000 / TICKS_PER_SEC) {
        tick()
        owed -= 1000 / TICKS_PER_SEC
      }
      draw()
      frame = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(frame)
  }, [world, skippedMs, paused, setGuide])

  // 방향키는 이동하기, 스페이스바는 파내기와 같다
  useEffect(() => {
    if (paused) return
    const held = new Set<string>()
    const apply = () => {
      let x = 0
      let y = 0
      for (const k of held) {
        x += ARROWS[k][0]
        y += ARROWS[k][1]
      }
      const len = Math.hypot(x, y) || 1
      move(x / len, y / len)
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        setDig(true)
      } else if (ARROWS[e.key]) {
        e.preventDefault()
        if (held.has(e.key)) return
        held.add(e.key)
        apply()
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        setDig(false)
      } else if (held.delete(e.key)) apply()
    }
    const release = () => {
      held.clear()
      move(0, 0)
      setDig(false)
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', release)
    return () => {
      release()
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', release)
    }
  }, [paused])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 px-3 pt-2">
        <div ref={boxRef} className="flex min-h-0 flex-1 items-center justify-center">
          <div className="relative" style={{ width: GW * scale, height: GH * scale }}>
            <canvas
              ref={canvasRef}
              width={GW}
              height={GH}
              role="img"
              aria-label="도트 알갱이로 된 땅의 단면. 삽을 든 사람 셋이 있고, 파낸 굴과 메워지는 굴이 보인다."
              className="block rounded-md"
              style={{ width: '100%', height: '100%', imageRendering: 'pixelated' }}
            />
            {CHARS.map((c, i) => (
              <span
                key={c.x}
                ref={(el) => {
                  labelRefs.current[i] = el
                }}
                className={`pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-sm px-1 font-pixel text-[11px] leading-4 ${
                  c.me ? 'z-10 bg-primary text-primary-foreground' : 'bg-card text-muted-foreground'
                }`}
              >
                {c.me ? '나' : '예시'}
              </span>
            ))}
          </div>
        </div>

        <div className="absolute bottom-2 right-5 flex flex-col-reverse items-end gap-1.5">
          <button
            type="button"
            aria-expanded={toolsOpen}
            onClick={() => setToolsOpen((v) => !v)}
            className="rounded-md border border-border bg-card/90 px-2 py-1 text-xs text-muted-foreground"
          >
            시연 도구 {toolsOpen ? '▴' : '▾'}
          </button>
          {toolsOpen && (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-card/95 p-1.5">
              {[
                ['+1시간', 1],
                ['+1일', 24],
                ['+7일', 168],
                ['+90일', 2160],
              ].map(([label, h]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onTime(h as number)}
                  className="rounded px-2 py-1 text-left text-xs text-foreground hover:bg-secondary"
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={onReset}
                className="rounded px-2 py-1 text-left text-xs text-destructive hover:bg-secondary"
              >
                처음 상태로
              </button>
            </div>
          )}
        </div>
      </div>

      <p className="px-5 py-2 text-center text-sm leading-relaxed text-muted-foreground text-pretty" aria-live="polite">
        {guide}
      </p>

      <div className="flex items-center justify-between px-6 pb-3">
        <MovePad knob={knob} onMove={move} />
        <button
          type="button"
          onClick={onBury}
          className="h-11 rounded-xl border border-primary/50 bg-secondary px-5 text-sm font-bold text-primary"
        >
          묻기
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setDig(true)
          }}
          onPointerUp={() => setDig(false)}
          onPointerCancel={() => setDig(false)}
          onContextMenu={(e) => e.preventDefault()}
          aria-keyshortcuts="Space"
          className="flex size-24 touch-none select-none items-center justify-center rounded-full bg-primary font-pixel text-base text-primary-foreground shadow-[0_4px_0_0_#9c7424] active:translate-y-1 active:shadow-none"
        >
          파내기
        </button>
      </div>
    </div>
  )
}

function MovePad({ knob, onMove }: { knob: { x: number; y: number }; onMove: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const R = 22

  const update = (e: React.PointerEvent) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    const dx = (e.clientX - (rect.left + rect.width / 2)) / R
    const dy = (e.clientY - (rect.top + rect.height / 2)) / R
    const len = Math.max(1, Math.hypot(dx, dy))
    onMove(dx / len, dy / len)
  }
  const release = () => {
    dragging.current = false
    onMove(0, 0)
  }

  return (
    <div className="flex select-none flex-col items-center gap-1">
      <div
        ref={ref}
        role="group"
        aria-label="이동하기"
        className="relative flex size-20 touch-none items-center justify-center rounded-full border border-border bg-secondary"
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          update(e)
        }}
        onPointerMove={(e) => dragging.current && update(e)}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <span
          aria-hidden="true"
          className="size-9 rounded-full border border-border bg-card"
          style={{ transform: `translate(${knob.x * R}px, ${knob.y * R}px)` }}
        />
      </div>
      <span className="text-xs text-muted-foreground">이동하기</span>
    </div>
  )
}

/* ───────────────────────── 묻기 창 ───────────────────────── */

function maskNames(text: string) {
  return text
    .replace(/(^|\s)([가-힣]{2})(가|씨)(?=\s)/g, '$1○○$3')
    .replace(/([가-힣]{2,3})(씨|이가|이랑|이한테|이네)/g, '○○$2')
}

function BuryModal({
  question,
  onClose,
  onBury,
}: {
  question?: string
  onClose: () => void
  onBury: (p: { text: string; author: string; level: number; mineral: Mineral }) => void
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [text, setText] = useState('')
  const [mode, setMode] = useState<'anon' | 'nick'>('anon')
  const [nick, setNick] = useState('')
  const [level, setLevel] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [masked, setMasked] = useState('')
  const [mineral, setMineral] = useState<Mineral | null>(null)

  const next = () => {
    setLoading(true)
    setTimeout(() => {
      const seed = Math.floor(Math.random() * 100000)
      const pick = AI_MINERALS[seed % AI_MINERALS.length]
      setMineral({ name: pick.name, desc: pick.desc, palette: pick.palette, seed })
      setMasked(maskNames(text))
      setLoading(false)
      setStep(2)
    }, 1200)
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
              onChange={(e) => setText(e.target.value)}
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
                  onClick={() => setMode(v)}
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
                  onChange={(e) => setNick(e.target.value)}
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
                  onClick={() => setLevel(n)}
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
              이름을 가린 글
            </label>
            <textarea
              id="bury-masked"
              value={masked}
              maxLength={500}
              onChange={(e) => setMasked(e.target.value)}
              rows={5}
              className="w-full resize-none rounded-xl border border-input bg-background p-3 text-base leading-relaxed text-foreground focus:outline-2 focus:outline-ring"
            />
            <p className="text-xs text-muted-foreground">가려지지 않은 이름이 있으면 고쳐 주세요</p>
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
          aria-label="내 캐릭터가 땅을 파고, 광물을 넣고, 흙을 덮는 장면"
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
            <svg x={hole.x + 0.5} y={hole.y + 2} width={6} height={6} viewBox="0 0 12 12">
              {gemGrid(mineral.seed).map((c) => (
                <rect key={`g-${c.x}-${c.y}`} x={c.x} y={c.y} width={1} height={1} fill={mineral.palette[c.v]} />
              ))}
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
          <g transform={`translate(${hole.x - 11} ${top - 11})`} style={{ animation: phase < 4 ? 'burygo-dig 300ms steps(2) infinite' : undefined }}>
            {SPRITE.flatMap((row, y) =>
              row.split('').map((ch, x) =>
                ch === '.' ? null : (
                  <rect key={`c-${x}-${y}`} x={x} y={y} width={1} height={1} fill={spriteColor(ch, OUTFIT_ME)} />
                ),
              ),
            )}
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
                {r.from === 'example' && <ExampleBadge />}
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

/* ───────────────────────── 캐진 글 화면 ───────────────────────── */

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
  const [filter, setFilter] = useState<'all' | 'mine' | 'others'>('all')
  const shown = posts.filter((p) => (filter === 'all' ? true : filter === 'mine' ? p.mine : !p.mine))
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-6">
      <h1 className="py-4 font-pixel text-xl text-foreground">캐진 글</h1>
      <div role="radiogroup" aria-label="보기" className="mb-4 flex gap-1 rounded-xl bg-card p-1">
        {(
          [
            ['all', '전체'],
            ['mine', '내 글만'],
            ['others', '내 글 빼고'],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={filter === v}
            onClick={() => setFilter(v)}
            className={`h-9 flex-1 rounded-lg text-sm ${
              filter === v ? 'bg-secondary font-bold text-foreground' : 'text-muted-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="py-16 text-center text-sm leading-relaxed text-muted-foreground">
          아직 캐진 글이 없어요. 땅을 파 보세요
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((p) => (
            <DugCard key={p.id} post={p} now={now} onReply={(t) => onReply(p.id, t)} onReport={() => onReport(p.id)} />
          ))}
        </ul>
      )}
    </div>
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
              {r.from === 'example' && <ExampleBadge />}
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

const hasExampleReply = (p: Post) => p.replies.some((r) => r.from === 'example')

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
    if (p.dugAt !== null) return hasExampleReply(p) ? '답장 옴' : '캐짐'
    return now < p.hardenAt ? `굳는 중, ${fmtDuration((p.hardenAt - now) / HOUR)} 남음` : '다 굳음'
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-6">
      <h1 className="py-4 font-pixel text-xl text-foreground">내가 묻은 글</h1>
      {posts.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-16">
          <p className="text-sm text-muted-foreground">아직 묻은 글이 없어요</p>
          <PrimaryButton onClick={onBury} className="px-8">
            묻기
          </PrimaryButton>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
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
                            {r.from === 'example' && <ExampleBadge />}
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

const DAILY_DIGS = 3
let uid = 0
const newId = (p: string) => `${p}-${Date.now()}-${uid++}`

export default function Page() {
  const [saved, setSaved] = useState<SaveData | null>(null)
  // 저장된 내용은 브라우저에만 있어서, 화면이 뜬 뒤에 읽는다
  useEffect(() => setSaved(loadGame() ?? createSave()), [])
  return saved ? <Game saved={saved} /> : <div className="min-h-dvh bg-background" />
}

function Game({ saved }: { saved: SaveData }) {
  const [tab, setTab] = useState<Tab>('ground')
  const [skippedMs, setSkippedMs] = useState(saved.skippedMs)
  const [now, setNow] = useState(() => currentTime(saved.skippedMs))
  const [digLog, setDigLog] = useState(() => refreshDigLog(saved.digLog, now))
  const [guide, setGuide] = useState(GUIDE_INIT)
  const [posts, setPosts] = useState(saved.posts)
  const [hiddenIds, setHiddenIds] = useState(saved.hiddenIds)
  const [notis, setNotis] = useState(saved.notis)
  const [bury, setBury] = useState<{ question?: string } | null>(null)
  const [result, setResult] = useState<{ type: 'post'; id: string } | { type: 'stone'; q: string } | null>(null)
  const [notiOpen, setNotiOpen] = useState(false)
  const [world, setWorld] = useState(() => createWorld(saved.holes))
  const [confirm, setConfirm] = useState<{ message: string; label: string; onConfirm: () => void } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const remaining = Math.max(0, DAILY_DIGS - digLog.count)
  const mine = posts.filter((p) => p.mine)
  const dug = posts
    .filter((p) => p.dugAt !== null && !hiddenIds.includes(p.id))
    .sort((a, b) => (b.dugAt ?? 0) - (a.dugAt ?? 0))
  const unread = notis.filter((n) => !n.read).length
  const anyModal = !!bury || !!result || notiOpen || !!confirm

  const closeResult = () => {
    setResult(null)
    setGuide(remaining > 0 ? `오늘 ${remaining}개 더 캘 수 있어요. 위로 밀면 벽을 짚고 올라가요` : GUIDE_DONE)
  }

  // 굴 말고 다른 것이 바뀌면 바로 저장한다
  const save = useCallback(() => {
    saveGame({ posts, holes: world.holes, digLog, notis, hiddenIds, skippedMs })
    world.unsaved = false
  }, [posts, world, digLog, notis, hiddenIds, skippedMs])
  useEffect(save, [save])

  // 굴은 파는 동안 1초에 한 번, 그리고 화면을 떠날 때 저장한다
  useEffect(() => {
    const saveHoles = () => {
      if (world.unsaved) save()
    }
    const timer = setInterval(saveHoles, 1000)
    window.addEventListener('pagehide', saveHoles)
    document.addEventListener('visibilitychange', saveHoles)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pagehide', saveHoles)
      document.removeEventListener('visibilitychange', saveHoles)
    }
  }, [save, world])

  // 시각을 바꾸고, 날이 바뀌었으면 개수를 채우고 땅 위로 옮긴다
  const moveClock = useCallback(
    (at: number) => {
      setNow(at)
      const log = refreshDigLog(digLog, at)
      if (log === digLog) return
      setDigLog(log)
      setGuide(GUIDE_INIT)
      moveToSurface(world.soil, world.actors[ME])
    },
    [digLog, world],
  )
  useEffect(() => {
    const timer = setInterval(() => moveClock(currentTime(skippedMs)), 10_000)
    return () => clearInterval(timer)
  }, [moveClock, skippedMs])

  const advance = (h: number) => {
    const before = currentTime(skippedMs)
    const at = before + h * HOUR
    const fresh: Noti[] = []
    const notify = (postId: string, kind: Noti['kind']) =>
      fresh.push({ id: newId('n'), postId, kind, at, read: false, example: true })
    setPosts(
      posts.map((p): Post => {
        if (!p.mine) return p
        if (p.dugAt === null) {
          if (p.hardenAt > before) return p
          notify(p.id, 'dug')
          return { ...p, dugAt: at }
        }
        if (hasExampleReply(p)) return p
        notify(p.id, 'reply')
        const text = EXAMPLE_REPLIES[p.replies.length % EXAMPLE_REPLIES.length]
        return { ...p, replies: [...p.replies, { id: newId('r'), text, at, from: 'example' }] }
      }),
    )
    if (fresh.length) setNotis((n) => [...fresh.reverse(), ...n])
    setSkippedMs(skippedMs + h * HOUR)
    moveClock(at)
  }

  const reset = () =>
    setConfirm({
      message: '정말 지울까요? 묻은 글과 캐진 글이 모두 지워지고 새 땅으로 바뀌어요.',
      label: '지우기',
      onConfirm: () => {
        clearGame()
        const first = createSave()
        setSkippedMs(first.skippedMs)
        setNow(currentTime(first.skippedMs))
        setDigLog(first.digLog)
        setGuide(GUIDE_INIT)
        setPosts(first.posts)
        setHiddenIds(first.hiddenIds)
        setNotis(first.notis)
        setWorld(createWorld(first.holes))
        setExpanded(null)
        setConfirm(null)
      },
    })

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2600)
  }

  const addDugReply = (id: string, text: string) =>
    setPosts((all) =>
      all.map((p) =>
        p.id === id
          ? { ...p, replies: [...p.replies, { id: newId('r'), text, at: currentTime(skippedMs), from: 'me' }] }
          : p,
      ),
    )

  const resultPost = result?.type === 'post' ? dug.find((p) => p.id === result.id) : undefined

  return (
    <div className="flex min-h-dvh justify-center bg-background">
      <div className="relative flex h-dvh w-full max-w-[430px] flex-col overflow-hidden border-border bg-background sm:border-x">
        <header className="flex h-14 shrink-0 items-center justify-between px-4">
          <span className="font-pixel text-xl tracking-wide text-primary">BuryGo</span>
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-card px-2 py-1 text-sm text-foreground">
              오늘 <span className="font-bold">{remaining}/3</span>
            </span>
            <button
              type="button"
              onClick={() => setNotiOpen(true)}
              aria-label={unread ? `알림, 안 읽은 알림 ${unread}개` : '알림'}
              className="relative flex size-10 items-center justify-center rounded-lg text-foreground hover:bg-card"
            >
              <Bell className="size-5" />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground">
                  {unread}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          {tab === 'ground' && (
            <GroundView
              world={world}
              skippedMs={skippedMs}
              paused={anyModal}
              guide={guide}
              setGuide={setGuide}
              onBury={() => setBury({})}
              onTime={advance}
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
                    setHiddenIds((h) => [...h, id])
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

        <nav aria-label="메뉴" className="grid h-14 shrink-0 grid-cols-3 border-t border-border bg-card">
          {(
            [
              ['ground', '땅'],
              ['dug', '캐진 글'],
              ['mine', '내가 묻은 글'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-current={tab === v ? 'page' : undefined}
              onClick={() => setTab(v)}
              className={`text-sm ${tab === v ? 'font-bold text-primary' : 'text-muted-foreground'}`}
            >
              {label}
            </button>
          ))}
        </nav>

        {bury && (
          <BuryModal
            question={bury.question}
            onClose={() => {
              setBury(null)
            }}
            onBury={(p) => {
              const at = currentTime(skippedMs)
              const post: Post = {
                id: newId('m'),
                ...p,
                buriedAt: at,
                hardenAt: at + HARDEN_HOURS[p.level - 1] * HOUR,
                x: Math.floor(Math.random() * W), // 겹치지 않는 자리 고르기는 페이즈 2에서 넣는다
                dugAt: null,
                replies: [],
                example: false,
                mine: true,
              }
              setPosts((all) => [post, ...all])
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
              setNotis((all) => all.map((x) => (x.id === n.id ? { ...x, read: true } : x)))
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
    </div>
  )
}
