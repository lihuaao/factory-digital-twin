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
  formationInfo,
  memberCount,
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
} from './domain/battleBoard'
import type { Point2, Team } from './domain/scenario'
import type { BoardView } from './scene/boardView'
import BoardScene from './components/BoardScene.vue'
import { useMapStroke, svgPoint } from './composables/routeStroke'
import QuickDeployMenu from './components/QuickDeployMenu.vue'
import FormationPicker from './components/FormationPicker.vue'
import FormationDetails from './components/FormationDetails.vue'
import ResourceConstruction from './components/ResourceConstruction.vue'
import { constructionQuote, formatCost } from './domain/constructionEconomy'
import { deploymentType, type Deployment } from './domain/formationCatalog'
import {
  baseDemo,
  startingSites,
  facilityName,
  occupancyName,
  type BaseSite,
  type Facility,
} from './domain/baseMatch'
import { addFacility, createFieldPlayback, type RouteCommand } from './domain/fieldSimulation'
import {
  isFacilityBuild,
  moveFacility,
  type FacilityOrder,
  type FacilityMove,
} from './domain/facilityOrders'
import { recipes, type FactoryCommand } from './domain/fieldProduction'
import { holdCapacity, minerPhase } from './domain/oreEconomy'
import { facilityGlyph } from './scene/baseSites'
import { bandEdge, biomes, biomeColors, fieldBounds, mapNames } from './domain/fieldMaps'
import './board.css'
const baseMode = new URLSearchParams(location.search).get('view') === 'base'
const world = baseMode ? fieldBounds(new URLSearchParams(location.search).get('map')) : undefined
const mapChoice = ref<keyof typeof mapNames>(world?.map ?? 'bay')
const initialUnits = () => (baseMode ? baseDemo(world) : demo())
const mapBases = startingSites(world ?? bayBounds).filter((s) => s.kind === 'hq')
const icons = { convoy: Truck, walkers: Users, fleet: Anchor, wing: Plane }
const formations = shallowRef<Formation[]>(initialUnits()),
  extraSites = shallowRef<FacilityOrder[]>([]),
  commands = shallowRef<RouteCommand[]>([]),
  factoryCommands = shallowRef<FactoryCommand[]>([]),
  rallyTool = ref<string>(),
  facilityTool = ref<Facility>(),
  movingSite = ref<string>(),
  history = shallowRef<
    {
      formations: Formation[]
      expanded: boolean
      sites: FacilityOrder[]
      routes: RouteCommand[]
      factory: FactoryCommand[]
    }[]
  >([])
const expanded = ref(false)
const bounds = computed(() => world ?? (expanded.value ? extendedBounds : bayBounds))
const time = ref(0),
  paused = ref(false),
  speed = ref(1),
  selected = ref('B-01'),
  team = ref<Team>('blue'),
  kind = ref<Deployment>('convoy'),
  edit = ref<BoardView['edit']>('view'),
  draft = ref<Point2[]>([]),
  hint = ref(''),
  paths = ref(true),
  labels = ref(true),
  effects = ref(true),
  panels = ref(true)
const quickMenu = ref<InstanceType<typeof QuickDeployMenu>>()
const boardMap = ref<SVGSVGElement>()
const scene = ref<InstanceType<typeof BoardScene>>()
const sampler = computed(() =>
  baseMode
    ? createFieldPlayback(
        formations.value,
        extraSites.value,
        commands.value,
        bounds.value,
        factoryCommands.value,
      )
    : undefined,
)
const snapshot = shallowRef(sampler.value?.(0))
const end = ref<{ at: number; reason: 'manual' | 'base' } | null>(null)
const furthest = ref(0)
// 进行中的时间轴多留一分钟供快进，播放跨过该刻度时自动延长。
const limit = computed(() =>
  baseMode ? (end.value?.at ?? (Math.floor(furthest.value / 60) + 1) * 60) : duration,
)
const actors = computed(() => snapshot.value?.units ?? formations.value),
  timeline = computed(() => makeTimeline(formations.value)),
  baseFrame = computed(() => snapshot.value?.field),
  frame = computed(() => snapshot.value?.board ?? timeline.value[Math.floor(time.value)]!),
  chosen = computed(() => actors.value.find((u) => u.id === selected.value)),
  visibleUnits = computed(() => actors.value.filter((u) => u.orders[0]!.at <= time.value)),
  standing = computed(() => visibleUnits.value.filter((u) => frame.value.strength[u.id])),
  contactIds = computed(() => new Set(frame.value.contacts.flatMap((pair) => [pair.a, pair.b]))),
  latestEvents = computed(() => frame.value.events.slice(-5).reverse())
