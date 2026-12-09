/** mock 后端占位 —— 不调用真实模型 */
export async function mockReply(_userText: string): Promise<{ text: string }> {
  return {
    text: '（mock）首版使用本地脚本，未连接远端模型。',
  }
}
