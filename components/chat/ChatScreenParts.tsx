import React, { useEffect } from 'react';
import { View, Text, Pressable, Image, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated';
import { ChevronLeft, ChevronDown, Pin, X, Copy, Trash2, Info } from 'lucide-react-native';
import { HeaderButton } from '../common/HeaderButton';
import { DefaultPersonAvatar } from '../common/DefaultPersonAvatar';
import { PopoverAnchor, getAnchorFromEvent } from '../common/GlassActionModal';

const BLUE = '#0a0a0a';

export function glassColors(isDarkMode: boolean) {
  return {
    bg: isDarkMode ? 'rgba(34, 36, 42, 0.78)' : 'rgba(255, 255, 255, 0.82)',
    border: isDarkMode ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)',
  };
}

function Glass({ isDarkMode }: { isDarkMode: boolean }) {
  return (
    <BlurView
      intensity={isDarkMode ? 75 : 85}
      tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
      blurMethod="dimezisBlurViewSdk31Plus"
      style={StyleSheet.absoluteFill}
    />
  );
}

interface ChatHeaderProps {
  topInset: number;
  colors: any;
  isDarkMode: boolean;
  unreadCount: number;
  chatName: string;
  subtitle: string;
  isOnline: boolean;
  isGroup: boolean;
  avatarUrl: string | null;
  onBack: () => void;
  onOpenProfile: () => void;
}

/** Floating glass header (back pill, contact pill, avatar). */
export const ChatHeader = React.memo(function ChatHeader({
  topInset,
  colors,
  isDarkMode,
  unreadCount,
  chatName,
  subtitle,
  isOnline,
  isGroup,
  avatarUrl,
  onBack,
  onOpenProfile,
}: ChatHeaderProps) {
  const glass = glassColors(isDarkMode);
  return (
    <View pointerEvents="box-none" style={[styles.header, { paddingTop: topInset + 8 }]}>
      <HeaderButton
        style={[
          styles.backBtn,
          unreadCount > 0 ? styles.backBtnBadge : styles.backBtnCircle,
          { backgroundColor: glass.bg, borderColor: glass.border },
        ]}
        onPress={onBack}
      >
        <Glass isDarkMode={isDarkMode} />
        <ChevronLeft size={22} color={colors.text} />
        {unreadCount > 0 && (
          <View style={[styles.badge, { backgroundColor: BLUE }]}>
            <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
          </View>
        )}
      </HeaderButton>

      <HeaderButton
        wrapperStyle={styles.contactWrap}
        style={[styles.contactPill, { backgroundColor: glass.bg, borderColor: glass.border }]}
        onPress={onOpenProfile}
      >
        <Glass isDarkMode={isDarkMode} />
        <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>
          {chatName}
        </Text>
        <View style={styles.statusRow}>
          {isOnline && <View style={styles.onlineDot} />}
          <Text style={[styles.contactStatus, { color: colors.textSecondary }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </HeaderButton>

      <HeaderButton onPress={onOpenProfile} style={[styles.avatarWrap, { borderColor: glass.border }]}>
        {!isGroup && avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
        ) : (
          <DefaultPersonAvatar size={42} isDarkMode={isDarkMode} />
        )}
      </HeaderButton>
    </View>
  );
});

export const PinnedBanner = React.memo(function PinnedBanner({
  top,
  snippet,
  colors,
  isDarkMode,
  onPress,
  onUnpin,
}: {
  top: number;
  snippet: string;
  colors: any;
  isDarkMode: boolean;
  onPress: () => void;
  onUnpin: () => void;
}) {
  const glass = glassColors(isDarkMode);
  return (
    <Pressable accessibilityRole="button"
      onPress={onPress}
      style={[styles.pinned, { top, backgroundColor: glass.bg, borderColor: glass.border }]}
    >
      <Glass isDarkMode={isDarkMode} />
      <Pin size={15} color={isDarkMode ? "#ffffff" : "#0a0a0a"} style={{ marginRight: 8 }} />
      <View style={styles.flex}>
        <Text style={[styles.pinnedLabel, { color: isDarkMode ? "#ffffff" : "#0a0a0a" }]}>Pinned Message</Text>
        <Text style={[styles.pinnedText, { color: colors.text }]} numberOfLines={1}>
          {snippet}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onUnpin} hitSlop={10} style={{ paddingLeft: 8 }}>
        <X size={16} color={colors.textMuted} />
      </Pressable>
    </Pressable>
  );
});

