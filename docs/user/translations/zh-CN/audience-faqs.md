# 按工作类型分类的常见问题

*本页为 AI 生成的译文,尚未经母语人士审校,以英文版为准。按钮和菜单名称保留英文,与应用中的大部分界面一致。*

**简而言之:** 在下面找到你的工作类型。每个回答先给结论,再给细节。当你的工作最终是一份别人要依赖的文档,而且你需要说明每个论点的出处时,Marginalia 最有用。它无法阻止你的材料发送到你选择的 AI 服务;处理敏感工作时,请使用在你自己电脑上运行的模型。

## 语言(适用于所有人)

<details>
<summary>Marginalia 支持哪些语言?</summary>

界面提供十种语言：英语、德语、日语、韩语、法语、西班牙语、巴西葡萄牙语、简体中文、繁体中文和阿拉伯语。翻译仍不完整，部分界面仍为英文。翻译版帮助页面由 AI 起草，尚未经母语者审校。请在 **Settings → Marginalia → Language** 中选择语言。默认跟随 Obsidian 的语言。回复和新文档可以使用 AI 模型擅长的任何语言。
</details>

<details>
<summary>它能读懂我不懂的语言写的资料吗?</summary>

能,前提是你的 AI 模型掌握该语言。Marginalia 读取文件中的文字。请它做"帮助理解的翻译",它会把原文段落放在译文旁边,方便你核对。质量取决于模型;重要段落请请精通该语言的人审核。
</details>

<details>
<summary>回复和文档可以用不同的语言吗?</summary>

可以。一个语言设置同时控制界面、回复和新文档。在 **Settings → Marginalia → Language** 中打开 **More language choices** 可分别设置。你也可以在任何一次请求中指定语言。
</details>

<details>
<summary>它能处理用其他文字书写的人名吗?</summary>

能。可以请 Marginalia 对人名做转写,例如把阿拉伯文或西里尔文转成拉丁字母,并保留原拼写。如果你的机构有规定的罗马化方案,请说明。
</details>

## 开源情报(OSINT)与调查研究人员

你收集公开信息、保留来源记录,需要经得起质疑的结论。

<details>
<summary>它会记录每条证据的来源吗?</summary>

会。Marginalia 读取的每个网页都会记录最终地址和获取时间,引文会与它打开的页面核对。请它为每个论点给出来源和原文段落。引文一致只能说明页面确实这样写,不能说明内容属实。
</details>

<details>
<summary>它能找到已经修改或消失的网页吗?</summary>

通常可以。Marginalia 可以在 Internet Archive 的 Wayback Machine 中查找最接近的存档。请它给出存档副本及其抓取日期。
</details>

<details>
<summary>它读取网页时会隐藏我的身份吗?</summary>

不会。网页通过你电脑的网络连接获取,你的 AI 服务商也能看到你的请求。在调查敏感对象之前,请自行做好操作安全,例如使用经批准的网络或 VPN。
</details>

<details>
<summary>它能读截图、图片和视频吗?</summary>

图片和截图可以,需要具备视觉能力的模型。音频可以,在设置中打开**转写**后,Marginalia 会把录音转成文字再处理。视频画面不行;`.mp4` 的音轨可以转写,字幕文件(`.srt`、`.vtt`)可以作为文本读取。
</details>

<details>
<summary>能让多个模型互相核查结果吗?</summary>

可以,需要 Pro。**Agentic research** 让不同厂商的模型分头研究、互相质疑,并保留每段来源原文。需要独立核查时使用,关键资料请亲自阅读。
</details>

## 学者与研究人员

你检索文献、阅读论文,需要站得住脚的引用。

<details>
<summary>它能检索哪些学术来源?</summary>

所有方案都内置 OpenAlex、Crossref、PubMed 和 arXiv,无需登录。Semantic Scholar 使用免费密钥即可。它可以按 DOI、PubMed ID 或 arXiv ID 查找单篇文献,并把开放获取的 PDF 保存到 `Marginalia/Papers`。不包含 Scopus 和 Web of Science。
</details>

<details>
<summary>它会编造参考文献吗?</summary>

它的设计目标是不编造,但仍请核查。检索结果直接来自各个来源,按 DOI 或 ID 合并;某个来源查询失败时会注明,而不是凭空补全。请它为每条引用给出依据段落,并亲自打开关键论文。
</details>

<details>
<summary>它支持 Zotero、BibTeX 或 LaTeX 吗?</summary>

不直接支持。没有 Zotero 连接,`.bib` 和 `.tex` 文件不会按其格式读取;另存为 `.txt` 后即可读取。Marginalia 输出 Word、PDF 和 Markdown;需要 LaTeX 源码时,可以请它写在笔记里。
</details>

