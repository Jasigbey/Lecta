-- Ensure calendar_events_type_check accepts all UI event types used by the Calendar screen.
DO $$
BEGIN
  IF to_regclass('public.calendar_events') IS NOT NULL THEN
    ALTER TABLE public.calendar_events
      DROP CONSTRAINT IF EXISTS calendar_events_type_check;

    ALTER TABLE public.calendar_events
      ADD CONSTRAINT calendar_events_type_check
      CHECK (
        event_type IN (
          'Exam',
          'Quiz',
          'Assignment',
          'Project Deadline',
          'Other'
        )
      );
  END IF;
END $$;
