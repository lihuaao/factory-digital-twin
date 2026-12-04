<script setup lang="ts">
import { computed } from 'vue'
import { facilityName, type Facility, type BaseSite } from '../domain/baseMatch'
import {
  constructionQuote,
  formatCost,
  resourceNames,
  resourceProduction,
  type Economy,
} from '../domain/constructionEconomy'
import type { Team } from '../domain/scenario'
const props = defineProps<{
  economy: Economy
  team: Team
  time: number
  supply: number
  sites: BaseSite[]
  selected?: Facility
  movingSite?: string
  disabled?: boolean
}>()
defineEmits<{
  build: [kind: Facility]
  locate: [site: BaseSite]
  move: [site: BaseSite]
  cancelMove: []
}>()
const options = computed(() =>
  (Object.keys(facilityName) as Facility[]).map((kind) => ({
    kind,
    name: facilityName[kind],
    ...constructionQuote(props.economy, kind, props.team, props.time),
  })),
)
const reports = computed(() =>
  props.economy.activity
    .filter((e) => e.team === props.team)
    .slice(-3)
    .reverse(),
)
</script>
<template>
  <section class="resource-construction" aria-label="资源与建设">
    <div class="resource-stock" aria-label="资源库存">
      <div v-for="(name, key) in resourceNames" :key="key">
        <span>{{ name }}</span><b :data-resource="key">{{ economy.resources[team][key] }}</b>
      </div>
      <div>
        <span>采矿物资</span><b>{{ supply }}</b>
      </div>
    </div>
    <p class="resource-help">
      开局建材 100 木材 / 80 钢材 / 30 化工原料。矿车返厂后物资入账；新建同类成本逐次 +10%。
      建造或搬移自动整平地基、清理植被；整块占地须位于陆地且不与设施重叠。
    </p>
    <div v-if="movingSite" class="facility-move-prompt" role="status">
      正在搬移 {{ sites.find((s) => s.id === movingSite)?.name }}。点击三维地图或区域图的新位置。
      <button @click="$emit('cancelMove')">取消搬移</button>
    </div>
    <details class="facility-manager" open>
      <summary>已建设施 · 手动搬移</summary>
      <p class="resource-help">点击「移动」后选新址；保留生产进度，不扣资源。Esc 取消。</p>
      <div class="facility-list" aria-label="已建设施">
        <div
          v-for="site in sites.filter((s) => s.team === team && s.kind !== 'hq')"
          :key="site.id"
          :data-facility="site.id"
          class="facility-item"
        >
          <button :aria-label="`定位${site.name}`" @click="$emit('locate', site)">
            <b>{{ site.name }}</b><small>{{ site.p.map(Math.round).join(', ') }}</small>
          </button>
          <button
            :aria-label="`移动${site.name}`"
            :aria-pressed="movingSite === site.id"
            :disabled="disabled"
            @click="$emit('move', site)"
          >
            移动
          </button>
        </div>
      </div>
    </details>
    <div class="construction-options" aria-label="设施布置">
      <button
        v-for="item in options"
        :key="item.kind"
        :aria-label="`布置${item.name}`"
        :disabled="disabled || !!item.reason"
        :aria-pressed="selected === item.kind"
        :title="item.reason || `点击地图选址；${formatCost(item.cost)}`"
        @click="$emit('build', item.kind)"
      >
        <b>{{ item.name }}</b><span>{{ formatCost(item.cost) }}</span
        ><small>{{ item.reason || `同类冷却 ${item.cooldown} 秒` }}</small>
      </button>
    </div>
    <details class="resource-sources">
      <summary>资源场与产出规则</summary>
      <p>精炼厂矿车自动采矿、返厂卸货；采矿物资用于训练和工业加工。</p>
      <p v-for="(recipe, key) in resourceProduction" :key="key">
        {{ facilityName[key] }}：每 {{ recipe.seconds }} 秒 +{{ recipe.amount }}
        {{ resourceNames[recipe.resource]
        }}{{ recipe.supply ? `，消耗 ${recipe.supply} 采矿物资` : '' }}。
      </p>
      <div
        v-for="site in sites.filter((s) => s.team === team && economy.production[s.id])"
        :key="site.id"
      >
        <button @click="$emit('locate', site)">{{ site.name }} ↗</button
        ><span>{{ economy.production[site.id] }}</span>
      </div>
    </details>
    <div v-if="reports.length" class="resource-events" aria-label="资源事件">
      <p v-for="(report, i) in reports" :key="i">{{ report.text }}</p>
    </div>
    <small class="resource-help">虚构教学资源；设施建成即生效，同类建设冷却分别计时。</small>
  </section>
</template>
<style scoped>
.resource-construction {
  color: #d3dece;
  font-size: 11px;
}
.resource-stock {
  position: sticky;
  top: -5px;
  z-index: 1;
  background: #10201f;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
  padding: 9px 0;
}
.resource-stock > div {
  background: #0d211dbb;
  border: 1px solid #b6c4a933;
  padding: 7px 5px;
  text-align: center;
}
.resource-stock span {
  display: block;
  color: #a6bca8;
  font-size: 9px;
  margin-bottom: 5px;
  white-space: nowrap;
}
.resource-stock b {
  font:
    17px Consolas,
    monospace;
  color: #e8ce8c;
}
.resource-help {
  font-size: 9px;
  line-height: 1.6;
  color: #9cb19e;
  margin: 5px 0 9px;
  display: block;
}
.facility-manager {
  margin: 10px 0;
  border-block: 1px solid #a2b99d33;
  padding: 9px 0;
}
.facility-manager summary {
  cursor: pointer;
}
.facility-list {
  max-height: 165px;
  overflow: auto;
}
.facility-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 5px;
  margin: 5px 0;
}
.facility-item > button:first-child {
  text-align: left;
  min-width: 0;
}
.facility-item b,
.facility-item small {
  display: block;
  font-size: 10px;
  font-weight: 400;
}
.facility-item small {
  color: #9cb19e;
  margin-top: 3px;
}
.facility-move-prompt {
  position: sticky;
  top: 60px;
  z-index: 2;
  background: #243a30;
  border: 1px solid #dfc88b;
  padding: 9px;
  line-height: 1.6;
}
.facility-move-prompt button {
  display: block;
  margin-top: 5px;
}
.construction-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
}
.construction-options button {
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 8px;
}
.construction-options b {
  font-size: 11px;
  font-weight: 500;
}
.construction-options span {
  font-size: 9px;
  color: #d1c095;
  line-height: 1.4;
}
.construction-options small {
  font-size: 9px;
  color: #93b7a1;
}
.construction-options button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.construction-options button:disabled small {
  color: #e6a583;
}
.resource-sources {
  margin-top: 10px;
  font-size: 10px;
}
.resource-sources summary {
  cursor: pointer;
}
.resource-sources p {
  font-size: 10px;
  line-height: 1.6;
  color: #a8bda9;
}
.resource-sources div {
  margin: 6px 0;
  display: grid;
  gap: 4px;
}
.resource-sources span {
  font-size: 9px;
  color: #b4c5ad;
}
.resource-events {
  margin-top: 10px;
  max-height: 85px;
  overflow: auto;
  border-top: 1px solid #a2b99d33;
}
.resource-events p {
  margin: 6px 0;
  font-size: 9px;
  line-height: 1.5;
  color: #bfd4a6;
}
</style>
