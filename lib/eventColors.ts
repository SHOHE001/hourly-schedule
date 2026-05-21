// Google Calendar の event 色パレット (固定 11 色)
// API リファレンス: https://developers.google.com/calendar/api/v3/reference/colors/get
// id は GCal の colorId とそのまま対応する。

export type EventColorEntry = {
  id: string;
  background: string;
  foreground: string;
  label: string;
};

export const EVENT_COLORS: EventColorEntry[] = [
  { id: "1",  background: "#a4bdfc", foreground: "#1d1d1d", label: "ラベンダー" },
  { id: "2",  background: "#7ae7bf", foreground: "#1d1d1d", label: "セージ" },
  { id: "3",  background: "#dbadff", foreground: "#1d1d1d", label: "グレープ" },
  { id: "4",  background: "#ff887c", foreground: "#1d1d1d", label: "フラミンゴ" },
  { id: "5",  background: "#fbd75b", foreground: "#1d1d1d", label: "バナナ" },
  { id: "6",  background: "#ffb878", foreground: "#1d1d1d", label: "ミカン" },
  { id: "7",  background: "#46d6db", foreground: "#1d1d1d", label: "ピーコック" },
  { id: "8",  background: "#e1e1e1", foreground: "#1d1d1d", label: "グラファイト" },
  { id: "9",  background: "#5484ed", foreground: "#1d1d1d", label: "ブルーベリー" },
  { id: "10", background: "#51b749", foreground: "#1d1d1d", label: "バジル" },
  { id: "11", background: "#dc2127", foreground: "#1d1d1d", label: "トマト" },
];

export function colorById(id: string | undefined | null): EventColorEntry | undefined {
  if (!id) return undefined;
  return EVENT_COLORS.find((c) => c.id === id);
}

/** 表示用の背景色を解決。イベント色 > カレンダー色 > 既定色 の順。 */
export function eventDisplayColor(
  colorId: string | undefined | null,
  calendarColor: string | undefined,
  fallback = "#4f46e5",
): string {
  return colorById(colorId)?.background ?? calendarColor ?? fallback;
}
