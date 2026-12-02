# Data model — PostgreSQL / Drizzle

상태: 논리 스키마 기준안. 실제 migration은 이 문서를 기반으로 작성하고 제약 조건/삭제 정책을 테스트한다. 테이블은 snake_case, UUID PK, UTC timestamptz 사용. `user` 대신 `users` 등 복수형 물리명을 제안한다.

## 관계

```mermaid
erDiagram
  USERS ||--o{ USER_IDENTITIES : authenticates
  USERS ||--o{ USER_CONTENTS : reads
  CONTENTS ||--o| BOOKS : book_details
  BOOKS ||--o{ BOOK_EDITIONS : has
  CONTENTS ||--o{ USER_CONTENTS : tracks
  BOOK_EDITIONS ||--o{ USER_CONTENTS : selected
  CONTENTS ||--o{ COMMENTS : contains
  BOOK_EDITIONS ||--o{ COMMENTS : snapshot
  USERS ||--o{ COMMENTS : writes
  COMMENTS o|--o{ COMMENTS : replies
  COMMENTS ||--o| COMMENT_IMAGES : attaches
  COMMENTS ||--o{ COMMENT_LIKES : receives
  USERS ||--o{ COMMENT_LIKES : gives
  COMMENTS ||--o{ COMMENT_REPORTS : reported
  USERS ||--o{ COMMENT_REPORTS : submits
  COMMENTS ||--o{ COMMENT_TRANSLATIONS : translated
```

## MVP 테이블

표기: `?` nullable, PK/FK/UQ 명시. 별도 표시 없는 필드는 기본 NOT NULL. created_at/updated_at은 필요한 곳에 기본값 now()를 두되 수정 시 업데이트.

### users
- id UUID PK (서비스 자체 ID), nickname varchar, profile_image_url text?, preferred_language varchar (`ko|en`), status (`ACTIVE|SUSPENDED|WITHDRAWN`), created_at, updated_at.
- 닉네임 중복 정책은 미확정(초기 중복 허용 제안). 관리 권한은 서버에서 별도 확인. Cognito group 등으로 분리하며 클라이언트 입력 신뢰 금지.

### user_identities
- id UUID PK, user_id FK users, issuer text, subject text, provider text, created_at.
- UQ(issuer, subject). Cognito JWT의 `iss`, `sub` 조합 사용. provider는 로그인 공급자 메타 정보. 인증 이전 시 내부 user_id 유지. 단순 이메일 일치로 병합 금지.

### contents (작품 = 스레드)
- id UUID PK, content_type varchar, title_ko text?, title_en text?, original_title text?, cover_image_url text?, created_by FK users?, created_at, updated_at.
- 최소 제목 하나 필요. MVP CHECK(content_type = 'BOOK'); VIDEO 등은 후속 migration에서 명시적으로 허용한다. 제목만으로 unique 강제하지 않는다.
- 콘텐츠 생성과 도서 상세 생성은 한 트랜잭션으로 수행. API에서 미지원 유형 등록 거절. 원작 도서와 영화는 별도 id.

### books (도서 전용 상세)
- content_id UUID PK 및 FK contents.id, author text.
- 책 제목/표지는 contents에 저장하고 중복하지 않는다. BOOK 타입만 상세 생성 허용; 타입과 상세의 일치는 서버/트랜잭션에서 보장한다.

### book_editions
- id UUID PK, book_id FK books.content_id, isbn varchar(13)?, title text, publisher text?, language varchar, format (`PAPER|EBOOK|OTHER`), total_pages integer?, cover_image_url text?, source_provider text?, source_item_id text?, created_at, updated_at.
- ISBN-13 정규화 및 체크디짓 확인, 있으면 UQ. ISBN-10은 가능하면 13으로 변환. ISBN 없는 판본은 공급자 ID로 중복 방지(있는 경우 source_provider + source_item_id UQ); 없으면 후보 확인.
- total_pages > 0 또는 NULL. 원서/전자책 % 모드 허용. UQ(book_id,id)로 하위의 판본 일치 FK 지원. 종이책 존재 여부와 무관하게 EBOOK 판본 단독 등록 가능. ISBN/전체 페이지 NULL 허용; 외부 식별자도 없으면 중복 후보 검토.

### user_contents
- (user_id, content_id) 복합 PK 및 각각 FK, edition_id, progress_type (`PAGE|PERCENT`), current_page integer?, current_percent smallint, status (`READING|COMPLETED`), started_at, completed_at?, updated_at.
- (content_id, edition_id) → book_editions(book_id,id) 복합 FK. MVP는 BOOK 전용이라 edition_id NOT NULL. 0~100 정수. PAGE이면 page/total_pages 필요; PERCENT이면 page NULL. total_pages가 판본과 불일치하지 않도록 서버 검증.
- PAGE는 `floor(page*100/total_pages)`; 0<=page<=total_pages. 100%는 최종 페이지 또는 사용자가 명시한 100%/완독. 완료 취소/진도 감소 허용, 과거 댓글 영향 없음. 완료면 completed_at 설정, 취소 시 NULL.
- 판본 변경 시 진도를 새 판본 기준으로 재확인(자동 페이지 매핑 금지). 기존 댓글 스냅샷 유지.

