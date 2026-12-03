import { expect, it } from 'vitest'
import { atTime, bayBounds, type Formation } from '../src/domain/battleBoard'
import { baseSites, depots } from '../src/domain/baseMatch'
import { addFacility, fieldSteps, createFieldPlayback } from '../src/domain/fieldSimulation'
import type { Team, Point2 } from '../src/domain/scenario'

// 有限测试样本，持续沙盘本身按需请求下一帧。
function simulateField(...setup: Parameters<typeof fieldSteps>) {
  const snapshots = []
  for (const frame of fieldSteps(...setup)) {
    snapshots.push(frame)
    if (frame.second >= 179) break
  }
  const roster = new Map<string, Formation>()
  for (const frame of snapshots)
    for (const u of frame.units) if (!roster.has(u.id)) roster.set(u.id, u)
  return {
    units: [...roster.values()],
    rosterAt: snapshots.map((s) => s.units),
    frames: snapshots.map((s) => s.field),
    board: snapshots.map((s) => s.board),
  }
}
function parked(id: string, team: Team, p: Point2): Formation {
  return { id, team, kind: 'walkers', orders: [{ at: 0, points: [p] }] }
}
it('物资驱动生产，援军从兵营出发并执行玩家接管的路线，开局可重现', () => {
  const guard = parked('B-01', 'blue', depots[0]!.p)
  const sim = simulateField([guard])
  const recruit = sim.units[1]!,
    at = recruit.orders[0]!.at
  const camp = baseSites.find((s) => s.id === 'blue-camp')!
  expect(at).toBe(24)
  expect(sim.frames[12]!.lines['blue-camp']?.remaining).toBe(12)
  expect(sim.frames[at - 1]!.activity).toEqual([])
  expect(sim.board[at - 1]!.strength[recruit.id]).toBeUndefined()
  expect(atTime(recruit, at)).toMatchObject({ x: camp.p[0], z: camp.p[1] })
  expect(sim.frames[at]!.orders[recruit.id]).toBe('前往中央物资点')
  expect(atTime(recruit, at + 2)?.x).not.toBeCloseTo(camp.p[0])
  const changed = simulateField(
    [guard],
    [],
    [{ unit: recruit.id, at: at + 2, points: [[28, 130]] }],
  )
  expect(changed.frames.slice(0, at + 2)).toEqual(sim.frames.slice(0, at + 2))
  expect(changed.frames[at + 2]!.orders[recruit.id]).toBe('执行手绘路线')
  expect(
    changed.rosterAt[at + 2]!.find((u) => u.id === recruit.id)!
      .orders.find((o) => o.at === at + 2)!
      .points.at(-1),
  ).toEqual([28, 130])
  expect(simulateField([guard])).toEqual(sim)
  expect(simulateField([]).units.some((u) => u.id.startsWith('R援'))).toBe(true)
})
it('玩家排队的车队优先使用首车矿石，出厂后释放产线', () => {
  const sample = createFieldPlayback([], [], [], bayBounds, [
    { at: 0, site: 'blue-factory', action: 'auto', enabled: false },
    { at: 12, site: 'blue-factory', action: 'queue' },
  ])
  const paid = sample(12).field
  expect(paid.supply.blue).toBe(10)
  expect(paid.lines['blue-factory']).toMatchObject({ waiting: 0, remaining: 18, produced: 0 })
  expect(paid.lines['blue-camp']!.remaining).toBeNull()
  expect(paid.lines['red-camp']!.remaining).toBe(12)
  expect(sample(29).field.lines['blue-factory']!.produced).toBe(0)
  const spawned = sample(30)
  const vehicle = spawned.units.find((u) => u.team === 'blue' && u.kind === 'convoy')!
  expect(vehicle.orders[0]!.points[0]).toEqual(baseSites.find((s) => s.id === 'blue-factory')!.p)
  expect(sample(50).field.lines['blue-factory']).toMatchObject({ produced: 1, status: '等待订单' })
})
it('新增的物资点改变自主目的地，新增兵营参与生产，时间轴保留布置之前的状态', () => {
  const guard = parked('B-01', 'blue', depots[0]!.p),
    extra = addFacility([], 'depot', 'blue', [-35, 70], 8, bayBounds)
  const camp = addFacility([extra], 'barracks', 'blue', [168, 70], 8, bayBounds)
  const sim = simulateField([guard], [extra, camp])
  expect(sim.frames[7]!.sites).toEqual(baseSites)
  expect(sim.frames[8]!.sites).toContain(extra)
  expect(sim.frames[sim.units[1]!.orders[0]!.at]!.orders[sim.units[1]!.id]).toBe(
    `前往${extra.name}`,
  )
  expect(
    sim.units.some((u) => u.orders[0]!.points[0]![0] === 168 && u.orders[0]!.at >= 8 + 12),
  ).toBe(true)
  expect(() => addFacility([extra], 'trench', 'blue', extra.p, 12, bayBounds)).toThrow('太近')
  expect(() => addFacility([], 'barracks', 'blue', [-200, 60], 12, bayBounds)).toThrow('陆地')
})
it('步行编队在战壕生效后降低游戏损耗，车队按原速扣分', () => {
  const p: Point2 = [220, 100],
    trench = addFacility([], 'trench', 'blue', p, 4, bayBounds)
  const b = parked('B', 'blue', p),
    r = { ...parked('R', 'red', p), kind: 'convoy' as const }
  const sim = simulateField([b, r], [trench])
  expect(sim.frames[3]!.protectedUnits.size).toBe(0)
  expect(sim.frames[4]!.protectedUnits).toEqual(new Set(['B']))
  expect(sim.board[3]!.strength).toEqual({ B: 91, R: 91 })
  expect(sim.board[4]!.strength).toEqual({ B: 89, R: 88 })
})
it('兵营被占停止训练，达到场景上限后不再扣生产费', () => {
  const camp = baseSites.find((s) => s.id === 'blue-camp')!
  const guard = parked('B', 'blue', depots[0]!.p)
  const enemy = parked('R', 'red', camp.p)
  enemy.orders.push({ at: 60, points: [camp.p] })
  expect(simulateField([guard, enemy]).frames[20]!.lines['blue-camp']!.status).toContain('停产')
  const full = simulateField(Array.from({ length: 32 }, (_, i) => ({ ...guard, id: `B-${i}` })))
  expect(full.units).toHaveLength(32)
  expect(full.frames[30]!.activity).toEqual([])
})

