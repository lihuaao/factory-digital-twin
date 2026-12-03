import { validSegment, type MapBounds } from './battleBoard'
import type { BaseSite, BaseFrame } from './baseMatch'
import type { Point2 } from './scenario'

export type Product = 'walkers' | 'convoy'
export const recipes = {
  walkers: { cost: 12, seconds: 12, label: '步行兵团' },
  convoy: { cost: 18, seconds: 18, label: '山地车队' },
} as const
export type FactoryCommand = { site: string; at: number } & (
  { action: 'queue' } | { action: 'auto'; enabled: boolean } | { action: 'rally'; point: Point2 }
)
export type Line = {
  product: Product
  auto: boolean
  waiting: number
  remaining: number | null
  rally: Point2 | null
  produced: number
  status: string
}
export function productionTick(
  site: BaseSite,
  state: BaseFrame,
  standing: number,
  commands: FactoryCommand[],
  bounds: MapBounds,
  prior?: Line,
) {
  const product = site.kind === 'factory' ? 'convoy' : 'walkers'
  const line: Line = prior
    ? { ...prior }
    : { product, auto: true, waiting: 0, remaining: null, rally: null, produced: 0, status: '' }
  const recipe = recipes[product],
    team = site.team!
  for (const c of commands) {
    if (c.site !== site.id) continue
    if (c.action === 'queue') line.waiting = Math.min(8, line.waiting + 1)
    if (c.action === 'auto') line.auto = c.enabled
    if (c.action === 'rally' && validSegment(product, site.p, c.point, bounds)) line.rally = c.point
  }
  // 设施搬移保留生产进度；原集结点跨越海陆边界时取消该集结路线。
  if (line.rally && !validSegment(product, site.p, line.rally, bounds)) line.rally = null
  const control = state.occupancy[site.id]
  if (control !== 'neutral' && control !== team) {
    line.status = '争夺中 · 停产'
    return line
  }
  if (standing >= 32) {
    line.status = '已达编队上限'
    return line
  }
  if (line.remaining !== null) {
    line.remaining--
    if (line.remaining === 0) {
      line.remaining = null
      line.produced++
      line.status = '编队已出厂'
      return line
    }
  } else if (line.waiting || line.auto) {
    if (state.supply[team] < recipe.cost) {
      line.status = `等待物资 ${state.supply[team]}/${recipe.cost}`
      return line
    }
    state.supply[team] -= recipe.cost
    if (line.waiting) line.waiting--
    line.remaining = recipe.seconds
  }
  line.status = line.remaining === null ? '等待订单' : `生产中 · 剩余 ${line.remaining} 秒`
  return line
}
