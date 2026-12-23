import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { log } from './logger';

/** messageId -> emoji -> userIds */
export type ReactionMap = Record<string, Record<string, string[]>>;

function addRow(map: ReactionMap, messageId: string, emoji: string, userId: string): ReactionMap {
  const forMsg = { ...(map[messageId] || {}) };
  const users = forMsg[emoji] || [];
  if (users.includes(userId)) return map;
  forMsg[emoji] = [...users, userId];
  return { ...map, [messageId]: forMsg };
}

function removeRow(map: ReactionMap, messageId: string, emoji: string, userId: string): ReactionMap {
  const forMsg = { ...(map[messageId] || {}) };
  const users = (forMsg[emoji] || []).filter((u) => u !== userId);
  if (users.length > 0) forMsg[emoji] = users;
  else delete forMsg[emoji];
  const next = { ...map };
  if (Object.keys(forMsg).length > 0) next[messageId] = forMsg;
  else delete next[messageId];
  return next;
}

/**
 * Shared reactions for a conversation (table `message_reactions`).
 * `available` is false until the migration has been applied; the screen then keeps the old
 * on-device behaviour so nothing breaks.
 */
export function useMessageReactions(conversationId: string | undefined, userId: string | undefined) {
  const [reactions, setReactions] = useState<ReactionMap>({});
  const [available, setAvailable] = useState(false);
  const availableRef = useRef(false);
  const reactionsRef = useRef<ReactionMap>({});
  reactionsRef.current = reactions;

  useEffect(() => {
    if (!conversationId || !userId) return;
    let alive = true;
    setReactions({});

    (async () => {
      const { data, error } = await supabase
        .from('message_reactions')
        .select('message_id, user_id, emoji')
        .eq('conversation_id', conversationId)
        .limit(2000);
      if (!alive) return;
      if (error) {
        availableRef.current = false;
        setAvailable(false);
        return;
      }
      availableRef.current = true;
      setAvailable(true);
      let map: ReactionMap = {};
      for (const r of data || []) map = addRow(map, r.message_id, r.emoji, r.user_id);
      setReactions(map);
    })();

    const channel = supabase
      .channel(`reactions:${conversationId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const r = payload.new as { message_id: string; user_id: string; emoji: string };
            setReactions((prev) => addRow(prev, r.message_id, r.emoji, r.user_id));
          } else if (payload.eventType === 'DELETE') {
            const r = payload.old as { message_id?: string; user_id?: string; emoji?: string };
            if (r.message_id && r.user_id && r.emoji) {
              setReactions((prev) => removeRow(prev, r.message_id!, r.emoji!, r.user_id!));
            }
          }
        }
      )
      .subscribe();

    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [conversationId, userId]);

  /** Optimistic toggle; rolls back if the server refuses. Returns false when the feature is unavailable. */
  const toggle = useCallback(
    async (messageId: string, emoji: string): Promise<boolean> => {
      if (!availableRef.current || !conversationId || !userId) return false;
      const had = (reactionsRef.current[messageId]?.[emoji] || []).includes(userId);
      setReactions((prev) =>
        had ? removeRow(prev, messageId, emoji, userId) : addRow(prev, messageId, emoji, userId)
      );
      const { error } = had
        ? await supabase
            .from('message_reactions')
            .delete()
            .match({ message_id: messageId, user_id: userId, emoji })
        : await supabase
            .from('message_reactions')
            .insert({ message_id: messageId, conversation_id: conversationId, user_id: userId, emoji });
      if (error) {
        log.warn('Reaction update failed, rolling back', error);
        setReactions((prev) =>
          had ? addRow(prev, messageId, emoji, userId) : removeRow(prev, messageId, emoji, userId)
        );
      }
      return true;
    },
    [conversationId, userId]
  );

  return { reactions, available, toggle };
}
