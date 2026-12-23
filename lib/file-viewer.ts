import * as LegacyFS from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { Platform, Linking, Alert } from 'react-native';
import { router } from 'expo-router';
import { encode } from 'base64-arraybuffer';
import { safeStorage } from './storage';
import { openLink } from './open-link';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';
import { resolveFileUrl } from './chat-files';

export interface OfflineFileRecord {
  docId: string;
  filename: string;
  localUri: string;
  downloadedAt: string;
  sizeBytes?: number;
  formattedSize?: string;
  courseCode?: string;
}

export const isImageAttachment = (url?: string | null, mimeType?: string | null): boolean => {
  if (mimeType && mimeType.toLowerCase().startsWith('image/')) return true;
  if (!url) return false;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  return /\.(jpg|jpeg|png|gif|webp|bmp|heic|heif|avif)$/.test(clean);
};

const STORAGE_KEY = '@lecta_offline_downloaded_files';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export const getOfflineFilesMap = async (): Promise<Record<string, OfflineFileRecord>> => {
  try {
    const data = await safeStorage.getItem(STORAGE_KEY);
    return safeJsonParse(data, {});
  } catch (e) {
    log.error('Error reading offline files map:', e);
    return {};
  }
};

export const saveOfflineFilesMap = async (map: Record<string, OfflineFileRecord>): Promise<void> => {
  try {
    await safeStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (e) {
    log.error('Error saving offline files map:', e);
  }
};

/**
 * Calculates total storage space used by all offline downloaded files.
 */
export async function getOfflineStorageStats(): Promise<{
  totalBytes: number;
  formattedSize: string;
  fileCount: number;
}> {
  try {
    const map = await getOfflineFilesMap();
    let totalBytes = 0;
    const entries = Object.values(map);

    for (const record of entries) {
      if (record.localUri && Platform.OS !== 'web') {
        try {
          const info = await LegacyFS.getInfoAsync(record.localUri);
          if (info.exists && typeof (info as any).size === 'number') {
            totalBytes += (info as any).size;
          }
        } catch (_) {}
      } else if (record.sizeBytes) {
        totalBytes += record.sizeBytes;
      }
    }

    return {
      totalBytes,
      formattedSize: formatBytes(totalBytes),
      fileCount: entries.length,
    };
  } catch (err) {
    log.error('Error calculating offline storage:', err);
    return { totalBytes: 0, formattedSize: '0 B', fileCount: 0 };
  }
}

/**
 * Removes a single file from the local device offline vault without deleting the server record.
 */
export async function deleteOfflineFile(docId: string): Promise<boolean> {
  try {
    const map = await getOfflineFilesMap();
    const record = map[docId];
    if (record?.localUri && Platform.OS !== 'web') {
      try {
        await LegacyFS.deleteAsync(record.localUri, { idempotent: true });
      } catch (_) {}
    }
    delete map[docId];
    await saveOfflineFilesMap(map);
    return true;
  } catch (err) {
    log.error('Error removing offline file:', err);
    return false;
  }
}

/**
 * Clears all locally downloaded course materials and reclaims device storage space.
 */
export async function clearAllOfflineVault(): Promise<boolean> {
  try {
    const map = await getOfflineFilesMap();
    if (Platform.OS !== 'web') {
      for (const record of Object.values(map)) {
        if (record.localUri) {
          try {
            await LegacyFS.deleteAsync(record.localUri, { idempotent: true });
          } catch (_) {}
        }
      }
    }
    await saveOfflineFilesMap({});
    return true;
  } catch (err) {
    log.error('Error clearing offline vault:', err);
    return false;
  }
}

/** Stable per-URL id, so documents without an explicit id never share one offline-vault slot. */
function urlToDocId(url: string): string {
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = ((h * 33) ^ url.charCodeAt(i)) >>> 0;
  return `url_${h.toString(36)}`;
}

/**
 * Previews a document in-app with Google Docs Viewer fallback for PPTX/DOCX.
 * Kept inside the app via WebBrowser page sheet.
 */
export async function previewDocumentInApp(
  url: string,
  filename: string,
  localUri?: string,
  docId?: string
): Promise<void> {
  if (!url) {
    toast.fromAlert('No Link', 'This item does not have a valid URL.');
    return;
  }
  // Private files need a fresh signed link (skipped when already saved offline).
  if (!localUri) {
    try {
      url = await resolveFileUrl(url);
    } catch {
      toast.fromAlert('Unavailable', "You don't have access to this file, or it no longer exists.");
      return;
    }
  }

  const docExtensions = [
    'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx',
    'txt', 'csv', 'png', 'jpg', 'jpeg', 'webp', 'mp3', 'wav', 'mp4'
  ];
  const ext = filename.split('.').pop()?.toLowerCase() || '';

  // If the file is already downloaded in the offline vault, use the native system QuickLook/Viewer
  if (localUri && localUri.startsWith('file://') && Platform.OS !== 'web') {
    try {
      const isShareAvailable = await Sharing.isAvailableAsync();
      if (isShareAvailable) {
        await Sharing.shareAsync(localUri, {
          dialogTitle: filename,
        });
        return;
      }
    } catch (shareErr) {
      log.warn('Native local viewer error:', shareErr);
    }
  }

  // If this is a general web page rather than a document file, open via browser
  if (!docExtensions.includes(ext) && (url.startsWith('http://') || url.startsWith('https://'))) {
    await openLink(url);
    return;
  }

  try {
    router.push({
      pathname: '/document-reader',
      params: {
        docId: docId || urlToDocId(url),
        url,
        name: filename,
        localUri: localUri || '',
      },
    });
    return;
  } catch (_) {}

  try {
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    let viewerUrl = url;

    // For Office files (pptx, ppt, docx, doc, xlsx), use Google Docs Viewer for instant in-app rendering
    if (['pptx', 'ppt', 'docx', 'doc', 'xlsx', 'xls'].includes(ext)) {
      viewerUrl = `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`;
    }

    if (Platform.OS === 'web') {
      window.open(viewerUrl, '_blank');
      return;
    }

    await WebBrowser.openBrowserAsync(viewerUrl, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      controlsColor: '#171717',
      toolbarColor: '#ffffff',
    });
  } catch (err) {
    log.error('Preview error:', err);
    await openLink(url);
  }
}

