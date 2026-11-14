-- ==============================================================================
-- CLEANUP STALE COURSE GROUP CHATS (e.g. COMPGRAPH, ECOMM) & ENABLE CHAT LEAVE RLS
-- Paste & Run this in your Supabase Dashboard -> SQL Editor
-- ==============================================================================

-- 1. Delete messages, participants, and conversations for ALL old/removed course group chats
DO $$
DECLARE
    stale_conv_ids UUID[];
BEGIN
    SELECT ARRAY_AGG(id) INTO stale_conv_ids
    FROM public.chat_conversations
    WHERE is_group = true
      AND (
          category = 'Course'
          OR title ILIKE '%General Chat%'
          OR title ILIKE '%COMPGRAPH%'
          OR title ILIKE '%ECOMM%'
      );

    IF stale_conv_ids IS NOT NULL AND array_length(stale_conv_ids, 1) > 0 THEN
        DELETE FROM public.chat_messages WHERE conversation_id = ANY(stale_conv_ids);
        DELETE FROM public.chat_participants WHERE conversation_id = ANY(stale_conv_ids);
        DELETE FROM public.chat_conversations WHERE id = ANY(stale_conv_ids);
    END IF;
END $$;

-- 2. Allow authenticated users to leave / delete their own chat_participants rows from the app
ALTER TABLE public.chat_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can leave own chats" ON public.chat_participants;
CREATE POLICY "Users can leave own chats"
    ON public.chat_participants
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- 3. Verify remaining group conversations
SELECT id, title, category, is_group, created_at
FROM public.chat_conversations
ORDER BY created_at DESC;
