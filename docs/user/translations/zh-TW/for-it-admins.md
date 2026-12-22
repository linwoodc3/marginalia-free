# 給 IT 與管理員

*本頁為 AI 草擬的翻譯，尚未經繁體中文母語者審閱；英文版為準。截圖目前可能顯示英文介面。*

**簡單說：** Marginalia 是在每個人電腦上執行的 Obsidian 桌面外掛程式，沒有 Marginalia 伺服器。授權金鑰離線檢查。使用 Pro 或 Team 授權時，`policy.json` 可統一設定電腦上的存取權、AI 服務、連接器、市集、Word 範本和寫作指南。

## 需要核准什麼

| 項目 | 詳細資訊 |
| --- | --- |
| 執行位置 | macOS、Windows 或 Linux 上的 Obsidian 桌面版 |
| 網路流量 | 只連至使用者或政策設定的 AI 服務、帳戶與搜尋服務 |
| 開發者伺服器 | 執行時不使用；授權離線檢查。 |
| 憑證 | 作業系統的憑證儲存區（Keychain、Windows Data Protection、Linux Secret Service） |
| Microsoft 登入 | 使用委派的 Graph 權限；電子郵件和行事曆寫入權限只用於儲存草稿，及在使用者自己的行事曆保留時段。Teams 頻道訊息和會議逐字稿需要管理員同意。 |
| Google 登入 | Gmail 和 Drive 僅供讀取；行事曆活動用於在使用者自己的行事曆保留時段。 |

## 用政策鎖定設定

將 `policy.json` 放在一般帳戶無法修改的資料夾：

| 系統 | 路徑 |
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

使用者會在設定中看到 **由 Contoso 管理**，且無法放寬這些設定。所有設定都是選用的。

<details>
<summary>所有政策設定</summary>

| 設定 | 效果 |
| --- | --- |
| `organization`、`contact` | 在設定中顯示組織及變更設定的聯絡對象 |
| `maxAccessLevel` | 允許的最大存取範圍：`readOnly`、`askFirst`、`vault` 或 `fullComputer` |
| `allowedEngines` | `builtin`、`opencode`、`claude`（Claude Code）、`codex` |
| `allowedProviderHosts` | 允許的 AI 服務網址；網域也涵蓋其子網域；`localhost` 允許本機模型 |
| `connectors`、`allowedConnectors` | `none`、`any` 或 `listed` |
| `blockedFolders` | 永遠對 Marginalia 隱藏的完整路徑 |
| `allowMarketplaces` | `false` 阻止新增、安裝及更新市集外掛程式 |
| `allowImageGeneration` | `false` 關閉圖片生成 |
| `requiredWordTemplate` | 新 Word 文件必須使用的 `.dotx` 或 `.docx` 檔案完整路徑。如果檔案不存在或內容無法放入範本，Marginalia 不會改用其他範本。設定此規則後，無法建立空白 Word、使用其他 Word 範本或使用應用程式內的豐富文字 Word 編輯器；使用者仍可請 Marginalia 根據內容建立文件。 |
| `requiredStyleGuide` | UTF-8 文字或 Markdown 檔案的完整路徑，最多 64 KiB。Marginalia 會將它納入代理的寫作指示。若無法讀取，代理會停止起草並要求 IT 修正。請檢查產出文字是否符合要求；這是指引，不是自動樣式驗證器。 |

Marginalia 啟動時會讀取檔案；使用者在設定中選擇 **再次檢查** 時也會重讀。變更寫作規則後，請開始新對話，讓代理取得新指示。可設定 `MARGINALIA_POLICY_FILE` 使用其他路徑。若檔案無法讀取，會套用最嚴格的設定，直到問題修正。被政策阻止的設定會暫時擱置，不會刪除。

請將範本與指南放在 IT 管理、且每個帳戶都能讀取的位置。這些寫作規則控制 Marginalia 產生的文件和代理指示；不控制其他應用程式或無關工具建立的檔案。
必要檔案的路徑無效時，相關寫作流程會停止，直到 IT 修正政策項目。
</details>

<details>
<summary>沒有授權時的政策</summary>

在電腦上套用政策需要 Pro 或 Team 授權。若沒有，設定會將政策顯示為 **未套用**。
</details>

## 部署到多台電腦

1. 將發行版 ZIP 中的 `marginalia` 資料夾複製到各儲存庫的 `.obsidian/plugins/` 資料夾，或請使用者從社群外掛程式安裝。
2. 放置 `policy.json`。
3. 提供使用者應使用的 AI 服務網址，以及金鑰或登入方式。
4. 對 Pro 或 Team，提供每個人授權金鑰。金鑰可離線使用。

Proxy、憑證和封閉網路的資訊，請參閱[自有模型與網路](own-models-and-network.md)。

## Microsoft 與 Google 登入核准

在使用者連接 Microsoft 工作帳戶前，租用戶可能要求管理員核准。登入頁面會列出要求的權限。請依組織規則在 Microsoft Entra 中核准或封鎖應用程式。只有在你核准後，才會要求 Teams 頻道訊息和會議逐字稿的權限。
