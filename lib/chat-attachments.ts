import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as LegacyFS from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { Platform, Alert } from 'react-native';
import { log } from './logger';
import { supabase } from './supabase';
import { PRIVATE_BUCKET, makePrivateRef, makeStorageRef } from './chat-files';
import { toast } from '../lib/toast';

export interface ChatAttachment {
  url: string;
  type: 'image' | 'document' | 'audio';
  name?: string;
  size?: string;
  duration?: number;
  width?: number;
  height?: number;
  /** Image sent as a sticker: rendered borderless on a transparent background. */
  sticker?: boolean;
}

/** Sticker message payload: an emoji sticker and/or an image sticker (url). */
export interface StickerPayload {
  emoji?: string;
  url?: string;
  width?: number;
  height?: number;
}

export interface ReplyReference {
  id: string;
  senderName: string;
  text: string;
}

export interface ParsedMessageContent {
  text: string;
  /** First attachment (legacy single-attachment shape; always set when `attachments` is). */
  attachment?: ChatAttachment;
  /** Every attachment on the message (>= 1 when present). Grouped photo messages carry several. */
  attachments?: ChatAttachment[];
  sticker?: StickerPayload;
  replyTo?: ReplyReference;
  reactions?: Record<string, string[]>;
}

export interface PickedMedia {
  uri: string;
  name: string;
  size: string;
  mimeType: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
}

export const MAX_CHAT_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_CHAT_PICK_COUNT = 10;

/**
 * Format bytes to clean human-readable size string (e.g. 450 KB, 2.4 MB).
 */
export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Get file details (extension badge, color, label) based on filename.
 */
export function getDocumentTypeInfo(filename?: string): { ext: string; color: string; bgColor: string } {
  if (!filename) return { ext: 'FILE', color: '#5f5f6b', bgColor: '#f4f4f7' };
  const ext = (filename.split('.').pop() || 'FILE').toUpperCase();

  switch (ext) {
    case 'PDF':
      return { ext: 'PDF', color: '#0a0a0a', bgColor: '#e5e5e5' };
    case 'DOC':
    case 'DOCX':
      return { ext: 'DOC', color: '#171717', bgColor: '#f4f4f5' };
    case 'XLS':
    case 'XLSX':
    case 'CSV':
      return { ext: 'XLS', color: '#525252', bgColor: '#f4f4f5' };
    case 'PPT':
    case 'PPTX':
      return { ext: 'PPT', color: '#404040', bgColor: '#f4f4f5' };
    case 'ZIP':
    case 'RAR':
    case '7Z':
      return { ext: 'ZIP', color: '#262626', bgColor: '#f4f4f5' };
    case 'TXT':
      return { ext: 'TXT', color: '#5f5f6b', bgColor: '#f6f6f8' };
    default:
      return { ext: ext.length > 4 ? ext.substring(0, 4) : ext, color: '#171717', bgColor: '#f4f4f5' };
  }
}

/**
 * Parse message content safely. Supports both legacy plain text strings and JSON structured messages.
 * Understands the legacy single `attachment` shape and the grouped `attachments` shape.
 */
export function parseMessageContent(rawContent: string): ParsedMessageContent {
  if (!rawContent) return { text: '' };

  const trimmed = rawContent.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (
        parsed &&
        (parsed.text !== undefined ||
          parsed.attachment !== undefined ||
          parsed.attachments !== undefined ||
          parsed.sticker !== undefined ||
          parsed.replyTo !== undefined ||
          parsed.reactions !== undefined)
      ) {
        const list: ChatAttachment[] | undefined =
          Array.isArray(parsed.attachments) && parsed.attachments.length > 0
            ? parsed.attachments.filter((a: any) => a && typeof a.url === 'string')
            : parsed.attachment
            ? [parsed.attachment]
            : undefined;
        const hasList = !!list && list.length > 0;
        return {
          text: parsed.text || '',
          attachment: hasList ? list![0] : parsed.attachment,
          attachments: hasList ? list : undefined,
          sticker:
            parsed.sticker && (parsed.sticker.emoji || parsed.sticker.url) ? parsed.sticker : undefined,
          replyTo: parsed.replyTo,
          reactions: parsed.reactions,
        };
      }
    } catch {
      // Fallback to plain text
    }
  }

  return { text: rawContent };
}

/**
 * Serialize a message with optional attachment(s), reply reference, or reactions into storage format.
 * When several attachments are given the first one is also written to the legacy `attachment`
 * field so older app versions keep rendering something sensible.
 */
