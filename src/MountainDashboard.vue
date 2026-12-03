<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Crosshair,
  Eye,
  Flag,
  Layers3,
  LocateFixed,
  Map,
  Maximize,
  Minimize,
  Mountain,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Scan,
  X,
} from '@lucide/vue'
import MountainScene from './components/MountainScene.vue'
import {
  advanceTime,
  formatScenarioTime,
  routePoint,
  riverX,
  sampleUnit,
  scenarioDuration,
  scenarioEvents,
  units,
  type Team,
} from './domain/scenario'
import type { CameraMode } from './scene/createMountainScene'
import './mountain.css'

const time = ref(0),
  paused = ref(false),
  speed = ref(1),
  selectedId = ref('B-01')
const panelsVisible = ref(true),
  cameraMode = ref<CameraMode>('overview'),
  fullscreen = ref(false),
  screenMessage = ref('')
const scene = ref<InstanceType<typeof MountainScene>>()
const guide = ref<HTMLDialogElement>()
const layers = reactive({ routes: true, labels: true, terrain: true, blue: true, red: true })
const teamFilter = ref<'all' | Team>('all')
const visibleUnits = computed(() =>
  units.filter((unit) => teamFilter.value === 'all' || unit.team === teamFilter.value),
)
const selected = computed(() => units.find((unit) => unit.id === selectedId.value)!)
const telemetry = computed(() => sampleUnit(selected.value, time.value))
const state = computed(() => ({ time: time.value, selectedId: selectedId.value, ...layers }))
const events = computed(() => scenarioEvents.filter((event) => event.time <= time.value).reverse())
const finished = computed(
  () => units.filter((unit) => sampleUnit(unit, time.value).progress >= 1).length,
)
const kindLabels = { rover: '地面机动单元', drone: '空中巡航单元', support: '地面支援单元' }
const mapPoint = (x: number, z: number) => [150 + x * 1.15, 108 + z * 0.93]
const riverPath = Array.from({ length: 109 }, (_, i) => {
  const z = (i * 2 - 108) / 0.93
  return `${i ? 'L' : 'M'}${mapPoint(riverX(z), z).join(',')}`
}).join(' ')
const miniRoutes = units.map((unit) => ({
  id: unit.id,
  team: unit.team,
  path: Array.from({ length: 80 }, (_, i) => {
    const p = routePoint(unit.route, i / 79)
    return `${i ? 'L' : 'M'}${mapPoint(...p).join(',')}`
  }).join(' '),
}))
const miniUnits = computed(() =>
  units.map((unit) => {
    const p = sampleUnit(unit, time.value)
    return { ...unit, position: mapPoint(p.x, p.z) }
  }),
)
let interval: ReturnType<typeof setInterval> | undefined
let previous = Date.now()
function select(id: string) {
  selectedId.value = id
  const unit = units.find((u) => u.id === id)!
  layers[unit.team] = true
}
function chooseCamera(mode: CameraMode) {
  scene.value?.setCamera(mode)
}
function togglePause() {
  if (time.value >= scenarioDuration) {
    time.value = 0
    paused.value = false
  } else paused.value = !paused.value
  previous = Date.now()
}
function reset() {
  time.value = 0
  paused.value = true
  previous = Date.now()
}
function seek(event: Event) {
  time.value = Number((event.target as HTMLInputElement).value)
  previous = Date.now()
  if (time.value >= scenarioDuration) paused.value = true
}
function syncFullscreen() {
  fullscreen.value = Boolean(document.fullscreenElement)
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
    screenMessage.value = ''
  } catch {
    screenMessage.value = '浏览器暂不支持全屏，请使用 F11。'
  }
}
onMounted(() => {
  paused.value = matchMedia('(prefers-reduced-motion: reduce)').matches
  interval = setInterval(() => {
    const now = Date.now(),
      delta = Math.min((now - previous) / 1000, 0.5)
    previous = now
    if (paused.value || document.hidden) return
    time.value = advanceTime(time.value, delta, speed.value)
    if (time.value >= scenarioDuration) paused.value = true
  }, 100)
  document.addEventListener('fullscreenchange', syncFullscreen)
})
onBeforeUnmount(() => {
  clearInterval(interval)
  document.removeEventListener('fullscreenchange', syncFullscreen)
})
</script>

