import { describe, expect, it } from 'vitest'
import {
  atTime,
  contactClock,
  memberCount,
  validPoint,
  type Formation,
} from '../src/domain/battleBoard'
import {
  composition,
  deploymentOptions,
  deploymentType,
  formationInfo,
  supportRoles,
  type Deployment,
} from '../src/domain/formationCatalog'
import { deploy, makeStamp, readScript } from '../src/domain/harborScript'
import { preset, remainingRoute } from '../src/domain/harborMatch'
import { createFieldPlayback } from '../src/domain/fieldSimulation'

function unit(id: string, key: Deployment, x = 40, z = 0): Formation {
  return {
    id,
    team: id.startsWith('B') ? 'blue' : 'red',
    ...deploymentType(key),
    orders: [{ at: 0, points: [[x, z]] }],
  }
}
describe('虚构模块化编队', () => {
  it('模板按陆海空通行并使用各自速度，海军陆战队仍在陆地', () => {
    for (const item of deploymentOptions) {
      const u = unit('B-01', item.key, item.kind === 'fleet' ? -200 : 40)
      expect(formationInfo(u).count).toBe(formationInfo(u).members.length)
      expect(validPoint(u.kind, u.orders[0]!.points[0]!)).toBe(true)
      u.orders[0]!.points.push([u.orders[0]!.points[0]![0], 100])
      expect(atTime(u, 2)!.z).toBeCloseTo(item.speed * 2)
      const remaining = remainingRoute(u, 2)
      expect(remaining.at(-1)).toEqual([u.orders[0]!.points[0]![0], 100])
    }
    expect(validPoint(deploymentType('marines').kind, [-200, 0])).toBe(false)
  })
  it('混合模型槽位随耐久减员，尾部补给成员退出后失去补给', () => {
    const u = unit('B-01', 'mechanized')
    expect(memberCount(u, 100)).toBe(7)
    expect(composition(u)).toContain('步兵战车 ×2')
    expect(supportRoles(u, 7).logistics).toBe(true)
    expect(memberCount(u, 85)).toBe(6)
    expect(supportRoles(u, memberCount(u, 85)).logistics).toBe(false)
    expect(memberCount(u, 0)).toBe(0)
    expect(memberCount('convoy', 100)).toBe(3)
  })
  it('导入、组合模板、再次部署保留编队类型，兼容旧剧本', () => {
    const original = preset()
    expect(readScript(JSON.stringify(original))).toEqual(original)
    const s = deploy(
      original,
      'blue',
      [{ ...deploymentType('mechanized'), offset: [0, 0] }],
      [70, 70],
      0,
    )
    expect(readScript(JSON.stringify(s))).toEqual(s)
    const stamp = makeStamp([s.formations.at(-1)!], 0)
    expect(stamp[0]?.profile).toBe('mechanized')
    const copied = deploy(s, 'red', stamp, [130, 70], 0).formations.at(-1)!
    expect(copied).toMatchObject({ team: 'red', kind: 'convoy', profile: 'mechanized' })
    for (const profile of ['unknown', 'carrier', '__proto__', null]) {
      const bad = { ...s, formations: [{ ...s.formations.at(-1)!, profile }] }
      expect(() => readScript(JSON.stringify(bad))).toThrow('编队模板')
    }
  })
  it('通信支援仅影响附近同阵营同域编队，且不按多个节点叠加', () => {
    const blue = unit('B-01', 'walkers'),
      red = unit('R-01', 'walkers', 45)
    const support = unit('B-02', 'information', 40, 30)
    const tick = contactClock()
    tick([blue, red, support], 0)
    const frame = tick([blue, red, support], 1)
    expect(frame.strength['B-01']).toBe(98)
    expect(frame.strength['R-01']).toBe(97)
    expect(frame.support?.['B-01']?.command).toBe(true)
    const far = unit('B-03', 'information', 170, 0)
    const plane = unit('B-04', 'fighters')
    expect(tick([blue, red, far, plane], 2).support?.['B-01']?.command).toBe(false)
    const doubled = contactClock()
    doubled([blue, red, support, unit('B-03', 'information', 40, 32)], 0)
    expect(
      doubled([blue, red, support, unit('B-03', 'information', 40, 32)], 1).strength['B-01'],
    ).toBe(98)
  })
  it('补给只在脱离接触后恢复，退出编队不复活，旧编队无自带补给', () => {
    const b = unit('B-01', 'walkers'),
      r = unit('R-01', 'walkers', 45),
      truck = unit('B-02', 'logistics', 40, 30)
    const tick = contactClock()
    tick([b, r, truck], 0)
    const fighting = tick([b, r, truck], 5)
    expect(fighting.strength['B-01']).toBe(97)
    expect(tick([b, truck], 10).strength['B-01']).toBe(98)
    expect(tick([b], 15).strength['B-01']).toBe(98)
    for (let t = 16; t < 80; t++) tick([b, r], t)
    expect(tick([b, truck], 80).strength['B-01']).toBe(0)
    expect(supportRoles(unit('B-03', 'convoy'), 3).logistics).toBe(false)
  })
  it('基地回放在跳转与倒看时保留新模板和协同状态', () => {
    const seed = [unit('B-01', 'rocket'), unit('R-01', 'armor', 60)]
    const sample = createFieldPlayback(seed)
    const future = sample(18)
    expect(sample(0).units[0]?.profile).toBe('rocket')
    expect(sample(18)).toEqual(future)
    expect(future.board.support?.['B-01']).toBeDefined()
  })
})
