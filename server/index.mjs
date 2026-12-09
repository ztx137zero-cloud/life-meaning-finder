#!/usr/bin/env node
/**
 * 人生意义寻找器 · AI 代理服务（零依赖，Node 18+，内置 http + fetch）
 *
 *   POST /lms/api/chat    生成某个对话节点的「回应文本」（≤80 字）
 *   GET  /lms/api/health  健康检查
 *
 * 隐私：不落盘对话、不打印对话内容（日志只记 方法/路径/状态码/耗时/原因码）。
 * 不传身份信息：请求体只允许 阶段 / 节点 / 脚本原句 / 最近对话 / 已共察小事。
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = path.dirname(fileURLToPath(import.meta.url))

// ---------- .env（可选，不覆盖已有环境变量） ----------
function loadDotEnv(file) {
  try {
    const txt = fs.readFileSync(file, 'utf8')
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
      if (!m || line.trim().startsWith('#')) continue
      let v = m[2]
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      if (process.env[m[1]] === undefined) process.env[m[1]] = v
    }
  } catch { /* 无 .env 即可 */ }
}
loadDotEnv(path.join(DIR, '.env'))

// ---------- 配置 ----------
/** key：DEEPSEEK_API_KEY 环境变量 → DEEPSEEK_API_KEY_FILE 指定文件 → server/.env（启动时加载）。不打印内容 */
function readKey() {
  const direct = (env.DEEPSEEK_API_KEY || '').trim()
  if (direct) return direct
  for (const f of [env.DEEPSEEK_API_KEY_FILE]) {
    if (!f) continue
    try {
      const k = fs.readFileSync(f, 'utf8').trim()
      if (k) return k
    } catch { /* 下一个 */ }
  }
  return ''
}

const env = process.env
const CFG = {
  port: Number(env.PORT) || 8787,
  host: env.HOST || '0.0.0.0',
  key: readKey(),
  model: env.LMS_MODEL || 'deepseek-chat',
  baseUrl: (env.LMS_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
  allowOrigin: env.LMS_ALLOW_ORIGIN || '', // 空 = 不发 CORS 头（同源 / 反代场景）；'*' 或具体来源（可逗号分隔）
  mock: env.LMS_MOCK === '1',
  mockDelayMs: Number(env.LMS_MOCK_DELAY_MS) || 0,
  mockText: env.LMS_MOCK_TEXT || '',
  upstreamTimeoutMs: Number(env.LMS_UPSTREAM_TIMEOUT_MS) || 7000, // 小于前端 8s
  maxBody: Number(env.LMS_MAX_BODY) || 16 * 1024,
  ratePerMin: Number(env.LMS_RATE_PER_MIN) || 30,
  trustProxy: env.LMS_TRUST_PROXY === '1',
  maxChars: 80,
  prefix: '/lms/api',
}

// ---------- 词表 / 节点提示 / 系统提示词 ----------
function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')) } catch { return fallback }
}
const WORDS = readJson('safety-words.json', { crisis: [], forbidden: [], forbiddenPatterns: [], allowedNumbers: [] })
const NODES = readJson('nodes.json', {})
const FORBID_RES = (WORDS.forbiddenPatterns || []).map((p) => new RegExp(p, 'i'))
const ALLOWED_NUM = new Set(WORDS.allowedNumbers || [])

const DEFAULT_PROMPT =
  '你是 AI 陪伴对话角色，不是真人、医生或咨询师。用温和口语化的简体中文回应用户，不诊断、不承诺疗效、不提新任务，不超过 80 字，纯文本。'
let promptCache = { mtime: 0, text: DEFAULT_PROMPT, loaded: false }
function getPrompt() {
  const file = path.join(DIR, 'prompt.md')
  try {
    const st = fs.statSync(file)
    if (st.mtimeMs !== promptCache.mtime) {
      let t = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim()
      promptCache = { mtime: st.mtimeMs, text: t || DEFAULT_PROMPT, loaded: !!t }
    }
  } catch {
    promptCache = { mtime: 0, text: DEFAULT_PROMPT, loaded: false }
  }
  return promptCache.text
}
getPrompt()

// ---------- 安全检测 ----------
function hitCrisis(text) {
  const t = String(text || '').toLowerCase()
  return (WORDS.crisis || []).some((k) => t.includes(String(k).toLowerCase()))
}
function hitForbidden(text) {
  let t = String(text || '')
  for (const a of WORDS.allowPhrases || []) t = t.split(a).join('')
  if ((WORDS.forbidden || []).some((k) => t.includes(k))) return true
  for (const re of FORBID_RES) {
    if (re.source === '\\d{5,}') {
      const nums = t.match(/\d{5,}/g) || []
      if (nums.some((n) => !ALLOWED_NUM.has(n))) return true
    } else if (re.test(t)) return true
  }
  return false
}

