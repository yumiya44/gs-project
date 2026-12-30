'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { SHOVEL, SHOVEL_COLOR } from '@/components/bubbles'
import { ClockIcon } from '@/components/icons'
import { MovePad } from '@/components/move-pad'
import { PixelIcon } from '@/components/pixel-icon'
import { cellOf, createGround, disturb, hash, heapAt, isDisturbed, keyOf, settle, LOOSE_TICKS, type Cell, type Ground } from '@/lib/game/ground'
import { LAND_LEFT, LAND_RIGHT, NO_INPUT, R, TICKS_PER_SEC, createMole, inSoil, stepMole, type Input, type Mole } from '@/lib/game/mole'
import { createNpc, npcInput, type Npc } from '@/lib/game/npc'
import { exposure, spotsOf, type IsOpen, type Spot } from '@/lib/game/treasure'
import { drawMineral } from '@/lib/mineral/shape'
import { moleWithEdge } from '@/lib/mole-sprite'
import { CAVITY, GRASS_COLORS, LANTERN, SKY_LOW, SKY_TOP, SOIL_DARK, SOIL_LIGHT, SOIL_MID, STAR_COLOR, WALL_COLOR, hex, mix, type RGB } from '@/lib/pixel'
import { START_X } from '@/lib/start'
import type { Mineral, Post, SaveData } from '@/lib/storage'

/* ───────────────────────── 땅 세상 ───────────────────────── */

type Crumb = { x: number; y: number; vx: number; vy: number; life: number; color: number }
/** 광물의 겉모습 */
type Look = Pick<Mineral, 'palette' | 'seed'>
/** 내 두더지 곁에 있어서 말풍선을 띄울 것 */
export type Near = { type: 'post'; id: string } | { type: 'stone'; question: string } | null
export type World = {
  ground: Ground
  /** 0번이 나, 나머지는 예시 */
  moles: Mole[]
  npcs: Npc[]
  crumbs: Crumb[]
  /** 방금 묻은 광물이 흙 속으로 들어가는 중이면 그 자리와 지난 시간 */
  drop: (Look & { x: number; y: number; age: number }) | null
  /** 파다가 나온 질문 돌. 멀어지면 다시 묻혀 사라진다 */
  stone: { x: number; y: number; question: string } | null
  /** 화면 한가운데의 자리. follow면 내 두더지를 따라간다 */
  cam: { x: number; y: number; follow: boolean }
}

export function createWorld(): World {
  const homes = [START_X - 50, START_X + 48]
  return {
    ground: createGround(),
    moles: [createMole(START_X), ...homes.map((x, i) => createMole(x, i === 0 ? 0 : Math.PI))],
    npcs: homes.map((x, i) => createNpc(x, (Date.now() + i * 7919) | 0)),
    crumbs: [],
    drop: null,
    stone: null,
    cam: { x: START_X, y: 0, follow: true },
  }
}

/* ───────────────────────── 그리기 ───────────────────────── */

const CELLS_ACROSS = 96 // 화면 가로에 보이는 알갱이 수의 기준
const SKY_PX = 205 // 땅 위에 있을 때 하늘의 높이(CSS 픽셀)
const ZOOM_IN = 5 // 한 알의 가장 큰 크기(CSS 픽셀)
// 가장 축소해도 땅의 가로 너머는 보이지 않는다. 폰에서는 한 알이 1픽셀일 때까지
const fitZoom = (z: number, width: number) => Math.max(1, width / (LAND_RIGHT - LAND_LEFT), Math.min(ZOOM_IN, z))
/** 도트가 고르게 보이는 배율. 반올림하다가 땅보다 넓게 보이지 않게 한다 */
const snapScale = (z: number, width: number, dpr: number) =>
  Math.max(1, Math.ceil((width / (LAND_RIGHT - LAND_LEFT)) * dpr), Math.round(z * dpr)) / dpr
const REST_TICKS = 18 // 땅속에서 이만큼 멈춰 있으면 묻기 버튼이 뜬다
const NEAR_IN = 11 // 광물이 이만큼 가까우면 말풍선이 뜨고
const NEAR_OUT = 17 // 이보다 멀어지면 닫힌다
const BUTTONS_W = 64 // 오른쪽 위 버튼 줄의 너비(CSS 픽셀). 말풍선이 버튼을 가리지 않게 한다
const DROP_TICKS = 50 // 묻은 광물이 흙 속으로 들어가는 시간
const STONE_LOOK: Look = { palette: ['#4a4652', '#948f9d', '#aaa5b3', '#bfbac8', '#e2dee9'], seed: 7 }
const DIG_TICKS = 16 // 이만큼 파면 한 삽으로 친다
const FADE_DEPTH = 110 // 이쯤에서 흙이 눈에 띄게 어두워진다

const pack = (c: RGB) => (255 << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])
/** 밝기를 f만큼 바꾼다. 0이면 그대로 */
const tint = (c: number, f: number) => {
  const to = f >= 0 ? 255 : 0
  const k = Math.abs(f)
  const ch = (v: number) => Math.round(v + (to - v) * k)
  return (255 << 24) | (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255)
}
const cssOf = (c: number) => `rgb(${c & 255} ${(c >> 8) & 255} ${(c >> 16) & 255})`

