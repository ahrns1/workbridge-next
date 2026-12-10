-- 지원자 수 함수를 API에 노출되지 않는 private 스키마로 옮긴다(보안 점검기 경고 0028, 0029 해소).
-- 뷰 안에서만 쓰고 /rest/v1/rpc로 부를 수 없게 한다. 뷰가 호출자 권한으로 돌므로 anon에게
-- private 스키마 사용 권한과 이 함수 하나의 실행 권한만 준다(my_role은 여전히 anon이 못 부른다).
-- 모집 중 경계도 지원 정책(now() < recruit_end_at)과 같게 맞춘다.
grant usage on schema private to anon;

create or replace function private.project_applicant_count(p_project_id uuid)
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
revoke execute on function private.project_applicant_count(uuid) from public;
grant execute on function private.project_applicant_count(uuid) to anon, authenticated;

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
  private.project_applicant_count(p.id) as applicant_count,
  pr.name as client_name
from public.projects p
left join public.profiles pr on pr.id = p.client_id;

drop function public.project_applicant_count(uuid);
