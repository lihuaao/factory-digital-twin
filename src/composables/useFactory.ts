import { computed, onScopeDispose, reactive, ref } from 'vue'
import { devices } from '../domain/devices'
import { alarmMessage } from '../domain/simulator'
import type {
  AlarmEvent,
  DeviceControl,
  Telemetry,
  TelemetryFrame,
  TelemetryPoint,
} from '../domain/types'
import { MockTelemetrySource } from '../services/MockTelemetrySource'

export function useFactory() {
  const source = new MockTelemetrySource(devices)
  const selectedId = ref(devices[0]!.id)
  const samples = ref<Telemetry[]>([])
  const alarms = ref<AlarmEvent[]>([])
  const paused = ref(false)
  const updatedAt = ref(Date.now())
  const histories = reactive<Record<string, TelemetryPoint[]>>({})
  const controls = reactive<Record<string, DeviceControl>>(
    Object.fromEntries(
      devices.map((device, index) => [
        device.id,
        { load: 65 + index * 7, running: true, coolingFault: false },
      ]),
    ),
  )

  function receive(frame: TelemetryFrame) {
    samples.value = frame.samples
    updatedAt.value = Date.now()
    for (const sample of frame.samples) {
      const history = histories[sample.deviceId] ?? (histories[sample.deviceId] = [])
      if (history.at(-1)?.timestamp !== sample.timestamp)
        history.push({ timestamp: sample.timestamp, temperature: sample.temperature })
      if (history.length > 60) history.splice(0, history.length - 60)
      const activeAlarm = alarms.value.find(
        (alarm) => alarm.deviceId === sample.deviceId && !alarm.resolvedAt,
      )
      const device = devices.find((item) => item.id === sample.deviceId)!
      if (sample.status === 'alarm' && !activeAlarm) {
        alarms.value.unshift({
          id: `${sample.deviceId}-${sample.timestamp}`,
          deviceId: sample.deviceId,
          deviceName: device.name,
          startedAt: sample.timestamp,
          acknowledged: false,
          message: alarmMessage(sample, device),
        })
      } else if (sample.status === 'alarm' && activeAlarm) {
        activeAlarm.message = alarmMessage(sample, device)
      } else if (sample.status !== 'alarm' && activeAlarm) {
        activeAlarm.resolvedAt = sample.timestamp
      }
    }
    if (alarms.value.length > 100) alarms.value.length = 100
  }

  function setControl(id: string, patch: Partial<DeviceControl>) {
    if (!controls[id]) return
    Object.assign(controls[id], patch)
    source.setControl(id, patch)
  }

  function togglePause() {
    paused.value = !paused.value
    if (paused.value) source.stop()
    else source.start(receive)
  }

  function acknowledge(id: string) {
    const alarm = alarms.value.find((item) => item.id === id)
    if (alarm) alarm.acknowledged = true
  }

  source.start(receive)
  onScopeDispose(() => source.stop())

  const selectedDevice = computed(
    () => devices.find((device) => device.id === selectedId.value) ?? devices[0]!,
  )
  const selectedSample = computed(
    () => samples.value.find((sample) => sample.deviceId === selectedId.value) ?? samples.value[0]!,
  )
  const selectedHistory = computed(() => histories[selectedId.value] ?? [])
  const selectedControl = computed(() => controls[selectedId.value]!)
  const activeAlarms = computed(() => alarms.value.filter((alarm) => !alarm.resolvedAt))
  const runningCount = computed(
    () => samples.value.filter((sample) => controls[sample.deviceId]?.running).length,
  )
  const totalPower = computed(() => samples.value.reduce((sum, sample) => sum + sample.power, 0))
  // Station counts are not summed: downstream completions represent finished goods.
  const completedUnits = computed(
    () => samples.value.find((sample) => sample.deviceId === 'R-301')?.completedUnits ?? 0,
  )

  return {
    devices,
    selectedId,
    samples,
    alarms,
    paused,
    updatedAt,
    controls,
    selectedDevice,
    selectedSample,
    selectedHistory,
    selectedControl,
    activeAlarms,
    runningCount,
    totalPower,
    completedUnits,
    setControl,
    togglePause,
    acknowledge,
  }
}
