import { coast, elevation, insideBounds, type MapBounds } from './battleBoard'
import type { BaseSite } from './baseMatch'
import type { Point2 } from './scenario'

// 教学沙盘的自动整地：不模拟土方工程、地质承载或真实工程费用。
export function facilityFootprint(kind: BaseSite['kind']) {
  return kind === 'hq'
    ? { x: 14, z: 12.5 }
    : kind === 'trench'
      ? { x: 10.5, z: 5.5 }
      : { x: 12, z: 10.5 }
}

export function validateFoundation(kind: BaseSite['kind'], p: Point2, bounds: MapBounds) {
  const size = facilityFootprint(kind)
  const shoreBuffer = terrainMargin(bounds) + 5
  // 校验整块占地而非中心点，不能让地基跨出海岸或地图边界。
  for (let z = -size.z; z <= size.z; z += size.z / 4)
    for (const x of [-size.x, size.x]) {
      const point: Point2 = [p[0] + x, p[1] + z]
      if (!insideBounds(point, bounds) || point[0] < coast(point[1], bounds) + shoreBuffer)
        throw Error('整块地基需要位于地图内的陆地，请避开海岸和地图边缘')
    }
}

export function footprintsOverlap(
  a: Pick<BaseSite, 'kind' | 'p'>,
  b: Pick<BaseSite, 'kind' | 'p'>,
) {
  const one = facilityFootprint(a.kind),
    two = facilityFootprint(b.kind)
  return (
    Math.abs(a.p[0] - b.p[0]) < one.x + two.x + 2 && Math.abs(a.p[1] - b.p[1]) < one.z + two.z + 2
  )
}

export type Foundation = {
  id: string
  x: number
  z: number
  halfX: number
  halfZ: number
  height: number
  blend: number
}
const smooth = (t: number) => t * t * (3 - 2 * t)
const terrainMargin = (bounds: MapBounds) =>
  bounds.map ? Math.max((2 * bounds.x + 100) / 320, (2 * bounds.z + 100) / 250) + 1 : 4
export function foundationWeight(pad: Foundation, x: number, z: number) {
  const distance = Math.hypot(
    Math.max(0, Math.abs(x - pad.x) - pad.halfX),
    Math.max(0, Math.abs(z - pad.z) - pad.halfZ),
  )
  return 1 - smooth(Math.min(1, distance / pad.blend))
}

export function createConstructionTerrain(bounds: MapBounds, sites: BaseSite[] = []) {
  const naturalHeight = (x: number, z: number) => elevation(x, z, bounds)
  // 留出一个地表网格的余量，防止三角面插值把坡面带入建筑边缘。
  const margin = terrainMargin(bounds)
  const foundations: Foundation[] = sites.map((site) => {
    const footprint = facilityFootprint(site.kind)
    let sum = 0
    for (const dx of [-1, 0, 1])
      for (const dz of [-1, 0, 1])
        sum += naturalHeight(site.p[0] + dx * footprint.x, site.p[1] + dz * footprint.z)
    return {
      id: site.id,
      x: site.p[0],
      z: site.p[1],
      halfX: footprint.x + margin,
      halfZ: footprint.z + margin,
      height: sum / 9,
      blend: 20,
    }
  })
  // 相邻设施共享一个水平场坪，避免重叠的挖填区域互相顶起。
  const visited = new Set<Foundation>()
  for (const start of foundations) {
    if (visited.has(start)) continue
    const connected = [start]
    visited.add(start)
    for (let i = 0; i < connected.length; i++) {
      const a = connected[i]!
      for (const b of foundations) {
        if (visited.has(b)) continue
        if (
          Math.abs(a.x - b.x) <= a.halfX + b.halfX + 3 &&
          Math.abs(a.z - b.z) <= a.halfZ + b.halfZ + 3
        ) {
          visited.add(b)
          connected.push(b)
        }
      }
    }
    const height = connected.reduce((sum, p) => sum + p.height, 0) / connected.length
    for (const pad of connected) {
      pad.height = height
      let cut = 0
      for (const dx of [-1, 1])
        for (const dz of [-1, 1])
          cut = Math.max(
            cut,
            Math.abs(naturalHeight(pad.x + dx * pad.halfX, pad.z + dz * pad.halfZ) - height),
          )
      pad.blend = Math.max(20, cut * 3)
    }
  }
  function grading(x: number, z: number) {
    // 土坡在海岸前收口，不改变海平面和通行边界。
    const shoreWeight = smooth(Math.max(0, Math.min(1, (x - coast(z, bounds)) / 5)))
    if (!shoreWeight) return { weight: 0, height: 0 }
    let weight = 0,
      height = 0,
      total = 0
    for (const pad of foundations) {
      const w = foundationWeight(pad, x, z)
      if (w === 1) return { weight: shoreWeight, height: pad.height }
      if (w === 0) continue
      weight = Math.max(weight, w)
      const influence = (w / (1 - w)) ** 2
      height += pad.height * influence
      total += influence
    }
    return { weight: weight * shoreWeight, height: total ? height / total : 0 }
  }
  return {
    foundations,
    grading,
    heightAt(x: number, z: number) {
      const g = grading(x, z)
      return naturalHeight(x, z) * (1 - g.weight) + g.height * g.weight
    },
    cleared(x: number, z: number, radius = 0) {
      return foundations.some(
        (p) => Math.abs(x - p.x) < p.halfX + radius + 2 && Math.abs(z - p.z) < p.halfZ + radius + 2,
      )
    },
  }
}
export type ConstructionTerrain = ReturnType<typeof createConstructionTerrain>
