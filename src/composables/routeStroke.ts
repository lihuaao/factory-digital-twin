import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import type { Point2 } from '../domain/scenario'

export function svgPoint(svg: SVGSVGElement, e: MouseEvent): Point2 {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
  return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]
}

// Capture only a primary route stroke. Camera gestures and existing node handles keep their own events.
export function bindRouteStroke(
  surface: SVGSVGElement | HTMLCanvasElement,
  enabled: () => boolean,
  project: (e: PointerEvent) => Point2 | undefined,
  append: (p: Point2) => void,
) {
  let stroke: { id: number; last: PointerEvent; moved: boolean } | undefined
  function sample(e: PointerEvent) {
    const p = project(e)
    if (p) append(p)
  }
  function down(e: PointerEvent) {
    if (
      !enabled() ||
      !e.isPrimary ||
      e.button !== 0 ||
      (e.target as Element).closest('[data-node]')
    )
      return
    e.stopImmediatePropagation()
    surface.setPointerCapture(e.pointerId)
    stroke = { id: e.pointerId, last: e, moved: false }
  }
  function move(e: PointerEvent) {
    if (stroke?.id !== e.pointerId) return
    e.stopImmediatePropagation()
    if (!enabled()) {
      stroke = undefined
      return
    }
    if (Math.hypot(e.clientX - stroke.last.clientX, e.clientY - stroke.last.clientY) < 7) return
    if (!stroke.moved) sample(stroke.last)
    sample(e)
    stroke = { id: e.pointerId, last: e, moved: true }
  }
  function up(e: PointerEvent) {
    if (stroke?.id !== e.pointerId) return
    e.stopImmediatePropagation()
    if (
      enabled() &&
      (!stroke.moved || stroke.last.clientX !== e.clientX || stroke.last.clientY !== e.clientY)
    )
      sample(e)
    stroke = undefined
  }
  function cancel(e: PointerEvent) {
    if (stroke?.id === e.pointerId) stroke = undefined
  }
  const el: Element = surface
  const handlers = {
    pointerdown: down,
    pointermove: move,
    pointerup: up,
    pointercancel: cancel,
    lostpointercapture: cancel,
  }
  for (const [name, fn] of Object.entries(handlers))
    el.addEventListener(name, fn as EventListener, true)
  return () => {
    for (const [name, fn] of Object.entries(handlers))
      el.removeEventListener(name, fn as EventListener, true)
  }
}

export function useMapStroke(
  svg: Ref<SVGSVGElement | undefined>,
  enabled: () => boolean,
  append: (p: Point2) => void,
) {
  let release: (() => void) | undefined
  onMounted(() => {
    release = bindRouteStroke(svg.value!, enabled, (e) => svgPoint(svg.value!, e), append)
  })
  onBeforeUnmount(() => release?.())
}
