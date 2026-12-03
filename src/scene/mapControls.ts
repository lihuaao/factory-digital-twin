import { MOUSE } from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// 地图操作统一：左键沿地面拖动，滚轮调整距离，右键绕观察点旋转。
export function configureMapControls(orbit: OrbitControls) {
  orbit.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }
  orbit.enablePan = true
  orbit.screenSpacePanning = false
}
