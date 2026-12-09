/**
 * 12-08（裁定）：邀请语只显示在底部邀请弹层里，聊天记录里不再插入同一句邀请语气泡。
 * 这里保存「弹层文字」——脚本 invite_cold，AI（invite 节点）可事后替换，弹层响应式读取。
 */
import { reactive } from 'vue'

export const inviteSheet = reactive<{ text: string; ai: boolean }>({ text: '', ai: false })

export function setInviteSheetText(text: string, ai = false) {
  inviteSheet.text = text
  inviteSheet.ai = ai
}
