import { safeStorage } from './storage';
import {
  scheduleLocalNotification,
  cancelScheduledNotification,
  areNotificationsEnabled,
  getScheduledNotifications,
} from './notifications';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';

export interface CalendarEvent {
  id: string;
  course_id?: string;
  title: string;
  event_type: string;
  priority: 'high' | 'medium' | 'low';
  due_date: string;
  created_by?: string;
  courses?: { code: string; title: string; accent_color: string };
}

export type DeadlineStatus = 'overdue' | 'due_today' | 'due_tomorrow' | 'upcoming' | 'completed';

export interface EnrichedDeadline extends CalendarEvent {
  completed: boolean;
  status: DeadlineStatus;
  countdownText: string;
  hoursLeft: number;
  formattedDate: string;
  formattedTime: string;
  badgeColor: string;
  badgeBg: string;
  isUrgent: boolean;
}

const STORAGE_REMINDER_KEY = '@lecta_scheduled_deadlines_map';

/**
 * Computes exact countdown, status, and theme colors for an academic deadline.
 */
export function enrichDeadline(event: CalendarEvent, isCompleted: boolean): EnrichedDeadline {
  const now = new Date();
  const target = new Date(event.due_date);
  const diffMs = target.getTime() - now.getTime();
  const totalMins = Math.floor(diffMs / (1000 * 60));
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const totalDays = Math.floor(totalHours / 24);

  const formattedDate = target.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const formattedTime = target.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isCompleted) {
    return {
      ...event,
      completed: true,
      status: 'completed',
      countdownText: 'Completed',
      hoursLeft: totalHours,
      formattedDate,
      formattedTime,
      badgeColor: '#3f9f86',
      badgeBg: '#ecfdf5',
      isUrgent: false,
    };
  }

  // Overdue
  if (diffMs <= 0) {
    const pastDays = Math.abs(totalDays);
    const pastHours = Math.abs(totalHours);
    let countdownText = 'Overdue';
    if (pastDays >= 1) {
      countdownText = `Overdue by ${pastDays} ${pastDays === 1 ? 'day' : 'days'}`;
    } else {
      countdownText = `Overdue by ${Math.max(1, pastHours)}h`;
    }

    return {
      ...event,
      completed: false,
      status: 'overdue',
      countdownText,
      hoursLeft: totalHours,
      formattedDate,
      formattedTime,
      badgeColor: '#e0605a',
      badgeBg: '#fef2f2',
      isUrgent: true,
    };
  }

  // Due today (less than 24 hours and same calendar day or under 18h)
  const isSameCalendarDay =
    target.getDate() === now.getDate() &&
    target.getMonth() === now.getMonth() &&
    target.getFullYear() === now.getFullYear();

  if (isSameCalendarDay || totalHours < 12) {
    let countdownText = '';
    if (totalMins < 60) {
      countdownText = `Due in ${Math.max(1, totalMins)}m`;
    } else {
      countdownText = `Due in ${totalHours}h ${totalMins % 60}m`;
    }

    return {
      ...event,
      completed: false,
      status: 'due_today',
      countdownText,
      hoursLeft: totalHours,
      formattedDate,
      formattedTime,
      badgeColor: '#e0605a',
      badgeBg: '#fef2f2',
      isUrgent: true,
    };
  }

  // Due tomorrow (calendar tomorrow or between 12-40h)
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    target.getDate() === tomorrow.getDate() &&
    target.getMonth() === tomorrow.getMonth() &&
    target.getFullYear() === tomorrow.getFullYear();

  if (isTomorrow || totalHours < 36) {
    return {
      ...event,
      completed: false,
      status: 'due_tomorrow',
      countdownText: `Tomorrow at ${formattedTime}`,
      hoursLeft: totalHours,
      formattedDate,
      formattedTime,
      badgeColor: '#c8703c',
      badgeBg: '#fff7ed',
      isUrgent: true,
    };
  }

  // Upcoming
  let countdownText = `Due in ${totalDays} days`;
  if (totalDays >= 7) {
    countdownText = `${formattedDate}`;
  }

  return {
    ...event,
    completed: false,
    status: 'upcoming',
    countdownText,
    hoursLeft: totalHours,
    formattedDate,
    formattedTime,
    badgeColor: '#171717',
    badgeBg: '#f4f4f5',
    isUrgent: false,
  };
}

