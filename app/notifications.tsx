import React, { useState, useCallback, useEffect } from 'react';
import { useLogoRefresh } from '../components/common/LogoRefresh';
import { useQuery } from '@tanstack/react-query';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  RefreshControl,
  Alert,
} from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  Bell,
  Clock,
  FileText,
  Sparkles,
  Award,
  CheckCheck,
  Trash2,
  Calendar,
  ChevronRight,
  Inbox,
  AlertTriangle,
  X,
} from 'lucide-react-native';
import { Books3D as BookOpen } from '../components/common/Emoji3D';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { safeStorage } from '../lib/storage';
import { enrichDeadline } from '../lib/deadlines-engine';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import { HeaderButton } from '../components/common/HeaderButton';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';

import { PressableScale } from '../components/common/PressableScale';
const filterCategories = ['All', 'Unread', 'Schedule', 'Academic', 'Announcement', 'System'];

const categoryIconMap: Record<string, any> = {
  Academic:     FileText,
  Announcement: Bell,
  System:       Sparkles,
  Schedule:     Calendar,
};

const categoryColorMap: Record<string, { color: string; bgColor: string }> = {
  Academic:     { color: '#171717', bgColor: '#f4f4f5' },
  Announcement: { color: '#0a0a0a', bgColor: '#e5e5e5' },
  System:       { color: '#262626', bgColor: '#f4f4f5' },
  Schedule:     { color: '#525252', bgColor: '#f4f4f5' },
};

export interface NotificationItem {
  id: string;
  dbId?: string;
  title: string;
  message: string;
  time: string;
  createdAt: string;
  category: 'Academic' | 'Announcement' | 'System' | 'Schedule';
  isRead: boolean;
  color: string;
  bgColor: string;
  icon: any;
  targetRoute?: string;
}

const formatTime = (dateStr: string): string => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));
  if (diff < 1) return 'Just now';
  if (diff < 60) return `${diff}m ago`;
  if (diff < 1440) return `${Math.floor(diff / 60)}h ago`;
  if (Math.floor(diff / 1440) === 1) return 'Yesterday';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

// ─── Query function (outside component) ────────────────────────────────────

