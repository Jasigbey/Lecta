import { supabase } from './supabase';
import { safeStorage } from './storage';
import type { StudySource } from './study-materials';

/**
 * Study cards: AI-generated lessons (Duolingo-style questions) and flashcards,
 * plus XP, streaks and the class leaderboard (see the
 * 20261205_study_cards_leaderboard.sql migration).
 */

export type StudyMode = 'lesson' | 'cards';

export interface StudyQuestion {
  type: 'mcq' | 'tf';
  prompt: string;
  options: string[];
  answer: number; // index into options
  explanation?: string;
}

export interface StudyCard {
  front: string;
  back: string;
}

export interface StudyStats {
  total_xp: number;
  week_xp: number;
  sessions: number;
  streak: number;
  week_rank: number | null;
  xp_earned?: number;
}

export interface LeaderboardRow {
  rank: number;
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  xp: number;
  is_me: boolean;
}

/** Question / card counts the student can choose from (the server accepts up to 120). */
export const STUDY_COUNTS = [5, 10, 20, 30, 60, 120] as const;
export const DEFAULT_STUDY_COUNT = 10;
export const MAX_STUDY_COUNT = 120;
/** Largest set asked for in one AI request; longer rounds are split into parts. */
export const STUDY_BATCH_SIZE = 25;

export const clampStudyCount = (n: unknown): number => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v > 0 ? Math.min(MAX_STUDY_COUNT, Math.max(3, v)) : DEFAULT_STUDY_COUNT;
};

/** Hearts grow with longer lessons: 3 up to 15 questions, then one per 5. */
export const heartsFor = (count: number) => Math.max(3, Math.ceil(count / 5));

const STUDY_COUNT_KEY = '@lecta_study_count';

export async function getPreferredStudyCount(): Promise<number> {
  return clampStudyCount((await safeStorage.getItem(STUDY_COUNT_KEY)) ?? DEFAULT_STUDY_COUNT);
}

export async function setPreferredStudyCount(n: number): Promise<void> {
  await safeStorage.setItem(STUDY_COUNT_KEY, String(clampStudyCount(n)));
}

export const EMPTY_STATS: StudyStats = { total_xp: 0, week_xp: 0, sessions: 0, streak: 0, week_rank: null };

// ---------------------------------------------------------------------------
// AI generation (through the existing gemini-assistant edge function)
// ---------------------------------------------------------------------------

export interface GenerateOptions {
  topic: string;
  courseTitle?: string;
  count: number;
  /** When set, questions come only from this document. */
  source?: StudySource | null;
  /** Called as each part of a long round arrives (items ready so far, items asked for). */
  onProgress?: (ready: number, total: number) => void;
}

async function askAi(prompt: string, source?: StudySource | null): Promise<string> {
  const attachment = source
    ? {
        base64Data: source.base64Data,
        mimeType: source.material.mimeType,
        fileName: source.material.title,
      }
    : undefined;
  const { data, error } = await supabase.functions.invoke('gemini-assistant', {
    body: { history: [], userMessage: prompt, ...(attachment ? { attachment } : {}) },
  });
  if (error) {
    const status = (error as any)?.context?.status ?? (error as any)?.status;
    if (status === 429) throw new Error("You've hit the hourly AI limit. Try again a little later.");
    if (status === 401) throw new Error('Your session has expired. Please sign in again.');
    if (status === 413) throw new Error('That document is too large for the study assistant (max ~10 MB).');
    throw new Error("Couldn't reach the study assistant. Check your connection and try again.");
  }
  if (!data?.text || typeof data.text !== 'string') throw new Error('The study assistant returned nothing. Try again.');
  return data.text;
}

/** Pull the first JSON array out of a model reply (tolerates ```json fences and chatter). */
function extractJsonArray(text: string): any[] {
  const cleaned = text.replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start < 0 || end <= start) throw new Error('bad-json');
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed)) throw new Error('bad-json');
  return parsed;
}

const clean = (v: unknown, max = 220) =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normaliseQuestion(raw: any): StudyQuestion | null {
  const prompt = clean(raw?.prompt ?? raw?.question, 260);
  if (!prompt) return null;
  const explanation = clean(raw?.explanation, 260) || undefined;

  if (raw?.type === 'tf' || typeof raw?.answer === 'boolean') {
    const truth = raw.answer === true || String(raw.answer).toLowerCase() === 'true';
    return { type: 'tf', prompt, options: ['True', 'False'], answer: truth ? 0 : 1, explanation };
  }

  const options: string[] = Array.isArray(raw?.options) ? raw.options.map((o: unknown) => clean(o, 140)).filter(Boolean) : [];
  const unique = Array.from(new Set(options));
  if (unique.length < 3 || unique.length > 5) return null;
  let answerIdx = typeof raw?.answer === 'number' ? raw.answer : unique.indexOf(clean(raw?.answer, 140));
  if (answerIdx < 0 || answerIdx >= unique.length) return null;

  const correct = unique[answerIdx];
  const shuffled = shuffle(unique);
  return { type: 'mcq', prompt, options: shuffled, answer: shuffled.indexOf(correct), explanation };
}

