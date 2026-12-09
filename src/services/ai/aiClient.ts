/**
 * AI 回应文本客户端（仅 H5 生效；条件编译）。
 *
 * - 脚本骨架（阶段 / 门控 / 邀请 / 微动作 / 知识 / 危机）仍由本地规则决定；
 *   这里只为「已选定节点」换一种说法，失败一律返回 null → 调用方保留脚本句。
 * - mp-weixin：H5 分支被条件编译去掉，只剩桩 → 小程序包不含任何网络 AI 调用。
 * - 危机词检测在调用前本地完成；AI 回复在返回后再过一遍前端守卫。
 * - 端点：VITE_LMS_API（默认 /lms/api/chat；写成 ./xx 或 xx 则按页面地址解析；
 *   设为空字符串 = 未配置后端 → 永远走脚本）。
 */
import { guardAiText, hasCrisis } from './outputGuard'

export interface AiRequest {
  node: string
  stage: number
  phase: string
  /** 脚本原句：意图参考 + 兜底 */
  intent: string
  /** 最近 ≤8 条（约 4 轮） */
  history: { role: 'user' | 'assistant'; text: string }[]
  /** 已共察的小事（用户自己说的原词，不含任何身份信息） */
  observed: string[]
  allowFollowUp?: boolean
  knowledgeEnabled?: boolean
  fatigue?: boolean
  firstSession?: boolean
  inviteAllowed?: boolean
  crisisDay?: boolean
}

// #ifdef H5
const TIMEOUT_MS = Number(import.meta.env.VITE_LMS_TIMEOUT_MS) || 8000

function endpoint(): string {
  const v = import.meta.env.VITE_LMS_API
  const raw = v === undefined ? '/lms/api/chat' : String(v).trim()
  if (!raw) return ''
  try {
    if (/^https?:\/\//i.test(raw)) return raw
    if (raw.startsWith('/')) return raw // 站点根路径，配合 nginx / dev proxy
    return new URL(raw, document.baseURI).toString() // ./api/chat 等：按当前页面解析
  } catch {
    return ''
  }
}

// 失败后的短路（避免每个气泡都等 8 秒）
let disabledUntil = 0
function trip(ms: number) {
  disabledUntil = Date.now() + ms
}
// #endif

/** H5 之外恒为 false（编译期决定），保证非 H5 不发起网络请求 */
function h5Platform(): boolean {
  let h5 = false
  // #ifdef H5
  h5 = true
  // #endif
  return h5
}

export function aiBackendConfigured(): boolean {
  if (!h5Platform()) return false
  // #ifdef H5
  return !!endpoint()
  // #endif
  // #ifndef H5
  return false
  // #endif
}

export function aiTemporarilyDown(): boolean {
  // #ifdef H5
  return Date.now() < disabledUntil
  // #endif
  // #ifndef H5
  return true
  // #endif
}

export async function requestAiReply(req: AiRequest): Promise<string | null> {
  // #ifdef H5
  const url = endpoint()
  if (!url || aiTemporarilyDown()) return null
  // 调用前本地再查一次危机词：命中不外发
  const outgoing = [req.intent, ...req.observed, ...req.history.map((m) => m.text)]
  if (req.crisisDay || outgoing.some((t) => hasCrisis(t))) return null

  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = setTimeout(() => ac && ac.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      body: JSON.stringify(req),
      signal: ac ? ac.signal : undefined,
    })
    if (!res.ok) {
      trip(res.status === 429 ? 60_000 : 5 * 60_000)
      return null
    }
    const data = await res.json() // 若是静态站 index.html 兜底，这里会抛错 → catch
    if (!data || data.ok !== true || typeof data.text !== 'string') {
      if (data && data.reason === 'no_key') trip(10 * 60_000)
      return null
    }
    return guardAiText(data.text) // 前端二次守卫；不合规 → null → 脚本句
  } catch {
    trip(60_000) // 超时 / 断网 / 非 JSON：1 分钟内不再尝试
    return null
  } finally {
    clearTimeout(timer)
  }
  // #endif
  // #ifndef H5
  void req
  return null
  // #endif
}
