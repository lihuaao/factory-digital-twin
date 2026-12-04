import * as T from 'three'
import type { Formation } from '../domain/battleBoard'
import { buildMilitaryModel, modelMaterials } from './militaryModels'
import { formationLayout } from '../domain/formationLayout'
export { formationLayout } from '../domain/formationLayout'
export const teamColor = { blue: '#67d8ed', red: '#ff897a' }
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
// 远景按真实装备及部件合批，几何和材质直接复用近景模型。
// 混合编队中的步兵、补给车等保留自己的模型，不能套用领队的占位轮廓。
export function buildDistantFormation(unit: Formation, members: T.Object3D[]) {
  const root = new T.Group()
  root.name = 'formation-instances'
  const groups = new Map<string, { slot: number; part: T.Mesh; member: T.Object3D }[]>()
  members.forEach((member, i) => {
    function visit(part: T.Object3D, path: string) {
      if (part instanceof T.Mesh) {
        const key = `${member.userData.modelKind}/${path}`
        const group = groups.get(key) ?? []
        group.push({ slot: i, part, member })
        groups.set(key, group)
      }
      part.children.forEach((child, index) => visit(child, `${path}/${index}`))
    }
    visit(member, '')
  })
  const batches = [...groups.values()].map((sources) => {
    const source = sources[0]!.part
    const mesh = new T.InstancedMesh(source.geometry, source.material, sources.length)
    mesh.userData.formationId = unit.id
    mesh.userData.modelKind = sources[0]!.member.userData.modelKind
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.castShadow = source.castShadow
    mesh.receiveShadow = source.receiveShadow
    root.add(mesh)
    return { mesh, sources }
  })
  const inverse = new T.Matrix4(),
    matrix = new T.Matrix4()
  root.visible = false
  return {
    root,
    update(remaining: number) {
      const parent = root.parent
      if (!parent) return
      parent.updateWorldMatrix(true, true)
      inverse.copy(root.matrixWorld).invert()
      for (const { mesh, sources } of batches) {
        mesh.count = 0
        for (const { slot, part, member } of sources) {
          if (slot >= remaining) continue
          // 成员根节点由远近景切换隐藏；部件自身的可见状态（如尾流）仍须遵守。
          let visible = true
          for (let node: T.Object3D | null = part; node && node !== member; node = node.parent)
            visible &&= node.visible
          if (!visible) continue
          matrix.multiplyMatrices(inverse, part.matrixWorld)
          mesh.setMatrixAt(mesh.count++, matrix)
        }
        mesh.instanceMatrix.needsUpdate = true
        // 地形高度、转向和减员均会改变实例包围体，拾取和视锥裁剪同步更新。
        mesh.computeBoundingSphere()
        mesh.computeBoundingBox()
      }
    },
  }
}

// 两种绘制方式共用成员姿态；禁止只按编队中心高度摆放远景成员。
export function alignGroundMember(
  member: T.Object3D,
  origin: T.Vector3,
  heading: number,
  elevation: (x: number, z: number) => number,
) {
  const sin = Math.sin(heading),
    cos = Math.cos(heading)
  const x = origin.x + member.position.x * cos + member.position.z * sin
  const z = origin.z - member.position.x * sin + member.position.z * cos
  // 模型轮胎/鞋底已以局部 y≈0 建模，仅留微小余量，避免整队悬浮。
  member.position.y = elevation(x, z) - origin.y + 0.08
  if (!member.userData.walker) {
    const facing = heading + member.rotation.y,
      fs = Math.sin(facing),
      fc = Math.cos(facing)
    const rise = elevation(x + 2 * fs, z + 2 * fc) - elevation(x - 2 * fs, z - 2 * fc)
    const bank = elevation(x + 1.5 * fc, z - 1.5 * fs) - elevation(x - 1.5 * fc, z + 1.5 * fs)
    member.rotation.x = -Math.atan2(rise, 4)
    member.rotation.z = Math.atan2(bank, 3)
  }
}
