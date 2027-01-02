-- Abody Gymos Phase 1 EBI020 pilot
-- Supabase SQL Editorへ貼って実行する想定。
-- 前提: public.members / public.stores / public.trainers の id が uuid。
-- このSQLは既存テーブルを変更せず、新規テーブルだけを追加する。
-- EBI020の内部IDや連絡先は出力しない。

begin;

-- ============================================================
-- 0. 実行前確認（型とテストアカウント件数）
-- ============================================================
do $$
declare
  v_count integer;
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('members', 'stores', 'trainers')
      and column_name = 'id'
      and data_type <> 'uuid'
  ) then
    raise exception 'members/stores/trainers.id is not uuid. Stop and re-check schema.';
  end if;

  if (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('members', 'stores', 'trainers')
      and column_name = 'id'
      and data_type = 'uuid'
  ) <> 3 then
    raise exception 'members/stores/trainers.id uuid columns were not all found. Stop and re-check schema.';
  end if;

  select count(*) into v_count
  from public.members
  where upper(regexp_replace(member_code, '[\s_-]', '', 'g')) = 'EBI020';

  if v_count <> 1 then
    raise exception 'EBI020 member_code count is %, expected exactly 1. Stop.', v_count;
  end if;
end $$;

-- ============================================================
-- 1. 相談スレッド
-- ============================================================
create table if not exists public.support_threads (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  store_id uuid null references public.stores (id) on delete set null,
  assigned_trainer_id uuid null references public.trainers (id) on delete set null,
  source text not null default 'pwa' check (source in ('pwa')),
  status text not null default 'waiting_staff'
    check (status in ('waiting_staff', 'waiting_member', 'resolved')),
  category text not null default 'other'
    check (category in ('general', 'reservation', 'karte', 'body', 'meal', 'payment', 'other')),
  priority text not null default 'normal'
    check (priority in ('normal', 'high')),
  subject text null check (subject is null or char_length(subject) between 1 and 120),
  last_message_at timestamptz not null default now(),
  last_member_message_at timestamptz null,
  last_staff_message_at timestamptz null,
  member_last_read_at timestamptz null,
  staff_last_read_at timestamptz null,
  first_response_at timestamptz null,
  resolved_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_threads_member_last_message_idx
  on public.support_threads (member_id, last_message_at desc);

create index if not exists support_threads_status_last_message_idx
  on public.support_threads (status, last_message_at desc);

create index if not exists support_threads_store_status_idx
  on public.support_threads (store_id, status, last_message_at desc);

create index if not exists support_threads_assigned_status_idx
  on public.support_threads (assigned_trainer_id, status, last_message_at desc);

-- ============================================================
-- 2. 相談メッセージ（フェーズ1はテキストのみ）
-- ============================================================
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.support_threads (id) on delete cascade,
  sender_type text not null check (sender_type in ('member', 'staff', 'system')),
  sender_trainer_id uuid null references public.trainers (id) on delete set null,
  sender_label text null check (sender_label is null or char_length(sender_label) between 1 and 80),
  body text not null check (char_length(body) between 1 and 4000),
  client_message_id uuid null,
  created_at timestamptz not null default now()
);

create unique index if not exists support_messages_thread_client_message_uidx
  on public.support_messages (thread_id, client_message_id)
  where client_message_id is not null;

create index if not exists support_messages_thread_created_idx
  on public.support_messages (thread_id, created_at);

-- ============================================================
-- 3. AI分類・要約・返信案（会員へ直接送らない）
-- ============================================================
create table if not exists public.support_ai_runs (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.support_threads (id) on delete cascade,
  trigger_message_id uuid null references public.support_messages (id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'failed')),
  category text null
    check (category is null or category in ('general', 'reservation', 'karte', 'body', 'meal', 'payment', 'other')),
  priority text null check (priority is null or priority in ('normal', 'high')),
  summary text null check (summary is null or char_length(summary) between 1 and 1000),
  draft_reply text null check (draft_reply is null or char_length(draft_reply) between 1 and 4000),
  confidence numeric(4, 3) null check (confidence is null or (confidence >= 0 and confidence <= 1)),
  model text null,
  prompt_version text not null default 'phase1-v1',
  input_hash text null,
  error_code text null,
  staff_rating smallint null check (staff_rating is null or staff_rating in (-1, 1)),
  staff_feedback text null check (staff_feedback is null or char_length(staff_feedback) between 1 and 1000),
  final_message_id uuid null references public.support_messages (id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz null
);

create index if not exists support_ai_runs_thread_created_idx
  on public.support_ai_runs (thread_id, created_at desc);

create index if not exists support_ai_runs_status_created_idx
  on public.support_ai_runs (status, created_at desc);

-- ============================================================
-- 4. Web Push購読
-- endpoint / p256dh / auth は秘密情報に準じて扱い、画面・ログへ出さない。
-- ============================================================
create table if not exists public.member_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  endpoint text not null check (char_length(endpoint) between 1 and 4096),
  endpoint_hash text not null unique check (char_length(endpoint_hash) between 32 and 128),
  p256dh text not null check (char_length(p256dh) between 1 and 512),
  auth text not null check (char_length(auth) between 1 and 512),
  user_agent text null check (user_agent is null or char_length(user_agent) <= 512),
  platform text null check (platform is null or platform in ('ios', 'android', 'desktop', 'unknown')),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists member_push_subscriptions_member_active_idx
  on public.member_push_subscriptions (member_id, revoked_at, last_seen_at desc);

