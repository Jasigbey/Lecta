/**
 * Realtime chat load test: N signed-in test users listen to one conversation while a few of
 * them send messages. Prints delivery-latency percentiles and message-loss.
 *
 * Use TEST accounts only (they must already be members of the conversation), ideally on a
 * staging project, never real students.
 *
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... CONVERSATION_ID=<uuid> \
 *   TEST_USERS='[{"email":"a@test.dev","password":"..."}, ...]' \
 *   node scripts/load-test-chat.mjs --messages 50 --senders 3
 */
import { createClient } from '@supabase/supabase-js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
};
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const CONVERSATION_ID = process.env.CONVERSATION_ID;
const TEST_USERS = process.env.TEST_USERS;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !CONVERSATION_ID || !TEST_USERS) {
  console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, CONVERSATION_ID and TEST_USERS (see header).');
  process.exit(1);
}
const users = JSON.parse(TEST_USERS);
const TOTAL = arg('messages', 50);
const SENDERS = Math.min(arg('senders', 3), users.length);

const clients = [];
for (const u of users) {
  const c = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword(u);
  if (error) {
    console.error('Login failed for', u.email, error.message);
    process.exit(1);
  }
  clients.push({ c, id: data.user.id, got: new Map() });
}
console.log(`${clients.length} users signed in`);

const sentAt = new Map();
await Promise.all(
  clients.map(
    (cl) =>
      new Promise((resolve) => {
        cl.c
          .channel(`load:${CONVERSATION_ID}:${cl.id}`)
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${CONVERSATION_ID}` },
            (p) => {
              if (p.new.content.startsWith('loadtest:')) cl.got.set(p.new.id, Date.now());
            }
          )
          .subscribe((status) => status === 'SUBSCRIBED' && resolve());
      })
  )
);
console.log('all subscribed, sending...');

const ids = [];
for (let i = 0; i < TOTAL; i++) {
  const sender = clients[i % SENDERS];
  const t = Date.now();
  const { data, error } = await sender.c
    .from('chat_messages')
    .insert({ conversation_id: CONVERSATION_ID, sender_id: sender.id, content: `loadtest:${i}:${t}` })
    .select('id')
    .single();
  if (error) console.error('send failed:', error.message);
  else {
    ids.push(data.id);
    sentAt.set(data.id, t);
  }
  await new Promise((r) => setTimeout(r, 100));
}
await new Promise((r) => setTimeout(r, 5000));

const latencies = [];
let missing = 0;
for (const cl of clients) {
  for (const id of ids) {
    const got = cl.got.get(id);
    if (got === undefined) missing++;
    else latencies.push(got - sentAt.get(id));
  }
}
latencies.sort((a, b) => a - b);
const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))] ?? 0;
console.log({ sent: ids.length, expectedDeliveries: ids.length * clients.length, missing, p50_ms: pct(50), p95_ms: pct(95), p99_ms: pct(99) });

// cleanup: remove the test messages we created
for (const cl of clients.slice(0, SENDERS)) await cl.c.from('chat_messages').delete().eq('sender_id', cl.id).like('content', 'loadtest:%');
process.exit(0);
