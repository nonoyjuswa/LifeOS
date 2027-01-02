import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Editor } from "@tiptap/core";
import {
  checklistLeft, checklistProgress, DOC_TEMPLATES, docFile, formatDuration, getTaskMark,
  findBacklinks, isStale, sessionsOf, workedMs,
  type Area, type Item, type Priority, type TaskDoc, type WorkSession,
} from "@lifeos/core";
import {
  changeDeadline, changeDueTime, changePriority, completeTask, pauseTask, planItem, removeTaskDoc, startTask,
  renameTask, saveTaskDoc, uncheckItem,
} from "./actions";
import { AreaPicker } from "./AreaPicker";
import { compactTime, shortDate, TIME_PRESETS } from "./dates";
import { downloadText } from "./download";
import { NoteEditor } from "./NoteEditor";
import { PastDone } from "./PastDone";
import { ProgressBar } from "./ProgressBar";
import { StatusMark } from "./StatusMark";
import { useToday } from "./useToday";
import { useNow } from "./useNow";
import { useTaskPanel } from "./TaskPanel";

type View = "page" | "source";
type SaveStatus = "" | "Saving…" | "Saved" | "Couldn't save";

export function DocPanel({ item, doc, areas, sessions, items, docs, onClose }: {
  item: Item;
  doc: TaskDoc | undefined;
  areas: Area[];
  sessions: WorkSession[];
  items: Item[];
  docs: TaskDoc[];
  onClose: () => void;
}) {
  const initialBody = doc?.body ?? "";
  const [title, setTitle] = useState(item.text);
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [deadlineError, setDeadlineError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [draft, setDraft] = useState(initialBody);
  const [view, setView] = useState<View>("page");
  const [editorKey, setEditorKey] = useState(0);
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<SaveStatus>("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const latest = useRef(initialBody);
  const lastSaved = useRef(initialBody);
  const latestTitle = useRef(item.text);
  const lastSavedTitle = useRef(item.text);
  const timer = useRef<ReturnType<typeof window.setTimeout> | undefined>(undefined);
  const flushing = useRef<Promise<void> | undefined>(undefined);
  const flushRequested = useRef(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const focusEditorOnReady = useRef(false);
  const today = useToday();
  const nowMs = useNow();
  const { openTask } = useTaskPanel();
  const mark = getTaskMark(item, today);
  const running = sessionsOf(sessions, item.id).find((session) => session.endedAt === undefined);
  const worked = workedMs(sessions, item.id, nowMs);
  const progress = checklistProgress(draft);
  const remaining = checklistLeft(progress);
  const area = areas.find((candidate) => candidate.id === item.areaId);
  const backlinks = useMemo(() => findBacklinks(item.id, docs, items), [item.id, docs, items]);

  useEffect(() => {
    const remoteBody = doc?.body ?? "";
    if (latest.current === lastSaved.current && remoteBody !== draft) {
      setDraft(remoteBody);
      latest.current = remoteBody;
      lastSaved.current = remoteBody;
      setEditorKey((key) => key + 1);
    }

    if (latestTitle.current === lastSavedTitle.current && item.text !== title) {
      setTitle(item.text);
      latestTitle.current = item.text;
      lastSavedTitle.current = item.text;
    }
  }, [doc?.body, item.text]);

  useEffect(() => {
    const input = titleRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [title]);

  const flush = useCallback((): Promise<void> => {
    if (flushing.current) {
      flushRequested.current = true;
      return flushing.current;
    }

    const saveChanges = async () => {
      do {
        flushRequested.current = false;
        if (timer.current !== undefined) {
          window.clearTimeout(timer.current);
          timer.current = undefined;
        }
        const bodyChanged = latest.current !== lastSaved.current;
        const nextTitle = latestTitle.current.trim();
        const titleChanged = nextTitle !== lastSavedTitle.current && Boolean(nextTitle);
        if (!bodyChanged && !titleChanged) continue;

        let failed = false;
        if (bodyChanged) {
          const body = latest.current;
          const previousSaved = lastSaved.current;
          lastSaved.current = body;
          setStatus("Saving…");
          try {
            await saveTaskDoc(item.id, body);
          } catch {
            lastSaved.current = previousSaved;
            failed = true;
          }
        }
        if (titleChanged) {
          const previousSaved = lastSavedTitle.current;
          lastSavedTitle.current = nextTitle;
          setStatus("Saving…");
          try {
            await renameTask(item.id, nextTitle);
          } catch {
            lastSavedTitle.current = previousSaved;
            failed = true;
          }
        }
        setStatus(failed ? "Couldn't save" : "Saved");
      } while (flushRequested.current);
    };

    const pending = saveChanges();
    const tracked = pending.finally(() => {
      if (flushing.current === tracked) flushing.current = undefined;
    });
    flushing.current = tracked;
    return tracked;
  }, [item.id]);

  const update = useCallback((next: string) => {
    setDraft(next);
    latest.current = next;
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, 800);
  }, [flush]);

  const updateTitle = useCallback((next: string) => {
    setTitle(next);
    latestTitle.current = next;
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, 800);
  }, [flush]);

  useEffect(() => () => { void flush(); }, [flush]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [flush]);

  async function closePanel() {
    await flush();
    onClose();
  }

  async function openLinkedTask(id: string) {
    await flush();
    if (latest.current !== lastSaved.current || latestTitle.current.trim() !== lastSavedTitle.current) return;
    openTask(id);
  }

  async function deleteNotes() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    if (timer.current !== undefined) {
      window.clearTimeout(timer.current);
      timer.current = undefined;
    }
    try {
      await removeTaskDoc(item.id);
      setDraft("");
      latest.current = "";
      lastSaved.current = "";
      setStarted(false);
      setConfirmDelete(false);
      setStatus("");
    } catch {
      setStatus("Couldn't save");
    }
  }

  async function updateDeadline(startOn: string | undefined, dueOn: string | undefined) {
    try {
      await changeDeadline(item.id, startOn, dueOn);
      setDeadlineError("");
    } catch (e) {
      setDeadlineError(e instanceof Error ? e.message : "Couldn't update deadline");
    }
  }

  async function updateDueTime(time: string | undefined) {
    try {
      await changeDueTime(item.id, time);
      setDeadlineError("");
    } catch (e) {
      setDeadlineError(e instanceof Error ? e.message : "Couldn't update deadline");
    }
  }

  async function markDone() {
    try {
      await flush();
      await completeTask(item, today);
      setStatusError("");
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : "Couldn't complete task");
    }
  }

  async function updateWork(action: () => Promise<void>, fallback: string) {
    try {
      await action();
      setStatusError("");
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : fallback);
    }
  }

  function chooseTemplate(body: string) {
    update(body);
    setStarted(true);
    setView("page");
    setEditorKey((key) => key + 1);
    void flush();
  }

  const deadlineLabel = item.dueOn
    ? `${item.startOn
      ? `${shortDate(item.startOn)} → ${shortDate(item.dueOn)}`
      : shortDate(item.dueOn)}${item.dueTime ? ` · ${compactTime(item.dueTime)}` : ""}`
    : "Empty";

  function startWriting() {
    setStarted(true);
    if (view === "source") {
      focusEditorOnReady.current = true;
      editorRef.current = null;
      setEditorKey((key) => key + 1);
      setView("page");
    } else if (editorRef.current) {
      editorRef.current.commands.focus("start");
    } else {
      focusEditorOnReady.current = true;
    }
  }

  function toggleView() {
    if (view === "page") {
      editorRef.current = null;
      setView("source");
    } else {
      setEditorKey((key) => key + 1);
      setView("page");
    }
  }

  return (
    <div className="doc-panel">
      <div className="doc-inner">
        <div className="doc-topbar">
          <button
            className="panel-close"
            type="button"
            aria-label="Close notes"
            onClick={() => void closePanel()}
          >
            <span className="close-wide">»</span>
            <span className="close-narrow">← Back</span>
          </button>
          <div className="doc-topbar-actions">
            <details className="panel-menu">
              <summary aria-label="Task menu">⋯</summary>
              <div className="panel-menu-content">
                <button type="button" onClick={toggleView}>
                  {view === "page" ? "Source" : "Page view"}
                </button>
                <button
                  type="button"
                  disabled={!draft}
                  onClick={() => {
                    const { filename, content } = docFile(title.trim() || item.text, draft);
                    downloadText(filename, content);
                  }}
                >
                  Export .md
                </button>
                <button
                  type="button"
                  onClick={() => void deleteNotes()}
                  onBlur={() => setConfirmDelete(false)}
                >
                  {confirmDelete ? "Really delete?" : "Delete notes"}
                </button>
              </div>
            </details>
            {status && <span className="doc-status" role="status">{status}</span>}
          </div>
        </div>
        <textarea
          ref={titleRef}
          className="doc-title"
          rows={1}
          placeholder="Untitled"
          aria-label="Task name"
          value={title}
          onChange={(event) => updateTitle(event.target.value)}
          onBlur={() => {
            if (!title.trim()) {
              setTitle(lastSavedTitle.current);
              latestTitle.current = lastSavedTitle.current;
            }
            void flush();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              const input = event.currentTarget;
              startWriting();
              void flush().then(() => input.blur());
            }
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setTitle(lastSavedTitle.current);
              latestTitle.current = lastSavedTitle.current;
            }
          }}
        />
        <div className="props">
          <div className="prop">
            <span className="prop-label">Category</span>
            <div
              className={item.areaId ? "prop-value has-area" : "prop-value"}
              style={area ? { "--c": area.color } as CSSProperties : undefined}
            >
              <AreaPicker item={item} areas={areas} />
            </div>
          </div>
          <div className="prop">
            <span className="prop-label">Priority</span>
            <div className="prop-value">
              <select
                aria-label="Priority"
                value={item.priority ?? ""}
                onChange={(event) => void changePriority(
                  item.id, (event.target.value || undefined) as Priority | undefined
                )}
              >
                <option value="">None</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          {progress.total > 0 && (
            <div className="prop">
              <span className="prop-label">Progress</span>
              <div className="prop-value">
                <ProgressBar done={progress.done} total={progress.total} label />
              </div>
            </div>
          )}
          <div className="prop">
            <span className="prop-label">Deadline</span>
            <div className="prop-value deadline-value">
              <button
                className="prop-button"
                type="button"
                aria-expanded={deadlineOpen}
                onClick={() => setDeadlineOpen(!deadlineOpen)}
              >
                {deadlineLabel}
              </button>
              {deadlineOpen && (
                <div className="deadline-editor">
                  <label>
                    Deadline
                    <input
                      type="date"
                      aria-label="Deadline"
                      value={item.dueOn ?? ""}
                      onChange={(event) => {
                        const value = event.target.value || undefined;
                        if (!value) void updateDeadline(undefined, undefined);
                        else void updateDeadline(item.startOn, value);
                      }}
                    />
                  </label>
                  <label>
                    Starts
                    <input
                      type="date"
                      aria-label="Starts"
                      value={item.startOn ?? ""}
                      max={item.dueOn}
                      disabled={!item.dueOn}
                      onChange={(event) => void updateDeadline(event.target.value || undefined, item.dueOn)}
                    />
                  </label>
                  <label>
                    Time
                    <input
                      type="time"
                      aria-label="Deadline time"
                      value={item.dueTime ?? ""}
                      disabled={!item.dueOn}
                      onChange={(event) => void updateDueTime(event.target.value || undefined)}
                    />
                  </label>
                  {TIME_PRESETS.map((preset) => (
                    <button
                      key={preset.time}
                      className="prop-button"
                      type="button"
                      onClick={() => void updateDueTime(preset.time)}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    className="prop-button"
                    type="button"
                    onClick={() => void updateDueTime(undefined)}
                  >
                    No time
                  </button>
                  <button
                    className="prop-button"
                    type="button"
                    onClick={() => void updateDeadline(undefined, undefined)}
                  >
                    Clear
                  </button>
                  {deadlineError && <p className="error" role="alert">{deadlineError}</p>}
                </div>
              )}
            </div>
          </div>
          <div className="prop">
            <span className="prop-label">Status</span>
            <div className="prop-value prop-status">
              <StatusMark item={item} today={today} />
              {running ? (
                <>
                  <span>Working · {formatDuration(worked)}</span>
                  <button
                    className="prop-button"
                    type="button"
                    onClick={() => void updateWork(() => pauseTask(item.id), "Couldn't pause task")}
                  >
                    Pause
                  </button>
                  <button
                    className="prop-button"
                    type="button"
                    disabled={remaining > 0}
                    onClick={() => void markDone()}
                  >
                    Finish
                  </button>
                  {isStale(running, nowMs) && (
                    <p className="warn-line">
                      Running for {formatDuration(nowMs - Date.parse(running.startedAt))}. Forgot to pause?
                    </p>
                  )}
                </>
              ) : mark === "open" ? (
                <>
                  <span>Not planned</span>
                  <button className="prop-button" type="button" onClick={() => void planItem(item, today)}>
                    Do today
                  </button>
                  <PastDone item={item} today={today} />
                </>
              ) : mark === "today" ? (
                <>
                  <span>Planned for today</span>
                  <button
                    className="prop-button"
                    type="button"
                    onClick={() => void updateWork(
                      () => startTask(item), "Couldn't start task"
                    )}
                  >
                    {worked > 0 ? "Resume" : "Start"}
                  </button>
                  <button
                    className="prop-button"
                    type="button"
                    disabled={remaining > 0}
                    onClick={() => void markDone()}
                  >
                    Mark done
                  </button>
                </>
              ) : (
                <>
                  <span>Done</span>
                  <button className="prop-button" type="button" onClick={() => void uncheckItem(item)}>
                    Reopen
                  </button>
                </>
              )}
              {!running && mark !== "open" && worked > 0 && <span>Worked {formatDuration(worked)}</span>}
              {remaining > 0 && (
                <p className="prop-hint">
                  Finish the checklist first ({progress.done} of {progress.total} done)
                </p>
              )}
              {statusError && <p className="error">{statusError}</p>}
            </div>
          </div>
        </div>
        <hr className="doc-divider" />
        {!doc && draft.trim() === "" && !started ? (
          <div className="doc-templates">
            <p>Press Enter to start writing, or start from:</p>
            {DOC_TEMPLATES.filter((template) => template.id !== "blank").map((template) => (
              <button key={template.id} type="button" onClick={() => chooseTemplate(template.body)}>
                {template.label}
              </button>
            ))}
          </div>
        ) : (
          view === "source" ? (
            <textarea
              className="doc-source"
              spellCheck={false}
              value={draft}
              onChange={(event) => update(event.target.value)}
            />
          ) : (
            <NoteEditor
              key={editorKey}
              markdown={draft}
              dirty={latest.current !== lastSaved.current}
              itemId={item.id}
              items={items}
              onChange={update}
              onOpenTask={(id) => void openLinkedTask(id)}
              onReady={(editor) => {
                editorRef.current = editor;
                if (focusEditorOnReady.current) {
                  focusEditorOnReady.current = false;
                  editor.commands.focus("start");
                }
              }}
            />
          )
        )}
        <div className="doc-backlinks">
          <h3>Linked from</h3>
          {backlinks.length ? (
            <ul>
              {backlinks.map((source) => (
                <li key={source.id}>
                  <button type="button" onClick={() => void openLinkedTask(source.id)}>{source.text}</button>
                </li>
              ))}
            </ul>
          ) : <p>No links yet.</p>}
        </div>
      </div>
    </div>
  );
}
