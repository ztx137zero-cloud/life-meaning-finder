/**
 * 混合架构：脚本引擎已经推好气泡之后，再「事后」把该气泡的回应文本换成 AI 说法。
 *
 * 设计要点（避免与并行任务冲突、避免流程被 AI 影响）：
 * - 不改 pushAssistant 的任何调用点；只监听 messages 数组的新增（watch）。
 * - 只处理白名单节点（肯定 / 轻收束 / 空空的 / P4 四态 / 跳过收束；12-08 增：邀请卡配文 invite、
 *   到时询问 time_up_ask、动作进行中陪伴语 run_companion）；开场、危机、疲惫、
 *   拒绝肯定、知识气泡、危机后跟进、回访欢迎、阶段4回顾等一律保持脚本原样。
 * - 12-08：界面不区分 AI 与脚本（无气泡标识）；按钮、阶段、门控仍全部由本地规则决定。
 * - 先同步显示脚本句，AI 回来后若该气泡仍在、文本未被改动、阶段未变、未进危机 → 才替换。
 * - 危机词在调用 AI 之前于本地检测（用户原话 + 最近对话）；AI 文本回来后再过一遍前端守卫。
 * - 序号（seq）保证慢的旧回复不会覆盖更新的一轮。
 */
import { watch, reactive } from 'vue'
import { messages, persist, session } from '../../stores/sessionStore'
import { detectCrisis } from '../../core/engine/crisisDetector'
import type { ChatMessage } from '../../stores/types'
import { requestAiReply, aiBackendConfigured, type AiRequest } from './aiClient'
import { D01_AFFIRM } from '../../core/scripts/affirmPool'
import { todayLocalDate } from '../../stores/types'
import { inviteSheet, setInviteSheetText } from '../../core/session/inviteSheet'
import { getMicroAction, MICRO_COPY } from '../../core/scripts/actions'

export const AI_ELIGIBLE_NODES = [
  'affirm',
  'light_close',
  'nothing',
  'p4_done',
  'p4_partial',
  'p4_not_done',
  'p4_unclear',
  'p4_no_say',
  'skip_close',
  // 12-08 新增
  'invite',
  'time_up_ask',
  'run_companion',
] as const

const C = {
  afterAffirm: '谢谢你今天和我分享。如果你愿意，我们可以再一起看看另一件小事；也可以先停在这里。',
  skip: '跳过很好。你清楚自己现在的边界，这本身就值得肯定。我们先回到刚才聊的那件小事。',
  nothing: '有时候一天会感觉空空的。',
  noSay: '不想说也没关系。',
}

/** D-01 五种肯定句的识别正则（{行动} → 非贪婪捕获） */
function tmplToRe(t: string): RegExp {
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('^' + esc.replace('\\{行动\\}', '(.+?)') + '$')
}
const AFFIRM_RES = D01_AFFIRM.map(tmplToRe)

function isAffirmText(t: string): boolean {
  return AFFIRM_RES.some((re) => re.test(t))
}

let seq = 0
let installed = false

/** 12-08：AI 回复是否仍在请求中（邀请静默计时在此期间不计时）。reactive，页面可 watch */
export const aiState = reactive({ pending: 0 })
export function aiBusy(): boolean {
  return aiState.pending > 0
}

function aiOn(): boolean {
  return persist.aiPref !== 'off' && aiBackendConfigured()
}

function quickValues(m: ChatMessage): string[] {
  return (m.meta?.quickReplies || []).map((q) => q.value)
}

/** 判断该气泡属于哪个可 AI 化节点；不在白名单返回 null */
export function classifyNode(m: ChatMessage, idx: number): string | null {
  if (m.role !== 'assistant' || m.source !== 'script') return null
  if (m.meta?.knowledgeCard) return null
  if (session.crisisFlag || session.phase === 'crisis') return null
  const phase = m.meta?.phase
  const qr = quickValues(m)
  const t = m.text

  if (qr.includes('affirm_reject') && isAffirmText(t)) return 'affirm'
  if (t.includes(C.skip)) return 'skip_close'
  if (t.includes(C.afterAffirm)) return 'light_close'
  if (t.startsWith(C.nothing)) return 'nothing'
  // 12-08：到时 / 计满后的询问（带〔做好了〕〔说不清〕芯片；不含「你上次留了一小步」的再问）
  if (phase === 'invite_feedback' && t.includes(MICRO_COPY.askHow) && !t.startsWith('你上次') && qr.includes('done')) {
    return 'time_up_ask'
  }
  if (phase === 'affirm_done') {
    if (t.startsWith(C.noSay)) return 'p4_no_say'
    const prev = idx > 0 ? messages[idx - 1] : null
    if (prev && prev.role === 'user') {
      const u = prev.text.trim()
      if (u === '做好了') return 'p4_done'
      if (u === '做了一点') return 'p4_partial'
      if (u === '没做') return 'p4_not_done'
      if (u === '说不清') return 'p4_unclear'
    }
  }
  return null
}

