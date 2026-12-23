jest.mock('../supabase', () => ({ supabase: { storage: { from: jest.fn() } } }));

import { safeJsonParse } from '../safe-json';
import { isPrivateRef, makePrivateRef } from '../chat-files';
import { buildChatRows } from '../chat-rows';
import { toast } from '../toast';
import type { Message } from '../../types/chat';

describe('safeJsonParse', () => {
  it('returns the fallback for corrupt or empty input instead of throwing', () => {
    expect(safeJsonParse('{not json', {})).toEqual({});
    expect(safeJsonParse('', [])).toEqual([]);
    expect(safeJsonParse(null, [1])).toEqual([1]);
    expect(safeJsonParse(undefined, 'x')).toBe('x');
  });

  it('never returns the wrong container kind', () => {
    expect(safeJsonParse('{"a":1}', [])).toEqual([]);
    expect(safeJsonParse('[1,2]', {})).toEqual({});
    expect(safeJsonParse('"str"', {})).toEqual({});
  });

  it('parses valid values', () => {
    expect(safeJsonParse('{"a":1}', {})).toEqual({ a: 1 });
    expect(safeJsonParse('[1,2]', [])).toEqual([1, 2]);
  });
});

describe('private chat file references', () => {
  it('recognises storage references and leaves public URLs alone', () => {
    const ref = makePrivateRef('conv/user/file.png');
    expect(isPrivateRef(ref)).toBe(true);
    expect(isPrivateRef('https://example.com/a.png')).toBe(false);
    expect(isPrivateRef(undefined)).toBe(false);
  });
});

describe('read receipts from the server', () => {
  const m = (id: string, sender: string, iso: string): Message => ({
    id,
    sender_id: sender,
    content: id,
    created_at: new Date(iso).toISOString(),
  });
  const msgs = [m('a', 'me', '2026-12-01T10:00:00Z'), m('b', 'you', '2026-12-01T10:05:00Z')];

  it('uses the peer read time when it is known', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const unread = buildChatRows([msgs[0]], 'me', now, 0);
    expect(unread[0].isReadByPeer).toBe(false);
    const read = buildChatRows([msgs[0]], 'me', now, new Date('2026-12-01T10:01:00Z').getTime());
    expect(read[0].isReadByPeer).toBe(true);
  });

  it('falls back to the reply heuristic when the server value is unknown', () => {
    const rows = buildChatRows(msgs, 'me', new Date('2026-12-01T12:00:00Z'));
    expect(rows.find((r) => r.message.id === 'a')!.isReadByPeer).toBe(true);
  });
});

describe('toast.fromAlert', () => {
  it('classifies messages by wording', () => {
    const seen: string[] = [];
    const off = toast.subscribe((t) => t && seen.push(t.kind));
    toast.fromAlert('Upload Failed', 'Could not upload.');
    toast.fromAlert('Saved', 'Profile updated.');
    toast.fromAlert('Heads up', 'Class starts soon.');
    off();
    expect(seen).toEqual(['error', 'success', 'info']);
  });
});
