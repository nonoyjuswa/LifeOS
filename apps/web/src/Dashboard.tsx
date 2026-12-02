import { useState } from "react";
import type React from "react";
import {
  AREA_COLORS, BOX_LIMIT, getAreaOverview, getDashboardStats, splitBoxItems,
  type Area, type AreaBox as AreaBoxData, type ISODate, type Item,
} from "@lifeos/core";
import { editAreaColor, newArea } from "./actions";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";
import { MonthCalendar } from "./MonthCalendar";
import { Concerns } from "./Concerns";
import { StatusMark } from "./StatusMark";
import { useTaskPanel } from "./TaskPanel";
import { shortDate } from "./dates";

const MOTIVATION = [
  "Small steps still move you forward.",
  "You can begin again, right here.",
  "Make room for what matters today.",
  "Progress is built one kind choice at a time.",
  "A little clarity can change the whole day.",
  "Keep showing up for the life you want.",
  "Done is a direction, not a destination.",
  "Take the next doable step.",
  "You have handled hard things before.",
  "Focus on what is yours to do.",
  "Every page starts with one line.",
  "Steady is a strong way to move.",
  "You do not need to solve everything at once.",
  "Give your attention to the next good thing.",
  "Your effort counts, even when it is quiet.",
];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function dayIndex(date: ISODate): number {
  return [...date].reduce((sum, char) => sum + char.charCodeAt(0), 0) % MOTIVATION.length;
}

function AreaBox({
  box, today, areas, onOpenArea,
}: {
  box: AreaBoxData;
  today: ISODate;
  areas: Area[];
  onOpenArea: (areaId: string, itemId?: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const { visible, folded } = splitBoxItems(box.items, today);
  const shown = showAll ? visible : visible.slice(0, BOX_LIMIT);
  const total = box.done + box.open;
  const progress = total ? box.done / total * 100 : 0;

  return (
    <article className="area-tile" style={{ "--area-color": box.area.color } as React.CSSProperties}>
      <header className="area-tile-head">
        <button className="area-title" onClick={() => onOpenArea(box.area.id)}>{box.area.name}</button>
        <span className="area-progress-label">{box.done}/{total}</span>
      </header>
      <div className="area-progress" role="progressbar" aria-label={`${box.area.name} progress`} aria-valuenow={box.done} aria-valuemax={total || 1}>
        <span style={{ width: `${progress}%` }} />
      </div>
      {visible.length === 0 && folded.length === 0 ? (
        <p className="area-empty">No tasks yet.</p>
      ) : (
        <div className="area-task-list">
          {shown.map((item) => <AreaTaskRow key={item.id} item={item} today={today} />)}
          {visible.length > BOX_LIMIT && (
            <button className="dash-more" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show less" : `Show ${visible.length - BOX_LIMIT} more`}
            </button>
          )}
          {folded.length > 0 && (
            <>
              <button className="dash-more" onClick={() => setShowDone(!showDone)}>
                {showDone ? "▾" : "▸"} Done ({folded.length})
              </button>
              {showDone && folded.map((item) => <AreaTaskRow key={item.id} item={item} today={today} />)}
            </>
          )}
        </div>
      )}
    </article>
  );
}

function AreaTaskRow({ item, today }: { item: Item; today: ISODate }) {
  const { openTask } = useTaskPanel();
  const done = item.status === "done";
  return (
    <div className={`area-task-row${done ? " is-done" : ""}`}>
      <StatusMark item={item} today={today} />
      <button className="area-task-text" data-task-trigger onClick={() => openTask(item.id)}>{item.text}</button>
      {(item.priority === "high" || item.priority === "medium") && (
        <span
          className={`prio ${item.priority}`}
          title={item.priority === "high" ? "High priority" : "Medium priority"}
        >
          ▲
        </span>
      )}
      {item.dueOn && (
        <span className={`due-tag${!done && item.dueOn < today ? " overdue" : ""}`}>
          {shortDate(item.dueOn)}
        </span>
      )}
    </div>
  );
}

function AddAreaTile({ areas }: { areas: Area[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(AREA_COLORS[0]!);
  const [error, setError] = useState("");

  async function add() {
    try {
      await newArea(name, color, areas);
      setName("");
      setError("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add area");
    }
  }

  return (
    <article className={`area-add-tile${open ? " expanded" : ""}`}>
      {!open ? (
        <button className="area-add-trigger" onClick={() => setOpen(true)} aria-label="Add area">
          <span aria-hidden="true">+</span><span>Add area</span>
        </button>
      ) : (
        <>
          <input
            autoFocus
            aria-label="Area name"
            placeholder="Area name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void add();
              if (event.key === "Escape") { setOpen(false); setError(""); }
            }}
          />
          <div className="dashboard-swatches">
            {AREA_COLORS.map((value) => (
              <button
                key={value}
                aria-label={`Choose ${value}`}
                aria-pressed={color === value}
                className={color === value ? "dashboard-swatch selected" : "dashboard-swatch"}
                style={{ background: value }}
                onClick={() => setColor(value)}
              />
            ))}
          </div>
          <div className="area-add-actions">
            <button onClick={() => void add()}>Create area</button>
            <button className="secondary" onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
          </div>
          {error && <p className="error">{error}</p>}
        </>
      )}
    </article>
  );
}

export function Dashboard({ onOpenArea }: {
  onOpenArea: (areaId: string, itemId?: string) => void;
}) {
  const snap = useSnapshot();
  const today = useToday();
  if (!snap) return <p className="empty">Loading…</p>;

  const stats = getDashboardStats({ items: snap.items, today });
  const boxes = getAreaOverview({ areas: snap.areas, items: snap.items, today });

  return (
    <section className="dashboard">
      <header className="dashboard-header">
        <div className="dashboard-topline">
          <div className="dashboard-mark" aria-hidden="true"><span>✓</span></div>
          <div className="dashboard-rule" />
        </div>
        <div className="dashboard-intro">
          <h1>{greeting()}</h1>
          <p>{MOTIVATION[dayIndex(today)]}</p>
        </div>
        <div className="dashboard-stats">
          <div><strong>{stats.dueNext7}</strong><span>due this week</span></div>
          <div><strong>{stats.doneLast7}</strong><span>done this week</span></div>
        </div>
      </header>
      <div className="dash-grid">
        <MonthCalendar
          items={snap.items}
          areas={snap.areas}
          today={today}
        />
        <section className="areas-panel">
          <header className="panel-heading"><h2>Your areas</h2><span>{boxes.length}</span></header>
          <div className="area-tiles">
            {boxes.map((box) => (
              <AreaBox
                key={box.area.id}
                box={box}
                today={today}
                areas={snap.areas}
                onOpenArea={onOpenArea}
              />
            ))}
            <AddAreaTile areas={snap.areas} />
          </div>
        </section>
        <Concerns />
      </div>
    </section>
  );
}
