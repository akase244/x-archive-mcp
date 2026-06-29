# 技術設計書

## 概要

X Archive MCP サーバーは、X（旧Twitter）のデータエクスポート（アーカイブ）を Model Context Protocol（MCP）経由でAIアシスタントに提供するローカルサーバーである。TypeScript + Node.js で実装し、stdio トランスポートを通じて Claude Desktop 等のMCPクライアントと通信する。

起動時にアーカイブディレクトリの `data/*.js` ファイルを全件読み込み、インメモリに保持する。以降のツール呼び出しではファイルI/Oを行わず、メモリ上のデータのみで検索・返却を行う。依存ライブラリは `@modelcontextprotocol/sdk` と `zod` の2件に限定し、postinstall スクリプトを持つパッケージは一切採用しない。

**ユーザー**: ローカル環境でXアーカイブを所有するユーザー。Claude Desktop 等のMCPクライアントから自分の過去ツイート・いいね・DM等を自然言語で検索・参照する。

### ゴール

- Xアーカイブ（JS形式）をインメモリで高速検索できるMCPサーバーを提供する
- ツール11種（ツイート・いいね・DM・フォロー・アカウント・サマリー）を通じてアーカイブデータへのアクセスを統一する
- Node.js標準モジュールとpostinstallなし依存のみで動作するセキュアな実装を実現する

### 非ゴール

- リアルタイムのX API連携・ツイートの投稿・削除
- 認証フロー・複数ユーザーの切り替え
- アーカイブファイル自体の変換・書き込み
- Webサーバー（HTTP）トランスポートの提供

---

## 境界コミットメント

### このスペックが担う範囲

- Xアーカイブ `data/*.js` ファイルの読み込み・パース・インメモリ保持
- MCPプロトコル（stdio）でのツール公開（11種）
- ツール入力バリデーション（zod スキーマ）
- パストラバーサル防止・ログ個人情報除外等のセキュリティ制御

### 境界外（対象外）

- MCPクライアント側の実装（Claude Desktop 等）
- Xアーカイブのダウンロード・更新処理
- メディアファイル（画像・動画）の配信
- ユーザー認証・アクセス制御

### 許可される依存

- `@modelcontextprotocol/sdk`（MCP通信）
- `zod`（ツール入力スキーマ・バリデーション）
- Node.js 標準モジュール（`fs`、`path`、`process`）

### 再検証トリガー

- `@modelcontextprotocol/sdk` のメジャーバージョンアップ（API破壊的変更）
- Xアーカイブのファイルフォーマット変更（`window.YTD.xxx.partN = [...]` 形式が廃止された場合）
- ツール数・データ種別の追加

---

## アーキテクチャ

### アーキテクチャパターンと境界マップ

**採用パターン**: レイヤードアーキテクチャ（依存方向を一方向に固定）

依存方向: `Types → Config → Parser → Store → Tools → Server`

各レイヤーは左側レイヤーにのみ依存し、右側レイヤーへの参照は禁止する。

```mermaid
graph TB
    subgraph Client
        MCPClient[MCP Client\nClaude Desktop]
    end

    subgraph Server Layer
        ServerEntry[server.ts\nエントリポイント]
        StdioTransport[StdioServerTransport\nSDK提供]
    end

    subgraph Tools Layer
        TweetTools[tweets.ts\nsearch_tweets\nget_tweet]
        LikeTools[likes.ts\nsearch_likes\nget_likes]
        DmTools[dms.ts\nsearch_direct_messages\nget_dm_conversation]
        SocialTools[social.ts\nget_followers\nget_following]
        AccountTools[account.ts\nget_account_info]
        SummaryTools[summary.ts\nget_archive_summary]
    end

    subgraph Store Layer
        ArchiveStore[ArchiveStore\nインメモリデータ保持\nクエリインターフェース]
    end

    subgraph Parser Layer
        ArchiveParser[ArchiveParser\nJSファイル読み込み\nJSON変換]
    end

    subgraph Data
        ArchiveFiles[data/*.js\nXアーカイブファイル]
    end

    MCPClient -- stdio MCP protocol --> StdioTransport
    StdioTransport --> ServerEntry
    ServerEntry --> TweetTools
    ServerEntry --> LikeTools
    ServerEntry --> DmTools
    ServerEntry --> SocialTools
    ServerEntry --> AccountTools
    ServerEntry --> SummaryTools
    TweetTools --> ArchiveStore
    LikeTools --> ArchiveStore
    DmTools --> ArchiveStore
    SocialTools --> ArchiveStore
    AccountTools --> ArchiveStore
    SummaryTools --> ArchiveStore
    ArchiveStore -- 起動時のみ --> ArchiveParser
    ArchiveParser --> ArchiveFiles
```

