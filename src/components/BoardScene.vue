<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { objectDetails, type Inspection } from '../domain/objectDetails'
import ObjectInspector from './ObjectInspector.vue'
import WeatherPanel from './WeatherPanel.vue'
import { sampleWeather } from '../domain/weather'
import { createBoardView, type BoardView } from '../scene/boardView'
import type { createCesiumBoardView } from '../scene/cesiumBoardView'
import type { Point2 } from '../domain/scenario'
import type { GlobeStatus } from '../services/globeSources'

const props = defineProps<{ read: () => BoardView }>()
const emit = defineEmits<{
  point: [p: Point2]
  select: [id: string]
  mapContext: [p: Point2, e: MouseEvent]
}>()
type GlobeScene = Awaited<ReturnType<typeof createCesiumBoardView>>
type MapScene = ReturnType<typeof createBoardView> | GlobeScene
let scene: MapScene | undefined
let generation = 0
const host = ref<HTMLElement>()
const overlayHost = ref<HTMLElement>()
const engine = ref<'three' | 'cesium'>('three')
const inspecting = ref<Inspection>()
const current = computed(() => props.read())
const seedParam = new URLSearchParams(location.search).get('weatherSeed')
const weatherSeed =
  seedParam !== null && /^\d{1,10}$/.test(seedParam)
    ? Number(seedParam) >>> 0
    : crypto.getRandomValues(new Uint32Array(1))[0]!
const weatherAnimated = ref(!matchMedia('(prefers-reduced-motion: reduce)').matches)
const weather = computed(() =>
  sampleWeather(weatherSeed, current.value.time, current.value.bounds.map),
)
const detail = computed(() =>
  inspecting.value ? objectDetails(inspecting.value, current.value) : undefined,
)
const readView = (): BoardView => ({
  ...props.read(),
  weather: weather.value,
  weatherAnimated: weatherAnimated.value,
  selectedSite: inspecting.value?.kind === 'site' ? inspecting.value.id : undefined,
})
function inspectUnit(id: string) {
  inspecting.value = { kind: 'unit', id }
}
function inspectSite(id: string) {
  inspecting.value = { kind: 'site', id }
}
function locateSite(id: string) {
  inspectSite(id)
  const site = current.value.base?.sites.find((s) => s.id === id)
  if (site) scene?.locate(site.p)
}
watch(detail, (value) => {
  if (!value) inspecting.value = undefined
})
watch(
  () => current.value.edit,
  (edit) => {
    if (edit !== 'view') inspecting.value = undefined
  },
)
const ready = ref(false),
  loading = ref(false),
  failure = ref(false)
