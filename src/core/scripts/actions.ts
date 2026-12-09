/**
 * 微动作配置（对齐 16-微动作与读秒话术.md）
 * 首版落地 MA-01～MA-10（16）+ 18 的 MA-11～MA-22；文案可整文件替换。
 * timer = 正向计时（已过 n 秒）；count = 用户自点计次。
 * 到点 / 次数到只过渡询问，不判定完成。
 */
import raw18 from './microActions18.json'
import raw0310 from './microActions03_10.json'
import raw23 from './microActions23.json'

export type MicroActionMode = 'count' | 'timer'

export interface MicroActionAffirm {
  done: string
  partial: string
  not_done: string
  unclear: string
}

export interface MicroActionDef {
  id: string
  /** 16 编号，如 MA-01 */
  code: string
  title: string
  howto: string
  mode: MicroActionMode
  /** 建议次数或建议秒数（留出时间，不是考核目标） */
  suggest: number
  timeHint: string
  safetyHint: string
  noCheckNote: string
  optionalBadge: string
  affirm: MicroActionAffirm
  /** 计次单位，默认「次」；18 的 MA-16 为「根手指」 */
  countUnit?: string
  /** 23：无前文主动邀请（脚本句；AI 的兜底 / 参考句） */
  inviteCold?: string[]
  /** 23：进行中陪伴句（start / mid / near_suggest 各一次；AI 请求点即这 3 个触发点） */
  progressCompanion?: ProgressCompanion[]
}

export interface ProgressCompanion {
  trigger: 'start' | 'mid' | 'near_suggest'
  /** timer：已过秒数触发点 */
  atElapsedSec?: number
  /** count：用户点〔我做了一次〕的次数触发点 */
  atCount?: number
  when: string
  text: string
}

/** 18 工程 JSON 原始结构（MA-11～MA-22） */
interface MicroActionJson18 {
  id: string
  slug: string
  title: string
  steps?: string[]
  howto: string
  mode: MicroActionMode
  durationSec?: number
  targetCount?: number
  countUnit?: string
  timeHint?: string
  safetyHint?: string
  noCheckNote?: string
  optionalBadge?: string
  affirmations: { done: string; partial: string; notDone: string; unclear: string }
}

/** 18 §5.1 字段映射：slug→id，id→code，durationSec/targetCount→suggest，affirmations→affirm */
function fromJson18(j: MicroActionJson18): MicroActionDef {
  return {
    id: j.slug,
    code: j.id,
    title: j.title,
    howto: j.howto || (j.steps || []).join(''),
    mode: j.mode,
    suggest: (j.mode === 'timer' ? j.durationSec : j.targetCount) || 0,
    timeHint: j.timeHint || '',
    safetyHint: j.safetyHint || '动作轻轻做就好。如果身体哪里不舒服，可以随时停下动作、不用勉强；这段时间会自己走完。',
    noCheckNote: j.noCheckNote || '不用证明给我看。之后你告诉我感觉就好。',
    optionalBadge: j.optionalBadge || '可选的小动作',
    countUnit: j.countUnit,
    affirm: {
      done: j.affirmations.done,
      partial: j.affirmations.partial,
      not_done: j.affirmations.notDone,
      unclear: j.affirmations.unclear,
    },
  }
}

export const MICRO_ACTIONS: MicroActionDef[] = [
  {
    id: 'ma_01_fist',
    code: 'MA-01',
    title: '握拳松开',
    howto: '坐着，双手轻轻握成拳，再慢慢松开；像一握一松地呼吸一样，不用使劲。',
    mode: 'count',
    suggest: 5,
    timeHint: '大约 5 次，按你的节奏',
    safetyHint: '动作轻轻做就好。如果身体哪里不舒服，可以随时停下动作、不用勉强；这段时间会自己走完。',
    noCheckNote: '不用证明给我看。之后你告诉我感觉就好。',
    optionalBadge: '可选的小动作',
    affirm: {
      done: '你握了拳，又慢慢松开。这几个一握一松，是你亲手完成的。',
      partial: '哪怕只握了一次、只握了一半力气，你也动了手。这一点动作算数。',
      not_done: '没做也没关系。你听完了这个邀请，这也是一种回应。',
      unclear: '说不清也没关系。握没握拳不重要，这段时间你在这里，就够了。',
    },
  },
  {
    id: 'ma_02_walk',
    code: 'MA-02',
    title: '起身走几步',
    howto:
      '慢慢站起来，在室内走三五步，再慢慢坐下；如果不想起身，坐着把双脚轮流抬起放下也可以。',
    mode: 'timer',
    suggest: 20,
    timeHint: '大约 20 秒（约 3–5 步）',
    safetyHint: '动作轻轻做就好。如果身体哪里不舒服，可以随时停下动作、不用勉强；这段时间会自己走完。',
    noCheckNote: '不用证明给我看。之后你告诉我感觉就好。',
    optionalBadge: '可选的小动作',
    affirm: {
      done: '你站了起来，走了几步。这一小段路，是你自己走出来的。',
      partial: '你动了，也许只是挪了挪脚、坐直了一点。这一下移动，也是你给自己的。',
      not_done: '没起来也没关系。今天可以不走，坐着或躺着也可以。',
      unclear: '不记得有没有走动也没关系，不用去确认。我们继续按你的节奏来。',
    },
  },
]

