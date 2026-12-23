/**
 * Tiny toast bus usable from anywhere (screens, hooks, plain modules).
 * <ToastHost /> in the root layout renders whatever is shown here.
 */
export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  title?: string;
  message: string;
}

type Listener = (t: ToastItem | null) => void;

let listener: Listener | null = null;
let nextId = 1;

function emit(kind: ToastKind, message: string, title?: string) {
  const item: ToastItem = { id: nextId++, kind, message: String(message ?? ''), title };
  if (listener) listener(item);
}

const ERROR_WORDS = /error|failed|could not|couldn't|unable|invalid|denied|wrong|cannot|can't|not allowed/i;
const SUCCESS_WORDS = /success|saved|sent|done|copied|updated|created|deleted|removed|thanks/i;

export const toast = {
  info: (message: string, title?: string) => emit('info', message, title),
  success: (message: string, title?: string) => emit('success', message, title),
  error: (message: string, title?: string) => emit('error', message, title),
  /** Drop-in for two-argument Alert.alert(title, message): picks a style from the wording. */
  fromAlert(title: string, message?: string) {
    const text = `${title} ${message ?? ''}`;
    const kind: ToastKind = ERROR_WORDS.test(text) ? 'error' : SUCCESS_WORDS.test(text) ? 'success' : 'info';
    if (message) emit(kind, message, title);
    else emit(kind, title);
  },
  subscribe(l: Listener) {
    listener = l;
    return () => {
      if (listener === l) listener = null;
    };
  },
};
