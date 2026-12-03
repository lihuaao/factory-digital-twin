import { describe, expect, it } from 'vitest'
import {
  createEconomy,
  constructionQuote,
  purchaseFacility,
  economyTick,
} from '../src/domain/constructionEconomy'
import { addFacility, createFieldPlayback } from '../src/domain/fieldSimulation'
import { bayBounds } from '../src/domain/battleBoard'
import { baseSites, type BaseSite } from '../src/domain/baseMatch'
import { createSkirmishPlayback, skirmishDemo } from '../src/domain/skirmish'

describe('设施资源与建设规则', () => {
  it('首座兵营50木材、15秒冷却，下一座55；阵营独立，失败不扣费', () => {
    const state = createEconomy()
    purchaseFacility(state, 'barracks', 'blue', 0)
    expect(state.resources.blue.wood).toBe(50)
    expect(constructionQuote(state, 'barracks', 'blue', 0)).toMatchObject({
      cost: { wood: 55 },
      remaining: 15,
    })
    expect(constructionQuote(state, 'barracks', 'blue', 14).remaining).toBe(1)
    const before = structuredClone(state)
    expect(() => purchaseFacility(state, 'barracks', 'blue', 14)).toThrow('冷却')
    expect(state).toEqual(before)
    expect(() => purchaseFacility(state, 'barracks', 'blue', 15)).toThrow('木材缺 5')
    expect(constructionQuote(state, 'barracks', 'red', 0)).toMatchObject({
      cost: { wood: 50 },
      remaining: 0,
    })
    state.resources.blue.wood += 10
    purchaseFacility(state, 'barracks', 'blue', 15)
    expect(state.resources.blue.wood).toBe(5)
    expect(constructionQuote(state, 'barracks', 'blue', 30).cost.wood).toBe(61)
  })
  it('生产按周期计入库存，加工消耗采矿物资；占领或争夺时停产', () => {
    const sites: BaseSite[] = [
      { id: 'wood', kind: 'lumberMill', team: 'blue', at: 0, p: [0, 0], name: '伐木场' },
      { id: 'steel', kind: 'steelMill', team: 'blue', at: 0, p: [20, 0], name: '炼钢厂' },
      { id: 'chem', kind: 'chemicalPlant', team: 'blue', at: 0, p: [40, 0], name: '化工厂' },
    ]
    const supply = { blue: 20, red: 0 }
    let state = createEconomy()
    for (let t = 1; t <= 12; t++) state = economyTick(state, sites, supply, {}, t)
    expect(state.resources.blue).toEqual({ wood: 120, steel: 86, chemicals: 34 })
    expect(supply.blue).toBe(6)
    const blocked = economyTick(
      state,
      sites,
      supply,
      { wood: 'red', steel: 'contested', chem: 'red' },
      60,
    )
    expect(blocked.resources).toEqual(state.resources)
    expect(supply.blue).toBe(6)
    supply.blue = 0
    const empty = economyTick(state, [sites[1]!, sites[2]!], supply, {}, 60)
    expect(empty.resources).toEqual(state.resources)
    expect(empty.production.steel).toContain('等待采矿物资')
  })
  it('回放层校验所有建设记录：同时重复建设、资源不足和非法位置都不生成设施', () => {
    const camp = addFacility([], 'barracks', 'blue', [220, 100], 0, bayBounds)
    const duplicate = addFacility([camp], 'barracks', 'blue', [250, 100], 0, bayBounds)
    const expensive = addFacility([camp, duplicate], 'factory', 'blue', [280, 100], 0, bayBounds)
    const next = addFacility(
      [camp, duplicate, expensive],
      'factory',
      'blue',
      [280, 150],
      25,
      bayBounds,
    )
    const invalid = { ...camp, id: 'invalid', p: [-300, 0] as [number, number] }
    const sample = createFieldPlayback([], [camp, duplicate, expensive, next, invalid])
    const zero = sample(0)
    expect(zero.field.sites).toContain(camp)
    expect(zero.field.sites).toContain(expensive)
    expect(zero.field.sites).not.toContain(duplicate)
    expect(zero.field.sites).not.toContain(invalid)
    expect(zero.field.economy.resources.blue).toEqual({ wood: 10, steel: 20, chemicals: 20 })
    const later = sample(25)
    expect(later.field.sites).not.toContain(next)
    expect(later.field.economy.resources.blue.steel).toBe(20)
    expect(sample(0)).toEqual(zero)
    expect(sample(25)).toEqual(later)
  })
  it('即时对战也使用相同成本、采矿与回放，建设后出队由物资驱动', () => {
    const camp = addFacility([], 'barracks', 'blue', [240, 150], 5, bayBounds)
    const sample = createSkirmishPlayback(bayBounds, [], skirmishDemo(), [camp])
    expect(sample(4).field.sites).not.toContain(camp)
    expect(sample(5).field.sites).toContain(camp)
    expect(sample(5).field.economy.resources.blue.wood).toBe(60)
    expect(sample(5).field.lines[camp.id]!.produced).toBe(0)
    const f = sample(45)
    expect(f.field.miners['blue-refinery']).toBeDefined()
    expect(f.units.some((u) => u.id.includes(`援-${camp.id}`))).toBe(true)
    expect(sample(0).field.economy.resources.blue.wood).toBe(100)
    expect(sample(45)).toEqual(f)
    expect(baseSites.some((s) => s.kind === 'lumberMill')).toBe(true)
  })
})
