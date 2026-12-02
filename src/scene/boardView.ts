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
import { buildFormation, buildDistantFormation, teamColor } from './boardActors'
import { buildHarborSites } from './harborSites'
import type { MatchFrame, Site } from '../domain/harborMatch'
export interface BoardView {
  places?: Site[]
  matchFrame?: MatchFrame
  highlighted?: string[]
  playing?: boolean
  recentEnds?: Frame['events']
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
  renderer.shadowMap.type = T.PCFShadowMap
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
    {
      root: T.Group
      label: HTMLButtonElement
      line?: T.Line
      signature: string
      kind: Kind
      distant: T.InstancedMesh
    }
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
      const distant = buildDistantFormation(unit, root.children)
      root.add(distant)
      actors.add(root)
      const label = document.createElement('button')
      label.type = 'button'
      label.className = 'atlas-label ' + unit.team
      label.textContent = unit.id
      label.title = '选择 ' + unit.id
      label.addEventListener('click', () => onSelect(unit.id))
      labels.appendChild(label)
      item = { root, label, signature: '', kind: unit.kind, distant }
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
  let landmarks: ReturnType<typeof buildHarborSites> | undefined, lastPlaces: Site[] | undefined
  let siteLabels: HTMLSpanElement[] = []
  const cargo = [0, 1].map(() => {
    const mesh = new T.Mesh(
      new T.OctahedronGeometry(1.7),
      new T.MeshBasicMaterial({ color: '#ffe9a0', toneMapped: false }),
    )
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })
  function renderMission(s: BoardView) {
    if (!s.matchFrame || !s.places) return
    if (s.places !== lastPlaces) {
      if (landmarks) {
        scene.remove(landmarks.root)
        release(landmarks.root)
      }
      siteLabels.forEach((el) => el.remove())
      landmarks = buildHarborSites(s.places)
      scene.add(landmarks.root)
      lastPlaces = s.places
      siteLabels = s.places.map((site) => {
        const el = document.createElement('span')
        el.className = 'harbor-site-tag'
        el.textContent = site.name
        labels.appendChild(el)
        return el
      })
    }
    landmarks?.tick(s.matchFrame, s.time)
    s.places.forEach((site, i) => {
      const [x, z] = site.p
      vec.set(x, Math.max(0, elevation(x, z)) + 17, z).project(camera)
      const el = siteLabels[i]!
      el.hidden = !s.labels || Math.abs(vec.x) > 1 || Math.abs(vec.y) > 1 || Math.abs(vec.z) > 1
      el.style.left = `${(vec.x + 1) * 50}%`
      el.style.top = `${(1 - vec.y) * 50}%`
    })
    for (const [i, side] of (['blue', 'red'] as const).entries()) {
      const pp = s.matchFrame[side],
        spot = s.places.find((site) => site.id === pp.port),
        unit = s.formations.find((u) => u.id === pp.carrier),
        pos = unit && atTime(unit, s.time),
        token = cargo[i]!
      if (pp.stage === 'sailing') {
        const ship = s.formations.find(
          (u) => u.team === side && u.kind === 'fleet' && s.frame.strength[u.id],
        )
        const onDeck = ship && atTime(ship, s.time)
        token.visible = !!onDeck
        if (onDeck) token.position.set(onDeck.x, onDeck.y + 5, onDeck.z)
        continue
      }
      token.visible = pp.stage === 'waiting' || pp.stage === 'carrying'
      if (pp.stage === 'waiting' && spot) {
        const [x, z] = spot.p
        token.position.set(x, 5, z)
      } else if (pos) {
        token.position.set(pos.x, pos.y + 5, pos.z)
      }
      token.rotation.y = s.time * 1.6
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
    if (s.matchFrame && s.effects && camera.position.distanceTo(orbit.target) < 200)
      for (const u of s.formations) {
        if (u.kind !== 'convoy' || !s.frame.strength[u.id]) continue
        const p = atTime(u, s.time),
          q = atTime(u, s.time + 0.1)
        if (!p || !q || Math.hypot(p.x - q.x, p.z - q.z) < 0.02) continue
        for (let k = 0; k < 3; k++) {
          const f = (s.time * 1.2 + k / 3) % 1
          sprite(
            2,
            p.x - Math.sin(p.heading) * (3 + 5 * f),
            p.y + f * 2.2,
            p.z - Math.cos(p.heading) * (3 + 5 * f),
            1.4 + 2 * f,
          )
        }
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
    if (s.effects && s.recentEnds)
      for (const event of s.recentEnds) {
        const age = s.time - event.time
        if (age < 0 || age >= 3) continue
        const [id] = event.text.split(' '),
          unit = s.formations.find((u) => u.id === id)
        const pos = unit && atTime(unit, event.time)
        if (!pos) continue
        for (let i = 0; i < 3; i++)
          sprite(2, pos.x + age + i, pos.y + 3 + age * 2 + i, pos.z + i, (3 + i) * (1 - age / 3))
      }
    for (; n < particles.length; n++) particles[n]!.visible = false
  }
  const benchmark = new URLSearchParams(location.search).has('profile')
  let measuredPlayback = false
  let lastRender = 0
  let slowFrames = 0
  let sampledFrames = 0
  const fullRatio = Math.min(devicePixelRatio, 1.5)
  let raf = 0,
    lastPaint = -100
  let lastView: BoardView | undefined
  function paint(now: number) {
    raf = requestAnimationFrame(paint)
    if (document.hidden || (!lastView?.matchFrame && now - lastPaint < 32)) return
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
    coast.setDistant(
      !!s.matchFrame && s.formations.length >= 16 && camera.position.distanceTo(orbit.target) > 180,
    )
    coast.tick(s.time)
    renderMission(s)
    const labelCells = new Map<string, HTMLElement>()
    const roadUsers: { team: string; x: number; z: number }[] = []
    ring.visible = false
    for (const [id, m] of models)
      if (!s.formations.some((u) => u.id === id && u.kind === m.kind)) {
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
      let heading = p.heading
      if (s.matchFrame) {
        const prior = atTime(u, Math.max(u.orders[0]!.at, s.time - 0.35)),
          next = atTime(u, s.time + 0.35)
        if (prior && next && Math.hypot(next.x - prior.x, next.z - prior.z) > 0.03)
          heading = Math.atan2(next.x - prior.x, next.z - prior.z)
      }
      // Keep adjacent friendly road users visually legible. Scoring always uses the route center.
      if (s.matchFrame && (u.kind === 'convoy' || u.kind === 'walkers')) {
        for (const leader of roadUsers) {
          if (leader.team !== u.team) continue
          const separation = Math.hypot(p.x - leader.x, p.z - leader.z)
          if (separation >= 8) continue
          const offset = (8 - separation) * 0.46
          m.root.position.x += Math.cos(heading) * offset
          m.root.position.z -= Math.sin(heading) * offset
          break
        }
        roadUsers.push({ team: u.team, x: p.x, z: p.z })
      }
      m.root.rotation.y = heading
      const after = atTime(u, s.time + 0.25)!
      const moving = Math.hypot(after.x - p.x, after.z - p.z) > 0.01
      const sin = Math.sin(heading),
        cos = Math.cos(heading)
      const distant =
        !!s.matchFrame &&
        s.formations.length >= 16 &&
        camera.position.distanceTo(m.root.position) > 180
      m.distant.visible = distant
      for (const [member, child] of m.root.children.entries()) {
        if (child === m.distant) continue
        child.visible = !distant
        if (distant) continue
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
        m.label.classList.toggle('selected', u.id === s.selected || !!s.highlighted?.includes(u.id))
        if (s.matchFrame) {
          const far = camera.position.distanceTo(orbit.target) > 340
          const key = u.team + Math.round(vec.x * 9) + '/' + Math.round(vec.y * 7)
          const other = labelCells.get(key)
          const glyph = { convoy: '▣', walkers: '♟', fleet: '⚓', wing: '✈' }[u.kind]
          m.label.textContent = `${glyph} ${u.id}`
          m.label.dataset.count = '1'
          if (far && other && u.id !== s.selected) {
            m.label.hidden = true
            const count = Number(other.dataset.count) + 1
            other.dataset.count = String(count)
            other.textContent = other.textContent!.split(' ×')[0] + ' ×' + count
          } else labelCells.set(key, m.label)
        }
        m.label.classList.toggle(
          'engaged',
          s.frame.contacts.some((c) => c.a === u.id || c.b === u.id),
        )
        m.label.disabled = s.edit !== 'view'
      }
    }
    drawEffects(s)
    drawDraft(s)
    const dense = !!s.matchFrame && s.formations.length >= 16
    const gap = now - lastRender
    if (dense && s.playing && measuredPlayback) {
      sampledFrames++
      if (gap > 29) slowFrames++
      if (sampledFrames >= 24) {
        if (slowFrames >= 4 && renderer.getPixelRatio() > 0.55)
          renderer.setPixelRatio(
            Math.max(0.55, renderer.getPixelRatio() * (slowFrames >= 15 ? 0.73 : 0.86)),
          )
        slowFrames = sampledFrames = 0
      }
    } else {
      slowFrames = sampledFrames = 0
    }
    if (!dense && renderer.getPixelRatio() !== fullRatio) {
      renderer.setPixelRatio(fullRatio)
    }
    renderer.shadowMap.enabled =
      !dense || (camera.position.distanceTo(orbit.target) < 130 && renderer.getPixelRatio() >= 0.85)
    renderer.render(scene, camera)
    if (benchmark && s.playing && measuredPlayback && lastRender)
      performance.measure('harbor-frame', { start: lastRender, end: now })
    measuredPlayback = !!s.playing
    lastRender = now
  }
  raf = requestAnimationFrame(paint)
  let savedCamera: { eye: T.Vector3; target: T.Vector3; following: boolean; id: string } | undefined
  return {
    home,
    locate([x, z]: Point2) {
      savedCamera ??= {
        eye: camera.position.clone(),
        target: orbit.target.clone(),
        following,
        id: followId,
      }
      following = false
      const y = Math.max(0, elevation(x, z))
      orbit.target.set(x, y + 2, z)
      camera.position.set(x + 30, y + 29, z + 45)
      orbit.update()
    },
    back() {
      if (!savedCamera) return
      camera.position.copy(savedCamera.eye)
      orbit.target.copy(savedCamera.target)
      following = savedCamera.following
      followId = savedCamera.id
      previousFocus.copy(orbit.target)
      savedCamera = undefined
      orbit.update()
    },
    screenHint([x, z]: Point2) {
      vec.set(x, Math.max(0, elevation(x, z)) + 4, z).project(camera)
      if (vec.z > 1 || vec.z < -1) return '后方'
      if (vec.x < -0.67) return '左侧'
      if (vec.x > 0.67) return '右侧'
      if (vec.y > 0.77) return '上方'
      if (vec.y < -0.7) return '下方'
      return ''
    },
    distanceTo([x, z]: Point2) {
      return camera.position.distanceTo(new T.Vector3(x, elevation(x, z), z))
    },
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
