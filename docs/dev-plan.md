# 개발 계획 및 워크로그

진행 현황 체크리스트는 [TASKS.md](../TASKS.md)에 있다. 이 문서는 요구사항·환경 분석, 문서 간 충돌과 결정 사항, 디렉터리 구조, 작업별 의존 관계·완료 기준·검증 방법, 작업 워크로그를 보관한다. 문서는 구현 완료 증거가 아니며, 완료 여부는 워크로그에 기록한 실행 검증 결과로 판단한다. 유료 AWS 리소스 생성과 운영 배포는 사용자 승인 필요.

범례: 우선순위 P0(출시 필수·선행) / P1(출시 필수) / P2(출시 전 권장). `DoD` = 완료 기준, `검증` = 실행할 명령/테스트. 사용자 결정 필요 항목은 §1.4의 `D-번호`로 참조한다.

---

## 1. 요구사항 및 환경 분석 (2026-12-02)

### 1.1 초기 부트스트랩 전 저장소 및 로컬 환경

| 항목 | 확인 결과 | 영향 |
|---|---|---|
| 저장소 | `main`, 커밋 2개(docs only), 앱 코드 없음 | 재사용할 기존 코드 없음. 새로 초기화 |
| `.gitignore` | 없음. `.DS_Store`가 **이미 추적 중** | M0에서 `.gitignore` 추가, 추적 해제(`git rm --cached`)는 커밋 승인 시 함께 처리 |
| Node / npm | Node v26.0.0, npm 11.12.1 | Next 16(>=20.9), Vitest 5(>=26 지원), ESLint 10 모두 허용 범위. `engines`/`.nvmrc`로 고정 |
| Docker | **미설치** (`docker`, `colima`, `orbstack`, `podman` 없음) | **M0 Docker Compose PostgreSQL 실행 불가** → D-01 |
| 로컬 PostgreSQL | Homebrew PostgreSQL **14.17**이 5432 포트에서 실행 중 | Compose DB와 포트 충돌. 14는 RDS 목표 버전과 다를 수 있음. 개발 DB로 임의 사용 금지 → D-01 |
| AWS CLI | **미설치**, 인증 미확인 | M0~M3은 불필요. M4 전에 설치/인증 확인. 실제 AWS 리소스 생성 없음 |

### 1.2 기술 스택 호환성 검토 (npm registry 조회 기준, 2026-12-02)

| 패키지 | 최신 | 검토 |
|---|---|---|
| next | 16.4.6 | App Router, Node >=20.9. 채택 후보. lockfile로 고정 |
| react / react-dom | 19.3.1 | next peer 범위(^19) 충족 |
| typescript | **7.0.2** | 네이티브 포트 메이저 버전. Next/ESLint(typescript-eslint)/Drizzle 호환이 **검증 필요**. 비호환 시 5.x/6.x로 고정 → D-02 |
| tailwindcss | 4.3.5 | v4(CSS 기반 설정, `@tailwindcss/postcss`). 프로토타입 CSS 변수/keyframes 이식 가능 |
| drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 | 0.x 버전. 마이너 업데이트 시 변경 가능 → 정확한 버전 고정. SQL migration 생성/검토 후 적용 |
| next-intl | 4.16.2 | next ^16 peer 지원. 서버 컴포넌트에서 사용 가능 |
| vitest | 5.1.2 | Node 26 지원. 단위/통합 테스트 |
| eslint / eslint-config-next | 10.16.0 / 16.4.6 | flat config. `eslint-config-next`가 ESLint 10을 지원하는지 설치 시 확인, 아니면 9로 고정 |
| pg 또는 postgres | 8.23.1 / 4.2.0 | Drizzle 지원 드라이버. `pg` 제안(RDS TLS 설정 사례 풍부) → D-03 |
| zod | 4.6.7 | 서버 입력 검증 필수(AGENTS). 최소 도입 |
| @playwright/test | 1.65.2 | 모바일 뷰포트/접근성 검증용. **M2에서 도입 여부 확정**(M0에는 넣지 않음) |

기술적 실현 가능성 결론: 문서의 스택(Next.js + Drizzle + PostgreSQL + next-intl + Tailwind)은 모두 충돌 없이 조합 가능. 위험은 (1) TypeScript 7 도구 체인 호환, (2) Docker 부재, (3) 프로토타입의 책장 애니메이션을 React에서 재현할 때의 성능(제한된 leaf 레이어 재사용), (4) 서버 OCR 처리량(M3)이다.

### 1.3 문서 간 충돌 및 누락

PRD가 기준이다. 아래는 임의로 해결하지 않고 기록하며, "잠정 처리"는 사용자 승인 전까지 구현에서 쓰는 안전한 기본값이다.

| # | 충돌/누락 | 위치 | 잠정 처리 |
|---|---|---|---|
| C-01 | 프로토타입은 이미지 4장/10MB, 다중 선택 `multiple`. 최종 정책은 1장/4MB | v2.html ↔ PRD FR-07 | 최종 정책 적용(AGENTS에 명시). 프로토타입 복제 안 함 |
| C-02 | 프로토타입의 종이책/전자책 탭은 사용자가 임의 전환. 데이터 모델은 모드가 판본 `format`/`progress_type`에 종속, 판본 변경 시 진도 재확인 | v2.html ↔ ux.md/data-model.md | **확정(2026-12-02):** 데이터 모델 기준. 모드(PAGE/PERCENT)는 판본 format/progress_type에서 결정. 프로토타입의 임의 탭 전환은 따르지 않음 |
| C-03 | 프로토타입 스포일러 가림은 **클라이언트 JS에서 본문을 이미 보유**한 채 숨김, 리빌도 로컬 | v2.html ↔ AGENTS 제품 규칙 | 복제 금지. 서버가 본문을 아예 내려주지 않음. 시각 요소만 이식 |
| C-04 | 프로토타입은 1% 단위 그룹 DOM에 `children[p]` 인덱스로 점프. 실제는 댓글 있는 %만 존재하며 cursor/seek API 사용 | v2.html ↔ api-security.md | 시각/인터랙션만 유지, 데이터 계층은 cursor 기반으로 재구현 |
| C-05 | 프로토타입의 페이지 모드 진도 비교는 퍼센트만 사용. 규칙은 동일 판본이면 페이지 우선 | v2.html ↔ FR-05 | 규칙 구현은 `lib/`의 순수 함수 + 경계 테스트 |
| C-06 | 환경 변수명 불일치: `S3_BUCKET`, `BOOK_API_KEY`(architecture) vs `AWS_S3_BUCKET`(aws-setup) | architecture.md ↔ aws-setup.md | **확정:** `AWS_S3_BUCKET` 사용(AWS 접두 일관). 책 API는 공급자 확정 후 이름 확정. M0는 `DATABASE_URL`, `APP_ENV` 등 필요한 것만 |
| C-07 | `server/repositories/`는 "필요할 때만" vs AGENTS "과도한 추상화 지양" | architecture.md ↔ AGENTS.md | 처음에는 repositories 생략. `services`가 Drizzle 쿼리를 직접 사용. 중복이 생기면 도입 |
| C-08 | 댓글 수정 시 스냅샷: "스포일러 기준이 낮아지지 않도록 재검증" vs "원래 스냅샷보다 낮추지 않고 필요하면 상향/재검토" — 상향 허용 여부, 판본 변경 시 정책이 모호 | FR-06 ↔ data-model.md | **확정(2026-12-02):** 댓글을 수정해도 작성 당시의 `percent/page/edition` 스냅샷은 불변. 사용자 진도 변경으로도 바뀌지 않음 |
| C-09 | 같은 %에서 정렬은 `(percent, created_at, id)`, 노출 판단은 페이지 우선 → 같은 % 내 일부만 숨김 가능. 구분선 위치 정확도 한계 | api-security.md ↔ ux.md | UX 문서에 "대략적 위치" 명시되어 있으므로 서버 visibility를 신뢰 |
| C-10 | reveal 증표 방식(서명 토큰 vs 세션 저장소), 만료/무효화 정책 미결정 | api-security.md | **확정(2026-12-04, D-08):** 서버에 열람 기록을 저장하지 않는다. 보기 요청은 상태 없이 매번 서버가 검증해 본문을 한 번 내려주고, 브라우저가 메모리에만 보관한다(새로고침 시 다시 가려짐). 가리기는 브라우저에서 본문을 지우는 것이며 `DELETE /comments/:id/reveal`은 만들지 않는다. 관리자 숨김 댓글은 보기 요청에도 본문 없이 관리자 숨김 상태만 응답한다. 부모가 숨겨지면 대댓글은 기본 숨김이며 각각 따로 열 수 있다(AGENTS의 "기본 숨김"과 일치). |
| C-11 | 웹 세션 라이브러리/방식(Cognito + HttpOnly 쿠키) "라이브러리 선택 후 설계"로 미정 | api-security.md | M1 인증 작업 전 D-04. M0~M1 초반은 dev 모의 인증 |
| C-12 | 비로그인 접근 범위는 "초기 정책으로 제안" 상태 | FR-01 | 제안 그대로: 검색/작품 메타데이터만 공개. 스레드 본문은 로그인+진도 설정 후 |
| C-13 | 닉네임 중복 정책 미확정, 계정 삭제/보존 기간 미확정 | data-model.md | 닉네임 중복 허용(제안). 삭제 흐름 구현은 M4 정책 확정 후 |
| C-14 | 한국어 300자/영어 150단어/신고 3명/이미지 압축 수치는 후보. OCR 엔진 미확정. "4MB"의 MB/MiB 정의 | moderation-media.md | 상수 파일에 후보값 + 상태 주석. 4MB=4,000,000 bytes(제안). M3에서 확정 |
| C-15 | 번역 공급자 미확정 | FR-09 | 기능 플래그 off + 테스트 전용 mock adapter. 외부 전송 없음 |
| C-16 | 도서 검색 API(알라딘 등)의 전자책/ISBN 없음 지원 범위, 이용조건, 캐시/저장 허용 범위 미확인 | FR-02 | M1 검색은 fixture adapter만. 실제 호출은 약관 확인 후 D-09 |
| C-17 | `NEXT_PUBLIC_` 변수 금지 vs 클라이언트가 Cognito 호스티드 UI URL이 필요할 수 있음 | aws-setup.md ↔ api-security.md | 서버 라우트에서 리다이렉트 처리하여 공개 변수를 두지 않는 방식 우선 |
| C-18 | 신고 집계 시 FLAGGED/UNDER_REVIEW 상태 전이를 누가(자동/운영자) 수행하는지 불명확. "서로 다른 3명"은 후보 | moderation-media.md | M3까지: 신고 접수만, 상태 변경은 운영자 수동. 자동 숨김 없음 |
| C-19 | `.DS_Store` 추적 중, `.gitignore` 부재 | 저장소 | M0-8에서 처리 |
| C-20 | 판본·진도 스냅샷 불변 결정(C-08)과 달리 데이터 모델은 본문 수정 시 스냅샷 상향을 언급한다. | data-model.md 댓글 절 ↔ C-08·FR-06 | 기존 C-08 결정을 작업 기준으로 참조한다. 스냅샷보다 앞선 내용을 수정으로 추가할 때의 검토 흐름은 M2-7 전에 확인한다. |
| C-21 | FR-07은 원본 보관 없이 업로드 전 4MB 상한을 요구한다. 압축본만 업로드하면 서버는 원본 크기를 확인할 수 없다. | FR-07 ↔ moderation-media.md | M3에서 원본 제한 검증 범위와 서버가 받는 파일의 상한을 명확히 한다. |

