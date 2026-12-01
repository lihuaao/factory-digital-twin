<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
defineExpose({ resetCamera: () => scene?.resetCamera(), topView: () => scene?.topView() })
</script>
<template>
  <div
    ref="container"
    class="world-canvas"
    data-testid="factory-scene"
    :data-ready="ready"
    aria-label="产线三维场景"
  >
    <div v-if="failure" class="scene-fallback">
      <strong>当前浏览器无法启动三维场景</strong
      ><span>请开启浏览器硬件加速；设备目录与监控仍可使用。</span>
    </div>
  </div>
</template>
