<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  Activity,
  Bell,
  BookOpen,
  Box,
  Crosshair,
  Factory,
  Layers3,
  Maximize,
  Minimize,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Scan,
  X,
  Zap,
} from '@lucide/vue'
import FactoryScene from './components/FactoryScene.vue'
import TemperatureChart from './components/TemperatureChart.vue'
import { useFactory } from './composables/useFactory'
import type { DeviceStatus } from './domain/types'

const {
  devices,
  selectedId,
  samples,
  alarms,
  paused,
  updatedAt,
  selectedDevice,
  selectedSample,
  selectedControl,
  selectedHistory,
  controls,
  activeAlarms,
  runningCount,
  totalPower,
  completedUnits,
  setControl,
  togglePause,
  acknowledge,
} = useFactory()
const scene = ref<InstanceType<typeof FactoryScene>>()
const learningDialog = ref<HTMLDialogElement>()
const panelsVisible = ref(true)
const fullscreen = ref(false)
const screenMessage = ref('')
const statusLabels: Record<DeviceStatus, string> = {
  running: '运行中',
  idle: '已停机',
  alarm: '异常告警',
}
const timeText = computed(() =>
  new Date(updatedAt.value).toLocaleTimeString('zh-CN', { hour12: false }),
)
const selectedStatus = computed(() => selectedSample.value?.status ?? 'idle')
const deviceStatus = (id: string) =>
  samples.value.find((sample) => sample.deviceId === id)?.status ?? 'idle'
const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false })
function updateLoad(event: Event) {
  setControl(selectedId.value, { load: Number((event.target as HTMLInputElement).value) })
}
function syncFullscreen() {
  fullscreen.value = Boolean(document.fullscreenElement)
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
    screenMessage.value = ''
  } catch {
    screenMessage.value = '浏览器暂不支持全屏，请使用 F11。'
  }
}
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen))
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', syncFullscreen))
</script>

