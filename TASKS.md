# TASKS — 개발 순서 및 워크로그

상태: 모든 구현 작업 미착수. 문서는 구현 완료 증거가 아니다. 단계별로 코드 작성/테스트를 완료하고 다음 단계로 진행. 유료 AWS 리소스 생성과 운영 배포는 사용자 승인 필요.

## M0. 부트스트랩
- [ ] 기존 저장소/환경 확인, PRD/AGENTS/docs 읽기, 구현 계획 및 미확정 사항 정리.
- [ ] Next.js + TypeScript + Tailwind + next-intl 초기화, ko/en UI 기본 구조, lint/typecheck/test/build.
- [ ] Docker Compose PostgreSQL, Drizzle migration, `.env.example`, gitignore, dev seed, 개발 전용 인증/스토리지 adapter.

## M1. 핵심 데이터/인증/책
- [ ] MVP 스키마 migration(CONTENT + BOOK 1:1, USER_CONTENT, COMMENT.content_id), FK/UQ/CHECK, BOOK 타입만 허용, DB integration tests.
- [ ] 내부 USER/identity mapping 및 Cognito 인증 adapter. 개발 모의 인증 production 차단.
- [ ] 도서 검색 API adapter 및 fixture. 실제 공급자 계약/비용/저장 조건 확인 전 외부 호출은 테스트용만.
- [ ] 책/판본 등록 및 동일 작품 후보 선택, 중복/동시 생성 방지. 전자책 단독/ISBN 없음/페이지 없음 테스트. 공급자 검색 범위 확인, 직접 등록 정책은 검토 후 결정.
- [ ] 프로필/읽는 책/진도 조회·저장 API(공통 contentId).

## M2. 스레드와 시그니처 UX
- [ ] 기존 HTML의 디자인을 React 컴포넌트로 구현, 모바일 반응형.
- [ ] 숫자/slider/책장 넘김 상태 동기화 및 저장, 페이지와 % 모드.
- [ ] 댓글 목록 진도순 cursor, 무한 스크롤, seek 탐색, 세로 책갈피와 기준선.
- [ ] 스포일러 게이트(부모/신고/삭제 포함), reveal API 및 UI, 캐시 보안 테스트.
- [ ] 댓글/대댓글, 수정/삭제, 좋아요. 원문/진도 스냅샷 처리.

## M3. 발췌 이미지 및 안전
- [ ] 1장/4MB UX, 크롭/압축/EXIF 제거/미리보기/확대.
- [ ] OCR 한국어/영어 비교 테스트 및 초기 분량 정책 확정(사용자 승인).
- [ ] 서버 업로드 검증, OCR 처리, private storage adapter, staging 및 정리.
- [ ] 이미지 접근 게이트/단기 URL, 스포일러/부모 숨김 테스트.
- [ ] 신고 UI 및 API, 운영자 검토/숨김/복구, 저작권 신고 경로.
- [ ] 번역 공급자 및 데이터 조건 검토, 확정 후 요청 기반 번역 및 cache. 미확정이면 flag off 유지.

## M4. 실제 AWS 배포
- [ ] AWS 계정/IAM/MFA/예산 알림, 서울 리전 비용 견적 및 구성 승인.
- [ ] Cognito/Google OAuth 실제 연동과 콜백 검증.
- [ ] VPC/SG/RDS private, PostgreSQL migration 및 backup/restore test.
- [ ] S3 private, EC2 role, 보안/암호화/lifecycle.
- [ ] EC2 + Docker + Nginx + HTTPS, healthcheck 및 기본 운영 로그.
- [ ] 운영 배포 전 테스트/약관/개인정보/저작권/계정 삭제 정책 확인, 모의 기능 없는지 점검.
- [ ] 실제 모바일 테스트(iOS/Android) 및 사용자 테스트 시작. GitHub Actions/CloudWatch 운영 보완.

## M5. 사용자 검증 후 후보(미확정)
- [ ] 사용자 직접 등록 정책 검토(검색 미지원 전자책/독립출판물).
- [ ] 영상 유형/버전 및 감상 진도 모델 확장, 영화 타이머/수동 보정, 기존 커뮤니티 재사용 검증. 독서 MVP 이후 별도 결정.
- [ ] 드라마/애니메이션 회차, 팟캐스트, 웹툰 확장 검토.
- [ ] 최신순/인기순, 사용자 참여 판본 anchor 매핑 및 검증.
- [ ] 신고 대상 AI 보조 검토, 제재 이력.
- [ ] React Native + Expo 앱(공통 API 재사용), 앱 스토어 정책/Apple 로그인 검토.
- [ ] 트래픽에 따른 AWS 확장 및 Terraform 도입 여부 판단.

## 워크로그 템플릿

```
날짜:
작업 ID/제목:
상태: TODO / IN_PROGRESS / BLOCKED / DONE
구현 및 변경 파일:
검증 명령/결과(미실행 포함):
결정/이유:
남은 문제/후속 작업:
```

## 첫 에이전트 요청 제안

PRD.md, AGENTS.md, TASKS.md, docs/ 문서를 읽고 현재 저장소를 확인해. 아직 코딩부터 시작하지 말고 M0~M2를 작은 작업 단위로 나눠 TASKS.md를 보완해 줘. 서로 충돌하거나 미확정된 정책은 따로 정리해. 계획을 검토받은 다음 M0부터 작업하자. AWS 유료 리소스 생성은 하지 마.
