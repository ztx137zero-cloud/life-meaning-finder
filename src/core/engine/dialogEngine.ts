/**
 * 本地脚本对话引擎
 * 优先级：危机 > 疲惫/抵触/拒绝肯定 > 门控邀请 > 继续共察
 */
import { COPY } from '../scripts/copy'
import { pickAffirm } from '../scripts/affirmPool'
import {
  getMicroAction,
  pickMicroActionForSession,
  MICRO_COPY,
  type MicroActionDef,
  pickTimeUp,
  pickInviteCold,
  pickInviteBridge,
} from '../scripts/actions'
import { detectCrisis } from './crisisDetector'
import { classifyFeedback } from './feedbackClassifier'
import {
  persist,
  session,
  messages,
  beginSession,
  markCrisisSignal,
  recordSmallAction,
  addFootprint,
  inviteAllowed,
  proactiveInviteAllowed,
  markFatigue,
  languageReminderAfterSkipAllowed,
  knowledgeEntryAllowed,
  uid,
  savePersist,
} from '../../stores/sessionStore'
import type { ChatMessage, QuickReply } from '../../stores/types'
import { todayLocalDate } from '../../stores/types'
import { INVITE_MIN_USER_TURNS } from '../../config/invite'
import { setInviteSheetText } from '../session/inviteSheet'
import {
  getKnowledge,
  pickKnowledge,
  type KnowledgeStage,
} from '../scripts/knowledge'

function pushAssistant(
  text: string,
  quickReplies?: QuickReply[],
  extra?: Partial<ChatMessage['meta']>
) {
  const msg: ChatMessage = {
    id: uid('a'),
    role: 'assistant',
    text,
    createdAt: Date.now(),
    source: 'script',
    meta: {
      stage: session.stage,
      phase: session.phase,
      quickReplies,
      ...extra,
    },
  }
  messages.push(msg)
  return msg
}

function pushUser(text: string) {
  messages.push({
    id: uid('u'),
    role: 'user',
    text,
    createdAt: Date.now(),
    source: 'script',
  })
}

function qrTalk(): QuickReply[] {
  return [
    { label: '随便说两句', value: 'talk' },
    { label: '安静待一会儿', value: 'quiet' },
    { label: '不想聊', value: 'refuse' },
  ]
}

function qrNotice(): QuickReply[] {
  return [
    { label: '早上起来洗了把脸', value: 'act:早上起来洗了把脸' },
    { label: '喝了一口水', value: 'act:喝了一口水' },
    { label: '好像什么都没做', value: 'unclear' },
    { label: '说不清', value: 'unclear' },
  ]
}

function qrAfterAffirm(stage: KnowledgeStage = 'after_notice'): QuickReply[] {
  const list: QuickReply[] = [
    { label: '再说一件', value: 'continue' },
    { label: '先停在这里', value: 'quiet' },
  ]
  // 12-08：用户主动点的入口也不早于「≥INVITE_MIN_USER_TURNS 次发言」，避免绕过「聊满再邀请」
  if (inviteAllowed() && session.userTurns >= INVITE_MIN_USER_TURNS) {
    list.unshift({ label: '可以，听一个小邀请', value: 'open_invite' })
  } else if (languageReminderAfterSkipAllowed()) {
    list.unshift({ label: '听一句小提醒', value: 'listen_reminder' })
  }
  return appendKnowledgeChips(list, stage)
}


function isKnowledgeChip(v: string | undefined): boolean {
  if (!v) return false
  return v === 'knowledge_skip' || v.startsWith('knowledge_more')
}

/** 从快捷回复里去掉知识入口芯片 */
function stripKnowledgeChips(list?: QuickReply[]): QuickReply[] {
  return (list || []).filter((q) => !isKnowledgeChip(q.value))
}

/** 危机时：隐藏已挂在最近气泡上的知识入口 */
function hideKnowledgeEntries() {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    const qr = m.meta?.quickReplies
    if (!qr || !qr.some((q) => isKnowledgeChip(q.value))) continue
    m.meta = { ...m.meta, quickReplies: stripKnowledgeChips(qr) }
  }
}

/** 在允许时把〔多懂一点〕〔先跳过〕附到现有芯片后（不自动展开、不占邀请额度） */
function appendKnowledgeChips(list: QuickReply[], stage: KnowledgeStage): QuickReply[] {
  const base = stripKnowledgeChips(list)
  if (!knowledgeEntryAllowed()) return base
  const item = pickKnowledge(stage, persist.recentKnowledgeIds || [])
  if (!item) return base
  return [
    ...base,
    { label: '多懂一点', value: `knowledge_more:${item.id}` },
    { label: '先跳过', value: 'knowledge_skip' },
  ]
}

