import Constants from 'expo-constants';
import { supabase } from './supabase';

const MODELS_TO_TRY = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
];

const DEFAULT_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY || '';

export function getSystemInstruction(courses?: { code: string; title: string }[]): string {
  const courseSection = courses && courses.length > 0
    ? `\nActive Student Courses:\n` + courses.map((c) => `• ${c.code}: ${c.title}`).join('\n') + `\n`
    : '';

  return `You are Lecta's Study Assistant — a friendly, expert academic tutor for university students.

Your capabilities:
- Summarize lecture notes and textbook chapters clearly
- Explain complex concepts in simple, easy-to-understand language
- Generate quiz questions and flashcards for any topic
- Create personalized study plans and revision schedules
- Help with assignments, essays, and problem sets
- Answer questions across all university subjects
${courseSection}
Your personality:
- Warm, encouraging, and patient
- Concise but thorough — give the right amount of detail
- Always motivate the student to keep going

Formatting & Typography Guidelines:
- Clean Plain Text & Unicode for Math & Science:
  Always write mathematical equations, physics formulas, and chemical formulas using clean readable Unicode symbols and standard notation (for example: E = mc², F = m·a, H₂O, CO₂, 3 × 10⁸ m/s, v = d/t, ±, ÷, →, √, ², ³, α, β, π, Δ, θ).
  DO NOT output raw LaTeX math commands (avoid \\frac, \\nabla, \\mathbf, \\begin, \\end, and dollar signs like $$ or $).
- Structure:
  Use bold for important terms (**concept**).
  Use clean bullet lists (• or -) or numbered lists (1., 2., 3.).
  Use clear markdown headings (## or ###) for sections.
  Avoid complex ASCII pipe tables; present comparisons as structured bullet points or definition lists.
- Code:
  For code snippets, use clean markdown code blocks with the programming language specified.

Important: Never refuse to help with legitimate academic topics. If you're unsure about something, say so honestly and suggest where the student can look for more information.`;
}

function findMatchingBrace(str: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function replaceFractions(str: string): string {
  let idx = str.indexOf('\\frac{');
  while (idx !== -1) {
    const numStart = idx + 6;
    const numEnd = findMatchingBrace(str, numStart - 1);
    if (numEnd === -1) break;
    const denStart = str.indexOf('{', numEnd);
    if (denStart === -1 || denStart > numEnd + 2) break;
    const denEnd = findMatchingBrace(str, denStart);
    if (denEnd === -1) break;

    const numerator = str.slice(numStart, numEnd);
    const denominator = str.slice(denStart + 1, denEnd);
    str = str.slice(0, idx) + '(' + numerator + ' / ' + denominator + ')' + str.slice(denEnd + 1);
    idx = str.indexOf('\\frac{');
  }
  return str;
}

function formatLatex(raw: string, isStrictMath = true): string {
  let f = isStrictMath ? raw.trim() : raw;

  f = f.replace(/\\math(rm|it|bf|sf|bb|cal)\{([^}]+)\}/g, '$2');
  f = f.replace(/\\mathbf\{([^}]+)\}/g, '$1');
  f = f.replace(/\\text\{([^}]+)\}/g, '$1');
  f = f.replace(/\\vec\{([^}]+)\}/g, '$1⃗');
  f = f.replace(/\\sqrt\{([^}]+)\}/g, '√($1)');
  f = f.replace(/\\sqrt/g, '√');

  const subMap: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋' };
  const supMap: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', 'n': 'ⁿ' };

  f = f.replace(/_\{([0-9+-]+)\}/g, (_, digits) => digits.split('').map((d: string) => subMap[d] || d).join(''));
  f = f.replace(/\^\{([0-9+-n]+)\}/g, (_, digits) => digits.split('').map((d: string) => supMap[d] || d).join(''));
  f = f.replace(/_([0-9])/g, (_, d) => subMap[d] || d);
  f = f.replace(/\^([0-9+\-])/g, (_, d) => supMap[d] || d);

  const replacements: [RegExp, string][] = [
    [/\\cdot/g, '·'],
    [/\\times/g, '×'],
    [/\\div/g, '÷'],
    [/\\pm/g, '±'],
    [/\\mp/g, '∓'],
    [/\\approx/g, '≈'],
    [/\\neq/g, '≠'],
    [/\\equiv/g, '≡'],
    [/\\le(q)?\b/g, '≤'],
    [/\\ge(q)?\b/g, '≥'],
    [/\\rightarrow|\\to\b/g, '→'],
    [/\\leftarrow\b/g, '←'],
    [/\\Rightarrow\b/g, '⇒'],
    [/\\Leftarrow\b/g, '⇐'],
    [/\\infty/g, '∞'],
    [/\\partial/g, '∂'],
    [/\\nabla/g, '∇'],
    [/\\sum/g, '∑'],
    [/\\prod/g, '∏'],
    [/\\int/g, '∫'],
    [/\\degree/g, '°'],
    [/\\circ\b/g, '°'],
    [/\\alpha\b/g, 'α'],
    [/\\beta\b/g, 'β'],
    [/\\gamma\b/g, 'γ'],
    [/\\delta\b/g, 'δ'],
    [/\\epsilon\b|\\varepsilon\b/g, 'ε'],
    [/\\zeta\b/g, 'ζ'],
    [/\\eta\b/g, 'η'],
    [/\\theta\b/g, 'θ'],
    [/\\iota\b/g, 'ι'],
    [/\\kappa\b/g, 'κ'],
    [/\\lambda\b/g, 'λ'],
    [/\\mu\b/g, 'μ'],
    [/\\nu\b/g, 'ν'],
    [/\\xi\b/g, 'ξ'],
    [/\\pi\b/g, 'π'],
    [/\\rho\b/g, 'ρ'],
    [/\\sigma\b/g, 'σ'],
    [/\\tau\b/g, 'τ'],
    [/\\upsilon\b/g, 'υ'],
    [/\\phi\b/g, 'φ'],
    [/\\chi\b/g, 'χ'],
    [/\\psi\b/g, 'ψ'],
    [/\\omega\b/g, 'ω'],
    [/\\Delta\b/g, 'Δ'],
    [/\\Gamma\b/g, 'Γ'],
    [/\\Theta\b/g, 'Θ'],
    [/\\Lambda\b/g, 'Λ'],
    [/\\Sigma\b/g, 'Σ'],
    [/\\Phi\b/g, 'Φ'],
    [/\\Psi\b/g, 'Ψ'],
    [/\\Omega\b/g, 'Ω'],
    [/\\,|\\;|\\!/g, ' '],
    [/\\\\/g, '\n'],
  ];

  for (const [pattern, replacement] of replacements) {
    f = f.replace(pattern, replacement);
  }

  if (isStrictMath) {
    f = f.replace(/[{}]/g, '');
    f = f.replace(/\\([a-zA-Z])/g, '$1');
  }

  return f;
}

