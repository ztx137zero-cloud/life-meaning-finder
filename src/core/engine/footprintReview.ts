/**
 * 20「小脚印回顾与意义小事」——P7 页内回顾对话（纯脚本，不联网、不调用 AI）
 *
 * 流程：R-1 回顾邀请（可选）→ R-2 一起看记录 → R-3 用户回应分支
 *       → R-4 连到「意义小事」（可选）→〔挑一件〕M-1 → M-2 → M-3 → R-5 收尾
 * 规则（20 §0.1 / §0.3）：
 * - 只陈述本地记录、用用户原词；不提完成与否、不计数、不比较
 * - 回顾不是邀请：不出邀请卡、不占邀请额度、不计时
 * - 安全部分不满足（本会话危机 / 危机当天 / 上次会话危机 / 疲惫抵触 / 拒绝肯定）→ 不出回顾对话
 * - 每会话最多 1 次回顾；首次会话（sessionIndex ≤ 1）不主动发起回顾（可被动浏览列表）
 * - 任一输入先过本地危机检测，命中 → 危机路径（signal）
 */
import { persist, session, addFootprint, markCrisisSignal, markFatigue, savePersist } from '../../stores/sessionStore'
import { todayLocalDate, type FootprintEntry, type QuickReply } from '../../stores/types'
import { detectCrisis } from './crisisDetector'

export type ReviewNode =
  | 'r1' // 回顾邀请
  | 'r2' // 一起看记录 + 承接问句
  | 'r4' // 连到意义小事
  | 'm1' // 意义小事开场
  | 'm2_confirm' // 复述确认
  | 'm2_follow' // 轻追问（可跳过）
  | 'm3_save' // 收尾肯定第 4 条：是否记入小脚印
  | 'ended' // 已收尾 / 已跳过
  | 'silent' // 不出回顾对话（只读浏览 / 无脚印 / 安全不满足）

export interface ReviewLine {
  role: 'assistant' | 'user'
  text: string
}

export interface ReviewState {
  node: ReviewNode
  lines: ReviewLine[]
  buttons: QuickReply[]
  /** 是否显示自由输入（R-2 / M-1 / M-2） */
  allowInput: boolean
  /** 待确认 / 待记录的意义小事原词 */
  meaningText: string
  /** 需要跳转危机页（signal） */
  crisis?: boolean
}

export const REVIEW_COPY = {
  r1: '欢迎回来。这台设备上记下了几件我们一起看见过的小事。如果你愿意，我们可以一起回头看一眼。不想看也完全可以。',
  r1Skip: '好，那就不看。你想什么时候看，都可以。我们接着聊，或者先停在这里，也行。',
  r2Ask: '看着这些，你现在有什么感觉？什么都不想说也可以。',
  /** 1.6 空记录：页面卡片 */
  emptyCard: '这里暂时还没有记下什么，也没关系。你来过这里，就已经很好。',
  /** 1.6 空记录：对话气泡 */
  emptyBubble: '这里还空着。空着也没关系，不用为它做什么。你想说一件今天的小事，也可以；不想说，就这样待一会儿。',
  r3: {
    warm: '嗯。这些小事里有你对自己的一点照顾，你在这里又看了它们一眼。',
    nothing: '没什么感觉也没关系。不用非得有什么感受，这些小事记在这里，就只是记在这里。',
    unclear: '说不清也没关系，不需要现在就想明白。',
    notDone: '你诚实地告诉我没做。能这样说，本身就很珍贵。我们不记这个，也用不着补做。',
    partial: '做了一点，这一部分是真实的，它算数。',
    skippedMany: '跳过是你的选择，完全可以。这里不记跳过，也不会拿它说什么。',
    neutral: '嗯，我在听。这些小事记在这里，就只是记在这里。',
  },
  r4: '如果你愿意，我们可以在这些小事里，挑一件对你有点意义的。挑不出来也没关系。',
  m1: [
    '如果从这台设备上记下的小事里挑一件，哪一件你觉得对自己有点意义？不想挑也可以。',
    '如果你愿意，可以回想一件很小、但对你有点意义的事。多小都行，比如喝到一口热的、有人跟你打了个招呼。',
  ],
  m2Follow: [
    '这件事里，有没有哪一小部分，是你特别记得的？',
    '说到它的时候，你心里是什么感觉？说不清也可以。',
  ],
  mNone: [
    '想不起来也完全可以。有些时候，有意义的小事本来就很不起眼。我们不用现在找出来。',
    '没有也没关系。你愿意停下来想一想，这本身就很好。',
    '那我们就先不找。你想安静待一会儿，或者聊点别的，都可以。',
  ],
  r5: [
    '谢谢你和我一起回头看了看。今天就到这里也可以。',
    '这些小事会留在这台设备上，你想看的时候再看。今天先到这里。',
    '不管今天看没看、看了多少，你来过这里，就已经很好。',
  ],
  saved: '记下了。它会留在这台设备上的小脚印里。',
  notSaved: '好，不记也完全可以。',
  fatigueClose: '好，我们先不看了。你想安静待一会儿，也可以。',
} as const

