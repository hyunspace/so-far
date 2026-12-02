# AWS Infrastructure Setup & Operations

## 1. 목적

So Far의 AWS 인프라 구성, 배포, 운영, 보안 및 비용 관리 기준을 정의한다.

AWS CLI를 활용하여 인프라 구성 작업을 효율적으로 수행하되, 모든 설정은 재현 가능하고 검증 가능한 형태로 기록한다.

본 프로젝트는 빠른 MVP 출시뿐 아니라 AWS 기반 서비스 구축 및 운영 경험을 확보하는 것을 목적으로 한다.

## 2. 기본 환경

| 항목                      | 설정                   |
| ------------------------- | ---------------------- |
| Project                   | so-far                 |
| Cloud Provider            | AWS                    |
| Default Region            | ap-northeast-2 (Seoul) |
| Infrastructure Management | AWS CLI                |
| Local Development         | Docker                 |
| Database                  | PostgreSQL             |
| Deployment                | EC2 + Docker + Nginx   |
| Source Control            | GitHub                 |

서울 리전을 기본으로 사용한다. 다른 리전 사용이 필요하거나 글로벌 서비스 설정이 필요한 경우 그 이유를 기록한다.

초기 MVP에서는 Terraform, Kubernetes, ECS, Redis, 로드밸런서 등을 도입하지 않는다. 실제 필요성이 확인된 이후 검토한다.

## 3. 인프라 구성

### 3.1 목표 아키텍처

```
flowchart TD
    WEB[Mobile Web]
    APP[Future Mobile App]
    HTTPS[HTTPS / Nginx]
    API[EC2 / Next.js API]
    DB[(RDS PostgreSQL)]
    S3[(Private S3 Bucket)]
    AUTH[AWS Cognito]
    LOG[CloudWatch]

    WEB --> HTTPS
    APP -. Future .-> HTTPS
    HTTPS --> API
    WEB --> AUTH
    APP -. Future .-> AUTH
    API --> AUTH
    API --> DB
    API --> S3
    API --> LOG
```

### 3.2 AWS 서비스별 역할

| Service        | Responsibility             | 도입 시점       |
| -------------- | -------------------------- | --------------- |
| EC2            | Next.js 웹 및 백엔드 실행  | MVP 배포        |
| RDS            | PostgreSQL 데이터베이스    | MVP 배포        |
| S3             | 발췌 이미지 저장           | MVP 이미지 기능 |
| Cognito        | 사용자 인증 및 소셜 로그인 | MVP 인증 기능   |
| IAM            | 사용자 및 서비스 접근 권한 | 초기 AWS 설정   |
| VPC            | 서비스 네트워크 구성       | MVP 배포        |
| Security Group | 네트워크 접근 제어         | MVP 배포        |
| CloudWatch     | 로그 및 모니터링           | MVP 배포        |
| AWS Budgets    | 비용 모니터링 및 알림      | 리소스 생성 전  |
| Route 53       | 도메인 및 DNS 관리         | 필요 시         |
| Lambda         | 비동기 검증 및 배치 처리   | 추후 검토       |
| CloudFront     | CDN 및 콘텐츠 전송 최적화  | 추후 검토       |

## 4. AWS CLI 초기 설정

### 4.1 사용자 직접 설정

다음 항목은 사용자가 직접 수행하거나 승인한다.

- AWS 계정 생성 및 결제 정보 등록
- 루트 계정 MFA 설정
- IAM 사용자 또는 IAM Identity Center 기반 접근 권한 구성
- AWS CLI 인증
- 월간 인프라 예산 확정

루트 계정은 계정 관리에 필요한 작업에만 사용한다.

### 4.2 CLI 설치

macOS 및 Homebrew 환경 기준:

```
brew install awscli
aws --version
```

### 4.3 인증

임시 자격 증명 기반 인증을 우선한다.

IAM Identity Center가 구성된 환경에서는 다음 방식을 사용할 수 있다.

```
aws configure sso --profile so-far
aws sso login --profile so-far
```

AWS CLI 및 계정 구성이 지원하는 경우 브라우저 기반 aws login 방식도 검토한다.

