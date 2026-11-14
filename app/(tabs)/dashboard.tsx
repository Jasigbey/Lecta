import React, { useState, useRef, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  PanResponder,
  Dimensions,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { safeStorage } from '../../lib/storage';
import { openInAppFile } from '../../lib/file-viewer';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  DashboardRecentFilesSkeleton,
  DashboardAnnouncementsSkeleton,
} from '../../components/common/Skeleton';
import { NewsDrawer } from '../../components/news/NewsDrawer';
import { NewsSwipeNoticeModal } from '../../components/news/NewsSwipeNoticeModal';
import { IosSquircleIcon, SquircleIconName } from '../../components/common/IosSquircleIcon';
import {
  Bell,
  Calendar as CalendarIcon,
  FileText,
  ChevronRight,
  CheckCircle2,
  Megaphone,
  ShieldCheck,
  AlertCircle,
  Pin,
  Newspaper,
  Paperclip,
  GraduationCap,
  KeyRound,
  Sparkles,
} from 'lucide-react-native';
import { ClassAccessModal } from '../../components/common/ClassAccessModal';

const getDynamicDashboardWeek = () => {
  const now = new Date();
  const currentDayNum = now.getDay();
  const distanceToSun = -currentDayNum;
  
  const sunday = new Date(now);
  sunday.setDate(now.getDate() + distanceToSun);

  const dayCodes = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const days = dayCodes.map((code, index) => {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + index);
    const dateStr = d.getDate().toString().padStart(2, '0');
    const isSelected =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    return {
      day: code,
      date: dateStr,
      isSelected,
      hasStar: isSelected,
    };
  });

  const monthLabel = now.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
  const todayDateStr = now.getDate().toString().padStart(2, '0');

  return { days, monthLabel, todayDateStr };
};



const formatRelativeTime = (dateStr: string): string => {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));
  if (diff < 1) return 'Just now';
  if (diff < 60) return `${diff} min ago`;
  if (diff < 1440) return `${Math.floor(diff / 60)}h ago`;
  const days = Math.floor(diff / 1440);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

const FILE_TYPE_COLORS: Record<string, { color: string; bgColor: string }> = {
  pdf:  { color: '#ef4444', bgColor: '#fef2f2' },
  pptx: { color: '#f59e0b', bgColor: '#fffbeb' },
  ppt:  { color: '#f59e0b', bgColor: '#fffbeb' },
  docx: { color: '#2563eb', bgColor: '#eff6ff' },
  doc:  { color: '#2563eb', bgColor: '#eff6ff' },
  zip:  { color: '#7c3aed', bgColor: '#f3e8ff' },
};

const getFileColors = (url: string) => {
  const ext = url?.split('.').pop()?.toLowerCase() || 'pdf';
  return FILE_TYPE_COLORS[ext] || { color: '#2563eb', bgColor: '#eff6ff' };
};

const getRecentFileSquircleName = (url: string): SquircleIconName => {
  const ext = url?.split('.').pop()?.toLowerCase() || 'pdf';
  if (['pptx', 'ppt'].includes(ext)) return 'slides';
  if (ext === 'zip') return 'archive';
  return 'doc';
};

const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const parseTimeToMinutes = (timeStr: string): number => {
  if (!timeStr) return 0;
  const cleaned = timeStr.trim().toUpperCase();
  const isPM = cleaned.includes('PM');
  const isAM = cleaned.includes('AM');
  const rawTime = cleaned.replace(/AM|PM/g, '').trim();
  const parts = rawTime.split(':');
  if (parts.length < 2) return 0;
  let hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  if (isPM && hours < 12) hours += 12;
  if (isAM && hours === 12) hours = 0;
  return hours * 60 + minutes;
};

interface UpcomingBannerEvent {
  type: 'lecture' | 'exam';
  category: string;
  title: string;
  subtitle: string;
  isTomorrow: boolean;
  targetRoute: string;
}

interface AnnouncementPreviewItem {
  id: string;
  title: string;
  category?: string;
  priority?: string;
  pinned?: boolean;
  time?: string;
  isRead: boolean;
  attachment_url?: string | null;
}

interface RecentFile {
  id: string;
  name: string;
  size: string;
  time: string;
  file_url: string;
  color: string;
  bgColor: string;
}

// ─── Query Functions (defined outside component for stable references) ──────

async function fetchRecentFilesQuery(): Promise<RecentFile[]> {
  const { data, error } = await supabase
    .from('course_materials')
    .select('id, title, file_url, file_size, created_at')
    .order('created_at', { ascending: false })
    .limit(3);

  if (error) throw error;
  return (data || []).map((m: any) => {
    const { color, bgColor } = getFileColors(m.file_url || '');
    return {
      id: m.id,
      name: m.title || 'Untitled',
      size: m.file_size || '',
      time: formatRelativeTime(m.created_at),
      file_url: m.file_url || '',
      color,
      bgColor,
    };
  });
}

