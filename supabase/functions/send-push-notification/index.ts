// Supabase Edge Function: Cohort Remote Push Notification Dispatcher
// Sends batched Expo push notifications to students when reps post announcements or events.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH_SIZE = 100;
const PAGE_SIZE = 500;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!serviceRoleKey) {
      // Fail closed: never fall back to the anon key for a privileged broadcast.
      return new Response(JSON.stringify({ error: 'Server configuration error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await callerClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: senderProfile } = await adminClient
      .from('profiles')
      .select('role, is_verified, department, year_level')
      .eq('id', user.id)
      .maybeSingle();

    if (
      !senderProfile ||
      (senderProfile.role !== 'rep' && senderProfile.role !== 'lecturer') ||
      senderProfile.is_verified !== true
    ) {
      return new Response(JSON.stringify({ error: 'Forbidden: Only verified reps or lecturers can broadcast push alerts' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // A broadcast must always be scoped to the sender's cohort; never to every user.
    if (!senderProfile.department) {
      return new Response(JSON.stringify({ error: 'Forbidden: join a class before broadcasting' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { title, body, data } = await req.json();
    if (typeof title !== 'string' || typeof body !== 'string' || !title.trim() || !body.trim()) {
      return new Response(JSON.stringify({ error: 'title and body are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Only allow a small, flat payload of primitive values (used for in-app deep links).
    const safeData: Record<string, string | number | boolean> = {};
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [k, v] of Object.entries(data).slice(0, 10)) {
        if (typeof v === 'string') safeData[k.slice(0, 40)] = v.slice(0, 200);
        else if (typeof v === 'number' || typeof v === 'boolean') safeData[k.slice(0, 40)] = v;
      }
    }

    let offset = 0;
    let totalSent = 0;
    // One device token can sit on several profiles (e.g. two accounts used on the
    // same phone). Send each token at most once per broadcast.
    const seenTokens = new Set<string>();

    while (true) {
      let query = adminClient
        .from('profiles')
        .select('push_token')
        .neq('id', user.id)
        .not('push_token', 'is', null)
        .eq('department', senderProfile.department)
        .order('id', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (senderProfile.year_level) {
        query = query.eq('year_level', senderProfile.year_level);
      }

      const { data: rows, error: tokensError } = await query;
      if (tokensError || !rows || rows.length === 0) break;

      const tokens = rows
        .map((r: any) => r.push_token)
        .filter((t: any): t is string => typeof t === 'string' && t.startsWith('ExponentPushToken'))
        .filter((t: string) => {
          if (seenTokens.has(t)) return false;
          seenTokens.add(t);
          return true;
        });

      for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
        const chunk = tokens.slice(i, i + BATCH_SIZE).map((to) => ({
          to,
          sound: 'default',
          title: title.trim().slice(0, 120),
          body: body.trim().slice(0, 240),
          data: safeData,
        }));

        await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Accept-encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(chunk),
        }).catch(() => {});

        totalSent += chunk.length;
      }

      if (rows.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }

    return new Response(JSON.stringify({ sent: totalSent }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Internal Server Error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
