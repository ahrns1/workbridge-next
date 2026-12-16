# 워크브릿지 ERD

- 이 문서는 `scripts/gen-erd.mjs`가 Supabase DB의 실제 열과 키를 읽어 만든다. 손으로 고치지 않는다.
- 그림 파일: `docs/team1_ERD_v1.0.png`. 원본: 이 문서의 mermaid 블록(GitHub에서 그림으로 보인다).
- 권한(RLS)과 상태 전환은 `supabase/README.md`에 있다. 표를 만드는 SQL은 `supabase/migrations/`에 있다.

## 관계도

```mermaid
erDiagram
  profiles {
    uuid id PK,FK
    text role
    text name
    text email
    text avatar_url
    text bio
    text company_name
    text business_field
    text business_field_etc
    text website_url
    text_array categories
    text_array skills
    int4 career_years
    int4 hourly_rate
    text portfolio_url
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at
    text_array portfolio_images
  }
  projects {
    uuid id PK
    uuid client_id FK
    text title
    text description
    text category
    text_array skills
    int4 budget_min
    int4 budget_max
    int4 duration_days
    timestamptz recruit_start_at
    timestamptz recruit_end_at
    text status
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at
  }
  applications {
    uuid id PK
    uuid project_id FK,UK
    uuid freelancer_id FK,UK
    text cover_letter
    int4 proposed_amount
    int4 proposed_days
    text status
    timestamptz decided_at
    timestamptz created_at
    timestamptz updated_at
  }
  contracts {
    uuid id PK
    uuid project_id FK
    uuid application_id FK,UK
    uuid client_id FK
    uuid freelancer_id FK
    int4 agreed_amount
    int4 duration_days
    text status
    timestamptz client_signed_at
    timestamptz freelancer_signed_at
    timestamptz delivery_requested_at
    timestamptz completed_at
    timestamptz created_at
    timestamptz updated_at
  }
  payments {
    uuid id PK
    uuid contract_id FK
    uuid payer_id FK
    text order_id UK
    text payment_key UK
    int4 amount
    text status
    text escrow_status
    int4 fee_amount
    int4 payout_amount
    timestamptz approved_at
    timestamptz released_at
    timestamptz created_at
    timestamptz updated_at
  }
  reviews {
    uuid id PK
    uuid contract_id FK,UK
    uuid reviewer_id FK,UK
    uuid reviewee_id FK
    int2 rating
    text content
    text_array tags
    timestamptz created_at
  }
  notifications {
    uuid id PK
    uuid user_id FK
    text type
    uuid project_id FK
    uuid application_id FK
    text link
    timestamptz read_at
    timestamptz created_at
    uuid contract_id FK
  }
  bookmarks {
    uuid user_id PK,FK
    uuid project_id PK,FK
    timestamptz created_at
  }
  ai_estimates {
    uuid id PK
    uuid project_id FK
    uuid client_id FK
    text model
    text summary
    jsonb items
    int4 total_amount
    timestamptz created_at
  }
  profiles ||--o{ projects : "client_id"
  projects ||--o{ applications : "project_id"
  profiles ||--o{ applications : "freelancer_id"
  projects ||--o{ contracts : "project_id"
  applications ||--o| contracts : "application_id"
  profiles ||--o{ contracts : "client_id"
  profiles ||--o{ contracts : "freelancer_id"
  profiles ||--o{ payments : "payer_id"
  contracts ||--o{ payments : "contract_id"
  contracts ||--o{ reviews : "contract_id"
  profiles ||--o{ reviews : "reviewer_id"
  profiles ||--o{ reviews : "reviewee_id"
  profiles ||--o{ notifications : "user_id"
  projects ||--o{ notifications : "project_id"
  contracts ||--o{ notifications : "contract_id"
  applications ||--o{ notifications : "application_id"
  profiles ||--o{ bookmarks : "user_id"
  projects ||--o{ bookmarks : "project_id"
  profiles ||--o{ ai_estimates : "client_id"
  projects ||--o{ ai_estimates : "project_id"
```

`profiles.id`는 Supabase Auth의 `auth.users.id`를 가리킨다(1:1, 계정을 지우면 함께 지운다).

## 표별 열

