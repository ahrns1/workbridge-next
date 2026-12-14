-- 비판적 사고 검수(2026-12-14) 반영: 결제 승인 경합과 취소된 계약의 준비 주문.
-- 1) 계약을 취소하면 그 계약의 준비 주문(ready)도 취소한다. 취소된 계약의 주문은 승인 함수가 토스에 보내지 않는다.
-- 2) complete_payment는 실패로 기록된 주문(failed)도 받는다. 결제자가 실패 복귀와 승인을 겹쳐도,
--    토스 승인이 끝난 결제는 반영된다(금액과 계약 상태 조건은 그대로).
-- 3) 이미 반영된 주문(done)은 저장된 결제 키와 같을 때만 성공으로 돌려준다.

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
  update public.payments set status = 'cancelled' where contract_id = v.id and status = 'ready';
  perform workflow.notify_contract(v.freelancer_id, 'contract_cancelled', v, '/contracts/' || v.id::text);
  return v.status;
end;
$$;
revoke execute on function workflow.cancel_contract(uuid) from public, anon;
grant execute on function workflow.cancel_contract(uuid) to authenticated;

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
    if v_pay.payment_key is distinct from p_payment_key then
      raise exception 'payment already completed with another key' using errcode = 'check_violation';
    end if;
    return v.id;
  end if;
  if v_pay.status not in ('ready', 'failed') then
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
grant execute on function workflow.complete_payment(text, text, integer) to service_role;
