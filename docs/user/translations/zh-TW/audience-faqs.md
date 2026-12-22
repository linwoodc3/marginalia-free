# 依工作類型分類的常見問題

*本頁為 AI 草擬的翻譯，尚未經繁體中文母語者審閱；英文版為準。截圖目前可能顯示英文介面。*

**Marginalia 適合需要交付可靠文件的人。** 在下方尋找你的工作類型。分享成果前，請檢查來源。處理敏感資料時，請使用組織允許的 AI 服務或自己電腦上的模型。

## Obsidian 新手

<details>
<summary>我必須先會用 Obsidian 嗎？</summary>

不用。Obsidian 是執行平台，不是你必須先學會的工作。Intel Mac 安裝程式會設定 Obsidian、建立工作資料夾，並開啟 Marginalia。其他支援的電腦請參閱[安裝與第一次對話](getting-started.md)。
</details>

## 顧問、非營利組織與小型團隊

你將分散的筆記、報告和會議內容整理成建議，或整理成他人需要據以行動的文件。

<details>
<summary>為什麼不直接使用桌面 AI 應用程式？</summary>

如果只要簡短回答，桌面 AI 應用程式可能就夠了。Marginalia 可比較來源檔案、草擬簡報，並讓你在分享前審查主張和修改。請親自檢查來源。先從 Free 開始；如果經常需要連接帳戶、定期工作或多位審查者，再考慮 Pro。
</details>

<details>
<summary>先做什麼工作才能判斷是否值得付費？</summary>

附上兩份你熟悉的報告，請 Marginalia 製作一頁摘要，列出共識、分歧、來源段落和待決問題。檢查引用的段落。如果 Free 足以完成工作，就繼續使用 Free；只有 Pro 額外工具能幫助你反覆執行的工作時才付費。
</details>

## 語言（所有使用者）

<details>
<summary>Marginalia 支援哪些語言？</summary>

介面提供十種語言：英語、德語、日語、韓語、法語、西班牙語、巴西葡萄牙語、簡體中文、繁體中文和阿拉伯語。翻譯仍不完整，部分畫面仍為英語。翻譯版說明頁面由 AI 草擬，尚未經母語者審閱。請在 **設定 → Marginalia → 語言** 中選擇；預設跟隨 Obsidian 的語言。回覆和新文件可使用 AI 模型擅長的任何語言。
</details>

<details>
<summary>它能讀取我不懂的語言寫成的來源嗎？</summary>

可以，只要 AI 模型能處理該語言。Marginalia 會讀取檔案文字。請它製作便於理解的翻譯，並將原文段落放在譯文旁供你核對。品質取決於模型；重要段落請讓精通該語言的人檢查。
</details>

<details>
<summary>可以用一種語言回覆、另一種語言寫文件嗎？</summary>

可以。一個語言設定控制介面、回覆和新文件。在 **設定 → Marginalia → 語言** 中開啟 **更多語言選項**，分別設定回覆和文件。你也可以在單次請求中指定語言。
</details>

<details>
<summary>能處理以其他文字書寫的人名嗎？</summary>

可以。請 Marginalia 轉寫姓名，例如將阿拉伯文字或西里爾文字轉為拉丁字母，並在旁保留原文拼法。如果組織有羅馬化標準，請指定需要的系統。
</details>

## 開源情報與調查研究人員

你收集公開來源、保留來源脈絡，並需要能經得起質疑的結論。

<details>
<summary>它會記錄每項證據的來源嗎？</summary>

會。Marginalia 讀取的每個網頁都會記錄最終網址和擷取時間，引文也會與開啟的網頁比對。請它為每項主張附上來源和確切段落。引文吻合只能證明網頁這麼寫，不能證明內容為真。
</details>

<details>
<summary>它能找到已變更或消失的網頁嗎？</summary>

通常可以。Marginalia 可以在 Internet Archive 的 Wayback Machine 中尋找時間最接近的存檔。請它提供存檔副本和擷取日期。
</details>

