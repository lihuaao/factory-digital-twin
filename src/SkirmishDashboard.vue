<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import {
  Crosshair,
  Flag,
  Play,
  Pause,
  RotateCcw,
  Radar,
  Shield,
  Target,
  Focus,
  MoveUpRight,
  Map as MapIcon,
  ChevronRight,
} from '@lucide/vue'
import BoardScene from './components/BoardScene.vue'
import ModelGallery from './components/ModelGallery.vue'
import ResourceConstruction from './components/ResourceConstruction.vue'
import { facilityName, type BaseSite, type Facility } from './domain/baseMatch'
import {
  addFacility,
  isFacilityBuild,
  moveFacility,
  type FacilityOrder,
  type FacilityMove,
} from './domain/facilityOrders'
import { constructionQuote, formatCost } from './domain/constructionEconomy'
import { atTime, bayBounds, coast, formatTime, memberCount } from './domain/battleBoard'
import { formationInfo, modelNames } from './domain/formationCatalog'
import { armament, attackEnvelope, domainNames } from './domain/weaponRules'
import { ammunitionSummary, damageDescription } from './domain/combatStatus'
import {
  canMove,
  createSkirmishPlayback,
  skirmishDemo,
  skirmishDuration,
  type TacticalCommand,
} from './domain/skirmish'
import { fieldBounds, mapNames } from './domain/fieldMaps'
import { svgPoint } from './composables/routeStroke'
import type { Point2, Team } from './domain/scenario'
import type { BoardView } from './scene/boardView'
import './board.css'
import './skirmish.css'

const params = new URLSearchParams(location.search)
const bounds = fieldBounds(params.get('map')) ?? bayBounds
const mapChoice = ref(params.get('map') ?? 'bay')
const seed = skirmishDemo(bounds)
// 稳定引用让暂停后的场景可以停止重绘，避免每帧新数组使脏检查失效。
const emptyDraft: Point2[] = []
const commands = shallowRef<TacticalCommand[]>([])
const construction = shallowRef<FacilityOrder[]>([])
const facilityTool = ref<Facility>()
const movingSite = ref<string>()
const commandTab = ref<'units' | 'resources'>('units')
let sample = createSkirmishPlayback(bounds, commands.value, seed, construction.value)
const snapshot = shallowRef(sample(0))
const time = ref(0),
  playing = ref(false),
  speed = ref(1),
  started = ref(false)
const selected = ref('B-01'),
  team = ref<Team>('blue'),
  moving = ref(false),
  ranges = ref(true),
  labels = ref(true),
  gallery = ref(false)
const scene = ref<InstanceType<typeof BoardScene>>()
const notice = ref('双方已就位。点击全军出击，观察装甲推进、火炮支援与防空拦截。')
const chosen = computed(() => snapshot.value.units.find((u) => u.id === selected.value)!)
const strength = computed(() => snapshot.value.board.strength[selected.value] ?? 0)
const info = computed(() => formationInfo(chosen.value))
const guns = computed(() => [
  ...new Map(armament(chosen.value, strength.value).map((g) => [g.model, g])).values(),
])
const envelope = computed(() => attackEnvelope(chosen.value, strength.value))
const selectedPos = computed(() => atTime(chosen.value, time.value, bounds)!)
const roster = computed(() => snapshot.value.units.filter((u) => u.team === team.value))
const living = (side: Team) =>
  snapshot.value.units.filter((u) => u.team === side && snapshot.value.board.strength[u.id]).length
const members = (side: Team) =>
  snapshot.value.units
    .filter((u) => u.team === side)
    .reduce((sum, u) => sum + memberCount(u, snapshot.value.board.strength[u.id]), 0)