### 1.4 사용자 결정/검증이 필요한 사항

M0 착수 전 검토 기록(D-01~D-03의 실제 선택은 §5 참고):

- **D-01 로컬 PostgreSQL 실행 방식** — Docker가 없다. 선택지: (a) Docker Desktop 또는 Colima 설치 후 Compose 사용(AGENTS/aws-setup 방침과 일치, **권장**), (b) 임시로 Homebrew PG14 사용(포트/버전 불일치, 방침과 다름). 설치는 사용자가 직접 하거나 승인한다. 승인 전까지 `compose.yaml`은 작성하되 실행 검증은 미실행으로 기록.
- **D-02 TypeScript 버전** — 7.0.2(최신)를 시도하고 도구 체인 비호환 시 6.x/5.x로 고정할지. 잠정: 7 설치 시도 → 문제 있으면 호환 가능한 최신 안정 버전으로 고정하고 기록.
- **D-03 DB 드라이버** — `pg`(제안) vs `postgres`.
- ~~D-05 진도 UI 모드 모델~~ — 확정: 데이터 모델 기준(C-02). ~~D-07 댓글 수정 스냅샷~~ — 확정: 스냅샷 불변(C-08).

M1~M2 전 필요: D-04 웹 세션 방식, D-06 UI 언어 라우팅(제안: URL prefix 없이 쿠키 + 사용자 설정, 공유 링크 안정), D-08 reveal 방식(2026-12-04 확정: 서버 저장 없음), D-09 도서 API 공급자.

M3 전 필요: OCR 엔진/분량 기준, 신고 임계값, 번역 공급자. M4 전 필요: AWS 예산·인스턴스·약관/개인정보/저작권/계정 삭제 정책, 서비스명/도메인.

---

## 2. 프로젝트 디렉터리 구조 제안

architecture.md를 기반으로 하되 C-07에 따라 `repositories`를 생략한다. 기능 UI는 `features/`, 순수 규칙은 `lib/`에 둔다.

```
src/
  app/
    [...]                  # 페이지 (홈/검색, 스레드, 프로필, 운영자)
    api/v1/                # Route Handlers: 입력 검증 → service 호출 → 응답만 담당
  features/                # 클라이언트 UI 모듈: progress/ thread/ composer/ ...
  components/              # 공통 UI
  server/
    auth/                  # 토큰 검증, 내부 USER 매핑, dev mock(production fail closed)
    db/                    # Drizzle schema, client
    services/              # 비즈니스 로직, 가시성 판단(스포일러 게이트)
    integrations/          # catalog / storage / translation / ocr 얇은 adapter
  i18n/                    # request.ts, messages/ko.json, messages/en.json
  lib/                     # 순수 함수: 진도 비교, ISBN 검증, cursor, zod 스키마, 에러 코드
drizzle/                   # migration SQL + meta
tests/
  unit/ integration/ e2e/  # e2e는 M2 이후
scripts/                   # 로컬 보조(seed 등). scripts/aws/ 는 M4
compose.yaml  drizzle.config.ts  .env.example  .nvmrc
```

규칙: 클라이언트 번들에서 `server/`를 import하지 않는다(`server-only` 패키지 또는 ESLint 제한으로 강제 — M0-5 DoD에 포함).

---

## 3. MVP와 후속 범위

| 구분 | MVP (M0~M4) | 후속 (M5 이후) |
|---|---|---|
| 콘텐츠 | BOOK만. CONTENT/BOOK/BOOK_EDITION | VIDEO, 회차, 타이머 — 테이블/UI **미생성** |
| 인증 | Google(Cognito), 내부 user id, 개발 mock | 이메일 OTP, Apple |
| 진도/스레드 | 페이지·% 진도, 진도순 cursor, 세로 책갈피, 댓글/대댓글, 좋아요 | 최신/인기순, 알림 |
| 보호 | 서버 가시성 게이트, reveal, 신고, 운영자 검토 | AI 판별, 자동 제재, 판본 anchor 매핑 |
| 이미지 | 1장/4MB, 크롭·압축, 서버 OCR 검증, private S3 | OCR 번역, 형광펜 |
| 다국어 | ko/en UI, 원문 유지, 번역은 플래그 off(공급자 확정 시 on) | 추가 언어 |
| 운영 | AWS 배포, 예산 알림, 백업 | Terraform/ECS/CloudFront |

---

## 4. 작업 계획

공통 DoD(모든 작업): lint·typecheck·관련 테스트 통과, 새 환경 변수는 `.env.example`(이름·설명만), 의존성/설정/migration 변경 기록, 이 파일에 워크로그와 **실제 실행한 검증 명령 및 결과** 기록, 미구현/모의/미확정 명시. 커밋은 작업 단위(하나의 논리 변경)로 제안하며 승인 없이 커밋/푸시하지 않는다. 브랜치는 `<type>/<short-description>`.

의존 관계 요약: `M0-2 → M0-3·M0-4·M0-5`, `M0-2·M0-6 → M0-7`, `M0-1 ~ M0-8 → M1`(M0-9는 M1-3에 포함). M1 스키마(M1-1)는 인증·책·진도 API의 전제. M2 UI는 M1-7(진도 API) 이후 서버 연동, 그 전에는 mock 데이터로 컴포넌트 개발 가능하나 **mock 본문이 스포일러 게이트를 우회하는 구조는 금지**.

### M0. 부트스트랩 (이번 승인 범위)

| ID | 작업 | 우선 | 의존 | DoD | 검증 |
|---|---|---|---|---|---|
| M0-1 | 저장소/환경 확인, 문서 분석, 계획·미확정 정리 | P0 | - | 이 문서 §1~§5 작성, 사용자 승인 | 사용자 승인(진행 중) |
| M0-2 | Next.js(App Router) + TypeScript(strict) 초기화. `src/` 구조, 버전·lockfile 고정, `.nvmrc`/`engines` | P0 | D-02 | `npm run dev/build` 동작, `strict` + `noUncheckedIndexedAccess`, 불필요한 보일러플레이트(샘플 페이지/에셋) 제거 | `npm run typecheck`, `npm run build` |
| M0-3 | Tailwind CSS 설정, 프로토타입 디자인 토큰(`--bg/--paper/--ink/--green/--blue/--line`, 폰트 스택) 이식, 모바일 중심 루트 레이아웃(최대폭 480, `100dvh`, safe-area) | P0 | M0-2 | 토큰이 Tailwind 테마에서 사용 가능, 360/430px 렌더 확인 | `npm run build`, 모바일 뷰포트 수동 확인 |
| M0-4 | next-intl: `ko`/`en` 메시지, 서버/클라이언트 사용 예, 로케일 결정(쿠키 → 사용자 설정 → Accept-Language), 하드코딩 문구 금지 | P0 | M0-2 | 최소 2개 문자열(브랜드 슬로건, 안내문)이 ko/en 전환, ko/en 키 불일치 테스트 | Vitest(메시지 키 동일성), 수동 전환 확인 |
| M0-5 | ESLint(next + jsx-a11y), Vitest(+jsdom 필요 시 Testing Library), 스크립트: `lint`, `typecheck`, `test`, `build`; `server-only` 경계 규칙 | P0 | M0-2 | 모든 스크립트 성공, 샘플 단위 테스트 1개 | `npm run lint && npm run typecheck && npm test && npm run build` |
| M0-6 | `compose.yaml`: PostgreSQL(개발 DB + 별도 테스트 DB), 볼륨, healthcheck, 포트 `5433` 제안(호스트 5432 충돌 회피), 개발 전용 계정 | P0 | D-01 | `docker compose up -d` 후 healthy. 비밀 없는 개발 기본값만 | `docker compose ps`, `psql` 연결 — **Docker 설치 전에는 미실행으로 기록** |
| M0-7 | Drizzle 설정(`drizzle.config.ts`, 클라이언트 모듈, `db:generate/migrate/studio` 스크립트), DB 연결 통합 테스트, 빈 baseline migration 절차 문서화 | P0 | M0-2, M0-6, D-03 | migration이 SQL 파일로 생성·적용·재적용 멱등, 테스트 DB에서 통합 테스트 통과, 운영 수동 DDL 금지 문구 | `npm run db:migrate`, `npm run test:integration` |
| M0-8 | `.env.example`(DATABASE_URL, APP_ENV 등 이름+설명), `.gitignore`(`.env*` 단 `.env.example` 제외, `.next`, `node_modules`, `.DS_Store` 등), 추적 중인 `.DS_Store` 해제 | P0 | M0-2 | 실제 값 없음, `git status`에 불필요 파일 없음 | `git status`, `git check-ignore -v .env .DS_Store` |
| M0-9 | (이관) 개발 전용 인증/스토리지 adapter 골격 + dev seed → **M1-3으로 이관**(2026-12-03 사용자 결정: 지금은 불필요, 인증 설계와 함께 구현) | - | - | - | - |

M0-9는 M1-3에서 인증 설계와 함께 구현한다(위 결정).

### M1. 핵심 데이터/인증/책

