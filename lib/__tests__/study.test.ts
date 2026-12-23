const mockInvoke = jest.fn();
jest.mock('../supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } },
}));

const mockStore: Record<string, string> = {};
jest.mock('../storage', () => ({
  safeStorage: {
    getItem: async (k: string) => (k in mockStore ? mockStore[k] : null),
    setItem: async (k: string, v: string) => {
      mockStore[k] = v;
    },
  },
}));
jest.mock('../file-viewer', () => ({ getOfflineFilesMap: async () => ({}) }));
jest.mock('../chat-files', () => ({ resolveFileUrl: async (u: string) => u }));
jest.mock('expo-file-system/legacy', () => ({}));

import { clampStudyCount, generateCards, generateLesson, heartsFor, splitIntoBatches } from '../study';
import { markMaterialStudied, orderForStudy, studyMimeForUrl, toStudyMaterial, StudySource } from '../study-materials';

const mcq = (i: number) => ({ type: 'mcq', prompt: `Q${i}?`, options: ['a', 'b', 'c', 'd'], answer: 0 });
const reply = (items: unknown[]) => ({ data: { text: JSON.stringify(items) }, error: null });

beforeEach(() => {
  mockInvoke.mockReset();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
});

describe('question counts', () => {
  it('clamps to the range the server accepts', () => {
    expect(clampStudyCount('20')).toBe(20);
    expect(clampStudyCount(120)).toBe(120);
    expect(clampStudyCount(500)).toBe(120);
    expect(clampStudyCount(1)).toBe(3);
    expect(clampStudyCount(undefined)).toBe(10);
    expect(clampStudyCount('abc')).toBe(10);
  });

  it('gives longer lessons more hearts', () => {
    expect(heartsFor(5)).toBe(3);
    expect(heartsFor(15)).toBe(3);
    expect(heartsFor(20)).toBe(4);
    expect(heartsFor(30)).toBe(6);
    expect(heartsFor(120)).toBe(24);
  });

  it('splits long rounds into parts of at most 25', () => {
    expect(splitIntoBatches(10)).toEqual([10]);
    expect(splitIntoBatches(25)).toEqual([25]);
    expect(splitIntoBatches(30)).toEqual([15, 15]);
    expect(splitIntoBatches(120)).toEqual([24, 24, 24, 24, 24]);
  });

  it('builds a 120-question lesson from parts covering different sections of the document', async () => {
    let call = 0;
    mockInvoke.mockImplementation(async () => {
      const base = call++ * 100;
      return reply(Array.from({ length: 24 }, (_, i) => mcq(base + i)));
    });
    const progress: number[] = [];
    const source: StudySource = {
      material: { id: 'm', title: 'Notes.pdf', file_url: 'https://x/n.pdf', ext: 'pdf', mimeType: 'application/pdf' },
      base64Data: 'x',
    };
    const qs = await generateLesson({ topic: 'X', count: 120, source, onProgress: (r) => progress.push(r) });
    expect(qs).toHaveLength(120);
    expect(mockInvoke).toHaveBeenCalledTimes(5);
    const prompts = mockInvoke.mock.calls.map((c) => c[1].body.userMessage as string);
    expect(prompts.some((p) => p.includes('part 1 of 5') && p.includes('0% to 20%'))).toBe(true);
    expect(prompts.some((p) => p.includes('part 5 of 5') && p.includes('80% to 100%'))).toBe(true);
    expect(progress[progress.length - 1]).toBe(120);
  });

  it('drops repeated questions across parts', async () => {
    // Part 1 returns Q0–Q14, part 2 returns Q10–Q24: five repeats.
    let call = 0;
    mockInvoke.mockImplementation(async () => {
      const start = call++ === 0 ? 0 : 10;
      return reply(Array.from({ length: 15 }, (_, i) => mcq(start + i)));
    });
    const qs = await generateLesson({ topic: 'X', count: 30 });
    expect(qs).toHaveLength(25);
    expect(new Set(qs.map((q) => q.prompt)).size).toBe(25);
  });

  it('asks for and returns the chosen number of questions', async () => {
    mockInvoke.mockResolvedValue(reply(Array.from({ length: 20 }, (_, i) => mcq(i))));
    const qs = await generateLesson({ topic: 'CSM 477', count: 15 });
    expect(qs).toHaveLength(15);
    expect(mockInvoke.mock.calls[0][1].body.userMessage).toContain('exactly 15 objects');
  });

  it('accepts a shorter set when the document only supports that many', async () => {
    mockInvoke.mockResolvedValue(reply(Array.from({ length: 12 }, (_, i) => mcq(i))));
    await expect(generateLesson({ topic: 'X', count: 20 })).resolves.toHaveLength(12);
  });
});

describe('document-based generation', () => {
  const source: StudySource = {
    material: { id: 'm1', title: 'Week 3 - Modulation.pdf', file_url: 'https://x/w3.pdf', ext: 'pdf', mimeType: 'application/pdf' },
    base64Data: 'JVBERi0x',
  };

  it('attaches the document and restricts questions to it', async () => {
    mockInvoke.mockResolvedValue(reply(Array.from({ length: 5 }, (_, i) => mcq(i))));
    await generateLesson({ topic: 'CSM 477', count: 5, source });
    const body = mockInvoke.mock.calls[0][1].body;
    expect(body.attachment).toEqual({ base64Data: 'JVBERi0x', mimeType: 'application/pdf', fileName: 'Week 3 - Modulation.pdf' });
    expect(body.userMessage).toContain('ONLY on what this document teaches');
  });

  it('makes flashcards from the document too', async () => {
    mockInvoke.mockResolvedValue(reply(Array.from({ length: 10 }, (_, i) => ({ front: `F${i}`, back: `B${i}` }))));
    const cards = await generateCards({ topic: 'CSM 477', count: 10, source });
    expect(cards).toHaveLength(10);
    expect(mockInvoke.mock.calls[0][1].body.attachment.mimeType).toBe('application/pdf');
  });

  it('sends no attachment without a source', async () => {
    mockInvoke.mockResolvedValue(reply(Array.from({ length: 5 }, (_, i) => mcq(i))));
    await generateLesson({ topic: 'Recursion', count: 5 });
    expect(mockInvoke.mock.calls[0][1].body.attachment).toBeUndefined();
  });
});

describe('study materials', () => {
  it('only keeps files the AI can read', () => {
    expect(studyMimeForUrl('https://x/notes.PDF?token=1')).toBe('application/pdf');
    expect(studyMimeForUrl('https://x/slides.pptx')).toBeNull();
    expect(toStudyMaterial({ id: '1', title: 'Slides', file_url: 'https://x/a.docx' })).toBeNull();
    expect(toStudyMaterial({ id: '2', title: 'Notes.pdf', file_url: 'private://materials/abc' })?.mimeType).toBe('application/pdf');
  });

  it('studies never-used files first, then the least recently used', async () => {
    const mats = ['a', 'b', 'c'].map((id) => toStudyMaterial({ id, title: id, file_url: `https://x/${id}.pdf` })!);
    await markMaterialStudied('a');
    await new Promise((r) => setTimeout(r, 2));
    await markMaterialStudied('c');
    const order = (await orderForStudy(mats)).map((m) => m.id);
    expect(order).toEqual(['b', 'a', 'c']);
  });

  it('puts the skipped document last', async () => {
    const mats = ['a', 'b'].map((id) => toStudyMaterial({ id, title: id, file_url: `https://x/${id}.pdf` })!);
    const order = (await orderForStudy(mats, 'a')).map((m) => m.id);
    expect(order).toEqual(['b', 'a']);
  });
});
