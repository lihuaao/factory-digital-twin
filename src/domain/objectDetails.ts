import {
  atTime,
  formationInfo,
  memberCount,
  type Formation,
  type Frame,
  type MapBounds,
} from './battleBoard'
import { facilityName, occupancyName } from './baseMatch'
import type { FieldFrame } from './fieldSimulation'
import { holdCapacity, minerPhase } from './oreEconomy'
import type { RangedFrame } from './rangedCombat'
import { ammunitionSummary, damageDescription } from './combatStatus'
import type { Point2 } from './scenario'

export type Inspection = { kind: 'unit' | 'site'; id: string }
export type ObjectDetails = {
  id: string
  name: string
  category: string
  side: string
  activity: string
  position: Point2
  rows: { label: string; value: string }[]
}
export type DetailSnapshot = {
  formations: Formation[]
  frame: Frame
  base?: FieldFrame
  combat?: RangedFrame
  tasks?: Record<string, string>
  time: number
  bounds: MapBounds
}

// 卡片只读取当前回放快照，回退、搬移、生产和减员后不会保留旧状态。
export function objectDetails(
  selection: Inspection,
  state: DetailSnapshot,
): ObjectDetails | undefined {
  if (selection.kind === 'site') {
    const field = state.base
    const site = field?.sites.find((s) => s.id === selection.id)
    if (!field || !site || site.at > state.time) return
    const control = field.occupancy[site.id] ?? 'neutral'
    const line = field.lines[site.id]
    const miner = field.miners[site.id]
    const rows = [{ label: '现场控制', value: occupancyName[control] }]
    let activity = field.economy.production[site.id] ?? line?.status ?? '等待状态更新'
    if (site.kind === 'hq' && site.team) {
      const hp = field.hp[site.team]
      activity =
        hp === 0
          ? '基地已失守'
          : control === 'contested' || (control !== 'neutral' && control !== site.team)
            ? '基地遭到争夺'
            : '指挥与后勤保障'
      rows.push(
        { label: '基地耐久', value: `${hp} / 100` },
        { label: '采矿物资', value: String(field.supply[site.team]) },
      )
    } else if (site.kind === 'refinery') {
      activity = miner ? `矿车${minerPhase[miner.phase]}` : '等待矿车调度'
      if (miner)
        rows.push(
          { label: '矿车载货', value: `${miner.cargo} / ${holdCapacity}` },
          {
            label: '目标矿区',
            value: field.sites.find((s) => s.id === miner.goal)?.name ?? '尚未分配',
          },
        )
    } else if (site.kind === 'depot') {
      const loading = Object.values(field.miners).filter(
        (m) => m.goal === site.id && m.phase === 'loading',
      ).length
      activity =
        control === 'contested'
          ? '矿区争夺中'
          : loading
            ? `${loading} 辆矿车正在采集`
            : '等待矿车采集'
    } else if (site.kind === 'trench') {
      activity = '为附近步兵提供掩护'
    }
    if (line)
      rows.push(
        { label: '已产编队', value: `${line.produced} 队` },
        { label: '待生产订单', value: `${line.waiting} 单${line.auto ? ' · 自动生产开启' : ''}` },
      )
    return {
      id: site.id,
      name: site.name,
      category: site.kind === 'hq' ? '大本营' : facilityName[site.kind],
      side: occupancyName[site.team ?? 'neutral'],
      activity,
      position: site.p,
      rows,
    }
  }
  const unit = state.formations.find((u) => u.id === selection.id)
  const position = unit && atTime(unit, state.time, state.bounds)
  if (!unit || !position) return
  const strength = state.frame.strength[unit.id] ?? 0
  const info = formationInfo(unit)
  const next = atTime(unit, state.time + 0.5, state.bounds)
  const moving = next && Math.hypot(next.x - position.x, next.z - position.z) > 0.01
  const targets =
    state.combat?.engagements.filter((e) => e.source === unit.id).map((e) => e.target) ?? []
  const contact = state.frame.contacts.some((c) => c.a === unit.id || c.b === unit.id)
  const activity = !strength
    ? '已退出战场'
    : targets.length
      ? `正在交战 · 目标 ${[...new Set(targets)].join('、')}`
      : contact
        ? '正在交锋'
        : (state.tasks?.[unit.id] ??
          state.base?.orders[unit.id] ??
          (moving ? '沿路线机动' : '原地待命'))
  const rows = [
    {
      label: '现有成员',
      value: `${memberCount(unit, strength)} / ${memberCount(unit, 100)}（人员 / 装备）`,
    },
    { label: '编队耐久', value: `${strength} / 100` },
    { label: '装备状态', value: damageDescription(unit, strength) },
  ]
  if (state.combat) {
    const ammo = ammunitionSummary(state.combat.ammunition[unit.id] ?? [])
    rows.push({ label: '可用弹药', value: `${ammo.remaining} / ${ammo.capacity}` })
  }
  return {
    id: unit.id,
    name: info.label,
    category: info.branch,
    side: occupancyName[unit.team],
    activity,
    position: [position.x, position.z],
    rows,
  }
}
