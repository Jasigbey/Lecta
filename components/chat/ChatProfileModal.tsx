import React, { useEffect, useMemo, useRef } from 'react';
import { PopModal, PopCard } from '../common/PopModal';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  ScrollView,
  StyleSheet,
  Platform,
  Animated,
  PanResponder,
  PanResponderGestureState,
} from 'react-native';
import {
  X,
  Mail,
  Phone,
  GraduationCap,
  Hash,
  Users,
  Quote,
  Search,
  Bell,
  BellOff,
  BadgeCheck,
  MessageCircle,
  Image as ImageIcon,
  Ban,
  Flag,
} from 'lucide-react-native';
import { Books3D as BookOpen } from '../common/Emoji3D';
import { softCardStyle, softFill } from '../../context/ThemeContext';
import { openLink } from '../../lib/open-link';
import { DefaultPersonAvatar } from '../common/DefaultPersonAvatar';
import { useResolvedUrls } from '../../lib/chat-files';

import { PressableScale } from '../common/PressableScale';
export interface ContactProfileDetail {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
  email?: string | null;
  student_id?: string | null;
  department?: string | null;
  year_level?: string | null;
  role?: 'student' | 'rep' | 'lecturer' | string | null;
  phone_number?: string | null;
  bio?: string | null;
  is_verified?: boolean | null;
  online_status?: boolean | null;
}

export interface GroupMemberItem {
  user_id: string;
  role?: string | null;
  profile?: ContactProfileDetail | null;
}

interface ChatProfileModalProps {
  visible: boolean;
  onClose: () => void;
  isGroup: boolean;
  chatName: string;
  initials: string;
  bgColor: string;
  textColor: string;
  avatarUrl: string | null;
  contactProfile: ContactProfileDetail | null;
  groupMembers: GroupMemberItem[];
  sharedFilesCount: number;
  messageCount: number;
  isOnline: boolean;
  colors: any;
  isDarkMode: boolean;
  isMuted?: boolean;
  isBlocked?: boolean;
  onToggleMute?: () => void;
  onToggleBlock?: () => void;
  onReport?: () => void;
  onSearchInChat?: () => void;
  /** Photo references (latest first) shown in the shared-media grid. */
  sharedMedia?: string[];
  onOpenMedia?: (index: number) => void;
}

function getRoleLabel(role?: string | null): string {
  if (role === 'rep') return 'Course Representative';
  if (role === 'lecturer') return 'Lecturer';
  return 'Student';
}

