// アプリ全体で使う型

export type CalendarSummary = {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  foregroundColor?: string;
  accessRole?: string;
};

export type CalendarEvent = {
  id: string;
  calendarId: string;
  calendarColor?: string;
  summary: string;
  description?: string;
  /** ISO 8601 (UTC または timeZone 付き) */
  startIso: string;
  endIso: string;
  /** 終日イベント (date のみ) */
  allDay?: boolean;
  htmlLink?: string;
};

export type FetchEventsResult = {
  events: CalendarEvent[];
  /** カレンダー単位の取得失敗（id → メッセージ） */
  failures: { calendarId: string; calendarSummary?: string; message: string }[];
};

export type EventFormInput = {
  calendarId: string;
  summary: string;
  description?: string;
  date: string; // YYYY-MM-DD (JST)
  startHm: string; // HH:mm
  endHm: string; // HH:mm
};
