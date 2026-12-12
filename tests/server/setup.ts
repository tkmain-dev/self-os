import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { afterAll } from 'vitest';

// テストファイルごとに独立した一時 DB を使う（本番・ローカル開発の DB には触れない）。
// server/db.ts は import 時に DB_PATH を読むため、テスト本体の import より前に設定する。
const dir = mkdtempSync(path.join(tmpdir(), 'techo-test-'));
process.env.DB_PATH = path.join(dir, 'test.db');
process.env.AUTH_PASSWORD = 'test-password';
process.env.MCP_SECRET = `test-secret-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
