# リサーチ・設計判断ログ

---

## サマリー

- **フィーチャー**: `x-archive-mcp`
- **ディスカバリー範囲**: 新規フィーチャー（グリーンフィールド）— フル・ディスカバリーを実施
- **主要所見**:
  - ツイートデータが大規模（数十万件規模）であり、メモリ設計が重要
  - `@modelcontextprotocol/sdk` は stdio トランスポートを公式サポートし、ツール登録APIが整備されている
  - `stream-json` 等のストリーミング解析ライブラリは postinstall スクリプトの有無が不明なため採用を回避し、Node.js標準 `fs.promises.readFile` + `JSON.parse` で対応する

---

## リサーチログ

### MCPサーバーSDKの調査

- **背景**: TypeScriptでMCPサーバーを構築する公式手段を確認する
- **参照ソース**:
  - https://modelcontextprotocol.io/docs/develop/build-server
  - https://www.npmjs.com/package/@modelcontextprotocol/sdk
  - https://github.com/modelcontextprotocol/typescript-sdk
- **所見**:
  - 公式パッケージは `@modelcontextprotocol/sdk`（バージョン 1.29.0 が最新）
  - `McpServer` クラスでツールを `registerTool(name, schema, handler)` として登録
  - stdio トランスポートは `StdioServerTransport` で提供（ローカルMCPの標準）
  - ツールの `inputSchema` は Standard Schema 準拠（Zod v4 / Valibot / ArkType 等）
  - ツール登録時の `inputSchema` に `zod` を使用する場合、`zod` は SDK の direct dependency として既にインストールされるが、アプリコードでも明示的に依存関係として列挙する
  - **stdioサーバーはstdoutへの書き込み禁止**（JSON-RPC メッセージと混在するため）。ログは必ず `stderr` へ
- **設計への影響**:
  - Server レイヤーは `McpServer` + `StdioServerTransport` を採用
  - すべての `console.log` は `console.error` または `process.stderr.write` に置き換える

### postinstall スクリプトのリスク調査

- **背景**: 要件9-10「postinstall スクリプトを持つパッケージ・ライブラリを一切採用しない」の制約確認
- **参照ソース**: npm registry, GitHub typescript-sdk
- **所見**:
  - `@modelcontextprotocol/sdk`: postinstall スクリプトなし（要確認：`npm view @modelcontextprotocol/sdk scripts` で検証）
  - `zod` v3.x / v4: pure JavaScript。postinstall スクリプトなし
  - `typescript`: 開発用ツール。postinstall スクリプトなし
  - `@types/node`: 型定義のみ。postinstall スクリプトなし
  - `stream-json`（候補）: postinstall スクリプトの有無が不明 → **採用しない**
- **設計への影響**:
  - 依存関係は `@modelcontextprotocol/sdk` と `zod` のみ（本番）
  - 開発依存は `typescript`、`@types/node` のみ
  - 実装開始時に `npm view <pkg> scripts` で全パッケージを検証する

### 大規模JSファイルの解析戦略

- **背景**: tweets.js（数十〜百MB規模）、tweets-part1.js（同規模）の解析方法を選定する
- **参照ソース**: Node.js公式ドキュメント、stream-json npm page
- **所見**:
  - Xアーカイブ形式: `window.YTD.tweets.part0 = [{...}]` — 最初の `[` 以降がJSON配列
  - ファイルサイズ: tweetsは計数百MB規模、likeは数十MB規模、DMは数MB規模
  - ストリーミング解析（stream-json等）はメモリ効率が良いが、ライフサイクルスクリプト制約で採用不可
  - `fs.promises.readFile` + `str.indexOf('[')` + `JSON.parse()` による一括解析は:
    - 実装がシンプル（標準モジュールのみ）
    - 解析中一時的に raw 文字列 + parsed オブジェクトが同時にメモリに存在（最大2x）
    - raw文字列はGC対象となった後、解放される
  - tweets全データを解析した場合のヒープ推定: ~500MB–800MB（Nodeデフォルト上限1.5GBの範囲内）
  - 起動時のみI/Oを行い、以降はメモリ上のデータでクエリ処理（要件10.1準拠）
- **設計への影響**:
  - パーサーは `fs.promises.readFile` + `JSON.parse` で実装
  - 大量データを扱うため `--max-old-space-size=2048` オプションの推奨を README に記載
  - 検索インデックスとして tweetsを `Map<string, TweetEntity>` でID索引化（O(1)参照）

### TypeScript厳格設定と型安全性

- **背景**: 要件10（`strict: true`, `noImplicitAny: true`）の設計への反映
- **所見**:
  - `readonly` 修飾子でアーカイブデータの不変性を保証
  - discriminated union でエラー型を型安全に扱う
  - `any` 型は一切禁止。パーサー境界での型アサーションは `unknown` 経由でキャスト検証
  - パストラバーサル対策: `path.resolve()` で正規化後、`archiveDir` プレフィックスを検証
