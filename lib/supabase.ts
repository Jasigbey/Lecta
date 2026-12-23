import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { supabaseUrl, supabaseAnonKey, isSupabaseConfigured } from './config';

/**
 * Supabase sessions are larger than SecureStore's ~2 KB per-value limit on some platforms, which
 * made sessions silently fail to persist. Values are split into chunks, each stored separately.
 */
const CHUNK_SIZE = 1800;
const countKey = (k: string) => `${k}__chunks`;

const ChunkedSecureStore = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      const countRaw = await SecureStore.getItemAsync(countKey(key));
      if (!countRaw) return await SecureStore.getItemAsync(key); // legacy single value
      const count = parseInt(countRaw, 10);
      if (!count || count < 1) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const part = await SecureStore.getItemAsync(`${key}__${i}`);
        if (part === null) return null; // incomplete write: treat as signed out, never as garbage
        parts.push(part);
      }
      return parts.join('');
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) chunks.push(value.slice(i, i + CHUNK_SIZE));
    const oldCount = parseInt((await SecureStore.getItemAsync(countKey(key)).catch(() => null)) || '0', 10);
    for (let i = 0; i < chunks.length; i++) await SecureStore.setItemAsync(`${key}__${i}`, chunks[i]);
    await SecureStore.setItemAsync(countKey(key), String(chunks.length));
    for (let i = chunks.length; i < oldCount; i++) await SecureStore.deleteItemAsync(`${key}__${i}`).catch(() => {});
    await SecureStore.deleteItemAsync(key).catch(() => {}); // drop legacy single value
  },
  removeItem: async (key: string): Promise<void> => {
    const oldCount = parseInt((await SecureStore.getItemAsync(countKey(key)).catch(() => null)) || '0', 10);
    for (let i = 0; i < oldCount; i++) await SecureStore.deleteItemAsync(`${key}__${i}`).catch(() => {});
    await SecureStore.deleteItemAsync(countKey(key)).catch(() => {});
    await SecureStore.deleteItemAsync(key).catch(() => {});
  },
};

const webStorage =
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.localStorage : undefined;

// A missing config must not crash at import time; the root layout shows ConfigErrorScreen instead.
export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : 'https://not-configured.invalid',
  isSupabaseConfigured ? supabaseAnonKey : 'not-configured-key',
  {
    auth: {
      storage: Platform.OS === 'web' ? webStorage : ChunkedSecureStore,
      autoRefreshToken: isSupabaseConfigured,
      persistSession: isSupabaseConfigured,
      detectSessionInUrl: false,
    },
  }
);
