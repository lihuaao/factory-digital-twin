import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// 沿纵轴的截面放样。相比球体拉伸，鼻锥、舰艏与机尾可以有独立轮廓。
export function loftGeometry(stations: readonly (readonly number[])[], segments = 20) {
  const positions: number[] = [],
    indices: number[] = []
  for (const [z, width, height, y] of stations)
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2
      positions.push(Math.cos(a) * width!, y! + Math.sin(a) * height!, z!)
    }
  for (let s = 0; s < stations.length - 1; s++)
    for (let i = 0; i < segments; i++) {
      const a = s * segments + i,
        b = s * segments + ((i + 1) % segments)
      indices.push(a, b, b + segments, a, b + segments, a + segments)
    }
  for (const [s, reverse] of [
    [0, true],
    [stations.length - 1, false],
  ] as const) {
    const center = positions.length / 3
    positions.push(0, stations[s]![3]!, stations[s]![0]!)
    for (let i = 0; i < segments; i++) {
      const a = s * segments + i,
        b = s * segments + ((i + 1) % segments)
      indices.push(center, reverse ? b : a, reverse ? a : b)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function armorGeometry(
  outline: readonly (readonly number[])[],
  bottom: number,
  top: number,
  taper = 0.8,
  shift = 0,
) {
  const p: number[] = [],
    indices: number[] = [],
    n = outline.length
  for (const [y, scale, dz] of [
    [bottom, 1, 0],
    [top, taper, shift],
  ])
    for (const [x, z] of outline) p.push(x! * scale!, y!, z! * scale! + dz!)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    indices.push(i, j, n + j, i, n + j, n + i)
  }
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1)
  for (let i = 0; i < indices.length; i += 3)
    [indices[i + 1], indices[i + 2]] = [indices[i + 2]!, indices[i + 1]!]
  const indexed = new T.BufferGeometry()
  indexed.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  indexed.setIndex(indices)
  const geo = indexed.toNonIndexed()
  indexed.dispose()
  geo.computeVertexNormals()
  return geo
}

export class ModelParts {
  constructor(public root: T.Group) {}
  add(geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    this.root.add(mesh)
    return mesh
  }
  box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: T.Material,
    bevel = 0.035,
  ) {
    const b = Math.min(bevel, w / 5, h / 5, d / 5)
    const shape = new T.Shape()
    const a = w / 2 - b,
      c = h / 2 - b
    shape.moveTo(-a, -c)
    shape.lineTo(a, -c)
    shape.lineTo(a, c)
    shape.lineTo(-a, c)
    shape.closePath()
    const geo = new T.ExtrudeGeometry(shape, {
      depth: d - b * 2,
      bevelEnabled: true,
      bevelSegments: 1,
      steps: 1,
      bevelSize: b,
      bevelThickness: b,
    })
    geo.translate(0, 0, -d / 2 + b)
    return this.add(geo, mat, x, y, z)
  }
  ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number, mat: T.Material) {
    return this.add(new T.SphereGeometry(1, 20, 12).scale(rx, ry, rz), mat, x, y, z)
  }
  cylinder(
    radius: number,
    height: number,
    x: number,
    y: number,
    z: number,
    mat: T.Material,
    topRadius = radius,
  ) {
    return this.add(new T.CylinderGeometry(topRadius, radius, height, 20), mat, x, y, z)
  }
  rod(
    a: readonly number[],
    b: readonly number[],
    radius: number,
    mat: T.Material,
    endRadius = radius,
  ) {
    const from = new T.Vector3(a[0], a[1], a[2]),
      to = new T.Vector3(b[0], b[1], b[2])
    const delta = to.clone().sub(from)
    const mesh = this.add(new T.CylinderGeometry(endRadius, radius, delta.length(), 12), mat)
    mesh.position.copy(from.add(to).multiplyScalar(0.5))
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize())
    return mesh
  }
  plate(
    points: readonly (readonly number[])[],
    depth: number,
    y: number,
    mat: T.Material,
    bevel = 0.02,
  ) {
    const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x!, -z!)))
    const geo = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
      steps: 1,
    })
    geo.rotateX(-Math.PI / 2)
    return this.add(geo, mat, 0, y, 0)
  }
  armor(
    points: readonly (readonly number[])[],
    bottom: number,
    top: number,
    mat: T.Material,
    taper = 0.8,
    shift = 0,
  ) {
    return this.add(armorGeometry(points, bottom, top, taper, shift), mat)
  }
  ring(radius: number, tube: number, x: number, y: number, z: number, mat: T.Material) {
    return this.add(new T.TorusGeometry(radius, tube, 8, 32), mat, x, y, z)
  }
}

// 原创灰阶迷彩纹理，叠加各模型自己的军种配色；可嵌入 GLB。
export function camouflageTexture() {
  const size = 128,
    data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const noise =
        Math.sin(x * 0.09 + Math.sin(y * 0.17)) + Math.cos(y * 0.13 + Math.sin(x * 0.11))
      const shade = noise > 0.55 ? 235 : noise < -0.45 ? 115 : 183
      const i = (y * size + x) * 4
      data[i] = data[i + 1] = data[i + 2] = shade
      data[i + 3] = 255
    }
  const texture = new T.DataTexture(data, size, size)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.NearestFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// 以表面主法线投影 UV，避免大块平面只有顶点插值而看不出迷彩。
export function camouflage(geometry: T.BufferGeometry, palette: readonly string[]) {
  const colors = palette.map((c) => new T.Color(c)),
    position = geometry.getAttribute('position')
  const values: number[] = [],
    uv: number[] = []
  const normal = geometry.getAttribute('normal')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const noise =
      Math.sin(x * 4.7 + Math.sin(z * 3.1)) + Math.cos(z * 3.8 + y * 2.4) + Math.sin(y * 5 + x)
    const index = noise > 0.95 ? 0 : noise < -1 ? 2 : 1
    const c = colors[index]!
    values.push(c.r, c.g, c.b)
    const nx = Math.abs(normal.getX(i)),
      ny = Math.abs(normal.getY(i)),
      nz = Math.abs(normal.getZ(i))
    uv.push((nx > ny && nx > nz ? z : x) / 4, (ny >= nx && ny >= nz ? z : y) / 4)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(values, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
}

// 按材质合批，活动节点保留；所有几何均归调用方所有，可正常卸载销毁。
export function mergeModelParts(root: T.Group, paint?: T.Material, palette?: readonly string[]) {
  const batches = new Map<T.Material, T.BufferGeometry[]>()
  for (const child of [...root.children]) {
    if (
      !(child instanceof T.Mesh) ||
      child.userData.swing ||
      child.userData.spin ||
      child.name === 'wake'
    )
      continue
    child.updateMatrix()
    const geo = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()
    geo.applyMatrix4(child.matrix)
    // 先统一放样与标准几何的属性，再为迷彩材质生成投影 UV。
    geo.deleteAttribute('uv')
    if (child.material === paint && palette) camouflage(geo, palette)
    const mat = child.material as T.Material
    const batch = batches.get(mat) ?? []
    batch.push(geo)
    batches.set(mat, batch)
    child.geometry.dispose()
    root.remove(child)
  }
  for (const [material, geometries] of batches) {
    const merged = mergeGeometries(geometries)
    geometries.forEach((g) => g.dispose())
    if (merged) {
      const mesh = new T.Mesh(merged, material)
      mesh.castShadow = mesh.receiveShadow = true
      root.add(mesh)
    }
  }
  for (const child of root.children)
    if (child instanceof T.Group) mergeModelParts(child, paint, palette)
}
