<template>
  <view class="page">
    <AppTopBar title="我的小脚印" @back="goBack" @crisis="goCrisis" @settings="goSettings" />
    <AiDisclosure />
    <scroll-view scroll-y class="main">
      <view class="hero">
        <text class="h1">{{ title }}</text>
        <text class="sub">只保存在这台设备上。不打分，不计天数，想看就看。</text>
      </view>

      <!-- 20 §1：P7 页内回顾对话（R-1 → R-5，可选意义小事 M-1～M-3）；纯脚本 -->
      <view v-if="reviewActive" class="review">
        <MessageBubble v-for="(l, i) in review.lines" :key="i" :role="l.role" :text="l.text" />
        <view v-if="review.buttons.length" class="rv-btns">
          <view
            v-for="b in review.buttons"
            :key="b.value"
            class="chip"
            @click="onReviewButton(b)"
          >
            <text class="chip-txt">{{ b.label }}</text>
          </view>
        </view>
        <view v-if="review.allowInput" class="rv-input-row">
          <input
            v-model="reviewDraft"
            class="input rv-input"
            type="text"
            maxlength="60"
            confirm-type="send"
            placeholder="想说的话可以写在这里（可选）"
            @confirm="sendReviewText"
          />
          <view class="send" @click="sendReviewText">
            <text class="send-txt">发送</text>
          </view>
        </view>
      </view>

      <!-- 20 §1.6 空记录：页面卡片 + 一句温和的对话气泡 -->
      <view v-if="!groups.length" class="card soft">
        <text class="p">{{ emptyText }}</text>
      </view>
      <!-- 危机当天 / 本会话危机等安全不满足时不出这句邀请式气泡，只留卡片 -->
      <view v-if="!groups.length && !safetyBlocked" class="bubble">
        <text class="p">{{ emptyBubble }}</text>
      </view>

      <view v-for="g in groups" :key="g.date" class="group">
        <text class="date">{{ g.label }}</text>
        <view class="card">
          <view v-for="f in g.items" :key="f.at + f.kind + f.text" class="item">
            <view class="dot" :class="f.kind" />
            <text class="line">{{ lineOf(f) }}</text>
          </view>
        </view>
      </view>

      <view v-if="groups.length && !reviewActive" class="bubble">
        <text class="p">{{ reflection }}</text>
      </view>

      <!-- 可选输入：对我有意义的小事（危机当天只读，不出输入） -->
      <view v-if="!readOnly && !reviewActive" class="card">
        <text class="p small">{{ namingPrompt }}</text>
        <input
          v-model="draft"
          class="input"
          type="text"
          maxlength="60"
          confirm-type="done"
          placeholder="写一句也行，不写也行"
          @confirm="saveMeaning"
        />
        <view v-if="draft.trim()" class="btn ghost" @click="saveMeaning">
          <text class="btn-txt">记下这一句</text>
        </view>
      </view>

      <view class="btn primary" @click="goBack">
        <text class="btn-txt light">今天就到这里</text>
      </view>
      <view v-if="hasAny" class="btn link" @click="askClear">
        <text class="btn-txt muted">清除我的小脚印</text>
      </view>
      <text class="hint">需要帮助时：心理援助热线 12356｜紧急 110 / 120</text>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import AppTopBar from '../../components/AppTopBar.vue'
import AiDisclosure from '../../components/AiDisclosure.vue'
import MessageBubble from '../../components/MessageBubble.vue'
import { persist, addFootprint, clearFootprints, markCrisisSignal } from '../../stores/sessionStore'
import type { FootprintEntry, QuickReply } from '../../stores/types'
import { todayLocalDate } from '../../stores/types'
import { detectCrisis } from '../../core/engine/crisisDetector'
import {
  startReview,
  reviewSafetyBlocked,
  handleReview,
  REVIEW_COPY,
  type ReviewState,
} from '../../core/engine/footprintReview'

// 10 §5.8 P7 文案槽位
const title = '我们一起看见过的这些小事'
const reflection = '这些事都不大，但每一件都是你让它发生的。'
const namingPrompt =
  '如果你愿意，可以用自己的话写一句：哪一件让你觉得「活着还不错」？不想写也完全可以。'
const emptyText = REVIEW_COPY.emptyCard
const emptyBubble = REVIEW_COPY.emptyBubble

const review = ref<ReviewState>({ node: 'silent', lines: [], buttons: [], allowInput: false, meaningText: '' })
const reviewDraft = ref('')
/** 有回顾对话内容时显示（含收尾后保留已说的内容） */
const safetyBlocked = computed(() => reviewSafetyBlocked())
const reviewActive = computed(() => review.value.node !== 'silent' && review.value.lines.length > 0)

onLoad(() => {
  review.value = startReview()
})

function afterReview() {
  if (review.value.crisis) {
    review.value.crisis = false
    uni.navigateTo({ url: '/pages/crisis/index?from=signal' })
  }
}

function onReviewButton(b: QuickReply) {
  handleReview(review.value, '', b.value, b.label)
  afterReview()
}

function sendReviewText() {
  const t = reviewDraft.value.trim()
  if (!t) return
  reviewDraft.value = ''
  handleReview(review.value, t)
  afterReview()
}

const draft = ref('')

/** 危机当天：只读浏览（不出输入框，不出任何邀请） */
const readOnly = computed(() => persist.crisisNoInviteDate === todayLocalDate())
const hasAny = computed(() => (persist.footprints || []).length > 0)