-- ============================================================
-- 5. PWA通知設定
-- 既存LINE設定（members.reservation_reminder_line_enabled 等）は変更しない。
-- ============================================================
create table if not exists public.member_notification_preferences (
  member_id uuid primary key references public.members (id) on delete cascade,
  support_reply_enabled boolean not null default true,
  reservation_enabled boolean not null default false,
  karte_enabled boolean not null default false,
  weight_enabled boolean not null default false,
  meal_enabled boolean not null default false,
  important_enabled boolean not null default true,
  quiet_start time null,
  quiet_end time null,
  max_per_week integer not null default 7 check (max_per_week between 0 and 50),
  timezone text not null default 'Asia/Tokyo',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (quiet_start is null and quiet_end is null)
    or (quiet_start is not null and quiet_end is not null)
  )
);

-- ============================================================
-- 6. 通知イベントと配信結果
-- ============================================================
create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  category text not null
    check (category in ('support_reply', 'reservation', 'karte', 'weight', 'meal', 'important', 'test')),
  dedupe_key text not null unique check (char_length(dedupe_key) between 1 and 200),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 500),
  deep_link text not null default '/member'
    check (deep_link like '/%' and deep_link not like '//%'),
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'partial', 'failed', 'skipped')),
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz null,
  opened_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notification_events_member_created_idx
  on public.notification_events (member_id, created_at desc);

create index if not exists notification_events_status_scheduled_idx
  on public.notification_events (status, scheduled_at);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.notification_events (id) on delete cascade,
  subscription_id uuid null references public.member_push_subscriptions (id) on delete set null,
  channel text not null default 'pwa' check (channel in ('pwa')),
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'skipped')),
  error_code text null check (error_code is null or char_length(error_code) <= 120),
  attempted_at timestamptz null,
  created_at timestamptz not null default now()
);

create unique index if not exists notification_deliveries_event_subscription_uidx
  on public.notification_deliveries (event_id, subscription_id)
  where subscription_id is not null;

create index if not exists notification_deliveries_event_idx
  on public.notification_deliveries (event_id, created_at);

-- ============================================================
-- 7. RLSと権限
-- ポリシーを作らない。anon/authenticatedからは直接読めず、
-- サーバー側service role経由だけを想定する。
-- ============================================================
alter table public.support_threads enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_ai_runs enable row level security;
alter table public.member_push_subscriptions enable row level security;
alter table public.member_notification_preferences enable row level security;
alter table public.notification_events enable row level security;
alter table public.notification_deliveries enable row level security;

revoke all on table
  public.support_threads,
  public.support_messages,
  public.support_ai_runs,
  public.member_push_subscriptions,
  public.member_notification_preferences,
  public.notification_events,
  public.notification_deliveries
from anon, authenticated;

grant select, insert, update, delete on table
  public.support_threads,
  public.support_messages,
  public.support_ai_runs,
  public.member_push_subscriptions,
  public.member_notification_preferences,
  public.notification_events,
  public.notification_deliveries
to service_role;

comment on table public.support_threads is
  'Phase 1 PWA support threads. Pilot access is restricted in application code.';
comment on table public.support_messages is
  'Phase 1 PWA support messages. Text only; no attachments.';
comment on table public.support_ai_runs is
  'AI classification, summary and draft replies for staff only. Never sent directly to members.';
comment on table public.member_push_subscriptions is
  'Web Push subscriptions. Endpoint and keys are secret-equivalent.';
comment on table public.member_notification_preferences is
  'PWA notification preferences. Existing LINE reminder settings remain separate.';
comment on table public.notification_events is
  'PWA notification events with dedupe keys.';
comment on table public.notification_deliveries is
  'Per-subscription Web Push delivery results.';

commit;

-- ============================================================
-- 8. 実行後確認（個人情報は出さない）
-- ============================================================
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'support_threads',
    'support_messages',
    'support_ai_runs',
    'member_push_subscriptions',
    'member_notification_preferences',
    'notification_events',
    'notification_deliveries'
  )
order by c.relname;

select
  table_name,
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'support_threads',
    'support_messages',
    'support_ai_runs',
    'member_push_subscriptions',
    'member_notification_preferences',
    'notification_events',
    'notification_deliveries'
  )
order by table_name, ordinal_position;

select
  (select count(*) from public.support_threads) as support_threads_count,
  (select count(*) from public.support_messages) as support_messages_count,
  (select count(*) from public.support_ai_runs) as support_ai_runs_count,
  (select count(*) from public.member_push_subscriptions) as push_subscriptions_count,
  (select count(*) from public.member_notification_preferences) as notification_preferences_count,
  (select count(*) from public.notification_events) as notification_events_count,
  (select count(*) from public.notification_deliveries) as notification_deliveries_count;

-- ============================================================
-- ロールバック（必要な時だけ、コメントを外して別途実行）
-- テストデータも消えるため、実行前に件数と必要性を確認すること。
-- ============================================================
-- begin;
-- drop table if exists public.notification_deliveries;
-- drop table if exists public.notification_events;
-- drop table if exists public.member_notification_preferences;
-- drop table if exists public.member_push_subscriptions;
-- drop table if exists public.support_ai_runs;
-- drop table if exists public.support_messages;
-- drop table if exists public.support_threads;
-- commit;
