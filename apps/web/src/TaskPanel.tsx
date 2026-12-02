import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { findDoc } from "@lifeos/core";
import { DocPanel } from "./DocPanel";
import { useSnapshot } from "./useSnapshot";

type TaskPanelContextValue = {
  openTask: (id: string) => void;
  closeTask: () => void;
};

const TaskPanelContext = createContext<TaskPanelContextValue | undefined>(undefined);

export function useTaskPanel(): TaskPanelContextValue {
  const context = useContext(TaskPanelContext);
  if (!context) throw new Error("useTaskPanel must be used within a TaskPanelProvider");
  return context;
}

export function TaskPanelProvider({ children }: { children: ReactNode }) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof window.setTimeout> | undefined>(undefined);
  const snap = useSnapshot();

  const clearCloseTimer = useCallback(() => {
    if (closeTimer.current !== undefined) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = undefined;
    }
  }, []);

  const openTask = useCallback((id: string) => {
    clearCloseTimer();
    setTaskId(id);
    setOpen(true);
  }, [clearCloseTimer]);

  const closeTask = useCallback(() => {
    clearCloseTimer();
    setOpen(false);
    closeTimer.current = window.setTimeout(() => {
      setTaskId(null);
      closeTimer.current = undefined;
    }, 250);
  }, [clearCloseTimer]);

  const item = snap?.items.find((candidate) =>
    candidate.id === taskId && !candidate.deletedAt && candidate.status !== "archived"
  );
  const doc = snap && taskId ? findDoc(snap.docs, taskId) : undefined;

  useEffect(() => {
    if (taskId && snap && !item) closeTask();
  }, [taskId, snap, item, closeTask]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeTask();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeTask]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  return (
    <TaskPanelContext.Provider value={{ openTask, closeTask }}>
      {children}
      <div className={open ? "task-drawer open" : "task-drawer"} aria-hidden={!open}>
        {snap && item && (
          <DocPanel key={item.id} item={item} doc={doc} areas={snap.areas} onClose={closeTask} />
        )}
      </div>
    </TaskPanelContext.Provider>
  );
}
