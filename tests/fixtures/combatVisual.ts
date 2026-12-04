import * as T from 'three'
import { createCombatEffects } from '../../src/scene/combatEffects'
import { createSkirmishPlayback } from '../../src/domain/skirmish'
import { bayBounds, elevation } from '../../src/domain/battleBoard'
import { buildMilitaryModel, modelMaterials } from '../../src/scene/militaryModels'
import type { BoardView } from '../../src/scene/boardView'
import { createDamageEffects } from '../../src/scene/damageEffects'
import { sampleWeather } from '../../src/domain/weather'
import { createWeatherEffects } from '../../src/scene/weatherEffects'

// 使用真实模块及固定记录，供浏览器截图审查；不进入应用构建或用户流程。
export function mountReview() {
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setSize(1000, 700)
  renderer.domElement.id = 'effect-review'
  renderer.domElement.style.cssText =
    'position:fixed;inset:0;z-index:1000;width:1000px;height:700px'
  document.body.appendChild(renderer.domElement)
  const scene = new T.Scene()
  scene.background = new T.Color('#555c57')
  const camera = new T.PerspectiveCamera(42, 1000 / 700, 0.1, 200)
  camera.position.set(16, 13, 23)
  camera.lookAt(0, 3, 0)
  scene.add(new T.HemisphereLight('#e4eeff', '#5b5340', 2))
  const sun = new T.DirectionalLight('#fff4d7', 2)
  sun.position.set(-10, 20, 10)
  scene.add(sun)
  const ground = new T.Mesh(
    new T.PlaneGeometry(150, 150),
    new T.MeshStandardMaterial({ color: '#6c7059' }),
  )
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  const materials = modelMaterials('blue')
  const tank = buildMilitaryModel('tank', materials)
  tank.position.z = -3
  scene.add(tank)
  const effect = createCombatEffects(scene, () => 0)
  const damage = createDamageEffects(scene, () => 0)
  const weather = createWeatherEffects(scene, sun)
  const frame = createSkirmishPlayback()(0)
  const position = { x: 0, y: elevation(0, 0, bayBounds), z: 0, heading: 0 }
  frame.board.shots = [
    {
      id: 'preview-blast',
      time: 1,
      source: 'B-01',
      target: 'R-01',
      slot: 0,
      from: { ...position, x: -20 },
      to: position,
      projectile: 'shell',
      damage: 2,
    },
  ]
  const state: BoardView = {
    bounds: bayBounds,
    formations: frame.units,
    frame: frame.board,
    combat: frame.board,
    time: 0,
    selected: 'B-01',
    draft: [],
    edit: 'view',
    paths: false,
    labels: false,
    effects: true,
    ranges: false,
  }
  return {
    renderWeather(time: number) {
      camera.position.set(80, 70, 100)
      camera.lookAt(0, 18, 0)
      weather.update(
        { ...sampleWeather(1, 0), thunder: 1, typhoon: 0, dust: 0, rain: 0.85, cloud: 0.95 },
        time,
        new T.Vector3(),
        140,
      )
      renderer.render(scene, camera)
      renderer.domElement.dataset.lightning = String(
        scene.getObjectByName('weather-lightning')!.visible,
      )
    },
    render(time: number, burning = false, windX = 0.85, reverseView = false) {
      if (burning) {
        camera.position.set(reverseView ? -24 : 24, 18, reverseView ? -32 : 32)
        camera.lookAt(0, 6, -3)
      } else {
        camera.position.set(16, 13, 23)
        camera.lookAt(0, 3, 0)
      }
      camera.updateMatrixWorld()
      effect.update({ ...state, time, effects: !burning })
      const combat = {
        ...frame.board,
        casualties: burning
          ? [
              {
                id: 'burning-tank',
                unit: 'R-01',
                slot: 0,
                model: 'tank' as const,
                time: 0,
                p: { ...position, z: -3 },
              },
            ]
          : [],
      }
      damage.update(
        {
          ...state,
          time,
          formations: [],
          combat,
          effects: burning,
          weather: { ...sampleWeather(1, 0), windX, windZ: 0.25 },
        },
        camera,
      )
      tank.visible = !burning
      renderer.render(scene, camera)
      const fire = scene.getObjectByName('impact-fireballs') as T.Mesh<T.InstancedBufferGeometry>
      renderer.domElement.dataset.particles = String(fire.geometry.instanceCount)
      const flame = scene.getObjectByName('damage-fire') as T.Mesh<T.InstancedBufferGeometry>
      renderer.domElement.dataset.flames = String(flame.geometry.instanceCount)
      const smoke = scene.getObjectByName('damage-smoke') as T.Mesh<T.InstancedBufferGeometry>
      renderer.domElement.dataset.smoke = String(smoke.geometry.instanceCount)
    },
    dispose() {
      effect.dispose()
      damage.dispose()
      weather.dispose()
      tank.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose()
      })
      Object.values(materials).forEach((material) => material.dispose())
      ground.geometry.dispose()
      ground.material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
