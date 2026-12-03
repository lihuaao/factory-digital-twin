import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildFormation } from './boardActors'
import { buildBaseSites } from './baseSites'
import { buildMilitaryModel, modelMaterials } from './militaryModels'
import { configureMapControls } from './mapControls'
import { bayBounds } from '../domain/battleBoard'
import { deploymentType } from '../domain/formationCatalog'
import type { PreviewSubject } from '../domain/modelGallery'

type PreviewViewport = { id: string; element: HTMLElement; subject: PreviewSubject }
type PreviewScene = {
  scene: T.Scene
  root: T.Object3D
  camera: T.PerspectiveCamera
  center: T.Vector3
  radius: number
}

function release(object: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>()
  object.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.LineSegments) {
      geometries.add(o.geometry)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m)
    }
  })
  geometries.forEach((g) => g.dispose())
  materials.forEach((m) => m.dispose())
}
function buildPreview(subject: PreviewSubject) {
  let root: T.Group
  if (subject.type === 'model') {
    const materials = modelMaterials('blue')
    root = buildMilitaryModel(subject.model, materials)
    const used = new Set<T.Material>()
    root.traverse((o) => {
      if (o instanceof T.Mesh)
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) used.add(m)
    })
    Object.values(materials).forEach((m) => {
      if (!used.has(m)) m.dispose()
    })
  } else if (subject.type === 'site') {
    root = buildBaseSites(
      [{ kind: subject.site, id: 'preview', name: '', p: [0, 0], at: 0, team: 'blue' }],
      bayBounds,
    ).root
    root.children[0]!.position.set(0, 0, 0)
    for (const child of root.children.slice(1)) child.visible = false
  } else {
    root = buildFormation({
      id: 'preview',
      team: 'blue',
      ...deploymentType(subject.deployment),
      orders: [],
    })
  }
  const wakes: T.Object3D[] = []
  root.traverse((o) => {
    if (o.name === 'wake') wakes.push(o)
  })
  for (const wake of wakes) {
    wake.removeFromParent()
    release(wake)
  }
  return root
}
function createScene(subject: PreviewSubject): PreviewScene {
  const root = buildPreview(subject)
  const box = new T.Box3()
  root.updateMatrixWorld(true)
  root.traverseVisible((o) => {
    if (o instanceof T.Mesh) box.expandByObject(o)
  })
  const center = box.getCenter(new T.Vector3())
  const radius = Math.max(box.getSize(new T.Vector3()).length() / 2, 1)
  const scene = new T.Scene()
  scene.add(root)
  const key = new T.DirectionalLight('#fff1dc', 3.8)
  key.position.set(40, 65, 30)
  const rim = new T.DirectionalLight('#a9ceee', 2.6)
  rim.position.set(-30, 15, -30)
  scene.add(key, rim, new T.HemisphereLight('#e1edf1', '#586454', 2.6))
  const grid = new T.GridHelper(radius * 3, 12, '#53635b', '#33463f')
  grid.position.set(center.x, box.min.y - 0.1, center.z)
  scene.add(grid)
  return { scene, root, center, radius, camera: new T.PerspectiveCamera(36, 1, 0.1, 4000) }
}
function frame(preview: PreviewScene) {
  const { camera, center, radius } = preview
  const fov = T.MathUtils.degToRad(camera.fov)
  const angle = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect))
  const distance = (radius / Math.sin(angle / 2)) * 1.02
  camera.position
    .copy(center)
    .add(new T.Vector3(0.95, 0.72, 1.2).normalize().multiplyScalar(distance))
  camera.lookAt(center)
}
// 卡片共用一个 WebGL 上下文，只渲染可见区域；详情复用画布并启用相机控制。
export function createModelPreview(host: HTMLElement, onError: () => void) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.autoClear = false
  renderer.setClearColor(0, 0)
  renderer.domElement.setAttribute('aria-label', '原创军用模型预览')
  renderer.domElement.setAttribute('role', 'img')
  Object.assign(renderer.domElement.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '1',
  })
  host.appendChild(renderer.domElement)
  const scenes = new Map<string, PreviewScene>()
  let views: PreviewViewport[] = [],
    controls: OrbitControls | undefined,
    interactive = false,
    disposed = false,
    failed = false,
    raf = 0
  function requestRender() {
    if (!raf && !disposed && !failed) raf = requestAnimationFrame(draw)
  }
  function draw(time: number) {
    raf = 0
    if (disposed || failed) return
    try {
      const area = host.getBoundingClientRect()
      if (!area.width || !area.height) return
      const width = host.clientWidth,
        height = host.clientHeight
      if (renderer.domElement.clientWidth !== width || renderer.domElement.clientHeight !== height)
        renderer.setSize(width, height)
      renderer.setScissorTest(false)
      renderer.clear()
      renderer.setScissorTest(true)
      for (const view of views) {
        const rect = view.element.getBoundingClientRect()
        if (
          !rect.width ||
          !rect.height ||
          rect.bottom <= area.top ||
          rect.top >= area.bottom ||
          rect.right <= area.left ||
          rect.left >= area.right
        )
          continue
        let preview = scenes.get(view.id)
        if (!preview) {
          preview = createScene(view.subject)
          scenes.set(view.id, preview)
        }
        const { camera } = preview
        const aspect = rect.width / rect.height
        if (!view.element.dataset.ready || camera.aspect !== aspect) {
          camera.aspect = aspect
          camera.updateProjectionMatrix()
          frame(preview)
          if (controls) controls.target.copy(preview.center)
        }
        if (interactive && !controls) {
          controls = new OrbitControls(camera, view.element)
          configureMapControls(controls)
          controls.enableDamping = true
          controls.target.copy(preview.center)
          controls.minDistance = preview.radius * 0.3
          controls.maxDistance = preview.radius * 12
          controls.addEventListener('change', requestRender)
        }
        if (interactive) {
          preview.root.traverse((o) => {
            if (o.userData.spin) o.rotation.y = (time / 1000) * o.userData.spin
          })
          controls?.update()
        }
        const left = rect.left - area.left,
          bottom = area.bottom - rect.bottom
        renderer.setViewport(left, bottom, rect.width, rect.height)
        const x = Math.max(0, left),
          y = Math.max(0, bottom)
        renderer.setScissor(
          x,
          y,
          Math.min(width, left + rect.width) - x,
          Math.min(height, bottom + rect.height) - y,
        )
        renderer.render(preview.scene, camera)
        view.element.dataset.ready = 'true'
      }
      if (interactive) requestRender()
    } catch (error) {
      failed = true
      console.warn('模型图鉴预览不可用', error)
      onError()
    }
  }
  const observer = new ResizeObserver(requestRender)
  observer.observe(host)
  host.addEventListener('scroll', requestRender, true)
  return {
    setViews(next: PreviewViewport[], detail = false) {
      controls?.dispose()
      controls = undefined
      scenes.forEach((preview) => release(preview.scene))
      scenes.clear()
      views = next
      interactive = detail
      for (const view of views) delete view.element.dataset.ready
      requestRender()
    },
    reset() {
      const preview = views[0] && scenes.get(views[0].id)
      if (!preview || !controls) return
      // 重建控制器以清空尚未结束的平移/旋转阻尼。
      controls.dispose()
      controls = undefined
      frame(preview)
      delete views[0]!.element.dataset.ready
      requestRender()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      host.removeEventListener('scroll', requestRender, true)
      controls?.dispose()
      scenes.forEach((preview) => release(preview.scene))
      scenes.clear()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
