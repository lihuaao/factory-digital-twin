import {
  buildModuleUrl,
  CameraEventType,
  Cartesian2,
  Cartesian3,
  Cartographic,
  Color,
  ConstantPositionProperty,
  ConstantProperty,
  DistanceDisplayCondition,
  EllipsoidTerrainProvider,
  Entity,
  HeadingPitchRange,
  HeadingPitchRoll,
  HeightReference,
  ImageryLayer,
  LabelStyle,
  Math as CesiumMath,
  Matrix4,
  ModelGraphics,
  PolylineGraphics,
  ScreenSpaceEventType,
  TileMapServiceImageryProvider,
  type TileProviderError,
  Transforms,
  Viewer,
} from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import { atTime, formationInfo, memberCount } from '../domain/battleBoard'
import { demoAnchor, fromGeographic, toGeographic } from '../domain/geography'
import type { Point2 } from '../domain/scenario'
import { bindRouteStroke } from '../composables/routeStroke'
import {
  loadImagery,
  loadTerrain,
  withSourceTimeout,
  type GlobeStatus,
} from '../services/globeSources'
import type { BoardView } from './boardView'
import { formationLayout } from './boardActors'
import { createModelLibrary } from './modelLibrary'

const colors = {
  blue: Color.fromCssColorString('#86ddea'),
  red: Color.fromCssColorString('#ff9c86'),
}
const gold = Color.fromCssColorString('#ffe291')
const position = (p: Point2, height = 0) => {
  const [longitude, latitude] = toGeographic(p)
  return Cartesian3.fromDegrees(longitude, latitude, height)
}

