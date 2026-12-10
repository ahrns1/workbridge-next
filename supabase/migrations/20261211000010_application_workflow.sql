-- D2 오후: 지원 처리와 알림 5종 (RFP 3.2.4, 3.3.1).
-- 수락, 직접 거절, 수락 때 나머지 대기 지원 자동 거절, 모집 마감 때 미처리 지원 일괄 거절, 알림 생성을
-- 한 스키마(workflow)의 함수들이 한 트랜잭션 안에서 처리한다.
--
-- 노출 방식:
-- - 실제 처리 함수는 workflow 스키마(API에 노출하지 않음)의 security definer 함수다. 호출자는 auth.uid()로 판정한다
--   (current_user는 함수 소유자가 나오므로 쓰지 않는다).
-- - 브라우저 세션으로 서버 함수(Server Action)가 부를 수 있도록 public에 security invoker 감싸기 함수 2개를 둔다.
--   감싸기 함수는 로그인한 사용자만 실행한다. 누구든 /rest/v1/rpc로 직접 부를 수 있다는 점은 public definer RPC와 같다.
--   그래서 권한 판정(소유자 검사, 상태 검사)은 모두 workflow 함수 안에서 한다.
-- - workflow에는 anon 사용 권한을 주지 않는다. 내부 함수(알림, 마감 처리)는 authenticated에게도 실행 권한을 주지 않는다.
-- - 새 함수는 만들 때마다 PUBLIC 실행 권한을 뺀다(전역 기본값은 스키마별 기본 권한으로 뺄 수 없다, 마이그레이션 9 참고).

create schema if not exists workflow;
revoke all on schema workflow from public, anon;
grant usage on schema workflow to authenticated;

-- 1. 알림 한 줄을 만든다(내부용).
create or replace function workflow.notify(
  p_user uuid, p_type text, p_project uuid, p_application uuid, p_link text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, type, project_id, application_id, link)
  values (p_user, p_type, p_project, p_application, p_link);
$$;
revoke execute on function workflow.notify(uuid, text, uuid, uuid, text) from public, anon, authenticated;

-- 2. 새 지원 → 의뢰인 알림(N1). 지원 insert 뒤 트리거로 만든다.
create or replace function workflow.on_application_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid;
begin
  select p.client_id into v_client from public.projects p where p.id = new.project_id;
  perform workflow.notify(v_client, 'application_received', new.project_id, new.id,
                          '/me/projects/' || new.project_id::text);
  return new;
end;
$$;
revoke execute on function workflow.on_application_insert() from public, anon, authenticated;
create trigger applications_notify_client after insert on public.applications
  for each row execute function workflow.on_application_insert();

