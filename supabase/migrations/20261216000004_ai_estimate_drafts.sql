-- 등록 전 AI 단가 분석(2026-12-16 피드백 반영): 예산을 정하기 전에 분석할 수 있도록,
-- 프로젝트가 아직 없는 분석은 project_id 없이 의뢰인 본인 이름으로 저장한다.
-- 저장된 분석은 본인만 읽는다(기존 select 정책 그대로). 하루 횟수 상한은 서버가 이 행으로 센다.
alter table public.ai_estimates alter column project_id drop not null;
create index if not exists ai_estimates_client_idx on public.ai_estimates (client_id, created_at desc);

drop policy if exists ai_estimates_insert_own on public.ai_estimates;
create policy ai_estimates_insert_own on public.ai_estimates for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and (
      (project_id is null and exists (
        select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role = 'client'))
      or exists (
        select 1 from public.projects p
        where p.id = project_id and p.client_id = (select auth.uid()) and p.deleted_at is null)
    )
  );
