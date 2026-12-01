<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  Bell,
  BookOpen,
  Box,
  Check,
  ChevronRight,
  CircleHelp,
  Cpu,
  Factory,
  Gauge,
  Layers3,
  LayoutDashboard,
  Pause,
  Play,
  Radio,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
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
const activeNav = ref('overview')
const learnOpen = ref(false)
const learningDialog = ref<HTMLDialogElement>()
watch(learnOpen, (open) => {
  if (open) learningDialog.value?.showModal()
  else learningDialog.value?.close()
})
const timeText = computed(() =>
  new Date(updatedAt.value).toLocaleTimeString('zh-CN', { hour12: false }),
)
const statusLabels: Record<DeviceStatus, string> = {
  running: '运行中',
  idle: '已停机',
  alarm: '异常告警',
}
const selectedStatus = computed(() => selectedSample.value?.status ?? 'idle')
const select = (id: string) => {
  selectedId.value = id
}
function inspectDevice(id: string) {
  select(id)
  navigate('overview')
}
function navigate(id: string) {
  activeNav.value = id
  if (id === 'learning') {
    learnOpen.value = true
    return
  }
  document.getElementById(id)?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  })
}
function updateLoad(event: Event) {
  setControl(selectedId.value, { load: Number((event.target as HTMLInputElement).value) })
}
const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false })
const deviceStatus = (id: string) =>
  samples.value.find((sample) => sample.deviceId === id)?.status ?? 'idle'
const onEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape') learnOpen.value = false
}
window.addEventListener('keydown', onEscape)
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape))
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <a class="brand" href="#overview" @click.prevent="navigate('overview')"
        ><span class="brand-mark"><Layers3 :size="24" /></span
        ><span>TwinWorks<span class="brand-caption">工厂数字孪生</span></span></a
      >
      <div class="sidebar-group-label">工作空间</div>
      <nav class="main-nav" aria-label="主要导航">
        <button :class="{ active: activeNav === 'overview' }" @click="navigate('overview')">
          <LayoutDashboard :size="18" />产线总览<span class="nav-active-dot" />
        </button>
        <button :class="{ active: activeNav === 'equipment' }" @click="navigate('equipment')">
          <Cpu :size="18" />设备管理<span class="nav-count">03</span>
        </button>
        <button :class="{ active: activeNav === 'alarms' }" @click="navigate('alarms')">
          <Bell :size="18" />告警中心<span v-if="activeAlarms.length" class="nav-alert-count">{{
            activeAlarms.length
          }}</span>
        </button>
        <button :class="{ active: activeNav === 'learning' }" @click="navigate('learning')">
          <BookOpen :size="18" />学习手册<ArrowDownRight :size="14" class="nav-trailing" />
        </button>
      </nav>
      <div class="sidebar-group-label station-heading">当前产线</div>
      <div class="line-card">
        <span class="line-icon"><Factory :size="21" /></span>
        <div><strong>装配一线</strong><span>A 区 · 教学工厂</span></div>
        <span class="live-dot" />
      </div>
      <div class="sidebar-devices">
        <button
          v-for="device in devices"
          :key="device.id"
          :class="{ selected: selectedId === device.id }"
          @click="select(device.id)"
        >
          <span class="status-dot" :class="deviceStatus(device.id)" /><span
            >{{ device.name }}<small>{{ device.id }}</small></span
          ><ChevronRight :size="14" />
        </button>
      </div>
      <div class="sidebar-bottom">
        <div class="learning-note">
          <span class="learning-note-icon"><BookOpen :size="18" /></span
          ><strong>从一条产线开始</strong>
          <p>连接设备、数据与三维世界，<br />一步一步理解数字孪生。</p>
          <button @click="learnOpen = true">查看学习路线 <ArrowRight :size="14" /></button>
        </div>
        <div class="sidebar-version">
          <span class="avatar">L</span>
          <div>我的学习工作区<small>本地模拟 · v0.1.0</small></div>
          <ShieldCheck :size="16" />
        </div>
      </div>
    </aside>

    <div class="main-shell">
      <header class="topbar">
        <div class="breadcrumb">
          <Factory :size="17" /><span>教学工厂</span><ChevronRight :size="14" /><strong
            >装配一线</strong
          >
        </div>
        <div class="topbar-actions">
          <span class="simulation-pill"><Radio :size="13" />模拟数据</span
          ><button class="icon-button" aria-label="打开学习手册" @click="learnOpen = true">
            <CircleHelp :size="19" /></button
          ><span class="topbar-divider" /><span class="avatar">L</span>
        </div>
      </header>

      <main id="overview" class="main-content">
        <div class="page-heading">
          <div>
            <div class="eyebrow">FACTORY DIGITAL TWIN <span> / </span> 01</div>
            <h1>产线运行总览<span class="heading-dot">.</span></h1>
            <p>让每一台设备的状态，清晰可见。</p>
          </div>
          <div class="page-actions">
            <span class="update-time"
              ><span class="live-dot" :class="{ muted: paused }" />{{
                paused ? '演示已暂停' : '最近同步'
              }}<time>{{ timeText }}</time></span
            ><button class="button button-outline" :aria-pressed="paused" @click="togglePause">
              <Play v-if="paused" :size="15" /><Pause v-else :size="15" />{{
                paused ? '继续演示' : '暂停演示'
              }}
            </button>
          </div>
        </div>

        <section class="metrics-grid" aria-label="产线关键指标">
          <div class="metric-card">
            <div class="metric-top"><span>运行设备</span><Cpu :size="18" /></div>
            <div class="metric-value">
              {{ runningCount }}<span>/ {{ devices.length }} 台</span>
            </div>
            <div class="metric-bottom">
              <span class="live-dot" />{{
                runningCount === devices.length
                  ? '所有设备正在运行'
                  : `${devices.length - runningCount} 台设备已停机`
              }}
            </div>
          </div>
          <div class="metric-card">
            <div class="metric-top"><span>本次演示产出</span><Box :size="18" /></div>
            <div class="metric-value">{{ completedUnits }}<span>件</span></div>
            <div class="metric-bottom"><span class="metric-line" />按下料工位完成数统计</div>
          </div>
          <div class="metric-card">
            <div class="metric-top"><span>实时总功率</span><Zap :size="18" /></div>
            <div class="metric-value">{{ totalPower.toFixed(2) }}<span>kW</span></div>
            <div class="metric-bottom"><span class="metric-line" />三台设备模拟功率合计</div>
          </div>
          <button class="metric-card metric-alert" @click="navigate('alarms')">
            <div class="metric-top"><span>当前告警</span><Bell :size="18" /></div>
            <div class="metric-value" :class="{ 'warning-text': activeAlarms.length }">
              {{ activeAlarms.length.toString().padStart(2, '0') }}<span>条</span>
            </div>
            <div class="metric-bottom">
              <span :class="activeAlarms.length ? 'warning-dot' : 'live-dot'" />{{
                activeAlarms.length ? '有设备需要关注' : '设备状态正常'
              }}<ArrowRight :size="13" />
            </div>
          </button>
        </section>

        <div class="workspace-heading">
          <div>
            <span class="section-index">01</span>
            <h2>装配一线</h2>
            <span class="subtle">3 台设备 · 3 个工位</span>
          </div>
          <span class="workspace-legend"
            ><span class="status-dot running" />运行<span class="status-dot idle" />停机<span
              class="status-dot alarm"
            />异常</span
          >
        </div>

        <div class="workspace-grid">
          <div class="scene-column">
            <FactoryScene
              :samples="samples"
              :selected-id="selectedId"
              :controls="controls"
              :paused="paused"
              @select="select"
            />
            <section class="panel trend-panel" aria-label="设备温度趋势">
              <div class="panel-heading">
                <div>
                  <Activity :size="17" />
                  <h3>温度趋势</h3>
                  <span class="subtle">{{ selectedDevice.id }}</span>
                </div>
                <span class="trend-reading"
                  >{{ selectedSample.temperature.toFixed(1) }} <small>°C</small></span
                >
              </div>
              <TemperatureChart
                :points="selectedHistory"
                :limit="selectedDevice.limits.temperature"
              />
            </section>
          </div>

          <aside class="panel detail-panel" aria-label="选中设备详情">
            <div class="detail-heading">
              <span><SlidersHorizontal :size="16" />设备监测</span
              ><span class="text-code">LIVE DATA</span>
            </div>
            <div class="device-profile">
              <div class="device-profile-icon">
                <Cpu v-if="selectedDevice.kind === 'motor'" :size="28" /><Settings2
                  v-else-if="selectedDevice.kind === 'cnc'"
                  :size="28"
                /><Gauge v-else :size="28" />
              </div>
              <span class="status-badge" :class="selectedStatus"
                ><span class="status-dot" :class="selectedStatus" />{{
                  statusLabels[selectedStatus]
                }}</span
              >
              <h3>{{ selectedDevice.name }}</h3>
              <p>{{ selectedDevice.id }}<span> / </span>{{ selectedDevice.model }}</p>
            </div>
            <div class="device-telemetry">
              <div>
                <span>设备温度</span
                ><strong
                  :class="{
                    'warning-text': selectedSample.temperature >= selectedDevice.limits.temperature,
                  }"
                  >{{ selectedSample.temperature.toFixed(1) }}<small>°C</small></strong
                >
              </div>
              <div>
                <span>运行转速</span
                ><strong>{{ selectedSample.rpm.toLocaleString() }}<small>rpm</small></strong>
              </div>
              <div>
                <span>振动速度</span
                ><strong
                  :class="{
                    'warning-text': selectedSample.vibration >= selectedDevice.limits.vibration,
                  }"
                  >{{ selectedSample.vibration.toFixed(2) }}<small>mm/s</small></strong
                >
              </div>
              <div>
                <span>实时功率</span
                ><strong>{{ selectedSample.power.toFixed(2) }}<small>kW</small></strong>
              </div>
            </div>
            <div class="control-section">
              <div class="control-title">
                <span>模拟控制</span><span class="subtle">仅作用于演示设备</span>
              </div>
              <label class="load-label" for="device-load"
                >设备负载<output for="device-load"
                  >{{ selectedControl.load }}<span>%</span></output
                ></label
              ><input
                id="device-load"
                class="load-range"
                type="range"
                min="0"
                max="100"
                :value="selectedControl.load"
                :disabled="paused"
                @input="updateLoad"
              />
              <div class="range-ticks"><span>0%</span><span>50%</span><span>100%</span></div>
              <div class="fault-control">
                <div>
                  <label for="cooling-fault">散热故障</label><span>观察振动与温度的变化</span>
                </div>
                <label class="switch"
                  ><input
                    id="cooling-fault"
                    type="checkbox"
                    :checked="selectedControl.coolingFault"
                    :disabled="paused"
                    @change="
                      setControl(selectedId, {
                        coolingFault: ($event.target as HTMLInputElement).checked,
                      })
                    " /><span
                /></label>
              </div>
              <button
                class="button device-toggle"
                :class="selectedControl.running ? 'button-outline' : 'button-primary'"
                :disabled="paused"
                @click="setControl(selectedId, { running: !selectedControl.running })"
              >
                <Pause v-if="selectedControl.running" :size="14" /><Play v-else :size="14" />{{
                  selectedControl.running ? '停止设备' : '启动设备'
                }}
              </button>
            </div>
            <div class="detail-footnote">
              <CircleHelp :size="14" /><span
                >温度 ≥ {{ selectedDevice.limits.temperature }} °C 或振动 ≥
                {{ selectedDevice.limits.vibration }} mm/s 触发告警。</span
              >
            </div>
          </aside>
        </div>

        <section id="equipment" class="panel equipment-panel">
          <div class="panel-heading">
            <div>
              <Cpu :size="17" />
              <h3>设备列表</h3>
              <span class="count-tag">{{ devices.length }}</span>
            </div>
            <span class="subtle">点击设备查看实时监测</span>
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>设备 / 编号</th>
                  <th>所属工位</th>
                  <th>运行状态</th>
                  <th>温度</th>
                  <th>功率</th>
                  <th><span class="sr-only">操作</span></th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="device in devices"
                  :key="device.id"
                  :class="{ 'selected-row': selectedId === device.id }"
                >
                  <td>
                    <button class="table-device" @click="select(device.id)">
                      <span class="table-device-icon"><Cpu :size="17" /></span
                      ><span
                        >{{ device.name }}<small>{{ device.id }}</small></span
                      >
                    </button>
                  </td>
                  <td class="subtle">{{ device.station }}</td>
                  <td>
                    <span class="status-badge" :class="deviceStatus(device.id)"
                      ><span class="status-dot" :class="deviceStatus(device.id)" />{{
                        statusLabels[deviceStatus(device.id)]
                      }}</span
                    >
                  </td>
                  <td class="tabular">
                    {{
                      samples
                        .find((sample) => sample.deviceId === device.id)
                        ?.temperature.toFixed(1)
                    }}
                    <span class="subtle">°C</span>
                  </td>
                  <td class="tabular">
                    {{ samples.find((sample) => sample.deviceId === device.id)?.power.toFixed(2) }}
                    <span class="subtle">kW</span>
                  </td>
                  <td>
                    <button
                      class="table-action"
                      :aria-label="`查看${device.name}`"
                      @click="inspectDevice(device.id)"
                    >
                      <ArrowRight :size="16" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="alarms" class="panel alarms-panel">
          <div class="panel-heading">
            <div>
              <Bell :size="17" />
              <h3>告警记录</h3>
              <span class="count-tag">{{ alarms.length }}</span>
            </div>
            <span class="subtle">仅保留本次演示记录 · 最多 100 条</span>
          </div>
          <div v-if="!alarms.length" class="alarm-empty">
            <span class="empty-icon"><ShieldCheck :size="25" /></span>
            <div>
              <strong>一切正常，暂无告警</strong>
              <p>开启设备的“散热故障”，即可观察告警触发与恢复。</p>
            </div>
            <span class="empty-decoration">ALL SYSTEMS NORMAL</span>
          </div>
          <ul v-else class="alarm-list">
            <li v-for="alarm in alarms.slice(0, 8)" :key="alarm.id">
              <span class="alarm-list-icon" :class="{ resolved: alarm.resolvedAt }"
                ><Check v-if="alarm.resolvedAt" :size="16" /><TriangleAlert v-else :size="16"
              /></span>
              <div class="alarm-message">
                <strong
                  >{{ alarm.deviceName }}<span>{{ alarm.deviceId }}</span></strong
                >
                <p>{{ alarm.message }}</p>
                <small
                  >{{ formatTime(alarm.startedAt)
                  }}{{
                    alarm.resolvedAt ? ` · ${formatTime(alarm.resolvedAt)} 已恢复` : ' · 告警持续中'
                  }}</small
                >
              </div>
              <button
                v-if="!alarm.acknowledged"
                class="button button-outline button-small"
                @click="acknowledge(alarm.id)"
              >
                确认</button
              ><span v-else class="acknowledged"><Check :size="13" />已确认</span>
            </li>
          </ul>
        </section>

        <footer class="page-footer">
          <span>TwinWorks <span class="footer-slash">/</span> 让数字与现场连接</span
          ><span>教学模拟模型 · 尚未连接真实设备</span>
        </footer>
      </main>
    </div>

    <dialog
      ref="learningDialog"
      class="learning-dialog"
      aria-labelledby="learning-title"
      @close="learnOpen = false"
      @cancel="learnOpen = false"
      @click="learnOpen = false"
    >
      <div class="learning-content" @click.stop>
        <button
          class="icon-button learning-close"
          aria-label="关闭学习手册"
          @click="learnOpen = false"
        >
          <X :size="20" /></button
        ><span class="eyebrow">LEARNING ROADMAP</span>
        <h2 id="learning-title">你的第一条数字产线</h2>
        <p class="learning-intro">
          数字孪生通过数据把真实设备与数字模型关联起来。这一版先练习映射和监控，再逐步接入真实设备与分析模型。
        </p>
        <ol class="learning-steps">
          <li>
            <span>01</span>
            <div>
              <strong>认识三维场景</strong>
              <p>学习 Scene、Camera、Renderer、Mesh，用几何体搭出产线。</p>
              <code>src/scene/createFactoryScene.ts</code>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <strong>让数据驱动模型</strong>
              <p>用 deviceId 连接设备、监测值、场景对象，理解一次采样如何更新整个页面。</p>
              <code>src/composables/useFactory.ts</code>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <strong>理解异常与告警</strong>
              <p>调整负载，开启散热故障，观察告警触发、确认和恢复的区别。</p>
              <code>src/domain/simulator.ts</code>
            </div>
          </li>
          <li>
            <span>04</span>
            <div>
              <strong>连接真实世界</strong>
              <p>下一阶段加入 WebSocket 数据服务、历史存储，再通过网关接入 MQTT / OPC UA。</p>
              <code>src/domain/types.ts → TelemetrySource</code>
            </div>
          </li>
        </ol>
        <div class="learning-bottom">
          <BookOpen :size="17" /><span
            >详细说明见项目中的 README.md 与 docs/learning-roadmap.md。</span
          >
        </div>
        <button class="button button-primary" @click="learnOpen = false">
          开始探索 <ArrowRight :size="15" />
        </button>
      </div>
    </dialog>
  </div>
</template>
