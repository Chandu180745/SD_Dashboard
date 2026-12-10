import { useCallback, useEffect, useState } from 'react';

export type ColorSchemePreference = 'system' | 'light' | 'dark';
export type ResolvedColorScheme = 'light' | 'dark';

const STORAGE_KEY = 'sd-color-scheme';

function getSystemScheme(): ResolvedColorScheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredPreference(): ColorSchemePreference {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage restriction errors
  }
  return 'system';
}

function applySchemeToDocument(preference: ColorSchemePreference, system: ResolvedColorScheme): void {
  if (typeof document === 'undefined') return;
  const resolved: ResolvedColorScheme = preference === 'system' ? system : preference;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', preference === 'system' ? 'light dark' : preference);
  }
  document.documentElement.dataset.theme = resolved;
}

/**
 * Dynamic color-scheme hook following system preference by default while
 * supporting manual light/dark overrides and cross-tab synchronization.
 */
export function useColorScheme() {
  const [preference, setPreference] = useState<ColorSchemePreference>(() => readStoredPreference());
  const [systemScheme, setSystemScheme] = useState<ResolvedColorScheme>(() => getSystemScheme());

  const resolvedScheme: ResolvedColorScheme =
    preference === 'system' ? systemScheme : preference;

  useEffect(() => {
    applySchemeToDocument(preference, systemScheme);
  }, [preference, systemScheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = (e: MediaQueryListEvent) => {
      setSystemScheme(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onMediaChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setPreference(readStoredPreference());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      mq.removeEventListener('change', onMediaChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setScheme = useCallback(
    (next: ColorSchemePreference) => {
      try {
        if (next === 'system') {
          localStorage.removeItem(STORAGE_KEY);
        } else {
          localStorage.setItem(STORAGE_KEY, next);
        }
      } catch {
        // Ignore storage errors
      }
      setPreference(next);
    },
    []
  );

  const toggleScheme = useCallback(() => {
    const target: ResolvedColorScheme = resolvedScheme === 'dark' ? 'light' : 'dark';
    const currentSys = getSystemScheme();
    if (target === currentSys) {
      setScheme('system');
    } else {
      setScheme(target);
    }
  }, [resolvedScheme, setScheme]);

  return {
    preference,
    resolvedScheme,
    setScheme,
    toggleScheme,
  };
}
