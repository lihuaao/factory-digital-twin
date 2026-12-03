import {
  atTime,
  memberCount,
  type Formation,
  type Frame,
  type MapBounds,
  type Position,
} from './battleBoard'
import { formationInfo, supportRoles, type ModelKind } from './formationCatalog'
import { ammunitionSummary, damageDescription, type Ammunition } from './combatStatus'
import { memberPosition } from './formationLayout'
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
export type Casualty = {
  id: string
  unit: string
  slot: number
  model: ModelKind
  time: number
  p: Position
}
export type Hit = { time: number; damage: number; total: number }
export type RangedFrame = Frame & {
  shots: Shot[]
  engagements: Engagement[]
  ammunition: Record<string, Ammunition[]>
  hits: Record<string, Hit>
  casualties: Casualty[]
}
export const targetDistance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z)

// 一秒一步，先锁定本步开始时的存活成员，统一结算伤害；冷却跨目标保留。
export function rangedClock(bounds: MapBounds, initial: Record<string, number> = {}) {
  const health = { ...initial },
    stocks: Record<string, Ammunition[]> = {},
    hits: Record<string, Hit> = {}
  const casualties: Casualty[] = []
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
      stocks[u.id] ??= armament(u).map((gun) => ({
        slot: gun.slot,
        model: gun.model,
        capacity: gun.capacity,
        remaining: gun.capacity,
        spent: 0,
        resupplied: 0,
        readyAt: 0,
        active: true,
      }))
      for (const stock of stocks[u.id]!) stock.active = stock.slot < memberCount(u, health[u.id])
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
        const stock = stocks[unit.id]!.find((s) => s.slot === gun.slot)!
        if (!stock.remaining) continue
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
        if (time === 0 || time < stock.readyAt) continue
        stock.readyAt = time + gun.interval
        stock.remaining--
        stock.spent++
        const loss = Math.max(
          1,
          gun.damage - Number(!!support[enemy.id]?.command) - Number(protectedUnits.has(enemy.id)),
        )
        damage[enemy.id] = (damage[enemy.id] ?? 0) + loss
        const targetUnit = placed.find((u) => u.id === enemy.id)
        shots.push({
          id: `${time}:${key}`,
          time,
          source: unit.id,
          target: enemy.id,
          slot: gun.slot,
          from: memberPosition(unit, unit.p, gun.slot),
          to: targetUnit
            ? memberPosition(
                targetUnit,
                enemy.p,
                Math.max(
                  0,
                  memberCount(targetUnit, health[enemy.id]! - damage[enemy.id]! + loss) - 1,
                ),
              )
            : { ...enemy.p },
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
    for (const unit of placed) {
      const fired = shots.filter((s) => s.source === unit.id)
      if (!fired.length) continue
      const ammo = ammunitionSummary(stocks[unit.id]!)
      history.push({
        time,
        kind: 'fire',
        source: unit.id,
        text: `${unit.id} 向 ${[...new Set(fired.map((s) => s.target))].join('、')} 射击 · 消耗 ${fired.length} 份 · 余弹 ${ammo.remaining}`,
      })
      if (
        ammo.remaining === 0 ||
        (ammo.remaining <= ammo.capacity * 0.25 &&
          ammo.remaining + fired.length > ammo.capacity * 0.25)
      )
        history.push({
          time,
          kind: 'ammo',
          source: unit.id,
          text: `${unit.id} ${ammo.remaining ? '弹药不足 25%' : '弹药耗尽，停止射击'} · 等待后勤补给`,
        })
    }
    for (const [id, loss] of Object.entries(damage)) {
      const before = health[id]!
      health[id] = Math.max(0, before - loss)
      const unit = units.find((u) => u.id === id)
      hits[id] = {
        time,
        damage: Math.min(before, loss),
        total: (hits[id]?.total ?? 0) + Math.min(before, loss),
      }
      if (unit) {
        for (let slot = memberCount(unit, health[id]); slot < memberCount(unit, before); slot++)
          casualties.push({
            id: `${id}:${slot}`,
            unit: id,
            slot,
            model: formationInfo(unit).members[slot]!,
            time,
            p: memberPosition(unit, atTime(unit, time, bounds)!, slot),
          })
        for (const stock of stocks[id]!) stock.active = stock.slot < memberCount(unit, health[id])
      }
      history.push({
        time,
        kind: 'hit',
        target: id,
        text: `${id} 被击中 · 耐久 −${Math.min(before, loss)} → ${health[id]}${unit ? `% · ${damageDescription(unit, health[id])}` : ' 点'}`,
      })
      if (!health[id])
        history.push({
          time,
          kind: 'leave',
          target: id,
          text: `${id} ${unit ? '退出本轮' : '基地被摧毁'}`,
        })
      else if (unit && memberCount(unit, before) > memberCount(unit, health[id]))
        history.push({
          time,
          kind: 'loss',
          target: id,
          text: `${id} 减员，剩余 ${memberCount(unit, health[id])}`,
        })
    }
    const involved = new Set(engagements.flatMap((e) => [e.source, e.target]))
    for (const unit of placed) {
      // 补给必须由结算后仍存活的后勤提供；允许随队补给，库存为教学简化的无限来源。
      const supplied =
        !!health[unit.id] &&
        placed.some(
          (ally) =>
            ally.team === unit.team &&
            targetDomain(ally) === targetDomain(unit) &&
            targetDistance(ally.p, unit.p) <= 60 &&
            supportRoles(ally, memberCount(ally, health[ally.id])).logistics,
        )
      support[unit.id]!.logistics = supplied
      if (!supplied || time === 0) continue
      if (time % 5 === 0 && !involved.has(unit.id))
        // 仅维修存活成员，已经倒地/损毁的成员不会随耐久回复而复活。
        health[unit.id] = Math.min(
          Math.floor((memberCount(unit, health[unit.id]) * 100) / formationInfo(unit).count),
          health[unit.id]! + 1,
        )
      if (time % 10 !== 0) continue
      let added = 0
      for (const stock of stocks[unit.id]!.filter((s) => s.active)) {
        const amount = Math.min(stock.capacity - stock.remaining, Math.ceil(stock.capacity * 0.2))
        stock.remaining += amount
        stock.resupplied += amount
        added += amount
      }
      if (added)
        history.push({
          time,
          kind: 'resupply',
          source: unit.id,
          text: `${unit.id} 后勤补弹 +${added} 份 · 余弹 ${ammunitionSummary(stocks[unit.id]!).remaining}`,
        })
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
      ammunition: Object.fromEntries(
        Object.entries(stocks).map(([id, ammo]) => [id, ammo.map((s) => ({ ...s }))]),
      ),
      hits: structuredClone(hits),
      casualties: [...casualties],
    }
  }
}
