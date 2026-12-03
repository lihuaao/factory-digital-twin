<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import {
  Anchor,
  Flag,
  Truck,
  Plane,
  Users,
  Map,
  Layers,
  Play,
  Pause,
  Expand,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  FolderOpen,
  Undo2,
  Redo2,
  ChevronRight,
  Clock3,
  Landmark,
  Route,
  Focus,
  MapPin,
  X,
  Mountain,
  Compass,
  GitBranch,
} from '@lucide/vue'
import { formationInfo, memberCount, duration, formatTime } from './domain/battleBoard'
import { deploymentType, isDeployment } from './domain/formationCatalog'
import FormationPicker from './components/FormationPicker.vue'
import FormationDetails from './components/FormationDetails.vue'
import {
  preset,
  sideName,
  sides,
  type MatchEvent,
  type Script,
  type Stage,
} from './domain/harborMatch'
import { readScript } from './domain/harborScript'
import type { Point2, Team } from './domain/scenario'
import { useHarbor } from './composables/useHarbor'
import type { BoardView } from './scene/boardView'
import BoardScene from './components/BoardScene.vue'
import HarborMap from './components/HarborMap.vue'
import QuickDeployMenu from './components/QuickDeployMenu.vue'
import './board.css'
import './harbor.css'
const h = useHarbor()
const {
  script,
  baseline,
  saved,
  notice,
  time,
  playing,
  speed,
  selected,
  team,
  kind,
  free,
  mode,
  draft,
  selection,
  template: stampMembers,
  history,
  future,
  match,
  oldMatch,
  difference,
  second,
  frame,
  board,
  places,
  chosen,
  bounds,
} = h
const quickMenu = ref<InstanceType<typeof QuickDeployMenu>>()
const file = ref<HTMLInputElement>(),
  modal = ref<'' | 'maps' | 'library' | 'review'>(''),
  name = ref(script.value.name),
  panels = ref(true),
  paths = ref(true),
  labels = ref(true),
  effects = ref(true),
  sound = ref(false),
  backAvailable = ref(false)
const icons = { convoy: Truck, walkers: Users, fleet: Anchor, wing: Plane }
const stageNames: Record<Stage, string> = {
  sailing: '等待靠港',
  waiting: '码头交接',
  carrying: '运送信标',
  scored: '交付完成',
  lost: '信标退出',
}
const goalText = computed(() => {
  const p = frame.value[team.value]
  if (p.paused) return '此处正在争夺，交接或交付已暂停。'
  return {
    sailing: `引导舰队驶入${places.value[0]!.name}。`,
    waiting: `让车队在${places.value.find((s) => s.id === p.port)?.name}停留三秒接走信标。`,
    carrying: `引导 ${p.carrier} 将信标送往${places.value[1]!.name}。`,
    scored: '已完成交付。时间轴可回看决定比分的时刻。',
    lost: '信标已退出，复制交接前的事件可以再试。',
  }[p.stage]
})
const currentEvents = computed(() =>
    match.value.events.slice(0, frame.value.eventCount).slice(-3).reverse(),
  ),
  last = computed(() => match.value.frames[duration]!),
  originalEnd = computed(() => oldMatch.value?.frames[duration]),
  visible = computed(() => script.value.formations.filter((u) => u.orders[0]!.at <= time.value)),
  enabled = computed(() => h.canEdit(chosen.value) && !!board.value.strength[selected.value])
