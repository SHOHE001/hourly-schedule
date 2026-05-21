// Google Calendar API v3 ラッパ (fetch 直叩き、DB なし)

import type { CalendarEvent, CalendarSummary, FetchEventsResult } from "@/lib/types";
import { jstDayRange } from "@/lib/date";

const BASE = "https://www.googleapis.com/calendar/v3";

class GcalUnauthorizedError extends Error {
  constructor(message = "GCal 401 Unauthorized") {
    super(message);
    this.name = "GcalUnauthorizedError";
  }
}

async function gcalFetch<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  if (res.status === 401) {
    throw new GcalUnauthorizedError();
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GCal ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export { GcalUnauthorizedError };

// ---------- カレンダー一覧 ----------

type RawCalendarListEntry = {
  id: string;
  summary?: string;
  summaryOverride?: string;
  primary?: boolean;
  backgroundColor?: string;
  foregroundColor?: string;
  accessRole?: string;
  selected?: boolean;
  hidden?: boolean;
  deleted?: boolean;
};

export async function fetchCalendarList(accessToken: string): Promise<CalendarSummary[]> {
  const data = await gcalFetch<{ items?: RawCalendarListEntry[] }>(
    accessToken,
    "/users/me/calendarList?minAccessRole=writer&showHidden=false",
  );
  return (data.items ?? [])
    .filter((c) => !c.deleted && !c.hidden)
    .map((c) => ({
      id: c.id,
      summary: c.summaryOverride ?? c.summary ?? c.id,
      primary: c.primary,
      backgroundColor: c.backgroundColor,
      foregroundColor: c.foregroundColor,
      accessRole: c.accessRole,
    }));
}

// ---------- イベント取得 ----------

type RawEvent = {
  id: string;
  summary?: string;
  description?: string;
  htmlLink?: string;
  status?: string;
  colorId?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  extendedProperties?: {
    private?: Record<string, string>;
    shared?: Record<string, string>;
  };
};

/** extendedProperties.private のキー名 (テンプレ ID タグ) */
const TPL_ID_KEY = "scheduleTplId";

function mapRawEvent(raw: RawEvent, cal: CalendarSummary): CalendarEvent | null {
  if (raw.status === "cancelled") return null;
  const startDt = raw.start?.dateTime;
  const endDt = raw.end?.dateTime;
  const startDate = raw.start?.date;
  const endDate = raw.end?.date;

  let startIso: string;
  let endIso: string;
  let allDay = false;

  if (startDt && endDt) {
    startIso = startDt;
    endIso = endDt;
  } else if (startDate && endDate) {
    // 終日イベントはその日 00:00 JST 起点として扱う
    startIso = new Date(`${startDate}T00:00:00+09:00`).toISOString();
    endIso = new Date(`${endDate}T00:00:00+09:00`).toISOString();
    allDay = true;
  } else {
    return null;
  }

  return {
    id: raw.id,
    calendarId: cal.id,
    calendarColor: cal.backgroundColor,
    colorId: raw.colorId,
    tplId: raw.extendedProperties?.private?.[TPL_ID_KEY],
    summary: raw.summary ?? "(無題)",
    description: raw.description,
    startIso,
    endIso,
    allDay,
    htmlLink: raw.htmlLink,
  };
}

/** 1 カレンダーの 1 日分を取得 */
async function fetchEventsOfCalendarForDay(
  accessToken: string,
  cal: CalendarSummary,
  ymd: string,
): Promise<CalendarEvent[]> {
  const { startUtc, endUtc } = jstDayRange(ymd);
  const params = new URLSearchParams({
    timeMin: startUtc.toISOString(),
    timeMax: endUtc.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });
  const data = await gcalFetch<{ items?: RawEvent[] }>(
    accessToken,
    `/calendars/${encodeURIComponent(cal.id)}/events?${params.toString()}`,
  );
  return (data.items ?? [])
    .map((r) => mapRawEvent(r, cal))
    .filter((e): e is CalendarEvent => e !== null);
}

/** すべてのカレンダーを並列取得。1つ失敗しても他は返す */
export async function fetchEventsForDay(
  accessToken: string,
  ymd: string,
): Promise<FetchEventsResult> {
  const calendars = await fetchCalendarList(accessToken);
  const results = await Promise.allSettled(
    calendars.map((cal) => fetchEventsOfCalendarForDay(accessToken, cal, ymd)),
  );

  const events: CalendarEvent[] = [];
  const failures: FetchEventsResult["failures"] = [];

  results.forEach((r, i) => {
    const cal = calendars[i];
    if (r.status === "fulfilled") {
      events.push(...r.value);
    } else {
      if (r.reason instanceof GcalUnauthorizedError) {
        // 401 は呼び元で扱う
        throw r.reason;
      }
      failures.push({
        calendarId: cal.id,
        calendarSummary: cal.summary,
        message: r.reason?.message ?? "unknown error",
      });
    }
  });

  events.sort((a, b) => a.startIso.localeCompare(b.startIso));
  return { events, failures };
}

// ---------- 作成 / 更新 ----------

export type GcalEventWritePayload = {
  summary: string;
  description?: string;
  /** UTC ISO */
  startIso: string;
  endIso: string;
  /** RFC 5545 RRULE 配列 (例: ["RRULE:FREQ=WEEKLY;BYDAY=MO,WE"]) */
  recurrence?: string[];
  /**
   * GCal event colorId ("1"〜"11")。
   * - createEvent: 真値の時だけ送る
   * - patchEvent: null を渡すと明示的にクリア (カレンダー既定色に戻す)
   */
  colorId?: string | null;
  /** 新規作成時のみ。extendedProperties.private.scheduleTplId に書き込まれる。 */
  tplId?: string;
};

export async function createEvent(
  accessToken: string,
  calendarId: string,
  payload: GcalEventWritePayload,
): Promise<{ id: string }> {
  const body: Record<string, unknown> = {
    summary: payload.summary,
    description: payload.description,
    start: { dateTime: payload.startIso, timeZone: "Asia/Tokyo" },
    end: { dateTime: payload.endIso, timeZone: "Asia/Tokyo" },
  };
  if (payload.recurrence && payload.recurrence.length > 0) {
    body.recurrence = payload.recurrence;
  }
  if (payload.colorId) {
    body.colorId = payload.colorId;
  }
  if (payload.tplId) {
    body.extendedProperties = { private: { [TPL_ID_KEY]: payload.tplId } };
  }
  const data = await gcalFetch<{ id: string }>(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
  return { id: data.id };
}

export async function patchEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  payload: Partial<GcalEventWritePayload>,
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (payload.summary !== undefined) body.summary = payload.summary;
  if (payload.description !== undefined) body.description = payload.description;
  if (payload.startIso) body.start = { dateTime: payload.startIso, timeZone: "Asia/Tokyo" };
  if (payload.endIso) body.end = { dateTime: payload.endIso, timeZone: "Asia/Tokyo" };
  // colorId は undefined だと触らない / null だとクリア / 真値だと上書き
  if (payload.colorId !== undefined) body.colorId = payload.colorId;

  await gcalFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

/**
 * 指定 tplId が付いた予定を全カレンダー横断で検索し、colorId を一括更新する。
 * - colorId: 真値で上書き / null でカレンダー既定色に戻す
 * - 戻り値: 更新できた件数
 * - 取得失敗したカレンダー (404/権限不足等) はスキップ。401 は throw。
 */
export async function propagateColorByTplId(
  accessToken: string,
  tplId: string,
  colorId: string | null,
): Promise<number> {
  if (!tplId) return 0;
  const calendars = await fetchCalendarList(accessToken);

  // 各カレンダーで privateExtendedProperty フィルタ検索
  const params = new URLSearchParams({
    privateExtendedProperty: `${TPL_ID_KEY}=${tplId}`,
    maxResults: "2500",
    showDeleted: "false",
    singleEvents: "false", // 繰り返し親もそのまま patch する (instance は親経由で色反映)
  });

  // カレンダーごとに検索 → 見つかった分だけ patch (色のみ)
  let updated = 0;
  const searchResults = await Promise.allSettled(
    calendars.map(async (cal) => {
      const data = await gcalFetch<{ items?: RawEvent[] }>(
        accessToken,
        `/calendars/${encodeURIComponent(cal.id)}/events?${params.toString()}`,
      );
      return { cal, items: data.items ?? [] };
    }),
  );

  for (const r of searchResults) {
    if (r.status !== "fulfilled") {
      // 401 は throw して呼び元に伝える
      if (r.reason instanceof GcalUnauthorizedError) throw r.reason;
      continue;
    }
    const { cal, items } = r.value;
    for (const ev of items) {
      if (ev.status === "cancelled") continue;
      try {
        await patchEvent(accessToken, cal.id, ev.id, { colorId });
        updated++;
      } catch (e) {
        if (e instanceof GcalUnauthorizedError) throw e;
        // 他の失敗 (404 等) は寡黙にスキップ
      }
    }
  }
  return updated;
}

/** 別カレンダーへ移動 */
export async function moveEvent(
  accessToken: string,
  fromCalendarId: string,
  toCalendarId: string,
  eventId: string,
): Promise<void> {
  await gcalFetch(
    accessToken,
    `/calendars/${encodeURIComponent(fromCalendarId)}/events/${encodeURIComponent(eventId)}/move?destination=${encodeURIComponent(toCalendarId)}`,
    { method: "POST" },
  );
}

// ---------- 削除 ----------

/**
 * イベント削除。
 * - 204: 正常削除
 * - 404 / 410: 既に消えている → 成功扱い (寛容)
 * - 401: GcalUnauthorizedError throw
 * - その他: Error throw
 *
 * 繰り返しイベントの場合、親 eventId を渡すと全インスタンスが削除される。
 * (このインスタンスだけ / 以降すべては YAGNI のため非対応)
 */
export async function deleteEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<void> {
  const res = await fetch(
    `${BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    },
  );

  if (res.status === 401) {
    throw new GcalUnauthorizedError();
  }
  // 204: No Content (削除成功), 404/410: 既に消えている → 成功扱い
  if (res.status === 204 || res.status === 404 || res.status === 410) {
    return;
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GCal ${res.status}: ${text || res.statusText}`);
  }
}
