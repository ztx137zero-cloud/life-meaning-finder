<template>
  <view class="page">
    <AppTopBar
      title="一小步"
      @back="onBack"
      @crisis="openCrisis"
      @settings="goSettings"
    />
    <AiDisclosure />
    <scroll-view scroll-y class="body">
      <view class="intro">
        <text class="intro-txt">对话内也会出现同一张动作卡。这里是独立页备份入口：正向计时 / 计次，到点只询问，不判定完成。</text>
      </view>
      <MicroActionCard
        v-if="action"
        ref="cardRef"
        :action="action"
        :reduce-motion="reduceMotion"
        :resume="cardResume"
        @started="onStarted"
        @count="onCount"
        @soft_done="onSoftDone"
        @skip="onSkip"
        @help="openCrisis"
        @safety-exit="onSafetyExit"
      />
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onUnload, onShow } from '@dcloudio/uni-app'
import AppTopBar from '../../components/AppTopBar.vue'
import AiDisclosure from '../../components/AiDisclosure.vue'
import MicroActionCard from '../../components/MicroActionCard.vue'
import {
  getMicroAction,
  pickMicroActionForSession,
  type MicroActionDef,
} from '../../core/scripts/actions'
import { persist, session } from '../../stores/sessionStore'
import {
  completeMicroAction,
  microResumeSnapshot,
  onChatPageLeave,
  onMicroCount,
  onMicroStarted,
  safetyExitMicroAction,
} from '../../core/engine/dialogEngine'

const action = ref<MicroActionDef | null>(null)
const cardRef = ref<{ onPageResume?: () => void } | null>(null)
let settled = false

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

onLoad((q) => {
  const id = (q && (q as any).id) || session.pendingActionId || ''
  const picked =
    (id && getMicroAction(id)) || pickMicroActionForSession(persist.sessionIndex || 1)
  action.value = picked
  session.pendingActionId = picked.id
  session.phase = 'action_running'
  session.showActionCard = false
})

onShow(() => {
  cardRef.value?.onPageResume?.()
})

const cardResume = computed(() =>
  action.value ? microResumeSnapshot(action.value.id) : null
)

function onStarted() {
  if (action.value) onMicroStarted(action.value.id)
}
function onCount(n: number) {
  if (action.value) onMicroCount(action.value.id, n)
}

onUnload(() => {
  // 17§6.3（微调）：进行中 / 预览离开不拆卡、不逼问 P4
  onChatPageLeave()
})

function settle(outcome: 'soft_done' | 'skipped') {
  if (settled || !action.value) return
  settled = true
  completeMicroAction({ actionId: action.value.id, outcome })
  setTimeout(() => {
    uni.navigateBack({
      fail: () => uni.reLaunch({ url: '/pages/chat/index' }),
    })
  }, 480)
}

function onSoftDone() {
  settle('soft_done')
}
function onSafetyExit() {
  if (settled || !action.value) return
  settled = true
  safetyExitMicroAction()
  setTimeout(() => {
    uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/chat/index' }) })
  }, 480)
}
function onSkip() {
  settle('skipped')
}

function onBack() {
  onChatPageLeave()
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/chat/index' }) })
}

function goSettings() {
  uni.navigateTo({ url: '/pages/settings/index' })
}
function openCrisis() {
  // 顶栏〔需要帮助？〕仅浏览热线：不写入当天不邀请、不作废动作进度
  uni.navigateTo({ url: '/pages/crisis/index?from=entry' })
}
</script>

<style scoped>
.page {
  height: 100vh;
  background: #f6f3ee;
  display: flex;
  flex-direction: column;
}
.body {
  flex: 1;
  height: 0;
  padding: 28rpx;
  box-sizing: border-box;
}
.intro {
  margin-bottom: 24rpx;
}
.intro-txt {
  font-size: 28rpx;
  color: #5a554e;
  line-height: 1.65;
}
</style>
