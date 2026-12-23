import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { FadeIn, SlideInDown, ReduceMotion } from 'react-native-reanimated';
import { safeStorage } from '../../lib/storage';
import { useTheme } from '../../context/ThemeContext';
import { Logo3D } from './Logo3D';
import { TOUR_DONE_KEY, useTour } from '../../context/TourContext';
import { getNextFirstRunRoute } from '../../lib/first-run';

const LEGACY_KEY = '@lecta_onboarding_v1_done';

/**
 * First-run tutorial: a short welcome that explains the essentials and offers
 * the guided spotlight tour of the real screen. Shown once per device; the
 * tour can be replayed from Settings.
 */
export function OnboardingTips() {
  const { colors, isDarkMode } = useTheme();
  const { start } = useTour();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);

  // Re-check whenever Home regains focus, so the welcome appears right after
  // the consent and permission screens are done.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      (async () => {
        const done = (await safeStorage.getItem(TOUR_DONE_KEY)) === '1';
        if (done || (await getNextFirstRunRoute())) return;
        timer = setTimeout(() => alive && setVisible(true), 600);
      })().catch(() => {});
      return () => {
        alive = false;
        if (timer) clearTimeout(timer);
      };
    }, [])
  );

  const dismiss = () => {
    setVisible(false);
    safeStorage.setItem(TOUR_DONE_KEY, '1').catch(() => {});
    safeStorage.setItem(LEGACY_KEY, '1').catch(() => {});
  };

  const takeTour = () => {
    setVisible(false);
    safeStorage.setItem(LEGACY_KEY, '1').catch(() => {});
    setTimeout(() => start(), 350);
  };

  if (!visible) return null;

  // 3D emoji: Microsoft Fluent Emoji 3D (MIT).
  const points = [
    { img: require('../../assets/emoji/calendar.png'), bg: colors.lavender, text: 'Classes, deadlines and exams in one calm week view' },
    { img: require('../../assets/emoji/megaphone.png'), bg: colors.peach, text: 'Notices from your Course Rep and chats with classmates' },
    { img: require('../../assets/emoji/folder.png'), bg: colors.mint, text: 'Course materials you can save for offline reading' },
    { img: require('../../assets/emoji/sparkles.png'), bg: colors.lavender, text: 'An AI tutor for explanations and practice quizzes' },
  ];

  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={dismiss}>
      <Reanimated.View entering={FadeIn.duration(220)} style={[StyleSheet.absoluteFill, styles.backdrop]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel="Dismiss" />
      </Reanimated.View>

      <Reanimated.View
        entering={SlideInDown.springify().damping(22).stiffness(220).reduceMotion(ReduceMotion.System)}
        style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      >
        <View style={[styles.grabber, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.2)' : '#d9d9de' }]} />

        <View style={styles.logoTile}>
          <Logo3D size={60} animated={false} shadow={false} />
        </View>

        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          Welcome to Echo
        </Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Everything for your semester, in one place. Here's what you can do:
        </Text>

        <View style={styles.points}>
          {points.map((p) => {
            return (
              <View key={p.text} style={styles.point}>
                <View style={[styles.pointIcon, { backgroundColor: p.bg }]}>
                  <Image source={p.img} style={styles.pointEmoji} />
                </View>
                <Text style={[styles.pointText, { color: colors.text }]}>{p.text}</Text>
              </View>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={takeTour}
          style={[styles.primary, { backgroundColor: colors.primary }]}
        >
          <Text style={[styles.primaryText, { color: colors.onPrimary }]}>Take a quick tour</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={dismiss} style={styles.secondary} hitSlop={8}>
          <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>Maybe later</Text>
        </Pressable>
      </Reanimated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(15, 15, 25, 0.32)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingTop: 10,
  },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginBottom: 18 },
  logoTile: {
    width: 60,
    height: 60,
    marginBottom: 16,
  },
  logo: { width: '100%', height: '100%' },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { fontSize: 16, lineHeight: 23, marginTop: 8 },
  points: { marginTop: 20, gap: 14 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pointIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pointEmoji: { width: 28, height: 28 },
  pointText: { flex: 1, fontSize: 15.5, lineHeight: 21 },
  primary: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 26 },
  primaryText: { fontSize: 17, fontWeight: '600' },
  secondary: { alignSelf: 'center', paddingVertical: 14 },
  secondaryText: { fontSize: 15.5, fontWeight: '500' },
});
