-- ==============================================================================
-- Block enforcement for direct chats.
-- A person you blocked can no longer send messages into your 1:1 conversation.
-- (Group chats are unaffected: blocking there hides messages on the blocker's device only.)
-- Requires 20261202_chat_reactions_reads_private_files.sql (user_blocks) and
-- public.is_conversation_member from 20261201_critical_security_fixes.sql.
-- ==============================================================================

-- SECURITY DEFINER so the check can read other people's user_blocks rows,
-- which their own RLS correctly hides from the sender.
CREATE OR REPLACE FUNCTION public.is_blocked_in_direct_chat(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.chat_conversations c
        JOIN public.chat_participants p ON p.conversation_id = c.id AND p.user_id <> auth.uid()
        JOIN public.user_blocks b ON b.blocker_id = p.user_id AND b.blocked_id = auth.uid()
        WHERE c.id = p_conversation_id AND COALESCE(c.is_group, FALSE) = FALSE
    );
$$;
REVOKE EXECUTE ON FUNCTION public.is_blocked_in_direct_chat(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked_in_direct_chat(UUID) TO authenticated;

-- RESTRICTIVE: combined (AND) with the existing insert policy, never replaces it.
DROP POLICY IF EXISTS "Blocked users cannot message blockers" ON public.chat_messages;
CREATE POLICY "Blocked users cannot message blockers"
    ON public.chat_messages AS RESTRICTIVE FOR INSERT
    TO authenticated
    WITH CHECK (NOT public.is_blocked_in_direct_chat(conversation_id));
