-- 2027年の目標アンケート（招待・回答）

CREATE TABLE IF NOT EXISTS public.year_review_2027_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members (id) ON DELETE CASCADE,
  store_id uuid REFERENCES public.stores (id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  line_sent_at timestamptz,
  responded_at timestamptz,
  client_note_id uuid REFERENCES public.client_notes (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS year_review_2027_invites_member_created_idx
  ON public.year_review_2027_invites (member_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.year_review_2027_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_id uuid UNIQUE REFERENCES public.year_review_2027_invites (id) ON DELETE SET NULL,
  member_id uuid NOT NULL UNIQUE REFERENCES public.members (id) ON DELETE CASCADE,
  store_id uuid REFERENCES public.stores (id) ON DELETE SET NULL,
  client_note_id uuid REFERENCES public.client_notes (id) ON DELETE SET NULL,
  q1_change text NOT NULL,
  q2_changes text[] NOT NULL DEFAULT '{}',
  q2_other text,
  q3_goals text[] NOT NULL DEFAULT '{}',
  q3_other text,
  q4_detail text,
  q5_support text[] NOT NULL DEFAULT '{}',
  q5_other text,
  q6_photo_path text,
  q7_photo_note text,
  q8_likes text[] NOT NULL DEFAULT '{}',
  q8_other text,
  q9_improvements text[] NOT NULL DEFAULT '{}',
  q9_other text,
  q10_slots text[] NOT NULL DEFAULT '{}',
  q11_comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS year_review_2027_responses_store_created_idx
  ON public.year_review_2027_responses (store_id, created_at DESC);
