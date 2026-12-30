/* 도트를 그릴 때 함께 쓰는 색과 도우미 */
export { hash } from './game/ground'

export type RGB = [number, number, number]

export function hex(h: string): RGB {
  const v = parseInt(h.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}
export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
export function shade(c: RGB, f: number): RGB {
  return f >= 0 ? mix(c, [255, 255, 255], f) : mix(c, [0, 0, 0], -f)
}

/** 랜턴 노랑. app/globals.css의 --primary와 같은 색이다 */
export const LANTERN = '#f2c14e'
export const STAR_COLOR = hex('#e8e4ff')
/** 땅의 양 끝 너머의 암벽 */
export const WALL_COLOR = hex('#1c181d')
export const SKY_TOP = hex('#12152b')
export const SKY_LOW = hex('#4a3358')
export const SOIL_LIGHT = hex('#c9935f')
export const SOIL_MID = hex('#8a5236')
export const SOIL_DARK = hex('#2c1a18')
export const CAVITY = hex('#120b0a')
export const GRASS_COLORS = [hex('#7fae4f'), hex('#557f38')]
