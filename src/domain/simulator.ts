import type { DeviceControl, DeviceDefinition, Telemetry } from './types'

export function sanitizeControl(control: DeviceControl): DeviceControl {
  return {
    ...control,
    load: Number.isFinite(control.load) ? Math.max(0, Math.min(100, control.load)) : 0,
  }
}

export function initialTelemetry(device: DeviceDefinition, now: number, load = 65): Telemetry {
  return {
    deviceId: device.id,
    timestamp: now,
    temperature: 28 + load * 0.4,
    rpm: Math.round((device.nominalRpm * load) / 100),
    vibration: 0.8 + load * 0.018,
    power: (device.ratedPower * load) / 100,
    completedUnits: 0,
    cycleProgress: 0,
    status: 'running',
  }
}

/** A teaching model only: coefficients require calibration before real use. */
export function simulateDevice(
  previous: Telemetry,
  device: DeviceDefinition,
  input: DeviceControl,
  elapsedSeconds: number,
  now: number,
  random = Math.random,
): Telemetry {
  const control = sanitizeControl(input)
  const dt = Number.isFinite(elapsedSeconds) ? Math.max(0, Math.min(5, elapsedSeconds)) : 0
  const activeLoad = control.running ? control.load / 100 : 0
  const targetTemperature =
    28 + 40 * activeLoad + (control.coolingFault && control.running ? 45 : 0)
  const temperature =
    previous.temperature + (targetTemperature - previous.temperature) * (1 - Math.exp(-dt / 10))
  const vibration = control.running
    ? Math.max(0, 0.8 + activeLoad * 1.8 + (control.coolingFault ? 3 : 0) + (random() - 0.5) * 0.12)
    : 0
  const cycleProgress = previous.cycleProgress + (dt * activeLoad) / device.cycleSeconds
  const finished = Math.floor(cycleProgress)
  const alarm = temperature >= device.limits.temperature || vibration >= device.limits.vibration
  return {
    deviceId: device.id,
    timestamp: now,
    temperature: Math.round(temperature * 10) / 10,
    rpm: Math.round(device.nominalRpm * activeLoad),
    vibration: Math.round(vibration * 100) / 100,
    power:
      Math.round(device.ratedPower * (activeLoad === 0 ? 0.03 : 0.15 + activeLoad * 0.85) * 100) /
      100,
    completedUnits: previous.completedUnits + finished,
    cycleProgress: cycleProgress - finished,
    status: alarm ? 'alarm' : control.running ? 'running' : 'idle',
  }
}

export function alarmMessage(sample: Telemetry, device: DeviceDefinition): string {
  const reasons: string[] = []
  if (sample.temperature >= device.limits.temperature)
    reasons.push(`温度 ${sample.temperature.toFixed(1)} °C ≥ ${device.limits.temperature} °C`)
  if (sample.vibration >= device.limits.vibration)
    reasons.push(`振动 ${sample.vibration.toFixed(2)} mm/s ≥ ${device.limits.vibration} mm/s`)
  return reasons.join('；')
}
