<script setup lang="ts">
import { computed, nextTick, ref, watchEffect } from 'vue'
import { insideBounds, validPoint, type MapBounds } from '../domain/battleBoard'
import type { Deployment } from '../domain/formationCatalog'
import FormationPicker from './FormationPicker.vue'
import { facilityName, type Facility } from '../domain/baseMatch'
import type { Point2, Team } from '../domain/scenario'
import { constructionQuote, formatCost, type Economy } from '../domain/constructionEconomy'

const props = defineProps<{
  bounds: MapBounds
  team: Team
  full: boolean
  facilities?: boolean
  economy?: Economy
  time?: number
}>()
const quote = (kind: Facility) =>
  props.economy ? constructionQuote(props.economy, kind, props.team, props.time ?? 0) : undefined
const emit = defineEmits<{
  choose: [point: Point2, kind: Deployment]
  facility: [point: Point2, kind: Facility]
}>()
const anchor = ref<{ point: Point2; x: number; y: number }>()
const menu = ref<HTMLElement>()
const reason = computed(() => {
  if (props.full) return '已达 32 支编队上限'
  if (anchor.value && !insideBounds(anchor.value.point, props.bounds))
    return '请选择地图边界内的位置'
  return ''
})
async function open(point: Point2, e: MouseEvent) {
  anchor.value = { point, x: e.clientX, y: e.clientY }
  await nextTick()
  if (!menu.value || !anchor.value) return
  const { width, height } = menu.value.getBoundingClientRect()
  anchor.value.x = Math.max(4, Math.min(e.clientX, window.innerWidth - width - 4))
  anchor.value.y = Math.max(4, Math.min(e.clientY, window.innerHeight - height - 4))
  ;(menu.value.querySelector<HTMLElement>('button:enabled') ?? menu.value).focus({
    preventScroll: true,
  })
}
function close() {
  anchor.value = undefined
}
function choose(kind: Deployment) {
  if (anchor.value) emit('choose', anchor.value.point, kind)
  close()
}
function chooseFacility(kind: Facility) {
  if (anchor.value) emit('facility', anchor.value.point, kind)
  close()
}
function outside(e: Event) {
  if (!menu.value?.contains(e.target as Node)) close()
}
watchEffect((cleanup) => {
  if (!anchor.value) return
  window.addEventListener('pointerdown', outside, true)
  window.addEventListener('focusin', outside, true)
  window.addEventListener('resize', close)
  window.addEventListener('blur', close)
  cleanup(() => {
    window.removeEventListener('pointerdown', outside, true)
    window.removeEventListener('focusin', outside, true)
    window.removeEventListener('resize', close)
    window.removeEventListener('blur', close)
  })
})
defineExpose({ open })
</script>
<template>
  <div
    v-if="anchor"
    ref="menu"
    class="deploy-menu"
    role="group"
    aria-label="快捷部署"
    tabindex="-1"
    :style="{ left: `${anchor.x}px`, top: `${anchor.y}px` }"
    @contextmenu.prevent
    @keydown.esc.stop.prevent="close"
  >
    <strong>{{ team === 'blue' ? '蓝方' : '红方' }} · 在此部署</strong>
    <FormationPicker
      compact
      :point="anchor.point"
      :bounds="bounds"
      :disabled="!!reason"
      @choose="choose"
    />
    <template v-if="facilities">
      <strong>场景设施</strong>
      <button
        v-for="(name, k) in facilityName"
        :key="k"
        :aria-label="`布置${name}`"
        :disabled="!validPoint('walkers', anchor.point, bounds) || !!quote(k)?.reason"
        :title="quote(k)?.reason"
        @click="chooseFacility(k)"
      >
        布置{{ name
        }}<small v-if="quote(k)">{{ quote(k)!.reason || formatCost(quote(k)!.cost) }}</small>
      </button>
    </template>
    <span>{{ reason || '左键拖动画线，右键完成' }}</span>
  </div>
</template>
<style scoped>
.deploy-menu {
  position: fixed;
  z-index: 12;
  display: grid;
  gap: 3px;
  min-width: 168px;
  max-height: calc(100vh - 8px);
  overflow: auto;
  padding: 9px;
  color: #f0f1e8;
  border: 1px solid #627569;
  border-radius: 5px;
  background: #142b28;
  box-shadow: 0 6px 20px #07171377;
}
.deploy-menu strong,
.deploy-menu > span {
  padding: 3px 5px;
  font-size: 12px;
}
.deploy-menu > span {
  color: #b1c4ba;
}
.deploy-menu button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid transparent;
  border-radius: 3px;
  background: #243b35;
  font: inherit;
  font-size: 13px;
}
.deploy-menu button:enabled:hover,
.deploy-menu button:focus-visible {
  background: #46513b;
  color: #ffe2a2;
}
.deploy-menu small {
  margin-left: auto;
}
</style>