<details>
<summary>它讀取網頁時會隱藏我的身分嗎？</summary>

不會。網頁透過你電腦的網路連接取得，AI 供應商也會看到你的請求。研究敏感對象前，請自行採取適當的作業安全措施，例如使用核准的網路或 VPN。
</details>

<details>
<summary>它能讀取截圖、圖片和影片嗎？</summary>

具備視覺能力的模型可以讀取圖片和截圖。開啟設定中的**轉錄**後，也能將錄音轉成文字再處理。影片畫面目前無法讀取；`.mp4` 的音軌可轉錄，字幕檔（`.srt`、`.vtt`）則可當作文字讀取。
</details>

<details>
<summary>可以讓多個模型互相檢查發現嗎？</summary>

可以，需使用 Pro。**代理研究**讓不同開發者的模型分頭研究、互相質疑，並保留每段來源原文。需要獨立檢查時使用，也請親自閱讀關鍵來源。
</details>

## 學者與研究人員

你搜尋文獻、閱讀論文，需要可辯護的引用。

<details>
<summary>它能搜尋哪些學術來源？</summary>

所有方案都內建 OpenAlex、Crossref、PubMed 和 arXiv，不需登入。Semantic Scholar 使用免費金鑰即可。它能以 DOI、PubMed ID 或 arXiv ID 尋找單篇文獻，並將開放取用的 PDF 儲存到 `Marginalia/Papers`。Scopus 和 Web of Science 不在內建來源中。
</details>

<details>
<summary>它會捏造引文嗎？</summary>

系統設計目標是避免捏造，但仍應檢查。搜尋結果直接來自各來源，並按 DOI 或 ID 合併；來源查詢失敗時會標明，不會憑空補上。請 Marginalia 用來源段落支持每項引用，並親自開啟關鍵論文。
</details>

<details>
<summary>支援 Zotero、BibTeX 或 LaTeX 嗎？</summary>

不直接支援。沒有 Zotero 連接，`.bib` 和 `.tex` 檔案也不會按原格式讀取；可另存為 `.txt` 再讀取。Marginalia 可寫出 Word、PDF 和 Markdown；若需要 LaTeX 原始碼，可請它寫在筆記中。
</details>

<details>
<summary>可以用於涉及人的研究資料嗎？</summary>

只有在倫理審查和資料規則允許將資料傳送給你的 AI 服務時才可以。請求中的內容會傳送到該服務。使用自己電腦上的模型可讓資料留在本機。
</details>

## 學生

你可能在有限預算下閱讀、寫作和學習。

<details>
<summary>可以免費使用嗎？</summary>

可以。Free 不需要授權。你可以搭配免費 Google Gemini 金鑰，或電腦上的免費模型。Google 可能使用免費方案中傳送的內容改善產品，因此不要傳送私人工作資料。
</details>

<details>
<summary>課業允許使用嗎？</summary>

請先查看學校和授課教師的規則。各處對 AI 使用的規定不同。Marginalia 可以解釋內容、檢查推理並指出來源；能提交什麼仍由課程規則決定。
</details>

<details>
<summary>它能幫我學習，而不只是給答案嗎？</summary>

可以。在訊息輸入框下方選擇 **… → 對話偏好設定… → 教我**，取得更多說明。

![對話偏好設定：教我、標準或精簡](../../images/chat-preferences.png)

你也可以請 Marginalia 指導寫作，而非直接重寫，或從命令面板執行 **Marginalia: Practice the so what**。
</details>

## 作者與寫作者

你撰寫長篇作品、修訂文字，也想保留自己的聲音。

<details>
<summary>我的手稿會用於訓練 AI 嗎？</summary>

Marginalia 不會用它訓練 AI，開發者也不會收到。AI 供應商的條款決定是否用你傳送的內容訓練模型。許多付費或企業方案不會，有些免費方案則可能會。使用自己電腦上的模型可將手稿留在本機。
</details>

<details>
<summary>能處理整本書嗎？</summary>

