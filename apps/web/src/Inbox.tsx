import { useState } from "react";
import { addDays, type Item } from "@lifeos/core";
import { db } from "./store";
import { useLive } from "./useLive";
import { useToday } from "./useToday";
import { useSnapshot } from "./useSnapshot";
import { useTaskPanel } from "./TaskPanel";
import { AreaPicker } from "./AreaPicker";
import { completeTask, planItem, drop } from "./actions";

export function Inbox() {
  const [error, setError] = useState("");
  const today = useToday();
  const { openTask } = useTaskPanel();
  const areas = useSnapshot()?.areas ?? [];
  const items = useLive(async () => {
    const rows = await db.items
      .where("status").equals("inbox")
      .filter((i) => !i.deletedAt)
      .toArray();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [] as Item[]);

  async function markDone(item: Item) {
    try {
      await completeTask(item, today);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't complete task");
    }
  }

  return (
    <section>
      <h2>Inbox <span className="count">{items.length}</span></h2>
      {items.length === 0 && <p className="empty">Nothing waiting. Capture a thought above.</p>}
      <ul className="inbox">
        {items.map((item) => (
          <li key={item.id}>
            <button
              className="inbox-item-text"
              type="button"
              data-task-trigger
              onClick={() => openTask(item.id)}
            >
              {item.text}
            </button>
            <div className="meta">
              {new Date(item.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
            </div>
            <div className="actions">
              <AreaPicker item={item} areas={areas} />
              <button onClick={() => void planItem(item, today)}>Today</button>
              <button onClick={() => void planItem(item, addDays(today, 1))}>Tomorrow</button>
              <button onClick={() => void markDone(item)}>Already done</button>
              <button className="danger" onClick={() => void drop(item)}>Drop</button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="error">{error}</p>}
    </section>
  );
}