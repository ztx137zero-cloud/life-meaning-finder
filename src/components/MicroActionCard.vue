<template>
  <view class="card" :class="{ gather: showGather }">
    <view class="head">
      <text class="badge">{{ action.optionalBadge }}</text>
      <text class="title">{{ action.title }}</text>
    </view>
    <text class="desc">{{ action.howto }}</text>
    <text class="meta">{{ action.timeHint }}</text>
    <text class="meta soft">{{ action.safetyHint }}</text>
    <text class="meta soft">{{ action.noCheckNote }}</text>

    <!-- 预览态：开始 / 跳过 等权（动作未开始，可跳过）；点开始才出现读秒（17） -->
    <view v-if="status === 'idle'" class="block">
      <text class="hint">{{ enterLine }}</text>
      <text class="hint soft">{{ previewHint }}</text>
      <view class="row equal">
        <view class="btn equal-btn" @click="start">
          <text class="btn-txt">开始</text>
        </view>
        <view class="btn equal-btn" @click="emitSkip">
          <text class="btn-txt">跳过</text>
        </view>
      </view>
    </view>

    <view v-else-if="status === 'running'" class="block">
      <!-- 正向计时 -->
      <view v-if="action.mode === 'timer'" class="ring-wrap">
        <view v-if="!reduceMotion" class="ring" :style="ringStyle">
          <view class="ring-inner">
            <text class="ring-prefix">已过</text>
            <text class="ring-num">{{ elapsedLabel }}</text>
            <text class="ring-sub">大约 {{ action.suggest }} 秒</text>
          </view>
        </view>
        <view v-else class="static-progress">
          <text class="ring-num">已过 {{ elapsed }} 秒 / 大约 {{ action.suggest }} 秒</text>
          <view class="bar-track">
            <view class="bar-fill" :style="{ width: barPercent + '%' }" />
          </view>
        </view>
      </view>

      <!-- 计次：第 n / N；环只做淡轨道不跟填满 -->
      <view v-else class="count-wrap">
        <view v-if="!reduceMotion" class="ring faint">
          <view class="ring-inner">
            <text class="ring-num" :class="{ pop: countPop }">你记下了 {{ progress }} {{ countUnit }}</text>
            <text class="ring-sub">大约 {{ action.suggest }} {{ countUnit }}，按你的节奏</text>
          </view>
        </view>
        <view v-else class="static-progress">
          <text class="ring-num">你记下了 {{ progress }} {{ countUnit }} · 大约 {{ action.suggest }} {{ countUnit }}，按你的节奏</text>
          <view class="bar-track">
            <view class="bar-fill" :style="{ width: barPercent + '%' }" />
          </view>
        </view>
        <view v-if="!reduceMotion && action.suggest <= 10" class="dots">
          <view
            v-for="i in action.suggest"
            :key="i"
            class="dot"
            :class="{ on: i <= progress }"
          />
        </view>
      </view>

      <text class="hint">{{ companionShown }}</text>

      <view v-if="action.mode === 'count'" class="btn equal-btn solo" @click="tickCount">
        <text class="btn-txt">我做了一次</text>
      </view>

      <!-- 12-08：进行中无停止按钮；只有到时 / 计满才进入完成询问。
           安全底线：小字求助入口（不是停止）；点进帮助页再回来计时照常继续 -->
      <text class="hint soft">{{ startedNote }}</text>
      <view class="links">
        <!-- 23 §4：安全出口（小字链接，非按钮、非红色）：立即停止、不追问、显示热线 -->
        <text class="help-link" @click="emitSafetyExit">{{ safetyLabel }}</text>
        <text class="help-link" @click="emitHelp">需要帮助？热线 12356（紧急 110 / 120）</text>
      </view>
    </view>

    <view v-else class="block center">
      <view class="gather-dot" :class="{ static: reduceMotion }" />
      <text class="done-txt">{{ doneLabel }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { MicroActionDef } from '../core/scripts/actions'
import { MICRO_COPY, pickRunningHint, companionPointFor } from '../core/scripts/actions'

export interface MicroResume {
  status: 'idle' | 'running'
  startedAt: number
  count: number
}

const props = defineProps<{
  action: MicroActionDef
  reduceMotion?: boolean
  /** 17§6.3（微调）：切后台 / 关闭后再回来时恢复预览或进行中（含已过秒数、次数） */
  resume?: MicroResume | null
  /** 12-08：AI 改写后的陪伴语，按触发点 start / mid / near_suggest 存放（可选；缺省显示 23 的脚本句）。不影响计时 */
  companionAi?: Record<string, string>
}>()

const emit = defineEmits<{
  soft_done: []
  skip: []
  /** 小字求助入口：只导航到帮助页，不停止计时 */
  help: []
  /** 23 §4 安全出口「身体不舒服」：立即停止，由父级走 safetyExitMicroAction */
  safetyExit: []
  /** 到达新的陪伴点（start / mid / near_suggest）：父级可据此（至多每点一次）请求 AI 改说法；text 为脚本句 */
  companionPoint: [payload: { trigger: string; text: string }]
  /** 用户点〔开始〕：父级记下开始时间戳 */
  started: [startedAt: number]
  /** 计次变化：父级记下当前次数 */
  count: [count: number]
}>()

type Status = 'idle' | 'running' | 'finished'
const status = ref<Status>('idle')
const progress = ref(0)
const elapsed = ref(0)
const showGather = ref(false)
const countPop = ref(false)
const runningHint = ref(pickRunningHint())
const enterLine = MICRO_COPY.enterRunning
const startedNote = MICRO_COPY.startedNote
const previewHint = MICRO_COPY.previewHint
const safetyLabel = MICRO_COPY.safetyExit.label
const doneLabel = ref('这段时间先到这里。')
let timer: ReturnType<typeof setInterval> | null = null
let popTimer: ReturnType<typeof setTimeout> | null = null
/** 17：用开始时间戳算已过，切后台回来按真实经过 */
let startedAt = 0

const reduceMotion = computed(() => !!props.reduceMotion)

/** 23：当前陪伴点（timer 按已过秒、count 按已点次数；到点后停在那一句，不轮播） */
const currentPoint = computed(() =>
  status.value !== 'running' ? null : companionPointFor(props.action, props.action.mode === 'timer' ? elapsed.value : progress.value)
)
const companionShown = computed(() => {
  const p = currentPoint.value
  if (!p) return runningHint.value
  return (props.companionAi && props.companionAi[p.trigger]) || p.text
})
let lastPointTrigger = ''
watch(currentPoint, (p) => {
  if (status.value !== 'running') return
  if (!p || p.trigger === lastPointTrigger) return
  lastPointTrigger = p.trigger
  emit('companionPoint', { trigger: p.trigger, text: p.text })
})
const countUnit = computed(() => props.action.countUnit || '次')

const elapsedLabel = computed(() => {
  const s = elapsed.value
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
})

const barPercent = computed(() => {
  if (props.action.mode === 'count') {
    return Math.min(100, Math.round((progress.value / Math.max(1, props.action.suggest)) * 100))
  }
  return Math.min(100, Math.round((elapsed.value / Math.max(1, props.action.suggest)) * 100))
})

const ringStyle = computed(() => {
  const p = Math.min(100, (elapsed.value / Math.max(1, props.action.suggest)) * 100)
  const orange = 'rgba(217, 162, 127, 0.82)'
  const track = 'rgba(111, 138, 155, 0.22)'
  return {
    background: `conic-gradient(${orange} 0% ${p}%, ${track} ${p}% 100%)`,
  }
})

function clearTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  if (popTimer) {
    clearTimeout(popTimer)
    popTimer = null
  }
}

