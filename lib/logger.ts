import * as Sentry from '@sentry/react-native';
import { sentryDsn } from './config';

let monitoringOn = false;

/** Call once at startup. No-op without EXPO_PUBLIC_SENTRY_DSN, so dev and CI stay quiet. */
export function initMonitoring() {
  if (monitoringOn || !sentryDsn) return;
  try {
    Sentry.init({
      dsn: sentryDsn,
      enabled: !__DEV__,
      tracesSampleRate: 0.1,
      sendDefaultPii: false,
    });
    monitoringOn = true;
  } catch (e) {
    if (__DEV__) console.warn('[monitoring] init failed', e);
  }
}

export function setMonitoringUser(id: string | null) {
  if (!monitoringOn) return;
  Sentry.setUser(id ? { id } : null);
}

/** Debug output only in development. */
function debug(...args: unknown[]) {
  if (__DEV__) console.log(...args);
}

function warn(first: unknown, ...rest: unknown[]) {
  if (__DEV__) console.warn(first, ...rest);
  if (monitoringOn) {
    Sentry.addBreadcrumb({ level: 'warning', message: String(first), data: { detail: String(rest[0] ?? '') } });
  }
}

/** Errors always reach monitoring (when on) and the dev console. */
function error(first: unknown, ...rest: unknown[]) {
  if (__DEV__) console.error(first, ...rest);
  if (!monitoringOn) return;
  const err = rest.find((r) => r instanceof Error) ?? (first instanceof Error ? first : undefined);
  if (err) Sentry.captureException(err, { extra: { message: String(first), detail: String(rest[0] ?? '') } });
  else Sentry.captureMessage(`${String(first)} ${rest.map((r) => String(r)).join(' ')}`.trim(), 'error');
}

export const log = { debug, warn, error };
export { Sentry };
