import { useEffect, useRef, useState } from "react";
import type React from "react";
import {
  getCalendarMonth, monthGrid, monthStart, shiftMonth, shiftWeek, weekDays,
  type Area, type ISODate, type Item,
} from "@lifeos/core";
import { compactTime, shortDate } from "./dates";
import { useTaskPanel } from "./TaskPanel";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function MonthCalendar({
  items, areas, today, view, anchor, onViewChange, onAnchorChange,
}: {
  items: Item[];
  areas: Area[];
  today: ISODate;
  view: "month" | "week";
  anchor: ISODate;
  onViewChange: (view: "month" | "week") => void;
  onAnchorChange: (anchor: ISODate) => void;
}) {
  const { openTask } = useTaskPanel();
  const [expanded, setExpanded] = useState<ISODate | null>(null);
  const [gridHeight, setGridHeight] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const grid = view === "week"
    ? weekDays(anchor).map((date) => ({ date, inMonth: true }))
    : monthGrid(anchor);
  const rows = grid.length / 7;
  const rowHeight = (gridHeight - 24) / rows;
  const chipsPerCell = Math.max(1, Math.min(8, Math.floor((rowHeight - 24) / 22)));
  const from = grid[0]!.date;
  const to = grid[grid.length - 1]!.date;
  const chipsByDay = getCalendarMonth({
    items, areas, month: anchor, today, from, to,
  });
  const monthLabel = new Date(`${monthStart(anchor)}T00:00:00`).toLocaleDateString([], {
    month: "long", year: "numeric",
  });
  const title = view === "month" ? monthLabel : `${shortDate(from)} – ${shortDate(to)}`;

  useEffect(() => {
    const element = gridRef.current;
    if (!element) return;

    const observer = new ResizeObserver(() => setGridHeight(element.clientHeight));
    observer.observe(element);
    setGridHeight(element.clientHeight);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (expanded === null) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !popoverRef.current?.contains(event.target)) {
        setExpanded(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [expanded]);

  return (
    <section className="calendar-card">
      <header className="calendar-head">
        <h2>{title}</h2>
        <div className="calendar-controls">
          <div className="calendar-view-toggle">
            <button aria-pressed={view === "month"} onClick={() => { onViewChange("month"); setExpanded(null); }}>Month</button>
            <button aria-pressed={view === "week"} onClick={() => { onViewChange("week"); setExpanded(null); }}>Week</button>
          </div>
          <div className="calendar-nav">
            <button
              aria-label={`Previous ${view}`}
              onClick={() => {
                onAnchorChange(view === "month" ? shiftMonth(anchor, -1) : shiftWeek(anchor, -1));
                setExpanded(null);
              }}
            >‹</button>
            <button
              aria-label={`Next ${view}`}
              onClick={() => {
                onAnchorChange(view === "month" ? shiftMonth(anchor, 1) : shiftWeek(anchor, 1));
                setExpanded(null);
              }}
            >›</button>
          </div>
          <button className="calendar-today" onClick={() => { onAnchorChange(today); setExpanded(null); }}>Today</button>
        </div>
      </header>
      <div
        ref={gridRef}
        className="month-grid"
        style={{ "--rows": rows } as React.CSSProperties}
      >
        {WEEKDAYS.map((day) => <div key={day} className="month-dow">{day}</div>)}
        {grid.map(({ date, inMonth }, index) => {
          const chips = chipsByDay.get(date) ?? [];
          const shown = chips.length <= chipsPerCell ? chips : chips.slice(0, chipsPerCell - 1);
          const remaining = chips.length - shown.length;
          const col = index % 7;
          const isExpanded = expanded === date;
          return (
            <div
              key={date}
              className={`month-day${date === today ? " is-today" : ""}${!inMonth ? " is-outside" : ""}${date < today ? " is-past" : ""}${col >= 4 ? " pop-right" : ""}`}
            >
              <span className="month-date">{Number(date.slice(8))}</span>
              <div className="day-chips">
                {shown.map((chip) => {
                  const showText = chip.part === "single" || chip.part === "start" || col === 0 ||
                    (view === "week" && !!chip.time);
                  const chipTitle = view === "week"
                    ? `${chip.time ? `${compactTime(chip.time)} ` : ""}${chip.text}`
                    : chip.label;
                  return (
                    <button
                      key={chip.itemId}
                      className={`calendar-chip${chip.done ? " is-done" : ""}${chip.overdue ? " is-overdue" : ""}${(chip.part === "start" || chip.part === "middle") && col !== 6 ? " cont-right" : ""}${(chip.part === "middle" || chip.part === "end") && col !== 0 ? " cont-left" : ""}`}
                      data-task-trigger
                      style={{ "--chip-color": chip.color } as React.CSSProperties}
                      title={chipTitle}
                      onClick={() => openTask(chip.itemId)}
                    >
                      {view === "week" && chip.time && (
                        <span className="chip-time">{compactTime(chip.time)}</span>
                      )}
                      {showText ? (view === "week" ? chip.text : chip.label) : "\u00a0"}
                    </button>
                  );
                })}
                {remaining > 0 && !isExpanded && (
                  <button className="more-chips" onClick={() => setExpanded(date)}>
                    +{remaining} more
                  </button>
                )}
              </div>
              {isExpanded && (
                <div ref={popoverRef} className="day-pop">
                  {chips.map((chip) => (
                    <button
                      key={chip.itemId}
                      className={`calendar-chip${chip.done ? " is-done" : ""}${chip.overdue ? " is-overdue" : ""}`}
                      data-task-trigger
                      style={{ "--chip-color": chip.color } as React.CSSProperties}
                      title={view === "week"
                        ? `${chip.time ? `${compactTime(chip.time)} ` : ""}${chip.text}`
                        : chip.label}
                      onClick={() => {
                        setExpanded(null);
                        openTask(chip.itemId);
                      }}
                    >
                      {view === "week" && chip.time && (
                        <span className="chip-time">{compactTime(chip.time)}</span>
                      )}
                      {view === "week" ? chip.text : chip.label}
                    </button>
                  ))}
                  <button className="more-chips" onClick={() => setExpanded(null)}>Close</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
