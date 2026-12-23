import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  Share,
  ScrollView,
  Platform,
} from 'react-native';
import { Copy, Check, AlertCircle, FileText, Share2, HelpCircle, Terminal } from 'lucide-react-native';
import { ChatMessage } from '../../types/ai';
import { sanitizeAiText } from '../../lib/gemini';
import { BubbleDotsLoader } from '../common/BubbleDotsLoader';
import { styles } from '../../styles/AiMessageItem.styles';

interface AiMessageItemProps {
  message: ChatMessage;
  colors: any;
  isDarkMode: boolean;
  copiedId: string | null;
  onCopy: (msg: ChatMessage) => void;
  onQuizMe?: (contextText: string) => void;
}

interface InlineToken {
  type: 'text' | 'bold' | 'italic' | 'bold_italic' | 'code';
  text: string;
}

interface Block {
  type:
    | 'heading'
    | 'bullet'
    | 'numbered'
    | 'blockquote'
    | 'divider'
    | 'code_block'
    | 'table'
    | 'paragraph'
    | 'spacer';
  level?: number;
  text?: string;
  number?: string;
  language?: string;
  code?: string;
  rows?: string[][];
}

function parseInlineSegments(text: string): InlineToken[] {
  if (!text) return [];
  const tokens: InlineToken[] = [];
  const regex = /(`[^`\n]+`|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('***') && raw.endsWith('***')) {
      tokens.push({ type: 'bold_italic', text: raw.slice(3, -3) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', text: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'italic', text: raw.slice(1, -1) });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    tokens.push({ type: 'text', text: text.slice(lastIndex) });
  }
  return tokens;
}

function parseMessageBlocks(rawText: string): Block[] {
  const lines = rawText.split('\n');
  const rawBlocks: any[] = [];
  let inCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // 1. Code Block Fence
    if (trimmed.startsWith('```')) {
      if (inCodeBlock) {
        rawBlocks.push({
          type: 'code_block',
          language: codeBlockLang,
          code: codeBlockLines.join('\n'),
        });
        inCodeBlock = false;
        codeBlockLang = '';
        codeBlockLines = [];
      } else {
        inCodeBlock = true;
        codeBlockLang = trimmed.slice(3).trim();
        codeBlockLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      continue;
    }

    // 2. Empty line / Paragraph Spacer
    if (!trimmed) {
      if (rawBlocks.length > 0 && rawBlocks[rawBlocks.length - 1].type !== 'spacer') {
        rawBlocks.push({ type: 'spacer' });
      }
      continue;
    }

    // 3. Horizontal Rule
    if (/^(\-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      rawBlocks.push({ type: 'divider' });
      continue;
    }

    // 4. Blockquote
    if (trimmed.startsWith('> ') || trimmed === '>') {
      const quoteText = trimmed.replace(/^>\s*/, '');
      rawBlocks.push({ type: 'blockquote', text: quoteText });
      continue;
    }

    // 5. Headings
    if (trimmed.startsWith('#')) {
      const match = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (match) {
        rawBlocks.push({
          type: 'heading',
          level: match[1].length,
          text: match[2],
        });
        continue;
      }
    }

    // 6. Table Divider Line (|---|---|) -> skip
    if (/^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed)) {
      continue;
    }

    // 7. Table Row (| Col 1 | Col 2 |)
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c.length > 0);
      if (cells.length > 0) {
        rawBlocks.push({
          type: 'table_row',
          cells,
        });
        continue;
      }
    }

    // 8. Bullet List Items
    if (/^[*•\-]\s+/.test(trimmed)) {
      const bulletText = trimmed.replace(/^[*•\-]\s+/, '');
      rawBlocks.push({
        type: 'bullet',
        text: bulletText,
      });
      continue;
    }

    // 9. Numbered List Items
    const numMatch = trimmed.match(/^([0-9]{1,3}\.)\s+(.+)$/);
    if (numMatch) {
      rawBlocks.push({
        type: 'numbered',
        number: numMatch[1],
        text: numMatch[2],
      });
      continue;
    }

    // 10. Standard Paragraph Line
    rawBlocks.push({
      type: 'paragraph',
      text: line,
    });
  }

  if (inCodeBlock && codeBlockLines.length > 0) {
    rawBlocks.push({
      type: 'code_block',
      language: codeBlockLang,
      code: codeBlockLines.join('\n'),
    });
  }

  // Group consecutive table_row into a single 'table' block
  const blocks: Block[] = [];
  let currentTableRows: string[][] | null = null;

  for (const b of rawBlocks) {
    if (b.type === 'table_row') {
      if (!currentTableRows) {
        currentTableRows = [];
      }
      currentTableRows.push(b.cells);
    } else {
      if (currentTableRows) {
        blocks.push({ type: 'table', rows: currentTableRows });
        currentTableRows = null;
      }
      blocks.push(b);
    }
  }
  if (currentTableRows) {
    blocks.push({ type: 'table', rows: currentTableRows });
  }

  return blocks;
}