**主要設計決定**:
- stdout には一切書き込まない（MCP stdio プロトコルと競合するため）。ログは全て stderr へ
- 起動時に全ファイルを非同期で並列読み込みし、完了後にサーバー接続を開始する
- ArchiveStore はイミュータブルな読み取り専用インターフェースを提供し、ツールハンドラーからの書き込みを防ぐ

### テクノロジースタック

| レイヤー | 選択 / バージョン | 役割 | 備考 |
|---------|-----------------|------|------|
| ランタイム | Node.js 20+ (LTS) | サーバー実行環境 | ES2022 対応、fs.promises サポート |
| 言語 | TypeScript 5.x | 型安全な実装 | strict: true, noImplicitAny: true |
| MCP通信 | @modelcontextprotocol/sdk 1.x | MCPプロトコル処理、ツール登録 | postinstall なし（要確認） |
| バリデーション | zod 3.x (SDKの依存と合わせる) | ツール入力スキーマ定義・検証 | postinstall なし |
| ファイルI/O | Node.js `fs.promises` | アーカイブJSファイル読み込み | 標準モジュール |
| パス操作 | Node.js `path` | パストラバーサル防止 | 標準モジュール |

---

## ファイル構造

```
x-archive-mcp/
├── src/
│   ├── types/
│   │   ├── archive.ts        # アーカイブデータ型（Tweet, Like, DM 等）
│   │   └── tools.ts          # ツール入力・出力型
│   ├── config.ts             # アーカイブパス設定（起動引数 / 環境変数）
│   ├── parser/
│   │   └── index.ts          # JSファイルパーサー（プレフィックス除去 + JSON.parse）
│   ├── store/
│   │   └── index.ts          # ArchiveStore（インメモリ保持・クエリインターフェース）
│   ├── tools/
│   │   ├── tweets.ts         # search_tweets, get_tweet ハンドラー
│   │   ├── likes.ts          # search_likes, get_likes ハンドラー
│   │   ├── dms.ts            # search_direct_messages, get_direct_message_conversation ハンドラー
│   │   ├── social.ts         # get_followers, get_following ハンドラー
│   │   ├── account.ts        # get_account_info ハンドラー
│   │   └── summary.ts        # get_archive_summary ハンドラー
│   └── server.ts             # MCPサーバーエントリポイント（ツール登録・起動）
├── package.json
├── package-lock.json         # コミット必須（exact version ロック）
└── tsconfig.json
```

---

## システムフロー

### 起動シーケンス

```mermaid
sequenceDiagram
    participant Node as Node.js プロセス
    participant Config as Config
    participant Parser as ArchiveParser
    participant Store as ArchiveStore
    participant Server as McpServer

    Node->>Config: アーカイブディレクトリパスを取得（引数/環境変数）
    Config-->>Node: archiveDir（存在検証済み）
    Node->>Parser: loadAllFiles(archiveDir)
    Parser->>Parser: data/*.js を並列読み込み
    Parser->>Parser: window.YTD プレフィックスを除去
    Parser->>Parser: JSON.parse（パート分割ファイルを結合）
    Parser-->>Store: ArchiveData（tweets Map, likes[], dms Map 等）
    Store->>Store: ArchiveSummary を事前計算（最古/最新ツイート日時, 件数）
    Store-->>Node: ready
    Node->>Server: registerTool × 11 種
    Node->>Server: connect(StdioServerTransport)
    Server-->>Node: 待機状態（stdioリッスン開始）
```

