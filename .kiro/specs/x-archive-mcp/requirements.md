# 要件定義書

## はじめに

本プロジェクトは、X（旧Twitter）のデータエクスポート（アーカイブ）をMCP（Model Context Protocol）サーバーとして提供するシステムを構築する。X アーカイブは `window.YTD.xxx.partN = [...]` 形式のJavaScriptファイル群として構成されており、ツイート・いいね・DM・フォロワー情報など多様なデータを含む。MCPサーバーを通じてAIアシスタント（Claude等）がこれらのアーカイブデータを自然言語で検索・参照できるようにする。

## スコープ境界

- **対象範囲**: X アーカイブディレクトリのJSファイルをMCPツールとして公開する機能
- **対象外**: リアルタイムのX API連携、ツイートの投稿・削除、認証フロー、アーカイブファイル自体の変換・変更
- **隣接システムへの期待**: MCPプロトコルに対応したAIアシスタント（例: Claude Desktop）から利用されることを前提とする

## 要件

### 要件 1: X アーカイブデータの読み込みとパース

**目的:** アーカイブ利用者として、X のエクスポートデータをMCPサーバー起動時に自動的に読み込み、検索可能な状態にしたい。そうすることで、毎回ファイルを手動で確認する手間なくAIアシスタントと過去のデータを活用できる。

#### 受け入れ基準
1. When MCPサーバーが起動したとき、the X Archive MCPサーバー shall 指定されたアーカイブディレクトリ内の `data/*.js` ファイルをすべて検出・読み込む
2. When `window.YTD.xxx.partN = [...]` 形式のJSファイルを読み込んだとき、the X Archive MCPサーバー shall JavaScriptの変数代入を除去してJSONとしてパースし、データをメモリ上に保持する
3. When 複数パートに分割されたデータファイル（例: tweets.js, tweets-part1.js）が存在するとき、the X Archive MCPサーバー shall すべてのパートを結合して一つのデータセットとして扱う
4. If アーカイブディレクトリのパスが存在しないまたは読み取り不可のとき、the X Archive MCPサーバー shall 起動時にエラーメッセージをログに出力して終了する
5. If 個別のJSファイルのパースに失敗したとき、the X Archive MCPサーバー shall そのファイルをスキップし、警告ログを出力したうえで他のファイルの読み込みを継続する
6. The X Archive MCPサーバー shall 起動時に読み込んだデータファイル数とレコード総数をログに出力する

---

### 要件 2: MCPサーバーとしての基本機能

**目的:** システム管理者として、MCPプロトコルに準拠したサーバーとしてX アーカイブMCPを動作させたい。そうすることで、Claude DesktopなどのMCP対応クライアントから設定なしで接続できる。

#### 受け入れ基準
1. The X Archive MCPサーバー shall stdio（標準入出力）トランスポートを使用してMCPプロトコル通信を処理する
2. When MCPクライアントから `initialize` リクエストを受信したとき、the X Archive MCPサーバー shall サーバー名・バージョン・提供するツール一覧を含む応答を返す
3. When MCPクライアントから `tools/list` リクエストを受信したとき、the X Archive MCPサーバー shall すべての利用可能ツールの名前・説明・入力スキーマ（JSON Schema形式）を返す
4. When MCPクライアントから `tools/call` リクエストを受信したとき、the X Archive MCPサーバー shall 対象ツールを実行し結果をMCP仕様のレスポンス形式で返す
5. If 存在しないツール名が指定されたとき、the X Archive MCPサーバー shall MCPエラーレスポンス（method not found）を返す
6. The X Archive MCPサーバー shall npxまたはnodeコマンドで起動できるように `package.json` の `bin` フィールドを設定する

---

### 要件 3: ツイート検索・取得ツール

**目的:** アーカイブ利用者として、過去のツイートをキーワード・日付・メディアの有無などの条件で検索・取得したい。そうすることで、AIアシスタントを通じて自分の過去の投稿を分析・振り返ることができる。

#### 受け入れ基準
1. When `search_tweets` ツールがキーワードを引数に呼び出されたとき、the X Archive MCPサーバー shall ツイート本文（`full_text`）にキーワードを含むツイートをすべて返す
2. When `search_tweets` ツールに日付範囲（`from_date`, `to_date`）が指定されたとき、the X Archive MCPサーバー shall その期間内に投稿されたツイートのみをフィルタリングして返す
3. When `search_tweets` ツールに `limit` パラメータが指定されたとき、the X Archive MCPサーバー shall 最新のツイートを優先して指定件数以内に結果を絞り込む
4. When `get_tweet` ツールにツイートIDが指定されたとき、the X Archive MCPサーバー shall そのIDに対応するツイートの全フィールドを返す
5. If 指定したツイートIDが存在しないとき、the X Archive MCPサーバー shall ツイートが見つからない旨のメッセージを返す
6. The X Archive MCPサーバー shall 各ツイートのレスポンスにID・本文・投稿日時・リプライ先ID・メディア情報（添付有無）・エンゲージメント数を含める
7. Where リツイートまたは引用ツイートが含まれる場合、the X Archive MCPサーバー shall 元ツイートの情報も含めて返す
8. When `search_tweets` ツールに `has_media` フラグが指定されたとき、the X Archive MCPサーバー shall メディア（画像・動画）が添付されているツイートのみを返す

