import * as T from 'three'
import { formationInfo, type Formation } from '../domain/battleBoard'
import { buildMilitaryModel, modelMaterials } from './militaryModels'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
export const teamColor = { blue: '#67d8ed', red: '#ff897a' }
export function formationLayout(unit: Formation) {
  const info = formationInfo(unit)
  const spacing =
    unit.kind === 'fleet'
      ? unit.profile === 'carrier'
        ? 21
        : 13
      : unit.kind === 'wing'
        ? 15
        : unit.kind === 'walkers' && !unit.profile
          ? 2.5
          : info.members.every((m) => ['infantry', 'specialist', 'marine'].includes(m))
            ? 2.5
            : 6
  return info.members.map((kind, i) => ({
    kind,
    x: i === 0 ? 0 : (i % 2 ? -1 : 1) * spacing,
    z: i === 0 ? 0 : -Math.ceil(i / 2) * spacing * 1.4,
  }))
}
export function buildFormation(unit: Formation) {
  const group = new T.Group(),
    materials = modelMaterials(unit.team)
  formationLayout(unit).forEach(({ kind, x, z }) => {
    const model = buildMilitaryModel(kind, materials)
    model.position.set(x, 0, z)
    group.add(model)
  })
  const used = new Set<T.Material>()
  group.traverse((obj) => {
    if (obj instanceof T.Mesh)
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) used.add(mat)
  })
  for (const mat of Object.values(materials)) if (!used.has(mat)) mat.dispose()
  group.traverse((obj) => (obj.userData.formationId = unit.id))
  return group
}
// 远处使用单次实例化绘制；近处恢复每个成员的原创模型。
export function buildDistantFormation(unit: Formation, members: T.Object3D[]) {
  // 远景装甲保留履带、车体、炮塔及炮管轮廓，避免总览退化为单纯方块。
  const armorOutline = () => {
    const parts = [
      new T.BoxGeometry(3.2, 1.3, 5.6),
      new T.BoxGeometry(0.65, 1.1, 5.7).translate(-1.7, -0.2, 0),
      new T.BoxGeometry(0.65, 1.1, 5.7).translate(1.7, -0.2, 0),
    ]
    const lead = formationInfo(unit).members[0]!
    if (['tank', 'ifv', 'howitzer'].includes(lead)) {
      parts.push(
        new T.BoxGeometry(1.9, 0.8, 2.2).translate(0, 0.9, 0.2),
        new T.BoxGeometry(0.22, 0.22, lead === 'howitzer' ? 4.7 : 3.5).translate(0, 1, 2.3),
      )
    } else {
      parts.push(new T.BoxGeometry(2.8, 1.5, 1.8).translate(0, 0.8, 1.5))
      const launch = ['rocket', 'mlrs', 'sam'].includes(lead)
      parts.push(
        new T.BoxGeometry(2.6, launch ? 1 : 1.8, 3.2)
          .rotateX(launch ? -0.3 : 0)
          .translate(0, 1.1, -1),
      )
    }
    const result = mergeGeometries(parts)!
    parts.forEach((p) => p.dispose())
    return result
  }
  const outline =
    unit.kind === 'wing'
      ? new T.ConeGeometry(3.4, 9, 3).rotateX(Math.PI / 2)
      : unit.kind === 'fleet'
        ? new T.SphereGeometry(1, 5, 3).scale(2, 1, 5)
        : unit.kind === 'walkers'
          ? new T.CapsuleGeometry(0.65, 1.5, 1, 4)
          : armorOutline()
  const mesh = new T.InstancedMesh(
    outline,
    new T.MeshLambertMaterial({ color: unit.team === 'blue' ? '#75a4ae' : '#bd8773' }),
    members.length,
  )
  const pose = new T.Object3D()
  members.forEach((member, i) => {
    pose.position.copy(member.position)
    pose.position.y = 1
    pose.updateMatrix()
    mesh.setMatrixAt(i, pose.matrix)
  })
  mesh.visible = false
  mesh.userData.formationId = unit.id
  return mesh
}
