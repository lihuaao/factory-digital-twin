import { terrainHeight, type Point2, type Team } from './scenario'
import {
  catalog,
  formationInfo,
  supportRoles,
  type Kind,
  type FormationType,
} from './formationCatalog'
export { catalog, formationInfo } from './formationCatalog'
export type { Kind } from './formationCatalog'

import { fieldRelief, shoreOffset, type MapBounds } from './fieldMaps'
export type { MapBounds } from './fieldMaps'

export const duration = 180
export const bayBounds: MapBounds = { x: 310, z: 205 }
export const extendedBounds: MapBounds = { x: 460, z: 315 }
export function insideBounds([x, z]: Point2, bounds: MapBounds) {
  return (
    Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= bounds.x && Math.abs(z) <= bounds.z
  )
}
// Arcade formation slots. A partly depleted last member stays visible until strength reaches zero.
export function memberCount(unit: Kind | FormationType, strength = 0) {
  const count = typeof unit === 'string' ? catalog[unit].count : formationInfo(unit).count
  return Math.ceil((Math.max(0, Math.min(100, strength)) * count) / 100)
}
export type Order = { at: number; points: Point2[]; heading?: number }
export type Formation = FormationType & { id: string; team: Team; orders: Order[] }
export type Position = { x: number; z: number; y: number; heading: number }
export type Contact = { a: string; b: string }
export type BoardEvent = {
  time: number
  text: string
  kind: 'contact' | 'end' | 'leave' | 'loss' | 'fire' | 'hit' | 'ammo' | 'resupply'
  source?: string
  target?: string
}
export type Support = { logistics: boolean; command: boolean }
export type Frame = {
  contacts: Contact[]
  strength: Record<string, number>
  events: BoardEvent[]
  support?: Record<string, Support>
}
export const coast = (z: number, bounds?: MapBounds) =>
  shoreOffset(bounds) - 78 + Math.sin(z * 0.022) * 17 + Math.sin(z * 0.048 + 0.7) * 7
