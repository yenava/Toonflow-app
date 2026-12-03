<template>
  <el-space direction="vertical" alignment="start">
    <el-text>在 OpenCC 官网管理 API Key、余额和用量。</el-text>
    <el-link href="https://apiopencc.com" target="_blank" rel="noopener noreferrer" type="primary">打开 OpenCC</el-link>
    <el-space v-if="!multiTenantEnabled" wrap>
      <el-button @click="openSettingsPanel?.('languageModel')">配置文本模型</el-button>
      <el-button @click="openSettingsPanel?.('mediaModel')">配置媒体模型</el-button>
    </el-space>
  </el-space>
</template>

<script setup lang="ts">
import { inject } from "vue";
import { multiTenantEnabled } from "@/stores/settings";

const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");
</script>
