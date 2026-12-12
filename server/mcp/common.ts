// MCP ツール共通のヘルパー（応答整形・入力チェック）

export function text(s: string) {
  return { content: [{ type: 'text' as const, text: s }] };
}

/** 実在する日付の YYYY-MM-DD か */
export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** HH:MM（00:00〜23:59）か */
export function isValidTime(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** http(s) の URL か */
export function isValidUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const LIMITS = {
  title: 200,
  memo: 20000,
  record: 5000,
  url: 2000,
  price: 1_000_000_000,
} as const;

/** タイトル検証。問題があればエラーメッセージ、なければ null */
export function checkTitle(title: string): string | null {
  if (!title.trim()) return 'エラー: title が空です';
  if (title.trim().length > LIMITS.title) return `エラー: title は ${LIMITS.title} 文字以内で指定してください`;
  return null;
}

/** メモ検証 */
export function checkMemo(memo: string | null | undefined): string | null {
  if (memo && memo.length > LIMITS.memo) return `エラー: memo は ${LIMITS.memo} 文字以内で指定してください`;
  return null;
}

/** 複数行テキストを箇条書きの下にぶら下げる形に字下げ */
export function indent(s: string, pad = '  '): string {
  return s.replace(/\n/g, `\n${pad}`);
}
