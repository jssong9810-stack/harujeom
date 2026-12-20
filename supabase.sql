-- Supabase SQL Editor에서 한 번 실행하세요.
create table if not exists public.harujeom_state (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.harujeom_state enable row level security;

-- 정적 페이지에서 anon key로 읽고 쓰기 위한 정책입니다.
-- 링크를 아는 사람이 접근할 수 있으므로, 민감한 기록용으로는 적합하지 않습니다.
drop policy if exists "harujeom anon read" on public.harujeom_state;
drop policy if exists "harujeom anon insert" on public.harujeom_state;
drop policy if exists "harujeom anon update" on public.harujeom_state;

create policy "harujeom anon read"
  on public.harujeom_state for select
  to anon using (true);

create policy "harujeom anon insert"
  on public.harujeom_state for insert
  to anon with check (true);

create policy "harujeom anon update"
  on public.harujeom_state for update
  to anon using (true) with check (true);

insert into public.harujeom_state (id, data)
values ('main', '{}'::jsonb)
on conflict (id) do nothing;
