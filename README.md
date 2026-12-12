# 手帳 (Techo App)

個人向けの統合型プロダクティビティツール。日々のスケジュール・習慣・目標・ウィッシュリストを一元管理するダークモダンテーマの Web アプリケーション。

## 機能一覧

### デイリー (`/daily`)
1日の予定・習慣・日記を一画面で確認・管理する。

- **タイムライン**: 6:00〜24:00 の時間軸にスケジュールを表示。現在時刻インジケーター付き
- **習慣トラッカー**: 直近7日間のチェックマトリクス。習慣の追加・削除・打刻
- **日記**: BlockNote リッチテキストエディタによるその日の記録。5秒デバウンスの自動保存

### カレンダー (`/calendar`)
月・週・日の3ビューで予定と目標を俯瞰する。

- **月ビュー**: 各日セルにスケジュールと目標をバンド表示
- **週ビュー**: 時間軸グリッドにスケジュール配置、目標はバンドで横断表示
- **日ビュー**: 1日の詳細タイムラインと目標バンド
- **スマホ表示対応**: モバイル（md未満）ではWBSチケット（目標バンド）を非表示にし、スケジュールのみ表示してUIをシンプル化
- **祝日表示**: 日本の祝日を赤字で表示（祝日名付き）。ハッピーマンデー・春分/秋分・振替休日・国民の休日に対応
- **予定作成**: 日付クリックからモーダルで新規スケジュール登録。ゴールタブはモバイルで1列レイアウトに対応

### 目標管理 (`/goals`)
WBS（Work Breakdown Structure）ベースのガントチャートで目標を階層管理する。

- **階層構造**: Epic > Story > Task > Subtask の4階層
- **ガントチャート**: 1ヶ月/3ヶ月/6ヶ月/1年の表示レンジ切替
- **ドラッグ操作**: バーのリサイズ・移動で期間変更、行のドラッグで並替・親子関係変更
- **自動期間伝播**: 子の期間変更が親に自動反映
- **進捗管理**: ステータス（todo/in_progress/done）、優先度、カラーカスタマイズ

### ウィッシュリスト (`/wishlist`)
「買いたいもの」と「やりたいこと」の2タブで管理する。タブごとにテーマカラーが切り替わる。

- **買いたいもの（Wish）**: 商品名・価格・URL・期限・メモ・支払方法。合計金額表示。amber テーマ
- **やりたいこと（Bucket）**: タイトル・参考URL・期限・メモ。teal-violet テーマ
- **購入可能額サマリー**: 現在の予算月度内に期限が到来するウィッシュアイテムを自動ピック。購入可能額・残り購入可能額を現金 / 各ポイント種別別に内訳表示。購入予定を支払方法（現金 / ローン / ポイント種別）でグルーピング表示
- **支払方法**: 各ウィッシュアイテムに支払方法（現金 / ローン / ユーザー定義ポイント種別）を設定可能。ローンは購入可能額の計算から除外
- **チケット化**: やりたいことリストから目標管理の Story チケットを作成（Epic選択または新規作成）
- **ドラッグ並替**: 優先順位をドラッグ＆ドロップで変更
- **日記パネル**: 編集中に右側に日記を表示

### KPT 振り返り (`/kpt`)
週次の KPT（Keep / Problem / Try）振り返りをカテゴリ単位で管理する。

- **週ナビゲーション**: 前週・今週・次週で切替。過去週は閲覧のみ
- **カテゴリ管理**: 自由にテーマを追加・削除
- **Keep**: 先週からの継続表示（緑バッジ）。ワンクリック引き継ぎ
- **Problem**: 前週の Problem を参照表示し、解決/部分解決/未解決を評価。未解決・部分解決は次週に自動引き継ぎ（理由付き）
- **Try**: 記入すると自動的に次週の Keep に昇格（青バッジ「Tryから昇格」）
- **改善成功率**: 統計パネルで Try→Keep 昇格率と Problem 解決状況を表示

### 家計簿 (`/budget`)
月次予算の計画・実績管理を行う。15日締め（JCBカード対応）で月度を管理。

- **決済管理**: 請求額・口座残高・JCBスキップ調整・最終決済額の管理
- **予算設定**: カテゴリ/サブカテゴリ階層で月次予算を設定。計算式モード対応。貯金額の設定が可能。PC（md以上）では2カラムレイアウト（左: サマリー+収入+ポイント+購入可能額、右: 固定費+変動費）
  - **ポイント資産管理**: ユーザー定義のポイント種別（名前・交換レート選択肢）を自由に追加・削除。月次ポイント残高と選択レートを入力して円換算額を管理
  - **購入可能額**: 余剰予算とポイント資産の合計を表示。支払方法別グルーピング（現金 / ローン / ポイント種別）。ローンは残り購入可能額の計算から除外。期限が予算月度内のウィッシュリストアイテムを自動ピックアップして候補提示
- **CSV取込**: クレジットカード等のCSVから実績データを一括取込。ダブルクォート対応のパーサーで正確にパース。「未分類」カテゴリは自動スキップ。全削除ボタンで月次実績を一括削除
- **予実比較**: 予算計画と実績の差分を表示。貯金額・余剰予算行を含む。PC（md以上）では2カラムレイアウト（左: 固定費+変動費比較、右: 収入+合計サマリー）。AI分析ボタンでClaude Sonnetによる家計分析を実行（スコアリング・グレード・カテゴリ別コメント・インサイト・節約提案）

