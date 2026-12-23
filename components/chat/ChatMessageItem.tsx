import React, { useMemo } from 'react';
import { SignedImage } from '../common/SignedImage';
import { View, Text, Pressable, Dimensions, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { FileText, Play, Pause, Check, AlertCircle, Reply, Link2 } from 'lucide-react-native';
import { openLink } from '../../lib/open-link';
import { Message, PendingUploadItem } from '../../types/chat';
import {
  parseMessageContent,
  getDocumentTypeInfo,
  ChatAttachment,
} from '../../lib/chat-attachments';
import type { GroupPosition } from '../../lib/chat-rows';
import { useAudioPlayback } from '../../lib/chat-audio-store';
import { useResolvedUrls } from '../../lib/chat-files';
import { LinkifiedText } from '../common/LinkifiedText';
import { ArcSpinner } from '../common/ArcSpinner';
import { PopoverAnchor, getAnchorFromEvent } from '../common/GlassActionModal';
import { ChatImageGrid, GridImage } from './ChatImageGrid';
import { ChatImageStack } from './ChatImageStack';

/** Stable bag of callbacks so row props stay referentially equal between renders. */
export interface ChatRowActions {
  onPlayAudio: (url: string) => void;
  onViewImage: (img: {
    url: string;
    name?: string;
    caption?: string;
    time?: string;
    isMe?: boolean;
    images?: { url: string; name?: string }[];
    index?: number;
  }) => void;
  onSelectDoc: (
    doc: { id: string; url: string; name: string; size: string },
    anchor?: PopoverAnchor | null
  ) => void;
  onLongPress: (msg: Message, anchor?: PopoverAnchor | null) => void;
  onSwipeReply: (msg: Message) => void;
  onPressReplyQuote: (targetMsgId: string) => void;
  onToggleReaction: (msg: Message, emoji: string) => void;
  onToggleSelect: (msg: Message) => void;
  onToggleTime: (msgId: string) => void;
  onRetry: (msg: Message) => void;
}

interface ChatMessageItemProps {
  message: Message;
  position: GroupPosition;
  dividerLabel: string | null;
  isLastOwn: boolean;
  isReadByPeer: boolean;
  isMe: boolean;
  senderName?: string;
  currentUserId?: string;
  colors: any;
  isDarkMode: boolean;
  readReceipts: boolean;
  localReactions?: Record<string, string[]>;
  selectionMode: boolean;
  isSelected: boolean;
  showTime: boolean;
  /** In-chat search: this message matches / is the focused match. */
  searchState?: 'match' | 'current';
  actions: ChatRowActions;
}

// Black-and-white ink: strong fill and the color that sits on it.
const ink = (dark: boolean) => (dark ? { strong: '#ffffff', on: '#0a0a0a' } : { strong: '#0a0a0a', on: '#ffffff' });
const SWIPE_TRIGGER = 52;
const SWIPE_MAX = 78;
const MEDIA_WIDTH = Math.min(264, Math.round(Dimensions.get('window').width * 0.68));

const noop = () => {};

const LINK_RE = /((?:https?:\/\/|www\.)[^\s]+)/i;

function extractFirstLink(text?: string): { url: string; host: string } | null {
  const m = text ? LINK_RE.exec(text) : null;
  if (!m) return null;
  const url = m[1].replace(/[.,;:!?)]+$/, '');
  const full = url.startsWith('http') ? url : `https://${url}`;
  const host = full.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].replace(/^www\./i, '');
  return host ? { url: full, host } : null;
}

function formatTime(dateStr: string) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatAudioDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/** iMessage style speech-bubble tail (drawn flush against the bottom corner of the bubble). */
function BubbleTail({ color, side }: { color: string; side: 'left' | 'right' }) {
  return (
    <Svg
      width={12}
      height={16}
      viewBox="0 0 12 16"
      style={[
        styles.tail,
        side === 'right' ? { right: -6 } : { left: -6, transform: [{ scaleX: -1 }] },
      ]}
      pointerEvents="none"
    >
      <Path d="M0 0 V16 H4 Q10 15.5 12 15 Q7 12 6 6 V0 Z" fill={color} />
    </Svg>
  );
}

