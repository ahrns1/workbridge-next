# 워크브릿지 서버 인터페이스 명세서

- 대상: Server Actions(`src/app/actions/`), Route Handlers(`src/app/**/route.ts`), Supabase 서버 함수(`supabase/functions/`), DB 함수(`supabase/migrations/`), 예약 작업, Storage.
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
| 비밀번호 재설정 | `next`가 `/reset-password`면 성공과 실패 모두 그 화면으로 보낸다(실패하면 만료 안내) |
| 인증 | `code`를 세션으로 교환(`exchangeCodeForSession`, PKCE) |
| 권한 | 누구나 |
| 부수 효과 | 세션 쿠키 생성. 외부 주소 `next`는 버리고 `/`로 보낸다(시험 W17) |

### 1.5 세션 갱신 (`src/proxy.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | 모든 페이지 요청(정적 파일 제외) |
| 출력 | 갱신된 세션 쿠키를 실은 응답 |
| 부수 효과 | 만료가 가까운 토큰을 갱신한다 |

### 1.6 같은 이메일 계정 연결과 중복 정책 (RFP 3.1.2)

| 항목 | 내용 |
|---|---|
| 원칙 | 이메일 하나에 계정 하나. 이메일 가입과 Google 로그인이 같은 이메일이면 같은 사용자(`auth.users` 한 행, `profiles` 한 행)다 |
| 연결 방식 | Supabase Auth 자동 연결. Google 로그인의 이메일이 기존 계정과 같으면 그 계정에 Google identity를 더한다(공식 문서 Identity Linking). 사용자 id가 같으므로 이미 고른 역할과 프로필이 그대로이고 역할 선택 화면으로 가지 않는다(`pathAfterLogin`) |
| 중복 가입 | 이미 가입된 이메일로 이메일 가입을 다시 하면 세션을 주지 않고 확인 메일 안내만 보인다. 기존 비밀번호와 계정은 바뀌지 않는다. 응답만으로 가입 여부를 알 수 없다(시험 U05) |
| 계정 탈취 방어 | 공격자가 남의 이메일로 비밀번호 가입만 하고 확인하지 않은 상태에서 주인이 Google로 로그인하면, 연결 때 확인되지 않은 identity를 지운다(공식 문서). 그래서 공격자의 비밀번호로는 들어갈 수 없다. 이 방어는 이메일 확인 필수일 때만 성립하므로 `mailer_autoconfirm`을 끈다(시험 U04) |
| 설정 | Authentication > Sign In / Providers: Email(확인 필수), Google. 수동 연결(`linkIdentity`)은 쓰지 않는다 |
| 실측(2026-12-17, 배포 주소, 시크릿 창) | (가) 이메일 가입과 확인을 마친 계정에 같은 Gmail로 Google 로그인: 같은 사용자 id에 Google identity가 더해지고 역할(의뢰인)이 유지됨, 역할 선택 화면 없음. (나) 확인하지 않은 비밀번호 가입 뒤 같은 Gmail로 Google 로그인: 이메일 identity가 지워지고 저장된 비밀번호도 없어져 Google만 남음. 판정은 `auth.identities`와 `auth.users` 읽기 전용 조회 |

### 1.7 `requestPasswordReset` (Server Action, 비밀번호 찾기 `/forgot-password`)

| 항목 | 내용 |
|---|---|
| 입력 | `email` |
| 출력 | `{ sent: true, email }`. 계정이 없거나 메일 발송이 실패해도 같은 안내를 보인다(계정 유무를 알려 주지 않는다). 실패 원인은 서버 기록에만 남긴다. 이메일 형식 오류와 요청 과다는 `{ error, email }` |
| 인증 | 없음 |
| 부수 효과 | Supabase Auth가 재설정 메일을 보낸다. 링크는 `/auth/callback?next=/reset-password`로 돌아온다. 메일을 요청한 브라우저에서 열어야 한다(PKCE) |

### 1.8 `updatePassword` (Server Action, 새 비밀번호 설정 `/reset-password`)

