import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { callText, connectMcp, db, snapshot, startServer, writeCount } from './helpers';

// 機能要件: スケジュールの書き込み（作成・更新・【記録】追記・削除）と【記録】のない予定の一覧
let server: Awaited<ReturnType<typeof startServer>>;
let client: Client;
const call = (name: string, args: Record<string, unknown>) => callText(client, name, args);

interface Row { id: number; title: string; date: string; start_time: string | null; end_time: string | null; memo: string | null; source: string | null }
const row = (id: number) => db.prepare('SELECT id, title, date, start_time, end_time, memo, source FROM schedules WHERE id = ?').get(id) as Row | undefined;
const idOf = (s: string) => Number(s.match(/\[id:(\d+)\]/)![1]);
const insert = (title: string, date: string, opts: { start?: string; end?: string; memo?: string; source?: string } = {}) =>
  Number(db.prepare('INSERT INTO schedules (title, date, start_time, end_time, memo, source) VALUES (?, ?, ?, ?, ?, ?)')
    .run(title, date, opts.start ?? null, opts.end ?? null, opts.memo ?? null, opts.source ?? null).lastInsertRowid);

beforeAll(async () => {
  server = await startServer();
  client = await connectMcp(server.baseUrl);
});
afterAll(async () => {
  await client.close();
  await server.close();
});
beforeEach(() => {
  db.prepare('DELETE FROM schedules').run();
});

