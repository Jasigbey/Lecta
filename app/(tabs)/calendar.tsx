import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  TextInput,
  Alert,
  Animated,
  PanResponder,
} from 'react-native';
import { LogoSpinner } from '../../components/common/LogoSpinner';
import * as Haptics from 'expo-haptics';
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
  ListFilter,
  GraduationCap,
  KeyRound,
} from 'lucide-react-native';
import { ClassAccessModal } from '../../components/common/ClassAccessModal';
import { useAuth } from '../../context/AuthContext';
import { useTheme, softCardStyle, softFill } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { safeStorage } from '../../lib/storage';
import { useFocusEffect } from 'expo-router';
import {
  enrichDeadline,
  syncAllDeadlineReminders,
  cancelDeadlineRemindersForEvent,
  scheduleDeadlineReminder,
  CalendarEvent,
  EnrichedDeadline,
} from '../../lib/deadlines-engine';
import { sendInstantNotification, sendCohortPushNotification } from '../../lib/notifications';
import { useCourses } from '../../lib/courses-data';
import { CalendarEventsSkeleton } from '../../components/common/Skeleton';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../../components/common/GlassActionModal';
import { HeaderButton } from '../../components/common/HeaderButton';
import { safeJsonParse } from '../../lib/safe-json';
import { log } from '../../lib/logger';
import { toast } from '../../lib/toast';
import { styles } from '../../styles/calendar.styles';
import { NewEventSheet, NewEventValues } from '../../components/calendar/NewEventSheet';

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
    log.error('Error caching calendar events:', e);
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
  const [savingEvent, setSavingEvent] = useState(false);
  const [pendingDeleteEventId, setPendingDeleteEventId] = useState<string | null>(null);
  const [deleteEventAnchor, setDeleteEventAnchor] = useState<PopoverAnchor | null>(null);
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
      const parsed: Record<string, boolean> = safeJsonParse(stored, {});
      setCompletedItems(parsed);

      // Sync OS push reminders in background
      if (events.length > 0) {
        syncAllDeadlineReminders(events, parsed).catch((err) =>
          log.error('Reminder sync error:', err)
        );
      }
    } catch (e) {
      log.error('Error loading completed calendar items:', e);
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

  // Toggle completed state & cancel push reminders if marked complete
  const toggleComplete = async (id: string) => {
    const isNowCompleted = !completedItems[id];
    const updated = { ...completedItems, [id]: isNowCompleted };
    setCompletedItems(updated);

    if (isNowCompleted) {
      cancelDeadlineRemindersForEvent(id).catch((e) => log.error(e));
    }

    if (user) {
      try {
        const key = `@lecta_calendar_completed_events_${user.id}`;
        await safeStorage.setItem(key, JSON.stringify(updated));
      } catch (e) {
        log.error('Error saving completed calendar item:', e);
      }
    }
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

  const handleAddEvent = async ({ title, type, courseKey, due }: NewEventValues): Promise<boolean> => {
    if (!user) {
      toast.fromAlert('Error', 'You must be logged in to create calendar events.');
      return false;
    }

    setSavingEvent(true);
    const eventDate = due;
    const timeLabel = due.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

    const payload: any = {
      title,
      event_type: type,
      priority: 'high',
      due_date: eventDate.toISOString(),
      created_by: user.id,
    };
    if (courseKey) {
      const foundCourse = courses.find((c: any) => c.id === courseKey || c.code === courseKey);
      if (foundCourse?.id) payload.course_id = foundCourse.id;
    }

    const candidates = getEventTypeCandidates(type);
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
      log.error('Error inserting calendar event:', error);
      toast.fromAlert('Error Creating Event', error.message);
      return false;
    }

    // Schedule local push reminder for this new event
    if (inserted) {
      scheduleDeadlineReminder(inserted).catch((err) =>
        log.error('Error scheduling reminder for new deadline:', err)
      );
    }

    // Instant confirmation banner + cohort push fan-out
    const notifTitle = `New Academic Event: ${title}`;
    const notifBody = `${type} scheduled for ${eventDate.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeLabel}`;
    sendInstantNotification(
      notifTitle,
      notifBody,
      { targetRoute: '/calendar', eventId: inserted?.id },
      'lecta-deadlines'
    );
    sendCohortPushNotification(notifTitle, notifBody, { targetRoute: '/calendar', eventId: inserted?.id });

    setIsAddModalOpen(false);
    toast.success(`"${title}" is on everyone's calendar.`, 'Event scheduled');
    queryClient.invalidateQueries({ queryKey: ['calendarEvents'] });
    queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
    return true;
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

  const softCard = softCardStyle(colors, isDarkMode);
  const fill = softFill(isDarkMode);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <StatusBar barStyle={colors.statusBar} />

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>Your schedule</Text>
              <Text style={[styles.headerTitle, { color: colors.text }]}>
                {activeView === 'month' ? `${monthName} ${year}` : 'Deadlines'}
              </Text>
            </View>

            {activeView === 'month' && (
              <View style={styles.headerActions}>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.todayBtn, { backgroundColor: colors.lavender }]}
                  onPress={handleToday}
                >
                  <Text style={[styles.todayBtnText, { color: colors.lavenderText }]}>Today</Text>
                </TouchableOpacity>
                <View style={styles.navRow}>
                  <HeaderButton accessibilityLabel="Go back"
                    style={[styles.navBtn, softCard]}
                    onPress={handlePrevMonth}
                  >
                    <ChevronLeft size={18} color={colors.text} />
                  </HeaderButton>
                  <TouchableOpacity accessibilityRole="button"
                    style={[styles.navBtn, softCard]}
                    onPress={handleNextMonth}
                  >
                    <ChevronRight size={18} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* Segmented View Selector */}
          <View style={[styles.segmentedControl, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#e8e8ec' }]}>
            <TouchableOpacity accessibilityRole="button"
              style={[
                styles.segmentBtn,
                activeView === 'month' && [styles.segmentBtnActive, softCard],
              ]}
              onPress={() => setActiveView('month')}
            >
              <CalendarIcon size={16} color={activeView === 'month' ? colors.text : colors.textMuted} />
              <Text
                style={[
                  styles.segmentText,
                  { color: activeView === 'month' ? colors.text : colors.textMuted },
                  activeView === 'month' && styles.segmentTextActive,
                ]}
              >
                Month
              </Text>
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button"
              style={[
                styles.segmentBtn,
                activeView === 'deadlines' && [styles.segmentBtnActive, softCard],
              ]}
              onPress={() => setActiveView('deadlines')}
            >
              <ListFilter size={16} color={activeView === 'deadlines' ? colors.text : colors.textMuted} />
              <Text
                style={[
                  styles.segmentText,
                  { color: activeView === 'deadlines' ? colors.text : colors.textMuted },
                  activeView === 'deadlines' && styles.segmentTextActive,
                ]}
              >
                Deadlines
              </Text>
              {activeDeadlinesCount > 0 && (
                <View style={[styles.tabBadge, { backgroundColor: colors.peach }]}>
                  <Text style={[styles.tabBadgeText, { color: colors.peachText }]}>{activeDeadlinesCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* ═══════════════ MONTH VIEW ═══════════════ */}
          {activeView === 'month' && (
            <>
              {/* Month Calendar Card */}
              <View style={[styles.calendarCard, softCard]}>
                {loading && events.length === 0 ? (
                  <View style={{ padding: 40, alignItems: 'center' }}>
                    <LogoSpinner size="large" color={colors.primary} />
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
                              <TouchableOpacity accessibilityRole="button"
                                key={`day-${dIndex}`}
                                onPress={() => handleDayPress(dayNum)}
                                style={[
                                  styles.dayCell,
                                  isSelected && [styles.dayCellSelected, { backgroundColor: colors.text }],
                                  isToday && !isSelected && { backgroundColor: colors.lavender },
                                ]}
                                activeOpacity={0.8}
                              >
                                <Text
                                  style={[
                                    styles.dayCellText,
                                    { color: colors.text },
                                    isSelected && [styles.dayCellTextSelected, { color: colors.card }],
                                    isToday && !isSelected && { color: colors.lavenderText, fontWeight: '600' },
                                  ]}
                                >
                                  {dayNum}
                                </Text>
                                {hasEvent && (
                                  <View
                                    style={[
                                      styles.eventDot,
                                      { backgroundColor: colors.peachText },
                                      isSelected && { backgroundColor: colors.card },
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
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    {`${monthNames[selectedDate.getMonth()]} ${selectedDate.getDate()}, ${selectedDate.getFullYear()}`}
                  </Text>
                </View>
                <Text style={[styles.countBadge, { backgroundColor: fill, color: colors.textSecondary }]}>
                  {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'event' : 'events'}
                </Text>
              </View>

              {/* Events List for Selected Day */}
              {!hasJoinedClass ? (
                <View style={[styles.emptyCard, { backgroundColor: colors.lavender }]}>
                  <GraduationCap size={30} color={colors.lavenderText} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>Nothing synced yet</Text>
                  <Text style={[styles.emptySub, { color: colors.lavenderText }]}>
                    Enter your class code to bring in exams, assignments and deadlines.
                  </Text>
                  <TouchableOpacity accessibilityRole="button"
                    style={[styles.pillBtn, { backgroundColor: colors.primary }]}
                    onPress={() => setClassModalVisible(true)}
                  >
                    <KeyRound size={15} color={colors.onPrimary} style={{ marginRight: 8 }} />
                    <Text style={[styles.pillBtnText, { color: colors.onPrimary }]}>Enter class code</Text>
                  </TouchableOpacity>
                </View>
              ) : selectedDayEvents.length === 0 ? (
                <View style={[styles.emptyCard, softCard]}>
                  <CheckCircle2 size={30} color={colors.mintText} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>Nothing due today</Text>
                  <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                    A free day. Use it for gentle review or a break.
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
              <View style={[styles.searchBar, softCard]}>
                <Search size={18} color={colors.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: colors.text }]}
                  placeholder="Search exams, assignments, courses..."
                  placeholderTextColor={colors.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => setSearchQuery('')}>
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
                      <TouchableOpacity accessibilityRole="button"
                        key={filter}
                        onPress={() => setSelectedDeadlineFilter(filter)}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? colors.text : colors.card,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            { color: active ? colors.card : colors.textSecondary },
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
                <View style={[styles.emptyCard, softCard]}>
                  <CheckCircle2 size={30} color={colors.mintText} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>All clear</Text>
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
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add"
          style={[styles.fab, { bottom: Math.max(insets.bottom, 12) + 148, backgroundColor: colors.primary }]}
          activeOpacity={0.85}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setIsAddModalOpen(true);
          }}
        >
          <Plus size={24} color={colors.onPrimary} strokeWidth={2.2} />
        </TouchableOpacity>
      )}

      <NewEventSheet
        visible={isAddModalOpen}
        initialDate={selectedDate}
        courses={courses}
        types={eventTypeOptions}
        saving={savingEvent}
        onClose={() => setIsAddModalOpen(false)}
        onSave={handleAddEvent}
      />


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
                  icon: <Trash2 size={19} color={colors.danger} />,
                  onPress: async () => {
                    const id = pendingDeleteEventId;
                    await cancelDeadlineRemindersForEvent(id);
                    const { error } = await supabase.from('calendar_events').delete().eq('id', id);
                    if (error) {
                      toast.fromAlert('Error', error.message);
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
          <TouchableOpacity accessibilityRole="button"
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
            transform: [{ translateX }],
          },
          item.completed && { backgroundColor: isDarkMode ? colors.card : '#fafafb' },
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
          <TouchableOpacity accessibilityRole="button"
            onPress={() => onToggleComplete(item.id)}
            style={styles.checkboxContainer}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.checkbox,
                { borderColor: isDarkMode ? '#3f3f46' : '#d4d4dc' },
                item.completed && [styles.checkboxChecked, { backgroundColor: colors.mint }],
              ]}
            >
              {item.completed && <CheckCircle2 size={18} color={colors.mintText} />}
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
                <View style={[styles.eventTypeTag, { backgroundColor: softFill(isDarkMode) }]}>
                  <Text style={[styles.eventTypeTagText, { color: colors.textSecondary }]}>{item.event_type}</Text>
                </View>
              </View>

              {/* Live Countdown Badge */}
              <View
                style={[
                  styles.countdownBadge,
                  {
                    backgroundColor: isDarkMode ? `${item.badgeColor}20` : item.badgeBg,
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
                <Clock size={12} color={isPassed && !item.completed ? colors.danger : colors.textMuted} />
                <Text
                  style={[
                    styles.timeText,
                    { color: colors.textSecondary },
                    isPassed && !item.completed && { color: colors.danger },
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