### Wiki (`/wiki`)
階層型のナレッジベース。GitHub Docs 風のダークデザインで文書を管理する。

- **ページツリー**: 左サイドバーに階層構造（親子ページ、折りたたみ可能）を表示。sky 色の縦バーで選択中ページを表示、sticky 追従
- **文書レイアウト**: パンくずリスト、特大タイトル + 最終更新日、sky→violet グラデーションライン。カード枠なしのフラットな文書デザイン、h1/h2 に下ボーダー
- **目次（TOC）**: 右サイドに「このページの内容」を表示。見出しを自動抽出し、クリックでスクロール
- **BlockNote エディタ**: リッチテキスト編集。コピペ画像貼付対応（`uploadFile` 設定）、5秒デバウンス自動保存
- **画像アップロード**: base64 で送信し `/data/uploads/YYYY/MM/UUID.ext` に保存（最大8MB）。1年 immutable キャッシュで配信
- **関連日記**: ページに日付を紐付けるチップ表示。クリックで該当日のデイリーページ（`/daily?date=`）へ移動。デイリーページ側にも関連 Wiki チップを表示
- **Markdown 対応 API**: `markdown` フィールドで Markdown を送ると `@blocknote/server-util` で BlockNote JSON に自動変換（Claude からの直接投稿に対応）
- **Claude 連携（FR#61）**: Claude Code 用スキル（`skills/techo-wiki/` テンプレート）と、claude.ai（Cowork / モバイル / Web）用 MCP カスタムコネクタ（`/mcp/<MCP_SECRET>`、Wiki 操作・スケジュールの読み書き（事後の【記録】追記を含む）・ウィッシュリストの読み書き、計15ツール）を提供
- **スマホ対応**: モバイルではツリー⇔エディタの2画面切替

### 管理ページ（歯車ボタン）
サイドバー左下の歯車ボタンからモーダルで開く。

- **Feature Requests**: 開発要望のCRUD管理。ステータス（pending/in_progress/done/rejected）
- **完了済み分離表示**: 完了・却下の項目は左パネルに分離表示
- **コミットメッセージ記録**: 完了済みの項目に対応する git コミットを記録・表示
- **ドラッグ並替**: 優先順位をドラッグ＆ドロップで変更
- **日記パネル**: 編集中に右側に日記を表示（行単位でチェックボックス＋グレーアウト）

## 技術スタック

| レイヤー | 技術 |
|---------|------|
| フロントエンド | React 19, TypeScript, Tailwind CSS 4, Vite 7 |
| エディタ | BlockNote (Notion風リッチテキスト) |
| ルーティング | React Router v7 |
| バックエンド | Express 5, TypeScript, tsx |
| データベース | SQLite (better-sqlite3, DELETE モード) |
| AI分析 | Anthropic Claude Sonnet (@anthropic-ai/sdk) |
| 同時実行 | concurrently (client + server) |
| テスト | Vitest（サーバー側、`npm test`） |

## セットアップ

前提: Node.js 22 以上（本番 Dockerfile・CI と同じ。自動テストの Vitest 5 が Node 22 以上を要求）

```bash
# 依存パッケージのインストール
npm install

# 開発サーバー起動（フロント + バックエンド同時起動）
npm run dev
```

- フロントエンド: `http://localhost:5173`
- バックエンド API: `http://localhost:3001`
- Vite のプロキシ設定により、フロントからの `/api` リクエストはバックエンドに自動転送

### その他のコマンド

```bash
npm run dev:client   # フロントエンドのみ起動
npm run dev:server   # バックエンドのみ起動
npm run build        # プロダクションビルド
npm run lint         # ESLint 実行
npm test             # 自動テスト（Vitest、サーバー側）
npm run test:watch   # 自動テスト（変更監視）
npm run preview      # ビルド結果プレビュー
```

## プロジェクト構成

```
techo-app/
├── server/                   # バックエンド
│   ├── index.ts              # 起動エントリ（.env.local 読込 + listen, port 3001）
│   ├── app.ts                # Express アプリ組み立て（createApp、テストからも利用）
│   ├── db.ts                 # SQLite 接続 & スキーマ定義
│   ├── mcp/                  # MCP ツール本体（Wiki / スケジュール / ウィッシュリスト）
│   └── routes/               # API ルートハンドラ
│       ├── todos.ts
│       ├── diary.ts
│       ├── schedule.ts
│       ├── habits.ts
│       ├── goals.ts
│       ├── featureRequests.ts
│       ├── wishItems.ts
│       ├── kpt.ts
│       ├── budgetManagement.ts
│       ├── wiki.ts
│       └── mcp.ts             # claude.ai コネクタ用 MCP エンドポイント
├── tests/server/             # 自動テスト（Vitest、MCP の機能・認証・性能・回帰）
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
│       ├── DatePicker.tsx     # 日付ピッカーコンポーネント
│       ├── DiaryChecklist.tsx # 日記チェックリスト（グレーアウト）
│       ├── KptPage.tsx       # KPT 振り返り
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
│   └── techo-wiki/           # Claude 用 Wiki 操作スキル（テンプレート）
└── data/                     # SQLite データベース (gitignore)
```

## ドキュメント

詳細なドキュメントは [`docs/`](./docs/) ディレクトリを参照してください。

- [システムアーキテクチャ](./docs/architecture.md)
- [データベース設計](./docs/database.md)
- [フロントエンド構成](./docs/frontend.md)
- [API 仕様書](./docs/api.md)

## ライセンス

このプロジェクトはプライベートプロジェクトです。
