-- D3: 계약, 결제, 에스크로, 리뷰 (RFP 2.3, 3.2.3, 3.6, 3.7).
-- 노출 방식은 20261211000010과 같다. 처리는 workflow 스키마의 security definer 함수가 하고, 호출자는 auth.uid()로 판정한다.
-- public에는 security invoker 감싸기 함수만 둔다. 잠금 순서는 프로젝트 행 → 계약 행 → 결제 행이다.
--
-- 계약 상태 흐름:
--   지원 수락 → amount_proposed(합의 금액 제시 전: agreed_amount null)
--   의뢰인 금액 제시(propose_amount) → 프리랜서 동의(awaiting_signature) 또는 거부(amount_declined: 지원 rejected, 프로젝트 recruiting)
--   양측 서명(sign_contract) → awaiting_payment
--   토스 승인(complete_payment, 서버 함수만) → in_progress, 결제 escrow held
--   납품 요청(request_delivery) → delivery_requested
--   완료 승인(approve_completion) → completed, 결제 released(수수료 10% 차감)
--   서명 완료 전 취소(cancel_contract, 의뢰인) → cancelled, 프로젝트 cancelled

-- 1. 알림: 계약 단계 알림 종류와 계약 연결 열
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'application_received', 'application_accepted', 'application_auto_rejected', 'application_rejected', 'project_closed',
  'amount_proposed', 'amount_agreed', 'amount_declined', 'contract_signed', 'contract_cancelled',
  'payment_done', 'delivery_requested', 'contract_completed', 'review_received'));
alter table public.notifications add column if not exists contract_id uuid references public.contracts (id);

create or replace function workflow.notify_contract(p_user uuid, p_type text, p_contract public.contracts, p_link text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, type, project_id, application_id, contract_id, link)
  values (p_user, p_type, p_contract.project_id, p_contract.application_id, p_contract.id, p_link);
$$;
revoke execute on function workflow.notify_contract(uuid, text, public.contracts, text) from public, anon, authenticated;

-- 2. 리뷰 태그: 역할별 목록(화면과 서버 함수가 역할에 맞는 것만 보인다). DB는 전체 목록 안인지와 개수만 막는다.
alter table public.reviews add constraint reviews_tags_check check (
  cardinality(tags) <= 5 and tags <@ array[
    '결과물 품질이 좋아요', '일정을 잘 지켜요', '소통이 빨라요', '요구사항을 잘 이해해요', '다시 맡기고 싶어요',
    '요구사항이 명확해요', '피드백이 빨라요', '결제가 깔끔해요', '일정을 배려해요', '다시 함께하고 싶어요'
  ]::text[]);

-- 3. 지원 수락 때 계약 행을 만든다(decide_application 다시 정의). 다른 동작은 20261211000010과 같다.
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
  v_contract uuid;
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
  insert into public.contracts (project_id, application_id, client_id, freelancer_id, duration_days)
  values (v_project.id, v_app.id, v_project.client_id, v_app.freelancer_id, v_app.proposed_days)
  returning id into v_contract;
  perform workflow.notify(v_app.freelancer_id, 'application_accepted', v_project.id, v_app.id, '/contracts/' || v_contract::text);
  for r in
    update public.applications
       set status = 'auto_rejected', decided_at = now()
     where project_id = v_project.id and status = 'pending'
    returning id, freelancer_id
  loop
    perform workflow.notify(r.freelancer_id, 'application_auto_rejected', v_project.id, r.id, '/me/applications');
  end loop;
  update public.projects set status = 'contract_pending' where id = v_project.id;
  return 'accepted';
end;
$$;
revoke execute on function workflow.decide_application(uuid, boolean) from public, anon;
grant execute on function workflow.decide_application(uuid, boolean) to authenticated;

-- 4. 계약 잠금(내부용): 프로젝트 행, 계약 행 순서로 잠그고 계약을 돌려준다.
-- p_party가 참이면 호출자가 당사자인지 검사한다. 남의 계약과 없는 계약은 같은 오류다.
create or replace function workflow.lock_contract(p_contract uuid, p_party boolean)
returns public.contracts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v public.contracts%rowtype;
begin
  select c.project_id into v_project from public.contracts c where c.id = p_contract;
  if v_project is null then
    raise exception 'contract not found' using errcode = 'P0002';
  end if;
  perform 1 from public.projects p where p.id = v_project for update;
  select * into v from public.contracts c where c.id = p_contract for update;
  if p_party and (auth.uid() is null or auth.uid() not in (v.client_id, v.freelancer_id)) then
    raise exception 'contract not found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;
revoke execute on function workflow.lock_contract(uuid, boolean) from public, anon, authenticated;

