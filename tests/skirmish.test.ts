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
import { ammunitionSummary, damageStatus } from '../src/domain/combatStatus'
import { memberPosition } from '../src/domain/formationLayout'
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
        (s) => s.source === 'B' && Math.hypot(s.from.x - s.to.x, s.from.z - s.to.z) > 70,
      ),
    ).toBe(true)
    expect(f.shots[0]!.from).toEqual(memberPosition(units[0]!, atTime(units[0]!, 1)!, 0))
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

describe('模拟弹药与损伤记录', () => {
  it('混编队耗尽坦克弹药后，按剩余步战车的70格射程交战', () => {
    const armor = unit('B', 'armor', 20)
    const ammo = rangedClock(bayBounds)([armor], 0).ammunition.B!
    for (const stock of ammo) if (stock.model === 'tank') stock.remaining = 0
    expect(attackEnvelope(armor, 100, 'land', ammo).range).toBe(70)
    expect(attackEnvelope(armor, 100, 'air', ammo).range).toBe(0)
    for (const stock of ammo) stock.remaining = 0
    expect(attackEnvelope(armor, 100, 'land', ammo).range).toBe(0)
  })
  const target = {
    id: 'target',
    team: 'red' as const,
    domain: 'land' as const,
    p: { x: 40, z: 0, y: 1, heading: 0 },
  }
  it('射击逐份扣弹，耗尽停止；存活同域后勤补给后才能恢复，快照不被后续修改', () => {
    const soldier = unit('B', 'mountain', 20)
    const tick = rangedClock(bayBounds, { target: 10000 })
    const initial = tick([soldier], 0, [target])
    let frame = initial
    for (let t = 1; t <= 37; t++) frame = tick([soldier], t, [target])
    const empty = ammunitionSummary(frame.ammunition.B!)
    expect(empty).toMatchObject({ remaining: 0, spent: 216, resupplied: 0 })
    expect(frame.shots.filter((s) => s.time === 37)).toEqual([])
    expect(frame.events.some((e) => e.kind === 'ammo' && e.text.includes('耗尽'))).toBe(true)
    expect(ammunitionSummary(initial.ammunition.B!).remaining).toBe(216)
    const truck = unit('B-truck', 'logistics', 25)
    frame = tick([soldier, truck], 40, [target])
    expect(ammunitionSummary(frame.ammunition.B!)).toMatchObject({
      remaining: 48,
      resupplied: 48,
      spent: 216,
    })
    expect(frame.events.some((e) => e.kind === 'resupply' && e.source === 'B')).toBe(true)
    const resumed = tick([soldier, truck], 41, [target])
    expect(resumed.shots.filter((s) => s.time === 41)).toHaveLength(6)
    expect(ammunitionSummary(frame.ammunition.B!).remaining).toBe(48)
  })
  it('失效后勤不会补弹，离线、阵营和通行域约束保持有效', () => {
    for (const support of [
      unit('R-support', 'logistics', 20),
      unit('B-far', 'logistics', 150),
      unit('B-air', 'airlift', 20),
      unit('B-dead', 'logistics', 20),
    ]) {
      const soldier = unit('B', 'mountain', 20)
      const tick = rangedClock(bayBounds, { target: 10000, 'B-dead': 0 })
      tick([soldier, support], 0, [target])
      tick([soldier, support], 1, [target])
      const frame = tick([soldier, support], 10, [target])
      expect(ammunitionSummary(frame.ammunition.B!).resupplied).toBe(0)
    }
  })
  it('人物和装备分别记录损伤，退出位置固定、弹药失效，维修不复活减员', () => {
    const blue = unit('B', 'armor', 20),
      red = unit('R', 'mountain', 100)
    const tick = rangedClock(bayBounds)
    tick([blue, red], 0)
    let frame = tick([blue, red], 1)
    expect(damageStatus(red, frame.strength.R!).wounded).toBe(1)
    for (let t = 2; t <= 7; t++) frame = tick([blue, red], t)
    expect(frame.casualties.length).toBeGreaterThan(0)
    expect(frame.casualties[0]).toMatchObject({ unit: 'R', model: 'specialist' })
    expect(frame.ammunition.R!.filter((s) => !s.active).length).toBeGreaterThan(0)
    expect(frame.hits.R!.total).toBe(100 - frame.strength.R!)
    expect(damageStatus(blue, 60)).toMatchObject({ damaged: 1, destroyed: 1 })
    const repair = rangedClock(bayBounds, { B: 24 })
    const support = unit('B-support', 'logistics', 20)
    for (let t = 0; t <= 20; t++) frame = repair([blue, support], t)
    expect(frame.strength.B).toBe(25)
    expect(frame.ammunition.B!.filter((s) => s.active)).toHaveLength(1)
  })
})

describe('全军出击回放', () => {
  it.each(['bay', 'hills', 'desert', 'rainforest', 'marsh', 'glacier', 'mixed'])(
    '%s 可部署双方，路线守住海陆边界',
    (key) => {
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
    },
  )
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
