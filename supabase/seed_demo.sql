-- 워크브릿지 시연용 시드 데이터.
-- 계정은 SQL로 만들지 않는다. 화면에서 가입하고 역할과 프로필을 저장한 계정 두 개의 이메일을 아래에 넣는다.
--   의뢰인 계정 1개(역할 client), 프리랜서 계정 1개(역할 freelancer)
-- 실행: npx supabase db query --remote --yes -f supabase/seed_demo.sql
-- 결과: 의뢰인의 프로젝트 11개(카테고리 4종, 예산과 마감일이 다름, 한 페이지 10개를 넘어 2쪽이 생김), 그중 2개에 프리랜서 지원 1건씩.
-- 다시 실행해도 같은 제목의 시연 프로젝트는 한 번만 만든다. 지우려면 맨 아래 주석의 삭제 문을 쓴다.

do $$
declare
  v_client_email text := 'client@example.com';       -- 바꾼다: 의뢰인 계정 이메일
  v_freelancer_email text := 'freelancer@example.com'; -- 바꾼다: 프리랜서 계정 이메일
  v_client uuid;
  v_freelancer uuid;
  v_project uuid;
  r record;
begin
  select p.id into v_client from public.profiles p join auth.users u on u.id = p.id
   where u.email = v_client_email and p.role = 'client';
  select p.id into v_freelancer from public.profiles p join auth.users u on u.id = p.id
   where u.email = v_freelancer_email and p.role = 'freelancer';
  if v_client is null then raise exception '의뢰인 계정이 없거나 역할이 client가 아닙니다: %', v_client_email; end if;
  if v_freelancer is null then raise exception '프리랜서 계정이 없거나 역할이 freelancer가 아닙니다: %', v_freelancer_email; end if;

  for r in select * from (values
    ('[시연] 쇼핑몰 관리자 페이지 리뉴얼', '웹 개발', array['React','Next.js','TypeScript'], 300, 500, 30, 14, true,
     '상품, 주문, 회원 관리 화면 12개를 새 디자인으로 바꿉니다. API는 이미 있습니다.'),
    ('[시연] 예약 앱 백엔드 API', '웹 개발', array['Node.js','SQL','AWS'], 400, 800, 45, 21, true,
     '병원 예약 앱의 예약, 취소, 알림 API를 만듭니다. 관리자용 통계 API 포함.'),
    ('[시연] 브랜드 로고와 명함 디자인', '디자인', array['Illustrator','Figma'], 50, 120, 14, 7, false,
     '카페 브랜드의 로고 시안 3종과 명함 디자인을 의뢰합니다.'),
    ('[시연] 앱 화면 UI 디자인 20장', '디자인', array['Figma'], 150, 250, 21, 10, false,
     '운동 기록 앱의 주요 화면 20장을 Figma로 디자인합니다. 디자인 시스템 포함.'),
    ('[시연] 제품 소개 영상 1분 편집', '영상', array['Premiere Pro','After Effects'], 80, 150, 10, 5, false,
     '촬영 원본을 받아 1분 길이 제품 소개 영상으로 편집합니다. 자막과 모션 포함.'),
    ('[시연] 사내 문서 정리 자동화', '기타', array['Python'], 100, 200, 20, 12, false,
     '엑셀 보고서를 매주 모아 요약 문서를 만드는 스크립트를 의뢰합니다.'),
    ('[시연] 학원 수강 신청 웹사이트', '웹 개발', array['Vue.js','Spring','Java'], 500, 900, 60, 18, false,
     '수강 과목 조회, 신청, 결제 확인 화면과 관리자 수강생 관리 화면을 만듭니다.'),
    ('[시연] 동네 가게 주문 앱(안드로이드, iOS)', '웹 개발', array['Flutter','Kotlin','Swift'], 600, 1000, 60, 20, false,
     '메뉴 조회와 포장 주문, 주문 알림이 되는 앱을 만듭니다. 서버는 이미 있습니다.'),
    ('[시연] 데이터 대시보드 화면 구축', '웹 개발', array['React','TypeScript','Python','Django'], 350, 600, 30, 9, false,
     '매출과 재고 데이터를 차트로 보여 주는 사내 대시보드를 만듭니다. 데이터 API 포함.'),
    ('[시연] 상세페이지 디자인 3종', '디자인', array['Photoshop','Figma'], 60, 100, 7, 4, false,
     '온라인 쇼핑몰 상품 3개의 상세페이지를 디자인합니다. 사진은 제공합니다.'),
    ('[시연] 유튜브 채널 인트로 모션', '영상', array['After Effects'], 40, 80, 7, 3, false,
     '채널 로고가 들어간 5초 인트로 모션 영상을 만듭니다.')
  ) as t(title, category, skills, bmin, bmax, days, open_days, with_application, description)
  loop
    if exists (select 1 from public.projects where client_id = v_client and title = r.title and deleted_at is null) then
      continue;
    end if;
    insert into public.projects (client_id, title, description, category, skills, budget_min, budget_max, duration_days,
                                 recruit_start_at, recruit_end_at)
    values (v_client, r.title, r.description, r.category, r.skills, r.bmin * 10000, r.bmax * 10000, r.days,
            date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul',
            (date_trunc('day', now() at time zone 'Asia/Seoul') + make_interval(days => r.open_days + 1)) at time zone 'Asia/Seoul' - interval '1 second')
    returning id into v_project;
    if r.with_application then
      insert into public.applications (project_id, freelancer_id, cover_letter, proposed_amount, proposed_days)
      values (v_project, v_freelancer, '비슷한 작업을 3번 해 봤습니다. 포트폴리오를 확인해 주세요.', r.bmin * 10000 + 500000, r.days);
    end if;
  end loop;
end $$;

-- 삭제(시연 데이터만, 지원과 알림을 먼저 지운다):
-- delete from public.notifications where project_id in (select id from public.projects where title like '[시연]%');
-- delete from public.applications where project_id in (select id from public.projects where title like '[시연]%');
-- delete from public.projects where title like '[시연]%';
