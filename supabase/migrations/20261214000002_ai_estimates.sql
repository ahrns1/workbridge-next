-- AI 단가 분석 결과(RFP 3.5). 구조 검증(zod)을 통과한 결과만 서버가 저장한다.
-- 의뢰인 본인의 프로젝트에만 만들고, 본인만 읽는다. 수정과 삭제는 없다(새 분석은 새 행).
create table public.ai_estimates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  client_id uuid not null references public.profiles (id),
  model text not null check (char_length(model) <= 100),
  summary text not null check (char_length(summary) <= 2000),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  total_amount integer not null check (total_amount > 0),
  created_at timestamptz not null default now()
);
alter table public.ai_estimates enable row level security;
create index ai_estimates_project_idx on public.ai_estimates (project_id, created_at desc);

revoke all on public.ai_estimates from anon, authenticated;
grant select on public.ai_estimates to authenticated;
grant insert (project_id, client_id, model, summary, items, total_amount) on public.ai_estimates to authenticated;
create policy ai_estimates_select_own on public.ai_estimates for select to authenticated
  using (client_id = (select auth.uid()));
create policy ai_estimates_insert_own on public.ai_estimates for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.client_id = (select auth.uid()) and p.deleted_at is null
    )
  );
