import React from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useTheme } from '../context/ThemeContext';
import { Logo3D } from '../components/common/Logo3D';

const APP_NAME = Constants.expoConfig?.name ?? 'Echo';
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

/** About: app icon, name and version, then a plain list of legal/support links. */
export default function AboutScreen() {
  const { colors } = useTheme();

  const rows: { label: string; onPress: () => void }[] = [
    { label: 'Terms of service', onPress: () => router.push({ pathname: '/legal', params: { doc: 'terms' } }) },
    { label: 'Privacy policy', onPress: () => router.push({ pathname: '/legal', params: { doc: 'privacy' } }) },
    { label: 'Help & feedback', onPress: () => router.push('/help-feedback') },
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      <View style={styles.topBar}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ChevronLeft size={28} color={colors.text} strokeWidth={1.8} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.iconTile}>
            <Logo3D size={108} animated={false} />
          </View>
          <Text style={[styles.appName, { color: colors.text }]}>{APP_NAME}</Text>
          <Text style={[styles.version, { color: colors.textMuted }]}>Version: {APP_VERSION}</Text>
        </View>

        <View style={styles.list}>
          {rows.map((row) => (
            <TouchableOpacity
              key={row.label}
              accessibilityRole="button"
              style={styles.row}
              activeOpacity={0.6}
              onPress={row.onPress}
            >
              <Text style={[styles.rowLabel, { color: colors.text }]}>{row.label}</Text>
              <ChevronRight size={20} color={colors.textMuted} strokeWidth={1.8} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <Text style={[styles.footer, { color: colors.textMuted }]}>Made for students, with care.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 50,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  hero: {
    alignItems: 'center',
    paddingTop: 34,
    paddingBottom: 46,
  },
  iconTile: {
    width: 108,
    height: 108,
    marginBottom: 16,
  },
  icon: { width: '100%', height: '100%' },
  appName: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  version: {
    fontSize: 14,
    marginTop: 4,
  },
  list: {},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 20,
  },
  rowLabel: {
    fontSize: 17,
  },
  footer: {
    textAlign: 'center',
    fontSize: 13,
    paddingBottom: 10,
  },
});
