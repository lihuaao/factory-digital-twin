import * as T from 'three'
import type { WeatherState } from '../domain/weather'
import { createStormEffects } from './stormEffects'

// 四个固定粒子池分别绘制风、雨、雪、冰雹，支持同时叠加且不拦截拾取。
export function createWeatherEffects(scene: T.Scene, sun: T.DirectionalLight) {
  const storm = createStormEffects(scene)
  const originalBackground = scene.background
  const originalFog = scene.fog
  const originalLight = sun.intensity
  const baseDensity = originalFog instanceof T.FogExp2 ? originalFog.density : 0.00125
  const sky = new T.Color(),
    fog = new T.Fog('#a6b3ac')
  const clear = new T.Color('#a6b3ac'),
    overcast = new T.Color('#697b88')
  const cold = new T.Color('#c1cfd8'),
    mist = new T.Color('#9eaeae')
  const sand = new T.Color('#ae9672'),
    lightning = new T.Color('#becbdc')
  // 圆形雪花遮罩，不下载外部贴图。
  const pixels = new Uint8Array(32 * 32 * 4)
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const i = (y * 32 + x) * 4
      pixels.set(
        [255, 255, 255, Math.round(Math.max(0, 1 - Math.hypot(x - 15.5, y - 15.5) / 15.5) * 255)],
        i,
      )
    }
  const snowTexture = new T.DataTexture(pixels, 32, 32)
  snowTexture.needsUpdate = true
  const rainGeometry = new T.BufferGeometry(),
    windGeometry = new T.BufferGeometry()
  const snowGeometry = new T.BufferGeometry(),
    hailGeometry = new T.BufferGeometry()
  const rainData = new Float32Array(1000 * 6),
    windData = new Float32Array(120 * 6)
  const snowData = new Float32Array(700 * 3),
    hailData = new Float32Array(400 * 3)
  for (const [geometry, data] of [
    [rainGeometry, rainData],
    [windGeometry, windData],
    [snowGeometry, snowData],
    [hailGeometry, hailData],
  ] as const)
    geometry.setAttribute('position', new T.BufferAttribute(data, 3).setUsage(T.DynamicDrawUsage))
  const rain = new T.LineSegments(
    rainGeometry,
    new T.LineBasicMaterial({
      color: '#d9edf7',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  )
  const wind = new T.LineSegments(
    windGeometry,
    new T.LineBasicMaterial({
      color: '#dee4ce',
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  )
  const snow = new T.Points(
    snowGeometry,
    new T.PointsMaterial({
      map: snowTexture,
      color: '#f1f7ff',
      size: 1.8,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  )
  const hail = new T.Points(
    hailGeometry,
    new T.PointsMaterial({
      color: '#d5e9f7',
      size: 1.25,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  )
  const pools = { rain, wind, snow, hail }
  for (const [name, pool] of Object.entries(pools)) {
    pool.name = `weather-${name}`
    pool.frustumCulled = false
    pool.visible = false
    scene.add(pool)
  }
  const fraction = (n: number) => n - Math.floor(n)
  return {
    update(
      state: WeatherState,
      time: number,
      target: T.Vector3,
      distance: number,
      animated = true,
    ) {
      const span = Math.max(55, Math.min(850, distance * 0.85)),
        height = span * 0.65
      const flash = storm.update(state, time, target, span, animated)
      sky
        .copy(clear)
        .lerp(overcast, state.cloud * 0.8)
        .lerp(cold, state.snow * 0.45)
        .lerp(mist, state.fog * 0.6)
        .lerp(sand, state.dust * 0.8)
        .lerp(lightning, flash * 0.12)
      scene.background = sky
      fog.color.copy(sky)
      // 近处留出清晰区，远景平滑融入雾色。总览拉远时保留观察中心，
      // 避免指数雾在高位镜头下把整片地面洗白；近景仍按地图尺度衰减。
      const haze = Math.min(1, state.fog + state.rain * 0.18 + state.snow * 0.22 + state.dust * 0.7)
      const visibility = 1 / baseDensity
      fog.near = Math.max(12, Math.min(distance * (0.72 - haze * 0.24), visibility * 0.22))
      fog.far = Math.max(
        fog.near + 80,
        visibility * (2.5 - haze * 1.45),
        distance * (3.8 - haze * 1.7),
      )
      scene.fog = fog
      sun.intensity = 2.45 - state.cloud * 1.35 - state.fog * 0.3 - state.dust * 0.35 + flash * 0.55
      for (const [name, pool] of Object.entries(pools) as [
        keyof typeof pools,
        typeof rain | typeof snow,
      ][]) {
        const intensity = name === 'wind' ? Math.max(0, state.wind - 0.25) : state[name]
        const capacity =
          name === 'rain' ? 1000 : name === 'wind' ? 120 : name === 'snow' ? 700 : 400
        const count = Math.ceil(capacity * intensity)
        pool.visible = count > 0
        if (!pool.visible) continue
        const isLine = name === 'rain' || name === 'wind'
        pool.geometry.setDrawRange(0, count * (isLine ? 2 : 1))
        const attr = pool.geometry.getAttribute('position')
        const fall =
          name === 'snow' ? 0.035 : name === 'wind' ? 0.006 : name === 'hail' ? 0.48 : 0.32
        for (let i = 0; i < count; i++) {
          const travel =
            time *
            (name === 'wind' ? 0.23 : name === 'snow' ? 0.055 : 0.07) *
            (1 + state.typhoon * 0.6)
          const x = target.x + (fraction(i * 0.61803398875 + travel * state.windX) - 0.5) * span * 2
          const z = target.z + (fraction(i * 0.754877666 + travel * state.windZ) - 0.5) * span * 2
          const y = target.y + fraction(i * 0.56984029 - time * fall) * height
          if (isLine) {
            const length = span * (name === 'wind' ? 0.07 : 0.018) * (1 + state.typhoon * 0.55)
            attr.setXYZ(i * 2, x, y, z)
            attr.setXYZ(
              i * 2 + 1,
              x + length * state.windX * (1 + state.typhoon),
              y - (name === 'wind' ? 0.2 : length),
              z + length * state.windZ * (1 + state.typhoon),
            )
          } else attr.setXYZ(i, x + (name === 'snow' ? Math.sin(time + i) * 1.5 : 0), y, z)
        }
        attr.needsUpdate = true
      }
    },
    dispose() {
      storm.dispose()
      for (const pool of Object.values(pools)) {
        scene.remove(pool)
        pool.geometry.dispose()
        pool.material.dispose()
      }
      snowTexture.dispose()
      scene.background = originalBackground
      scene.fog = originalFog
      sun.intensity = originalLight
    },
  }
}
