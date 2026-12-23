import React, { useState, useEffect } from 'react';
import { PopModal, PopCard } from '../common/PopModal';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PopoverAnchor } from '../common/GlassActionModal';
import {
  Reply,
  Copy,
  Edit2,
  Pin,
  Forward,
  Trash2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react-native';
import { Message } from '../../types/chat';
import { parseMessageContent, formatLastMessagePreview } from '../../lib/chat-attachments';

import { PressableScale } from '../common/PressableScale';
const PRIMARY_EMOJIS = ['❤️', '👍', '👎', '🔥', '🥰', '👏', '😄'];
const EXTRA_EMOJIS = ['😂', '😮', '😢', '🎉', '🙏', '💯', '🤔'];

interface MessageContextModalProps {
  visible: boolean;
  message: Message | null;
  isMe: boolean;
  currentUserId?: string;
  isPinned: boolean;
  localReactions?: Record<string, string[]>;
  anchor?: PopoverAnchor | null;
  onClose: () => void;
  onReact: (msg: Message, emoji: string) => void;
  onReply: (msg: Message) => void;
  onCopy: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onPin: (msg: Message) => void;
  onForward: (msg: Message) => void;
  onDelete: (msg: Message) => void;
  onSelect: (msg: Message) => void;
  colors: any;
  isDarkMode: boolean;
}

export function MessageContextModal({
  visible,
  message,
  isMe,
  currentUserId,
  isPinned,
  localReactions,
  anchor,
  onClose,
  onReact,
  onReply,
  onCopy,
  onEdit,
  onPin,
  onForward,
  onDelete,
  onSelect,
  colors,
  isDarkMode,
}: MessageContextModalProps) {
  const [expandedEmojis, setExpandedEmojis] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [contentHeight, setContentHeight] = useState(380);

  useEffect(() => {
    if (!visible) setExpandedEmojis(false);
  }, [visible]);

  if (!message) return null;

  const minTop = insets.top + 12;
  const maxBottom = windowHeight - insets.bottom - 12;
  const clampedTop = anchor
    ? Math.max(
        minTop,
        Math.min(anchor.y - 95, maxBottom - contentHeight)
      )
    : undefined;

  const parsed = parseMessageContent(message.content);
  const previewText = parsed.text || formatLastMessagePreview(message.content);
  const canEdit = isMe && !parsed.attachment && !!parsed.text;
  const reactions = localReactions || parsed.reactions || {};

  const menuBg = isDarkMode
    ? 'rgba(30, 32, 38, 0.88)'
    : 'rgba(255, 255, 255, 0.92)';
  const menuBorder = isDarkMode
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 23, 42, 0.08)';
  const dividerColor = isDarkMode
    ? 'rgba(255, 255, 255, 0.1)'
    : 'rgba(15, 23, 42, 0.08)';

  const msgTime = message.created_at
    ? new Date(message.created_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const emojiList = expandedEmojis
    ? [...PRIMARY_EMOJIS, ...EXTRA_EMOJIS]
    : PRIMARY_EMOJIS;

  return (
    <PopModal
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <BlurView
          intensity={isDarkMode ? 55 : 40}
          tint={isDarkMode ? 'dark' : 'light'}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={StyleSheet.absoluteFill}
        />
        <TouchableOpacity accessibilityRole="button"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isDarkMode ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.22)' },
          ]}
          activeOpacity={1}
          onPress={onClose}
        />

        <PopCard
          pointerEvents="box-none"
          onLayout={(ev) => {
            const h = ev.nativeEvent.layout.height;
            if (h > 0 && Math.abs(h - contentHeight) > 2) {
              setContentHeight(h);
            }
          }}
          style={[
            styles.contentWrap,
            { alignItems: isMe ? 'flex-end' : 'flex-start' },
            clampedTop !== undefined && {
              position: 'absolute',
              left: 18,
              right: 18,
              top: clampedTop,
            },
          ]}
        >
          {/* Floating Emoji Reaction Bar */}
          <View
            style={[
              styles.reactionBar,
              { backgroundColor: menuBg, borderColor: menuBorder },
            ]}
          >
            <BlurView
              intensity={isDarkMode ? 75 : 85}
              tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={StyleSheet.absoluteFill}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.emojiScrollContent}
            >
              {emojiList.map((emoji) => {
                const reactedByMe =
                  !!currentUserId && (reactions[emoji] || []).includes(currentUserId);
                return (
                  <TouchableOpacity accessibilityRole="button"
                    key={emoji}
                    onPress={() => {
                      onReact(message, emoji);
                      onClose();
                    }}
                    activeOpacity={0.7}
                    style={[
                      styles.emojiBtn,
                      reactedByMe && {
                        backgroundColor: isDarkMode
                          ? 'rgba(115, 115, 115, 0.35)'
                          : 'rgba(115, 115, 115, 0.14)',
                      },
                    ]}
                  >
                    <Text style={styles.emojiText}>{emoji}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button"
              onPress={() => setExpandedEmojis((prev) => !prev)}
              style={[
                styles.expandBtn,
                {
                  backgroundColor: isDarkMode
                    ? 'rgba(255,255,255,0.1)'
                    : 'rgba(15,23,42,0.06)',
                },
              ]}
              activeOpacity={0.75}
            >
              {expandedEmojis ? (
                <ChevronUp size={16} color={colors.textSecondary} />
              ) : (
                <ChevronDown size={16} color={colors.textSecondary} />
              )}
            </TouchableOpacity>
          </View>

          {/* Focused Message Preview Bubble */}
          <View
            style={[
              styles.previewBubble,
              isMe
                ? { backgroundColor: '#171717' }
                : { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1 },
            ]}
          >
            <Text
              style={[
                styles.previewText,
                { color: isMe ? '#ffffff' : colors.text },
              ]}
              numberOfLines={4}
            >
              {previewText}
            </Text>
            <Text
              style={[
                styles.previewTime,
                { color: isMe ? 'rgba(255,255,255,0.75)' : colors.textMuted },
              ]}
            >
              {msgTime}
            </Text>
          </View>

          {/* Liquid Glass Action Menu */}
          <View
            style={[
              styles.menuCard,
              { backgroundColor: menuBg, borderColor: menuBorder },
            ]}
          >
            <BlurView
              intensity={isDarkMode ? 75 : 85}
              tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={StyleSheet.absoluteFill}
            />

            <PressableScale accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                onReply(message);
              }}
              activeOpacity={0.7}
            >
              <Reply size={19} color={colors.text} />
              <Text style={[styles.menuLabel, { color: colors.text }]}>Reply</Text>
            </PressableScale>

            {!!previewText && (
              <PressableScale accessibilityRole="button"
                style={styles.menuItem}
                onPress={() => {
                  onClose();
                  onCopy(message);
                }}
                activeOpacity={0.7}
              >
                <Copy size={19} color={colors.text} />
                <Text style={[styles.menuLabel, { color: colors.text }]}>Copy</Text>
              </PressableScale>
            )}

            {canEdit && (
              <PressableScale accessibilityRole="button"
                style={styles.menuItem}
                onPress={() => {
                  onClose();
                  onEdit(message);
                }}
                activeOpacity={0.7}
              >
                <Edit2 size={19} color={colors.text} />
                <Text style={[styles.menuLabel, { color: colors.text }]}>Edit</Text>
              </PressableScale>
            )}

            <PressableScale accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                onPin(message);
              }}
              activeOpacity={0.7}
            >
              <Pin size={19} color={colors.text} />
              <Text style={[styles.menuLabel, { color: colors.text }]}>
                {isPinned ? 'Unpin' : 'Pin'}
              </Text>
            </PressableScale>

            <PressableScale accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                onForward(message);
              }}
              activeOpacity={0.7}
            >
              <Forward size={19} color={colors.text} />
              <Text style={[styles.menuLabel, { color: colors.text }]}>Forward</Text>
            </PressableScale>

            {isMe && (
              <PressableScale accessibilityRole="button"
                style={styles.menuItem}
                onPress={() => {
                  onClose();
                  onDelete(message);
                }}
                activeOpacity={0.7}
              >
                <Trash2 size={19} color="#e0605a" />
                <Text style={[styles.menuLabel, { color: '#e0605a' }]}>Delete</Text>
              </PressableScale>
            )}

            <View style={[styles.menuDivider, { backgroundColor: dividerColor }]} />

            <PressableScale accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                onSelect(message);
              }}
              activeOpacity={0.7}
            >
              <CheckCircle2 size={19} color={colors.text} />
              <Text style={[styles.menuLabel, { color: colors.text }]}>Select</Text>
            </PressableScale>
          </View>
        </PopCard>
      </View>
    </PopModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  contentWrap: {
    width: '100%',
    gap: 10,
  },
  reactionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    borderRadius: 26,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    overflow: 'hidden',
    gap: 4,
  },
  emojiScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  emojiBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: {
    fontSize: 23,
  },
  expandBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  previewBubble: {
    maxWidth: '84%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  previewText: {
    fontSize: 15,
    lineHeight: 20,
    flexShrink: 1,
  },
  previewTime: {
    fontSize: 10.5,
  },
  menuCard: {
    width: 236,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    paddingVertical: 6,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 14,
  },
  menuLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
});
