<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue'
import {
  Anchor,
  Flag,
  Layers3,
  MapPin,
  Maximize,
  Mountain,
  Pause,
  Plane,
  Play,
  Route,
  Square,
  Truck,
  Undo2,
  Users,
  Focus,
  RotateCcw,
  Eye,
  EyeOff,
} from '@lucide/vue'
import {
  atTime,
  catalog,
  coast,
  demo,
  duration,
  bayBounds,
  extendedBounds,
  insideBounds,
  formatTime,
  giveRoute,
  makeTimeline,
  validPoint,
  validSegment,
  type Formation,
  type Kind,
} from './domain/battleBoard'
import type { Point2, Team } from './domain/scenario'
import { createBoardView, type BoardView } from './scene/boardView'
import './board.css'
const icons = { convoy: Truck, walkers: Users, fleet: Anchor, wing: Plane }
const formations = shallowRef<Formation[]>(demo()),
  history = shallowRef<{ formations: Formation[]; expanded: boolean }[]>([])
const expanded = ref(false)
const bounds = computed(() => (expanded.value ? extendedBounds : bayBounds))
const time = ref(0),
  paused = ref(false),
  speed = ref(1),
  selected = ref('B-01'),
  team = ref<Team>('blue'),
  kind = ref<Kind>('convoy'),
  edit = ref<BoardView['edit']>('view'),
  draft = ref<Point2[]>([]),
  hint = ref(''),
  paths = ref(true),
  labels = ref(true),
  effects = ref(true),
  panels = ref(true),
  ready = ref(false),
  fail = ref(false)
const area = ref<HTMLElement>(),
  boardMap = ref<SVGSVGElement>()
let scene: ReturnType<typeof createBoardView> | undefined
const timeline = computed(() => makeTimeline(formations.value)),
  frame = computed(() => timeline.value[Math.floor(time.value)]!),
  chosen = computed(() => formations.value.find((u) => u.id === selected.value)),
  visibleUnits = computed(() => formations.value.filter((u) => u.orders[0]!.at <= time.value)),
  standing = computed(() => visibleUnits.value.filter((u) => frame.value.strength[u.id])),
  contactIds = computed(() => new Set(frame.value.contacts.flatMap((pair) => [pair.a, pair.b]))),
  latestEvents = computed(() => frame.value.events.slice(-5).reverse())
