import { formationInfo, type FormationType } from './formationCatalog'
import type { Position } from './battleBoard'

export function formationLayout(unit: FormationType) {
  const info = formationInfo(unit)
  const spacing =
    unit.kind === 'fleet'
      ? unit.profile === 'carrier'
        ? 21
        : 13
      : unit.kind === 'wing'
        ? 15
        : (unit.kind === 'walkers' && !unit.profile) ||
            info.members.every((m) => ['infantry', 'specialist', 'marine', 'medic'].includes(m))
          ? 2.5
          : 6
  return info.members.map((kind, i) => ({
    kind,
    x: i === 0 ? 0 : (i % 2 ? -1 : 1) * spacing,
    z: i === 0 ? 0 : -Math.ceil(i / 2) * spacing * 1.4,
  }))
}
export function memberPosition(unit: FormationType, p: Position, slot: number): Position {
  const offset = formationLayout(unit)[slot]!
  return {
    ...p,
    x: p.x + offset.x * Math.cos(p.heading) + offset.z * Math.sin(p.heading),
    z: p.z - offset.x * Math.sin(p.heading) + offset.z * Math.cos(p.heading),
  }
}
