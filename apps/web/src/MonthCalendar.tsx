import { useState } from "react";
import type React from "react";
import {
  getCalendarMonth, monthGrid, monthStart, shiftMonth,
  type Area, type ISODate, type Item,
} from "@lifeos/core";
import { useTaskPanel } from "./TaskPanel";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function MonthCalendar({
  items, areas, today,
}: {
  items: Item[];
  areas: Area[];
  today: ISODate;
}) {
  const { openTask } = useTaskPanel();
  const [month, setMonth] = useState(() => monthStart(today));
  const [expanded, setExpanded] = useState<ISODate | null>(null);
  const grid = monthGrid(month);
  const chipsByDay = getCalendarMonth({
    items, areas, month, today,
    from: grid[0]!.date, to: grid[grid.length - 1]!.date,
  });
  const monthLabel = new Date(`${month}T00:00:00`).toLocaleDateString([], {
    month: "long", year: "numeric",
  });

  return (
    <section className="calendar-card">
      <header className="calendar-head">
        <h2>Month calendar</h2>
        <div className="calendar-nav">
          <button aria-label="Previous month" onClick={() => { setMonth(shiftMonth(month, -1)); setExpanded(null); }}>‹</button>
          <strong>{monthLabel}</strong>
          <button aria-label="Next month" onClick={() => { setMonth(shiftMonth(month, 1)); setExpanded(null); }}>›</button>
        </div>
      </header>
      <div className="month-grid">
        {WEEKDAYS.map((day) => <div key={day} className="month-dow">{day}</div>)}
        {grid.map(({ date, inMonth }, index) => {
          const chips = chipsByDay.get(date) ?? [];
          const shown = expanded === date ? chips : chips.slice(0, 3);
          const remaining = chips.length - shown.length;
          const col = index % 7;
          return (
            <div
              key={date}
              className={`month-day${date === today ? " is-today" : ""}${!inMonth ? " is-outside" : ""}${date < today ? " is-past" : ""}`}
            >
              <span className="month-date">{Number(date.slice(8))}</span>
              <div className="day-chips">
                {shown.map((chip) => (
                  <button
                    key={chip.itemId}
                    className={`calendar-chip${chip.done ? " is-done" : ""}${chip.overdue ? " is-overdue" : ""}${(chip.part === "start" || chip.part === "middle") && col !== 6 ? " cont-right" : ""}${(chip.part === "middle" || chip.part === "end") && col !== 0 ? " cont-left" : ""}`}
                    data-task-trigger
                    style={{ "--chip-color": chip.color } as React.CSSProperties}
                    title={chip.label}
                    onClick={() => openTask(chip.itemId)}
                  >
                    {chip.part === "single" || chip.part === "start" || col === 0 ? chip.label : "\u00a0"}
                  </button>
                ))}
                {remaining > 0 && (
                  <button className="more-chips" onClick={() => setExpanded(date)}>
                    +{remaining} more
                  </button>
                )}
                {expanded === date && chips.length > 3 && (
                  <button className="more-chips" onClick={() => setExpanded(null)}>Show less</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