| 항목 | 내용 |
|---|---|
| 입력 | `password`(8자 이상), `password_confirm` |
| 출력 | 성공: `redirect("/reset-password?done=1")`. 실패: 칸별 오류(`passwordError`, `confirmError`) 또는 `{ error }` |
| 인증 | 재설정 메일의 링크로 연 세션만(`isRecoverySession`: 토큰의 `amr`가 `recovery`이고 1시간 이내). 보통 로그인 세션이면 화면이 만료 안내를 보인다 |
| 부수 효과 | 비밀번호 변경, 모든 기기 로그아웃 |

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
| 입력 | 공통 `name`, `bio`, `avatar_url`. 의뢰인 `company_name`, `business_field`, `business_field_etc`, `website_url`. 프리랜서 `categories[]`, `skills[]`, `skills_custom`, `career_years`, `hourly_rate`, `portfolio_url`, `portfolio_images[]`(최대 6개) |
| 출력 | `next`가 있으면 그곳으로 `redirect`(프로필 완성 뒤 원래 액션 복귀). 없으면 `{ notice }`. 실패: `{ error }` |
| 인증 | 세션 필수, 역할 필수 |
| 권한 | 본인 행만(RLS). 이미지 주소는 본인 Storage 폴더의 공개 주소만 허용 |
| 부수 효과 | `profiles` 갱신. 기술 이름은 `normalizeSkills`로 통일(예: reactjs → React). 포트폴리오 이미지 목록에서 뺀 파일은 `portfolios` 버킷에서 지운다 |

### 2.3 프로필 이미지 올리기 (Storage, 브라우저 → `avatars` 버킷)

| 항목 | 내용 |
|---|---|
| 입력 | 이미지 파일(PNG, JPG, WEBP, 2MB 이하) |
| 출력 | 공개 주소. 화면이 `avatar_url` 칸에 넣고 `saveProfile`이 저장 |
| 인증 | 세션 필수 |
| 권한 | 본인 폴더 `{user_id}/`에만 쓰기와 삭제(Storage 정책) |

### 2.4 포트폴리오 이미지 올리기 (Storage, 브라우저 → `portfolios` 버킷)

| 항목 | 내용 |
|---|---|
| 입력 | 이미지 파일 여러 장(PNG, JPG, WEBP, 장당 5MB 이하, 프로필당 최대 6장) |
| 출력 | 공개 주소 목록. 화면이 `portfolio_images` 칸에 넣고 `saveProfile`이 저장 |
| 인증 | 세션 필수(프리랜서 프로필 화면) |
| 권한 | 본인 폴더 `{user_id}/`에만 쓰기, 삭제, 조회(Storage 정책). 읽기는 공개 주소로 누구나. DB 검사 제약 `profiles_portfolio_images_ok`가 이 프로젝트 주소, 본인 폴더, 빈 값 없음, 6장 상한을 다시 검사. 저장하지 않은 새 이미지는 빼는 즉시 지운다 |

## 3. 프로젝트

### 3.1 `createProject` (Server Action, `actions/project.ts`)

| 항목 | 내용 |
|---|---|
| 입력 | 1단계(기본 정보) `title`, `category`, `description`. 2단계(필요 기술) `skills[]`, `skills_custom`. 3단계(일정과 예산) `duration_days`, `budget_min`, `budget_max`(만 원), `recruit_start`, `recruit_end`(날짜). 3단계에서 `runDraftEstimate`(9.3)로 예산 칸을 채울 수 있다 |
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
| 부수 효과 | `projects` 갱신. 예산, 예상 기간, 모집 일정 가운데 하나가 바뀌면 대기 중 지원자에게 `project_terms_changed` 알림(N-05, 트리거, 시험 T89~T91). 제목, 설명, 카테고리, 기술만 바뀌면 알리지 않는다 |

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

## 6. 계약 (`actions/contract.ts` → DB 함수, RFP 3.6.1, 2.3, 3.2.3)

공통: 입력 `contract_id`. 세션 필수. DB 함수가 `auth.uid()`로 당사자인지 다시 판정하고(남의 계약과 없는 계약은 같은 오류), 프로젝트 행과 계약 행을 잠근 뒤 처리한다. 출력은 `redirect("/contracts/{id}?done=...")`, 실패면 `?error=forbidden|role|signed|range|state`.

