-- ==============================================================================
-- LECTA CRITICAL SECURITY FIXES
--  1. Role / verification escalation (trigger was bypassable; rep codes were public)
--  2. cohort_access_codes no longer readable/writable by clients; server-side RPCs only
--  3. Chat: users could add themselves to any conversation and read its messages
--  4. Notifications: any user could insert notifications for anyone
--
-- Run AFTER the earlier migrations. Safe to re-run.
-- AFTER APPLYING: rotate any code you shared (the seeded ones are public in git history).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Helper functions (SECURITY DEFINER avoids RLS recursion and repeated subqueries)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_verified_rep()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.chat_participants
        WHERE conversation_id = p_conversation_id AND user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_admin(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.chat_participants
        WHERE conversation_id = p_conversation_id AND user_id = auth.uid() AND role = 'admin'
    );
$$;

REVOKE EXECUTE ON FUNCTION public.is_verified_rep() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_conversation_member(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_conversation_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_verified_rep() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_conversation_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_conversation_admin(UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- 1. PROFILE ROLE PROTECTION
--    The previous trigger checked current_user, but SECURITY DEFINER makes current_user
--    the function owner (postgres), so the check always passed. Use auth.uid() instead:
--    it is NULL for the service role / SQL editor / auth-internal triggers, and set for
--    every end-user request. Trusted SECURITY DEFINER RPCs opt in via a transaction-local flag.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_roles()
RETURNS TRIGGER AS $$
BEGIN
    IF (OLD.role IS DISTINCT FROM NEW.role OR OLD.is_verified IS DISTINCT FROM NEW.is_verified) THEN
        IF auth.uid() IS NULL
           OR current_setting('app.trusted_profile_change', true) = 'on' THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'Unauthorized: role and verification status can only be changed by an administrator.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_profile_roles ON public.profiles;
CREATE TRIGGER trg_protect_profile_roles
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_profile_roles();

-- A signed-in client must not be able to INSERT a pre-verified profile.
CREATE OR REPLACE FUNCTION public.protect_profile_insert()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NOT NULL THEN
        NEW.is_verified := false;
        IF NEW.role IS NOT NULL AND NEW.role NOT IN ('student', 'rep') THEN
            NEW.role := 'student';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_profile_insert ON public.profiles;
CREATE TRIGGER trg_protect_profile_insert
    BEFORE INSERT ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_profile_insert();

-- ------------------------------------------------------------------------------
-- 2. COHORT ACCESS CODES: no direct client access; codes grant a class, never a role
-- ------------------------------------------------------------------------------
-- Retire the public rep code and any code that grants elevated roles.
UPDATE public.cohort_access_codes
   SET is_active = false
 WHERE code = 'ADMIN-REP-2026' OR role_granted IS DISTINCT FROM 'student';
UPDATE public.cohort_access_codes SET role_granted = 'student' WHERE role_granted IS DISTINCT FROM 'student';

ALTER TABLE public.cohort_access_codes DROP CONSTRAINT IF EXISTS cohort_codes_student_only;
ALTER TABLE public.cohort_access_codes
    ADD CONSTRAINT cohort_codes_student_only CHECK (role_granted = 'student');

DROP POLICY IF EXISTS "Allow validation of active access codes" ON public.cohort_access_codes;
DROP POLICY IF EXISTS "Allow reps to create access codes" ON public.cohort_access_codes;
DROP POLICY IF EXISTS "Reps read own access codes" ON public.cohort_access_codes;
DROP POLICY IF EXISTS "Verified reps create student access codes" ON public.cohort_access_codes;

REVOKE ALL ON public.cohort_access_codes FROM anon, authenticated;
GRANT SELECT, INSERT ON public.cohort_access_codes TO authenticated;

CREATE POLICY "Reps read own access codes"
    ON public.cohort_access_codes FOR SELECT
    TO authenticated
    USING (created_by = auth.uid() AND public.is_verified_rep());

CREATE POLICY "Verified reps create student access codes"
    ON public.cohort_access_codes FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_verified_rep()
        AND created_by = auth.uid()
        AND role_granted = 'student'
    );

-- Failed-attempt tracking (brute-force protection)
CREATE TABLE IF NOT EXISTS public.access_code_attempts (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    window_start TIMESTAMPTZ NOT NULL,
    failures INT NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, window_start)
);
ALTER TABLE public.access_code_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.access_code_attempts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public._code_attempts_exceeded(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (SELECT failures FROM public.access_code_attempts
          WHERE user_id = p_uid AND window_start = date_trunc('hour', now())),
        0) >= 15;
$$;

