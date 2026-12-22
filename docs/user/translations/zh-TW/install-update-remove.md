# 安裝、更新或移除 Marginalia

*本頁為 AI 草擬的翻譯，尚未經繁體中文母語者審閱；英文版為準。截圖目前可能顯示英文介面。*

**簡單說：** 從 Obsidian 的**社群外掛程式**或發行版 ZIP 安裝。更新 ZIP 安裝版本時，請將新版解壓縮並**覆蓋**舊資料夾；不要先刪除舊資料夾，因為設定儲存在其中。移除 Marginalia 不會刪除儲存庫中的筆記或它建立的檔案。

## 事前準備

- Mac、Windows 或 Linux 上的 **Obsidian 桌面版**。Marginalia 不支援 Obsidian 行動版。
- **AI 服務：** Claude 或 ChatGPT 訂閱、API 金鑰、組織提供的服務、免費的 Google Gemini 金鑰，或電腦上的模型。請參閱[選擇並連接 AI](ai-setup.md)。
- **基本使用不需要其他程式。** 不必安裝 Node、Python、npm、LibreOffice 或 Microsoft Office。

首次安裝請依照[安裝與第一次對話](getting-started.md)操作。

## 更新

| 安裝方式 | 更新方式 |
| --- | --- |
| Obsidian **社群外掛程式** | **設定 → 社群外掛程式 → 檢查更新**，再按 Marginalia 旁的**更新** |
| 發行版 ZIP | 關閉 Obsidian。解壓縮新版 ZIP，將其中的 `marginalia` 資料夾複製到 `<vault>/.obsidian/plugins/marginalia` **並覆蓋舊檔案**。重新開啟 Obsidian。 |

更新後第一次啟動時，Marginalia 解壓縮檔案可能多花幾秒。設定、金鑰、對話和技能都會保留。

<details>
<summary>為什麼不能先刪除舊資料夾？</summary>

`<vault>/.obsidian/plugins/marginalia/data.json` 儲存設定、連接和授權金鑰。發行版 ZIP 不含此檔案，因此覆蓋資料夾能保留它；刪除資料夾則會一併刪除。如果已經刪除，請重新貼上授權金鑰，並重新連接 AI 服務和帳戶。
</details>

<details>
<summary>查看目前版本</summary>

開啟 **設定 → 社群外掛程式**。Marginalia 下方會顯示版本。求助時請附上版本號碼。
</details>

## 在多台電腦上使用 Marginalia

每台電腦都要安裝 Marginalia。如果儲存庫在電腦之間同步，設定也會同步，但金鑰和登入狀態不會同步；每台電腦都要重新登入。這能在儲存庫副本遺失時保護你的金鑰。

## 移除 Marginalia

1. 開啟 **設定 → 社群外掛程式**，關閉 Marginalia，再選擇**解除安裝**（或刪除 `<vault>/.obsidian/plugins/marginalia`）。
2. 筆記會保留。Marginalia 建立的檔案也會留在儲存庫中，大多位於 `Marginalia` 資料夾。只有確定不再需要時才刪除該資料夾。

<details>
<summary>Marginalia 可能在儲存庫外新增的內容</summary>

- **這台電腦上的排程工作：** 移除 Marginalia 前，先在**計劃任務**中暫停或刪除每項工作，避免電腦排程器繼續開啟 Obsidian。
- **Claude Code、Codex 或 OpenCode：** 如果由 Marginalia 安裝，程式仍會保留。請依各程式自己的說明移除。
- **已儲存的金鑰：** 儲存在電腦的憑證儲存區（Mac 的 Keychain、Windows Data Protection 或 Linux keyring）。沒有 Marginalia 就無法使用。若要移除，請到該處刪除相關項目。
- **已登入的帳戶：** 若要完全撤銷存取權，請到 Google 或 Microsoft 帳戶的已連接應用程式頁面移除 Marginalia。

</details>
