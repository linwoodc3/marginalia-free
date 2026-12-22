# 連接帳戶與外部服務

*本頁為 AI 草擬的翻譯，尚未經繁體中文母語者審閱；英文版為準。截圖目前可能顯示英文介面。*

**簡單說（Pro 或 Team）：** 到 **設定 → Marginalia → 連接器 → 連接你的帳戶** 連接服務，選擇 **檢查連接器**，再於新對話中試一項簡單的請求。

Marginalia 不連接工作帳戶也能使用你自己的筆記。連接電子郵件、行事曆、雲端檔案和工作應用程式需要 **Pro 或 Team**。需要在工作中使用這些服務時，再新增連接。Free 方案可使用 GitHub 連接和內建研究搜尋；請參閱 [Free、Pro 與 Team](plans-and-data.md)。

## 連接帳戶

1. 開啟 **設定 → Marginalia → 連接器 → 連接你的帳戶**。選擇服務並按 **連結**。在瀏覽器完成登入，並檢查要求的權限。
2. 回到 Marginalia，選擇 **檢查連接器**。這會檢查已連接的服務是否真的提供工具；只在瀏覽器登入並不算完整測試。
3. 開始**新對話**並試一項簡單的讀取請求，例如找一封最近的電子郵件、明天的行事曆活動，或指定的 Drive 檔案。確認可用後，再用於較大的工作或排程工作。

![連接檢查範例，顯示可用及需處理的結果；你可用的連接器可能不同](../../images/connectors-check.png)

![對話「外掛程式與技能」面板中的連接](../../images/connections-panel.png)

訊息輸入框下方的 **…** 選單有 **連接**，可查看哪些外部工具已開啟。帳戶登入和連接檢查則位於 **設定 → Marginalia → 連接器**。

## 該選擇哪一種連接

| 你的服務 | 從這裡開始 |
| --- | --- |
| Gmail、Google Calendar、Google Drive | **Google** |
| Outlook、Microsoft Calendar、OneDrive 及支援的工作服務 | **Microsoft**；選擇公司或學校帳戶，或個人帳戶登入 |
| Notion、Jira、Dropbox、Linear 及清單中的其他工作應用程式 | 在 **連接你的帳戶** 下選擇相應服務 |
| 支援 IMAP 的電子郵件服務 | **其他電子郵件**，以及應用程式密碼或橋接密碼 |
| 沒有直接選項的服務 | **透過 Pipedream 使用更多服務** 或 **新增連接器** |

IMAP 是用於讀取電子郵件的連接方式；應用程式密碼是電子郵件供應商另外提供的密碼。MCP 是部分外部工具使用的連接器協定。使用內建帳戶按鈕時，不必自行設定 MCP。

你的組織可能需要核准登入。部分版本需要 Marginalia 發行者先註冊 Google 或 Microsoft 登入應用程式，相關按鈕才能使用。確切設定、權限範圍和開發者註冊步驟，請參閱[帳戶註冊與權限](../../../ACCOUNT_CONNECTION_SETUP.md)。不要在對話中傳送用戶端密鑰或帳戶密碼。

## 在請求中使用連接

說明資料來源和範圍：`Look at today's calendar and the last 24 hours of email. Give me the three items needing action, with links to the originals.` 如果你希望 Marginalia 草擬或修改內容，請明確提出，並檢查建議的操作。不同服務的讀寫能力不同；**檢查連接器**和簡單測試可讓你知道目前設定能做什麼。