請逐章處理。每個模型一次能讀取的內容都有上限。建立一份簡短筆記，記錄角色、術語和決定，並在處理每章時附上，以維持一致。
</details>

<details>
<summary>它會覆寫我的草稿嗎？</summary>

預設不會。**保留原始檔案**會開啟，因此對既有文件的修改會儲存為新版本。審閱 Word 文件時，每項修改都會追蹤，由你接受或拒絕。
</details>

<details>
<summary>能讀取 EPUB、Scrivener 或 Final Draft 檔案嗎？</summary>

不能直接讀取。請先匯出成 Word、PDF 或純文字。
</details>

## 記者

你要在期限前核實主張，並保護消息來源。

<details>
<summary>如何保護機密消息來源？</summary>

只有不將資料傳給雲端 AI，才能讓來源資料不離開電腦。請求中的所有內容都會傳送給你的 AI 服務。對消息來源資料，請使用自己電腦上的模型，將來源資料夾列在**私人檔案與資料夾**中，並將存取層級維持在**先問我**。
</details>

<details>
<summary>它能查核草稿中的事實嗎？</summary>

可以。附上草稿和來源，要求逐一列出事實主張及支持段落；若找不到，也請它說明。它無法確認來源沒有包含的事實。最後仍由你判斷。
</details>

<details>
<summary>它能轉錄訪談嗎？</summary>

可以。先在設定中開啟**轉錄**（所有方案均免費），並選擇語音轉文字模型：可使用 OpenAI 或 Groq 等託管服務，也可使用自己電腦上的 Whisper 伺服器，讓錄音不離開本機。接著要求轉錄儲存庫中的錄音（最多 25 MB）。機器逐字稿可能聽錯姓名、數字和重疊的語音；發佈前請將每段引文與錄音比對。
</details>

<details>
<summary>它能讀取付費牆後的新聞網站嗎？</summary>

不能。它能讀取電腦不需登入即可到達的網頁。請將你有權存取的文章儲存成 PDF 或 HTML，再附加檔案。
</details>

## 編輯與譯者

你需要維持術語一致，並呈現每項修改。

<details>
<summary>它會保存術語表嗎？</summary>

會，所有方案都有。術語控制功能可保存核准的術語，並檢查文字是否符合。你可以附上 Word、Excel 或 CSV 格式的術語表。
</details>

<details>
<summary>能對照原文審閱譯文嗎？</summary>

可以。翻譯審閱會比較原文和譯文，找出遺漏、增添、語意偏移和術語不一致。逐字翻譯會保留結構，以便逐行核對。最終文字仍應由精通該語言的人核准。
</details>

<details>
<summary>能讀取 XLIFF、TMX 或其他 CAT 工具檔案嗎？</summary>

不能直接讀取。請從翻譯工具將雙語表格匯出為 Word、Excel 或 CSV。
</details>

<details>
<summary>我的修改能以我的姓名顯示為審查者嗎？</summary>

可以。在 **設定 → Marginalia → 我的工作方式** 中設定**追蹤修訂上顯示的姓名**。
</details>

## 開發者

你想了解運作方式、擴充功能或連接自己的工具。

<details>
<summary>它是開放原始碼嗎？</summary>

是。Free 版本的原始碼採 Apache License 2.0。付費功能由離線授權金鑰啟用。
</details>

<details>
<summary>能使用 Claude Code、Codex 或 OpenCode 嗎？</summary>

可以。在 **設定 → Marginalia → 對話執行引擎** 中選擇其一，也可以用內建引擎連接任何相容 OpenAI 格式的服務。Marginalia 的工具和權限在各種執行引擎中都可使用。
</details>

<details>
<summary>可以新增 MCP 伺服器、外掛程式和技能嗎？</summary>

可以。所有方案都能使用技能和外掛程式市集（輸入 `/plugin marketplace add owner/repo`）。已安裝外掛程式或 OpenCode 提供的 MCP 伺服器可在 Free 中使用。在設定中新增 MCP 網址或本機命令則需要 Pro。GitHub 連接在 Free 中可用，但只能讀取。
</details>