-- 5. 의뢰인이 합의 금액(원)과 기간(일)을 제시한다. 프리랜서가 답하기 전에는 다시 제시할 수 있다.
create or replace function workflow.propose_amount(p_contract uuid, p_amount integer, p_days integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype := workflow.lock_contract(p_contract, true);
begin
  if auth.uid() <> v.client_id then
    raise exception 'only the client can propose' using errcode = '42501';
  end if;
  if v.status <> 'amount_proposed' then
    raise exception 'contract is not waiting for an amount' using errcode = 'check_violation';
  end if;
  if p_amount is null or p_amount < 10000 or p_amount > 1000000000 then
    raise exception 'amount out of range' using errcode = '22023';
  end if;
  if p_days is null or p_days < 1 or p_days > 365 then
    raise exception 'days out of range' using errcode = '22023';
  end if;
  update public.contracts set agreed_amount = p_amount, duration_days = p_days where id = v.id returning * into v;
  perform workflow.notify_contract(v.freelancer_id, 'amount_proposed', v, '/contracts/' || v.id::text);
  return v.status;
end;
$$;
revoke execute on function workflow.propose_amount(uuid, integer, integer) from public, anon;
grant execute on function workflow.propose_amount(uuid, integer, integer) to authenticated;

-- 6. 프리랜서가 제시 금액에 동의하거나 거부한다.
-- 거부(RFP 2.3): 계약 amount_declined, 그 지원 rejected, 프로젝트는 모집 중(recruiting)으로 돌아간다.
create or replace function workflow.respond_amount(p_contract uuid, p_agree boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype := workflow.lock_contract(p_contract, true);
begin
  if auth.uid() <> v.freelancer_id then
    raise exception 'only the freelancer can respond' using errcode = '42501';
  end if;
  if v.status <> 'amount_proposed' or v.agreed_amount is null then
    raise exception 'no amount to respond to' using errcode = 'check_violation';
  end if;
  if p_agree then
    update public.contracts set status = 'awaiting_signature' where id = v.id returning * into v;
    perform workflow.notify_contract(v.client_id, 'amount_agreed', v, '/contracts/' || v.id::text);
  else
    update public.contracts set status = 'amount_declined' where id = v.id returning * into v;
    update public.applications set status = 'rejected', decided_at = now() where id = v.application_id;
    update public.projects set status = 'recruiting' where id = v.project_id and status = 'contract_pending';
    perform workflow.notify_contract(v.client_id, 'amount_declined', v, '/me/projects/' || v.project_id::text);
  end if;
  return v.status;
end;
$$;
revoke execute on function workflow.respond_amount(uuid, boolean) from public, anon;
grant execute on function workflow.respond_amount(uuid, boolean) to authenticated;

-- 7. 전자 서명: 당사자마다 서명 시각을 남긴다. 둘 다 서명하면 결제 대기.
create or replace function workflow.sign_contract(p_contract uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype := workflow.lock_contract(p_contract, true);
  v_other uuid;
begin
  if v.status <> 'awaiting_signature' then
    raise exception 'contract is not waiting for signatures' using errcode = 'check_violation';
  end if;
  if auth.uid() = v.client_id then
    if v.client_signed_at is not null then
      raise exception 'already signed' using errcode = 'check_violation';
    end if;
    update public.contracts set client_signed_at = now() where id = v.id returning * into v;
    v_other := v.freelancer_id;
  else
    if v.freelancer_signed_at is not null then
      raise exception 'already signed' using errcode = 'check_violation';
    end if;
    update public.contracts set freelancer_signed_at = now() where id = v.id returning * into v;
    v_other := v.client_id;
  end if;
  if v.client_signed_at is not null and v.freelancer_signed_at is not null then
    update public.contracts set status = 'awaiting_payment' where id = v.id returning * into v;
  end if;
  perform workflow.notify_contract(v_other, 'contract_signed', v, '/contracts/' || v.id::text);
  return v.status;
end;
$$;
revoke execute on function workflow.sign_contract(uuid) from public, anon;
grant execute on function workflow.sign_contract(uuid) to authenticated;

-- 8. 취소(RFP 3.2.3): 계약 체결(양측 서명) 전에만, 의뢰인이 한다. 프로젝트도 취소된다.
create or replace function workflow.cancel_contract(p_contract uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype := workflow.lock_contract(p_contract, true);
begin
  if auth.uid() <> v.client_id then
    raise exception 'only the client can cancel' using errcode = '42501';
  end if;
  if v.status not in ('amount_proposed', 'awaiting_signature') then
    raise exception 'contract can be cancelled only before signing' using errcode = 'check_violation';
  end if;
  update public.contracts set status = 'cancelled' where id = v.id returning * into v;
  update public.projects set status = 'cancelled' where id = v.project_id;
  perform workflow.notify_contract(v.freelancer_id, 'contract_cancelled', v, '/contracts/' || v.id::text);
  return v.status;
end;
$$;
revoke execute on function workflow.cancel_contract(uuid) from public, anon;
grant execute on function workflow.cancel_contract(uuid) to authenticated;

-- 9. 결제 준비: 의뢰인만. 금액은 서버가 계약의 합의 금액으로 정한다(브라우저가 보낸 금액을 쓰지 않는다).
-- 같은 금액의 준비 주문이 있으면 그것을 다시 쓴다.
create or replace function workflow.prepare_payment(p_contract uuid)
returns table (order_id text, amount integer, order_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype := workflow.lock_contract(p_contract, true);
  v_title text;
  v_pay public.payments%rowtype;
begin
  if auth.uid() <> v.client_id then
    raise exception 'only the client can pay' using errcode = '42501';
  end if;
  if v.status <> 'awaiting_payment' or v.agreed_amount is null then
    raise exception 'contract is not waiting for payment' using errcode = 'check_violation';
  end if;
  select left(p.title, 90) into v_title from public.projects p where p.id = v.project_id;
  select * into v_pay from public.payments pm
   where pm.contract_id = v.id and pm.status = 'ready' order by pm.created_at desc limit 1 for update;
  if v_pay.id is not null and v_pay.amount = v.agreed_amount then
    return query select v_pay.order_id, v_pay.amount, v_title;
    return;
  end if;
  update public.payments set status = 'cancelled' where contract_id = v.id and status = 'ready';
  insert into public.payments (contract_id, payer_id, order_id, amount)
  values (v.id, v.client_id, 'wb-' || replace(gen_random_uuid()::text, '-', ''), v.agreed_amount)
  returning * into v_pay;
  return query select v_pay.order_id, v_pay.amount, v_title;
end;
$$;
revoke execute on function workflow.prepare_payment(uuid) from public, anon;
grant execute on function workflow.prepare_payment(uuid) to authenticated;

-- 10. 결제 실패 기록: 결제한 사람만, 준비 주문만.
create or replace function workflow.fail_payment(p_order_id text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
begin
  select * into v_pay from public.payments pm where pm.order_id = p_order_id for update;
  if v_pay.id is null or v_pay.payer_id is distinct from auth.uid() then
    raise exception 'payment not found' using errcode = 'P0002';
  end if;
  if v_pay.status = 'ready' then
    update public.payments set status = 'failed' where id = v_pay.id;
  end if;
  return v_pay.contract_id;
end;
$$;
revoke execute on function workflow.fail_payment(text) from public, anon;
grant execute on function workflow.fail_payment(text) to authenticated;

-- 11. 결제 승인 반영: 서버 함수(pay-confirm, service_role)만 부른다. 토스 승인이 끝난 뒤에 부른다.
-- 같은 주문을 두 번 반영하지 않는다. 금액은 주문 금액, 계약 금액과 모두 같아야 한다.
create or replace function workflow.complete_payment(p_order_id text, p_payment_key text, p_amount integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contract_id uuid;
  v_pay public.payments%rowtype;
  v public.contracts%rowtype;
begin
  select pm.contract_id into v_contract_id from public.payments pm where pm.order_id = p_order_id;
  if v_contract_id is null then
    raise exception 'payment not found' using errcode = 'P0002';
  end if;
  v := workflow.lock_contract(v_contract_id, false);
  select * into v_pay from public.payments pm where pm.order_id = p_order_id for update;
  if v_pay.status = 'done' then
    return v.id;
  end if;
  if v_pay.status <> 'ready' then
    raise exception 'payment is not ready' using errcode = 'check_violation';
  end if;
  if p_amount is distinct from v_pay.amount or p_amount is distinct from v.agreed_amount then
    raise exception 'amount mismatch' using errcode = 'check_violation';
  end if;
  if v.status <> 'awaiting_payment' then
    raise exception 'contract is not waiting for payment' using errcode = 'check_violation';
  end if;
  update public.payments
     set status = 'done', escrow_status = 'held', payment_key = p_payment_key, approved_at = now()
   where id = v_pay.id;
  update public.contracts set status = 'in_progress' where id = v.id returning * into v;
  update public.projects set status = 'in_progress' where id = v.project_id;
  perform workflow.notify_contract(v.freelancer_id, 'payment_done', v, '/contracts/' || v.id::text);
  return v.id;
end;
$$;
revoke execute on function workflow.complete_payment(text, text, integer) from public, anon, authenticated;
grant usage on schema workflow to service_role;
grant execute on function workflow.complete_payment(text, text, integer) to service_role;

-- 12. 납품 요청(프리랜서).
create or replace function workflow.request_delivery(p_contract uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype := workflow.lock_contract(p_contract, true);
begin
  if auth.uid() <> v.freelancer_id then
    raise exception 'only the freelancer can request delivery' using errcode = '42501';
  end if;
  if v.status <> 'in_progress' then
    raise exception 'contract is not in progress' using errcode = 'check_violation';
  end if;
  update public.contracts set status = 'delivery_requested', delivery_requested_at = now() where id = v.id returning * into v;
  perform workflow.notify_contract(v.client_id, 'delivery_requested', v, '/contracts/' || v.id::text);
  return v.status;
end;
$$;
revoke execute on function workflow.request_delivery(uuid) from public, anon;
grant execute on function workflow.request_delivery(uuid) to authenticated;

-- 13. 완료 승인(의뢰인): 예치금을 수수료 10%를 빼고 정산한다(시연이라 실제 송금은 없다).
create or replace function workflow.approve_completion(p_contract uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype := workflow.lock_contract(p_contract, true);
  n integer;
begin
  if auth.uid() <> v.client_id then
    raise exception 'only the client can approve' using errcode = '42501';
  end if;
  if v.status <> 'delivery_requested' then
    raise exception 'delivery is not requested' using errcode = 'check_violation';
  end if;
  update public.payments
     set escrow_status = 'released', fee_amount = round(amount * 0.1)::integer,
         payout_amount = amount - round(amount * 0.1)::integer, released_at = now()
   where contract_id = v.id and status = 'done' and escrow_status = 'held';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'no held payment' using errcode = 'check_violation';
  end if;
  update public.contracts set status = 'completed', completed_at = now() where id = v.id returning * into v;
  update public.projects set status = 'completed' where id = v.project_id;
  perform workflow.notify_contract(v.freelancer_id, 'contract_completed', v, '/contracts/' || v.id::text);
  return v.status;
end;
$$;
revoke execute on function workflow.approve_completion(uuid) from public, anon;
grant execute on function workflow.approve_completion(uuid) to authenticated;

-- 14. 리뷰를 받으면 알림.
create or replace function workflow.on_review_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contracts%rowtype;
begin
  select * into v from public.contracts c where c.id = new.contract_id;
  perform workflow.notify_contract(new.reviewee_id, 'review_received', v, '/users/' || new.reviewee_id::text);
  return new;
end;
$$;
revoke execute on function workflow.on_review_insert() from public, anon, authenticated;
create trigger reviews_notify_reviewee after insert on public.reviews
  for each row execute function workflow.on_review_insert();

-- 15. 감싸기 함수(public, security invoker). 권한 판정은 workflow 함수가 한다.
create or replace function public.propose_amount(p_contract uuid, p_amount integer, p_days integer)
returns text language sql security invoker set search_path = ''
as $$ select workflow.propose_amount(p_contract, p_amount, p_days); $$;
create or replace function public.respond_amount(p_contract uuid, p_agree boolean)
returns text language sql security invoker set search_path = ''
as $$ select workflow.respond_amount(p_contract, p_agree); $$;
create or replace function public.sign_contract(p_contract uuid)
returns text language sql security invoker set search_path = ''
as $$ select workflow.sign_contract(p_contract); $$;
create or replace function public.cancel_contract(p_contract uuid)
returns text language sql security invoker set search_path = ''
as $$ select workflow.cancel_contract(p_contract); $$;
create or replace function public.prepare_payment(p_contract uuid)
returns table (order_id text, amount integer, order_name text) language sql security invoker set search_path = ''
as $$ select * from workflow.prepare_payment(p_contract); $$;
create or replace function public.fail_payment(p_order_id text)
returns uuid language sql security invoker set search_path = ''
as $$ select workflow.fail_payment(p_order_id); $$;
create or replace function public.request_delivery(p_contract uuid)
returns text language sql security invoker set search_path = ''
as $$ select workflow.request_delivery(p_contract); $$;
create or replace function public.approve_completion(p_contract uuid)
returns text language sql security invoker set search_path = ''
as $$ select workflow.approve_completion(p_contract); $$;
create or replace function public.complete_payment(p_order_id text, p_payment_key text, p_amount integer)
returns uuid language sql security invoker set search_path = ''
as $$ select workflow.complete_payment(p_order_id, p_payment_key, p_amount); $$;

revoke execute on function public.propose_amount(uuid, integer, integer), public.respond_amount(uuid, boolean),
  public.sign_contract(uuid), public.cancel_contract(uuid), public.prepare_payment(uuid), public.fail_payment(text),
  public.request_delivery(uuid), public.approve_completion(uuid), public.complete_payment(text, text, integer)
  from public, anon;
grant execute on function public.propose_amount(uuid, integer, integer), public.respond_amount(uuid, boolean),
  public.sign_contract(uuid), public.cancel_contract(uuid), public.prepare_payment(uuid), public.fail_payment(text),
  public.request_delivery(uuid), public.approve_completion(uuid)
  to authenticated;
revoke execute on function public.complete_payment(text, text, integer) from authenticated;
grant execute on function public.complete_payment(text, text, integer) to service_role;