const GRASS = GRASS_COLORS.map(pack)
const HOLLOW = pack(CAVITY)
const WALL = pack(WALL_COLOR)
const STAR = pack(STAR_COLOR)

/** 깊이마다의 흙 색. 아래로 끝이 없으니 필요할 때 만들어 둔다 */
const rows: number[] = []
function rowColor(y: number) {
  return (rows[y] ??= (() => {
    const t = 1 - Math.exp(-y / FADE_DEPTH)
    return pack(t < 0.5 ? mix(SOIL_LIGHT, SOIL_MID, t * 2) : mix(SOIL_MID, SOIL_DARK, t * 2 - 1))
  })())
}
/** 칸마다 다시 섞으면 넓은 화면에서 느려서, 깊이마다 밝기 32단계를 미리 만들어 둔다 */
const SHADES = 32
const shades: Int32Array[] = []
function soilColor(x: number, y: number) {
  const row = (shades[y] ??= Int32Array.from({ length: SHADES }, (_, i) => {
    const n = (i + 0.5) / SHADES
    return y < 2 ? tint(GRASS[y], (n - 0.5) * 0.15) : tint(rowColor(y), i === 0 ? -0.14 : (n - 0.5) * 0.1)
  }))
  return row[Math.floor(hash(x, y, 5) * SHADES)]
}
/** 높이마다의 하늘 색. up은 땅에서 올라간 칸 수 */
const sky: number[] = []
const skyColor = (up: number) => (sky[up] ??= pack(mix(SKY_LOW, SKY_TOP, Math.min(1, up / 60))))
/** 한 번 풀렸다가 메워진 흙. 알갱이가 굵고 조금 밝다 */
function looseColor(x: number, y: number, fresh: number) {
  const n = hash(x, y, 8)
  return tint(soilColor(x, Math.max(2, y)), fresh * (n < 0.22 ? -0.2 : n < 0.5 ? 0.26 : 0.1))
}

/** w, h는 화면에 보이는 알갱이 수, scale은 한 알의 CSS 픽셀 크기 */
type View = { w: number; h: number; scale: number; width: number; height: number; dpr: number }

/** 돌아간 두더지 그림. 방향 16개와 발 모양 2개라 한 번씩만 그려 두고 쓴다 */
const sprites = new Map<string, HTMLCanvasElement>()
const SPRITE_HALF = 9
function spriteOf(angle: number, frame: number, mine: boolean) {
  const turn = ((Math.round(angle / (Math.PI / 8)) % 16) + 16) % 16
  const key = `${turn}-${frame % 2}-${mine}`
  let sprite = sprites.get(key)
  if (!sprite) {
    sprite = document.createElement('canvas')
    sprite.width = sprite.height = SPRITE_HALF * 2 + 1
    const ctx = sprite.getContext('2d')!
    for (let dy = -SPRITE_HALF; dy <= SPRITE_HALF; dy++)
      for (let dx = -SPRITE_HALF; dx <= SPRITE_HALF; dx++) {
        const c = moleWithEdge(dx, dy, turn * (Math.PI / 8), frame, mine)
        if (!c) continue
        ctx.fillStyle = c
        ctx.fillRect(dx + SPRITE_HALF, dy + SPRITE_HALF, 1, 1)
      }
    sprites.set(key, sprite)
  }
  return sprite
}

/*
 * 아무도 건드리지 않은 땅과 하늘. 늘 같은 모습이라 조각으로 한 번만 만들어 두고 베껴 쓴다.
 * 멀리서 넓게 볼 때 칸마다 색을 다시 구하면 느려진다.
 */
const TILE = 64

