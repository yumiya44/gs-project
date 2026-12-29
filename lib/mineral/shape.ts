/** 어두운 색에서 밝은 색 순서의 hex 5개 */
export type Palette = readonly [string, string, string, string, string]
export type Mineral = { name: string; desc: string; palette: Palette; seed: number }
export type MineralSize = 12 | 6
/** grid[y][x]. null은 빈 칸이다. */
export type MineralGrid = (string | null)[][]

type Point = [number, number]
/** 볼록 다각형 하나. 꼭대기(peak)에서 각 변으로 면을 나눠 깎은 보석처럼 칠한다. */
type Part = { points: Point[]; peak: Point }
type Random = () => number

/** seed가 같으면 늘 같은 순서로 0 이상 1 미만의 수를 낸다 (mulberry32) */
function createRandom(seed: number): Random {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const between = (r: Random, min: number, max: number) => min + r() * (max - min)

function rotate([x, y]: Point, angle: number): Point {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [x * c - y * s, x * s + y * c]
}

/** 밑동 (x, 0)에서 위로 자란 뾰족한 기둥 */
function column(r: Random, x: number, height: number, half: number, angle: number): Part {
  const shoulder = height - half * between(r, 0.8, 1.7)
  const tip = between(r, -0.5, 0.5) * half
  const place = (p: Point): Point => {
    const [px, py] = rotate(p, angle)
    return [px + x, py]
  }
  const points: Point[] = [[-half, 0], [-half, -shoulder], [tip, -height], [half, -shoulder * between(r, 0.85, 1)], [half, 0]]
  return { points: points.map(place), peak: place([half * 0.25, -shoulder * 0.8]) }
}

/** 타원 둘레에 꼭짓점을 찍은 덩어리 */
function lump(r: Random, x: number, y: number, rx: number, ry: number, corners: number): Part {
  const start = r() * Math.PI * 2
  const points = Array.from({ length: corners }, (_, i): Point => {
    const a = start + ((i + between(r, -0.25, 0.25)) / corners) * Math.PI * 2
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]
  })
  return { points, peak: [x - rx * between(r, 0, 0.3), y - ry * between(r, 0, 0.3)] }
}

const FAMILIES: ((r: Random) => Part[])[] = [
  // 기울어진 기둥 하나
  (r) => [column(r, 0, 1, between(r, 0.19, 0.31), between(r, 0.15, 0.75) * (r() < 0.5 ? -1 : 1))],
  // 부챗살처럼 벌어진 기둥 셋
  (r) => [
    column(r, -0.12, between(r, 0.55, 0.9), 0.21, -between(r, 0.4, 0.7)),
    column(r, 0.12, between(r, 0.55, 0.9), 0.21, between(r, 0.4, 0.7)),
    column(r, 0, between(r, 0.85, 1.1), between(r, 0.18, 0.25), between(r, -0.15, 0.15)),
  ],
  // 위가 평평하고 아래가 뾰족한 컷
  (r) => {
    const half = between(r, 0.42, 0.62)
    const table = half * between(r, 0.4, 0.75)
    const crown = between(r, 0.18, 0.32)
    const tip = between(r, -0.2, 0.2)
    return [{ points: [[-table, 0], [table, 0], [half, crown], [tip, 1], [-half, crown]], peak: [0, crown] }]
  },
  // 위아래가 뾰족한 마름모
  (r) => {
    const half = between(r, 0.28, 0.55)
    const waist = between(r, 0.3, 0.7)
    return [{
      points: [[between(r, -0.15, 0.15), 0], [half, waist], [between(r, -0.15, 0.15), 1], [-half, waist + between(r, -0.12, 0.12)]],
      peak: [-half * 0.15, waist],
    }]
  },
  // 비스듬히 놓인 네모
  (r) => {
    const h = between(r, 0.6, 1)
    const lean = between(r, -0.3, 0.3)
    const angle = between(r, -0.35, 0.35)
    const points: Point[] = [[-0.5 + lean, 0], [0.5 + lean, 0], [0.5 - lean, h], [-0.5 - lean, h]]
    return [{ points: points.map((p) => rotate(p, angle)), peak: rotate([lean * 0.4, h * 0.4], angle) }]
  },
  // 울퉁불퉁한 원석
  (r) => {
    const wide = r() < 0.5
    const thin = between(r, 0.3, 0.42)
    return [lump(r, 0, 0, wide ? 0.5 : thin, wide ? thin : 0.5, 5 + Math.floor(r() * 4))]
  },
  // 크기가 다른 덩어리 둘
  (r) => {
    const side = r() < 0.5 ? -1 : 1
    return [
      lump(r, side * between(r, 0.24, 0.34), -between(r, 0.15, 0.4), 0.3, 0.32, 5),
      lump(r, -side * 0.12, 0, between(r, 0.34, 0.44), between(r, 0.3, 0.4), 6),
    ]
  },
  // 삼각 조각
  (r) => {
    const angle = Math.floor(r() * 4) * (Math.PI / 2) + between(r, -0.2, 0.2)
    const points = ([[-0.55, 0.45], [between(r, -0.35, 0.35), -0.5], [0.55, between(r, 0.15, 0.45)]] as Point[])
      .map((p) => rotate(p, angle))
    const mid = (i: 0 | 1) => (points[0][i] + points[1][i] + points[2][i]) / 3
    return [{ points, peak: [mid(0), mid(1)] }]
  },
]

