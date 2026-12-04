import * as T from 'three'
import type { WeatherState } from '../domain/weather'

// 沙尘和闪电是教学视觉效果；固定缓冲、按演习时间求值，不产生伤害。
export function createStormEffects(scene: T.Scene) {
  const root = new T.Group()
  root.name = 'weather-storm'
  scene.add(root)
  const dustGeometry = new T.InstancedBufferGeometry()
  const plane = new T.PlaneGeometry(1, 1)
  dustGeometry.index = plane.index
  dustGeometry.setAttribute('position', plane.getAttribute('position'))
  dustGeometry.setAttribute('uv', plane.getAttribute('uv'))
  plane.dispose()
  const centers = new T.InstancedBufferAttribute(new Float32Array(24 * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  dustGeometry.setAttribute('center', centers)
  dustGeometry.instanceCount = 24
  const dustMaterial = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    toneMapped: false,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog!),
      clock: { value: 0 },
      span: { value: 100 },
      intensity: { value: 0 },
    },
    vertexShader: `attribute vec3 center;
varying vec2 vUv;
uniform float span;
#include <fog_pars_vertex>
void main(){
  vUv=uv;
  vec4 mvPosition=modelViewMatrix*vec4(center,1.);
  mvPosition.xy+=position.xy*vec2(span*.52,span*.12);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: `varying vec2 vUv;
uniform float clock;
uniform float intensity;
#include <fog_pars_fragment>
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
void main(){
 vec2 p=vUv*2.-1.;
 float grain=noise(vUv*vec2(7.,3.)-vec2(clock*.12,clock*.025));
 float alpha=(1.-smoothstep(.12,1.,length(p)))*(.35+grain*.65)*intensity*.16;
 if(alpha<.002)discard;
 gl_FragColor=vec4(mix(vec3(.29,.21,.12),vec3(.53,.43,.28),grain),alpha);
 #include <colorspace_fragment>
 #include <fog_fragment>
}`,
  })
  const dust = new T.Mesh(dustGeometry, dustMaterial)
  dust.name = 'weather-dust'
  dust.visible = false
  dust.frustumCulled = false
  root.add(dust)
  const boltGeometry = new T.BufferGeometry()
  const bolts = new T.BufferAttribute(new Float32Array(12 * 6), 3).setUsage(T.DynamicDrawUsage)
  boltGeometry.setAttribute('position', bolts)
  const bolt = new T.LineSegments(
    boltGeometry,
    new T.LineBasicMaterial({
      color: '#d9e7ff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  bolt.name = 'weather-lightning'
  bolt.visible = false
  bolt.frustumCulled = false
  root.add(bolt)
  const fraction = (n: number) => n - Math.floor(n)
  return {
    update(state: WeatherState, time: number, target: T.Vector3, span: number, animated: boolean) {
      dust.visible = state.dust > 0.001
      dustMaterial.uniforms.clock!.value = time
      dustMaterial.uniforms.span!.value = span
      dustMaterial.uniforms.intensity!.value = state.dust
      for (let i = 0; i < 24; i++)
        centers.setXYZ(
          i,
          target.x + (fraction(i * 0.618 + time * 0.018 * state.windX) - 0.5) * span * 2,
          target.y + 2 + fraction(i * 0.57) * span * 0.08,
          target.z + (fraction(i * 0.755 + time * 0.018 * state.windZ) - 0.5) * span * 2,
        )
      centers.needsUpdate = true
      // 每 17 秒最多一次短闪，关闭动画时不显示闪电或闪光。
      const cycle = Math.floor(time / 17),
        age = (time % 17) - 6.4
      const flash =
        animated && age >= 0 && age < 0.36 ? Math.sin((age / 0.36) * Math.PI) * state.thunder : 0
      bolt.visible = flash > 0.01
      bolt.material.opacity = flash * 0.8
      if (bolt.visible) {
        const x = target.x + Math.sin(cycle * 2.4) * span * 0.5,
          z = target.z - span * 0.6
        for (let i = 0; i < 12; i++) {
          for (let j = 0; j < 2; j++) {
            const step = i + j
            bolts.setXYZ(
              i * 2 + j,
              x + Math.sin(step * 4.7 + cycle) * span * 0.014,
              target.y + span * (0.7 - step * 0.035),
              z + step * span * 0.004,
            )
          }
        }
        bolts.needsUpdate = true
      }
      return flash
    },
    dispose() {
      scene.remove(root)
      dustGeometry.dispose()
      dustMaterial.dispose()
      boltGeometry.dispose()
      bolt.material.dispose()
    },
  }
}
