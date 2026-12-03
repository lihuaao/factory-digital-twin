import { computed, ref, shallowRef, watch } from 'vue'
import {
  atTime,
  bayBounds,
  extendedBounds,
  duration,
  validPoint,
  validSegment,
  type Formation,
} from '../domain/battleBoard'
import {
  preset,
  playMatch,
  sites,
  replaceRoute,
  firstDifference,
  remainingRoute,
  type Script,
  type MatchEvent,
} from '../domain/harborMatch'
import { readScript, deploy, makeStamp, type StampMember } from '../domain/harborScript'
import type { Point2, Team } from '../domain/scenario'
import { deploymentType, type Deployment } from '../domain/formationCatalog'
const DRAFT = 'twinworks.harbor.draft.v1',
  LIBRARY = 'twinworks.harbor.saves.v1'
export function useHarbor() {
  const script = shallowRef<Script>(preset()),
    baseline = shallowRef<Script | null>(null),
    saved = shallowRef<Script[]>([]),
    notice = ref('')
  const time = ref(0),
    playing = ref(false),
    speed = ref(1),
    selected = ref('B-01'),
    team = ref<Team>('blue'),
    kind = ref<Deployment>('convoy'),
    free = ref(false),
    mode = ref<'view' | 'route' | 'place'>('view'),
    draft = ref<Point2[]>([]),
    selection = ref<string[]>([]),
    template = shallowRef<StampMember[]>([]),
    useTemplate = ref(false)
  const history = shallowRef<Script[]>([]),
    future = shallowRef<Script[]>([])
  try {
    const raw = localStorage.getItem(DRAFT)
    if (raw) {
      const d = JSON.parse(raw)
      script.value = readScript(JSON.stringify(d.script))
      baseline.value = d.baseline ? readScript(JSON.stringify(d.baseline)) : null
      time.value = Math.min(duration, Math.max(0, Number(d.time) || 0))
      free.value = d.free === true
      team.value = d.team === 'red' ? 'red' : 'blue'
      selected.value =
        script.value.formations.find((u) => u.team === team.value)?.id ??
        script.value.formations[0]!.id
    }
    const lib = JSON.parse(localStorage.getItem(LIBRARY) ?? '[]')
    if (Array.isArray(lib)) saved.value = lib.map((s) => readScript(JSON.stringify(s)))
  } catch {
    notice.value = '本地记录不可用，已载入可用剧本'
  }
  const match = computed(() => playMatch(script.value)),
    oldMatch = computed(() => (baseline.value ? playMatch(baseline.value) : null)),
    difference = computed(() =>
      oldMatch.value ? firstDifference(oldMatch.value, match.value) : null,
    )
  const second = computed(() => Math.floor(time.value)),
    frame = computed(() => match.value.frames[second.value]!),
    board = computed(() => match.value.board[second.value]!),
    places = computed(() => sites(script.value.map, script.value.expanded)),
    chosen = computed(() => script.value.formations.find((u) => u.id === selected.value)),
    bounds = computed(() => (script.value.expanded ? extendedBounds : bayBounds))
  const canEdit = (u: Formation | undefined) => !!u && (free.value || u.team === team.value)
  function persist() {
    try {
      localStorage.setItem(
        DRAFT,
        JSON.stringify({
          script: script.value,
          baseline: baseline.value,
          time: time.value,
          free: free.value,
          team: team.value,
        }),
      )
    } catch {
      notice.value = '浏览器存储不可用，请导出剧本留存'
    }
  }
  watch([script, baseline, free, team], persist, { flush: 'post' })
  function cancel() {
    mode.value = 'view'
    draft.value = []
    useTemplate.value = false
  }
  function apply(s: Script) {
    history.value = [...history.value.slice(-29), script.value]
    future.value = []
    script.value = s
    cancel()
  }
  function load(s: Script) {
    script.value = s
    baseline.value = null
    history.value = []
    future.value = []
    seek(0)
    selected.value = s.formations.find((u) => u.team === team.value)?.id ?? s.formations[0]!.id
    selection.value = []
    notice.value = '剧本已载入'
  }
  function seek(t: number) {
    cancel()
    playing.value = false
    time.value = Math.max(0, Math.min(duration, t))
    notice.value = ''
  }
  function select(id: string) {
    cancel()
    selected.value = id
    selection.value = [id]
    notice.value = ''
  }
  function startEdit(m: 'place' | 'route', stamp = false) {
    if (m === 'route' && (!canEdit(chosen.value) || !board.value.strength[selected.value])) {
      notice.value = '请选择当前阵营在场的编队'
      return
    }
    seek(second.value)
    useTemplate.value = stamp
    mode.value = m
    draft.value = m === 'route' && chosen.value ? remainingRoute(chosen.value, time.value) : []
    notice.value =
      m === 'place'
        ? '点击三维场景或地图放置编队'
        : '按住左键拖动画线，右键完成路线。可拖动金色节点调整位置。'
  }
  function place(p: Point2, members: StampMember[]) {
    try {
      const s = deploy(script.value, team.value, members, p, second.value)
      const id = s.formations[script.value.formations.length]!.id
      apply(s)
      select(id)
      notice.value = '部署完成'
      return true
    } catch (e) {
      notice.value = (e as Error).message
      return false
    }
  }
  function placeAndRoute(p: Point2, k: Deployment) {
    seek(second.value)
    kind.value = k
    if (place(p, [{ ...deploymentType(k), offset: [0, 0] }])) startEdit('route')
  }
  function point(p: Point2) {
    if (mode.value === 'place') {
      place(
        p,
        useTemplate.value ? template.value : [{ ...deploymentType(kind.value), offset: [0, 0] }],
      )
      return
    }
    if (mode.value !== 'route' || !chosen.value) return
    const here = atTime(chosen.value, time.value)!
    const prior = draft.value.at(-1) ?? [here.x, here.z]
    if (Math.hypot(prior[0] - p[0], prior[1] - p[1]) < 1) return
    if (draft.value.length >= 127 || !validSegment(chosen.value.kind, prior, p, bounds.value)) {
      notice.value = '节点超限或路线经过不可通行区域'
      return
    }
    draft.value = [...draft.value, p]
    notice.value = `${draft.value.length} 个途经点`
  }
  function moveNode(i: number, p: Point2) {
    const u = chosen.value
    if (!u) return
    const next = draft.value.map((old, j) => (j === i ? p : old))
    if (replaceRoute(script.value, u.id, time.value, next) === script.value) {
      notice.value = '拖动后的路线超出可通行区域'
      return
    }
    draft.value = next
  }
  function finish() {
    if (!draft.value.length) return
    const next = replaceRoute(script.value, selected.value, time.value, draft.value)
    if (next !== script.value) {
      apply(next)
      notice.value = '已应用新路线'
    }
  }
  function relocate(id: string, p: Point2) {
    const u = script.value.formations.find((f) => f.id === id)
    if (!u || !canEdit(u) || !validPoint(u.kind, p, bounds.value)) return
    const deployment = u.orders[0]!
    if (second.value !== deployment.at) {
      notice.value = '请回到该编队的部署时刻再拖动起点'
      return
    }
    const delta: Point2 = [p[0] - deployment.points[0]![0], p[1] - deployment.points[0]![1]]
    const unit = {
      ...u,
      orders: u.orders.map((o) => ({
        ...o,
        points: o.points.map((q) => [q[0] + delta[0], q[1] + delta[1]] as Point2),
      })),
    }
    try {
      apply(
        readScript(
          JSON.stringify({
            ...script.value,
            formations: script.value.formations.map((f) => (f === u ? unit : f)),
          }),
        ),
      )
      notice.value = '部署位置和路线已平移'
    } catch {
      notice.value = '平移后部分路线经过不可通行区域'
    }
  }
  function undo(redo = false) {
    const from = redo ? future : history,
      to = redo ? history : future
    const prior = from.value.at(-1)
    if (!prior) return
    to.value = [...to.value, script.value]
    from.value = from.value.slice(0, -1)
    script.value = prior
    seek(second.value)
    if (!script.value.formations.some((u) => u.id === selected.value))
      selected.value = script.value.formations[0]!.id
  }
  function fork(e: MatchEvent) {
    baseline.value = script.value
    script.value = { ...script.value, name: script.value.name.slice(0, 52) + ' · 副本' }
    history.value = []
    future.value = []
    seek(e.time)
    const side = e.team ?? team.value
    selected.value =
      script.value.formations.find((u) => u.team === side && u.kind === 'convoy')?.id ??
      selected.value
    notice.value = '已保留原局，现在可重画路线'
  }
  function save(name: string) {
    name = name.trim().slice(0, 60)
    if (!name) {
      notice.value = '请先输入存档名称'
      return false
    }
    const s = { ...script.value, name }
    const list = [s, ...saved.value.filter((v) => v.name !== name)]
    try {
      localStorage.setItem(LIBRARY, JSON.stringify(list))
      saved.value = list
      script.value = s
      notice.value = '剧本已保存'
      return true
    } catch {
      notice.value = '存储空间不足，可导出本局'
      return false
    }
  }
  function stamp() {
    template.value = makeStamp(
      script.value.formations.filter(
        (u) => selection.value.includes(u.id) && canEdit(u) && !!board.value.strength[u.id],
      ),
      time.value,
    )
    notice.value = template.value.length
      ? `已记住 ${template.value.length} 支编队的相对位置`
      : '先在大地图按 Shift 拖框选择本方编队'
  }
  return {
    script,
    baseline,
    saved,
    notice,
    time,
    playing,
    speed,
    selected,
    team,
    kind,
    free,
    mode,
    draft,
    selection,
    template,
    history,
    future,
    match,
    oldMatch,
    difference,
    second,
    frame,
    board,
    places,
    chosen,
    bounds,
    canEdit,
    persist,
    cancel,
    apply,
    load,
    seek,
    select,
    startEdit,
    placeAndRoute,
    point,
    moveNode,
    finish,
    relocate,
    undo,
    fork,
    save,
    stamp,
  }
}
