import { supabase } from './supabase';
import { log } from './logger';

export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'impersonation' | 'other';

export const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'inappropriate', label: 'Inappropriate content' },
  { key: 'impersonation', label: 'Pretending to be someone else' },
  { key: 'other', label: 'Something else' },
];

export async function fetchBlockedIds(userId: string): Promise<string[]> {
  const { data, error } = await supabase.from('user_blocks').select('blocked_id').eq('blocker_id', userId);
  if (error || !data) return [];
  return data.map((r: any) => r.blocked_id);
}

export async function blockUser(userId: string, targetId: string): Promise<boolean> {
  const { error } = await supabase.from('user_blocks').insert({ blocker_id: userId, blocked_id: targetId });
  if (error && error.code !== '23505') {
    log.warn('Block failed', error);
    return false;
  }
  return true;
}

export async function unblockUser(userId: string, targetId: string): Promise<boolean> {
  const { error } = await supabase.from('user_blocks').delete().match({ blocker_id: userId, blocked_id: targetId });
  return !error;
}

export async function reportContent(input: {
  reporterId: string;
  reportedUserId?: string | null;
  conversationId?: string;
  messageId?: string;
  reason: ReportReason;
  details?: string;
}): Promise<boolean> {
  const { error } = await supabase.from('content_reports').insert({
    reporter_id: input.reporterId,
    reported_user_id: input.reportedUserId ?? null,
    conversation_id: input.conversationId ?? null,
    message_id: input.messageId && !input.messageId.startsWith('temp_') ? input.messageId : null,
    reason: input.reason,
    details: input.details ?? null,
  });
  if (error) log.warn('Report failed', error);
  return !error;
}

export async function setConversationMuted(
  userId: string,
  conversationId: string,
  mutedUntil: Date | null
): Promise<boolean> {
  const { error } = await supabase
    .from('chat_participants')
    .update({ muted_until: mutedUntil ? mutedUntil.toISOString() : null })
    .match({ conversation_id: conversationId, user_id: userId });
  return !error;
}

export async function fetchMutedUntil(userId: string, conversationId: string): Promise<number | null> {
  const { data, error } = await supabase
    .from('chat_participants')
    .select('muted_until')
    .match({ conversation_id: conversationId, user_id: userId })
    .maybeSingle();
  if (error || !data?.muted_until) return null;
  const t = new Date(data.muted_until).getTime();
  return t > Date.now() ? t : null;
}