- **設計への影響**:
  - `tsconfig.json`: `strict: true`, `noImplicitAny: true`, `noUncheckedIndexedAccess: true` を設定
  - アーカイブデータ型は全フィールドを `readonly` で定義

---

## アーキテクチャパターン評価

| オプション | 説明 | 強み | リスク / 制限 | 採用 |
|-----------|------|------|--------------|------|
| レイヤードアーキテクチャ（Types→Config→Parser→Store→Tools→Server） | 依存方向を一方向に固定した階層構造 | 責務分離明確、テスト容易、並列実装可能 | 小規模プロジェクトには過剰に見える | **採用** |
| ファットサーバー | server.ts に全ロジックを集約 | 実装速度が速い | 保守性・テスト容易性が低下 | 不採用 |
| イベント駆動（起動時ストリーム+インクリメンタルインデックス） | 起動時にストリームでデータを逐次読み込み | メモリ効率 | stream-jsonが制約に抵触、複雑性増大 | 不採用 |

---

## 設計判断

### 判断: ファイル解析方式

- **背景**: 大容量ツイートデータを安全かつ高速に解析する方法の選定
- **検討代替案**:
  1. `fs.readFileSync` + `JSON.parse`（同期）
  2. `fs.promises.readFile` + `JSON.parse`（非同期）
  3. `stream-json` ストリーミング解析
- **選択**: 非同期 `fs.promises.readFile` + `JSON.parse`
- **根拠**: postinstall制約でstream-jsonが使用不可。非同期読み込みでイベントループをブロックしない。Node.js起動時にawaitで完了を待つ設計とする。
- **トレードオフ**: メモリ使用量が一時的に増大（raw文字列＋解析済みオブジェクト）するが、想定ファイルサイズは許容範囲
- **フォローアップ**: 起動時に `--max-old-space-size=2048` オプションを推奨する旨をREADMEに記載

### 判断: ツール入力スキーマにzodを使用

- **背景**: MCPツールの `inputSchema` で型検証を行うライブラリの選定
- **検討代替案**:
  1. `zod` v3（既存のSDK依存）
  2. 生 JSON Schema オブジェクト（ライブラリ不要）
- **選択**: `zod` を `dependencies` に明示追加
- **根拠**: SDK が内部で zod を使用しており、型推論と入力バリデーションが連携できる。postinstall スクリプトなし。生 JSON Schema も可能だが型安全性が下がる。
- **トレードオフ**: 依存ライブラリが1件増えるが、バリデーションの確実性と型安全性が大幅に向上

### 判断: データ検索インデックス設計

- **背景**: 大規模ツイートデータ（10万件規模）を3秒以内で検索する方法
- **検討代替案**:
  1. 配列をfull scanでキーワード検索
  2. 起動時にMap<string, TweetEntity>でID索引 + 配列でfull scan検索
  3. SQLiteや外部DBへのインデックス構築
- **選択**: Map<string, TweetEntity>でID索引 + 検索はArray.filter
- **根拠**: postinstall制約でsqliteパッケージが使用不可能。Array.filter()による全件スキャンはV8エンジンで最適化されており、10万件規模では実測1秒以内が期待できる。SQLiteほどの最適化は不要な規模。
- **トレードオフ**: 全件スキャンのためO(n)だが、要件の3秒以内は達成可能。将来的にデータが10倍になった場合は再設計が必要。

---

## リスクと緩和策

- **メモリ不足（ヒープ超過）** — Node.js起動オプション `--max-old-space-size=2048` を推奨。package.jsonのbin実行時に設定可能
- **postinstall スクリプクトの見落とし** — 依存追加時に `npm view <pkg> scripts` で必ず確認。CIでも `npm audit` を実施
- **ツイートデータの構造変化** — Xアーカイブ形式は非公開仕様のため変更リスクがある。パーサー境界でunknown→型アサーション時にフィールド存在チェックを行う
- **個人情報のログ出力** — ArchiveStoreとToolHandlersのログ出力箇所はデータ内容を含まないように設計。Storeは件数・IDのみログ
- **stdoutへの誤出力** — ESLintルールで `console.log` を禁止し `console.error` のみ許可する設定を追加

---

## 参照

- [@modelcontextprotocol/sdk npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
- [typescript-sdk GitHub](https://github.com/modelcontextprotocol/typescript-sdk)
- [Build an MCP server – Model Context Protocol](https://modelcontextprotocol.io/docs/develop/build-server)
- [MCP TypeScript SDK ドキュメント](https://ts.sdk.modelcontextprotocol.io/)