인증 방식은 실제 AWS 계정 설정에 맞추어 선택한다.

장기 Access Key 발급은 기본 인증 방식으로 사용하지 않는다.

### 4.4 실행 환경 확인

AWS 관련 작업 전 다음 정보를 확인한다.

```
aws configure list-profiles
aws configure list --profile so-far
aws sts get-caller-identity --profile so-far
```

위 명령은 인증 프로파일이 so-far로 설정된 경우의 예시이다.

인증 상태, 계정, 대상 프로파일 및 리전이 예상과 일치하지 않으면 작업을 중단한다.

리전이 필요한 CLI 명령에는 프로파일과 리전을 명시한다.

```
aws ec2 describe-instances \
  --profile so-far \
  --region ap-northeast-2
```

인증 결과의 자격 증명 및 민감한 계정 정보를 저장소에 기록하지 않는다.

## 5. AWS 작업 수행 원칙

### 5.1 작업 흐름

1. 현재 AWS 계정 및 인증 상태 확인
2. 기존 리소스 조회
3. 필요한 리소스 및 변경사항 분석
4. 작업 계획 작성
5. 예상 비용 및 보안 영향 확인
6. 사용자 승인
7. AWS CLI 명령 실행
8. 실행 결과 및 리소스 상태 검증
9. 설정 및 변경 이력 기록

조회 작업은 부여된 권한 범위에서 수행할 수 있다.

리소스 생성, 수정, 삭제, 권한 변경 및 실제 배포는 사용자 승인 후 수행한다.

승인받은 범위를 벗어나는 변경이 필요할 경우 작업을 중단하고 추가 승인을 요청한다.

### 5.2 작업 계획 필수 항목

- 작업 목적
- 대상 AWS 계정 및 환경
- 생성 또는 변경할 리소스
- 리소스별 역할 및 연결 관계
- 실행할 AWS CLI 명령 또는 스크립트
- 예상 월간 비용
- 보안 영향
- 실패 시 복구 방법
- 작업 완료 검증 방법

### 5.3 리소스 중복 생성 방지

- 기존 리소스를 조회한 후 생성한다.
- 명령 실행이 실패하거나 응답이 불명확할 경우 상태를 먼저 확인한다.
- 동일한 명령을 무조건 재실행하지 않는다.
- 가능한 경우 재실행해도 중복 리소스가 생성되지 않도록 스크립트를 작성한다.

## 6. 리소스 네이밍 및 태그

### 6.1 Naming Convention

기본 규칙:

```
so-far-{environment}-{resource}
```

예시:

- so-far-prod-vpc
- so-far-prod-ec2
- so-far-prod-rds
- so-far-prod-app-sg
- so-far-prod-db-sg
- so-far-prod-user-pool

S3 버킷명은 전역적으로 고유해야 하므로 필요한 경우 별도의 식별자를 추가한다.

### 6.2 Tag Convention

태그를 지원하는 리소스에는 다음 태그를 적용한다.

| Key         | Value      |
| ----------- | ---------- |
| Project     | so-far     |
| Environment | dev / prod |
| ManagedBy   | aws-cli    |

로컬 개발 환경을 별도로 운영하므로 MVP에서 유료 AWS dev 환경을 반드시 생성할 필요는 없다.

## 7. 서비스별 구성 기준

### 7.1 VPC 및 Security Group

- EC2와 RDS는 동일한 서비스 VPC 내에 구성한다.
- RDS는 private subnet에 배치한다.
- RDS subnet group은 AWS 요구사항에 맞는 가용 영역으로 구성한다.
- EC2의 Security Group에는 서비스에 필요한 포트만 허용한다.
- PostgreSQL 5432 포트는 애플리케이션 서버의 Security Group에서만 접근할 수 있도록 설정한다.
- RDS의 인터넷 직접 접근을 허용하지 않는다.
- SSH 포트를 전체 인터넷에 공개하지 않는다.
- 운영 서버 접근은 AWS Systems Manager Session Manager 등을 우선 검토한다.
- NAT Gateway 등 고정 비용이 발생할 수 있는 네트워크 리소스는 필요성과 비용을 확인한 후 생성한다.

### 7.2 EC2

