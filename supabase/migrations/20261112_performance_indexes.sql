-- ==============================================================================
-- LECTA DATABASE PERFORMANCE INDEXES
-- Target: Supabase Postgres SQL Editor / Migrations
-- Optimizes all high-frequency queries across Timetable, Calendar, Announcements,
-- Course Materials, Realtime Chat, Notifications, and RLS Role Checks.
-- ==============================================================================

DO $$
BEGIN
    -- 1. Timetable Events (day filtering, chronological sorting, course join)
    IF to_regclass('public.timetable_events') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_timetable_events_day_start
            ON public.timetable_events (day_of_week, start_time ASC);
        CREATE INDEX IF NOT EXISTS idx_timetable_events_course_id
            ON public.timetable_events (course_id);
    END IF;

    -- 2. Calendar Events (upcoming deadlines range scan & course join)
    IF to_regclass('public.calendar_events') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_calendar_events_due_date
            ON public.calendar_events (due_date ASC);
        CREATE INDEX IF NOT EXISTS idx_calendar_events_course_id
            ON public.calendar_events (course_id);
    END IF;

    -- 3. Announcements (pinned-first + newest-first sorting)
    IF to_regclass('public.announcements') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_announcements_pinned_created
            ON public.announcements (pinned DESC, created_at DESC);
    END IF;

    -- 4. Announcement Reads (unread counts per user)
    IF to_regclass('public.announcement_reads') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_announcement_reads_user_ann
            ON public.announcement_reads (user_id, announcement_id);
    END IF;

    -- 5. Course Materials (dashboard recent files, documents list, RLS checks)
    IF to_regclass('public.course_materials') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_course_materials_created_at
            ON public.course_materials (created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_course_materials_course_id
            ON public.course_materials (course_id);
        CREATE INDEX IF NOT EXISTS idx_course_materials_uploaded_by
            ON public.course_materials (uploaded_by);
    END IF;

    -- 6. Chat Participants (active vs archived chat list & other-member lookup)
    IF to_regclass('public.chat_participants') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_chat_participants_user_archived
            ON public.chat_participants (user_id, is_archived);
        CREATE INDEX IF NOT EXISTS idx_chat_participants_conv_user
            ON public.chat_participants (conversation_id, user_id);
    END IF;

    -- 7. Chat Messages (keyset pagination & latest message preview)
    IF to_regclass('public.chat_messages') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created
            ON public.chat_messages (conversation_id, created_at DESC);
    END IF;

    -- 8. Notifications (per-user feed sorted newest-first)
    IF to_regclass('public.notifications') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_notifications_user_created
            ON public.notifications (user_id, created_at DESC);
    END IF;

    -- 9. Profiles (contact directory sorting & RLS verified-role lookups)
    IF to_regclass('public.profiles') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_profiles_full_name
            ON public.profiles (full_name ASC);

        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_verified'
        ) THEN
            CREATE INDEX IF NOT EXISTS idx_profiles_role_verified
                ON public.profiles (id, role, is_verified);
        ELSE
            CREATE INDEX IF NOT EXISTS idx_profiles_role
                ON public.profiles (id, role);
        END IF;
    END IF;

    -- 10. Courses (code lookup)
    IF to_regclass('public.courses') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_courses_code
            ON public.courses (code);
    END IF;
END $$;
