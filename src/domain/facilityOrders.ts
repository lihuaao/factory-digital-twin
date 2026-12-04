import { validPoint, type MapBounds } from './battleBoard'
import {
  startingSites,
  facilityName,
  occupancyName,
  type BaseSite,
  type Facility,
} from './baseMatch'
import { purchaseFacility, type Economy } from './constructionEconomy'
import type { Point2, Team } from './scenario'
import { footprintsOverlap, validateFoundation } from './constructionTerrain'

export type FacilityMove = { action: 'move'; site: string; team: Team; p: Point2; at: number }
// 建设与搬移共用有序记录，同一秒也按照玩家操作顺序执行。
export type FacilityOrder = BaseSite | FacilityMove
export const isFacilityBuild = (order: FacilityOrder): order is BaseSite => !('action' in order)

function validatePosition(sites: BaseSite[], kind: BaseSite['kind'], p: Point2, bounds: MapBounds) {
  if (!p.every(Number.isFinite) || !validPoint('walkers', p, bounds))
    throw Error('请选择地图内的陆地')
  validateFoundation(kind, p, bounds)
  if (sites.some((s) => footprintsOverlap(s, { kind, p })))
    throw Error('这里离已有设施太近，请换一个位置')
}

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
  validatePosition([...initialSites, ...existing], kind, p, bounds)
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

export function moveFacility(sites: BaseSite[], command: FacilityMove, bounds: MapBounds) {
  const site = sites.find((s) => s.id === command.site)
  if (!Number.isInteger(command.at) || command.at < 0) throw Error('无效的搬移时刻')
  if (!site || site.at > command.at) throw Error('该设施尚未建成')
  if (site.team !== command.team || site.kind === 'hq') throw Error('只能搬移己方已建成的设施')
  validatePosition(
    sites.filter((s) => s.id !== site.id),
    site.kind,
    command.p,
    bounds,
  )
  // 保留 ID 与建成时刻：生产线、矿车、成本递增及冷却继续使用原记录。
  return sites.map((s) => (s.id === site.id ? { ...s, p: [...command.p] as Point2 } : s))
}

export function applyFacilityOrders(
  sites: BaseSite[],
  orders: FacilityOrder[],
  initial: BaseSite[],
  economy: Economy,
  time: number,
  bounds: MapBounds,
) {
  for (const order of orders.filter((o) => o.at === time)) {
    try {
      if (isFacilityBuild(order)) {
        if (!order.team || order.kind === 'hq') throw Error('无效的建设记录')
        if (sites.some((s) => s.id === order.id)) throw Error('设施编号重复')
        addFacility(
          sites.filter((s) => !initial.some((i) => i.id === s.id)),
          order.kind,
          order.team,
          order.p,
          time,
          bounds,
          sites.filter((s) => initial.some((i) => i.id === s.id)),
        )
        purchaseFacility(economy, order.kind, order.team, time)
        sites = [...sites, order]
      } else {
        sites = moveFacility(sites, order, bounds)
        economy.activity.push({
          time,
          team: order.team,
          text: `${sites.find((s) => s.id === order.site)!.name}已搬移至 (${order.p.map(Math.round).join(', ')}) · 不扣资源`,
        })
      }
    } catch (error) {
      economy.activity.push({
        time,
        team: order.team ?? 'blue',
        text: `${isFacilityBuild(order) ? order.name + '建设' : '设施搬移'}失败：${(error as Error).message}`,
      })
    }
  }
  return sites
}
