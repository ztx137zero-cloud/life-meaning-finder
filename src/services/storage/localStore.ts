/** 本地存储封装：优先 localStorage（H5），回退 uni.storage */
const PREFIX = 'lmf:'

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage != null
  } catch {
    return false
  }
}

export function getItem<T>(key: string, fallback: T): T {
  try {
    if (hasLocalStorage()) {
      const raw = localStorage.getItem(PREFIX + key)
      if (raw == null) return fallback
      return JSON.parse(raw) as T
    }
    const raw2 = uni.getStorageSync(PREFIX + key)
    if (raw2 === '' || raw2 == null) return fallback
    return typeof raw2 === 'string' ? (JSON.parse(raw2) as T) : (raw2 as T)
  } catch {
    return fallback
  }
}

export function setItem<T>(key: string, value: T): void {
  try {
    const raw = JSON.stringify(value)
    if (hasLocalStorage()) {
      localStorage.setItem(PREFIX + key, raw)
      return
    }
    uni.setStorageSync(PREFIX + key, raw)
  } catch (e) {
    console.warn('localStore.setItem failed', key, e)
  }
}

export function removeItem(key: string): void {
  try {
    if (hasLocalStorage()) {
      localStorage.removeItem(PREFIX + key)
      return
    }
    uni.removeStorageSync(PREFIX + key)
  } catch (e) {
    console.warn('localStore.removeItem failed', key, e)
  }
}
