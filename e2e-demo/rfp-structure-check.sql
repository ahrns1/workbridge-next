-- RFP 답변의 구조 칸(71, 190, 200, 202~209)과 역할 칸(70)에 붙일 실제 실행 결과(2026-12-17).
-- 배포 DB에서 실제로 값을 넣어 보고 결과를 적는다. 쓰기는 블록마다 'undo' 예외로 즉시 되돌려 DB에 남지 않는다.
-- 실행: npx supabase db query --remote --yes -f e2e-demo/rfp-structure-check.sql
create temp table rfp_check(n int, item text, result text);

do $t$
declare st text; msg text; pid uuid; pay uuid; n int := 0;
begin
  -- 70: 역할에 정해진 두 값 밖의 값을 넣어 본다.
  select id into pid from public.profiles where role is null limit 1;
  if pid is null then select id into pid from public.profiles limit 1; end if;
  begin
    update public.profiles set role = 'admin' where id = pid;
    raise exception 'undo';
  exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text;
    insert into rfp_check values (1, '70 역할에 admin 넣기', case when msg = 'undo' then 'FAIL 들어감' else 'ok 거부 ' || st end);
  end;
  foreach msg in array array['client', 'freelancer'] loop
    begin
      update public.profiles set role = msg where id = (select id from public.profiles where role is null limit 1);
      get diagnostics n = row_count;
      raise exception 'undo';
    exception when others then get stacked diagnostics st = returned_sqlstate;
      insert into rfp_check values (2, '70 역할 없는 계정에 ' || msg || ' 넣기', case when st = 'P0001' then 'ok 들어감(행 ' || n || ', 되돌림)' else '거부 ' || st end);
    end;
  end loop;

  -- 71, 202: profiles 기본키와 auth.users 참조, 실제 계정 수와 프로필 수.
  insert into rfp_check select 3, '71 profiles 제약 ' || contype::text, pg_get_constraintdef(oid)
    from pg_constraint where conrelid = 'public.profiles'::regclass and contype in ('p', 'f');
  insert into rfp_check select 4, '71 계정 수와 프로필 수',
    'auth.users ' || (select count(*) from auth.users) || ', profiles ' || (select count(*) from public.profiles)
    || ', 프로필 없는 계정 ' || (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id))
    || ', 계정 없는 프로필 ' || (select count(*) from public.profiles p where not exists (select 1 from auth.users u where u.id = p.id));

  -- 190: 예치 상태에 refunded를 넣어 보고, 없는 값도 넣어 본다.
  select id into pay from public.payments limit 1;
  begin
    update public.payments set escrow_status = 'refunded' where id = pay;
    raise exception 'undo';
  exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text;
    insert into rfp_check values (5, '190 예치 상태에 refunded 넣기', case when msg = 'undo' then 'ok 들어감(되돌림)' else '거부 ' || st || ' ' || left(msg, 60) end);
  end;
  begin
    update public.payments set escrow_status = 'no_such_state' where id = pay;
    raise exception 'undo';
  exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text;
    insert into rfp_check values (6, '190 예치 상태에 없는 값 넣기', case when msg = 'undo' then 'FAIL 들어감' else 'ok 거부 ' || st end);
  end;

  -- 200: 공개 스키마의 표 전체(이름을 미리 고르지 않는다).
  insert into rfp_check select 7, '200 공개 스키마 표 전체', string_agg(table_name, ', ' order by table_name)
    from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE';

  -- 202~209: 표마다 실제 행 수와 RFP가 요구한 열.
  insert into rfp_check values
    (8, '202 profiles', (select count(*) from public.profiles) || '행, 역할 열 ' || case when exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='role') then '있음' else '없음' end || ', 역할 값별 ' || (select string_agg(coalesce(role, '미선택') || ' ' || c, ', ') from (select role, count(*) c from public.profiles group by 1) x)),
    (9, '203 projects', (select count(*) from public.projects) || '행'),
    (10, '204 applications', (select count(*) from public.applications) || '행'),
    (11, '205 contracts', (select count(*) from public.contracts) || '행, 서명 시각이 둘 다 찬 계약 ' || (select count(*) from public.contracts where freelancer_signed_at is not null and client_signed_at is not null) || ', 합의 금액이 찬 계약 ' || (select count(*) from public.contracts where agreed_amount is not null)),
    (12, '206 payments', (select count(*) from public.payments) || '행, 예치 상태별 ' || (select string_agg(escrow_status || ' ' || c, ', ') from (select escrow_status, count(*) c from public.payments group by 1) x)),
    (13, '207 reviews', (select count(*) from public.reviews) || '행'),
    (14, '208 notifications', (select count(*) from public.notifications) || '행, 읽음 표시된 알림 ' || (select count(*) from public.notifications where read_at is not null)),
    (15, '209 bookmarks', (select count(*) from public.bookmarks) || '행');
end $t$;

select item, result from rfp_check order by n, item;
