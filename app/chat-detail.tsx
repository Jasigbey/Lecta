import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList as RNFlatList,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  Alert,
  Image,
  Share,
} from 'react-native';
import { FlatList as GHFlatList } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import * as Clipboard from 'expo-clipboard';
import {
  ChevronLeft,
  Paperclip,
  Mic,
  Send,
  Info,
  X,
  Edit2,
  Trash2,
  Reply,
  Pin,
  Copy,
} from 'lucide-react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import {
  useAudioRecorder,
  RecordingPresets,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
  createAudioPlayer,
  AudioPlayer,
} from 'expo-audio';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { safeStorage } from '../lib/storage';
import {
  markConversationRead,
  setActiveConversationId,
  getTotalUnreadCount,
  ChatItemData,
} from '../lib/chat-data';
import {
  parseMessageContent,
  serializeMessageContent,
  formatLastMessagePreview,
  uploadChatAttachment,
  pickChatImage,
  pickChatDocument,
  ChatAttachment,
  PickedMedia,
  ReplyReference,
} from '../lib/chat-attachments';
import { openInAppFile, shareRemoteFile, downloadFileOffline } from '../lib/file-viewer';
import { Message } from '../types/chat';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import { ChatMessageItem } from '../components/chat/ChatMessageItem';
import { MessageContextModal } from '../components/chat/MessageContextModal';
import { AttachmentMenuModal } from '../components/chat/AttachmentMenuModal';
import { AttachmentPreviewModal } from '../components/chat/AttachmentPreviewModal';
import { ImageViewerModal, ViewingImageState } from '../components/chat/ImageViewerModal';
import { DocumentDetailsModal, SelectedDocState } from '../components/chat/DocumentDetailsModal';
import {
  ChatProfileModal,
  ContactProfileDetail,
  GroupMemberItem,
} from '../components/chat/ChatProfileModal';

const formatAudioDuration = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

