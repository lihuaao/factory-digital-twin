import { describe, expect, it } from 'vitest'
import { bayBounds } from '../src/domain/battleBoard'
import { createSkirmishPlayback } from '../src/domain/skirmish'
import { objectDetails, type DetailSnapshot } from '../src/domain/objectDetails'

function snapshot(time = 0): DetailSnapshot {
  const value = createSkirmishPlayback(bayBounds)(time)
  return {
    formations: value.units,
    frame: value.board,
    combat: value.board,
    base: value.field,
    tasks: value.tasks,
    bounds: bayBounds,
    time,
  }
}
describe('对象详情读取当前模拟快照', () => {
  it('展示名称、任务、成员、弹药，退出时不继续显示旧任务', () => {
    const state = snapshot()
    const detail = objectDetails({ kind: 'unit', id: 'B-01' }, state)!
    expect(detail.name).toBe('装甲突击群')
    expect(detail.activity).toBe(state.tasks!['B-01'])
    expect(detail.rows.find((r) => r.label === '现有成员')?.value).not.toContain('/ 0')
    expect(detail.rows.some((r) => r.label === '可用弹药')).toBe(true)
    state.frame.strength['B-01'] = 0
    expect(objectDetails({ kind: 'unit', id: 'B-01' }, state)?.activity).toBe('已退出战场')
  })
  it('建筑展示实际生产、采矿与耐久状态', () => {
    const state = snapshot(20)
    const inspect = (id: string) => objectDetails({ kind: 'site', id }, state)!
    expect(inspect('blue-camp').activity).toBe(state.base!.lines['blue-camp']!.status)
    expect(inspect('blue-lumber').activity).toBe(state.base!.economy.production['blue-lumber'])
    expect(inspect('blue-refinery').activity).toContain('矿车')
    expect(inspect('blue-hq').rows.find((r) => r.label === '基地耐久')?.value).toBe(
      `${state.base!.hp.blue} / 100`,
    )
    expect(inspect('mid').side).toBe('中立')
  })
  it('搬移后坐标同步，回到建造之前、移除对象后不显示幽灵卡片', () => {
    const state = snapshot()
    const site = {
      id: 'site-test',
      name: '测试兵营',
      kind: 'barracks' as const,
      p: [220, 150] as [number, number],
      at: 10,
      team: 'blue' as const,
    }
    state.base!.sites = [...state.base!.sites, site]
    const selection = { kind: 'site' as const, id: site.id }
    expect(objectDetails(selection, state)).toBeUndefined()
    state.time = 10
    expect(objectDetails(selection, state)?.position).toEqual([220, 150])
    site.p = [260, 150]
    expect(objectDetails(selection, state)?.position).toEqual([260, 150])
    state.base!.sites = state.base!.sites.filter((s) => s.id !== site.id)
    expect(objectDetails(selection, state)).toBeUndefined()
    expect(objectDetails({ kind: 'unit', id: '不存在' }, state)).toBeUndefined()
  })
})
