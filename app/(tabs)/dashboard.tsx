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
  PanResponder,
  Dimensions,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { safeStorage } from '../../lib/storage';
import { openInAppFile } from '../../lib/file-viewer';
import { useTheme, softCardStyle } from '../../context/ThemeContext';
import { useTour } from '../../context/TourContext';
import { getNextFirstRunRoute } from '../../lib/first-run';
import { EMPTY_STATS, fetchMyStudyStats } from '../../lib/study';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  DashboardRecentFilesSkeleton,
  DashboardAnnouncementsSkeleton,
} from '../../components/common/Skeleton';
import { NewsDrawer } from '../../components/news/NewsDrawer';
import { NewsSwipeNoticeModal } from '../../components/news/NewsSwipeNoticeModal';
import { IosSquircleIcon, SquircleIconName } from '../../components/common/IosSquircleIcon';
import { Emoji3D, Emoji3DName } from '../../components/common/Emoji3D';
import {
  Bell,
  ChevronRight,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  Pin,
  Paperclip,
  GraduationCap,
  KeyRound,
  Sparkles,
} from 'lucide-react-native';
import { ClassAccessModal } from '../../components/common/ClassAccessModal';
import { DefaultPersonAvatar } from '../../components/common/DefaultPersonAvatar';
import { OnboardingTips } from '../../components/common/OnboardingTips';
import { HeaderButton } from '../../components/common/HeaderButton';
import { styles } from '../../styles/dashboard.styles';
import { PressableScale } from '../../components/common/PressableScale';
import Reanimated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { UpNextCountdownRing, UpNextRingState } from '../../components/dashboard/UpNextCountdownRing';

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
  pdf:  { color: '#0a0a0a', bgColor: '#e5e5e5' },
  pptx: { color: '#404040', bgColor: '#f4f4f5' },
  ppt:  { color: '#404040', bgColor: '#f4f4f5' },
  docx: { color: '#171717', bgColor: '#f4f4f5' },
  doc:  { color: '#171717', bgColor: '#f4f4f5' },
  zip:  { color: '#262626', bgColor: '#f4f4f5' },
};

const getFileColors = (url: string) => {
  const ext = url?.split('.').pop()?.toLowerCase() || 'pdf';
  return FILE_TYPE_COLORS[ext] || { color: '#171717', bgColor: '#f4f4f5' };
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
  /** Lecture timing, used by the "Up next" countdown ring */
  startMinutes?: number;
  endMinutes?: number;
  /** 0 = today, 1 = tomorrow, ... */
  dayOffset?: number;
  dayLabel?: string;
}

interface AnnouncementPreviewItem {
  id: string;
  title: string;
  body?: string;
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
    .select('id, title, body, category, priority, pinned, created_at, attachment_url')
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
      body: typeof a.body === 'string' ? a.body.replace(/\s+/g, ' ').trim() : '',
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

  const buildLecture = (e: any, category: string, dayOffset: number, dayLabel: string): UpcomingBannerEvent => {
    let title = e.courses?.title || 'Class';
    let location = e.venue || 'TBA';
    if (e.venue?.includes(' • ')) { [title, location] = e.venue.split(' • '); }
    const timeRange = e.end_time ? `${e.start_time} – ${e.end_time}` : e.start_time;
    const startMinutes = parseTimeToMinutes(e.start_time);
    const endMinutes = e.end_time ? parseTimeToMinutes(e.end_time) : startMinutes + 60;
    return {
      type: 'lecture',
      category,
      title,
      subtitle: `${location} • ${timeRange}`,
      isTomorrow: dayOffset === 1,
      targetRoute: '/timetable',
      startMinutes,
      endMinutes,
      dayOffset,
      dayLabel,
    };
  };

