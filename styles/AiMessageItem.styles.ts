import { StyleSheet, Platform } from 'react-native';

export const styles = StyleSheet.create({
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
    fontWeight: '600',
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
    borderRadius: 24,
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
    borderRadius: 24,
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
    borderRadius: 24,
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
