import { addDays, type Item } from "@lifeos/core";
import { db } from "./store";
import { useLive } from "./useLive";
import { useToday } from "./useToday";
import { useSnapshot } from "./useSnapshot";
import { AreaPicker } from "./AreaPicker";
import { planItem, checkItem, drop } from "./actions";

export function Inbox() {
  const today = useToday();
  const areas = useSnapshot()?.areas ?? [];
  const items = useLive(async () => {
    const rows = await db.items
      .where("status").equals("inbox")
      .filter((i) => !i.deletedAt)
      .toArray();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [] as Item[]);

  return (
    <section>
      <h2>Inbox <span className="count">{items.length}</span></h2>
      {items.length === 0 && <p className="empty">Nothing waiting. Capture a thought above.</p>}
      <ul className="inbox">
        {items.map((item) => (
          <li key={item.id}>
            <div className="text">{item.text}</div>
            <div className="meta">
              {new Date(item.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
            </div>
            <div className="actions">
              <AreaPicker item={item} areas={areas} />
              <button onClick={() => void planItem(item, today)}>Today</button>
              <button onClick={() => void planItem(item, addDays(today, 1))}>Tomorrow</button>
              <button onClick={() => void checkItem(item, today)}>Already done</button>
              <button className="danger" onClick={() => void drop(item)}>Drop</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}