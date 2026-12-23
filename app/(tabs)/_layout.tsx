import { useEffect, useRef, useState } from 'react';
import { Tabs, router, usePathname } from 'expo-router';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { formatLastMessagePreview } from '../../lib/chat-attachments';
import {
  fetchChatsData,
  formatChatTime,
  getActiveConversationId,
  getTotalUnreadCount,
  ChatItemData,
} from '../../lib/chat-data';
import { Nav3DIcon } from '../../components/navigation/Nav3DIcon';
import { LiquidGlassTabBar } from '../../components/navigation/LiquidGlassTabBar';
import { HelixDotsLoader } from '../../components/common/HelixDotsLoader';

export default function TabsLayout() {
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const isSettingsPage = pathname.endsWith('/settings') || pathname === '/settings';

  const hasJoinedClass = !!(user?.user_metadata?.cohort_code || user?.user_metadata?.class_joined);

  const { data: chats = [] } = useQuery({
    queryKey: ['chats', user?.id],
    queryFn: () => fetchChatsData(user!.id),
    enabled: !!user?.id,
    staleTime: 1000 * 60,
  });

  const memberConvIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => { 
    memberConvIdsRef.current = new Set(chats.map((c) => c.id));
  }, [chats]);

  useEffect(() => {
    if (!user?.id) return;

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleInboxRefresh = () => {
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
      }, 2500);
    };

    const channel = supabase
      .channel(`tabs_chat_unread_${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_participants',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          scheduleInboxRefresh();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
        },
        (payload) => {
          const newMsg = payload.new as {
            id: string;
            conversation_id: string;
            sender_id: string;
            content: string;
            created_at: string;
          };

          if (!newMsg?.conversation_id) return;
          if (!memberConvIdsRef.current.has(newMsg.conversation_id)) return;

          const isFromMe = newMsg.sender_id === user.id;
          const isCurrentlyOpen = getActiveConversationId() === newMsg.conversation_id;

          queryClient.setQueryData(['chats', user.id], (oldChats: ChatItemData[] | undefined) => {
            if (!Array.isArray(oldChats)) return oldChats;
            return oldChats.map((c) => {
              if (c.id !== newMsg.conversation_id) return c;
              const nextUnread = isFromMe || isCurrentlyOpen ? 0 : (c.unread || 0) + 1;
              return {
                ...c,
                subtitle: formatLastMessagePreview(newMsg.content),
                time: formatChatTime(newMsg.created_at),
                timestamp: new Date(newMsg.created_at).getTime(),
                unread: nextUnread,
                isRead: nextUnread === 0,
              };
            });
          });
        }
      )
      .subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient]);

  const totalUnread = getTotalUnreadCount(chats);
  const chatBadge = totalUnread > 0 ? (totalUnread > 99 ? '99+' : totalUnread) : undefined;

  const bottomOffset = Math.max(insets.bottom, 12);

  // Entry transition loader shown after login / accessing the main tab pages
  const [showEntryLoader, setShowEntryLoader] = useState(true);
  const entryOpacity = useSharedValue(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      entryOpacity.value = withTiming(0, { duration: 340 }, (finished) => {
        if (finished) {
          runOnJS(setShowEntryLoader)(false);
        }
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [entryOpacity]);

  const entryOverlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: entryOpacity.value,
  }));

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) => <LiquidGlassTabBar {...props} />}
        screenOptions={{
          headerShown: false,
        }}
      >
        <Tabs.Screen
          name="dashboard"
          options={{
            title: 'Home',
            tabBarIcon: ({ focused, color }) => (
              <Nav3DIcon
                name="home"
                focused={focused}
                color={color}
                isDarkMode={isDarkMode}
                primaryColor={colors.primary}
                activeIconColor={colors.onPrimary}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="calendar"
          options={{
            title: 'Calendar',
            href: hasJoinedClass ? '/calendar' : null,
            tabBarIcon: ({ focused, color }) => (
              <Nav3DIcon
                name="calendar"
                focused={focused}
                color={color}
                isDarkMode={isDarkMode}
                primaryColor={colors.primary}
                activeIconColor={colors.onPrimary}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="timetable"
          options={{
            title: 'Timetable',
            href: hasJoinedClass ? '/timetable' : null,
            tabBarIcon: ({ focused, color }) => (
              <Nav3DIcon
                name="timetable"
                focused={focused}
                color={color}
                isDarkMode={isDarkMode}
                primaryColor={colors.primary}
                activeIconColor={colors.onPrimary}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="chat"
          options={{
            title: 'Chat',
            href: hasJoinedClass ? '/chat' : null,
            tabBarBadge: chatBadge,
            tabBarIcon: ({ focused, color }) => (
              <Nav3DIcon
                name="chat"
                focused={focused}
                color={color}
                isDarkMode={isDarkMode}
                primaryColor={colors.primary}
                activeIconColor={colors.onPrimary}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            href: hasJoinedClass ? '/settings' : null,
            tabBarIcon: ({ focused, color }) => (
              <Nav3DIcon
                name="settings"
                focused={focused}
                color={color}
                isDarkMode={isDarkMode}
                primaryColor={colors.primary}
                activeIconColor={colors.onPrimary}
              />
            ),
          }}
        />
      </Tabs>

      {/* Liquid Glass Floating AI Button accessible on tab pages except Settings (only when joined class) */}
      {!isSettingsPage && hasJoinedClass && (
        <TouchableOpacity accessibilityRole="button"
          style={[
            styles.floatingAiBtn,
            {
              bottom: bottomOffset + 78,
              backgroundColor: colors.primary,
              shadowColor: colors.primary,
            },
          ]}
          activeOpacity={0.85}
          onPress={() => router.push('/ai-helper')}
        >
          <View style={styles.floatingAiSpecular} />
          <View style={styles.floatingAiInner}>
            <Sparkles size={22} color={colors.onPrimary} />
          </View>
        </TouchableOpacity>
      )}

      {/* Post-login / Main Pages Entry Transition */}
      {showEntryLoader && (
        <Animated.View
          pointerEvents="auto"
          style={[
            styles.entryLoaderOverlay,
            { backgroundColor: colors.background },
            entryOverlayAnimatedStyle,
          ]}
        >
          <HelixDotsLoader
            size="lg"
            color={colors.primary}
            secondaryColor={colors.accent}
            label="Preparing your workspace..."
            labelColor={colors.textSecondary}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /* Liquid Glass Floating AI Button with specular light & soft glow */
  floatingAiBtn: {
    position: 'absolute',
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#171717',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderTopColor: 'rgba(255, 255, 255, 0.55)',
    borderBottomColor: 'rgba(0, 0, 0, 0.25)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    shadowColor: '#171717',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
    overflow: 'hidden',
  },
  floatingAiSpecular: {
    position: 'absolute',
    top: 3,
    left: 10,
    right: 10,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.42)',
  },
  floatingAiInner: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryLoaderOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
});
