<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { deploymentType, formationInfo, type Deployment } from '../domain/formationCatalog'
import { galleryModels, galleryFormations, type GalleryItem } from '../domain/modelGallery'
import { createModelPreview } from '../scene/modelPreview'

const props = defineProps<{ deployment: Deployment }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>(),
  host = ref<HTMLElement>(),
  scroll = ref<HTMLElement>()
const mode = ref<'models' | 'formations'>('models'),
  search = ref(''),
  category = ref('全部')
const detail = ref<GalleryItem>(),
  formation = ref<GalleryItem>()
const failed = ref(false)
const entries = computed(() => (mode.value === 'models' ? galleryModels : galleryFormations))
const categories = computed(() => ['全部', ...new Set(entries.value.map((item) => item.category))])
const filtered = computed(() =>
  entries.value.filter(
    (item) =>
      (category.value === '全部' || category.value === item.category) &&
      (item.label + ' ' + item.category + ' ' + item.description).includes(search.value.trim()),
  ),
)
const memberModels = computed(() => {
  const subject = formation.value?.subject
  if (subject?.type !== 'formation') return []
  const models = new Set(formationInfo(deploymentType(subject.deployment)).members)
  return galleryModels.filter(
    (item) => item.subject.type === 'model' && models.has(item.subject.model),
  )
})
let preview: ReturnType<typeof createModelPreview> | undefined
let scrollTop = 0,
  lastItem = '',
  unmounted = false