export async function createCesiumBoardView(
  container: HTMLElement,
  read: () => BoardView,
  onPoint: (p: Point2) => void,
  onSelect: (id: string) => void,
  onMapContext: (p: Point2, e: MouseEvent) => void,
  onStatus: (status: GlobeStatus) => void,
  onError: () => void,
  onSite: (id: string) => void = () => {},
) {
  // 相对 Vite base 定位 Worker/纹理；开发和构建产物均使用本地静态资源。
  ;(window as Window & { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = new URL(
    `${import.meta.env.BASE_URL}cesium/`,
    location.href,
  ).href
  const fallback = await TileMapServiceImageryProvider.fromUrl(
    buildModuleUrl('Assets/Textures/NaturalEarthII'),
  )
  const viewer = new Viewer(container, {
    baseLayer: new ImageryLayer(fallback),
    terrainProvider: new EllipsoidTerrainProvider(),
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
    showRenderLoopErrors: false,
  })
  viewer.resolutionScale = Math.min(devicePixelRatio, 1.5) / devicePixelRatio
  const { scene, camera, canvas } = viewer
  const removeRenderError = scene.renderError.addEventListener((_scene, error) => {
    console.error('全球地图渲染失败', error)
    onError()
  })
  scene.globe.depthTestAgainstTerrain = false
  scene.globe.maximumScreenSpaceError = 3
  canvas.setAttribute('aria-label', 'Cesium 全球影像地图：左键拖动、滚轮调整视高、右键转视角')
  const controls = scene.screenSpaceCameraController
  controls.rotateEventTypes = CameraEventType.LEFT_DRAG
  controls.translateEventTypes = CameraEventType.LEFT_DRAG
  controls.zoomEventTypes = [CameraEventType.WHEEL, CameraEventType.PINCH]
  controls.tiltEventTypes = CameraEventType.RIGHT_DRAG
  controls.lookEventTypes = []
  controls.minimumZoomDistance = 20
  controls.maximumZoomDistance = 40_000_000
  controls.inertiaSpin = 0
  controls.inertiaTranslate = 0
  controls.inertiaZoom = 0
  viewer.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_CLICK)
  viewer.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK)

  let disposed = false,
    sourceGeneration = 0
  let onlineLayer: ImageryLayer | undefined
  let removeImageryError: (() => void) | undefined
  let removeTerrainError: (() => void) | undefined
  let status: GlobeStatus = { imagery: 'loading', terrain: 'loading' }
  const removeTileProgress = scene.globe.tileLoadProgressEvent.addEventListener(
    (pendingTiles: number) => {
      if (disposed || status.pendingTiles === pendingTiles) return
      status = { ...status, pendingTiles }
      onStatus(status)
    },
  )
  function report(key: 'imagery' | 'terrain', state: GlobeStatus['imagery'], detail?: string) {
    if (disposed) return
    status = { ...status, [key]: state, [`${key}Detail`]: detail }
    onStatus(status)
  }
  function retrySources() {
    const generation = ++sourceGeneration
    const active = () => !disposed && generation === sourceGeneration
    removeImageryError?.()
    removeTerrainError?.()
    if (onlineLayer) viewer.imageryLayers.remove(onlineLayer, true)
    onlineLayer = undefined
    viewer.terrainProvider = new EllipsoidTerrainProvider()
    report('imagery', 'loading')
    report('terrain', 'loading')
    void withSourceTimeout(loadImagery())
      .then((provider) => {
        if (!active()) return
        let receivedTiles = 0
        const failedTiles = new Set<string>()
        const partialMessage = '部分影像瓦片未加载，保留可用影像，可重试连接。'
        const requestImage = provider.requestImage.bind(provider)
        // 服务元数据成功不等于影像已加载，收到真实瓦片后再显示就绪状态。
        provider.requestImage = (x, y, level, request) => {
          const pending = requestImage(x, y, level, request)
          return pending?.then((image) => {
            if (active() && image) {
              receivedTiles++
              failedTiles.delete(`${level}/${x}/${y}`)
              const detail = failedTiles.size ? partialMessage : undefined
              if (status.imagery !== 'ready' || status.imageryDetail !== detail)
                report('imagery', 'ready', detail)
            }
            return image
          })
        }
        onlineLayer = viewer.imageryLayers.addImageryProvider(provider)
        removeImageryError = provider.errorEvent.addEventListener((error: TileProviderError) => {
          if (!active()) return
          if (error.timesRetried < 2) {
            error.retry = true
            return
          }
          failedTiles.add(`${error.level}/${error.x}/${error.y}`)
          // 局部失败保留已加载影像和父级瓦片，禁止因单张失败隐藏整层。
          report(
            'imagery',
            receivedTiles ? 'ready' : 'fallback',
            receivedTiles ? partialMessage : '影像瓦片请求失败，请检查网络后重试。',
          )
          scene.requestRender()
        })
        scene.requestRender()
      })
      .catch(() => {
        if (active())
          report('imagery', 'fallback', '影像服务未连接，请检查网络或配置的影像地址后重试。')
      })
    void withSourceTimeout(loadTerrain())
      .then((provider) => {
        if (!active()) return
        viewer.terrainProvider = provider
        removeTerrainError = provider.errorEvent.addEventListener((error: TileProviderError) => {
          if (!active()) return
          if (error.timesRetried < 2) {
            error.retry = true
            return
          }
          report('terrain', 'fallback', '高程瓦片请求失败，暂用椭球表面，可重试连接。')
          viewer.terrainProvider = new EllipsoidTerrainProvider()
          scene.requestRender()
        })
        report('terrain', 'ready')
        scene.requestRender()
      })
      .catch(() => {
        if (active()) report('terrain', 'fallback', '高程服务未连接，可检查网络或配置地形服务。')
      })
  }

  function groundAt(e: MouseEvent): Point2 | undefined {
    const rect = canvas.getBoundingClientRect()
    const pixel = new Cartesian2(e.clientX - rect.left, e.clientY - rect.top)
    const ray = camera.getPickRay(pixel)
    // 椭球使用解析拾取，避免低层级网格尚未加载或三角面近似造成偏移。
    const terrainHit = status.terrain === 'ready' && ray ? scene.globe.pick(ray, scene) : undefined
    const hit = terrainHit ?? camera.pickEllipsoid(pixel, scene.globe.ellipsoid)
    if (!hit) return
    const c = Cartographic.fromCartesian(hit)
    return fromGeographic([CesiumMath.toDegrees(c.longitude), CesiumMath.toDegrees(c.latitude)])
  }
  let down: { x: number; y: number; id: number; button: number } | undefined
  function pointerDown(e: PointerEvent) {
    if (e.isPrimary && (e.button === 0 || e.button === 2)) {
      viewer.trackedEntity = undefined
      down = { x: e.clientX, y: e.clientY, id: e.pointerId, button: e.button }
    }
  }
  function pointerMove(e: PointerEvent) {
    if (down?.id === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)
      down = undefined
  }
  function pointerCancel() {
    down = undefined
  }
  function pointerUp(e: PointerEvent) {
    pointerMove(e)
    const click = down
    down = undefined
    if (!click || click.id !== e.pointerId || click.button !== e.button) return
    if (e.button === 0 && read().edit === 'view') {
      const rect = canvas.getBoundingClientRect()
      const picked = scene.pick(new Cartesian2(e.clientX - rect.left, e.clientY - rect.top))
      if (picked?.id instanceof Entity && picked.id.id.startsWith('unit:'))
        onSelect(picked.id.id.slice(5))
      else if (picked?.id instanceof Entity && picked.id.id.startsWith('member:'))
        onSelect(picked.id.id.split(':')[1]!)
      else if (picked?.id instanceof Entity && /^(site|building):/.test(picked.id.id))
        onSite(picked.id.id.slice(picked.id.id.indexOf(':') + 1))
      return
    }
    const p = groundAt(e)
    if (p) {
      if (e.button === 2) onMapContext(p, e)
      else onPoint(p)
    }
  }
  const contextMenu = (e: Event) => e.preventDefault()
  const releaseStroke = bindRouteStroke(canvas, () => read().edit === 'route', groundAt, onPoint)
  canvas.addEventListener('pointerdown', pointerDown)
  canvas.addEventListener('pointermove', pointerMove)
  canvas.addEventListener('pointerup', pointerUp)
  canvas.addEventListener('pointercancel', pointerCancel)
  canvas.addEventListener('lostpointercapture', pointerCancel)
  canvas.addEventListener('contextmenu', contextMenu)

  const entities = new Map<string, Entity>()
  const lineSignatures = new Map<string, string>()
  const library = createModelLibrary(() => {
    lastView = undefined
    scene.requestRender()
  })
  const modelUris = new Map<string, string>()
  function model(id: string, p: Point2, uri: string, heading: number, height = 0) {
    let entity = entities.get(id)
    if (!entity) {
      entity = viewer.entities.add({ id, position: position(p, height) })
      entities.set(id, entity)
    }
    entity.show = true
    ;(entity.position as ConstantPositionProperty).setValue(position(p, height))
    entity.orientation ??= new ConstantProperty()
    ;(entity.orientation as ConstantProperty).setValue(
      Transforms.headingPitchRollQuaternion(
        position(p, height),
        new HeadingPitchRoll(heading, 0, 0),
      ),
    )
    if (modelUris.get(id) !== uri) {
      entity.model = new ModelGraphics({
        uri,
        scale: demoAnchor.metersPerUnit,
        heightReference: HeightReference.RELATIVE_TO_GROUND,
        distanceDisplayCondition: new DistanceDisplayCondition(0, 24_000),
      })
      modelUris.set(id, uri)
    }
  }
  function marker(
    id: string,
    p: Point2,
    text: string,
    color: Color,
    labels: boolean,
    selected = false,
    height = 0,
  ) {
    let entity = entities.get(id)
    if (!entity) {
      entity = viewer.entities.add({
        id,
        position: position(p, height),
        point: {
          pixelSize: 11,
          color,
          outlineColor: Color.BLACK,
          outlineWidth: 2,
          heightReference: HeightReference.RELATIVE_TO_GROUND,
          disableDepthTestDistance: Infinity,
        },
        label: {
          text,
          font: '13px sans-serif',
          fillColor: color,
          style: LabelStyle.FILL_AND_OUTLINE,
          outlineColor: Color.BLACK,
          outlineWidth: 3,
          pixelOffset: new Cartesian2(0, -24),
          distanceDisplayCondition: new DistanceDisplayCondition(0, 150_000),
          heightReference: HeightReference.RELATIVE_TO_GROUND,
          disableDepthTestDistance: Infinity,
        },
      })
      entities.set(id, entity)
    }
    entity.show = true
    ;(entity.position as ConstantPositionProperty).setValue(position(p, height))
    ;(entity.point!.color as ConstantProperty).setValue(color)
    ;(entity.point!.pixelSize as ConstantProperty).setValue(selected ? 17 : 11)
    ;(entity.point!.outlineColor as ConstantProperty).setValue(selected ? gold : Color.BLACK)
    entity.label!.show ??= new ConstantProperty(labels)
    ;(entity.label!.show as ConstantProperty).setValue(labels)
    ;(entity.label!.text as ConstantProperty).setValue(text)
    return entity
  }
  function line(id: string, points: Point2[], color: Color, show: boolean) {
    let entity = entities.get(id)
    if (!entity) {
      entity = viewer.entities.add({ id })
      entities.set(id, entity)
    }
    entity.show = show && points.length > 1
    const signature = points.join('|') + color.toCssColorString()
    if (entity.show && lineSignatures.get(id) !== signature) {
      entity.polyline = new PolylineGraphics({
        positions: points.map((p) => position(p)),
        width: 3,
        material: color,
        clampToGround: true,
      })
      lineSignatures.set(id, signature)
    }
  }
  function update(s: BoardView) {
    controls.rotateEventTypes = s.edit === 'route' ? [] : CameraEventType.LEFT_DRAG
    const alive = new Set<string>()
    viewer.entities.suspendEvents()
    for (const unit of s.formations) {
      const p = atTime(unit, s.time, s.bounds)
      if (!p || !s.frame.strength[unit.id]) continue
      const id = `unit:${unit.id}`
      alive.add(id)
      marker(
        id,
        [p.x, p.z],
        `${unit.id} · ${formationInfo(unit).label} · ${memberCount(unit, s.frame.strength[unit.id])}/${formationInfo(unit).count}`,
        colors[unit.team],
        s.labels,
        s.selected === unit.id || !!s.highlighted?.includes(unit.id),
        unit.kind === 'wing' ? 250 : 0,
      )
      const count = memberCount(unit, s.frame.strength[unit.id])
      formationLayout(unit)
        .slice(0, count)
        .forEach((member, index) => {
          const uri = library.unit(member.kind, unit.team)
          if (!uri) return
          const modelId = `member:${unit.id}:${index}`
          alive.add(modelId)
          model(
            modelId,
            [
              p.x + member.x * Math.cos(p.heading) + member.z * Math.sin(p.heading),
              p.z - member.x * Math.sin(p.heading) + member.z * Math.cos(p.heading),
            ],
            uri,
            Math.PI - p.heading,
            unit.kind === 'wing' ? 250 : 4.5,
          )
        })
      const route = unit.orders.filter((o) => o.at <= s.time).at(-1)?.points ?? []
      alive.add(`route:${unit.id}`)
      line(`route:${unit.id}`, route, colors[unit.team], s.paths)
    }
    for (const site of s.base?.sites ?? s.places ?? []) {
      const id = `site:${site.id}`
      alive.add(id)
      const owner = s.base?.occupancy[site.id]
      marker(
        id,
        site.p,
        site.name,
        owner === 'blue' || owner === 'red' ? colors[owner] : gold,
        s.labels,
      )
      if ('kind' in site) {
        const uri = library.site(site)
        if (uri) {
          alive.add(`building:${site.id}`)
          model(`building:${site.id}`, site.p, uri, 0)
        }
      }
    }
    for (const miner of Object.values(s.base?.miners ?? {})) {
      const id = `miner:${miner.home}`
      alive.add(id)
      marker(id, miner.p, `矿车 · ${miner.cargo}`, colors[miner.team], s.labels)
    }
    if (s.matchFrame)
      for (const team of ['blue', 'red'] as const) {
        const state = s.matchFrame[team]
        const unit = s.formations.find(
          (u) =>
            u.id === state.carrier ||
            (state.stage === 'sailing' &&
              u.team === team &&
              u.kind === 'fleet' &&
              s.frame.strength[u.id]),
        )
        const p = unit && atTime(unit, s.time, s.bounds)
        const site = s.places?.find((v) => v.id === state.port)
        const point: Point2 | undefined =
          state.stage === 'waiting' ? site?.p : p ? [p.x, p.z] : undefined
        if (point && state.stage !== 'lost' && state.stage !== 'scored') {
          const id = `cargo:${team}`
          alive.add(id)
          marker(id, point, '信标', gold, s.labels, false, 60)
        }
      }
    const selected = s.formations.find((u) => u.id === s.selected)
    const p = selected && atTime(selected, s.time, s.bounds)
    if (s.edit === 'route' && p) {
      alive.add('draft')
      line('draft', [[p.x, p.z], ...s.draft], gold, true)
    }
    if (s.effects)
      for (const contact of s.frame.contacts) {
        const a = s.formations.find((u) => u.id === contact.a)
        const b = s.formations.find((u) => u.id === contact.b)
        const p = a && atTime(a, s.time, s.bounds),
          q = b && atTime(b, s.time, s.bounds)
        if (p && q) {
          const id = `contact:${a!.id}:${b!.id}`
          alive.add(id)
          line(
            id,
            [
              [p.x, p.z],
              [q.x, q.z],
            ],
            Color.ORANGE,
            true,
          )
        }
      }
    const { x, z } = s.bounds
    alive.add('boundary')
    line(
      'boundary',
      [
        [-x, -z],
        [x, -z],
        [x, z],
        [-x, z],
        [-x, -z],
      ],
      gold.withAlpha(0.65),
      true,
    )
    for (const [id, entity] of entities)
      if (!alive.has(id)) {
        if (viewer.trackedEntity === entity) viewer.trackedEntity = undefined
        viewer.entities.remove(entity)
        entities.delete(id)
        lineSignatures.delete(id)
        modelUris.delete(id)
      }
    viewer.entities.resumeEvents()
    container.dataset.modelCount = String(modelUris.size)
    scene.requestRender()
  }

  function lookAt(p: Point2, range: number, top = false) {
    viewer.trackedEntity = undefined
    camera.cancelFlight()
    const [lon, lat] = toGeographic(p)
    const height = scene.globe.getHeight(Cartographic.fromDegrees(lon, lat)) ?? 0
    camera.lookAt(position(p, height), new HeadingPitchRange(0, top ? -Math.PI / 2 : -0.75, range))
    camera.lookAtTransform(Matrix4.IDENTITY)
    scene.requestRender()
  }
  function home(top = false) {
    const { bounds } = read()
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight)
    lookAt([0, 0], Math.max(bounds.z, bounds.x / aspect) * demoAnchor.metersPerUnit * 4, top)
  }
  let saved: { destination: Cartesian3; direction: Cartesian3; up: Cartesian3 } | undefined
  let lastView: BoardView | undefined,
    raf = 0
  function paint() {
    if (disposed) return
    raf = requestAnimationFrame(paint)
    const state = read()
    if (
      !lastView ||
      (Object.keys(state) as (keyof BoardView)[]).some((k) => state[k] !== lastView![k])
    ) {
      lastView = state
      update(state)
    }
    // 提供可观测的相机遥测，亦用于浏览器测试验证真实手势效果。
    container.dataset.cameraHeight = camera.positionCartographic.height.toFixed(2)
    container.dataset.imageryVisible = String(onlineLayer?.show ?? false)
    container.dataset.cameraHeading = camera.heading.toFixed(6)
    container.dataset.cameraPitch = camera.pitch.toFixed(6)
    container.dataset.cameraLongitude = camera.positionCartographic.longitude.toFixed(8)
    container.dataset.cameraLatitude = camera.positionCartographic.latitude.toFixed(8)
  }
  const observer = new ResizeObserver(() => {
    viewer.resize()
    scene.requestRender()
  })
  observer.observe(container)
  function dispose() {
    if (disposed) return
    disposed = true
    sourceGeneration++
    cancelAnimationFrame(raf)
    observer.disconnect()
    releaseStroke()
    removeImageryError?.()
    removeTerrainError?.()
    removeRenderError()
    removeTileProgress()
    canvas.removeEventListener('pointerdown', pointerDown)
    canvas.removeEventListener('pointermove', pointerMove)
    canvas.removeEventListener('pointerup', pointerUp)
    canvas.removeEventListener('pointercancel', pointerCancel)
    canvas.removeEventListener('lostpointercapture', pointerCancel)
    canvas.removeEventListener('contextmenu', contextMenu)
    viewer.destroy()
    library.dispose()
    entities.clear()
    lineSignatures.clear()
  }
  try {
    update(read())
    home()
    paint()
    retrySources()
  } catch (error) {
    dispose()
    throw error
  }
  return {
    home,
    globe() {
      viewer.trackedEntity = undefined
      camera.cancelFlight()
      camera.lookAtTransform(Matrix4.IDENTITY)
      camera.setView({
        destination: Cartesian3.fromDegrees(demoAnchor.longitude, demoAnchor.latitude, 20_000_000),
        orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
      })
      scene.requestRender()
    },
    locate(p: Point2) {
      saved ??= {
        destination: camera.positionWC.clone(),
        direction: camera.directionWC.clone(),
        up: camera.upWC.clone(),
      }
      lookAt(p, 1800)
    },
    back() {
      if (!saved) return
      viewer.trackedEntity = undefined
      camera.setView({
        destination: saved.destination,
        orientation: { direction: saved.direction, up: saved.up },
      })
      saved = undefined
    },
    follow() {
      viewer.trackedEntity = entities.get(`unit:${read().selected}`)
    },
    screenHint(p: Point2) {
      const point = scene.cartesianToCanvasCoordinates(position(p))
      if (!point) return '后方'
      if (point.x < canvas.clientWidth * 0.17) return '左侧'
      if (point.x > canvas.clientWidth * 0.83) return '右侧'
      if (point.y < canvas.clientHeight * 0.12) return '上方'
      if (point.y > canvas.clientHeight * 0.85) return '下方'
      return ''
    },
    distanceTo(p: Point2) {
      return Cartesian3.distance(camera.positionWC, position(p)) / demoAnchor.metersPerUnit
    },
    retrySources,
    dispose,
  }
}
