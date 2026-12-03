import {
  atTime,
  bayBounds,
  formationInfo,
  coast,
  duration,
  extendedBounds,
  giveRoute,
  makeTimeline,
  type Formation,
  type Kind,
} from './battleBoard'
import type { Point2, Team } from './scenario'

export type MapId = 'harbor' | 'headland'
export type Script = {
  version: 1
  name: string
  map: MapId
  expanded: boolean
  formations: Formation[]
}
export const sides = ['blue', 'red'] as const
export const sideName = { blue: '蓝方', red: '红方' }
export type Site = {
  id: string
  name: string
  p: Point2
  type: 'port' | 'station' | 'buoy'
  extra?: boolean
}
export function sites(map: MapId, expanded: boolean): Site[] {
  const z = map === 'harbor' ? -67 : 85
  const all: Site[] = [
    {
      id: 'pier',
      name: map === 'harbor' ? '雾岬码头' : '东岬渡口',
      p: [coast(z), z],
      type: 'port',
    },
    { id: 'pass', name: map === 'harbor' ? '山口站' : '松岭站', p: [52, z + 42], type: 'station' },
    { id: 'buoy', name: '导航浮标', p: [-175, z + 68], type: 'buoy' },
    { id: 'cove', name: '潮汐泊位', p: [coast(z + 68), z + 68], type: 'port' },
    { id: 'outer', name: '外湾补给港', p: [coast(242), 242], type: 'port', extra: true },
    { id: 'ridge', name: '腹地高站', p: [105, 247], type: 'station', extra: true },
  ]
  return all.filter((s) => expanded || !s.extra)
}
export function preset(map: MapId = 'harbor'): Script {
  const [port, station, buoy] = sites(map, false) as [Site, Site, Site, ...Site[]]
  const [x, z] = port.p,
    [sx, sz] = station.p
  function group(id: string, kind: Kind, points: Point2[], at = 0): Formation {
    const orders =
      at > 0
        ? [
            { at: 0, points: [points[0]!] },
            { at, points },
          ]
        : [{ at, points }]
    return { id, kind, team: id.startsWith('B') ? 'blue' : 'red', orders }
  }
  const b = group('B-01', 'convoy', [[x + 11, z]])
  b.orders.push({
    at: 28,
    points: [
      [x + 11, z],
      [x + 38, z + 8],
      [sx, sz],
    ],
  })
  b.orders.push({
    at: 86,
    points: [
      [sx, sz],
      [sx + 60, sz + 46],
    ],
  })
  const ship = group('B-02', 'fleet', [
    [-190, z - 16],
    [x - 12, z],
  ])
  ship.orders.push({
    at: 38,
    points: [
      [x - 12, z],
      [-182, z + 4],
    ],
  })
  const r = group('R-01', 'convoy', [[x + 43, z - 58]])
  r.orders.push({
    at: 62,
    points: [
      [x + 43, z - 58],
      [x + 33, z - 16],
      [x + 11, z],
    ],
  })
  r.orders.push({
    at: 105,
    points: [
      [x + 11, z],
      [x + 40, z + 12],
      [sx, sz],
    ],
  })
  if (map === 'headland') {
    const outer = sites(map, true).find((s) => s.id === 'outer')!,
      [ox, oz] = outer.p
    const ferry = group('B-02', 'fleet', [
      [-195, oz - 44],
      [ox - 12, oz],
    ])
    const carrier = group('B-01', 'convoy', [[ox + 11, oz]])
    carrier.orders.push({
      at: 53,
      points: [
        [ox + 11, oz],
        [ox + 45, oz - 8],
        [105, 247],
      ],
    })
    return {
      version: 1,
      name: '东岬潮声',
      map,
      expanded: true,
      formations: [
        carrier,
        ferry,
        group('B-03', 'wing', [[-65, 220], buoy.p, [-200, 140]]),
        group('B-04', 'walkers', [
          [115, 280],
          [113, 253],
        ]),
        r,
        group(
          'R-02',
          'fleet',
          [
            [-210, z - 70],
            [x - 12, z],
          ],
          68,
        ),
        group('R-03', 'wing', [[20, z - 86], buoy.p], 37),
        group(
          'R-04',
          'walkers',
          [
            [70, 145],
            [64, 134],
          ],
          62,
        ),
      ],
    }
  }
  return {
    version: 1,
    name: '雾岬港争夺',
    map,
    expanded: false,
    formations: [
      b,
      ship,
      group('B-03', 'wing', [[-45, z + 75], buoy.p, [-230, z + 10]]),
      group('B-04', 'walkers', [
        [sx + 56, sz + 38],
        [sx + 22, sz + 15],
      ]),
      r,
      group(
        'R-02',
        'fleet',
        [
          [-210, z - 70],
          [x - 12, z],
        ],
        68,
      ),
      group('R-03', 'wing', [[20, z - 86], [-150, z + 55], buoy.p], 37),
      group(
        'R-04',
        'walkers',
        [
          [sx + 22, sz - 68],
          [sx + 14, sz - 5],
          [sx + 67, sz + 26],
        ],
        62,
      ),
    ],
  }
}
export type Stage = 'sailing' | 'waiting' | 'carrying' | 'scored' | 'lost'
export type Progress = {
  stage: Stage
  carrier: string
  port: string
  score: number
  charge: number
  paused: boolean
  until: number
  firstDock: number | null
  firstScore: number | null
}
export type MatchEvent = {
  time: number
  text: string
  team: Team | null
  site: string
  p: Point2
  kind: 'open' | 'dock' | 'handoff' | 'pause' | 'resume' | 'score' | 'lost' | 'contact' | 'tide'
}
export type MatchFrame = { blue: Progress; red: Progress; contested: boolean; eventCount: number }
const initial = (): Progress => ({
  stage: 'sailing',
  carrier: '',
  port: '',
  score: 0,
  charge: 0,
  paused: false,
  until: -1,
  firstDock: null,
  firstScore: null,
})
export function playMatch(script: Script) {
  const board = makeTimeline(script.formations),
    places = sites(script.map, script.expanded),
    events: MatchEvent[] = [],
    frames: MatchFrame[] = []
  const state = { blue: initial(), red: initial() },
    touched = { blue: false, red: false }
  let contactCursor = 0
  for (let time = 0; time <= duration; time++) {
    const base = board[time]!
    const units = script.formations.flatMap((u) => {
      const pos = atTime(u, time)
      return pos && base.strength[u.id] ? [{ ...u, pos }] : []
    })
    const near = (u: (typeof units)[number], s: Site, r: number) =>
      Math.hypot(u.pos.x - s.p[0], u.pos.z - s.p[1]) <= r
    const add = (kind: MatchEvent['kind'], team: Team | null, s: Site, text: string) =>
      events.push({ time, kind, team, site: s.id, p: s.p, text })
    const station = places[1]!,
      buoy = places[2]!
    const occupied = (s: Site, t: Team) =>
      units.some((u) => u.team === t && u.kind === 'walkers' && near(u, s, 17))
    const contested = occupied(station, 'red') && occupied(station, 'blue')
    if (script.expanded && time === 45)
      add(
        'tide',
        null,
        places.find((s) => s.id === 'outer')!,
        '涨潮 · 外湾补给港开放',
      )
    for (const e of base.events.slice(contactCursor))
      if (e.time === time && e.kind === 'contact') {
        const id = e.text.split(' ')[0],
          u = units.find((u) => u.id === id)
        if (u)
          events.push({
            time,
            kind: 'contact',
            team: null,
            site: '',
            p: [u.pos.x, u.pos.z],
            text: e.text,
          })
      }
    contactCursor = base.events.length
    const priorScores = state.blue.score + state.red.score
    for (const team of sides) {
      const teamUnits = units.filter((u) => u.team === team),
        pp = state[team],
        enemy = team === 'blue' ? 'red' : 'blue'
      const light = teamUnits.some((u) => u.kind === 'wing' && near(u, buoy, 20))
      if (light && !touched[team]) {
        pp.until = time + 45
        add('open', team, buoy, `${sideName[team]}点亮浮标 · 备用泊位开放 45 秒`)
      }
      touched[team] = light
      if (pp.stage === 'sailing') {
        const dock = places.find(
          (s) =>
            s.type === 'port' &&
            (s.id !== 'cove' || time <= pp.until) &&
            (s.id !== 'outer' || time >= 45) &&
            teamUnits.some((u) => u.kind === 'fleet' && near(u, s, 19)),
        )
        if (dock) {
          pp.port = dock.id
          pp.stage = 'waiting'
          pp.firstDock = time
          add('dock', team, dock, `${sideName[team]}信标抵达${dock.name}`)
        }
      }
      if (pp.stage === 'waiting') {
        const dock = places.find((s) => s.id === pp.port)!,
          car = teamUnits.find((u) => u.kind === 'convoy' && near(u, dock, 21))
        const jam = units.some(
          (u) =>
            u.team === enemy &&
            (u.kind === 'convoy' || u.kind === 'walkers' || u.kind === 'fleet') &&
            near(u, dock, 20),
        )
        if (pp.paused !== jam)
          add(
            jam ? 'pause' : 'resume',
            team,
            dock,
            `${sideName[team]}交接${jam ? '暂停 · 港区争夺中' : '恢复'}`,
          )
        pp.paused = jam
        if (car && !jam) {
          if (pp.carrier !== car.id) pp.charge = 0
          pp.carrier = car.id
          pp.charge++
          if (pp.charge >= 3) {
            pp.stage = 'carrying'
            add('handoff', team, dock, `${car.id} 接走信标`)
          }
        } else if (!car) {
          pp.charge = 0
          pp.carrier = ''
        }
      }
      if (pp.stage === 'carrying') {
        const car = teamUnits.find((u) => u.id === pp.carrier)
        if (!car) {
          pp.stage = 'lost'
          add(
            'lost',
            team,
            places.find((s) => s.id === pp.port)!,
            `${sideName[team]}信标退出本轮`,
          )
          continue
        }
        const goal = places.find((s) => s.type === 'station' && near(car, s, 16))
        if (!goal) {
          pp.paused = false
          continue
        }
        const held = occupied(goal, enemy)
        if (held !== pp.paused)
          add(
            held ? 'pause' : 'resume',
            team,
            goal,
            `${sideName[team]}交付${held ? '暂停 · 站点争夺中' : '恢复'}`,
          )
        pp.paused = held
        if (!held) {
          pp.stage = 'scored'
          pp.firstScore = time
          pp.score = (priorScores === 0 ? 2 : 1) + (goal.extra ? 1 : 0)
          add('score', team, goal, `${sideName[team]}抵达${goal.name} +${pp.score} 分`)
        }
      }
    }
    frames.push({
      blue: { ...state.blue },
      red: { ...state.red },
      contested,
      eventCount: events.length,
    })
  }
  return { board, frames, events }
}
export type Match = ReturnType<typeof playMatch>
export function firstDifference(a: Match, b: Match) {
  for (let i = 0; i < Math.max(a.events.length, b.events.length); i++) {
    const x = a.events[i],
      y = b.events[i]
    if (JSON.stringify(x) !== JSON.stringify(y))
      return Math.min(x?.time ?? Infinity, y?.time ?? Infinity)
  }
  return null
}
export function remainingRoute(unit: Formation, time: number): Point2[] {
  const order = unit.orders.filter((o) => o.at <= time).at(-1)
  if (!order) return []
  let travelled = (time - order.at) * formationInfo(unit).speed
  for (let i = 1; i < order.points.length; i++) {
    const a = order.points[i - 1]!,
      b = order.points[i]!,
      d = Math.hypot(a[0] - b[0], a[1] - b[1])
    if (travelled < d) return order.points.slice(i)
    travelled -= d
  }
  return []
}
export function replaceRoute(script: Script, id: string, time: number, points: Point2[]) {
  const unit = script.formations.find((u) => u.id === id)
  if (!unit) return script
  const updated = giveRoute(unit, time, points, script.expanded ? extendedBounds : bayBounds)
  return updated === unit
    ? script
    : { ...script, formations: script.formations.map((u) => (u === unit ? updated : u)) }
}
