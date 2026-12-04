import * as T from 'three'
import { createSmokeAtlas } from './smokeAtlas'

const vertexShader = `
attribute vec3 particleCenter;
attribute vec2 particleSize;
attribute vec4 particleData;
varying vec2 vUv;
varying vec4 vData;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vData = particleData;
  vec4 mvPosition = modelViewMatrix * vec4(particleCenter, 1.0);
  mvPosition.xy += position.xy * particleSize;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

const fragmentShader = `
uniform sampler2D smokeAtlas;
uniform float clock;
varying vec2 vUv;
varying vec4 vData;
#include <fog_pars_fragment>
void main() {
  float age = vData.x, seed = vData.y;
  vec2 p = vUv * 2.0 - 1.0;
  float turn = sin(seed * 1.7) * 0.5 + age * sin(seed * 2.3) * 0.48;
  float c = cos(turn), s = sin(turn);
  p = mat2(c, -s, s, c) * p;
  // 小幅旋卷与不规则轮廓一起流动，避免整张烟片匀速平移。
  p += vec2(sin(p.y * 6.0 + clock * 0.63 + seed), cos(p.x * 5.0 - clock * 0.51 + seed)) * 0.035;
  vec2 tile = vec2(mod(floor(seed), 2.0), mod(floor(seed / 2.0), 2.0));
  vec2 localUv = clamp(p * 0.5 + 0.5, 0.005, 0.995);
  vec4 smoke = texture2D(smokeAtlas, (tile + localUv) * 0.5);
  float edge = 1.0 - smoothstep(0.88, 1.0, max(abs(p.x), abs(p.y)));
  float alpha = smoke.a * vData.z * edge;
  if (alpha < 0.003) discard;
  float lighting = clamp(smoke.r + (smoke.g - 0.5) * 0.12, 0.0, 1.0);
  vec3 dark = mix(vec3(0.009, 0.012, 0.016), vec3(0.055, 0.062, 0.07), age);
  vec3 lit = mix(vec3(0.17, 0.185, 0.20), vec3(0.29, 0.31, 0.33), age);
  vec3 color = mix(dark, lit, pow(lighting, 1.45));
  // 仅烟根承接少量火光，熄火后立即取消暖光。
  color += vec3(0.14, 0.035, 0.005) * vData.w * (1.0 - vUv.y);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

export function createSmokeParticles(parent: T.Object3D, capacity: number) {
  const texture = createSmokeAtlas()
  const plane = new T.PlaneGeometry(1, 1)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.getAttribute('position'))
  geometry.setAttribute('uv', plane.getAttribute('uv'))
  plane.dispose()
  const centers = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  const sizes = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(
    T.DynamicDrawUsage,
  )
  const data = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(
    T.DynamicDrawUsage,
  )
  geometry.setAttribute('particleCenter', centers)
  geometry.setAttribute('particleSize', sizes)
  geometry.setAttribute('particleData', data)
  geometry.instanceCount = 0
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog!),
      smokeAtlas: { value: texture },
      clock: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    fog: true,
    toneMapped: false,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'damage-smoke'
  mesh.frustumCulled = false
  parent.add(mesh)
  const records = new Float32Array(capacity * 9)
  const order = new Uint32Array(capacity)
  const depths = new Float32Array(capacity)
  const view = new T.Matrix4()
  return {
    mesh,
    begin(time: number) {
      geometry.instanceCount = 0
      material.uniforms.clock!.value = time
    },
    add(
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      age: number,
      seed: number,
      opacity: number,
      heat: number,
    ) {
      const index = geometry.instanceCount
      if (index >= capacity) return
      const offset = index * 9
      records[offset] = x
      records[offset + 1] = y
      records[offset + 2] = z
      records[offset + 3] = width
      records[offset + 4] = height
      records[offset + 5] = age
      records[offset + 6] = seed
      records[offset + 7] = opacity
      records[offset + 8] = heat
      geometry.instanceCount++
    },
    end(camera?: T.Camera) {
      const count = geometry.instanceCount
      for (let i = 0; i < count; i++) order[i] = i
      if (camera && count > 1) {
        mesh.updateWorldMatrix(true, false)
        view.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld)
        const m = view.elements
        for (let i = 0; i < count; i++)
          depths[i] =
            m[2]! * records[i * 9]! +
            m[6]! * records[i * 9 + 1]! +
            m[10]! * records[i * 9 + 2]! +
            m[14]!
        // 透明烟片按当前视角从远到近绘制，旋转相机时不会露出交叠硬边。
        order.subarray(0, count).sort((a, b) => depths[a]! - depths[b]!)
      }
      for (let i = 0; i < count; i++) {
        const offset = order[i]! * 9
        centers.setXYZ(i, records[offset]!, records[offset + 1]!, records[offset + 2]!)
        sizes.setXY(i, records[offset + 3]!, records[offset + 4]!)
        data.setXYZW(
          i,
          records[offset + 5]!,
          records[offset + 6]!,
          records[offset + 7]!,
          records[offset + 8]!,
        )
      }
      centers.needsUpdate = sizes.needsUpdate = data.needsUpdate = true
      mesh.visible = count > 0
    },
    dispose() {
      parent.remove(mesh)
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}
