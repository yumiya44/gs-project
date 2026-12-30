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

export const SKY_TOP = hex('#141932')
export const SKY_LOW = hex('#2a3058')
export const SOIL_LIGHT = hex('#c49a6c')
export const SOIL_MID = hex('#8a5a3a')
export const SOIL_DARK = hex('#2f1e17')
export const CAVITY = hex('#100b0a')
