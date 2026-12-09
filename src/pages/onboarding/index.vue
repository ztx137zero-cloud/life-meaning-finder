<template>
  <view class="page">
    <AppTopBar
      title="人生意义寻找器"
      :show-back="false"
      @crisis="goCrisis"
      @settings="goSettings"
    />
    <AiDisclosure />
    <scroll-view scroll-y class="main">
      <view class="hero">
        <text class="h1">人生意义寻找器</text>
        <text class="sub">陪伴 / 自助对话小工具</text>
      </view>
      <view class="card">
        <text class="p">{{ nonTherapy }}</text>
      </view>
      <view class="card soft">
        <text class="p">我是 AI，不是真人咨询师。今天我们可以只聊一点点，也可以先看看说明。</text>
      </view>
      <!-- #ifdef H5 -->
      <text class="hint privacy">{{ aiPrivacy }}</text>
      <!-- #endif -->
      <view class="actions">
        <view class="btn primary" @click="startChat">
          <text class="btn-txt light">开始聊聊</text>
        </view>
        <view class="btn ghost" @click="goSettings">
          <text class="btn-txt">先看看介绍</text>
        </view>
        <!-- P7：回访且已有小脚印时，给一个安静的入口（不提完成率） -->
        <view v-if="hasFootprints" class="btn ghost" @click="goFootprints">
          <text class="btn-txt">看看我的小脚印</text>
        </view>
      </view>
      <text class="hint">需要帮助时：心理援助热线 12356｜紧急 110 / 120</text>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppTopBar from '../../components/AppTopBar.vue'
import AiDisclosure from '../../components/AiDisclosure.vue'
import { NON_THERAPY_LONG } from '../../core/safety/hotlines'
import { markSeenOnboarding } from '../../core/engine/dialogEngine'
import { persist, savePersist } from '../../stores/sessionStore'
import { AI_PRIVACY_NOTICE } from '../../core/safety/aiPrivacy'

const nonTherapy = NON_THERAPY_LONG
const aiPrivacy = AI_PRIVACY_NOTICE
const hasFootprints = computed(() => (persist.footprints || []).length > 0)

function goFootprints() {
  uni.navigateTo({ url: '/pages/footprints/index' })
}

function startChat() {
  markSeenOnboarding()
  persist.seenOnboarding = true
  savePersist()
  uni.navigateTo({ url: '/pages/chat/index' })
}
function goSettings() {
  uni.navigateTo({ url: '/pages/settings/index' })
}
function goCrisis() {
  uni.navigateTo({ url: '/pages/crisis/index?from=entry' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  background: #f7faf8;
  display: flex;
  flex-direction: column;
}
.main {
  flex: 1;
  padding: 32rpx 32rpx 80rpx;
  box-sizing: border-box;
}
.hero {
  margin: 24rpx 0 32rpx;
}
.h1 {
  display: block;
  font-size: 44rpx;
  font-weight: 700;
  color: #24352c;
  margin-bottom: 12rpx;
}
.sub {
  font-size: 28rpx;
  color: #5a6b60;
}
.card {
  background: #fff;
  border-radius: 24rpx;
  padding: 28rpx;
  margin-bottom: 24rpx;
  border: 1px solid #e4ebe6;
}
.card.soft {
  background: #eef6f1;
  border-color: #d5e6db;
}
.p {
  font-size: 28rpx;
  color: #2c3a32;
  line-height: 1.7;
}
.actions {
  margin-top: 16rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}
.btn {
  min-height: 96rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24rpx;
}
.btn.primary {
  background: #3d7a5a;
}
.btn.ghost {
  background: #fff;
  border: 1px solid #c9ddd0;
}
.btn-txt {
  font-size: 32rpx;
  color: #2f5d45;
  font-weight: 600;
}
.btn-txt.light {
  color: #fff;
}
.hint {
  display: block;
  margin-top: 40rpx;
  font-size: 22rpx;
  color: #7a8a80;
  text-align: center;
  line-height: 1.5;
}
.privacy {
  margin-top: 16rpx;
  text-align: left;
  line-height: 1.6;
}
</style>