/** 하늘에 도트로 찍힌 게임 이름. 점 하나가 알갱이 2×2개다 */
const TITLE = [
  ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  ['.....', '.....', '#...#', '#...#', '#...#', '#..##', '.##.#'],
  ['....', '....', '#.##', '##..', '#...', '#...', '#...'],
  ['.....', '.....', '#...#', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  ['.....', '.....', '.###.', '#...#', '#...#', '#...#', '.###.'],
]
const TITLE_GAP = 2
const TITLE_TOP = -38
const TITLE_COLOR = pack(hex(LANTERN))
const titleCells = new Set<number>()
{
  const width = TITLE.reduce((sum, g) => sum + g[0].length * 2 + TITLE_GAP, -TITLE_GAP)
  // 폰에서 오른쪽 위 버튼에 가리지 않게 왼쪽으로 조금 옮긴다
  let x = START_X - 6 - Math.round(width / 2)
  for (const glyph of TITLE) {
    glyph.forEach((row, dy) =>
      [...row].forEach((ch, dx) => {
        if (ch === '#') for (let i = 0; i < 4; i++) titleCells.add(keyOf(x + dx * 2 + (i % 2), TITLE_TOP + dy * 2 + (i >> 1)))
      }),
    )
    x += glyph[0].length * 2 + TITLE_GAP
  }
}
const MOST_TILES = 600
const tiles = new Map<number, Uint32Array>()
function tileAt(tx: number, ty: number) {
  const key = keyOf(tx, ty)
  let tile = tiles.get(key)
  if (tile) return tile
  if (tiles.size >= MOST_TILES) tiles.clear()
  tile = new Uint32Array(TILE * TILE)
  for (let i = 0; i < tile.length; i++) {
    const x = tx * TILE + (i % TILE)
    const y = ty * TILE + Math.floor(i / TILE)
    const wall = x < LAND_LEFT || x >= LAND_RIGHT
    if (y >= 0 && wall) tile[i] = tint(WALL, (hash(x >> 2, y >> 2, 6) - 0.4) * 0.12)
    else if (y >= 0) tile[i] = soilColor(x, y)
    else if (titleCells.has(keyOf(x, y))) tile[i] = TITLE_COLOR
    else if (y === -1 && !wall && hash(x, 0, 2) < 0.3) tile[i] = GRASS[0]
    else if (y < -8 && hash(x, y, 1) < 0.004) tile[i] = STAR
    else tile[i] = skyColor(-y)
  }
  tiles.set(key, tile)
  return tile
}

function paint(px: Uint32Array, w: number, h: number, left: number, top: number, world: World) {
  const { ground, moles } = world
  for (let ty = Math.floor(top / TILE); ty * TILE < top + h; ty++)
    for (let tx = Math.floor(left / TILE); tx * TILE < left + w; tx++) {
      const tile = tileAt(tx, ty)
      const x0 = Math.max(left, tx * TILE)
      const x1 = Math.min(left + w, (tx + 1) * TILE)
      const y1 = Math.min(top + h, (ty + 1) * TILE)
      for (let y = Math.max(top, ty * TILE); y < y1; y++) {
        const from = (y - ty * TILE) * TILE - tx * TILE
        px.set(tile.subarray(from + x0, from + x1), (y - top) * w + x0 - left)
      }
    }

  // 파고든 자리 위로 솟은 흙
  for (const x of ground.heaps.keys()) {
    if (x < left || x >= left + w) continue
    for (let y = -heapAt(ground, x); y < 0; y++)
      if (y >= top && y < top + h) px[(y - top) * w + x - left] = looseColor(x, 3 - y, 1)
  }

  // 지나간 자리: 몸 바로 뒤는 비어 있고, 메워지면 부슬부슬한 흙이 된다
  for (const [key, fillAt] of ground.trail) {
    const { x, y } = cellOf(key)
    const sx = x - left
    const sy = y - top
    if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue
    const age = ground.tick - fillAt
    px[sy * w + sx] = age < 0 ? tint(HOLLOW, hash(x, y, 7) * 0.08) : looseColor(x, y, Math.max(0, 1 - age / LOOSE_TICKS))
  }

  // 몸 앞에서 밀려나며 눌린 흙. 파는 동안 알갱이가 자리를 바꾼다
  for (const m of moles) {
    if (!m.moving || !inSoil(m)) continue
    const beat = Math.floor(ground.tick / 9)
    for (let y = Math.floor(m.y - R - 7); y <= m.y + R + 7; y++)
      for (let x = Math.floor(m.x - R - 7); x <= m.x + R + 7; x++) {
        const dx = x + 0.5 - m.x
        const dy = y + 0.5 - m.y
        const d = Math.hypot(dx, dy)
        const ahead = (dx * Math.cos(m.angle) + dy * Math.sin(m.angle)) / d
        const sx = x - left
        const sy = y - top
        if (y < 2 || ahead < 0.1 || d > R + 3 + ahead * 3 || sx < 0 || sx >= w || sy < 0 || sy >= h) continue
        if ((ground.trail.get(keyOf(x, y)) ?? 0) > ground.tick) continue
        const n = hash(x + beat, y - beat, 9)
        if (n < 0.75) px[sy * w + sx] = tint(rowColor(y), n < 0.2 ? -0.3 : n < 0.5 ? 0.24 : 0.08)
      }
  }
}

/** 파는 동안 코앞에서 뒤로 흘러가는 흙 알갱이 */
function throwCrumbs(world: World, m: Mole) {
  const cos = Math.cos(m.angle)
  const sin = Math.sin(m.angle)
  {
    const side = Math.random() < 0.5 ? 1 : -1
    const x = m.x + cos * 5 - sin * side * 3.5
    const y = m.y + sin * 5 + cos * side * 3.5
    // 땅 위 가까이에서는 하늘로 튄다
    const up = m.y < R + 2
    world.crumbs.push({
      x,
      y,
      vx: up ? (Math.random() - 0.5) * 0.9 : -cos * (0.25 + Math.random() * 0.35) - sin * side * 0.12,
      vy: up ? -0.5 - Math.random() * 0.6 : -sin * (0.25 + Math.random() * 0.35) + cos * side * 0.12,
      life: 16 + Math.random() * 16,
      color: looseColor(Math.floor(x), Math.max(2, Math.floor(y)), 1),
    })
  }
}

/** 한 점에서 사방으로 튀는 알갱이 */
function burst(world: World, x: number, y: number, colors: number[], count: number, power: number) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2
    const v = (0.3 + Math.random() * 0.7) * power
    world.crumbs.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 0.2,
      life: 22 + Math.random() * 22,
      color: colors[i % colors.length],
    })
  }
}

