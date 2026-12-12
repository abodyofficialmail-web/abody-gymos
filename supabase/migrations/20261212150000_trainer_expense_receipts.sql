-- トレーナー経費の領収書。追加時は写真必須。
ALTER TABLE public.trainer_expenses
  ADD COLUMN IF NOT EXISTS receipt_path text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'trainer-expense-receipts',
  'trainer-expense-receipts',
  false,
  2097152,
  ARRAY['image/jpeg']
)
ON CONFLICT (id) DO NOTHING;
