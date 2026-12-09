<template>
  <view class="row" :class="role">
    <text v-if="role === 'system'" class="sys-line">{{ text }}</text>
    <view v-else class="bubble">
      <text class="txt">{{ text }}</text>
    </view>
    <!-- #ifdef H5 -->
    <text v-if="SHOW_AI_LABEL && ai && role === 'assistant'" class="ai-tag">AI 生成</text>
    <!-- #endif -->
  </view>
</template>
<script setup lang="ts">
import { SHOW_AI_LABEL } from '../config/flags'
defineProps<{ role: 'user' | 'assistant' | 'system'; text: string; ai?: boolean }>()
</script>
<style scoped>
.row {
  display: flex;
  margin: 16rpx 24rpx;
  flex-direction: column;
}
.row.user {
  justify-content: flex-end;
  align-items: flex-end;
}
.row.assistant,
.row.system {
  justify-content: flex-start;
}
.bubble {
  max-width: 82%;
  padding: 22rpx 28rpx;
  border-radius: 24rpx;
  line-height: 1.65;
}
.user .bubble {
  background: #d8ebe0;
  border-top-right-radius: 8rpx;
}
.assistant .bubble,
.system .bubble {
  background: #ffffff;
  border: 1px solid #e6ece8;
  border-top-left-radius: 8rpx;
}
.ai-tag {
  font-size: 20rpx;
  color: #9aa8a0;
  margin: 4rpx 6rpx 0;
}
.sys-line {
  align-self: center;
  font-size: 22rpx;
  color: #9aa39e;
  line-height: 1.6;
  text-align: center;
  padding: 4rpx 24rpx;
}
.txt {
  font-size: 30rpx;
  color: #2c3a32;
  white-space: pre-wrap;
}
</style>
