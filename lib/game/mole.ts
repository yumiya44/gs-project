/*
 * 두더지의 움직임. 화면을 전혀 모르는 순수한 계산만 둔다.
 *
 * 좌표는 흙 알갱이 단위이고 x, y는 몸 한가운데다. y=0이 땅의 맨 윗줄이고 아래로 갈수록 커진다.
 * 땅은 가로가 정해져 있고 아래로만 끝이 없다. 흙 속에서는 떨어지지 않고, 땅 위로는 몸 높이까지만 올라온다.
 */

export const TICKS_PER_SEC = 60
export const R = 5 // 몸의 반지름
export const SURFACE_Y = -R // 땅 위에 서 있을 때의 y
/** 땅의 가로 480칸. 글은 가운데 288칸(0~288)에 처음 놓인다 */
export const LAND_LEFT = -96
export const LAND_RIGHT = 384

const DIG_SPEED = 42 / TICKS_PER_SEC
const WALK_SPEED = 56 / TICKS_PER_SEC
const LOOSE_BOOST = 1.5 // 이미 풀린 흙은 이만큼 빨리 지나간다
const GAIN = 0.07 // 1/60초마다 목표 속도에 다가가는 비율
const TURN = 0.16 // 흙 속에서 1/60초에 돌 수 있는 각도
const DEAD_ZONE = 0.3
const DIVE = 0.35 // 땅 위에서 이보다 아래로 기울여야 파고든다

/** x, y는 -1~1. 이동하기 패드나 방향키의 기울기 */
export type Input = { x: number; y: number }
export type Mole = {
  x: number
  y: number
  /** 바라보는 방향(라디안). 0이 오른쪽, 양수가 아래쪽 */
  angle: number
  moving: boolean
  /** 지금 속도(1/60초에 가는 칸) */
  speed: number
}

export const NO_INPUT: Input = { x: 0, y: 0 }

export const createMole = (x: number, angle = 0): Mole => ({ x, y: SURFACE_Y, angle, moving: false, speed: 0 })

/** 몸이 조금이라도 흙에 들어가 있는가 */
export const inSoil = (m: Mole) => m.y > SURFACE_Y

const keepInside = (x: number) => Math.max(LAND_LEFT + R, Math.min(LAND_RIGHT - R, x))

/** -π~π로 맞춘 각도 차이 */
export function angleDiff(to: number, from: number) {
  const d = (to - from) % (Math.PI * 2)
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d
}

/** 1/60초를 진행한다. m을 직접 고친다. loose는 이미 풀린 흙 속인지 */
export function stepMole(m: Mole, input: Input, loose = false) {
  const power = Math.hypot(input.x, input.y)
  m.moving = power >= DEAD_ZONE
  if (!m.moving) {
    m.speed = 0
    return
  }
  // 살살 밀면 천천히, 끝까지 밀면 점점 빨라진다
  const push = 0.35 + 0.65 * Math.min(1, power)
  const speedUp = (top: number) => (m.speed += (top * push - m.speed) * GAIN)
  const dx = input.x / power
  const dy = input.y / power

  if (!inSoil(m) && dy < DIVE) {
    // 땅 위를 걷는다. 똑바로 위로 밀면 갈 곳이 없다
    m.moving = Math.abs(dx) > 0.2
    if (!m.moving) {
      m.speed = 0
      return
    }
    m.angle = dx > 0 ? 0 : Math.PI
    m.x = keepInside(m.x + Math.sign(dx) * speedUp(WALK_SPEED))
    return
  }

  const want = Math.atan2(dy, dx)
  if (inSoil(m)) {
    const d = angleDiff(want, m.angle)
    m.angle = angleDiff(m.angle + Math.max(-TURN, Math.min(TURN, d)), 0)
  } else m.angle = want
  const speed = speedUp(DIG_SPEED * (loose ? LOOSE_BOOST : 1))
  m.x = keepInside(m.x + Math.cos(m.angle) * speed)
  m.y += Math.sin(m.angle) * speed
  if (m.y <= SURFACE_Y) {
    m.y = SURFACE_Y
    m.angle = Math.cos(m.angle) >= 0 ? 0 : Math.PI
  }
}
