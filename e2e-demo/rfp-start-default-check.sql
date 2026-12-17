-- RFP 답변 칸 105 "DB 기본값도 등록 시각"의 실제 실행 결과(2026-12-17).
-- 모집 시작일을 비운 채 프로젝트 한 건을 실제로 넣어 기본값이 무엇으로 채워지는지 본 뒤, 블록 예외로 즉시 되돌린다(DB에 남지 않음).
-- 실행: npx supabase db query --remote --yes -f e2e-demo/rfp-start-default-check.sql
create temp table rfp_check(item text, result text);
do $t$
declare r record; cid uuid; st text; msg text; res text;
begin
  select id into cid from auth.users where email = 'wb-e2e-client@example.com';
  begin
    insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_end_at)
    values (cid, 'E2E-0000000000-DEFAULT', '모집 시작일 기본값 확인용. 즉시 되돌림.', '웹 개발', array['React'], 10000, 20000, 10, now() + interval '5 days')
    returning recruit_start_at, created_at into r;
    res := 'recruit_start_at ' || r.recruit_start_at || ' / created_at ' || r.created_at || ' / 같음 ' || (r.recruit_start_at = r.created_at);
    raise exception 'undo';
  exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text;
    if msg = 'undo' then insert into rfp_check values ('모집 시작일을 비우고 넣은 행(되돌림)', res);
    else insert into rfp_check values ('넣기 실패', st || ' ' || left(msg, 120)); end if;
  end;
  insert into rfp_check select '되돌린 뒤 남은 행', count(*)::text from public.projects where title = 'E2E-0000000000-DEFAULT';
end $t$;
select item, result from rfp_check;
