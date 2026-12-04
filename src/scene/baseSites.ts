import * as T from 'three'
import type { BaseSite } from '../domain/baseMatch'
import type { FieldFrame } from '../domain/fieldSimulation'
import type { MapBounds } from '../domain/battleBoard'
import { ModelParts, mergeModelParts } from './modelGeometry'
import { buildMilitaryModel, modelMaterials } from './militaryModels'
import { createConstructionTerrain } from '../domain/constructionTerrain'
import { alignGroundMember } from './boardActors'

export const facilityGlyph = {
  refinery: 'M-10 8V-3H-5V-10H0V-3H9V8Z',
  factory: 'M-11 8V-6L-3 -1V-6L4 -1V-6H10V8Z',
  hq: 'M-11 9V-3L0 -12L11 -3V9Z',
  depot: 'M0 -9L9 0L0 9L-9 0Z',
  barracks: 'M-10 8L0 -9L10 8ZM-3 8L0 2L3 8',
  trench: 'M-11 1H-5V-4H4V1H11V6H0V1H-2V6H-11Z',
  lumberMill: 'M0 -11L-8 0H-4L-10 6H-2V11H2V6H10L4 0H8Z',
  steelMill: 'M-10 8V-4H-5V-11H-1V-4L5 -8V-3H10V8Z',
  chemicalPlant: 'M-7 -10H-1V-4L5 5V9H-11V5L-7 -4ZM5 -9H10V8H6',
}
export function buildBaseSites(
  sites: BaseSite[],
  bounds: MapBounds,
  heightAt = createConstructionTerrain(bounds, sites).heightAt,
) {
  const root = new T.Group()
  const origin = new T.Vector3()
  const teamColors = { blue: '#79adb4', red: '#bd8573', neutral: '#b7a276', contested: '#e0dac6' }
  const markers = sites.map((site) => {
    const group = new T.Group(),
      p = new ModelParts(group)
    group.name = `facility-${site.id}`
    group.userData.siteId = site.id
    group.position.set(site.p[0], heightAt(...site.p), site.p[1])
    root.add(group)
    const material = (color: string, roughness = 0.8, metalness = 0.1) =>
      new T.MeshStandardMaterial({ color, roughness, metalness })
    const accent = material(teamColors[site.team ?? 'neutral']),
      concrete = material('#a6a392'),
      panels = material('#626e61'),
      dark = material('#343e3b'),
      glass = material('#354d58', 0.2, 0.65),
      metal = material('#89928c', 0.45, 0.6),
      earth = material('#8c7a5c'),
      canvas = material('#7e8062'),
      white = material('#c6c4ae')
    const materials = [accent, concrete, panels, dark, glass, metal, earth, canvas, white]
    const box = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      m: T.Material = concrete,
    ) => p.box(w, h, d, x, y, z, m, 0.08)
    function stairs(x: number, z: number, width = 4) {
      for (let i = 0; i < 4; i++)
        box(width, 0.22 * (i + 1), 0.65, x, 0.11 * (i + 1), z - i * 0.6, concrete)
    }
    function windows(x: number, y: number, z: number, count: number, side = false) {
      for (let i = 0; i < count; i++) {
        box(
          side ? 0.08 : 0.9,
          0.85,
          side ? 0.9 : 0.08,
          x + (side ? 0 : i * 1.5),
          y,
          z + (side ? i * 1.5 : 0),
          glass,
        )
        box(
          side ? 0.12 : 1.1,
          0.09,
          side ? 1.1 : 0.12,
          x + (side ? 0 : i * 1.5),
          y - 0.48,
          z + (side ? i * 1.5 : 0),
          metal,
        )
      }
    }
    function rail(a: readonly number[], b: readonly number[], height = 1) {
      const len = Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!),
        count = Math.ceil(len / 1.7)
      for (let i = 0; i <= count; i++) {
        const x = a[0]! + ((b[0]! - a[0]!) * i) / count,
          z = a[2]! + ((b[2]! - a[2]!) * i) / count
        p.rod([x, a[1]!, z], [x, a[1]! + height, z], 0.04, metal)
      }
      for (const dy of [height * 0.5, height])
        p.rod([a[0]!, a[1]! + dy, a[2]!], [b[0]!, b[1]! + dy, b[2]!], 0.035, metal)
    }
    function archHangar(x: number, z: number, width: number, length: number, height: number) {
      const radius = width / 2
      const shape = new T.Shape()
      shape.moveTo(-radius, 0)
      shape.lineTo(-radius, height - radius)
      shape.absarc(0, height - radius, radius, Math.PI, 0, true)
      shape.lineTo(radius, 0)
      shape.closePath()
      const geo = new T.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false })
      p.add(geo, panels, x, 0, z - length / 2)
      // 横向拱肋、独立门板、玻璃窗带让建筑在远近景都有辨识度。
      for (let zz = -length / 2; zz <= length / 2; zz += 1.4) {
        const curve = new T.EllipseCurve(
          0,
          height - radius,
          radius + 0.025,
          radius + 0.025,
          0,
          Math.PI,
          false,
          0,
        )
        const points = curve.getPoints(16)
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1]!,
            b = points[i]!
          p.rod([x + a.x, a.y, z + zz], [x + b.x, b.y, z + zz], 0.045, metal)
        }
      }
      box(width * 0.76, height * 0.7, 0.12, x, height * 0.35, z + length / 2 + 0.07, dark)
      for (let y = 0.35; y < height * 0.7; y += 0.38)
        box(width * 0.75, 0.04, 0.08, x, y, z + length / 2 + 0.15, metal)
      box(width * 0.75, 0.14, 0.18, x, height * 0.7 + 0.1, z + length / 2 + 0.15, accent)
    }
    if (site.kind !== 'trench') {
      box(site.kind === 'hq' ? 28 : 24, 0.36, site.kind === 'hq' ? 25 : 21, 0, -0.1, 0, concrete)
      for (const x of [-10, 10]) {
        p.rod([x, 0, -8], [x, 5, -8], 0.07, metal)
        box(1, 0.2, 0.45, x, 5, -8, white)
      }
    }
    if (site.kind === 'hq') {
      box(15, 5.5, 8, -2, 2.75, -1)
      box(6.5, 3.3, 7, 6, 1.65, 2)
      box(15.4, 0.25, 8.4, -2, 5.65, -1, panels)
      box(6.8, 0.25, 7.4, 6, 3.4, 2, panels)
      for (const y of [1.9, 4.1]) windows(-8.2, y, 3.05, 9)
      for (const y of [1.9, 4.1]) windows(-9.55, y, -3.7, 4, true)
      windows(3.6, 2, 5.6, 3)
      box(3, 2.5, 0.12, -2, 1.4, 3.15, glass)
      box(5.3, 0.25, 3.1, -2, 3.2, 4.1, accent)
      for (const x of [-4.2, 0.2]) p.cylinder(0.12, 3, x, 1.5, 5.3, metal)
      stairs(-2, 6.7, 5)
      p.cylinder(1.7, 1.2, -5, 6.4, -1, concrete)
      const dome = p.add(
        new T.SphereGeometry(1.8, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        white,
        -5,
        7,
        -1,
      )
      dome.name = 'radome'
      for (let z = -2.3; z < 1.7; z += 1.2) {
        box(2.8, 0.12, 0.9, 1, 5.86, z, glass).rotation.z = -0.15
      }
      for (const x of [8, 9.8]) {
        p.rod([x, 0, -5], [x, 9, -5], 0.08, metal)
        for (let y = 1; y < 8.5; y += 1.5) p.rod([8, y, -5], [9.8, y + 1.5, -5], 0.035, metal)
      }
      box(2.6, 0.1, 1.8, 8.9, 8, -5, metal)
      p.add(
        new T.SphereGeometry(1.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        white,
        8.9,
        8.2,
        -5,
      ).rotation.z = -0.6
      rail([-12, 0, -10], [12, 0, -10], 2)
      rail([-12, 0, -10], [-12, 0, 10], 2)
      rail([12, 0, -10], [12, 0, 10], 2)
      p.rod([2, 0, 8], [2, 7.5, 8], 0.055, metal)
      box(2, 1.1, 0.04, 3, 6.6, 8, accent)
    } else if (site.kind === 'factory') {
      archHangar(-3, -1, 13, 14, 7)
      box(5, 4, 10, 6, 2, -1, concrete)
      windows(3.9, 2.8, 4.05, 3)
      for (const x of [-6, -1]) {
        box(1.7, 0.12, 4, x, 6.8, -2, glass)
        box(0.15, 0.03, 4, x, 6.88, -2, metal)
      }
      for (const x of [-7.5, 1.5]) {
        p.rod([x, 0, 7], [x, 5, 7], 0.16, accent)
        box(0.8, 0.3, 1.6, x, 0.25, 7, metal)
      }
      box(9.6, 0.4, 0.6, -3, 5.1, 7, accent)
      p.rod([-3, 5, 7], [-3, 2.8, 7], 0.025, metal)
      p.ring(0.25, 0.055, -3, 2.7, 7, metal)
      for (const x of [-6, 0]) box(0.15, 0.02, 3.5, x, 0.01, 8.1, white)
      p.cylinder(0.6, 8, 7, 4, -7, concrete)
      for (const y of [3, 5, 7]) p.cylinder(0.63, 0.25, 7, y, -7, accent)
    } else if (site.kind === 'barracks') {
      for (const x of [-5.5, 3.5]) {
        archHangar(x, -1, 6.3, 11, 4.1)
        box(1.3, 2.3, 0.15, x, 1.15, 4.65, dark)
        for (const z of [-3.6, -0.5, 2.5]) box(0.08, 0.6, 0.85, x + 3.18, 1.8, z, glass)
        box(4.2, 0.12, 1.9, x, 2.8, 5.2, canvas).rotation.x = 0.08
        for (const xx of [x - 1.9, x + 1.9]) p.rod([xx, 0, 6], [xx, 2.7, 6], 0.045, metal)
        stairs(x, 6.2, 2)
      }
      for (let i = 0; i < 6; i++) p.ellipsoid(-9 + i * 1.05, 0.35, 8.8, 0.58, 0.3, 0.35, canvas)
      p.rod([9, 0, 5], [9, 7, 5], 0.05, metal)
      box(1.8, 1, 0.035, 9.9, 6.1, 5, accent)
      rail([-10, 0, -8], [10, 0, -8], 1.7)
    } else if (site.kind === 'refinery') {
      for (const [x, z, r, h] of [
        [-5, -3, 3, 4],
        [4, -4, 2.6, 5],
        [5, 3, 2, 3.5],
      ]) {
        p.cylinder(r!, h!, x!, h! / 2, z!, concrete)
        p.ellipsoid(x!, h!, z!, r!, 0.35, r!, metal)
        for (const y of [0.4, h! - 0.5]) p.cylinder(r! + 0.035, 0.12, x!, y, z!, accent)
        p.rod([x! + r!, 0, z!], [x! + r!, h! + 0.4, z!], 0.055, metal)
        for (let y = 0.3; y < h!; y += 0.45)
          p.rod([x! + r! - 0.3, y, z!], [x! + r! + 0.3, y, z!], 0.03, metal)
      }
      p.cylinder(1.05, 10, -3, 5, 4, panels)
      for (let y = 1; y < 10; y += 2) {
        p.cylinder(1.15, 0.12, -3, y, 4, metal)
        const ring = p.ring(1.5, 0.045, -3, y + 0.8, 4, metal)
        ring.rotation.x = Math.PI / 2
      }
      for (const z of [-4, 3]) p.rod([-5, 1, z], [6, 1, z], 0.18, metal)
      p.rod([5, 1, -4], [5, 1, 3], 0.18, metal)
      box(4, 2.7, 3, -7, 1.35, 5, panels)
      windows(-8.2, 1.8, 6.55, 2)
      rail([-1, 0, 8], [9, 0, 8], 1.4)
    } else if (site.kind === 'lumberMill') {
      box(10, 4.2, 8, -2, 2.1, -2, panels)
      box(12, 0.5, 10, -2, 4.5, -2, canvas)
      box(4, 2.8, 0.15, -2, 1.4, 2.1, dark)
      for (let i = 0; i < 8; i++) {
        const log = p.cylinder(
          0.55,
          5.5,
          5 + (i % 3) * 1.1,
          0.65 + Math.floor(i / 3) * 0.9,
          5,
          earth,
        )
        log.rotation.x = Math.PI / 2
      }
      for (const x of [-9, 8]) {
        p.cylinder(0.45, 5, x, 2.5, -6, earth)
        p.add(new T.ConeGeometry(2.6, 5, 7), panels, x, 5, -6)
      }
      box(7, 0.8, 1.5, -3, 1, 6, metal)
      p.add(new T.CylinderGeometry(1.2, 1.2, 0.16, 16), metal, -3, 1.8, 6).rotation.x = Math.PI / 2
    } else if (site.kind === 'steelMill') {
      archHangar(-3, -1, 12, 13, 6)
      for (const x of [5, 8]) {
        p.cylinder(1, 11, x, 5.5, -5, panels)
        p.cylinder(1.2, 0.5, x, 10, -5, accent)
      }
      box(5, 3.5, 5, 6, 1.75, 1, metal)
      box(2.5, 1.8, 0.1, 6, 1.4, 3.55, earth)
      for (let i = 0; i < 5; i++) box(5, 0.35, 0.7, -4, 0.3 + (i % 2) * 0.4, 6 + i * 0.7, metal)
    } else if (site.kind === 'chemicalPlant') {
      for (const x of [-6, 0, 6]) {
        p.cylinder(2.2, 5.5, x, 2.75, -3, white)
        p.ellipsoid(x, 5.5, -3, 2.2, 0.6, 2.2, metal)
        p.cylinder(2.25, 0.4, x, 3, -3, accent)
        p.rod([x, 0.6, -3], [x, 0.6, 5], 0.2, metal)
      }
      p.rod([-6, 0.6, 5], [6, 0.6, 5], 0.2, metal)
      box(8, 3, 4, -2, 1.5, 5, panels)
      windows(-5, 2.1, 7.05, 4)
      p.cylinder(0.9, 10, 7, 5, 4, metal)
      rail([-10, 0, -8], [10, 0, -8], 1.6)
    } else if (site.kind === 'depot') {
      for (let i = 0; i < 18; i++) {
        const a = i * 2.4,
          r = 1.1 + Math.sqrt(i) * 0.8
        const rock = p.add(
          new T.DodecahedronGeometry(0.8 + (i % 4) * 0.28, 0),
          i % 3 ? earth : metal,
          Math.cos(a) * r,
          0.4 + (i % 3) * 0.18,
          Math.sin(a) * r,
        )
        rock.scale.set(1.4, 0.8, 1.1)
        rock.rotation.set(i * 0.5, i, 0.3)
      }
      box(4, 1.5, 3, 7, 0.75, -4, concrete)
      box(3.4, 0.2, 2.5, 7, 1.6, -4, dark)
      p.rod([0, 0.5, 0], [7, 3, -4], 0.2, metal)
      for (const offset of [-0.7, 0.7])
        p.rod([offset, 0.65, 0], [7 + offset, 3.15, -4], 0.065, metal)
      for (let i = 0; i < 10; i++) {
        const t = i / 9
        p.rod(
          [7 * t - 0.6, 0.7 + 2.5 * t, -4 * t],
          [7 * t + 0.6, 0.7 + 2.5 * t, -4 * t],
          0.08,
          dark,
        )
      }
      box(4, 0.25, 3.5, -6, 0.2, 6, panels)
      for (const z of [5.2, 6.5]) for (const x of [-7, -5]) box(1.7, 1.1, 1, x, 0.9, z, canvas)
    } else {
      for (const [i, x] of [-6, 0, 6].entries()) {
        const z = i % 2 ? -1.5 : 1.5
        const y = heightAt(site.p[0] + x, site.p[1] + z) - group.position.y
        box(6.5, 0.25, 3.6, x, y - 0.1, z, dark)
        for (const side of [-1, 1]) {
          p.ellipsoid(x, y + 0.3, z + side * 2.5, 3.7, 0.7, 1.25, earth)
          for (let row = 0; row < 3; row++)
            for (let bag = 0; bag < 6; bag++)
              p.ellipsoid(
                x - 2.7 + bag * 1.05 + (row % 2 ? 0.35 : 0),
                y + 0.5 + row * 0.4,
                z + side * 1.9,
                0.58,
                0.24,
                0.38,
                canvas,
              )
          for (let j = 0; j < 7; j++)
            box(0.12, 1.1, 0.13, x - 2.9 + j * 0.94, y + 0.5, z + side * 1.45, panels)
        }
        for (let j = 0; j < 8; j++) box(0.6, 0.08, 2.6, x - 2.8 + j * 0.8, y + 0.1, z, panels)
      }
    }
    mergeModelParts(group)
    const used = new Set<T.Material>()
    group.traverse((obj) => {
      if (obj instanceof T.Mesh)
        for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) used.add(mat)
    })
    materials.forEach((mat) => {
      if (!used.has(mat)) mat.dispose()
    })
    let truck: T.Group | undefined
    if (site.kind === 'refinery') {
      const mats = modelMaterials(site.team ?? 'blue')
      truck = buildMilitaryModel('truck', mats)
      truck.scale.setScalar(0.8)
      root.add(truck)
      const usedTruck = new Set<T.Material>()
      truck.traverse((o) => {
        if (o instanceof T.Mesh)
          for (const mat of Array.isArray(o.material) ? o.material : [o.material])
            usedTruck.add(mat)
      })
      Object.values(mats).forEach((mat) => {
        if (!usedTruck.has(mat)) mat.dispose()
      })
    }
    return { site, accent, truck }
  })
  return {
    root,
    update(frame: FieldFrame, fraction: number) {
      for (const { site, accent, truck } of markers) {
        const miner = frame.miners[site.id]
        if (truck) truck.visible = !!miner
        if (truck && miner) {
          const x = miner.last[0] + (miner.p[0] - miner.last[0]) * fraction,
            z = miner.last[1] + (miner.p[1] - miner.last[1]) * fraction
          truck.position.set(x, heightAt(x, z) + 0.1, z)
          if (miner.p !== miner.last)
            truck.rotation.y = Math.atan2(miner.p[0] - miner.last[0], miner.p[1] - miner.last[1])
          // 矿车是独立模型，复用与编队一致的横坡、纵坡贴合。
          alignGroundMember(truck, origin, 0, heightAt)
        }
        accent.color.set(
          site.kind === 'hq' && site.team && frame.hp[site.team] === 0
            ? '#474844'
            : teamColors[site.team ?? frame.occupancy[site.id]!],
        )
      }
    },
  }
}
