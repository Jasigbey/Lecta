import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  StatusBar,
  Alert,
  Image,
  Platform,
  Animated,
  Easing,
  NativeSyntheticEvent,
  NativeScrollEvent,
  GestureResponderEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import {
  Search,
  Plus,
  Edit3,
  CheckCheck,
  Check,
  Pin,
  Trash2,
  CheckCircle2,
  Archive,
  FolderKanban,
} from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { ChatItemData, fetchChatsData } from '../../lib/chat-data';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../../components/common/GlassActionModal';

export type { ChatItemData };

const filterCategoryTabs = ['All', 'Groups', 'Direct'];

// ─── Component ───────────────────────────────────────────────────────────────

export default function ChatScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeFilterTab, setActiveFilterTab] = useState('All');
  const [contextChat, setContextChat] = useState<ChatItemData | null>(null);
  const [contextAnchor, setContextAnchor] = useState<PopoverAnchor | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [batchDeleteAnchor, setBatchDeleteAnchor] = useState<PopoverAnchor | null>(null);
  const [completionModal, setCompletionModal] = useState<{
    title: string;
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);
  const [toolsVisible, setToolsVisible] = useState(true);
  const toolsVisibleRef = useRef(true);
  const toolsAnim = useRef(new Animated.Value(1)).current;
  const scrollOffsetY = useRef(0);
  const touchStartY = useRef(0);
  const touchStartTime = useRef(0);
  const startedAtTop = useRef(true);

  const { user } = useAuth();
  const { colors, isDarkMode } = useTheme();
  const queryClient = useQueryClient();

  const {
    data: chats = [],
    isLoading: loading,
    refetch,
  } = useQuery({
    queryKey: ['chats', user?.id],
    queryFn: () => fetchChatsData(user!.id),
    enabled: !!user,
    staleTime: 1000 * 60,
  });

  const setToolsOpen = useCallback(
    (visible: boolean) => {
      if (toolsVisibleRef.current === visible) return;
      toolsVisibleRef.current = visible;
      setToolsVisible(visible);
      Animated.timing(toolsAnim, {
        toValue: visible ? 1 : 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    },
    [toolsAnim]
  );

  // Keep search & archive open whenever user has active search text
  useEffect(() => {
    if (searchQuery.length > 0 && !toolsVisibleRef.current) {
      setToolsOpen(true);
    }
  }, [searchQuery, setToolsOpen]);

  const handleListTouchStart = useCallback((e: GestureResponderEvent) => {
    touchStartY.current = e.nativeEvent.pageY;
    touchStartTime.current = Date.now();
    startedAtTop.current = scrollOffsetY.current <= 4;
  }, []);

  const handleListTouchMove = useCallback(
    (e: GestureResponderEvent) => {
      const dy = e.nativeEvent.pageY - touchStartY.current;
      const dt = Math.max(Date.now() - touchStartTime.current, 1);
      const velocity = dy / dt;

      // Hide search & archived chats when scrolling/swiping up
      if (dy < -24 && !searchQuery && toolsVisibleRef.current) {
        setToolsOpen(false);
        return;
      }

      // Only reveal when at the top and swiping down hard
      if (
        !toolsVisibleRef.current &&
        startedAtTop.current &&
        (dy > 75 || (dy > 42 && velocity > 0.42))
      ) {
        setToolsOpen(true);
      }
    },
    [searchQuery, setToolsOpen]
  );

  const handleListScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      scrollOffsetY.current = y;

      if (y > 16 && !searchQuery && toolsVisibleRef.current) {
        setToolsOpen(false);
      } else if (y < -36 && !toolsVisibleRef.current) {
        setToolsOpen(true);
      }
    },
    [searchQuery, setToolsOpen]
  );

  // Stale-aware focus refresh (live updates handled globally in TabsLayout)
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) return;
      queryClient.refetchQueries({ queryKey: ['chats', user.id], stale: true });
    }, [user?.id, queryClient])
  );

  const toggleSelectChat = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedIds.length === filteredChats.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredChats.map((c) => c.id));
    }
  };

  const handleArchiveSelected = async (anchor?: PopoverAnchor | null) => {
    if (!user) return;
    for (const id of selectedIds) {
      await supabase
        .from('chat_participants')
        .update({ is_archived: true })
        .eq('user_id', user.id)
        .eq('conversation_id', id);
    }
    setSelectedIds([]);
    setIsEditMode(false);
    queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
    setCompletionModal({
      title: 'Conversations Archived',
      subtitle: 'Selected conversations have been archived.',
      anchor,
    });
  };

  const handlePinSelected = async () => {
    if (!user) return;
    for (const id of selectedIds) {
      const chat = chats.find(c => c.id === id);
      const newPinState = !chat?.isPinned;
      await supabase
        .from('chat_participants')
        .update({ is_pinned: newPinState })
        .eq('user_id', user.id)
        .eq('conversation_id', id);
    }
    setSelectedIds([]);
    setIsEditMode(false);
    queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
  };

  const deleteChatsByIds = useCallback(
    async (ids: string[]) => {
      if (!user || ids.length === 0) return;

      const previous = queryClient.getQueryData<ChatItemData[]>(['chats', user.id]);
      queryClient.setQueryData<ChatItemData[]>(['chats', user.id], (old) =>
        Array.isArray(old) ? old.filter((c) => !ids.includes(c.id)) : old
      );

      const { error } = await supabase
        .from('chat_participants')
        .delete()
        .eq('user_id', user.id)
        .in('conversation_id', ids);

      if (error) {
        console.error('Delete/leave chat error:', error);
        if (previous) {
          queryClient.setQueryData(['chats', user.id], previous);
        }
        Alert.alert(
          'Could Not Remove Chat',
          'Database permission (RLS) blocked removing this chat. Run supabase/cleanup_old_group_chats.sql in Supabase SQL Editor to delete old group chats and enable chat leaving.'
        );
        return;
      }

      setSelectedIds([]);
      setIsEditMode(false);
      queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
    },
    [user, queryClient]
  );

  const handleDeleteSelected = (anchor?: PopoverAnchor | null) => {
    if (selectedIds.length === 0) return;
    setBatchDeleteAnchor(anchor ?? null);
    setConfirmBatchDelete(true);
  };

  // 1. Filter out archived
  let activeChats = chats.filter((c) => !c.isArchived);

  // 2. Filter by search query
  if (searchQuery) {
    const lowerQ = searchQuery.toLowerCase();
    activeChats = activeChats.filter(
      (c) =>
        c.name.toLowerCase().includes(lowerQ) ||
        c.subtitle.toLowerCase().includes(lowerQ)
    );
  }

  // 3. Filter by active Tab
  if (activeFilterTab === 'Groups') {
    activeChats = activeChats.filter((c) => c.isGroup);
  } else if (activeFilterTab === 'Direct') {
    activeChats = activeChats.filter((c) => !c.isGroup);
  }

  // 4. Sort by pinned, then by timestamp descending
  const filteredChats = activeChats.sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return (b.timestamp || 0) - (a.timestamp || 0);
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Chats</Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
            onPress={() => {
              setIsEditMode(!isEditMode);
              setSelectedIds([]);
            }}
          >
            {isEditMode ? <Check size={20} color={colors.primary} /> : <Edit3 size={20} color={colors.text} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconBtn, styles.primaryIconBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.push('/new-chat')}
          >
            <Plus size={20} color={'#ffffff'} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Collapsible Search and Archive Row (hides on scroll up, reveals on hard swipe down) */}
      <Animated.View
        pointerEvents={toolsVisible ? 'auto' : 'none'}
        style={{
          maxHeight: toolsAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0, 115],
          }),
          opacity: toolsAnim,
          overflow: 'hidden',
        }}
      >
        <View style={[styles.searchRow, { backgroundColor: colors.background }]}>
          <View style={[styles.searchBox, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
            <Search size={18} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search messages..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
        </View>

        <TouchableOpacity
          style={[styles.archiveBtnRow, { backgroundColor: colors.background }]}
          onPress={() => router.push('/archived-chats')}
        >
          <Archive size={18} color={colors.textSecondary} />
          <Text style={[styles.archiveBtnText, { color: colors.textSecondary }]}>Archived Chats</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Filter Tabs */}
      <View style={[styles.filterScroll, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScrollContent}>
          {filterCategoryTabs.map((tab) => {
            const isSelected = activeFilterTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => setActiveFilterTab(tab)}
                style={[
                  styles.filterPill,
                  { backgroundColor: isSelected ? colors.primary : colors.card },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterPillText, { color: isSelected ? '#ffffff' : colors.textSecondary }]}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Edit Mode Toolbar */}
      {isEditMode && (
        <View style={[styles.editToolbar, { backgroundColor: colors.card, borderBottomColor: colors.cardBorder }]}>
          <TouchableOpacity onPress={handleSelectAll} style={styles.toolbarBtn}>
            <CheckCircle2 size={18} color={colors.text} />
            <Text style={[styles.toolbarText, { color: colors.text }]}>Select All</Text>
          </TouchableOpacity>
          <View style={styles.toolbarRight}>
            <TouchableOpacity onPress={handlePinSelected} style={styles.toolbarBtn} disabled={selectedIds.length === 0}>
              <Pin size={18} color={selectedIds.length ? colors.text : colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={(e) => handleArchiveSelected(getAnchorFromEvent(e))} style={styles.toolbarBtn} disabled={selectedIds.length === 0}>
              <Archive size={18} color={selectedIds.length ? colors.text : colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={(e) => handleDeleteSelected(getAnchorFromEvent(e))} style={styles.toolbarBtn} disabled={selectedIds.length === 0}>
              <Trash2 size={18} color={selectedIds.length ? '#ef4444' : colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Chat List */}
      <FlatList
        data={filteredChats}
        keyExtractor={(item, index) => (item.id ? item.id : `chat-${index}`)}
        style={styles.chatList}
        contentContainerStyle={styles.chatListContent}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        onScroll={handleListScroll}
        scrollEventThrottle={16}
        onTouchStart={handleListTouchStart}
        onTouchMove={handleListTouchMove}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyState}>
              <FolderKanban size={48} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No chats found</Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                {searchQuery ? 'Try adjusting your search.' : 'Start a new conversation to see it here.'}
              </Text>
            </View>
          ) : undefined
        }
          renderItem={({ item: chat }) => {
            const isSelected = selectedIds.includes(chat.id);
            return (
              <TouchableOpacity
                style={[
                  styles.chatItem,
                  isSelected && [styles.chatItemSelected, { backgroundColor: isDarkMode ? '#1f1f1f' : '#eff6ff' }],
                ]}
                onPress={() => {
                  if (isEditMode) toggleSelectChat(chat.id);
                  else router.push(`/chat-detail?id=${chat.id}`);
                }}
                onLongPress={(e) => {
                  if (isEditMode) return;
                  setContextAnchor(getAnchorFromEvent(e));
                  setContextChat(chat);
                }}
                activeOpacity={0.7}
              >
                {isEditMode && (
                  <View style={[styles.checkbox, isSelected && { backgroundColor: colors.primary, borderColor: colors.primary }, { borderColor: colors.textMuted }]}>
                    {isSelected && <Check size={12} color={'#ffffff'} />}
                  </View>
                )}

                {/* Avatar */}
                <View style={styles.avatarWrap}>
                  {chat.avatarUrl ? (
                    <Image source={{ uri: chat.avatarUrl }} style={styles.avatarImage} />
                  ) : (
                    <View style={[styles.avatar, { backgroundColor: chat.bgColor }]}>
                      <Text style={[styles.avatarText, { color: chat.textColor }]}>{chat.initials}</Text>
                    </View>
                  )}
                </View>

                {/* Content */}
                <View style={styles.chatContent}>
                  <View style={styles.chatHeader}>
                    <Text style={[styles.chatName, { color: colors.text }]} numberOfLines={1}>
                      {chat.name}
                    </Text>
                    <View style={styles.timeRow}>
                      {chat.isPinned && <Pin size={12} color={colors.textMuted} style={{ marginRight: 4 }} />}
                      <Text style={[styles.chatTime, chat.unread > 0 ? { color: colors.primary, fontWeight: '700' } : { color: colors.textMuted }]}>
                        {chat.time}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.chatSubHeader}>
                    <Text
                      style={[
                        styles.chatMessage,
                        { color: chat.unread > 0 ? colors.text : colors.textSecondary },
                        chat.unread > 0 && styles.messageUnread,
                      ]}
                      numberOfLines={1}
                    >
                      {chat.subtitle}
                    </Text>
                    {chat.unread > 0 ? (
                      <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
                        <Text style={[styles.unreadBadgeText, { color: '#ffffff' }]}>
                          {chat.unread > 99 ? '99+' : chat.unread}
                        </Text>
                      </View>
                    ) : (
                      chat.isRead && <CheckCheck size={14} color={colors.primary} style={styles.readStatus} />
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />

      <GlassActionModal
        visible={!!contextChat}
        anchor={contextAnchor}
        onClose={() => setContextChat(null)}
        previewTitle={contextChat?.name}
        previewSubtitle={contextChat?.subtitle}
        actions={
          contextChat
            ? [
                {
                  key: 'pin',
                  label: contextChat.isPinned ? 'Unpin' : 'Pin',
                  icon: <Pin size={19} color={colors.text} />,
                  onPress: async () => {
                    await supabase
                      .from('chat_participants')
                      .update({ is_pinned: !contextChat.isPinned })
                      .eq('user_id', user?.id)
                      .eq('conversation_id', contextChat.id);
                    refetch();
                  },
                },
                {
                  key: 'archive',
                  label: 'Archive',
                  icon: <Archive size={19} color={colors.text} />,
                  onPress: async () => {
                    await supabase
                      .from('chat_participants')
                      .update({ is_archived: true })
                      .eq('user_id', user?.id)
                      .eq('conversation_id', contextChat.id);
                    refetch();
                  },
                },
                {
                  key: 'delete',
                  label: 'Delete / Leave',
                  destructive: true,
                  dividerBefore: true,
                  icon: <Trash2 size={19} color="#ef4444" />,
                  onPress: () => deleteChatsByIds([contextChat.id]),
                },
              ]
            : []
        }
      />

      <GlassActionModal
        visible={confirmBatchDelete}
        anchor={batchDeleteAnchor}
        onClose={() => setConfirmBatchDelete(false)}
        previewTitle="Delete / Leave Chats"
        previewSubtitle={`Remove ${selectedIds.length} selected conversation${selectedIds.length > 1 ? 's' : ''} from your inbox?`}
        actions={[
          {
            key: 'confirm',
            label: 'Remove',
            destructive: true,
            icon: <Trash2 size={19} color="#ef4444" />,
            onPress: () => deleteChatsByIds(selectedIds),
          },
          {
            key: 'cancel',
            label: 'Cancel',
            dividerBefore: true,
            onPress: () => setConfirmBatchDelete(false),
          },
        ]}
      />
      <GlassActionModal
        visible={!!completionModal}
        anchor={completionModal?.anchor}
        onClose={() => setCompletionModal(null)}
        previewTitle={completionModal?.title}
        previewSubtitle={completionModal?.subtitle}
        actions={
          completionModal
            ? [
                {
                  key: 'done',
                  label: 'Done',
                  icon: <CheckCircle2 size={19} color="#10b981" />,
                  onPress: () => setCompletionModal(null),
                },
              ]
            : []
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerLeft: { flex: 1 },
  headerTitle: { fontSize: 26, fontWeight: '800' },
  headerRight: { flexDirection: 'row', gap: 10 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryIconBtn: { borderWidth: 0 },
  
  searchRow: { paddingHorizontal: 16, paddingBottom: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 15, fontWeight: '500' },

  archiveBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 8,
  },
  archiveBtnText: { fontSize: 13, fontWeight: '600' },

  filterScroll: { borderBottomWidth: 1 },
  filterScrollContent: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  filterPillText: { fontSize: 13, fontWeight: '600' },

  editToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  toolbarBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 4 },
  toolbarText: { fontSize: 14, fontWeight: '600' },
  toolbarRight: { flexDirection: 'row', gap: 16 },

  chatList: { flex: 1 },
  chatListContent: { paddingBottom: 120 },
  
  chatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  chatItemSelected: {},
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {},

  avatarWrap: {
    position: 'relative',
    marginRight: 14,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 20,
  },
  avatarText: { fontSize: 18, fontWeight: '700' },

  chatContent: { flex: 1 },
  chatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  chatName: { fontSize: 16, fontWeight: '700', flex: 1, marginRight: 8 },
  timeRow: { flexDirection: 'row', alignItems: 'center' },
  chatTime: { fontSize: 12, fontWeight: '500' },
  timeUnread: { fontWeight: '700' },
  
  chatSubHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chatMessage: { fontSize: 14, flex: 1, paddingRight: 12 },
  messageUnread: { fontWeight: '600' },
  
  unreadBadge: {
    paddingHorizontal: 6,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: { fontSize: 11, fontWeight: '700' },
  readStatus: { marginLeft: 4 },

  emptyState: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 40 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 16 },
  emptySub: { fontSize: 14, textAlign: 'center', marginTop: 8 },
});

