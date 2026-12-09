/**
 * 22 附录 D-01：共察肯定（用户说出一件小事之后）5 种说法，同组内随机、不重复（排除最近 3 次）。
 * 占位符 {行动} 一律填用户原词。本地轮换，不依赖 AI；H5 / mp-weixin 都生效。
 */
export const D01_AFFIRM: string[] = [
  '你{行动}了。这件事虽然小，是你让它发生的。我看见了。',
  '「{行动}」这件事，已经在今天发生过了，是你做的。',
  '我注意到你说了「{行动}」。小小的一下，里面有你对自己的照顾。',
  '虽然听上去不起眼，「{行动}」确实是你今天留下的一个小印记。',
  '说到「{行动}」，我想把这一刻轻轻记下来：是你让它成了真的。',
]

let recent: number[] = []

export function pickAffirm(action: string): string {
  const a = (action || '').trim()
  let candidates = D01_AFFIRM.map((_, i) => i).filter((i) => !recent.includes(i))
  if (!candidates.length) candidates = D01_AFFIRM.map((_, i) => i)
  const idx = candidates[Math.floor(Math.random() * candidates.length)]
  recent = [...recent, idx].slice(-3)
  return D01_AFFIRM[idx].replace(/\{行动\}/g, a)
}
