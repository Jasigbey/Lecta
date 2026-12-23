import React, { useState } from 'react';
import { FlatList, Image, RefreshControl, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Crown, Zap } from 'lucide-react-native';
import Reanimated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';
import { SettingsTopBar, SettingsTitle } from '../components/settings/SettingsUI';
import { DefaultPersonAvatar } from '../components/common/DefaultPersonAvatar';
import { useLogoRefresh } from '../components/common/LogoRefresh';
import { LeaderboardRow, fetchLeaderboard, isStudyNotSetUp } from '../lib/study';

type Period = 'week' | 'all';

function Avatar({ row, size, isDarkMode }: { row: LeaderboardRow; size: number; isDarkMode: boolean }) {
  return row.avatar_url ? (
    <Image source={{ uri: row.avatar_url }} style={{ width: size, height: size, borderRadius: size / 2 }} />
  ) : (
    <DefaultPersonAvatar size={size} isDarkMode={isDarkMode} />
  );
}

/** Class leaderboard: podium for the top three, then everyone else; you are highlighted. */
export default function LeaderboardScreen() {
  const { colors, isDarkMode } = useTheme();
  const [period, setPeriod] = useState<Period>('week');

  const { data: rows = [], isLoading, isRefetching, refetch, error } = useQuery({
    queryKey: ['leaderboard', period],
    queryFn: () => fetchLeaderboard(period),
    staleTime: 1000 * 30,
    retry: (count, err) => !isStudyNotSetUp(err) && count < 2,
  });
  const refresh = useLogoRefresh(isRefetching);

  const ranked = rows.filter((r) => r.xp > 0);
  const podium = ranked.slice(0, 3);
  const rest = rows.filter((r) => !podium.includes(r));
  const me = rows.find((r) => r.is_me);

  // Medal tones for 1st / 2nd / 3rd.
  const medal = [
    { bg: '#f6e7b8', fg: '#9a7414' },
    { bg: isDarkMode ? '#2c2c33' : '#e7e7ee', fg: colors.textSecondary },
    { bg: colors.peach, fg: colors.peachText },
  ];
  // Visual order on the podium: 2nd · 1st · 3rd.
  const podiumOrder = [podium[1], podium[0], podium[2]].filter(Boolean) as LeaderboardRow[];

  const header = (
    <View>
      <SettingsTitle
        title="Leaderboard"
        subtitle={period === 'week' ? 'Your class this week. Resets every Monday.' : 'Your class, all time.'}
      />

      <View style={[styles.segment, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.07)' : '#e8e8ec' }]}>
        {(['week', 'all'] as Period[]).map((p) => {
          const active = p === period;
          return (
            <TouchableOpacity
              key={p}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setPeriod(p)}
              style={[styles.segmentBtn, active && { backgroundColor: colors.card }]}
            >
              <Text style={[styles.segmentText, { color: active ? colors.text : colors.textMuted }]}>
                {p === 'week' ? 'This week' : 'All time'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {podium.length > 0 && (
        <View style={styles.podium}>
          {podiumOrder.map((r) => {
            const place = r.rank;
            const m = medal[Math.min(place, 3) - 1];
            const first = place === 1;
            return (
              <Reanimated.View
                key={r.user_id}
                entering={FadeInDown.delay(first ? 0 : 120).reduceMotion(ReduceMotion.System)}
                style={styles.podiumCol}
              >
                {first && <Crown size={22} color={medal[0].fg} fill={medal[0].bg} style={{ marginBottom: 4 }} />}
                <View style={[styles.podiumAvatar, { borderColor: m.bg }]}>
                  <Avatar row={r} size={first ? 72 : 58} isDarkMode={isDarkMode} />
                </View>
                <Text style={[styles.podiumName, { color: colors.text }]} numberOfLines={1}>
                  {r.is_me ? 'You' : r.full_name.split(' ')[0]}
                </Text>
                <Text style={[styles.podiumXp, { color: colors.textMuted }]}>{r.xp} XP</Text>
                <View style={[styles.block, { backgroundColor: m.bg, height: first ? 92 : place === 2 ? 70 : 54 }]}>
                  <Text style={[styles.blockRank, { color: m.fg }]}>{place}</Text>
                </View>
              </Reanimated.View>
            );
          })}
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />
      <SettingsTopBar />
      <View style={{ flex: 1 }}>
        <FlatList
          onScroll={refresh.onScroll}
          scrollEventThrottle={16}
          data={isLoading ? [] : rest}
          keyExtractor={(r) => r.user_id}
          contentContainerStyle={styles.content}
          ListHeaderComponent={header}
          refreshControl={<RefreshControl {...refresh.refreshProps} refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
          ListEmptyComponent={
            isLoading ? (
              <LogoSpinner color={colors.textMuted} style={{ marginTop: 40 }} />
            ) : error ? (
              <Text style={[styles.empty, { color: colors.textMuted, marginTop: 30 }]}>{(error as Error).message || "Couldn't load the leaderboard. Pull down to try again."}</Text>
            ) : podium.length === 0 ? (
              <View style={styles.emptyWrap}>
                <View style={[styles.emptyIcon, { backgroundColor: colors.lavender }]}>
                  <Zap size={26} color={colors.lavenderText} fill={colors.lavenderText} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>The board is empty</Text>
                <Text style={[styles.empty, { color: colors.textMuted }]}>Finish a lesson to put your class on the board.</Text>
              </View>
            ) : undefined
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.row,
                { borderBottomColor: colors.divider },
                item.is_me && [styles.meRow, { backgroundColor: colors.lavender }],
              ]}
            >
              <Text style={[styles.rank, { color: item.is_me ? colors.lavenderText : colors.textMuted }]}>{item.xp > 0 ? item.rank : '–'}</Text>
              <Avatar row={item} size={42} isDarkMode={isDarkMode} />
              <Text
                style={[styles.name, { color: item.is_me ? colors.lavenderText : colors.text }, item.is_me && { fontWeight: '700' }]}
                numberOfLines={1}
              >
                {item.is_me ? 'You' : item.full_name}
              </Text>
              <Text style={[styles.xp, { color: item.is_me ? colors.lavenderText : colors.textSecondary }]}>{item.xp} XP</Text>
            </View>
          )}
          ListFooterComponent={
            me && me.xp === 0 && !isLoading ? (
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.cta, { backgroundColor: colors.primary }]}
                onPress={() => router.push('/study')}
              >
                <Text style={[styles.ctaText, { color: colors.onPrimary }]}>Start a lesson</Text>
              </TouchableOpacity>
            ) : undefined
          }
        />
        {refresh.indicator}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 4, paddingBottom: 48 },
  segment: { flexDirection: 'row', borderRadius: 999, padding: 4, marginBottom: 26 },
  segmentBtn: { flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: 'center' },
  segmentText: { fontSize: 14.5, fontWeight: '600' },
  podium: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10, marginBottom: 18 },
  podiumCol: { flex: 1, alignItems: 'center' },
  podiumAvatar: { borderWidth: 3, borderRadius: 999, padding: 2 },
  podiumName: { fontSize: 15, fontWeight: '600', marginTop: 8, maxWidth: '100%' },
  podiumXp: { fontSize: 13, marginTop: 2, marginBottom: 10 },
  block: { alignSelf: 'stretch', borderTopLeftRadius: 16, borderTopRightRadius: 16, alignItems: 'center', paddingTop: 10 },
  blockRank: { fontSize: 22, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  meRow: { borderRadius: 18, paddingHorizontal: 12, borderBottomWidth: 0, marginVertical: 4 },
  rank: { width: 26, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  name: { flex: 1, fontSize: 16 },
  xp: { fontSize: 15, fontWeight: '600' },
  emptyWrap: { alignItems: 'center', marginTop: 30, paddingHorizontal: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { fontSize: 20, fontWeight: '700', marginBottom: 6 },
  empty: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  cta: { height: 54, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  ctaText: { fontSize: 16.5, fontWeight: '600' },
});
