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

    const adminClient = createClient(supabaseUrl, serviceRoleKey || anonKey);

    const { data: senderProfile } = await adminClient
      .from('profiles')
      .select('role, department, year_level')
      .eq('id', user.id)
      .maybeSingle();

    if (!senderProfile || (senderProfile.role !== 'rep' && senderProfile.role !== 'lecturer')) {
      return new Response(JSON.stringify({ error: 'Forbidden: Only reps or lecturers can broadcast push alerts' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { title, body, data } = await req.json();
    if (!title || !body) {
      return new Response(JSON.stringify({ error: 'title and body are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let offset = 0;
    let totalSent = 0;

    while (true) {
      let query = adminClient
        .from('profiles')
        .select('push_token')
        .neq('id', user.id)
        .not('push_token', 'is', null)
        .range(offset, offset + PAGE_SIZE - 1);

      if (senderProfile.department) {
        query = query.eq('department', senderProfile.department);
      }

      const { data: rows, error: tokensError } = await query;
      if (tokensError || !rows || rows.length === 0) break;

      const tokens = rows
        .map((r: any) => r.push_token)
        .filter((t: any): t is string => typeof t === 'string' && t.startsWith('ExponentPushToken'));

      for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
        const chunk = tokens.slice(i, i + BATCH_SIZE).map((to) => ({
          to,
          sound: 'default',
          title: String(title).slice(0, 120),
          body: String(body).slice(0, 240),
          data: data || {},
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
