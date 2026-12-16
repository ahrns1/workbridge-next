-- 다른 계정 RLS 시험 (RFP 8.1-2)와 지원 처리 시험 (RFP 3.2.4, 3.3), 포트폴리오 이미지 (RFP 5), 등록 전 AI 분석. 101개 항목.
-- 실행: npx supabase db query --remote --yes -f supabase/tests/rls_check.sql
-- auth.users의 앞 세 계정을 A(의뢰인), B, C(프리랜서)로 쓴다. 계정은 3개 이상 있어야 한다.
-- 모든 변경은 트랜잭션 안에서 하고, 끝에 결과를 오류(RESULT_B)로 내보내 전부 되돌린다. 서버에 남는 것은 없다.
-- 판정: 결과에 FAIL 줄이 없고 lines=101이면 통과다.
begin;
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin
  if uid is null then
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  else
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  end if;
end $f$;

do $t$
declare
  a uuid; b uuid; c uuid; p uuid; q uuid; q2 uuid; ct uuid; r text := ''; r2 text; n int;
  p3 uuid; p4 uuid; p5 uuid; p6 uuid; x uuid;
  ct3 uuid; ct7 uuid; ct8 uuid; p7 uuid; oid text; oid2 text; amt int; p8 uuid; ct9 uuid;
