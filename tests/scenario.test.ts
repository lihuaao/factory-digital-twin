import { describe, expect, it } from 'vitest'
import { advanceTime, routePoint, sampleUnit, terrainHeight, units } from '../src/domain/scenario'

describe('山地演示回放规则', () => {
  it('路线起终点精确，越界时间保持端点', () => {
    for (const unit of units) {
      expect(routePoint(unit.route, -1)).toEqual(unit.route[0])
      expect(routePoint(unit.route, 2)).toEqual(unit.route.at(-1))
      const end = sampleUnit(unit, unit.duration + 10)
      expect([end.x, end.z]).toEqual(unit.route.at(-1))
      expect(end.speed).toBe(0)
      expect(end.status).toBe('已到达')
    }
  })
  it('任意时刻可重现，地面与空中对象均与同一地形采样对齐', () => {
    for (const unit of units) {
      for (const time of [0, 30, 75, 120, 180]) {
        const p = sampleUnit(unit, time)
        expect(sampleUnit(unit, time)).toEqual(p)
        expect(p.y).toBeCloseTo(terrainHeight(p.x, p.z) + unit.altitude, 8)
        expect(Number.isFinite(p.heading)).toBe(true)
      }
    }
  })
  it('拖回旧时间重现同一位置，倍速与结束边界稳定', () => {
    const initial = sampleUnit(units[0]!, 25)
    sampleUnit(units[0]!, 120)
    expect(sampleUnit(units[0]!, 25)).toEqual(initial)
    expect(advanceTime(50, 2, 4)).toBe(58)
    expect(advanceTime(179, 2, 4)).toBe(180)
    expect(advanceTime(50, -3, 1)).toBe(50)
  })
})
