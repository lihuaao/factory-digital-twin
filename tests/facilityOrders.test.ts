import { describe, expect, it } from 'vitest'
import {
  addFacility,
  moveFacility,
  type FacilityOrder,
  type FacilityMove,
} from '../src/domain/facilityOrders'
import { baseSites } from '../src/domain/baseMatch'
import { bayBounds, atTime } from '../src/domain/battleBoard'
import { createFieldPlayback } from '../src/domain/fieldSimulation'
import { createSkirmishPlayback, skirmishDemo } from '../src/domain/skirmish'
import { mineOre, type Miner } from '../src/domain/oreEconomy'

const camp = addFacility([], 'barracks', 'blue', [220, 150], 0, bayBounds)
const move: FacilityMove = { action: 'move', site: camp.id, team: 'blue', p: [260, 150], at: 14 }

describe('手动搬移设施', () => {
  it('保留编号与建成时间，不修改旧快照；拒绝海面、越界、重叠、未建成和其他阵营', () => {
    const sites = [...baseSites, camp]
    const result = moveFacility(sites, move, bayBounds)
    expect(result.find((s) => s.id === camp.id)).toEqual({ ...camp, p: move.p })
    expect(sites.at(-1)).toBe(camp)
    expect(camp.p).toEqual([220, 150])
    for (const p of [[-300, 0], [400, 0], [NaN, 0], baseSites[0]!.p] as [number, number][])
      expect(() => moveFacility(sites, { ...move, p }, bayBounds)).toThrow()
    expect(() => moveFacility(sites, { ...move, team: 'red' }, bayBounds)).toThrow('己方')
    expect(() => moveFacility(sites, { ...move, site: 'blue-hq' }, bayBounds)).toThrow('己方')
    expect(() => moveFacility(baseSites, move, bayBounds)).toThrow('尚未建成')
    expect(() => moveFacility([{ ...camp, at: 20 }], move, bayBounds)).toThrow('尚未建成')
    expect(() => moveFacility(sites, { ...move, at: 2.5 }, bayBounds)).toThrow('时刻')
  })

  for (const mode of ['base', 'skirmish'] as const) {
    const playback = (orders: FacilityOrder[]) =>
      mode === 'base'
        ? createFieldPlayback([], orders)
        : createSkirmishPlayback(bayBounds, [], skirmishDemo(), orders)
    it(`${mode}搬移不重复扣款、不重置生产，出队位置跟随新址，可确定性回看`, () => {
      const baseline = playback([camp])
      const sample = playback([camp, move])
      const before = sample(13)
      const moved = sample(14)
      expect(moved.field.sites.find((s) => s.id === camp.id)!.p).toEqual(move.p)
      expect(moved.field.economy.resources).toEqual(baseline(14).field.economy.resources)
      expect(moved.field.economy.built).toEqual(baseline(14).field.economy.built)
      expect(moved.field.economy.readyAt).toEqual(baseline(14).field.economy.readyAt)
      expect(moved.field.lines[camp.id]).toEqual(baseline(14).field.lines[camp.id])
      let birth = 14
      const prefix = mode === 'base' ? '援1-' : `援-${camp.id}-`
      while (birth < 60 && !sample(birth).units.some((u) => u.id.includes(prefix))) birth++
      const recruit = sample(birth).units.find((u) => u.id.includes(prefix))!
      expect(recruit).toBeDefined()
      expect(atTime(recruit, birth)).toMatchObject({ x: move.p[0], z: move.p[1] })
      const next = sample(60)
      expect(sample(13)).toEqual(before)
      expect(sample(14)).toEqual(moved)
      expect(sample(60)).toEqual(next)
    })
    it(`${mode}同秒建设、搬移、利用腾出位置建设；冲突失败不会覆盖有效位置`, () => {
      const relocated = { ...move, at: 0 }
      const mill = {
        ...addFacility([camp], 'lumberMill', 'blue', [280, 100], 0, bayBounds),
        p: camp.p,
      }
      const conflict = { ...move, at: 0, p: camp.p }
      const sample = playback([camp, relocated, mill, conflict])
      const zero = sample(0)
      expect(zero.field.sites.find((s) => s.id === camp.id)!.p).toEqual(move.p)
      expect(zero.field.sites.find((s) => s.id === mill.id)!.p).toEqual(camp.p)
      expect(zero.field.economy.resources.blue.wood).toBe(25)
      expect(zero.field.economy.activity.at(-1)!.text).toContain('搬移失败')
      expect(sample(5).field.economy.resources.blue.wood).toBe(45)
    })
  }

  it('精炼厂和矿区搬移后矿车追踪新位置，保留载货，只在新厂址卸货', () => {
    const home = {
      ...baseSites.find((s) => s.id === 'blue-refinery')!,
      p: [30, 80] as [number, number],
    }
    const prior: Miner = {
      home: home.id,
      team: 'blue',
      p: [12, 72],
      last: [12, 72],
      goal: 'south',
      cargo: 28,
      phase: 'returning',
      delivered: 0,
    }
    let miner = mineOre(home, baseSites, {}, bayBounds, prior)
    expect(miner.delivered).toBe(0)
    expect(miner.cargo).toBe(28)
    for (let i = 0; i < 3; i++) miner = mineOre(home, baseSites, {}, bayBounds, miner)
    expect(miner.p).toEqual(home.p)
    expect(miner.delivered).toBe(28)
    const ore = { ...baseSites.find((s) => s.id === 'south')!, p: [30, 50] as [number, number] }
    const loading: Miner = { ...prior, p: [12, 48], phase: 'loading', cargo: 7 }
    const retarget = mineOre(home, [home, ore], { south: 'neutral' }, bayBounds, loading)
    expect(retarget.phase).toBe('outbound')
    expect(retarget.cargo).toBe(7)
    expect(retarget.p).not.toEqual(loading.p)
  })
})
