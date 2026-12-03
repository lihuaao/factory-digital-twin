import {
  atTime,
  bayBounds,
  contactClock,
  giveRoute,
  validPoint,
  validSegment,
  type Formation,
  type Frame,
  type MapBounds,
  type Order,
} from './battleBoard'
import {
  advanceBase,
  bases,
  startingSites,
  facilityName,
  occupancyName,
  type BaseSite,
  type BaseFrame,
  type Facility,
} from './baseMatch'
import type { Point2, Team } from './scenario'

import { productionTick, type FactoryCommand, type Line } from './fieldProduction'
import { economyTick, purchaseFacility, type Economy } from './constructionEconomy'
export type RouteCommand = Order & { unit: string }
export type FieldFrame = BaseFrame & {
  economy: Economy
  sites: BaseSite[]
  protectedUnits: Set<string>
  activity: string[]
  lines: Record<string, Line>
  orders: Record<string, string>
}
const distance = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1])
export function addFacility(
  existing: BaseSite[],
  kind: Facility,
  team: Team,
  p: Point2,
  at: number,
  bounds: MapBounds,
  initialSites: BaseSite[] = startingSites(bounds),
): BaseSite {
  if (existing.length >= 24) throw Error('本局最多新增 24 处设施')
  if (!validPoint('walkers', p, bounds)) throw Error('请选择地图内的陆地')
  if ([...initialSites, ...existing].some((s) => distance(s.p, p) < 14))
    throw Error('这里离已有设施太近，请换一个位置')
  const number = existing.length + 1
  return {
    id: `site-${number}`,
    kind,
    name: `${occupancyName[team]}${facilityName[kind]} ${number}`,
    team,
    p,
    at,
  }
}

function chooseDestination(
  unit: Formation,
  p: Point2,
  field: BaseFrame,
  sites: BaseSite[],
  bounds: MapBounds,
) {
  const other = unit.team === 'blue' ? 'red' : 'blue'
  const reachable = sites
    .filter((s) => s.kind === 'depot' && validSegment(unit.kind, p, s.p, bounds))
    .sort((a, b) => distance(p, a.p) - distance(p, b.p))
  // 驻守己方矿区可让矿车继续采集，多余编队前往其他矿区。
  const target =
    reachable.find((s) => field.occupancy[s.id] !== unit.team) ??
    sites.find((s) => s.id === bases[other].id)!
  return validSegment(unit.kind, p, target.p, bounds) ? target : undefined
}

export type FieldSnapshot = { second: number; units: Formation[]; board: Frame; field: FieldFrame }

