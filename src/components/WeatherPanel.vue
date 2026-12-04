<script setup lang="ts">
import { computed } from 'vue'
import { weatherLabels, windDirection, type WeatherState } from '../domain/weather'
const props = defineProps<{
  state: WeatherState
  time: number
  animated: boolean
  supported: boolean
}>()
defineEmits<{ 'update:animated': [value: boolean] }>()
const labels = computed(() => weatherLabels(props.state))
const remaining = computed(() => {
  const seconds = Math.max(0, Math.ceil(props.state.phaseEnd - props.time))
  return seconds >= 60 ? `约 ${Math.ceil(seconds / 60)} 分钟` : '不足 1 分钟'
})
</script>
<template>
  <section class="weather-panel" aria-label="自动模拟天气">
    <div class="weather-heading"><b>自动天气</b><span>随机演变 · 仅视觉模拟</span></div>
    <template v-if="supported">
      <div class="weather-tags">
        <span v-for="label in labels" :key="label">{{ label }}</span>
      </div>
      <div class="weather-meta">
        <span>风吹向{{ windDirection(state) }} · {{ Math.round(state.wind * 100) }}% 风力</span
        ><label
          ><input
            type="checkbox"
            :checked="animated"
            aria-label="天气动画"
            @change="$emit('update:animated', ($event.target as HTMLInputElement).checked)"
          />动画</label
        >
      </div>
      <small
        >{{ state.phase }}阶段 · {{ remaining }} · 演习时间<br />缓慢演变，随演习暂停与回看</small
      >
    </template>
    <p v-else>天气效果在程序沙盘显示</p>
  </section>
</template>
<style scoped>
.weather-panel {
  margin-top: 8px;
  border-top: 1px solid #b9c9ad33;
  padding-top: 7px;
  text-align: left;
  min-width: 185px;
}
.weather-heading,
.weather-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.weather-heading b {
  font-size: 11px;
  font-weight: 500;
}
.weather-heading span,
small,
.weather-meta {
  font-size: 9px;
  color: #bac9bb;
}
.weather-tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  margin: 7px 0;
}
.weather-tags span {
  border: 1px solid #becfd044;
  border-radius: 3px;
  color: #e3ebdb;
  background: #adbcaf0b;
  padding: 2px 6px;
  font-size: 11px;
}
.weather-meta label {
  display: flex;
  align-items: center;
  gap: 3px;
}
input {
  width: auto;
  accent-color: #dfcd8b;
}
small {
  display: block;
  margin-top: 6px;
  line-height: 1.4;
}
</style>
