import React from 'react';
import { FlatList, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Check, FileText, Image as ImageIcon, Shuffle, X } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { LogoSpinner } from '../common/LogoSpinner';
import { StudyMaterial, fetchStudyMaterials, getLastUsed } from '../../lib/study-materials';

interface Props {
  visible: boolean;
  courseId?: string;
  courseLabel?: string;
  /** Highlights the document currently in use. */
  currentId?: string;
  /** A material, or null for "let the app choose". */
  onPick: (material: StudyMaterial | null) => void;
  onClose: () => void;
}

function studiedLabel(ts?: number): string {
  if (!ts) return 'Not studied yet';
  const days = Math.floor((Date.now() - ts) / 86_400_000);
  if (days <= 0) return 'Studied today';
  if (days === 1) return 'Studied yesterday';
  return `Studied ${days} days ago`;
}

/** Sheet for choosing which course document a lesson or deck is made from. */
export function StudyDocumentPicker({ visible, courseId, courseLabel, currentId, onPick, onClose }: Props) {
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();

  const { data: materials = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['studyMaterials', courseId],
    queryFn: () => fetchStudyMaterials(courseId as string),
    enabled: visible && !!courseId,
    staleTime: 1000 * 60 * 2,
  });
  const { data: lastUsed = {} } = useQuery({
    queryKey: ['studyMaterialsLastUsed'],
    queryFn: getLastUsed,
    enabled: visible,
    staleTime: 0,
  });

  const rowBg = isDarkMode ? 'rgba(255,255,255,0.05)' : '#f6f6f8';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.background,
            paddingTop: Platform.OS === 'ios' ? 14 : Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>Choose a document</Text>
            {!!courseLabel && (
              <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
                {courseLabel}
              </Text>
            )}
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <X size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.85}
          onPress={() => onPick(null)}
          style={[styles.row, { backgroundColor: colors.lavender }]}
        >
          <View style={[styles.icon, { backgroundColor: colors.card }]}>
            <Shuffle size={18} color={colors.lavenderText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.lavenderText }]}>Let the app choose</Text>
            <Text style={[styles.rowSub, { color: colors.lavenderText }]}>Picks the file you haven't studied for longest</Text>
          </View>
        </TouchableOpacity>

        <Text style={[styles.section, { color: colors.textMuted }]}>
          {materials.length ? `${materials.length} ${materials.length === 1 ? 'file' : 'files'}` : 'Files'}
        </Text>

        {isLoading ? (
          <LogoSpinner color={colors.textMuted} style={{ marginTop: 30, alignSelf: 'center' }} />
        ) : isError ? (
          <TouchableOpacity accessibilityRole="button" onPress={() => refetch()} style={styles.empty}>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>Couldn't load the course files. Tap to try again.</Text>
          </TouchableOpacity>
        ) : materials.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              No PDFs or images uploaded for this course yet. The app will use the course topic instead.
            </Text>
          </View>
        ) : (
          <FlatList
            data={materials}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
            renderItem={({ item }) => {
              const current = item.id === currentId;
              const Icon = item.mimeType.startsWith('image/') ? ImageIcon : FileText;
              return (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Study ${item.title}`}
                  accessibilityState={{ selected: current }}
                  activeOpacity={0.85}
                  onPress={() => onPick(item)}
                  style={[styles.row, { backgroundColor: rowBg }, current && { borderColor: colors.text, borderWidth: 1.5 }]}
                >
                  <View style={[styles.icon, { backgroundColor: colors.card }]}>
                    <Icon size={18} color={colors.textSecondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.textMuted }]}>
                      {item.ext.toUpperCase()} · {studiedLabel(lastUsed[item.id])}
                    </Text>
                  </View>
                  {current && <Check size={18} color={colors.text} />}
                </TouchableOpacity>
              );
            }}
          />
        )}

        <Text style={[styles.foot, { color: colors.textMuted }]}>
          Only PDFs, images and text files can be used. Word and PowerPoint files are hidden.
        </Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  subtitle: { fontSize: 14, marginTop: 2 },
  section: { fontSize: 13, fontWeight: '600', marginTop: 22, marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: 'transparent' },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15.5, fontWeight: '600' },
  rowSub: { fontSize: 13, marginTop: 2 },
  empty: { paddingVertical: 30, paddingHorizontal: 10 },
  emptyText: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  foot: { fontSize: 12.5, lineHeight: 17, textAlign: 'center', marginTop: 8 },
});
