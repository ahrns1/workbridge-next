-- 포트폴리오 이미지(RFP 5). 프리랜서가 작업 이미지를 최대 6장 올리고 공개 프로필과 지원자 목록에 보인다.
-- 버킷은 공개 읽기(공개 주소로만), 쓰기와 지우기와 조회는 본인 폴더({user_id}/)에만.
-- 조회(SELECT) 정책은 본인 폴더만 허용한다. Storage API 삭제가 파일을 찾으려면 이 정책이 필요하다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolios', 'portfolios', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy portfolios_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolios' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy portfolios_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'portfolios' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy portfolios_select_own on storage.objects for select to authenticated
  using (bucket_id = 'portfolios' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 주소 검사: Supabase 공개 주소이고, 본인 폴더 바로 아래 파일이어야 한다. 최대 6장.
create or replace function public.portfolio_images_ok(owner uuid, urls text[]) returns boolean
language sql immutable set search_path = '' as $f$
  select coalesce(cardinality(urls), 0) <= 6
     and coalesce(bool_and(u ~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/portfolios/'
                                || owner::text || '/[A-Za-z0-9._-]{1,100}$')), true)
  from unnest(urls) u
$f$;
-- 검사 제약에서 쓰므로 실행 권한은 기본(public) 그대로 둔다. 읽기만 하는 함수다.

alter table public.profiles add column portfolio_images text[] not null default '{}';
alter table public.profiles add constraint profiles_portfolio_images_ok check (public.portfolio_images_ok(id, portfolio_images));

grant select (portfolio_images) on public.profiles to anon, authenticated;
grant update (portfolio_images) on public.profiles to authenticated;
