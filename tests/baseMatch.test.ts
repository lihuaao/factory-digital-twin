import { describe, expect, it } from 'vitest'
import { baseDemo, bases, baseTimeline, depots } from '../src/domain/baseMatch'
import { catalog, makeTimeline, memberCount, type Formation } from '../src/domain/battleBoard'
import type { Point2, Team } from '../src/domain/scenario'
function unit(team: Team, points: Point2[], id: string = team): Formation {
  return { team, id, kind: 'convoy', orders: [{ at: 0, points }] }
}
const run = (units: Formation[]) => baseTimeline(units, makeTimeline(units))
describe('基地争夺与编队减员', () => {
  it('持续交锋的双方按剩余耐久逐个减员，回放早期帧保留满编', () => {
    const frames = makeTimeline([unit('blue', [[10, 0]]), unit('red', [[10, 0]])])
    for (const id of ['blue', 'red']) {
      expect(memberCount('convoy', frames[0]!.strength[id])).toBe(catalog.convoy.count)
      expect(memberCount('convoy', frames[12]!.strength[id])).toBe(2)
      expect(frames[12]!.events.some((e) => e.kind === 'loss' && e.text.startsWith(id))).toBe(true)
      expect(memberCount('convoy', frames[34]!.strength[id])).toBe(0)
    }
  })
  it('矿车采集和返程时资金不变，只在抵达精炼厂后入账', () => {
    const frames = run([])
    expect(frames[5]!.miners['blue-refinery']).toMatchObject({ phase: 'loading', cargo: 7 })
    expect(frames[8]!.miners['blue-refinery']).toMatchObject({ phase: 'returning', cargo: 28 })
    expect(frames[11]!.supply.blue).toBe(0)
    expect(frames[12]!.supply.blue).toBe(28)
    expect(frames[12]!.miners['blue-refinery']).toMatchObject({
      phase: 'unloaded',
      cargo: 0,
      delivered: 28,
    })
    expect(frames[13]!.supply.blue).toBe(28)
    const denied = run([unit('red', [depots[0]!.p])])
    expect(denied[3]!.miners['blue-refinery']!.goal).not.toBe(depots[0]!.id)
  })
  it('物资修复受损基地，任一方或双方同时归零都在该帧结算', () => {
    const visitor = unit('red', [bases.blue.p])
    visitor.orders.push({ at: 5, points: [bases.blue.p, [82, 90]] })
    const garrison = unit('blue', [depots[0]!.p])
    const frames = run([visitor, garrison])
    expect(frames[12]!.hp.blue).toBeGreaterThan(frames[10]!.hp.blue)
    expect(frames[12]!.supply.blue).toBe(27)
    expect(run([unit('red', [bases.blue.p])]).at(-1)).toMatchObject({
      hp: { blue: 0 },
      winner: 'red',
    })
    expect(run([unit('red', [bases.blue.p]), unit('blue', [bases.red.p])]).at(-1)?.winner).toBe(
      'draw',
    )
    expect(run([garrison]).at(-1)?.winner).toBeNull()
    expect(run([]).at(-1)?.winner).toBeNull()
  })
  it('预设对局产生占点、减员和胜负，同一时刻重算一致', () => {
    const units = baseDemo(),
      board = makeTimeline(units),
      frames = baseTimeline(units, board)
    expect(frames[20]!.supply.blue).toBeGreaterThan(0)
    expect(board[60]!.events.some((e) => e.kind === 'loss')).toBe(true)
    expect(frames.at(-1)?.winner).not.toBeNull()
    expect(run(units)).toEqual(frames)
  })
})
