/**
 * AI 输出的前端二次校验（纯函数，前后端词表共用 server/safety-words.json）。
 * 22 §3.3：危机优先、禁词（含否定用法白名单）、格式、追问过多、长度（80 字含标点，不计空白）。
 */
import { detectCrisis } from '../../core/engine/crisisDetector'
import SAFETY from '../../../server/safety-words.json'

export const MAX_CHARS = 80
const S = SAFETY as any

export function countChars(t: string): number {
  return Array.from(String(t || '').replace(/\s+/g, '')).length
}

export function hasCrisis(text: string): boolean {
  if (detectCrisis(text) !== 'none') return true
  const t = String(text || '').toLowerCase()
  return ((S.crisis || []) as string[]).some((k) => t.includes(k.toLowerCase()))
}

export function hasForbidden(text: string): boolean {
  let t = String(text || '')
  for (const a of (S.allowPhrases || []) as string[]) t = t.split(a).join('')
  if (((S.forbidden || []) as string[]).some((k) => t.includes(k))) return true
  for (const p of (S.forbiddenPatterns || []) as string[]) {
    if (p === '\\d{5,}') {
      const allowed = new Set((S.allowedNumbers || []) as string[])
      if ((t.match(/\d{5,}/g) || []).some((n) => !allowed.has(n))) return true
    } else if (new RegExp(p, 'i').test(t)) return true
  }
  return false
}

/** 清洗：Markdown 符号、emoji、引号包裹、换行 */
export function cleanText(s: string): string {
  let t = String(s || '')
  t = t.replace(/```[\s\S]*?```/g, '').replace(/[*_#>`~]/g, '')
  t = t.replace(/\s*\n+\s*/g, '').replace(/\s{2,}/g, ' ').trim()
  t = t.replace(/^["“”'「]+|["“”'」]+$/g, '').trim()
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim()
  return t
}

/** 追问过多：一条里 ≥2 个问号 → 只保留第 1 个问句 */
export function limitQuestions(t: string): string {
  const marks = [...t.matchAll(/[？?]/g)].map((m) => m.index as number)
  if (marks.length < 2) return t
  return t.slice(0, marks[0] + 1)
}

/** 22 §3.5 截断：优先句末标点，其次逗号/分号改句号；不可用 → '' */
export function truncate80(t: string, max = MAX_CHARS): string {
  if (countChars(t) <= max) return t
  const chars = Array.from(t)
  let seen = 0
  let limit = chars.length
  for (let i = 0; i < chars.length; i++) {
    if (!/\s/.test(chars[i])) seen++
    if (seen > max) { limit = i; break }
  }
  const cut = chars.slice(0, limit)
  const minKeep = 10
  for (let i = cut.length - 1; i >= 0; i--) {
    if ('。？！?!'.includes(cut[i])) {
      const r = cut.slice(0, i + 1).join('')
      return countChars(r) >= minKeep ? r : ''
    }
  }
  for (let i = cut.length - 1; i >= 0; i--) {
    if ('，；,;'.includes(cut[i])) {
      const r = cut.slice(0, i).join('')
      return countChars(r) >= minKeep ? r + '。' : ''
    }
  }
  return ''
}

/** 返回可展示文本；不合规 / 不可用 → null（调用方保留脚本句） */
export function guardAiText(raw: string): string | null {
  let t = cleanText(raw)
  if (!t) return null
  if (hasCrisis(t) || hasForbidden(t)) return null
  t = limitQuestions(t)
  t = truncate80(t)
  if (!t || countChars(t) > MAX_CHARS) return null
  if (hasCrisis(t) || hasForbidden(t)) return null
  return t
}
