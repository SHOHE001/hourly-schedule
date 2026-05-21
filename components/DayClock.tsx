"use client";

// 24 時間円型ビュー
// - 真上を 0:00 として時計回りに 24 時間を 1 周描画
// - 6:00 が右、12:00 が真下、18:00 が左
// - 同時刻で重なるイベントは外側の同心リングへ greedy に退避
// - 終日イベントは円の上部 chip 行として表示

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { CalendarEvent, CalendarSummary } from "@/lib/types";
import {
  utcIsoToJstHm,
  utcIsoToJstMinutesOfDay,
} from "@/lib/date";
import { eventDisplayColor } from "@/lib/eventColors";
import { dayDialog } from "@/components/dayDialogStore";

const TWO_PI = Math.PI * 2;
const DAY_MIN = 24 * 60;
const MIN_ARC_MIN = 6; // 最低 6 分の弧長を確保 (極端に短い予定でも可視に)

// SVG 幾何
const VIEW = 200; // viewBox 半径
const INNER_R = 88; // 最内リングの内径
const RING_WIDTH = 20;
const RING_GAP = 2;

type Norm = {
  event: CalendarEvent;
  startMin: number;
  endMin: number;
};

/** 0:00 を真上、時計回りに 24h で 1 周する角度 (rad) */
function angleAt(minute: number): number {
  return (minute / DAY_MIN) * TWO_PI - Math.PI / 2;
}

function polar(r: number, minute: number): { x: number; y: number } {
  const a = angleAt(minute);
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

/** ドーナツ扇形 path を生成 */
function donutArcPath(
  startMin: number,
  endMin: number,
  rInner: number,
  rOuter: number,
): string {
  const sweepMin = Math.max(MIN_ARC_MIN, endMin - startMin);
  const eMin = startMin + sweepMin;
  const largeArc = sweepMin > DAY_MIN / 2 ? 1 : 0;

  const p0 = polar(rOuter, startMin);
  const p1 = polar(rOuter, eMin);
  const p2 = polar(rInner, eMin);
  const p3 = polar(rInner, startMin);

  // M p0 -> A 外周 (cw) -> L p2 -> A 内周 (ccw) -> Z
  return [
    `M ${p0.x.toFixed(3)} ${p0.y.toFixed(3)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p1.x.toFixed(3)} ${p1.y.toFixed(3)}`,
    `L ${p2.x.toFixed(3)} ${p2.y.toFixed(3)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p3.x.toFixed(3)} ${p3.y.toFixed(3)}`,
    "Z",
  ].join(" ");
}

/** start 昇順ソート + greedy packing で重なりを別リングへ */
function packIntoRings(items: Norm[]): Norm[][] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin);
  const rings: Norm[][] = [];
  const ringEnds: number[] = [];
  for (const it of sorted) {
    let placed = false;
    for (let i = 0; i < rings.length; i++) {
      if (ringEnds[i] <= it.startMin) {
        rings[i].push(it);
        ringEnds[i] = Math.max(it.startMin + MIN_ARC_MIN, it.endMin);
        placed = true;
        break;
      }
    }
    if (!placed) {
      rings.push([it]);
      ringEnds.push(Math.max(it.startMin + MIN_ARC_MIN, it.endMin));
    }
  }
  return rings;
}

type Tip = {
  x: number;
  y: number;
  event: CalendarEvent;
} | null;

