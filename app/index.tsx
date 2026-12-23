import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  FlatList,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  AccessibilityInfo,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { Logo3D } from '../components/common/Logo3D';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// The orbit art is wider than the screen so the outer ring bleeds off the edges.
const ART = Math.min(SCREEN_WIDTH * 1.22, 540);
const ART_HEIGHT = Math.min(ART, SCREEN_HEIGHT * 0.56);
const RING_RADII = [0.17, 0.3, 0.45].map((f) => f * ART);

interface Slide {
  id: string;
  line1: string;
  line2: string;
  subtitle: string;
}

const slides: Slide[] = [
  {
    id: '1',
    line1: 'Never miss a class',
    line2: 'or a deadline',
    subtitle: 'Your timetable, venue changes and exam countdowns, synced in your pocket.',
  },
  {
    id: '2',
    line1: 'Stay close to',
    line2: 'your class',
    subtitle: 'Official notices from your Course Rep, class chats and shared materials in one place.',
  },
  {
    id: '3',
    line1: 'Study smarter',
    line2: 'with your AI tutor',
    subtitle: 'Clear explanations, practice quizzes and lecture summaries shaped to your courses.',
  },
  {
    id: '4',
    line1: 'Learn anywhere,',
    line2: 'even offline',
    subtitle: 'Save slides and PDFs to your offline vault, and swipe for the latest campus news.',
  },
];

type Tone = 'lavender' | 'peach' | 'mint' | 'sky';

// 3D emoji (Microsoft Fluent Emoji 3D, MIT) placed on the rings.
// angle: degrees, 0 = right, clockwise. slide: which caption it belongs to (-1 = always calm).
// Faces sit in pastel bubbles; objects float freely with a slight tilt.
const CHIPS: {
  img: any;
  kind: 'face' | 'object';
  ring: number;
  angle: number;
  slide: number;
  size: number;
  tone?: Tone;
  tilt?: number;
}[] = [
  { img: require('../assets/emoji/calendar.png'), kind: 'object', ring: 1, angle: -150, slide: 0, size: 62, tilt: -12 },
  { img: require('../assets/emoji/student1.png'), kind: 'face', ring: 1, angle: -45, slide: -1, size: 56, tone: 'peach' },
  { img: require('../assets/emoji/sparkles.png'), kind: 'object', ring: 1, angle: 35, slide: 2, size: 52, tilt: 8 },
  { img: require('../assets/emoji/books.png'), kind: 'object', ring: 1, angle: 115, slide: 2, size: 58, tilt: -8 },
  { img: require('../assets/emoji/student3.png'), kind: 'face', ring: 1, angle: 195, slide: -1, size: 52, tone: 'sky' },
  { img: require('../assets/emoji/alarm.png'), kind: 'object', ring: 2, angle: -112, slide: 0, size: 56, tilt: 10 },
  { img: require('../assets/emoji/student2.png'), kind: 'face', ring: 2, angle: -62, slide: -1, size: 58, tone: 'mint' },
  { img: require('../assets/emoji/megaphone.png'), kind: 'object', ring: 2, angle: -10, slide: 1, size: 62, tilt: -14 },
  { img: require('../assets/emoji/speech.png'), kind: 'object', ring: 2, angle: 40, slide: 1, size: 54, tilt: 6 },
  { img: require('../assets/emoji/student4.png'), kind: 'face', ring: 2, angle: 92, slide: -1, size: 56, tone: 'lavender' },
  { img: require('../assets/emoji/globe.png'), kind: 'object', ring: 2, angle: 145, slide: 3, size: 62, tilt: -6 },
  { img: require('../assets/emoji/folder.png'), kind: 'object', ring: 2, angle: 200, slide: 3, size: 56, tilt: 12 },
];

