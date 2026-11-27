import { useState } from "react";
import { addDays, dayOfWeek, getDailyLog, type LogDay } from "@lifeos/core";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";
import { AreaTag } from "./AreaTag";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

function shiftMonth(start: string, delta: number): string {
  const [y, m] = start.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + delta, 1)).toISOString().slice(0, 10);
}

function monthDays(start: string): string[] {
  const out: string[] = [];
  for (let d = start; d.slice(0, 7) === start.slice(0, 7); d = addDays(d, 1)) out.push(d);
  return out;
}

function clock(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const level = (count: number) => (count === 0 ? "" : count === 1 ? "l1" : count <= 3 ? "l2" : "l3");

export function History() {
  const today = useToday();
  const snap = useSnapshot();
  const [month, setMonth] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  if (!snap) return <p className="empty">Loading…</p>;
  const areaOf = new Map(snap.areas.map((a) => [a.id, a]));

  const thisMonth = monthStart(today);
  const shown = month ?? thisMonth;
  const selected = picked ?? today;

  const log = getDailyLog({
    items: snap.items,
    recurrences: snap.recurrences,
    completions: snap.completions,
    from: "0000-01-01",
    to: "9999-12-31",
  });
  const byDate = new Map<string, LogDay>(log.map((d) => [d.date, d]));
  const countOn = (d: string) => byDate.get(d)?.entries.length ?? 0;

  const days = monthDays(shown);
  const monthTotal = days.reduce((n, d) => n + countOn(d), 0);
  const weekStart = addDays(today, -6);
  const lastWeek = log.filter((d) => d.date >= weekStart && d.date <= today)
    .reduce((n, d) => n + d.entries.length, 0);

  const monthLabel = new Date(`${shown}T00:00:00`).toLocaleDateString([], {
    month: "long", year: "numeric",
  });
  const selectedLabel = new Date(`${selected}T00:00:00`).toLocaleDateString([], {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });
  const entries = byDate.get(selected)?.entries ?? [];

  return (
    <section>
      <h2>History</h2>
      <p className="summary">
        {lastWeek} done in the last 7 days · {monthTotal} in {monthLabel}
      </p>

      <div className="cal-head">
        <button onClick={() => setMonth(shiftMonth(shown, -1))}>‹</button>
        <strong>{monthLabel}</strong>
        <button disabled={shown >= thisMonth} onClick={() => setMonth(shiftMonth(shown, 1))}>›</button>
      </div>

      <div className="cal-grid">
        {WEEKDAYS.map((d) => <div key={d} className="cal-dow">{d}</div>)}
        {Array.from({ length: dayOfWeek(shown) }, (_, i) => <div key={`b${i}`} />)}
        {days.map((d) => {
          const count = countOn(d);
          const cls = ["cal-day", level(count), d === today ? "today" : "", d === selected ? "sel" : ""]
            .filter(Boolean).join(" ");
          return (
            <button key={d} className={cls} disabled={d > today} onClick={() => setPicked(d)}>
              <span>{Number(d.slice(8))}</span>
              {count > 0 && <span className="c">{count}</span>}
            </button>
          );
        })}
      </div>

      <h3>{selectedLabel} <span className="count">{entries.length}</span></h3>
      {entries.length === 0 ? (
        <p className="empty">Nothing was ticked off this day.</p>
      ) : (
        <ul className="list day-list">
          {[...entries].reverse().map((e) => (
            <li key={`${e.kind}:${e.id}`} className="log-entry">
              <span className="when">{clock(e.completedAt)}</span>
              <span>
                {e.text}
                {e.kind === "recurrence" && <span className="tag">repeats</span>}
                {e.areaId && areaOf.get(e.areaId) && <AreaTag area={areaOf.get(e.areaId)!} />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}