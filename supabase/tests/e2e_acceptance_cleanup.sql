-- 수용 기준 빈틈 시험(e2e/acceptance-gaps.spec.ts) 뒤 정리(2026-12-17).
-- 시험 의뢰인 계정이 만든 "E2E-" 프로젝트와 딸린 알림, 리뷰, 결제, 계약, 지원, 북마크, AI 분석을 지운다.
-- 프로젝트는 시험 코드의 제목 형식(E2E-월일시분초-)만, 계정은 최근 2일 안에 만든 것만 대상으로 한다. profiles는 auth.users 삭제 때 연쇄 삭제된다.
-- 그 뒤 이번 시험이 화면에서 새로 가입한 계정(wb-e2e-new-*@example.com)과 가입 탐색 계정(e2e-signup-*@example.com)을 지운다.
-- 실행: npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql
begin;
create temp table e2e_p on commit drop as
  select p.id from public.projects p join auth.users u on u.id = p.client_id
  where p.title ~ '^E2E-[0-9]{10}-' and u.email = 'wb-e2e-client@example.com';
create temp table e2e_u on commit drop as
  select id from auth.users
  where (email like 'wb-e2e-new-%@example.com' or email like 'e2e-signup-%@example.com')
    and created_at > now() - interval '2 days';
create temp table e2e_c on commit drop as
  select id from public.contracts where project_id in (select id from e2e_p);
-- 삭제 전 건수 확인: 한 회차 시험은 프로젝트 3개, 새 계정 1개를 만든다. 기대보다 많으면 아무것도 지우지 않고 멈춘다.
do $$
begin
  if (select count(*) from e2e_p) > 20 or (select count(*) from e2e_u) > 10 or (select count(*) from e2e_c) > 10 then
    raise exception '정리 대상이 기대보다 많습니다: 프로젝트 %, 계정 %, 계약 %',
      (select count(*) from e2e_p), (select count(*) from e2e_u), (select count(*) from e2e_c);
  end if;
end $$;
delete from public.notifications where project_id in (select id from e2e_p) or contract_id in (select id from e2e_c) or user_id in (select id from e2e_u);
delete from public.reviews where contract_id in (select id from e2e_c);
delete from public.payments where contract_id in (select id from e2e_c);
delete from public.contracts where id in (select id from e2e_c);
delete from public.applications where project_id in (select id from e2e_p) or freelancer_id in (select id from e2e_u);
delete from public.bookmarks where project_id in (select id from e2e_p);
delete from public.ai_estimates where project_id in (select id from e2e_p);
delete from public.projects where id in (select id from e2e_p);
delete from auth.users where id in (select id from e2e_u);
select (select count(*) from public.projects where title like 'E2E-%') left_projects,
       (select count(*) from auth.users where email like 'wb-e2e-new-%' or email like 'e2e-signup-%') left_new_users;
commit;
