import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectMcp, rawToolCall, seedSchedules, seedWishItems, snapshot, startServer, writeCount } from './helpers';

// 非機能要件（セキュリティ）: 正しいシークレットなしでは MCP を呼べず、何も書き換えない
let server: Awaited<ReturnType<typeof startServer>>;
const secret = process.env.MCP_SECRET!;

beforeAll(async () => {
  seedSchedules();
  seedWishItems();
  server = await startServer();
});
afterAll(async () => {
  await server.close();
});

const badPaths: [string, string][] = [
  ['誤ったシークレット', '/mcp/wrong-secret'],
  ['シークレット + 余分な文字', `/mcp/${secret}x`],
  ['シークレット1文字欠け', `/mcp/${secret.slice(0, -1)}`],
  ['シークレットなし', '/mcp/'],
  ['/mcp 直下', '/mcp'],
];
const toolCalls: [string, Record<string, unknown>][] = [
  ['schedule_list', { from: '2026-12-01', to: '2026-12-31' }],
  ['wiki_create_page', { title: 'HACK' }],
  ['wiki_delete_page', { page_id: 1 }],
  ['schedule_create', { title: 'HACK', date: '2026-12-20' }],
  ['schedule_update', { schedule_id: 1, title: 'HACK' }],
  ['schedule_add_record', { schedule_id: 1, record: 'HACK' }],
  ['schedule_delete', { schedule_id: 1 }],
  ['wish_list', {}],
  ['wish_create', { title: 'HACK' }],
  ['wish_update', { item_id: 1, price: 1 }],
  ['wish_delete', { item_id: 1 }],
];

describe('シークレットによる保護', () => {
  it('前提: 正しいシークレットなら接続できる', async () => {
    const client = await connectMcp(server.baseUrl);
    await client.close();
  });

  for (const [label, path] of badPaths) {
    for (const [tool, args] of toolCalls) {
      it(`N1: ${label} では ${tool} を呼べない`, async () => {
        const res = await rawToolCall(server.baseUrl, path, tool, args);
        // dist がある環境では SPA フォールバックで index.html(200) が返るため、
        // ステータスではなく「MCP が応答していない・データが出ていない」ことで判定する
        expect(res.body).not.toContain('"jsonrpc"');
        expect(res.body).not.toContain('T-12');
        expect(res.body).not.toContain('W-');
      });
    }
  }

  it('N2: 誤ったシークレットでは MCP の接続自体が失敗する', async () => {
    await expect(connectMcp(server.baseUrl, 'wrong-secret')).rejects.toThrow();
  });

  it('N4: 不正な試行の前後で DB への書き込みが一切ない', async () => {
    const before = snapshot();
    const writes = writeCount();
    for (const [, path] of badPaths) {
      for (const [tool, args] of toolCalls) await rawToolCall(server.baseUrl, path, tool, args);
    }
    expect(writeCount()).toBe(writes);
    expect(snapshot()).toBe(before);
  });

  it('N6: 既存 REST API の Cookie 認証は変わらない（Cookie なしで 401）', async () => {
    const res = await fetch(`${server.baseUrl}/api/schedules?from=2026-12-01&to=2026-12-31`);
    expect(res.status).toBe(401);
  });
});

describe('MCP_SECRET 未設定時', () => {
  it('N3: エンドポイント自体が無効になる', async () => {
    const saved = process.env.MCP_SECRET;
    delete process.env.MCP_SECRET;
    const disabled = await startServer();
    try {
      for (const path of ['/mcp/anything', `/mcp/${saved}`, '/mcp/undefined', '/mcp/']) {
        const res = await rawToolCall(disabled.baseUrl, path, 'schedule_list', { from: '2026-12-01', to: '2026-12-31' });
        expect(res.body).not.toContain('"jsonrpc"');
        expect(res.body).not.toContain('T-12');
      }
    } finally {
      process.env.MCP_SECRET = saved;
      await disabled.close();
    }
  });
});
