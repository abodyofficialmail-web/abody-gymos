-- Muse 専用 API（POST /api/muse/line-messages）の冪等性・監査ログ。
-- 本文は line_chat_messages 側に保存されるため、ここにはハッシュと文字数だけ残す。
-- RLS 有効・ポリシーなし = service role（サーバー）からのみアクセス可能。
create table if not exists public.muse_line_message_logs (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  member_id uuid references public.members (id) on delete set null,
  member_code text,
  purpose text,
  text_hash text not null,
  text_length integer not null,
  status text not null check (status in ('pending', 'sent', 'failed')),
  channel_key text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists muse_line_message_logs_member_created_idx
  on public.muse_line_message_logs (member_id, created_at desc);

create index if not exists muse_line_message_logs_created_idx
  on public.muse_line_message_logs (created_at desc);

alter table public.muse_line_message_logs enable row level security;