function topicLine(topic: string, courseTitle?: string) {
  return courseTitle && courseTitle !== topic ? `${topic} (${courseTitle})` : topic;
}

/** Fewest usable items we'll accept from the model before retrying. */
const minAccepted = (count: number) => Math.min(count, Math.max(3, Math.ceil(count * 0.6)));

/** Instructions that pin the questions to the attached document. */
function sourceRules(source: StudySource, courseLine: string) {
  return `The attached file "${source.material.title}" is course material for ${courseLine}.
Base every item ONLY on what this document teaches: its definitions, facts, examples, worked problems and key ideas. Do not add facts it doesn't contain.
If the document doesn't hold enough distinct material for that many items, return as many good ones as it supports.`;
}

/** Split n items into near-equal parts of at most STUDY_BATCH_SIZE. */
export function splitIntoBatches(n: number): number[] {
  const parts = Math.max(1, Math.ceil(n / STUDY_BATCH_SIZE));
  const base = Math.floor(n / parts);
  return Array.from({ length: parts }, (_, i) => base + (i < n % parts ? 1 : 0));
}

const TOPIC_ANGLES = [
  'core definitions and fundamentals',
  'key processes and how things work',
  'applications and worked examples',
  'comparisons, edge cases and common mistakes',
  'harder questions that combine several ideas',
];

/** What a part of a long round should cover, so parts don't repeat each other. */
function partFocus(i: number, parts: number, hasSource: boolean): string {
  if (parts <= 1) return '';
  if (hasSource) {
    const from = Math.round((i / parts) * 100);
    const to = Math.round(((i + 1) / parts) * 100);
    return `\nThis is part ${i + 1} of ${parts}. Take items ONLY from the section of the document roughly ${from}% to ${to}% of the way through, so the parts together cover the whole document.`;
  }
  return `\nThis is set ${i + 1} of ${parts}. Focus this set on ${TOPIC_ANGLES[i % TOPIC_ANGLES.length]}, so the sets don't overlap.`;
}

const isSoftError = (e: any) => !e?.message || e.message === 'bad-json' || e instanceof SyntaxError;
const dedupeKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Ask for n items, split into parts (two requests at a time), each part retried
 * once. Returns whatever usable, de-duplicated items came back, in part order.
 */