### ツール呼び出しフロー

```mermaid
sequenceDiagram
    participant Client as MCP Client
    participant Server as McpServer
    participant Tool as Tool Handler
    participant Store as ArchiveStore

    Client->>Server: tools/call search_tweets
    Server->>Tool: handler({ keyword, from_date, limit })
    Tool->>Tool: zod バリデーション
    Tool->>Store: searchTweets(params)
    Store->>Store: Array.filter + Map 参照
    Store-->>Tool: Tweet[]（上限適用済み）
    Tool-->>Server: content[{ type: text, text: JSON }]
    Server-->>Client: ToolResult
```

---

## 要件トレーサビリティ

| 要件 | 概要 | コンポーネント | インターフェース |
|------|------|--------------|----------------|
| 1.1–1.6 | アーカイブJS読み込み・パース | ArchiveParser, ArchiveStore | `loadAllFiles()`, `ArchiveData` |
| 2.1–2.6 | MCPサーバー基本機能・stdio | Server（McpServer, StdioServerTransport） | MCP tool registration API |
| 3.1–3.8 | ツイート検索・取得 | TweetTools, ArchiveStore | `searchTweets()`, `getTweet()` |
| 4.1–4.4 | いいね検索・取得 | LikeTools, ArchiveStore | `searchLikes()`, `getLikes()` |
| 5.1–5.6 | DM検索・取得 | DmTools, ArchiveStore | `searchDMs()`, `getDMConversation()` |
| 6.1–6.4 | フォロワー・フォロー情報 | SocialTools, ArchiveStore | `getFollowers()`, `getFollowing()` |
| 7.1–7.2 | アカウント情報取得 | AccountTools, ArchiveStore | `getAccountInfo()` |
| 8.1–8.3 | 統計サマリー | SummaryTools, ArchiveStore | `getArchiveSummary()` |
| 9.1–9.11 | 依存ライブラリセキュリティ | package.json, package-lock.json | — |
| 10.1–10.8 | 実行時コードセキュリティ | 全レイヤー（tsconfig, 型定義, Parser） | — |
| 11.1–11.4 | パフォーマンスと信頼性 | ArchiveStore, Server | — |

---

## コンポーネントとインターフェース

### コンポーネントサマリー

| コンポーネント | レイヤー | 意図 | 要件カバレッジ | 主要依存（優先度） | コントラクト |
|-------------|---------|------|------------|-----------------|-----------|
| ArchiveParser | Parser | JSファイル読み込み・JSON変換 | 1.1–1.6 | `fs.promises`, `path`（P0） | Service |
| ArchiveStore | Store | インメモリデータ保持・クエリ | 1.1–1.6, 3–8, 11.1–11.3 | ArchiveParser（P0） | Service, State |
| TweetTools | Tools | ツイート検索・取得ツール | 3.1–3.8 | ArchiveStore（P0）, zod（P0） | Service |
| LikeTools | Tools | いいね検索・取得ツール | 4.1–4.4 | ArchiveStore（P0）, zod（P0） | Service |
| DmTools | Tools | DM検索・取得ツール | 5.1–5.6 | ArchiveStore（P0）, zod（P0） | Service |
| SocialTools | Tools | フォロワー・フォロー情報 | 6.1–6.4 | ArchiveStore（P0）, zod（P0） | Service |
| AccountTools | Tools | アカウント情報取得 | 7.1–7.2 | ArchiveStore（P0）, zod（P0） | Service |
| SummaryTools | Tools | アーカイブサマリー | 8.1–8.3 | ArchiveStore（P0）, zod（P0） | Service |
| Server | Server | MCPサーバー起動・ツール登録 | 2.1–2.6 | @modelcontextprotocol/sdk（P0） | Service |
| Config | Config | アーカイブパス設定 | 1.4 | `process`, `path`（P0） | Service |

