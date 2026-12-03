// 虚构沙盘编制：模型槽位和移动速度均为游戏参数，不对应真实人数、装备或性能。
export const catalog = {
  convoy: { label: '山地车队', domain: '陆', count: 3, speed: 3.4 },
  walkers: { label: '步行兵团', domain: '陆', count: 6, speed: 2.6 },
  fleet: { label: '巡航舰队', domain: '海', count: 3, speed: 4 },
  wing: { label: '飞行中队', domain: '空', count: 3, speed: 5.2 },
} as const
export type Kind = keyof typeof catalog
export const modelNames = {
  infantry: '步兵',
  specialist: '特战队员',
  marine: '陆战队员',
  truck: '补给卡车',
  ifv: '步兵战车',
  tank: '坦克',
  howitzer: '自行火炮',
  rocket: '导弹发射车',
  sam: '防空车',
  radar: '雷达车',
  command: '通信指挥车',
  engineer: '工程车',
  motorcycle: '侦察摩托',
  carrier: '航空母舰',
  destroyer: '驱逐舰',
  frigate: '护卫舰',
  submarine: '潜艇',
  supplyShip: '补给舰',
  fighter: '战斗机',
  bomber: '轰炸机',
  helicopter: '直升机',
  transport: '运输机',
  medic: '卫生员',
  mlrs: '多管火箭炮车',
  recovery: '装甲抢修车',
  landingShip: '两栖登陆舰',
  patrolBoat: '近海巡逻艇',
  drone: '长航时无人机',
  awacs: '预警机',
} as const
export type ModelKind = keyof typeof modelNames
export const branches = ['基础', '陆军', '海军', '空军', '火箭军', '支援力量'] as const
export type Branch = (typeof branches)[number]
type Template = {
  label: string
  branch: Branch
  kind: Kind
  speed: number
  members: ModelKind[]
  role: string
}
const roster = (...groups: [ModelKind, number][]): ModelKind[] =>
  groups.flatMap(([model, count]) => Array.from({ length: count }, () => model))
