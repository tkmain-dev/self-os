import { defineConfig } from 'vitest/config';

// サーバー（Express + SQLite）向けテスト設定。
// フロントの vite.config.ts（React / Tailwind プラグイン）とは独立させている。
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // better-sqlite3（ネイティブモジュール）を安全に扱うためプロセス分離
    pool: 'forks',
    // テストファイルごとに一時 SQLite を用意（tests/server/setup.ts）
    setupFiles: ['tests/server/setup.ts'],
    testTimeout: 20_000,
  },
});
