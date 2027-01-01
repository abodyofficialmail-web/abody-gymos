-- Museチャットから変更できるLINE文面テンプレート（例: 無料体験予約の自動返信）。
-- 行が無い場合はコード内のデフォルト文面を使う。
-- RLS 有効・ポリシーなし = service role（サーバー）からのみアクセス可能。
create table if not exists public.muse_line_copy_settings (
  key text primary key,
  body text not null,
  updated_at timestamptz not null default now()
);

alter table public.muse_line_copy_settings enable row level security;
