import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import db from '../db';
import { LIMITS, checkMemo, checkTitle, indent, isValidDate, isValidUrl, text } from './common';

// ウィッシュリスト（wish_items テーブル）の MCP ツール
// - wish_list: 一覧（読み取り専用）
// - wish_create / wish_update: 追加・更新（done にすると done_at を記録。アプリの PATCH と同じ挙動）
// - wish_delete: 削除
// payment_method（支払方法）はポイント種別 ID と結び付くため読み取りのみ。

interface WishRow {
  id: number;
  list_type: 'wish' | 'bucket';
  title: string;
  price: number | null;
  url: string | null;
  deadline: string | null;
  memo: string | null;
  done: number;
  done_at: string | null;
  payment_method: string | null;
  created_at: string;
}

const LIST_TYPE_LABEL = { wish: '欲しいもの', bucket: 'やりたいこと' } as const;
const COLUMNS = 'id, list_type, title, price, url, deadline, memo, done, done_at, payment_method, created_at';

const listStmt = db.prepare(
  `SELECT ${COLUMNS} FROM wish_items
   WHERE (? IS NULL OR list_type = ?) AND (? = 1 OR done = 0)
   ORDER BY CASE list_type WHEN 'wish' THEN 0 ELSE 1 END, sort_order ASC, created_at ASC, id ASC`
);
const getStmt = db.prepare(`SELECT ${COLUMNS} FROM wish_items WHERE id = ?`);
for (const s of [listStmt, getStmt]) {
  if (!s.readonly) throw new Error('wish read statements must be read-only');
}

function formatItem(r: WishRow): string {
  const price = r.price !== null ? `¥${r.price.toLocaleString('ja-JP')}` : '未設定';
  const lines = [
    `- [id:${r.id}] ${r.title}`,
    `  list_type: ${r.list_type}（${LIST_TYPE_LABEL[r.list_type] ?? r.list_type}） / 価格: ${price} / 期限: ${r.deadline ?? 'なし'} / ` +
      `done: ${r.done ? `済（${r.done_at ?? '日付不明'}）` : '未'} / 支払方法: ${r.payment_method ?? 'cash'}`,
  ];
  if (r.url) lines.push(`  URL: ${r.url}`);
  if (r.memo) lines.push(`  メモ: ${indent(r.memo, '    ')}`);
  return lines.join('\n');
}

function checkPrice(price: number | null | undefined): string | null {
  if (price === null || price === undefined) return null;
  if (!Number.isInteger(price) || price < 0 || price > LIMITS.price) {
    return `エラー: price は 0〜${LIMITS.price.toLocaleString('ja-JP')} の整数（円）で指定してください`;
  }
  return null;
}

function checkUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.length > LIMITS.url || !isValidUrl(url)) return 'エラー: url は http:// または https:// で始まる URL を指定してください';
  return null;
}

function checkDeadline(deadline: string | null | undefined): string | null {
  if (!deadline) return null;
  return isValidDate(deadline) ? null : 'エラー: deadline は実在する日付を YYYY-MM-DD 形式で指定してください';
}

/** アプリ（PATCH /api/wish-items/:id）と同じ日付の付け方 */
function todayForDoneAt(): string {
  return new Date().toISOString().split('T')[0];
}