export function* fieldSteps(
  seed: Formation[],
  extra: BaseSite[] = [],
  manual: RouteCommand[] = [],
  bounds: MapBounds = bayBounds,
  production: FactoryCommand[] = [],
) {
  let units = seed.map((u) => ({ ...u, orders: [...u.orders] }))
  let previous: FieldFrame | undefined
  const combat = contactClock(120, bounds)
  const startingRoster = new Set(seed.filter((u) => u.orders[0]!.at === 0).map((u) => u.id))
  const retiredAt = new Map<string, number>()
  const activity: string[] = [],
    tasks: Record<string, string> = {}
  const baseSites = startingSites(bounds)
  let sites = baseSites

  const report = (t: number, text: string) => {
    activity.push(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} ${text}`)
  }
  for (let t = 0; ; t++) {
    // 开局编队保留在名册内供回看；后续增援退出 30 秒后释放。
    units = units.filter((u) => {
      const retired = retiredAt.get(u.id)
      if (retired === undefined || t - retired <= 30) return true
      retiredAt.delete(u.id)
      delete tasks[u.id]
      return false
    })
    const supply = previous ? { ...previous.supply } : { blue: 0, red: 0 }
    const economy = economyTick(previous?.economy, sites, supply, previous?.occupancy ?? {}, t)
    for (const site of extra.filter((s) => s.at === t)) {
      try {
        if (!site.team || site.kind === 'hq') throw Error('建设记录缺少所属阵营或设施类型')
        addFacility(
          sites.filter((s) => !baseSites.some((b) => b.id === s.id)),
          site.kind,
          site.team,
          site.p,
          t,
          bounds,
        )
        purchaseFacility(economy, site.kind, site.team, t)
        sites = [...sites, site]
      } catch (error) {
        report(t, `${site.name}建设失败：${(error as Error).message}`)
      }
    }
    const trenches = sites.filter((s) => s.kind === 'trench')
    const protectedUnits = new Set<string>()
    for (const u of units) {
      const pos = atTime(u, t, bounds)
      if (pos && u.kind === 'walkers' && trenches.some((s) => distance([pos.x, pos.z], s.p) <= 12))
        protectedUnits.add(u.id)
    }
    const tick = combat(units, t, protectedUnits)
    for (const u of units)
      if (tick.strength[u.id] === 0 && !startingRoster.has(u.id) && !retiredAt.has(u.id))
        retiredAt.set(u.id, t)
    let standing = Object.values(tick.strength).filter(Boolean).length
    for (const id of protectedUnits) if (!tick.strength[id]) protectedUnits.delete(id)
    const state = advanceBase(
      units,
      tick,
      t,
      sites,
      previous ? { ...previous, supply } : undefined,
      bounds,
    )
    const lines: Record<string, Line> = {}
    if (!state.winner) {
      const commands = production.filter((c) => c.at === t)
      const plants = sites.filter((s) => s.kind === 'barracks' || s.kind === 'factory')
      // 手动排单优先使用本方库存。自动线优先补齐产量，同产量时先开兵营。
      const manualSites = new Set(commands.filter((c) => c.action === 'queue').map((c) => c.site))
      const hasOrder = (id: string) => manualSites.has(id) || !!previous?.lines[id]?.waiting
      plants.sort(
        (a, b) =>
          Number(hasOrder(b.id)) - Number(hasOrder(a.id)) ||
          (previous?.lines[a.id]?.produced ?? 0) - (previous?.lines[b.id]?.produced ?? 0) ||
          Number(a.kind === 'factory') - Number(b.kind === 'factory'),
      )
      for (const site of plants) {
        const prior = previous?.lines[site.id]
        const line = productionTick(site, state, standing, commands, bounds, prior)
        lines[site.id] = line
        if (line.produced === (prior?.produced ?? 0)) continue
        const team = site.team!
        const tag = site.id.replace(`${team}-camp`, '0').replace('site-', '')
        const id = `${team === 'blue' ? 'B' : 'R'}援${tag}-${line.produced}`
        units.push({
          id,
          team,
          kind: line.product,
          orders: [{ at: t, points: line.rally ? [site.p, line.rally] : [site.p] }],
        })
        if (line.rally) tasks[id] = '前往集结点'
        standing++
        tick.strength[id] = 100
        report(t, `${site.name}完成生产，${id} 出队`)
      }
      // 先执行玩家指令，手绘路线抵达后再恢复自主调度。
      const stationed = new Set<string>()
      for (const u of units) {
        if (!tick.strength[u.id]) continue
        const command = manual.find((c) => c.unit === u.id && c.at === t)
        if (command) {
          const updated = giveRoute(u, t, command.points, bounds)
          if (updated !== u) {
            u.orders = updated.orders
            tasks[u.id] = '执行手绘路线'
            continue
          }
        }
        if (u.kind !== 'walkers' && u.kind !== 'convoy') continue
        const route = u.orders.at(-1)!
        if (route.at > t) continue
        const pos = atTime(u, t, bounds)!,
          p: Point2 = [pos.x, pos.z],
          end = route.points.at(-1)!
        if (distance(p, end) > 0.1) continue
        const held = sites.find(
          (s) => s.kind === 'depot' && distance(s.p, p) <= 17 && state.occupancy[s.id] === u.team,
        )
        if (held && !stationed.has(held.id)) {
          stationed.add(held.id)
          tasks[u.id] = `驻守${held.name}`
          continue
        }
        if (tick.contacts.some((c) => c.a === u.id || c.b === u.id)) {
          tasks[u.id] = '争夺中'
          continue
        }
        const target = chooseDestination(u, p, state, sites, bounds)
        if (!target) {
          tasks[u.id] = '等待可通行路线'
          continue
        }
        tasks[u.id] = `${distance(p, target.p) < 1 ? '驻守' : '前往'}${target.name}`
        if (distance(p, target.p) >= 1) u.orders = giveRoute(u, t, [target.p], bounds).orders
      }
    }
    if (activity.length > 4) activity.splice(0, activity.length - 4)
    previous = {
      ...state,
      economy,
      lines: state.winner ? (previous?.lines ?? {}) : lines,
      sites,
      protectedUnits,
      activity: [...activity],
      orders: { ...tasks },
    }
    // 连续播放只保留近期运动指令；未来的手绘和开局指令保留在输入中。
    for (const u of units) {
      if (u.orders.length > 4 && u.orders.at(-1)!.at <= t) u.orders = u.orders.slice(-4)
    }
    yield {
      second: t,
      field: previous,
      board: tick,
      units: units.map((u) => ({ ...u })),
    } satisfies FieldSnapshot
    if (state.winner) return
  }
}

// 播放时每秒只计算新的一帧。近期回看直接取缓存，较早的时刻从部署记录确定性重放。
export function createFieldPlayback(...setup: Parameters<typeof fieldSteps>) {
  let stream = fieldSteps(...setup)
  let recent: FieldSnapshot[] = []
  return function sample(time: number): FieldSnapshot {
    if (!Number.isFinite(time)) throw Error('无效的演习时间')
    const second = Math.max(0, Math.floor(time))
    if (recent.length && second < recent[0]!.second) {
      stream = fieldSteps(...setup)
      recent = []
    }
    let last = recent.at(-1)
    while (!last || (last.second < second && !last.field.winner)) {
      const next = stream.next()
      if (next.done) throw Error('推演未生成终局帧')
      last = next.value
      recent.push(last)
      if (recent.length > 120) recent.shift()
    }
    return recent[Math.min(second, last.second) - recent[0]!.second]!
  }
}