| ID | 작업 | 우선 | 의존 | DoD | 검증 |
|---|---|---|---|---|---|
| M1-1 | MVP 스키마 migration: users, user_identities, contents(CHECK `BOOK`), books, book_editions, user_contents, comments(복합 FK/CHECK/인덱스), comment_likes. 이미지/신고/번역 테이블은 M3에서 | P0 | M0-7 | data-model.md 제약(UQ/CHECK/FK) 모두 구현, down/재생성 절차 기록 | DB 통합 테스트: ISBN 중복, 0/100, page 범위, BOOK 상세 일치, VIDEO 거절, ISBN/페이지 NULL, 부모-작품 일치, 좋아요 중복 |
| M1-2 | 진도/가시성 순수 함수(`lib/`): 페이지 우선·% 비교, floor 계산, 완독 처리 | P0 | M0-5 | api-security.md 테스트 목록의 경계 전부 | Vitest: 40/41%, 121p vs 120p, 다른 판본, 0/100, 완독 취소 |
| M1-3 | 인증: 토큰 검증 모듈(issuer/서명/만료/token_use/client), `(issuer, subject)→user_id`, 이메일 병합 금지, 세션 방식. **+ (M0-9 이관) 개발 전용 모의 인증/스토리지 adapter, dev seed** | P0 | M1-1, D-04, M0-9 | 위조/만료 토큰 거절, 신규 사용자 생성 멱등, dev mock fail closed. 실제 Cognito 연동은 M4 | 단위/통합 테스트(로컬 서명 키로 JWT 테스트) |
| M1-4 | `/api/v1/me` GET/PATCH(닉네임·언어), 일관된 에러 코드/응답 형식, zod 검증 | P1 | M1-3 | 소유권/입력 검증 테스트 | API 통합 테스트 |
| M1-5 | 도서 검색 adapter(+fixture) 및 `GET /catalog/search`: 기존 작품 후보 포함, 외부 호출은 테스트용만 | P1 | M1-1, D-09 | 서버에서만 API 키 사용, 레이트리밋 자리, 공급자 교체 가능한 얇은 모듈 | adapter 단위 테스트(fixture) |
| M1-6 | `POST /books` 등록(멱등·동시성), 후보 작품 선택/신규 생성, 전자책 단독/ISBN 없음/페이지 없음 | P0 | M1-1, M1-5 | 동시 요청에도 중복 없음, 서버가 catalog 식별자로 재검증 | 동시성·중복 통합 테스트 |
| M1-7 | 진도 `GET/PUT /contents/:id/progress`, `GET /me/contents`: 서버 재검증, 판본 변경 시 재확인 | P0 | M1-2, M1-3, M1-6 | 타인 진도 수정 불가, 저장 실패 시 기존 값 유지, 댓글 스냅샷 영향 없음 | 통합 테스트 |

### M2. 스레드와 시그니처 UX

| ID | 작업 | 우선 | 의존 | DoD | 검증 |
|---|---|---|---|---|---|
| M2-1 | 홈/검색/검색 결과/온보딩(닉네임·언어) 화면, 로딩/빈/오류 상태 | P1 | M1-4~M1-6 | 360~430px, 키보드/스크린리더 접근성 | 수동 + 컴포넌트 테스트 |
| M2-2 | 스레드 헤더 + 진도 카드(`draftProgress/savedProgress/scrollProgress` 분리 상태). 숫자·slider·swipe·이전/다음 동기화, 저장 중/실패/성공 | P0 | M0-3, M1-7, D-05 | 저장 전 서버 진도 불변, 입력 검증(빈값/소수/범위), reduced-motion | 컴포넌트 테스트(상태 동기화), 수동 모바일 |
| M2-3 | 책장 넘김 애니메이션: 제한된 leaf 레이어 재사용, `transform/opacity`, 수직 스크롤 충돌 방지 | P1 | M2-2 | 프로토타입과 동등한 느낌, 연속 드래그 시 DOM 28개 이하 유지 | 수동 + 성능 확인(실기기) |
| M2-4 | 댓글 목록 API: 진도순 cursor, `fromPercent` seek, 서버 가시성 함수 적용(부모/신고/삭제 포함), `Cache-Control: private, no-store` | P0 | M1-1, M1-2, M1-7 | 열람 가능한 응답에 댓글 스냅샷과 판본 표시용 DTO 포함, 숨김 응답에 판본 객체·본문·이미지·번역·미리보기 필드 없음, cursor 중복/누락 없음 | 통합 테스트: api-security.md의 가시성/부모-자식 시나리오 전부 |
| M2-5 | 무한 스크롤 UI, 세로 책갈피 rail(IntersectionObserver, 저장 책갈피·탐색 점 분리, 드래그 seek, 오래된 응답 무시), 빈 구간/끝/실패 처리, "여기까지 읽었어요" 구분선 | P0 | M2-4 | 스크롤/드래그가 저장 진도를 바꾸지 않음, 접근 가능한 slider/점프 입력 | 컴포넌트 테스트 + 수동, 필요 시 Playwright 도입(승인) |
| M2-6 | reveal API(`POST /comments/:id/reveal`, 상태 없는 검증·본문 1회 응답, 관리 숨김은 상태만 반환), UI의 ‘스포일러 보기 / 가리기’ 토글(가리기는 클라이언트에서 본문 제거, DELETE API 없음) | P0 | M2-4, D-08(확정) | 관리 숨김은 우회 불가, 삭제·진도 없음 거절, 대댓글은 각자 검사, 숨김 카드 높이 유사 | 통합 테스트(상태 변경 즉시 반영, 타 사용자 진도로 열기 불가, 관리 숨김 본문 비노출, no-store) |
| M2-7 | 댓글/대댓글 작성·수정·삭제, 좋아요 멱등, 판본/진도 스냅샷, 깊이 1 제한, 원문 또는 이미지 필수 규칙(M3 전에는 텍스트 필수) | P0 | M2-4, C-08 | 타인 글 수정/삭제 불가, soft delete 본문 비노출, 동시 좋아요 안전 | 통합 테스트 |
| M2-8 | 스포일러 경로 권한 테스트 총정리: 목록·상세·대댓글·번역(mock)·이미지(placeholder)·공유·캐시·SSR 직렬화 | P0 | M2-4~M2-7 | AGENTS 완료 기준의 모든 경로에 테스트 존재 | `npm test` 전체 |
| M2-9 | 모바일 접근성/반응형 검증(360/390/430, iOS Safari/Android Chrome 실기기) | P1 | M2-1~M2-7 | 수용 테스트(ux.md) 항목 체크 및 댓글·대댓글의 작성 당시 판본과 진도 표시 확인 | 수동 체크리스트를 이 파일에 기록 |

### M3. 발췌 이미지 및 안전 (요약, 착수 전 세분화)

- [ ] 1장/4MB UX, 크롭/압축/EXIF 제거/미리보기/확대. (프로토타입의 4장/10MB 로직 복제 금지)
- [ ] OCR 한국어/영어 비교 테스트 및 초기 분량 정책 확정(사용자 승인).
- [ ] 서버 업로드 검증, OCR 처리, private storage adapter, staging 및 정리.
- [ ] 이미지 접근 게이트/단기 URL, 스포일러/부모 숨김 테스트.
- [ ] 신고 UI 및 API, 운영자 검토/숨김/복구, 저작권 신고 경로.
- [ ] 번역 공급자 및 데이터 조건 검토, 확정 후 요청 기반 번역 및 cache. 미확정이면 flag off 유지.

### M4. 실제 AWS 배포 (사용자 승인 필수, 계획만 유지)

- [ ] AWS 계정/IAM/MFA/예산 알림, 서울 리전 비용 견적 및 구성 승인.
- [ ] Cognito/Google OAuth 실제 연동과 콜백 검증.
- [ ] VPC/SG/RDS private, PostgreSQL migration 및 backup/restore test.
- [ ] S3 private, EC2 role, 보안/암호화/lifecycle.
- [ ] EC2 + Docker + Nginx + HTTPS, healthcheck 및 기본 운영 로그.
- [ ] 운영 배포 전 테스트/약관/개인정보/저작권/계정 삭제 정책 확인, 모의 기능 없는지 점검.
- [ ] 실제 모바일 테스트(iOS/Android) 및 사용자 테스트 시작. GitHub Actions/CloudWatch 운영 보완.

### M5. 사용자 검증 후 후보 (미확정)

판본별 댓글 필터, 공동 편집형 인물 위키·관계도, Sofa 마스코트는 [후속 백로그](docs/backlog.md)에서 관리한다. MVP 작업 순서는 기존 M0~M4 계획을 따른다.

- [ ] 사용자 직접 등록 정책 검토(검색 미지원 전자책/독립출판물).
- [ ] 영상 유형/버전 및 감상 진도 모델 확장, 영화 타이머/수동 보정, 기존 커뮤니티 재사용 검증. 독서 MVP 이후 별도 결정.
- [ ] 드라마/애니메이션 회차, 팟캐스트, 웹툰 확장 검토.
- [ ] 최신순/인기순, 사용자 참여 판본 anchor 매핑 및 검증.
- [ ] 신고 대상 AI 보조 검토, 제재 이력.
- [ ] React Native + Expo 앱(공통 API 재사용), 앱 스토어 정책/Apple 로그인 검토.
- [ ] 트래픽에 따른 AWS 확장 및 Terraform 도입 여부 판단.

---

## 5. 워크로그

양식:

```
날짜:
작업 ID/제목:
상태: TODO / IN_PROGRESS / BLOCKED / DONE
구현 및 변경 파일:
검증 명령/결과(미실행 포함):
결정/이유:
남은 문제/후속 작업:
```

### 2026-12-02 — M0-1 요구사항 분석 및 개발 계획

- 상태: DONE (사용자 승인 대기)
- 구현 및 변경 파일: `TASKS.md`(전면 개정). 코드/설정 변경 없음.
- 검증: 코드 실행 없음. `node -v`(v26.0.0), `npm -v`(11.12.1), `docker`/`aws` 미설치 확인, `npm view`로 패키지 버전/peer/engines 조회, `lsof`로 5432 포트 점유(Homebrew PG14) 확인, `git ls-files`로 `.DS_Store` 추적 확인.
- 결정/이유: `repositories` 계층 생략(C-07), `AWS_S3_BUCKET` 명칭 사용(C-06), 포트 5433 제안(5432 충돌).
- 남은 문제: D-01(Docker), D-02(TypeScript 버전), D-03(드라이버) 결정 후 M0-2부터 진행.
- AWS: 리소스 생성/조회 없음.

### 2026-12-02 — M0-2 ~ M0-8 초기 환경 구성

