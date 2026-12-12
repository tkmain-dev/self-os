import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { callText, connectMcp, db, seedWishItems, snapshot, startServer, writeCount } from './helpers';

// 機能要件: ウィッシュリスト（wish_items）の読み書き
let server: Awaited<ReturnType<typeof startServer>>;
let client: Client;
const call = (name: string, args: Record<string, unknown> = {}) => callText(client, name, args);

interface Row {
  id: number; list_type: string; title: string; price: number | null; url: string | null; deadline: string | null;
  memo: string | null; done: number; done_at: string | null; sort_order: number; payment_method: string;
}
const row = (id: number) => db.prepare('SELECT * FROM wish_items WHERE id = ?').get(id) as Row | undefined;
const idOf = (s: string) => Number(s.match(/\[id:(\d+)\]/)![1]);
const today = () => new Date().toISOString().split('T')[0];

beforeAll(async () => {
  server = await startServer();
  client = await connectMcp(server.baseUrl);
});
afterAll(async () => {
  await client.close();
  await server.close();
});
beforeEach(() => {
  db.prepare('DELETE FROM wish_month_plans').run();
  db.prepare('DELETE FROM wish_items').run();
  seedWishItems();
});

describe('ツール注釈', () => {
  it('wish_list は読み取り専用、wish_update / wish_delete は destructive', async () => {
    const { tools } = await client.listTools();
    const a = (n: string) => tools.find(t => t.name === n)!.annotations;
    expect(a('wish_list')).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(a('wish_create')).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(a('wish_update')).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(a('wish_delete')).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe('wish_list', () => {
  it('WL1: list_type・価格・URL・期限・メモ・done・支払方法を含めて全件返す（欲しいもの → やりたいこと順）', async () => {
    const r = await call('wish_list');
    expect(r).toBe([
      'ウィッシュリスト（4件）',
      '- [id:1] W-ヘッドホン',
      '  list_type: wish（欲しいもの） / 価格: ¥39,800 / 期限: なし / done: 未 / 支払方法: cash',
      '  URL: https://example.com/hp',
      '  メモ: 値下がり待ち',
      '- [id:2] W-靴',
      '  list_type: wish（欲しいもの） / 価格: ¥12,000 / 期限: 2027-01-31 / done: 未 / 支払方法: loan',
      '- [id:3] W-購入済み',
      '  list_type: wish（欲しいもの） / 価格: ¥5,000 / 期限: なし / done: 済（2026-11-01） / 支払方法: cash',
      '- [id:4] B-富士山に登る',
      '  list_type: bucket（やりたいこと） / 価格: 未設定 / 期限: なし / done: 未 / 支払方法: cash',
      '  メモ: 夏に',
    ].join('\n'));
  });

  it('WL2: list_type と include_done=false で絞り込める', async () => {
    const wish = await call('wish_list', { list_type: 'wish' });
    expect(wish).toMatch(/^欲しいもの（3件）/);
    expect(wish).not.toContain('B-富士山');
    const open = await call('wish_list', { list_type: 'wish', include_done: false });
    expect(open).toMatch(/^欲しいもの（未完了のみ）（2件）/);
    expect(open).not.toContain('W-購入済み');
    expect(await call('wish_list', { list_type: 'bucket' })).toMatch(/^やりたいこと（1件）/);
  });

  it('WL3: 該当なしは空で返り、一覧取得は DB に書き込まない', async () => {
    db.prepare("DELETE FROM wish_items WHERE list_type = 'bucket'").run();
    const writes = writeCount();
    expect(await call('wish_list', { list_type: 'bucket' })).toBe('やりたいこと: 項目はありません');
    expect(writeCount()).toBe(writes);
  });
});

describe('wish_create', () => {
  it('WC1: 欲しいものとして追加され、並び順は末尾・支払方法は既定（cash）', async () => {
    const r = await call('wish_create', { title: ' ワイヤレスイヤホン ', price: 24800, url: 'https://shop.example.com/item?id=1', memo: '2万円切ったら買う' });
    const id = idOf(r);
    expect(r).toMatch(/^追加しました:/);
    expect(row(id)).toMatchObject({
      list_type: 'wish', title: 'ワイヤレスイヤホン', price: 24800, url: 'https://shop.example.com/item?id=1',
      memo: '2万円切ったら買う', done: 0, done_at: null, sort_order: 4, payment_method: 'cash',
    });
  });

  it('WC2: list_type=bucket で「やりたいこと」に追加できる', async () => {
    const id = idOf(await call('wish_create', { title: 'オーロラを見る', list_type: 'bucket', deadline: '2030-03-31' }));
    expect(row(id)).toMatchObject({ list_type: 'bucket', deadline: '2030-03-31', sort_order: 2 });
  });

  it.each([
    ['タイトルが空', { title: ' ' }],
    ['価格が負', { title: 'x', price: -1 }],
    ['価格が小数', { title: 'x', price: 100.5 }],
    ['価格が大きすぎる', { title: 'x', price: 1_000_000_001 }],
    ['URL が http(s) でない', { title: 'x', url: 'javascript:alert(1)' }],
    ['URL の形式でない', { title: 'x', url: 'shop.example.com' }],
    ['期限の日付が不正', { title: 'x', deadline: '2026-02-30' }],
  ])('WC3: %s はエラーで、何も書き込まない', async (_label, args) => {
    const writes = writeCount();
    expect(await call('wish_create', args)).toMatch(/^エラー/);
    expect(writeCount()).toBe(writes);
  });

  it('WC4: list_type に wish / bucket 以外は指定できない', async () => {
    const res = await client.callTool({ name: 'wish_create', arguments: { title: 'x', list_type: 'other' } });
    expect(res.isError).toBe(true);
    expect((db.prepare("SELECT COUNT(*) AS c FROM wish_items WHERE title = 'x'").get() as { c: number }).c).toBe(0);
  });
});

describe('wish_update', () => {
  it('WU1: 価格・メモ・URL を更新でき、ほかの項目（並び順・支払方法など）は保たれる', async () => {
    const before = row(1)!;
    expect(await call('wish_update', { item_id: 1, price: 29800, memo: '値下がり待ち\n12/12 29,800円に値下がり' })).toMatch(/^更新しました/);
    expect(row(1)).toEqual({ ...before, price: 29800, memo: '値下がり待ち\n12/12 29,800円に値下がり' });
    await call('wish_update', { item_id: 2, url: 'https://example.com/shoes', title: 'W-スニーカー' });
    expect(row(2)).toMatchObject({ title: 'W-スニーカー', url: 'https://example.com/shoes', price: 12000, payment_method: 'loan', sort_order: 2 });
  });

  it('WU2: price / url / deadline / memo は null で消去できる', async () => {
    await call('wish_update', { item_id: 2, price: null, deadline: null });
    await call('wish_update', { item_id: 1, url: null, memo: null });
    expect(row(2)).toMatchObject({ price: null, deadline: null });
    expect(row(1)).toMatchObject({ url: null, memo: null });
  });

  it('WU3: done=true で完了日が今日になり、再度 true でも完了日は変わらず、false で未完了に戻る', async () => {
    await call('wish_update', { item_id: 1, done: true });
    expect(row(1)).toMatchObject({ done: 1, done_at: today() });
    db.prepare("UPDATE wish_items SET done_at = '2026-12-01' WHERE id = 1").run();
    await call('wish_update', { item_id: 1, done: true });
    expect(row(1)!.done_at).toBe('2026-12-01');
    await call('wish_update', { item_id: 1, done: false });
    expect(row(1)).toMatchObject({ done: 0, done_at: null });
  });

  it('WU4: 不正な値・存在しない項目・更新内容なしはエラーで、何も書き込まない', async () => {
    const before = snapshot();
    const writes = writeCount();
    expect(await call('wish_update', { item_id: 1, price: -100 })).toMatch(/^エラー/);
    expect(await call('wish_update', { item_id: 1, url: 'ftp://example.com/x' })).toMatch(/^エラー/);
    expect(await call('wish_update', { item_id: 1, title: '' })).toMatch(/^エラー/);
    expect(await call('wish_update', { item_id: 1, deadline: '2026/12/31' })).toMatch(/^エラー/);
    expect(await call('wish_update', { item_id: 99999, price: 1 })).toMatch(/^エラー: 項目 id=99999 は存在しません/);
    expect(await call('wish_update', { item_id: 1 })).toMatch(/^エラー: 更新内容が指定されていません/);
    expect(writeCount()).toBe(writes);
    expect(snapshot()).toBe(before);
  });
});

describe('wish_delete', () => {
  it('WD1: 指定した項目だけが消え、月度の購入計画も連動して消え、結果に削除した内容が出る', async () => {
    const r = await call('wish_delete', { item_id: 2 });
    expect(r).toMatch(/^削除しました（削除した内容）:\n- \[id:2\] W-靴\n/);
    expect(r).toContain('価格: ¥12,000');
    expect(row(2)).toBeUndefined();
    expect((db.prepare('SELECT COUNT(*) AS c FROM wish_month_plans WHERE wish_item_id = 2').get() as { c: number }).c).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM wish_items').get() as { c: number }).c).toBe(3);
  });

  it('WD2: 存在しない項目はエラーで、何も消えない', async () => {
    const before = snapshot();
    expect(await call('wish_delete', { item_id: 99999 })).toMatch(/^エラー/);
    expect(snapshot()).toBe(before);
  });
});

describe('他データへの影響', () => {
  it('WX1: ウィッシュ操作で予定・Wiki は変わらない', async () => {
    const other = () => JSON.stringify([
      db.prepare('SELECT * FROM schedules ORDER BY id').all(),
      db.prepare('SELECT * FROM wiki_pages ORDER BY id').all(),
    ]);
    db.prepare("INSERT INTO schedules (title, date) VALUES ('予定', '2026-12-20')").run();
    const before = other();
    await call('wish_create', { title: 'x' });
    await call('wish_update', { item_id: 1, price: 1 });
    await call('wish_delete', { item_id: 3 });
    expect(other()).toBe(before);
  });
});
