# Marginalia 설치하고 첫 채팅 시작하기

*이 페이지는 AI로 작성한 번역이며 아직 원어민 검토를 받지 않았어요. 영어 페이지가 기준이에요. 스크린샷은 영어 화면을 보여 줘요.*

**요약:** 플러그인을 설치하고, **m** 아이콘을 누르고, **지금 AI를 어떻게 쓰고 있나요?**에 답한 다음 인사해 보세요. 10분 정도 걸려요. Obsidian 데스크톱과 AI 서비스가 필요해요. Node, Python, Microsoft Office는 필요 없어요.

Marginalia는 Obsidian 보관소 안에서 일하는 AI 파트너예요. 보관소는 Obsidian이 노트를 보관하는 폴더예요.

| 시작하기 전에 | 이유 |
| --- | --- |
| Obsidian 데스크톱(Mac, Windows, Linux) | Marginalia는 모바일에서 실행되지 않아요 |
| AI 선택지 하나: Claude 또는 ChatGPT 구독, API 키, 조직의 서비스, 무료 Google Gemini 키, 내 컴퓨터의 모델 | Marginalia에는 AI 서비스가 포함되어 있지 않아요 |
| 커뮤니티 플러그인 켜기: **설정 → 커뮤니티 플러그인 → 커뮤니티 플러그인 켜기** | Obsidian은 허용하기 전까지 플러그인을 막아요 |

## 1. 플러그인 설치하기

Obsidian에서 **설정 → 커뮤니티 플러그인 → 찾아보기**를 열고 **Marginalia**를 검색한 다음 **설치**, **활성화**를 누르세요. 아직 목록에 없다면 릴리스의 미리 빌드된 ZIP을 쓰세요.

<details>
<summary>ZIP으로 설치하기, 단계별 안내</summary>

1. 내 컴퓨터에 맞는 `marginalia-plugin-<os>-<arch>.zip` 파일을 내려받으세요. GitHub의 **Code → Download ZIP**은 소스 코드이지, 바로 쓸 수 있는 플러그인이 아니에요.
2. Obsidian에서 보관소를 열거나 만드세요. 파일 관리자에서 보관소의 숨겨진 `.obsidian/plugins` 폴더를 여세요. 없으면 `plugins`를 만드세요. Mac의 Finder에서는 **Cmd+Shift+.**를 누르면 숨겨진 폴더가 보여요. Windows 파일 탐색기에서는 **보기 → 표시 → 숨긴 항목**을 쓰세요.
3. ZIP의 압축을 풀고 `marginalia` 폴더 전체를 `.obsidian/plugins`에 넣으세요. `.obsidian/plugins/marginalia/manifest.json`이 있는지 확인하세요. 바깥에 폴더가 하나 더 있으면 Obsidian이 플러그인을 찾지 못해요.
4. Obsidian에서 **설정 → 커뮤니티 플러그인**을 열고 **Marginalia**를 활성화하세요. 바로 나타나지 않으면 Obsidian을 다시 시작하세요.

미리 빌드된 플러그인은 `npm install`을 실행할 필요가 없어요. [ZIP installation walkthrough](../../../install-from-zip.html)에서 폴더 위치를 단계별로 볼 수 있어요.
</details>

## 2. Marginalia 열기

Obsidian 왼쪽 리본의 **m** 아이콘을 누르거나, 명령어 팔레트(Mac은 **Cmd+P**, Windows와 Linux는 **Ctrl+P**)를 열고 **Marginalia: AI Partner 열기**를 실행하세요.

![새 Marginalia 채팅](../../images/chat.png)

## 3. AI 서비스 연결하기

처음 열면 설정 질문을 따르세요. 가지고 있는 것에 맞는 선택지를 고르세요: Claude 구독, ChatGPT 구독, AI API 키, 조직 설정, 무료 선택지, 이 컴퓨터의 모델. 구독과 API 키는 AI 비용을 내는 서로 다른 방식이에요. 실제로 쓰는 쪽을 고르세요. 별도 프로그램이 필요하면 **다운로드**를 눌러 열린 공식 페이지에서 설치하고, Marginalia로 돌아와 **다시 확인**을 누르세요. 기본 제공 엔진에는 별도 프로그램이 필요 없어요.

![첫 실행 AI 선택지](../../images/first-run.png)

설정은 채팅 오른쪽 위 **… → 소개**에서 다시 열 수 있어요. 직접 확인하려면 **설정 → Marginalia → 채팅 런타임**을 열고 선택한 런타임에 표시된 확인 기능을 쓰세요. **API 제공업체**에서는 서비스나 이 컴퓨터에서 실행하는 모델을 추가하고 테스트해요. API 키는 채팅에 붙여 넣지 말고 제공업체 설정 양식에만 넣으세요.

첫 실행 선택지별 안내와 설치나 로그인이 실패했을 때 할 일은 [AI 고르고 연결하기](ai-setup.md)를 보세요.

## 4. 작은 질문 하나 하기

`Hello. What can you help me do with my notes?`를 입력하고 **Enter** 또는 **보내기**를 누르세요. 답이 오면 채팅이 연결된 거예요. 그다음 노트를 열거나 **+ → 파일 추가**로 문서를 첨부하고 이렇게 물어보세요: `Summarize the three decisions in this note. Quote the passages you used.`

![메시지 입력란 옆의 추가 메뉴](../../images/add-menu.png)

## 다음 단계

- [채팅, 파일, 결과](chat-and-files.md): Marginalia에 자료를 주고 결과를 저장해요.
- [무료, Pro, 팀](plans-and-data.md): 요금제별 포함 기능. [라이선스 키와 결제](license-and-billing.md): Pro 또는 팀을 켜요.
- [계정과 연결](connections.md)(Pro): 메일, 캘린더, Drive, 업무 앱.
- [개인정보와 보안](privacy-and-security.md): 컴퓨터 밖으로 나가는 것.
- [문제 해결](troubleshooting.md): 답이 오지 않을 때 확인할 것.