| 이름 | 추가 입력 | 누가 | 상태 조건 | 부수 효과 |
|---|---|---|---|---|
| 계약 생성(`decide_application` 수락 안) | | 의뢰인 | 지원 수락 때 | `contracts` 행 생성(`amount_proposed`, 금액 비어 있음). 수락 알림이 계약 화면으로 연결 |
| `proposeAmount` → `propose_amount` | `amount`(만 원), `days` | 의뢰인 | `amount_proposed` | 합의 금액과 기간 기록(답 전에는 다시 제시 가능), 프리랜서 알림 |
| `respondAmount` → `respond_amount` | `decision`(`agree`, `decline`) | 프리랜서 | `amount_proposed`, 금액 있음 | 동의: `awaiting_signature`(계약서 생성), 의뢰인 알림. 거부: 계약 `amount_declined`, 그 지원 `rejected`, 프로젝트 `recruiting`(모집 중 복귀), 의뢰인 알림 |
| `signContract` → `sign_contract` | | 양측 | `awaiting_signature` | 본인 서명 시각 기록(1회). 둘 다 서명하면 `awaiting_payment`. 상대 알림 |
| `cancelContract` → `cancel_contract` | | 의뢰인 | 서명 완료 전(`amount_proposed`, `awaiting_signature`) | 계약 `cancelled`, 프로젝트 `cancelled`, 준비 주문 취소, 프리랜서 알림 |
| `requestDelivery` → `request_delivery` | | 프리랜서 | `in_progress` | `delivery_requested`, 의뢰인 알림 |
| `approveCompletion` → `approve_completion` | | 의뢰인 | `delivery_requested` | 계약과 프로젝트 `completed`. 결제 `escrow_status` held → released, 수수료 10%(`fee_amount`)와 지급액(`payout_amount`) 기록. 프리랜서 알림 |

## 7. 결제 (RFP 3.6.2, 3.6.3)

### 7.1 `preparePayment` (Server Action → `prepare_payment`)

| 항목 | 내용 |
|---|---|
| 입력 | `contractId` |
| 출력 | `{ orderId, amount, orderName }` 또는 `{ error }` |
| 인증 | 세션 필수 |
| 권한 | 의뢰인만, 계약 `awaiting_payment`만 |
| 부수 효과 | `payments` 행(`ready`) 생성. 금액은 계약의 합의 금액(브라우저 값을 쓰지 않는다). 같은 금액의 준비 주문이 있으면 다시 쓴다 |

### 7.2 결제창 (브라우저, 토스페이먼츠 SDK v2)

클라이언트 키(`test_ck_`)로 결제창을 연다. 성공이면 `/payments/toss/success?paymentKey&orderId&amount`, 실패면 `/payments/toss/fail?code&message&orderId`로 돌아온다.

### 7.3 `GET /payments/toss/success` (Route Handler)

| 항목 | 내용 |
|---|---|
| 입력 | 쿼리 `paymentKey`, `orderId`, `amount` |
| 출력 | 302로 `/contracts/{id}?done=paid` 또는 `?error=amount|rejected|payment` |
| 인증 | 세션 필수(없으면 로그인으로) |
| 권한 | 주문을 사용자 권한으로 읽는다(RLS: 결제자와 당사자만) |
| 부수 효과 | 복귀 금액이 주문 금액과 다르면 승인을 요청하지 않는다. 같으면 서버 함수 `pay-confirm`을 사용자 토큰으로 부른다 |

### 7.4 `POST /functions/v1/pay-confirm` (Supabase 서버 함수)