async function fetchNotificationsData(
  userId: string,
  readStorageKey: string,
  deletedStorageKey: string
): Promise<NotificationItem[]> {
  const [storedRead, storedDeleted, storedCompletedCal] = await Promise.all([
    safeStorage.getItem(readStorageKey),
    safeStorage.getItem(deletedStorageKey),
    safeStorage.getItem(`@lecta_calendar_completed_events_${userId}`),
  ]);
  const readIds = new Set<string>(safeJsonParse(storedRead, []));
  const deletedIds = new Set<string>(safeJsonParse(storedDeleted, []));
  const completedCalMap: Record<string, boolean> = safeJsonParse(storedCompletedCal, {});

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 7);
  const cutoffIso = cutoffDate.toISOString();

  const [{ data: dbNotifs }, { data: announcements }, { data: materials }, { data: calEvents }] = await Promise.all([
    supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(40),
    supabase.from('announcements').select('id, title, body, category, priority, created_at').order('created_at', { ascending: false }).limit(20),
    supabase.from('course_materials').select('id, title, file_url, created_at, courses(code, title)').order('created_at', { ascending: false }).limit(15),
    supabase.from('calendar_events').select('id, title, event_type, priority, due_date, courses(code, title)').gte('due_date', cutoffIso).order('due_date', { ascending: true }).limit(30),
  ]);

  const items: NotificationItem[] = [];

  // 1. Upcoming Deadlines & Exam Alerts
  (calEvents || []).forEach((e: any) => {
    const id = `deadline_${e.id}`;
    if (deletedIds.has(id) || completedCalMap[e.id]) return;

    const enriched = enrichDeadline(e, false);
    // Include urgent, tomorrow, overdue, or exams
    if (
      enriched.status === 'due_today' ||
      enriched.status === 'due_tomorrow' ||
      enriched.status === 'overdue' ||
      e.event_type.toLowerCase() === 'exam'
    ) {
      const isUrgent = enriched.status === 'due_today' || enriched.status === 'overdue';
      items.push({
        id,
        title: `${isUrgent ? '🚨' : '⏳'} ${e.event_type}: ${e.title}`,
        message: `${enriched.countdownText} for ${e.courses?.code || 'Course'}. Due ${enriched.formattedDate} at ${enriched.formattedTime}. Tap to view.`,
        time: enriched.countdownText,
        createdAt: e.due_date,
        category: 'Schedule',
        isRead: readIds.has(id),
        color: enriched.badgeColor,
        bgColor: isUrgent ? '#fef2f2' : '#fff7ed',
        icon: isUrgent ? AlertTriangle : Calendar,
        targetRoute: '/calendar',
      });
    }
  });

  (dbNotifs || []).forEach((n: any) => {
    const id = `db_${n.id}`;
    if (deletedIds.has(id)) return;
    const cat = (n.category || 'System') as any;
    const colorData = categoryColorMap[cat] || categoryColorMap['System'];
    items.push({
      id, dbId: n.id,
      title: n.title, message: n.body,
      time: formatTime(n.created_at), createdAt: n.created_at,
      category: cat, isRead: n.is_read || readIds.has(id),
      color: colorData.color, bgColor: colorData.bgColor,
      icon: categoryIconMap[cat] || Bell,
      targetRoute: n.target_route || undefined,
    });
  });

  (announcements || []).forEach((a: any) => {
    const id = `announcement_${a.id}`;
    if (deletedIds.has(id)) return;
    const isUrgent = a.priority === 'HIGH' || a.priority === 'urgent';
    const colorData = isUrgent ? { color: '#e0605a', bgColor: '#fef2f2' } : categoryColorMap['Announcement'];
    items.push({
      id, title: `Announcement: ${a.title}`, message: a.body,
      time: formatTime(a.created_at), createdAt: a.created_at,
      category: 'Announcement', isRead: readIds.has(id),
      color: colorData.color, bgColor: colorData.bgColor,
      icon: isUrgent ? AlertTriangle : Bell,
      targetRoute: '/announcements',
    });
  });

  (materials || []).forEach((m: any) => {
    const id = `material_${m.id}`;
    if (deletedIds.has(id)) return;
    const colorData = categoryColorMap['Academic'];
    items.push({
      id, title: `New Material: ${m.title || 'Course Document'}`,
      message: `New study material posted for ${m.courses?.code || 'Course'}. Tap to view or download.`,
      time: formatTime(m.created_at), createdAt: m.created_at,
      category: 'Academic', isRead: readIds.has(id),
      color: colorData.color, bgColor: colorData.bgColor,
      icon: BookOpen, targetRoute: '/documents',
    });
  });

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return items;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function NotificationsScreen() {
  const [activeFilter, setActiveFilter] = useState('All');
  // Local state for optimistic read/delete updates
  const [localNotifications, setLocalNotifications] = useState<NotificationItem[]>([]);
  const [hasInitialized, setHasInitialized] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearAnchor, setClearAnchor] = useState<PopoverAnchor | null>(null);
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();

  const readStorageKey = `@lecta_read_notifications_${user?.id || 'guest'}`;
  const deletedStorageKey = `@lecta_deleted_notifications_${user?.id || 'guest'}`;

  const {
    data: fetchedNotifications = [],
    isLoading: loading,
    isRefetching: refreshing,
    refetch,
  } = useQuery<NotificationItem[]>({
    queryKey: ['notifications', user?.id],
    queryFn: () => fetchNotificationsData(user!.id, readStorageKey, deletedStorageKey),
    enabled: !!user,
    staleTime: 1000 * 60 * 2,
  });
  const refresh = useLogoRefresh(refreshing);

  useEffect(() => {
    if (fetchedNotifications.length > 0 || !hasInitialized) {
      setLocalNotifications(fetchedNotifications);
      setHasInitialized(true);
    }
  }, [fetchedNotifications, hasInitialized]);

  const notifications = hasInitialized ? localNotifications : fetchedNotifications;

  const onRefresh = useCallback(() => { refetch(); }, [refetch]);

  // Real-time subscription — debounced refetch scoped cleanly
  useEffect(() => {
    if (!user) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const debouncedRefetch = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        refetch();
      }, 2000);
    };

    const notifSub = supabase
      .channel(`public_notifications_channel_${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        debouncedRefetch
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'announcements' }, debouncedRefetch)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'course_materials' }, debouncedRefetch)
      .subscribe();
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(notifSub);
    };
  }, [user, refetch]);

  const markItemAsRead = async (item: NotificationItem) => {
    if (item.isRead) return;

    // Update state immediately
    setLocalNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
    );

    // Save to local storage
    try {
      const stored = await safeStorage.getItem(readStorageKey);
      const readIds: string[] = safeJsonParse(stored, []);
      if (!readIds.includes(item.id)) {
        readIds.push(item.id);
        await safeStorage.setItem(readStorageKey, JSON.stringify(readIds));
      }
    } catch (e) {
      log.error('Error saving read notification locally:', e);
    }

    // If it's a DB notification, update Supabase
    if (item.dbId) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', item.dbId);
    }
  };

  const handleNotificationPress = async (item: NotificationItem) => {
    await markItemAsRead(item);

    if (item.targetRoute) {
      router.push(item.targetRoute as any);
    }
  };

  const markAllRead = async () => {
    if (notifications.length === 0) return;

    const allIds = notifications.map((n) => n.id);
    setLocalNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));

    try {
      await safeStorage.setItem(readStorageKey, JSON.stringify(allIds));
    } catch (e) {
      log.error('Error marking all read:', e);
    }

    if (user) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
    }
  };

  const deleteNotification = async (id: string, dbId?: string) => {
    setLocalNotifications((prev) => prev.filter((item) => item.id !== id));

    try {
      const stored = await safeStorage.getItem(deletedStorageKey);
      const deletedIds: string[] = safeJsonParse(stored, []);
      if (!deletedIds.includes(id)) {
        deletedIds.push(id);
        await safeStorage.setItem(deletedStorageKey, JSON.stringify(deletedIds));
      }
    } catch (e) {
      log.error('Error deleting notification locally:', e);
    }

    if (dbId) {
      await supabase.from('notifications').delete().eq('id', dbId);
    }
  };

  const clearAllNotifications = (anchor?: PopoverAnchor | null) => {
    if (notifications.length === 0) return;
    setClearAnchor(anchor ?? null);
    setShowClearConfirm(true);
  };

  const confirmClearAllNotifications = async () => {
    const allIds = notifications.map((n) => n.id);
    setLocalNotifications([]);

    try {
      const stored = await safeStorage.getItem(deletedStorageKey);
      const existing: string[] = safeJsonParse(stored, []);
      const combined = Array.from(new Set([...existing, ...allIds]));
      await safeStorage.setItem(deletedStorageKey, JSON.stringify(combined));
    } catch (e) {
      log.error('Error clearing notifications locally:', e);
    }

    if (user) {
      await supabase.from('notifications').delete().eq('user_id', user.id);
    }
  };

  const filteredNotifications = notifications.filter((item) => {
    if (activeFilter === 'Unread') return !item.isRead;
    if (activeFilter === 'Academic') return item.category === 'Academic';
    if (activeFilter === 'Announcement') return item.category === 'Announcement';
    if (activeFilter === 'System') return item.category === 'System' || item.category === 'Schedule';
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header Bar */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <HeaderButton accessibilityLabel="Go back"
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>

        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Notifications</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '500' }}>
            {unreadCount > 0 ? `${unreadCount} unread update${unreadCount > 1 ? 's' : ''}` : 'All caught up'}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {unreadCount > 0 && (
            <TouchableOpacity accessibilityRole="button" onPress={markAllRead} activeOpacity={0.7}>
              <Text style={[styles.markReadText, { color: colors.text }]}>Mark read</Text>
            </TouchableOpacity>
          )}

          {notifications.length > 0 && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete"
              onPress={(e) => clearAllNotifications(getAnchorFromEvent(e))}
              activeOpacity={0.7}
              style={styles.clearHeaderBtn}
            >
              <Trash2 size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Filter Tabs */}
      <View style={[styles.filterRow, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        {filterCategories.map((cat) => {
          const isSelected = activeFilter === cat;
          const count = cat === 'Unread' ? unreadCount : undefined;

          return (
            <TouchableOpacity accessibilityRole="button"
              key={cat}
              onPress={() => setActiveFilter(cat)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: isSelected ? '#171717' : colors.card,
                  borderColor: isSelected ? '#171717' : colors.cardBorder,
                },
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: isSelected ? '#ffffff' : colors.textSecondary },
                ]}
              >
                {cat} {count !== undefined && count > 0 ? `(${count})` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <LogoSpinner size="large" color={colors.primary} />
          <Text style={{ color: colors.textSecondary, marginTop: 12, fontWeight: '600' }}>
            Loading notifications...
          </Text>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
        <FlatList
          onScroll={refresh.onScroll}
          scrollEventThrottle={16}
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, filteredNotifications.length > 0 && styles.notificationsList]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl {...refresh.refreshProps} refreshing={refreshing} onRefresh={onRefresh} />}
          data={filteredNotifications}
          keyExtractor={(item, idx) => (item.id ? `${item.id}-${idx}` : `notif-${idx}`)}
          initialNumToRender={10}
          windowSize={7}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Inbox size={48} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No Notifications</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                {activeFilter === 'Unread'
                  ? "You have no unread notifications right now."
                  : "You're all caught up! Academic and announcement updates will appear here."}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
                const IconComp = item.icon;
                return (
                  <PressableScale accessibilityRole="button"
                    activeOpacity={0.75}
                    onPress={() => handleNotificationPress(item)}
                    style={[
                      styles.notificationCard,
                      {
                        backgroundColor: colors.card,
                        borderColor: !item.isRead ? '#171717' : colors.cardBorder,
                        borderLeftWidth: !item.isRead ? 4 : 1,
                        borderLeftColor: !item.isRead ? '#171717' : colors.cardBorder,
                      },
                    ]}
                  >
                    {/* Left Icon Badge */}
                    <View
                      style={[
                        styles.iconBadge,
                        { backgroundColor: isDarkMode ? item.color + '25' : item.bgColor },
                      ]}
                    >
                      <IconComp size={20} color={item.color} />
                    </View>

                    {/* Card Content */}
                    <View style={styles.cardContent}>
                      <View style={styles.cardTopRow}>
                        <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                          {item.title}
                        </Text>
                        {!item.isRead && <View style={styles.unreadDot} />}
                      </View>

                      <Text style={[styles.cardMessage, { color: colors.textSecondary }]} numberOfLines={2}>
                        {item.message}
                      </Text>

                      <View style={styles.cardBottomRow}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Clock size={11} color={colors.textMuted} />
                          <Text style={[styles.cardTime, { color: colors.textMuted }]}>{item.time}</Text>
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          {item.targetRoute && (
                            <View style={styles.viewBadge}>
                              <Text style={styles.viewBadgeText}>Tap to open</Text>
                              <ChevronRight size={12} color={colors.primary} />
                            </View>
                          )}

                          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete"
                            onPress={(e) => {
                              e.stopPropagation();
                              deleteNotification(item.id, item.dbId);
                            }}
                            style={styles.deleteBtn}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          >
                            <Trash2 size={14} color={colors.textMuted} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </PressableScale>
                );
          }}
        />
          {refresh.indicator}
        </View>
      )}

      <GlassActionModal
        visible={showClearConfirm}
        anchor={clearAnchor}
        onClose={() => setShowClearConfirm(false)}
        previewTitle="Clear Notifications"
        previewSubtitle="Dismiss all notifications from your inbox?"
        actions={[
          {
            key: 'clear',
            label: 'Clear All',
            destructive: true,
            icon: <Trash2 size={19} color="#e0605a" />,
            onPress: confirmClearAllNotifications,
          },
          {
            key: 'cancel',
            label: 'Cancel',
            dividerBefore: true,
            icon: <X size={19} color={colors.textSecondary} />,
            onPress: () => setShowClearConfirm(false),
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  markReadText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#171717',
  },
  clearHeaderBtn: {
    padding: 4,
  },

  /* Filter Tabs */
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
  },

  /* Content */
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  notificationsList: {
    gap: 12,
  },
  notificationCard: {
    flexDirection: 'row',
    borderRadius: 24,
    padding: 14,
    borderWidth: 1,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardContent: {
    flex: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
    marginRight: 6,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#171717',
  },
  cardMessage: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTime: {
    fontSize: 11,
    fontWeight: '500',
  },
  viewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#f4f4f5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  viewBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#171717',
  },
  deleteBtn: {
    padding: 4,
  },

  /* Empty State */
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 280,
  },
});