/** 旧手写 slug → 18b 官方 slug（兼容本地已存的 pendingMicroAsk.actionId） */
const LEGACY_SLUG_ALIASES: Record<string, string> = {
  ma_03_wrist: 'ma_03_wrist_ankle',
  ma_04_shoulder: 'ma_04_shoulder_up_down',
  ma_05_arm_breath: 'ma_05_raise_hands_breath',
  ma_06_window: 'ma_06_look_outside',
  ma_07_sip: 'ma_07_sip_water',
  ma_08_toes: 'ma_08_toe_grip',
  ma_09_stretch: 'ma_09_gentle_stretch',
  ma_10_breath_count: 'ma_10_count_breaths',
}

export function getMicroAction(id: string): MicroActionDef | undefined {
  const key = LEGACY_SLUG_ALIASES[id] || id
  return ALL_MICRO_ACTIONS.find((a) => a.id === key || a.code === key)
}

/** 18 扩展：MA-11～MA-22（编号以 18 为准） */
export const MICRO_ACTIONS_18: MicroActionDef[] = (raw18 as MicroActionJson18[]).map(fromJson18)

/** 18b 工程 JSON：MA-03～MA-10（官方 slug，如 ma_03_wrist_ankle） */
export const MICRO_ACTIONS_03_10: MicroActionDef[] = (raw0310 as MicroActionJson18[]).map(fromJson18)

/** 全部动作：MA-01～MA-02（硬编码）+ MA-03～MA-10（18b）+ MA-11～MA-22（18） */
export const ALL_MICRO_ACTIONS: MicroActionDef[] = [
  ...MICRO_ACTIONS,
  ...MICRO_ACTIONS_03_10,
  ...MICRO_ACTIONS_18,
]

// 23（微动作助手 12-08）：按 MA 编号并入 inviteCold / progressCompanion
for (const a of ALL_MICRO_ACTIONS) {
  const x = (raw23 as any).actions?.[a.code]
  if (!x) continue
  a.inviteCold = x.invite_cold
  a.progressCompanion = x.progress_companion
}

/** 本会话取 1 个：按会话序号在全部动作里轮换，不做个性化推断 */
export function pickMicroActionForSession(sessionIndex: number): MicroActionDef {
  const i = Math.max(0, (sessionIndex - 1) % ALL_MICRO_ACTIONS.length)
  return ALL_MICRO_ACTIONS[i]
}

export const MICRO_COPY = {
  /** 12-08（裁定）：弹层〔先跳过〕后聊天里的一行浅色小字记录 */
  inviteSkippedLine: '你先跳过了这个小动作的邀请，这完全可以。我们接着聊。',

  // 23：替换旧句「你随时可以停」
  enterRunning: (raw23 as any).shared.enterRunning as string,
  /** 预览态小字：动作未开始，可跳过 */
  previewHint: '准备好了就点〔开始〕；现在不想做，点〔跳过〕也可以。',
  startedNote: '这段时间会自己走完，你按自己的节奏待着就好。',
  /** 23 §4 安全出口「身体不舒服」：立即停止、不评判、不追问、显示热线；不进询问 */
  safetyExit: {
    label: '身体不舒服',
    reply: ((raw23 as any).shared.safetyExit.reply as string) + '\n如果身体还是不舒服，可以拨打心理援助热线 12356；紧急危险请拨 110 或 120。',
  },
  runningHints: [
    '慢慢来，不用着急。',
    '按你舒服的节奏就好。',
    '轻一点也可以。',
    '我就在这里，你不用顾着我。',
  ],
  timeUp: [
    '这段时间到了。不急着说结果，你想说的时候再说。',
    '留出的这点时间过去了。谢谢你给了这个动作一点空间。',
    '时间到了。做了多少都可以，我们来听听你怎么说。',
  ],
  askHow: '刚才这一下，你做得怎样？',
  notDoing: '好，那我们不做了。这完全可以，谢谢你告诉我。',
  noSay: '好，那我们不说这个，接着聊也可以。',
} as const

/** 23 shared.invite_bridge：通用承接句（4 句轮换） */
export function pickInviteBridge(): string {
  const arr = ((raw23 as any).shared?.invite_bridge || []).map((x: any) => x.text).filter(Boolean)
  if (!arr.length) return ''
  return arr[Math.floor(Math.random() * arr.length)]
}

/** 12-08（裁定）：弹层〔先跳过〕后聊天里的一行浅色小字记录 */
export function pickRunningHint(): string {
  const arr = MICRO_COPY.runningHints
  return arr[Math.floor(Math.random() * arr.length)]
}

export function pickTimeUp(): string {
  const arr = MICRO_COPY.timeUp
  return arr[Math.floor(Math.random() * arr.length)]
}

/** 无前文主动邀请（23）：取该动作的 invite_cold；没有则退回通用句 */
export function pickInviteCold(a: MicroActionDef): string {
  const arr = a.inviteCold
  if (arr && arr.length) return arr[Math.floor(Math.random() * arr.length)]
  return `如果你愿意，我们可以在这里停一下，做一个很小的动作：「${a.title}」。不想做也完全可以。`
}

/** 当前进度（timer 已过秒 / count 已点次数）已到达的最后一个陪伴点 */
export function companionPointFor(a: MicroActionDef, value: number): ProgressCompanion | null {
  const list = a.progressCompanion || []
  let hit: ProgressCompanion | null = null
  for (const p of list) {
    const at = a.mode === 'timer' ? p.atElapsedSec : p.atCount
    if (at != null && value >= at) hit = p
  }
  return hit
}

