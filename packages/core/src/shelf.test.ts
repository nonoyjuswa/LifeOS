import { describe, expect, it } from "vitest";
import { buildShelf } from "./shelf";
import type { Item, TaskDoc, WorkSession } from "./types";

const stamp = "2026-10-01T00:00:00.000Z";

function item(id: string, over: Partial<Item> = {}): Item {
  return {
    id, text: id, status: "done", source: "app", createdAt: stamp, updatedAt: stamp,
    completedOn: "2026-10-10", ...over,
  };
}

function doc(itemId: string, body: string): TaskDoc {
  return { id: `doc:${itemId}`, itemId, body, createdAt: stamp, updatedAt: stamp };
}

function session(id: string, itemId: string, startedAt: string, endedAt: string): WorkSession {
  return {
    id, itemId, startedAt, endedAt, startedOn: "2026-10-10",
    createdAt: stamp, updatedAt: stamp,
  };
}

describe("buildShelf", () => {
  it("includes completed items only and returns newest-first years and months with totals", () => {
    const shelf = buildShelf({
      items: [
        item("oct-late", { completedAt: "2026-10-10T12:00:00.000Z" }),
        item("oct-early", { completedAt: "2026-10-10T08:00:00.000Z" }),
        item("nov", { completedOn: "2026-11-01" }),
        item("last-year", { completedOn: "2025-12-31" }),
        item("active", { status: "active" }),
        item("archived", { status: "archived" }),
        item("deleted", { deletedAt: stamp }),
        item("missing-date", { completedOn: undefined }),
        item("invalid-date", { completedOn: "2026-02-30" }),
      ],
      docs: [],
      sessions: [],
      nowMs: Date.parse(stamp),
    });

    expect(shelf.year).toBe(2026);
    expect(shelf.years).toEqual([2026, 2025]);
    expect(shelf.total).toBe(3);
    expect(shelf.months.map(({ month }) => month)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(shelf.months.slice(0, 3).map(({ total, books }) => [
      total, books.map(({ item: book }) => book.id),
    ])).toEqual([
      [0, []],
      [1, ["nov"]],
      [2, ["oct-early", "oct-late"]],
    ]);
    expect(buildShelf({
      items: [item("last-year", { completedOn: "2025-12-31" })],
      docs: [], sessions: [], year: 2026, nowMs: 0,
    }).total).toBe(0);
  });

  it("uses stable spine dimensions and adds thickness for checklists and work time", () => {
    const sessionList = [
      session("short", "book", "2026-10-10T08:00:00.000Z", "2026-10-10T09:00:00.000Z"),
      session("long", "worked", "2026-10-10T08:00:00.000Z", "2026-10-10T12:00:00.000Z"),
    ];
    const shelf = buildShelf({
      items: [item("book"), item("checklist"), item("worked")],
      docs: [doc("checklist", "- [ ] One\n- [ ] Two\n- [ ] Three")],
      sessions: sessionList,
      year: 2026,
      nowMs: Date.parse("2026-10-10T12:00:00.000Z"),
    });
    const books = shelf.months.find(({ month }) => month === 10)!.books;
    const byId = new Map(books.map((book) => [book.item.id, book]));
    const baseline = buildShelf({
      items: [item("book"), item("checklist"), item("worked")],
      docs: [], sessions: [], year: 2026, nowMs: Date.parse("2026-10-10T12:00:00.000Z"),
    }).months.find(({ month }) => month === 10)!.books;
    const baseWidths = new Map(baseline.map((book) => [book.item.id, book.width]));
    expect(byId.get("checklist")!.width).toBeGreaterThan(baseWidths.get("checklist")!);
    expect(byId.get("worked")!.width).toBeGreaterThan(baseWidths.get("worked")!);

    const repeated = buildShelf({
      items: [item("book")],
      docs: [],
      sessions: [session("short", "book", "2026-10-10T08:00:00.000Z", "2026-10-10T09:00:00.000Z")],
      year: 2026,
      nowMs: Date.parse("2026-10-10T12:00:00.000Z"),
    }).months.find(({ month }) => month === 10)!.books[0]!;
    expect([repeated.height, repeated.width]).toEqual([
      byId.get("book")!.height, byId.get("book")!.width,
    ]);
    expect(books.every(({ height, width }) => height >= 112 && height <= 148 && width >= 32 && width <= 92))
      .toBe(true);

    const oversized = buildShelf({
      items: [item("very-large")],
      docs: [doc("very-large", Array.from({ length: 100 }, (_, index) => `- [ ] Step ${index}`).join("\n"))],
      sessions: [session("very-long", "very-large", "2026-10-10T00:00:00.000Z", "2026-10-15T00:00:00.000Z")],
      year: 2026,
      nowMs: Date.parse("2026-10-15T00:00:00.000Z"),
    }).months.find(({ month }) => month === 10)!.books[0]!;
    expect(oversized.width).toBe(92);
  });
});
