import { describe, expect, it } from 'vitest'
import { sampleWeather, weatherLabels, weatherPeriod } from '../src/domain/weather'
import type { FieldMap } from '../src/domain/fieldMaps'

describe('可复现随机组合天气', () => {
  it('相同种子与时间得到相同天气，回看不依赖调用顺序', () => {
    const before = sampleWeather(1234, 16)
    sampleWeather(1234, 160)
    expect(sampleWeather(1234, 16)).toEqual(before)
    expect(sampleWeather(5678, 16)).not.toEqual(before)
    expect(sampleWeather(1234, 0)).not.toEqual(sampleWeather(1234, weatherPeriod * 5 + 10))
  })
  it('全年候选都可抽中，风雨雾可以叠加，晴雨与雨雪互斥', () => {
    const seen = new Set<string>()
    let storm = false
    for (let seed = 0; seed < 120; seed++)
      for (let time = 0; time < weatherPeriod * 4; time += 13) {
        const weather = sampleWeather(seed, time)
        weatherLabels(weather).forEach((label) => seen.add(label))
        expect(weather.snow > 0 && (weather.rain > 0 || weather.hail > 0)).toBe(false)
        if (weather.sunny) expect(weather.rain + weather.snow + weather.hail).toBe(0)
        for (const key of ['rain', 'snow', 'hail', 'wind', 'fog', 'cloud'] as const) {
          expect(weather[key]).toBeGreaterThanOrEqual(0)
          expect(weather[key]).toBeLessThanOrEqual(1)
        }
        if (weather.wind > 0.9 && weather.rain > 0.9 && weather.fog > 0.7) storm = true
      }
    expect(storm).toBe(true)
    for (const label of ['晴天', '雨', '雪', '冰雹', '狂风', '大雾', '暴雨'])
      expect(seen.has(label)).toBe(true)
  })
  it('交替边界连续，地貌候选保持教学约束', () => {
    const boundary = sampleWeather(24, 0).nextChange
    const before = sampleWeather(24, boundary - 0.0001)
    const after = sampleWeather(24, boundary)
    for (const key of ['rain', 'snow', 'hail', 'wind', 'fog', 'cloud', 'windX', 'windZ'] as const)
      expect(after[key]).toBeCloseTo(before[key], 4)
    for (const map of ['glacier', 'desert', 'rainforest', 'marsh'] as FieldMap[]) {
      for (let seed = 0; seed < 60; seed++) {
        const weather = sampleWeather(seed, 20, map)
        if (map === 'glacier') expect(weather.rain + weather.hail).toBe(0)
        else expect(weather.snow).toBe(0)
      }
    }
  })
  it('天气保持数分钟，过渡历时至少一分钟，所有强度与风向平滑变化', () => {
    for (let seed = 0; seed < 20; seed++) {
      const initial = sampleWeather(seed, 0)
      expect(initial.nextChange).toBeGreaterThanOrEqual(240)
      expect(initial.nextChange).toBeLessThanOrEqual(420)
      expect(sampleWeather(seed, 180).phase).toBe('持续')
      const boundary = initial.nextChange
      expect(sampleWeather(seed, boundary).phaseEnd - boundary).toBeGreaterThanOrEqual(60)
      for (let time = boundary - 1; time < boundary + 102; time++) {
        const a = sampleWeather(seed, time),
          b = sampleWeather(seed, time + 0.1)
        for (const key of [
          'rain',
          'snow',
          'hail',
          'fog',
          'cloud',
          'wind',
          'windX',
          'windZ',
        ] as const)
          expect(Math.abs(a[key] - b[key])).toBeLessThan(0.012)
        expect(Math.hypot(b.windX, b.windZ)).toBeCloseTo(b.wind, 8)
      }
    }
  })
  it('台风、雷雨和沙尘按地貌抽样，沙尘与降水不能共存，过渡仍连续', () => {
    const seen = new Set<string>()
    for (let seed = 0; seed < 80; seed++) {
      for (const map of ['desert', 'glacier', 'mixed', undefined] as const) {
        for (let time = 0; time < 900; time += 19) {
          const w = sampleWeather(seed, time, map),
            next = sampleWeather(seed, time + 0.01, map)
          weatherLabels(w).forEach((label) => seen.add(label))
          if (w.dust > 0) expect(w.rain + w.snow + w.hail).toBe(0)
          if (map === 'glacier') expect(w.dust + w.typhoon + w.thunder).toBe(0)
          for (const key of ['typhoon', 'thunder', 'dust'] as const) {
            expect(w[key]).toBeGreaterThanOrEqual(0)
            expect(w[key]).toBeLessThanOrEqual(1)
            expect(Math.abs(w[key] - next[key])).toBeLessThan(0.001)
          }
        }
      }
    }
    for (const label of ['台风', '雷雨', '沙尘暴']) expect(seen.has(label)).toBe(true)
  })
})