function rememberKnowledgeShown(id: string) {
  session.knowledgeShownCount += 1
  const prev = (persist.recentKnowledgeIds || []).filter((x) => x !== id)
  persist.recentKnowledgeIds = [...prev, id].slice(-14)
  savePersist()
}

/** 展开/跳过后：取最近一条非知识芯片作为承接选项 */
function latestNonKnowledgeReplies(): QuickReply[] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const qr = stripKnowledgeChips(messages[i].meta?.quickReplies)
    if (qr.length) return qr
  }
  return [
    { label: '再说一件', value: 'continue' },
    { label: '先停在这里', value: 'quiet' },
  ]
}

function qrNoticeAgain(round: number): QuickReply[] {
  const sets: QuickReply[][] = [
    [
      { label: '回了一条消息', value: 'act:回了一条消息' },
      { label: '拉开了一点窗帘', value: 'act:拉开了一点窗帘' },
      { label: '好像什么都没做', value: 'unclear' },
    ],
    [
      { label: '吃了一点东西', value: 'act:吃了一点东西' },
      { label: '下床站了一会儿', value: 'act:下床站了一会儿' },
      { label: '说不清', value: 'unclear' },
    ],
    [
      { label: '整理了一小处', value: 'act:整理了一小处' },
      { label: '打开窗户透了口气', value: 'act:打开窗户透了口气' },
      { label: '好像什么都没做', value: 'unclear' },
    ],
  ]
  const list = [...sets[(round - 1) % sets.length]]
  list.push({ label: '先停在这里', value: 'quiet' })
  return list
}

/** 邀请弹层按钮（12-08）：大号主〔开始〕；视觉次要〔先跳过〕；小链接〔听一句小提醒〕（数组顺序：开始 / 听一句小提醒 / 先跳过） */
export const INVITE_CARD_BUTTONS: (QuickReply & { primary?: boolean })[] = [
  { label: '开始', value: 'try_micro', primary: true },
  { label: '听一句小提醒', value: 'listen_reminder' },
  { label: '先跳过', value: 'skip' },
]

/** 12-08：动作进行中无停止，只有到时/计满才询问 → 选项只剩完成类 + 说不清 + 不想说（没做/半完成 不再由芯片产生） */
function qrP4(): QuickReply[] {
  return [
    { label: '做好了', value: 'done' },
    { label: '说不清', value: 'unclear' },
    { label: '不想说', value: 'no_say' },
  ]
}

function pickRevisit(hadCrisisLast: boolean): string {
  // 15：上次危机或危机当天 → 走 11 的 7.4，不用回访 1–4
  const crisisDay = persist.crisisNoInviteDate === todayLocalDate()
  if (hadCrisisLast || crisisDay) return COPY.crisis.afterReturn
  if (persist.lastAction) {
    const arr = COPY.revisit.withAction(persist.lastAction)
    return arr[Math.floor(Math.random() * arr.length)]
  }
  return COPY.revisit.generic
}

/** 启动对话会话并推送开场 */
export function startConversation() {
  const { isReturn, hadCrisisLast } = beginSession()
  session.stage = 1
  session.phase = 'icebreak_choice'
  session.showActionCard = false

  if (isReturn) {
    const crisisDay = persist.crisisNoInviteDate === todayLocalDate()
    const crisisFollow = hadCrisisLast || crisisDay
    // 19：回访欢迎后可附知识入口；7.4 危机后跟进不出
    const welcomeQr = crisisFollow
      ? qrTalk()
      : appendKnowledgeChips(qrTalk(), 'revisit')
    pushAssistant(pickRevisit(hadCrisisLast), welcomeQr)
  } else {
    pushAssistant(COPY.icebreak.opening, qrTalk())
  }
  // 17§6.3（微调）：进行中恢复进行中；预览恢复预览；仅已结束未答 P4 才再问 P4
  resumePendingMicroOnOpen()
}

function goCrisis(level: 'soft' | 'hard') {
  markCrisisSignal()
  session.phase = 'crisis'
  session.stage = 1
  session.pendingInvite = false
  session.showActionCard = false
  session.pendingActionId = ''
  clearPendingMicroAsk()
  hideKnowledgeEntries()
  const text = level === 'soft' ? COPY.crisis.soft : COPY.crisis.hard
  pushAssistant(text, [
    { label: '打开危机帮助页', value: 'goto_crisis' },
    { label: '先停在这里', value: 'quiet' },
  ])
}

