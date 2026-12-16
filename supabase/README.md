# 워크브릿지 데이터 층 (Supabase)

- 서버: Supabase 프로젝트 `workbridge` (`fwjpgvivgiwwhdumkanw`). 예비 제출안 `workbridge-app`과 같은 서버를 쓴다. 새 서버는 만들지 않았다.
- 예비 제출안의 표(`app_state`, `state_signal`, `orders`)는 `20261209000001_app_state_orders.sql`이 만든다. 이 파일은 원격 마이그레이션 기록과 맞추려고 그대로 복사해 두었다. 새 앱은 이 표를 쓰지 않는다.
- 새 앱의 표 8개와 정책은 `migrations/20261211000001~3`, 프로필 이미지 버킷은 `20261211000004`, 프로필 형식 제약과 프로젝트 잠금 보강은 `20261211000005`, 잠금 조건 수정은 `20261211000006`이다. 목록 뷰 `project_list`, 프로젝트 형식 제약, 지원자 수 함수는 `20261211000007`~`20261211000009`이다. 지원 처리 함수, 알림 트리거, 마감 자동 처리는 `20261211000010`, 그 보강(insert 전 재검사, 자동 마감 격리, 소프트 삭제 때 마감)은 `20261211000011`이다.

## ERD

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1 (가입 때 자동 생성)"
  profiles ||--o{ projects : "의뢰인이 등록"
  profiles ||--o{ applications : "프리랜서가 지원"
  projects ||--o{ applications : "프로젝트마다 1인 1회"
  applications ||--o| contracts : "수락한 지원에 계약 1개"
  projects ||--o{ contracts : "진행 중 계약은 1개"
  contracts ||--o{ payments : "토스 결제, 에스크로"
  contracts ||--o{ reviews : "완료 뒤 당사자마다 1회"
  profiles ||--o{ notifications : "받는 사람"
  profiles ||--o{ bookmarks : "사용자"
  projects ||--o{ bookmarks : "프로젝트"
```

## 상태값

| 표 | 열 | 값 |
|---|---|---|
| profiles | role | `client`(의뢰인), `freelancer`(프리랜서), 선택 전 null. 한 번 정하면 바꾸지 못한다 |
| projects | status | `recruiting`, `closed`, `contract_pending`, `in_progress`, `completed`, `cancelled`. 모집 예정, 모집 중, 모집 마감 표시는 `recruit_start_at`, `recruit_end_at`과 현재 시각으로 계산한다 |
| applications | status | `pending`, `accepted`, `rejected`(직접 거절), `auto_rejected`(다른 지원 수락), `deadline_rejected`(마감) |
| contracts | status | `amount_proposed`, `amount_declined`, `awaiting_signature`, `awaiting_payment`, `in_progress`, `delivery_requested`, `completed`, `cancelled` |
| payments | status, escrow_status | `ready`, `done`, `failed`, `cancelled` / `none`, `held`, `released`, `refunded` |

## 목록 뷰 `project_list` (RFP 3.2.2, 3.2.3)

- 화면의 목록, 상세, 추천은 `projects` 대신 이 뷰를 읽는다. `security_invoker`라서 `projects`의 RLS가 그대로 걸린다(삭제된 행은 등록한 의뢰인만 본다).
- `phase`: 외부에 보이는 모집 단계다. 상태 열은 바꾸지 않고 현재 시각으로 계산한다. `upcoming`(모집 시작일 전), `open`(시작일부터 마감일 23:59:59 전까지, 지원 정책과 같은 경계), `closed`(그 밖, 거래 단계와 취소 포함). 거래 단계 이름은 화면이 등록한 의뢰인에게만 보인다.
- `applicant_count`: `pubcalc.project_applicant_count()`가 센다. 지원서 내용과 지원자 신원은 주지 않는다. 삭제된 프로젝트는 null이다. `pubcalc`는 이 함수 하나만 담는 스키마다. API 노출 스키마(`public`, `graphql_public`)가 아니라 `/rest/v1/rpc`로 부를 수 없다. anon은 `private`를 쓰지 못한다(앞으로 만들 private 함수도 anon에게 열리지 않는다).
- `client_name`: 의뢰인 이름(`profiles.name`, 원래 누구나 읽는 열).
- 형식 제약: 카테고리는 `src/lib/options.ts` `CATEGORIES` 4개 안, 기술 스택은 1~20개.

## 지원 처리와 알림 (RFP 3.2.4, 3.3.1, `20261211000010`)

| 함수 | 누가 | 하는 일 |
|---|---|---|
| `public.decide_application(id, accept)` | 로그인한 사용자(판정은 함수 안) | 프로젝트 소유자만. 대기 지원만. 모집 중(상태 `recruiting`, 마감일 전)만. 수락하면 그 지원 `accepted`, 같은 프로젝트의 나머지 대기 지원 `auto_rejected`, 프로젝트 `contract_pending`. 거절하면 `rejected`. 새 상태를 돌려준다 |
| `public.close_project(id)` | 로그인한 사용자(판정은 함수 안) | 프로젝트 소유자만. 대기 지원을 모두 `deadline_rejected`로, 프로젝트를 `closed`로. 바꾼 지원 수를 돌려준다 |
| `workflow.close_expired()` | 시스템만(pg_cron 작업 `workbridge-close-expired`, 1분마다) | 마감일이 지난 모집 중 프로젝트를 위와 같이 마감한다. 삭제된 프로젝트도 포함한다 |
| 트리거 `applications_notify_client` | 지원 insert 때 | 의뢰인에게 새 지원 알림 |
| 트리거 `applications_recheck_project` | 지원 insert 전 | 프로젝트 행을 `for share`로 잡고 모집 중인지 다시 검사한다. 수락이나 마감과 동시에 들어온 지원이 계약 대기나 마감 프로젝트에 남지 않게 한다 |
| 트리거 `projects_close_on_soft_delete` | 모집 중 프로젝트 소프트 삭제 때 | 대기 지원을 마감 거절하고 지원자에게 알린다 |

- 알림 5종과 이동 주소: 새 지원(의뢰인, `/me/projects/{프로젝트}`), 수락, 직접 거절, 자동 거절, 모집 마감(프리랜서, `/me/applications`). 알림은 처리와 같은 트랜잭션에서 만든다.
- 노출 방식: 실제 처리는 `workflow` 스키마(API에 노출하지 않음)의 security definer 함수가 한다. 호출자는 `auth.uid()`로 판정한다. `public`의 두 함수는 security invoker 감싸기 함수라 보안 점검기 경고 0029가 나오지 않는다. 그래도 로그인한 누구나 `/rest/v1/rpc`로 부를 수 있다는 점은 public definer 함수와 같다. 그래서 모든 권한 판정은 `workflow` 함수 안에서 한다. anon은 `workflow`를 쓰지 못한다. 내부 함수(`notify`, `close_locked_project`, `close_expired`)는 authenticated도 실행하지 못한다.
- 잠금: 프로젝트 행을 먼저 잠그고(`for update`) 지원 행을 잠근다. 같은 프로젝트에 수락 두 개가 동시에 와도 하나만 성공한다. 지원 insert는 같은 행을 `for share`로 기다린다. 두 세션 동시 실행 시험은 하지 않았다(설계와 순차 시험으로만 확인).
- 자동 마감은 프로젝트마다 예외를 따로 잡는다. 한 프로젝트가 실패해도 나머지는 마감되고, 실패는 경고 로그에 남는다.
- 수락과 거절은 모집 마감일 전에만 된다(RFP "마감되면 미처리 지원 일괄 거절"). 지원자 관리 화면에 안내한다.
- 수락은 프로젝트를 계약 대기로 바꾸고 계약 행을 만든다(`20261214000001`).

## 계약, 결제, 에스크로, 리뷰 (RFP 3.6, 3.7, `20261214000001`)

| 함수 | 누가 | 하는 일 |
|---|---|---|
| `decide_application` 수락 | 의뢰인 | 계약 행을 만든다(`amount_proposed`, 금액 비어 있음) |
| `propose_amount(계약, 금액, 기간)` | 의뢰인 | 합의 금액(1만 원 이상)과 기간을 제시한다. 답 전에는 다시 제시할 수 있다 |
| `respond_amount(계약, 동의)` | 프리랜서 | 동의: `awaiting_signature`. 거부: 계약 `amount_declined`, 지원 `rejected`, 프로젝트 `recruiting` |
| `sign_contract(계약)` | 양측 | 서명 시각 1회. 둘 다 서명하면 `awaiting_payment` |
| `cancel_contract(계약)` | 의뢰인 | 서명 완료 전만. 계약과 프로젝트 `cancelled` |
| `prepare_payment(계약)` | 의뢰인 | 준비 주문을 만든다. 금액은 계약의 합의 금액 |
| `complete_payment(주문, 결제 키, 금액)` | service_role만(서버 함수 `pay-confirm`) | 금액이 주문, 계약과 같을 때만 결제 `done`과 예치 `held`, 계약과 프로젝트 `in_progress`. 같은 주문은 한 번만 |
| `fail_payment(주문)` | 결제자 | 준비 주문을 `failed`로 |
| `request_delivery(계약)` | 프리랜서 | `delivery_requested` |
| `approve_completion(계약)` | 의뢰인 | 계약과 프로젝트 `completed`, 예치 `released`, 수수료 10%와 지급액 기록 |

- 잠금 순서는 프로젝트 행, 계약 행, 결제 행이다. 계약 단계 알림 9종은 같은 트랜잭션에서 만든다(`notifications.contract_id`).
- 리뷰 태그는 역할별 목록 10개 안에서 최대 5개(`reviews_tags_check`). 리뷰를 받으면 알림이 간다(트리거 `reviews_notify_reviewee`).
- AI 단가 분석 결과 표 `ai_estimates`(`20261214000002`): 등록한 의뢰인만 읽고 쓴다. 구조 검증은 서버(zod)가 한다.
- 결제 보강(`20261214000003`, 비판적 사고 검수 반영): 계약 취소 때 준비 주문 취소, 실패 기록된 주문도 승인 반영(토스 승인이 정본), 완료 주문은 같은 결제 키만 성공.
- 시험: T64~T88(2026-12-14 원격 반영 뒤 88개 통과).
- 핵심 조건 변경 알림(`20261215000001`, N-05): 대기 중 지원자가 있는 프로젝트의 예산, 예상 기간, 모집 일정이 바뀌면 지원자마다 `project_terms_changed` 알림(트리거 `projects_notify_terms_changed`, 함수 `workflow.on_project_terms_update`). 시험 T89~T91(2026-12-15 원격 반영 뒤 91개 통과).

## 권한 요약 (RLS와 열 권한)

| 표 | 읽기 | 쓰기 (브라우저) |
|---|---|---|
| profiles | 누구나(삭제 안 된 행). `email` 열은 주지 않는다 | 본인 행, 허용한 열만. 역할은 한 번만 |
| projects | 누구나(삭제 안 된 행), 본인 것은 전부 | 의뢰인만 등록. 본인만 수정. 상태 열은 쓸 수 없다. 지원자가 생기면 예산과 마감일 잠금. 소프트 삭제는 계약 전만 |
| applications | 지원자 본인과 그 프로젝트 의뢰인 | 프리랜서가 모집 중인 남의 프로젝트에 1회 지원. 상태 변경 불가 |
| contracts | 양 당사자 | 없음(서버 함수) |
| ai_estimates | 등록한 의뢰인 | 등록한 의뢰인, 본인 프로젝트만 |
| payments | 결제자와 계약 당사자 | 없음(토스 승인 Route Handler) |
| reviews | 누구나 | 완료 계약의 당사자가 상대에게 1회. 수정과 삭제 없음 |
| notifications | 받는 사람 | 읽음 시각(`read_at`)만 |
| bookmarks | 본인 | 본인 것 추가와 삭제 |

## 명령

- 반영: `npx supabase db push --remote` (원격 변경은 `--yes`가 필요하다. 먼저 `--dry-run`으로 대상 파일을 본다)
- 기록 확인: `npx supabase migration list --remote`
- RLS 시험: `npx supabase db query --remote --yes -f supabase/tests/rls_check.sql`. 결과에 FAIL 줄이 없고 `lines=101`이면 통과다. 시험 데이터는 모두 되돌린다.
- 보안 점검: `npx supabase db advisors --remote`

## Storage

| 버킷 | 공개 범위 | 쓰기 | 제한 |
|---|---|---|---|
| `avatars` | 공개 주소로 읽기만(목록 조회 정책 없음) | 로그인한 사람이 본인 폴더(`{user_id}/`)에만 올린다. 삭제 정책은 있으나 조회(SELECT) 정책이 없어 Storage API 삭제는 파일을 찾지 못하고 0건으로 끝난다(2026-12-16 화면 자동 시험으로 확인). 앱은 이미지를 지우지 않는다 | 2MB, PNG, JPG, WEBP |
| `portfolios` | 공개 주소로 읽기만(누구나). 목록 조회는 본인 폴더만 | 로그인한 사람이 본인 폴더(`{user_id}/`)에만 올리고 지운다. 조회(SELECT) 정책이 본인 폴더에 있어 Storage API 삭제가 된다. 저장할 때 목록에서 뺀 파일은 서버가, 저장 전 새 파일은 빼는 즉시 브라우저가 지운다. 저장하지 않고 화면을 떠나면 올린 파일이 남는다(정리 작업 없음) | 장당 5MB, PNG, JPG, WEBP. 프로필당 6장(`profiles.portfolio_images`, 검사 제약 `profiles_portfolio_images_ok`: 이 프로젝트 주소, 본인 폴더, 빈 값 없음). 버킷 파일 수 상한은 없다 |

- 저장할 때 서버(`saveProfile`)가 이미지 주소가 본인 폴더의 공개 주소인지 다시 검사한다.
- 시험(되돌림): 본인 폴더 올리기 허용, 남의 폴더 올리기 거부(42501). 삭제는 SQL로 직접 할 수 없어(Storage 보호 장치) 정책 문장으로만 확인했다.
- 화면 자동 시험(`e2e/storage.spec.ts`, 2026-12-16): 배포 주소에서 올리기, 저장, 공개 주소 200, 공개 프로필 표시, 남의 폴더 거부 통과. 포트폴리오는 2장 올리기, 공개 프로필 표시, 1장 빼고 저장하면 버킷 파일 삭제, 끝에 폴더 비움까지 통과.
- 포트폴리오 마이그레이션: `20261216000001`(버킷, 정책, 열, 검사 제약), `20261216000002`(검사 보강), `20261216000003`(000002의 올리기 파일 수 상한 정책이 정책 안 `storage.objects` 하위 조회로 모든 올리기를 "The database schema is invalid or incompatible." 오류로 막아 원래 정책으로 되돌림, 약 8분 중단). DB 시험 T92~T97.
- 등록 전 AI 분석(`20261216000004`, 2026-12-16 피드백 반영): `ai_estimates.project_id`를 비울 수 있게 하고, 비어 있으면 역할이 의뢰인인 본인만 저장하도록 insert 정책을 바꿨다. 의뢰인마다 24시간 5회 상한은 서버가 이 행으로 센다. DB 시험 T98~T101.

## 인증 설정 (RFP 3.1.1 기록, 2026-12-11 `config pull`로 확인)

| 항목 | 값 | 비고 |
|---|---|---|
| 공개 가입 (`enable_signup`) | 켬 | 2026-12-11 사용자 결정 1 "가"로 켰다. 예비 제출안에도 같이 적용된다 |
| 이메일 확인 (`email.enable_confirmations`) | 켬 | 확인 메일 링크를 눌러야 로그인된다 |
| 메일 발송 | Gmail SMTP(2026-12-11 사용자가 대시보드에 입력) | 발송 한도 시간당 10통(`email_sent: 10`, `config pull`로 확인). SMTP 항목은 `config pull` 결과에 나오지 않는다. 연결 증거는 새 이메일 계정의 확인 메일 수신이다. 앱 비밀번호는 저장소에 없다 |
| Google 로그인 | 켬 | Client ID는 `config.jsonc`에 있다. Secret은 대시보드에만 있고 저장소에 없다 |
| Site URL | `https://workbridge-next.vercel.app` | 2026-12-17 배포 주소로 바꿨다(`config push`, 바뀐 항목은 이 값 하나). 앱은 가입과 로그인 때 돌아올 주소를 직접 넘긴다 |
| Redirect URLs | `https://workbridge-next.vercel.app/**`, `http://localhost:3000/**` | |
| 같은 이메일 계정 연결 | Supabase 기본(확인된 이메일끼리 자동 연결) | 이메일 확인을 켠 상태라 확인 안 된 이메일 계정이 Google 계정과 합쳐지지 않는다. 정책과 화면 시험 결과(2026-12-17)는 서버 인터페이스 명세서 1.6절에 있다 |

- `config.jsonc`는 원격 설정을 `npx supabase config pull`로 받은 것이다. 설정을 바꿀 때는 `config push`(원격 변경, `--yes` 필요) 전에 `--yes` 없이 실행해 차이 목록을 먼저 본다.

## 기록

- 2026-12-11: 표 8개, 정책 16개, `profiles` 자동 생성 트리거 반영. 기존 계정 6개의 `profiles` 행을 만들었다(역할은 비어 있음). RLS 시험 34개 통과. 보안 점검기 경고 중 새로 생긴 것은 0건이다. 남은 경고 3건은 이전부터 있던 것이다(`rls_auto_enable` 함수 2건, 유출 비밀번호 차단 설정 1건).
- 2026-12-11 비판적 사고 검수 반영: 브라우저가 REST로 profiles를 직접 고쳐도 피하지 못하게 형식 제약을 더했다(이미지와 웹 주소 https 형식, 사업 분야와 활동 분야 목록, 기술 스택 20개 이하). 지원자가 생기면 모집 시작일도 잠그고, 계약 단계에서는 프로젝트 내용을 고치지 못한다. 시험 37개 통과.
- 미룬 것: 가입 확인 메일을 다른 기기나 브라우저에서 열면 로그인이 끝나지 않는다(PKCE). 메일 템플릿을 token_hash 방식으로 바꾸고 `/auth/confirm`을 만들어야 한다. 같은 이메일 계정 연결의 계정 탈취 실험도 남았다.
- 2026-12-11 자동 보안 검토 반영: security definer 함수 안의 `current_user`는 함수 소유자라서 "계약 뒤 내용 잠금"이 걸리지 않았다(고치기 전 T38 실패로 확인). 호출자 역할을 JWT claims에서 읽게 고쳤다(`20261211000006`). 시험 38개 통과.
- 2026-12-11 D2 오전: 목록 뷰, 지원자 수 함수(처음 public에 두었다가 보안 점검기 경고 2건이 나와 private로 옮김), 카테고리와 기술 스택 제약. 시험 46개 통과(T39~T46 추가, 기존 시험 데이터의 카테고리 `web`을 목록 안 값으로 바꿈). 보안 점검기 경고는 이전부터 있던 3건뿐이다.
- 2026-12-11 비판적 사고 검수 반영: anon에게 `private` 사용 권한을 주면 앞으로 만들 private 함수가 PUBLIC 기본 권한으로 anon에게 열린다. 스키마별 기본 권한으로는 막을 수 없어(되돌림 시험 T47 실패로 확인) 함수를 `pubcalc`로 옮기고 anon의 `private` 권한을 뺐다(`20261211000009`). 시험 47개 통과.
- 2026-12-11 D2 오후: 지원 처리 함수, 알림 트리거, pg_cron 마감 자동 처리(`20261211000010`). 시험 61개 통과(T48~T61 추가). 기존 시험 가운데 기대값이 있는데 FAIL로 판정하지 않던 줄(T11, T12, T18, T19, T22, T24~T26)을 판정형으로 바꿨다. 요약 출력이 FAIL 줄과 일부 번호만 보여 이 줄들은 실제로 검사되지 않았다. 보안 점검기 경고는 이전부터 있던 3건뿐이다.
- 2026-12-11 비판적 사고 검수 반영(`20261211000011`): 지원 insert와 수락의 경합으로 계약 대기 프로젝트에 대기 지원이 남는 문제, 자동 마감의 전체 롤백 문제, 삭제 프로젝트의 대기 지원 문제를 고쳤다. 시험 63개 통과(T62, T63 추가, 마이그레이션 11 없이 돌리면 두 시험이 FAIL인 것을 확인). T60은 마감일이 지난 프로젝트에 지원을 직접 넣던 준비를 바꿨다(지원 먼저, 일정 잠금 트리거를 트랜잭션 안에서만 끄고 날짜 이동).
