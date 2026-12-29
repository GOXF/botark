import { resolveDisplayLocale, type DisplayLocale } from '@shared/displayLocale'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ThemePref = 'system' | 'light' | 'dark'
export type Locale = DisplayLocale

interface PrefsState {
  theme: ThemePref
  locale: Locale
  /** Platforms whose (new) accounts get a pool proxy automatically. */
  proxyAssignPlatforms: string[]
  /** Accounts per pool proxy for auto-assignment; 0 = unlimited. Manual binding ignores it. */
  proxyPerProxyLimit: number
  /** GOXF「谁来答」: the app-wide 总控 and 备用总控 bots for group chats (absent = none). */
  roomCoordinatorId?: string
  roomBackupCoordinatorId?: string
  /** GOXF #78: folder new groups bind automatically (absent = none). Old groups are not touched. */
  defaultProjectDir?: string
  /** Show Bloub animated agent avatars; when false, surfaces fall back to static platform icons. */
  animatedAvatars: boolean
  setDefaultProjectDir: (dir?: string) => void
  setRoomCoordinators: (seats: { coordinatorId?: string; backupId?: string }) => void
  setTheme: (theme: ThemePref) => void
  setLocale: (locale: Locale) => void
  setProxyAssignPlatforms: (platforms: string[]) => void
  setProxyPerProxyLimit: (limit: number) => void
  setAnimatedAvatars: (animatedAvatars: boolean) => void
}

/** Match the first supported system language; keep English as the fallback. */
export function resolveInitialLocale(preferredLanguages: readonly string[]): Locale {
  return resolveDisplayLocale(preferredLanguages)
}

/** Persist an explicit language selection without changing existing preferences. */
export const usePrefsStore = create<PrefsState>()(
  persist(
    (set) => ({
      theme: 'light',
      // GOXF 中文默认（GX-019）：首次启动用中文，不跟系统语言。
      locale: 'zh',
      // The platforms new accounts were auto-assigned for before this was configurable.
      proxyAssignPlatforms: ['meta-muse', 'grok', 'dot', 'hark', 'antigravity', 'cue'],
      proxyPerProxyLimit: 0,
      animatedAvatars: true,
      setTheme: (theme) => set({ theme }),
      setDefaultProjectDir: (dir) => set({ defaultProjectDir: dir?.trim() || undefined }),
      setLocale: (locale) => set({ locale }),
      setProxyAssignPlatforms: (proxyAssignPlatforms) => set({ proxyAssignPlatforms }),
      setProxyPerProxyLimit: (proxyPerProxyLimit) => set({ proxyPerProxyLimit }),
      setAnimatedAvatars: (animatedAvatars) => set({ animatedAvatars }),
      setRoomCoordinators: ({ coordinatorId, backupId }) => set({
        roomCoordinatorId: coordinatorId || undefined,
        roomBackupCoordinatorId: backupId && backupId !== coordinatorId ? backupId : undefined
      })
    }),
    { name: 'bothub-prefs-v1' }
  )
)

function resolve(theme: ThemePref): 'light' | 'dark' {
  if (theme !== 'system') return theme
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Report the hydrated preference and real language changes, not theme changes. */
export function createLocaleSync(send: (locale: Locale) => void): (locale: Locale) => void {
  let last: Locale | undefined
  return (locale) => {
    if (locale === last) return
    last = locale
    send(locale)
  }
}

/** Keep HTML and the native application UI in sync with the same language. */
export function startPrefsSync(): () => void {
  const root = document.documentElement
  const syncLocale = createLocaleSync((locale) => window.electron?.setDisplayLocale?.(locale))
  const apply = () => {
    const { theme, locale } = usePrefsStore.getState()
    root.dataset.theme = resolve(theme)
    root.lang = locale === 'zh' ? 'zh-CN' : locale === 'ja' ? 'ja' : locale === 'es' ? 'es-ES' : locale === 'ko' ? 'ko' : locale === 'ca' ? 'ca' : 'en'
    syncLocale(locale)
  }
  apply()
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  mq?.addEventListener?.('change', apply)
  const unsub = usePrefsStore.subscribe(apply)
  return () => {
    mq?.removeEventListener?.('change', apply)
    unsub()
  }
}
