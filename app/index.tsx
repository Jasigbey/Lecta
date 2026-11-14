import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  FlatList,
  Image,
  StatusBar,
  Platform,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  ArrowRight,
  ChevronLeft,
  Calendar,
  Megaphone,
  Sparkles,
  BookOpen,
  ShieldCheck,
  MessageSquare,
  HardDrive,
  Newspaper,
  CheckCircle2,
  Clock,
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface FloatingBadge {
  icon: any;
  iconColor: string;
  text: string;
  position: 'top-right' | 'top-left' | 'bottom-left' | 'bottom-right';
}

interface OnboardingSlide {
  id: string;
  tag: string;
  tagIcon: any;
  tagColor: string;
  titlePrefix: string;
  titleHighlight: string;
  titleSuffix?: string;
  subtitle: string;
  image: any;
  imageBg?: string;
  resizeMode?: 'cover' | 'contain';
  badges: FloatingBadge[];
}

const slides: OnboardingSlide[] = [
  {
    id: '1',
    tag: 'SMART ACADEMICS',
    tagIcon: Calendar,
    tagColor: '#0891b2',
    titlePrefix: 'Never Miss a Class\nor ',
    titleHighlight: 'Exam Deadline.',
    subtitle: 'Interactive schedule tracking, real-time lecture venue changes, and countdowns synced right in your pocket.',
    image: require('../assets/onboarding_digital_learning.jpg'),
    imageBg: '#1aa9ba',
    resizeMode: 'contain',
    badges: [
      {
        icon: Clock,
        iconColor: '#0891b2',
        text: 'Live Schedule Sync',
        position: 'top-right',
      },
      {
        icon: CheckCircle2,
        iconColor: '#10b981',
        text: '15m Venue Alert',
        position: 'bottom-left',
      },
    ],
  },
  {
    id: '2',
    tag: 'CAMPUS COMMUNITY',
    tagIcon: Megaphone,
    tagColor: '#0284c7',
    titlePrefix: 'Connect Directly With\n',
    titleHighlight: 'Reps & Classmates.',
    subtitle: 'Official course announcements, pinned notices, peer chat rooms, and material sharing without WhatsApp clutter.',
    image: require('../assets/onboarding_collaborate.jpg'),
    imageBg: '#ffffff',
    resizeMode: 'contain',
    badges: [
      {
        icon: ShieldCheck,
        iconColor: '#0284c7',
        text: 'Verified Rep Notices',
        position: 'top-right',
      },
      {
        icon: MessageSquare,
        iconColor: '#10b981',
        text: 'Direct Class Chat',
        position: 'bottom-left',
      },
    ],
  },
  {
    id: '3',
    tag: 'AI ACADEMIC COPILOT',
    tagIcon: Sparkles,
    tagColor: '#8b5cf6',
    titlePrefix: 'Study Smarter With\n',
    titleHighlight: 'Personal AI.',
    subtitle: 'Instant concept explanations, automated practice quizzes, and lecture summaries tailored right to your syllabus.',
    image: require('../assets/onboarding_brain_tech.jpg'),
    imageBg: '#ffffff',
    resizeMode: 'contain',
    badges: [
      {
        icon: Sparkles,
        iconColor: '#a855f7',
        text: '24/7 AI Course Tutor',
        position: 'top-left',
      },
      {
        icon: CheckCircle2,
        iconColor: '#10b981',
        text: 'Instant Quiz Gen',
        position: 'top-right',
      },
    ],
  },
  {
    id: '4',
    tag: 'OFFLINE VAULT & NEWS',
    tagIcon: HardDrive,
    tagColor: '#10b981',
    titlePrefix: 'Learn Anywhere,\nEven ',
    titleHighlight: 'Without Data.',
    subtitle: 'Save PDFs and lecture slides directly into your offline vault, and swipe to browse breaking campus stories.',
    image: require('../assets/onboarding_vault.jpg'),
    imageBg: '#ffffff',
    resizeMode: 'contain',
    badges: [
      {
        icon: HardDrive,
        iconColor: '#10b981',
        text: '100% Offline Vault',
        position: 'top-left',
      },
      {
        icon: Newspaper,
        iconColor: '#f59e0b',
        text: 'Swipe for Campus News',
        position: 'bottom-right',
      },
    ],
  },
];

