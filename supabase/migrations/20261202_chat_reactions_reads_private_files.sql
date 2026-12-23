-- ==============================================================================
-- Chat hardening: shared reactions, server-side read state, private attachments,
-- reporting / blocking / muting.
--
-- Additive and idempotent. The app detects when these objects are missing and falls back to the
-- previous behaviour, so it is safe to deploy the app before or after running this file.
-- Requires: public.is_conversation_member(uuid) from 20261201_critical_security_fixes.sql
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Reactions: one row per (message, user, emoji). Any member can react to any message.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_reactions (
    message_id      UUID NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL,
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    emoji           TEXT NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS idx_message_reactions_conversation ON public.message_reactions (conversation_id);

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members read reactions" ON public.message_reactions;
CREATE POLICY "Members read reactions" ON public.message_reactions FOR SELECT
    TO authenticated USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Members add own reactions" ON public.message_reactions;
CREATE POLICY "Members add own reactions" ON public.message_reactions FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND public.is_conversation_member(conversation_id)
        AND EXISTS (
            SELECT 1 FROM public.chat_messages m
            WHERE m.id = message_id AND m.conversation_id = message_reactions.conversation_id
        )
    );

DROP POLICY IF EXISTS "Members remove own reactions" ON public.message_reactions;
CREATE POLICY "Members remove own reactions" ON public.message_reactions FOR DELETE
    TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.message_reactions FROM anon;
GRANT SELECT, INSERT, DELETE ON public.message_reactions TO authenticated;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
EXCEPTION WHEN duplicate_object THEN NULL;
          WHEN undefined_object THEN NULL;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Read state on the server (syncs across devices, powers real "Read" receipts)
--    last_read_at       : this user's own unread tracking (never shown to others)
--    read_receipt_at    : what OTHER members can see; stays NULL when the user turned receipts off
-- ------------------------------------------------------------------------------
ALTER TABLE public.chat_participants ADD COLUMN IF NOT EXISTS last_read_at TIMESTAMPTZ;
ALTER TABLE public.chat_participants ADD COLUMN IF NOT EXISTS read_receipt_at TIMESTAMPTZ;
ALTER TABLE public.chat_participants ADD COLUMN IF NOT EXISTS muted_until TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.mark_conversation_read(
    p_conversation_id UUID,
    p_share_receipt BOOLEAN DEFAULT TRUE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.chat_participants
    SET last_read_at = NOW(),
        read_receipt_at = CASE WHEN p_share_receipt THEN NOW() ELSE read_receipt_at END
    WHERE conversation_id = p_conversation_id AND user_id = auth.uid();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.mark_conversation_read(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_conversation_read(UUID, BOOLEAN) TO authenticated;

-- One round trip for the chat list: newest message + unread count per conversation.
-- SECURITY INVOKER so existing RLS still decides what the caller can see.
CREATE OR REPLACE FUNCTION public.get_chat_summaries()
RETURNS TABLE (
    conversation_id UUID,
    last_content TEXT,
    last_sender_id UUID,
    last_created_at TIMESTAMPTZ,
    unread_count INTEGER
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT
        cp.conversation_id,
        lm.content,
        lm.sender_id,
        lm.created_at,
        COALESCE((
            SELECT COUNT(*)::INTEGER
            FROM public.chat_messages m
            WHERE m.conversation_id = cp.conversation_id
              AND m.sender_id <> auth.uid()
              AND m.created_at > COALESCE(cp.last_read_at, cp.joined_at, '-infinity'::timestamptz)
        ), 0)
    FROM public.chat_participants cp
    LEFT JOIN LATERAL (
        SELECT m.content, m.sender_id, m.created_at
        FROM public.chat_messages m
        WHERE m.conversation_id = cp.conversation_id
        ORDER BY m.created_at DESC
        LIMIT 1
    ) lm ON TRUE
    WHERE cp.user_id = auth.uid();
$$;
REVOKE EXECUTE ON FUNCTION public.get_chat_summaries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_chat_summaries() TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. Private attachments. Path convention: <conversation_id>/<user_id>/<file>
--    Only members of that conversation can read; only the uploader can write/delete.
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('chat-files', 'chat-files', FALSE, 26214400)
ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = 26214400;

DROP POLICY IF EXISTS "chat-files members read" ON storage.objects;
CREATE POLICY "chat-files members read" ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'chat-files'
        AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
        AND public.is_conversation_member(((storage.foldername(name))[1])::uuid)
    );

DROP POLICY IF EXISTS "chat-files members upload" ON storage.objects;
CREATE POLICY "chat-files members upload" ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'chat-files'
        AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
        AND (storage.foldername(name))[2] = auth.uid()::text
        AND public.is_conversation_member(((storage.foldername(name))[1])::uuid)
    );

DROP POLICY IF EXISTS "chat-files uploader delete" ON storage.objects;
CREATE POLICY "chat-files uploader delete" ON storage.objects FOR DELETE
    TO authenticated
    USING (bucket_id = 'chat-files' AND (storage.foldername(name))[2] = auth.uid()::text);

-- ------------------------------------------------------------------------------
-- 4. Safety: block + report users/messages
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_blocks (
    blocker_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    blocked_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own blocks" ON public.user_blocks;
CREATE POLICY "Users manage own blocks" ON public.user_blocks FOR ALL
    TO authenticated USING (blocker_id = auth.uid()) WITH CHECK (blocker_id = auth.uid());
REVOKE ALL ON public.user_blocks FROM anon;
GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;

CREATE TABLE IF NOT EXISTS public.content_reports (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    reported_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    conversation_id  UUID,
    message_id       UUID,
    reason           TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'impersonation', 'other')),
    details          TEXT CHECK (details IS NULL OR char_length(details) <= 1000),
    status           TEXT NOT NULL DEFAULT 'open',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users file reports" ON public.content_reports;
CREATE POLICY "Users file reports" ON public.content_reports FOR INSERT
    TO authenticated WITH CHECK (reporter_id = auth.uid());
DROP POLICY IF EXISTS "Users read own reports" ON public.content_reports;
CREATE POLICY "Users read own reports" ON public.content_reports FOR SELECT
    TO authenticated USING (reporter_id = auth.uid());
REVOKE ALL ON public.content_reports FROM anon;
GRANT SELECT, INSERT ON public.content_reports TO authenticated;
