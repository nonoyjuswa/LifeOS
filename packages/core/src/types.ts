export type ISODate = string;   // "2026-10-29" (local day)
export type ISOTime = string;   // "08:00"
export type Timestamp = string; // UTC instant
export type Priority = "high" | "medium" | "low";

export type Base = {
  id: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deletedAt?: Timestamp;
};

export type Item = Base & {
  text: string;
  status: "inbox" | "active" | "done" | "archived";
  source: "quick" | "share" | "app" | "import";
  priority?: Priority;
  notes?: string;
  scheduledFor?: ISODate;
  scheduledTime?: ISOTime;
  sortOrder?: number;
  startOn?: ISODate; // First day of a multi-day deadline; dueOn stays the last day / the deadline.
  dueOn?: ISODate;
  dueTime?: ISOTime; // Time of day on the deadline day (dueOn), separate from scheduledTime.
  remindAt?: Timestamp;
  projectId?: string;
  completedAt?: Timestamp;
  completedOn?: ISODate;
  areaId?: string;
};

export type TaskDoc = Base & {
  itemId: string;
  body: string;
};

export type WorkSession = Base & {
  itemId: string;
  startedAt: Timestamp;
  endedAt?: Timestamp; // No endedAt means it is running.
  startedOn: ISODate; // The logical day (4 a.m. rule) it started on.
};

export type Schedule = {
  effectiveFrom: ISODate;
  daysOfWeek: number[]; // 0=Sun ... 6=Sat
  time?: ISOTime;
};

export type Recurrence = Base & {
  text: string;
  areaId?: string;
  /** Old fixed categories. Converted to areas on startup; kept only so old data still loads. */
  category?: "Health" | "Skills" | "Money";
  schedules: Schedule[];
  startDate: ISODate;
  endDate?: ISODate;
  paused: boolean;
  projectId?: string;
  goalId?: string;
};

export type Completion = Base & {
  recurrenceId: string;
  date: ISODate;
  completedAt: Timestamp;
};

export type Project = Base & {
  name: string;
  notes?: string;
  goalId?: string;
  status: "active" | "paused" | "done";
};

export type Goal = Base & {
  name: string;
  why?: string;
  targetDate?: ISODate;
  status: "active" | "done" | "dropped";
};

export type JournalEntry = Base & {
  date: ISODate;
  time: ISOTime;
  text: string;
};

export type Area = Base & {
  name: string;
  color: string;      // "#58a6ff"
  sortOrder: number;
  archived: boolean;
};

export type Concern = Base & {
  text: string;
  answer?: string;
  resolved: boolean;
};