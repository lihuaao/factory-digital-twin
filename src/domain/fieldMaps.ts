import type { Point2 } from './scenario'

export const biomes = ['glacier', 'hills', 'desert', 'rainforest', 'marsh'] as const
export type Biome = (typeof biomes)[number]
export type FieldMap = Biome | 'mixed'
export type MapBounds = { x: number; z: number; map?: FieldMap }
export const mapNames = {
  bay: '雾岬湾',
  hills: '丘陵',
  desert: '沙漠',
  rainforest: '雨林',
  marsh: '沼泽',
  glacier: '冰川',
  mixed: '五域合并大地图',
} as const
export const biomeColors: Record<Biome, string> = {
  hills: '#71804c',
  desert: '#d0ac69',
  rainforest: '#386b48',
  marsh: '#758766',
  glacier: '#a4c9d6',
}
// 海湾采用宽缓山脊与连续谷底，避免高频噪声把行军和建设区域挤成尖丘。
export function bayRelief(x: number, z: number) {
  const ridge = (cx: number, cz: number, sx: number, sz: number, h: number) =>
    h * Math.exp(-(((x - cx) / sx) ** 2) - ((z - cz) / sz) ** 2)
  const hills =
    ridge(-20, -55, 78, 112, 23) +
    ridge(179, -15, 86, 124, 32) +
    ridge(-28, 136, 94, 69, 17) +
    ridge(138, -166, 123, 67, 21) +
    ridge(236, 152, 100, 76, 18)
  const valley = 1 - 0.72 * Math.exp(-(((x - 72 - 12 * Math.sin(z / 64)) / 25) ** 2))
  const detail = 1.1 * Math.sin(x / 24) * Math.cos(z / 31) + 0.4 * Math.sin((x + z) / 13)
  return 2.4 + (hills + detail) * valley
}
export function fieldBounds(key: string | null): MapBounds | undefined {
  if (key === 'mixed') return { map: key, x: 1200, z: 800 }
  const map = biomes.find((b) => b === key)
  if (map) return { map, x: 720, z: 480 }
}
export function shoreOffset(bounds?: MapBounds) {
  return bounds?.map ? 78 - 0.73 * bounds.x : 0
}
// 混合图的边界随横坐标起伏。区域图和三维地表使用同一条分界线。
export const bandEdge = (index: number, x: number, bounds: MapBounds) =>
  (-1 + index * 0.4 + 0.09 * Math.sin(x / 170)) * bounds.z
export function biomeAt(x: number, z: number, bounds: MapBounds): Biome {
  if (bounds.map !== 'mixed') return bounds.map ?? 'hills'
  const index = Math.floor((z - bandEdge(0, x, bounds)) / (0.4 * bounds.z))
  return biomes[Math.max(0, Math.min(4, index))]!
}
function relief(biome: Biome, x: number, z: number) {
  const wave = Math.sin(x / 67) * Math.cos(z / 76)
  switch (biome) {
    case 'hills':
      return (
        6 +
        27 * (0.5 + 0.5 * Math.sin(x / 94) * Math.cos(z / 108)) ** 2 +
        3 * Math.cos((x + z) / 72)
      )
    case 'desert':
      return 3 + 18 * (0.5 + 0.5 * Math.sin(x / 29 + 2 * Math.sin(z / 110))) ** 2
    case 'rainforest':
      return 12 + 10 * wave + 6 * Math.sin((x - z) / 44)
    case 'marsh':
      return 1.6 + 1.4 * Math.sin(x / 32 + Math.sin(z / 25)) * Math.cos(z / 50)
    case 'glacier':
      return 8 + 45 * Math.abs(Math.sin((x + z) / 94 + 0.7 * Math.sin(z / 57))) ** 2 + 6 * wave
  }
}
export function fieldRelief(x: number, z: number, bounds: MapBounds) {
  const biome = biomeAt(x, z, bounds)
  const height = relief(biome, x, z)
  if (bounds.map !== 'mixed') return height
  const index = biomes.indexOf(biome)
  const distance = z - bandEdge(index, x, bounds)
  if (index === 0 || distance >= 36) return height
  const t = Math.max(0, distance / 36),
    weight = t * t * (3 - 2 * t)
  return height * weight + relief(biomes[index - 1]!, x, z) * (1 - weight)
}
export function fieldPoint(p: Point2, bounds: MapBounds): Point2 {
  if (!bounds.map) return p
  const side = Math.max(-1, Math.min(1, p[1] / 46))
  return [p[0] - side * bounds.x * 0.3, p[1] + side * bounds.z * 0.45]
}