async function fetchAnnouncementsQuery(userId?: string): Promise<{ preview: AnnouncementPreviewItem[]; unreadCount: number }> {
  const { data, error } = await supabase
    .from('announcements')
    .select('id, title, category, priority, pinned, created_at, attachment_url')
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(10);

  if (error || !data) return { preview: [], unreadCount: 0 };

  let readMap: Record<string, boolean> = {};
  if (userId && data.length > 0) {
    const ids = data.map((a: any) => a.id).filter(Boolean);
    const { data: reads } = await supabase
      .from('announcement_reads')
      .select('announcement_id')
      .eq('user_id', userId)
      .in('announcement_id', ids);
    reads?.forEach((r: any) => { readMap[r.announcement_id] = true; });
  }

  return {
    unreadCount: data.filter((a: any) => !readMap[a.id]).length,
    preview: data.slice(0, 2).map((a: any) => ({
      id: a.id,
      title: a.title || 'Untitled Notice',
      category: a.category || 'NOTICE',
      priority: a.priority || 'MEDIUM',
      pinned: !!a.pinned,
      time: a.created_at ? formatRelativeTime(a.created_at) : '',
      isRead: !!readMap[a.id],
      attachment_url: a.attachment_url || null,
    })),
  };
}

async function fetchUpcomingEventsQuery(): Promise<{ nextLecture: UpcomingBannerEvent | null; nextExam: UpcomingBannerEvent | null }> {
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const todayCode = DAY_CODES[now.getDay()];
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const tomorrowCode = DAY_CODES[tomorrow.getDay()];
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString();

  // Fetch calendar events and timetable in parallel
  const [{ data: calData }, { data: ttData }] = await Promise.all([
    supabase
      .from('calendar_events')
      .select('*, courses(code, title, accent_color)')
      .gte('due_date', todayStart)
      .order('due_date', { ascending: true }),
    supabase
      .from('timetable_events')
      .select('*, courses(title, instructor, accent_color)')
      .order('start_time', { ascending: true }),
  ]);

  // ── Exam / Academic Deadline ─────────────────────────────────────
  let nextExam: UpcomingBannerEvent | null = null;
  const upcomingExams = (calData || []).filter((e: any) => new Date(e.due_date).getTime() >= now.getTime());
  if (upcomingExams.length > 0) {
    const firstExam = upcomingExams[0];
    const examDate = new Date(firstExam.due_date);
    const isToday = examDate.getDate() === now.getDate() && examDate.getMonth() === now.getMonth();
    const isTom = examDate.getDate() === tomorrow.getDate() && examDate.getMonth() === tomorrow.getMonth();
    const typeLabel = (firstExam.event_type || 'EXAM').toUpperCase();
    let category = `NEXT ${typeLabel}`;
    if (isToday) category = `DUE TODAY • ${typeLabel}`;
    else if (isTom) category = `DUE TOMORROW • ${typeLabel}`;
    else category = `${typeLabel} • ${examDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()}`;
    const timeStr = examDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    nextExam = {
      type: 'exam',
      category,
      title: firstExam.title || firstExam.courses?.title || 'Academic Event',
      subtitle: `${firstExam.courses?.code || 'Course'} • ${timeStr}`,
      isTomorrow: isTom,
      targetRoute: '/calendar',
    };
  }

  // ── Lecture ───────────────────────────────────────────────────────
  const eventsList = ttData || [];
  let nextLecture: UpcomingBannerEvent | null = null;

  const buildLecture = (e: any, category: string, isTomorrow: boolean): UpcomingBannerEvent => {
    let title = e.courses?.title || 'Class';
    let location = e.venue || 'TBA';
    if (e.venue?.includes(' • ')) { [title, location] = e.venue.split(' • '); }
    return { type: 'lecture', category, title, subtitle: `${location} • ${e.start_time}`, isTomorrow, targetRoute: '/timetable' };
  };

  if (currentMinutes < 1200) {
    const remaining = eventsList
      .filter((e: any) => e.day_of_week === todayCode)
      .filter((e: any) => parseTimeToMinutes(e.end_time || e.start_time) > currentMinutes || parseTimeToMinutes(e.start_time) >= currentMinutes)
      .sort((a: any, b: any) => parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time));
    if (remaining.length > 0) nextLecture = buildLecture(remaining[0], 'NEXT LECTURE', false);
  }

  if (!nextLecture) {
    const tomorrowEvents = eventsList
      .filter((e: any) => e.day_of_week === tomorrowCode)
      .sort((a: any, b: any) => parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time));
    if (tomorrowEvents.length > 0) nextLecture = buildLecture(tomorrowEvents[0], 'NEXT LECTURE • TOMORROW', true);
  }

  if (!nextLecture) {
    for (let offset = 2; offset <= 6; offset++) {
      const futureDate = new Date(now);
      futureDate.setDate(now.getDate() + offset);
      const futureCode = DAY_CODES[futureDate.getDay()];
      const future = eventsList
        .filter((e: any) => e.day_of_week === futureCode)
        .sort((a: any, b: any) => parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time));
      if (future.length > 0) {
        const dayLabel = futureDate.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
        nextLecture = buildLecture(future[0], `NEXT LECTURE • ${dayLabel}`, false);
        break;
      }
    }
  }

  if (!nextLecture) {
    nextLecture = { type: 'lecture', category: 'SCHEDULE', title: 'No Upcoming Lectures', subtitle: 'Enjoy your free time!', isTomorrow: false, targetRoute: '/timetable' };
  }

  return { nextLecture, nextExam };
}

