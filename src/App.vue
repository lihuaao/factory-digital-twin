<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
const mode = new URLSearchParams(location.search).get('view')
const pages = {
  factory: { title: '工厂数字孪生', load: () => import('./FactoryDashboard.vue') },
  valley: { title: '山地三维态势', load: () => import('./MountainDashboard.vue') },
  board: { title: '雾岬湾 · 联合演习', load: () => import('./BattleDashboard.vue') },
}
const selected = mode === 'factory' || mode === 'valley' ? pages[mode] : pages.board
document.title = `TwinWorks · ${selected.title}`
const Dashboard = defineAsyncComponent(selected.load)
</script>
<template><Dashboard /></template>
