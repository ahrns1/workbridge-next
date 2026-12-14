# 워크브릿지 서버 인터페이스 명세서

- 대상: Server Actions(`src/app/actions/`), Route Handlers(`src/app/**/route.ts`), DB 함수(`supabase/migrations/`), 예약 작업, Storage.
- 공통 인증: 모든 서버 코드는 `@supabase/ssr` 서버 클라이언트로 요청 쿠키의 세션을 읽는다(`getClaims`). 브라우저가 보낸 사용자 id를 믿지 않는다. 세션이 없으면 `/login?next=<원래 주소>`로 보낸다.
- 공통 권한: 서버 코드의 검사와 별도로, DB의 RLS 정책과 트리거가 같은 규칙을 다시 막는다. 서버 코드를 거치지 않은 REST 요청도 같은 규칙을 지난다.
- 공통 출력: 폼 액션은 `{ error?: string, notice?: string }`를 돌려주거나 `redirect`한다. DB 오류 원문은 화면에 내보내지 않고 사용자 말로 바꾼다.
- 금액 단위: 화면 입력은 만 원, DB 저장은 원.

## 1. 인증

### 1.1 `signIn` (Server Action, `actions/auth.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | `email`, `password`, `next`(로그인 뒤 갈 사이트 안 경로) |
| 출력 | 성공: `redirect(next)`. 역할이 없으면 `/onboarding/role?next=...`. 실패: `{ error }`(비밀번호 틀림, 메일 미확인, 요청 과다) |
| 인증 | 없음(로그인 동작) |
| 권한 | 누구나 |
| 부수 효과 | Supabase Auth 세션 쿠키 생성. `next`는 `safeNext`로 사이트 안 경로만 허용 |

### 1.2 `signUp` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | `name`(1~50자), `email`, `password`(8자 이상) |
| 출력 | 확인 메일 발송 뒤 `{ notice }`. 실패: `{ error }` |
| 인증 | 없음 |
| 권한 | 누구나 |
| 부수 효과 | `auth.users` 생성, 트리거가 `profiles` 행 생성(역할 null). 확인 메일의 링크는 `/auth/callback?next=/`. 비밀번호는 Supabase Auth만 저장한다(앱 표에 없음) |

### 1.3 `signOut` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | 없음 |
| 출력 | `redirect("/")` |
| 인증 | 세션 |
| 부수 효과 | Auth 세션 종료, 쿠키 삭제 |

### 1.4 `GET /auth/callback` (Route Handler, OAuth Callback)

| 항목 | 내용 |
|---|---|
| 입력 | 쿼리 `code`(OAuth 또는 확인 메일의 인증 코드), `next` |
| 출력 | 성공: 302로 `next` 또는 역할 선택. 실패: 302로 `/login?error=provider|callback&next=...` |
| 인증 | `code`를 세션으로 교환(`exchangeCodeForSession`, PKCE) |
| 권한 | 누구나 |
| 부수 효과 | 세션 쿠키 생성. 외부 주소 `next`는 버리고 `/`로 보낸다(시험 W17) |

### 1.5 세션 갱신 (`src/proxy.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | 모든 페이지 요청(정적 파일 제외) |
| 출력 | 갱신된 세션 쿠키를 실은 응답 |
| 부수 효과 | 만료가 가까운 토큰을 갱신한다 |

## 2. 프로필

### 2.1 `chooseRole` (Server Action, `actions/profile.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | `role`(`client` 또는 `freelancer`), `next` |
| 출력 | `redirect("/me/profile?next=...&first=1")` |
| 인증 | 세션 필수 |
| 권한 | 본인 행, 역할이 비어 있을 때만(`role is null` 조건). 열 권한과 트리거가 역할 변경을 막는다(시험 T03) |
| 부수 효과 | `profiles.role` 1회 설정 |