export default function OnboardingScreen() {
  const { colors, isDarkMode } = useTheme();
  const { isAuthenticated } = useAuth();
  const insets = useSafeAreaInsets();
  const [currentIndex, setCurrentIndex] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);
  const spin = useRef(new Animated.Value(0)).current;

  // Slow, continuous orbit (paused when the system asks for reduced motion).
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(
        Animated.timing(spin, { toValue: 1, duration: 120000, easing: Easing.linear, useNativeDriver: true })
      );
      loop.start();
    });
    return () => loop?.stop();
  }, [spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const counterRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });

  const tones: Record<Tone, { bg: string; fg: string }> = {
    lavender: { bg: colors.lavender, fg: colors.lavenderText },
    peach: { bg: colors.peach, fg: colors.peachText },
    mint: { bg: colors.mint, fg: colors.mintText },
    sky: { bg: isDarkMode ? '#1c2a3d' : '#dce9fb', fg: isDarkMode ? '#a9c8f0' : '#3b6fb6' },
  };

  const ringColor = isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.95)';
  const gradTop = isDarkMode ? '#151a2c' : '#e4ecfb';
  const gradBottom = isDarkMode ? '#23181b' : '#fcece4';
  const headlineFrom = isDarkMode ? '#a9c8f0' : '#4f7fd6';
  const headlineMid = isDarkMode ? '#c4c4f5' : '#8a63d2';
  const headlineTo = isDarkMode ? '#f0bfa6' : '#e0795a';

  const handleComplete = () => {
    router.replace(isAuthenticated ? '/(tabs)/dashboard' : '/login');
  };

  const goTo = (index: number) => {
    listRef.current?.scrollToIndex({ index, animated: true });
    setCurrentIndex(index);
  };

  const isLast = currentIndex === slides.length - 1;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Soft pastel wash */}
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="wash" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={gradTop} />
            <Stop offset="55%" stopColor={colors.background} />
            <Stop offset="100%" stopColor={gradBottom} />
          </LinearGradient>
          <RadialGradient id="core" cx="50%" cy="34%" r="45%">
            <Stop offset="0%" stopColor={colors.peach} stopOpacity={isDarkMode ? 0.35 : 0.7} />
            <Stop offset="100%" stopColor={colors.peach} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#wash)" />
        <Rect width="100%" height="100%" fill="url(#core)" />
      </Svg>

      <SafeAreaView style={{ flex: 1 }} edges={['bottom']}>
        {/* Skip */}
        {!isAuthenticated && !isLast && (
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.skip, { top: insets.top + 8 }]}
            onPress={handleComplete}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={[styles.skipText, { color: colors.textSecondary }]}>Skip</Text>
          </TouchableOpacity>
        )}

        {/* Orbit art */}
        <View style={[styles.artWrap, { height: ART_HEIGHT + insets.top, paddingTop: insets.top }]} pointerEvents="none">
          <View style={{ width: ART, height: ART, marginTop: (ART_HEIGHT - ART) / 2 }}>
            {/* Rings */}
            {RING_RADII.map((r) => (
              <View
                key={r}
                style={[
                  styles.ring,
                  {
                    width: r * 2,
                    height: r * 2,
                    borderRadius: r,
                    left: ART / 2 - r,
                    top: ART / 2 - r,
                    borderColor: ringColor,
                  },
                ]}
              />
            ))}

            {/* Centre mark: the app logo */}
            <View style={{ position: 'absolute', left: ART / 2 - 40, top: ART / 2 - 40 }}>
              <Logo3D size={80} />
            </View>

            {/* Orbiting chips */}
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
              {CHIPS.map((chip, i) => {
                const r = RING_RADII[chip.ring];
                const a = (chip.angle * Math.PI) / 180;
                const cx = ART / 2 + r * Math.cos(a);
                const cy = ART / 2 + r * Math.sin(a);
                const active = chip.slide === currentIndex;
                const size = chip.size * (active ? 1.16 : 1);
                const isFace = chip.kind === 'face';
                return (
                  <Animated.View
                    key={i}
                    style={[
                      isFace ? styles.chip : styles.sticker,
                      {
                        width: size,
                        height: size,
                        left: cx - size / 2,
                        top: cy - size / 2,
                        opacity: active || chip.slide === -1 ? 1 : 0.82,
                        transform: [{ rotate: counterRotate }, { rotate: `${chip.tilt ?? 0}deg` }],
                      },
                      isFace && {
                        borderRadius: size / 2,
                        backgroundColor: tones[chip.tone ?? 'lavender'].bg,
                        borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : '#ffffff',
                      },
                    ]}
                  >
                    <Image
                      source={chip.img}
                      style={isFace ? styles.faceImg : styles.objectImg}
                      resizeMode="contain"
                    />
                  </Animated.View>
                );
              })}
            </Animated.View>
          </View>
        </View>

        {/* Wordmark */}
        <View style={styles.wordmarkRow}>
          <Text style={[styles.wordmark, { color: colors.textMuted }]}>echo</Text>
          <Sparkles size={13} color={colors.textMuted} style={{ marginTop: -10 }} />
        </View>

        {/* Swipeable captions */}
        <FlatList
          ref={listRef}
          data={slides}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.id}
          style={styles.captions}
          onMomentumScrollEnd={(e) => {
            const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
            if (index >= 0 && index < slides.length) setCurrentIndex(index);
          }}
          renderItem={({ item }) => (
            <View style={styles.caption}>
              <Text style={[styles.line1, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                {item.line1}
              </Text>
              <Svg width="100%" height={46}>
                <Defs>
                  <LinearGradient id={`hl-${item.id}`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0%" stopColor={headlineFrom} />
                    <Stop offset="50%" stopColor={headlineMid} />
                    <Stop offset="100%" stopColor={headlineTo} />
                  </LinearGradient>
                </Defs>
                <SvgText
                  x="50%"
                  y={36}
                  textAnchor="middle"
                  fontSize={SCREEN_WIDTH < 380 ? 30 : 34}
                  fontWeight="600"
                  fill={`url(#hl-${item.id})`}
                >
                  {item.line2}
                </SvgText>
              </Svg>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>{item.subtitle}</Text>
            </View>
          )}
        />

        {/* Footer */}
        <View style={styles.footer}>
          <View style={styles.dots}>
            {slides.map((_, i) => (
              <TouchableOpacity
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`Go to slide ${i + 1}`}
                onPress={() => goTo(i)}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              >
                <View
                  style={[
                    styles.dot,
                    {
                      width: i === currentIndex ? 22 : 7,
                      backgroundColor: i === currentIndex ? colors.text : isDarkMode ? '#3f3f46' : '#d4d4dc',
                    },
                  ]}
                />
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.86}
            onPress={() =>
              isLast
                ? isAuthenticated
                  ? handleComplete()
                  : router.replace('/signup')
                : goTo(currentIndex + 1)
            }
          >
            <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
              {isLast ? 'Get started' : 'Continue'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity accessibilityRole="button" onPress={handleComplete} style={styles.signIn}>
            <Text style={[styles.signInText, { color: colors.textSecondary }]}>
              I already have an account
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  skip: {
    position: 'absolute',
    right: 22,
    zIndex: 10,
  },
  skipText: {
    fontSize: 15,
    fontWeight: '500',
  },
  artWrap: {
    width: SCREEN_WIDTH,
    alignItems: 'center',
    overflow: 'visible',
  },
  ring: {
    position: 'absolute',
    borderWidth: 1.5,
  },
  core: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 17,
    overflow: 'hidden',
    backgroundColor: '#0a0a0a',
    shadowColor: '#1e1e3c',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  coreLogo: {
    width: '100%',
    height: '100%',
  },
  sticker: {
    position: 'absolute',
    shadowColor: '#1e1e3c',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 6 },
  },
  objectImg: { width: '100%', height: '100%' },
  faceImg: { width: '86%', height: '86%', marginTop: '14%' },
  chip: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    shadowColor: '#1e1e3c',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    gap: 1,
  },
  wordmark: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  captions: {
    flexGrow: 0,
    marginTop: 8,
  },
  caption: {
    width: SCREEN_WIDTH,
    paddingHorizontal: 28,
    alignItems: 'center',
  },
  line1: {
    fontSize: SCREEN_WIDTH < 380 ? 30 : 34,
    fontWeight: '600',
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15.5,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 6,
  },
  footer: {
    marginTop: 'auto',
    paddingHorizontal: 24,
    paddingBottom: 10,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
    marginBottom: 20,
  },
  dot: {
    height: 7,
    borderRadius: 999,
  },
  primaryBtn: {
    height: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 17,
    fontWeight: '600',
  },
  signIn: {
    alignSelf: 'center',
    paddingVertical: 14,
  },
  signInText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
