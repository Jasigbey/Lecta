import { safeStorage } from './storage';
import { safeJsonParse } from '../lib/safe-json';

export interface StickerPack {
  key: string;
  label: string;
  icon: string;
  stickers: string[];
}

/** Built-in emoji stickers, sent big and bubble-less. */
export const STICKER_PACKS: StickerPack[] = [
  {
    key: 'faces',
    label: 'Faces',
    icon: '😀',
    stickers: [
      '😀', '😂', '🤣', '😊', '😍', '🥰', '😘', '😎', '🤩', '🥳', '😴', '🤔',
      '😭', '😡', '🥺', '😱', '🤯', '😅', '🙃', '😇', '🤗', '🫡', '🤪', '😬',
    ],
  },
  {
    key: 'love',
    label: 'Love',
    icon: '❤️',
    stickers: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💖', '💕', '💞', '💘',
      '😻', '💌', '🌹', '💐', '🫶', '💋', '🥂', '✨',
    ],
  },
  {
    key: 'study',
    label: 'Study',
    icon: '📚',
    stickers: [
      '📚', '📖', '✏️', '📝', '🎓', '🧠', '💡', '🔬', '🧮', '💻', '☕', '⏰',
      '📅', '✅', '💯', '🏆', '📌', '🔥', '😵‍💫', '🆘',
    ],
  },
  {
    key: 'party',
    label: 'Party',
    icon: '🎉',
    stickers: [
      '🎉', '🎊', '🥳', '🎈', '🎂', '🍕', '🍔', '🍿', '🥤', '🎶', '🎮', '⚽',
      '🏀', '🏖️', '🌴', '🚀', '🌈', '⭐', '👏', '🙌',
    ],
  },
  {
    key: 'animals',
    label: 'Animals',
    icon: '🐶',
    stickers: [
      '🐶', '🐱', '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🦄', '🐢',
      '🐙', '🦋', '🐝', '🐳', '🦉', '🐰', '🐷', '🦖',
    ],
  },
  {
    key: 'hands',
    label: 'Hands',
    icon: '👍',
    stickers: [
      '👍', '👎', '👌', '✌️', '🤞', '🤝', '🙏', '💪', '👋', '🤙', '🫰', '☝️',
      '🤟', '🖖', '👊', '🫂',
    ],
  },
];

export interface SavedSticker {
  id: string;
  url: string;
  width?: number;
  height?: number;
}

const MAX_SAVED = 60;
const key = (userId: string) => `@lecta_my_stickers_${userId}`;

export async function loadSavedStickers(userId: string): Promise<SavedSticker[]> {
  try {
    const raw = await safeStorage.getItem(key(userId));
    const parsed = safeJsonParse(raw, []);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveSavedStickers(userId: string, stickers: SavedSticker[]): Promise<void> {
  try {
    await safeStorage.setItem(key(userId), JSON.stringify(stickers.slice(0, MAX_SAVED)));
  } catch {
    // non-critical
  }
}
