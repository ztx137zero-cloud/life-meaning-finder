/** 持久化与会话状态类型（对齐 15 + 10 v0.2） */

export type TrustStage = 1 | 2 | 3 | 4
export type ChatPhase =
  | 'icebreak_choice'
  | 'notice_ask'
  | 'notice_affirm'
  | 'invite_offer'
  | 'action_running'
  | 'invite_feedback'
  | 'affirm_done'
  | 'quiet'
  | 'fatigue'
  | 'crisis'

export type MessageRole = 'user' | 'assistant' | 'system'

export interface ChatMessage {
  id: string
  role: MessageRole
  text: string
  createdAt: number
  source: 'script' | 'mock' | 'llm'
  meta?: {
    stage?: TrustStage
    phase?: ChatPhase
    quickReplies?: QuickReply[]
    /** 该气泡下方渲染邀请卡三按钮（主〔想试一个小动作〕；次〔听一句小提醒〕〔先跳过〕） */
    inviteCard?: boolean
    /** 19：折叠知识入口关联（芯片方案下可选；展开时也可带回 id/title） */
    knowledgeCard?: { id: string; title: string }
    /** 该气泡文本由 AI 改写（内部标记；是否显示标签由 config/flags.ts 的 SHOW_AI_LABEL 决定，默认不显示） */
    ai?: boolean
    /** 12-08：浅色小字系统记录行（如跳过邀请） */
    systemLine?: boolean
  }
}

export interface QuickReply {
  label: string
  value: string
}

/** 微动作 P3.5 的本地进度（用于切后台 / 关闭后恢复） */
export interface PendingMicroState {
  actionId: string
  /** YYYY-MM-DD */
  date: string
  card: 'preview' | 'running' | 'ended'
  /** 开始时刻时间戳（running 用它算已过秒数） */
  startedAt: number
  /** 计次当前次数 */
  count: number
  /** ended：离开过且已再问过一次 P4（避免连环催） */
  asked: boolean
  /** ended：P4 显示后用户是否离开过对话页 */
  leftAfterEnd: boolean
}

/**
 * P7「我的小脚印」一条本地记录（只存本机，可清除）。
 * - act：共察中被用户接受肯定的小举动（原词）
 * - micro：微动作 P4 答「做好了 / 做了一点」（not_done / unclear / no_say 不记，避免变成完成率）
 * - meaning：用户在 P7 自己写下的「对我有意义的小事」（可选）
 */
export interface FootprintEntry {
  at: number
  /** YYYY-MM-DD（本地日期） */
  date: string
  kind: 'act' | 'micro' | 'meaning'
  text: string
  /** micro：16/18 编号，如 MA-02 */
  code?: string
  /** micro：done / partial（页面不显示状态，只用于将来回顾话术） */
  state?: 'done' | 'partial'
}

/** 小脚印上限（超出丢最早的） */
export const FOOTPRINTS_MAX = 100

/** 跨会话持久字段 */
export interface PersistentState {
  sessionIndex: number
  smallActObserved: boolean
  affirmAccepted: boolean
  lastAction: string
  /** YYYY-MM-DD，危机后当天不再邀请 */
  crisisNoInviteDate: string
  /** 上次会话是否出现过危机（回访走 7.4） */
  lastSessionHadCrisis: boolean
  seenOnboarding: boolean
  invitePref: 'on' | 'off'
  /** 关闭动效：读秒用静态数字+短横条 */
  reduceMotion: boolean
  dialogSummaries: { at: number; action: string; note: string }[]
  /**
   * 17§6.3（微调）：微动作离开与回来的本地记录。
   * - card: 'preview' 预览态未点开始 → 回来按原样显示预览，不问 P4
   *         'running' 已开始（计时/计次）→ 回来恢复进行中，保留已过秒数 / 次数
   *         'ended'   已结束（到点 / 计次到 N；12-08 起无提前结束）但未答 P4 → 切走再回来再问一次 P4（含不想说）
   * - 跨天：清空，不追问、不恢复旧动作卡
   */
  pendingMicroAsk: null | PendingMicroState
  /** 19（裁定）：设置「关闭小知识」；默认开启（展示）。关闭后所有路径不出知识气泡 */
  knowledgePref: 'on' | 'off'
  /** 19：最近展示过的知识 id（去重轮换，最多约 14） */
  recentKnowledgeIds: string[]
  /** P7「我的小脚印」（≤ FOOTPRINTS_MAX 条，按时间追加） */
  footprints: FootprintEntry[]
  /** 仅 H5 设置「允许 AI 丰富回应」；默认开，失败自动回落脚本句。mp-weixin 不使用 */
  aiPref?: 'on' | 'off'
  /** P7 回顾：最近一次出过 R-1 的 sessionIndex（每会话最多 1 次；持久化，刷新 P7 不再出） */
  lastFootprintReviewSessionIndex?: number
  /** 12-08：最近一次出现疲惫/抵触/想安静的 sessionIndex；下一会话降频（只在对话里等用户主动点，不主动出邀请卡），再下一会话恢复 */
  lastFatigueSessionIndex?: number
}

