import { formationInfo, type FormationType } from './formationCatalog'
import type { Position } from './battleBoard'
import { modelExtent } from './modelScale'

export function formationLayout(unit: FormationType) {
  const info = formationInfo(unit)
  const spacing =
    unit.kind === 'fleet'
      ? unit.profile === 'carrier'
        ? 21
        : 13
      : unit.kind === 'wing'
        ? Math.max(15, ...info.members.map((m) => modelExtent(m) * 0.8))
        : (unit.kind === 'walkers' && !unit.profile) ||
            info.members.every((m) => ['infantry', 'specialist', 'marine', 'medic'].includes(m))
          ? 2.5
          : 6
  // 护航舰分列两舷，间距按实际船长留出余量，避免整队排成长达数公里的纵列。
  if (unit.kind === 'fleet') {
    const leader = modelExtent(info.members[0]!)
    const escorts = Math.max(1, ...info.members.slice(1).map(modelExtent))
    return info.members.map((kind, i) => ({
      kind,
      x: i === 0 ? 0 : (i % 2 ? -1 : 1) * (leader * 0.18 + modelExtent(kind) * 0.18 + 12),
      z: i === 0 ? 0 : leader * 0.2 - Math.floor((i - 1) / 2) * (escorts + 12),
    }))
  }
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
