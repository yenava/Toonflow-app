<template>
  <el-card class="apiopenccProvider" shadow="never">
    <div class="providerContent">
      <img class="brandLogo" :src="logoUrl" alt="" />
      <div class="providerInfo">
        <div class="providerHeading">
          <el-text class="providerName" tag="strong">OpenCC</el-text>
          <el-tag size="small" type="success" effect="plain">官方供应商</el-tag>
        </div>
        <el-text type="info" size="small">{{ scope === 'text' ? 'OpenAI 兼容文本接口' : 'GPT Image 2 图片与 Seedance 2.0 Fast 视频' }} · 填写自己的 API Key</el-text>
      </div>
      <el-space wrap>
        <el-link href="https://apiopencc.com" target="_blank" rel="noopener noreferrer" type="primary">打开 OpenCC</el-link>
        <el-button type="primary" plain :disabled="disabled" @click="emit('configure')">配置 API Key</el-button>
      </el-space>
    </div>
    <slot />
  </el-card>
</template>

<script setup lang="ts">
import logoUrl from "@toonflow/assets/logo.svg";

defineProps<{ scope: "text" | "media"; disabled?: boolean }>();
const emit = defineEmits<{ configure: [] }>();
</script>

<style lang="scss" scoped>
.apiopenccProvider {
  margin-bottom: 16px;
  border-color: color-mix(in srgb, var(--el-color-primary) 45%, var(--el-border-color-light));
  background: color-mix(in srgb, var(--el-color-primary) 10%, var(--el-bg-color-overlay));

  .providerContent {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;

    .brandLogo {
      width: 44px;
      height: 44px;
      .dark & { filter: invert(1); }
    }

    .providerInfo {
      flex: 1;
      min-width: 200px;

      .providerHeading {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;

        .providerName { font-size: 20px; }
      }
    }
  }
}
</style>
