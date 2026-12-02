import * as T from 'three'
import { catalog, type Formation } from '../domain/battleBoard'
export const teamColor = { blue: '#67d8ed', red: '#ff897a' }
export function buildFormation(unit: Formation) {
  const group = new T.Group()
  const paint = new T.MeshStandardMaterial({
      color: unit.team === 'blue' ? '#496a73' : '#895c4c',
      roughness: 0.72,
      metalness: 0.23,
    }),
    steel = new T.MeshStandardMaterial({ color: '#293840', roughness: 0.65 }),
    light = new T.MeshStandardMaterial({ color: '#b5b7a3', roughness: 0.65 }),
    glass = new T.MeshStandardMaterial({ color: '#698e9d', metalness: 0.7, roughness: 0.2 }),
    stripe = new T.MeshBasicMaterial({ color: teamColor[unit.team] })
  function part(
    parent: T.Group,
    geo: T.BufferGeometry,
    material: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const body = new T.Mesh(geo, material)
    body.position.set(x, y, z)
    body.castShadow = true
    body.receiveShadow = true
    parent.add(body)
    return body
  }
  function box(
    parent: T.Group,
    w: number,
    h: number,
    l: number,
    x: number,
    y: number,
    z: number,
    m: T.Material,
  ) {
    return part(parent, new T.BoxGeometry(w, h, l), m, x, y, z)
  }
  const shipShape = new T.Shape()
  shipShape.moveTo(-1.6, -4.5)
  shipShape.lineTo(1.6, -4.5)
  shipShape.lineTo(2.1, 1.5)
  shipShape.quadraticCurveTo(1.6, 4, 0, 6)
  shipShape.quadraticCurveTo(-1.6, 4, -2.1, 1.5)
  shipShape.closePath()
  for (let i = 0; i < catalog[unit.kind].count; i++) {
    const model = new T.Group()
    group.add(model)
    const offset =
      unit.kind === 'fleet' ? 10 : unit.kind === 'wing' ? 8 : unit.kind === 'walkers' ? 2.5 : 5
    model.position.set(
      i === 0 ? 0 : (i % 2 === 0 ? 1 : -1) * offset,
      0,
      i === 0 ? 0 : -Math.ceil(i / 2) * offset * 1.35,
    )
    if (unit.kind === 'fleet') {
      const hull = new T.ExtrudeGeometry(shipShape, { depth: 1.4, bevelEnabled: false })
      hull.rotateX(Math.PI / 2)
      part(model, hull, paint, 0, 1, 0)
      box(model, 2.5, 1.2, 3.2, 0, 1.6, -0.2, light)
      box(model, 1.9, 0.77, 1.65, 0, 2.47, 0.1, glass)
      box(model, 0.18, 2.5, 0.18, 0, 3.6, -0.6, steel)
      box(model, 2.7, 0.17, 0.19, 0, 4.45, -0.6, stripe)
      const wake = new T.BufferGeometry()
      wake.setAttribute(
        'position',
        new T.Float32BufferAttribute(
          [-1.25, 0, -3, -4.2, 0, -13, -2.9, 0, -11, 1.25, 0, -3, 2.9, 0, -11, 4.2, 0, -13],
          3,
        ),
      )
      const foam = new T.Mesh(
        wake,
        new T.MeshBasicMaterial({
          color: '#c1e6db',
          transparent: true,
          opacity: 0.39,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      )
      foam.name = 'wake'
      foam.position.y = -0.12
      model.add(foam)
    } else if (unit.kind === 'wing') {
      const wing = new T.BufferGeometry()
      wing.setAttribute(
        'position',
        new T.Float32BufferAttribute(
          [
            0, 0, 5, -1, 0, 0.4, -5.4, 0, -2, -5.4, 0, -2, 0, 0, -0.8, 0, 0, 5, 0, 0, 5, 5.4, 0, -2,
            1, 0, 0.4, 5.4, 0, -2, 0, 0, 5, 0, 0, -0.8,
          ],
          3,
        ),
      )
      wing.computeVertexNormals()
      const wingMaterial = paint.clone()
      wingMaterial.side = T.DoubleSide
      part(model, wing, wingMaterial, 0, 0.15, 0)
      const fuselage = part(model, new T.SphereGeometry(1, 12, 8), paint, 0, 0.2, 0)
      fuselage.scale.set(0.68, 0.62, 4.4)
      const cockpit = part(model, new T.SphereGeometry(0.8, 12, 8), glass, 0, 0.68, 1)
      cockpit.scale.set(0.55, 0.46, 1.7)
      box(model, 0.2, 1.35, 1.5, 0, 0.85, -3, light)
      box(model, 2.9, 0.14, 0.55, 0, 0.26, -3.2, stripe)
    } else if (unit.kind === 'walkers') {
      const body = part(model, new T.CapsuleGeometry(0.58, 1.2, 2, 8), paint, 0, 1.8, 0)
      body.rotation.x = 0.1
      part(model, new T.SphereGeometry(0.53, 10, 8), light, 0, 3.16, 0.1)
      box(model, 0.8, 0.22, 0.35, 0, 3.13, 0.49, glass)
      for (const side of [-1, 1]) {
        box(model, 0.4, 1.25, 0.48, side * 0.43, 0.76, side * 0.15, steel).userData.swing = side
        box(model, 0.33, 0.88, 0.43, side * 0.72, 1.95, 0.08, paint).userData.swing = -side
      }
      box(model, 0.9, 0.14, 0.16, 0, 2.1, 0.57, stripe)
    } else {
      box(model, 3.4, 1.15, 5.5, 0, 1.15, 0, paint)
      box(model, 2.8, 1.2, 2.5, 0, 2.22, 0.45, paint)
      box(model, 2.45, 0.52, 0.12, 0, 2.32, 1.75, glass)
      box(model, 1.8, 0.55, 1.14, 0, 1.9, -1.65, light)
      box(model, 2.5, 0.16, 0.2, 0, 1.56, 2.78, stripe)
      for (const side of [-1, 1])
        for (const z of [-1.8, 0, 1.8]) {
          const wheel = part(
            model,
            new T.CylinderGeometry(0.7, 0.7, 0.38, 10),
            steel,
            side * 1.7,
            0.73,
            z,
          )
          wheel.rotation.z = Math.PI / 2
        }
    }
  }
  group.traverse((obj) => (obj.userData.formationId = unit.id))
  return group
}

// One draw call for the whole formation when individual model parts are too small to see.
export function buildDistantFormation(unit: Formation, members: T.Object3D[]) {
  const outline =
    unit.kind === 'wing'
      ? new T.ConeGeometry(3.4, 9, 3).rotateX(Math.PI / 2)
      : unit.kind === 'fleet'
        ? new T.SphereGeometry(1, 5, 3).scale(2, 1, 5)
        : unit.kind === 'walkers'
          ? new T.CapsuleGeometry(0.65, 1.5, 1, 4)
          : new T.BoxGeometry(3.2, 2, 5)
  const color = unit.team === 'blue' ? '#75a4ae' : '#bd8773'
  const mesh = new T.InstancedMesh(outline, new T.MeshLambertMaterial({ color }), members.length)
  const pose = new T.Object3D()
  members.forEach((member, i) => {
    pose.position.copy(member.position)
    pose.position.y = 1
    pose.updateMatrix()
    mesh.setMatrixAt(i, pose.matrix)
  })
  mesh.visible = false
  mesh.userData.formationId = unit.id
  return mesh
}
