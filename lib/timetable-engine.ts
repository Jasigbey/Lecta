/**
 * Timetable & Academic Schedule Sync Engine
 * Handles real-time status calculation (Ongoing/Next Up/Completed),
 * conflict detection, attendance tracking, and dynamic week calculations.
 */

export interface ClassItem {
  id: string;
  title: string;
  time: string;
  startTime: string;
  endTime: string;
  location: string;
  color: string;
  type: string;
  startMinutes?: number;
  endMinutes?: number;
  status?: 'ongoing' | 'next_up' | 'upcoming' | 'completed';
  statusLabel?: string;
  conflictWith?: string | null;
  isAttended?: boolean;
}

export interface DayGroup {
  day: string;
  date: string;
  monthName: string;
  isToday: boolean;
  classes: ClassItem[];
  attendedCount?: number;
  totalClasses?: number;
}

/**
 * Parses time strings like "08:00 AM", "8:30 AM", "14:00", "2:00 PM" into total minutes from midnight.
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return -1;
  const cleaned = timeStr.trim().toUpperCase();
  const isPM = cleaned.includes('PM');
  const isAM = cleaned.includes('AM');
  const raw = cleaned.replace(/AM|PM/g, '').trim();
  const parts = raw.split(':');
  if (parts.length < 2) return -1;

  let hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  if (isNaN(hours) || isNaN(minutes)) return -1;

  if (isPM && hours < 12) hours += 12;
  if (isAM && hours === 12) hours = 0;

  return hours * 60 + minutes;
}

/**
 * Calculates current dynamic week information relative to the user's local Monday.
 */
export function getDynamicWeekInfo() {
  const now = new Date();
  const currentDayNum = now.getDay(); // 0 is Sun, 1 is Mon... 6 is Sat
  const distanceToMon = currentDayNum === 0 ? -6 : 1 - currentDayNum;

  const monday = new Date(now);
  monday.setDate(now.getDate() + distanceToMon);

  const days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const dayDateMap: Record<string, { date: string; isToday: boolean; monthName: string }> = {};

  days.forEach((dayCode, index) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + index);
    const dateStr = d.getDate().toString().padStart(2, '0');
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const monthName = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();

    dayDateMap[dayCode] = {
      date: dateStr,
      isToday,
      monthName,
    };
  });

  const monthYearLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
  const todayDateStr = now.getDate().toString().padStart(2, '0');

  return { dayDateMap, monthYearLabel, todayDateStr };
}

/**
 * Detects overlapping classes on the same day.
 * Returns a map of class ID -> name of conflicting class.
 */
export function detectConflicts(classes: ClassItem[]): Record<string, string> {
  const conflicts: Record<string, string> = {};

  for (let i = 0; i < classes.length; i++) {
    const a = classes[i];
    const aStart = a.startMinutes ?? parseTimeToMinutes(a.startTime);
    const aEnd = a.endMinutes ?? parseTimeToMinutes(a.endTime);

    if (aStart === -1 || aEnd === -1) continue;

    for (let j = i + 1; j < classes.length; j++) {
      const b = classes[j];
      const bStart = b.startMinutes ?? parseTimeToMinutes(b.startTime);
      const bEnd = b.endMinutes ?? parseTimeToMinutes(b.endTime);

      if (bStart === -1 || bEnd === -1) continue;

      // Overlap condition: startA < endB && startB < endA
      if (aStart < bEnd && bStart < aEnd) {
        conflicts[a.id] = b.title;
        conflicts[b.id] = a.title;
      }
    }
  }

  return conflicts;
}

/**
 * Enriches class items with real-time status badges (Ongoing Now, Next Up, Completed)
 * based on current time.
 */
export function enrichClassesWithStatus(
  classes: ClassItem[],
  isToday: boolean,
  attendedMap: Record<string, boolean> = {}
): ClassItem[] {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. Detect conflicts
  const conflictMap = detectConflicts(classes);

  // 2. Sort chronologically by start time
  const sorted = [...classes].sort((a, b) => {
    const aStart = a.startMinutes ?? parseTimeToMinutes(a.startTime);
    const bStart = b.startMinutes ?? parseTimeToMinutes(b.startTime);
    return aStart - bStart;
  });

  let nextUpAssigned = false;

  return sorted.map((cls) => {
    const startM = cls.startMinutes ?? parseTimeToMinutes(cls.startTime);
    const endM = cls.endMinutes ?? parseTimeToMinutes(cls.endTime);
    const isAttended = !!attendedMap[cls.id];
    const conflictWith = conflictMap[cls.id] || null;

    if (!isToday || startM === -1 || endM === -1) {
      return {
        ...cls,
        startMinutes: startM,
        endMinutes: endM,
        status: isAttended ? 'completed' : 'upcoming',
        conflictWith,
        isAttended,
      };
    }

    let status: 'ongoing' | 'next_up' | 'upcoming' | 'completed' = 'upcoming';
    let statusLabel: string | undefined;

    if (nowMinutes >= startM && nowMinutes < endM) {
      status = 'ongoing';
      const remainingM = endM - nowMinutes;
      statusLabel = remainingM > 0 ? `Ongoing • ${remainingM}m left` : 'Ongoing Now';
    } else if (nowMinutes >= endM) {
      status = 'completed';
      statusLabel = isAttended ? 'Attended ✓' : 'Finished';
    } else if (nowMinutes < startM) {
      if (!nextUpAssigned) {
        status = 'next_up';
        const untilM = startM - nowMinutes;
        statusLabel = untilM <= 60 ? `Next Up in ${untilM}m` : `Next Up at ${cls.startTime}`;
        nextUpAssigned = true;
      } else {
        status = 'upcoming';
        statusLabel = `Starts at ${cls.startTime}`;
      }
    }

    return {
      ...cls,
      startMinutes: startM,
      endMinutes: endM,
      status,
      statusLabel,
      conflictWith,
      isAttended,
    };
  });
}
