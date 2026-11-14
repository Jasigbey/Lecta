import React, { createContext, useContext, useState } from 'react';
import { Platform } from 'react-native';

export const systemFontFamily = Platform.select({
  ios: 'System',
  web: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif',
  default: undefined,
});

export interface ThemeColors {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  accent: string;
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
}

export const lightColors: ThemeColors = {
  primary: '#2563eb',
  primaryDark: '#1d4ed8',
  primaryLight: '#eff6ff',
  accent: '#3b82f6',
  background: '#f8fafc',
  card: '#ffffff',
  cardBorder: '#e2e8f0',
  text: '#0f172a',
  textSecondary: '#64748b',
  textMuted: '#94a3b8',
  inputBg: '#f8faff',
  inputBorder: '#dde5f0',
  headerBg: '#f8fafc',
  tabBar: '#ffffff',
  tabBarBorder: '#f1f5f9',
  sectionTitle: '#0f172a',
  divider: '#e2e8f0',
  chatItem: '#ffffff',
  chatItemBorder: '#f1f5f9',
  badgeBg: '#eff6ff',
  badgeBorder: '#bfdbfe',
  badgeText: '#1e40af',
  statusBar: 'dark-content',
};

export const darkColors: ThemeColors = {
  primary: '#2563eb',
  primaryDark: '#1d4ed8',
  primaryLight: '#18181b',
  accent: '#3b82f6',
  background: '#000000',
  card: '#121212',
  cardBorder: '#262626',
  text: '#ffffff',
  textSecondary: '#a3a3a3',
  textMuted: '#737373',
  inputBg: '#171717',
  inputBorder: '#262626',
  headerBg: '#000000',
  tabBar: '#0a0a0a',
  tabBarBorder: '#1f1f1f',
  sectionTitle: '#ffffff',
  divider: '#1f1f1f',
  chatItem: '#121212',
  chatItemBorder: '#1f1f1f',
  badgeBg: '#18181b',
  badgeBorder: '#27272a',
  badgeText: '#60a5fa',
  statusBar: 'light-content',
};

type ThemeContextType = {
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  colors: ThemeColors;
  fontFamily: string | undefined;
};

const ThemeContext = createContext<ThemeContextType>({
  isDarkMode: false,
  toggleDarkMode: () => {},
  colors: lightColors,
  fontFamily: systemFontFamily,
});

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [isDarkMode, setIsDarkMode] = useState(false);

  const toggleDarkMode = () => {
    setIsDarkMode((prev) => !prev);
  };

  return (
    <ThemeContext.Provider
      value={{
        isDarkMode,
        toggleDarkMode,
        colors: isDarkMode ? darkColors : lightColors,
        fontFamily: systemFontFamily,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);