function dateLabel(d: string): string {
  const today = todayLocalDate()
  if (d === today) return '今天'
  const t = new Date()
  t.setDate(t.getDate() - 1)
  const y = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  if (d === y) return '昨天'
  const [, m, day] = d.split('-')
  return `${Number(m)}月${Number(day)}日`
}

/** 按日期倒序分组；组内也按时间倒序。不显示条数、不显示连续天数 */
const groups = computed(() => {
  const list = [...(persist.footprints || [])].sort((a, b) => b.at - a.at)
  const map: Record<string, FootprintEntry[]> = {}
  const order: string[] = []
  for (const f of list) {
    const d = f.date || todayLocalDate()
    if (!map[d]) {
      map[d] = []
      order.push(d)
    }
    map[d].push(f)
  }
  return order.map((d) => ({ date: d, label: dateLabel(d), items: map[d] }))
})

/** 每条一句肯定口吻；不标「完成 / 未完成」，done / partial 同一种说法 */
function lineOf(f: FootprintEntry): string {
  if (f.kind === 'micro') return `给「${f.text}」留了一小段时间——这是你在照顾自己。`
  if (f.kind === 'meaning') return `你写下：「${f.text}」`
  return `「${f.text}」——你让它发生了。`
}

function saveMeaning() {
  const t = draft.value.trim()
  if (!t || readOnly.value) return
  // 危机优先：输入命中危机信号 → 转危机页（signal），不记入小脚印
  if (detectCrisis(t) !== 'none') {
    draft.value = ''
    markCrisisSignal()
    uni.navigateTo({ url: '/pages/crisis/index?from=signal' })
    return
  }
  addFootprint({ kind: 'meaning', text: t })
  draft.value = ''
  uni.showToast({ title: '记下了', icon: 'none' })
}

function askClear() {
  uni.showModal({
    title: '清除我的小脚印？',
    content: '只清除这一页的记录（仅本机）。清除后无法找回，对话设置不受影响。',
    confirmText: '确认清除',
    cancelText: '先留着',
    success(res) {
      if (res.confirm) {
        clearFootprints()
        // 记录已清空：收起页内回顾对话（20 §0.5：清除后走空记录版本）
        review.value = { node: 'silent', lines: [], buttons: [], allowInput: false, meaningText: '' }
        uni.showToast({ title: '已清除', icon: 'none' })
      }
    },
  })
}

function goBack() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/onboarding/index' }) })
}
function goSettings() {
  uni.navigateTo({ url: '/pages/settings/index' })
}
function goCrisis() {
  uni.navigateTo({ url: '/pages/crisis/index?from=entry' })
}
</script>

<style scoped>
.review {
  margin-bottom: 20rpx;
}
.review :deep(.row) {
  margin-left: 0;
  margin-right: 0;
}
.rv-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  padding: 4rpx 0 12rpx;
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
.rv-input-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 8rpx;
}
.rv-input {
  flex: 1;
  margin-top: 0;
}
.send {
  min-height: 80rpx;
  padding: 0 28rpx;
  border-radius: 999rpx;
  background: #3d7a5a;
  display: flex;
  align-items: center;
  justify-content: center;
}
.send-txt {
  color: #fff;
  font-size: 28rpx;
}
.page {
  min-height: 100vh;
  background: #f7faf8;
  display: flex;
  flex-direction: column;
}
.main {
  flex: 1;
  padding: 28rpx 28rpx 80rpx;
  box-sizing: border-box;
}
.hero {
  margin: 12rpx 0 28rpx;
}
.h1 {
  display: block;
  font-size: 38rpx;
  font-weight: 700;
  color: #24352c;
  margin-bottom: 10rpx;
}
.sub {
  font-size: 24rpx;
  color: #6a7a70;
  line-height: 1.5;
}
.group {
  margin-bottom: 12rpx;
}
.date {
  display: block;
  font-size: 24rpx;
  color: #6f8a9b;
  margin: 8rpx 8rpx 10rpx;
}
.card {
  background: #fff;
  border-radius: 24rpx;
  padding: 24rpx 28rpx;
  margin-bottom: 20rpx;
  border: 1px solid #e4ebe6;
}
.card.soft {
  background: #eef6f1;
}
.item {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 10rpx 0;
}
.dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  margin-top: 16rpx;
  flex-shrink: 0;
  background: rgba(217, 162, 127, 0.75);
}
.dot.micro {
  background: rgba(111, 138, 155, 0.6);
}
.dot.meaning {
  background: rgba(61, 122, 90, 0.6);
}
.line {
  flex: 1;
  font-size: 28rpx;
  color: #2c3a32;
  line-height: 1.6;
}
.bubble {
  background: #f6f1e8;
  border-radius: 24rpx;
  padding: 24rpx 28rpx;
  margin: 8rpx 0 20rpx;
}
.p {
  font-size: 28rpx;
  color: #2c3a32;
  line-height: 1.7;
}
.p.small {
  font-size: 26rpx;
  color: #4a5a50;
}
.input {
  margin-top: 16rpx;
  min-height: 80rpx;
  background: #f3f6f4;
  border-radius: 20rpx;
  padding: 0 24rpx;
  font-size: 28rpx;
}
.btn {
  margin-top: 20rpx;
  min-height: 84rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16rpx;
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
  font-size: 28rpx;
  color: #2f5d45;
  font-weight: 600;
}
.btn-txt.light {
  color: #fff;
}
.btn-txt.muted {
  color: #7a8a80;
  font-weight: 400;
  font-size: 26rpx;
}
.hint {
  display: block;
  margin-top: 28rpx;
  text-align: center;
  font-size: 22rpx;
  color: #8a9a90;
}
</style>
