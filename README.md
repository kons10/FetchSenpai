
# FetchSenpai

Cloudflare Workers 上で動く、依存なし・単一ファイルの軽量 MCP（Model Context Protocol）サーバーです。
Web ページの取得、GitHub ファイルの読み取り、Yahoo! リアルタイム検索、日本郵便の荷物追跡の 4 つのツールを JSON-RPC 2.0（HTTP POST）で提供します。

## 特徴

- **ゼロ依存・単一ファイル構成**: `src/index.js` だけで完結するため、ビルド設定や `node_modules` が不要
- **文字数スライス対応**: すべてのツールで長文出力を切り詰めて返却（既定 30,000 文字）し、省略時は続きの位置を案内
- **CORS 対応**: `OPTIONS` プリフライトおよび `Access-Control-Allow-Origin: *` を返却

## 提供ツール

サーバー情報: `cf-fetch-mcp` / `v1.3.0`（`protocolVersion`: `2024-11-05`）

### 1. `fetch_url`

指定した URL の Web ページやテキストを取得します。

| パラメーター | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| `url` | `string` | はい | 取得対象の URL |
| `max_length` | `number` | いいえ | 最大取得文字数（既定: `30000`） |
| `start_index` | `number` | いいえ | 取得開始位置（既定: `0`） |

### 2. `fetch_github_file`

`raw.githubusercontent.com` 経由で GitHub リポジトリ内のファイル（`README.md` や `llms.txt` など）を取得します。

| パラメーター | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| `owner` | `string` | はい | ユーザー名または組織名 |
| `repo` | `string` | はい | リポジトリ名 |
| `path` | `string` | はい | ファイルパス |
| `branch` | `string` | いいえ | ブランチ名（既定: `main`） |
| `max_length` | `number` | いいえ | 最大取得文字数（既定: `30000`） |
| `start_index` | `number` | いいえ | 取得開始位置（既定: `0`） |

### 3. `search_yahoo_realtime`

Yahoo! リアルタイム検索 API を利用して、X（旧 Twitter）の投稿・画像・動画を検索します。
取得結果は整形済みの JSON（`{ count, entries }`）として返ります（JSON 解析に失敗した場合は生テキスト）。

| パラメーター | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| `query` | `string` | はい | 検索語句（`OR`、`-除外`、`ID:ユーザー`、`#タグ`、`URL:ドメイン` などに対応） |
| `popular` | `boolean` | いいえ | `true` で人気順（既定は新着順） |
| `results` | `number` | いいえ | 取得件数（`1`〜`40`、既定: `20`） |
| `mtype` | `string` | いいえ | メディア種別の絞り込み（`image` または `video`） |
| `start` | `number` | いいえ | 取得開始位置（1 始まり、最大 `10000`） |
| `oldest_tweet_id` | `string` | いいえ | 過去投稿取得用のカーソル ID |
| `since` | `number` | いいえ | 指定した Unix 秒以降の投稿のみ取得 |
| `until` | `number` | いいえ | 指定した Unix 秒以前の投稿のみ取得 |
| `max_length` | `number` | いいえ | 最大取得文字数（既定: `30000`） |
| `start_index` | `number` | いいえ | 取得開始位置（既定: `0`） |

抽出される主なフィールド: `id`、`url`、`createdAt`、`body`、`name`、`screenName`、`likesCount`、`rtCount`、`media`（`type`、`url`、`duration`）

### 4. `track_japanpost`

日本郵便の追跡番号を指定して配送状況を取得します。
レスポンス内のすべての `<table>` 要素を抽出し、`\n\n--- NEXT TABLE ---\n\n` で連結して返します。

| パラメーター | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| `tracking_number` | `string` | はい | 追跡番号（例: `LZ509998335TW`） |
| `locale` | `string` | いいえ | 応答言語（`ja` または `en` のみ対応、既定: `ja`） |

※ `ja` / `en` 以外を指定した場合は JSON-RPC エラー（`-32602`）を返します。

## デプロイ

[Wrangler](https://developers.cloudflare.com/workers/wrangler/) などを使って Cloudflare Workers へデプロイできます。

```bash
npx wrangler deploy

```

ローカルで動作確認する場合は以下を実行します。

```bash
npx wrangler dev

```

## プロトコル仕様・動作確認

* 受付メソッド: `POST`（それ以外は `405 Method Not Allowed`）
* 通知リクエスト（`id` が `null` または未指定）: `202 Accepted`
* 対応 JSON-RPC メソッド: `initialize`、`tools/list`、`tools/call`

```bash
# ツール一覧を取得する例
curl -X POST https://<your-worker-url> \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

```

## ライセンス

[Apache License 2.0](https://www.google.com/search?q=APACHELICENSE2)
