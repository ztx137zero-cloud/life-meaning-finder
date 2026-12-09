<template>
  <!-- 12-08：底部大弹层（占下半屏以上）；只用 uni 组件 + CSS，H5 / mp-weixin 通用 -->
  <view class="sheet-wrap">
    <view class="sheet">
      <view class="grabber" />
      <text class="badge">{{ action.optionalBadge || '可选的小动作' }}</text>
      <text class="title">{{ action.title }}</text>
      <text class="invite-text">{{ text }}</text>
      <text v-if="action.timeHint" class="meta">{{ action.timeHint }}</text>

      <!-- 大号主按钮：开始（直接进入读秒/计次，不再多一步预览） -->
      <view class="btn primary" @click="pick(buttons[0])">
        <text class="primary-txt">{{ buttons[0].label }}</text>
      </view>
      <!-- 视觉次要：先跳过（动作未开始） -->
      <view class="btn ghost" @click="pick(buttons[2])">
        <text class="ghost-txt">{{ buttons[2].label }}</text>
      </view>
      <!-- 次要小链接：听一句小提醒（无计时的语言提醒） -->
      <text class="link" @click="pick(buttons[1])">{{ buttons[1].label }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { INVITE_CARD_BUTTONS } from '../core/engine/dialogEngine'
import type { MicroActionDef } from '../core/scripts/actions'
import type { QuickReply } from '../stores/types'

defineProps<{ action: MicroActionDef; text: string }>()
const emit = defineEmits<{ select: [QuickReply] }>()
const buttons = INVITE_CARD_BUTTONS

function pick(b: QuickReply) {
  emit('select', { label: b.label, value: b.value })
}
</script>

<style scoped>
.sheet-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
}
.sheet {
  min-height: 56vh;
  box-sizing: border-box;
  background: #fbf8f3;
  border-top-left-radius: 40rpx;
  border-top-right-radius: 40rpx;
  box-shadow: 0 -8rpx 40rpx rgba(60, 50, 40, 0.14);
  padding: 20rpx 40rpx calc(40rpx + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
}
.grabber {
  width: 80rpx;
  height: 8rpx;
  border-radius: 999rpx;
  background: #e0d8cc;
  margin-bottom: 28rpx;
}
.badge {
  font-size: 22rpx;
  color: #6f8a9b;
  background: rgba(111, 138, 155, 0.12);
  padding: 4rpx 16rpx;
  border-radius: 999rpx;
}
.title {
  font-size: 44rpx;
  font-weight: 600;
  color: #3e3a36;
  margin: 24rpx 0 16rpx;
  text-align: center;
}
.invite-text {
  display: block;
  font-size: 30rpx;
  color: #4a4540;
  line-height: 1.7;
  text-align: center;
  margin-bottom: 12rpx;
}
.meta {
  display: block;
  font-size: 24rpx;
  color: #7a746c;
  margin-bottom: 28rpx;
  text-align: center;
}
.btn {
  width: 100%;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}
.primary {
  min-height: 112rpx;
  background: #d89a6a;
  margin-top: 8rpx;
}
.primary-txt {
  color: #fff;
  font-size: 38rpx;
  font-weight: 600;
  letter-spacing: 4rpx;
}
.ghost {
  min-height: 80rpx;
  margin-top: 20rpx;
  background: transparent;
  border: 1px solid #e3d9cc;
}
.ghost-txt {
  color: #8a847c;
  font-size: 28rpx;
}
.link {
  margin-top: 24rpx;
  padding: 12rpx 16rpx;
  font-size: 24rpx;
  color: #7a8f9c;
  text-decoration: underline;
}
</style>