/** 휴대폰을 짧게 울린다. 안 되는 기기에서는 아무 일도 없다 */
const buzz = (pattern: number | number[]) => navigator.vibrate?.(pattern)

/** 화면에 없는 가장 가까운 광물 쪽을 두더지 곁에서 가리킨다 */
function drawPointer(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, unit: number, beat: number) {
  const far = (15 + Math.sin(beat / 9) * 1.2) * unit
  ctx.fillStyle = LANTERN
  // 도트로 된 화살촉. 돌려도 도트가 어긋나지 않게 칸마다 화살촉 안인지 본다
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const reach = Math.ceil(far / unit) + 1
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) {
      const back = far / unit - (dx * c + dy * s)
      if (back < 0 || back >= 4 || Math.abs(dy * c - dx * s) > back) continue
      ctx.fillRect(Math.round(x + (dx - 0.5) * unit), Math.round(y + (dy - 0.5) * unit), Math.ceil(unit), Math.ceil(unit))
    }
}

const gems = new Map<string, HTMLCanvasElement>()
function gemOf({ palette, seed }: Look) {
  const key = `${seed}-${palette.join()}`
  let gem = gems.get(key)
  if (!gem) {
    gem = document.createElement('canvas')
    gem.width = gem.height = 12
    const ctx = gem.getContext('2d')!
    drawMineral(palette, seed).forEach((row, y) =>
      row.forEach((c, x) => {
        if (!c) return
        ctx.fillStyle = c
        ctx.fillRect(x, y, 1, 1)
      }),
    )
    gems.set(key, gem)
  }
  return gem
}

/* ───────────────────────── 땅 화면 ───────────────────────── */

/** 글자가 아니라 키의 위치(code)로 읽어서 한글 입력 상태에서도 된다 */
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
}

