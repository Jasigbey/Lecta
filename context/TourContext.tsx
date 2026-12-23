import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { safeStorage } from '../lib/storage';

/**
 * Guided tour: screens tag real controls with `tourTarget(id)`; the overlay
 * dims the screen, cuts a spotlight around the current target and explains it.
 */

export interface TourStep {
  /** Target id registered with tourTarget(); omit for a centred tip with no spotlight. */
  target?: string;
  title: string;
  body: string;
  /** Skip silently when the target isn't on screen (e.g. no class joined yet). */
  optional?: boolean;
}

export const TOUR_DONE_KEY = '@lecta_tour_v2_done';

export const MAIN_TOUR: TourStep[] = [
  { target: 'dash.practice', title: 'Daily practice', body: 'A quick lesson each day keeps your streak alive. Your streak count shows here.' },
  { target: 'dash.week', title: 'Your week', body: 'Today is highlighted. Tap the week to open your full calendar.' },
  { target: 'dash.upnext', title: 'Up next', body: 'Your next lecture and closest deadline, with a live countdown ring.', optional: true },
  { target: 'dash.notices', title: 'Class notices', body: 'Official announcements from your Course Rep land here. New ones show a badge.', optional: true },
  { target: 'dash.quick', title: 'Materials & AI tutor', body: 'Open course files (they work offline too), or ask the AI tutor to explain a topic.', optional: true },
  { title: 'Campus news', body: 'Swipe right from the left edge of Home any time to read the latest campus news.' },
  { target: 'tab.calendar', title: 'Calendar', body: 'Exams, assignments and deadlines, with reminders before they are due.', optional: true },
  { target: 'tab.timetable', title: 'Timetable', body: 'Your lectures day by day. Tick a class to mark it attended.', optional: true },
  { target: 'tab.chat', title: 'Chats', body: 'Message classmates and groups. Long-press a message to react, reply or copy.', optional: true },
  { target: 'tab.settings', title: 'Settings', body: 'Change your class, notifications and dark mode, and replay this tour any time.', optional: true },
];

interface ScrollHost {
  ref: React.RefObject<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>;
  offset: React.MutableRefObject<number>;
}

interface TourContextValue {
  active: boolean;
  steps: TourStep[];
  index: number;
  start: (steps?: TourStep[]) => void;
  next: () => void;
  back: () => void;
  finish: () => void;
  /** Callback ref for a highlightable control. */
  tourTarget: (id: string, scroll?: ScrollHost) => (node: any) => void;
  getTarget: (id: string) => { node: any; scroll?: ScrollHost } | undefined;
}

const TourContext = createContext<TourContextValue | null>(null);

export function TourProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState(false);
  const [steps, setSteps] = useState<TourStep[]>(MAIN_TOUR);
  const [index, setIndex] = useState(0);
  const targets = useRef(new Map<string, { node: any; scroll?: ScrollHost }>());
  const refCallbacks = useRef(new Map<string, (node: any) => void>());

  const tourTarget = useCallback((id: string, scroll?: ScrollHost) => {
    let cb = refCallbacks.current.get(id);
    if (!cb) {
      cb = (node: any) => {
        if (node) targets.current.set(id, { node, scroll });
        else targets.current.delete(id);
      };
      refCallbacks.current.set(id, cb);
    }
    return cb;
  }, []);

  const getTarget = useCallback((id: string) => targets.current.get(id), []);

  const finish = useCallback(() => {
    setActive(false);
    safeStorage.setItem(TOUR_DONE_KEY, '1').catch(() => {});
  }, []);

  const start = useCallback((s?: TourStep[]) => {
    setSteps(s ?? MAIN_TOUR);
    setIndex(0);
    setActive(true);
  }, []);

  const next = useCallback(() => {
    setIndex((i) => {
      if (i >= steps.length - 1) {
        finish();
        return i;
      }
      return i + 1;
    });
  }, [steps.length, finish]);

  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  const value = useMemo(
    () => ({ active, steps, index, start, next, back, finish, tourTarget, getTarget }),
    [active, steps, index, start, next, back, finish, tourTarget, getTarget]
  );

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

const noop = () => {};
const FALLBACK: TourContextValue = {
  active: false,
  steps: [],
  index: 0,
  start: noop,
  next: noop,
  back: noop,
  finish: noop,
  tourTarget: () => noop,
  getTarget: () => undefined,
};

export const useTour = () => useContext(TourContext) ?? FALLBACK;
