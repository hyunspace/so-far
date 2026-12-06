# TASKS — 진행 체크리스트

문서는 구현 완료 증거가 아니다. 단계별로 코드 작성과 테스트를 완료하고 다음 단계로 진행한다. 유료 AWS 리소스 생성과 운영 배포는 사용자 승인 필요.

작업별 의존 관계, 완료 기준, 검증 방법, 문서 충돌·결정 사항, 워크로그(실행한 검증 명령과 결과)는 [docs/dev-plan.md](docs/dev-plan.md)에 기록한다. 괄호의 ID(M1-2 등)가 그 문서의 작업 번호다.

## M0. 부트스트랩
- [x] 기존 저장소/환경 확인, PRD/AGENTS/docs 읽기, 구현 계획 및 미확정 사항 정리.
- [x] Next.js + TypeScript + Tailwind + next-intl 초기화, ko/en UI 기본 구조, lint/typecheck/test/build.
- [x] Docker Compose PostgreSQL(OrbStack), Drizzle migration, `.env.example`, gitignore.
- [ ] 모바일 뷰포트 수동 확인(초기 화면).

## M1. 핵심 데이터/인증/책
- [x] MVP 스키마 migration(CONTENT + BOOK 1:1, USER_CONTENT, COMMENT.content_id), FK/UQ/CHECK, BOOK 타입만 허용, DB integration tests. (M1-1)
- [x] 진도 비교/스포일러 가시성 순수 함수와 경계 테스트. (M1-2)
- [x] 내부 USER/identity mapping, 세션, 토큰 검증 모듈, 개발 전용 모의 로그인과 dev seed. 개발 모의 인증 production 차단. (M1-3)
- [x] 프로필(`/me`) API와 공통 에러 형식. 계정 삭제(`DELETE /me`)는 정책 확정 후. (M1-4)
- [x] 도서 검색 API adapter 및 fixture. 실제 공급자 계약/비용/저장 조건 확인 전 외부 호출은 테스트용만. 실제 공급자 연동은 미완료. (M1-5)
- [x] 책/판본 등록(새 작품 또는 기존 작품에 판본 추가), 중복/동시 생성 방지, 작품·판본 조회. 전자책 단독/ISBN 없음/페이지 없음 테스트. (M1-6)
- [x] 같은 작품 후보 추천(저자 일치 + 제목 일치/포함)과 등록된 작품 검색으로 기존 작품에 판본 연결. (M1-6)
- [x] 읽는 책/진도 조회·저장 API(공통 contentId). (M1-7)

## M2. 스레드와 시그니처 UX
- [ ] 기존 HTML의 디자인을 React 컴포넌트로 구현, 모바일 반응형. 책 페이지 헤더와 진도 카드는 완료. 홈·검색·저장함·마이페이지 시안을 확정했고, 화면 구현과 온보딩은 남음. (M2-1)
- [x] 도서 헤더와 진도 카드의 모바일 배치를 v2 시안에 맞춰 정리하고, 판본 선택·저장·완독 동작을 검증. (M2-A 디자인 보정)
- [x] 숫자/slider/책장 넘김 상태 동기화 및 저장, 페이지와 % 모드, 완독 표시, 판본 전환. (M2-2, M2-3)
- [x] 댓글 목록 API: 진도순 cursor, seek, 서버 가시성(부모/관리자 숨김/삭제 포함), 대댓글 목록. (M2-4)
- [x] 무한 스크롤 피드 UI, 숨김 카드, "여기까지 읽었어요" 구분선, 답글 펼치기. (M2-5 PR 1)
- [ ] 세로 책갈피 rail(저장 책갈피·탐색 점, 드래그 seek, 접근 가능한 점프 입력). (M2-5 PR 2)
- [x] 스포일러 보기 API(상태 없는 검증, 관리자 숨김은 본문 없음). (M2-6)
- [x] 스포일러 보기/가리기 UI(클라이언트 메모리 전용). (M2-5 PR 1)
- [ ] 스포일러 경로 보안 테스트 총정리. (M2-8)
- [ ] 댓글/대댓글, 수정/삭제, 좋아요. 원문/진도 스냅샷 처리. (M2-7)
- [ ] 모바일 접근성/반응형 실기기 검증(iOS Safari, Android Chrome). 진도 카드는 에뮬레이션 Chrome 360/390/430px와 axe 검사까지 완료. (M2-9)

## M3. 발췌 이미지 및 안전
- [ ] 1장/4MB UX, 크롭/압축/EXIF 제거/미리보기/확대.
- [ ] OCR 한국어/영어 비교 테스트 및 초기 분량 정책 확정(사용자 승인).
- [ ] 서버 업로드 검증, OCR 처리, 개발 전용 스토리지 adapter와 private storage adapter, staging 및 정리.
- [ ] 이미지 접근 게이트/단기 URL, 스포일러/부모 숨김 테스트.
- [ ] 신고 UI 및 API, 운영자 검토/숨김/복구, 저작권 신고 경로.
- [ ] 번역 공급자 및 데이터 조건 검토, 확정 후 요청 기반 번역 및 cache. 미확정이면 flag off 유지.

## M4. 실제 AWS 배포 (사용자 승인 필수)
- [ ] AWS 계정/IAM/MFA/예산 알림, 서울 리전 비용 견적 및 구성 승인.
- [ ] Cognito/Google OAuth 실제 연동과 콜백 검증.
- [ ] VPC/SG/RDS private, PostgreSQL migration 및 backup/restore test.
- [ ] S3 private, EC2 role, 보안/암호화/lifecycle.
- [ ] EC2 + Docker + Nginx + HTTPS, healthcheck 및 기본 운영 로그.
- [ ] 운영 배포 전 테스트/약관/개인정보/저작권/계정 삭제 정책 확인, 모의 기능 없는지 점검.
- [ ] 실제 모바일 테스트(iOS/Android) 및 사용자 테스트 시작. GitHub Actions/CloudWatch 운영 보완.

## M5. 사용자 검증 후 후보(미확정)
- [ ] 사용자 직접 등록 정책 검토(검색 미지원 전자책/독립출판물).
- [ ] 영상 유형/버전 및 감상 진도 모델 확장, 영화 타이머/수동 보정. 독서 MVP 이후 별도 결정.
- [ ] 드라마/애니메이션 회차, 팟캐스트, 웹툰 확장 검토.
- [ ] 최신순/인기순, 사용자 참여 판본 anchor 매핑 및 검증.
- [ ] 신고 대상 AI 보조 검토, 제재 이력.
- [ ] React Native + Expo 앱(공통 API 재사용), 앱 스토어 정책/Apple 로그인 검토.
- [ ] 트래픽에 따른 AWS 확장 및 Terraform 도입 여부 판단.
- [ ] 언어가 다른 저자명·제목의 같은 작품 후보 개선, 작품 병합(운영). 상세는 [docs/backlog.md](docs/backlog.md).
- [ ] 홈·검색 화면 서버 작업(최근 열린 스레드 API, 저장함, 한 줄 추천, 홈 피드·인기 집계). 상세는 [docs/backlog.md](docs/backlog.md).
- 그 밖의 후속 아이디어(판본별 댓글 필터, 인물 위키/관계도 등)는 [docs/backlog.md](docs/backlog.md).
