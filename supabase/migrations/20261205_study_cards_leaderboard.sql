-- ==============================================================================
-- Study cards, XP, streaks and class leaderboards.
--
-- * study_sessions: one row per finished lesson / flashcard round.
--   Clients cannot insert directly; they call record_study_session(), which
--   validates input, rate-limits, and computes XP on the server.
-- * A "class" is everyone sharing the caller's profiles.department + year_level
--   (the same cohort the class access code assigns).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.study_sessions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    mode        TEXT NOT NULL CHECK (mode IN ('lesson', 'cards')),
    topic       TEXT NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 120),
    correct     INT  NOT NULL CHECK (correct >= 0),
    total       INT  NOT NULL CHECK (total BETWEEN 1 AND 30),
    xp          INT  NOT NULL CHECK (xp BETWEEN 0 AND 60),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (correct <= total)
);

CREATE INDEX IF NOT EXISTS study_sessions_user_created_idx
    ON public.study_sessions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS study_sessions_created_idx
    ON public.study_sessions (created_at DESC);

ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own study sessions" ON public.study_sessions;
CREATE POLICY "Users read own study sessions"
    ON public.study_sessions FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());
-- No INSERT/UPDATE/DELETE policies: writes only through record_study_session().

-- ------------------------------------------------------------------------------
-- Current streak: consecutive days with at least one session, ending today
-- (or yesterday, so a streak isn't "lost" until a full day is missed).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.study_streak(p_user UUID)
RETURNS INT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_day DATE := (now() AT TIME ZONE 'UTC')::date;
    v_streak INT := 0;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.study_sessions
        WHERE user_id = p_user AND (created_at AT TIME ZONE 'UTC')::date = v_day
    ) THEN
        v_day := v_day - 1;
    END IF;

    WHILE EXISTS (
        SELECT 1 FROM public.study_sessions
        WHERE user_id = p_user AND (created_at AT TIME ZONE 'UTC')::date = v_day
    ) LOOP
        v_streak := v_streak + 1;
        v_day := v_day - 1;
        EXIT WHEN v_streak >= 3650;
    END LOOP;

    RETURN v_streak;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.study_streak(UUID) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- Caller's stats: total XP, this week's XP, streak, sessions, class rank (week).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_study_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_week_start TIMESTAMPTZ := date_trunc('week', now());
    v_total BIGINT;
    v_week BIGINT;
    v_sessions BIGINT;
    v_dept TEXT;
    v_year TEXT;
    v_rank BIGINT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT COALESCE(SUM(xp), 0), COUNT(*) INTO v_total, v_sessions
    FROM public.study_sessions WHERE user_id = v_uid;

    SELECT COALESCE(SUM(xp), 0) INTO v_week
    FROM public.study_sessions WHERE user_id = v_uid AND created_at >= v_week_start;

    SELECT department::TEXT, year_level::TEXT INTO v_dept, v_year FROM public.profiles WHERE id = v_uid;

    IF v_dept IS NOT NULL AND v_week > 0 THEN
        SELECT 1 + COUNT(*) INTO v_rank
        FROM (
            SELECT s.user_id, SUM(s.xp) AS xp
            FROM public.study_sessions s
            JOIN public.profiles p ON p.id = s.user_id
            WHERE p.department::TEXT = v_dept
              AND p.year_level::TEXT IS NOT DISTINCT FROM v_year
              AND s.created_at >= v_week_start
            GROUP BY s.user_id
        ) t
        WHERE t.xp > v_week;
    END IF;

    RETURN jsonb_build_object(
        'total_xp', v_total,
        'week_xp', v_week,
        'sessions', v_sessions,
        'streak', public.study_streak(v_uid),
        'week_rank', v_rank
    );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_study_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_study_stats() TO authenticated;

-- ------------------------------------------------------------------------------
-- Record a finished session. XP is computed here, never trusted from the client:
--   lesson: 10 + 2 per correct answer, +5 for a perfect round   (max 60)
--   cards:  3 + 1 per card known                                (max 33)
-- Limits: 60 sessions per day, and at least 15 seconds between sessions.
-- ------------------------------------------------------------------------------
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
    IF p_total IS NULL OR p_total < 1 OR p_total > 30 OR p_correct IS NULL OR p_correct < 0 OR p_correct > p_total THEN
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

-- ------------------------------------------------------------------------------
-- Class leaderboard ('week' = since Monday 00:00 UTC, 'all' = all time).
-- Returns only what a leaderboard needs: name, avatar and XP of classmates.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_class_leaderboard(p_period TEXT DEFAULT 'week', p_limit INT DEFAULT 50)
RETURNS TABLE (
    rank BIGINT,
    user_id UUID,
    full_name TEXT,
    avatar_url TEXT,
    xp BIGINT,
    is_me BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_dept TEXT;
    v_year TEXT;
    v_since TIMESTAMPTZ := CASE WHEN p_period = 'all' THEN '-infinity'::timestamptz ELSE date_trunc('week', now()) END;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT p.department::TEXT, p.year_level::TEXT INTO v_dept, v_year FROM public.profiles p WHERE p.id = v_uid;

    RETURN QUERY
    WITH classmates AS (
        SELECT p.id, p.full_name, p.avatar_url
        FROM public.profiles p
        WHERE (v_dept IS NOT NULL AND p.department::TEXT = v_dept AND p.year_level::TEXT IS NOT DISTINCT FROM v_year)
           OR p.id = v_uid
    ),
    scores AS (
        SELECT c.id, c.full_name, c.avatar_url, COALESCE(SUM(s.xp), 0)::BIGINT AS total
        FROM classmates c
        LEFT JOIN public.study_sessions s ON s.user_id = c.id AND s.created_at >= v_since
        GROUP BY c.id, c.full_name, c.avatar_url
    )
    SELECT
        RANK() OVER (ORDER BY sc.total DESC)::BIGINT,
        sc.id,
        COALESCE(NULLIF(sc.full_name::TEXT, ''), 'Student')::TEXT,
        sc.avatar_url::TEXT,
        sc.total,
        sc.id = v_uid
    FROM scores sc
    WHERE sc.total > 0 OR sc.id = v_uid
    ORDER BY sc.total DESC, sc.full_name ASC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_class_leaderboard(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_class_leaderboard(TEXT, INT) TO authenticated;
