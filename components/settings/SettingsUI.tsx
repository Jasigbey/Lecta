import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LogoSpinner } from '../common/LogoSpinner';
import { router } from 'expo-router';
import {
  Activity,
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CircleUserRound,
  Download,
  Eye,
  FileText,
  Folder,
  GraduationCap,
  HardDrive,
  Hash,
  Info,
  Lock,
  Mail,
  Megaphone,
  MessageCircle,
  Moon,
  Newspaper,
  Phone,
  Settings,
  Share,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Users,
  CheckCheck,
  ExternalLink,
  LayoutGrid,
  Home,
  Archive,
} from 'lucide-react-native';
import { Books3D as BookOpen } from '../common/Emoji3D';
import { useTheme, ThemeColors } from '../../context/ThemeContext';
import type { SquircleIconName } from '../common/IosSquircleIcon';

/**
 * Shared, flat "Airbnb-style" building blocks for Settings and every page
 * reached from it: plain chevron back, large left title, section headings,
 * outline icons and hairline-divided rows with no cards.
 */

const ICONS: Record<SquircleIconName, any> = {
  profile: CircleUserRound,
  bell: Bell,
  appearance: Moon,
  user: UserRound,
  lock: Lock,
  privacy: Shield,
  sparkles: Sparkles,
  help: CircleHelp,
  delete: Trash2,
  eye: Eye,
  'read-receipts': CheckCheck,
  message: MessageCircle,
  activity: Activity,
  storage: HardDrive,
  drive: HardDrive,
  mail: Mail,
  hash: Hash,
  book: BookOpen,
  slides: BookOpen,
  graduation: GraduationCap,
  users: Users,
  phone: Phone,
  folder: Folder,
  doc: FileText,
  archive: Archive,
  download: Download,
  share: Share,
  external: ExternalLink,
  info: Info,
  'check-circle': CheckCircle2,
  calendar: CalendarDays,
  dashboard: LayoutGrid,
  home: Home,
  timetable: CalendarDays,
  settings: Settings,
  newspaper: Newspaper,
  megaphone: Megaphone,
  upload: Upload,
  alert: AlertTriangle,
};

/** Outline glyph that replaces the coloured squircle badges on settings pages. */
export function SettingsIcon({
  name,
  loading,
  danger,
  color,
}: {
  name: SquircleIconName;
  loading?: boolean;
  danger?: boolean;
  /** Ignored — kept so squircle call sites can switch over unchanged. */
  color?: string;
}) {
  const { colors } = useTheme();
  const tint = danger || name === 'delete' ? colors.danger : colors.text;
  if (loading) return <LogoSpinner size="small" color={tint} style={styles.iconBox} />;
  const Icon = ICONS[name] ?? Info;
  return (
    <View style={styles.iconBox}>
      <Icon size={23} color={tint} strokeWidth={1.6} />
    </View>
  );
}

/** Plain back chevron with an optional quiet text action on the right (e.g. Save / Edit). */
export function SettingsTopBar({
  actionLabel,
  onAction,
  actionLoading,
  actionDisabled,
}: {
  actionLabel?: string;
  onAction?: (e: any) => void;
  actionLoading?: boolean;
  actionDisabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.topBar}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => router.back()}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <ChevronLeft size={28} color={colors.text} strokeWidth={1.8} />
      </TouchableOpacity>
      {actionLabel ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onAction}
          disabled={actionDisabled || actionLoading}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={{ opacity: actionDisabled ? 0.4 : 1 }}
        >
          {actionLoading ? (
            <LogoSpinner size="small" color={colors.text} />
          ) : (
            <Text style={[styles.topAction, { color: colors.text }]}>{actionLabel}</Text>
          )}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** Large left-aligned page title with an optional muted subtitle. */
export function SettingsTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.titleWrap}>
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {!!subtitle && <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>}
    </View>
  );
}

export function SettingsSectionTitle({ children, style }: { children: React.ReactNode; style?: any }) {
  const { colors } = useTheme();
  return <Text style={[styles.section, { color: colors.text }, style]}>{children}</Text>;
}

/** Flat list row: outline icon · label (+ sub) · trailing control or chevron. */
export function SettingsRow({
  icon: Icon,
  label,
  sub,
  onPress,
  trailing,
  last,
  colors,
}: {
  icon: any;
  label: string;
  sub?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  last?: boolean;
  colors: ThemeColors;
}) {
  const content = (
    <>
      <Icon size={23} color={colors.text} strokeWidth={1.6} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        {!!sub && <Text style={[styles.rowSub, { color: colors.textMuted }]}>{sub}</Text>}
      </View>
      {trailing ?? <ChevronRight size={20} color={colors.text} strokeWidth={1.8} />}
    </>
  );
  return (
    <View style={!last && { borderBottomColor: colors.divider, borderBottomWidth: StyleSheet.hairlineWidth }}>
      {onPress ? (
        <TouchableOpacity accessibilityRole="button" style={styles.row} activeOpacity={0.6} onPress={onPress}>
          {content}
        </TouchableOpacity>
      ) : (
        <View style={styles.row}>{content}</View>
      )}
    </View>
  );
}

/** Shared style values pages use to flatten their own rows/fields. */
export const settingsTokens = {
  pagePadding: 24,
  rowVertical: 17,
  fieldRadius: 14,
  fieldHeight: 56,
};

const styles = StyleSheet.create({
  iconBox: {
    width: 24,
    alignItems: 'center',
  },
  topBar: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topAction: {
    fontSize: 16.5,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  titleWrap: {
    marginBottom: 22,
  },
  title: {
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
  },
  section: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
    marginTop: 26,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 17,
  },
  rowLabel: { fontSize: 16.5 },
  rowSub: { fontSize: 13, marginTop: 2 },
});
