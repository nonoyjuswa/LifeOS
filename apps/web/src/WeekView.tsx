import { Fragment, useEffect, useRef } from "react";
import type React from "react";
import type { CalendarChip, ISODate, WeekGrid } from "@lifeos/core";
import { compactTime } from "./dates";
import { useTaskPanel } from "./TaskPanel";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function hourLabel(hour: number): string {
  const value = hour % 12 || 12;
  return `${value} ${hour < 12 ? "AM" : "PM"}`;
}

function dayClass(day: ISODate, today: ISODate): string {
  return day === today ? "is-today" : day < today ? "is-past" : "";
}

function continuationClass(chip: CalendarChip, column: number): string {
  return `${(chip.part === "start" || chip.part === "middle") && column !== 6 ? " cont-right" : ""}${(chip.part === "middle" || chip.part === "end") && column !== 0 ? " cont-left" : ""}`;
}

export function WeekView({ grid, today }: { grid: WeekGrid; today: ISODate }) {
  const { openTask } = useTaskPanel();
  const scrollRef = useRef<HTMLDivElement>(null);
  const weekStart = grid.days[0];

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;

    const targetHour = grid.days.includes(today) ? Math.max(0, new Date().getHours() - 1) : 7;
    const row = scroll.querySelector<HTMLElement>(`[data-hour="${targetHour}"]`);
    if (row) scroll.scrollTop = row.offsetTop;
  }, [weekStart, today]);

  return (
    <div className="week-view">
      <div className="week-head">
        <div />
        {grid.days.map((day) => (
          <div key={day} className={dayClass(day, today)}>
            <span>{WEEKDAYS[new Date(`${day}T00:00:00`).getDay()]}</span>
            <span>{Number(day.slice(8))}</span>
          </div>
        ))}
      </div>
      <div className="week-allday">
        <div className="week-allday-label">All day</div>
        {grid.days.map((day, column) => (
          <div key={day} className={dayClass(day, today)}>
            {(grid.allDay.get(day) ?? []).map((chip) => (
              <button
                key={chip.itemId}
                className={`calendar-chip${chip.done ? " is-done" : ""}${chip.overdue ? " is-overdue" : ""}${continuationClass(chip, column)}`}
                data-task-trigger
                style={{ "--chip-color": chip.color } as React.CSSProperties}
                title={chip.label}
                onClick={() => openTask(chip.itemId)}
              >
                {chip.part === "single" || chip.part === "start" || column === 0
                  ? chip.label
                  : "\u00a0"}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div ref={scrollRef} className="week-scroll">
        <div className="week-scroll-grid">
          {grid.days.map((day, column) => (
            <div
              key={day}
              className={`week-day-background ${dayClass(day, today)}`}
              style={{ gridColumn: column + 2, gridRow: "1 / span 24" }}
              aria-hidden="true"
            />
          ))}
          {HOURS.map((hour) => (
            <Fragment key={hour}>
              <div
                className="week-hour-label"
                data-hour={hour}
                style={{ gridColumn: 1, gridRow: hour + 1 }}
              >
                {hourLabel(hour)}
              </div>
              {grid.days.map((day, column) => (
                <div
                  key={`${day}-${hour}`}
                  className="week-hour-slot"
                  style={{ gridColumn: column + 2, gridRow: hour + 1 }}
                >
                  {(grid.timed.get(day)?.get(hour) ?? []).map((chip) => (
                    <button
                      key={chip.itemId}
                      className={`calendar-chip${chip.done ? " is-done" : ""}${chip.overdue ? " is-overdue" : ""}`}
                      data-task-trigger
                      style={{ "--chip-color": chip.color } as React.CSSProperties}
                      title={`${compactTime(chip.time!)} ${chip.text}`}
                      onClick={() => openTask(chip.itemId)}
                    >
                      <span className="chip-time">{compactTime(chip.time!)}</span>
                      {chip.text}
                    </button>
                  ))}
                </div>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
