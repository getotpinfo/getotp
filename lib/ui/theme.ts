/**
 * Light is the default. Users can pick Light, Dark, or "Match my device".
 * The choice is stored per device. The page always carries a resolved data-theme of light or dark.
 */
export type Theme = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
const KEY = 'getotp-theme';

export function parseTheme(value: string | null | undefined): Theme {
  return value === 'dark' || value === 'system' ? value : 'light';
}
export function resolveTheme(theme: Theme, deviceIsDark: boolean): ResolvedTheme {
  return theme === 'system' ? (deviceIsDark ? 'dark' : 'light') : theme;
}
const deviceIsDark = () => { try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; } };

export function readTheme(): Theme {
  try { return parseTheme(window.localStorage.getItem(KEY)); } catch { return 'light'; }
}
export function applyTheme(theme: Theme) {
  try { window.localStorage.setItem(KEY, theme); } catch { /* storage unavailable */ }
  const root = document.documentElement;
  // Freeze CSS transitions for the instant of the switch so buttons don't animate while the page jumps.
  root.setAttribute('data-theme-switching', '');
  root.setAttribute('data-theme', resolveTheme(theme, deviceIsDark()));
  void root.offsetWidth; // flush styles with transitions off
  window.setTimeout(() => root.removeAttribute('data-theme-switching'), 80);
}
/** Keep the page in step with the device while "Match my device" is selected. Returns an unsubscribe function. */
export function watchDeviceTheme(onChange?: (resolved: ResolvedTheme) => void): () => void {
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (readTheme() !== 'system') return;
      const r = resolveTheme('system', mq.matches);
      document.documentElement.setAttribute('data-theme', r); onChange?.(r);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  } catch { return () => undefined; }
}
/** Inline script (string) run before paint so the saved choice doesn't flash the wrong theme. */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem('${KEY}');var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light')}catch(e){document.documentElement.setAttribute('data-theme','light')}`;
