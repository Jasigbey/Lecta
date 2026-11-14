import { safeStorage } from './storage';
import { scheduleLocalNotification, cancelScheduledNotification, areNotificationsEnabled } from './notifications';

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
      badgeColor: '#10b981',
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
      badgeColor: '#ef4444',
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
      badgeColor: '#ef4444',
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
      badgeColor: '#f59e0b',
      badgeBg: '#fffbeb',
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
    badgeColor: '#2563eb',
    badgeBg: '#eff6ff',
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
    const reminderMap: Record<string, string[]> = JSON.parse(rawMap);
    const notifIds = reminderMap[eventId];
    if (notifIds && notifIds.length > 0) {
      for (const notifId of notifIds) {
        await cancelScheduledNotification(notifId);
      }
      delete reminderMap[eventId];
      await safeStorage.setItem(STORAGE_REMINDER_KEY, JSON.stringify(reminderMap));
    }
  } catch (err) {
    console.error('Error canceling deadline reminder for event:', err);
  }
}

/**
 * Schedules a 24-hour and 2-hour advance push notification for an event.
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
      'lecta-deadlines'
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
      'lecta-deadlines'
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
    const reminderMap: Record<string, string[]> = rawMap ? JSON.parse(rawMap) : {};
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
    console.error('Error syncing deadline reminders:', err);
  }
}

/**
 * Add a calendar deadline directly into the user's Daily Focus task list for today.
 */
export async function addDeadlineToDailyFocus(
  deadline: EnrichedDeadline
): Promise<{ success: boolean; message: string }> {
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const key = `@lecta_daily_focus_tasks_${todayStr}`;
    const stored = await safeStorage.getItem(key);
    const tasks: any[] = stored ? JSON.parse(stored) : [];

    const existing = tasks.find(
      (t) => t.calendarEventId === deadline.id || t.title.toLowerCase() === deadline.title.toLowerCase()
    );

    if (existing) {
      return { success: false, message: 'This deadline is already in today’s Daily Focus list.' };
    }

    const newTask = {
      id: `task_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      title: deadline.title,
      course: deadline.courses?.code || deadline.event_type || 'Study',
      time: deadline.status === 'due_today' ? '45 min' : '30 min',
      done: false,
      calendarEventId: deadline.id,
      dueDate: deadline.due_date,
    };

    tasks.unshift(newTask);
    await safeStorage.setItem(key, JSON.stringify(tasks));
    return { success: true, message: `Added "${deadline.title}" to today’s Daily Focus!` };
  } catch (err: any) {
    console.error('Error adding deadline to Daily Focus:', err);
    return { success: false, message: err?.message || 'Failed to add task.' };
  }
}

/**
 * Schedule a 15-minute advance alert for an upcoming class today.
 */
export async function scheduleClassReminder(classItem: {
  id: string;
  title: string;
  venue?: string;
  startTime: string;
  startMinutes?: number;
}): Promise<string | undefined> {
  const isEnabled = await areNotificationsEnabled();
  if (!isEnabled || typeof classItem.startMinutes !== 'number') return;

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const minutesUntilClass = classItem.startMinutes - currentMinutes;
  const minutesUntilReminder = minutesUntilClass - 15; // 15 minutes prior

  if (minutesUntilReminder > 0) {
    const secondsFromNow = minutesUntilReminder * 60;
    return await scheduleLocalNotification(
      `🔔 Lecture in 15 Minutes: ${classItem.title}`,
      `Starting at ${classItem.startTime} in ${classItem.venue || 'Lecture Hall'}. Don't be late!`,
      secondsFromNow,
      { targetRoute: '/timetable', classId: classItem.id },
      'lecta-deadlines'
    );
  }
}