function buildRequest(m: ChatMessage, idx: number, node: string): AiRequest {
  const before = messages.slice(Math.max(0, idx - 12), idx)
  const history = before
    .filter((x) => x.role === 'user' || x.role === 'assistant')
    .map((x) => ({ role: x.role as 'user' | 'assistant', text: x.text.slice(0, 300) }))
  const observed = (persist.footprints || [])
    .filter((f) => f.kind === 'act')
    .slice(-6)
    .map((f) => f.text.slice(0, 40))
  return {
    node,
    stage: m.meta?.stage || session.stage,
    phase: m.meta?.phase || session.phase,
    intent: m.text,
    history,
    observed,
    allowFollowUp: false,
    knowledgeEnabled: persist.knowledgePref !== 'off',
    fatigue: !!session.fatigueOrResistance,
    firstSession: (persist.sessionIndex || 1) <= 1,
    inviteAllowed: node === 'invite',
    crisisDay: persist.crisisNoInviteDate === todayLocalDate(),
  }
}

function crisisInWindow(): boolean {
  const recent = messages.slice(-8)
  return recent.some((x) => detectCrisis(x.text) !== 'none')
}

async function enrich(m: ChatMessage) {
  const idx = messages.indexOf(m)
  if (idx < 0) return
  const node = classifyNode(m, idx)
  if (!node || !aiOn()) return
  // 危机关键词必须在调用 AI 之前本地完成
  if (crisisInWindow()) return

  const mySeq = ++seq
  const original = m.text
  const phaseAtStart = session.phase
  const req = buildRequest(m, idx, node)
  aiState.pending += 1
  let text: string | null = null
  try {
    text = await requestAiReply(req)
  } finally {
    aiState.pending = Math.max(0, aiState.pending - 1)
  }

  if (!text || mySeq !== seq) return
  if (messages.indexOf(m) < 0) return // 会话已重置
  if (m.text !== original) return
  if (!aiOn()) return
  if (session.phase !== phaseAtStart || session.crisisFlag || session.phase === 'crisis') return
  if (detectCrisis(text) !== 'none') return
  if (!nodeTextOk(node, text, m)) return
  m.text = text
  m.source = 'llm' // 内部标记
  m.meta = { ...(m.meta || {}), ai: true } // 内部标记；界面是否显示由 SHOW_AI_LABEL 决定（默认 false）
}

/** 节点级前端校验：不满足骨架要求 → 回落脚本句 */
function nodeTextOk(node: string, text: string, m: ChatMessage): boolean {
  if (node === 'invite') {
    const act = session.pendingActionId ? getMicroAction(session.pendingActionId) : null
    if (!act) return false
    // 保留动作本意：动作名中至少一个二字词出现在文本里（邀请卡本身也显示动作名）
    const t = act.title
    let hit = false
    for (let i = 0; i + 2 <= t.length; i++) if (text.includes(t.slice(i, i + 2))) { hit = true; break }
    if (!hit) return false
    if (/必须|一定要|马上|赶紧|快去|要不要试试/.test(text)) return false
    return true
  }
  if (node === 'time_up_ask') {
    return /[？?]/.test(text)
  }
  void m
  return true
}

/** 每个（动作 id + 陪伴点）在一次进行中至多请求 1 次；动作结束 / 重新开始时由 key 变化自然重置 */
const companionAsked = new Set<string>()

/**
 * 12-08 / 23：动作进行中的陪伴语。触发点只有 start / mid / near_suggest 三个（计时约 0 / 50% / 80%，
 * 计次按〔我做了一次〕次数），所以最多 3 次请求；脚本句 `scriptText`（23 的 progress_companion）既是
 * AI 的参考句也是兜底——这里返回 null 时调用方继续显示脚本句。
 * - 异步、失败静默，不读不写计时状态，不影响计时。
 * - 危机词 / 危机当天 / 关闭 AI / 非 H5 → 不请求。
 */
