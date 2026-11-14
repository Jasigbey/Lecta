-- ==============================================================================
-- CLEAN & REPLACE COURSES WITH 7 NEW ACTIVE COURSES
-- Paste & Run this in your Supabase Dashboard -> SQL Editor
-- Target: https://plcqumwektpzwqqkxdid.supabase.co
-- ==============================================================================

-- Step 1: Safely clear foreign key references to old courses from dependent tables
DO $$
BEGIN
    -- Unlink or clear timetable events for old courses
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'timetable_events') THEN
        DELETE FROM public.timetable_events 
        WHERE course_id IS NOT NULL 
          AND course_id NOT IN (
              SELECT id FROM public.courses WHERE code IN ('MAS', 'CSM 477', 'CSM 481', 'CSM 483', 'CSM 491', 'CSM 495', 'CSM 497')
          );
    END IF;

    -- Unlink or clear calendar deadlines for old courses
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'calendar_events') THEN
        DELETE FROM public.calendar_events 
        WHERE course_id IS NOT NULL 
          AND course_id NOT IN (
              SELECT id FROM public.courses WHERE code IN ('MAS', 'CSM 477', 'CSM 481', 'CSM 483', 'CSM 491', 'CSM 495', 'CSM 497')
          );
    END IF;

    -- Unlink or clear course materials for old courses
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'course_materials') THEN
        DELETE FROM public.course_materials 
        WHERE course_id IS NOT NULL 
          AND course_id NOT IN (
              SELECT id FROM public.courses WHERE code IN ('MAS', 'CSM 477', 'CSM 481', 'CSM 483', 'CSM 491', 'CSM 495', 'CSM 497')
          );
    END IF;
END $$;

-- Step 2: Delete all old courses that are NOT part of the new 7
DELETE FROM public.courses 
WHERE code NOT IN ('MAS', 'CSM 477', 'CSM 481', 'CSM 483', 'CSM 491', 'CSM 495', 'CSM 497');

-- Step 3: Insert or update the 7 new active courses
INSERT INTO public.courses (code, title, department, instructor, accent_color, bg_color)
VALUES
    ('MAS',     'PRINCIPLES OF MANAGEMENT',             'Management Studies', 'Management Faculty', '#ea580c', '#fff7ed'),
    ('CSM 477', 'DATA COMMUNICATION',                   'Computer Science',   'Dept. Lecturer',    '#2563eb', '#eff6ff'),
    ('CSM 481', 'INFORMATION SYSTEMS I',                'Computer Science',   'Dept. Lecturer',    '#0891b2', '#ecfeff'),
    ('CSM 483', 'OPERATING SYSTEMS',                    'Computer Science',   'Dept. Lecturer',    '#7c3aed', '#f3e8ff'),
    ('CSM 491', 'GRAPH THEORY AND ITS APPLICATIONS',    'Computer Science',   'Dept. Lecturer',    '#059669', '#ecfdf5'),
    ('CSM 495', 'INTRODUCTION TO SOFTWARE ENGINEERING', 'Computer Science',   'Dept. Lecturer',    '#db2777', '#fdf2f8'),
    ('CSM 497', 'EXPERT SYSTEMS',                       'Computer Science',   'Dept. Lecturer',    '#d97706', '#fffbeb')
ON CONFLICT (code) DO UPDATE SET
    title = EXCLUDED.title,
    department = EXCLUDED.department,
    instructor = EXCLUDED.instructor,
    accent_color = EXCLUDED.accent_color,
    bg_color = EXCLUDED.bg_color;

-- Step 4: Ensure RLS allows the app (both visitors and logged-in students) to read courses
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to courses" ON public.courses;
CREATE POLICY "Allow public read access to courses"
    ON public.courses
    FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Allow authenticated insert courses" ON public.courses;
CREATE POLICY "Allow authenticated insert courses"
    ON public.courses
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated update courses" ON public.courses;
CREATE POLICY "Allow authenticated update courses"
    ON public.courses
    FOR UPDATE
    TO authenticated
    USING (true);

-- Step 5: Enable Realtime so newly added/updated courses stream to the app instantly
ALTER PUBLICATION supabase_realtime ADD TABLE public.courses;

-- Step 6: Verify and display the active courses
SELECT code, title, department, instructor, accent_color 
FROM public.courses 
ORDER BY code;