describe('ツール注釈', () => {
  it('書き込み系は readOnly ではなく、削除・更新は destructive', async () => {
    const { tools } = await client.listTools();
    const a = (n: string) => tools.find(t => t.name === n)!.annotations;
    expect(a('schedule_create')).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(a('schedule_add_record')).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(a('schedule_update')).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(a('schedule_delete')).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe('schedule_create', () => {
  it('SW1: 時刻・メモ付きで作成でき、DB に正しく入る（source は通常の予定）', async () => {
    const r = await call('schedule_create', { title: '  歯医者  ', date: '2026-12-20', start_time: '15:00', end_time: '16:00', memo: '保険証を持参' });
    const id = idOf(r);
    expect(r).toBe(`作成しました:\n- 2026-12-20 15:00-16:00 歯医者 [id:${id}]\n  メモ: 保険証を持参`);
    expect(row(id)).toEqual({ id, title: '歯医者', date: '2026-12-20', start_time: '15:00', end_time: '16:00', memo: '保険証を持参', source: null });
  });

  it('SW2: 時刻を省略すると終日の予定になる', async () => {
    const id = idOf(await call('schedule_create', { title: '大掃除', date: '2026-12-28' }));
    expect(row(id)).toMatchObject({ start_time: null, end_time: null, memo: null });
    expect(await call('schedule_list', { from: '2026-12-28', to: '2026-12-28' })).toContain(`2026-12-28 終日 大掃除 [id:${id}]`);
  });

  it.each([
    ['タイトルが空', { title: '   ', date: '2026-12-20' }],
    ['タイトルが長すぎる', { title: 'あ'.repeat(201), date: '2026-12-20' }],
    ['日付の書式違い', { title: 'x', date: '2026/12/20' }],
    ['存在しない日付', { title: 'x', date: '2026-02-30' }],
    ['時刻が範囲外', { title: 'x', date: '2026-12-20', start_time: '24:00' }],
    ['時刻の書式違い', { title: 'x', date: '2026-12-20', start_time: '9:00' }],
    ['終了時刻だけ', { title: 'x', date: '2026-12-20', end_time: '10:00' }],
    ['終了が開始より前', { title: 'x', date: '2026-12-20', start_time: '10:00', end_time: '09:00' }],
    ['終了が開始と同じ', { title: 'x', date: '2026-12-20', start_time: '10:00', end_time: '10:00' }],
    ['メモが長すぎる', { title: 'x', date: '2026-12-20', memo: 'あ'.repeat(20001) }],
    ['翌日扱いでも終了が開始より前（翌0:30〜23:00）', { title: 'x', date: '2026-12-20', start_time: '00:30', end_time: '23:00' }],
  ])('SW3: %s はエラーで、何も書き込まない', async (_label, args) => {
    const writes = writeCount();
    expect(await call('schedule_create', args)).toMatch(/^エラー/);
    expect(writeCount()).toBe(writes);
  });
});

describe('日付をまたぐ予定（アプリと同じく 6:00 より前は翌日扱い）', () => {
  it('SW19: 23:30〜00:30 や 22:00〜翌1:00 を作成できる', async () => {
    const a = idOf(await call('schedule_create', { title: '年越し', date: '2026-12-31', start_time: '23:30', end_time: '00:30' }));
    const b = idOf(await call('schedule_create', { title: '夜更かし', date: '2026-12-20', start_time: '22:00', end_time: '01:00' }));
    expect(row(a)).toMatchObject({ start_time: '23:30', end_time: '00:30' });
    expect(row(b)).toMatchObject({ start_time: '22:00', end_time: '01:00' });
  });

  it('SW20: 日付をまたぐ既存の予定や、形式の古い既存の予定も、時刻に触れない更新・記録はできる', async () => {
    const cross = insert('年越し', '2026-12-31', { start: '23:30', end: '00:30' });
    const legacy = insert('古い形式', '2026-12-01', { start: '9:00', end: '10:00:00' });
    expect(await call('schedule_update', { schedule_id: cross, title: '年越しそば' })).toMatch(/^更新しました/);
    expect(await call('schedule_update', { schedule_id: legacy, memo: 'メモ追加' })).toMatch(/^更新しました/);
    expect(await call('schedule_add_record', { schedule_id: legacy, record: '済' })).toMatch(/^記録しました/);
    expect(row(cross)).toMatchObject({ title: '年越しそば', start_time: '23:30', end_time: '00:30' });
    expect(row(legacy)).toMatchObject({ start_time: '9:00', end_time: '10:00:00', memo: 'メモ追加\n\n【記録】\n済' });
  });
});

describe('schedule_update', () => {
  it('SW4: 指定した項目だけ変わり、ほかは保たれる', async () => {
    const id = insert('会議', '2026-12-21', { start: '09:00', end: '10:00', memo: '資料準備' });
    expect(await call('schedule_update', { schedule_id: id, title: '定例会議' })).toMatch(/^更新しました/);
    expect(row(id)).toMatchObject({ title: '定例会議', date: '2026-12-21', start_time: '09:00', end_time: '10:00', memo: '資料準備' });
    await call('schedule_update', { schedule_id: id, date: '2026-12-22', start_time: '13:00', end_time: '14:30' });
    expect(row(id)).toMatchObject({ title: '定例会議', date: '2026-12-22', start_time: '13:00', end_time: '14:30', memo: '資料準備' });
  });

  it('SW5: start_time を null にすると終日になり、終了時刻も消える。memo は null で消せる', async () => {
    const id = insert('会議', '2026-12-21', { start: '09:00', end: '10:00', memo: '資料準備' });
    await call('schedule_update', { schedule_id: id, start_time: null, memo: null });
    expect(row(id)).toMatchObject({ start_time: null, end_time: null, memo: null });
  });

  it('SW6: 既存の値と組み合わせて矛盾する時刻はエラー（開始 09:00 の予定に終了 08:00）', async () => {
    const id = insert('会議', '2026-12-21', { start: '09:00', end: '10:00' });
    const before = snapshot();
    expect(await call('schedule_update', { schedule_id: id, end_time: '08:00' })).toMatch(/^エラー/);
    expect(await call('schedule_update', { schedule_id: id, date: '2026-13-01' })).toMatch(/^エラー/);
    expect(await call('schedule_update', { schedule_id: id, title: '' })).toMatch(/^エラー/);
    expect(snapshot()).toBe(before);
  });

  it('SW7: 存在しない予定・更新内容なしはエラー', async () => {
    const id = insert('会議', '2026-12-21');
    expect(await call('schedule_update', { schedule_id: 99999, title: 'x' })).toMatch(/^エラー: 予定 id=99999 は存在しません/);
    expect(await call('schedule_update', { schedule_id: id })).toMatch(/^エラー: 更新内容が指定されていません/);
  });
});

describe('schedule_add_record（【記録】の追記）', () => {
  it('SW8: 事前メモを一字一句残したまま、その下に【記録】段を足す', async () => {
    const pre = '持ち物: 名刺\n  ・資料（印刷）\n\n集合 9:50';
    const id = insert('打ち合わせ', '2026-12-10', { start: '10:00', end: '11:00', memo: pre });
    expect(await call('schedule_add_record', { schedule_id: id, record: '先方は前向き。次回は1月' })).toMatch(/^記録しました/);
    expect(row(id)!.memo).toBe(`${pre}\n\n【記録】\n先方は前向き。次回は1月`);
    expect(row(id)!.memo!.startsWith(pre)).toBe(true);
  });

  it('SW9: メモが空の予定には【記録】段だけが入る', async () => {
    const id = insert('ジム', '2026-12-10');
    await call('schedule_add_record', { schedule_id: id, record: '  胸と背中。45分  ' });
    expect(row(id)!.memo).toBe('【記録】\n胸と背中。45分');
  });

  it('SW10: 2回目の記録は新しい【記録】段として足され、1回目の記録も残る', async () => {
    const id = insert('打ち合わせ', '2026-12-10', { memo: '事前メモ' });
    await call('schedule_add_record', { schedule_id: id, record: '1回目' });
    await call('schedule_add_record', { schedule_id: id, record: '2回目\n複数行' });
    expect(row(id)!.memo).toBe('事前メモ\n\n【記録】\n1回目\n\n【記録】\n2回目\n複数行');
  });

  it('SW11: タイトル・日付・時刻など他の項目は変わらない', async () => {
    const id = insert('打ち合わせ', '2026-12-10', { start: '10:00', end: '11:00', memo: 'm' });
    await call('schedule_add_record', { schedule_id: id, record: 'r' });
    expect(row(id)).toMatchObject({ title: '打ち合わせ', date: '2026-12-10', start_time: '10:00', end_time: '11:00', source: null });
  });

  it('SW12: 空の記録・長すぎる記録・存在しない予定はエラーで、何も書き込まない', async () => {
    const id = insert('打ち合わせ', '2026-12-10', { memo: '事前メモ' });
    const writes = writeCount();
    expect(await call('schedule_add_record', { schedule_id: id, record: '  \n ' })).toMatch(/^エラー/);
    expect(await call('schedule_add_record', { schedule_id: id, record: 'あ'.repeat(5001) })).toMatch(/^エラー/);
    expect(await call('schedule_add_record', { schedule_id: 99999, record: 'x' })).toMatch(/^エラー/);
    expect(writeCount()).toBe(writes);
    expect(row(id)!.memo).toBe('事前メモ');
  });
});

describe('schedule_list の without_record（毎朝の聞き取り用）', () => {
  it('SW13: 過去30日で【記録】のない予定だけが返り、習慣の枠は除外される', async () => {
    const noMemo = insert('A-メモなし', '2026-11-15');
    const preOnly = insert('B-事前メモのみ', '2026-12-01', { memo: '事前' });
    insert('C-記録済み', '2026-12-05', { memo: '事前\n\n【記録】\n済' });
    insert('D-習慣', '2026-12-06', { start: '07:00', end: '07:30', source: 'habit' });
    insert('E-期間外', '2026-11-11');
    const r = await call('schedule_list', { from: '2026-11-12', to: '2026-12-11', without_record: true });
    expect(r).toMatch(/^2026-11-12 〜 2026-12-11 の【記録】のない予定（2件）/);
    expect(r).toContain(`[id:${noMemo}]`);
    expect(r).toContain(`[id:${preOnly}]`);
    for (const t of ['C-記録済み', 'D-習慣', 'E-期間外']) expect(r).not.toContain(t);
  });

  it('SW14: 記録すると一覧から外れ、全部記録すると空で返る', async () => {
    const id = insert('A', '2026-12-01');
    await call('schedule_add_record', { schedule_id: id, record: '済' });
    expect(await call('schedule_list', { from: '2026-11-12', to: '2026-12-11', without_record: true }))
      .toBe('2026-11-12 〜 2026-12-11 の【記録】のない予定はありません');
  });

  it('SW15: without_record を省略した場合は従来どおり全件（習慣の枠・記録済みも含む）', async () => {
    insert('C-記録済み', '2026-12-05', { memo: '【記録】\n済' });
    insert('D-習慣', '2026-12-06', { source: 'habit' });
    const r = await call('schedule_list', { from: '2026-12-01', to: '2026-12-31' });
    expect(r).toContain('（2件）');
    expect(r).toContain('C-記録済み');
    expect(r).toContain('D-習慣');
  });

  it('SW16: without_record での一覧取得も DB に書き込まない', async () => {
    insert('A', '2026-12-01');
    const writes = writeCount();
    await call('schedule_list', { from: '2026-11-12', to: '2026-12-11', without_record: true });
    expect(writeCount()).toBe(writes);
  });
});

describe('schedule_delete', () => {
  it('SW17: 指定した予定だけが消え、結果に削除した内容が出る', async () => {
    const id = insert('キャンセルになった飲み会', '2026-12-18', { start: '19:00', memo: '店: 未定' });
    const other = insert('残る予定', '2026-12-18');
    const r = await call('schedule_delete', { schedule_id: id });
    expect(r).toBe(`削除しました（削除した内容）:\n- 2026-12-18 19:00 キャンセルになった飲み会 [id:${id}]\n  メモ: 店: 未定`);
    expect(row(id)).toBeUndefined();
    expect(row(other)).toBeDefined();
  });

  it('SW18: 存在しない予定はエラーで、何も消えない', async () => {
    insert('残る予定', '2026-12-18');
    const before = snapshot();
    expect(await call('schedule_delete', { schedule_id: 99999 })).toMatch(/^エラー/);
    expect(snapshot()).toBe(before);
  });
});