export default function OnboardingScreen() {
  const { colors, isDarkMode } = useTheme();
  const { isAuthenticated, isLoading } = useAuth();
  const [currentIndex, setCurrentIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);

  // Handle completion: route to dashboard if logged in, or login screen if guest
  const handleComplete = () => {
    if (isAuthenticated) {
      router.replace('/(tabs)/dashboard');
    } else {
      router.replace('/login');
    }
  };

  const goNext = () => {
    if (currentIndex < slides.length - 1) {
      flatListRef.current?.scrollToIndex({ index: currentIndex + 1, animated: true });
      setCurrentIndex(currentIndex + 1);
    } else {
      handleComplete();
    }
  };

  const goPrev = () => {
    if (currentIndex > 0) {
      flatListRef.current?.scrollToIndex({ index: currentIndex - 1, animated: true });
      setCurrentIndex(currentIndex - 1);
    }
  };

  const goToSlide = (index: number) => {
    flatListRef.current?.scrollToIndex({ index, animated: true });
    setCurrentIndex(index);
  };

  const isLastSlide = currentIndex === slides.length - 1;
  const currentSlide = slides[currentIndex];

  return (
    <View style={[styles.root, { backgroundColor: isDarkMode ? '#000000' : '#ffffff' }]}>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />

      {/* Ambient background glow orbs */}
      <View
        style={[
          styles.glowOrbTop,
          {
            backgroundColor: currentSlide.tagColor,
            opacity: isDarkMode ? 0.16 : 0.08,
          },
        ]}
      />
      <View
        style={[
          styles.glowOrbBottom,
          {
            backgroundColor: currentSlide.tagColor,
            opacity: isDarkMode ? 0.12 : 0.06,
          },
        ]}
      />

      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Top Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View
              style={[
                styles.logoWrap,
                {
                  backgroundColor: isDarkMode ? '#171717' : '#eff6ff',
                  borderColor: isDarkMode ? '#262626' : '#dbeafe',
                },
              ]}
            >
              <Image
                source={require('../assets/App_Logo.png')}
                style={styles.logoImage}
                resizeMode="cover"
              />
            </View>
            <View>
              <Text style={[styles.brandText, { color: colors.text }]}>LECTA</Text>
              <Text style={[styles.brandSub, { color: colors.textMuted }]}>STUDENT PORTAL</Text>
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.skipBtn,
              {
                backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)',
                borderColor: colors.cardBorder,
              },
            ]}
            onPress={handleComplete}
            activeOpacity={0.7}
          >
            <Text style={[styles.skipText, { color: colors.textSecondary }]}>
              {isAuthenticated ? 'Dashboard →' : 'Skip'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Carousel Slides */}
        <FlatList
          ref={flatListRef}
          data={slides}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          keyExtractor={(item) => item.id}
          onMomentumScrollEnd={(e) => {
            const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
            if (index >= 0 && index < slides.length) {
              setCurrentIndex(index);
            }
          }}
          renderItem={({ item }) => {
            const TagIcon = item.tagIcon;

            return (
              <View style={styles.slide}>
                {/* Visual Showcase Card */}
                <View
                  style={[
                    styles.imageFrame,
                    {
                      backgroundColor: item.imageBg || (isDarkMode ? '#0d0d0d' : '#f8fafc'),
                      borderColor: item.imageBg
                        ? (isDarkMode ? `${item.tagColor}55` : `${item.tagColor}30`)
                        : (isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'),
                      shadowColor: item.tagColor || '#000000',
                      shadowOpacity: item.imageBg ? (isDarkMode ? 0.35 : 0.2) : 0.16,
                    },
                  ]}
                >
                  <Image
                    source={item.image}
                    style={styles.heroImage}
                    resizeMode={item.resizeMode || 'cover'}
                  />

                  {/* Subtle bottom gradient tint */}
                  {!item.imageBg && (
                    <View
                      style={[
                        styles.imageVignette,
                        {
                          backgroundColor: isDarkMode
                            ? 'rgba(0,0,0,0.35)'
                            : 'rgba(255,255,255,0.1)',
                        },
                      ]}
                    />
                  )}

                  {/* Contextual Floating Micro-UI Badges */}
                  {item.badges.map((badge: FloatingBadge, bIdx: number) => {
                    const BadgeIcon = badge.icon;
                    const posStyle =
                      badge.position === 'top-right'
                        ? styles.badgeTopRight
                        : badge.position === 'top-left'
                        ? styles.badgeTopLeft
                        : badge.position === 'bottom-left'
                        ? styles.badgeBottomLeft
                        : styles.badgeBottomRight;

                    return (
                      <View
                        key={`badge-${bIdx}`}
                        style={[
                          styles.floatingBadge,
                          posStyle,
                          {
                            backgroundColor: isDarkMode
                              ? 'rgba(18, 18, 18, 0.92)'
                              : 'rgba(255, 255, 255, 0.95)',
                            borderColor: isDarkMode
                              ? 'rgba(255, 255, 255, 0.14)'
                              : 'rgba(0, 0, 0, 0.08)',
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.badgeIconWrap,
                            { backgroundColor: badge.iconColor + '18' },
                          ]}
                        >
                          <BadgeIcon size={12} color={badge.iconColor} strokeWidth={2.4} />
                        </View>
                        <Text
                          style={[
                            styles.badgeLabel,
                            { color: isDarkMode ? '#f1f5f9' : '#1e293b' },
                          ]}
                        >
                          {badge.text}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {/* Content Block */}
                <View style={styles.textBlock}>
                  {/* Category Pill */}
                  <View
                    style={[
                      styles.categoryPill,
                      {
                        backgroundColor: item.tagColor + '15',
                        borderColor: item.tagColor + '30',
                      },
                    ]}
                  >
                    <TagIcon size={12} color={item.tagColor} strokeWidth={2.4} />
                    <Text style={[styles.categoryPillText, { color: item.tagColor }]}>
                      {item.tag}
                    </Text>
                  </View>

                  {/* Headline */}
                  <Text style={[styles.title, { color: colors.text }]}>
                    {item.titlePrefix}
                    <Text style={{ color: colors.primary }}>
                      {item.titleHighlight}
                    </Text>
                    {item.titleSuffix || ''}
                  </Text>

                  {/* Subtitle */}
                  <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                    {item.subtitle}
                  </Text>
                </View>
              </View>
            );
          }}
        />

        {/* Footer Navigation Bar */}
        <View style={styles.footer}>
          {/* Animated Dots Indicator */}
          <View style={styles.dotsRow}>
            {slides.map((_, i) => {
              const isActive = i === currentIndex;
              return (
                <TouchableOpacity
                  key={`dot-${i}`}
                  onPress={() => goToSlide(i)}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.dot,
                      isActive
                        ? [
                            styles.dotActive,
                            { backgroundColor: colors.primary, shadowColor: colors.primary },
                          ]
                        : [
                            styles.dotInactive,
                            {
                              backgroundColor: isDarkMode
                                ? '#27272a'
                                : '#cbd5e1',
                            },
                          ],
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Action Buttons Row */}
          <View style={styles.actionRow}>
            {currentIndex > 0 && (
              <TouchableOpacity
                style={[
                  styles.backBtn,
                  {
                    backgroundColor: isDarkMode ? '#141414' : '#f1f5f9',
                    borderColor: colors.cardBorder,
                  },
                ]}
                onPress={goPrev}
                activeOpacity={0.8}
              >
                <ChevronLeft size={22} color={colors.text} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: colors.primary,
                  shadowColor: colors.primary,
                  flex: currentIndex > 0 ? 1 : 1,
                },
              ]}
              onPress={goNext}
              activeOpacity={0.86}
            >
              <Text style={styles.primaryBtnText}>
                {isLastSlide ? 'Get Started' : 'Continue'}
              </Text>
              <ArrowRight size={18} color="#ffffff" strokeWidth={2.5} />
            </TouchableOpacity>
          </View>

          {/* Direct Sign-In Link */}
          <View style={styles.signInRow}>
            <Text style={[styles.signInHint, { color: colors.textMuted }]}>
              Already have an account?{' '}
            </Text>
            <TouchableOpacity onPress={handleComplete} activeOpacity={0.7}>
              <Text style={[styles.signInLink, { color: colors.primary }]}>Sign In</Text>
            </TouchableOpacity>
          </View>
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

  /* Glow orbs */
  glowOrbTop: {
    position: 'absolute',
    top: -80,
    right: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
  },
  glowOrbBottom: {
    position: 'absolute',
    bottom: -100,
    left: -80,
    width: 260,
    height: 260,
    borderRadius: 130,
  },

  /* Header */
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoWrap: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: 36,
    height: 36,
  },
  brandText: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  brandSub: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: -1,
  },
  skipBtn: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '700',
  },

  /* Slide */
  slide: {
    width: SCREEN_WIDTH,
    paddingHorizontal: 22,
    alignItems: 'center',
  },

  /* Image Frame */
  imageFrame: {
    width: SCREEN_WIDTH - 44,
    height: Math.min(SCREEN_HEIGHT * 0.4, 320),
    borderRadius: 28,
    borderWidth: 1.5,
    overflow: 'hidden',
    position: 'relative',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 8,
    marginTop: 6,
    marginBottom: 24,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  imageVignette: {
    ...StyleSheet.absoluteFill,
  },

  /* Floating Badges */
  floatingBadge: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 5,
  },
  badgeTopRight: {
    top: 14,
    right: 14,
  },
  badgeTopLeft: {
    top: 14,
    left: 14,
  },
  badgeBottomLeft: {
    bottom: 14,
    left: 14,
  },
  badgeBottomRight: {
    bottom: 14,
    right: 14,
  },
  badgeIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeLabel: {
    fontSize: 11,
    fontWeight: '700',
  },

  /* Text Block */
  textBlock: {
    width: '100%',
    paddingHorizontal: 4,
    alignItems: 'flex-start',
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 12,
  },
  categoryPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: SCREEN_WIDTH < 380 ? 26 : 30,
    fontWeight: '800',
    lineHeight: SCREEN_WIDTH < 380 ? 34 : 38,
    letterSpacing: -0.4,
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '400',
  },

  /* Footer */
  footer: {
    paddingHorizontal: 22,
    paddingBottom: Platform.OS === 'ios' ? 12 : 20,
    paddingTop: 8,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  dot: {
    height: 7,
    borderRadius: 999,
  },
  dotActive: {
    width: 28,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 3,
  },
  dotInactive: {
    width: 7,
  },

  /* Actions */
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  backBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    height: 52,
    borderRadius: 999,
    paddingHorizontal: 24,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  /* Sign in link */
  signInRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 2,
  },
  signInHint: {
    fontSize: 13,
    fontWeight: '500',
  },
  signInLink: {
    fontSize: 13,
    fontWeight: '700',
  },
});