it('跨过三分钟时持续采集、训练和移动，越过缓存后回放仍可重现', () => {
  const guard = parked('B-01', 'blue', depots[0]!.p)
  guard.orders[0]!.at = 155
  const sample = createFieldPlayback([guard])
  const before = sample(179)
  const after = sample(185)
  expect(after.second).toBe(185)
  expect(after.field.winner).toBeNull()
  expect(before.field.miners['blue-refinery']!.p).not.toEqual(
    after.field.miners['blue-refinery']!.p,
  )
  expect(sample(0).second).toBe(0)
  expect(sample(185)).toEqual(after)
  const off = baseSites
    .filter((s) => s.kind === 'barracks' || s.kind === 'factory')
    .map((s) => ({ at: 0, action: 'auto' as const, site: s.id, enabled: false }))
  expect(createFieldPlayback([], [], [], bayBounds, off)(3600).field.winner).toBeNull()
})
it('退出编队让出生产名额，摧毁基地后时钟停在终局帧', () => {
  const reserve = Array.from({ length: 29 }, (_, i) => ({
    ...parked(`B-${i}`, 'blue', [-220, 80]),
    kind: 'fleet' as const,
  }))
  const seed: Formation[] = [
    ...reserve,
    parked('guard', 'blue', depots[0]!.p),
    parked('B', 'blue', [220, 120]),
    parked('R', 'red', [220, 120]),
  ]
  const sample = createFieldPlayback(seed)
  expect(sample(20).field.lines['blue-camp']!.status).toBe('已达编队上限')
  expect(sample(50).units.some((u) => u.id.includes('援'))).toBe(true)
  const final = createFieldPlayback([
    parked('B', 'blue', baseSites.find((s) => s.id === 'red-hq')!.p),
  ])
  expect(final(500).field.winner).toBe('blue')
  expect(final(501)).toBe(final(500))
})
