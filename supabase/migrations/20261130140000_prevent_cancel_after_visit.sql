-- 来店した予約を、あとからキャンセルして来店回数から消せないようにする。
-- 昨日以前の開始済みはキャンセルできない。当日でもトレーニングカルテがある日はキャンセルできない。
-- 未来店・当日キャンセル（カルテなしの当日）はこれまでどおり。

CREATE OR REPLACE FUNCTION public.prevent_cancel_after_visit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  session_date date;
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM 'cancelled' OR OLD.status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  session_date := (OLD.start_at AT TIME ZONE 'Asia/Tokyo')::date;

  IF session_date < (now() AT TIME ZONE 'Asia/Tokyo')::date THEN
    RAISE EXCEPTION '開始日を過ぎた予約はキャンセルできません'
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.member_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.client_notes AS n
    WHERE n.member_id = OLD.member_id
      AND n.date = session_date
      AND COALESCE(n.content, '') LIKE '%【本日のトレーニング内容】%'
      AND COALESCE(n.content, '') NOT LIKE '%【予約消化】%'
  ) THEN
    RAISE EXCEPTION '来店の記録がある予約はキャンセルできません'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reservations_prevent_cancel_after_visit ON public.reservations;
CREATE TRIGGER reservations_prevent_cancel_after_visit
  BEFORE UPDATE OF status ON public.reservations
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_cancel_after_visit();
