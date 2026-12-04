import { expect, it, vi } from 'vitest'
import * as T from 'three'
import { createWeatherEffects } from '../src/scene/weatherEffects'
import { sampleWeather } from '../src/domain/weather'

it('风雨雾可同时显示，固定粒子池复用并释放全部图形资源', () => {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight('white', 2.45)
  const background = new T.Color('#a6b3ac'),
    originalFog = new T.FogExp2('#a6b3ac', 0.00125)
  scene.background = background
  scene.fog = originalFog
  const effects = createWeatherEffects(scene, sun)
  const rain = scene.getObjectByName('weather-rain') as T.LineSegments
  const wind = scene.getObjectByName('weather-wind') as T.LineSegments
  const snow = scene.getObjectByName('weather-snow') as T.Points
  const hail = scene.getObjectByName('weather-hail') as T.Points
  const disposals = [rain, wind, snow, hail].flatMap((pool) => [
    vi.spyOn(pool.geometry, 'dispose'),
    vi.spyOn(pool.material as T.Material, 'dispose'),
  ])
  const storm = {
    ...sampleWeather(1, 0),
    cloud: 1,
    rain: 1,
    wind: 1,
    windX: 1,
    windZ: 0,
    snow: 0,
    hail: 0.7,
    fog: 0.8,
    sunny: false,
  }
  effects.update(storm, 4, new T.Vector3(), 300)
  expect(rain.visible && wind.visible && hail.visible).toBe(true)
  expect(snow.visible).toBe(false)
  const fog = scene.fog as unknown as T.Fog
  expect(T.MathUtils.smoothstep(300, fog.near, fog.far)).toBeGreaterThan(0.05)
  const first = Array.from(rain.geometry.getAttribute('position').array)
  effects.update(storm, 5, new T.Vector3(), 300)
  expect(Array.from(rain.geometry.getAttribute('position').array)).not.toEqual(first)
  effects.update({ ...storm, rain: 0, hail: 0, snow: 1 }, 5, new T.Vector3(), 300)
  expect(snow.visible).toBe(true)
  expect(rain.visible || hail.visible).toBe(false)
  expect(scene.children).toHaveLength(5)
  effects.dispose()
  expect(scene.children).toHaveLength(0)
  expect(scene.fog).toBe(originalFog)
  expect(scene.background).toBe(background)
  expect(sun.intensity).toBe(2.45)
  disposals.forEach((dispose) => expect(dispose).toHaveBeenCalledOnce())
})

it('雷雨闪光可回放，关闭动画不会定格闪电；沙尘不增加实例分配且卸载释放', () => {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight('white', 2.45)
  const effects = createWeatherEffects(scene, sun)
  const lightning = scene.getObjectByName('weather-lightning') as T.LineSegments
  const dust = scene.getObjectByName('weather-dust') as T.Mesh<T.InstancedBufferGeometry>
  const dispose = vi.spyOn(dust.geometry, 'dispose')
  const state = { ...sampleWeather(1, 0), thunder: 1, dust: 0 }
  effects.update(state, 6.58, new T.Vector3(), 300)
  expect(lightning.visible).toBe(true)
  const intensity = sun.intensity
  effects.update(state, 7, new T.Vector3(), 300)
  expect(lightning.visible).toBe(false)
  expect(sun.intensity).toBeLessThan(intensity)
  effects.update(state, 6.58, new T.Vector3(), 300)
  expect(sun.intensity).toBe(intensity)
  effects.update(state, 6.58, new T.Vector3(), 300, false)
  expect(lightning.visible).toBe(false)
  effects.update({ ...state, thunder: 0, dust: 1 }, 3, new T.Vector3(), 300)
  expect(dust.visible).toBe(true)
  const positions = dust.geometry.getAttribute('center')
  const first = Array.from(positions.array)
  effects.update({ ...state, thunder: 0, dust: 1 }, 5, new T.Vector3(), 300)
  expect(dust.geometry.getAttribute('center')).toBe(positions)
  expect(Array.from(positions.array)).not.toEqual(first)
  effects.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

it('大雾保留近处与观察中心的细节，远处逐渐变浓，各地图尺度和缩放下不整屏泛白', () => {
  for (const density of [0.00125, 0.00032]) {
    const scene = new T.Scene(),
      sun = new T.DirectionalLight()
    scene.fog = new T.FogExp2('#a6b3ac', density)
    const effects = createWeatherEffects(scene, sun)
    const state = { ...sampleWeather(1, 0), fog: 1, rain: 0, snow: 0 }
    for (const distance of [40, 300, 690, 3000]) {
      effects.update(state, 0, new T.Vector3(), distance)
      const fog = scene.fog as unknown as T.Fog
      const focus = T.MathUtils.smoothstep(distance, fog.near, fog.far)
      expect(T.MathUtils.smoothstep(10, fog.near, fog.far)).toBe(0)
      expect(focus).toBeLessThan(0.5)
      expect(T.MathUtils.smoothstep(distance * 1.5, fog.near, fog.far)).toBeGreaterThan(focus)
      const denseFar = fog.far
      effects.update({ ...state, fog: 0 }, 0, new T.Vector3(), distance)
      expect(fog.far).toBeGreaterThan(denseFar)
    }
    effects.dispose()
  }
})
