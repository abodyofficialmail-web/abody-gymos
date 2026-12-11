-- 公式LINEの1対1トーク。Cursorから会員のやり取りと写真を読むための保存先。
create table if not exists public.line_chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_key text not null,
  line_user_id text not null,
  direction text not null check (direction in ('in', 'out')),
  message_type text not null,
  body text,
  line_message_id text,
  media_path text,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists line_chat_messages_line_message_id_uidx
  on public.line_chat_messages (line_message_id)
  where line_message_id is not null;

create index if not exists line_chat_messages_user_sent_idx
  on public.line_chat_messages (line_user_id, sent_at);

alter table public.line_chat_messages enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'line-chat-media',
  'line-chat-media',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;