/**
 * Opens a file inside the app via the Document Reader screen.
 */
export const openInAppFile = async (
  url: string,
  name: string,
  localUri?: string,
  docId?: string
): Promise<void> => {
  return previewDocumentInApp(url, name, localUri, docId);
};

/**
 * Downloads a file from a URL to device storage with live byte-level progress reporting.
 */
export const downloadFileOffline = async (
  docId: string,
  url: string,
  filename: string,
  courseCode?: string,
  onProgress?: (progress: number) => void
): Promise<string | null> => {
  if (!url) {
    toast.fromAlert('Download Error', 'Invalid file URL.');
    return null;
  }
  try {
    url = await resolveFileUrl(url);
  } catch {
    toast.fromAlert('Download Error', "You don't have access to this file, or it no longer exists.");
    return null;
  }

  try {
    // Web: trigger browser download
    if (Platform.OS === 'web') {
      onProgress?.(0.5);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.target = '_blank';
      a.click();
      onProgress?.(1);
      return url;
    }

    const sanitizedName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const localUri = (LegacyFS.documentDirectory ?? LegacyFS.cacheDirectory ?? '') + sanitizedName;

    onProgress?.(0.04);

    // Native: stream to disk with live download progress updates
    const downloadResumable = LegacyFS.createDownloadResumable(
      url,
      localUri,
      {},
      ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
        if (totalBytesExpectedToWrite > 0) {
          const ratio = Math.min(0.99, Math.max(0.04, totalBytesWritten / totalBytesExpectedToWrite));
          onProgress?.(ratio);
        } else if (totalBytesWritten > 0) {
          const estimated = Math.min(0.94, 1 - Math.exp(-totalBytesWritten / (384 * 1024)));
          onProgress?.(Math.max(0.06, estimated));
        }
      }
    );

    const downloadResult = await downloadResumable.downloadAsync();
    if (!downloadResult || (downloadResult.status && downloadResult.status >= 400)) {
      await LegacyFS.deleteAsync(localUri, { idempotent: true }).catch(() => {});
      throw new Error(
        downloadResult?.status
          ? `Server error ${downloadResult.status}`
          : 'Download could not be completed.'
      );
    }

    // Verify file exists and has content
    const info = await LegacyFS.getInfoAsync(localUri);
    if (!info.exists || (info as any).size === 0) {
      await LegacyFS.deleteAsync(localUri, { idempotent: true }).catch(() => {});
      throw new Error('Downloaded file is empty or was not saved correctly to device storage.');
    }

    const sizeBytes = (info as any).size || 0;
    const formattedSize = formatBytes(sizeBytes);

    // Save to offline map
    const map = await getOfflineFilesMap();
    map[docId] = {
      docId,
      filename,
      localUri,
      downloadedAt: new Date().toISOString(),
      sizeBytes,
      formattedSize,
      courseCode,
    };
    await saveOfflineFilesMap(map);

    onProgress?.(1);
    return localUri;
  } catch (e: any) {
    log.error('Error downloading file offline:', e);
    toast.fromAlert('Download Failed', e.message || 'Could not download the file. Please check your internet connection and try again.');
    return null;
  }
};

/**
 * Shares a remote or local file by downloading to temp cache if needed, then opening system share sheet.
 */
export const shareRemoteFile = async (url: string, filename: string): Promise<void> => {
  if (!url) {
    toast.fromAlert('Error', 'No file URL available.');
    return;
  }
  if (!url.startsWith('file://')) {
    try {
      url = await resolveFileUrl(url);
    } catch {
      toast.fromAlert('Error', "You don't have access to this file.");
      return;
    }
  }

  try {
    if (Platform.OS === 'web') {
      window.open(url, '_blank');
      return;
    }

    const isAvailable = await Sharing.isAvailableAsync();
    if (!isAvailable) {
      await Linking.openURL(url);
      return;
    }

    // Check if url is already a local file
    if (url.startsWith('file://') || url.startsWith('content://')) {
      await Sharing.shareAsync(url, { dialogTitle: `Share ${filename}` });
      return;
    }

    // Download to cache for sharing
    const sanitizedName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const localUri = (LegacyFS.cacheDirectory ?? '') + sanitizedName;

    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not fetch file.');
    const arrayBuffer = await response.arrayBuffer();
    const base64 = encode(arrayBuffer);

    await LegacyFS.writeAsStringAsync(localUri, base64, {
      encoding: LegacyFS.EncodingType.Base64,
    });

    await Sharing.shareAsync(localUri, { dialogTitle: `Share ${filename}` });
  } catch (err: any) {
    log.error('Share error:', err);
    try {
      await Linking.openURL(url);
    } catch {
      toast.fromAlert('Share Failed', 'Could not share this file.');
    }
  }
};
