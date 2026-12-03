import { expect, it, vi } from 'vitest'
import * as T from 'three'
import { createDamageEffects } from '../src/scene/damageEffects'
import { createSkirmishPlayback } from '../src/domain/skirmish'
import { bayBounds } from '../src/domain/battleBoard'
import type { BoardView } from '../src/scene/boardView'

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
