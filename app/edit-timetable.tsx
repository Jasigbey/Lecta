import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  Platform,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  MapPin,
  Trash2,
  Plus,
  Save,
  Edit3,
  X,
} from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { safeStorage } from '../lib/storage';
import { parseTimeToMinutes } from '../lib/timetable-engine';
import { useCourses, Course } from '../lib/courses-data';
import { CreateCourseModal } from '../components/courses/CreateCourseModal';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';

type ClassType = 'Lecture' | 'Lab' | 'Tutorial' | 'Test' | 'Other';
type DayCode = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

const getDynamicDayOptions = (): { value: DayCode; label: string; date: string; monthName: string }[] => {
  const now = new Date();
  const currentDayNum = now.getDay();
  const distanceToMon = currentDayNum === 0 ? -6 : 1 - currentDayNum;
  
  const monday = new Date(now);
  monday.setDate(now.getDate() + distanceToMon);

  const days: { value: DayCode; label: string }[] = [
    { value: 'MON', label: 'Monday' },
    { value: 'TUE', label: 'Tuesday' },
    { value: 'WED', label: 'Wednesday' },
    { value: 'THU', label: 'Thursday' },
    { value: 'FRI', label: 'Friday' },
    { value: 'SAT', label: 'Saturday' },
    { value: 'SUN', label: 'Sunday' },
  ];

  return days.map((d, index) => {
    const dayDate = new Date(monday);
    dayDate.setDate(monday.getDate() + index);
    return {
      ...d,
      date: dayDate.getDate().toString().padStart(2, '0'),
      monthName: dayDate.toLocaleDateString('en-US', { month: 'short' }),
    };
  });
};

const dayOptions = getDynamicDayOptions();

const classTypeOptions: ClassType[] = ['Lecture', 'Lab', 'Tutorial', 'Test', 'Other'];

const typeColors: Record<ClassType, string> = {
  Lecture:  '#2563eb',
  Lab:      '#10b981',
  Tutorial: '#f59e0b',
  Test:     '#ef4444',
  Other:    '#64748b',
};

interface Entry {
  id: string;
  day: DayCode;
  title: string;
  time: string;
  startTime?: string;
  endTime?: string;
  courseId?: string;
  venue: string;
  instructor: string;
  color: string;
  type: ClassType;
}

async function fetchEditTimetableEntries(): Promise<Entry[]> {
  const { data, error } = await supabase
    .from('timetable_events')
    .select('*, courses(title, instructor, accent_color)')
    .order('start_time', { ascending: true });

  if (error) throw error;
  const eventsList = data || [];
  return eventsList.map((e: any) => {
    let title = e.courses?.title || 'Class';
    let venueText = e.venue || 'TBA';
    let instructorText = e.courses?.instructor || 'Lecturer';

    if (e.venue && e.venue.includes(' • ')) {
      const parts = e.venue.split(' • ');
      title = parts[0];
      venueText = parts[1];
      instructorText = parts[2] || instructorText;
    }

    return {
      id: e.id,
      day: e.day_of_week as DayCode,
      title,
      time: `${e.start_time} → ${e.end_time}`,
      startTime: e.start_time || '',
      endTime: e.end_time || '',
      courseId: e.course_id || undefined,
      venue: venueText,
      instructor: instructorText,
      color: e.courses?.accent_color || '#2563eb',
      type: (e.class_type as ClassType) || 'Lecture',
    };
  });
}

