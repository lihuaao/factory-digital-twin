import { terrainHeight, type Point2, type Team } from './scenario'

export const duration = 180
export type MapBounds = { x: number; z: number }
export const bayBounds: MapBounds = { x: 310, z: 205 }
export const extendedBounds: MapBounds = { x: 460, z: 315 }
export function insideBounds([x, z]: Point2, bounds: MapBounds) {
  return (
    Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= bounds.x && Math.abs(z) <= bounds.z
  )
}
export const catalog = {
  convoy: { label: '山地车队', domain: '陆', count: 3, speed: 3.4 },
  walkers: { label: '步行兵团', domain: '陆', count: 6, speed: 2.6 },
  fleet: { label: '巡航舰队', domain: '海', count: 3, speed: 4 },
  wing: { label: '飞行中队', domain: '空', count: 3, speed: 5.2 },
} as const
export type Kind = keyof typeof catalog
export type Order = { at: number; points: Point2[] }
export type Formation = { id: string; team: Team; kind: Kind; orders: Order[] }
export type Position = { x: number; z: number; y: number; heading: number }
export type Contact = { a: string; b: string }
export type BoardEvent = { time: number; text: string; kind: 'contact' | 'end' | 'leave' }
export type Frame = { contacts: Contact[]; strength: Record<string, number>; events: BoardEvent[] }
export const coast = (z: number) => -78 + Math.sin(z * 0.022) * 17 + Math.sin(z * 0.048 + 0.7) * 7
export const seaLevel = 0
export function elevation(x: number, z: number) {
  const shore = x - coast(z)
  if (shore < 0) return Math.max(-16, shore * 0.22)
  const slope = Math.min(1, shore / 42)
  return shore < 7 ? shore * 0.16 : 1.12 + (terrainHeight(x - 72, z) * 1.28 + 1.4) * slope * slope
}
export function validPoint(kind: Kind, [x, z]: Point2, bounds = bayBounds) {
  if (!insideBounds([x, z], bounds)) return false
  return kind === 'wing' || (kind === 'fleet' ? x < coast(z) - 6 : x > coast(z) + 5)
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
export function atTime(unit: Formation, time: number): Position | undefined {
  const order = unit.orders
    .slice()
    .reverse()
    .find((item) => item.at <= time)
  if (!order) return
  let [x, z] = order.points[0]!
  let distance = (time - order.at) * catalog[unit.kind].speed
  let heading = unit.team === 'blue' ? 0 : Math.PI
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
  const ground = Math.max(0, elevation(x, z))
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
  const start = atTime(unit, time)
  if (!start || !points.length) return unit
  const path: Point2[] = [[start.x, start.z], ...points]
  if (!path.every((p, i) => i === 0 || validSegment(unit.kind, path[i - 1]!, p, bounds)))
    return unit
  return {
    ...unit,
    orders: [...unit.orders.filter((order) => order.at < time), { at: time, points: path }],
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
export function makeTimeline(formations: Formation[]): Frame[] {
  const frames: Frame[] = []
  const strength: Record<string, number> = {}
  let last = new Set<string>()
  const history: BoardEvent[] = []
  for (let time = 0; time <= duration; time++) {
    const positions = formations.map((unit) => atTime(unit, time))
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
    if (time > 0)
      for (const id of engaged) {
        strength[id] = Math.max(0, strength[id]! - 3)
        if (strength[id] === 0) history.push({ time, kind: 'leave', text: id + ' 退出本轮' })
      }
    frames.push({ contacts, strength: { ...strength }, events: history.slice() })
    last = active
  }
  return frames
}
export function formatTime(t: number) {
  return `${Math.floor(t / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(t % 60)
    .toString()
    .padStart(2, '0')}`
}
