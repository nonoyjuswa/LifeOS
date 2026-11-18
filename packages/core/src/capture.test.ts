import { describe, it, expect } from "vitest";
import { createItem, createDoneItem } from "./capture";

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