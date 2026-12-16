-- 20261216000002의 Storage 올리기 상한(정책 안 storage.objects 하위 조회)이 모든 올리기를
-- "The database schema is invalid or incompatible." 오류로 막았다(2026-12-16 17:05 화면 시험). 원래 정책으로 되돌린다.
-- 파일 수 상한은 두지 않는다. 주소 검사 보강(호스트 고정, NULL 금지)은 그대로 둔다.
drop policy if exists portfolios_insert_own on storage.objects;
create policy portfolios_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolios' and (storage.foldername(name))[1] = (select auth.uid())::text);
