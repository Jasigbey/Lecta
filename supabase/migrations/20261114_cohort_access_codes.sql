-- ==============================================================================
-- UNIVERSAL PROGRAMME OF STUDY & COHORT ACCESS CODES
-- Enables students across all faculties/programmes (Law, Medicine, Engineering,
-- Business, Computer Science, Nursing, Pharmacy, etc.) to join via Course Rep / Admin codes.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.cohort_access_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    department TEXT NOT NULL,
    programme_name TEXT NOT NULL,
    year_level TEXT NOT NULL,
    institution_id TEXT DEFAULT 'Universal Campus',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    role_granted TEXT DEFAULT 'student',
    is_active BOOLEAN DEFAULT true,
    max_uses INTEGER DEFAULT 5000,
    times_used INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure RLS is enabled
ALTER TABLE public.cohort_access_codes ENABLE ROW LEVEL SECURITY;

-- Allow validation of active access codes
DROP POLICY IF EXISTS "Allow validation of active access codes" ON public.cohort_access_codes;
CREATE POLICY "Allow validation of active access codes"
    ON public.cohort_access_codes FOR SELECT
    TO anon, authenticated
    USING (is_active = true);

-- Allow authenticated reps/admins to create access codes
DROP POLICY IF EXISTS "Allow reps to create access codes" ON public.cohort_access_codes;
CREATE POLICY "Allow reps to create access codes"
    ON public.cohort_access_codes FOR INSERT
    TO authenticated
    WITH CHECK (true);

-- Pre-seed standard programme access codes across all major academic faculties
INSERT INTO public.cohort_access_codes (code, department, programme_name, year_level, role_granted)
VALUES
    ('LAW-100', 'Faculty of Law', 'LL.B. Law', 'Level 100', 'student'),
    ('LAW-300', 'Faculty of Law', 'LL.B. Law', 'Level 300', 'student'),
    ('MED-100', 'College of Medicine', 'MBBS Medicine & Surgery', 'Level 100', 'student'),
    ('MED-400', 'College of Medicine', 'MBBS Medicine & Surgery', 'Level 400', 'student'),
    ('ENG-100', 'Faculty of Engineering', 'B.Eng. General Engineering', 'Level 100', 'student'),
    ('ENG-200', 'Faculty of Engineering', 'B.Eng. Mechanical Engineering', 'Level 200', 'student'),
    ('ENG-400', 'Faculty of Engineering', 'B.Eng. Electrical Engineering', 'Level 400', 'student'),
    ('CS-100', 'Faculty of Computing', 'B.Sc. Computer Science', 'Level 100', 'student'),
    ('CS-300', 'Faculty of Computing', 'B.Sc. Computer Science', 'Level 300', 'student'),
    ('NUR-200', 'Faculty of Nursing Science', 'B.N.Sc. Nursing Science', 'Level 200', 'student'),
    ('PHARM-300', 'Faculty of Pharmacy', 'Pharm.D. Pharmacy', 'Level 300', 'student'),
    ('ACC-200', 'Faculty of Management', 'B.Sc. Accounting', 'Level 200', 'student'),
    ('BUS-300', 'Faculty of Management', 'B.Sc. Business Administration', 'Level 300', 'student'),
    ('MASS-200', 'Faculty of Arts', 'B.A. Mass Communication', 'Level 200', 'student'),
    ('ECON-300', 'Faculty of Social Sciences', 'B.Sc. Economics', 'Level 300', 'student'),
    ('ADMIN-REP-2026', 'Faculty Administration', 'Course Representative Hub', 'All Levels', 'rep'),
    ('LECTA-2026', 'General Studies', 'Universal Campus Student Hub', 'All Levels', 'student')
ON CONFLICT (code) DO NOTHING;

-- ==============================================================================
-- 4. SERVER-SIDE PROCEDURE: APPLY COHORT ACCESS CODE
-- Executes with SECURITY DEFINER privileges to safely assign programme/cohort,
-- increment usage count, and update verification/role without tripping client-side
-- self-escalation triggers.
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.apply_cohort_access_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_cohort RECORD;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: User is not authenticated.');
    END IF;

    -- Lookup matching active cohort code
    SELECT * INTO v_cohort
    FROM public.cohort_access_codes
    WHERE UPPER(code) = UPPER(TRIM(p_code)) AND is_active = true
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid or inactive access code.');
    END IF;

    -- Update user profile safely under SECURITY DEFINER
    UPDATE public.profiles
    SET 
        department = v_cohort.programme_name,
        year_level = v_cohort.year_level,
        is_verified = true,
        role = CASE 
            WHEN v_cohort.role_granted = 'rep' THEN 'rep' 
            ELSE COALESCE(role, 'student') 
        END,
        updated_at = NOW()
    WHERE id = v_user_id;

    -- Track usage
    UPDATE public.cohort_access_codes
    SET times_used = times_used + 1
    WHERE id = v_cohort.id;

    RETURN jsonb_build_object(
        'success', true,
        'department', v_cohort.programme_name,
        'year_level', v_cohort.year_level,
        'role', v_cohort.role_granted
    );
END;
$$;

-- Grant execution to authenticated users
GRANT EXECUTE ON FUNCTION public.apply_cohort_access_code(TEXT) TO authenticated;

-- Ensure profile role protection trigger respects SECURITY DEFINER / database owner execution
CREATE OR REPLACE FUNCTION public.protect_profile_roles()
RETURNS TRIGGER AS $$
BEGIN
    -- If user is updating their own profile and attempts to escalate role or verification
    IF (OLD.role IS DISTINCT FROM NEW.role OR OLD.is_verified IS DISTINCT FROM NEW.is_verified) THEN
        -- Allow if executed by service_role, postgres superuser, or SECURITY DEFINER functions
        IF current_user IN ('service_role', 'postgres', 'supabase_admin') 
           OR current_setting('request.jwt.claim.role', true) = 'service_role' THEN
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