// ─── Component ───────────────────────────────────────────────────────────────

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function DashboardScreen() {
  const dashboardWeek = getDynamicDashboardWeek();
  const daysData = dashboardWeek.days;

  const { colors, isDarkMode } = useTheme();
  const monoBg = isDarkMode ? '#ffffff' : '#000000';
  const monoFg = isDarkMode ? '#000000' : '#ffffff';
  const { role, user } = useAuth();
  const queryClient = useQueryClient();

  const hasJoinedClass = !!(user?.user_metadata?.cohort_code || user?.user_metadata?.class_joined);
  const [classModalVisible, setClassModalVisible] = useState(false);

  const [isNewsDrawerOpen, setIsNewsDrawerOpen] = useState(false);
  const isNewsDrawerOpenRef = useRef(false);
  const slideAnim = useRef(new Animated.Value(-SCREEN_WIDTH)).current;
  const [showNewsSwipeNotice, setShowNewsSwipeNotice] = useState(false);

  React.useEffect(() => {
    safeStorage.getItem('has_seen_news_swipe_notice_v5').then((val) => {
      if (val !== 'true') {
        const timer = setTimeout(() => {
          setShowNewsSwipeNotice(true);
        }, 350);
        return () => clearTimeout(timer);
      }
    });
  }, []);

  const handleOpenNews = useCallback(() => {
    isNewsDrawerOpenRef.current = true;
    setIsNewsDrawerOpen(true);
    Animated.spring(slideAnim, {
      toValue: 0,
      damping: 26,
      mass: 0.8,
      stiffness: 240,
      useNativeDriver: true,
    }).start();
  }, [slideAnim]);

  const handleCloseNews = useCallback(() => {
    Animated.spring(slideAnim, {
      toValue: -SCREEN_WIDTH,
      damping: 26,
      mass: 0.8,
      stiffness: 240,
      useNativeDriver: true,
    }).start(() => {
      isNewsDrawerOpenRef.current = false;
      setIsNewsDrawerOpen(false);
    });
  }, [slideAnim]);

  const handleDismissNewsNotice = (openDrawer = false) => {
    setShowNewsSwipeNotice(false);
    safeStorage.setItem('has_seen_news_swipe_notice_v5', 'true');
    if (openDrawer) {
      handleOpenNews();
    }
  };

  // PanResponder to track interactive swipe from left-to-right across the screen in real-time
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
        // If drawer is already open, drawer's internal responder handles dismissal
        if (isNewsDrawerOpenRef.current) return false;
        // Require horizontal rightward swipe that clearly dominates vertical movement (prevents ScrollView stutter)
        return (
          gestureState.dx > 14 &&
          gestureState.dx > Math.abs(gestureState.dy) * 1.35
        );
      },
      onPanResponderGrant: () => {
        // Real-time tracking started
      },
      onPanResponderMove: (_, gestureState) => {
        // 1:1 real-time finger tracking: translates drawer from -SCREEN_WIDTH up to 0
        const nextX = Math.min(0, -SCREEN_WIDTH + gestureState.dx);
        slideAnim.setValue(nextX);
      },
      onPanResponderRelease: (_, gestureState) => {
        // Snap open if pulled past 22% of screen width or flicked with sufficient velocity
        const shouldOpen =
          gestureState.dx > SCREEN_WIDTH * 0.22 || gestureState.vx > 0.35;
        if (shouldOpen) {
          Animated.spring(slideAnim, {
            toValue: 0,
            damping: 26,
            mass: 0.8,
            stiffness: 240,
            velocity: gestureState.vx,
            useNativeDriver: true,
          }).start(() => {
            isNewsDrawerOpenRef.current = true;
            setIsNewsDrawerOpen(true);
          });
        } else {
          Animated.spring(slideAnim, {
            toValue: -SCREEN_WIDTH,
            damping: 26,
            mass: 0.8,
            stiffness: 240,
            velocity: gestureState.vx,
            useNativeDriver: true,
          }).start(() => {
            isNewsDrawerOpenRef.current = false;
            setIsNewsDrawerOpen(false);
          });
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(slideAnim, {
          toValue: -SCREEN_WIDTH,
          damping: 26,
          mass: 0.8,
          stiffness: 240,
          useNativeDriver: true,
        }).start(() => {
          isNewsDrawerOpenRef.current = false;
          setIsNewsDrawerOpen(false);
        });
      },
    })
  ).current;

  // ── TanStack Query hooks (Empty until user signs into a class) ───
  const { data: recentFiles = [], isLoading: loadingFiles } = useQuery({
    queryKey: ['recentFiles', hasJoinedClass],
    queryFn: () => (hasJoinedClass ? fetchRecentFilesQuery() : Promise.resolve([])),
    enabled: hasJoinedClass,
  });

  const { data: announcementsData, isLoading: loadingAnnouncements } = useQuery({
    queryKey: ['announcementsPreview', user?.id, hasJoinedClass],
    queryFn: () => (hasJoinedClass ? fetchAnnouncementsQuery(user?.id) : Promise.resolve({ preview: [], unreadCount: 0 })),
    enabled: hasJoinedClass,
  });
  const announcementsPreview = hasJoinedClass ? (announcementsData?.preview ?? []) : [];
  const unreadAnnouncementsCount = hasJoinedClass ? (announcementsData?.unreadCount ?? 0) : 0;

  const { data: upcomingData } = useQuery({
    queryKey: ['upcomingEvents', hasJoinedClass],
    queryFn: () => (hasJoinedClass ? fetchUpcomingEventsQuery() : Promise.resolve({ nextLecture: null, nextExam: null })),
    staleTime: 1000 * 60,
    enabled: hasJoinedClass,
  });
  const nextLecture = hasJoinedClass ? (upcomingData?.nextLecture ?? null) : null;
  const nextExamEvent = hasJoinedClass ? (upcomingData?.nextExam ?? null) : null;

  // Refetch time-sensitive data on focus only if stale or invalidated
  useFocusEffect(
    useCallback(() => {
      queryClient.refetchQueries({ queryKey: ['upcomingEvents'], stale: true });
    }, [queryClient])
  );

  const handleOpenFile = (file: any) => {
    if (!file?.file_url) return;
    router.push({
      pathname: '/document-reader',
      params: {
        docId: file.id || 'doc',
        url: file.file_url,
        name: file.name,
        courseCode: file.courseCode || 'COURSE',
        courseColor: file.color || '#2563eb',
        courseBgColor: file.bgColor || '#eff6ff',
        size: file.size,
      },
    });
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={['top']}
      {...panResponder.panHandlers}
    >
      <StatusBar barStyle={colors.statusBar} />

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>WELCOME BACK</Text>
                {role === 'rep' && (
                  <View style={styles.repBadgeSm}>
                    <ShieldCheck size={12} color="#ffffff" />
                    <Text style={styles.repBadgeTextSm}>Rep</Text>
                  </View>
                )}
              </View>
              <View style={styles.headerTitleRow}>
                <Text style={[styles.headerTitleBold, { color: colors.text }]}>Today's </Text>
                <Text style={[styles.headerTitleBold, { color: colors.text }]}>Overview</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity
                style={[styles.notificationBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                activeOpacity={0.7}
                onPress={handleOpenNews}
              >
                <Newspaper size={19} color={colors.text} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.notificationBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                activeOpacity={0.7}
                onPress={() => router.push('/notifications')}
              >
                <Bell size={20} color={colors.text} />
                {unreadAnnouncementsCount > 0 && <View style={styles.notificationBadge} />}
              </TouchableOpacity>
            </View>
          </View>

          {/* Date Selector Strip (Inspired by Top Calendar Bar) */}
          <View style={styles.dateStripContainer}>
            <View style={[styles.daysRow, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              {daysData.map((item) => {
                const isSelected = item.isSelected;
                return (
                  <View
                    key={item.date}
                    style={[
                      styles.dayCard,
                      isSelected && [styles.dayCardSelected, { backgroundColor: colors.primary, borderColor: colors.primary }],
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        { color: colors.text },
                        isSelected && [styles.dayTextSelected, { color: '#ffffff' }],
                      ]}
                    >
                      {item.day}
                    </Text>
                    {item.hasStar && !isSelected && (
                      <View style={[styles.starIndicator, { backgroundColor: colors.primary }]} />
                    )}
                    <View
                      style={[
                        styles.dateCircle,
                        isSelected && [
                          styles.dateCircleSelected,
                          { backgroundColor: 'rgba(255,255,255,0.25)' },
                        ],
                      ]}
                    >
                      <Text
                        style={[
                          styles.dateText,
                          { color: colors.text },
                          isSelected && [styles.dateTextSelected, { color: '#ffffff' }],
                        ]}
                      >
                        {item.date}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Month Badge Button */}
            <TouchableOpacity style={[styles.monthBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} activeOpacity={0.8}>
              <CalendarIcon size={20} color={colors.primary} />
              <Text style={[styles.monthText, { color: colors.text }]}>{dashboardWeek.monthLabel}</Text>
            </TouchableOpacity>
          </View>

          {/* ── EMPTY CLASSROOM PROMPT: If user has not joined a class yet ── */}
          {!hasJoinedClass && (
            <View
              style={[
                styles.emptyClassCard,
                {
                  backgroundColor: colors.card,
                  borderColor: isDarkMode ? '#2563eb60' : '#bfdbfe',
                },
              ]}
            >
              <View
                style={[
                  styles.emptyClassIconWrap,
                  {
                    backgroundColor: isDarkMode ? '#1e3a8a35' : '#eff6ff',
                    borderColor: isDarkMode ? '#3b82f660' : '#bfdbfe',
                  },
                ]}
              >
                <GraduationCap size={32} color={colors.primary} />
              </View>

              <Text style={[styles.emptyClassTitle, { color: colors.text }]}>
                No Classroom Joined
              </Text>
              <Text style={[styles.emptyClassSub, { color: colors.textSecondary }]}>
                Your app is currently empty. Enter the access code provided by your Course Rep or Department Administrator to access your timetable, courses, announcements, and study files.
              </Text>

              <TouchableOpacity
                style={[styles.emptyClassBtn, { backgroundColor: colors.primary }]}
                activeOpacity={0.85}
                onPress={() => setClassModalVisible(true)}
              >
                <KeyRound size={16} color="#ffffff" style={{ marginRight: 8 }} />
                <Text style={styles.emptyClassBtnText}>Enter Class Access Code</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{ marginTop: 14, padding: 6 }}
                onPress={async () => {
                  await supabase.auth.signOut();
                  router.replace('/login');
                }}
              >
                <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>
                  Need to switch account? Log Out
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── COURSE REP CONTROL CENTER ── */}
          {role === 'rep' && (
            <View style={[styles.repControlCenter, { backgroundColor: colors.primary, shadowColor: colors.primary }]}>
              {/* Abstract decorative shapes */}
              <View style={[styles.repBgShape, { top: -20, right: -20, backgroundColor: '#ffffff', opacity: 0.12 }]} />
              <View style={[styles.repBgShape, { bottom: -30, left: -10, backgroundColor: '#ffffff', opacity: 0.08 }]} />
              
              <View style={styles.repControlHeader}>
                <View style={styles.repControlTitleRow}>
                  <ShieldCheck size={20} color={'#ffffff'} />
                  <Text style={[styles.repControlTitle, { color: '#ffffff' }]}>COURSE REP PORTAL</Text>
                </View>
                <Text style={[styles.repControlSubtitle, { color: '#ffffff', opacity: 0.85 }]}>Manage classes & announcements</Text>
              </View>
              
              <View style={styles.repActionRow}>
                <TouchableOpacity
                  style={styles.repActionBtn}
                  onPress={() => router.push('/create-announcement')}
                  activeOpacity={0.8}
                >
                  <View style={[styles.repActionIconBg, { backgroundColor: '#ffffff' }]}>
                    <Megaphone size={20} color={colors.primary} />
                  </View>
                  <Text style={[styles.repActionText, { color: '#ffffff' }]}>Announce</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.repActionBtn}
                  onPress={() => router.push('/upload-material')}
                  activeOpacity={0.8}
                >
                  <View style={[styles.repActionIconBg, { backgroundColor: '#ffffff' }]}>
                    <FileText size={20} color={colors.primary} />
                  </View>
                  <Text style={[styles.repActionText, { color: '#ffffff' }]}>Upload</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.repActionBtn}
                  onPress={() => router.push('/edit-timetable')}
                  activeOpacity={0.8}
                >
                  <View style={[styles.repActionIconBg, { backgroundColor: '#ffffff' }]}>
                    <CalendarIcon size={20} color={colors.primary} />
                  </View>
                  <Text style={[styles.repActionText, { color: '#ffffff' }]}>Schedule</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Announcements Card */}
          <View
            style={[
              styles.announcementCard,
              {
                backgroundColor: colors.primary,
                shadowColor: colors.primary,
              },
            ]}
          >
            {/* Header row */}
            <TouchableOpacity
              style={styles.announcementCardHeader}
              activeOpacity={0.8}
              onPress={() => router.push('/announcements')}
            >
              <View style={styles.announcementIconBg}>
                <Megaphone size={18} color={colors.primary} />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.announcementCardLabel}>
                  NOTICE BOARD
                </Text>
                <Text style={styles.announcementCardTitle}>
                  Announcements
                </Text>
              </View>

              {unreadAnnouncementsCount > 0 ? (
                <View style={styles.announcementBadgePill}>
                  <View style={styles.unreadPulseDot} />
                  <Text style={styles.announcementBadgeText}>
                    {unreadAnnouncementsCount} NEW
                  </Text>
                </View>
              ) : (
                <View style={styles.announcementCaughtUpPill}>
                  <CheckCircle2 size={11} color="#ffffff" />
                  <Text style={styles.caughtUpText}>All Caught Up</Text>
                </View>
              )}
            </TouchableOpacity>

            {/* Preview items or skeleton or empty state */}
            {loadingAnnouncements ? (
              <DashboardAnnouncementsSkeleton count={2} />
            ) : announcementsPreview.length === 0 ? (
              <View style={styles.announcementEmptyBox}>
                <CheckCircle2 size={24} color="#ffffff" style={{ marginBottom: 6 }} />
                <Text style={styles.emptyNoticeTitle}>
                  No active notices
                </Text>
                <Text style={styles.emptyNoticeSubtitle}>
                  Your course rep will post important announcements here.
                </Text>
              </View>
            ) : (
              <View style={styles.announcementPreviewList}>
                {announcementsPreview.map((item, idx) => {
                  const isPinned = item.pinned;
                  const isUrgent = item.priority === 'HIGH';

                  return (
                    <TouchableOpacity
                      key={item.id ? `${item.id}-${idx}` : `announcement-${idx}`}
                      style={styles.announcementItemCard}
                      activeOpacity={0.78}
                      onPress={() => router.push('/announcements')}
                    >
                      <View style={styles.itemCardMetaRow}>
                        {/* Tag Pill */}
                        <View style={styles.itemTagRow}>
                          {isPinned ? (
                            <View style={styles.itemTagPillPinned}>
                              <Pin size={10} color="#fbbf24" />
                              <Text style={styles.itemTagTextPinned}>
                                PINNED
                              </Text>
                            </View>
                          ) : isUrgent ? (
                            <View style={styles.itemTagPillUrgent}>
                              <AlertCircle size={10} color="#ffffff" />
                              <Text style={styles.itemTagTextUrgent}>
                                URGENT
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.itemTagPillNormal}>
                              <Text style={styles.itemTagTextNormal}>
                                {item.category || 'NOTICE'}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Right: Unread Dot + Attachment + Time */}
                        <View style={styles.itemRightMeta}>
                          {item.attachment_url && (
                            <Paperclip size={11} color="#ffffff" style={{ opacity: 0.85, marginRight: 4 }} />
                          )}
                          {!item.isRead && (
                            <View style={styles.itemUnreadDot} />
                          )}
                          <Text style={styles.itemTimeText}>
                            {item.time}
                          </Text>
                        </View>
                      </View>

                      {/* Title */}
                      <Text
                        style={[
                          styles.itemTitleText,
                          {
                            fontWeight: item.isRead ? '500' : '700',
                            opacity: item.isRead ? 0.85 : 1,
                          },
                        ]}
                        numberOfLines={2}
                      >
                        {item.title}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Bottom Footer Row (Live Feed removed as requested) */}
            <View style={styles.announcementFooter}>
              <Text style={styles.announcementNoticeSubtext}>
                Official Class Notices
              </Text>

              <TouchableOpacity
                style={styles.announcementSeeAllBtn}
                activeOpacity={0.8}
                onPress={() => router.push('/announcements')}
              >
                <Text
                  style={[
                    styles.announcementSeeAllText,
                    { color: colors.primary },
                  ]}
                >
                  View All
                </Text>
                <ChevronRight
                  size={13}
                  color={colors.primary}
                  strokeWidth={2.5}
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Quick Action Pills (Dual Card Row) */}
          <View style={styles.quickPillsRow}>
            <TouchableOpacity
              style={[styles.quickPillCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
              activeOpacity={0.85}
              onPress={() => router.push('/documents')}
            >
              <IosSquircleIcon
                name="folder"
                size={38}
                color={monoBg}
                iconColor={monoFg}
              />
              <View style={styles.quickPillTextWrap}>
                <Text style={[styles.quickPillCategory, { color: colors.textMuted }]}>DOCUMENTS</Text>
                <Text style={[styles.quickPillTitle, { color: colors.text }]}>Course Materials</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.quickPillCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
              activeOpacity={0.85}
              onPress={() => router.push('/ai-helper')}
            >
              <IosSquircleIcon
                name="sparkles"
                size={38}
                color={monoBg}
                iconColor={monoFg}
              />
              <View style={styles.quickPillTextWrap}>
                <Text style={[styles.quickPillCategory, { color: colors.textMuted }]}>AI TUTOR</Text>
                <Text style={[styles.quickPillTitle, { color: colors.text }]}>Ask Assistant</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Expanded Upcoming Schedule Container */}
          {(nextLecture || nextExamEvent) && (
            <View style={[styles.expandedEventsContainer, { backgroundColor: colors.primary, shadowColor: colors.primary }]}>
              {/* Next Lecture Row */}
              {nextLecture && (
                <TouchableOpacity
                  style={styles.eventRowItem}
                  activeOpacity={0.85}
                  onPress={() => router.push('/timetable')}
                >
                  <IosSquircleIcon
                    name="timetable"
                    size={40}
                    color="rgba(255,255,255,0.22)"
                    iconColor="#ffffff"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.eventRowCategoryLecture, { color: '#ffffff', opacity: 0.85 }]}>{nextLecture.category}</Text>
                    <Text style={[styles.eventRowTitle, { color: '#ffffff' }]} numberOfLines={1}>{nextLecture.title}</Text>
                    <Text style={[styles.eventRowSubtitleLecture, { color: '#ffffff', opacity: 0.9 }]} numberOfLines={1}>{nextLecture.subtitle}</Text>
                  </View>
                  <View style={[styles.eventChevronBg, { backgroundColor: 'rgba(255,255,255,0.15)' }]}>
                    <ChevronRight size={18} color={'#ffffff'} />
                  </View>
                </TouchableOpacity>
              )}

              {/* Divider if both exist */}
              {nextLecture && nextExamEvent && (
                <View style={[styles.eventRowDivider, { backgroundColor: 'rgba(255,255,255,0.2)' }]} />
              )}

              {/* Next Exam Row */}
              {nextExamEvent && (
                <TouchableOpacity
                  style={styles.eventRowItem}
                  activeOpacity={0.85}
                  onPress={() => router.push('/calendar')}
                >
                  <IosSquircleIcon
                    name="alert"
                    size={40}
                    color="rgba(255,255,255,0.22)"
                    iconColor="#ffffff"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.eventRowCategoryExam, { color: '#ffffff', opacity: 0.85 }]}>{nextExamEvent.category}</Text>
                    <Text style={[styles.eventRowTitle, { color: '#ffffff' }]} numberOfLines={1}>{nextExamEvent.title}</Text>
                    <Text style={[styles.eventRowSubtitleExam, { color: '#ffffff', opacity: 0.9 }]} numberOfLines={1}>{nextExamEvent.subtitle}</Text>
                  </View>
                  <View style={[styles.eventChevronBg, { backgroundColor: 'rgba(255,255,255,0.15)' }]}>
                    <ChevronRight size={18} color={'#ffffff'} />
                  </View>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Recent Files Section */}
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent Files</Text>
            <TouchableOpacity onPress={() => router.push('/documents')}>
              <Text style={styles.seeAllText}>See All</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.filesList}>
            {loadingFiles ? (
              <DashboardRecentFilesSkeleton count={3} />
            ) : recentFiles.length === 0 ? (
              <View style={[styles.fileCard, { backgroundColor: colors.card, borderColor: colors.cardBorder, justifyContent: 'center', paddingVertical: 24 }]}>
                <Text style={{ color: colors.textMuted, textAlign: 'center', fontSize: 13 }}>No files uploaded yet.</Text>
              </View>
            ) : (
              recentFiles.map((file, idx) => (
                <TouchableOpacity
                  key={file.id ? `${file.id}-${idx}` : `file-${idx}`}
                  style={[styles.fileCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                  activeOpacity={0.75}
                  onPress={() => handleOpenFile(file)}
                >
                  <IosSquircleIcon
                    name={getRecentFileSquircleName(file.file_url)}
                    color={monoBg}
                    iconColor={monoFg}
                    size={42}
                  />

                  <View style={styles.fileInfo}>
                    <Text style={[styles.fileName, { color: colors.text }]} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text style={[styles.fileDetails, { color: colors.textSecondary }]}>
                      {file.size ? `${file.size} • ` : ''}{file.time}
                    </Text>
                  </View>

                  <TouchableOpacity style={styles.fileActionBtn} onPress={() => handleOpenFile(file)}>
                    <IosSquircleIcon
                      name="download"
                      color={monoBg}
                      iconColor={monoFg}
                      size={30}
                    />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>
      </ScrollView>

      {/* Swipeable News Drawer (Accessible by swiping from left to right of the screen) */}
      <NewsDrawer
        visible={isNewsDrawerOpen}
        slideAnim={slideAnim}
        onClose={handleCloseNews}
        onOpen={handleOpenNews}
      />

      {/* Sleek Floating Left-Edge Handle: Tap or swipe to explore news */}
      <TouchableOpacity
        style={[
          styles.floatingEdgeTab,
          {
            backgroundColor: isDarkMode ? '#121212' : '#ffffff',
            borderColor: colors.cardBorder,
            shadowColor: colors.primary,
          },
        ]}
        activeOpacity={0.82}
        onPress={() => setShowNewsSwipeNotice(true)}
      >
        <Newspaper size={13} color={colors.primary} />
        <Text style={[styles.floatingEdgeTabText, { color: colors.text }]}>News</Text>
        <ChevronRight size={12} color={colors.primary} style={{ marginLeft: -2 }} />
      </TouchableOpacity>

      {/* Floating Campus News Swipe Guidance Notice with Background Blur */}
      <NewsSwipeNoticeModal
        visible={showNewsSwipeNotice}
        onDismiss={() => handleDismissNewsNotice(false)}
        onSwipeToOpen={() => handleDismissNewsNotice(true)}
      />

      {/* Class Access Code Modal for Instant Enrollment */}
      <ClassAccessModal
        visible={classModalVisible}
        onClose={() => setClassModalVisible(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['recentFiles'] });
          queryClient.invalidateQueries({ queryKey: ['announcementsPreview'] });
          queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
        }}
        userId={user?.id}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  floatingEdgeTab: {
    position: 'absolute',
    left: 0,
    top: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 12,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius:20,
    borderWidth: 1.5,
    borderLeftWidth: 0,
    shadowOffset: { width: 2, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 99,
  },
  floatingEdgeTabText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 110,
  },

  /* Header */
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748b',
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitleBold: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0f172a',
  },
  headerTitleLight: {
    fontSize: 28,
    fontWeight: '300',
    color: '#334155',
  },
  notificationBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#64748b',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  notificationBadge: {
    position: 'absolute',
    top: 10,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2563eb',
  },

  /* Date Selector Strip */
  dateStripContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  daysRow: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'space-between',
  },
  dayCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 14,
  },
  dayCardSelected: {
    backgroundColor: '#2563eb',
  },
  dayText: {
    fontSize: 10,
    fontWeight: '700',
    color: 'black',
    marginBottom: 4,
  },
  dayTextSelected: {
    color: 'white',
  },
  starIndicator: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3b82f6',
    position: 'absolute',
    top: 6,
    right: 6,
  },
  dateCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCircleSelected: {
    backgroundColor: '#2563eb',
  },
  dateText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1e293b',
  },
  dateTextSelected: {
    color: '#ffffff',
  },
  monthBtn: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 4,
  },
  monthText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563eb',
    letterSpacing: 0.5,
  },

  /* Quick Action Pills */
  quickPillsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  quickPillCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 12,
    shadowColor: '#64748b',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  quickPillIconBg: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPillTextWrap: {
    flex: 1,
  },
  quickPillCategory: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94a3b8',
    letterSpacing: 0.5,
  },
  quickPillTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
    marginTop: 2,
  },

  /* Highlight Event Banner */
  eventBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#2563eb',
    borderRadius: 24,
    padding: 18,
    marginBottom: 20,
    shadowColor: '#2563eb',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  /* Expanded Upcoming Schedule Container */
  expandedEventsContainer: {
    backgroundColor: '#2563eb',
    borderRadius: 24,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#2563eb',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 4,
  },
  eventRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    gap: 14,
  },
  eventRowIconBg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventRowIconBgExam: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventRowCategoryLecture: {
    fontSize: 10,
    fontWeight: '800',
    color: '#93c5fd',
    letterSpacing: 1,
  },
  eventRowCategoryExam: {
    fontSize: 10,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 1,
  },
  eventRowTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 1,
  },
  eventRowSubtitleLecture: {
    fontSize: 12,
    color: '#bfdbfe',
    marginTop: 1,
  },
  eventRowSubtitleExam: {
    fontSize: 12,
    color: '#ffffff',
    marginTop: 1,
  },
  eventRowDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginVertical: 12,
  },
  eventChevronBg: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Recent Files Section */
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
  },
  seeAllText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2563eb',
  },
  filesList: {
    gap: 10,
  },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 14,
    shadowColor: '#64748b',
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  fileIconBg: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileInfo: {
    flex: 1,
  },
  fileName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 4,
  },
  fileDetails: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '500',
  },
  fileActionBtn: {
    padding: 8,
  },

  /* Announcements Preview Card */
  announcementCard: {
    marginHorizontal: 0,
    marginBottom: 20,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 4,
  },
  announcementCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  announcementIconBg: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  
  // Rep specific styles
  repBadgeSm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563eb',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  repBadgeTextSm: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  repControlCenter: {
    marginHorizontal: 0,
    marginBottom: 24,
    padding: 20,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#2563eb',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  repBgShape: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    filter: 'blur(20px)',
  },
  repControlHeader: {
    marginBottom: 20,
  },
  repControlTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  repControlTitle: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: '#e0e7ff',
  },
  repControlSubtitle: {
    fontSize: 12,
    color: '#818cf8',
    marginTop: 4,
    fontWeight: '500',
  },
  repActionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  repActionBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  repActionIconBg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  repActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  announcementCardLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
    color: 'rgba(255, 255, 255, 0.82)',
  },
  announcementCardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 1,
  },
  announcementBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  unreadPulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ffffff',
  },
  announcementBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.4,
  },
  announcementCaughtUpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  caughtUpText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  announcementPreviewList: {
    gap: 8,
    marginBottom: 10,
  },
  announcementItemCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  itemCardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  itemTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemTagPillPinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(245, 158, 11, 0.35)',
    borderColor: 'rgba(251, 191, 36, 0.7)',
  },
  itemTagTextPinned: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: '#fbbf24',
  },
  itemTagPillUrgent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(239, 68, 68, 0.35)',
    borderColor: 'rgba(254, 202, 202, 0.7)',
  },
  itemTagTextUrgent: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: '#ffffff',
  },
  itemTagPillNormal: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  itemTagTextNormal: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: '#ffffff',
  },
  itemRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemUnreadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ffffff',
    marginRight: 6,
  },
  itemTimeText: {
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.8)',
  },
  itemTitleText: {
    fontSize: 13.5,
    lineHeight: 19,
    color: '#ffffff',
  },
  announcementEmptyBox: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyNoticeTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 2,
    color: '#ffffff',
  },
  emptyNoticeSubtitle: {
    fontSize: 11.5,
    textAlign: 'center',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  announcementFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
    paddingTop: 10,
    marginTop: 2,
  },
  announcementNoticeSubtext: {
    fontSize: 11.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.8)',
  },
  announcementSeeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  announcementSeeAllText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  emptyClassCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 22,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  emptyClassIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyClassTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyClassSub: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    paddingHorizontal: 8,
  },
  emptyClassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 16,
  },
  emptyClassBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
});