export function SelectionBar({
  count,
  bottomInset,
  colors,
  isDarkMode,
  onCancel,
  onCopy,
  onDelete,
}: {
  count: number;
  bottomInset: number;
  colors: any;
  isDarkMode: boolean;
  onCancel: () => void;
  onCopy: () => void;
  onDelete: (anchor: PopoverAnchor | null) => void;
}) {
  const glass = glassColors(isDarkMode);
  return (
    <View
      style={[
        styles.selectionBar,
        { marginBottom: Math.max(bottomInset, 10), backgroundColor: glass.bg, borderColor: glass.border },
      ]}
    >
      <Glass isDarkMode={isDarkMode} />
      <Pressable accessibilityRole="button" onPress={onCancel} style={styles.selBtn}>
        <Text style={[styles.selCancel, { color: colors.text }]}>Cancel</Text>
      </Pressable>
      <Text style={[styles.selCount, { color: colors.textSecondary }]}>{count} selected</Text>
      <View style={styles.selRight}>
        <Pressable accessibilityRole="button" onPress={onCopy} disabled={count === 0} style={styles.selBtn}>
          <Copy size={20} color={count > 0 ? (isDarkMode ? "#ffffff" : "#0a0a0a") : colors.textMuted} />
        </Pressable>
        <Pressable accessibilityRole="button"
          onPress={(e) => onDelete(getAnchorFromEvent(e))}
          disabled={count === 0}
          style={styles.selBtn}
        >
          <Trash2 size={20} color={count > 0 ? '#ff453a' : colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

function Dot({ delay, color }: { delay: number; color: string }) {
  const o = useSharedValue(0.35);
  useEffect(() => {
    o.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 420, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.35, { duration: 420, easing: Easing.inOut(Easing.quad) })
        ),
        -1
      )
    );
  }, [delay, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** iMessage "…" typing bubble that sits at the bottom of the thread. */
export function TypingBubble({ isDarkMode, label }: { isDarkMode: boolean; label?: string }) {
  const bg = isDarkMode ? '#2c2c2e' : '#e9e9eb';
  const dot = isDarkMode ? '#8e8e93' : '#8a8a8e';
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(120)}
      style={styles.typingRow}
    >
      <View style={[styles.typingBubble, { backgroundColor: bg }]}>
        <Dot delay={0} color={dot} />
        <Dot delay={150} color={dot} />
        <Dot delay={300} color={dot} />
      </View>
      {label ? <Text style={[styles.typingLabel, { color: dot }]}>{label}</Text> : null}
    </Animated.View>
  );
}

export function ScrollToBottomButton({
  visible,
  isDarkMode,
  bottom,
  onPress,
}: {
  visible: boolean;
  isDarkMode: boolean;
  bottom: number;
  onPress: () => void;
}) {
  if (!visible) return null;
  const glass = glassColors(isDarkMode);
  return (
    <Animated.View
      entering={ZoomIn.duration(140)}
      exiting={ZoomOut.duration(110)}
      style={[styles.scrollBtnWrap, { bottom }]}
      pointerEvents="box-none"
    >
      <Pressable accessibilityRole="button"
        onPress={onPress}
        style={[styles.scrollBtn, { backgroundColor: glass.bg, borderColor: glass.border }]}
      >
        <Glass isDarkMode={isDarkMode} />
        <ChevronDown size={20} color={isDarkMode ? '#ffffff' : '#000000'} />
      </Pressable>
    </Animated.View>
  );
}

export function GroupCreatedNotice({
  chatName,
  isDarkMode,
}: {
  chatName: string;
  isDarkMode: boolean;
}) {
  return (
    <View
      style={[
        styles.notice,
        {
          backgroundColor: isDarkMode ? '#1c1c1e' : '#f2f2f7',
        },
      ]}
    >
      <Info size={14} color={isDarkMode ? "#ffffff" : "#0a0a0a"} style={{ marginRight: 6, marginTop: 2 }} />
      <Text style={[styles.noticeText, { color: isDarkMode ? '#aeaeb2' : '#48484a' }]}>
        <Text style={{ fontWeight: '700' }}>{chatName}</Text> was created.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  backBtn: {
    height: 42,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  backBtnCircle: { width: 42 },
  backBtnBadge: { paddingHorizontal: 10, gap: 4 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 999,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#ffffff' },
  contactPill: {
    minWidth: 136,
    paddingVertical: 6,
    paddingHorizontal: 18,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  contactWrap: { maxWidth: '58%', flexShrink: 1 },
  contactName: { fontSize: 15, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#3f9f86' },
  contactStatus: { fontSize: 11, fontWeight: '500' },
  avatarWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: 42, height: 42, borderRadius: 21 },
  pinned: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 18,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  pinnedLabel: { fontSize: 11, fontWeight: '700', color: BLUE, marginBottom: 1 },
  pinnedText: { fontSize: 13, fontWeight: '500' },
  selectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    minHeight: 48,
    overflow: 'hidden',
  },
  selBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  selCancel: { fontSize: 15, fontWeight: '600' },
  selCount: { fontSize: 14, fontWeight: '600' },
  selRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  typingRow: { paddingHorizontal: 12, paddingBottom: 6, alignItems: 'flex-start' },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: 999,
  },
  typingLabel: { fontSize: 11, marginTop: 3, marginLeft: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  scrollBtnWrap: { position: 'absolute', right: 14, zIndex: 15 },
  scrollBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 10,
    borderRadius: 14,
    marginVertical: 14,
    alignSelf: 'center',
    maxWidth: '90%',
  },
  noticeText: { fontSize: 12, lineHeight: 18, flexShrink: 1 },
});
