import { validSegment, type MapBounds } from './battleBoard'
import type { BaseSite, Occupancy } from './baseMatch'
import type { Point2, Team } from './scenario'

export const holdCapacity = 28
const miningRate = 7
const speed = 6
export const minerPhase = {
  outbound: '前往矿区',
  loading: '采矿中',
  returning: '满载返厂',
  unloaded: '已卸货',
  idle: '等待矿区',
}
export type Miner = {
  home: string
  team: Team
  p: Point2
  last: Point2
  goal: string
  cargo: number
  phase: keyof typeof minerPhase
  delivered: number
}
function move(p: Point2, goal: Point2): Point2 {
  const dx = goal[0] - p[0],
    dz = goal[1] - p[1],
    d = Math.hypot(dx, dz)
  return d <= speed ? goal : [p[0] + (speed * dx) / d, p[1] + (speed * dz) / d]
}
export function mineOre(
  home: BaseSite,
  sites: BaseSite[],
  control: Record<string, Occupancy>,
  bounds: MapBounds,
  prior?: Miner,
): Miner {
  const miner: Miner = prior
    ? { ...prior, last: prior.p, delivered: 0 }
    : {
        home: home.id,
        team: home.team!,
        p: home.p,
        last: home.p,
        goal: '',
        cargo: 0,
        phase: 'idle',
        delivered: 0,
      }
  if (miner.phase === 'returning') {
    // 精炼厂搬移后重新检查返程，货物保留，不能穿过海面卸货。
    if (!validSegment('convoy', miner.p, home.p, bounds)) return miner
    miner.p = move(miner.p, home.p)
    if (miner.p === home.p) {
      miner.delivered = miner.cargo
      miner.cargo = 0
      miner.phase = 'unloaded'
    }
    return miner
  }
  const available = (s: BaseSite) =>
    s.kind === 'depot' && (control[s.id] === 'neutral' || control[s.id] === home.team)
  const reachable = (s: BaseSite) =>
    available(s) &&
    validSegment('convoy', miner.p, s.p, bounds) &&
    validSegment('convoy', s.p, home.p, bounds)
  let ore = sites.find((s) => s.id === miner.goal && reachable(s))
  if (!ore) {
    const distance = (s: BaseSite) => Math.hypot(s.p[0] - miner.p[0], s.p[1] - miner.p[1])
    ore = sites.filter(reachable).sort((a, b) => distance(a) - distance(b))[0]
  }
  if (!ore) {
    miner.phase = miner.cargo ? 'returning' : 'idle'
    miner.goal = ''
    return miner
  }
  miner.goal = ore.id
  if (miner.p[0] !== ore.p[0] || miner.p[1] !== ore.p[1]) {
    miner.phase = 'outbound'
    if (prior) miner.p = move(miner.p, ore.p)
    return miner
  }
  miner.cargo = Math.min(holdCapacity, miner.cargo + miningRate)
  miner.phase = miner.cargo === holdCapacity ? 'returning' : 'loading'
  return miner
}
