/*
 * 두더지의 움직임. 화면을 전혀 모르는 순수한 계산만 둔다.
 *
 * 좌표는 흙 알갱이 단위이고 x, y는 몸 한가운데다. y=0이 땅의 맨 윗줄이고 아래로 갈수록 커진다.
 * 땅은 양옆과 아래로 끝이 없다. 흙 속에서는 떨어지지 않고, 땅 위로는 몸 높이까지만 올라온다.
 */

export const TICKS_PER_SEC = 60
export const R = 5 // 몸의 반지름
export const SURFACE_Y = -R // 땅 위에 서 있을 때의 y

const DIG_SPEED = 26 / TICKS_PER_SEC
const WALK_SPEED = 40 / TICKS_PER_SEC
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
}

export const NO_INPUT: Input = { x: 0, y: 0 }

export const createMole = (x: number, angle = 0): Mole => ({ x, y: SURFACE_Y, angle, moving: false })

/** 몸이 조금이라도 흙에 들어가 있는가 */
export const inSoil = (m: Mole) => m.y > SURFACE_Y

/** -π~π로 맞춘 각도 차이 */
export function angleDiff(to: number, from: number) {
  const d = (to - from) % (Math.PI * 2)
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d
}

/** 1/60초를 진행한다. m을 직접 고친다 */
export function stepMole(m: Mole, input: Input) {
  const power = Math.hypot(input.x, input.y)
  m.moving = power >= DEAD_ZONE
  if (!m.moving) return
  const dx = input.x / power
  const dy = input.y / power

  if (!inSoil(m) && dy < DIVE) {
    // 땅 위를 걷는다. 똑바로 위로 밀면 갈 곳이 없다
    m.moving = Math.abs(dx) > 0.2
    if (!m.moving) return
    m.angle = dx > 0 ? 0 : Math.PI
    m.x += Math.sign(dx) * WALK_SPEED
    return
  }

  const want = Math.atan2(dy, dx)
  if (inSoil(m)) {
    const d = angleDiff(want, m.angle)
    m.angle = angleDiff(m.angle + Math.max(-TURN, Math.min(TURN, d)), 0)
  } else m.angle = want
  m.x += Math.cos(m.angle) * DIG_SPEED
  m.y += Math.sin(m.angle) * DIG_SPEED
  if (m.y <= SURFACE_Y) {
    m.y = SURFACE_Y
    m.angle = Math.cos(m.angle) >= 0 ? 0 : Math.PI
  }
}