function goFatigue() {
  markFatigue()
  session.phase = 'fatigue'
  session.pendingInvite = false
  session.showActionCard = false
  clearPendingMicroAsk()
  hideKnowledgeEntries()
  pushAssistant(COPY.fatigue[0], [
    { label: '安静待一会儿', value: 'quiet' },
    { label: '需要帮助？', value: 'goto_crisis' },
  ])
}

function goAffirmReject() {
  session.affirmRejected = true
  session.pendingInvite = false
  hideKnowledgeEntries()
  pushAssistant(COPY.affirmReject, [
    { label: '继续随便聊聊', value: 'continue' },
    { label: '先停在这里', value: 'quiet' },
  ])
}

/** 共察提问：首轮用固定题 + 四芯片；之后轮换问法与芯片组合 */
function pushNoticeAsk(knowledgeStage?: KnowledgeStage) {
  session.stage = 2
  session.phase = 'notice_ask'
  const round = session.noticeRound || 0
  session.noticeRound = round + 1
  if (round === 0) {
    const qr = knowledgeStage
      ? appendKnowledgeChips(qrNotice(), knowledgeStage)
      : qrNotice()
    pushAssistant(COPY.notice.ask, qr)
    return
  }
  const variants = COPY.notice.askAgain
  const text = variants[(round - 1) % variants.length]
  pushAssistant(text, qrNoticeAgain(round))
}

/** 轻收束：肯定之后不重复共察题，把「再说一件 / 先停在这里」交给用户选 */
function pushLightClose(prefix?: string, knowledgeStage: KnowledgeStage = 'after_notice') {
  session.stage = 2
  session.phase = 'affirm_done'
  const text = prefix ? `${prefix}\n${COPY.notice.afterAffirm}` : COPY.notice.afterAffirm
  pushAssistant(text, qrAfterAffirm(knowledgeStage))
}


function clearPendingMicroAsk() {
  persist.pendingMicroAsk = null
  savePersist()
}

type MicroCardState = 'preview' | 'running' | 'ended'

function savePendingMicro(
  actionId: string,
  card: MicroCardState,
  extra?: Partial<{ startedAt: number; count: number }>
) {
  if (!actionId) return
  const prev = persist.pendingMicroAsk
  const same = prev && prev.actionId === actionId && prev.date === todayLocalDate()
  persist.pendingMicroAsk = {
    actionId,
    date: todayLocalDate(),
    card,
    startedAt: extra?.startedAt ?? (same ? prev!.startedAt : 0),
    count: extra?.count ?? (same ? prev!.count : 0),
    asked: card === 'ended' && same ? prev!.asked : false,
    leftAfterEnd: card === 'ended' && same ? prev!.leftAfterEnd : false,
  }
  savePersist()
}

/** 兼容旧本地记录（无 card 字段）：按「已结束未答」处理 */
function pendingCardState(): MicroCardState | null {
  const p = persist.pendingMicroAsk as any
  if (!p || !p.actionId) return null
  if (p.card === 'preview' || p.card === 'running' || p.card === 'ended') return p.card
  return 'ended'
}

/** 动作卡：用户点〔开始〕 */
export function onMicroStarted(actionId: string) {
  savePendingMicro(actionId, 'running', { startedAt: Date.now(), count: 0 })
}

/** 动作卡：计次变化 */
export function onMicroCount(actionId: string, count: number) {
  if (pendingCardState() === 'running') savePendingMicro(actionId, 'running', { count })
}

/** 传给动作卡的恢复快照（预览 / 进行中） */
export function microResumeSnapshot(actionId: string) {
  const p = persist.pendingMicroAsk
  const card = pendingCardState()
  if (!p || p.actionId !== actionId || p.date !== todayLocalDate()) return null
  if (card !== 'preview' && card !== 'running') return null
  return { status: card === 'running' ? ('running' as const) : ('idle' as const), startedAt: p.startedAt || 0, count: p.count || 0 }
}

function pushP4AskAgain(actionId: string) {
  session.pendingActionId = actionId
  session.showActionCard = false
  session.pendingInvite = false
  session.phase = 'invite_feedback'
  session.stage = 3
  const act = getMicroAction(actionId)
  const title = act?.title ? `（「${act.title}」）` : ''
  pushAssistant(
    `你上次留了一小步还没说。不假定你做完了，也不要紧。\n${MICRO_COPY.askHow}${title}`,
    qrP4()
  )
}

