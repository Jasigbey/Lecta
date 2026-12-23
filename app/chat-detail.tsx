import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  FlatList as RNFlatList,
  Platform,
  StyleSheet,
  StatusBar,
  Alert,
  Share,
  Keyboard,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { FlatList as GHFlatList } from 'react-native-gesture-handler';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Trash2, X } from 'lucide-react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { safeStorage } from '../lib/storage';
import { getTotalUnreadCount, ChatItemData } from '../lib/chat-data';
import {
  parseMessageContent,
  serializeParsedContent,
  formatLastMessagePreview,
  pickChatImages,
  pickChatDocuments,
  ReplyReference,
  StickerPayload,
  PickedMedia,
  MAX_CHAT_PICK_COUNT,
} from '../lib/chat-attachments';
import { buildChatRows, ChatRow } from '../lib/chat-rows';
import { useMessageReactions } from '../lib/chat-reactions';
import { resolveChatFileUrl } from '../lib/chat-files';
import {
  REPORT_REASONS,
  blockUser,
  unblockUser,
  fetchBlockedIds,
  reportContent,
  setConversationMuted,
  fetchMutedUntil,
} from '../lib/chat-safety';
import { toggleAudio, stopAudio } from '../lib/chat-audio-store';
import { openInAppFile, shareRemoteFile, downloadFileOffline } from '../lib/file-viewer';
import { Message } from '../types/chat';
import { useChatMessages } from '../hooks/useChatMessages';
import { useTypingIndicator } from '../hooks/useTypingIndicator';
import { GlassActionModal, PopoverAnchor } from '../components/common/GlassActionModal';
import { ChatMessageItem, ChatRowActions } from '../components/chat/ChatMessageItem';
import { ChatComposer, ChatComposerHandle } from '../components/chat/ChatComposer';
import {
  ChatHeader,
  PinnedBanner,
  SelectionBar,
  TypingBubble,
  ScrollToBottomButton,
  GroupCreatedNotice,
} from '../components/chat/ChatScreenParts';
import { StickerTray } from '../components/chat/StickerTray';
import { MessageContextModal } from '../components/chat/MessageContextModal';
import { AttachmentMenuModal } from '../components/chat/AttachmentMenuModal';
import {
  AttachmentPreviewModal,
  PendingAttachmentState,
} from '../components/chat/AttachmentPreviewModal';
import { ImageViewerModal, ViewingImageState } from '../components/chat/ImageViewerModal';
import { DocumentDetailsModal, SelectedDocState } from '../components/chat/DocumentDetailsModal';
import { ChatSearchBar } from '../components/chat/ChatSearchBar';
import { ChatProfileModal } from '../components/chat/ChatProfileModal';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

const SCROLL_BUTTON_THRESHOLD = 360;

/** Handlers the rows call; kept behind a ref so the `actions` object never changes identity. */
interface LatestHandlers {
  longPress: (msg: Message, anchor?: PopoverAnchor | null) => void;
  reply: (msg: Message) => void;
  quote: (id: string) => void;
  reaction: (msg: Message, emoji: string) => void;
  select: (msg: Message) => void;
  retry: (msg: Message) => void;
}