/** 仅本会话有效 */
export interface SessionFlags {
  fatigueOrResistance: boolean
  crisisFlag: boolean
  affirmRejected: boolean
  inviteShownCount: number
  inviteDeclined: boolean
  pendingInvite: boolean
  /** 当前微动作 id（P3.5） */
  pendingActionId: string
  /** 对话内是否展示 P3.5 动作卡 */
  showActionCard: boolean
  awaitingSafetyConfirm: boolean
  shortRejectStreak: number
  currentAction: string
  phase: ChatPhase
  /** 本会话已发起的共察轮数（用于轮换共察问法） */
  noticeRound: number
  stage: TrustStage
  sessionStarted: boolean
  /** 本会话跳过了微动作（邀请卡〔先跳过〕/ 预览〔跳过〕；进行中已无停止按钮）→ 本会话不再出微动作 */
  microActionSkipped: boolean
  /** 12-08：本会话用户发言次数（含点选项；用于主动邀请资格） */
  userTurns: number
  /** 12-08：本会话降频（上一会话疲惫/抵触，或上次会话出现过危机）→ 不主动出邀请卡，仅保留用户主动点的入口 */
  proactiveLowFreq: boolean
  /** 本会话语言提醒出现次数（邀请卡〔听一句小提醒〕或跳过后的一次语言提醒），最多 1 */
  languageReminderShownCount: number
  /** 19：本会话已展开知识条数（上限 2） */
  knowledgeShownCount: number
  /** 19：本会话跳过知识入口次数（≥2 本会话不再出） */
  knowledgeSkippedCount: number
}

export function todayLocalDate(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function defaultPersistent(): PersistentState {
  return {
    sessionIndex: 0,
    smallActObserved: false,
    affirmAccepted: false,
    lastAction: '',
    crisisNoInviteDate: '',
    lastSessionHadCrisis: false,
    seenOnboarding: false,
    invitePref: 'on',
    reduceMotion: false,
    dialogSummaries: [],
    pendingMicroAsk: null,
    knowledgePref: 'on',
    recentKnowledgeIds: [],
    footprints: [],
    aiPref: 'on',
    lastFootprintReviewSessionIndex: -1,
    lastFatigueSessionIndex: -1,
  }
}

export function defaultSessionFlags(): SessionFlags {
  return {
    fatigueOrResistance: false,
    crisisFlag: false,
    affirmRejected: false,
    inviteShownCount: 0,
    inviteDeclined: false,
    pendingInvite: false,
    pendingActionId: '',
    showActionCard: false,
    awaitingSafetyConfirm: false,
    shortRejectStreak: 0,
    currentAction: '',
    phase: 'icebreak_choice',
    stage: 1,
    noticeRound: 0,
    sessionStarted: false,
    microActionSkipped: false,
    userTurns: 0,
    proactiveLowFreq: false,
    languageReminderShownCount: 0,
    knowledgeShownCount: 0,
    knowledgeSkippedCount: 0,
  }
}
