<template>
  <view class="crisis-entry" @click="$emit('open')">
    <text class="label">需要帮助？</text>
  </view>
</template>
<script setup lang="ts">
defineEmits<{ open: [] }>()
</script>
<style scoped>
.crisis-entry {
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: #fff5f2;
  border: 1px solid #f0cfc6;
}
.label {
  font-size: 24rpx;
  color: #b85c45;
}
</style>
