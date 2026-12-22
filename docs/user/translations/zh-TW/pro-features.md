# Pro 工具

*本頁為 AI 草擬的翻譯，尚未經繁體中文母語者審閱；英文版為準。截圖目前可能顯示英文介面。*

**簡單說：** 使用 Pro 或 Team 金鑰後，多數 Pro 工具只要在對話中提出需求即可。帳戶連接、排程工作和圖片生成各需先設定一次。分享前請檢查每項成果。

| 你想做什麼 | 操作方式 | 先完成設定 |
| --- | --- | --- |
| 使用電子郵件、行事曆、Drive、OneDrive 或工作應用程式 | 在請求中指明來源 | [連接帳戶](connections.md) |
| 每天或每週執行請求 | 訊息輸入框下方的 **… → 計劃任務** | [排程工作](scheduled-jobs.md) |
| 彙整多位審查者的意見 | 附上每份傳回的 Word 檔案，請 Marginalia 彙整審查 | 不需要 |
| 深入研究問題 | 命令面板 → **Marginalia: Agentic research**，或**調查問題** | 不需要；更多模型可提供更多獨立檢查 |
| 使用設計樣式或組織範本 | 指定樣式，或附上範本 | **設定 → 存取層級 → Word 範本**（選用） |
| 製作圖片 | 要求生成圖片 | **設定 → 圖片生成** |
| 製作解說影片 | **建立 → 影片或動畫** | 不需要 |
| 以統計和圖表分析資料 | 附上資料並要求分析 | 含 Python 的 Pro 發行版 |

## 多位審查者審閱同一文件

附上每份已審閱的 Word 副本，然後詢問，例如：`Combine these three reviews. Show where reviewers agree, where they conflict, and what I need to decide.` Marginalia 會整理意見，保留誰說了什麼，還可草擬合併副本，將追蹤修訂標在各審查者名下。它也能草擬回覆信。每一項由你決定。

<details>
<summary>Free 可以做什麼</summary>

Free 可由一位審查者審閱一份 Word 檔案：開啟檔案，選擇 **使用 AI 審閱**，再逐項接受或拒絕建議。彙整多位審查者、審查紀錄和回覆信需要 Pro。
</details>

## 深入研究

- **調查問題**在 Pro 中最多執行四輪；若一輪沒有新發現，就提早停止。Free 執行一輪。
- **代理研究**讓多個模型分別研究並互相質疑，保留每段來源原文。重要問題需要獨立檢查時使用。
- **證據瀏覽器**將回答背後的來源整理成互動頁面，讓每項主張連到確切段落。

<details>
<summary>應了解的限制</summary>

輪次和模型越多，AI 供應商的費用可能越高。每段來源引文都會與代理開啟的檔案或網頁比對；這能證明引文存在，不能證明來源正確。依賴結論前，請親自閱讀關鍵來源。
</details>

## 設計樣式、圖片與影片

- **設計設定與組織樣式：** Free 使用預設樣式。Pro 可選擇任何樣式，或套用自己的 Word 範本。
- **圖片：** 需要 Marginalia Pro 或 Team 金鑰。在 **設定 → Marginalia → API 供應商** 新增單獨計費或使用點數的 OpenAI 圖片 API 金鑰，或支援 OpenAI `POST /images/generations` 格式的圖片伺服器。接著在 **設定 → Marginalia → 圖片生成** 選擇該供應商和圖片模型。只有 ChatGPT 訂閱並不提供 API 存取權。原生 Gemini 和 Anthropic 對話連接不能用於此工具。圖片儲存在 `Marginalia/Images`。呈現資料時請用圖表，不要用生成圖片。
- **影片：** 選擇 **建立 → 影片或動畫**。影片中的每個來源都必須是含確切引文的真實檔案或網頁，否則建置會停止。

<details>
<summary>在封閉網路上生成圖片</summary>

圖片生成需要電腦能連接的圖片模型。在封閉網路中，請使用接受 `POST /images/generations` 並以 OpenAI 格式傳回圖片資料的內部圖片伺服器。組織政策可以關閉圖片生成。
</details>

## Python 分析

適合你電腦的 Pro 發行版內含 Marginalia 專用的 Python 和固定的分析套件。Marginalia 只使用隨附的 Python，不使用電腦上原有的 Python，以便重現結果。請在 **設定 → Marginalia → 對話執行引擎 → 檢查設定** 確認。

<details>
<summary>沒有 Python 仍可使用什麼</summary>

其他所有功能。Marginalia 不需要 Python 就能讀寫 PDF、Word、Excel、PowerPoint、CSV、電子郵件和圖片。Python 額外提供統計、資料圖表及更深入的檔案工具。
</details>

## 組織政策

IT 團隊可鎖定最大存取層級、允許的 AI 服務及連接器等設定。請參閱[給 IT 與管理員](for-it-admins.md)。
