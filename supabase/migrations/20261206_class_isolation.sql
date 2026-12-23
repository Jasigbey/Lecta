-- ==============================================================================
-- Class isolation: every student only sees their own class's data.
--
-- A "class" is profiles.department + profiles.year_level (set by the class
-- access code, e.g. 'BSc Computer Science' / 'Level 400').
--
-- Before this migration every class table was readable by every signed-in user
-- (USING true), so joining another department still showed CS Level 400 data.
--
-- What this does:
--   1. Adds class columns to announcements and calendar_events (they had none).
--   2. Labels the existing data as BSc Computer Science · Level 400.
--   3. Stamps the creator's class on every new course / announcement / event.
--   4. Replaces all read/write policies with class-scoped ones.
-- Safe to re-run.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Class columns where missing
-- ------------------------------------------------------------------------------
ALTER TABLE public.announcements   ADD COLUMN IF NOT EXISTS department TEXT, ADD COLUMN IF NOT EXISTS year_level TEXT;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS department TEXT, ADD COLUMN IF NOT EXISTS year_level TEXT;

CREATE INDEX IF NOT EXISTS idx_announcements_cohort   ON public.announcements   (department, year_level, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_calendar_events_cohort ON public.calendar_events (department, year_level, due_date);
CREATE INDEX IF NOT EXISTS idx_timetable_course       ON public.timetable_events (course_id);
CREATE INDEX IF NOT EXISTS idx_materials_course       ON public.course_materials (course_id);
CREATE INDEX IF NOT EXISTS idx_calendar_course        ON public.calendar_events  (course_id);

-- ------------------------------------------------------------------------------
-- 2. Label existing data (it was all created for Computer Science, Level 400)
-- ------------------------------------------------------------------------------
UPDATE public.courses
   SET department = 'BSc Computer Science', year_level = 'Level 400'
 WHERE (department IS NULL OR department = 'Computer Science') AND year_level IS NULL;

UPDATE public.announcements
   SET department = 'BSc Computer Science', year_level = 'Level 400'
 WHERE department IS NULL;

UPDATE public.calendar_events
   SET department = 'BSc Computer Science', year_level = 'Level 400'
 WHERE department IS NULL;

-- ------------------------------------------------------------------------------
-- 3. Helpers
-- ------------------------------------------------------------------------------
-- Is (department, year) the signed-in user's class?
CREATE OR REPLACE FUNCTION public.in_my_cohort(p_department TEXT, p_year TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles me
        WHERE me.id = auth.uid()
          AND me.department IS NOT NULL
          AND me.department = p_department
          AND me.year_level IS NOT DISTINCT FROM p_year
    );
$$;
REVOKE EXECUTE ON FUNCTION public.in_my_cohort(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.in_my_cohort(TEXT, TEXT) TO authenticated;

-- Does this course belong to the signed-in user's class?
CREATE OR REPLACE FUNCTION public.course_in_my_cohort(p_course UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.courses c
        WHERE c.id = p_course
          AND public.in_my_cohort(c.department, c.year_level)
    );
$$;
REVOKE EXECUTE ON FUNCTION public.course_in_my_cohort(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.course_in_my_cohort(UUID) TO authenticated;

-- New rows created by a signed-in user always take that user's class.
-- (Service-role inserts, e.g. seeding, keep whatever they provide.)
CREATE OR REPLACE FUNCTION public.stamp_creator_cohort()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_department TEXT;
    v_year TEXT;
BEGIN
    IF auth.uid() IS NOT NULL THEN
        SELECT department, year_level INTO v_department, v_year
        FROM public.profiles WHERE id = auth.uid();
        IF v_department IS NOT NULL THEN
            NEW.department := v_department;
            NEW.year_level := v_year;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stamp_cohort_courses ON public.courses;
CREATE TRIGGER trg_stamp_cohort_courses BEFORE INSERT ON public.courses
    FOR EACH ROW EXECUTE FUNCTION public.stamp_creator_cohort();

DROP TRIGGER IF EXISTS trg_stamp_cohort_announcements ON public.announcements;
CREATE TRIGGER trg_stamp_cohort_announcements BEFORE INSERT ON public.announcements
    FOR EACH ROW EXECUTE FUNCTION public.stamp_creator_cohort();

DROP TRIGGER IF EXISTS trg_stamp_cohort_calendar ON public.calendar_events;
CREATE TRIGGER trg_stamp_cohort_calendar BEFORE INSERT ON public.calendar_events
    FOR EACH ROW EXECUTE FUNCTION public.stamp_creator_cohort();

-- ------------------------------------------------------------------------------
-- 4. Replace every policy on the class tables with class-scoped ones
-- ------------------------------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT tablename, policyname FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('courses', 'timetable_events', 'course_materials', 'calendar_events', 'announcements')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
    END LOOP;
END $$;

ALTER TABLE public.courses          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements    ENABLE ROW LEVEL SECURITY;

-- Courses
CREATE POLICY "Class members read their courses" ON public.courses
    FOR SELECT TO authenticated
    USING (public.in_my_cohort(department, year_level));
CREATE POLICY "Class reps manage their courses" ON public.courses
    FOR ALL TO authenticated
    USING (public.is_verified_rep() AND public.in_my_cohort(department, year_level))
    WITH CHECK (public.is_verified_rep() AND public.in_my_cohort(department, year_level));

-- Timetable (scoped through its course)
CREATE POLICY "Class members read their timetable" ON public.timetable_events
    FOR SELECT TO authenticated
    USING (public.course_in_my_cohort(course_id));
CREATE POLICY "Class reps manage their timetable" ON public.timetable_events
    FOR ALL TO authenticated
    USING (public.is_verified_rep() AND public.course_in_my_cohort(course_id))
    WITH CHECK (public.is_verified_rep() AND public.course_in_my_cohort(course_id));

-- Course materials (scoped through its course)
CREATE POLICY "Class members read their materials" ON public.course_materials
    FOR SELECT TO authenticated
    USING (public.course_in_my_cohort(course_id));
CREATE POLICY "Class reps upload materials" ON public.course_materials
    FOR INSERT TO authenticated
    WITH CHECK (uploaded_by = auth.uid() AND public.is_verified_rep() AND public.course_in_my_cohort(course_id));
CREATE POLICY "Uploader or class rep deletes materials" ON public.course_materials
    FOR DELETE TO authenticated
    USING (
        uploaded_by = auth.uid()
        OR (public.is_verified_rep() AND public.course_in_my_cohort(course_id))
    );

-- Calendar events (by course when linked, otherwise by their own class label)
CREATE POLICY "Class members read their calendar" ON public.calendar_events
    FOR SELECT TO authenticated
    USING (
        CASE WHEN course_id IS NOT NULL
             THEN public.course_in_my_cohort(course_id)
             ELSE public.in_my_cohort(department, year_level)
        END
    );
CREATE POLICY "Class reps manage their calendar" ON public.calendar_events
    FOR ALL TO authenticated
    USING (public.is_verified_rep() AND public.in_my_cohort(department, year_level))
    WITH CHECK (public.is_verified_rep() AND public.in_my_cohort(department, year_level));
CREATE POLICY "Creators delete their own events" ON public.calendar_events
    FOR DELETE TO authenticated
    USING (created_by = auth.uid());

-- Announcements
CREATE POLICY "Class members read their announcements" ON public.announcements
    FOR SELECT TO authenticated
    USING (public.in_my_cohort(department, year_level));
CREATE POLICY "Class reps manage their announcements" ON public.announcements
    FOR ALL TO authenticated
    USING (public.is_verified_rep() AND public.in_my_cohort(department, year_level))
    WITH CHECK (public.is_verified_rep() AND public.in_my_cohort(department, year_level));
CREATE POLICY "Authors edit their own announcements" ON public.announcements
    FOR UPDATE TO authenticated
    USING (author_id = auth.uid())
    WITH CHECK (author_id = auth.uid() AND public.in_my_cohort(department, year_level));
CREATE POLICY "Authors delete their own announcements" ON public.announcements
    FOR DELETE TO authenticated
    USING (author_id = auth.uid());
