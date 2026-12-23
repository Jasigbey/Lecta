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
import { useTheme, softCardStyle, softFill } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { ChatItemData, fetchChatsData } from '../../lib/chat-data';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../../components/common/GlassActionModal';
import { DefaultPersonAvatar } from '../../components/common/DefaultPersonAvatar';
import { HeaderButton } from '../../components/common/HeaderButton';
import { log } from '../../lib/logger';
import { toast } from '../../lib/toast';

import { PressableScale } from '../../components/common/PressableScale';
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
        log.error('Delete/leave chat error:', error);
        if (previous) {
          queryClient.setQueryData(['chats', user.id], previous);
        }
        toast.fromAlert('Could Not Remove Chat', 'Database permission (RLS) blocked removing this chat. Run supabase/cleanup_old_group_chats.sql in Supabase SQL Editor to delete old group chats and enable chat leaving.');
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

  const softCard = softCardStyle(colors, isDarkMode);
  const fill = softFill(isDarkMode);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Chats</Text>
        </View>
        <View style={styles.headerRight}>
          <HeaderButton
            style={[styles.iconBtn, softCard]}
            onPress={() => {
              setIsEditMode(!isEditMode);
              setSelectedIds([]);
            }}
          >
            {isEditMode ? <Check size={19} color={colors.text} /> : <Edit3 size={19} color={colors.text} />}
          </HeaderButton>
          <HeaderButton accessibilityLabel="Add"
            style={[styles.iconBtn, styles.primaryIconBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.push('/new-chat')}
          >
            <Plus size={20} color={colors.onPrimary} />
          </HeaderButton>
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
          <View style={[styles.searchBox, softCard]}>
            <Search size={18} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search"
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
        </View>

        <TouchableOpacity accessibilityRole="button"
          style={[styles.archiveBtnRow, { backgroundColor: colors.background }]}
          onPress={() => router.push('/archived-chats')}
        >
          <Archive size={18} color={colors.textSecondary} />
          <Text style={[styles.archiveBtnText, { color: colors.textSecondary }]}>Archived chats</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Filter Tabs */}
      <View style={[styles.filterScroll, { backgroundColor: colors.background }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScrollContent}>
          {filterCategoryTabs.map((tab) => {
            const isSelected = activeFilterTab === tab;
            return (
              <TouchableOpacity accessibilityRole="button"
                key={tab}
                onPress={() => setActiveFilterTab(tab)}
                style={[
                  styles.filterPill,
                  isSelected ? { backgroundColor: colors.text } : softCard,
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterPillText, { color: isSelected ? colors.card : colors.textSecondary }]}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Edit Mode Toolbar */}
      {isEditMode && (
        <View style={[styles.editToolbar, softCard]}>
          <TouchableOpacity accessibilityRole="button" onPress={handleSelectAll} style={styles.toolbarBtn}>
            <CheckCircle2 size={18} color={colors.text} />
            <Text style={[styles.toolbarText, { color: colors.text }]}>Select all</Text>
          </TouchableOpacity>
          <View style={styles.toolbarRight}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Pin" onPress={handlePinSelected} style={styles.toolbarBtn} disabled={selectedIds.length === 0}>
              <Pin size={18} color={selectedIds.length ? colors.text : colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={(e) => handleArchiveSelected(getAnchorFromEvent(e))} style={styles.toolbarBtn} disabled={selectedIds.length === 0}>
              <Archive size={18} color={selectedIds.length ? colors.text : colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete" onPress={(e) => handleDeleteSelected(getAnchorFromEvent(e))} style={styles.toolbarBtn} disabled={selectedIds.length === 0}>
              <Trash2 size={18} color={selectedIds.length ? colors.danger : colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Chat List */}
      <FlatList
        data={filteredChats}
        keyExtractor={(item, index) => (item.id ? item.id : `chat-${index}`)}
        style={styles.chatList}
        contentContainerStyle={[
          styles.chatListContent,
          filteredChats.length > 0 && [styles.chatListCard, { backgroundColor: colors.card }],
        ]}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        onScroll={handleListScroll}
        scrollEventThrottle={16}
        onTouchStart={handleListTouchStart}
        onTouchMove={handleListTouchMove}
        ItemSeparatorComponent={() => (
          <View
            style={[
              styles.chatSeparator,
              { backgroundColor: colors.divider },
            ]}
          />
        )}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyState}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.lavender }]}>
                <FolderKanban size={26} color={colors.lavenderText} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No chats yet</Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                {searchQuery ? 'Try adjusting your search.' : 'Start a new conversation to see it here.'}
              </Text>
            </View>
          ) : undefined
        }
          renderItem={({ item: chat }) => {
            const isSelected = selectedIds.includes(chat.id);
            return (
              <PressableScale accessibilityRole="button"
                style={[
                  styles.chatItem,
                  isSelected && [styles.chatItemSelected, { backgroundColor: fill }],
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
                  <View style={[styles.checkbox, { borderColor: colors.textMuted }, isSelected && { backgroundColor: colors.text, borderColor: colors.text }]}>
                    {isSelected && <Check size={12} color={colors.card} />}
                  </View>
                )}

                {/* Avatar */}
                <View style={styles.avatarWrap}>
                  {chat.avatarUrl ? (
                    <Image source={{ uri: chat.avatarUrl }} style={styles.avatarImage} />
                  ) : (
                    <DefaultPersonAvatar size={52} isDarkMode={isDarkMode} />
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
                      <Text style={[styles.chatTime, chat.unread > 0 ? { color: colors.lavenderText, fontWeight: '600' } : { color: colors.textMuted }]}>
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
                      <View style={[styles.unreadBadge, { backgroundColor: colors.lavender }]}>
                        <Text style={[styles.unreadBadgeText, { color: colors.lavenderText }]}>
                          {chat.unread > 99 ? '99+' : chat.unread}
                        </Text>
                      </View>
                    ) : (
                      chat.isRead && <CheckCheck size={14} color={colors.lavenderText} style={styles.readStatus} />
                    )}
                  </View>
                </View>
              </PressableScale>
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
                  icon: <Trash2 size={19} color={colors.danger} />,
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
            icon: <Trash2 size={19} color={colors.danger} />,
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
                  icon: <CheckCircle2 size={19} color={colors.success} />,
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
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 16,
  },
  headerLeft: { flex: 1 },
  headerTitle: { fontSize: 28, fontWeight: '600', letterSpacing: -0.5 },
  headerRight: { flexDirection: 'row', gap: 10 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryIconBtn: {},

  searchRow: { paddingHorizontal: 20, paddingBottom: 6, paddingTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 15, fontWeight: '400' },

  archiveBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 8,
  },
  archiveBtnText: { fontSize: 14, fontWeight: '500' },

  filterScroll: {},
  filterScrollContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16, gap: 8 },
  filterPill: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
  },
  filterPillText: { fontSize: 14, fontWeight: '500' },

  editToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  toolbarBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 4 },
  toolbarText: { fontSize: 14, fontWeight: '500' },
  toolbarRight: { flexDirection: 'row', gap: 16 },

  chatList: { flex: 1 },
  chatListContent: { paddingBottom: 120 },
  chatListCard: {
    marginHorizontal: 16,
    borderRadius: 28,
    paddingVertical: 6,
    overflow: 'hidden',
    marginBottom: 120,
    paddingBottom: 6,
  },

  chatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  chatSeparator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 82,
    marginRight: 16,
  },
  chatItemSelected: {},
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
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
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },

  chatContent: { flex: 1 },
  chatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
  chatName: { fontSize: 16, fontWeight: '600', flex: 1, marginRight: 8 },
  timeRow: { flexDirection: 'row', alignItems: 'center' },
  chatTime: { fontSize: 12.5, fontWeight: '400' },
  timeUnread: { fontWeight: '600' },

  chatSubHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chatMessage: { fontSize: 14, flex: 1, paddingRight: 12 },
  messageUnread: { fontWeight: '500' },

  unreadBadge: {
    paddingHorizontal: 7,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: { fontSize: 11.5, fontWeight: '600' },
  readStatus: { marginLeft: 4 },

  emptyState: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 40 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 19, fontWeight: '600', letterSpacing: -0.2, marginTop: 16 },
  emptySub: { fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 20 },
});
