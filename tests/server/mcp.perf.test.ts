import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { callText, connectMcp, db, seedSchedules, snapshot, startServer, writeCount } from './helpers';

// 非機能要件（性能・同時実行）: 予定 1万件 + 固定データでの schedule_list
// しきい値は CI など遅い環境でも安定するよう余裕を持たせている（実測は数 ms〜数十 ms）
let server: Awaited<ReturnType<typeof startServer>>;
let client: Client;
const list = (from: string, to: string) => callText(client, 'schedule_list', { from, to });

async function median(fn: () => Promise<unknown>, n: number): Promise<number> {
  const ts: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = performance.now();
    await fn();
    ts.push(performance.now() - s);
  }
  return ts.sort((a, b) => a - b)[n >> 1];
}

beforeAll(async () => {
  seedSchedules();
  const ins = db.prepare('INSERT INTO schedules (title, date, start_time) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (let i = 0; i < 10_000; i++) {
      const d = new Date(Date.UTC(2027, 0, 1) + (i % 365) * 86_400_000).toISOString().slice(0, 10);
      ins.run(`BULK-${i}`, d, `${String(i % 24).padStart(2, '0')}:00`);
    }
  })();
  server = await startServer();
  client = await connectMcp(server.baseUrl);
});
afterAll(async () => {
  await client.close();
  await server.close();
});

describe('性能', () => {
  it('N8: 1万件中の1か月分を中央値 200ms 未満で返す', async () => {
    expect(await list('2027-03-01', '2027-03-31')).toMatch(/^2027-03-01 〜 2027-03-31 の予定（\d+件）/);
    expect(await median(() => list('2027-03-01', '2027-03-31'), 20)).toBeLessThan(200);
  });

  it('N9: 1年分（1万件）を中央値 1秒未満で返す', async () => {
    expect(await list('2027-01-01', '2027-12-31')).toContain('（10000件）');
    expect(await median(() => list('2027-01-01', '2027-12-31'), 5)).toBeLessThan(1000);
  });

  it('N10: 大量データ下でも通常の期間指定は正確かつ高速', async () => {
    expect(await list('2026-12-10', '2026-12-12')).toContain('（4件）');
    expect(await median(() => list('2026-12-10', '2026-12-12'), 20)).toBeLessThan(100);
  });
});

describe('同時実行', () => {
  it('N11: 50件同時に呼んでも全て同じ正しい結果が返り、DB への書き込みがない', async () => {
    const before = snapshot();
    const writes = writeCount();
    const expected = await list('2027-06-01', '2027-06-07');
    const results = await Promise.all(Array.from({ length: 50 }, () => list('2027-06-01', '2027-06-07')));
    expect(results.every(r => r === expected)).toBe(true);
    expect(writeCount()).toBe(writes);
    expect(snapshot()).toBe(before);
  });
});
