-- my_role()을 API에 노출되지 않는 private 스키마로 옮긴다(보안 점검기 경고 0029 해소).
-- 정책 안에서만 쓰고, /rest/v1/rpc/my_role로 부를 수 없게 한다.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid()) and deleted_at is null;
$$;
revoke execute on function private.my_role() from public, anon;
grant execute on function private.my_role() to authenticated;

alter policy projects_insert_client on public.projects
  with check (client_id = (select auth.uid()) and private.my_role() = 'client');

alter policy applications_insert_freelancer on public.applications
  with check (
    freelancer_id = (select auth.uid())
    and private.my_role() = 'freelancer'
    and exists (
      select 1 from public.projects p
      where p.id = project_id
        and p.deleted_at is null
        and p.status = 'recruiting'
        and now() >= p.recruit_start_at and now() < p.recruit_end_at
        and p.client_id <> (select auth.uid())
    )
  );

drop function public.my_role();
