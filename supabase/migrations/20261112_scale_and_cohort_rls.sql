-- ==============================================================================
-- LECTA 100K+ SCALE HARDENING: COHORT INDEXES, CHAT/REALTIME RLS & AI RATE LIMIT
-- ==============================================================================

-- 1. Ensure push_token, cohort & institution partitioning columns exist on profiles
ALTER TABLE IF EXISTS public.profiles
    ADD COLUMN IF NOT EXISTS push_token TEXT,
    ADD COLUMN IF NOT EXISTS institution_id TEXT,
    ADD COLUMN IF NOT EXISTS department TEXT,
    ADD COLUMN IF NOT EXISTS year_level TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_cohort
    ON public.profiles (department, year_level, full_name ASC);

CREATE INDEX IF NOT EXISTS idx_profiles_push_token
    ON public.profiles (push_token)
    WHERE push_token IS NOT NULL;

-- Ensure cohort columns exist on courses
ALTER TABLE IF EXISTS public.courses
    ADD COLUMN IF NOT EXISTS department TEXT,
    ADD COLUMN IF NOT EXISTS year_level TEXT;

CREATE INDEX IF NOT EXISTS idx_courses_cohort
    ON public.courses (department, year_level, code);

-- 2. Strict participant-scoped RLS on chat tables so Supabase Realtime only broadcasts
--    events to users who actually belong to the conversation.
ALTER TABLE IF EXISTS public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.chat_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notifications ENABLE ROW LEVEL SECURITY;

-- Chat Conversations Policies
DROP POLICY IF EXISTS "Participants can view conversations" ON public.chat_conversations;
CREATE POLICY "Participants can view conversations"
    ON public.chat_conversations FOR SELECT
    TO authenticated
    USING (
        created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_conversations.id
              AND cp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Authenticated users can create conversations" ON public.chat_conversations;
CREATE POLICY "Authenticated users can create conversations"
    ON public.chat_conversations FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Participants can update conversations" ON public.chat_conversations;
CREATE POLICY "Participants can update conversations"
    ON public.chat_conversations FOR UPDATE
    TO authenticated
    USING (
        created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_conversations.id
              AND cp.user_id = auth.uid()
        )
    );

-- Chat Participants Policies
DROP POLICY IF EXISTS "Participants can view own memberships" ON public.chat_participants;
CREATE POLICY "Participants can view own memberships"
    ON public.chat_participants FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_participants.conversation_id
              AND cp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Users can join or add chat participants" ON public.chat_participants;
CREATE POLICY "Users can join or add chat participants"
    ON public.chat_participants FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Participants can update own membership" ON public.chat_participants;
CREATE POLICY "Participants can update own membership"
    ON public.chat_participants FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Participants can delete own membership" ON public.chat_participants;
CREATE POLICY "Participants can delete own membership"
    ON public.chat_participants FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- Chat Messages Policies
DROP POLICY IF EXISTS "Participants can read conversation messages" ON public.chat_messages;
CREATE POLICY "Participants can read conversation messages"
    ON public.chat_messages FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_messages.conversation_id
              AND cp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Participants can send conversation messages" ON public.chat_messages;
CREATE POLICY "Participants can send conversation messages"
    ON public.chat_messages FOR INSERT
    TO authenticated
    WITH CHECK (
        sender_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_messages.conversation_id
              AND cp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Participants can update own messages or reactions" ON public.chat_messages;
CREATE POLICY "Participants can update own messages or reactions"
    ON public.chat_messages FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_messages.conversation_id
              AND cp.user_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_messages.conversation_id
              AND cp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Participants can delete conversation messages" ON public.chat_messages;
CREATE POLICY "Participants can delete conversation messages"
    ON public.chat_messages FOR DELETE
    TO authenticated
    USING (
        sender_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.conversation_id = chat_messages.conversation_id
              AND cp.user_id = auth.uid()
              AND cp.role = 'admin'
        )
    );

-- Notifications Policies
DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Authenticated users or service can insert notifications" ON public.notifications;
CREATE POLICY "Authenticated users or service can insert notifications"
    ON public.notifications FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications"
    ON public.notifications FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- 3. Per-user AI rate limiting table + atomic RPC for gemini-assistant Edge Function
CREATE TABLE IF NOT EXISTS public.ai_rate_limits (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    window_start TIMESTAMPTZ NOT NULL,
    request_count INT NOT NULL DEFAULT 1,
    PRIMARY KEY (user_id, window_start)
);

ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_ai_rate_limit(p_max_per_hour INT DEFAULT 30)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_window TIMESTAMPTZ := date_trunc('hour', now());
    v_count INT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.ai_rate_limits (user_id, window_start, request_count)
    VALUES (v_uid, v_window, 1)
    ON CONFLICT (user_id, window_start)
    DO UPDATE SET request_count = public.ai_rate_limits.request_count + 1
    RETURNING request_count INTO v_count;

    -- Periodically prune old windows for this user
    DELETE FROM public.ai_rate_limits
    WHERE user_id = v_uid AND window_start < v_window - interval '2 hours';

    RETURN v_count <= p_max_per_hour;
END;
$$;
