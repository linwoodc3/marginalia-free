# 安裝 Marginalia 並開始第一次對話

*本頁為 AI 草擬的翻譯，尚未經繁體中文母語者審閱；英文版為準。截圖目前可能顯示英文介面。*

**安裝 Marginalia、連接 AI，然後傳送第一則訊息。** 基本使用不需要先熟悉 Obsidian，也不需要安裝 Node、Python 或 Microsoft Office。

Marginalia 在 Obsidian 中執行。Obsidian 的儲存庫是存放筆記和檔案的資料夾；安裝程式可以為你建立儲存庫。

## 1. 安裝 Marginalia

**Intel Mac，使用獨立的 Marginalia 安裝程式：** 從發行資產執行 `marginalia-install-darwin-x64`。它會視需要安裝 Obsidian、建立儲存庫、安裝 Marginalia 和 OpenCode，然後開啟儲存庫。Obsidian 詢問時，請允許社群外掛程式。接著進行步驟 2。

**透過 Obsidian 安裝：** 開啟或建立儲存庫，前往 **設定 → 社群外掛程式 → 瀏覽**，搜尋 **Marginalia**，然後按 **安裝** 和 **啟用**。若尚未列出 Marginalia，請使用與電腦相符的預先建置外掛程式 ZIP。Marginalia 不支援行動裝置。

<details>
<summary>從 ZIP 安裝的詳細步驟</summary>

1. 下載適合你電腦的 `marginalia-plugin-<os>-<arch>.zip`。GitHub 的 **Code → Download ZIP** 下載的是原始碼，並非可直接使用的外掛程式。
2. 在 Obsidian 中開啟或建立儲存庫。用檔案管理員開啟儲存庫中隱藏的 `.obsidian/plugins` 資料夾；如有需要，建立 `plugins` 資料夾。在 Mac 的 Finder 中，按 **Cmd+Shift+.** 顯示隱藏資料夾；在 Windows 檔案總管中，選擇 **檢視 → 顯示 → 隱藏的項目**。
3. 解壓縮 ZIP，將其中完整的 `marginalia` 資料夾放進 `.obsidian/plugins`。確認 `.obsidian/plugins/marginalia/manifest.json` 存在；如果外面多包了一層資料夾，Obsidian 就找不到外掛程式。
4. 在 Obsidian 中開啟 **設定 → 社群外掛程式**，並啟用 **Marginalia**。若未立即出現，請重新啟動 Obsidian。

使用預先建置的外掛程式不需要執行 `npm install`。[ZIP 安裝指南](../../../install-from-zip.html)逐步說明資料夾的放置方式。
</details>

## 2. 開啟 Marginalia

按一下 Obsidian 左側功能列的 **m** 圖示，或開啟命令面板（Mac 按 **Cmd+P**；Windows 和 Linux 按 **Ctrl+P**），執行 **Marginalia: Open AI Partner**。

![新的 Marginalia 對話](../../images/chat.png)

## 3. 連接 AI 服務

第一次開啟時，請依設定畫面的問題選擇你已有的服務：Claude 訂閱、ChatGPT 訂閱、AI API 金鑰、組織提供的設定、免費選項，或這台電腦上的模型。訂閱和 API 金鑰是兩種不同的 AI 付費方式；請選擇你實際使用的方式。若需要其他程式，按 **下載** 開啟官方頁面並依指示安裝，返回 Marginalia 後按 **再次檢查**。內建引擎不需另外安裝程式。

![首次執行時的 AI 選項](../../images/first-run.png)

你可以從對話右上角的 **… → 使用介紹** 重新開啟設定。若要直接檢查，請到 **設定 → Marginalia → 對話執行引擎**，使用所選執行引擎的檢查功能。在 **API 供應商** 中，可以新增並測試服務或在這台電腦上執行的模型。不要把 API 金鑰貼進對話；只在供應商的設定表單中輸入。

各種首次執行選項及安裝或登入失敗時的處理方式，請參閱[選擇並連接 AI](ai-setup.md)。

## 4. 先問一個簡單問題

輸入 `Hello. What can you help me do with my notes?`，然後按 **Enter** 或 **傳送**。收到回覆表示對話已連接。接著開啟一則筆記，或使用 **+ → 新增檔案** 附加文件，再試著詢問：`Summarize the three decisions in this note. Quote the passages you used.`

![訊息輸入框旁的新增選單](../../images/add-menu.png)

## 接下來呢？

- [對話、檔案與成果](chat-and-files.md)：提供資料給 Marginalia，並儲存成果。
- [Free、Pro 與 Team](plans-and-data.md)：各方案包含哪些功能。[授權金鑰與帳單](license-and-billing.md)：啟用 Pro 或 Team。
- [帳戶與連接](connections.md)（Pro）：電子郵件、行事曆、Drive 和工作應用程式。
- [隱私與安全](privacy-and-security.md)：哪些資料會離開你的電腦。
- [疑難排解](troubleshooting.md)：收不到回覆時該檢查什麼。
