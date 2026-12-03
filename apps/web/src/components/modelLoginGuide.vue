<template>
  <div class="modelLoginGuide">
    <span>填写 OpenCC API Key 后即可使用官方模型。</span>
    <el-button type="primary" size="small" @click.stop="openLogin">配置 API Key</el-button>
  </div>
</template>

<script setup lang="ts">
import { inject } from "vue";

const { panel = "mediaModel" } = defineProps<{ panel?: "mediaModel" | "languageModel" }>();
const emit = defineEmits<{ login: [] }>();
const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");

function openLogin() {
  emit("login");
  openSettingsPanel?.(panel);
}
</script>

<style lang="scss" scoped>
.modelLoginGuide {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 16px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  white-space: normal;
}
</style>