export function DayClock({
  date,
  events,
  calendars,
}: {
  date: string;
  events: CalendarEvent[];
  calendars: CalendarSummary[];
}) {
  const [tip, setTip] = useState<Tip>(null);

  const { allDay, rings } = useMemo(() => {
    const allDay = events.filter((e) => e.allDay);
    const timed = events.filter((e) => !e.allDay);
    const normalized: Norm[] = timed.map((e) => {
      const s = Math.max(
        0,
        Math.min(DAY_MIN, utcIsoToJstMinutesOfDay(e.startIso, date)),
      );
      const en = Math.max(
        0,
        Math.min(DAY_MIN, utcIsoToJstMinutesOfDay(e.endIso, date)),
      );
      return { event: e, startMin: s, endMin: Math.max(s, en) };
    });
    return { allDay, rings: packIntoRings(normalized) };
  }, [events, date]);

  return (
    <div className="rounded-lg border bg-card p-3">
      {allDay.length > 0 && (
        <div className="mb-3 space-y-1">
          <div className="text-xs text-muted-foreground">終日</div>
          <div className="flex flex-wrap gap-1">
            {allDay.map((e) => (
              <button
                key={`${e.calendarId}:${e.id}`}
                type="button"
                onClick={() =>
                  dayDialog.openEdit({ event: e, date, calendars })
                }
                className="rounded px-2 py-0.5 text-xs text-white"
                style={{ backgroundColor: eventDisplayColor(e.colorId, e.calendarColor) }}
              >
                {e.summary}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="relative mx-auto" style={{ maxWidth: 480 }}>
        <svg
          viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
          className="block w-full h-auto"
          role="img"
          aria-label={`${date} の 24 時間円型ビュー`}
        >
          {/* 背景: 最外リング */}
          <circle
            cx={0}
            cy={0}
            r={INNER_R + rings.length * (RING_WIDTH + RING_GAP) + 6}
            fill="hsl(var(--muted) / 0.25)"
            stroke="hsl(var(--border))"
            strokeWidth={0.5}
          />

          {/* 同心リングのガイド */}
          {rings.map((_, i) => {
            const r = INNER_R + i * (RING_WIDTH + RING_GAP);
            return (
              <g key={`ring-${i}`}>
                <circle
                  cx={0}
                  cy={0}
                  r={r}
                  fill="none"
                  stroke="hsl(var(--border))"
                  strokeWidth={0.5}
                />
                <circle
                  cx={0}
                  cy={0}
                  r={r + RING_WIDTH}
                  fill="none"
                  stroke="hsl(var(--border))"
                  strokeWidth={0.5}
                />
              </g>
            );
          })}

          {/* 放射状目盛 (3h 刻み) */}
          {Array.from({ length: 8 }, (_, i) => i * 3).map((h) => {
            const m = h * 60;
            const rOuter =
              INNER_R + Math.max(rings.length, 1) * (RING_WIDTH + RING_GAP) + 4;
            const rInner = INNER_R - 6;
            const p1 = polar(rInner, m);
            const p2 = polar(rOuter, m);
            return (
              <line
                key={`tick-${h}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="hsl(var(--border))"
                strokeWidth={0.8}
              />
            );
          })}

          {/* 主要時刻ラベル (0/6/12/18) */}
          {[0, 6, 12, 18].map((h) => {
            const p = polar(INNER_R - 18, h * 60);
            return (
              <text
                key={`label-${h}`}
                x={p.x}
                y={p.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-muted-foreground"
                style={{ fontSize: 11, fontVariantNumeric: "tabular-nums" }}
              >
                {String(h).padStart(2, "0")}
              </text>
            );
          })}

          {/* イベント円弧 */}
          {rings.map((ring, ringIdx) => {
            const rInner = INNER_R + ringIdx * (RING_WIDTH + RING_GAP);
            const rOuter = rInner + RING_WIDTH;
            return (
              <g key={`ring-arcs-${ringIdx}`}>
                {ring.map((it) => {
                  const d = donutArcPath(
                    it.startMin,
                    it.endMin,
                    rInner,
                    rOuter,
                  );
                  const fill = eventDisplayColor(it.event.colorId, it.event.calendarColor);
                  return (
                    <path
                      key={`${it.event.calendarId}:${it.event.id}`}
                      d={d}
                      fill={fill}
                      stroke="hsl(var(--card))"
                      strokeWidth={0.8}
                      className="cursor-pointer transition-[filter] hover:[filter:brightness(1.1)] focus:outline-none"
                      tabIndex={0}
                      role="button"
                      aria-label={`${it.event.summary} ${utcIsoToJstHm(it.event.startIso)}-${utcIsoToJstHm(it.event.endIso)}`}
                      onClick={() =>
                        dayDialog.openEdit({
                          event: it.event,
                          date,
                          calendars,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          dayDialog.openEdit({
                            event: it.event,
                            date,
                            calendars,
                          });
                        }
                      }}
                      onMouseEnter={(e) =>
                        setTip({
                          x: e.clientX,
                          y: e.clientY,
                          event: it.event,
                        })
                      }
                      onMouseMove={(e) =>
                        setTip({
                          x: e.clientX,
                          y: e.clientY,
                          event: it.event,
                        })
                      }
                      onMouseLeave={() => setTip(null)}
                    />
                  );
                })}
              </g>
            );
          })}

          {/* 中央: 日付表示 */}
          <text
            x={0}
            y={-4}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-muted-foreground"
            style={{ fontSize: 10 }}
          >
            24h
          </text>
          <text
            x={0}
            y={12}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-foreground"
            style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}
          >
            {date.slice(5)}
          </text>
        </svg>

        {/* ツールチップ (position: fixed) */}
        {tip && (
          <div
            role="tooltip"
            className="pointer-events-none fixed z-50 rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
            style={
              {
                left: tip.x + 12,
                top: tip.y + 12,
              } as CSSProperties
            }
          >
            <div className="font-medium">{tip.event.summary}</div>
            <div className="opacity-80 tabular-nums">
              {utcIsoToJstHm(tip.event.startIso)}-
              {utcIsoToJstHm(tip.event.endIso)}
            </div>
          </div>
        )}

        {rings.length === 0 && allDay.length === 0 && (
          <div className="mt-2 text-center text-xs text-muted-foreground">
            予定がありません
          </div>
        )}
      </div>
    </div>
  );
}
