import { expect, it } from 'vitest'
import { atTime, bayBounds, elevation, validPoint, validSegment } from '../src/domain/battleBoard'
import { baseDemo, startingSites } from '../src/domain/baseMatch'
import { addFacility, createFieldPlayback } from '../src/domain/fieldSimulation'
import { biomeAt, biomes, fieldBounds } from '../src/domain/fieldMaps'

it.each([...biomes, 'mixed'] as const)('%s 的开局设施、生产、矿车和编队路线使用同一地图', (id) => {
  const bounds = fieldBounds(id)!,
    sites = startingSites(bounds),
    teams = baseDemo(bounds)
  for (const site of sites) expect(validPoint('walkers', site.p, bounds)).toBe(true)
  for (const team of teams) {
    const points = team.orders[0]!.points
    for (const [i, p] of points.entries())
      expect(validSegment(team.kind, points[Math.max(0, i - 1)]!, p, bounds)).toBe(true)
    const [x, z] = points[0]!
    expect(atTime(team, 0, bounds)?.y).toBeCloseTo(elevation(x, z, bounds) + 0.45)
  }
  const sample = createFieldPlayback(teams, [], [], bounds)
  expect(sample(12).field.miners['blue-refinery']!.delivered).toBe(28)
  expect(sample(24).field.lines['blue-camp']!.produced).toBe(1)
  const hq = sites.find((s) => s.id === 'blue-hq')!
  expect(() => addFacility([], 'refinery', 'blue', hq.p, 1, bounds)).toThrow('太近')
})
it('五域相接，陆路可跨越全部地貌，边界内外按实际地图验证', () => {
  const bounds = fieldBounds('mixed')!
  expect(
    Array.from({ length: 5 }, (_, i) => biomeAt(0, (-0.8 + 0.4 * i) * bounds.z, bounds)),
  ).toEqual(biomes)
  expect(validSegment('convoy', [0, -700], [0, 700], bounds)).toBe(true)
  expect(validPoint('convoy', [1100, 700], bayBounds)).toBe(false)
  expect(addFacility([], 'factory', 'red', [1100, 700], 25, bounds).p).toEqual([1100, 700])
  expect(validPoint('wing', [1201, 0], bounds)).toBe(false)
  expect(fieldBounds('missing')).toBeUndefined()
})