### 2.2 `saveProfile` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | 공통 `name`, `bio`, `avatar_url`. 의뢰인 `company_name`, `business_field`, `business_field_etc`, `website_url`. 프리랜서 `categories[]`, `skills[]`, `skills_custom`, `career_years`, `hourly_rate`, `portfolio_url` |
| 출력 | `next`가 있으면 그곳으로 `redirect`(프로필 완성 뒤 원래 액션 복귀). 없으면 `{ notice }`. 실패: `{ error }` |
| 인증 | 세션 필수, 역할 필수 |
| 권한 | 본인 행만(RLS). 이미지 주소는 본인 Storage 폴더의 공개 주소만 허용 |
| 부수 효과 | `profiles` 갱신. 기술 이름은 `normalizeSkills`로 통일(예: reactjs → React) |

### 2.3 프로필 이미지 올리기 (Storage, 브라우저 → `avatars` 버킷)

| 항목 | 내용 |
|---|---|
| 입력 | 이미지 파일(PNG, JPG, WEBP, 2MB 이하) |
| 출력 | 공개 주소. 화면이 `avatar_url` 칸에 넣고 `saveProfile`이 저장 |
| 인증 | 세션 필수 |
| 권한 | 본인 폴더 `{user_id}/`에만 쓰기와 삭제(Storage 정책) |

## 3. 프로젝트

### 3.1 `createProject` (Server Action, `actions/project.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | 1단계 `title`, `category`, `description`. 2단계 `budget_min`, `budget_max`(만 원), `duration_days`, `recruit_start`, `recruit_end`(날짜). 3단계 `skills[]`, `skills_custom` |
| 출력 | 성공: `redirect("/projects/{id}?created=1")`. 실패: `{ error, step }`(틀린 단계를 다시 연다) |
| 인증 | 세션 필수. 역할이 없으면 역할 선택, 프로필이 덜 찼으면 프로필로 보낸 뒤 돌아온다 |
| 권한 | 의뢰인만(서버 검사와 RLS, 시험 T05, T06) |
| 부수 효과 | `projects` 행 생성, 상태 `recruiting` |

### 3.2 `updateProject` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | `id`와 3.1과 같은 칸 |
| 출력 | 성공: `redirect("/projects/{id}?updated=1")`. 실패: `{ error, step }` |
| 인증 | 세션 필수 |
| 권한 | 등록한 의뢰인만. 지원자가 있으면 예산과 모집 일정은 바꾸지 않는다(서버가 값을 읽지 않고, 트리거가 다시 막는다, 시험 T14, T37). 계약 단계부터는 수정 불가(T38) |
| 부수 효과 | `projects` 갱신 |

### 3.3 `deleteProject` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | `id` |
| 출력 | `redirect("/projects?deleted=1")`. 실패: `redirect("/projects/{id}?error=forbidden|locked")` |
| 인증 | 세션 필수 |
| 권한 | 등록한 의뢰인만, 계약 전만 |
| 부수 효과 | 소프트 삭제(`deleted_at`). 트리거가 대기 지원을 마감 거절하고 지원자에게 알린다(T63) |

### 3.4 목록과 상세 조회 (서버 컴포넌트 → 뷰 `project_list`)

| 항목 | 내용 |
|---|---|
| 입력 | 쿼리 `q`(키워드, 제목과 설명), 필터 5종 `category`, `skill`(여러 개), `budget_min`과 `budget_max`(만 원), `deadline`(이 날까지 마감), `phase`(upcoming, open, closed), `sort`(`latest` 최신, `deadline` 마감 임박, `budget` 예산 높은순), `page`(10개씩). 틀린 값은 버린다 |
| 출력 | 프로젝트 목록, 지원자 수, 모집 단계(`phase`: upcoming, open, closed) |
| 인증 | 없어도 됨 |
| 권한 | 삭제 안 된 프로젝트. 거래 단계는 외부에 "모집 마감"으로 보인다(T39) |

## 4. 지원

