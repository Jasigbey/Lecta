import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Image,
  ScrollView,
  StyleSheet,
  Platform,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
  X,
  Mail,
  Phone,
  BookOpen,
  GraduationCap,
  Hash,
  ShieldCheck,
  Users,
  FileText,
  Quote,
} from 'lucide-react-native';
import { openLink } from '../../lib/open-link';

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
}: ChatProfileModalProps) {
  const sheetBg = isDarkMode
    ? 'rgba(20, 22, 28, 0.92)'
    : 'rgba(255, 255, 255, 0.92)';
  const cardBg = isDarkMode
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(15, 23, 42, 0.04)';
  const borderCol = isDarkMode
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(15, 23, 42, 0.08)';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: sheetBg,
              borderColor: borderCol,
            },
          ]}
        >
          <BlurView
            intensity={isDarkMode ? 75 : 85}
            tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={StyleSheet.absoluteFill}
          />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: sheetBg }]} />

          {/* Grabber & Close */}
          <View style={styles.sheetHeader}>
            <View
              style={[
                styles.grabber,
                { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.16)' },
              ]}
            />
            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: cardBg, borderColor: borderCol }]}
              onPress={onClose}
              activeOpacity={0.75}
            >
              <X size={18} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Profile Hero */}
            <View style={styles.hero}>
              {!isGroup && avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.heroAvatarImg} />
              ) : (
                <View style={[styles.heroAvatarCircle, { backgroundColor: bgColor }]}>
                  <Text style={[styles.heroAvatarText, { color: textColor }]}>
                    {initials}
                  </Text>
                </View>
              )}

              <View style={styles.nameRow}>
                <Text style={[styles.heroName, { color: colors.text }]}>
                  {chatName}
                </Text>
                {!isGroup &&
                  (contactProfile?.is_verified ||
                    contactProfile?.role === 'rep' ||
                    contactProfile?.role === 'lecturer') && (
                    <ShieldCheck size={18} color="#2563eb" />
                  )}
              </View>

              <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
                {isGroup
                  ? `Group Chat • ${groupMembers.length} member${groupMembers.length === 1 ? '' : 's'}`
                  : `${getRoleLabel(contactProfile?.role)}${isOnline ? ' • Active now' : ''}`}
              </Text>
            </View>

            {/* Quick Action Pills (for Direct Messages) */}
            {!isGroup && (contactProfile?.email || contactProfile?.phone_number) && (
              <View style={styles.actionsRow}>
                {contactProfile?.email ? (
                  <TouchableOpacity
                    style={[styles.actionPill, { backgroundColor: cardBg, borderColor: borderCol }]}
                    onPress={() => openLink(`mailto:${contactProfile.email}`)}
                    activeOpacity={0.75}
                  >
                    <Mail size={17} color={colors.primary} />
                    <Text style={[styles.actionLabel, { color: colors.text }]}>Email</Text>
                  </TouchableOpacity>
                ) : null}

                {contactProfile?.phone_number ? (
                  <TouchableOpacity
                    style={[styles.actionPill, { backgroundColor: cardBg, borderColor: borderCol }]}
                    onPress={() => openLink(`tel:${contactProfile.phone_number}`)}
                    activeOpacity={0.75}
                  >
                    <Phone size={17} color={colors.primary} />
                    <Text style={[styles.actionLabel, { color: colors.text }]}>Call</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}

            {/* Stats Row */}
            <View style={[styles.statsCard, { backgroundColor: cardBg, borderColor: borderCol }]}>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>{messageCount}</Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Messages</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: borderCol }]} />
              <View style={styles.statItem}>
                <FileText size={16} color={colors.primary} style={{ marginBottom: 2 }} />
                <Text style={[styles.statValue, { color: colors.text }]}>{sharedFilesCount}</Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Shared Media</Text>
              </View>
            </View>

            {/* Bio */}
            {!isGroup && contactProfile?.bio ? (
              <View style={[styles.infoCard, { backgroundColor: cardBg, borderColor: borderCol }]}>
                <View style={styles.infoRow}>
                  <Quote size={16} color={colors.primary} />
                  <View style={styles.infoTextWrap}>
                    <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Bio</Text>
                    <Text style={[styles.infoValue, { color: colors.text }]}>{contactProfile.bio}</Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Academic & Contact Details */}
            {!isGroup && (
              <View style={[styles.infoCard, { backgroundColor: cardBg, borderColor: borderCol }]}>
                {contactProfile?.department ? (
                  <View style={styles.infoRow}>
                    <BookOpen size={16} color={colors.primary} />
                    <View style={styles.infoTextWrap}>
                      <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Department</Text>
                      <Text style={[styles.infoValue, { color: colors.text }]}>{contactProfile.department}</Text>
                    </View>
                  </View>
                ) : null}

                {contactProfile?.year_level ? (
                  <View style={[styles.infoRow, styles.infoRowSpacing]}>
                    <GraduationCap size={16} color={colors.primary} />
                    <View style={styles.infoTextWrap}>
                      <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Year Level</Text>
                      <Text style={[styles.infoValue, { color: colors.text }]}>{contactProfile.year_level}</Text>
                    </View>
                  </View>
                ) : null}

                {contactProfile?.student_id ? (
                  <View style={[styles.infoRow, styles.infoRowSpacing]}>
                    <Hash size={16} color={colors.primary} />
                    <View style={styles.infoTextWrap}>
                      <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Student ID</Text>
                      <Text style={[styles.infoValue, { color: colors.text }]}>{contactProfile.student_id}</Text>
                    </View>
                  </View>
                ) : null}

                {contactProfile?.email ? (
                  <View style={[styles.infoRow, styles.infoRowSpacing]}>
                    <Mail size={16} color={colors.primary} />
                    <View style={styles.infoTextWrap}>
                      <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Email</Text>
                      <Text style={[styles.infoValue, { color: colors.text }]}>{contactProfile.email}</Text>
                    </View>
                  </View>
                ) : null}
              </View>
            )}

            {/* Group Members List */}
            {isGroup && groupMembers.length > 0 && (
              <View style={[styles.infoCard, { backgroundColor: cardBg, borderColor: borderCol }]}>
                <View style={styles.membersHeader}>
                  <Users size={16} color={colors.primary} />
                  <Text style={[styles.membersTitle, { color: colors.text }]}>
                    Members ({groupMembers.length})
                  </Text>
                </View>

                {groupMembers.map((member, idx) => {
                  const mName = member.profile?.full_name || 'Student';
                  const mInit = mName.substring(0, 2).toUpperCase();
                  return (
                    <View
                      key={member.user_id || idx}
                      style={[
                        styles.memberRow,
                        idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: borderCol },
                      ]}
                    >
                      {member.profile?.avatar_url ? (
                        <Image source={{ uri: member.profile.avatar_url }} style={styles.memberAvatar} />
                      ) : (
                        <View style={[styles.memberAvatarCircle, { backgroundColor: '#dbeafe' }]}>
                          <Text style={styles.memberAvatarText}>{mInit}</Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.memberName, { color: colors.text }]}>{mName}</Text>
                        <Text style={[styles.memberRole, { color: colors.textSecondary }]}>
                          {getRoleLabel(member.profile?.role)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
    paddingBottom: Platform.OS === 'ios' ? 28 : 18,
  },
  sheetHeader: {
    alignItems: 'center',
    paddingTop: 10,
    paddingHorizontal: 18,
    paddingBottom: 6,
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  closeBtn: {
    position: 'absolute',
    right: 16,
    top: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 20,
    gap: 14,
  },
  hero: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  heroAvatarImg: {
    width: 84,
    height: 84,
    borderRadius: 42,
    marginBottom: 12,
  },
  heroAvatarCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  heroAvatarText: {
    fontSize: 28,
    fontWeight: '700',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroName: {
    fontSize: 21,
    fontWeight: '700',
  },
  heroSubtitle: {
    fontSize: 13,
    marginTop: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
  },
  actionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 18,
    borderWidth: 1,
  },
  actionLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  statsCard: {
    flexDirection: 'row',
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 14,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statDivider: {
    width: 1,
    marginVertical: 4,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 12,
    marginTop: 2,
  },
  infoCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  infoRowSpacing: {
    marginTop: 14,
  },
  infoTextWrap: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 14.5,
    fontWeight: '500',
  },
  membersHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  membersTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  memberAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  memberAvatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1d4ed8',
  },
  memberName: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  memberRole: {
    fontSize: 12,
  },
});
