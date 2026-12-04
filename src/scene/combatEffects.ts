import * as T from 'three'
import { atTime, elevation } from '../domain/battleBoard'
import { attackEnvelope } from '../domain/weaponRules'
import type { BoardView } from './boardView'
import { createFireParticles } from './fireParticles'

// 只消费规则层发出的射击记录；不在渲染循环决定命中或伤害。
export function createCombatEffects(
  scene: T.Scene,
  terrainHeight?: (x: number, z: number) => number,
) {
  const root = new T.Group()
  scene.add(root)
  const projectileGeometry = new T.SphereGeometry(0.7, 6, 4)
  const impacts = createFireParticles(root, 'impact-fireballs', 1024)
  const tracerMaterial = new T.LineBasicMaterial({
    color: '#ffeab0',
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  })
  const projectileMaterial = new T.MeshBasicMaterial({ color: '#fff6bd', toneMapped: false })
  const rings = [false, true].map((inner) => {
    const ring = new T.LineLoop(
      new T.BufferGeometry().setAttribute(
        'position',
        new T.BufferAttribute(new Float32Array(129 * 3), 3),
      ),
      new T.LineBasicMaterial({
        color: inner ? '#ffad70' : '#e9dc89',
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    )
    root.add(ring)
    return ring
  })
  const pool: { bullet: T.Mesh; trail: T.Line }[] = []
  function item(index: number) {
    if (!pool[index]) {
      const bullet = new T.Mesh(projectileGeometry, projectileMaterial)
      const trail = new T.Line(
        new T.BufferGeometry().setAttribute(
          'position',
          new T.BufferAttribute(new Float32Array(6), 3),
        ),
        tracerMaterial,
      )
      root.add(bullet, trail)
      pool.push({ bullet, trail })
    }
    return pool[index]!
  }
  return {
    update(s: BoardView) {
      impacts.begin(s.time, s.weather?.windX, s.weather?.windZ)
      const heightAt = terrainHeight ?? ((x: number, z: number) => elevation(x, z, s.bounds))
      root.visible = !!s.combat
      if (!s.combat) {
        impacts.end()
        return
      }
      const selected = s.formations.find((u) => u.id === s.selected)
      const pos = selected && atTime(selected, s.time, s.bounds)
      const envelope = selected
        ? attackEnvelope(selected, s.frame.strength[selected.id])
        : undefined
      rings.forEach((ring, i) => {
        const radius = i ? envelope?.minRange : envelope?.range
        ring.visible = !!s.ranges && !!pos && !!radius && !!s.frame.strength[s.selected]
        if (!ring.visible || !pos || !radius) return
        const attr = ring.geometry.getAttribute('position')
        for (let k = 0; k < 129; k++) {
          const a = (k / 129) * Math.PI * 2,
            x = pos.x + Math.sin(a) * radius,
            z = pos.z + Math.cos(a) * radius
          attr.setXYZ(k, x, Math.max(0, heightAt(x, z)) + 1.4, z)
        }
        attr.needsUpdate = true
        ring.geometry.computeBoundingSphere()
      })
      let used = 0
      if (s.effects)
        for (const shot of s.combat.shots) {
          const age = s.time - shot.time
          if (age < 0 || age >= 2) continue
          const visual = item(used++)
          const duration =
            shot.projectile === 'bullet' ? 0.28 : shot.projectile === 'arc' ? 0.9 : 0.7
          const f = Math.min(1, age / duration)
          const fromY =
            shot.from.y +
            heightAt(shot.from.x, shot.from.z) -
            elevation(shot.from.x, shot.from.z, s.bounds)
          const toY =
            shot.to.y + heightAt(shot.to.x, shot.to.z) - elevation(shot.to.x, shot.to.z, s.bounds)
          const point = (fraction: number) =>
            new T.Vector3(
              T.MathUtils.lerp(shot.from.x, shot.to.x, fraction),
              T.MathUtils.lerp(fromY + 3, toY + 2, fraction) +
                (shot.projectile === 'arc'
                  ? Math.sin(fraction * Math.PI) * 35
                  : shot.projectile === 'missile'
                    ? Math.sin(fraction * Math.PI) * 9
                    : 0),
              T.MathUtils.lerp(shot.from.z, shot.to.z, fraction),
            )
          const head = point(f),
            tail = point(Math.max(0, f - 0.1))
          visual.bullet.visible = visual.trail.visible = age < duration
          visual.bullet.position.copy(head)
          visual.bullet.scale.setScalar(shot.projectile === 'bullet' ? 0.7 : 1.3)
          const line = visual.trail.geometry.getAttribute('position')
          line.setXYZ(0, head.x, head.y, head.z)
          line.setXYZ(1, tail.x, tail.y, tail.z)
          line.needsUpdate = true
          visual.trail.geometry.computeBoundingSphere()
          const impactAge = age - duration
          const life = shot.projectile === 'bullet' ? 0.36 : 1.05
          if (impactAge < 0 || impactAge >= life) continue
          const fade = impactAge / life
          const seed =
            shot.id.split('').reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) %
            997
          const blast =
            shot.projectile === 'bullet'
              ? 0.8
              : shot.projectile === 'missile' || shot.projectile === 'arc'
                ? 5
                : 3.4
          const wx = (s.weather?.windX ?? 0) * impactAge * 1.6
          const wz = (s.weather?.windZ ?? 0) * impactAge * 1.6
          // 分散的膨胀火团组成爆燃轮廓；小口径只有短促火星，避免所有命中都像巨型爆炸。
          if (shot.projectile !== 'bullet')
            for (let k = 0; k < 6; k++) {
              const angle = k * 2.39996 + seed
              const spread = blast * (0.25 + fade * 0.65)
              const size = blast * (0.7 + 1.5 * Math.sqrt(fade)) * (k === 0 ? 1.2 : 0.8)
              impacts.add(
                shot.to.x + Math.cos(angle) * spread + wx,
                toY + 1.5 + fade * blast * (0.8 + k * 0.12),
                shot.to.z + Math.sin(angle) * spread + wz,
                size,
                size * 1.1,
                fade,
                seed + k * 17,
                1,
              )
            }
          for (let k = 0; k < 5; k++) {
            const angle = seed + k * 2.4
            const travel = blast * fade * 2.8
            impacts.add(
              shot.to.x + Math.cos(angle) * travel + wx,
              toY + 1.5 + Math.sin(fade * Math.PI) * blast * (0.5 + k * 0.12),
              shot.to.z + Math.sin(angle) * travel + wz,
              0.2 + blast * 0.08,
              0.4 + blast * 0.16,
              fade,
              seed + k,
              2,
            )
          }
        }
      for (let i = used; i < pool.length; i++) {
        pool[i]!.bullet.visible = pool[i]!.trail.visible = false
      }
      impacts.end()
    },
    dispose() {
      scene.remove(root)
      projectileGeometry.dispose()
      impacts.dispose()
      projectileMaterial.dispose()
      tracerMaterial.dispose()
      rings.forEach((ring) => {
        ring.geometry.dispose()
        ring.material.dispose()
      })
      pool.forEach((p) => p.trail.geometry.dispose())
    },
  }
}