function timerReachedSuggestion(actionId: string, startedAt: number): boolean {
  const act = getMicroAction(actionId)
  if (!act || act.mode !== 'timer' || !startedAt) return false
  return Math.floor((Date.now() - startedAt) / 1000) >= act.suggest
}

/**
 * 打开对话（含关闭浏览器后再打开）时：17§6.3（微调）
 * - 预览态 → 恢复预览卡，不问 P4
 * - 进行中 → 同一天恢复进行中（保留已过秒数 / 次数）；计时已到建议时长则视为已结束 → 再问一次 P4
 * - 已结束未答 P4 → 同一天再问一次 P4（含不想说）
 * - 跨天 → 清空不追问
 */
function resumePendingMicroOnOpen() {
  const pend = persist.pendingMicroAsk
  const card = pendingCardState()
  if (!pend || !card) return
  const sameDay = pend.date === todayLocalDate()
  const crisisDay = persist.crisisNoInviteDate === todayLocalDate()
  if (!sameDay || crisisDay) {
    clearPendingMicroAsk()
    return
  }
  if (card === 'preview' || (card === 'running' && !timerReachedSuggestion(pend.actionId, pend.startedAt))) {
    session.pendingActionId = pend.actionId
    session.showActionCard = true
    session.pendingInvite = true
    session.phase = 'action_running'
    return
  }
  // ended，或 running 但已到建议时长
  if (pend.asked) return
  persist.pendingMicroAsk = { ...pend, card: 'ended', asked: true, leftAfterEnd: false }
  savePersist()
  pushP4AskAgain(pend.actionId)
}

/**
 * 对话页切后台 / 切到其他页后再回来（同一会话）：
 * - 预览 / 进行中：什么都不做（卡片保持，动作卡自行按时间戳刷新）
 * - 已结束未答 P4 且离开过：再问一次 P4（同一次未答只问一次）
 */
export function onChatPageReturn() {
  const pend = persist.pendingMicroAsk
  const card = pendingCardState()
  if (!pend || card !== 'ended') return
  if (pend.date !== todayLocalDate()) {
    clearPendingMicroAsk()
    return
  }
  if (session.crisisFlag || persist.crisisNoInviteDate === todayLocalDate()) return
  if (session.phase !== 'invite_feedback') return
  if (!pend.leftAfterEnd || pend.asked) return
  persist.pendingMicroAsk = { ...pend, asked: true, leftAfterEnd: false }
  savePersist()
  pushP4AskAgain(pend.actionId)
}

/** 对话页离开（切后台 / 去设置 / 返回）：进行中不拆卡；仅记录「已结束未答后离开」 */
export function onChatPageLeave() {
  const pend = persist.pendingMicroAsk
  if (!pend) return
  if (pendingCardState() === 'ended' && !pend.leftAfterEnd) {
    persist.pendingMicroAsk = { ...pend, leftAfterEnd: true }
    savePersist()
  }
}

/** 记录：本会话跳过了微动作 → 本会话不再出微动作（可一次语言提醒或收束） */
function markMicroSkipped() {
  session.microActionSkipped = true
  session.inviteDeclined = true
  session.pendingInvite = false
  session.pendingActionId = ''
  session.showActionCard = false
  clearPendingMicroAsk()
}

/** 语言提醒：一句、无按钮追邀、无计时（16 §2.3） */
function languageReminderText(): string {
  return '给你一句小小的提醒：不用急着做什么，按你舒服的节奏待一会儿就好。你已经在照顾自己了。'
}

/** B3：芯片〔可以，听一个小邀请〕的资格＝邀请基础门控 + 本会话 ≥INVITE_MIN_USER_TURNS 次发言 */
function manualInviteAllowed(): boolean {
  return inviteAllowed() && session.userTurns >= INVITE_MIN_USER_TURNS
}

function pushSystemLine(text: string) {
  messages.push({
    id: uid('s'),
    role: 'system',
    text,
    createdAt: Date.now(),
    source: 'script',
    meta: { systemLine: true },
  })
}

/** 23 invite_bridge：可选承接句，放在 invite_cold 前面（弹层内，不进聊天记录）；不复述用户具体内容 */
function buildInviteText(act: MicroActionDef): string {
  const cold = pickInviteCold(act)
  const bridge = pickInviteBridge()
  return bridge ? `${bridge}${cold}` : cold
}

