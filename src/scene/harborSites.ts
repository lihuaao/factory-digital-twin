import * as T from 'three'
import { elevation } from '../domain/battleBoard'
import type { Site, MatchFrame } from '../domain/harborMatch'
import type { Point2 } from '../domain/scenario'
export function buildHarborSites(places: Site[]) {
  const flags = new Map<string, T.MeshBasicMaterial>()
  const root = new T.Group(),
    signal = new Map<string, T.MeshBasicMaterial>()
  const paint = (color: string) => new T.MeshStandardMaterial({ color, roughness: 0.8 })
  const iron = paint('#435657'),
    stone = paint('#918b76'),
    gold = paint('#d0a052'),
    red = paint('#a7593f'),
    deck = paint('#646e69')
  function box(
    obj: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    m: T.Material,
  ) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    obj.add(mesh)
    return mesh
  }
  function road(a: Point2, b: Point2) {
    const geo = new T.BufferGeometry(),
      pos: number[] = [],
      indices: number[] = []
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz),
      steps = Math.ceil(len / 1.6)
    for (let i = 0; i <= steps; i++) {
      for (const side of [-1, 1]) {
        const x = a[0] + (dx * i) / steps + (side * 1.8 * dz) / len,
          z = a[1] + (dz * i) / steps - (side * 1.8 * dx) / len
        pos.push(x, elevation(x, z) + 0.53, z)
      }
      if (i > 0) {
        const n = i * 2
        indices.push(n - 2, n, n - 1, n, n + 1, n - 1)
      }
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const mat = paint('#a29676')
    mat.side = T.DoubleSide
    root.add(new T.Mesh(geo, mat))
  }
  for (const s of places) {
    const base = new T.Group()
    root.add(base)
    const [x, z] = s.p
    base.position.set(x, Math.max(0, elevation(x, z)), z)
    const lamp = new T.MeshBasicMaterial({ color: '#e8ca72', toneMapped: false })
    signal.set(s.id, lamp)
    if (s.type === 'port') {
      box(base, -5, 1.1, 0, 30, 1.7, 6, stone)
      box(base, 0.6, 6.5, -1, 1.1, 11, 1.1, gold)
      box(base, -5.6, 12.1, -1, 14, 0.8, 1, gold)
      box(base, -10, 9, -1, 0.16, 5, 0.16, iron)
      box(base, -10, 6.4, -1, 0.9, 0.8, 0.9, gold)
      for (let i = 0; i < 6; i++)
        box(
          base,
          9 + (i % 3) * 3.3,
          2.2,
          4 + Math.floor(i / 3) * 5,
          3,
          2.1,
          4.3,
          i % 2 ? red : iron,
        )
    } else if (s.type === 'station') {
      for (const dx of [-2, 2]) for (const dz of [-2, 2]) box(base, dx, 5, dz, 0.55, 10, 0.55, iron)
      box(base, 0, 9.5, 0, 6, 2.8, 6, stone)
      box(base, 0, 11.3, 0, 7, 0.65, 7, red)
      box(base, 0, 14, 0, 0.35, 6, 0.35, iron)
    } else {
      const float = new T.Mesh(new T.CylinderGeometry(1.5, 2.3, 1.8, 12), gold)
      base.add(float)
      box(base, 0, 3, 0, 0.55, 6, 0.55, iron)
    }
    if (s.type === 'port') {
      const flag = new T.MeshBasicMaterial({ color: '#ddd6b3' })
      box(base, 4, 5, 3, 0.18, 9, 0.18, iron)
      box(base, 5.4, 8, 3, 2.8, 1.3, 0.13, flag)
      flags.set(s.id, flag)
    }
    const y = s.type === 'station' ? 17 : s.type === 'port' ? 13 : 6
    const beacon = new T.Mesh(new T.SphereGeometry(1.2, 8, 6), lamp)
    beacon.position.set(0, y, 0)
    base.add(beacon)
  }
  const port = places[0]!.p,
    goal = places[1]!.p,
    mid: Point2 = [port[0] + 38, port[1] + 8]
  road([port[0] + 8, port[1]], mid)
  road(mid, goal)
  // A raised approach across the drainage channel at the edge of the pier.
  const bridge = new T.Group()
  bridge.position.set(port[0] + 17, elevation(port[0] + 17, port[1] + 2) + 1.2, port[1] + 2)
  bridge.rotation.y = -0.25
  root.add(bridge)
  box(bridge, 0, 0, 0, 11, 0.6, 4, deck)
  for (const side of [-1, 1]) {
    box(bridge, 0, 1, side * 2, 11, 0.2, 0.2, iron)
    for (const dx of [-5, 0, 5]) box(bridge, dx, 0.5, side * 2, 0.22, 1, 0.22, iron)
  }
  return {
    root,
    tick(frame: MatchFrame, time: number) {
      for (const s of places) {
        const owners = [frame.blue, frame.red].filter((f) => f.port === s.id)
        const color =
          owners.some((p) => p.paused) || (s.type === 'station' && frame.contested)
            ? '#ffbf3e'
            : owners.some((p) => p.stage === 'waiting')
              ? '#83d9ec'
              : (s.id === 'outer' && time < 45) ||
                  (s.id === 'cove' && time > Math.max(frame.blue.until, frame.red.until))
                ? '#515d62'
                : '#a9ffd0'
        signal.get(s.id)!.color.set(color)
        const flag = flags.get(s.id)
        if (flag) {
          const a = frame.blue.port === s.id ? (frame.blue.firstDock ?? -1) : -1,
            b = frame.red.port === s.id ? (frame.red.firstDock ?? -1) : -1
          flag.color.set(a === b ? '#ddd6b3' : a > b ? '#73d6e1' : '#ed957a')
        }
      }
    },
  }
}
