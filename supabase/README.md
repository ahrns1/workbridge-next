# 워크브릿지 데이터 층 (Supabase)

- 서버: Supabase 프로젝트 `workbridge` (`fwjpgvivgiwwhdumkanw`). 예비 제출안 `workbridge-app`과 같은 서버를 쓴다. 새 서버는 만들지 않았다.
- 예비 제출안의 표(`app_state`, `state_signal`, `orders`)는 `20261209000001_app_state_orders.sql`이 만든다. 이 파일은 원격 마이그레이션 기록과 맞추려고 그대로 복사해 두었다. 새 앱은 이 표를 쓰지 않는다.
- 새 앱의 표 8개와 정책은 `migrations/20261211000001~3`이다.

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

## 권한 요약 (RLS와 열 권한)

| 표 | 읽기 | 쓰기 (브라우저) |
|---|---|---|
| profiles | 누구나(삭제 안 된 행). `email` 열은 주지 않는다 | 본인 행, 허용한 열만. 역할은 한 번만 |
| projects | 누구나(삭제 안 된 행), 본인 것은 전부 | 의뢰인만 등록. 본인만 수정. 상태 열은 쓸 수 없다. 지원자가 생기면 예산과 마감일 잠금. 소프트 삭제는 계약 전만 |
| applications | 지원자 본인과 그 프로젝트 의뢰인 | 프리랜서가 모집 중인 남의 프로젝트에 1회 지원. 상태 변경 불가 |
| contracts | 양 당사자 | 없음(서버 함수) |
| payments | 결제자와 계약 당사자 | 없음(토스 승인 Route Handler) |
| reviews | 누구나 | 완료 계약의 당사자가 상대에게 1회. 수정과 삭제 없음 |
| notifications | 받는 사람 | 읽음 시각(`read_at`)만 |
| bookmarks | 본인 | 본인 것 추가와 삭제 |

## 명령

- 반영: `npx supabase db push --remote` (원격 변경은 `--yes`가 필요하다. 먼저 `--dry-run`으로 대상 파일을 본다)
- 기록 확인: `npx supabase migration list --remote`
- RLS 시험: `npx supabase db query --remote --yes -f supabase/tests/rls_check.sql`. 결과에 FAIL 줄이 없고 `lines=34`이면 통과다. 시험 데이터는 모두 되돌린다.
- 보안 점검: `npx supabase db advisors --remote`

## 기록

- 2026-12-11: 표 8개, 정책 16개, `profiles` 자동 생성 트리거 반영. 기존 계정 6개의 `profiles` 행을 만들었다(역할은 비어 있음). RLS 시험 34개 통과. 보안 점검기 경고 중 새로 생긴 것은 0건이다. 남은 경고 3건은 이전부터 있던 것이다(`rls_auto_enable` 함수 2건, 유출 비밀번호 차단 설정 1건).
