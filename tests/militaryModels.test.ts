import { expect, it, vi } from 'vitest'
import * as T from 'three'
import { buildFormation } from '../src/scene/boardActors'
import { buildMilitaryModel, modelMaterials } from '../src/scene/militaryModels'
import {
  deploymentOptions,
  deploymentType,
  formationInfo,
  modelNames,
} from '../src/domain/formationCatalog'

it('每种模板都能生成有限尺寸的可见模型，并把拾取ID传递到混合成员', () => {
  const errors = vi.spyOn(console, 'error')
  const covered = new Set<string>()
  for (const option of deploymentOptions) {
    const unit = { id: 'B-01', team: 'blue' as const, ...deploymentType(option.key), orders: [] }
    const group = buildFormation(unit)
    expect(group.children).toHaveLength(formationInfo(unit).count)
    group.children.forEach((child) => covered.add(child.userData.modelKind))
    group.updateMatrixWorld(true)
    const size = new T.Box3().setFromObject(group).getSize(new T.Vector3())
    expect(size.toArray().every((v) => Number.isFinite(v) && v > 0)).toBe(true)
    const materials = new Set<T.Material>()
    let meshes = 0
    group.traverse((o) => {
      expect(o.userData.formationId).toBe('B-01')
      if (o instanceof T.Mesh) {
        meshes++
        expect(o.geometry.getAttribute('position').count).toBeGreaterThan(0)
        expect(Array.from(o.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(
          true,
        )
        o.geometry.dispose()
        for (const mat of Array.isArray(o.material) ? o.material : [o.material]) materials.add(mat)
      }
    })
    expect(meshes).toBeGreaterThan(0)
    materials.forEach((m) => m.dispose())
  }
  expect([...covered].sort()).toEqual(Object.keys(modelNames).sort())
  expect(errors).not.toHaveBeenCalled()
  errors.mockRestore()
}, 30000) // 全编队几何预算检查，给软件渲染/并行构建机器留出时间。

it('新版单体保持浏览器几何预算，迷彩属性与法线完整', () => {
  for (const kind of Object.keys(modelNames) as (keyof typeof modelNames)[]) {
    const materials = modelMaterials('blue')
    const root = buildMilitaryModel(kind, materials)
    if (['tank', 'ifv', 'howitzer'].includes(kind)) {
      const turret = root.getObjectByName('aiming-turret')!
      expect(turret.userData.turret).toBe(true)
      turret.rotation.y = Math.PI / 2
      expect(root.rotation.y).toBe(0)
      expect(turret.children.length).toBeGreaterThan(0)
    }
    let triangles = 0
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const geometry = o.geometry
      const position = geometry.getAttribute('position')
      const normal = geometry.getAttribute('normal')
      expect(normal.count).toBe(position.count)
      expect(Array.from(normal.array).every(Number.isFinite)).toBe(true)
      if (o.material === materials.paint)
        expect(geometry.getAttribute('color').count).toBe(position.count)
      triangles += (geometry.index?.count ?? position.count) / 3
      geometry.dispose()
    })
    expect(triangles, kind).toBeLessThan(35000)
    expect(triangles, kind).toBeGreaterThan(500)
    Object.values(materials).forEach((m) => m.dispose())
  }
})

it('人物、车辆、飞机和舰艇使用同一米制，尾流不改变船体尺寸', async () => {
  const { modelSizeMeters } = await import('../src/domain/modelScale')
  for (const kind of Object.keys(modelNames) as (keyof typeof modelNames)[]) {
    const materials = modelMaterials('blue')
    const root = buildMilitaryModel(kind, materials)
    root.updateMatrixWorld(true)
    const bounds = new T.Box3()
    root.traverse((part) => {
      if (!(part instanceof T.Mesh) || part.name === 'wake') return
      part.geometry.computeBoundingBox()
      bounds.union(part.geometry.boundingBox!.clone().applyMatrix4(part.matrixWorld))
      part.geometry.dispose()
    })
    const { axis, size } = modelSizeMeters[kind]
    expect(bounds.getSize(new T.Vector3())[axis], kind).toBeCloseTo(size, 3)
    Object.values(materials).forEach((m) => m.dispose())
  }
})
