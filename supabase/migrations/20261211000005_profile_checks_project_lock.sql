-- 비판적 사고 검수(2026-12-11) 반영.
-- 1. 브라우저가 REST로 profiles를 직접 고쳐도 형식 검사를 피하지 못하게 DB 제약을 둔다.
alter table public.profiles
  add constraint profiles_avatar_url_https check (avatar_url is null or (avatar_url ~ '^https://[^\s]+$' and char_length(avatar_url) <= 500)),
  add constraint profiles_website_url_http check (website_url is null or (website_url ~ '^https?://[^\s]+$' and char_length(website_url) <= 300)),
  add constraint profiles_portfolio_url_http check (portfolio_url is null or (portfolio_url ~ '^https?://[^\s]+$' and char_length(portfolio_url) <= 300)),
  add constraint profiles_business_field_list check (business_field is null or business_field in
    ('IT·플랫폼', '커머스', '교육', '금융', '헬스케어', '미디어·콘텐츠', '제조', '공공', '기타')),
  add constraint profiles_categories_list check (categories <@ array['웹 개발', '디자인', '영상', '기타']::text[]),
  add constraint profiles_skills_size check (cardinality(skills) <= 20);

-- 2. 지원자가 생기면 모집 시작일도 잠근다. 계약 단계(모집 중과 모집 마감 밖)에서는 내용을 고치지 못한다.
create or replace function public.projects_guard_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status not in ('recruiting', 'closed')
     and (new.title, new.description, new.category, new.skills, new.budget_min, new.budget_max, new.duration_days,
          new.recruit_start_at, new.recruit_end_at, new.deleted_at)
         is distinct from
         (old.title, old.description, old.category, old.skills, old.budget_min, old.budget_max, old.duration_days,
          old.recruit_start_at, old.recruit_end_at, old.deleted_at)
     and current_user in ('anon', 'authenticated') then
    raise exception 'project content is locked after a contract starts' using errcode = 'check_violation';
  end if;
  if (new.budget_min, new.budget_max, new.recruit_start_at, new.recruit_end_at)
     is distinct from (old.budget_min, old.budget_max, old.recruit_start_at, old.recruit_end_at)
     and exists (select 1 from public.applications a where a.project_id = old.id) then
    raise exception 'budget and schedule are locked after the first application' using errcode = 'check_violation';
  end if;
  if new.deleted_at is not null and old.deleted_at is null and old.status not in ('recruiting', 'closed') then
    raise exception 'project can be deleted only before a contract' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.projects_guard_update() from public, anon, authenticated;
