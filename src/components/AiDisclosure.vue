<template>
  <view class="ai-bar">
    <text class="ai-text">{{ text }}</text>
  </view>
</template>
<script setup lang="ts">
import { AI_DISCLOSURE_SHORT } from '../core/safety/hotlines'
withDefaults(defineProps<{ text?: string }>(), {
  text: AI_DISCLOSURE_SHORT,
})
</script>
<style scoped>
.ai-bar {
  padding: 12rpx 24rpx;
  background: #f3f6f4;
  border-bottom: 1px solid #e4ebe6;
}
.ai-text {
  font-size: 22rpx;
  color: #5a6b60;
  line-height: 1.5;
}
</style>
