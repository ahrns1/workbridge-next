-- 자동 보안 검토(2026-12-11) 반영: security definer 함수 안의 current_user는 함수 소유자라서
-- 20261211000005의 "계약 뒤 내용 잠금"이 한 번도 걸리지 않았다. 호출자 역할을 JWT claims에서 읽는다.
create or replace function public.projects_guard_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status not in ('recruiting', 'closed')
     and (new.title, new.description, new.category, new.skills, new.budget_min, new.budget_max, new.duration_days,
          new.recruit_start_at, new.recruit_end_at, new.deleted_at)
         is distinct from
         (old.title, old.description, old.category, old.skills, old.budget_min, old.budget_max, old.duration_days,
          old.recruit_start_at, old.recruit_end_at, old.deleted_at)
     and coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') in ('anon', 'authenticated') then
    raise exception 'project content is locked after a contract starts' using errcode = 'check_violation';
  end if;
  if (new.budget_min, new.budget_max, new.recruit_start_at, new.recruit_end_at)
     is distinct from (old.budget_min, old.budget_max, old.recruit_start_at, old.recruit_end_at)
     and exists (select 1 from public.applications a where a.project_id = old.id) then
    raise exception 'budget and schedule are locked after the first application' using errcode = 'check_violation';
  end if;
  if new.deleted_at is not null and old.deleted_at is null and old.status not in ('recruiting', 'closed') then
    raise exception 'project can be deleted only before a contract' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.projects_guard_update() from public, anon, authenticated;
