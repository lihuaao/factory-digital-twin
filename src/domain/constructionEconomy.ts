import { facilityName, type BaseSite, type Facility, type Occupancy } from './baseMatch'
import type { Team } from './scenario'

export const resourceNames = { wood: '木材', steel: '钢材', chemicals: '化工原料' }
export type Resource = keyof typeof resourceNames
export type Resources = Record<Resource, number>
export type Economy = {
  resources: Record<Team, Resources>
  built: Record<string, number>
  readyAt: Record<string, number>
  activity: { time: number; team: Team; text: string }[]
  production: Record<string, string>
}
// 全部为教学游戏参数；同类设施每新增一座，下一座成本上涨 10%，向上取整。
export const constructionRules: Record<Facility, { cost: Partial<Resources>; cooldown: number }> = {
  barracks: { cost: { wood: 50 }, cooldown: 15 },
  factory: { cost: { wood: 40, steel: 60, chemicals: 10 }, cooldown: 25 },
  refinery: { cost: { wood: 40, steel: 30 }, cooldown: 20 },
  depot: { cost: { wood: 30, steel: 10 }, cooldown: 10 },
  trench: { cost: { wood: 15, steel: 5 }, cooldown: 5 },
  lumberMill: { cost: { wood: 25, steel: 5 }, cooldown: 10 },
  steelMill: { cost: { wood: 35, steel: 20 }, cooldown: 20 },
  chemicalPlant: { cost: { wood: 30, steel: 30 }, cooldown: 25 },
}
export const resourceProduction = {
  lumberMill: { resource: 'wood', amount: 10, seconds: 5, supply: 0 },
  steelMill: { resource: 'steel', amount: 6, seconds: 10, supply: 6 },
  chemicalPlant: { resource: 'chemicals', amount: 4, seconds: 12, supply: 8 },
} as const
export function createEconomy(): Economy {
  return {
    resources: {
      blue: { wood: 100, steel: 80, chemicals: 30 },
      red: { wood: 100, steel: 80, chemicals: 30 },
    },
    built: {},
    readyAt: {},
    activity: [],
    production: {},
  }
}
export const formatCost = (cost: Partial<Resources>) =>
  Object.entries(cost)
    .map(([key, value]) => `${value} ${resourceNames[key as Resource]}`)
    .join(' · ')
export function constructionQuote(economy: Economy, kind: Facility, team: Team, time: number) {
  const key = `${team}:${kind}`
  const rule = constructionRules[kind]
  const cost = Object.fromEntries(
    Object.entries(rule.cost).map(([resource, amount]) => [
      resource,
      Math.ceil(amount * 1.1 ** (economy.built[key] ?? 0) - 1e-8),
    ]),
  ) as Partial<Resources>
  const remaining = Math.max(0, (economy.readyAt[key] ?? 0) - Math.floor(time))
  const missing = Object.entries(cost)
    .filter(([r, value]) => economy.resources[team][r as Resource] < value)
    .map(
      ([r, value]) =>
        `${resourceNames[r as Resource]}缺 ${value - economy.resources[team][r as Resource]}`,
    )
  return {
    cost,
    cooldown: rule.cooldown,
    remaining,
    reason: remaining ? `同类设施冷却 ${remaining} 秒` : missing.length ? missing.join('、') : '',
  }
}
// 在位置验证成功后原子扣款；规则层再次检查，快捷菜单和回放不能绕过资源或冷却。
export function purchaseFacility(economy: Economy, kind: Facility, team: Team, time: number) {
  if (!Number.isInteger(time) || time < 0) throw Error('无效的建设时刻')
  const quote = constructionQuote(economy, kind, team, time)
  if (quote.reason) throw Error(quote.reason)
  for (const [resource, amount] of Object.entries(quote.cost))
    economy.resources[team][resource as Resource] -= amount
  const key = `${team}:${kind}`
  economy.built[key] = (economy.built[key] ?? 0) + 1
  economy.readyAt[key] = time + quote.cooldown
  economy.activity.push({
    time,
    team,
    text: `${facilityName[kind]}建成 · 消耗 ${formatCost(quote.cost)} · 同类冷却 ${quote.cooldown} 秒`,
  })
}
export function economyTick(
  previous: Economy | undefined,
  sites: BaseSite[],
  supply: Record<Team, number>,
  control: Record<string, Occupancy>,
  time: number,
): Economy {
  const state = previous ? structuredClone(previous) : createEconomy()
  state.production = {}
  for (const site of sites) {
    const recipe = resourceProduction[site.kind as keyof typeof resourceProduction]
    if (!recipe || !site.team) continue
    const owner = site.team,
      occupied = control[site.id]
    if (occupied && occupied !== 'neutral' && occupied !== owner) {
      state.production[site.id] = '争夺中 · 停产'
      continue
    }
    if (supply[owner] < recipe.supply) {
      state.production[site.id] = `等待采矿物资 ${supply[owner]}/${recipe.supply}`
      continue
    }
    const elapsed = time - site.at
    const due = elapsed > 0 && elapsed % recipe.seconds === 0
    if (due) {
      supply[owner] -= recipe.supply
      state.resources[owner][recipe.resource] += recipe.amount
      state.activity.push({
        time,
        team: owner,
        text: `${site.name}产出 ${recipe.amount} ${resourceNames[recipe.resource]}${recipe.supply ? ` · 消耗 ${recipe.supply} 采矿物资` : ''}`,
      })
    }
    state.production[site.id] =
      `${resourceNames[recipe.resource]} +${recipe.amount} / ${recipe.seconds}秒 · ${recipe.seconds - (elapsed % recipe.seconds)}秒后产出`
  }
  state.activity = state.activity.slice(-50)
  return state
}
