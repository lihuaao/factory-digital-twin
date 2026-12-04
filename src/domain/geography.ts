import type { Point2 } from './scenario'
import { metersPerSceneUnit } from './modelScale'

export interface GeoAnchor {
  longitude: number
  latitude: number
  metersPerUnit: number
}

// 虚构沙盘的演示映射，不是测绘配准。x 向东、z 向南，仅用于局部叠加显示。
// 选用能同时看到海岸、港区与丘陵的演示位置，避免默认近景全部落在海面。
export const demoAnchor: GeoAnchor = {
  longitude: 122.1,
  latitude: 30.005,
  metersPerUnit: metersPerSceneUnit,
}
const metersPerDegree = (Math.PI * 6378137) / 180

export function toGeographic([x, z]: Point2, anchor = demoAnchor): Point2 {
  return [
    anchor.longitude +
      (x * anchor.metersPerUnit) / (metersPerDegree * Math.cos((anchor.latitude * Math.PI) / 180)),
    anchor.latitude - (z * anchor.metersPerUnit) / metersPerDegree,
  ]
}

export function fromGeographic([longitude, latitude]: Point2, anchor = demoAnchor): Point2 {
  // 跨越日期变更线时取最短经差；远离演示区域的位置仍由业务边界拒绝。
  const delta = ((longitude - anchor.longitude + 540) % 360) - 180
  return [
    (delta * metersPerDegree * Math.cos((anchor.latitude * Math.PI) / 180)) / anchor.metersPerUnit,
    ((anchor.latitude - latitude) * metersPerDegree) / anchor.metersPerUnit,
  ]
}
