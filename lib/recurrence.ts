// RRULE (RFC 5545) 変換 + バリデーション
// - Google Calendar API の `recurrence` フィールドは "RRULE:..." 文字列の配列を受け取る
// - JST 固定の運用なので UNTIL は JST 暦日の終端 (23:59:59) を UTC に変換した
//   `YYYYMMDDTHHMMSSZ` (basic format) で出力する

import { jstHmToUtcIso } from "@/lib/date";
import type {
  RecurrenceByDay,
  RecurrenceFreq,
  RecurrenceInput,
} from "@/lib/types";

const VALID_FREQS: ReadonlySet<RecurrenceFreq> = new Set([
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "YEARLY",
]);

const VALID_BYDAY: ReadonlySet<RecurrenceByDay> = new Set([
  "MO",
  "TU",
  "WE",
  "TH",
  "FR",
  "SA",
  "SU",
]);

/** YYYY-MM-DD (JST) の終端 (23:59:59) を UTC の `YYYYMMDDTHHMMSSZ` に変換 */
export function jstUntilYmdToRRuleUntil(untilYmd: string): string {
  // JST 23:59:59 を UTC ISO に
  const iso = jstHmToUtcIso(untilYmd, "23:59");
  // jstHmToUtcIso は秒 00 なので、秒 59 を組み込むために再計算
  const baseUtc = new Date(iso);
  baseUtc.setUTCSeconds(59);
  const y = baseUtc.getUTCFullYear();
  const m = String(baseUtc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(baseUtc.getUTCDate()).padStart(2, "0");
  const hh = String(baseUtc.getUTCHours()).padStart(2, "0");
  const mm = String(baseUtc.getUTCMinutes()).padStart(2, "0");
  const ss = String(baseUtc.getUTCSeconds()).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

/**
 * バリデーション
 * - freq が不正 → エラー
 * - WEEKLY で byDay が空 / 不正 → エラー
 * - end.kind === "count" で count <= 0 / 整数でない → エラー
 * - end.kind === "until" で形式不正 / 過去日 → エラー
 * 問題なければ null
 */
export function validateRecurrence(input: RecurrenceInput): string | null {
  if (!VALID_FREQS.has(input.freq)) {
    return "繰り返し種別が不正です";
  }

  if (input.freq === "WEEKLY") {
    if (!input.byDay || input.byDay.length === 0) {
      return "毎週の場合は曜日を 1 つ以上選択してください";
    }
    for (const d of input.byDay) {
      if (!VALID_BYDAY.has(d)) {
        return "曜日指定が不正です";
      }
    }
  }

  const end = input.end;
  if (end.kind === "count") {
    if (!Number.isInteger(end.count) || end.count <= 0) {
      return "回数は 1 以上の整数を指定してください";
    }
    if (end.count > 999) {
      return "回数は 999 以下にしてください";
    }
  } else if (end.kind === "until") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end.untilYmd)) {
      return "終了日の形式が不正です (YYYY-MM-DD)";
    }
    // 過去日チェック (JST の今日と比較)
    const [y, m, d] = end.untilYmd.split("-").map(Number);
    const untilUtcMidnight = new Date(Date.UTC(y, m - 1, d));
    if (Number.isNaN(untilUtcMidnight.getTime())) {
      return "終了日が不正な日付です";
    }
    // 今日の JST 暦日 00:00 (UTC で見ると前日 15:00) より前ならエラー
    const now = new Date();
    const todayJstMidnightUtc = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        -9,
        0,
        0,
        0,
      ),
    );
    if (untilUtcMidnight.getTime() < todayJstMidnightUtc.getTime() - 24 * 3600_000) {
      return "終了日は今日以降を指定してください";
    }
  }

  return null;
}

/**
 * RecurrenceInput を Google Calendar API の `recurrence` 配列 (= ["RRULE:..."]) に変換
 * - 呼び出し側は事前に validateRecurrence で OK 確認していること
 */
export function toRRuleStrings(input: RecurrenceInput): string[] {
  const parts: string[] = [`FREQ=${input.freq}`];

  if (input.freq === "WEEKLY" && input.byDay && input.byDay.length > 0) {
    parts.push(`BYDAY=${input.byDay.join(",")}`);
  }

  const end = input.end;
  if (end.kind === "count") {
    parts.push(`COUNT=${end.count}`);
  } else if (end.kind === "until") {
    parts.push(`UNTIL=${jstUntilYmdToRRuleUntil(end.untilYmd)}`);
  }

  return [`RRULE:${parts.join(";")}`];
}
