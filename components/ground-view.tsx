'use client'

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { cellOf, createGround, disturb, hash, heapAt, isDisturbed, keyOf, settle, LOOSE_TICKS, type Cell, type Ground } from '@/lib/game/ground'
import { NO_INPUT, R, TICKS_PER_SEC, createMole, inSoil, stepMole, type Input, type Mole } from '@/lib/game/mole'
import { createNpc, npcInput, type Npc } from '@/lib/game/npc'
import { exposure, spotsOf, type IsOpen, type Spot } from '@/lib/game/treasure'
import { drawMineral } from '@/lib/mineral/shape'
import { moleAt } from '@/lib/mole-sprite'
import { CAVITY, SKY_LOW, SKY_TOP, SOIL_DARK, SOIL_LIGHT, SOIL_MID, hex, mix, type RGB } from '@/lib/pixel'
import { START_X } from '@/lib/start'
import type { Post, SaveData } from '@/lib/storage'

/* ───────────────────────── 땅 세상 ───────────────────────── */

type Crumb = { x: number; y: number; vx: number; vy: number; life: number; color: number }
export type World = {
  ground: Ground
  /** 0번이 나, 나머지는 예시 */
  moles: Mole[]
  npcs: Npc[]
  crumbs: Crumb[]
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
    cam: { x: START_X, y: 0, follow: true },
  }
}

/* ───────────────────────── 그리기 ───────────────────────── */

const CELLS_ACROSS = 96 // 화면 가로에 보이는 알갱이 수의 기준
const SKY_PX = 205 // 땅 위에 있을 때 하늘의 높이(CSS 픽셀)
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
    return y < 2 ? tint(GRASS[y], (n - 0.5) * 0.15) : tint(rowColor(y), i === 0 ? -0.28 : (n - 0.5) * 0.16)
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

function paint(px: Uint32Array, w: number, h: number, left: number, top: number, world: World) {
  const { ground, moles } = world
  let i = 0
  for (let sy = 0; sy < h; sy++) {
    const y = top + sy
    for (let sx = 0; sx < w; sx++, i++) {
      const x = left + sx
      if (y >= 0) px[i] = soilColor(x, y)
      else if (y >= -6 && ground.heaps.size > 0 && -y <= heapAt(ground, x)) px[i] = looseColor(x, 3 - y, 1)
      else if (y === -1 && hash(x, 0, 2) < 0.3) px[i] = GRASS[0]
      else if (y < -8 && hash(x, y, 1) < 0.008) px[i] = STAR
      else px[i] = skyColor(-y)
    }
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
  for (let i = 0; i < 2; i++) {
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
  /** 무언가 캤으면 true */
  onShovel: (removed: Cell[], isOpen: IsOpen) => boolean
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
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [view, setView] = useState<View | null>(null)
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
      // 넓은 화면에서는 두더지를 키우는 대신 땅을 더 많이 보여 준다
      const scale = Math.max(Math.min(5, Math.max(3, Math.round(width / CELLS_ACROSS))), Math.ceil(width / 320))
      setView({ w: width / scale, h: height / scale, scale, width, height, dpr: Math.min(3, window.devicePixelRatio || 1) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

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

      for (const p of posts) {
        const spot = spots.get(p.id)
        if (!spot || p.dugAt !== null || now < p.hardenAt) continue
        if (spot.x + 6 < left || spot.x > left + cols || spot.y + 6 < top || spot.y > top + lines) continue
        if (exposure(isOpen, spot) === 0) continue
        drawMineral(p.mineral.palette, p.mineral.seed, 6).forEach((row, dy) =>
          row.forEach((color, dx) => {
            if (!color || !isOpen(spot.x + dx, spot.y + dy)) return
            landCtx.fillStyle = color
            landCtx.fillRect(spot.x + dx - left, spot.y + dy - top, 1, 1)
          }),
        )
      }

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
        if (i === 0) visible = sx > -4 && sx < w + 4 && sy > -4 && sy < h + 4
        if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue
        const sprite = spriteOf(m.angle, m.moving ? Math.floor(ground.tick / 7) : 0)
        const size = sprite.width * unit
        ctx.drawImage(sprite, sx * unit - size / 2, sy * unit - size / 2, size, size)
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
      let found = false
      moles.forEach((m, i) => {
        stepMole(m, i === 0 ? input.current : npcInput(npcs[i - 1], m, minerals))
        const fresh = disturb(ground, m)
        if (m.moving && inSoil(m)) throwCrumbs(world, m)
        if (i !== 0 || !m.moving || !inSoil(m)) return
        for (const c of fresh) dug.push(c)
        if (++digTicks < DIG_TICKS) return
        digTicks = 0
        if (dug.length > 0) found = onShovel(dug, isOpen)
        dug = []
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
      return found
    }

    draw()
    if (paused) return
    let last = performance.now()
    let owed = 0
    let frame = requestAnimationFrame(function loop(now) {
      owed += Math.min(100, Math.max(0, now - last))
      last = now
      let found = false
      while (!found && owed >= 1000 / TICKS_PER_SEC) {
        found = tick()
        owed -= 1000 / TICKS_PER_SEC
      }
      draw(found ? 1 : Math.min(1, owed / (1000 / TICKS_PER_SEC)))
      // 무언가 캐면 결과 창이 뜨면서 이 효과가 다시 시작된다
      if (!found) frame = requestAnimationFrame(loop)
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
        aria-label="도트로 된 땅의 단면. 두더지 세 마리가 흙을 파고 다닌다. 밀면 땅을 둘러볼 수 있다."
        className="absolute inset-0 block size-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if (drag.current) return
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || d.id !== e.pointerId || !view) return
          world.cam.follow = false
          world.cam.x -= (e.clientX - d.x) / view.scale
          world.cam.y -= (e.clientY - d.y) / view.scale
          d.x = e.clientX
          d.y = e.clientY
        }}
        onPointerUp={(e) => {
          if (drag.current?.id === e.pointerId) drag.current = null
        }}
        onPointerCancel={(e) => {
          if (drag.current?.id === e.pointerId) drag.current = null
        }}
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

      <p
        className="pointer-events-none absolute inset-x-6 top-16 z-10 mx-auto w-fit rounded-lg bg-background/70 px-3 py-1.5 text-center text-xs leading-relaxed text-foreground text-pretty"
        aria-live="polite"
      >
        {guide}
      </p>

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

function MovePad({ knob, onMove }: { knob: { x: number; y: number }; onMove: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const REACH = 30

  const update = (e: React.PointerEvent) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    const dx = (e.clientX - (rect.left + rect.width / 2)) / REACH
    const dy = (e.clientY - (rect.top + rect.height / 2)) / REACH
    const len = Math.max(1, Math.hypot(dx, dy))
    onMove(dx / len, dy / len)
  }
  const release = () => {
    dragging.current = false
    onMove(0, 0)
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-label="이동하기"
      className="relative flex size-28 touch-none items-center justify-center rounded-full border border-foreground/25 bg-background/55"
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
        className="size-12 rounded-full border border-foreground/30 bg-primary/90"
        style={{ transform: `translate(${knob.x * REACH}px, ${knob.y * REACH}px)` }}
      />
    </div>
  )
}
