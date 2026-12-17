-- 会員ごとの月間来店目標。契約コマの上限とは別。
-- null は未設定。月が変わっても同じ数字を使い、変えるまで残す。
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS lab_visit_goal smallint;

COMMENT ON COLUMN public.members.lab_visit_goal IS
  '会員ごとの月間来店目標。契約コマの上限とは別。null は未設定。1〜31。月が変わっても同じ数字を使い、変えるまで残す。';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'members_lab_visit_goal_range'
  ) THEN
    ALTER TABLE public.members
      ADD CONSTRAINT members_lab_visit_goal_range
      CHECK (lab_visit_goal IS NULL OR (lab_visit_goal >= 1 AND lab_visit_goal <= 31));
  END IF;
END $$;