---

### Parser レイヤー

#### ArchiveParser

| フィールド | 詳細 |
|-----------|------|
| 意図 | アーカイブディレクトリの `data/*.js` ファイルを読み込み、`window.YTD.xxx.partN = [...]` 形式からJSONデータに変換する |
| 要件 | 1.1, 1.2, 1.3, 1.4, 1.5, 1.6 |

**責務と制約**
- アーカイブディレクトリのパス検証（存在確認・読み取り権限）を担う
- 各ファイルの先頭から最初の `[` を検索し、それ以降をJSONとして解析する
- 同一データ種別の複数パートファイルを結合して返す
- パストラバーサル防止: `path.resolve(archiveDir, filePath)` で正規化後、`archiveDir` のプレフィックスを持つことを検証する
- パース失敗ファイルはスキップし、stderr に警告ログを出力する

**依存関係**
- 外部: `fs.promises`（ファイル読み込み、P0）
- 外部: `path`（パス操作、P0）

**コントラクト**: Service [x]

##### サービスインターフェース

```typescript
interface ArchiveParserService {
  loadAllFiles(archiveDir: string): Promise<ArchiveData>;
}

type ParseResult<T> =
  | { ok: true; data: T[] }
  | { ok: false; error: string };

interface ArchiveParserService {
  parseFile<T>(filePath: string, archiveDir: string): Promise<ParseResult<T>>;
}
```

- 事前条件: `archiveDir` が存在し読み取り可能である
- 事後条件: `ArchiveData` の各フィールドに対応するデータが格納される。存在しないデータ種別は空配列/Mapとなる
- 不変条件: `filePath` は常に `archiveDir` 配下を指す。境界外パスは `ParseResult.error` として返す

**実装メモ**
- 統合: `fs.promises.readdir` でファイル一覧取得後、`Promise.all` で並列読み込み
- バリデーション: `path.resolve` + `startsWith(archiveDir)` でパストラバーサル検証
- リスク: 大容量ツイートファイルで一時メモリが増大する。`--max-old-space-size=2048` を推奨

---

### Store レイヤー

#### ArchiveStore

| フィールド | 詳細 |
|-----------|------|
| 意図 | 全アーカイブデータをインメモリで保持し、ツールハンドラーに型安全なクエリインターフェースを提供する |
| 要件 | 1.1–1.6, 3.1–3.8, 4.1–4.4, 5.1–5.6, 6.1–6.4, 7.1–7.2, 8.1–8.3, 11.1–11.3 |

**責務と制約**
- 全クエリメソッドは読み取り専用（データ変更インターフェースは持たない）
- ArchiveSummary は起動時に事前計算しキャッシュする（8.3 準拠）
- デフォルト上限 100 件、`limit` パラメータで最大 1000 件まで調整可（11.3 準拠）
- 検索は `Array.prototype.filter` によるメモリ内スキャン（外部ストレージ不使用）

**依存関係**
- 内向き: ArchiveParser（起動時のみ、P0）
- 外向き: ツールハンドラー各種（P0）

**コントラクト**: Service [x], State [x]

##### サービスインターフェース

```typescript
interface ArchiveStoreService {
  // ツイート
  searchTweets(params: SearchTweetsParams): readonly TweetEntity[];
  getTweet(tweetId: string): TweetEntity | undefined;

  // いいね
  searchLikes(params: SearchLikesParams): readonly LikeEntity[];
  getLikes(params: GetLikesParams): readonly LikeEntity[];

  // DM
  searchDMs(params: SearchDMsParams): readonly DMConversationEntity[];
  getDMConversation(conversationId: string): DMConversationEntity | undefined;

  // ソーシャル
  getFollowers(params: GetSocialParams): readonly string[];  // accountIds
  getFollowing(params: GetSocialParams): readonly string[];  // accountIds

  // アカウント
  getAccountInfo(): AccountEntity | undefined;

  // サマリー
  getArchiveSummary(): ArchiveSummary;
}

interface SearchTweetsParams {
  readonly keyword?: string;
  readonly fromDate?: string;  // ISO 8601
  readonly toDate?: string;    // ISO 8601
  readonly hasMedia?: boolean;
  readonly limit: number;      // 1–1000, default 100
}

interface SearchLikesParams {
  readonly keyword?: string;
  readonly limit: number;
}

interface GetLikesParams {
  readonly limit: number;
}

interface SearchDMsParams {
  readonly keyword?: string;
  readonly limit: number;
}

interface GetSocialParams {
  readonly limit: number;
}

interface ArchiveSummary {
  readonly tweetCount: number;
  readonly likeCount: number;
  readonly dmConversationCount: number;
  readonly followerCount: number;
  readonly followingCount: number;
  readonly oldestTweetAt: string | null;  // ISO 8601
  readonly newestTweetAt: string | null;  // ISO 8601
}
```