function getMessageDayKey(dateStr?: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatChatDateDivider(dateStr?: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((todayStart.getTime() - msgDayStart.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return date.toLocaleDateString('en-US', { weekday: 'long' });
  }
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  }
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function deduplicateMessages(msgs: Message[]): Message[] {
  const seen = new Set<string>();
  const result: Message[] = [];
  for (const m of msgs) {
    if (!m || !m.id) continue;
    if (!seen.has(m.id)) {
      seen.add(m.id);
      result.push(m);
    }
  }
  return result;
}

export default function ChatDetailScreen() {
  const { id } = useLocalSearchParams();
  const conversationId = Array.isArray(id) ? id[0] : id;
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const flatListRef = useRef<RNFlatList<Message>>(null);
  const didInitialScrollRef = useRef(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const cachedChats = user?.id
    ? queryClient.getQueryData<ChatItemData[]>(['chats', user.id])
    : undefined;
  const cachedChatItem = cachedChats?.find((c) => c.id === conversationId);

  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatInfo, setChatInfo] = useState<any>(null);
  const [otherAvatarUrl, setOtherAvatarUrl] = useState<string | null>(
    cachedChatItem?.avatarUrl ?? null
  );
  const [otherDisplayName, setOtherDisplayName] = useState<string | null>(
    cachedChatItem && !cachedChatItem.isGroup ? cachedChatItem.name : null
  );
  const [contactProfile, setContactProfile] = useState<ContactProfileDetail | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMemberItem[]>([]);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ReplyReference | null>(null);
  const [contextMenuMsg, setContextMenuMsg] = useState<Message | null>(null);
  const [contextMenuAnchor, setContextMenuAnchor] = useState<PopoverAnchor | null>(null);
  const [pinnedMessageId, setPinnedMessageId] = useState<string | null>(null);
  const [localReactionsMap, setLocalReactionsMap] = useState<
    Record<string, Record<string, string[]>>
  >({});
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [deleteSelectedAnchor, setDeleteSelectedAnchor] = useState<PopoverAnchor | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [attachAnchor, setAttachAnchor] = useState<PopoverAnchor | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  // Hydrate pinned message & local reactions for this conversation
  useEffect(() => {
    if (!conversationId) return;
    safeStorage
      .getItem(`@lecta_chat_pinned_${conversationId}`)
      .then((val) => setPinnedMessageId(val || null))
      .catch(() => {});
    safeStorage
      .getItem(`@lecta_chat_reactions_${conversationId}`)
      .then((val) => {
        if (val) setLocalReactionsMap(JSON.parse(val));
      })
      .catch(() => {});
  }, [conversationId]);

  // Pre-send attachment preview
  const [pendingAttachment, setPendingAttachment] = useState<{
    picked: PickedMedia;
    type: 'image' | 'document';
    caption: string;
  } | null>(null);

  // Fullscreen Image Viewer Modal
  const [viewingImage, setViewingImage] = useState<ViewingImageState | null>(null);

  // Document action modal
  const [selectedDoc, setSelectedDoc] = useState<SelectedDocState | null>(null);
  const [docAnchor, setDocAnchor] = useState<PopoverAnchor | null>(null);
  const [docDownloadProgress, setDocDownloadProgress] = useState<number | null>(null);
  const downloadingDoc = docDownloadProgress !== null;

  // Audio recording
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const recordingTimerRef = useRef<any>(null);

  // Audio playback
  const activePlayerRef = useRef<AudioPlayer | null>(null);
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackPosition, setPlaybackPosition] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);

  // Live Typing Indicators & Broadcast
  const [typingUsers, setTypingUsers] = useState<{ [userId: string]: string }>({});
  const typingChannelRef = useRef<any>(null);
  const typingTimerRef = useRef<any>(null);
  const typingTimeoutsRef = useRef<{ [userId: string]: any }>({});

  const [privacySettings, setPrivacySettings] = useState({
    onlineStatus: true,
    readReceipts: true,
  });

  const persistChatCache = useCallback(
    (updatedMessages: Message[]) => {
      if (!conversationId) return;
      const clean = deduplicateMessages(updatedMessages);
      safeStorage
        .setItem(
          `@lecta_chat_cache_${conversationId}`,
          JSON.stringify(clean.slice(-60))
        )
        .catch((err) => console.error('Cache persist error:', err));
    },
    [conversationId]
  );

  // 1. Instant Cache Hydration on mount for zero latency
  useEffect(() => {
    if (!conversationId) return;
    let isMounted = true;
    (async () => {
      try {
        const cached = await safeStorage.getItem(`@lecta_chat_cache_${conversationId}`);
        if (cached && isMounted) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const clean = deduplicateMessages(parsed);
            setMessages(clean);
            setLoading(false);
            setTimeout(() => {
              flatListRef.current?.scrollToEnd({ animated: false });
            }, 50);
          }
        }
      } catch (err) {
        console.error('Error hydrating chat cache:', err);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [conversationId]);

  // 2. Real-time Typing Broadcast Channel
  useEffect(() => {
    if (!conversationId || !user) return;

    const channel = supabase.channel(`typing:${conversationId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const { userId, fullName, isTyping } = payload || {};
        if (!userId || userId === user.id) return;

        if (isTyping) {
          setTypingUsers((prev) => ({
            ...prev,
            [userId]: fullName || 'Classmate',
          }));

          if (typingTimeoutsRef.current[userId]) {
            clearTimeout(typingTimeoutsRef.current[userId]);
          }

          typingTimeoutsRef.current[userId] = setTimeout(() => {
            setTypingUsers((prev) => {
              const updated = { ...prev };
              delete updated[userId];
              return updated;
            });
          }, 3000);
        } else {
          if (typingTimeoutsRef.current[userId]) {
            clearTimeout(typingTimeoutsRef.current[userId]);
          }
          setTypingUsers((prev) => {
            const updated = { ...prev };
            delete updated[userId];
            return updated;
          });
        }
      })
      .subscribe();

    typingChannelRef.current = channel;

    return () => {
      Object.values(typingTimeoutsRef.current).forEach((t) => clearTimeout(t));
      typingTimeoutsRef.current = {};
      setTypingUsers({});
      if (typingChannelRef.current) {
        supabase.removeChannel(typingChannelRef.current);
        typingChannelRef.current = null;
      }
    };
  }, [conversationId, user]);

  const sendTypingStatus = useCallback(
    (isTyping: boolean) => {
      if (!typingChannelRef.current || !user || !conversationId) return;
      try {
        typingChannelRef.current.send({
          type: 'broadcast',
          event: 'typing',
          payload: {
            userId: user.id,
            fullName: user.user_metadata?.full_name || 'Classmate',
            isTyping,
          },
        });
      } catch (e) {
        // Broadcast errors are non-critical
      }
    },
    [user, conversationId]
  );

  const handleMessageChange = (text: string) => {
    setMessage(text);

    if (!user) return;

    if (text.length > 0) {
      sendTypingStatus(true);
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      typingTimerRef.current = setTimeout(() => {
        sendTypingStatus(false);
      }, 2500);
    } else {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      sendTypingStatus(false);
    }
  };

  useEffect(() => {
    return () => {
      if (activePlayerRef.current) {
        try {
          activePlayerRef.current.pause();
          activePlayerRef.current.release();
        } catch (_) {}
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
    };
  }, []);

  const loadPrivacy = useCallback(async () => {
    if (!user) return;
    try {
      const stored = await safeStorage.getItem(`@lecta_privacy_settings_${user.id}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        setPrivacySettings({
          onlineStatus: parsed.onlineStatus !== undefined ? parsed.onlineStatus : true,
          readReceipts: parsed.readReceipts !== undefined ? parsed.readReceipts : true,
        });
      }
    } catch (e) {
      console.error('Error loading privacy in chat-detail:', e);
    }
  }, [user]);

  const fetchChatDetails = useCallback(async () => {
    if (!conversationId || !user) return;

    try {
      const { data: convData } = await supabase
        .from('chat_conversations')
        .select('*')
        .eq('id', conversationId)
        .single();

      if (convData) {
        setChatInfo(convData);

        if (!convData.is_group) {
          const { data: otherParticipants } = await supabase
            .from('chat_participants')
            .select('user_id, profiles(id, full_name, avatar_url, email, student_id, department, year_level, role, phone_number, bio, is_verified, online_status)')
            .eq('conversation_id', conversationId)
            .neq('user_id', user.id)
            .limit(1);

          if (otherParticipants && otherParticipants.length > 0) {
            const prof = (Array.isArray(otherParticipants[0].profiles)
              ? otherParticipants[0].profiles[0]
              : otherParticipants[0].profiles) as ContactProfileDetail | undefined;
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
            const mappedMembers: GroupMemberItem[] = membersData.map((m: any) => ({
              user_id: m.user_id,
              role: m.role,
              profile: Array.isArray(m.profiles) ? m.profiles[0] : m.profiles,
            }));
            setGroupMembers(mappedMembers);
          }
        }
      }

      // Keyset pagination: Fetch latest 40 messages to maintain ultra-fast heap performance
      const { data: msgData, error: msgError } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(40);

      if (msgData && !msgError) {
        const chronMsg = [...msgData].reverse();
        const clean = deduplicateMessages(chronMsg);
        setMessages(clean);
        persistChatCache(clean);
        setHasMoreOlder(msgData.length === 40);

        const latestMsg = clean[clean.length - 1];
        const latestTs = latestMsg?.created_at ? new Date(latestMsg.created_at).getTime() : Date.now();
        markConversationRead(user.id, conversationId, queryClient, latestTs);
      }
    } catch (err) {
      console.log('Error fetching chat details (offline fallback):', err);
    } finally {
      setLoading(false);
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: false });
      }, 100);
    }
  }, [conversationId, user, persistChatCache, queryClient]);

  const loadOlderMessages = useCallback(async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0 || !conversationId) return;
    const oldestMsg = messages[0];
    if (!oldestMsg?.created_at) return;

    setLoadingOlder(true);
    try {
      const { data: olderData, error: olderError } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .lt('created_at', oldestMsg.created_at)
        .order('created_at', { ascending: false })
        .limit(40);

      if (olderData && !olderError && olderData.length > 0) {
        const olderChron = [...olderData].reverse();
        setMessages((prev) => deduplicateMessages([...olderChron, ...prev]));
        setHasMoreOlder(olderData.length === 40);
      } else {
        setHasMoreOlder(false);
      }
    } catch (err) {
      console.error('Error loading older messages:', err);
    } finally {
      setLoadingOlder(false);
    }
  }, [loadingOlder, hasMoreOlder, messages, conversationId]);

  useFocusEffect(
    useCallback(() => {
      setActiveConversationId(conversationId || null);
      if (user?.id && conversationId) {
        markConversationRead(user.id, conversationId, queryClient);
      }

      loadPrivacy();
      fetchChatDetails();

      if (!conversationId) {
        return () => setActiveConversationId(null);
      }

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
              const newMsg = payload.new as Message;
              setMessages((prev) => {
                if (prev.some((m) => m.id === newMsg.id)) return prev;

                const tempIndex = prev.findIndex(
                  (m) =>
                    m.id.startsWith('temp_') &&
                    m.sender_id === newMsg.sender_id &&
                    m.content === newMsg.content
                );

                let next: Message[];
                if (tempIndex !== -1) {
                  next = [...prev];
                  next[tempIndex] = { ...newMsg, status: 'sent' };
                } else {
                  next = [...prev, newMsg];
                }

                const clean = deduplicateMessages(next);
                persistChatCache(clean);
                return clean;
              });

              // Also update the Chat Home Screen preview and mark read while active
              if (user?.id) {
                const msgTs = newMsg.created_at ? new Date(newMsg.created_at).getTime() : Date.now();
                markConversationRead(user.id, conversationId, queryClient, msgTs);
                queryClient.setQueryData(['chats', user.id], (oldChats: any) => {
                  if (!Array.isArray(oldChats)) return oldChats;
                  return oldChats.map((c) => {
                    if (c.id === conversationId) {
                      return {
                        ...c,
                        subtitle: formatLastMessagePreview(newMsg.content),
                        time: 'Just now',
                        timestamp: msgTs,
                        unread: 0,
                        isRead: true,
                      };
                    }
                    return c;
                  });
                });
              }

              setTimeout(() => {
                flatListRef.current?.scrollToEnd({ animated: true });
              }, 100);
            } else if (payload.eventType === 'UPDATE') {
              const updatedMsg = payload.new as Message;
              setMessages((prev) => {
                const next = prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m));
                const clean = deduplicateMessages(next);
                persistChatCache(clean);
                return clean;
              });
            } else if (payload.eventType === 'DELETE') {
              const deletedId = payload.old.id;
              setMessages((prev) => {
                const next = prev.filter((m) => m.id !== deletedId);
                persistChatCache(next);
                return next;
              });
            }
          }
        )
        .subscribe();

      return () => {
        setActiveConversationId(null);
        supabase.removeChannel(subscription);
      };
    }, [conversationId, user?.id, queryClient, fetchChatDetails, loadPrivacy, persistChatCache])
  );

  const sendMessageWithPayload = async (contentPayload: string) => {
    if (!contentPayload.trim() || !conversationId) return;
    const currentUserId = user?.id || 'demo_user';

    setSending(true);

    if (editingMsgId) {
      const currentEditId = editingMsgId;
      const origMsg = messages.find((m) => m.id === currentEditId);
      const origParsed = origMsg ? parseMessageContent(origMsg.content) : null;
      const newParsed = parseMessageContent(contentPayload);
      const updatedPayload = origParsed
        ? serializeMessageContent(
            newParsed.text,
            origParsed.attachment,
            origParsed.replyTo,
            origParsed.reactions
          )
        : contentPayload;

      setEditingMsgId(null);
      setMessage('');

      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === currentEditId ? { ...m, content: updatedPayload, is_edited: true } : m
        );
        const clean = deduplicateMessages(next);
        persistChatCache(clean);
        return clean;
      });

      const { error } = await supabase
        .from('chat_messages')
        .update({ content: updatedPayload, is_edited: true })
        .eq('id', currentEditId);

      if (error) {
        console.error('Update error:', error);
        Alert.alert('Error', 'Failed to update message.');
      } else if (user?.id) {
        queryClient.setQueryData(['chats', user.id], (oldChats: any) => {
          if (!Array.isArray(oldChats)) return oldChats;
          return oldChats.map((c) => {
            if (c.id === conversationId) {
              return {
                ...c,
                subtitle: formatLastMessagePreview(updatedPayload),
              };
            }
            return c;
          });
        });
        queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
      }
    } else {
      const outgoingParsed = parseMessageContent(contentPayload);
      const activeReply = replyingTo;
      const finalPayload = activeReply
        ? serializeMessageContent(
            outgoingParsed.text,
            outgoingParsed.attachment,
            activeReply,
            outgoingParsed.reactions
          )
        : contentPayload;
      if (activeReply) {
        setReplyingTo(null);
      }

      const tempId = `temp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const optimisticMsg: Message = {
        id: tempId,
        sender_id: currentUserId,
        content: finalPayload,
        created_at: new Date().toISOString(),
        status: 'sending',
      };

      setMessages((prev) => {
        const next = [...prev, optimisticMsg];
        const clean = deduplicateMessages(next);
        persistChatCache(clean);
        return clean;
      });

      // Instantly update the main Chat Screen list with zero latency
      if (user?.id) {
        queryClient.setQueryData(['chats', user.id], (oldChats: any) => {
          if (!Array.isArray(oldChats)) return oldChats;
          return oldChats.map((c) => {
            if (c.id === conversationId) {
              return {
                ...c,
                subtitle: formatLastMessagePreview(finalPayload),
                time: 'Just now',
                timestamp: Date.now(),
              };
            }
            return c;
          });
        });
      }

      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 50);

      const { error, data } = await supabase
        .from('chat_messages')
        .insert({
          conversation_id: conversationId,
          sender_id: currentUserId,
          content: finalPayload,
        })
        .select()
        .single();

      if (error) {
        console.error('Send error:', error);
        setMessages((prev) => {
          const next = prev.map((m) =>
            m.id === tempId ? { ...m, status: 'failed' as const } : m
          );
          const clean = deduplicateMessages(next);
          persistChatCache(clean);
          return clean;
        });
      } else if (data) {
        const sentMsg: Message = { ...data, status: 'sent' };
        setMessages((prev) => {
          const alreadyExists = prev.some((m) => m.id === data.id);
          const next = alreadyExists
            ? prev.filter((m) => m.id !== tempId)
            : prev.map((m) => (m.id === tempId ? sentMsg : m));
          const clean = deduplicateMessages(next);
          persistChatCache(clean);
          return clean;
        });
        if (user?.id) {
          queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
        }
      }
    }

    setSending(false);
  };

  const handleRetryMessage = useCallback(
    async (failedMsg: Message) => {
      if (!conversationId) return;
      const currentUserId = user?.id || 'demo_user';

      // Set status back to sending
      setMessages((prev) =>
        prev.map((m) => (m.id === failedMsg.id ? { ...m, status: 'sending' as const } : m))
      );

      const { error, data } = await supabase
        .from('chat_messages')
        .insert({
          conversation_id: conversationId,
          sender_id: currentUserId,
          content: failedMsg.content,
        })
        .select()
        .single();

      if (error) {
        console.error('Retry send error:', error);
        setMessages((prev) => {
          const next = prev.map((m) =>
            m.id === failedMsg.id ? { ...m, status: 'failed' as const } : m
          );
          const clean = deduplicateMessages(next);
          persistChatCache(clean);
          return clean;
        });
      } else if (data) {
        const sentMsg: Message = { ...data, status: 'sent' };
        setMessages((prev) => {
          const alreadyExists = prev.some((m) => m.id === data.id);
          const next = alreadyExists
            ? prev.filter((m) => m.id !== failedMsg.id)
            : prev.map((m) => (m.id === failedMsg.id ? sentMsg : m));
          const clean = deduplicateMessages(next);
          persistChatCache(clean);
          return clean;
        });
      }
    },
    [conversationId, user?.id, persistChatCache]
  );

  const handleSend = () => {
    if (!message.trim()) return;
    const content = message.trim();
    setMessage('');
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
    sendTypingStatus(false);
    sendMessageWithPayload(content);
  };

  const handlePickImage = async (fromCamera: boolean) => {
    setShowAttachMenu(false);
    if (Platform.OS !== 'web') {
      await new Promise((r) => setTimeout(r, Platform.OS === 'android' ? 300 : 150));
    }
    try {
      const picked = await pickChatImage(fromCamera);
      if (!picked) return;

      setPendingAttachment({
        picked,
        type: 'image',
        caption: message.trim(),
      });
      setMessage('');
    } catch (err: any) {
      console.error('Image pick error:', err);
      Alert.alert('Image Selection Failed', err.message || 'Could not access photo.');
    }
  };

  const handlePickDocument = async () => {
    setShowAttachMenu(false);
    if (Platform.OS !== 'web') {
      await new Promise((r) => setTimeout(r, Platform.OS === 'android' ? 300 : 150));
    }
    try {
      const picked = await pickChatDocument();
      if (!picked) return;

      setPendingAttachment({
        picked,
        type: 'document',
        caption: message.trim(),
      });
      setMessage('');
    } catch (err: any) {
      console.error('Document pick error:', err);
      Alert.alert('Document Selection Failed', err.message || 'Could not select document.');
    }
  };

  const handleSendPendingAttachment = async () => {
    if (!pendingAttachment) return;

    const currentUserId = user?.id || 'demo_user';
    const { picked, type, caption } = pendingAttachment;
    setUploadingAttachment(true);
    setPendingAttachment(null);

    try {
      const publicUrl = await uploadChatAttachment(
        picked.uri,
        picked.name,
        picked.mimeType,
        currentUserId
      );
      const attachment: ChatAttachment = {
        url: publicUrl,
        type,
        name: picked.name,
        size: picked.size,
        width: picked.width,
        height: picked.height,
      };
      const payload = serializeMessageContent(caption, attachment);
      await sendMessageWithPayload(payload);
    } catch (err: any) {
      console.error('Upload attachment failed:', err);
      Alert.alert('Upload Failed', err.message || 'Could not upload attachment.');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const startRecording = async () => {
    try {
      const { status } = await requestRecordingPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Microphone Permission Required',
          'Please allow microphone access to record voice notes.'
        );
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setIsRecording(true);
      setRecordingDuration(0);
      recordingTimerRef.current = setInterval(
        () => setRecordingDuration((prev) => prev + 1),
        1000
      );
    } catch (err: any) {
      console.error('Failed to start recording:', err);
      Alert.alert('Recording Error', 'Could not access microphone.');
    }
  };

  const cancelRecording = async () => {
    try {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      await audioRecorder.stop();
      setIsRecording(false);
      setRecordingDuration(0);
    } catch (e) {
      console.error('Error canceling recording:', e);
    }
  };

  const stopAndSendRecording = async () => {
    if (!user) return;
    try {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      setIsRecording(false);
      setUploadingAttachment(true);
      await audioRecorder.stop();
      const uri = audioRecorder.uri;
      if (!uri) throw new Error('No audio recorded');
      const fileName = `voice_${Date.now()}.m4a`;
      const publicUrl = await uploadChatAttachment(uri, fileName, 'audio/m4a', user.id);
      const attachment: ChatAttachment = {
        url: publicUrl,
        type: 'audio',
        name: fileName,
        duration: recordingDuration,
      };
      const payload = serializeMessageContent('', attachment);
      await sendMessageWithPayload(payload);
      setRecordingDuration(0);
    } catch (err: any) {
      console.error('Voice note send error:', err);
      Alert.alert('Voice Note Failed', err.message || 'Could not send voice note.');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handlePlayAudio = async (audioUrl: string) => {
    try {
      if (activePlayerRef.current && playingAudioUrl === audioUrl) {
        if (isPlaying) {
          activePlayerRef.current.pause();
          setIsPlaying(false);
        } else {
          activePlayerRef.current.play();
          setIsPlaying(true);
        }
        return;
      }
      if (activePlayerRef.current) {
        try {
          activePlayerRef.current.pause();
          activePlayerRef.current.release();
        } catch (_) {}
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const player = createAudioPlayer(audioUrl);
      activePlayerRef.current = player;
      setPlayingAudioUrl(audioUrl);
      setIsPlaying(true);
      player.play();

      player.addListener('playbackStatusUpdate', (status) => {
        if (status.isLoaded) {
          setPlaybackPosition(status.currentTime);
          setPlaybackDuration(status.duration || 0);
          if (status.didJustFinish) {
            setIsPlaying(false);
            setPlaybackPosition(0);
          }
        }
      });
    } catch (err) {
      console.error('Audio playback error:', err);
      Alert.alert('Audio Error', 'Could not play voice note.');
    }
  };

  const handleDownloadDoc = async () => {
    if (!selectedDoc) return;
    setDocDownloadProgress(0.04);
    try {
      const localUri = await downloadFileOffline(
        selectedDoc.id,
        selectedDoc.url,
        selectedDoc.name,
        undefined,
        (progress) => setDocDownloadProgress(progress)
      );
      if (localUri) {
        Alert.alert(
          'Saved to Device',
          `'${selectedDoc.name}' has been downloaded for offline access.`
        );
      }
    } catch (e: any) {
      Alert.alert('Download Error', e.message || 'Could not download document.');
    } finally {
      setDocDownloadProgress(null);
      setSelectedDoc(null);
    }
  };

  const handleShareDoc = async () => {
    if (!selectedDoc) return;
    const docToShare = selectedDoc;
    setSelectedDoc(null);
    await shareRemoteFile(docToShare.url, docToShare.name);
  };

  const handleOpenDocDirectly = async () => {
    if (!selectedDoc) return;
    const docToOpen = selectedDoc;
    setSelectedDoc(null);
    await openInAppFile(docToOpen.url, docToOpen.name);
  };

  const handleMessageLongPress = useCallback((msg: Message, anchor?: PopoverAnchor | null) => {
    setContextMenuAnchor(anchor ?? null);
    setContextMenuMsg(msg);
  }, []);

  const handleReplyToMessage = useCallback(
    (msg: Message) => {
      const parsed = parseMessageContent(msg.content);
      const peerName =
        otherDisplayName || cachedChatItem?.name || chatInfo?.title || 'Chat';
      const senderLabel = msg.sender_id === user?.id ? 'You' : peerName;
      const snippet =
        parsed.text?.trim() ||
        (parsed.attachment?.type === 'image'
          ? 'Photo'
          : parsed.attachment?.type === 'audio'
          ? 'Voice message'
          : parsed.attachment?.name || 'Attachment');

      setEditingMsgId(null);
      setReplyingTo({
        id: msg.id,
        senderName: senderLabel,
        text: snippet,
      });
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    [user?.id, otherDisplayName, cachedChatItem?.name, chatInfo?.title]
  );

  const handleCopyMessage = useCallback(async (msg: Message) => {
    const parsed = parseMessageContent(msg.content);
    const textToCopy = parsed.text?.trim() || formatLastMessagePreview(msg.content);
    if (textToCopy) {
      await Clipboard.setStringAsync(textToCopy);
    }
  }, []);

  const handleEditMessage = useCallback((msg: Message) => {
    const parsed = parseMessageContent(msg.content);
    setReplyingTo(null);
    setMessage(parsed.text);
    setEditingMsgId(msg.id);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, []);

  const handlePinMessage = useCallback(
    (msg: Message) => {
      const nextPinnedId = pinnedMessageId === msg.id ? null : msg.id;
      setPinnedMessageId(nextPinnedId);
      if (!conversationId) return;
      if (nextPinnedId) {
        safeStorage.setItem(`@lecta_chat_pinned_${conversationId}`, nextPinnedId).catch(() => {});
      } else {
        safeStorage.removeItem(`@lecta_chat_pinned_${conversationId}`).catch(() => {});
      }
    },
    [pinnedMessageId, conversationId]
  );

  const handleForwardMessage = useCallback(async (msg: Message) => {
    const parsed = parseMessageContent(msg.content);
    const shareText = parsed.text?.trim() || parsed.attachment?.url || '';
    if (!shareText) return;
    try {
      await Share.share({ message: shareText });
    } catch {
      // Ignore user cancel
    }
  }, []);

  const handleDeleteMessage = useCallback(
    async (msg: Message) => {
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== msg.id);
        persistChatCache(next);
        return next;
      });
      if (pinnedMessageId === msg.id) {
        setPinnedMessageId(null);
        if (conversationId) {
          safeStorage.removeItem(`@lecta_chat_pinned_${conversationId}`).catch(() => {});
        }
      }
      const { error } = await supabase.from('chat_messages').delete().eq('id', msg.id);
      if (error) Alert.alert('Error', 'Could not delete message.');
    },
    [pinnedMessageId, conversationId]
  );

  const handleToggleReaction = useCallback(
    (msg: Message, emoji: string) => {
      const uid = user?.id || 'demo_user';
      const parsed = parseMessageContent(msg.content);
      const currentForMsg: Record<string, string[]> = {
        ...(parsed.reactions || {}),
        ...(localReactionsMap[msg.id] || {}),
      };
      const existingUsers = currentForMsg[emoji] || [];
      const hasReacted = existingUsers.includes(uid);
      const nextUsers = hasReacted
        ? existingUsers.filter((id) => id !== uid)
        : [...existingUsers, uid];

      const nextForMsg: Record<string, string[]> = { ...currentForMsg };
      if (nextUsers.length > 0) {
        nextForMsg[emoji] = nextUsers;
      } else {
        delete nextForMsg[emoji];
      }

      setLocalReactionsMap((prev) => {
        const updated = { ...prev, [msg.id]: nextForMsg };
        if (conversationId) {
          safeStorage
            .setItem(`@lecta_chat_reactions_${conversationId}`, JSON.stringify(updated))
            .catch(() => {});
        }
        return updated;
      });

      const nextPayload = serializeMessageContent(
        parsed.text,
        parsed.attachment,
        parsed.replyTo,
        Object.keys(nextForMsg).length > 0 ? nextForMsg : undefined
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, content: nextPayload } : m))
      );

      // Persist to backend if sender owns the row (fail silently if RLS restricts peer rows)
      if (!msg.id.startsWith('temp_')) {
        supabase
          .from('chat_messages')
          .update({ content: nextPayload })
          .eq('id', msg.id)
          .then(() => {});
      }
    },
    [user?.id, localReactionsMap, conversationId]
  );

  const scrollToMessageById = useCallback(
    (targetId: string) => {
      const idx = messages.findIndex((m) => m.id === targetId);
      if (idx >= 0) {
        flatListRef.current?.scrollToIndex({
          index: idx,
          animated: true,
          viewPosition: 0.45,
        });
      }
    },
    [messages]
  );

  const handleEnterSelectMode = useCallback((msg: Message) => {
    setSelectionMode(true);
    setSelectedMsgIds([msg.id]);
  }, []);

  const handleToggleSelectMessage = useCallback((msg: Message) => {
    setSelectedMsgIds((prev) =>
      prev.includes(msg.id) ? prev.filter((id) => id !== msg.id) : [...prev, msg.id]
    );
  }, []);

  const handleCopySelected = useCallback(async () => {
    const selectedTexts = messages
      .filter((m) => selectedMsgIds.includes(m.id))
      .map((m) => parseMessageContent(m.content).text?.trim() || formatLastMessagePreview(m.content))
      .filter(Boolean);
    if (selectedTexts.length > 0) {
      await Clipboard.setStringAsync(selectedTexts.join('\n'));
    }
    setSelectionMode(false);
    setSelectedMsgIds([]);
  }, [messages, selectedMsgIds]);

  const handleDeleteSelected = useCallback(() => {
    const ownSelected = messages.filter(
      (m) => selectedMsgIds.includes(m.id) && m.sender_id === user?.id
    );
    if (ownSelected.length === 0) {
      Alert.alert('Cannot Delete', 'You can only delete your own messages.');
      return;
    }
    setPendingDeleteIds(ownSelected.map((m) => m.id));
  }, [messages, selectedMsgIds, user?.id]);

  const glassPillBg = isDarkMode
    ? 'rgba(34, 36, 42, 0.78)'
    : 'rgba(255, 255, 255, 0.82)';
  const glassBorder = isDarkMode
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(0, 0, 0, 0.08)';
  const headerTotalHeight = insets.top + 66;

  const renderMessageItem = useCallback(
    ({ item, index }: { item: Message; index: number }) => {
      const isMe = item.sender_id === user?.id;
      const prevMsg = index > 0 ? messages[index - 1] : null;
      const showDateHeader =
        !prevMsg || getMessageDayKey(item.created_at) !== getMessageDayKey(prevMsg.created_at);
      const dateLabel = showDateHeader ? formatChatDateDivider(item.created_at) : '';

      return (
        <View>
          {showDateHeader && dateLabel ? (
            <View style={styles.datePillWrap}>
              <View
                style={[
                  styles.datePill,
                  { backgroundColor: glassPillBg, borderColor: glassBorder },
                ]}
              >
                <Text style={[styles.datePillText, { color: colors.text }]}>
                  {dateLabel}
                </Text>
              </View>
            </View>
          ) : null}
          <ChatMessageItem
            message={item}
            isMe={isMe}
            currentUserId={user?.id}
            colors={colors}
            isDarkMode={isDarkMode}
            readReceipts={privacySettings.readReceipts}
            playingAudioUrl={playingAudioUrl}
            isPlaying={isPlaying}
            playbackPosition={playbackPosition}
            playbackDuration={playbackDuration}
            localReactions={localReactionsMap[item.id]}
            selectionMode={selectionMode}
            isSelected={selectedMsgIds.includes(item.id)}
            onPlayAudio={handlePlayAudio}
            onViewImage={setViewingImage}
            onSelectDoc={(doc, anchor) => {
              setDocAnchor(anchor ?? null);
              setSelectedDoc(doc);
            }}
            onLongPress={handleMessageLongPress}
            onSwipeReply={handleReplyToMessage}
            onPressReplyQuote={scrollToMessageById}
            onToggleReaction={handleToggleReaction}
            onToggleSelect={handleToggleSelectMessage}
            onRetry={handleRetryMessage}
          />
        </View>
      );
    },
    [
      messages,
      user?.id,
      colors,
      isDarkMode,
      glassPillBg,
      glassBorder,
      privacySettings.readReceipts,
      playingAudioUrl,
      isPlaying,
      playbackPosition,
      playbackDuration,
      localReactionsMap,
      selectionMode,
      selectedMsgIds,
      handlePlayAudio,
      handleMessageLongPress,
      handleReplyToMessage,
      scrollToMessageById,
      handleToggleReaction,
      handleToggleSelectMessage,
      handleRetryMessage,
    ]
  );

  const typingNames = Object.values(typingUsers);
  const typingLabel =
    typingNames.length === 1
      ? `${typingNames[0]} is typing...`
      : typingNames.length > 1
      ? `${typingNames[0]} and ${typingNames.length - 1} other${
          typingNames.length > 2 ? 's' : ''
        } are typing...`
      : null;

  const isGroupChat = chatInfo?.is_group ?? cachedChatItem?.isGroup ?? false;
  const chatName = isGroupChat
    ? chatInfo?.title || cachedChatItem?.name || 'Group Chat'
    : otherDisplayName || cachedChatItem?.name || chatInfo?.title || 'Chat';
  const initials = chatName.substring(0, 2).toUpperCase();
  const bgColor = chatInfo?.color_bg || cachedChatItem?.bgColor || '#dbeafe';
  const textColor = chatInfo?.color_text || cachedChatItem?.textColor || '#1d4ed8';

  const otherUnreadCount = getTotalUnreadCount(
    cachedChats?.filter((c) => c.id !== conversationId)
  );

  // Shared media count for the profile info sheet
  const sharedFilesCount = messages.filter((m) => {
    const parsed = parseMessageContent(m.content);
    return (
      parsed.attachment?.type === 'image' ||
      parsed.attachment?.type === 'document' ||
      parsed.attachment?.type === 'audio'
    );
  }).length;

  const isDirectOnline =
    !isGroupChat && privacySettings.onlineStatus && contactProfile?.online_status !== false;

  const pinnedMessage = pinnedMessageId
    ? messages.find((m) => m.id === pinnedMessageId) ?? null
    : null;
  const pinnedSnippet = pinnedMessage
    ? parseMessageContent(pinnedMessage.content).text?.trim() ||
      formatLastMessagePreview(pinnedMessage.content)
    : '';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />

      {/* FLOATING LIQUID GLASS HEADER PILLS (transparent between pills) */}
      <View
        pointerEvents="box-none"
        style={[
          styles.header,
          { paddingTop: insets.top + 8 },
        ]}
      >
        {/* Left Floating Back Pill (with optional unread badge like Telegram) */}
        <TouchableOpacity
          style={[
            styles.backBtn,
            otherUnreadCount > 0 ? styles.backBtnWithBadge : styles.backBtnCircle,
            { backgroundColor: glassPillBg, borderColor: glassBorder },
          ]}
          onPress={() => router.back()}
          activeOpacity={0.78}
        >
          <BlurView
            intensity={isDarkMode ? 75 : 85}
            tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={StyleSheet.absoluteFill}
          />
          <ChevronLeft size={22} color={colors.text} />
          {otherUnreadCount > 0 && (
            <View
              style={[
                styles.backBadgeCircle,
                { backgroundColor: isDarkMode ? '#ffffff' : colors.primary },
              ]}
            >
              <Text
                style={[
                  styles.backBadgeText,
                  { color: isDarkMode ? '#000000' : '#ffffff' },
                ]}
              >
                {otherUnreadCount > 99 ? '99+' : otherUnreadCount}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Center Clickable Name & Status Glass Pill */}
        <TouchableOpacity
          style={[
            styles.contactPill,
            { backgroundColor: glassPillBg, borderColor: glassBorder },
          ]}
          onPress={() => setProfileModalVisible(true)}
          activeOpacity={0.78}
        >
          <BlurView
            intensity={isDarkMode ? 75 : 85}
            tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={StyleSheet.absoluteFill}
          />
          <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>
            {chatName}
          </Text>
          <View style={styles.statusRow}>
            {isDirectOnline && <View style={styles.onlineDot} />}
            <Text style={[styles.contactStatus, { color: colors.textSecondary }]} numberOfLines={1}>
              {isGroupChat
                ? groupMembers.length > 0
                  ? `${groupMembers.length} members`
                  : 'Group Chat'
                : isDirectOnline
                ? 'Active now'
                : 'Chat'}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Right Clickable Profile Avatar */}
        <TouchableOpacity
          onPress={() => setProfileModalVisible(true)}
          activeOpacity={0.78}
          style={[styles.avatarTouchWrap, { borderColor: glassBorder }]}
        >
          {!isGroupChat && otherAvatarUrl ? (
            <Image source={{ uri: otherAvatarUrl }} style={styles.avatarImage} />
          ) : (
            <View style={[styles.avatarCircle, { backgroundColor: bgColor }]}>
              <Text style={[styles.avatarText, { color: textColor }]}>{initials}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* FLOATING PINNED MESSAGE BAR */}
      {pinnedMessage && (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => scrollToMessageById(pinnedMessage.id)}
          style={[
            styles.pinnedBanner,
            {
              top: headerTotalHeight + 4,
              backgroundColor: glassPillBg,
              borderColor: glassBorder,
            },
          ]}
        >
          <BlurView
            intensity={isDarkMode ? 75 : 85}
            tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={StyleSheet.absoluteFill}
          />
          <Pin size={15} color="#2563eb" style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.pinnedLabel}>Pinned Message</Text>
            <Text style={[styles.pinnedText, { color: colors.text }]} numberOfLines={1}>
              {pinnedSnippet}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => handlePinMessage(pinnedMessage)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={{ paddingLeft: 8 }}
          >
            <X size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </TouchableOpacity>
      )}

      {/* VIRTUALIZED MESSAGE LIST */}
      <GHFlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item, index) => (item.id ? item.id : `msg-${index}`)}
        renderItem={renderMessageItem}
        onScroll={(e) => {
          if (e.nativeEvent.contentOffset.y < 80 && hasMoreOlder && !loadingOlder) {
            loadOlderMessages();
          }
        }}
        onScrollToIndexFailed={(info) => {
          setTimeout(() => {
            flatListRef.current?.scrollToOffset({
              offset: Math.max(0, info.averageItemLength * info.index),
              animated: true,
            });
          }, 80);
        }}
        scrollEventThrottle={100}
        ListHeaderComponent={
          <>
            {loadingOlder && (
              <View style={{ alignItems: 'center', paddingVertical: 12 }}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            )}

            {isGroupChat && (
              <View
                style={[
                  styles.noticeBox,
                  {
                    backgroundColor: isDarkMode ? '#1e3a8a' : '#eff6ff',
                    borderColor: isDarkMode ? '#2563eb' : '#bfdbfe',
                  },
                ]}
              >
                <Info size={14} color="#2563eb" style={{ marginRight: 6, marginTop: 2 }} />
                <Text
                  style={[styles.noticeText, { color: isDarkMode ? '#93c5fd' : '#1e40af' }]}
                >
                  <Text style={{ fontWeight: '800' }}>{chatName}</Text> was created.
                </Text>
              </View>
            )}
          </>
        }
        style={styles.chatArea}
        contentContainerStyle={[
          styles.chatContent,
          { paddingTop: headerTotalHeight + (pinnedMessage ? 60 : 12) },
        ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          onContentSizeChange={() => {
            if (!didInitialScrollRef.current && messages.length > 0) {
              didInitialScrollRef.current = true;
              flatListRef.current?.scrollToEnd({ animated: false });
            }
          }}
        />

      {/* COMPOSER & VOICE RECORDING CONTROLS */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        {typingLabel ? (
          <View
            style={[
              styles.typingIndicatorBar,
              { backgroundColor: colors.background, borderTopColor: colors.cardBorder },
            ]}
          >
            <View style={styles.typingDotWrap}>
              <View style={[styles.typingDot, { backgroundColor: '#2563eb' }]} />
              <View style={[styles.typingDot, { backgroundColor: '#2563eb', opacity: 0.6 }]} />
              <View style={[styles.typingDot, { backgroundColor: '#2563eb', opacity: 0.3 }]} />
            </View>
            <Text style={[styles.typingIndicatorText, { color: colors.textSecondary }]}>
              {typingLabel}
            </Text>
          </View>
        ) : null}
        {uploadingAttachment && (
          <View
            style={[
              styles.uploadBanner,
              { backgroundColor: colors.card, borderTopColor: colors.cardBorder },
            ]}
          >
            <ActivityIndicator size="small" color="#2563eb" style={{ marginRight: 8 }} />
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>
              Uploading attachment...
            </Text>
          </View>
        )}
        {editingMsgId && (
          <View
            style={[
              styles.editBanner,
              { backgroundColor: colors.card, borderTopColor: colors.cardBorder },
            ]}
          >
            <Edit2 size={16} color="#2563eb" style={{ marginRight: 8 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#2563eb', fontSize: 13, fontWeight: '700' }}>
                Editing Message
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setEditingMsgId(null);
                setMessage('');
              }}
            >
              <X size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}
        {replyingTo && (
          <View
            style={[
              styles.replyBanner,
              {
                backgroundColor: glassPillBg,
                borderColor: glassBorder,
              },
            ]}
          >
            <BlurView
              intensity={isDarkMode ? 75 : 85}
              tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={StyleSheet.absoluteFill}
            />
            <Reply size={16} color="#2563eb" style={{ marginRight: 8 }} />
            <View style={styles.replyBannerLine} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyBannerSender} numberOfLines={1}>
                Reply to {replyingTo.senderName}
              </Text>
              <Text
                style={[styles.replyBannerText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {replyingTo.text}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setReplyingTo(null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{ paddingLeft: 8 }}
            >
              <X size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}
        {selectionMode ? (
          <View
            style={[
              styles.selectionBar,
              {
                marginBottom: Math.max(insets.bottom, 10),
                backgroundColor: glassPillBg,
                borderColor: glassBorder,
              },
            ]}
          >
            <BlurView
              intensity={isDarkMode ? 75 : 85}
              tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={StyleSheet.absoluteFill}
            />
            <TouchableOpacity
              onPress={() => {
                setSelectionMode(false);
                setSelectedMsgIds([]);
              }}
              style={styles.selectionActionBtn}
            >
              <Text style={[styles.selectionCancelText, { color: colors.text }]}>Cancel</Text>
            </TouchableOpacity>

            <Text style={[styles.selectionCountText, { color: colors.textSecondary }]}>
              {selectedMsgIds.length} selected
            </Text>

            <View style={styles.selectionRightActions}>
              <TouchableOpacity
                onPress={handleCopySelected}
                disabled={selectedMsgIds.length === 0}
                style={styles.selectionActionBtn}
              >
                <Copy
                  size={20}
                  color={selectedMsgIds.length > 0 ? '#2563eb' : colors.textMuted}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={(e) => {
                  setDeleteSelectedAnchor(getAnchorFromEvent(e));
                  handleDeleteSelected();
                }}
                disabled={selectedMsgIds.length === 0}
                style={styles.selectionActionBtn}
              >
                <Trash2
                  size={20}
                  color={selectedMsgIds.length > 0 ? '#ef4444' : colors.textMuted}
                />
              </TouchableOpacity>
            </View>
          </View>
        ) : isRecording ? (
          <View
            style={[
              styles.recordingBar,
              {
                marginHorizontal: 12,
                marginBottom: Math.max(insets.bottom, 10),
                backgroundColor: glassPillBg,
                borderColor: glassBorder,
              },
            ]}
          >
            <BlurView
              intensity={isDarkMode ? 75 : 85}
              tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.recDot} />
            <Text style={[styles.recDurationText, { color: '#ef4444' }]}>
              {formatAudioDuration(recordingDuration)}
            </Text>
            <Text style={[styles.recHintText, { color: colors.textSecondary }]}>
              Recording voice note...
            </Text>
            <TouchableOpacity
              style={styles.recCancelBtn}
              onPress={cancelRecording}
              activeOpacity={0.7}
            >
              <Trash2 size={20} color="#ef4444" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.recSendBtn}
              onPress={stopAndSendRecording}
              activeOpacity={0.8}
            >
              <Send size={18} color="#ffffff" />
            </TouchableOpacity>
          </View>
        ) : (
          <View
            style={[
              styles.composerRow,
              { paddingBottom: Math.max(insets.bottom, 10) },
            ]}
          >
            {/* Left Floating Glass Attach Button */}
            <TouchableOpacity
              style={[
                styles.floatingCircleBtn,
                { backgroundColor: glassPillBg, borderColor: glassBorder },
              ]}
              onPress={(e) => {
                setAttachAnchor(getAnchorFromEvent(e));
                setShowAttachMenu(true);
              }}
              disabled={uploadingAttachment}
              activeOpacity={0.78}
            >
              <BlurView
                intensity={isDarkMode ? 75 : 85}
                tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
                blurMethod="dimezisBlurViewSdk31Plus"
                style={StyleSheet.absoluteFill}
              />
              <Paperclip size={20} color={colors.text} />
            </TouchableOpacity>

            {/* Center Floating Glass Input Pill */}
            <View
              style={[
                styles.inputPill,
                { backgroundColor: glassPillBg, borderColor: glassBorder },
              ]}
            >
              <BlurView
                intensity={isDarkMode ? 75 : 85}
                tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
                blurMethod="dimezisBlurViewSdk31Plus"
                style={StyleSheet.absoluteFill}
              />
              <TextInput
                ref={inputRef}
                style={[styles.input, { color: colors.text }]}
                placeholder="Message"
                placeholderTextColor={colors.textMuted}
                value={message}
                onChangeText={handleMessageChange}
                multiline
                maxLength={1000}
                editable={!uploadingAttachment}
              />
            </View>

            {/* Right Floating Glass Mic / Send Circle */}
            {!message.trim() ? (
              <TouchableOpacity
                style={[
                  styles.floatingCircleBtn,
                  { backgroundColor: glassPillBg, borderColor: glassBorder },
                ]}
                onPress={startRecording}
                disabled={uploadingAttachment}
                activeOpacity={0.78}
              >
                <BlurView
                  intensity={isDarkMode ? 75 : 85}
                  tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
                  blurMethod="dimezisBlurViewSdk31Plus"
                  style={StyleSheet.absoluteFill}
                />
                <Mic size={20} color={colors.text} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.sendCircleBtn}
                onPress={handleSend}
                activeOpacity={0.8}
                disabled={uploadingAttachment}
              >
                <Send size={18} color="#ffffff" />
              </TouchableOpacity>
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      {/* MODULAR MODALS */}
      <AttachmentMenuModal
        visible={showAttachMenu}
        anchor={attachAnchor}
        onClose={() => setShowAttachMenu(false)}
        onPickCamera={() => handlePickImage(true)}
        onPickGallery={() => handlePickImage(false)}
        onPickDocument={handlePickDocument}
        colors={colors}
      />

      <AttachmentPreviewModal
        pendingAttachment={pendingAttachment}
        onClose={() => setPendingAttachment(null)}
        onCaptionChange={(caption) =>
          setPendingAttachment((prev) => (prev ? { ...prev, caption } : null))
        }
        onSend={handleSendPendingAttachment}
      />

      <ImageViewerModal
        viewingImage={viewingImage}
        onClose={() => setViewingImage(null)}
      />

      <DocumentDetailsModal
        selectedDoc={selectedDoc}
        anchor={docAnchor}
        downloading={downloadingDoc}
        downloadProgress={docDownloadProgress}
        onClose={() => setSelectedDoc(null)}
        onOpenDirectly={handleOpenDocDirectly}
        onShare={handleShareDoc}
        onDownload={handleDownloadDoc}
        colors={colors}
        isDarkMode={isDarkMode}
      />

      <ChatProfileModal
        visible={profileModalVisible}
        onClose={() => setProfileModalVisible(false)}
        isGroup={!!chatInfo?.is_group}
        chatName={chatName}
        initials={initials}
        bgColor={bgColor}
        textColor={textColor}
        avatarUrl={otherAvatarUrl}
        contactProfile={contactProfile}
        groupMembers={groupMembers}
        sharedFilesCount={sharedFilesCount}
        messageCount={messages.length}
        isOnline={isDirectOnline}
        colors={colors}
        isDarkMode={isDarkMode}
      />

      <MessageContextModal
        visible={!!contextMenuMsg}
        message={contextMenuMsg}
        anchor={contextMenuAnchor}
        isMe={!!contextMenuMsg && contextMenuMsg.sender_id === user?.id}
        currentUserId={user?.id}
        isPinned={!!contextMenuMsg && pinnedMessageId === contextMenuMsg.id}
        localReactions={contextMenuMsg ? localReactionsMap[contextMenuMsg.id] : undefined}
        onClose={() => setContextMenuMsg(null)}
        onReact={handleToggleReaction}
        onReply={handleReplyToMessage}
        onCopy={handleCopyMessage}
        onEdit={handleEditMessage}
        onPin={handlePinMessage}
        onForward={handleForwardMessage}
        onDelete={handleDeleteMessage}
        onSelect={handleEnterSelectMode}
        colors={colors}
        isDarkMode={isDarkMode}
      />

      <GlassActionModal
        visible={!!pendingDeleteIds}
        anchor={deleteSelectedAnchor}
        onClose={() => setPendingDeleteIds(null)}
        previewTitle="Delete Messages"
        previewSubtitle={
          pendingDeleteIds
            ? `Delete ${pendingDeleteIds.length} selected message${pendingDeleteIds.length > 1 ? 's' : ''}?`
            : undefined
        }
        actions={
          pendingDeleteIds
            ? [
                {
                  key: 'delete',
                  label: 'Delete',
                  destructive: true,
                  icon: <Trash2 size={19} color="#ef4444" />,
                  onPress: async () => {
                    const idsToDelete = pendingDeleteIds;
                    setMessages((prev) => {
                      const next = prev.filter((m) => !idsToDelete.includes(m.id));
                      persistChatCache(next);
                      return next;
                    });
                    setSelectionMode(false);
                    setSelectedMsgIds([]);
                    await supabase.from('chat_messages').delete().in('id', idsToDelete);
                  },
                },
                {
                  key: 'cancel',
                  label: 'Cancel',
                  dividerBefore: true,
                  icon: <X size={19} color={colors.textSecondary} />,
                  onPress: () => setPendingDeleteIds(null),
                },
              ]
            : []
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  backBtn: {
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  backBtnCircle: {
    width: 42,
  },
  backBtnWithBadge: {
    paddingHorizontal: 10,
    gap: 4,
  },
  backBadgeCircle: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  contactPill: {
    minWidth: 136,
    maxWidth: '58%',
    paddingVertical: 6,
    paddingHorizontal: 18,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  contactName: { fontSize: 15, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981' },
  contactStatus: { fontSize: 11, fontWeight: '500' },
  avatarTouchWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: 42, height: 42, borderRadius: 21 },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 15, fontWeight: '700' },

  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatArea: { flex: 1 },
  chatContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 20 },
  datePillWrap: { alignItems: 'center', marginTop: 8, marginBottom: 14 },
  datePill: {
    paddingHorizontal: 13,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  datePillText: { fontSize: 12, fontWeight: '600' },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 20,
    alignSelf: 'center',
    maxWidth: '90%',
  },
  noticeText: { fontSize: 12, lineHeight: 18, flex: 1 },

  /* COMPOSER */
  editBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  uploadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 6,
    gap: 8,
  },
  floatingCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  inputPill: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  input: {
    fontSize: 15,
    maxHeight: 100,
    paddingTop: 0,
    paddingBottom: 0,
  },
  sendCircleBtn: {
    backgroundColor: '#2563eb',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* VOICE RECORDING BAR */
  recordingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 28,
    borderWidth: 1,
    gap: 10,
    minHeight: 52,
    overflow: 'hidden',
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ef4444',
  },
  recDurationText: {
    fontSize: 14,
    fontWeight: '700',
  },
  recHintText: {
    flex: 1,
    fontSize: 13,
  },
  recCancelBtn: {
    padding: 8,
  },
  recSendBtn: {
    backgroundColor: '#2563eb',
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typingIndicatorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  typingDotWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  typingIndicatorText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  pinnedBanner: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 18,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  pinnedLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563eb',
    marginBottom: 1,
  },
  pinnedText: {
    fontSize: 13,
    fontWeight: '500',
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  replyBannerLine: {
    width: 3,
    height: 28,
    borderRadius: 2,
    backgroundColor: '#2563eb',
    marginRight: 9,
  },
  replyBannerSender: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563eb',
    marginBottom: 1,
  },
  replyBannerText: {
    fontSize: 13,
  },
  selectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    minHeight: 48,
    overflow: 'hidden',
  },
  selectionActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  selectionCancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  selectionCountText: {
    fontSize: 14,
    fontWeight: '600',
  },
  selectionRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
