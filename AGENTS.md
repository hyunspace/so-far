# AGENTS.md — So Far 개발 에이전트 규칙

## 먼저 읽기
1. `PRD.md`: 제품 범위 및 기능 요구사항.
2. `docs/architecture.md`, `docs/data-model.md`: 기술 및 데이터 설계.
3. `docs/api-security.md`, `docs/ux.md`, `docs/moderation-media.md`: 작업 관련 세부 규칙.
4. `docs/git-convention.md`: git 컨벤션
   * Write commit messages and branch names in English.
   * Keep commits focused on a single logical change.
   * Do not commit, push, merge, or rewrite Git history without explicit user approval.
5. `TASKS.md`: 진행할 작업 및 출시 순서. `references/so-far-v2.html`은 시각 참고용.

PRD가 제품 요구사항의 기준이다. 세부 문서에 충돌이 있으면 임의로 해결하지 말고 차이를 기록한다. 프로토타입은 동작/스타일 참고일 뿐이며 최종 요구사항과 충돌하는 부분을 복제하지 않는다. 특히 기존 HTML은 4장/10MB이지만 최종 정책은 1장/4MB다.

## 작업 방식
- 첫 작업에서 저장소 및 현재 환경을 확인하고 계획을 작성한다. 기존 코드가 있으면 재사용 가능성을 검토한다. 요구 범위를 벗어나는 구조 변경은 승인 없이 하지 않는다.
- TASKS.md의 작은 단위로 구현하고 테스트한다. 각 작업 종료 시 완료/검증 결과/변경 파일/남은 이슈를 기록한다. 미실행 테스트를 성공으로 기록하지 않는다.
- 전체 재작성, 새 유료 서비스, AWS 리소스 생성/삭제, 실제 데이터 변경, 운영 배포, 인증/공개 범위 변경은 사용자 승인 후 진행한다. 실제 AWS 키나 개인 정보를 저장소에 넣지 않는다.
- 코드는 명료하게. 과도한 추상화나 초기 ECS/Kubernetes/Terraform/Redis 도입은 피한다. 외부 공급자 연동만 얇은 모듈로 분리한다.
- Next.js + TypeScript + Tailwind, Drizzle ORM + PostgreSQL, next-intl, AWS EC2/RDS/S3/Cognito. 버전은 초기 환경에서 호환성을 확인하여 lockfile로 고정한다. npm을 초기 패키지 매니저 후보로 사용하되 기존 설정 우선.
- TypeScript strict, 서버 입력 검증, 일관된 에러 코드, UTC 저장, 모바일 우선 UI, 접근성. 클라이언트에서 AWS 비밀키/DB 접근 금지.
- DB 변경은 migration 파일로 작성. 운영 DB에서 수동 DDL 금지. 실행 전 백업/복구 계획.

## 절대 깨지면 안 되는 제품 규칙
- CONTENT = 작품 = 스레드. BOOK은 1:1 도서 상세, ISBN은 판본 식별자(없어도 됨). 전자책만 존재하는 작품도 등록 가능. 한국어/영어판을 한 작품에 연결 가능.
- MVP는 BOOK 유형만 활성화. 공통 진도/댓글은 content_id 사용. VIDEO/타이머/회차 관련 테이블 및 UI를 미리 구현하지 않는다. 미래 콘텐츠 확장 설계는 docs/data-model.md 및 PRD FR-10 참조.
- 진도는 정수 %, 종이책 페이지 별도. 댓글 진도/판본 스냅샷을 사용자 진도 변경으로 덮어쓰지 않는다.
- 탐색 위치, 편집 중 진도, 서버에 저장한 책갈피를 분리. 스크롤/드래그 탐색으로 저장 진도가 변경되면 안 된다.
- 숨겨진 본문/이미지/번역/미리보기를 API에 포함하지 않는다. 서버에서 게이트를 평가하며 UI CSS 블러만으로 처리하지 않는다. 관리자 숨김은 스포일러 보기로 우회할 수 없다.
- 동일 판본에서 페이지 우선, 그 외 정수 % 비교. 부모 숨김이면 대댓글도 기본 숨김. 신고 숨김도 자식에게 적용.
- 이미지 1장, 원본 4MB. 크롭 및 압축, 서버 검증 후 공개. OCR 원문을 저장/로그하지 않는다. 외부 LLM에 발췌 원문/이미지를 보내지 않는다.
- ko/en UI, 사용자 콘텐츠 원문 기본. 번역 공급자 미확정이면 모의 구현/기능 플래그만.
- 사용자 ID와 인증 제공자 ID를 분리. 이메일로 계정 자동 병합 금지. 서버에서 token 검증.

## 완료 기준
- 관련 단위/통합 테스트, lint, typecheck 및 build 실행. UI 작업은 모바일 뷰포트와 접근성도 검증.
- 모든 스포일러 경로(목록, 상세, 대댓글, 번역, 이미지, 공유, 캐시)에 권한 테스트 추가.
- 새 환경 변수는 `.env.example`에 이름과 설명만 추가. 의존성/설정/마이그레이션 변경 기록.
- TASKS.md에 실제 검증 명령 및 결과 기록. 구현하지 않은 기능/모의 데이터/미확정 정책을 명시.
