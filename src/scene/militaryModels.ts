import * as T from 'three'
import type { ModelKind } from '../domain/formationCatalog'
import type { Team } from '../domain/scenario'
import { ModelParts, loftGeometry, mergeModelParts, camouflageTexture } from './modelGeometry'
import { modelExtent, modelSizeMeters } from '../domain/modelScale'

// 参考公开照片中的轮廓语言重新建模；非测绘复刻，统一米制教学尺寸，不对应特定真实型号。
export function modelMaterials(team: Team) {
  const material = (color: string, roughness = 0.65, metalness = 0.15) =>
    new T.MeshStandardMaterial({ color, roughness, metalness })
  const texture = camouflageTexture()
  const paint = new T.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.18,
    map: texture,
  })
  paint.addEventListener('dispose', () => texture.dispose())
  return {
    paint,
    dark: material('#27302d', 0.85),
    rubber: material('#161c1c', 0.95, 0),
    metal: material('#90938a', 0.43, 0.7),
    glass: material('#283e49', 0.17, 0.75),
    accent: material(team === 'blue' ? '#78b4bf' : '#cd8372', 0.58),
    skin: material('#aa8b70', 0.96, 0),
    deck: material('#596464', 0.9),
    naval: material('#889499', 0.58, 0.3),
    air: material('#8e9a9d', 0.56, 0.3),
    white: material('#c7c5b4', 0.8),
    light: material('#ddd9b0', 0.35),
  }
}
function buildMilitaryModelRaw(kind: ModelKind, m: ReturnType<typeof modelMaterials>) {
  const g = new T.Group(),
    p = new ModelParts(g)
  g.userData.modelKind = kind
  const humans = ['infantry', 'specialist', 'marine', 'medic']
  const ships = [
    'carrier',
    'destroyer',
    'frigate',
    'submarine',
    'supplyShip',
    'landingShip',
    'patrolBoat',
  ]
  const vehicles = [
    'tank',
    'ifv',
    'howitzer',
    'engineer',
    'recovery',
    'truck',
    'command',
    'radar',
    'rocket',
    'sam',
    'mlrs',
  ]
  const palette =
    kind === 'marine'
      ? ['#65777c', '#455b61', '#303e44']
      : kind === 'specialist'
        ? ['#526052', '#333f38', '#222d29']
        : ['#8c9270', '#626f4d', '#39473b']
  function box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: T.Material = m.paint,
  ) {
    return p.box(w, h, d, x, y, z, mat)
  }
  function pole(x: number, y: number, z: number, height = 2) {
    p.rod([x, y, z], [x + 0.06, y + height, z - 0.1], 0.025, m.dark, 0.012)
  }
  function marking(x: number, y: number, z: number) {
    box(0.32, 0.16, 0.025, x, y, z, m.accent)
    box(0.04, 0.13, 0.03, x - 0.08, y, z + 0.02, m.white)
    box(0.04, 0.13, 0.03, x + 0.04, y, z + 0.02, m.white)
  }
  function wheel(x: number, y: number, z: number, r = 0.66) {
    const tyre = p.ring(r * 0.72, r * 0.28, x, y, z, m.rubber)
    tyre.rotation.y = Math.PI / 2
    const rim = p.cylinder(r * 0.55, 0.43, x, y, z, m.paint)
    rim.rotation.z = Math.PI / 2
    const hub = p.cylinder(r * 0.22, 0.49, x, y, z, m.metal)
    hub.rotation.z = Math.PI / 2
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      p.rod(
        [x - 0.25, y + Math.cos(a) * r * 0.4, z + Math.sin(a) * r * 0.4],
        [x + 0.25, y + Math.cos(a) * r * 0.4, z + Math.sin(a) * r * 0.4],
        0.035,
        m.dark,
      )
    }
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12
      const tread = box(
        0.49,
        0.1,
        0.18,
        x,
        y + Math.cos(a) * (r - 0.03),
        z + Math.sin(a) * (r - 0.03),
        m.rubber,
      )
      tread.rotation.x = a
    }
  }
  function tracks() {
    for (const side of [-1, 1]) {
      const x = side * 1.67
      const shape = new T.Shape()
      shape.moveTo(-2.35, 0.06)
      shape.lineTo(2.35, 0.06)
      shape.absarc(2.35, 0.84, 0.78, -Math.PI / 2, Math.PI / 2, false)
      shape.lineTo(-2.35, 1.62)
      shape.absarc(-2.35, 0.84, 0.78, Math.PI / 2, Math.PI * 1.5, false)
      const hole = new T.Path()
      hole.moveTo(-2.35, 0.29)
      hole.lineTo(2.35, 0.29)
      hole.absarc(2.35, 0.84, 0.55, -Math.PI / 2, Math.PI / 2, false)
      hole.lineTo(-2.35, 1.39)
      hole.absarc(-2.35, 0.84, 0.55, Math.PI / 2, Math.PI * 1.5, false)
      shape.holes.push(hole)
      const geo = new T.ExtrudeGeometry(shape, { depth: 0.69, bevelEnabled: false })
      geo.rotateY(Math.PI / 2)
      geo.translate(x - 0.345, 0, 0)
      p.add(geo, m.rubber)
      for (let i = 0; i < 6; i++) wheel(x, 0.81, -2.35 + i * 0.94, 0.57)
      for (let i = 0; i < 18; i++) {
        for (const y of [0.07, 1.59]) box(0.78, 0.09, 0.2, x, y, -2.25 + i * 0.265, m.metal)
      }
      for (const end of [-1, 1])
        for (let i = 0; i < 9; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 8
          const shoe = box(
            0.78,
            0.1,
            0.2,
            x,
            0.84 + Math.sin(a) * 0.77,
            end * (2.35 + Math.cos(a) * 0.77),
            m.metal,
          )
          shoe.rotation.x = end * (Math.PI / 2 - a)
        }
      box(0.9, 0.13, 6.6, x, 1.72, 0)
    }
  }
  function turret(artillery = false, light = false) {
    const first = g.children.length
    const y = 2.05
    p.cylinder(light ? 0.65 : 1.18, 0.22, 0, y, 0, m.dark)
    const outline = light
      ? [
          [-0.8, -0.8],
          [0.8, -0.8],
          [0.9, 0.35],
          [0.5, 1],
          [-0.5, 1],
          [-0.9, 0.35],
        ]
      : [
          [-1.25, -1.5],
          [1.25, -1.5],
          [1.5, -0.6],
          [1.25, 0.9],
          [0.6, 1.45],
          [-0.6, 1.45],
          [-1.25, 0.9],
          [-1.5, -0.6],
        ]
    p.armor(outline, y, y + (artillery ? 1.4 : light ? 0.65 : 0.85), m.paint, 0.72, -0.15)
    const barrelY = y + (artillery ? 0.8 : 0.42),
      length = artillery ? 6.1 : light ? 2.9 : 4.7
    p.rod([0, barrelY, 0.85], [0, barrelY + 0.13, length], light ? 0.095 : 0.14, m.metal)
    p.rod([0, barrelY, 1.0], [0, barrelY + 0.04, 2], light ? 0.14 : 0.22, m.paint)
    if (!light) p.rod([0, barrelY + 0.05, 2.4], [0, barrelY + 0.08, 2.85], 0.21, m.dark)
    const muzzle = p.cylinder(light ? 0.11 : 0.18, 0.12, 0, barrelY + 0.13, length, m.rubber)
    muzzle.rotation.x = Math.PI / 2
    p.cylinder(0.36, 0.12, -0.46, y + (artillery ? 1.48 : 0.9), -0.55, m.dark)
    p.cylinder(0.3, 0.1, -0.46, y + (artillery ? 1.55 : 0.97), -0.55, m.paint)
    if (!light) {
      for (const side of [-1, 1])
        for (let i = 0; i < 4; i++) {
          box(0.32, 0.36, 0.36, side * 1.18, y + 0.48, -0.65 + i * 0.4)
          p.rod([side * 0.95, y + 0.3, 0.55], [side * 1.4, y + 0.6, 0.85], 0.08, m.dark)
        }
      p.rod([0.5, y + 0.85, -0.6], [0.5, y + 1.25, -0.6], 0.055, m.dark)
      p.rod([0.5, y + 1.25, -0.8], [0.5, y + 1.25, 0.1], 0.045, m.dark)
    }
    pole(-0.8, y + 0.7, -0.9, 1.4)
    const pivot = new T.Group()
    pivot.name = 'aiming-turret'
    pivot.userData.turret = true
    for (const part of g.children.slice(first)) pivot.add(part)
    g.add(pivot)
  }
  if (humans.includes(kind)) {
    g.userData.walker = true
    p.ellipsoid(0, 1.67, 0, 0.45, 0.34, 0.28, m.paint)
    p.armor(
      [
        [-0.43, -0.28],
        [0.43, -0.28],
        [0.48, 0.23],
        [-0.48, 0.23],
      ],
      1.7,
      2.52,
      m.paint,
      1.08,
    )
    p.ellipsoid(0, 2.2, 0.24, 0.46, 0.48, 0.12, m.dark)
    box(0.69, 0.52, 0.12, 0, 2.22, 0.35)
    for (const x of [-0.25, 0, 0.25]) box(0.18, 0.29, 0.14, x, 1.98, 0.4)
    p.cylinder(0.14, 0.22, 0, 2.59, 0, m.skin)
    p.ellipsoid(0, 2.86, 0.015, 0.235, 0.3, 0.225, m.skin)
    const helmet = p.add(
      new T.SphereGeometry(0.29, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.61),
      m.paint,
      0,
      2.91,
      -0.01,
    )
    helmet.scale.set(1, 0.9, 1.1)
    p.ellipsoid(0, 2.88, 0.21, 0.23, 0.078, 0.08, m.dark)
    box(0.3, 0.085, 0.03, 0, 2.88, 0.278, m.glass)
    p.rod([-0.21, 2.9, 0.07], [-0.1, 2.64, 0.17], 0.025, m.dark)
    p.rod([0.21, 2.9, 0.07], [0.1, 2.64, 0.17], 0.025, m.dark)
    for (const side of [-1, 1]) {
      const leg = new T.Group()
      leg.position.set(side * 0.23, 1.68, 0)
      leg.userData.swing = side
      const q = new ModelParts(leg)
      q.rod([0, 0, 0], [side * 0.03, -0.68, 0.03], 0.19, m.paint, 0.15)
      q.ellipsoid(side * 0.03, -0.72, 0.1, 0.17, 0.2, 0.14, m.dark)
      q.rod([side * 0.03, -0.78, 0.02], [side * 0.04, -1.33, -0.02], 0.13, m.paint, 0.11)
      q.ellipsoid(side * 0.04, -1.49, 0.1, 0.16, 0.16, 0.3, m.rubber)
      g.add(leg)
      const arm = new T.Group()
      arm.position.set(side * 0.5, 2.4, 0)
      arm.userData.swing = -side
      const a = new ModelParts(arm)
      a.ellipsoid(0, 0, 0, 0.22, 0.22, 0.22, m.paint)
      a.rod([0, -0.06, 0], [side * 0.08, -0.48, 0.1], 0.14, m.paint, 0.12)
      a.ellipsoid(side * 0.08, -0.48, 0.13, 0.135, 0.15, 0.13, m.dark)
      a.rod([side * 0.08, -0.5, 0.13], [-side * 0.15, -0.68, 0.4], 0.105, m.paint, 0.08)
      a.ellipsoid(-side * 0.16, -0.7, 0.42, 0.09, 0.12, 0.1, m.dark)
      g.add(arm)
    }
    box(0.62, 0.76, 0.33, 0, 2.05, -0.43)
    for (const x of [-0.28, 0.28]) p.rod([x, 2.5, -0.25], [x, 1.86, 0.33], 0.035, m.dark)
    if (kind === 'medic') {
      box(0.46, 0.43, 0.16, 0, 2.15, 0.44, m.white)
      box(0.27, 0.075, 0.02, 0, 2.15, 0.535, m.accent)
      box(0.075, 0.27, 0.02, 0, 2.15, 0.54, m.accent)
    } else {
      p.rod([0.46, 1.78, 0.23], [0.46, 1.78, 1.1], 0.045, m.dark)
      box(0.12, 0.15, 0.36, 0.46, 1.78, 0.43, m.dark)
      box(0.1, 0.23, 0.12, 0.46, 1.61, 0.4, m.dark).rotation.x = -0.2
    }
    if (kind === 'specialist') pole(-0.28, 2.5, -0.5, 0.65)
    marking(-0.22, 2.37, 0.42)
  } else if (vehicles.includes(kind)) {
    const tracked = ['tank', 'howitzer', 'engineer', 'recovery'].includes(kind)
    const armored = tracked || kind === 'ifv'
    const long = ['rocket', 'mlrs', 'sam'].includes(kind),
      length = long ? 9.4 : 6.4
    p.armor(
      [
        [-1.5, -length / 2],
        [1.5, -length / 2],
        [1.7, -length / 2 + 0.6],
        [1.7, length / 2 - 0.6],
        [1.2, length / 2],
        [-1.2, length / 2],
        [-1.7, length / 2 - 0.6],
        [-1.7, -length / 2 + 0.6],
      ],
      0.95,
      armored ? 2.05 : 1.45,
      m.paint,
      armored ? 0.86 : 0.96,
      -0.15,
    )
    if (tracked) tracks()
    else
      for (const side of [-1, 1]) {
        const axles = long
          ? [-3.4, -1.9, 1.5, 3.2]
          : kind === 'ifv'
            ? [-2.25, -0.8, 0.8, 2.25]
            : [-2, -0.6, 2]
        for (const z of axles) wheel(side * 1.62, 0.72, z, 0.7)
        box(0.4, 0.12, length - 0.2, side * 1.62, 1.52, 0)
      }
    for (const side of [-1, 1]) {
      p.ellipsoid(side * 1.2, 1.5, length / 2, 0.16, 0.12, 0.08, m.light)
      p.rod(
        [side * 1.3, 1.13, length / 2 + 0.08],
        [side * 1.3, 1.13, length / 2 - 0.2],
        0.07,
        m.dark,
      )
      marking(side * 0.6, 1.63, length / 2 + 0.04)
    }
    if (['tank', 'ifv', 'howitzer'].includes(kind)) {
      turret(kind === 'howitzer', kind === 'ifv')
      for (const side of [-1, 1])
        for (let i = 0; i < 5; i++) {
          box(0.15, 0.48, 0.88, side * 1.55, 1.86, -2.1 + i * 0.92)
          box(0.17, 0.05, 0.76, side * 1.58, 1.95, -2.1 + i * 0.92, m.dark)
        }
      for (let i = 0; i < 7; i++) box(0.8, 0.04, 0.09, 0, 2.08, -2.5 + i * 0.12, m.dark)
      p.cylinder(0.3, 0.13, -0.6, 2.13, 1.8, m.dark)
    } else if (kind === 'engineer' || kind === 'recovery') {
      box(2.8, 0.55, 3.8, 0, 2.12, -0.25)
      p.armor(
        [
          [-1.2, -1.6],
          [0.2, -1.6],
          [0.2, 0.8],
          [-1.2, 0.8],
        ],
        2.3,
        3.1,
        m.paint,
        0.8,
      )
      box(0.8, 0.36, 0.06, -0.55, 2.8, 0.75, m.glass)
      const reach = kind === 'engineer' ? 4.2 : -3.8
      p.rod([0.7, 2.2, -0.7], [0.7, 4.7, -0.6], 0.24, m.paint, 0.19)
      p.rod([0.7, 4.7, -0.6], [0.7, 3.6, reach], 0.18, m.paint, 0.12)
      p.rod([0.7, 2.4, 0.2], [0.7, 4.1, -0.5], 0.08, m.metal)
      p.rod([0.7, 4.4, -0.6], [0.7, 3.8, reach * 0.75], 0.06, m.metal)
      if (kind === 'engineer') {
        box(4.2, 1.1, 0.25, 0, 0.8, 3.5, m.metal).rotation.x = -0.2
        for (const x of [-1.3, 1.3]) p.rod([x, 0.8, 1], [x, 0.8, 3.5], 0.11, m.paint)
        p.plate(
          [
            [-0.1, reach - 0.4],
            [1.5, reach - 0.4],
            [1.6, reach + 0.6],
            [-0.2, reach + 0.6],
          ],
          0.5,
          3,
          m.dark,
        )
      } else {
        p.rod([0.7, 3.6, reach], [0.7, 2.5, reach], 0.025, m.metal)
        const hook = p.ring(0.17, 0.05, 0.7, 2.4, reach, m.metal)
        hook.rotation.y = Math.PI / 2
        wheel(-0.75, 2.65, -2, 0.5)
      }
    } else {
      const front = length / 2 - 0.8
      p.armor(
        [
          [-1.43, front - 1.2],
          [1.43, front - 1.2],
          [1.43, front + 0.75],
          [-1.43, front + 0.75],
        ],
        1.5,
        3.05,
        m.paint,
        0.9,
        -0.22,
      )
      for (const side of [-1, 1]) {
        box(1.08, 0.61, 0.05, side * 0.63, 2.67, front + 0.57, m.glass).rotation.x = 0.15
        box(0.04, 0.55, 0.9, side * 1.31, 2.66, front - 0.1, m.glass)
        p.rod([side * 1.3, 2.7, front + 0.4], [side * 1.75, 2.6, front + 0.55], 0.04, m.dark)
        box(0.12, 0.33, 0.2, side * 1.78, 2.5, front + 0.55, m.dark)
        box(0.12, 0.1, 0.4, side * 1.42, 1.7, front - 0.3, m.metal)
      }
      for (let i = 0; i < 5; i++) box(1.4, 0.05, 0.05, 0, 1.8 + i * 0.11, front + 0.83, m.dark)
      if (kind === 'truck') {
        box(2.9, 0.45, 3.7, 0, 1.75, -1)
        p.add(
          loftGeometry(
            [
              [-2.9, 1.35, 0.8, 2.35],
              [0.7, 1.35, 0.8, 2.35],
            ],
            16,
          ),
          m.paint,
        )
        for (const z of [-2.75, -1.9, -1.05, -0.2, 0.65]) {
          for (const x of [-1.34, 1.34]) p.rod([x, 1.85, z], [x, 2.5, z], 0.035, m.dark)
        }
        for (const x of [-1.45, 1.45])
          for (let z = -2.5; z < 0.6; z += 0.7) box(0.08, 0.85, 0.08, x, 2, z, m.metal)
      } else if (kind === 'rocket' || kind === 'sam' || kind === 'mlrs') {
        const launcher = new T.Group(),
          q = new ModelParts(launcher)
        launcher.position.set(0, 2, -0.9)
        launcher.rotation.x = kind === 'rocket' ? -0.04 : -0.28
        g.add(launcher)
        const count = kind === 'mlrs' ? 12 : kind === 'sam' ? 4 : 2
        const columns = kind === 'mlrs' ? 4 : 2,
          r = kind === 'mlrs' ? 0.27 : kind === 'sam' ? 0.43 : 0.62
        const len = kind === 'rocket' ? 6.6 : 4.5
        for (let i = 0; i < count; i++) {
          const x = ((i % columns) - (columns - 1) / 2) * r * 2.2,
            y = 0.45 + Math.floor(i / columns) * r * 2.2
          q.rod([x, y, -len / 2], [x, y, len / 2], r, m.paint)
          const rim = q.ring(r * 0.9, r * 0.1, x, y, len / 2 + 0.01, m.metal)
          rim.rotation.z = 0
          q.add(new T.CircleGeometry(r * 0.82, 20), m.rubber, x, y, len / 2 + 0.015)
          for (const z of [-len * 0.33, len * 0.2])
            q.rod([x, y, z - 0.06], [x, y, z + 0.06], r * 1.06, m.dark)
        }
        for (const z of [-2, 1]) box(2.8, 0.18, 0.35, 0, 1.9, z, m.metal)
      } else {
        box(2.8, 1.8, 3.7, 0, 2.35, -1.05)
        for (const side of [-1, 1]) {
          for (let i = 0; i < 5; i++)
            box(0.04, 0.08, 0.8, side * 1.43, 2.2 + i * 0.14, -1.8, m.dark)
          box(0.05, 0.6, 0.8, side * 1.43, 2.6, -0.3, m.glass)
        }
        pole(-1.1, 3.25, -2.5, 2.2)
        if (kind === 'radar') {
          p.rod([0, 3.1, -1], [0, 4.3, -1], 0.14, m.metal)
          const radar = new T.Group()
          radar.position.set(0, 4.4, -1)
          radar.userData.spin = 0.45
          const q = new ModelParts(radar)
          q.box(3.9, 2.1, 0.22, 0, 0.2, 0, m.dark)
          for (let x = -1.65; x <= 1.7; x += 0.55)
            for (let y = -0.55; y <= 1; y += 0.48) q.box(0.48, 0.41, 0.06, x, y, 0.15, m.paint)
          q.rod([-1.8, -0.7, -0.2], [0, -0.5, -0.8], 0.05, m.metal)
          q.rod([1.8, -0.7, -0.2], [0, -0.5, -0.8], 0.05, m.metal)
          g.add(radar)
        } else {
          const dish = p.add(
            new T.SphereGeometry(1.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
            m.white,
            0,
            3.5,
            -1.1,
          )
          dish.scale.y = 0.3
          dish.rotation.z = -0.55
          p.rod([0, 3.4, -1.1], [0.6, 4.25, -1.1], 0.04, m.metal)
          p.rod([-0.9, 3.2, -2.5], [-0.9, 4.7, -2.5], 0.045, m.dark)
        }
      }
    }
  } else if (kind === 'motorcycle') {
    for (const z of [-1.35, 1.35]) {
      const t = p.ring(0.48, 0.16, 0, 0.64, z, m.rubber)
      t.rotation.y = Math.PI / 2
      const rim = p.ring(0.37, 0.035, 0, 0.64, z, m.metal)
      rim.rotation.y = Math.PI / 2
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6
        p.rod([0, 0.64, z], [0, 0.64 + Math.cos(a) * 0.37, z + Math.sin(a) * 0.37], 0.015, m.metal)
      }
    }
    p.rod([0, 0.67, -1.35], [0, 1.35, 0.1], 0.085, m.dark)
    p.rod([0, 1.35, 0.1], [0, 0.65, 1.35], 0.08, m.dark)
    p.ellipsoid(0, 1.35, 0.3, 0.4, 0.28, 0.65, m.paint)
    box(0.67, 0.18, 0.9, 0, 1.5, -0.6, m.rubber)
    p.ellipsoid(0, 0.88, -0.1, 0.36, 0.34, 0.35, m.metal)
    for (const x of [-0.2, 0.2]) p.rod([x, 0.64, 1.35], [x, 1.68, 0.8], 0.055, m.metal)
    p.rod([-0.62, 1.76, 0.77], [0.62, 1.76, 0.77], 0.045, m.dark)
    p.ellipsoid(0, 1.53, 1.05, 0.22, 0.21, 0.15, m.light)
    for (const x of [-0.57, 0.57]) {
      box(0.38, 0.6, 0.75, x, 1, -0.95)
      p.rod([x * 0.5, 1.5, -0.45], [x, 1.03, 0.1], 0.12, m.paint)
      p.rod([x, 1.03, 0.1], [x, 0.6, -0.2], 0.09, m.paint)
    }
    p.ellipsoid(0, 1.95, -0.43, 0.38, 0.5, 0.26, m.paint)
    p.ellipsoid(0, 2.57, -0.23, 0.28, 0.3, 0.29, m.dark)
    p.ellipsoid(0, 2.6, 0.01, 0.23, 0.12, 0.05, m.glass)
    for (const x of [-0.33, 0.33]) p.rod([x, 2.17, -0.3], [x * 1.3, 1.78, 0.76], 0.1, m.paint)
  } else if (ships.includes(kind)) {
    g.userData.ship = true
    if (kind === 'submarine') {
      p.add(
        loftGeometry(
          [
            [-8, 0.12, 0.15, 0],
            [-6.5, 0.9, 0.86, 0],
            [-4.5, 1.3, 1.1, 0],
            [3.8, 1.3, 1.1, 0],
            [6.2, 0.98, 0.9, 0],
            [7.2, 0.05, 0.07, 0],
          ],
          32,
        ),
        m.dark,
      )
      p.add(
        loftGeometry(
          [
            [-2, 0.23, 0.4, 1.2],
            [-1.7, 0.42, 0.9, 1.5],
            [0, 0.4, 0.9, 1.5],
            [0.6, 0.08, 0.4, 1.3],
          ],
          16,
        ),
        m.deck,
      )
      for (const z of [-1.3, -0.65]) {
        p.rod([0, 2.25, z], [0, 3.1, z], 0.045, m.metal)
        box(0.28, 0.12, 0.15, 0, 3.1, z, m.dark)
      }
      p.plate(
        [
          [-3, -1.3],
          [-0.6, -0.7],
          [0.6, -0.7],
          [3, -1.3],
          [3, -2.1],
          [-3, -2.1],
        ],
        0.09,
        1.1,
        m.dark,
      )
      for (const angle of [0, Math.PI / 2]) {
        const fin = p.plate(
          [
            [-2, -5.3],
            [0, -4.8],
            [2, -5.3],
            [1.5, -6.5],
            [-1.5, -6.5],
          ],
          0.12,
          0,
          m.dark,
        )
        fin.rotation.z = angle
      }
      for (let i = 0; i < 7; i++) {
        const a = (i * Math.PI * 2) / 7
        p.rod([0, 0, -7.2], [Math.cos(a) * 0.75, Math.sin(a) * 0.75, -7.7], 0.1, m.metal, 0.045)
      }
      for (let z = -4; z < 5; z += 1.5) box(0.65, 0.035, 0.55, 0, 1.1, z, m.deck)
      marking(0, 1.12, 3.1)
    } else {
      const carrier = kind === 'carrier',
        landing = kind === 'landingShip',
        patrol = kind === 'patrolBoat'
      const halfLength = carrier ? 16 : landing ? 13 : patrol ? 6 : kind === 'frigate' ? 9 : 11
      const width = carrier ? 3.8 : landing ? 3.4 : patrol ? 1.45 : 2.05
      p.add(
        loftGeometry(
          [
            [-halfLength, width * 0.65, 0.5, 0],
            [-halfLength * 0.86, width, 1.15, -0.05],
            [-halfLength * 0.35, width, 1.2, -0.1],
            [halfLength * 0.32, width * 0.94, 1.3, -0.05],
            [halfLength * 0.72, width * 0.62, 1.45, 0],
            [halfLength, 0.025, 0.4, 0.6],
          ],
          24,
        ),
        m.naval,
      )
      p.plate(
        [
          [-width, -halfLength * 0.92],
          [width, -halfLength * 0.92],
          [width, halfLength * 0.32],
          [width * 0.62, halfLength * 0.72],
          [0, halfLength],
          [-width * 0.62, halfLength * 0.72],
          [-width, halfLength * 0.32],
        ],
        0.14,
        1.05,
        m.deck,
      )
      if (carrier || landing) {
        const dw = carrier ? 5 : 3.6
        const deck = p.plate(
          [
            [-dw, -halfLength],
            [dw, -halfLength],
            [dw, halfLength * 0.58],
            [dw * 0.72, halfLength],
            [-dw * 0.7, halfLength],
            [-dw, halfLength * 0.5],
          ],
          0.2,
          1.4,
          m.deck,
        )
        deck.name = 'flight-deck'
        for (const x of carrier ? [-1.9, 0.1] : [-1.3, 1.3])
          box(0.07, 0.015, halfLength * 1.7, x, 1.62, 0, m.white)
        for (let z = -halfLength + 2; z < halfLength - 1; z += 2.5)
          box(0.16, 0.02, 1.15, -0.9, 1.64, z, m.white)
        if (carrier) {
          const angled = box(0.07, 0.02, 20, -2.4, 1.65, -3, m.white)
          angled.rotation.y = -0.13
          for (const z of [-10, -8.8, -7.6]) box(5.1, 0.018, 0.04, -1.3, 1.66, z, m.white)
          for (const z of [-11, -7, -3, 1]) {
            const jet = buildMilitaryModelRaw('fighter', m)
            jet.scale.setScalar(0.21)
            jet.position.set(-3.75, 1.8, z)
            jet.rotation.y = -0.22
            g.add(jet)
          }
          for (const z of [4, 8]) {
            const jet = buildMilitaryModelRaw('fighter', m)
            jet.scale.setScalar(0.22)
            jet.position.set(2.2, 1.8, z)
            g.add(jet)
          }
        } else {
          for (const z of [-8, -3, 3]) {
            const ring = p.ring(1.3, 0.035, -0.5, 1.64, z, m.white)
            ring.rotation.x = -Math.PI / 2
            box(0.08, 0.02, 1.3, -0.85, 1.66, z, m.white)
            box(0.08, 0.02, 1.3, -0.15, 1.66, z, m.white)
            box(0.7, 0.02, 0.08, -0.5, 1.66, z, m.white)
          }
          const heli = buildMilitaryModelRaw('helicopter', m)
          heli.scale.setScalar(0.35)
          heli.position.set(-0.5, 1.9, -7)
          g.add(heli)
        }
        const ix = carrier ? 3.3 : 2.45
        p.armor(
          [
            [ix - 0.8, -6],
            [ix + 0.9, -6],
            [ix + 0.9, 1],
            [ix - 0.8, 1],
          ],
          1.65,
          4.4,
          m.naval,
          0.95,
        )
        box(1.9, 0.58, 3.3, ix, 4.6, -1.2, m.naval)
        for (const side of [-1, 1])
          for (let z = -2.55; z < 0.2; z += 0.46)
            box(0.025, 0.25, 0.33, ix + side * 0.96, 4.67, z, m.glass)
        box(1.35, 0.25, 0.03, ix, 4.67, 0.47, m.glass)
        p.rod([ix, 4.8, -2], [ix, 7.1, -2], 0.13, m.naval, 0.06)
        box(2.6, 0.12, 0.13, ix, 6.7, -2, m.naval)
        box(1.1, 0.9, 0.08, ix, 6.1, -1.9, m.dark)
        p.ellipsoid(ix, 5, -4.6, 0.55, 0.6, 0.55, m.white)
      } else if (kind === 'supplyShip') {
        p.armor(
          [
            [-1.7, -8],
            [1.7, -8],
            [1.7, -4],
            [-1.7, -4],
          ],
          1.2,
          4,
          m.naval,
          0.88,
        )
        box(3.3, 0.32, 0.05, 0, 3.5, -4.05, m.glass)
        for (const z of [-2.5, 1, 4.5]) {
          for (const x of [-0.9, 0.9]) p.cylinder(0.75, 1.3, x, 1.85, z, m.naval)
          p.rod([0, 1.4, z], [0, 4.3, z], 0.12, m.naval)
          p.rod([-2.8, 4.2, z], [2.8, 4.2, z], 0.1, m.metal)
          for (const x of [-2.5, 2.5]) p.rod([0, 3, z], [x, 4.2, z], 0.04, m.dark)
        }
        for (const z of [-2, 1.5, 5])
          for (const x of [-1.65, 1.65]) p.rod([x, 1.5, z - 1.2], [x, 1.5, z + 1.2], 0.08, m.metal)
      } else {
        const bridge = patrol ? 0.7 : 1.5
        p.armor(
          [
            [-width * 0.75, -3.2],
            [width * 0.75, -3.2],
            [width * 0.75, 3],
            [-width * 0.75, 3],
          ],
          1.2,
          2.4,
          m.naval,
          0.72,
        )
        p.armor(
          [
            [-bridge, -0.8],
            [bridge, -0.8],
            [bridge, 1.9],
            [-bridge, 1.9],
          ],
          2.3,
          3.5,
          m.naval,
          0.73,
        )
        box(bridge * 1.45, 0.27, 0.035, 0, 3.12, 1.62, m.glass)
        for (const x of [-1, 1])
          for (const z of [0, 0.6, 1.2]) box(0.035, 0.25, 0.36, x * bridge * 0.78, 3.1, z, m.glass)
        p.armor(
          [
            [-0.6, -3.4],
            [0.6, -3.4],
            [0.65, -1.8],
            [-0.65, -1.8],
          ],
          2.3,
          3.4,
          m.naval,
          0.72,
        )
        box(0.8, 0.08, 1, 0, 3.45, -2.6, m.dark)
        p.rod([0, 3.3, 0], [0, 6, 0], patrol ? 0.06 : 0.13, m.naval, 0.04)
        box(2.2, 0.12, 0.16, 0, 5.2, 0, m.naval)
        const radar = new T.Group()
        radar.position.set(0, 5.8, 0)
        radar.userData.spin = 0.55
        new ModelParts(radar).box(1.8, 0.45, 0.1, 0, 0, 0, m.dark)
        g.add(radar)
        for (const x of [-0.65, 0.65]) p.ellipsoid(x, 3.7, -1, 0.3, 0.35, 0.3, m.white)
        const gunZ = halfLength * 0.57
        p.cylinder(patrol ? 0.4 : 0.7, 0.16, 0, 1.35, gunZ, m.dark)
        p.armor(
          [
            [-0.65, gunZ - 0.65],
            [0.65, gunZ - 0.65],
            [0.6, gunZ + 0.7],
            [-0.6, gunZ + 0.7],
          ],
          1.4,
          2.1,
          m.naval,
          0.6,
        )
        p.rod([0, 1.85, gunZ + 0.5], [0, 1.96, gunZ + (patrol ? 1.6 : 2.5)], 0.08, m.metal)
        if (!patrol) {
          for (const z of [3.5, 4.2, 4.9])
            for (const x of [-0.65, 0, 0.65]) box(0.48, 0.05, 0.48, x, 1.24, z, m.dark)
          const ring = p.ring(1.15, 0.03, 0, 1.22, -halfLength * 0.72, m.white)
          ring.rotation.x = -Math.PI / 2
          for (const x of [-0.3, 0.3]) box(0.07, 0.02, 1, x, 1.25, -halfLength * 0.72, m.white)
          box(0.6, 0.02, 0.07, 0, 1.25, -halfLength * 0.72, m.white)
        }
      }
      for (const side of [-1, 1]) {
        const railingX = side * (carrier ? 4.8 : landing ? 3.45 : width * 0.9)
        const floor = carrier || landing ? 1.65 : 1.25
        for (let z = -halfLength * 0.85; z < halfLength * 0.45; z += 1.2)
          p.rod([railingX, floor, z], [railingX, floor + 0.38, z], 0.017, m.metal)
        p.rod(
          [railingX, floor + 0.35, -halfLength * 0.85],
          [railingX, floor + 0.35, halfLength * 0.45],
          0.018,
          m.metal,
        )
        for (const z of [-halfLength * 0.45, -halfLength * 0.25]) {
          const life = p.cylinder(0.18, 0.6, railingX, floor - 0.25, z, m.white)
          life.rotation.x = Math.PI / 2
        }
      }
    }
    const wake = p.add(
      new T.PlaneGeometry(kind === 'carrier' ? 10 : 5, 12),
      new T.MeshBasicMaterial({
        color: '#c1e6db',
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: T.DoubleSide,
      }),
      0,
      -0.14,
      kind === 'carrier' ? -21 : -13,
    )
    wake.rotation.x = -Math.PI / 2
    wake.name = 'wake'
  } else if (kind === 'helicopter') {
    p.add(
      loftGeometry(
        [
          [-3.3, 0.12, 0.25, 1],
          [-2.2, 0.65, 0.73, 1.1],
          [-0.5, 0.85, 1.05, 1.1],
          [1.2, 0.67, 0.85, 0.9],
          [2.7, 0.36, 0.46, 0.52],
          [3.1, 0.05, 0.12, 0.4],
        ],
        24,
      ),
      m.paint,
    )
    for (const z of [0.1, 1.35]) {
      p.ellipsoid(0, 1.7 - z * 0.25, z, 0.57, 0.55, 0.73, m.glass)
      for (const x of [-0.48, 0.48])
        p.rod([x, 1.42, z + 0.55], [x * 0.7, 2.1 - z * 0.3, z], 0.035, m.dark)
    }
    for (const x of [-0.85, 0.85]) {
      p.add(
        loftGeometry(
          [
            [-1.9, 0.3, 0.32, 1.85],
            [-1.5, 0.38, 0.4, 1.85],
            [0.1, 0.36, 0.35, 1.85],
            [0.4, 0.25, 0.25, 1.85],
          ],
          16,
        ),
        m.paint,
        x,
        0,
        0,
      )
      p.ellipsoid(x, 1.85, 0.42, 0.26, 0.27, 0.025, m.dark)
      const exhaust = p.cylinder(0.24, 0.2, x, 1.85, -1.9, m.dark)
      exhaust.rotation.x = Math.PI / 2
    }
    p.add(
      loftGeometry(
        [
          [-7.2, 0.09, 0.22, 1.4],
          [-5.2, 0.18, 0.27, 1.2],
          [-2.5, 0.4, 0.45, 1.05],
        ],
        16,
      ),
      m.paint,
    )
    const fin = p.plate(
      [
        [0, -7.2],
        [1.8, -6.5],
        [1.4, -5.7],
        [0, -5.8],
      ],
      0.1,
      0,
      m.paint,
    )
    fin.rotation.z = Math.PI / 2
    fin.position.y = 1.3
    p.plate(
      [
        [-1.5, -5.4],
        [1.5, -5.4],
        [1.1, -6.1],
        [-1.1, -6.1],
      ],
      0.1,
      1.3,
      m.paint,
    )
    p.plate(
      [
        [-3, 0.3],
        [-0.7, 0.8],
        [0.7, 0.8],
        [3, 0.3],
        [2.9, -0.8],
        [-2.9, -0.8],
      ],
      0.12,
      0.8,
      m.paint,
    )
    for (const side of [-1, 1]) {
      p.rod([side * 0.85, 0.65, -0.8], [side * 1.2, -0.05, -1], 0.07, m.metal)
      wheel(side * 1.2, 0, -1, 0.31)
      for (const x of [1.65, 2.45])
        p.rod([side * x, 0.45, -0.9], [side * x, 0.45, 0.9], 0.16, m.dark)
    }
    p.rod([0, 0.3, 2], [0, -0.1, 2.1], 0.06, m.metal)
    wheel(0, -0.05, 2.1, 0.24)
    p.ellipsoid(0, 0.3, 2.7, 0.32, 0.3, 0.35, m.dark)
    p.rod([0, 2, -0.6], [0, 2.9, -0.6], 0.13, m.metal)
    const rotor = new T.Group()
    rotor.position.set(0, 2.85, -0.6)
    rotor.userData.spin = 16
    const q = new ModelParts(rotor)
    q.cylinder(0.3, 0.18, 0, 0, 0, m.dark)
    for (let i = 0; i < 5; i++) {
      const blade = q.plate(
        [
          [0.2, -0.1],
          [5.6, -0.22],
          [5.8, 0.07],
          [0.6, 0.22],
        ],
        0.045,
        0,
        m.dark,
      )
      blade.rotation.y = (i * Math.PI * 2) / 5
    }
    g.add(rotor)
    const tail = p.ring(0.58, 0.075, 0.2, 1.6, -6.5, m.dark)
    tail.rotation.y = Math.PI / 2
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      p.rod(
        [0.25, 1.6, -6.5],
        [0.25, 1.6 + Math.cos(a) * 0.53, -6.5 + Math.sin(a) * 0.53],
        0.045,
        m.metal,
      )
    }
  } else {
    const fighter = kind === 'fighter',
      bomber = kind === 'bomber',
      drone = kind === 'drone',
      awacs = kind === 'awacs'
    const air = bomber ? m.deck : m.air
    if (bomber) {
      p.plate(
        [
          [0, 6.2],
          [11, -3.9],
          [6, -3.2],
          [4.2, -4.9],
          [2.2, -3.7],
          [0, -4.8],
          [-2.2, -3.7],
          [-4.2, -4.9],
          [-6, -3.2],
          [-11, -3.9],
        ],
        0.2,
        0,
        air,
      )
      p.add(
        loftGeometry(
          [
            [-4.7, 0.1, 0.06, 0.1],
            [-2, 1.5, 0.45, 0.2],
            [1.8, 1, 0.5, 0.18],
            [5.8, 0.01, 0.02, 0.1],
          ],
          24,
        ),
        air,
      )
      p.ellipsoid(0, 0.53, 2.2, 0.6, 0.15, 0.75, m.glass)
      for (const side of [-1, 1]) {
        box(0.7, 0.08, 1.2, side * 1.7, 0.31, -0.1, m.dark)
        box(1.05, 0.08, 0.35, side * 2, 0.18, -3.2, m.dark)
        p.rod([side * 2, 0.15, 1.6], [side * 8, 0.15, -2.8], 0.016, m.metal)
      }
    } else if (fighter) {
      p.add(
        loftGeometry(
          [
            [-5.7, 0.9, 0.42, 0],
            [-3.4, 1.1, 0.5, 0],
            [-0.4, 0.83, 0.56, 0.05],
            [2, 0.6, 0.52, 0.1],
            [4.5, 0.27, 0.28, 0.08],
            [6.4, 0.015, 0.015, 0],
          ],
          24,
        ),
        air,
      )
      p.plate(
        [
          [-0.9, 2.1],
          [-1.5, 0.7],
          [-5.8, -2.8],
          [-5.3, -4.2],
          [-1.1, -2.8],
          [1.1, -2.8],
          [5.3, -4.2],
          [5.8, -2.8],
          [1.5, 0.7],
          [0.9, 2.1],
        ],
        0.13,
        -0.1,
        air,
      )
      p.plate(
        [
          [-0.55, 2.4],
          [-2.5, 1],
          [-2.2, 0.3],
          [-0.5, 1.1],
          [0.5, 1.1],
          [2.2, 0.3],
          [2.5, 1],
          [0.55, 2.4],
        ],
        0.09,
        0.2,
        air,
      )
      p.ellipsoid(0, 0.62, 2.1, 0.48, 0.43, 1.32, m.glass)
      for (const z of [1.35, 2.6]) p.rod([-0.38, 0.68, z], [0.38, 0.68, z], 0.03, m.dark)
      for (const side of [-1, 1]) {
        p.add(
          loftGeometry(
            [
              [-5.9, 0.35, 0.35, -0.03],
              [-4, 0.5, 0.48, -0.03],
              [-0.1, 0.48, 0.39, -0.1],
              [1, 0.36, 0.25, -0.05],
            ],
            20,
          ),
          air,
          side * 0.63,
          0,
          0,
        )
        const exhaust = p.ring(0.32, 0.08, side * 0.63, 0, -5.92, m.metal)
        exhaust.rotation.x = 0
        const cap = p.add(new T.CircleGeometry(0.3, 20), m.dark, side * 0.63, 0, -5.95)
        cap.rotation.y = Math.PI
        const tail = p.plate(
          [
            [0, -4.8],
            [2.3, -3.5],
            [2.1, -1.9],
            [0, -2.9],
          ],
          0.1,
          0,
          air,
        )
        tail.rotation.z = Math.PI / 2 + side * 0.28
        tail.position.set(side * 0.85, 0.3, 0)
        p.rod([side * 1.4, 0.07, -0.7], [side * 4.7, 0.07, -3.1], 0.012, m.dark)
        marking(side * 3.1, 0.08, -2.5)
      }
    } else if (drone) {
      p.add(
        loftGeometry(
          [
            [-4.7, 0.1, 0.14, 0],
            [-2.5, 0.35, 0.35, 0.1],
            [1.5, 0.5, 0.46, 0.1],
            [2.8, 0.32, 0.33, 0.05],
            [3.6, 0.02, 0.04, 0],
          ],
          24,
        ),
        air,
      )
      p.plate(
        [
          [-0.4, 0.8],
          [-8, 0.1],
          [-8, -0.6],
          [-0.5, -0.7],
          [0.5, -0.7],
          [8, -0.6],
          [8, 0.1],
          [0.4, 0.8],
        ],
        0.09,
        0.2,
        air,
      )
      for (const side of [-1, 1]) {
        const fin = p.plate(
          [
            [0, -4.6],
            [1.8, -4.1],
            [1.6, -2.8],
            [0, -3.3],
          ],
          0.07,
          0,
          air,
        )
        fin.rotation.z = Math.PI / 2 + side * 0.8
        fin.position.x = side * 0.16
      }
      p.ellipsoid(0, -0.42, 1.6, 0.32, 0.28, 0.33, m.dark)
      p.ellipsoid(0, -0.48, 1.85, 0.14, 0.13, 0.07, m.glass)
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3
        p.rod([0, 0, -4.7], [Math.cos(a) * 1.15, Math.sin(a) * 1.15, -4.7], 0.05, m.dark)
      }
    } else {
      p.add(
        loftGeometry(
          [
            [-6.7, 0.15, 0.2, 0.3],
            [-4.5, 0.85, 0.85, 0.25],
            [-2, 1.1, 1.12, 0.2],
            [3.6, 1.05, 1.02, 0.2],
            [5.1, 0.75, 0.75, 0.1],
            [6, 0.05, 0.1, -0.05],
          ],
          28,
        ),
        air,
      )
      p.plate(
        [
          [-0.8, 1.4],
          [-8.2, -1.5],
          [-8.1, -2.6],
          [-0.7, -1.1],
          [0.7, -1.1],
          [8.1, -2.6],
          [8.2, -1.5],
          [0.8, 1.4],
        ],
        0.18,
        0.4,
        air,
      )
      p.plate(
        [
          [-0.4, -4],
          [-3.5, -5.5],
          [-3.3, -6.3],
          [3.3, -6.3],
          [3.5, -5.5],
          [0.4, -4],
        ],
        0.12,
        2.4,
        air,
      )
      const tail = p.plate(
        [
          [0, -6.6],
          [2.5, -6.1],
          [2.3, -4.2],
          [0, -3.8],
        ],
        0.15,
        0,
        air,
      )
      tail.rotation.z = Math.PI / 2
      for (const x of [-5.4, -2.8, 2.8, 5.4]) {
        p.rod([x, 0.2, -0.6], [x, -0.5, -0.6], 0.13, m.metal)
        p.add(
          loftGeometry(
            [
              [-2.1, 0.25, 0.25, -0.6],
              [-1.1, 0.47, 0.47, -0.6],
              [0.5, 0.46, 0.46, -0.6],
              [0.75, 0.41, 0.41, -0.6],
            ],
            20,
          ),
          air,
          x,
          0,
          0,
        )
        p.add(new T.CircleGeometry(0.35, 20), m.dark, x, -0.6, 0.76)
        p.ellipsoid(x, -0.6, 0.8, 0.1, 0.1, 0.12, m.metal)
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++)
          box(0.04, 0.23, 0.29, side * 0.82, 0.73, 3.3 + i * 0.34, m.glass)
        for (let z = -2.4; z < 2.5; z += 0.8)
          p.ellipsoid(side * 1.06, 0.52, z, 0.015, 0.1, 0.09, m.glass)
      }
      if (awacs) {
        p.rod([-0.7, 1, -0.9], [-0.7, 2.2, -0.9], 0.11, m.air)
        p.rod([0.7, 1, -0.9], [0.7, 2.2, -0.9], 0.11, m.air)
        const disk = p.ellipsoid(0, 2.3, -0.9, 2.4, 0.27, 2.4, m.white)
        disk.userData.spin = 0.35
        box(4.5, 0.03, 0.5, 0, 2.56, -0.9, m.dark)
      }
    }
  }
  mergeModelParts(g, m.paint, palette)
  return g
}

export function buildMilitaryModel(kind: ModelKind, materials: ReturnType<typeof modelMaterials>) {
  const root = buildMilitaryModelRaw(kind, materials)
  root.updateMatrixWorld(true)
  const bounds = new T.Box3(),
    partBounds = new T.Box3()
  root.traverse((part) => {
    // 尾流属于视觉效果，不参与船体尺寸标定。
    if (!(part instanceof T.Mesh) || part.name === 'wake') return
    part.geometry.computeBoundingBox()
    bounds.union(partBounds.copy(part.geometry.boundingBox!).applyMatrix4(part.matrixWorld))
  })
  const size = bounds.getSize(new T.Vector3())
  root.scale.setScalar(modelExtent(kind) / size[modelSizeMeters[kind].axis])
  root.userData.dimensionMeters = modelSizeMeters[kind].size
  return root
}
