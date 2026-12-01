-- 毎月27日のトレーナー共有レポートの重複送信防止
CREATE TABLE IF NOT EXISTS public.trainer_share_report_dispatches (
  year_month text PRIMARY KEY,
  sent_at timestamptz NOT NULL DEFAULT now()
);