async function generateInParts<T>(
  n: number,
  source: StudySource | null | undefined,
  buildPrompt: (size: number, focus: string) => string,
  parse: (text: string) => T[],
  key: (item: T) => string,
  onProgress?: (ready: number, total: number) => void
): Promise<{ items: T[]; hardError: Error | null }> {
  const sizes = splitIntoBatches(n);
  const results: T[][] = sizes.map(() => []);
  let hardError: Error | null = null;
  let ready = 0;

  const runPart = async (i: number) => {
    const prompt = buildPrompt(sizes[i], partFocus(i, sizes.length, !!source));
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const list = parse(await askAi(prompt, source));
        if (list.length >= minAccepted(sizes[i])) {
          results[i] = list.slice(0, sizes[i]);
          break;
        }
      } catch (e: any) {
        if (!isSoftError(e)) {
          hardError = hardError ?? e;
          return;
        }
      }
    }
    ready += results[i].length;
    onProgress?.(Math.min(ready, n), n);
  };

  // Two parts in flight at a time keeps long rounds quick without flooding the AI limit.
  let next = 0;
  const worker = async () => {
    while (next < sizes.length && !hardError) await runPart(next++);
  };
  await Promise.all([worker(), worker()]);

  const seen = new Set<string>();
  const items = results.flat().filter((item) => {
    const k = dedupeKey(key(item));
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { items: items.slice(0, n), hardError };
}

export async function generateLesson({ topic, courseTitle, count, source, onProgress }: GenerateOptions): Promise<StudyQuestion[]> {
  const n = clampStudyCount(count);
  const courseLine = topicLine(topic, courseTitle);
  const buildPrompt = (size: number, focus: string) => {
    const tf = Math.max(1, Math.round(size / 4));
    return `${source ? `${sourceRules(source, courseLine)}\n\nCreate a university revision quiz from this document.` : `Create a university revision quiz about: ${courseLine}.`}${focus}

Return ONLY a JSON array (no markdown, no commentary) of exactly ${size} objects.
Use ${size - tf} multiple-choice questions and ${tf} true/false questions, mixed in order, going from easier to harder.
Multiple choice: {"type":"mcq","prompt":"...","options":["...","...","...","..."],"answer":<index 0-3 of the correct option>,"explanation":"one short sentence"}
True/false: {"type":"tf","prompt":"a statement","answer":true or false,"explanation":"one short sentence"}
Rules: exactly 4 options for multiple choice, one clearly correct answer, plausible wrong options, no repeated questions, prompts under 200 characters, plain text only (no LaTeX).`;
  };
  const parse = (text: string) => extractJsonArray(text).map(normaliseQuestion).filter(Boolean) as StudyQuestion[];

  const { items, hardError } = await generateInParts(n, source, buildPrompt, parse, (q) => q.prompt, onProgress);
  if (items.length >= minAccepted(n)) return items;
  if (hardError) throw hardError;
  throw new Error(
    source
      ? `Couldn't build a lesson from "${source.material.title}". Try another document or fewer questions.`
      : "Couldn't build a lesson for that topic. Try a more specific topic."
  );
}

export async function generateCards({ topic, courseTitle, count, source, onProgress }: GenerateOptions): Promise<StudyCard[]> {
  const n = clampStudyCount(count);
  const courseLine = topicLine(topic, courseTitle);
  const buildPrompt = (size: number, focus: string) =>
    `${source ? `${sourceRules(source, courseLine)}\n\nCreate ${size} revision flashcards from this document.` : `Create ${size} revision flashcards about: ${courseLine}.`}${focus}

Return ONLY a JSON array (no markdown, no commentary) of objects: {"front":"a key term, question or concept","back":"a clear answer in at most 2 short sentences"}.
Cover the most important ideas, no repeated cards, keep fronts under 90 characters and backs under 200, plain text only (no LaTeX).`;
  const parse = (text: string) =>
    extractJsonArray(text)
      .map((c: any) => ({ front: clean(c?.front, 120), back: clean(c?.back, 260) }))
      .filter((c) => c.front && c.back);

  const { items, hardError } = await generateInParts(n, source, buildPrompt, parse, (c) => c.front, onProgress);
  if (items.length >= minAccepted(n)) return items;
  if (hardError) throw hardError;
  throw new Error(
    source
      ? `Couldn't make flashcards from "${source.material.title}". Try another document or fewer cards.`
      : "Couldn't make flashcards for that topic. Try a more specific topic."
  );
}

// ---------------------------------------------------------------------------
// XP, streaks, leaderboard
// ---------------------------------------------------------------------------

/** Thrown when the study migration hasn't been applied to the Supabase project yet. */
export const STUDY_NOT_SET_UP =
  "Streaks, XP and the leaderboard aren't switched on yet. Lessons and flashcards still work.";

/** Turn PostgREST/Postgres errors into friendly messages (missing functions → setup notice). */
function friendly(error: any): Error {
  const code = error?.code;
  if (code === 'PGRST202' || code === '42883' || code === 'PGRST205' || code === '42P01') return new Error(STUDY_NOT_SET_UP);
  const msg: string = error?.message || '';
  if (/daily study limit/i.test(msg)) return new Error("You've reached today's study limit. Come back tomorrow!");
  if (/wait a moment/i.test(msg)) return new Error('Saved too quickly after your last round. Try again in a few seconds.');
  if (/invalid score/i.test(msg))
    return new Error("Your XP wasn't saved: rounds over 30 need the latest server update (20261207_study_long_rounds).");
  return new Error("Couldn't reach the server. Your XP wasn't saved this time.");
}

export const isStudyNotSetUp = (e: unknown) => (e as any)?.message === STUDY_NOT_SET_UP;

const toStats = (d: any): StudyStats => ({
  total_xp: Number(d?.total_xp) || 0,
  week_xp: Number(d?.week_xp) || 0,
  sessions: Number(d?.sessions) || 0,
  streak: Number(d?.streak) || 0,
  week_rank: d?.week_rank == null ? null : Number(d.week_rank),
  xp_earned: d?.xp_earned == null ? undefined : Number(d.xp_earned),
});

export async function fetchMyStudyStats(): Promise<StudyStats> {
  const { data, error } = await supabase.rpc('get_my_study_stats');
  if (error) throw friendly(error);
  return toStats(data);
}

export async function recordStudySession(mode: StudyMode, topic: string, correct: number, total: number): Promise<StudyStats> {
  const { data, error } = await supabase.rpc('record_study_session', {
    p_mode: mode,
    p_topic: topic.slice(0, 120),
    p_correct: correct,
    p_total: total,
  });
  if (error) throw friendly(error);
  return toStats(data);
}

export async function fetchLeaderboard(period: 'week' | 'all'): Promise<LeaderboardRow[]> {
  const { data, error } = await supabase.rpc('get_class_leaderboard', { p_period: period, p_limit: 100 });
  if (error) throw friendly(error);
  return (data || []).map((r: any) => ({
    rank: Number(r.rank),
    user_id: r.user_id,
    full_name: r.full_name || 'Student',
    avatar_url: r.avatar_url || null,
    xp: Number(r.xp) || 0,
    is_me: !!r.is_me,
  }));
}

/** XP the server will award, shown on the results screen before the save returns. */
export function previewXp(mode: StudyMode, correct: number, total: number) {
  if (mode === 'lesson') return Math.min(60, 10 + 2 * correct + (correct === total ? 5 : 0));
  return Math.min(33, 3 + correct);
}
