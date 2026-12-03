<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
const mode = new URLSearchParams(location.search).get('view')
const pages = {
  skirmish: { title: '全军出击 · 即时对战', load: () => import('./SkirmishDashboard.vue') },
  factory: { title: '工厂数字孪生', load: () => import('./FactoryDashboard.vue') },
  valley: { title: '山地三维态势', load: () => import('./MountainDashboard.vue') },
  harbor: { title: '雾岬港争夺', load: () => import('./HarborDashboard.vue') },
  base: { title: '雾岬湾 · 基地争夺', load: () => import('./BattleDashboard.vue') },
  board: { title: '雾岬湾 · 联合演习', load: () => import('./BattleDashboard.vue') },
}
const selected =
  mode === 'factory' || mode === 'valley' || mode === 'board' || mode === 'base'
    ? pages[mode]
    : mode === 'harbor'
      ? pages.harbor
      : pages.skirmish
document.title = `TwinWorks · ${selected.title}`
const Dashboard = defineAsyncComponent(selected.load)
</script>
<template><Dashboard /></template>
