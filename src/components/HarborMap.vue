<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMapStroke, svgPoint } from '../composables/routeStroke'
import { atTime, coast, bayBounds, extendedBounds, type Formation } from '../domain/battleBoard'
import type { Site, Script } from '../domain/harborMatch'
import type { Point2 } from '../domain/scenario'
import { isDeployment } from '../domain/formationCatalog'
const props = defineProps<{
  script: Script
  places: Site[]
  time: number
  draft: Point2[]
  selected: string
  selection: string[]
  mode: 'view' | 'place' | 'route'
  large?: boolean
  paths: boolean
  strength: Record<string, number>
}>()
const emit = defineEmits<{
  point: [p: Point2]
  mapContext: [p: Point2, e: MouseEvent]
  select: [id: string]
  group: [ids: string[]]
  move: [index: number, p: Point2]
  drop: [p: Point2, kind: string]
  relocate: [id: string, p: Point2]
}>()
const svg = ref<SVGSVGElement>(),
  bounds = computed(() => (props.script.expanded ? extendedBounds : bayBounds)),
  markers = computed(() =>
    props.script.formations.flatMap((u) => {
      const p = atTime(u, props.time)
      return p && props.strength[u.id] ? [{ u, p }] : []
    }),
  )
const land = computed(() => {
  const { x, z } = bounds.value
  return (
    Array.from({ length: 121 }, (_, i) => {
      const v = -z + (2 * z * i) / 120
      return `${i ? 'L' : 'M'}${coast(v)},${v}`
    }).join(' ') + `L${x},${z}L${x},${-z}Z`
  )
})
const draftPoints = computed(() => {
  const a = markers.value.find((m) => m.u.id === props.selected)
  return a ? [[a.p.x, a.p.z], ...props.draft].map((p) => p.join(',')).join(' ') : ''
})
const drag = ref<{
  start: Point2
  current: Point2
  node: number
  unit: string
  box: boolean
} | null>(null)
function pos(e: MouseEvent): Point2 {
  return svgPoint(svg.value!, e)
}
useMapStroke(
  svg,
  () => props.mode === 'route',
  (p) => emit('point', p),
)
function down(e: PointerEvent) {
  if (e.button !== 0) return
  const el = (e.target as Element).closest<SVGElement>('[data-node],[data-unit]')
  const p = pos(e)
  drag.value = {
    start: p,
    current: p,
    node: el?.dataset.node !== undefined ? Number(el.dataset.node) : -1,
    unit: el?.dataset.unit ?? '',
    box: e.shiftKey && props.large === true && props.mode === 'view',
  }
  svg.value!.setPointerCapture(e.pointerId)
}
function up(e: PointerEvent) {
  const d = drag.value
  if (!d) return
  const p = pos(e)
  drag.value = null
  if (d.box) {
    const [x, z] = d.start
    emit(
      'group',
      markers.value
        .filter(
          (m) =>
            m.p.x >= Math.min(x, p[0]) &&
            m.p.x <= Math.max(x, p[0]) &&
            m.p.z >= Math.min(z, p[1]) &&
            m.p.z <= Math.max(z, p[1]),
        )
        .map((m) => m.u.id),
    )
    return
  }
  if (d.node !== -1) {
    emit('move', d.node, p)
    return
  }
  if (props.mode === 'view' && d.unit) {
    if (props.large && Math.hypot(d.start[0] - p[0], d.start[1] - p[1]) > 5)
      emit('relocate', d.unit, p)
    else emit('select', d.unit)
    return
  }
  emit('point', p)
}
function route(u: Formation) {
  return (u.orders.filter((o) => o.at <= props.time).at(-1)?.points ?? [])
    .map((p) => p.join(','))
    .join(' ')
}
function drop(e: DragEvent) {
  const k = e.dataTransfer?.getData('text/plain')
  if (isDeployment(k)) emit('drop', pos(e), k)
}
</script>
<template>
  <svg
    ref="svg"
    class="harbor-map"
    :class="{ large }"
    :viewBox="`${-bounds.x} ${-bounds.z} ${bounds.x * 2} ${bounds.z * 2}`"
    aria-label="港湾编排地图"
    @contextmenu.prevent="emit('mapContext', pos($event), $event)"
    @pointerdown="down"
    @pointermove="drag && (drag.current = pos($event))"
    @pointerup="up"
    @pointercancel="drag = null"
    @dragover.prevent
    @drop.prevent="drop"
  >
    <defs>
      <pattern
        :id="large ? 'grid-lg' : 'grid-sm'"
        width="40"
        height="40"
        patternUnits="userSpaceOnUse"
      >
        <path d="M40 0H0V40" fill="none" stroke="#c9e1e0" stroke-opacity=".16" stroke-width="1" />
      </pattern>
    </defs>
    <rect
      :x="-bounds.x"
      :y="-bounds.z"
      :width="2 * bounds.x"
      :height="2 * bounds.z"
      fill="#244954"
    />
    <path :d="land" fill="#535f4b" stroke="#b4bb94" stroke-width="2" />
    <rect
      :x="-bounds.x"
      :y="-bounds.z"
      :width="2 * bounds.x"
      :height="2 * bounds.z"
      :fill="`url(#${large ? 'grid-lg' : 'grid-sm'})`"
    />
    <polyline
      v-for="m in markers"
      v-show="paths"
      :key="m.u.id"
      :points="route(m.u)"
      fill="none"
      :stroke="m.u.team === 'blue' ? '#8ce0e5' : '#ff957e'"
      stroke-width="1.2"
      stroke-dasharray="5 3"
    />
    <g v-for="s in places" :key="s.id" :transform="`translate(${s.p[0]},${s.p[1]})`">
      <path d="M0 -5L5 0L0 5L-5 0Z" fill="#ffd98d" />
      <text v-if="large" x="8" y="-7">{{ s.name }}</text>
    </g>
    <g
      v-for="m in markers"
      :key="m.u.id"
      :data-unit="m.u.id"
      :transform="`translate(${m.p.x},${m.p.z})`"
    >
      <circle
        :r="large ? 6 : 7"
        :fill="m.u.team === 'blue' ? '#82dfed' : '#ff967f'"
        :stroke="selection.includes(m.u.id) || selected === m.u.id ? 'white' : '#344541'"
        stroke-width="1.8"
      />
      <text v-if="large" x="8" y="9">{{ m.u.id }}</text>
    </g>
    <g v-if="mode === 'route'">
      <polyline :points="draftPoints" fill="none" stroke="#ffe5a6" stroke-width="2" />
      <circle
        v-for="(p, i) in draft"
        :key="i"
        :cx="drag?.node === i ? drag.current[0] : p[0]"
        :cy="drag?.node === i ? drag.current[1] : p[1]"
        :data-node="i"
        r="5"
        fill="#fff1b3"
        stroke="#715721"
      />
    </g>
    <rect
      v-if="drag?.box"
      :x="Math.min(drag.start[0], drag.current[0])"
      :y="Math.min(drag.start[1], drag.current[1])"
      :width="Math.abs(drag.start[0] - drag.current[0])"
      :height="Math.abs(drag.start[1] - drag.current[1])"
      fill="#86ddea40"
      stroke="#86ddea"
    />
  </svg>
</template>
