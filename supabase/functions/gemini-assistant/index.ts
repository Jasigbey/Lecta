// Supabase Edge Function: Gemini Academic Assistant
// Securely proxies Gemini API requests so private API keys are never exposed to client bundles.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MODELS_TO_TRY = [
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
];

const MAX_REQUESTS_PER_HOUR = 30;
const MAX_HISTORY_MESSAGES = 20;
const MAX_PROMPT_CHARS = 6000;
const MAX_ATTACHMENT_BASE64_CHARS = 14_000_000; // ~10 MB of binary data
const MAX_COURSES = 20;

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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
        JSON.stringify({ error: 'Server configuration error.' }),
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
    // Fail closed: if the limiter is unavailable, do not serve (an in-memory counter resets on cold start).
    const { data: rpcAllowed, error: rpcError } = await supabaseClient.rpc('check_ai_rate_limit', {
      p_max_per_hour: MAX_REQUESTS_PER_HOUR,
    });
    if (rpcError || typeof rpcAllowed !== 'boolean') {
      console.error('Rate limit check failed:', rpcError);
      return json({ error: 'AI service temporarily unavailable.' }, 503);
    }

    if (!rpcAllowed) {
      return new Response(
        JSON.stringify({ error: 'Hourly AI request limit reached. Please try again later.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { history, userMessage, attachment, courses: rawCourses } = await req.json();

    const courses = Array.isArray(rawCourses)
      ? rawCourses
          .slice(0, MAX_COURSES)
          .filter((c: any) => c && typeof c.code === 'string' && typeof c.title === 'string')
          .map((c: any) => ({
            code: c.code.replace(/\s+/g, ' ').slice(0, 20),
            title: c.title.replace(/\s+/g, ' ').slice(0, 120),
          }))
      : [];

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
    const attachmentBase64 = attachment?.base64Data || attachment?.base64;
    const attachmentMime = (typeof attachment?.mimeType === 'string' ? attachment.mimeType : '').toLowerCase();
    if (typeof attachmentBase64 === 'string' && attachmentBase64.length > MAX_ATTACHMENT_BASE64_CHARS) {
      return json({ error: 'Attachment is too large (max ~10 MB).' }, 413);
    }
    const isSupportedInline =
      attachmentMime.startsWith('image/') ||
      attachmentMime.startsWith('text/') ||
      attachmentMime.startsWith('audio/') ||
      attachmentMime.startsWith('video/') ||
      attachmentMime === 'application/pdf';

    if (typeof attachmentBase64 === 'string' && attachmentBase64 && isSupportedInline) {
      userParts.push({
        inlineData: {
          mimeType: attachment.mimeType,
          data: attachmentBase64,
        },
      });
    } else if (attachment?.fileName && !isSupportedInline) {
      userParts.push({
        text: `[Attached File: ${attachment.fileName}]`,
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
      // Key goes in a header, not the URL, so it never appears in logs or error messages.
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;

      try {
        const geminiRes = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
          body: JSON.stringify(requestBody),
        });

        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          console.warn(`Edge Function Gemini [${modelName}] failed (${geminiRes.status}):`, errText.slice(0, 300));
          lastError = `status ${geminiRes.status}`;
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

    console.error('All Gemini models failed. Last error:', lastError);
    return json({ error: 'The AI assistant is unavailable right now. Please try again.' }, 502);
  } catch (error: any) {
    console.error('gemini-assistant error:', error);
    return json({ error: 'Internal Server Error' }, 500);
  }
});