export async function requestRunningCompanion(
  actionId: string,
  trigger: string,
  scriptText: string
): Promise<string | null> {
  if (!aiOn()) return null
  if (session.crisisFlag || session.phase === 'crisis') return null
  if (persist.crisisNoInviteDate === todayLocalDate()) return null
  if (crisisInWindow()) return null
  const act = getMicroAction(actionId)
  if (!act) return null
  const key = `${actionId}#${persist.pendingMicroAsk?.startedAt || 0}#${trigger}`
  if (companionAsked.has(key)) return null
  companionAsked.add(key)
  if (companionAsked.size > 60) companionAsked.clear()
  const history = messages
    .slice(-4)
    .filter((x) => x.role === 'user' || x.role === 'assistant')
    .map((x) => ({ role: x.role as 'user' | 'assistant', text: x.text.slice(0, 200) }))
  const req: AiRequest = {
    node: 'run_companion',
    stage: 3,
    phase: 'action_running',
    intent: `${scriptText}（动作「${act.title}」；陪伴点：${trigger}）`,
    history,
    observed: [],
    allowFollowUp: false,
    knowledgeEnabled: false,
    fatigue: !!session.fatigueOrResistance,
    firstSession: (persist.sessionIndex || 1) <= 1,
    inviteAllowed: false,
    crisisDay: false,
  }
  const text = await requestAiReply(req)
  if (!text || detectCrisis(text) !== 'none') return null
  if (/加油|坚持|别放弃|必须|做完|完成|还剩|剩余|快好了/.test(text)) return null
  return text
}

export function installAiEnricher() {
  // #ifdef H5
  if (installed) return
  installed = true
  watch(
    () => messages.length,
    (len, prev) => {
      if (len <= (prev || 0)) return
      const last = messages[len - 1]
      if (last) void enrich(last)
    }
  )
  // #endif
}

/** 仅测试 / 调试用 */
export function __resetAiSeqForTest() {
  seq = 0
}

/**
 * 12-08（裁定）：邀请语只在底部弹层里；AI（invite 节点）替换的是弹层文字，不是聊天气泡。
 * 监听 inviteSheet.text（脚本写入后变化），条件与气泡 enrich 一致：开关开、非危机、危机词本地先查、
 * 回来时弹层仍打开且文字未被改动才替换；失败保留脚本句。
 */
let inviteSeq = 0
async function enrichInviteSheet() {
  const original = inviteSheet.text
  if (!original || !aiOn()) return
  if (session.phase !== 'invite_offer' || !session.pendingInvite) return
  if (session.crisisFlag) return
  if (crisisInWindow()) return
  const mySeq = ++inviteSeq
  const history = messages
    .slice(-8)
    .filter((x) => x.role === 'user' || x.role === 'assistant')
    .map((x) => ({ role: x.role as 'user' | 'assistant', text: x.text.slice(0, 300) }))
  const observed = (persist.footprints || [])
    .filter((f) => f.kind === 'act')
    .slice(-6)
    .map((f) => f.text.slice(0, 40))
  const req: AiRequest = {
    node: 'invite',
    stage: 3,
    phase: 'invite_offer',
    intent: original,
    history,
    observed,
    allowFollowUp: false,
    knowledgeEnabled: persist.knowledgePref !== 'off',
    fatigue: !!session.fatigueOrResistance,
    firstSession: (persist.sessionIndex || 1) <= 1,
    inviteAllowed: true,
    crisisDay: persist.crisisNoInviteDate === todayLocalDate(),
  }
  aiState.pending += 1
  let text: string | null = null
  try {
    text = await requestAiReply(req)
  } finally {
    aiState.pending = Math.max(0, aiState.pending - 1)
  }
  if (!text || mySeq !== inviteSeq) return
  if (inviteSheet.text !== original) return
  if (!aiOn()) return
  if (session.phase !== 'invite_offer' || !session.pendingInvite || session.crisisFlag) return
  if (detectCrisis(text) !== 'none') return
  if (!nodeTextOk('invite', text, { text: original } as ChatMessage)) return
  setInviteSheetText(text, true)
}

let inviteInstalled = false
export function installInviteSheetAi() {
  // #ifdef H5
  if (inviteInstalled) return
  inviteInstalled = true
  watch(
    () => inviteSheet.text,
    (t) => {
      if (t && !inviteSheet.ai) void enrichInviteSheet()
    }
  )
  // #endif
}

