import React, { useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  StyleSheet,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  interpolate,
  Extrapolation,
  runOnJS,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  FileText,
  Play,
  Pause,
  ExternalLink,
  Check,
  CheckCheck,
  AlertCircle,
  Reply,
} from 'lucide-react-native';
import { Message } from '../../types/chat';
import { parseMessageContent, getDocumentTypeInfo } from '../../lib/chat-attachments';
import { LinkifiedText } from '../common/LinkifiedText';
import { PopoverAnchor, getAnchorFromEvent } from '../common/GlassActionModal';

interface ChatMessageItemProps {
  message: Message;
  isMe: boolean;
  currentUserId?: string;
  colors: any;
  isDarkMode: boolean;
  readReceipts: boolean;
  playingAudioUrl: string | null;
  isPlaying: boolean;
  playbackPosition: number;
  playbackDuration: number;
  localReactions?: Record<string, string[]>;
  selectionMode?: boolean;
  isSelected?: boolean;
  onPlayAudio: (url: string) => void;
  onViewImage: (img: {
    url: string;
    name?: string;
    caption?: string;
    time?: string;
    isMe?: boolean;
  }) => void;
  onSelectDoc: (
    doc: {
      id: string;
      url: string;
      name: string;
      size: string;
    },
    anchor?: PopoverAnchor | null
  ) => void;
  onLongPress: (msg: Message, anchor?: PopoverAnchor | null) => void;
  onSwipeReply?: (msg: Message) => void;
  onPressReplyQuote?: (targetMsgId: string) => void;
  onToggleReaction?: (msg: Message, emoji: string) => void;
  onToggleSelect?: (msg: Message) => void;
  onRetry?: (msg: Message) => void;
}

