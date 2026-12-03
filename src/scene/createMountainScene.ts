import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { configureMapControls } from './mapControls'
import { riverX, routePoint, sampleUnit, terrainHeight, units, type Team } from '../domain/scenario'

export interface MountainState {
  time: number
  selectedId: string
  routes: boolean
  labels: boolean
  terrain: boolean
  blue: boolean
  red: boolean
}
export type CameraMode = 'overview' | 'top' | 'follow'
const colors: Record<Team, string> = { blue: '#5ed4ff', red: '#ff7c6b' }

export function createMountainScene(
  container: HTMLElement,
  onSelect: (id: string) => void,
  onCameraMode: (mode: CameraMode) => void,
) {
  let dirty = true
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#758a91')
  scene.fog = new THREE.FogExp2('#758a91', 0.0025)
  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 1300)
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.25
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.setAttribute('role', 'img')
  renderer.domElement.setAttribute(
    'aria-label',
    '山地三维演示：左键拖动地图、滚轮调整视高、右键转视角、点击对象；也可通过对象目录选择',
  )
  container.appendChild(renderer.domElement)
  const orbit = new OrbitControls(camera, renderer.domElement)
  configureMapControls(orbit)
  orbit.enableDamping = true
  orbit.dampingFactor = 0.09
  orbit.minDistance = 18
  orbit.maxDistance = 500
  orbit.maxPolarAngle = Math.PI * 0.46
  orbit.minPolarAngle = 0.08
  orbit.enablePan = true
  orbit.maxTargetRadius = 180
  scene.add(new THREE.HemisphereLight('#c6e3f2', '#383c25', 2.6))
  const sun = new THREE.DirectionalLight('#ffefd5', 3.3)
  sun.position.set(-100, 180, 90)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -160,
    right: 160,
    top: 160,
    bottom: -160,
    near: 1,
    far: 500,
  })
  sun.shadow.normalBias = 0.35
  scene.add(sun)

  const world = new THREE.Group()
  scene.add(world)
  const groundGeometry = new THREE.PlaneGeometry(600, 520, 240, 208)
  groundGeometry.rotateX(-Math.PI / 2)
  const vertices = groundGeometry.attributes.position!
  const vertexColors: number[] = []
  const green = new THREE.Color('#45583c'),
    rock = new THREE.Color('#747773'),
    sand = new THREE.Color('#85816a')
  const vertexColor = new THREE.Color()
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      z = vertices.getZ(i),
      y = terrainHeight(x, z)
    vertices.setY(i, y)
    const slope =
      Math.hypot(
        terrainHeight(x + 1, z) - terrainHeight(x - 1, z),
        terrainHeight(x, z + 1) - terrainHeight(x, z - 1),
      ) / 2
    vertexColor
      .copy(green)
      .lerp(rock, Math.min(1, Math.max(0, (slope - 0.35) * 1.7 + (y - 40) * 0.015)))
    if (Math.abs(x - riverX(z)) < 7) vertexColor.lerp(sand, 0.65)
    const grain = Math.sin(x * 2.31 + z * 0.72) * Math.cos(z * 1.7) * 0.045
    vertexColor.multiplyScalar(0.9 + grain + Math.sin(x * 0.34) * Math.sin(z * 0.28) * 0.1)
    vertexColors.push(vertexColor.r, vertexColor.g, vertexColor.b)
  }
  groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(vertexColors, 3))
  groundGeometry.computeVertexNormals()
  const ground = new THREE.Mesh(
    groundGeometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  )
  ground.receiveShadow = true
  world.add(ground)

  // Ribbons sample the same heightfield as the moving objects.
  function ribbon(points: [number, number][], width: number, color: string, water = false) {
    const positions: number[] = [],
      indices: number[] = []
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!,
        a = points[Math.max(0, i - 1)]!,
        b = points[Math.min(points.length - 1, i + 1)]!
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const nx = -(b[1] - a[1]) / length,
        nz = (b[0] - a[0]) / length
      for (const side of [-1, 1]) {
        const x = p[0] + (nx * width * side) / 2,
          z = p[1] + (nz * width * side) / 2
        positions.push(x, water ? 2.5 : terrainHeight(x, z) + 0.22, z)
      }
      if (i < points.length - 1) {
        const j = i * 2
        indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color,
        roughness: water ? 0.22 : 0.95,
        metalness: water ? 0.28 : 0,
        side: THREE.DoubleSide,
      }),
    )
    mesh.receiveShadow = true
    world.add(mesh)
  }
  ribbon(
    Array.from({ length: 260 }, (_, i) => {
      const z = -259 + i * 2
      return [riverX(z), z]
    }),
    7,
    '#467f8b',
    true,
  )
  const roads = units.filter((unit) => unit.kind !== 'drone')
  for (const unit of roads)
    ribbon(
      Array.from({ length: 180 }, (_, i) => routePoint(unit.route, i / 179)),
      3.4,
      '#8e8269',
    )

  let seed = 76543
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  const treePoints: [number, number, number, number][] = []
  for (let i = 0; i < 7000 && treePoints.length < 2000; i++) {
    const x = (random() - 0.5) * 460,
      z = (random() - 0.5) * 400,
      y = terrainHeight(x, z)
    const slope =
      Math.abs(terrainHeight(x + 2, z) - terrainHeight(x - 2, z)) +
      Math.abs(terrainHeight(x, z + 2) - terrainHeight(x, z - 2))
    if (y > 51 || slope > 7 || Math.abs(x - riverX(z)) < 9 || Math.sin(x * 0.05 + z * 0.03) > 0.8)
      continue
    if (roads.some((unit) => unit.route.some((p) => Math.hypot(x - p[0], z - p[1]) < 10))) continue
    treePoints.push([x, y, z, 2 + random() * 3])
  }
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.38, 1, 5),
    new THREE.MeshStandardMaterial({ color: '#554f37' }),
    treePoints.length,
  )
  const crowns = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 7),
    new THREE.MeshStandardMaterial({ color: '#2c483b', roughness: 1 }),
    treePoints.length,
  )
  const dummy = new THREE.Object3D()
  treePoints.forEach(([x, y, z, h], i) => {
    dummy.position.set(x, y + h * 0.35, z)
    dummy.scale.set(1, h * 0.7, 1)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
    dummy.position.set(x, y + h, z)
    dummy.scale.set(h * 0.48, h * 1.5, h * 0.48)
    dummy.updateMatrix()
    crowns.setMatrixAt(i, dummy.matrix)
    crowns.setColorAt(
      i,
      new THREE.Color().setHSL(
        0.26 + random() * 0.08,
        0.16 + random() * 0.12,
        0.15 + random() * 0.14,
      ),
    )
  })
  world.add(trunks, crowns)
  const stone = new THREE.MeshStandardMaterial({ color: '#78827b', roughness: 0.9 })
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), stone, 220)
  for (let i = 0; i < 220; i++) {
    const x = (random() - 0.5) * 360,
      z = (random() - 0.5) * 300,
      s = 0.5 + random() * 2
    dummy.position.set(x, terrainHeight(x, z) + s * 0.2, z)
    dummy.rotation.set(random(), random() * 6, random())
    dummy.scale.set(s * 1.5, s, s)
    dummy.updateMatrix()
    rocks.setMatrixAt(i, dummy.matrix)
  }
  world.add(rocks)

  function box(
    parent: THREE.Object3D,
    size: [number, number, number],
    position: [number, number, number],
    material: THREE.Material,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const buildingMat = new THREE.MeshStandardMaterial({ color: '#b1b0a0', roughness: 0.8 })
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#455e66',
    metalness: 0.25,
    roughness: 0.7,
  })
  for (const [cx, cz] of [
    [-66, 76],
    [76, -90],
  ]) {
    for (let i = 0; i < 3; i++) {
      const x = cx! - 10 + i * 10,
        z = cz! + 7,
        y = terrainHeight(x, z)
      box(world, [7, 4, 10], [x, y + 2, z], buildingMat)
      box(world, [7.6, 0.6, 10.6], [x, y + 4.2, z], roofMat)
    }
  }

  const routeGroup = new THREE.Group(),
    actors = new THREE.Group()
  scene.add(routeGroup, actors)
  const map = new Map<
    string,
    {
      root: THREE.Group
      ring: THREE.Mesh
      label: HTMLButtonElement
      path: THREE.Line
      trail: THREE.Line
      pulse: THREE.Mesh
      rotors: THREE.Object3D[]
    }
  >()
  const pickable: THREE.Object3D[] = []
  const rubber = new THREE.MeshStandardMaterial({ color: '#19292c', roughness: 0.85 })
  const glass = new THREE.MeshStandardMaterial({ color: '#8cbfc9', metalness: 0.6, roughness: 0.2 })
  const labelLayer = document.createElement('div')
  labelLayer.className = 'world-label-layer'
  container.appendChild(labelLayer)
  for (const unit of units) {
    const root = new THREE.Group()
    root.userData.unitId = unit.id
    actors.add(root)
    const body = new THREE.MeshStandardMaterial({
      color: unit.team === 'blue' ? '#547c87' : '#9b6555',
      roughness: 0.65,
      metalness: 0.25,
    })
    const signal = new THREE.MeshBasicMaterial({ color: colors[unit.team] })
    const rotors: THREE.Object3D[] = []
    if (unit.kind === 'drone') {
      box(root, [2.1, 0.7, 3], [0, 1, 0], body)
      box(root, [6, 0.2, 1], [0, 1.1, 0], body)
      box(root, [1.1, 0.15, 2], [0, 1, 2.2], body)
      for (const x of [-2.5, 2.5])
        for (const z of [-1.8, 1.8]) {
          box(root, [0.3, 0.3, 4], [x, 1, z / 2], body)
          const blade = box(root, [2.5, 0.05, 0.18], [x, 1.4, z], rubber)
          rotors.push(blade)
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8), signal)
          hub.position.set(x, 1.5, z)
          root.add(hub)
        }
    } else {
      box(root, [3.2, 1.15, 5.3], [0, 1, 0], body)
      box(root, [2.6, 1.2, 2.5], [0, 2, unit.kind === 'support' ? -1 : 0], body)
      box(root, [2.4, 0.7, 0.1], [0, 2.15, unit.kind === 'support' ? 0.3 : 1.3], glass)
      if (unit.kind === 'support') box(root, [2.8, 1.6, 2.1], [0, 2, 1.45], body)
      for (const x of [-1.7, 1.7])
        for (const z of [-1.65, 1.65]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.5, 12), rubber)
          wheel.rotation.z = Math.PI / 2
          wheel.position.set(x, 0.7, z)
          root.add(wheel)
        }
      box(root, [2.3, 0.12, 0.15], [0, 1.5, 2.7], signal)
      box(root, [0.08, 2, 0.08], [-1.1, 3.2, -1.7], rubber)
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.3, 4.5, 64),
      new THREE.MeshBasicMaterial({
        color: colors[unit.team],
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.35
    root.add(ring)
    root.traverse((obj) => {
      obj.userData.unitId = unit.id
      if (obj instanceof THREE.Mesh && obj !== ring) pickable.push(obj)
    })
    const points = Array.from({ length: 181 }, (_, i) => {
      const [x, z] = routePoint(unit.route, i / 180)
      return new THREE.Vector3(x, terrainHeight(x, z) + unit.altitude + 0.6, z)
    })
    const lineGeo = new THREE.BufferGeometry().setFromPoints(points)
    const path = new THREE.Line(
      lineGeo,
      new THREE.LineDashedMaterial({
        color: colors[unit.team],
        transparent: true,
        opacity: 0.7,
        toneMapped: false,
        dashSize: 2,
        gapSize: 1.5,
      }),
    )
    path.computeLineDistances()
    routeGroup.add(path)
    const trail = new THREE.Line(
      lineGeo.clone(),
      new THREE.LineBasicMaterial({ color: colors[unit.team], transparent: true, opacity: 0.95 }),
    )
    routeGroup.add(trail)
    const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 10), signal)
    routeGroup.add(pulse)
    const label = document.createElement('button')
    label.type = 'button'
    label.className = `world-label ${unit.team}`
    label.textContent = unit.id
    label.setAttribute('aria-label', `选择${unit.name}`)
    label.addEventListener('click', () => onSelect(unit.id))
    labelLayer.appendChild(label)
    map.set(unit.id, { root, ring, label, path, trail, pulse, rotors })
  }

  let state: MountainState = {
    time: 0,
    selectedId: 'B-01',
    routes: true,
    labels: true,
    terrain: true,
    blue: true,
    red: true,
  }
  let cameraMode: CameraMode = 'overview'
  let lastFollow: THREE.Vector3 | undefined
  const raycaster = new THREE.Raycaster(),
    pointer = new THREE.Vector2(),
    projected = new THREE.Vector3()
  let down: { x: number; y: number } | undefined
  function hit(event: PointerEvent) {
    const r = renderer.domElement.getBoundingClientRect()
    pointer.set(
      ((event.clientX - r.left) / r.width) * 2 - 1,
      (-(event.clientY - r.top) / r.height) * 2 + 1,
    )
    raycaster.setFromCamera(pointer, camera)
    return raycaster
      .intersectObjects(
        pickable.filter((obj) => obj.parent?.visible !== false),
        false,
      )
      .find((hit) => map.get(hit.object.userData.unitId)?.root.visible)?.object.userData.unitId as
      string | undefined
  }
  function pointerDown(e: PointerEvent) {
    down = e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined
  }
  function pointerMove(e: PointerEvent) {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 5) down = undefined
  }
  function pointerUp(e: PointerEvent) {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
      const id = hit(e)
      if (id) onSelect(id)
    }
    down = undefined
  }
  renderer.domElement.addEventListener('pointerdown', pointerDown)
  renderer.domElement.addEventListener('pointerup', pointerUp)
  renderer.domElement.addEventListener('pointermove', pointerMove)
  const stopFollow = () => {
    if (cameraMode === 'follow') {
      cameraMode = 'overview'
      lastFollow = undefined
      onCameraMode(cameraMode)
    }
  }
  orbit.addEventListener('start', stopFollow)
  function setCamera(mode: CameraMode) {
    dirty = true
    cameraMode = mode
    lastFollow = undefined
    if (mode === 'overview') {
      camera.position.set(130, 155, 195)
      orbit.target.set(0, 7, -10)
    }
    if (mode === 'top') {
      camera.position.set(0, 275, 1)
      orbit.target.set(0, 0, 0)
    }
    if (mode === 'follow') {
      const unit = units.find((unit) => unit.id === state.selectedId)!,
        p = sampleUnit(unit, state.time)
      camera.position.set(p.x + 20, p.y + 18, p.z + 28)
      orbit.target.set(p.x, p.y + 2, p.z)
      lastFollow = new THREE.Vector3(p.x, p.y + 2, p.z)
    }
    orbit.update()
    onCameraMode(mode)
  }
  setCamera('overview')
  let width = 1,
    height = 1
  function resize() {
    dirty = true
    const rect = container.getBoundingClientRect()
    width = rect.width
    height = rect.height
    if (!width || !height) return
    camera.aspect = width / height
    // Portrait overview keeps both starting groups inside the horizontal field of view.
    const horizontalFov = THREE.MathUtils.degToRad(54)
    const fitFov = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(horizontalFov / 2) / camera.aspect),
    )
    camera.fov = Math.max(46, Math.min(110, fitFov))
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()
  let frame = 0,
    disposed = false
  function animate() {
    if (disposed) return
    const cameraChanged = orbit.update()
    if (!dirty && !cameraChanged) {
      frame = requestAnimationFrame(animate)
      return
    }
    dirty = false
    world.visible = state.terrain
    for (const unit of units) {
      const actor = map.get(unit.id)!,
        p = sampleUnit(unit, state.time)
      actor.root.visible = state[unit.team]
      actor.root.position.set(p.x, p.y + 0.15, p.z)
      actor.root.rotation.y = p.heading
      actor.ring.visible = state.selectedId === unit.id
      for (const rotor of actor.rotors) rotor.rotation.y = state.time * 30
      actor.path.visible =
        actor.trail.visible =
        actor.pulse.visible =
          state.routes && state[unit.team]
      actor.trail.geometry.setDrawRange(0, Math.max(1, Math.floor(p.progress * 180) + 1))
      actor.pulse.position.set(p.x, p.y + 0.7, p.z)
      actor.label.classList.toggle('selected', state.selectedId === unit.id)
      if (cameraMode === 'follow' && state.selectedId === unit.id) {
        const next = new THREE.Vector3(p.x, p.y + 2, p.z)
        if (lastFollow) camera.position.add(next.clone().sub(lastFollow))
        orbit.target.copy(next)
        lastFollow = next
      }
    }
    orbit.update()
    camera.updateMatrixWorld()
    for (const unit of units) {
      const actor = map.get(unit.id)!,
        p = actor.root.position
      projected.set(p.x, p.y + 7, p.z).project(camera)
      const visible =
        state.labels &&
        actor.root.visible &&
        projected.z < 1 &&
        projected.z > -1 &&
        Math.abs(projected.x) < 1 &&
        Math.abs(projected.y) < 1
      actor.label.style.display = visible ? 'block' : 'none'
      if (visible)
        actor.label.style.transform = `translate(-50%,-100%) translate(${(projected.x * 0.5 + 0.5) * width}px,${(-projected.y * 0.5 + 0.5) * height}px)`
    }
    renderer.render(scene, camera)
    frame = requestAnimationFrame(animate)
  }
  frame = requestAnimationFrame(animate)
  return {
    update(next: MountainState) {
      dirty = true
      const changed = next.selectedId !== state.selectedId
      state = next
      if (changed && cameraMode === 'follow') setCamera('follow')
    },
    setCamera,
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      orbit.removeEventListener('start', stopFollow)
      orbit.dispose()
      renderer.domElement.removeEventListener('pointerdown', pointerDown)
      renderer.domElement.removeEventListener('pointerup', pointerUp)
      renderer.domElement.removeEventListener('pointermove', pointerMove)
      const geometries = new Set<THREE.BufferGeometry>(),
        materials = new Set<THREE.Material>()
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          geometries.add(obj.geometry)
          for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material])
            materials.add(mat)
        }
        if (obj instanceof THREE.InstancedMesh) obj.dispose()
      })
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      renderer.dispose()
      renderer.domElement.remove()
      labelLayer.remove()
    },
  }
}
