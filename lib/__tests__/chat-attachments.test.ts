jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, Alert: { alert: jest.fn() } }));
jest.mock('../supabase', () => ({ supabase: {} }));
jest.mock('../logger', () => ({ log: { debug: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));

import {
  parseMessageContent,
  serializeMessageContent,
  serializeParsedContent,
  serializeStickerMessage,
  formatLastMessagePreview,
} from '../chat-attachments';

const img = (n: number) => ({ url: `https://x/${n}.jpg`, type: 'image' as const, name: `${n}.jpg` });

describe('chat message payloads', () => {
  it('parses legacy single attachment into a one item list', () => {
    const raw = JSON.stringify({ text: 'hi', attachment: img(1) });
    const parsed = parseMessageContent(raw);
    expect(parsed.attachment?.url).toBe('https://x/1.jpg');
    expect(parsed.attachments).toHaveLength(1);
  });

  it('round-trips grouped attachments and keeps the legacy field', () => {
    const raw = serializeMessageContent('cap', undefined, undefined, undefined, [img(1), img(2), img(3)]);
    const json = JSON.parse(raw);
    expect(json.attachment.url).toBe('https://x/1.jpg');
    expect(json.attachments).toHaveLength(3);
    const parsed = parseMessageContent(raw);
    expect(parsed.attachments).toHaveLength(3);
    expect(parsed.text).toBe('cap');
  });

  it('writes a single attachment in the legacy shape only', () => {
    const json = JSON.parse(serializeMessageContent('', img(1)));
    expect(json.attachments).toBeUndefined();
    expect(json.attachment.name).toBe('1.jpg');
  });

  it('does not drop grouped attachments when reactions change', () => {
    const raw = serializeMessageContent('', undefined, undefined, undefined, [img(1), img(2)]);
    const next = serializeParsedContent(parseMessageContent(raw), { reactions: { '❤️': ['u1'] } });
    const parsed = parseMessageContent(next);
    expect(parsed.attachments).toHaveLength(2);
    expect(parsed.reactions?.['❤️']).toEqual(['u1']);
  });

  it('previews grouped photos', () => {
    const raw = serializeMessageContent('', undefined, undefined, undefined, [img(1), img(2)]);
    expect(formatLastMessagePreview(raw)).toBe('📷 2 Photos');
  });

  it('leaves plain text untouched', () => {
    expect(serializeMessageContent('hello')).toBe('hello');
    expect(parseMessageContent('hello').text).toBe('hello');
  });
});

describe('sticker payloads', () => {
  it('round-trips an emoji sticker with the emoji kept in text for old clients', () => {
    const raw = serializeStickerMessage({ emoji: '🥳' });
    const json = JSON.parse(raw);
    expect(json.text).toBe('🥳');
    const parsed = parseMessageContent(raw);
    expect(parsed.sticker?.emoji).toBe('🥳');
    expect(formatLastMessagePreview(raw)).toBe('🥳 Sticker');
  });

  it('writes a legacy attachment for image stickers and survives reactions', () => {
    const raw = serializeStickerMessage({ url: 'https://x/s.png' });
    expect(JSON.parse(raw).attachment.sticker).toBe(true);
    const next = serializeParsedContent(parseMessageContent(raw), { reactions: { '❤️': ['u'] } });
    const parsed = parseMessageContent(next);
    expect(parsed.sticker?.url).toBe('https://x/s.png');
    expect(parsed.reactions?.['❤️']).toEqual(['u']);
  });
});
