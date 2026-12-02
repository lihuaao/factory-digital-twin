// Fictional, deterministic waypoint playback. Distances are local demo coordinates.
export type Team = 'blue' | 'red'
export type Point2 = readonly [number, number]
export interface ScenarioUnit {
  id: string
  name: string
  team: Team
  kind: 'rover' | 'drone' | 'support'
  route: Point2[]
  altitude: number
  duration: number
}
export const scenarioDuration = 180
export const units: ScenarioUnit[] = [
  {
    id: 'B-01',
    name: '蓝方 · 先锋一号',
    team: 'blue',
    kind: 'rover',
    altitude: 0,
    duration: 180,
    route: [
      [-68, 65],
      [-57, 38],
      [-45, 8],
      [-39, -18],
      [-27, -43],
      [-4, -68],
    ],
  },
  {
    id: 'B-02',
    name: '蓝方 · 机动二号',
    team: 'blue',
    kind: 'rover',
    altitude: 0,
    duration: 170,
    route: [
      [-81, 57],
      [-68, 32],
      [-60, 5],
      [-50, -22],
      [-36, -49],
      [-18, -70],
    ],
  },
  {
    id: 'B-03',
    name: '蓝方 · 巡航三号',
    team: 'blue',
    kind: 'drone',
    altitude: 22,
    duration: 155,
    route: [
      [-65, 76],
      [-28, 48],
      [2, 16],
      [27, -5],
      [42, -42],
      [8, -76],
    ],
  },
  {
    id: 'R-01',
    name: '红方 · 山地一号',
    team: 'red',
    kind: 'rover',
    altitude: 0,
    duration: 180,
    route: [
      [70, -76],
      [61, -50],
      [55, -19],
      [51, 13],
      [65, 46],
      [74, 67],
    ],
  },
  {
    id: 'R-02',
    name: '红方 · 支援二号',
    team: 'red',
    kind: 'support',
    altitude: 0,
    duration: 175,
    route: [
      [83, -71],
      [74, -45],
      [68, -14],
      [65, 14],
      [78, 42],
      [87, 61],
    ],
  },
  {
    id: 'R-03',
    name: '红方 · 巡航三号',
    team: 'red',
    kind: 'drone',
    altitude: 27,
    duration: 160,
    route: [
      [73, -85],
      [39, -62],
      [12, -28],
      [17, 7],
      [33, 40],
      [49, 74],
    ],
  },
]
export const scenarioEvents = [
  { time: 0, title: '演示场景就绪', detail: '6 个对象 / 双编组路径已载入' },
  { time: 30, title: '进入山谷路段', detail: '地面对象沿预设路径移动' },
  { time: 75, title: '空中巡航阶段', detail: '空中与地面对象同步回放' },
  { time: 120, title: '进入路线后半程', detail: '可切换跟随视角观察细节' },
  { time: 180, title: '本轮演示结束', detail: '拖动时间轴回看任意时刻' },
]

function hash(x: number, z: number) {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return value - Math.floor(value)
}
function noise(x: number, z: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z)
  const fx = x - ix,
    fz = z - iz
  const u = fx * fx * (3 - 2 * fx),
    v = fz * fz * (3 - 2 * fz)
  const a = hash(ix, iz),
    b = hash(ix + 1, iz),
    c = hash(ix, iz + 1),
    d = hash(ix + 1, iz + 1)
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v
}
export function riverX(z: number) {
  return Math.sin(z * 0.023) * 17 + Math.sin(z * 0.057) * 4
}
export function terrainHeight(x: number, z: number) {
  const ridge = (cx: number, cz: number, sx: number, sz: number, height: number) =>
    height * Math.exp(-(((x - cx) / sx) ** 2) - ((z - cz) / sz) ** 2)
  const base =
    ridge(-92, -52, 46, 83, 62) +
    ridge(100, -16, 43, 82, 68) +
    ridge(-105, 99, 60, 40, 45) +
    ridge(36, -141, 100, 35, 54) +
    ridge(120, 122, 55, 35, 35)
  const rough =
    noise(x * 0.035, z * 0.035) * 0.55 +
    noise(x * 0.09, z * 0.09) * 0.27 +
    noise(x * 0.22, z * 0.22) * 0.12 +
    noise(x * 0.5, z * 0.5) * 0.06
  const valley = 1 - Math.exp(-(((x - riverX(z)) / 16) ** 2))
  return 1.8 + (base * (0.65 + rough * 0.75) + rough * 7) * valley
}

// Catmull–Rom interpolation is shared by paths, models, labels, and telemetry.
export function routePoint(route: Point2[], fraction: number): [number, number] {
  if (route.length < 2) return [...(route[0] ?? [0, 0])]
  const f = Math.min(1, Math.max(0, fraction)) * (route.length - 1)
  const i = Math.min(route.length - 2, Math.floor(f)),
    t = f - i
  const p0 = route[Math.max(0, i - 1)]!,
    p1 = route[i]!,
    p2 = route[i + 1]!,
    p3 = route[Math.min(route.length - 1, i + 2)]!
  const interpolate = (axis: 0 | 1) =>
    0.5 *
    (2 * p1[axis] +
      (-p0[axis] + p2[axis]) * t +
      (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t * t +
      (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t * t * t)
  return [interpolate(0), interpolate(1)]
}
export function sampleUnit(unit: ScenarioUnit, time: number) {
  const progress = Math.min(1, Math.max(0, time / unit.duration))
  const [x, z] = routePoint(unit.route, progress)
  const before = routePoint(unit.route, Math.max(0, progress - 0.001))
  const after = routePoint(unit.route, Math.min(1, progress + 0.001))
  const heading = Math.atan2(after[0] - before[0], after[1] - before[1])
  const span = (Math.min(1, progress + 0.001) - Math.max(0, progress - 0.001)) * unit.duration
  const speed =
    progress >= 1 || span === 0 ? 0 : Math.hypot(after[0] - before[0], after[1] - before[1]) / span
  return {
    id: unit.id,
    x,
    z,
    y: terrainHeight(x, z) + unit.altitude,
    heading,
    speed,
    progress,
    status: progress >= 1 ? '已到达' : '移动中',
  }
}
export function advanceTime(time: number, deltaSeconds: number, speed: number) {
  return Math.min(scenarioDuration, Math.max(0, time + Math.max(0, deltaSeconds) * speed))
}
export function formatScenarioTime(time: number) {
  return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(Math.floor(time % 60)).padStart(2, '0')}`
}