export function registerWishTools(server: McpServer): void {
  server.tool(
    'wish_list',
    'ウィッシュリストを一覧取得する（読み取り専用）。list_type（wish=欲しいもの / bucket=やりたいこと）、価格、URL、期限、メモ、done（完了）を含む。',
    {
      list_type: z.enum(['wish', 'bucket']).optional().describe('wish=欲しいもの / bucket=やりたいこと。省略時は両方'),
      include_done: z.boolean().optional().describe('完了（done）の項目も含めるか。省略時は true'),
    },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    async ({ list_type, include_done }) => {
      const type = list_type ?? null;
      const rows = listStmt.all(type, type, include_done === false ? 0 : 1) as WishRow[];
      const scope = `${list_type ? LIST_TYPE_LABEL[list_type] : 'ウィッシュリスト'}${include_done === false ? '（未完了のみ）' : ''}`;
      if (rows.length === 0) return text(`${scope}: 項目はありません`);
      return text(`${scope}（${rows.length}件）\n${rows.map(formatItem).join('\n')}`);
    }
  );

  server.tool(
    'wish_create',
    'ウィッシュリストに項目を追加する。追加前に wish_list で同じ項目がないか確認すること。',
    {
      title: z.string().describe('項目名'),
      list_type: z.enum(['wish', 'bucket']).optional().describe('wish=欲しいもの（既定） / bucket=やりたいこと'),
      price: z.number().optional().describe('価格（円、0以上の整数）'),
      url: z.string().optional().describe('商品ページ等の URL（http/https）'),
      deadline: z.string().optional().describe('期限（YYYY-MM-DD）'),
      memo: z.string().optional().describe('メモ'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    async ({ title, list_type, price, url, deadline, memo }) => {
      const err = checkTitle(title) ?? checkPrice(price) ?? checkUrl(url) ?? checkDeadline(deadline) ?? checkMemo(memo);
      if (err) return text(err);
      const type = list_type ?? 'wish';
      const maxOrder = db.prepare(
        'SELECT COALESCE(MAX(sort_order), 0) AS m FROM wish_items WHERE list_type = ?'
      ).get(type) as { m: number };
      const result = db.prepare(
        'INSERT INTO wish_items (list_type, title, price, url, deadline, memo, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(type, title.trim(), price ?? null, url || null, deadline || null, memo || null, maxOrder.m + 1);
      return text(`追加しました:\n${formatItem(getStmt.get(result.lastInsertRowid) as WishRow)}`);
    }
  );

  server.tool(
    'wish_update',
    'ウィッシュリストの項目を更新する。指定した項目だけ変わる。memo を渡すとメモ全体が差し替わる（追記したい場合は wish_list で既存メモを読み、全文を組み立てて渡すこと）。' +
      'price / url / deadline / memo は null で消去できる。done=true で完了（完了日を記録）、false で未完了に戻す。',
    {
      item_id: z.number().describe('項目ID（wish_list で確認）'),
      title: z.string().optional().describe('新しい項目名'),
      price: z.number().nullable().optional().describe('新しい価格（円）。null で消去'),
      url: z.string().nullable().optional().describe('新しい URL。null で消去'),
      deadline: z.string().nullable().optional().describe('新しい期限（YYYY-MM-DD）。null で消去'),
      memo: z.string().nullable().optional().describe('新しいメモ（全体差し替え）。null で消去'),
      done: z.boolean().optional().describe('完了状態'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async ({ item_id, title, price, url, deadline, memo, done }) => {
      const existing = getStmt.get(item_id) as WishRow | undefined;
      if (!existing) return text(`エラー: 項目 id=${item_id} は存在しません`);
      if ([title, price, url, deadline, memo, done].every(v => v === undefined)) {
        return text('エラー: 更新内容が指定されていません');
      }
      const err =
        (title !== undefined ? checkTitle(title) : null) ??
        checkPrice(price) ?? checkUrl(url) ?? checkDeadline(deadline) ?? checkMemo(memo);
      if (err) return text(err);

      const sets: string[] = [];
      const vals: unknown[] = [];
      if (title !== undefined) { sets.push('title = ?'); vals.push(title.trim()); }
      if (price !== undefined) { sets.push('price = ?'); vals.push(price); }
      if (url !== undefined) { sets.push('url = ?'); vals.push(url || null); }
      if (deadline !== undefined) { sets.push('deadline = ?'); vals.push(deadline || null); }
      if (memo !== undefined) { sets.push('memo = ?'); vals.push(memo || null); }
      if (done !== undefined && Boolean(existing.done) !== done) {
        sets.push('done = ?', 'done_at = ?');
        vals.push(done ? 1 : 0, done ? todayForDoneAt() : null);
      }
      if (sets.length > 0) {
        vals.push(item_id);
        db.prepare(`UPDATE wish_items SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
      }
      return text(`更新しました:\n${formatItem(getStmt.get(item_id) as WishRow)}`);
    }
  );

  server.tool(
    'wish_delete',
    'ウィッシュリストの項目を削除する（元に戻せない。月度の購入計画への割り当ても消える）。買った・やめた場合は削除ではなく wish_update の done=true を検討し、削除する場合は対象をユーザーに示して確認を取ること。結果に削除した内容を表示する。',
    { item_id: z.number().describe('項目ID（wish_list で確認）') },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async ({ item_id }) => {
      const existing = getStmt.get(item_id) as WishRow | undefined;
      if (!existing) return text(`エラー: 項目 id=${item_id} は存在しません`);
      db.prepare('DELETE FROM wish_items WHERE id = ?').run(item_id);
      return text(`削除しました（削除した内容）:\n${formatItem(existing)}`);
    }
  );
}
