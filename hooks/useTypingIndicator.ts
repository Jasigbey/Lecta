import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

/**
 * Live typing indicators over a Supabase broadcast channel.
 * `notifyTyping` is safe to call on every keystroke; broadcasts are throttled.
 */
export function useTypingIndicator(conversationId: string | undefined, user: User | null) {
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const channelRef = useRef<any>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timeouts = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastSent = useRef(0);
  const isTypingRef = useRef(false);
  const userId = user?.id;
  const fullName = user?.user_metadata?.full_name || 'Classmate';

  useEffect(() => {
    if (!conversationId || !userId) return;
    const channel = supabase.channel(`typing:${conversationId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const { userId: from, fullName: name, isTyping } = payload || {};
        if (!from || from === userId) return;
        if (timeouts.current[from]) clearTimeout(timeouts.current[from]);
        if (isTyping) {
          setTypingUsers((prev) => (prev[from] === (name || 'Classmate') ? prev : { ...prev, [from]: name || 'Classmate' }));
          timeouts.current[from] = setTimeout(() => {
            setTypingUsers((prev) => {
              if (!(from in prev)) return prev;
              const next = { ...prev };
              delete next[from];
              return next;
            });
          }, 3000);
        } else {
          setTypingUsers((prev) => {
            if (!(from in prev)) return prev;
            const next = { ...prev };
            delete next[from];
            return next;
          });
        }
      })
      .subscribe();
    channelRef.current = channel;

    const pendingTimeouts = timeouts.current;
    return () => {
      Object.values(pendingTimeouts).forEach((t) => clearTimeout(t));
      timeouts.current = {};
      if (stopTimer.current) clearTimeout(stopTimer.current);
      setTypingUsers({});
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [conversationId, userId]);

  const broadcast = useCallback(
    (isTyping: boolean) => {
      if (!channelRef.current || !userId) return;
      isTypingRef.current = isTyping;
      try {
        channelRef.current.send({
          type: 'broadcast',
          event: 'typing',
          payload: { userId, fullName, isTyping },
        });
      } catch {
        // non-critical
      }
    },
    [userId, fullName]
  );

  const notifyTyping = useCallback(
    (text: string) => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
      if (text.length === 0) {
        if (isTypingRef.current) broadcast(false);
        return;
      }
      const now = Date.now();
      if (!isTypingRef.current || now - lastSent.current > 2000) {
        lastSent.current = now;
        broadcast(true);
      }
      stopTimer.current = setTimeout(() => broadcast(false), 2500);
    },
    [broadcast]
  );

  const stopTyping = useCallback(() => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (isTypingRef.current) broadcast(false);
  }, [broadcast]);

  return { typingNames: Object.values(typingUsers), notifyTyping, stopTyping };
}
