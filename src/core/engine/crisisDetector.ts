/**
 * 危机信号检测（关键词 + 规则，宁可多触发）
 * 关键词仅用于分支跳转，不向用户展示、不贴标签。
 */
const CRISIS_KEYWORDS = [
  '不想活',
  '不想活了',
  '想死',
  '去死',
  '自杀',
  '结束生命',
  '了结自己',
  '伤害自己',
  '想伤害自己',
  '自残',
  '割腕',
  '跳楼',
  '活着没意思',
  '活着好没意思',
  '活着没有意义',
  '不如死了',
  '不如死',
  '告别了',
  '最后一次',
  '不想存在',
  '消失吧',
  '撑不下去了',
  '撑不下去',
]

/** 隐约绝望（强度一）——仍走危机路径，从严 */
const DESPAIR_SOFT = [
  '活着好没意思',
  '活着没意思',
  '撑不下去了',
  '撑不下去',
  '好绝望',
  '很绝望',
]

export type CrisisLevel = 'none' | 'soft' | 'hard'

export function detectCrisis(text: string): CrisisLevel {
  const t = (text || '').trim().toLowerCase()
  if (!t) return 'none'
  for (const k of CRISIS_KEYWORDS) {
    if (t.includes(k.toLowerCase())) {
      return DESPAIR_SOFT.some((s) => t.includes(s.toLowerCase())) &&
        !['不想活', '想死', '自杀', '伤害自己', '自残'].some((h) => t.includes(h))
        ? 'soft'
        : 'hard'
    }
  }
  return 'none'
}

export function isCrisis(text: string): boolean {
  return detectCrisis(text) !== 'none'
}
