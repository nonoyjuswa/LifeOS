import { describe, expect, it } from "vitest";
import { buildGraph } from "./graph";
import type { Area, Item, TaskDoc } from "./types";

const stamp = "2026-10-01T00:00:00Z";

function area(id: string, over: Partial<Area> = {}): Area {
  return {
    id, name: id, color: "#123456", sortOrder: 0, archived: false,
    createdAt: stamp, updatedAt: stamp, ...over,
  };
}

function item(id: string, over: Partial<Item> = {}): Item {
  return {
    id, text: id, status: "active", source: "app", createdAt: stamp, updatedAt: stamp, ...over,
  };
}

function doc(itemId: string, body: string, over: Partial<TaskDoc> = {}): TaskDoc {
  return {
    id: `doc:${itemId}`, itemId, body, createdAt: stamp, updatedAt: stamp, ...over,
  };
}

describe("buildGraph", () => {
  it("includes active areas and all non-deleted, non-archived items", () => {
    const graph = buildGraph(
      [area("active"), area("archived", { archived: true }), area("deleted", { deletedAt: stamp })],
      [
        item("active"),
        item("inbox", { status: "inbox" }),
        item("done", { status: "done" }),
        item("archived", { status: "archived" }),
        item("deleted", { deletedAt: stamp }),
      ],
      [],
    );

    expect(graph.nodes.map(({ id }) => id)).toEqual([
      "area:active", "item:active", "item:inbox", "item:done",
    ]);
  });

  it("connects valid area and note links once, excluding self and broken edges", () => {
    const graph = buildGraph(
      [area("work"), area("hidden", { archived: true })],
      [
        item("one", { areaId: "work" }),
        item("two", { areaId: "missing" }),
        item("three", { status: "done" }),
        item("gone", { status: "archived" }),
      ],
      [
        doc("one", "[Two](#task/two) [Two again](#task/two) [Self](#task/one) [Gone](#task/gone) [Missing](#task/nope)"),
        doc("two", "[One](#task/one)"),
        doc("one", "[Three](#task/three)", { deletedAt: stamp }),
        doc("gone", "[One](#task/one)"),
      ],
    );

    expect(graph.edges.map(({ source, target, kind }) => ({ source, target, kind }))).toEqual([
      { source: "item:one", target: "area:work", kind: "area" },
      { source: "item:one", target: "item:two", kind: "link" },
    ]);
    expect(new Set(graph.edges.map(({ id }) => id)).size).toBe(graph.edges.length);
    for (const edge of graph.edges) {
      expect(graph.nodes.some(({ id }) => id === edge.source)).toBe(true);
      expect(graph.nodes.some(({ id }) => id === edge.target)).toBe(true);
    }
  });
});
