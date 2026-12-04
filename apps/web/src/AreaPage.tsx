import { useEffect, useRef, useState } from "react";
import type React from "react";
import {
  AREA_COLORS, findDoc, getChecklistProgress, getTaskMark, sortByUrgency,
  type Area, type ChecklistProgress, type Item,
} from "@lifeos/core";
import { addAreaTask, changeDue, drop, editAreaColor, editAreaName, planItem, uncheckItem } from "./actions";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";
import { StatusMark } from "./StatusMark";
import { useTaskPanel } from "./TaskPanel";
import { ProgressBar } from "./ProgressBar";

export function AreaPage({ areaId, highlightId, onBack }: {
  areaId: string;
  highlightId?: string;
  onBack: () => void;
}) {
  const snap = useSnapshot();
  const today = useToday();
  const highlightRef = useRef<HTMLLIElement>(null);
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState("");
  const [showColors, setShowColors] = useState(false);
  const [taskText, setTaskText] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState("");
  const [taskError, setTaskError] = useState("");

  useEffect(() => {
    const highlighted = snap?.items.find((item) => item.id === highlightId);
    if (highlighted?.status === "done") setShowDone(true);
  }, [highlightId, Boolean(snap)]);

  useEffect(() => {
    if (!highlightId || !snap) return;
    const row = highlightRef.current;
    if (!row) return;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    row.classList.add("flash");
    const timer = window.setTimeout(() => row.classList.remove("flash"), 1600);
    return () => window.clearTimeout(timer);
  }, [highlightId, showDone, Boolean(snap)]);

  if (!snap) return <p className="empty">Loading…</p>;

  const area = snap.areas.find((candidate) => candidate.id === areaId);
  const progress = getChecklistProgress(snap.docs);
  const areas = snap.areas;
  const tasks = snap.items.filter((item) =>
    !item.deletedAt && item.status !== "archived" &&
    (item.areaId === areaId || (!areaId && item.id === highlightId))
  );
  const openTasks = sortByUrgency(tasks.filter((item) => item.status !== "done"));
  const doneTasks = tasks.filter((item) => item.status === "done")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const completed = doneTasks.length;
  const total = tasks.length;

  async function saveName() {
    if (!area) return;
    try {
      await editAreaName(area, name, areas);
      setEditingName(false);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't rename area");
    }
  }

  async function createTask() {
    if (!area) return;
    try {
      await addAreaTask(taskText, area.id, dueOn || undefined);
      setTaskText("");
      setDueOn("");
      setTaskError("");
    } catch (e) {
      setTaskError(e instanceof Error ? e.message : "Couldn't add task");
    }
  }

  const areaStyle = area ? { "--area-color": area.color } as React.CSSProperties : undefined;

  return (
    <section className="area-page">
      <header className="area-page-head" style={areaStyle}>
        <button className="back-button" onClick={onBack}>← Dashboard</button>
        <div className="area-page-title">
          {area && editingName ? (
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void saveName();
                if (event.key === "Escape") setEditingName(false);
              }}
            />
          ) : <h1>{area?.name ?? "Area not found"}</h1>}
          {area && <span>{completed}/{total} complete</span>}
        </div>
        {area && (
          <div className="area-page-tools">
            {editingName ? (
              <>
                <button onClick={() => void saveName()}>Save name</button>
                <button className="secondary" onClick={() => setEditingName(false)}>Cancel</button>
              </>
            ) : (
              <>
                <button onClick={() => { setName(area.name); setEditingName(true); }}>Rename</button>
                <button onClick={() => setShowColors(!showColors)}>Color</button>
              </>
            )}
          </div>
        )}
        {showColors && area && (
          <div className="dashboard-swatches area-page-swatches">
            {AREA_COLORS.map((color) => (
              <button
                key={color}
                aria-label={`Choose ${color}`}
                aria-pressed={area.color === color}
                className={area.color === color ? "dashboard-swatch selected" : "dashboard-swatch"}
                style={{ background: color }}
                onClick={() => void editAreaColor(area, color)}
              />
            ))}
          </div>
        )}
        {area && (
          <div className="area-page-progress" role="progressbar" aria-valuenow={completed} aria-valuemax={total || 1}>
            <span style={{ width: `${total ? completed / total * 100 : 0}%` }} />
          </div>
        )}
      </header>

      {error && <p className="error">{error}</p>}
      <form className="area-add-task" onSubmit={(event) => { event.preventDefault(); void createTask(); }}>
        <input
          placeholder="Add a task to this area"
          value={taskText}
          onChange={(event) => setTaskText(event.target.value)}
        />
        <label className="due-field">Due <input type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} /></label>
        <button disabled={!area}>Add task</button>
      </form>
      {taskError && <p className="error">{taskError}</p>}
      {openTasks.length === 0 && doneTasks.length === 0 ? (
        <p className="empty">Nothing here yet. Add the first task above.</p>
      ) : (
        <ul className="area-page-tasks">
          {openTasks.map((item) => (
            <TaskRow
              key={item.id}
              item={item}
              today={today}
              highlight={item.id === highlightId}
              highlightRef={highlightRef}
              hasDoc={Boolean(findDoc(snap.docs, item.id))}
              progress={progress.get(item.id)}
            />
          ))}
        </ul>
      )}
      {doneTasks.length > 0 && (
        <section className="area-done">
          <button className="dash-more" onClick={() => setShowDone(!showDone)}>
            {showDone ? "▾" : "▸"} Done ({doneTasks.length})
          </button>
          {showDone && (
            <ul className="area-page-tasks">
              {doneTasks.map((item) => (
                <TaskRow
                  key={item.id}
                  item={item}
                  today={today}
                  highlight={item.id === highlightId}
                  highlightRef={highlightRef}
                  hasDoc={Boolean(findDoc(snap.docs, item.id))}
                  progress={progress.get(item.id)}
                />
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}

function TaskRow({ item, today, highlight, highlightRef, hasDoc, progress }: {
  item: Item;
  today: string;
  highlight: boolean;
  highlightRef: React.RefObject<HTMLLIElement | null>;
  hasDoc: boolean;
  progress?: ChecklistProgress;
}) {
  const { openTask } = useTaskPanel();
  const done = item.status === "done";
  const mark = getTaskMark(item, today);
  return (
    <li ref={highlight ? highlightRef : undefined} className={`area-page-task${done ? " is-done" : ""}`}>
      <span className="area-task-check"><StatusMark item={item} today={today} /></span>
      <div className="area-page-task-name">
        <div className="area-task-heading">
          <button className="area-task-text" data-task-trigger onClick={() => openTask(item.id)}>{item.text}</button>
          {hasDoc && <span className="tag">notes</span>}
        </div>
        <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? 0} />
      </div>
      <input
        type="date"
        aria-label={`Due date for ${item.text}`}
        value={item.dueOn ?? ""}
        onChange={(event) => void changeDue(item, event.target.value || undefined)}
      />
      <div className="task-actions">
        {mark === "open" && (
          <button onClick={() => void planItem(item, today)}>Do today</button>
        )}
        {mark === "done" && (
          <button onClick={() => void uncheckItem(item)}>Reopen</button>
        )}
        <button className="archive-task" onClick={() => void drop(item)}>Archive</button>
      </div>
    </li>
  );
}