  if (currentMinutes < 1200) {
    const remaining = eventsList
      .filter((e: any) => e.day_of_week === todayCode)
      .filter((e: any) => parseTimeToMinutes(e.end_time || e.start_time) > currentMinutes || parseTimeToMinutes(e.start_time) >= currentMinutes)
      .sort((a: any, b: any) => parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time));
    if (remaining.length > 0) nextLecture = buildLecture(remaining[0], 'UP NEXT', 0, 'TODAY');
  }

  if (!nextLecture) {
    const tomorrowEvents = eventsList
      .filter((e: any) => e.day_of_week === tomorrowCode)
      .sort((a: any, b: any) => parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time));
    if (tomorrowEvents.length > 0) nextLecture = buildLecture(tomorrowEvents[0], 'UP NEXT • TOMORROW', 1, 'TMRW');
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
        nextLecture = buildLecture(future[0], `UP NEXT • ${dayLabel}`, offset, dayLabel);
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

// Staggered entrance for the home sections (plays once when the screen first mounts).
const enter = (index: number) =>
  FadeInDown.delay(index * 70).duration(340).reduceMotion(ReduceMotion.System);

export default function DashboardScreen() {
  const dashboardWeek = getDynamicDashboardWeek();
  const daysData = dashboardWeek.days;

  const { colors, isDarkMode } = useTheme();
  const { role, user, logout } = useAuth();
  const { tourTarget } = useTour();
  const scrollRef = useRef<any>(null);
  const scrollOffset = useRef(0);
  const scrollHost = React.useMemo(() => ({ ref: scrollRef, offset: scrollOffset }), []);

  // First-run flow: Terms & privacy → notification permission (each shown once).
  React.useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    const t = setTimeout(() => {
      getNextFirstRunRoute().then((route) => {
        if (alive && route) router.push(route);
      });
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [user?.id]);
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

  // ── User Profile Avatar for Header Button ───────────────────────
  const { data: userProfile } = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      return data;
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 3,
  });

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
  const { data: studyStats = EMPTY_STATS } = useQuery({
    queryKey: ['studyStats'],
    queryFn: fetchMyStudyStats,
    staleTime: 1000 * 60,
    retry: false,
  });
  const nextLecture = hasJoinedClass ? (upcomingData?.nextLecture ?? null) : null;
  const nextExamEvent = hasJoinedClass ? (upcomingData?.nextExam ?? null) : null;

  // ── Live clock for the "Up next" countdown ring ─────────────────
  const [nowTick, setNowTick] = useState(() => new Date());
  const hasTimedLecture = nextLecture?.startMinutes !== undefined;
  React.useEffect(() => {
    if (!hasTimedLecture) return;
    const id = setInterval(() => setNowTick(new Date()), 30 * 1000);
    return () => clearInterval(id);
  }, [hasTimedLecture]);

  const upNextRing = React.useMemo((): UpNextRingState | null => {
    if (!nextLecture || nextLecture.startMinutes === undefined) return null;
    const { startMinutes, endMinutes = startMinutes + 60, dayOffset = 0, dayLabel = '' } = nextLecture;
    if (dayOffset > 0) return { kind: 'later', dayLabel };
    const nowMinutes = nowTick.getHours() * 60 + nowTick.getMinutes();
    if (nowMinutes < startMinutes) return { kind: 'upcoming', minutesUntil: startMinutes - nowMinutes };
    if (nowMinutes < endMinutes) {
      const duration = Math.max(1, endMinutes - startMinutes);
      return { kind: 'live', minutesLeft: endMinutes - nowMinutes, progress: (nowMinutes - startMinutes) / duration };
    }
    return null; // class has ended — data is refetched below
  }, [nextLecture, nowTick]);

  // When today's shown lecture finishes, pull the next one
  const lectureEnded =
    !!nextLecture &&
    nextLecture.startMinutes !== undefined &&
    (nextLecture.dayOffset ?? 0) === 0 &&
    upNextRing === null;
  React.useEffect(() => {
    if (lectureEnded) queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
  }, [lectureEnded, queryClient]);

  const lectureCategory = upNextRing?.kind === 'live' ? 'HAPPENING NOW' : nextLecture?.category;

  // Calm palette: soft off-white canvas, borderless white cards that float on a
  // diffused shadow, and a single pastel hero. No hard black blocks.
  const hour = nowTick.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const todayIndex = daysData.findIndex((d) => d.isSelected);
  const softCard = softCardStyle(colors, isDarkMode);
  // File icons stay black-and-white (inverted in dark mode).
  const monoBg = isDarkMode ? '#ffffff' : '#000000';
  const monoFg = isDarkMode ? '#000000' : '#ffffff';
  const heroAccent = colors.lavenderText;
  const heroSoft = isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.6)';
  const annSoft = isDarkMode ? 'rgba(255,255,255,0.04)' : '#f6f6f8';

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
        courseColor: file.color || '#171717',
        courseBgColor: file.bgColor || '#f4f4f5',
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

      <OnboardingTips />
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => {
          scrollOffset.current = e.nativeEvent.contentOffset.y;
        }}
      >
        <View style={styles.content}>
          <Reanimated.View entering={enter(0)}>
          {/* Header: soft pill · centered greeting · soft pill */}
          <View style={styles.header}>
            <View ref={tourTarget('dash.practice', scrollHost)} collapsable={false}>
              <HeaderButton
                accessibilityLabel={
                  studyStats.streak > 0
                    ? `Daily practice, ${studyStats.streak}-day streak`
                    : 'Daily practice'
                }
                style={[styles.headerPill, styles.headerPillWide, { gap: 6, paddingRight: 14 }, softCard]}
                onPress={() => router.push('/study')}
              >
                <Emoji3D name="fire" size={20} />
                <Text
                  style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}
                  numberOfLines={1}
                >
                  {studyStats.streak > 0
                    ? `${studyStats.streak} ${studyStats.streak === 1 ? 'day' : 'days'}`
                    : 'Practice'}
                </Text>
              </HeaderButton>
            </View>

            <View style={styles.headerCenter}>
              <Text
                style={[styles.greetingText, { color: colors.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {greeting}
              </Text>
              {role === 'rep' && (
                <View style={[styles.repBadgeSm, { backgroundColor: colors.lavender }]}>
                  <ShieldCheck size={11} color={colors.lavenderText} />
                  <Text style={[styles.repBadgeTextSm, { color: colors.lavenderText }]}>Course Rep</Text>
                </View>
              )}
            </View>

            <View style={[styles.headerPill, styles.headerPillWide, softCard]}>
              <TouchableOpacity accessibilityRole="button"
                style={styles.headerPillIcon}
                activeOpacity={0.6}
                onPress={() => router.push('/notifications')}
                accessibilityLabel="Notifications"
              >
                <Bell size={19} color={colors.text} strokeWidth={2} />
                {unreadAnnouncementsCount > 0 && (
                  <View style={[styles.notificationBadge, { backgroundColor: colors.lavenderText, borderColor: colors.card }]} />
                )}
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button"
                style={styles.headerAvatar}
                activeOpacity={0.75}
                onPress={() => router.push('/profile')}
                accessibilityLabel="Profile"
              >
                {userProfile?.avatar_url ? (
                  <Image
                    source={{ uri: userProfile.avatar_url }}
                    style={{ width: 34, height: 34, borderRadius: 17 }}
                  />
                ) : (
                  <DefaultPersonAvatar size={34} isDarkMode={isDarkMode} />
                )}
              </TouchableOpacity>
            </View>
          </View>

          </Reanimated.View>
          <Reanimated.View entering={enter(1)}>
          {/* Week strip: airy, no container, today lifted in a soft pill */}
          <TouchableOpacity
            ref={tourTarget('dash.week', scrollHost)}
            accessibilityRole="button"
            accessibilityLabel="Open calendar"
            activeOpacity={0.85}
            onPress={() => router.push('/calendar')}
            style={styles.weekRow}
          >
            {daysData.map((item, i) => {
              const isToday = item.isSelected;
              const isPast = i < todayIndex;
              const dim = !isToday && !isPast;
              return (
                <View
                  key={item.date}
                  style={[styles.weekDay, isToday && [styles.weekDayToday, softCard]]}
                >
                  <Text
                    style={[
                      styles.weekDayLabel,
                      { color: dim ? colors.textMuted : colors.textSecondary },
                      isToday && { color: colors.text, fontWeight: '700' },
                    ]}
                  >
                    {item.day.charAt(0) + item.day.slice(1, 2).toLowerCase()}
                  </Text>
                  {isToday ? (
                    <View style={[styles.weekTodayDot, { backgroundColor: colors.text }]}>
                      <Text style={[styles.weekTodayDotText, { color: colors.card }]}>
                        {Number(item.date)}
                      </Text>
                    </View>
                  ) : (
                    <Text
                      style={[
                        styles.weekDayDate,
                        { color: dim ? colors.textMuted : colors.textSecondary },
                      ]}
                    >
                      {Number(item.date)}
                    </Text>
                  )}
                </View>
              );
            })}
          </TouchableOpacity>

          </Reanimated.View>
          {/* ── EMPTY CLASSROOM PROMPT: If user has not joined a class yet ── */}
          {!hasJoinedClass && (
            <View style={[styles.emptyClassCard, { backgroundColor: colors.lavender }]}>
              <View style={[styles.emptyClassIconWrap, { backgroundColor: heroSoft }]}>
                <GraduationCap size={26} color={colors.lavenderText} />
              </View>

              <Text style={[styles.emptyClassTitle, { color: colors.text }]}>
                Get started with Lecta
              </Text>
              <Text style={[styles.emptyClassSub, { color: colors.lavenderText }]}>
                Enter the class code from your Course Rep to unlock your timetable, notices and study files.
              </Text>

              <TouchableOpacity accessibilityRole="button"
                style={[styles.emptyClassBtn, { backgroundColor: colors.primary }]}
                activeOpacity={0.85}
                onPress={() => setClassModalVisible(true)}
              >
                <KeyRound size={15} color={colors.onPrimary} style={{ marginRight: 8 }} />
                <Text style={[styles.emptyClassBtnText, { color: colors.onPrimary }]}>Enter class code</Text>
              </TouchableOpacity>

              <TouchableOpacity accessibilityRole="button"
                style={{ marginTop: 14, padding: 6 }}
                onPress={async () => {
                  await logout();
                  queryClient.clear();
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
            <View style={[styles.repControlCenter, softCard]}>
              <View style={styles.repControlHeader}>
                <View style={[styles.repHeaderIcon, { backgroundColor: colors.mint }]}>
                  <Emoji3D name="gradcap" size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.repControlTitle, { color: colors.text }]}>Course Rep tools</Text>
                  <Text style={[styles.repControlSubtitle, { color: colors.textMuted }]}>
                    Post to your class and keep things up to date
                  </Text>
                </View>
              </View>

              <View style={styles.repActionRow}>
                {([
                  { label: 'Announce', emoji: 'logo', route: '/create-announcement', bg: colors.peach },
                  { label: 'Upload', emoji: 'folderBlue', route: '/upload-material', bg: colors.lavender },
                  { label: 'Schedule', emoji: 'calendar', route: '/edit-timetable', bg: colors.mint },
                ] as { label: string; emoji: Emoji3DName | 'logo'; route: string; bg: string }[]).map((a) => {
                  return (
                    <PressableScale
                      key={a.label}
                      accessibilityRole="button"
                      style={[styles.repActionBtn, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : '#f6f6f8' }]}
                      onPress={() => router.push(a.route as any)}
                      activeOpacity={0.85}
                    >
                      <View style={[styles.repActionIconBg, { backgroundColor: a.bg, overflow: 'hidden' }]}>
                        {a.emoji === 'logo' ? (
                          <Image
                            source={require('../../assets/icon.png')}
                            style={{ width: 46, height: 46 }}
                            resizeMode="cover"
                            accessibilityIgnoresInvertColors
                          />
                        ) : (
                          <Emoji3D name={a.emoji} size={22} />
                        )}
                      </View>
                      <Text style={[styles.repActionText, { color: colors.text }]}>{a.label}</Text>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          )}

          <Reanimated.View entering={enter(2)}>
          {/* Expanded Upcoming Schedule Container */}
          {(nextLecture || nextExamEvent) && (
            <View ref={tourTarget('dash.upnext', scrollHost)} collapsable={false} style={[styles.expandedEventsContainer, { backgroundColor: colors.lavender }]}>
              {/* Next Lecture Row */}
              {nextLecture && (
                <PressableScale accessibilityRole="button"
                  style={styles.eventRowItem}
                  activeOpacity={0.85}
                  onPress={() => router.push('/timetable')}
                >
                  {upNextRing ? (
                    <UpNextCountdownRing state={upNextRing} color={colors.text} arcColor={heroAccent} mutedColor={heroSoft} />
                  ) : (
                    <IosSquircleIcon
                      name="timetable"
                      size={40}
                      color={heroSoft}
                      iconColor={colors.lavenderText}
                    />
                  )}
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {upNextRing?.kind === 'live' && <View style={[styles.itemUnreadDot, { marginRight: 0, backgroundColor: heroAccent }]} />}
                      <Text style={[styles.eventRowCategoryLecture, { color: heroAccent }]}>{lectureCategory}</Text>
                    </View>
                    <Text style={[styles.eventRowTitle, { color: colors.text }]} numberOfLines={1}>{nextLecture.title}</Text>
                    <Text style={[styles.eventRowSubtitleLecture, { color: colors.lavenderText }]} numberOfLines={1}>{nextLecture.subtitle}</Text>
                  </View>
                  <View style={[styles.eventChevronBg, { backgroundColor: heroSoft }]}>
                    <ChevronRight size={18} color={colors.lavenderText} />
                  </View>
                </PressableScale>
              )}

              {/* Divider if both exist */}
              {nextLecture && nextExamEvent && (
                <View style={[styles.eventRowDivider, { backgroundColor: heroSoft }]} />
              )}

              {/* Next Exam Row */}
              {nextExamEvent && (
                <PressableScale accessibilityRole="button"
                  style={styles.eventRowItem}
                  activeOpacity={0.85}
                  onPress={() => router.push('/calendar')}
                >
                  <IosSquircleIcon
                    name="alert"
                    size={40}
                    color={heroSoft}
                    iconColor={colors.lavenderText}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.eventRowCategoryExam, { color: heroAccent }]}>{nextExamEvent.category}</Text>
                    <Text style={[styles.eventRowTitle, { color: colors.text }]} numberOfLines={1}>{nextExamEvent.title}</Text>
                    <Text style={[styles.eventRowSubtitleExam, { color: colors.lavenderText }]} numberOfLines={1}>{nextExamEvent.subtitle}</Text>
                  </View>
                  <View style={[styles.eventChevronBg, { backgroundColor: heroSoft }]}>
                    <ChevronRight size={18} color={colors.lavenderText} />
                  </View>
                </PressableScale>
              )}
            </View>
          )}

          </Reanimated.View>
          <Reanimated.View entering={enter(3)}>
          {/* Announcements Card */}
          <View ref={tourTarget('dash.notices', scrollHost)} collapsable={false} style={[styles.announcementCard, softCard]}>

            {/* Header row */}
            <TouchableOpacity accessibilityRole="button"
              style={styles.announcementCardHeader}
              activeOpacity={0.8}
              onPress={() => router.push('/announcements')}
            >
              <View style={[styles.announcementIconBg, { backgroundColor: colors.peach, overflow: 'hidden' }]}>
                <Image
                  source={require('../../assets/icon.png')}
                  style={{ width: 42, height: 42 }}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={[styles.announcementCardLabel, { color: colors.textSecondary }]}>
                  NOTICE BOARD
                </Text>
                <Text style={[styles.announcementCardTitle, { color: colors.text }]}>
                  Announcements
                </Text>
              </View>

              {unreadAnnouncementsCount > 0 ? (
                <View style={[styles.announcementBadgePill, { backgroundColor: colors.lavender }]}>
                  <View style={[styles.unreadPulseDot, { backgroundColor: heroAccent }]} />
                  <Text style={[styles.announcementBadgeText, { color: colors.lavenderText }]}>
                    {unreadAnnouncementsCount} new
                  </Text>
                </View>
              ) : (
                <View style={[styles.announcementCaughtUpPill, { backgroundColor: colors.mint }]}>
                  <CheckCircle2 size={11} color={colors.mintText} />
                  <Text style={[styles.caughtUpText, { color: colors.mintText }]}>All caught up</Text>
                </View>
              )}
            </TouchableOpacity>

            {/* Preview items or skeleton or empty state */}
            {loadingAnnouncements ? (
              <DashboardAnnouncementsSkeleton count={2} />
            ) : announcementsPreview.length === 0 ? (
              <View style={[styles.announcementEmptyBox, { backgroundColor: annSoft }]}>
                <CheckCircle2 size={22} color={colors.textMuted} style={{ marginBottom: 6 }} />
                <Text style={[styles.emptyNoticeTitle, { color: colors.text }]}>
                  No active notices
                </Text>
                <Text style={[styles.emptyNoticeSubtitle, { color: colors.textSecondary }]}>
                  Your course rep will post important announcements here.
                </Text>
              </View>
            ) : (
              <View style={styles.announcementPreviewList}>
                {announcementsPreview.map((item, idx) => {
                  const isPinned = item.pinned;
                  const isUrgent = item.priority === 'HIGH';

                  return (
                    <PressableScale accessibilityRole="button"
                      key={item.id ? `${item.id}-${idx}` : `announcement-${idx}`}
                      style={[styles.announcementItemCard, { backgroundColor: annSoft }]}
                      activeOpacity={0.78}
                      onPress={() => router.push('/announcements')}
                    >
                      <View style={styles.itemCardMetaRow}>
                        {/* Tag Pill */}
                        <View style={styles.itemTagRow}>
                          {isPinned ? (
                            <View style={[styles.itemTagPillPinned, { backgroundColor: colors.lavender }]}>
                              <Pin size={10} color={colors.lavenderText} />
                              <Text style={[styles.itemTagTextPinned, { color: colors.lavenderText }]}>
                                PINNED
                              </Text>
                            </View>
                          ) : isUrgent ? (
                            <View style={[styles.itemTagPillUrgent, { backgroundColor: colors.peach }]}>
                              <AlertCircle size={10} color={colors.peachText} />
                              <Text style={[styles.itemTagTextUrgent, { color: colors.peachText }]}>
                                URGENT
                              </Text>
                            </View>
                          ) : (
                            <View style={[styles.itemTagPillNormal, { backgroundColor: colors.card }]}>
                              <Text style={[styles.itemTagTextNormal, { color: colors.textSecondary }]}>
                                {item.category || 'NOTICE'}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Right: Unread Dot + Attachment + Time */}
                        <View style={styles.itemRightMeta}>
                          {item.attachment_url && (
                            <Paperclip size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                          )}
                          {!item.isRead && (
                            <View style={[styles.itemUnreadDot, { backgroundColor: colors.lavenderText }]} />
                          )}
                          <Text style={[styles.itemTimeText, { color: colors.textSecondary }]}>
                            {item.time}
                          </Text>
                        </View>
                      </View>

                      {/* Topic & 1-line Preview */}
                      <Text
                        style={[
                          styles.itemTitleText,
                          {
                            color: colors.text,
                            fontWeight: item.isRead ? '600' : '700',
                            opacity: item.isRead ? 0.9 : 1,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      {!!item.body && (
                        <Text
                          style={[styles.itemBodyPreviewText, { color: colors.textSecondary }]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {item.body}
                        </Text>
                      )}
                    </PressableScale>
                  );
                })}
              </View>
            )}

            {/* Bottom Footer Row (Live Feed removed as requested) */}
            <View style={styles.announcementFooter}>
              <Text style={[styles.announcementNoticeSubtext, { color: colors.textSecondary }]}>
                Official Class Notices
              </Text>

              <TouchableOpacity accessibilityRole="button"
                style={[styles.announcementSeeAllBtn, { backgroundColor: annSoft }]}
                activeOpacity={0.8}
                onPress={() => router.push('/announcements')}
              >
                <Text
                  style={[
                    styles.announcementSeeAllText,
                    { color: colors.text },
                  ]}
                >
                  View all
                </Text>
                <ChevronRight
                  size={13}
                  color={colors.text}
                  strokeWidth={2.5}
                />
              </TouchableOpacity>
            </View>
          </View>

          </Reanimated.View>
          <Reanimated.View entering={enter(4)}>
          {/* Quick Action Pills (Dual Card Row) */}
          <View ref={tourTarget('dash.quick', scrollHost)} collapsable={false} style={styles.quickPillsRow}>
            <PressableScale accessibilityRole="button"
              style={[styles.quickPillCard, softCard]}
              activeOpacity={0.85}
              onPress={() => router.push('/documents')}
            >
              <IosSquircleIcon
                name="folder"
                size={40}
                color={monoBg}
                iconColor={monoFg}
              />
              <View style={styles.quickPillTextWrap}>
                <Text style={[styles.quickPillCategory, { color: colors.textMuted }]}>Documents</Text>
                <Text style={[styles.quickPillTitle, { color: colors.text }]}>Materials</Text>
              </View>
            </PressableScale>

            <PressableScale accessibilityRole="button"
              style={[styles.quickPillCard, softCard]}
              activeOpacity={0.85}
              onPress={() => router.push('/ai-helper')}
            >
              <View style={[styles.aiIconCircle, { backgroundColor: colors.primary }]}>
                <Sparkles size={20} color={colors.onPrimary} />
              </View>
              <View style={styles.quickPillTextWrap}>
                <Text style={[styles.quickPillCategory, { color: colors.textMuted }]}>AI tutor</Text>
                <Text style={[styles.quickPillTitle, { color: colors.text }]}>Ask assistant</Text>
              </View>
            </PressableScale>
          </View>

          </Reanimated.View>
          <Reanimated.View entering={enter(5)}>
          {/* Recent Files Section */}
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent files</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/documents')}>
              <Text style={[styles.seeAllText, { color: colors.textSecondary }]}>See all</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.filesList}>
            {loadingFiles ? (
              <DashboardRecentFilesSkeleton count={3} />
            ) : recentFiles.length === 0 ? (
              <View style={[styles.fileCard, softCard, { justifyContent: 'center', paddingVertical: 24 }]}>
                <Text style={{ color: colors.textMuted, textAlign: 'center', fontSize: 13 }}>No files uploaded yet.</Text>
              </View>
            ) : (
              recentFiles.map((file, idx) => (
                <PressableScale accessibilityRole="button"
                  key={file.id ? `${file.id}-${idx}` : `file-${idx}`}
                  style={[styles.fileCard, softCard]}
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

                  <TouchableOpacity accessibilityRole="button" style={styles.fileActionBtn} onPress={() => handleOpenFile(file)}>
                    <IosSquircleIcon
                      name="download"
                      color={monoBg}
                      iconColor={monoFg}
                      size={30}
                    />
                  </TouchableOpacity>
                </PressableScale>
              ))
            )}
          </View>
          </Reanimated.View>
        </View>
      </ScrollView>

      {/* Swipeable News Drawer (Accessible by swiping from left to right of the screen) */}
      <NewsDrawer
        visible={isNewsDrawerOpen}
        slideAnim={slideAnim}
        onClose={handleCloseNews}
        onOpen={handleOpenNews}
      />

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
