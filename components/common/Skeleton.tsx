import React, { useEffect, useRef } from 'react';
import {
  View,
  Animated,
  StyleSheet,
  ViewStyle,
  StyleProp,
  DimensionValue,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  color?: string;
}

/**
 * Base Shimmer Skeleton Element with smooth pulse animation
 */
export function Skeleton({
  width = '100%',
  height = 16,
  borderRadius = 8,
  style,
  color,
}: SkeletonProps) {
  const { isDarkMode } = useTheme();
  const opacityAnim = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacityAnim, {
          toValue: 0.85,
          duration: 850,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0.35,
          duration: 850,
          useNativeDriver: true,
        }),
      ])
    );
    animation.start();

    return () => animation.stop();
  }, [opacityAnim]);

  const defaultColor = color || (isDarkMode ? '#1c1c1e' : '#ececef');

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: defaultColor,
          opacity: opacityAnim,
        },
        style,
      ]}
    />
  );
}

/**
 * Skeleton for Dashboard Recent Files list
 */
export function DashboardRecentFilesSkeleton({ count = 3 }: { count?: number }) {
  const { colors } = useTheme();

  return (
    <View style={styles.filesContainer}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.fileCard,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
        >
          {/* File icon block */}
          <Skeleton width={42} height={42} borderRadius={12} />

          {/* Details lines */}
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width="75%" height={14} borderRadius={6} />
            <Skeleton width="45%" height={11} borderRadius={4} />
          </View>

          {/* Action icon placeholder */}
          <Skeleton width={28} height={28} borderRadius={14} />
        </View>
      ))}
    </View>
  );
}

/**
 * Skeleton for Dashboard Announcements Banner Previews
 */
export function DashboardAnnouncementsSkeleton({ count = 2 }: { count?: number }) {
  return (
    <View style={{ gap: 8, marginBottom: 10 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={{
            borderRadius: 14,
            padding: 12,
            backgroundColor: 'rgba(255, 255, 255, 0.14)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.22)',
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Skeleton width={55} height={16} borderRadius={999} color="rgba(255, 255, 255, 0.3)" />
            <Skeleton width={45} height={11} borderRadius={4} color="rgba(255, 255, 255, 0.25)" />
          </View>
          <Skeleton width="90%" height={14} borderRadius={4} color="rgba(255, 255, 255, 0.35)" />
        </View>
      ))}
    </View>
  );
}

/**
 * Skeleton for Course Materials / Documents Screen
 */
export function DocumentsSkeleton({ count = 2 }: { count?: number }) {
  const { colors } = useTheme();

  return (
    <View style={styles.docsContainer}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.courseGroupCard,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
        >
          {/* Course Group Header */}
          <View style={styles.courseGroupHeader}>
            <Skeleton width={44} height={44} borderRadius={14} />
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton width={70} height={12} borderRadius={999} />
              <Skeleton width="65%" height={15} borderRadius={6} />
              <Skeleton width="40%" height={11} borderRadius={4} />
            </View>
            <Skeleton width={20} height={20} borderRadius={10} />
          </View>

          {/* Document list items inside */}
          <View style={[styles.innerDocsList, { borderTopColor: colors.cardBorder }]}>
            {[1, 2].map((d) => (
              <View key={d} style={styles.docRowSkeleton}>
                <Skeleton width={38} height={38} borderRadius={11} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Skeleton width="80%" height={13} borderRadius={5} />
                  <Skeleton width="50%" height={10} borderRadius={4} />
                </View>
                <Skeleton width={28} height={28} borderRadius={14} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * Skeleton for Announcements Screen
 */
export function AnnouncementsSkeleton({ count = 3 }: { count?: number }) {
  const { colors } = useTheme();

  return (
    <View style={styles.announcementsContainer}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.announcementCard,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
        >
          {/* Top row */}
          <View style={styles.announcementTopRow}>
            <Skeleton width={38} height={38} borderRadius={12} />
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton width={90} height={12} borderRadius={999} />
              <Skeleton width="60%" height={15} borderRadius={6} />
            </View>
            <Skeleton width={60} height={12} borderRadius={999} />
          </View>

          {/* Body Lines */}
          <View style={{ gap: 6, marginVertical: 8 }}>
            <Skeleton width="100%" height={12} borderRadius={4} />
            <Skeleton width="90%" height={12} borderRadius={4} />
            <Skeleton width="65%" height={12} borderRadius={4} />
          </View>

          {/* Footer Row */}
          <View style={styles.announcementFooter}>
            <Skeleton width={110} height={10} borderRadius={4} />
            <Skeleton width={70} height={10} borderRadius={4} />
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * Skeleton for Calendar Deadlines & Events
 */
export function CalendarEventsSkeleton({ count = 3 }: { count?: number }) {
  const { colors } = useTheme();

  return (
    <View style={styles.calendarContainer}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.calendarCard,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
        >
          {/* Left accent strip */}
          <Skeleton width={4} height={44} borderRadius={2} />

          {/* Event info */}
          <View style={{ flex: 1, gap: 6, marginLeft: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Skeleton width={65} height={14} borderRadius={999} />
              <Skeleton width={50} height={12} borderRadius={999} />
            </View>
            <Skeleton width="85%" height={14} borderRadius={5} />
            <Skeleton width="45%" height={11} borderRadius={4} />
          </View>

          {/* Status pill */}
          <Skeleton width={60} height={20} borderRadius={999} />
        </View>
      ))}
    </View>
  );
}

/**
 * Skeleton for Chat Conversations list
 */
export function ChatListSkeleton({ count = 4 }: { count?: number }) {
  const { colors } = useTheme();

  return (
    <View style={styles.chatContainer}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.chatRow,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
        >
          {/* Round avatar */}
          <Skeleton width={48} height={48} borderRadius={24} />

          {/* Message snippet */}
          <View style={{ flex: 1, gap: 7, marginLeft: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Skeleton width="45%" height={14} borderRadius={5} />
              <Skeleton width={40} height={10} borderRadius={4} />
            </View>
            <Skeleton width="75%" height={12} borderRadius={4} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  filesContainer: {
    gap: 10,
    marginTop: 6,
  },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 24,
    borderWidth: 1,
    gap: 12,
  },
  announcementsPreviewContainer: {
    gap: 8,
    marginVertical: 4,
  },
  announcementPreviewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  docsContainer: {
    padding: 16,
    gap: 14,
  },
  courseGroupCard: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  courseGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  innerDocsList: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
  },
  docRowSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  announcementsContainer: {
    padding: 16,
    gap: 12,
  },
  announcementCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
  },
  announcementTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  announcementFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  calendarContainer: {
    gap: 10,
    paddingHorizontal: 16,
  },
  calendarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
  },
  chatContainer: {
    padding: 16,
    gap: 10,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
});
