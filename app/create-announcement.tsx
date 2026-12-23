import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  Image,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  Platform,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  Send,
  Paperclip,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ChevronDown,
  X,
  FileText,
} from 'lucide-react-native';
import { router } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { makeStorageRef } from '../lib/chat-files';
import { sendInstantNotification, sendCohortPushNotification } from '../lib/notifications';
import * as DocumentPicker from 'expo-document-picker';
import * as LegacyFS from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import { ArcSpinner } from '../components/common/ArcSpinner';
import { isImageAttachment } from '../lib/file-viewer';
import { HeaderButton } from '../components/common/HeaderButton';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

type Priority = 'urgent' | 'info' | 'success' | 'reminder';
type Category = 'EXAM' | 'DEADLINE' | 'MATERIAL' | 'NOTICE' | 'SCHEDULE';

const priorityOptions: { value: Priority; label: string; color: string; icon: any }[] = [
  { value: 'urgent',   label: 'Urgent',   color: '#e0605a', icon: AlertTriangle },
  { value: 'info',     label: 'Info',     color: '#171717', icon: Bell },
  { value: 'success',  label: 'Success',  color: '#3f9f86', icon: CheckCircle2 },
  { value: 'reminder', label: 'Reminder', color: '#c8703c', icon: Clock },
];

const categoryOptions: Category[] = ['EXAM', 'DEADLINE', 'MATERIAL', 'NOTICE', 'SCHEDULE'];

