import * as T from 'three'
import { atTime, elevation } from '../domain/battleBoard'
import { attackEnvelope } from '../domain/weaponRules'
import type { BoardView } from './boardView'

// 只消费规则层发出的射击记录；不在渲染循环决定命中或伤害。
export function createCombatEffects(
  scene: T.Scene,
  terrainHeight?: (x: number, z: number) => number,
) {
  const root = new T.Group()
  scene.add(root)
  const projectileGeometry = new T.SphereGeometry(0.7, 6, 4)
  const impactGeometry = new T.IcosahedronGeometry(1, 1)
  const tracerMaterial = new T.LineBasicMaterial({
    color: '#ffeab0',
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  })
  const projectileMaterial = new T.MeshBasicMaterial({ color: '#fff6bd', toneMapped: false })
  const impactMaterial = new T.MeshBasicMaterial({
    color: '#ff963b',
    transparent: true,
    opacity: 0.75,
    wireframe: true,
    depthWrite: false,
    toneMapped: false,
  })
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
  const pool: { bullet: T.Mesh; trail: T.Line; impact: T.Mesh }[] = []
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
      const impact = new T.Mesh(impactGeometry, impactMaterial)
      root.add(bullet, trail, impact)
      pool.push({ bullet, trail, impact })
    }
    return pool[index]!
  }
  return {
    update(s: BoardView) {
      const heightAt = terrainHeight ?? ((x: number, z: number) => elevation(x, z, s.bounds))
      root.visible = !!s.combat
      if (!s.combat) return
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
          if (age < 0 || age > 1.7) continue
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
          const fade = (age - duration) / 0.8
          visual.impact.visible = fade >= 0 && fade < 1
          visual.impact.position.set(shot.to.x, toY + 2, shot.to.z)
          visual.impact.scale.setScalar(
            (shot.projectile === 'bullet' ? 2 : 5) * (0.6 + Math.max(0, fade)),
          )
        }
      for (let i = used; i < pool.length; i++) {
        pool[i]!.bullet.visible = pool[i]!.trail.visible = pool[i]!.impact.visible = false
      }
    },
    dispose() {
      scene.remove(root)
      projectileGeometry.dispose()
      impactGeometry.dispose()
      projectileMaterial.dispose()
      impactMaterial.dispose()
      tracerMaterial.dispose()
      rings.forEach((ring) => {
        ring.geometry.dispose()
        ring.material.dispose()
      })
      pool.forEach((p) => p.trail.geometry.dispose())
    },
  }
}
