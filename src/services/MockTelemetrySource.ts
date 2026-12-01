import { initialTelemetry, sanitizeControl, simulateDevice } from '../domain/simulator'
import type {
  DeviceControl,
  DeviceDefinition,
  Telemetry,
  TelemetryFrame,
  TelemetrySource,
} from '../domain/types'

export class MockTelemetrySource implements TelemetrySource {
  private timer: ReturnType<typeof setInterval> | undefined
  private samples: Telemetry[]
  private controls: Record<string, DeviceControl>
  private lastTick = 0

  constructor(private readonly definitions: DeviceDefinition[]) {
    this.samples = definitions.map((device, index) =>
      initialTelemetry(device, Date.now(), 65 + index * 7),
    )
    this.controls = Object.fromEntries(
      definitions.map((device, index) => [
        device.id,
        { load: 65 + index * 7, running: true, coolingFault: false },
      ]),
    )
  }

  start(onFrame: (frame: TelemetryFrame) => void): void {
    this.stop()
    this.lastTick = Date.now()
    onFrame({ samples: this.samples.map((sample) => ({ ...sample })) })
    this.timer = setInterval(() => {
      const now = Date.now()
      const elapsed = (now - this.lastTick) / 1000
      this.lastTick = now
      this.samples = this.samples.map((sample, index) => {
        const device = this.definitions[index]!
        return simulateDevice(sample, device, this.controls[device.id]!, elapsed, now)
      })
      onFrame({ samples: this.samples.map((sample) => ({ ...sample })) })
    }, 1000)
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
  }

  setControl(deviceId: string, patch: Partial<DeviceControl>): void {
    const current = this.controls[deviceId]
    if (!current) return
    this.controls[deviceId] = sanitizeControl({ ...current, ...patch })
  }
}
