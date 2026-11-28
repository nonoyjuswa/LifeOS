import { useState } from "react";
import type React from "react";
import { BOX_LIMIT, getAreaOverview, splitBoxItems, type Area, type AreaBox, type Item } from "@lifeos/core";
import { checkItem, drop, uncheckItem } from "./actions";
import { AreaPicker } from "./AreaPicker";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";

function Row({ item, today, tidy, areas }: {
  item: Item;
  today: string;
  tidy: boolean;
  areas: Area[];
}) {
  const done = item.status === "done";
  return (
    <div className="box-item">
      <label className={done ? "box-row done" : "box-row"}>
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
      {tidy && (
        <div className="box-tidy">
          <AreaPicker item={item} areas={areas} />
          <button className="danger" onClick={() => void drop(item)}>Archive</button>
        </div>
      )}
    </div>
  );
}

function BoxView({ box, today, areas }: { box: AreaBox; today: string; areas: Area[] }) {
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [tidy, setTidy] = useState(false);
  const { visible, folded } = splitBoxItems(box.items, today);
  const shown = showAll ? visible : visible.slice(0, BOX_LIMIT);

  return (
    <div
      className="box"
      style={{ "--c": box.area.color } as React.CSSProperties}
    >
      <div className="box-head">
        <span>{box.area.name}</span>
        <span>{box.done}/{box.done + box.open}</span>
        <button className="tidy-toggle" aria-pressed={tidy} onClick={() => setTidy(!tidy)}>
          {tidy ? "Done" : "Tidy"}
        </button>
      </div>
      {box.items.length === 0 ? (
        <p className="empty">Nothing here yet.</p>
      ) : (
        <>
          {shown.map((item) => (
            <Row key={item.id} item={item} today={today} tidy={tidy} areas={areas} />
          ))}
          {visible.length > BOX_LIMIT && (
            <button className="box-more" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show less" : `Show ${visible.length - BOX_LIMIT} more`}
            </button>
          )}
          {folded.length > 0 && (
            <>
              <button className="box-more" onClick={() => setShowDone(!showDone)}>
                {showDone ? "▾" : "▸"} Done ({folded.length})
              </button>
              {showDone && folded.map((item) => (
                <Row key={item.id} item={item} today={today} tidy={tidy} areas={areas} />
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}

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
            <BoxView key={box.area.id} box={box} today={today} areas={snap.areas} />
          ))}
        </div>
      )}
    </section>
  );
}
