<script setup lang="ts">
import { computed, ref } from 'vue'
import { Anchor, Plane, Truck, Users } from '@lucide/vue'
import {
  branches,
  composition,
  deploymentOptions,
  type Branch,
  type Deployment,
} from '../domain/formationCatalog'
import { validPoint, type MapBounds } from '../domain/battleBoard'
import type { Point2 } from '../domain/scenario'
import ModelGallery from './ModelGallery.vue'
const props = defineProps<{
  modelValue?: Deployment
  point?: Point2
  bounds?: MapBounds
  disabled?: boolean
  compact?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [key: Deployment]; choose: [key: Deployment] }>()
const branch = ref<Branch>('基础'),
  search = ref('')
const preview = ref(false)
const icons = { convoy: Truck, walkers: Users, fleet: Anchor, wing: Plane }
const options = computed(() =>
  deploymentOptions.filter((item) =>
    search.value.trim()
      ? `${item.label} ${item.branch} ${composition(item)}`.includes(search.value.trim())
      : item.branch === branch.value,
  ),
)
function choose(key: Deployment) {
  emit('update:modelValue', key)
  emit('choose', key)
}
function selectBranch(value: Branch) {
  branch.value = value
  search.value = ''
}
</script>
<template>
  <div class="formation-picker" :class="{ compact }">
    <input v-model="search" type="search" aria-label="搜索编队" placeholder="搜索兵种或装备…" />
    <div class="formation-branches" role="group" aria-label="军种分类">
      <button
        v-for="item in branches"
        :key="item"
        :aria-pressed="branch === item && !search"
        @click="selectBranch(item)"
      >
        {{ item }}
      </button>
    </div>
    <div class="formation-options">
      <button
        v-for="item in options"
        :key="item.key"
        type="button"
        :aria-label="`${item.label} ${item.domain}`"
        :aria-pressed="modelValue === item.key"
        :title="composition(item)"
        :disabled="disabled || (!!point && !!bounds && !validPoint(item.kind, point, bounds))"
        draggable="true"
        @dragstart="$event.dataTransfer?.setData('text/plain', item.key)"
        @click="choose(item.key)"
      >
        <component :is="icons[item.kind]" :size="15" /><span>{{ item.label }}</span
        ><small>{{ item.domain }}</small>
      </button>
      <p v-if="!options.length">没有匹配的编队</p>
    </div>
    <small class="formation-note">虚构编制 · 模型槽位不代表真实兵力</small>
    <button v-if="!compact" class="gallery-open" @click="preview = true">预览模型与编成</button>
    <ModelGallery v-if="preview" :deployment="modelValue ?? 'convoy'" @close="preview = false" />
  </div>
</template>
<style scoped>
.formation-picker {
  display: grid;
  gap: 7px;
  min-width: 0;
  padding: 8px 0;
}
.formation-picker input {
  width: 100%;
  min-width: 0;
  padding: 7px 9px;
  border: 1px solid #5c6b5c;
  border-radius: 3px;
  color: #f0f1e8;
  background: #152d29;
  font: inherit;
  font-size: 12px;
  box-sizing: border-box;
}
.formation-branches {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
}
.formation-picker button {
  color: #dce6dc;
  background: #293f36;
  border: 1px solid transparent;
  border-radius: 3px;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}
.formation-branches button {
  padding: 5px 2px;
}
.formation-picker button[aria-pressed='true'] {
  background: #48513b;
  border-color: #b9ab72;
  color: #ffe2a2;
}
.formation-picker button:focus-visible {
  outline: 2px solid #ffe2a2;
  outline-offset: 1px;
}
.formation-picker button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.formation-options {
  display: grid;
  gap: 4px;
  max-height: 190px;
  overflow-y: auto;
}
.formation-options button {
  display: flex;
  align-items: center;
  gap: 7px;
  text-align: left;
  padding: 8px;
}
.formation-options small {
  margin-left: auto;
}
.formation-note {
  color: #b6c2ad;
  font-size: 10px;
  line-height: 1.5;
}
.compact {
  width: 230px;
}
.gallery-open {
  padding: 7px;
  border: 1px solid #6c8676 !important;
}
</style>
