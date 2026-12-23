import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { PopModal, PopCard } from '../../components/common/PopModal';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  MapPin,
  Clock,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  FileText,
  X,
  User,
  ChevronRight,
  Edit3,
  GraduationCap,
  KeyRound,
} from 'lucide-react-native';
import { ClassAccessModal } from '../../components/common/ClassAccessModal';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { useTheme, softCardStyle, softFill } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { safeStorage } from '../../lib/storage';
import {
  ClassItem,
  DayGroup,
  getDynamicWeekInfo,
  enrichClassesWithStatus,
} from '../../lib/timetable-engine';
import { syncTodayClassReminders } from '../../lib/deadlines-engine';
import { safeJsonParse } from '../../lib/safe-json';
import { styles } from '../../styles/timetable.styles';

import { PressableScale } from '../../components/common/PressableScale';
const weekInfo = getDynamicWeekInfo();

const initialTimetableData: DayGroup[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((dayCode) => ({
  day: dayCode,
  date: weekInfo.dayDateMap[dayCode].date,
  monthName: weekInfo.dayDateMap[dayCode].monthName,
  isToday: weekInfo.dayDateMap[dayCode].isToday,
  classes: [],
}));

// ─── Query function (with instant offline cache persistence) ───────────────

async function fetchTimetableData(): Promise<DayGroup[]> {
  const dynamicWeek = getDynamicWeekInfo();
  const { data, error } = await supabase
    .from('timetable_events')
    .select('*, courses(title, instructor, accent_color)')
    .order('start_time', { ascending: true });

  if (error) throw error;

  const eventsList = data || [];
  const days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const result: DayGroup[] = days.map((dayCode) => {
    const dayMeta = dynamicWeek.dayDateMap[dayCode] || { date: '01', isToday: false, monthName: 'AUG' };
    const dayEvents = eventsList.filter((e: any) => e.day_of_week === dayCode);
    const classes: ClassItem[] = dayEvents.map((e: any) => {
      let title = e.courses?.title || 'Class';
      let location = e.venue || 'TBA';
      let instructor = e.courses?.instructor || '';

      if (e.venue && e.venue.includes(' • ')) {
        const parts = e.venue.split(' • ');
        title = parts[0];
        location = parts[1];
        if (parts[2]) instructor = parts[2];
      }

      return {
        id: e.id,
        title,
        time: `${e.start_time} → ${e.end_time}`,
        startTime: e.start_time || '',
        endTime: e.end_time || '',
        location,
        color: e.courses?.accent_color || '#171717',
        type: e.class_type || 'Lecture',
      };
    });
    return {
      day: dayCode,
      date: dayMeta.date,
      monthName: dayMeta.monthName,
      isToday: dayMeta.isToday,
      classes,
    };
  });

  // Save to offline storage
  safeStorage.setItem('@lecta_timetable_cache', JSON.stringify(result)).catch(() => {});

  return result;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function TimetableScreen() {
  const [selectedDate, setSelectedDate] = useState(weekInfo.todayDateStr);
  const [attendedMap, setAttendedMap] = useState<Record<string, boolean>>({});
  const [selectedClass, setSelectedClass] = useState<ClassItem | null>(null);
  const { role, user } = useAuth();
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const hasJoinedClass = !!(user?.user_metadata?.cohort_code || user?.user_metadata?.class_joined);
  const [classModalVisible, setClassModalVisible] = useState(false);

  // 1. Instant Cache Hydration on Mount for zero waiting time
  useEffect(() => {
    (async () => {
      try {
        if (!hasJoinedClass) return;
        const cached = await safeStorage.getItem('@lecta_timetable_cache');
        if (cached) {
          const parsed = safeJsonParse(cached, null as any);
          if (Array.isArray(parsed) && parsed.length > 0) {
            queryClient.setQueryData(['timetable', hasJoinedClass], parsed);
          }
        }
      } catch (_) {}
    })();
  }, [queryClient, hasJoinedClass]);

  // 2. Load Attendance State for Current Date
  const loadAttendance = useCallback(async (dateStr: string) => {
    try {
      const stored = await safeStorage.getItem(`@lecta_attendance_${dateStr}`);
      if (stored) {
        setAttendedMap(safeJsonParse(stored, {}));
      } else {
        setAttendedMap({});
      }
    } catch (_) {
      setAttendedMap({});
    }
  }, []);

  useEffect(() => {
    loadAttendance(selectedDate);
  }, [selectedDate, loadAttendance]);

  const { data: timetableData = initialTimetableData, refetch } = useQuery({
    queryKey: ['timetable', hasJoinedClass],
    queryFn: () => (hasJoinedClass ? fetchTimetableData() : Promise.resolve(initialTimetableData)),
    enabled: hasJoinedClass,
    staleTime: 1000 * 60 * 3,
  });

  // Toggle Attendance Handler
  const handleToggleAttendance = useCallback(
    async (classId: string) => {
      setAttendedMap((prev) => {
        const next = { ...prev, [classId]: !prev[classId] };
        safeStorage.setItem(`@lecta_attendance_${selectedDate}`, JSON.stringify(next)).catch(() => {});
        return next;
      });
      if (selectedClass && selectedClass.id === classId) {
        setSelectedClass((prev) => (prev ? { ...prev, isAttended: !prev.isAttended } : null));
      }
    },
    [selectedDate, selectedClass]
  );

  // Filter for the selected day and enrich with live status + conflict detection
  const currentDayGroup = useMemo(() => {
    const raw = timetableData.find((d) => d.date === selectedDate);
    if (!raw) return null;
    const enrichedClasses = enrichClassesWithStatus(raw.classes, raw.isToday, attendedMap);
    const attendedCount = enrichedClasses.filter((c) => c.isAttended).length;
    return {
      ...raw,
      classes: enrichedClasses,
      attendedCount,
      totalClasses: enrichedClasses.length,
    };
  }, [timetableData, selectedDate, attendedMap]);

  // Today's classes as a stable string, so reminders re-sync only when the classes
  // themselves change, not on every cache hydration, refetch or attendance toggle.
  const todayReminderKey = useMemo(() => {
    const todayGroup = timetableData.find((d) => d.isToday);
    if (!todayGroup || todayGroup.classes.length === 0) return '[]';
    const enrichedToday = enrichClassesWithStatus(todayGroup.classes, true, {});
    return JSON.stringify(
      enrichedToday.map((cls) => ({
        id: cls.id,
        title: cls.title,
        venue: cls.location,
        startTime: cls.startTime,
        startMinutes: cls.startMinutes,
      }))
    );
  }, [timetableData]);

  // Keep exactly one 15-minute reminder per class today. The sync is idempotent
  // (stable identifiers, stale ones cancelled), so re-running it never stacks reminders.
  // An empty list (e.g. after leaving a class) cancels any leftover class reminders.
  useEffect(() => {
    syncTodayClassReminders(safeJsonParse(todayReminderKey, [])).catch(() => {});
  }, [todayReminderKey]);

  const softCard = softCardStyle(colors, isDarkMode);
  const fill = softFill(isDarkMode);
  
  return (
    <View style={[styles.pageContainer, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />

      {/* ─── Top White Cut Header (NOV across to Thu, Nov & TODAY) ────────── */}
      <View
        style={[
          styles.topHeaderCut,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top + 10,
          },
        ]}
      >
        <View style={styles.monthHeader}>
          <Calendar size={17} color={colors.textSecondary} />
          <Text style={[styles.monthText, { color: colors.textSecondary }]}>
            {weekInfo.monthYearLabel.split(' ')[0].slice(0, 3).toUpperCase()}
          </Text>
        </View>

        <View style={styles.topHeaderRight}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.daySectionTitle, { color: colors.text }]}>
              {currentDayGroup
                ? `${currentDayGroup.day.charAt(0)}${currentDayGroup.day.slice(1).toLowerCase()}, ${currentDayGroup.monthName.charAt(0)}${currentDayGroup.monthName.slice(1).toLowerCase()} ${Number(currentDayGroup.date)}`
                : ''}
            </Text>
            {currentDayGroup && currentDayGroup.totalClasses > 0 && (
              <Text style={[styles.progressSubtitle, { color: colors.textSecondary }]}>
                {currentDayGroup.attendedCount} of {currentDayGroup.totalClasses} attended
              </Text>
            )}
          </View>

          {currentDayGroup?.isToday && (
            <View style={[styles.todayBadge, { backgroundColor: colors.lavender }]}>
              <Text style={[styles.todayBadgeText, { color: colors.lavenderText }]}>Today</Text>
            </View>
          )}
        </View>
      </View>

      {/* ─── Middle Split Section (Lecture Days Pill + Classes) ───────────── */}
      <View style={styles.splitLayout}>
        {/* Left Floating Lecture Days Pill */}
        <View
          style={[
            styles.sidebarPill,
            softCard,
            {
              marginBottom: Math.max(insets.bottom, 12) + 84,
            },
          ]}
        >
          {/* Vertical Day Selector */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sidebarScroll}>
            {timetableData.map((dayGroup) => {
              const isSelected = selectedDate === dayGroup.date;
              const hasClasses = dayGroup.classes.length > 0;

              return (
                <TouchableOpacity accessibilityRole="button"
                  key={dayGroup.day}
                  style={[styles.dayPill, isSelected && { backgroundColor: colors.lavender }]}
                  activeOpacity={0.8}
                  onPress={() => setSelectedDate(dayGroup.date)}
                >
                  <Text
                    style={[
                      styles.dayName,
                      { color: isSelected ? colors.lavenderText : colors.textMuted },
                    ]}
                  >
                    {dayGroup.day}
                  </Text>
                  <Text
                    style={[
                      styles.dateNumber,
                      { color: isSelected ? colors.text : colors.textSecondary },
                    ]}
                  >
                    {dayGroup.date}
                  </Text>

                  {/* Dots indicator: has classes or today */}
                  <View style={styles.dotRow}>
                    {dayGroup.isToday && <View style={[styles.todayIndicatorDot, { backgroundColor: colors.peachText }]} />}
                    {hasClasses && (
                      <View
                        style={[
                          styles.classIndicatorDot,
                          { backgroundColor: isSelected ? colors.lavenderText : colors.textMuted },
                        ]}
                      />
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Right Main Content Area */}
        <View style={[styles.mainContent, { backgroundColor: colors.background }]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            style={styles.eventsScrollView}
            contentContainerStyle={[
              styles.eventsContent,
              { paddingBottom: Math.max(insets.bottom, 12) + 150 },
            ]}
          >
            {currentDayGroup ? (
              <View style={styles.daySection}>
                {/* Attendance Progress Bar */}
                {currentDayGroup.totalClasses > 0 && (
                  <View style={[styles.progressBarBg, { backgroundColor: fill }]}>
                    <View
                      style={[
                        styles.progressBarFill,
                        {
                          width: `${Math.round(
                            (currentDayGroup.attendedCount / currentDayGroup.totalClasses) * 100
                          )}%`,
                          backgroundColor: colors.mintText,
                        },
                      ]}
                    />
                  </View>
                )}

              {/* Class List */}
              {!hasJoinedClass ? (
                <View style={[styles.emptyDay, styles.emptyDayCard, { backgroundColor: colors.lavender }]}>
                  <GraduationCap size={30} color={colors.lavenderText} style={{ marginBottom: 12 }} />
                  <Text style={[styles.emptyDayText, { color: colors.text }]}>Your week, at a glance</Text>
                  <Text style={[styles.emptyDaySub, { color: colors.lavenderText }]}>
                    Enter the class code from your Course Rep to see your lecture schedule.
                  </Text>
                  <TouchableOpacity accessibilityRole="button"
                    style={[styles.pillBtn, { backgroundColor: colors.primary }]}
                    onPress={() => setClassModalVisible(true)}
                  >
                    <KeyRound size={15} color={colors.onPrimary} style={{ marginRight: 8 }} />
                    <Text style={[styles.pillBtnText, { color: colors.onPrimary }]}>Enter class code</Text>
                  </TouchableOpacity>
                </View>
              ) : currentDayGroup.classes.length === 0 ? (
                <View style={styles.emptyDay}>
                  <Text style={styles.emptyDayIcon}>☁️</Text>
                  <Text style={[styles.emptyDayText, { color: colors.text }]}>A quiet day</Text>
                  <Text style={[styles.emptyDaySub, { color: colors.textSecondary }]}>
                    No classes scheduled. Rest, revise, or go at your own pace.
                  </Text>
                </View>
              ) : (
                <View style={styles.classList}>
                  {currentDayGroup.classes.map((cls, idx) => {
                    const isOngoing = cls.status === 'ongoing';
                    const isNextUp = cls.status === 'next_up';
                    const isAttended = cls.isAttended;
                    const hasConflict = !!cls.conflictWith;

                    return (
                      <PressableScale accessibilityRole="button"
                        key={cls.id ? `${cls.id}-${idx}` : `class-${idx}`}
                        style={[
                          styles.classCard,
                          softCard,
                          isAttended && { opacity: 0.7 },
                        ]}
                        activeOpacity={0.85}
                        onPress={() => setSelectedClass(cls)}
                      >
                        {/* Vertical Accent Color Bar */}
                        <View style={[styles.colorBar, { backgroundColor: cls.color }]} />

                        {/* Class Details */}
                        <View style={styles.classDetails}>
                          <View style={styles.cardTopRow}>
                            <Text
                              style={[
                                styles.classTitle,
                                { color: colors.text },
                                isAttended && styles.titleAttended,
                              ]}
                              numberOfLines={1}
                            >
                              {cls.title}
                            </Text>

                            {/* Status Chip */}
                            {isOngoing ? (
                              <View style={[styles.statusChip, { backgroundColor: colors.mint }]}>
                                <View style={[styles.pulseDot, { backgroundColor: colors.mintText }]} />
                                <Text style={[styles.statusTextOngoing, { color: colors.mintText }]}>
                                  {cls.statusLabel || 'Ongoing'}
                                </Text>
                              </View>
                            ) : isNextUp ? (
                              <View style={[styles.statusChip, { backgroundColor: colors.peach }]}>
                                <Text style={[styles.statusTextNextUp, { color: colors.peachText }]}>
                                  {cls.statusLabel || 'Next Up'}
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          {/* Time & Location */}
                          <View style={styles.metaRow}>
                            <Clock size={12} color={colors.textSecondary} />
                            <Text style={[styles.classTime, { color: colors.textSecondary }]}>
                              {cls.time}
                            </Text>
                          </View>

                          <View style={styles.metaRow}>
                            <MapPin size={12} color={colors.textMuted} />
                            <Text style={[styles.classLocation, { color: colors.textMuted }]} numberOfLines={1}>
                              {cls.location}
                            </Text>
                          </View>

                          {/* Conflict Alert Banner */}
                          {hasConflict && (
                            <View style={[styles.conflictBanner, { backgroundColor: colors.peach }]}>
                              <AlertTriangle size={12} color={colors.peachText} />
                              <Text style={[styles.conflictText, { color: colors.peachText }]} numberOfLines={1}>
                                Time conflict with {cls.conflictWith}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Attendance Toggle Checkbox */}
                        <TouchableOpacity accessibilityRole="button"
                          style={[
                            styles.attendanceBtn,
                            isAttended && [styles.attendanceBtnChecked, { backgroundColor: colors.mint }],
                          ]}
                          onPress={() => handleToggleAttendance(cls.id)}
                          activeOpacity={0.7}
                        >
                          <CheckCircle2
                            size={20}
                            color={isAttended ? colors.mintText : colors.textMuted}
                          />
                        </TouchableOpacity>
                      </PressableScale>
                    );
                  })}
                </View>
              )}
            </View>
          ) : null}
          </ScrollView>
        </View>
      </View>

      {/* Floating Add Class Button (Reps Only) */}
      {role === 'rep' && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add"
          style={[
            styles.fabBtn,
            {
              bottom: Math.max(insets.bottom, 12) + 148,
              backgroundColor: colors.primary,
            },
          ]}
          activeOpacity={0.85}
          onPress={() => router.push('/edit-timetable')}
        >
          <Plus size={24} color={colors.onPrimary} strokeWidth={2.2} />
        </TouchableOpacity>
      )}

      {/* ─── Class Details Bottom Sheet Modal ─────────────────────────────── */}
      <PopModal
        visible={!!selectedClass}
        onRequestClose={() => setSelectedClass(null)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity accessibilityRole="button"
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setSelectedClass(null)}
          />
          {selectedClass && (
            <PopCard style={[styles.modalSheet, { backgroundColor: colors.card }]}>
              {/* Drag Handle */}
              <View style={[styles.modalHandle, { backgroundColor: colors.cardBorder }]} />

              {/* Modal Header */}
              <View style={styles.modalHeader}>
                <View style={styles.modalTitleWrap}>
                  <View style={[styles.modalColorDot, { backgroundColor: selectedClass.color }]} />
                  <Text style={[styles.modalTitle, { color: colors.text }]} numberOfLines={2}>
                    {selectedClass.title}
                  </Text>
                </View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
                  style={styles.modalCloseBtn}
                  onPress={() => setSelectedClass(null)}
                >
                  <X size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              {/* Status and Type Pills */}
              <View style={styles.modalPillRow}>
                <View style={[styles.typePill, { backgroundColor: selectedClass.color + '20' }]}>
                  <Text style={[styles.typePillText, { color: selectedClass.color }]}>
                    {selectedClass.type}
                  </Text>
                </View>

                {selectedClass.status === 'ongoing' && (
                  <View style={[styles.statusChip, { backgroundColor: colors.mint }]}>
                    <View style={[styles.pulseDot, { backgroundColor: colors.mintText }]} />
                    <Text style={[styles.statusTextOngoing, { color: colors.mintText }]}>Happening now</Text>
                  </View>
                )}

                {selectedClass.isAttended && (
                  <View style={[styles.statusChip, { backgroundColor: colors.mint }]}>
                    <Text style={[styles.statusTextAttended, { color: colors.mintText }]}>Attended ✓</Text>
                  </View>
                )}
              </View>

              {/* Details List */}
              <View style={[styles.modalDetailsBox, { backgroundColor: fill }]}>
                <View style={styles.modalDetailRow}>
                  <Clock size={16} color={colors.lavenderText} />
                  <Text style={[styles.modalDetailText, { color: colors.text }]}>
                    {selectedClass.time}
                  </Text>
                </View>

                <View style={[styles.modalDetailDivider, { backgroundColor: colors.cardBorder }]} />

                <View style={styles.modalDetailRow}>
                  <MapPin size={16} color={colors.peachText} />
                  <Text style={[styles.modalDetailText, { color: colors.text }]}>
                    {selectedClass.location || 'Location TBA'}
                  </Text>
                </View>
              </View>

              {/* Conflict Alert if any */}
              {selectedClass.conflictWith && (
                <View style={[styles.modalConflictCard, { backgroundColor: colors.peach }]}>
                  <AlertTriangle size={16} color={colors.peachText} />
                  <Text style={[styles.modalConflictText, { color: colors.peachText }]}>
                    Warning: This class overlaps with {selectedClass.conflictWith}.
                  </Text>
                </View>
              )}

              {/* Action Buttons */}
              <View style={styles.modalActionCol}>
                <TouchableOpacity accessibilityRole="button"
                  style={[
                    styles.primaryModalBtn,
                    selectedClass.isAttended
                      ? { backgroundColor: colors.mint }
                      : { backgroundColor: colors.primary },
                  ]}
                  onPress={() => handleToggleAttendance(selectedClass.id)}
                  activeOpacity={0.8}
                >
                  <CheckCircle2 size={18} color={selectedClass.isAttended ? colors.mintText : colors.onPrimary} style={{ marginRight: 8 }} />
                  <Text style={[styles.primaryModalBtnText, { color: selectedClass.isAttended ? colors.mintText : colors.onPrimary }]}>
                    {selectedClass.isAttended ? 'Attended ✓' : 'Mark as attended'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity accessibilityRole="button"
                  style={[
                    styles.secondaryModalBtn,
                    { backgroundColor: fill },
                  ]}
                  onPress={() => {
                    setSelectedClass(null);
                    router.push('/documents');
                  }}
                  activeOpacity={0.8}
                >
                  <FileText size={16} color={colors.text} style={{ marginRight: 8 }} />
                  <Text style={[styles.secondaryModalBtnText, { color: colors.text }]}>
                    Course materials
                  </Text>
                  <ChevronRight size={16} color={colors.textMuted} style={{ marginLeft: 'auto' }} />
                </TouchableOpacity>

                {role === 'rep' && (
                  <TouchableOpacity accessibilityRole="button"
                    style={[
                      styles.secondaryModalBtn,
                      { backgroundColor: colors.lavender },
                    ]}
                    onPress={() => {
                      const classIdToEdit = selectedClass.id;
                      setSelectedClass(null);
                      router.push({
                        pathname: '/edit-timetable',
                        params: { editId: classIdToEdit },
                      });
                    }}
                    activeOpacity={0.8}
                  >
                    <Edit3 size={16} color={colors.lavenderText} style={{ marginRight: 8 }} />
                    <Text style={[styles.secondaryModalBtnText, { color: colors.lavenderText }]}>
                      Edit class
                    </Text>
                    <ChevronRight size={16} color={colors.lavenderText} style={{ marginLeft: 'auto' }} />
                  </TouchableOpacity>
                )}
              </View>
            </PopCard>
          )}
        </View>
      </PopModal>

      {/* Class Access Code Modal for Instant Enrollment */}
      <ClassAccessModal
        visible={classModalVisible}
        onClose={() => setClassModalVisible(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['timetable'] });
        }}
        userId={user?.id}
      />
    </View>
  );
}