function formatTime(dateStr: string) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatAudioDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function ChatMessageItemInner({
  message,
  isMe,
  currentUserId,
  colors,
  isDarkMode,
  readReceipts,
  playingAudioUrl,
  isPlaying,
  playbackPosition,
  playbackDuration,
  localReactions,
  selectionMode = false,
  isSelected = false,
  onPlayAudio,
  onViewImage,
  onSelectDoc,
  onLongPress,
  onSwipeReply,
  onPressReplyQuote,
  onToggleReaction,
  onToggleSelect,
  onRetry,
}: ChatMessageItemProps) {
  const timeString = formatTime(message.created_at);
  const parsed = useMemo(() => parseMessageContent(message.content), [message.content]);
  const hasAttachment = !!parsed.attachment;
  const reactionsMap = localReactions || parsed.reactions || {};
  const reactionEntries = useMemo(
    () =>
      Object.entries(reactionsMap).filter(
        ([, users]) => Array.isArray(users) && users.length > 0
      ),
    [reactionsMap]
  );

  // Keep latest props in refs so gestures never tear down mid-interaction
  const latestMsgRef = useRef(message);
  latestMsgRef.current = message;
  const latestSwipeReplyRef = useRef(onSwipeReply);
  latestSwipeReplyRef.current = onSwipeReply;
  const latestLongPressRef = useRef(onLongPress);
  latestLongPressRef.current = onLongPress;
  const latestToggleSelectRef = useRef(onToggleSelect);
  latestToggleSelectRef.current = onToggleSelect;

  // Smooth UI-thread left-to-right swipe-to-reply gesture (Reanimated + RNGH)
  const swipeX = useSharedValue(0);
  const hapticFired = useSharedValue(false);

  const triggerHaptic = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  const triggerSwipeReply = useCallback(() => {
    latestSwipeReplyRef.current?.(latestMsgRef.current);
  }, []);

  const triggerLongPress = useCallback((absX: number, absY: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    latestLongPressRef.current(latestMsgRef.current, { x: absX, y: absY });
  }, []);

  const triggerSelectToggle = useCallback(() => {
    latestToggleSelectRef.current?.(latestMsgRef.current);
  }, []);

  const composedGesture = useMemo(() => {
    const panGesture = Gesture.Pan()
      .enabled(!selectionMode)
      .activeOffsetX([4, 9999])
      .failOffsetY([-22, 22])
      .onBegin(() => {
        hapticFired.value = false;
      })
      .onUpdate((e) => {
        const rawX = Math.max(0, e.translationX);
        const dampedX = rawX <= 42 ? rawX : 42 + (rawX - 42) * 0.3;
        swipeX.value = Math.min(dampedX, 72);

        if (rawX >= 26 && !hapticFired.value) {
          hapticFired.value = true;
          runOnJS(triggerHaptic)();
        } else if (rawX < 18 && hapticFired.value) {
          hapticFired.value = false;
        }
      })
      .onEnd((e) => {
        const shouldReply =
          e.translationX >= 24 ||
          (e.velocityX > 200 && e.translationX > 10);

        if (shouldReply) {
          if (!hapticFired.value) {
            runOnJS(triggerHaptic)();
          }
          runOnJS(triggerSwipeReply)();
        }

        swipeX.value = withSpring(0, {
          damping: 26,
          stiffness: 420,
          mass: 0.55,
        });
      })
      .onFinalize(() => {
        swipeX.value = withSpring(0, {
          damping: 26,
          stiffness: 420,
          mass: 0.55,
        });
      });

    const longPressGesture = Gesture.LongPress()
      .enabled(!selectionMode)
      .minDuration(240)
      .maxDistance(14)
      .onStart((e) => {
        runOnJS(triggerLongPress)(e.absoluteX, e.absoluteY);
      });

    const tapGesture = Gesture.Tap()
      .enabled(selectionMode)
      .onEnd(() => {
        runOnJS(triggerSelectToggle)();
      });

    return Gesture.Race(panGesture, longPressGesture, tapGesture);
  }, [selectionMode, triggerHaptic, triggerSwipeReply, triggerLongPress, triggerSelectToggle]);

  const bubbleAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: swipeX.value }],
  }));

  const replyBadgeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(swipeX.value, [0, 8, 26], [0, 0.5, 1], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(swipeX.value, [0, 26, 56], [0.55, 1, 1.12], Extrapolation.CLAMP),
      },
    ],
  }));

  const renderStatusIcon = (size = 13) => {
    if (!isMe) return null;

    if (message.status === 'failed') {
      return (
        <AlertCircle
          size={size}
          color="#fca5a5"
          style={{ marginLeft: 3 }}
        />
      );
    }

    if (readReceipts) {
      return (
        <CheckCheck
          size={size}
          color="#93c5fd"
          style={{ marginLeft: 3 }}
        />
      );
    }

    return (
      <Check
        size={size}
        color="rgba(255, 255, 255, 0.7)"
        style={{ marginLeft: 3 }}
      />
    );
  };

  return (
    <GestureDetector gesture={composedGesture}>
      <View style={styles.swipeContainer}>
        {/* Reply Arrow Indicator revealed on left-to-right swipe */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.swipeReplyBadge,
            {
              backgroundColor: isDarkMode
                ? 'rgba(255,255,255,0.14)'
                : 'rgba(15,23,42,0.08)',
            },
            replyBadgeStyle,
          ]}
        >
          <Reply size={16} color={colors.text} />
        </Animated.View>

        <Animated.View
          style={[
            styles.msgRow,
            isMe ? styles.userMsgRow : styles.otherMsgRow,
            bubbleAnimatedStyle,
          ]}
        >
        {selectionMode && (
          <TouchableOpacity
            onPress={() => onToggleSelect?.(message)}
            style={styles.selectCircleWrap}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.selectCircle,
                { borderColor: isSelected ? '#2563eb' : colors.textMuted },
                isSelected && { backgroundColor: '#2563eb' },
              ]}
            >
              {isSelected && <Check size={12} color="#ffffff" />}
            </View>
          </TouchableOpacity>
        )}

        <View style={[styles.bubbleCol, isMe ? styles.userBubbleCol : styles.otherBubbleCol]}>
          <View
            style={[
              styles.bubble,
              isMe
                ? styles.userBubble
                : [styles.otherBubble, { backgroundColor: colors.card, borderColor: colors.cardBorder }],
            ]}
          >
            {/* Quoted Reply Block */}
            {parsed.replyTo && (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => onPressReplyQuote?.(parsed.replyTo!.id)}
                style={[
                  styles.replyQuoteBox,
                  {
                    backgroundColor: isMe
                      ? 'rgba(255, 255, 255, 0.16)'
                      : isDarkMode
                      ? 'rgba(255, 255, 255, 0.06)'
                      : 'rgba(37, 99, 235, 0.08)',
                    borderLeftColor: isMe ? '#ffffff' : '#2563eb',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.replyQuoteSender,
                    { color: isMe ? '#ffffff' : '#2563eb' },
                  ]}
                  numberOfLines={1}
                >
                  {parsed.replyTo.senderName}
                </Text>
                <Text
                  style={[
                    styles.replyQuoteText,
                    { color: isMe ? 'rgba(255,255,255,0.85)' : colors.textSecondary },
                  ]}
                  numberOfLines={2}
                >
                  {parsed.replyTo.text}
                </Text>
              </TouchableOpacity>
            )}
        {/* Image Attachment */}
        {hasAttachment && parsed.attachment?.type === 'image' && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() =>
              onViewImage({
                url: parsed.attachment!.url,
                name: parsed.attachment!.name,
                caption: parsed.text,
                time: timeString,
                isMe,
              })
            }
            style={styles.imageAttachWrap}
          >
            <Image
              source={{ uri: parsed.attachment.url }}
              style={styles.attachedImage}
              resizeMode="cover"
            />
          </TouchableOpacity>
        )}

        {/* Document Attachment */}
        {hasAttachment && parsed.attachment?.type === 'document' && (() => {
          const docInfo = getDocumentTypeInfo(parsed.attachment!.name);
          return (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={(e) =>
                onSelectDoc(
                  {
                    id: message.id,
                    url: parsed.attachment!.url,
                    name: parsed.attachment!.name || 'Document',
                    size: parsed.attachment!.size || 'Document',
                  },
                  getAnchorFromEvent(e)
                )
              }
              style={[
                styles.docAttachCard,
                {
                  backgroundColor: isMe
                    ? 'rgba(255,255,255,0.15)'
                    : isDarkMode
                    ? '#171717'
                    : '#f8fafc',
                  borderColor: isMe ? 'rgba(255,255,255,0.3)' : colors.cardBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.docIconBg,
                  { backgroundColor: isMe ? '#ffffff' : docInfo.bgColor },
                ]}
              >
                <FileText size={20} color={isMe ? '#2563eb' : docInfo.color} />
              </View>
              <View style={styles.docDetails}>
                <Text
                  style={[styles.docName, { color: isMe ? '#ffffff' : colors.text }]}
                  numberOfLines={1}
                >
                  {parsed.attachment!.name || 'Document'}
                </Text>
                <View style={styles.docSubRow}>
                  <View
                    style={[
                      styles.docBadge,
                      {
                        backgroundColor: isMe
                          ? 'rgba(255,255,255,0.25)'
                          : isDarkMode
                          ? '#262626'
                          : '#e2e8f0',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.docBadgeText,
                        { color: isMe ? '#ffffff' : docInfo.color },
                      ]}
                    >
                      {docInfo.ext}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.docSize,
                      { color: isMe ? '#bfdbfe' : colors.textSecondary },
                    ]}
                  >
                    {parsed.attachment!.size || 'Tap to view'}
                  </Text>
                </View>
              </View>
              <ExternalLink
                size={16}
                color={isMe ? '#ffffff' : colors.textMuted}
              />
            </TouchableOpacity>
          );
        })()}

        {/* Voice Note Attachment */}
        {hasAttachment && parsed.attachment?.type === 'audio' && (
          <View
            style={[
              styles.audioAttachCard,
              {
                backgroundColor: isMe
                  ? 'rgba(255,255,255,0.15)'
                  : isDarkMode
                  ? '#171717'
                  : '#f1f5f9',
                borderColor: isMe ? 'rgba(255,255,255,0.3)' : colors.cardBorder,
              },
            ]}
          >
            <TouchableOpacity
              style={[
                styles.audioPlayBtn,
                { backgroundColor: isMe ? '#ffffff' : '#2563eb' },
              ]}
              onPress={() => onPlayAudio(parsed.attachment!.url)}
              activeOpacity={0.8}
            >
              {playingAudioUrl === parsed.attachment.url && isPlaying ? (
                <Pause size={16} color={isMe ? '#2563eb' : '#ffffff'} />
              ) : (
                <Play
                  size={16}
                  color={isMe ? '#2563eb' : '#ffffff'}
                  style={{ marginLeft: 2 }}
                />
              )}
            </TouchableOpacity>
            <View style={styles.audioWaveformWrap}>
              <View
                style={[
                  styles.audioTrackLine,
                  {
                    backgroundColor: isMe
                      ? 'rgba(255,255,255,0.4)'
                      : colors.cardBorder,
                  },
                ]}
              >
                {playingAudioUrl === parsed.attachment.url && playbackDuration > 0 && (
                  <View
                    style={[
                      styles.audioProgressLine,
                      {
                        width: `${Math.min(
                          100,
                          (playbackPosition / playbackDuration) * 100
                        )}%`,
                        backgroundColor: isMe ? '#ffffff' : '#2563eb',
                      },
                    ]}
                  />
                )}
              </View>
              <View style={styles.audioMetaRow}>
                <Text
                  style={[
                    styles.audioTimeText,
                    { color: isMe ? '#bfdbfe' : colors.textSecondary },
                  ]}
                >
                  {playingAudioUrl === parsed.attachment.url && isPlaying
                    ? formatAudioDuration(playbackPosition)
                    : formatAudioDuration(parsed.attachment.duration || 0)}
                </Text>

                <View style={styles.audioInlineTimeWrap}>
                  {message.is_edited && (
                    <Text
                      style={[
                        styles.editedText,
                        isMe
                          ? { color: 'rgba(255,255,255,0.7)' }
                          : { color: colors.textMuted },
                      ]}
                    >
                      (edited)
                    </Text>
                  )}
                  <Text
                    style={[
                      styles.timeText,
                      isMe ? styles.userTimeText : { color: colors.textMuted },
                    ]}
                  >
                    {timeString}
                  </Text>
                  {renderStatusIcon(13)}
                </View>
              </View>
            </View>
          </View>
        )}

        {/* Text Message or Caption with Inline Timestamp */}
        {parsed.text ? (
          <View style={[styles.msgInlineRow, hasAttachment && { marginTop: 6 }]}>
            <LinkifiedText
              text={parsed.text}
              style={[
                styles.msgText,
                isMe ? styles.userMsgText : { color: colors.text },
              ]}
              linkStyle={{
                color: isMe ? '#ffffff' : '#2563eb',
                textDecorationLine: 'underline',
                fontWeight: '600',
              }}
            />
            <View style={styles.inlineMetaWrap}>
              {message.is_edited && (
                <Text
                  style={[
                    styles.editedText,
                    isMe
                      ? { color: 'rgba(255,255,255,0.7)' }
                      : { color: colors.textMuted },
                  ]}
                >
                  (edited)
                </Text>
              )}
              <Text
                style={[
                  styles.timeText,
                  isMe ? styles.userTimeText : { color: colors.textMuted },
                ]}
              >
                {timeString}
              </Text>
              {renderStatusIcon(14)}
            </View>
          </View>
        ) : (
          parsed.attachment?.type !== 'audio' && (
            <View
              style={[
                styles.inlineMetaWrap,
                { alignSelf: 'flex-end', marginTop: 4 },
              ]}
            >
              <Text
                style={[
                  styles.timeText,
                  isMe ? styles.userTimeText : { color: colors.textMuted },
                ]}
              >
                {timeString}
              </Text>
              {renderStatusIcon(14)}
            </View>
          )
        )}
      </View>

      {/* Emoji Reactions Row */}
      {reactionEntries.length > 0 && (
        <View style={[styles.reactionsRow, isMe ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
          {reactionEntries.map(([emoji, users]) => {
            const reactedByMe = !!currentUserId && users.includes(currentUserId);
            return (
              <TouchableOpacity
                key={emoji}
                onPress={() => onToggleReaction?.(message, emoji)}
                activeOpacity={0.75}
                style={[
                  styles.reactionChip,
                  {
                    backgroundColor: reactedByMe
                      ? isDarkMode
                        ? 'rgba(37, 99, 235, 0.35)'
                        : '#dbeafe'
                      : isDarkMode
                      ? 'rgba(255, 255, 255, 0.1)'
                      : '#f1f5f9',
                    borderColor: reactedByMe
                      ? '#2563eb'
                      : isDarkMode
                      ? 'rgba(255, 255, 255, 0.14)'
                      : '#e2e8f0',
                  },
                ]}
              >
                <Text style={styles.reactionEmoji}>{emoji}</Text>
                {users.length > 1 && (
                  <Text
                    style={[
                      styles.reactionCount,
                      { color: reactedByMe ? '#2563eb' : colors.textSecondary },
                    ]}
                  >
                    {users.length}
                  </Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Tap-to-retry on Delivery Failure */}
      {isMe && message.status === 'failed' && (
        <TouchableOpacity
          style={styles.retryWrap}
          onPress={() => onRetry?.(message)}
          activeOpacity={0.7}
        >
          <AlertCircle size={12} color="#ef4444" />
          <Text style={styles.retryText}>Not delivered. Tap to retry</Text>
        </TouchableOpacity>
      )}
      </View>
    </Animated.View>
      </View>
    </GestureDetector>
  );
}

export const ChatMessageItem = React.memo(ChatMessageItemInner);

const styles = StyleSheet.create({
  swipeContainer: {
    position: 'relative',
    justifyContent: 'center',
  },
  swipeReplyBadge: {
    position: 'absolute',
    left: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectCircleWrap: {
    justifyContent: 'center',
    paddingRight: 10,
  },
  selectCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgRow: {
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  userMsgRow: {
    justifyContent: 'flex-end',
  },
  otherMsgRow: {
    justifyContent: 'flex-start',
  },
  bubbleCol: {
    maxWidth: '80%',
  },
  userBubbleCol: {
    alignItems: 'flex-end',
  },
  otherBubbleCol: {
    alignItems: 'flex-start',
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  replyQuoteBox: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginBottom: 6,
  },
  replyQuoteSender: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 1,
  },
  replyQuoteText: {
    fontSize: 12.5,
  },
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 4,
  },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  reactionEmoji: {
    fontSize: 13,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  retryWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-end',
    marginTop: 4,
    paddingHorizontal: 4,
  },
  retryText: {
    fontSize: 11,
    color: '#ef4444',
    fontWeight: '600',
  },
  userBubble: {
    backgroundColor: '#2563eb',
    borderBottomRightRadius: 4,
  },
  otherBubble: {
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  imageAttachWrap: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 4,
  },
  attachedImage: {
    width: 220,
    height: 165,
    borderRadius: 12,
  },
  docAttachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 200,
  },
  docIconBg: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docDetails: {
    flex: 1,
  },
  docName: {
    fontSize: 13,
    fontWeight: '700',
  },
  docSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  docBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  docBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  docSize: {
    fontSize: 11,
  },
  audioAttachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 220,
  },
  audioPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioWaveformWrap: {
    flex: 1,
  },
  audioTrackLine: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 6,
  },
  audioProgressLine: {
    height: '100%',
  },
  audioMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  audioTimeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  audioInlineTimeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  msgInlineRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
    gap: 6,
  },
  msgText: {
    fontSize: 15,
    lineHeight: 20,
    flexShrink: 1,
  },
  userMsgText: {
    color: '#ffffff',
  },
  inlineMetaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 'auto',
    paddingLeft: 4,
    paddingTop: 4,
  },
  timeText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  userTimeText: {
    color: 'rgba(255, 255, 255, 0.7)',
  },
  editedText: {
    fontSize: 9.5,
    fontStyle: 'italic',
    marginRight: 4,
  },
});
