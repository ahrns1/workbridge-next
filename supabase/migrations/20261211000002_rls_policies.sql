-- 워크브릿지 새 구조: 표별 RLS 정책, 열 권한, profiles 자동 생성.
-- 원칙: 브라우저(anon, authenticated)는 정책과 열 권한이 허락한 것만 한다.
-- 상태 전환(수락, 거절, 마감, 계약, 결제, 알림 만들기)은 뒤 단계의 서버 함수와 Route Handler가 한다.

-- 도우미: 로그인한 사용자의 역할. 정책 안에서 profiles를 다시 읽을 때 쓴다.
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid()) and deleted_at is null;
$$;
revoke execute on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

-- 1. profiles --------------------------------------------------------------
-- 공개 프로필은 누구나 본다. email 열은 브라우저에 주지 않는다(본인 이메일은 세션에서 읽는다).
revoke all on public.profiles from anon, authenticated;
grant select (id, role, name, avatar_url, bio, company_name, business_field, business_field_etc, website_url,
              categories, skills, career_years, hourly_rate, portfolio_url, created_at)
  on public.profiles to anon, authenticated;
grant update (role, name, avatar_url, bio, company_name, business_field, business_field_etc, website_url,
              categories, skills, career_years, hourly_rate, portfolio_url)
  on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to anon, authenticated
  using (deleted_at is null or id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 역할은 처음 한 번만 정한다.
create or replace function public.profiles_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role is not null and new.role is distinct from old.role then
    raise exception 'role cannot be changed once selected' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.profiles_guard_update() from public, anon, authenticated;
create trigger profiles_guard_update before update on public.profiles
  for each row execute function public.profiles_guard_update();

-- 가입하면 profiles 행을 만든다(이메일 가입과 Google 로그인 모두).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name, avatar_url)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 50),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 이미 있는 계정(시험 계정)도 profiles 행을 만든다. 역할은 비워 두고 최초 역할 선택에서 정한다.
insert into public.profiles (id, email, name)
select u.id, u.email, left(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', ''), 50)
from auth.users u
on conflict (id) do nothing;

-- 2. projects --------------------------------------------------------------
revoke all on public.projects from anon, authenticated;
grant select on public.projects to anon, authenticated;
grant insert (client_id, title, description, category, skills, budget_min, budget_max, duration_days,
              recruit_start_at, recruit_end_at)
  on public.projects to authenticated;
grant update (title, description, category, skills, budget_min, budget_max, duration_days,
              recruit_start_at, recruit_end_at, deleted_at)
  on public.projects to authenticated;

create policy projects_select on public.projects for select to anon, authenticated
  using (deleted_at is null or client_id = (select auth.uid()));
create policy projects_insert_client on public.projects for insert to authenticated
  with check (client_id = (select auth.uid()) and public.my_role() = 'client');
create policy projects_update_own on public.projects for update to authenticated
  using (client_id = (select auth.uid()) and deleted_at is null)
  with check (client_id = (select auth.uid()));

-- 지원자가 있으면 예산과 마감일을 바꾸지 못한다. 삭제(소프트)는 계약 전 단계에서만 한다.
create or replace function public.projects_guard_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.budget_min, new.budget_max, new.recruit_end_at) is distinct from (old.budget_min, old.budget_max, old.recruit_end_at)
     and exists (select 1 from public.applications a where a.project_id = old.id) then
    raise exception 'budget and deadline are locked after the first application' using errcode = 'check_violation';
  end if;
  if new.deleted_at is not null and old.deleted_at is null and old.status not in ('recruiting', 'closed') then
    raise exception 'project can be deleted only before a contract' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.projects_guard_update() from public, anon, authenticated;
create trigger projects_guard_update before update on public.projects
  for each row execute function public.projects_guard_update();

-- 3. applications ----------------------------------------------------------
-- 지원자 본인과 그 프로젝트의 의뢰인만 본다. 프리랜서만, 모집 중인 남의 프로젝트에만 지원한다.
revoke all on public.applications from anon, authenticated;
grant select on public.applications to authenticated;
grant insert (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days)
  on public.applications to authenticated;

create policy applications_select_party on public.applications for select to authenticated
  using (
    freelancer_id = (select auth.uid())
    or exists (select 1 from public.projects p where p.id = project_id and p.client_id = (select auth.uid()))
  );
create policy applications_insert_freelancer on public.applications for insert to authenticated
  with check (
    freelancer_id = (select auth.uid())
    and public.my_role() = 'freelancer'
    and exists (
      select 1 from public.projects p
      where p.id = project_id
        and p.deleted_at is null
        and p.status = 'recruiting'
        and now() >= p.recruit_start_at and now() < p.recruit_end_at
        and p.client_id <> (select auth.uid())
    )
  );

-- 4. contracts -------------------------------------------------------------
-- 양 당사자만 본다. 만들기와 서명과 상태 전환은 서버 함수가 한다(D3).
revoke all on public.contracts from anon, authenticated;
grant select on public.contracts to authenticated;
create policy contracts_select_party on public.contracts for select to authenticated
  using (client_id = (select auth.uid()) or freelancer_id = (select auth.uid()));

-- 5. payments --------------------------------------------------------------
-- 결제한 사람과 계약 당사자만 본다. 쓰기는 서버(토스 승인 Route Handler)만 한다.
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
create policy payments_select_party on public.payments for select to authenticated
  using (
    payer_id = (select auth.uid())
    or exists (
      select 1 from public.contracts c
      where c.id = contract_id
        and (c.client_id = (select auth.uid()) or c.freelancer_id = (select auth.uid()))
    )
  );

-- 6. reviews ---------------------------------------------------------------
-- 공개 프로필에 보이므로 누구나 읽는다. 완료된 계약의 당사자가 상대에게 한 번만 쓴다. 수정과 삭제는 없다.
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
grant insert (contract_id, reviewer_id, reviewee_id, rating, content, tags) on public.reviews to authenticated;
create policy reviews_select on public.reviews for select to anon, authenticated using (true);
create policy reviews_insert_party on public.reviews for insert to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and exists (
      select 1 from public.contracts c
      where c.id = contract_id
        and c.status = 'completed'
        and (
          (c.client_id = (select auth.uid()) and c.freelancer_id = reviewee_id)
          or (c.freelancer_id = (select auth.uid()) and c.client_id = reviewee_id)
        )
    )
  );

-- 7. notifications ---------------------------------------------------------
-- 받는 사람 본인만 읽고, 읽음 시각만 바꾼다.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 8. bookmarks -------------------------------------------------------------
revoke all on public.bookmarks from anon, authenticated;
grant select, delete on public.bookmarks to authenticated;
grant insert (user_id, project_id) on public.bookmarks to authenticated;
create policy bookmarks_select_own on public.bookmarks for select to authenticated
  using (user_id = (select auth.uid()));
create policy bookmarks_insert_own on public.bookmarks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy bookmarks_delete_own on public.bookmarks for delete to authenticated
  using (user_id = (select auth.uid()));
