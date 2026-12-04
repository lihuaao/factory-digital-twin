import { describe, expect, it } from 'vitest'
import * as T from 'three'
import { bayBounds, coast, elevation } from '../src/domain/battleBoard'
import { startingSites, type BaseSite } from '../src/domain/baseMatch'
import { createConstructionTerrain, facilityFootprint } from '../src/domain/constructionTerrain'
import { addFacility, moveFacility } from '../src/domain/facilityOrders'
import { fieldBounds } from '../src/domain/fieldMaps'
import { buildBaseSites } from '../src/scene/baseSites'
import { buildCoast } from '../src/scene/boardCoast'

const camp: BaseSite = {
  id: 'test-camp',
  name: '坡地兵营',
  kind: 'barracks',
  p: [220, 150],
  at: 0,
  team: 'blue',
}

describe('自动整地与地基', () => {
  it('完整占地必须在陆地内；按建筑尺寸拒绝重叠，中心在陆地也不能跨海建设', () => {
    expect(() => addFacility([], 'barracks', 'blue', [coast(0) + 8, 0], 0, bayBounds, [])).toThrow(
      '整块地基',
    )
    expect(() => addFacility([], 'barracks', 'blue', [305, 0], 0, bayBounds, [])).toThrow(
      '整块地基',
    )
    expect(() => addFacility([camp], 'barracks', 'blue', [240, 150], 0, bayBounds, [])).toThrow(
      '太近',
    )
    expect(() =>
      moveFacility(
        [camp],
        { action: 'move', site: camp.id, team: 'blue', at: 1, p: [coast(0) + 8, 0] },
        bayBounds,
      ),
    ).toThrow('整块地基')
    const coastal = { ...camp, p: [coast(0) + 30, 0] as [number, number] }
    const surface = createConstructionTerrain(bayBounds, [coastal])
    for (const z of [-10, 0, 10]) {
      const x = coast(z) - 2
      expect(surface.heightAt(x, z)).toBe(elevation(x, z, bayBounds))
    }
  })
  it('海湾、丘陵及大地图所有设施角点共面，相邻场坪没有穿插；远离地基保持自然地形', () => {
    for (const bounds of [bayBounds, fieldBounds('hills')!, fieldBounds('mixed')!]) {
      const sites = startingSites(bounds),
        surface = createConstructionTerrain(bounds, sites)
      for (const site of sites) {
        const size = facilityFootprint(site.kind),
          center = surface.heightAt(...site.p)
        for (const dx of [-size.x, 0, size.x])
          for (const dz of [-size.z, 0, size.z])
            expect(surface.heightAt(site.p[0] + dx, site.p[1] + dz)).toBeCloseTo(center, 8)
      }
      expect(surface.heightAt(-bounds.x, 0)).toBe(elevation(-bounds.x, 0, bounds))
    }
  })
  it('整地可重复回放，搬移后旧址恢复、新址整平，坡脚连续', () => {
    const old = createConstructionTerrain(bayBounds, [camp])
    const sites = moveFacility(
      [camp],
      { action: 'move', site: camp.id, team: 'blue', at: 12, p: [250, -150] },
      bayBounds,
    )
    const moved = createConstructionTerrain(bayBounds, sites)
    expect(moved.heightAt(...camp.p)).toBe(elevation(...camp.p, bayBounds))
    expect(moved.cleared(...camp.p)).toBe(false)
    expect(moved.cleared(...sites[0]!.p)).toBe(true)
    expect(createConstructionTerrain(bayBounds, [camp]).heightAt(...camp.p)).toBe(
      old.heightAt(...camp.p),
    )
    const pad = old.foundations[0]!
    for (let x = camp.p[0] - 60; x < camp.p[0] + 60; x += 0.5) {
      expect(Math.abs(old.heightAt(x + 0.01, camp.p[1]) - old.heightAt(x, camp.p[1]))).toBeLessThan(
        0.03,
      )
    }
    expect(old.heightAt(pad.x + pad.halfX, pad.z)).toBeCloseTo(pad.height, 8)
  })
  it('实际三角网与建筑四角贴合，远景不降级场坪，地基和道路内清除植被', () => {
    const surface = createConstructionTerrain(bayBounds, [camp]),
      scene = new T.Scene()
    const coastView = buildCoast(scene, bayBounds, surface),
      buildings = buildBaseSites([camp], bayBounds, surface.heightAt)
    scene.add(buildings.root)
    scene.updateMatrixWorld(true)
    const building = buildings.root.getObjectByName(`facility-${camp.id}`)!
    const size = facilityFootprint(camp.kind),
      ray = new T.Raycaster()
    for (const distant of [false, true]) {
      coastView.setDistant(distant)
      for (const dx of [-size.x, 0, size.x])
        for (const dz of [-size.z, 0, size.z]) {
          ray.set(new T.Vector3(camp.p[0] + dx, 150, camp.p[1] + dz), new T.Vector3(0, -1, 0))
          const hit = ray.intersectObject(coastView.ground)[0]!
          expect(hit.point.y).toBeCloseTo(building.position.y, 4)
        }
    }
    const matrix = new T.Matrix4(),
      point = new T.Vector3()
    scene.traverse((obj) => {
      if (!(obj instanceof T.InstancedMesh) || obj.name !== 'terrain-vegetation') return
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, matrix)
        point.setFromMatrixPosition(matrix)
        expect(surface.cleared(point.x, point.z, 2.9)).toBe(false)
      }
    })
    // 更新沿用同一地表缓冲，不随建设累积地形网格。
    const geo = coastView.ground.geometry
    coastView.setSurface(createConstructionTerrain(bayBounds, []))
    expect(coastView.ground.geometry).toBe(geo)
    ray.set(
      new T.Vector3(...([camp.p[0], 150, camp.p[1]] as [number, number, number])),
      new T.Vector3(0, -1, 0),
    )
    expect(ray.intersectObject(coastView.ground)[0]!.point.y).toBeCloseTo(
      elevation(...camp.p, bayBounds),
      0,
    )
    const geos = new Set<T.BufferGeometry>(),
      mats = new Set<T.Material>()
    scene.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        geos.add(obj.geometry)
        ;(Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) => mats.add(m))
        if (obj instanceof T.InstancedMesh) obj.dispose()
      }
    })
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
    coastView.texture.dispose()
  })
  it('海湾保留宽缓山脊和谷地，避免原先陡凸的高频地形', () => {
    let highest = 0,
      lowest = Infinity,
      maxSlope = 0
    for (let x = 0; x <= 300; x += 5)
      for (let z = -195; z <= 195; z += 5) {
        const h = elevation(x, z, bayBounds)
        highest = Math.max(highest, h)
        lowest = Math.min(lowest, h)
        maxSlope = Math.max(
          maxSlope,
          Math.hypot(elevation(x + 1, z, bayBounds) - h, elevation(x, z + 1, bayBounds) - h),
        )
      }
    expect(highest).toBeGreaterThan(25)
    expect(highest).toBeLessThan(50)
    expect(highest - lowest).toBeGreaterThan(20)
    expect(maxSlope).toBeLessThan(1.1)
  })
})
