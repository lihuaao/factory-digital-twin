import { bayBounds, atTime, type Formation, type Frame } from './battleBoard'
import { fieldPoint, biomes, mapNames, type MapBounds } from './fieldMaps'
import { mineOre, type Miner } from './oreEconomy'
import type { Point2, Team } from './scenario'

export type Facility =
  | 'barracks'
  | 'factory'
  | 'refinery'
  | 'depot'
  | 'trench'
  | 'lumberMill'
  | 'steelMill'
  | 'chemicalPlant'
export const facilityName = {
  barracks: '兵营',
  factory: '战车工厂',
  refinery: '精炼厂',
  depot: '矿区',
  trench: '战壕',
  lumberMill: '伐木场',
  steelMill: '炼钢厂',
  chemicalPlant: '化工厂',
}
export type BaseSite = {
  kind: Facility | 'hq'
  at: number
  id: string
  name: string
  p: Point2
  team?: Team
}
export const bases: Record<Team, BaseSite> = {
  blue: { kind: 'hq', at: 0, id: 'blue-hq', name: '蓝方大本营', p: [20, 90], team: 'blue' },
  red: { kind: 'hq', at: 0, id: 'red-hq', name: '红方大本营', p: [115, -90], team: 'red' },
}
export const depots: BaseSite[] = [
  { kind: 'depot', at: 0, id: 'south', name: '河谷物资点', p: [12, 48] },
  { kind: 'depot', at: 0, id: 'north', name: '山口物资点', p: [121, -48] },
  { kind: 'depot', at: 0, id: 'mid', name: '中央物资点', p: [66, 0] },
]
export const baseSites: BaseSite[] = [
  bases.blue,
  bases.red,
  ...depots,
  { kind: 'refinery', at: 0, id: 'blue-refinery', name: '蓝方精炼厂', team: 'blue', p: [12, 72] },
  { kind: 'refinery', at: 0, id: 'red-refinery', name: '红方精炼厂', team: 'red', p: [121, -72] },
  { kind: 'factory', at: 0, id: 'blue-factory', name: '蓝方战车工厂', team: 'blue', p: [-15, 97] },
  { kind: 'factory', at: 0, id: 'red-factory', name: '红方战车工厂', team: 'red', p: [159, -96] },
  { kind: 'barracks', at: 0, id: 'blue-camp', name: '蓝方兵营', team: 'blue', p: [-12, 64] },
  { kind: 'barracks', at: 0, id: 'red-camp', name: '红方兵营', team: 'red', p: [160, -62] },
  { kind: 'trench', at: 0, id: 'valley-trench', name: '河谷战壕', p: [26, 46] },
  { kind: 'trench', at: 0, id: 'ridge-trench', name: '山口战壕', p: [104, -40] },
  { kind: 'lumberMill', at: 0, id: 'blue-lumber', name: '蓝方伐木场', p: [-35, 130], team: 'blue' },
  { kind: 'lumberMill', at: 0, id: 'red-lumber', name: '红方伐木场', p: [188, -130], team: 'red' },
]
export function startingSites(bounds: MapBounds): BaseSite[] {
  if (!bounds.map) return baseSites
  const sites = baseSites.map((s) => ({ ...s, p: fieldPoint(s.p, bounds) }))
  for (const [i, biome] of biomes.entries()) {
    const x = (i % 2 ? -0.32 : 0.5) * bounds.x
    sites.push({
      id: `ore-${i}`,
      at: 0,
      kind: 'depot',
      name: `${mapNames[bounds.map === 'mixed' ? biome : bounds.map]}矿区 ${i + 1}`,
      p: [x, (-0.8 + i * 0.4) * bounds.z],
    })
  }
  return sites
}
export type Occupancy = Team | 'contested' | 'neutral'
export const occupancyName = { blue: '蓝方', red: '红方', contested: '争夺中', neutral: '中立' }
export type BaseFrame = {
  miners: Record<string, Miner>
  supply: Record<Team, number>
  hp: Record<Team, number>
  occupancy: Record<string, Occupancy>
  winner: Team | 'draw' | null
}

// 双边预设可直接播放，也可从任意演习时刻重画各队路线。
export function baseDemo(bounds = bayBounds): Formation[] {
  function unit(id: string, kind: 'walkers' | 'convoy', points: Point2[]): Formation {
    return {
      id,
      kind,
      team: id.startsWith('B') ? 'blue' : 'red',
      orders: [{ at: 0, points: points.map((p) => fieldPoint(p, bounds)) }],
    }
  }
  return [
    unit('B-01', 'convoy', [bases.blue.p, depots[0]!.p]),
    unit('R-01', 'convoy', [bases.red.p, depots[1]!.p]),
    unit('B-02', 'walkers', [[35, 70], depots[2]!.p]),
    unit('R-02', 'walkers', [[96, -68], depots[2]!.p]),
    unit('B-03', 'convoy', [[-10, 75], [-22, -100], bases.red.p]),
    unit('R-03', 'convoy', [[150, -75], [160, 105], bases.blue.p]),
  ]
}

// 占点、修复及胜负共用同一小步，剧本回放和自主模式读相同的经济规则。
export function advanceBase(
  units: Formation[],
  board: Frame,
  t: number,
  sites: BaseSite[],
  previous?: BaseFrame,
  bounds = bayBounds,
): BaseFrame {
  const hp = previous ? { ...previous.hp } : { blue: 100, red: 100 }
  const supply = previous ? { ...previous.supply } : { blue: 0, red: 0 }
  const present = units.flatMap((u) => {
    if (!board.strength[u.id] || (u.kind !== 'walkers' && u.kind !== 'convoy')) return []
    const pos = atTime(u, t, bounds)
    return pos ? [{ team: u.team, pos }] : []
  })
  const occupancy: Record<string, Occupancy> = {}
  for (const site of sites) {
    const near = present.filter(({ pos }) => Math.hypot(pos.x - site.p[0], pos.z - site.p[1]) <= 17)
    const blue = near.some((u) => u.team === 'blue'),
      red = near.some((u) => u.team === 'red')
    occupancy[site.id] = blue && red ? 'contested' : blue ? 'blue' : red ? 'red' : 'neutral'
  }
  const miners: Record<string, Miner> = {}
  for (const home of sites) {
    if (home.kind !== 'refinery' || !home.team) continue
    const miner = mineOre(home, sites, occupancy, bounds, previous?.miners[home.id])
    miners[home.id] = miner
    supply[home.team] += miner.delivered
  }
  if (t > 0) {
    for (const team of ['blue', 'red'] as const) {
      const enemy = team === 'blue' ? 'red' : 'blue'
      const control = occupancy[bases[team].id]
      if (control === enemy) hp[team] = Math.max(0, hp[team] - 4)
      else if (control !== 'contested' && hp[team] < 100 && supply[team] > 0) {
        supply[team]--
        hp[team] = Math.min(100, hp[team] + 2)
      }
    }
  }
  let winner: BaseFrame['winner'] = null
  if (hp.blue === 0 || hp.red === 0) {
    winner = hp.blue === hp.red ? 'draw' : hp.blue > hp.red ? 'blue' : 'red'
  }
  return { hp, supply, miners, occupancy, winner }
}
export function baseTimeline(units: Formation[], board: Frame[]): BaseFrame[] {
  const frames: BaseFrame[] = []
  for (let t = 0; t < board.length; t++) {
    const next = advanceBase(units, board[t]!, t, baseSites, frames.at(-1))
    frames.push(next)
    if (next.winner) break
  }
  return frames
}