- Next.js 애플리케이션을 Docker 컨테이너로 실행한다.
- Nginx를 Reverse Proxy로 사용한다.
- 외부 서비스 접근은 HTTPS를 기본으로 한다.
- 초기 인스턴스 유형은 예상 트래픽과 메모리 요구량을 고려하여 결정한다.
- AWS 서비스 접근에는 EC2 IAM Role을 사용한다.
- 컨테이너에 장기 AWS Access Key를 저장하지 않는다.
- 서버 OS 및 패키지 보안 업데이트 정책을 관리한다.
- 배포 실패 시 이전 정상 버전으로 복구할 수 있도록 한다.

### 7.3 RDS PostgreSQL

- PostgreSQL을 사용한다.
- Public Access를 비활성화한다.
- 저장 데이터 암호화 및 TLS 연결을 적용한다.
- 자동 백업을 활성화한다.
- 운영 DB의 삭제 방지 설정을 적용한다.
- 애플리케이션 계정과 관리자 계정의 권한을 분리한다.
- DB 변경은 Drizzle migration을 통해 관리한다.
- 운영 migration 실행 전 백업 및 복구 계획을 확인한다.
- 초기에는 Single-AZ 구성을 검토하되 가용성 한계와 비용을 사용자에게 설명한다.

### 7.4 S3

발췌 이미지 저장을 담당한다.

- Private Bucket으로 구성한다.
- Block Public Access를 활성화한다.
- 저장 데이터 암호화를 적용한다.
- DB에는 전체 URL이 아닌 Storage Key를 저장한다.
- 이미지 업로드 및 조회 권한은 서버에서 검증한다.
- 스포일러 및 관리자 숨김 여부를 확인한 이후에만 이미지 접근을 허용한다.
- Presigned URL은 짧은 만료 시간을 사용한다.
- 공개 URL 및 무제한 공유 링크를 생성하지 않는다.
- 업로드된 이미지의 실제 파일 형식, 크기 및 이미지 정책을 서버에서 검증한다.
- 검증되지 않은 이미지는 공개하지 않는다.
- 미완료 업로드 및 고아 파일 정리 정책을 정의한다.
- 사용자 요청 및 콘텐츠 삭제 정책에 따라 관련 파일을 정리한다.

Storage Key 예시:

```
excerpts/{contentId}/{commentId}/{imageId}.webp
```

Presigned URL은 만료 전까지 공유될 수 있으므로 즉시 접근 철회가 필요한 경우 서버 프록시 등 별도 방식을 검토한다.

### 7.5 Cognito

- Cognito User Pool을 사용한다.
- Google OAuth 로그인을 우선 지원한다.
- 이메일 인증 방식은 요구사항 및 비용 확인 후 결정한다.
- 서비스 내부 사용자 ID와 Cognito 식별자를 분리한다.
- 인증 토큰은 서버에서 서명, 발급자, 만료 시간, 대상 클라이언트 등을 검증한다.
- 사용자 이메일 주소만으로 다른 계정을 자동 병합하지 않는다.
- OAuth Callback URL 및 Logout URL을 환경별로 관리한다.
- 모바일 앱 출시 시 기존 사용자 계정과 데이터를 유지할 수 있도록 구성한다.
- 모바일 앱 및 브라우저에 OAuth Client Secret을 노출하지 않는다.

### 7.6 CloudWatch

- 서비스 오류 및 운영에 필요한 로그를 관리한다.
- 로그 보관 기간을 설정한다.
- 무제한 로그 보관을 기본값으로 사용하지 않는다.
- 인증 토큰, 비밀번호, OCR 원문, 발췌 이미지 및 불필요한 개인 정보를 로그에 기록하지 않는다.
- 서비스 오류, CPU, 메모리, DB 상태 등 필요한 지표를 확인한다.
- 추가 모니터링 에이전트 및 로그 수집에 따른 비용을 검토한다.

## 8. 환경 변수 및 비밀 정보 관리

