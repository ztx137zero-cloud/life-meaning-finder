<template>
  <view class="page">
    <AppTopBar
      title="陪伴对话"
      @back="goBack"
      @crisis="openCrisis"
      @settings="goSettings"
    />
    <AiDisclosure />
    <scroll-view
      scroll-y
      class="msgs"
      :scroll-into-view="scrollInto"
      scroll-with-animation
    >
      <template v-for="m in messages" :key="m.id">
        <MessageBubble :id="'msg-' + m.id" :role="m.role" :text="m.text" :ai="m.meta?.ai" />
      </template>
      <!-- 17：P3.5 对话内嵌动作卡（仅邀请卡〔想试一个小动作〕后） -->
      <MicroActionCard
        v-if="showCard && currentAction"
        ref="cardRef"
        :key="currentAction.id"
        :action="currentAction"
        :reduce-motion="reduceMotion"
        :resume="cardResume"
        @started="onMicroStart"
        @count="onMicroCountChange"
        @soft_done="onSoftDone"
        @skip="onSkip"
        @help="openCrisis"
        @safety-exit="onSafetyExit"
        @companion-point="onCompanionPoint"
        :companion-ai="companionAi"
      />
      <view :id="'msg-end'" style="height: 24rpx" />
      <!-- 邀请弹层出现时给底部留白，避免最新气泡被挡住 -->
      <view v-if="showInvite" style="height: 60vh" />
    </scroll-view>
    <!-- 12-08：主动邀请 = 底部大弹层（大号〔开始〕主按钮；〔先跳过〕次要；〔听一句小提醒〕小链接） -->
    <InviteSheet v-if="showInvite && inviteAction" :action="inviteAction"  :text="inviteText" @select="onQuick" />
    <QuickReplies v-if="!showCard && !showInvite" :items="latestReplies" @select="onQuick" />
    <view class="composer">
      <input
        class="input"
        v-model="draft"
        type="text"
        confirm-type="send"
        placeholder="想说的话可以写在这里（可选）"
        @confirm="sendText"
      />
      <view class="send" @click="sendText">
        <text class="send-txt">发送</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onLoad, onShow, onHide } from '@dcloudio/uni-app'
import AppTopBar from '../../components/AppTopBar.vue'
import AiDisclosure from '../../components/AiDisclosure.vue'
import MessageBubble from '../../components/MessageBubble.vue'
import QuickReplies from '../../components/QuickReplies.vue'
import MicroActionCard from '../../components/MicroActionCard.vue'
import InviteSheet from '../../components/InviteSheet.vue'
import { inviteSheet } from '../../core/session/inviteSheet'
import { messages, persist, session, markCrisisSignal } from '../../stores/sessionStore'
import { startChat, sendUserMessage } from '../../services/api/chatProvider'
import {
  completeMicroAction,
  microResumeSnapshot,
  onChatPageLeave,
  onChatPageReturn,
  onMicroCount,
  onMicroStarted,
  proactiveInviteDue,
  offerProactiveInvite,
  safetyExitMicroAction,
} from '../../core/engine/dialogEngine'
import { getMicroAction } from '../../core/scripts/actions'
import type { QuickReply } from '../../stores/types'
import { installAiEnricher, installInviteSheetAi, requestRunningCompanion, aiState, aiBusy } from '../../services/ai/aiEnrich'
import { createInviteScheduler } from '../../core/engine/inviteScheduler'
import { INVITE_IDLE_MS } from '../../config/invite'

const draft = ref('')
/** 12-08 / 23：AI 改写的陪伴语，按陪伴点缓存；每个动作进行中每点至多请求 1 次（共 ≤3 次），失败则卡内显示 23 的脚本句 */
const companionAi = ref<Record<string, string>>({})
const scrollInto = ref('msg-end')
const cardRef = ref<{ onPageResume?: () => void; start?: () => void } | null>(null)

const latestReplies = computed(() => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const q = messages[i].meta?.quickReplies
    if (q && q.length) return q
  }
  return [] as QuickReply[]
})

const showCard = computed(
  () => session.showActionCard && session.phase === 'action_running'
)
const currentAction = computed(() =>
  session.pendingActionId ? getMicroAction(session.pendingActionId) || null : null
)
const showInvite = computed(
  () => session.phase === 'invite_offer' && session.pendingInvite
)
const inviteText = computed(() => inviteSheet.text)
const inviteAction = computed(() =>
  session.pendingActionId ? getMicroAction(session.pendingActionId) || null : null
)
const cardResume = computed(() =>
  session.pendingActionId ? microResumeSnapshot(session.pendingActionId) : null
)

const reduceMotion = computed(() => {
  if (persist.reduceMotion) return true
  try {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    }
  } catch {
    /* ignore */
  }
  return false
})

function bumpScroll() {
  nextTick(() => {
    scrollInto.value = ''
    nextTick(() => {
      scrollInto.value = 'msg-end'
    })
  })
}

watch(
  () => messages.length,
  () => bumpScroll()
)
watch(showCard, () => bumpScroll())

onLoad(() => {
  if (!messages.length) startChat()
  bumpScroll()
})

// 12-08：主动邀请静默计时（≥INVITE_MIN_USER_TURNS 次发言后，静默 INVITE_IDLE_MS 弹出；正在输入 / AI 未显示完不计时）
let pageVisible = true
const scheduler = createInviteScheduler({
  idleMs: INVITE_IDLE_MS,
  eligible: () => pageVisible && proactiveInviteDue(),
  isTyping: () => draft.value.trim().length > 0,
  isAiBusy: () => aiBusy(),
  fire: () => offerProactiveInvite(),
})
watch(
  [() => messages.length, draft, () => aiState.pending, () => session.phase, () => session.userTurns, () => session.inviteShownCount],
  () => scheduler.notify()
)

