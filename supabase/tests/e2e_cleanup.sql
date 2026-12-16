-- 화면 자동 시험(e2e) 뒤 정리: 시험 의뢰인 계정이 만든 "E2E-" 프로젝트와 딸린 알림, 계약, 지원을 지운다.
-- 실행: npx supabase db query --remote --yes -f supabase/tests/e2e_cleanup.sql
-- 결제나 리뷰가 딸린 계약이 있으면 외래키 오류로 트랜잭션 전체가 되돌려진다(아무것도 지우지 않음). 화면 자동 시험은 결제를 하지 않는다.
begin;
create temp table e2e_p on commit drop as
  select p.id from public.projects p join auth.users u on u.id = p.client_id
  where p.title like 'E2E-%' and u.email = 'wb-e2e-client@example.com';
delete from public.notifications where project_id in (select id from e2e_p);
delete from public.contracts where project_id in (select id from e2e_p);
delete from public.applications where project_id in (select id from e2e_p);
delete from public.projects where id in (select id from e2e_p);
select (select count(*) from public.projects where title like 'E2E-%') left_projects,
       (select count(*) from public.notifications n join auth.users u on u.id=n.user_id where u.email like 'wb-e2e-%') left_test_notifs;
commit;