function AudioBubbleContent({
  attachment,
  isMe,
  isDarkMode,
  onPlay,
}: {
  attachment: ChatAttachment;
  isMe: boolean;
  isDarkMode: boolean;
  onPlay: (url: string) => void;
}) {
  const playback = useAudioPlayback(attachment.url);
  const active = playback.url === attachment.url;
  const fg = isMe ? ink(isDarkMode).on : isDarkMode ? '#ffffff' : '#000000';
  const track = isMe ? (isDarkMode ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.35)') : isDarkMode ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)';
  const progress =
    active && playback.duration > 0 ? Math.min(1, playback.position / playback.duration) : 0;
  return (
    <View style={styles.audioRow}>
      <Pressable accessibilityRole="button"
        onPress={() => onPlay(attachment.url)}
        style={[styles.audioPlayBtn, { backgroundColor: isMe ? ink(isDarkMode).on : ink(isDarkMode).strong }]}
        hitSlop={6}
      >
        {active && playback.isPlaying ? (
          <Pause size={16} color={isMe ? ink(isDarkMode).strong : ink(isDarkMode).on} />
        ) : (
          <Play size={16} color={isMe ? ink(isDarkMode).strong : ink(isDarkMode).on} style={{ marginLeft: 2 }} />
        )}
      </Pressable>
      <View style={styles.audioBody}>
        <View style={[styles.audioTrack, { backgroundColor: track }]}>
          <View style={[styles.audioProgress, { width: `${progress * 100}%`, backgroundColor: fg }]} />
        </View>
        <Text style={[styles.audioTime, { color: fg, opacity: 0.75 }]}>
          {active && playback.isPlaying
            ? formatAudioDuration(playback.position)
            : formatAudioDuration(attachment.duration || playback.duration || 0)}
        </Text>
      </View>
    </View>
  );
}

