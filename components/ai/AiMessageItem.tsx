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
        title: 'Lecta AI Study Note',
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
                  : '#e2e8f0',
                color: isUser ? '#ffffff' : colors.primary,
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
              isUser ? styles.userMsgText : { color: colors.text },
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
              isUser ? styles.userMsgText : { color: colors.text },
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
              isUser ? styles.userMsgText : { color: colors.text },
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
            isUser ? styles.userMsgText : { color: colors.text },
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
            <Text style={[styles.msgLine, headingStyle, { color: isUser ? '#ffffff' : colors.text }]}>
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
                { color: isUser ? 'rgba(255, 255, 255, 0.85)' : colors.primary },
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
                { color: isUser ? 'rgba(255, 255, 255, 0.85)' : colors.primary },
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
                borderLeftColor: isUser ? '#ffffff' : colors.primary,
                backgroundColor: isUser
                  ? 'rgba(255, 255, 255, 0.15)'
                  : isDarkMode
                  ? 'rgba(59, 130, 246, 0.08)'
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
                backgroundColor: isDarkMode ? '#0a0a0a' : '#f8fafc',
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
              <Text style={[styles.codeText, { color: isDarkMode ? '#f5f5f5' : '#1e293b' }]}>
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
                        backgroundColor: isDarkMode ? '#171717' : '#f1f5f9',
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
                  <FileText size={18} color="#ffffff" />
                  <Text style={styles.userDocName} numberOfLines={1}>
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
          <AlertCircle size={18} color="#ef4444" style={styles.errorIcon} />
          <Text style={[styles.errorText, { color: isDarkMode ? '#fca5a5' : '#b91c1c' }]}>
            {message.text}
          </Text>
        </View>
      ) : !message.text ? (
        <View style={styles.thinkingRow}>
          <Text style={[styles.thinkingText, { color: colors.textSecondary }]}>
            Thinking...
          </Text>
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
              <TouchableOpacity
                onPress={() => onCopy(message)}
                style={styles.actionBtn}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityLabel="Copy response"
              >
                {copiedId === message.id ? (
                  <Check size={14} color="#16a34a" />
                ) : (
                  <Copy size={14} color={colors.textMuted} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleShare}
                style={styles.actionBtn}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityLabel="Share note"
              >
                <Share2 size={14} color={colors.textMuted} />
              </TouchableOpacity>

              {onQuizMe && message.text.length > 80 && (
                <TouchableOpacity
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

const styles = StyleSheet.create({
  userRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 16,
    width: '100%',
  },
  userBubble: {
    maxWidth: '82%',
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 9,
    borderRadius: 18,
    borderBottomRightRadius: 4,
  },
  userFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  aiRow: {
    width: '100%',
    alignItems: 'flex-start',
    marginBottom: 22,
  },
  aiTextContainer: {
    width: '100%',
  },
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  thinkingText: {
    fontSize: 14,
    fontStyle: 'italic',
  },
  paragraphSpacer: {
    height: 10,
  },
  divider: {
    height: 1,
    width: '100%',
    marginVertical: 12,
  },
  headingWrapper: {
    marginTop: 10,
    marginBottom: 4,
  },
  h1: {
    fontSize: 18.5,
    fontWeight: '800',
    lineHeight: 26,
  },
  h2: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 25,
  },
  h3: {
    fontSize: 15.5,
    fontWeight: '700',
    lineHeight: 23,
  },
  msgLine: {
    fontSize: 15,
    lineHeight: 23,
    marginBottom: 2,
    letterSpacing: 0.1,
  },
  userMsgText: {
    color: '#ffffff',
  },
  plainText: {
    fontSize: 15,
    lineHeight: 23,
  },
  boldText: {
    fontWeight: '700',
  },
  italicText: {
    fontStyle: 'italic',
  },
  boldItalicText: {
    fontWeight: '700',
    fontStyle: 'italic',
  },
  inlineCode: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13.5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    fontWeight: '600',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
    paddingLeft: 4,
  },
  bulletDot: {
    fontSize: 17,
    lineHeight: 23,
    marginRight: 8,
    fontWeight: '700',
  },
  bulletText: {
    flex: 1,
  },
  numberedRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
    paddingLeft: 4,
  },
  numberPrefix: {
    fontSize: 14.5,
    lineHeight: 23,
    marginRight: 6,
    fontWeight: '700',
    minWidth: 20,
  },
  quoteCard: {
    borderLeftWidth: 3.5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    marginVertical: 6,
  },
  codeCard: {
    borderWidth: 1,
    borderRadius: 10,
    marginVertical: 8,
    overflow: 'hidden',
    width: '100%',
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  codeHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeLangText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  codeScroll: {
    padding: 12,
  },
  codeText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    lineHeight: 20,
  },
  tableCard: {
    borderWidth: 1,
    borderRadius: 10,
    marginVertical: 8,
    overflow: 'hidden',
    width: '100%',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  tableHeaderRow: {
    borderBottomWidth: 1,
  },
  tableDividerRow: {
    borderBottomWidth: 0.75,
  },
  tableCellWrapper: {
    flex: 1,
    paddingHorizontal: 4,
  },
  tableCellText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  tableHeaderCellText: {
    fontWeight: '700',
    fontSize: 13.5,
  },
  aiFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '500',
  },
  userTimeText: {
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.7)',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionBtn: {
    padding: 4,
  },
  quizPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    marginLeft: 4,
  },
  quizPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  attachmentWrapper: {
    marginBottom: 6,
  },
  userImage: {
    width: 200,
    height: 145,
    borderRadius: 12,
    marginBottom: 4,
  },
  userDocBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginBottom: 4,
  },
  userDocName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    flex: 1,
  },
  aiAttachmentWrapper: {
    marginBottom: 8,
    width: '100%',
  },
  aiImage: {
    width: '100%',
    height: 220,
    borderRadius: 12,
    marginBottom: 6,
  },
  aiDocBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 6,
  },
  aiDocName: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    width: '100%',
    marginBottom: 6,
  },
  errorIcon: {
    marginTop: 2,
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
    fontWeight: '500',
  },
});
