<script setup lang="ts">
import { computed } from 'vue'
import { memberCount, type Formation, type Support } from '../domain/battleBoard'
import { composition, formationInfo } from '../domain/formationCatalog'
const props = defineProps<{ unit: Formation; strength: number; support?: Support }>()
const info = computed(() => formationInfo(props.unit))
</script>
<template>
  <div v-if="unit.profile" class="formation-details" aria-label="编队编成">
    <b>{{ info.branch }} · {{ info.label }}</b>
    <p>{{ composition(unit, memberCount(unit, strength)) || '成员已全部退出' }}</p>
    <p>{{ info.role }}</p>
    <small
      >游戏速度 {{ info.speed }} 格/秒 · {{ support?.logistics ? '补给已连接' : '无补给支援' }} ·
      {{ support?.command ? '通信协同中' : '无通信支援' }}</small
    >
    <details>
      <summary>协同与补给规则</summary>
      <p>
        42 格内同阵营、同通行域共享支援。脱离交锋后，有补给时每 5 秒恢复 1
        耐久；通信支援使每秒交锋减损少 1 点。支援成员退出后效果消失。均为游戏参数。
      </p>
    </details>
  </div>
</template>
<style scoped>
.formation-details {
  padding: 10px 12px;
  border-top: 1px solid #70827644;
  font-size: 12px;
  line-height: 1.65;
  color: #d3ddcc;
}
.formation-details b {
  color: #ffe2a2;
}
.formation-details p {
  margin: 5px 0;
}
.formation-details small,
.formation-details details {
  font-size: 11px;
  color: #b9c8b7;
}
.formation-details summary {
  cursor: pointer;
  margin-top: 7px;
}
</style>