<template>
  <div class="command-screen mountain-screen" :class="{ 'panels-hidden': !panelsVisible }">
    <MountainScene ref="scene" :state="state" @select="select" @camera="cameraMode = $event" />
    <div class="screen-vignette" />
    <header class="screen-header">
      <a class="brand" href="/"
        ><span class="brand-mark"><Mountain :size="25" /></span
        ><span>TWINWORKS<small>TERRAIN SITUATION LAB</small></span></a
      >
      <div class="screen-heading">
        <span class="eyebrow">SCENARIO 001 / ALPINE VALLEY</span>
        <h1>山地三维态势</h1>
      </div>
      <div class="header-actions">
        <span class="source-badge"><span class="live-dot" />虚构场景 · 模拟回放</span
        ><button
          class="icon-button"
          title="演示说明"
          aria-label="打开演示说明"
          @click="guide?.showModal()"
        >
          <BookOpen :size="18" /></button
        ><button
          class="icon-button"
          :aria-label="fullscreen ? '退出全屏' : '进入全屏'"
          @click="toggleFullscreen"
        >
          <Minimize v-if="fullscreen" :size="18" /><Maximize v-else :size="18" />
        </button>
      </div>
    </header>
    <div class="terrain-caption">
      <span class="eyebrow"
        ><span class="live-dot" />{{ paused ? 'PLAYBACK PAUSED' : 'SIMULATION RUNNING' }}</span
      >
      <h2>山谷路线回放</h2>
      <div>
        {{
          cameraMode === 'follow'
            ? `跟随 ${selectedId}`
            : cameraMode === 'top'
              ? '俯视视角'
              : '全景视角'
        }}
      </div>
    </div>

    <aside v-show="panelsVisible" class="hud-column hud-left" aria-label="态势目录与图层">
      <section class="hud-panel scenario-panel">
        <div class="panel-heading">
          <span><Activity :size="15" />场景概况</span><small>SCENARIO 001</small>
        </div>
        <div class="scenario-overview">
          <div class="scenario-total">
            <strong>06</strong
            ><span
              >演示对象<small>{{ finished }} / 6 已到达</small></span
            ><span class="scenario-live">{{ paused ? '已暂停' : '回放中' }}</span>
          </div>
          <div class="team-summary">
            <span class="blue"><i />蓝方编组<strong>03</strong></span
            ><span class="red"><i />红方编组<strong>03</strong></span>
          </div>
        </div>
      </section>
      <section class="hud-panel directory-panel">
        <div class="panel-heading">
          <span><Layers3 :size="15" />对象目录</span><small>ASSET DIRECTORY</small>
        </div>
        <div class="team-tabs" aria-label="编组筛选">
          <button :aria-pressed="teamFilter === 'all'" @click="teamFilter = 'all'">全部 6</button
          ><button :aria-pressed="teamFilter === 'blue'" @click="teamFilter = 'blue'">蓝方 3</button
          ><button :aria-pressed="teamFilter === 'red'" @click="teamFilter = 'red'">红方 3</button>
        </div>
        <div class="asset-list mountain-assets">
          <button
            v-for="unit in visibleUnits"
            :key="unit.id"
            :aria-label="`${unit.id} ${unit.name}`"
            :aria-pressed="selectedId === unit.id"
            :class="[unit.team, { selected: selectedId === unit.id }]"
            @click="select(unit.id)"
          >
            <span class="unit-icon"
              ><LocateFixed v-if="unit.kind === 'drone'" :size="17" /><Flag
                v-else
                :size="16" /></span
            ><span class="asset-name"
              >{{ unit.name
              }}<small
                >{{ unit.id }} <span>· {{ kindLabels[unit.kind] }}</span></small
              ></span
            ><ChevronRight :size="12" />
          </button>
        </div>
      </section>
      <section class="hud-panel layers-panel">
        <div class="panel-heading">
          <span><Eye :size="15" />场景图层</span><small>VISIBILITY</small>
        </div>
        <div class="layer-options">
          <label><input v-model="layers.terrain" type="checkbox" />地形环境</label
          ><label><input v-model="layers.routes" type="checkbox" />移动轨迹</label
          ><label><input v-model="layers.labels" type="checkbox" />对象标注</label
          ><label><input v-model="layers.blue" type="checkbox" />蓝方编组</label
          ><label><input v-model="layers.red" type="checkbox" />红方编组</label>
        </div>
      </section>
    </aside>

    <aside v-show="panelsVisible" class="hud-column hud-right" aria-label="态势对象详情">
      <section class="hud-panel situation-detail">
        <div class="panel-heading">
          <span><Crosshair :size="15" />对象详情</span><small>{{ selected.id }}</small>
        </div>
        <div class="object-heading">
          <span class="object-type" :class="selected.team"
            ><LocateFixed v-if="selected.kind === 'drone'" :size="24" /><Flag v-else :size="22"
          /></span>
          <div>
            <h2>{{ selected.name }}</h2>
            <span>{{ kindLabels[selected.kind] }} · {{ telemetry.status }}</span>
          </div>
        </div>
        <div class="object-id">
          <span>唯一标识</span><strong>{{ selected.id }}</strong
          ><button aria-label="跟随选中对象" @click="chooseCamera('follow')">
            跟随对象<ArrowUpRight :size="12" />
          </button>
        </div>
        <div class="device-telemetry situation-telemetry" data-testid="unit-telemetry">
          <div>
            <span>位置 X / m</span><strong>{{ telemetry.x.toFixed(1) }}</strong>
          </div>
          <div>
            <span>位置 Z / m</span><strong>{{ telemetry.z.toFixed(1) }}</strong>
          </div>
          <div>
            <span>模拟速度</span><strong>{{ telemetry.speed.toFixed(1) }}<small>m/s</small></strong>
          </div>
          <div>
            <span>相对地面</span><strong>{{ selected.altitude }}<small>m</small></strong>
          </div>
        </div>
        <div class="route-progress">
          <span
            >路线进度<strong>{{ Math.round(telemetry.progress * 100) }}%</strong></span
          >
          <div><i :style="{ width: `${telemetry.progress * 100}%` }" /></div>
          <small
            >航向 {{ (((telemetry.heading * 180) / Math.PI + 360) % 360).toFixed(0) }}°<span
              >{{ selected.route.length }} 个预设节点</span
            ></small
          >
        </div>
      </section>
      <section class="hud-panel minimap-panel">
        <div class="panel-heading">
          <span><Map :size="15" />区域总览</span><small>LOCAL COORDINATES</small>
        </div>
        <svg
          class="minimap"
          viewBox="0 0 300 216"
          aria-label="虚构山谷区域与对象路线总览"
          role="img"
        >
          <defs>
            <pattern id="map-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M20 0H0V20" fill="none" stroke="#ffffff08" />
            </pattern>
          </defs>
          <rect width="300" height="216" fill="url(#map-grid)" />
          <path
            d="M45 22Q9 58 48 86T32 179M65 11Q30 56 73 100T61 204M230 2Q194 51 235 97T243 213M255 9Q222 53 263 102T271 211"
            class="map-contour"
          />
          <path :d="riverPath" class="map-river" />
          <path
            v-for="route in miniRoutes.filter((r) => layers[r.team] && layers.routes)"
            :key="route.id"
            :d="route.path"
            :class="['map-route', route.team]"
          />
          <g v-for="unit in miniUnits.filter((u) => layers[u.team])" :key="unit.id">
            <circle
              v-if="unit.id === selectedId"
              :cx="unit.position[0]"
              :cy="unit.position[1]"
              r="8"
              fill="none"
              stroke="#e5f8ff"
              stroke-width=".8"
            />
            <circle
              :cx="unit.position[0]"
              :cy="unit.position[1]"
              r="3"
              :fill="unit.team === 'blue' ? '#5ed4ff' : '#ff7c6b'"
            />
          </g>
          <text x="280" y="21">N ↑</text>
          <text x="12" y="204">示意图 · 非真实地图</text>
        </svg>
      </section>
      <section class="hud-panel event-panel">
        <div class="panel-heading">
          <span><Radio :size="15" />演示日志</span><small>{{ events.length }} EVENTS</small>
        </div>
        <div class="scenario-events">
          <article v-for="event in events.slice(0, 3)" :key="event.time">
            <span>{{ formatScenarioTime(event.time) }}</span>
            <div>
              <strong>{{ event.title }}</strong>
              <p>{{ event.detail }}</p>
            </div>
          </article>
        </div>
      </section>
    </aside>

    <div class="mountain-bottom">
      <nav class="scene-toolbar" aria-label="山地场景工具">
        <button :aria-pressed="panelsVisible" @click="panelsVisible = !panelsVisible">
          <Layers3 :size="15" />{{ panelsVisible ? '隐藏面板' : '显示面板' }}</button
        ><span class="toolbar-divider" /><button
          :aria-pressed="cameraMode === 'overview'"
          @click="chooseCamera('overview')"
        >
          <Mountain :size="15" />总览</button
        ><button :aria-pressed="cameraMode === 'top'" @click="chooseCamera('top')">
          <Scan :size="15" />俯视</button
        ><button :aria-pressed="cameraMode === 'follow'" @click="chooseCamera('follow')">
          <Crosshair :size="15" />跟随
        </button>
      </nav>
      <section class="playback-panel" aria-label="演示时间轴">
        <div class="playback-main">
          <button
            class="play-button"
            :aria-label="paused ? '播放演示' : '暂停演示'"
            @click="togglePause"
          >
            <Play v-if="paused" :size="18" fill="currentColor" /><Pause v-else :size="18" /></button
          ><button class="replay-button" aria-label="重置演示" title="重置演示" @click="reset">
            <RotateCcw :size="16" /></button
          ><span class="playback-time" data-testid="playback-time"
            >{{ formatScenarioTime(time)
            }}<small>/ {{ formatScenarioTime(scenarioDuration) }}</small></span
          >
          <div class="timeline">
            <input
              type="range"
              aria-label="演示进度"
              min="0"
              :max="scenarioDuration"
              step="0.1"
              :value="time"
              @input="seek"
              :style="{ '--progress': `${(time / scenarioDuration) * 100}%` }"
            />
            <div class="timeline-ticks">
              <span>00:00</span><span>00:45</span><span>01:30</span><span>02:15</span
              ><span>03:00</span>
            </div>
          </div>
          <select v-model.number="speed" aria-label="回放速度">
            <option :value="0.5">0.5×</option>
            <option :value="1">1×</option>
            <option :value="2">2×</option>
            <option :value="4">4×</option>
          </select>
        </div>
      </section>
    </div>
    <footer class="screen-footer">
      <span><Radio :size="12" />本地模拟演示<i />6 OBJECTS · 2 TEAMS</span
      ><span class="interaction-help">左键拖动 · 滚轮视高 · 右键转视角 · 点击对象 · 时间轴回看</span
      ><a href="/?view=factory">切换工厂场景 ↗</a>
    </footer>
    <div v-if="screenMessage" class="screen-message" role="status">{{ screenMessage }}</div>
    <dialog ref="guide" class="learning-dialog">
      <button class="icon-button dialog-close" aria-label="关闭演示说明" @click="guide?.close()">
        <X :size="20" /></button
      ><span class="eyebrow">TERRAIN SITUATION LAB</span>
      <h2>从全景到每一个对象</h2>
      <p>
        这是一个以山谷为背景的三维态势可视化原型。场景、目录、坐标和路线进度共享同一个回放时间。
      </p>
      <ol>
        <li>点击目录或场景标注，选择红蓝对象。</li>
        <li>切换总览、俯视和跟随视角；手动拖动会退出跟随。</li>
        <li>暂停、调速或拖动时间轴，回看同一时刻的全体对象。</li>
        <li>通过图层开关隐藏路线、标注、编组或地形。</li>
      </ol>
      <p class="learning-note">
        地形、对象和路线均为本项目生成的演示内容；采用局部虚构坐标，尚未接入真实地图、设备或物理仿真。相近的画面结构已实现，模型和材质精度仍是浏览器原型级别。
      </p>
      <button class="primary-button" @click="guide?.close()">进入场景</button>
    </dialog>
  </div>
</template>
