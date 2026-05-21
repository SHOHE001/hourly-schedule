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
  /** GCal の event colorId ("1"〜"11")。未設定ならカレンダー色を使う。 */
  colorId?: string;
  /** どのテンプレから生成されたかのタグ (extendedProperties.private.scheduleTplId)。 */
  tplId?: string;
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

/** RRULE プリセット: 新規作成時にだけ使う */
export type RecurrenceFreq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

/** RFC 5545 BYDAY 値 (週次のみ使用) */
export type RecurrenceByDay = "MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU";

export type RecurrenceEnd =
  | { kind: "none" }
  | { kind: "count"; count: number }
  | { kind: "until"; untilYmd: string }; // YYYY-MM-DD (JST)

export type RecurrenceInput = {
  freq: RecurrenceFreq;
  /** WEEKLY のときだけ意味を持つ。空配列なら「曜日指定なし」= バリデーションエラー */
  byDay?: RecurrenceByDay[];
  end: RecurrenceEnd;
};

export type EventFormInput = {
  calendarId: string;
  summary: string;
  description?: string;
  date: string; // YYYY-MM-DD (JST)
  startHm: string; // HH:mm
  endHm: string; // HH:mm
  /** 新規作成時のみ使用。未指定なら単発イベント */
  recurrence?: RecurrenceInput;
  /**
   * GCal の event colorId ("1"〜"11")。
   * - 新規: 真値なら設定、null/undefined ならカレンダー既定色
   * - 編集: 真値なら上書き、null なら明示的にクリア、undefined なら変更しない
   */
  colorId?: string | null;
  /**
   * テンプレ由来の予定であることを示すタグ。新規作成時のみ使う。
   * GCal の extendedProperties.private.scheduleTplId に書き込む。
   */
  tplId?: string;
};