const BTN = {
  look: { label: '一起看看', value: 'rv_look' },
  skip: { label: '先跳过', value: 'rv_skip' },
  warm: { label: '有点温暖', value: 'rv_warm' },
  nothing: { label: '没什么感觉', value: 'rv_nothing' },
  unclear: { label: '说不清', value: 'rv_unclear' },
  pick: { label: '挑一件', value: 'rv_pick' },
  sayOne: { label: '说一件', value: 'rv_say' },
  cantRecall: { label: '想不起来', value: 'rv_norecall' },
  yes: { label: '对', value: 'rv_yes' },
  no: { label: '不是', value: 'rv_no' },
  save: { label: '记在小脚印里', value: 'rv_save' },
  noSave: { label: '不用记', value: 'rv_nosave' },
  end: { label: '今天就到这里', value: 'rv_end' },
}

/**
 * 每会话最多 1 次回顾（beginSession 会让 sessionIndex +1，以此区分会话）。
 * 持久化字段 persist.lastFootprintReviewSessionIndex：记录最近一次出过 R-1 的 sessionIndex，
 * 刷新 / 重新打开 P7 时同一 sessionIndex 不再出 R-1；「清除本地数据」随 defaultPersistent() 重置为 -1。
 */
export function reviewAlreadyShownThisSession(): boolean {
  const last = persist.lastFootprintReviewSessionIndex
  return typeof last === 'number' && last === (persist.sessionIndex || 0)
}

function markReviewShown() {
  persist.lastFootprintReviewSessionIndex = persist.sessionIndex || 0
  savePersist()
}

export function footprintsList(): FootprintEntry[] {
  return [...(persist.footprints || [])].sort((a, b) => b.at - a.at)
}

/** 20 §0.3 安全部分 */
export function reviewSafetyBlocked(): boolean {
  if (session.crisisFlag) return true
  if (persist.crisisNoInviteDate && persist.crisisNoInviteDate === todayLocalDate()) return true
  if (persist.lastSessionHadCrisis) return true
  if (session.fatigueOrResistance) return true
  if (session.affirmRejected) return true
  return false
}

function q(text: string): string {
  return `「${text}」`
}

function microPhrase(text: string): string {
  return `还有一次，我们给${q(text)}留了一小段时间。`
}
function meaningPhrase(text: string): string {
  return `你写下过：${q(text)}。`
}
function actPhrase(text: string): string {
  return `你说过${q(text)}。`
}

/** 单条记录的「一件小事」说法（1 条版本 / 占位符回退） */
function oneItemPhrase(f: FootprintEntry): string {
  if (f.kind === 'micro') return `我们给${q(f.text)}留了一小段时间`
  if (f.kind === 'meaning') return `你写下过：${q(f.text)}`
  return q(f.text)
}