- 상태: DONE (M0-9 제외). 브랜치 `chore/project-setup`, 커밋 없음. 로컬 컨테이너 런타임은 Docker Desktop → **OrbStack**으로 변경(2026-12-03, 사용자 결정; compose.yaml 변경 없음).
- 구현 및 변경 파일: `package.json`, `package-lock.json`, `.npmrc`(save-exact), `.nvmrc`(26), `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.mts`, `drizzle.config.ts`, `compose.yaml`, `.gitignore`, `.env.example`, `src/app/{layout,page,globals.css,favicon.ico}`, `src/i18n/{config,request}.ts`, `src/i18n/messages/{ko,en}.json`, `src/server/db/{schema,client}.ts`, `drizzle/0000_baseline.sql`(+meta), `tests/unit/i18n.test.ts`, `tests/integration/db.test.ts`. `.DS_Store`는 git 인덱스에서만 제거(`git rm --cached`). `.env.local`은 로컬 전용(gitignore).
- 의존성(모두 exact 고정): next 16.4.6, react/react-dom 19.3.1, next-intl 4.16.2, drizzle-orm 0.45.4, pg 8.23.1 / dev: typescript **6.0.3**, tailwindcss 4.3.5, @tailwindcss/turbopack 4.3.5, eslint 9.39.5, eslint-config-next 16.4.6, vitest 5.1.2, drizzle-kit 0.31.11, @types/*.
- 검증(실행·성공): `npm run lint` 통과 / `npm run typecheck` 통과 / `npm test` 5건 통과 / `npm run build` 성공 / `db:generate --custom --name=baseline` 생성 확인.
- 검증(DB, 2026-12-03, OrbStack): `docker compose up -d` → `so-far-db` healthy, PostgreSQL 17.12, `so_far_dev`/`so_far_test` 생성, 포트 `127.0.0.1:5433` / `npm run db:migrate` 성공(`drizzle.__drizzle_migrations` 1건) / `npm run test:integration` 2건 통과(migration 멱등 적용 포함) / `npm test` 5건 재통과.
- 검증(**미실행**): 모바일 뷰포트 수동 확인(`npm run dev` 미실행).
- 환경 메모: Docker Desktop은 sudo 비밀번호가 필요해 제 세션에서 설치 실패 후 사용자가 설치했으나 엔진이 컨테이너를 시작하지 못해 OrbStack으로 교체. OrbStack 명령은 `~/.orbstack/bin`에 있으며, `/usr/local/bin/docker`는 삭제된 Docker Desktop을 가리키는 끊어진 링크가 남아 있음(새 터미널에서 `docker`가 안 잡히면 정리 필요).
- 결정/이유:
  - TypeScript 7.0.2는 `typescript-eslint 8.74`가 `<6.1.0`만 지원해 lint가 실패 → D-02 방침대로 6.0.3 고정.
  - `create-next-app` 템플릿의 `cacheComponents`/`partialPrefetching` 제거(개인화·스포일러 응답 캐시 안전성, 요청 범위 밖). `agentRules: false`로 `next dev`가 AGENTS.md를 수정하지 못하게 함.
  - Compose DB 포트 호스트 `127.0.0.1:5433`, init SQL은 호스트 폴더 마운트 대신 inline `configs`로 지정(Desktop 폴더 권한 의존 제거). 개발/테스트 DB 분리(`so_far_dev`, `so_far_test`), 통합 테스트는 `so_far_test` 외 URL이면 즉시 실패.
  - 로케일은 URL prefix 없이 쿠키 → Accept-Language → `ko` 순(D-06 제안안, 사용자 최종 확정은 아님).
  - `src/components`, `src/features`에서 `@/server/*` import를 ESLint로 금지.
  - 빈 baseline migration 사용(실제 테이블은 M1).
  - ESLint 10은 미적용(eslint-config-next 호환 미검증, 9 유지).
- 남은 문제: M0-9(dev 모의 인증/스토리지 adapter, seed)는 별도 승인 후 진행, 모바일 뷰포트 수동 확인, Prettier 미도입.

### 2026-12-03 — 인수인계 문서 대조

- 변경 파일은 `PRD.md`, `docs/ux.md`, `docs/api-security.md`, `docs/backlog.md`, `TASKS.md`다. 작품·판본 모델, 책갈피 3상태, 진도순 탐색과 서버 스포일러 게이트, 이미지 1장/4MB·OCR, 한영 UI와 영상 확장 경계는 기존 문서에 반영돼 있었다. 댓글 판본 표시는 요구사항·응답·수용 기준에 추가했고 후속 아이디어 3건은 백로그에 기록했다.
- `git status --short --branch`로 현재 `main` 및 부트스트랩 파일의 미추적 상태를 확인했다. 이전 워크로그의 브랜치명은 당시 기록이다. `src/server/db/schema.ts`와 `drizzle/0000_baseline.sql`은 빈 기준 스키마이고, 판본 및 댓글 테이블은 데이터 모델 문서에만 있다.
- `node -v` v26.0.0, `npm -v` 11.12.1, `docker compose ps`에서 로컬 DB healthy 확인. `npm run lint`, `npm run typecheck`, `npm test`(5건), `npm run test:integration`(2건), `npm run build`, `git diff --check`, `git diff --cached --check` 통과.
- 이번 검증은 초기 앱과 로컬 테스트 DB 기준이다. 모바일 수동 검증과 댓글 판본 표시 기능 테스트는 미실행이다. AWS CLI는 현재 PATH에서 확인되지 않았으며 계정·리소스는 조회하지 않았다.
- 다음 작업은 M0 초기 화면의 모바일·접근성 확인과 M1-1 도서·판본·진도·댓글 스키마다. M0-9(개발 전용 모의 인증/스토리지/seed)는 M1-3에 포함해 구현한다(2026-12-03 사용자 결정). 도서 공급자와 작품 매칭·사용자 확인 UX, 웹 세션, 언어 라우팅, reveal 증표, OCR·신고·번역 운영 정책은 해당 작업 전에 확정한다.

### 2026-12-03 — M1-1 MVP 스키마 migration

- 상태: DONE. 브랜치 `feat/db-schema`(chore/project-setup 끝에서 분기), 커밋 없음.
- 구현 및 변경 파일: `src/server/db/schema.ts`(users, user_identities, contents, books, book_editions, user_contents, comments, comment_likes), `drizzle/0001_mvp_core_schema.sql` + meta, `tests/integration/{helpers,schema}.test.ts`, `TASKS.md`(M0-9를 M1-3으로 이관).
- 검증(실행·성공): `npm run test:integration` 27건 통과(신규 25건) / `npm run db:migrate`로 개발 DB에 적용, 8개 테이블 확인 / `db:generate` 재실행 시 "No schema changes"(스키마-SQL drift 없음) / `npm run lint`, `typecheck`, `npm test`(5건), `npm run build` 통과.
- 테스트로 증명한 제약: VIDEO 거절, 제목 필수, ISBN 중복·형식, ISBN/페이지 NULL 전자책 단독 및 복수 NULL ISBN 허용, provider+item id 중복, **동일 ISBN 8건 동시 등록 시 1건만 성공**, 진도 0/100 경계와 범위 밖 거절, PAGE/PERCENT 모드별 page 규칙, 다른 작품의 판본 거절(진도·댓글), 완독/`completed_at` 동기화 및 완독 취소, 대댓글 부모의 작품 일치, 같은 작품의 다른 판본 대댓글 허용, 댓글 스냅샷이 진도 변경·본문 수정 후에도 유지, 좋아요 중복 거절 및 동시 멱등, `(issuer, subject)` 유일, 삭제 연쇄 없음(댓글 있는 사용자 삭제 불가), 모든 timestamp가 timestamptz.
- 발견·수정한 결함: `user_contents_page_check`가 `PAGE`인데 `current_page`가 NULL인 행을 통과시킴(SQL 3값 논리). `is not null` 명시로 수정, 테스트로 고정. 미적용 migration이라 0001을 재생성하고 테스트 DB를 초기화함.
- 결정/이유:
  - enum 대신 `varchar + CHECK`: 값 추가 시 migration이 단순함(VIDEO 등 후속 확장에 유리).
  - 모든 FK `ON DELETE NO ACTION`: "무조건 cascade 금지"(data-model.md). 계정 삭제 정책은 M4에서 확정.
  - `comments`에 `UNIQUE(id, content_id)` + 복합 FK로 부모가 같은 작품임을 DB가 보장. 판본도 `(content_id, edition_id) → book_editions(book_id, id)`로 같은 작품 안에서만 허용.
  - 새 요구사항(댓글에 작성 당시 판본의 출판사/언어/형식 표시)은 기존 `comments.edition_id` 스냅샷과 `book_editions` 컬럼으로 충족되어 스키마 변경 없음.
- DB가 아닌 서비스 계층 검증으로 남긴 것(M1-2, M1-6, M1-7, M2-7에서 구현·테스트): `current_page <= total_pages`와 `floor(page*100/total)` 일치, ISBN-13 체크디짓·ISBN-10 변환, `books`↔`contents.content_type='BOOK'` 일치(생성 트랜잭션), 대댓글 깊이 1 제한, "원문 또는 검증 이미지 필수"(이미지는 M3), 판본 변경 시 진도 재확인.
- 미구현: comment_images/comment_reports/comment_translations/media_uploads(M3). 닉네임 중복은 허용(미확정 정책의 제안값).

### 2026-12-03 — M1-2 진도 비교 및 진도 입력 검증

- 상태: DONE. 브랜치 `feat/backend-foundation`, 커밋 전.
- 구현 및 변경 파일: `src/lib/progress.ts`(`isAheadOfReader`, `percentFromPage`, `resolveProgress`), `tests/unit/progress.test.ts`(15건), `TASKS.md`.
- 검증(실행·성공): `npm test` 20건 통과(신규 15건) / `npm run lint`, `npm run typecheck` 통과. `npm run build`와 통합 테스트는 이번 작업에서 미실행(순수 함수만 추가, DB·라우트 변경 없음).
- 증명한 규칙: 같은 판본 40%/41% 경계, 페이지 우선(같은 40%에서 121p는 숨김·120p는 노출), 다른 판본은 페이지를 무시하고 정수 %로 비교, 한쪽에 페이지가 없으면 % 비교, 0/100 경계, 완독자는 진도 게이트만 해제, 완독 취소 후 낮은 진도에서 게이트 복원, `floor(page*100/total)`과 100%는 마지막 페이지에서만 도달, 소수/NaN/범위 밖 입력 거절, 전체 페이지 수를 모르는 판본의 페이지 모드 거절(`PROGRESS_PAGE_MODE_UNAVAILABLE`).
- 결정/이유:
  - 이 함수는 **진도 게이트만** 판정한다. 삭제/관리 숨김/부모 숨김/명시적 reveal·가리기는 M2-4·M2-6의 가시성 서비스가 이 함수 위에 얹는다(범위 밖 기능을 미리 만들지 않음).
  - PAGE 모드의 퍼센트는 서버가 페이지로부터 계산하며 클라이언트 값을 받지 않는다.
  - 오류는 예외 대신 `{ ok: false, code }`로 반환해 API의 일관된 에러 코드(M1-4)에 그대로 연결한다.
- 남은 문제: 에러 코드 문자열은 M1-4에서 API 공통 에러 형식과 맞춘다. 판본 변경 시 진도 재확인은 M1-7(진도 저장 서비스)에서 구현.

### 2026-12-03 — M1-3 인증 기반, 개발용 로그인, dev seed

- 상태: DONE. 브랜치 `feat/backend-foundation`, 커밋 전.
- 구현 및 변경 파일: `src/server/auth/{env,tokens,users,sessions,csrf,handlers}.ts`, `src/server/db/{index,errors}.ts`, `src/server/db/client.ts`(`Database` 타입), `src/server/http.ts`, `src/app/api/v1/dev/login/route.ts`, `src/app/api/v1/auth/logout/route.ts`, `src/server/db/schema.ts`(+`sessions`), `drizzle/0002_sessions.sql`, `scripts/seed-dev.sql`, `package.json`(`db:seed`, 의존성 `jose@6.2.19`), `tests/unit/auth.test.ts`, `tests/integration/auth.test.ts`, `tests/integration/helpers.ts`.
- 검증(실행·성공): `npm test` 37건 / `npm run test:integration` 43건 / `npm run lint`, `typecheck`, `build` 통과 / `db:generate` 재실행 시 변경 없음 / 개발 DB에 migration 적용 / `db:seed` 2회 실행해도 동일 결과(users 3, contents 1, editions 2, user_contents 2, comments 11, likes 2) / **실제 `next dev` 서버 스모크 테스트**: 로그인 200 + `HttpOnly; SameSite=Lax` 쿠키, 타 출처 요청 403, 로그아웃 204 + 쿠키 만료, `APP_ENV=production`에서 개발 로그인 404.
- 증명한 규칙: 위조 서명·만료·잘못된 issuer·잘못된 client_id·ID 토큰 오용(`token_use≠access`)·`alg: none`·HS256 공개키 혼동 공격·쓰레기 입력 모두 거절 / `APP_ENV` 미설정·미확인 값은 production으로 간주(fail closed) / `(issuer, subject)`로만 사용자 매핑, 같은 subject라도 issuer가 다르면 별개 사용자, 동시 첫 로그인 8건에 사용자 1명 / 세션은 해시만 저장, 만료·폐기·정지·탈퇴 계정 거절, 로그아웃 후 쿠키 무효 / 교차 출처·Origin 없는 POST 거절.
- 결정/이유:
  - **웹 세션(D-04 제안안 채택):** 서버가 발급한 무작위 256비트 값을 HttpOnly·SameSite=Lax(·Secure) 쿠키로 전달하고 DB에는 SHA-256 해시만 저장한다. 폐기(로그아웃·계정 삭제·정지)가 즉시 가능하고, 이후 reveal 상태를 서버에 두는 방식과도 맞는다. 외부 세션 라이브러리 불필요.
  - **의존성:** JWT 검증용 `jose`만 추가(Node 표준 crypto만으로 JWKS/RS256 검증을 직접 구현하는 것보다 안전). 토큰 키는 주입식이라 로컬 키로 테스트하고, 운영에서는 Cognito JWKS를 연결한다(M4).
  - 개발 로그인은 production에서 라우트가 404를 반환하고 코드에서도 한 번 더 `assertDevMockAllowed()`를 호출한다. seed의 사용자는 개발 로그인과 같은 identity(`dev-mock`, `dev:<소문자 닉네임>`)를 써서 `alice`/`bob`/`carol`로 로그인하면 seed 데이터와 연결된다.
  - seed는 TypeScript 실행 도구를 추가하지 않고 로컬 Compose DB에만 실행되는 SQL로 작성(`ON CONFLICT DO NOTHING`, 고정 UUID, 예시 문장은 모두 창작).
  - **개발 전용 스토리지 adapter는 이번에 만들지 않음:** 이미지 기능(M3) 전에는 호출하는 곳이 없어 미리 만들면 인터페이스를 추측으로 설계하게 된다. M3에서 함께 구현. 사용자 승인 필요 시 되돌릴 수 있는 이관 결정.
- 알려진 한계/후속: 로그인 후 닉네임·언어를 묻는 온보딩은 `/me`(M1-4)와 M2 화면에서. 실제 Cognito 로그인(Authorization Code + PKCE, 콜백)과 JWKS 연결은 M4. 프록시(Nginx) 뒤 `Origin` 비교는 배포 시 `X-Forwarded-*` 처리를 확인해야 한다(M4). 세션 만료 연장(sliding)·rate limit은 미구현.

### 2026-12-03 — M1-4 프로필 API와 공통 에러 형식

- 상태: DONE. 브랜치 `feat/backend-foundation`, 커밋 전.
- 구현 및 변경 파일: `src/lib/schemas.ts`(zod 요청 스키마), `src/server/http.ts`(`errorResponse`, `jsonResponse`, `parseJsonBody`), `src/server/me/handlers.ts`, `src/app/api/v1/me/route.ts`, `src/server/auth/handlers.ts`(공통 스키마/응답 사용), `package.json`(+`zod@4.6.7`), `tests/unit/schemas.test.ts`, `tests/integration/me.test.ts`.
- 검증(실행·성공): `npm test` 43건 / `npm run test:integration` 54건 / `npm run lint`, `typecheck`, `build` 통과 / **실제 `next dev` 스모크**: 익명 `GET /me` 401, seed 사용자 `alice` 로그인 후 `GET /me`가 seed id(`…a1`) 반환, `PATCH` 언어 변경 시 `NEXT_LOCALE` 쿠키 갱신, `{"status":"SUSPENDED"}` 400.
- 증명한 규칙: 인증 필수(위조 쿠키 포함) / 응답 `Cache-Control: private, no-store` / 공개 필드는 `id, nickname, preferredLanguage, profileImageUrl`만 / 닉네임 1~50자 경계, 공백만·제어문자·비문자열 거절 / 빈 객체와 지원하지 않는 언어 거절 / **`id, status, userId, role` 등 알 수 없는 필드는 거절(strict)** / 수정 대상은 항상 세션의 사용자, 다른 사용자는 불변 / 타 출처·Origin 없는 PATCH 403 / 정지 계정은 세션이 있어도 401 / `updated_at` 갱신 / 닉네임만 바꾸면 언어 쿠키 미변경.
- 공통 에러 형식: `{ "error": { "code", "message", "fields?" } }`. `message`는 개발자용 영문 진단 문구이며 UI는 `code`로 현지화한다. 검증 실패의 `fields`는 실패한 필드 이름만 담고 입력값은 담지 않는다(닉네임 등 사용자 입력이 로그/응답에 되돌아가지 않게 함). 코드: `NOT_FOUND`, `VALIDATION_FAILED`, `AUTH_REQUIRED`, `AUTH_CSRF_REJECTED`, `AUTH_ACCOUNT_INACTIVE`.
- 결정/이유: zod 도입(계획된 유일한 검증 라이브러리, 모든 후속 API의 입력 검증에 사용). 언어 변경 시 `NEXT_LOCALE` 쿠키를 같이 갱신해 서버 렌더 UI가 저장된 설정을 따르게 함(D-06 제안안: URL prefix 없이 쿠키 + 사용자 설정). 닉네임 중복은 허용(미확정 정책의 제안값).
- 미구현/후속: `DELETE /me`(계정 삭제 흐름)는 삭제·보존 정책 미확정이라 만들지 않음(M4 전 확정). 최초 로그인 직후 닉네임·언어를 묻는 온보딩 화면은 M2-1. rate limit(작성·검색·신고 등 API 전반)은 아직 없음 — 공급자/배포 구성 확정 후 일괄 설계 필요.

### 2026-12-03 — M1-5 도서 검색 adapter와 fixture

- 상태: DONE(fixture 공급자 기준). 브랜치 `feat/backend-foundation`, 커밋 전.
- 구현 및 변경 파일: `src/lib/isbn.ts`, `src/server/integrations/catalog/{types,fixture,index}.ts`, `src/server/services/catalog.ts`, `src/server/catalog/handlers.ts`, `src/app/api/v1/catalog/search/route.ts`, `src/server/rate-limit.ts`, `src/server/http.ts`(`RATE_LIMITED`, `CATALOG_UNAVAILABLE`, 추가 헤더), `src/lib/schemas.ts`(`catalogSearchSchema`), `scripts/seed-dev.sql`(판본 출처를 `fixture`로), 테스트 `tests/unit/{isbn,rate-limit,catalog-fixture}.test.ts`, `tests/integration/catalog.test.ts`.
- 검증(실행·성공): `npm test` 53건 / `npm run test:integration` 63건 / `npm run lint`, `typecheck`, `build` 통과 / **실제 `next dev` 스모크**: 검색 결과가 seed 판본과 연결(아래), 쿼리 누락 400, `APP_ENV=production`에서 503.
- 증명한 규칙: ISBN-13 체크디짓 검증, 하이픈/공백 정규화, ISBN-10→13 변환(`0306406152`→`9780306406157`, 체크디짓 `X` 포함), 잘못된 ISBN 거절 / 이미 등록된 판본은 **ISBN 일치 또는 같은 공급자의 item id 일치일 때만** `REGISTERED`(다른 공급자의 같은 item id나 다른 ISBN은 `NEW`) / 비로그인 접근 허용(FR-01), 응답 `private, no-store` / 쿼리 1~100자, 알 수 없는 파라미터 거절, 입력값을 응답에 되돌리지 않음 / 사용자 또는 클라이언트 단위 요청 제한과 `Retry-After` / 공급자 오류·시간 초과(5초)는 `CATALOG_UNAVAILABLE`(502)로 변환하고 상류 오류 내용을 노출하지 않음 / production에서는 fixture가 거절되어 503.
- 결정/이유:
  - 공급자는 `CatalogProvider` 인터페이스(검색 함수 하나)로만 분리했다. 실제 공급자(알라딘 등)는 계약·비용·저장 조건 확인 후(D-09) 이 인터페이스를 구현해 교체한다. API 키는 서버 환경 변수로만 읽도록 하고, 실제 공급자 확정 시 `.env.example`에 추가한다.
  - 등록 여부 표시는 **정확 일치만** 구현했다. 같은 작품 후보(유사 제목/저자 등) 추천 규칙은 제품 정책이 미확정이라 만들지 않았다(M1-6에서 규칙 제안 후 승인).
  - 요청 제한은 프로세스 메모리 고정 창이다(단일 인스턴스 가정, Redis 미도입). 프록시 뒤의 클라이언트 주소는 프록시 설정 전에는 신뢰할 수 없어 M4에서 `X-Forwarded-For` 처리를 확정해야 한다.
  - fixture의 ISBN은 체크디짓만 맞춘 가짜 값이며, 출판사·표지는 실제 데이터가 아니다.
- seed 변경: 데미안 두 판본의 `source_provider`를 `fixture`로 바꿔 개발 서버에서 "데미안" 검색 시 등록 상태가 표시된다(개발 DB는 UPDATE로 반영).
- 미구현/후속: 실제 도서 공급자 연동과 이용조건 확인(D-09), 표지 이미지 저장 정책(현재는 공급자 URL을 그대로 전달만 함, 저장하지 않음), 같은 작품 후보 추천(M1-6), 요청 제한의 공유 저장소(필요 시).

### 2026-12-03 — M1-6 책·판본 등록과 작품 조회

- 상태: DONE(후보 추천 제외). 브랜치 `feat/backend-foundation`, 커밋 전.
- 구현 및 변경 파일: `src/server/services/books.ts`, `src/server/books/handlers.ts`, `src/app/api/v1/books/route.ts`(POST), `src/app/api/v1/books/[bookId]/route.ts`(GET), `src/server/integrations/catalog/{types,fixture}.ts`(`getItem` 추가), `src/lib/schemas.ts`(`registerBookSchema`, `bookIdSchema`), `src/server/http.ts`(오류 코드), 테스트 `tests/integration/books.test.ts`(신규 16건)와 `tests/integration/catalog.test.ts`·`tests/unit/catalog-fixture.test.ts` 보완.
- 검증(실행·성공): `npm test` 54건 / `npm run test:integration` 79건 / `npm run lint`, `typecheck`, `build` 통과 / **실제 `next dev` 스모크**: 익명 등록 401, 한국어 종이책 등록 후 영어 전자책을 같은 작품에 추가, 재검색 시 REGISTERED, 비로그인 `GET /books/:id`로 작품과 두 판본 조회(스모크 데이터는 정리해 개발 DB를 seed 상태로 복원).
- 증명한 규칙: 로그인 필수·동일 출처·본문 검증(알 수 없는 필드, 클라이언트가 공급자를 지정하는 필드, 잘못된 UUID 거절) / **메타데이터는 서버가 공급자에서 `providerItemId`로 재조회** / 전자책 단독(ISBN·전체 페이지·출판사 NULL) 등록, 종이책은 ISBN과 페이지 저장 / **재요청은 멱등**(200, `created:false`, 데이터 불변) / 같은 ISBN의 다른 공급자 항목도 기존 판본으로 처리 / 이미 등록된 항목은 대상 작품 지정과 무관하게 기존 등록을 반환(판본 이동 없음) / 한국어판과 영어판을 한 작품에 연결 / 존재하지 않는 작품·항목은 404이며 아무것도 생성하지 않음 / **동시 8건 등록 시 작품·도서·판본 각 1개, 응답은 201 1건과 200 7건** / 잘못된 ISBN·음수 페이지·공백 출판사는 NULL로 저장하고 빈 제목은 거절 / 공급자 오류는 상류 내용 노출 없이 502, 생성물 없음 / 사용자별 분당 10건 제한 / production에서 503.
- 결정/이유:
  - 등록 위치는 사용자가 **명시적으로 선택**한다(`NEW_WORK` 또는 `EXISTING_WORK`+`contentId`). 서버가 임의로 같은 작품으로 묶지 않는다(잘못된 연결 방지, FR-02 "사용자 선택 시만 등록").
  - 작품 표시 제목은 판본 언어에 맞춰 `title_ko`/`title_en`에, 그 밖의 언어는 `original_title`에 저장한다.
  - **표지 URL은 저장하지 않는다**: 공급자 이용조건 확인 전(D-09)이라 `cover_image_url`은 NULL이다. 출처(`source_provider`, `source_item_id`)는 보존한다.
  - 동시성은 트랜잭션 + 기존 UNIQUE(ISBN, 출처)로 처리한다. 경합에서 진 요청은 트랜잭션이 롤백되어 고아 작품이 남지 않고, 승자의 등록을 반환한다.
  - `GET /books/:id`는 비로그인에 공개하되(FR-01) `created_by`, 출처, 표지 필드는 응답에서 제외한다.
- 미구현/후속: **같은 작품 후보 추천**(사용자 승인 후 구현, 제안은 사용자 보고 참조), 작품 직접 검색(등록된 작품을 제목/저자로 찾아 판본 연결), 직접 등록(M5), 잘못된 작품 연결 신고(M3 신고 기능), 작품 병합·삭제(운영자, 후속).

### 2026-12-03 — M1-6(이어서) 같은 작품 후보 추천과 등록된 작품 검색

- 상태: DONE. 브랜치 `feat/backend-foundation`, 커밋 전. 사용자가 후보 기준과 작품 검색 방식을 승인함(2026-12-03).
- 구현 및 변경 파일: `src/lib/matching.ts`, `src/server/services/books.ts`(`findCandidateWorks`, `searchWorks`), `src/server/services/catalog.ts`(`candidates` 추가), `src/server/books/handlers.ts`(`handleSearchWorks`), `src/app/api/v1/books/route.ts`(GET), `src/server/catalog/handlers.ts`(`rateLimitKey` 공유), `src/lib/schemas.ts`, `docs/api-security.md`(엔드포인트 표), 테스트 `tests/unit/matching.test.ts`(9건), `tests/integration/work-linking.test.ts`(14건).
- 검증(실행·성공): `npm test` 63건 / `npm run test:integration` 93건 / `npm run lint`, `typecheck`, `build` 통과 / **실제 `next dev` 스모크**: "데미안" 검색에서 등록된 판본은 REGISTERED·후보 없음, 개정판은 NEW이며 seed의 "데미안"이 후보로 표시, `hesse` 작품 검색 결과에 두 판본 포함, `%` 검색은 빈 결과, `q` 누락 400.
- 후보 기준(확정): **같은 저자 AND 제목 일치.** 저자는 이름 순서·대소문자·구두점을 무시한 토큰 집합이 같아야 하고(`Hermann Hesse` = `Hesse, Hermann`), 저자가 비어 있으면 절대 일치하지 않는다. 제목은 대소문자·공백·구두점을 무시해 같거나, 한쪽이 다른 쪽을 포함하되 짧은 쪽이 3자 이상이어야 한다(`a`, `ab` 같은 조각이 우연히 포함되는 오탐 방지). 비교 대상은 작품 제목(ko/en/원제)과 모든 판본 제목이다. 자동 연결은 하지 않으며 사용자가 선택한다. 후보는 최대 5개.
- 알려진 한계: 다른 문자로 쓴 저자명(`Hermann Hesse` ↔ `헤르만 헤세`)과 번역 제목(`Demian` ↔ `데미안`)은 후보로 잡히지 않는다. 개선 방향은 [docs/backlog.md](backlog.md)에 기록했다(2026-12-04 사용자 요청). 이 경우를 위해 **등록된 작품 검색(`GET /books?q=`)**으로 사용자가 직접 찾아 `EXISTING_WORK`로 연결한다(테스트로 증명).
- 결정/이유: 작품 검색은 제목·판본 제목·저자의 부분 일치(대소문자 무시)이며 `%`, `_`는 문자 그대로 취급한다. 후보 계산은 저자의 가장 긴 이름 토큰으로 DB를 좁힌 뒤(최대 50건) 코드에서 정확한 규칙을 적용한다(전체 작품 스캔 방지). 작품 수가 크게 늘면 전문 검색/정규화 컬럼 도입을 재검토한다.
- 미구현/후속: 잘못된 연결 신고와 작품 병합(M3·운영), 직접 등록(M5), 후보 규칙은 사용자 테스트 후 보정 가능.

### 2026-12-04 — M1-7 읽는 책·진도 조회/저장 API (M1 완료)

- 상태: DONE. 브랜치 `feat/backend-foundation`, 커밋 전.
- 구현 및 변경 파일: `src/server/services/progress.ts`, `src/server/progress/handlers.ts`, `src/app/api/v1/contents/[contentId]/progress/route.ts`(GET, PUT), `src/app/api/v1/me/contents/route.ts`(GET), `src/lib/schemas.ts`(`saveProgressSchema`, `contentIdSchema`), `src/server/http.ts`(진도 관련 오류 코드), `docs/api-security.md`(진도 저장 본문 설명), `tests/integration/progress.test.ts`(21건).
- 검증(실행·성공): `npm test` 63건 / `npm run test:integration` 114건 / `npm run lint`, `typecheck`, `build` 통과 / **실제 `next dev` 스모크**(seed 사용자 `alice`): 익명 401, 저장된 128쪽/40% 조회, 150쪽 저장 시 서버가 46% 계산, 범위 밖 페이지 거절 후 150쪽 유지, 페이지 모드에 클라이언트 `percent`를 보내면 400, 타 출처 403, `GET /me/contents`에 데미안과 진도 표시(스모크 후 seed 상태 128쪽/40%로 복원).
- 증명한 규칙: 로그인·동일 출처·활성 계정 필수 / **페이지 모드 퍼센트는 서버 계산**(`percent`, `userId`, `status`, `completedAt` 등 알 수 없는 필드와 진도 값 누락은 400) / 0쪽·마지막 페이지·100%는 저장되지만 **자동 완독되지 않음** / 전체 페이지 수를 모르는 판본의 페이지 모드, 범위 밖·소수·음수 값 거절 / **실패한 저장은 이전 진도를 유지** / 진도 감소 허용 및 기존 댓글의 페이지·퍼센트·판본 스냅샷 불변 / 완독은 100%(마지막 페이지)로 저장되고 재완독 시 `completed_at` 유지, 더 낮은 진도를 명시하면 완독 취소(`completed_at` NULL) / 전자책 완독은 100% / 판본 변경 시 서버가 페이지를 변환하지 않고 명시값만 저장, `editionChanged:true`, 사용자·작품당 진도 행 1개 유지, 이전 댓글은 원래 판본 유지 / 다른 작품의 판본·없는 판본은 `EDITION_NOT_FOUND`(404), 없는 작품 404 / 사용자별 진도 분리 / **동시 첫 저장 8건에도 오류 없이 행 1개** / 사용자당 분당 60회 제한 / 읽는 책 목록은 내 것만, 최근 갱신순, 작품·현재 판본·진도 포함.
- 결정/이유: 저장된 진도가 없는 것은 오류가 아니라 `{progress:null}`로 응답해 UI가 책갈피 설정을 유도할 수 있게 함. 저장은 단일 upsert 한 문장이라 실패 시 이전 값이 남고 경합에도 안전(동시 저장은 마지막 쓰기 우선). `started_at`은 최초 저장 시각으로 유지. 읽는 책 목록은 최근 갱신순 최대 50건(커서 페이지네이션은 목록이 커지면 도입).
- M1 종료 상태: 백엔드 기반(스키마, 진도 규칙, 개발용 로그인·세션, `/me`, 도서 검색·등록·작품 검색, 진도 저장)이 완료됐다. 화면은 없다. 다음은 M2(첫 화면과 스포일러 게이트 구현).
- 미구현/후속: 읽는 책 목록 페이지네이션, 진도 변경 이력(문서상 후속), 계정 삭제 시 진도 처리(M4 전 정책 확정).

### 2026-12-04 — M2-A 책 페이지와 진도 카드

- 상태: DONE(실기기 검증 제외). 브랜치 `feat/progress-card`(PR #3 병합 후 `main`에서 분기), 커밋 전.
- 구현 및 변경 파일: `src/app/contents/[contentId]/page.tsx`(책 헤더 + 카드, 비로그인은 안내), `src/components/progress/ProgressCard.tsx`, `src/components/DevLogin.tsx`(개발 모드에서만 렌더), `src/lib/progress-ui.ts`, `src/lib/work-title.ts`, `src/server/auth/current-user.ts`, `src/app/globals.css`(책장 넘김 레이어, 슬라이더, 색 토큰), `src/i18n/messages/{ko,en}.json`, `playwright.config.ts`, `tests/e2e/{global-setup.ts,progress-card.spec.ts}`, `tests/unit/{progress-ui.test.ts,ProgressCard.test.tsx}`, `vitest.config.mts`, `.gitignore`, `package.json`.
- 의존성(개발용, exact 고정): `jsdom`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/user-event`, `@playwright/test`, `@axe-core/playwright`. 운영 코드 의존성 추가 없음.
- 검증(실행·성공): `npm test` 98건(신규 35건: 순수 로직 11, 컴포넌트 24) / `npm run test:integration` 114건 / **`npm run test:e2e` 21건**(Chrome 에뮬레이션 360·390·430px × 7개 시나리오) / `lint`, `typecheck`, `build` 통과 / 스키마 drift 없음 / 스크린샷으로 한국어·영어 화면과 가장 좁은 360px 직접 확인.
- e2e가 증명한 것: 가로 넘침 없음, 카드의 모든 버튼·입력이 44px 이상, 숫자·슬라이더·이전/다음 버튼이 하나의 draft를 공유, **저장 전에는 서버 진도가 바뀌지 않고 새로고침하면 원래 값**, 책갈피 저장 후 서버와 새로고침에서 유지, 카드 스와이프(마우스 포인터)가 draft만 바꾸고 저장 진도는 불변, `prefers-reduced-motion`에서 책장 레이어 없음, 판본 전환 시 0에서 시작·자동 변환 안내, 한국어·영어 모두 axe 접근성 위반 0건.
- 발견·수정: (1) axe가 프로토타입의 연한 회색·녹색 글자색의 대비 부족(3.3:1)을 잡아 AA 기준(4.5:1) 이상으로 글자색만 조정(`--color-muted` #858981→#666b62, 저장 안내용 `--color-green-text` #5a7355 추가, 장식용 색은 유지). (2) 표지의 한글 제목이 글자마다 세로로 쪼개져 자간·줄바꿈 수정. (3) 저장 버튼이 어정쩡하게 걸려 전체 폭으로 변경.
- 결정/이유:
  - 모드는 판본에서 결정: 전체 페이지 수가 있으면 PAGE, 없으면 PERCENT(C-02 확정안). 판본이 여러 개면 판본 선택을 보여 주고(프로토타입의 종이책/전자책 탭을 대체), 전환 시 쪽수를 자동 변환하지 않고 해당 판본에 저장된 값 또는 0에서 시작.
  - draft/saved 상태 분리: 저장 성공 시 서버 응답이 saved가 되고, 저장 실패 시 saved와 draft를 그대로 둔 채 재시도 안내. 저장 중에는 버튼을 비활성화해 중복 전송 방지.
  - 책장 넘김은 `transform/opacity`만 사용하고 레이어를 최대 28개로 제한, 변화량에 따라 최대 7장.
  - 로그인 상자는 개발 모드에서만 렌더(`isDevMockAllowed`), 운영에서는 로그인 안내 문구만. 실제 Google 로그인은 M4.
  - e2e는 개발 DB가 아닌 `so_far_test`에서 별도 dev 서버(3200 포트)로 실행하며 시작 시 마이그레이션·초기화·seed. Chrome은 설치된 것을 사용(브라우저 다운로드 없음). 통합 테스트와 e2e는 같은 DB를 쓰므로 동시에 실행하지 않는다.
- 알려진 한계/후속: iOS Safari·Android Chrome 실기기 검증은 미실행(M2-9). 스와이프는 마우스 포인터로 검증했고 실제 터치 제스처는 실기기에서 확인 필요. `npm audit` 경고 4건(moderate)은 `drizzle-kit`의 개발용 하위 의존성 `esbuild`에서 오며 운영 코드에는 포함되지 않음(강제 업데이트는 하지 않음, drizzle-kit 업데이트 시 재확인). 홈/검색/온보딩 화면과 "N명이 함께 읽고 있어요" 같은 참여자 수는 M2-1 이후. 세로 책갈피 rail과 댓글 피드는 M2-B.

### 2026-12-04 — M2-A 도서 헤더와 진도 카드 디자인 보정

- 상태: 구현 완료. 작업 브랜치는 `feat/progress-card`.
- 변경 파일: `src/app/contents/[contentId]/page.tsx`, `src/components/progress/ProgressCard.tsx`, `src/app/globals.css`, `tests/unit/ProgressCard.test.tsx`, `tests/e2e/progress-card.spec.ts`, `TASKS.md`.
- 결정과 이유: 도서 제목을 굵게, 진도 숫자는 Georgia 보통 굵기로 표시한다. 판본 선택은 카드 제목 옆에 배치하고 네이티브 선택 목록에서 출판사를 포함한 전체 이름을 제공한다. 같은 언어·형식의 판본이 여러 개면 선택 영역에도 출판사를 표시한다. 이전·다음은 진도 숫자 양옆으로 옮겨 숫자 입력과 저장 버튼이 한 줄에 배치될 공간을 확보한다. 저장 판본이 다를 때만 저장 상태에 판본 정보를 표시하고, 완독 조작과 상태를 저장 정보 옆에 배치한다.
- 검증: `npm test` 99건, `npm run test:integration` 114건, `npm run test:e2e` 21건 통과. 통합·E2E는 별도 임시 PostgreSQL에서 실행했다. Chrome 360·390·430px 스크린샷, 입력 및 버튼 터치 영역, 한·영 axe 검사 확인. `npm run typecheck`, `npm run build`, `git diff --check` 통과. 기본 lint는 기존 미추적 `.next-e2e/` 생성물을 검사해 실패했고 `npm run lint -- --ignore-pattern '.next-e2e/**'`는 통과했다.
- 남은 검증: iOS Safari·Android Chrome에서 네이티브 판본 선택과 실제 터치 스와이프 확인(M2-9). 의존성, 설정, 마이그레이션 변경 없음.

### 2026-12-04 — M2-A 버튼 높이 보정

- `ProgressCard.tsx`와 `globals.css`에서 판본 선택·숫자 입력·저장 버튼의 표시 높이를 44px에서 36px로 조정했다. 터치 영역은 44px를 유지하고 카드 내부 세로 간격을 줄였다. 참여자 집계 및 헤더 표시는 M2-1 이후 범위다.
- 검증: `npm test` 99건, `npm run test:integration` 114건, `npm run test:e2e` 21건 통과. Chrome 360px 화면 확인, 360·390·430px 터치 영역 및 한·영 axe 검사 통과. `npm run typecheck`, `npm run build`, `npm run lint -- --ignore-pattern '.next-e2e/**'`, `git diff --check` 통과. iOS Safari·Android Chrome 실기기 확인은 M2-9에 남아 있다.

### 2026-12-04 — M2-A 진도 카드 세로 여백 조정

- `ProgressCard.tsx`와 `globals.css`에서 카드 상하 패딩(19→12px), 숫자 영역 높이(122→110px), 힌트·슬라이더·저장 조작 주변 여백을 줄였다. 좌우 패딩과 버튼의 44px 터치 영역은 유지했다.
- 검증: `npm test` 99건, `npm run test:integration` 114건, `npm run test:e2e` 21건 통과. Chrome 360px 스크린샷 확인. `npm run typecheck`, `npm run build`, `npm run lint -- --ignore-pattern '.next-e2e/**'`, `git diff --check` 통과. 실기기 확인은 M2-9에 남아 있다.

### 2026-12-04 — M2-A 판본 선택·페이지 입력·저장 버튼 높이 추가 조정

- `ProgressCard.tsx`와 `globals.css`에서 판본 선택, 페이지 입력, 저장 버튼의 표시 높이와 실제 영역을 32px로 맞췄다. 판본명이나 저장 문구가 여러 줄이면 높이가 늘어난다. 기존 44px 목표는 이전·다음과 완독 버튼에 적용한다. `tests/e2e/progress-card.spec.ts`에 컨트롤별 크기 확인을 반영했다.
- 검증: `npm test` 99건, `npm run test:integration` 114건, `npm run test:e2e` 21건 통과. Chrome 360px 화면과 360·390·430px 크기 및 한·영 axe 검사 확인. `npm run typecheck`, `npm run build`, `npm run lint -- --ignore-pattern '.next-e2e/**'`, `git diff --check` 통과. 실기기 확인은 M2-9에 남아 있다.

### 2026-12-04 — M2-4 댓글 목록 API와 가시성 함수

- 상태: DONE(API). 브랜치 `feat/comment-feed`, 커밋 전. UI(M2-5)와 reveal API(M2-6)는 다음 작업.
- 변경 파일: `src/lib/visibility.ts`(가시성 순수 함수), `src/server/services/comments.ts`, `src/server/comments/handlers.ts`, `src/app/api/v1/contents/[contentId]/comments/route.ts`, `src/app/api/v1/comments/[commentId]/replies/route.ts`, `src/lib/schemas.ts`(조회 query), `src/server/http.ts`(`INVALID_CURSOR`), `scripts/seed-dev.sql`(관리자 숨김·삭제·부모 숨김 대댓글 샘플), `tests/unit/visibility.test.ts`, `tests/integration/comments.test.ts`, `TASKS.md`.
- 구현: `GET /contents/:id/comments?cursor|fromPercent&limit`(root, 기본 20/최대 50, `(percent, created_at, id)` keyset), `GET /comments/:id/replies?cursor&limit`(오래된 순). 열람 가능한 댓글만 본문·언어·판본 객체를 포함하고, 숨김 댓글은 별도 허용 목록 DTO(`visibility: HIDDEN`, `hiddenReason`, `canReveal`, 진도·작성자·좋아요/답글 수)만 반환한다.
- 가시성 우선순위: 관리자 숨김(`UNDER_REVIEW`/`HIDDEN`) → 저장 진도 없음(`NO_PROGRESS`, reveal 불가) → 부모가 숨김이면 `PARENT`(대댓글은 기본 숨김, 개별 열기 가능) → 진도 게이트 `PROGRESS`. `FLAGGED`(신고만 접수)는 정상 노출한다(C-18: 상태 전이는 운영자 수동). 완독은 진도 게이트만 해제하고 관리자 숨김은 그대로다.
- 결정: ① 보기 상태는 서버에 저장하지 않는다(C-10 확정). ② 삭제된 root는 목록에서 제외하고 그 대댓글 조회는 404로 처리한다(삭제 댓글 자리 표시는 M2-7에서 결정). ③ 커서는 content/부모에 묶인 base64url 토큰이며 `created_at`은 마이크로초 문자열로 보관해 정밀도 손실을 막는다. 다른 작품 커서·`cursor+fromPercent` 동시 사용은 400. ④ 진도가 없으면 목록은 200으로 모두 숨김 카드를 반환하고 `hasSavedProgress: false`로 UI가 진도 설정을 안내한다. ⑤ `fromPercent`와 스크롤은 저장 진도를 바꾸지 않음을 테스트로 고정.
- 검증(실행·성공): `npm test` 106건(신규 7) / `npm run test:integration` 131건(신규 17: 인증·404·no-store, 진도 없음, 페이지 우선 정렬/게이트, 판본 DTO 노출/비노출, 관리자 숨김 및 완독자, 삭제·답글 수, 커서 중복/누락 없음·중간 삽입, `fromPercent`와 끝 상태, 잘못된 query·타 작품 커서, 사용자별 게이트, 대댓글 부모 숨김/관리자 숨김 케이스) / `npm run lint`, `typecheck` 통과. 개발 서버(3100)에서 seed 후 실제 호출: 숨김 응답에 `content` 키 없음, 관리자 숨김 부모의 대댓글은 `PARENT` 숨김, 익명 401, `limit=0` 400, 모든 응답 `private, no-store`. `npm run build`와 e2e는 이번 작업(UI 변경 없음)에서 미실행.
- 남은 이슈: reveal API(M2-6)와 피드 UI(M2-5), 번역·이미지 경로의 숨김 테스트(M2-8, 해당 기능은 M3), 정지·탈퇴 작성자의 댓글 처리(계정 삭제 정책 확정 후), `likedByMe`는 M2-7. 개발 DB의 alice 진도가 3%/10p로 바뀌어 있어 seed 샘플 대부분이 숨김으로 보인다(seed는 기존 행을 덮어쓰지 않음).

### 2026-12-04 — 작품 공개 번호(`content_no`)

- 상태: DONE. 브랜치 `feat/comment-feed`(PR #6 머지 후 main에 맞춰 이어서 작업), 커밋 전.
- 배경/결정: 주소에 UUID(내부 PK)가 노출되어 길고 읽기 어렵다는 사용자 의견. 내부 PK는 UUID로 유지하고, 주소와 사람이 쓰는 용도로 자동 부여되는 정수 번호를 별도 컬럼으로 둔다(알라딘·네이버 웹툰과 같은 방식). 순번 노출은 책 메타데이터가 공개 정보이고 스레드·댓글은 로그인과 진도로 서버가 막으므로 허용(등록 수·순서가 드러나는 한계 인지).
- 변경: `contents.content_no integer GENERATED ALWAYS AS IDENTITY` + `UNIQUE`(`drizzle/0003_curly_thor.sql`, 기존 행은 순번 자동 부여, 직접 지정·재사용 불가), 페이지 `/contents/[contentNo]`, API `/api/v1/contents/[contentNo]/{progress,comments}`, `getBook`·`/me/contents` 응답에 `contentNo`, `contentNoSchema`(`^[1-9]\d{0,9}$` 및 32비트 범위), `findContentIdByNo`. UUID 형식 주소는 404로 처리(공유된 링크가 없어 호환 처리 생략). 댓글·판본 등 다른 ID와 `/books/:bookId`는 UUID 유지.
- 검증(실행·성공): `npm test` 108건 / `npm run test:integration` 132건(번호 자동 부여·중복·수동 지정 거절 포함) / `npm run lint`, `typecheck`, `build` 통과 / 개발 DB에 migration 적용 / 운영 빌드를 개발 DB에 띄워 실제 호출: `/contents/1` 200, UUID·존재하지 않는 번호·`01` 404, API 번호 200·UUID 404.
- 미실행: `npm run test:e2e` — 사용자가 3000번 포트에 개발 서버를 띄워 둔 상태에서는 e2e 서버가 시작되지 않는다(Next 한 폴더 하나의 dev 서버 제한). e2e 스펙은 번호(1)를 쓰도록 수정만 했고 개발 서버를 끈 뒤 실행해야 한다.
- 주의: 이 저장소 설정에는 `NEXT_DIST_DIR` 분리가 없어(별도 정리됨) `npm run build`가 `.next`를 덮어쓴다. 같은 시각 실행 중이던 개발 서버는 재시작이 필요하다.


### 2026-12-04 — 홈 탐색과 저장함 디자인 문서 반영

- `docs/home-discovery-design`에서 `PRD.md` FR-11·FR-12와 `docs/ux.md`에 4개 탭, 이어서 보기, 검색 탐색, 개인 저장함, 마이페이지 설정, 한 줄 추천 노출 조건을 정리했다. 모바일 디자인 기준은 `references/so-far-home-discovery.html`이다. `TASKS.md` M2-1에 시안 확정을 기록하고 구현 체크박스는 미완료 상태로 유지했다.
- 결정과 이유: 책갈피(읽은 위치)와 저장함(다시 볼 항목)을 구분한다. 진도 댓글의 서버 가시성은 기존 기준을 적용하며, 한 줄 추천은 비로그인·진도 미설정 사용자 열람 범위와 신고 처리 정책이 확정될 때까지 홈에서 숨긴다. 인기 콘텐츠 집계 규칙과 활성화 순서는 미확정이다.
- 검증: `git diff --check`와 Python 정적 검사(PRD·UX·시안 용어, 시안 링크, M2-1 상태) 통과. 앱 코드 변경이 없어 단위·통합·E2E 테스트, lint, typecheck, build는 실행하지 않았다.

### 2026-12-05 — 디자인 문서 반영 점검과 M2-6 준비

- 상태: DONE. 브랜치 `feat/comment-feed`(main 최신 반영), 커밋 전.
- 점검: 홈·검색·저장함·마이페이지 디자인 문서(PR #8)는 앱 코드를 바꾸지 않아 M2-6(스포일러 보기 API)에 직접 영향이 없다. 한 줄 추천(FR-12)은 가시성 검사를 생략할 수 없다는 조건만 M2-7 전에 확인한다(추천 글 저장 방식은 `comments.percent` 필수 제약과 함께 결정).
- 변경: 도서 검색 응답의 `registration`, 같은 작품 후보(`WorkSummary`), 책 등록 응답에 `contentNo`를 추가해 `/contents/:no` 링크를 만들 수 있게 했다(`src/server/services/{books,catalog}.ts`, `src/server/books/handlers.ts`, 통합 테스트 3종). `docs/api-security.md`의 reveal 항목을 확정된 방식(서버 저장 없음, DELETE API 없음, 관리 숨김은 상태만 반환)으로 정리하고 dev-plan의 M2-6 행과 D-08을 갱신했다. 최근 열린 스레드 API, 저장함, 한 줄 추천, 홈 피드·인기 집계, 하단 탭과 스레드 화면 관계는 `docs/backlog.md`와 TASKS(M5)에 후속 작업으로 기록했다.
- 검증(실행·성공): `npm test` 108건 / `npm run test:integration` 132건 / `npm run lint`, `typecheck`. `npm run build`·e2e는 UI 변경이 없어 미실행.

### 2026-12-05 — M2-6 스포일러 보기 API

- 상태: DONE(API). 브랜치 `feat/comment-feed`, 커밋 전. 보기/가리기 토글 UI는 피드 화면(M2-5)과 함께 구현한다.
- 변경 파일: `src/server/services/comments.ts`(`revealComment`), `src/server/comments/handlers.ts`(`handleRevealComment`), `src/app/api/v1/comments/[commentId]/reveal/route.ts`, `src/server/http.ts`(`PROGRESS_REQUIRED`), `tests/integration/reveal.test.ts`.
- 구현: `POST /api/v1/comments/:id/reveal` — Origin 검사, 로그인, 사용자별 rate limit(분당 120). 서버는 열람 기록을 저장하지 않고 요청마다 상태를 재검증한다. 응답은 `{status:"REVEALED", comment}`(본문·언어·판본 객체 포함)이거나 `{status:"MODERATED", id}`(관리 숨김: 상태만, 본문·이미지·번역 없음). 삭제·존재하지 않는 댓글과 UUID가 아닌 값은 404, 저장 진도가 없으면 403 `PROGRESS_REQUIRED`. 대댓글은 부모 상태와 무관하게 자기 자신만 검사한다. 응답은 `private, no-store`.
- 검증(실행·성공): `npm run test:integration` 142건(신규 10: CSRF·비로그인 거절, 진도 앞선 댓글 열기와 판본 포함, 아무것도 저장하지 않아 목록은 계속 숨김·반복 요청 동일, 진도 없음 403, `UNDER_REVIEW`/`HIDDEN`은 완독자도 상태만·`FLAGGED`는 열림, 진도 없는 사용자도 관리 숨김은 상태만, 운영 상태 변경이 다음 요청에 즉시 반영, 삭제·잘못된 ID 404, 관리 숨김/진도 숨김 부모 아래 대댓글 개별 열기, rate limit) / `npm run lint`, `typecheck` 통과. `npm test` 108건 통과. build와 실제 서버 호출은 미실행(서비스·라우트 추가만, UI 없음).
- 남은 이슈: 가리기는 서버 API가 없고 클라이언트 구현(M2-5). 번역·이미지 경로의 숨김 테스트는 해당 기능(M3)과 M2-8에서. 완독 이후 진도 게이트만 풀리는 규칙은 목록(M2-4) 기준이며 reveal은 진도 게이트를 사용자가 직접 넘는 동작이다.

### 2026-12-05 — M2-5 피드 UI (PR 1: 피드·보기/가리기)
- 상태: DONE(PR 1). 브랜치 `feat/comment-feed-ui`, 커밋 전. 세로 책갈피 rail은 PR 2.
- 내용: `ThreadBody`가 진도 카드와 `CommentFeed`를 묶고, 책갈피를 저장하면 피드를 처음부터 다시 불러온다. 하단 sentinel(IntersectionObserver)로 cursor 다음 쪽 요청(중복 호출 차단, 실패 시 재시도, 끝 표시). 가려진 카드는 진도·사유만 표시하고 "스포일러 보기"로 reveal API를 호출해 본문을 메모리에만 둔다. "가리기"는 서버 호출 없이 본문을 지운다(진도상 원래 보이는 글에는 버튼 없음). 관리자 숨김은 보기 후 "관리자에 의해 숨겨진 댓글입니다"만 표시. 답글은 접어 두었다가 펼칠 때 불러오고, 가려진 답글은 각자 보기 버튼을 가진다. 저장 진도 경계(퍼센트 기준)에 구분선을 그린다.
- 검증: `npm test` 123 통과(컴포넌트·순수 로직 신규 포함), lint·typecheck 통과, `npm run build` 성공, `npm run test:e2e` 30 통과(360/390/430px, 피드 axe 검사·가로 넘침·진도 불변 포함). 실기기(M2-9)는 미실행.
- 남은 이슈: 구분선은 퍼센트 기준 근사치(같은 %의 앞/뒤쪽 글은 서버 가시성을 따름), 대량 누적 시 가상화는 성능 측정 후 판단, 좋아요·작성은 M2-7, rail은 PR 2.
