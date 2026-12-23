import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from 'expo-router';
import type { QueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { safeStorage } from '../lib/storage';
import { markConversationRead, setActiveConversationId } from '../lib/chat-data';
import {
  parseMessageContent,
  serializeMessageContent,
  serializeParsedContent,
  serializeStickerMessage,
  StickerPayload,
  formatLastMessagePreview,
  uploadChatAttachment,
  ChatAttachment,
  PickedMedia,
  ReplyReference,
} from '../lib/chat-attachments';
import type { ContactProfileDetail, GroupMemberItem } from '../components/chat/ChatProfileModal';
import type { Message, PendingUpload, PendingUploadItem } from '../types/chat';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

const PAGE_SIZE = 40;
const CACHE_LIMIT = 60;
const UPLOAD_CONCURRENCY = 3;

function dedupe(msgs: Message[]): Message[] {
  const seen = new Set<string>();
  const out: Message[] = [];
  for (const m of msgs) {
    if (!m || !m.id || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

function newTempId() {
  return `temp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

interface Options {
  conversationId?: string;
  user: User | null;
  queryClient: QueryClient;
  /** Called after the current user sends something so the list can jump to the newest message. */
  onOwnMessage?: () => void;
  initialAvatarUrl?: string | null;
  initialDisplayName?: string | null;
}

/**
 * All message state + I/O for one conversation: cache hydration, pagination, realtime,
 * optimistic sends, multi-attachment uploads (with per-file state), retry, edit and delete.
 * The `messages` array keeps object identity for untouched messages so memoized rows skip work.
 */
export function useChatMessages({
  conversationId,
  user,
  queryClient,
  onOwnMessage,
  initialAvatarUrl = null,
  initialDisplayName = null,
}: Options) {
  const userId = user?.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesRef = useRef<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [chatInfo, setChatInfo] = useState<any>(null);
  const [otherAvatarUrl, setOtherAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [otherDisplayName, setOtherDisplayName] = useState<string | null>(initialDisplayName);
  const [contactProfile, setContactProfile] = useState<ContactProfileDetail | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMemberItem[]>([]);
  const [audioUploading, setAudioUploading] = useState(false);

  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadingIds = useRef<Set<string>>(new Set());
  const onOwnMessageRef = useRef(onOwnMessage);
  onOwnMessageRef.current = onOwnMessage;
  const loadingOlderRef = useRef(false);

  // ───────── state helpers ─────────
  const schedulePersist = useCallback(() => {
    if (!conversationId) return;
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      const clean = messagesRef.current
        .filter((m) => m.status !== 'sending')
        .slice(-CACHE_LIMIT);
      safeStorage
        .setItem(`@lecta_chat_cache_${conversationId}`, JSON.stringify(clean))
        .catch((err) => log.error('Cache persist error:', err));
    }, 500);
  }, [conversationId]);

  useEffect(
    () => () => {
      if (persistTimer.current) clearTimeout(persistTimer.current);
    },
    []
  );

  /** Single write path: updater runs once, ref and state never diverge. */
  const commit = useCallback(
    (updater: (prev: Message[]) => Message[], persist = true) => {
      const next = dedupe(updater(messagesRef.current));
      messagesRef.current = next;
      setMessages(next);
      if (persist) schedulePersist();
    },
    [schedulePersist]
  );

  const patchMessage = useCallback(
    (id: string, patch: Partial<Message> | ((m: Message) => Partial<Message>)) => {
      commit((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m))
      );
    },
    [commit]
  );

  const updateChatPreview = useCallback(
    (content: string, extra: Record<string, unknown> = {}) => {
      if (!userId || !conversationId) return;
      queryClient.setQueryData(['chats', userId], (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((c) =>
          c.id === conversationId ? { ...c, subtitle: formatLastMessagePreview(content), ...extra } : c
        );
      });
    },
    [userId, conversationId, queryClient]
  );

  // ───────── cache hydration (instant first paint) ─────────
  useEffect(() => {
    if (!conversationId) return;
    let alive = true;
    messagesRef.current = [];
    setMessages([]);
    setLoading(true);
    (async () => {
      try {
        const cached = await safeStorage.getItem(`@lecta_chat_cache_${conversationId}`);
        if (cached && alive) {
          const parsed = safeJsonParse(cached, []);
          if (Array.isArray(parsed) && parsed.length > 0 && messagesRef.current.length === 0) {
            const clean = dedupe(parsed).filter((m: Message) => m.status !== 'sending');
            messagesRef.current = clean;
            setMessages(clean);
            setLoading(false);
          }
        }
      } catch (err) {
        log.error('Error hydrating chat cache:', err);
      }
    })();
    return () => {
      alive = false;
    };
  }, [conversationId]);

  // ───────── network fetch ─────────
  const fetchChatDetails = useCallback(async () => {
    if (!conversationId || !userId) return;
    try {
      const { data: convData } = await supabase
        .from('chat_conversations')
        .select('*')
        .eq('id', conversationId)
        .single();

      if (convData) {
        setChatInfo(convData);
        if (!convData.is_group) {
          const { data: others } = await supabase
            .from('chat_participants')
            .select(
              'user_id, profiles(id, full_name, avatar_url, email, student_id, department, year_level, role, phone_number, bio, is_verified, online_status)'
            )
            .eq('conversation_id', conversationId)
            .neq('user_id', userId)
            .limit(1);
          if (others && others.length > 0) {
            const prof = (Array.isArray(others[0].profiles)
              ? others[0].profiles[0]
              : others[0].profiles) as ContactProfileDetail | undefined;
            if (prof) {
              setOtherAvatarUrl(prof.avatar_url || null);
              setOtherDisplayName(prof.full_name || null);
              setContactProfile(prof);
            }
          }
        } else {
          const { data: membersData } = await supabase
            .from('chat_participants')
            .select('user_id, role, profiles(id, full_name, avatar_url, role, department, is_verified)')
            .eq('conversation_id', conversationId);
          if (membersData) {
            setGroupMembers(
              membersData.map((m: any) => ({
                user_id: m.user_id,
                role: m.role,
                profile: Array.isArray(m.profiles) ? m.profiles[0] : m.profiles,
              }))
            );
          }
        }
      }

      const { data: msgData, error: msgError } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);

      if (msgData && !msgError) {
        const server = [...msgData].reverse() as Message[];
        // Keep anything still in flight locally (optimistic / failed), merge with server truth.
        commit((prev) => {
          const serverIds = new Set(server.map((m) => m.id));
          const local = prev.filter(
            (m) => m.id.startsWith('temp_') && !serverIds.has(m.id) && (m.status === 'sending' || m.status === 'failed')
          );
          // Reuse existing objects when unchanged so rows don't re-render on every refetch.
          const prevById = new Map(prev.map((m) => [m.id, m]));
          const merged = server.map((m) => {
            const old = prevById.get(m.id);
            if (old && old.content === m.content && old.is_edited === m.is_edited) return old;
            return { ...m, clientKey: old?.clientKey, status: 'sent' as const };
          });
          return [...merged, ...local];
        });
        setHasMoreOlder(msgData.length === PAGE_SIZE);
        const latest = server[server.length - 1];
        const latestTs = latest?.created_at ? new Date(latest.created_at).getTime() : Date.now();
        markConversationRead(userId, conversationId, queryClient, latestTs);
      }
    } catch (err) {
      log.debug('Error fetching chat details (offline fallback):', err);
    } finally {
      setLoading(false);
    }
  }, [conversationId, userId, commit, queryClient]);

  const loadOlder = useCallback(async () => {
    if (loadingOlderRef.current || !hasMoreOlder || !conversationId) return;
    const oldest = messagesRef.current.find((m) => !m.id.startsWith('temp_'));
    if (!oldest?.created_at) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .lt('created_at', oldest.created_at)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);
      if (data && !error && data.length > 0) {
        const older = [...data].reverse() as Message[];
        commit((prev) => [...older.map((m) => ({ ...m, status: 'sent' as const })), ...prev], false);
        setHasMoreOlder(data.length === PAGE_SIZE);
      } else {
        setHasMoreOlder(false);
      }
    } catch (err) {
      log.error('Error loading older messages:', err);
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [conversationId, hasMoreOlder, commit]);

  // ───────── read receipts: when did the other member(s) last read? ─────────
  const [peerReadAt, setPeerReadAt] = useState<number | undefined>(undefined);
  const refreshPeerRead = useCallback(async () => {
    if (!conversationId || !userId) return;
    const { data, error } = await supabase
      .from('chat_participants')
      .select('read_receipt_at')
      .eq('conversation_id', conversationId)
      .neq('user_id', userId);
    if (error || !data) return; // column not migrated yet: caller falls back to a heuristic
    const times = data
      .map((r: any) => (r.read_receipt_at ? new Date(r.read_receipt_at).getTime() : 0))
      .filter((t: number) => t > 0);
    setPeerReadAt(times.length > 0 ? Math.max(...times) : 0);
  }, [conversationId, userId]);

  // ───────── focus: fetch + realtime ─────────
  useFocusEffect(
    useCallback(() => {
      setActiveConversationId(conversationId || null);
      if (userId && conversationId) markConversationRead(userId, conversationId, queryClient);
      fetchChatDetails();
      refreshPeerRead();
      const readPoll = setInterval(refreshPeerRead, 20000);
      if (!conversationId) return () => setActiveConversationId(null);

      const subscription = supabase
        .channel(`public:chat_messages:conversation_id=eq.${conversationId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'chat_messages',
            filter: `conversation_id=eq.${conversationId}`,
          },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              const incoming = payload.new as Message;
              commit((prev) => {
                if (prev.some((m) => m.id === incoming.id)) return prev;
                const tempIndex = prev.findIndex(
                  (m) =>
                    m.id.startsWith('temp_') &&
                    m.sender_id === incoming.sender_id &&
                    m.content === incoming.content
                );
                if (tempIndex !== -1) {
                  const next = [...prev];
                  next[tempIndex] = {
                    ...incoming,
                    status: 'sent',
                    clientKey: prev[tempIndex].clientKey ?? prev[tempIndex].id,
                  };
                  return next;
                }
                return [...prev, { ...incoming, status: 'sent' }];
              });
              if (userId) {
                const ts = incoming.created_at ? new Date(incoming.created_at).getTime() : Date.now();
                markConversationRead(userId, conversationId, queryClient, ts);
                updateChatPreview(incoming.content, {
                  time: 'Just now',
                  timestamp: ts,
                  unread: 0,
                  isRead: true,
                });
              }
            } else if (payload.eventType === 'UPDATE') {
              const updated = payload.new as Message;
              commit((prev) =>
                prev.map((m) =>
                  m.id === updated.id ? { ...m, ...updated, status: 'sent', clientKey: m.clientKey } : m
                )
              );
            } else if (payload.eventType === 'DELETE') {
              const deletedId = (payload.old as { id?: string }).id;
              if (deletedId) commit((prev) => prev.filter((m) => m.id !== deletedId));
            }
          }
        )
        .subscribe();

      return () => {
        clearInterval(readPoll);
        setActiveConversationId(null);
        supabase.removeChannel(subscription);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [conversationId, userId, queryClient, fetchChatDetails, refreshPeerRead, commit, updateChatPreview])
  );

  // ───────── sending ─────────
  const insertRemote = useCallback(
    async (tempId: string, content: string): Promise<boolean> => {
      if (!conversationId) return false;
      const { error, data } = await supabase
        .from('chat_messages')
        .insert({
          conversation_id: conversationId,
          sender_id: userId || 'demo_user',
          content,
        })
        .select()
        .single();

      if (error?.code === '42501') {
        // Row-level security refused it (e.g. this person blocked you). Retrying can never succeed.
        commit((prev) => prev.filter((m) => m.id !== tempId));
        toast.error("This message couldn't be sent. This person isn't accepting messages from you.");
        return false;
      }
      if (error || !data) {
        log.error('Send error:', error);
        patchMessage(tempId, { status: 'failed' });
        return false;
      }
      commit((prev) => {
        const temp = prev.find((m) => m.id === tempId);
        const alreadyHaveServer = prev.some((m) => m.id === data.id);
        const confirmed: Message = {
          ...(data as Message),
          status: 'sent',
          clientKey: temp?.clientKey ?? tempId,
        };
        if (alreadyHaveServer) return prev.filter((m) => m.id !== tempId);
        return prev.map((m) => (m.id === tempId ? confirmed : m));
      });
      if (userId) queryClient.invalidateQueries({ queryKey: ['chats', userId] });
      return true;
    },
    [conversationId, userId, commit, patchMessage, queryClient]
  );

  const appendOptimistic = useCallback(
    (tempId: string, content: string, pendingUpload?: PendingUpload) => {
      const optimistic: Message = {
        id: tempId,
        clientKey: tempId,
        sender_id: userId || 'demo_user',
        content,
        created_at: new Date().toISOString(),
        status: 'sending',
        pendingUpload,
      };
      commit((prev) => [...prev, optimistic]);
      updateChatPreview(content, { time: 'Just now', timestamp: Date.now() });
      onOwnMessageRef.current?.();
    },
    [userId, commit, updateChatPreview]
  );

  const sendText = useCallback(
    async (text: string, replyTo?: ReplyReference | null) => {
      const trimmed = text.trim();
      if (!trimmed || !conversationId) return;
      const content = serializeMessageContent(trimmed, undefined, replyTo ?? undefined);
      const tempId = newTempId();
      appendOptimistic(tempId, content);
      await insertRemote(tempId, content);
    },
    [conversationId, appendOptimistic, insertRemote]
  );

  const sendSticker = useCallback(
    async (sticker: StickerPayload, replyTo?: ReplyReference | null) => {
      if (!conversationId) return;
      const content = serializeStickerMessage(sticker, replyTo ?? undefined);
      const tempId = newTempId();
      appendOptimistic(tempId, content);
      await insertRemote(tempId, content);
    },
    [conversationId, appendOptimistic, insertRemote]
  );

  /** Uploads every not-yet-uploaded item of an optimistic media message, then sends it. */
  const runUpload = useCallback(
    async (tempId: string, silent = false) => {
      if (uploadingIds.current.has(tempId)) return;
      const start = messagesRef.current.find((m) => m.id === tempId)?.pendingUpload;
      if (!start) return;
      uploadingIds.current.add(tempId);

      const setItem = (index: number, patch: Partial<PendingUploadItem>) =>
        patchMessage(tempId, (m) =>
          m.pendingUpload
            ? {
                pendingUpload: {
                  ...m.pendingUpload,
                  items: m.pendingUpload.items.map((it, i) => (i === index ? { ...it, ...patch } : it)),
                },
              }
            : {}
        );

      try {
        patchMessage(tempId, { status: 'sending' });
        const todo = start.items.map((it, i) => ({ it, i })).filter(({ it }) => it.status !== 'done');
        todo.forEach(({ i }) => setItem(i, { status: 'queued', error: undefined }));

        let cursor = 0;
        let firstError: string | null = null;
        const worker = async () => {
          while (cursor < todo.length) {
            const { it, i } = todo[cursor++];
            setItem(i, { status: 'uploading' });
            try {
              const url = await uploadChatAttachment(it.uri, it.name, it.mimeType, userId || 'demo_user', conversationId);
              const attachment: ChatAttachment = {
                url,
                type: it.type,
                name: it.name,
                size: it.size,
                width: it.width,
                height: it.height,
              };
              setItem(i, { status: 'done', attachment });
            } catch (err: any) {
              log.error('Upload attachment failed:', err);
              firstError = firstError ?? (err?.message || 'Could not upload attachment.');
              setItem(i, { status: 'failed', error: err?.message });
            }
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(UPLOAD_CONCURRENCY, todo.length) }, () => worker())
        );

        const finished = messagesRef.current.find((m) => m.id === tempId)?.pendingUpload;
        if (!finished) return; // deleted while uploading
        if (finished.items.some((it) => it.status !== 'done')) {
          patchMessage(tempId, { status: 'failed' });
          if (firstError && !silent) toast.fromAlert('Upload Failed', firstError);
          return;
        }

        const attachments = finished.items.map((it) => it.attachment!) as ChatAttachment[];
        const content = serializeMessageContent(
          finished.caption,
          undefined,
          finished.replyTo,
          undefined,
          attachments
        );
        // Content is final before the insert so a fast realtime echo still matches this row.
        patchMessage(tempId, { content });
        await insertRemote(tempId, content);
      } finally {
        uploadingIds.current.delete(tempId);
      }
    },
    [userId, conversationId, patchMessage, insertRemote]
  );

  /**
   * Images are grouped into ONE message (iMessage style photo stack).
   * Documents are sent as one message each; the caption rides on the first.
   */
  const sendMedia = useCallback(
    (type: 'image' | 'document', picked: PickedMedia[], caption: string, replyTo?: ReplyReference | null) => {
      if (!conversationId || picked.length === 0) return;
      const toItem = (p: PickedMedia): PendingUploadItem => ({
        uri: p.uri,
        name: p.name,
        size: p.size,
        mimeType: p.mimeType,
        type,
        width: p.width,
        height: p.height,
        status: 'queued',
      });

      const groups: { items: PickedMedia[]; caption: string; replyTo?: ReplyReference }[] =
        type === 'image'
          ? [{ items: picked, caption, replyTo: replyTo ?? undefined }]
          : picked.map((p, i) => ({
              items: [p],
              caption: i === 0 ? caption : '',
              replyTo: i === 0 ? replyTo ?? undefined : undefined,
            }));

      const ids: string[] = [];
      for (const g of groups) {
        const tempId = newTempId();
        ids.push(tempId);
        appendOptimistic(
          tempId,
          serializeMessageContent(g.caption, undefined, g.replyTo),
          { caption: g.caption, items: g.items.map(toItem), replyTo: g.replyTo }
        );
      }
      // Documents upload one after the other (each is its own message); images are one job.
      (async () => {
        for (const id of ids) await runUpload(id);
      })();
    },
    [conversationId, appendOptimistic, runUpload]
  );

  const sendAudio = useCallback(
    async (uri: string, durationSec: number) => {
      if (!userId) return;
      setAudioUploading(true);
      try {
        const fileName = `voice_${Date.now()}.m4a`;
        const url = await uploadChatAttachment(uri, fileName, 'audio/m4a', userId, conversationId);
        const content = serializeMessageContent('', {
          url,
          type: 'audio',
          name: fileName,
          duration: durationSec,
        });
        const tempId = newTempId();
        appendOptimistic(tempId, content);
        await insertRemote(tempId, content);
      } catch (err: any) {
        log.error('Voice note send error:', err);
        toast.fromAlert('Voice Note Failed', err.message || 'Could not send voice note.');
      } finally {
        setAudioUploading(false);
      }
    },
    [userId, appendOptimistic, insertRemote]
  );

  const retry = useCallback(
    async (failed: Message, silent = false) => {
      if (failed.pendingUpload) {
        await runUpload(failed.id, silent);
        return;
      }
      patchMessage(failed.id, { status: 'sending' });
      await insertRemote(failed.id, failed.content);
    },
    [runUpload, patchMessage, insertRemote]
  );

  // ───────── edit / delete / patch ─────────
  const editMessage = useCallback(
    async (id: string, newText: string) => {
      const orig = messagesRef.current.find((m) => m.id === id);
      if (!orig) return;
      const content = serializeParsedContent(parseMessageContent(orig.content), { text: newText });
      patchMessage(id, { content, is_edited: true });
      const { error } = await supabase
        .from('chat_messages')
        .update({ content, is_edited: true })
        .eq('id', id);
      if (error) {
        log.error('Update error:', error);
        toast.fromAlert('Error', 'Failed to update message.');
      } else {
        updateChatPreview(content);
        if (userId) queryClient.invalidateQueries({ queryKey: ['chats', userId] });
      }
    },
    [patchMessage, updateChatPreview, userId, queryClient]
  );

  const deleteMessages = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      commit((prev) => prev.filter((m) => !ids.includes(m.id)));
      const realIds = ids.filter((id) => !id.startsWith('temp_'));
      if (realIds.length === 0) return;
      const { error } = await supabase.from('chat_messages').delete().in('id', realIds);
      if (error) toast.fromAlert('Error', 'Could not delete message.');
    },
    [commit]
  );

  /** Replace a message's stored content (reactions). Peer rows may be rejected by RLS; that is fine. */
  const updateContent = useCallback(
    (id: string, content: string) => {
      patchMessage(id, { content });
      if (!id.startsWith('temp_')) {
        supabase
          .from('chat_messages')
          .update({ content })
          .eq('id', id)
          .then(() => {});
      }
    },
    [patchMessage]
  );

  // ───────── automatic retry of failed sends (no manual tap needed) ─────────
  const retryAttempts = useRef<Record<string, number>>({});
  const retryRef = useRef(retry);
  retryRef.current = retry;
  useEffect(() => {
    const MAX_AUTO = 4;
    const sweep = (reset: boolean) => {
      if (reset) retryAttempts.current = {};
      for (const m of messagesRef.current) {
        if (m.status !== 'failed' || !m.id.startsWith('temp_')) continue;
        const n = retryAttempts.current[m.id] || 0;
        if (n >= MAX_AUTO) continue;
        retryAttempts.current[m.id] = n + 1;
        retryRef.current(m, true);
      }
    };
    const timer = setInterval(() => sweep(false), 12000);
    const net = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) sweep(true);
    });
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') sweep(true);
    });
    return () => {
      clearInterval(timer);
      net();
      app.remove();
    };
  }, []);

  return {
    peerReadAt,
    messages,
    messagesRef,
    loading,
    loadingOlder,
    hasMoreOlder,
    loadOlder,
    chatInfo,
    otherAvatarUrl,
    otherDisplayName,
    contactProfile,
    groupMembers,
    audioUploading,
    sendText,
    sendSticker,
    sendMedia,
    sendAudio,
    retry,
    editMessage,
    deleteMessages,
    updateContent,
  };
}