/**
 * R-2 陈述句（只陈述事实；不显示条数）
 * - 1 条：1.2「1 条」版本
 * - ≥2 条：最近两条不同记录 +（若第三条是微动作 / 意义小事则补一行）
 */
export function buildR2Statement(list: FootprintEntry[] = footprintsList()): string {
  const sorted = [...list].sort((a, b) => b.at - a.at)
  // 同一原词只念一次：优先小举动 > 微动作 > 意义小事（这样「最近小举动」不会被同词的微动作顶掉）
  const rank = (k: FootprintEntry['kind']) => (k === 'act' ? 0 : k === 'micro' ? 1 : 2)
  const byText = new Map<string, FootprintEntry>()
  for (const f of sorted) {
    const prev = byText.get(f.text)
    if (!prev || rank(f.kind) < rank(prev.kind)) byText.set(f.text, f)
  }
  const uniq = [...byText.values()].sort((a, b) => b.at - a.at)
  if (uniq.length === 0) return REVIEW_COPY.emptyCard
  if (uniq.length === 1) {
    return `这台设备上记下了一件小事：${oneItemPhrase(uniq[0])}。就这一件，也值得放在这里。`
  }
  // 选最多 3 条，按时间从近到远：
  // 前面放小举动（文档模板「比如『{最近小举动}』，还有『{较早小举动}』」），
  // 微动作 / 意义小事作为补充行（各最多 1 行）
  const acts = uniq.filter((f) => f.kind === 'act')
  const micro = uniq.find((f) => f.kind === 'micro')
  const meaning = uniq.find((f) => f.kind === 'meaning')
  const lines: string[] = []
  const head = '这是这台设备上记下的几件小事。'
  if (acts.length >= 2) {
    lines.push(`${head}比如${q(acts[0].text)}，还有${q(acts[1].text)}。`)
    if (micro) lines.push(microPhrase(micro.text))
    else if (meaning) lines.push(meaningPhrase(meaning.text))
  } else if (acts.length === 1) {
    const extra: string[] = []
    if (micro) extra.push(microPhrase(micro.text))
    if (meaning && extra.length < 2) extra.push(meaningPhrase(meaning.text))
    lines.push(`${head}比如${q(acts[0].text)}。${extra[0] || ''}`)
    if (extra[1]) lines.push(extra[1])
  } else {
    // 只有微动作 / 意义小事：1.6「记录里只有微动作 / 只有意义小事」
    const extra: string[] = []
    if (micro) extra.push(`我们给${q(micro.text)}留了一小段时间。`)
    if (meaning) extra.push(meaningPhrase(meaning.text))
    // 若同类型有第二条不同记录，补上
    if (extra.length < 2) {
      const secondSame = uniq.find((f) => f !== micro && f !== meaning)
      if (secondSame) {
        extra.push(secondSame.kind === 'micro' ? microPhrase(secondSame.text) : meaningPhrase(secondSame.text))
      }
    }
    lines.push(`${head}${extra.join('')}`)
  }
  lines.push('这些都是你说过、或者自己写下的。')
  return lines.join('\n')
}

