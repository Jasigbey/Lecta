-- ==============================================================================
-- Longer study rounds: allow up to 120 questions / cards per session (was 30).
-- XP per session is unchanged (lesson max 60, cards max 33) so long rounds
-- can't be used to farm the leaderboard.
-- ==============================================================================

-- Replace the CHECK on study_sessions.total (its generated name may vary).
DO $$
DECLARE
    c RECORD;
BEGIN
    FOR c IN
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_attribute att
          ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
        WHERE con.conrelid = 'public.study_sessions'::regclass
          AND con.contype = 'c'
          AND att.attname = 'total'
          AND array_length(con.conkey, 1) = 1
    LOOP
        EXECUTE format('ALTER TABLE public.study_sessions DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

ALTER TABLE public.study_sessions
    ADD CONSTRAINT study_sessions_total_check CHECK (total BETWEEN 1 AND 120);

CREATE OR REPLACE FUNCTION public.record_study_session(
    p_mode TEXT,
    p_topic TEXT,
    p_correct INT,
    p_total INT
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_xp INT;
    v_today_count INT;
    v_last TIMESTAMPTZ;
    v_stats JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    IF p_mode NOT IN ('lesson', 'cards') THEN
        RAISE EXCEPTION 'Invalid mode';
    END IF;
    IF p_total IS NULL OR p_total < 1 OR p_total > 120 OR p_correct IS NULL OR p_correct < 0 OR p_correct > p_total THEN
        RAISE EXCEPTION 'Invalid score';
    END IF;

    SELECT COUNT(*), MAX(created_at) INTO v_today_count, v_last
    FROM public.study_sessions
    WHERE user_id = v_uid AND created_at >= date_trunc('day', now());

    IF v_today_count >= 60 THEN
        RAISE EXCEPTION 'Daily study limit reached';
    END IF;
    IF v_last IS NOT NULL AND v_last > now() - interval '15 seconds' THEN
        RAISE EXCEPTION 'Please wait a moment before saving another session';
    END IF;

    IF p_mode = 'lesson' THEN
        v_xp := LEAST(60, 10 + 2 * p_correct + CASE WHEN p_correct = p_total THEN 5 ELSE 0 END);
    ELSE
        v_xp := LEAST(33, 3 + p_correct);
    END IF;

    INSERT INTO public.study_sessions (user_id, mode, topic, correct, total, xp)
    VALUES (v_uid, p_mode, LEFT(TRIM(COALESCE(NULLIF(p_topic, ''), 'General')), 120), p_correct, p_total, v_xp);

    v_stats := public.get_my_study_stats();
    RETURN v_stats || jsonb_build_object('xp_earned', v_xp);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_study_session(TEXT, TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_study_session(TEXT, TEXT, INT, INT) TO authenticated;
