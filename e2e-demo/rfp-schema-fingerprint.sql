-- RFP 답변 칸 210 "마이그레이션으로 DB를 다시 만들 수 있다"의 실제 동작 결과(2026-12-17).
-- 빈 로컬 DB에 supabase/migrations 20개를 적용한 결과와 배포 DB의 구조를 같은 조회로 뽑아 줄 단위로 대조한다.
-- 행 데이터는 보지 않는다. 구조만 본다: 표와 열, 제약, 색인, RLS, 정책, 트리거, 함수 본문 지문, 뷰 정의 지문, 권한, 예약 작업, 저장소 버킷과 정책.
-- 실행(배포 DB): npx supabase db query --remote --yes --output-format csv -f e2e-demo/rfp-schema-fingerprint.sql
-- 실행(로컬 DB): docker exec -i supabase_db_workbridge-next psql -U postgres -At -f - < e2e-demo/rfp-schema-fingerprint.sql
with s(n) as (values ('public'), ('private'), ('pubcalc'), ('workflow')),
lines(line) as (
  select 'table ' || c.table_schema || '.' || c.table_name || '.' || c.column_name || ' ' || c.data_type
         || ' null=' || c.is_nullable || ' default=' || coalesce(c.column_default, '-')
    from information_schema.columns c where c.table_schema in (select n from s)
  union all
  select 'constraint ' || n.nspname || '.' || r.relname || ' ' || co.conname || ' ' || pg_get_constraintdef(co.oid)
    from pg_constraint co join pg_class r on r.oid = co.conrelid join pg_namespace n on n.oid = r.relnamespace
   where n.nspname in (select n from s)
  union all
  select 'index ' || schemaname || '.' || indexname || ' ' || indexdef from pg_indexes where schemaname in (select n from s)
  union all
  select 'rls ' || n.nspname || '.' || r.relname || ' enabled=' || r.relrowsecurity || ' forced=' || r.relforcerowsecurity
    from pg_class r join pg_namespace n on n.oid = r.relnamespace where r.relkind = 'r' and n.nspname in (select n from s)
  union all
  select 'policy ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || cmd || ' ' || array_to_string(roles, ',')
         || ' using=' || coalesce(qual, '-') || ' check=' || coalesce(with_check, '-')
    from pg_policies where schemaname in (select n from s) or (schemaname = 'storage' and tablename = 'objects')
  union all
  select 'trigger ' || pg_get_triggerdef(t.oid)
    from pg_trigger t join pg_class r on r.oid = t.tgrelid join pg_namespace n on n.oid = r.relnamespace
   where not t.tgisinternal and n.nspname in (select n from s)
  union all
  select 'function ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') returns '
         || pg_get_function_result(p.oid) || ' secdef=' || p.prosecdef || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-')
         || ' body_md5=' || md5(p.prosrc)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in (select n from s)
  union all
  select 'view ' || schemaname || '.' || viewname || ' def_md5=' || md5(definition) from pg_views where schemaname in (select n from s)
  union all
  select 'grant ' || table_schema || '.' || table_name || ' ' || grantee || ' ' || privilege_type
    from information_schema.role_table_grants
   where table_schema in (select n from s) and grantee in ('anon', 'authenticated', 'service_role')
  union all
  select 'colgrant ' || table_schema || '.' || table_name || '.' || column_name || ' ' || grantee || ' ' || privilege_type
    from information_schema.column_privileges
   where table_schema in (select n from s) and grantee in ('anon', 'authenticated')
  union all
  select 'execute ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') ' || r.rolname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace cross join pg_roles r
   where n.nspname in (select n from s) and r.rolname in ('anon', 'authenticated') and has_function_privilege(r.oid, p.oid, 'execute')
  union all
  -- auth 스키마 트리거(가입 때 profiles를 만드는 트리거 등). 2026-12-17 비판적 사고 검수 반영.
  select 'authtrigger ' || pg_get_triggerdef(t.oid)
    from pg_trigger t join pg_class r on r.oid = t.tgrelid join pg_namespace n on n.oid = r.relnamespace
   where not t.tgisinternal and n.nspname = 'auth'
  union all
  select 'eventtrigger ' || evtname || ' ' || evtevent || ' ' || evtfoid::regproc::text || ' enabled=' || evtenabled::text from pg_event_trigger
  union all
  select 'extension ' || extname || ' ' || extversion from pg_extension
  union all
  select 'cron ' || jobname || ' ' || schedule || ' ' || md5(command) from cron.job
  union all
  select 'bucket ' || id || ' public=' || public || ' limit=' || coalesce(file_size_limit::text, '-')
         || ' mime=' || coalesce(array_to_string(allowed_mime_types, ','), '-') from storage.buckets
)
select line from lines order by line;