- 事前条件: `loadAllFiles()` の完了後にメソッドが呼び出される
- 事後条件: 検索結果は `limit` 件以内に制限される。`getTweet` / `getDMConversation` は存在しない場合 `undefined` を返す
- 不変条件: `ArchiveStore` が保持するデータは初期化後に変更されない（`readonly` / `Object.freeze` で保証）

##### State 管理

- 状態モデル: 起動時に `ArchiveData` として初期化され、以降は読み取り専用
- 永続化: なし（メモリ内のみ）
- 並行性: Node.js シングルスレッドのため排他制御は不要

**実装メモ**
- ツイートは `Map<string, TweetEntity>`（ID索引）で O(1) 参照を保証
- リスク: 大量データの Array.filter は O(n) のため、要件11.2（10万件3秒以内）を実装時に計測する

---

### Tools レイヤー

#### TweetTools

| フィールド | 詳細 |
|-----------|------|
| 意図 | `search_tweets`・`get_tweet` ツールのMCPハンドラーを実装する |
| 要件 | 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8 |

**依存関係**
- 外向き: ArchiveStore（P0）
- 外部: zod（入力スキーマ定義、P0）

**コントラクト**: Service [x]

##### サービスインターフェース（MCPツール定義）

```typescript
// search_tweets 入力スキーマ
const SearchTweetsSchema = z.object({
  keyword: z.string().optional(),
  from_date: z.string().optional(),
  to_date: z.string().optional(),
  has_media: z.boolean().optional(),
  limit: z.number().int().min(1).max(1000).default(100),
});

// get_tweet 入力スキーマ
const GetTweetSchema = z.object({
  tweet_id: z.string(),
});

// MCPツールレスポンス型（SDK準拠）
type ToolResponse = {
  content: Array<{ type: 'text'; text: string }>;
};
```

**実装メモ**
- zod バリデーション失敗時は MCP エラーレスポンスを返す（サーバープロセスは継続）
- ツイート本文・URL 等のデータをログに出力しない（10.6 準拠）
- `eval()` / `new Function()` は使用しない（10.1 準拠）

---

#### LikeTools / DmTools / SocialTools / AccountTools / SummaryTools

TweetTools と同じパターンを踏襲する（ArchiveStore の対応メソッドを呼び出し、zod でバリデーション、MCP レスポンスを返す）。各ツールの入力スキーマ・出力フォーマットは対応する `ArchiveStoreService` インターフェースに準拠する。

---

### Server レイヤー

#### Server（エントリポイント）

| フィールド | 詳細 |
|-----------|------|
| 意図 | Config からアーカイブパスを取得し、ArchiveParser でデータ読み込み後、McpServer に全ツールを登録して stdio 接続する |
| 要件 | 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 11.4 |

**依存関係**
- 外部: `@modelcontextprotocol/sdk`（McpServer, StdioServerTransport、P0）
- 内向き: Config, ArchiveParser, ArchiveStore, 全ツールハンドラー（P0）

**コントラクト**: Service [x]

##### サービスインターフェース

