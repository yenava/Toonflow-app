<template>
  <el-card class="apiopenccProvider" shadow="never">
    <div class="providerContent">
      <div class="providerInfo">
        <div class="providerHeading">
          <el-text class="providerName" tag="strong">APIOpenCC</el-text>
          <el-tag size="small" type="success" effect="plain">默认供应商</el-tag>
          <el-tag v-if="installed" size="small" type="info" effect="plain">已添加</el-tag>
        </div>
        <el-text type="info" size="small">{{ scope === 'text' ? 'OpenAI 兼容文本接口' : 'GPT Image 2 图片与 Seedance 2.0 Fast 视频' }} · 填写自己的 API Key</el-text>
      </div>
      <el-space wrap>
        <el-link href="https://apiopencc.com" target="_blank" rel="noopener noreferrer" type="primary">打开 APIOpenCC</el-link>
        <el-button type="primary" plain :disabled="disabled" @click="emit('configure')">{{ installed ? '配置' : '添加供应商' }}</el-button>
      </el-space>
    </div>
  </el-card>
</template>

<script setup lang="ts">
defineProps<{ scope: "text" | "media"; installed: boolean; disabled?: boolean }>();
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
