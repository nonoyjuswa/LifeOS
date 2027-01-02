import { useEffect, useRef, useState } from "react";
import type React from "react";
import {
  activeAreas, addDays, AREA_COLORS, BOX_LIMIT, getAreaOverview, getDashboardStats, pickQuote, QUOTES,
  getToday, splitBoxItems, weekStart,
  getChecklistProgress, getInProgress,
  type Area, type AreaBox as AreaBoxData, type ChecklistProgress, type ISODate, type Item, type TodayEntry,
} from "@lifeos/core";
import { dropArea, editAreaColor, newArea, completeTask, uncheckItem, tickRecurrence, untickRecurrence } from "./actions";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";
import { Capture } from "./Capture";
import { MonthCalendar } from "./MonthCalendar";
import { Concerns } from "./Concerns";
import { StatusMark } from "./StatusMark";
import { useTaskPanel } from "./TaskPanel";
import { compactTime, shortDate } from "./dates";
import { ProgressBar } from "./ProgressBar";

export type SceneTime = "morning" | "day" | "evening" | "night";
export type ScenePreview = SceneTime | "auto";

export function sceneTimeAt(timestamp: number): SceneTime {
  const hour = new Date(timestamp).getHours();
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "evening";
  return "night";
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const SCENE_TIMES: SceneTime[] = ["morning", "day", "evening", "night"];

function sceneGreeting(time: SceneTime): string {
  if (time === "morning") return "Good morning";
  if (time === "day") return "Good day";
  if (time === "evening") return "Good evening";
  return "Good night";
}

function SceneArtwork() {
  return (
    <>
      <svg className="scene-art scene-underwater" viewBox="0 0 1200 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="water-depth" x2="0" y2="1">
            <stop offset="0" stopColor="var(--scene-water-top)" />
            <stop offset="1" stopColor="var(--scene-water-bottom)" />
          </linearGradient>
          <linearGradient id="ray-fade" x2="0" y2="1">
            <stop offset="0" stopColor="#fff4c9" stopOpacity=".42" />
            <stop offset="1" stopColor="#fff4c9" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="1200" height="560" fill="url(#water-depth)" />
        <g className="scene-rays" fill="url(#ray-fade)">
          <path d="M130 0h92l230 440H320z" />
          <path d="M370 0h68l140 440h-90z" />
          <path d="M675 0h105l-5 440h-95z" />
          <path d="M970 0h70L900 440h-90z" />
        </g>
        <path className="scene-sea-floor" d="M0 446q130-35 248 0t240 0q115-34 232 0t240 0q120-42 240 0v114H0z" />
        <g transform="translate(265 194)">
          <g className="scene-fish scene-fish-one" fill="#f4d993">
            <path d="M0 0q27-23 55 0-28 23-55 0m51 0 16-13v26z" />
            <circle cx="16" cy="-2" r="2" fill="#294653" />
          </g>
        </g>
        <g transform="translate(735 280)">
          <g className="scene-fish scene-fish-two" fill="#f7b88a">
            <path d="M0 0q20-17 42 0-22 17-42 0m39 0 13-10v20z" />
            <circle cx="12" cy="-2" r="1.7" fill="#294653" />
          </g>
        </g>
        <g transform="translate(955 155)">
          <g className="scene-fish scene-fish-three" fill="#c5e8d2">
            <path d="M0 0q18-15 37 0-19 15-37 0m34 0 12-9v18z" />
            <circle cx="11" cy="-2" r="1.5" fill="#294653" />
          </g>
        </g>
        <g className="scene-coral" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M92 492v-82m0 29-25-24m25 42 27-29m-27 4 4-32m-4 51-18-18" stroke="#ef967e" strokeWidth="13" />
          <path d="M1060 496v-92m0 32-27-27m27 43 30-35m-30 13 2-42m-2 59 20-23" stroke="#dc8a70" strokeWidth="15" />
          <path d="M170 500v-46m0 17-15-13m15 24 19-18m-19 4 2-23" stroke="#e2bd79" strokeWidth="8" />
          <path d="M1000 505v-50m0 17-17-14m17 27 18-20" stroke="#98c7a4" strokeWidth="9" />
        </g>
        <g className="scene-bottom-clams" fill="none" stroke="#e8c994" strokeWidth="3" strokeLinecap="round">
          <path d="M380 474q20-31 40 0m-40 0q20 22 40 0m-30-17 6 17m8-20 1 20m8-17-4 17" />
          <path d="M790 487q17-27 34 0m-34 0q17 19 34 0m-25-15 5 15m8-17 1 17m7-14-4 14" />
        </g>
      </svg>
      <svg className="scene-art scene-garden" viewBox="0 0 1200 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="1200" height="560" className="scene-sky" />
        <circle className="scene-sun" cx="930" cy="112" r="52" />
        <g className="scene-moon">
          <path d="M951 62a49 49 0 1 0 49 69 41 41 0 0 1-49-69z" />
        </g>
        <g className="scene-stars" fill="#fff5d6">
          <path d="m791 88 4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
          <path d="m1080 154 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
          <circle cx="878" cy="198" r="2.5" /><circle cx="1040" cy="78" r="2" />
        </g>
        <path className="scene-hill-back" d="M0 330q170-144 350-32t340 7q155-96 300-23t210 15v263H0z" />
        <path className="scene-hill-front" d="M0 402q170-80 345-13t321-4q190-101 328-15t206 24v166H0z" />
        <g className="scene-house" transform="translate(650 0)">
          <path className="house-shadow" d="M138 395h226v112H138z" />
          <path className="house-wall" d="M151 339h203v171H151z" />
          <path className="house-roof" d="m126 346 126-105 132 105z" />
          <path className="house-door" d="M232 414h46v96h-46z" />
          <path className="house-window" d="M168 369h39v38h-39zM299 369h39v38h-39z" />
          <path className="house-window-cross" d="M187 369v38m-19-19h39m111-19v38m-19-19h39" />
          <path className="house-chimney" d="M302 267h29v48h-29z" />
        </g>
        <g className="scene-tree" fill="#426e55">
          <path d="M49 400q-40-40 0-90-20-48 28-75 50 12 42 58 31 42-5 89z" />
          <path d="M72 406v-96" fill="none" stroke="#725842" strokeWidth="12" strokeLinecap="round" />
          <path d="M1090 425q-38-39 0-85-16-46 31-70 47 13 39 57 27 40-5 82z" />
          <path d="M1113 429v-91" fill="none" stroke="#725842" strokeWidth="11" strokeLinecap="round" />
        </g>
        <g className="scene-garden-flowers">
          <path d="M450 484v-45m0 25q-18-21-30-9m30 18q17-20 28-8" fill="none" stroke="#4c8153" strokeWidth="5" strokeLinecap="round" />
          <path d="M450 432q-16-20 0-30 16 10 0 30m0 0q-20-15-30 0 12 17 30 0m0 0q18-19 31-2-7 18-31 2m0 0q-17 17-30 4 8-19 30-4" fill="#f1b76f" />
          <circle cx="450" cy="432" r="6" fill="#754d39" />
          <path d="M590 499v-38m0 20q-14-17-26-7m26 14q14-16 24-7" fill="none" stroke="#4c8153" strokeWidth="4" strokeLinecap="round" />
          <path d="M590 463q-14-17 0-25 14 8 0 25m0 0q-17-12-26 1 11 13 26-1m0 0q15-15 26-1-7 14-26 1" fill="#e99591" />
          <circle cx="590" cy="463" r="5" fill="#f5d885" />
          <path d="M850 489v-43m0 24q-15-19-27-8m27 14q16-18 25-7" fill="none" stroke="#4c8153" strokeWidth="4" strokeLinecap="round" />
          <path d="M850 452q-14-17 0-25 14 8 0 25m0 0q-17-12-26 1 11 13 26-1m0 0q15-15 26-1-7 14-26 1" fill="#d9a3cf" />
          <circle cx="850" cy="452" r="5" fill="#f4d482" />
        </g>
        <g className="scene-fireflies" fill="#ffed9a">
          <circle cx="433" cy="318" r="3" /><circle cx="684" cy="356" r="2.5" /><circle cx="872" cy="298" r="3" />
        </g>
      </svg>
    </>
  );
}

function SceneGlyph({ kind, done }: { kind: TodayEntry["kind"]; done: boolean }) {
  return kind === "item" ? (
    <svg className={`scene-glyph-art scene-clam${done ? " is-done" : ""}`} viewBox="0 0 48 42" aria-hidden="true">
      <path className="clam-lower" d="M7 29q17 19 34 0z" fill="#f1c58f" stroke="#8f5f51" strokeWidth="2" />
      <g className="clam-upper">
        <path d="M7 29q2-22 17-22t17 22q-17 10-34 0z" fill="#f6d8a8" stroke="#8f5f51" strokeWidth="2" />
        <path d="M14 27q3-13 10-16m0 17q0-10 0-17m7 16q-2-10-7-16" fill="none" stroke="#c28c71" strokeWidth="1.5" />
      </g>
      <ellipse className="clam-pearl" cx="24" cy="28" rx="5" ry="5" fill="#fff8dc" stroke="#d7c7e8" strokeWidth="1.5" />
    </svg>
  ) : (
    <svg className={`scene-glyph-art scene-flower${done ? " is-done" : ""}`} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 43V23m0 14q-9-12-16-4m16-2q8-12 16-4" fill="none" stroke="#78a76b" strokeWidth="3" strokeLinecap="round" />
      <path className="flower-bud" d="M24 25q-12-9 0-18 12 9 0 18" fill="#e59b83" stroke="#a96562" strokeWidth="1.5" />
      <g className="flower-bloom">
        <circle cx="24" cy="16" r="7" fill="#f2b4a8" />
        <circle cx="33" cy="22" r="7" fill="#f5c3a0" />
        <circle cx="29" cy="32" r="7" fill="#eaa1ad" />
        <circle cx="18" cy="32" r="7" fill="#f2b4a8" />
        <circle cx="15" cy="22" r="7" fill="#f5c3a0" />
        <circle cx="24" cy="24" r="5" fill="#f2d580" />
      </g>
    </svg>
  );
}

function DashboardScene({
  time, preview, onPreview, plainLook, onPlainLookChange, date, done, total, quote, onNextQuote,
  entries, visible,
}: {
  time: SceneTime;
  preview: ScenePreview;
  onPreview: (preview: ScenePreview) => void;
  plainLook: boolean;
  onPlainLookChange: (plain: boolean) => void;
  date: string;
  done: number;
  total: number;
  quote: string;
  onNextQuote: () => void;
  entries: { entry: TodayEntry; done: boolean }[];
  visible: boolean;
}) {
  const shown = entries.slice(0, 20);
  const remaining = Math.max(0, entries.length - shown.length);
  return (
    <header className="dashboard-scene" data-time={time} data-page-visible={visible}>
      <SceneArtwork />
      <div className="scene-shade" />
      <nav className="scene-toolbar" aria-label="Scene preview">
        {SCENE_TIMES.map((value) => (
          <button key={value} type="button" aria-pressed={preview === value} onClick={() => onPreview(value)}>
            {value[0]!.toUpperCase() + value.slice(1)}
          </button>
        ))}
        <button type="button" className="scene-auto" aria-pressed={preview === "auto"} onClick={() => onPreview("auto")}>Auto</button>
        <label className="scene-plain-toggle">
          <input type="checkbox" checked={plainLook} onChange={(event) => onPlainLookChange(event.target.checked)} />
          <span>Plain look</span>
        </label>
      </nav>
      <div className="scene-copy">
        <p className="scene-eyebrow">A little space to begin again</p>
        <h1>{sceneGreeting(time)}</h1>
        <p className="scene-date">{date}</p>
        <div className="scene-progress" aria-label={`${done} of ${total} today's items complete`}>
          <span className="scene-progress-track"><span style={{ width: `${total ? done / total * 100 : 0}%` }} /></span>
          <span>{total ? `${done} of ${total} on today's list` : "A clear day ahead"}</span>
        </div>
        <button type="button" className="scene-quote" title="Show another quote" onClick={onNextQuote}>
          “{quote}”
        </button>
      </div>
      <div className="scene-glyphs" aria-hidden="true">
        {shown.map(({ entry, done }, index) => (
          <span
            key={`${entry.kind}:${entry.id}`}
            className={`scene-glyph-slot${done ? " is-done" : ""}`}
            style={{ "--glyph-index": index } as React.CSSProperties}
          >
            <SceneGlyph kind={entry.kind} done={done} />
          </span>
        ))}
        {remaining > 0 && <span className="scene-glyph-more">+{remaining}</span>}
      </div>
    </header>
  );
}

function DashboardTodayCards({
  date, entries, doneKeys, progress,
}: {
  date: ISODate;
  entries: TodayEntry[];
  doneKeys: Set<string>;
  progress: Map<string, ChecklistProgress>;
}) {
  const [error, setError] = useState("");
  const { openTask } = useTaskPanel();

  async function toggle(entry: TodayEntry, done: boolean): Promise<void> {
    try {
      if (entry.kind === "item" && entry.item) {
        if (done) await uncheckItem(entry.item);
        else await completeTask(entry.item, date);
      } else if (entry.kind === "recurrence" && entry.recurrence) {
        if (done) await untickRecurrence(entry.recurrence, date);
        else await tickRecurrence(entry.recurrence, date);
      }
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't update today's list");
    }
  }

  return (
    <section className="dashboard-today glass-panel">
      <header className="dashboard-today-heading">
        <div><p>Small steps count</p><h2>Today's tasks</h2></div>
        <span>{entries.length} {entries.length === 1 ? "item" : "items"}</span>
      </header>
      {entries.length === 0 ? (
        <p className="dashboard-today-empty">Nothing on today's list yet. Enjoy the breathing room.</p>
      ) : (
        <ul className="dashboard-today-list">
          {entries.map((entry) => {
            const done = doneKeys.has(`${entry.kind}:${entry.id}`);
            const checklist = entry.item ? progress.get(entry.item.id) : undefined;
            const remaining = checklist ? checklist.total - checklist.done : 0;
            return (
              <li key={`${entry.kind}:${entry.id}`} className={done ? "dashboard-today-card is-done" : "dashboard-today-card"}>
                <input
                  type="checkbox"
                  checked={done}
                  disabled={remaining > 0}
                  aria-label={`${done ? "Unfinish" : "Finish"} ${entry.text}`}
                  title={remaining > 0 ? `Finish the checklist first (${checklist?.done ?? 0} of ${checklist?.total ?? 0} done)` : undefined}
                  onChange={() => void toggle(entry, done)}
                />
                <div className="dashboard-today-content">
                  {entry.item ? (
                    <button type="button" data-task-trigger onClick={() => { if (entry.item) openTask(entry.item.id); }}>{entry.text}</button>
                  ) : <span>{entry.text}</span>}
                  {entry.time && <small>{entry.time}</small>}
                </div>
                {entry.kind === "recurrence" && <span className="dashboard-repeat-tag">Repeats</span>}
                {checklist && checklist.total > 0 && (
                  <span className="dashboard-checklist-progress">{checklist.done}/{checklist.total}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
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

export function Dashboard({
  onOpenArea,
  plainLook,
  onPlainLookChange,
  sceneTime,
  scenePreview,
  onScenePreview,
  captureText,
  onCaptureTextChange,
  captureSaved,
  onCaptureSavedChange,
}: {
  onOpenArea: (areaId: string, itemId?: string) => void;
  plainLook: boolean;
  onPlainLookChange: (plain: boolean) => void;
  sceneTime: SceneTime;
  scenePreview: ScenePreview;
  onScenePreview: (preview: ScenePreview) => void;
  captureText: string;
  onCaptureTextChange: (value: string) => void;
  captureSaved: string;
  onCaptureSavedChange: (value: string) => void;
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
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);

  useEffect(() => {
    if (!dragging) return;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    return () => {
      document.body.style.userSelect = previousUserSelect;
    };
  }, [dragging]);

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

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
  const todayView = getToday({
    date: today,
    items: snap.items,
    recurrences: snap.recurrences,
    completions: snap.completions,
  });
  const todayEntries = [...todayView.todo, ...todayView.done].sort((a, b) => {
    if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time);
    if (a.time && !b.time) return -1;
    if (!a.time && b.time) return 1;
    return a.order - b.order || a.createdAt.localeCompare(b.createdAt);
  });
  const doneKeys = new Set(todayView.done.map((entry) => `${entry.kind}:${entry.id}`));
  const firstDayOfWeek = weekStart(anchor);
  const range = view === "week"
    ? { from: firstDayOfWeek, to: addDays(firstDayOfWeek, 6) }
    : undefined;
  const boxes = getAreaOverview({ areas: snap.areas, items: snap.items, today, range });
  const quote = QUOTES[quoteIndex]!;
  const showAnotherQuote = () => setQuoteIndex(pickQuote(QUOTES.length, quoteIndex));
  const sceneDate = new Date(`${today}T12:00:00`).toLocaleDateString([], {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });
  const sceneEntries = todayEntries.map((entry) => ({
    entry,
    done: doneKeys.has(`${entry.kind}:${entry.id}`),
  }));

  return (
    <section className={`dashboard${plainLook ? " dashboard-plain" : ""}`}>
      {plainLook ? (
        <header className="dashboard-header">
        <div className="dashboard-topline">
          <div className="dashboard-mark" aria-hidden="true"><span>✓</span></div>
          <div className="dashboard-rule" />
          <label className="dashboard-plain-toggle">
            <input type="checkbox" checked={plainLook} onChange={(event) => onPlainLookChange(event.target.checked)} />
            <span>Plain look</span>
          </label>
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
      ) : (
        <>
          <DashboardScene
            time={sceneTime}
            preview={scenePreview}
            onPreview={onScenePreview}
            plainLook={plainLook}
            onPlainLookChange={onPlainLookChange}
            date={sceneDate}
            done={doneKeys.size}
            total={todayEntries.length}
            quote={`${quote.text}${quote.author ? ` — ${quote.author}` : ""}`}
            onNextQuote={showAnotherQuote}
            entries={sceneEntries}
            visible={pageVisible}
          />
          <DashboardTodayCards
            date={today}
            entries={todayEntries}
            doneKeys={doneKeys}
            progress={progress}
          />
          <section className="dashboard-capture glass-panel">
            <header><p>Make room for what matters</p><h2>Clear your head</h2></header>
            <Capture
              text={captureText}
              onTextChange={onCaptureTextChange}
              saved={captureSaved}
              onSavedChange={onCaptureSavedChange}
            />
          </section>
        </>
      )}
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
