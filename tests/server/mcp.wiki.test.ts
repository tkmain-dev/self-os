import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { callText, connectMcp, db, seedSchedules, startServer } from './helpers';

// 回帰: 既存の Wiki 6ツールが今まで通り動く
let server: Awaited<ReturnType<typeof startServer>>;
let client: Client;
const call = (name: string, args: Record<string, unknown> = {}) => callText(client, name, args);
const idOf = (s: string) => Number(s.match(/id:(\d+)/)![1]);
const row = (id: number) =>
  db.prepare('SELECT title, parent_id FROM wiki_pages WHERE id = ?').get(id) as { title: string; parent_id: number | null } | undefined;

beforeAll(async () => {
  seedSchedules();
  db.prepare("INSERT INTO wiki_pages (id, parent_id, title, content, sort_order) VALUES (1, NULL, '既存ルート', '', 0)").run();
  server = await startServer();
  client = await connectMcp(server.baseUrl);
});
afterAll(async () => {
  await client.close();
  await server.close();
});

describe('Wiki 6ツール（F14）', () => {
  let parentId: number;
  let childId: number;

  it('wiki_list_pages: 既存ページを一覧できる', async () => {
    expect(await call('wiki_list_pages')).toBe('- [id:1] 既存ルート');
  });

  it('wiki_create_page: ルートに Markdown 付きで作成できる', async () => {
    const r = await call('wiki_create_page', { title: 'テスト親', markdown: '# 見出し\n\n本文です\n\n- 箇条書き' });
    expect(r).toMatch(/^作成しました: \[id:\d+\] テスト親 \(ルート\)$/);
    parentId = idOf(r);
    expect(row(parentId)).toEqual({ title: 'テスト親', parent_id: null });
  });

  it('wiki_create_page: parent_id 指定で子ページを作成できる', async () => {
    const r = await call('wiki_create_page', { title: 'テスト子', parent_id: parentId, markdown: '子の本文' });
    childId = idOf(r);
    expect(row(childId)?.parent_id).toBe(parentId);
  });

  it('wiki_create_page: 存在しない親はエラー', async () => {
    expect(await call('wiki_create_page', { title: 'x', parent_id: 9999 })).toMatch(/^エラー/);
  });

  it('wiki_read_page: 本文を Markdown で読める', async () => {
    const r = await call('wiki_read_page', { page_id: parentId });
    expect(r).toContain('# テスト親');
    expect(r).toContain('本文です');
    expect(r).toContain('箇条書き');
  });

  it('wiki_update_page: 改名と本文差し替えができる', async () => {
    expect(await call('wiki_update_page', { page_id: parentId, title: 'テスト親(改)', markdown: '更新後の本文' })).toMatch(/^更新しました/);
    expect(row(parentId)?.title).toBe('テスト親(改)');
    expect(await call('wiki_read_page', { page_id: parentId })).toContain('更新後の本文');
  });

  it('wiki_update_page: ルートへの移動と戻しができる', async () => {
    await call('wiki_update_page', { page_id: childId, parent_id: null });
    expect(row(childId)?.parent_id).toBeNull();
    await call('wiki_update_page', { page_id: childId, parent_id: parentId });
    expect(row(childId)?.parent_id).toBe(parentId);
  });

  it('wiki_link_diary: 日記とリンクでき、重複は検出される', async () => {
    expect(await call('wiki_link_diary', { page_id: parentId, date: '2026-12-12' })).toMatch(/^リンクしました/);
    expect(await call('wiki_link_diary', { page_id: parentId, date: '2026-12-12' })).toMatch(/^すでにリンク済み/);
    expect(await call('wiki_read_page', { page_id: parentId })).toContain('関連日記: 2026-12-12');
  });

  it('wiki_list_pages: 階層が表示される', async () => {
    expect(await call('wiki_list_pages')).toContain(`- [id:${parentId}] テスト親(改)\n  - [id:${childId}] テスト子`);
  });

  it('wiki_delete_page: 子ページごと削除される', async () => {
    expect(await call('wiki_delete_page', { page_id: parentId })).toContain('子ページ 1 件も削除');
    expect(row(parentId)).toBeUndefined();
    expect(row(childId)).toBeUndefined();
  });

  it('F15: Wiki 操作でスケジュールに影響がない', () => {
    expect((db.prepare('SELECT COUNT(*) AS c FROM schedules').get() as { c: number }).c).toBe(7);
  });
});
