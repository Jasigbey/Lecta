// Supabase Edge Function: Gemini Academic Assistant
// Securely proxies Gemini API requests so private API keys are never exposed to client bundles.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MODELS_TO_TRY = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
];

const MAX_REQUESTS_PER_HOUR = 30;
const MAX_HISTORY_MESSAGES = 20;
const MAX_PROMPT_CHARS = 6000;
const localRateBuckets = new Map<string, { windowStart: number; count: number }>();

function checkInMemoryRateLimit(userId: string): boolean {
  const hourBucket = Math.floor(Date.now() / (1000 * 60 * 60));
  const entry = localRateBuckets.get(userId);
  if (!entry || entry.windowStart !== hourBucket) {
    if (localRateBuckets.size > 5000) localRateBuckets.clear();
    localRateBuckets.set(userId, { windowStart: hourBucket, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_REQUESTS_PER_HOUR;
}

function getSystemInstruction(courses?: { code: string; title: string }[]): string {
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
Personality & Formatting:
- Warm, encouraging, concise, and structured.
- Always write mathematical and physical equations using clean readable Unicode symbols (e.g. E = mc², F = m·a, H₂O, CO₂, 3 × 10⁸ m/s, v = d/t, ±, ÷, →, √, ², ³, α, β, π, Δ, θ).
- Do NOT output raw LaTeX math commands (avoid \\frac, \\nabla, \\mathbf, and $$ or $ math blocks).
- Use clean bullet points and markdown bolding for important terms.`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error: GEMINI_API_KEY is not configured in Supabase secrets.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verify user authorization via Supabase Auth
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: missing Authorization header.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: Invalid session or user.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Per-user hourly rate limiting (Postgres RPC with in-memory fallback)
    let withinLimit = true;
    const { data: rpcAllowed, error: rpcError } = await supabaseClient.rpc('check_ai_rate_limit', {
      p_max_per_hour: MAX_REQUESTS_PER_HOUR,
    });
    if (!rpcError && typeof rpcAllowed === 'boolean') {
      withinLimit = rpcAllowed;
    } else {
      withinLimit = checkInMemoryRateLimit(user.id);
    }

    if (!withinLimit) {
      return new Response(
        JSON.stringify({ error: 'Hourly AI request limit reached. Please try again later.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { history, userMessage, attachment, courses } = await req.json();

    if (!userMessage && !attachment) {
      return new Response(
        JSON.stringify({ error: 'Empty prompt: userMessage or attachment is required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Bound conversation history and prompt length to protect model quotas
    const contents: any[] = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-MAX_HISTORY_MESSAGES)) {
        if (typeof h?.text !== 'string' || !h.text.trim()) continue;
        contents.push({
          role: h.role === 'model' ? 'model' : 'user',
          parts: [{ text: h.text.slice(0, MAX_PROMPT_CHARS) }],
        });
      }
    }

    const userParts: any[] = [];
    if (attachment?.base64 && attachment?.mimeType) {
      userParts.push({
        inlineData: {
          mimeType: attachment.mimeType,
          data: attachment.base64,
        },
      });
    }
    if (typeof userMessage === 'string' && userMessage.trim()) {
      userParts.push({ text: userMessage.trim().slice(0, MAX_PROMPT_CHARS) });
    }
    contents.push({ role: 'user', parts: userParts });

    const requestBody = {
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
    };

    let lastError = null;

    for (const modelName of MODELS_TO_TRY) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiApiKey}`;

      try {
        const geminiRes = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });

        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          console.warn(`Edge Function Gemini [${modelName}] failed:`, errText);
          lastError = errText;
          continue;
        }

        const data = await geminiRes.json();
        const candidate = data?.candidates?.[0];
        const parts = candidate?.content?.parts || [];
        const text = parts
          .filter((p: any) => !p.thought && typeof p.text === 'string')
          .map((p: any) => p.text)
          .join('');

        if (text) {
          return new Response(
            JSON.stringify({ text, model: modelName }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      } catch (err: any) {
        lastError = err.message || err;
      }
    }

    return new Response(
      JSON.stringify({ error: 'All Gemini models failed. ' + String(lastError) }),
      { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({ error: error.message || 'Internal Server Error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
