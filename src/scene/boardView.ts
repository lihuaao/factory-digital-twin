import * as T from 'three'
import { bindRouteStroke } from '../composables/routeStroke'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { configureMapControls } from './mapControls'
import {
  atTime as positionAt,
  bayBounds,
  memberCount,
  formationInfo,
  type MapBounds,
  type Formation,
  type Frame,
  type Kind,
} from '../domain/battleBoard'
import type { Point2 } from '../domain/scenario'
import { buildCoast } from './boardCoast'
import { buildFormation, buildDistantFormation, alignGroundMember, teamColor } from './boardActors'
import { buildBaseSites } from './baseSites'
import type { FieldFrame } from '../domain/fieldSimulation'
import { buildHarborSites } from './harborSites'
import type { MatchFrame, Site } from '../domain/harborMatch'
import { createCombatEffects } from './combatEffects'
import { battleCenter } from '../domain/skirmish'
import type { RangedFrame } from '../domain/rangedCombat'
import { createDamageEffects } from './damageEffects'
import { damageDescription, memberHealth } from '../domain/combatStatus'
import { createConstructionTerrain } from '../domain/constructionTerrain'
import { createWeatherEffects } from './weatherEffects'
import { weatherLabels, type WeatherState } from '../domain/weather'
import { modelExtent } from '../domain/modelScale'
export interface BoardView {
  weather?: WeatherState
  weatherAnimated?: boolean
  selectedSite?: string
  tasks?: Record<string, string>
  combat?: RangedFrame
  ranges?: boolean
  base?: FieldFrame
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
const locationHeight = (
  kind: Kind,
  x: number,
  z: number,
  heightAt: (x: number, z: number) => number,
) => (kind === 'fleet' ? 0.45 : Math.max(0, heightAt(x, z)) + (kind === 'wing' ? 25 : 1))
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
function routeLine(
  points: Point2[],
  kind: Kind,
  color: string,
  heightAt: (x: number, z: number) => number,
) {
  const linePoints: T.Vector3[] = []
  points.forEach(([x, z], i) => {
    const prev = points[Math.max(0, i - 1)]!,
      steps = Math.max(1, Math.ceil(Math.hypot(x - prev[0], z - prev[1]) / 2))
    for (let j = 1; j <= steps; j++) {
      const u = prev[0] + ((x - prev[0]) * j) / steps,
        v = prev[1] + ((z - prev[1]) * j) / steps
      linePoints.push(new T.Vector3(u, locationHeight(kind, u, v, heightAt) + 0.6, v))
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
  onMapContext: (p: Point2, e: MouseEvent) => void,
  onSite: (id: string) => void = () => {},
) {
  const terrain = read().bounds
  let surface = createConstructionTerrain(terrain, read().base?.sites)
  let surfaceKey = ''
  const elevation = (x: number, z: number) => surface.heightAt(x, z)
  const atTime = (unit: Formation, time: number) => {
    const p = positionAt(unit, time, terrain)
    if (p && unit.kind !== 'fleet')
      p.y = Math.max(0, elevation(p.x, p.z)) + (unit.kind === 'wing' ? 25 : 0.45)
    return p
  }
  const scene = new T.Scene()
  const combatEffects = createCombatEffects(scene, elevation)
  const damageEffects = createDamageEffects(scene, elevation)
  scene.background = new T.Color('#a6b3ac')
  scene.fog = new T.FogExp2('#a6b3ac', terrain.map ? 0.32 / terrain.z : 0.00125)
  const renderer = new T.WebGLRenderer({ antialias: true })
  const displayPixelRatio = () => Math.min(2, Math.max(1, window.devicePixelRatio))
  renderer.setPixelRatio(displayPixelRatio())
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.shadowMap.enabled = !read().combat
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.domElement.setAttribute('aria-label', '海湾三维编排地图')
  container.appendChild(renderer.domElement)
  const camera = new T.PerspectiveCamera(
    43,
    1,
    0.1,
    terrain.map ? Math.max(6000, terrain.x * 8) : 1700,
  )
  const orbit = new OrbitControls(camera, renderer.domElement)
  configureMapControls(orbit)
  orbit.enableDamping = true
  orbit.minDistance = 3
  orbit.maxDistance = 690
  orbit.maxPolarAngle = Math.PI * 0.465
  orbit.maxTargetRadius = 350
  scene.add(new T.HemisphereLight('#dce8ff', '#59604e', 1.9))
  const sun = new T.DirectionalLight('#fff0cf', 2.45)
  sun.position.set(-175, 230, -80)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 170, bottom: -170, far: 660 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.08
  scene.add(sun, sun.target)
  const weatherEffects = createWeatherEffects(scene, sun)
  const coast = buildCoast(scene, terrain, surface)
  let baseLandmarks: ReturnType<typeof buildBaseSites> | undefined
  let displayedSites: FieldFrame['sites'] | undefined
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
      typeKey: string
      distant: ReturnType<typeof buildDistantFormation>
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
    orbit.maxDistance = terrain.map
      ? Math.max(bounds.x, bounds.x / Math.max(0.15, camera.aspect)) * 3.3
      : expanded
        ? 1250
        : 690
    if (read().combat && !top) {
      const [x, z] = battleCenter(bounds)
      orbit.target.set(x - 30, elevation(x, z), z)
      camera.position.copy(orbit.target).add(new T.Vector3(60, 270, 280))
    } else if (top && expanded) {
      const fit = Math.max(bounds.z, bounds.x / Math.max(camera.aspect, 0.15))
      camera.position.set(0, (fit / Math.tan(T.MathUtils.degToRad(camera.fov / 2))) * 1.12, 1)
      orbit.target.set(0, 0, 0)
    } else if (terrain.map) {
      const home = read().base?.sites.find((s) => s.id === 'blue-hq')
      const [x, z] = home?.p ?? [0, 0]
      orbit.target.set(x, elevation(x, z), z)
      camera.position.copy(orbit.target).add(new T.Vector3(40, 170, 190))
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
    const extent = modelExtent(formationInfo(f!).members[0]!)
    const focusHeight = Math.min(12, extent * 0.2)
    previousFocus.set(p.x, p.y + focusHeight, p.z)
    orbit.target.copy(previousFocus)
    camera.position
      .copy(previousFocus)
      .add(new T.Vector3(0.65, 0.52, 0.85).normalize().multiplyScalar(Math.max(8, extent * 3.2)))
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
    container.dataset.cameraPosition = camera.position.toArray().join(',')
    container.dataset.cameraTarget = orbit.target.toArray().join(',')
    container.dataset.cameraDirection = camera
      .getWorldDirection(new T.Vector3())
      .toArray()
      .join(',')
  }
  orbit.addEventListener('change', invalidate)
  invalidate()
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
  // OrbitControls handles the drag itself. Only a click that stayed within the slop picks a point.
  let down: { x: number; y: number; button: number; id: number } | undefined
  function pointerDown(e: PointerEvent) {
    down =
      e.isPrimary && (e.button === 0 || e.button === 2)
        ? { x: e.clientX, y: e.clientY, button: e.button, id: e.pointerId }
        : undefined
  }
  function checkDrag(e: PointerEvent) {
    if (down?.id === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)
      down = undefined
  }
  function pointerCancel() {
    down = undefined
  }
  function aim(e: MouseEvent) {
    const r = renderer.domElement.getBoundingClientRect()
    pointer.set((2 * (e.clientX - r.x)) / r.width - 1, 1 - (2 * (e.clientY - r.y)) / r.height)
    ray.setFromCamera(pointer, camera)
  }
  function groundPoint(): Point2 | undefined {
    const hit = ray.intersectObjects([coast.ground, coast.water], false)[0]
    return hit ? [hit.point.x, hit.point.z] : undefined
  }
  const releaseStroke = bindRouteStroke(
    renderer.domElement,
    () => read().edit === 'route',
    (e) => {
      aim(e)
      return groundPoint()
    },
    onPoint,
  )
  function pointerUp(e: PointerEvent) {
    checkDrag(e)
    const click = down
    down = undefined
    if (!click || e.pointerId !== click.id || e.button !== click.button) return
    aim(e)
    if (e.button === 0 && read().edit === 'view') {
      const roots: T.Object3D[] = [...models.values()]
        .filter((m) => m.root.visible)
        .map((m) => m.root)
      if (baseLandmarks) roots.push(baseLandmarks.root)
      // 地形参与遮挡；沿父级寻找 ID，兼容合批后的建筑网格。
      roots.push(coast.ground)
      const picked = ray.intersectObjects(roots, true)[0]
      let object: T.Object3D | null = picked?.object ?? null
      while (object) {
        if (object.userData.siteId) {
          onSite(object.userData.siteId)
          break
        }
        if (object.userData.formationId) {
          onSelect(object.userData.formationId)
          break
        }
        object = object.parent
      }
      return
    }
    const p = groundPoint()
    if (!p) return
    if (e.button === 2) onMapContext(p, e)
    else onPoint(p)
  }
  renderer.domElement.addEventListener('pointerdown', pointerDown)
  renderer.domElement.addEventListener('pointerup', pointerUp)
  renderer.domElement.addEventListener('pointermove', checkDrag)
  renderer.domElement.addEventListener('pointercancel', pointerCancel)
  function modelFor(unit: Formation) {
    let item = models.get(unit.id)
    if (!item) {
      const root = buildFormation(unit)
      const distant = buildDistantFormation(unit, root.children)
      root.add(distant.root)
      actors.add(root)
      const label = document.createElement('button')
      label.type = 'button'
      label.dataset.formation = unit.id
      label.className = 'atlas-label ' + unit.team
      label.textContent = unit.id
      label.title = '选择 ' + unit.id
      label.addEventListener('click', () => {
        if (read().edit === 'view') onSelect(unit.id)
        else {
          const p = atTime(unit, read().time)
          if (p) onPoint([p.x, p.z])
        }
      })
      labels.appendChild(label)
      label.title = `${unit.id} · ${formationInfo(unit).label}`
      item = {
        root,
        label,
        signature: '',
        typeKey: `${unit.team}/${unit.kind}/${unit.profile ?? ''}`,
        distant,
      }
      models.set(unit.id, item)
    }
    return item
  }
  function drawPaths(s: BoardView, u: Formation, m: ReturnType<typeof modelFor>) {
    if (!s.paths && !m.line) return
    const order = u.orders
      .slice()
      .reverse()
      .find((o) => o.at <= s.time)
    const key = order ? `${surfaceKey}/${order.at}/${order.points.join('|')}` : ''
    if (key !== m.signature) {
      if (m.line) {
        release(m.line)
        paths.remove(m.line)
        m.line = undefined
      }
      if (order && order.points.length > 1) {
        m.line = routeLine(order.points, u.kind, teamColor[u.team], elevation)
        paths.add(m.line)
      }
      m.signature = key
    }
    if (m.line) m.line.visible = s.paths && !!s.frame.strength[u.id]
  }
  function drawDraft(s: BoardView) {
    const u = s.formations.find((f) => f.id === s.selected),
      p = u && atTime(u, s.time)
    const key = surfaceKey + '/' + s.edit + '/' + s.selected + '/' + s.draft.join('|')
    if (key === draftKey) return
    draftKey = key
    release(draftView)
    scene.remove(draftView)
    draftView = new T.Group()
    scene.add(draftView)
    if (s.edit !== 'route' || !u || !p) return
    draftView.add(routeLine([[p.x, p.z], ...s.draft], u.kind, '#ffe291', elevation))
    for (const [x, z] of s.draft) {
      const dot = new T.Mesh(
        new T.OctahedronGeometry(1.3),
        new T.MeshBasicMaterial({ color: '#ffe291' }),
      )
      dot.position.set(x, locationHeight(u.kind, x, z, elevation) + 1.1, z)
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
    if (s.effects && !s.combat)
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
  let raf = 0,
    lastPaint = -100
  let lastView: BoardView | undefined
  function paint(now: number) {
    raf = requestAnimationFrame(paint)
    if (document.hidden || (!lastView?.matchFrame && now - lastPaint < 32)) return
    lastPaint = now
    const s = read()
    // 浏览器缩放或跨屏后同步像素密度；暂停时也保持清晰。
    if (renderer.getPixelRatio() !== displayPixelRatio()) {
      renderer.setPixelRatio(displayPixelRatio())
      cameraDirty = true
    }
    orbit.update()
    if (
      !cameraDirty &&
      lastView &&
      (Object.keys(s) as (keyof BoardView)[]).every((key) => s[key] === lastView![key])
    )
      return
    lastView = s
    cameraDirty = false
    const nextSurfaceKey = (s.base?.sites ?? [])
      .map((site) => `${site.id}:${site.kind}:${site.p}`)
      .join('|')
    if (surfaceKey !== nextSurfaceKey) {
      surfaceKey = nextSurfaceKey
      surface = createConstructionTerrain(terrain, s.base?.sites)
      coast.setSurface(surface)
      container.dataset.foundationCount = String(surface.foundations.length)
      container.dataset.terrainRevision = String(Number(container.dataset.terrainRevision ?? 0) + 1)
    }
    const selected = s.formations.find((u) => u.id === s.selected)
    if (following && (s.selected !== followId || !s.frame.strength[s.selected])) following = false
    if (following && selected) {
      const p = atTime(selected, s.time)
      if (p) {
        vec.set(
          p.x,
          p.y + Math.min(12, modelExtent(formationInfo(selected).members[0]!) * 0.2),
          p.z,
        )
        camera.position.add(vec.clone().sub(previousFocus))
        orbit.target.copy(vec)
        previousFocus.copy(vec)
      }
    }
    orbit.update()
    camera.updateMatrixWorld()
    coast.setDistant(
      (!!s.matchFrame || !!s.combat) &&
        s.formations.length >= 16 &&
        camera.position.distanceTo(orbit.target) > 180,
    )
    coast.tick(s.time)
    renderMission(s)
    if (s.base) {
      if (s.base.sites !== displayedSites) {
        if (baseLandmarks) {
          scene.remove(baseLandmarks.root)
          release(baseLandmarks.root)
        }
        displayedSites = s.base.sites
        baseLandmarks = buildBaseSites(displayedSites, terrain, elevation)
        scene.add(baseLandmarks.root)
      }
      baseLandmarks?.update(s.base, s.playing ? s.time % 1 : 1)
    }
    const labelCells = new Map<string, HTMLElement>()
    const roadUsers: { team: string; x: number; z: number }[] = []
    ring.visible = false
    for (const [id, m] of models)
      if (
        !s.formations.some(
          (u) => u.id === id && `${u.team}/${u.kind}/${u.profile ?? ''}` === m.typeKey,
        )
      ) {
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
        (!!s.matchFrame || !!s.combat) &&
        s.formations.length >= 16 &&
        camera.position.distanceTo(m.root.position) > (m.distant.root.visible ? 160 : 190)
      const remaining = memberCount(u, s.frame.strength[u.id])
      m.distant.root.visible = distant
      m.label.dataset.renderMode = distant ? 'instanced-model' : 'detailed-model'
      for (const [member, child] of m.root.children.entries()) {
        if (child === m.distant.root) continue
        child.visible = !distant && member < remaining
        if (member >= remaining) continue
        const phase = s.time * 6 + member * 1.8
        const wx = m.root.position.x + child.position.x * cos + child.position.z * sin
        const wz = m.root.position.z - child.position.x * sin + child.position.z * cos
        if (u.kind === 'convoy' || u.kind === 'walkers')
          alignGroundMember(child, m.root.position, heading, elevation)
        if (child.userData.walker) {
          const health = s.combat ? memberHealth(u, s.frame.strength[u.id]!, member) : 100
          const injury = (100 - health) / 100
          child.rotation.x = injury * 0.4
          child.rotation.z = injury * (moving ? 0.16 * Math.sin(phase / 2) : 0.12)
          child.position.y -= injury * 0.45
          for (const part of child.children)
            if (part.userData.swing)
              part.rotation.x = moving
                ? (0.46 - injury * 0.28) * Math.sin(phase) * part.userData.swing
                : injury * 0.2
        } else if (u.kind === 'fleet') {
          child.rotation.z = 0.023 * Math.sin(s.time * 1.45 + member)
          const wake = child.getObjectByName('wake')
          if (wake) {
            wake.visible = moving
            wake.scale.y = 1 + 0.08 * Math.sin(phase)
          }
        }
        child.traverse((part) => {
          if (part.userData.spin) part.rotation.y = s.time * part.userData.spin
          if (part.userData.turret) {
            const lock = s.combat?.engagements.find((e) => e.source === u.id)
            const target = lock && s.formations.find((f) => f.id === lock.target)
            const aim = target
              ? atTime(target, s.time)
              : lock
                ? s.base?.sites.find((site) => site.id === lock.target)?.p
                : undefined
            if (aim) {
              const x = 'x' in aim ? aim.x : aim[0],
                z = 'z' in aim ? aim.z : aim[1]
              part.rotation.y = Math.atan2(x - wx, z - wz) - heading
            } else part.rotation.y = 0
          }
        })
        if (s.combat && !child.userData.walker && u.kind !== 'fleet') {
          const injury = 1 - memberHealth(u, s.frame.strength[u.id]!, member) / 100
          if (u.kind === 'wing') child.rotation.z = injury * 0.12
          else child.rotation.z += injury * 0.12
        }
      }
      if (distant) m.distant.update(remaining)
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
        const losses =
          remaining < formationInfo(u).count ? ` · ${remaining}/${formationInfo(u).count}` : ''
        m.label.textContent = u.id + losses
        m.label.classList.toggle('combat-label', !!s.combat)
        m.label.classList.toggle('damaged', !!s.combat && s.frame.strength[u.id]! < 100)
        const hit = s.combat?.hits[u.id]
        m.label.classList.toggle('hit', !!hit && s.time - hit.time >= 0 && s.time - hit.time < 0.9)
        if (s.combat) m.label.title = `${u.id} · ${damageDescription(u, s.frame.strength[u.id]!)}`
        m.label.style.setProperty('--health', `${s.frame.strength[u.id] ?? 0}%`)
        if (s.matchFrame) {
          const far = camera.position.distanceTo(orbit.target) > 340
          const key = u.team + Math.round(vec.x * 9) + '/' + Math.round(vec.y * 7)
          const other = labelCells.get(key)
          const glyph = { convoy: '▣', walkers: '♟', fleet: '⚓', wing: '✈' }[u.kind]
          m.label.textContent = `${glyph} ${u.id}${losses}`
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
    combatEffects.update(s)
    damageEffects.update(s, camera)
    drawDraft(s)
    const dense = (!!s.matchFrame || !!s.combat) && s.formations.length >= 16
    // 32ms 是主动限帧，不代表 GPU 过载。用模型合批和按需重绘控制负载，
    // 不再根据帧间隔缩小画布，避免正常播放把近景永久降成低分辨率。
    renderer.shadowMap.enabled =
      (!s.combat && !dense) || camera.position.distanceTo(orbit.target) < 130
    if (renderer.shadowMap.enabled) {
      // 跟随观察区域分配阴影精度，建造到远处也保留接地投影。
      const radius = camera.position.distanceTo(orbit.target) < 130 ? 85 : 190
      Object.assign(sun.shadow.camera, {
        left: -radius,
        right: radius,
        top: radius,
        bottom: -radius,
      })
      sun.shadow.camera.updateProjectionMatrix()
      sun.target.position.copy(orbit.target)
      sun.target.updateMatrixWorld()
      sun.position.copy(orbit.target).add(new T.Vector3(-175, 230, -80))
    }
    if (s.selectedSite && s.base) {
      const site = s.base.sites.find((site) => site.id === s.selectedSite)
      if (site) {
        ring.visible = true
        ring.position.set(site.p[0], elevation(...site.p) + 0.5, site.p[1])
        ring.scale.setScalar(2)
      }
    } else ring.scale.setScalar(1)
    if (s.weather) {
      weatherEffects.update(
        s.weather,
        s.weatherAnimated ? s.time : 0,
        orbit.target,
        camera.position.distanceTo(orbit.target),
        s.weatherAnimated,
      )
      container.dataset.weather = weatherLabels(s.weather).join('+')
      container.dataset.weatherTime = String(s.weatherAnimated ? s.time : 0)
      container.dataset.wind = `${s.weather.windX},${s.weather.windZ}`
    }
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
      releaseStroke()
      observer.disconnect()
      orbit.removeEventListener('change', invalidate)
      orbit.removeEventListener('start', stop)
      orbit.dispose()
      renderer.domElement.removeEventListener('pointerdown', pointerDown)
      renderer.domElement.removeEventListener('pointerup', pointerUp)
      renderer.domElement.removeEventListener('pointermove', checkDrag)
      renderer.domElement.removeEventListener('pointercancel', pointerCancel)
      combatEffects.dispose()
      damageEffects.dispose()
      weatherEffects.dispose()
      release(scene)
      mats.forEach((m) => m.dispose())
      coast.texture.dispose()
      tex.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
      labels.remove()
    },
  }
}
