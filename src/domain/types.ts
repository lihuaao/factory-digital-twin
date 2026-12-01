export type DeviceStatus = 'running' | 'idle' | 'alarm'
export type DeviceKind = 'motor' | 'cnc' | 'robot'

export interface DeviceDefinition {
  id: string
  name: string
  kind: DeviceKind
  model: string
  station: string
  nominalRpm: number
  ratedPower: number
  cycleSeconds: number
  position: [number, number, number]
  limits: { temperature: number; vibration: number }
}

export interface DeviceControl {
  load: number
  running: boolean
  coolingFault: boolean
}

export interface Telemetry {
  deviceId: string
  timestamp: number
  temperature: number
  rpm: number
  vibration: number
  power: number
  completedUnits: number
  cycleProgress: number
  status: DeviceStatus
}

export interface TelemetryPoint {
  timestamp: number
  temperature: number
}

export interface AlarmEvent {
  id: string
  deviceId: string
  deviceName: string
  startedAt: number
  resolvedAt?: number
  acknowledged: boolean
  message: string
}

export interface TelemetryFrame {
  samples: Telemetry[]
}

// UI and scene depend on this contract, rather than a particular transport.
export interface TelemetrySource {
  start(onFrame: (frame: TelemetryFrame) => void): void
  stop(): void
  setControl(deviceId: string, patch: Partial<DeviceControl>): void
}