export function serializeMessageContent(
  text: string,
  attachment?: ChatAttachment,
  replyTo?: ReplyReference,
  reactions?: Record<string, string[]>,
  attachments?: ChatAttachment[]
): string {
  const hasReactions = reactions && Object.keys(reactions).length > 0;
  const group = attachments && attachments.length > 1 ? attachments : undefined;
  const first = group ? group[0] : attachment ?? attachments?.[0];
  if (!first && !replyTo && !hasReactions) {
    return text;
  }
  return JSON.stringify({
    text: text || '',
    ...(first ? { attachment: first } : {}),
    ...(group ? { attachments: group } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(hasReactions ? { reactions } : {}),
  });
}

/**
 * Serialize a sticker message. Emoji stickers also put the emoji in `text`, and image stickers
 * also write the legacy `attachment`, so older app versions still show something sensible.
 */
export function serializeStickerMessage(
  sticker: StickerPayload,
  replyTo?: ReplyReference,
  reactions?: Record<string, string[]>
): string {
  const hasReactions = reactions && Object.keys(reactions).length > 0;
  return JSON.stringify({
    text: sticker.emoji || '',
    sticker,
    ...(sticker.url
      ? {
          attachment: {
            url: sticker.url,
            type: 'image',
            name: 'sticker.png',
            width: sticker.width,
            height: sticker.height,
            sticker: true,
          },
        }
      : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(hasReactions ? { reactions } : {}),
  });
}

/**
 * Re-serialize a parsed message, optionally overriding parts (used by edit / reactions
 * so grouped attachments are never dropped).
 */
export function serializeParsedContent(
  parsed: ParsedMessageContent,
  overrides: Partial<Pick<ParsedMessageContent, 'text' | 'replyTo' | 'reactions'>> = {}
): string {
  const merged = { ...parsed, ...overrides };
  if (merged.sticker) return serializeStickerMessage(merged.sticker, merged.replyTo, merged.reactions);
  return serializeMessageContent(
    merged.text,
    merged.attachment,
    merged.replyTo,
    merged.reactions,
    merged.attachments
  );
}

/**
 * Upload any local file URI to Supabase Storage with binary ArrayBuffer conversion.
 * Throws on failure: never returns a device-local URI, which other users cannot open.
 */
export async function uploadChatAttachment(
  localUri: string,
  fileName: string,
  mimeType: string,
  userId: string,
  conversationId?: string
): Promise<string> {
  const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${sanitizedName}`;
  // Unique path per upload; never overwrite another file.
  const storagePath = `chat_${userId}/${unique}`;
  // Private bucket path: <conversation>/<user>/<file>; access is limited to conversation members.
  const privatePath = conversationId ? `${conversationId}/${userId}/${unique}` : null;

  let binaryData: any;

  if (Platform.OS === 'web') {
    const response = await fetch(localUri);
    binaryData = await response.blob();
    if (binaryData.size > MAX_CHAT_ATTACHMENT_BYTES) {
      throw new Error('File is too large (max 25 MB).');
    }
  } else {
    // Read file as Base64 on mobile
    const base64 = await LegacyFS.readAsStringAsync(localUri, {
      encoding: LegacyFS.EncodingType.Base64,
    });
    binaryData = decode(base64);
    if (binaryData.byteLength > MAX_CHAT_ATTACHMENT_BYTES) {
      throw new Error('File is too large (max 25 MB).');
    }
  }

  let lastError: unknown = null;

  // 1. Private bucket (members-only, signed URLs).
  if (privatePath) {
    const { error } = await supabase.storage.from(PRIVATE_BUCKET).upload(privatePath, binaryData, {
      contentType: mimeType,
      upsert: false,
    });
    if (!error) return makePrivateRef(privatePath);
    lastError = error;
    // Only a missing bucket (migration not applied yet) may fall back to the legacy public bucket.
    if (!/bucket not found/i.test(error.message || '')) {
      log.warn('Private chat upload failed:', error);
      throw new Error('Could not upload the file. Check your connection and try again.');
    }
  }

  // 2. Legacy public buckets (stickers, and chats before the private bucket exists).
  const buckets = ['chat-attachments', 'course-materials'];

  for (const bucketName of buckets) {
    const { error } = await supabase.storage.from(bucketName).upload(storagePath, binaryData, {
      contentType: mimeType,
      upsert: false,
    });
    if (!error) {
      // These buckets are private now: store a reference that gets signed on view.
      return makeStorageRef(bucketName, storagePath);
    }
    lastError = error;
  }

  log.warn('Chat attachment upload failed:', lastError);
  throw new Error('Could not upload the file. Check your connection and try again.');
}

function imageMimeFromAsset(asset: { mimeType?: string | null; uri: string }): string {
  if (asset.mimeType && asset.mimeType.startsWith('image/')) return asset.mimeType;
  const ext = asset.uri.split('?')[0].split('.').pop()?.toLowerCase() || 'jpg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

/** Drops files above the upload cap and tells the user which ones were skipped. */
function rejectOversized(items: PickedMedia[]): PickedMedia[] {
  const ok = items.filter((m) => !m.sizeBytes || m.sizeBytes <= MAX_CHAT_ATTACHMENT_BYTES);
  const tooBig = items.filter((m) => m.sizeBytes && m.sizeBytes > MAX_CHAT_ATTACHMENT_BYTES);
  if (tooBig.length > 0) {
    toast.fromAlert('File too large', `${tooBig.map((m) => m.name).join(', ')} ${tooBig.length > 1 ? 'are' : 'is'} over the 25 MB limit and was not added.`);
  }
  return ok;
}

/**
 * Pick one or several images from the gallery, or take a single photo with the camera.
 * Resolves to an empty array when cancelled or on error.
 */
export async function pickChatImages(
  fromCamera: boolean = false,
  selectionLimit: number = MAX_CHAT_PICK_COUNT
): Promise<PickedMedia[]> {
  try {
    if (fromCamera) {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          toast.fromAlert('Camera Permission', 'Camera permission is required to capture photos. Please enable it in device settings.');
          return [];
        }
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return [];
      const asset = result.assets[0];
      return rejectOversized([
        {
          uri: asset.uri,
          name: `photo_${Date.now()}.jpg`,
          size: formatFileSize(asset.fileSize),
          sizeBytes: asset.fileSize,
          mimeType: 'image/jpeg',
          width: asset.width,
          height: asset.height,
        },
      ]);
    }

    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        toast.fromAlert('Photo Permission', 'Photo library permission is required to select photos. Please enable it in device settings.');
        return [];
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: false,
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, selectionLimit),
      orderedSelection: true,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) return [];
    const stamp = Date.now();
    return rejectOversized(
      result.assets.slice(0, selectionLimit).map((asset, i) => {
        const mimeType = imageMimeFromAsset(asset);
        const sub = mimeType.split('/')[1] || 'jpeg';
        const ext = sub === 'jpeg' ? 'jpg' : sub;
        return {
          uri: asset.uri,
          name: asset.fileName || `image_${stamp}_${i}.${ext}`,
          size: formatFileSize(asset.fileSize),
          sizeBytes: asset.fileSize,
          mimeType,
          width: asset.width,
          height: asset.height,
        };
      })
    );
  } catch (err: any) {
    log.error('Pick chat image error:', err);
    toast.fromAlert('Selection Error', err.message || 'Could not open camera or photo gallery.');
    return [];
  }
}

/** Single-image convenience wrapper (for callers that only handle one image). */
export async function pickChatImage(fromCamera: boolean = false): Promise<PickedMedia | null> {
  const picked = await pickChatImages(fromCamera, 1);
  return picked[0] ?? null;
}

/**
 * Pick one or several documents (PDF, Word, zip, text, etc.) from device storage.
 * Resolves to an empty array when cancelled or on error.
 */
export async function pickChatDocuments(
  maxCount: number = MAX_CHAT_PICK_COUNT
): Promise<PickedMedia[]> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) return [];
    return rejectOversized(
      result.assets.slice(0, maxCount).map((asset) => ({
        uri: asset.uri,
        name: asset.name || `doc_${Date.now()}`,
        size: formatFileSize(asset.size),
        sizeBytes: asset.size,
        mimeType: asset.mimeType || 'application/octet-stream',
      }))
    );
  } catch (err: any) {
    log.error('Pick chat document error:', err);
    toast.fromAlert('Selection Error', err?.message || 'Could not open files app.');
    return [];
  }
}

/** Single-document convenience wrapper. */
export async function pickChatDocument(): Promise<PickedMedia | null> {
  const picked = await pickChatDocuments(1);
  return picked[0] ?? null;
}

/**
 * Format raw chat message content (with or without attachments) to a clean preview string.
 */
export function formatLastMessagePreview(rawContent?: string): string {
  if (!rawContent) return 'No messages yet';
  const parsed = parseMessageContent(rawContent);
  if (parsed.sticker) return parsed.sticker.emoji ? `${parsed.sticker.emoji} Sticker` : '🏷️ Sticker';
  if (parsed.attachment) {
    if (parsed.attachment.type === 'image') {
      const count = parsed.attachments?.length ?? 1;
      const label = count > 1 ? `${count} Photos` : 'Photo';
      return parsed.text ? `📷 ${label}: ${parsed.text}` : `📷 ${label}`;
    }
    if (parsed.attachment.type === 'document') {
      return parsed.text ? `📄 ${parsed.text}` : `📄 ${parsed.attachment.name || 'Document'}`;
    }
    if (parsed.attachment.type === 'audio') {
      return '🎤 Voice note';
    }
  }
  return parsed.text || 'No messages yet';
}