export default function EditTimetableScreen() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const targetEditId = Array.isArray(editId) ? editId[0] : editId;
  const { colors, isDarkMode } = useTheme();
  const monoBorder = isDarkMode ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.2)';
  const queryClient = useQueryClient();
  const { data: dbCourses = [] } = useCourses();
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'edit' | 'add'>(targetEditId ? 'add' : 'edit');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteAnchor, setDeleteAnchor] = useState<PopoverAnchor | null>(null);
  const [pendingConflictSave, setPendingConflictSave] = useState<{
    conflictTitle: string;
    conflictTime: string;
    anchor?: PopoverAnchor | null;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [completionModal, setCompletionModal] = useState<{
    title: string;
    subtitle: string;
    navigateBack?: boolean;
    anchor?: PopoverAnchor | null;
  } | null>(null);
  const prefilledRef = useRef(false);

  const { data: entries = [], isLoading: loadingEntries } = useQuery({
    queryKey: ['timetable_events_edit'],
    queryFn: fetchEditTimetableEntries,
    staleTime: 1000 * 60 * 3,
  });

  // Form state
  const [selCourse, setSelCourse]   = useState<Course | null>(null);
  const [selDay, setSelDay]         = useState<typeof dayOptions[0] | null>(null);
  const [selType, setSelType]       = useState<ClassType | null>(null);
  const [startTime, setStartTime]   = useState('');
  const [endTime, setEndTime]       = useState('');
  const [venue, setVenue]           = useState('');

  const [showCoursePicker, setShowCoursePicker] = useState(false);
  const [showDayPicker, setShowDayPicker]       = useState(false);
  const [showTypePicker, setShowTypePicker]     = useState(false);

  const closeAllPickers = () => {
    setShowCoursePicker(false);
    setShowDayPicker(false);
    setShowTypePicker(false);
  };

  const resetForm = useCallback(() => {
    setEditingEntryId(null);
    setSelCourse(null);
    setSelDay(null);
    setSelType(null);
    setStartTime('');
    setEndTime('');
    setVenue('');
    closeAllPickers();
  }, []);

  const startEditingEntry = useCallback(
    (entry: Entry) => {
      const matchedCourse =
        dbCourses.find((c) => entry.courseId && c.id === entry.courseId) ||
        dbCourses.find(
          (c) =>
            entry.title.startsWith(`${c.code}:`) ||
            entry.title.toLowerCase().includes(c.title.toLowerCase())
        ) ||
        ({
          id: entry.courseId || '',
          code: entry.title.includes(':') ? entry.title.split(':')[0].trim() : 'COURSE',
          title: entry.title.includes(':')
            ? entry.title.split(':').slice(1).join(':').trim()
            : entry.title,
          instructor: entry.instructor,
          accent_color: entry.color,
        } as Course);

      const matchedDay = dayOptions.find((d) => d.value === entry.day) || null;
      const [fallbackStart = '', fallbackEnd = ''] = entry.time.split(' → ');

      setEditingEntryId(entry.id);
      setSelCourse(matchedCourse);
      setSelDay(matchedDay);
      setSelType(entry.type || 'Lecture');
      setStartTime((entry.startTime || fallbackStart).trim());
      setEndTime((entry.endTime || fallbackEnd).trim());
      setVenue(entry.venue || '');
      closeAllPickers();
      setActiveTab('add');
    },
    [dbCourses]
  );

  useEffect(() => {
    if (!targetEditId || prefilledRef.current || entries.length === 0) return;
    const found = entries.find((e) => e.id === targetEditId);
    if (found) {
      prefilledRef.current = true;
      startEditingEntry(found);
    }
  }, [targetEditId, entries, startEditingEntry]);

  const isAddValid = !!selCourse && !!selDay && !!selType && startTime.trim().length > 0 && endTime.trim().length > 0 && venue.trim().length > 0;

  const handleAddEntry = async (anchor?: PopoverAnchor | null) => {
    if (!isAddValid) {
      Alert.alert('Missing Fields', 'Please fill in all required fields before saving the class.');
      return;
    }

    const newStart = parseTimeToMinutes(startTime.trim());
    const newEnd = parseTimeToMinutes(endTime.trim());

    if (newStart !== -1 && newEnd !== -1 && newEnd <= newStart) {
      Alert.alert('Invalid Time Range', 'Class end time must be after start time.');
      return;
    }

    // Check for scheduling conflict on the chosen day (excluding the class currently being edited)
    const conflictingEntry = entries.find((e) => {
      if (editingEntryId && e.id === editingEntryId) return false;
      if (e.day !== selDay?.value) return false;
      const [eStartStr, eEndStr] = e.time.split(' → ');
      const eStart = parseTimeToMinutes(eStartStr);
      const eEnd = parseTimeToMinutes(eEndStr);
      if (eStart === -1 || eEnd === -1) return false;
      return newStart < eEnd && eStart < newEnd;
    });

    const proceedWithSave = async () => {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        Alert.alert('Error', 'You must be logged in to edit the timetable.');
        return;
      }

      const courseTitleFormatted = `${selCourse!.code}: ${selCourse!.title}`;
      const courseColor = selCourse!.accent_color || '#2563eb';
      const courseInstructor = selCourse!.instructor || 'Dept. Lecturer';

      const eventPayload: any = {
        day_of_week: selDay!.value,
        start_time: startTime.trim(),
        end_time: endTime.trim(),
        venue: `${courseTitleFormatted} • ${venue.trim()} • ${courseInstructor}`,
        class_type: selType! === 'Test' || selType! === 'Other' ? 'Lecture' : selType!,
      };
      if (selCourse!.id) {
        eventPayload.course_id = selCourse!.id;
      }

      if (editingEntryId) {
        const currentEditId = editingEntryId;
        const { error } = await supabase
          .from('timetable_events')
          .update(eventPayload)
          .eq('id', currentEditId);

        if (error) {
          console.error('Update Timetable Event Error:', error);
          Alert.alert('Failed to Update Class', error.message);
          return;
        }

        const updatedEntry: Entry = {
          id: currentEditId,
          day: selDay!.value,
          title: courseTitleFormatted,
          time: `${startTime.trim()} → ${endTime.trim()}`,
          startTime: startTime.trim(),
          endTime: endTime.trim(),
          courseId: selCourse!.id || undefined,
          venue: venue.trim(),
          instructor: courseInstructor,
          color: courseColor,
          type: selType!,
        };

        queryClient.setQueryData<Entry[]>(['timetable_events_edit'], (prev) =>
          prev ? prev.map((item) => (item.id === currentEditId ? updatedEntry : item)) : [updatedEntry]
        );
        queryClient.invalidateQueries({ queryKey: ['timetable_events_edit'] });
        queryClient.invalidateQueries({ queryKey: ['timetable'] });
        queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
        safeStorage.removeItem('@lecta_timetable_cache').catch(() => {});

        resetForm();
        setActiveTab('edit');

        setCompletionModal({
          title: 'Class Updated',
          subtitle: `${updatedEntry.title} has been updated.`,
          navigateBack: Boolean(targetEditId),
          anchor,
        });
        return;
      }

      eventPayload.created_by = user.id;

      const { data, error } = await supabase
        .from('timetable_events')
        .insert(eventPayload)
        .select();

      if (error) {
        console.error('Add Timetable Event Error:', error);
        Alert.alert('Failed to Add Class', error.message);
        return;
      }

      const newEntry: Entry = {
        id: data && data[0] ? data[0].id : Date.now().toString(),
        day: selDay!.value,
        title: courseTitleFormatted,
        time: `${startTime.trim()} → ${endTime.trim()}`,
        startTime: startTime.trim(),
        endTime: endTime.trim(),
        courseId: selCourse!.id || undefined,
        venue: venue.trim(),
        instructor: courseInstructor,
        color: courseColor,
        type: selType!,
      };
      queryClient.setQueryData<Entry[]>(['timetable_events_edit'], (prev) => [...(prev || []), newEntry]);
      resetForm();
      setActiveTab('edit');

      // Refresh cache so the timetable updates immediately
      queryClient.invalidateQueries({ queryKey: ['timetable_events_edit'] });
      queryClient.invalidateQueries({ queryKey: ['timetable'] });
      queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
      safeStorage.removeItem('@lecta_timetable_cache').catch(() => {});

      setCompletionModal({
        title: 'Class Added',
        subtitle: `${newEntry.title} has been added to ${selDay!.label}.`,
        anchor,
      });
    };

    if (conflictingEntry) {
      setPendingConflictSave({
        conflictTitle: conflictingEntry.title,
        conflictTime: conflictingEntry.time,
        anchor,
        onConfirm: proceedWithSave,
      });
    } else {
      await proceedWithSave();
    }
  };

  const handleDelete = (id: string, anchor?: PopoverAnchor | null) => {
    setDeleteAnchor(anchor ?? null);
    setPendingDeleteId(id);
  };

  const confirmDeleteEntry = async () => {
    if (!pendingDeleteId) return;
    const id = pendingDeleteId;
    queryClient.setQueryData<Entry[]>(['timetable_events_edit'], (prev) =>
      prev ? prev.filter((e) => e.id !== id) : []
    );
    await supabase.from('timetable_events').delete().eq('id', id);
    queryClient.invalidateQueries({ queryKey: ['timetable_events_edit'] });
    queryClient.invalidateQueries({ queryKey: ['timetable'] });
    queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
    safeStorage.removeItem('@lecta_timetable_cache').catch(() => {});
  };

  const handleSave = (anchor?: PopoverAnchor | null) => {
    queryClient.invalidateQueries({ queryKey: ['timetable'] });
    queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
    safeStorage.removeItem('@lecta_timetable_cache').catch(() => {});
    setCompletionModal({
      title: 'Timetable Saved',
      subtitle: 'Your changes have been updated for all students in the class.',
      navigateBack: true,
      anchor,
    });
  };

  const grouped = dayOptions.map((d) => ({
    ...d,
    classes: entries.filter((e) => e.day === d.value),
  }));

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: monoBorder }]}>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: monoBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Edit Timetable</Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
            Course Rep · {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </Text>
        </View>

        <TouchableOpacity style={styles.saveBtn} onPress={(e) => handleSave(getAnchorFromEvent(e))} activeOpacity={0.8}>
          <Save size={15} color="#ffffff" />
          <Text style={styles.saveBtnText}>Save</Text>
        </TouchableOpacity>
      </View>

      {/* Tab Switch */}
      <View style={[styles.tabBar, { backgroundColor: colors.card, borderBottomColor: monoBorder }]}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'edit' && [styles.tabActive, { borderBottomColor: monoBorder }]]}
          onPress={() => setActiveTab('edit')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, activeTab === 'edit' && styles.tabTextActive]}>Current Schedule</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'add' && [styles.tabActive, { borderBottomColor: monoBorder }]]}
          onPress={() => setActiveTab('add')}
          activeOpacity={0.8}
        >
          {editingEntryId ? (
            <Edit3 size={14} color={activeTab === 'add' ? '#2563eb' : colors.textSecondary} />
          ) : (
            <Plus size={14} color={activeTab === 'add' ? '#2563eb' : colors.textSecondary} />
          )}
          <Text style={[styles.tabText, activeTab === 'add' && styles.tabTextActive]}>
            {editingEntryId ? 'Edit Class' : 'Add Class'}
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'edit' ? (
        /* Edit Tab */
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.editContent} showsVerticalScrollIndicator={false}>
          {grouped.map((day) => (
            <View key={day.value}>
              <View style={[styles.dayHeader, { backgroundColor: colors.background }]}>
                <View style={styles.dayHeaderLeft}>
                  <Text style={[styles.dayHeaderName, { color: colors.text }]}>{day.label}</Text>
                  <Text style={[styles.dayHeaderDate, { color: colors.textSecondary }]}>{day.monthName} {day.date}</Text>
                </View>
                <View style={[styles.classCountBadge, { backgroundColor: day.classes.length > 0 ? (isDarkMode ? '#1e3a8a' : '#eff6ff') : colors.card }]}>
                  <Text style={[styles.classCountText, { color: day.classes.length > 0 ? '#2563eb' : colors.textMuted }]}>
                    {day.classes.length} {day.classes.length === 1 ? 'class' : 'classes'}
                  </Text>
                </View>
              </View>

              {day.classes.length === 0 ? (
                <View style={[styles.emptyDayCard, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                  <Text style={[styles.emptyDayText, { color: colors.textMuted }]}>No classes — tap "Add Class" to schedule one</Text>
                </View>
              ) : (
                day.classes.map((cls, idx) => (
                  <View key={cls.id ? `${cls.id}-${idx}` : `entry-${idx}`} style={[styles.entryCard, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                    <View style={[styles.entryColorBar, { backgroundColor: cls.color }]} />
                    <View style={styles.entryInfo}>
                      <View style={styles.entryTopRow}>
                        <Text style={[styles.entryTitle, { color: colors.text }]} numberOfLines={1}>{cls.title}</Text>
                        <View style={[styles.typeBadge, { backgroundColor: typeColors[cls.type] + '20' }]}>
                          <Text style={[styles.typeBadgeText, { color: typeColors[cls.type] }]}>{cls.type}</Text>
                        </View>
                      </View>
                      <View style={styles.entryMeta}>
                        <Clock size={12} color={colors.textSecondary} />
                        <Text style={[styles.entryMetaText, { color: colors.textSecondary }]}>{cls.time}</Text>
                      </View>
                      <View style={styles.entryMeta}>
                        <MapPin size={12} color={colors.textSecondary} />
                        <Text style={[styles.entryMetaText, { color: colors.textSecondary }]}>{cls.venue} · {cls.instructor}</Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => startEditingEntry(cls)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Edit3 size={17} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={(e) => handleDelete(cls.id, getAnchorFromEvent(e))}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Trash2 size={17} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          ))}
          <View style={{ height: 40 }} />
        </ScrollView>
      ) : (
        /* Add Tab */
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.addContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Course */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>Course <Text style={styles.required}>*</Text></Text>
            <TouchableOpacity
              style={[styles.selectorBtn, { backgroundColor: colors.card, borderColor: monoBorder }]}
              onPress={() => { closeAllPickers(); setShowCoursePicker((v) => !v); }}
              activeOpacity={0.8}
            >
              {selCourse && <View style={[styles.dot, { backgroundColor: selCourse.accent_color }]} />}
              <Text style={[styles.selectorText, { color: selCourse ? colors.text : colors.textMuted }]}>
                {selCourse ? `${selCourse.code}: ${selCourse.title}` : 'Select a course…'}
              </Text>
              <ChevronDown size={18} color={colors.textSecondary} />
            </TouchableOpacity>
            {showCoursePicker && (
              <View style={[styles.dropdown, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                {dbCourses.length === 0 ? (
                  <View style={{ padding: 14, alignItems: 'center' }}>
                    <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 8, textAlign: 'center' }}>
                      No courses in database yet. Add your first course below!
                    </Text>
                  </View>
                ) : (
                  dbCourses.map((c) => (
                    <TouchableOpacity
                      key={c.id || c.code}
                      style={[styles.dropdownOption, selCourse?.id === c.id && styles.dropdownOptionActive, { borderBottomColor: colors.cardBorder }]}
                      onPress={() => { setSelCourse(c); setShowCoursePicker(false); }}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.dot, { backgroundColor: c.accent_color }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.dropdownOptionTitle, { color: colors.text }]}>{c.code}: {c.title}</Text>
                        <Text style={[styles.dropdownOptionSub, { color: colors.textSecondary }]}>{c.instructor}</Text>
                      </View>
                      {selCourse?.id === c.id && <CheckCircle2 size={16} color={c.accent_color} />}
                    </TouchableOpacity>
                  ))
                )}
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 12,
                    backgroundColor: colors.card,
                    borderTopWidth: 1,
                    borderTopColor: colors.cardBorder,
                  }}
                  onPress={() => {
                    setShowCoursePicker(false);
                    setShowCreateCourseModal(true);
                  }}
                >
                  <Plus size={16} color="#2563eb" />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#2563eb' }}>+ Add New Course</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Day */}
            <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>Day <Text style={styles.required}>*</Text></Text>
            <TouchableOpacity
              style={[styles.selectorBtn, { backgroundColor: colors.card, borderColor: monoBorder }]}
              onPress={() => { closeAllPickers(); setShowDayPicker((v) => !v); }}
              activeOpacity={0.8}
            >
              <Text style={[styles.selectorText, { color: selDay ? colors.text : colors.textMuted }]}>
                {selDay ? `${selDay.label} (${selDay.monthName} ${selDay.date})` : 'Select a day…'}
              </Text>
              <ChevronDown size={18} color={colors.textSecondary} />
            </TouchableOpacity>
            {showDayPicker && (
              <View style={[styles.dropdown, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                {dayOptions.map((d) => (
                  <TouchableOpacity
                    key={d.value}
                    style={[styles.dropdownOption, selDay?.value === d.value && styles.dropdownOptionActive, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => { setSelDay(d); setShowDayPicker(false); }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.dropdownOptionTitle, { color: selDay?.value === d.value ? '#2563eb' : colors.text, flex: 1 }]}>
                      {d.label}
                    </Text>
                    <Text style={[styles.dropdownOptionSub, { color: colors.textMuted }]}>{d.monthName} {d.date}</Text>
                    {selDay?.value === d.value && <CheckCircle2 size={16} color="#2563eb" />}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Class Type */}
            <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>Class Type <Text style={styles.required}>*</Text></Text>
            <TouchableOpacity
              style={[styles.selectorBtn, { backgroundColor: colors.card, borderColor: monoBorder }]}
              onPress={() => { closeAllPickers(); setShowTypePicker((v) => !v); }}
              activeOpacity={0.8}
            >
              {selType && <View style={[styles.dot, { backgroundColor: typeColors[selType] }]} />}
              <Text style={[styles.selectorText, { color: selType ? colors.text : colors.textMuted }]}>
                {selType ?? 'Select class type…'}
              </Text>
              <ChevronDown size={18} color={colors.textSecondary} />
            </TouchableOpacity>
            {showTypePicker && (
              <View style={[styles.dropdown, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                {classTypeOptions.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.dropdownOption, selType === t && styles.dropdownOptionActive, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => { setSelType(t); setShowTypePicker(false); }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.dot, { backgroundColor: typeColors[t] }]} />
                    <Text style={[styles.dropdownOptionTitle, { color: selType === t ? typeColors[t] : colors.text, flex: 1 }]}>{t}</Text>
                    {selType === t && <CheckCircle2 size={16} color={typeColors[t]} />}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Time Row */}
            <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>Time <Text style={styles.required}>*</Text></Text>
            <View style={styles.timeRow}>
              <View style={[styles.timeWrap, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                <Clock size={15} color={colors.textSecondary} />
                <TextInput
                  style={[styles.timeInput, { color: colors.text }]}
                  placeholder="Start (e.g. 10:30 AM)"
                  placeholderTextColor={colors.textMuted}
                  value={startTime}
                  onChangeText={setStartTime}
                />
              </View>
              <Text style={[styles.timeSep, { color: colors.textMuted }]}>→</Text>
              <View style={[styles.timeWrap, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                <Clock size={15} color={colors.textSecondary} />
                <TextInput
                  style={[styles.timeInput, { color: colors.text }]}
                  placeholder="End (e.g. 12:30 PM)"
                  placeholderTextColor={colors.textMuted}
                  value={endTime}
                  onChangeText={setEndTime}
                />
              </View>
            </View>

            {/* Venue */}
            <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>Venue <Text style={styles.required}>*</Text></Text>
            <View style={[styles.inputWrap, { backgroundColor: colors.card, borderColor: monoBorder }]}>
              <MapPin size={16} color={colors.textSecondary} />
              <TextInput
                style={[styles.textInput, { color: colors.text }]}
                placeholder="e.g. SF20, TF1, Lecture Theatre 2…"
                placeholderTextColor={colors.textMuted}
                value={venue}
                onChangeText={setVenue}
                returnKeyType="done"
              />
            </View>

            {/* Live Preview Card */}
            {isAddValid && (
              <View style={[styles.previewCard, { backgroundColor: colors.card, borderColor: monoBorder }]}>
                <Text style={[styles.previewLabel, { color: colors.textMuted }]}>PREVIEW</Text>
                <View style={styles.previewRow}>
                  <View style={[styles.previewBar, { backgroundColor: selCourse!.accent_color || '#2563eb' }]} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.previewTitleRow}>
                      <Text style={[styles.previewTitle, { color: colors.text }]} numberOfLines={1}>{selCourse!.code}: {selCourse!.title}</Text>
                      <View style={[styles.typeBadge, { backgroundColor: typeColors[selType!] + '20' }]}>
                        <Text style={[styles.typeBadgeText, { color: typeColors[selType!] }]}>{selType}</Text>
                      </View>
                    </View>
                    <Text style={[styles.previewMeta, { color: colors.textSecondary }]}>
                      {startTime} → {endTime}
                    </Text>
                    <Text style={[styles.previewMeta, { color: colors.textSecondary }]}>
                      {venue} · {selCourse!.instructor}
                    </Text>
                    <Text style={[styles.previewMeta, { color: '#2563eb' }]}>
                      {selDay!.label}, {selDay!.monthName} {selDay!.date}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Add / Update Button */}
            <TouchableOpacity
              style={[styles.addBtn, !isAddValid && styles.addBtnDisabled]}
              onPress={(e) => handleAddEntry(getAnchorFromEvent(e))}
              activeOpacity={0.85}
            >
              {editingEntryId ? (
                <Save size={18} color="#ffffff" />
              ) : (
                <Plus size={18} color="#ffffff" />
              )}
              <Text style={styles.addBtnText}>
                {editingEntryId ? 'Update Class' : 'Add to Timetable'}
              </Text>
            </TouchableOpacity>

            {editingEntryId && (
              <TouchableOpacity
                style={styles.cancelEditBtn}
                onPress={() => {
                  resetForm();
                  if (targetEditId) {
                    router.back();
                  } else {
                    setActiveTab('edit');
                  }
                }}
                activeOpacity={0.75}
              >
                <Text style={[styles.cancelEditText, { color: colors.textSecondary }]}>
                  Cancel Editing
                </Text>
              </TouchableOpacity>
            )}

            <View style={{ height: 32 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <CreateCourseModal
        visible={showCreateCourseModal}
        onClose={() => setShowCreateCourseModal(false)}
        onCourseCreated={(newCourse) => {
          setSelCourse(newCourse);
        }}
      />

      <GlassActionModal
        visible={!!pendingDeleteId}
        anchor={deleteAnchor}
        onClose={() => setPendingDeleteId(null)}
        previewTitle="Remove Class"
        previewSubtitle="Remove this class from the timetable for all students?"
        actions={[
          {
            key: 'remove',
            label: 'Remove Class',
            destructive: true,
            icon: <Trash2 size={19} color="#ef4444" />,
            onPress: confirmDeleteEntry,
          },
          {
            key: 'cancel',
            label: 'Cancel',
            dividerBefore: true,
            icon: <X size={19} color={colors.textSecondary} />,
            onPress: () => setPendingDeleteId(null),
          },
        ]}
      />

      <GlassActionModal
        visible={!!pendingConflictSave}
        anchor={pendingConflictSave?.anchor}
        onClose={() => setPendingConflictSave(null)}
        previewTitle="Time Conflict Detected"
        previewSubtitle={
          pendingConflictSave
            ? `Overlaps with "${pendingConflictSave.conflictTitle}" (${pendingConflictSave.conflictTime}).`
            : undefined
        }
        actions={
          pendingConflictSave
            ? [
                {
                  key: 'schedule',
                  label: 'Schedule Anyway',
                  icon: <Save size={19} color={colors.text} />,
                  onPress: pendingConflictSave.onConfirm,
                },
                {
                  key: 'cancel',
                  label: 'Cancel',
                  dividerBefore: true,
                  icon: <X size={19} color={colors.textSecondary} />,
                  onPress: () => setPendingConflictSave(null),
                },
              ]
            : []
        }
      />

      <GlassActionModal
        visible={!!completionModal}
        onClose={() => {
          const shouldGoBack = completionModal?.navigateBack;
          setCompletionModal(null);
          if (shouldGoBack) router.back();
        }}
        previewTitle={completionModal?.title}
        previewSubtitle={completionModal?.subtitle}
        anchor={completionModal?.anchor}
        actions={
          completionModal
            ? [
                {
                  key: 'done',
                  label: completionModal.navigateBack ? 'Done' : 'OK',
                  icon: <CheckCircle2 size={19} color="#10b981" />,
                  onPress: () => {
                    const shouldGoBack = completionModal.navigateBack;
                    setCompletionModal(null);
                    if (shouldGoBack) router.back();
                  },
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
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  headerSub: { fontSize: 12, fontWeight: '500', marginTop: 1 },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#2563eb',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  saveBtnText: { fontSize: 13, fontWeight: '700', color: '#ffffff' },

  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
  },
  tabActive: {
    borderBottomWidth: 2,
    borderBottomColor: '#2563eb',
  },
  tabText: { fontSize: 14, fontWeight: '700', color: '#94a3b8' },
  tabTextActive: { color: '#2563eb' },

  editContent: { paddingHorizontal: 16, paddingTop: 8 },

  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  dayHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dayHeaderName: { fontSize: 15, fontWeight: '800' },
  dayHeaderDate: { fontSize: 13, fontWeight: '500' },
  classCountBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  classCountText: { fontSize: 11, fontWeight: '700' },

  emptyDayCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 8,
  },
  emptyDayText: { fontSize: 13, fontWeight: '500' },

  entryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    marginBottom: 10,
    overflow: 'hidden',
  },
  entryColorBar: { width: 5, alignSelf: 'stretch' },
  entryInfo: { flex: 1, padding: 14 },
  entryTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  entryTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  typeBadgeText: { fontSize: 10, fontWeight: '800' },
  entryMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  entryMetaText: { fontSize: 12, fontWeight: '500' },
  deleteBtn: { padding: 16 },

  addContent: { paddingHorizontal: 16, paddingTop: 20 },

  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, marginBottom: 8, textTransform: 'uppercase' },
  required: { color: '#ef4444' },

  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  selectorText: { flex: 1, fontSize: 15, fontWeight: '500' },
  dot: { width: 10, height: 10, borderRadius: 5 },

  dropdown: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    marginTop: 6,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    gap: 10,
  },
  dropdownOptionActive: { backgroundColor: '#eff6ff' },
  dropdownOptionTitle: { fontSize: 14, fontWeight: '600' },
  dropdownOptionSub: { fontSize: 12, fontWeight: '500', marginTop: 1 },

  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timeWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  timeInput: { flex: 1, fontSize: 14, fontWeight: '500', padding: 0 },
  timeSep: { fontSize: 18, fontWeight: '700' },

  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  textInput: { flex: 1, fontSize: 15, fontWeight: '500', padding: 0 },

  previewCard: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 16,
    marginTop: 20,
    marginBottom: 16,
  },
  previewLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 12 },
  previewRow: { flexDirection: 'row', gap: 12 },
  previewBar: { width: 4, borderRadius: 2, alignSelf: 'stretch' },
  previewTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  previewTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  previewMeta: { fontSize: 13, fontWeight: '500', marginTop: 3 },

  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 15,
    backgroundColor: '#2563eb',
    borderRadius: 999,
    paddingVertical: 17,
    shadowColor: '#2563eb',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  addBtnDisabled: { backgroundColor: '#2563eb' },
  addBtnText: { fontSize: 16, fontWeight: '800', color: '#ffffff' },
  cancelEditBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 8,
  },
  cancelEditText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
