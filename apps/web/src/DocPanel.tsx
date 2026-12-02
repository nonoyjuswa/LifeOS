import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  DOC_TEMPLATES, docFile, toggleChecklistLine, type Item, type TaskDoc,
} from "@lifeos/core";
import { removeTaskDoc, renameTask, saveTaskDoc } from "./actions";
import { downloadText } from "./download";

const ChecklistLineContext = createContext<number | undefined>(undefined);

type Mode = "edit" | "split" | "preview";
type SaveStatus = "" | "Saving…" | "Saved" | "Couldn't save";

export function DocPanel({ item, doc, onClose }: {
  item: Item;
  doc: TaskDoc | undefined;
  onClose: () => void;
}) {
  const initialBody = doc?.body ?? "";
  const [title, setTitle] = useState(item.text);
  const [draft, setDraft] = useState(initialBody);
  const [mode, setMode] = useState<Mode>("edit");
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

  function chooseTemplate(body: string) {
    setStarted(true);
    if (body) {
      update(body);
      void flush();
    }
  }

  const components: Components = {
    a: ({ href, title, children }) => (
      <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>
    ),
    li: ({ node, className, children, ...props }) => {
      const line = node?.position?.start.line;
      const element = <li {...props} className={className}>{children}</li>;
      if (!className?.split(/\s+/).includes("task-list-item") || line === undefined) return element;
      return (
        <ChecklistLineContext.Provider value={line - 1}>
          {element}
        </ChecklistLineContext.Provider>
      );
    },
    input: ({ type, checked }) => {
      const lineFromContext = useContext(ChecklistLineContext);
      if (type !== "checkbox") return <input type={type} />;
      return (
        <input
          type="checkbox"
          checked={Boolean(checked)}
          onChange={() => {
            if (lineFromContext !== undefined) {
              update(toggleChecklistLine(latest.current, lineFromContext));
            }
          }}
        />
      );
    },
  };

  function preview() {
    if (!draft) return <p className="empty">Nothing written yet.</p>;
    return <div className="doc-preview"><Markdown remarkPlugins={[remarkGfm]} components={components}>{draft}</Markdown></div>;
  }

  return (
    <div className="doc-panel">
      <header className="doc-panel-header">
        <input
          className="doc-title"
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
        <button type="button" onClick={() => setMode("edit")}>Edit</button>
        <button type="button" onClick={() => setMode("split")}>Split</button>
        <button type="button" onClick={() => setMode("preview")}>Preview</button>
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
        <button
          className="panel-close"
          type="button"
          aria-label="Close notes"
          onClick={() => void closePanel()}
        >
          <span className="close-wide">»</span>
          <span className="close-narrow">← Back</span>
        </button>
        {status && <span className="doc-status" role="status">{status}</span>}
      </header>
      {!doc && draft.trim() === "" && !started ? (
        <div className="doc-templates">
          <p>Start from a template</p>
          {DOC_TEMPLATES.map((template) => (
            <button key={template.id} type="button" onClick={() => chooseTemplate(template.body)}>
              {template.label}
            </button>
          ))}
        </div>
      ) : (
        mode === "edit" ? (
          <textarea
            className="doc-editor"
            spellCheck={false}
            value={draft}
            onChange={(event) => update(event.target.value)}
          />
        ) : mode === "preview" ? preview() : (
          <div className="doc-split">
            <textarea
              className="doc-editor"
              spellCheck={false}
              value={draft}
              onChange={(event) => update(event.target.value)}
            />
            {preview()}
          </div>
        )
      )}
    </div>
  );
}
