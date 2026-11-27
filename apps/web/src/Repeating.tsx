import { useState } from "react";
import { activeAreas, type Area, type Recurrence } from "@lifeos/core";
import { addRecurrence, removeRecurrence } from "./actions";
import { AreaTag } from "./AreaTag";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function describe(rec: Recurrence): string {
  const latest = [...rec.schedules].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  if (!latest) return "";
  const days = latest.daysOfWeek.map((d) => DAYS[d]).join(", ");
  return latest.time ? `${days} at ${latest.time}` : days;
}

export function Repeating({
  recurrences, areas, today,
}: { recurrences: Recurrence[]; areas: Area[]; today: string }) {
  const [text, setText] = useState("");
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState("");
  const [areaId, setAreaId] = useState("");
  const [error, setError] = useState("");

  const live = recurrences.filter((r) => !r.deletedAt);
  const areaOf = new Map(areas.map((a) => [a.id, a]));
  const choices = activeAreas(areas);

  async function add() {
    try {
      await addRecurrence(
        { text, daysOfWeek: days, time: time || undefined, areaId: areaId || undefined },
        today
      );
      setText(""); setDays([]); setTime(""); setAreaId(""); setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    }
  }

  return (
    <div className="block">
      <h3>Repeating things</h3>
      <ul className="list">
        {live.map((rec) => {
          const area = rec.areaId ? areaOf.get(rec.areaId) : undefined;
          return (
            <li key={rec.id} className="card">
              <div className="text">{rec.text} {area && <AreaTag area={area} />}</div>
              <div className="meta">{describe(rec)}</div>
              <div className="actions">
                <button className="danger" onClick={() => void removeRecurrence(rec)}>Remove</button>
              </div>
            </li>
          );
        })}
        {live.length === 0 && <li className="empty">None yet.</li>}
      </ul>

      <div className="card form">
        <input placeholder="e.g. Gym" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="days">
          {DAYS.map((label, d) => (
            <button
              key={label}
              type="button"
              className={days.includes(d) ? "chip on" : "chip"}
              onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="form-row">
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)}>
            <option value="">No area</option>
            {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <button onClick={() => void add()}>Add</button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}