```typescript
// 起動シグネチャ（package.json bin から呼び出し）
async function main(): Promise<void>;

// ツール登録パターン（McpServer API 準拠）
server.registerTool(
  toolName: string,
  {
    description: string,
    inputSchema: ZodSchema,
  },
  handler: (input: unknown) => Promise<ToolResponse>
);
```

- 事前条件: Config にアーカイブディレクトリが設定されていること
- 事後条件: McpServer が stdio 経由でリクエストを受け付ける状態になる
- 不変条件: stdout への書き込みを行わない。全ログは stderr へ

**実装メモ**
- 統合: ArchiveParser の `loadAllFiles()` を `await` で待機後にサーバー接続を開始する
- リスク: 起動時のファイル読み込みに時間がかかる（大容量データ）。起動時間の目安を README に記載する
- `package.json` の `bin` フィールドでエントリポイントを登録し `npx` で実行可能にする

---

## データモデル

### ドメインモデル

```mermaid
erDiagram
    ArchiveData {
        Map tweets "string to TweetEntity"
        LikeEntity[] likes
        Map dmConversations "string to DMConversationEntity"
        string[] followers "accountIds"
        string[] following "accountIds"
        AccountEntity account
        ArchiveSummary summary
    }
    TweetEntity {
        string id
        string full_text
        string created_at
        boolean retweeted
        string in_reply_to_status_id_str
        TweetEntities entities
        string favorite_count
        string retweet_count
    }
    LikeEntity {
        string tweetId
        string fullText
        string expandedUrl
    }
    DMConversationEntity {
        string conversationId
        DMMessage[] messages
    }
    DMMessage {
        string id
        string senderId
        string text
        string createdAt
    }
    AccountEntity {
        string username
        string accountId
        string createdAt
        string accountDisplayName
        string createdVia
    }
    ArchiveData ||--o{ TweetEntity : "tweets"
    ArchiveData ||--o{ LikeEntity : "likes"
    ArchiveData ||--o{ DMConversationEntity : "dmConversations"
    ArchiveData ||--|| AccountEntity : "account"
```

### 論理データモデル

**ArchiveData**（ArchiveStore が保持するルートオブジェクト）:
- `tweets: ReadonlyMap<string, TweetEntity>` — ツイートID索引（O(1)参照）
- `likes: readonly LikeEntity[]` — いいね一覧（順序保持）
- `dmConversations: ReadonlyMap<string, DMConversationEntity>` — 会話ID索引
- `followers: readonly string[]` — フォロワーのアカウントIDリスト
- `following: readonly string[]` — フォロー中のアカウントIDリスト
- `account: AccountEntity | null` — アカウント情報（1件またはnull）

**TweetEntity**:
- `id` が主キー（`id_str` から取得）
- `created_at` を ISO 8601 に正規化して日付範囲フィルタリングに使用
- `entities.media` の存在有無で `has_media` フィルタを実現

### データコントラクト

MCPツールのレスポンスはすべて以下の形式に準拠する：

```typescript
// 成功時
{ content: [{ type: 'text', text: JSON.stringify(result) }] }

// 失敗時（Not Found 等）
{ content: [{ type: 'text', text: '{ "error": "..." }' }] }
```

---

## エラーハンドリング

### エラー戦略

- **フェイルファスト**: Config 検証・ArchiveParser で問題が発生した場合は起動時に即座にエラー終了（11.4 の例外を除く）
- **グレースフルデグラデーション**: 個別ファイルのパース失敗はスキップして警告ログを出力し、他ファイルの読み込みを継続（1.5 準拠）
- **ツール実行時**: 例外をキャッチして MCP エラーレスポンスを返す（サーバープロセスは継続、11.4 準拠）

### エラーカテゴリ

| カテゴリ | 発生箇所 | 対応 |
|---------|---------|------|
| 起動エラー（アーカイブDir不存在） | Config | `process.stderr.write` でメッセージ出力後 `process.exit(1)` |
| ファイルパースエラー | ArchiveParser | ファイルをスキップ・stderr 警告・他ファイル継続 |
| パストラバーサル試行 | ArchiveParser | `ParseResult.error` として返し、ツールはエラーレスポンスを返す |
| ツール入力バリデーション失敗 | Tool Handler | zod エラーを MCP エラーレスポンスに変換 |
| ツール実行時予期しない例外 | Tool Handler | スタックトレースを stderr へ出力、MCP エラーレスポンスを返す |

