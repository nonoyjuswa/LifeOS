import { useEffect, useRef, useState } from "react";
import type React from "react";
import {
  activeAreas, addDays, AREA_COLORS, BOX_LIMIT, getAreaOverview, getDashboardStats, pickQuote, QUOTES,
  splitBoxItems, weekStart,
  getChecklistProgress, getInProgress,
  type Area, type AreaBox as AreaBoxData, type ChecklistProgress, type ISODate, type Item,
} from "@lifeos/core";
import { dropArea, editAreaColor, newArea } from "./actions";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";
import { MonthCalendar } from "./MonthCalendar";
import { Concerns } from "./Concerns";
import { StatusMark } from "./StatusMark";
import { useTaskPanel } from "./TaskPanel";
import { compactTime, shortDate } from "./dates";
import { ProgressBar } from "./ProgressBar";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function AreaBox({
  box, today, areas, checklistProgress, running, onOpenArea, filtered, index, onMove,
}: {
  box: AreaBoxData;
  today: ISODate;
  areas: Area[];
  checklistProgress: Map<string, ChecklistProgress>;
  running: Set<string>;
  onOpenArea: (areaId: string, itemId?: string) => void;
  filtered: boolean;
  index: number;
  onMove: (from: number, to: number) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [dropTarget, setDropTarget] = useState(false);
  const tileRef = useRef<HTMLElement>(null);
  const { visible, folded } = splitBoxItems(box.items, today);
  const shown = showAll ? visible : visible.slice(0, BOX_LIMIT);
  const total = box.done + box.open;
  const progress = total ? box.done / total * 100 : 0;

  return (
    <article
      ref={tileRef}
      className={`area-tile${dropTarget ? " drop-target" : ""}`}
      style={{ "--area-color": box.area.color } as React.CSSProperties}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("application/x-lifeos-area")) return;
        event.preventDefault();
        setDropTarget(true);
      }}
      onDragLeave={() => setDropTarget(false)}
      onDrop={(event) => {
        setDropTarget(false);
        if (!event.dataTransfer.types.includes("application/x-lifeos-area")) return;
        event.preventDefault();
        onMove(Number(event.dataTransfer.getData("application/x-lifeos-area")), index);
      }}
    >
      <div
        className="area-handle"
        draggable="true"
        title="Drag to reorder"
        aria-label="Drag to reorder"
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-lifeos-area", String(index));
          event.dataTransfer.effectAllowed = "move";
          if (tileRef.current) event.dataTransfer.setDragImage(tileRef.current, 24, 16);
        }}
      ><span className="dots">•••</span></div>
      <header className="area-tile-head">
        <button className="area-title" onClick={() => onOpenArea(box.area.id)}>{box.area.name}</button>
        <span className="area-progress-label">{box.done}/{total}</span>
      </header>
      <div className="area-progress" role="progressbar" aria-label={`${box.area.name} progress`} aria-valuenow={box.done} aria-valuemax={total || 1}>
        <span style={{ width: `${progress}%` }} />
      </div>
      {visible.length === 0 && folded.length === 0 ? (
        <p className="area-empty">{filtered ? "Nothing this week." : "No tasks yet."}</p>
      ) : (
        <div className="area-task-list">
          {shown.map((item) => <AreaTaskRow key={item.id} item={item} today={today} progress={checklistProgress.get(item.id)} running={running.has(item.id)} />)}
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
              {showDone && folded.map((item) => <AreaTaskRow key={item.id} item={item} today={today} progress={checklistProgress.get(item.id)} running={running.has(item.id)} />)}
            </>
          )}
        </div>
      )}
    </article>
  );
}

