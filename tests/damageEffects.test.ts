import { expect, it, vi } from 'vitest'
import * as T from 'three'
import { createDamageEffects } from '../src/scene/damageEffects'
import { createSkirmishPlayback } from '../src/domain/skirmish'
import { bayBounds } from '../src/domain/battleBoard'
import type { BoardView } from '../src/scene/boardView'
import { sampleWeather } from '../src/domain/weather'

it('车辆火焰贴近残骸多点燃烧，熄灭后保留烟柱，回看不留未来火焰', () => {
  const frame = createSkirmishPlayback()(0)
  frame.board.casualties = [
    {
      id: 'test',
      unit: 'B-01',
      slot: 0,
      model: 'tank',
      time: 1,
      p: { x: 20, y: 0, z: 20, heading: 0 },
    },
  ]
  const scene = new T.Scene()
  const effects = createDamageEffects(scene, () => 0)
  const state: BoardView = {
    bounds: bayBounds,
    formations: [],
    frame: frame.board,
    combat: frame.board,
    time: 3,
    selected: 'B-01',
    draft: [],
    edit: 'view',
    paths: false,
    labels: true,
    effects: true,
  }
  const flame = scene.getObjectByName('damage-fire') as T.Mesh<
    T.InstancedBufferGeometry,
    T.ShaderMaterial
  >
  const smoke = scene.getObjectByName('damage-smoke') as T.Mesh<
    T.InstancedBufferGeometry,
    T.ShaderMaterial
  >
  effects.update(state)
  expect(flame.geometry.instanceCount).toBe(10)
  expect(smoke.geometry.instanceCount).toBeGreaterThan(0)
  effects.update({ ...state, time: 15 })
  expect(flame.geometry.instanceCount).toBe(0)
  expect(smoke.geometry.instanceCount).toBeGreaterThan(0)
  const initialOpacity = Array.from(smoke.geometry.getAttribute('particleData').array).filter(
    (_, i) => i % 4 === 2,
  )
  effects.update({ ...state, time: 44 })
  const fadingOpacity = Array.from(smoke.geometry.getAttribute('particleData').array).filter(
    (_, i) => i % 4 === 2,
  )
  expect(Math.max(...fadingOpacity)).toBeLessThan(Math.max(...initialOpacity) * 0.2)
  effects.update({ ...state, time: 46 })
  expect(smoke.visible).toBe(false)
  effects.update({ ...state, time: 0 })
  expect(flame.visible).toBe(false)
  expect(smoke.geometry.instanceCount).toBe(0)
  effects.update(state)
  expect(smoke.visible).toBe(true)
  effects.update({ ...state, effects: false })
  expect(flame.visible).toBe(false)
  expect(smoke.visible).toBe(false)
  const geometry = vi.spyOn(flame.geometry, 'dispose'),
    material = vi.spyOn(flame.material, 'dispose')
  const smokeGeometry = vi.spyOn(smoke.geometry, 'dispose'),
    smokeMaterial = vi.spyOn(smoke.material, 'dispose'),
    smokeTexture = vi.spyOn(smoke.material.uniforms.smokeAtlas!.value as T.Texture, 'dispose')
  effects.dispose()
  expect(geometry).toHaveBeenCalledOnce()
  expect(material).toHaveBeenCalledOnce()
  expect(smokeGeometry).toHaveBeenCalledOnce()
  expect(smokeMaterial).toHaveBeenCalledOnce()
  expect(smokeTexture).toHaveBeenCalledOnce()
})

it('烟柱随同一天气风向偏移，切换风向不修改伤害快照', () => {
  const frame = createSkirmishPlayback()(30)
  const original = JSON.stringify(frame)
  const scene = new T.Scene()
  const effects = createDamageEffects(scene)
  const state: BoardView = {
    bounds: bayBounds,
    formations: frame.units,
    frame: frame.board,
    combat: frame.board,
    time: 30,
    selected: 'B-01',
    draft: [],
    edit: 'view',
    paths: false,
    labels: true,
    effects: true,
  }
  const weather = sampleWeather(1, 0)
  effects.update({ ...state, weather: { ...weather, windX: 1, windZ: 0 } })
  const smoke = scene.getObjectByName('damage-smoke') as T.Mesh<T.InstancedBufferGeometry>
  expect(smoke.geometry.instanceCount).toBeGreaterThan(0)
  const centers = smoke.geometry.getAttribute('particleCenter')
  const eastX = centers.getX(1),
    eastY = centers.getY(1)
  const originalParticles = Array.from(centers.array)
  effects.update({ ...state, weather: { ...weather, windX: -1, windZ: 0 } })
  expect(eastX).toBeGreaterThan(centers.getX(1))
  expect(eastY).toBe(centers.getY(1))
  effects.update({ ...state, time: 33 })
  effects.update({ ...state, weather: { ...weather, windX: 1, windZ: 0 } })
  expect(Array.from(centers.array)).toEqual(originalParticles)
  expect(JSON.stringify(frame)).toBe(original)
  effects.dispose()
})

it('三维损伤来自规则快照：倒地人员与残骸分开，回看清除未来效果，卸载释放实例池', () => {
  const sample = createSkirmishPlayback(),
    scene = new T.Scene()
  const effects = createDamageEffects(scene)
  const frame = sample(30)
  const state: BoardView = {
    bounds: bayBounds,
    formations: frame.units,
    time: 30,
    frame: frame.board,
    combat: frame.board,
    selected: 'B-01',
    draft: [],
    edit: 'view',
    paths: false,
    labels: true,
    effects: true,
  }
  effects.update(state)
  const wrecks = scene.getObjectByName('equipment-wrecks') as T.InstancedMesh
  const personnel = scene.getObjectByName('fallen-personnel') as T.InstancedMesh
  expect(wrecks.count).toBeGreaterThan(0)
  expect(personnel.count).toBeGreaterThan(0)
  const expected = wrecks.count
  effects.update({
    ...state,
    time: 0,
    formations: sample(0).units,
    combat: sample(0).board,
    frame: sample(0).board,
  })
  expect(wrecks.count).toBe(0)
  expect(personnel.count).toBe(0)
  effects.update(state)
  expect(wrecks.count).toBe(expected)
  const geometry = vi.spyOn(wrecks.geometry, 'dispose'),
    material = vi.spyOn(wrecks.material as T.Material, 'dispose'),
    instances = vi.spyOn(wrecks, 'dispose')
  effects.dispose()
  expect(scene.children).toHaveLength(0)
  expect(geometry).toHaveBeenCalledOnce()
  expect(material).toHaveBeenCalledOnce()
  expect(instances).toHaveBeenCalledOnce()
})
