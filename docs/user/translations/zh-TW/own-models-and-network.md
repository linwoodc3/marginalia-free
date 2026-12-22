# 自有模型、工作網路與封閉網路

*本頁為 AI 草擬的翻譯，尚未經繁體中文母語者審閱；英文版為準。截圖目前可能顯示英文介面。*

**簡單說：** 所有 Marginalia 方案都能在沒有 Anthropic 或 OpenAI 帳戶的情況下使用。請在 **設定 → Marginalia → API 供應商** 新增自己的服務。在工作 Proxy 後方，Marginalia 通常會自動找到 Proxy 和組織憑證；若沒有，請在 **網路與網頁搜尋** 中設定。

## 連接自己的模型

開啟 **設定 → Marginalia → API 供應商 → 新增供應商**，或選擇 **在此電腦上新增模型**。若有相符的預設選項，請選用；輸入供應商或組織提供的網址和金鑰，然後測試。正式工作前，在新對話中先傳送簡短的問候訊息。

| 你使用的服務 | 選擇 | 需要金鑰嗎 |
| --- | --- | --- |
| Azure OpenAI | Azure OpenAI 預設選項 | 是 |
| Amazon Bedrock | Amazon Bedrock 預設選項 | 是 |
| Mistral | Mistral 預設選項 | 是 |
| 此電腦上的 Ollama、LM Studio 或 llama.cpp | **在此電腦上新增模型** | 否 |
| 工作網路中的內部模型伺服器 | **新增供應商**，輸入伺服器網址 | 只有伺服器要求時才需要 |
| 接受 OpenAI 對話格式的其他服務 | **新增供應商** | 通常需要 |

對電腦上的模型，首次執行選項 **AI 在這台電腦上執行**會尋找 Ollama 或 LM Studio，並持續檢查直到模型就緒。

![首次執行設定正在尋找這台電腦上的模型](../../images/setup-local-model.png)

<details>
<summary>使用純 http:// 的內部伺服器</summary>

Marginalia 在網際網路上使用 HTTPS。若組織網路上的模型伺服器使用純 `http://`，請在 **網路與網頁搜尋** 中開啟私人網路存取。只在信任的網路上這麼做。
</details>

<details>
<summary>模型清單載入了，但對話失敗</summary>

模型清單只能證明網址與金鑰有效，不能證明模型會回答。請先使用測試按鈕，再傳送簡短的問候訊息。常見原因包括模型 ID 錯誤（404）、金鑰沒有存取權（401 或 403），或已達使用上限（429）。
</details>

## 工作網路：Proxy 與憑證

啟動時，Marginalia 會讀取電腦網路設定中的 Proxy，以及 Mac Keychain、Windows 憑證存放區或 Linux 憑證組合中的組織憑證。如果請求因憑證錯誤而失敗，它會重新讀取並重試一次。

若仍失敗，開啟 **設定 → Marginalia → 網路與網頁搜尋**，設定：

- **Proxy：** IT 團隊提供的 Proxy 網址。不支援自動 Proxy（PAC）檔案；請向 IT 索取一般網址。
- **略過 Proxy 的網址：** 不應通過 Proxy 的內部網址。
- **信任此電腦的憑證**或**額外憑證檔案：** 用於檢查加密流量的網路。
- **測試網址：** 使用這些設定檢查一個網址。

## 網頁搜尋

在 **網路與網頁搜尋** 中選擇**搜尋服務**：SearXNG（由你或組織執行的搜尋伺服器，不需金鑰）、Brave Search 或 Tavily（各需你自己的金鑰）。讀取已知網址的網頁不需要搜尋服務。內建學術搜尋也不依賴上述服務。

<details>
<summary>搜尋會傳送什麼</summary>

搜尋只傳送查詢文字，因此所有存取層級都允許。讀取網頁時，網址可能含有文字，因此依存取層級處理：**先問我**會先詢問；**完整存取**則允許。
</details>

## 轉錄

Marginalia 可使用語音轉文字模型將錄音轉成文字。此功能所有方案均可免費使用；選擇模型前預設關閉。

1. 若尚未新增，在 **設定 → Marginalia → API 供應商** 加入供應商。
2. 開啟 **設定 → Marginalia → 轉錄**。選擇供應商並輸入模型名稱，例如 `whisper-1`、`gpt-4o-transcribe` 或 `whisper-large-v3`。
3. 在對話中要求：「Transcribe Interviews/ana.m4a and save the transcript.」

錄音可為 mp3、m4a、wav、webm、mp4、mpeg、ogg 或 flac，最大 25 MB。儲存的逐字稿位於 `Marginalia/Transcripts`，並標記為機器轉錄。

<details>
<summary>哪些服務可用，錄音會送去哪裡</summary>

任何接受 OpenAI 轉錄格式（`POST …/audio/transcriptions`）的服務都可使用，包括 OpenAI、透過相容閘道的 Azure OpenAI、Groq，以及 faster-whisper-server 或 whisper.cpp 伺服器等本機 Whisper 服務。託管服務會依其條款收到完整錄音。在你電腦或網路上執行的伺服器則將錄音留在該處。

較長的錄音可切成小於 25 MB 的部分，或降低位元率後儲存。機器逐字稿可能聽錯姓名、數字、口音和重疊的語音；請對照錄音檢查引文。
</details>

## 封閉（實體隔離）網路

Marginalia 可搭配內部模型伺服器完全離線執行：

- 授權金鑰在電腦上檢查，不會連接伺服器。
- Free 和 Pro 版本內含所需內容；首次啟動不會下載其他項目。
- 網頁搜尋需要搜尋服務。在可透過 Proxy 上網的網路中，Brave Search 或 Tavily 可搭配自己的金鑰和 Marginalia 找到的憑證使用。完全封閉的網路只能使用內部 SearXNG 伺服器，且只能搜尋該網路上的內容。若已知網址，讀取網頁不需要搜尋服務。
- 學術搜尋、帳戶連接和圖片生成需要網路可連接的服務。轉錄可使用網路上的 Whisper 伺服器。

IT 團隊可以統一鎖定設定；請參閱[給 IT 與管理員](for-it-admins.md)。
