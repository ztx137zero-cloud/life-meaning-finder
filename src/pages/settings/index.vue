<template>
  <view class="page">
    <AppTopBar
      title="设置与说明"
      :show-settings="false"
      @back="goBack"
      @crisis="goCrisis"
    />
    <scroll-view scroll-y class="main">
      <view class="card">
        <text class="h">关于本产品</text>
        <text class="p">{{ nonTherapy }}</text>
      </view>
      <view class="card">
        <text class="h">AI 说明</text>
        <!-- #ifdef H5 -->
        <text class="p">对话流程（阶段、邀请、微动作、危机提示）由本地规则决定；部分回应的文字由 AI 生成，为让说法更自然{{ SHOW_AI_LABEL ? '（气泡下标有「AI 生成」）' : '，不逐条标注' }}；你可以在下方「允许 AI 丰富回应」里随时关闭。服务不可用时自动使用本地脚本句。我是 AI，不是真人，也不是医生或心理咨询师。</text>
        <!-- #endif -->
        <!-- #ifndef H5 -->
        <text class="p">对话由 AI 本地脚本生成（首版不接实时大模型）。我是 AI，不是真人，也不是医生或心理咨询师。</text>
        <!-- #endif -->
      </view>
      <view class="card">
        <text class="h">我的小脚印</text>
        <text class="p">回看被你认下的小事、试过的小动作。只在本机，不打分、不计天数。</text>
        <view class="btn ghost" @click="goFootprints">
          <text class="btn-txt">打开我的小脚印</text>
        </view>
      </view>
      <view class="card">
        <text class="h">隐私与本地数据</text>
        <!-- #ifdef H5 -->
        <text class="p">小脚印与摘要默认只在本机；若开启「AI 丰富回应」，当前阶段、最近几轮与你提到的小事会发到我们的服务生成说法（不传身份、服务不存档）。你可以随时清除本地数据。</text>
        <!-- #endif -->
        <!-- #ifndef H5 -->
        <text class="p">小脚印与摘要仅保存在本机，不上传服务器。你可以随时清除本地数据。</text>
        <!-- #endif -->
        <!-- #ifdef H5 -->
        <text class="tiny">{{ aiPrivacy }}</text>
        <!-- #endif -->
        <view class="btn ghost" @click="askClear">
          <text class="btn-txt">清除本地数据</text>
        </view>
        <text class="tiny">清除后按首次会话处理；「我的小脚印」一并清除；「危机当天不邀请」标记也会一并清除。「暂时不要邀请」与「关闭小知识」偏好会保留。</text>
      </view>
      <view class="card">
        <text class="h">对话偏好</text>
        <view class="row-between" @click="toggleInvite">
          <text class="p">允许可选小行动邀请</text>
          <text class="toggle">{{ persist.invitePref === 'on' ? '开' : '关' }}</text>
        </view>
        <view class="row-between" style="margin-top: 20rpx" @click="toggleMotion">
          <text class="p">关闭动效（静态读秒）</text>
          <text class="toggle">{{ persist.reduceMotion ? '开' : '关' }}</text>
        </view>
        <view class="row-between" style="margin-top: 20rpx" @click="toggleKnowledge">
          <text class="p">关闭小知识</text>
          <text class="toggle">{{ persist.knowledgePref === 'off' ? '开' : '关' }}</text>
        </view>
        <!-- #ifdef H5 -->
        <view class="row-between" style="margin-top: 20rpx" @click="toggleAi">
          <text class="p">允许 AI 丰富回应</text>
          <text class="toggle">{{ persist.aiPref === 'off' ? '关' : '开' }}</text>
        </view>
        <text class="tiny">开启后，部分回应会发送到我们的服务生成不同的说法；只发送当前对话阶段、最近几轮对话和你提到的小事，不发送昵称、设备信息等身份信息。不可用时自动使用本地脚本句。危机相关的内容不会发送。</text>
        <!-- #endif -->
        <text class="tiny">小知识默认开启（展示）。对话里偶尔会出现可跳过的〔多懂一点〕短知识入口（每会话最多 1–2 条）。打开「关闭小知识」后，所有路径都不再出现。</text>
      </view>
      <view class="card">
        <text class="h">危机帮助</text>
        <text class="p">心理援助热线 12356｜紧急 110 / 120</text>
        <view class="btn ghost" @click="goCrisis">
          <text class="btn-txt">打开危机帮助</text>
        </view>
      </view>
      <view class="card soft">
        <text class="tiny">会话序号：{{ persist.sessionIndex }} · 已共察小事：{{ persist.smallActObserved ? '是' : '否' }} · 上次小事：{{ persist.lastAction || '（无）' }}</text>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import AppTopBar from '../../components/AppTopBar.vue'
import { NON_THERAPY_LONG } from '../../core/safety/hotlines'
import { persist, savePersist, clearAllLocalData } from '../../stores/sessionStore'
import { AI_PRIVACY_NOTICE } from '../../core/safety/aiPrivacy'
import { SHOW_AI_LABEL } from '../../config/flags'

const nonTherapy = NON_THERAPY_LONG
const aiPrivacy = AI_PRIVACY_NOTICE

function goBack() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/onboarding/index' }) })
}
function goFootprints() {
  uni.navigateTo({ url: '/pages/footprints/index' })
}
function goCrisis() {
  uni.navigateTo({ url: '/pages/crisis/index?from=entry' })
}
function toggleInvite() {
  persist.invitePref = persist.invitePref === 'on' ? 'off' : 'on'
  savePersist()
}
function toggleMotion() {
  persist.reduceMotion = !persist.reduceMotion
  savePersist()
}
function toggleKnowledge() {
  persist.knowledgePref = persist.knowledgePref === 'off' ? 'on' : 'off'
  savePersist()
}
function toggleAi() {
  persist.aiPref = persist.aiPref === 'off' ? 'on' : 'off'
  savePersist()
}
function askClear() {
  uni.showModal({
    title: '清除本地数据？',
    content: '将清除对话摘要、小步骤、我的小脚印、回访记录、会话计数，以及「危机当天不邀请」标记。邀请偏好与小知识偏好会保留。',
    confirmText: '确认清除',
    cancelText: '先不清除',
    success(res) {
      if (res.confirm) {
        clearAllLocalData()
        uni.showToast({ title: '已清除本地数据', icon: 'none' })
      }
    },
  })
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
  padding: 24rpx 28rpx 80rpx;
  box-sizing: border-box;
}
.card {
  background: #fff;
  border-radius: 24rpx;
  padding: 28rpx;
  margin-bottom: 20rpx;
  border: 1px solid #e4ebe6;
}
.card.soft {
  background: #eef6f1;
}
.h {
  display: block;
  font-size: 30rpx;
  font-weight: 700;
  color: #24352c;
  margin-bottom: 12rpx;
}
.p {
  font-size: 28rpx;
  color: #2c3a32;
  line-height: 1.7;
}
.tiny {
  display: block;
  margin-top: 12rpx;
  font-size: 22rpx;
  color: #7a8a80;
  line-height: 1.5;
}
.btn {
  margin-top: 20rpx;
  min-height: 80rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16rpx;
}
.btn.ghost {
  background: #fff;
  border: 1px solid #c9ddd0;
}
.btn-txt {
  font-size: 28rpx;
  color: #2f5d45;
  font-weight: 600;
}
.row-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
}
.toggle {
  font-size: 28rpx;
  color: #3d7a5a;
  font-weight: 700;
}
</style>