### モニタリング

- 全ログは `process.stderr` へ出力（stdout 禁止）
- 起動時: 読み込んだファイル数・レコード総数をログ（1.6 準拠）
- ツール呼び出し: ツール名・実行時間のみログ（データ内容・個人情報は含めない）

---

## テスト戦略

### ユニットテスト

- ArchiveParser: `window.YTD.xxx.partN = [...]` 形式のプレフィックス除去・JSON変換
- ArchiveParser: パストラバーサル入力（`../../etc`）を `ParseResult.error` として返すこと
- ArchiveStore: キーワード検索・日付範囲フィルタ・limit 制限が正しく動作すること
- ArchiveStore: 存在しないIDに対して `undefined` を返すこと
- ArchiveStore: 起動時に ArchiveSummary が正しく事前計算されること

### 統合テスト

- サーバー起動 → `tools/list` レスポンスに全11ツールが含まれること
- `search_tweets({ keyword: "test" })` が有効なMCPレスポンスを返すこと
- zod バリデーション失敗（型不正・範囲外）がエラーレスポンスとして返ること
- パーサーが存在しないディレクトリを指定された場合、適切にエラー終了すること

### パフォーマンステスト

- ArchiveStore 初期化（大容量データ読み込み）の所要時間を計測
- `searchTweets` の大規模データに対するキーワード検索が 3 秒以内に完了すること（11.2 準拠）
- `getArchiveSummary` が 1 秒以内に返ること（8.3 準拠）

---

## セキュリティ考慮事項

### 依存ライブラリ（サプライチェーン対策）

- `@modelcontextprotocol/sdk` と `zod` のみを `dependencies` に列挙（9.4 準拠）
- `typescript`・`@types/node` は `devDependencies`（9.5 準拠）
- `package.json` のバージョン指定は exact（`^` / `~` 不使用、9.7 準拠）
- `package-lock.json` をリポジトリにコミット（9.6 準拠）
- CI で `npm ci` を使用（9.8 準拠）
- `npm audit --audit-level=high` をCIで実行し、失敗した場合はビルドを停止（9.9 準拠）
- 依存追加前に `npm view <pkg> scripts` でpostinstallスクリプトの有無を確認（9.10 準拠）

### 実行時セキュリティ

- `eval()` / `new Function()` / 文字列引数 `setTimeout` / `setInterval` 禁止（10.1 準拠）
- TypeScript `strict: true`, `noImplicitAny: true` 必須（10.2, 10.3 準拠）
- ツール引数は zod スキーマでバリデーション（10.4 準拠）
- `path.resolve()` でパスを正規化後、アーカイブルートディレクトリ内であることを検証（10.5 準拠）
- ログに個人情報（メールアドレス・DM本文・ツイート本文）を含めない（10.6 準拠）
- アーカイブデータは `readonly` / `Object.freeze()` で不変化（10.8 準拠）

### プロトタイプ汚染防止

- ツール入力のオブジェクトキーとして直接 `__proto__` 等を使用しない（10.7 準拠）
- zod スキーマで入力を検証することで、想定外のキーがアーカイブデータ操作に使われることを防ぐ

---

## パフォーマンス・スケーラビリティ

- 起動時に全データをメモリに読み込む設計上、実行中のファイルI/Oは発生しない（11.1 準拠）
- 検索は Node.js ネイティブの `Array.prototype.filter` / `Map.get` によるインメモリ処理
- 大規模アーカイブデータでは Node.js デフォルトヒープで動作するが、`--max-old-space-size=2048` を起動オプションとして推奨する
- ツール呼び出しごとのデフォルト上限 100 件により、大量レスポンスによる MCPクライアント側の負荷増大を防ぐ（11.3 準拠）