- 로컬 환경 변수는 Git에 포함되지 않는 파일에서 관리한다.
- `.env.example`에는 실제 값이 아닌 환경 변수명과 설명만 작성한다.
- 운영 비밀 정보는 서버 환경 또는 적절한 AWS 비밀 관리 서비스에서 관리한다.
- AWS SDK 인증은 IAM Role 등 임시 자격 증명을 우선 사용한다.
- AWS 자격 증명을 소스코드에 하드코딩하지 않는다.
- 서버 전용 비밀 정보를 NEXT_PUBLIC_ 환경 변수로 선언하지 않는다.
- CLI 명령, 작업 기록 및 오류 로그에 비밀 정보가 노출되지 않도록 한다.

환경 변수 후보:

```
DATABASE_URL=
AWS_REGION=
AWS_S3_BUCKET=
COGNITO_USER_POOL_ID=
COGNITO_CLIENT_ID=
COGNITO_CLIENT_SECRET=
```

위 목록은 초기 예시이며 실제 인증 방식과 구현에 따라 확정한다.

## 9. 비용 관리

### 9.1 기본 원칙

- AWS 리소스 생성 전에 AWS Budgets 및 비용 알림을 구성한다.
- 월간 예산은 사용자 승인 후 확정한다.
- 무료 사용 한도 및 크레딧 적용 여부를 실제 AWS 계정에서 확인한다.
- 예상 비용은 서울 리전의 최신 요금을 기준으로 산정한다.
- 초기 예상 비용과 무료 혜택 종료 후 비용을 구분하여 기록한다.
- AWS Budgets 알림은 과금을 즉시 중단시키는 기능이 아니다.
- 비용 알림을 구성했더라도 리소스별 실제 사용량을 확인한다.

### 9.2 비용 산정표

| Service       | Configuration | Monthly Cost | Status |
| ------------- | ------------- | ------------ | ------ |
| EC2           | TBD           | TBD          | 미생성 |
| EBS           | TBD           | TBD          | 미생성 |
| RDS           | TBD           | TBD          | 미생성 |
| S3            | TBD           | TBD          | 미생성 |
| Cognito       | TBD           | TBD          | 미생성 |
| Public IPv4   | TBD           | TBD          | 미생성 |
| CloudWatch    | TBD           | TBD          | 미생성 |
| DNS / Domain  | TBD           | TBD          | 미확정 |
| Data Transfer | TBD           | TBD          | 미확정 |
| Total         |               | TBD          |        |

위 상태는 최초 계획 기준이다. 실제 리소스 조회 후 갱신한다.

### 9.3 주의 리소스

다음 항목은 초기 도입 전 반드시 예상 비용을 확인한다.

- NAT Gateway
- Application Load Balancer
- RDS Multi-AZ
- 대형 EC2 인스턴스
- GPU 인스턴스
- Public IPv4
- CloudWatch 로그 및 데이터 수집
- RDS 백업 및 스냅샷
- EBS 볼륨 및 스냅샷
- 데이터 전송 및 S3 요청 비용

서비스를 중지하더라도 일부 스토리지, IP, 백업 및 네트워크 비용은 계속 발생할 수 있다.

## 10. 인프라 구축 순서

### Phase 0. 로컬 개발

- Next.js 개발 환경 구성
- Docker Compose 기반 PostgreSQL 실행
- DB migration 구성
- 로컬 테스트 환경 구성

### Phase 1. AWS 초기 설정

- AWS 계정 및 MFA 확인
- AWS CLI 설치 및 인증 확인
- AWS 프로파일 확인
- 서울 리전 설정 확인
- 기존 리소스 조회
- 월간 예산 확정
- AWS Budgets 및 비용 알림 구성

### Phase 2. MVP 인프라 구성

- VPC 및 Subnet 구성
- Security Group 구성
- IAM Role 및 접근 정책 구성
- EC2 생성
- RDS PostgreSQL 생성
- S3 Private Bucket 생성
- Cognito User Pool 구성
- Google OAuth 연동
- 운영 환경 변수 및 비밀 정보 설정

### Phase 3. 배포

- Docker 이미지 빌드
- EC2 배포
- Nginx 구성
- 도메인 및 HTTPS 설정
- DB 연결 확인
- Migration 실행
- 인증 동작 확인
- 이미지 업로드 및 권한 확인
- CloudWatch 로그 설정
- 전체 Smoke Test 실행
- 실제 비용 및 리소스 상태 확인