function finishSoft(label: string) {
  clearTimer()
  doneLabel.value = label
  status.value = 'finished'
  showGather.value = true
  emit('soft_done')
}

function syncElapsedFromTimestamp() {
  if (!startedAt) return
  elapsed.value = Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
  if (elapsed.value >= props.action.suggest) {
    finishSoft('这段时间到了。不急着说结果，你想说的时候再说。')
  }
}

function start() {
  clearTimer()
  status.value = 'running'
  progress.value = 0
  elapsed.value = 0
  startedAt = Date.now()
  runningHint.value = pickRunningHint()
  showGather.value = false
  lastPointTrigger = ''
  emit('started', startedAt)
  runTimerIfNeeded()
}

function runTimerIfNeeded() {
  if (props.action.mode === 'timer') {
    timer = setInterval(() => {
      syncElapsedFromTimestamp()
    }, 250)
  }
}

function tickCount() {
  if (status.value !== 'running') return
  progress.value += 1
  if (!reduceMotion.value) {
    countPop.value = true
    popTimer = setTimeout(() => {
      countPop.value = false
    }, 250)
  }
  emit('count', progress.value)
  if (progress.value === props.action.suggest) {
    // 17§5.2：计次达到 N → 过渡句 → P4 询问（不判定完成）
    finishSoft('留出的这点时间过去了。谢谢你给了这个动作一点空间。')
  }
}

function emitSkip() {
  clearTimer()
  doneLabel.value = '好，那我们不做了。'
  status.value = 'finished'
  showGather.value = true
  emit('skip')
}

function emitSafetyExit() {
  clearTimer()
  doneLabel.value = '好，我们先停在这里。'
  status.value = 'finished'
  showGather.value = true
  emit('safetyExit')
}

function emitHelp() {
  emit('help')
}

/** 页面重新可见时由父组件调用：按时间戳重算 */
function onPageResume() {
  if (status.value === 'running' && props.action.mode === 'timer') {
    syncElapsedFromTimestamp()
  }
}

