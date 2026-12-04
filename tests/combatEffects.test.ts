import { expect, it, vi } from 'vitest'
import * as T from 'three'
import { createCombatEffects } from '../src/scene/combatEffects'
import { createSkirmishPlayback } from '../src/domain/skirmish'
import { bayBounds } from '../src/domain/battleBoard'
import type { BoardView } from '../src/scene/boardView'

it('命中火团仅在弹丸抵达后出现，回看与关闭效果清空实例且释放资源', () => {
  const frame = createSkirmishPlayback()(0)
  const position = { x: 20, y: 0, z: 20, heading: 0 }
  frame.board.shots = [
    {
      id: 'test-shell',
      time: 1,
      source: 'B-01',
      target: 'R-01',
      slot: 0,
      from: { ...position, x: -20 },
      to: position,
      projectile: 'shell',
      damage: 2,
    },
  ]
  const scene = new T.Scene()
  const effects = createCombatEffects(scene, () => 0)
  const state: BoardView = {
    bounds: bayBounds,
    formations: frame.units,
    frame: frame.board,
    combat: frame.board,
    time: 1.2,
    selected: 'B-01',
    draft: [],
    edit: 'view',
    paths: false,
    labels: true,
    effects: true,
  }
  const fire = scene.getObjectByName('impact-fireballs') as T.Mesh<
    T.InstancedBufferGeometry,
    T.ShaderMaterial
  >
  effects.update(state)
  expect(fire.geometry.instanceCount).toBe(0)
  effects.update({ ...state, time: 1.95 })
  expect(fire.geometry.instanceCount).toBe(11)
  expect(fire.material.wireframe).toBe(false)
  const before = Array.from(fire.geometry.getAttribute('particleCenter').array)
  effects.update({ ...state, time: 1.95 })
  expect(Array.from(fire.geometry.getAttribute('particleCenter').array)).toEqual(before)
  effects.update({ ...state, time: 0 })
  expect(fire.visible).toBe(false)
  effects.update({ ...state, time: 1.95, effects: false })
  expect(fire.geometry.instanceCount).toBe(0)
  const geometry = vi.spyOn(fire.geometry, 'dispose'),
    material = vi.spyOn(fire.material, 'dispose')
  effects.dispose()
  expect(scene.children).toHaveLength(0)
  expect(geometry).toHaveBeenCalledOnce()
  expect(material).toHaveBeenCalledOnce()
})
