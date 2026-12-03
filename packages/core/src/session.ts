import type { ISODate, Item, Timestamp, WorkSession } from "./types";

export const STALE_SESSION_MS = 12 * 60 * 60 * 1000;

function isLive(session: WorkSession): boolean {
  return session.deletedAt === undefined;
}

function isOpen(session: WorkSession): boolean {
  return session.endedAt === undefined;
}

function compareStartedAt(a: WorkSession, b: WorkSession): number {
  return Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.startedAt.localeCompare(b.startedAt);
}

function clampedEnd(session: WorkSession, now: Timestamp): Timestamp {
  return Date.parse(now) < Date.parse(session.startedAt) ? session.startedAt : now;
}

export function startWork(
  sessions: WorkSession[],
  itemId: string,
  now: Timestamp,
  on: ISODate,
  id: string = crypto.randomUUID()
): WorkSession[] {
  if (sessions.some((session) => isLive(session) && isOpen(session) && session.itemId === itemId)) return [];

  const toClose = sessions
    .filter((session) => isLive(session) && isOpen(session) && session.itemId !== itemId)
    .map((session) => ({ ...session, endedAt: clampedEnd(session, now), updatedAt: now }));
  return [
    ...toClose,
    { id, itemId, startedAt: now, startedOn: on, createdAt: now, updatedAt: now },
  ];
}

export function pauseWork(sessions: WorkSession[], itemId: string, now: Timestamp): WorkSession[] {
  return sessions
    .filter((session) => isLive(session) && isOpen(session) && session.itemId === itemId)
    .map((session) => ({ ...session, endedAt: clampedEnd(session, now), updatedAt: now }));
}

export function closeSession(session: WorkSession, endedAt: Timestamp, now: Timestamp): WorkSession {
  if (Date.parse(endedAt) < Date.parse(session.startedAt)) {
    throw new Error("The end can't be before the start");
  }
  return { ...session, endedAt, updatedAt: now };
}

export function deleteSession(session: WorkSession, now: Timestamp): WorkSession {
  return { ...session, deletedAt: now, updatedAt: now };
}

export function sessionsOf(sessions: WorkSession[], itemId: string): WorkSession[] {
  return sessions
    .filter((session) => isLive(session) && session.itemId === itemId)
    .sort(compareStartedAt);
}

export function getInProgress(
  items: Item[],
  sessions: WorkSession[]
): { item: Item; session: WorkSession }[] {
  const activeItems = new Map(
    items.filter((item) => item.deletedAt === undefined && item.status === "active").map((item) => [item.id, item])
  );
  const earliest = new Map<string, WorkSession>();
  for (const session of sessions) {
    if (!isLive(session) || !isOpen(session) || !activeItems.has(session.itemId)) continue;
    const current = earliest.get(session.itemId);
    if (!current || compareStartedAt(session, current) < 0) earliest.set(session.itemId, session);
  }
  return [...earliest.values()]
    .map((session) => ({ item: activeItems.get(session.itemId)!, session }))
    .sort((a, b) => compareStartedAt(a.session, b.session));
}

export function workedMs(sessions: WorkSession[], itemId: string, nowMs: number): number {
  const intervals = sessions.flatMap((session) => {
    if (!isLive(session) || session.itemId !== itemId) return [];
    const start = Date.parse(session.startedAt);
    const end = session.endedAt === undefined ? nowMs : Date.parse(session.endedAt);
    return Number.isFinite(start) && Number.isFinite(end) && end >= start ? [{ start, end }] : [];
  }).sort((a, b) => a.start - b.start);

  let total = 0;
  let start: number | undefined;
  let end: number | undefined;
  for (const interval of intervals) {
    if (end === undefined || interval.start > end) {
      if (start !== undefined && end !== undefined) total += end - start;
      start = interval.start;
      end = interval.end;
    } else {
      end = Math.max(end, interval.end);
    }
  }
  return start !== undefined && end !== undefined ? total + end - start : total;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const minutes = Math.floor(ms / 60_000);
  if (minutes === 0) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function isStale(
  session: WorkSession,
  nowMs: number,
  limit: number = STALE_SESSION_MS
): boolean {
  if (!isLive(session) || !isOpen(session)) return false;
  const startedAt = Date.parse(session.startedAt);
  return Number.isFinite(startedAt) && nowMs - startedAt > limit;
}