export default function ChatDetailScreen() {
  const { id } = useLocalSearchParams();
  const conversationId = Array.isArray(id) ? id[0] : id;
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const listRef = useRef<RNFlatList<ChatRow>>(null);
  const composerRef = useRef<ChatComposerHandle>(null);

  const cachedChats = user?.id
    ? queryClient.getQueryData<ChatItemData[]>(['chats', user.id])
    : undefined;
  const cachedChatItem = cachedChats?.find((c) => c.id === conversationId);

  const scrollToBottom = useCallback((animated = true) => {
    listRef.current?.scrollToOffset({ offset: 0, animated });
  }, []);

  const chat = useChatMessages({
    conversationId,
    user,
    queryClient,
    onOwnMessage: () => scrollToBottom(true),
    initialAvatarUrl: cachedChatItem?.avatarUrl ?? null,
    initialDisplayName: cachedChatItem && !cachedChatItem.isGroup ? cachedChatItem.name : null,
  });
  const { messages, chatInfo, otherAvatarUrl, otherDisplayName, contactProfile, groupMembers } =
    chat;
  const typing = useTypingIndicator(conversationId, user);
  const sharedReactions = useMessageReactions(conversationId, user?.id);

  // ───────── UI state (nothing here changes while typing) ─────────
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ReplyReference | null>(null);
  const [contextMenuMsg, setContextMenuMsg] = useState<Message | null>(null);
  const [contextMenuAnchor, setContextMenuAnchor] = useState<PopoverAnchor | null>(null);
  const [pinnedMessageId, setPinnedMessageId] = useState<string | null>(null);
  const [localReactionsMap, setLocalReactionsMap] = useState<Record<string, Record<string, string[]>>>({});
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [deleteSelectedAnchor, setDeleteSelectedAnchor] = useState<PopoverAnchor | null>(null);
  const [showStickers, setShowStickers] = useState(false);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [mutedUntil, setMutedUntil] = useState<number | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [attachAnchor, setAttachAnchor] = useState<PopoverAnchor | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachmentState | null>(null);
  const [viewingImage, setViewingImage] = useState<ViewingImageState | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<SelectedDocState | null>(null);
  const [docAnchor, setDocAnchor] = useState<PopoverAnchor | null>(null);
  const [docDownloadProgress, setDocDownloadProgress] = useState<number | null>(null);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [timeShownId, setTimeShownId] = useState<string | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const showScrollButtonRef = useRef(false);
  const [privacySettings, setPrivacySettings] = useState({ onlineStatus: true, readReceipts: true });

  // Hydrate pinned message & local reactions
  useEffect(() => {
    if (!conversationId) return;
    safeStorage
      .getItem(`@lecta_chat_pinned_${conversationId}`)
      .then((val) => setPinnedMessageId(val || null))
      .catch(() => {});
    safeStorage
      .getItem(`@lecta_chat_reactions_${conversationId}`)
      .then((val) => {
        if (val) setLocalReactionsMap(safeJsonParse(val, {}));
      })
      .catch(() => {});
  }, [conversationId]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      safeStorage
        .getItem(`@lecta_privacy_settings_${user.id}`)
        .then((stored) => {
          if (!stored) return;
          const parsed = safeJsonParse<any>(stored, {});
          setPrivacySettings({
            onlineStatus: parsed.onlineStatus !== undefined ? parsed.onlineStatus : true,
            readReceipts: parsed.readReceipts !== undefined ? parsed.readReceipts : true,
          });
        })
        .catch((e) => log.error('Error loading privacy in chat-detail:', e));
    }, [user])
  );

  useEffect(() => () => stopAudio(), []);

  useEffect(() => {
    if (!user?.id || !conversationId) return;
    fetchBlockedIds(user.id).then(setBlockedIds);
    fetchMutedUntil(user.id, conversationId).then(setMutedUntil);
  }, [user?.id, conversationId]);

  // ───────── keyboard: UI-thread animated spacer (no JS per frame) ─────────
  const keyboard = useAnimatedKeyboard({
    isStatusBarTranslucentAndroid: true,
    isNavigationBarTranslucentAndroid: true,
  });
  const bottomInset = insets.bottom;
  const keyboardSpacerStyle = useAnimatedStyle(() => ({
    height: Math.max(keyboard.height.value, bottomInset),
  }));

  // ───────── derived data ─────────
  const visibleMessages = useMemo(
    () => (blockedIds.length === 0 ? messages : messages.filter((m) => !blockedIds.includes(m.sender_id))),
    [messages, blockedIds]
  );
  const rows = useMemo(
    () => buildChatRows(visibleMessages, user?.id, new Date(), chat.peerReadAt),
    [visibleMessages, user?.id, chat.peerReadAt]
  );
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!searchOpen || q.length < 2) return [] as number[];
    const hits: number[] = [];
    rows.forEach((r, i) => {
      const t = parseMessageContent(r.message.content).text?.toLowerCase();
      if (t && t.includes(q)) hits.push(i);
    });
    return hits;
  }, [rows, searchQuery, searchOpen]);
  const currentHitRow = searchMatches.length > 0 ? searchMatches[Math.min(searchIndex, searchMatches.length - 1)] : -1;
  const matchIdSet = useMemo(() => new Set(searchMatches.map((i) => rows[i].message.id)), [searchMatches, rows]);

  useEffect(() => {
    setSearchIndex(0);
  }, [searchQuery]);
  useEffect(() => {
    if (currentHitRow >= 0) {
      listRef.current?.scrollToIndex({ index: currentHitRow, animated: true, viewPosition: 0.5 });
    }
  }, [currentHitRow]);

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery('');
  };
  const stepSearch = (dir: 1 | -1) => {
    if (searchMatches.length === 0) return;
    setSearchIndex((i) => (i + dir + searchMatches.length) % searchMatches.length);
  };

  // Photos for the shared-media grid, newest first
  const sharedPhotoRefs = useMemo(() => {
    const out: string[] = [];
    for (let i = messages.length - 1; i >= 0 && out.length < 30; i--) {
      const p = parseMessageContent(messages[i].content);
      if (p.sticker) continue;
      for (const a of p.attachments ?? []) if (a.type === 'image') out.push(a.url);
    }
    return out;
  }, [messages]);

  const openSharedPhoto = async (index: number) => {
    try {
      const urls = await Promise.all(sharedPhotoRefs.slice(0, 12).map((r) => resolveChatFileUrl(r)));
      setProfileModalVisible(false);
      setTimeout(
        () => setViewingImage({ url: urls[index], images: urls.map((u) => ({ url: u })), index }),
        250
      );
    } catch {
      Alert.alert('Could not open photo', 'Please check your connection and try again.');
    }
  };

  const selectedSet = useMemo(() => new Set(selectedMsgIds), [selectedMsgIds]);

  const memberNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of groupMembers) {
      if (m.profile?.full_name) map[m.user_id] = m.profile.full_name;
    }
    return map;
  }, [groupMembers]);

  const isGroupChat = chatInfo?.is_group ?? cachedChatItem?.isGroup ?? false;
  const chatName = isGroupChat
    ? chatInfo?.title || cachedChatItem?.name || 'Group Chat'
    : otherDisplayName || cachedChatItem?.name || chatInfo?.title || 'Chat';
  const initials = chatName.substring(0, 2).toUpperCase();
  const bgColor = chatInfo?.color_bg || cachedChatItem?.bgColor || '#e5e5e5';
  const textColor = chatInfo?.color_text || cachedChatItem?.textColor || colors.primary;
  const otherUnreadCount = getTotalUnreadCount(cachedChats?.filter((c) => c.id !== conversationId));
  const isDirectOnline =
    !isGroupChat && privacySettings.onlineStatus && contactProfile?.online_status !== false;

  const sharedFilesCount = useMemo(
    () =>
      messages.filter((m) => {
        const t = parseMessageContent(m.content).attachment?.type;
        return t === 'image' || t === 'document' || t === 'audio';
      }).length,
    [messages]
  );

  const pinnedMessage = pinnedMessageId ? messages.find((m) => m.id === pinnedMessageId) ?? null : null;
  const pinnedSnippet = pinnedMessage
    ? parseMessageContent(pinnedMessage.content).text?.trim() ||
      formatLastMessagePreview(pinnedMessage.content)
    : '';

  const typingLabel =
    typing.typingNames.length === 0
      ? undefined
      : isGroupChat
      ? typing.typingNames.length === 1
        ? `${typing.typingNames[0]} is typing`
        : `${typing.typingNames.length} people are typing`
      : undefined;

  const headerSubtitle = isGroupChat
    ? groupMembers.length > 0
      ? `${groupMembers.length} members`
      : 'Group Chat'
    : isDirectOnline
    ? 'Active now'
    : 'Chat';

  // ───────── message actions ─────────
  const peerName = otherDisplayName || cachedChatItem?.name || chatInfo?.title || 'Chat';

  const handleReplyToMessage = (msg: Message) => {
    const parsed = parseMessageContent(msg.content);
    const att = parsed.attachment;
    const snippet =
      parsed.text?.trim() ||
      (parsed.sticker ? 'Sticker' : '') ||
      (att?.type === 'image'
        ? (parsed.attachments?.length ?? 1) > 1
          ? 'Photos'
          : 'Photo'
        : att?.type === 'audio'
        ? 'Voice message'
        : att?.name || 'Attachment');
    const senderLabel =
      msg.sender_id === user?.id ? 'You' : memberNames[msg.sender_id] || peerName;
    setEditingMsgId(null);
    setReplyingTo({ id: msg.id, senderName: senderLabel, text: snippet });
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const scrollToMessageById = (targetId: string) => {
    const idx = rows.findIndex((r) => r.message.id === targetId);
    if (idx >= 0) {
      listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
    }
  };

  const handleToggleReaction = async (msg: Message, emoji: string) => {
    if (sharedReactions.available && !msg.id.startsWith('temp_')) {
      const handled = await sharedReactions.toggle(msg.id, emoji);
      if (handled) return;
    }
    const uid = user?.id || 'demo_user';
    const parsed = parseMessageContent(msg.content);
    const current: Record<string, string[]> = {
      ...(parsed.reactions || {}),
      ...(localReactionsMap[msg.id] || {}),
    };
    const existing = current[emoji] || [];
    const nextUsers = existing.includes(uid) ? existing.filter((u) => u !== uid) : [...existing, uid];
    const next = { ...current };
    if (nextUsers.length > 0) next[emoji] = nextUsers;
    else delete next[emoji];

    setLocalReactionsMap((prev) => {
      const updated = { ...prev, [msg.id]: next };
      if (conversationId) {
        safeStorage.setItem(`@lecta_chat_reactions_${conversationId}`, JSON.stringify(updated)).catch(() => {});
      }
      return updated;
    });
    chat.updateContent(
      msg.id,
      serializeParsedContent(parsed, {
        reactions: Object.keys(next).length > 0 ? next : undefined,
      })
    );
  };

  const handleToggleSelectMessage = (msg: Message) => {
    setSelectedMsgIds((prev) =>
      prev.includes(msg.id) ? prev.filter((x) => x !== msg.id) : [...prev, msg.id]
    );
  };

  const latest = useRef<LatestHandlers>({} as LatestHandlers);
  latest.current = {
    longPress: (msg, anchor) => {
      setContextMenuAnchor(anchor ?? null);
      setContextMenuMsg(msg);
    },
    reply: handleReplyToMessage,
    quote: scrollToMessageById,
    reaction: handleToggleReaction,
    select: handleToggleSelectMessage,
    retry: (msg) => {
      chat.retry(msg);
    },
  };

  const actions = useMemo<ChatRowActions>(
    () => ({
      onPlayAudio: (url) => {
        toggleAudio(url);
      },
      onViewImage: (img) => setViewingImage(img),
      onSelectDoc: (doc, anchor) => {
        setDocAnchor(anchor ?? null);
        setSelectedDoc(doc);
      },
      onLongPress: (m, a) => latest.current.longPress(m, a),
      onSwipeReply: (m) => latest.current.reply(m),
      onPressReplyQuote: (mid) => latest.current.quote(mid),
      onToggleReaction: (m, e) => latest.current.reaction(m, e),
      onToggleSelect: (m) => latest.current.select(m),
      onToggleTime: (mid) => setTimeShownId((prev) => (prev === mid ? null : mid)),
      onRetry: (m) => latest.current.retry(m),
    }),
    []
  );

  // ───────── safety: mute / block / report ─────────
  const peerId = !isGroupChat
    ? groupMembers.find((m) => m.user_id !== user?.id)?.user_id ?? contactProfile?.id ?? null
    : null;
  const isMuted = !!mutedUntil && mutedUntil > Date.now();

  const handleToggleMute = () => {
    if (!user?.id || !conversationId) return;
    if (isMuted) {
      setMutedUntil(null);
      setConversationMuted(user.id, conversationId, null);
      return;
    }
    Alert.alert('Mute notifications', 'For how long?', [
      { text: '1 hour', onPress: () => muteFor(60 * 60 * 1000) },
      { text: '8 hours', onPress: () => muteFor(8 * 60 * 60 * 1000) },
      { text: 'Until I unmute', onPress: () => muteFor(365 * 24 * 60 * 60 * 1000) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  const muteFor = (ms: number) => {
    if (!user?.id || !conversationId) return;
    const until = new Date(Date.now() + ms);
    setMutedUntil(until.getTime());
    setConversationMuted(user.id, conversationId, until);
  };

  const handleToggleBlock = () => {
    if (!user?.id || !peerId) return;
    const blocked = blockedIds.includes(peerId);
    Alert.alert(
      blocked ? 'Unblock user?' : 'Block user?',
      blocked
        ? 'You will see their messages again.'
        : 'You will no longer see messages from this person in this chat.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: blocked ? 'Unblock' : 'Block',
          style: blocked ? 'default' : 'destructive',
          onPress: async () => {
            const ok = blocked ? await unblockUser(user.id, peerId) : await blockUser(user.id, peerId);
            if (ok) setBlockedIds((prev) => (blocked ? prev.filter((x) => x !== peerId) : [...prev, peerId]));
            else toast.fromAlert('Something went wrong', 'Please try again.');
          },
        },
      ]
    );
  };

  const handleReport = (messageId?: string, reportedUserId?: string | null) => {
    if (!user?.id) return;
    Alert.alert(
      'Report',
      'Why are you reporting this?',
      [
        ...REPORT_REASONS.slice(0, 4).map((r) => ({
          text: r.label,
          onPress: async () => {
            const ok = await reportContent({
              reporterId: user.id,
              reportedUserId: reportedUserId ?? peerId,
              conversationId,
              messageId,
              reason: r.key,
            });
            Alert.alert(ok ? 'Report sent' : 'Could not send report', ok ? 'Thanks. Our team will review it.' : 'Please try again.');
          },
        })),
        { text: 'Cancel', style: 'cancel' as const },
      ]
    );
  };

  // ───────── composer handlers ─────────
  const handleSend = useCallback(
    (text: string) => {
      if (editingMsgId) {
        const idToEdit = editingMsgId;
        setEditingMsgId(null);
        chat.editMessage(idToEdit, text);
        return;
      }
      const reply = replyingTo;
      if (reply) setReplyingTo(null);
      chat.sendText(text, reply);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editingMsgId, replyingTo, chat.editMessage, chat.sendText]
  );

  const handleEditMessage = useCallback((msg: Message) => {
    const parsed = parseMessageContent(msg.content);
    setReplyingTo(null);
    setEditingMsgId(msg.id);
    composerRef.current?.setText(parsed.text);
    setTimeout(() => composerRef.current?.focus(), 60);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingMsgId(null);
    composerRef.current?.setText('');
  }, []);

  const openAttachMenu = useCallback((anchor: PopoverAnchor | null) => {
    setAttachAnchor(anchor);
    setShowAttachMenu(true);
  }, []);

  const openStickers = useCallback(() => {
    Keyboard.dismiss();
    setShowStickers(true);
  }, []);

  const handleSendSticker = (sticker: StickerPayload) => {
    const reply = replyingTo;
    if (reply) setReplyingTo(null);
    chat.sendSticker(sticker, reply);
  };

  // ───────── attachments (multi-select) ─────────
  const settlePickerDelay = () =>
    Platform.OS === 'web'
      ? Promise.resolve()
      : new Promise((r) => setTimeout(r, Platform.OS === 'android' ? 300 : 260)); // let the menu finish closing

  const mergePicked = (
    type: 'image' | 'document',
    picked: PickedMedia[]
  ) => {
    if (picked.length === 0) return;
    setPendingAttachment((prev) => {
      if (prev && prev.type === type) {
        const known = new Set(prev.items.map((i) => i.uri));
        const fresh = picked.filter((p) => !known.has(p.uri));
        return { ...prev, items: [...prev.items, ...fresh].slice(0, MAX_CHAT_PICK_COUNT) };
      }
      return { type, items: picked, caption: composerRef.current?.getText().trim() ?? '' };
    });
    if (!pendingAttachment) composerRef.current?.setText('');
  };

  const handlePickImages = async (fromCamera: boolean) => {
    setShowAttachMenu(false);
    await settlePickerDelay();
    const room = MAX_CHAT_PICK_COUNT - (pendingAttachment?.type === 'image' ? pendingAttachment.items.length : 0);
    mergePicked('image', await pickChatImages(fromCamera, Math.max(1, room)));
  };

  const handlePickDocuments = async () => {
    setShowAttachMenu(false);
    await settlePickerDelay();
    const room = MAX_CHAT_PICK_COUNT - (pendingAttachment?.type === 'document' ? pendingAttachment.items.length : 0);
    mergePicked('document', await pickChatDocuments(Math.max(1, room)));
  };

  const handleAddMoreToPending = async () => {
    if (!pendingAttachment) return;
    const room = MAX_CHAT_PICK_COUNT - pendingAttachment.items.length;
    if (room <= 0) return;
    if (pendingAttachment.type === 'image') mergePicked('image', await pickChatImages(false, room));
    else mergePicked('document', await pickChatDocuments(room));
  };

  const handleSendPendingAttachment = () => {
    if (!pendingAttachment) return;
    const { type, items, caption } = pendingAttachment;
    const reply = replyingTo;
    setPendingAttachment(null);
    if (reply) setReplyingTo(null);
    chat.sendMedia(type, items, caption.trim(), reply);
  };

  // ───────── documents ─────────
  const handleDownloadDoc = async () => {
    if (!selectedDoc) return;
    setDocDownloadProgress(0.04);
    try {
      const localUri = await downloadFileOffline(
        selectedDoc.id,
        await resolveChatFileUrl(selectedDoc.url),
        selectedDoc.name,
        undefined,
        (progress) => setDocDownloadProgress(progress)
      );
      if (localUri) {
        toast.fromAlert('Saved to Device', `'${selectedDoc.name}' has been downloaded for offline access.`);
      }
    } catch (e: any) {
      toast.fromAlert('Download Error', e.message || 'Could not download document.');
    } finally {
      setDocDownloadProgress(null);
      setSelectedDoc(null);
    }
  };

  const handleShareDoc = async () => {
    if (!selectedDoc) return;
    const doc = selectedDoc;
    setSelectedDoc(null);
    try {
      await shareRemoteFile(await resolveChatFileUrl(doc.url), doc.name);
    } catch {
      toast.fromAlert('Could not open file', 'Please check your connection and try again.');
    }
  };

  const handleOpenDocDirectly = async () => {
    if (!selectedDoc) return;
    const doc = selectedDoc;
    setSelectedDoc(null);
    try {
      await openInAppFile(await resolveChatFileUrl(doc.url), doc.name, undefined, doc.id);
    } catch {
      toast.fromAlert('Could not open file', 'Please check your connection and try again.');
    }
  };

  // ───────── context-menu actions ─────────
  const handleCopyMessage = useCallback(async (msg: Message) => {
    const parsed = parseMessageContent(msg.content);
    const toCopy = parsed.text?.trim() || formatLastMessagePreview(msg.content);
    if (toCopy) await Clipboard.setStringAsync(toCopy);
  }, []);

  const handlePinMessage = useCallback(
    (msg: Message) => {
      const nextId = pinnedMessageId === msg.id ? null : msg.id;
      setPinnedMessageId(nextId);
      if (!conversationId) return;
      if (nextId) safeStorage.setItem(`@lecta_chat_pinned_${conversationId}`, nextId).catch(() => {});
      else safeStorage.removeItem(`@lecta_chat_pinned_${conversationId}`).catch(() => {});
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
      // user cancelled
    }
  }, []);

  const handleDeleteMessage = useCallback(
    async (msg: Message) => {
      if (pinnedMessageId === msg.id) {
        setPinnedMessageId(null);
        if (conversationId) safeStorage.removeItem(`@lecta_chat_pinned_${conversationId}`).catch(() => {});
      }
      await chat.deleteMessages([msg.id]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pinnedMessageId, conversationId, chat.deleteMessages]
  );

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedMsgIds([]);
  };

  const handleCopySelected = async () => {
    const texts = messages
      .filter((m) => selectedSet.has(m.id))
      .map((m) => parseMessageContent(m.content).text?.trim() || formatLastMessagePreview(m.content))
      .filter(Boolean);
    if (texts.length > 0) await Clipboard.setStringAsync(texts.join('\n'));
    exitSelection();
  };

  const handleDeleteSelected = (anchor: PopoverAnchor | null) => {
    const own = messages.filter((m) => selectedSet.has(m.id) && m.sender_id === user?.id);
    if (own.length === 0) {
      toast.fromAlert('Cannot Delete', 'You can only delete your own messages.');
      return;
    }
    setDeleteSelectedAnchor(anchor);
    setPendingDeleteIds(own.map((m) => m.id));
  };

  // ───────── list ─────────
  const renderItem = useCallback(
    ({ item }: { item: ChatRow }) => {
      const m = item.message;
      const isMe = m.sender_id === user?.id;
      return (
        <ChatMessageItem
          message={m}
          position={item.position}
          dividerLabel={item.dividerLabel}
          isLastOwn={item.isLastOwn}
          isReadByPeer={item.isReadByPeer}
          isMe={isMe}
          senderName={isGroupChat && !isMe ? memberNames[m.sender_id] : undefined}
          currentUserId={user?.id}
          colors={colors}
          isDarkMode={isDarkMode}
          readReceipts={privacySettings.readReceipts}
          localReactions={(sharedReactions.available ? sharedReactions.reactions[m.id] : localReactionsMap[m.id])}
          selectionMode={selectionMode}
          isSelected={selectionMode && selectedSet.has(m.id)}
          showTime={timeShownId === m.id}
          searchState={
            !searchOpen ? undefined : rows[currentHitRow]?.message.id === m.id ? 'current' : matchIdSet.has(m.id) ? 'match' : undefined
          }
          actions={actions}
        />
      );
    },
    [
      user?.id,
      isGroupChat,
      memberNames,
      colors,
      isDarkMode,
      privacySettings.readReceipts,
      localReactionsMap,
      sharedReactions.available,
      sharedReactions.reactions,
      selectionMode,
      selectedSet,
      timeShownId,
      searchOpen,
      currentHitRow,
      matchIdSet,
      rows,
      actions,
    ]
  );

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const show = e.nativeEvent.contentOffset.y > SCROLL_BUTTON_THRESHOLD;
    if (show !== showScrollButtonRef.current) {
      showScrollButtonRef.current = show;
      setShowScrollButton(show);
    }
  }, []);

  const keyExtractor = useCallback((item: ChatRow) => item.key, []);

  const headerTotalHeight = insets.top + 66;

  const listFooter = (
    <View>
      {chat.loadingOlder && (
        <View style={styles.olderSpinner}>
          <LogoSpinner size="small" color={colors.primary} />
        </View>
      )}
      {isGroupChat && !chat.hasMoreOlder && (
        <GroupCreatedNotice chatName={chatName} isDarkMode={isDarkMode} />
      )}
    </View>
  );

  const listHeader =
    typing.typingNames.length > 0 ? (
      <TypingBubble isDarkMode={isDarkMode} label={typingLabel} />
    ) : undefined;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />

      <ChatHeader
        topInset={insets.top}
        colors={colors}
        isDarkMode={isDarkMode}
        unreadCount={otherUnreadCount}
        chatName={chatName}
        subtitle={headerSubtitle}
        isOnline={isDirectOnline}
        isGroup={isGroupChat}
        avatarUrl={otherAvatarUrl}
        onBack={() => router.back()}
        onOpenProfile={() => setProfileModalVisible(true)}
      />

      {pinnedMessage && (
        <PinnedBanner
          top={headerTotalHeight + 4}
          snippet={pinnedSnippet}
          colors={colors}
          isDarkMode={isDarkMode}
          onPress={() => scrollToMessageById(pinnedMessage.id)}
          onUnpin={() => handlePinMessage(pinnedMessage)}
        />
      )}

      {searchOpen && (
        <ChatSearchBar
          top={headerTotalHeight + 2}
          query={searchQuery}
          onChangeQuery={setSearchQuery}
          position={searchMatches.length ? Math.min(searchIndex, searchMatches.length - 1) + 1 : 0}
          total={searchMatches.length}
          onPrev={() => stepSearch(1)}
          onNext={() => stepSearch(-1)}
          onClose={closeSearch}
          colors={colors}
          isDarkMode={isDarkMode}
        />
      )}

      <View style={styles.listWrap}>
        <GHFlatList
          ref={listRef as any}
          data={rows}
          inverted
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          onScroll={onScroll}
          scrollEventThrottle={48}
          onEndReached={chat.loadOlder}
          onEndReachedThreshold={0.6}
          onScrollToIndexFailed={(info: { index: number; averageItemLength: number }) => {
            setTimeout(() => {
              listRef.current?.scrollToOffset({
                offset: Math.max(0, info.averageItemLength * info.index),
                animated: true,
              });
            }, 80);
          }}
          ListHeaderComponent={listHeader}
          ListFooterComponent={listFooter}
          style={styles.list}
          contentContainerStyle={{
            paddingTop: 8,
            paddingBottom: headerTotalHeight + (pinnedMessage ? 60 : 12),
          }}
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 120 }}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          initialNumToRender={14}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={40}
          windowSize={9}
        />
        <ScrollToBottomButton
          visible={showScrollButton}
          isDarkMode={isDarkMode}
          bottom={12}
          onPress={() => scrollToBottom(true)}
        />
      </View>

      {selectionMode && (
        <SelectionBar
          count={selectedMsgIds.length}
          bottomInset={0}
          colors={colors}
          isDarkMode={isDarkMode}
          onCancel={exitSelection}
          onCopy={handleCopySelected}
          onDelete={handleDeleteSelected}
        />
      )}

      <ChatComposer
        ref={composerRef}
        colors={colors}
        isDarkMode={isDarkMode}
        hidden={selectionMode}
        isEditing={!!editingMsgId}
        replyingTo={replyingTo}
        uploading={chat.audioUploading}
        onCancelEdit={cancelEdit}
        onCancelReply={() => setReplyingTo(null)}
        onSend={handleSend}
        onTyping={typing.notifyTyping}
        onPressAttach={openAttachMenu}
        onPressSticker={openStickers}
        onSendVoice={chat.sendAudio}
      />

      {/* Follows the keyboard on the UI thread; also reserves the home-indicator inset. */}
      <Animated.View style={keyboardSpacerStyle} />

      <StickerTray
        visible={showStickers}
        userId={user?.id}
        isDarkMode={isDarkMode}
        onClose={() => setShowStickers(false)}
        onSend={handleSendSticker}
      />

      <AttachmentMenuModal
        visible={showAttachMenu}
        anchor={attachAnchor}
        onClose={() => setShowAttachMenu(false)}
        onPickCamera={() => handlePickImages(true)}
        onPickGallery={() => handlePickImages(false)}
        onPickDocument={handlePickDocuments}
        colors={colors}
      />

      <AttachmentPreviewModal
        pendingAttachment={pendingAttachment}
        maxItems={MAX_CHAT_PICK_COUNT}
        onClose={() => setPendingAttachment(null)}
        onCaptionChange={(caption) =>
          setPendingAttachment((prev) => (prev ? { ...prev, caption } : null))
        }
        onRemoveItem={(index) =>
          setPendingAttachment((prev) => {
            if (!prev) return prev;
            const items = prev.items.filter((_, i) => i !== index);
            return items.length === 0 ? null : { ...prev, items };
          })
        }
        onAddMore={handleAddMoreToPending}
        onSend={handleSendPendingAttachment}
      />

      <ImageViewerModal viewingImage={viewingImage} onClose={() => setViewingImage(null)} />

      <DocumentDetailsModal
        selectedDoc={selectedDoc}
        anchor={docAnchor}
        downloading={docDownloadProgress !== null}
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
        isMuted={isMuted}
        isBlocked={!!peerId && blockedIds.includes(peerId)}
        onToggleMute={handleToggleMute}
        onToggleBlock={peerId ? handleToggleBlock : undefined}
        onReport={() => handleReport()}
        onSearchInChat={() => {
          setProfileModalVisible(false);
          setTimeout(() => setSearchOpen(true), 250);
        }}
        sharedMedia={sharedPhotoRefs}
        onOpenMedia={openSharedPhoto}
      />

      <MessageContextModal
        visible={!!contextMenuMsg}
        message={contextMenuMsg}
        anchor={contextMenuAnchor}
        isMe={!!contextMenuMsg && contextMenuMsg.sender_id === user?.id}
        currentUserId={user?.id}
        isPinned={!!contextMenuMsg && pinnedMessageId === contextMenuMsg.id}
        localReactions={contextMenuMsg ? (sharedReactions.available ? sharedReactions.reactions[contextMenuMsg.id] : localReactionsMap[contextMenuMsg.id]) : undefined}
        onClose={() => setContextMenuMsg(null)}
        onReact={handleToggleReaction}
        onReply={handleReplyToMessage}
        onCopy={handleCopyMessage}
        onEdit={handleEditMessage}
        onPin={handlePinMessage}
        onForward={handleForwardMessage}
        onDelete={handleDeleteMessage}
        onSelect={(msg) => {
          setSelectionMode(true);
          setSelectedMsgIds([msg.id]);
        }}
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
                  icon: <Trash2 size={19} color={colors.danger} />,
                  onPress: async () => {
                    const ids = pendingDeleteIds;
                    exitSelection();
                    await chat.deleteMessages(ids);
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
  listWrap: { flex: 1 },
  list: { flex: 1 },
  olderSpinner: { alignItems: 'center', paddingVertical: 12 },
});
