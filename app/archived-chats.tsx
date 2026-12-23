import React, { useState, useCallback } from 'react';
import { useLogoRefresh } from '../components/common/LogoRefresh';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  Alert,
  Image,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  ArchiveRestore,
  Archive,
  Trash2,
  X,
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { ChatItemData } from './(tabs)/chat';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import { DefaultPersonAvatar } from '../components/common/DefaultPersonAvatar';
import { HeaderButton } from '../components/common/HeaderButton';

const formatTime = (dateStr: string) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};

async function fetchArchivedChatsData(userId: string): Promise<ChatItemData[]> {
  const { data: participantsData, error } = await supabase
    .from('chat_participants')
    .select('is_pinned, is_archived, joined_at, chat_conversations(*)')
    .eq('user_id', userId)
    .eq('is_archived', true);

  if (error) throw error;
  const participants = participantsData || [];
  if (participants.length === 0) return [];

  const conversationIds = participants
    .map((p: any) => {
      const conv = Array.isArray(p.chat_conversations) ? p.chat_conversations[0] : p.chat_conversations;
      return conv?.id;
    })
    .filter(Boolean);

  if (conversationIds.length === 0) return [];

  // Batch fetch latest messages and other participant profiles in parallel
  const [{ data: allMessages }, { data: otherParticipants }] = await Promise.all([
    supabase
      .from('chat_messages')
      .select('conversation_id, content, created_at')
      .in('conversation_id', conversationIds)
      .order('created_at', { ascending: false })
      .limit(conversationIds.length * 5),
    supabase
      .from('chat_participants')
      .select('conversation_id, user_id, profiles(full_name, avatar_url)')
      .in('conversation_id', conversationIds)
      .neq('user_id', userId)
      .limit(Math.max(conversationIds.length * 2, 20)),
  ]);

  const latestMsgMap: Record<string, { content: string; created_at: string }> = {};
  for (const m of allMessages || []) {
    if (!latestMsgMap[m.conversation_id]) {
      latestMsgMap[m.conversation_id] = m;
    }
  }

  const otherProfMap: Record<string, { full_name: string; avatar_url: string | null }> = {};
  for (const op of otherParticipants || []) {
    if (!otherProfMap[op.conversation_id] && op.profiles) {
      const p = Array.isArray(op.profiles) ? op.profiles[0] : op.profiles;
      if (p) otherProfMap[op.conversation_id] = p;
    }
  }

  return participants
    .map((p: any) => {
      const conv = Array.isArray(p.chat_conversations) ? p.chat_conversations[0] : p.chat_conversations;
      if (!conv) return null;

      const lastMessage = latestMsgMap[conv.id];
      const otherProf = otherProfMap[conv.id];
      const chatName = conv.is_group
        ? conv.title || 'Study Group'
        : (otherProf?.full_name || conv.title || 'Direct Message');
      const initials = chatName.substring(0, 2).toUpperCase();

      return {
        id: conv.id,
        name: chatName,
        subtitle: lastMessage?.content || 'No messages yet',
        time: lastMessage ? formatTime(lastMessage.created_at) : formatTime(p.joined_at),
        unread: 0,
        isGroup: conv.is_group,
        initials: initials,
        bgColor: conv.color_bg || '#e5e5e5',
        textColor: conv.color_text || '#171717',
        avatarUrl: conv.is_group ? null : (otherProf?.avatar_url || null),
        isPinned: p.is_pinned,
        isArchived: p.is_archived,
      } as ChatItemData;
    })
    .filter(Boolean) as ChatItemData[];
}

