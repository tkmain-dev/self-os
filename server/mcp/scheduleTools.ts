import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import db from '../db';
import { LIMITS, checkMemo, checkTitle, indent, isValidDate, isValidTime, text } from './common';

// スケジュール（schedules テーブル）の MCP ツール
// - schedule_list: 期間一覧（読み取り専用）。without_record で【記録】のない予定に絞り込み
// - schedule_create / schedule_update: 作成・更新
// - schedule_add_record: メモ末尾に【記録】段を追記（既存メモは一切書き換えない）
// - schedule_delete: 削除

export const RECORD_HEADING = '【記録】';

interface ScheduleRow {
  id: number;
  title: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  memo: string | null;
  source: string | null;
}

const COLUMNS = 'id, title, date, start_time, end_time, memo, source';

// 読み取り専用の SELECT 文。better-sqlite3 の Statement.readonly で起動時に保証する
const rangeStmt = db.prepare(
  `SELECT ${COLUMNS} FROM schedules WHERE date >= ? AND date <= ? ORDER BY date ASC, start_time ASC, id ASC`
);
// 【記録】のない予定（習慣ドラッグで作られた source='habit' の枠は除外。カレンダー画面と同じ扱い）
const withoutRecordStmt = db.prepare(
  `SELECT ${COLUMNS} FROM schedules
   WHERE date >= ? AND date <= ?
     AND (memo IS NULL OR instr(memo, '${RECORD_HEADING}') = 0)
     AND (source IS NULL OR source != 'habit')
   ORDER BY date ASC, start_time ASC, id ASC`
);
const getStmt = db.prepare(`SELECT ${COLUMNS} FROM schedules WHERE id = ?`);
for (const s of [rangeStmt, withoutRecordStmt, getStmt]) {
  if (!s.readonly) throw new Error('schedule read statements must be read-only');
}

function formatLine(r: ScheduleRow): string {
  const time = r.start_time ? `${r.start_time}${r.end_time ? `-${r.end_time}` : ''}` : '終日';
  return `- ${r.date} ${time} ${r.title} [id:${r.id}]${r.memo ? `\n  メモ: ${indent(r.memo)}` : ''}`;
}

// アプリのデイリーページは 6:00〜翌1:00 を1日のタイムラインとして扱い、6時より前の時刻は翌日扱い
// （DailyPage.tsx の timeToGridMinutes と同じ規則）。例: 23:30〜00:30 は日付をまたぐ正しい予定。
const DAY_START_HOUR = 6;
function toDayMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h < DAY_START_HOUR ? h + 24 : h) * 60 + m;
}

/**
 * 時刻を検証する。format には今回渡された値だけを入れる（既存データの形式は問わない）。
 * 順序は、開始・終了のどちらかが今回渡された場合に、確定後の値で確認する。
 */
function checkTimes(
  given: { start?: string | null; end?: string | null },
  final: { start: string | null; end: string | null }
): string | null {
  if (given.start && !isValidTime(given.start)) return 'エラー: start_time は HH:MM 形式（00:00〜23:59）で指定してください';
  if (given.end && !isValidTime(given.end)) return 'エラー: end_time は HH:MM 形式（00:00〜23:59）で指定してください';
  if (given.start === undefined && given.end === undefined) return null;
  if (final.end !== null && final.start === null) return 'エラー: end_time を指定する場合は start_time も必要です';
  if (final.start !== null && final.end !== null && isValidTime(final.start) && isValidTime(final.end) &&
      toDayMinutes(final.end) <= toDayMinutes(final.start)) {
    return 'エラー: end_time は start_time より後にしてください（6:00 より前の時刻は翌日扱い。例: 23:30〜00:30 は可）';
  }
  return null;
}

/** 既存メモを保ったまま末尾に【記録】段を足したメモを返す */
export function appendRecord(memo: string | null, record: string): string {
  const block = `${RECORD_HEADING}\n${record.trim()}`;
  const base = (memo ?? '').replace(/\s+$/, '');
  return base ? `${base}\n\n${block}` : block;
}

