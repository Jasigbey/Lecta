const mockInvoke = jest.fn();
jest.mock('../supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } },
}));

import { callGemini, streamGemini, sanitizeAiText } from '../gemini';

beforeEach(() => mockInvoke.mockReset());

describe('sanitizeAiText', () => {
  it('decodes HTML entities and handles empty input', () => {
    expect(sanitizeAiText('')).toBe('');
    expect(sanitizeAiText('Tom &amp; Jerry')).toBe('Tom & Jerry');
  });
});

describe('callGemini (server-side proxy only)', () => {
  it('calls the gemini-assistant edge function and returns its text', async () => {
    mockInvoke.mockResolvedValue({ data: { text: ' Hello ' }, error: null });
    await expect(callGemini([], 'hi')).resolves.toBe('Hello');
    expect(mockInvoke).toHaveBeenCalledWith(
      'gemini-assistant',
      expect.objectContaining({ body: expect.any(Object) })
    );
  });

  it('never calls Google directly', async () => {
    const fetchMock = jest.fn(() => {
      throw new Error('fetch must not be called');
    });
    const original = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'down' } });
    await expect(callGemini([], 'hi')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    global.fetch = original;
  });

  it('reports the rate limit', async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: { context: { status: 429 }, message: 'x' },
    });
    await expect(callGemini([], 'hi')).rejects.toThrow(/limit/i);
  });

  it('trims history to the last 20 messages', async () => {
    mockInvoke.mockResolvedValue({ data: { text: 'ok' }, error: null });
    const history = Array.from({ length: 50 }, (_, i) => ({
      role: 'user' as const,
      text: `m${i}`,
    }));
    await callGemini(history, 'hi');
    expect(mockInvoke.mock.calls[0][1].body.history).toHaveLength(20);
  });
});

describe('streamGemini', () => {
  it('delivers the full reply to onChunk', async () => {
    mockInvoke.mockResolvedValue({ data: { text: 'Answer' }, error: null });
    const onChunk = jest.fn();
    await expect(streamGemini([], 'q', undefined, onChunk)).resolves.toBe('Answer');
    expect(onChunk).toHaveBeenCalledWith('Answer', 'Answer');
  });
});
