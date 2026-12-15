-- N-05: 핵심 조건(예산, 기간) 변경 알림 (유저플로우 02 프로젝트 등록, 04 알림).
-- 유효한 지원자(대기 중 지원)가 있는 프로젝트에서 예산, 예상 기간, 모집 일정 가운데 하나가 바뀌면
-- 그 지원자마다 알림을 만든다. 예산과 모집 일정은 지원자가 생기면 잠기므로(T14, T37) 실제로는 예상 기간 변경이 대상이다.
-- 제목, 설명, 카테고리, 기술처럼 핵심 조건이 아닌 항목만 바뀌면 알리지 않는다(유저플로우 02 그대로).

-- 1. 알림 종류에 project_terms_changed를 더한다. 기존 종류는 20261214000001과 같다.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'application_received', 'application_accepted', 'application_auto_rejected', 'application_rejected', 'project_closed',
  'amount_proposed', 'amount_agreed', 'amount_declined', 'contract_signed', 'contract_cancelled',
  'payment_done', 'delivery_requested', 'contract_completed', 'review_received',
  'project_terms_changed'));

-- 2. 프로젝트 수정 뒤 트리거: 핵심 조건이 바뀌었으면 대기 중 지원자에게 알린다.
create or replace function workflow.on_project_terms_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app record;
begin
  if old.budget_min is distinct from new.budget_min
     or old.budget_max is distinct from new.budget_max
     or old.duration_days is distinct from new.duration_days
     or old.recruit_start_at is distinct from new.recruit_start_at
     or old.recruit_end_at is distinct from new.recruit_end_at then
    for v_app in
      select a.id, a.freelancer_id from public.applications a
      where a.project_id = new.id and a.status = 'pending'
    loop
      perform workflow.notify(v_app.freelancer_id, 'project_terms_changed', new.id, v_app.id,
                              '/projects/' || new.id::text);
    end loop;
  end if;
  return new;
end;
$$;
revoke execute on function workflow.on_project_terms_update() from public, anon, authenticated;

drop trigger if exists projects_notify_terms_changed on public.projects;
create trigger projects_notify_terms_changed after update on public.projects
  for each row execute function workflow.on_project_terms_update();
