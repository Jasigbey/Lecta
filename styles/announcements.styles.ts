import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f6f6f8' },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f7',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    backgroundColor: '#f4f4f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#111114' },
  unreadBadge: {
    backgroundColor: '#171717',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  unreadBadgeText: { fontSize: 15, fontWeight: '700', color: '#ffffff' },

  /* Filter pills */
  filterContainer: {
    height: 60,
    flexGrow: 0,
    flexShrink: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f7',
  },
  filterRow: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 15,
    paddingVertical:15,
    borderRadius: 20,
    backgroundColor: '#f4f4f7',
    borderWidth: 1,
    borderColor: '#ececef',
  },
  filterPillActive: {
    backgroundColor: '#171717',
    borderColor: '#171717',
  },
  filterPillText: { fontSize: 11, fontWeight: '600', color: '#5f5f6b' },
  filterPillTextActive: { color: '#ffffff' },

  /* Scroll */
  scrollView: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 4 },

  /* Section labels */
  sectionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 10,
    marginTop: 6,
  },
  sectionLabelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#171717',
    letterSpacing: 0.2,
  },

  /* Card */
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    marginBottom: 12,
    shadowColor: '#111114',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 8,
  },
  cardIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#f6f6f8',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ececef',
  },
  cardMeta: { flex: 1 },
  cardCategory: { fontSize: 13, fontWeight: '600', color: '#171717', letterSpacing: 0.2 },
  cardFrom: { fontSize: 13, fontWeight: '700', color: '#26262d', marginTop: 1 },
  cardRight: { alignItems: 'flex-end' },
  cardTime: { fontSize: 13, fontWeight: '700', color: '#5f5f6b' },
  cardDate: { fontSize: 12, color: '#a1a1aa', marginTop: 1 },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 4,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111114',
    marginBottom: 6,
    lineHeight: 20,
  },
  cardBody: {
    fontSize: 16,
    color: '#5f5f6b',
    lineHeight: 20,
    marginBottom: 10,
  },
  attachmentImageWrap: {
    marginTop: 2,
    marginBottom: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  attachmentImage: {
    width: '100%',
    height: 210,
  },
  attachmentContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  attachmentIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentInfo: {
    flex: 1,
  },
  attachmentTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  attachmentSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pinnedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#171717',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pinnedTagText: { fontSize: 10, fontWeight: '700', color: 'white' },
  expandHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  expandHintText: { fontSize: 11, fontWeight: '600', color: '#5f5f6b' },
  tapToRead: { fontSize: 11, fontWeight: '600' },

  /* Empty state */
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: { fontSize: 44, marginBottom: 12 },
  emptyText: { fontSize: 15, fontWeight: '600', color: '#a1a1aa' },
  emptySub: {
    fontSize: 14,
    color: '#5f5f6b',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 40,
    lineHeight: 20,
  },

  /* FAB */
  fab: {
    position: 'absolute',
    bottom: 50,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#171717',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#171717',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
});