CREATE OR REPLACE FUNCTION public._record_code_failure(p_uid UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.access_code_attempts (user_id, window_start, failures)
    VALUES (p_uid, date_trunc('hour', now()), 1)
    ON CONFLICT (user_id, window_start)
    DO UPDATE SET failures = public.access_code_attempts.failures + 1;

    DELETE FROM public.access_code_attempts
     WHERE user_id = p_uid AND window_start < date_trunc('hour', now()) - interval '2 hours';
END;
$$;

REVOKE EXECUTE ON FUNCTION public._code_attempts_exceeded(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._record_code_failure(UUID) FROM PUBLIC, anon, authenticated;

-- Validate a code (authenticated only, rate limited). Returns cohort details, never the code list.
CREATE OR REPLACE FUNCTION public.validate_cohort_access_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_cohort RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Please sign in first.');
    END IF;
    IF public._code_attempts_exceeded(v_uid) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Too many attempts. Please try again later.');
    END IF;

    SELECT * INTO v_cohort
      FROM public.cohort_access_codes
     WHERE UPPER(code) = UPPER(TRIM(p_code))
       AND is_active = true
       AND role_granted = 'student'
       AND times_used < max_uses
     LIMIT 1;

    IF NOT FOUND THEN
        PERFORM public._record_code_failure(v_uid);
        RETURN jsonb_build_object('success', false, 'error', 'Invalid or expired code.');
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'department', v_cohort.department,
        'programme_name', v_cohort.programme_name,
        'year_level', v_cohort.year_level,
        'institution_id', v_cohort.institution_id
    );
END;
$$;

-- Apply a code: joins the class. Never grants rep/lecturer; verification is only set for students.
CREATE OR REPLACE FUNCTION public.apply_cohort_access_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_cohort RECORD;
    v_profile RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: User is not authenticated.');
    END IF;
    IF public._code_attempts_exceeded(v_uid) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Too many attempts. Please try again later.');
    END IF;

    SELECT * INTO v_cohort
      FROM public.cohort_access_codes
     WHERE UPPER(code) = UPPER(TRIM(p_code))
       AND is_active = true
       AND role_granted = 'student'
       AND times_used < max_uses
     LIMIT 1;

    IF NOT FOUND THEN
        PERFORM public._record_code_failure(v_uid);
        RETURN jsonb_build_object('success', false, 'error', 'Invalid or expired code.');
    END IF;

    SELECT role, department, year_level INTO v_profile FROM public.profiles WHERE id = v_uid;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Profile not found.');
    END IF;

    PERFORM set_config('app.trusted_profile_change', 'on', true);
    UPDATE public.profiles
       SET department = v_cohort.programme_name,
           year_level = v_cohort.year_level,
           -- Only plain students are auto-verified. A rep/lecturer must be approved by an admin.
           is_verified = CASE WHEN COALESCE(v_profile.role, 'student') = 'student' THEN true ELSE is_verified END,
           updated_at = NOW()
     WHERE id = v_uid;
    PERFORM set_config('app.trusted_profile_change', 'off', true);

    IF v_profile.department IS DISTINCT FROM v_cohort.programme_name
       OR v_profile.year_level IS DISTINCT FROM v_cohort.year_level THEN
        UPDATE public.cohort_access_codes SET times_used = times_used + 1 WHERE id = v_cohort.id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'department', v_cohort.programme_name,
        'year_level', v_cohort.year_level
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_cohort_access_code(TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.apply_cohort_access_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_cohort_access_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_cohort_access_code(TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. CHAT: membership can only be created by the conversation creator / group admin
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users can create conversations" ON public.chat_conversations;
CREATE POLICY "Authenticated users can create conversations"
    ON public.chat_conversations FOR INSERT
    TO authenticated
    WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Participants can view own memberships" ON public.chat_participants;
CREATE POLICY "Participants can view own memberships"
    ON public.chat_participants FOR SELECT
    TO authenticated
    USING (user_id = auth.uid() OR public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Users can join or add chat participants" ON public.chat_participants;
DROP POLICY IF EXISTS "Creator or admin can add chat participants" ON public.chat_participants;
CREATE POLICY "Creator or admin can add chat participants"
    ON public.chat_participants FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.chat_conversations c
            WHERE c.id = chat_participants.conversation_id AND c.created_by = auth.uid()
        )
        OR public.is_conversation_admin(conversation_id)
    );

-- Members may update their own row (pin/archive) but must not promote themselves.
CREATE OR REPLACE FUNCTION public.protect_participant_role()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
        IF auth.uid() IS NULL
           OR EXISTS (SELECT 1 FROM public.chat_conversations c
                      WHERE c.id = OLD.conversation_id AND c.created_by = auth.uid()) THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'Unauthorized: cannot change chat role or membership.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_participant_role ON public.chat_participants;
CREATE TRIGGER trg_protect_participant_role
    BEFORE UPDATE ON public.chat_participants
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_participant_role();

-- Messages: reuse the non-recursive helper
DROP POLICY IF EXISTS "Participants can read conversation messages" ON public.chat_messages;
CREATE POLICY "Participants can read conversation messages"
    ON public.chat_messages FOR SELECT
    TO authenticated
    USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Participants can send conversation messages" ON public.chat_messages;
CREATE POLICY "Participants can send conversation messages"
    ON public.chat_messages FOR INSERT
    TO authenticated
    WITH CHECK (sender_id = auth.uid() AND public.is_conversation_member(conversation_id));

-- ------------------------------------------------------------------------------
-- 4. NOTIFICATIONS: clients may only read/update/delete their own.
--    Inserts come from the service role (edge functions) or SECURITY DEFINER triggers.
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users or service can insert notifications" ON public.notifications;

-- ------------------------------------------------------------------------------
-- 5. Reuse the helper in course / timetable / announcement management policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Verified reps and lecturers can modify courses" ON public.courses;
CREATE POLICY "Verified reps and lecturers can modify courses"
    ON public.courses FOR ALL TO authenticated
    USING (public.is_verified_rep()) WITH CHECK (public.is_verified_rep());

DROP POLICY IF EXISTS "Allow reps to manage timetable" ON public.timetable_events;
CREATE POLICY "Allow reps to manage timetable"
    ON public.timetable_events FOR ALL TO authenticated
    USING (public.is_verified_rep()) WITH CHECK (public.is_verified_rep());

DROP POLICY IF EXISTS "Allow reps to manage announcements" ON public.announcements;
CREATE POLICY "Allow reps to manage announcements"
    ON public.announcements FOR ALL TO authenticated
    USING (public.is_verified_rep()) WITH CHECK (public.is_verified_rep());

-- Lock down the AI rate-limit RPC to signed-in users
REVOKE EXECUTE ON FUNCTION public.check_ai_rate_limit(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_ai_rate_limit(INT) TO authenticated;
