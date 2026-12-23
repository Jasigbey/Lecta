import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Flame, Layers, Medal, Sparkles, Zap } from 'lucide-react-native';
import { Books3D as BookOpen } from '../components/common/Emoji3D';
import { useTheme, softCardStyle } from '../context/ThemeContext';
import { SettingsTopBar, SettingsTitle } from '../components/settings/SettingsUI';
import { DefaultPersonAvatar } from '../components/common/DefaultPersonAvatar';
import { Course, useCourses } from '../lib/courses-data';
import { StudyMaterial } from '../lib/study-materials';
import { StudyDocumentPicker } from '../components/study/StudyDocumentPicker';
import {
  DEFAULT_STUDY_COUNT,
  EMPTY_STATS,
  STUDY_COUNTS,
  StudyMode,
  fetchLeaderboard,
  fetchMyStudyStats,
  getPreferredStudyCount,
  isStudyNotSetUp,
  setPreferredStudyCount,
} from '../lib/study';

/** Study hub: streak / XP / rank, pick a course or topic, and a peek at the class leaderboard. */
export default function StudyScreen() {
  const { colors, isDarkMode } = useTheme();
  const softCard = softCardStyle(colors, isDarkMode);
  const [customTopic, setCustomTopic] = useState('');
  const [count, setCount] = useState<number>(DEFAULT_STUDY_COUNT);

  useEffect(() => {
    getPreferredStudyCount().then(setCount).catch(() => {});
  }, []);

  const chooseCount = (n: number) => {
    setCount(n);
    setPreferredStudyCount(n).catch(() => {});
  };

  const { data: stats = EMPTY_STATS, error: statsError } = useQuery({
    queryKey: ['studyStats'],
    queryFn: fetchMyStudyStats,
    staleTime: 1000 * 30,
    retry: (count, err) => !isStudyNotSetUp(err) && count < 2,
  });
  const { data: board = [] } = useQuery({
    queryKey: ['leaderboard', 'week'],
    queryFn: () => fetchLeaderboard('week'),
    staleTime: 1000 * 30,
    retry: (count, err) => !isStudyNotSetUp(err) && count < 2,
  });
  const { data: courses = [] } = useCourses();

  const start = (mode: StudyMode, topic: string, title?: string, courseId?: string, doc?: StudyMaterial | null) => {
    router.push({
      pathname: '/study-session',
      params: {
        mode,
        topic,
        count: String(count),
        ...(title ? { title } : {}),
        ...(courseId ? { courseId } : {}),
        ...(doc ? { docId: doc.id, docUrl: doc.file_url, docName: doc.title } : {}),
      },
    });
  };

  // Course lessons start by choosing which document to study.
  const [picking, setPicking] = useState<{ mode: StudyMode; course: Course } | null>(null);
  const onPickDocument = (doc: StudyMaterial | null) => {
    if (!picking) return;
    const { mode, course } = picking;
    setPicking(null);
    start(mode, course.code, course.title, course.id, doc);
  };

  const fieldBg = isDarkMode ? 'rgba(255,255,255,0.07)' : '#ebebf0';
  const topic = customTopic.trim();
  const top3 = board.slice(0, 3);
  const me = board.find((r) => r.is_me);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />
      <StudyDocumentPicker
        visible={!!picking}
        courseId={picking?.course.id}
        courseLabel={picking ? `${picking.course.code} · ${picking.course.title}` : undefined}
        onPick={onPickDocument}
        onClose={() => setPicking(null)}
      />
      <SettingsTopBar />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <SettingsTitle title="Study" subtitle="Quick lessons from your courses. A little every day keeps your streak alive." />

        {statsError ? (
          <View style={[styles.notice, { backgroundColor: colors.peach }]}>
            <Text style={[styles.noticeText, { color: colors.peachText }]}>{(statsError as Error).message}</Text>
          </View>
        ) : null}

        {/* Stats */}
        <View style={styles.statRow}>
          <View style={[styles.stat, { backgroundColor: colors.peach }]}>
            <Flame size={22} color={colors.peachText} fill={colors.peachText} />
            <Text style={[styles.statValue, { color: colors.peachText }]}>{stats.streak}</Text>
            <Text style={[styles.statLabel, { color: colors.peachText }]}>day streak</Text>
          </View>
          <View style={[styles.stat, { backgroundColor: colors.lavender }]}>
            <Zap size={22} color={colors.lavenderText} fill={colors.lavenderText} />
            <Text style={[styles.statValue, { color: colors.lavenderText }]}>{stats.week_xp}</Text>
            <Text style={[styles.statLabel, { color: colors.lavenderText }]}>XP this week</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.85}
            onPress={() => router.push('/leaderboard')}
            style={[styles.stat, { backgroundColor: colors.mint }]}
          >
            <Medal size={22} color={colors.mintText} />
            <Text style={[styles.statValue, { color: colors.mintText }]}>{stats.week_rank ? `#${stats.week_rank}` : '–'}</Text>
            <Text style={[styles.statLabel, { color: colors.mintText }]}>class rank</Text>
          </TouchableOpacity>
        </View>

        {/* Round length */}
        <Text style={[styles.section, { color: colors.text }]}>Questions per round</Text>
        <View style={styles.countRow} accessibilityRole="radiogroup">
          {STUDY_COUNTS.map((n) => {
            const on = n === count;
            return (
              <TouchableOpacity
                key={n}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${n} questions`}
                onPress={() => chooseCount(n)}
                style={[styles.countChip, { backgroundColor: on ? colors.text : fieldBg }]}
              >
                <Text style={[styles.countText, { color: on ? colors.background : colors.text }]}>{n}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          Course lessons and cards are made from your class's uploaded PDFs and images. You choose the file. Rounds over 25 take a little longer to prepare.
        </Text>

        {/* Courses */}
        <Text style={[styles.section, { color: colors.text }]}>Your courses</Text>
        {courses.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            Join your class to see your courses here, or study any topic below.
          </Text>
        ) : (
          courses.map((c, i) => (
            <View
              key={c.id ?? c.code}
              style={[styles.courseRow, i < courses.length - 1 && { borderBottomColor: colors.divider, borderBottomWidth: StyleSheet.hairlineWidth }]}
            >
              <View style={[styles.courseTile, { backgroundColor: (c as any).bg_color || colors.lavender }]}>
                <BookOpen size={18} color={c.accent_color || colors.lavenderText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.courseCode, { color: colors.text }]}>{c.code}</Text>
                <Text style={[styles.courseTitle, { color: colors.textMuted }]} numberOfLines={1}>
                  {c.title}
                </Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Start a lesson on ${c.title}`}
                style={[styles.chip, { backgroundColor: colors.text }]}
                onPress={() => setPicking({ mode: 'lesson', course: c })}
              >
                <Text style={[styles.chipText, { color: colors.background }]}>Lesson</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Flashcards for ${c.title}`}
                style={[styles.chip, { backgroundColor: fieldBg }]}
                onPress={() => setPicking({ mode: 'cards', course: c })}
              >
                <Text style={[styles.chipText, { color: colors.text }]}>Cards</Text>
              </TouchableOpacity>
            </View>
          ))
        )}

        {/* Any topic */}
        <Text style={[styles.section, { color: colors.text }]}>Any topic</Text>
        <View style={[styles.field, { backgroundColor: fieldBg }]}>
          <Sparkles size={18} color={colors.textMuted} />
          <TextInput
            style={[styles.input, { color: colors.text }]}
            placeholder="e.g. Photosynthesis, Contract law, Recursion"
            placeholderTextColor={colors.textMuted}
            value={customTopic}
            onChangeText={setCustomTopic}
            maxLength={80}
            returnKeyType="go"
            onSubmitEditing={() => topic && start('lesson', topic)}
          />
        </View>
        <View style={styles.topicButtons}>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={!topic}
            style={[styles.topicBtn, { backgroundColor: colors.primary, opacity: topic ? 1 : 0.35 }]}
            onPress={() => start('lesson', topic)}
          >
            <Zap size={17} color={colors.onPrimary} />
            <Text style={[styles.topicBtnText, { color: colors.onPrimary }]}>Lesson</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={!topic}
            style={[styles.topicBtn, { backgroundColor: fieldBg, opacity: topic ? 1 : 0.5 }]}
            onPress={() => start('cards', topic)}
          >
            <Layers size={17} color={colors.text} />
            <Text style={[styles.topicBtnText, { color: colors.text }]}>Flashcards</Text>
          </TouchableOpacity>
        </View>

        {/* Leaderboard peek */}
        <View style={styles.boardHead}>
          <Text style={[styles.section, { color: colors.text, marginTop: 0, marginBottom: 0 }]}>This week</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/leaderboard')} hitSlop={10}>
            <Text style={[styles.link, { color: colors.text }]}>See all</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.9}
          onPress={() => router.push('/leaderboard')}
          style={[styles.boardCard, softCard]}
        >
          {top3.length === 0 || top3.every((r) => r.xp === 0) ? (
            <Text style={[styles.empty, { color: colors.textMuted, marginBottom: 0 }]}>
              No one has studied yet this week. Finish a lesson to take first place.
            </Text>
          ) : (
            <>
              {top3.map((r) => (
                <View key={r.user_id} style={styles.boardRow}>
                  <Text style={[styles.boardRank, { color: colors.textMuted }]}>{r.rank}</Text>
                  {r.avatar_url ? (
                    <Image source={{ uri: r.avatar_url }} style={styles.avatar} />
                  ) : (
                    <DefaultPersonAvatar size={36} isDarkMode={isDarkMode} />
                  )}
                  <Text style={[styles.boardName, { color: colors.text }, r.is_me && { fontWeight: '700' }]} numberOfLines={1}>
                    {r.is_me ? 'You' : r.full_name}
                  </Text>
                  <Text style={[styles.boardXp, { color: colors.textSecondary }]}>{r.xp} XP</Text>
                </View>
              ))}
              {me && me.rank > 3 && (
                <View style={[styles.boardRow, styles.boardMe, { backgroundColor: colors.lavender }]}>
                  <Text style={[styles.boardRank, { color: colors.lavenderText }]}>{me.rank}</Text>
                  <Text style={[styles.boardName, { color: colors.lavenderText, fontWeight: '700' }]}>You</Text>
                  <Text style={[styles.boardXp, { color: colors.lavenderText }]}>{me.xp} XP</Text>
                </View>
              )}
            </>
          )}
          <View style={styles.boardFoot}>
            <Text style={[styles.link, { color: colors.textSecondary, textDecorationLine: 'none' }]}>Full class leaderboard</Text>
            <ChevronRight size={18} color={colors.textSecondary} />
          </View>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 4, paddingBottom: 48 },
  statRow: { flexDirection: 'row', gap: 10 },
  notice: { borderRadius: 18, padding: 14, marginBottom: 16 },
  noticeText: { fontSize: 14.5, lineHeight: 20, fontWeight: '500' },
  stat: { flex: 1, borderRadius: 22, paddingVertical: 16, paddingHorizontal: 12, gap: 4 },
  statValue: { fontSize: 24, fontWeight: '700', marginTop: 6 },
  statLabel: { fontSize: 12.5, fontWeight: '600' },
  section: { fontSize: 22, fontWeight: '600', letterSpacing: -0.3, marginTop: 32, marginBottom: 8 },
  empty: { fontSize: 15, lineHeight: 22, marginBottom: 4 },
  countRow: { flexDirection: 'row', gap: 8 },
  countChip: { flex: 1, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 15.5, fontWeight: '700' },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 10 },
  courseRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  courseTile: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  courseCode: { fontSize: 16, fontWeight: '600' },
  courseTitle: { fontSize: 13.5, marginTop: 1 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
  chipText: { fontSize: 13.5, fontWeight: '600' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 56, borderRadius: 14, paddingHorizontal: 16 },
  input: { flex: 1, height: '100%', fontSize: 16 },
  topicButtons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  topicBtn: { flex: 1, height: 50, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  topicBtnText: { fontSize: 15.5, fontWeight: '600' },
  boardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 32, marginBottom: 12 },
  link: { fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  boardCard: { borderRadius: 24, padding: 16, gap: 4 },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 4 },
  boardMe: { borderRadius: 14, paddingHorizontal: 10, marginTop: 4 },
  boardRank: { width: 22, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  boardName: { flex: 1, fontSize: 15.5 },
  boardXp: { fontSize: 14.5, fontWeight: '600' },
  boardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, paddingTop: 12, paddingHorizontal: 4 },
});
