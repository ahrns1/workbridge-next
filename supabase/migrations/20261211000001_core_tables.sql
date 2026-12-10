-- 워크브릿지 새 구조: 엔티티 표 8개 (RFP 4절).
-- 기존 표(app_state, state_signal, orders)는 예비 제출안이 쓰므로 건드리지 않는다.
-- 모든 표는 만들자마자 RLS를 켠다. 정책은 20261211000002_rls_policies.sql에 있다.

-- 공통: updated_at 자동 갱신
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. profiles: auth.users와 1:1. 역할은 최초 선택 전까지 null이다.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text check (role in ('client', 'freelancer')),
  name text not null default '' check (char_length(name) <= 50),
  email text,
  avatar_url text,
  bio text check (char_length(bio) <= 2000),
  -- 의뢰인 프로필
  company_name text check (char_length(company_name) <= 100),
  business_field text,
  business_field_etc text check (char_length(business_field_etc) <= 100),
  website_url text,
  -- 프리랜서 프로필
  categories text[] not null default '{}',
  skills text[] not null default '{}',
  career_years integer check (career_years between 0 and 60),
  hourly_rate integer check (hourly_rate >= 0),
  portfolio_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.profiles enable row level security;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. projects: 모집 단계(recruiting, closed)와 거래 단계(contract_pending, in_progress, completed, cancelled).
-- 모집 예정, 모집 중, 모집 마감 표시는 recruit_start_at, recruit_end_at과 현재 시각으로 계산한다(D2 뷰).
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id),
  title text not null check (char_length(title) between 1 and 100),
  description text not null check (char_length(description) between 1 and 5000),
  category text not null,
  skills text[] not null default '{}',
  budget_min integer not null check (budget_min >= 0),
  budget_max integer not null,
  duration_days integer not null check (duration_days between 1 and 365),
  recruit_start_at timestamptz not null default now(),
  recruit_end_at timestamptz not null,
  status text not null default 'recruiting'
    check (status in ('recruiting', 'closed', 'contract_pending', 'in_progress', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (budget_max >= budget_min),
  check (recruit_end_at > recruit_start_at)
);
alter table public.projects enable row level security;
create index projects_client_id_idx on public.projects (client_id);
create index projects_list_idx on public.projects (status, recruit_end_at) where deleted_at is null;
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

-- 3. applications: 프로젝트마다 한 사람 한 번(중복 지원 방지).
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  freelancer_id uuid not null references public.profiles (id),
  cover_letter text not null check (char_length(cover_letter) between 1 and 3000),
  proposed_amount integer not null check (proposed_amount >= 0),
  proposed_days integer not null check (proposed_days between 1 and 365),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'auto_rejected', 'deadline_rejected')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, freelancer_id)
);
alter table public.applications enable row level security;
create index applications_freelancer_id_idx on public.applications (freelancer_id);
create trigger applications_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

-- 4. contracts: 수락한 지원 하나에 계약 하나. 금액 거부나 취소 뒤에는 같은 프로젝트에 새 계약이 생길 수 있다.
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  application_id uuid not null unique references public.applications (id),
  client_id uuid not null references public.profiles (id),
  freelancer_id uuid not null references public.profiles (id),
  agreed_amount integer check (agreed_amount > 0),
  duration_days integer check (duration_days between 1 and 365),
  status text not null default 'amount_proposed'
    check (status in ('amount_proposed', 'amount_declined', 'awaiting_signature', 'awaiting_payment',
                      'in_progress', 'delivery_requested', 'completed', 'cancelled')),
  client_signed_at timestamptz,
  freelancer_signed_at timestamptz,
  delivery_requested_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (client_id <> freelancer_id)
);
alter table public.contracts enable row level security;
-- 진행 중인 계약은 프로젝트마다 하나뿐이다.
create unique index contracts_one_active_per_project
  on public.contracts (project_id) where status not in ('amount_declined', 'cancelled');
create index contracts_freelancer_id_idx on public.contracts (freelancer_id);
create index contracts_client_id_idx on public.contracts (client_id);
create trigger contracts_updated_at before update on public.contracts
  for each row execute function public.set_updated_at();

-- 5. payments: 토스 결제. order_id로 같은 승인을 두 번 처리하지 않는다. 금액은 서버가 계약 금액과 대조한다.
-- 에스크로: 승인 뒤 held, 완료 승인 때 수수료 10%를 빼고 released.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts (id),
  payer_id uuid not null references public.profiles (id),
  order_id text not null unique,
  payment_key text unique,
  amount integer not null check (amount > 0),
  status text not null default 'ready' check (status in ('ready', 'done', 'failed', 'cancelled')),
  escrow_status text not null default 'none' check (escrow_status in ('none', 'held', 'released', 'refunded')),
  fee_amount integer check (fee_amount >= 0),
  payout_amount integer check (payout_amount >= 0),
  approved_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.payments enable row level security;
create index payments_contract_id_idx on public.payments (contract_id);
create index payments_payer_id_idx on public.payments (payer_id);
create trigger payments_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

-- 6. reviews: 완료된 계약에서 당사자마다 한 번. 수정하지 않는다.
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts (id),
  reviewer_id uuid not null references public.profiles (id),
  reviewee_id uuid not null references public.profiles (id),
  rating smallint not null check (rating between 1 and 5),
  content text not null check (char_length(content) between 1 and 2000),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (contract_id, reviewer_id),
  check (reviewer_id <> reviewee_id)
);
alter table public.reviews enable row level security;
create index reviews_reviewee_id_idx on public.reviews (reviewee_id);

-- 7. notifications: 받는 사람 본인만 읽는다. 만드는 일은 서버 함수가 한다.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('application_received', 'application_accepted', 'application_auto_rejected',
                                     'application_rejected', 'project_closed')),
  project_id uuid references public.projects (id),
  application_id uuid references public.applications (id),
  link text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
create index notifications_user_unread_idx on public.notifications (user_id, created_at desc);

-- 8. bookmarks: 사용자와 프로젝트 쌍마다 하나.
create table public.bookmarks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id),
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);
alter table public.bookmarks enable row level security;
create index bookmarks_project_id_idx on public.bookmarks (project_id);
