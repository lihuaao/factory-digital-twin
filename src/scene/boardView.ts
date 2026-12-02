import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  atTime,
  bayBounds,
  elevation,
  type MapBounds,
  type Formation,
  type Frame,
  type Kind,
} from '../domain/battleBoard'
import type { Point2 } from '../domain/scenario'
import { buildCoast } from './boardCoast'
import { buildFormation, teamColor } from './boardActors'
export interface BoardView {
  bounds: MapBounds
  formations: Formation[]
  time: number
  frame: Frame
  selected: string
  draft: Point2[]
  edit: 'view' | 'place' | 'route'
  paths: boolean
  labels: boolean
  effects: boolean
}
const locationHeight = (kind: Kind, x: number, z: number) =>
  kind === 'fleet' ? 0.45 : Math.max(0, elevation(x, z)) + (kind === 'wing' ? 25 : 1)
function release(root: T.Object3D) {
  const geos = new Set<T.BufferGeometry>(),
    mats = new Set<T.Material>()
  root.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.Line) {
      geos.add(obj.geometry)
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) mats.add(m)
    }
    if (obj instanceof T.Sprite) mats.add(obj.material)
    if (obj instanceof T.InstancedMesh) obj.dispose()
  })
  for (const g of geos) g.dispose()
  for (const m of mats) m.dispose()
}
function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const ramp = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  ramp.addColorStop(0, 'rgba(255,255,255,1)')
  ramp.addColorStop(0.24, 'rgba(255,255,255,.85)')
  ramp.addColorStop(0.6, 'rgba(255,255,255,.22)')
  ramp.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = ramp
  ctx.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(canvas)
}
function routeLine(points: Point2[], kind: Kind, color: string) {
  const linePoints: T.Vector3[] = []
  points.forEach(([x, z], i) => {
    const prev = points[Math.max(0, i - 1)]!,
      steps = Math.max(1, Math.ceil(Math.hypot(x - prev[0], z - prev[1]) / 2))
    for (let j = 1; j <= steps; j++) {
      const u = prev[0] + ((x - prev[0]) * j) / steps,
        v = prev[1] + ((z - prev[1]) * j) / steps
      linePoints.push(new T.Vector3(u, locationHeight(kind, u, v) + 0.6, v))
    }
  })
  const line = new T.Line(
    new T.BufferGeometry().setFromPoints(linePoints),
    new T.LineDashedMaterial({
      color,
      dashSize: 2.4,
      gapSize: 1.3,
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    }),
  )
  line.computeLineDistances()
  return line
}
export function createBoardView(
  container: HTMLElement,
  read: () => BoardView,
  onPoint: (p: Point2) => void,
  onSelect: (id: string) => void,
) {
  const scene = new T.Scene()
  scene.background = new T.Color('#a6b3ac')
  scene.fog = new T.FogExp2('#a6b3ac', 0.00125)
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.domElement.setAttribute('aria-label', '海湾三维编排地图')
  container.appendChild(renderer.domElement)
  const camera = new T.PerspectiveCamera(43, 1, 0.5, 1700)
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.enableDamping = true
  orbit.minDistance = 20
  orbit.maxDistance = 690
  orbit.maxPolarAngle = Math.PI * 0.465
  orbit.maxTargetRadius = 350
  scene.add(new T.HemisphereLight('#dce8ff', '#59604e', 1.9))
  const sun = new T.DirectionalLight('#fff0cf', 2.45)
  sun.position.set(-175, 230, -80)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 170, bottom: -170, far: 660 })
  sun.shadow.normalBias = 0.4
  scene.add(sun)
  const coast = buildCoast(scene)
  const actors = new T.Group(),
    paths = new T.Group(),
    effects = new T.Group()
  scene.add(actors, paths, effects)
  const labels = document.createElement('div')
  labels.className = 'atlas-labels'
  container.appendChild(labels)
  const models = new Map<
    string,
    { root: T.Group; label: HTMLButtonElement; line?: T.Line; signature: string }
  >()
  const ring = new T.Mesh(
    new T.RingGeometry(7.1, 7.45, 64),
    new T.MeshBasicMaterial({ color: '#ffffb3', side: T.DoubleSide, depthWrite: false }),
  )
  ring.rotation.x = -Math.PI / 2
  scene.add(ring)
  const tex = glowTexture()
  const particles: T.Sprite[] = []
  const mats = [
    new T.SpriteMaterial({
      map: tex,
      color: '#ff832d',
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
    new T.SpriteMaterial({
      map: tex,
      color: '#fff4ab',
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
    new T.SpriteMaterial({
      map: tex,
      color: '#453e3c',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  ]
  let draftView = new T.Group(),
    draftKey = ''
  scene.add(draftView)
  let following = false,
    followId = '',
    previousFocus = new T.Vector3()
  const vec = new T.Vector3(),
    ray = new T.Raycaster(),
    pointer = new T.Vector2()
  function home(top = false) {
    following = false
    const bounds = read().bounds
    const expanded = bounds.x > bayBounds.x
    orbit.maxTargetRadius = Math.hypot(bounds.x, bounds.z) + 16
    orbit.maxDistance = expanded ? 1250 : 690
    if (top && expanded) {
      const fit = Math.max(bounds.z, bounds.x / Math.max(camera.aspect, 0.5))
      camera.position.set(0, (fit / Math.tan(T.MathUtils.degToRad(camera.fov / 2))) * 1.12, 1)
      orbit.target.set(0, 0, 0)
    } else {
      camera.position.set(top ? -48 : 25, top ? 314 : 168, top ? 1 : 241)
      orbit.target.set(-48, 4, 0)
    }
    orbit.update()
  }
  function follow() {
    const s = read(),
      f = s.formations.find((u) => u.id === s.selected),
      p = f && atTime(f, s.time)
    if (!p || !s.frame.strength[s.selected]) return
    following = true
    followId = s.selected
    previousFocus.set(p.x, p.y + 2, p.z)
    orbit.target.copy(previousFocus)
    camera.position.copy(previousFocus).add(new T.Vector3(21, 18, 30))
    orbit.update()
  }
  const stop = () => {
    following = false
  }
  orbit.addEventListener('start', stop)
  home()
  let cameraDirty = true
  const invalidate = () => {
    cameraDirty = true
  }
  orbit.addEventListener('change', invalidate)
  function resize() {
    cameraDirty = true
    const { width, height } = container.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()
  let down: Point2 | undefined
  function pointerDown(e: PointerEvent) {
    if (e.button === 0) down = [e.clientX, e.clientY]
  }
  function pointerUp(e: PointerEvent) {
    const start = down
    down = undefined
    if (e.button !== 0 || !start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5)
      return
    const r = renderer.domElement.getBoundingClientRect()
    pointer.set((2 * (e.clientX - r.x)) / r.width - 1, 1 - (2 * (e.clientY - r.y)) / r.height)
    ray.setFromCamera(pointer, camera)
    if (read().edit === 'view') {
      const picked = ray.intersectObjects(
        [...models.values()].filter((m) => m.root.visible).map((m) => m.root),
        true,
      )[0]
      if (picked) onSelect(picked.object.userData.formationId)
      return
    }
    const hit = ray.intersectObjects([coast.ground, coast.water], false)[0]
    if (hit) onPoint([hit.point.x, hit.point.z])
  }
  renderer.domElement.addEventListener('pointerdown', pointerDown)
  renderer.domElement.addEventListener('pointerup', pointerUp)
  function modelFor(unit: Formation) {
    let item = models.get(unit.id)
    if (!item) {
      const root = buildFormation(unit)
      actors.add(root)
      const label = document.createElement('button')
      label.type = 'button'
      label.className = 'atlas-label ' + unit.team
      label.textContent = unit.id
      label.title = '选择 ' + unit.id
      label.addEventListener('click', () => onSelect(unit.id))
      labels.appendChild(label)
      item = { root, label, signature: '' }
      models.set(unit.id, item)
    }
    return item
  }
  function drawPaths(s: BoardView, u: Formation, m: ReturnType<typeof modelFor>) {
    const order = u.orders
      .slice()
      .reverse()
      .find((o) => o.at <= s.time)
    const key = order ? `${order.at}/${order.points.join('|')}` : ''
    if (key !== m.signature) {
      if (m.line) {
        release(m.line)
        paths.remove(m.line)
        m.line = undefined
      }
      if (order && order.points.length > 1) {
        m.line = routeLine(order.points, u.kind, teamColor[u.team])
        paths.add(m.line)
      }
      m.signature = key
    }
    if (m.line) m.line.visible = s.paths && !!s.frame.strength[u.id]
  }
  function drawDraft(s: BoardView) {
    const u = s.formations.find((f) => f.id === s.selected),
      p = u && atTime(u, s.time)
    const key = s.edit + '/' + s.selected + '/' + s.draft.join('|')
    if (key === draftKey) return
    draftKey = key
    release(draftView)
    scene.remove(draftView)
    draftView = new T.Group()
    scene.add(draftView)
    if (s.edit !== 'route' || !u || !p) return
    draftView.add(routeLine([[p.x, p.z], ...s.draft], u.kind, '#ffe291'))
    for (const [x, z] of s.draft) {
      const dot = new T.Mesh(
        new T.OctahedronGeometry(1.3),
        new T.MeshBasicMaterial({ color: '#ffe291' }),
      )
      dot.position.set(x, locationHeight(u.kind, x, z) + 1.1, z)
      draftView.add(dot)
    }
  }
  function drawEffects(s: BoardView) {
    let n = 0
    const sprite = (mat: number, x: number, y: number, z: number, scale: number) => {
      let p = particles[n++]
      if (!p) {
        p = new T.Sprite(mats[mat]!)
        effects.add(p)
        particles.push(p)
      }
      p.material = mats[mat]!
      p.visible = true
      p.position.set(x, y, z)
      p.scale.setScalar(scale)
    }
    if (s.effects)
      s.frame.contacts.forEach(({ a, b }, index) => {
        const one = models.get(a)?.root.position,
          two = models.get(b)?.root.position
        if (!one || !two) return
        const phase = (s.time * 0.85 + index * 0.373) % 1
        const center = vec.copy(one).lerp(two, 0.45 + 0.12 * Math.sin(index * 7))
        const x = center.x,
          y = center.y + 1.7,
          z = center.z
        for (let k = 0; k < 5; k++) {
          const t = (phase + k / 5) % 1
          sprite(
            2,
            x + 2 * t + Math.sin(k * 3 + t * 4),
            y + 2 + t * 12,
            z + Math.cos(k * 4 + t * 2),
            3 + 8 * t,
          )
        }
        // Brief stage flashes on both models, with lingering smoke at the encounter.
        for (const [n, actor] of [one, two].entries()) {
          const burst = (phase + n * 0.49) % 1
          if (burst < 0.23) {
            const glow = 1 - burst / 0.23
            sprite(0, actor.x + 1, actor.y + 2.6, actor.z, 3 + 6 * glow)
            sprite(1, actor.x + 1, actor.y + 2.6, actor.z, 1 + 2 * glow)
          }
        }
        const energy = 0.55 + 0.45 * Math.sin(phase * Math.PI * 2)
        sprite(0, x, y + 1, z, 7 + 7 * energy)
        sprite(1, x, y + 1, z, 2 + 4 * energy)
        for (let k = 0; k < 6; k++) {
          const t = (phase + k / 6) % 1
          sprite(
            0,
            x + Math.cos(k * 7) * t * 4,
            y + 2 + 6 * t * (1 - t),
            z + Math.sin(k * 7) * t * 4,
            0.5 + (1 - t) * 1.1,
          )
        }
      })
    for (; n < particles.length; n++) particles[n]!.visible = false
  }
  let raf = 0,
    lastPaint = -100
  let lastView: BoardView | undefined
  function paint(now: number) {
    raf = requestAnimationFrame(paint)
    if (document.hidden || now - lastPaint < 32) return
    lastPaint = now
    const s = read()
    orbit.update()
    if (
      !cameraDirty &&
      lastView &&
      (Object.keys(s) as (keyof BoardView)[]).every((key) => s[key] === lastView![key])
    )
      return
    lastView = s
    cameraDirty = false
    const selected = s.formations.find((u) => u.id === s.selected)
    if (following && (s.selected !== followId || !s.frame.strength[s.selected])) following = false
    if (following && selected) {
      const p = atTime(selected, s.time)
      if (p) {
        vec.set(p.x, p.y + 2, p.z)
        camera.position.add(vec.clone().sub(previousFocus))
        orbit.target.copy(vec)
        previousFocus.copy(vec)
      }
    }
    orbit.update()
    camera.updateMatrixWorld()
    coast.tick(s.time)
    ring.visible = false
    for (const [id, m] of models)
      if (!s.formations.some((u) => u.id === id)) {
        actors.remove(m.root)
        release(m.root)
        if (m.line) {
          paths.remove(m.line)
          release(m.line)
        }
        m.label.remove()
        models.delete(id)
      }
    for (const u of s.formations) {
      const m = modelFor(u),
        p = atTime(u, s.time)
      drawPaths(s, u, m)
      m.root.visible = !!p && !!s.frame.strength[u.id]
      m.label.hidden = true
      if (!p || !m.root.visible) continue
      m.root.position.set(p.x, p.y, p.z)
      m.root.rotation.y = p.heading
      const after = atTime(u, s.time + 0.25)!
      const moving = Math.hypot(after.x - p.x, after.z - p.z) > 0.01
      const sin = Math.sin(p.heading),
        cos = Math.cos(p.heading)
      for (const [member, child] of m.root.children.entries()) {
        const phase = s.time * 6 + member * 1.8
        const wx = p.x + child.position.x * cos + child.position.z * sin
        const wz = p.z - child.position.x * sin + child.position.z * cos
        if (u.kind === 'convoy' || u.kind === 'walkers')
          child.position.y = elevation(wx, wz) - p.y + 0.45
        if (u.kind === 'convoy') {
          const rise = elevation(wx + 2 * sin, wz + 2 * cos) - elevation(wx - 2 * sin, wz - 2 * cos)
          child.rotation.x = -Math.atan2(rise, 4)
        } else if (u.kind === 'walkers') {
          for (const part of child.children)
            if (part.userData.swing)
              part.rotation.x = moving ? 0.46 * Math.sin(phase) * part.userData.swing : 0
        } else if (u.kind === 'fleet') {
          child.rotation.z = 0.023 * Math.sin(s.time * 1.45 + member)
          const wake = child.getObjectByName('wake')!
          wake.visible = moving
          wake.scale.z = 1 + 0.08 * Math.sin(phase)
        }
      }
      if (u.id === s.selected) {
        ring.visible = true
        ring.position.set(p.x, p.y + 0.34, p.z)
      }
      vec.set(p.x, p.y + 6, p.z).project(camera)
      if (s.labels && vec.z > -1 && vec.z < 1) {
        m.label.hidden = false
        m.label.style.left = `${(vec.x + 1) * 50}%`
        m.label.style.top = `${(1 - vec.y) * 50}%`
        m.label.classList.toggle('selected', u.id === s.selected)
        m.label.classList.toggle(
          'engaged',
          s.frame.contacts.some((c) => c.a === u.id || c.b === u.id),
        )
        m.label.disabled = s.edit !== 'view'
      }
    }
    drawEffects(s)
    drawDraft(s)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(paint)
  return {
    home,
    follow,
    dispose() {
      cancelAnimationFrame(raf)
      observer.disconnect()
      orbit.removeEventListener('change', invalidate)
      orbit.removeEventListener('start', stop)
      orbit.dispose()
      renderer.domElement.removeEventListener('pointerdown', pointerDown)
      renderer.domElement.removeEventListener('pointerup', pointerUp)
      release(scene)
      mats.forEach((m) => m.dispose())
      coast.texture.dispose()
      tex.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      labels.remove()
    },
  }
}
