import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { callText, connectMcp, seedSchedules, snapshot, startServer, writeCount } from './helpers';

// 機能要件: MCP ツール schedule_list（スケジュール期間読み取り）
let server: Awaited<ReturnType<typeof startServer>>;
let client: Client;
const list = (from: string, to: string) => callText(client, 'schedule_list', { from, to });

beforeAll(async () => {
  seedSchedules();
  server = await startServer();
  client = await connectMcp(server.baseUrl);
});
afterAll(async () => {
  await client.close();
  await server.close();
});

describe('ツール定義', () => {
  it('F13: 15ツールが公開され、schedule_list は読み取り専用の注釈を持つ', async () => {
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual([
      'schedule_add_record',
      'schedule_create',
      'schedule_delete',
      'schedule_list',
      'schedule_update',
      'wiki_create_page',
      'wiki_delete_page',
      'wiki_link_diary',
      'wiki_list_pages',
      'wiki_read_page',
      'wiki_update_page',
      'wish_create',
      'wish_delete',
      'wish_list',
      'wish_update',
    ]);
    const tool = tools.find(t => t.name === 'schedule_list')!;
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(tool.inputSchema.required).toEqual(expect.arrayContaining(['from', 'to']));
  });
});

describe('期間抽出', () => {
  it('F1/F2: 指定期間の予定だけが返り、期間外は含まれない', async () => {
    const r = await list('2026-12-10', '2026-12-12');
    expect(r).toContain('（4件）');
    for (const t of ['T-1210 会議', 'T-1211 終日', 'T-1211 歯医者', 'T-1212 飲み会']) expect(r).toContain(t);
    for (const t of ['T-1209', 'T-1213', 'T-1231']) expect(r).not.toContain(t);
  });

  it('F3/F4: 日付→開始時刻順（終日が先頭）で、時刻・id・複数行メモを出力する', async () => {
    const r = await list('2026-12-10', '2026-12-12');
    expect(r).toBe(
      [
        '2026-12-10 〜 2026-12-12 の予定（4件）',
        '- 2026-12-10 09:00-10:00 T-1210 会議 [id:2]',
        '- 2026-12-11 終日 T-1211 終日 [id:4]',
        '- 2026-12-11 15:00 T-1211 歯医者 [id:3]',
        '  メモ: 2行目まで',
        '  あり',
        '- 2026-12-12 19:00-21:00 T-1212 飲み会 [id:5]',
      ].join('\n')
    );
  });
});

describe('空の期間と端の日', () => {
  it('F5: 予定がない期間は空で返る', async () => {
    expect(await list('2026-12-20', '2026-12-25')).toBe('2026-12-20 〜 2026-12-25 の予定はありません');
  });

  it('F6: from = to の単日指定でその日の予定が返る', async () => {
    const r = await list('2026-12-09', '2026-12-09');
    expect(r).toContain('（1件）');
    expect(r).toContain('T-1209 前日');
  });

  it('F7: 開始日・終了日ちょうどの予定が含まれる', async () => {
    const r = await list('2026-12-13', '2026-12-31');
    expect(r).toContain('（2件）');
    expect(r).toContain('T-1213 翌日');
    expect(r).toContain('T-1231 大晦日');
  });

  it('F8: 端の1日手前までの範囲には入らない', async () => {
    expect(await list('2026-12-01', '2026-12-08')).toContain('予定はありません');
    expect(await list('2026-12-14', '2026-12-30')).toContain('予定はありません');
  });
});

describe('入力チェック', () => {
  it.each([
    ['F9: 書式違い', '2026/12/10', '2026-12-12'],
    ['F10: 存在しない日付', '2026-02-30', '2026-03-01'],
    ['F11: from が to より後', '2026-12-12', '2026-12-10'],
    ['N5: SQL インジェクション風文字列', "2026-12-10' OR '1'='1", '2026-12-12'],
  ])('%s はエラー', async (_label, from, to) => {
    expect(await list(from, to)).toMatch(/^エラー/);
  });

  it('F12: 引数が足りない場合はエラー', async () => {
    const res = await client.callTool({ name: 'schedule_list', arguments: { from: '2026-12-10' } });
    expect(res.isError).toBe(true);
  });
});

describe('読み取り専用', () => {
  it('N7: 呼び出しの前後で DB への書き込みが一切ない', async () => {
    const before = snapshot();
    const writes = writeCount();
    await list('2026-01-01', '2026-12-31');
    await list('2026-12-10', '2026-12-10');
    await list('bad', 'input');
    expect(writeCount()).toBe(writes);
    expect(snapshot()).toBe(before);
  });
});
