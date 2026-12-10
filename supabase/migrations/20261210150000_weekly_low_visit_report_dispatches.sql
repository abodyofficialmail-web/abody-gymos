-- 毎月8日・15日・22日の来店フォロー（トレーナーグループ）の重複送信防止
CREATE TABLE IF NOT EXISTS public.weekly_low_visit_report_dispatches (
  dispatch_key text PRIMARY KEY,
  sent_at timestamptz NOT NULL DEFAULT now()
);
