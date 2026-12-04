import * as T from 'three'

const tileSize = 128
const atlasSize = tileSize * 2
let pixels: Uint8Array | undefined

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// 启动时只生成一次 CPU 图集。积分密度及遮光，避免每帧为每个烟像素做体积步进。
// 四种轮廓完全由程序生成，不依赖外部图片；这是视觉近似，不是流体模拟。
function bakeAtlas() {
  const data = new Uint8Array(atlasSize * atlasSize * 4)
  const random = new Float32Array(32768)
  let seed = 2791
  for (let i = 0; i < random.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    random[i] = seed / 4294967296
  }
  const hash = (x: number, y: number, z: number) =>
    random[(x & 31) + (y & 31) * 32 + (z & 31) * 1024]!
  const noise = (x: number, y: number, z: number) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z)
    const fx = smooth(0, 1, x - ix),
      fy = smooth(0, 1, y - iy),
      fz = smooth(0, 1, z - iz)
    const mix = (a: number, b: number, t: number) => a + (b - a) * t
    return mix(
      mix(
        mix(hash(ix, iy, iz), hash(ix + 1, iy, iz), fx),
        mix(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), fx),
        fy,
      ),
      mix(
        mix(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), fx),
        mix(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), fx),
        fy,
      ),
      fz,
    )
  }
  for (let tile = 0; tile < 4; tile++) {
    const lobes = Array.from({ length: 7 }, (_, i) => {
      const angle = i * 2.399 + tile * 1.7
      const radius = 0.33 + Math.sin(i * 5 + tile) * 0.09
      return {
        x: Math.cos(angle) * 0.43,
        y: Math.sin(angle) * 0.43,
        z: Math.sin(i * 3 + tile) * 0.25,
        radius,
      }
    })
    function density(x: number, y: number, z: number) {
      if (x * x + y * y + z * z > 1.25) return 0
      let shape = 0.56 - Math.hypot(x, y, z)
      for (const lobe of lobes)
        shape = Math.max(shape, lobe.radius - Math.hypot(x - lobe.x, y - lobe.y, z - lobe.z))
      if (shape < -0.13) return 0
      const n =
        noise(x * 5.1 + tile * 9, y * 5.1, z * 5.1) * 0.6 +
        noise(x * 10.3, y * 10.3 + tile * 7, z * 10.3) * 0.27 +
        noise(x * 22.1, y * 22.1, z * 22.1 + tile * 11) * 0.13
      return smooth(-0.08, 0.21, shape + (n - 0.5) * 0.27) * (0.65 + n * 0.6)
    }
    for (let py = 0; py < tileSize; py++) {
      for (let px = 0; px < tileSize; px++) {
        const x = (((px + 0.5) / tileSize) * 2 - 1) * 1.12
        const y = (((py + 0.5) / tileSize) * 2 - 1) * 1.12
        let transmission = 1,
          light = 0
        for (let step = 0; step < 20; step++) {
          const z = 1 - (step + 0.5) * 0.1
          const d = density(x, y, z)
          if (d < 0.001) continue
          const shadow =
            density(x - 0.16, y + 0.21, z + 0.16) * 0.65 +
            density(x - 0.35, y + 0.46, z + 0.35) * 0.35
          const illumination = 0.15 + 0.85 * Math.exp(-shadow * 2.8)
          const alpha = 1 - Math.exp(-d * 0.36)
          light += transmission * alpha * illumination
          transmission *= 1 - alpha
        }
        const alpha = 1 - transmission
        const offset = (((tile >> 1) * tileSize + py) * atlasSize + (tile % 2) * tileSize + px) * 4
        data[offset] = Math.round((light / Math.max(alpha, 0.0001)) * 255)
        data[offset + 1] = Math.round(noise(x * 4 + tile * 7, y * 4, 2) * 255)
        data[offset + 2] = 0
        data[offset + 3] = Math.round(alpha * 255)
      }
    }
  }
  return data
}

export function createSmokeAtlas() {
  pixels ??= bakeAtlas()
  // 仅共享不可变像素，每个渲染器拥有可独立释放的 GPU 纹理。
  const texture = new T.DataTexture(pixels, atlasSize, atlasSize)
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
