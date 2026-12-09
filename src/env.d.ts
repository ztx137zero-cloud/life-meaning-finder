/// <reference types="vite/client" />

declare module '*.vue' {
  import { DefineComponent } from 'vue'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/ban-types
  const component: DefineComponent<{}, {}, any>
  export default component
}

interface ImportMetaEnv {
  /** AI 代理端点；默认 /lms/api/chat；空字符串 = 不接 AI */
  readonly VITE_LMS_API?: string
  readonly VITE_LMS_TIMEOUT_MS?: string
}
declare module '*.json' {
  const value: any
  export default value
}