function maybeOfferInvite(manual = false): boolean {
  void manual
  // 16：microAction.allowed = gate.inviteAllowed（与 P3 共用本会话 1 次额度）
  if (!inviteAllowed()) return false
  const act = pickMicroActionForSession(persist.sessionIndex || 1)
  session.inviteShownCount += 1
  session.pendingInvite = true
  session.pendingActionId = act.id
  session.stage = 3
  session.phase = 'invite_offer'
  // 12-08 / 23：气泡 = 该动作的无前文主动邀请（invite_cold，脚本兜底；AI 可换说法）。
  // 动作名称 / 时长在邀请卡内，具体怎么做在点〔想试一个小动作〕后的动作卡里。
  // 12-08（裁定）：邀请语只放在底部弹层里，不再向聊天记录插入邀请语气泡
  setInviteSheetText(buildInviteText(act))
  return true
}

/**
 * 12-08：此刻是否「应当」主动弹邀请（只判断资格；静默计时由对话页的调度器负责）。
 * 资格：本会话用户发言 ≥ INVITE_MIN_USER_TURNS，且门控通过（危机日禁、疲惫/降频、每会话最多一次、跳过后不再弹），
 * 且当前处于普通对话阶段（不在危机 / 疲惫 / 邀请中 / 动作进行中 / 询问中）。
 */
export function proactiveInviteDue(): boolean {
  if (session.userTurns < INVITE_MIN_USER_TURNS) return false
  if (!['notice_ask', 'notice_affirm', 'affirm_done', 'icebreak_choice'].includes(session.phase)) return false
  if (session.showActionCard || session.pendingInvite || session.awaitingSafetyConfirm) return false
  return proactiveInviteAllowed()
}

/** 调度器到点时调用：仍满足资格才弹（弹出 = 推邀请气泡并进入 invite_offer，对话页渲染底部邀请弹层） */
export function offerProactiveInvite(): boolean {
  if (!proactiveInviteDue()) return false
  return maybeOfferInvite()
}

function handleAct(action: string) {
  const a = action.trim()
  session.stage = 2
  session.phase = 'notice_affirm'
  // 先记下原词与「看见」，接受肯定要等用户未拒绝后再写
  recordSmallAction(a, false)
  session.currentAction = a
  pushAssistant(pickAffirm(a), [
    { label: '谢谢，继续', value: 'after_affirm' },
    { label: '别夸我', value: 'affirm_reject' },
    { label: '先停在这里', value: 'quiet' },
  ])
}

/** 处理用户输入（文本或快捷按钮 value） */
export interface HandleResult {
  gotoCrisisPage?: boolean
  /** signal = 对话中出现危机语；entry = 用户主动点帮助入口（无危机语） */
  crisisSource?: 'signal' | 'entry'
  /** 兼容：可选跳转独立动作页；主路径为对话内嵌 P3.5 */
  gotoActionPage?: string
  /** 对话内展示 P3.5 动作卡 */
  showActionCard?: boolean
  /** P7：打开「我的小脚印」 */
  gotoFootprints?: boolean
}