export const formationProfiles = {
  mechanized: {
    label: '机械化步兵连',
    branch: '陆军',
    kind: 'convoy',
    speed: 3.1,
    members: roster(['ifv', 2], ['infantry', 4], ['truck', 1]),
    role: '步战车、步兵与随队补给组成的混合编队',
  },
  armor: {
    label: '装甲突击群',
    branch: '陆军',
    kind: 'convoy',
    speed: 3.2,
    members: roster(['tank', 3], ['ifv', 1]),
    role: '履带装甲编队；使用统一的游戏接触规则',
  },
  artillery: {
    label: '自行炮兵营',
    branch: '陆军',
    kind: 'convoy',
    speed: 2.5,
    members: roster(['howitzer', 3], ['truck', 1]),
    role: '自行火炮与弹药补给的外观演示',
  },
  special: {
    label: '特种作战分队',
    branch: '陆军',
    kind: 'walkers',
    speed: 3.3,
    members: roster(['specialist', 6]),
    role: '轻装步行编队，可进入战壕掩护',
  },
  recon: {
    label: '摩托侦察分队',
    branch: '陆军',
    kind: 'convoy',
    speed: 4.6,
    members: roster(['motorcycle', 4]),
    role: '快速轻型编队；不模拟真实侦察能力',
  },
  engineers: {
    label: '工程保障分队',
    branch: '陆军',
    kind: 'convoy',
    speed: 2.8,
    members: roster(['engineer', 2], ['truck', 1]),
    role: '工程机械与补给车的模块化组合',
  },
  carrier: {
    label: '航母编队',
    branch: '海军',
    kind: 'fleet',
    speed: 2.6,
    members: roster(
      ['carrier', 1],
      ['destroyer', 2],
      ['frigate', 2],
      ['submarine', 1],
      ['supplyShip', 1],
    ),
    role: '航母核心、护卫舰艇、潜艇和补给舰协同展示',
  },
  escort: {
    label: '海上护航编队',
    branch: '海军',
    kind: 'fleet',
    speed: 3.6,
    members: roster(['destroyer', 1], ['frigate', 2], ['supplyShip', 1]),
    role: '混合水面舰艇编队，携带随队补给舰',
  },
  submarine: {
    label: '潜艇编队',
    branch: '海军',
    kind: 'fleet',
    speed: 3,
    members: roster(['submarine', 3]),
    role: '以水面展示姿态航行，便于观察模型',
  },
  marines: {
    label: '海军陆战分队',
    branch: '海军',
    kind: 'walkers',
    speed: 2.8,
    members: roster(['marine', 4], ['ifv', 1]),
    role: '陆战队员与战车混编，本沙盘仅在陆地通行',
  },
  fighters: {
    label: '战斗机中队',
    branch: '空军',
    kind: 'wing',
    speed: 6.2,
    members: roster(['fighter', 4]),
    role: '双垂尾战机的空中编队展示',
  },
  bombers: {
    label: '轰炸机编队',
    branch: '空军',
    kind: 'wing',
    speed: 4.8,
    members: roster(['bomber', 2], ['fighter', 2]),
    role: '飞翼轰炸机与伴飞战机；无真实投弹模型',
  },
  aviation: {
    label: '陆军航空分队',
    branch: '陆军',
    kind: 'wing',
    speed: 4,
    members: roster(['helicopter', 3]),
    role: '旋翼动画与低空编队展示',
  },
  airlift: {
    label: '空中运输编队',
    branch: '空军',
    kind: 'wing',
    speed: 4.4,
    members: roster(['transport', 2], ['helicopter', 1]),
    role: '运输机与直升机的空中补给支援',
  },
  airDefense: {
    label: '防空雷达分队',
    branch: '空军',
    kind: 'convoy',
    speed: 2.6,
    members: roster(['sam', 2], ['radar', 1], ['command', 1]),
    role: '防空车、雷达和通信车；不模拟探测射程',
  },
  rocket: {
    label: '火箭军机动群',
    branch: '火箭军',
    kind: 'convoy',
    speed: 2.4,
    members: roster(['rocket', 2], ['command', 1], ['truck', 1]),
    role: '发射车、指挥车与保障车的机动展示',
  },
  logistics: {
    label: '联勤保障车队',
    branch: '支援力量',
    kind: 'convoy',
    speed: 3,
    members: roster(['truck', 3], ['engineer', 1]),
    role: '附近同阵营、同通行域的编队可获得游戏补给',
  },
  information: {
    label: '信息支援分队',
    branch: '支援力量',
    kind: 'convoy',
    speed: 3.2,
    members: roster(['command', 2], ['radar', 1]),
    role: '通信节点为附近友军提供游戏协同减损',
  },
  aerospace: {
    label: '航天测控分队',
    branch: '支援力量',
    kind: 'convoy',
    speed: 2.7,
    members: roster(['radar', 2], ['command', 1]),
    role: '地面测控与通信节点的抽象展示',
  },
  network: {
    label: '网络支援分队',
    branch: '支援力量',
    kind: 'convoy',
    speed: 3,
    members: roster(['command', 2], ['truck', 1]),
    role: '抽象信息支援节点，不实现网络攻防行为',
  },
  mountain: {
    label: '山地步兵分队',
    branch: '陆军',
    kind: 'walkers',
    speed: 2.9,
    members: roster(['infantry', 4], ['specialist', 2]),
    role: '轻装徒步与侦察成员混编',
  },
  airborne: {
    label: '空降步兵分队',
    branch: '空军',
    kind: 'walkers',
    speed: 3.1,
    members: roster(['specialist', 4], ['medic', 1]),
    role: '落地后的步行编队，不模拟真实空降过程',
  },
  rocketArtillery: {
    label: '火箭炮兵营',
    branch: '陆军',
    kind: 'convoy',
    speed: 2.6,
    members: roster(['mlrs', 3], ['command', 1], ['truck', 1]),
    role: '多管火箭炮与指挥保障的外观演示',
  },
  recovery: {
    label: '装甲抢修分队',
    branch: '支援力量',
    kind: 'convoy',
    speed: 2.7,
    members: roster(['recovery', 2], ['engineer', 1], ['truck', 1]),
    role: '抢修、工程与后勤模块组合',
  },
  medical: {
    label: '野战卫勤分队',
    branch: '支援力量',
    kind: 'walkers',
    speed: 2.5,
    members: roster(['medic', 4], ['infantry', 2]),
    role: '卫生员与护送人员展示，沿用现有游戏耐久规则',
  },
  amphibious: {
    label: '两栖舰艇编队',
    branch: '海军',
    kind: 'fleet',
    speed: 2.7,
    members: roster(['landingShip', 1], ['frigate', 2], ['supplyShip', 1]),
    role: '两栖舰与护航保障舰艇，不模拟真实登陆作战',
  },
  coastal: {
    label: '近海巡逻编队',
    branch: '海军',
    kind: 'fleet',
    speed: 4.5,
    members: roster(['patrolBoat', 3], ['frigate', 1]),
    role: '小型高速艇与护卫舰混合展示',
  },
  navalAviation: {
    label: '海军航空编队',
    branch: '海军',
    kind: 'wing',
    speed: 5.4,
    members: roster(['fighter', 3], ['helicopter', 1]),
    role: '海军航空外观组合，沿用空中通行规则',
  },
  unmanned: {
    label: '无人机侦察分队',
    branch: '空军',
    kind: 'wing',
    speed: 4.2,
    members: roster(['drone', 3]),
    role: '长翼无人机展示，不模拟真实侦察能力',
  },
  earlyWarning: {
    label: '空中预警编队',
    branch: '空军',
    kind: 'wing',
    speed: 4.5,
    members: roster(['awacs', 1], ['fighter', 2]),
    role: '圆盘预警机与护航战机的外观演示',
  },
  missileSupport: {
    label: '导弹综合保障分队',
    branch: '火箭军',
    kind: 'convoy',
    speed: 2.5,
    members: roster(['recovery', 1], ['command', 1], ['truck', 2]),
    role: '机动装备的抢修、通信与补给组合',
  },
  jointSupport: {
    label: '联合支援营',
    branch: '支援力量',
    kind: 'convoy',
    speed: 2.7,
    members: roster(['radar', 1], ['command', 1], ['engineer', 1], ['recovery', 1], ['truck', 2]),
    role: '测控、通信、工程、抢修与补给的综合保障组合',
  },
} satisfies Record<string, Template>
export type Profile = keyof typeof formationProfiles
export type FormationType = { kind: Kind; profile?: Profile }
export type Deployment = Kind | Profile
export const isProfile = (v: unknown): v is Profile =>
  typeof v === 'string' && Object.hasOwn(formationProfiles, v)
