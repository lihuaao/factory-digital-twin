import * as T from 'three'
import { atTime, elevation } from '../domain/battleBoard'
import { formationInfo } from '../domain/formationCatalog'
import { isPersonnel, memberHealth } from '../domain/combatStatus'
import { memberPosition } from '../domain/formationLayout'
import type { BoardView } from './boardView'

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
  const fallen = make(
    'fallen-personnel',
    new T.CapsuleGeometry(0.48, 1.5, 2, 6),
    new T.MeshLambertMaterial({ color: '#77725b' }),
  )
  const scars = make(
    'equipment-scars',
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({ color: '#302c24' }),
  )
  const smoke = make(
    'damage-smoke',
    new T.IcosahedronGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: '#49443e',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
    1024,
  )
  const fire = make(
    'damage-fire',
    new T.ConeGeometry(1, 2, 5),
    new T.MeshBasicMaterial({
      color: '#ff9d38',
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  const pools = [wrecks, fallen, scars, smoke, fire]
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
  ) {
    for (let i = 0; i < 4; i++) {
      const f = (time * 0.32 + i / 4 + seed * 0.13) % 1
      const r = (0.8 + f * 2.8) * size
      add(
        smoke,
        x + windX * f * 12 * size,
        y + f * 10 * size,
        z + windZ * f * 12 * size + Math.sin(i * 2 + seed) * f,
        r,
        r * 1.3,
        r,
      )
    }
    if (burning)
      for (let i = 0; i < 2; i++) {
        const f = 0.65 + 0.35 * Math.sin(time * 11 + seed + i * 2)
        add(
          fire,
          x + (i - 0.5) * size,
          y + f * 1.6,
          z,
          size * 0.7,
          size * (1 + f),
          size * 0.7,
          windZ * 0.45,
          0,
          -windX * 0.45,
        )
      }
  }
  return {
    update(s: BoardView) {
      windX = s.weather?.windX ?? 0.24
      windZ = s.weather?.windZ ?? 0
      const heightAt = terrainHeight ?? ((x: number, z: number) => elevation(x, z, s.bounds))
      root.visible = !!s.combat && s.effects
      for (const mesh of pools) mesh.count = 0
      if (!root.visible || !s.combat) return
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
          plume(q.x, y + 2, q.z, s.time, slot, hp < 35, hp < 35 ? 1 : 0.6)
        })
      }
      for (const casualty of s.combat.casualties) {
        const { x, z, heading } = casualty.p
        const y = Math.max(0, heightAt(x, z))
        const age = s.time - casualty.time
        if (age < 0) continue
        if (isPersonnel(casualty.model)) {
          add(fallen, x, y + 0.45, z, 1, 1, 1, Math.PI / 2, heading, 0.15)
          continue
        }
        const ship = [
          'carrier',
          'destroyer',
          'frigate',
          'submarine',
          'supplyShip',
          'landingShip',
          'patrolBoat',
        ].includes(casualty.model)
        const size = ship ? 1.8 : 1
        add(wrecks, x, y + 0.6 * size, z, 3.5 * size, 1.1 * size, 5.2 * size, 0.08, heading, 0.12)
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
        if (age < 45) plume(x, y + size, z, s.time, casualty.slot, age < 12, size)
      }
      for (const mesh of pools) mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      scene.remove(root)
      for (const mesh of pools) {
        mesh.geometry.dispose()
        ;(mesh.material as T.Material).dispose()
        mesh.dispose()
      }
    },
  }
}
