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
  expect((scene.fog as T.FogExp2).density).toBeGreaterThan(originalFog.density)
  const first = Array.from(rain.geometry.getAttribute('position').array)
  effects.update(storm, 5, new T.Vector3(), 300)
  expect(Array.from(rain.geometry.getAttribute('position').array)).not.toEqual(first)
  effects.update({ ...storm, rain: 0, hail: 0, snow: 1 }, 5, new T.Vector3(), 300)
  expect(snow.visible).toBe(true)
  expect(rain.visible || hail.visible).toBe(false)
  expect(scene.children).toHaveLength(4)
  effects.dispose()
  expect(scene.children).toHaveLength(0)
  expect(scene.fog).toBe(originalFog)
  expect(scene.background).toBe(background)
  expect(sun.intensity).toBe(2.45)
  disposals.forEach((dispose) => expect(dispose).toHaveBeenCalledOnce())
})
