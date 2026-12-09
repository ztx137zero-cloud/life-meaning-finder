/**
 * 把用户回答归到反馈分支（规则，非模型）
 */
export type FeedbackType =
  | 'done'
  | 'partial'
  | 'not_done'
  | 'unclear'
  | 'skip'
  | 'refuse'
  | 'later'
  | 'talk'
  | 'quiet'
  | 'continue'
  | 'affirm_reject'
  | 'fatigue'
  | 'free_text'

const DONE = ['做好了', '做完了', '做了', '喝了一口', '试了一下', '完成了', '已经做了']
const PARTIAL = ['没做好', '做了一点', '只做了一点', '一半', '没做完', '做了一半', '倒了水']
const NOT_DONE = ['没做', '不想动', '今天不想做', '没有做', '没做成']
const UNCLEAR = ['说不清', '记不得', '不知道', '好像什么都没做', '什么都没做']
const SKIP = ['跳过', '先跳过', '不想试']
const LATER = ['待会儿', '待会儿再说', '稍后']
const REFUSE = ['不想聊', '安静', '安静待一会儿', '先停在这里']
const TALK = ['随便说两句', '聊聊', '说两句', '开始聊聊', '愿意聊']
const AFFIRM_REJECT = ['别夸我', '不用夸', '不用夸我', '别说这些', '肉麻', '别夸']
const FATIGUE = ['好累', '太累', '累了', '没力气', '别烦我', '烦死了', '算了']

export function classifyFeedback(text: string, hint?: string): FeedbackType {
  if (hint) {
    const map: Record<string, FeedbackType> = {
      done: 'done',
      partial: 'partial',
      not_done: 'not_done',
      unclear: 'unclear',
      skip: 'skip',
      later: 'later',
      refuse: 'refuse',
      quiet: 'quiet',
      talk: 'talk',
      continue: 'continue',
      affirm_reject: 'affirm_reject',
      fatigue: 'fatigue',
    }
    if (map[hint]) return map[hint]
  }
  const t = (text || '').trim()
  if (!t) return 'unclear'
  if (AFFIRM_REJECT.some((k) => t.includes(k))) return 'affirm_reject'
  if (FATIGUE.some((k) => t.includes(k))) return 'fatigue'
  if (SKIP.some((k) => t.includes(k))) return 'skip'
  if (LATER.some((k) => t.includes(k))) return 'later'
  if (REFUSE.some((k) => t.includes(k))) return 'refuse'
  if (TALK.some((k) => t.includes(k))) return 'talk'
  if (PARTIAL.some((k) => t.includes(k))) return 'partial'
  if (NOT_DONE.some((k) => t.includes(k))) return 'not_done'
  if (UNCLEAR.some((k) => t.includes(k))) return 'unclear'
  if (DONE.some((k) => t.includes(k))) return 'done'
  if (t === '嗯' || t === '哦' || t === '不' || t === '随便') return 'unclear'
  return 'free_text'
}

export function isFatigueOrResistance(text: string, hint?: string): boolean {
  const f = classifyFeedback(text, hint)
  return f === 'fatigue' || f === 'refuse' || f === 'quiet'
}
