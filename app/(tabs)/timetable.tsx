import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Modal,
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
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { safeStorage } from '../../lib/storage';
import {
  ClassItem,
  DayGroup,
  getDynamicWeekInfo,
  enrichClassesWithStatus,
} from '../../lib/timetable-engine';
import { scheduleClassReminder } from '../../lib/deadlines-engine';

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
        color: e.courses?.accent_color || '#2563eb',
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
          const parsed = JSON.parse(cached);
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
        setAttendedMap(JSON.parse(stored));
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

  // Schedule 15-minute advance reminder for today's upcoming lectures
  useEffect(() => {
    const todayGroup = timetableData.find((d) => d.isToday);
    if (todayGroup && todayGroup.classes.length > 0) {
      const enrichedToday = enrichClassesWithStatus(todayGroup.classes, true, attendedMap);
      for (const cls of enrichedToday) {
        if (cls.status === 'next_up' || cls.status === 'upcoming') {
          scheduleClassReminder({
            id: cls.id,
            title: cls.title,
            venue: cls.location,
            startTime: cls.startTime,
            startMinutes: cls.startMinutes,
          }).catch(() => {});
        }
      }
    }
  }, [timetableData, attendedMap]);

  const cutBg = isDarkMode ? colors.background : '#ffffff';
  const monoBorder = isDarkMode ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.2)';

  return (
    <View style={[styles.pageContainer, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />

      {/* ─── Top White Cut Header (NOV across to Thu, Nov & TODAY) ────────── */}
      <View
        style={[
          styles.topHeaderCut,
          {
            backgroundColor: cutBg,
            paddingTop: insets.top + 10,
          },
        ]}
      >
        <View style={styles.monthHeader}>
          <Calendar size={18} color={colors.text} />
          <Text style={[styles.monthText, { color: colors.text }]}>
            {weekInfo.monthYearLabel.split(' ')[0].slice(0, 3).toUpperCase()}
          </Text>
        </View>

        <View style={styles.topHeaderRight}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.daySectionTitle, { color: colors.text }]}>
              {currentDayGroup
                ? `${currentDayGroup.day}, ${currentDayGroup.monthName} ${currentDayGroup.date}`
                : ''}
            </Text>
            {currentDayGroup && currentDayGroup.totalClasses > 0 && (
              <Text style={[styles.progressSubtitle, { color: colors.textSecondary }]}>
                {currentDayGroup.attendedCount} of {currentDayGroup.totalClasses} lectures attended
              </Text>
            )}
          </View>

          {currentDayGroup?.isToday && (
            <View style={[styles.todayBadge, { backgroundColor: '#eff6ff', borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
              <Text style={[styles.todayBadgeText, { color: '#1e40af' }]}>TODAY</Text>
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
            {
              backgroundColor: colors.primary,
              shadowColor: colors.primary,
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
                <TouchableOpacity
                  key={dayGroup.day}
                  style={[styles.dayPill, isSelected && styles.dayPillActive]}
                  activeOpacity={0.8}
                  onPress={() => setSelectedDate(dayGroup.date)}
                >
                  <Text
                    style={[
                      styles.dayName,
                      { color: isSelected ? colors.primary : 'rgba(255, 255, 255, 0.85)' },
                    ]}
                  >
                    {dayGroup.day}
                  </Text>
                  <Text
                    style={[
                      styles.dateNumber,
                      { color: isSelected ? colors.primary : '#ffffff' },
                    ]}
                  >
                    {dayGroup.date}
                  </Text>

                  {/* Dots indicator: has classes or today */}
                  <View style={styles.dotRow}>
                    {dayGroup.isToday && <View style={styles.todayIndicatorDot} />}
                    {hasClasses && (
                      <View
                        style={[
                          styles.classIndicatorDot,
                          isSelected && { backgroundColor: colors.primary },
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
                  <View style={[styles.progressBarBg, { backgroundColor: colors.cardBorder }]}>
                    <View
                      style={[
                        styles.progressBarFill,
                        {
                          width: `${Math.round(
                            (currentDayGroup.attendedCount / currentDayGroup.totalClasses) * 100
                          )}%`,
                          backgroundColor: '#10b981',
                        },
                      ]}
                    />
                  </View>
                )}

              {/* Class List */}
              {!hasJoinedClass ? (
                <View style={styles.emptyDay}>
                  <GraduationCap size={44} color={colors.primary} style={{ marginBottom: 10 }} />
                  <Text style={[styles.emptyDayText, { color: colors.text }]}>No Classroom Joined</Text>
                  <Text style={[styles.emptyDaySub, { color: colors.textSecondary }]}>
                    Your timetable is currently empty. Enter the access code from your Course Rep to access your lecture schedule.
                  </Text>
                  <TouchableOpacity
                    style={{
                      marginTop: 16,
                      backgroundColor: colors.primary,
                      paddingHorizontal: 20,
                      paddingVertical: 12,
                      borderRadius: 14,
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                    onPress={() => setClassModalVisible(true)}
                  >
                    <KeyRound size={16} color="#ffffff" style={{ marginRight: 8 }} />
                    <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13.5 }}>Enter Class Access Code</Text>
                  </TouchableOpacity>
                </View>
              ) : currentDayGroup.classes.length === 0 ? (
                <View style={styles.emptyDay}>
                  <Text style={styles.emptyDayIcon}>☕</Text>
                  <Text style={[styles.emptyDayText, { color: colors.text }]}>No classes scheduled</Text>
                  <Text style={[styles.emptyDaySub, { color: colors.textSecondary }]}>
                    Take this time to study, revise notes, or take a break!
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
                      <TouchableOpacity
                        key={cls.id ? `${cls.id}-${idx}` : `class-${idx}`}
                        style={[
                          styles.classCard,
                          {
                            backgroundColor: colors.card,
                            borderColor: monoBorder,
                            borderWidth: StyleSheet.hairlineWidth,
                          },
                          isAttended && { opacity: 0.85 },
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
                              <View style={[styles.statusChip, styles.statusChipOngoing, { borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
                                <View style={styles.pulseDot} />
                                <Text style={styles.statusTextOngoing}>
                                  {cls.statusLabel || 'Ongoing'}
                                </Text>
                              </View>
                            ) : isNextUp ? (
                              <View style={[styles.statusChip, styles.statusChipNextUp, { borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
                                <Text style={styles.statusTextNextUp}>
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
                            <View style={[styles.conflictBanner, { borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
                              <AlertTriangle size={12} color="#b45309" />
                              <Text style={styles.conflictText} numberOfLines={1}>
                                Time conflict with {cls.conflictWith}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Attendance Toggle Checkbox */}
                        <TouchableOpacity
                          style={[
                            styles.attendanceBtn,
                            isAttended && styles.attendanceBtnChecked,
                          ]}
                          onPress={() => handleToggleAttendance(cls.id)}
                          activeOpacity={0.7}
                        >
                          <CheckCircle2
                            size={20}
                            color={isAttended ? '#ffffff' : colors.textMuted}
                          />
                        </TouchableOpacity>
                      </TouchableOpacity>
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
        <TouchableOpacity
          style={[
            styles.fabBtn,
            {
              bottom: Math.max(insets.bottom, 12) + 148,
              backgroundColor: '#ffffff',
              borderColor: monoBorder,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
          activeOpacity={0.85}
          onPress={() => router.push('/edit-timetable')}
        >
          <Plus size={26} color="#0f172a" strokeWidth={2.5} />
        </TouchableOpacity>
      )}

      {/* ─── Class Details Bottom Sheet Modal ─────────────────────────────── */}
      <Modal
        visible={!!selectedClass}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedClass(null)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setSelectedClass(null)}
          />
          {selectedClass && (
            <View style={[styles.modalSheet, { backgroundColor: colors.card, borderTopColor: monoBorder, borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0 }]}>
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
                <TouchableOpacity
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
                  <View style={[styles.statusChip, styles.statusChipOngoing, { borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
                    <View style={styles.pulseDot} />
                    <Text style={styles.statusTextOngoing}>Ongoing Right Now</Text>
                  </View>
                )}

                {selectedClass.isAttended && (
                  <View style={[styles.statusChip, styles.statusChipAttended, { borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
                    <Text style={styles.statusTextAttended}>Attended ✓</Text>
                  </View>
                )}
              </View>

              {/* Details List */}
              <View style={[styles.modalDetailsBox, { borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
                <View style={styles.modalDetailRow}>
                  <Clock size={16} color={colors.primary} />
                  <Text style={[styles.modalDetailText, { color: colors.text }]}>
                    {selectedClass.time}
                  </Text>
                </View>

                <View style={[styles.modalDetailDivider, { backgroundColor: colors.cardBorder }]} />

                <View style={styles.modalDetailRow}>
                  <MapPin size={16} color="#ef4444" />
                  <Text style={[styles.modalDetailText, { color: colors.text }]}>
                    {selectedClass.location || 'Location TBA'}
                  </Text>
                </View>
              </View>

              {/* Conflict Alert if any */}
              {selectedClass.conflictWith && (
                <View style={[styles.modalConflictCard, { borderColor: monoBorder, borderWidth: StyleSheet.hairlineWidth }]}>
                  <AlertTriangle size={16} color="#b45309" />
                  <Text style={styles.modalConflictText}>
                    Warning: This class overlaps with {selectedClass.conflictWith}.
                  </Text>
                </View>
              )}

              {/* Action Buttons */}
              <View style={styles.modalActionCol}>
                <TouchableOpacity
                  style={[
                    styles.primaryModalBtn,
                    selectedClass.isAttended
                      ? { backgroundColor: '#10b981' }
                      : { backgroundColor: colors.primary },
                  ]}
                  onPress={() => handleToggleAttendance(selectedClass.id)}
                  activeOpacity={0.8}
                >
                  <CheckCircle2 size={18} color="#ffffff" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryModalBtnText}>
                    {selectedClass.isAttended ? 'Marked as Attended ✓' : 'Mark as Attended'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.secondaryModalBtn,
                    { backgroundColor: isDarkMode ? '#1a1a1a' : '#f1f5f9' },
                  ]}
                  onPress={() => {
                    setSelectedClass(null);
                    router.push('/documents');
                  }}
                  activeOpacity={0.8}
                >
                  <FileText size={16} color={colors.text} style={{ marginRight: 8 }} />
                  <Text style={[styles.secondaryModalBtnText, { color: colors.text }]}>
                    View Course Materials
                  </Text>
                  <ChevronRight size={16} color={colors.textMuted} style={{ marginLeft: 'auto' }} />
                </TouchableOpacity>

                {role === 'rep' && (
                  <TouchableOpacity
                    style={[
                      styles.secondaryModalBtn,
                      { backgroundColor: isDarkMode ? '#1e293b' : '#eff6ff' },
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
                    <Edit3 size={16} color={colors.primary} style={{ marginRight: 8 }} />
                    <Text style={[styles.secondaryModalBtnText, { color: colors.primary }]}>
                      Edit Class
                    </Text>
                    <ChevronRight size={16} color={colors.primary} style={{ marginLeft: 'auto' }} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        </View>
      </Modal>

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

const styles = StyleSheet.create({
  pageContainer: {
    flex: 1,
  },
  topHeaderCut: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 12,
  },
  monthHeader: {
    width: 98,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  monthText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  topHeaderRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 18,
    paddingLeft: 8,
  },
  splitLayout: {
    flex: 1,
    flexDirection: 'row',
  },

  /* Left Floating Lecture Days Pill */
  sidebarPill: {
    width: 74,
    marginLeft: 12,
    marginTop: 12,
    borderRadius: 37,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    paddingVertical: 10,
    overflow: 'hidden',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  sidebarScroll: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  dayPill: {
    width: 58,
    height: 68,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  dayPillActive: {
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  dayName: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  dateNumber: {
    fontSize: 20,
    fontWeight: '800',
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
  },
  todayIndicatorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#fbbf24',
  },
  classIndicatorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#ffffff',
  },

  /* Right Main Content Area */
  mainContent: {
    flex: 1,
  },
  eventsScrollView: {
    flex: 1,
  },
  eventsContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  daySection: {
    marginBottom: 24,
  },
  daySectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  daySectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  progressSubtitle: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  progressBarBg: {
    height: 5,
    borderRadius: 2.5,
    overflow: 'hidden',
    marginBottom: 16,
    marginTop: 6,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2.5,
  },
  todayBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  todayBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },

  /* Class Event Items */
  classList: {
    gap: 12,
  },
  classCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    padding: 14,
    shadowColor: '#64748b',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  colorBar: {
    width: 5,
    height: 48,
    borderRadius: 2.5,
    marginRight: 12,
  },
  classDetails: {
    flex: 1,
    marginRight: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 6,
  },
  classTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    flex: 1,
  },
  titleAttended: {
    textDecorationLine: 'line-through',
    opacity: 0.7,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  classTime: {
    fontSize: 12,
    fontWeight: '600',
  },
  classLocation: {
    fontSize: 11.5,
    fontWeight: '500',
  },

  /* Status Chips */
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 4,
  },
  statusChipOngoing: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
    borderWidth: 1,
  },
  statusTextOngoing: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#059669',
  },
  statusChipNextUp: {
    backgroundColor: '#fef3c7',
    borderColor: '#fde68a',
    borderWidth: 1,
  },
  statusTextNextUp: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#d97706',
  },
  statusChipAttended: {
    backgroundColor: '#f0fdf4',
    borderColor: '#bbf7d0',
    borderWidth: 1,
  },
  statusTextAttended: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16a34a',
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
  },

  /* Conflict Alert */
  conflictBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fffbeb',
    borderColor: '#fef3c7',
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 6,
    gap: 4,
  },
  conflictText: {
    fontSize: 10.5,
    color: '#b45309',
    fontWeight: '600',
    flex: 1,
  },

  /* Attendance Checkbox */
  attendanceBtn: {
    padding: 6,
    borderRadius: 16,
  },
  attendanceBtnChecked: {
    backgroundColor: '#10b981',
    borderRadius: 16,
    padding: 4,
  },

  /* Floating Add Class Button */
  fabBtn: {
    position: 'absolute',
    bottom: 140,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0f172a',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
    borderWidth: 1,
  },

  /* Empty Day State */
  emptyDay: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 20,
  },
  emptyDayIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyDayText: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptyDaySub: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },

  /* Modal Bottom Sheet */
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    paddingTop: 12,
  },
  modalHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  modalTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    flex: 1,
  },
  modalCloseBtn: {
    padding: 4,
    marginLeft: 8,
  },
  modalPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 14,
  },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  typePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modalDetailsBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  modalDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalDetailText: {
    fontSize: 13.5,
    fontWeight: '600',
    flex: 1,
  },
  modalDetailDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  modalConflictCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
    gap: 8,
  },
  modalConflictText: {
    fontSize: 12,
    color: '#b45309',
    fontWeight: '600',
    flex: 1,
  },
  modalActionCol: {
    gap: 10,
  },
  primaryModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
  },
  primaryModalBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
  },
  secondaryModalBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
