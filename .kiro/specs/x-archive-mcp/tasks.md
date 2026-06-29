# 実装計画

## タスク一覧

- [ ] 1. Foundation: プロジェクト基盤の構築
- [x] 1.1 パッケージ構成とTypeScript環境の構築
  - `package.json` を作成し、`@modelcontextprotocol/sdk` と `zod` を本番依存として追加する（バージョンは `^` / `~` を使わず exact 固定）
  - `typescript`・`@types/node` を devDependencies として追加し、`npm install --save-exact` で `package-lock.json` を生成してコミット対象に含める
  - 採用する各パッケージについて `npm view <pkg> scripts` を実行し、postinstall スクリプトが存在しないことを確認する
  - `tsconfig.json` を作成し、`strict: true`、`noImplicitAny: true`、`noUncheckedIndexedAccess: true`、`target: ES2022`、`outDir: dist` を設定する
  - `npm audit --audit-level=high` を実行し、high 以上の脆弱性がゼロであることを確認する
  - `npx tsc --noEmit` が型エラーなしで完了することが確認できれば完了
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 10.2, 10.3_

- [x] 1.2 アーカイブデータ型の定義
  - ツイート・いいね・DM・アカウント・フォロワー等のアーカイブデータ型をすべて `readonly` 修飾子付きで定義する
  - ArchiveStore が提供するクエリパラメータ型（SearchTweetsParams・SearchLikesParams・SearchDMsParams 等）および ArchiveSummary 型を定義する
  - ツールレスポンスの MCP 準拠型を定義し、`any` 型を一切使用しないことを `npx tsc --noEmit` で確認できれば完了
  - _Requirements: 1.2, 7.1, 10.3, 10.8_

- [x] 1.3 起動設定モジュールの実装
  - コマンドライン引数または環境変数（`ARCHIVE_DIR`）からアーカイブディレクトリパスを取得し、`path.resolve` で絶対パスに変換するモジュールを実装する
  - 指定パスが存在しないまたは読み取り不可の場合、エラーメッセージを stderr に出力して `process.exit(1)` で終了する
  - 存在するディレクトリを指定した場合にパスが返り、存在しないパスで `process.exit(1)` が呼ばれることが確認できれば完了
  - _Requirements: 1.4, 2.6_

---

- [x] 2. アーカイブパーサーの実装
- [x] 2.1 JSプレフィックス除去とJSON変換
  - `fs.promises.readFile` でファイルを読み込み、先頭から最初の `[` の位置を検出して以降を JSON 文字列として `JSON.parse` に渡すロジックを実装する
  - ファイルパスを `path.resolve` で正規化後、アーカイブディレクトリのプレフィックスを持つことを検証し、境界外パスへのアクセスをエラーとして返す（パストラバーサル防止）
  - `JSON.parse` が失敗した場合は、そのファイルをスキップし警告を stderr に出力して `ParseResult.error` を返す
  - 正常なアーカイブ JS ファイルと境界外パスの両方に対して `parseFile()` が期待通りに動作することが確認できれば完了
  - _Requirements: 1.1, 1.2, 1.5, 9.2, 10.5_
  - _Boundary: ArchiveParser_

- [x] 2.2 全ファイル並列読み込みとマルチパート結合
  - `fs.promises.readdir` でアーカイブ `data/` ディレクトリのファイル一覧を取得し、`Promise.all` で全 `.js` ファイルを並列に読み込む
  - 同一データ種別の複数パートファイル（例: `tweets.js`・`tweets-part1.js`）を検出し、配列を結合して一つのデータセットとして扱う
  - 読み込み完了後に、読み込んだファイル数とデータ種別ごとのレコード総数を stderr に出力する
  - アーカイブディレクトリを指定して `loadAllFiles()` を実行すると全ファイルが読み込まれ、件数ログが stderr に出力されることが確認できれば完了
  - _Requirements: 1.1, 1.3, 1.6_
  - _Boundary: ArchiveParser_

---

- [x] 3. インメモリストアの実装
- [x] 3.1 データ保持構造の初期化とサマリー事前計算
  - ArchiveParser の出力を受け取り、ツイートを `Map<string, TweetEntity>`（ID索引）で保持し、他データは `readonly` 配列・Map で保持するストアを実装する
  - `Object.freeze` または TypeScript `readonly` 修飾子によりストア内のデータが実行中に変更されないことを保証する
  - 起動時に ArchiveSummary（データ種別ごとの件数・最古/最新ツイート日時）を事前計算してキャッシュし、`getArchiveSummary()` を呼び出したときに 1 秒以内に返ることを確認する
  - ストア初期化後に `getArchiveSummary()` が件数と日時を含む正しい値を返すことが確認できれば完了
  - _Requirements: 1.1, 1.6, 8.1, 8.2, 8.3, 10.8, 11.1_
  - _Boundary: ArchiveStore_