onMounted(() => {
  // 混合架构：脚本先推气泡，随后（仅 H5、开关开启时）尝试用 AI 换说法，失败保留脚本句
  installAiEnricher()
  installInviteSheetAi()
  // H5：浏览器标签切走 / 锁屏
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }
})
onUnmounted(() => {
  scheduler.stop()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibility)
  }
})

function handleReturn() {
  // 17§6.3（微调）：进行中 → 保持动作卡并按时间戳刷新已过；仅已结束未答 P4 → 再问一次 P4
  cardRef.value?.onPageResume?.()
  onChatPageReturn()
  bumpScroll()
}

onShow(() => {
  pageVisible = true
  scheduler.resume()
  handleReturn()
})

onHide(() => {
  pageVisible = false
  scheduler.stop()
  // 进行中 / 预览：不拆卡；仅记录「已结束未答 P4 后离开」
  onChatPageLeave()
})

function onVisibility() {
  if (typeof document === 'undefined') return
  if (document.visibilityState === 'hidden') {
    pageVisible = false
    scheduler.stop()
    onChatPageLeave()
  } else {
    pageVisible = true
    scheduler.resume()
    handleReturn()
  }
}

function routeResult(r: {
  gotoCrisisPage?: boolean
  crisisSource?: string
  gotoActionPage?: string
  showActionCard?: boolean
  gotoFootprints?: boolean
}) {
  if (r.gotoFootprints) {
    onChatPageLeave()
    uni.navigateTo({ url: '/pages/footprints/index' })
    return
  }
  if (r.gotoCrisisPage) {
    const from = r.crisisSource === 'entry' ? 'entry' : 'signal'
    // 仅危机语打断写入当天不邀请并作废动作卡；入口浏览热线保留动作卡进度
    if (from === 'signal') {
      session.showActionCard = false
      markCrisisSignal()
    }
    uni.navigateTo({ url: '/pages/crisis/index?from=' + from })
    return
  }
  // 主路径内嵌；若需独立页可解开下行
  // if (r.gotoActionPage) uni.navigateTo({ url: '/pages/action/index?id=' + encodeURIComponent(r.gotoActionPage) })
  if (r.showActionCard) bumpScroll()
}

function onQuick(item: QuickReply) {
  const fromSheet = item.value === 'try_micro' || item.value === 'try'
  const r = sendUserMessage(item.label, item.value)
  routeResult(r)
  // 弹层〔开始〕= 直接开始读秒 / 计次（不再多一步预览）
  if (fromSheet && r.showActionCard) {
    nextTick(() => nextTick(() => setTimeout(() => cardRef.value?.start?.(), 0)))
  }
}

function sendText() {
  const t = draft.value.trim()
  if (!t) return
  draft.value = ''
  const r = sendUserMessage(t)
  routeResult(r)
}

function onMicroStart(startedAt: number) {
  if (session.pendingActionId) {
    onMicroStarted(session.pendingActionId)
    companionAi.value = {} // 新一次进行中：清掉上次的 AI 语
    bumpScroll() // 进行中卡片变高，滚到底让小字入口可见
  }
  void startedAt
}
/** 到达陪伴点（start / mid / near_suggest，各一次）：异步请求 AI 换说法；不碰计时，失败静默 */
function onCompanionPoint(p: { trigger: string; text: string }) {
  const id = session.pendingActionId
  if (!id) return
  void requestRunningCompanion(id, p.trigger, p.text).then((t) => {
    if (t && session.pendingActionId === id && session.phase === 'action_running') {
      companionAi.value = { ...companionAi.value, [p.trigger]: t }
    }
  })
}
function onSafetyExit() {
  if (!session.pendingActionId) return
  safetyExitMicroAction()
  bumpScroll()
}
function onMicroCountChange(count: number) {
  if (session.pendingActionId) onMicroCount(session.pendingActionId, count)
}

function onSoftDone() {
  if (!session.pendingActionId) return
  completeMicroAction({ actionId: session.pendingActionId, outcome: 'soft_done' })
  bumpScroll()
}
function onSkip() {
  if (!session.pendingActionId) return
  completeMicroAction({ actionId: session.pendingActionId, outcome: 'skipped' })
  bumpScroll()
}

function goBack() {
  onChatPageLeave()
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/onboarding/index' }) })
}
function goSettings() {
  onChatPageLeave()
  uni.navigateTo({ url: '/pages/settings/index' })
}
function openCrisis() {
  // 顶栏〔需要帮助？〕仅浏览热线：不写入当天不邀请、不拆动作卡、不清 pendingMicroAsk
  // 离开前记一下（ended 场景）；进行中回来由 onShow → onPageResume 按 startedAt 续计时
  onChatPageLeave()
  uni.navigateTo({ url: '/pages/crisis/index?from=entry' })
}
</script>

<style scoped>
.page {
  height: 100vh;
  background: #f7faf8;
  display: flex;
  flex-direction: column;
}
.msgs {
  flex: 1;
  height: 0;
  padding-bottom: 8rpx;
}
.composer {
  display: flex;
  gap: 16rpx;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: #fff;
  border-top: 1px solid #e4ebe6;
}
.input {
  flex: 1;
  min-height: 80rpx;
  background: #f3f6f4;
  border-radius: 999rpx;
  padding: 0 28rpx;
  font-size: 28rpx;
}
.send {
  min-width: 120rpx;
  border-radius: 999rpx;
  background: #3d7a5a;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 24rpx;
}
.send-txt {
  color: #fff;
  font-size: 28rpx;
}
</style>
