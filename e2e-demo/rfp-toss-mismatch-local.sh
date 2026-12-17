#!/usr/bin/env bash
# RFP 답변 칸 178 "토스가 다른 금액을 승인하면 반영하지 않는다"의 실제 동작 결과(2026-12-17).
# 대상: 배포한 결제 승인 함수 파일 그대로(supabase/functions/pay-confirm/index.ts), 로컬 Supabase(마이그레이션 20개를 적용한 빈 DB).
# 바꾸는 것: 토스 승인 API 응답 하나(supabase/functions/_tests/rfp-toss-mismatch-harness.ts). 토스 키는 쓰지 않는다(가짜 test_ 값).
# 두 번 실행한다. (가) 토스가 1,000원을 승인했다고 응답 (나) 대조군: 주문 금액 10,000원 그대로 응답.
# 준비: colima start; npx supabase start -x studio,imgproxy,mailpit,inbucket,realtime,storage-api,edge-runtime,logflare,vector,supavisor,postgres-meta
# 실행: bash e2e-demo/rfp-toss-mismatch-local.sh   (앱 저장소 루트에서)
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^(API_URL|SERVICE_ROLE_KEY|ANON_KEY)=')"
DB=supabase_db_workbridge-next
q() { docker exec -i "$DB" psql -U postgres -qAt -v ON_ERROR_STOP=1 -c "$1"; }
case "$API_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo "로컬 주소가 아님: 멈춤"; exit 1;; esac

STAMP=$(date +%H%M%S)
PW="Local!$(openssl rand -hex 8)"
mkuser() {
  curl -s -X POST "$API_URL/auth/v1/admin/users" -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
    -H "Content-Type: application/json" -d "{\"email\":\"$1\",\"password\":\"$PW\",\"email_confirm\":true}" | python3 -c "import json,sys;print(json.load(sys.stdin)['id'])"
}
C_EMAIL="local-client-$STAMP@example.com"; F_EMAIL="local-free-$STAMP@example.com"
CID=$(mkuser "$C_EMAIL"); FID=$(mkuser "$F_EMAIL")
q "update public.profiles set role='client', name='로컬의뢰인' where id='$CID'; update public.profiles set role='freelancer', name='로컬프리랜서' where id='$FID';" >/dev/null
TOKEN=$(curl -s -X POST "$API_URL/auth/v1/token?grant_type=password" -H "apikey: $ANON_KEY" -H "Content-Type: application/json" \
  -d "{\"email\":\"$C_EMAIL\",\"password\":\"$PW\"}" | python3 -c "import json,sys;print(json.load(sys.stdin)['access_token'])")

# 결제 대기 계약과 준비 주문 하나를 만든다(준비 단계라 화면 흐름 트리거는 끄고 넣는다. 시험 대상 함수는 이 값을 읽기만 한다).
setup() {
  q "set session_replication_role = replica;
     with p as (insert into public.projects (client_id,title,description,category,skills,budget_min,budget_max,duration_days,recruit_end_at,status)
                values ('$CID','로컬-178-$1','토스 승인 금액 대조 시험','웹 개발','{React}',1,2,10,now()+interval '5 day','contract_pending') returning id),
          a as (insert into public.applications (project_id,freelancer_id,cover_letter,proposed_amount,proposed_days,status)
                select id,'$FID','시험',1,10,'accepted' from p returning id, project_id),
          c as (insert into public.contracts (project_id,application_id,client_id,freelancer_id,agreed_amount,duration_days,status,client_signed_at,freelancer_signed_at)
                select project_id,id,'$CID','$FID',10000,10,'awaiting_payment',now(),now() from a returning id)
     insert into public.payments (contract_id,payer_id,order_id,amount,status) select id,'$CID','$1',10000,'ready' from c returning order_id;" | tail -1
}

run_case() {
  local label=$1 fake=$2 order
  order=$(setup "local-178-$STAMP-$fake")
  echo "=== $label: 주문 $order, 주문 금액 10000, 계약 합의 금액 10000, 토스가 승인했다고 응답할 금액 $fake"
  FAKE_TOSS_AMOUNT=$fake SUPABASE_URL=$API_URL SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY TOSS_SECRET_KEY=test_sk_local_not_a_real_key \
    deno run --quiet --allow-net --allow-env --allow-read supabase/functions/_tests/rfp-toss-mismatch-harness.ts > /tmp/rfp178-$fake.log 2>&1 &
  local pid=$!
  for _ in $(seq 1 60); do curl -s -o /dev/null localhost:8000 && break; sleep 1; done
  local resp
  resp=$(curl -s -w ' HTTP %{http_code}' -X POST localhost:8000 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d "{\"orderId\":\"$order\",\"paymentKey\":\"local-key-$STAMP-$fake\",\"amount\":10000}")
  kill $pid 2>/dev/null; wait $pid 2>/dev/null || true
  grep -v "^Listening on" /tmp/rfp178-$fake.log | sed 's/^/  함수 로그 /'
  echo "  함수 응답 $resp"
  echo "  DB 뒤 상태 $(q "select '주문 '||p.status||', 결제 키 '||coalesce(p.payment_key,'없음')||', 예치 '||coalesce(p.escrow_status,'-')||', 계약 '||c.status from public.payments p join public.contracts c on c.id=p.contract_id where p.order_id='$order'")"
}
echo "로컬 Supabase $API_URL, 함수 파일 커밋 $(git log -1 --format=%h -- supabase/functions/pay-confirm/index.ts), 실행 $(date '+%Y-%m-%d %H:%M:%S') KST"
run_case "(가) 토스가 다른 금액을 승인" 1000
run_case "(나) 대조군: 토스가 같은 금액을 승인" 10000