- [x] 3.2 ツイート検索・取得クエリメソッド
  - キーワード（`full_text` に含まれる）・日付範囲（`from_date` / `to_date`）・メディア有無（`has_media`）の各条件を組み合わせて `Array.prototype.filter` でツイートを絞り込む `searchTweets` を実装する
  - 結果を投稿日時の降順に並べ `limit` 件に切り詰めて返す。デフォルト上限は 100 件、最大 1000 件
  - ツイート ID を受け取り対応するツイートを返す `getTweet` を実装し、存在しない場合は `undefined` を返す
  - 大規模データ（10万件以上）に対してキーワード検索が 3 秒以内に完了することが確認できれば完了
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 11.2, 11.3_
  - _Boundary: ArchiveStore_

- [x] 3.3 いいね・DM・ソーシャル・アカウントクエリメソッド
  - いいね検索（`searchLikes`）・いいね一覧取得（`getLikes`）を実装する。`fullText` へのキーワード検索と limit 制限を含む
  - DM 検索（`searchDMs`）・会話取得（`getDMConversation`）を実装する。1対1 DM とグループ DM の両方を対象とし、会話 ID が存在しない場合は `undefined` を返す
  - フォロワー一覧（`getFollowers`）・フォロー中一覧（`getFollowing`）を実装し、それぞれアカウント ID のリストと合計件数を返す
  - `getAccountInfo` を実装し、アカウント情報が存在する場合は `AccountEntity` を、存在しない場合は `undefined` を返す
  - 各クエリメソッドがサンプルデータに対して期待する結果を返し、limit が正しく機能することが確認できれば完了
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4, 7.1, 7.2_
  - _Boundary: ArchiveStore_

---

- [x] 4. Core: ツールハンドラーの実装
- [x] 4.1 ツイートツール（search_tweets / get_tweet）
  - `search_tweets` ツールの zod 入力スキーマ（keyword・from_date・to_date・has_media・limit）を定義し、ArchiveStore の `searchTweets` を呼び出してMCP レスポンス形式（`content[{ type: "text", text: JSON }]`）で返すハンドラーを実装する
  - `get_tweet` ツールの zod 入力スキーマ（tweet_id）を定義し、`getTweet` 結果をMCPレスポンスとして返す。ツイートが存在しない場合はエラーメッセージを返す
  - ツイート本文・URL 等のデータ内容をログに出力しないことを実装内で保証する
  - zod バリデーション失敗時（型不正・範囲外 limit 等）にMCPエラーレスポンスが返ることが確認できれば完了
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 10.4, 10.6_
  - _Boundary: TweetTools_

- [x] 4.2 (P) いいねツール（search_likes / get_likes）
  - `search_likes` と `get_likes` の zod 入力スキーマを定義し、ArchiveStore の対応クエリを呼び出すハンドラーを実装する
  - レスポンスに tweetId・fullText・expandedUrl を含め、limit が正しく機能することを確認できれば完了
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 10.4_
  - _Boundary: LikeTools_

- [x] 4.3 (P) DMツール（search_direct_messages / get_direct_message_conversation）
  - `search_direct_messages` の zod 入力スキーマ（keyword・limit）を定義し、1対1 DM とグループ DM を横断して検索するハンドラーを実装する
  - `get_direct_message_conversation` の zod 入力スキーマ（conversation_id）を定義し、会話の全メッセージを時系列順で返す。存在しない場合はエラーメッセージを返す
  - グループ DM の場合はグループ名（設定されている場合）と参加者 ID リストをレスポンスに含め、会話 ID が存在しない場合にエラーメッセージが返ることが確認できれば完了
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 10.4_
  - _Boundary: DmTools_

- [x] 4.4 (P) ソーシャル・アカウント・サマリーツール
  - `get_followers`・`get_following` の zod 入力スキーマ（limit）を定義し、アカウント ID リストと合計件数を返すハンドラーを実装する
  - `get_account_info` の zod 入力スキーマ（引数なし）を定義し、アカウント情報（ユーザー名・表示名・作成日時・作成クライアント）を返すハンドラーを実装する。メールアドレスを含む場合は個人情報である旨を明示する
  - `get_archive_summary` の zod 入力スキーマ（引数なし）を定義し、事前計算済みの ArchiveSummary を 1 秒以内に返すハンドラーを実装する
  - 4ツールすべてが正しい MCP レスポンス形式を返し、各ツールの zod スキーマが不正な引数を拒否することが確認できれば完了
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 7.1, 7.2, 8.1, 8.2, 8.3, 10.4_
  - _Boundary: SocialTools, AccountTools, SummaryTools_