### comments
- id UUID PK, content_id FK contents, edition_id, parent_id FK comments?, user_id FK users, page integer?, percent smallint, content text?, language varchar?, moderation_status (`NORMAL|FLAGGED|UNDER_REVIEW|HIDDEN`), created_at, updated_at, deleted_at?.
- (content_id,edition_id) → book_editions(book_id,id) FK; parent가 동일 작품인지 복합 FK/서버 검증. parent_id NULL=root. 깊이 1 제한(대댓글의 대댓글은 root로 답장하는 UX 후보; MVP에서는 금지).
- percent 0~100, page 범위 검증. 작성 당시 판본/진도 스냅샷이며 사용자 진도 변경과 별개. MVP는 현재 저장 진도를 기본으로 사용. 발췌한 위치를 별도로 표시하는 기능은 미확정. 본문 수정 시 원래 스냅샷보다 낮추지 않고 필요하면 상향/재검토한다(판본 변경 시 운영 정책 필요). 댓글 원문 또는 검증 이미지 필수(트랜잭션에서 검사).
- soft delete로 트리 유지; 삭제된 본문/이미지 미노출. 부모 삭제 시 자식 정책은 보수적으로 숨김, 추후 UX 검토.
- root 목록 index `(content_id, percent, created_at, id)` WHERE parent_id IS NULL AND deleted_at IS NULL. replies `(parent_id,created_at,id)`; user_id 및 moderation_status index. 정렬 기준은 정수 %; 동일 % 내 시간/id로 안정화. 동일 판본의 세밀한 페이지 차이는 서버 노출 판단에 반영한다.
- like_count는 MVP에 저장하지 않고 aggregate 계산, 필요할 때 캐시 도입.

### 공통 진도 모델의 확장 경계
- 현재 `user_contents`/`comments`는 공통 콘텐츠 ID를 참조하되 위치 필드와 판본 FK는 BOOK에 특화되어 있다. MVP에서 nullable 영상 필드나 다형 FK를 미리 추가하지 않는다.
- 후속 VIDEO 도입 시 `videos(content_id PK/FK, ...)`, `video_versions(id, content_id, duration_seconds, ...)`를 추가하고 공통 version 모델 또는 유형별 위치 테이블을 검토하여 FK를 유지한다. 재생 초 단위 위치 및 버전 스냅샷을 도입하고 같은 버전은 초 단위 비교, 정수 %는 탐색 및 교차 버전 근사에 사용한다. 기존 BOOK 데이터의 FK/진도 스냅샷을 보존하는 migration 필요.
- 드라마/애니메이션의 회차, 팟캐스트 및 웹툰의 위치 모델은 후속 설계. 현재 migration 대상 아님.

### comment_likes
- (comment_id,user_id) 복합 PK, FK, created_at. ON CONFLICT DO NOTHING/멱등 삭제.

### comment_images
- id UUID PK, comment_id FK comments UQ, storage_path text UQ, width int, height int, size_bytes int, ocr_character_count int?, ocr_word_count int?, validation_status (`PENDING|PASSED|REJECTED|REVIEW`), created_at.
- 게시 이미지 1장 강제. 원본 MIME/용량은 서버 확인 가능한 업로드 경로에서 제한; 최종 포맷 및 픽셀 재검증. OCR 원문 보관하지 않는다.
- 업로드 staging 객체는 게시글과 분리. 실제 구현에서 `media_uploads` (id, owner_id, staging_key, status, expires_at, 검증 메타 등) 추가 가능. 승인된 이미지 연결은 한 트랜잭션으로 처리, 실패/만료 객체 제거. 이미지 교체는 새 검증 뒤 원자적으로 교체.

### comment_reports
- id UUID PK, comment_id FK comments, reporter_id FK users, reason (`SPOILER|COPYRIGHT|SPAM|ABUSE|OTHER`), description text?, status (`PENDING|ACCEPTED|REJECTED`), reviewed_by FK users?, reviewed_at?, created_at.
- UQ(comment_id, reporter_id), 자기 글 신고 금지 후보. 운영자 검토 이력 보존. 임계값은 정책 문서에서 제안만 함.

### comment_translations
- (comment_id, target_language) 복합 PK, translated_content text, source_updated_at timestamptz, created_at.
- target_language ko/en. 원문 수정 시 삭제/버전 불일치 처리. 숨김 상태에서도 API 접근 게이트 동일. 공급자 미확정 시 기능 플래그 off.

## 후속 판본 매핑 (설계만, MVP migration 제외)

- `book_anchors`: id, book_id(FK books.content_id), label(스포일러 없는 이름), sequence, created_by, status(PENDING/VERIFIED/REJECTED), created_at.
- `book_anchor_positions`: id, anchor_id, edition_id, page?, percent, created_by, status, created_at. 검증된 anchor_id + edition_id 당 한 위치. 원시 제안과 검증된 위치 분리 가능. 동일 작품 확인.
- 기준점은 챕터에 국한하지 않는다. 사용자 제안 + 검증을 거쳐 채택, 단조 증가/충돌 검사. 신뢰도 없는 매핑은 기본 % 비교 유지. 채택 전에는 실시간 노출 정책에 반영하지 않는다.
- `user_sanctions`, 진도 변경 이력, 다중 리딩 기록 등은 향후 필요 시.

## 삭제 및 정합성
- 계정 삭제 시 인증 삭제/세션 철회, 개인정보 삭제/익명화, 댓글 및 이미지 정책 적용. 실제 보존 기간/법적 기준 확정 필요. 무조건 cascade 금지; 좋아요/번역 등 종속 데이터 정리.
- 도서 삭제/병합은 운영자 승인 및 트랜잭션. 이미지 키 삭제는 DB 트랜잭션 밖에서 안전하게 재시도/정리.
- 0/100 경계, BOOK 상세 일치, 영상 등록 거절, 전자책 단독 및 ISBN/페이지 NULL, 판본 일치, 중복 ISBN/좋아요/신고, 부모의 작품 일치, 파일 수 제한, 동시성 테스트 작성.