<details>
<summary>可以用于涉及个人的研究数据吗?</summary>

只有在伦理审批和数据规定允许把这些数据发送给你的 AI 服务时才可以。请求中的内容会发送到该服务。使用你自己电脑上的模型,数据会留在本地。
</details>

## 学生

你在有限的预算下阅读、写作和学习。

<details>
<summary>可以免费使用吗?</summary>

可以。Free 版无需许可证。可搭配免费的 Google Gemini 密钥或电脑上的免费模型使用。在 Google 的免费方案中,Google 可能使用你发送的内容来改进其产品,所以不要发送私人作业。
</details>

<details>
<summary>课程作业可以用它吗?</summary>

请先查看学校和任课老师的规定。各处对使用 AI 的规定不同。Marginalia 可以讲解、检查你的推理、指出资料来源;能提交什么,由你的课程规定决定。
</details>

<details>
<summary>它能帮我学习,而不只是给答案吗?</summary>

能。在消息框下方的 **…** → **Chat preferences…** 中选择 **Teach me**,它会讲解得更详细。

![聊天偏好:Teach me、Standard 或 Terse](../../images/chat-preferences.png)

你也可以请 Marginalia 指导你写作,而不是替你改写;或在命令面板中运行 **Marginalia: Practice the so what**。
</details>

## 作者与写作者

你撰写长篇作品、反复修改,并希望保留自己的风格。

<details>
<summary>我的书稿会被用来训练 AI 吗?</summary>

Marginalia 不会用它训练,我也从不会收到它。你发送的内容是否被用于训练,由你的 AI 服务商条款决定。许多付费和企业方案不会这样做,部分免费方案会。使用你自己电脑上的模型,书稿会留在本地。
</details>

<details>
<summary>它能处理一整本书吗?</summary>

请逐章处理。每个模型一次能读取的内容都有上限。准备一份简短的笔记,记录人物、术语和已定事项,每章都附上,以保持前后一致。
</details>

<details>
<summary>它会覆盖我的草稿吗?</summary>

默认不会。**Keep originals** 默认开启,对现有文档的修改会保存为新版本。在 Word 审阅中,每处修改都以修订形式记录,由你逐一接受或拒绝。
</details>

<details>
<summary>它能读 EPUB、Scrivener 或 Final Draft 文件吗?</summary>

不能直接读取。请先导出为 Word、PDF 或纯文本。
</details>

## 记者

你在截稿压力下核实信息,并保护消息来源。

<details>
<summary>能保护保密的消息来源吗?</summary>

只有让相关材料远离云端 AI 才行。请求中的任何内容都会发送到你的 AI 服务。处理消息来源材料时,请使用你自己电脑上的模型,把相关文件夹放进 **Private files and folders**,并把访问级别保持在 **Ask me first**。
</details>

<details>
<summary>它能对稿件做事实核查吗?</summary>

能。附上稿件和资料,请它为每个事实陈述给出支持段落,找不到时注明。资料里没有的事实,它无法确认。最终判断仍由你做出。
</details>

<details>
<summary>它能转写采访录音吗?</summary>

能。在设置中打开**转写**(所有方案均免费)。选择一个语音转文字模型:OpenAI、Groq 等托管服务,或你自己电脑上的 Whisper 服务器,让录音不离开电脑。然后请它转写库中的录音(不超过 25 MB)。机器转写会听错人名、数字和重叠的说话声:发表前请把每条引语与录音核对。
</details>

<details>
<summary>它能读付费墙后的新闻网站吗?</summary>

不能。它只读取你的电脑无需登录就能打开的页面。请把你有权访问的文章保存为 PDF 或 HTML 再附上。
</details>

## 编辑与译者

你负责保持术语一致,并让每处修改都清晰可见。

<details>
<summary>它能维护术语表吗?</summary>

能,所有方案都可以。术语控制功能保存已批准的术语,并据此检查文本。请以 Word、Excel 或 CSV 格式附上术语表。
</details>

<details>
<summary>它能对照原文审校译文吗?</summary>

能。译文审校会比对原文和译文,查找漏译、增译、意思偏差和术语不一致。逐字翻译保留原有结构,便于逐行核对。最终文本应由精通该语言的人批准。
</details>

<details>
<summary>它能读 XLIFF、TMX 或其他 CAT 工具文件吗?</summary>

不能直接读取。请从翻译工具中把双语表格导出为 Word、Excel 或 CSV。
</details>

<details>
<summary>我的修订能显示我的审阅者姓名吗?</summary>

能。在 **Settings → Marginalia → How I work** 中设置 **Your name on tracked changes**。
</details>

## 开发者

你想了解它的工作原理、扩展它或连接自己的工具。

