import { formationInfo, type FormationType, type ModelKind } from './formationCatalog'
import type { Ammunition } from './combatStatus'

// 全部为虚构游戏格数和耐久点，不对应真实装备射程或性能。按编队中心测量水平距离。
export type TargetDomain = 'land' | 'sea' | 'air'
export type Projectile = 'bullet' | 'shell' | 'arc' | 'missile'
export type Weapon = {
  range: number
  minRange: number
  interval: number
  damage: number
  targets: TargetDomain[]
  projectile: Projectile
  capacity: number
}
const weapon = (
  range: number,
  interval: number,
  damage: number,
  targets: TargetDomain[],
  projectile: Projectile = 'shell',
  minRange = 0,
): Weapon => ({
  range,
  minRange,
  interval,
  damage,
  targets,
  projectile,
  // 每份表示一次模拟射击（枪械为一轮点射），不是现实载弹量。
  capacity: { bullet: 36, shell: 18, arc: 12, missile: 10 }[projectile],
})
export const weapons: Record<ModelKind, Weapon | null> = {
  infantry: weapon(32, 1, 1, ['land'], 'bullet'),
  specialist: weapon(40, 1, 1, ['land'], 'bullet'),
  marine: weapon(36, 1, 1, ['land'], 'bullet'),
  motorcycle: weapon(38, 2, 1, ['land'], 'bullet'),
  ifv: weapon(70, 2, 3, ['land'], 'bullet'),
  tank: weapon(108, 3, 5, ['land']),
  howitzer: weapon(170, 5, 7, ['land'], 'arc', 28),
  mlrs: weapon(190, 6, 8, ['land'], 'arc', 35),
  rocket: weapon(220, 8, 10, ['land', 'sea'], 'missile', 45),
  sam: weapon(150, 4, 7, ['air'], 'missile'),
  carrier: weapon(180, 6, 8, ['land', 'sea', 'air'], 'missile'),
  destroyer: weapon(160, 4, 5, ['land', 'sea', 'air'], 'missile'),
  frigate: weapon(130, 3, 4, ['sea', 'air'], 'missile'),
  submarine: weapon(145, 5, 7, ['sea'], 'missile'),
  landingShip: weapon(100, 4, 4, ['land', 'sea']),
  patrolBoat: weapon(85, 2, 3, ['sea']),
  fighter: weapon(125, 3, 4, ['air'], 'missile'),
  bomber: weapon(105, 5, 7, ['land', 'sea'], 'arc'),
  helicopter: weapon(92, 3, 4, ['land'], 'missile'),
  truck: null,
  radar: null,
  command: null,
  engineer: null,
  supplyShip: null,
  transport: null,
  medic: null,
  recovery: null,
  drone: null,
  awacs: null,
}
export const targetDomain = (u: FormationType): TargetDomain =>
  u.kind === 'wing' ? 'air' : u.kind === 'fleet' ? 'sea' : 'land'
export const domainNames = { land: '地面', sea: '海面', air: '空中' }
export function armament(unit: FormationType, strength = 100) {
  const info = formationInfo(unit)
  return info.members
    .slice(0, Math.ceil((Math.max(0, Math.min(100, strength)) * info.count) / 100))
    .flatMap((model, slot) => {
      const rule = weapons[model]
      return rule ? [{ model, slot, ...rule }] : []
    })
}
export function attackEnvelope(
  unit: FormationType,
  strength = 100,
  target?: TargetDomain,
  ammunition?: Ammunition[],
) {
  const guns = armament(unit, strength).filter(
    (g) =>
      (!target || g.targets.includes(target)) &&
      (!ammunition || ammunition.some((s) => s.slot === g.slot && s.active && s.remaining > 0)),
  )
  return {
    range: Math.max(0, ...guns.map((g) => g.range)),
    minRange: guns.length ? Math.min(...guns.map((g) => g.minRange)) : 0,
  }
}