// ---------- 文本清洗 / 脱敏 / 截断 ----------
function cleanOutput(s) {
  let t = String(s || '')
  t = t.replace(/```[\s\S]*?```/g, '').replace(/[*_#>`~]/g, '')
  t = t.replace(/\s*\n+\s*/g, '').replace(/\s{2,}/g, ' ').trim()
  t = t.replace(/^["“”'「]+|["“”'」]+$/g, '').trim()
  // 去 emoji
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim()
  return t
}
function countChars(t) {
  return Array.from(String(t).replace(/\s+/g, '')).length
}
/** 80 字口径（22 §3.5 / ：含标点，不计空白）：按字符计，优先在句末标点处截断 */
function truncate80(t, max = CFG.maxChars) {
  if (countChars(t) <= max) return t
  const chars = Array.from(t)
  // 找到累计非空白字符达到 max 的下标
  let seen = 0
  let limit = chars.length
  for (let i = 0; i < chars.length; i++) {
    if (!/\s/.test(chars[i])) seen++
    if (seen > max) { limit = i; break }
  }
  const cut = chars.slice(0, limit)
  const minKeep = 10
  let end = -1
  for (let i = cut.length - 1; i >= 0; i--) {
    if ('。？！?!'.includes(cut[i])) { end = i; break }
  }
  if (end >= 0 && countChars(cut.slice(0, end + 1).join('')) >= minKeep) return cut.slice(0, end + 1).join('')
  let comma = -1
  for (let i = cut.length - 1; i >= 0; i--) {
    if ('，；,;'.includes(cut[i])) { comma = i; break }
  }
  if (comma >= 0 && countChars(cut.slice(0, comma).join('')) >= minKeep) return cut.slice(0, comma).join('') + '。'
  return '' // 不可用 → 脚本
}

function redact(s) {
  return String(s || '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '［已隐去］')
    .replace(/https?:\/\/\S+/g, '［已隐去］')
    .replace(/\d{5,}/g, '［已隐去］')
}

// ---------- 请求体校验 ----------
const STAGE_NAME = { 1: 'P1 破冰（先建立信任）', 2: 'P2 共察小事', 3: 'P3 微动作之后 / 邀请阶段', 4: 'P4 肯定与回顾' }
function str(v, max) { return typeof v === 'string' ? v.slice(0, max) : '' }
function validate(b) {
  if (!b || typeof b !== 'object') return null
  const node = str(b.node, 32).replace(/[^\w-]/g, '')
  const intent = str(b.intent, 500).trim()
  if (!node || !intent) return null
  const stage = [1, 2, 3, 4].includes(Number(b.stage)) ? Number(b.stage) : 2
  const history = (Array.isArray(b.history) ? b.history : [])
    .slice(-12)
    .map((m) => ({ role: m && m.role === 'user' ? 'user' : 'assistant', text: str(m && m.text, 300).trim() }))
    .filter((m) => m.text)
  const observed = (Array.isArray(b.observed) ? b.observed : []).slice(-8).map((x) => str(x, 40).trim()).filter(Boolean)
  const history8 = history.slice(-8) // 最近约 4 轮
  const bool = (v, d) => (typeof v === 'boolean' ? v : d)
  return {
    node, intent, stage, phase: str(b.phase, 32), history: history8, observed: observed.slice(-3).reverse(),
    allowFollowUp: b.allowFollowUp === true,
    knowledgeEnabled: bool(b.knowledgeEnabled, true),
    fatigue: bool(b.fatigue, false),
    firstSession: bool(b.firstSession, false),
    inviteAllowed: bool(b.inviteAllowed, false),
    crisisDay: bool(b.crisisDay, false),
  }
}

const STAGE_22 = { 1: '破冰信任', 2: '共察小行为', 3: '邀请小行动', 4: '现实自我建立' }
const FEEDBACK_OF_NODE = {
  p4_done: '完成', p4_partial: '半完成', p4_not_done: '没做', p4_unclear: '说不清', p4_no_say: '无', skip_close: '跳过',
}
/** 12-08：节点输出尾句。默认「不要提出新任务或行动邀请」；邀请配文 / 陪伴语 / 完成询问各自覆盖 */
const DEFAULT_TAIL = '请直接输出本轮「陪伴」的回应文本（不超过 80 字，含标点，不计空白）。不要提出新任务或行动邀请。'
const NODE_TAIL = {
  invite: '请直接输出本轮「邀请卡配文」（不超过 80 字，含标点，不计空白）。必须保留脚本原句里的动作本身（怎么做）和大约时长的意思，不要换成别的动作；只轻轻说明可以试、也完全可以不做、节奏由用户定；不描述按钮，不说“要不要试试”，不催促，不倒计时。',
  run_companion: '请直接输出一句「动作进行中的陪伴语」（不超过 40 字，含标点）。只陪着、不评价做得好不好、不说“快完成了”“加油”，不提停止或结束，不新增任务。',
  time_up_ask: '请直接输出本轮「时间到了的询问」（不超过 80 字，含标点，不计空白）。必须以一个问句收尾，问刚才这一下怎样（对应按钮：做好了 / 说不清 / 不想说），说明怎样答都可以；不判断用户做没做，不提新任务。',
}

/** 把 22 提示词里的 {变量} 填入；未知变量 → 「无」（保守） */
function fillPrompt(p) {
  const lastBot = [...p.history].reverse().find((m) => m.role === 'assistant')
  const vars = {
    stage: STAGE_22[p.stage] || '破冰信任',
    recent_user_facts: p.observed.length ? p.observed.map((x) => `「${redact(x)}」`).join('、') : '无',
    last_bot_reply: lastBot ? redact(lastBot.text) : '无',
    feedback_state: FEEDBACK_OF_NODE[p.node] || '无',
    knowledge_enabled: 'false', // 知识气泡由本地规则单独负责；AI 不带小知识
    knowledge_hint: '无',
    fatigue_flag: String(!!p.fatigue),
    is_first_session: String(!!p.firstSession),
    invite_allowed: String(!!p.inviteAllowed),
    crisis_day: String(!!p.crisisDay),
  }
  return getPrompt().replace(/\{([a-zA-Z_]+)\}/g, (_m, k) => (k in vars ? vars[k] : '无'))
}

function buildMessages(p) {
  const hint = NODES[p.node] || ''
  const lines = []
  lines.push(`【当前阶段】${STAGE_NAME[p.stage] || ''}${p.phase ? `（${p.phase}）` : ''}`)
  if (hint) lines.push(`【本轮任务】${hint}`)
  lines.push(`【脚本原句（意图参考，请保留其意思，但换一种自然的说法）】\n${redact(p.intent)}`)
  if (p.observed.length) lines.push(`【已一起看见的小事】${p.observed.map(redact).join('；')}`)
  if (p.history.length) {
    lines.push('【最近对话】\n' + p.history.map((m) => `${m.role === 'user' ? '用户' : '陪伴'}：${redact(m.text)}`).join('\n'))
  }
  lines.push(NODE_TAIL[p.node] || DEFAULT_TAIL)
  return [
    { role: 'system', content: fillPrompt(p) },
    { role: 'user', content: lines.join('\n\n') },
  ]
}

// ---------- 上游 / mock ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function mockReply(p) {
  const heads = ['嗯，我听到了。', '谢谢你愿意说。', '我在这儿。', '这样说出来，挺不容易的。']
  const base = Array.from(p.intent.replace(/\s+/g, '')).slice(0, 36).join('')
  return `［mock］${heads[Math.floor(Math.random() * heads.length)]}${base}……`
}

async function callUpstream(p) {
  const url = CFG.baseUrl.endsWith('/chat/completions') ? CFG.baseUrl : `${CFG.baseUrl}/chat/completions`
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), CFG.upstreamTimeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ac.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CFG.key}` },
      body: JSON.stringify({
        model: CFG.model,
        messages: buildMessages(p),
        temperature: 0.8,
        top_p: 0.9,
        frequency_penalty: 0.3,
        max_tokens: 220,
        stream: false,
      }),
    })
    if (!res.ok) { const e = new Error('upstream_status'); e.status = res.status; throw e }
    const data = await res.json()
    return String(data?.choices?.[0]?.message?.content || '')
  } finally {
    clearTimeout(timer)
  }
}

// ---------- 限流 ----------
const hits = new Map() // ip -> number[]
function limited(ip) {
  const now = Date.now()
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000)
  arr.push(now)
  hits.set(ip, arr)
  return arr.length > CFG.ratePerMin
}
setInterval(() => {
  const now = Date.now()
  for (const [ip, arr] of hits) if (!arr.some((t) => now - t < 60000)) hits.delete(ip)
  if (hits.size > 5000) hits.clear()
}, 60000).unref()

function clientIp(req) {
  if (CFG.trustProxy) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean)
    if (xff.length) return xff[xff.length - 1]
    if (req.headers['x-real-ip']) return String(req.headers['x-real-ip'])
  }
  return req.socket.remoteAddress || 'unknown'
}

// ---------- HTTP ----------
function corsHeaders(req) {
  const o = CFG.allowOrigin
  if (!o) return {}
  const origin = req.headers.origin
  const list = o.split(',').map((s) => s.trim()).filter(Boolean)
  let allow = ''
  if (list.includes('*')) allow = '*'
  else if (origin && list.includes(origin)) allow = origin
  if (!allow) return {}
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}
function send(req, res, status, obj, reason) {
  const body = obj === null ? '' : JSON.stringify(obj)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...corsHeaders(req),
  })
  res.end(body)
  res._reason = reason || (obj && (obj.reason || (obj.ok ? 'ok' : ''))) || ''
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    let over = false
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (over) return
      if (size > CFG.maxBody) { over = true; reject(Object.assign(new Error('too_large'), { code: 413 })); return }
      chunks.push(c)
    })
    req.on('end', () => { if (!over) resolve(Buffer.concat(chunks).toString('utf8')) })
    req.on('error', reject)
  })
}

function route(url) {
  let p = url.split('?')[0].replace(/\/+$/, '')
  if (p.startsWith(CFG.prefix)) p = p.slice(CFG.prefix.length)
  else if (p.startsWith('/api')) p = p.slice(4)
  return p || '/'
}

async function handleChat(req, res) {
  let raw
  try { raw = await readBody(req) } catch (e) {
    if (e.code === 413) {
      res.setHeader('Connection', 'close')
      return send(req, res, 413, { ok: false, fallback: true, reason: 'too_large' })
    }
    return send(req, res, 400, { ok: false, fallback: true, reason: 'bad_body' })
  }
  let body
  try { body = JSON.parse(raw) } catch { return send(req, res, 400, { ok: false, fallback: true, reason: 'bad_json' }) }
  const p = validate(body)
  if (!p) return send(req, res, 400, { ok: false, fallback: true, reason: 'bad_request' })

  if (!CFG.mock && !CFG.key) return send(req, res, 200, { ok: false, fallback: true, reason: 'no_key' })

  // 纵深防御：用户侧文字再查一遍危机词，命中不外发
  if (p.crisisDay || hitCrisis(p.intent) || p.history.some((m) => hitCrisis(m.text)) || p.observed.some(hitCrisis)) {
    return send(req, res, 200, { ok: false, fallback: true, reason: 'crisis' })
  }

  let text
  try {
    if (CFG.mock) {
      if (CFG.mockDelayMs) {
        await sleep(Math.min(CFG.mockDelayMs, CFG.upstreamTimeoutMs))
        if (CFG.mockDelayMs >= CFG.upstreamTimeoutMs) { const e = new Error('t'); e.name = 'AbortError'; throw e }
      }
      text = CFG.mockText || mockReply(p)
    } else {
      text = await callUpstream(p)
    }
  } catch (e) {
    const reason = e && e.name === 'AbortError' ? 'timeout' : e && e.status ? `upstream_${e.status}` : 'upstream_error'
    return send(req, res, 200, { ok: false, fallback: true, reason })
  }

  text = cleanOutput(text)
  if (!text) return send(req, res, 200, { ok: false, fallback: true, reason: 'empty' })
  if (hitCrisis(text) || hitForbidden(text)) return send(req, res, 200, { ok: false, fallback: true, reason: 'unsafe' })
  text = truncate80(text)
  if (!text) return send(req, res, 200, { ok: false, fallback: true, reason: 'too_long' })
  if (hitCrisis(text) || hitForbidden(text)) return send(req, res, 200, { ok: false, fallback: true, reason: 'unsafe' })
  return send(req, res, 200, { ok: true, text, source: CFG.mock ? 'mock' : 'ai' })
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now()
  res.on('finish', () => {
    // 只记：时间 方法 路径 状态码 耗时 原因码。不记 IP、请求体、回复内容。
    console.log(`${new Date().toISOString()} ${req.method} ${route(req.url || '')} ${res.statusCode} ${Date.now() - t0}ms${res._reason ? ' ' + res._reason : ''}`)
  })
  try {
    const p = route(req.url || '')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req)); res.end(); return
    }
    if (req.method === 'GET' && p === '/health') {
      getPrompt()
      return send(req, res, 200, {
        ok: true,
        ai: CFG.mock || !!CFG.key,
        mock: CFG.mock,
        model: CFG.model,
        promptLoaded: promptCache.loaded,
        maxChars: CFG.maxChars,
      }, 'health')
    }
    if (req.method === 'POST' && p === '/chat') {
      if (limited(clientIp(req))) return send(req, res, 429, { ok: false, fallback: true, reason: 'rate_limited' })
      return await handleChat(req, res)
    }
    return send(req, res, 404, { ok: false, reason: 'not_found' })
  } catch {
    try { send(req, res, 500, { ok: false, fallback: true, reason: 'server_error' }) } catch { /* ignore */ }
  }
})
server.requestTimeout = 15000
server.headersTimeout = 10000

server.listen(CFG.port, CFG.host, () => {
  console.log(
    `[lms-server] listening ${CFG.host}:${CFG.port} prefix=${CFG.prefix} model=${CFG.model} ` +
      `mode=${CFG.mock ? 'MOCK' : CFG.key ? 'AI' : 'NO_KEY(fallback only)'} prompt=${promptCache.loaded ? 'prompt.md' : 'built-in'}`
  )
})
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)))