const view = (): BoardView => ({
  formations: formations.value,
  bounds: bounds.value,
  time: time.value,
  frame: frame.value,
  selected: selected.value,
  draft: draft.value,
  edit: edit.value,
  paths: paths.value,
  labels: labels.value,
  effects: effects.value,
})
const available = computed(() => !!frame.value.strength[selected.value])
const canUndo = computed(() => history.value.length > 0)
const landPath = computed(() => {
  const { x, z } = bounds.value
  const shoreline = Array.from({ length: 151 }, (_, i) => {
    const north = -z + (2 * z * i) / 150
    return `${i ? 'L' : 'M'}${coast(north)},${north}`
  }).join(' ')
  return `${shoreline} L${x},${z} L${x},${-z} Z`
})
const markers = computed(() =>
  standing.value.map((u) => ({ id: u.id, team: u.team, p: atTime(u, time.value)! })),
)
const help = computed(
  () =>
    hint.value ||
    (edit.value === 'place'
      ? `点选${kind.value === 'fleet' ? '海面' : kind.value === 'wing' ? '地图' : '陆地'}放置${catalog[kind.value].label}`
      : edit.value === 'route'
        ? `已标记 ${draft.value.length} 个途经点，点击地图继续绘制。`
        : ''),
)
function remember(next: Formation[], nextExpanded = expanded.value) {
  history.value = [
    ...history.value.slice(-29),
    { formations: formations.value, expanded: expanded.value },
  ]
  formations.value = next
  expanded.value = nextExpanded
}
function expandMap() {
  if (expanded.value) return
  remember(formations.value, true)
  scene?.home(true)
  hint.value = '已开放外湾与山地腹地，可在新增区域部署和画线'
}
function cancel() {
  edit.value = 'view'
  draft.value = []
  hint.value = ''
}
function select(id: string) {
  if (edit.value !== 'view') cancel()
  selected.value = id
  hint.value = ''
}
function enter(mode: 'place' | 'route') {
  if (mode === 'route' && !available.value) return
  paused.value = true
  time.value = Math.floor(time.value)
  draft.value = []
  edit.value = mode
  hint.value = ''
}
function point(p: Point2) {
  if (edit.value === 'view') return
  hint.value = ''
  if (!insideBounds(p, bounds.value)) {
    hint.value = expanded.value ? '请选择区域图边界内的位置。' : '位置超出当前地图，可先扩展地图。'
    return
  }
  if (edit.value === 'place') {
    if (formations.value.length >= 32) {
      hint.value = '本场景已达 32 支编队'
      return
    }
    if (!validPoint(kind.value, p, bounds.value)) {
      hint.value =
        kind.value === 'fleet'
          ? '请将舰队放在海面内，避开岸线。'
          : kind.value === 'wing'
            ? '请选择地图边界内的位置。'
            : '请在陆地区域放置地面编队。'
      return
    }
    const prefix = team.value === 'blue' ? 'B' : 'R'
    const number =
      Math.max(
        0,
        ...formations.value
          .filter((u) => u.team === team.value)
          .map((u) => Number(u.id.split('-')[1])),
      ) + 1
    const id = `${prefix}-${String(number).padStart(2, '0')}`
    remember([
      ...formations.value,
      { id, team: team.value, kind: kind.value, orders: [{ at: time.value, points: [p] }] },
    ])
    selected.value = id
    cancel()
    hint.value = `${id} 已放置，可绘制路线`
    return
  }
  const u = chosen.value
  if (!u) return
  const here = atTime(u, time.value)
  if (!here) return
  const previous = draft.value.at(-1) ?? [here.x, here.z]
  if (!validSegment(u.kind, previous, p, bounds.value)) {
    hint.value =
      u.kind === 'fleet'
        ? '这一段经过陆地，请沿海面分段画线。'
        : u.kind === 'wing'
          ? '请选择地图边界内的位置。'
          : '这一段经过海面，请沿陆地分段画线。'
    return
  }
  if (Math.hypot(previous[0] - p[0], previous[1] - p[1]) < 1) {
    hint.value = '请将下一点放远一些'
    return
  }
  draft.value = [...draft.value, p]
}
function finish() {
  const u = chosen.value
  if (!u || edit.value !== 'route' || !draft.value.length) return
  const updated = giveRoute(u, time.value, draft.value, bounds.value)
  if (updated === u) return
  remember(formations.value.map((f) => (f.id === u.id ? updated : f)))
  cancel()
  hint.value = '路线已应用，播放即可查看'
}
function undo() {
  if (edit.value === 'route' && draft.value.length) {
    draft.value = draft.value.slice(0, -1)
    hint.value = ''
    return
  }
  const last = history.value.at(-1)
  if (!last) return
  cancel()
  paused.value = true
  formations.value = last.formations
  if (expanded.value !== last.expanded) {
    expanded.value = last.expanded
    scene?.home()
  }
  history.value = history.value.slice(0, -1)
  if (!formations.value.some((f) => f.id === selected.value))
    selected.value = formations.value[0]?.id ?? ''
  hint.value = '已撤销上一次编排'
}
function seek(value: number) {
  cancel()
  paused.value = true
  time.value = Math.max(0, Math.min(duration, value))
  if (!visibleUnits.value.some((f) => f.id === selected.value))
    selected.value = visibleUnits.value[0]?.id ?? ''
}
function playback() {
  cancel()
  if (time.value >= duration) time.value = 0
  paused.value = !paused.value
  lastTick = performance.now()
}
function nextContact() {
  const next = timeline.value[duration]!.events.find(
    (e) => e.kind === 'contact' && e.time > Math.floor(time.value),
  )
  if (next) seek(next.time)
  else hint.value = '后续没有交锋事件'
}
function resetDemo() {
  remember(demo(), false)
  seek(0)
  selected.value = 'B-01'
  scene?.home()
  hint.value = '已载入预设，可撤销'
}
function mapClick(e: MouseEvent) {
  if (!boardMap.value) return
  const matrix = boardMap.value.getScreenCTM()
  if (!matrix) return
  const cursor = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
  point([cursor.x, cursor.y])
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    hint.value = '可按 F11 进入浏览器全屏'
  }
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    cancel()
    return
  }
  if ((e.target as HTMLElement).closest('button,input,select,a')) return
  if (e.key === 'Enter' && edit.value === 'route') finish()
}
let timer: ReturnType<typeof setInterval> | undefined,
  lastTick = performance.now()
