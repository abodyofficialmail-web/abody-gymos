-- 招待限定シフト（案内した会員だけが予約できる追加枠）の識別用。
-- booking_visibility = 'invite' のシフトは通常の予約画面に出さない。
alter table public.trainer_shifts
  add column if not exists booking_visibility text;