export function GroundView({
  world,
  live,
  clock,
  onShovel,
  onNear,
  paused,
  writing,
  bubble,
  guide,
  onBury,
  onTime,
  onReset,
}: {
  world: World
  live: RefObject<SaveData>
  clock: () => number
  /** 질문 돌이 나왔으면 그 질문 */
  onShovel: (removed: Cell[], isOpen: IsOpen) => string | null
  onNear: (near: Near) => void
  paused: boolean
  /** 묻을 글을 쓰는 중. 두더지는 멈추고, 말풍선 자리가 나게 화면이 올라간다 */
  writing: boolean
  /** 내 두더지나 찾은 광물 위에 띄울 말풍선 */
  bubble: ReactNode
  guide: string
  onBury: () => void
  onTime: (h: number) => void
  onReset: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([])
  const buryRef = useRef<HTMLButtonElement>(null)
  /** 땅속에서 멈춰 서 있어서 여기에 묻을 수 있는가 */
  const [resting, setResting] = useState(false)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const tailRef = useRef<HTMLDivElement>(null)
  const nearRef = useRef<Near>(null)
  const wroteRef = useRef(false)
  const input = useRef<Input>({ ...NO_INPUT })
  /** 땅을 누르고 있는 손가락들. 하나면 밀기, 둘이면 확대와 축소 */
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  /** 손가락과 휠이 정한 배율. 화면에는 도트가 고르게 보이는 크기로 맞춰 쓴다 */
  const zoom = useRef(0)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [size, setSize] = useState<{ width: number; height: number; dpr: number } | null>(null)
  const [scale, setScale] = useState(0)
  const view = useMemo<View | null>(
    () => (size && scale ? { ...size, scale, w: size.width / scale, h: size.height / scale } : null),
    [size, scale],
  )
  const [meVisible, setMeVisible] = useState(true)
  const [toolsOpen, setToolsOpen] = useState(false)

  const move = useCallback((x: number, y: number) => {
    input.current = { x, y }
    setKnob({ x, y })
  }, [])

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (!width || !height) return
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      // 넓은 화면에서는 두더지를 키우는 대신 땅을 더 많이 보여 준다
      const normal = Math.min(4, Math.max(3, Math.round(width / CELLS_ACROSS)))
      zoom.current = fitZoom(zoom.current || normal, width)
      setSize({ width, height, dpr })
      setScale(snapScale(zoom.current, width, dpr))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 다른 화면에 다녀오면 곁에 있는 것을 처음부터 다시 찾는다
  useEffect(() => {
    nearRef.current = null
    onNear(null)
  }, [world, onNear])

  /** (x, y)에 보이는 땅을 그 자리에 둔 채 확대하거나 축소한다 */
  const zoomBy = useCallback(
    (factor: number, x: number, y: number) => {
      if (!view) return
      zoom.current = fitZoom(zoom.current * factor, view.width)
      const next = snapScale(zoom.current, view.width, view.dpr)
      if (next === view.scale) return
      const { cam } = world
      if (!cam.follow) {
        cam.x += (x - view.width / 2) * (1 / view.scale - 1 / next)
        cam.y += (y - view.height / 2) * (1 / view.scale - 1 / next)
      }
      setScale(next)
    },
    [view, world],
  )
  useEffect(() => {
    const el = canvasRef.current
    if (!el || paused) return
    // React의 onWheel로는 페이지가 함께 확대되는 것을 막을 수 없다
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const step = Math.max(-60, Math.min(60, e.deltaY))
      zoomBy(Math.exp(-step * (e.ctrlKey ? 0.012 : 0.004)), e.clientX - rect.left, e.clientY - rect.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy, paused])

  // 화면을 그리면서 1/60초씩 규칙을 진행한다. 창이 떠 있으면 멈춘다
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx || !view) return
    const { w, h, scale, dpr } = view
    // 땅은 알갱이 하나를 1픽셀로 그린 뒤 키워서 옮긴다. 칸 사이의 위치까지 살려야 화면이 떨리지 않는다
    const cols = Math.ceil(w) + 1
    const lines = Math.ceil(h) + 1
    const land = document.createElement('canvas')
    land.width = cols
    land.height = lines
    const landCtx = land.getContext('2d')!
    const img = new ImageData(cols, lines)
    const px = new Uint32Array(img.data.buffer)
    const { ground, moles, npcs, cam } = world
    const me = moles[0]
    const isOpen: IsOpen = (x, y) => isDisturbed(ground, x, y)
    let spots = new Map<string, Spot>()
    let spotsFor: Post[] | null = null
    let spotsAt = 0
    let dug: Cell[] = []
    let digTicks = 0
    let shown: boolean | null = null
    let restTicks = 0
    let rested: boolean | null = null

    /** 광물의 자리. 글이 바뀌었거나 1초가 지났을 때만 다시 계산한다 */
    const locate = () => {
      const { posts } = live.current
      const now = clock()
      if (posts !== spotsFor || Math.abs(now - spotsAt) > 1000) {
        spots = spotsOf(posts, now)
        spotsFor = posts
        spotsAt = now
      }
      return { posts, now }
    }

    // 땅 위에서는 위쪽 버튼과 안내 문구에 가리지 않을 만큼만 하늘을 보이고, 깊이 들어가면 한가운데에 둔다
    /** 화면이 땅의 양 끝을 넘지 않게 한다 */
    const inside = (x: number) => {
      const middle = (LAND_LEFT + LAND_RIGHT) / 2
      const room = Math.max(0, (LAND_RIGHT - LAND_LEFT - w) / 2)
      return Math.max(middle - room, Math.min(middle + room, x))
    }
    const goal = () => ({
      x: inside(me.x),
      y: writing ? me.y - h * 0.26 : Math.max(me.y, Math.min(h * 0.24, h / 2 - SKY_PX / scale)),
    })
    const follow = (k: number) => {
      const g = goal()
      cam.x += (g.x - cam.x) * k
      cam.y += (g.y - cam.y) * k
    }
    // 쓰기를 시작하고 끝낼 때만 화면이 스르르 움직인다
    if (cam.follow && !writing && !wroteRef.current) follow(1)
    wroteRef.current = writing
    let before = { cam: { ...cam }, moles: moles.map((m) => ({ x: m.x, y: m.y })) }

    /** 말풍선을 내 두더지와 광물의 위쪽에 둔다. 위에 자리가 없으면 아래쪽에 둔다 */
    const placeBubble = (viewLeft: number, viewTop: number) => {
      const el = bubbleRef.current
      const tail = tailRef.current
      if (!el || !tail) return
      const near = nearRef.current
      const target = writing || !near ? null : near.type === 'stone' ? world.stone : spots.get(near.id)
      const ax = ((target ? target.x + 3 : me.x) - viewLeft) * scale
      // 이름표까지 가리지 않게 한다
      const meTop = (me.y - 8 - viewTop) * scale - 20
      const above = Math.min(meTop, target ? (target.y - 1 - viewTop) * scale : Infinity) - 10
      const below = Math.max(me.y + 7, target ? target.y + 7 : -Infinity)
      const belowPx = (below - viewTop) * scale + 10
      const isAbove = above - 12 >= 170
      const room = isAbove ? above - 12 : Math.max(170, view.height - 170 - belowPx)
      el.style.setProperty('--room', `${Math.floor(room)}px`)
      const half = el.offsetWidth / 2
      const bx = Math.max(half + 12, Math.min(view.width - half - (writing ? 12 : BUTTONS_W), ax))
      const y = isAbove ? above : belowPx
      el.style.transform = `translate(${bx}px, ${y}px) translate(-50%, ${isAbove ? '-100%' : '0'})`
      const tx = Math.max(bx - half + 20, Math.min(bx + half - 20, ax))
      tail.style.transform = `translate(${tx - 10}px, ${y - 10}px)`
    }

    /** 가까이 있는 광물이나 질문 돌을 찾아 바뀌었을 때만 알린다 */
    const lookAround = (posts: Post[], now: number) => {
      const away = (s: Spot) => Math.hypot(s.x + 3 - me.x, s.y + 3 - me.y)
      if (world.stone && away(world.stone) > NEAR_OUT) world.stone = null
      const was = nearRef.current
      let next: Near = null
      if (world.stone) next = was?.type === 'stone' ? was : { type: 'stone', question: world.stone.question }
      else if (inSoil(me)) {
        let best = Infinity
        for (const p of posts) {
          const spot = spots.get(p.id)
          if (!spot || p.dugAt !== null || now < p.hardenAt || live.current.hiddenIds.includes(p.id)) continue
          const open = was?.type === 'post' && was.id === p.id
          const d = away(spot)
          if (d > (open ? NEAR_OUT : NEAR_IN) || (p.mine && !open && exposure(isOpen, spot) === 0)) continue
          // 보고 있던 글은 벗어날 때까지 그대로 둔다
          const score = open ? -1 : d
          if (score >= best) continue
          best = score
          next = open ? was : { type: 'post', id: p.id }
        }
      }
      if (next === was) return
      nearRef.current = next
      if (next) buzz(15)
      onNear(next)
    }

    /** t는 지난 규칙과 이번 규칙 사이의 어디쯤인지(0~1). 화면 주사율이 60이 아니어도 매끄럽게 움직인다 */
    const draw = (t = 1) => {
      cam.y = Math.max(cam.y, -h * 0.3)
      cam.x = inside(cam.x)
      const between = (a: number, b: number) => a + (b - a) * t
      const viewLeft = inside(between(before.cam.x, cam.x)) - w / 2
      const viewTop = between(before.cam.y, cam.y) - h / 2
      const left = Math.floor(viewLeft)
      const top = Math.floor(viewTop)
      const { posts, now } = locate()
      const { hiddenIds } = live.current
      paint(px, cols, lines, left, top, world)
      landCtx.putImageData(img, 0, 0)

      // 다 굳은 글은 흙 속에서도 비쳐 보인다. 내가 묻은 글은 직접 파서 드러나기 전까지 알려주지 않는다
      let closest: Spot | null = null
      let nearest = Infinity
      let anyOnScreen = false
      const glows: { x: number; y: number; color: string; strong: number }[] = []
      for (const p of posts) {
        const spot = spots.get(p.id)
        if (!spot || p.dugAt !== null || now < p.hardenAt || hiddenIds.includes(p.id)) continue
        const away = Math.hypot(spot.x + 3 - me.x, spot.y + 3 - me.y)
        if (!p.mine && away < nearest) {
          nearest = away
          closest = spot
        }
        if (spot.x + 6 < left || spot.x > left + cols || spot.y + 6 < top || spot.y > top + lines) continue
        const open = exposure(isOpen, spot)
        if (p.mine && open === 0) continue
        if (!p.mine) anyOnScreen = true
        const strong = Math.max(0.55, Math.min(1, 1.25 - away / 90))
        drawMineral(p.mineral.palette, p.mineral.seed, 6).forEach((row, dy) =>
          row.forEach((color, dx) => {
            if (!color) return
            const bare = isOpen(spot.x + dx, spot.y + dy)
            if (p.mine && !bare) return
            landCtx.globalAlpha = bare ? 1 : strong
            landCtx.fillStyle = color
            landCtx.fillRect(spot.x + dx - left, spot.y + dy - top, 1, 1)
          }),
        )
        landCtx.globalAlpha = 1
        if (p.mine) continue
        glows.push({ x: spot.x + 3, y: spot.y + 3, color: p.mineral.palette[3], strong })
      }
      // 광물 둘레의 빛. 번지지 않게 크기가 다른 도트 동그라미 셋을 겹친다
      for (const g of glows) {
        landCtx.globalAlpha = g.strong * 0.08
        landCtx.fillStyle = g.color
        for (const r of [9, 7, 5])
          for (let dy = -r; dy < r; dy++) {
            const half = Math.round(Math.sqrt(r * r - (dy + 0.5) ** 2))
            landCtx.fillRect(g.x - half - left, g.y + dy - top, half * 2, 1)
          }
      }
      landCtx.globalAlpha = 1
      const { stone } = world
      if (stone)
        drawMineral(STONE_LOOK.palette, STONE_LOOK.seed, 6).forEach((row, dy) =>
          row.forEach((color, dx) => {
            if (!color) return
            landCtx.fillStyle = color
            landCtx.fillRect(stone.x + dx - left, stone.y + dy - top, 1, 1)
          }),
        )
      for (const c of world.crumbs) {
        landCtx.fillStyle = cssOf(c.color)
        landCtx.fillRect(Math.floor(c.x) - left, Math.floor(c.y) - top, 1, 1)
      }

      const unit = scale * dpr
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(land, (left - viewLeft) * unit, (top - viewTop) * unit, cols * unit, lines * unit)


      let visible = false
      for (let i = moles.length - 1; i >= 0; i--) {
        const m = moles[i]
        const sx = between(before.moles[i].x, m.x) - viewLeft
        const sy = between(before.moles[i].y, m.y) - viewTop
        const label = labelRefs.current[i]
        if (label) label.style.transform = `translate(${sx * scale}px, ${(sy - 8) * scale}px) translate(-50%, -100%)`
        if (i === 0 && buryRef.current)
          buryRef.current.style.transform = `translate(${Math.max(40, Math.min(view.width - 40, sx * scale))}px, ${(sy - 8) * scale - 28}px) translate(-50%, -100%)`
        if (i === 0) visible = sx > -4 && sx < w + 4 && sy > -4 && sy < h + 4
        if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue
        const sprite = spriteOf(m.angle, m.moving ? Math.floor(ground.tick / 7) : 0, i === 0)
        const size = sprite.width * unit
        ctx.drawImage(sprite, sx * unit - size / 2, sy * unit - size / 2, size, size)
        if (i === 0 && closest && !anyOnScreen)
          drawPointer(ctx, sx * unit, sy * unit, Math.atan2(closest.y + 3 - m.y, closest.x + 3 - m.x), unit, ground.tick)
      }

      const { drop } = world
      if (drop) {
        // 머리 위에서 내려와 작아지며 흙 속으로 들어간다
        const k = Math.min(1, drop.age / DROP_TICKS)
        const gemSize = unit * (18 - 12 * k)
        const gx = (drop.x - viewLeft) * unit
        const gy = (drop.y - viewTop - 20 * (1 - k * k)) * unit
        ctx.globalAlpha = Math.min(1, (1 - k) * 4)
        ctx.drawImage(gemOf(drop), gx - gemSize / 2, gy - gemSize / 2, gemSize, gemSize)
        ctx.globalAlpha = 1
      }

      placeBubble(viewLeft, viewTop)

      const rest = visible && restTicks >= REST_TICKS && !nearRef.current && !writing
      if (rest !== rested) {
        rested = rest
        setResting(rest)
      }
      if (visible !== shown) {
        shown = visible
        setMeVisible(visible)
        if (!visible) move(0, 0)
      }
    }

    const tick = () => {
      before = { cam: { ...cam }, moles: moles.map((m) => ({ x: m.x, y: m.y })) }
      ground.tick++
      const { posts, now } = locate()
      const minerals = posts.filter((p) => p.dugAt === null).map((p) => spots.get(p.id)!)
      if (world.drop && ++world.drop.age >= DROP_TICKS) {
        burst(world, world.drop.x, world.drop.y, [looseColor(0, 40, 1), looseColor(1, 40, 1)], 10, 0.8)
        world.drop = null
      }
      moles.forEach((m, i) => {
        const wish = i > 0 ? npcInput(npcs[i - 1], m, minerals) : writing ? NO_INPUT : input.current
        const ahead = 7
        const loose = isOpen(Math.floor(m.x + Math.cos(m.angle) * ahead), Math.floor(m.y + Math.sin(m.angle) * ahead))
        stepMole(m, wish, loose)
        const fresh = disturb(ground, m)
        if (m.moving && inSoil(m)) throwCrumbs(world, m)
        if (i !== 0 || !m.moving || !inSoil(m)) return
        for (const c of fresh) dug.push(c)
        if (++digTicks < DIG_TICKS) return
        digTicks = 0
        const question = dug.length > 0 ? onShovel(dug, isOpen) : null
        dug = []
        if (question)
          world.stone = {
            x: Math.round(m.x + Math.cos(m.angle) * 8 - 3),
            y: Math.max(1, Math.round(m.y + Math.sin(m.angle) * 8 - 3)),
            question,
          }
      })
      if (me.moving) cam.follow = true
      restTicks = me.moving || !inSoil(me) || world.drop ? 0 : restTicks + 1
      if (cam.follow || writing) follow(0.12)
      lookAround(posts, now)
      for (const c of world.crumbs) {
        c.x += c.vx
        c.y += c.vy
        c.vy += 0.03
        c.life--
        // 하늘로 튄 흙은 땅에 내려앉는다
        if (c.vy > 0 && c.y > -1 && c.y < 1) c.life = 0
      }
      world.crumbs = world.crumbs.filter((c) => c.life > 0)
      if (ground.tick % 120 === 0) settle(ground)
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
      draw(Math.min(1, owed / (1000 / TICKS_PER_SEC)))
      frame = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(frame)
  }, [world, live, clock, onShovel, onNear, paused, writing, view, move])

  // 방향키와 WASD로도 움직인다
  useEffect(() => {
    if (paused || writing) return
    const held = new Set<string>()
    const apply = () => {
      let x = 0
      let y = 0
      for (const k of held) {
        x += KEYS[k][0]
        y += KEYS[k][1]
      }
      const len = Math.hypot(x, y) || 1
      move(x / len, y / len)
    }
    const onDown = (e: KeyboardEvent) => {
      // 댓글을 쓰는 동안에는 글자로 받는다
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return
      if (!KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      if (held.has(e.code)) return
      held.add(e.code)
      apply()
    }
    const onUp = (e: KeyboardEvent) => {
      if (held.delete(e.code)) apply()
    }
    const release = () => {
      held.clear()
      move(0, 0)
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
  }, [paused, writing, move])

  return (
    <div ref={boxRef} className="relative size-full select-none overflow-hidden">
      <canvas
        ref={canvasRef}
        width={Math.round((view?.width ?? 1) * (view?.dpr ?? 1))}
        height={Math.round((view?.height ?? 1) * (view?.dpr ?? 1))}
        role="img"
        aria-label="도트로 된 땅의 단면. 두더지 세 마리가 흙을 파고 다닌다. 밀면 땅을 둘러보고, 두 손가락이나 휠로 확대하고 축소할 수 있다."
        className="absolute inset-0 block size-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if (fingers.current.size >= 2) return
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const finger = fingers.current.get(e.pointerId)
          if (!finger || !view) return
          const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1]
          const { cam } = world
          if (other) {
            const rect = e.currentTarget.getBoundingClientRect()
            const was = Math.hypot(finger.x - other.x, finger.y - other.y)
            const is = Math.hypot(e.clientX - other.x, e.clientY - other.y)
            if (was > 10 && is > 10)
              zoomBy(is / was, (e.clientX + other.x) / 2 - rect.left, (e.clientY + other.y) / 2 - rect.top)
          } else {
            cam.follow = false
            cam.x -= (e.clientX - finger.x) / view.scale
            cam.y -= (e.clientY - finger.y) / view.scale
          }
          finger.x = e.clientX
          finger.y = e.clientY
        }}
        onPointerUp={(e) => fingers.current.delete(e.pointerId)}
        onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
      />
      {world.moles.map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            labelRefs.current[i] = el
          }}
          className={`pointer-events-none absolute left-0 top-0 pixel whitespace-nowrap px-2 font-pixel text-xs ${
            i === 0 ? 'z-10 text-primary-foreground [--fill:var(--primary)]' : 'text-muted-foreground [--fill:var(--popover)]'
          }`}
        >
          {i === 0 ? '나' : '예시'}
        </span>
      ))}

      <button
        ref={buryRef}
        type="button"
        aria-label="여기에 묻기"
        title="여기에 묻기"
        onClick={onBury}
        className={`absolute left-0 top-0 z-10 transition-opacity duration-150 ${
          resting ? 'opacity-100' : 'invisible opacity-0'
        }`}
      >
        {/* 버튼의 자리는 transform으로 잡으므로, 눌리는 움직임은 안쪽에 준다 */}
        <span className="lantern relative flex size-14 items-center justify-center after:pixel-arrow after:absolute after:-bottom-2 after:left-1/2 after:h-2 after:w-3 after:-translate-x-1/2">
          <PixelIcon rows={SHOVEL} colors={SHOVEL_COLOR} dot={2.75} />
        </span>
      </button>
      <h1 className="sr-only">BuryGo</h1>

      {bubble && (
        <>
          <div ref={tailRef} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 pixel-tail z-20 size-5" />
          <div ref={bubbleRef} className={`absolute left-0 top-0 z-20 select-text ${writing ? 'w-[min(360px,calc(100%-24px))]' : 'w-[min(360px,calc(100%-76px))]'}`}>
            <div className="animate-in duration-200 fade-in-0">{bubble}</div>
          </div>
        </>
      )}

      {guide && !writing && (
        <p
          className="pointer-events-none absolute inset-x-6 bottom-44 z-10 mx-auto pixel w-fit px-4 [--fill:var(--popover)] py-2 whitespace-pre-line text-center text-xs text-foreground"
          aria-live="polite"
        >
          {guide}
        </p>
      )}

      <div
        className={`pointer-events-none absolute inset-x-4 bottom-4 z-10 items-end justify-between *:pointer-events-auto ${writing ? 'hidden' : 'flex'}`}
      >
        <div className="relative flex items-end gap-2">
          {toolsOpen && (
            <div className="absolute bottom-full left-0 mb-2 flex flex-col gap-1 floating w-36 p-2">
              {(
                [
                  ['+1시간', 1],
                  ['+1일', 24],
                  ['+7일', 168],
                  ['+90일', 2160],
                ] as const
              ).map(([label, h]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onTime(h)}
                  className="min-h-11 px-3 text-left font-pixel text-sm text-foreground hover:bg-secondary"
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={onReset}
                className="min-h-11 px-3 text-left font-pixel text-sm text-destructive hover:bg-secondary"
              >
                처음 상태로
              </button>
            </div>
          )}
          <button
            type="button"
            aria-label="시연 도구"
            title="시연 도구: 시간 감기"
            aria-expanded={toolsOpen}
            onClick={() => setToolsOpen((v) => !v)}
            className="flex size-11 items-center justify-center pixel text-muted-foreground [--fill:var(--popover)] [--line:var(--border)]"
          >
            <ClockIcon />
          </button>
        </div>
        {meVisible ? (
          <MovePad knob={knob} onMove={move} />
        ) : (
          <button
            type="button"
            onClick={() => {
              world.cam.follow = true
            }}
            className="h-11 lantern px-4 font-pixel text-sm font-bold"
          >
            나에게 돌아가기
          </button>
        )}
      </div>
    </div>
  )
}
