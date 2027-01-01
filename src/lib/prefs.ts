export type Theme = 'auto' | 'light' | 'dark'

/* Language and theme belong to the device, not the shop. localStorage is readable before the first paint. */
export function readPref<V extends string>(key: string, allowed: readonly V[], fallback: V): V {
  try {
    const v = localStorage.getItem(`pos.${key}`) as V | null
    return v && allowed.includes(v) ? v : fallback
  } catch { return fallback }
}
export function writePref(key: string, value: string) {
  try { localStorage.setItem(`pos.${key}`, value) } catch { /* private browsing: keep it for this visit only */ }
}

export function applyTheme(theme: Theme) {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const set = () => {
    const now = theme === 'auto' ? (dark.matches ? 'dark' : 'light') : theme
    document.documentElement.dataset.theme = now
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', now === 'dark' ? '#17130e' : '#f5efe3')
  }
  set()
  dark.addEventListener('change', set)
  return () => dark.removeEventListener('change', set)
}
