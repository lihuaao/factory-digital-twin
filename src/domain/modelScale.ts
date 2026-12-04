import type { ModelKind } from './formationCatalog'

// 统一的教学模型尺寸，不对应某一真实装备型号。1 场景单位 = 1 米。
export const metersPerSceneUnit = 1
export const modelSizeMeters: Record<ModelKind, { axis: 'y' | 'z'; size: number }> = {
  infantry: { axis: 'y', size: 1.8 },
  specialist: { axis: 'y', size: 1.8 },
  marine: { axis: 'y', size: 1.8 },
  medic: { axis: 'y', size: 1.8 },
  tank: { axis: 'z', size: 9.5 },
  ifv: { axis: 'z', size: 7 },
  truck: { axis: 'z', size: 8 },
  howitzer: { axis: 'z', size: 10 },
  rocket: { axis: 'z', size: 13 },
  sam: { axis: 'z', size: 10 },
  radar: { axis: 'z', size: 9 },
  command: { axis: 'z', size: 8 },
  engineer: { axis: 'z', size: 8 },
  recovery: { axis: 'z', size: 8 },
  motorcycle: { axis: 'z', size: 2.2 },
  mlrs: { axis: 'z', size: 9 },
  carrier: { axis: 'z', size: 260 },
  destroyer: { axis: 'z', size: 120 },
  frigate: { axis: 'z', size: 100 },
  submarine: { axis: 'z', size: 85 },
  supplyShip: { axis: 'z', size: 150 },
  landingShip: { axis: 'z', size: 170 },
  patrolBoat: { axis: 'z', size: 32 },
  fighter: { axis: 'z', size: 19 },
  bomber: { axis: 'z', size: 21 },
  helicopter: { axis: 'z', size: 17 },
  transport: { axis: 'z', size: 40 },
  drone: { axis: 'z', size: 12 },
  awacs: { axis: 'z', size: 44 },
}
export const modelExtent = (kind: ModelKind) => modelSizeMeters[kind].size / metersPerSceneUnit
