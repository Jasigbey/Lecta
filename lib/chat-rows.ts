import type { Message } from '../types/chat';

/**
 * Pure helpers that turn a chronological message array into the rows rendered by the
 * (inverted) chat list: bubble grouping, iMessage-style time dividers and tail placement.
 */

export type GroupPosition = 'single' | 'first' | 'middle' | 'last';

export interface ChatRow {
  /** Stable across optimistic -> confirmed swaps so rows never remount. */
  key: string;
  message: Message;
  /** Position inside a run of consecutive bubbles from the same sender. */
  position: GroupPosition;
  /** Centered time header shown above this row (iMessage "Today 10:21 AM"), or null. */
  dividerLabel: string | null;
  /** True for the newest message sent by the current user (shows Delivered / Read). */
  isLastOwn: boolean;
  /** Heuristic: the other side has posted after this (newest own) message, so they have seen it. */
  isReadByPeer: boolean;
}

/** Bubbles further apart than this are not visually grouped. */
export const GROUP_GAP_MS = 3 * 60 * 1000;
/** A centered time header is inserted after this much silence. */
export const DIVIDER_GAP_MS = 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

function toMs(dateStr?: string): number {
  if (!dateStr) return NaN;
  return new Date(dateStr).getTime();
}

function timeOfDay(d: Date): string {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** iMessage style header: "Today 10:21 AM", "Yesterday 4:05 PM", "Monday 9:00 AM", "Mar 3, 2:15 PM". */
export function formatChatDividerLabel(dateStr?: string, now: Date = new Date()): string {
  const ms = toMs(dateStr);
  if (isNaN(ms)) return '';
  const date = new Date(ms);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(date)) / DAY_MS);
  const time = timeOfDay(date);

  if (diffDays === 0) return `Today ${time}`;
  if (diffDays === 1) return `Yesterday ${time}`;
  if (diffDays > 1 && diffDays < 7) {
    return `${date.toLocaleDateString('en-US', { weekday: 'long' })} ${time}`;
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
  }
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}, ${time}`;
}

function sameDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function messageKey(m: Message): string {
  return m.clientKey || m.id;
}

/**
 * @param chronological messages oldest -> newest
 * @param currentUserId the signed-in user's id
 * @returns rows newest -> oldest, ready for an inverted FlatList
 */
export function buildChatRows(
  chronological: Message[],
  currentUserId: string | undefined,
  now: Date = new Date(),
  /** Latest time (ms) another member read the chat. undefined = unknown, use the heuristic. */
  peerReadAt?: number
): ChatRow[] {
  const n = chronological.length;
  const times = chronological.map((m) => toMs(m.created_at));
  const hasDivider: boolean[] = new Array(n).fill(false);

  for (let i = 0; i < n; i++) {
    if (i === 0) {
      hasDivider[i] = !isNaN(times[i]);
      continue;
    }
    const a = times[i - 1];
    const b = times[i];
    if (isNaN(a) || isNaN(b)) continue;
    hasDivider[i] = b - a >= DIVIDER_GAP_MS || !sameDay(a, b);
  }

  const joinsPrevious = (i: number): boolean => {
    if (i <= 0 || hasDivider[i]) return false;
    const prev = chronological[i - 1];
    const cur = chronological[i];
    if (prev.sender_id !== cur.sender_id) return false;
    const gap = times[i] - times[i - 1];
    return isNaN(gap) || gap < GROUP_GAP_MS;
  };

  let lastOwnIndex = -1;
  if (currentUserId) {
    for (let i = n - 1; i >= 0; i--) {
      if (chronological[i].sender_id === currentUserId) {
        lastOwnIndex = i;
        break;
      }
    }
  }

  const rows: ChatRow[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const withPrev = joinsPrevious(i);
    const withNext = i + 1 < n && joinsPrevious(i + 1);
    const position: GroupPosition =
      withPrev && withNext ? 'middle' : withPrev ? 'last' : withNext ? 'first' : 'single';
    const m = chronological[i];
    rows[n - 1 - i] = {
      key: messageKey(m),
      message: m,
      position,
      dividerLabel: hasDivider[i] ? formatChatDividerLabel(m.created_at, now) || null : null,
      isLastOwn: i === lastOwnIndex,
      isReadByPeer:
        i === lastOwnIndex &&
        (peerReadAt !== undefined
          ? times[i] <= peerReadAt
          : lastOwnIndex < n - 1),
    };
  }
  return rows;
}