| 항목 | 내용 |
|---|---|
| 입력 | `{ orderId, paymentKey, amount }`, 헤더 `Authorization: Bearer <사용자 토큰>` |
| 출력 | `{ ok: true, contractId }` 또는 `{ ok: false, code }`(`AUTH`, `NOT_FOUND`, `NOT_READY`, `AMOUNT_MISMATCH`, `NOT_TEST_KEY`, `TOSS_REJECTED`, `TOSS_UNKNOWN`, `TOSS_MISMATCH`, `REFUNDED`, `APPLY_FAILED`) |
| 인증 | 사용자 토큰을 서버에서 확인(`auth.getUser`) |
| 권한 | 결제자 본인의 준비(또는 실패 기록) 주문, 계약이 결제 대기일 때만 |
| 부수 효과 | 토스 승인 API 호출(시크릿 키는 함수 비밀, `test_`로 시작하지 않으면 거부, 멱등 키 = 주문 번호). 응답이 `DONE`이고 주문 번호와 금액이 같을 때만 `complete_payment`(service_role만 실행) 호출: 결제 `done`, 예치 `held`, 계약과 프로젝트 `in_progress`, 프리랜서 알림. 같은 주문은 한 번만 반영(완료 주문은 같은 결제 키일 때만 성공). 토스가 4xx로 거절하면 주문을 실패로, 5xx와 네트워크 오류는 그대로 둔다(다시 보내면 멱등 키로 같은 결과). 승인 뒤 계약 상태가 바뀌어 반영이 안 되면 토스 결제를 취소하고 주문을 취소로 기록(`REFUNDED`) |

### 7.5 `GET /payments/toss/fail` (Route Handler → `fail_payment`)

| 항목 | 내용 |
|---|---|
| 입력 | 쿼리 `orderId`, `code` |
| 출력 | 302로 `/contracts/{id}?error=canceled|rejected` |
| 권한 | 결제자 본인의 준비 주문만 |
| 부수 효과 | 주문 `failed`. 다시 결제하면 새 주문을 만든다 |

### 7.6 결제 내역 조회 (`/me/payments`)

결제자와 계약 당사자의 결제 목록(RLS). 의뢰인은 결제, 프리랜서는 정산(수수료, 지급액)으로 보인다.

## 8. 리뷰와 공개 프로필 (RFP 3.7)

### 8.1 `submitReview` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | `contract_id`, `rating`(1~5), `content`(1~2000자), `tags[]`(역할별 목록에서 최대 5개) |
| 출력 | `redirect("/contracts/{id}?done=reviewed")` 또는 `{ error }` |
| 인증 | 세션 필수 |
| 권한 | 완료된 계약의 당사자가 상대에게 1회(RLS, 유일 제약). 수정과 삭제 권한 없음. 태그는 DB 제약이 목록 밖 값을 막는다 |
| 부수 효과 | `reviews` 행 생성, 트리거가 받은 사람에게 알림 |

### 8.2 공개 프로필 조회 (`/users/{id}`)

누구나 본다. 프로필(이메일 제외), 평균 별점, 리뷰 수, 많이 받은 태그, 받은 리뷰 목록.

## 9. AI 단가 분석 (RFP 3.5, `actions/estimate.ts`)

### 9.1 `runEstimate` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | `project_id` |
| 출력 | `redirect("/projects/{id}/estimate?id={분석}")` 또는 `{ error }`(키 없음, 하루 상한, 두 모델 모두 붐빔, 3분 초과, 형식 불일치나 영구 오류, 저장 실패) |
| 인증 | 세션 필수 |
| 권한 | 프로젝트를 등록한 의뢰인만(서버 검사와 RLS) |
| 부수 효과 | 프로젝트마다 24시간 5회 상한. Vercel AI SDK `generateText` + `Output.object`(zod 스키마)로 Gemini를 서버에서 호출한다. 키 `GOOGLE_GENERATIVE_AI_API_KEY`는 서버 환경변수다. 응답을 스키마로 다시 검사하고, 총액은 기능별 단가의 합으로 서버가 계산한다. 통과한 결과만 `ai_estimates`에 저장하고, `model` 열에는 실제로 답한 모델을 적는다 |
| 모델과 시간 | 주 모델 `AI_MODEL`(기본 `gemini-3.8-flash`), 대체 모델 `AI_FALLBACK_MODEL`(기본 `gemini-3.6-flash`). 추론 단계 `low`. 호출마다 일시 오류는 2번까지 다시 부른다. 두 모델이 함께 쓰는 상한 170초이고, 주 모델이 85초 안에 답하지 않으면 남은 시간에 대체 모델을 부른다. 화면 서버 함수 상한 180초(`maxDuration`) |
| 오류 분류 | 상태 코드로 나눈다. 일시 오류(429, 5xx)나 85초 초과면 대체 모델로 한 번 더 부른다. 영구 오류(400, 401, 403 등)는 넘기지 않고 로그 `estimate failed <모델> status=<코드>`에 원문 앞 300자를 남긴다 |

