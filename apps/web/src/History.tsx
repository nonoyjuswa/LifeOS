import { useState } from "react";
import { addDays, getDailyLog } from "@lifeos/core";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";

const PAGE = 30;

function clock(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function History() {
  const today = useToday();
  const snap = useSnapshot();
  const [days, setDays] = useState(PAGE);
  if (!snap) return <p className="empty">Loading…</p>;

  const from = addDays(today, -(days - 1));
  const log = getDailyLog({
    items: snap.items,
    recurrences: snap.recurrences,
    completions: snap.completions,
    from,
    to: today,
  });

  const weekStart = addDays(today, -6);
  const lastWeek = log
    .filter((d) => d.date >= weekStart)
    .reduce((total, d) => total + d.entries.length, 0);

  const earliest = [
    ...snap.items
      .filter((i) => !i.deletedAt && i.status === "done" && i.completedOn)
      .map((i) => i.completedOn!),
    ...snap.completions.filter((c) => !c.deletedAt).map((c) => c.date),
  ].sort()[0];
  const hasOlder = !!earliest && earliest < from;

  function label(date: string): string {
    if (date === today) return "Today";
    if (date === addDays(today, -1)) return "Yesterday";
    return new Date(`${date}T00:00:00`).toLocaleDateString([], {
      weekday: "long", month: "short", day: "numeric",
    });
  }

  return (
    <section>
      <h2>History</h2>
      <p className="summary">
        {lastWeek === 0
          ? "Nothing completed in the last 7 days."
          : `${lastWeek} thing${lastWeek === 1 ? "" : "s"} done in the last 7 days.`}
      </p>

      {log.length === 0 && (
        <p className="empty">Completed things will show up here, day by day.</p>
      )}

      {log.map((day) => (
        <div key={day.date} className="log-day">
          <h3>
            {label(day.date)} <span className="count">{day.entries.length}</span>
          </h3>
          <ul className="list">
            {day.entries.map((e) => (
              <li key={`${e.kind}:${e.id}`} className="log-entry">
                <span className="when">{clock(e.completedAt)}</span>
                <span>
                  {e.text}
                  {e.kind === "recurrence" && <span className="tag">repeats</span>}
                  {e.category && <span className="tag">{e.category}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {hasOlder && (
        <button onClick={() => setDays(days + PAGE)}>Show 30 more days</button>
      )}
    </section>
  );
}