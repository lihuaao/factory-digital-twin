import { describe, expect, it } from 'vitest'
import {
  atTime,
  demo,
  extendedBounds,
  giveRoute,
  makeTimeline,
  validPoint,
  validSegment,
  type Formation,
} from '../src/domain/battleBoard'

describe('编队部署与回放', () => {
  it('验证整段路线，两个合法海面端点之间也可能隔着陆地', () => {
    expect(validPoint('fleet', [-84, -150])).toBe(true)
    expect(validPoint('fleet', [-84, 75])).toBe(true)
    expect(validSegment('fleet', [-84, -150], [-84, 75])).toBe(false)
    expect(validPoint('convoy', [-150, 0])).toBe(false)
    expect(validPoint('wing', [-150, 0])).toBe(true)
    expect(validPoint('wing', [500, 0])).toBe(false)
  })
  it('扩图后可以跨旧边界延长路线，仍遵守新边界和海陆约束', () => {
    const ship = demo().find((u) => u.kind === 'fleet')!
    const outer = [-400, 250] as const
    expect(validPoint('fleet', [...outer])).toBe(false)
    expect(validPoint('fleet', [...outer], extendedBounds)).toBe(true)
    expect(validPoint('fleet', [400, 250], extendedBounds)).toBe(false)
    expect(validPoint('wing', [-470, 0], extendedBounds)).toBe(false)
    expect(giveRoute(ship, 0, [[...outer]])).toBe(ship)
    const route = giveRoute(ship, 0, [[...outer]], extendedBounds)
    expect(atTime(route, 180)).toMatchObject({ x: outer[0], z: outer[1] })
  })
  it('新路线从编辑时刻的位置出发，之前的回放保持一致', () => {
    const unit = demo()[0]!
    const p = atTime(unit, 8)!
    const next = giveRoute(unit, 8, [[93, 38]])
    expect(atTime(next, 3)).toEqual(atTime(unit, 3))
    const start = atTime(next, 8)!
    expect([start.x, start.z]).toEqual([p.x, p.z])
    expect(atTime(next, 180)?.x).toBeCloseTo(93)
    expect(giveRoute(unit, 8, [[-150, 0]])).toBe(unit)
  })
  it('部署前不在场，异阵营接触后扣分并退出，同阵营不交锋', () => {
    const a: Formation = {
      id: 'B',
      kind: 'convoy',
      team: 'blue',
      orders: [{ at: 10, points: [[30, 0]] }],
    }
    const b: Formation = { ...a, id: 'R', team: 'red' }
    expect(atTime(a, 9)).toBeUndefined()
    const frames = makeTimeline([a, b])
    expect(frames[9]!.contacts).toHaveLength(0)
    expect(frames[10]!.contacts).toHaveLength(1)
    expect(frames[60]!.strength.B).toBe(0)
    expect(frames[60]!.contacts).toHaveLength(0)
    expect(frames[90]!.events.filter((e) => e.kind === 'leave')).toHaveLength(2)
    expect(makeTimeline([a, { ...b, team: 'blue' }])[60]!.strength.B).toBe(100)
  })
  it('海陆空预设路线均可运行，事件回看可重复', () => {
    const groups = demo()
    for (const unit of groups) {
      const pts = unit.orders[0]!.points
      expect(
        pts.every(
          (p, i) => validPoint(unit.kind, p) && (!i || validSegment(unit.kind, pts[i - 1]!, p)),
        ),
      ).toBe(true)
    }
    const frames = makeTimeline(groups)
    for (const id of ['B-01', 'B-02', 'B-03'])
      expect(frames.some((f) => f.contacts.some((c) => c.a === id || c.b === id))).toBe(true)
    expect(makeTimeline(groups)[42]).toEqual(frames[42])
  })
})
