<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Box, RotateCcw, MousePointer2 } from '@lucide/vue'
import { createFactoryScene } from '../scene/createFactoryScene'
import type { DeviceControl, Telemetry } from '../domain/types'

const props = defineProps<{
  samples: Telemetry[]
  selectedId: string
  controls: Record<string, DeviceControl>
  paused: boolean
}>()
const emit = defineEmits<{ select: [id: string] }>()
const container = ref<HTMLDivElement>()
const failure = ref(false)
const ready = ref(false)
let scene: ReturnType<typeof createFactoryScene> | undefined

function update() {
  scene?.update(props.samples, props.selectedId, props.controls, props.paused)
}
onMounted(() => {
  if (!container.value) return
  try {
    scene = createFactoryScene(container.value, (id) => emit('select', id))
    update()
    ready.value = true
  } catch (error) {
    failure.value = true
    console.error('三维场景初始化失败', error)
  }
})
watch(() => [props.samples, props.selectedId, props.controls, props.paused], update, { deep: true })
onBeforeUnmount(() => scene?.dispose())
</script>

<template>
  <section class="scene-panel panel" aria-label="产线三维场景">
    <div class="scene-topbar">
      <div class="scene-title">
        <Box :size="17" /><span>产线空间</span><span class="subtle">/</span
        ><span class="subtle">装配一线</span>
      </div>
      <button
        class="icon-button"
        title="重置视角"
        aria-label="重置视角"
        @click="scene?.resetCamera()"
      >
        <RotateCcw :size="16" />
      </button>
    </div>
    <div ref="container" class="scene-canvas" data-testid="factory-scene" :data-ready="ready">
      <div v-if="failure" class="scene-fallback">
        <Box :size="30" /><strong>当前浏览器无法启动三维场景</strong
        ><span>请开启浏览器硬件加速；设备列表与监控仍可使用。</span>
      </div>
    </div>
    <div class="scene-footer">
      <span><MousePointer2 :size="13" /> 拖动旋转 · 滚轮缩放 · 点击选择设备</span
      ><span class="scene-scale">3D / 实时映射</span>
    </div>
    <div class="scene-caption">
      <span class="live-dot" /> {{ paused ? '演示已暂停' : '模拟数据同步中' }}
    </div>
  </section>
</template>
