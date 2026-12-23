import { StyleSheet, Platform } from 'react-native';

export const styles = StyleSheet.create({
  pageContainer: {
    flex: 1,
  },
  topHeaderCut: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
  },
  monthHeader: {
    width: 98,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  monthText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  topHeaderRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 18,
    paddingLeft: 8,
  },
  splitLayout: {
    flex: 1,
    flexDirection: 'row',
  },

  /* Left Floating Lecture Days Pill */
  sidebarPill: {
    width: 74,
    marginLeft: 12,
    marginTop: 8,
    borderRadius: 37,
    alignItems: 'center',
    paddingVertical: 8,
  },
  sidebarScroll: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  dayPill: {
    width: 58,
    height: 72,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPillActive: {
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  dayName: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 3,
  },
  dateNumber: {
    fontSize: 19,
    fontWeight: '600',
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
  },
  todayIndicatorDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  classIndicatorDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },

  /* Right Main Content Area */
  mainContent: {
    flex: 1,
  },
  eventsScrollView: {
    flex: 1,
  },
  eventsContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  daySection: {
    marginBottom: 24,
  },
  daySectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  daySectionTitle: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  progressSubtitle: {
    fontSize: 13,
    fontWeight: '400',
    marginTop: 3,
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 18,
    marginTop: 6,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  todayBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  todayBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },

  /* Class Event Items */
  classList: {
    gap: 14,
  },
  classCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    padding: 16,
  },
  colorBar: {
    width: 4,
    height: 44,
    borderRadius: 2,
    marginRight: 14,
    opacity: 0.75,
  },
  classDetails: {
    flex: 1,
    marginRight: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 6,
  },
  classTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.1,
    flex: 1,
  },
  titleAttended: {
    textDecorationLine: 'line-through',
    opacity: 0.7,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  classTime: {
    fontSize: 13,
    fontWeight: '400',
  },
  classLocation: {
    fontSize: 13,
    fontWeight: '400',
  },

  /* Status Chips */
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  statusChipOngoing: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
    borderWidth: 1,
  },
  statusTextOngoing: {
    fontSize: 11,
    fontWeight: '600',
  },
  statusChipNextUp: {
    backgroundColor: '#ffedd5',
    borderColor: '#fed7aa',
    borderWidth: 1,
  },
  statusTextNextUp: {
    fontSize: 11,
    fontWeight: '600',
  },
  statusChipAttended: {
    backgroundColor: '#f0fdf4',
    borderColor: '#bbf7d0',
    borderWidth: 1,
  },
  statusTextAttended: {
    fontSize: 11,
    fontWeight: '600',
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#3f9f86',
  },

  /* Conflict Alert */
  conflictBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    marginTop: 8,
    gap: 5,
    alignSelf: 'flex-start',
  },
  conflictText: {
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
  },

  /* Attendance Checkbox */
  attendanceBtn: {
    padding: 7,
    borderRadius: 999,
  },
  attendanceBtnChecked: {
    borderRadius: 999,
  },

  /* Floating Add Class Button */
  fabBtn: {
    position: 'absolute',
    bottom: 140,
    right: 22,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },

  /* Empty Day State */
  emptyDay: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 22,
  },
  emptyDayCard: {
    borderRadius: 30,
    paddingVertical: 32,
    marginTop: 4,
  },
  pillBtn: {
    marginTop: 20,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pillBtnText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  emptyDayIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyDayText: {
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyDaySub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },

  /* Modal Bottom Sheet */
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(20, 20, 40, 0.28)',
  },
  modalSheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 22,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    paddingTop: 12,
  },
  modalHandle: {
    width: 40,
    height: 5,
    borderRadius: 2.5,
    alignSelf: 'center',
    marginBottom: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  modalTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.3,
    flex: 1,
  },
  modalCloseBtn: {
    padding: 4,
    marginLeft: 8,
  },
  modalPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 14,
  },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  typePillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  modalDetailsBox: {
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
  },
  modalDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalDetailText: {
    fontSize: 14.5,
    fontWeight: '500',
    flex: 1,
  },
  modalDetailDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  modalConflictCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    padding: 12,
    marginBottom: 14,
    gap: 8,
  },
  modalConflictText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  modalActionCol: {
    gap: 10,
  },
  primaryModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 999,
  },
  primaryModalBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderRadius: 999,
  },
  secondaryModalBtnText: {
    fontSize: 14.5,
    fontWeight: '500',
  },
});
