import { supabase } from './supabase';

// All Gemini traffic goes through the `gemini-assistant` Supabase Edge Function.
// The API key lives only in Supabase secrets and must never be bundled into the app.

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

async function invokeAssistant(
  history: GeminiMessage[],
  userMessage: string,
  attachment?: GeminiAttachment,
  courses?: { code: string; title: string }[]
): Promise<string> {
  const trimmedHistory = Array.isArray(history) ? history.slice(-MAX_CLIENT_HISTORY) : [];
  const { data, error } = await supabase.functions.invoke('gemini-assistant', {
    body: { history: trimmedHistory, userMessage, attachment, courses },
  });

  if (error) {
    const status = (error as any)?.context?.status ?? (error as any)?.status;
    if (status === 429) {
      throw new Error('Hourly AI request limit reached. Please try again later.');
    }
    if (status === 401) {
      throw new Error('Your session has expired. Please sign in again.');
    }
    throw new Error('Unable to reach the AI Study Assistant. Please try again in a moment.');
  }

  if (!data?.text || typeof data.text !== 'string') {
    throw new Error('The AI Study Assistant returned an empty response. Please try again.');
  }
  return sanitizeAiText(data.text.trim());
}

/** Ask the AI study assistant (server-side proxy, automatic model failover). */
export async function callGemini(
  history: GeminiMessage[],
  userMessage: string,
  attachment?: GeminiAttachment,
  courses?: { code: string; title: string }[]
): Promise<string> {
  return invokeAssistant(history, userMessage, attachment, courses);
}

/**
 * Same contract as before for callers: onChunk receives the full reply once.
 * (The edge function returns a complete response; true streaming can be added server-side later.)
 */
export async function streamGemini(
  history: GeminiMessage[],
  userMessage: string,
  attachment: GeminiAttachment | undefined,
  onChunk: (chunkText: string, fullAccumulatedText: string) => void,
  courses?: { code: string; title: string }[]
): Promise<string> {
  const text = await invokeAssistant(history, userMessage, attachment, courses);
  onChunk(text, text);
  return text;
}
