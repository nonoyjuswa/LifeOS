import { useState } from "react";
import { getArchivedTasks, type Area, type Item } from "@lifeos/core";
import { removeItem, toBacklog } from "./actions";

function DeleteButton({ item }: { item: Item }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <button
      className={confirm ? "danger" : ""}
      onClick={() => {
        if (confirm) void removeItem(item);
        else setConfirm(true);
      }}
      onBlur={() => setConfirm(false)}
    >
      {confirm ? "Really delete?" : "Delete"}
    </button>
  );
}

export function ArchivedTasks({ areas, items }: { areas: Area[]; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const groups = getArchivedTasks({ areas, items });
  const total = groups.reduce((count, group) => count + group.items.length, 0);

  if (total === 0) return null;

  return (
    <div className="block">
      <button className="dash-more" onClick={() => setOpen(!open)}>
        {open ? "▾" : "▸"} Archived tasks ({total})
      </button>
      {open && groups.map((group) => (
        <div key={group.area?.id ?? "no-area"}>
          <h4>{group.area ? `${group.area.name}${group.area.archived ? " (archived)" : ""}` : "No area"}</h4>
          <ul className="list">
            {group.items.map((item) => (
              <li key={item.id} className="card">
                <div className="text">{item.text}</div>
                <div className="meta">Archived {new Date(item.updatedAt).toLocaleDateString()}</div>
                <div className="actions">
                  <button onClick={() => void toBacklog(item)}>Restore</button>
                  <DeleteButton item={item} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
