-- =====================================================================
-- PMI — Supabase スキーマ
-- 既存の宮工房 Supabase プロジェクトに追記する
-- Supabase ダッシュボード → SQL Editor に全文を貼り付けて「Run」
-- 何度実行しても安全（IF NOT EXISTS で保護）
-- =====================================================================

-- =====================================================================
-- 1. 日次バッチ（ルーチンが毎日書き込む）
-- =====================================================================
create table if not exists public.pmi_batches (
  id         bigserial primary key,
  date       text        not null unique,  -- "YYYY-MM-DD"
  properties jsonb       not null default '[]',
  created_at timestamptz not null default now()
);
alter table public.pmi_batches enable row level security;

-- 誰でも読める（今日の事例一覧）
create policy "pmi_batches_select" on public.pmi_batches
  for select using (true);

-- 誰でも挿入できる（ルーチンが ANON キーで書き込む）
create policy "pmi_batches_insert" on public.pmi_batches
  for insert with check (true);

-- 同じ date の行を上書き更新できる
create policy "pmi_batches_update" on public.pmi_batches
  for update using (true);

-- =====================================================================
-- 2. コレクション（ユーザーのお気に入り）
-- =====================================================================
create table if not exists public.pmi_hearts (
  id           bigserial   primary key,
  user_id      uuid        not null references auth.users(id) on delete cascade,
  property_url text        not null,
  snapshot     jsonb       not null default '{}',  -- 保存時点の物件情報
  created_at   timestamptz not null default now(),
  unique(user_id, property_url)
);
alter table public.pmi_hearts enable row level security;

create policy "pmi_hearts_own" on public.pmi_hearts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- =====================================================================
-- 3. 感想メモ（ユーザーのコメント）
-- =====================================================================
create table if not exists public.pmi_notes (
  id           bigserial   primary key,
  user_id      uuid        not null references auth.users(id) on delete cascade,
  property_url text        not null,
  body         text        not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique(user_id, property_url)
);
alter table public.pmi_notes enable row level security;

create policy "pmi_notes_own" on public.pmi_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- updated_at を自動更新するトリガー
create or replace function public.pmi_set_updated_at()
  returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

drop trigger if exists pmi_notes_updated_at on public.pmi_notes;
create trigger pmi_notes_updated_at
  before update on public.pmi_notes
  for each row execute function public.pmi_set_updated_at();
