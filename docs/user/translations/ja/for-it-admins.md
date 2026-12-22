# IT 担当者・管理者向け

*このページは AI で作成した翻訳で、まだネイティブスピーカーの確認を受けていません。英語版が正式な内容です。スクリーンショットには英語の画面が表示されます。*

**要点:** Marginalia は各人のコンピューターで動くデスクトップ版 Obsidian のプラグインです。Marginalia のサーバーはありません。ライセンスはオフラインで確認されます。Pro または Team のライセンスがあれば、`policy.json` ファイルで、そのコンピューターの全員に対してアクセス、AI サービス、コネクター、マーケットプレイス、Word テンプレート、文章ガイドを設定できます。

## 承認すべき項目

| 項目 | 詳細 |
| --- | --- |
| 動作環境 | macOS、Windows、Linux 上のデスクトップ版 Obsidian |
| ネットワーク通信 | 本人またはポリシーが設定した AI サービス、アカウント、検索サービスとの通信のみ |
| 提供元のサーバー | 実行時には一切使いません。ライセンスの確認はオフラインです。 |
| 認証情報 | OS の資格情報ストア（キーチェーン、Windows データ保護、Linux Secret Service） |
| Microsoft のサインイン | 委任された Graph の権限。メールとカレンダーの書き込み権限は、下書きの保存と本人のカレンダーへの仮予定の追加にのみ使います。Teams のチャンネルメッセージと会議の文字起こしには管理者の同意が必要です。 |
| Google のサインイン | Gmail と Drive は読み取り専用。カレンダーの予定は本人のカレンダーへの仮予定用 |

## ポリシーで設定をロックする

`policy.json` を、一般のアカウントでは変更できないフォルダーに置きます:

| システム | パス |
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

利用者の設定画面には **Contoso が管理** と表示され、これらの設定を緩めることはできません。どの設定も任意です。

<details>
<summary>ポリシーのすべての設定</summary>

| 設定 | 効果 |
| --- | --- |
| `organization`、`contact` | 設定画面に、変更を依頼する相手とともに表示されます |
| `maxAccessLevel` | 許可する最も広いアクセス: `readOnly`、`askFirst`、`vault`、`fullComputer` |
| `allowedEngines` | `builtin`、`opencode`、`claude`（Claude Code）、`codex` |
| `allowedProviderHosts` | 許可する AI サービスのアドレス。ドメインを指定するとサブドメインも許可されます。`localhost` はローカルモデルを許可します |
| `connectors`、`allowedConnectors` | `none`、`any`、`listed` |
| `blockedFolders` | Marginalia から常に隠す完全なパス |
| `allowMarketplaces` | `false` にすると、マーケットプレイスのプラグインの追加、インストール、更新をブロックします |
| `allowImageGeneration` | `false` にすると画像生成をオフにします |
| `requiredWordTemplate` | 新しく生成する Word 文書に使う `.dotx` または `.docx` ファイルの完全なパス。このファイルがない場合や内容を配置できない場合、Marginalia はほかのテンプレートで代用しません。この規則が設定されている間は、空の Word の作成、ほかの Word テンプレート、アプリ内のリッチな Word エディターは使えません。内容から文書を作成するよう Marginalia に依頼することはできます。 |
| `requiredStyleGuide` | UTF-8 のテキストまたは Markdown ファイル（最大 64 KiB）の完全なパス。Marginalia はこれをエージェントの文章の指示に含めます。ファイルを読めない場合は、下書きを止めて IT に修正を依頼するようエージェントに指示します。生成された文章が準拠しているかは確認してください。これは指針であり、機械的な文体チェッカーではありません。 |

Marginalia は起動時と、設定で **再確認** を選んだときにファイルを読みます。文章の規則を変更したら、エージェントが新しい指示を受け取れるよう新しい会話を始めてください。別のパスを使うには `MARGINALIA_POLICY_FILE` を設定します。読み取れないファイルの場合は、修正されるまで最も厳しい設定が適用されます。ブロックされた設定は削除されず、保留されます。

テンプレートとガイドは、各アカウントが読み取れる IT 管理の場所に置いてください。これらの文章の規則は、Marginalia が生成する文書とエージェントへの指示に適用されます。ほかのアプリケーションや無関係なツールで作成したファイルは対象外です。
必須ファイルのパスが無効な場合、IT がポリシーの項目を修正するまで、該当する文章作成の流れはブロックされます。
</details>

<details>
<summary>ライセンスがない場合のポリシー</summary>

ポリシーの適用には、そのコンピューターに Pro または Team のライセンスが必要です。ない場合、設定画面ではポリシーが **未適用** と表示されます。
</details>

## 多数のコンピューターに展開する

1. リリース ZIP の `marginalia` フォルダーを各保管庫の `.obsidian/plugins/` フォルダーにコピーするか、コミュニティプラグインから各自にインストールしてもらいます。
2. `policy.json` を配置します。
3. 使うべき AI サービスのアドレスと、キーまたはサインイン方法を利用者に伝えます。
4. Pro または Team の場合は、各自にライセンスキーを渡します。オフラインで動作します。

プロキシ、証明書、閉じたネットワークについては[独自のモデルとネットワーク](own-models-and-network.md)を参照してください。

## Microsoft と Google のサインインの承認

テナントによっては、利用者が Microsoft の職場アカウントを接続する前に管理者の承認が必要です。サインインページには求められる権限が表示されます。組織の規則に従い、Microsoft Entra でアプリを承認またはブロックしてください。Teams のチャンネルメッセージと会議の文字起こしは、承認した場合にのみ要求されます。
