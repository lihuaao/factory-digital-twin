import { formationInfo, type FormationType, type ModelKind } from './formationCatalog'

export type Ammunition = {
  slot: number
  model: ModelKind
  capacity: number
  remaining: number
  spent: number
  resupplied: number
  readyAt: number
  active: boolean
}
export const isPersonnel = (model: ModelKind) =>
  ['infantry', 'specialist', 'marine', 'medic'].includes(model)

export function ammunitionSummary(stocks: Ammunition[]) {
  return stocks.reduce(
    (sum, stock) => ({
      remaining: sum.remaining + (stock.active ? stock.remaining : 0),
      capacity: sum.capacity + (stock.active ? stock.capacity : 0),
      spent: sum.spent + stock.spent,
      resupplied: sum.resupplied + stock.resupplied,
      lost: sum.lost + (stock.active ? 0 : stock.remaining),
    }),
    { remaining: 0, capacity: 0, spent: 0, resupplied: 0, lost: 0 },
  )
}

// 与现有减员顺序一致：末位成员先承伤，健康成员留在前面；不表示真实伤情。
export function memberHealth(unit: FormationType, strength: number, slot: number) {
  return Math.max(
    0,
    Math.min(100, Math.max(0, Math.min(100, strength)) * formationInfo(unit).count - slot * 100),
  )
}
export function damageStatus(unit: FormationType, strength: number) {
  const count = { wounded: 0, damaged: 0, fallen: 0, destroyed: 0 }
  formationInfo(unit).members.forEach((model, slot) => {
    const health = memberHealth(unit, strength, slot)
    if (health === 0) count[isPersonnel(model) ? 'fallen' : 'destroyed']++
    else if (health < 100) count[isPersonnel(model) ? 'wounded' : 'damaged']++
  })
  return count
}
export function damageDescription(unit: FormationType, strength: number) {
  const s = damageStatus(unit, strength)
  return (
    [
      s.wounded ? `受伤 ${s.wounded} 人` : '',
      s.damaged ? `受损 ${s.damaged} 件` : '',
      s.fallen ? `人员退出 ${s.fallen}` : '',
      s.destroyed ? `装备损毁 ${s.destroyed}` : '',
    ]
      .filter(Boolean)
      .join(' · ') || '人员与装备完好'
  )
}
