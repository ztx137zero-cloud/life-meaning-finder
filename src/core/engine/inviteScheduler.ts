/**
 * 12-08 主动邀请的静默计时调度器（与框架无关，H5 / mp-weixin 通用，只用 setTimeout）。
 *
 * 用法：对话页在「任何可能影响静默的变化」时调用 notify()：
 *   消息数变化 / 输入框内容变化 / 发送 / AI 请求开始或结束 / 阶段变化 / 页面显示。
 * 每次 notify 都会先清掉旧计时；只有「有资格 且 当前静默」时才重新开始 idleMs 计时，
 * 到点后再次确认仍然静默才 fire()。stop() 用于离开页面 / 进危机 / 进入动作 / 卸载。
 *
 * 静默 =（输入框无内容）且（没有 AI 回复在请求或显示中）。
 */
export interface InviteSchedulerOpts {
  idleMs: number
  /** 是否有资格（通常 = engine.proactiveInviteDue） */
  eligible: () => boolean
  /** 输入框是否有内容（正在输入） */
  isTyping: () => boolean
  /** AI 回复是否尚未显示完（enricher 请求中） */
  isAiBusy: () => boolean
  /** 页面是否在前台 */
  isVisible?: () => boolean
  /** 到点触发（返回是否真的弹出了） */
  fire: () => boolean
  setTimer?: (fn: () => void, ms: number) => any
  clearTimer?: (h: any) => void
}

export function createInviteScheduler(o: InviteSchedulerOpts) {
  const set = o.setTimer || ((fn, ms) => setTimeout(fn, ms))
  const clear = o.clearTimer || ((h) => clearTimeout(h))
  let handle: any = null
  let stopped = false

  const quiet = () => !o.isTyping() && !o.isAiBusy() && (o.isVisible ? o.isVisible() : true)

  function cancel() {
    if (handle != null) {
      clear(handle)
      handle = null
    }
  }

  function notify() {
    cancel()
    if (stopped) return
    if (!o.eligible() || !quiet()) return
    handle = set(() => {
      handle = null
      if (stopped) return
      // 到点再确认一次：仍有资格且仍静默才弹
      if (o.eligible() && quiet()) o.fire()
    }, o.idleMs)
  }

  return {
    notify,
    stop() {
      stopped = true
      cancel()
    },
    resume() {
      stopped = false
      notify()
    },
    /** 测试用 */
    pending: () => handle != null,
  }
}
