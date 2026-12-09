<template>
  <view class="top">
    <view class="left">
      <view v-if="showBack" class="btn" @click="$emit('back')">
        <text class="btn-txt">返回</text>
      </view>
      <CrisisBanner @open="$emit('crisis')" />
    </view>
    <text class="title">{{ title }}</text>
    <view class="right">
      <view v-if="showSettings" class="btn" @click="$emit('settings')">
        <text class="btn-txt">设置</text>
      </view>
      <!-- 微信胶囊避让占位 -->
      <view class="capsule-pad" />
    </view>
  </view>
</template>
<script setup lang="ts">
import CrisisBanner from './CrisisBanner.vue'
withDefaults(
  defineProps<{
    title?: string
    showBack?: boolean
    showSettings?: boolean
  }>(),
  { title: '陪伴对话', showBack: true, showSettings: true }
)
defineEmits<{ back: []; crisis: []; settings: [] }>()
</script>
<style scoped>
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx 20rpx;
  padding-top: calc(16rpx + env(safe-area-inset-top));
  background: #f7faf8;
  border-bottom: 1px solid #e4ebe6;
  gap: 12rpx;
}
.left,
.right {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-width: 180rpx;
}
.right {
  justify-content: flex-end;
}
.title {
  flex: 1;
  text-align: center;
  font-size: 30rpx;
  color: #2c3a32;
  font-weight: 600;
}
.btn {
  padding: 8rpx 16rpx;
}
.btn-txt {
  font-size: 26rpx;
  color: #3d6b52;
}
.capsule-pad {
  width: 20rpx;
  height: 1px;
}
</style>
