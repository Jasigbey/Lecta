import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { safeStorage } from '../lib/storage';

const THEME_PREFERENCE_KEY = 'lecta_theme_preference';

export type ThemePreference = 'system' | 'light' | 'dark';

export const systemFontFamily = Platform.select({
  ios: 'System',
  web: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif',
  default: undefined,
});

export interface ThemeColors {
  /** Semantic status colors (same in light and dark for contrast on both). */
  success: string;
  danger: string;
  primary: string;
  /** Text/icon color placed on top of `primary` fills */
  onPrimary: string;
  primaryDark: string;
  primaryLight: string;
  accent: string;
  /** The single accent in an otherwise black-and-white app. Use sparingly. */
  blue: string;
  /** Deeper blue for use on light/white surfaces. */
  blueDeep: string;
  background: string;
  card: string;
  cardBorder: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  inputBg: string;
  inputBorder: string;
  headerBg: string;
  tabBar: string;
  tabBarBorder: string;
  sectionTitle: string;
  divider: string;
  chatItem: string;
  chatItemBorder: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  statusBar: 'dark-content' | 'light-content';
  /** Calm pastel surfaces for hero / highlight cards. */
  lavender: string;
  lavenderText: string;
  mint: string;
  mintText: string;
  peach: string;
  peachText: string;
  /** Soft diffused shadow color for floating white cards. */
  softShadow: string;
}

export const lightColors: ThemeColors = {
  success: '#3f9f86',
  danger: '#e0605a',
  primary: '#000000',
  onPrimary: '#ffffff',
  primaryDark: '#000000',
  primaryLight: '#f4f4f5',
  accent: '#171717',
  blue: '#5b5bd6',
  blueDeep: '#4b4b8f',
  background: '#f3f3f5',
  card: '#ffffff',
  cardBorder: '#ececef',
  text: '#111114',
  textSecondary: '#5f5f6b',
  textMuted: '#a1a1aa',
  inputBg: '#f6f6f8',
  inputBorder: '#ececef',
  headerBg: '#f3f3f5',
  tabBar: '#ffffff',
  tabBarBorder: '#f4f4f5',
  sectionTitle: '#0a0a0a',
  divider: '#e5e5e5',
  chatItem: '#ffffff',
  chatItemBorder: '#f4f4f5',
  badgeBg: '#f4f4f5',
  badgeBorder: '#e5e5e5',
  badgeText: '#171717',
  statusBar: 'dark-content',
  lavender: '#e0e0fa',
  lavenderText: '#4b4b8f',
  mint: '#dcf1ea',
  mintText: '#2f7a66',
  peach: '#fbe6dc',
  peachText: '#9a5236',
  softShadow: '#1e1e3c',
};

export const darkColors: ThemeColors = {
  success: '#3f9f86',
  danger: '#e0605a',
  primary: '#ffffff',
  onPrimary: '#000000',
  primaryDark: '#e5e5e5',
  primaryLight: '#18181b',
  accent: '#ffffff',
  blue: '#a5a5f0',
  blueDeep: '#c4c4f5',
  background: '#0e0e11',
  card: '#1a1a1f',
  cardBorder: '#26262d',
  text: '#ffffff',
  textSecondary: '#a3a3a3',
  textMuted: '#737373',
  inputBg: '#171717',
  inputBorder: '#262626',
  headerBg: '#0e0e11',
  tabBar: '#141418',
  tabBarBorder: '#1f1f1f',
  sectionTitle: '#ffffff',
  divider: '#1f1f1f',
  chatItem: '#121212',
  chatItemBorder: '#1f1f1f',
  badgeBg: '#18181b',
  badgeBorder: '#27272a',
  badgeText: '#e5e5e5',
  statusBar: 'light-content',
  lavender: '#262642',
  lavenderText: '#c4c4f5',
  mint: '#1d3330',
  mintText: '#9ad8c4',
  peach: '#3a2820',
  peachText: '#f0bfa6',
  softShadow: '#000000',
};

/**
 * Borderless white card that floats on a soft, diffused shadow — the calm
 * surface used across the tabs. Spread into a style array.
 */
export const softCardStyle = (colors: ThemeColors, isDarkMode: boolean) => ({
  backgroundColor: colors.card,
  shadowColor: colors.softShadow,
  shadowOpacity: isDarkMode ? 0.35 : 0.06,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
});

/** Quiet inset fill for rows/chips sitting inside a soft card. */
export const softFill = (isDarkMode: boolean) =>
  isDarkMode ? 'rgba(255,255,255,0.05)' : '#f4f4f7';

type ThemeContextType = {
  isDarkMode: boolean;
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  toggleDarkMode: () => void;
  colors: ThemeColors;
  fontFamily: string | undefined;
};

const ThemeContext = createContext<ThemeContextType>({
  isDarkMode: false,
  themePreference: 'system',
  setThemePreference: () => {},
  toggleDarkMode: () => {},
  colors: lightColors,
  fontFamily: systemFontFamily,
});

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const systemColorScheme = useColorScheme();
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    let mounted = true;
    safeStorage.getItem(THEME_PREFERENCE_KEY).then((saved) => {
      if (!mounted) return;
      if (saved === 'system' || saved === 'light' || saved === 'dark') {
        setThemePreferenceState(saved);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const resolvedSystemScheme = systemColorScheme ?? Appearance.getColorScheme() ?? 'light';
  const isDarkMode =
    themePreference === 'system'
      ? resolvedSystemScheme === 'dark'
      : themePreference === 'dark';

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setThemePreferenceState(pref);
    safeStorage.setItem(THEME_PREFERENCE_KEY, pref);
  }, []);

  const toggleDarkMode = useCallback(() => {
    const nextPref: ThemePreference = isDarkMode ? 'light' : 'dark';
    setThemePreference(nextPref);
  }, [isDarkMode, setThemePreference]);

  const value = useMemo(
    () => ({
      isDarkMode,
      themePreference,
      setThemePreference,
      toggleDarkMode,
      colors: isDarkMode ? darkColors : lightColors,
      fontFamily: systemFontFamily,
    }),
    [isDarkMode, themePreference, setThemePreference, toggleDarkMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);