const mapProps = computed(() => ({
  script: script.value,
  places: places.value,
  time: time.value,
  draft: draft.value,
  selected: selected.value,
  selection: selection.value,
  mode: mode.value,
  paths: paths.value,
  strength: board.value.strength,
}))
const stepLabel = computed(() => {
  const s = frame.value[team.value].stage
  return s === 'sailing' ? 0 : s === 'waiting' ? 1 : s === 'carrying' ? 2 : 3
})
const scoreText = (b: number, r: number) => (b === r ? '平局' : b > r ? '蓝方获胜' : '红方获胜')
const scene = ref<InstanceType<typeof BoardScene>>()
let timer: ReturnType<typeof setInterval> | undefined, audio: AudioContext | undefined
let clockSample = performance.now()
const recentEnds = computed(() =>
  board.value.events.filter((e) => e.kind === 'end' && second.value - e.time < 3),
)
const edgeNotice = computed(() => {
  const last = currentEvents.value.find((e) => e.kind === 'contact' && time.value - e.time < 8)
  const direction = last && scene.value?.screenHint(last.p)
  return direction && last ? { e: last, direction } : null
})
const discrepancy = computed(() => {
  if (difference.value === null || !oldMatch.value) return null
  const from = oldMatch.value.events.filter((e) => e.time === difference.value),
    to = match.value.events.filter((e) => e.time === difference.value)
  return (
    from.find((x) => !to.some((y) => x.text === y.text)) ??
    to.find((y) => !from.some((x) => x.text === y.text)) ??
    from[0] ??
    to[0]
  )
})
function view(): BoardView {
  const clock = playing.value
    ? Math.min(
        duration,
        time.value +
          Math.max(0, Math.min(0.5, (performance.now() - clockSample) / 1000)) * speed.value,
      )
    : time.value
  const tick = Math.floor(clock)
  return {
    bounds: bounds.value,
    formations: script.value.formations,
    time: clock,
    recentEnds: recentEnds.value,
    playing: playing.value,
    frame: match.value.board[tick]!,
    selected: selected.value,
    draft: draft.value,
    edit: mode.value,
    paths: paths.value,
    labels: labels.value,
    effects: effects.value,
    places: places.value,
    matchFrame: match.value.frames[tick]!,
    highlighted: selection.value,
  }
}
function toggle() {
  h.cancel()
  notice.value = ''
  if (time.value >= duration) time.value = 0
  clockSample = performance.now()
  playing.value = !playing.value
}
function show(v: typeof modal.value) {
  playing.value = false
  modal.value = v
  if (v === 'library') name.value = script.value.name
}
function fork(e: MatchEvent) {
  h.fork(e)
  modal.value = ''
  if (e.team && !free.value) team.value = e.team
}
function review() {
  h.seek(duration)
  show('review')
}
function locate(e: MatchEvent) {
  h.seek(e.time)
  scene.value?.locate(e.p)
  backAvailable.value = true
  modal.value = ''
}
function toggleFree() {
  free.value = !free.value
  h.cancel()
}
function clearHint() {
  h.cancel()
  notice.value = ''
}
function seeSite(p: Point2) {
  scene.value?.locate(p)
  backAvailable.value = true
}
function cameraBack() {
  scene.value?.back()
  backAvailable.value = false
}
function nextEvent() {
  const e = match.value.events.find((e) => e.time > second.value)
  if (e) locate(e)
  else review()
}
function switchMap(s: Script) {
  h.load(s)
  name.value = s.name
  modal.value = ''
  backAvailable.value = false
  scene.value?.home()
}
function expandMap() {
  if (!script.value.expanded) {
    h.apply({ ...script.value, expanded: true })
    notice.value = '外湾补给港在 00:45 开放，送往腹地高站额外得一分。'
    scene.value?.home(true)
  }
}
function switchSide(side: Team) {
  team.value = side
  h.cancel()
  h.select(
    script.value.formations.find((u) => u.team === side && !!board.value.strength[u.id])?.id ?? '',
  )
}
function group(ids: string[]) {
  selection.value = ids
  notice.value = `已框选 ${ids.length} 支编队`
}
function mapContext(p: Point2, e: MouseEvent) {
  if (mode.value === 'route') {
    if (draft.value.length) h.finish()
    else notice.value = '先左键添加途经点，再右键完成路线'
    return
  }
  playing.value = false
  quickMenu.value?.open(p, e)
}
function drop(p: Point2, k: string) {
  if (!isDeployment(k)) return
  kind.value = k
  h.startEdit('place')
  h.point(p)
}
function exportFile() {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(script.value, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = `${script.value.name}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function importFile(e: Event) {
  const input = e.target as HTMLInputElement
  try {
    const f = input.files?.[0]
    if (!f) return
    if (f.size > 600000) throw Error('文件超过大小限制')
    switchMap(readScript(await f.text()))
    notice.value = '剧本导入成功'
  } catch (err) {
    notice.value = `导入失败 · ${(err as Error).message}`
  } finally {
    input.value = ''
  }
}
async function toggleSound() {
  if (!sound.value) {
    try {
      audio ??= new AudioContext()
      await audio.resume()
    } catch {
      notice.value = '此浏览器无法启用声音'
      return
    }
  }
  sound.value = !sound.value
}
function cue(e: MatchEvent) {
  if (!audio || !sound.value) return
  const oscillator = audio.createOscillator(),
    gain = audio.createGain(),
    now = audio.currentTime
  oscillator.type = e.kind === 'contact' ? 'triangle' : 'sine'
  oscillator.frequency.setValueAtTime(
    e.kind === 'score' ? 880 : e.kind === 'contact' ? 110 : 440,
    now,
  )
  const distance = scene.value?.distanceTo(e.p) ?? 150
  gain.gain.setValueAtTime(Math.max(0.012, 0.12 / (1 + distance / 65)), now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
  oscillator.connect(gain)
  gain.connect(audio.destination)
  oscillator.onended = () => {
    oscillator.disconnect()
    gain.disconnect()
  }
  oscillator.start()
  oscillator.stop(now + 0.23)
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (modal.value) modal.value = ''
    else h.cancel()
    return
  }
  if ((e.target as HTMLElement)?.closest('input,select,button,textarea,a') || modal.value) return
  if (e.code === 'Space') {
    e.preventDefault()
    toggle()
  }
  if (e.key === 'Enter' && mode.value === 'route') h.finish()
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notice.value = '浏览器可用 F11 切换全屏'
  }
}
watch(playing, (v) => {
  if (!v) h.persist()
})
watch(time, (t, p) => {
  if (playing.value && Math.floor(t) > Math.floor(p)) {
    for (const e of match.value.events) if (e.time > p && e.time <= t) cue(e)
  }
})
onMounted(() => {
  let prev = performance.now()
  timer = setInterval(() => {
    const now = performance.now(),
      delta = Math.min((now - prev) / 1000, 0.5)
    prev = now
    clockSample = now
    if (!playing.value || document.hidden) return
    time.value = Math.min(duration, time.value + delta * speed.value)
    if (time.value >= duration) {
      playing.value = false
      modal.value = 'review'
    }
  }, 90)
  window.addEventListener('keydown', key)
  window.addEventListener('pagehide', h.persist)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  audio?.close()
  h.persist()
  window.removeEventListener('keydown', key)
  window.removeEventListener('pagehide', h.persist)
})
</script>
<template>
  <main class="board harbor" :class="{ 'board-edit': mode !== 'view' }">
    <BoardScene
      ref="scene"
      :read="view"
      data-testid="harbor-scene"
      @point="h.point"
      @select="h.select"
      @map-context="mapContext"
    />
    <div class="board-shade" />
    <header class="harbor-head">
      <div class="harbor-identity">
        <div class="harbor-emblem"><Anchor /></div>
        <div>
          <small>TWINWORKS / 港湾剧本</small>
          <h1>{{ script.name }}</h1>
        </div>
      </div>
      <div class="harbor-score" aria-label="当前比分">
        <span class="blue"
          >蓝方 <b>{{ frame.blue.score }}</b></span
        ><i>∶</i
        ><span class="red"
          ><b>{{ frame.red.score }}</b> 红方</span
        >
      </div>
      <nav>
        <a class="base-mode-link" href="/?view=skirmish">即时对战 ↗</a>
        <a class="base-mode-link" href="/?view=base">基地争夺 ↗</a>
        <button @click="show('library')"><FolderOpen />剧本库</button
        ><button @click="show('review')"><GitBranch />复盘</button
        ><button @click="panels = !panels" :aria-label="panels ? '隐藏面板' : '显示面板'">
          <Eye v-if="panels" /><EyeOff v-else /></button
        ><button aria-label="切换全屏" @click="fullscreen"><Expand /></button>
      </nav>
    </header>
    <aside v-show="panels" class="harbor-rail left">
      <section class="harbor-card objective">
        <div class="card-title">
          <Flag />当前任务 <small>{{ free ? '双边自由编排' : '单人挑战' }}</small>
        </div>
        <p class="stage-name">{{ stageNames[frame[team].stage] }}</p>
        <p class="goal-text">{{ goalText }}</p>
        <small class="score-rule">首队交付得 2 分，次队得 1 分。</small>
        <div class="step-track">
          <span
            v-for="(s, i) in ['靠港', '交接', '运送', '交付']"
            :key="s"
            :class="{ active: i <= stepLabel }"
            >{{ s }}</span
          >
        </div>
      </section>
      <section class="harbor-card">
        <div class="card-title">
          <Layers />编队 <small>{{ visible.length }} 支已部署</small>
        </div>
        <div class="hs-switch">
          <button
            v-for="t in sides"
            :key="t"
            :class="t"
            :aria-pressed="team === t"
            @click="switchSide(t)"
          >
            {{ sideName[t] }}</button><button :aria-pressed="free" @click="toggleFree">
            自由编排
          </button>
        </div>
        <div class="harbor-roster">
          <button
            v-for="u in visible"
            :key="u.id"
            :aria-pressed="selected === u.id"
            :class="u.team"
            @click="h.select(u.id)"
          >
            <component :is="icons[u.kind]" /><b>{{ u.id }}</b
            >{{ formationInfo(u).label
            }}<small
              >{{
                !board.strength[u.id]
                  ? '退出'
                  : frame[u.team].carrier === u.id && frame[u.team].stage === 'carrying'
                    ? '携标'
                    : ''
              }}
              {{ memberCount(u, board.strength[u.id]) }}/{{ formationInfo(u).count }}</small
            >
          </button>
        </div>
        <div class="hs-actions">
          <button :disabled="!enabled" @click="h.startEdit('route')"><Route />编辑路线</button
          ><button :disabled="!chosen || !board.strength[selected]" @click="scene?.follow()">
            <Focus />跟随
          </button>
        </div>
      </section>
      <section class="harbor-card">
        <div class="card-title"><MapPin />部署编队</div>
        <div class="harbor-kinds"><FormationPicker v-model="kind" /></div>
        <button class="primary block" @click="h.startEdit('place')">
          放置{{ formationInfo(deploymentType(kind)).label }}
        </button>
      </section>
    </aside>
    <aside v-show="panels" class="harbor-rail right">
      <section v-if="chosen?.profile" class="harbor-card">
        <FormationDetails
          :unit="chosen"
          :strength="board.strength[selected] ?? 0"
          :support="board.support?.[selected]"
        />
      </section>
      <section class="harbor-card">
        <div class="card-title">
          <Compass />区域总览 <button @click="show('maps')">展开地图 ↗</button>
        </div>
        <HarborMap
          v-bind="mapProps"
          @map-context="mapContext"
          @point="h.point"
          @select="h.select"
          @move="h.moveNode"
          @drop="drop"
        />
        <div class="map-bottom">
          <span>◆ 地标　<span class="blue">● 蓝方</span>　<span class="red">● 红方</span></span
          ><button :disabled="script.expanded" @click="expandMap">
            {{ script.expanded ? '全域已开放' : '扩展地图' }}
          </button>
        </div>
      </section>
      <section class="harbor-card">
        <div class="card-title"><Landmark />区域状态</div>
        <button class="site-row" v-for="s in places" :key="s.id" @click="seeSite(s.p)">
          <span>◇</span>{{ s.name
          }}<small>{{
            s.id === 'cove'
              ? time <= frame[team].until
                ? '开放'
                : '等待浮标'
              : s.id === 'outer' && time < 45
                ? '00:45 涨潮'
                : s.type === 'station' && frame.contested
                  ? '争夺中'
                  : s.type === 'port' &&
                      sides.some((t) => frame[t].port === s.id && frame[t].paused)
                    ? '交接暂停'
                    : s.type === 'station'
                      ? '交付点'
                      : s.type === 'buoy'
                        ? '空中激活'
                        : '交接点'
          }}</small>
        </button>
      </section>
      <section class="harbor-card">
        <div class="card-title"><Clock3 />现场事件</div>
        <p v-if="!currentEvents.length" class="goal-text">等待舰队进入港区</p>
        <button
          v-for="e in currentEvents"
          :key="e.time + e.text"
          class="site-row event-row"
          @click="locate(e)"
        >
          <time>{{ formatTime(e.time) }}</time>{{ e.text }} <ChevronRight /></button
        ><button class="text-action" @click="nextEvent">定位下一事件 →</button>
      </section>
    </aside>
    <div class="harbor-controls">
      <div v-if="mode !== 'view' || notice" class="harbor-msg" role="status">
        {{ notice }}
        <template v-if="mode === 'route'"
          ><button @click="draft = draft.slice(0, -1)" :disabled="!draft.length">撤回点</button
          ><button @click="h.finish" :disabled="!draft.length">完成路线</button></template
        ><button aria-label="关闭提示" @click="clearHint">×</button>
      </div>
      <button v-if="edgeNotice" class="harbor-msg" @click="locate(edgeNotice.e)">
        {{ edgeNotice.direction }}有交锋 · 查看现场 ↗
      </button>
      <div class="camera-bar">
        <button @click="scene?.home()"><Mountain />全景</button
        ><button @click="scene?.home(true)"><Map />俯视</button
        ><button v-if="backAvailable" @click="cameraBack">返回镜头</button><i /><button
          :aria-pressed="paths"
          @click="paths = !paths"
        >
          路线</button
        ><button :aria-pressed="labels" @click="labels = !labels">标注</button
        ><button :aria-pressed="effects" @click="effects = !effects">烟尘</button
        ><button :aria-label="sound ? '关闭音效' : '开启音效'" @click="toggleSound">
          <Volume2 v-if="sound" /><VolumeX v-else />
        </button>
      </div>
      <div class="time-bar">
        <button class="primary" :aria-label="playing ? '暂停剧本' : '播放剧本'" @click="toggle">
          <Pause v-if="playing" /><Play v-else /></button
        ><time>{{ formatTime(time) }} <small>/ 03:00</small></time
        ><input
          type="range"
          aria-label="剧本时间"
          min="0"
          max="180"
          step="0.1"
          :value="time"
          @input="h.seek(Number(($event.target as HTMLInputElement).value))"
        /><select aria-label="播放倍速" v-model="speed">
          <option v-for="v in [0.5, 1, 2, 4]" :key="v" :value="v">{{ v }}×</option></select
        ><button aria-label="撤销" :disabled="!history.length" @click="h.undo()"><Undo2 /></button
        ><button aria-label="重做" :disabled="!future.length" @click="h.undo(true)">
          <Redo2 /></button
        ><button @click="review">看结算</button>
      </div>
    </div>
    <footer class="harbor-footer">
      <span>雾岬湾 · 虚构演习</span><span>左拖地图　滚轮视高　右拖转视角　右键单击部署</span>
      <div>
        <a href="/?view=board">自由沙盘 ↗</a><a href="/?view=valley">山地回放 ↗</a
        ><a href="/?view=factory">工厂 ↗</a>
      </div>
    </footer>
    <div class="harbor-scrim" v-if="modal" @click.self="modal = ''" @keydown.esc="modal = ''">
      <section
        role="dialog"
        aria-modal="true"
        :aria-label="modal === 'review' ? '事件复盘' : modal === 'library' ? '剧本库' : '大地图'"
        class="harbor-dialog"
        :class="modal"
      >
        <div class="dialog-title">
          <div>
            <small>{{ script.name }}</small>
            <h2>
              {{ modal === 'review' ? '事件复盘' : modal === 'library' ? '剧本库' : '编排地图' }}
            </h2>
          </div>
          <button aria-label="关闭窗口" @click="modal = ''"><X /></button>
        </div>
        <template v-if="modal === 'maps'"
          ><div class="large-map-wrap">
            <HarborMap
              v-bind="mapProps"
              large
              @map-context="mapContext"
              @point="h.point"
              @select="h.select"
              @group="group"
              @move="h.moveNode"
              @relocate="h.relocate"
              @drop="drop"
            />
          </div>
          <p class="subtle">
            右键选择兵种并画线。Shift 拖框多选，部署时可拖动编队，画线时可拖动金色节点。
          </p>
          <div class="dialog-tools">
            <button @click="h.startEdit('route')" :disabled="!enabled">编辑所选路线</button
            ><button v-if="mode === 'route'" @click="h.finish" :disabled="!draft.length">
              完成地图路线</button
            ><button @click="h.stamp" :disabled="!selection.length">记为编队模板</button
            ><button @click="h.startEdit('place', true)" :disabled="!stampMembers.length">
              放置模板</button
            ><button :disabled="script.expanded" @click="expandMap">扩展区域</button>
          </div></template
        >
        <template v-else-if="modal === 'library'"
          ><h3>内置剧本</h3>
          <div class="preset-grid">
            <button @click="switchMap(preset())">
              <Anchor /><b>雾岬港争夺</b><small>近岸码头 · 山口接力</small></button
            ><button @click="switchMap(preset('headland'))">
              <Mountain /><b>东岬潮声</b><small>全域地图 · 潮汐泊位</small>
            </button>
          </div>
          <h3>本机存档</h3>
          <div class="dialog-tools">
            <input aria-label="存档名称" v-model="name" maxlength="60" /><button
              class="primary"
              @click="h.save(name)"
            >
              保存当前剧本
            </button>
          </div>
          <button class="save-row" v-for="s in saved" :key="s.name" @click="switchMap(s)">
            {{ s.name }}<span>载入 →</span>
          </button>
          <div class="dialog-tools files">
            <button @click="exportFile">导出 JSON</button
            ><button @click="file?.click()">导入 JSON</button
            ><input
              ref="file"
              type="file"
              hidden
              accept=".json,application/json"
              aria-label="导入剧本文件"
              @change="importFile"
            /></div
        ></template>
        <template v-else
          ><div class="result-banner">
            <div>
              <small>03:00 · 终场推演</small>
              <h3>{{ scoreText(last.blue.score, last.red.score) }}</h3>
            </div>
            <strong>{{ last.blue.score }} ∶ {{ last.red.score }}</strong>
          </div>
          <table class="comparison">
            <thead>
              <tr>
                <th>方案</th>
                <th>蓝方交接 / 得分</th>
                <th>红方交接 / 得分</th>
                <th>终场</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in [
                  { label: '本局', end: last, run: match },
                  ...(originalEnd && oldMatch
                    ? [{ label: '原局', end: originalEnd, run: oldMatch }]
                    : []),
                ]"
                :key="row.label"
              >
                <th>{{ row.label }}</th>
                <td v-for="t in sides" :key="t">
                  {{
                    row.run.events.find((e) => e.team === t && e.kind === 'handoff')
                      ? formatTime(
                          row.run.events.find((e) => e.team === t && e.kind === 'handoff')!.time,
                        )
                      : '—'
                  }}
                  / {{ row.end[t].firstScore !== null ? formatTime(row.end[t].firstScore!) : '—' }}
                </td>
                <td>{{ row.end.blue.score }} ∶ {{ row.end.red.score }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="baseline" class="subtle">
            {{
              difference === null
                ? '两局事件仍然一致'
                : `两局首次事件分歧 ${formatTime(difference)}`
            }}
          </p>
          <button v-if="discrepancy" class="diff-event" @click="locate(discrepancy)">
            查看分歧位置 · {{ discrepancy.text }} ↗
          </button>
          <h3>事件时间线</h3>
          <div class="review-list">
            <div v-for="e in match.events" :key="e.time + e.text">
              <time>{{ formatTime(e.time) }}</time><span>{{ e.text }}</span
              ><button @click="locate(e)">回看</button
              ><button :aria-label="`从 ${formatTime(e.time)} ${e.text} 复制`" @click="fork(e)">
                从此复制
              </button>
            </div>
          </div></template
        >
        <p v-if="notice && modal !== 'review'" role="status" class="subtle">{{ notice }}</p>
      </section>
    </div>
    <Teleport :key="modal" defer to=".harbor-dialog.maps" :disabled="modal !== 'maps'">
      <QuickDeployMenu
        v-if="!modal || modal === 'maps'"
        ref="quickMenu"
        :bounds="bounds"
        :team="team"
        :full="script.formations.length >= 32"
        @choose="h.placeAndRoute"
      />
    </Teleport>
  </main>
</template>
