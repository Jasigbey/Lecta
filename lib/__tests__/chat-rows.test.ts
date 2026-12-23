import { buildChatRows, formatChatDividerLabel } from '../chat-rows';
import type { Message } from '../../types/chat';

const at = (iso: string) => new Date(iso).toISOString();
const msg = (id: string, sender: string, iso: string): Message => ({
  id,
  sender_id: sender,
  content: id,
  created_at: at(iso),
});

describe('buildChatRows', () => {
  const now = new Date('2026-12-01T12:00:00');

  it('returns rows newest first', () => {
    const rows = buildChatRows(
      [msg('a', 'me', '2026-12-01T10:00:00'), msg('b', 'me', '2026-12-01T10:00:30')],
      'me',
      now
    );
    expect(rows.map((r) => r.message.id)).toEqual(['b', 'a']);
  });

  it('groups consecutive bubbles from one sender and marks tail position', () => {
    const rows = buildChatRows(
      [
        msg('a', 'me', '2026-12-01T10:00:00'),
        msg('b', 'me', '2026-12-01T10:00:20'),
        msg('c', 'me', '2026-12-01T10:00:40'),
        msg('d', 'you', '2026-12-01T10:00:50'),
      ],
      'me',
      now
    );
    const byId = Object.fromEntries(rows.map((r) => [r.message.id, r.position]));
    expect(byId).toEqual({ a: 'first', b: 'middle', c: 'last', d: 'single' });
  });

  it('breaks groups and adds a divider after a long gap', () => {
    const rows = buildChatRows(
      [msg('a', 'me', '2026-12-01T08:00:00'), msg('b', 'me', '2026-12-01T10:00:00')],
      'me',
      now
    );
    const b = rows.find((r) => r.message.id === 'b')!;
    expect(b.dividerLabel).toMatch(/^Today /);
    expect(b.position).toBe('single');
    expect(rows.find((r) => r.message.id === 'a')!.position).toBe('single');
  });

  it('flags only the newest own message', () => {
    const rows = buildChatRows(
      [msg('a', 'me', '2026-12-01T10:00:00'), msg('b', 'you', '2026-12-01T10:00:10'), msg('c', 'me', '2026-12-01T10:00:20')],
      'me',
      now
    );
    expect(rows.filter((r) => r.isLastOwn).map((r) => r.message.id)).toEqual(['c']);
  });

  it('keeps the same key across the optimistic to server swap', () => {
    const temp: Message = { ...msg('temp_1', 'me', '2026-12-01T10:00:00'), clientKey: 'temp_1' };
    const server: Message = { ...msg('uuid-1', 'me', '2026-12-01T10:00:00'), clientKey: 'temp_1' };
    expect(buildChatRows([temp], 'me', now)[0].key).toBe(buildChatRows([server], 'me', now)[0].key);
  });
});

describe('formatChatDividerLabel', () => {
  const now = new Date('2026-12-01T12:00:00');
  it('labels yesterday and older dates', () => {
    expect(formatChatDividerLabel('2026-11-30T09:15:00', now)).toMatch(/^Yesterday /);
    expect(formatChatDividerLabel('2026-03-03T09:15:00', now)).toMatch(/^Mar 3, /);
    expect(formatChatDividerLabel('2025-03-03T09:15:00', now)).toMatch(/2025/);
  });
});
