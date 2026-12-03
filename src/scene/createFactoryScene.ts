import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { configureMapControls } from './mapControls'
import { devices } from '../domain/devices'
import type { DeviceControl, Telemetry } from '../domain/types'

interface Machine {
  root: THREE.Group
  light: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>
  halo: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  animated: THREE.Object3D[]
}

export function createFactoryScene(container: HTMLElement, onSelect: (id: string) => void) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0c1c29')
  scene.fog = new THREE.Fog('#0c1c29', 35, 85)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120)
  camera.position.set(11, 13, 19)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.domElement.setAttribute(
    'aria-label',
    '三维产线：左键拖动、滚轮调整视高、右键转视角，点击设备查看详情；也可用左侧设备列表选择',
  )
  renderer.domElement.setAttribute('role', 'img')
  container.appendChild(renderer.domElement)

  const orbit = new OrbitControls(camera, renderer.domElement)
  configureMapControls(orbit)
  orbit.target.set(0, 0.4, 0)
  orbit.enableDamping = true
  orbit.minDistance = 8
  orbit.maxDistance = 45
  orbit.maxPolarAngle = Math.PI * 0.47
  orbit.minPolarAngle = 0.1
  orbit.maxTargetRadius = 25

  scene.add(new THREE.HemisphereLight('#ffffff', '#274652', 2.3))
  const sun = new THREE.DirectionalLight('#cce7ff', 3.5)
  sun.position.set(5, 15, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12 })
  sun.shadow.normalBias = 0.03
  scene.add(sun)

  const material = (color: string, metalness = 0.1) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness })
  const materials = {
    white: material('#f9fbfc'),
    steel: material('#a5b5bd', 0.65),
    dark: material('#334c55', 0.4),
    teal: material('#237c79', 0.25),
    orange: material('#db9a49', 0.25),
    floor: material('#172c39'),
    belt: material('#53676e'),
    glass: new THREE.MeshStandardMaterial({
      color: '#a8d3d7',
      transparent: true,
      opacity: 0.55,
      roughness: 0.18,
      metalness: 0.25,
    }),
  }
  function box(
    parent: THREE.Object3D,
    size: [number, number, number],
    position: [number, number, number],
    mat: THREE.Material,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  function cylinder(
    parent: THREE.Object3D,
    radius: number,
    height: number,
    position: [number, number, number],
    mat: THREE.Material,
  ) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 32), mat)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), materials.floor)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  floor.position.y = -0.08
  scene.add(floor)
  const grid = new THREE.GridHelper(30, 30, '#345260', '#233d4b')
  grid.position.y = -0.06
  scene.add(grid)
  // Painted production lanes and aisle markings give the floor its scale.
  box(scene, [15.5, 0.016, 0.035], [0, -0.04, -2.15], materials.teal)
  box(scene, [15.5, 0.016, 0.035], [0, -0.04, 2.15], materials.teal)
  for (let x = -7; x <= 7; x += 1.1)
    box(scene, [0.5, 0.015, 0.04], [x, -0.035, 3.1], materials.white)

  // Open-roof workshop: architectural context stays behind the interactive production line.
  const architecture = new THREE.Group()
  scene.add(architecture)
  const structure = material('#243b49', 0.45)
  const wall = material('#1a303e')
  const strip = new THREE.MeshBasicMaterial({ color: '#72c7db' })
  box(architecture, [27, 0.18, 16], [0, -0.2, -2.5], wall)
  box(architecture, [27, 4.4, 0.25], [0, 2.1, -10.5], wall)
  for (let x = -12; x <= 12; x += 4) {
    box(architecture, [0.26, 6, 0.26], [x, 2.9, -9.9], structure)
    box(architecture, [3.5, 1.25, 0.1], [x, 3, -10.3], materials.glass)
    box(architecture, [3.4, 0.035, 0.04], [x, 4.35, -10.3], strip)
    box(architecture, [0.16, 0.16, 12], [x, 5.8, -4], structure)
    box(architecture, [0.08, 0.035, 7], [x, 5.68, -4], strip)
  }
  box(architecture, [26, 0.25, 0.25], [0, 5.8, -9.9], structure)
  for (let x = -10; x <= 10; x += 4) {
    box(architecture, [2.7, 0.12, 1.1], [x, 0.15, -7], materials.dark)
    for (let level = 0; level < 3; level++) {
      box(architecture, [2.7, 0.06, 1.1], [x, level * 0.85 + 0.35, -7], materials.steel)
      for (let j = 0; j < 3; j++)
        box(
          architecture,
          [0.65, 0.55, 0.7],
          [x - 0.88 + j * 0.88, level * 0.85 + 0.65, -7],
          materials.orange,
        )
    }
    for (const side of [-1.32, 1.32])
      box(architecture, [0.07, 2.9, 0.07], [x + side, 1.5, -6.48], materials.teal)
  }
  for (const x of [-11, 11]) {
    box(architecture, [0.05, 0.015, 13], [x, -0.02, -2.5], strip)
    for (const z of [-3, 1]) {
      box(architecture, [1.5, 0.15, 1.5], [x, 0.08, z], materials.dark)
      box(architecture, [1.2, 0.8, 1.2], [x, 0.55, z], materials.steel)
    }
  }
  architecture.traverse((object) => {
    object.castShadow = false
  })

  function conveyor(x: number, width: number) {
    box(scene, [width, 0.16, 1.05], [x, 0.87, 0], materials.belt)
    box(scene, [width, 0.09, 0.08], [x, 0.99, -0.57], materials.steel)
    box(scene, [width, 0.09, 0.08], [x, 0.99, 0.57], materials.steel)
    for (const legX of [-width * 0.35, width * 0.35]) {
      for (const z of [-0.43, 0.43])
        box(scene, [0.09, 0.85, 0.09], [x + legX, 0.42, z], materials.steel)
    }
  }
  conveyor(-2.25, 1.6)
  conveyor(2.2, 1.6)

  const machines = new Map<string, Machine>()
  const pickable: THREE.Object3D[] = []
  for (const device of devices) {
    const root = new THREE.Group()
    root.position.set(...device.position)
    root.userData.deviceId = device.id
    scene.add(root)
    const animated: THREE.Object3D[] = []

    box(root, [3.3, 0.12, 3.3], [0, 0, 0], materials.white)
    if (device.kind === 'motor') {
      box(root, [2.65, 0.18, 1.2], [0, 0.93, 0], materials.belt)
      for (const x of [-1, 1])
        for (const z of [-0.45, 0.45]) box(root, [0.12, 0.86, 0.12], [x, 0.45, z], materials.steel)
      for (const z of [-0.66, 0.66]) box(root, [2.8, 0.15, 0.08], [0, 1.05, z], materials.teal)
      const motor = cylinder(root, 0.27, 0.65, [-0.85, 0.62, 0.85], materials.teal)
      motor.rotation.x = Math.PI / 2
      for (let index = 0; index < 3; index++) {
        const parcel = box(
          root,
          [0.42, 0.34, 0.42],
          [-0.85 + index * 0.85, 1.18, 0],
          materials.orange,
        )
        parcel.userData.parcelOffset = index / 3
        animated.push(parcel)
      }
    } else if (device.kind === 'cnc') {
      box(root, [2.8, 0.28, 2.6], [0, 0.2, 0], materials.dark)
      box(root, [2.7, 2.4, 2.4], [0, 1.48, -0.04], materials.white)
      box(root, [1.63, 1.53, 0.08], [-0.2, 1.65, 1.2], materials.dark)
      box(root, [1.42, 1.28, 0.09], [-0.2, 1.69, 1.25], materials.glass)
      box(root, [0.48, 0.75, 0.17], [1, 1.7, 1.3], materials.dark)
      box(root, [0.32, 0.35, 0.025], [1, 1.82, 1.4], materials.teal)
      box(root, [0.08, 0.48, 0.08], [0.45, 1.65, 1.36], materials.steel)
      box(root, [2.8, 0.15, 2.45], [0, 2.76, -0.04], materials.teal)
      const spindle = cylinder(root, 0.18, 0.65, [-0.2, 1.8, 1.05], materials.steel)
      animated.push(spindle)
    } else {
      cylinder(root, 0.65, 0.25, [0, 0.2, 0], materials.dark)
      const assembly = new THREE.Group()
      assembly.position.y = 0.38
      root.add(assembly)
      cylinder(assembly, 0.38, 0.6, [0, 0.3, 0], materials.teal)
      const shoulder = cylinder(assembly, 0.28, 0.5, [0, 0.8, 0], materials.dark)
      shoulder.rotation.x = Math.PI / 2
      const lower = box(assembly, [0.42, 1.25, 0.42], [0.32, 1.25, 0], materials.orange)
      lower.rotation.z = -0.48
      const elbow = cylinder(assembly, 0.26, 0.48, [0.6, 1.85, 0], materials.dark)
      elbow.rotation.x = Math.PI / 2
      const upper = box(assembly, [1.2, 0.32, 0.32], [1.08, 1.83, 0], materials.orange)
      upper.rotation.z = -0.12
      cylinder(assembly, 0.17, 0.32, [1.68, 1.65, 0], materials.dark)
      for (const z of [-0.17, 0.17])
        box(assembly, [0.12, 0.36, 0.08], [1.68, 1.37, z], materials.steel)
      animated.push(assembly)
      box(root, [0.7, 0.72, 0.7], [-1, 0.48, 0.9], materials.steel)
      box(root, [0.76, 0.1, 0.76], [-1, 0.89, 0.9], materials.dark)
    }
    const beaconHeight = device.kind === 'cnc' ? 3 : 1.6
    cylinder(root, 0.035, 0.5, [-1.15, beaconHeight - 0.3, -0.95], materials.dark)
    const light = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 16),
      new THREE.MeshStandardMaterial({
        color: '#43b891',
        emissive: '#43b891',
        emissiveIntensity: 0.4,
      }),
    )
    light.position.set(-1.15, beaconHeight, -0.95)
    root.add(light)

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(1.95, 2.0, 80),
      new THREE.MeshBasicMaterial({
        color: '#70e6d1',
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    halo.rotation.x = -Math.PI / 2
    halo.position.y = 0.07
    root.add(halo)

    const labelCanvas = document.createElement('canvas')
    labelCanvas.width = 384
    labelCanvas.height = 96
    const context = labelCanvas.getContext('2d')!
    context.fillStyle = '#163748'
    context.fillRect(0, 0, 384, 96)
    context.font = '500 35px system-ui, sans-serif'
    context.fillStyle = '#a4e9df'
    context.textAlign = 'center'
    context.fillText(device.id, 192, 62)
    const texture = new THREE.CanvasTexture(labelCanvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 0.41),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }),
    )
    label.rotation.x = -Math.PI / 2
    label.position.set(0, 0.075, 1.36)
    root.add(label)

    root.traverse((child) => {
      child.userData.deviceId = device.id
      if (child instanceof THREE.Mesh && child !== halo && child !== label) pickable.push(child)
    })
    machines.set(device.id, { root, light, halo, animated })
  }

  let selectedId = devices[0]!.id
  let currentSamples: Telemetry[] = []
  let currentControls: Record<string, DeviceControl> = {}
  let paused = false
  let frameId = 0
  let previousTime = 0
  let simulationTime = 0
  let disposed = false
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const pointer = new THREE.Vector2()
  const raycaster = new THREE.Raycaster()
  let pointerStart: { x: number; y: number } | undefined

  function hit(event: PointerEvent) {
    const bounds = renderer.domElement.getBoundingClientRect()
    pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      (-(event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    raycaster.setFromCamera(pointer, camera)
    return raycaster.intersectObjects(pickable, false)[0]?.object.userData.deviceId as
      string | undefined
  }
  function pointerDown(event: PointerEvent) {
    pointerStart = event.button === 0 ? { x: event.clientX, y: event.clientY } : undefined
  }
  function pointerUp(event: PointerEvent) {
    if (
      pointerStart &&
      Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) < 5
    ) {
      const id = hit(event)
      if (id) onSelect(id)
    }
    pointerStart = undefined
  }
  function pointerMove(event: PointerEvent) {
    if (
      pointerStart &&
      Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) >= 5
    )
      pointerStart = undefined
    renderer.domElement.style.cursor = hit(event) ? 'pointer' : 'grab'
  }
  renderer.domElement.addEventListener('pointerdown', pointerDown)
  renderer.domElement.addEventListener('pointerup', pointerUp)
  renderer.domElement.addEventListener('pointermove', pointerMove)

  function resize() {
    const { width, height } = container.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    camera.fov = camera.aspect < 1 ? 68 : 38
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()

  function animate(time: number) {
    if (disposed) return
    const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.1) : 0
    previousTime = time
    if (!paused && !reducedMotion.matches) simulationTime += delta
    for (const device of devices) {
      const machine = machines.get(device.id)!
      const sample = currentSamples.find((item) => item.deviceId === device.id)
      machine.halo.visible = device.id === selectedId
      const color =
        sample?.status === 'alarm' ? '#db7653' : sample?.status === 'idle' ? '#9aaab1' : '#43b891'
      machine.light.material.color.set(color)
      machine.light.material.emissive.set(color)
      if (paused || reducedMotion.matches || !currentControls[device.id]?.running) continue
      const speed = (currentControls[device.id]?.load ?? 0) / 100
      if (device.kind === 'motor') {
        for (const parcel of machine.animated)
          parcel.position.x =
            ((simulationTime * speed * 0.3 + Number(parcel.userData.parcelOffset)) % 1) * 2.4 - 1.2
      } else if (device.kind === 'robot') {
        machine.animated[0]!.rotation.y += delta * speed * 0.6
      } else {
        machine.animated[0]!.rotation.y += delta * speed * 8
      }
    }
    orbit.update()
    renderer.render(scene, camera)
    frameId = requestAnimationFrame(animate)
  }
  frameId = requestAnimationFrame(animate)

  return {
    update(
      samples: Telemetry[],
      id: string,
      controls: Record<string, DeviceControl>,
      isPaused: boolean,
    ) {
      currentSamples = samples
      selectedId = id
      currentControls = controls
      paused = isPaused
    },
    resetCamera() {
      camera.position.set(11, 13, 19)
      orbit.target.set(0, 0.4, 0)
      orbit.update()
    },
    topView() {
      camera.position.set(0, 24, 0.1)
      orbit.target.set(0, 0, 0)
      orbit.update()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frameId)
      observer.disconnect()
      orbit.dispose()
      renderer.domElement.removeEventListener('pointerdown', pointerDown)
      renderer.domElement.removeEventListener('pointerup', pointerUp)
      renderer.domElement.removeEventListener('pointermove', pointerMove)
      const geometries = new Set<THREE.BufferGeometry>()
      const usedMaterials = new Set<THREE.Material>(Object.values(materials))
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.LineSegments)) return
        geometries.add(object.geometry)
        for (const mat of Array.isArray(object.material) ? object.material : [object.material])
          usedMaterials.add(mat)
      })
      geometries.forEach((geometry) => geometry.dispose())
      usedMaterials.forEach((mat) => {
        const mapped = mat as THREE.MeshBasicMaterial
        mapped.map?.dispose()
        mat.dispose()
      })
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
