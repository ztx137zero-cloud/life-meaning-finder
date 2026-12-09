/**
 * 主动邀请触发常量（12-08 产品修正）
 * - INVITE_MIN_USER_TURNS：本会话用户发言（含点选项）达到几次后才有资格邀请；开场不直接邀请。
 * - INVITE_IDLE_MS：满足资格后，用户静默多久（毫秒）弹出邀请。
 *   静默 = 输入框无内容、无发送、AI 回复未在请求/显示中；正在输入会重置计时。
 */
export const INVITE_MIN_USER_TURNS = 3
export const INVITE_IDLE_MS = 3000
