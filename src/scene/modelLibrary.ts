import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { buildMilitaryModel, modelMaterials } from './militaryModels'
import { buildBaseSites } from './baseSites'
import { bayBounds } from '../domain/battleBoard'
import type { ModelKind } from '../domain/formationCatalog'
import type { BaseSite } from '../domain/baseMatch'
import type { Team } from '../domain/scenario'

// 在本地生成 GLB 给 Cesium 复用；不依赖外部模型地址、账户或令牌。
export function createModelLibrary(onReady: () => void) {
  const urls = new Map<string, string>(),
    pending = new Set<string>()
  let disposed = false
  function request(key: string, build: () => T.Object3D) {
    if (disposed || pending.has(key)) return urls.get(key)
    pending.add(key)
    const root = build()
    void new GLTFExporter()
      .parseAsync(root, { binary: true })
      .then((data) => {
        if (disposed || !(data instanceof ArrayBuffer)) return
        urls.set(key, URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' })))
        onReady()
      })
      .catch((error) => {
        console.warn('原创模型导出失败，保留地图标记', error)
      })
      .finally(() => {
        const geometries = new Set<T.BufferGeometry>(),
          materials = new Set<T.Material>()
        root.traverse((o) => {
          if (o instanceof T.Mesh) {
            geometries.add(o.geometry)
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m)
          }
        })
        geometries.forEach((g) => g.dispose())
        materials.forEach((m) => m.dispose())
      })
    return urls.get(key)
  }
  return {
    unit(model: ModelKind, team: Team) {
      return request(`${model}/${team}`, () => {
        const materials = modelMaterials(team)
        const root = buildMilitaryModel(model, materials)
        // Three 的 +Z 向前，经 glTF Y-up 转换后与 Cesium heading 约定对齐。
        root.rotation.y = Math.PI
        const used = new Set<T.Material>()
        root.traverse((o) => {
          if (o instanceof T.Mesh) used.add(o.material as T.Material)
        })
        Object.values(materials).forEach((m) => {
          if (!used.has(m)) m.dispose()
        })
        return root
      })
    },
    site(site: BaseSite) {
      return request(`site/${site.kind}/${site.team ?? 'neutral'}`, () => {
        const root = buildBaseSites([{ ...site, p: [0, 0] }], bayBounds).root
        // 导出单座建筑，不包含随精炼厂生成的动态矿车。
        const building = root.children[0]!
        building.position.set(0, 0, 0)
        for (const child of root.children.slice(1)) child.visible = false
        return root
      })
    },
    dispose() {
      disposed = true
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls.clear()
    },
  }
}
