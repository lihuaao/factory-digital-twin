import {
  atTime,
  bayBounds,
  catalog,
  duration,
  extendedBounds,
  validPoint,
  validSegment,
  type Formation,
  type Kind,
} from './battleBoard'
import type { Script } from './harborMatch'
import type { Point2 } from './scenario'
import { formationInfo, formationProfiles, isProfile, type Profile } from './formationCatalog'
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const point = (v: unknown): v is Point2 =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
export function readScript(raw: string): Script {
  if (raw.length > 600000) throw Error('剧本超过大小限制')
  const value: unknown = JSON.parse(raw)
  if (
    !object(value) ||
    value.version !== 1 ||
    !['harbor', 'headland'].includes(String(value.map)) ||
    typeof value.expanded !== 'boolean' ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.length > 60 ||
    !Array.isArray(value.formations) ||
    value.formations.length > 32 ||
    !value.formations.length
  )
    throw Error('无法识别剧本版本或地图')
  const bounds = value.expanded ? extendedBounds : bayBounds,
    ids = new Set<string>()
  const formations: Formation[] = value.formations.map((u: unknown) => {
    if (
      !object(u) ||
      typeof u.id !== 'string' ||
      !/^(B|R)-\d{2,4}$/.test(u.id) ||
      ids.has(u.id) ||
      u.team !== (u.id.startsWith('B') ? 'blue' : 'red') ||
      typeof u.kind !== 'string' ||
      !Object.hasOwn(catalog, u.kind) ||
      !Array.isArray(u.orders) ||
      !u.orders.length ||
      u.orders.length > 181
    )
      throw Error('编队或命令无效')
    ids.add(u.id)
    const kind = u.kind as Kind
    if (
      u.profile !== undefined &&
      (!isProfile(u.profile) || formationProfiles[u.profile].kind !== kind)
    )
      throw Error('编队模板与通行类型不匹配')
    const profile = u.profile as Profile | undefined
    let last = -1
    const orders = u.orders.map((o: unknown) => {
      if (
        !object(o) ||
        typeof o.at !== 'number' ||
        !Number.isInteger(o.at) ||
        o.at <= last ||
        o.at > duration ||
        !Array.isArray(o.points) ||
        !o.points.length ||
        o.points.length > 128 ||
        !o.points.every(point)
      )
        throw Error('路线时间或节点无效')
      const pts = o.points as Point2[]
      if (
        !pts.every(
          (p, i) =>
            validPoint(kind, p, bounds) && (!i || validSegment(kind, pts[i - 1]!, p, bounds)),
        )
      )
        throw Error('路线超出可通行区域')
      last = o.at
      return { at: o.at, points: pts }
    })
    return {
      id: u.id,
      team: u.team as Formation['team'],
      kind,
      ...(profile ? { profile } : {}),
      orders,
    }
  })
  return {
    version: 1,
    map: value.map as Script['map'],
    name: value.name.trim(),
    expanded: value.expanded,
    formations,
  }
}
export type StampMember = { kind: Kind; profile?: Profile; offset: Point2 }
export function makeStamp(units: Formation[], time: number): StampMember[] {
  const items = units.flatMap((u) => {
    const p = atTime(u, time)
    return p ? [{ kind: u.kind, profile: u.profile, p }] : []
  })
  if (!items.length) return []
  const a = items[0]!.p
  return items.map(({ kind, profile, p }) => ({
    kind,
    ...(profile ? { profile } : {}),
    offset: [p.x - a.x, p.z - a.z],
  }))
}
export function deploy(
  s: Script,
  team: Formation['team'],
  members: StampMember[],
  anchor: Point2,
  time: number,
) {
  if (s.formations.length + members.length > 32) throw Error('本图最多容纳 32 支编队')
  const bounds = s.expanded ? extendedBounds : bayBounds
  let index = Math.max(
    0,
    ...s.formations.filter((u) => u.team === team).map((u) => Number(u.id.slice(2))),
  )
  const added = members.map(({ kind, profile, offset }): Formation => {
    if (profile !== undefined && (!isProfile(profile) || formationProfiles[profile].kind !== kind))
      throw Error('编队模板与通行类型不匹配')
    const p: Point2 = [anchor[0] + offset[0], anchor[1] + offset[1]]
    if (!validPoint(kind, p, bounds))
      throw Error(`${formationInfo({ kind, profile }).label}的位置不在可通行区域`)
    return {
      id: `${team === 'blue' ? 'B' : 'R'}-${String(++index).padStart(2, '0')}`,
      team,
      kind,
      ...(profile ? { profile } : {}),
      orders: [{ at: time, points: [p] }],
    }
  })
  return { ...s, formations: [...s.formations, ...added] }
}