const eventScope = ref<'selected' | 'all'>('selected')
const stocks = computed(() => snapshot.value.board.ammunition[selected.value] ?? [])
const ammo = computed(() => ammunitionSummary(stocks.value))
const condition = computed(() => damageDescription(chosen.value, strength.value))
const lastHit = computed(() => snapshot.value.board.hits[selected.value])
const ammoRows = computed(() =>
  [...new Set(stocks.value.map((s) => s.model))].map((model) => {
    const all = stocks.value.filter((s) => s.model === model)
    const active = all.filter((s) => s.active)
    const armed = active.filter((s) => s.remaining > 0)
    const ready = armed.some((s) => s.readyAt <= time.value)
    const cooldown = Math.max(0, Math.ceil(Math.min(...armed.map((s) => s.readyAt)) - time.value))
    return {
      model,
      ...ammunitionSummary(all),
      state: !active.length
        ? '已退出'
        : !armed.length
          ? '缺弹停火'
          : ready
            ? '可开火'
            : `装填 ${cooldown} 秒`,
    }
  }),
)
const events = computed(() =>
  snapshot.value.board.events
    .filter(
      (e) =>
        eventScope.value === 'all' ||
        e.source === selected.value ||
        e.target === selected.value ||
        e.text.includes(selected.value),
    )
    .slice(-12)
    .reverse(),
)
const eventNames = {
  contact: '交火',
  end: '脱离',
  leave: '退出',
  loss: '减员',
  fire: '射击',
  hit: '命中',
  ammo: '缺弹',
  resupply: '补弹',
}
const markers = computed(() =>
  snapshot.value.units
    .filter((u) => snapshot.value.board.strength[u.id])
    .map((u) => ({ ...u, p: atTime(u, time.value, bounds)! })),
)
const land =
  Array.from({ length: 121 }, (_, i) => {
    const z = -bounds.z + (2 * bounds.z * i) / 120
    return `${i ? 'L' : 'M'}${coast(z, bounds)},${z}`
  }).join(' ') + ` L${bounds.x},${bounds.z} L${bounds.x},${-bounds.z} Z`
