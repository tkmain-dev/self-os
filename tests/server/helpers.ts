import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../../server/app';
import db from '../../server/db';

export { db };

/** createApp() を空きポートで起動する。環境変数は呼び出し時点の値が使われる。 */
export async function startServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApp();
  const server: Server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise(resolve => server.close(() => resolve())),
  };
}

export async function connectMcp(baseUrl: string, secret = process.env.MCP_SECRET!): Promise<Client> {
  const client = new Client({ name: 'vitest', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp/${secret}`)));
  return client;
}

/** ツールを呼び、最初の text コンテンツを返す */
export async function callText(client: Client, name: string, args: Record<string, unknown> = {}): Promise<string> {
  const res = await client.callTool({ name, arguments: args });
  const content = res.content as { type: string; text: string }[];
  return content[0].text;
}

/** 生の JSON-RPC tools/call を POST（MCP クライアントを経由しない不正アクセス検証用） */
export async function rawToolCall(baseUrl: string, path: string, name: string, args: Record<string, unknown>) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  return { status: res.status, body: await res.text() };
}

/** 主要テーブルの内容スナップショット（書き換えがないことの検証用） */
export function snapshot(): string {
  const tables = ['schedules', 'wiki_pages', 'wiki_page_links', 'todos', 'diary', 'auth_sessions', 'wish_items', 'wish_month_plans'];
  return JSON.stringify(tables.map(t => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()));
}

/**
 * この DB 接続で行われた書き込み（INSERT/UPDATE/DELETE）の累計件数。
 * サーバーとテストは同じプロセス・同じ接続を共有するため、同じ値での上書きのように
 * 内容比較では見えない書き込みも検出できる。
 */
export function writeCount(): number {
  return (db.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
}

/** 固定のテスト用スケジュール（期間・端・終日・複数行メモを網羅） */
export function seedSchedules(): void {
  const ins = db.prepare('INSERT INTO schedules (title, date, start_time, end_time, memo) VALUES (?, ?, ?, ?, ?)');
  const rows: [string, string, string | null, string | null, string | null][] = [
    ['T-1209 前日', '2026-12-09', '10:00', '11:00', null],
    ['T-1210 会議', '2026-12-10', '09:00', '10:00', null],
    ['T-1211 歯医者', '2026-12-11', '15:00', null, '2行目まで\nあり'],
    ['T-1211 終日', '2026-12-11', null, null, null],
    ['T-1212 飲み会', '2026-12-12', '19:00', '21:00', null],
    ['T-1213 翌日', '2026-12-13', '08:00', null, null],
    ['T-1231 大晦日', '2026-12-31', null, null, null],
  ];
  db.transaction(() => rows.forEach(r => ins.run(...r)))();
}

/** 固定のテスト用ウィッシュリスト（欲しいもの2件・完了1件・やりたいこと1件、月度計画1件） */
export function seedWishItems(): void {
  const ins = db.prepare(
    'INSERT INTO wish_items (id, list_type, title, price, url, deadline, memo, done, done_at, sort_order, payment_method) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  db.transaction(() => {
    ins.run(1, 'wish', 'W-ヘッドホン', 39800, 'https://example.com/hp', null, '値下がり待ち', 0, null, 1, 'cash');
    ins.run(2, 'wish', 'W-靴', 12000, null, '2027-01-31', null, 0, null, 2, 'loan');
    ins.run(3, 'wish', 'W-購入済み', 5000, null, null, null, 1, '2026-11-01', 3, 'cash');
    ins.run(4, 'bucket', 'B-富士山に登る', null, null, null, '夏に', 0, null, 1, 'cash');
    db.prepare("INSERT INTO wish_month_plans (year_month, wish_item_id) VALUES ('2026-12', 2)").run();
  })();
}
