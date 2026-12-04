import { expect, it } from 'vitest'
import * as T from 'three'
import { buildFormation, buildDistantFormation, alignGroundMember } from '../src/scene/boardActors'
import { deploymentType } from '../src/domain/formationCatalog'
import type { Formation } from '../src/domain/battleBoard'

it('远近景保持混合编队的几何材质、横纵坡及炮塔姿态，减员与回看同步', () => {
  const unit: Formation = {
    id: 'B-model',
    team: 'blue',
    ...deploymentType('mechanized'),
    orders: [{ at: 0, points: [[40, 30]] }],
  }
  const root = buildFormation(unit),
    members = [...root.children],
    distant = buildDistantFormation(unit, members)
  root.add(distant.root)
  root.position.set(40, 12, 30)
  root.rotation.y = 0.7
  const height = (x: number, z: number) => 0.3 * x + 0.2 * z
  for (const member of members) {
    alignGroundMember(member, root.position, root.rotation.y, height)
    member.visible = false
    const turret = member.children.find((p) => p.userData.turret)
    if (turret) turret.rotation.y = 0.83
  }
  distant.update(7)
  const batches = distant.root.children as T.InstancedMesh[]
  expect(new Set(batches.map((b) => b.userData.modelKind))).toEqual(
    new Set(['ifv', 'infantry', 'truck']),
  )
  const sources: T.Mesh[] = []
  members[0]!.traverse((p) => {
    if (p instanceof T.Mesh) sources.push(p)
  })
  const matrix = new T.Matrix4()
  for (const part of sources) {
    const batch = batches.find((b) => b.geometry === part.geometry)!
    expect(batch).toBeDefined()
    expect(batch.material).toBe(part.material)
    expect(batch.count).toBe(2)
    batch.getMatrixAt(0, matrix)
    matrix.premultiply(distant.root.matrixWorld)
    matrix.elements.forEach((v, i) => expect(v).toBeCloseTo(part.matrixWorld.elements[i]!, 4))
    expect(batch.boundingSphere!.radius).toBeGreaterThan(0)
  }
  const member = members[1]!,
    position = new T.Vector3().setFromMatrixPosition(member.matrixWorld)
  expect(position.y).toBeCloseTo(height(position.x, position.z) + 0.08, 6)
  expect(member.rotation.x).not.toBe(0)
  expect(member.rotation.z).not.toBe(0)
  distant.update(2)
  expect(
    batches.filter((b) => b.userData.modelKind === 'infantry').every((b) => b.count === 0),
  ).toBe(true)
  expect(batches.filter((b) => b.userData.modelKind === 'truck').every((b) => b.count === 0)).toBe(
    true,
  )
  distant.update(7)
  expect(
    batches.filter((b) => b.userData.modelKind === 'infantry').every((b) => b.count === 4),
  ).toBe(true)
  // 实际轮胎与鞋底在平整场坪上的间隙很小，避免常量偏移造成悬空。
  for (const member of members) {
    alignGroundMember(member, root.position, root.rotation.y, () => 12)
    root.updateMatrixWorld(true)
    const bottom = new T.Box3().setFromObject(member, true).min.y
    expect(bottom - 12).toBeGreaterThanOrEqual(-0.05)
    expect(bottom - 12).toBeLessThan(0.18)
  }
  const geos = new Set<T.BufferGeometry>(),
    mats = new Set<T.Material>()
  root.traverse((p) => {
    if (p instanceof T.Mesh) {
      geos.add(p.geometry)
      ;(Array.isArray(p.material) ? p.material : [p.material]).forEach((m) => mats.add(m))
      if (p instanceof T.InstancedMesh) p.dispose()
    }
  })
  geos.forEach((g) => g.dispose())
  mats.forEach((m) => m.dispose())
})