const result = computed(() =>
  snapshot.value.winner === 'draw'
    ? '双方平局'
    : snapshot.value.winner === 'blue'
      ? '蓝方胜利'
      : '红方胜利',
)
const read = (): BoardView => ({
  bounds,
  formations: snapshot.value.units,
  frame: snapshot.value.board,
  combat: snapshot.value.board,
  base: snapshot.value.field,
  time: time.value,
  playing: playing.value,
  selected: selected.value,
  tasks: snapshot.value.tasks,
  edit: moving.value || facilityTool.value || movingSite.value ? 'place' : 'view',
  draft: emptyDraft,
  paths: false,
  labels: labels.value,
  effects: true,
  ranges: ranges.value,
})
function select(id: string) {
  scene.value?.inspectUnit(id)
  movingSite.value = undefined
  selected.value = id
  moving.value = false
  facilityTool.value = undefined
}
function changeTab(tab: 'units' | 'resources') {
  movingSite.value = undefined
  commandTab.value = tab
  facilityTool.value = undefined
  moving.value = false
}
function changeTeam(side: Team) {
  movingSite.value = undefined
  team.value = side
  facilityTool.value = undefined
}
function toggleMove() {
  movingSite.value = undefined
  moving.value = !moving.value
  facilityTool.value = undefined
}
function seek(value: number) {
  movingSite.value = undefined
  playing.value = false
  moving.value = false
  facilityTool.value = undefined
  snapshot.value = sample(value)
  if (!snapshot.value.units.some((u) => u.id === selected.value)) selected.value = 'B-01'
  time.value = Math.min(value, snapshot.value.winner ? snapshot.value.second : skirmishDuration)
  if (time.value > 0) started.value = true
}
function command(action: TacticalCommand['action'], ids: string[], point?: Point2) {
  movingSite.value = undefined
  const at = Math.floor(time.value)
  // 从历史时刻接管会创建一条新的指令分支，未来指令被替换，过去不变。
  commands.value = [...commands.value.filter((c) => c.at <= at), { at, ids, action, point }]
  construction.value = construction.value.filter((s) => s.at <= at)
  sample = createSkirmishPlayback(bounds, commands.value, seed, construction.value)
  snapshot.value = sample(at)
  time.value = at
  moving.value = false
  facilityTool.value = undefined
  started.value = true
}
function assault() {
  if (snapshot.value.winner) return
  command(
    'attack',
    snapshot.value.units.filter((u) => snapshot.value.board.strength[u.id]).map((u) => u.id),
  )
  notice.value = '全军出击！双方自主推进，进入各自射程后停下交火；无武装保障单位跟随支援。'
  playing.value = true
}
function selectedOrder(action: 'hold' | 'attack') {
  command(action, [selected.value])
  notice.value =
    action === 'hold'
      ? `${selected.value} 原地警戒，进入射程的适配敌人会被攻击。`
      : `${selected.value} 恢复攻击推进。`
}
function togglePlay() {
  movingSite.value = undefined
  if (snapshot.value.winner) return
  started.value = true
  playing.value = !playing.value
}
function reset() {
  commands.value = []
  construction.value = []
  sample = createSkirmishPlayback(bounds, [], seed)
  seek(0)
  started.value = false
  selected.value = 'B-01'
  notice.value = '双方重新集结，点击全军出击开始。'
  scene.value?.home()
}
function point(p: Point2) {
  if (movingSite.value) {
    try {
      if (snapshot.value.winner) return
      const at = Math.floor(time.value)
      const order: FacilityMove = {
        action: 'move',
        site: movingSite.value,
        team: team.value,
        p,
        at,
      }
      moveFacility(snapshot.value.field.sites, order, bounds)
      const name = snapshot.value.field.sites.find((s) => s.id === order.site)!.name
      construction.value = [...construction.value.filter((s) => s.at <= at), order]
      commands.value = commands.value.filter((c) => c.at <= at)
      sample = createSkirmishPlayback(bounds, commands.value, seed, construction.value)
      snapshot.value = sample(at)
      time.value = at
      movingSite.value = undefined
      notice.value = `${name}已搬移，生产进度保留，不扣资源。`
    } catch (error) {
      notice.value = (error as Error).message
    }
    return
  }
  if (facilityTool.value) {
    try {
      if (snapshot.value.winner) return
      const at = Math.floor(time.value)
      const quote = constructionQuote(
        snapshot.value.field.economy,
        facilityTool.value,
        team.value,
        at,
      )
      if (quote.reason) throw Error(quote.reason)
      const kept = construction.value.filter((s) => s.at <= at)
      const built = new Set(kept.filter(isFacilityBuild).map((s) => s.id))
      const initial = snapshot.value.field.sites.filter((s) => !built.has(s.id))
      const site = addFacility(
        snapshot.value.field.sites.filter((s) => built.has(s.id)),
        facilityTool.value,
        team.value,
        p,
        at,
        bounds,
        initial,
      )
      construction.value = [...kept, site]
      commands.value = commands.value.filter((c) => c.at <= at)
      sample = createSkirmishPlayback(bounds, commands.value, seed, construction.value)
      snapshot.value = sample(at)
      if (!snapshot.value.field.sites.some((s) => s.id === site.id))
        throw Error('建设未通过资源或位置校验')
      time.value = at
      notice.value = `${site.name}建成 · 消耗 ${formatCost(quote.cost)} · 同类冷却 ${quote.cooldown} 秒`
      facilityTool.value = undefined
    } catch (error) {
      notice.value = (error as Error).message
    }
    return
  }
  if (!moving.value) {
    scene.value?.locate(p)
    return
  }
  if (!canMove(chosen.value, time.value, p, bounds)) {
    notice.value = '目标或路线不符合该编队的海陆通行范围，请重新选择。'
    return
  }
  command('move', [selected.value], p)
  notice.value = `${selected.value} 已接收移动指令，抵达后恢复自主交战。`
}
function startFacility(kind: Facility) {
  movingSite.value = undefined
  if (snapshot.value.winner) return
  const quote = constructionQuote(snapshot.value.field.economy, kind, team.value, time.value)
  if (quote.reason) {
    notice.value = quote.reason
    return
  }
  moving.value = false
  facilityTool.value = kind
  notice.value = `在地图选择${facilityName[kind]}位置 · 消耗 ${formatCost(quote.cost)} · Esc 取消`
}
function startFacilityMove(site: BaseSite) {
  if (snapshot.value.winner || site.team !== team.value || site.kind === 'hq') return
  playing.value = false
  facilityTool.value = undefined
  moving.value = false
  movingSite.value = site.id
  notice.value = `正在搬移${site.name}，点击地图新位置；Esc 取消。`
}
function cancelFacilityMove() {
  movingSite.value = undefined
  notice.value = '已取消设施搬移'
}
function mapPoint(e: MouseEvent) {
  point(svgPoint(e.currentTarget as SVGSVGElement, e))
}
function watchFront() {
  movingSite.value = undefined
  const active =
    snapshot.value.board.engagements.find(
      (e) => e.source === selected.value && snapshot.value.board.strength[e.source],
    ) ?? snapshot.value.board.engagements.find((e) => snapshot.value.board.strength[e.source])
  if (active) selected.value = active.source
  moving.value = false
  scene.value?.follow()
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    movingSite.value = undefined
    moving.value = false
    facilityTool.value = undefined
    return
  }
  if ((e.target as HTMLElement).closest('input,select,button,a,textarea')) return
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  }
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  let last = performance.now()
  if (params.get('autoplay') === '1' && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    assault()
  timer = setInterval(() => {
    const now = performance.now(),
      dt = Math.min(0.25, (now - last) / 1000)
    last = now
    if (!playing.value || document.hidden) return
    const next = Math.min(skirmishDuration, time.value + dt * speed.value)
    snapshot.value = sample(next)
    time.value = snapshot.value.winner ? snapshot.value.second : next
    if (snapshot.value.winner) playing.value = false
  }, 50)
  window.addEventListener('keydown', key)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  window.removeEventListener('keydown', key)
})
</script>

