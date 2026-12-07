import { useState } from "react";
import {
  checklistLeft, getChecklistProgress, getToday,
  type ChecklistProgress, type TodayEntry,
} from "@lifeos/core";
import { useSnapshot } from "./useSnapshot";
import { useToday } from "./useToday";
import {
  completeTask, uncheckItem, tickRecurrence, untickRecurrence, planItem, drop, startTask, pauseTask,
} from "./actions";
import { PastDone } from "./PastDone";
import { ProgressBar } from "./ProgressBar";
import { formatDuration, getInProgress, isStale, workedMs } from "@lifeos/core";
import { useNow } from "./useNow";

function Row({
  entry, date, done, progress, worked, onError,
}: {
  entry: TodayEntry;
  date: string;
  done: boolean;
  progress?: ChecklistProgress;
  worked: number;
  onError: (message: string) => void;
}) {
  async function toggle() {
    if (entry.kind === "item" && entry.item) {
      if (done) {
        await uncheckItem(entry.item);
      } else {
        try {
          await completeTask(entry.item, date);
          onError("");
        } catch (error) {
          onError(error instanceof Error ? error.message : "Couldn't complete task");
        }
      }
    } else if (entry.kind === "recurrence" && entry.recurrence) {
      void (done ? untickRecurrence(entry.recurrence, date) : tickRecurrence(entry.recurrence, date));
    }
  }
  const remaining = entry.kind === "item" ? checklistLeft(progress) : 0;
  async function start() {
    if (!entry.item) return;
    try {
      await startTask(entry.item);
      onError("");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Couldn't start task");
    }
  }
  return (
    <li className={done ? "row done" : "row"}>
      <label>
        <input
          type="checkbox"
          checked={done}
          disabled={remaining > 0}
          title={remaining > 0
            ? `Finish the checklist first (${progress?.done ?? 0} of ${progress?.total ?? 0} done)`
            : undefined}
          onChange={() => void toggle()}
        />
        {entry.time && <span className="time">{entry.time}</span>}
        <div className="row-body">
          <span className="label">{entry.text}{done && worked > 0 ? ` · ${formatDuration(worked)}` : ""}</span>
          <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? 0} />
        </div>
        {entry.kind === "recurrence" && <span className="tag">repeats</span>}
      </label>
      {!done && entry.kind === "item" && entry.item && (
        <div className="row-actions">
          {worked > 0 && <span className="paused-badge">paused · {formatDuration(worked)}</span>}
          <button type="button" onClick={() => void start()}>
            {worked > 0 ? "Resume" : "Start"}
          </button>
        </div>
      )}
    </li>
  );
}

export function Today({ onPlan }: { onPlan: (date: string) => void }) {
  const date = useToday();
  const snap = useSnapshot();
  const nowMs = useNow();
  const [error, setError] = useState("");
  if (!snap) return <p className="empty">Loading…</p>;

  const progress = getChecklistProgress(snap.docs);
  const inProgress = getInProgress(snap.items, snap.sessions);
  const runningIds = new Set(inProgress.map(({ item }) => item.id));
  const view = getToday({
    date,
    items: snap.items,
    recurrences: snap.recurrences,
    completions: snap.completions,
  });

  const pretty = new Date(`${date}T00:00:00`).toLocaleDateString([], {
    weekday: "long", month: "long", day: "numeric",
  });
  const nothingAtAll = view.todo.length === 0 && view.done.length === 0;
  const todo = view.todo.filter((entry) => entry.kind !== "item" || !runningIds.has(entry.id));

  return (
    <section>
      <h2>{pretty}</h2>
      {error && <p className="error">{error}</p>}

      {inProgress.length > 0 && (
        <div className="block">
          <h3>In progress</h3>
          <ul className="list">
            {inProgress.map(({ item, session }) => {
              const itemProgress = progress.get(item.id);
              const remaining = checklistLeft(itemProgress);
              const worked = workedMs(snap.sessions, item.id, nowMs);
              const elapsed = nowMs - Date.parse(session.startedAt);
              return (
                <li key={item.id} className="card">
                  <div className="text">{item.text}</div>
                  <div className="meta">Working · {formatDuration(worked)}</div>
                  <ProgressBar done={itemProgress?.done ?? 0} total={itemProgress?.total ?? 0} label />
                  {isStale(session, nowMs) && (
                    <div className="warn-line">Running for {formatDuration(elapsed)}. Forgot to pause?</div>
                  )}
                  <div className="actions">
                    <button type="button" onClick={() => void pauseTask(item.id).then(() => setError("")).catch((cause) =>
                      setError(cause instanceof Error ? cause.message : "Couldn't pause task")
                    )}>Pause</button>
                    <button
                      type="button"
                      disabled={remaining > 0}
                      title={remaining > 0
                        ? `Finish the checklist first (${itemProgress?.done ?? 0} of ${itemProgress?.total ?? 0} done)`
                        : undefined}
                      onClick={() => void completeTask(item, date).then(() => setError("")).catch((cause) =>
                        setError(cause instanceof Error ? cause.message : "Couldn't complete task")
                      )}
                    >Finish</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {view.needsPlanning && (
        <div className="banner">
          <p>You haven't planned today.</p>
          <button onClick={() => onPlan(date)}>Plan now</button>
        </div>
      )}

      {view.leftovers.length > 0 && (
        <div className="block">
          <h3>Left over from earlier <span className="count">{view.leftovers.length}</span></h3>
          <ul className="list">
            {view.leftovers.map((item) => (
              <li key={item.id} className="card">
                <div className="text">{item.text}</div>
                <div className="actions">
                  <button onClick={() => void planItem(item, date)}>Do today</button>
                  <PastDone item={item} today={date} />
                  <button className="danger" onClick={() => void drop(item)}>Drop</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {view.dueUnplanned.length > 0 && (
        <div className="block">
          <h3>Due today, not planned</h3>
          <ul className="list">
            {view.dueUnplanned.map((item) => (
              <li key={item.id} className="card">
                <div className="text">{item.text}</div>
                <div className="actions">
                  <button onClick={() => void planItem(item, date)}>Do today</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {todo.length > 0 && (
        <ul className="list">
          {todo.map((e) => (
            <Row
              key={`${e.kind}:${e.id}`}
              entry={e}
              date={date}
              done={false}
              progress={e.item ? progress.get(e.item.id) : undefined}
              worked={e.item ? workedMs(snap.sessions, e.item.id, nowMs) : 0}
              onError={setError}
            />
          ))}
        </ul>
      )}

      {view.todo.length === 0 && view.done.length > 0 && (
        <p className="empty">All done for today ✓</p>
      )}

      {nothingAtAll && !view.needsPlanning && <p className="empty">Nothing on the list.</p>}

      {view.done.length > 0 && (
        <div className="block">
          <h3>Done <span className="count">{view.done.length}</span></h3>
          <ul className="list">
            {view.done.map((e) => (
              <Row
                key={`${e.kind}:${e.id}`}
                entry={e}
                date={date}
                done
                progress={e.item ? progress.get(e.item.id) : undefined}
                worked={e.item ? workedMs(snap.sessions, e.item.id, nowMs) : 0}
                onError={setError}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}