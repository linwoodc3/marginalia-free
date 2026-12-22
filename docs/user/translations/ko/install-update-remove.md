# Marginalia 설치, 업데이트, 제거

*이 페이지는 AI로 작성한 번역이며 아직 원어민 검토를 받지 않았어요. 영어 페이지가 기준이에요. 스크린샷은 영어 화면을 보여 줘요.*

**요약:** Obsidian의 **커뮤니티 플러그인**이나 릴리스 ZIP으로 설치하세요. ZIP으로 설치했다면 새 릴리스를 기존 폴더 **위에** 풀어서 업데이트하세요. 설정이 그 폴더에 있으니 폴더를 먼저 지우지 마세요. Marginalia를 제거해도 보관소의 노트와 Marginalia가 만든 파일은 남아요.

## 필요한 것

- Mac, Windows, Linux의 **Obsidian 데스크톱**. Marginalia는 Obsidian 모바일에서 실행되지 않아요.
- **AI 서비스:** Claude 또는 ChatGPT 구독, API 키, 조직의 서비스, 무료 Google Gemini 키, 내 컴퓨터의 모델. [AI 고르고 연결하기](ai-setup.md)를 보세요.
- **기본 사용에는 그 밖에 필요한 것이 없어요.** Node, Python, npm, LibreOffice, Microsoft Office는 필요 없어요.

처음 설치한다면 [설치와 첫 채팅](getting-started.md)을 따르세요.

## 업데이트

| 설치 방법 | 업데이트 방법 |
| --- | --- |
| Obsidian **커뮤니티 플러그인** | **설정 → 커뮤니티 플러그인 → 업데이트 확인**을 누른 다음 Marginalia 옆의 **업데이트** |
| 릴리스 ZIP | Obsidian을 닫으세요. 새 릴리스의 압축을 풀고 `marginalia` 폴더를 `<vault>/.obsidian/plugins/marginalia` **위에** 복사하세요. 파일을 바꿀지 물으면 바꾸세요. Obsidian을 여세요. |

업데이트 후 처음 시작할 때는 Marginalia가 파일을 풀어 놓느라 몇 초 더 걸릴 수 있어요. 설정, 키, 대화, 스킬은 그대로 남아요.

<details>
<summary>왜 기존 폴더를 먼저 지우면 안 되나요?</summary>

`<vault>/.obsidian/plugins/marginalia/data.json`에 설정, 연결, 라이선스 키가 들어 있어요. 릴리스 ZIP에는 이 파일이 없어서, 폴더 위에 복사하면 파일이 유지돼요. 폴더를 지우면 이 파일도 지워져요. 이미 지웠다면 라이선스 키를 다시 붙여 넣고 AI 서비스와 계정을 다시 연결하세요.
</details>

<details>
<summary>설치된 버전 확인하기</summary>

**설정 → 커뮤니티 플러그인**을 여세요. Marginalia 아래에 버전이 표시돼요. 도움을 요청할 때 함께 알려 주세요.
</details>

## 여러 컴퓨터에서 Marginalia 쓰기

컴퓨터마다 Marginalia를 설치하세요. 보관소를 여러 컴퓨터에서 동기화하면 설정도 함께 동기화되지만, 키와 로그인은 동기화되지 않아요. 컴퓨터마다 다시 로그인하라고 물어요. 보관소 사본을 잃어버려도 키를 보호하기 위해서예요.

## Marginalia 제거하기

1. **설정 → 커뮤니티 플러그인**을 열고 Marginalia를 끈 다음 **제거**를 고르세요(또는 `<vault>/.obsidian/plugins/marginalia`를 삭제하세요).
2. 노트는 남아요. Marginalia가 만든 파일도 보관소에 남는데, 대부분 `Marginalia` 폴더에 있어요. 더 이상 필요 없을 때만 그 폴더를 지우세요.

<details>
<summary>Marginalia가 보관소 밖에 추가했을 수 있는 것</summary>

- **이 컴퓨터의 예약 작업:** Marginalia를 제거하기 전에 **예약 작업**에서 각 작업을 일시 정지하거나 삭제하세요. 그래야 컴퓨터의 스케줄러가 Obsidian을 더 이상 열지 않아요.
- **Claude Code, Codex, OpenCode:** Marginalia가 설치했다면 그대로 남아요. 해당 프로그램의 안내에 따라 제거하세요.
- **저장된 키:** 컴퓨터의 자격 증명 저장소(Mac의 Keychain, Windows 데이터 보호, Linux 키링)에 저장돼요. Marginalia 없이는 쓸 수 없어요. 원하면 그곳에서 항목을 지우세요.
- **로그인한 계정:** 접근 권한을 완전히 취소하려면 Google 또는 Microsoft 계정의 연결된 앱 페이지에서 Marginalia를 제거하세요.

</details>
