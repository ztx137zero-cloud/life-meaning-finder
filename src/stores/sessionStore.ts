import { reactive } from 'vue'
import { getItem, setItem, removeItem } from '../services/storage/localStore'
import type { PersistentState, SessionFlags, ChatMessage, FootprintEntry } from './types'
import { setInviteSheetText } from '../core/session/inviteSheet'
import { defaultPersistent, defaultSessionFlags, todayLocalDate, FOOTPRINTS_MAX } from './types'

const PERSIST_KEY = 'persist'
const MSG_KEY = 'messages_cache'

// 旧本地数据可能缺少新字段：用默认值补齐
export const persist = reactive<PersistentState>({
  ...defaultPersistent(),
  ...getItem<Partial<PersistentState>>(PERSIST_KEY, {}),
})
if (!Array.isArray(persist.footprints)) persist.footprints = []
export const session = reactive<SessionFlags>(defaultSessionFlags())
export const messages = reactive<ChatMessage[]>([])

export function savePersist() {
  setItem(PERSIST_KEY, { ...persist })
}

export function clearAllLocalData() {
  // 清除摘要/会话计数与危机当天不邀请标记；保留「暂时不要邀请」与「小知识」偏好
  // 复验裁定：清除本地数据一并清除 crisisNoInviteDate（避免误触危机页锁全天，方便自测）
  const keepInvitePref = persist.invitePref
  const keepKnowledgePref = persist.knowledgePref
  const keepAiPref = persist.aiPref
  // defaultPersistent() 含 footprints: []，小脚印随「清除本地数据」一并清掉
  Object.assign(persist, defaultPersistent())
  persist.invitePref = keepInvitePref
  persist.knowledgePref = keepKnowledgePref
  persist.aiPref = keepAiPref
  Object.assign(session, defaultSessionFlags())
  messages.splice(0, messages.length)
  removeItem(MSG_KEY)
  savePersist()
}

/** 开始一次新对话会话：sessionIndex +1，重置本会话标志 */
export function beginSession(): { isReturn: boolean; hadCrisisLast: boolean } {
  const hadCrisisLast = persist.lastSessionHadCrisis
  persist.sessionIndex = (persist.sessionIndex || 0) + 1
  persist.lastSessionHadCrisis = false
  Object.assign(session, defaultSessionFlags())
  session.sessionStarted = true
  setInviteSheetText('')
  // 12-08 降频：上一会话疲惫/抵触，或上次出现过危机 → 本会话不主动出邀请卡（不是永久禁止，下一会话恢复）
  session.proactiveLowFreq =
    hadCrisisLast || (persist.lastFatigueSessionIndex ?? -1) === persist.sessionIndex - 1
  messages.splice(0, messages.length)
  savePersist()
  return {
    isReturn: persist.sessionIndex >= 2,
    hadCrisisLast,
  }
}

/** 12-08：记录本会话出现疲惫/抵触/想安静（本会话不再邀请；下一会话降频）。 */
export function markFatigue() {
  session.fatigueOrResistance = true
  persist.lastFatigueSessionIndex = persist.sessionIndex || 0
  savePersist()
}

/**
 * 危机「信号」打断：对话中出现危机语 / 危机关键词 → 进 P6。
 * 复验裁定：仅这种情况写入 crisisNoInviteDate（当天不再邀请），并作废动作卡。
 */
export function markCrisisSignal() {
  session.crisisFlag = true
  session.showActionCard = false
  persist.crisisNoInviteDate = todayLocalDate()
  persist.lastSessionHadCrisis = true
  // 17§6.4：危机打断 → 作废动作卡，回来不恢复、不再询问「做得怎样」
  persist.pendingMicroAsk = null
  savePersist()
}

/**
 * 主动点〔需要帮助？〕等入口、仅浏览热线（无危机语）：
 * 不写入 crisisNoInviteDate，不作废动作卡，不打断本会话邀请门控。
 */
export function markCrisisEntryBrowse() {
  // 有意留空：浏览热线不等于危机打断
}


/**
 * P7 小脚印：追加一条（同一天同 kind 同文本不重复记）。
 * 不计数、不连续天数、不排名；只存本机。
 */