<details>
<summary>它是开源的吗?</summary>

是的。Free 版源代码采用 Apache License 2.0。付费功能通过离线验证的许可证密钥开启。
</details>

<details>
<summary>它能使用 Claude Code、Codex 或 OpenCode 吗?</summary>

能。在 **Settings → Marginalia → Chat runtime** 中选择其一,或使用内置引擎搭配任何兼容 OpenAI 的服务。Marginalia 的工具和权限在每种方式下都可用。
</details>

<details>
<summary>可以添加 MCP 服务器、插件和技能吗?</summary>

可以。技能和插件市场在所有方案中都可用(输入 `/plugin marketplace add owner/repo`)。已安装插件或 OpenCode 提供的 MCP 服务器在 Free 版中可用。在 Settings 中添加 MCP 地址或本地命令需要 Pro。GitHub 连接为只读,Free 版可用。
</details>

<details>
<summary>它是编程助手吗?</summary>

主要不是。它为文档、研究和审阅而设计。写代码请使用 Claude Code、Codex 或你的 IDE。Marginalia 可以读取并解释代码文件。
</details>

## 平面与印刷设计师

你为印刷品或屏幕制作版面。

<details>
<summary>它生成的 PDF 能直接交付印刷吗?</summary>

不能。Marginalia 生成的 PDF 用于阅读和分享,没有 CMYK 颜色、出血、裁切标记或印前检查。印刷文件请用你的排版软件制作。
</details>

<details>
<summary>它能读 InDesign、Illustrator 或 Photoshop 文件吗?</summary>

不能。请先导出为 PDF、PNG、JPG 或 SVG。图片需要具备视觉能力的模型读取,SVG 按文本读取。
</details>

<details>
<summary>它能遵循我的品牌或机构样式吗?</summary>

能,需要 Pro。附上你的 Word 模板,或指定某个设计方案。Free 版使用默认样式,也可以使用真实的 Word 模板。
</details>

<details>
<summary>生成的图片归谁所有?</summary>

由你的图像服务商条款决定。图像生成(Pro)使用你设置的服务商。印刷生成的图片前,请查看其商业使用条款。
</details>

## 政策、情报与商业分析师

你权衡证据、检验结论,并向决策者汇报。

<details>
<summary>它支持结构化分析吗?</summary>

支持,所有方案都可以。可以请它做竞争性假设分析、假设检查、替代解释或置信度评估。这些是方法,不是证明;结果由你判断。
</details>

<details>
<summary>它能核对多份报告中的数字吗?</summary>

能。请它核对各来源之间的数字、定义和日期。使用 Pro 时,内置的 Python 可以根据你的数据生成可复现的统计和图表。
</details>

<details>
<summary>可以在封闭网络或专用网络中使用吗?</summary>

配合内部模型服务器,它可以完全离线运行,许可证密钥也在离线状态下验证。能否在某个网络中使用,由你所在机构的安全规定决定。参见[自有模型与网络](../../own-models-and-network.md)。
</details>

## 法律与合规专业人员

你研究法规,需要准确的原文措辞。

<details>
<summary>内置了哪些法律资料来源?</summary>

美国 Federal Register(无需密钥)和 CourtListener 的法院判决(需要免费令牌)。不包含 Westlaw 和 Lexis。
</details>

<details>
<summary>这算法律意见吗?</summary>

不算。Marginalia 可以查找和引用资料、比对文档。任何法律结论都必须由具备资格的人员审核。
</details>

<details>
<summary>可以用于涉及特权或客户的文件吗?</summary>

只有在你的职业义务和对客户的义务允许把这些文件发送给 AI 服务时才可以。请使用机构批准的服务或本地模型,并把客户文件夹设为私密。
</details>

## 经理与团队负责人(Team)

你记录团队情况,并公平地准备绩效评估。

<details>
<summary>它会给我的团队成员打分或排名吗?</summary>

不会。Marginalia 从不根据发送邮件数、关闭工单数等活动量给人打分或排名。评分只来自你自己的记录。评估草稿只使用你批准过的记录,每条都链接到出处。
</details>

<details>
<summary>我关于成员的笔记保存在哪里?</summary>

保存在你的库(vault)中的 `Marginalia/Year Notes/`。私密 Year Notes 在你的电脑上加密,绝不会发送给 AI。你放进请求的笔记会发送到你的 AI 服务,所以请遵守机构关于人事记录的规定。
</details>

<details>
<summary>团队可以通过它共享文档吗?</summary>

可以。共享文件夹把你的库与网络驱动器配对,并把同事的 Word 修改以其本人名义的修订合并进来。参见 [Team 工具](../../team-features.md)。
</details>