begin
  select id into a from auth.users order by created_at, id limit 1;
  select id into b from auth.users order by created_at, id offset 1 limit 1;
  select id into c from auth.users order by created_at, id offset 2 limit 1;
  select count(*) into n from public.profiles; r := r || 'T01 profiles=' || n || E'\n';

  -- 역할 선택
  perform pg_temp.as_user(a); update public.profiles set role = 'client', name = '의뢰인A' where id = a; reset role;
  perform pg_temp.as_user(b); update public.profiles set role = 'freelancer' where id = b; reset role;
  perform pg_temp.as_user(c); update public.profiles set role = 'freelancer' where id = c; reset role;
  select count(*) into n from public.profiles where role is not null; r := r || 'T02 roles set=' || n || E'\n';
  begin perform pg_temp.as_user(a); update public.profiles set role = 'freelancer' where id = a; r := r || 'T03 FAIL role changed' || E'\n';
  exception when others then r := r || 'T03 ok role locked' || E'\n'; end; reset role;
  perform pg_temp.as_user(b); update public.profiles set name = 'x' where id = a; get diagnostics n = row_count; reset role;
  r := r || 'T04 other profile update rows=' || n || E'\n';

  -- 프로젝트
  perform pg_temp.as_user(a);
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '시험', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into p;
  reset role; r := r || 'T05 client insert ok' || E'\n';
  begin perform pg_temp.as_user(b);
    insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
    values (b, '시험', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days');
    r := r || 'T06 FAIL freelancer created project' || E'\n';
  exception when others then r := r || 'T06 ok freelancer cannot create: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(a);
    update public.projects set status = 'completed' where id = p; r := r || 'T07 FAIL status writable' || E'\n';
  exception when others then r := r || 'T07 ok status not writable: ' || sqlstate || E'\n'; end; reset role;

  -- 지원
  perform pg_temp.as_user(b); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p, b, 'B', 150, 5); reset role;
  perform pg_temp.as_user(c); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p, c, 'C', 160, 6); reset role;
  r := r || 'T08 two applications ok' || E'\n';
  begin perform pg_temp.as_user(b); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p, b, 'B2', 150, 5);
    r := r || 'T09 FAIL duplicate' || E'\n';
  exception when others then r := r || 'T09 ok duplicate blocked: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(a); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p, a, 'A', 150, 5);
    r := r || 'T10 FAIL client applied' || E'\n';
  exception when others then r := r || 'T10 ok client cannot apply: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(a); select count(*) into n from public.applications; reset role; r := r || case when n = 2 then 'T11 owner sees 2 apps ok' else 'T11 owner sees 2 apps FAIL got ' || n || ' want 2' end || E'\n';
  perform pg_temp.as_user(b); select count(*) into n from public.applications; reset role; r := r || case when n = 1 then 'T12 B sees own app only ok' else 'T12 B sees own app only FAIL got ' || n || ' want 1' end || E'\n';
  begin perform pg_temp.as_user(b); update public.applications set status = 'accepted' where freelancer_id = b;
    r := r || 'T13 FAIL applicant self-accept' || E'\n';
  exception when others then r := r || 'T13 ok applicant cannot change status: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(a); update public.projects set budget_max = 999 where id = p;
    r := r || 'T14 FAIL budget changed after apply' || E'\n';
  exception when others then r := r || 'T14 ok budget locked: ' || sqlstate || E'\n'; end; reset role;

  -- 비로그인
  perform pg_temp.as_user(null); select count(*) into n from public.projects; reset role; r := r || 'T15 anon sees projects=' || n || E'\n';
  begin perform pg_temp.as_user(null); select count(*) into n from public.applications;
    r := r || 'T16 FAIL anon read applications' || E'\n';
  exception when others then r := r || 'T16 ok anon no applications: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b); select count(email) into n from public.profiles;
    r := r || 'T17 FAIL email readable' || E'\n';
  exception when others then r := r || 'T17 ok email hidden: ' || sqlstate || E'\n'; end; reset role;

  -- 알림(서버가 만든다고 가정)
  insert into public.notifications (user_id, type, project_id, link) values (b, 'application_accepted', p, '/me/applications');
  perform pg_temp.as_user(a); select count(*) into n from public.notifications where user_id = b; reset role; r := r || case when n = 0 then 'T18 A cannot see B notif ok' else 'T18 A cannot see B notif FAIL got ' || n || ' want 0' end || E'\n';
  perform pg_temp.as_user(b); update public.notifications set read_at = now() where user_id = b; get diagnostics n = row_count; reset role;
  r := r || case when n = 1 then 'T19 B marks own notif read ok' else 'T19 B marks own notif read FAIL got ' || n || ' want 1' end || E'\n';
  begin perform pg_temp.as_user(b); update public.notifications set link = '/x' where user_id = b;
    r := r || 'T20 FAIL link writable' || E'\n';
  exception when others then r := r || 'T20 ok only read_at writable: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b); insert into public.notifications (user_id, type, link) values (a, 'project_closed', '/');
    r := r || 'T21 FAIL user created notif' || E'\n';
  exception when others then r := r || 'T21 ok user cannot create notif: ' || sqlstate || E'\n'; end; reset role;

  -- 북마크
  perform pg_temp.as_user(b); insert into public.bookmarks (user_id, project_id) values (b, p); reset role;
  perform pg_temp.as_user(c); select count(*) into n from public.bookmarks; reset role; r := r || case when n = 0 then 'T22 C cannot see B bookmark ok' else 'T22 C cannot see B bookmark FAIL got ' || n || ' want 0' end || E'\n';
  begin perform pg_temp.as_user(c); insert into public.bookmarks (user_id, project_id) values (b, p);
    r := r || 'T23 FAIL bookmark for other' || E'\n';
  exception when others then r := r || 'T23 ok bookmark only own: ' || sqlstate || E'\n'; end; reset role;

  -- 계약과 결제(서버가 만든다고 가정)
  insert into public.contracts (project_id, application_id, client_id, freelancer_id, agreed_amount, duration_days)
  select p, id, a, b, 150, 5 from public.applications where project_id = p and freelancer_id = b returning id into ct;
  insert into public.payments (contract_id, payer_id, order_id, amount) values (ct, a, 'test-order-1', 150);
  perform pg_temp.as_user(c); select count(*) into n from public.contracts; reset role; r := r || case when n = 0 then 'T24 C cannot see contract ok' else 'T24 C cannot see contract FAIL got ' || n || ' want 0' end || E'\n';
  perform pg_temp.as_user(b); select count(*) into n from public.payments; reset role; r := r || case when n = 1 then 'T25 B sees own payment ok' else 'T25 B sees own payment FAIL got ' || n || ' want 1' end || E'\n';
  perform pg_temp.as_user(c); select count(*) into n from public.payments; reset role; r := r || case when n = 0 then 'T26 C cannot see payment ok' else 'T26 C cannot see payment FAIL got ' || n || ' want 0' end || E'\n';
  begin perform pg_temp.as_user(a); insert into public.payments (contract_id, payer_id, order_id, amount) values (ct, a, 'test-order-2', 1);
    r := r || 'T27 FAIL user wrote payment' || E'\n';
  exception when others then r := r || 'T27 ok payment server only: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(a); update public.projects set deleted_at = now() where id = p;
    -- 상태가 recruiting이므로 허용이 맞다. 되돌린다.
    raise exception 'undo';
  exception when others then r := r || 'T28 soft delete while recruiting: ' || sqlerrm || E'\n'; end; reset role;

  -- 리뷰
  begin perform pg_temp.as_user(b); insert into public.reviews (contract_id, reviewer_id, reviewee_id, rating, content) values (ct, b, a, 5, 'good');
    r := r || 'T29 FAIL review before completed' || E'\n';
  exception when others then r := r || 'T29 ok no review before completed: ' || sqlstate || E'\n'; end; reset role;
  update public.contracts set status = 'completed' where id = ct;
  perform pg_temp.as_user(b); insert into public.reviews (contract_id, reviewer_id, reviewee_id, rating, content) values (ct, b, a, 5, 'good'); reset role;
  r := r || 'T30 review after completed ok' || E'\n';
  begin perform pg_temp.as_user(b); insert into public.reviews (contract_id, reviewer_id, reviewee_id, rating, content) values (ct, b, a, 4, 'again');
    r := r || 'T31 FAIL second review' || E'\n';
  exception when others then r := r || 'T31 ok one review: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(c); insert into public.reviews (contract_id, reviewer_id, reviewee_id, rating, content) values (ct, c, a, 1, 'bad');
    r := r || 'T32 FAIL non-party review' || E'\n';
  exception when others then r := r || 'T32 ok non-party blocked: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b); update public.reviews set rating = 1 where reviewer_id = b;
    r := r || 'T33 FAIL review editable' || E'\n';
  exception when others then r := r || 'T33 ok review not editable: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(null); select count(*) into n from public.reviews; reset role; r := r || 'T34 anon sees reviews=' || n || ' (1)' || E'\n';

  begin perform pg_temp.as_user(a); update public.profiles set avatar_url = 'data:image/png;base64,AAAA' where id = a;
    r := r || 'T35 FAIL data avatar' || E'\n';
  exception when others then r := r || 'T35 ok data avatar blocked: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(a); update public.profiles set business_field = '해킹' where id = a;
    r := r || 'T36 FAIL field outside list' || E'\n';
  exception when others then r := r || 'T36 ok field list enforced: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(a); update public.projects set recruit_start_at = now() - interval '1 day' where id = p;
    r := r || 'T37 FAIL start changed after apply' || E'\n';
  exception when others then r := r || 'T37 ok start locked: ' || sqlstate || E'\n'; end; reset role;
  update public.projects set status = 'in_progress' where id = p;
  begin perform pg_temp.as_user(a); update public.projects set title = '바꿈' where id = p;
    r := r || 'T38 FAIL title changed after contract' || E'\n';
  exception when others then r := r || 'T38 ok content locked after contract: ' || sqlstate || E'\n'; end; reset role;
  -- 목록 뷰와 지원자 수 (마이그레이션 7)
  perform pg_temp.as_user(null);
  select phase || '/' || applicant_count into r2 from public.project_list where id = p; reset role;
  r := r || case when r2 = 'closed/2' then 'T39 ok deal stage shows closed with count 2' else 'T39 FAIL anon list ' || coalesce(r2, 'null') end || E'\n';
  begin perform pg_temp.as_user(a);
    insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
    values (a, '시험', '설명', '해킹', array['React'], 100, 200, 10, now() + interval '7 days');
    r := r || 'T40 FAIL category outside list' || E'\n';
  exception when others then r := r || 'T40 ok category list enforced: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(a);
    insert into public.projects (client_id, title, description, category, budget_min, budget_max, duration_days, recruit_end_at)
    values (a, '시험', '설명', '디자인', 100, 200, 10, now() + interval '7 days');
    r := r || 'T41 FAIL project without skills' || E'\n';
  exception when others then r := r || 'T41 ok skills required: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(a);
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_start_at, recruit_end_at)
  values (a, '예정', '설명', '디자인', array['Figma'], 100, 200, 10, now() + interval '1 day', now() + interval '7 days') returning id into q;
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '모집', '설명', '디자인', array['Figma'], 100, 200, 10, now() + interval '7 days') returning id into q2;
  reset role;
  perform pg_temp.as_user(null);
  select string_agg(phase, ',' order by title desc) into r2 from public.project_list where id in (q, q2); reset role;
  r := r || case when r2 = 'upcoming,open' then 'T42 ok phases upcoming and open' else 'T42 FAIL phases ' || coalesce(r2, 'null') end || E'\n';
  perform pg_temp.as_user(a); update public.projects set deleted_at = now() where id = q2; reset role;
  perform pg_temp.as_user(null);
  select count(*) into n from public.project_list where id = q2;
  r2 := coalesce(pubcalc.project_applicant_count(q2)::text, 'null'); reset role;
  r := r || case when n = 0 and r2 = 'null' then 'T43 ok deleted hidden from anon' else 'T43 FAIL deleted visible n=' || n || ' count=' || r2 end || E'\n';
  perform pg_temp.as_user(a); select count(*) into n from public.project_list where id = q2; reset role;
  r := r || case when n = 1 then 'T44 ok owner still sees deleted' else 'T44 FAIL owner rows=' || n end || E'\n';
  perform pg_temp.as_user(c); select count(*) into n from public.applications where project_id = p; reset role;
  r := r || case when n = 1 then 'T45 ok freelancer sees only own application' else 'T45 FAIL freelancer sees ' || n end || E'\n';
  begin perform pg_temp.as_user(null); perform private.my_role();
    r := r || 'T46 FAIL anon called my_role' || E'\n';
  exception when others then r := r || 'T46 ok anon cannot call my_role: ' || sqlstate || E'\n'; end; reset role;
  execute 'create function private.t47_probe() returns int language sql as $q$ select 1 $q$';
  begin perform pg_temp.as_user(null); perform private.t47_probe();
    r := r || 'T47 FAIL anon runs new private function' || E'\n';
  exception when others then r := r || 'T47 ok new private function closed to anon: ' || sqlstate || E'\n'; end; reset role;
  -- 지원 처리와 알림 (마이그레이션 10, RFP 3.2.4, 3.3.1)
  perform pg_temp.as_user(a);
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '처리3', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into p3;
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '처리4', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into p4;
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '처리5', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into p5;
  reset role;
  perform pg_temp.as_user(b);
  insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p3, b, 'B3', 150, 5);
  insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p4, b, 'B4', 150, 5);
  reset role;
  perform pg_temp.as_user(c);
  insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p3, c, 'C3', 160, 6) returning id into x;
  insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p4, c, 'C4', 160, 6);
  reset role;
  select count(*) into n from public.notifications where user_id = a and type = 'application_received' and project_id in (p3, p4)
    and link = '/me/projects/' || project_id::text;
  r := r || case when n = 4 then 'T48 ok client notified per application' else 'T48 FAIL received notifs ' || n end || E'\n';
  begin perform pg_temp.as_user(b); perform public.decide_application(x, true);
    r := r || 'T49 FAIL non-owner decided' || E'\n';
  exception when others then r := r || 'T49 ok non-owner cannot decide: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(null); perform public.decide_application(x, true);
    r := r || 'T50 FAIL anon decided' || E'\n';
  exception when others then r := r || 'T50 ok anon cannot decide: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b); perform workflow.notify(b, 'project_closed', null, null, '/');
    r := r || 'T51 FAIL user ran internal notify' || E'\n';
  exception when others then r := r || 'T51 ok internal notify closed: ' || sqlstate || E'\n'; end; reset role;
  -- 수락: B 수락, C 자동 거절, 프로젝트 계약 대기
  perform pg_temp.as_user(a);
  select public.decide_application(ap.id, true) into r2 from public.applications ap where ap.project_id = p3 and ap.freelancer_id = b;
  reset role;
  r := r || case when r2 = 'accepted' then 'T52 ok accept returns accepted' else 'T52 FAIL accept ' || coalesce(r2, 'null') end || E'\n';
  select (select status from public.applications where project_id = p3 and freelancer_id = b) || ',' ||
         (select status from public.applications where project_id = p3 and freelancer_id = c) || ',' ||
         (select status from public.projects where id = p3) into r2;
  r := r || case when r2 = 'accepted,auto_rejected,contract_pending' then 'T53 ok others auto rejected' else 'T53 FAIL ' || coalesce(r2, 'null') end || E'\n';
  select count(*) into n from public.notifications where project_id = p3
    and ((user_id = b and type = 'application_accepted') or (user_id = c and type = 'application_auto_rejected'));
  r := r || case when n = 2 then 'T54 ok accept and auto reject notified' else 'T54 FAIL notifs ' || n end || E'\n';
  begin perform pg_temp.as_user(a); perform public.decide_application(x, true);
    r := r || 'T55 FAIL decided twice' || E'\n';
  exception when others then r := r || 'T55 ok decided once: ' || sqlstate || E'\n'; end; reset role;
  -- 직접 거절
  perform pg_temp.as_user(a);
  select public.decide_application(ap.id, false) into r2 from public.applications ap where ap.project_id = p4 and ap.freelancer_id = c;
  reset role;
  select count(*) into n from public.notifications where project_id = p4 and user_id = c and type = 'application_rejected';
  r := r || case when r2 = 'rejected' and n = 1 then 'T56 ok direct reject notified' else 'T56 FAIL ' || coalesce(r2, 'null') || ' n=' || n end || E'\n';
  -- 의뢰인 모집 마감: 대기 중인 B만 마감 거절
  perform pg_temp.as_user(a); select public.close_project(p4) into n; reset role;
  r := r || case when n = 1 then 'T57 ok close rejects pending' else 'T57 FAIL closed ' || n end || E'\n';
  select (select status from public.applications where project_id = p4 and freelancer_id = b) || ',' ||
         (select status from public.applications where project_id = p4 and freelancer_id = c) || ',' ||
         (select phase from public.project_list where id = p4) || ',' ||
         (select count(*) from public.notifications where project_id = p4 and user_id = b and type = 'project_closed') into r2;
  r := r || case when r2 = 'deadline_rejected,rejected,closed,1' then 'T58 ok close notified' else 'T58 FAIL ' || coalesce(r2, 'null') end || E'\n';
  begin perform pg_temp.as_user(b); perform public.close_project(p5);
    r := r || 'T59 FAIL non-owner closed' || E'\n';
  exception when others then r := r || 'T59 ok non-owner cannot close: ' || sqlstate || E'\n'; end; reset role;
  -- 마감일 경과 자동 마감(pg_cron이 부르는 함수)
  -- 지원을 먼저 넣고, 지원 뒤 일정 잠금 트리거를 이 트랜잭션 안에서만 끄고 마감일을 과거로 옮긴다.
  perform pg_temp.as_user(c);
  insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p5, c, 'C5', 160, 6);
  reset role;
  alter table public.projects disable trigger projects_guard_update;
  update public.projects set recruit_start_at = now() - interval '2 days', recruit_end_at = now() - interval '1 day' where id = p5;
  alter table public.projects enable trigger projects_guard_update;
  perform workflow.close_expired();
  select (select status from public.applications where project_id = p5 and freelancer_id = c) || ',' ||
         (select status from public.projects where id = p5) || ',' ||
         (select count(*) from public.notifications where project_id = p5 and user_id = c and type = 'project_closed') into r2;
  r := r || case when r2 = 'deadline_rejected,closed,1' then 'T60 ok expired closed' else 'T60 FAIL ' || coalesce(r2, 'null') end || E'\n';
  begin perform pg_temp.as_user(a); perform workflow.close_expired();
    r := r || 'T61 FAIL user ran close_expired' || E'\n';
  exception when others then r := r || 'T61 ok close_expired system only: ' || sqlstate || E'\n'; end; reset role;
  -- 마이그레이션 11: insert 전 재검사, 소프트 삭제 때 대기 지원 마감
  begin
    insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p3, a, 'late', 1, 1);
    r := r || 'T62 FAIL insert into contract_pending project' || E'\n';
  exception when others then
    r := r || case when sqlerrm like '%not recruiting%' then 'T62 ok trigger rechecks project: ' || sqlstate else 'T62 FAIL other error ' || sqlerrm end || E'\n';
  end;
  perform pg_temp.as_user(a);
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '처리6', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into p6;
  reset role;
  perform pg_temp.as_user(b);
  insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p6, b, 'B6', 150, 5);
  reset role;
  perform pg_temp.as_user(a); update public.projects set deleted_at = now() where id = p6; reset role;
  select (select status from public.applications where project_id = p6 and freelancer_id = b) || ',' ||
         (select count(*) from public.notifications where project_id = p6 and user_id = b and type = 'project_closed') into r2;
  r := r || case when r2 = 'deadline_rejected,1' then 'T63 ok soft delete closes pending' else 'T63 FAIL ' || coalesce(r2, 'null') end || E'\n';
  -- 마이그레이션 20261214000001: 계약, 결제, 에스크로, 리뷰 태그
  select id into ct3 from public.contracts where project_id = p3;
  select coalesce(status, 'none') || ',' || coalesce(agreed_amount::text, 'null') into r2 from public.contracts where id = ct3;
  r := r || case when ct3 is not null and r2 = 'amount_proposed,null' then 'T64 ok accept creates contract' else 'T64 FAIL ' || coalesce(r2, 'no contract') end || E'\n';
  begin perform pg_temp.as_user(b); perform public.propose_amount(ct3, 1500000, 5);
    r := r || 'T65 FAIL freelancer proposed' || E'\n';
  exception when others then r := r || 'T65 ok only client proposes: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(a); perform public.propose_amount(ct3, 1500000, 5); reset role;
  select count(*) into n from public.notifications where contract_id = ct3 and user_id = b and type = 'amount_proposed';
  r := r || case when n = 1 then 'T66 ok amount proposed and notified' else 'T66 FAIL notifs ' || n end || E'\n';
  begin perform pg_temp.as_user(c); perform public.sign_contract(ct3);
    r := r || 'T67 FAIL non-party touched contract' || E'\n';
  exception when others then r := r || 'T67 ok non-party blocked: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(b); select public.respond_amount(ct3, true) into r2; reset role;
  r := r || case when r2 = 'awaiting_signature' then 'T68 ok freelancer agreed' else 'T68 FAIL ' || coalesce(r2, 'null') end || E'\n';
  perform pg_temp.as_user(a); select public.sign_contract(ct3) into r2; reset role;
  perform pg_temp.as_user(b); select r2 || ',' || public.sign_contract(ct3) into r2; reset role;
  r := r || case when r2 = 'awaiting_signature,awaiting_payment' then 'T69 ok both signed' else 'T69 FAIL ' || coalesce(r2, 'null') end || E'\n';
  begin perform pg_temp.as_user(b); perform public.prepare_payment(ct3);
    r := r || 'T70 FAIL freelancer prepared payment' || E'\n';
  exception when others then r := r || 'T70 ok only client pays: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(a); select order_id, amount into oid, amt from public.prepare_payment(ct3); select order_id into oid2 from public.prepare_payment(ct3); reset role;
  r := r || case when amt = 1500000 and oid = oid2 then 'T71 ok server sets amount and reuses order' else 'T71 FAIL ' || coalesce(amt::text, 'null') || ' same=' || (oid = oid2)::text end || E'\n';
  begin perform pg_temp.as_user(a); perform public.complete_payment(oid, 'pk', 1500000);
    r := r || 'T72 FAIL user completed payment' || E'\n';
  exception when others then r := r || 'T72 ok complete_payment server only: ' || sqlstate || E'\n'; end; reset role;
  set local role service_role; perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin perform public.complete_payment(oid, 'pk', 100);
    r := r || 'T73 FAIL wrong amount accepted' || E'\n';
  exception when others then r := r || 'T73 ok amount mismatch blocked: ' || sqlstate || E'\n'; end;
  perform public.complete_payment(oid, 'pk-test', 1500000);
  perform public.complete_payment(oid, 'pk-test', 1500000);
  reset role;
  select (select status from public.contracts where id = ct3) || ',' || (select status from public.projects where id = p3) || ',' ||
         (select string_agg(status || '/' || escrow_status, ' ') from public.payments where contract_id = ct3 and status = 'done') || ',' ||
         (select count(*) from public.notifications where contract_id = ct3 and type = 'payment_done') into r2;
  r := r || case when r2 = 'in_progress,in_progress,done/held,1' then 'T74 ok payment held once' else 'T74 FAIL ' || coalesce(r2, 'null') end || E'\n';
  begin perform pg_temp.as_user(a); perform public.request_delivery(ct3);
    r := r || 'T75 FAIL client requested delivery' || E'\n';
  exception when others then r := r || 'T75 ok only freelancer delivers: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(b); perform public.request_delivery(ct3); reset role;
  perform pg_temp.as_user(a); select public.approve_completion(ct3) into r2; reset role;
  select r2 || ',' || (select status from public.projects where id = p3) || ',' ||
         (select escrow_status || '/' || fee_amount || '/' || payout_amount from public.payments where contract_id = ct3 and status = 'done') into r2;
  r := r || case when r2 = 'completed,completed,released/150000/1350000' then 'T76 ok completed with 10% fee' else 'T76 FAIL ' || coalesce(r2, 'null') end || E'\n';
  begin perform pg_temp.as_user(a);
    insert into public.reviews (contract_id, reviewer_id, reviewee_id, rating, content, tags) values (ct3, a, b, 5, 'x', array['해킹']);
    r := r || 'T77 FAIL tag outside list' || E'\n';
  exception when others then r := r || 'T77 ok tag list enforced: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(a);
  insert into public.reviews (contract_id, reviewer_id, reviewee_id, rating, content, tags) values (ct3, a, b, 5, '좋아요', array['일정을 잘 지켜요']);
  reset role;
  select count(*) into n from public.notifications where user_id = b and type = 'review_received' and contract_id = ct3;
  r := r || case when n = 1 then 'T78 ok review with tag notified' else 'T78 FAIL ' || n end || E'\n';
  -- 금액 거부: 지원 거절, 프로젝트 모집 중 복귀
  perform pg_temp.as_user(a);
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '처리7', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into p7;
  reset role;
  perform pg_temp.as_user(b); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p7, b, 'B7', 150, 5); reset role;
  perform pg_temp.as_user(a); perform public.decide_application(ap.id, true) from public.applications ap where ap.project_id = p7 and ap.freelancer_id = b; reset role;
  select id into ct7 from public.contracts where project_id = p7;
  perform pg_temp.as_user(a); perform public.propose_amount(ct7, 50000, 3); reset role;
  perform pg_temp.as_user(b); perform public.respond_amount(ct7, false); reset role;
  select (select status from public.contracts where id = ct7) || ',' ||
         (select status from public.applications where project_id = p7 and freelancer_id = b) || ',' ||
         (select status from public.projects where id = p7) || ',' ||
         (select count(*) from public.notifications where contract_id = ct7 and user_id = a and type = 'amount_declined') into r2;
  r := r || case when r2 = 'amount_declined,rejected,recruiting,1' then 'T79 ok decline returns to recruiting' else 'T79 FAIL ' || coalesce(r2, 'null') end || E'\n';
  -- 다시 수락하고 서명 전 취소
  perform pg_temp.as_user(c); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p7, c, 'C7', 150, 5); reset role;
  perform pg_temp.as_user(a); perform public.decide_application(ap.id, true) from public.applications ap where ap.project_id = p7 and ap.freelancer_id = c; reset role;
  select id into ct8 from public.contracts where project_id = p7 and freelancer_id = c;
  begin perform pg_temp.as_user(c); perform public.cancel_contract(ct8);
    r := r || 'T80 FAIL freelancer cancelled' || E'\n';
  exception when others then r := r || 'T80 ok only client cancels: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(a); perform public.cancel_contract(ct8); reset role;
  select (select status from public.contracts where id = ct8) || ',' || (select status from public.projects where id = p7) into r2;
  r := r || case when r2 = 'cancelled,cancelled' then 'T81 ok cancelled before signing' else 'T81 FAIL ' || coalesce(r2, 'null') end || E'\n';
  begin perform pg_temp.as_user(a); perform public.cancel_contract(ct3);
    r := r || 'T82 FAIL cancelled after completion' || E'\n';
  exception when others then r := r || 'T82 ok no cancel after signing: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(c); select count(*) into n from public.payments where contract_id = ct3; reset role;
  r := r || case when n = 0 then 'T83 ok non-party cannot see payment' else 'T83 FAIL ' || n end || E'\n';
  -- 마이그레이션 20261214000002: AI 단가 분석 결과
  perform pg_temp.as_user(a);
  insert into public.ai_estimates (project_id, client_id, model, summary, items, total_amount)
  values (p, a, 'test', '요약', '[{"name":"로그인","description":"x","amount":100000,"reason":"y"}]'::jsonb, 100000);
  reset role; r := r || 'T84 ok owner saves estimate' || E'\n';
  begin perform pg_temp.as_user(b);
    insert into public.ai_estimates (project_id, client_id, model, summary, items, total_amount)
    values (p, b, 'test', '요약', '[{"name":"x"}]'::jsonb, 1);
    r := r || 'T85 FAIL non-owner saved estimate' || E'\n';
  exception when others then r := r || 'T85 ok non-owner cannot save: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(c); select count(*) into n from public.ai_estimates; reset role;
  r := r || case when n = 0 then 'T86 ok others cannot read estimate' else 'T86 FAIL ' || n end || E'\n';
  -- 마이그레이션 20261216000004: 등록 전 분석(프로젝트 없이 의뢰인 본인 이름으로 저장)
  perform pg_temp.as_user(a);
  insert into public.ai_estimates (project_id, client_id, model, summary, items, total_amount)
  values (null, a, 'test', '요약', '[{"name":"로그인","description":"x","amount":100000,"reason":"y"}]'::jsonb, 100000);
  reset role; r := r || 'T98 ok client saves draft estimate' || E'\n';
  begin perform pg_temp.as_user(b);
    insert into public.ai_estimates (project_id, client_id, model, summary, items, total_amount)
    values (null, b, 'test', '요약', '[{"name":"로그인","description":"x","amount":100000,"reason":"y"}]'::jsonb, 100000);
    r := r || 'T99 FAIL freelancer saved draft estimate' || E'\n';
  exception when others then r := r || 'T99 ok freelancer cannot save draft: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b);
    insert into public.ai_estimates (project_id, client_id, model, summary, items, total_amount)
    values (null, a, 'test', '요약', '[{"name":"로그인","description":"x","amount":100000,"reason":"y"}]'::jsonb, 100000);
    r := r || 'T100 FAIL saved draft as another user' || E'\n';
  exception when others then r := r || 'T100 ok cannot save draft as another user: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(c); select count(*) into n from public.ai_estimates; reset role;
  r := r || case when n = 0 then 'T101 ok others cannot read draft estimate' else 'T101 FAIL ' || n end || E'\n';
  -- 마이그레이션 20261214000003: 실패 기록과 승인 경합, 다른 결제 키
  perform pg_temp.as_user(a);
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '처리8', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into p8;
  reset role;
  perform pg_temp.as_user(b); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (p8, b, 'B8', 150, 5); reset role;
  perform pg_temp.as_user(a); perform public.decide_application(ap.id, true) from public.applications ap where ap.project_id = p8; reset role;
  select id into ct9 from public.contracts where project_id = p8;
  perform pg_temp.as_user(a); perform public.propose_amount(ct9, 200000, 5); reset role;
  perform pg_temp.as_user(b); perform public.respond_amount(ct9, true); perform public.sign_contract(ct9); reset role;
  perform pg_temp.as_user(a); perform public.sign_contract(ct9); select order_id into oid from public.prepare_payment(ct9); perform public.fail_payment(oid); reset role;
  set local role service_role; perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform public.complete_payment(oid, 'pk-9', 200000);
  reset role;
  select (select status from public.payments where order_id = oid) || ',' || (select status from public.contracts where id = ct9) into r2;
  r := r || case when r2 = 'done,in_progress' then 'T87 ok approved payment applied after fail record' else 'T87 FAIL ' || coalesce(r2, 'null') end || E'\n';
  set local role service_role; perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin perform public.complete_payment(oid, 'pk-other', 200000);
    r := r || 'T88 FAIL other key accepted' || E'\n';
  exception when others then r := r || 'T88 ok other key rejected: ' || sqlstate || E'\n'; end;
  reset role;
  -- 마이그레이션 20261215000001: 핵심 조건 변경 알림(N-05)
  perform pg_temp.as_user(a);
  insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
  values (a, '처리9', '설명', '웹 개발', array['React'], 100, 200, 10, now() + interval '7 days') returning id into x;
  reset role;
  perform pg_temp.as_user(b); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (x, b, 'B9', 150, 5); reset role;
  -- C는 지원 뒤 거절된다(대기 아님). 기간이 바뀌어도 C에게는 알림이 가지 않아야 한다(T91).
  perform pg_temp.as_user(c); insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days) values (x, c, 'C9', 160, 6); reset role;
  perform pg_temp.as_user(a); perform public.decide_application(ap.id, false) from public.applications ap where ap.project_id = x and ap.freelancer_id = c; reset role;
  perform pg_temp.as_user(a); update public.projects set title = '처리9 제목만', skills = array['React', 'SQL'] where id = x; reset role;
  select count(*) into n from public.notifications where project_id = x and type = 'project_terms_changed';
  r := r || case when n = 0 then 'T89 ok non-core edit sends no notice' else 'T89 FAIL ' || n end || E'\n';
  perform pg_temp.as_user(a); update public.projects set duration_days = 20 where id = x; reset role;
  select count(*) into n from public.notifications
    where project_id = x and type = 'project_terms_changed' and user_id = b and link = '/projects/' || x::text;
  r := r || case when n = 1 then 'T90 ok duration change notifies applicant' else 'T90 FAIL ' || n end || E'\n';
  select (select status from public.applications where project_id = x and freelancer_id = c) || ',' ||
         (select count(*) from public.notifications where project_id = x and type = 'project_terms_changed' and user_id <> b) into r2;
  r := r || case when r2 = 'rejected,0' then 'T91 ok rejected applicant and others not notified' else 'T91 FAIL ' || coalesce(r2, 'null') end || E'\n';
  -- 마이그레이션 20261216000001: 포트폴리오 이미지(RFP 5)
  perform pg_temp.as_user(b);
  update public.profiles set portfolio_images = array['https://fwjpgvivgiwwhdumkanw.supabase.co/storage/v1/object/public/portfolios/' || b::text || '/1-0.png']
    where id = b;
  reset role;
  select cardinality(portfolio_images) into n from public.profiles where id = b;
  r := r || case when n = 1 then 'T92 ok own portfolio image saved' else 'T92 FAIL ' || coalesce(n, -1) end || E'\n';
  begin perform pg_temp.as_user(b);
    update public.profiles set portfolio_images = array['https://fwjpgvivgiwwhdumkanw.supabase.co/storage/v1/object/public/portfolios/' || c::text || '/1-0.png'] where id = b;
    r := r || 'T93 FAIL other folder url accepted' || E'\n';
  exception when others then r := r || 'T93 ok other folder url rejected: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b);
    update public.profiles set portfolio_images = array(select 'https://fwjpgvivgiwwhdumkanw.supabase.co/storage/v1/object/public/portfolios/' || b::text || '/' || g || '.png' from generate_series(1, 7) g) where id = b;
    r := r || 'T94 FAIL 7 images accepted' || E'\n';
  exception when others then r := r || 'T94 ok more than 6 rejected: ' || sqlstate || E'\n'; end; reset role;
  perform pg_temp.as_user(c); update public.profiles set portfolio_images = '{}' where id = b; get diagnostics n = row_count; reset role;
  r := r || case when n = 0 then 'T95 ok other user cannot change images' else 'T95 FAIL rows=' || n end || E'\n';
  begin perform pg_temp.as_user(b);
    update public.profiles set portfolio_images = array['https://other0project.supabase.co/storage/v1/object/public/portfolios/' || b::text || '/1-0.png'] where id = b;
    r := r || 'T96 FAIL other project host accepted' || E'\n';
  exception when others then r := r || 'T96 ok other project host rejected: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b);
    update public.profiles set portfolio_images = array[null::text] where id = b;
    r := r || 'T97 FAIL null element accepted' || E'\n';
  exception when others then r := r || 'T97 ok null element rejected: ' || sqlstate || E'\n'; end; reset role;
  raise exception 'done';
exception when others then
  raise exception 'RESULT_B%', E'\n' || (select coalesce(string_agg(l, E'\n'),'') from regexp_split_to_table(r, E'\n') l where l ~ 'FAIL|T8|T9') || E'\nlines=' || (select count(*) from regexp_split_to_table(r, E'\n') l where l <> '') || 'last error: ' || sqlstate || ' ' || sqlerrm;
end $t$;


rollback;
