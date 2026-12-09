/**
 * 19 心理知识短气泡库（K-01～K-14）
 * 正文取自 19 §2.2 原句；不自创。
 */

export type KnowledgeStage = 'icebreak' | 'after_notice' | 'revisit' | 'after_micro'

export interface KnowledgeItem {
  id: string
  code: string
  title: string
  body: string
  stages: KnowledgeStage[]
}

/** 适用阶段文案 → 工程枚举（破冰 / 共察后 / 回访 / 微动作后） */
export const KNOWLEDGE_ITEMS: KnowledgeItem[] = [
  {
    id: 'K-01',
    code: 'K-01',
    title: '身体也会跟着心情说话',
    body: '有时候心情还没说出口，身体已经先有了反应，比如胸口紧一点、呼吸浅一点。留意一下这些小变化，就是在听自己说话。',
    stages: ['icebreak', 'after_notice'],
  },
  {
    id: 'K-02',
    code: 'K-02',
    title: '肩膀、下巴、手，常常最诚实',
    body: '很多人紧张的时候，肩膀会不自觉地耸起来，下巴会咬紧，手会攥着。如果你愿意，可以花一两秒感觉一下：现在它们是紧的，还是松的？',
    stages: ['after_notice', 'after_micro'],
  },
  {
    id: 'K-03',
    code: 'K-03',
    title: '留意，不等于评判',
    body: '觉察自己，只是看看现在的自己是什么样，不用马上评价它好不好、对不对。就像看天气一样：今天是阴天，就是阴天。',
    stages: ['icebreak', 'after_notice'],
  },
  {
    id: 'K-04',
    code: 'K-04',
    title: '慢一点看，常常看得更清楚',
    body: '我们常常太快就给自己下结论了：『我今天什么都没做』。慢一点想想，也许会发现一些很小、但确实发生过的事。',
    stages: ['revisit', 'after_notice'],
  },
  {
    id: 'K-05',
    code: 'K-05',
    title: '先别急着给感受贴好坏',
    body: '累、烦、难过，这些感受出现了，不代表你做错了什么。它们只是此刻在这里，可以被看见，不需要被赶走。',
    stages: ['after_notice', 'revisit'],
  },
  {
    id: 'K-06',
    code: 'K-06',
    title: '一个小动作，说明不了全部',
    body: '摸一下鼻子、抱一下手臂，可能只是冷、痒，或者坐久了不舒服。一个动作没法单独说明一个人在想什么，对自己也一样。',
    stages: ['after_notice', 'revisit'],
  },
  {
    id: 'K-07',
    code: 'K-07',
    title: '同一个反应，原因可能很多',
    body: '心跳快一点，可能是刚走了几步路，可能是喝了咖啡，也可能是有点紧张。所以别急着用一个身体反应，给自己定一个情绪的名字。',
    stages: ['revisit', 'after_micro'],
  },
  {
    id: 'K-08',
    code: 'K-08',
    title: '情境不一样，感受也会不一样',
    body: '同样是没回消息，在忙的时候和在难过的时候，背后的原因可能完全不同。看一件小事，也看看它发生在什么样的时候，会更贴近真实的自己。',
    stages: ['after_notice', 'revisit'],
  },
  {
    id: 'K-09',
    code: 'K-09',
    title: '动一动身体，有时能让注意力落回来',
    body: '有些人觉得，轻轻动一动手指、肩膀，或者感觉一下脚踩在地上，注意力会从一堆想法里回到当下一点。不适合也没关系，每个人都不一样。',
    stages: ['after_micro'],
  },
  {
    id: 'K-10',
    code: 'K-10',
    title: '给感受起个自己的名字',
    body: '不用找一个准确的词。『闷闷的』『空空的』『有点乱』都可以。用自己的词说出来，就已经是在留意自己了。',
    stages: ['after_notice'],
  },
  {
    id: 'K-11',
    code: 'K-11',
    title: '不用马上有答案',
    body: '说不清也没关系。有些感受要过一会儿才慢慢清楚，有些一直说不清，都是正常的。这里不需要正确答案。',
    stages: ['icebreak', 'revisit'],
  },
  {
    id: 'K-12',
    code: 'K-12',
    title: '没做也不是「退步」',
    body: '今天没做、只做了一点、改了主意，都不代表你变差了。节奏本来就会有快有慢，能诚实地说出来，也是在照顾自己。',
    stages: ['after_micro', 'revisit'],
  },
  {
    id: 'K-13',
    code: 'K-13',
    title: '留意身体，不用刻意改变它',
    body: '注意到呼吸有点快、肩膀有点紧，不一定要马上让它慢下来、松下来。只是知道『哦，它现在是这样』，也已经够了。',
    stages: ['after_micro'],
  },
  {
    id: 'K-14',
    code: 'K-14',
    title: '别人的表情，不总等于他的心里',
    body: '看到别人皱一下眉，我们常常会猜他是不是不高兴，其实他可能只是在想事情，或者觉得光线刺眼。拿不准的时候，可以先不急着下结论——对别人如此，对自己也一样。',
    stages: ['after_notice'],
  },
]

export function getKnowledge(id: string): KnowledgeItem | undefined {
  return KNOWLEDGE_ITEMS.find((k) => k.id === id || k.code === id)
}

/**
 * 按适用阶段过滤；优先未出现在 recentIds 里的；全部出现过则重新轮换。
 * 不做个性化推荐。
 */
export function pickKnowledge(
  stage: KnowledgeStage,
  recentIds: string[]
): KnowledgeItem | null {
  const pool = KNOWLEDGE_ITEMS.filter((k) => k.stages.includes(stage))
  if (!pool.length) return null
  const unseen = pool.filter((k) => !recentIds.includes(k.id))
  const list = unseen.length ? unseen : pool
  return list[Math.floor(Math.random() * list.length)] || null
}