---

- [x] 5. MCPサーバー統合
- [x] 5.1 エントリポイントの実装
  - `src/server.ts` に `main()` 関数を実装し、Config モジュールからアーカイブパスを取得して ArchiveParser でデータを `await` 読み込みし、ArchiveStore を初期化する
  - `package.json` の `bin` フィールドにエントリポイントを登録し、ビルド後に `node dist/server.js` または `npx` で起動できることを確認する
  - 起動から ArchiveStore の初期化完了までを stderr にログ出力し、全データ読み込み後にサーバー接続待機に入ることが確認できれば完了
  - _Requirements: 1.4, 2.6, 1.6_
  - _Boundary: Server, Config_

- [x] 5.2 全ツール登録とstdio接続
  - `McpServer` インスタンスを生成し、ツールハンドラー（Task 4.1〜4.4）で実装した全 11 ツールを `server.registerTool()` で登録する
  - `StdioServerTransport` を生成して `server.connect()` で接続し、MCP クライアントからのリクエスト受け付けを開始する
  - ツール実行中に予期しない例外が発生した場合は、スタックトレースを stderr に出力しつつ MCP エラーレスポンスを返してサーバープロセスが継続動作することを保証する
  - stdout への書き込みが一切行われず、`tools/list` リクエストに対して全 11 ツールの定義が返ることが確認できれば完了
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 10.6, 11.4_
  - _Boundary: Server_

---

- [x] 6. テストとセキュリティ検証
- [x] 6.1 (P) ArchiveParser・Configユニットテスト
  - `window.YTD.xxx.partN = [...]` プレフィックス除去と JSON パースが正しく動作することを検証するテストを実装する
  - `../../etc/passwd` 等のパストラバーサル入力に対して `ParseResult.error` が返ることを検証する
  - 存在しないアーカイブディレクトリを Config に指定した場合に `process.exit(1)` が呼ばれることを検証する
  - 全テストケースがパスすることが確認できれば完了
  - _Requirements: 1.4, 1.5, 10.5_
  - _Boundary: ArchiveParser, Config_

- [x] 6.2 (P) ArchiveStoreユニットテスト
  - キーワード検索・日付範囲フィルタ・`has_media` フィルタ・`limit` 切り詰めが `searchTweets` で正しく機能することを検証するテストを実装する
  - 存在しないツイート ID に対して `getTweet` が `undefined` を返すことを検証する
  - `getArchiveSummary` が起動時に事前計算されたサマリーを正しく返すことを検証する
  - 全テストケースがパスすることが確認できれば完了
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 5.5, 6.1, 6.2, 8.1, 8.2, 8.3, 11.3_
  - _Boundary: ArchiveStore_

- [x] 6.3 MCPサーバー統合テスト
  - サーバーを起動して `initialize` リクエストを送信し、サーバー名・バージョン・ツール一覧を含む応答が返ることを検証する
  - `tools/list` リクエストに対して全 11 ツールの名前・説明・入力スキーマが返ることを検証する
  - `tools/call search_tweets` に有効な引数を渡して正しい MCP レスポンス形式（`content[{ type: "text", text: "..." }]`）が返ることを検証する
  - 存在しないツール名を指定した場合に MCP エラーレスポンスが返ることを検証する
  - 全テストケースがパスすることが確認できれば完了
  - _Depends: 5.2_
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 11.4_

- [x] 6.4 パフォーマンス計測
  - 実際のアーカイブデータ（大規模ツイートデータ）を使用して `searchTweets` のキーワード検索実行時間を計測し、3 秒以内に完了することを確認する
  - `getArchiveSummary` の応答時間を計測し、1 秒以内に完了することを確認する
  - 計測結果を stderr ログとして出力し、両方の計測値が要件を満たすことが確認できれば完了
  - _Depends: 5.2_
  - _Requirements: 8.3, 11.2, 11.3_

- [x] 6.5 セキュリティ検証
  - `npm audit --audit-level=high` を実行し、high 以上の脆弱性がゼロであることを確認する
  - 全依存パッケージ（`@modelcontextprotocol/sdk`・`zod`・`typescript`・`@types/node`）に対して `npm view <pkg> scripts` を実行し、postinstall スクリプトが存在しないことを確認する
  - `package.json` の全依存バージョン指定が exact（`^` / `~` 不使用）であることを目視確認する
  - `eval()`・`new Function()` のソースコード検索（`grep -r "eval\|new Function"` 等）を実施し、使用箇所がゼロであることを確認する
  - 上記すべての確認が完了し、問題がゼロであることが確認できれば完了
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 10.1, 10.2, 10.3_
