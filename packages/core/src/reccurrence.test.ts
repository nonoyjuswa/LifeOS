import { describe, it, expect } from "vitest";
import { createRecurrence, deleteRecurrence } from "./recurrence";
import { getToday, recurrenceAppliesOn } from "./today";
import { setItemTime, setItemArea, scheduleItem, dropItem, moveWithin } from "./planning";
import { completeItem } from "./completion";
import type { Item } from "./types";

const now = "2026-10-29T20:00:00Z";

describe("createRecurrence", () => {
  it("builds a rule that starts today", () => {
    const rec = createRecurrence(
      { text: " Gym ", daysOfWeek: [5, 1, 3, 1], time: "18:00", areaId: "area-1"  },
      "2026-10-29", now, "gym"
    );
    expect(rec.text).toBe("Gym");
    expect(rec.areaId).toBe("area-1");
    expect(rec.schedules).toEqual([
      { effectiveFrom: "2026-10-29", daysOfWeek: [1, 3, 5], time: "18:00" },
    ]);
    expect(rec.startDate).toBe("2026-10-29");
    expect(rec.paused).toBe(false);
  });

  it("rejects a blank name or no days", () => {
    expect(() => createRecurrence({ text: " ", daysOfWeek: [1] }, "2026-10-29", now)).toThrow();
    expect(() => createRecurrence({ text: "Gym", daysOfWeek: [] }, "2026-10-29", now)).toThrow();
  });

  it("shows up on Today only on its days", () => {
    const rec = createRecurrence({ text: "Gym", daysOfWeek: [1, 3, 5] }, "2026-10-29", now, "gym");
    expect(recurrenceAppliesOn(rec, "2026-10-30")).toBe(true);  // Friday
    expect(recurrenceAppliesOn(rec, "2026-10-31")).toBe(false); // Saturday
    const view = getToday({ date: "2026-10-30", items: [], recurrences: [rec], completions: [] });
    expect(view.todo.map((e) => e.text)).toEqual(["Gym"]);
  });

  it("stops appearing once deleted", () => {
    const rec = createRecurrence({ text: "Gym", daysOfWeek: [5] }, "2026-10-29", now, "gym");
    expect(recurrenceAppliesOn(deleteRecurrence(rec, now), "2026-10-30")).toBe(false);
  });
});

describe("planning helpers", () => {
  const base: Item = {
    id: "a", text: "task", status: "active", source: "app",
    createdAt: now, updatedAt: now, scheduledFor: "2026-10-30",
  };

  it("sets and clears a time", () => {
    const timed = setItemTime(base, "08:00", now);
    expect(timed.scheduledTime).toBe("08:00");
    expect(setItemTime(timed, undefined, now).scheduledTime).toBeUndefined();
  });

  it("sets an area and updates updatedAt", () => {
    const updatedAt = "2026-10-30T20:00:00Z";
    const updated = setItemArea(base, "area-1", updatedAt);
    expect(updated.areaId).toBe("area-1");
    expect(updated.updatedAt).toBe(updatedAt);
  });

  it("clears an area", () => {
    expect(setItemArea({ ...base, areaId: "area-1" }, undefined, now).areaId).toBeUndefined();
  });

  it("does not modify the original when setting an area", () => {
    const original = { ...base };
    setItemArea(base, "area-1", now);
    expect(base).toEqual(original);
  });

  it("preserves the area when scheduling, completing, or dropping an item", () => {
    const filed = { ...base, areaId: "area-1" };
    expect(scheduleItem(filed, "2026-10-31", now).areaId).toBe("area-1");
    expect(completeItem(filed, now, "2026-10-30").areaId).toBe("area-1");
    expect(dropItem(filed, now).areaId).toBe("area-1");
  });

  it("moves entries and stops at the edges", () => {
    expect(moveWithin(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveWithin(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveWithin(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveWithin(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});