---

### 要件 4: いいね情報の取得ツール

**目的:** アーカイブ利用者として、過去にいいねしたツイートの一覧を検索・取得したい。そうすることで、気に入ったコンテンツを振り返ることができる。

#### 受け入れ基準
1. When `search_likes` ツールがキーワードを引数に呼び出されたとき、the X Archive MCPサーバー shall いいねしたツイートの本文（`fullText`）にキーワードを含む項目を返す
2. When `get_likes` ツールが呼び出されたとき、the X Archive MCPサーバー shall いいね済みツイートのID・本文・拡張URL情報を含む一覧を返す
3. When `get_likes` ツールに `limit` パラメータが指定されたとき、the X Archive MCPサーバー shall 指定件数以内に結果を絞り込む
4. The X Archive MCPサーバー shall いいねデータのレスポンスにtweetId・fullText・expandedUrlを含める

---

### 要件 5: ダイレクトメッセージの検索・取得ツール

**目的:** アーカイブ利用者として、過去のダイレクトメッセージをキーワードや会話IDで検索・取得したい。そうすることで、重要なやり取りをAIアシスタントと共に振り返ることができる。

#### 受け入れ基準
1. When `search_direct_messages` ツールがキーワードを引数に呼び出されたとき、the X Archive MCPサーバー shall 1対1DM・グループDMの両方からメッセージ本文にキーワードを含む会話を検索して返す
2. When `get_direct_message_conversation` ツールに会話IDが指定されたとき、the X Archive MCPサーバー shall その会話の全メッセージを時系列順で返す
3. The X Archive MCPサーバー shall DMレスポンスに会話ID・送信者ID・メッセージ本文・送信日時を含める
4. Where グループDMが含まれる場合、the X Archive MCPサーバー shall グループ名（設定されている場合）と参加者IDリストも含める
5. If 指定した会話IDが存在しないとき、the X Archive MCPサーバー shall 会話が見つからない旨のメッセージを返す
6. When `search_direct_messages` ツールに `limit` パラメータが指定されたとき、the X Archive MCPサーバー shall 指定件数以内に結果を絞り込む

---

### 要件 6: フォロワー・フォロー情報の取得ツール

**目的:** アーカイブ利用者として、フォロワーとフォロー中のユーザーリストを取得したい。そうすることで、自分のXネットワークをAIアシスタントと分析できる。

#### 受け入れ基準
1. When `get_followers` ツールが呼び出されたとき、the X Archive MCPサーバー shall フォロワーのユーザーIDリストを返す
2. When `get_following` ツールが呼び出されたとき、the X Archive MCPサーバー shall フォロー中のユーザーIDリストを返す
3. The X Archive MCPサーバー shall フォロワー数・フォロー数の合計をレスポンスに含める
4. When `get_followers` または `get_following` ツールに `limit` パラメータが指定されたとき、the X Archive MCPサーバー shall 指定件数以内に結果を絞り込む

---

### 要件 7: アカウント情報の取得ツール

**目的:** アーカイブ利用者として、自分のXアカウントの基本情報を取得したい。そうすることで、AIアシスタントがユーザーのコンテキストを理解した上でアーカイブデータを分析できる。

#### 受け入れ基準
1. When `get_account_info` ツールが呼び出されたとき、the X Archive MCPサーバー shall アカウント情報（ユーザー名・表示名・メールアドレス・作成日時・作成クライアント）を返す
2. The X Archive MCPサーバー shall メールアドレスなど個人情報を含むフィールドはレスポンスに含めるが、その旨を明示する

---

### 要件 8: 統計・サマリー情報の取得ツール

**目的:** アーカイブ利用者として、アーカイブ全体の統計情報を一括で取得したい。そうすることで、自分のX利用状況をAIアシスタントと俯瞰的に把握できる。

#### 受け入れ基準
1. When `get_archive_summary` ツールが呼び出されたとき、the X Archive MCPサーバー shall アーカイブに含まれるデータ種別ごとのレコード数（ツイート数・いいね数・DM会話数・フォロワー数・フォロー数など）を返す
2. When `get_archive_summary` ツールが呼び出されたとき、the X Archive MCPサーバー shall アーカイブのデータ期間（最古・最新のツイート日時）を含める
3. The X Archive MCPサーバー shall `get_archive_summary` の応答時間が1秒以内になるよう、起動時にサマリーを事前計算してキャッシュする

---

### 要件 9: 依存ライブラリのセキュリティと最小化（サプライチェーン攻撃対策）

**目的:** 開発者として、脆弱性のある外部ライブラリへの依存を最小化し、サプライチェーン攻撃のリスクを抑えたい。そうすることで、悪意あるnpmパッケージや既知CVEによる侵害を防止できる。

