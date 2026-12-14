-- ERD 생성용 읽기 전용 조회. scripts/gen-erd.mjs가 결과(JSON)를 읽는다.
with t as (select unnest(array['profiles','projects','applications','contracts','payments','reviews','notifications','bookmarks','ai_estimates']) as name),
cols as (
  select c.table_name, c.ordinal_position, c.column_name, c.data_type, c.udt_name, c.is_nullable, c.column_default
  from information_schema.columns c join t on t.name = c.table_name
  where c.table_schema = 'public'
),
keys as (
  select tc.table_name, kcu.column_name, tc.constraint_type,
         ccu.table_schema as ref_schema, ccu.table_name as ref_table, ccu.column_name as ref_column
  from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
  left join information_schema.constraint_column_usage ccu
    on tc.constraint_type = 'FOREIGN KEY' and ccu.constraint_name = tc.constraint_name
  join t on t.name = tc.table_name
  where tc.table_schema = 'public' and tc.constraint_type in ('PRIMARY KEY','FOREIGN KEY','UNIQUE')
)
select 'col' as kind, table_name, ordinal_position as pos, column_name, udt_name as type, is_nullable, column_default,
       null::text as constraint_type, null::text as ref_table, null::text as ref_column from cols
union all
select 'key', table_name, null, column_name, null, null, null, constraint_type, ref_schema || '.' || ref_table, ref_column from keys
order by 2, 1, 3;
