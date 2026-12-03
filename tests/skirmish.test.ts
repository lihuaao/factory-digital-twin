import { describe, expect, it } from 'vitest'
import {
  atTime,
  bayBounds,
  validPoint,
  validSegment,
  type Formation,
} from '../src/domain/battleBoard'
import { deploymentType, type Deployment } from '../src/domain/formationCatalog'
import { armament, attackEnvelope } from '../src/domain/weaponRules'
import { rangedClock } from '../src/domain/rangedCombat'
import { createSkirmishPlayback, skirmishDemo } from '../src/domain/skirmish'
import { fieldBounds } from '../src/domain/fieldMaps'
const unit = (id: string, key: Deployment, x: number, z = 0): Formation => ({
  id,
  team: id.startsWith('B') ? 'blue' : 'red',
  ...deploymentType(key),
  orders: [{ at: 0, points: [[x, z]] }],
})

describe('装备射程与定向伤害', () => {
  it('坦克在步兵射程外开火，步兵不会因为被打就自动反击扣血', () => {
    const clock = rangedClock(bayBounds),
      units = [unit('B', 'armor', 20), unit('R', 'walkers', 110)]
    clock(units, 0)
    const f = clock(units, 1)
    expect(f.strength.B).toBe(100)
    expect(f.strength.R).toBeLessThan(100)
    expect(
      f.shots.every(
        (s) => s.source === 'B' && Math.hypot(s.from.x - s.to.x, s.from.z - s.to.z) === 90,
      ),
    ).toBe(true)
    expect(f.engagements).toEqual([
      expect.objectContaining({ source: 'B', target: 'R', range: 108 }),
    ])
  })
  it('火炮遵守最小和最大射程，防空武器只攻击空中，后勤没有武器', () => {
    for (const distance of [20, 171]) {
      const units = [unit('B', 'artillery', 20), unit('R', 'logistics', 20 + distance)]
      const tick = rangedClock(bayBounds)
      tick(units, 0)
      expect(tick(units, 1).shots).toEqual([])
    }
    const sam = unit('B', 'airDefense', 20),
      ground = unit('R', 'armor', 110)
    const clock = rangedClock(bayBounds)
    clock([sam, ground], 0)
    expect(clock([sam, ground], 1).shots.some((s) => s.source === 'B')).toBe(false)
    const plane = unit('R', 'fighters', 110),
      air = rangedClock(bayBounds)
    air([sam, plane], 0)
    expect(air([sam, plane], 1).shots.some((s) => s.source === 'B')).toBe(true)
    expect(armament(unit('B', 'logistics', 20))).toEqual([])
    expect(armament(unit('B', 'armor', 20), 0)).toEqual([])
  })
  it('射击遵守冷却并保留跨目标冷却，阵亡成员不再开火', () => {
    const units = [
      unit('B', 'armor', 20),
      unit('R', 'logistics', 110),
      unit('R2', 'logistics', 112),
    ]
    const tick = rangedClock(bayBounds)
    tick(units, 0)
    expect(tick(units, 1).shots.filter((s) => s.time === 1)).toHaveLength(3)
    expect(tick([units[0]!, units[2]!], 2).shots.filter((s) => s.time === 2)).toHaveLength(0)
    tick([units[0]!, units[2]!], 3)
    expect(tick([units[0]!, units[2]!], 4).shots.filter((s) => s.time === 4)).toHaveLength(3)
    const dead = rangedClock(bayBounds, { B: 0 })
    expect(dead(units, 1).shots).toEqual([])
  })
  it('边界处可开火，同阵营和未部署编队不会受伤', () => {
    const tank = unit('B', 'armor', 20),
      target = unit('R', 'logistics', 128)
    const clock = rangedClock(bayBounds)
    clock([tank, target], 0)
    expect(clock([tank, target], 1).strength.R).toBeLessThan(100)
    const ally = { ...target, team: 'blue' as const },
      late = unit('R-late', 'armor', 20)
    late.orders[0]!.at = 10
    expect(rangedClock(bayBounds)([tank, ally, late], 1).shots).toEqual([])
    expect(attackEnvelope(tank, 1).range).toBe(108)
  })
})

describe('全军出击回放', () => {
  it('所有现有地图可部署双方，路线守住海陆边界', () => {
    for (const key of ['bay', 'hills', 'desert', 'rainforest', 'marsh', 'glacier', 'mixed']) {
      const bounds = fieldBounds(key) ?? bayBounds,
        seed = skirmishDemo(bounds)
      expect(seed).toHaveLength(26)
      for (const u of seed) expect(validPoint(u.kind, u.orders[0]!.points[0]!, bounds)).toBe(true)
      const sample = createSkirmishPlayback(bounds)
      for (const t of [10, 30, 60]) {
        const f = sample(t)
        for (const u of f.units)
          for (const o of u.orders)
            for (let i = 1; i < o.points.length; i++)
              expect(validSegment(u.kind, o.points[i - 1]!, o.points[i]!, bounds)).toBe(true)
      }
    }
  })
  it('坦克保持距离交火，双方进入不同射程，回看可重现且终局定格', () => {
    const sample = createSkirmishPlayback()
    const front = sample(25)
    expect(front.board.engagements.some((e) => e.distance > 50)).toBe(true)
    const tank = front.units.find((u) => u.id === 'B-01')!
    expect(front.tasks[tank.id]).toContain('保持射距')
    expect(atTime(tank, 25)).toMatchObject({ x: atTime(tank, 25.5)!.x, z: atTime(tank, 25.5)!.z })
    const end = sample(240)
    expect(end.winner).not.toBeNull()
    expect(sample(240)).toBe(end)
    expect(sample(0).board.strength['B-01']).toBe(100)
    expect(sample(25)).toEqual(front)
    expect(createSkirmishPlayback()(240)).toEqual(end)
  })
  it('驻守不移动但自动还击，移动指令保持过去，恢复推进可以接管历史', () => {
    const base = createSkirmishPlayback()
    const hold = createSkirmishPlayback(bayBounds, [{ at: 5, ids: ['B-01'], action: 'hold' }])
    expect(hold(4)).toEqual(base(4))
    const start = atTime(hold(5).units[0]!, 5)!
    expect(atTime(hold(30).units[0]!, 30)).toMatchObject({ x: start.x, z: start.z })
    expect(atTime(hold(6).units[0]!, 6)?.heading).toBe(start.heading)
    const move = createSkirmishPlayback(bayBounds, [
      { at: 5, ids: ['B-01'], action: 'move', point: [100, 130] },
    ])
    expect(move(4)).toEqual(base(4))
    expect(move(8).tasks['B-01']).toBe('执行移动指令')
  })
})
