import type { QueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { safeStorage } from './storage';
import { formatLastMessagePreview } from './chat-attachments';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';

export interface ChatItemData {
  id: string;
  name: string;
  subtitle: string;
  time: string;
  timestamp?: number;
  unread: number;
  isGroup: boolean;
  initials: string;
  bgColor: string;
  textColor: string;
  avatarUrl?: string | null;
  isRead?: boolean;
  isPinned?: boolean;
  isArchived?: boolean;
}

const getLastReadStorageKey = (userId: string) => `@lecta_chat_last_read_${userId}`;

let activeOpenConversationId: string | null = null;

export function setActiveConversationId(conversationId: string | null) {
  activeOpenConversationId = conversationId;
}

export function getActiveConversationId(): string | null {
  return activeOpenConversationId;
}

export function formatChatTime(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 3600 * 24));
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return date.toLocaleDateString('en-GB', { weekday: 'short' });
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
}

export async function getLastReadMap(userId: string): Promise<Record<string, number>> {
  try {
    const raw = await safeStorage.getItem(getLastReadStorageKey(userId));
    return safeJsonParse(raw, {});
  } catch {
    return {};
  }
}

let serverReadAvailable = true;
const lastServerSync: Record<string, number> = {};

/** Fire-and-forget: persists "read" on the server (throttled). Silent if the migration is missing. */
function syncReadToServer(userId: string, conversationId: string) {
  if (!serverReadAvailable) return;
  const now = Date.now();
  if (now - (lastServerSync[conversationId] || 0) < 1500) return;
  lastServerSync[conversationId] = now;
  (async () => {
    try {
      const raw = await safeStorage.getItem(`@lecta_privacy_settings_${userId}`);
      const share = safeJsonParse<any>(raw, {}).readReceipts !== false;
      const { error } = await supabase.rpc('mark_conversation_read', {
        p_conversation_id: conversationId,
        p_share_receipt: share,
      });
      if (error && /does not exist|schema cache|not found/i.test(error.message || '')) {
        serverReadAvailable = false;
      }
    } catch {
      // offline: local tracking still works
    }
  })();
}

export async function markConversationRead(
  userId: string,
  conversationId: string,
  queryClient: QueryClient,
  timestampMs: number = Date.now()
): Promise<void> {
  if (!userId || !conversationId) return;

  try {
    const map = await getLastReadMap(userId);
    const prevTs = map[conversationId] || 0;
    const nextTs = Math.max(prevTs, timestampMs);
    if (nextTs > prevTs) {
      map[conversationId] = nextTs;
      await safeStorage.setItem(getLastReadStorageKey(userId), JSON.stringify(map));
    }
  } catch (err) {
    log.warn('Could not persist conversation read timestamp:', err);
  }

  syncReadToServer(userId, conversationId);

  queryClient.setQueryData(['chats', userId], (oldChats: any) => {
    if (!Array.isArray(oldChats)) return oldChats;
    return oldChats.map((c: ChatItemData) =>
      c.id === conversationId ? { ...c, unread: 0, isRead: true } : c
    );
  });
}

export function getTotalUnreadCount(chats?: ChatItemData[]): number {
  if (!Array.isArray(chats)) return 0;
  return chats.reduce((sum, c) => sum + (c.unread > 0 ? c.unread : 0), 0);
}

