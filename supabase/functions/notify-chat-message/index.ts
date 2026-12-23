// Supabase Edge Function: push notification for a new chat message.
//
// Triggered by a Database Webhook on INSERT into public.chat_messages
// (Dashboard > Database > Webhooks > Create, table chat_messages, event Insert,
//  type "Supabase Edge Functions", add header  x-webhook-secret: <WEBHOOK_SECRET>).
//
// Skips: the sender, members who muted the chat, and members who blocked the sender.
// Secrets needed:  supabase secrets set WEBHOOK_SECRET=<long random string>

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH_SIZE = 100;
const MAX_RECIPIENTS = 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function previewOf(raw: string): string {
  let text = raw || '';
  try {
    const t = raw.trim();
    if (t.startsWith('{') && t.endsWith('}')) {
      const p = JSON.parse(t);
      if (p.sticker) return p.sticker.emoji ? `${p.sticker.emoji} Sticker` : 'Sticker';
      const a = p.attachments?.[0] ?? p.attachment;
      if (a?.type === 'image') return p.attachments?.length > 1 ? `${p.attachments.length} photos` : 'Photo';
      if (a?.type === 'audio') return 'Voice message';
      if (a?.type === 'document') return a.name ? `File: ${a.name}` : 'File';
      text = p.text || '';
    }
  } catch {
    // plain text
  }
  return text.trim().slice(0, 140) || 'New message';
}

serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const secret = Deno.env.get('WEBHOOK_SECRET') ?? '';
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return json({ error: 'Unauthorized' }, 401);
  }

  try {
    const payload = await req.json();
    const record = payload?.record;
    if (payload?.type !== 'INSERT' || !record?.conversation_id || !record?.sender_id) {
      return json({ skipped: true });
    }

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const [{ data: conv }, { data: sender }, { data: members }] = await Promise.all([
      admin.from('chat_conversations').select('id, title, is_group').eq('id', record.conversation_id).maybeSingle(),
      admin.from('profiles').select('full_name').eq('id', record.sender_id).maybeSingle(),
      admin
        .from('chat_participants')
        .select('user_id, muted_until')
        .eq('conversation_id', record.conversation_id)
        .neq('user_id', record.sender_id)
        .limit(MAX_RECIPIENTS),
    ]);
    if (!conv || !members || members.length === 0) return json({ sent: 0 });

    const now = Date.now();
    let recipientIds = members
      .filter((m: any) => !m.muted_until || new Date(m.muted_until).getTime() <= now)
      .map((m: any) => m.user_id as string);
    if (recipientIds.length === 0) return json({ sent: 0 });

    // Drop members who blocked the sender.
    const { data: blocks } = await admin
      .from('user_blocks')
      .select('blocker_id')
      .eq('blocked_id', record.sender_id)
      .in('blocker_id', recipientIds);
    const blockers = new Set((blocks ?? []).map((b: any) => b.blocker_id));
    recipientIds = recipientIds.filter((id) => !blockers.has(id));
    if (recipientIds.length === 0) return json({ sent: 0 });

    const { data: tokenRows } = await admin
      .from('profiles')
      .select('push_token')
      .in('id', recipientIds)
      .not('push_token', 'is', null);
    // Dedupe: one device token can sit on several profiles (two accounts on one phone).
    const tokens = [
      ...new Set(
        (tokenRows ?? [])
          .map((r: any) => r.push_token)
          .filter((t: any): t is string => typeof t === 'string' && t.startsWith('ExponentPushToken'))
      ),
    ];
    if (tokens.length === 0) return json({ sent: 0 });

    const senderName = sender?.full_name || 'New message';
    const title = conv.is_group ? conv.title || 'Group chat' : senderName;
    const body = conv.is_group ? `${senderName}: ${previewOf(record.content)}` : previewOf(record.content);
    const data = { targetRoute: `/chat-detail?id=${conv.id}`, conversationId: conv.id };

    let sent = 0;
    for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
      const chunk = tokens.slice(i, i + BATCH_SIZE).map((to) => ({
        to,
        sound: 'default',
        title: title.slice(0, 80),
        body: body.slice(0, 180),
        data,
        threadId: conv.id,
      }));
      await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(chunk),
      }).catch(() => {});
      sent += chunk.length;
    }
    return json({ sent });
  } catch (err: any) {
    return json({ error: err?.message || 'Internal Server Error' }, 500);
  }
});
