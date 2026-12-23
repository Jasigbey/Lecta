import { Platform } from 'react-native';
import * as LegacyFS from 'expo-file-system/legacy';
import { encode as encodeBase64 } from 'base64-arraybuffer';
import { supabase } from './supabase';
import { resolveFileUrl } from './chat-files';
import { getOfflineFilesMap } from './file-viewer';
import { safeStorage } from './storage';
import { safeJsonParse } from './safe-json';

/**
 * Course materials as study sources: which files the AI can read, which one to
 * study next (least recently used first), and loading a file as base64 so it
 * can be attached to the gemini-assistant request.
 */

export interface StudyMaterial {
  id: string;
  title: string;
  file_url: string;
  ext: string;
  mimeType: string;
}

/** A material loaded and ready to attach to an AI request. */
export interface StudySource {
  material: StudyMaterial;
  base64Data: string;
}

/** Same ceiling the gemini-assistant function enforces (~10 MB of binary data). */
export const MAX_SOURCE_BASE64_CHARS = 14_000_000;

/** File types worth quizzing on that the AI reads directly (no audio/video). */
const STUDY_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export function extFromUrl(url: string): string {
  const clean = (url || '').split('?')[0].split('#')[0];
  const ext = clean.split('.').pop()?.toLowerCase() || '';
  return ext.length <= 6 ? ext : '';
}

/** Mime type for a study source, or null when the AI can't read this file type. */
export function studyMimeForUrl(url: string): string | null {
  return STUDY_MIME_BY_EXT[extFromUrl(url)] ?? null;
}

export function toStudyMaterial(row: { id: string; title?: string | null; file_url?: string | null }): StudyMaterial | null {
  if (!row?.id || !row.file_url) return null;
  // Some storage paths have no extension; fall back to the file's name.
  const extSource = studyMimeForUrl(row.file_url) ? row.file_url : row.title || '';
  const mimeType = studyMimeForUrl(extSource);
  if (!mimeType) return null;
  return {
    id: row.id,
    title: (row.title || 'Course material').trim(),
    file_url: row.file_url,
    ext: extFromUrl(extSource),
    mimeType,
  };
}

/** The course's materials the AI can read, newest first. */
export async function fetchStudyMaterials(courseId: string): Promise<StudyMaterial[]> {
  const { data, error } = await supabase
    .from('course_materials')
    .select('id, title, file_url, created_at')
    .eq('course_id', courseId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data || []).map(toStudyMaterial).filter(Boolean) as StudyMaterial[];
}

// ---------------------------------------------------------------------------
// Rotation: study the material you've gone longest without
// ---------------------------------------------------------------------------

const LAST_USED_KEY = '@lecta_study_material_last_used';

/** When each material was last studied (ms since epoch), keyed by material id. */
export async function getLastUsed(): Promise<Record<string, number>> {
  return safeJsonParse(await safeStorage.getItem(LAST_USED_KEY), {});
}

export async function markMaterialStudied(id: string): Promise<void> {
  const map = await getLastUsed();
  map[id] = Date.now();
  // Keep the map small: drop the oldest entries past 300.
  const entries = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 300);
  await safeStorage.setItem(LAST_USED_KEY, JSON.stringify(Object.fromEntries(entries)));
}

/**
 * Order materials for studying: never-studied ones first (shuffled), then the
 * least recently studied. `skipId` goes last (used for "another document").
 */
export async function orderForStudy(materials: StudyMaterial[], skipId?: string): Promise<StudyMaterial[]> {
  const lastUsed = await getLastUsed();
  const jitter = new Map(materials.map((m) => [m.id, Math.random()]));
  return materials.slice().sort((a, b) => {
    if (a.id === skipId) return 1;
    if (b.id === skipId) return -1;
    const ua = lastUsed[a.id] ?? 0;
    const ub = lastUsed[b.id] ?? 0;
    if (ua !== ub) return ua - ub;
    return (jitter.get(a.id) ?? 0) - (jitter.get(b.id) ?? 0);
  });
}

// ---------------------------------------------------------------------------
// Loading a file as base64
// ---------------------------------------------------------------------------

/** Short stable hash for cache file names (ids can be full URLs). */
function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
}

/**
 * Read a material as base64: the offline copy when saved, else a cached
 * download, else a fresh download into the cache.
 */
export async function readMaterialBase64(m: { id: string; file_url: string; ext: string }): Promise<{ base64Data: string; localUri: string }> {
  if (Platform.OS === 'web') {
    const res = await fetch(await resolveFileUrl(m.file_url));
    if (!res.ok) throw new Error('Could not download the material.');
    return { base64Data: encodeBase64(await res.arrayBuffer()), localUri: m.file_url };
  }

  let localUri = '';
  const offline = (await getOfflineFilesMap())[m.id];
  if (offline?.localUri && (await LegacyFS.getInfoAsync(offline.localUri)).exists) {
    localUri = offline.localUri;
  }
  if (!localUri) {
    const safeId = /^[a-zA-Z0-9_-]{1,64}$/.test(m.id) ? m.id : `u${hashString(m.id)}`;
    const destUri = `${LegacyFS.cacheDirectory}ai_course_${safeId}.${m.ext || 'bin'}`;
    if ((await LegacyFS.getInfoAsync(destUri)).exists) {
      localUri = destUri;
    } else {
      const res = await LegacyFS.downloadAsync(await resolveFileUrl(m.file_url), destUri);
      if (res.status < 200 || res.status >= 300) {
        await LegacyFS.deleteAsync(destUri, { idempotent: true }).catch(() => {});
        throw new Error(`Download failed (HTTP ${res.status})`);
      }
      localUri = res.uri;
    }
  }
  const base64Data = await LegacyFS.readAsStringAsync(localUri, { encoding: LegacyFS.EncodingType.Base64 });
  if (!base64Data) throw new Error('Could not read the file.');
  return { base64Data, localUri };
}

/**
 * Load the first material (in the given order) that downloads and fits the AI
 * size limit. Tries up to `maxTries` files; returns null when none work.
 */
export async function loadFirstUsableSource(ordered: StudyMaterial[], maxTries = 3): Promise<StudySource | null> {
  for (const material of ordered.slice(0, maxTries)) {
    try {
      const { base64Data } = await readMaterialBase64(material);
      if (base64Data.length > MAX_SOURCE_BASE64_CHARS) continue;
      return { material, base64Data };
    } catch {
      // Try the next file.
    }
  }
  return null;
}
