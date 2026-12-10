import { useCallback, useEffect, useState } from 'react';

export type ResolvedColorScheme = 'light' | 'dark';
export type BrandTheme = 'green' | 'navy' | 'maroon';

const SCHEME_STORAGE_KEY = 'sd-color-scheme';
const BRAND_STORAGE_KEY = 'sd-brand-theme';

export const BRAND_THEMES: ReadonlyArray<{
  id: BrandTheme;
  label: string;
  swatch: string;
  darkSwatch: string;
}> = [
  { id: 'green', label: 'Forest Green', swatch: '#173F35', darkSwatch: '#42C9A2' },
  { id: 'navy', label: 'Navy Blue', swatch: '#13294B', darkSwatch: '#6BA6FF' },
  { id: 'maroon', label: 'Maroon', swatch: '#5E1724', darkSwatch: '#F27D8E' },
];

function readStoredScheme(): ResolvedColorScheme {
  try {
    const val = localStorage.getItem(SCHEME_STORAGE_KEY);
    if (val === 'dark') return 'dark';
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

function readStoredBrandTheme(): BrandTheme {
  try {
    const val = localStorage.getItem(BRAND_STORAGE_KEY);
    if (val === 'navy' || val === 'maroon' || val === 'green') return val;
  } catch {
    // Ignore storage errors
  }
  return 'green';
}

function applyThemeToDocument(scheme: ResolvedColorScheme, brandTheme: BrandTheme): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', scheme);
  }
  document.documentElement.dataset.theme = scheme;
  document.documentElement.dataset.brandTheme = brandTheme;
}

/**
 * Manages Light/Dark color mode (opening in Light mode by default)
 * and website accent theme (Forest Green, Navy Blue, or Maroon),
 * synced across tabs via storage events.
 */
export function useColorScheme() {
  const [resolvedScheme, setResolvedScheme] = useState<ResolvedColorScheme>(() => readStoredScheme());
  const [brandTheme, setBrandThemeState] = useState<BrandTheme>(() => readStoredBrandTheme());

  useEffect(() => {
    applyThemeToDocument(resolvedScheme, brandTheme);
  }, [resolvedScheme, brandTheme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === SCHEME_STORAGE_KEY) {
        setResolvedScheme(readStoredScheme());
      } else if (e.key === BRAND_STORAGE_KEY) {
        setBrandThemeState(readStoredBrandTheme());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setScheme = useCallback((next: ResolvedColorScheme) => {
    try {
      localStorage.setItem(SCHEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    setResolvedScheme(next);
  }, []);

  const toggleScheme = useCallback(() => {
    setScheme(resolvedScheme === 'dark' ? 'light' : 'dark');
  }, [resolvedScheme, setScheme]);

  const setBrandTheme = useCallback((next: BrandTheme) => {
    try {
      localStorage.setItem(BRAND_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    setBrandThemeState(next);
  }, []);

  return {
    resolvedScheme,
    setScheme,
    toggleScheme,
    brandTheme,
    setBrandTheme,
  };
}
