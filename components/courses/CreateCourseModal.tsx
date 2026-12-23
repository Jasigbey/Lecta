import React, { useState } from 'react';
import { PopModal, PopCard } from '../common/PopModal';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
} from 'react-native';
import { LogoSpinner } from '../common/LogoSpinner';
import { X, Check, CheckCircle2 } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../context/ThemeContext';
import { createCourseInDatabase, Course, DYNAMIC_PALETTE } from '../../lib/courses-data';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../common/GlassActionModal';
import { log } from '../../lib/logger';
import { toast } from '../../lib/toast';

interface CreateCourseModalProps {
  visible: boolean;
  onClose: () => void;
  onCourseCreated?: (course: Course) => void;
}

export function CreateCourseModal({ visible, onClose, onCourseCreated }: CreateCourseModalProps) {
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [instructor, setInstructor] = useState('');
  const [selectedColor, setSelectedColor] = useState(DYNAMIC_PALETTE[0]);
  const [saving, setSaving] = useState(false);
  const [courseAddedModal, setCourseAddedModal] = useState<{
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);

  const handleSave = async (anchor?: PopoverAnchor | null) => {
    if (!code.trim() || !title.trim()) {
      toast.fromAlert('Required Fields', 'Please enter both the course code and title.');
      return;
    }

    setSaving(true);
    try {
      const created = await createCourseInDatabase({
        code: code.trim(),
        title: title.trim(),
        instructor: instructor.trim() || undefined,
        accent_color: selectedColor.color,
        bg_color: selectedColor.bgColor,
      });

      queryClient.invalidateQueries({ queryKey: ['courses'] });
      queryClient.invalidateQueries({ queryKey: ['courses_calendar_picker'] });

      setCode('');
      setTitle('');
      setInstructor('');
      onCourseCreated?.(created);
      setCourseAddedModal({
        subtitle: `"${created.code}: ${created.title}" is now available.`,
        anchor,
      });
    } catch (err: any) {
      log.error('Error creating course:', err);
      toast.fromAlert('Error Creating Course', err?.message || 'Could not save course.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <PopModal visible={visible && !courseAddedModal} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <PopCard style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Add New Course</Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                Dynamically adds to your department's course list
              </Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <X size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Course Code *</Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.cardBorder },
              ]}
              placeholder="e.g. CSM 483, MAS, ENG 201"
              placeholderTextColor={colors.textMuted}
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
            />

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Course Title *</Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.cardBorder },
              ]}
              placeholder="e.g. Operating Systems"
              placeholderTextColor={colors.textMuted}
              value={title}
              onChangeText={setTitle}
            />

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Instructor / Lecturer</Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.cardBorder },
              ]}
              placeholder="e.g. Dr. K. Owusu"
              placeholderTextColor={colors.textMuted}
              value={instructor}
              onChangeText={setInstructor}
            />

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Course Accent Color</Text>
            <View style={styles.colorRow}>
              {DYNAMIC_PALETTE.map((palette, index) => {
                const isSelected = selectedColor.color === palette.color;
                return (
                  <TouchableOpacity accessibilityRole="button"
                    key={index}
                    style={[styles.colorChip, { backgroundColor: palette.color }]}
                    onPress={() => setSelectedColor(palette)}
                    activeOpacity={0.8}
                  >
                    {isSelected && <Check size={16} color="#ffffff" strokeWidth={3} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.modalActions}>
            <TouchableOpacity accessibilityRole="button"
              style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]}
              onPress={onClose}
            >
              <Text style={[styles.cancelBtnText, { color: colors.text }]}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button"
              style={[styles.saveBtn, { backgroundColor: colors.primary }, saving && { opacity: 0.6 }]}
              onPress={(e) => handleSave(getAnchorFromEvent(e))}
              disabled={saving}
              activeOpacity={0.85}
            >
              {saving ? (
                <LogoSpinner size="small" color={colors.onPrimary} />
              ) : (
                <Text style={[styles.saveBtnText, { color: colors.onPrimary }]}>Save Course</Text>
              )}
            </TouchableOpacity>
          </View>
        </PopCard>
      </View>
    </PopModal>

    <GlassActionModal
      visible={!!courseAddedModal}
      anchor={courseAddedModal?.anchor}
      onClose={() => {
        setCourseAddedModal(null);
        onClose();
      }}
      previewTitle="Course Added"
      previewSubtitle={courseAddedModal?.subtitle}
      actions={
        courseAddedModal
          ? [
              {
                key: 'done',
                label: 'Done',
                icon: <CheckCircle2 size={19} color={colors.success} />,
                onPress: () => {
                  setCourseAddedModal(null);
                  onClose();
                },
              },
            ]
          : []
      }
    />
    </>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalContent: {
    width: '100%',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    shadowColor: '#111114',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 12,
  },
  input: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  colorChip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  saveBtn: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
});
