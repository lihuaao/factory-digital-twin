import { expect, it } from 'vitest'
import * as T from 'three'
import { createSmokeParticles } from '../src/scene/smokeParticles'

it('烟雾实例池有固定上限，随相机从远到近排序，清空后可再次使用', () => {
  const scene = new T.Scene()
  const smoke = createSmokeParticles(scene, 2)
  const camera = new T.PerspectiveCamera()
  camera.position.set(0, 0, 10)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  smoke.begin(1)
  smoke.add(0, 0, 2, 3, 3, 0.1, 1, 0.7, 0)
  smoke.add(0, 0, -2, 4, 4, 0.5, 2, 0.5, 0)
  smoke.add(0, 0, -4, 5, 5, 0.9, 3, 0.3, 0)
  smoke.end(camera)
  const geometry = smoke.mesh.geometry
  const centers = geometry.getAttribute('particleCenter')
  expect(geometry.instanceCount).toBe(2)
  expect(centers.getZ(0)).toBe(-2)
  expect(geometry.getAttribute('particleSize').getX(0)).toBe(4)
  camera.position.z = -10
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  smoke.end(camera)
  expect(centers.getZ(0)).toBe(2)
  smoke.begin(2)
  smoke.end(camera)
  expect(smoke.mesh.visible).toBe(false)
  smoke.add(1, 2, 3, 4, 5, 0, 0, 1, 0)
  smoke.end(camera)
  expect(geometry.instanceCount).toBe(1)
  expect(smoke.mesh.visible).toBe(true)
  smoke.dispose()
  expect(scene.children).toHaveLength(0)
})
