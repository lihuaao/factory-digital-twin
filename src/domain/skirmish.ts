import {
  atTime,
  bayBounds,
  coast,
  elevation,
  giveRoute,
  validPoint,
  validSegment,
  type Formation,
  type MapBounds,
} from './battleBoard'
import { deploymentType, type Profile } from './formationCatalog'
import { armament, attackEnvelope, targetDomain } from './weaponRules'
import { rangedClock, targetDistance, type CombatTarget, type RangedFrame } from './rangedCombat'
import { startingSites, type BaseSite, type Occupancy } from './baseMatch'
import { addFacility, type FieldFrame } from './fieldSimulation'
import { economyTick, purchaseFacility } from './constructionEconomy'
import { mineOre } from './oreEconomy'
import { productionTick, type Line } from './fieldProduction'
import type { Point2, Team } from './scenario'
import { ammunitionSummary } from './combatStatus'

export const skirmishDuration = 240
export type TacticalCommand = {
  at: number
  ids: string[]
  action: 'attack' | 'hold' | 'move'
  point?: Point2
}
export type SkirmishFrame = {
  second: number
  units: Formation[]
  board: RangedFrame
  field: FieldFrame
  tasks: Record<string, string>
  winner: Team | 'draw' | null
}

// 沿用现有地图地形，战线集中在可观察的沿岸区域；大地图不同比例放大武器射程。
export function battleCenter(bounds: MapBounds): Point2 {
  return [bounds.map ? coast(0, bounds) + 145 : 45, 0]
}
export function skirmishDemo(bounds = bayBounds): Formation[] {
  const [cx] = battleCenter(bounds)
  const lineup: { profile: Profile; x: number; z: number }[] = [
    { profile: 'armor', x: 0, z: 94 },
    { profile: 'armor', x: 58, z: 108 },
    { profile: 'mechanized', x: -38, z: 73 },
    { profile: 'mountain', x: 35, z: 68 },
    { profile: 'artillery', x: 20, z: 151 },
    { profile: 'rocketArtillery', x: 75, z: 163 },
    { profile: 'airDefense', x: -15, z: 125 },
    { profile: 'logistics', x: 53, z: 149 },
    { profile: 'information', x: -40, z: 146 },
    { profile: 'escort', x: -215, z: 109 },
    { profile: 'fighters', x: -85, z: 88 },
    { profile: 'aviation', x: 100, z: 84 },
    { profile: 'rocket', x: 105, z: 177 },
  ]
  return (['blue', 'red'] as const).flatMap((team) =>
    lineup.map(({ profile, x, z }, i) => ({
      ...deploymentType(profile),
      id: `${team === 'blue' ? 'B' : 'R'}-${String(i + 1).padStart(2, '0')}`,
      team,
      orders: [{ at: 0, points: [[cx + x, team === 'blue' ? z : -z] as Point2] }],
    })),
  )
}