<template>
  <div class="command-screen" :class="{ 'panels-hidden': !panelsVisible }">
    <FactoryScene
      ref="scene"
      :samples="samples"
      :selected-id="selectedId"
      :controls="controls"
      :paused="paused"
      @select="selectedId = $event"
    />
    <div class="screen-vignette" />
    <header class="screen-header">
      <a class="brand" href="#"
        ><span class="brand-mark"><Layers3 :size="23" /></span
        ><span>TWINWORKS<small>INDUSTRIAL DIGITAL TWIN</small></span></a
      >
      <div class="screen-heading">
        <span class="eyebrow">A 区 · 智能制造中心</span>
        <h1>产线运行总览</h1>
      </div>
      <div class="header-actions">
        <span class="source-badge"><span class="live-dot" />模拟数据 · 1 Hz</span
        ><button
          class="icon-button"
          aria-label="打开学习手册"
          title="学习手册"
          @click="learningDialog?.showModal()"
        >
          <BookOpen :size="18" /></button
        ><button
          class="icon-button"
          :aria-label="fullscreen ? '退出全屏' : '进入全屏'"
          :title="fullscreen ? '退出全屏' : '进入全屏'"
          @click="toggleFullscreen"
        >
          <Minimize v-if="fullscreen" :size="18" /><Maximize v-else :size="18" />
        </button>
      </div>
    </header>
    <div class="scene-headline">
      <span class="eyebrow">LIVE / PRODUCTION LINE 01</span>
      <h2>每一次运转，都清晰可见。</h2>
      <span>装配一线 · 三维实时映射</span>
    </div>
    <aside v-show="panelsVisible" class="hud-column hud-left" aria-label="产线监控面板">
      <section class="hud-panel">
        <div class="panel-heading">
          <span><Activity :size="15" />运行概况</span><small>OVERVIEW</small>
        </div>
        <div class="hero-metric">
          <strong
            >{{ runningCount }}<i>/ {{ devices.length }}</i></strong
          ><span>运行设备</span
          ><span class="metric-pill">{{
            runningCount === devices.length ? '全线运转' : '部分停机'
          }}</span>
        </div>
        <div class="metric-pair">
          <div>
            <Box :size="16" /><strong>{{ completedUnits }}<small>件</small></strong
            ><span>末站完工</span>
          </div>
          <div>
            <Zap :size="16" /><strong>{{ totalPower.toFixed(1) }}<small>kW</small></strong
            ><span>当前总功率</span>
          </div>
        </div>
      </section>
      <section class="hud-panel">
        <div class="panel-heading">
          <span><Factory :size="15" />设备目录</span><small>03 ASSETS</small>
        </div>
        <div class="asset-list">
          <button
            v-for="(device, index) in devices"
            :key="device.id"
            :class="{ selected: selectedId === device.id }"
            :aria-pressed="selectedId === device.id"
            @click="selectedId = device.id"
          >
            <span class="asset-index">0{{ index + 1 }}</span
            ><span class="asset-name"
              >{{ device.name }}<small>{{ device.id }}</small></span
            ><span class="status-dot" :class="deviceStatus(device.id)" />
          </button>
        </div>
        <div class="panel-note">点击目录或三维设备，查看实时状态</div>
      </section>
      <section class="hud-panel alarm-panel">
        <div class="panel-heading">
          <span><Bell :size="15" />事件中心</span
          ><small>{{ activeAlarms.length }} 条持续告警</small>
        </div>
        <div class="alarm-list">
          <div v-if="!alarms.length" class="empty-state">
            <span class="empty-symbol">✓</span><strong>设备状态正常</strong
            ><span>暂无告警，持续监测中</span>
          </div>
          <article v-for="alarm in alarms.slice(0, 8)" :key="alarm.id" class="alarm-item">
            <div>
              <strong>{{ alarm.deviceName }}</strong><time>{{ formatTime(alarm.startedAt) }}</time>
            </div>
            <p>{{ alarm.message }}</p>
            <div>
              <span :class="alarm.resolvedAt ? 'resolved' : 'warning'">{{
                alarm.resolvedAt ? '已恢复' : '告警持续中'
              }}</span><span v-if="alarm.acknowledged">已确认</span
              ><button v-else class="text-button" @click="acknowledge(alarm.id)">确认</button>
            </div>
          </article>
        </div>
      </section>
    </aside>
    <aside v-show="panelsVisible" class="hud-column hud-right" aria-label="选中设备详情">
      <section class="hud-panel detail-panel">
        <div class="panel-heading">
          <span><Crosshair :size="15" />设备遥测</span><small>{{ selectedDevice.id }}</small>
        </div>
        <div class="device-title">
          <span class="eyebrow">{{ selectedDevice.model }}</span>
          <h2>{{ selectedDevice.name }}</h2>
          <span class="status-badge" :class="selectedStatus"
            ><span class="status-dot" :class="selectedStatus" />{{
              statusLabels[selectedStatus]
            }}</span
          >
        </div>
        <div class="device-telemetry">
          <div>
            <span>设备温度</span
            ><strong>{{ selectedSample?.temperature.toFixed(1) ?? '--' }}<small>°C</small></strong>
          </div>
          <div>
            <span>运行转速</span
            ><strong>{{ selectedSample?.rpm ?? '--' }}<small>rpm</small></strong>
          </div>
          <div>
            <span>振动幅度</span
            ><strong>{{ selectedSample?.vibration.toFixed(2) ?? '--' }}<small>mm/s</small></strong>
          </div>
          <div>
            <span>实时功率</span
            ><strong>{{ selectedSample?.power.toFixed(2) ?? '--' }}<small>kW</small></strong>
          </div>
        </div>
        <div class="control-section">
          <div class="section-caption"><span>模拟控制</span><small>仅作用于本地模拟器</small></div>
          <label class="load-label" for="device-load"
            >设备负载<strong>{{ selectedControl.load }}%</strong></label
          ><input
            id="device-load"
            aria-label="设备负载"
            type="range"
            min="0"
            max="100"
            :value="selectedControl.load"
            :disabled="paused"
            @input="updateLoad"
          />
          <div class="control-row">
            <label class="switch-label"
              ><input
                type="checkbox"
                aria-label="散热故障"
                :checked="selectedControl.coolingFault"
                :disabled="paused"
                @change="setControl(selectedId, { coolingFault: !selectedControl.coolingFault })"
              /><span>散热故障</span></label
            ><button
              class="outline-button"
              :disabled="paused"
              @click="setControl(selectedId, { running: !selectedControl.running })"
            >
              {{ selectedControl.running ? '停止设备' : '启动设备' }}
            </button>
          </div>
        </div>
      </section>
      <section class="hud-panel trend-panel">
        <div class="panel-heading">
          <span><Activity :size="15" />温度趋势</span><small>60 次采样</small>
        </div>
        <TemperatureChart :points="selectedHistory" :limit="selectedDevice.limits.temperature" />
        <div class="panel-note">
          {{ selectedDevice.limits.temperature }} °C 教学阈值 · 1 秒 / 次
        </div>
      </section>
    </aside>
    <nav class="scene-toolbar" aria-label="场景工具">
      <button :aria-pressed="panelsVisible" @click="panelsVisible = !panelsVisible">
        <Layers3 :size="16" />{{ panelsVisible ? '隐藏面板' : '显示面板' }}</button
      ><span class="toolbar-divider" /><button @click="scene?.resetCamera()">
        <RotateCcw :size="16" />总览</button
      ><button @click="scene?.topView()"><Scan :size="16" />俯视</button
      ><span class="toolbar-divider" /><button @click="togglePause">
        <Play v-if="paused" :size="16" /><Pause v-else :size="16" />{{
          paused ? '继续演示' : '暂停演示'
        }}
      </button>
    </nav>
    <footer class="screen-footer">
      <span
        ><Radio :size="12" />{{ paused ? '演示已暂停' : '模拟数据同步中' }}<i />{{ timeText }}</span
      ><span class="interaction-help">左键拖动 · 滚轮视高 · 右键转视角 · 点击设备</span
      ><span>TW / FACTORY · 01</span>
    </footer>
    <div v-if="screenMessage" class="screen-message" role="status">{{ screenMessage }}</div>
    <dialog ref="learningDialog" class="learning-dialog">
      <button
        class="icon-button dialog-close"
        aria-label="关闭学习手册"
        @click="learningDialog?.close()"
      >
        <X :size="20" /></button
      ><span class="eyebrow">TWINWORKS / LEARNING LAB</span>
      <h2>你的第一条数字产线</h2>
      <p>
        这里的三维设备、监控面板与告警共享同一份设备状态。试着操作一台设备，观察不同视图怎样一起变化。
      </p>
      <ol>
        <li>通过目录或三维场景选中设备。</li>
        <li>将负载调到 80%，开启“散热故障”。</li>
        <li>观察振动告警与温度上升，确认告警。</li>
        <li>关闭故障，等待温度下降，观察告警恢复。</li>
      </ol>
      <p class="learning-note">
        当前使用模拟数据、简化几何模型与教学阈值。真实数字孪生还需要现场数据接入、资产校准和模型验证。
      </p>
      <button class="primary-button" @click="learningDialog?.close()">开始探索</button>
    </dialog>
  </div>
</template>
