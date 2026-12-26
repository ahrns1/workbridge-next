# 워크브릿지 (WorkBridge)

의뢰인과 프리랜서를 잇는 외주 매칭 서비스입니다. 의뢰인이 프로젝트를 올리고, 프리랜서가 지원하고, 의뢰인이 한 명을 고르면 계약, 결제, 납품, 리뷰까지 한 곳에서 진행합니다.

- 배포 주소: https://workbridge-next.vercel.app
- 저장소: https://github.com/ahrns1/workbridge-next
- 문서: [ERD](docs/ERD.md) ([그림](docs/team1_ERD_v1.0.png)), [서버 인터페이스 명세서](docs/API.md), [DB 권한과 상태값](supabase/README.md)

## 기능

| 영역 | 기능 |
|---|---|
| 회원 | 이메일 가입과 로그인(확인 메일), Google 로그인, 비밀번호 찾기(재설정 메일), 첫 로그인 때 역할 선택(의뢰인, 프리랜서), 역할별 프로필, 프로필 이미지 업로드. 같은 이메일은 계정 하나로 연결하고 확인되지 않은 가입은 연결 때 지운다(명세서 1.6) |
| 프로젝트 | 3단계 등록, 수정(지원자가 생기면 예산과 모집 일정 잠금), 소프트 삭제, 상세, 비슷한 프로젝트 추천 |
| 탐색 | 키워드 검색, 필터 5종, 정렬 3종, 페이지당 10개, 모집 예정, 모집 중, 모집 마감 자동 표시 |
| 지원 | 지원서 제출(1인 1회), 지원자 관리, 수락(다른 대기 지원 자동 거절), 직접 거절, 모집 마감(대기 지원 일괄 거절), 마감일 자동 마감(1분마다) |
| 알림 | 새 지원, 수락, 직접 거절, 자동 거절, 모집 마감 알림, 헤더의 읽지 않은 알림 수, 누르면 읽음, 일괄 읽음 |
| 북마크 | 북마크 토글과 내 북마크 목록 |
| 계약 | 수락 때 계약 생성, 의뢰인 합의 금액 제시, 프리랜서 동의 또는 거부(거부하면 프로젝트가 다시 모집 중), 자동 생성 계약서, 양측 전자 서명, 서명 전 취소 |
| 결제 | 토스페이먼츠 테스트 결제창, 서버 승인(금액 대조, 테스트 키만), 결제 내역 |
| 에스크로 | 결제 금액 예치, 납품 요청, 완료 승인 때 수수료 10%를 뺀 금액 정산 |
| 리뷰 | 완료된 계약에서 서로 1회(별점, 역할별 태그, 내용, 수정 불가), 공개 프로필의 평균 별점과 리뷰 목록 |
| AI 단가 분석 | 프로젝트 설명을 단위 기능으로 나누고 기능별 단가와 근거, 총액을 리포트로. 총액으로 예산 반영 |

## 기술 스택

| 구분 | 선택 | 이유 |
|---|---|---|
| 웹 | Next.js App Router(서버 컴포넌트, Server Actions, Route Handler) | 화면과 서버 로직을 한 저장소에 두고, 권한 검사를 서버에서 다시 한다 |
| 데이터 | Supabase(PostgreSQL, Auth, Storage, RLS, pg_cron) | 표마다 RLS로 권한을 DB에서 막는다. 화면을 거치지 않은 요청도 같은 규칙을 지난다 |
| 세션 | `@supabase/ssr` 서버용과 브라우저용 클라이언트, `src/proxy.ts`에서 세션 갱신 | 서버 렌더링과 브라우저가 같은 세션을 읽는다 |
| 화면 | Tailwind CSS, shadcn/ui, Pretendard | |
| 결제 | 토스페이먼츠 테스트 환경, Supabase 서버 함수 `pay-confirm` | 클라이언트 키만 브라우저에 두고, 승인은 서버 함수가 금액을 대조한 뒤 한다. 시크릿 키는 함수 비밀에만 있다 |
| AI | Vercel AI SDK(`generateText` + `Output.object`), Gemini, zod | 서버 액션에서만 호출하고, 구조 검증을 통과한 결과만 저장한다. 주 모델이 붐비면(429, 5xx) 대체 모델로 넘기고, 최대 3분에서 끊는다 |
| 배포 | Vercel(GitHub 연결 자동 배포) | |

## 폴더 구조