const status = ref<GlobeStatus>({ imagery: 'loading', terrain: 'loading' })
const imageryText = {
  loading: '影像连接中',
  ready: '全球卫星影像',
  fallback: '影像不可用 · 本地低清底图',
}
const terrainText = {
  loading: '地形连接中',
  ready: '全球高程地形',
  fallback: '地形不可用 · 椭球表面',
}
async function switchEngine(next: 'three' | 'cesium') {
  const current = ++generation
  engine.value = next
  ready.value = false
  loading.value = true
  failure.value = false
  scene?.dispose()
  scene = undefined
  // 每次独立的挂载容器，使较早的异步初始化可以安全销毁。
  const mount = document.createElement('div')
  mount.className = 'map-renderer'
  host.value!.replaceChildren(mount)
  try {
    const onPoint = (p: Point2) => emit('point', p)
    const onSelect = (id: string) => {
      inspectUnit(id)
      emit('select', id)
    }
    const onContext = (p: Point2, e: MouseEvent) => emit('mapContext', p, e)
    let created: MapScene
    if (next === 'cesium') {
      const { createCesiumBoardView } = await import('../scene/cesiumBoardView')
      if (generation !== current) return
      created = await createCesiumBoardView(
        mount,
        readView,
        onPoint,
        onSelect,
        onContext,
        (value) => {
          if (generation === current) status.value = value
        },
        () => {
          queueMicrotask(() => {
            if (generation !== current) return
            failure.value = true
            ready.value = false
            scene?.dispose()
            scene = undefined
          })
        },
        inspectSite,
      )
    } else created = createBoardView(mount, readView, onPoint, onSelect, onContext, inspectSite)
    if (generation !== current) {
      created.dispose()
      return
    }
    scene = created
    ready.value = true
  } catch (error) {
    if (generation === current) {
      failure.value = true
      console.error('三维地图初始化失败', error)
    }
  } finally {
    if (generation === current) loading.value = false
  }
}
const globe = () => {
  if (scene && 'globe' in scene) scene.globe()
}
const retry = () => {
  if (scene && 'retrySources' in scene) scene.retrySources()
}
onMounted(() => {
  overlayHost.value = host.value?.closest<HTMLElement>('.board') ?? undefined
  void switchEngine('three')
})
onBeforeUnmount(() => {
  generation++
  scene?.dispose()
})
defineExpose({
  inspectUnit,
  inspectSite,
  locateSite,
  ready,
  home: (top = false) => scene?.home(top),
  locate: (p: Point2) => scene?.locate(p),
  back: () => scene?.back(),
  follow: () => scene?.follow(),
  screenHint: (p: Point2) => scene?.screenHint(p) ?? '',
  distanceTo: (p: Point2) => scene?.distanceTo(p) ?? Infinity,
})
</script>
<template>
  <div class="board-world" :data-ready="ready" :data-engine="engine">
    <div ref="host" class="map-render-host" />
    <Teleport v-if="overlayHost" :to="overlayHost">
      <section class="map-layer-panel" aria-label="地图底图">
        <div class="map-layer-actions">
          <button :aria-pressed="engine === 'three'" @click="switchEngine('three')">
            程序沙盘
          </button>
          <button :aria-pressed="engine === 'cesium'" @click="switchEngine('cesium')">
            全球影像
          </button>
          <template v-if="engine === 'cesium' && ready">
            <button @click="globe">全球总览</button>
            <button @click="scene?.home()">返回演习区</button>
          </template>
        </div>
        <WeatherPanel
          :state="weather"
          :time="current.time"
          :animated="weatherAnimated"
          :supported="engine === 'three'"
          @update:animated="weatherAnimated = $event"
        />
        <details v-if="current.base" class="scene-site-directory">
          <summary>建筑目录 · {{ current.base.sites.length }}</summary>
          <div aria-label="建筑列表">
            <button
              v-for="site in current.base.sites"
              :key="site.id"
              :aria-label="`查看${site.name}详情`"
              :aria-pressed="inspecting?.kind === 'site' && inspecting.id === site.id"
              @click="inspectSite(site.id)"
            >
              {{ site.name }}
            </button>
          </div>
        </details>
        <p v-if="loading" role="status">
          正在加载{{ engine === 'cesium' ? '全球地图' : '程序沙盘' }}…
        </p>
        <p v-if="failure" role="alert">三维地图启动失败，可重试或切换底图；仍可使用右侧区域图。</p>
        <template v-if="engine === 'cesium' && ready">
          <p
            class="map-source-state"
            :data-imagery="status.imagery"
            :data-terrain="status.terrain"
            :data-pending-tiles="status.pendingTiles ?? 0"
            aria-live="polite"
          >
            {{ imageryText[status.imagery] }} · {{ terrainText[status.terrain] }}
            <button
              v-if="
                status.imagery === 'fallback' ||
                status.terrain === 'fallback' ||
                status.imageryDetail ||
                status.terrainDetail
              "
              @click="retry"
            >
              重试连接
            </button>
          </p>
          <p v-if="status.imageryDetail || status.terrainDetail" class="map-source-detail">
            {{ status.imageryDetail }} {{ status.terrainDetail }}
          </p>
          <p v-if="status.pendingTiles" class="map-demo-note">地表细节加载中，请稍候…</p>
          <p class="map-demo-note">演示定位 · 编队与边界为虚构叠加，通行规则沿用程序沙盘</p>
        </template>
      </section>
    </Teleport>
    <ObjectInspector
      v-if="detail"
      :detail="detail"
      :offset="
        overlayHost?.classList.contains('rts-board')
          ? '350px'
          : 'calc(clamp(215px, 16.6vw, 282px) + 36px)'
      "
      @close="inspecting = undefined"
      @locate="scene?.locate(detail.position)"
    />
  </div>
</template>

<style>
.scene-site-directory {
  margin-top: 7px;
  text-align: left;
  border-top: 1px solid #b9c9ad33;
  padding-top: 6px;
}
.scene-site-directory summary {
  cursor: pointer;
  font-size: 11px;
}
.scene-site-directory > div {
  display: grid;
  gap: 4px;
  max-height: 190px;
  overflow: auto;
  margin-top: 6px;
}
.scene-site-directory button {
  text-align: left;
}
.map-render-host,
.map-renderer {
  position: absolute;
  inset: 0;
}
.map-layer-panel {
  position: absolute;
  z-index: 6;
  top: 96px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100% - 650px);
  width: max-content;
  padding: 8px 10px;
  border: 1px solid #a9b9ad45;
  border-radius: 6px;
  background: #142120e8;
  font-size: 11px;
  text-align: center;
}
.map-layer-actions {
  display: flex;
  gap: 5px;
  justify-content: center;
  flex-wrap: wrap;
}
.map-layer-panel button {
  border: 1px solid #a9b9ad45;
  background: transparent;
  padding: 5px 9px;
  border-radius: 4px;
  font-size: 12px;
}
.map-layer-panel button[aria-pressed='true'] {
  color: #ffe291;
  background: #e5c07720;
  border-color: #e5c077;
}
.map-layer-panel p {
  margin: 8px 0 0;
  line-height: 1.5;
}
.map-demo-note {
  color: #b9c8bd;
}
.map-source-state button {
  padding: 2px 4px;
  margin-left: 4px;
}
.board-world .cesium-viewer-bottom {
  bottom: 170px;
  left: 330px;
  max-width: calc(100% - 660px);
  font-size: 10px;
}
.board-world .cesium-credit-logoContainer img {
  max-height: 20px;
}
@media (max-width: 900px) {
  .map-layer-panel {
    top: 83px;
    max-width: calc(100% - 24px);
  }
  .board-world .cesium-viewer-bottom {
    left: 12px;
    max-width: calc(100% - 24px);
  }
}
</style>