export function handleUserInput(raw: string, hint?: string): HandleResult {
  const text = (raw || '').trim()
  if (!text && !hint) return {}

  // P7：只是打开回顾页，不进对话、不推气泡
  if (hint === 'goto_footprints') return { gotoFootprints: true }

  const display =
    hint === 'talk'
      ? '随便说两句'
      : hint === 'quiet'
        ? '安静待一会儿'
        : hint === 'refuse'
          ? '不想聊'
          : hint === 'try' || hint === 'try_micro'
            ? '开始'
            : hint === 'try_lang' || hint === 'listen_reminder'
              ? '听一句小提醒'
              : hint === 'skip'
              ? '先跳过'
              : hint === 'later'
                ? '待会儿再说'
                : hint === 'done'
                  ? '做好了'
                  : hint === 'partial'
                    ? '做了一点'
                    : hint === 'not_done'
                      ? '没做'
                      : hint === 'unclear'
                        ? '说不清'
                        : hint === 'no_say'
                          ? '不想说'
                          : hint === 'continue' || hint === 'after_affirm'
                            ? text || '继续'
                            : hint === 'open_invite'
                              ? '可以，听一个小邀请'
                              : hint === 'goto_crisis'
                                ? text || '需要帮助？'
                                : hint === 'affirm_reject'
                                  ? '别夸我'
                                  : hint?.startsWith('act:')
                                    ? hint.slice(4)
                                    : text

  let shown = display
  if (hint === 'knowledge_skip') shown = '先跳过'
  else if (hint?.startsWith('knowledge_more')) shown = '多懂一点'
  /* user echo handled above */
  // 12-08：本会话用户发言次数（含点选项；不含小知识芯片 / 帮助入口），达到 INVITE_MIN_USER_TURNS 后才可能被主动邀请
  // 弹层上的按钮（开始 / 先跳过 / 听一句小提醒）是对邀请的回应，不是新的一轮对话，不计入发言次数
  const sheetButton =
    session.phase === 'invite_offer' && session.pendingInvite && ['try_micro', 'try', 'skip', 'later', 'listen_reminder', 'try_lang'].includes(hint || '')
  if (!sheetButton && !isKnowledgeChip(hint) && hint !== 'goto_crisis' && hint !== 'goto_footprints') session.userTurns += 1
  // 12-08（裁定）：弹层上的〔先跳过〕〔开始〕不再产生用户气泡；跳过改为聊天里一行浅色小字记录
  if (!sheetButton) pushUser(shown)

  // 19：展开 / 跳过短知识（不占邀请额度；展开才计 shownCount）
  if (hint?.startsWith('knowledge_more')) {
    const id = hint.includes(':') ? hint.slice('knowledge_more:'.length) : ''
    const stageGuess: KnowledgeStage =
      session.phase === 'affirm_done' && session.stage >= 3
        ? 'after_micro'
        : session.phase === 'icebreak_choice' || session.phase === 'notice_ask'
          ? 'icebreak'
          : 'after_notice'
    const item =
      getKnowledge(id) || pickKnowledge(stageGuess, persist.recentKnowledgeIds || [])
    hideKnowledgeEntries()
    if (item) {
      rememberKnowledgeShown(item.id)
      pushAssistant(`「${item.title}」\n${item.body}`, latestNonKnowledgeReplies())
    } else {
      pushAssistant('好，我们继续。', latestNonKnowledgeReplies())
    }
    return {}
  }
  if (hint === 'knowledge_skip') {
    session.knowledgeSkippedCount += 1
    hideKnowledgeEntries()
    // 不展开；保留其余芯片所在气泡（已去掉知识入口），对话可继续
    return {}
  }

  // 询问是否真人/医生
  if (/你是真人|你是医生|你是咨询师|你是人吗/.test(text)) {
    pushAssistant(COPY.aiAsk, session.phase === 'icebreak_choice' ? qrTalk() : qrNotice())
    return {}
  }

  // 1) 危机优先
  // 对话内〔需要帮助？〕/〔打开危机帮助页〕= 主动点入口、无危机语 → 中性危机页（entry）
  if (hint === 'goto_crisis') {
    // 已在危机打断中（如危机回应下的〔打开危机帮助页〕）→ 保留信号话术；否则中性入口
    const source: 'signal' | 'entry' = session.phase === 'crisis' ? 'signal' : 'entry'
    // 对话内〔需要帮助？〕仅浏览热线 → 不写入当天不邀请
    return { gotoCrisisPage: true, crisisSource: source }
  }
  const crisis = detectCrisis(text)
  if (crisis !== 'none') {
    goCrisis(crisis === 'soft' ? 'soft' : 'hard')
    return { gotoCrisisPage: true, crisisSource: 'signal' }
  }

  const fb = classifyFeedback(text, hint)

  // 2) 疲惫 / 抵触
  if (fb === 'fatigue' || hint === 'fatigue') {
    goFatigue()
    return {}
  }

  // 短拒连击
  if (text === '嗯' || text === '哦' || text === '不' || text === '随便') {
    session.shortRejectStreak += 1
    if (session.shortRejectStreak >= 2) {
      goFatigue()
      return {}
    }
  } else {
    session.shortRejectStreak = 0
  }

  // 3) 拒绝肯定
  if (fb === 'affirm_reject' || hint === 'affirm_reject') {
    goAffirmReject()
    return {}
  }

  // 安静 / 不想聊
  if (fb === 'refuse' || fb === 'quiet' || hint === 'quiet' || hint === 'refuse') {
    // 15：安静待一会儿 / 先停在这里 / 不想聊 → 本会话疲惫抵触，禁止邀请
    // P7：仅在肯定之后的「先停在这里」（轻收束）且已有小脚印时，附一个可选芯片；
    // 疲惫 / 危机 / 不想聊 / 破冰阶段不出（最少打扰）
    const prevPhase = session.phase
    const isRefuse = hint === 'refuse' || fb === 'refuse'
    const offerFootprints =
      !isRefuse &&
      !session.crisisFlag &&
      !session.fatigueOrResistance &&
      (prevPhase === 'affirm_done' || prevPhase === 'notice_affirm') &&
      (persist.footprints || []).length > 0
    markFatigue()
    session.phase = 'quiet'
    hideKnowledgeEntries()
    const quietQr: QuickReply[] = [
      { label: '随便说两句', value: 'talk' },
      { label: '需要帮助？', value: 'goto_crisis' },
    ]
    if (offerFootprints) quietQr.splice(1, 0, { label: '看看我的小脚印', value: 'goto_footprints' })
    pushAssistant(isRefuse ? COPY.icebreak.refuse : COPY.icebreak.quiet, quietQr)
    return {}
  }

  // —— 按阶段 ——
  if (session.phase === 'icebreak_choice' || hint === 'talk') {
    if (fb === 'talk' || hint === 'talk' || session.phase === 'icebreak_choice') {
      // 若已在 icebreak 且用户选了 talk，进入共察
      if (hint === 'talk' || fb === 'talk') {
        pushAssistant(COPY.icebreak.afterTalk)
        // 19：破冰愿意聊后附〔多懂一点〕（与共察芯片并存，不阻断）
        pushNoticeAsk('icebreak')
        return {}
      }
    }
  }

  if (hint === 'after_affirm') {
    // 肯定后「谢谢，继续」→ 轻收束（不重复同一共察题 + 四芯片）
    if (session.currentAction) {
      recordSmallAction(session.currentAction, true)
    }
    pushLightClose()
    return {}
  }

  if (hint === 'continue') {
    // 用户主动选「再说一件」→ 新一轮共察（轮换问法 / 芯片）
    if (session.phase === 'notice_affirm' && session.currentAction) {
      recordSmallAction(session.currentAction, true)
    }
    pushNoticeAsk()
    return {}
  }

  if (hint === 'open_invite') {
    // B3（12-08）：用户主动点的入口可以不要静默，但不得绕过「≥3 次发言」与安全门控（危机日 / 危机 / 疲惫 / 设置 / 每会话一次）
    if (manualInviteAllowed()) {
      maybeOfferInvite(true)
    } else {
      pushLightClose()
    }
    return {}
  }


  // 17 裁定①：P2 口头「想做点什么」不出动作卡 / 不绕过门控
  if (
    (session.phase === 'notice_ask' ||
      session.phase === 'notice_affirm' ||
      session.phase === 'affirm_done' ||
      session.phase === 'icebreak_choice') &&
    /想做点什么|做个小动作|来个微动作|我想动一动|给我一个动作/.test(text)
  ) {
    pushAssistant(
      '如果你之后想试一个很小的可选动作，我们会在你愿意、也合适的时候轻轻邀请。现在先一起看看今天的小事也可以——不着急。',
      session.phase === 'icebreak_choice' ? qrTalk() : qrNotice()
    )
    return {}
  }
  // 共察：用户说出小事
  if (hint?.startsWith('act:')) {
    handleAct(hint.slice(4))
    return {}
  }

  if (session.phase === 'notice_ask' || session.phase === 'notice_affirm') {
    if (fb === 'unclear') {
      pushAssistant(COPY.notice.nothing, qrNotice())
      session.phase = 'notice_ask'
      return {}
    }
    if (fb === 'free_text' || fb === 'done' || fb === 'partial') {
      // 把整句当作用户原词
      handleAct(text)
      return {}
    }
  }

  // P3 / 微动作邀请卡：主〔想试一个小动作〕→ P3.5；次〔听一句小提醒〕语言路径；〔先跳过〕
  if (session.phase === 'invite_offer' && session.pendingInvite) {
    if (hint === 'try_micro' || hint === 'try') {
      const id =
        session.pendingActionId ||
        pickMicroActionForSession(persist.sessionIndex || 1).id
      session.pendingActionId = id
      session.phase = 'action_running'
      session.pendingInvite = true
      session.showActionCard = true
      savePendingMicro(id, 'preview', { startedAt: 0, count: 0 })
      pushAssistant(MICRO_COPY.enterRunning)
      // 主路径：对话内嵌
      return { showActionCard: true }
    }
    if (hint === 'listen_reminder' || hint === 'try_lang') {
      // 次要：语言提醒，一句，无动作卡、无计时、不追问 P4
      session.pendingInvite = false
      session.showActionCard = false
      session.pendingActionId = ''
      session.languageReminderShownCount += 1
      pushLightClose(languageReminderText())
      return {}
    }
    if (hint === 'skip' || fb === 'skip' || hint === 'later' || fb === 'later') {
      // 12-08（裁定）：跳过后只留一行浅色小字系统记录（肯定、不羞辱），不再重复邀请语 / 跳过收束长句
      markMicroSkipped()
      session.phase = 'affirm_done'
      session.stage = 2
      pushSystemLine(MICRO_COPY.inviteSkippedLine)
      return {}
    }
  }

  // 跳过微动作之后：轻收束里的〔听一句小提醒〕（本会话一次）
  if (hint === 'listen_reminder') {
    if (languageReminderAfterSkipAllowed()) {
      session.languageReminderShownCount += 1
      pushLightClose(languageReminderText())
    } else {
      pushLightClose()
    }
    return {}
  }

  // P4 四态（微动作结束后询问；专属肯定句优先）
  if (session.phase === 'invite_feedback') {
    session.pendingInvite = false
    session.showActionCard = false
    session.stage = 4
    session.phase = 'affirm_done'
    const act = getMicroAction(session.pendingActionId)
    clearPendingMicroAsk()
    if (hint === 'no_say') {
      session.pendingActionId = ''
      pushLightClose(MICRO_COPY.noSay, 'after_micro')
      return {}
    }
    let reply = act?.affirm.unclear || COPY.p4.unclear
    if (hint === 'done' || fb === 'done') reply = act?.affirm.done || COPY.p4.done
    else if (hint === 'partial' || fb === 'partial')
      reply = act?.affirm.partial || COPY.p4.partial
    else if (hint === 'not_done' || fb === 'not_done')
      reply = act?.affirm.not_done || COPY.p4.not_done
    else if (hint === 'unclear' || fb === 'unclear')
      reply = act?.affirm.unclear || COPY.p4.unclear
    // P7 小脚印：只记「做好了 / 做了一点」；没做 / 说不清 / 不想说不记（不形成完成率、不留"没做"痕迹）
    if (act && (hint === 'done' || fb === 'done' || hint === 'partial' || fb === 'partial')) {
      addFootprint({
        kind: 'micro',
        text: act.title,
        code: act.code,
        state: hint === 'done' || fb === 'done' ? 'done' : 'partial',
      })
    }
    session.pendingActionId = ''
    pushAssistant(
      reply,
      appendKnowledgeChips(
        [
          { label: '再说一件', value: 'continue' },
          { label: '先停在这里', value: 'quiet' },
        ],
        'after_micro'
      )
    )
    return {}
  }

  // 默认：当共察自由文本
  if (text.length >= 2) {
    handleAct(text)
    return {}
  }

  pushAssistant('你可以说一件很小的事，也可以点下面的选项。说不清也完全没关系。', qrNotice())
  session.phase = 'notice_ask'
  return {}
}