function ChatMessageItemInner({
  message,
  position,
  dividerLabel,
  isLastOwn,
  isReadByPeer,
  isMe,
  senderName,
  currentUserId,
  colors,
  isDarkMode,
  readReceipts,
  localReactions,
  selectionMode,
  isSelected,
  showTime,
  searchState,
  actions,
}: ChatMessageItemProps) {
  const parsed = useMemo(() => parseMessageContent(message.content), [message.content]);
  const pending = message.pendingUpload;

  // Private attachments are stored as references; sign them just before display.
  const attachmentRefs = useMemo(() => (parsed.attachments ?? []).map((a) => a.url), [parsed.attachments]);
  const resolvedUrls = useResolvedUrls(attachmentRefs);
  const resolvedKey = resolvedUrls.join('|');

  // Everything that has to be drawn for attachments, whether uploaded or still uploading.
  const media = useMemo(() => {
    const images: GridImage[] = [];
    const docs: (ChatAttachment & { status?: PendingUploadItem['status'] })[] = [];
    const audios: ChatAttachment[] = [];
    if (pending) {
      for (const it of pending.items) {
        if (it.type === 'image') {
          images.push({ uri: it.uri, width: it.width, height: it.height, status: it.status });
        } else {
          docs.push({ url: it.uri, type: 'document', name: it.name, size: it.size, status: it.status });
        }
      }
    } else if (!parsed.sticker) {
      for (const [idx, a] of (parsed.attachments ?? []).entries()) {
        if (a.type === 'image') images.push({ uri: resolvedUrls[idx] ?? '', width: a.width, height: a.height });
        else if (a.type === 'document') docs.push(a);
        else if (a.type === 'audio') audios.push(a);
      }
    }
    return { images, docs, audios, sticker: pending ? undefined : parsed.sticker };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed.attachments, parsed.sticker, pending, resolvedKey]);

  const text = pending ? pending.caption : parsed.sticker ? '' : parsed.text;
  const replyTo = pending?.replyTo ?? parsed.replyTo;
  const timeString = formatTime(message.created_at);
  const reactionsMap = localReactions || parsed.reactions;
  const reactionEntries = useMemo(
    () =>
      Object.entries(reactionsMap || {}).filter(
        ([, users]) => Array.isArray(users) && users.length > 0
      ),
    [reactionsMap]
  );

  const firstLink = useMemo(() => extractFirstLink(text), [text]);
  const hasTail = position === 'single' || position === 'last';
  const bubbleColor = isMe ? ink(isDarkMode).strong : isDarkMode ? '#2c2c2e' : '#e9e9eb';
  const textColor = isMe ? ink(isDarkMode).on : isDarkMode ? '#ffffff' : '#000000';
  const onlyMedia = !text && media.images.length > 0;
  const hasReactions = reactionEntries.length > 0;
  const reactionHost: 'text' | 'sticker' | 'image' | 'doc' | 'audio' | null = !hasReactions
    ? null
    : media.sticker
    ? 'sticker'
    : text
    ? 'text'
    : media.images.length > 0
    ? 'image'
    : media.docs.length > 0
    ? 'doc'
    : media.audios.length > 0
    ? 'audio'
    : null;
  const reactionsEl = hasReactions ? (
    <Reactions
      entries={reactionEntries}
      isMe={isMe}
      currentUserId={currentUserId}
      isDarkMode={isDarkMode}
      bg={colors.background}
      onToggle={(emoji) => actions.onToggleReaction(message, emoji)}
    />
  ) : null;

  // ───────── swipe-to-reply (UI thread, no JS per frame) ─────────
  const swipeX = useSharedValue(0);
  const pastThreshold = useSharedValue(false);

  const gesture = useMemo(() => {
    const fireHaptic = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const fireReply = () => actions.onSwipeReply(message);
    const fireLongPress = (x: number, y: number) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      actions.onLongPress(message, { x, y });
    };

    const pan = Gesture.Pan()
      // Photo decks own horizontal swipes; reply for those lives in the long-press menu.
      .enabled(!selectionMode && media.images.length < 2)
      .minPointers(1)
      .maxPointers(1)
      // Right swipe only; any real vertical movement hands the touch back to the list.
      .activeOffsetX([-9999, 14])
      .failOffsetX(-10)
      .failOffsetY([-10, 10])
      .onBegin(() => {
        pastThreshold.value = false;
      })
      .onUpdate((e) => {
        const x = Math.max(0, e.translationX);
        // Rubber-band past the trigger point.
        swipeX.value = x <= SWIPE_TRIGGER ? x : Math.min(SWIPE_TRIGGER + (x - SWIPE_TRIGGER) * 0.25, SWIPE_MAX);
        if (x >= SWIPE_TRIGGER && !pastThreshold.value) {
          pastThreshold.value = true;
          scheduleOnRN(fireHaptic);
        } else if (x < SWIPE_TRIGGER - 10 && pastThreshold.value) {
          pastThreshold.value = false;
        }
      })
      .onEnd(() => {
        if (pastThreshold.value) scheduleOnRN(fireReply);
      })
      .onFinalize(() => {
        pastThreshold.value = false;
        swipeX.value = withSpring(0, { damping: 22, stiffness: 320, mass: 0.6 });
      });

    const longPress = Gesture.LongPress()
      .enabled(!selectionMode)
      .minDuration(320)
      .maxDistance(10)
      .onStart((e) => {
        scheduleOnRN(fireLongPress, e.absoluteX, e.absoluteY);
      });

    return Gesture.Race(pan, longPress);
  }, [selectionMode, media.images.length, message, actions, swipeX, pastThreshold]);

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: swipeX.value }] }));
  const arrowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(swipeX.value, [8, SWIPE_TRIGGER * 0.8], [0, 1], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(swipeX.value, [8, SWIPE_TRIGGER, SWIPE_MAX], [0.5, 1, 1.15], Extrapolation.CLAMP) },
    ],
  }));

  // ───────── status / meta line ─────────
  const failed = isMe && message.status === 'failed';
  let statusText = '';
  if (isMe && isLastOwn) {
    if (message.status === 'sending') statusText = 'Sending…';
    else if (failed) statusText = '';
    else statusText = readReceipts && isReadByPeer ? 'Read' : 'Delivered';
  }
  const metaParts: string[] = [];
  if (showTime && timeString) metaParts.push(timeString);
  if (message.is_edited) metaParts.push('Edited');
  if (statusText) metaParts.push(statusText);
  const metaLine = metaParts.join(' · ');

  const bubbleBottomGap = position === 'first' || position === 'middle' ? 2 : 9;
  const tailRadius = hasTail ? { [isMe ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: 5 } : null;

  const openImage = (i: number) => {
    const img = media.images[i];
    if (!img || !img.uri || (img.status && img.status !== 'done')) return;
    actions.onViewImage({
      url: img.uri,
      name: parsed.attachments?.[i]?.name,
      caption: text,
      time: timeString,
      isMe,
      images: media.images.map((m, idx) => ({ url: m.uri, name: parsed.attachments?.[idx]?.name })),
      index: i,
    });
  };

  const quote = replyTo ? (
    <Pressable accessibilityRole="button"
      onPress={() => actions.onPressReplyQuote(replyTo.id)}
      style={[
        styles.quote,
        {
          backgroundColor: isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)',
          alignSelf: isMe ? 'flex-end' : 'flex-start',
        },
      ]}
    >
      <Text style={[styles.quoteSender, { color: colors.textSecondary }]} numberOfLines={1}>
        {replyTo.senderName}
      </Text>
      <Text style={[styles.quoteText, { color: colors.textSecondary }]} numberOfLines={2}>
        {replyTo.text}
      </Text>
    </Pressable>
  ) : null;

  const content = (
    <View style={[styles.col, isMe ? styles.colMe : styles.colOther]}>
      {!isMe && senderName && (position === 'single' || position === 'first') ? (
        <Text style={[styles.senderName, { color: colors.textSecondary }]} numberOfLines={1}>
          {senderName}
        </Text>
      ) : null}
      {quote}

      {/* Sticker: big, bubble-less */}
      {media.sticker ? (
        <View style={reactionHost === 'sticker' ? styles.reactionPad : null}>
          {media.sticker.url ? (
            <SignedImage source={{ uri: media.sticker.url }} style={styles.stickerImage} resizeMode="contain" />
          ) : (
            <Text style={styles.stickerEmoji}>{media.sticker.emoji}</Text>
          )}
          {reactionHost === 'sticker' ? reactionsEl : null}
        </View>
      ) : null}

      {/* Photos: borderless and rounded; several photos become a swipeable deck */}
      {media.images.length > 0 && (
        <View style={reactionHost === 'image' ? styles.reactionPad : null}>
          {media.images.length > 1 ? (
            <ChatImageStack
              images={media.images}
              width={MEDIA_WIDTH}
              isDarkMode={isDarkMode}
              onPress={(i) => openImage(i)}
            />
          ) : (
            <ChatImageGrid
              images={media.images}
              width={MEDIA_WIDTH}
              isDarkMode={isDarkMode}
              onPress={(i) => openImage(i)}
              onLongPress={noop}
            />
          )}
          {reactionHost === 'image' ? reactionsEl : null}
        </View>
      )}

      {/* Documents */}
      {media.docs.map((doc, i) => {
        const info = getDocumentTypeInfo(doc.name);
        const busy = doc.status === 'queued' || doc.status === 'uploading';
        const failedDoc = doc.status === 'failed';
        return (
          <Pressable accessibilityRole="button"
            key={`${doc.url}-${i}`}
            onPress={(e) =>
              !doc.status || doc.status === 'done'
                ? actions.onSelectDoc(
                    {
                      id: message.id,
                      url: doc.url,
                      name: doc.name || 'Document',
                      size: doc.size || 'Document',
                    },
                    getAnchorFromEvent(e)
                  )
                : undefined
            }
            style={[
              styles.bubble,
              styles.docBubble,
              {
                backgroundColor: bubbleColor,
                marginTop:
                  i > 0 || media.images.length > 0 ? 3 : reactionHost === 'doc' ? 14 : 0,
              },
              tailRadius,
            ]}
            onLongPress={noop}
            delayLongPress={300}
          >
            <View style={[styles.docIcon, { backgroundColor: isMe ? ink(isDarkMode).on : info.bgColor }]}>
              <FileText size={20} color={isMe ? ink(isDarkMode).strong : info.color} />
            </View>
            <View style={styles.docDetails}>
              <Text style={[styles.docName, { color: textColor }]} numberOfLines={1}>
                {doc.name || 'Document'}
              </Text>
              <Text style={[styles.docSize, { color: textColor, opacity: 0.7 }]}>
                {failedDoc ? 'Upload failed' : `${info.ext} · ${doc.size || 'Tap to view'}`}
              </Text>
            </View>
            {busy ? (
              <ArcSpinner size={18} color={textColor} />
            ) : failedDoc ? (
              <AlertCircle size={18} color="#ff6b6b" />
            ) : null}
            {hasTail && i === media.docs.length - 1 && !text && media.audios.length === 0 ? (
              <BubbleTail color={bubbleColor} side={isMe ? 'right' : 'left'} />
            ) : null}
            {reactionHost === 'doc' && i === 0 ? reactionsEl : null}
          </Pressable>
        );
      })}

      {/* Voice notes */}
      {media.audios.map((audio, i) => (
        <View
          key={`${audio.url}-${i}`}
          style={[
            styles.bubble,
            {
              backgroundColor: bubbleColor,
              minWidth: 190,
              marginTop: reactionHost === 'audio' && i === 0 ? 14 : 0,
            },
            tailRadius,
          ]}
        >
          <AudioBubbleContent
            attachment={audio}
            isMe={isMe}
            isDarkMode={isDarkMode}
            onPlay={actions.onPlayAudio}
          />
          {hasTail && i === media.audios.length - 1 && !text ? (
            <BubbleTail color={bubbleColor} side={isMe ? 'right' : 'left'} />
          ) : null}
          {reactionHost === 'audio' && i === 0 ? reactionsEl : null}
        </View>
      ))}

      {/* Text / caption */}
      {text ? (
        <Pressable accessibilityRole="button"
          onPress={() => actions.onToggleTime(message.id)}
          onLongPress={noop}
          delayLongPress={300}
          style={[
            styles.bubble,
            {
              backgroundColor: bubbleColor,
              marginTop:
                media.images.length + media.docs.length + media.audios.length > 0
                  ? 3
                  : reactionHost === 'text'
                  ? 14
                  : 0,
            },
            searchState === 'current' && styles.searchCurrent,
            searchState === 'match' && styles.searchMatch,
            tailRadius,
          ]}
        >
          <LinkifiedText
            text={text}
            style={[styles.msgText, { color: textColor }]}
            linkStyle={{
              color: isMe ? ink(isDarkMode).on : ink(isDarkMode).strong,
              textDecorationLine: 'underline',
            }}
          />
          {hasTail ? <BubbleTail color={bubbleColor} side={isMe ? 'right' : 'left'} /> : null}
          {reactionHost === 'text' ? reactionsEl : null}
        </Pressable>
      ) : null}

      {firstLink ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open link to ${firstLink.host}`}
          onPress={() => openLink(firstLink.url)}
          style={[styles.linkChip, { backgroundColor: isDarkMode ? '#1c1c1e' : '#f2f2f7' }]}
        >
          <Link2 size={14} color={ink(isDarkMode).strong} />
          <Text style={[styles.linkChipText, { color: colors.textSecondary }]} numberOfLines={1}>
            {firstLink.host}
          </Text>
        </Pressable>
      ) : null}

      {failed ? (
        <Pressable accessibilityRole="button" onPress={() => actions.onRetry(message)} style={styles.retry} hitSlop={8}>
          <AlertCircle size={13} color="#ff453a" />
          <Text style={styles.retryText}>Not Delivered. Tap to retry</Text>
        </Pressable>
      ) : metaLine ? (
        <Text style={[styles.meta, { color: colors.textMuted }, isMe ? styles.metaMe : styles.metaOther]}>
          {metaLine}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={{ marginBottom: bubbleBottomGap }}>
      {dividerLabel ? (
        <Text style={[styles.divider, { color: colors.textMuted }]}>{dividerLabel}</Text>
      ) : null}

      <GestureDetector gesture={gesture}>
        <View style={styles.swipeContainer}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.replyBadge,
              { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)' },
              arrowStyle,
            ]}
          >
            <Reply size={16} color={colors.text} />
          </Animated.View>

          <Animated.View style={[styles.row, isMe ? styles.rowMe : styles.rowOther, rowStyle]}>
            {selectionMode ? (
              <Pressable accessibilityRole="button" onPress={() => actions.onToggleSelect(message)} style={styles.selectWrap}>
                <View
                  style={[
                    styles.selectCircle,
                    { borderColor: isSelected ? ink(isDarkMode).strong : colors.textMuted },
                    isSelected && { backgroundColor: ink(isDarkMode).strong },
                  ]}
                >
                  {isSelected && <Check size={12} color={ink(isDarkMode).on} />}
                </View>
              </Pressable>
            ) : null}
            <View
              style={styles.flexShrink}
              pointerEvents={selectionMode ? 'none' : 'auto'}
            >
              {content}
            </View>
            {selectionMode ? (
              <Pressable accessibilityRole="button"
                onPress={() => actions.onToggleSelect(message)}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

function Reactions({
  entries,
  isMe,
  currentUserId,
  isDarkMode,
  bg,
  onToggle,
}: {
  entries: [string, string[]][];
  isMe: boolean;
  currentUserId?: string;
  isDarkMode: boolean;
  bg: string;
  onToggle: (emoji: string) => void;
}) {
  return (
    <View style={[styles.reactions, isMe ? styles.reactionsMe : styles.reactionsOther]}>
      {entries.map(([emoji, users]) => {
        const mine = !!currentUserId && users.includes(currentUserId);
        return (
          <Pressable accessibilityRole="button"
            key={emoji}
            onPress={() => onToggle(emoji)}
            hitSlop={6}
            style={[
              styles.reactionChip,
              {
                backgroundColor: mine ? ink(isDarkMode).strong : isDarkMode ? '#3a3a3c' : '#f2f2f7',
                borderColor: bg,
              },
            ]}
          >
            <Text style={styles.reactionEmoji}>{emoji}</Text>
            {users.length > 1 ? (
              <Text style={[styles.reactionCount, { color: mine ? ink(isDarkMode).on : isDarkMode ? '#fff' : '#3c3c43' }]}>
                {users.length}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export const ChatMessageItem = React.memo(ChatMessageItemInner);

const styles = StyleSheet.create({
  divider: {
    alignSelf: 'center',
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 10,
    marginBottom: 8,
  },
  swipeContainer: { justifyContent: 'center' },
  replyBadge: {
    position: 'absolute',
    left: 4,
    alignSelf: 'center',
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12 },
  rowMe: { justifyContent: 'flex-end', paddingLeft: 56 },
  rowOther: { justifyContent: 'flex-start', paddingRight: 56 },
  flexShrink: { flexShrink: 1 },
  col: { maxWidth: '100%' },
  colMe: { alignItems: 'flex-end' },
  colOther: { alignItems: 'flex-start' },
  selectWrap: { justifyContent: 'center', paddingRight: 10, alignSelf: 'center' },
  selectCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  senderName: { fontSize: 11.5, fontWeight: '500', marginLeft: 12, marginBottom: 2 },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
    maxWidth: '100%',
  },
  tail: { position: 'absolute', bottom: 0 },
  msgText: { fontSize: 16, lineHeight: 21 },
  quote: {
    maxWidth: MEDIA_WIDTH + 20,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 6,
    marginBottom: 3,
  },
  quoteSender: { fontSize: 11.5, fontWeight: '700' },
  quoteText: { fontSize: 12.5, marginTop: 1 },
  docBubble: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 210 },
  docIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docDetails: { flex: 1 },
  docName: { fontSize: 14, fontWeight: '600' },
  docSize: { fontSize: 11.5, marginTop: 1 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  audioPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioBody: { flex: 1 },
  audioTrack: { height: 3, borderRadius: 2, overflow: 'hidden', marginBottom: 5 },
  audioProgress: { height: '100%' },
  audioTime: { fontSize: 11, fontWeight: '600' },
  reactionPad: { marginTop: 14 },
  searchCurrent: { borderWidth: 2, borderColor: '#5b5bd6' },
  searchMatch: { borderWidth: 1.5, borderColor: 'rgba(250,204,21,0.55)' },
  linkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    maxWidth: 240,
  },
  linkChipText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  stickerEmoji: { fontSize: 88, lineHeight: 104, paddingHorizontal: 4 },
  stickerImage: { width: 150, height: 150 },
  reactions: { position: 'absolute', top: -14, flexDirection: 'row', gap: 2 },
  reactionsMe: { left: -10 },
  reactionsOther: { right: -10 },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minWidth: 26,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 2,
    justifyContent: 'center',
  },
  reactionEmoji: { fontSize: 12.5 },
  reactionCount: { fontSize: 11, fontWeight: '700' },
  meta: { fontSize: 11, marginTop: 3 },
  metaMe: { marginRight: 4, textAlign: 'right' },
  metaOther: { marginLeft: 4 },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, marginRight: 4 },
  retryText: { fontSize: 11.5, color: '#ff453a', fontWeight: '600' },
});
