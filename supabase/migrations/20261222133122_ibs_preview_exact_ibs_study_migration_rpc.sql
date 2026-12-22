
-- One-time, fixed-scope migration of the remaining five IBS studies from the
-- isolated Azure SQL evaluation source into the isolated Supabase preview.
-- This does not change the active storage provider or remove source records.

CREATE OR REPLACE FUNCTION private.ibs_preview_migrate_azure_studies(p_studies jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_admin_id uuid := '732da16a-b1df-4260-9f1d-e1af43252522';
  v_tester_id uuid := 'c2f1e009-cd12-4527-8f90-53fd798110cc';
  v_payload_count integer;
  v_distinct_count integer;
  v_admin_count integer;
  v_tester_count integer;
  v_inserted_count integer;
  v_verified_count integer;
BEGIN
  IF auth.uid() IS DISTINCT FROM v_admin_id
     OR NOT private.ibs_preview_is_admin()
     OR NOT public.ibs_preview_has_password_auth() THEN
    RAISE EXCEPTION 'Migration requires the configured password-authenticated IBS administrator.';
  END IF;

  IF jsonb_typeof(p_studies) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Migration payload must be a JSON array of IBS study records.';
  END IF;
  IF jsonb_array_length(p_studies) <> 5 THEN
    RAISE EXCEPTION 'Migration payload must contain exactly five IBS study records.';
  END IF;

  IF (
    SELECT count(*)
    FROM auth.users
    WHERE id = v_admin_id
      AND lower(email) = 'ibs-admin@woordvanlewe.co.za'
      AND email_confirmed_at IS NOT NULL
      AND deleted_at IS NULL
  ) <> 1 THEN
    RAISE EXCEPTION 'The original administrator owner account is not active in the preview Auth project.';
  END IF;

  IF (
    SELECT count(*)
    FROM auth.users
    WHERE id = v_tester_id
      AND lower(email) = 'phd-survey@woordvanlewe.co.za'
      AND email_confirmed_at IS NOT NULL
      AND deleted_at IS NULL
  ) <> 1 OR NOT EXISTS (
    SELECT 1
    FROM public.ibs_preview_tester_registrations
    WHERE user_id = v_tester_id
      AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'The approved tester owner account is not active in the preview Auth project.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_studies) AS source(value)
    WHERE jsonb_typeof(source.value) IS DISTINCT FROM 'object'
       OR jsonb_typeof(source.value->'sections') IS DISTINCT FROM 'object'
       OR coalesce(source.value->>'book', '') = ''
       OR coalesce(source.value->>'chapter', '') !~ '^[1-9][0-9]*$'
       OR coalesce(source.value->>'active_section', '') NOT IN ('observe', 'interpret', 'apply')
       OR source.value->>'updated_at' IS NULL
       OR source.value->>'deleted_at' IS NOT NULL
       OR source.value->>'user_id' IS NULL
  ) THEN
    RAISE EXCEPTION 'Migration payload contains an invalid, incomplete, or soft-deleted study record.';
  END IF;

  WITH expected(user_id, book, chapter) AS (
    VALUES
      (v_admin_id, '1 Corinthians', 9),
      (v_admin_id, 'Genesis', 1),
      (v_admin_id, 'Micah', 6),
      (v_tester_id, 'Colossians', 1),
      (v_tester_id, 'Micah', 6)
  ),
  supplied AS (
    SELECT
      (source.value->>'user_id')::uuid AS user_id,
      source.value->>'book' AS book,
      (source.value->>'chapter')::integer AS chapter
    FROM jsonb_array_elements(p_studies) AS source(value)
  )
  SELECT
    count(*),
    count(DISTINCT (user_id, book, chapter)),
    count(*) FILTER (WHERE user_id = v_admin_id),
    count(*) FILTER (WHERE user_id = v_tester_id)
  INTO v_payload_count, v_distinct_count, v_admin_count, v_tester_count
  FROM supplied
  JOIN expected USING (user_id, book, chapter);

  IF v_payload_count <> 5
     OR v_distinct_count <> 5
     OR v_admin_count <> 3
     OR v_tester_count <> 2 THEN
    RAISE EXCEPTION 'Migration payload does not match the five approved owner and passage keys.';
  END IF;

  LOCK TABLE public.study_records, public.kerygma_sermons IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM public.study_records)
     OR EXISTS (SELECT 1 FROM public.kerygma_sermons) THEN
    RAISE EXCEPTION 'The isolated Supabase destination is no longer empty. No records were migrated.';
  END IF;

  INSERT INTO public.study_records (
    user_id, book, chapter, sections, active_section, updated_at, deleted_at
  )
  SELECT
    (source.value->>'user_id')::uuid,
    source.value->>'book',
    (source.value->>'chapter')::integer,
    source.value->'sections',
    source.value->>'active_section',
    (source.value->>'updated_at')::timestamptz,
    NULL
  FROM jsonb_array_elements(p_studies) AS source(value);

  GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

  IF v_inserted_count <> 5 THEN
    RAISE EXCEPTION 'The destination did not insert exactly five IBS study records.';
  END IF;

  SELECT count(*)
  INTO v_verified_count
  FROM jsonb_array_elements(p_studies) AS source(value)
  JOIN public.study_records AS destination
    ON destination.user_id = (source.value->>'user_id')::uuid
   AND destination.book = source.value->>'book'
   AND destination.chapter = (source.value->>'chapter')::integer
   AND destination.sections = source.value->'sections'
   AND destination.active_section = source.value->>'active_section'
   AND destination.updated_at = (source.value->>'updated_at')::timestamptz
   AND destination.deleted_at IS NULL;

  IF v_verified_count <> 5 THEN
    RAISE EXCEPTION 'Destination verification failed; the migration transaction has been rolled back.';
  END IF;

  RETURN jsonb_build_object(
    'complete', true,
    'source', 'azure_sql',
    'destination', 'isolated_supabase',
    'recordsChanged', true,
    'recordContentsReturned', false,
    'totals', jsonb_build_object('studies', v_inserted_count, 'sermons', 0, 'total', v_inserted_count),
    'accounts', jsonb_build_array(
      jsonb_build_object('user_id', v_admin_id, 'email', 'ibs-admin@woordvanlewe.co.za', 'studies', 3),
      jsonb_build_object('user_id', v_tester_id, 'email', 'phd-survey@woordvanlewe.co.za', 'studies', 2)
    ),
    'contentAndTimestampMatchCount', v_verified_count
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ibs_preview_migrate_azure_studies(p_studies jsonb)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.ibs_preview_migrate_azure_studies(p_studies);
$function$;

REVOKE ALL ON FUNCTION private.ibs_preview_migrate_azure_studies(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.ibs_preview_migrate_azure_studies(jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.ibs_preview_migrate_azure_studies(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ibs_preview_migrate_azure_studies(jsonb) TO authenticated;
