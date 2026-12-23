// Supabase Edge Function: Permanent Account Deletion
// Complies with Apple App Store Guideline 5.1.1(v) and GDPR Article 17 (Right to Erasure)

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing Authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseServiceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'SUPABASE_SERVICE_ROLE_KEY is not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Verify caller identity using their JWT
    const clientUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await clientUser.auth.getUser();

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: Invalid session' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userId = user.id;

    // 2. Initialize Admin client with Service Role privileges
    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 3. Delete dependent rows. Every step is checked: if erasure is incomplete we stop
    //    BEFORE deleting the auth user so the request can be retried safely.
    const failures: string[] = [];
    const run = async (label: string, op: PromiseLike<{ error: { message: string; code?: string } | null }>) => {
      const { error } = await op;
      // A table that doesn't exist in this project has nothing to erase.
      const missingTable = error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message));
      if (error && !missingTable) {
        console.error(`delete-account: ${label} failed:`, error.message);
        failures.push(label);
      }
    };

    // Stored files (chat attachments / voice notes, course materials, announcement files, avatar)
    const removeFolder = async (bucket: string, folder: string) => {
      try {
        const { data: files, error } = await adminClient.storage.from(bucket).list(folder, { limit: 1000 });
        if (error) {
          // Bucket may not exist in this project; treat as nothing to delete.
          if (!/not found/i.test(error.message)) failures.push(`storage:${bucket}/${folder}`);
          return;
        }
        const paths = (files ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
        if (paths.length) {
          const { error: rmError } = await adminClient.storage.from(bucket).remove(paths);
          if (rmError) failures.push(`storage:${bucket}/${folder}`);
        }
      } catch (e) {
        console.error('delete-account storage error:', e);
        failures.push(`storage:${bucket}/${folder}`);
      }
    };
    await removeFolder('avatars', userId);
    await removeFolder('avatars', `chat_${userId}`);
    await removeFolder('chat-attachments', `chat_${userId}`);
    await removeFolder('course-materials', `chat_${userId}`);
    await removeFolder('course-materials', `materials/${userId}`);
    await removeFolder('course-materials', `announcements/${userId}`);

    await run('chat_messages', adminClient.from('chat_messages').delete().eq('sender_id', userId));
    await run('course_materials', adminClient.from('course_materials').delete().eq('uploaded_by', userId));
    await run('notifications', adminClient.from('notifications').delete().eq('user_id', userId));
    await run('chat_participants', adminClient.from('chat_participants').delete().eq('user_id', userId));
    await run('announcement_reads', adminClient.from('announcement_reads').delete().eq('user_id', userId));
    await run('feedback', adminClient.from('feedback').delete().eq('user_id', userId));
    await run('profiles', adminClient.from('profiles').delete().eq('id', userId));

    if (failures.length > 0) {
      return new Response(
        JSON.stringify({ error: 'Account deletion could not be completed. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Permanently erase user from auth.users (Apple 5.1.1(v) compliance)
    const { error: deleteAuthError } = await adminClient.auth.admin.deleteUser(userId);

    if (deleteAuthError) {
      console.error('Error deleting auth user:', deleteAuthError);
      return new Response(
        JSON.stringify({ error: 'Could not delete the account. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Account permanently erased.' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
