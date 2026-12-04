# API & security — v1 계약 초안

웹과 미래 앱이 동일한 API를 사용한다. DB와 AWS SDK는 서버 전용. 아래 경로/형식은 구현 기준 제안이며 OpenAPI를 코드와 함께 확정한다. JSON UTF-8; UUID 식별자, UTC ISO8601. 응답의 `error: {code,message}`는 i18n 가능한 코드 중심, 민감 정보/내부 stack trace 금지.

## 인증
- Cognito User Pool + Google OAuth, Authorization Code + PKCE, state/nonce 검증, 허용된 redirect URL만 사용.
- 웹: 서버 관리 세션/HttpOnly Secure SameSite 쿠키 권장. CSRF 방어(Origin 검사 및 필요한 토큰), XSS 방어, 토큰을 localStorage에 장기 저장하지 않는다.
- 미래 앱: Authorization 헤더 Bearer access token, OS secure storage, 앱 전용 client/redirect 설정. 서버는 issuer, 서명/JWKS, 만료, token_use, 적절한 audience/client_id 검증 및 허용 클라이언트 확인. ID token을 access token으로 오인하지 않는다.
- 검증한 (issuer, subject) → user_id 매핑. 로그인과 세션 발급/갱신/로그아웃은 구체 라이브러리 선택 후 설계. 내부 ID나 관리자 권한을 요청 body에서 신뢰하지 않는다.
- 계정 상태/소유권/운영자 권한 확인, rate limit(특히 검색/작성/신고/번역/업로드). API 키와 토큰은 서버 전용.

## Endpoint 초안

| Method | Path (`/api/v1`) | 목적 |
|---|---|---|
| GET | /me | 사용자 프로필/설정 |
| PATCH | /me | 닉네임/언어 |
| DELETE | /me | 계정 삭제 요청 |
| GET | /catalog/search?q=... | 외부 도서 검색. 항목별 등록 여부(`registration`)와 같은 작품 후보(`candidates`, 최대 5개) 포함 |
| GET | /books?q=... | 등록된 작품 검색(제목·판본 제목·저자, 최대 20개). 새 판본을 기존 작품에 연결할 때 사용 |
| POST | /books | 선택 도서 등록/판본 연결(멱등) |
| GET | /books/:bookId | 작품/판본 정보 |
| GET | /me/contents | 읽는 작품 |
| GET | /contents/:contentId/progress | 나의 저장 진도 |
| PUT | /contents/:contentId/progress | 판본/진도 명시 저장 |
| GET | /contents/:contentId/comments?cursor=...&limit=... | 진도순 root 목록 |
| GET | /contents/:contentId/comments?fromPercent=... | 진도 점프(새 cursor 시작) |
| GET | /comments/:id/replies?cursor=... | 대댓글 목록 |
| POST | /contents/:contentId/comments | 본문/parentId/검증 mediaId로 작성 |
| PATCH | /comments/:id | 본인 글 수정 |
| DELETE | /comments/:id | 본인 글 삭제 |
| POST | /comments/:id/reveal | 명시적 스포일러 보기 |
| DELETE | /comments/:id/reveal | 스포일러 다시 가리기(멱등) |
| POST/DELETE | /comments/:id/like | 좋아요 토글(멱등) |
| POST | /comments/:id/reports | 신고 |
| POST | /comments/:id/translations | 번역 요청(게이트 선행) |
| POST | /media/uploads | 검증용 이미지 업로드 |
| GET | /media/uploads/:id | 본인 업로드 상태 |
| DELETE | /media/uploads/:id | 본인 미사용 업로드 취소 |
| GET | /comments/:id/image | 접근 권한 검증 후 단기 URL |
| GET | /admin/reports | 운영자 검토 목록 |
| POST | /admin/reports/:id/review | 검토 결정(감사 기록) |

작품 단위 경로(`/contents/:contentId/...`)의 세그먼트에는 내부 UUID가 아니라 작품 공개 번호(`contents.content_no`, 양의 정수)를 사용한다. 서버가 번호를 내부 ID로 변환하며 UUID 형식은 받지 않는다. 댓글 등 다른 대상의 ID는 UUID를 유지한다.