### profiles

회원 프로필. auth.users와 1:1이고 가입 때 트리거가 만든다. 역할(의뢰인, 프리랜서)은 한 번만 정한다.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 |  | PK, FK → auth.users |  |
| role | text | 예 |  |  | client(의뢰인), freelancer(프리랜서), 선택 전 null |
| name | text | 아니요 | `''::text` |  |  |
| email | text | 예 |  |  | 브라우저 권한으로 읽을 수 없다 |
| avatar_url | text | 예 |  |  |  |
| bio | text | 예 |  |  |  |
| company_name | text | 예 |  |  |  |
| business_field | text | 예 |  |  |  |
| business_field_etc | text | 예 |  |  |  |
| website_url | text | 예 |  |  |  |
| categories | text[] | 아니요 | `'{}'::text[]` |  |  |
| skills | text[] | 아니요 | `'{}'::text[]` |  |  |
| career_years | int4 | 예 |  |  |  |
| hourly_rate | int4 | 예 |  |  |  |
| portfolio_url | text | 예 |  |  |  |
| created_at | timestamptz | 아니요 | `now()` |  |  |
| updated_at | timestamptz | 아니요 | `now()` |  |  |
| deleted_at | timestamptz | 예 |  |  |  |
| portfolio_images | text[] | 아니요 | `'{}'::text[]` |  | portfolios 버킷 공개 주소, 본인 폴더만, 최대 6개 |

### projects

의뢰인이 등록한 프로젝트. 모집 단계와 거래 단계를 status 하나로 관리한다. 소프트 삭제(deleted_at).

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 | `gen_random_uuid()` | PK |  |
| client_id | uuid | 아니요 |  | FK → profiles |  |
| title | text | 아니요 |  |  |  |
| description | text | 아니요 |  |  |  |
| category | text | 아니요 |  |  |  |
| skills | text[] | 아니요 | `'{}'::text[]` |  |  |
| budget_min | int4 | 아니요 |  |  | 원 단위 |
| budget_max | int4 | 아니요 |  |  |  |
| duration_days | int4 | 아니요 |  |  |  |
| recruit_start_at | timestamptz | 아니요 | `now()` |  |  |
| recruit_end_at | timestamptz | 아니요 |  |  | 마감일 23:59:59(한국 시각) |
| status | text | 아니요 | `'recruiting'::text` |  | recruiting, closed, contract_pending, in_progress, completed, cancelled |
| created_at | timestamptz | 아니요 | `now()` |  |  |
| updated_at | timestamptz | 아니요 | `now()` |  |  |
| deleted_at | timestamptz | 예 |  |  | 소프트 삭제 시각 |

### applications

프리랜서의 지원서. 프로젝트마다 한 사람 한 번.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 | `gen_random_uuid()` | PK |  |
| project_id | uuid | 아니요 |  | UK, FK → projects |  |
| freelancer_id | uuid | 아니요 |  | UK, FK → profiles |  |
| cover_letter | text | 아니요 |  |  |  |
| proposed_amount | int4 | 아니요 |  |  | 원 단위 |
| proposed_days | int4 | 아니요 |  |  |  |
| status | text | 아니요 | `'pending'::text` |  | pending, accepted, rejected, auto_rejected, deadline_rejected |
| decided_at | timestamptz | 예 |  |  |  |
| created_at | timestamptz | 아니요 | `now()` |  |  |
| updated_at | timestamptz | 아니요 | `now()` |  |  |

### contracts

수락한 지원 하나에 계약 하나. 합의 금액, 양측 서명, 납품, 완료를 기록한다.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 | `gen_random_uuid()` | PK |  |
| project_id | uuid | 아니요 |  | FK → projects |  |
| application_id | uuid | 아니요 |  | UK, FK → applications |  |
| client_id | uuid | 아니요 |  | FK → profiles |  |
| freelancer_id | uuid | 아니요 |  | FK → profiles |  |
| agreed_amount | int4 | 예 |  |  | 의뢰인이 제시한 합의 금액(원) |
| duration_days | int4 | 예 |  |  |  |
| status | text | 아니요 | `'amount_proposed'::text` |  | amount_proposed, amount_declined, awaiting_signature, awaiting_payment, in_progress, delivery_requested, completed, cancelled |
| client_signed_at | timestamptz | 예 |  |  |  |
| freelancer_signed_at | timestamptz | 예 |  |  |  |
| delivery_requested_at | timestamptz | 예 |  |  |  |
| completed_at | timestamptz | 예 |  |  |  |
| created_at | timestamptz | 아니요 | `now()` |  |  |
| updated_at | timestamptz | 아니요 | `now()` |  |  |