export function registerScheduleTools(server: McpServer): void {
  server.tool(
    'schedule_list',
    'アプリ内のスケジュール（予定）を期間指定で一覧取得する（読み取り専用）。from〜to の両端の日を含む。日付・開始時刻順で返す。' +
      'without_record=true で「メモに【記録】がまだない予定」だけに絞り込む（習慣の枠は除外）。',
    {
      from: z.string().describe('開始日（YYYY-MM-DD、この日を含む）'),
      to: z.string().describe('終了日（YYYY-MM-DD、この日を含む）'),
      without_record: z.boolean().optional().describe('true: 【記録】のない予定だけを返す（習慣の枠は除外）。省略時は全件'),
    },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    async ({ from, to, without_record }) => {
      if (!isValidDate(from) || !isValidDate(to)) {
        return text('エラー: from / to は実在する日付を YYYY-MM-DD 形式で指定してください');
      }
      if (from > to) return text('エラー: from は to 以前の日付を指定してください');
      const rows = (without_record ? withoutRecordStmt : rangeStmt).all(from, to) as ScheduleRow[];
      const label = without_record ? `${RECORD_HEADING}のない予定` : '予定';
      if (rows.length === 0) return text(`${from} 〜 ${to} の${label}はありません`);
      return text(`${from} 〜 ${to} の${label}（${rows.length}件）\n${rows.map(formatLine).join('\n')}`);
    }
  );

  server.tool(
    'schedule_create',
    '予定を新規作成する。時刻を省略すると終日の予定になる。作成前に schedule_list で同じ予定がないか確認すること。',
    {
      title: z.string().describe('予定のタイトル'),
      date: z.string().describe('日付（YYYY-MM-DD）'),
      start_time: z.string().optional().describe('開始時刻（HH:MM）。省略時は終日'),
      end_time: z.string().optional().describe('終了時刻（HH:MM）。start_time より後'),
      memo: z.string().optional().describe('メモ（事前の予定メモ）'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    async ({ title, date, start_time, end_time, memo }) => {
      const err =
        checkTitle(title) ??
        (isValidDate(date) ? null : 'エラー: date は実在する日付を YYYY-MM-DD 形式で指定してください') ??
        checkTimes({ start: start_time, end: end_time }, { start: start_time ?? null, end: end_time ?? null }) ??
        checkMemo(memo);
      if (err) return text(err);
      const result = db.prepare(
        'INSERT INTO schedules (title, date, start_time, end_time, memo) VALUES (?, ?, ?, ?, ?)'
      ).run(title.trim(), date, start_time ?? null, end_time ?? null, memo || null);
      const row = getStmt.get(result.lastInsertRowid) as ScheduleRow;
      return text(`作成しました:\n${formatLine(row)}`);
    }
  );

  server.tool(
    'schedule_update',
    '予定を更新する。指定した項目だけ変わる。memo を渡すとメモ全体が差し替わるため、事後の記録を足すときは schedule_update ではなく schedule_add_record を使うこと。' +
      'start_time / end_time / memo は null で消去できる。',
    {
      schedule_id: z.number().describe('予定ID（schedule_list で確認）'),
      title: z.string().optional().describe('新しいタイトル'),
      date: z.string().optional().describe('新しい日付（YYYY-MM-DD）'),
      start_time: z.string().nullable().optional().describe('新しい開始時刻（HH:MM）。null で終日にする'),
      end_time: z.string().nullable().optional().describe('新しい終了時刻（HH:MM）。null で消去'),
      memo: z.string().nullable().optional().describe('新しいメモ（全体差し替え）。null で消去'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async ({ schedule_id, title, date, start_time, end_time, memo }) => {
      const existing = getStmt.get(schedule_id) as ScheduleRow | undefined;
      if (!existing) return text(`エラー: 予定 id=${schedule_id} は存在しません`);
      if ([title, date, start_time, end_time, memo].every(v => v === undefined)) {
        return text('エラー: 更新内容が指定されていません');
      }
      const next = {
        title: title !== undefined ? title.trim() : existing.title,
        date: date ?? existing.date,
        // 開始時刻を消す（終日にする）ときは終了時刻も消す
        start_time: start_time !== undefined ? start_time : existing.start_time,
        end_time: end_time !== undefined ? end_time : start_time === null ? null : existing.end_time,
        memo: memo !== undefined ? (memo || null) : existing.memo,
      };
      const err =
        (title !== undefined ? checkTitle(title) : null) ??
        (isValidDate(next.date) ? null : 'エラー: date は実在する日付を YYYY-MM-DD 形式で指定してください') ??
        checkTimes({ start: start_time, end: end_time }, { start: next.start_time, end: next.end_time }) ??
        checkMemo(next.memo);
      if (err) return text(err);
      db.prepare(
        'UPDATE schedules SET title = ?, date = ?, start_time = ?, end_time = ?, memo = ? WHERE id = ?'
      ).run(next.title, next.date, next.start_time, next.end_time, next.memo, schedule_id);
      return text(`更新しました:\n${formatLine(getStmt.get(schedule_id) as ScheduleRow)}`);
    }
  );

  server.tool(
    'schedule_add_record',
    `予定のメモ末尾に「${RECORD_HEADING}」の段を追記する（事後の記録用）。既存のメモ（事前の予定メモや過去の${RECORD_HEADING}）は一切書き換えず、その下に新しい段を足す。` +
      '同じ予定に複数回記録すると段が増える。',
    {
      schedule_id: z.number().describe('予定ID（schedule_list で確認）'),
      record: z.string().describe(`記録の本文（見出し「${RECORD_HEADING}」は自動で付く）`),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    async ({ schedule_id, record }) => {
      const existing = getStmt.get(schedule_id) as ScheduleRow | undefined;
      if (!existing) return text(`エラー: 予定 id=${schedule_id} は存在しません`);
      if (!record.trim()) return text('エラー: record が空です');
      if (record.trim().length > LIMITS.record) return text(`エラー: record は ${LIMITS.record} 文字以内で指定してください`);
      const memo = appendRecord(existing.memo, record);
      const err = checkMemo(memo);
      if (err) return text(`${err}（追記後のメモ全体）`);
      db.prepare('UPDATE schedules SET memo = ? WHERE id = ?').run(memo, schedule_id);
      return text(`記録しました:\n${formatLine(getStmt.get(schedule_id) as ScheduleRow)}`);
    }
  );

  server.tool(
    'schedule_delete',
    '予定を削除する（元に戻せない）。実行前に対象の予定をユーザーに示して確認を取ること。結果に削除した内容を表示する。',
    { schedule_id: z.number().describe('予定ID（schedule_list で確認）') },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async ({ schedule_id }) => {
      const existing = getStmt.get(schedule_id) as ScheduleRow | undefined;
      if (!existing) return text(`エラー: 予定 id=${schedule_id} は存在しません`);
      db.prepare('DELETE FROM schedules WHERE id = ?').run(schedule_id);
      return text(`削除しました（削除した内容）:\n${formatLine(existing)}`);
    }
  );
}
