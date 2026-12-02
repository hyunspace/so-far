# Architecture — AWS 기반 MVP

## 기술 스택 (합의된 방향)

| Layer | 선택 |
|---|---|
| Web | Next.js (App Router), TypeScript, Tailwind CSS |
| API | Next.js Route Handlers (`/api/v1`), service / repository |
| DB | PostgreSQL, Drizzle ORM + SQL migration |
| Auth | AWS Cognito User Pool, Google 연동 (이메일 OTP 후보) |
| Storage | Amazon S3 private bucket, AWS SDK |
| Runtime | AWS EC2 + Docker, Nginx reverse proxy |
| DB hosting | Amazon RDS PostgreSQL |
| i18n | next-intl |
| Media | Canvas API + OCR (후보 비교 후 결정) |
| Delivery | GitHub, 이후 GitHub Actions |
| Observability | CloudWatch/서버 로그, AWS Budgets |

새 AWS 서비스를 선행 학습 과제로 추가하지 않는다. Next.js 버전, 패키지 버전, 서울 리전 세부 SKU는 환경/가격 검토 후 확정. 앱 전환은 React Native + Expo 후보이며 AWS로 재이전할 필요 없이 API를 공유한다.

## 논리 구조

```mermaid
flowchart TD
  W[Mobile Web] -->|HTTPS / API v1| A[Next.js on EC2]
  M[Future mobile app] -.-> A
  W -->|OAuth/OIDC| C[Cognito + Google]
  A -->|Verify tokens| C
  A --> S[Service layer]
  S --> R[Drizzle repository]
  R --> D[(Private RDS PostgreSQL)]
  S --> B[Private S3]
  S --> O[Local OCR worker/module]
  S --> X[Book API adapter]
  S -. optional .-> T[Translation adapter]
```

### 애플리케이션 모듈 제안

```
src/
  app/                     # 페이지, route handlers
  features/                # auth, contents, books, reading, threads, comments, media
  server/
    auth/                  # Cognito/JWT 검증, 내부 USER 매핑
    db/                    # Drizzle schema, queries
    services/              # 비즈니스 로직
    repositories/         # 필요할 때만 얇게 분리
    integrations/         # catalog, storage, translation, OCR
  components/             # 공통 UI
  i18n/                   # ko/en 메시지
  lib/                    # 순수 함수, 검증 스키마
drizzle/                  # migration + journal
```

코드 구조는 실제 저장소에 맞게 조정 가능. 기능 로직을 Route Handler나 React 컴포넌트에 과도하게 몰아넣지 않는다. DB/인증/스토리지 공급자 변경은 주로 서버 모듈에 한정한다.

## 콘텐츠 확장 경계
- 공통 콘텐츠/댓글/진도 API는 contentId를 사용한다. BOOK 타입만 활성화하고 책 전용 카탈로그/판본은 별도 모듈로 분리한다.
- UI는 책갈피/책장 넘김을 독서 기능으로 유지한다. 미래 영상 타이머를 위해 현재 범용 플레이어/회차 엔진을 미리 구현하지 않는다.
- 진도 및 가시성 규칙은 서비스 계층에 두고, 후속 영상 도입 시 버전·재생 초 비교를 추가한다. 현재 DB는 BOOK 판본 FK로 정합성을 보장하며 후속 migration이 필요하다.

## 로컬 환경 우선
- Docker Compose로 PostgreSQL 실행, 개발 전용 DB 및 seed 사용. 운영 데이터를 seed에 넣지 않는다.
- Cognito 연결 전에는 명시적인 dev/test mock identity를 사용 가능. production에서 mock은 fail closed.
- 로컬 파일 storage adapter 또는 S3 테스트 리소스 사용. 운영 private object와 분리.
- 도서 API/번역/OCR 미확정 공급자는 fixtures/adapter로 테스트하되 모의 검증이 실제 보안 게이트를 우회하지 않게 한다.
- `.env.example`: DATABASE_URL, AWS_REGION, COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID, S3_BUCKET, BOOK_API_KEY 등. 값은 제공하지 않는다. 실제 필요한 변수는 구현 시 확정.

## AWS 배포(초기 최소 구성)
- 서울 리전 후보. EC2 public subnet + HTTPS ingress 443, 필요 시 80→443 redirect. 관리 접근은 SSM 등 검증된 경로 사용(미구성 시 제한된 SSH, 전 세계 개방 금지).
- RDS private subnet group(서로 다른 AZ의 서브넷 포함), public access off, DB 포트는 EC2 SG에서만 허용. 초기 Single-AZ 후보; 백업/복구 고려.
- S3 Block Public Access, 암호화, 최소 권한 EC2 instance role. 키 파일 배포 금지. 사용자에게 직접 bucket list/read 권한 없음.
- Cognito 공개 클라이언트에서 Authorization Code + PKCE 사용, 콜백/로그아웃 URL allowlist. 웹 세션 방식은 API 문서 참조.
- Nginx/TLS 인증서, 보안 헤더, 헬스 체크, 컨테이너 restart 정책, 로그 보존 제한.
- 초기 EC2 단일 인스턴스는 단일 장애점. 운영 규모가 커질 때 ECS/ALB/CloudFront 등 재평가. 기본 구조에 NAT Gateway는 요구하지 않는다(실제 네트워크 구성 확인).
- AWS Budgets 알림, 리소스 태그, 미사용 리소스 점검. 알림은 과금 중지 보장이 아니다. 기존 논의의 월 3~8만원은 참고 추정이며 실제 리전/트래픽/IPv4/백업/로그/스토리지/세금 반영 전이다. 생성 전 Pricing Calculator 검토 및 사용자 승인.
- RDS 백업 + 복구 테스트, 이미지 lifecycle 및 orphan 정리, 로그에 비밀/본문 금지. 배포 자동화는 첫 배포가 검증된 후 도입. Terraform은 후속 학습 과제.
