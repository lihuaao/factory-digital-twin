import { describe, it, expect } from 'vitest'
import { preset, playMatch, firstDifference, replaceRoute, sites } from '../src/domain/harborMatch'
import { deploy, readScript } from '../src/domain/harborScript'
import { coast } from '../src/domain/battleBoard'
describe('港湾接力', () => {
  it('两张预设可分享，船到港、车交付的时间和胜负可重现', () => {
    for (const map of ['harbor', 'headland'] as const) {
      const s = preset(map),
        m = playMatch(s),
        f = m.frames[180]!
      expect(f.blue.score).toBe(map === 'headland' ? 3 : 2)
      expect(f.red.score).toBe(1)
      expect(f.blue.firstDock).toBeLessThan(f.blue.firstScore!)
      expect(firstDifference(m, playMatch(readScript(JSON.stringify(s))))).toBeNull()
    }
  })
  it('从首次交接分支，只改车队路线即可让红方先得分', () => {
    const s = preset(),
      m = playMatch(s),
      at = m.events.find((e) => e.kind === 'handoff')!.time
    const alt = playMatch(replaceRoute(s, 'B-01', at, [[0, 100]]))
    expect(alt.frames[180]!.blue.score).toBe(0)
    expect(alt.frames[180]!.red.score).toBe(2)
    expect(firstDifference(m, alt)).toBeGreaterThan(at)
  })
  it('对方在码头会暂停交接，离开后才能继续', () => {
    const s = preset(),
      dock = sites('harbor', false)[0]!.p
    const u = deploy(s, 'red', [{ kind: 'walkers', offset: [0, 0] }], [dock[0] + 8, dock[1]], 0)
    u.formations.at(-1)!.orders.push({
      at: 24,
      points: [
        [dock[0] + 8, dock[1]],
        [25, dock[1]],
      ],
    })
    const m = playMatch(u)
    expect(m.events.map((e) => e.kind)).toEqual(expect.arrayContaining(['pause', 'resume']))
  })
  it('涨潮开放外湾，腹地站提供额外积分', () => {
    const s = preset()
    s.expanded = true
    const x = coast(242)
    s.formations = [
      { id: 'B-02', team: 'blue', kind: 'fleet', orders: [{ at: 0, points: [[x - 12, 242]] }] },
      {
        id: 'B-01',
        team: 'blue',
        kind: 'convoy',
        orders: [
          { at: 0, points: [[x + 11, 242]] },
          {
            at: 53,
            points: [
              [x + 11, 242],
              [105, 247],
            ],
          },
        ],
      },
    ]
    const m = playMatch(s)
    expect(m.frames[44]!.blue.stage).toBe('sailing')
    expect(m.frames[180]!.blue.score).toBe(3)
  })
  it('备用泊位只在本方飞机点亮浮标后的时间窗内接收舰队', () => {
    const s = preset(),
      buoy = sites('harbor', false).find((p) => p.id === 'buoy')!,
      dock = sites('harbor', false).find((p) => p.id === 'cove')!
    const air = {
      ...s.formations.find((u) => u.kind === 'wing')!,
      orders: [{ at: 0, points: [buoy.p] }],
    }
    const ship = {
      ...s.formations.find((u) => u.kind === 'fleet')!,
      orders: [{ at: 46, points: [[dock.p[0] - 12, dock.p[1]] as const] }],
    }
    s.formations = [air, ship]
    expect(playMatch(s).frames[50]!.blue.stage).toBe('sailing')
    ship.orders[0]!.at = 45
    expect(playMatch(s).frames[45]!.blue.port).toBe('cove')
  })
  it('拒绝无效航线、重复编号和不支持的版本', () => {
    const s = preset()
    s.formations.push(s.formations[0]!)
    expect(() => readScript(JSON.stringify(s))).toThrow()
    expect(() => readScript('{"version":3}')).toThrow()
    expect(() =>
      deploy(preset(), 'blue', [{ kind: 'fleet', offset: [0, 0] }], [55, 34], 0),
    ).toThrow()
  })
})
