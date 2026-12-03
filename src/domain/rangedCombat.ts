import {
  atTime,
  memberCount,
  type Formation,
  type Frame,
  type MapBounds,
  type Position,
} from './battleBoard'
import { supportRoles } from './formationCatalog'
import { armament, targetDomain, type Projectile, type TargetDomain } from './weaponRules'
import type { Team } from './scenario'

export type CombatTarget = { id: string; team: Team; domain: TargetDomain; p: Position }
export type Shot = {
  id: string
  time: number
  source: string
  target: string
  slot: number
  from: Position
  to: Position
  projectile: Projectile
  damage: number
}
export type Engagement = { source: string; target: string; distance: number; range: number }
export type RangedFrame = Frame & { shots: Shot[]; engagements: Engagement[] }
export const targetDistance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z)

// 一秒一步，先锁定本步开始时的存活成员，统一结算伤害；冷却跨目标保留。
export function rangedClock(bounds: MapBounds, initial: Record<string, number> = {}) {
  const health = { ...initial },
    ready = new Map<string, number>()
  const history: Frame['events'] = []
  let previous = new Set<string>(),
    recentShots: Shot[] = []
  return (
    units: Formation[],
    time: number,
    structures: CombatTarget[] = [],
    protectedUnits = new Set<string>(),
  ): RangedFrame => {
    const placed = units.flatMap((u) => {
      const p = atTime(u, time, bounds)
      if (!p) return []
      health[u.id] ??= 100
      return health[u.id] > 0 ? [{ ...u, p }] : []
    })
    const targets: CombatTarget[] = [
      ...placed.map((u) => ({ id: u.id, team: u.team, domain: targetDomain(u), p: u.p })),
      ...structures.filter((s) => (health[s.id] ?? 0) > 0),
    ]
    const damage: Record<string, number> = {},
      support: NonNullable<Frame['support']> = {}
    const engagements: Engagement[] = [],
      contacts = new Map<string, Frame['contacts'][number]>()
    const active = new Set<string>(),
      shots: Shot[] = []
    for (const unit of placed) {
      const state = { logistics: false, command: false }
      for (const ally of placed) {
        if (
          ally.team !== unit.team ||
          targetDomain(ally) !== targetDomain(unit) ||
          targetDistance(ally.p, unit.p) > 60
        )
          continue
        const roles = supportRoles(ally, memberCount(ally, health[ally.id]))
        state.logistics ||= roles.logistics
        state.command ||= roles.command
      }
      support[unit.id] = state
    }
    for (const unit of placed) {
      const enemies = targets
        .filter((e) => e.team !== unit.team)
        .sort(
          (a, b) =>
            targetDistance(unit.p, a.p) - targetDistance(unit.p, b.p) || a.id.localeCompare(b.id),
        )
      for (const gun of armament(unit, health[unit.id])) {
        const enemy = enemies.find((e) => {
          const d = targetDistance(unit.p, e.p)
          return gun.targets.includes(e.domain) && d >= gun.minRange && d <= gun.range
        })
        if (!enemy) continue
        const pair = [unit.id, enemy.id].sort().join(' / ')
        active.add(pair)
        contacts.set(pair, { a: unit.id, b: enemy.id })
        if (!engagements.some((e) => e.source === unit.id && e.target === enemy.id))
          engagements.push({
            source: unit.id,
            target: enemy.id,
            distance: targetDistance(unit.p, enemy.p),
            range: gun.range,
          })
        const key = `${unit.id}:${gun.slot}`
        if (time === 0 || time < (ready.get(key) ?? 0)) continue
        ready.set(key, time + gun.interval)
        const loss = Math.max(
          1,
          gun.damage - Number(!!support[enemy.id]?.command) - Number(protectedUnits.has(enemy.id)),
        )
        damage[enemy.id] = (damage[enemy.id] ?? 0) + loss
        shots.push({
          id: `${time}:${key}`,
          time,
          source: unit.id,
          target: enemy.id,
          slot: gun.slot,
          from: { ...unit.p },
          to: { ...enemy.p },
          projectile: gun.projectile,
          damage: loss,
        })
      }
    }
    for (const pair of active)
      if (!previous.has(pair))
        history.push({ time, kind: 'contact', text: `${pair} 进入射程，远程交火` })
    for (const pair of previous)
      if (!active.has(pair)) history.push({ time, kind: 'end', text: `${pair} 脱离火力范围` })
    for (const [id, loss] of Object.entries(damage)) {
      const before = health[id]!
      health[id] = Math.max(0, before - loss)
      const unit = units.find((u) => u.id === id)
      if (!health[id])
        history.push({ time, kind: 'leave', text: `${id} ${unit ? '退出本轮' : '基地被摧毁'}` })
      else if (unit && memberCount(unit, before) > memberCount(unit, health[id]))
        history.push({
          time,
          kind: 'loss',
          text: `${id} 减员，剩余 ${memberCount(unit, health[id])}`,
        })
    }
    const involved = new Set(engagements.flatMap((e) => [e.source, e.target]))
    if (time > 0 && time % 5 === 0)
      for (const unit of placed) {
        if (health[unit.id] && support[unit.id]?.logistics && !involved.has(unit.id))
          health[unit.id] = Math.min(100, health[unit.id]! + 1)
      }
    previous = active
    recentShots = [...recentShots.filter((s) => time - s.time < 2), ...shots]
    return {
      strength: { ...health },
      contacts: [...contacts.values()],
      events: history.slice(-100),
      support,
      shots: recentShots,
      engagements,
    }
  }
}
