-- ==============================================================================
-- LECTA ACADEMIC APP - SAMPLE SCHEDULE & CALENDAR SEED SCRIPT
-- Optional: Populates realistic lectures & deadlines for your 7 courses
-- ==============================================================================

DO $$
DECLARE
    mas_id UUID;
    csm477_id UUID;
    csm481_id UUID;
    csm483_id UUID;
    csm491_id UUID;
    csm495_id UUID;
    csm497_id UUID;
BEGIN
    -- Retrieve course IDs
    SELECT id INTO mas_id FROM public.courses WHERE code = 'MAS';
    SELECT id INTO csm477_id FROM public.courses WHERE code = 'CSM 477';
    SELECT id INTO csm481_id FROM public.courses WHERE code = 'CSM 481';
    SELECT id INTO csm483_id FROM public.courses WHERE code = 'CSM 483';
    SELECT id INTO csm491_id FROM public.courses WHERE code = 'CSM 491';
    SELECT id INTO csm495_id FROM public.courses WHERE code = 'CSM 495';
    SELECT id INTO csm497_id FROM public.courses WHERE code = 'CSM 497';

    -- Insert Sample Timetable Events (Monday to Friday)
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'timetable_events') THEN
        DELETE FROM public.timetable_events WHERE venue LIKE '%CSM%' OR venue LIKE '%MAS%';

        INSERT INTO public.timetable_events (day_of_week, start_time, end_time, venue, class_type)
        VALUES
            ('MON', '08:00 AM', '10:00 AM', 'MAS: Principles of Management • Lecture Hall B • Dept. of Management Studies', 'Lecture'),
            ('MON', '10:30 AM', '12:30 PM', 'CSM 483: Operating Systems • CS Lab 1 • Dept. of Computer Science', 'Lecture'),
            ('TUE', '09:00 AM', '11:00 AM', 'CSM 477: Data Communication • Tech Theater • Dept. of Computer Science', 'Lecture'),
            ('TUE', '02:00 PM', '04:00 PM', 'CSM 491: Graph Theory and Its Applications • Rm 204 • Dept. of Computer Science', 'Lecture'),
            ('WED', '08:30 AM', '10:30 AM', 'CSM 481: Information Systems I • Lecture Hall A • Dept. of Computer Science', 'Lecture'),
            ('WED', '11:00 AM', '01:00 PM', 'CSM 495: Intro to Software Engineering • Software Lab • Dept. of Computer Science', 'Lecture'),
            ('THU', '10:00 AM', '12:00 PM', 'CSM 497: Expert Systems • AI Research Lab • Dept. of Computer Science', 'Lecture'),
            ('THU', '02:00 PM', '04:00 PM', 'CSM 483: Operating Systems • CS Lab 1 • Dept. of Computer Science', 'Lab'),
            ('FRI', '09:00 AM', '11:00 AM', 'CSM 495: Intro to Software Engineering • Tech Theater • Dept. of Computer Science', 'Tutorial');
    END IF;

    -- Insert Sample Upcoming Deadlines & Exams
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'calendar_events') THEN
        INSERT INTO public.calendar_events (title, event_type, priority, due_date, course_id)
        VALUES
            ('OS Kernel & Process Scheduling Assignment', 'Assignment', 'high', now() + interval '2 days', csm483_id),
            ('Data Communication Quiz 1 (OSI Layers)', 'Quiz', 'medium', now() + interval '5 days', csm477_id),
            ('Software Engineering Requirements Specification', 'Project Deadline', 'high', now() + interval '10 days', csm495_id),
            ('Graph Theory Mid-Semester Examination', 'Exam', 'high', now() + interval '14 days', csm491_id)
        ON CONFLICT DO NOTHING;
    END IF;
END $$;
