import * as T from 'three'
import { atTime, elevation } from '../domain/battleBoard'
import { modelExtent } from '../domain/modelScale'
import { formationInfo } from '../domain/formationCatalog'
import { isPersonnel, memberHealth } from '../domain/combatStatus'
import { memberPosition } from '../domain/formationLayout'
import type { BoardView } from './boardView'
import { loftGeometry } from './modelGeometry'
import { createFireParticles } from './fireParticles'
import { createSmokeParticles } from './smokeParticles'

// 所有位置、损伤和退出时间均来自可回放状态；固定实例池控制总览绘制成本。
export function createDamageEffects(
  scene: T.Scene,
  terrainHeight?: (x: number, z: number) => number,
) {
  const root = new T.Group()
  root.name = 'combat-damage'
  scene.add(root)
  const make = (name: string, geometry: T.BufferGeometry, material: T.Material, limit = 512) => {
    const mesh = new T.InstancedMesh(geometry, material, limit)
    mesh.name = name
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(mesh)
    return mesh
  }
  const wrecks = make(
    'equipment-wrecks',
    new T.BoxGeometry(1, 1, 1),
    new T.MeshLambertMaterial({ color: '#373b35' }),
  )
  const shipWrecks = make(
    'ship-wrecks',
    loftGeometry(
      [
        [-0.5, 0.045, 0.025, 0],
        [-0.3, 0.08, 0.035, 0],
        [0.25, 0.08, 0.035, 0],
        [0.5, 0.002, 0.005, 0],
      ],
      12,
    ),
    new T.MeshLambertMaterial({ color: '#414945' }),
  )
  const fallen = make(
    'fallen-personnel',
    new T.CapsuleGeometry(0.25, 1.3, 2, 6),
    new T.MeshLambertMaterial({ color: '#77725b' }),
  )
  const scars = make(
    'equipment-scars',
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({ color: '#302c24' }),
  )
  const smoke = createSmokeParticles(root, 4096)
  const fire = createFireParticles(root, 'damage-fire', 1024)
  const pools = [wrecks, shipWrecks, fallen, scars]
  const pose = new T.Object3D()
  let windX = 0.24,
    windZ = 0
  function add(
    mesh: T.InstancedMesh,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    if (mesh.count >= mesh.instanceMatrix.count) return
    pose.position.set(x, y, z)
    pose.scale.set(sx, sy, sz)
    pose.rotation.set(rx, ry, rz)
    pose.updateMatrix()
    mesh.setMatrixAt(mesh.count++, pose.matrix)
  }
  function plume(
    x: number,
    y: number,
    z: number,
    time: number,
    seed: number,
    burning: boolean,
    size = 1,
    heading = 0,
    opacity = 1,
  ) {
    // 交错发射浓烟与薄烟；烟根收束，上方膨胀、旋卷并随风扩散。
    for (let i = 0; i < 16; i++) {
      const f = (time * 0.095 + i / 16 + seed * 0.137) % 1
      const wisp = i % 4 === 0
      const curl = time * 0.33 + i * 2.399 + seed
      const spread = (0.16 + f * f * 1.75) * size
      const drift = (f * 4 + f * f * 10) * size
      const width = (2.4 + f * 6.8) * size * (wisp ? 1.3 : 1)
      const fade = Math.min(1, f / 0.09) * (1 - T.MathUtils.smoothstep(f, 0.58, 1))
      smoke.add(
        x + windX * drift + Math.sin(curl) * spread,
        y + (1.05 + f * 12) * size,
        z + windZ * drift + Math.cos(curl * 0.83) * spread,
        width,
        width * (1.12 + Math.sin(i * 4 + seed) * 0.13),
        f,
        seed * 17 + i * 7.13,
        fade * opacity * (wisp ? 0.22 : 0.64),
        burning ? (1 - f) ** 4 : 0,
      )
    }
    if (burning) {
      // 车体多个燃烧点独立闪动，火焰贴着车身起燃，不再用尖锥体代替。
      for (let i = 0; i < 7; i++) {
        const flicker = 0.5 + 0.5 * Math.sin(time * (6.5 + i * 0.23) + seed + i * 2)
        const dx = ((i % 3) - 1) * size * 0.85
        const dz = (Math.floor(i / 3) - 0.8) * size * 1.15
        const height = size * (2.8 + flicker * 1.6)
        fire.add(
          x + dx * Math.cos(heading) + dz * Math.sin(heading),
          y - size * 0.65 + height * 0.5,
          z - dx * Math.sin(heading) + dz * Math.cos(heading),
          size * (1.6 + flicker * 0.45),
          height,
          0,
          seed * 3.7 + i * 13.3,
          0,
          0.9,
        )
      }
      for (let i = 0; i < 3; i++) {
        const age = (time * 0.8 + i / 3 + seed * 0.17) % 1
        fire.add(
          x + windX * age * 8 * size + Math.sin(seed + i * 4) * size,
          y + age * 7 * size,
          z + windZ * age * 8 * size + Math.cos(seed + i * 4) * size,
          size * 0.12,
          size * 0.3,
          age,
          seed + i,
          2,
          0.8,
        )
      }
    }
  }
  return {
    update(s: BoardView, camera?: T.Camera) {
      windX = s.weather?.windX ?? 0.24
      windZ = s.weather?.windZ ?? 0
      fire.begin(s.time, windX, windZ)
      smoke.begin(s.time)
      const heightAt = terrainHeight ?? ((x: number, z: number) => elevation(x, z, s.bounds))
      root.visible = !!s.combat && s.effects
      for (const mesh of pools) mesh.count = 0
      if (!root.visible || !s.combat) {
        fire.end()
        smoke.end(camera)
        return
      }
      for (const unit of s.formations) {
        const strength = s.frame.strength[unit.id] ?? 0
        if (!strength || strength === 100) continue
        const p = atTime(unit, s.time, s.bounds)
        if (!p) continue
        formationInfo(unit).members.forEach((model, slot) => {
          const hp = memberHealth(unit, strength, slot)
          if (!hp || hp === 100 || isPersonnel(model)) return
          const q = memberPosition(unit, p, slot)
          const y =
            unit.kind === 'wing'
              ? q.y
              : unit.kind === 'fleet'
                ? 1
                : Math.max(0, heightAt(q.x, q.z)) + 1
          add(scars, q.x, y + 1.4, q.z - 0.5, 1.4, 0.18, 1.8, 0.2, q.heading)
          plume(q.x, y + 2, q.z, s.time, slot, hp < 35, hp < 35 ? 1 : 0.6, q.heading)
        })
      }
      for (const casualty of s.combat.casualties) {
        const { x, z, heading } = casualty.p
        const y = Math.max(0, heightAt(x, z))
        const age = s.time - casualty.time
        if (age < 0) continue
        if (isPersonnel(casualty.model)) {
          add(fallen, x, y + 0.26, z, 1, 1, 1, Math.PI / 2, heading, 0.15)
          continue
        }
        const length = modelExtent(casualty.model)
        const ship = [
          'carrier',
          'destroyer',
          'frigate',
          'submarine',
          'supplyShip',
          'landingShip',
          'patrolBoat',
        ].includes(casualty.model)
        const size = length / 9.5
        if (ship) {
          add(shipWrecks, x, 0.3, z, length, length, length, 0, heading, 0.08)
          add(
            wrecks,
            x,
            length * 0.035,
            z,
            length * 0.08,
            length * 0.04,
            length * 0.22,
            0.1,
            heading,
            0.08,
          )
        } else {
          add(
            wrecks,
            x,
            y + 0.6 * size,
            z,
            3.5 * size,
            1.1 * size,
            length * 0.85,
            0.08,
            heading,
            0.12,
          )
          add(
            wrecks,
            x + Math.cos(heading),
            y + 1.4 * size,
            z,
            2 * size,
            0.8 * size,
            2.2 * size,
            0.35,
            heading + 0.45,
            -0.25,
          )
          add(
            scars,
            x + 3 * Math.cos(heading),
            y + 0.25,
            z - 2,
            0.7 * size,
            0.3,
            1.2 * size,
            0.2,
            heading,
          )
        }
        if (age < 45)
          plume(
            x,
            y + Math.min(5, size),
            z,
            s.time,
            casualty.slot,
            age < 12,
            Math.min(3, size),
            heading,
            1 - T.MathUtils.smoothstep(age, 32, 45),
          )
      }
      for (const mesh of pools) mesh.instanceMatrix.needsUpdate = true
      fire.end()
      smoke.end(camera)
    },
    dispose() {
      scene.remove(root)
      fire.dispose()
      smoke.dispose()
      for (const mesh of pools) {
        mesh.geometry.dispose()
        ;(mesh.material as T.Material).dispose()
        mesh.dispose()
      }
    },
  }
}