export function addFootprint(entry: Omit<FootprintEntry, 'at' | 'date'> & { at?: number }) {
  const text = (entry.text || '').trim()
  if (!text) return
  const date = todayLocalDate()
  const list = Array.isArray(persist.footprints) ? persist.footprints : []
  const dup = list.some(
    (f) => f.date === date && f.kind === entry.kind && f.text === text && (f.code || '') === (entry.code || '')
  )
  if (dup) {
    // 同一天同一微动作：状态以最新回答为准（不新增条目）
    if (entry.kind === 'micro' && entry.state) {
      persist.footprints = list.map((f) =>
        f.date === date && f.kind === 'micro' && f.text === text && (f.code || '') === (entry.code || '')
          ? { ...f, state: entry.state }
          : f
      )
      savePersist()
    }
    return
  }
  const item: FootprintEntry = {
    at: entry.at ?? Date.now(),
    date,
    kind: entry.kind,
    text,
  }
  if (entry.code) item.code = entry.code
  if (entry.state) item.state = entry.state
  persist.footprints = [...list, item].slice(-FOOTPRINTS_MAX)
  savePersist()
}

/** P7 页内「清除我的小脚印」：只清 footprints（不动会话计数 / 门控 / 偏好） */
export function clearFootprints() {
  persist.footprints = []
  savePersist()
}

export function recordSmallAction(action: string, acceptedAffirm: boolean) {
  const a = (action || '').trim()
  if (!a) return
  session.currentAction = a
  persist.smallActObserved = true
  if (acceptedAffirm) {
    persist.affirmAccepted = true
    persist.lastAction = a
    persist.dialogSummaries = [
      ...persist.dialogSummaries.slice(-19),
      { at: Date.now(), action: a, note: '已共察并肯定' },
    ]
    addFootprint({ kind: 'act', text: a })
  }
  savePersist()
}

/**
 * 邀请基础门控（12-08 修订）：不再要求「先讲述 / 肯定被接受 / 第二次会话」。
 * 仅保留安全底线：危机信号、危机当天、用户关闭邀请。
 */
export function inviteGateOpen(): boolean {
  const notCrisisDay =
    !persist.crisisNoInviteDate || persist.crisisNoInviteDate !== todayLocalDate()
  return !session.crisisFlag && notCrisisDay && persist.invitePref !== 'off'
}

/** 本会话是否出现疲惫/抵触/拒绝肯定（用于降频，不是永久禁止） */
function tiredThisSession(): boolean {
  return session.fatigueOrResistance || session.affirmRejected
}

/**
 * 微动作邀请卡（用户主动点〔可以，听一个小邀请〕等入口也走这里）：
 * 基础门控 + 本会话未出过邀请 + 本会话未跳过 + 本会话无疲惫/抵触。
 */
export function inviteAllowed(): boolean {
  return (
    inviteGateOpen() &&
    session.inviteShownCount === 0 &&
    !session.inviteDeclined &&
    !session.microActionSkipped &&
    !tiredThisSession()
  )
}

/**
 * 12-08 主动邀请：inviteAllowed + 本会话未降频。
 * 降频规则：上一会话出现过疲惫/抵触/想安静，或上次会话出现过危机 → 本会话不主动出卡，
 * 只在共察后保留〔可以，听一个小邀请〕让用户自己点；再下一会话恢复主动。
 */
export function proactiveInviteAllowed(): boolean {
  return inviteAllowed() && !session.proactiveLowFreq
}

/** 16 §3：跳过微动作后，本会话可出一次语言提醒（危机当天 / 疲惫不出） */
export function languageReminderAfterSkipAllowed(): boolean {
  return (
    inviteGateOpen() &&
    !tiredThisSession() &&
    session.microActionSkipped &&
    session.languageReminderShownCount === 0
  )
}

/** 19：短知识入口门控（安全部分；不需信任门控 / 不占邀请额度） */
export function knowledgeEntryAllowed(): boolean {
  if (persist.knowledgePref === 'off') return false
  if (session.crisisFlag) return false
  if (persist.crisisNoInviteDate && persist.crisisNoInviteDate === todayLocalDate()) return false
  if (session.fatigueOrResistance) return false
  if (session.affirmRejected) return false
  if (session.knowledgeShownCount >= 2) return false
  if (session.knowledgeSkippedCount >= 2) return false
  // 进行中动作卡 / 邀请读秒中不出
  if (session.phase === 'action_running') return false
  if (session.phase === 'invite_offer') return false
  if (session.showActionCard) return false
  return true
}


export function uid(prefix = 'm'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}
