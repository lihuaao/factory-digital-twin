<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  createMountainScene,
  type CameraMode,
  type MountainState,
} from '../scene/createMountainScene'
const props = defineProps<{ state: MountainState }>()
const emit = defineEmits<{ select: [id: string]; camera: [mode: CameraMode] }>()
const container = ref<HTMLDivElement>()
const ready = ref(false),
  failed = ref(false)
let scene: ReturnType<typeof createMountainScene> | undefined
onMounted(() => {
  if (!container.value) return
  try {
    scene = createMountainScene(
      container.value,
      (id) => emit('select', id),
      (mode) => emit('camera', mode),
    )
    scene.update(props.state)
    ready.value = true
  } catch (error) {
    failed.value = true
    console.error('山地场景初始化失败', error)
  }
})
watch(
  () => props.state,
  (state) => scene?.update(state),
  { deep: true },
)
onBeforeUnmount(() => scene?.dispose())
defineExpose({ setCamera: (mode: CameraMode) => scene?.setCamera(mode) })
</script>
<template>
  <div
    ref="container"
    class="world-canvas mountain-canvas"
    data-testid="mountain-scene"
    :data-ready="ready"
  >
    <div v-if="failed" class="scene-fallback">
      <strong>三维场景暂不可用</strong
      ><span>请开启浏览器硬件加速。仍可通过目录和时间轴查看模拟状态。</span>
    </div>
  </div>
</template>