### payments

토스 테스트 결제와 에스크로. 승인 뒤 held, 완료 승인 때 수수료 10%를 빼고 released.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 | `gen_random_uuid()` | PK |  |
| contract_id | uuid | 아니요 |  | FK → contracts |  |
| payer_id | uuid | 아니요 |  | FK → profiles |  |
| order_id | text | 아니요 |  | UK | 토스 주문 번호, 유일 |
| payment_key | text | 예 |  | UK |  |
| amount | int4 | 아니요 |  |  |  |
| status | text | 아니요 | `'ready'::text` |  | ready, done, failed, cancelled |
| escrow_status | text | 아니요 | `'none'::text` |  | none, held, released, refunded |
| fee_amount | int4 | 예 |  |  | 수수료(결제 금액의 10%) |
| payout_amount | int4 | 예 |  |  | 프리랜서 지급액(결제 금액 - 수수료) |
| approved_at | timestamptz | 예 |  |  |  |
| released_at | timestamptz | 예 |  |  |  |
| created_at | timestamptz | 아니요 | `now()` |  |  |
| updated_at | timestamptz | 아니요 | `now()` |  |  |

### reviews

완료된 계약의 당사자가 상대에게 남기는 리뷰. 계약마다 한 사람 한 번, 수정 없음.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 | `gen_random_uuid()` | PK |  |
| contract_id | uuid | 아니요 |  | UK, FK → contracts |  |
| reviewer_id | uuid | 아니요 |  | UK, FK → profiles |  |
| reviewee_id | uuid | 아니요 |  | FK → profiles |  |
| rating | int2 | 아니요 |  |  | 1~5 |
| content | text | 아니요 |  |  |  |
| tags | text[] | 아니요 | `'{}'::text[]` |  | 역할별 태그 목록에서 고른다 |
| created_at | timestamptz | 아니요 | `now()` |  |  |

### notifications

받는 사람 본인만 읽는 알림. 서버 함수만 만든다.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 | `gen_random_uuid()` | PK |  |
| user_id | uuid | 아니요 |  | FK → profiles |  |
| type | text | 아니요 |  |  | 알림 종류 |
| project_id | uuid | 예 |  | FK → projects |  |
| application_id | uuid | 예 |  | FK → applications |  |
| link | text | 아니요 |  |  | 누르면 갈 사이트 안 경로 |
| read_at | timestamptz | 예 |  |  | 읽은 시각, 브라우저는 이 열만 바꾼다 |
| created_at | timestamptz | 아니요 | `now()` |  |  |
| contract_id | uuid | 예 |  | FK → contracts | 계약 단계 알림의 계약 |

### bookmarks

사용자와 프로젝트 쌍마다 하나.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| user_id | uuid | 아니요 |  | PK, FK → profiles |  |
| project_id | uuid | 아니요 |  | PK, FK → projects |  |
| created_at | timestamptz | 아니요 | `now()` |  |  |

### ai_estimates

AI 단가 분석 결과. 구조 검증을 통과한 결과만 저장한다.

| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |
|---|---|---|---|---|---|
| id | uuid | 아니요 | `gen_random_uuid()` | PK |  |
| project_id | uuid | 예 |  | FK → projects |  |
| client_id | uuid | 아니요 |  | FK → profiles |  |
| model | text | 아니요 |  |  | 분석에 쓴 AI 모델 이름 |
| summary | text | 아니요 |  |  | 범위 요약과 견적 전제 |
| items | jsonb | 아니요 |  |  | 기능별 이름, 설명, 단가, 근거(JSON 배열) |
| total_amount | int4 | 아니요 |  |  | 기능별 단가의 합(원) |
| created_at | timestamptz | 아니요 | `now()` |  |  |