<details>
<summary>它是程式碼助理嗎？</summary>

主要不是。它專為文件、研究和審閱而設計。撰寫程式碼請使用 Claude Code、Codex 或你的 IDE。Marginalia 可以讀取程式碼檔案並解釋內容。
</details>

## 平面與印刷設計師

你製作供印刷或螢幕使用的版面。

<details>
<summary>它產生的 PDF 可以直接送印嗎？</summary>

不能。Marginalia 製作的是供閱讀與分享的 PDF，沒有 CMYK 色彩、出血、裁切標記或印前檢查。要製作可送印的檔案，請使用排版程式。
</details>

<details>
<summary>能讀取 InDesign、Illustrator 或 Photoshop 檔案嗎？</summary>

不能。請先匯出成 PDF、PNG、JPG 或 SVG。它可使用具備視覺能力的模型讀取圖片，也可將 SVG 當作文字讀取。
</details>

<details>
<summary>能遵循品牌或組織樣式嗎？</summary>

可以，需使用 Pro。附上 Word 範本，或指定一種設計設定。Free 使用預設樣式，也能使用真實的 Word 範本。
</details>

<details>
<summary>生成圖片的所有權屬於誰？</summary>

由你使用的圖片供應商條款決定。圖片生成（Pro）使用你設定的供應商。印刷生成圖片前，請查看其商業用途條款。
</details>

## 政策、情報與商業分析人員

你衡量證據、測試結論，並向決策者簡報。

<details>
<summary>支援結構化分析嗎？</summary>

支援，所有方案都可使用。你可以要求比較競爭假說、檢查假設、提出替代解釋，或評估信心程度。這些是方法，不是證明；結果仍由你判斷。
</details>

<details>
<summary>能交叉核對報告中的數字嗎？</summary>

可以。請它核對不同來源中的數值、定義和日期。使用 Pro 時，隨附的 Python 可對資料執行可重現的統計和圖表分析。
</details>

<details>
<summary>能在封閉或專用網路中使用嗎？</summary>

它可搭配內部模型伺服器完全離線執行，授權金鑰也離線檢查。是否允許在特定網路使用，仍由組織的安全規則決定。請參閱[自有模型與網路](own-models-and-network.md)。
</details>

## 法律與合規專業人員

你研究規則，需要精確措辭。

<details>
<summary>內建哪些法律來源？</summary>

Federal Register 不需金鑰；CourtListener 法院判決需要免費權杖。Westlaw 和 Lexis 不在內建來源中。
</details>

<details>
<summary>這是法律建議嗎？</summary>

不是。Marginalia 可以尋找和引用來源、比較文件。任何法律結論都必須由合格人員審閱。
</details>

<details>
<summary>可以處理受保密特權保護或客戶文件嗎？</summary>

只有專業義務和客戶約定允許將文件傳送給 AI 服務時才可以。請使用組織核准的服務或本機模型，並將客戶資料夾設為私人。
</details>

## 管理者與團隊主管（Team）

你記錄團隊工作，並公平準備審查。

<details>
<summary>它會替員工評分或排名嗎？</summary>

不會。Marginalia 不會根據寄出的電子郵件數或結案工單數等活動評分或排名員工。評等只由你記錄。審查草稿只使用你核准的筆記，且每項主張都連到來源。
</details>

<details>
<summary>人員筆記存在哪裡？</summary>

存在你的儲存庫 `Marginalia/Year Notes/` 中。私人 Year Notes 在電腦上加密，不會傳送給 AI。你納入請求的筆記會傳送給 AI 服務，因此請遵循組織的人事紀錄規則。
</details>

<details>
<summary>團隊能透過它分享文件嗎？</summary>

可以。共用資料夾將儲存庫與網路磁碟機配對，並以各同事名下的追蹤修訂合併 Word 修改。請參閱 [Team 工具](team-features.md)。
</details>
