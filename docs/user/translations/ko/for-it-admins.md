# IT 담당자와 관리자용

*이 페이지는 AI로 작성한 번역이며 아직 원어민 검토를 받지 않았어요. 영어 페이지가 기준이에요. 스크린샷은 영어 화면을 보여 줘요.*

**요약:** Marginalia는 각 사용자의 컴퓨터에서 실행되는 Obsidian 데스크톱 플러그인이에요. Marginalia 서버는 없어요. 라이선스는 오프라인으로 확인해요. Pro 또는 팀 라이선스가 있으면 `policy.json` 파일 하나로 컴퓨터의 모든 사용자에게 접근 수준, AI 서비스, 커넥터, 마켓플레이스, Word 템플릿, 작성 지침을 정할 수 있어요.

## 승인할 항목

| 항목 | 세부 내용 |
| --- | --- |
| 실행 환경 | macOS, Windows, Linux의 Obsidian 데스크톱 |
| 네트워크 트래픽 | 사용자나 정책이 설정한 AI 서비스, 계정, 검색 서비스로만 가요 |
| 제작사 서버 | 실행 중에는 없어요. 라이선스 확인은 오프라인이에요. |
| 자격 증명 | 운영 체제의 자격 증명 저장소(Keychain, Windows 데이터 보호, Linux Secret Service) |
| Microsoft 로그인 | 위임된 Graph 권한. 메일과 캘린더 쓰기 권한은 임시 저장 메일을 저장하고 본인 캘린더에 일정 확보를 추가할 때만 써요. Teams 채널 메시지와 회의 녹취록은 관리자 동의가 필요해요. |
| Google 로그인 | Gmail과 Drive 읽기 전용, 본인 캘린더에 일정 확보를 넣기 위한 캘린더 일정 |

## 정책으로 설정 잠그기

일반 계정이 바꿀 수 없는 폴더에 `policy.json`을 두세요:

| 시스템 | 경로 |
| --- | --- |
| macOS | `/Library/Application Support/Marginalia/policy.json` |
| Windows | `C:\ProgramData\Marginalia\policy.json` |
| Linux | `/etc/marginalia/policy.json` |

```json
{
  "organization": "Contoso",
  "contact": "it-help@contoso.com",
  "maxAccessLevel": "askFirst",
  "allowedEngines": ["builtin", "opencode"],
  "allowedProviderHosts": ["llm.contoso.internal"],
  "connectors": "listed",
  "allowedConnectors": ["gmail"],
  "blockedFolders": ["C:\\HR"],
  "allowMarketplaces": false,
  "allowImageGeneration": false,
  "requiredWordTemplate": "C:\\ProgramData\\Marginalia\\templates\\memo.dotx",
  "requiredStyleGuide": "C:\\ProgramData\\Marginalia\\writing-guide.md"
}
```

사용자는 설정에서 **Contoso이(가) 관리함**을 보고, 이 설정을 느슨하게 바꿀 수 없어요. 모든 설정은 선택 사항이에요.

<details>
<summary>모든 정책 설정</summary>

| 설정 | 효과 |
| --- | --- |
| `organization`, `contact` | 설정에 표시되며 변경을 요청할 담당자를 알려 줘요 |
| `maxAccessLevel` | 허용하는 가장 넓은 접근 범위: `readOnly`, `askFirst`, `vault`, `fullComputer` |
| `allowedEngines` | `builtin`, `opencode`, `claude`(Claude Code), `codex` |
| `allowedProviderHosts` | 허용하는 AI 서비스 주소. 도메인을 넣으면 하위 도메인도 허용돼요. `localhost`는 로컬 모델을 허용해요 |
| `connectors`, `allowedConnectors` | `none`, `any`, `listed` |
| `blockedFolders` | Marginalia에서 항상 숨기는 전체 경로 |
| `allowMarketplaces` | `false`면 마켓플레이스 플러그인 추가, 설치, 업데이트를 막아요 |
| `allowImageGeneration` | `false`면 이미지 생성을 꺼요 |
| `requiredWordTemplate` | 새로 생성하는 Word 문서에 쓸 `.dotx` 또는 `.docx` 파일의 전체 경로. 이 파일이 없거나 내용을 넣을 수 없으면 Marginalia는 다른 템플릿으로 대신하지 않아요. 이 규칙이 설정되어 있는 동안에는 빈 Word 문서 만들기, 다른 Word 템플릿, 앱 안의 서식 있는 Word 편집기를 쓸 수 없어요. 사용자는 내용을 바탕으로 문서를 만들어 달라고 Marginalia에 요청할 수 있어요. |
| `requiredStyleGuide` | 최대 64 KiB의 UTF-8 텍스트 또는 Markdown 파일의 전체 경로. Marginalia는 이 파일을 에이전트의 작성 지침에 포함해요. 파일을 읽을 수 없으면 에이전트에게 작성을 멈추고 IT에 수정을 요청하라고 알려요. 생성된 텍스트가 지침을 따르는지 검토하세요. 이것은 지침이지 기계적인 스타일 검사기가 아니에요. |

Marginalia는 시작할 때와 사용자가 설정에서 **다시 확인**을 고를 때 이 파일을 읽어요. 작성 규칙을 바꾼 뒤에는 새 대화를 시작해야 에이전트가 새 지침을 받아요. 다른 경로를 쓰려면 `MARGINALIA_POLICY_FILE`을 설정하세요. 파일을 읽을 수 없으면 고칠 때까지 가장 엄격한 설정이 적용돼요. 막힌 설정은 삭제되지 않고 보류돼요.

템플릿과 지침 파일은 각 계정이 읽을 수 있는, IT가 관리하는 위치에 두세요. 이 작성 규칙은 Marginalia가 생성하는 문서와 에이전트 지침에만 적용돼요. 다른 응용 프로그램이나 관련 없는 도구로 만든 파일은 통제하지 않아요.
필수 파일 경로가 잘못되면 IT가 정책 항목을 고칠 때까지 해당 작성 흐름이 막혀요.
</details>

<details>
<summary>라이선스 없이 쓰는 정책</summary>

정책을 적용하려면 그 컴퓨터에 Pro 또는 팀 라이선스가 있어야 해요. 없으면 설정에 정책이 **적용 안 됨**으로 표시돼요.
</details>

## 여러 컴퓨터에 배포하기

1. 릴리스 ZIP의 `marginalia` 폴더를 각 보관소의 `.obsidian/plugins/` 폴더에 복사하거나, 사용자가 커뮤니티 플러그인에서 설치하게 하세요.
2. `policy.json`을 두세요.
3. 사용자에게 AI 서비스 주소와 써야 할 키나 로그인 방법을 알려 주세요.
4. Pro 또는 팀이라면 각 사용자에게 라이선스 키를 주세요. 오프라인에서도 작동해요.

프록시, 인증서, 폐쇄망은 [내 모델과 네트워크](own-models-and-network.md)를 보세요.

## Microsoft 및 Google 로그인 승인

테넌트에 따라 사용자가 Microsoft 회사 계정을 연결하기 전에 관리자 승인이 필요할 수 있어요. 로그인 페이지에 요청하는 권한이 표시돼요. 조직 규정에 따라 Microsoft Entra에서 앱을 승인하거나 차단하세요. Teams 채널 메시지와 회의 녹취록은 관리자가 승인한 경우에만 요청해요.