export const seaLevel = 0
export function elevation(x: number, z: number, bounds?: MapBounds) {
  const shore = x - coast(z, bounds)
  if (shore < 0) return Math.max(-16, shore * 0.22)
  const slope = Math.min(1, shore / 42)
  if (bounds?.map) return 0.16 * Math.min(shore, 7) + fieldRelief(x, z, bounds) * slope * slope
  return shore < 7 ? shore * 0.16 : 1.12 + (terrainHeight(x - 72, z) * 1.28 + 1.4) * slope * slope
}
export function validPoint(kind: Kind, [x, z]: Point2, bounds = bayBounds) {
  if (!insideBounds([x, z], bounds)) return false
  return kind === 'wing' || (kind === 'fleet' ? x < coast(z, bounds) - 6 : x > coast(z, bounds) + 5)
}
export function validSegment(kind: Kind, start: Point2, end: Point2, bounds = bayBounds) {
  if (!validPoint(kind, start, bounds) || !validPoint(kind, end, bounds)) return false
  const steps = Math.max(1, Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 2))
  for (let n = 0; n <= steps; n++)
    if (
      !validPoint(
        kind,
        [
          start[0] + ((end[0] - start[0]) * n) / steps,
          start[1] + ((end[1] - start[1]) * n) / steps,
        ],
        bounds,
      )
    )
      return false
  return true
}
export function atTime(unit: Formation, time: number, bounds?: MapBounds): Position | undefined {
  const order = unit.orders
    .slice()
    .reverse()
    .find((item) => item.at <= time)
  if (!order) return
  let [x, z] = order.points[0]!
  let distance = (time - order.at) * formationInfo(unit).speed
  let heading = order.heading ?? (unit.team === 'blue' ? 0 : Math.PI)
  for (const [tx, tz] of order.points.slice(1)) {
    const dx = tx - x,
      dz = tz - z,
      length = Math.hypot(dx, dz)
    if (length < 0.01) continue
    heading = Math.atan2(dx, dz)
    const f = Math.min(1, distance / length)
    x += dx * f
    z += dz * f
    if (distance <= length) break
    distance -= length
  }
  const ground = Math.max(0, elevation(x, z, bounds))
  return {
    x,
    z,
    heading,
    y: unit.kind === 'fleet' ? seaLevel + 0.4 : unit.kind === 'wing' ? ground + 25 : ground + 0.45,
  }
}
export function giveRoute(
  unit: Formation,
  time: number,
  points: Point2[],
  bounds = bayBounds,
): Formation {
  const start = atTime(unit, time, bounds)
  if (!start || !points.length) return unit
  const path: Point2[] = [[start.x, start.z], ...points]
  if (!path.every((p, i) => i === 0 || validSegment(unit.kind, path[i - 1]!, p, bounds)))
    return unit
  return {
    ...unit,
    orders: [
      ...unit.orders.filter((order) => order.at < time),
      { at: time, points: path, heading: start.heading },
    ],
  }
}
export function demo(): Formation[] {
  function group(id: string, team: Team, kind: Kind, points: Point2[]): Formation {
    return { id, team, kind, orders: [{ at: 0, points }] }
  }
  return [
    group('B-01', 'blue', 'convoy', [
      [8, 53],
      [12, 16],
      [40, -32],
      [71, -51],
    ]),
    group('R-01', 'red', 'walkers', [
      [31, 24],
      [14, 19],
      [-3, 49],
      [-24, 73],
    ]),
    group('B-02', 'blue', 'fleet', [
      [-139, 52],
      [-144, 8],
      [-163, -53],
    ]),
    group('R-02', 'red', 'fleet', [
      [-176, -53],
      [-147, 4],
      [-132, 69],
    ]),
    group('B-03', 'blue', 'wing', [
      [44, 71],
      [6, 15],
      [-25, -44],
      [-61, -115],
    ]),
    group('R-03', 'red', 'wing', [
      [54, -73],
      [10, 13],
      [-50, 67],
      [-87, 91],
    ]),
  ]
}
// A shared arcade contact radius and integer game points keep playback deterministic.
// No real weapon, sensor, ballistics or geography data enters this model.
export function contactClock(eventLimit = Infinity, bounds?: MapBounds) {
  const strength: Record<string, number> = {}
  let last = new Set<string>()
  const history: BoardEvent[] = []
  return function tick(
    formations: Formation[],
    time: number,
    protectedUnits?: ReadonlySet<string>,
  ): Frame {
    // 持续对局会移除已退出的编队，同步释放它们的耐久记录。
    if (Number.isFinite(eventLimit)) {
      const roster = new Set(formations.map((u) => u.id))
      for (const id of Object.keys(strength)) if (!roster.has(id)) delete strength[id]
    }
    const positions = formations.map((unit) => atTime(unit, time, bounds))
    const contacts: Contact[] = []
    const active = new Set<string>()
    const engaged = new Set<string>()
    formations.forEach((unit, i) => {
      if (positions[i] && strength[unit.id] === undefined) strength[unit.id] = 100
    })
    for (let i = 0; i < formations.length; i++)
      for (let j = i + 1; j < formations.length; j++) {
        const a = formations[i]!,
          b = formations[j]!,
          p = positions[i],
          q = positions[j]
        if (!p || !q || a.team === b.team || !strength[a.id] || !strength[b.id]) continue
        if (Math.hypot(p.x - q.x, p.z - q.z, p.y - q.y) > 26) continue
        const key = a.id + ' / ' + b.id
        active.add(key)
        engaged.add(a.id)
        engaged.add(b.id)
        contacts.push({ a: a.id, b: b.id })
        if (!last.has(key)) history.push({ time, kind: 'contact', text: key + ' 开始交锋' })
      }
    for (const key of last)
      if (!active.has(key)) history.push({ time, kind: 'end', text: key + ' 脱离接触' })
    // 游戏协同：42 格内同阵营、同通行域支援。补给每 5 秒恢复 1 点，交锋时暂停；
    // 通信支援每秒少损失 1 点。按本秒开始时的存活成员计算，避免遍历顺序改变结果。
    const support: Record<string, Support> = {}
    const roles = formations.map((u) => supportRoles(u, memberCount(u, strength[u.id])))
    formations.forEach((unit, i) => {
      const p = positions[i]
      if (!p || !strength[unit.id]) return
      const state = { logistics: false, command: false }
      formations.forEach((ally, j) => {
        const q = positions[j]
        if (
          !q ||
          !strength[ally.id] ||
          ally.team !== unit.team ||
          catalog[ally.kind].domain !== catalog[unit.kind].domain ||
          Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 42
        )
          return
        state.logistics ||= roles[j]!.logistics
        state.command ||= roles[j]!.command
      })
      support[unit.id] = state
      if (time > 0 && time % 5 === 0 && state.logistics && !engaged.has(unit.id))
        strength[unit.id] = Math.min(100, strength[unit.id]! + 1)
    })
    if (time > 0)
      for (const id of engaged) {
        const unit = formations.find((u) => u.id === id)!
        const before = memberCount(unit, strength[id])
        const loss = Math.max(
          1,
          (protectedUnits?.has(id) ? 2 : 3) - Number(support[id]?.command ?? false),
        )
        strength[id] = Math.max(0, strength[id]! - loss)
        const after = memberCount(unit, strength[id])
        if (strength[id] === 0) history.push({ time, kind: 'leave', text: id + ' 退出本轮' })
        else if (after < before)
          history.push({
            time,
            kind: 'loss',
            text: `${id} 减员，剩余 ${after}/${formationInfo(unit).count}`,
          })
      }
    if (history.length > eventLimit) history.splice(0, history.length - eventLimit)
    last = active
    return { contacts, strength: { ...strength }, events: history.slice(), support }
  }
}
export function makeTimeline(formations: Formation[]): Frame[] {
  const tick = contactClock()
  return Array.from({ length: duration + 1 }, (_, t) => tick(formations, t))
}
export function formatTime(t: number) {
  return `${Math.floor(t / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(t % 60)
    .toString()
    .padStart(2, '0')}`
}
