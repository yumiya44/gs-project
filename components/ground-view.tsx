'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { MovePad } from '@/components/move-pad'
import { cellOf, createGround, disturb, hash, heapAt, isDisturbed, keyOf, settle, LOOSE_TICKS, type Cell, type Ground } from '@/lib/game/ground'
import { NO_INPUT, R, TICKS_PER_SEC, createMole, inSoil, stepMole, type Input, type Mole } from '@/lib/game/mole'
import { createNpc, npcInput, type Npc } from '@/lib/game/npc'
import { exposure, spotsOf, type IsOpen, type Spot } from '@/lib/game/treasure'
import { drawMineral } from '@/lib/mineral/shape'
import { moleAt } from '@/lib/mole-sprite'
import { CAVITY, SKY_LOW, SKY_TOP, SOIL_DARK, SOIL_LIGHT, SOIL_MID, hex, mix, type RGB } from '@/lib/pixel'
import { START_X } from '@/lib/start'
import type { Mineral, Post, SaveData } from '@/lib/storage'

/* ───────────────────────── 땅 세상 ───────────────────────── */

type Crumb = { x: number; y: number; vx: number; vy: number; life: number; color: number }
/** 캐낸 것의 겉모습. 솟아오르는 장면에 쓴다 */
export type Prize = Pick<Mineral, 'palette' | 'seed'>
export type World = {
  ground: Ground
  /** 0번이 나, 나머지는 예시 */
  moles: Mole[]
  npcs: Npc[]
  crumbs: Crumb[]
  /** 방금 캐낸 것이 솟아오르는 중이면 그 자리와 지난 시간 */
  prize: (Prize & { x: number; y: number; age: number }) | null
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
    prize: null,
    cam: { x: START_X, y: 0, follow: true },
  }
}

/* ───────────────────────── 그리기 ───────────────────────── */

const CELLS_ACROSS = 96 // 화면 가로에 보이는 알갱이 수의 기준
const SKY_PX = 205 // 땅 위에 있을 때 하늘의 높이(CSS 픽셀)
const ZOOM_IN = 8 // 한 알의 가장 큰 크기(CSS 픽셀)
const MOST_CELLS = 960 // 가장 축소했을 때 가로로 보이는 알갱이 수. 폰에서는 한 알이 1픽셀일 때까지
const fitZoom = (z: number, width: number) => Math.max(1, width / MOST_CELLS, Math.min(ZOOM_IN, z))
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