/**
 * 微动作页结算（12-08 修订：进行中无停止按钮）：
 * - 到点 / 计满 → 询问（做好了 / 说不清 / 不想说）
 * - 预览态〔跳过〕（动作未开始）→ 跳过肯定
 * 不根据计时/计数判定完成。
 */
export function completeMicroAction(opts: {
  actionId: string
  outcome: 'soft_done' | 'skipped' | 'finished'
}) {
  const act = getMicroAction(opts.actionId)
  session.pendingActionId = opts.actionId
  session.showActionCard = false
  if (opts.outcome === 'skipped') {
    markMicroSkipped()
    session.phase = 'affirm_done'
    session.stage = 2
    pushAssistant(MICRO_COPY.notDoing, qrAfterAffirm('after_micro'))
    return
  }
  // soft_done / finished → 只询问，不预选结果；不假定完成
  session.pendingInvite = false
  session.phase = 'invite_feedback'
  session.stage = 3
  // 已结束、未答 P4：记下；若之后切走再回来，再问一次 P4（含不想说）
  savePendingMicro(opts.actionId, 'ended')
  const prefix = pickTimeUp()
  const title = act?.title ? `（「${act.title}」）` : ''
  pushAssistant(`${prefix}\n${MICRO_COPY.askHow}${title}`, qrP4())
}

/**
 * 23 §4 安全出口「身体不舒服」（进行中角落小字，非按钮、非红色）：
 * 立即停止、不评判、不追问、显示 12356 与 110/120；不进 P4 询问；本会话不再出动作。
 * 不写 crisisNoInviteDate（身体不舒服不等于危机；随后若出现危机语，仍按危机路径写入）。
 * 不走 AI（固定脚本句）。
 */
export function safetyExitMicroAction() {
  markMicroSkipped() // 本会话不再出动作；清 pendingMicroAsk / 动作卡
  session.phase = 'affirm_done'
  session.stage = 2
  pushAssistant(MICRO_COPY.safetyExit.reply, [
    { label: '需要帮助？', value: 'goto_crisis' },
    { label: '先停在这里', value: 'quiet' },
  ])
}

export function markSeenOnboarding() {
  persist.seenOnboarding = true
  savePersist()
}
