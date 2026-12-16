-- 운영 전 정리: 화면 자동 시험 전용 계정 3개(wb-e2e-*@example.com)를 지운다. 먼저 e2e_cleanup.sql로 시험 프로젝트를 지운 뒤 실행한다.
-- profiles는 auth.users 삭제 때 연쇄 삭제된다. 남은 행이 있으면 외래키 오류로 전체가 되돌려진다.
-- 실행: npx supabase db query --remote --yes -f supabase/tests/e2e_accounts_delete.sql
begin;
select count(*) as target_accounts from auth.users where email in
  ('wb-e2e-client@example.com', 'wb-e2e-free1@example.com', 'wb-e2e-free2@example.com');
delete from public.notifications where user_id in (select id from auth.users where email like 'wb-e2e-%@example.com');
delete from auth.users where email in
  ('wb-e2e-client@example.com', 'wb-e2e-free1@example.com', 'wb-e2e-free2@example.com');
select count(*) as left_accounts from auth.users where email like 'wb-e2e-%@example.com';
commit;