const view = (): BoardView => ({
  formations: actors.value,
  playing: !paused.value,
  base: baseFrame.value,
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
const canUndo = computed(() => !end.value && history.value.length > 0)
const full = computed(() =>
  baseMode ? standing.value.length >= 32 : formations.value.length >= 32,
)
function setClock(value: number) {
  const requested = Math.max(0, Math.min(value, baseMode ? (end.value?.at ?? Infinity) : duration))
  const sample = sampler.value?.(requested)
  if (sample) {
    snapshot.value = sample
    if (sample.field.winner && !end.value) {
      end.value = { at: sample.second, reason: 'base' }
      cancel()
    }
  }
  time.value = Math.min(requested, end.value?.at ?? Infinity)
  furthest.value = Math.max(furthest.value, time.value)
  if (time.value >= (baseMode ? (end.value?.at ?? Infinity) : duration)) paused.value = true
}
function endMatch() {
  if (end.value) return
  cancel()
  paused.value = true
  end.value = { at: time.value, reason: 'manual' }
}
const landPath = computed(() => {
  const { x, z } = bounds.value
  const shoreline = Array.from({ length: 151 }, (_, i) => {
    const north = -z + (2 * z * i) / 150
    return `${i ? 'L' : 'M'}${coast(north, bounds.value)},${north}`
  }).join(' ')
  return `${shoreline} L${x},${z} L${x},${-z} Z`
})
const symbolScale = world ? world.x / 460 : 1
const bands =
  world?.map === 'mixed'
    ? biomes.map((biome, i) => {
        const xs = Array.from({ length: 65 }, (_, n) => world.x * (n / 32 - 1))
        const top = xs.map((x) => [x, i === 0 ? -world.z : bandEdge(i, x, world)])
        const bottom = xs
          .reverse()
          .map((x) => [x, i === biomes.length - 1 ? world.z : bandEdge(i + 1, x, world)])
        const center: Point2 = [0, (i * 0.4 - 0.8) * world.z]
        return { biome, center, points: [...top, ...bottom].map((p) => p.join(',')).join(' ') }
      })
    : []
const markers = computed(() =>
  standing.value.map((u) => ({ id: u.id, team: u.team, p: atTime(u, time.value, bounds.value)! })),
)
const help = computed(
  () =>
    hint.value ||
    (edit.value === 'place'
      ? `点选${deploymentType(kind.value).kind === 'fleet' ? '海面' : deploymentType(kind.value).kind === 'wing' ? '地图' : '陆地'}放置${formationInfo(deploymentType(kind.value)).label}`
      : edit.value === 'route'
        ? `已标记 ${draft.value.length} 个途经点，按住左键拖动画线，右键完成路线。`
        : ''),
)
function remember(
  next: Formation[],
  nextExpanded = expanded.value,
  sites = extraSites.value,
  routes = commands.value,
  factory = factoryCommands.value,
) {
  history.value = [
    ...history.value.slice(-29),
    {
      formations: formations.value,
      expanded: expanded.value,
      sites: extraSites.value,
      routes: commands.value,
      factory: factoryCommands.value,
    },
  ]
  extraSites.value = sites
  factoryCommands.value = factory
  commands.value = routes
  formations.value = next
  expanded.value = nextExpanded
  setClock(time.value)
}
function expandMap() {
  if (world || expanded.value || end.value) return
  remember(formations.value, true)
  scene.value?.home(true)
  hint.value = '已开放外湾与山地腹地，可在新增区域部署和画线'
}
function cancel() {
  movingSite.value = undefined
  rallyTool.value = undefined
  facilityTool.value = undefined
  edit.value = 'view'
  draft.value = []
  hint.value = ''
}
function select(id: string) {
  if (edit.value !== 'view') cancel()
  selected.value = id
  scene.value?.inspectUnit(id)
  hint.value = ''
}
function changeTeam(side: Team) {
  cancel()
  team.value = side
}
function enter(mode: 'place' | 'route') {
  if (end.value) return
  movingSite.value = undefined
  rallyTool.value = undefined
  facilityTool.value = undefined
  if (mode === 'route' && !available.value) return
  paused.value = true
  time.value = Math.floor(time.value)
  draft.value = []
  edit.value = mode
  hint.value = ''
}
function place(p: Point2) {
  if (end.value) return
  if (full.value) {
    hint.value = '本场景已达 32 支编队'
    return
  }
  const type = deploymentType(kind.value)
  if (!validPoint(type.kind, p, bounds.value)) {
    hint.value =
      type.kind === 'fleet'
        ? '请将舰队放在海面内，避开岸线。'
        : type.kind === 'wing'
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
    { id, team: team.value, ...type, orders: [{ at: time.value, points: [p] }] },
  ])
  selected.value = id
  cancel()
  hint.value = `${id} 已放置，可绘制路线`
  return true
}
function placeAndRoute(p: Point2, k: Deployment) {
  kind.value = k
  enter('place')
  if (place(p)) enter('route')
}
function mapContext(p: Point2, e: MouseEvent) {
  if (end.value) return
  if (edit.value === 'route') {
    if (draft.value.length) finish()
    else hint.value = '按住左键拖动画线，或点击添加途经点'
    return
  }
  if (!baseMode) paused.value = true
  quickMenu.value?.open(p, e)
}
function startFacility(kind: Facility) {
  if (end.value) return
  const quote =
    baseFrame.value && constructionQuote(baseFrame.value.economy, kind, team.value, time.value)
  if (!quote || quote.reason) {
    hint.value = quote?.reason ?? '尚未进入基地建设'
    return
  }
  cancel()
  edit.value = 'place'
  facilityTool.value = kind
  hint.value = `点击陆地布置${facilityName[kind]} · ${formatCost(quote.cost)}`
}
function buildFacility(p: Point2, kind: Facility) {
  if (end.value) return
  try {
    const quote =
      baseFrame.value && constructionQuote(baseFrame.value.economy, kind, team.value, time.value)
    if (!quote || quote.reason) throw Error(quote?.reason ?? '尚未进入基地建设')
    const at = Math.floor(time.value)
    const kept = extraSites.value.filter((s) => s.at <= at)
    const built = new Set(kept.filter(isFacilityBuild).map((s) => s.id))
    const site = addFacility(
      baseFrame.value!.sites.filter((s) => built.has(s.id)),
      kind,
      team.value,
      p,
      at,
      bounds.value,
      baseFrame.value!.sites.filter((s) => !built.has(s.id)),
    )
    remember(
      formations.value,
      expanded.value,
      [...kept, site],
      commands.value.filter((c) => c.at <= at),
      factoryCommands.value.filter((c) => c.at <= at),
    )
    if (!baseFrame.value?.sites.some((s) => s.id === site.id))
      throw Error('建设未通过资源或位置校验')
    cancel()
    hint.value = `${site.name} 已布置`
  } catch (error) {
    hint.value = (error as Error).message
  }
}
function startFacilityMove(site: BaseSite) {
  if (end.value || site.team !== team.value || site.kind === 'hq') return
  enter('place')
  movingSite.value = site.id
  hint.value = `正在搬移${site.name}，点击地图新位置；Esc 取消。`
}
function orderFactory(command: FactoryCommand) {
  if (end.value) return
  remember(formations.value, expanded.value, extraSites.value, commands.value, [
    ...factoryCommands.value,
    command,
  ])
}
function startRally(site: BaseSite) {
  enter('place')
  rallyTool.value = site.id
  hint.value = `点击陆地设置${site.name}的集结点`
}
function point(p: Point2) {
  if (movingSite.value && baseFrame.value && !end.value) {
    try {
      const at = Math.floor(time.value)
      const order: FacilityMove = {
        action: 'move',
        site: movingSite.value,
        team: team.value,
        p,
        at,
      }
      moveFacility(baseFrame.value.sites, order, bounds.value)
      const name = baseFrame.value.sites.find((s) => s.id === order.site)!.name
      remember(
        formations.value,
        expanded.value,
        [...extraSites.value.filter((s) => s.at <= at), order],
        commands.value.filter((c) => c.at <= at),
        factoryCommands.value.filter((c) => c.at <= at),
      )
      cancel()
      hint.value = `${name}已搬移，生产进度保留，不扣资源。`
    } catch (error) {
      hint.value = (error as Error).message
    }
    return
  }
  if (rallyTool.value) {
    const site = baseFrame.value?.sites.find((s) => s.id === rallyTool.value)
    if (!site || !validSegment('convoy', site.p, p, bounds.value)) {
      hint.value = '请选择从厂区可直接抵达的陆地'
      return
    }
    orderFactory({ action: 'rally', site: site.id, point: p, at: Math.floor(time.value) })
    cancel()
    hint.value = `${site.name}集结点已设置`
    return
  }
  if (facilityTool.value) {
    buildFacility(p, facilityTool.value)
    return
  }
  if (edit.value === 'view') return
  hint.value = ''
  if (!insideBounds(p, bounds.value)) {
    hint.value =
      world || expanded.value ? '请选择区域图边界内的位置。' : '位置超出当前地图，可先扩展地图。'
    return
  }
  if (edit.value === 'place') {
    place(p)
    return
  }
  const u = chosen.value
  if (!u) return
  const here = atTime(u, time.value, bounds.value)
  if (!here) return
  if (draft.value.length >= 127) {
    hint.value = '路线最多支持 127 个途经点'
    return
  }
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
  if (baseMode) {
    const earlier = commands.value.filter((c) => c.unit !== u.id || c.at < time.value)
    remember(formations.value, expanded.value, extraSites.value, [
      ...earlier,
      { unit: u.id, at: time.value, points: [...draft.value] },
    ])
  } else remember(formations.value.map((f) => (f.id === u.id ? updated : f)))
  cancel()
  hint.value = '路线已应用，播放即可查看'
}
function undo() {
  if (end.value) return
  if (edit.value === 'route' && draft.value.length) {
    draft.value = draft.value.slice(0, -1)
    hint.value = ''
    return
  }
  const last = history.value.at(-1)
  if (!last) return
  cancel()
  paused.value = true
  extraSites.value = last.sites
  factoryCommands.value = last.factory
  commands.value = last.routes
  formations.value = last.formations
  if (expanded.value !== last.expanded) {
    expanded.value = last.expanded
    scene.value?.home()
  }
  setClock(time.value)
  history.value = history.value.slice(0, -1)
  if (!visibleUnits.value.some((f) => f.id === selected.value))
    selected.value = formations.value[0]?.id ?? ''
  hint.value = '已撤销上一次编排'
}
function seek(value: number) {
  cancel()
  paused.value = true
  setClock(value)
  if (!visibleUnits.value.some((f) => f.id === selected.value))
    selected.value = visibleUnits.value[0]?.id ?? ''
}
function playback() {
  if (!facilityTool.value) cancel()
  if (baseMode && end.value && time.value >= end.value.at) return
  if (!baseMode && time.value >= duration) setClock(0)
  paused.value = !paused.value
  lastTick = performance.now()
}
function nextContact() {
  if (sampler.value) {
    const from = Math.floor(time.value) + 1
    const until = Math.min(from + 59, end.value?.at ?? Infinity)
    for (let second = from; second <= until; second++) {
      const preview = sampler.value(second)
      if (preview.board.events.some((e) => e.kind === 'contact' && e.time === second)) {
        seek(second)
        return
      }
      if (preview.field.winner) break
    }
    hint.value = '随后一分钟内暂无新的交锋'
    return
  }
  const next = timeline.value[limit.value]!.events.find(
    (e) => e.kind === 'contact' && e.time > Math.floor(time.value),
  )
  if (next) seek(next.time)
  else hint.value = '后续没有交锋事件'
}
function resetDemo() {
  if (baseMode) {
    formations.value = initialUnits()
    expanded.value = false
    factoryCommands.value = []
    commands.value = []
    extraSites.value = []
    history.value = []
    end.value = null
    furthest.value = 0
  } else remember(initialUnits(), false, [], [])
  seek(0)
  selected.value = 'B-01'
  scene.value?.home()
  hint.value = baseMode ? '新对局已就绪' : '已载入预设，可撤销'
}
useMapStroke(boardMap, () => edit.value === 'route', point)
function mapClick(e: MouseEvent) {
  if (!boardMap.value) return
  const p = svgPoint(boardMap.value, e)
  if (e.type === 'contextmenu') mapContext(p, e)
  else if (world && edit.value === 'view') scene.value?.locate(p)
  else point(p)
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
  paused.value = matchMedia('(prefers-reduced-motion:reduce)').matches
  timer = setInterval(() => {
    const now = performance.now(),
      dt = Math.max(0, Math.min(0.5, (now - lastTick) / 1000))
    lastTick = now
    if (paused.value || document.hidden) return
    setClock(time.value + dt * speed.value)
  }, 100)
  window.addEventListener('keydown', key)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  window.removeEventListener('keydown', key)
})
</script>
<template>
  <main class="board" :class="{ 'board-edit': edit !== 'view' }">
    <BoardScene
      ref="scene"
      :read="view"
      data-testid="battle-scene"
      @point="point"
      @select="select"
      @map-context="mapContext"
    />
    <div class="board-shade" />
    <header class="board-header">
      <div class="board-brand">
        <Mountain :size="27" />
        <div><b>TWINWORKS</b><small>场景实验室</small></div>
      </div>
      <div class="board-title">
        <h1>
          {{ baseMode ? mapNames[world?.map ?? 'bay'] + ' · 基地争夺' : '雾岬湾 · 联合演习' }}
        </h1>
        <span>{{ baseMode ? '自主出兵 · 持续沙盘' : '海陆空编队沙盘' }}</span>
      </div>
      <div class="board-actions">
        <a class="base-mode-link" :href="`/?view=skirmish&map=${world?.map ?? 'bay'}`"
          >即时对战 ↗</a
        >
        <a class="base-mode-link" :href="baseMode ? '/?view=harbor' : '/?view=base'"
          >{{ baseMode ? '港湾剧本' : '基地争夺' }} ↗</a
        >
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
      <section v-if="baseFrame" class="board-card base-score" aria-label="基地战况">
        <h2>
          <Flag />基地战况
          <small v-if="end?.reason === 'manual'">已手动结束 · {{ formatTime(end.at) }}</small>
          <small v-else-if="baseFrame.winner">{{
            baseFrame.winner === 'draw' ? '平局' : occupancyName[baseFrame.winner] + '胜利'
          }}</small>
        </h2>
        <div class="board-pad">
          <div v-for="side in ['blue', 'red'] as const" :key="side" class="base-row">
            <button @click="scene?.locate(mapBases.find((s) => s.team === side)!.p)">
              {{ occupancyName[side] }}大本营
            </button>
            <b>耐久 {{ baseFrame.hp[side] }}</b
            ><span>物资 {{ baseFrame.supply[side] }}</span>
          </div>
          <details class="field-facilities">
            <summary>场上设施 · {{ baseFrame.sites.length }} 处</summary>
            <div
              v-for="d in baseFrame.sites.filter((s) => s.kind !== 'hq')"
              :key="d.id"
              class="base-row"
            >
              <button @click="scene?.locateSite(d.id)">{{ d.name }}</button><span>{{
                baseFrame.economy.production[d.id] ??
                baseFrame.lines[d.id]?.status ??
                occupancyName[baseFrame.occupancy[d.id]!]
              }}</span>
            </div>
          </details>
          <ResourceConstruction
            :economy="baseFrame.economy"
            :team="team"
            :time="time"
            :supply="baseFrame.supply[team]"
            :sites="baseFrame.sites"
            :selected="facilityTool"
            :moving-site="movingSite"
            :disabled="!!end"
            @build="startFacility"
            @move="startFacilityMove"
            @cancel-move="cancel"
            @locate="scene?.locateSite($event.id)"
          />
          <details class="field-facilities" open>
            <summary>采矿与生产 · {{ occupancyName[team] }}</summary>
            <template v-for="site in baseFrame.sites.filter((s) => s.team === team)" :key="site.id">
              <div v-if="baseFrame.miners[site.id]" class="base-row">
                <button @click="scene?.locate(baseFrame.miners[site.id]!.p)">
                  {{ site.name }}矿车
                </button>
                <span
                  >{{ minerPhase[baseFrame.miners[site.id]!.phase] }} ·
                  {{ baseFrame.miners[site.id]!.cargo }}/{{ holdCapacity }}</span
                >
              </div>
              <div
                v-if="baseFrame.lines[site.id]"
                class="production-line"
                :aria-label="site.name + '生产线'"
                role="group"
              >
                <div class="base-row">
                  <b>{{ site.name }}</b><span>{{ baseFrame.lines[site.id]!.status }}</span>
                </div>
                <small
                  >待产 {{ baseFrame.lines[site.id]!.waiting }} ·
                  {{ recipes[baseFrame.lines[site.id]!.product].cost }} 物资/队</small
                >
                <div class="field-build">
                  <button
                    :disabled="!!end || baseFrame.lines[site.id]!.waiting >= 8"
                    @click="orderFactory({ action: 'queue', site: site.id, at: Math.floor(time) })"
                  >
                    排产一队
                  </button>
                  <button
                    :aria-pressed="baseFrame.lines[site.id]!.auto"
                    :disabled="!!end"
                    @click="
                      orderFactory({
                        action: 'auto',
                        site: site.id,
                        enabled: !baseFrame.lines[site.id]!.auto,
                        at: Math.floor(time),
                      })
                    "
                  >
                    自动续产
                  </button>
                  <button :disabled="!!end" @click="startRally(site)">设置集结点</button>
                </div>
              </div>
            </template>
          </details>
          <p v-if="baseFrame.activity.length" class="training-event">
            {{ baseFrame.activity.at(-1) }}
          </p>
          <p>
            矿车回精炼厂卸货后物资到账，开工时扣除生产费用。独占敌方基地使其每秒损失 4
            耐久。脱离争夺后每秒用 1 物资修复 2 耐久。
          </p>
          <p>大本营被摧毁时结算，也可随时结束对局。</p>
          <div class="field-build">
            <button v-if="!end" @click="endMatch">结束对局</button
            ><button v-else @click="resetDemo">开始新对局</button>
          </div>
        </div>
      </section>
      <section class="board-card">
        <h2><Flag />部署编队</h2>
        <div class="board-pad">
          <div class="team-switch">
            <button
              v-for="t in ['blue', 'red'] as const"
              :class="t"
              :key="t"
              :aria-pressed="team === t"
              @click="changeTeam(t)"
            >
              {{ t === 'blue' ? '蓝方' : '红方' }}
            </button>
          </div>
          <FormationPicker v-model="kind" />
          <button class="board-primary" :disabled="!!end" @click="enter('place')">
            <MapPin />放置编队
          </button>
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
            :aria-label="`${u.id} ${formationInfo(u).label}`"
            @click="select(u.id)"
          >
            <component :is="icons[u.kind]" /><b>{{ u.id }}</b
            ><span>{{ formationInfo(u).label }}</span
            ><i>{{ !frame.strength[u.id] ? '已退出' : contactIds.has(u.id) ? '交锋' : '' }}</i>
          </button>
        </div>
        <div class="board-pad roster-actions">
          <button :disabled="!available || !!end" @click="enter('route')"><Route />绘制路线</button
          ><button :disabled="!available || !scene?.ready" @click="scene?.follow()">
            <Focus />跟随
          </button>
        </div>
      </section>
    </aside>
    <aside v-show="panels" class="board-rail board-right" aria-label="场景信息">
      <section class="board-card">
        <h2>
          <Layers3 />区域总览
          <button v-if="!world" class="expand-map" :disabled="expanded || !!end" @click="expandMap">
            {{ expanded ? '已扩展' : '扩展地图' }}
          </button>
        </h2>
        <form v-if="baseMode" class="field-map-picker" method="get">
          <input type="hidden" name="view" value="base" />
          <select v-model="mapChoice" name="map" aria-label="选择对局地图">
            <option v-for="(label, key) in mapNames" :key="key" :value="key">{{ label }}</option>
          </select>
          <button type="submit" :disabled="mapChoice === (world?.map ?? 'bay')">换图开新局</button>
        </form>
        <svg
          ref="boardMap"
          class="board-minimap"
          :class="{ editing: edit !== 'view' }"
          data-testid="board-map"
          :viewBox="`${-bounds.x} ${-bounds.z} ${bounds.x * 2} ${bounds.z * 2}`"
          aria-label="海湾全图，编辑时点击放置或添加途经点"
          @click="edit !== 'route' && mapClick($event)"
          @contextmenu.prevent="mapClick"
        >
          <rect
            :x="-bounds.x"
            :y="-bounds.z"
            :width="2 * bounds.x"
            :height="2 * bounds.z"
            fill="#224957"
          />
          <path
            :d="landPath"
            :fill="world?.map && world.map !== 'mixed' ? biomeColors[world.map] : '#576049'"
            stroke="#a7ab7e"
            stroke-width="3"
          />
          <g v-if="bands.length">
            <defs>
              <clipPath id="field-land"><path :d="landPath" /></clipPath>
            </defs>
            <g clip-path="url(#field-land)">
              <polygon
                v-for="band in bands"
                :key="band.biome"
                :points="band.points"
                :fill="biomeColors[band.biome]"
              />
            </g>
          </g>
          <path
            v-if="!world"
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
          <g v-if="baseFrame">
            <g
              v-for="site in baseFrame.sites"
              :data-site="site.id"
              @click="edit === 'view' && (scene?.inspectSite(site.id), $event.stopPropagation())"
              :key="site.id"
              :transform="`translate(${site.p.join(' ')}) scale(${symbolScale})`"
              :fill="
                { blue: '#70d5e4', red: '#fc947a', neutral: '#f0c679', contested: '#fff' }[
                  site.team ?? baseFrame.occupancy[site.id]!
                ]
              "
            >
              <title>{{ site.name }}</title>
              <path :d="facilityGlyph[site.kind]" stroke="#25372f" stroke-width="2" />
            </g>
            <g
              v-for="miner in baseFrame.miners"
              :key="miner.home"
              :data-miner="miner.home"
              :transform="`translate(${miner.p.join(' ')}) scale(${symbolScale})`"
            >
              <rect
                x="-4"
                y="-4"
                width="9"
                height="8"
                fill="#f9cc65"
                :stroke="miner.team === 'blue' ? '#62d6e0' : '#ef8d79'"
                stroke-width="2"
              />
              <title>{{ occupancyName[miner.team] }}矿车 · {{ minerPhase[miner.phase] }}</title>
            </g>
            <template v-for="(line, id) in baseFrame.lines" :key="id">
              <path
                v-if="line.rally"
                :data-rally="id"
                :transform="`translate(${line.rally.join(' ')}) scale(${symbolScale})`"
                d="M0 7V-8L10 -4L0 -1"
                fill="#ffdf76"
                stroke="#815c20"
              />
            </template>
          </g>
          <circle
            v-for="m in markers"
            :key="m.id"
            :cx="m.p.x"
            :cy="m.p.z"
            :r="(m.id === selected ? 7 : 5) * symbolScale"
            :stroke="m.id === selected ? 'white' : 'none'"
            stroke-width="2"
            :fill="m.team === 'blue' ? '#66dfff' : '#ff8a72'"
          />
          <polyline
            v-if="edit === 'route' && chosen && atTime(chosen, time, bounds)"
            :points="
              [[atTime(chosen, time, bounds)!.x, atTime(chosen, time, bounds)!.z], ...draft]
                .map((p) => p.join(','))
                .join(' ')
            "
            fill="none"
            stroke="#ffe19c"
            stroke-width="2.4"
          />
          <circle v-for="(p, i) in draft" :key="i" :cx="p[0]" :cy="p[1]" r="4" fill="#ffe19c" />
        </svg>
        <div class="map-legend">
          <span><i class="blue" />蓝方</span><span><i class="red" />红方</span
          ><span>{{
            world ? `${world.x * 2} × ${world.z * 2}` : expanded ? '雾岬湾全域' : '雾岬湾近岸'
          }}</span>
        </div>
        <div v-if="bands.length" class="field-region-list" aria-label="地貌定位">
          <button v-for="band in bands" :key="band.biome" @click="scene?.locate(band.center)">
            <i :style="{ background: biomeColors[band.biome] }" />{{ mapNames[band.biome] }}
          </button>
        </div>
      </section>
      <section v-if="chosen" class="board-card">
        <h2>
          <component :is="icons[chosen.kind]" />{{ chosen.id }} · {{ formationInfo(chosen).label }}
        </h2>
        <div class="board-pad strength">
          <span
            >编队状态<b>{{
              !available ? '已退出' : contactIds.has(selected) ? '交锋中' : '就绪'
            }}</b></span
          >
          <small v-if="baseFrame && available"
            >{{ baseFrame.orders[selected] ?? '执行开局路线'
            }}{{ baseFrame.protectedUnits.has(selected) ? ' · 战壕掩护' : '' }}</small
          >
          <div><i :style="{ width: (frame.strength[selected] ?? 0) + '%' }" /></div>
          <small
            >成员 {{ memberCount(chosen, frame.strength[selected]) }}/{{
              formationInfo(chosen).count
            }}
            · 耐久 {{ frame.strength[selected] ?? 0 }}/100</small
          >
        </div>
      </section>
      <FormationDetails
        v-if="chosen"
        :unit="chosen"
        :strength="frame.strength[selected] ?? 0"
        :support="frame.support?.[selected]"
      />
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
          :disabled="!!end && time >= end.at"
          @click="playback"
          :aria-label="paused ? '播放演习' : '暂停演习'"
        >
          <Play v-if="paused" /><Pause v-else /></button
        ><time
          >{{ formatTime(time)
          }}<small>{{ baseMode && !end ? ' · 已用时' : ' / ' + formatTime(limit) }}</small></time
        ><input
          aria-label="演习时间"
          type="range"
          min="0"
          :max="limit"
          step="0.1"
          :value="time"
          @input="seek(Number(($event.target as HTMLInputElement).value))"
        /><select v-model.number="speed" aria-label="播放速度">
          <option v-for="s in [0.5, 1, 2, 4]" :key="s" :value="s">{{ s }}×</option></select
        ><button @click="undo" title="撤销编排" aria-label="撤销编排" :disabled="!canUndo">
          <Undo2 /></button
        ><button v-if="!baseMode" @click="resetDemo" title="恢复预设" aria-label="恢复预设">
          <RotateCcw />
        </button>
      </div>
    </div>
    <footer class="board-footer">
      <span>虚构演习 · 游戏规则</span><span>左拖地图　滚轮视高　右拖转视角　右键单击部署</span>
      <div><a href="/?view=valley">山地回放 ↗</a><a href="/?view=factory">工厂场景 ↗</a></div>
    </footer>
    <QuickDeployMenu
      v-if="!end"
      ref="quickMenu"
      :bounds="bounds"
      :team="team"
      :full="full"
      :facilities="baseMode"
      :economy="baseFrame?.economy"
      :time="time"
      @facility="buildFacility"
      @choose="placeAndRoute"
    />
  </main>
</template>