`POST /books`와 `GET /books/:bookId`는 도서 전용 메타데이터 API이며 bookId는 contents.id와 동일하다. 공통 진도/댓글 API는 contentId 기준이며 MVP에서는 BOOK 유형만 지원한다. 영상 등록/진도 API는 제공하지 않는다. 전자책만 존재하는 도서는 ISBN 및 전체 페이지 없이 등록 가능해야 한다(공급자 식별자 활용).

책 등록 입력은 신뢰할 수 있는 catalog 식별자로 서버가 재조회하거나 검증한 메타데이터 사용.

`PUT /contents/:contentId/progress` 본문(알 수 없는 필드는 거절): `{editionId, progressType:"PAGE", page}`, `{editionId, progressType:"PERCENT", percent}`, 또는 완독 `{editionId, completed:true}`. 페이지 모드의 퍼센트는 서버가 `floor(page*100/total_pages)`로 계산하며 클라이언트가 보낸 퍼센트는 받지 않는다. 완독은 100%(마지막 페이지 또는 100)로 저장되고, 완독 취소는 `completed`를 보내지 않고 더 낮은 진도를 명시해서 저장한다. 판본이 바뀌면 서버가 페이지를 변환하지 않으며 새 판본 기준의 값을 명시해야 하고, 응답의 `editionChanged`로 알린다. `GET /contents/:contentId/progress`는 저장된 진도가 없으면 `{progress:null}`을 반환한다. 진도 저장과 작성은 서버에서 판본/페이지/퍼센트 재검증. 동시 요청은 DB 트랜잭션/unique 충돌 처리. 목록 limit 기본 20, max 50 제안.

## 진도순 cursor 및 탐색
- root 댓글 정렬 `(percent ASC, created_at ASC, id ASC)` 고정. 커서는 동일 정렬 키의 불투명 토큰이며 content ID/필터 일치 확인. OFFSET 사용하지 않는다.
- `fromPercent`는 해당 진도 이상 첫 구간 조회, 이전 방향 탐색은 별도 before cursor를 지원할 수 있다. 이동 위치에 댓글이 없으면 가장 가까운 다음 댓글, 없으면 끝 안내.
- 스크롤 위치는 상단 가시 댓글의 percent로 계산. 같은 %의 댓글 순서 안정화. 새 댓글 삽입/수정으로 정렬 변경 시 중복 제거 및 명시 새로고침.
- 목록/상세/답글은 서버에서 동일한 가시성 함수 적용. 사용자 진도가 바뀌면 캐시와 공개 상태를 재평가한다.

## 댓글 응답의 판본 정보

- 열람 가능한 댓글·대댓글 DTO는 `author`, `page`(없으면 null), `percent`, `createdAt`과 `edition: { id, publisher, language, format }`을 제공한다. `publisher`는 정보가 없으면 null이다. 판본 식별 및 표시에 필요한 필드만 제공한다.
- 판본은 댓글에 저장된 `(content_id, edition_id)`로 조회한다. 페이지와 퍼센트는 댓글 스냅샷을 사용한다. 목록·상세·대댓글 및 열람이 허용된 reveal 응답에 같은 규칙을 적용한다.
- 가려진 댓글은 기존 제한 메타데이터 응답을 사용하며 `edition` 객체는 제공하지 않는다.

## 가시성 규칙

```ts
// pseudocode; 실제 코드는 부모 체인/사용자 상태/명시적 열람 증표 검사 포함
function spoilerByProgress(reader, comment) {
  if (reader.status === 'COMPLETED') return false;
  if (reader.editionId === comment.editionId &&
      reader.currentPage != null && comment.page != null) {
    return comment.page > reader.currentPage;
  }
  return comment.percent > reader.currentPercent;
}
```

우선순위:
1. 삭제/관리 숨김/계정 접근 제한 → 본문 접근 금지. 운영자 검토는 분리된 권한 경로로만.
2. 로그인 및 저장 진도 없음 → 본문 미제공, 진도 설정 유도.
3. 부모가 숨겨져 있다면 자식 숨김. 신고/삭제 부모는 reveal 불가. 진도에 따른 부모 제한은 부모 자체의 명시적 열람으로만 해제 가능.
4. 대상 댓글의 진도 게이트 → 허용 또는 사용자의 명시적 reveal 요청 검증. 사용자가 가리기를 요청하면 reveal 증표가 폐기되어 다시 게이트가 적용된다. 완독은 진도 게이트만 해제.

예시 응답(가상):