function AreaTaskRow({ item, today, progress, running }: {
  item: Item;
  today: ISODate;
  progress?: ChecklistProgress;
  running: boolean;
}) {
  const { openTask } = useTaskPanel();
  const done = item.status === "done";
  return (
    <div className={`area-task-row${done ? " is-done" : ""}`}>
      <StatusMark item={item} today={today} />
      <div className="area-task-body">
        <button className="area-task-text" data-task-trigger onClick={() => openTask(item.id)}>{item.text}</button>
        <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? 0} />
      </div>
      {(item.priority === "high" || item.priority === "medium") && (
        <span
          className={`prio ${item.priority}`}
          title={item.priority === "high" ? "High priority" : "Medium priority"}
        >
          ▲
        </span>
      )}
      {running && <span className="working-tag">working</span>}
      {item.dueOn && (
        <span className={`due-tag${!done && item.dueOn < today ? " overdue" : ""}`}>
          {shortDate(item.dueOn)}{item.dueTime ? ` · ${compactTime(item.dueTime)}` : ""}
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
  const [calWidth, setCalWidth] = useState<number | null>(() => {
    try {
      const stored = window.localStorage.getItem("lifeos.calWidth");
      if (stored === null || stored.trim() === "") return null;
      const width = Number(stored);
      return Number.isFinite(width) && width >= 380 ? width : null;
    } catch {
      return null;
    }
  });
  const [dragging, setDragging] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const pendingCalWidthRef = useRef<number | null>(null);
  const [quoteIndex, setQuoteIndex] = useState(() => pickQuote(QUOTES.length));
  const [view, setView] = useState<"month" | "week">("month");
  const [anchor, setAnchor] = useState<ISODate>(() => today);

  useEffect(() => {
    if (!dragging) return;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    return () => {
      document.body.style.userSelect = previousUserSelect;
    };
  }, [dragging]);

  if (!snap) return <p className="empty">Loading…</p>;

  function saveCalWidth(width: number) {
    try {
      window.localStorage.setItem("lifeos.calWidth", String(width));
    } catch {
      // The dashboard remains usable when storage is unavailable.
    }
  }

  function clearCalWidth() {
    try {
      window.localStorage.removeItem("lifeos.calWidth");
    } catch {
      // The dashboard remains usable when storage is unavailable.
    }
  }

  function clampCalWidth(width: number, gridWidth: number) {
    return Math.min(Math.max(width, 380), gridWidth - 12 - 320);
  }

  function handleResizePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !gridRef.current) return;
    const gridRect = gridRef.current.getBoundingClientRect();
    const width = clampCalWidth(event.clientX - gridRect.left, gridRect.width);
    pendingCalWidthRef.current = width;
    setCalWidth(width);
  }

  function handleResizePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    if (pendingCalWidthRef.current !== null) {
      saveCalWidth(pendingCalWidthRef.current);
    }
  }

  function handleResizeKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const grid = gridRef.current;
    const calendar = grid?.querySelector<HTMLElement>(".calendar-card");
    if (!grid || !calendar) return;
    const currentWidth = calWidth ?? calendar.getBoundingClientRect().width;
    const gridWidth = grid.getBoundingClientRect().width;
    const width = clampCalWidth(currentWidth + (event.key === "ArrowRight" ? 24 : -24), gridWidth);
    setCalWidth(width);
    pendingCalWidthRef.current = width;
    saveCalWidth(width);
  }

  const stats = getDashboardStats({ items: snap.items, today });
  const progress = getChecklistProgress(snap.docs);
  const running = new Set(getInProgress(snap.items, snap.sessions).map(({ item }) => item.id));
  const firstDayOfWeek = weekStart(anchor);
  const range = view === "week"
    ? { from: firstDayOfWeek, to: addDays(firstDayOfWeek, 6) }
    : undefined;
  const boxes = getAreaOverview({ areas: snap.areas, items: snap.items, today, range });
  const quote = QUOTES[quoteIndex]!;
  const showAnotherQuote = () => setQuoteIndex(pickQuote(QUOTES.length, quoteIndex));

  return (
    <section className="dashboard">
      <header className="dashboard-header">
        <div className="dashboard-topline">
          <div className="dashboard-mark" aria-hidden="true"><span>✓</span></div>
          <div className="dashboard-rule" />
        </div>
        <div className="dashboard-intro">
          <h1>{greeting()}</h1>
          <p
            className="quote"
            role="button"
            tabIndex={0}
            title="Show another quote"
            onClick={showAnotherQuote}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                showAnotherQuote();
              }
            }}
          >
            “{quote.text}”{quote.author ? ` — ${quote.author}` : ""}
          </p>
        </div>
        <div className="dashboard-stats">
          <div><strong>{stats.dueNext7}</strong><span>due this week</span></div>
          <div><strong>{stats.doneLast7}</strong><span>done this week</span></div>
        </div>
      </header>
      <div
        className="dash-grid"
        ref={gridRef}
        style={{ "--cal-w": calWidth ? `${calWidth}px` : undefined } as React.CSSProperties}
      >
        <MonthCalendar
          items={snap.items}
          areas={snap.areas}
          today={today}
          view={view}
          anchor={anchor}
          onViewChange={setView}
          onAnchorChange={setAnchor}
        />
        <div
          className={`dash-resizer${dragging ? " dragging" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize calendar and areas"
          tabIndex={0}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            const calendar = gridRef.current?.querySelector<HTMLElement>(".calendar-card");
            pendingCalWidthRef.current = calWidth ?? calendar?.getBoundingClientRect().width ?? null;
            setDragging(true);
          }}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
          onDoubleClick={() => {
            setCalWidth(null);
            pendingCalWidthRef.current = null;
            clearCalWidth();
          }}
          onKeyDown={handleResizeKeyDown}
        />
        <section className="areas-panel">
          <header className="panel-heading"><h2>Your areas</h2><span>{boxes.length}</span></header>
          {range && (
            <p className="areas-filtered">
              Week of {shortDate(range.from)} – {shortDate(range.to)} · filtered
            </p>
          )}
          <div className="areas-scroll">
            <div className="area-tiles">
              {boxes.map((box, index) => (
                <AreaBox
                  key={box.area.id}
                  box={box}
                  today={today}
                  areas={snap.areas}
                  checklistProgress={progress}
                  running={running}
                  onOpenArea={onOpenArea}
                  filtered={!!range}
                  index={index}
                  onMove={(from, to) => void dropArea(activeAreas(snap.areas), from, to)}
                />
              ))}
              <AddAreaTile areas={snap.areas} />
            </div>
          </div>
        </section>
        <Concerns />
      </div>
    </section>
  );
}