```
src/app/            화면(App Router)과 Server Actions(src/app/actions)
src/app/auth/callback  OAuth와 확인 메일이 돌아오는 Route Handler
src/lib/            인증 보조(auth.ts), 조회(project-query.ts), 선택지(options.ts), Supabase 클라이언트
supabase/migrations 표, RLS 정책, 함수, 트리거를 만드는 SQL(순서대로 적용)
supabase/functions  결제 승인 서버 함수(pay-confirm, Deno)
supabase/tests      RLS와 업무 규칙 시험(rls_check.sql, 97개)
supabase/seed_demo.sql  시연용 시드 데이터
scripts/            ERD 생성(gen-erd.mjs), 문서 PDF와 PNG 내보내기(doc-export.mjs)
docs/               ERD, 서버 인터페이스 명세서
```

## 로컬에서 실행

1. Node.js 20 이상을 준비합니다.
2. 의존성을 설치합니다: `npm install`
3. `.env.example`을 `.env.local`로 복사하고 값을 채웁니다. `NEXT_PUBLIC_`가 붙은 값만 브라우저에 보입니다. 비밀 키에는 `NEXT_PUBLIC_`를 붙이지 않습니다.
4. 실행합니다: `npm run dev` 그리고 http://localhost:3000 을 엽니다.

| 환경변수 | 어디서 | 공개 여부 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase 대시보드 Project Settings > API Keys | 공개(데이터 보호는 RLS) |
| `NEXT_PUBLIC_TOSS_CLIENT_KEY` | 토스페이먼츠 개발자센터 테스트 키 | 공개 |
| `NEXT_PUBLIC_SITE_URL` | 배포 주소 또는 `http://localhost:3000` | 공개 |
| `TOSS_SECRET_KEY` | 토스페이먼츠 테스트 시크릿 키. Supabase 대시보드 Edge Functions > Secrets에만 둔다(Vercel에 두지 않는다) | 비공개 |
| `GOOGLE_GENERATIVE_AI_API_KEY` | AI 단가 분석용 Gemini 키(Google AI Studio). Vercel 환경변수에만 둔다 | 비공개 |
| `AI_MODEL` | 선택. AI 모델 이름(기본 `gemini-3.8-flash`) | 비공개 |
| `AI_FALLBACK_MODEL` | 선택. 주 모델이 붐빌 때 쓰는 대체 모델(기본 `gemini-3.6-flash`) | 비공개 |

## DB 재현

새 Supabase 프로젝트에서 같은 DB를 만드는 순서입니다.

1. 프로젝트를 연결합니다: `npx supabase link --project-ref <프로젝트 ref>`
2. 표, 정책, 함수를 만듭니다: `npx supabase db push` (먼저 `--dry-run`으로 적용할 파일을 봅니다)
3. 인증 설정을 맞춥니다: 대시보드 Authentication > URL Configuration에서 Redirect URLs에 `https://<배포 주소>/**`와 `http://localhost:3000/**`를 넣습니다. Google 로그인은 Authentication > Sign In / Providers > Google에 OAuth Client ID와 Secret을 넣습니다.
4. 결제 승인 함수를 배포하고 시크릿을 넣습니다: `npx supabase functions deploy pay-confirm --use-api`. 토스 테스트 시크릿 키는 Supabase 대시보드 Edge Functions > Secrets에서 이름 `TOSS_SECRET_KEY`로 넣습니다(명령 줄에 키를 쓰지 않습니다).
5. 권한 시험을 돌립니다: `npx supabase db query --linked -f supabase/tests/rls_check.sql` 결과에 FAIL 줄이 없고 `lines=101`이면 통과입니다. 시험 데이터는 모두 되돌립니다(끝의 `P0001 done` 오류는 정상 종료 표시입니다).
6. 시드 데이터를 넣습니다.
   1. 배포 화면에서 계정 두 개를 가입합니다. 하나는 의뢰인, 하나는 프리랜서 역할을 고르고 프로필을 저장합니다.
   2. `supabase/seed_demo.sql` 맨 위의 두 이메일을 그 계정으로 바꿉니다.
   3. 실행합니다: `npx supabase db query --linked -f supabase/seed_demo.sql`
   4. 프로젝트 목록에 `[시연]` 프로젝트 11개가 보이고(한 페이지 10개를 넘어 2쪽이 생깁니다), 그중 2개에 지원 1건씩이 있습니다. 의뢰인 계정의 알림에 새 지원 알림 2건이 보입니다.

## 화면 자동 시험 (Playwright)

