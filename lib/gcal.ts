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
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
};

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
};

export async function createEvent(
  accessToken: string,
  calendarId: string,
  payload: GcalEventWritePayload,
): Promise<{ id: string }> {
  const data = await gcalFetch<{ id: string }>(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      body: JSON.stringify({
        summary: payload.summary,
        description: payload.description,
        start: { dateTime: payload.startIso, timeZone: "Asia/Tokyo" },
        end: { dateTime: payload.endIso, timeZone: "Asia/Tokyo" },
      }),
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

  await gcalFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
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