export function sanitizeAiText(raw: string): string {
  if (!raw) return '';

  let text = raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');

  text = replaceFractions(text);

  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, math) => '\n' + formatLatex(math) + '\n');
  text = text.replace(/\$([^\$\n]+?)\$/g, (_, math) => formatLatex(math));
  text = formatLatex(text, false);

  return text;
}

export interface GeminiMessage {
  role: 'user' | 'model';
  text: string;
}

export interface GeminiAttachment {
  mimeType: string;
  base64Data?: string;
  fileName?: string;
}

const MAX_CLIENT_HISTORY = 20;

function getApiKey(): string {
  if (!__DEV__) return '';
  return (
    process.env.EXPO_PUBLIC_GEMINI_API_KEY ||
    (Constants.expoConfig?.extra as any)?.EXPO_PUBLIC_GEMINI_API_KEY ||
    DEFAULT_KEY
  );
}

function buildRequestBody(
  history: GeminiMessage[],
  userMessage: string,
  attachment?: GeminiAttachment,
  courses?: { code: string; title: string }[]
) {
  const userParts: any[] = [];
  if (attachment && attachment.base64Data) {
    const mime = (attachment.mimeType || '').toLowerCase();
    const isSupportedInline =
      mime.startsWith('image/') ||
      mime.startsWith('text/') ||
      mime.startsWith('audio/') ||
      mime.startsWith('video/') ||
      mime === 'application/pdf';

    if (isSupportedInline) {
      userParts.push({
        inlineData: {
          mimeType: attachment.mimeType || 'image/jpeg',
          data: attachment.base64Data,
        },
      });
    } else {
      userMessage = `[Attached File: ${attachment.fileName || 'document'}]\n\n${userMessage}`;
    }
  }
  userParts.push({ text: userMessage || 'Please analyze this study material.' });

  // Gemini API requires chat history to start with a 'user' message and alternate turns
  const cleanHistory: GeminiMessage[] = [];
  for (const msg of history) {
    if (!msg.text || !msg.text.trim()) continue;
    // Skip leading model messages (e.g. initial greeting from the client UI)
    if (cleanHistory.length === 0 && msg.role !== 'user') continue;
    cleanHistory.push(msg);
  }

  const contents = [
    ...cleanHistory.map((msg) => ({
      role: msg.role,
      parts: [{ text: msg.text }],
    })),
    {
      role: 'user',
      parts: userParts,
    },
  ];

  return {
    systemInstruction: {
      parts: [{ text: getSystemInstruction(courses) }],
    },
    contents,
    generationConfig: {
      temperature: 0.7,
      topK: 40,
      topP: 0.95,
      maxOutputTokens: 8192,
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
    ],
  };
}

