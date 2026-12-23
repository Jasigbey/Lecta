import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  Alert,
  Platform,
  StyleSheet,
} from 'react-native';
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Plus, ArrowUp, X, Trash2, Reply, Edit2, Smile } from 'lucide-react-native';
import { Mic3D as Mic } from '../common/Emoji3D';
import {
  useAudioRecorder,
  RecordingPresets,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { ArcSpinner } from '../common/ArcSpinner';
import { PopoverAnchor, getAnchorFromEvent } from '../common/GlassActionModal';
import type { ReplyReference } from '../../lib/chat-attachments';
import { log } from '../../lib/logger';
import { toast } from '../../lib/toast';

export interface ChatComposerHandle {
  setText: (text: string) => void;
  getText: () => string;
  focus: () => void;
}

interface ChatComposerProps {
  colors: any;
  isDarkMode: boolean;
  hidden?: boolean;
  isEditing: boolean;
  replyingTo: ReplyReference | null;
  uploading: boolean;
  onCancelEdit: () => void;
  onCancelReply: () => void;
  onSend: (text: string) => void;
  onTyping: (text: string) => void;
  onPressAttach: (anchor: PopoverAnchor | null) => void;
  onPressSticker: () => void;
  onSendVoice: (uri: string, durationSec: number) => void;
}

const BLUE = '#5b5bd6';

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Owns the text + voice recording state so typing never re-renders the message list
 * or the screen. iMessage layout: round "+" button, rounded input with the send arrow inside.
 */
export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(function ChatComposer(
  {
    colors,
    isDarkMode,
    hidden = false,
    isEditing,
    replyingTo,
    uploading,
    onCancelEdit,
    onCancelReply,
    onSend,
    onTyping,
    onPressAttach,
    onPressSticker,
    onSendVoice,
  },
  ref
) {
  const [text, setTextState] = useState('');
  const plusRef = useRef<any>(null);
  const textRef = useRef('');
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const setText = useCallback((value: string) => {
    textRef.current = value;
    setTextState(value);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      setText,
      getText: () => textRef.current,
      focus: () => inputRef.current?.focus(),
    }),
    [setText]
  );

  const handleChange = useCallback(
    (value: string) => {
      setText(value);
      onTyping(value);
    },
    [setText, onTyping]
  );

  const handleSend = useCallback(() => {
    const value = textRef.current.trim();
    if (!value) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setText('');
    onTyping('');
    onSend(value);
  }, [onSend, onTyping, setText]);

  // ───────── voice notes ─────────
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recSecondsRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };
  useEffect(() => clearTimer, []);

  const startRecording = async () => {
    try {
      const { status } = await requestRecordingPermissionsAsync();
      if (status !== 'granted') {
        toast.fromAlert('Microphone Permission Required', 'Please allow microphone access to record voice notes.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      recSecondsRef.current = 0;
      setRecSeconds(0);
      setIsRecording(true);
      timerRef.current = setInterval(() => {
        recSecondsRef.current += 1;
        setRecSeconds(recSecondsRef.current);
      }, 1000);
    } catch (err) {
      log.error('Failed to start recording:', err);
      toast.fromAlert('Recording Error', 'Could not access microphone.');
    }
  };

  const cancelRecording = async () => {
    clearTimer();
    setIsRecording(false);
    try {
      await recorder.stop();
    } catch (e) {
      log.error('Error canceling recording:', e);
    }
  };

  const finishRecording = async () => {
    clearTimer();
    setIsRecording(false);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error('No audio recorded');
      onSendVoice(uri, recSecondsRef.current);
    } catch (err: any) {
      log.error('Voice note error:', err);
      toast.fromAlert('Voice Note Failed', err?.message || 'Could not record voice note.');
    }
  };

  if (hidden) return null;

  const hasText = text.trim().length > 0;
  const muted = isDarkMode ? '#8e8e93' : '#8a8a8e';
  const fieldBorder = isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(60,60,67,0.3)';
  const circleBg = isDarkMode ? '#2c2c2e' : '#e9e9eb';

  return (
    <View style={[styles.wrap, { backgroundColor: colors.background }]}>
      {isEditing && (
        <View style={styles.banner}>
          <Edit2 size={15} color={(isDarkMode ? "#ffffff" : "#0a0a0a")} />
          <Text style={[styles.bannerTitle, { color: (isDarkMode ? "#ffffff" : "#0a0a0a") }]}>Edit Message</Text>
          <View style={styles.flex} />
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onCancelEdit} hitSlop={10}>
            <X size={18} color={muted} />
          </Pressable>
        </View>
      )}
      {replyingTo && (
        <View style={styles.banner}>
          <Reply size={15} color={(isDarkMode ? "#ffffff" : "#0a0a0a")} />
          <View style={styles.flex}>
            <Text style={[styles.bannerTitle, { color: (isDarkMode ? "#ffffff" : "#0a0a0a") }]} numberOfLines={1}>
              Reply to {replyingTo.senderName}
            </Text>
            <Text style={[styles.bannerText, { color: colors.textSecondary }]} numberOfLines={1}>
              {replyingTo.text}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onCancelReply} hitSlop={10}>
            <X size={18} color={muted} />
          </Pressable>
        </View>
      )}
      {uploading && (
        <View style={styles.banner}>
          <ArcSpinner size={15} color={(isDarkMode ? "#ffffff" : "#0a0a0a")} />
          <Text style={[styles.bannerText, { color: colors.textSecondary }]}>Uploading…</Text>
        </View>
      )}

      {isRecording ? (
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete"
            onPress={cancelRecording}
            style={[styles.circleBtn, { backgroundColor: circleBg }]}
            hitSlop={6}
          >
            <Trash2 size={19} color="#ff453a" />
          </Pressable>
          <View style={[styles.field, styles.recordField, { borderColor: fieldBorder }]}>
            <View style={styles.recDot} />
            <Text style={[styles.recTime, { color: colors.text }]}>{formatDuration(recSeconds)}</Text>
            <Text style={[styles.recHint, { color: muted }]}>Recording…</Text>
            <Pressable accessibilityRole="button" onPress={finishRecording} style={styles.sendBtn} hitSlop={6}>
              <ArrowUp size={18} color="#ffffff" strokeWidth={2.8} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Add"
            ref={plusRef}
            onPress={(e) => {
              // Anchor the attachment menu on the exact centre of this button.
              const fallback = getAnchorFromEvent(e);
              const node: any = plusRef.current;
              if (node?.measureInWindow) {
                node.measureInWindow((x: number, y: number, w: number, h: number) => {
                  onPressAttach(w > 0 ? { x: x + w / 2, y: y + h / 2 } : fallback);
                });
              } else {
                onPressAttach(fallback);
              }
            }}
            disabled={uploading}
            style={[styles.circleBtn, { backgroundColor: colors.primary, opacity: uploading ? 0.5 : 1 }]}
            hitSlop={6}
          >
            <Plus size={22} color={colors.onPrimary} strokeWidth={2.4} />
          </Pressable>

          <View style={[styles.field, { borderColor: fieldBorder }]}>
            <TextInput
              ref={inputRef}
              style={[styles.input, { color: colors.text }]}
              placeholder="Message"
              placeholderTextColor={muted}
              value={text}
              onChangeText={handleChange}
              multiline
              maxLength={1000}
              selectionColor={(isDarkMode ? "#ffffff" : "#0a0a0a")}
              keyboardAppearance={isDarkMode ? 'dark' : 'light'}
              textAlignVertical="center"
            />
            {!hasText && (
              <Pressable accessibilityRole="button" onPress={onPressSticker} disabled={uploading} style={styles.micBtn} hitSlop={8}>
                <Smile size={21} color={muted} />
              </Pressable>
            )}
            {hasText ? (
              <Animated.View entering={ZoomIn.duration(130)} exiting={ZoomOut.duration(90)}>
                <Pressable accessibilityRole="button" onPress={handleSend} style={styles.sendBtn} hitSlop={6}>
                  <ArrowUp size={18} color="#ffffff" strokeWidth={2.8} />
                </Pressable>
              </Animated.View>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel="Record voice note" onPress={startRecording} disabled={uploading} style={styles.micBtn} hitSlop={8}>
                <Mic size={20} color={muted} />
              </Pressable>
            )}
          </View>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { paddingTop: 6 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  bannerTitle: { fontSize: 12.5, fontWeight: '700' },
  bannerText: { fontSize: 12.5 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingBottom: 6,
    gap: 8,
  },
  circleBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    minHeight: 36,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingLeft: 14,
    paddingRight: 4,
  },
  recordField: { alignItems: 'center', gap: 8, paddingVertical: 3 },
  input: {
    flex: 1,
    fontSize: 16,
    maxHeight: 120,
    minHeight: 34,
    paddingTop: Platform.OS === 'ios' ? 8 : 4,
    paddingBottom: Platform.OS === 'ios' ? 8 : 4,
    paddingRight: 6,
  },
  sendBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
    marginLeft: 2,
  },
  micBtn: {
    width: 28,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#ff453a' },
  recTime: { fontSize: 15, fontWeight: '600' },
  recHint: { flex: 1, fontSize: 13 },
});