```json
{
  "id": "comment-uuid",
  "parentId": null,
  "percent": 65,
  "page": null,
  "author": {"nickname": "reader"},
  "createdAt": "2026-12-02T00:00:00Z",
  "visibility": "SPOILER",
  "canReveal": true,
  "likeCount": 2,
  "replyCount": 1
}
```

가려진 응답에는 `content`, `image`, `storagePath`, `translation`, `excerpt`, OCR 결과를 아예 넣지 않는다. replyCount 등 메타데이터만 제한적으로 제공. 접근 가능한 응답에만 본문, 이미지 존재 표시, 번역 가능 여부 포함. 관리 숨김은 `MODERATED`, 삭제는 `DELETED` 등 구분하되 민감한 신고 정보 비노출.

- reveal은 POST로 명시적 사용자 행동을 요구. 사용자는 DELETE로 열람한 글을 다시 가릴 수 있다. 가리기는 본인의 해당 댓글 reveal 증표만 즉시 폐기하며 멱등이다(이미 가려져 있거나 열람한 적이 없어도 성공). 가린 뒤에는 목록·상세·이미지·번역·대댓글 요청이 최초와 같은 숨김 응답을 받아야 한다. 부모를 가리면 그 대댓글도 숨김 규칙에 따라 접히며, 부모에 속한 대댓글의 개별 reveal 증표도 함께 폐기한다(다시 열람해도 대댓글은 각자 다시 열어야 한다). 진도 게이트로 숨겨진 글을 열람한 경우에만 가리기가 의미가 있고, 원래 진도상 읽을 수 있는 글에는 가리기 기능을 제공하지 않는다. 초기 제안: 해당 댓글/세션에만 적용되는 짧은 서버 검증 가능 증표(서명된 토큰 또는 세션 저장소)를 발행하여 image/translation/replies 요청에 전달. 자식까지 일괄 공개하지 않음. 재가리기/진도 감소/세션 종료 시 클라이언트 공개 상태 초기화; 증표 만료/무효화 정책 결정. 사용자 권한과 현재 moderation 상태는 매 요청 재검증.
- 다른 사람이 공유한 reveal 증표 재사용 불가(user/comment 바인딩). 미공개 본문/URL 프리페치 금지. 개인화 응답은 `Cache-Control: private, no-store`, 공유 CDN 캐시 금지. SSR/RSC 직렬화 데이터에도 숨김 본문 금지.
- S3 URL은 단기 만료(예시 60~120초, 검토 필요), 접근 허용 시 발급. URL 유효 시간 내 재사용 가능하다는 한계가 있으며 엄격한 즉시 취소가 필요하면 서버 프록시 검토. public bucket, 직접 key 기반 다운로드 금지.

## 테스트 목록
- 같은 판본 40%/41% 경계, 동일 40%지만 121p vs 120p, 다른 판본 정수 비교, 0/100, 완독 취소.
- 다른 사람의 진도 변경/이미지 업로드 ID/댓글 수정/삭제 불가. 위조 JWT 및 만료 토큰 거절.
- 부모 숨김 + 안전한 자식, 안전한 부모 + 앞선 자식, 부모 reveal 후 자식 개별 판단, 관리 숨김/삭제 + reveal.
- reveal → 가리기 → 목록·상세·이미지·번역·대댓글 모두 숨김 응답, 가리기 멱등(중복·미열람 요청), 타인의 reveal은 가릴 수 없음, 가린 뒤 재열람 가능, 부모 가리기 시 대댓글 reveal 폐기, 읽을 수 있는 글은 가리기 대상 아님.
- 목록, 상세, 번역, 이미지, SSR, 캐시 모두 숨김 본문 비노출. reveal 증표 사용자/댓글 교체 및 만료 테스트.
- 같은 작품의 서로 다른 판본 댓글과 대댓글, 출판사/페이지가 없는 전자책, 작성자의 판본·진도 변경 후 기존 표시, 숨김 DTO의 판본 필드 미포함과 reveal 후 표시를 검증한다.
- 전자책 단독/ISBN NULL 등록, 미지원 콘텐츠 유형 거절, 동일 content의 판본/부모 검증, 동시 댓글/좋아요/신고/책 등록, 커서 중복, 업로드 1장 및 크기/픽셀/타입 검증, OCR 실패시 미게시.