function applyResume(r?: MicroResume | null) {
  clearTimer()
  status.value = 'idle'
  progress.value = 0
  elapsed.value = 0
  startedAt = 0
  showGather.value = false
  if (!r || r.status !== 'running') return
  status.value = 'running'
  lastPointTrigger = ''
  progress.value = Math.max(0, r.count || 0)
  startedAt = r.startedAt || 0
  if (props.action.mode === 'timer' && startedAt) {
    elapsed.value = Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
    // 离开期间已到建议时长 → 视为已结束，进入 P4 询问
    if (elapsed.value >= props.action.suggest) {
      finishSoft('这段时间到了。不急着说结果，你想说的时候再说。')
      return
    }
    runTimerIfNeeded()
  }
  // 恢复时停在当前陪伴点，不当作「新到达」（避免回来时重复请求 AI）
  lastPointTrigger = currentPoint.value?.trigger || ''
}

watch(
  () => props.action.id,
  () => applyResume(props.resume),
  { immediate: true }
)

onUnmounted(() => clearTimer())

defineExpose({ start, clearTimer, onPageResume, status, progress, elapsed })
</script>

<style scoped>
.card {
  background: #f6f3ee;
  border-radius: 28rpx;
  padding: 32rpx;
  border: 1px solid #ece6dc;
  margin: 12rpx 24rpx 20rpx;
}
.card.gather {
  transition: opacity 0.4s ease;
}
.head {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-bottom: 12rpx;
  flex-wrap: wrap;
}
.badge {
  font-size: 22rpx;
  color: #6f8a9b;
  background: rgba(111, 138, 155, 0.12);
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
}
.title {
  font-size: 32rpx;
  font-weight: 600;
  color: #3e3a36;
}
.desc {
  display: block;
  font-size: 28rpx;
  color: #4a4540;
  line-height: 1.65;
  margin-bottom: 12rpx;
}
.meta {
  display: block;
  font-size: 24rpx;
  color: #6f8a9b;
  line-height: 1.5;
  margin-bottom: 6rpx;
}
.meta.soft {
  color: #7a746c;
}
.block {
  margin-top: 24rpx;
}
.center {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8rpx 36rpx;
  margin-top: 12rpx;
}
.help-link {
  display: block;
  padding: 12rpx 8rpx;
  min-height: 44px;
  box-sizing: border-box;
  font-size: 22rpx;
  color: #7a8f9c;
  text-decoration: underline;
  text-align: center;
  line-height: 1.6;
}
.hint.soft {
  color: #8a847c;
  font-size: 24rpx;
}
.hint {
  display: block;
  font-size: 26rpx;
  color: #7a746c;
  line-height: 1.5;
  margin: 16rpx 0 20rpx;
}
.ring-wrap,
.count-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 8rpx 0 12rpx;
}
.ring {
  width: 280rpx;
  height: 280rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.ring.faint {
  background: conic-gradient(
    rgba(111, 138, 155, 0.18) 0% 100%
  );
}
.ring-inner {
  width: 220rpx;
  height: 220rpx;
  border-radius: 50%;
  background: #f6f3ee;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 16rpx;
  box-sizing: border-box;
}
.ring-prefix {
  font-size: 22rpx;
  color: #7a746c;
  margin-bottom: 4rpx;
}
.ring-num {
  font-size: 36rpx;
  color: #3e3a36;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  text-align: center;
  line-height: 1.3;
}
.ring-num.pop {
  transform: scale(1.04);
  transition: transform 0.25s ease-out;
}
.ring-sub {
  display: block;
  margin-top: 8rpx;
  font-size: 22rpx;
  color: #7a746c;
  text-align: center;
  line-height: 1.4;
}
.static-progress {
  width: 100%;
  text-align: center;
}
.bar-track {
  height: 10rpx;
  background: #ece6dc;
  border-radius: 999rpx;
  overflow: hidden;
  margin: 20rpx 24rpx 8rpx;
}
.bar-fill {
  height: 100%;
  background: #d9a27f;
  border-radius: 999rpx;
}
.dots {
  display: flex;
  justify-content: center;
  gap: 12rpx;
  margin: 16rpx 0 8rpx;
}
.dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: rgba(217, 162, 127, 0.2);
}
.dot.on {
  background: rgba(217, 162, 127, 0.75);
}
.row.equal {
  display: flex;
  gap: 16rpx;
  margin-top: 8rpx;
}
.btn.equal-btn {
  flex: 1;
  min-height: 88rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18rpx 24rpx;
  margin-top: 12rpx;
  background: #fff;
  border: 1px solid #d9a27f;
  box-sizing: border-box;
}
.btn.equal-btn.solo {
  flex: none;
  width: 100%;
}
.btn-txt {
  font-size: 28rpx;
  color: #3e3a36;
  font-weight: 500;
}
.gather-dot {
  width: 24rpx;
  height: 24rpx;
  border-radius: 50%;
  background: #f2d6a2;
  margin: 12rpx 0 20rpx;
  animation: gather 1.4s ease-in-out forwards;
}
.gather-dot.static {
  animation: none;
  opacity: 0.85;
}
@keyframes gather {
  0% {
    transform: scale(2.2);
    opacity: 0.35;
  }
  100% {
    transform: scale(1);
    opacity: 0.9;
  }
}
.done-txt {
  font-size: 28rpx;
  color: #4a4540;
  line-height: 1.6;
  text-align: center;
}
</style>