<template>
  <main class="board rts-board" :class="{ 'board-edit': moving || facilityTool || movingSite }">
    <BoardScene
      ref="scene"
      :read="read"
      data-testid="skirmish-scene"
      @select="select"
      @point="point"
      @map-context="point"
    />
    <div class="board-shade" />
    <header class="rts-header">
      <div class="rts-brand">
        <Crosshair />
        <div><b>TWINWORKS</b><small>即时战略 · 模拟对战</small></div>
      </div>
      <div class="rts-match-title">
        <span>SKIRMISH / 01</span>
        <h1>{{ mapNames[bounds.map ?? 'bay'] }} · 全军出击</h1>
      </div>
      <nav>
        <a href="/?view=base">基地经营</a><a href="/?view=harbor">港湾剧本</a
        ><a href="/?view=board">自由编排</a>
      </nav>
    </header>

    <section class="rts-score" aria-label="即时战况">
      <div class="blue">
        <span>蓝方联军</span
        ><b
          >{{ living('blue')
          }}<small> / {{ snapshot.units.filter((u) => u.team === 'blue').length }} 队</small></b
        ><em>{{ members('blue') }} 成员 · 基地 {{ snapshot.field.hp.blue }}%</em>
      </div>
      <div class="rts-vs">
        <span>{{ playing ? '交战中' : started ? '已暂停' : '待命' }}</span><strong>VS</strong
        ><small>{{ snapshot.board.engagements.length }} 条火力连线</small>
      </div>
      <div class="red">
        <span>红方联军</span
        ><b
          >{{ living('red')
          }}<small> / {{ snapshot.units.filter((u) => u.team === 'red').length }} 队</small></b
        ><em>{{ members('red') }} 成员 · 基地 {{ snapshot.field.hp.red }}%</em>
      </div>
    </section>

    <div class="rts-view-tools">
      <button @click="scene?.home()"><MapIcon />战场总览</button
      ><button @click="watchFront"><Focus />前线近景</button
      ><button :aria-pressed="ranges" @click="ranges = !ranges"><Radar />射程圈</button
      ><button :aria-pressed="labels" @click="labels = !labels">单位标记</button>
    </div>

    <aside class="rts-command" aria-label="对战指挥">
      <div class="rts-section-title"><Flag /><b>作战指挥台</b><span>LIVE</span></div>
      <form class="rts-map-select" method="get">
        <input type="hidden" name="view" value="skirmish" /><select
          v-model="mapChoice"
          name="map"
          aria-label="对战地图"
        >
          <option v-for="(name, id) in mapNames" :key="id" :value="id">{{ name }}</option></select
        ><button type="submit">切换</button>
      </form>
      <svg
        class="rts-radar"
        data-testid="combat-map"
        :viewBox="`${-bounds.x} ${-bounds.z} ${2 * bounds.x} ${2 * bounds.z}`"
        aria-label="对战区域图，点击定位或下达移动指令"
        @click="mapPoint"
      >
        <rect
          :x="-bounds.x"
          :y="-bounds.z"
          :width="2 * bounds.x"
          :height="2 * bounds.z"
          fill="#132d34"
        />
        <path :d="land" fill="#344335" stroke="#a3ac77" stroke-width="2" />
        <g class="rts-range-map" v-if="ranges && strength && envelope.range">
          <circle :cx="selectedPos.x" :cy="selectedPos.z" :r="envelope.range" />
          <circle
            v-if="envelope.minRange"
            :cx="selectedPos.x"
            :cy="selectedPos.z"
            :r="envelope.minRange"
            class="minimum"
          />
        </g>
        <line
          v-for="(shot, i) in snapshot.board.engagements"
          :key="i"
          v-bind="{
            x1: markers.find((m) => m.id === shot.source)?.p.x,
            y1: markers.find((m) => m.id === shot.source)?.p.z,
            x2:
              markers.find((m) => m.id === shot.target)?.p.x ??
              snapshot.field.sites.find((s) => s.id === shot.target)?.p[0],
            y2:
              markers.find((m) => m.id === shot.target)?.p.z ??
              snapshot.field.sites.find((s) => s.id === shot.target)?.p[1],
          }"
          stroke="#f3c66c"
          stroke-width="1"
          opacity="0.6"
        />
        <rect
          v-for="hq in snapshot.field.sites.filter((s) => s.kind === 'hq')"
          :key="hq.id"
          :data-site="hq.id"
          @click.stop="
            moving || facilityTool || movingSite ? point(hq.p) : scene?.inspectSite(hq.id)
          "
          :x="hq.p[0] - 7"
          :y="hq.p[1] - 7"
          width="14"
          height="14"
          :fill="hq.team === 'blue' ? '#70dbed' : '#ff937f'"
        />
        <rect
          v-for="site in snapshot.field.sites.filter((s) => s.kind !== 'hq')"
          :key="site.id"
          :data-site="site.id"
          @click.stop="
            moving || facilityTool || movingSite ? point(site.p) : scene?.inspectSite(site.id)
          "
          :x="site.p[0] - 4"
          :y="site.p[1] - 4"
          width="8"
          height="8"
          :fill="site.team === 'blue' ? '#719da2' : site.team === 'red' ? '#bc8f79' : '#c9bc7d'"
        >
          <title>{{ site.name }}</title>
        </rect>
        <circle
          v-for="u in markers"
          :key="u.id"
          :cx="u.p.x"
          :cy="u.p.z"
          :r="u.id === selected ? 6 : 4"
          :fill="u.team === 'blue' ? '#70dbed' : '#ff937f'"
          :stroke="u.id === selected ? '#fffbd2' : 'none'"
          stroke-width="3"
          @click.stop="moving || facilityTool || movingSite ? point([u.p.x, u.p.z]) : select(u.id)"
        />
      </svg>
      <button class="rts-assault" :disabled="!!snapshot.winner" @click="assault">
        <MoveUpRight />全军出击<ChevronRight />
      </button>
      <p class="rts-assault-note">开局 26 支编队 · 采矿支持后续增援</p>
      <div class="rts-workspace-tabs">
        <button :aria-pressed="commandTab === 'units'" @click="changeTab('units')">部队指挥</button
        ><button :aria-pressed="commandTab === 'resources'" @click="changeTab('resources')">
          资源建设
        </button>
      </div>
      <div class="rts-team-tabs">
        <button
          v-for="side in ['blue', 'red'] as const"
          :key="side"
          :class="side"
          :aria-pressed="team === side"
          @click="changeTeam(side)"
        >
          {{ side === 'blue' ? '蓝方部队' : '红方部队' }} · {{ living(side) }}
        </button>
      </div>
      <div v-show="commandTab === 'units'" class="rts-roster" aria-label="对战编队列表">
        <button
          v-for="u in roster"
          :key="u.id"
          :aria-label="`${u.id} ${formationInfo(u).label}`"
          :aria-pressed="selected === u.id"
          :class="[u.team, { depleted: !snapshot.board.strength[u.id] }]"
          @click="select(u.id)"
        >
          <span class="rts-unit-id">{{ u.id }}</span><span
            ><b>{{ formationInfo(u).label }}</b
            ><small>{{
              !snapshot.board.strength[u.id] ? '已退出' : snapshot.tasks[u.id]
            }}</small></span
          ><i :style="{ '--hp': `${snapshot.board.strength[u.id] ?? 0}%` }" />
        </button>
      </div>
      <div v-show="commandTab === 'resources'" class="rts-resource-panel">
        <ResourceConstruction
          :economy="snapshot.field.economy"
          :team="team"
          :time="time"
          :supply="snapshot.field.supply[team]"
          :sites="snapshot.field.sites"
          :selected="facilityTool"
          :moving-site="movingSite"
          :disabled="!!snapshot.winner"
          @build="startFacility"
          @move="startFacilityMove"
          @cancel-move="cancelFacilityMove"
          @locate="scene?.locateSite($event.id)"
        />
        <p v-if="facilityTool" role="status">
          正在选址：{{ facilityName[facilityTool]
          }}<button @click="facilityTool = undefined">取消选址</button>
        </p>
        <details class="rts-production">
          <summary>兵营与工厂 · 自动训练</summary>
          <p
            v-for="site in snapshot.field.sites.filter(
              (s) => s.team === team && snapshot.field.lines[s.id],
            )"
            :key="site.id"
          >
            {{ site.name }}：{{ snapshot.field.lines[site.id]!.status }}
          </p>
          <small
            >兵营每队消耗 12 采矿物资，训练 12 秒；战车工厂每队 18 物资，制造 18 秒。最多同时存活 32
            队。</small
          >
        </details>
      </div>
      <section v-show="commandTab === 'units'" class="rts-feed" aria-label="战场动态">
        <div class="rts-feed-heading">
          <b>战场动态</b><span>{{ selected }} · 模拟数据</span>
        </div>
        <div
          class="rts-ammo-summary"
          aria-label="弹药状态"
          :class="{ low: ammo.capacity > 0 && ammo.remaining <= ammo.capacity * 0.25 }"
        >
          <div>
            <span>可用弹药</span
            ><b data-testid="ammo-remaining">{{
              stocks.length ? `${ammo.remaining} / ${ammo.capacity}` : '无武装'
            }}</b>
          </div>
          <div>
            <span>累计消耗</span><b data-testid="ammo-spent">{{ ammo.spent }}<small> 份</small></b>
          </div>
          <div>
            <span>累计补给</span><b>{{ ammo.resupplied }}<small> 份</small></b>
          </div>
        </div>
        <details v-if="stocks.length" class="rts-ammo-detail">
          <summary>
            弹药明细 ·
            {{ snapshot.board.support?.[selected]?.logistics ? '后勤覆盖' : '无后勤覆盖' }}
          </summary>
          <p v-for="row in ammoRows" :key="row.model">
            <b>{{ modelNames[row.model] }}</b><span
              >{{ row.remaining }} / {{ row.capacity }} 份</span
            ><small>{{ row.state }}</small>
          </p>
          <small
            >每次射击消耗 1 份（枪械为点射）；60 格内存活后勤每 10 秒补充
            20%。仅统计在役武器容量，损毁遗失 {{ ammo.lost }} 份。</small
          >
        </details>
        <p class="rts-damage-status" data-testid="damage-status">{{ condition }}</p>
        <p v-if="lastHit" class="rts-last-hit">
          {{ formatTime(lastHit.time) }} 受击 −{{ lastHit.damage }} · 累计承伤 {{ lastHit.total }}
        </p>
        <div class="rts-event-tabs">
          <button :aria-pressed="eventScope === 'selected'" @click="eventScope = 'selected'">
            当前编队
          </button>
          <button :aria-pressed="eventScope === 'all'" @click="eventScope = 'all'">全部事件</button>
        </div>
        <div class="rts-event-list" tabindex="0" aria-label="战场事件记录">
          <p v-if="!events.length" class="rts-event-empty">
            暂无事件，出击后显示射击、命中与补弹记录。
          </p>
          <p
            v-for="(event, i) in events"
            :key="`${event.time}:${event.kind}:${i}`"
            :data-kind="event.kind"
          >
            <span
              ><time>{{ formatTime(event.time) }}</time
              ><em>{{ eventNames[event.kind] }}</em></span
            >{{ event.text }}
          </p>
        </div>
      </section>
      <button class="rts-gallery" @click="gallery = true">装备图鉴与模型预览 ↗</button>
    </aside>
    <section v-if="snapshot.winner" class="rts-result" role="status">
      <Flag />
      <h2>{{ result }}</h2>
      <p>
        {{
          time >= skirmishDuration
            ? '时间到，按基地与编队剩余耐久结算。'
            : '一方基地被摧毁或战斗力量耗尽。'
        }}
      </p>
      <button @click="reset">重新集结</button>
    </section>

    <footer class="rts-bottom">
      <section class="rts-unit-detail" aria-label="武器与射程">
        <div class="rts-selected">
          <Target />
          <div>
            <small>{{ selected }} / {{ info.branch }}</small>
            <h2>{{ info.label }}</h2>
            <span
              >耐久 {{ strength }}% · 成员 {{ memberCount(chosen, strength) }}/{{
                info.count
              }}</span
            >
            <span class="rts-condition">{{ condition }}</span>
          </div>
        </div>
        <div class="rts-weapons">
          <p v-if="!guns.length">
            {{ strength ? '无攻击武器 · 跟随提供保障' : '该编队已退出本轮' }}
          </p>
          <p v-for="gun in guns" :key="gun.model">
            <b>{{ modelNames[gun.model] }}</b><span
              >{{ gun.minRange ? `${gun.minRange}–` : '' }}{{ gun.range }} 格</span
            ><small
              >{{ gun.targets.map((t) => domainNames[t]).join(' / ') }} ·
              {{ gun.interval }} 秒/次</small
            >
          </p>
        </div>
        <div class="rts-unit-orders">
          <button
            :disabled="!strength || !!snapshot.winner"
            :aria-pressed="moving"
            @click="toggleMove"
          >
            <MoveUpRight />移动</button
          ><button :disabled="!strength || !!snapshot.winner" @click="selectedOrder('hold')">
            <Shield />驻守</button
          ><button :disabled="!strength || !!snapshot.winner" @click="selectedOrder('attack')">
            <Crosshair />攻击推进</button
          ><button :disabled="!strength" @click="scene?.follow()"><Focus />跟随</button>
        </div>
      </section>
      <div class="rts-timeline">
        <button
          :disabled="!!snapshot.winner"
          :aria-label="playing ? '暂停对战' : '播放对战'"
          @click="togglePlay"
        >
          <Pause v-if="playing" /><Play v-else /></button
        ><time>{{ formatTime(time) }} <small>/ 04:00</small></time
        ><input
          type="range"
          min="0"
          :max="skirmishDuration"
          step="1"
          :value="time"
          aria-label="对战时间"
          @input="seek(Number(($event.target as HTMLInputElement).value))"
        /><select v-model.number="speed" aria-label="对战速度">
          <option :value="1">1×</option>
          <option :value="2">2×</option>
          <option :value="4">4×</option></select
        ><button aria-label="重新集结" @click="reset"><RotateCcw /></button>
      </div>
      <div class="rts-bottom-note">
        <span role="status">{{
          moving ? '在三维地图或区域图选择移动目标，Esc 取消。' : notice
        }}</span><small>虚构教学对战 · 射程为游戏格 · 不含真实弹道/视线遮挡</small>
      </div>
    </footer>
    <ModelGallery
      v-if="gallery"
      :deployment="chosen.profile ?? chosen.kind"
      @close="gallery = false"
    />
  </main>
</template>
