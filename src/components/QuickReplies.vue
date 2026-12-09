<template>
  <view class="wrap" v-if="items && items.length">
    <view
      v-for="(it, i) in items"
      :key="i"
      class="chip"
      @click="$emit('select', it)"
    >
      <text class="chip-txt">{{ it.label }}</text>
    </view>
  </view>
</template>
<script setup lang="ts">
import type { QuickReply } from '../stores/types'
defineProps<{ items: QuickReply[] }>()
defineEmits<{ select: [QuickReply] }>()
</script>
<style scoped>
.wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  padding: 8rpx 24rpx 24rpx;
}
.chip {
  padding: 18rpx 28rpx;
  background: #fff;
  border: 1px solid #c9ddd0;
  border-radius: 999rpx;
  min-height: 72rpx;
  display: flex;
  align-items: center;
}
.chip-txt {
  font-size: 28rpx;
  color: #2f5d45;
}
</style>