#### 受け入れ基準
1. The X Archive MCPサーバー shall HTTPクライアント（axios等）やDOM操作ライブラリなど、アーカイブデータ処理に不要な外部ライブラリを依存関係に含めない
2. The X Archive MCPサーバー shall ファイル読み込み・パス操作はNode.js標準モジュール（`fs`、`path`等）を優先して使用する
3. When 外部ライブラリを採用する場合、the X Archive MCPサーバー shall そのライブラリが活発にメンテナンスされており、既知の重大な脆弱性（CVSS スコア 7.0 以上）が未修正でないことを確認する
4. The X Archive MCPサーバー shall `package.json` の依存関係（`dependencies`）を必要最小限に絞り、MCPプロトコル実装ライブラリ（`@modelcontextprotocol/sdk`等）以外の追加を原則行わない
5. When 開発・ビルド時にのみ必要なライブラリは、the X Archive MCPサーバー shall `devDependencies` に分類し、本番バンドルに含めない
6. The X Archive MCPサーバー shall `package-lock.json` をリポジトリにコミットし、依存関係のバージョンをロックする
7. The X Archive MCPサーバー shall `package.json` の依存バージョン指定に `^`（キャレット）や `~`（チルダ）を使用せず、正確なバージョン（exact version）を固定する
8. When CI/CD環境でインストールを実行する場合、the X Archive MCPサーバー shall `npm install` ではなく `npm ci` を使用してロックファイルから厳密にインストールする
9. The X Archive MCPサーバー shall `npm audit` を定期的に実行し、重大度 high 以上の脆弱性が検出された場合はビルドを失敗させる
10. The X Archive MCPサーバー shall `postinstall` 等のライフサイクルスクリプトを持つパッケージ・ライブラリを一切採用しない（`--ignore-scripts` による回避も認めない）
11. The X Archive MCPサーバー shall 採用するパッケージの推移的依存（transitive dependencies）の数が著しく多い場合、代替手段（標準モジュール等）を優先して検討する

---

### 要件 10: 実行時コードセキュリティと入力バリデーション

**目的:** 開発者として、実行時の危険なJavaScript/TypeScriptパターンを排除し、外部からの入力を安全に処理したい。そうすることで、コードインジェクションやパストラバーサルなどの実行時攻撃を防止できる。

#### 受け入れ基準
1. The X Archive MCPサーバー shall `eval()`・`new Function()`・文字列を引数にとる `setTimeout(string)`・`setInterval(string)` を使用しない
2. The X Archive MCPサーバー shall TypeScriptの `tsconfig.json` で `"strict": true` を有効にし、型安全性を強制する
3. The X Archive MCPサーバー shall TypeScriptの `any` 型の使用を原則禁止し、`tsconfig.json` で `"noImplicitAny": true` を設定する
4. When MCPクライアントからツール引数を受け取ったとき、the X Archive MCPサーバー shall JSON Schemaに基づく型・形式バリデーションを実施し、不正な入力をエラーとして返す
5. When アーカイブディレクトリ外のパスを指定するような入力（パストラバーサル、例: `../../etc/passwd`）がツール引数に含まれる場合、the X Archive MCPサーバー shall パスを正規化（`path.resolve`）した後にアーカイブルートディレクトリ内であることを検証し、範囲外アクセスを拒否する
6. The X Archive MCPサーバー shall ログ出力にメールアドレス・DMの本文・アクセストークン等の個人情報・機密情報を含めない
7. The X Archive MCPサーバー shall プロトタイプ汚染（prototype pollution）を防ぐため、ユーザー入力をオブジェクトのキーとして直接使用する際は `Object.create(null)` またはキー検証を行う
8. The X Archive MCPサーバー shall `Object.freeze()` またはTypeScriptの `readonly` 修飾子を用いて、起動時に読み込んだアーカイブデータが実行中に改変されないようにする

---

### 要件 11: パフォーマンスと信頼性

**目的:** アーカイブ利用者として、大量のツイートデータ（数万件以上）が存在する場合でも、MCPツールの応答が実用的な速度で返ってきてほしい。そうすることで、ストレスなくAIアシスタントとアーカイブを活用できる。

#### 受け入れ基準
1. The X Archive MCPサーバー shall 全データをサーバー起動時にメモリに読み込み、ツール呼び出しごとのファイルI/Oを発生させない
2. When `search_tweets` ツールが呼び出されたとき、the X Archive MCPサーバー shall 10万件のツイートに対して3秒以内に結果を返す
3. When ツール呼び出しの結果が大量（1000件超）になる場合、the X Archive MCPサーバー shall デフォルトで最大100件に制限し、`limit` パラメータで上限を調整可能にする
4. If ツール実行中に予期しない例外が発生したとき、the X Archive MCPサーバー shall スタックトレースをログに記録しつつ、MCPエラーレスポンスをクライアントに返してサーバープロセスは継続動作する