export function ChatProfileModal({
  visible,
  onClose,
  isGroup,
  chatName,
  initials,
  bgColor,
  textColor,
  avatarUrl,
  contactProfile,
  groupMembers,
  sharedFilesCount,
  messageCount,
  isOnline,
  colors,
  isDarkMode,
  isMuted,
  isBlocked,
  onToggleMute,
  onToggleBlock,
  onReport,
  onSearchInChat,
  sharedMedia,
  onOpenMedia,
}: ChatProfileModalProps) {
  const mediaRefs = (sharedMedia ?? []).slice(0, 12);
  const mediaUrls = useResolvedUrls(mediaRefs);
  const softCard = softCardStyle(colors, isDarkMode);
  const fill = softFill(isDarkMode);
  const role = contactProfile?.role;
  const isStaff = role === 'rep' || role === 'lecturer';

  const details = !isGroup
    ? [
        { icon: BookOpen, label: 'Department', value: contactProfile?.department },
        { icon: GraduationCap, label: 'Year', value: contactProfile?.year_level },
        { icon: Hash, label: 'Student ID', value: contactProfile?.student_id },
        { icon: Mail, label: 'Email', value: contactProfile?.email },
      ].filter((d) => !!d.value)
    : [];

  const actions = [
    onSearchInChat && { key: 'search', label: 'Search', icon: Search, bg: colors.lavender, fg: colors.lavenderText, onPress: onSearchInChat },
    onToggleMute && {
      key: 'mute',
      label: isMuted ? 'Unmute' : 'Mute',
      icon: isMuted ? Bell : BellOff,
      bg: colors.peach,
      fg: colors.peachText,
      onPress: onToggleMute,
    },
    !isGroup && contactProfile?.email && {
      key: 'email',
      label: 'Email',
      icon: Mail,
      bg: colors.mint,
      fg: colors.mintText,
      onPress: () => openLink(`mailto:${contactProfile.email}`),
    },
    !isGroup && contactProfile?.phone_number && {
      key: 'call',
      label: 'Call',
      icon: Phone,
      bg: colors.mint,
      fg: colors.mintText,
      onPress: () => openLink(`tel:${contactProfile.phone_number}`),
    },
  ].filter(Boolean) as { key: string; label: string; icon: any; bg: string; fg: string; onPress: () => void }[];

  // ── Swipe down to dismiss ─────────────────────────────────────────────
  const dragY = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      dragY.setValue(0);
      scrollY.current = 0;
    }
  }, [visible, dragY]);

  const panConfig = useMemo(() => {
    const move = (_: any, g: PanResponderGestureState) => dragY.setValue(Math.max(0, g.dy));
    const release = (_: any, g: PanResponderGestureState) => {
      if (g.dy > 120 || g.vy > 0.9) {
        onCloseRef.current();
      } else {
        Animated.spring(dragY, { toValue: 0, damping: 22, stiffness: 260, useNativeDriver: true }).start();
      }
    };
    const restore = () => Animated.spring(dragY, { toValue: 0, damping: 22, stiffness: 260, useNativeDriver: true }).start();
    const isDownward = (g: PanResponderGestureState) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2;
    return { move, release, restore, isDownward };
  }, [dragY]);

  // Whole sheet: takes over only when the list is at the top and the finger moves down.
  const sheetPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => scrollY.current <= 0 && panConfig.isDownward(g),
        onPanResponderMove: panConfig.move,
        onPanResponderRelease: panConfig.release,
        onPanResponderTerminate: panConfig.restore,
        onPanResponderTerminationRequest: () => false,
      }),
    [panConfig]
  );

  // Header (grabber area): always draggable, even when the list is scrolled.
  const headerPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => panConfig.isDownward(g),
        onPanResponderMove: panConfig.move,
        onPanResponderRelease: panConfig.release,
        onPanResponderTerminate: panConfig.restore,
      }),
    [panConfig]
  );

  return (
    <PopModal visible={visible} statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />

        <Animated.View style={[styles.sheetDock, { transform: [{ translateY: dragY }] }]} {...sheetPan.panHandlers}>
        <PopCard style={[styles.sheet, { backgroundColor: colors.background }]}>
          {/* Grabber & close (drag here, or anywhere once scrolled to the top, to dismiss) */}
          <View style={styles.sheetHeader} {...headerPan.panHandlers}>
            <View style={[styles.grabber, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.2)' : '#d9d9de' }]} />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={[styles.closeBtn, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : '#e9e9ee' }]}
              onPress={onClose}
              hitSlop={10}
            >
              <X size={16} color={colors.textMuted} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollY.current = e.nativeEvent.contentOffset.y;
            }}
          >
            {/* Hero */}
            <View style={styles.hero}>
              <View style={styles.avatarWrap}>
                {isGroup ? (
                  <View style={[styles.groupAvatar, { backgroundColor: colors.lavender }]}>
                    <Users size={42} color={colors.lavenderText} />
                  </View>
                ) : avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.heroAvatarImg} />
                ) : (
                  <DefaultPersonAvatar size={104} isDarkMode={isDarkMode} />
                )}
                {!isGroup && isOnline && (
                  <View style={[styles.onlineDot, { backgroundColor: colors.mintText, borderColor: colors.background }]} />
                )}
              </View>

              <View style={styles.nameRow}>
                <Text style={[styles.heroName, { color: colors.text }]} numberOfLines={2}>
                  {chatName}
                </Text>
                {!isGroup && (contactProfile?.is_verified || isStaff) && <BadgeCheck size={20} color={colors.blue} />}
              </View>

              <View style={styles.pillRow}>
                {isGroup ? (
                  <View style={[styles.pill, { backgroundColor: fill }]}>
                    <Text style={[styles.pillText, { color: colors.textSecondary }]}>
                      Group · {groupMembers.length} member{groupMembers.length === 1 ? '' : 's'}
                    </Text>
                  </View>
                ) : (
                  <View style={[styles.pill, { backgroundColor: isStaff ? colors.lavender : fill }]}>
                    <Text style={[styles.pillText, { color: isStaff ? colors.lavenderText : colors.textSecondary }]}>
                      {getRoleLabel(role)}
                    </Text>
                  </View>
                )}
                {!isGroup && isOnline && (
                  <View style={[styles.pill, { backgroundColor: colors.mint }]}>
                    <View style={[styles.pillDot, { backgroundColor: colors.mintText }]} />
                    <Text style={[styles.pillText, { color: colors.mintText }]}>Active now</Text>
                  </View>
                )}
              </View>
            </View>

            {/* Round quick actions */}
            {actions.length > 0 && (
              <View style={styles.actionsRow}>
                {actions.map((a) => {
                  const Icon = a.icon;
                  return (
                    <PressableScale key={a.key} accessibilityRole="button" accessibilityLabel={a.label} style={styles.action} onPress={a.onPress} activeOpacity={0.85}>
                      <View style={[styles.actionCircle, { backgroundColor: a.bg }]}>
                        <Icon size={21} color={a.fg} />
                      </View>
                      <Text style={[styles.actionLabel, { color: colors.text }]}>{a.label}</Text>
                    </PressableScale>
                  );
                })}
              </View>
            )}

            {/* Stats */}
            <View style={styles.statsRow}>
              <View style={[styles.statTile, { backgroundColor: colors.lavender }]}>
                <MessageCircle size={18} color={colors.lavenderText} />
                <Text style={[styles.statValue, { color: colors.lavenderText }]}>{messageCount}</Text>
                <Text style={[styles.statLabel, { color: colors.lavenderText }]}>Messages</Text>
              </View>
              <View style={[styles.statTile, { backgroundColor: colors.peach }]}>
                <ImageIcon size={18} color={colors.peachText} />
                <Text style={[styles.statValue, { color: colors.peachText }]}>{sharedFilesCount}</Text>
                <Text style={[styles.statLabel, { color: colors.peachText }]}>Shared media</Text>
              </View>
            </View>

            {/* Bio */}
            {!isGroup && contactProfile?.bio ? (
              <View style={[styles.card, softCard]}>
                <Quote size={18} color={colors.textMuted} />
                <Text style={[styles.bio, { color: colors.text }]}>{contactProfile.bio}</Text>
              </View>
            ) : null}

            {/* Details */}
            {details.length > 0 && (
              <>
                <Text style={[styles.section, { color: colors.text }]}>About</Text>
                <View style={[styles.card, softCard, styles.listCard]}>
                  {details.map((d, i) => {
                    const Icon = d.icon;
                    return (
                      <View key={d.label} style={[styles.detailRow, i > 0 && { borderTopColor: colors.divider, borderTopWidth: StyleSheet.hairlineWidth }]}>
                        <Icon size={21} color={colors.text} strokeWidth={1.7} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.detailLabel, { color: colors.textMuted }]}>{d.label}</Text>
                          <Text style={[styles.detailValue, { color: colors.text }]} numberOfLines={2}>{d.value}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </>
            )}

            {/* Members */}
            {isGroup && groupMembers.length > 0 && (
              <>
                <Text style={[styles.section, { color: colors.text }]}>Members · {groupMembers.length}</Text>
                <View style={[styles.card, softCard, styles.listCard]}>
                  {groupMembers.map((member, idx) => {
                    const mName = member.profile?.full_name || 'Student';
                    const mRole = member.profile?.role;
                    const staff = mRole === 'rep' || mRole === 'lecturer';
                    return (
                      <View
                        key={member.user_id || idx}
                        style={[styles.memberRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]}
                      >
                        {member.profile?.avatar_url ? (
                          <Image source={{ uri: member.profile.avatar_url }} style={styles.memberAvatar} />
                        ) : (
                          <DefaultPersonAvatar size={42} isDarkMode={isDarkMode} />
                        )}
                        <Text style={[styles.memberName, { color: colors.text }]} numberOfLines={1}>{mName}</Text>
                        {staff && (
                          <View style={[styles.pill, styles.smallPill, { backgroundColor: colors.lavender }]}>
                            <Text style={[styles.smallPillText, { color: colors.lavenderText }]}>{getRoleLabel(mRole)}</Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              </>
            )}

            {/* Shared photos */}
            {mediaRefs.length > 0 && (
              <>
                <Text style={[styles.section, { color: colors.text }]}>Shared photos</Text>
                <View style={styles.mediaGrid}>
                  {mediaRefs.map((ref, i) => (
                    <PressableScale
                      key={`${ref}-${i}`}
                      accessibilityLabel={`Open photo ${i + 1}`}
                      onPress={() => onOpenMedia?.(i)}
                      activeOpacity={0.85}
                      style={[styles.mediaCell, { backgroundColor: fill }]}
                    >
                      {mediaUrls[i] ? <Image source={{ uri: mediaUrls[i]! }} style={styles.mediaImg} /> : null}
                    </PressableScale>
                  ))}
                </View>
              </>
            )}

            {/* Safety */}
            {(onReport || (onToggleBlock && !isGroup)) && (
              <View style={[styles.card, softCard, styles.listCard, { marginTop: 22 }]}>
                {onToggleBlock && !isGroup && (
                  <PressableScale accessibilityRole="button" style={styles.detailRow} onPress={onToggleBlock} activeOpacity={0.7}>
                    <Ban size={21} color={colors.danger} strokeWidth={1.8} />
                    <Text style={[styles.safetyText, { color: colors.danger }]}>{isBlocked ? 'Unblock user' : 'Block user'}</Text>
                  </PressableScale>
                )}
                {onReport && (
                  <PressableScale
                    accessibilityRole="button"
                    style={[styles.detailRow, onToggleBlock && !isGroup && { borderTopColor: colors.divider, borderTopWidth: StyleSheet.hairlineWidth }]}
                    onPress={onReport}
                    activeOpacity={0.7}
                  >
                    <Flag size={21} color={colors.danger} strokeWidth={1.8} />
                    <Text style={[styles.safetyText, { color: colors.danger }]}>Report</Text>
                  </PressableScale>
                )}
              </View>
            )}
          </ScrollView>
        </PopCard>
        </Animated.View>
      </View>
    </PopModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15, 15, 25, 0.38)', justifyContent: 'flex-end' },
  sheetDock: { maxHeight: '88%', width: '100%' },
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: 'hidden',
    paddingBottom: Platform.OS === 'ios' ? 28 : 18,
  },
  sheetHeader: { height: 56, alignItems: 'center', paddingTop: 10, paddingHorizontal: 18 },
  grabber: { width: 38, height: 5, borderRadius: 3 },
  closeBtn: {
    position: 'absolute',
    right: 18,
    top: 16,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: { paddingHorizontal: 22, paddingTop: 0, paddingBottom: 24 },
  hero: { alignItems: 'center', paddingTop: 6 },
  avatarWrap: { marginBottom: 14 },
  heroAvatarImg: { width: 104, height: 104, borderRadius: 52 },
  groupAvatar: { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' },
  onlineDot: { position: 'absolute', right: 6, bottom: 6, width: 20, height: 20, borderRadius: 10, borderWidth: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20 },
  heroName: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, textAlign: 'center' },
  pillRow: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 13, fontWeight: '600' },
  smallPill: { paddingHorizontal: 9, paddingVertical: 4 },
  smallPillText: { fontSize: 11.5, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', justifyContent: 'center', gap: 22, marginTop: 24 },
  action: { alignItems: 'center', gap: 7, minWidth: 56 },
  actionCircle: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 13, fontWeight: '500' },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 26 },
  statTile: { flex: 1, borderRadius: 22, padding: 16, gap: 4 },
  statValue: { fontSize: 24, fontWeight: '700', marginTop: 6 },
  statLabel: { fontSize: 12.5, fontWeight: '600' },
  card: { borderRadius: 24, padding: 18, marginTop: 14, gap: 8 },
  listCard: { paddingVertical: 4, paddingHorizontal: 16, gap: 0 },
  bio: { fontSize: 16, lineHeight: 23 },
  section: { fontSize: 19, fontWeight: '600', letterSpacing: -0.3, marginTop: 26 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  detailLabel: { fontSize: 12.5, fontWeight: '500' },
  detailValue: { fontSize: 16, marginTop: 1 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  memberAvatar: { width: 42, height: 42, borderRadius: 21 },
  memberName: { flex: 1, fontSize: 16, fontWeight: '500' },
  mediaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  mediaCell: { width: '31.9%', aspectRatio: 1, borderRadius: 16, overflow: 'hidden' },
  mediaImg: { width: '100%', height: '100%' },
  safetyText: { fontSize: 16, fontWeight: '600' },
});