onMounted(() => {
  try {
    scene = createBoardView(area.value!, view, point, select)
    ready.value = true
  } catch (err) {
    fail.value = true
    console.error('海湾三维初始化失败', err)
  }
  paused.value = matchMedia('(prefers-reduced-motion:reduce)').matches
  timer = setInterval(() => {
    const now = performance.now(),
      dt = Math.max(0, Math.min(0.5, (now - lastTick) / 1000))
    lastTick = now
    if (paused.value || document.hidden) return
    time.value = Math.min(duration, time.value + dt * speed.value)
    if (time.value >= duration) paused.value = true
  }, 100)
  window.addEventListener('keydown', key)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  scene?.dispose()
  window.removeEventListener('keydown', key)
})
</script>
<template>
  <main class="board" :class="{ 'board-edit': edit !== 'view' }">
    <div ref="area" class="board-world" data-testid="battle-scene" :data-ready="ready" />
    <div class="board-shade" />
    <header class="board-header">
      <div class="board-brand">
        <Mountain :size="27" />
        <div><b>TWINWORKS</b><small>场景实验室</small></div>
      </div>
      <div class="board-title">
        <h1>雾岬湾 · 联合演习</h1>
        <span>海陆空编队沙盘</span>
      </div>
      <div class="board-actions">
        <button
          @click="panels = !panels"
          :title="panels ? '隐藏面板' : '显示面板'"
          :aria-label="panels ? '隐藏面板' : '显示面板'"
        >
          <Eye v-if="panels" /><EyeOff v-else /></button
        ><button title="切换全屏" aria-label="切换全屏" @click="fullscreen"><Maximize /></button>
      </div>
    </header>
    <aside v-show="panels" class="board-rail board-left" aria-label="编队编辑器">
      <section class="board-card">
        <h2><Flag />部署编队</h2>
        <div class="board-pad">
          <div class="team-switch">
            <button
              v-for="t in ['blue', 'red'] as const"
              :class="t"
              :key="t"
              :aria-pressed="team === t"
              @click="team = t"
            >
              {{ t === 'blue' ? '蓝方' : '红方' }}
            </button>
          </div>
          <div class="unit-picker">
            <button
              v-for="(item, key) in catalog"
              :key="key"
              :aria-pressed="kind === key"
              @click="kind = key"
            >
              <component :is="icons[key]" /><span>{{ item.label }}</span
              ><small>{{ item.domain }}</small>
            </button>
          </div>
          <button class="board-primary" @click="enter('place')"><MapPin />放置编队</button>
        </div>
      </section>
      <section class="board-card roster">
        <h2>
          <Layers3 />场上编队 <small>{{ standing.length }} 支在场</small>
        </h2>
        <div class="squad-list">
          <button
            v-for="u in visibleUnits"
            :key="u.id"
            :class="[u.team, { chosen: selected === u.id, withdrawn: !frame.strength[u.id] }]"
            :aria-pressed="selected === u.id"
            :aria-label="`${u.id} ${catalog[u.kind].label}`"
            @click="select(u.id)"
          >
            <component :is="icons[u.kind]" /><b>{{ u.id }}</b
            ><span>{{ catalog[u.kind].label }}</span
            ><i>{{ !frame.strength[u.id] ? '已退出' : contactIds.has(u.id) ? '交锋' : '' }}</i>
          </button>
        </div>
        <div class="board-pad roster-actions">
          <button :disabled="!available" @click="enter('route')"><Route />绘制路线</button
          ><button :disabled="!available || fail" @click="scene?.follow()"><Focus />跟随</button>
        </div>
      </section>
    </aside>
    <aside v-show="panels" class="board-rail board-right" aria-label="场景信息">
      <section class="board-card">
        <h2>
          <Layers3 />区域总览
          <button class="expand-map" :disabled="expanded" @click="expandMap">
            {{ expanded ? '已扩展' : '扩展地图' }}
          </button>
        </h2>
        <svg
          ref="boardMap"
          class="board-minimap"
          :class="{ editing: edit !== 'view' }"
          data-testid="board-map"
          :viewBox="`${-bounds.x} ${-bounds.z} ${bounds.x * 2} ${bounds.z * 2}`"
          aria-label="海湾全图，编辑时点击放置或添加途经点"
          @click="mapClick"
        >
          <rect
            :x="-bounds.x"
            :y="-bounds.z"
            :width="2 * bounds.x"
            :height="2 * bounds.z"
            fill="#224957"
          />
          <path :d="landPath" fill="#576049" stroke="#a7ab7e" stroke-width="3" />
          <path
            class="map-ridges"
            d="M45 -205Q-30 -106 57 -35T55 190 M90 -205Q10 -116 92 -50T100 205 M195 -205Q282 -130 220 -7T241 205"
          />
          <path
            v-for="u in standing"
            v-show="paths"
            :key="u.id"
            :d="
              (u.orders.filter((o) => o.at <= time).at(-1)?.points ?? [])
                .map((p, i) => `${i ? 'L' : 'M'}${p.join(',')}`)
                .join(' ')
            "
            :stroke="u.team === 'blue' ? '#88eaff' : '#ffad99'"
            class="overview-line"
          />
          <circle
            v-for="m in markers"
            :key="m.id"
            :cx="m.p.x"
            :cy="m.p.z"
            :r="m.id === selected ? 7 : 5"
            :stroke="m.id === selected ? 'white' : 'none'"
            stroke-width="2"
            :fill="m.team === 'blue' ? '#66dfff' : '#ff8a72'"
          />
          <circle v-for="(p, i) in draft" :key="i" :cx="p[0]" :cy="p[1]" r="4" fill="#ffe19c" />
        </svg>
        <div class="map-legend">
          <span><i class="blue" />蓝方</span><span><i class="red" />红方</span
          ><span>{{ expanded ? '雾岬湾全域' : '雾岬湾近岸' }}</span>
        </div>
      </section>
      <section v-if="chosen" class="board-card">
        <h2>
          <component :is="icons[chosen.kind]" />{{ chosen.id }} · {{ catalog[chosen.kind].label }}
        </h2>
        <div class="board-pad strength">
          <span
            >编队状态<b>{{
              !available ? '已退出' : contactIds.has(selected) ? '交锋中' : '就绪'
            }}</b></span
          >
          <div><i :style="{ width: (frame.strength[selected] ?? 0) + '%' }" /></div>
          <small>演习耐久 {{ frame.strength[selected] ?? 0 }} / 100</small>
        </div>
      </section>
      <section class="board-card board-log">
        <h2>
          <Flag />演习事件 <small>{{ frame.contacts.length }} 组交锋中</small>
        </h2>
        <div v-if="!latestEvents.length" class="board-note">尚无接触事件</div>
        <ul v-else>
          <li v-for="(e, i) in latestEvents" :key="i">
            <time>{{ formatTime(e.time) }}</time>{{ e.text }}
          </li>
        </ul>
        <button class="event-jump" @click="nextContact">跳至下一次交锋 →</button>
      </section>
    </aside>
    <div v-if="fail" class="board-error">三维画布无法启动。仍可在右侧区域图放置和画线。</div>
    <div class="board-bottom">
      <div v-if="help" class="editor-prompt" role="status">
        <span>{{ help }}</span><template v-if="edit === 'route'"
          ><button :disabled="!draft.length" @click="undo">撤回点</button
          ><button :disabled="!draft.length" @click="finish">完成路线</button></template
        ><button v-if="edit !== 'view'" @click="cancel">取消</button>
      </div>
      <div class="board-camera">
        <button @click="scene?.home()"><Mountain />全景</button
        ><button @click="scene?.home(true)"><Square />俯视</button><i /><button
          :aria-pressed="paths"
          @click="paths = !paths"
        >
          轨迹</button
        ><button :aria-pressed="labels" @click="labels = !labels">标注</button
        ><button :aria-pressed="effects" @click="effects = !effects">火光烟尘</button>
      </div>
      <div class="board-play">
        <button
          class="play-control"
          @click="playback"
          :aria-label="paused ? '播放演习' : '暂停演习'"
        >
          <Play v-if="paused" /><Pause v-else /></button
        ><time>{{ formatTime(time) }}<small> / 03:00</small></time
        ><input
          aria-label="演习时间"
          type="range"
          min="0"
          :max="duration"
          step="0.1"
          :value="time"
          @input="seek(Number(($event.target as HTMLInputElement).value))"
        /><select v-model.number="speed" aria-label="播放速度">
          <option v-for="s in [0.5, 1, 2, 4]" :key="s" :value="s">{{ s }}×</option></select
        ><button @click="undo" title="撤销编排" aria-label="撤销编排" :disabled="!canUndo">
          <Undo2 /></button
        ><button @click="resetDemo" title="恢复预设" aria-label="恢复预设"><RotateCcw /></button>
      </div>
    </div>
    <footer class="board-footer">
      <span>虚构演习 · 游戏规则</span><span>拖动旋转　右键平移　滚轮缩放</span>
      <div><a href="/?view=valley">山地回放 ↗</a><a href="/?view=factory">工厂场景 ↗</a></div>
    </footer>
  </main>
</template>
