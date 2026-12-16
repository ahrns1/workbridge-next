-- 포트폴리오 이미지 보강(2026-12-16 검수 반영).
-- 1) 주소 검사: 호스트를 이 프로젝트로 고정, 배열 안 NULL 금지, 파일 이름은 영문자나 숫자로 시작(".." 금지).
-- 2) Storage 올리기: 본인 폴더 파일 수 12개 미만일 때만. 이 정책은 모든 올리기를 막아 20261216000003에서 되돌렸다.
create or replace function public.portfolio_images_ok(owner uuid, urls text[]) returns boolean
language sql immutable set search_path = '' as $f$
  select coalesce(cardinality(urls), 0) <= 6
     and array_position(urls, null) is null
     and coalesce(bool_and(u ~ ('^https://fwjpgvivgiwwhdumkanw\.supabase\.co/storage/v1/object/public/portfolios/'
                                || owner::text || '/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$')), true)
  from unnest(urls) u
$f$;

drop policy if exists portfolios_insert_own on storage.objects;
create policy portfolios_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'portfolios'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select count(*) from storage.objects o
         where o.bucket_id = 'portfolios' and (storage.foldername(o.name))[1] = (select auth.uid())::text) < 12
  );