export function AiMessageItem({
  message,
  colors,
  isDarkMode,
  copiedId,
  onCopy,
  onQuizMe,
}: AiMessageItemProps) {
  const isMe = message.sender === 'user';

  const handleShare = async () => {
    try {
      await Share.share({
        message: message.text,
        title: 'Echo AI Study Note',
      });
    } catch (_) {}
  };

  const cleanText = isMe ? message.text : sanitizeAiText(message.text);
  const blocks = parseMessageBlocks(cleanText);

  const renderInline = (text: string, isUser: boolean, extraStyle?: any) => {
    const tokens = parseInlineSegments(text);
    return tokens.map((token, idx) => {
      if (token.type === 'code') {
        return (
          <Text
            key={idx}
            style={[
              styles.inlineCode,
              {
                backgroundColor: isUser
                  ? 'rgba(255, 255, 255, 0.25)'
                  : isDarkMode
                  ? '#262626'
                  : '#ececef',
                color: isUser ? colors.onPrimary : colors.primary,
              },
            ]}
          >
            {' ' + token.text + ' '}
          </Text>
        );
      }
      if (token.type === 'bold_italic') {
        return (
          <Text
            key={idx}
            style={[
              styles.boldItalicText,
              extraStyle,
              isUser ? [styles.userMsgText, { color: colors.onPrimary }] : { color: colors.text },
            ]}
          >
            {token.text}
          </Text>
        );
      }
      if (token.type === 'bold') {
        return (
          <Text
            key={idx}
            style={[
              styles.boldText,
              extraStyle,
              isUser ? [styles.userMsgText, { color: colors.onPrimary }] : { color: colors.text },
            ]}
          >
            {token.text}
          </Text>
        );
      }
      if (token.type === 'italic') {
        return (
          <Text
            key={idx}
            style={[
              styles.italicText,
              extraStyle,
              isUser ? [styles.userMsgText, { color: colors.onPrimary }] : { color: colors.text },
            ]}
          >
            {token.text}
          </Text>
        );
      }
      return (
        <Text
          key={idx}
          style={[
            styles.plainText,
            extraStyle,
            isUser ? [styles.userMsgText, { color: colors.onPrimary }] : { color: colors.text },
          ]}
        >
          {token.text}
        </Text>
      );
    });
  };

  const renderBlock = (block: Block, index: number, isUser: boolean) => {
    switch (block.type) {
      case 'spacer':
        return <View key={index} style={styles.paragraphSpacer} />;

      case 'divider':
        return (
          <View
            key={index}
            style={[
              styles.divider,
              { backgroundColor: isUser ? 'rgba(255, 255, 255, 0.2)' : colors.cardBorder },
            ]}
          />
        );

      case 'heading': {
        const headingStyle =
          block.level === 1 ? styles.h1 : block.level === 2 ? styles.h2 : styles.h3;
        return (
          <View key={index} style={styles.headingWrapper}>
            <Text style={[styles.msgLine, headingStyle, { color: isUser ? colors.onPrimary : colors.text }]}>
              {renderInline(block.text || '', isUser, headingStyle)}
            </Text>
          </View>
        );
      }

      case 'bullet':
        return (
          <View key={index} style={styles.bulletRow}>
            <Text
              style={[
                styles.bulletDot,
                { color: isUser ? colors.onPrimary : colors.primary },
              ]}
            >
              •
            </Text>
            <Text style={[styles.msgLine, styles.bulletText]}>
              {renderInline(block.text || '', isUser)}
            </Text>
          </View>
        );

      case 'numbered':
        return (
          <View key={index} style={styles.numberedRow}>
            <Text
              style={[
                styles.numberPrefix,
                { color: isUser ? colors.onPrimary : colors.primary },
              ]}
            >
              {block.number}
            </Text>
            <Text style={[styles.msgLine, styles.bulletText]}>
              {renderInline(block.text || '', isUser)}
            </Text>
          </View>
        );

      case 'blockquote':
        return (
          <View
            key={index}
            style={[
              styles.quoteCard,
              {
                borderLeftColor: isUser ? colors.onPrimary : colors.primary,
                backgroundColor: isUser
                  ? 'rgba(255, 255, 255, 0.15)'
                  : isDarkMode
                  ? 'rgba(115, 115, 115, 0.08)'
                  : '#f0f7ff',
              },
            ]}
          >
            <Text style={styles.msgLine}>{renderInline(block.text || '', isUser)}</Text>
          </View>
        );

      case 'code_block':
        return (
          <View
            key={index}
            style={[
              styles.codeCard,
              {
                backgroundColor: isDarkMode ? '#0a0a0a' : '#f6f6f8',
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <View style={[styles.codeHeader, { borderBottomColor: colors.cardBorder }]}>
              <View style={styles.codeHeaderTitleRow}>
                <Terminal size={12} color={colors.textSecondary} />
                <Text style={[styles.codeLangText, { color: colors.textSecondary }]}>
                  {block.language || 'Code'}
                </Text>
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.codeScroll}>
              <Text style={[styles.codeText, { color: isDarkMode ? '#f5f5f5' : '#26262d' }]}>
                {block.code}
              </Text>
            </ScrollView>
          </View>
        );

      case 'table':
        return (
          <View
            key={index}
            style={[
              styles.tableCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            {(block.rows || []).map((row, rIdx) => {
              const isHeader = rIdx === 0;
              return (
                <View
                  key={rIdx}
                  style={[
                    styles.tableRow,
                    isHeader && [
                      styles.tableHeaderRow,
                      {
                        backgroundColor: isDarkMode ? '#171717' : '#f4f4f7',
                        borderBottomColor: colors.cardBorder,
                      },
                    ],
                    !isHeader &&
                      rIdx < (block.rows?.length || 0) - 1 && [
                        styles.tableDividerRow,
                        { borderBottomColor: colors.cardBorder },
                      ],
                  ]}
                >
                  {row.map((cell, cIdx) => (
                    <View key={cIdx} style={styles.tableCellWrapper}>
                      <Text
                        style={[
                          styles.tableCellText,
                          isHeader && styles.tableHeaderCellText,
                          { color: colors.text },
                        ]}
                      >
                        {renderInline(cell, false)}
                      </Text>
                    </View>
                  ))}
                </View>
              );
            })}
          </View>
        );

      case 'paragraph':
      default:
        return (
          <Text key={index} style={styles.msgLine}>
            {renderInline(block.text || '', isUser)}
          </Text>
        );
    }
  };

  if (isMe) {
    return (
      <View style={styles.userRow}>
        <View style={[styles.userBubble, { backgroundColor: colors.primary }]}>
          {message.attachment && (
            <View style={styles.attachmentWrapper}>
              {message.attachment.type === 'image' ? (
                <Image
                  source={{ uri: message.attachment.uri }}
                  style={styles.userImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.userDocBadge}>
                  <FileText size={18} color={colors.onPrimary} />
                  <Text style={[styles.userDocName, { color: colors.onPrimary }]} numberOfLines={1}>
                    {message.attachment.name}
                  </Text>
                </View>
              )}
            </View>
          )}

          {blocks.map((block, idx) => renderBlock(block, idx, true))}

          <View style={styles.userFooter}>
            <Text style={styles.userTimeText}>{message.timestamp}</Text>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.aiRow}>
      {message.attachment && (
        <View style={styles.aiAttachmentWrapper}>
          {message.attachment.type === 'image' ? (
            <Image
              source={{ uri: message.attachment.uri }}
              style={styles.aiImage}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.aiDocBadge,
                { backgroundColor: colors.card, borderColor: colors.cardBorder },
              ]}
            >
              <FileText size={18} color={colors.primary} />
              <Text style={[styles.aiDocName, { color: colors.text }]} numberOfLines={1}>
                {message.attachment.name}
              </Text>
            </View>
          )}
        </View>
      )}

      {message.isError ? (
        <View
          style={[
            styles.errorBox,
            {
              backgroundColor: isDarkMode ? '#450a0a' : '#fef2f2',
              borderColor: '#f87171',
            },
          ]}
        >
          <AlertCircle size={18} color="#e0605a" style={styles.errorIcon} />
          <Text style={[styles.errorText, { color: isDarkMode ? '#fca5a5' : '#b91c1c' }]}>
            {message.text}
          </Text>
        </View>
      ) : !message.text ? (
        <View style={styles.thinkingRow}>
          <BubbleDotsLoader
            dotColor={colors.primary}
            bubbleBackgroundColor={isDarkMode ? colors.card : '#f4f4f7'}
            borderColor={colors.cardBorder}
          />
        </View>
      ) : (
        <View style={styles.aiTextContainer}>
          {blocks.map((block, idx) => renderBlock(block, idx, false))}
        </View>
      )}

      {message.text.length > 0 && (
        <View style={styles.aiFooter}>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            {message.timestamp}
          </Text>
          {!message.isError && (
            <View style={styles.actionsRow}>
              <TouchableOpacity accessibilityRole="button"
                onPress={() => onCopy(message)}
                style={styles.actionBtn}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityLabel="Copy response"
              >
                {copiedId === message.id ? (
                  <Check size={14} color="#3f9f86" />
                ) : (
                  <Copy size={14} color={colors.textMuted} />
                )}
              </TouchableOpacity>

              <TouchableOpacity accessibilityRole="button"
                onPress={handleShare}
                style={styles.actionBtn}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityLabel="Share note"
              >
                <Share2 size={14} color={colors.textMuted} />
              </TouchableOpacity>

              {onQuizMe && message.text.length > 80 && (
                <TouchableOpacity accessibilityRole="button"
                  onPress={() => onQuizMe(message.text)}
                  style={[
                    styles.quizPill,
                    { backgroundColor: colors.card, borderColor: colors.cardBorder },
                  ]}
                  activeOpacity={0.75}
                >
                  <HelpCircle size={12} color={colors.primary} />
                  <Text style={[styles.quizPillText, { color: colors.primary }]}>
                    Quiz Me
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}