const GRASS = [pack(hex('#6aa84f')), pack(hex('#4f8a3c'))]
const HOLLOW = pack(CAVITY)
const STAR = pack(hex('#e8e4ff'))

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
function spriteOf(angle: number, frame: number) {
  const turn = ((Math.round(angle / (Math.PI / 8)) % 16) + 16) % 16
  const key = `${turn}-${frame % 2}`
  let sprite = sprites.get(key)
  if (!sprite) {
    sprite = document.createElement('canvas')
    sprite.width = sprite.height = SPRITE_HALF * 2 + 1
    const ctx = sprite.getContext('2d')!
    for (let dy = -SPRITE_HALF; dy <= SPRITE_HALF; dy++)
      for (let dx = -SPRITE_HALF; dx <= SPRITE_HALF; dx++) {
        const c = moleAt(dx, dy, turn * (Math.PI / 8), frame)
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
    if (y >= 0) tile[i] = soilColor(x, y)
    else if (y === -1 && hash(x, 0, 2) < 0.3) tile[i] = GRASS[0]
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
  ctx.fillStyle = '#f2c14e'
  // 도트로 된 화살촉. 8방향이면 어느 쪽인지 충분히 알 수 있다
  for (let i = 0; i < 4; i++)
    for (let side = -i; side <= i; side++) {
      const along = far - i * unit
      const px = x + Math.cos(angle) * along - Math.sin(angle) * side * unit
      const py = y + Math.sin(angle) * along + Math.cos(angle) * side * unit
      ctx.fillRect(Math.round(px - unit / 2), Math.round(py - unit / 2), Math.ceil(unit), Math.ceil(unit))
    }
}

const gems = new Map<string, HTMLCanvasElement>()
function gemOf({ palette, seed }: Prize) {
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
  paused,
  guide,
  onBury,
  onTime,
  onReset,
}: {
  world: World
  live: RefObject<SaveData>
  clock: () => number
  /** 무언가 캤으면 그 겉모습. 결과 창은 솟아오르는 장면 뒤에 부르는 쪽이 연다 */
  onShovel: (removed: Cell[], isOpen: IsOpen) => Prize | null
  paused: boolean
  guide: string
  onBury: () => void
  onTime: (h: number) => void
  onReset: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([])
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
      const normal = Math.min(5, Math.max(3, Math.round(width / CELLS_ACROSS)))
      zoom.current = fitZoom(zoom.current || normal, width)
      setSize({ width, height, dpr })
      setScale(Math.max(1, Math.round(zoom.current * dpr)) / dpr)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  /** (x, y)에 보이는 땅을 그 자리에 둔 채 확대하거나 축소한다 */
  const zoomBy = useCallback(
    (factor: number, x: number, y: number) => {
      if (!view) return
      zoom.current = fitZoom(zoom.current * factor, view.width)
      const next = Math.max(1, Math.round(zoom.current * view.dpr)) / view.dpr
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
    const goal = () => ({ x: me.x, y: Math.max(me.y, Math.min(h * 0.24, h / 2 - SKY_PX / scale)) })
    const follow = (k: number) => {
      const g = goal()
      cam.x += (g.x - cam.x) * k
      cam.y += (g.y - cam.y) * k
    }
    if (cam.follow) follow(1)
    let before = { cam: { ...cam }, moles: moles.map((m) => ({ x: m.x, y: m.y })) }

    /** t는 지난 규칙과 이번 규칙 사이의 어디쯤인지(0~1). 화면 주사율이 60이 아니어도 매끄럽게 움직인다 */
    const draw = (t = 1) => {
      cam.y = Math.max(cam.y, -h * 0.1)
      const between = (a: number, b: number) => a + (b - a) * t
      const viewLeft = between(before.cam.x, cam.x) - w / 2
      const viewTop = between(before.cam.y, cam.y) - h / 2
      const left = Math.floor(viewLeft)
      const top = Math.floor(viewTop)
      const { posts, now } = locate()
      paint(px, cols, lines, left, top, world)
      landCtx.putImageData(img, 0, 0)

      // 다 굳은 글은 흙 속에서도 비쳐 보인다. 내가 묻은 글은 직접 파서 드러나기 전까지 알려주지 않는다
      let near: Spot | null = null
      let nearest = Infinity
      let anyOnScreen = false
      const glows: { x: number; y: number; color: string; strong: number }[] = []
      for (const p of posts) {
        const spot = spots.get(p.id)
        if (!spot || p.dugAt !== null || now < p.hardenAt) continue
        const away = Math.hypot(spot.x + 3 - me.x, spot.y + 3 - me.y)
        if (!p.mine && away < nearest) {
          nearest = away
          near = spot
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
      for (const c of world.crumbs) {
        landCtx.fillStyle = cssOf(c.color)
        landCtx.fillRect(Math.floor(c.x) - left, Math.floor(c.y) - top, 1, 1)
      }

      const unit = scale * dpr
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(land, (left - viewLeft) * unit, (top - viewTop) * unit, cols * unit, lines * unit)

      for (const g of glows) {
        const gx = (g.x - viewLeft) * unit
        const gy = (g.y - viewTop) * unit
        const r = 9 * unit
        const light = ctx.createRadialGradient(gx, gy, unit * 2, gx, gy, r)
        light.addColorStop(0, `${g.color}38`)
        light.addColorStop(1, `${g.color}00`)
        ctx.globalAlpha = g.strong
        ctx.fillStyle = light
        ctx.fillRect(gx - r, gy - r, r * 2, r * 2)
      }
      ctx.globalAlpha = 1

      let visible = false
      for (let i = moles.length - 1; i >= 0; i--) {
        const m = moles[i]
        const sx = between(before.moles[i].x, m.x) - viewLeft
        const sy = between(before.moles[i].y, m.y) - viewTop
        const label = labelRefs.current[i]
        if (label) {
          label.style.transform = `translate(${sx * scale}px, ${(sy - 8) * scale}px) translate(-50%, -100%)`
          // 솟아오르는 광물을 가리지 않게 한다
          label.style.opacity = i === 0 && world.prize ? '0' : ''
        }
        if (i === 0) visible = sx > -4 && sx < w + 4 && sy > -4 && sy < h + 4
        if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue
        const sprite = spriteOf(m.angle, m.moving ? Math.floor(ground.tick / 7) : 0)
        const size = sprite.width * unit
        ctx.drawImage(sprite, sx * unit - size / 2, sy * unit - size / 2, size, size)
        if (i === 0 && near && !anyOnScreen && !world.prize)
          drawPointer(ctx, sx * unit, sy * unit, Math.atan2(near.y + 3 - m.y, near.x + 3 - m.x), unit, ground.tick)
      }

      const { prize } = world
      if (prize) {
        // 빙글 튀어 오르며 커진다
        const k = Math.min(1, prize.age / 26)
        const ease = 1 - (1 - k) ** 3
        const gx = (prize.x - viewLeft) * unit
        const gy = (prize.y - viewTop - ease * 24) * unit
        const gemSize = 12 * unit * (0.5 + ease * 1.3)
        ctx.save()
        ctx.translate(gx, gy)
        ctx.drawImage(gemOf(prize), -gemSize / 2, -gemSize / 2, gemSize, gemSize)
        ctx.restore()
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
      // 캐낸 것이 솟아오르는 동안에는 잠깐 멈춰서 바라본다
      if (world.prize) world.prize.age++
      moles.forEach((m, i) => {
        const wish = i > 0 ? npcInput(npcs[i - 1], m, minerals) : world.prize ? NO_INPUT : input.current
        const ahead = 7
        const loose = isOpen(Math.floor(m.x + Math.cos(m.angle) * ahead), Math.floor(m.y + Math.sin(m.angle) * ahead))
        stepMole(m, wish, loose)
        const fresh = disturb(ground, m)
        if (m.moving && inSoil(m)) throwCrumbs(world, m)
        if (i !== 0 || !m.moving || !inSoil(m)) return
        for (const c of fresh) dug.push(c)
        if (++digTicks < DIG_TICKS) return
        digTicks = 0
        const prize = dug.length > 0 ? onShovel(dug, isOpen) : null
        dug = []
        if (!prize) return
        const x = m.x + Math.cos(m.angle) * 6
        const y = m.y + Math.sin(m.angle) * 6
        world.prize = { palette: prize.palette, seed: prize.seed, x, y, age: 0 }
        burst(world, x, y, prize.palette.slice(1).map((c) => pack(hex(c))), 12, 1)
        buzz([25, 40, 45])
      })
      if (me.moving) cam.follow = true
      if (cam.follow) follow(0.12)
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

    // 결과 창이 떴으면 솟아오르는 장면은 끝났다
    if (paused) world.prize = null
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
  }, [world, live, clock, onShovel, paused, view, move])

  // 방향키와 WASD로도 움직인다
  useEffect(() => {
    if (paused) return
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
  }, [paused, move])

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
          className={`pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-sm px-1 font-pixel text-[11px] leading-4 ${
            i === 0 ? 'z-10 bg-primary text-primary-foreground' : 'bg-card text-muted-foreground'
          }`}
        >
          {i === 0 ? '나' : '예시'}
        </span>
      ))}

      {guide && (
        <p
          className="pointer-events-none absolute inset-x-6 top-16 z-10 mx-auto w-fit rounded-lg bg-background/70 px-3 py-1.5 text-center text-xs leading-relaxed text-foreground text-pretty"
          aria-live="polite"
        >
          {guide}
        </p>
      )}

      <div className="pointer-events-none absolute inset-x-4 bottom-4 z-10 flex items-end justify-between *:pointer-events-auto">
        {meVisible ? (
          <MovePad knob={knob} onMove={move} />
        ) : (
          <button
            type="button"
            onClick={() => {
              world.cam.follow = true
            }}
            className="h-11 rounded-xl border border-primary/50 bg-card/90 px-4 text-sm font-bold text-primary"
          >
            나에게 돌아가기
          </button>
        )}
        <div className="flex flex-col items-end gap-2">
          {toolsOpen && (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-card/95 p-1.5">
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
          <button
            type="button"
            aria-expanded={toolsOpen}
            onClick={() => setToolsOpen((v) => !v)}
            className="rounded-md border border-border bg-card/90 px-2 py-1 text-xs text-muted-foreground"
          >
            시연 도구 {toolsOpen ? '▾' : '▴'}
          </button>
          <button
            type="button"
            onClick={onBury}
            className="h-12 rounded-xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-[0_3px_0_0_#9c7424]"
          >
            묻기
          </button>
        </div>
      </div>
    </div>
  )
}