### Phase 4. 운영 개선

- GitHub Actions 기반 CI/CD 검토
- 백업 및 복구 테스트
- 모니터링 및 알림 개선
- 리소스 비용 최적화
- 사용자 증가에 따른 확장성 검토
- Terraform 도입 필요성 검토

## 11. 인프라 설정 및 작업 기록

AWS CLI로 수행한 설정은 재현 가능한 형태로 기록한다.

반복 실행이 필요한 명령은 필요에 따라 scripts/aws/ 하위의 스크립트로 관리한다.

스크립트에는 실제 자격 증명이나 비밀번호를 포함하지 않는다.

### 11.1 리소스 현황

| Resource | Name | Environment | Region         | Status |
| -------- | ---- | ----------- | -------------- | ------ |
| VPC      | TBD  | prod        | ap-northeast-2 | 미확인 |
| EC2      | TBD  | prod        | ap-northeast-2 | 미확인 |
| RDS      | TBD  | prod        | ap-northeast-2 | 미확인 |
| S3       | TBD  | prod        | ap-northeast-2 | 미확인 |
| Cognito  | TBD  | prod        | ap-northeast-2 | 미확인 |

실제 구성 이후 갱신한다. 외부 공개에 부적절한 계정 정보 및 내부 네트워크 정보는 기록하지 않는다.

### 11.2 작업 로그 양식

#### YYYY-MM-DD — 작업 제목

- 작업 목적:
- 사용자 승인 범위:
- 대상 환경 및 리전:
- 사용한 AWS 서비스:
- 생성 및 변경한 리소스:
- 실행 명령 또는 스크립트:
- 해당 설정을 선택한 이유:
- 예상 비용 변화:
- 검증 방법 및 결과:
- 실패 시 복구 방법:
- 남은 이슈:

명령 기록 시 토큰, 비밀번호 및 민감한 식별자는 제거한다.

## 12. 리소스 삭제 및 복구

- 리소스 삭제 전 의존 관계를 확인한다.
- 운영 데이터가 존재하는 리소스는 백업 및 복구 가능 여부를 확인한다.
- RDS 및 S3 데이터는 사용자 승인 없이 삭제하지 않는다.
- 데이터 손실 가능성이 있는 명령은 별도의 명시적 승인을 받는다.
- 삭제 이후 남아 있는 EBS, Snapshot, Public IP, Backup 등의 과금 리소스를 확인한다.
- 인프라 변경 기록과 실제 리소스 상태를 일치시킨다.

## 13. 향후 확장

MVP 운영 결과에 따라 다음 기술의 필요성을 검토한다.

- Terraform: 인프라 코드화 및 재현성 확보
- ECS: 컨테이너 운영 및 확장
- CloudFront: 콘텐츠 전송 최적화
- Lambda: 비동기 작업 및 배치
- SQS: 작업 큐
- Multi-AZ RDS: 고가용성 확보
- 모바일 앱: 기존 인증 및 Backend API 재사용

명확한 도입 목적이나 측정 가능한 문제가 없는 경우 새로운 인프라를 추가하지 않는다.

## 14. 공식 참고 문서

- AWS CLI: https://docs.aws.amazon.com/cli/
- AWS IAM: https://docs.aws.amazon.com/iam/
- AWS Pricing Calculator: https://calculator.aws/
- AWS Budgets: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html
- Amazon EC2: https://docs.aws.amazon.com/ec2/
- Amazon RDS: https://docs.aws.amazon.com/rds/
- Amazon S3: https://docs.aws.amazon.com/s3/
- Amazon Cognito: https://docs.aws.amazon.com/cognito/

## 15. 현재 상태

- AWS 인프라 설계: 초안 작성
- AWS 계정 및 인증 상태: 미확인
- AWS 리소스 생성: 미확인
- 인스턴스 사양: 미확정
- 월간 운영 예산: 미확정
- 실제 배포: 미실행

본 문서는 목표 구성 및 작업 기준을 정의한 문서이며, 실제 AWS 설정이 완료되었음을 의미하지 않는다.