-- 3. 모집 마감 처리(내부용): 대기 지원을 모두 마감 거절로 바꾸고 지원자마다 알린다(N5). 프로젝트는 closed.
-- 호출하는 쪽이 프로젝트 행을 잠근 뒤 부른다. 바꾼 지원 수를 돌려준다.
create or replace function workflow.close_locked_project(p_project uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    update public.applications
       set status = 'deadline_rejected', decided_at = now()
     where project_id = p_project and status = 'pending'
    returning id, freelancer_id
  loop
    perform workflow.notify(r.freelancer_id, 'project_closed', p_project, r.id, '/me/applications');
    n := n + 1;
  end loop;
  update public.projects set status = 'closed' where id = p_project and status = 'recruiting';
  return n;
end;
$$;
revoke execute on function workflow.close_locked_project(uuid) from public, anon, authenticated;

-- 4. 지원 수락 또는 직접 거절(의뢰인). 새 지원 상태를 돌려준다.
-- 잠금 순서: 프로젝트 행 → 지원 행. 같은 프로젝트의 두 수락이 동시에 와도 하나만 성공한다.
create or replace function workflow.decide_application(p_application_id uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project_id uuid;
  v_project public.projects%rowtype;
  v_app public.applications%rowtype;
  r record;
begin
  if v_uid is null then
    raise exception 'login required' using errcode = '42501';
  end if;
  if p_accept is null then
    raise exception 'decision required' using errcode = '22023';
  end if;
  select a.project_id into v_project_id from public.applications a where a.id = p_application_id;
  if v_project_id is null then
    raise exception 'application not found' using errcode = 'P0002';
  end if;
  select * into v_project from public.projects p where p.id = v_project_id for update;
  if v_project.client_id is distinct from v_uid or v_project.deleted_at is not null then
    -- 남의 지원과 없는 지원을 같은 오류로 돌려준다(있는지 여부를 알리지 않는다).
    raise exception 'application not found' using errcode = 'P0002';
  end if;
  select * into v_app from public.applications a where a.id = p_application_id for update;
  if v_app.status <> 'pending' then
    raise exception 'application already decided' using errcode = 'check_violation';
  end if;
  if v_project.status <> 'recruiting' or now() >= v_project.recruit_end_at then
    raise exception 'project is not recruiting' using errcode = 'check_violation';
  end if;

  if not p_accept then
    update public.applications set status = 'rejected', decided_at = now() where id = v_app.id;
    perform workflow.notify(v_app.freelancer_id, 'application_rejected', v_project.id, v_app.id, '/me/applications');
    return 'rejected';
  end if;

  update public.applications set status = 'accepted', decided_at = now() where id = v_app.id;
  perform workflow.notify(v_app.freelancer_id, 'application_accepted', v_project.id, v_app.id, '/me/applications');
  for r in
    update public.applications
       set status = 'auto_rejected', decided_at = now()
     where project_id = v_project.id and status = 'pending'
    returning id, freelancer_id
  loop
    perform workflow.notify(r.freelancer_id, 'application_auto_rejected', v_project.id, r.id, '/me/applications');
  end loop;
  -- 계약 행과 합의 금액은 D3(RFP 3.5)에서 만든다. 여기서는 프로젝트를 계약 대기로만 바꾼다.
  update public.projects set status = 'contract_pending' where id = v_project.id;
  return 'accepted';
end;
$$;
revoke execute on function workflow.decide_application(uuid, boolean) from public, anon;
grant execute on function workflow.decide_application(uuid, boolean) to authenticated;

-- 5. 의뢰인이 모집을 직접 마감한다(N5). 마감 거절한 지원 수를 돌려준다.
create or replace function workflow.close_project(p_project_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project public.projects%rowtype;
begin
  if v_uid is null then
    raise exception 'login required' using errcode = '42501';
  end if;
  select * into v_project from public.projects p where p.id = p_project_id for update;
  if v_project.client_id is distinct from v_uid or v_project.deleted_at is not null then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if v_project.status <> 'recruiting' then
    raise exception 'project is not recruiting' using errcode = 'check_violation';
  end if;
  return workflow.close_locked_project(v_project.id);
end;
$$;
revoke execute on function workflow.close_project(uuid) from public, anon;
grant execute on function workflow.close_project(uuid) to authenticated;

-- 6. 마감일이 지난 모집 중 프로젝트를 마감한다(시스템용, pg_cron이 1분마다 부른다).
-- 삭제된 프로젝트도 포함한다(대기 지원이 계속 "대기"로 남지 않게 한다).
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
    n := n + workflow.close_locked_project(v_id);
  end loop;
  return n;
end;
$$;
revoke execute on function workflow.close_expired() from public, anon, authenticated;

-- 7. 서버 함수가 부르는 감싸기 함수(public, security invoker). 권한 판정은 workflow 함수가 한다.
create or replace function public.decide_application(p_application_id uuid, p_accept boolean)
returns text
language sql
security invoker
set search_path = ''
as $$
  select workflow.decide_application(p_application_id, p_accept);
$$;
revoke execute on function public.decide_application(uuid, boolean) from public, anon;
grant execute on function public.decide_application(uuid, boolean) to authenticated;

create or replace function public.close_project(p_project_id uuid)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select workflow.close_project(p_project_id);
$$;
revoke execute on function public.close_project(uuid) from public, anon;
grant execute on function public.close_project(uuid) to authenticated;

-- 8. 마감일 자동 처리: pg_cron으로 1분마다.
create extension if not exists pg_cron;
select cron.schedule('workbridge-close-expired', '* * * * *', 'select workflow.close_expired()');
