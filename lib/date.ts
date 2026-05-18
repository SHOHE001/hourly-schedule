// JST 固定の日付ユーティリティ
// - URL の `date` クエリは YYYY-MM-DD（JST 暦日）
// - GCal API は RFC3339 で扱う

const JST_OFFSET_MIN = 9 * 60;

/** JST の「今日」を YYYY-MM-DD で返す */
export function todayJst(): string {
  return toJstYmd(new Date());
}

/** Date → JST の YYYY-MM-DD */
export function toJstYmd(d: Date): string {
  const jst = new Date(d.getTime() + JST_OFFSET_MIN * 60_000);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** YYYY-MM-DD（JST 暦日）→ その日の JST 00:00 / 翌 00:00 の UTC Date を返す */
export function jstDayRange(ymd: string): { startUtc: Date; endUtc: Date } {
  const [y, m, d] = ymd.split("-").map(Number);
  // JST 00:00 = UTC の前日 15:00
  const startUtc = new Date(Date.UTC(y, m - 1, d, -9, 0, 0, 0));
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60_000);
  return { startUtc, endUtc };
}

/** YYYY-MM-DD に日数を加減 */
export function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return toJstYmd(new Date(base.getTime() - JST_OFFSET_MIN * 60_000));
}

const WEEKDAY_JA = ["日", "月", "火", "水", "木", "金", "土"];

/** YYYY-MM-DD → "2026-05-18 (月)" */
export function formatYmdWithWeekday(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${ymd} (${WEEKDAY_JA[w]})`;
}

/** "HH:mm" (JST) → その日の UTC ISO string */
export function jstHmToUtcIso(ymd: string, hm: string): string {
  const [hh, mm] = hm.split(":").map(Number);
  const [y, m, d] = ymd.split("-").map(Number);
  // JST hh:mm → UTC = hh-9:mm
  const utc = new Date(Date.UTC(y, m - 1, d, hh - 9, mm, 0, 0));
  return utc.toISOString();
}

/** UTC ISO → JST "HH:mm" */
export function utcIsoToJstHm(iso: string): string {
  const t = new Date(iso);
  const jst = new Date(t.getTime() + JST_OFFSET_MIN * 60_000);
  return `${String(jst.getUTCHours()).padStart(2, "0")}:${String(jst.getUTCMinutes()).padStart(2, "0")}`;
}

/** UTC ISO → その日の JST 00:00 起点の「分」 */
export function utcIsoToJstMinutesOfDay(iso: string, ymd: string): number {
  const { startUtc } = jstDayRange(ymd);
  const t = new Date(iso);
  return Math.round((t.getTime() - startUtc.getTime()) / 60_000);
}

/** 30 分刻みの "HH:mm" を 0:00..23:30 まで生成 */
export function halfHourSlots(): string[] {
  const out: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      out.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  return out;
}
