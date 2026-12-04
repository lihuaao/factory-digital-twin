import * as T from 'three'

// 程序噪声着色器绘制软边火团和火舌，无外部贴图；只表达视觉，不计算伤害。
const vertexShader = `
attribute vec3 particleCenter;
attribute vec2 particleSize;
attribute vec4 particleData;
uniform vec2 windVelocity;
varying vec2 vUv;
varying vec4 vData;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vData = particleData;
  vec4 mvPosition = modelViewMatrix * vec4(particleCenter, 1.0);
  mvPosition.xy += position.xy * particleSize;
  if (particleData.z < 0.5) {
    vec3 wind = mat3(viewMatrix) * vec3(windVelocity.x, 0.0, windVelocity.y);
    mvPosition.xy += wind.xy * uv.y * uv.y * particleSize.y * 0.48;
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`
const fragmentShader = `
uniform float clock;
varying vec2 vUv;
varying vec4 vData;
#include <fog_pars_fragment>
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                 mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                 mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return noise(p) * 0.55 + noise(p * 2.07 + 8.2) * 0.28 + noise(p * 4.13 + 17.7) * 0.17;
}
vec3 fireColor(float heat) {
  vec3 color = mix(vec3(0.35, 0.025, 0.002), vec3(1.5, 0.20, 0.008), smoothstep(0.1, 0.5, heat));
  color = mix(color, vec3(2.0, 0.85, 0.06), smoothstep(0.5, 0.78, heat));
  return mix(color, vec3(2.5, 2.0, 0.85), smoothstep(0.78, 1.0, heat));
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float age = vData.x, seed = vData.y;
  vec3 color;
  float alpha;
  if (vData.z < 0.5) {
    float y = vUv.y;
    float curl = (noise(vec3(y * 3.0 - clock, seed, clock * 0.35)) - 0.5) * 0.42 * y;
    float turbulence = fbm(vec3(p.x * 4.5 + seed, y * 6.0 - clock * 3.4, seed + clock * 0.3));
    curl += (turbulence - 0.5) * y * 0.5;
    float width = mix(0.8, 0.04, pow(y, 0.75)) + (turbulence - 0.5) * 0.52;
    float outline = 1.0 - smoothstep(width - 0.22, width + 0.05, abs(p.x + curl));
    float tip = 1.0 - smoothstep(0.64, 1.0, y + (1.0 - turbulence) * 0.2);
    float tongues = smoothstep(0.25, 0.6, turbulence + (1.0 - y) * 0.3);
    alpha = outline * tip * tongues * smoothstep(0.0, 0.12, y);
    color = fireColor(clamp((1.0 - y) * 0.78 + turbulence * 0.45, 0.0, 1.0));
  } else if (vData.z < 1.5) {
    float swirl = fbm(vec3(p * 3.0 + seed, seed + age * 1.5));
    vec2 warped = p + (swirl - 0.5) * 0.28;
    float r = length(warped);
    float billow = fbm(vec3(warped * 7.0, seed - age * 2.0));
    float outline = 1.0 - smoothstep(0.62 + swirl * 0.23, 0.81 + swirl * 0.18, r);
    float volume = sqrt(max(0.0, 1.0 - dot(warped, warped)));
    float hot = smoothstep(0.36 + age * 0.18, 0.71 + age * 0.1, billow + max(0.0, 0.24 - age));
    float lighting = 0.28 + 0.72 * max(0.0, dot(normalize(vec3(warped, volume)), normalize(vec3(-0.5, 0.7, 1.0))));
    vec3 charcoal = vec3(0.02, 0.017, 0.014) + vec3(0.12, 0.11, 0.09) * (0.3 + billow * 0.7) * lighting;
    color = mix(charcoal, fireColor(hot * 0.75 + (1.0 - age) * 0.25), hot * (1.0 - smoothstep(0.45, 0.95, age)));
    float flash = (1.0 - smoothstep(0.02, 0.18, age)) * (1.0 - smoothstep(0.0, 0.65, r));
    color += vec3(2.5, 1.55, 0.45) * flash;
    alpha = outline * (1.0 - smoothstep(0.62, 1.0, age)) * 0.97;
  } else {
    alpha = (1.0 - smoothstep(0.1, 1.0, length(p))) * (1.0 - age);
    color = vec3(2.3, 0.9, 0.15);
  }
  alpha *= vData.w;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

export function createFireParticles(parent: T.Object3D, name: string, capacity: number) {
  const plane = new T.PlaneGeometry(1, 1)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.getAttribute('position'))
  geometry.setAttribute('uv', plane.getAttribute('uv'))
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
  plane.dispose()
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: T.UniformsUtils.merge([
      T.UniformsLib.fog!,
      { clock: { value: 0 }, windVelocity: { value: new T.Vector2() } },
    ]),
    transparent: true,
    depthWrite: false,
    fog: true,
    toneMapped: false,
    side: T.DoubleSide,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = name
  mesh.frustumCulled = false
  parent.add(mesh)
  return {
    mesh,
    begin(time: number, windX = 0, windZ = 0) {
      geometry.instanceCount = 0
      material.uniforms.clock!.value = time
      ;(material.uniforms.windVelocity!.value as T.Vector2).set(windX, windZ)
    },
    add(
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      age: number,
      seed: number,
      mode: 0 | 1 | 2,
      opacity = 1,
    ) {
      const index = geometry.instanceCount
      if (index >= capacity) return
      centers.setXYZ(index, x, y, z)
      sizes.setXY(index, width, height)
      data.setXYZW(index, age, seed, mode, opacity)
      geometry.instanceCount++
    },
    end() {
      centers.needsUpdate = sizes.needsUpdate = data.needsUpdate = true
      mesh.visible = geometry.instanceCount > 0
    },
    dispose() {
      parent.remove(mesh)
      geometry.dispose()
      material.dispose()
    },
  }
}