export const isDeployment = (v: unknown): v is Deployment =>
  isProfile(v) || (typeof v === 'string' && Object.hasOwn(catalog, v))
export function deploymentType(key: Deployment): FormationType {
  return isProfile(key) ? { kind: formationProfiles[key].kind, profile: key } : { kind: key }
}
const basicModels: Record<Kind, ModelKind> = {
  convoy: 'ifv',
  walkers: 'infantry',
  fleet: 'destroyer',
  wing: 'fighter',
}
export function formationInfo(unit: FormationType) {
  const basic = catalog[unit.kind]
  const profile = unit.profile && formationProfiles[unit.profile]
  if (profile && profile.kind === unit.kind)
    return { ...profile, domain: basic.domain, count: profile.members.length }
  return {
    ...basic,
    kind: unit.kind,
    branch: '基础' as Branch,
    members: roster([basicModels[unit.kind], basic.count]),
    role: '基础演习编队，兼容已有剧本',
  }
}
export const deploymentOptions = [...Object.keys(catalog), ...Object.keys(formationProfiles)].map(
  (key) => ({
    key: key as Deployment,
    ...deploymentType(key as Deployment),
    ...formationInfo(deploymentType(key as Deployment)),
  }),
)
export function composition(unit: FormationType, count = formationInfo(unit).count) {
  const groups = new Map<ModelKind, number>()
  for (const model of formationInfo(unit).members.slice(0, count))
    groups.set(model, (groups.get(model) ?? 0) + 1)
  return [...groups].map(([model, count]) => `${modelNames[model]} ×${count}`).join(' · ')
}
export function supportRoles(unit: FormationType, count: number) {
  // 基础旧剧本保持原规则；新模板按尚存成员提供支援，减员后可失去支援能力。
  const members = unit.profile ? formationInfo(unit).members.slice(0, count) : []
  return {
    logistics: members.some((m) => ['truck', 'supplyShip', 'transport'].includes(m)),
    command: members.includes('command'),
  }
}
