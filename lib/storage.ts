import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { log } from '../lib/logger';

const memoryStorage = new Map<string, string>();

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower.includes('token') ||
    lower.includes('secret') ||
    lower.includes('auth_key') ||
    lower.includes('credential')
  );
}

export const safeStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(key);
        }
        return memoryStorage.get(key) || null;
      }

      // 1. Try AsyncStorage first for regular cache keys
      let val = await AsyncStorage.getItem(key);
      if (val !== null) return val;

      // 2. If not found or if sensitive, check SecureStore
      try {
        val = await SecureStore.getItemAsync(key);
        if (val !== null) return val;
      } catch (_) {}

      return memoryStorage.get(key) ?? null;
    } catch (e) {
      log.warn(`[storage] getItem error for key "${key}", using memory fallback:`, e);
      return memoryStorage.get(key) || null;
    }
  },

  setItem: async (key: string, value: string): Promise<void> => {
    try {
      memoryStorage.set(key, value);

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(key, value);
          return;
        }
        return;
      }

      // Android SecureStore 2048-byte hard limit:
      // Store small auth credentials in SecureStore; store JSON caches in AsyncStorage
      if (isSensitiveKey(key) && value.length < 2000) {
        try {
          await SecureStore.setItemAsync(key, value);
          return;
        } catch (_) {
          // Fall back to AsyncStorage if SecureStore throws
        }
      }

      await AsyncStorage.setItem(key, value);
    } catch (e) {
      log.warn(`[storage] setItem error for key "${key}", using memory fallback:`, e);
      memoryStorage.set(key, value);
    }
  },

  removeItem: async (key: string): Promise<void> => {
    try {
      memoryStorage.delete(key);

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(key);
          return;
        }
        return;
      }

      await Promise.allSettled([
        AsyncStorage.removeItem(key),
        SecureStore.deleteItemAsync(key).catch(() => {}),
      ]);
    } catch (e) {
      log.warn(`[storage] removeItem error for key "${key}":`, e);
      memoryStorage.delete(key);
    }
  },
};