/** 비율은 그대로 두고 0~size 칸에 꽉 차게 맞춘다 */
function fit(parts: Part[], size: number): Part[] {
  const all = parts.flatMap((p) => p.points)
  const xs = all.map((p) => p[0])
  const ys = all.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const scale = size / Math.max(x1 - x0, y1 - y0)
  const move = ([x, y]: Point): Point => [(x - (x0 + x1) / 2) * scale + size / 2, (y - (y0 + y1) / 2) * scale + size / 2]
  return parts.map((p) => ({ points: p.points.map(move), peak: move(p.peak) }))
}

const cross = (a: Point, b: Point, p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])

function inside(points: Point[], p: Point) {
  const sides = points.map((a, i) => cross(a, points[(i + 1) % points.length], p))
  return sides.every((v) => v >= -1e-9) || sides.every((v) => v <= 1e-9)
}

/** 왼쪽 위에서 빛이 온다고 보고, 점이 놓인 면의 밝기를 1~3으로 돌려준다 */
function facetTone({ points, peak }: Part, p: Point): number {
  const i = points.findIndex((a, k) => inside([peak, a, points[(k + 1) % points.length]], p))
  if (i < 0) return 2
  const a = points[i]
  const b = points[(i + 1) % points.length]
  let normal: Point = [b[1] - a[1], a[0] - b[0]]
  if (normal[0] * (a[0] - peak[0]) + normal[1] * (a[1] - peak[1]) < 0) normal = [-normal[0], -normal[1]]
  const light = (-0.6 * normal[0] - 0.8 * normal[1]) / (Math.hypot(...normal) || 1)
  return light > 0.35 ? 3 : light < -0.35 ? 1 : 2
}

/** 뾰족한 끝에서 떨어져 나온 알갱이를 지우고 가장 큰 덩어리만 남긴다 */
function keepLargest(owner: number[][]) {
  const size = owner.length
  const seen = new Set<number>()
  let largest = new Set<number>()
  for (let start = 0; start < size * size; start++) {
    if (seen.has(start) || owner[Math.floor(start / size)][start % size] < 0) continue
    const group = new Set([start])
    for (const cell of group) {
      const x = cell % size
      const y = Math.floor(cell / size)
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]])
        if ((owner[ny]?.[nx] ?? -1) >= 0) group.add(ny * size + nx)
    }
    group.forEach((cell) => seen.add(cell))
    if (group.size > largest.size) largest = group
  }
  return owner.map((row, y) => row.map((v, x) => (largest.has(y * size + x) ? v : -1)))
}

/**
 * palette와 seed로 광물 도트를 그린다. 같은 값을 넣으면 늘 같은 그림이 나온다.
 * 6칸 그림은 12칸 그림과 같은 모양을 작게 그린 것이다.
 */
export function drawMineral(palette: Palette, seed: number, size: MineralSize = 12): MineralGrid {
  const r = createRandom(seed)
  const parts = fit(FAMILIES[Math.floor(r() * FAMILIES.length)](r), size)

  // 칸마다 맨 앞에 있는 덩어리의 번호를 적는다
  const cells = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => parts.findLastIndex((p) => inside(p.points, [x + 0.5, y + 0.5]))),
  )
  const owner = keepLargest(cells)
  const at = (x: number, y: number) => owner[y]?.[x] ?? -1

  const tones = owner.map((row, y) =>
    row.map((part, x) => {
      if (part < 0) return -1
      const tone = facetTone(parts[part], [x + 0.5, y + 0.5])
      // 6칸은 윤곽선을 다 두르면 속이 안 남아서 그늘진 쪽만 어둡게 한다
      if (size === 6) return at(x + 1, y) < 0 || at(x, y + 1) < 0 ? tone - 1 : tone
      const near = [at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)]
      if (near.some((v) => v < 0)) return 0
      return near.some((v) => v > part) ? 0 : tone
    }),
  )

  // 가장 밝은 면의 왼쪽 위에 반짝이는 점을 찍는다
  const best = Math.max(...tones.flat())
  const y = tones.findIndex((row) => row.includes(best))
  const x = tones[y].indexOf(best)
  tones[y][x] = 4
  if (size === 12 && tones[y + 1]?.[x] > 0) tones[y + 1][x] = 4

  return tones.map((row) => row.map((tone) => (tone < 0 ? null : palette[tone])))
}
