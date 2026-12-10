-- 비판적 사고 검수(2026-12-11) 반영: 마이그레이션 8에서 anon에게 private 스키마 사용 권한을 주었다.
-- 그러면 앞으로 private에 만드는 함수가 PostgreSQL 기본값(PUBLIC 실행 권한) 때문에 anon에게 열린다.
-- 스키마별 기본 권한으로는 이 전역 기본값을 뺄 수 없다(되돌림 시험으로 확인). 그래서 anon이 쓰는 함수 하나만
-- 별도 스키마 pubcalc(API에 노출하지 않음)로 옮기고, anon의 private 사용 권한은 다시 뺀다.
create schema if not exists pubcalc;
revoke all on schema pubcalc from public;
grant usage on schema pubcalc to anon, authenticated;

create or replace function pubcalc.project_applicant_count(p_project_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.projects p where p.id = p_project_id and p.deleted_at is null)
    then (select count(*)::integer from public.applications a where a.project_id = p_project_id)
  end;
$$;
revoke execute on function pubcalc.project_applicant_count(uuid) from public;
grant execute on function pubcalc.project_applicant_count(uuid) to anon, authenticated;

create or replace view public.project_list
with (security_invoker = true)
as
select
  p.id, p.client_id, p.title, p.description, p.category, p.skills,
  p.budget_min, p.budget_max, p.duration_days, p.recruit_start_at, p.recruit_end_at,
  p.status, p.created_at, p.updated_at, p.deleted_at,
  case
    when p.status = 'recruiting' and now() < p.recruit_start_at then 'upcoming'
    when p.status = 'recruiting' and now() < p.recruit_end_at then 'open'
    else 'closed'
  end as phase,
  pubcalc.project_applicant_count(p.id) as applicant_count,
  pr.name as client_name
from public.projects p
left join public.profiles pr on pr.id = p.client_id;

drop function private.project_applicant_count(uuid);
revoke usage on schema private from anon;
