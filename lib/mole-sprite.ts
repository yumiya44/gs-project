/* 도트 두더지. 오른쪽을 보고 있고, 몸 한가운데가 (0, 0)이다. 내 두더지만 안전모를 쓴다 */
const BODY = [
  '.....bbbbb.......',
  '...bbhhhhbbb.....',
  '..bbhhhhhhbbbb...',
  '.bbbbbbbbbbbbbb..',
  'tbbbbbbbbbbebbbn.',
  'tbbbbbbbbbbbbbsnn',
  '.dbbbbbbbbbbbssn.',
  '.ddllllllllbbb...',
  '..ddlllllldd.....',
]
/** 앞발은 흙을 긁으며 앞뒤로 움직인다 */
const PAWS = [
  ['11,3', '12,3', '13,2', '12,4', '11,8', '12,8', '13,9', '12,7'],
  ['8,3', '9,3', '8,2', '9,4', '8,8', '9,8', '8,9', '9,7'],
].map((frame) => new Set(frame))
const COLOR: Record<string, string> = {
  b: '#a48d9e',
  h: '#c9b5c2',
  d: '#7d6678',
  l: '#e6d3d6',
  e: '#120e11',
  s: '#dd9c9c',
  n: '#f58f99',
  t: '#e39aa0',
}
/** 내 두더지의 안전모. 몸 그림 위에 겹친다 */
const HELMET = [
  '.........yyy.....',
  '........yhhyy....',
  '........yhyyyw...',
  '........ooooooo..',
]
const HELMET_COLOR: Record<string, string> = { y: '#f7c531', h: '#fff0a8', o: '#b87f16', w: '#ffffff' }
const PAW = '#f7b9ae'
const CX = 8
const CY = 4

/**
 * 가운데에서 (dx, dy)만큼 떨어진 칸의 색. 몸이 없는 칸은 null.
 * angle만큼 돌려도 칸 크기는 그대로라 도트가 뭉개지지 않는다.
 */
export function moleAt(dx: number, dy: number, angle: number, frame: number, mine = false): string | null {
  // 16방향으로만 돌린다. 왼쪽을 볼 때는 뒤집어서 배가 아래에 오게 한다
  const a = Math.round(angle / (Math.PI / 8)) * (Math.PI / 8)
  const c = Math.cos(a)
  const s = Math.sin(a)
  const x = Math.round(dx * c + dy * s) + CX
  const side = Math.round(-dx * s + dy * c)
  const y = (c < -0.01 ? -side : side) + CY
  const hat = mine && HELMET_COLOR[HELMET[y]?.[x]]
  if (hat) return hat
  if (PAWS[frame % 2].has(`${x},${y}`)) return PAW
  return COLOR[BODY[y]?.[x]] ?? null
}

const EDGE = '#2b1b24'
/** 몸 둘레에 어두운 테두리 한 줄을 두른 그림. 어느 깊이의 흙에서도 또렷하게 보인다 */
export function moleWithEdge(dx: number, dy: number, angle: number, frame: number, mine = false): string | null {
  const at = (x: number, y: number) => moleAt(x, y, angle, frame, mine)
  return at(dx, dy) ?? (at(dx + 1, dy) || at(dx - 1, dy) || at(dx, dy + 1) || at(dx, dy - 1) ? EDGE : null)
}