/**
 * Filter and categorize deadlines into urgent, upcoming, overdue, and completed buckets.
 */
export function categorizeDeadlines(deadlines: EnrichedDeadline[]) {
  const overdue: EnrichedDeadline[] = [];
  const urgent: EnrichedDeadline[] = [];
  const upcoming: EnrichedDeadline[] = [];
  const completed: EnrichedDeadline[] = [];

  deadlines.forEach((item) => {
    if (item.completed) {
      completed.push(item);
    } else if (item.status === 'overdue') {
      overdue.push(item);
    } else if (item.status === 'due_today' || item.status === 'due_tomorrow') {
      urgent.push(item);
    } else {
      upcoming.push(item);
    }
  });

  return { overdue, urgent, upcoming, completed };
}

/**
 * Cancel any scheduled push notifications for a given calendar event.
 */
export async function cancelDeadlineRemindersForEvent(eventId: string): Promise<void> {
  try {
    const rawMap = await safeStorage.getItem(STORAGE_REMINDER_KEY);
    if (!rawMap) return;
    const reminderMap: Record<string, string[]> = safeJsonParse(rawMap, {});
    const notifIds = reminderMap[eventId];
    if (notifIds && notifIds.length > 0) {
      for (const notifId of notifIds) {
        await cancelScheduledNotification(notifId);
      }
      delete reminderMap[eventId];
      await safeStorage.setItem(STORAGE_REMINDER_KEY, JSON.stringify(reminderMap));
    }
  } catch (err) {
    log.error('Error canceling deadline reminder for event:', err);
  }
}

/**
 * Schedules a 24-hour and 2-hour advance push notification for an event.
 * Each reminder uses a stable identifier per event and lead time, so calling this
 * again for the same event replaces its reminders rather than stacking new ones.
 */
export async function scheduleDeadlineReminder(event: CalendarEvent): Promise<string[]> {
  const isEnabled = await areNotificationsEnabled();
  if (!isEnabled) return [];

  const nowMs = Date.now();
  const dueMs = new Date(event.due_date).getTime();
  const diffSecs = (dueMs - nowMs) / 1000;

  if (diffSecs <= 0) return [];

  const scheduledIds: string[] = [];

  // 1. 24-hour reminder (schedule if deadline is > 24 hours away)
  const twentyFourHoursInSec = 24 * 3600;
  if (diffSecs > twentyFourHoursInSec) {
    const remindIn = diffSecs - twentyFourHoursInSec;
    const notifId = await scheduleLocalNotification(
      `⏳ Assignment Due Tomorrow: ${event.title}`,
      `Your ${event.event_type} for ${event.courses?.code || 'Course'} is due in 24 hours. Submit on time!`,
      remindIn,
      { targetRoute: '/calendar', eventId: event.id },
      'lecta-deadlines',
      `deadline-reminder:${event.id}:24h`
    );
    if (notifId) scheduledIds.push(notifId);
  }

  // 2. 2-hour urgent reminder (schedule if deadline is > 2 hours away)
  const twoHoursInSec = 2 * 3600;
  if (diffSecs > twoHoursInSec) {
    const remindIn = diffSecs - twoHoursInSec;
    const notifId = await scheduleLocalNotification(
      `🚨 Final Reminder: ${event.title}`,
      `Your ${event.event_type} is due in 2 hours! Check your submission now.`,
      remindIn,
      { targetRoute: '/calendar', eventId: event.id },
      'lecta-deadlines',
      `deadline-reminder:${event.id}:2h`
    );
    if (notifId) scheduledIds.push(notifId);
  }

  return scheduledIds;
}

/**
 * Synchronize all active deadlines with local device reminders.
 */
