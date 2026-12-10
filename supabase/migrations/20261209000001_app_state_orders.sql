-- 설계 09 문서 4절, 7절. Db 전체를 JSONB 한 행에 둔다.
-- app_state: 브라우저 키로 읽지 못한다(RLS 켬, 정책 없음). Edge Function만 service role로 읽는다.
create table if not exists public.app_state (
  id int primary key check (id = 1),
  version int not null default 0,
  data jsonb,
  clock_offset bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.app_state enable row level security;
revoke all on public.app_state from anon, authenticated;

-- state_signal: 바뀐 버전 숫자만. 로그인한 사람은 읽을 수 있다(Realtime과 폴링).
create table if not exists public.state_signal (
  id int primary key check (id = 1),
  version int not null default 0
);
alter table public.state_signal enable row level security;
revoke all on public.state_signal from anon, authenticated;
grant select on public.state_signal to authenticated;
create policy state_signal_read on public.state_signal for select to authenticated using (true);
insert into public.state_signal (id, version) values (1, 0) on conflict (id) do nothing;

-- orders: 토스 가결제 주문. 브라우저 키로 읽고 쓰지 못한다.
create table if not exists public.orders (
  order_id text primary key,
  contract_id text not null,
  amount int not null check (amount > 0),
  status text not null check (status in ('준비', '완료', '실패', '승인됨-반영 실패')),
  payment_key text unique,
  created_at timestamptz not null default now()
);
create unique index if not exists orders_one_ready_per_contract on public.orders (contract_id) where status = '준비';
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;

-- Realtime: state_signal만 내보낸다.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.state_signal;
  end if;
exception when duplicate_object then null;
end $$;
