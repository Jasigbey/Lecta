import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { ArcSpinner } from '../common/ArcSpinner';
import { TimeWheel } from './TimeWheel';

export interface NewEventValues {
  title: string;
  type: string;
  courseKey: string | null;
  due: Date;
}

interface Props {
  visible: boolean;
  initialDate: Date;
  courses: any[];
  types: string[];
  saving: boolean;
  onClose: () => void;
  /** Resolve true when saved; the sheet then closes with a success haptic. */
  onSave: (values: NewEventValues) => Promise<boolean>;
}

const ACCENT = '#f4553b';
const DEFAULT_TIME = 23 * 60 + 59;
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function monthMatrix(year: number, month: number): (number | null)[][] {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

const shortType = (t: string) => (t === 'Project Deadline' ? 'Project' : t);

/** iOS Calendar-style "New" sheet for scheduling a class event. */
export function NewEventSheet({ visible, initialDate, courses, types, saving, onClose, onSave }: Props) {
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();

  const [title, setTitle] = useState('');
  const [type, setType] = useState('Assignment');
  const [courseKey, setCourseKey] = useState<string | null>(null);
  const [day, setDay] = useState(() => new Date(initialDate));
  const [month, setMonth] = useState(() => new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const [time, setTime] = useState(DEFAULT_TIME);
  const [allDay, setAllDay] = useState(false);
  const [open, setOpen] = useState<'date' | 'time' | 'course' | null>(null);

  // Fresh form each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    setTitle('');
    setType('Assignment');
    setCourseKey(null);
    setDay(new Date(initialDate));
    setMonth(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
    setTime(DEFAULT_TIME);
    setAllDay(false);
    setOpen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const bg = isDarkMode ? '#000000' : '#f2f2f7';
  const card = isDarkMode ? '#1c1c1e' : '#ffffff';
  const line = isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(60,60,67,0.14)';
  const pill = isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(118,118,128,0.12)';
  const accentSoft = isDarkMode ? 'rgba(244,85,59,0.22)' : 'rgba(244,85,59,0.12)';
  const canSave = title.trim().length > 0 && !saving;

  const toggle = (which: 'date' | 'time' | 'course') => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    Haptics.selectionAsync().catch(() => {});
    setOpen((o) => (o === which ? null : which));
  };

  const save = async () => {
    if (!canSave) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    const due = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const minutes = allDay ? DEFAULT_TIME : time;
    due.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    const ok = await onSave({ title: title.trim(), type, courseKey, due });
    if (ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  };

  const courseLabel = courseKey ? courses.find((c) => (c.code || c.id) === courseKey)?.code ?? courseKey : 'General';
  const today = new Date();
  const dateLabel = day.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: day.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: bg }}>
        {/* Header: close · New · save */}
        <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 14 : Math.max(insets.top, 12) }]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={onClose}
            style={[styles.circleBtn, { backgroundColor: pill }]}
          >
            <X size={20} color={colors.text} strokeWidth={2.2} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>New</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Save event"
            accessibilityState={{ disabled: !canSave }}
            onPress={save}
            activeOpacity={0.8}
            style={[styles.circleBtn, { backgroundColor: ACCENT, opacity: canSave || saving ? 1 : 0.45 }]}
          >
            {saving ? <ArcSpinner size={18} color="#ffffff" /> : <Check size={21} color="#ffffff" strokeWidth={2.8} />}
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 16) + 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Event type segmented control */}
          <View style={[styles.segment, { backgroundColor: pill }]}>
            {types.map((t) => {
              const active = t === type;
              return (
                <Pressable
                  key={t}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setType(t);
                  }}
                  style={{ flex: 1 }}
                >
                  <View
                    style={[
                      styles.segmentItem,
                      active && { backgroundColor: isDarkMode ? '#636366' : '#ffffff' },
                      active && !isDarkMode && styles.segmentShadow,
                    ]}
                  >
                    <Text numberOfLines={1} style={[styles.segmentText, { color: colors.text, fontWeight: active ? '600' : '500' }]}>
                      {shortType(t)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Title + course */}
          <View style={[styles.card, { backgroundColor: card }]}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text }]}
              returnKeyType="done"
              autoFocus
            />
            <View style={[styles.hairline, { backgroundColor: line }]} />
            <TouchableOpacity accessibilityRole="button" onPress={() => toggle('course')} style={styles.row} activeOpacity={0.6}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Course</Text>
              <View style={styles.rowValue}>
                <Text style={[styles.rowValueText, { color: colors.textMuted }]}>{courseLabel}</Text>
                <ChevronDown size={16} color={colors.textMuted} style={{ transform: [{ rotate: open === 'course' ? '180deg' : '0deg' }] }} />
              </View>
            </TouchableOpacity>
            {open === 'course' && (
              <View style={styles.chips}>
                {[{ key: null as string | null, label: 'General' }, ...courses.map((c) => ({ key: (c.code || c.id) as string, label: c.code as string }))].map(
                  (c) => {
                    const active = c.key === courseKey;
                    return (
                      <TouchableOpacity
                        key={c.key ?? 'general'}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setCourseKey(c.key);
                        }}
                        style={[styles.chip, { backgroundColor: active ? accentSoft : pill }]}
                      >
                        <Text style={[styles.chipText, { color: active ? ACCENT : colors.text }]}>{c.label}</Text>
                      </TouchableOpacity>
                    );
                  }
                )}
              </View>
            )}
          </View>

          {/* All-day + due date/time */}
          <View style={[styles.card, { backgroundColor: card }]}>
            <View style={styles.row}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>All-day</Text>
              <Switch
                value={allDay}
                onValueChange={(v) => {
                  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                  Haptics.selectionAsync().catch(() => {});
                  setAllDay(v);
                  if (v && open === 'time') setOpen(null);
                }}
                trackColor={{ true: '#34c759', false: pill }}
              />
            </View>
            <View style={[styles.hairline, { backgroundColor: line }]} />
            <View style={styles.row}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Due</Text>
              <View style={styles.pills}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Due date ${dateLabel}`}
                  onPress={() => toggle('date')}
                  style={[styles.valuePill, { backgroundColor: open === 'date' ? accentSoft : pill }]}
                >
                  <Text style={[styles.valuePillText, { color: open === 'date' ? ACCENT : colors.text }]}>{dateLabel}</Text>
                </TouchableOpacity>
                {!allDay && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Due time ${formatTime(time)}`}
                    onPress={() => toggle('time')}
                    style={[styles.valuePill, { backgroundColor: open === 'time' ? accentSoft : pill }]}
                  >
                    <Text style={[styles.valuePillText, { color: open === 'time' ? ACCENT : colors.text }]}>{formatTime(time)}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {open === 'time' && !allDay && (
              <TimeWheel value={time} onChange={setTime} textColor={colors.text} bandColor={pill} />
            )}

            {open === 'date' && (
              <View style={styles.calendar}>
                <View style={styles.calHeader}>
                  <Text style={[styles.calMonth, { color: colors.text }]}>
                    {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 18 }}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Previous month"
                      hitSlop={10}
                      onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                    >
                      <ChevronLeft size={22} color={ACCENT} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Next month"
                      hitSlop={10}
                      onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                    >
                      <ChevronRight size={22} color={ACCENT} />
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={styles.calRow}>
                  {WEEK.map((w, i) => (
                    <Text key={i} style={[styles.calWeek, { color: colors.textMuted }]}>
                      {w}
                    </Text>
                  ))}
                </View>
                {monthMatrix(month.getFullYear(), month.getMonth()).map((week, wi) => (
                  <View key={wi} style={styles.calRow}>
                    {week.map((d, di) => {
                      if (!d) return <View key={di} style={styles.calCell} />;
                      const picked =
                        d === day.getDate() && month.getMonth() === day.getMonth() && month.getFullYear() === day.getFullYear();
                      const isToday =
                        d === today.getDate() && month.getMonth() === today.getMonth() && month.getFullYear() === today.getFullYear();
                      return (
                        <TouchableOpacity
                          key={di}
                          accessibilityRole="button"
                          accessibilityState={{ selected: picked }}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setDay(new Date(month.getFullYear(), month.getMonth(), d));
                          }}
                          style={styles.calCell}
                        >
                          <View style={[styles.calDay, picked && { backgroundColor: accentSoft }]}>
                            <Text
                              style={[
                                styles.calDayText,
                                { color: picked || isToday ? ACCENT : colors.text, fontWeight: picked ? '700' : '400' },
                              ]}
                            >
                              {d}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}
              </View>
            )}
          </View>

          <Text style={[styles.foot, { color: colors.textMuted }]}>
            Everyone in your class gets a notification now and a reminder before it&apos;s due.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 14 },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  circleBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', borderRadius: 10, padding: 2, marginBottom: 18 },
  segmentItem: { paddingVertical: 7, borderRadius: 8, alignItems: 'center', paddingHorizontal: 2 },
  segmentShadow: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  segmentText: { fontSize: 12.5 },
  card: { borderRadius: 14, paddingLeft: 16, marginBottom: 18, overflow: 'hidden' },
  input: { fontSize: 17, paddingVertical: 13, paddingRight: 16 },
  hairline: { height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 50, paddingRight: 14 },
  rowLabel: { fontSize: 16.5 },
  rowValue: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowValueText: { fontSize: 16.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingRight: 14, paddingBottom: 14 },
  chip: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 16 },
  chipText: { fontSize: 14.5, fontWeight: '500' },
  pills: { flexDirection: 'row', gap: 8 },
  valuePill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8 },
  valuePillText: { fontSize: 16, fontVariant: ['tabular-nums'] },
  calendar: { paddingRight: 14, paddingBottom: 12 },
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingRight: 4 },
  calMonth: { fontSize: 16.5, fontWeight: '600' },
  calRow: { flexDirection: 'row' },
  calWeek: { flex: 1, textAlign: 'center', fontSize: 12.5, fontWeight: '600', paddingVertical: 4 },
  calCell: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' },
  calDay: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  calDayText: { fontSize: 18 },
  foot: { fontSize: 13, lineHeight: 18, paddingHorizontal: 16, marginTop: -8 },
});
