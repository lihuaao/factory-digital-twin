<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ObjectDetails } from '../domain/objectDetails'
const props = defineProps<{ detail: ObjectDetails; offset?: string }>()
const emit = defineEmits<{ close: []; locate: [] }>()
const card = ref<HTMLElement>()
let previousFocus: HTMLElement | undefined
function focusCard() {
  if (!card.value?.contains(document.activeElement))
    previousFocus = document.activeElement as HTMLElement
  void nextTick(() => card.value?.focus({ preventScroll: true }))
}
function close() {
  emit('close')
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}
watch(() => props.detail.id, focusCard)
onMounted(() => {
  focusCard()
  window.addEventListener('keydown', key)
})
onBeforeUnmount(() => window.removeEventListener('keydown', key))
</script>
<template>
  <Teleport to="body">
    <section
      ref="card"
      class="object-inspector"
      :style="{ '--inspector-right': offset }"
      role="dialog"
      aria-modal="false"
      aria-label="对象详情"
      tabindex="-1"
      :data-object="detail.id"
    >
      <header>
        <span>{{ detail.category }} · {{ detail.side }}</span
        ><button aria-label="关闭对象详情" @click="close">×</button>
      </header>
      <h2>{{ detail.name }}</h2>
      <small>{{ detail.id }} · 模拟对象</small>
      <div class="inspection-task">
        <span>当前任务 / 状态</span><strong>{{ detail.activity }}</strong>
      </div>
      <dl>
        <div v-for="row in detail.rows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
        <div>
          <dt>位置 X / Z</dt>
          <dd>{{ detail.position.map((v) => v.toFixed(1)).join(' / ') }}</dd>
        </div>
      </dl>
      <footer>
        <span>随当前演习时间更新 · 教学模拟</span
        ><button @click="$emit('locate')">定位对象 ↗</button>
      </footer>
    </section>
  </Teleport>
</template>
<style scoped>
.object-inspector {
  position: fixed;
  z-index: 30;
  right: var(--inspector-right, 24px);
  top: 260px;
  width: min(320px, calc(100vw - 32px));
  max-height: calc(100dvh - 400px);
  overflow: auto;
  box-sizing: border-box;
  padding: 18px;
  color: #eef3e6;
  background: #142420f5;
  border: 1px solid #d6c78b88;
  border-radius: 10px;
  box-shadow: 0 16px 48px #0006;
  font:
    13px/1.6 'Segoe UI',
    'Microsoft YaHei',
    sans-serif;
  backdrop-filter: blur(16px);
}
.object-inspector:focus-visible {
  outline: 2px solid #e5c077;
  outline-offset: 2px;
}
header,
footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
header span,
small,
footer span,
dt {
  color: #a8bbb1;
  font-size: 11px;
}
h2 {
  margin: 9px 0 0;
  font-size: 21px;
  font-weight: 600;
}
button {
  border: 1px solid #b9c5ae55;
  border-radius: 5px;
  background: #c4d1b00c;
  color: #e9dcab;
  padding: 6px 10px;
  cursor: pointer;
  white-space: nowrap;
}
header button {
  font-size: 20px;
  padding: 0 8px;
}
button:focus-visible {
  outline: 2px solid #e5c077;
}
.inspection-task {
  margin-top: 16px;
  border-left: 3px solid #d9c17c;
  background: #e5c0770b;
  padding: 10px 12px;
}
.inspection-task span {
  display: block;
  color: #acbdaa;
  font-size: 10px;
}
.inspection-task strong {
  display: block;
  margin-top: 4px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
dl {
  margin: 12px 0 18px;
}
dl div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 7px 0;
  border-bottom: 1px solid #a5baae20;
}
dd {
  margin: 0;
  text-align: right;
  overflow-wrap: anywhere;
}
dt {
  flex-shrink: 0;
}
footer {
  border-top: 1px solid #a5baae33;
  padding-top: 12px;
}
@media (max-width: 900px) {
  .object-inspector {
    top: auto;
    right: 12px;
    bottom: 108px;
    width: calc(100vw - 24px);
    max-height: 43dvh;
    padding: 14px;
  }
}
@media (max-height: 700px) and (min-width: 901px) {
  .object-inspector {
    top: 140px;
    max-height: calc(100dvh - 250px);
  }
}
</style>
