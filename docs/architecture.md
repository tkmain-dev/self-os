# システムアーキテクチャ

## システム概要

「手帳（Techo）」は、個人の日々のスケジュール、習慣、日記、目標、ウィッシュリストを管理するためのデジタル手帳アプリケーションです。

## システム構成図

```
┌─────────────────┐      proxy /api      ┌──────────────────┐
│   Vite (5173)   │ ──────────────────▶  │  Express (3001)  │
│   React SPA     │                      │  REST API        │
│   Tailwind CSS  │                      │  better-sqlite3  │
└─────────────────┘                      └──────┬───────────┘
                                                │
                                         ┌──────▼───────────┐
                                         │  SQLite (DELETE)  │
                                         │  data/techo.db   │
                                         └──────────────────┘
```

- **フロントエンド**: Vite 7 で React 19 + TypeScript をビルド・配信（ポート 5173）
- **バックエンド**: Express 5 で REST API を提供（ポート 3001）
- **DB**: SQLite をファイルベースで利用。DELETE モード（GCSFuse互換）
- **プロキシ**: 開発時は Vite の proxy 設定で `/api` を Express へ転送

## 技術スタック

### フロントエンド
- **React 19** — UI フレームワーク
- **TypeScript 5.9** — 型安全性
- **Vite 7** — ビルドツール・開発サーバー（HMR 対応）
- **React Router v7** — クライアントサイドルーティング
- **Tailwind CSS 4** — ユーティリティファーストスタイリング
- **BlockNote** — Notion 風リッチテキストエディタ（日記機能）
- **Mantine** — BlockNote 用 UI コンポーネント

### バックエンド
- **Express 5** — Web サーバー
- **TypeScript** — 型安全性（tsx で直接実行）
- **better-sqlite3** — 同期的 SQLite ドライバ
- **cors** — クロスオリジンリソース共有
- **@blocknote/server-util** — Markdown ⇔ BlockNote JSON 相互変換（Wiki API の `markdown` フィールド / MCP の本文読取。初回利用時に lazy ロード）
- **@modelcontextprotocol/sdk** — claude.ai カスタムコネクタ用 MCP サーバー（Streamable HTTP、`/mcp/<MCP_SECRET>`）
- **Vitest** — サーバー側自動テスト（`npm test`、詳細は「自動テスト」節）

### データベース
- **SQLite** — リレーショナルデータベース（ファイルベース）
- **DELETE モード** — GCSFuse 互換（WAL は GCSFuse と非互換のため）
- **外部キー制約** — 有効化（データ整合性保証）

## 開発サーバー

`npm run dev` で `concurrently` により以下が同時起動する:

1. `vite` — フロントエンド開発サーバー（HMR 対応）
2. `tsx server/index.ts` — バックエンドサーバー（TypeScript を直接実行）

`server/index.ts` は `.env.local` の読み込みと listen のみを行い、ミドルウェア・ルーティングの組み立ては `server/app.ts` の `createApp()` が担う。`MCP_SECRET` などの環境変数は `createApp()` の呼び出し時に参照されるため、`.env.local` 読み込み後に呼ぶ必要がある。

## 自動テスト

- **Vitest**（`npm test`）。設定は `vitest.config.ts`（フロントの `vite.config.ts` とは独立、Node 環境・プロセス分離）
- 対象: `tests/server/*.test.ts`。現状は MCP サーバー（スケジュール・ウィッシュリストの読み書きと入力チェック・【記録】追記・読み取り専用、シークレット保護、Wiki 6ツールの回帰、性能・同時実行）
- 各テストファイルは一時 SQLite（`tests/server/setup.ts` が `DB_PATH` を設定）で `createApp()` を空きポートで起動して検証する。本番・ローカル開発の DB には触れない
- 書き込みがないことは、テーブル内容の比較に加えて SQLite の `total_changes()` で検証する（同じ値での上書きも検出）
- `tests/` は Docker イメージに含まれない（Dockerfile は `server/` のみコピー）
- CI: `.github/workflows/deploy.yml` の `test` ジョブ（Node 22、`npm ci` → `npm test`）が成功した場合のみ `deploy` ジョブ（ビルド → Cloud Run デプロイ）が実行される。`test` ジョブは GCP 認証情報を持たない
- Node.js は 22 系（Dockerfile `node:22-alpine`、CI も同じ。Vitest 5 が Node 22 以上を要求）

## ディレクトリ構造

