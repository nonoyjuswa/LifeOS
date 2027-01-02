import { describe, it, expect } from "vitest";
import { createItem, createDoneItem, createAreaTask, splitCaptureLines } from "./capture";

describe("splitCaptureLines", () => {
  it("creates one trimmed item per non-empty line and strips leading list markers", () => {
    expect(splitCaptureLines(" First \n- Second\n* Third\n• Fourth\n[ ] Fifth\n- \n[ ] \n-plain\n\n"))
      .toEqual(["First", "Second", "Third", "Fourth", "Fifth", "-plain"]);
  });
});

describe("createItem", () => {
  it("creates an untriaged inbox item from text alone", () => {
    const item = createItem("  call the dentist ", "quick", "2026-10-29T10:00:00Z", "id-1");
    expect(item).toEqual({
      id: "id-1",
      text: "call the dentist",
      status: "inbox",
      source: "quick",
      createdAt: "2026-10-29T10:00:00Z",
      updatedAt: "2026-10-29T10:00:00Z",
    });
  });

  it("rejects blank text", () => {
    expect(() => createItem("   ", "quick", "2026-10-29T10:00:00Z")).toThrow();
  });

  it("generates a unique id by default", () => {
    const a = createItem("a", "app", "2026-10-29T10:00:00Z");
    const b = createItem("b", "app", "2026-10-29T10:00:00Z");
    expect(a.id).not.toBe(b.id);
  });
});

describe("createDoneItem", () => {
  it("records something already done, on the given day", () => {
    const item = createDoneItem(
      "  helped a friend ", "quick", "2026-10-29T15:00:00Z", "2026-10-29", "id-2"
    );
    expect(item).toMatchObject({
      id: "id-2",
      text: "helped a friend",
      status: "done",
      completedAt: "2026-10-29T15:00:00Z",
      completedOn: "2026-10-29",
    });

  });

  it("rejects blank text", () => {
    expect(() =>
      createDoneItem("  ", "quick", "2026-10-29T15:00:00Z", "2026-10-29")
    ).toThrow();
  });
});

describe("createAreaTask", () => {
  it("creates an active task filed in an area with an optional deadline", () => {
    expect(createAreaTask("  write draft ", "thesis", "2026-10-30", "2026-10-29T10:00:00Z", "task-1"))
      .toEqual({
        id: "task-1", text: "write draft", status: "active", source: "app",
        areaId: "thesis", dueOn: "2026-10-30",
        createdAt: "2026-10-29T10:00:00Z", updatedAt: "2026-10-29T10:00:00Z",
      });
    expect(createAreaTask("task", "thesis", undefined, "2026-10-29T10:00:00Z").dueOn).toBeUndefined();
  });

  it("rejects blank task text", () => {
    expect(() => createAreaTask("  ", "thesis", undefined, "2026-10-29T10:00:00Z")).toThrow();
  });
});