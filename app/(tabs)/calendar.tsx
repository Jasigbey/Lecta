import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Animated,
  PanResponder,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  Calendar as CalendarIcon,
  Plus,
  X,
  Trash2,
  Search,
  Bell,
  BookOpen,
  ListFilter,
  GraduationCap,
  KeyRound,
} from 'lucide-react-native';
import { ClassAccessModal } from '../../components/common/ClassAccessModal';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { safeStorage } from '../../lib/storage';
import { useFocusEffect } from 'expo-router';
import {
  enrichDeadline,
  syncAllDeadlineReminders,
  cancelDeadlineRemindersForEvent,
  scheduleDeadlineReminder,
  addDeadlineToDailyFocus,
  CalendarEvent,
  EnrichedDeadline,
} from '../../lib/deadlines-engine';
import { sendInstantNotification, sendCohortPushNotification } from '../../lib/notifications';
import { useCourses } from '../../lib/courses-data';
import { CalendarEventsSkeleton } from '../../components/common/Skeleton';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../../components/common/GlassActionModal';

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const eventTypeOptions = ['Exam', 'Quiz', 'Assignment', 'Project Deadline', 'Other'];
const filterTabOptions = ['All', 'Urgent', 'Exams', 'Assignments', 'Completed'];

const CACHE_KEY = '@lecta_calendar_cache';

function getEventTypeCandidates(selected: string): string[] {
  const aliases: Record<string, string[]> = {
    Exam: ['Exam', 'EXAM', 'exam', 'Assignment', 'ASSIGNMENT', 'assignment'],
    Quiz: ['Quiz', 'QUIZ', 'quiz', 'Test', 'TEST', 'test', 'Exam', 'EXAM', 'exam', 'Assignment', 'ASSIGNMENT', 'assignment'],
    Assignment: ['Assignment', 'ASSIGNMENT', 'assignment', 'Deadline', 'DEADLINE', 'deadline', 'Exam', 'EXAM', 'exam'],
    'Project Deadline': [
      'Project Deadline',
      'Project',
      'PROJECT',
      'project',
      'Deadline',
      'DEADLINE',
      'deadline',
      'Assignment',
      'ASSIGNMENT',
      'assignment',
    ],
    Other: ['Other', 'OTHER', 'other', 'General', 'GENERAL', 'general', 'Assignment', 'ASSIGNMENT', 'assignment', 'Exam', 'EXAM', 'exam'],
  };
  const base = aliases[selected] ?? [selected, selected.toUpperCase(), selected.toLowerCase(), 'Assignment', 'EXAM', 'exam'];
  return Array.from(new Set(base));
}

// ─── Query function ──────────────────────────────────────────────────────────

async function fetchAllCalendarEvents(): Promise<CalendarEvent[]> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);

  const { data, error } = await supabase
    .from('calendar_events')
    .select('*, courses(id, code, title, accent_color)')
    .gte('due_date', cutoff.toISOString())
    .order('due_date', { ascending: true })
    .limit(150);

  if (error) throw error;
  const items = (data ?? []) as CalendarEvent[];
  try {
    await safeStorage.setItem(CACHE_KEY, JSON.stringify(items));
  } catch (e) {
    console.error('Error caching calendar events:', e);
  }
  return items;
}