export default function ArchivedChatsScreen() {
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [pendingAction, setPendingAction] = useState<{
    mode: 'unarchive' | 'delete';
    id: string;
    name: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);

  const {
    data: archivedList = [],
    isLoading: loading,
    isRefetching: refreshing,
    refetch,
  } = useQuery({
    queryKey: ['archivedChats', user?.id],
    queryFn: () => fetchArchivedChatsData(user!.id),
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 3,
  });
  const refresh = useLogoRefresh(refreshing);

  const onRefresh = useCallback(() => {
    refetch();
  }, [refetch]);

  const handleUnarchive = (id: string, name: string, anchor?: PopoverAnchor | null) => {
    setPendingAction({ mode: 'unarchive', id, name, anchor });
  };

  const handleDelete = (id: string, name: string, anchor?: PopoverAnchor | null) => {
    setPendingAction({ mode: 'delete', id, name, anchor });
  };

  const executePendingAction = async () => {
    if (!user || !pendingAction) return;
    const { mode, id } = pendingAction;

    queryClient.setQueryData<ChatItemData[]>(['archivedChats', user.id], (old) =>
      old ? old.filter((item) => item.id !== id) : []
    );

    if (mode === 'unarchive') {
      await supabase
        .from('chat_participants')
        .update({ is_archived: false })
        .eq('user_id', user.id)
        .eq('conversation_id', id);
    } else {
      await supabase
        .from('chat_participants')
        .delete()
        .eq('user_id', user.id)
        .eq('conversation_id', id);
    }

    queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
    queryClient.invalidateQueries({ queryKey: ['archivedChats', user.id] });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <HeaderButton accessibilityLabel="Go back"
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>

        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Archived Chats</Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
            {archivedList.length} archived conversation(s)
          </Text>
        </View>

        <View style={{ width: 38 }} />
      </View>

      <View style={{ flex: 1 }}>
      <ScrollView
        onScroll={refresh.onScroll}
        scrollEventThrottle={16}
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...refresh.refreshProps} refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.content}>
          {archivedList.length === 0 ? (
            <View style={styles.emptyState}>
              <Archive size={48} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No Archived Chats</Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                Chats you archive from the Chat screen will appear here.
              </Text>
            </View>
          ) : (
            archivedList.map((chat, idx) => (
              <View
                key={chat.id ? `${chat.id}-${idx}` : `archived-${idx}`}
                style={[styles.chatCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
              >
                <View style={styles.avatarWrap}>
                  {chat.avatarUrl ? (
                    <Image
                      source={{ uri: chat.avatarUrl }}
                      style={{ width: 46, height: 46, borderRadius: 23 }}
                    />
                  ) : (
                    <DefaultPersonAvatar size={46} isDarkMode={isDarkMode} />
                  )}
                </View>

                <View style={styles.chatDetails}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.chatName, { color: colors.text }]} numberOfLines={1}>
                      {chat.name}
                    </Text>
                  </View>
                  <Text style={[styles.chatSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {chat.subtitle}
                  </Text>
                  <Text style={[styles.chatTime, { color: colors.textMuted }]}>{chat.time}</Text>
                </View>

                <View style={styles.actionRow}>
                  <TouchableOpacity accessibilityRole="button"
                    style={[styles.actionBtn, { backgroundColor: colors.inputBg }]}
                    onPress={(e) => handleUnarchive(chat.id, chat.name, getAnchorFromEvent(e))}
                    activeOpacity={0.8}
                  >
                    <ArchiveRestore size={18} color={colors.primary} />
                  </TouchableOpacity>

                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete"
                    style={[styles.actionBtn, { backgroundColor: colors.inputBg }]}
                    onPress={(e) => handleDelete(chat.id, chat.name, getAnchorFromEvent(e))}
                    activeOpacity={0.8}
                  >
                    <Trash2 size={18} color="#e0605a" />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
        {refresh.indicator}
      </View>

      <GlassActionModal
        visible={!!pendingAction}
        anchor={pendingAction?.anchor}
        onClose={() => setPendingAction(null)}
        previewTitle={
          pendingAction?.mode === 'unarchive' ? 'Unarchive Conversation' : 'Leave / Delete Chat'
        }
        previewSubtitle={
          pendingAction
            ? pendingAction.mode === 'unarchive'
              ? `Move "${pendingAction.name}" back to your active inbox?`
              : `Permanently remove "${pendingAction.name}" from archives?`
            : undefined
        }
        actions={
          pendingAction
            ? [
                {
                  key: 'confirm',
                  label: pendingAction.mode === 'unarchive' ? 'Unarchive' : 'Delete',
                  destructive: pendingAction.mode === 'delete',
                  icon:
                    pendingAction.mode === 'unarchive' ? (
                      <ArchiveRestore size={19} color={colors.text} />
                    ) : (
                      <Trash2 size={19} color="#e0605a" />
                    ),
                  onPress: executePendingAction,
                },
                {
                  key: 'cancel',
                  label: 'Cancel',
                  dividerBefore: true,
                  icon: <X size={19} color={colors.textSecondary} />,
                  onPress: () => setPendingAction(null),
                },
              ]
            : []
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  headerSub: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  
  scrollView: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },

  emptyState: { alignItems: 'center', marginTop: 80, paddingHorizontal: 40 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 16 },
  emptySub: { fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 20 },

  chatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  avatarWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: { fontSize: 16, fontWeight: '700' },
  
  chatDetails: { flex: 1, paddingRight: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  chatName: { fontSize: 15, fontWeight: '700' },
  chatSub: { fontSize: 13, marginBottom: 2 },
  chatTime: { fontSize: 11, fontWeight: '500' },

  actionRow: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
