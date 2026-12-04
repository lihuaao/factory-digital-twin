import {
  composition,
  deploymentOptions,
  modelNames,
  type Deployment,
  type ModelKind,
} from './formationCatalog'
import { facilityName, type BaseSite } from './baseMatch'
import { modelSizeMeters } from './modelScale'

export type PreviewSubject =
  | { type: 'model'; model: ModelKind }
  | { type: 'site'; site: BaseSite['kind'] }
  | { type: 'formation'; deployment: Deployment }
export type GalleryItem = {
  id: string
  label: string
  category: string
  description: string
  subject: PreviewSubject
}
function modelCategory(model: ModelKind) {
  if (['infantry', 'specialist', 'marine', 'medic'].includes(model)) return '人物'
  if (
    [
      'carrier',
      'destroyer',
      'frigate',
      'submarine',
      'supplyShip',
      'landingShip',
      'patrolBoat',
    ].includes(model)
  )
    return '舰艇'
  if (['fighter', 'bomber', 'helicopter', 'transport', 'drone', 'awacs'].includes(model))
    return '航空装备'
  return '地面车辆'
}
export const galleryModels: GalleryItem[] = [
  ...Object.entries(modelNames).map(([key, label]) => ({
    id: `model-${key}`,
    label,
    category: modelCategory(key as ModelKind),
    description: `统一比例 · ${modelSizeMeters[key as ModelKind].axis === 'y' ? '身高' : '长度'} ${modelSizeMeters[key as ModelKind].size} 米 · 教学尺寸`,
    subject: { type: 'model' as const, model: key as ModelKind },
  })),
  ...Object.entries({ hq: '大本营', ...facilityName }).map(([key, label]) => ({
    id: `site-${key}`,
    label,
    category: '基地建筑',
    description: '原创基地设施 · 统一米制比例 · 教学模型',
    subject: { type: 'site' as const, site: key as BaseSite['kind'] },
  })),
]
export const galleryFormations: GalleryItem[] = deploymentOptions.map((option) => ({
  id: `formation-${option.key}`,
  label: option.label,
  category: option.branch,
  description: composition(option),
  subject: { type: 'formation', deployment: option.key },
}))
