-- ==============================================================================
-- Private file storage for course materials and legacy chat attachments.
--
-- Before: 'course-materials' and 'chat-attachments' were PUBLIC buckets — anyone
-- with a file link could open it, and anyone (even signed out) could upload to
-- 'chat-attachments'.
--
-- After: both buckets are private. The app asks for a short-lived signed link,
-- which Storage only issues when these rules allow it:
--   materials/<uploader>/…      → uploader, or anyone in the class of a material that uses it
--   announcements/<author>/…    → author, or anyone in the class of an announcement that uses it
--   chat_<user>/…               → any signed-in user (older chat files and stickers)
-- Uploads and deletes are limited to the user's own folder.
-- Safe to re-run.
-- ==============================================================================

-- Who may read a file in these buckets?
CREATE OR REPLACE FUNCTION public.can_read_class_file(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE split_part(p_name, '/', 1)
        WHEN 'materials' THEN
            split_part(p_name, '/', 2) = auth.uid()::text
            OR EXISTS (
                SELECT 1 FROM public.course_materials m
                WHERE (position(p_name IN m.file_url) > 0
                       OR position(replace(p_name, ' ', '%20') IN m.file_url) > 0)
                  AND public.course_in_my_cohort(m.course_id)
            )
        WHEN 'announcements' THEN
            split_part(p_name, '/', 2) = auth.uid()::text
            OR EXISTS (
                SELECT 1 FROM public.announcements a
                WHERE a.attachment_url IS NOT NULL
                  AND (position(p_name IN a.attachment_url) > 0
                       OR position(replace(p_name, ' ', '%20') IN a.attachment_url) > 0)
                  AND public.in_my_cohort(a.department, a.year_level)
            )
        ELSE auth.uid() IS NOT NULL
    END;
$$;
REVOKE EXECUTE ON FUNCTION public.can_read_class_file(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_class_file(TEXT) TO authenticated;

-- Does this path sit in the signed-in user's own folder?
CREATE OR REPLACE FUNCTION public.is_own_storage_path(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT auth.uid() IS NOT NULL AND (
        (split_part(p_name, '/', 1) IN ('materials', 'announcements')
            AND split_part(p_name, '/', 2) = auth.uid()::text)
        OR split_part(p_name, '/', 1) = 'chat_' || auth.uid()::text
    );
$$;
REVOKE EXECUTE ON FUNCTION public.is_own_storage_path(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_storage_path(TEXT) TO authenticated;

-- Remove the old public rules for these two buckets
DROP POLICY IF EXISTS "Allow public uploads to chat-attachments" ON storage.objects;
DROP POLICY IF EXISTS "Allow public viewing of chat-attachments" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can view course materials" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload materials" ON storage.objects;
DROP POLICY IF EXISTS "Uploaders can delete their files" ON storage.objects;
DROP POLICY IF EXISTS "Class files: read" ON storage.objects;
DROP POLICY IF EXISTS "Class files: upload own" ON storage.objects;
DROP POLICY IF EXISTS "Class files: delete own" ON storage.objects;

CREATE POLICY "Class files: read" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id IN ('course-materials', 'chat-attachments') AND public.can_read_class_file(name));

CREATE POLICY "Class files: upload own" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id IN ('course-materials', 'chat-attachments') AND public.is_own_storage_path(name));

CREATE POLICY "Class files: delete own" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id IN ('course-materials', 'chat-attachments') AND public.is_own_storage_path(name));

-- Finally, stop serving these buckets publicly
UPDATE storage.buckets SET public = false WHERE id IN ('course-materials', 'chat-attachments');