function changeMode(value: 'models' | 'formations') {
  mode.value = value
  category.value = '全部'
  search.value = ''
  detail.value = formation.value = undefined
  scrollTop = 0
  if (scroll.value) scroll.value.scrollTop = 0
}
function openDetail(item: GalleryItem) {
  scrollTop = scroll.value?.scrollTop ?? 0
  lastItem = item.id
  formation.value = item.subject.type === 'formation' ? item : undefined
  detail.value = item
}
function openCurrent() {
  openDetail(galleryFormations.find((item) => item.id === 'formation-' + props.deployment)!)
}
async function backToOverview() {
  detail.value = undefined
  formation.value = undefined
  await nextTick()
  if (!scroll.value) return
  scroll.value.scrollTop = scrollTop
  scroll.value
    .querySelector<HTMLButtonElement>('[data-item-id="' + lastItem + '"]')
    ?.focus({ preventScroll: true })
}
async function syncViews() {
  await nextTick()
  if (unmounted || !preview || !host.value) return
  const items = detail.value ? [detail.value] : filtered.value
  preview.setViews(
    items.flatMap((item) => {
      const selector = detail.value ? '.gallery-detail-view' : '[data-preview-id="' + item.id + '"]'
      const element = host.value!.querySelector<HTMLElement>(selector)
      return element ? [{ id: item.id, subject: item.subject, element }] : []
    }),
    !!detail.value,
  )
}
watch([filtered, detail], syncViews)
onMounted(() => {
  dialog.value!.showModal()
  try {
    preview = createModelPreview(host.value!, () => {
      failed.value = true
    })
    void syncViews()
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(() => {
  unmounted = true
  preview?.dispose()
})
</script>
<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="model-gallery"
      aria-label="原创模型图鉴"
      @cancel.prevent="emit('close')"
    >
      <header>
        <div>
          <small>原创模型 · 虚构编队</small>
          <h2>{{ detail?.label ?? '模型总览' }}</h2>
        </div>
        <button @click="emit('close')" aria-label="关闭模型图鉴">关闭 ×</button>
      </header>
      <nav class="gallery-modes" aria-label="模型浏览方式">
        <button
          :aria-pressed="!detail && mode === 'models'"
          aria-label="全部模型"
          @click="changeMode('models')"
        >
          全部模型 <span>{{ galleryModels.length }}</span>
        </button>
        <button
          :aria-pressed="!detail && mode === 'formations'"
          aria-label="全部编队"
          @click="changeMode('formations')"
        >
          全部编队 <span>{{ galleryFormations.length }}</span>
        </button>
        <button @click="openCurrent">
          当前编队 · {{ formationInfo(deploymentType(deployment)).label }}
        </button>
      </nav>
      <div v-show="!detail" class="gallery-tools">
        <input
          v-model="search"
          type="search"
          aria-label="搜索模型"
          placeholder="搜索模型、建筑或编成…"
        />
        <div class="gallery-types" role="group" aria-label="模型分类">
          <button
            v-for="item in categories"
            :key="item"
            :aria-pressed="category === item"
            @click="category = item"
          >
            {{ item }}
          </button>
        </div>
      </div>
      <div
        v-if="detail"
        class="gallery-types gallery-detail-tools"
        role="group"
        aria-label="预览装备"
      >
        <button @click="backToOverview">← 返回总览</button>
        <template v-if="formation">
          <button :aria-pressed="detail.id === formation.id" @click="detail = formation">
            完整编队
          </button>
          <button
            v-for="item in memberModels"
            :key="item.id"
            :aria-pressed="detail.id === item.id"
            @click="detail = item"
          >
            {{ item.label }}
          </button>
        </template>
      </div>
      <div ref="host" class="gallery-stage">
        <div
          v-show="!detail"
          ref="scroll"
          class="gallery-scroll"
          aria-label="模型总览列表"
          tabindex="0"
        >
          <div class="gallery-grid">
            <button
              v-for="item in filtered"
              :key="item.id"
              class="gallery-card"
              :data-item-id="item.id"
              :aria-label="'放大查看' + item.label"
              @click="openDetail(item)"
            >
              <span class="gallery-thumbnail" :data-preview-id="item.id" aria-hidden="true"></span>
              <span class="gallery-card-title"
                ><strong>{{ item.label }}</strong
                ><small>{{ item.category }}</small></span
              >
              <span v-if="mode === 'formations'" class="gallery-composition">{{
                item.description
              }}</span>
            </button>
          </div>
          <p v-if="!filtered.length" class="gallery-empty" role="status">
            没有匹配的模型，试试其他名称或分类。
          </p>
        </div>
        <div
          v-if="detail"
          class="gallery-detail-view"
          aria-label="放大模型视图"
          @contextmenu.prevent
        ></div>
        <p v-if="failed" class="gallery-error" role="status">
          三维预览暂不可用，仍可浏览名称与编成。
        </p>
      </div>
      <footer>
        <template v-if="detail">
          <p>{{ formation?.description ?? detail.description }}</p>
          <div>
            <small>左键平移 · 滚轮缩放 · 右键旋转</small
            ><button @click="preview?.reset()">重置视角</button>
          </div>
        </template>
        <template v-else>
          <p>显示 {{ filtered.length }} / {{ entries.length }} 项 · 滚动浏览，点击卡片放大查看</p>
          <small>各模型独立取景，展示大小不代表实际比例。编队槽位不代表真实兵力。</small>
        </template>
      </footer>
    </dialog>
  </Teleport>
</template>
<style scoped>
.model-gallery {
  width: min(1250px, 94vw);
  height: min(920px, 92vh);
  max-height: 92vh;
  box-sizing: border-box;
  padding: 20px;
  color: #e6eedf;
  border: 1px solid #658c89;
  border-radius: 9px;
  background: #14272b;
  box-shadow: 0 25px 80px #0009;
}
.model-gallery[open] {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.model-gallery::backdrop {
  background: #061615d9;
}
.model-gallery header,
.model-gallery footer > div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.model-gallery h2 {
  font-size: 24px;
  margin: 4px 0 0;
}
.model-gallery small {
  color: #a8c3ba;
  font-size: 12px;
}
.model-gallery button {
  background: #263e3d;
  color: #e5f0dd;
  border: 1px solid #506e65;
  padding: 7px 12px;
  border-radius: 5px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.model-gallery button:hover {
  background: #35514b;
  border-color: #82aa96;
}
.model-gallery button:focus-visible,
.model-gallery input:focus-visible,
.gallery-scroll:focus-visible {
  outline: 2px solid #ffe2a2;
  outline-offset: -2px;
}
.model-gallery button[aria-pressed='true'] {
  color: #ffe6ad;
  border-color: #d8c58a;
  background: #424b39;
}
.gallery-modes,
.gallery-types {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.gallery-modes {
  padding-bottom: 12px;
  border-bottom: 1px solid #344e4c;
}
.gallery-modes span {
  margin-left: 10px;
  color: #a8c3ba;
  font-size: 12px;
}
.gallery-modes button:last-child {
  margin-left: auto;
}
.gallery-tools {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: center;
}
.gallery-tools input {
  width: 230px;
  max-width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid #506e65;
  border-radius: 5px;
  background: #102324;
  color: #e5f0dd;
  font: inherit;
  font-size: 13px;
}
.gallery-detail-tools {
  min-height: 35px;
}
.gallery-stage {
  position: relative;
  flex: 1;
  min-height: 160px;
  overflow: hidden;
}
.gallery-scroll {
  height: 100%;
  overflow-y: auto;
  scrollbar-color: #59766c #14272b;
  scrollbar-gutter: stable;
}
.gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(205px, 1fr));
  gap: 12px;
  padding: 2px;
}
.model-gallery .gallery-card {
  text-align: left;
  padding: 0;
  overflow: hidden;
  background: #1b3233;
}
.gallery-thumbnail {
  display: block;
  height: 152px;
}
.gallery-card-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 10px 12px;
}
.gallery-card-title strong {
  font-weight: 600;
}
.gallery-card-title small {
  font-size: 10px;
  flex-shrink: 0;
}
.gallery-composition {
  display: block;
  padding: 0 12px 12px;
  min-height: 34px;
  font-size: 11px;
  line-height: 1.6;
  color: #b2c9bd;
}
.gallery-detail-view {
  width: 100%;
  height: 100%;
  background: #1b3233;
  border-radius: 5px;
}
.gallery-empty {
  padding: 35px 10px;
  text-align: center;
  color: #c5d8c8;
}
.gallery-error {
  position: absolute;
  bottom: 0;
  left: 0;
  z-index: 2;
  padding: 12px;
  background: #14272bea;
}
.model-gallery footer {
  flex-shrink: 0;
  border-top: 1px solid #344e4c;
  padding-top: 10px;
  font-size: 13px;
}
.model-gallery footer p {
  margin: 0 0 8px;
}
@media (max-width: 600px) {
  .model-gallery {
    padding: 12px;
    width: 96vw;
    height: 94dvh;
    max-height: 94dvh;
  }
  .model-gallery[open] {
    gap: 8px;
  }
  .gallery-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .gallery-thumbnail {
    height: 120px;
  }
  .gallery-card-title {
    padding: 8px;
    flex-wrap: wrap;
  }
  .gallery-modes button:last-child {
    margin-left: 0;
  }
  .gallery-tools input {
    width: 100%;
  }
}
</style>