export function createSkirmishPlayback(
  bounds = bayBounds,
  commands: TacticalCommand[] = [],
  seed = skirmishDemo(bounds),
  construction: BaseSite[] = [],
) {
  const [cx] = battleCenter(bounds)
  const initialSites = startingSites(bounds).map((s) =>
    s.kind === 'hq' ? { ...s, p: [cx + 75, s.team === 'blue' ? 192 : -192] as Point2 } : s,
  )
  let sites = initialSites
  const hqs: CombatTarget[] = sites
    .filter((s) => s.kind === 'hq')
    .map((s) => ({
      id: s.id,
      team: s.team!,
      domain: 'land',
      p: { x: s.p[0], z: s.p[1], y: Math.max(0, elevation(...s.p, bounds)), heading: 0 },
    }))
  const combat = rangedClock(bounds, { 'blue-hq': 300, 'red-hq': 300 })
  const units = seed.map((u) => ({ ...u, orders: structuredClone(u.orders) }))
  const frames: SkirmishFrame[] = [],
    modes = new Map<string, TacticalCommand>(),
    tasks: Record<string, string> = {}
  let winner: SkirmishFrame['winner'] = null
  function route(unit: Formation, time: number, dest: Point2) {
    const p = atTime(unit, time, bounds)!
    // 保留海陆通行边界；跨岸目标先向本域最近的海岸位置接近。
    let end: Point2 = [
      Math.max(-bounds.x + 10, Math.min(bounds.x - 10, dest[0])),
      Math.max(-bounds.z + 10, Math.min(bounds.z - 10, dest[1])),
    ]
    if (unit.kind === 'fleet') end = [Math.min(end[0], coast(end[1], bounds) - 28), end[1]]
    else if (unit.kind !== 'wing') end = [Math.max(end[0], coast(end[1], bounds) + 28), end[1]]
    if (!validSegment(unit.kind, [p.x, p.z], end, bounds)) {
      const corridor: Point2 = [
        unit.kind === 'fleet' ? coast(0, bounds) - 55 : coast(0, bounds) + 55,
        p.z,
      ]
      if (validSegment(unit.kind, [p.x, p.z], corridor, bounds)) end = corridor
      else end = [p.x, p.z]
    }
    unit.orders = giveRoute(unit, time, [end], bounds).orders
    if (unit.orders.length > 3) unit.orders = unit.orders.slice(-3)
  }
  return (time: number): SkirmishFrame => {
    if (!Number.isFinite(time)) throw Error('无效的对战时间')
    const second = Math.min(skirmishDuration, Math.max(0, Math.floor(time)))
    while (frames.length <= second && !winner) {
      const t = frames.length
      const previous = frames.at(-1)?.field
      const supply = previous ? { ...previous.supply } : { blue: 0, red: 0 }
      const economy = economyTick(previous?.economy, sites, supply, previous?.occupancy ?? {}, t)
      for (const site of construction.filter((s) => s.at === t)) {
        try {
          if (!site.team || site.kind === 'hq') throw Error('无效的建设记录')
          addFacility(
            sites.filter((s) => !initialSites.some((b) => b.id === s.id)),
            site.kind,
            site.team,
            site.p,
            t,
            bounds,
            initialSites,
          )
          purchaseFacility(economy, site.kind, site.team, t)
          sites = [...sites, site]
        } catch (error) {
          economy.activity.push({
            time: t,
            team: site.team ?? 'blue',
            text: `${site.name}建设失败：${(error as Error).message}`,
          })
        }
      }
      const board = combat(units, t, hqs)
      const alive = units.filter((u) => board.strength[u.id] && atTime(u, t, bounds))
      const occupancy: Record<string, Occupancy> = Object.fromEntries(
        sites.map((site) => {
          const near = alive.filter(
            (u) =>
              u.kind !== 'wing' &&
              u.kind !== 'fleet' &&
              targetDistance(atTime(u, t, bounds)!, {
                x: site.p[0],
                z: site.p[1],
                y: 0,
                heading: 0,
              }) <= 17,
          )
          const blue = near.some((u) => u.team === 'blue'),
            red = near.some((u) => u.team === 'red')
          return [site.id, blue && red ? 'contested' : blue ? 'blue' : red ? 'red' : 'neutral']
        }),
      )
      const miners: FieldFrame['miners'] = {}
      for (const site of sites.filter((s) => s.kind === 'refinery' && s.team)) {
        const miner = mineOre(site, sites, occupancy, bounds, previous?.miners[site.id])
        miners[site.id] = miner
        supply[site.team!] += miner.delivered
      }
      const lines: Record<string, Line> = {}
      const activity: string[] = []
      for (const site of sites.filter((s) => s.kind === 'barracks' || s.kind === 'factory')) {
        const prior = previous?.lines[site.id]
        const line = productionTick(
          site,
          { supply, occupancy, miners, hp: { blue: 100, red: 100 }, winner: null },
          alive.length,
          [],
          bounds,
          prior,
        )
        lines[site.id] = line
        if (line.produced === (prior?.produced ?? 0)) continue
        const unit: Formation = {
          id: `${site.team === 'blue' ? 'B' : 'R'}援-${site.id}-${line.produced}`,
          team: site.team!,
          ...deploymentType(site.kind === 'barracks' ? 'mountain' : 'armor'),
          orders: [{ at: t, points: [site.p] }],
        }
        units.push(unit)
        alive.push(unit)
        board.strength[unit.id] = 100
        board.ammunition[unit.id] = armament(unit).map((g) => ({
          slot: g.slot,
          model: g.model,
          capacity: g.capacity,
          remaining: g.capacity,
          spent: 0,
          resupplied: 0,
          readyAt: 0,
          active: true,
        }))
        activity.push(`${site.name}增援出队`)
      }
      const present: CombatTarget[] = [
        ...alive.map((u) => ({
          id: u.id,
          team: u.team,
          domain: targetDomain(u),
          p: atTime(u, t, bounds)!,
        })),
        ...hqs.filter((h) => board.strength[h.id]),
      ]
      for (const command of commands.filter((c) => c.at === t))
        for (const id of command.ids) modes.set(id, command)
      for (const u of alive) {
        const p = atTime(u, t, bounds)!,
          mode = modes.get(u.id)
        if (mode?.action === 'hold') {
          route(u, t, [p.x, p.z])
          tasks[u.id] = '原地警戒 · 自动射击'
          continue
        }
        if (
          mode?.action === 'move' &&
          mode.point &&
          Math.hypot(p.x - mode.point[0], p.z - mode.point[1]) > 2
        ) {
          route(u, t, mode.point)
          tasks[u.id] = '执行移动指令'
          continue
        }
        const guns = attackEnvelope(u, board.strength[u.id])
        if (guns.range && ammunitionSummary(board.ammunition[u.id] ?? []).remaining === 0) {
          route(u, t, [p.x, p.z])
          tasks[u.id] = '弹药耗尽 · 等待补给'
          continue
        }
        if (!guns.range) {
          const ally = alive
            .filter(
              (a) =>
                a.team === u.team && a.id !== u.id && attackEnvelope(a, board.strength[a.id]).range,
            )
            .sort(
              (a, b) =>
                targetDistance(p, atTime(a, t, bounds)!) - targetDistance(p, atTime(b, t, bounds)!),
            )[0]
          const q = ally && atTime(ally, t, bounds)
          route(u, t, q ? [q.x, q.z + (u.team === 'blue' ? 35 : -35)] : [p.x, p.z])
          tasks[u.id] = '后方保障 · 不主动攻击'
          continue
        }
        const enemy = present
          .filter(
            (e) =>
              e.team !== u.team &&
              attackEnvelope(u, board.strength[u.id], e.domain, board.ammunition[u.id]).range,
          )
          .sort(
            (a, b) => targetDistance(p, a.p) - targetDistance(p, b.p) || a.id.localeCompare(b.id),
          )[0]
        if (!enemy) {
          route(u, t, [p.x, p.z])
          tasks[u.id] = '警戒 · 无适配目标'
          continue
        }
        const d = targetDistance(p, enemy.p),
          envelope = attackEnvelope(u, board.strength[u.id], enemy.domain, board.ammunition[u.id])
        const standOff = Math.max(envelope.minRange + 10, envelope.range * 0.88)
        if (d <= envelope.range * 0.96 && d >= envelope.minRange + 4) {
          route(u, t, [p.x, p.z])
          tasks[u.id] = `保持射距 · ${enemy.id}`
        } else {
          const dx = d > 0.01 ? (p.x - enemy.p.x) / d : 0,
            dz = d > 0.01 ? (p.z - enemy.p.z) / d : u.team === 'blue' ? 1 : -1
          route(u, t, [enemy.p.x + dx * standOff, enemy.p.z + dz * standOff])
          tasks[u.id] = d < envelope.minRange + 4 ? '后撤拉开射距' : `攻击推进 · ${enemy.id}`
        }
      }
      const fighting = (team: Team) =>
        alive.some((u) => u.team === team && attackEnvelope(u, board.strength[u.id]).range > 0)
      const blueLost = board.strength['blue-hq'] === 0 || !fighting('blue'),
        redLost = board.strength['red-hq'] === 0 || !fighting('red')
      if (blueLost || redLost) winner = blueLost && redLost ? 'draw' : blueLost ? 'red' : 'blue'
      else if (t === skirmishDuration) {
        const score = (team: Team) =>
          (board.strength[`${team}-hq`] ?? 0) +
          alive.filter((u) => u.team === team).reduce((sum, u) => sum + board.strength[u.id]!, 0)
        const gap = score('blue') - score('red')
        winner = gap === 0 ? 'draw' : gap > 0 ? 'blue' : 'red'
      }
      const field: FieldFrame = {
        sites,
        hp: {
          blue: Math.ceil(board.strength['blue-hq']! / 3),
          red: Math.ceil(board.strength['red-hq']! / 3),
        },
        supply,
        economy,
        occupancy,
        miners,
        lines,
        protectedUnits: new Set(),
        activity,
        orders: { ...tasks },
        winner,
      }
      frames.push({
        second: t,
        units: units.map((u) => ({ ...u, orders: [...u.orders] })),
        board,
        field,
        tasks: { ...tasks },
        winner,
      })
    }
    return frames[Math.min(second, frames.length - 1)]!
  }
}

export function canMove(unit: Formation, time: number, point: Point2, bounds: MapBounds) {
  const p = atTime(unit, time, bounds)
  return (
    !!p &&
    validPoint(unit.kind, point, bounds) &&
    validSegment(unit.kind, [p.x, p.z], point, bounds)
  )
}
