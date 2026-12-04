import { useState } from "react";
import { addDays, type Item } from "@lifeos/core";
import { completeTask } from "./actions";

function defaultDate(item: Item, today: string): string {
  return item.scheduledFor && item.scheduledFor <= today
    ? item.scheduledFor
    : addDays(today, -1);
}

export function PastDone({ item, today, onDone }: {
  item: Item;
  today: string;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => defaultDate(item, today));
  const [error, setError] = useState("");

  async function markDone() {
    if (!date || date > today) {
      setError("Pick a day up to today");
      return;
    }

    try {
      await completeTask(item, date);
      setError("");
      setOpen(false);
      onDone?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't complete task");
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="prop-button"
        onClick={() => {
          setDate(defaultDate(item, today));
          setError("");
          setOpen(true);
        }}
      >
        Done earlier…
      </button>
    );
  }

  return (
    <div className="past-done">
      <label>
        Done on
        <input type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <button className="prop-button" type="button" onClick={() => void markDone()}>Mark done</button>
      <button className="prop-button" type="button" onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