### 9.2 `applyEstimateBudget` (Server Action)

| 항목 | 내용 |
|---|---|
| 입력 | `project_id`, `estimate_id` |
| 출력 | `redirect("/projects/{id}?updated=1")`. 막히면 `?error=locked` |
| 권한 | 의뢰인 본인, 지원자가 없고 계약 전일 때만(DB 트리거가 다시 막는다) |
| 부수 효과 | 프로젝트 예산을 총액의 90%~110%(만 원 단위)로 바꾼다 |

### 9.3 `runDraftEstimate` (Server Action, 등록 전 분석)

| 항목 | 내용 |
|---|---|
| 입력 | `{ title, description, category, skills[], duration_days }`(등록 폼 1~3단계에 적은 값. 등록 화면의 "AI로 예산 추정" 버튼이 보낸다) |
| 출력 | `{ summary, items[], total, min, max }`(`min`, `max`는 총액의 90%~110%, 만 원) 또는 `{ error }`(입력 부족, 키 없음, 하루 상한, 두 모델 모두 붐빔, 3분 초과, 형식 불일치, 저장 실패) |
| 인증 | 세션 필수 |
| 권한 | 역할이 의뢰인인 사용자만(서버 검사와 RLS, 시험 T98~T101) |
| 부수 효과 | 의뢰인마다 24시간 5회 상한(`project_id`가 빈 분석 행으로 센다). 분석 방식과 모델, 오류 분류는 9.1과 같고, 입력에 현재 예산이 없다. 통과한 결과만 `ai_estimates`에 `project_id` 없이 저장한다. 화면은 결과 범위로 예산 칸을 채우고, 등록은 사용자가 따로 누른다. 화면 서버 함수 상한 180초(`/projects/new`의 `maxDuration`) |

## 10. 알림 종류

| 종류 | 받는 사람 | 만드는 곳 | 누르면 |
|---|---|---|---|
| `application_received` | 의뢰인 | 지원 insert 트리거 | `/me/projects/{프로젝트}` |
| `application_accepted` | 프리랜서 | `decide_application` | `/contracts/{계약}` |
| `application_rejected` | 프리랜서 | `decide_application` | `/me/applications` |
| `application_auto_rejected` | 프리랜서 | `decide_application` | `/me/applications` |
| `project_closed` | 프리랜서 | `close_project`, 자동 마감, 소프트 삭제 트리거 | `/me/applications` |
| `amount_proposed` | 프리랜서 | `propose_amount` | `/contracts/{계약}` |
| `amount_agreed` | 의뢰인 | `respond_amount` | `/contracts/{계약}` |
| `amount_declined` | 의뢰인 | `respond_amount` | `/me/projects/{프로젝트}` |
| `contract_signed` | 상대 당사자 | `sign_contract` | `/contracts/{계약}` |
| `contract_cancelled` | 프리랜서 | `cancel_contract` | `/contracts/{계약}` |
| `payment_done` | 프리랜서 | `complete_payment` | `/contracts/{계약}` |
| `delivery_requested` | 의뢰인 | `request_delivery` | `/contracts/{계약}` |
| `contract_completed` | 프리랜서 | `approve_completion` | `/contracts/{계약}` |
| `review_received` | 리뷰 받은 사람 | 리뷰 insert 트리거 | `/users/{사용자}` |
| `project_terms_changed` | 대기 중 지원자 | 프로젝트 update 트리거(핵심 조건 변경) | `/projects/{프로젝트}` |
