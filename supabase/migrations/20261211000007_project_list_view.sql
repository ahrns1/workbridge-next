-- D2 오전: 프로젝트 목록과 상세에 쓰는 뷰, 지원자 수 함수, 프로젝트 형식 제약 (RFP 3.2.1~3.2.3).

-- 1. 형식 제약: 브라우저가 REST로 직접 넣어도 목록 밖 카테고리와 너무 많은 기술은 막는다.
--    목록은 src/lib/options.ts CATEGORIES와 같다. 바꿀 때 두 곳을 같이 바꾼다.
alter table public.projects
  add constraint projects_category_list check (category in ('웹 개발', '디자인', '영상', '기타')),
  add constraint projects_skills_size check (cardinality(skills) between 1 and 20);

-- 2. 지원자 수: applications는 당사자만 읽으므로, 누구나 볼 수 있는 숫자만 따로 준다.
--    삭제된 프로젝트는 null을 돌려준다. 지원서 내용과 지원자 신원은 주지 않는다.
create or replace function public.project_applicant_count(p_project_id uuid)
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
revoke execute on function public.project_applicant_count(uuid) from public;
grant execute on function public.project_applicant_count(uuid) to anon, authenticated;

-- 3. 목록 뷰: 호출자 권한으로 읽어 projects의 RLS가 그대로 걸린다(security_invoker).
--    phase는 외부 목록에 보이는 모집 단계다. 상태 열은 바꾸지 않고 날짜와 현재 시각으로 계산한다.
--    upcoming(모집 예정), open(모집 중), closed(모집 마감). 거래 단계(계약 대기 이후)와 취소는 모두 closed로 보인다.
create or replace view public.project_list
with (security_invoker = true)
as
select
  p.id, p.client_id, p.title, p.description, p.category, p.skills,
  p.budget_min, p.budget_max, p.duration_days, p.recruit_start_at, p.recruit_end_at,
  p.status, p.created_at, p.updated_at, p.deleted_at,
  case
    when p.status = 'recruiting' and now() < p.recruit_start_at then 'upcoming'
    when p.status = 'recruiting' and now() <= p.recruit_end_at then 'open'
    else 'closed'
  end as phase,
  public.project_applicant_count(p.id) as applicant_count,
  pr.name as client_name
from public.projects p
left join public.profiles pr on pr.id = p.client_id;

revoke all on public.project_list from anon, authenticated;
grant select on public.project_list to anon, authenticated;