export default function CreateAnnouncementScreen() {
  const { colors, isDarkMode } = useTheme();
  const queryClient = useQueryClient();

  const [title, setTitle]           = useState('');
  const [body, setBody]             = useState('');
  const [category, setCategory]     = useState<Category | null>(null);
  const [priority, setPriority]     = useState<Priority | null>(null);
  const [pinned, setPinned]         = useState(false);
  const [attachment, setAttachment] = useState<string | null>(null);
  const [pickedFile, setPickedFile] = useState<{
    uri: string;
    name: string;
    size?: string;
    mimeType: string;
  } | null>(null);
  const [showCatPicker, setShowCatPicker]     = useState(false);
  const [showPrioPicker, setShowPrioPicker]   = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [publishDoneModal, setPublishDoneModal] = useState<{
    title: string;
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);

  const selectedPriority = priorityOptions.find((p) => p.value === priority);
  const pickedIsImage = pickedFile ? isImageAttachment(pickedFile.name, pickedFile.mimeType) : false;
  const isValid = title.trim().length > 0 && body.trim().length > 0 && !!category && !!priority;

  // Map UI priority to DB priority
  const mapPriorityToDB = (p: Priority): string => {
    if (p === 'urgent') return 'HIGH';
    if (p === 'info') return 'MEDIUM';
    return 'NORMAL';
  };

  // Map UI category to DB check constraint ('EXAM', 'LECTURE', 'ASSIGNMENT', 'GENERAL')
  const mapCategoryToDB = (c: Category): string => {
    if (c === 'EXAM') return 'EXAM';
    if (c === 'DEADLINE') return 'ASSIGNMENT';
    return 'GENERAL';
  };

  const handleAttach = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      let formattedSize = '';
      if (asset.size) {
        const kb = asset.size / 1024;
        const mb = kb / 1024;
        formattedSize = mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(kb)} KB`;
      }

      setPickedFile({
        uri: asset.uri,
        name: asset.name,
        size: formattedSize,
        mimeType: asset.mimeType || 'application/octet-stream',
      });
      setAttachment(asset.name);
    } catch (err: any) {
      log.error('Error selecting attachment:', err);
      toast.fromAlert('Attachment Error', 'Could not open file picker. Please try again.');
    }
  };

  const handleRemoveAttachment = () => {
    setPickedFile(null);
    setAttachment(null);
  };

  const handlePublish = async (anchor?: PopoverAnchor | null) => {
    if (!isValid) {
      toast.fromAlert('Missing Fields', 'Please fill in the title, body, category, and priority before publishing.');
      return;
    }
    setPublishing(true);
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      setPublishing(false);
      toast.fromAlert('Error', 'You must be logged in to publish an announcement.');
      return;
    }

    let uploadedAttachmentUrl: string | null = null;

    // Handle real file upload to Supabase Storage if an attachment was selected
    if (pickedFile) {
      setUploadProgress('Uploading attachment...');
      try {
        let binaryData: any;
        if (Platform.OS === 'web') {
          const response = await fetch(pickedFile.uri);
          binaryData = await response.blob();
        } else {
          const base64 = await LegacyFS.readAsStringAsync(pickedFile.uri, {
            encoding: LegacyFS.EncodingType.Base64,
          });
          binaryData = decode(base64);
        }

        const sanitizedName = pickedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `announcements/${user.id}/${Date.now()}_${sanitizedName}`;

        let bucketName = 'chat-attachments';
        let { error: uploadError } = await supabase.storage
          .from(bucketName)
          .upload(storagePath, binaryData, {
            contentType: pickedFile.mimeType,
            upsert: false,
          });

        if (uploadError) {
          bucketName = 'course-materials';
          const fallback = await supabase.storage
            .from(bucketName)
            .upload(storagePath, binaryData, {
              contentType: pickedFile.mimeType,
              upsert: false,
            });

          if (fallback.error) {
            log.error('Storage upload failed:', uploadError, fallback.error);
            setPublishing(false);
            setUploadProgress(null);
            toast.fromAlert('Upload Failed', 'Could not upload attachment file. Please try again.');
            return;
          }
        }

        // Private bucket: store a reference; it's signed when someone opens it.
        uploadedAttachmentUrl = makeStorageRef(bucketName, storagePath);
      } catch (err: any) {
        log.error('File read/upload error:', err);
        setPublishing(false);
        setUploadProgress(null);
        toast.fromAlert('Attachment Error', err.message || 'Could not process the selected file.');
        return;
      }
    }

    setUploadProgress('Publishing notice...');

    const { error } = await supabase.from('announcements').insert({
      author_id: user.id,
      title: title.trim(),
      body: body.trim(),
      category: mapCategoryToDB(category!),
      priority: mapPriorityToDB(priority!),
      pinned,
      attachment_url: uploadedAttachmentUrl,
    });

    setPublishing(false);
    setUploadProgress(null);

    if (error) {
      log.error('Publish Announcement Error:', error);
      toast.fromAlert('Failed to Publish', error.message);
      return;
    }

    queryClient.invalidateQueries({ queryKey: ['announcements'] });
    queryClient.invalidateQueries({ queryKey: ['announcementsPreview'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });

    // Trigger native pop-up notification on device + cohort push fan-out
    await sendInstantNotification(
      title.trim(),
      body.trim(),
      { targetRoute: '/announcements' },
      priority === 'urgent' ? 'lecta-urgent' : 'lecta-default'
    );
    sendCohortPushNotification(title.trim(), body.trim(), { targetRoute: '/announcements' });

    setPublishDoneModal({
      title: 'Announcement Published',
      subtitle: 'Your announcement has been sent to all students.',
      anchor,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <HeaderButton accessibilityLabel="Go back"
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>

        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>New Announcement</Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>Course Rep only</Text>
        </View>

        <TouchableOpacity accessibilityRole="button"
          style={[styles.publishBtn, (!isValid || publishing) && styles.publishBtnDisabled]}
          onPress={(e) => handlePublish(getAnchorFromEvent(e))}
          activeOpacity={0.8}
          disabled={publishing || !isValid}
        >
          {publishing ? (
            <ArcSpinner size={16} color="#ffffff" />
          ) : (
            <Send size={15} color="#ffffff" />
          )}
          <Text style={styles.publishBtnText}>
            {publishing ? 'Sending...' : 'Publish'}
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* Category */}
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            Category <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity accessibilityRole="button"
            style={[styles.selectorBtn, { backgroundColor: colors.card, borderColor: category ? '#171717' : colors.cardBorder }]}
            onPress={() => { setShowCatPicker((v) => !v); setShowPrioPicker(false); }}
            activeOpacity={0.8}
          >
            <Text style={[styles.selectorText, { color: category ? colors.text : colors.textMuted }]}>
              {category ?? 'Select a category…'}
            </Text>
            <ChevronDown size={18} color={colors.textSecondary} />
          </TouchableOpacity>

          {showCatPicker && (
            <View style={[styles.pickerDropdown, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              {categoryOptions.map((cat) => (
                <TouchableOpacity accessibilityRole="button"
                  key={cat}
                  style={[
                    styles.pickerOption,
                    category === cat && styles.pickerOptionActive,
                    { borderBottomColor: colors.cardBorder },
                  ]}
                  onPress={() => { setCategory(cat); setShowCatPicker(false); }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.pickerOptionText, { color: category === cat ? '#171717' : colors.text }]}>
                    {cat}
                  </Text>
                  {category === cat && <CheckCircle2 size={16} color={colors.primary} />}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Priority */}
          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
            Priority <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity accessibilityRole="button"
            style={[styles.selectorBtn, { backgroundColor: colors.card, borderColor: priority ? selectedPriority!.color : colors.cardBorder }]}
            onPress={() => { setShowPrioPicker((v) => !v); setShowCatPicker(false); }}
            activeOpacity={0.8}
          >
            {selectedPriority && (
              <View style={[styles.priorityDot, { backgroundColor: selectedPriority.color }]} />
            )}
            <Text style={[styles.selectorText, { color: priority ? colors.text : colors.textMuted }]}>
              {selectedPriority ? selectedPriority.label : 'Select priority…'}
            </Text>
            <ChevronDown size={18} color={colors.textSecondary} />
          </TouchableOpacity>

          {showPrioPicker && (
            <View style={[styles.pickerDropdown, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              {priorityOptions.map((opt) => {
                const Icon = opt.icon;
                return (
                  <TouchableOpacity accessibilityRole="button"
                    key={opt.value}
                    style={[
                      styles.pickerOption,
                      priority === opt.value && styles.pickerOptionActive,
                      { borderBottomColor: colors.cardBorder },
                    ]}
                    onPress={() => { setPriority(opt.value); setShowPrioPicker(false); }}
                    activeOpacity={0.7}
                  >
                    <Icon size={16} color={opt.color} />
                    <Text style={[styles.pickerOptionText, { color: priority === opt.value ? opt.color : colors.text, marginLeft: 8, flex: 1 }]}>
                      {opt.label}
                    </Text>
                    {priority === opt.value && <CheckCircle2 size={16} color={opt.color} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Title */}
          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
            Title <Text style={styles.required}>*</Text>
          </Text>
          <View style={[styles.inputWrap, { backgroundColor: colors.card, borderColor: title ? '#171717' : colors.cardBorder }]}>
            <TextInput
              style={[styles.titleInput, { color: colors.text }]}
              placeholder="e.g. Mid-Semester Exams — Timetable Released"
              placeholderTextColor={colors.textMuted}
              value={title}
              onChangeText={setTitle}
              maxLength={120}
              returnKeyType="next"
            />
          </View>
          <Text style={[styles.charCount, { color: colors.textMuted }]}>{title.length}/120</Text>

          {/* Message Body */}
          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 14 }]}>
            Message <Text style={styles.required}>*</Text>
          </Text>
          <View style={[styles.inputWrap, styles.bodyWrap, { backgroundColor: colors.card, borderColor: body ? '#171717' : colors.cardBorder }]}>
            <TextInput
              style={[styles.bodyInput, { color: colors.text }]}
              placeholder="Write your announcement here…"
              placeholderTextColor={colors.textMuted}
              value={body}
              onChangeText={setBody}
              multiline
              textAlignVertical="top"
              maxLength={600}
            />
          </View>
          <Text style={[styles.charCount, { color: colors.textMuted }]}>{body.length}/600</Text>

          {/* Options Row */}
          <View style={styles.optionsRow}>
            <TouchableOpacity accessibilityRole="button"
              style={[styles.optionChip, { backgroundColor: colors.card, borderColor: pinned ? '#171717' : colors.cardBorder }]}
              onPress={() => setPinned((v) => !v)}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 14 }}>📌</Text>
              <Text style={[styles.optionChipText, { color: pinned ? '#171717' : colors.textSecondary }]}>
                {pinned ? 'Pinned' : 'Pin'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button"
              style={[
                styles.optionChip,
                {
                  backgroundColor: colors.card,
                  borderColor: pickedFile ? '#3f9f86' : colors.cardBorder,
                },
              ]}
              onPress={handleAttach}
              activeOpacity={0.8}
            >
              <Paperclip size={15} color={pickedFile ? '#3f9f86' : colors.textSecondary} />
              <Text
                style={[
                  styles.optionChipText,
                  { color: pickedFile ? '#3f9f86' : colors.textSecondary },
                ]}
              >
                {pickedFile ? 'Change Attachment' : 'Attach File'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Attachment preview */}
          {pickedFile && (
            pickedIsImage ? (
              <View
                style={[
                  styles.attachmentImageWrap,
                  {
                    backgroundColor: isDarkMode ? '#131313' : '#f6f6f8',
                    borderColor: isDarkMode ? '#242424' : '#ececef',
                  },
                ]}
              >
                <Image source={{ uri: pickedFile.uri }} style={styles.attachmentImagePreview} resizeMode="cover" />
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
                  onPress={handleRemoveAttachment}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={styles.attachmentImageRemoveBtn}
                >
                  <X size={14} color="#ffffff" />
                </TouchableOpacity>
              </View>
            ) : (
              <View
                style={[
                  styles.attachmentPill,
                  {
                    backgroundColor: isDarkMode ? '#131313' : '#f0fdf4',
                    borderColor: isDarkMode ? '#242424' : '#bbf7d0',
                  },
                ]}
              >
                <View style={[styles.attachmentIconBox, { backgroundColor: isDarkMode ? '#26262d' : '#dcfce7' }]}>
                  <FileText size={16} color="#3f9f86" />
                </View>

                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text
                    style={[styles.attachmentName, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {pickedFile.name}
                  </Text>
                  {pickedFile.size ? (
                    <Text style={[styles.attachmentSize, { color: colors.textSecondary }]}>
                      {pickedFile.size}
                    </Text>
                  ) : null}
                </View>

                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
                  onPress={handleRemoveAttachment}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={[styles.attachmentRemoveBtn, { backgroundColor: isDarkMode ? '#222222' : '#ececef' }]}
                >
                  <X size={13} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            )
          )}

          {/* Live Preview Card */}
          {(title.length > 0 || body.length > 0) && (
            <View style={[styles.previewCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              <Text style={[styles.previewLabel, { color: colors.textMuted }]}>Preview</Text>
              {category && (
                <Text style={[styles.previewCategory, { color: colors.text }]}>{category}</Text>
              )}
              <Text style={[styles.previewTitle, { color: title ? colors.text : colors.textMuted }]}>
                {title || 'Untitled announcement…'}
              </Text>
              {body.length > 0 && (
                <Text style={[styles.previewBody, { color: colors.textSecondary }]} numberOfLines={3}>
                  {body}
                </Text>
              )}

              {pickedFile && (
                pickedIsImage ? (
                  <Image source={{ uri: pickedFile.uri }} style={styles.previewImage} resizeMode="cover" />
                ) : (
                  <View style={styles.previewAttachmentRow}>
                    <Paperclip size={12} color="#3f9f86" />
                    <Text style={styles.previewAttachmentText} numberOfLines={1}>
                      Attachment: {pickedFile.name}
                    </Text>
                  </View>
                )
              )}

              {selectedPriority && (
                <View style={[styles.previewPriorityTag, { backgroundColor: selectedPriority.color + '20', borderColor: selectedPriority.color + '60' }]}>
                  <View style={[styles.priorityDot, { backgroundColor: selectedPriority.color }]} />
                  <Text style={[styles.previewPriorityText, { color: selectedPriority.color }]}>
                    {selectedPriority.label}
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Publish Button */}
          <TouchableOpacity accessibilityRole="button"
            style={[styles.publishBottomBtn, (!isValid || publishing) && styles.publishBtnDisabled]}
            onPress={(e) => handlePublish(getAnchorFromEvent(e))}
            activeOpacity={0.85}
            disabled={publishing || !isValid}
          >
            {publishing ? (
              <ArcSpinner size={18} color="#ffffff" />
            ) : (
              <Send size={18} color="#ffffff" />
            )}
            <Text style={styles.publishBottomText}>
              {publishing
                ? uploadProgress || 'Publishing...'
                : 'Publish Announcement'}
            </Text>
          </TouchableOpacity>

          <View style={{ height: 32 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      <GlassActionModal
        visible={!!publishDoneModal}
        anchor={publishDoneModal?.anchor}
        onClose={() => setPublishDoneModal(null)}
        previewTitle={publishDoneModal?.title}
        previewSubtitle={publishDoneModal?.subtitle}
        actions={[
          {
            key: 'done',
            label: 'Done',
            icon: <CheckCircle2 size={19} color="#3f9f86" />,
            onPress: () => router.back(),
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  headerSub: { fontSize: 12, fontWeight: '500', marginTop: 1 },

  publishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#171717',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  publishBtnDisabled: { backgroundColor: '#171717' },
  publishBtnText: { fontSize: 13, fontWeight: '700', color: '#ffffff' },

  content: { paddingHorizontal: 16, paddingTop: 20 },

  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  required: { color: '#e0605a' },

  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  selectorText: { flex: 1, fontSize: 15, fontWeight: '500' },
  priorityDot: { width: 10, height: 10, borderRadius: 5 },

  pickerDropdown: {
    borderWidth: 1.5,
    borderRadius: 14,
    marginTop: 6,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  pickerOptionActive: { backgroundColor: '#f4f4f5' },
  pickerOptionText: { fontSize: 14, fontWeight: '600' },

  inputWrap: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  titleInput: { fontSize: 15, fontWeight: '500', padding: 0 },
  bodyWrap: { minHeight: 140 },
  bodyInput: { fontSize: 15, lineHeight: 22, padding: 0, minHeight: 120 },
  charCount: { fontSize: 11, textAlign: 'right', marginTop: 4, marginBottom: 2 },

  optionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
    marginBottom: 12,
  },
  optionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  optionChipText: { fontSize: 13, fontWeight: '600' },

  attachmentImageWrap: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 14,
    position: 'relative',
  },
  attachmentImagePreview: {
    width: '100%',
    height: 180,
  },
  attachmentImageRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '100%',
    height: 150,
    borderRadius: 10,
    marginBottom: 10,
  },
  attachmentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  attachmentIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentName: {
    fontSize: 13,
    fontWeight: '700',
  },
  attachmentSize: {
    fontSize: 11,
    marginTop: 2,
    fontWeight: '500',
  },
  attachmentRemoveBtn: {
    width: 24,
    height: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewAttachmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  previewAttachmentText: {
    fontSize: 11,
    color: '#3f9f86',
    fontWeight: '600',
  },

  previewCard: {
    borderWidth: 1.5,
    borderRadius: 24,
    padding: 16,
    marginTop: 6,
    marginBottom: 20,
  },
  previewLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.2, marginBottom: 8 },
  previewCategory: { fontSize: 11, fontWeight: '600', color: '#171717', letterSpacing: 0.2, marginBottom: 4 },
  previewTitle: { fontSize: 15, fontWeight: '600', lineHeight: 21, marginBottom: 6 },
  previewBody: { fontSize: 14, lineHeight: 20, marginBottom: 10 },
  previewPriorityTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  previewPriorityText: { fontSize: 11, fontWeight: '700' },

  publishBottomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#171717',
    borderRadius: 999,
    paddingVertical: 17,
    shadowColor: '#171717',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  publishBottomText: { fontSize: 16, fontWeight: '600', color: '#ffffff' },
});
