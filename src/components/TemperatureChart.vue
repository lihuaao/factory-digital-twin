<script setup lang="ts">
import { computed } from 'vue'
import type { TelemetryPoint } from '../domain/types'

const props = defineProps<{ points: TelemetryPoint[]; limit: number }>()
const path = computed(() =>
  props.points
    .map(
      (point, index) =>
        `${index ? 'L' : 'M'}${42 + (index / Math.max(59, props.points.length - 1)) * 550},${154 - (Math.min(110, Math.max(0, point.temperature)) / 110) * 130}`,
    )
    .join(' '),
)
const area = computed(() =>
  props.points.length > 1
    ? `${path.value} L${42 + ((props.points.length - 1) / Math.max(59, props.points.length - 1)) * 550},154 L42,154 Z`
    : '',
)
const thresholdY = computed(() => 154 - (props.limit / 110) * 130)
const lastPoint = computed(() => props.points.at(-1))
const lastX = computed(
  () => 42 + (Math.max(0, props.points.length - 1) / Math.max(59, props.points.length - 1)) * 550,
)
const time = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false })
</script>

<template>
  <div class="temperature-chart">
    <svg
      viewBox="0 0 620 190"
      role="img"
      :aria-label="`最近 60 个温度采样点，当前 ${lastPoint?.temperature.toFixed(1) ?? '--'} 摄氏度，告警阈值 ${limit} 摄氏度`"
    >
      <defs>
        <linearGradient id="temperature-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2d8d83" stop-opacity="0.15" />
          <stop offset="100%" stop-color="#2d8d83" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      <g v-for="tick in [0, 40, 80]" :key="tick">
        <line
          x1="42"
          x2="592"
          :y1="154 - (tick / 110) * 130"
          :y2="154 - (tick / 110) * 130"
          class="chart-grid"
        />
        <text x="29" :y="158 - (tick / 110) * 130" text-anchor="end" class="chart-axis">
          {{ tick }}
        </text>
      </g>
      <text x="14" y="13" class="chart-axis">°C</text>
      <line x1="42" x2="592" :y1="thresholdY" :y2="thresholdY" class="chart-threshold" />
      <text x="590" :y="thresholdY - 7" text-anchor="end" class="chart-threshold-label">
        告警阈值 {{ limit }} °C
      </text>
      <path v-if="area" :d="area" fill="url(#temperature-fill)" />
      <path v-if="path" :d="path" fill="none" class="chart-line" />
      <circle
        v-if="lastPoint"
        :cx="lastX"
        :cy="154 - (Math.min(110, lastPoint.temperature) / 110) * 130"
        r="3.5"
        fill="#2d8d83"
      >
        <title>{{ time(lastPoint.timestamp) }} · {{ lastPoint.temperature }} °C</title>
      </circle>
      <text x="42" y="180" class="chart-axis">
        {{ points[0] ? time(points[0].timestamp) : '--:--:--' }}
      </text>
      <text x="592" y="180" text-anchor="end" class="chart-axis">60 次采样 · 1 秒 / 次</text>
    </svg>
  </div>
</template>
