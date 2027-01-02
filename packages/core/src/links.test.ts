import { describe, expect, it } from "vitest";
import { extractLinkedIds, findBacklinks, relabelTaskLinks } from "./links";
import type { Item, TaskDoc } from "./types";

const now = "2026-10-29T10:00:00Z";

function item(id: string, over: Partial<Item> = {}): Item {
  return {
    id, text: id, status: "active", source: "app", createdAt: now, updatedAt: now, ...over,
  };
}

function doc(itemId: string, body: string, over: Partial<TaskDoc> = {}): TaskDoc {
  return {
    id: `doc:${itemId}`, itemId, body, createdAt: now, updatedAt: now, ...over,
  };
}

describe("task links", () => {
  it("extracts unique linked item ids and ignores fenced, inline, and indented code", () => {
    expect(extractLinkedIds([
      "[One](#task/one) and [One again](#task/one)",
      "`[Inline](#task/inline)`",
      "```md",
      "[Fenced](#task/fenced)",
      "```",
      "    [Indented](#task/indented)",
      "[Two](#task/two)",
    ].join("\n"))).toEqual(["one", "two"]);
  });

  it("finds live, non-archived tasks linking to the requested item", () => {
    const docs = [
      doc("source", "[Target](#task/target)"),
      doc("deleted-source", "[Target](#task/target)"),
      doc("archived-source", "[Target](#task/target)"),
      doc("removed-doc", "[Target](#task/target)", { deletedAt: now }),
    ];
    const items = [
      item("source"),
      item("deleted-source", { deletedAt: now }),
      item("archived-source", { status: "archived" }),
      item("target"),
    ];
    expect(findBacklinks("target", docs, items).map((entry) => entry.id)).toEqual(["source"]);
  });

  it("relabels matching links without modifying links in code", () => {
    const markdown = "[Old](#task/target) [Again](#task/target) and `[Old](#task/target)`\n```\n[Old](#task/target)\n```";
    expect(relabelTaskLinks(markdown, "target", "New] name")).toBe(
      "[New\\] name](#task/target) [New\\] name](#task/target) and `[Old](#task/target)`\n```\n[Old](#task/target)\n```"
    );
  });
});
