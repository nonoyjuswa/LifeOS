import type React from "react";
import { getAreaOverview } from "@lifeos/core";
import { checkItem, uncheckItem } from "./actions";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";

export function Overview() {
  const snap = useSnapshot();
  const today = useToday();
  if (!snap) return <p className="empty">Loading…</p>;

  const boxes = getAreaOverview({ areas: snap.areas, items: snap.items, today });

  return (
    <section>
      <h2>Overview</h2>
      {boxes.length === 0 ? (
        <p className="empty">Add areas in the Areas tab to see your tasks here.</p>
      ) : (
        <div className="overview">
          {boxes.map((box) => (
            <div
              key={box.area.id}
              className="box"
              style={{ "--c": box.area.color } as React.CSSProperties}
            >
              <div className="box-head">
                <span>{box.area.name}</span>
                <span>{box.done}/{box.done + box.open}</span>
              </div>
              {box.items.length === 0 ? (
                <p className="empty">Nothing here yet.</p>
              ) : (
                <div>
                  {box.items.map((item) => {
                    const done = item.status === "done";
                    return (
                      <label key={item.id} className={done ? "box-row done" : "box-row"}>
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => {
                            if (done) void uncheckItem(item);
                            else void checkItem(item, today);
                          }}
                        />
                        <span>{item.text}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