### 4.1 `applyToProject` (Server Action, `actions/application.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | `project_id`, `cover_letter`(1~3000자), `proposed_amount`(만 원), `proposed_days`(1~365) |
| 출력 | 성공: `redirect("/me/applications?applied=1")`. 실패: `{ error }`(중복 지원, 모집 중 아님) |
| 인증 | 세션 필수, 프로필 완성 필수 |
| 권한 | 프리랜서만, 모집 중인 남의 프로젝트에 1회(RLS, 유일 제약, 트리거 재검사, T08~T10, T62) |
| 부수 효과 | `applications` 행 생성. 트리거가 의뢰인에게 새 지원 알림 생성(T48) |

### 4.2 `decideApplication` (Server Action → DB 함수 `public.decide_application`)

| 항목 | 내용 |
|---|---|
| 입력 | `project_id`, `application_id`, `decision`(`accept` 또는 `reject`) |
| 출력 | `redirect("/me/projects/{id}?done=accepted|rejected")`. 실패: `?error=already|closed|forbidden|failed` |
| 인증 | 세션 필수. DB 함수가 `auth.uid()`로 다시 판정 |
| 권한 | 프로젝트 소유자만, 대기 지원만, 모집 마감일 전만(T49, T50, T55) |
| 부수 효과 | 한 트랜잭션에서: 수락이면 그 지원 `accepted`, 나머지 대기 지원 `auto_rejected`, 프로젝트 `contract_pending`, 알림(수락, 자동 거절). 거절이면 `rejected`와 알림. 프로젝트 행을 먼저 잠가 동시 수락은 하나만 성공 |

### 4.3 `closeRecruitment` (Server Action → DB 함수 `public.close_project`)

| 항목 | 내용 |
|---|---|
| 입력 | `project_id` |
| 출력 | `redirect("/me/projects/{id}?done=closed")` |
| 인증 | 세션 필수 |
| 권한 | 프로젝트 소유자만(T59) |
| 부수 효과 | 대기 지원 모두 `deadline_rejected`, 프로젝트 `closed`, 지원자마다 마감 알림(T57, T58) |

### 4.4 자동 마감 (예약 작업 `workbridge-close-expired`, pg_cron 1분마다 → `workflow.close_expired()`)

| 항목 | 내용 |
|---|---|
| 입력 | 없음 |
| 출력 | 마감한 프로젝트 수 |
| 권한 | 시스템만. 로그인 사용자도 부를 수 없다(T61) |
| 부수 효과 | 마감일이 지난 모집 중 프로젝트를 4.3과 같이 마감. 프로젝트마다 예외를 따로 잡아 하나가 실패해도 나머지는 마감 |

## 5. 알림과 북마크

### 5.1 `openNotification` (Server Action, `actions/notification.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | `id` |
| 출력 | 알림의 `link`로 `redirect`(사이트 안 경로만) |
| 인증 | 세션 필수 |
| 권한 | 받는 사람 본인. 열 권한이 `read_at`만 바꾸게 막는다(T18~T20) |
| 부수 효과 | `read_at` 기록, 헤더 미확인 수 갱신 |

### 5.2 `markAllNotificationsRead` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | 없음 |
| 출력 | `redirect("/notifications?read=all")` |
| 인증 | 세션 필수 |
| 부수 효과 | 본인의 읽지 않은 알림 모두 `read_at` 기록 |

### 5.3 `toggleBookmark` (Server Action, `actions/bookmark.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | `project_id`, `next` |
| 출력 | `redirect(next)` |
| 인증 | 세션 필수 |
| 권한 | 본인 북마크만(T22, T23) |
| 부수 효과 | 있으면 삭제, 없으면 생성 |

## 6. 알림 종류

| 종류 | 받는 사람 | 만드는 곳 | 누르면 |
|---|---|---|---|
| `application_received` | 의뢰인 | 지원 insert 트리거 | `/me/projects/{프로젝트}` |
| `application_accepted` | 프리랜서 | `decide_application` | `/me/applications` |
| `application_rejected` | 프리랜서 | `decide_application` | `/me/applications` |
| `application_auto_rejected` | 프리랜서 | `decide_application` | `/me/applications` |
| `project_closed` | 프리랜서 | `close_project`, 자동 마감, 소프트 삭제 트리거 | `/me/applications` |