export async function syncAllDeadlineReminders(
  events: CalendarEvent[],
  completedMap: Record<string, boolean>
): Promise<void> {
  try {
    const rawMap = await safeStorage.getItem(STORAGE_REMINDER_KEY);
    const reminderMap: Record<string, string[]> = safeJsonParse(rawMap, {});
    const validEventIds = new Set(events.map((e) => e.id));

    // Cancel reminders for deleted or completed events
    for (const eventId of Object.keys(reminderMap)) {
      if (!validEventIds.has(eventId) || completedMap[eventId]) {
        const notifIds = reminderMap[eventId] || [];
        for (const nid of notifIds) {
          await cancelScheduledNotification(nid);
        }
        delete reminderMap[eventId];
      }
    }

    // Schedule reminders for upcoming uncompleted events not yet tracked
    const nowMs = Date.now();
    for (const event of events) {
      if (completedMap[event.id]) continue;
      const dueMs = new Date(event.due_date).getTime();
      if (dueMs <= nowMs) continue;

      if (!reminderMap[event.id] || reminderMap[event.id].length === 0) {
        const ids = await scheduleDeadlineReminder(event);
        if (ids.length > 0) {
          reminderMap[event.id] = ids;
        }
      }
    }

    await safeStorage.setItem(STORAGE_REMINDER_KEY, JSON.stringify(reminderMap));
  } catch (err) {
    log.error('Error syncing deadline reminders:', err);
  }
}

const CLASS_REMINDER_PREFIX = 'class-reminder:';
const CLASS_REMINDER_LEAD_MINUTES = 15;

export interface ClassReminderInput {
  id: string;
  title: string;
  venue?: string;
  startTime: string;
  startMinutes?: number;
}

function localDateKey(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// Serialise syncs: the timetable can load from cache and from the network within
// milliseconds of each other, and two overlapping syncs must not interleave.
let classReminderSync: Promise<void> = Promise.resolve();

/**
 * Make the device's scheduled class reminders match today's classes exactly:
 * one reminder per class, 15 minutes before it starts.
 *
 * Idempotent. Every reminder has a stable identifier (`class-reminder:<date>:<classId>`),
 * so scheduling it again replaces the pending one. Reminders for classes that are no
 * longer on today's timetable are cancelled, as are the random-ID class reminders that
 * older builds stacked up on every timetable load.
 */
export function syncTodayClassReminders(classes: ClassReminderInput[]): Promise<void> {
  classReminderSync = classReminderSync
    .catch(() => {})
    .then(() => runClassReminderSync(classes));
  return classReminderSync;
}

async function runClassReminderSync(classes: ClassReminderInput[]): Promise<void> {
  try {
    const now = new Date();
    const dateKey = localDateKey(now);
    const enabled = await areNotificationsEnabled();

    const desired = new Map<string, { cls: ClassReminderInput; secondsFromNow: number }>();
    if (enabled) {
      for (const cls of classes) {
        if (typeof cls.startMinutes !== 'number' || cls.startMinutes < 0) continue;
        const remindAt = new Date(now);
        remindAt.setHours(0, cls.startMinutes - CLASS_REMINDER_LEAD_MINUTES, 0, 0);
        const secondsFromNow = (remindAt.getTime() - now.getTime()) / 1000;
        if (secondsFromNow <= 0) continue;
        desired.set(`${CLASS_REMINDER_PREFIX}${dateKey}:${cls.id}`, { cls, secondsFromNow });
      }
    }

    // Drop stale reminders: ones for classes no longer scheduled today, and legacy
    // random-ID class reminders (identified by their `classId` payload).
    const scheduled = await getScheduledNotifications();
    for (const req of scheduled) {
      const id = req.identifier;
      const isOurs = id.startsWith(CLASS_REMINDER_PREFIX);
      const isLegacy = !isOurs && req.content?.data && (req.content.data as any).classId != null;
      if ((isOurs && !desired.has(id)) || isLegacy) {
        await cancelScheduledNotification(id);
      }
    }

    for (const [identifier, { cls, secondsFromNow }] of desired) {
      await scheduleLocalNotification(
        `🔔 Lecture in 15 Minutes: ${cls.title}`,
        `Starting at ${cls.startTime} in ${cls.venue || 'Lecture Hall'}. Don't be late!`,
        secondsFromNow,
        { targetRoute: '/timetable', classId: cls.id },
        'lecta-deadlines',
        identifier
      );
    }
  } catch (err) {
    log.error('Error syncing class reminders:', err);
  }
}
