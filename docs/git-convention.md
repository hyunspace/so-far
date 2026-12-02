# Git Convention

## 1. 기본 원칙

- Conventional Commits 기반의 커밋 컨벤션을 사용한다.
- 커밋 메시지와 브랜치명은 영어로 작성한다.
- 하나의 커밋에는 하나의 논리적인 변경사항만 포함한다.
- MVP 단계에서는 별도의 컨벤션 강제 도구를 사용하지 않는다.

## 2. Commit Message

### Format

```
<type>(<scope>): <description>
```

- scope는 선택 사항이다.
- description은 소문자 동사로 시작한다.
- 명령형으로 작성한다.
- 문장 끝에 마침표를 붙이지 않는다.

### Commit Types

| Type     | Description                |
| -------- | -------------------------- |
| feat     | 신규 기능 추가             |
| fix      | 버그 수정                  |
| docs     | 문서 추가 및 수정          |
| style    | 코드 포맷팅                |
| refactor | 동작 변경 없는 코드 개선   |
| test     | 테스트 추가 및 수정        |
| chore    | 프로젝트 설정 및 기타 작업 |
| build    | 빌드 및 의존성 변경        |
| ci       | CI/CD 설정 변경            |
| perf     | 성능 개선                  |
| revert   | 기존 변경사항 취소         |

UI 디자인 및 인터랙션 변경은 style이 아닌 feat 또는 fix로 분류한다.

### Scopes

| Scope      | Domain             |
| ---------- | ------------------ |
| auth       | 인증 및 사용자     |
| content    | 콘텐츠 공통        |
| book       | 도서 및 판본       |
| progress   | 독서 진도          |
| thread     | 스레드 및 피드     |
| comment    | 댓글 및 대댓글     |
| spoiler    | 스포일러 방지      |
| media      | 이미지 및 첨부파일 |
| ocr        | 발췌 이미지 검증   |
| moderation | 신고 및 운영       |
| i18n       | 다국어             |
| ui         | 공통 UI            |
| api        | 백엔드 API         |
| db         | 데이터베이스       |
| infra      | 인프라 및 AWS      |

필요에 따라 새로운 scope를 추가할 수 있다.

### Examples

- `docs: initialize project documentation`
- `docs: define git conventions`
- `chore: initialize Next.js project`
- `feat(db): initialize database schema`
- `feat(auth): implement Google authentication`
- `feat(progress): implement page flip animation`
- `feat(thread): add sticky vertical bookmark`
- `feat(media): support excerpt image upload`
- `fix(spoiler): prevent restricted content exposure`
- `perf(thread): optimize comment pagination`
- `ci(infra): configure EC2 deployment`

## 3. Branch Strategy

GitHub Flow를 기반으로 관리한다.

- main: 안정적인 코드 및 배포 기준 브랜치
- 작업 단위로 브랜치를 생성한다.
- 구현 및 검증 완료 후 main에 병합한다.
- MVP 단계에서는 develop 브랜치를 별도로 운영하지 않는다.

### Branch Naming

```
<type>/<short-description>
```

### Examples

- `feat/book-search`
- `feat/reading-progress`
- `fix/spoiler-visibility`
- `docs/update-prd`
- `chore/project-setup`

## 4. Commit Checklist

- 관련 테스트 통과 여부 확인
- Lint 및 Type Check 확인
- 불필요한 변경사항 포함 여부 확인
- 환경 변수 및 인증 정보 노출 여부 확인
- 필요한 문서 및 TASKS.md 업데이트 여부 확인

## 5. AI Agent Rules

- 본 문서의 Git 컨벤션을 준수한다.
- 작업 단위에 맞는 커밋 메시지를 제안한다.
- 사용자 승인 없이 commit, push, merge를 수행하지 않는다.
- 기존 커밋 이력을 임의로 변경하지 않는다.
- 사용자가 작성한 변경사항을 임의로 삭제하거나 되돌리지 않는다.
- API Key, AWS Credentials, 비밀번호 및 실제 환경 변수 파일을 커밋하지 않는다.

## 6. Future Considerations

프로젝트 규모 및 참여 인원이 증가하는 경우 다음 항목의 도입을 검토한다.

- Commitlint
- Husky
- Pull Request Template
- Branch Protection
- Automated Release
- Semantic Versioning

현재 MVP 범위에는 포함하지 않는다.