배포 주소에서 시험 전용 계정으로 실제 화면을 누르고 확인합니다. 계정은 `.env.test.local`(git 제외)에 둡니다. 계정 3개(의뢰인 `wb-e2e-client@example.com`, 프리랜서 `wb-e2e-free1@`, `wb-e2e-free2@`)는 2026-12-16에 DB에서 이메일 확인된 상태로 만들었습니다. 비밀번호는 그 파일에만 있습니다. 운영 전에는 이 세 계정을 지웁니다(`supabase/tests/e2e_accounts_delete.sql`).

| 파일 | 시험 |
|---|---|
| `e2e/remaining.spec.ts` | 직접 거절, 모집 마감, 자동 거절(프리랜서 2명), 서명 전 계약 취소, 금액 거부 |
| `e2e/concurrency.spec.ts` | 지원 두 건 동시 수락(5회), 지원 등록과 수락 경쟁(0~40ms 무작위 지연 20회, 두 순서가 모두 나오는지 기록) |
| `e2e/storage.spec.ts` | 프로필 이미지 올리기, 공개 주소 응답, 공개 프로필 표시, 남의 폴더 쓰기 차단. 버킷에 조회 정책이 없어 올린 파일은 API로 지우지 못하고 시험 계정 폴더에 회차마다 74바이트 파일 1개가 남습니다 |
| `e2e/storage.spec.ts`(포트폴리오) | 포트폴리오 이미지 2장 올리기, 공개 프로필 표시, 남의 폴더 쓰기 차단, 1장 빼고 저장하면 버킷 파일 삭제, 끝에 모두 빼서 폴더 비움 |
| `e2e/auth-settings.spec.ts` | 이메일 확인 필수 설정(같은 이메일 계정 자동 연결의 탈취 방어 전제), 이미 가입된 이메일로 다시 가입하면 세션 없음과 기존 계정 유지 |
| `e2e/session-refresh.spec.ts` | 접근 토큰 만료(1시간) 뒤 서버 쪽 갱신으로 로그인 유지. 기다리는 동안 빈 페이지로 옮겨 브라우저 쪽 갱신을 막습니다. 약 1시간 걸려서 `E2E_LONG=1`일 때만 돕니다 |

```bash
npx playwright install chromium   # 처음 한 번
npm run test:e2e                  # 65분 시험 제외 전체
E2E_LONG=1 npx playwright test e2e/session-refresh.spec.ts
```

시험은 제목이 `E2E-`로 시작하는 프로젝트를 만듭니다. 끝나면 `npx supabase db query --remote --yes -f supabase/tests/e2e_cleanup.sql`로 그 프로젝트와 딸린 지원, 계약, 알림을 지웁니다(시험 의뢰인 계정 소유만). 결과의 `left_projects`가 0이면 끝입니다. 토스 결제창과 Google 로그인은 외부 화면이라 자동화하지 않습니다.

## 권한(RLS) 요약

표 9개 모두 RLS를 켰습니다. 브라우저가 REST로 직접 요청해도 아래 규칙을 지납니다. 자세한 내용은 [supabase/README.md](supabase/README.md)에 있습니다.

| 표 | 읽기 | 쓰기 |
|---|---|---|
| profiles | 누구나(이메일 열 제외) | 본인 행, 허용한 열만. 역할은 한 번만 |
| projects | 누구나(삭제 안 된 행) | 의뢰인만 등록, 본인만 수정, 상태 열은 서버 함수만 |
| applications | 지원자 본인과 그 프로젝트 의뢰인 | 프리랜서가 모집 중인 남의 프로젝트에 1회 |
| contracts, payments | 계약 당사자 | 서버 함수만(결제 승인 반영은 service_role만) |
| reviews | 누구나 | 완료 계약의 당사자가 상대에게 1회, 수정 없음 |
| notifications | 받는 사람 | 읽음 시각만 |
| bookmarks | 본인 | 본인 것 |
| ai_estimates | 등록한 의뢰인 | 등록한 의뢰인(서버가 구조 검증 뒤) |

## 보안 점검

- `.env*` 파일은 커밋하지 않습니다(`.gitignore`). `.env.example`만 저장소에 있습니다.
- 비밀 키(Supabase secret, 토스 시크릿, AI 키)는 브라우저 코드와 `NEXT_PUBLIC_` 변수에 없습니다.
- 결제 금액은 서버가 계약 금액과 대조한 뒤 승인합니다.