/**
 * Call the Gemini API with automatic model failover.
 */
export async function callGemini(
  history: GeminiMessage[],
  userMessage: string,
  attachment?: GeminiAttachment,
  courses?: { code: string; title: string }[]
): Promise<string> {
  // 1. Primary Secure Path: Invoke Supabase Edge Function (keeps API keys off mobile bundles)
  const trimmedHistory = Array.isArray(history) ? history.slice(-MAX_CLIENT_HISTORY) : [];
  try {
    const { data: edgeData, error: edgeError } = await supabase.functions.invoke('gemini-assistant', {
      body: { history: trimmedHistory, userMessage, attachment, courses },
    });

    if (!edgeError && edgeData?.text) {
      return sanitizeAiText(edgeData.text.trim());
    }
    if ((edgeError as any)?.status === 429) {
      throw new Error('Hourly AI request limit reached. Please try again later.');
    }
    if (edgeError && !edgeError.message?.includes('FunctionsFetchError')) {
      console.warn('[AI Edge Function Warning]:', edgeError.message);
    }
  } catch (edgeErr: any) {
    if (edgeErr?.message?.includes('limit reached')) throw edgeErr;
    // Graceful fallback for local development before deployment
  }

  // 2. Local Dev Fallback Path (disabled in production bundles)
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('Unable to connect to AI Study Assistant. Please try again in a moment.');
  }

  const requestBody = buildRequestBody(trimmedHistory, userMessage, attachment, courses);
  let lastError: Error | null = null;

  for (const modelName of MODELS_TO_TRY) {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`Gemini [${modelName}] HTTP ${response.status}:`, errorText);

        if (response.status === 400 || response.status === 403) {
          if (errorText.includes('API_KEY_INVALID')) {
            throw new Error('The Gemini API key is invalid. Please check EXPO_PUBLIC_GEMINI_API_KEY in your .env file.');
          }
          throw new Error('Gemini request failed: ' + (errorText.slice(0, 150) || 'Invalid request'));
        }

        if (response.status === 404 || response.status === 429 || response.status === 503) {
          lastError = new Error(`Model ${modelName} unavailable (${response.status})`);
          continue;
        }

        lastError = new Error(`Gemini service error (${response.status})`);
        continue;
      }

      const data = await response.json();
      const candidate = data?.candidates?.[0];

      if (candidate?.finishReason === 'SAFETY') {
        throw new Error('Your study request was flagged by safety filters. Please rephrase it.');
      }

      const parts = candidate?.content?.parts || [];
      const text = parts
        .filter((p: any) => !p.thought && typeof p.text === 'string')
        .map((p: any) => p.text)
        .join('');

      if (text && text.trim()) {
        return sanitizeAiText(text.trim());
      }
    } catch (err: any) {
      if (err.message && (err.message.includes('safety') || err.message.includes('invalid') || err.message.includes('missing'))) {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError || new Error('Unable to connect to AI study assistant. Please try again.');
}

/**
 * Stream Gemini responses chunk by chunk for a real-time typing experience.
 * Falls back to non-streaming if stream reader is unavailable on the platform.
 */
export async function streamGemini(
  history: GeminiMessage[],
  userMessage: string,
  attachment: GeminiAttachment | undefined,
  onChunk: (chunkText: string, fullAccumulatedText: string) => void,
  courses?: { code: string; title: string }[]
): Promise<string> {
  // 1. Try secure Supabase Edge Function first
  const trimmedHistory = Array.isArray(history) ? history.slice(-MAX_CLIENT_HISTORY) : [];
  try {
    const { data: edgeData, error: edgeError } = await supabase.functions.invoke('gemini-assistant', {
      body: { history: trimmedHistory, userMessage, attachment, courses },
    });

    if (!edgeError && edgeData?.text) {
      const sanitized = sanitizeAiText(edgeData.text.trim());
      onChunk(sanitized, sanitized);
      return sanitized;
    }
    if ((edgeError as any)?.status === 429) {
      throw new Error('Hourly AI request limit reached. Please try again later.');
    }
  } catch (edgeErr: any) {
    if (edgeErr?.message?.includes('limit reached')) throw edgeErr;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('Unable to connect to AI Study Assistant. Please try again in a moment.');
  }

  const requestBody = buildRequestBody(trimmedHistory, userMessage, attachment, courses);
  let lastError: Error | null = null;

  for (const modelName of MODELS_TO_TRY) {
    const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:streamGenerateContent?alt=sse&key=${apiKey}`;

    try {
      const response = await fetch(streamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`Gemini Stream [${modelName}] HTTP ${response.status}:`, errorText);

        if (response.status === 400 || response.status === 403) {
          if (errorText.includes('API_KEY_INVALID')) {
            throw new Error('The Gemini API key is invalid. Please check EXPO_PUBLIC_GEMINI_API_KEY in your .env file.');
          }
          throw new Error('Gemini request failed: ' + (errorText.slice(0, 150) || 'Invalid request'));
        }

        if (response.status === 404 || response.status === 429 || response.status === 503) {
          lastError = new Error(`Model ${modelName} unavailable (${response.status})`);
          continue;
        }

        lastError = new Error(`Gemini stream error (${response.status})`);
        continue;
      }

      // 1. WHATWG ReadableStream support (web / Node / modern runtimes)
      if (response.body && typeof (response.body as any).getReader === 'function') {
        const reader = (response.body as any).getReader();
        const decoder = new TextDecoder('utf-8');
        let accumulated = '';
        let buffer = '';

        const parseLine = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data: ')) return;
          const payload = trimmed.slice(6).trim();
          if (payload === '[DONE]') return;

          const parsed = JSON.parse(payload);
          if (parsed.error) {
            throw new Error(parsed.error.message || 'Stream interrupted');
          }

          const candidate = parsed?.candidates?.[0];
          if (candidate?.finishReason === 'SAFETY') {
            throw new Error('Your study request was flagged by safety filters. Please rephrase it.');
          }

          const parts = candidate?.content?.parts || [];
          for (const part of parts) {
            if (!part.thought && typeof part.text === 'string' && part.text.length > 0) {
              accumulated += part.text;
              onChunk(part.text, accumulated);
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            try {
              parseLine(line);
            } catch (err: any) {
              if (err.message?.includes('safety') || err.message?.includes('interrupted')) {
                throw err;
              }
            }
          }
        }

        // Process any remaining tail in buffer
        if (buffer.trim()) {
          try {
            parseLine(buffer);
          } catch (err: any) {
            if (err.message?.includes('safety') || err.message?.includes('interrupted')) {
              throw err;
            }
          }
        }

        if (accumulated.trim()) {
          return sanitizeAiText(accumulated.trim());
        }
      }

      // 2. React Native mobile fallback (reads complete response body)
      const fullText = await response.text();
      let fallbackAccumulated = '';
      const lines = fullText.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;
        const payload = trimmed.slice(6).trim();
        if (payload === '[DONE]') break;

        try {
          const parsed = JSON.parse(payload);
          if (parsed.error) {
            throw new Error(parsed.error.message || 'Stream interrupted');
          }

          const candidate = parsed?.candidates?.[0];
          if (candidate?.finishReason === 'SAFETY') {
            throw new Error('Your study request was flagged by safety filters. Please rephrase it.');
          }

          const parts = candidate?.content?.parts || [];
          for (const part of parts) {
            if (!part.thought && typeof part.text === 'string' && part.text.length > 0) {
              fallbackAccumulated += part.text;
              onChunk(part.text, fallbackAccumulated);
            }
          }
        } catch (err: any) {
          if (err.message?.includes('safety') || err.message?.includes('interrupted')) {
            throw err;
          }
        }
      }

      // If SSE parsing extracted text, return it
      if (fallbackAccumulated.trim()) {
        return sanitizeAiText(fallbackAccumulated.trim());
      }

      // If SSE had standard JSON array or object
      try {
        const parsedJson = JSON.parse(fullText);
        const candidates = Array.isArray(parsedJson)
          ? parsedJson.flatMap((item: any) => item?.candidates || [])
          : parsedJson?.candidates || [];

        let directText = '';
        for (const c of candidates) {
          const parts = c?.content?.parts || [];
          for (const p of parts) {
            if (!p.thought && typeof p.text === 'string') {
              directText += p.text;
            }
          }
        }

        if (directText.trim()) {
          onChunk(directText.trim(), directText.trim());
          return sanitizeAiText(directText.trim());
        }
      } catch (_) {}
    } catch (err: any) {
      if (err.message && (err.message.includes('safety') || err.message.includes('invalid') || err.message.includes('missing'))) {
        throw err;
      }
      console.warn(`Gemini stream attempt failed for ${modelName}:`, err?.message || err);
      lastError = err;
    }
  }

  // If streaming failed on all models, fallback to standard callGemini
  return await callGemini(history, userMessage, attachment, courses);
}
