-- 2026-12-11 비판적 사고 검수 반영 (마이그레이션 10 보강).
--
-- 1. 지원 insert와 수락, 마감의 경합: 지원 insert의 RLS는 읽기 시점에 판정한다. 수락이나 마감이 프로젝트 행을
--    잠근 사이에 들어온 지원은 FK 검사에서 기다렸다가, 수락이 끝난 뒤에도 그대로 들어간다. 그러면 계약 대기나
--    마감된 프로젝트에 대기 지원이 새로 생기고 자동 거절을 받지 못한다. insert 전 트리거가 프로젝트 행을
--    for share로 잡고(수락, 마감의 for update와 서로 기다림) 최신 상태를 다시 검사한다.
-- 2. 자동 마감 격리: close_expired가 프로젝트 하나에서 오류를 내면 전체가 되돌려지고 매분 같은 곳에서 다시 실패한다.
--    프로젝트마다 예외를 따로 잡고 경고 로그를 남긴다.
-- 3. 소프트 삭제: 모집 중인 프로젝트를 지우면 대기 지원을 바로 마감 거절하고 지원자에게 알린다.
--    (전에는 마감일까지 "검토 대기"로 남았다.)
--
-- 감싸기 함수 메모(마이그레이션 10): public.decide_application과 public.close_project는 security invoker라
-- 보안 점검기 경고 0029가 나오지 않는다. 경고를 없애려는 것이 목적이 아니다. 서버 함수가 사용자 세션으로
-- 부르려면 API 노출 스키마에 함수가 있어야 하고, 실제 처리 함수는 노출하지 않는 workflow에 두려는 것이다.
-- 로그인한 누구나 /rest/v1/rpc로 부를 수 있다는 점은 public definer 함수와 같다. 보안 경계는 workflow 함수 안의
-- auth.uid() 소유자 검사다.

-- 1. 지원 insert 전 재검사
create or replace function workflow.before_application_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
begin
  select * into v_project from public.projects p where p.id = new.project_id for share;
  if v_project.id is null
     or v_project.deleted_at is not null
     or v_project.status <> 'recruiting'
     or now() < v_project.recruit_start_at
     or now() >= v_project.recruit_end_at then
    raise exception 'project is not recruiting' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function workflow.before_application_insert() from public, anon, authenticated;
create trigger applications_recheck_project before insert on public.applications
  for each row execute function workflow.before_application_insert();

-- 2. 자동 마감: 프로젝트마다 격리
create or replace function workflow.close_expired()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  n integer := 0;
begin
  for v_id in
    select p.id from public.projects p
     where p.status = 'recruiting' and now() >= p.recruit_end_at
     order by p.id
     for update skip locked
  loop
    begin
      n := n + workflow.close_locked_project(v_id);
    exception when others then
      raise warning 'close_expired failed for project %: % %', v_id, sqlstate, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke execute on function workflow.close_expired() from public, anon, authenticated;

-- 3. 소프트 삭제 때 대기 지원 마감
create or replace function workflow.on_project_soft_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform workflow.close_locked_project(new.id);
  return null;
end;
$$;
revoke execute on function workflow.on_project_soft_delete() from public, anon, authenticated;
create trigger projects_close_on_soft_delete after update of deleted_at on public.projects
  for each row
  when (old.deleted_at is null and new.deleted_at is not null and old.status = 'recruiting')
  execute function workflow.on_project_soft_delete();