```
techo-app/
├── server/                   # バックエンド
│   ├── index.ts              # 起動エントリ（.env.local 読込 + listen, port 3001）
│   ├── app.ts                # Express アプリ組み立て（createApp、テストからも利用）
│   ├── db.ts                 # SQLite 接続 & スキーマ定義
│   ├── mcp/                  # MCP ツール本体（Wiki 操作6 + スケジュール5 + ウィッシュリスト4）
│   │   ├── common.ts         # 応答整形・入力チェック
│   │   ├── wikiTools.ts
│   │   ├── scheduleTools.ts
│   │   └── wishTools.ts
│   └── routes/               # API ルートハンドラ
│       ├── todos.ts          # ToDo CRUD
│       ├── diary.ts          # 日記 CRUD
│       ├── schedule.ts       # スケジュール CRUD
│       ├── habits.ts         # 習慣 + ログ CRUD
│       ├── goals.ts          # 目標 CRUD + 並替 + 期間伝播
│       ├── featureRequests.ts # Feature Request CRUD + 並替
│       ├── wishItems.ts      # ウィッシュアイテム CRUD + 並替
│       ├── kpt.ts            # KPT カテゴリ + エントリ CRUD + 自動引き継ぎ
│       ├── wiki.ts           # Wiki ページ CRUD + 日記リンク + 画像アップロード
│       └── mcp.ts            # claude.ai コネクタ用 MCP エンドポイント（/mcp/<MCP_SECRET>）
├── tests/server/             # 自動テスト（Vitest）
├── src/                      # フロントエンド
│   ├── main.tsx              # React エントリポイント
│   ├── App.tsx               # ルーティング定義
│   ├── index.css             # グローバルスタイル & ダークテーマ
│   ├── hooks/
│   │   └── useApi.ts         # API 通信フック
│   └── components/
│       ├── Layout.tsx         # サイドバー + ページレイアウト
│       ├── DailyPage.tsx      # デイリーページ
│       ├── Diary.tsx          # BlockNote 日記エディタ
│       ├── GoalGantt.tsx      # WBS ガントチャート
│       ├── HabitTracker.tsx   # 習慣トラッカー
│       ├── Schedule.tsx       # スケジュール表示
│       ├── TodoList.tsx       # ToDo リスト
│       ├── WishListPage.tsx   # ウィッシュ / バケットリスト
│       ├── KptPage.tsx       # KPT 振り返りページ
│       ├── WikiPage.tsx       # Wiki（階層ページツリー + BlockNote エディタ）
│       ├── admin/
│       │   └── AdminModal.tsx # 管理モーダル (Feature Requests)
│       └── calendar/          # カレンダー機能
│           ├── CalendarPage.tsx
│           ├── CalendarHeader.tsx
│           ├── CalendarMonthView.tsx
│           ├── CalendarWeekView.tsx
│           ├── CalendarDayView.tsx
│           ├── CalendarDayCell.tsx
│           ├── CalendarTimeGrid.tsx
│           ├── CalendarEventItem.tsx
│           ├── CalendarGoalItem.tsx
│           ├── CalendarFormModal.tsx
│           ├── holidays.ts
│           ├── calendarTypes.ts
│           └── calendarUtils.ts
├── skills/
│   └── techo-wiki/           # Claude 用 Wiki 操作スキル（テンプレート、要パスワード置換）
├── data/                     # SQLite データベース (gitignore)
├── docs/                     # ドキュメント
├── package.json
├── vite.config.ts
└── tsconfig.json
```

## ルーティング

| パス | コンポーネント | 説明 |
|------|---------------|------|
| `/` | → `/daily` にリダイレクト | |
| `/daily` | `DailyPage` | デイリーページ |
| `/calendar` | `CalendarPage` | カレンダー（月/週/日） |
| `/goals` | `GoalGantt` | 目標管理ガントチャート |
| `/wishlist` | `WishListPage` | ウィッシュ / バケットリスト |
| `/kpt` | `KptPage` | KPT 振り返り |
| `/wiki` | `WikiPage` | Wiki（階層ナレッジベース） |

管理モーダル（`AdminModal`）はサイドバーの歯車ボタンから開き、Feature Request を管理する。

## レイアウト

```
┌──────────┬──────────────────────────────┐
│          │                              │
│ サイドバー │        メインコンテンツ         │
│  (w-52)  │                              │
│          │                              │
│ デイリー   │    各ページのコンポーネント      │
│ カレンダー │                              │
│ 目標管理  │                              │
│ ウィッシュ │                              │
│ KPT      │                              │
│ Wiki     │                              │
│          │                              │
│──────────│                              │
│ ⚙ 管理   │                              │
└──────────┴──────────────────────────────┘
```

## API 通信

`src/hooks/useApi.ts` で統一的な API 通信を提供:

| 関数 | 用途 |
|------|------|
| `useApi<T>(url)` | データ取得フック（loading, data, refetch） |
| `apiPost<T>(url, body)` | POST リクエスト |
| `apiPatch<T>(url, body)` | PATCH リクエスト |
| `apiPut<T>(url, body)` | PUT リクエスト |
| `apiDelete(url)` | DELETE リクエスト |

## スタイリング

- **Tailwind CSS 4**: ユーティリティファーストでスタイリング
- **ダークモダンテーマ**: `src/index.css` で CSS 変数によるデザインシステムを定義
- **カラーパレット**: 背景 `#0e0e12` / `#16161e`、テキスト `#e4e4ec`、アクセント `amber-500`、ボーダー `#2a2a3a`
- **BlockNote カスタマイズ**: エディタのダークテーマを CSS 変数でオーバーライド
- **タブ別テーマ**: ウィッシュリストではタブごとに amber / teal-violet のテーマが切り替わる

## 共通パターン

### ドラッグ＆ドロップ並替

goals, featureRequests, wishItems で共通のパターン:

1. HTML5 Drag and Drop API を使用（外部ライブラリ不要）
2. `POST /{resource}/reorder` で `{ orders: [{ id, sort_order }] }` を送信
3. サーバー側はトランザクションで一括更新

### 目標の期間自動伝播

`goals.ts` の `syncParentDates` 関数:

- 子目標の期間変更時、親の `start_date` を子の最小値、`end_date` を子の最大値に自動更新
- 再帰的にルートまで伝播
