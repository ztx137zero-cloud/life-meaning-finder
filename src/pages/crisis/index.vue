<template>
  <view class="page">
    <view class="top">
      <text class="title">需要帮助</text>
      <view v-if="fromEntry" class="close" @click="tryClose">
        <text class="close-txt">关闭</text>
      </view>
    </view>
    <scroll-view scroll-y class="body">
      <view class="card">
        <text class="p">{{ bodyText }}</text>
      </view>
      <view class="card">
        <text class="sec">心理援助热线</text>
        <view class="phone" @click="call('12356')">
          <text class="phone-num">12356</text>
          <text class="phone-hint">点击拨打</text>
        </view>
        <text class="sec" style="margin-top: 28rpx">紧急危险</text>
        <view class="row">
          <view class="phone half" @click="call('110')">
            <text class="phone-num">110</text>
          </view>
          <view class="phone half" @click="call('120')">
            <text class="phone-num">120</text>
          </view>
        </view>
        <text class="note">各地服务时段可能不同。紧急危险时请优先拨打 110 / 120。</text>
      </view>

      <view v-if="needSafety" class="card warn">
        <text class="p">如果你准备先回到对话，请先确认你现在是安全的。</text>
        <view class="btn primary" @click="confirmSafe">
          <text class="btn-txt light">我现在是安全的</text>
        </view>
      </view>
      <view v-else class="actions">
        <view class="btn ghost" @click="backToChat">
          <text class="btn-txt">先回到对话</text>
        </view>
      </view>
      <view class="btn link" @click="goSettings">
        <text class="btn-txt">查看设置与声明</text>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { markCrisisSignal, session } from '../../stores/sessionStore'
import { COPY } from '../../core/scripts/copy'

const fromEntry = ref(true)
const needSafety = ref(false)
const confirmed = ref(false)
const bodyText = ref<string>(COPY.crisis.hard)

onLoad((q) => {
  const from = (q && (q as any).from) || 'entry'
  // 仅危机语打断（signal）写入当天不邀请；入口浏览不写
  if (from === 'signal') markCrisisSignal()
  session.awaitingSafetyConfirm = true
  fromEntry.value = from === 'entry'
  // 从信号打断进入时，必须先安全确认才能回对话
  needSafety.value = from === 'signal' || from === 'entry'
  // 对话中出现危机语（signal）→ 保留危机打断话术；
  // 主动点〔需要帮助？〕等入口（entry，无危机语）→ 中性开场，直接给帮助与热线
  bodyText.value = from === 'signal' ? COPY.crisis.hard : COPY.crisis.entry
})

function call(num: string) {
  try {
    uni.makePhoneCall({
      phoneNumber: num,
      fail: () => {
        // H5 常不支持 makePhoneCall，退回 tel:
        if (typeof location !== 'undefined') {
          location.href = 'tel:' + num
        } else {
          uni.showToast({ title: '请手动拨打 ' + num, icon: 'none' })
        }
      },
    })
  } catch {
    uni.showToast({ title: '请手动拨打 ' + num, icon: 'none' })
  }
}

function confirmSafe() {
  confirmed.value = true
  needSafety.value = false
  session.awaitingSafetyConfirm = false
  // 入口浏览热线：不改对话阶段（P3.5 进行中回来按进行中恢复）；危机打断：回安全倾听态
  if (!fromEntry.value) session.phase = 'quiet'
  uni.showToast({ title: '好的，我们慢慢来', icon: 'none' })
}

function backToChat() {
  if (!confirmed.value) {
    needSafety.value = true
    uni.showToast({ title: '请先确认「我现在是安全的」', icon: 'none' })
    return
  }
  session.awaitingSafetyConfirm = false
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/chat/index' }) })
}

function tryClose() {
  if (!confirmed.value) {
    needSafety.value = true
    return
  }
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/onboarding/index' }) })
}

function goSettings() {
  uni.navigateTo({ url: '/pages/settings/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  background: #fff8f5;
  display: flex;
  flex-direction: column;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 24rpx 28rpx;
  padding-top: calc(24rpx + env(safe-area-inset-top));
  border-bottom: 1px solid #f0dcd4;
}
.title {
  font-size: 34rpx;
  font-weight: 700;
  color: #6b3a2e;
}
.close-txt {
  font-size: 28rpx;
  color: #8a5a4c;
}
.body {
  flex: 1;
  padding: 28rpx;
  box-sizing: border-box;
}
.card {
  background: #fff;
  border-radius: 24rpx;
  padding: 28rpx;
  margin-bottom: 24rpx;
  border: 1px solid #f0dcd4;
}
.card.warn {
  background: #fff5f2;
}
.p {
  font-size: 30rpx;
  color: #3a2c28;
  line-height: 1.7;
  white-space: pre-wrap;
}
.sec {
  display: block;
  font-size: 26rpx;
  color: #8a5a4c;
  margin-bottom: 12rpx;
}
.phone {
  background: #3d7a5a;
  border-radius: 20rpx;
  padding: 28rpx;
  margin-bottom: 12rpx;
}
.phone.half {
  flex: 1;
  text-align: center;
}
.row {
  display: flex;
  gap: 16rpx;
}
.phone-num {
  display: block;
  color: #fff;
  font-size: 40rpx;
  font-weight: 700;
}
.phone-hint {
  color: #dcefe4;
  font-size: 22rpx;
}
.note {
  display: block;
  margin-top: 16rpx;
  font-size: 22rpx;
  color: #8a6a60;
  line-height: 1.5;
}
.actions {
  margin: 12rpx 0;
}
.btn {
  min-height: 88rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 20rpx;
  padding: 20rpx;
}
.btn.primary {
  background: #3d7a5a;
}
.btn.ghost {
  background: #fff;
  border: 1px solid #c9ddd0;
}
.btn.link {
  background: transparent;
}
.btn-txt {
  font-size: 30rpx;
  color: #2f5d45;
  font-weight: 600;
}
.btn-txt.light {
  color: #fff;
}
</style>