export async function fetchChatsData(userId: string): Promise<ChatItemData[]> {
  const [{ data: participantsData, error }, lastReadMap] = await Promise.all([
    supabase
      .from('chat_participants')
      .select('is_pinned, is_archived, joined_at, chat_conversations(*)')
      .eq('user_id', userId)
      .eq('is_archived', false),
    getLastReadMap(userId),
  ]);

  if (error) throw error;

  const participants = participantsData || [];
  if (participants.length === 0) return [];

  const uniqueParticipants: any[] = [];
  const seenConvIds = new Set<string>();
  for (const p of participants) {
    const conv = Array.isArray(p.chat_conversations)
      ? p.chat_conversations[0]
      : p.chat_conversations;
    if (conv?.id && !seenConvIds.has(conv.id)) {
      seenConvIds.add(conv.id);
      uniqueParticipants.push(p);
    }
  }

  const directConversationIds = uniqueParticipants
    .map((p: any) => (Array.isArray(p.chat_conversations) ? p.chat_conversations[0] : p.chat_conversations))
    .filter((c: any) => c?.id && !c.is_group)
    .map((c: any) => c.id as string);

  const conversationIds = uniqueParticipants
    .map((p: any) => {
      const conv = Array.isArray(p.chat_conversations)
        ? p.chat_conversations[0]
        : p.chat_conversations;
      return conv?.id;
    })
    .filter(Boolean);

  if (conversationIds.length === 0) return [];

  // Preferred path: one server call gives last message + unread per chat (no per-chat message cap).
  const summaries = await fetchServerSummaries();

  const [{ data: allMessages }, { data: otherParticipants }] = await Promise.all([
    summaries
      ? Promise.resolve({ data: [] as any[] })
      : supabase
      .from('chat_messages')
      .select('id, conversation_id, sender_id, content, created_at')
      .in('conversation_id', conversationIds)
      .order('created_at', { ascending: false })
      .limit(Math.max(conversationIds.length * 30, 120)),
    supabase
      .from('chat_participants')
      .select('conversation_id, user_id, profiles(full_name, avatar_url)')
      .in('conversation_id', directConversationIds)
      .neq('user_id', userId)
      .limit(Math.max(directConversationIds.length * 2, 20)),
  ]);

  const latestMessageMap: Record<string, { content: string; created_at: string }> = {};
  if (summaries) {
    for (const [cid, sm] of Object.entries(summaries)) {
      if (sm.last_created_at) latestMessageMap[cid] = { content: sm.last_content || '', created_at: sm.last_created_at };
    }
  }
  const lastSentByMeTsMap: Record<string, number> = {};
  const messagesByConv: Record<string, { sender_id: string; created_at: string }[]> = {};

  for (const msg of allMessages || []) {
    if (!latestMessageMap[msg.conversation_id]) {
      latestMessageMap[msg.conversation_id] = {
        content: msg.content,
        created_at: msg.created_at,
      };
    }
    if (!messagesByConv[msg.conversation_id]) {
      messagesByConv[msg.conversation_id] = [];
    }
    messagesByConv[msg.conversation_id].push({
      sender_id: msg.sender_id,
      created_at: msg.created_at,
    });

    if (msg.sender_id === userId) {
      const ts = new Date(msg.created_at).getTime();
      if (!lastSentByMeTsMap[msg.conversation_id] || ts > lastSentByMeTsMap[msg.conversation_id]) {
        lastSentByMeTsMap[msg.conversation_id] = ts;
      }
    }
  }

  const participantProfileMap: Record<string, { full_name?: string; avatar_url?: string }> = {};
  for (const op of otherParticipants || []) {
    const prof = Array.isArray(op.profiles) ? op.profiles[0] : op.profiles;
    if (prof) participantProfileMap[op.conversation_id] = prof;
  }

  return uniqueParticipants
    .map((p: any) => {
      const conv = Array.isArray(p.chat_conversations)
        ? p.chat_conversations[0]
        : p.chat_conversations;
      if (!conv) return null;

      const otherProf = participantProfileMap[conv.id];
      const lastMessage = latestMessageMap[conv.id];
      const chatName = conv.is_group
        ? conv.title || 'Group Chat'
        : otherProf?.full_name || conv.title || 'Direct Message';

      const joinedTs = p.joined_at ? new Date(p.joined_at).getTime() : 0;
      const lastReadTs = lastReadMap[conv.id] !== undefined ? lastReadMap[conv.id] : joinedTs;
      const lastSentTs = lastSentByMeTsMap[conv.id] || 0;
      const effectiveReadTs = Math.max(lastReadTs, lastSentTs);

      const unreadCount = summaries
        ? summaries[conv.id]?.unread_count ?? 0
        : (messagesByConv[conv.id] || []).filter((m) => {
            if (m.sender_id === userId) return false;
            return new Date(m.created_at).getTime() > effectiveReadTs;
          }).length;

      return {
        id: conv.id,
        name: chatName,
        subtitle: formatLastMessagePreview(lastMessage?.content),
        time: lastMessage ? formatChatTime(lastMessage.created_at) : formatChatTime(p.joined_at),
        timestamp: lastMessage
          ? new Date(lastMessage.created_at).getTime()
          : joinedTs,
        unread: unreadCount,
        isGroup: conv.is_group,
        initials: chatName.substring(0, 2).toUpperCase(),
        bgColor: conv.color_bg || '#e5e5e5',
        textColor: conv.color_text || '#171717',
        avatarUrl: conv.is_group ? null : otherProf?.avatar_url || null,
        isRead: unreadCount === 0,
        isPinned: p.is_pinned,
        isArchived: p.is_archived,
      } as ChatItemData;
    })
    .filter(Boolean) as ChatItemData[];
}

interface ServerSummary {
  conversation_id: string;
  last_content: string | null;
  last_sender_id: string | null;
  last_created_at: string | null;
  unread_count: number;
}

/** Returns null when the RPC is not deployed yet, so callers use the client-side fallback. */
async function fetchServerSummaries(): Promise<Record<string, ServerSummary> | null> {
  try {
    const { data, error } = await supabase.rpc('get_chat_summaries');
    if (error || !Array.isArray(data)) return null;
    const map: Record<string, ServerSummary> = {};
    for (const row of data as ServerSummary[]) map[row.conversation_id] = row;
    return map;
  } catch {
    return null;
  }
}
