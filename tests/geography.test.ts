import { describe, expect, it } from 'vitest'
import { demoAnchor, fromGeographic, toGeographic } from '../src/domain/geography'

describe('虚构沙盘的地理映射', () => {
  it('原点落到演示锚点，东为 x 正向、南为 z 正向', () => {
    expect(toGeographic([0, 0])).toEqual([demoAnchor.longitude, demoAnchor.latitude])
    const [east, south] = toGeographic([100, 100])
    expect(east).toBeGreaterThan(demoAnchor.longitude)
    expect(south).toBeLessThan(demoAnchor.latitude)
  })
  it('地图边缘和跨日期变更线的拾取可还原到原沙盘位置', () => {
    for (const longitude of [122.1, 179.99]) {
      const anchor = { ...demoAnchor, longitude }
      for (const p of [
        [-1200, -800],
        [1200, 800],
        [0, 0],
      ] as const) {
        const geo = toGeographic([...p], anchor)
        const restored = fromGeographic([geo[0] > 180 ? geo[0] - 360 : geo[0], geo[1]], anchor)
        expect(restored[0]).toBeCloseTo(p[0], 6)
        expect(restored[1]).toBeCloseTo(p[1], 6)
      }
    }
  })
})
