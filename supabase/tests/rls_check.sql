-- 다른 계정 RLS 시험 (RFP 8.1-2). 47개 항목.
-- 실행: npx supabase db query --remote --yes -f supabase/tests/rls_check.sql
-- auth.users의 앞 세 계정을 A(의뢰인), B, C(프리랜서)로 쓴다. 계정은 3개 이상 있어야 한다.
-- 모든 변경은 트랜잭션 안에서 하고, 끝에 결과를 오류(RESULT_B)로 내보내 전부 되돌린다. 서버에 남는 것은 없다.
-- 판정: 결과에 FAIL 줄이 없고 lines=47이면 통과다.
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
  perform pg_temp.as_user(a); select count(*) into n from public.applications; reset role; r := r || 'T11 owner sees apps=' || n || ' (2)' || E'\n';
  perform pg_temp.as_user(b); select count(*) into n from public.applications; reset role; r := r || 'T12 B sees apps=' || n || ' (1)' || E'\n';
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
  perform pg_temp.as_user(a); select count(*) into n from public.notifications; reset role; r := r || 'T18 A sees B notif=' || n || ' (0)' || E'\n';
  perform pg_temp.as_user(b); update public.notifications set read_at = now() where user_id = b; get diagnostics n = row_count; reset role;
  r := r || 'T19 B mark read rows=' || n || ' (1)' || E'\n';
  begin perform pg_temp.as_user(b); update public.notifications set link = '/x' where user_id = b;
    r := r || 'T20 FAIL link writable' || E'\n';
  exception when others then r := r || 'T20 ok only read_at writable: ' || sqlstate || E'\n'; end; reset role;
  begin perform pg_temp.as_user(b); insert into public.notifications (user_id, type, link) values (a, 'project_closed', '/');
    r := r || 'T21 FAIL user created notif' || E'\n';
  exception when others then r := r || 'T21 ok user cannot create notif: ' || sqlstate || E'\n'; end; reset role;

  -- 북마크
  perform pg_temp.as_user(b); insert into public.bookmarks (user_id, project_id) values (b, p); reset role;
  perform pg_temp.as_user(c); select count(*) into n from public.bookmarks; reset role; r := r || 'T22 C sees B bookmark=' || n || ' (0)' || E'\n';
  begin perform pg_temp.as_user(c); insert into public.bookmarks (user_id, project_id) values (b, p);
    r := r || 'T23 FAIL bookmark for other' || E'\n';
  exception when others then r := r || 'T23 ok bookmark only own: ' || sqlstate || E'\n'; end; reset role;

  -- 계약과 결제(서버가 만든다고 가정)
  insert into public.contracts (project_id, application_id, client_id, freelancer_id, agreed_amount, duration_days)
  select p, id, a, b, 150, 5 from public.applications where project_id = p and freelancer_id = b returning id into ct;
  insert into public.payments (contract_id, payer_id, order_id, amount) values (ct, a, 'test-order-1', 150);
  perform pg_temp.as_user(c); select count(*) into n from public.contracts; reset role; r := r || 'T24 C sees contract=' || n || ' (0)' || E'\n';
  perform pg_temp.as_user(b); select count(*) into n from public.payments; reset role; r := r || 'T25 B sees payment=' || n || ' (1)' || E'\n';
  perform pg_temp.as_user(c); select count(*) into n from public.payments; reset role; r := r || 'T26 C sees payment=' || n || ' (0)' || E'\n';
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
  raise exception 'done';
exception when others then
  raise exception 'RESULT_B%', E'\n' || (select coalesce(string_agg(l, E'\n'),'') from regexp_split_to_table(r, E'\n') l where l ~ 'FAIL|T39|T4') || E'\nlines=' || (select count(*) from regexp_split_to_table(r, E'\n') l where l <> '') || 'last error: ' || sqlstate || ' ' || sqlerrm;
end $t$;


rollback;
