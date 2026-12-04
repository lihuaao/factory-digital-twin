import type { FieldMap } from './fieldMaps'

// 教学视觉天气：固定种子 + 演习时间决定天气，回看可复现，不参与业务数值。
export type WeatherState = {
  cloud: number
  rain: number
  snow: number
  hail: number
  fog: number
  wind: number
  windX: number
  windZ: number
  typhoon: number
  thunder: number
  dust: number
  sunny: boolean
  nextChange: number
  phase: '持续' | '酝酿' | '增强' | '减弱'
  phaseEnd: number
}
// 每段天气至少持续四分钟，其中 60–100 秒缓慢过渡；时长由种子决定。
export const weatherPeriod = 240
const profiles = [
  { cloud: 0.05, rain: 0, snow: 0, hail: 0, fog: 0, wind: 0.12 },
  { cloud: 0.6, rain: 0, snow: 0, hail: 0, fog: 0.1, wind: 0.35 },
  { cloud: 0.85, rain: 0.45, snow: 0, hail: 0, fog: 0.35, wind: 0.35 },
  { cloud: 1, rain: 1, snow: 0, hail: 0, fog: 0.8, wind: 1 },
  { cloud: 1, rain: 0.7, snow: 0, hail: 0.9, fog: 0.25, wind: 0.8 },
  { cloud: 0.75, rain: 0, snow: 0.7, hail: 0, fog: 0.35, wind: 0.25 },
  { cloud: 0.95, rain: 0, snow: 1, hail: 0, fog: 0.7, wind: 0.9 },
  { cloud: 0.65, rain: 0, snow: 0, hail: 0, fog: 1, wind: 0.1 },
  { cloud: 0.4, rain: 0, snow: 0, hail: 0, fog: 0.1, wind: 0.95 },
  { cloud: 1, rain: 1, snow: 0, hail: 0, fog: 0.65, wind: 1, typhoon: 1 },
  { cloud: 0.95, rain: 0.85, snow: 0, hail: 0, fog: 0.35, wind: 0.6, thunder: 1 },
  { cloud: 0.45, rain: 0, snow: 0, hail: 0, fog: 0, wind: 0.85, dust: 1 },
].map((profile) => ({ typhoon: 0, thunder: 0, dust: 0, ...profile }))
function random(seed: number, index: number) {
  let value = (seed + Math.imul(index + 1, 0x9e3779b9)) | 0
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad)
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97)
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296
}
function target(seed: number, index: number, map?: FieldMap) {
  // 地貌仅调整抽样权重，不表示真实气候或气象预测。
  const candidates =
    map === 'glacier'
      ? [0, 1, 5, 5, 6, 6, 7, 8]
      : map === 'desert'
        ? [0, 0, 0, 1, 2, 4, 8, 8, 10, 11, 11, 11]
        : map === 'rainforest' || map === 'marsh'
          ? [1, 2, 2, 3, 3, 4, 7, 8, 9, 10, 10]
          : map === 'mixed'
            ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
            : map === 'hills'
              ? [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 10]
              : [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  const profile = profiles[candidates[Math.floor(random(seed, index * 2) * candidates.length)]!]!
  const direction = random(seed, index * 2 + 1) * Math.PI * 2
  return {
    ...profile,
    windX: Math.sin(direction) * profile.wind,
    windZ: Math.cos(direction) * profile.wind,
  }
}
export function sampleWeather(seed: number, time: number, map?: FieldMap): WeatherState {
  const safeTime = Number.isFinite(time) ? Math.max(0, time) : 0
  let index = 0,
    start = 0
  const duration = (i: number) => weatherPeriod + Math.floor(random(seed, 10000 + i) * 181)
  // 按时间定位，不依赖逐帧推进；跳转、暂停和回看获得相同阶段。
  while (start + duration(index) <= safeTime) start += duration(index++)
  const nextChange = start + duration(index)
  const transitionSeconds = 60 + Math.floor(random(seed, 20000 + index) * 41)
  const to = target(seed, index, map)
  const from = target(seed, Math.max(0, index - 1), map)
  const progress = index === 0 ? 1 : Math.min(1, (safeTime - start) / transitionSeconds)
  const smooth = (x: number) => {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }
  const t = smooth(progress)
  const mix = (a: number, b: number, weight = t) => a + (b - a) * weight
  const switchedPrecipitation = from.snow > 0 !== to.snow > 0 || from.dust > 0 !== to.dust > 0
  // 雨/冰雹与雪换相时先淡出再淡入，避免两类互斥降水交叉显示。
  const precipitation = (key: 'rain' | 'snow' | 'hail' | 'dust' | 'typhoon' | 'thunder') =>
    switchedPrecipitation
      ? t < 0.5
        ? from[key] * (1 - t * 2)
        : to[key] * (t * 2 - 1)
      : mix(
          from[key],
          to[key],
          smooth(to[key] > from[key] ? (progress - 0.2) / 0.8 : progress / 0.8),
        )
  // 增强时云层先到、降水后到，减弱时降水先停、云层后散。
  const cloud = mix(
    from.cloud,
    to.cloud,
    smooth(to.cloud > from.cloud ? progress / 0.7 : (progress - 0.3) / 0.7),
  )
  const rain = precipitation('rain'),
    snow = precipitation('snow'),
    hail = precipitation('hail')
  const fog = mix(from.fog, to.fog)
  const typhoon = precipitation('typhoon'),
    thunder = precipitation('thunder'),
    dust = precipitation('dust')
  const wind = mix(from.wind, to.wind) * (1 - typhoon * 0.12 * (0.5 + 0.5 * Math.sin(safeTime / 7)))
  const fromAngle = Math.atan2(from.windX, from.windZ),
    toAngle = Math.atan2(to.windX, to.windZ)
  const turn = Math.atan2(Math.sin(toAngle - fromAngle), Math.cos(toAngle - fromAngle))
  const direction = fromAngle + turn * t + Math.sin(safeTime / 90 + seed) * (0.07 + typhoon * 0.22)
  const energy = (w: typeof from) =>
    w.cloud + w.rain + w.snow + w.hail + w.wind + w.fog + w.typhoon + w.thunder + w.dust
  const strengthening = switchedPrecipitation ? t >= 0.5 : energy(to) >= energy(from)
  const phase = progress >= 1 ? '持续' : strengthening ? (progress < 0.2 ? '酝酿' : '增强') : '减弱'
  return {
    cloud,
    rain,
    snow,
    hail,
    fog,
    wind,
    typhoon,
    thunder,
    dust,
    windX: Math.sin(direction) * wind,
    windZ: Math.cos(direction) * wind,
    sunny: cloud < 0.25 && fog < 0.15 && rain === 0 && snow === 0 && hail === 0 && dust === 0,
    nextChange,
    phase,
    phaseEnd: progress >= 1 ? nextChange : start + transitionSeconds,
  }
}
export function weatherLabels(state: WeatherState) {
  const labels: string[] = []
  if (state.sunny) labels.push('晴天')
  if (state.typhoon > 0.25) labels.push('台风')
  if (state.thunder > 0.25) labels.push('雷雨')
  if (state.dust > 0.05) labels.push(state.dust > 0.65 ? '沙尘暴' : '扬沙')
  if (state.wind >= 0.7) labels.push('狂风')
  else if (state.wind >= 0.3) labels.push('有风')
  if (state.rain > 0.05) labels.push(state.rain >= 0.75 ? '暴雨' : '雨')
  if (state.snow > 0.05) labels.push(state.snow >= 0.85 ? '大雪' : '雪')
  if (state.hail > 0.05) labels.push('冰雹')
  if (state.fog >= 0.6) labels.push('大雾')
  else if (state.fog >= 0.2) labels.push('薄雾')
  if (!labels.length) labels.push('多云')
  return labels
}
export function windDirection(state: WeatherState) {
  const angle = ((Math.atan2(state.windX, -state.windZ) * 180) / Math.PI + 360) % 360
  return ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round(angle / 45) % 8]!
}
