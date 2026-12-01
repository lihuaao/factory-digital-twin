import { describe, expect, it } from 'vitest'
import { devices } from '../src/domain/devices'
import { alarmMessage, initialTelemetry, simulateDevice } from '../src/domain/simulator'
import type { DeviceControl } from '../src/domain/types'

const device = devices[0]!
const running: DeviceControl = { load: 65, running: true, coolingFault: false }

describe('设备模拟与告警规则', () => {
  it('稳定负载下维持正常温度、转速与产量', () => {
    let sample = initialTelemetry(device, 0)
    for (let second = 1; second <= 60; second++)
      sample = simulateDevice(sample, device, running, 1, second * 1000, () => 0.5)
    expect(sample.temperature).toBe(54)
    expect(sample.status).toBe('running')
    expect(sample.rpm).toBe(943)
    expect(sample.completedUnits).toBe(7)
  })

  it('散热故障触发振动告警，持续故障后温度也越限', () => {
    let sample = initialTelemetry(device, 0)
    const fault = { ...running, coolingFault: true }
    sample = simulateDevice(sample, device, fault, 1, 1000, () => 0.5)
    expect(sample.status).toBe('alarm')
    expect(alarmMessage(sample, device)).toContain('振动')
    for (let second = 2; second <= 30; second++)
      sample = simulateDevice(sample, device, fault, 1, second * 1000, () => 0.5)
    expect(sample.temperature).toBeGreaterThan(75)
    expect(alarmMessage(sample, device)).toContain('温度')
  })

  it('故障消除后温度逐步恢复，告警随物理量恢复', () => {
    let sample = { ...initialTelemetry(device, 0), temperature: 95 }
    sample = simulateDevice(sample, device, running, 1, 1000, () => 0.5)
    expect(sample.status).toBe('alarm')
    expect(sample.temperature).toBeGreaterThan(75)
    for (let second = 2; second <= 60; second++)
      sample = simulateDevice(sample, device, running, 1, second * 1000, () => 0.5)
    expect(sample.status).toBe('running')
    expect(sample.temperature).toBeLessThan(60)
  })

  it('停机后转速归零，停止计产且不清除尚未消退的高温', () => {
    const hot = { ...initialTelemetry(device, 0), temperature: 96, completedUnits: 10 }
    const sample = simulateDevice(hot, device, { ...running, running: false }, 1, 1000, () => 0.5)
    expect(sample.rpm).toBe(0)
    expect(sample.vibration).toBe(0)
    expect(sample.completedUnits).toBe(10)
    expect(sample.status).toBe('alarm')
    expect(sample.temperature).toBeLessThan(96)
  })

  it('对非法负载与长时间后台间隔进行边界处理', () => {
    const initial = initialTelemetry(device, 0)
    const sample = simulateDevice(
      initial,
      device,
      { ...running, load: 300 },
      500,
      500000,
      () => 0.5,
    )
    expect(sample.rpm).toBe(device.nominalRpm)
    expect(sample.completedUnits).toBe(1)
    expect(Number.isFinite(sample.temperature)).toBe(true)
    const invalid = simulateDevice(
      initial,
      device,
      { ...running, load: Number.NaN },
      Number.NaN,
      0,
      () => 0.5,
    )
    expect(invalid.rpm).toBe(0)
    expect(Number.isFinite(invalid.temperature)).toBe(true)
  })
})