export default function CalendarScreen() {
  const { role, user } = useAuth();
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  // View state
  const [activeView, setActiveView] = useState<'month' | 'deadlines'>('month');
  const [selectedDeadlineFilter, setSelectedDeadlineFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Month navigation
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [completedItems, setCompletedItems] = useState<Record<string, boolean>>({});

  // Add event modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newEventType, setNewEventType] = useState('Assignment');
  const [newTime, setNewTime] = useState('11:59 PM');
  const [eventDueDate, setEventDueDate] = useState<Date>(new Date());
  const [pickerMonth, setPickerMonth] = useState<Date>(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [pendingDeleteEventId, setPendingDeleteEventId] = useState<string | null>(null);
  const [deleteEventAnchor, setDeleteEventAnchor] = useState<PopoverAnchor | null>(null);
  const [completionModal, setCompletionModal] = useState<{
    title: string;
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);

  const hasJoinedClass = !!(user?.user_metadata?.cohort_code || user?.user_metadata?.class_joined);
  const [classModalVisible, setClassModalVisible] = useState(false);

  // TanStack Query with offline cache hydration
  const { data: events = [], isLoading: loading } = useQuery({
    queryKey: ['calendarEvents', hasJoinedClass],
    queryFn: () => (hasJoinedClass ? fetchAllCalendarEvents() : Promise.resolve([])),
    enabled: !!user && hasJoinedClass,
  });

  // Query registered courses dynamically from Supabase
  const { data: courses = [] } = useCourses();

  // Hydrate completed status and schedule reminders
  const loadCompletedItems = useCallback(async () => {
    if (!user) return;
    try {
      const key = `@lecta_calendar_completed_events_${user.id}`;
      const stored = await safeStorage.getItem(key);
      const parsed: Record<string, boolean> = stored ? JSON.parse(stored) : {};
      setCompletedItems(parsed);

      // Sync OS push reminders in background
      if (events.length > 0) {
        syncAllDeadlineReminders(events, parsed).catch((err) =>
          console.error('Reminder sync error:', err)
        );
      }
    } catch (e) {
      console.error('Error loading completed calendar items:', e);
    }
  }, [user, events]);

  useFocusEffect(
    useCallback(() => {
      loadCompletedItems();
    }, [loadCompletedItems])
  );

  // Supabase Realtime Channel (debounced so concurrent writes don't trigger refetch storms)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel('calendar_realtime_events')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'calendar_events' },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            timer = null;
            queryClient.invalidateQueries({ queryKey: ['calendarEvents'] });
            queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
          }, 2000);
        }
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  // Sync modal due date when selectedDate changes
  useEffect(() => {
    if (selectedDate) {
      setEventDueDate(new Date(selectedDate));
      setPickerMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    }
  }, [selectedDate]);

  // Toggle completed state & cancel push reminders if marked complete
  const toggleComplete = async (id: string) => {
    const isNowCompleted = !completedItems[id];
    const updated = { ...completedItems, [id]: isNowCompleted };
    setCompletedItems(updated);

    if (isNowCompleted) {
      cancelDeadlineRemindersForEvent(id).catch((e) => console.error(e));
    }

    if (user) {
      try {
        const key = `@lecta_calendar_completed_events_${user.id}`;
        await safeStorage.setItem(key, JSON.stringify(updated));
      } catch (e) {
        console.error('Error saving completed calendar item:', e);
      }
    }
  };

  // Add deadline directly to user's Daily Focus
  const handleAddToDailyFocus = async (deadline: EnrichedDeadline, anchor?: PopoverAnchor | null) => {
    const res = await addDeadlineToDailyFocus(deadline);
    setCompletionModal({
      title: res.success ? 'Added to Daily Focus' : 'Notice',
      subtitle: res.message,
      anchor,
    });
  };

  // ─── Calendar Matrix Logic ──────────────────────────────────────────────────

  const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

  const buildMonthMatrix = (year: number, month: number) => {
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);

    const matrix: (number | null)[][] = [];
    let currentWeek: (number | null)[] = Array(7).fill(null);
    let dayCounter = 1;

    for (let i = firstDay; i < 7; i++) {
      currentWeek[i] = dayCounter++;
    }
    matrix.push(currentWeek);

    while (dayCounter <= daysInMonth) {
      currentWeek = Array(7).fill(null);
      for (let i = 0; i < 7 && dayCounter <= daysInMonth; i++) {
        currentWeek[i] = dayCounter++;
      }
      matrix.push(currentWeek);
    }
    return matrix;
  };

  const generateCalendarMatrix = () =>
    buildMonthMatrix(currentDate.getFullYear(), currentDate.getMonth());

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const handleAddEvent = async (anchor?: PopoverAnchor | null) => {
    if (!newTitle.trim()) {
      Alert.alert('Missing Title', 'Please enter an event title.');
      return;
    }
    if (!user) {
      Alert.alert('Error', 'You must be logged in to create calendar events.');
      return;
    }

    setSavingEvent(true);

    let eventDate = new Date(eventDueDate);

    const timeCleaned = newTime.trim().toUpperCase();
    const isPM = timeCleaned.includes('PM');
    const isAM = timeCleaned.includes('AM');
    const rawTime = timeCleaned.replace(/AM|PM/g, '').trim();
    const timeParts = rawTime.split(':');
    let hours = parseInt(timeParts[0], 10) || 10;
    const minutes = parseInt(timeParts[1], 10) || 0;
    if (isPM && hours < 12) hours += 12;
    if (isAM && hours === 12) hours = 0;
    eventDate.setHours(hours, minutes, 0, 0);

    const payload: any = {
      title: newTitle.trim(),
      event_type: newEventType,
      priority: 'high',
      due_date: eventDate.toISOString(),
      created_by: user.id,
    };
    if (selectedCourseId) {
      const foundCourse = courses.find((c: any) => c.id === selectedCourseId || c.code === selectedCourseId);
      if (foundCourse?.id) payload.course_id = foundCourse.id;
    }

    const candidates = getEventTypeCandidates(newEventType);
    let inserted: any = null;
    let error: any = null;

    for (const candidateType of candidates) {
      const attempt = await supabase
        .from('calendar_events')
        .insert({ ...payload, event_type: candidateType })
        .select('*, courses(code, title, accent_color)')
        .single();

      inserted = attempt.data;
      error = attempt.error;

      if (!error) break;
      const isTypeCheckError =
        error.code === '23514' ||
        error.message?.toLowerCase().includes('calendar_events_type_check');
      if (!isTypeCheckError) break;
    }

    setSavingEvent(false);

    if (error) {
      console.error('Error inserting calendar event:', error);
      Alert.alert('Error Creating Event', error.message);
      return;
    }

    // Schedule local push reminder for this new event
    if (inserted) {
      scheduleDeadlineReminder(inserted).catch((err) =>
        console.error('Error scheduling reminder for new deadline:', err)
      );
    }

    // Instant confirmation banner + cohort push fan-out
    const notifTitle = `New Academic Event: ${newTitle.trim()}`;
    const notifBody = `${newEventType} scheduled for ${eventDate.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${newTime}`;
    sendInstantNotification(
      notifTitle,
      notifBody,
      { targetRoute: '/calendar', eventId: inserted?.id },
      'lecta-deadlines'
    );
    sendCohortPushNotification(notifTitle, notifBody, { targetRoute: '/calendar', eventId: inserted?.id });

    setIsAddModalOpen(false);
    setCompletionModal({
      title: 'Event Scheduled',
      subtitle: `"${newTitle.trim()}" has been added with automated push reminders.`,
      anchor,
    });
    setNewTitle('');
    setSelectedCourseId(null);
    queryClient.invalidateQueries({ queryKey: ['calendarEvents'] });
    queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
  };

  const handleDeleteEvent = async (id: string, anchor?: PopoverAnchor | null) => {
    setDeleteEventAnchor(anchor ?? null);
    setPendingDeleteEventId(id);
  };

  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const handleToday = () => {
    const today = new Date();
    setCurrentDate(today);
    setSelectedDate(today);
  };

  const handleDayPress = (dayNum: number) => {
    setSelectedDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), dayNum));
  };

  const isSameDay = (date1: Date, date2: Date) => {
    return (
      date1.getDate() === date2.getDate() &&
      date1.getMonth() === date2.getMonth() &&
      date1.getFullYear() === date2.getFullYear()
    );
  };

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const monthName = monthNames[currentDate.getMonth()];
  const year = currentDate.getFullYear();
  const matrix = generateCalendarMatrix();

  // Enriched deadlines list
  const enrichedDeadlines: EnrichedDeadline[] = useMemo(() => {
    return events.map((e) => enrichDeadline(e, !!completedItems[e.id]));
  }, [events, completedItems]);

  // Active uncompleted upcoming count for badge
  const activeDeadlinesCount = useMemo(() => {
    return enrichedDeadlines.filter((d) => !d.completed && d.status !== 'overdue').length;
  }, [enrichedDeadlines]);

  // Filtered deadlines for "All Deadlines" view
  const filteredDeadlines = useMemo(() => {
    return enrichedDeadlines.filter((item) => {
      // Filter tab
      if (selectedDeadlineFilter === 'Urgent') {
        if (item.completed || (item.status !== 'due_today' && item.status !== 'due_tomorrow')) return false;
      } else if (selectedDeadlineFilter === 'Exams') {
        if (item.event_type.toLowerCase() !== 'exam') return false;
      } else if (selectedDeadlineFilter === 'Assignments') {
        if (item.event_type.toLowerCase() !== 'assignment' && item.event_type.toLowerCase() !== 'project deadline') return false;
      } else if (selectedDeadlineFilter === 'Completed') {
        if (!item.completed) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(query);
        const matchCourse = item.courses?.code?.toLowerCase().includes(query);
        const matchType = item.event_type.toLowerCase().includes(query);
        if (!matchTitle && !matchCourse && !matchType) return false;
      }

      return true;
    });
  }, [enrichedDeadlines, selectedDeadlineFilter, searchQuery]);

  // Selected day events for Month View
  const selectedDayEvents = useMemo(() => {
    return enrichedDeadlines.filter((e) => {
      const eventDate = new Date(e.due_date);
      return isSameDay(eventDate, selectedDate);
    });
  }, [enrichedDeadlines, selectedDate]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <StatusBar barStyle={colors.statusBar} />

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>ACADEMIC SCHEDULE</Text>
              <Text style={[styles.headerTitle, { color: colors.text }]}>
                {activeView === 'month' ? `${monthName} ${year}` : 'Deadlines & Exams'}
              </Text>
            </View>

            {activeView === 'month' && (
              <View style={styles.headerActions}>
                <TouchableOpacity
                  style={[styles.todayBtn, { borderColor: colors.badgeBorder, backgroundColor: isDarkMode ? '#1e3a8a30' : '#eff6ff' }]}
                  onPress={handleToday}
                >
                  <Text style={[styles.todayBtnText, { color: '#2563eb' }]}>Today</Text>
                </TouchableOpacity>
                <View style={styles.navRow}>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                    onPress={handlePrevMonth}
                  >
                    <ChevronLeft size={18} color={colors.text} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                    onPress={handleNextMonth}
                  >
                    <ChevronRight size={18} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* Segmented View Selector */}
          <View style={[styles.segmentedControl, { backgroundColor: isDarkMode ? '#171717' : '#f1f5f9' }]}>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                activeView === 'month' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
              ]}
              onPress={() => setActiveView('month')}
            >
              <CalendarIcon size={16} color={activeView === 'month' ? colors.primary : colors.textMuted} />
              <Text
                style={[
                  styles.segmentText,
                  { color: activeView === 'month' ? colors.text : colors.textMuted },
                  activeView === 'month' && styles.segmentTextActive,
                ]}
              >
                Month View
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segmentBtn,
                activeView === 'deadlines' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
              ]}
              onPress={() => setActiveView('deadlines')}
            >
              <ListFilter size={16} color={activeView === 'deadlines' ? colors.primary : colors.textMuted} />
              <Text
                style={[
                  styles.segmentText,
                  { color: activeView === 'deadlines' ? colors.text : colors.textMuted },
                  activeView === 'deadlines' && styles.segmentTextActive,
                ]}
              >
                All Deadlines
              </Text>
              {activeDeadlinesCount > 0 && (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>{activeDeadlinesCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* ═══════════════ MONTH VIEW ═══════════════ */}
          {activeView === 'month' && (
            <>
              {/* Month Calendar Card */}
              <View style={[styles.calendarCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                {loading && events.length === 0 ? (
                  <View style={{ padding: 40, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={colors.primary} />
                  </View>
                ) : (
                  <>
                    {/* Days Header */}
                    <View style={styles.weekDaysHeader}>
                      {weekDays.map((day, i) => (
                        <Text key={i} style={[styles.weekDayText, { color: colors.textMuted }]}>
                          {day}
                        </Text>
                      ))}
                    </View>

                    {/* Dates Grid */}
                    <View style={styles.gridContainer}>
                      {matrix.map((week, wIndex) => (
                        <View key={`w-${wIndex}`} style={styles.weekRow}>
                          {week.map((dayNum, dIndex) => {
                            if (!dayNum) return <View key={`empty-${dIndex}`} style={styles.emptyDayCell} />;

                            const thisDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), dayNum);
                            const isSelected = isSameDay(thisDate, selectedDate);
                            const isToday = isSameDay(thisDate, new Date());
                            const hasEvent = events.some((e) => isSameDay(new Date(e.due_date), thisDate));

                            return (
                              <TouchableOpacity
                                key={`day-${dIndex}`}
                                onPress={() => handleDayPress(dayNum)}
                                style={[
                                  styles.dayCell,
                                  isSelected && [styles.dayCellSelected, { backgroundColor: colors.primary }],
                                  isToday && !isSelected && { borderColor: colors.primary, borderWidth: 1.5 },
                                ]}
                                activeOpacity={0.8}
                              >
                                <Text
                                  style={[
                                    styles.dayCellText,
                                    { color: colors.text },
                                    isSelected && [styles.dayCellTextSelected, { color: '#ffffff' }],
                                    isToday && !isSelected && { color: colors.primary, fontWeight: '800' },
                                  ]}
                                >
                                  {dayNum}
                                </Text>
                                {hasEvent && (
                                  <View
                                    style={[
                                      styles.eventDot,
                                      { backgroundColor: colors.primary },
                                      isSelected && { backgroundColor: '#ffffff' },
                                    ]}
                                  />
                                )}
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      ))}
                    </View>
                  </>
                )}
              </View>

              {/* Selected Date Section Header */}
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <CalendarIcon size={18} color={colors.primary} />
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    {`${monthNames[selectedDate.getMonth()]} ${selectedDate.getDate()}, ${selectedDate.getFullYear()}`}
                  </Text>
                </View>
                <Text style={[styles.countBadge, { backgroundColor: colors.card, color: colors.textSecondary }]}>
                  {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'Event' : 'Events'}
                </Text>
              </View>

              {/* Events List for Selected Day */}
              {!hasJoinedClass ? (
                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                  <GraduationCap size={40} color={colors.primary} style={{ marginBottom: 8 }} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>No Classroom Joined</Text>
                  <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                    Your calendar is currently empty. Enter your class access code to sync academic events and deadlines.
                  </Text>
                  <TouchableOpacity
                    style={{
                      marginTop: 14,
                      backgroundColor: colors.primary,
                      paddingHorizontal: 18,
                      paddingVertical: 10,
                      borderRadius: 12,
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                    onPress={() => setClassModalVisible(true)}
                  >
                    <KeyRound size={15} color="#ffffff" style={{ marginRight: 6 }} />
                    <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>Enter Class Access Code</Text>
                  </TouchableOpacity>
                </View>
              ) : selectedDayEvents.length === 0 ? (
                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                  <CheckCircle2 size={36} color={colors.textMuted} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>No events for this date</Text>
                  <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                    Free schedule! Use this time for self-study or focus sessions.
                  </Text>
                </View>
              ) : (
                <View style={styles.eventsContainer}>
                  {selectedDayEvents.map((item, idx) => (
                    <DeadlineCard
                      key={item.id ? `${item.id}-${idx}` : `event-${idx}`}
                      item={item}
                      colors={colors}
                      isDarkMode={isDarkMode}
                      role={role}
                      currentUserId={user?.id}
                      onToggleComplete={toggleComplete}
                      onDelete={handleDeleteEvent}
                      onAddToDailyFocus={handleAddToDailyFocus}
                    />
                  ))}
                </View>
              )}
            </>
          )}

          {/* ═══════════════ ALL DEADLINES VIEW ═══════════════ */}
          {activeView === 'deadlines' && (
            <>
              {/* Search Bar */}
              <View style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                <Search size={18} color={colors.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: colors.text }]}
                  placeholder="Search exams, assignments, courses..."
                  placeholderTextColor={colors.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <X size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Filter Pills */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersScroll}>
                <View style={styles.filterPillsRow}>
                  {filterTabOptions.map((filter) => {
                    const active = selectedDeadlineFilter === filter;
                    return (
                      <TouchableOpacity
                        key={filter}
                        onPress={() => setSelectedDeadlineFilter(filter)}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? colors.primary : colors.card,
                            borderColor: active ? colors.primary : colors.cardBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            { color: active ? '#ffffff' : colors.textSecondary },
                            active && { fontWeight: '800' },
                          ]}
                        >
                          {filter}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>

              {/* Deadlines List */}
              {loading && events.length === 0 ? (
                <CalendarEventsSkeleton count={4} />
              ) : filteredDeadlines.length === 0 ? (
                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                  <CheckCircle2 size={36} color={colors.textMuted} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>No deadlines found</Text>
                  <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                    {searchQuery
                      ? 'No items match your search. Try another keyword.'
                      : 'All caught up! Check back soon for new assignments or exams.'}
                  </Text>
                </View>
              ) : (
                <View style={styles.eventsContainer}>
                  {filteredDeadlines.map((item, idx) => (
                    <DeadlineCard
                      key={item.id ? `${item.id}-${idx}` : `deadline-${idx}`}
                      item={item}
                      colors={colors}
                      isDarkMode={isDarkMode}
                      role={role}
                      currentUserId={user?.id}
                      onToggleComplete={toggleComplete}
                      onDelete={handleDeleteEvent}
                      onAddToDailyFocus={handleAddToDailyFocus}
                    />
                  ))}
                </View>
              )}
            </>
          )}

          <View style={{ height: 120 }} />
        </View>
      </ScrollView>

      {/* Floating Add Event Button for Course Reps */}
      {role === 'rep' && (
        <TouchableOpacity
          style={[styles.fab, { bottom: Math.max(insets.bottom, 12) + 148 }]}
          activeOpacity={0.85}
          onPress={() => {
            setEventDueDate(new Date(selectedDate));
            setPickerMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
            setShowDatePicker(false);
            setIsAddModalOpen(true);
          }}
        >
          <Plus size={26} color="#0f172a" strokeWidth={2.5} />
        </TouchableOpacity>
      )}

      {/* Add Calendar Event Modal (Liquid Glass UI) */}
      <Modal
        visible={isAddModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAddModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <BlurView
            intensity={isDarkMode ? 55 : 40}
            tint={isDarkMode ? 'dark' : 'light'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={StyleSheet.absoluteFill}
          />
          <TouchableOpacity
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: isDarkMode ? 'rgba(0,0,0,0.48)' : 'rgba(15,23,42,0.22)' },
            ]}
            activeOpacity={1}
            onPress={() => setIsAddModalOpen(false)}
          />

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.glassSheetWrap}
            pointerEvents="box-none"
          >
            {/* Header Glass Pill Card */}
            <View
              style={[
                styles.glassHeaderCard,
                {
                  backgroundColor: isDarkMode ? 'rgba(34, 36, 42, 0.92)' : 'rgba(255, 255, 255, 0.94)',
                  borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.08)',
                },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.text }]}>Schedule Academic Event</Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 3 }}>
                Automatically triggers reminders for all students
              </Text>
            </View>

            {/* Main Liquid Glass Form Card */}
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: isDarkMode ? 'rgba(34, 36, 42, 0.88)' : 'rgba(255, 255, 255, 0.94)',
                  borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.08)',
                },
              ]}
            >
              <BlurView
                intensity={isDarkMode ? 75 : 85}
                tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
                blurMethod="dimezisBlurViewSdk31Plus"
                style={StyleSheet.absoluteFill}
              />

              <ScrollView
                style={{ maxHeight: 430 }}
                contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 0 }]}>Event Title *</Text>
                <TextInput
                  style={[
                    styles.modalInput,
                    {
                      backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.045)',
                      color: colors.text,
                      borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.08)',
                    },
                  ]}
                  placeholder="e.g. Distributed Systems Final Project"
                  placeholderTextColor={colors.textMuted}
                  value={newTitle}
                  onChangeText={setNewTitle}
                />

                {/* Course Selection */}
                {courses.length > 0 && (
                  <>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Linked Course</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <TouchableOpacity
                          style={[
                            styles.coursePill,
                            {
                              backgroundColor:
                                selectedCourseId === null
                                  ? colors.primary
                                  : isDarkMode
                                  ? 'rgba(255, 255, 255, 0.08)'
                                  : 'rgba(15, 23, 42, 0.05)',
                            },
                          ]}
                          onPress={() => setSelectedCourseId(null)}
                        >
                          <Text
                            style={[
                              styles.coursePillText,
                              { color: selectedCourseId === null ? '#ffffff' : colors.textSecondary },
                            ]}
                          >
                            General
                          </Text>
                        </TouchableOpacity>
                        {courses.map((c: any) => {
                          const courseKey = c.code || c.id;
                          const active = selectedCourseId === courseKey;
                          return (
                            <TouchableOpacity
                              key={courseKey}
                              style={[
                                styles.coursePill,
                                {
                                  backgroundColor: active
                                    ? c.accent_color || c.color || colors.primary
                                    : isDarkMode
                                    ? 'rgba(255, 255, 255, 0.08)'
                                    : 'rgba(15, 23, 42, 0.05)',
                                },
                              ]}
                              onPress={() => setSelectedCourseId(courseKey)}
                            >
                              <Text
                                style={[
                                  styles.coursePillText,
                                  { color: active ? '#ffffff' : colors.textSecondary },
                                ]}
                              >
                                {c.code}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                  </>
                )}

                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Due Date *</Text>
                <View
                  style={[
                    styles.datePickerField,
                    {
                      backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.045)',
                      borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.08)',
                    },
                  ]}
                >
                  <TouchableOpacity
                    style={styles.datePickerMainTap}
                    activeOpacity={0.7}
                    onPress={() => setShowDatePicker((v) => !v)}
                  >
                    <CalendarIcon size={16} color={colors.primary} />
                    <Text style={[styles.datePickerText, { color: colors.text }]}>
                      {eventDueDate.toLocaleDateString('en-US', {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.dateStepGroup}>
                    <TouchableOpacity
                      style={[
                        styles.dateStepBtn,
                        { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)' },
                      ]}
                      onPress={() => {
                        const prev = new Date(eventDueDate);
                        prev.setDate(prev.getDate() - 1);
                        setEventDueDate(prev);
                        setPickerMonth(new Date(prev.getFullYear(), prev.getMonth(), 1));
                      }}
                    >
                      <ChevronLeft size={15} color={colors.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.dateStepBtn,
                        { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)' },
                      ]}
                      onPress={() => {
                        const next = new Date(eventDueDate);
                        next.setDate(next.getDate() + 1);
                        setEventDueDate(next);
                        setPickerMonth(new Date(next.getFullYear(), next.getMonth(), 1));
                      }}
                    >
                      <ChevronRight size={15} color={colors.text} />
                    </TouchableOpacity>
                  </View>
                </View>

                {showDatePicker && (
                  <View
                    style={[
                      styles.inlineCalendarBox,
                      {
                        backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.03)',
                        borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.08)',
                      },
                    ]}
                  >
                    <View style={styles.inlineCalHeader}>
                      <TouchableOpacity
                        style={styles.inlineCalNavBtn}
                        onPress={() =>
                          setPickerMonth(new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() - 1, 1))
                        }
                      >
                        <ChevronLeft size={16} color={colors.text} />
                      </TouchableOpacity>
                      <Text style={[styles.inlineCalMonthTitle, { color: colors.text }]}>
                        {pickerMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                      </Text>
                      <TouchableOpacity
                        style={styles.inlineCalNavBtn}
                        onPress={() =>
                          setPickerMonth(new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() + 1, 1))
                        }
                      >
                        <ChevronRight size={16} color={colors.text} />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.inlineCalWeekRow}>
                      {weekDays.map((w) => (
                        <Text key={w} style={[styles.inlineCalWeekText, { color: colors.textMuted }]}>
                          {w}
                        </Text>
                      ))}
                    </View>

                    {buildMonthMatrix(pickerMonth.getFullYear(), pickerMonth.getMonth()).map((week, wi) => (
                      <View key={wi} style={styles.inlineCalWeekRow}>
                        {week.map((dayNum, di) => {
                          if (!dayNum) {
                            return <View key={di} style={styles.inlineCalCell} />;
                          }
                          const isPicked =
                            dayNum === eventDueDate.getDate() &&
                            pickerMonth.getMonth() === eventDueDate.getMonth() &&
                            pickerMonth.getFullYear() === eventDueDate.getFullYear();
                          return (
                            <TouchableOpacity
                              key={di}
                              style={[
                                styles.inlineCalCell,
                                isPicked && { backgroundColor: colors.primary },
                              ]}
                              onPress={() => {
                                setEventDueDate(
                                  new Date(pickerMonth.getFullYear(), pickerMonth.getMonth(), dayNum)
                                );
                                setShowDatePicker(false);
                              }}
                            >
                              <Text
                                style={[
                                  styles.inlineCalDayText,
                                  { color: isPicked ? '#ffffff' : colors.text },
                                ]}
                              >
                                {dayNum}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                )}

                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Event Type</Text>
                <View style={styles.pillsRow}>
                  {eventTypeOptions.map((type) => {
                    const active = newEventType === type;
                    return (
                      <TouchableOpacity
                        key={type}
                        style={[
                          styles.optionPill,
                          {
                            backgroundColor: active
                              ? colors.primary
                              : isDarkMode
                              ? 'rgba(255, 255, 255, 0.08)'
                              : 'rgba(15, 23, 42, 0.05)',
                          },
                        ]}
                        onPress={() => setNewEventType(type)}
                      >
                        <Text style={[styles.optionPillText, { color: active ? '#ffffff' : colors.textSecondary }]}>
                          {type}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Due Time</Text>
                <TextInput
                  style={[
                    styles.modalInput,
                    {
                      backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.045)',
                      color: colors.text,
                      borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.08)',
                    },
                  ]}
                  placeholder="e.g. 11:59 PM"
                  placeholderTextColor={colors.textMuted}
                  value={newTime}
                  onChangeText={setNewTime}
                />
              </ScrollView>

              <View
                style={[
                  styles.glassDivider,
                  { backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.08)' },
                ]}
              />

              {/* Glass Menu Action Rows */}
              <TouchableOpacity
                style={styles.glassMenuRow}
                onPress={(e) => handleAddEvent(getAnchorFromEvent(e))}
                disabled={savingEvent}
                activeOpacity={0.68}
              >
                <View style={styles.glassMenuIconWrap}>
                  {savingEvent ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <CheckCircle2 size={19} color={colors.primary} />
                  )}
                </View>
                <Text style={[styles.glassMenuLabel, { color: colors.primary, fontWeight: '600' }]}>
                  {savingEvent ? 'Scheduling Event...' : 'Schedule Event'}
                </Text>
              </TouchableOpacity>

              <View
                style={[
                  styles.glassDivider,
                  { backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.08)' },
                ]}
              />

              <TouchableOpacity
                style={styles.glassMenuRow}
                onPress={() => setIsAddModalOpen(false)}
                activeOpacity={0.68}
              >
                <View style={styles.glassMenuIconWrap}>
                  <X size={19} color={colors.textSecondary} />
                </View>
                <Text style={[styles.glassMenuLabel, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <GlassActionModal
        visible={!!pendingDeleteEventId}
        anchor={deleteEventAnchor}
        onClose={() => setPendingDeleteEventId(null)}
        previewTitle="Delete Event"
        previewSubtitle="Remove this event and cancel its scheduled reminders?"
        actions={
          pendingDeleteEventId
            ? [
                {
                  key: 'delete',
                  label: 'Delete Event',
                  destructive: true,
                  icon: <Trash2 size={19} color="#ef4444" />,
                  onPress: async () => {
                    const id = pendingDeleteEventId;
                    await cancelDeadlineRemindersForEvent(id);
                    const { error } = await supabase.from('calendar_events').delete().eq('id', id);
                    if (error) {
                      Alert.alert('Error', error.message);
                    } else {
                      queryClient.invalidateQueries({ queryKey: ['calendarEvents'] });
                      queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
                    }
                  },
                },
                {
                  key: 'cancel',
                  label: 'Cancel',
                  dividerBefore: true,
                  icon: <X size={19} color={colors.textSecondary} />,
                  onPress: () => setPendingDeleteEventId(null),
                },
              ]
            : []
        }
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

      {/* Class Access Code Modal for Instant Enrollment */}
      <ClassAccessModal
        visible={classModalVisible}
        onClose={() => setClassModalVisible(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['calendarEvents'] });
        }}
        userId={user?.id}
      />
    </SafeAreaView>
  );
}

// ─── Sub-Component: Deadline Card ─────────────────────────────────────────────

interface DeadlineCardProps {
  item: EnrichedDeadline;
  colors: any;
  isDarkMode: boolean;
  role: string | null;
  currentUserId?: string;
  onToggleComplete: (id: string) => void;
  onDelete: (id: string, anchor?: PopoverAnchor | null) => void;
  onAddToDailyFocus?: (item: EnrichedDeadline, anchor?: PopoverAnchor | null) => void;
}

function DeadlineCard({
  item,
  colors,
  isDarkMode,
  role,
  currentUserId,
  onToggleComplete,
  onDelete,
}: DeadlineCardProps) {
  const isPassed = item.status === 'overdue';
  const canDelete = role === 'rep' || (!!currentUserId && item.created_by === currentUserId);

  const translateX = useRef(new Animated.Value(0)).current;
  const currentTranslateX = useRef(0);
  const isOpen = useRef(false);

  useEffect(() => {
    const id = translateX.addListener(({ value }: { value: number }) => {
      currentTranslateX.current = value;
    });
    return () => translateX.removeListener(id);
  }, [translateX]);

  const closeSwipe = useCallback(() => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 4,
      speed: 16,
    }).start(() => {
      isOpen.current = false;
    });
  }, [translateX]);

  const openSwipe = useCallback(() => {
    Animated.spring(translateX, {
      toValue: -84,
      useNativeDriver: true,
      bounciness: 4,
      speed: 16,
    }).start(() => {
      isOpen.current = true;
    });
  }, [translateX]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (!canDelete) return false;
        const isHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.4;
        if (!isHorizontal) return false;
        if (isOpen.current) {
          return Math.abs(gestureState.dx) > 6;
        }
        return gestureState.dx < -8;
      },
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
        if (!canDelete) return false;
        const isHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.4;
        if (!isHorizontal) return false;
        if (isOpen.current) {
          return Math.abs(gestureState.dx) > 6;
        }
        return gestureState.dx < -8;
      },
      onPanResponderGrant: () => {},
      onPanResponderMove: (_, gestureState) => {
        const startX = isOpen.current ? -84 : 0;
        let nextX = startX + gestureState.dx;
        if (nextX > 0) {
          nextX = 0;
        } else if (nextX < -120) {
          nextX = -120 + (nextX + 120) * 0.2;
        }
        translateX.setValue(nextX);
      },
      onPanResponderRelease: (_, gestureState) => {
        const currentX = currentTranslateX.current;
        if (isOpen.current) {
          if (gestureState.dx > 18 || gestureState.vx > 0.3 || currentX > -50) {
            closeSwipe();
          } else {
            openSwipe();
          }
        } else {
          if (currentX < -115 || (gestureState.vx < -0.8 && currentX < -50)) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            closeSwipe();
            onDelete(item.id);
          } else if (currentX < -42 || gestureState.vx < -0.35) {
            openSwipe();
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          } else {
            closeSwipe();
          }
        }
      },
      onPanResponderTerminate: () => {
        closeSwipe();
      },
    })
  ).current;

  const deleteScale = translateX.interpolate({
    inputRange: [-84, -40, 0],
    outputRange: [1, 0.85, 0.6],
    extrapolate: 'clamp',
  });

  const deleteOpacity = translateX.interpolate({
    inputRange: [-60, -20, 0],
    outputRange: [1, 0.4, 0],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.swipeContainer}>
      {canDelete && (
        <View style={styles.swipeDeleteContainer}>
          <TouchableOpacity
            style={styles.swipeDeleteBtn}
            onPress={(e) => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              closeSwipe();
              onDelete(item.id, getAnchorFromEvent(e));
            }}
            activeOpacity={0.8}
          >
            <Animated.View
              style={[
                styles.swipeDeleteInner,
                { transform: [{ scale: deleteScale }], opacity: deleteOpacity },
              ]}
            >
              <Trash2 size={20} color="#ffffff" />
              <Text style={styles.swipeDeleteText}>Delete</Text>
            </Animated.View>
          </TouchableOpacity>
        </View>
      )}

      <Animated.View
        {...(canDelete ? panResponder.panHandlers : {})}
        style={[
          styles.eventCard,
          {
            backgroundColor: colors.card,
            borderColor: colors.cardBorder,
            transform: [{ translateX }],
          },
          item.completed && styles.eventCardCompleted,
          isPassed && !item.completed && { borderColor: '#ef444430' },
          isDarkMode && item.completed && { borderColor: '#16a34a30', backgroundColor: '#16a34a10' },
        ]}
      >
        <View
          style={styles.eventLeft}
          onStartShouldSetResponder={() => {
            if (isOpen.current) {
              closeSwipe();
              return true;
            }
            return false;
          }}
        >
          <TouchableOpacity
            onPress={() => onToggleComplete(item.id)}
            style={styles.checkboxContainer}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.checkbox,
                { borderColor: isDarkMode ? '#475569' : '#cbd5e1' },
                item.completed && styles.checkboxChecked,
              ]}
            >
              {item.completed && <CheckCircle2 size={18} color="#ffffff" />}
            </View>
          </TouchableOpacity>

          <View style={[styles.eventDetails, item.completed && styles.eventDetailsCompleted]}>
            {/* Header Row: Course & Countdown Status */}
            <View style={styles.eventHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text
                  style={[
                    styles.eventCourse,
                    { color: item.courses?.accent_color || colors.primary },
                  ]}
                >
                  {item.courses?.code || 'ACADEMIC'}
                </Text>
                <View style={styles.eventTypeTag}>
                  <Text style={styles.eventTypeTagText}>{item.event_type}</Text>
                </View>
              </View>

              {/* Live Countdown Badge */}
              <View
                style={[
                  styles.countdownBadge,
                  {
                    backgroundColor: isDarkMode ? `${item.badgeColor}20` : item.badgeBg,
                    borderColor: `${item.badgeColor}40`,
                  },
                ]}
              >
                <Text style={[styles.countdownText, { color: item.badgeColor }]}>
                  {item.countdownText}
                </Text>
              </View>
            </View>

            {/* Title */}
            <Text
              style={[
                styles.eventTitle,
                { color: colors.text },
                item.completed && { color: colors.textMuted, textDecorationLine: 'line-through' },
              ]}
            >
              {item.title}
            </Text>

            {/* Footer Info */}
            <View style={styles.eventFooterRow}>
              <View style={styles.timeWrap}>
                <Clock size={12} color={isPassed && !item.completed ? '#ef4444' : colors.textMuted} />
                <Text
                  style={[
                    styles.timeText,
                    { color: colors.textSecondary },
                    isPassed && !item.completed && { color: '#ef4444' },
                  ]}
                >
                  {item.formattedDate} • {item.formattedTime}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollView: { flex: 1 },
  content: { padding: 20 },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 16,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
  },
  headerActions: {
    alignItems: 'flex-end',
    gap: 8,
  },
  todayBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  navRow: {
    flexDirection: 'row',
    gap: 8,
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Segmented Control */
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    marginBottom: 20,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    gap: 6,
  },
  segmentBtnActive: {
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextActive: {
    fontWeight: '800',
  },
  tabBadge: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
    marginLeft: 2,
  },
  tabBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },

  /* Search & Filter Pills */
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filtersScroll: {
    marginBottom: 16,
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },

  /* Calendar Card */
  calendarCard: {
    borderWidth: 1,
    borderRadius: 24,
    padding: 20,
    marginBottom: 28,
    shadowColor: '#0f172a',
    shadowOpacity: 0.03,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  weekDaysHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  weekDayText: {
    width: 36,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  gridContainer: {
    gap: 12,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  emptyDayCell: {
    width: 36,
    height: 36,
  },
  dayCell: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellSelected: {
    backgroundColor: '#2563eb',
  },
  dayCellText: {
    fontSize: 14,
    fontWeight: '600',
  },
  dayCellTextSelected: {
    color: '#ffffff',
    fontWeight: '800',
  },
  eventDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3b82f6',
    position: 'absolute',
    bottom: 4,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
    fontSize: 11,
    fontWeight: '700',
  },

  eventsContainer: {
    gap: 12,
  },
  eventCard: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    shadowColor: '#0f172a',
    shadowOpacity: 0.02,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  eventCardCompleted: {
    backgroundColor: '#f8fafc',
    borderColor: '#e2e8f0',
  },
  eventLeft: {
    flexDirection: 'row',
    gap: 14,
  },
  checkboxContainer: {
    paddingTop: 3,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#16a34a',
    borderColor: '#16a34a',
    borderWidth: 0,
  },
  eventDetails: {
    flex: 1,
  },
  eventDetailsCompleted: {
    opacity: 0.6,
  },
  eventHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  eventCourse: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  eventTypeTag: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  eventTypeTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748b',
    textTransform: 'uppercase',
  },
  countdownBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  countdownText: {
    fontSize: 11,
    fontWeight: '800',
  },
  eventTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 8,
    lineHeight: 20,
  },
  eventFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
  },
  timeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  swipeContainer: {
    position: 'relative',
    borderRadius: 20,
    overflow: 'hidden',
  },
  swipeDeleteContainer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    left: 0,
    backgroundColor: '#ef4444',
    borderRadius: 20,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingRight: 22,
  },
  swipeDeleteBtn: {
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 70,
  },
  swipeDeleteInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  swipeDeleteText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },

  /* FAB for Course Reps */
  fab: {
    position: 'absolute',
    bottom: 120,
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0f172a',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },

  /* Modal (Liquid Glass UI) */
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  glassSheetWrap: {
    width: '100%',
    maxWidth: 420,
  },
  glassHeaderCard: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  modalContent: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  glassDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 14,
  },
  glassMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  glassMenuIconWrap: {
    width: 26,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginRight: 10,
  },
  glassMenuLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 12,
  },
  modalInput: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
  },
  coursePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  coursePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  optionPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  datePickerField: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 7,
  },
  datePickerMainTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  datePickerText: {
    fontSize: 14,
    fontWeight: '600',
  },
  dateStepGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCalendarBox: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
  },
  inlineCalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  inlineCalNavBtn: {
    padding: 4,
  },
  inlineCalMonthTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  inlineCalWeekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  inlineCalWeekText: {
    width: 34,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '700',
  },
  inlineCalCell: {
    width: 34,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCalDayText: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  saveBtn: {
    flex: 1.5,
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
});
