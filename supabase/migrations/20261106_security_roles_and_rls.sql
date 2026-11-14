-- ==============================================================================
-- LECTA SECURITY HARDENING & ROW-LEVEL SECURITY (RLS) POLICIES
-- Target: Supabase Postgres SQL Editor / Migrations
-- Prevents role escalation and secures academic data (Timetable, Announcements, Courses)
-- ==============================================================================

-- 1. Ensure 'role', 'is_verified', and privacy settings exist on public.profiles
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS allow_dms BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS online_status BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS read_receipts BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS visibility TEXT DEFAULT 'all';

-- 2. Prevent self-escalation: Normal students cannot change their own role to 'rep' or 'lecturer'
CREATE OR REPLACE FUNCTION public.protect_profile_roles()
RETURNS TRIGGER AS $$
BEGIN
    -- If user is updating their own profile and attempts to escalate role or verification
    IF (OLD.role IS DISTINCT FROM NEW.role OR OLD.is_verified IS DISTINCT FROM NEW.is_verified) THEN
        -- Allow if executed by service_role (Admin API / Edge Function)
        IF current_user = 'service_role' OR current_setting('request.jwt.claim.role', true) = 'service_role' THEN
            RETURN NEW;
        END IF;

        -- Check if current user is an existing verified rep or lecturer
        IF NOT EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        ) THEN
            RAISE EXCEPTION 'Unauthorized: You cannot elevate your own role or verification status.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_protect_profile_roles ON public.profiles;
CREATE TRIGGER trg_protect_profile_roles
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_profile_roles();

-- ==============================================================================
-- 3. SECURE COURSES TABLE
-- ==============================================================================
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to courses" ON public.courses;
DROP POLICY IF EXISTS "Allow authenticated insert courses" ON public.courses;
DROP POLICY IF EXISTS "Allow authenticated update courses" ON public.courses;
DROP POLICY IF EXISTS "Allow authenticated read courses" ON public.courses;
DROP POLICY IF EXISTS "Verified reps and lecturers can modify courses" ON public.courses;

-- All students can view courses
CREATE POLICY "Allow authenticated read courses"
    ON public.courses FOR SELECT
    TO authenticated
    USING (true);

-- Only verified reps and lecturers can insert/update courses
CREATE POLICY "Verified reps and lecturers can modify courses"
    ON public.courses FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        )
    );

-- ==============================================================================
-- 4. SECURE TIMETABLE EVENTS TABLE
-- ==============================================================================
ALTER TABLE public.timetable_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated read timetable" ON public.timetable_events;
DROP POLICY IF EXISTS "Allow reps to manage timetable" ON public.timetable_events;

CREATE POLICY "Allow authenticated read timetable"
    ON public.timetable_events FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Allow reps to manage timetable"
    ON public.timetable_events FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        )
    );

-- ==============================================================================
-- 5. SECURE ANNOUNCEMENTS TABLE
-- ==============================================================================
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated read announcements" ON public.announcements;
DROP POLICY IF EXISTS "Allow reps to manage announcements" ON public.announcements;

CREATE POLICY "Allow authenticated read announcements"
    ON public.announcements FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Allow reps to manage announcements"
    ON public.announcements FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        )
    );

-- ==============================================================================
-- 6. SECURE COURSE MATERIALS TABLE
-- ==============================================================================
ALTER TABLE public.course_materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated read materials" ON public.course_materials;
DROP POLICY IF EXISTS "Allow authenticated upload materials" ON public.course_materials;
DROP POLICY IF EXISTS "Allow uploader or rep to delete materials" ON public.course_materials;

CREATE POLICY "Allow authenticated read materials"
    ON public.course_materials FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Allow authenticated upload materials"
    ON public.course_materials FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = uploaded_by);

CREATE POLICY "Allow uploader or rep to delete materials"
    ON public.course_materials FOR DELETE
    TO authenticated
    USING (
        auth.uid() = uploaded_by OR 
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('rep', 'lecturer') AND is_verified = true
        )
    );