/** 最近一条小举动原词（R-3 回退用）；没有 act 时用最近任意记录 */
function recentActText(): string {
  const list = footprintsList()
  const act = list.find((f) => f.kind === 'act')
  const f = act || list[0]
  return f ? f.text : ''
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function emptyState(): ReviewState {
  return { node: 'silent', lines: [], buttons: [], allowInput: false, meaningText: '' }
}

/**
 * 打开 P7 时决定是否开始回顾：
 * - 无脚印 → silent（页面显示 1.6 空记录文案）
 * - 安全不满足 / 首次会话 / 本会话已回顾过 → silent（只读浏览列表）
 * - 否则 → R-1 回顾邀请
 */
export function startReview(): ReviewState {
  const st = emptyState()
  if (footprintsList().length === 0) return st
  if (reviewSafetyBlocked()) return st
  if ((persist.sessionIndex || 0) <= 1) return st
  if (reviewAlreadyShownThisSession()) return st
  markReviewShown()
  st.node = 'r1'
  st.lines.push({ role: 'assistant', text: REVIEW_COPY.r1 })
  st.buttons = [BTN.look, BTN.skip]
  return st
}

function say(st: ReviewState, text: string) {
  st.lines.push({ role: 'assistant', text })
}

function goR5(st: ReviewState, prefix?: string) {
  if (prefix) say(st, prefix)
  say(st, pick(REVIEW_COPY.r5))
  st.node = 'ended'
  st.buttons = [BTN.end]
  st.allowInput = false
}

function goR4OrR5(st: ReviewState) {
  if (reviewSafetyBlocked()) {
    st.node = 'ended'
    st.buttons = []
    st.allowInput = false
    return
  }
  say(st, REVIEW_COPY.r4)
  st.node = 'r4'
  st.buttons = [BTN.pick, BTN.skip]
  st.allowInput = false
}

function isSkipText(t: string): boolean {
  return /^(先跳过|跳过|不想看|算了|不用了|不看了)$/.test(t)
}

function isFatigueText(t: string): boolean {
  return /好累|太累|累了|没力气|别问了|别烦|烦死/.test(t)
}

/**
 * 处理回顾中的按钮 / 输入。
 * 返回的 state 原地修改。crisis=true 时调用方跳转危机页（signal）。
 */
export function handleReview(
  st: ReviewState,
  rawText: string,
  hint?: string,
  /** 按钮文字（点按钮时作为用户气泡显示） */
  buttonLabel?: string
): ReviewState {
  const text = (rawText || '').trim()
  if (hint === 'rv_end') {
    // 收尾〔今天就到这里〕：收起按钮，保留已说的内容
    st.buttons = []
    st.allowInput = false
    return st
  }
  if (st.node === 'silent' || st.node === 'ended') return st

  // 危机优先：本地检测，命中即停止回顾并转危机页
  if (!hint && detectCrisis(text) !== 'none') {
    markCrisisSignal()
    st.crisis = true
    st.node = 'ended'
    st.buttons = []
    st.allowInput = false
    return st
  }

  if (!hint && text) st.lines.push({ role: 'user', text })
  else if (hint && buttonLabel) st.lines.push({ role: 'user', text: buttonLabel })

  // 回顾途中安全部分不再满足（如别处触发危机 / 危机当天）→ 立即停止，不再追加话术
  if (reviewSafetyBlocked()) {
    st.node = 'ended'
    st.buttons = []
    st.allowInput = false
    return st
  }

  // 疲惫 / 抵触 → 收束到倾听（标记本会话疲惫，与对话页一致）
  if (!hint && isFatigueText(text)) {
    markFatigue()
    goR5(st, REVIEW_COPY.fatigueClose)
    return st
  }

  const skip = hint === 'rv_skip' || (!hint && isSkipText(text))

  switch (st.node) {
    case 'r1': {
      if (hint === 'rv_look') {
        say(st, `${buildR2Statement()}\n${REVIEW_COPY.r2Ask}`)
        st.node = 'r2'
        st.buttons = [BTN.warm, BTN.nothing, BTN.unclear, BTN.skip]
        st.allowInput = true
        return st
      }
      if (skip) {
        say(st, REVIEW_COPY.r1Skip)
        st.node = 'ended'
        st.buttons = [BTN.end]
        return st
      }
      return st
    }

    case 'r2': {
      if (skip) {
        goR5(st)
        return st
      }
      let reply = ''
      if (hint === 'rv_warm' || /温暖|挺好|还不错|暖/.test(text)) reply = REVIEW_COPY.r3.warm
      else if (hint === 'rv_nothing' || /没什么感觉|没感觉|无感/.test(text)) reply = REVIEW_COPY.r3.nothing
      else if (/不算什么|没做什么|没什么事|没做过什么|没什么好/.test(text)) {
        const a = recentActText()
        reply = a
          ? `你觉得这些不算什么，我听见了。我不和你争，只是想说：你说过${q(a)}，这件事确实发生过。它算不算数、大不大，由你来判断。`
          : '你觉得这些不算什么，我听见了。我不和你争。它算不算数、大不大，由你来判断。'
      } else if (/做不好|很失败|失败/.test(text)) {
        const a = recentActText()
        reply = a
          ? `听起来你现在对自己挺严的。我不会说你很失败，也不会劝你马上好起来。我们只是一起看看这台设备上记下的这一件：${q(a)}——它是你让它发生的。`
          : '听起来你现在对自己挺严的。我不会说你很失败，也不会劝你马上好起来。我们就在这里待一会儿。'
      } else if (/跳过了好几次|跳过好几次|总是跳过/.test(text)) reply = REVIEW_COPY.r3.skippedMany
      else if (/其实没做|没做|没有做/.test(text) && !/做了一点/.test(text)) reply = REVIEW_COPY.r3.notDone
      else if (/做了一点|一点点/.test(text)) reply = REVIEW_COPY.r3.partial
      else if (hint === 'rv_unclear' || /说不清|不记得|记不得/.test(text)) reply = REVIEW_COPY.r3.unclear
      else reply = REVIEW_COPY.r3.neutral
      say(st, reply)
      goR4OrR5(st)
      return st
    }

    case 'r4': {
      if (hint === 'rv_pick') {
        say(st, REVIEW_COPY.m1[0])
        st.node = 'm1'
        st.buttons = [BTN.sayOne, BTN.cantRecall, BTN.skip]
        st.allowInput = true
        return st
      }
      if (skip) goR5(st)
      return st
    }

    case 'm1': {
      if (skip) {
        goR5(st)
        return st
      }
      if (hint === 'rv_norecall' || /^(没有|想不起来|想不到|不知道|没)$/.test(text)) {
        goR5(st, pick(REVIEW_COPY.mNone))
        return st
      }
      if (hint === 'rv_say') {
        // 只是点〔说一件〕：等用户输入
        say(st, '好，你想说哪一件？写一句就好，不想说也行。')
        st.buttons = [BTN.cantRecall, BTN.skip]
        return st
      }
      if (text) {
        st.meaningText = text.slice(0, 60)
        say(st, `你说的是${q(st.meaningText)}，对吗？`)
        st.node = 'm2_confirm'
        st.buttons = [BTN.yes, BTN.no, BTN.skip]
        st.allowInput = true
      }
      return st
    }

    case 'm2_confirm': {
      if (skip) {
        goR5(st)
        return st
      }
      if (hint === 'rv_no') {
        say(st, '好，那你再说一次，我按你说的记。')
        st.node = 'm1'
        st.buttons = [BTN.cantRecall, BTN.skip]
        st.allowInput = true
        return st
      }
      if (hint === 'rv_yes' || /^(对|是|是的|嗯对|没错)$/.test(text)) {
        say(st, pick(REVIEW_COPY.m2Follow))
        st.node = 'm2_follow'
        st.buttons = [BTN.skip]
        st.allowInput = true
        return st
      }
      if (text) {
        // 用户纠正 → 按纠正后的原词复述
        st.meaningText = text.slice(0, 60)
        say(st, `你说的是${q(st.meaningText)}，对吗？`)
        st.buttons = [BTN.yes, BTN.no, BTN.skip]
      }
      return st
    }

    case 'm2_follow': {
      const m = st.meaningText
      say(
        st,
        `谢谢你和我分享${q(m)}。如果你愿意，可以把它记在小脚印里；不想记也完全可以。`
      )
      st.node = 'm3_save'
      st.buttons = [BTN.save, BTN.noSave]
      st.allowInput = false
      return st
    }

    case 'm3_save': {
      if (hint === 'rv_save') {
        addFootprint({ kind: 'meaning', text: st.meaningText })
        goR5(st, REVIEW_COPY.saved)
        return st
      }
      if (hint === 'rv_nosave' || skip) {
        goR5(st, hint === 'rv_nosave' ? REVIEW_COPY.notSaved : undefined)
        return st
      }
      return st
    }
  }
  return st
}
